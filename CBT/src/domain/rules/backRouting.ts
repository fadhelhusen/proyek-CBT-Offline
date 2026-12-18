import type { Role } from '@/constants/roles';

export type HistoryEntry = {
  pathname: string;
  params?: Record<string, string>;
};

export type BackResolution =
  | { action: 'block'; reason: string }
  | { action: 'exit_confirm' }
  | { action: 'ignore' }
  | { action: 'navigate'; pathname: string; params?: Record<string, string>; replace?: boolean };

const ROLE_HOME_PATH: Record<Role, string> = {
  siswa: '/home-dashboard',
  guru: '/dashboard-guru',
  admin: '/dashboard-admin',
};

/**
 * Rute yang tidak boleh dijadikan tujuan "kembali" otomatis dari stack.
 */
export const NON_RETURNABLE_ROUTES = new Set([
  '/',
  '/index',
  '/splash',
  '/verification',
  '/login-error',
  '/auth/callback',
  '/google-register',
  '/exam-room',
  '/exam-completed',
  '/token-ujian',
  '/exam-readiness',
  '/exam-lock-timeline',
  '/verifikasi-wajah',
]);

export const ROOT_ROUTES = new Set([
  '/login',
  '/home-dashboard',
  '/dashboard-guru',
  '/dashboard-admin',
]);

const BOOT_ROUTES = new Set(['/', '/index', '/splash']);
const AUTH_SUB_ROUTES = new Set(['/verification', '/login-error', '/auth/callback', '/google-register']);
const STUDENT_TAB_ROUTES = new Set(['/ujian-list', '/tugas']);
const ADMIN_ONLY_ROUTES = new Set([
  '/kelola-akun',
  '/persetujuan-akun',
  '/kelola-ujian',
  '/kelas-mapel',
  '/token-kunci',
  '/sinkronisasi',
  '/laporan',
]);
const SHARED_STAFF_ROUTES = new Set([
  '/kelola-ujian-guru',
  '/pengawasan',
  '/rekap-nilai',
]);

/**
 * Menentukan aksi Back secara deterministik untuk setiap halaman & peran.
 */
export function resolveBackAction(input: {
  pathname: string;
  params?: Record<string, string>;
  role?: Role | null;
  blockReason?: string | null;
  fallbackExamId?: string | null;
  fallbackExamTitle?: string | null;
  previousEntry?: HistoryEntry | null;
}): BackResolution {
  const { pathname, params, role, blockReason, previousEntry } = input;
  const roleHome = role ? ROLE_HOME_PATH[role] : '/login';

  // 1. Jangan keluar saat splash / boot
  if (BOOT_ROUTES.has(pathname)) {
    return { action: 'ignore' };
  }

  // 2. Blokir back di ruang ujian aktif
  if (pathname === '/exam-room') {
    return {
      action: 'block',
      reason: 'Selesaikan ujian terlebih dahulu untuk keluar dari ruang ujian.',
    };
  }

  // 3. Hormati lock sementara (mis. sedang mengunduh paket soal)
  if (blockReason) {
    return { action: 'block', reason: blockReason };
  }

  const examId = params?.id || params?.examId || input.fallbackExamId || '';
  const examTitle = params?.examTitle || input.fallbackExamTitle || '';

  // 4. Alur bertahap ujian siswa (5 tahap: Unduh -> Wajah -> Offline -> Kode -> Ujian)
  if (pathname === '/token-ujian') {
    return examId
      ? { action: 'navigate', pathname: '/exam-readiness', params: { id: examId } }
      : { action: 'navigate', pathname: '/ujian-list' };
  }

  if (pathname === '/exam-readiness' || pathname === '/exam-lock-timeline') {
    if (examId) {
      return {
        action: 'navigate',
        pathname: '/verifikasi-wajah',
        params: examTitle ? { examId, examTitle } : { examId },
      };
    }
    return { action: 'navigate', pathname: '/ujian-list' };
  }

  if (pathname === '/verifikasi-wajah') {
    if (params?.examId || role === 'siswa') {
      return examId
        ? { action: 'navigate', pathname: '/detail-ujian', params: { id: examId } }
        : { action: 'navigate', pathname: '/ujian-list' };
    }
    return { action: 'navigate', pathname: roleHome };
  }

  if (pathname === '/detail-ujian') {
    if (
      previousEntry &&
      (previousEntry.pathname === '/home-dashboard' || previousEntry.pathname === '/ujian-list')
    ) {
      return { action: 'navigate', pathname: previousEntry.pathname };
    }
    return { action: 'navigate', pathname: '/ujian-list' };
  }

  if (pathname === '/exam-completed') {
    return { action: 'navigate', pathname: '/home-dashboard', replace: true };
  }

  // 5. Sub-halaman Auth -> kembali ke halaman login
  if (AUTH_SUB_ROUTES.has(pathname)) {
    return { action: 'navigate', pathname: '/login', replace: true };
  }

  // 6. Portal Input Soal -> kembali ke kelola-ujian / kelola-ujian-guru jika berasal dari sana
  if (pathname === '/bank-soal') {
    if (
      previousEntry &&
      (previousEntry.pathname === '/kelola-ujian' ||
        previousEntry.pathname === '/kelola-ujian-guru' ||
        previousEntry.pathname === '/dashboard-admin' ||
        previousEntry.pathname === '/dashboard-guru')
    ) {
      return { action: 'navigate', pathname: previousEntry.pathname };
    }
    return { action: 'navigate', pathname: roleHome };
  }

  // 7. Tab non-home siswa -> kembali ke Home
  if (STUDENT_TAB_ROUTES.has(pathname)) {
    return { action: 'navigate', pathname: '/home-dashboard' };
  }

  // 8. Profil -> kembali ke dashboard sesuai role
  if (pathname === '/profile') {
    return { action: 'navigate', pathname: roleHome };
  }

  // 9. Sub-halaman Admin -> kembali ke dashboard Admin
  if (ADMIN_ONLY_ROUTES.has(pathname)) {
    return { action: 'navigate', pathname: '/dashboard-admin' };
  }

  // 10. Sub-halaman Guru/Admin bersama -> kembali ke dashboard sesuai role
  if (SHARED_STAFF_ROUTES.has(pathname)) {
    return { action: 'navigate', pathname: roleHome };
  }

  // 11. Halaman root utama -> Double-Back-to-Exit
  if (ROOT_ROUTES.has(pathname)) {
    return { action: 'exit_confirm' };
  }

  // 12. Fallback rute lain
  if (previousEntry) {
    return {
      action: 'navigate',
      pathname: previousEntry.pathname,
      params: previousEntry.params,
    };
  }
  return { action: 'navigate', pathname: roleHome };
}
