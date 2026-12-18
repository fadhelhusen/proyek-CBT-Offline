import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assertNoAnswerKeyLeak,
  buildExamTokenQrPayload,
  generateExamAccessToken,
  generateNumericUnlockToken,
  parseExamTokenQrPayload,
  validateExamAccessTokenFormat,
  validateQuestionInput,
  validateUnlockTokenFormat,
} from '../../src/domain/validators/index.ts';
import {
  deriveDailyStudentUnlockToken,
  verifyDailyStudentUnlockToken,
  verifyExamAccessTokenHashOffline,
  verifyProctorTokenHashOffline,
} from '../../src/domain/rules/proctorToken.ts';
import { sha256Hex } from '../../src/utils/sha256.ts';
import { canTransitionAttemptStatus } from '../../src/domain/state-machines/attemptStateMachine.ts';
import {
  getShuffledOptionsForQuestion,
  shuffleQuestionsForAttempt,
} from '../../src/domain/rules/examShuffle.ts';
import {
  buildQuestionCsvTemplate,
  exportQuestionsToCsv,
  parseImportedQuestions,
} from '../../src/domain/rules/questionCsv.ts';
import {
  isValidKelas,
  normalizeKelas,
  VALID_KELAS,
} from '../../src/constants/kelas.ts';
import {
  guruOwnsMapel,
  parseGuruMapelList,
} from '../../src/constants/mapel.ts';
import { resolveBackAction } from '../../src/domain/rules/backRouting.ts';

test('Token Soal selalu 6 karakter kapital & angka (contoh KL7H55)', () => {
  for (let i = 0; i < 20; i++) {
    const tok = generateExamAccessToken();
    assert.equal(tok.length, 6);
    assert.match(tok, /^[A-Z0-9]{6}$/);
    assert.equal(validateExamAccessTokenFormat(tok), null);
  }
  assert.equal(validateExamAccessTokenFormat('KL7H55'), null);
  assert.notEqual(validateExamAccessTokenFormat('KL7'), null);
});

test('QR Payload Token Soal dapat dibentuk & di-parse kembali dengan akurat', () => {
  const payload = buildExamTokenQrPayload({ examId: 'exam-123', token: 'KL7H55', title: 'UTS MTK' });
  const parsed = parseExamTokenQrPayload(payload);
  assert.deepEqual(parsed, { token: 'KL7H55', examId: 'exam-123' });

  const direct = parseExamTokenQrPayload('kl7h55');
  assert.equal(direct?.token, 'KL7H55');
});

test('Token Sesi Kunci selalu 6 digit angka saja', () => {
  for (let i = 0; i < 20; i++) {
    const pin = generateNumericUnlockToken();
    assert.equal(pin.length, 6);
    assert.match(pin, /^\d{6}$/);
    assert.equal(validateUnlockTokenFormat(pin), null);
  }
  assert.notEqual(validateUnlockTokenFormat('12345'), null);
});

test('Verifikasi offline SHA-256 Token Soal dan Token Sesi Kunci (single-use)', () => {
  const accessHash = sha256Hex('KL7H55');
  assert.equal(
    verifyExamAccessTokenHashOffline({ candidateHash: sha256Hex('KL7H55'), expectedHash: accessHash }).valid,
    true,
  );
  assert.equal(
    verifyExamAccessTokenHashOffline({ candidateHash: sha256Hex('WRONG1'), expectedHash: accessHash }).valid,
    false,
  );

  const unlockHash = sha256Hex('482910');
  const futureIso = new Date(Date.now() + 3600_000).toISOString();
  const ok = verifyProctorTokenHashOffline({
    candidateHash: unlockHash,
    examId: 'exam-1',
    storedTokens: [
      { token_jti: 'jti-1', exam_id: '*', token_hash: unlockHash, expires_at: futureIso, used_locally: 0 },
    ],
    failedAttempts: 0,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.matchedJti, 'jti-1');

  const reused = verifyProctorTokenHashOffline({
    candidateHash: unlockHash,
    examId: 'exam-1',
    storedTokens: [
      { token_jti: 'jti-1', exam_id: '*', token_hash: unlockHash, expires_at: futureIso, used_locally: 1 },
    ],
    failedAttempts: 0,
  });
  assert.equal(reused.valid, false);
});

test('Guard kebocoran kunci jawaban & state machine attempt', () => {
  assert.throws(() => assertNoAnswerKeyLeak([{ id: '1', correct_option: 'A' }]));
  assert.doesNotThrow(() => assertNoAnswerKeyLeak([{ id: '1', option_a: '10' }]));
  assert.equal(canTransitionAttemptStatus('IN_PROGRESS', 'SUSPENDED'), true);
  assert.equal(canTransitionAttemptStatus('SUSPENDED', 'IN_PROGRESS'), true);
  assert.equal(canTransitionAttemptStatus('EVALUATED', 'IN_PROGRESS'), false);
});

test('Pengacakan soal & pilihan jawaban deterministik per sesi dan menjaga kunci asli', () => {
  const sampleQs = Array.from({ length: 10 }, (_, idx) => ({
    question_id: `q-${idx + 1}`,
    question_number: idx + 1,
    option_a: `Opsi A soal ${idx + 1}`,
    option_b: `Opsi B soal ${idx + 1}`,
    option_c: `Opsi C soal ${idx + 1}`,
    option_d: `Opsi D soal ${idx + 1}`,
  }));

  const run1 = shuffleQuestionsForAttempt('attempt-siswa-1', sampleQs);
  const run1Again = shuffleQuestionsForAttempt('attempt-siswa-1', sampleQs);
  const run2 = shuffleQuestionsForAttempt('attempt-siswa-2', sampleQs);

  assert.deepEqual(
    run1.map((q) => q.question_id),
    run1Again.map((q) => q.question_id),
  );
  assert.notDeepEqual(
    run1.map((q) => q.question_id),
    run2.map((q) => q.question_id),
  );
  assert.equal(run1.length, sampleQs.length);

  const opts1 = getShuffledOptionsForQuestion('attempt-siswa-1', sampleQs[0]);
  const opts1Again = getShuffledOptionsForQuestion('attempt-siswa-1', sampleQs[0]);
  assert.deepEqual(opts1, opts1Again);
  assert.deepEqual(
    opts1.map((o) => o.displayLabel),
    ['A', 'B', 'C', 'D'],
  );
  assert.deepEqual(
    opts1.map((o) => o.canonicalKey).sort(),
    ['A', 'B', 'C', 'D'],
  );

  // Pastikan kunci kanonik tetap terikat ke teks jawaban aslinya
  for (const o of opts1) {
    assert.equal(o.text, `Opsi ${o.canonicalKey} soal 1`);
  }
});

test('Template CSV soal & parser import (CSV, Excel titik koma, salinan TSV) akurat termasuk kunci jawaban', () => {
  const template = buildQuestionCsvTemplate('Matematika');
  const parsed = parseImportedQuestions(template);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.items[0].correct_option, 'B');
  assert.equal(parsed.items[1].correct_option, 'A');
  assert.equal(parsed.items[2].correct_option, 'C');
  assert.match(parsed.items[2].question_text, /tanda koma, seperti ini/);

  // Round-trip export -> import
  const exported = exportQuestionsToCsv(parsed.items);
  const reParsed = parseImportedQuestions(exported);
  assert.equal(reParsed.errors.length, 0);
  assert.deepEqual(reParsed.items, parsed.items);

  // Format salinan tabel langsung dari Excel/Google Sheets (Tab / TSV, tanpa kolom No)
  const tsvInput = [
    'Pertanyaan\tOpsi A\tOpsi B\tOpsi C\tOpsi D\tKunci Jawaban',
    'Berapa 5 x 5?\t20\t25\t30\t35\tB',
    'Planet terdekat Matahari?\tMerkurius\tVenus\tBumi\tMars\tMerkurius',
  ].join('\n');
  const parsedTsv = parseImportedQuestions(tsvInput);
  assert.equal(parsedTsv.errors.length, 0);
  assert.equal(parsedTsv.items.length, 2);
  assert.equal(parsedTsv.items[0].correct_option, 'B');
  assert.equal(parsedTsv.items[1].correct_option, 'A');

  // Format titik koma (Excel Indonesia) + deteksi error baris tidak valid
  const semiInput = [
    'No;Pertanyaan;Opsi A;Opsi B;Opsi C;Opsi D;Kunci Jawaban',
    '1;Ibu kota Jepang?;Osaka;Tokyo;Kyoto;Nagoya;b',
    '2;Soal salah kunci;A1;B1;C1;D1;Z',
  ].join('\n');
  const parsedSemi = parseImportedQuestions(semiInput);
  assert.equal(parsedSemi.items.length, 1);
  assert.equal(parsedSemi.items[0].correct_option, 'B');
  assert.equal(parsedSemi.errors.length, 1);
  assert.equal(parsedSemi.errors[0].line, 3);
});

test('Aturan kelas hanya mengizinkan 3 kelas tetap: 7, 8, dan 9', () => {
  assert.deepEqual([...VALID_KELAS], ['7', '8', '9']);
  assert.equal(isValidKelas('7'), true);
  assert.equal(isValidKelas('8'), true);
  assert.equal(isValidKelas('9'), true);
  assert.equal(isValidKelas('7A'), false);
  assert.equal(isValidKelas('7B'), false);
  assert.equal(isValidKelas('X-A'), false);
  assert.equal(isValidKelas('10'), false);
  assert.equal(normalizeKelas('Kelas 8'), '8');
  assert.equal(normalizeKelas('7A', '7'), '7');
});

test('Pencocokan mapel guru mendukung 1 mapel maupun guru pengampu 2 mapel', () => {
  assert.deepEqual(parseGuruMapelList('Matematika'), ['Matematika']);
  assert.deepEqual(parseGuruMapelList('Fikih, Praktek Ibadah'), ['Fikih', 'Praktek Ibadah']);
  assert.deepEqual(parseGuruMapelList('-'), []);
  assert.equal(guruOwnsMapel('Fikih, Praktek Ibadah', 'Fikih'), true);
  assert.equal(guruOwnsMapel('Fikih, Praktek Ibadah', 'Praktek Ibadah'), true);
  assert.equal(guruOwnsMapel('Fikih, Praktek Ibadah', 'Matematika'), false);
  assert.equal(guruOwnsMapel('TIK', 'TIK'), true);
  assert.equal(guruOwnsMapel('TIK', 'IPA'), false);
});

test('Kode pembuka sesi kunci harian unik per nama siswa, bisa dipakai ulang hari ini, dan berganti tiap 24 jam', () => {
  const codeTodayA = deriveDailyStudentUnlockToken('ABDUL AJID', '2026-12-18');
  const codeTodayACase = deriveDailyStudentUnlockToken('  abdul   ajid ', '2026-12-18');
  const codeTodayB = deriveDailyStudentUnlockToken('CITRA NABILA PUTRI', '2026-12-18');
  const codeTomorrowA = deriveDailyStudentUnlockToken('ABDUL AJID', '2026-12-19');

  assert.match(codeTodayA, /^\d{6}$/);
  assert.equal(codeTodayA, codeTodayACase);
  assert.notEqual(codeTodayA, codeTodayB);
  assert.notEqual(codeTodayA, codeTomorrowA);

  // Bisa dipakai berkali-kali di hari yang sama (tidak hangus setelah 1x pakai)
  const use1 = verifyDailyStudentUnlockToken({
    rawToken: codeTodayA,
    studentName: 'ABDUL AJID',
    dateKey: '2026-12-18',
  });
  const use2 = verifyDailyStudentUnlockToken({
    rawToken: codeTodayA,
    studentName: 'ABDUL AJID',
    dateKey: '2026-12-18',
  });
  assert.equal(use1.valid, true);
  assert.equal(use2.valid, true);

  // Kode kemarin otomatis ditolak keesokan harinya (reset 24 jam)
  const expiredNextDay = verifyDailyStudentUnlockToken({
    rawToken: codeTodayA,
    studentName: 'ABDUL AJID',
    dateKey: '2026-12-19',
  });
  assert.equal(expiredNextDay.valid, false);

  // Kode siswa lain ditolak
  const wrongStudent = verifyDailyStudentUnlockToken({
    rawToken: codeTodayB,
    studentName: 'ABDUL AJID',
    dateKey: '2026-12-18',
  });
  assert.equal(wrongStudent.valid, false);
});

test('Back handling deterministik: alur 5 tahap ujian, blokir exam-room, portal soal, dan double-back root', () => {
  // Ruang ujian aktif diblokir
  assert.equal(resolveBackAction({ pathname: '/exam-room', role: 'siswa' }).action, 'block');

  // Alur mundur 5 tahap ujian siswa: token-ujian -> exam-readiness -> verifikasi-wajah -> detail-ujian -> ujian-list
  assert.deepEqual(
    resolveBackAction({ pathname: '/token-ujian', params: { id: 'ex-1' }, role: 'siswa' }),
    { action: 'navigate', pathname: '/exam-readiness', params: { id: 'ex-1' } },
  );
  assert.deepEqual(
    resolveBackAction({
      pathname: '/exam-readiness',
      params: { id: 'ex-1' },
      fallbackExamTitle: 'UTS IPA',
      role: 'siswa',
    }),
    { action: 'navigate', pathname: '/verifikasi-wajah', params: { examId: 'ex-1', examTitle: 'UTS IPA' } },
  );
  assert.deepEqual(
    resolveBackAction({ pathname: '/verifikasi-wajah', params: { examId: 'ex-1' }, role: 'siswa' }),
    { action: 'navigate', pathname: '/detail-ujian', params: { id: 'ex-1' } },
  );
  assert.deepEqual(
    resolveBackAction({
      pathname: '/detail-ujian',
      role: 'siswa',
      previousEntry: { pathname: '/home-dashboard' },
    }),
    { action: 'navigate', pathname: '/home-dashboard' },
  );

  // Verifikasi wajah di dashboard Guru kembali ke dashboard-guru
  assert.deepEqual(
    resolveBackAction({ pathname: '/verifikasi-wajah', role: 'guru' }),
    { action: 'navigate', pathname: '/dashboard-guru' },
  );

  // Portal Soal dari kelola-ujian kembali ke kelola-ujian
  assert.deepEqual(
    resolveBackAction({
      pathname: '/bank-soal',
      role: 'admin',
      previousEntry: { pathname: '/kelola-ujian' },
    }),
    { action: 'navigate', pathname: '/kelola-ujian' },
  );

  // Halaman root utama memicu konfirmasi 2x tekan untuk keluar
  assert.equal(resolveBackAction({ pathname: '/home-dashboard', role: 'siswa' }).action, 'exit_confirm');
  assert.equal(resolveBackAction({ pathname: '/dashboard-guru', role: 'guru' }).action, 'exit_confirm');
  assert.equal(resolveBackAction({ pathname: '/dashboard-admin', role: 'admin' }).action, 'exit_confirm');
  assert.equal(resolveBackAction({ pathname: '/login', role: null }).action, 'exit_confirm');
});

test('Soal & opsi jawaban mendukung gambar saja maupun teks+gambar dan tetap akurat saat diacak', () => {
  // Soal hanya gambar + 4 opsi hanya gambar -> valid
  assert.equal(
    validateQuestionInput({
      questionText: '',
      questionImage: 'data:image/jpeg;base64,AAA',
      optionA: '',
      optionAImage: 'data:image/jpeg;base64,OPT_A',
      optionB: '',
      optionBImage: 'data:image/jpeg;base64,OPT_B',
      optionC: '',
      optionCImage: 'data:image/jpeg;base64,OPT_C',
      optionD: '',
      optionDImage: 'data:image/jpeg;base64,OPT_D',
      correctOption: 'C',
    }),
    null,
  );

  // Jika opsi C kosong teks & kosong gambar -> ditolak
  assert.notEqual(
    validateQuestionInput({
      questionText: 'Perhatikan gambar berikut',
      optionA: '10',
      optionB: '20',
      optionC: '',
      optionD: '40',
      correctOption: 'A',
    }),
    null,
  );

  // Pengacakan opsi menjaga gambar terikat ke canonicalKey masing-masing
  const shuffled = getShuffledOptionsForQuestion('attempt-img-1', {
    question_id: 'q-img-1',
    option_a: '',
    option_a_image: 'img-A',
    option_b: '',
    option_b_image: 'img-B',
    option_c: '',
    option_c_image: 'img-C',
    option_d: '',
    option_d_image: 'img-D',
  });
  for (const opt of shuffled) {
    assert.equal(opt.image, `img-${opt.canonicalKey}`);
  }
});
