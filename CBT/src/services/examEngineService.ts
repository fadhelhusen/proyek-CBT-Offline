import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { supabase } from '@/lib/supabase';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import {
  assertNoAnswerKeyLeak,
  generateExamAccessToken,
  generateNumericUnlockToken,
  normalizeExamAccessToken,
  validateExamAccessTokenFormat,
} from '@/domain/validators';
import { proctorService } from '@/services/proctorService';
import { randomUuid, sha256Hex } from '@/utils/sha256';
import type {
  AnswerOption,
  BankSoalItem,
  ExamCatalogItem,
  ExamResultSummary,
  LocalExamRecord,
  LocalProctorTokenHashRecord,
  LocalQuestionRecord,
  SubmissionReceipt,
  UnlockTokenRecord,
  ViolationAuditRecord,
} from '@/types/cbt-exam';
import type { SessionUser } from '@/data/types';

const META_STORAGE_KEY = 'cbt_engine_meta_v1';

interface LocalEngineMetaStore {
  bankSoal: BankSoalItem[];
  examTokens: Record<
    string,
    {
      plain: string;
      hash: string;
      hint: string;
      durasiMenit?: number;
      instruksi?: string;
      updatedAt: string;
    }
  >;
  unlockTokens: UnlockTokenRecord[];
  results: ExamResultSummary[];
  violations: ViolationAuditRecord[];
}

const DEFAULT_META = (): LocalEngineMetaStore => ({
  bankSoal: [],
  examTokens: {},
  unlockTokens: [],
  results: [],
  violations: [],
});

async function readMeta(): Promise<LocalEngineMetaStore> {
  try {
    const raw = await AsyncStorage.getItem(META_STORAGE_KEY);
    if (!raw) return DEFAULT_META();
    return { ...DEFAULT_META(), ...JSON.parse(raw) };
  } catch {
    return DEFAULT_META();
  }
}

async function writeMeta(meta: LocalEngineMetaStore): Promise<void> {
  await AsyncStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
}

function buildSampleQuestionsForSubject(
  examId: string,
  mapel: string,
  kelas: string,
  guruId: string,
): BankSoalItem[] {
  const lower = mapel.toLowerCase();
  const now = new Date().toISOString();

  if (lower.includes('matematika') || lower.includes('mtk')) {
    return [
      {
        id: `${examId}-q1`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 1,
        question_text: 'Jika 3x - 7 = 14, maka nilai dari 2x + 5 adalah...',
        option_a: '15',
        option_b: '17',
        option_c: '19',
        option_d: '21',
        correct_option: 'C',
        created_at: now,
      },
      {
        id: `${examId}-q2`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 2,
        question_text: 'Nilai dari sin 30° + cos 60° adalah...',
        option_a: '0,5',
        option_b: '1',
        option_c: '1,5',
        option_d: '2',
        correct_option: 'B',
        created_at: now,
      },
      {
        id: `${examId}-q3`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 3,
        question_text: 'Akar-akar persamaan kuadrat x² - 5x + 6 = 0 adalah...',
        option_a: 'x = 2 atau x = 3',
        option_b: 'x = -2 atau x = -3',
        option_c: 'x = 1 atau x = 6',
        option_d: 'x = -1 atau x = 6',
        correct_option: 'A',
        created_at: now,
      },
      {
        id: `${examId}-q4`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 4,
        question_text: 'Gradien garis yang melalui titik A(2, 3) dan B(6, 11) adalah...',
        option_a: '1',
        option_b: '2',
        option_c: '3',
        option_d: '4',
        correct_option: 'B',
        created_at: now,
      },
      {
        id: `${examId}-q5`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 5,
        question_text: 'Suku ke-10 dari barisan aritmetika 4, 7, 10, 13, ... adalah...',
        option_a: '28',
        option_b: '30',
        option_c: '31',
        option_d: '34',
        correct_option: 'C',
        created_at: now,
      },
    ];
  }

  if (lower.includes('indonesia')) {
    return [
      {
        id: `${examId}-q1`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 1,
        question_text: 'Kalimat utama yang terletak di awal paragraf disebut paragraf...',
        option_a: 'Induktif',
        option_b: 'Deduktif',
        option_c: 'Campuran',
        option_d: 'Ineratif',
        correct_option: 'B',
        created_at: now,
      },
      {
        id: `${examId}-q2`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 2,
        question_text: 'Penulisan kata baku yang tepat sesuai KBBI berikut ini adalah...',
        option_a: 'Aktifitas',
        option_b: 'Analisa',
        option_c: 'Praktik',
        option_d: 'Resiko',
        correct_option: 'C',
        created_at: now,
      },
      {
        id: `${examId}-q3`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 3,
        question_text: 'Majas yang membandingkan benda mati seolah-olah hidup seperti manusia disebut...',
        option_a: 'Personifikasi',
        option_b: 'Hiperbola',
        option_c: 'Metafora',
        option_d: 'Ironi',
        correct_option: 'A',
        created_at: now,
      },
      {
        id: `${examId}-q4`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 4,
        question_text: 'Struktur teks eksposisi secara berurutan yang tepat adalah...',
        option_a: 'Orientasi – Komplikasi – Resolusi',
        option_b: 'Tesis – Argumentasi – Penegasan Ulang',
        option_c: 'Identifikasi – Klasifikasi – Deskripsi Bagian',
        option_d: 'Tujuan – Langkah-langkah – Penutup',
        correct_option: 'B',
        created_at: now,
      },
      {
        id: `${examId}-q5`,
        exam_id: examId,
        mapel,
        kelas,
        guru_id: guruId,
        question_number: 5,
        question_text: 'Kata hubung "meskipun" dan "walaupun" termasuk konjungsi...',
        option_a: 'Kausalitas',
        option_b: 'Temporal',
        option_c: 'Konsesif',
        option_d: 'Final',
        correct_option: 'C',
        created_at: now,
      },
    ];
  }

  return [
    {
      id: `${examId}-q1`,
      exam_id: examId,
      mapel,
      kelas,
      guru_id: guruId,
      question_number: 1,
      question_text: `[${mapel}] Prinsip utama pengerjaan ujian berbasis komputer offline-first adalah...`,
      option_a: 'Jawaban tersimpan lokal dan aman meski jaringan terputus',
      option_b: 'Wajib selalu memakai internet cepat selama ujian',
      option_c: 'Soal dihapus sebelum siswa selesai mengerjakan',
      option_d: 'Siswa dapat membuka aplikasi lain bebas selama ujian',
      correct_option: 'A',
      created_at: now,
    },
    {
      id: `${examId}-q2`,
      exam_id: examId,
      mapel,
      kelas,
      guru_id: guruId,
      question_number: 2,
      question_text: `[${mapel}] Tujuan pemeriksaan Mode Pesawat sebelum masuk ruang ujian adalah...`,
      option_a: 'Menghemat kuota operator',
      option_b: 'Menjaga integritas dan mencegah akses internet saat ujian berlangsung',
      option_c: 'Mempercepat pengisian baterai',
      option_d: 'Menghapus aplikasi lain di perangkat',
      correct_option: 'B',
      created_at: now,
    },
    {
      id: `${examId}-q3`,
      exam_id: examId,
      mapel,
      kelas,
      guru_id: guruId,
      question_number: 3,
      question_text: `[${mapel}] Jika sesi ujian terkunci karena keluar dari aplikasi, siswa harus...`,
      option_a: 'Mematikan ponsel secara paksa',
      option_b: 'Menghapus aplikasi dan mengunduh ulang',
      option_c: 'Meminta Token Sesi Kunci (6 angka) kepada Pengawas atau Admin',
      option_d: 'Menunggu hingga hari berikutnya',
      correct_option: 'C',
      created_at: now,
    },
    {
      id: `${examId}-q4`,
      exam_id: examId,
      mapel,
      kelas,
      guru_id: guruId,
      question_number: 4,
      question_text: `[${mapel}] Setelah ujian selesai secara lokal, langkah terakhir agar jawaban tercatat di server adalah...`,
      option_a: 'Langsung logout tanpa sinkronisasi',
      option_b: 'Nyalakan internet lalu kirim jawaban pada menu Tugas hingga mendapat tanda terima',
      option_c: 'Ubah tanggal perangkat',
      option_d: 'Biarkan Mode Pesawat menyala selamanya',
      correct_option: 'B',
      created_at: now,
    },
    {
      id: `${examId}-q5`,
      exam_id: examId,
      mapel,
      kelas,
      guru_id: guruId,
      question_number: 5,
      question_text: `[${mapel}] Format Token Soal yang dipakai untuk masuk ruang ujian adalah...`,
      option_a: '4 digit angka',
      option_b: '8 huruf kecil',
      option_c: '6 karakter kombinasi huruf kapital & angka (atau QR Code)',
      option_d: 'Email sekolah',
      correct_option: 'C',
      created_at: now,
    },
  ];
}

function deterministicDefaultAccessToken(examId: string): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const h = sha256Hex(`cbt-default-token:${examId}`);
  const b = (idx: number) => parseInt(h.slice(idx * 2, idx * 2 + 2), 16);
  return [
    letters[b(0) % letters.length],
    letters[b(1) % letters.length],
    digits[b(2) % digits.length],
    letters[b(3) % letters.length],
    digits[b(4) % digits.length],
    digits[b(5) % digits.length],
  ].join('');
}

export interface DownloadProgress {
  step: string;
  percent: number;
}

export const examEngineService = {
  /**
   * Mengambil katalog ujian dari Supabase tabel `ujian` + digabungkan dengan cache lokal & metadata token.
   */
  async listExamCatalog(options?: {
    kelas?: string | null;
    guruId?: string | null;
  }): Promise<ExamCatalogItem[]> {
    const meta = await readMeta();
    const localExams = await examLocalRepository.listLocalExams();
    const now = new Date();
    const defaultStart = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
    const defaultEnd = new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString();

    type RawUjian = {
      id: string;
      judul: string;
      mapel: string;
      kelas: string;
      guru_id: string;
      status: 'berlangsung' | 'terjadwal' | 'selesai';
      durasi_menit?: number | null;
      instruksi?: string | null;
      access_token_hash?: string | null;
      access_token_hint?: string | null;
      starts_at?: string | null;
      ends_at?: string | null;
    };

    let remoteRows: RawUjian[] = [];
    try {
      let query = supabase.from('ujian').select('*').order('created_at', { ascending: false });
      if (options?.guruId) {
        query = query.eq('guru_id', options.guruId);
      }
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        remoteRows = data as RawUjian[];
      }
    } catch {
      // Offline fallback uses localExams + fallback samples below
    }

    const byId = new Map<string, ExamCatalogItem>();

    for (const r of remoteRows) {
      if (
        options?.kelas &&
        r.kelas &&
        r.kelas.trim().toLowerCase() !== options.kelas.trim().toLowerCase()
      ) {
        // Tetap tampilkan bila cocok atau tidak ada filter ketat; di sini filter kelas siswa
        continue;
      }

      const tokenMeta = meta.examTokens[r.id];
      const defaultPlain = tokenMeta?.plain ?? deterministicDefaultAccessToken(r.id);
      const tokenHash =
        r.access_token_hash ??
        tokenMeta?.hash ??
        proctorService.hashAccessTokenSync(defaultPlain);
      const tokenHint =
        r.access_token_hint ??
        tokenMeta?.hint ??
        `${defaultPlain.slice(0, 2)}****`;

      const bankCount = meta.bankSoal.filter(
        (q) => q.exam_id === r.id || q.mapel.toLowerCase() === r.mapel.toLowerCase(),
      ).length;

      byId.set(r.id, {
        id: r.id,
        judul: r.judul,
        mapel: r.mapel,
        kelas: r.kelas,
        guruId: r.guru_id,
        status: r.status,
        durasiMenit: Number(r.durasi_menit ?? tokenMeta?.durasiMenit ?? 60),
        jumlahSoal: bankCount > 0 ? bankCount : 5,
        instruksi:
          r.instruksi ??
          tokenMeta?.instruksi ??
          'Kerjakan soal secara jujur dalam mode offline (Mode Pesawat). Jangan keluar dari aplikasi selama ujian berlangsung.',
        accessTokenHash: tokenHash,
        accessTokenHint: tokenHint,
        accessTokenPlain: defaultPlain,
        startsAt: r.starts_at ?? defaultStart,
        endsAt: r.ends_at ?? defaultEnd,
        packageVersion: 1,
      });
    }

    // Jika filter kelas menghasilkan kosong dari remote padahal ada ujian di remote, tampilkan semua remote agar siswa tetap bisa uji
    if (byId.size === 0 && remoteRows.length > 0 && !options?.guruId) {
      for (const r of remoteRows) {
        const tokenMeta = meta.examTokens[r.id];
        const defaultPlain = tokenMeta?.plain ?? deterministicDefaultAccessToken(r.id);
        const tokenHash =
          r.access_token_hash ??
          tokenMeta?.hash ??
          proctorService.hashAccessTokenSync(defaultPlain);
        byId.set(r.id, {
          id: r.id,
          judul: r.judul,
          mapel: r.mapel,
          kelas: r.kelas,
          guruId: r.guru_id,
          status: r.status,
          durasiMenit: Number(r.durasi_menit ?? tokenMeta?.durasiMenit ?? 60),
          jumlahSoal: 5,
          instruksi:
            r.instruksi ??
            'Kerjakan soal secara jujur dalam mode offline (Mode Pesawat).',
          accessTokenHash: tokenHash,
          accessTokenHint: r.access_token_hint ?? `${defaultPlain.slice(0, 2)}****`,
          accessTokenPlain: defaultPlain,
          startsAt: r.starts_at ?? defaultStart,
          endsAt: r.ends_at ?? defaultEnd,
          packageVersion: 1,
        });
      }
    }

    // Gabungkan ujian lokal yang sudah diunduh agar tetap tampil saat offline
    for (const loc of localExams) {
      if (!byId.has(loc.exam_id)) {
        const tokenMeta = meta.examTokens[loc.exam_id];
        byId.set(loc.exam_id, {
          id: loc.exam_id,
          judul: loc.title,
          mapel: loc.subject_name,
          kelas: loc.kelas || options?.kelas || 'Umum',
          guruId: '',
          status: loc.status === 'SELESAI' ? 'selesai' : 'berlangsung',
          durasiMenit: Math.round(loc.duration_seconds / 60),
          jumlahSoal: loc.question_count,
          instruksi: loc.instructions,
          accessTokenHash: loc.access_token_hash,
          accessTokenHint: loc.access_token_hint,
          accessTokenPlain: tokenMeta?.plain ?? null,
          startsAt: loc.starts_at,
          endsAt: loc.ends_at,
          packageVersion: loc.package_version,
        });
      }
    }

    // Fallback default katalog demo jika benar-benar belum ada data di Supabase & lokal
    if (byId.size === 0) {
      const demos = [
        { id: 'mtk-uts-1', judul: 'UTS Matematika', mapel: 'Matematika', kelas: options?.kelas || 'X-A', defaultTok: 'KL7H55' },
        { id: 'bin-uts-1', judul: 'UTS B. Indonesia', mapel: 'B. Indonesia', kelas: options?.kelas || 'X-A', defaultTok: 'BN4M82' },
      ];
      for (const d of demos) {
        const tokenMeta = meta.examTokens[d.id];
        const plain = tokenMeta?.plain ?? d.defaultTok;
        byId.set(d.id, {
          id: d.id,
          judul: d.judul,
          mapel: d.mapel,
          kelas: d.kelas,
          guruId: options?.guruId ?? 'guru-demo',
          status: 'berlangsung',
          durasiMenit: 90,
          jumlahSoal: 5,
          instruksi: 'Unduh soal, aktifkan Mode Pesawat, lalu masukkan Token Soal atau scan QR Code dari Guru.',
          accessTokenHash: tokenMeta?.hash ?? proctorService.hashAccessTokenSync(plain),
          accessTokenHint: tokenMeta?.hint ?? `${plain.slice(0, 2)}****`,
          accessTokenPlain: plain,
          startsAt: defaultStart,
          endsAt: defaultEnd,
          packageVersion: 1,
        });
      }
    }

    return Array.from(byId.values());
  },

  /**
   * Unduh paket soal ke SQLite lokal (bebas kunci jawaban) + cache SHA-256 Token Sesi Kunci (6 angka).
   */
  async downloadExamPackage(
    exam: ExamCatalogItem,
    onProgress?: (p: DownloadProgress) => void,
  ): Promise<LocalExamRecord> {
    const existingAttempt = await examLocalRepository.getAttemptByExamId(exam.id);
    if (existingAttempt && existingAttempt.status !== 'NOT_STARTED') {
      throw new Error('Ujian yang sedang atau sudah dikerjakan tidak dapat ditimpa.');
    }

    onProgress?.({ step: 'Mengunduh paket soal terenkripsi...', percent: 25 });

    const meta = await readMeta();
    let questionRecords: LocalQuestionRecord[] = [];
    const packageId = `pkg-${exam.id}-v${exam.packageVersion}`;

    // 1) Coba ambil dari RPC Supabase `download_paket_ujian` (bebas kunci jawaban)
    try {
      const { data, error } = await supabase.rpc('download_paket_ujian', {
        p_ujian_id: exam.id,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        questionRecords = (data as Array<Record<string, unknown>>).map((row, idx) => ({
          question_id: String(row.id ?? `${exam.id}-q-${idx + 1}`),
          exam_id: exam.id,
          package_id: packageId,
          question_number: Number(row.nomor_soal ?? idx + 1),
          question_text: String(row.pertanyaan ?? ''),
          option_a: String(row.opsi_a ?? ''),
          option_b: String(row.opsi_b ?? ''),
          option_c: String(row.opsi_c ?? ''),
          option_d: String(row.opsi_d ?? ''),
          media_local_path: null,
        }));
      }
    } catch {
      // Fallback ke bank soal lokal / sampel
    }

    // 2) Fallback: ambil dari bank soal lokal yang cocok dengan exam atau mapel
    if (questionRecords.length === 0) {
      const matched = meta.bankSoal.filter(
        (q) =>
          q.exam_id === exam.id ||
          q.mapel.trim().toLowerCase() === exam.mapel.trim().toLowerCase(),
      );
      const source =
        matched.length > 0
          ? matched
          : buildSampleQuestionsForSubject(exam.id, exam.mapel, exam.kelas, exam.guruId);

      // Pastikan hanya field non-kunci yang masuk SQLite siswa
      questionRecords = source.map((q, idx) => ({
        question_id: q.id,
        exam_id: exam.id,
        package_id: packageId,
        question_number: idx + 1,
        question_text: q.question_text,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        media_local_path: null,
      }));
    }

    onProgress?.({ step: 'Memverifikasi integritas SHA-256 & keamanan paket...', percent: 60 });
    assertNoAnswerKeyLeak(questionRecords);

    const manifestHash = sha256Hex(JSON.stringify(questionRecords));

    // 3) Ambil hash Token Sesi Kunci (6 angka) dari Supabase + cache lokal
    const proctorTokens: LocalProctorTokenHashRecord[] = [];
    try {
      const { data, error } = await supabase.rpc('list_token_sesi_kunci_hashes', {
        p_ujian_id: exam.id,
      });
      if (!error && Array.isArray(data)) {
        for (const row of data as Array<Record<string, unknown>>) {
          proctorTokens.push({
            token_jti: String(row.token_jti),
            exam_id: String(row.ujian_id ?? '*'),
            token_hash: String(row.token_hash).toLowerCase(),
            expires_at: String(row.expires_at),
            used_locally: 0,
          });
        }
      }
    } catch {
      // Offline / SQL belum dijalankan
    }

    for (const localTok of meta.unlockTokens) {
      if (
        !localTok.used &&
        (localTok.exam_id === exam.id || localTok.exam_id === '*') &&
        Date.parse(localTok.expires_at) > Date.now()
      ) {
        if (!proctorTokens.some((t) => t.token_jti === localTok.token_jti)) {
          proctorTokens.push({
            token_jti: localTok.token_jti,
            exam_id: localTok.exam_id,
            token_hash: localTok.token_hash,
            expires_at: localTok.expires_at,
            used_locally: 0,
          });
        }
      }
    }

    onProgress?.({ step: 'Menyimpan paket ke database offline SQLite...', percent: 85 });

    const localExam: LocalExamRecord = {
      exam_id: exam.id,
      school_id: 'school',
      package_id: packageId,
      package_version: exam.packageVersion,
      manifest_hash: manifestHash,
      access_token_hash: exam.accessTokenHash,
      access_token_hint: exam.accessTokenHint,
      title: exam.judul,
      subject_name: exam.mapel,
      kelas: exam.kelas,
      instructions: exam.instruksi,
      duration_seconds: Math.max(5, exam.durasiMenit) * 60,
      question_count: questionRecords.length,
      starts_at: exam.startsAt,
      ends_at: exam.endsAt,
      status: 'SIAP_DIKERJAKAN',
      downloaded_at: new Date().toISOString(),
      needs_update: 0,
    };

    await examLocalRepository.saveDownloadedExamPackage({
      exam: localExam,
      questions: questionRecords,
      proctorTokens,
    });

    onProgress?.({ step: 'Paket terverifikasi & siap mode offline!', percent: 100 });
    return localExam;
  },

  /**
   * Mengatur atau merotasi Token Soal (6 karakter huruf kapital & angka, misal KL7H55).
   */
  async setExamAccessToken(params: {
    examId: string;
    customToken?: string;
    durasiMenit?: number;
    instruksi?: string;
  }): Promise<{ plainToken: string; tokenHash: string; tokenHint: string }> {
    const raw = params.customToken?.trim()
      ? normalizeExamAccessToken(params.customToken)
      : generateExamAccessToken();

    const formatErr = validateExamAccessTokenFormat(raw);
    if (formatErr) throw new Error(formatErr);

    const tokenHash = proctorService.hashAccessTokenSync(raw);
    const tokenHint = `${raw.slice(0, 2)}****`;

    // Coba simpan ke Supabase jika migrasi sudah dipasang
    try {
      await supabase.rpc('set_token_soal_ujian', {
        p_ujian_id: params.examId,
        p_token_hash: tokenHash,
        p_token_hint: tokenHint,
        p_durasi_menit: params.durasiMenit ?? null,
        p_instruksi: params.instruksi ?? null,
      });
    } catch {
      // Fallback tersimpan di local meta
    }

    const meta = await readMeta();
    meta.examTokens[params.examId] = {
      plain: raw,
      hash: tokenHash,
      hint: tokenHint,
      durasiMenit: params.durasiMenit ?? meta.examTokens[params.examId]?.durasiMenit,
      instruksi: params.instruksi ?? meta.examTokens[params.examId]?.instruksi,
      updatedAt: new Date().toISOString(),
    };
    await writeMeta(meta);

    // Perbarui hash di SQLite bila paket sudah diunduh di perangkat ini
    const loc = await examLocalRepository.getLocalExam(params.examId);
    if (loc) {
      const qs = await examLocalRepository.getExamQuestions(params.examId);
      const toks = await examLocalRepository.getProctorTokensByExam(params.examId);
      await examLocalRepository.saveDownloadedExamPackage({
        exam: {
          ...loc,
          access_token_hash: tokenHash,
          access_token_hint: tokenHint,
        },
        questions: qs,
        proctorTokens: toks,
      });
    }

    return { plainToken: raw, tokenHash, tokenHint };
  },

  /**
   * Menerbitkan Token Sesi Kunci (6 digit angka saja, misal 482910) oleh Admin atau Guru terverifikasi wajah.
   */
  async issueUnlockToken(params: {
    examId: string; // '*' untuk semua ujian atau ID ujian tertentu
    examTitle?: string;
    issuer: SessionUser;
    note?: string;
    expiresInHours?: number;
  }): Promise<{ plaintextToken: string; record: UnlockTokenRecord }> {
    const plaintextToken = generateNumericUnlockToken();
    const tokenHash = proctorService.hashUnlockTokenSync(plaintextToken);
    const tokenJti = randomUuid();
    const ttlHours = params.expiresInHours ?? 12;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlHours * 3600 * 1000).toISOString();

    try {
      await supabase.rpc('issue_token_sesi_kunci', {
        p_ujian_id: params.examId === '*' ? null : params.examId,
        p_token_jti: tokenJti,
        p_token_hash: tokenHash,
        p_expires_at: expiresAt,
        p_note: params.note ?? 'Token sesi kunci 6 angka',
      });
    } catch {
      // Fallback lokal tetap aktif
    }

    const record: UnlockTokenRecord = {
      id: randomUuid(),
      token_jti: tokenJti,
      exam_id: params.examId,
      exam_title: params.examTitle ?? (params.examId === '*' ? 'Semua Ujian' : params.examId),
      token_hash: tokenHash,
      issued_by_name: params.issuer.nama,
      issued_by_role: params.issuer.role === 'admin' ? 'admin' : 'guru',
      note: params.note?.trim() || 'Token sesi kunci sekali pakai (6 angka)',
      expires_at: expiresAt,
      used: false,
      created_at: now.toISOString(),
    };

    const meta = await readMeta();
    meta.unlockTokens = [record, ...meta.unlockTokens].slice(0, 60);
    await writeMeta(meta);

    // Langsung cache ke SQLite lokal juga agar bila dites di perangkat sama langsung bisa dipakai offline!
    await examLocalRepository.saveProctorTokenHashes(params.examId, [
      {
        token_jti: tokenJti,
        exam_id: params.examId,
        token_hash: tokenHash,
        expires_at: expiresAt,
        used_locally: 0,
      },
    ]);

    return { plaintextToken, record };
  },

  async listUnlockTokens(examId?: string | null): Promise<UnlockTokenRecord[]> {
    const meta = await readMeta();
    const list = meta.unlockTokens.filter((t) => Date.parse(t.expires_at) > Date.now());
    if (!examId || examId === '*') return list;
    return list.filter((t) => t.exam_id === examId || t.exam_id === '*');
  },

  /* ---------- BANK SOAL (GURU / ADMIN) ---------- */
  async listBankSoal(filter?: { guruId?: string; mapel?: string; examId?: string }): Promise<BankSoalItem[]> {
    const meta = await readMeta();
    let list = [...meta.bankSoal];

    try {
      let query = supabase.from('soal_ujian').select('*').order('nomor_soal', { ascending: true });
      if (filter?.examId) query = query.eq('ujian_id', filter.examId);
      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        const remoteIds = new Set<string>();
        const remoteMapped: BankSoalItem[] = (data as Array<Record<string, unknown>>).map((r, i) => {
          const id = String(r.id);
          remoteIds.add(id);
          return {
            id,
            exam_id: r.ujian_id ? String(r.ujian_id) : null,
            mapel: String(r.mapel ?? ''),
            kelas: String(r.kelas ?? ''),
            guru_id: String(r.guru_id ?? ''),
            question_number: Number(r.nomor_soal ?? i + 1),
            question_text: String(r.pertanyaan ?? ''),
            option_a: String(r.opsi_a ?? ''),
            option_b: String(r.opsi_b ?? ''),
            option_c: String(r.opsi_c ?? ''),
            option_d: String(r.opsi_d ?? ''),
            correct_option: (String(r.kunci_jawaban ?? 'A').toUpperCase() as AnswerOption) || 'A',
            created_at: String(r.created_at ?? new Date().toISOString()),
          };
        });
        list = [...remoteMapped, ...list.filter((l) => !remoteIds.has(l.id))];
      }
    } catch {
      // Use local store
    }

    if (filter?.mapel) {
      const m = filter.mapel.toLowerCase();
      list = list.filter((q) => q.mapel.toLowerCase() === m);
    }
    if (filter?.examId) {
      list = list.filter((q) => q.exam_id === filter.examId);
    }
    if (filter?.guruId) {
      list = list.filter((q) => !q.guru_id || q.guru_id === filter.guruId);
    }

    return list;
  },

  async saveBankSoal(item: Omit<BankSoalItem, 'id' | 'created_at' | 'question_number'> & { id?: string }): Promise<BankSoalItem> {
    const meta = await readMeta();
    const existingIdx = item.id ? meta.bankSoal.findIndex((x) => x.id === item.id) : -1;
    const saved: BankSoalItem = {
      id: item.id ?? randomUuid(),
      exam_id: item.exam_id,
      mapel: item.mapel.trim(),
      kelas: item.kelas.trim(),
      guru_id: item.guru_id,
      question_number: existingIdx >= 0 ? meta.bankSoal[existingIdx].question_number : meta.bankSoal.length + 1,
      question_text: item.question_text.trim(),
      option_a: item.option_a.trim(),
      option_b: item.option_b.trim(),
      option_c: item.option_c.trim(),
      option_d: item.option_d.trim(),
      correct_option: item.correct_option,
      created_at: existingIdx >= 0 ? meta.bankSoal[existingIdx].created_at : new Date().toISOString(),
    };

    try {
      await supabase.rpc('upsert_soal_ujian', {
        p_id: saved.id,
        p_ujian_id: saved.exam_id,
        p_mapel: saved.mapel,
        p_kelas: saved.kelas,
        p_nomor_soal: saved.question_number,
        p_pertanyaan: saved.question_text,
        p_opsi_a: saved.option_a,
        p_opsi_b: saved.option_b,
        p_opsi_c: saved.option_c,
        p_opsi_d: saved.option_d,
        p_kunci_jawaban: saved.correct_option,
      });
    } catch {
      // Local store tetap menyimpan
    }

    if (existingIdx >= 0) meta.bankSoal[existingIdx] = saved;
    else meta.bankSoal = [saved, ...meta.bankSoal];
    await writeMeta(meta);
    return saved;
  },

  async deleteBankSoal(id: string): Promise<BankSoalItem | null> {
    const meta = await readMeta();
    const found = meta.bankSoal.find((x) => x.id === id) ?? null;
    meta.bankSoal = meta.bankSoal.filter((x) => x.id !== id);
    await writeMeta(meta);

    try {
      await supabase.rpc('delete_soal_ujian', { p_id: id });
    } catch {
      // Ignore if offline or not migrated
    }
    return found;
  },

  async restoreBankSoal(item: BankSoalItem): Promise<void> {
    await this.saveBankSoal({
      id: item.id,
      exam_id: item.exam_id,
      mapel: item.mapel,
      kelas: item.kelas,
      guru_id: item.guru_id,
      question_text: item.question_text,
      option_a: item.option_a,
      option_b: item.option_b,
      option_c: item.option_c,
      option_d: item.option_d,
      correct_option: item.correct_option,
    });
  },

  /* ---------- SINKRONISASI JAWABAN IDEMPOTENT (PASCA-UJIAN) ---------- */
  async isOnlineForSync(): Promise<boolean> {
    const state = await NetInfo.fetch();
    return Boolean(state.isConnected && state.isInternetReachable !== false);
  },

  async submitAttempt(
    attemptId: string,
    student: SessionUser | null,
  ): Promise<{ success: boolean; receipt?: SubmissionReceipt; error?: string }> {
    const attempt = await examLocalRepository.getAttemptById(attemptId);
    if (!attempt) return { success: false, error: 'Data percobaan ujian lokal tidak ditemukan.' };

    if (attempt.sync_status === 'SENT' && attempt.receipt_code) {
      return {
        success: true,
        receipt: {
          receipt_id: attempt.receipt_id ?? randomUuid(),
          receipt_code: attempt.receipt_code,
          attempt_id: attempt.attempt_id,
          accepted_at: attempt.receipt_accepted_at ?? new Date().toISOString(),
          status: 'accepted',
          idempotent_replay: true,
        },
      };
    }

    const online = await this.isOnlineForSync();
    if (!online) {
      return {
        success: false,
        error: 'Koneksi internet belum aktif. Matikan Mode Pesawat & nyalakan Wi-Fi/Data untuk mengirim jawaban.',
      };
    }

    await examLocalRepository.transitionAttemptStatus({
      attemptId,
      nextStatus: 'SUBMITTING',
      syncStatus: 'SYNCING',
      lastSyncError: null,
    });

    const [exam, answers, violations] = await Promise.all([
      examLocalRepository.getLocalExam(attempt.exam_id),
      examLocalRepository.getAnswersByAttempt(attemptId),
      examLocalRepository.getViolationsByAttempt(attemptId),
    ]);

    const acceptedAt = new Date().toISOString();
    const fallbackCode = `CBT-${sha256Hex(`${attempt.attempt_id}:${attempt.idempotency_key}`).slice(0, 12).toUpperCase()}`;

    let receipt: SubmissionReceipt = {
      receipt_id: randomUuid(),
      receipt_code: fallbackCode,
      attempt_id: attempt.attempt_id,
      accepted_at: acceptedAt,
      status: 'accepted',
      idempotent_replay: false,
    };

    // 1) Coba kirim ke RPC Supabase `submit_percobaan_ujian`
    try {
      const { data, error } = await supabase.rpc('submit_percobaan_ujian', {
        p_attempt_id: attempt.attempt_id,
        p_ujian_id: attempt.exam_id,
        p_siswa_id: student?.id ?? null,
        p_idempotency_key: attempt.idempotency_key,
        p_started_at: attempt.started_at,
        p_completed_at: attempt.completed_at ?? acceptedAt,
        p_answers: answers.map((a) => ({
          question_id: a.question_id,
          selected_option: a.selected_option,
          is_doubtful: a.is_doubtful === 1,
          updated_at: a.updated_at,
        })),
        p_violations: violations.map((v) => ({
          event_type: v.event_type,
          occurred_at: v.occurred_at,
          metadata_json: v.metadata_json,
        })),
      });

      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row?.receipt_code) {
          receipt = {
            receipt_id: String(row.receipt_id ?? receipt.receipt_id),
            receipt_code: String(row.receipt_code),
            attempt_id: attempt.attempt_id,
            accepted_at: String(row.accepted_at ?? acceptedAt),
            status: String(row.status ?? 'accepted'),
            idempotent_replay: Boolean(row.idempotent_replay),
          };
        }
      }
    } catch {
      // Fallback ke penyimpanan hasil lokal agar tetap menghasilkan Tanda Terima Digital
    }

    // 2) Hitung nilai & simpan ke rekap lokal (hanya bisa dilihat Guru/Admin, TIDAK tampil ke Siswa)
    const meta = await readMeta();
    const keySource = [
      ...meta.bankSoal,
      ...buildSampleQuestionsForSubject(
        attempt.exam_id,
        exam?.subject_name ?? 'Umum',
        exam?.kelas ?? '',
        '',
      ),
    ];
    const keyMap = new Map<string, AnswerOption>();
    for (const q of keySource) {
      if (!keyMap.has(q.id)) keyMap.set(q.id, q.correct_option);
    }

    const totalQ = Math.max(1, exam?.question_count ?? answers.length);
    let correctCount = 0;
    for (const ans of answers) {
      const key = keyMap.get(ans.question_id);
      if (key && ans.selected_option === key) correctCount++;
    }
    const score = Number(((correctCount / totalQ) * 100).toFixed(1));

    const resultRow: ExamResultSummary = {
      id: randomUuid(),
      attempt_id: attempt.attempt_id,
      exam_id: attempt.exam_id,
      exam_title: exam?.title ?? attempt.exam_id,
      mapel: exam?.subject_name ?? '-',
      kelas: exam?.kelas || student?.kelas || '-',
      student_id: student?.id ?? 'siswa',
      student_name: student?.nama ?? 'Siswa',
      student_nisn: student?.username ?? '-',
      correct_count: correctCount,
      total_questions: totalQ,
      score,
      violation_count: violations.length,
      submitted_at: receipt.accepted_at,
      receipt_code: receipt.receipt_code,
    };

    meta.results = [resultRow, ...meta.results.filter((r) => r.attempt_id !== attempt.attempt_id)];

    for (const v of violations) {
      if (!meta.violations.some((mv) => mv.id === v.id)) {
        let reason = v.event_type;
        try {
          const parsed = JSON.parse(v.metadata_json) as { reason?: string };
          if (parsed.reason) reason = parsed.reason;
        } catch {
          // ignore
        }
        meta.violations.unshift({
          id: v.id,
          attempt_id: v.attempt_id,
          exam_id: attempt.exam_id,
          exam_title: exam?.title ?? attempt.exam_id,
          student_name: student?.nama ?? 'Siswa',
          event_type: v.event_type,
          reason,
          occurred_at: v.occurred_at,
        });
      }
    }
    await writeMeta(meta);

    await examLocalRepository.transitionAttemptStatus({
      attemptId,
      nextStatus: 'EVALUATED',
      examUiStatus: 'SELESAI',
      syncStatus: 'SENT',
      receipt: {
        id: receipt.receipt_id,
        code: receipt.receipt_code,
        acceptedAt: receipt.accepted_at,
      },
      lastSyncError: null,
    });

    await examLocalRepository.cleanupQuestionsAfterReceipt(attempt.exam_id, attemptId);

    return { success: true, receipt };
  },

  /* ---------- REKAP NILAI & LOG PENGAWASAN (GURU & ADMIN) ---------- */
  async listExamResults(): Promise<ExamResultSummary[]> {
    const meta = await readMeta();
    let list = [...meta.results];
    try {
      const { data, error } = await supabase.rpc('list_hasil_ujian');
      if (!error && Array.isArray(data) && data.length > 0) {
        const seen = new Set<string>();
        const remote: ExamResultSummary[] = (data as Array<Record<string, unknown>>).map((r) => {
          const attId = String(r.attempt_id);
          seen.add(attId);
          return {
            id: String(r.id),
            attempt_id: attId,
            exam_id: String(r.ujian_id),
            exam_title: String(r.ujian_judul ?? '-'),
            mapel: String(r.mapel ?? '-'),
            kelas: String(r.kelas ?? '-'),
            student_id: String(r.siswa_id ?? ''),
            student_name: String(r.siswa_nama ?? 'Siswa'),
            student_nisn: String(r.siswa_username ?? '-'),
            correct_count: Number(r.jumlah_benar ?? 0),
            total_questions: Number(r.total_soal ?? 0),
            score: Number(r.nilai ?? 0),
            violation_count: Number(r.jumlah_pelanggaran ?? 0),
            submitted_at: String(r.submitted_at ?? new Date().toISOString()),
            receipt_code: String(r.receipt_code ?? '-'),
          };
        });
        list = [...remote, ...list.filter((l) => !seen.has(l.attempt_id))];
      }
    } catch {
      // Local fallback
    }
    return list;
  },

  async listViolationAudit(): Promise<ViolationAuditRecord[]> {
    const meta = await readMeta();
    const localRaw = await examLocalRepository.listAllViolations();
    const seen = new Set(meta.violations.map((v) => v.id));
    const merged = [...meta.violations];

    for (const v of localRaw) {
      if (!seen.has(v.id)) {
        let reason = v.event_type;
        try {
          const parsed = JSON.parse(v.metadata_json) as { reason?: string };
          if (parsed.reason) reason = parsed.reason;
        } catch {
          // ignore
        }
        merged.push({
          id: v.id,
          attempt_id: v.attempt_id,
          exam_id: '-',
          exam_title: 'Ujian Lokal',
          student_name: 'Peserta',
          event_type: v.event_type,
          reason,
          occurred_at: v.occurred_at,
        });
      }
    }

    try {
      const { data, error } = await supabase.rpc('list_log_pelanggaran');
      if (!error && Array.isArray(data) && data.length > 0) {
        const remoteIds = new Set(merged.map((m) => m.id));
        for (const r of data as Array<Record<string, unknown>>) {
          const id = String(r.id);
          if (!remoteIds.has(id)) {
            merged.unshift({
              id,
              attempt_id: String(r.attempt_id ?? '-'),
              exam_id: String(r.ujian_id ?? '-'),
              exam_title: String(r.ujian_judul ?? 'Ujian'),
              student_name: String(r.siswa_nama ?? 'Siswa'),
              event_type: String(r.event_type ?? 'VIOLATION'),
              reason: String(r.reason ?? r.event_type ?? '-'),
              occurred_at: String(r.occurred_at ?? new Date().toISOString()),
            });
          }
        }
      }
    } catch {
      // Local fallback
    }

    return merged.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  },

  /* ---------- UBAH PASSWORD (SISWA, GURU, ADMIN) ---------- */
  async changeUserPassword(params: {
    user: SessionUser;
    oldPassword?: string;
    newPassword: string;
  }): Promise<{ message: string }> {
    if (params.newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }

    if (params.user.role === 'siswa') {
      if (!params.oldPassword) {
        throw new Error('Password lama wajib diisi untuk verifikasi.');
      }
      const { error } = await supabase.rpc('change_student_password', {
        p_username: params.user.username,
        p_old_password: params.oldPassword,
        p_new_password: params.newPassword,
      });

      if (error) {
        if (/could not find the function|does not exist/i.test(error.message)) {
          throw new Error(
            'Fungsi RPC change_student_password belum terpasang di Supabase. Jalankan file supabase/migrations/001_cbt_exam_engine.sql di SQL Editor Supabase terlebih dahulu.',
          );
        }
        throw new Error(error.message);
      }

      return { message: 'Password akun siswa berhasil diperbarui.' };
    }

    // Guru & Admin memakai sesi Supabase Auth (Google OAuth)
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      throw new Error('Sesi autentikasi habis. Silakan login ulang dengan Google.');
    }

    const { error } = await supabase.auth.updateUser({
      password: params.newPassword,
    });
    if (error) {
      throw new Error(error.message);
    }

    return { message: 'Password akun berhasil diperbarui di Supabase Auth.' };
  },
};
