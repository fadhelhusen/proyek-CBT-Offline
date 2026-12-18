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
import { faceAiService } from '@/services/faceAiService';
import { guruOwnsMapel } from '@/constants/mapel';
import { formatFriendlyError } from '@/utils/friendlyError';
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
      question_text: `[${mapel}] Kelebihan mengerjakan ujian tanpa internet di aplikasi ini adalah...`,
      option_a: 'Jawaban tersimpan aman di HP meski koneksi terputus',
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
      question_text: `[${mapel}] Tujuan mengaktifkan Mode Pesawat sebelum masuk ruang ujian adalah...`,
      option_a: 'Menghemat kuota internet',
      option_b: 'Menjaga kejujuran dan fokus selama ujian berlangsung',
      option_c: 'Mempercepat pengisian baterai',
      option_d: 'Menghapus aplikasi lain di HP',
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
      question_text: `[${mapel}] Jika ujian dijeda karena keluar dari aplikasi, siswa harus...`,
      option_a: 'Mematikan HP secara paksa',
      option_b: 'Menghapus aplikasi dan memasang ulang',
      option_c: 'Meminta kode pembuka 6 angka kepada pengawas atau admin',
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
      question_text: `[${mapel}] Setelah selesai mengerjakan ujian, langkah terakhir agar jawaban diterima guru adalah...`,
      option_a: 'Langsung keluar akun tanpa mengirim jawaban',
      option_b: 'Nyalakan internet lalu kirim jawaban di menu Tugas hingga muncul bukti kirim',
      option_c: 'Ubah tanggal di HP',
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
      question_text: `[${mapel}] Bentuk Kode Masuk Ujian yang digunakan untuk mulai mengerjakan soal adalah...`,
      option_a: '4 digit angka',
      option_b: '8 huruf kecil',
      option_c: '6 huruf kapital dan angka (atau lewat scan QR)',
      option_d: 'Alamat email sekolah',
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
    mapel?: string | null;
  }): Promise<ExamCatalogItem[]> {
    const meta = await readMeta();
    const localExams = await examLocalRepository.listLocalExams();
    const now = new Date();
    const defaultStart = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
    const defaultEnd = new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString();
    const mapelFilter = options?.mapel?.trim() || '';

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
      if (options?.guruId && !mapelFilter) {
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
      if (mapelFilter && !guruOwnsMapel(mapelFilter, r.mapel)) {
        continue;
      }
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
          'Kerjakan ujian dengan jujur dalam Mode Pesawat, dan tetap di aplikasi sampai selesai.',
        accessTokenHash: tokenHash,
        accessTokenHint: tokenHint,
        accessTokenPlain: defaultPlain,
        startsAt: r.starts_at ?? defaultStart,
        endsAt: r.ends_at ?? defaultEnd,
        packageVersion: 1,
      });
    }

    // Jika filter kelas menghasilkan kosong dari remote padahal ada ujian di remote, tampilkan semua remote agar siswa tetap bisa uji
    if (byId.size === 0 && remoteRows.length > 0 && !options?.guruId && !mapelFilter) {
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
            'Kerjakan ujian dengan jujur dalam Mode Pesawat.',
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
      if (mapelFilter && !guruOwnsMapel(mapelFilter, loc.subject_name)) {
        continue;
      }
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

    // Fallback default katalog demo jika benar-benar belum ada data di Supabase & lokal (khusus non-guru / siswa)
    if (byId.size === 0 && !options?.guruId && !mapelFilter) {
      const demos = [
        { id: 'mtk-uts-1', judul: 'UTS Matematika', mapel: 'Matematika', kelas: options?.kelas || '7', defaultTok: 'KL7H55' },
        { id: 'bin-uts-1', judul: 'UTS B. Indonesia', mapel: 'B. Indonesia', kelas: options?.kelas || '7', defaultTok: 'BN4M82' },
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
          instruksi: 'Siapkan soal, aktifkan Mode Pesawat, lalu masukkan Kode Masuk atau scan QR dari gurumu.',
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
      throw new Error('Ujian ini sudah atau sedang kamu kerjakan.');
    }

    onProgress?.({ step: 'Menyiapkan soal ujian...', percent: 25 });

    const meta = await readMeta();
    let questionRecords: LocalQuestionRecord[] = [];
    const packageId = `pkg-${exam.id}-v${exam.packageVersion}`;

    // 1) Coba ambil dari RPC Supabase `download_paket_ujian` (bebas kunci jawaban)
    try {
      const { data, error } = await supabase.rpc('download_paket_ujian', {
        p_ujian_id: exam.id,
      });
      if (!error && Array.isArray(data) && data.length > 0) {
        questionRecords = (data as Record<string, unknown>[]).map((row, idx) => ({
          question_id: String(row.id ?? `${exam.id}-q-${idx + 1}`),
          exam_id: exam.id,
          package_id: packageId,
          question_number: Number(row.nomor_soal ?? idx + 1),
          question_text: String(row.pertanyaan ?? ''),
          question_image: row.gambar_soal ? String(row.gambar_soal) : null,
          option_a: String(row.opsi_a ?? ''),
          option_a_image: row.gambar_opsi_a ? String(row.gambar_opsi_a) : null,
          option_b: String(row.opsi_b ?? ''),
          option_b_image: row.gambar_opsi_b ? String(row.gambar_opsi_b) : null,
          option_c: String(row.opsi_c ?? ''),
          option_c_image: row.gambar_opsi_c ? String(row.gambar_opsi_c) : null,
          option_d: String(row.opsi_d ?? ''),
          option_d_image: row.gambar_opsi_d ? String(row.gambar_opsi_d) : null,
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
        question_image: q.question_image ?? null,
        option_a: q.option_a,
        option_a_image: q.option_a_image ?? null,
        option_b: q.option_b,
        option_b_image: q.option_b_image ?? null,
        option_c: q.option_c,
        option_c_image: q.option_c_image ?? null,
        option_d: q.option_d,
        option_d_image: q.option_d_image ?? null,
        media_local_path: null,
      }));
    }

    onProgress?.({ step: 'Memeriksa kelengkapan soal...', percent: 60 });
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

    onProgress?.({ step: 'Menyimpan soal agar bisa dibuka tanpa internet...', percent: 85 });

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

    onProgress?.({ step: 'Soal siap dikerjakan!', percent: 100 });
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
      note: params.note?.trim() || 'Kode pembuka sekali pakai (6 angka)',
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

  /**
   * Mengambil daftar peserta ujian (siswa aktif) untuk menampilkan kode pembuka harian 6 angka.
   * Menyimpan cache lokal agar pengawas tetap bisa melihat daftar siswa meski koneksi lambat/offline.
   */
  async listStudentsForUnlockKeys(): Promise<
    Array<{ id: string; username: string; nama: string; kelas: string }>
  > {
    const CACHE_KEY = 'cbt_students_unlock_cache_v1';
    type StudentRow = { id: string; username: string; nama: string; kelas: string };

    const mapRows = (raw: Array<Record<string, unknown>>): StudentRow[] =>
      raw
        .filter((r) => !r.role || String(r.role) === 'siswa')
        .filter((r) => r.is_active !== false)
        .map((r) => ({
          id: String(r.id ?? r.username ?? ''),
          username: String(r.username ?? ''),
          nama: String(r.nama ?? ''),
          kelas: String(r.kelas ?? ''),
        }))
        .filter((r) => r.nama.trim().length > 0)
        .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));

    // 1) Coba RPC staff_list_students (berlaku untuk Admin & Guru)
    try {
      const { data, error } = await supabase.rpc('staff_list_students');
      if (!error && Array.isArray(data) && data.length > 0) {
        const list = mapRows(data as Array<Record<string, unknown>>);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list)).catch(() => {});
        return list;
      }
    } catch {
      // Lanjut fallback
    }

    // 2) Fallback: admin_list_users (khusus Admin bila migrasi terbaru belum dijalankan)
    try {
      const { data, error } = await supabase.rpc('admin_list_users');
      if (!error && Array.isArray(data) && data.length > 0) {
        const list = mapRows(data as Array<Record<string, unknown>>);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list)).catch(() => {});
        return list;
      }
    } catch {
      // Lanjut fallback
    }

    // 3) Fallback: query langsung tabel users
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, username, nama, kelas, role, is_active')
        .eq('role', 'siswa')
        .order('nama', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        const list = mapRows(data as Array<Record<string, unknown>>);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list)).catch(() => {});
        return list;
      }
    } catch {
      // Lanjut fallback cache
    }

    // 4) Fallback cache lokal offline
    try {
      const cached = await AsyncStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as StudentRow[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Abaikan
    }

    return [];
  },

  /* ---------- KELOLA UJIAN KHUSUS GURU (TERBATAS MAPEL PENGAMPU) ---------- */
  async saveGuruExam(params: {
    id?: string;
    judul: string;
    mapel?: string;
    kelas: string;
    status: 'berlangsung' | 'terjadwal' | 'selesai';
    durasiMenit?: number;
    instruksi?: string;
  }): Promise<{ id: string }> {
    const { data, error } = await supabase.rpc('guru_upsert_ujian', {
      p_id: params.id ?? null,
      p_judul: params.judul.trim(),
      p_kelas: params.kelas.trim(),
      p_status: params.status,
      p_durasi_menit: Math.max(5, Math.round(params.durasiMenit ?? 60)),
      p_instruksi: params.instruksi?.trim() || null,
      p_mapel: params.mapel?.trim() || null,
    });
    if (error) {
      throw new Error(formatFriendlyError(error, 'Gagal menyimpan ujian.'));
    }
    return { id: String(data ?? params.id ?? '') };
  },

  async deleteGuruExam(examId: string): Promise<void> {
    const { error } = await supabase.rpc('guru_delete_ujian', {
      p_id: examId,
    });
    if (error) {
      throw new Error(formatFriendlyError(error, 'Gagal menghapus ujian.'));
    }
  },

  /* ---------- BANK SOAL / PORTAL SOAL (GURU & ADMIN) ---------- */
  async listBankSoal(filter?: {
    guruId?: string;
    mapel?: string | null;
    examId?: string;
  }): Promise<BankSoalItem[]> {
    const meta = await readMeta();
    const localById = new Map<string, BankSoalItem>(meta.bankSoal.map((item) => [item.id, item]));
    let list = [...meta.bankSoal];

    let loadedViaRpc = false;
    try {
      const { data, error } = await supabase.rpc('list_soal_ujian_staff', {
        p_ujian_id: filter?.examId ?? null,
      });
      if (!error && Array.isArray(data)) {
        loadedViaRpc = true;
        const remoteIds = new Set<string>();
        const remoteMapped: BankSoalItem[] = (data as Array<Record<string, unknown>>).map((r, i) => {
          const id = String(r.id);
          remoteIds.add(id);
          const rawKey = String(r.kunci_jawaban ?? localById.get(id)?.correct_option ?? 'A').toUpperCase();
          const key: AnswerOption =
            rawKey === 'A' || rawKey === 'B' || rawKey === 'C' || rawKey === 'D' ? rawKey : 'A';
          return {
            id,
            exam_id: r.ujian_id ? String(r.ujian_id) : null,
            mapel: String(r.mapel ?? ''),
            kelas: String(r.kelas ?? ''),
            guru_id: String(r.guru_id ?? ''),
            question_number: Number(r.nomor_soal ?? i + 1),
            question_text: String(r.pertanyaan ?? ''),
            question_image: r.gambar_soal ? String(r.gambar_soal) : localById.get(id)?.question_image ?? null,
            option_a: String(r.opsi_a ?? ''),
            option_a_image: r.gambar_opsi_a ? String(r.gambar_opsi_a) : localById.get(id)?.option_a_image ?? null,
            option_b: String(r.opsi_b ?? ''),
            option_b_image: r.gambar_opsi_b ? String(r.gambar_opsi_b) : localById.get(id)?.option_b_image ?? null,
            option_c: String(r.opsi_c ?? ''),
            option_c_image: r.gambar_opsi_c ? String(r.gambar_opsi_c) : localById.get(id)?.option_c_image ?? null,
            option_d: String(r.opsi_d ?? ''),
            option_d_image: r.gambar_opsi_d ? String(r.gambar_opsi_d) : localById.get(id)?.option_d_image ?? null,
            correct_option: key,
            created_at: String(r.created_at ?? new Date().toISOString()),
          };
        });
        list = [...remoteMapped, ...list.filter((l) => !remoteIds.has(l.id))];
      }
    } catch {
      // Fallback ke query tabel langsung bila RPC 002 belum terpasang
    }

    if (!loadedViaRpc) {
      try {
        let query = supabase.from('soal_ujian').select('*').order('nomor_soal', { ascending: true });
        if (filter?.examId) query = query.eq('ujian_id', filter.examId);
        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          const remoteIds = new Set<string>();
          const remoteMapped: BankSoalItem[] = (data as Array<Record<string, unknown>>).map((r, i) => {
            const id = String(r.id);
            remoteIds.add(id);
            const rawKey = String(r.kunci_jawaban ?? localById.get(id)?.correct_option ?? 'A').toUpperCase();
            const key: AnswerOption =
              rawKey === 'A' || rawKey === 'B' || rawKey === 'C' || rawKey === 'D' ? rawKey : 'A';
            return {
              id,
              exam_id: r.ujian_id ? String(r.ujian_id) : null,
              mapel: String(r.mapel ?? ''),
              kelas: String(r.kelas ?? ''),
              guru_id: String(r.guru_id ?? ''),
              question_number: Number(r.nomor_soal ?? i + 1),
              question_text: String(r.pertanyaan ?? ''),
              question_image: r.gambar_soal ? String(r.gambar_soal) : localById.get(id)?.question_image ?? null,
              option_a: String(r.opsi_a ?? ''),
              option_a_image: r.gambar_opsi_a ? String(r.gambar_opsi_a) : localById.get(id)?.option_a_image ?? null,
              option_b: String(r.opsi_b ?? ''),
              option_b_image: r.gambar_opsi_b ? String(r.gambar_opsi_b) : localById.get(id)?.option_b_image ?? null,
              option_c: String(r.opsi_c ?? ''),
              option_c_image: r.gambar_opsi_c ? String(r.gambar_opsi_c) : localById.get(id)?.option_c_image ?? null,
              option_d: String(r.opsi_d ?? ''),
              option_d_image: r.gambar_opsi_d ? String(r.gambar_opsi_d) : localById.get(id)?.option_d_image ?? null,
              correct_option: key,
              created_at: String(r.created_at ?? new Date().toISOString()),
            };
          });
          list = [...remoteMapped, ...list.filter((l) => !remoteIds.has(l.id))];
        }
      } catch {
        // Use local store
      }
    }

    if (filter?.mapel && filter.mapel.trim()) {
      list = list.filter((q) => guruOwnsMapel(filter.mapel, q.mapel));
    }
    if (filter?.examId) {
      list = list.filter((q) => q.exam_id === filter.examId);
    }
    if (filter?.guruId && !filter?.mapel) {
      list = list.filter((q) => !q.guru_id || q.guru_id === filter.guruId);
    }

    return list.sort((a, b) => a.question_number - b.question_number);
  },

  async saveBankSoal(
    item: Omit<BankSoalItem, 'id' | 'created_at' | 'question_number'> & {
      id?: string;
      question_number?: number;
    },
  ): Promise<BankSoalItem> {
    const meta = await readMeta();
    const existingIdx = item.id ? meta.bankSoal.findIndex((x) => x.id === item.id) : -1;
    const sameScopeCount = meta.bankSoal.filter(
      (x) => (item.exam_id ? x.exam_id === item.exam_id : x.mapel.toLowerCase() === item.mapel.trim().toLowerCase()),
    ).length;

    const saved: BankSoalItem = {
      id: item.id ?? randomUuid(),
      exam_id: item.exam_id,
      mapel: item.mapel.trim(),
      kelas: item.kelas.trim(),
      guru_id: item.guru_id,
      question_number:
        item.question_number ??
        (existingIdx >= 0 ? meta.bankSoal[existingIdx].question_number : sameScopeCount + 1),
      question_text: item.question_text.trim(),
      question_image: item.question_image ?? null,
      option_a: item.option_a.trim(),
      option_a_image: item.option_a_image ?? null,
      option_b: item.option_b.trim(),
      option_b_image: item.option_b_image ?? null,
      option_c: item.option_c.trim(),
      option_c_image: item.option_c_image ?? null,
      option_d: item.option_d.trim(),
      option_d_image: item.option_d_image ?? null,
      correct_option: item.correct_option,
      created_at: existingIdx >= 0 ? meta.bankSoal[existingIdx].created_at : new Date().toISOString(),
    };

    try {
      const rpcRes = await supabase.rpc('upsert_soal_ujian', {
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
        p_gambar_soal: saved.question_image,
        p_gambar_opsi_a: saved.option_a_image,
        p_gambar_opsi_b: saved.option_b_image,
        p_gambar_opsi_c: saved.option_c_image,
        p_gambar_opsi_d: saved.option_d_image,
      });
      if (rpcRes.error && /could not find the function/i.test(rpcRes.error.message)) {
        const fallback = await supabase.rpc('upsert_soal_ujian', {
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
        if (fallback.error && /ditolak|hanya guru|mata pelajaran/i.test(fallback.error.message)) {
          throw new Error(formatFriendlyError(fallback.error, 'Kamu tidak memiliki izin menyimpan soal untuk mata pelajaran ini.'));
        }
      } else if (rpcRes.error && /ditolak|hanya guru|mata pelajaran/i.test(rpcRes.error.message)) {
        throw new Error(formatFriendlyError(rpcRes.error, 'Kamu tidak memiliki izin menyimpan soal untuk mata pelajaran ini.'));
      }
    } catch (err) {
      if (err instanceof Error && /izin|ditolak|mata pelajaran|hanya guru/i.test(err.message)) {
        throw err;
      }
      // Offline fallback: simpan di local store
    }

    if (existingIdx >= 0) meta.bankSoal[existingIdx] = saved;
    else meta.bankSoal = [...meta.bankSoal, saved];
    await writeMeta(meta);
    return saved;
  },

  async saveBankSoalBulk(
    items: Array<Omit<BankSoalItem, 'id' | 'created_at' | 'question_number'>>,
    startingNumber = 1,
  ): Promise<BankSoalItem[]> {
    const savedAll: BankSoalItem[] = [];
    for (let i = 0; i < items.length; i++) {
      const saved = await this.saveBankSoal({
        ...items[i],
        question_number: startingNumber + i,
      });
      savedAll.push(saved);
    }
    return savedAll;
  },

  async deleteBankSoal(id: string): Promise<BankSoalItem | null> {
    const meta = await readMeta();
    const found = meta.bankSoal.find((x) => x.id === id) ?? null;

    try {
      const { error } = await supabase.rpc('delete_soal_ujian', { p_id: id });
      if (error && /ditolak|hanya guru|mata pelajaran/i.test(error.message)) {
        throw new Error(formatFriendlyError(error, 'Kamu tidak memiliki izin menghapus soal ini.'));
      }
    } catch (err) {
      if (err instanceof Error && /izin|ditolak|mata pelajaran|hanya guru/i.test(err.message)) {
        throw err;
      }
      // Ignore if offline or not migrated
    }

    meta.bankSoal = meta.bankSoal.filter((x) => x.id !== id);
    await writeMeta(meta);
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
      question_image: item.question_image ?? null,
      option_a: item.option_a,
      option_a_image: item.option_a_image ?? null,
      option_b: item.option_b,
      option_b_image: item.option_b_image ?? null,
      option_c: item.option_c,
      option_c_image: item.option_c_image ?? null,
      option_d: item.option_d,
      option_d_image: item.option_d_image ?? null,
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
    if (!attempt) return { success: false, error: 'Data jawaban ujian tidak ditemukan di HP ini.' };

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
        error: 'Internet belum menyala. Matikan Mode Pesawat dan hubungkan Wi-Fi atau data dulu ya.',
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

  /* ---------- REKAP NILAI, RESET UJIAN SISWA, & LOG PENGAWASAN (GURU & ADMIN) ---------- */
  async listExamResults(filter?: { mapel?: string | null }): Promise<ExamResultSummary[]> {
    const meta = await readMeta();
    let list = [...meta.results];
    try {
      const { data, error } = await supabase.rpc('list_hasil_ujian');
      if (!error && Array.isArray(data) && data.length > 0) {
        const seen = new Set<string>();
        const remote: ExamResultSummary[] = (data as Record<string, unknown>[]).map((r) => {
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

    if (filter?.mapel && filter.mapel.trim()) {
      list = list.filter((r) => guruOwnsMapel(filter.mapel, r.mapel));
    }

    return list;
  },

  /**
   * Mereset ujian siswa yang sedang mengerjakan maupun sudah selesai mengerjakan.
   * Admin dapat mereset semua ujian; Guru hanya dapat mereset ujian mata pelajarannya sendiri.
   */
  async resetStudentExamAttempt(params: {
    examId: string;
    studentId: string;
    studentName?: string;
    reason?: string;
  }): Promise<{ resetAt: string }> {
    const RESET_QUEUE_KEY = 'cbt_local_exam_resets_v1';
    let resetAt = new Date().toISOString();

    const { data, error } = await supabase.rpc('staff_reset_ujian_siswa', {
      p_ujian_id: params.examId,
      p_siswa_id: params.studentId,
      p_reason: params.reason?.trim() || null,
    });

    if (error) {
      if (/ditolak|hanya admin|mata pelajaran|tidak ditemukan/i.test(error.message)) {
        throw new Error(formatFriendlyError(error, 'Kamu tidak memiliki izin mereset ujian siswa ini.'));
      }
      // Jika RPC belum dipasang atau offline, tetap lanjut reset lokal agar tidak macet
    } else if (data) {
      resetAt = String(data);
    }

    // Bersihkan hasil lokal & log lokal terkait siswa dan ujian tersebut
    const meta = await readMeta();
    meta.results = meta.results.filter(
      (r) => !(r.exam_id === params.examId && r.student_id === params.studentId),
    );
    await writeMeta(meta);

    // Simpan sinyal reset lokal untuk perangkat yang sama
    try {
      const raw = await AsyncStorage.getItem(RESET_QUEUE_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, Record<string, string>>) : {};
      if (!map[params.studentId]) map[params.studentId] = {};
      map[params.studentId][params.examId] = resetAt;
      await AsyncStorage.setItem(RESET_QUEUE_KEY, JSON.stringify(map));
    } catch {
      // Abaikan
    }

    // Bersihkan attempt lokal & status verifikasi wajah pengawas di perangkat ini jika ada
    try {
      await examLocalRepository.resetLocalExamAttempt(params.examId);
      await faceAiService.clearExamProctorFaceVerified(params.examId);
    } catch {
      // Abaikan
    }

    return { resetAt };
  },

  /**
   * Mengambil riwayat reset ujian siswa (Admin: semua; Guru: mapel miliknya).
   */
  async listExamResets(examId?: string): Promise<
    {
      id: string;
      exam_id: string;
      student_id: string;
      student_name: string;
      student_username: string;
      exam_title: string;
      mapel: string;
      reset_at: string;
      reason: string;
    }[]
  > {
    try {
      const { data, error } = await supabase.rpc('staff_list_reset_ujian', {
        p_ujian_id: examId ?? null,
      });
      if (!error && Array.isArray(data)) {
        return (data as Record<string, unknown>[]).map((r) => ({
          id: String(r.id ?? ''),
          exam_id: String(r.ujian_id ?? ''),
          student_id: String(r.siswa_id ?? ''),
          student_name: String(r.siswa_nama ?? 'Siswa'),
          student_username: String(r.siswa_username ?? '-'),
          exam_title: String(r.ujian_judul ?? '-'),
          mapel: String(r.mapel ?? '-'),
          reset_at: String(r.reset_at ?? new Date().toISOString()),
          reason: String(r.reason ?? ''),
        }));
      }
    } catch {
      // Offline / RPC belum dijalankan
    }
    return [];
  },

  /**
   * Dipanggil otomatis di sisi siswa (Home, Daftar Ujian, Detail Ujian, Tugas).
   * Jika Admin/Guru baru saja mereset ujian siswa ini, sesi lokal yang sedang berjalan
   * maupun sudah selesai akan dibersihkan otomatis sehingga siswa bisa mengerjakan ulang.
   */
  async syncPendingResetsForStudent(studentId?: string | null): Promise<string[]> {
    if (!studentId) return [];

    const APPLIED_KEY = 'cbt_applied_exam_resets_v1';
    const LOCAL_QUEUE_KEY = 'cbt_local_exam_resets_v1';
    const resetsByExam = new Map<string, string>();

    // 1) Ambil sinyal reset dari Supabase
    try {
      const { data, error } = await supabase.rpc('get_my_exam_resets', {
        p_siswa_id: studentId,
      });
      if (!error && Array.isArray(data)) {
        for (const r of data as Record<string, unknown>[]) {
          const exId = String(r.ujian_id ?? '');
          const at = String(r.reset_at ?? '');
          if (exId && at) resetsByExam.set(exId, at);
        }
      }
    } catch {
      // Offline: tetap cek sinyal reset lokal
    }

    // 2) Gabungkan sinyal reset lokal (jika diuji di perangkat yang sama)
    try {
      const rawLocal = await AsyncStorage.getItem(LOCAL_QUEUE_KEY);
      if (rawLocal) {
        const localMap = JSON.parse(rawLocal) as Record<string, Record<string, string>>;
        const forStudent = localMap[studentId];
        if (forStudent) {
          for (const [exId, at] of Object.entries(forStudent)) {
            const prev = resetsByExam.get(exId);
            if (!prev || Date.parse(at) > Date.parse(prev)) {
              resetsByExam.set(exId, at);
            }
          }
        }
      }
    } catch {
      // Abaikan
    }

    if (resetsByExam.size === 0) return [];

    let appliedAll: Record<string, Record<string, string>> = {};
    try {
      const rawApplied = await AsyncStorage.getItem(APPLIED_KEY);
      if (rawApplied) {
        appliedAll = JSON.parse(rawApplied) as Record<string, Record<string, string>>;
      }
    } catch {
      appliedAll = {};
    }
    const appliedForStudent = appliedAll[studentId] ?? {};
    const appliedExamIds: string[] = [];

    for (const [examId, resetAt] of resetsByExam.entries()) {
      const lastApplied = appliedForStudent[examId];
      if (lastApplied && Date.parse(lastApplied) >= Date.parse(resetAt)) {
        continue;
      }

      const att = await examLocalRepository.getAttemptByExamId(examId);
      const attTs = att ? Date.parse(att.started_at || att.last_checkpoint_at || '') : 0;
      const resetTs = Date.parse(resetAt);

      // Reset jika belum ada attempt baru setelah waktu reset
      if (!att || Number.isNaN(attTs) || Number.isNaN(resetTs) || attTs <= resetTs) {
        await examLocalRepository.resetLocalExamAttempt(examId);
        await faceAiService.clearExamProctorFaceVerified(examId);
        appliedExamIds.push(examId);
      }

      appliedForStudent[examId] = resetAt;
    }

    appliedAll[studentId] = appliedForStudent;
    await AsyncStorage.setItem(APPLIED_KEY, JSON.stringify(appliedAll)).catch(() => {});
    return appliedExamIds;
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
      throw new Error('Kata sandi baru minimal 6 karakter.');
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const hasGoogleSession = Boolean(sessionData.session);

    // Siswa atau Admin yang masuk dengan username & sandi (tanpa sesi Google)
    if (params.user.role === 'siswa' || !hasGoogleSession) {
      if (!params.oldPassword) {
        throw new Error('Masukkan kata sandi lamamu dulu ya.');
      }

      const rpcName =
        params.user.role === 'siswa' ? 'change_account_password' : 'change_account_password';
      const { error } = await supabase.rpc(rpcName, {
        p_username: params.user.username,
        p_old_password: params.oldPassword,
        p_new_password: params.newPassword,
      });

      if (error) {
        // Fallback ke RPC lama `change_student_password` khusus siswa jika migrasi 002 belum dijalankan
        if (
          params.user.role === 'siswa' &&
          /could not find the function|does not exist/i.test(error.message)
        ) {
          const retry = await supabase.rpc('change_student_password', {
            p_username: params.user.username,
            p_old_password: params.oldPassword,
            p_new_password: params.newPassword,
          });
          if (retry.error) {
            throw new Error(formatFriendlyError(retry.error, 'Gagal mengubah kata sandi.'));
          }
          return { message: 'Kata sandi berhasil diperbarui!' };
        }
        throw new Error(formatFriendlyError(error, 'Gagal mengubah kata sandi.'));
      }

      return { message: 'Kata sandi berhasil diperbarui!' };
    }

    // Guru & Admin yang masuk dengan akun Google
    const { error } = await supabase.auth.updateUser({
      password: params.newPassword,
    });
    if (error) {
      throw new Error(formatFriendlyError(error, 'Gagal memperbarui kata sandi.'));
    }

    return { message: 'Kata sandi berhasil diperbarui!' };
  },
};
