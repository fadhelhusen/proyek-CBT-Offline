import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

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

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: isNative ? AsyncStorage : isBrowser ? window.localStorage : undefined,
    persistSession: bisaMenyimpan,
    autoRefreshToken: bisaMenyimpan,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});

// Di HP, token hanya diperbarui saat aplikasi sedang aktif.
if (isNative) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
