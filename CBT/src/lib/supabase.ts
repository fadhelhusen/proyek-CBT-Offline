import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

const ADMIN_SESSION_STORAGE_KEY = 'cbt_admin_session_token_v1';

// Tiga lingkungan berbeda:
//  - HP (Expo Go / native)        -> AsyncStorage
//  - Browser                      -> window.localStorage
//  - Server (render web di Node)  -> tanpa penyimpanan; window tidak ada
const isNative = Platform.OS !== 'web';
const isBrowser =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  typeof window.localStorage !== 'undefined';

const bisaMenyimpan = isNative || isBrowser;

let activeAdminSessionToken: string | null = null;

export function getAdminSessionToken(): string | null {
  return activeAdminSessionToken;
}

export async function setAdminSessionToken(token: string | null): Promise<void> {
  const clean = token?.trim() || null;
  activeAdminSessionToken = clean;
  if (!bisaMenyimpan) return;
  try {
    if (isNative) {
      if (clean) await AsyncStorage.setItem(ADMIN_SESSION_STORAGE_KEY, clean);
      else await AsyncStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } else if (isBrowser) {
      if (clean) window.localStorage.setItem(ADMIN_SESSION_STORAGE_KEY, clean);
      else window.localStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    }
  } catch {
    // Abaikan kegagalan storage lokal
  }
}

export async function loadAdminSessionToken(): Promise<string | null> {
  if (activeAdminSessionToken) return activeAdminSessionToken;
  if (!bisaMenyimpan) return null;
  try {
    const raw = isNative
      ? await AsyncStorage.getItem(ADMIN_SESSION_STORAGE_KEY)
      : window.localStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    activeAdminSessionToken = raw?.trim() || null;
    return activeAdminSessionToken;
  } catch {
    return null;
  }
}

const fetchWithAdminSession: typeof fetch = (input, init) => {
  if (!activeAdminSessionToken) {
    return fetch(input, init);
  }
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const prevClientInfo = headers.get('x-client-info') ?? 'cbt-app';
  headers.set('x-client-info', `${prevClientInfo};admin=${activeAdminSessionToken}`);
  return fetch(input, { ...init, headers });
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: isNative ? AsyncStorage : isBrowser ? window.localStorage : undefined,
    persistSession: bisaMenyimpan,
    autoRefreshToken: bisaMenyimpan,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
  global: {
    fetch: fetchWithAdminSession,
  },
});

// Di HP, token hanya diperbarui saat aplikasi sedang aktif.
if (isNative) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
