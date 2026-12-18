export interface OAuthCallbackParams {
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  error: string | null;
  errorDescription: string | null;
}

/**
 * Parser URL callback OAuth Supabase lintas platform:
 * - Expo Go: exp://192.168.x.x:8081/--/auth/callback?code=...
 * - Standalone: cbt://auth/callback?code=...
 * - Web: https://.../auth/callback?code=... atau #access_token=...
 */
export function parseOAuthCallbackUrl(rawUrl: string): OAuthCallbackParams {
  const empty: OAuthCallbackParams = {
    code: null,
    accessToken: null,
    refreshToken: null,
    error: null,
    errorDescription: null,
  };

  if (!rawUrl || typeof rawUrl !== 'string') return empty;
  const trimmed = rawUrl.trim();
  if (!trimmed) return empty;

  const hashIdx = trimmed.indexOf('#');
  const beforeHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hashStr = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : '';

  const queryIdx = beforeHash.indexOf('?');
  const queryStr = queryIdx >= 0 ? beforeHash.slice(queryIdx + 1) : '';

  const queryParams = new URLSearchParams(queryStr);
  const hashParams = new URLSearchParams(hashStr);

  const pick = (key: string): string | null => {
    const q = queryParams.get(key);
    if (q !== null && q !== '') return q;
    const h = hashParams.get(key);
    if (h !== null && h !== '') return h;
    return null;
  };

  const rawDesc = pick('error_description');

  return {
    code: pick('code'),
    accessToken: pick('access_token'),
    refreshToken: pick('refresh_token'),
    error: pick('error'),
    errorDescription: rawDesc ? rawDesc.replace(/\+/g, ' ') : null,
  };
}

export function formatOAuthErrorMessage(rawError: string | null | undefined): string {
  const msg = (rawError ?? '').trim();
  const lower = msg.toLowerCase();

  if (!msg) return 'Masuk dengan Google belum berhasil. Silakan coba lagi.';
  if (lower.includes('exchange external code')) {
    return 'Kami belum bisa menghubungkan akun Google kamu saat ini. Silakan coba beberapa saat lagi atau hubungi pihak sekolah.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Layanan masuk dengan Google sedang belum aktif. Silakan hubungi pihak sekolah.';
  }
  if (lower.includes('access_denied')) {
    return 'Proses masuk dengan Google dibatalkan.';
  }
  if (lower.includes('redirect') && lower.includes('not allowed')) {
    return 'Halaman pengembalian akun Google belum siap. Silakan hubungi admin sekolah.';
  }
  return 'Masuk dengan Google belum berhasil. Pastikan koneksi internet lancar lalu coba lagi.';
}
