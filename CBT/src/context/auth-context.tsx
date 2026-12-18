import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import {
  loginUser,
  getOAuthProfile,
  linkGoogleAccount,
  restoreAdminSession,
  logoutAdminSession,
} from '@/services/api';
import { supabase } from '@/lib/supabase';
import { debugLog } from '@/lib/debug';
import { oauthBoot } from '@/lib/oauth-return';
import { isWeb } from '@/lib/platform';
import {
  formatOAuthErrorMessage,
  parseOAuthCallbackUrl,
} from '@/utils/oauthCallback';
import type { SessionUser } from '@/data/types';

WebBrowser.maybeCompleteAuthSession();

export type OAuthStatus = 'idle' | 'loading' | 'success' | 'needs_registration' | 'error';

export type PendingGoogleUser = {
  authUserId: string;
  email: string;
  suggestedName: string;
};

export type GoogleLoginOutcome =
  | { status: 'success'; user: SessionUser }
  | { status: 'needs_registration'; pending: PendingGoogleUser }
  | { status: 'cancelled'; redirectUri: string }
  | { status: 'redirected' };

type AuthContextType = {
  user: SessionUser | null;
  originalAdmin: SessionUser | null;
  isImpersonating: boolean;
  pendingGoogle: PendingGoogleUser | null;
  initializing: boolean;
  oauthStatus: OAuthStatus;
  oauthError: string | null;
  lastRedirectUri: string | null;
  login: (username: string, password: string) => Promise<SessionUser | null>;
  loginWithGoogle: () => Promise<GoogleLoginOutcome>;
  completeOAuthFromUrl: (url: string) => Promise<GoogleLoginOutcome>;
  completeOAuthLogin: (code: string) => Promise<GoogleLoginOutcome>;
  refreshGoogleApproval: () => Promise<GoogleLoginOutcome>;
  linkGoogleWithCredentials: (username: string, password: string) => Promise<SessionUser>;
  linkGoogleForCurrentUser: (password: string) => Promise<SessionUser>;
  impersonateUser: (target: SessionUser) => void;
  exitImpersonation: () => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getRedirectUri(): string {
  if (isWeb && typeof window !== 'undefined') {
    return `${window.location.origin}/auth/callback`;
  }
  // Linking.createURL otomatis menghasilkan:
  // - Expo Go LAN/Tunnel: exp://.../--/auth/callback
  // - Development / APK build: cbt://auth/callback
  return Linking.createURL('auth/callback');
}

async function readCurrentGoogleIdentity(): Promise<PendingGoogleUser | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
  const email = data.user.email ?? String(meta.email ?? '');
  const suggestedName = String(meta.full_name ?? meta.name ?? email.split('@')[0] ?? 'Pengguna');
  return {
    authUserId: data.user.id,
    email,
    suggestedName,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [originalAdmin, setOriginalAdmin] = useState<SessionUser | null>(null);
  const [pendingGoogle, setPendingGoogle] = useState<PendingGoogleUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [oauthStatus, setOAuthStatus] = useState<OAuthStatus>('idle');
  const [oauthError, setOAuthError] = useState<string | null>(null);
  const [lastRedirectUri, setLastRedirectUri] = useState<string | null>(null);

  const handlingUrlRef = useRef(false);
  const linkingUrlResolverRef = useRef<((url: string) => void) | null>(null);

  // Login username/password untuk siswa (NISN) dan admin
  const login = useCallback(
    async (username: string, password: string): Promise<SessionUser | null> => {
      const found = await loginUser(username, password);
      if (!found || (found.role !== 'siswa' && found.role !== 'admin')) {
        setUser(null);
        setOriginalAdmin(null);
        return null;
      }
      setOriginalAdmin(null);
      setPendingGoogle(null);
      setUser(found);
      return found;
    },
    [],
  );

  // Setelah sesi Supabase Auth aktif, cek apakah akun sudah terdaftar di tabel `users`.
  // Jika belum terdaftar, pertahankan sesi Google dan arahkan ke form pendaftaran (/google-register)!
  const finalizeAuthenticatedGoogleSession = useCallback(async (): Promise<GoogleLoginOutcome> => {
    let profile: SessionUser | null = null;
    try {
      profile = await getOAuthProfile();
    } catch (err) {
      debugLog(
        'get_oauth_profile info: ' +
          (err instanceof Error ? err.message : String(err)),
      );
      profile = null;
    }

    if (profile && ['admin', 'guru', 'siswa'].includes(profile.role)) {
      setOriginalAdmin(null);
      setPendingGoogle(null);
      setUser(profile);
      setOAuthStatus('success');
      setOAuthError(null);
      return { status: 'success', user: profile };
    }

    const identity = await readCurrentGoogleIdentity();
    if (!identity) {
      throw new Error('Akun Google belum terbaca. Silakan coba masuk lagi ya.');
    }

    setUser(null);
    setPendingGoogle(identity);
    setOAuthStatus('needs_registration');
    setOAuthError(null);
    return { status: 'needs_registration', pending: identity };
  }, []);

  // Menyelesaikan callback OAuth dari URL (mendukung ?code= PKCE maupun #access_token= implicit)
  const completeOAuthFromUrl = useCallback(
    async (callbackUrl: string): Promise<GoogleLoginOutcome> => {
      if (handlingUrlRef.current) {
        return { status: 'redirected' };
      }
      handlingUrlRef.current = true;
      setOAuthStatus('loading');
      setOAuthError(null);

      try {
        const parsed = parseOAuthCallbackUrl(callbackUrl);

        if (parsed.error || parsed.errorDescription) {
          throw new Error(formatOAuthErrorMessage(parsed.errorDescription ?? parsed.error));
        }

        if (parsed.code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(parsed.code);
          if (error) throw new Error(formatOAuthErrorMessage(error.message));
          if (!data.session) throw new Error('Gagal terhubung ke akun Google. Coba lagi sebentar ya.');
        } else if (parsed.accessToken && parsed.refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: parsed.accessToken,
            refresh_token: parsed.refreshToken,
          });
          if (error) throw new Error(formatOAuthErrorMessage(error.message));
        } else {
          const { data } = await supabase.auth.getSession();
          if (!data.session) {
            throw new Error('Proses masuk dengan Google belum selesai. Silakan coba lagi ya.');
          }
        }

        return await finalizeAuthenticatedGoogleSession();
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Gagal memeriksa akun Google. Coba lagi ya.';
        setOAuthStatus('error');
        setOAuthError(message);
        debugLog('OAUTH GAGAL: ' + message);
        throw new Error(message);
      } finally {
        handlingUrlRef.current = false;
      }
    },
    [finalizeAuthenticatedGoogleSession],
  );

  const completeOAuthLogin = useCallback(
    async (code: string): Promise<GoogleLoginOutcome> => {
      return completeOAuthFromUrl(`cbt://auth/callback?code=${encodeURIComponent(code)}`);
    },
    [completeOAuthFromUrl],
  );

  const refreshGoogleApproval = useCallback(async (): Promise<GoogleLoginOutcome> => {
    setOAuthStatus('loading');
    try {
      return await finalizeAuthenticatedGoogleSession();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal memeriksa status akun.';
      setOAuthStatus('error');
      setOAuthError(msg);
      throw new Error(msg);
    }
  }, [finalizeAuthenticatedGoogleSession]);

  // Menautkan sesi Google yang sudah aktif ke akun sekolah yang belum tertaut Google
  const linkGoogleWithCredentials = useCallback(
    async (username: string, password: string): Promise<SessionUser> => {
      const linked = await linkGoogleAccount(username, password);
      setPendingGoogle(null);
      setUser(linked);
      setOAuthStatus('success');
      setOAuthError(null);
      return linked;
    },
    [],
  );

  // Menautkan akun Google untuk pengguna yang sudah login (misalnya Siswa dari halaman Profil)
  const linkGoogleForCurrentUser = useCallback(
    async (password: string): Promise<SessionUser> => {
      if (!user) {
        throw new Error('Kamu belum masuk ke akun mana pun.');
      }
      if (user.email) {
        throw new Error(`Akun ini sudah tertaut dengan ${user.email}.`);
      }

      const redirectTo = getRedirectUri();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: { prompt: 'select_account' },
        },
      });

      if (error || !data?.url) {
        throw new Error(formatOAuthErrorMessage(error?.message));
      }

      if (isWeb) {
        throw new Error(
          'Untuk menautkan akun Google di browser web, keluar dulu lalu pilih "Masuk dengan Google" dan tab "Tautkan Akun".',
        );
      }

      // Tangkap callback baik dari return openAuthSessionAsync maupun deep link Android
      let capturedUrl: string | null = null;
      const deepLinkPromise = new Promise<string>((resolve) => {
        linkingUrlResolverRef.current = (u: string) => {
          capturedUrl = u;
          resolve(u);
        };
      });

      try {
        const hasil = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, {
          showInRecents: true,
        });

        if (hasil.type === 'success' && hasil.url) {
          capturedUrl = hasil.url;
        } else if (!capturedUrl) {
          // Beri jeda singkat kalau Android mengirim deep link sesaat setelah browser ditutup
          await Promise.race([
            deepLinkPromise,
            new Promise<void>((r) => setTimeout(r, 400)),
          ]);
        }
      } finally {
        linkingUrlResolverRef.current = null;
      }

      if (capturedUrl) {
        const parsed = parseOAuthCallbackUrl(capturedUrl);
        if (parsed.error || parsed.errorDescription) {
          throw new Error(formatOAuthErrorMessage(parsed.errorDescription ?? parsed.error));
        }
        if (parsed.code) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(parsed.code);
          if (exErr) throw new Error(formatOAuthErrorMessage(exErr.message));
        } else if (parsed.accessToken && parsed.refreshToken) {
          const { error: setErr } = await supabase.auth.setSession({
            access_token: parsed.accessToken,
            refresh_token: parsed.refreshToken,
          });
          if (setErr) throw new Error(formatOAuthErrorMessage(setErr.message));
        }
      } else {
        const { data: sessCheck } = await supabase.auth.getSession();
        if (!sessCheck.session) {
          throw new Error('Proses memilih akun Google dibatalkan.');
        }
      }

      try {
        const linked = await linkGoogleAccount(user.username, password);
        setPendingGoogle(null);
        setUser(linked);
        setOAuthStatus('success');
        setOAuthError(null);
        return linked;
      } catch (linkErr) {
        // Jika gagal menautkan (misal sandi salah atau email sudah dipakai), tutup sesi Google sementara
        await supabase.auth.signOut().catch(() => {});
        throw linkErr;
      }
    },
    [user],
  );

  // Memulai login / daftar dengan Google (cepat & tidak stuck)
  const loginWithGoogle = useCallback(async (): Promise<GoogleLoginOutcome> => {
    setOAuthStatus('loading');
    setOAuthError(null);

    const redirectTo = getRedirectUri();
    setLastRedirectUri(redirectTo);
    debugLog('GOOGLE OAUTH redirectTo=' + redirectTo);

    // ---------- Web ----------
    if (isWeb) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: { prompt: 'select_account' },
        },
      });

      if (error || !data?.url) {
        const pesan = formatOAuthErrorMessage(error?.message);
        setOAuthStatus('error');
        setOAuthError(pesan);
        throw new Error(pesan);
      }

      window.location.assign(data.url);
      return { status: 'redirected' };
    }

    // ---------- Native (Expo Go / Android / iOS) ----------
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams: { prompt: 'select_account' },
      },
    });

    if (error || !data?.url) {
      const pesan = formatOAuthErrorMessage(error?.message);
      setOAuthStatus('error');
      setOAuthError(pesan);
      throw new Error(pesan);
    }

    const hasil = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, {
      showInRecents: true,
    });

    debugLog(
      'GOOGLE(native) hasil=' +
        hasil.type +
        ('url' in hasil && hasil.url ? ' url=' + hasil.url.slice(0, 120) : ''),
    );

    if (hasil.type === 'success' && hasil.url) {
      return await completeOAuthFromUrl(hasil.url);
    }

    // Jika Android mengembalikan sesi lewat deep-link / listener saat browser ditutup, cek sesi dulu
    const { data: sessCheck } = await supabase.auth.getSession();
    if (sessCheck.session) {
      return await finalizeAuthenticatedGoogleSession();
    }

    setOAuthStatus('idle');
    return { status: 'cancelled', redirectUri: redirectTo };
  }, [completeOAuthFromUrl, finalizeAuthenticatedGoogleSession]);

  // Khusus Admin: masuk sebagai (login as) akun spesifik mana pun (Siswa, Guru, atau Admin lain)
  const impersonateUser = useCallback(
    (target: SessionUser) => {
      const realAdmin = originalAdmin ?? user;
      if (!realAdmin || realAdmin.role !== 'admin') return;
      if (target.id === realAdmin.id) {
        setUser(realAdmin);
        setOriginalAdmin(null);
        return;
      }
      setOriginalAdmin(realAdmin);
      setUser(target);
    },
    [originalAdmin, user],
  );

  const exitImpersonation = useCallback(() => {
    if (!originalAdmin) return;
    setUser(originalAdmin);
    setOriginalAdmin(null);
  }, [originalAdmin]);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutAdminSession();
    } catch {
      // Abaikan
    }
    try {
      await supabase.auth.signOut();
    } catch {
      // Tetap bersihkan state lokal
    }
    setUser(null);
    setOriginalAdmin(null);
    setPendingGoogle(null);
    setOAuthStatus('idle');
    setOAuthError(null);
  }, []);

  // Tangkap deep link OAuth native secara real-time (jika Android mengarahkan langsung ke app)
  useEffect(() => {
    if (isWeb) return;

    const sub = Linking.addEventListener('url', ({ url }) => {
      if (!url || !url.includes('auth/callback')) return;
      const parsed = parseOAuthCallbackUrl(url);
      if (parsed.code || parsed.accessToken || parsed.error) {
        try {
          Promise.resolve(WebBrowser.dismissBrowser?.()).catch(() => {});
        } catch {
          // Abaikan pada platform yang tidak mendukung dismissBrowser
        }
        if (linkingUrlResolverRef.current) {
          linkingUrlResolverRef.current(url);
          return;
        }
        completeOAuthFromUrl(url).catch(() => {});
      }
    });

    return () => sub.remove();
  }, [completeOAuthFromUrl]);

  // Pulihkan sesi Supabase saat aplikasi dibuka
  useEffect(() => {
    if (oauthBoot.isCallback) return;

    let active = true;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (data.session && active) {
          await finalizeAuthenticatedGoogleSession();
        } else if (active) {
          const restoredAdmin = await restoreAdminSession();
          if (restoredAdmin && active) {
            setUser(restoredAdmin);
            setPendingGoogle(null);
          }
        }
      } catch (error) {
        debugLog(
          'RESTORE ERROR: ' +
            (error instanceof Error ? error.message : String(error)),
        );
      } finally {
        if (active) setInitializing(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [finalizeAuthenticatedGoogleSession]);

  // Tangani callback OAuth Web saat halaman dimuat kembali dengan ?code= / #access_token=
  useEffect(() => {
    if (!oauthBoot.isCallback || oauthBoot.started) return;
    oauthBoot.started = true;

    (async () => {
      try {
        if (typeof window !== 'undefined') {
          await completeOAuthFromUrl(window.location.href);
        }
      } catch {
        // Error sudah disimpan di oauthError
      }
    })().finally(() => setInitializing(false));
  }, [completeOAuthFromUrl]);

  return (
    <AuthContext.Provider
      value={{
        user,
        originalAdmin,
        isImpersonating: Boolean(originalAdmin),
        pendingGoogle,
        initializing,
        oauthStatus,
        oauthError,
        lastRedirectUri,
        login,
        loginWithGoogle,
        completeOAuthFromUrl,
        completeOAuthLogin,
        refreshGoogleApproval,
        linkGoogleWithCredentials,
        linkGoogleForCurrentUser,
        impersonateUser,
        exitImpersonation,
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
