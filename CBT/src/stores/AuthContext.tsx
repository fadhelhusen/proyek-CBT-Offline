import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { initLocalDatabase } from '@/database/sqlite';
import { academicService } from '@/services/academicService';
import { authService } from '@/services/authService';
import { supabase } from '@/services/supabase';
import type {
  MembershipContext,
  SchoolRole,
  SchoolSummary,
  SessionContext,
} from '@/types/educbt';

export interface LoginAsTarget {
  user_id: string;
  membership_id: string;
  school_id: string;
  role: SchoolRole;
  login_identifier: string | null;
  full_name: string;
  email_display: string | null;
  school: MembershipContext['school'];
  student_profile: MembershipContext['student_profile'];
}

interface AuthContextValue {
  isReady: boolean;
  isOfflineSession: boolean;
  hasOnboarded: boolean;
  selectedSchool: SchoolSummary | null;
  session: SessionContext | null;
  originalSession: SessionContext | null;
  isImpersonating: boolean;
  setSelectedSchool: (school: SchoolSummary | null) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  loginSchoolAccount: (params: {
    schoolCode: string;
    identifier: string;
    password: string;
  }) => Promise<SessionContext>;
  loginDeveloper: (params: { email: string; password: string }) => Promise<SessionContext>;
  startLoginAs: (target: LoginAsTarget) => Promise<SessionContext>;
  exitLoginAs: () => Promise<SessionContext | null>;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [hasOnboarded, setHasOnboarded] = useState(false);
  const [selectedSchool, setSelectedSchoolState] = useState<SchoolSummary | null>(null);
  const [session, setSession] = useState<SessionContext | null>(null);
  const [originalSession, setOriginalSession] = useState<SessionContext | null>(null);

  const bootstrap = useCallback(async () => {
    try {
      await initLocalDatabase();
      const [onboarded, savedSchool] = await Promise.all([
        authService.hasCompletedOnboarding(),
        authService.getSelectedSchool(),
      ]);
      setHasOnboarded(onboarded);
      setSelectedSchoolState(savedSchool);

      const { data } = await supabase.auth.getSession();
      if (data.session) {
        try {
          const ctx = await authService.fetchSessionContext();
          setSession(ctx);
          setIsOfflineSession(false);
        } catch {
          const offlineCtx = await authService.restoreOfflineSessionContext();
          setSession(offlineCtx);
          setIsOfflineSession(Boolean(offlineCtx));
        }
      }
    } finally {
      setIsReady(true);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const setSelectedSchool = useCallback(async (school: SchoolSummary | null) => {
    await authService.setSelectedSchool(school);
    setSelectedSchoolState(school);
  }, []);

  const completeOnboarding = useCallback(async () => {
    await authService.setOnboardingCompleted();
    setHasOnboarded(true);
  }, []);

  const loginSchoolAccount = useCallback(
    async (params: { schoolCode: string; identifier: string; password: string }) => {
      const ctx = await authService.loginWithSchoolAccount(params);
      setOriginalSession(null);
      setSession(ctx);
      setIsOfflineSession(false);
      if (ctx.activeMembership?.school) {
        await setSelectedSchool(ctx.activeMembership.school);
      }
      return ctx;
    },
    [setSelectedSchool],
  );

  const loginDeveloper = useCallback(async (params: { email: string; password: string }) => {
    const ctx = await authService.loginAsPlatformDeveloper(params);
    setOriginalSession(null);
    setSession(ctx);
    setIsOfflineSession(false);
    return ctx;
  }, []);

  const startLoginAs = useCallback(
    async (target: LoginAsTarget) => {
      const base = originalSession ?? session;
      if (!base) throw new Error('Sesi operator tidak ditemukan.');

      if (base.activeRole === 'school_operator') {
        if (target.role !== 'student' && target.role !== 'teacher') {
          throw new Error('Operator Sekolah hanya dapat Login As sebagai Siswa atau Guru/Pengawas.');
        }
        if (target.school_id !== base.activeMembership?.school_id) {
          throw new Error('Operator Sekolah hanya dapat Login As pada tenant sekolah sendiri.');
        }
      } else if (base.activeRole !== 'developer_operator') {
        throw new Error('Role Anda tidak memiliki izin Login As.');
      }

      await academicService.logImpersonationEvent({
        schoolId: target.school_id,
        targetUserId: target.user_id,
        targetRole: target.role,
        action: 'LOGIN_AS_START',
      });

      const membership: MembershipContext = {
        id: target.membership_id,
        school_id: target.school_id,
        role: target.role,
        status: 'active',
        login_identifier: target.login_identifier,
        school: target.school,
        student_profile: target.student_profile,
      };

      const impersonated: SessionContext = {
        user_id: target.user_id,
        profile: {
          id: target.user_id,
          full_name: target.full_name,
          username: target.login_identifier,
          email_display: target.email_display,
          is_active: true,
        },
        is_platform_operator: false,
        memberships: [membership],
        activeRole: target.role,
        activeMembership: membership,
      };

      if (!originalSession) setOriginalSession(base);
      setSession(impersonated);
      return impersonated;
    },
    [originalSession, session],
  );

  const exitLoginAs = useCallback(async () => {
    if (!originalSession) return null;
    if (session?.activeMembership?.school_id) {
      try {
        await academicService.logImpersonationEvent({
          schoolId: session.activeMembership.school_id,
          targetUserId: session.user_id,
          targetRole: session.activeRole,
          action: 'LOGIN_AS_EXIT',
        });
      } catch {
        // Ignore audit failure on exit
      }
    }
    const restored = originalSession;
    setSession(restored);
    setOriginalSession(null);
    return restored;
  }, [originalSession, session]);

  const refreshSession = useCallback(async () => {
    if (originalSession) return;
    try {
      const ctx = await authService.fetchSessionContext();
      setSession(ctx);
      setIsOfflineSession(false);
    } catch {
      const offlineCtx = await authService.restoreOfflineSessionContext();
      if (offlineCtx) {
        setSession(offlineCtx);
        setIsOfflineSession(true);
      }
    }
  }, [originalSession]);

  const logout = useCallback(async () => {
    await authService.signOut();
    setOriginalSession(null);
    setSession(null);
    setIsOfflineSession(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        isReady,
        isOfflineSession,
        hasOnboarded,
        selectedSchool,
        session,
        originalSession,
        isImpersonating: Boolean(originalSession),
        setSelectedSchool,
        completeOnboarding,
        loginSchoolAccount,
        loginDeveloper,
        startLoginAs,
        exitLoginAs,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  return ctx;
}

export function getDashboardRouteForRole(role: SessionContext['activeRole']) {
  switch (role) {
    case 'student':
      return '/(student)/(tabs)' as const;
    case 'teacher':
      return '/(teacher)/dashboard' as const;
    case 'school_operator':
      return '/(school-operator)/dashboard' as const;
    case 'developer_operator':
      return '/(developer-operator)/dashboard' as const;
  }
}
