/**
 * Mengubah pesan error teknis (jaringan, database, auth, validasi)
 * menjadi pesan bahasa Indonesia yang ramah dan langsung dipahami pengguna.
 */
export function formatFriendlyError(
  error: unknown,
  fallback = 'Terjadi kendala. Coba lagi sebentar ya.',
): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
        ? error
        : '';
  const msg = raw.trim();
  if (!msg) return fallback;

  const lower = msg.toLowerCase();

  // Masalah koneksi / internet
  if (
    lower.includes('network request failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('fetch failed') ||
    lower.includes('network error') ||
    lower.includes('econnrefused') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return 'Koneksi internet sedang terganggu. Periksa Wi-Fi atau data selulermu lalu coba lagi ya.';
  }

  // Duplikasi data (username, NISN, email, nama referensi)
  if (lower.includes('duplicate key') || lower.includes('unique constraint') || lower.includes('already exists')) {
    if (lower.includes('email')) {
      return 'Email Google tersebut sudah dipakai oleh akun lain.';
    }
    if (lower.includes('username')) {
      return 'NISN atau username tersebut sudah dipakai akun lain. Gunakan yang berbeda ya.';
    }
    if (lower.includes('referensi')) {
      return 'Nama kelas atau mata pelajaran tersebut sudah ada.';
    }
    return 'Data yang dimasukkan sudah terdaftar. Coba gunakan data lain ya.';
  }

  // Data masih dipakai / relasi foreign key
  if (lower.includes('foreign key') || lower.includes('violates foreign key')) {
    return 'Data ini masih terhubung dengan data lain sehingga belum bisa dihapus.';
  }

  // Format tidak valid
  if (lower.includes('invalid input syntax for type uuid')) {
    return 'Data yang dipilih belum lengkap. Coba pilih ulang lalu simpan lagi ya.';
  }

  // Sesi / izin akses
  if (lower.includes('jwt expired') || lower.includes('invalid jwt') || lower.includes('not authenticated')) {
    return 'Sesi masukmu sudah habis. Silakan keluar lalu masuk kembali ya.';
  }

  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'Akunmu belum memiliki izin untuk melakukan tindakan ini.';
  }

  // RPC belum terpasang di database
  if (lower.includes('could not find the function') || lower.includes('does not exist')) {
    return 'Fitur ini perlu pembaruan data sekolah terlebih dahulu. Hubungi Admin sekolah ya.';
  }

  // Jika pesan sudah ditulis ramah dalam bahasa Indonesia oleh server/validasi, tampilkan langsung
  return msg;
}
