import AsyncStorage from '@react-native-async-storage/async-storage';
import { examLocalRepository } from '@/data/local/examLocalRepository';
import { invokeEdgeFunction, supabase } from '@/services/supabase';
import type {
  AppRole,
  MembershipContext,
  SchoolSummary,
  SessionContext,
} from '@/types/educbt';

const ONBOARDING_KEY = 'educbt_onboarding_completed_v1';
const SELECTED_SCHOOL_KEY = 'educbt_selected_school_v1';

function resolvePrimaryRole(
  isPlatformOperator: boolean,
  memberships: MembershipContext[],
): { activeRole: AppRole; activeMembership: MembershipContext | null } {
  const activeMemberships = memberships.filter(
    (m) => m.status === 'active' && m.school?.status === 'active',
  );
  if (isPlatformOperator && activeMemberships.length === 0) {
    return { activeRole: 'developer_operator', activeMembership: null };
  }
  const schoolOp = activeMemberships.find((m) => m.role === 'school_operator');
  if (schoolOp) return { activeRole: 'school_operator', activeMembership: schoolOp };

  const teacher = activeMemberships.find((m) => m.role === 'teacher');
  if (teacher) return { activeRole: 'teacher', activeMembership: teacher };

  const student = activeMemberships.find((m) => m.role === 'student');
  if (student) return { activeRole: 'student', activeMembership: student };

  if (isPlatformOperator) {
    return { activeRole: 'developer_operator', activeMembership: null };
  }

  throw new Error(
    'Akun Anda belum memiliki keanggotaan sekolah yang aktif. Hubungi Operator Sekolah.',
  );
}

export const authService = {
  async hasCompletedOnboarding(): Promise<boolean> {
    return (await AsyncStorage.getItem(ONBOARDING_KEY)) === 'true';
  },

  async setOnboardingCompleted(): Promise<void> {
    await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
  },

  async getSelectedSchool(): Promise<SchoolSummary | null> {
    const raw = await AsyncStorage.getItem(SELECTED_SCHOOL_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as SchoolSummary;
    } catch {
      return null;
    }
  },

  async setSelectedSchool(school: SchoolSummary | null): Promise<void> {
    if (!school) {
      await AsyncStorage.removeItem(SELECTED_SCHOOL_KEY);
      return;
    }
    await AsyncStorage.setItem(SELECTED_SCHOOL_KEY, JSON.stringify(school));
  },

  async listActiveSchools(): Promise<SchoolSummary[]> {
    const { data, error } = await supabase.rpc('list_active_schools');
    if (error) {
      throw new Error('Gagal memuat daftar sekolah aktif.');
    }
    return (data ?? []) as SchoolSummary[];
  },

  async resolveSchoolByCode(schoolCode: string): Promise<SchoolSummary> {
    const { data, error } = await invokeEdgeFunction<SchoolSummary>(
      'resolve-school',
      { schoolCode: schoolCode.trim().toUpperCase() },
      { authenticated: false },
    );
    if (error || !data) {
      throw new Error(error ?? 'Sekolah tidak ditemukan atau tidak aktif.');
    }
    await this.setSelectedSchool(data);
    return data;
  },

  async loginWithSchoolAccount(params: {
    schoolCode: string;
    identifier: string;
    password: string;
  }): Promise<SessionContext> {
    const { data, error } = await invokeEdgeFunction<{
      session: {
        access_token: string;
        refresh_token: string;
      };
    }>(
      'login-identifier',
      {
        schoolCode: params.schoolCode.trim().toUpperCase(),
        identifier: params.identifier.trim().toUpperCase(),
        password: params.password,
      },
      { authenticated: false },
    );

    if (error || !data?.session?.access_token || !data?.session?.refresh_token) {
      throw new Error(
        error ?? 'Kode sekolah, username/NISN, atau password tidak sesuai.',
      );
    }

    const { error: sessionErr } = await supabase.auth.setSession({
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    });

    if (sessionErr) {
      throw new Error('Gagal menyimpan sesi autentikasi secara aman.');
    }

    return this.fetchSessionContext();
  },

  async loginAsPlatformDeveloper(params: {
    email: string;
    password: string;
  }): Promise<SessionContext> {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: params.email.trim().toLowerCase(),
      password: params.password,
    });

    if (error || !data.session) {
      throw new Error('Email atau kata sandi Operator Developer tidak sesuai.');
    }

    const ctx = await this.fetchSessionContext();
    if (!ctx.is_platform_operator) {
      await supabase.auth.signOut();
      throw new Error('Akun ini tidak memiliki otorisasi Operator Developer.');
    }
    return ctx;
  },

  async fetchSessionContext(): Promise<SessionContext> {
    const { data, error } = await supabase.rpc('get_my_session_context');
    if (error || !data) {
      throw new Error('Gagal memuat profil dan keanggotaan pengguna.');
    }

    const raw = data as {
      user_id: string;
      profile: SessionContext['profile'];
      is_platform_operator: boolean;
      memberships: MembershipContext[];
    };

    if (!raw.profile?.is_active) {
      await supabase.auth.signOut();
      throw new Error('Akun Anda sedang dinonaktifkan. Hubungi administrator sekolah.');
    }

    const { activeRole, activeMembership } = resolvePrimaryRole(
      raw.is_platform_operator,
      raw.memberships ?? [],
    );

    const context: SessionContext = {
      user_id: raw.user_id,
      profile: raw.profile,
      is_platform_operator: raw.is_platform_operator,
      memberships: raw.memberships ?? [],
      activeRole,
      activeMembership,
    };

    // Persist minimal non-sensitive profile cache to SQLite for offline resume (FR-AUTH-012)
    if (activeMembership) {
      await examLocalRepository.saveProfileCache({
        user_id: context.user_id,
        school_id: activeMembership.school_id,
        school_code: activeMembership.school.code,
        school_name: activeMembership.school.name,
        nisn: activeMembership.student_profile?.nisn ?? null,
        full_name: context.profile.full_name,
        role: activeRole,
        face_enrollment_status:
          activeMembership.student_profile?.face_enrollment_status ?? 'not_enrolled',
        synced_at: new Date().toISOString(),
      });
    }

    return context;
  },

  async restoreOfflineSessionContext(): Promise<SessionContext | null> {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return null;

    const cached = await examLocalRepository.getProfileCache();
    if (!cached || cached.user_id !== data.session.user.id) return null;

    const role = cached.role as AppRole;
    const membership: MembershipContext | null =
      role === 'developer_operator'
        ? null
        : {
            id: 'offline-cached',
            school_id: cached.school_id,
            role: role === 'student' || role === 'teacher' || role === 'school_operator' ? role : 'student',
            status: 'active',
            login_identifier: cached.nisn,
            school: {
              id: cached.school_id,
              code: cached.school_code,
              name: cached.school_name,
              status: 'active',
            },
            student_profile: cached.nisn
              ? {
                  nisn: cached.nisn,
                  face_enrollment_status: cached.face_enrollment_status as
                    | 'not_enrolled'
                    | 'enrolled'
                    | 'revoked'
                    | 'needs_review',
                }
              : null,
          };

    return {
      user_id: cached.user_id,
      profile: {
        id: cached.user_id,
        full_name: cached.full_name,
        username: cached.nisn,
        email_display: null,
        is_active: true,
      },
      is_platform_operator: role === 'developer_operator',
      memberships: membership ? [membership] : [],
      activeRole: role,
      activeMembership: membership,
    };
  },

  async changePassword(newPassword: string): Promise<void> {
    const clean = newPassword.trim();
    if (clean.length < 8) {
      throw new Error('Password baru minimal 8 karakter.');
    }
    const { error } = await supabase.auth.updateUser({ password: clean });
    if (error) {
      throw new Error(error.message || 'Gagal mengubah password. Pastikan koneksi internet aktif.');
    }
  },

  async signOut(): Promise<void> {
    await supabase.auth.signOut();
  },
};
