// [DEBUG-SEMENTARA] Jejak langkah login yang tahan terhadap reload/redirect.
// Disimpan di localStorage dan ditampilkan di halaman login.
import { isWeb } from '@/lib/platform';

const KEY = 'cbt_debug_trace';

// Di HP tidak ada localStorage: simpan di memori selama aplikasi hidup.
const memori: string[] = [];

export function debugLog(msg: string): void {
  if (!isWeb) {
    memori.push(`${new Date().toLocaleTimeString('id-ID')}  ${msg}`);
    if (memori.length > 40) memori.shift();
    console.log('[DEBUG]', msg);
    return;
  }

  try {
    const waktu = new Date().toLocaleTimeString('id-ID');
    const lama = JSON.parse(
      window.localStorage.getItem(KEY) || '[]'
    ) as string[];

    lama.push(`${waktu}  ${msg}`);
    window.localStorage.setItem(KEY, JSON.stringify(lama.slice(-40)));
  } catch {
    // abaikan
  }

  console.log('[DEBUG]', msg);
}

export function readDebug(): string[] {
  if (!isWeb) return [...memori];

  try {
    return JSON.parse(window.localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function clearDebug(): void {
  if (!isWeb) {
    memori.length = 0;
    return;
  }

  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // abaikan
  }
}