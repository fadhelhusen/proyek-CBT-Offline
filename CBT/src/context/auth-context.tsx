import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from 'react';

import {
  loginUser,
  getOAuthProfile,
} from '@/services/api';

import { supabase } from '@/lib/supabase';
import { debugLog } from '@/lib/debug';
import { oauthBoot } from '@/lib/oauth-return';
import { isWeb } from '@/lib/platform';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import type { SessionUser } from '@/data/types';

// Menutup sesi browser bila aplikasi dibuka kembali dari hasil login (web).
WebBrowser.maybeCompleteAuthSession();

type OAuthStatus = 'idle' | 'loading' | 'success' | 'error';

type AuthContextType = {
  user: SessionUser | null;
  // true selama aplikasi masih memulihkan sesi / memproses login Google.
  initializing: boolean;
  oauthStatus: OAuthStatus;
  oauthError: string | null;
  login: (
    username: string,
    password: string
  ) => Promise<SessionUser | null>;
  loginWithGoogle: () => Promise<void>;
  completeOAuthLogin: (code: string) => Promise<SessionUser>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [oauthStatus, setOAuthStatus] = useState<OAuthStatus>('idle');
  const [oauthError, setOAuthError] = useState<string | null>(null);

  // Login username/password HANYA untuk siswa (NISN).
  // Guru dan admin wajib masuk lewat Google (loginWithGoogle).
  const login = async (
    username: string,
    password: string
  ): Promise<SessionUser | null> => {
    const found = await loginUser(username, password);

    if (!found || found.role !== 'siswa') {
      setUser(null);
      return null;
    }

    setUser(found);
    return found;
  };

  // Memulai login Google (web: pindah halaman, HP: browser dalam aplikasi).
  const loginWithGoogle = async (): Promise<void> => {
    setOAuthStatus('loading');
    setOAuthError(null);

    // ---------- HP (Expo Go / aplikasi native) ----------
    if (!isWeb) {
      // Dua kasus berbeda di HP:
      //  - Expo Go ("storeClient"): hanya bisa dibuka lewat exp://IP:8081/--/...
      //  - Development build / APK: memakai scheme proyek, yaitu cbt://auth/callback
      // Jadi exp:// HANYA dipakai di Expo Go.
      const c = Constants as any;
      const hostUri: string | undefined =
        c.expoConfig?.hostUri ??
        c.expoGoConfig?.debuggerHost ??
        c.manifest2?.extra?.expoGo?.debuggerHost ??
        c.manifest?.debuggerHost;
      const experienceUrl: string | undefined = c.experienceUrl;
      const dalamExpoGo = c.executionEnvironment === 'storeClient';

      debugLog(
        'EXPO: env=' + c.executionEnvironment +
          ' hostUri=' + hostUri +
          ' experienceUrl=' + experienceUrl
      );

      let basisExp: string | null = null;
      if (dalamExpoGo) {
        if (typeof experienceUrl === 'string' && experienceUrl.startsWith('exp://')) {
          basisExp = experienceUrl.replace(/\/+$/, '').split('/--')[0];
        } else if (hostUri) {
          basisExp = `exp://${hostUri.split('/')[0]}`;
        }
      }

      const redirectTo = basisExp
        ? `${basisExp}/--/auth/callback`
        : Linking.createURL('auth/callback');
      debugLog('GOOGLE(native): redirectTo=' + redirectTo);

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      });

      if (error || !data.url) {
        const pesan = error?.message ?? 'URL login Google tidak berhasil dibuat.';
        setOAuthStatus('error');
        setOAuthError(pesan);
        throw new Error(pesan);
      }

      debugLog('GOOGLE(native): membuka browser');
      const hasil = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      debugLog(
        'GOOGLE(native): hasil=' +
          hasil.type +
          ('url' in hasil && hasil.url ? ' url=' + hasil.url.slice(0, 120) : '')
      );

      if (hasil.type !== 'success') {
        // pengguna menutup jendela Google
        setOAuthStatus('idle');
        return;
      }

      const { queryParams } = Linking.parse(hasil.url);
      const galat = (queryParams?.error_description ?? queryParams?.error) as
        | string
        | undefined;
      const code = queryParams?.code as string | undefined;

      if (galat || !code) {
        const pesan = galat ?? 'Authorization code tidak ditemukan.';
        setOAuthStatus('error');
        setOAuthError(pesan);
        throw new Error(pesan);
      }

      // completeOAuthLogin mengisi user; layar login lalu pindah sendiri.
      await completeOAuthLogin(code);
      return;
    }

    // ---------- Web ----------
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        skipBrowserRedirect: true,
      },
    });

    if (error) {
      setOAuthStatus('error');
      setOAuthError(error.message);
      throw new Error(error.message);
    }

    if (!data.url) {
      setOAuthStatus('error');
      setOAuthError('URL login Google tidak berhasil dibuat.');
      throw new Error('URL login Google tidak berhasil dibuat.');
    }

    debugLog(
      'GOOGLE: menuju Google, redirectTo=' +
        window.location.origin +
        '/auth/callback'
    );

    // Simulator/browser ber-user-agent HP: buka di tab baru (lihat catatan
    // sebelumnya); sesi terbaca di tab ini lewat onAuthStateChange.
    const mobileUA = /iPhone|iPad|Android/i.test(navigator.userAgent);

    if (mobileUA) {
      const tab = window.open(data.url, '_blank');
      if (tab) {
        debugLog('GOOGLE: dibuka di tab baru (user-agent mobile)');
        return;
      }
    }

    window.location.assign(data.url);
  };

  // Menukar authorization code dan memvalidasi akun CBT.
  const completeOAuthLogin = async (
    code: string
  ): Promise<SessionUser> => {
    setOAuthStatus('loading');
    setOAuthError(null);

    try {
      const { data, error } =
        await supabase.auth.exchangeCodeForSession(code);
      debugLog(
        'EXCHANGE: ' + (error ? 'GAGAL ' + error.message : 'ok')
      );

      if (error) {
        throw new Error(error.message);
      }

      if (!data.session) {
        throw new Error('Sesi Google tidak berhasil dibuat.');
      }

      const profile = await getOAuthProfile();
      debugLog(
        'PROFIL dari get_oauth_profile: ' + JSON.stringify(profile)
      );

      if (
        !profile ||
        !['admin', 'guru'].includes(profile.role)
      ) {
        throw new Error(
          'Akun Google ini belum terdaftar sebagai guru atau admin.'
        );
      }

      setUser(profile);
      setOAuthStatus('success');

      return profile;
    } catch (error) {
      await supabase.auth.signOut();

      setUser(null);
      setOAuthStatus('error');

      const message =
        error instanceof Error
          ? error.message
          : 'Terjadi kesalahan saat memverifikasi akun Google.';

      setOAuthError(message);
      debugLog('OAUTH GAGAL: ' + message);
      throw new Error(message);
    }
  };

  // Logout. Siswa tidak punya sesi Supabase, guru/admin punya.
  // Data sesi di aplikasi selalu dibersihkan, walau signOut gagal.
  const logout = async (): Promise<void> => {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      debugLog(
        'LOGOUT: signOut gagal, tetap keluar. ' +
          (error instanceof Error ? error.message : String(error))
      );
    }

    setUser(null);
    setOAuthStatus('idle');
    setOAuthError(null);
  };

  // Pulihkan sesi Google (guru/admin) yang tersimpan di localStorage,
  // supaya refresh halaman tidak mengembalikan pengguna ke login.
  // Dilewati jika aplikasi dibuka dari hasil login Google.
  useEffect(() => {
    if (oauthBoot.isCallback) return;

    let active = true;

    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        debugLog(
          'RESTORE: ' +
            (data.session ? 'ada sesi Supabase' : 'tidak ada sesi')
        );

        if (data.session) {
          const profile = await getOAuthProfile();

          if (
            active &&
            profile &&
            ['admin', 'guru'].includes(profile.role)
          ) {
            setUser((current) => current ?? profile);
          }
        }
      } catch (error) {
        console.error('RESTORE SESSION ERROR:', error);
        debugLog(
          'RESTORE ERROR: ' +
            (error instanceof Error ? error.message : String(error))
        );
      } finally {
        if (active) setInitializing(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Login Google yang diselesaikan di tab lain: ambil profil dan masuk.
  useEffect(() => {
    if (oauthBoot.isCallback) return;

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== 'SIGNED_IN' || !session) return;

      // jangan blokir callback internal supabase
      setTimeout(async () => {
        try {
          const profile = await getOAuthProfile();
          if (profile && ['admin', 'guru'].includes(profile.role)) {
            setUser((current) => current ?? profile);
          }
        } catch (error) {
          debugLog(
            'SIGNED_IN ERROR: ' +
              (error instanceof Error ? error.message : String(error))
          );
        }
      }, 0);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  // Proses hasil login Google (?code= atau ?error=) langsung di sini,
  // sehingga tidak bergantung pada layar mana yang sedang tampil.
  useEffect(() => {
    if (!oauthBoot.isCallback || oauthBoot.started) return;

    oauthBoot.started = true;

    (async () => {
      const code = oauthBoot.code;
      const rawError = oauthBoot.error;

      debugLog(
        'OAUTH-RETURN: code=' +
          (code ? 'ada' : 'tidak ada') +
          ', error=' +
          (rawError ?? 'tidak ada')
      );

      if (rawError) {
        const pesan = /exchange external code/i.test(rawError)
          ? 'Supabase gagal menukar kode dari Google ' +
            '(Unable to exchange external code). ' +
            'Periksa Client ID dan Client Secret Google di pengaturan ' +
            'Supabase, serta Authorized redirect URI di Google Cloud.'
          : rawError;

        setOAuthStatus('error');
        setOAuthError(pesan);
        return;
      }

      if (!code) {
        setOAuthStatus('error');
        setOAuthError(
          'Authorization code tidak ditemukan pada URL callback.'
        );
        return;
      }

      try {
        await completeOAuthLogin(code);
      } catch {
        // status error sudah diatur di completeOAuthLogin
      }
    })().finally(() => setInitializing(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        initializing,
        oauthStatus,
        oauthError,
        login,
        loginWithGoogle,
        completeOAuthLogin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);

  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return ctx;
}