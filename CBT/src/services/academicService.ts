import * as Crypto from 'expo-crypto';
import { invokeEdgeFunction, supabase } from '@/services/supabase';
import { sha256Hex } from '@/utils/sha256';
import type { AnswerOption, MembershipContext, SchoolRole } from '@/types/educbt';

export const academicService = {
  // ---------------- TEACHER & PROCTOR ----------------

  async listSubjects(schoolId: string) {
    const { data, error } = await supabase
      .from('subjects')
      .select('id, code, name, is_active')
      .eq('school_id', schoolId)
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async listClasses(schoolId: string) {
    const { data, error } = await supabase
      .from('classes')
      .select('id, code, name, academic_year, is_active')
      .eq('school_id', schoolId)
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async listQuestionBanks(schoolId: string) {
    const { data, error } = await supabase
      .from('question_banks')
      .select('id, subject_id, title, description, is_archived, created_at, subjects ( name, code )')
      .eq('school_id', schoolId)
      .eq('is_archived', false)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async createQuestionBank(params: {
    schoolId: string;
    subjectId: string;
    membershipId: string;
    title: string;
    description?: string;
  }) {
    const { data, error } = await supabase
      .from('question_banks')
      .insert({
        school_id: params.schoolId,
        subject_id: params.subjectId,
        created_by_membership_id: params.membershipId,
        title: params.title.trim(),
        description: params.description?.trim() || null,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async listQuestionsByBank(schoolId: string, bankId: string) {
    const { data, error } = await supabase
      .from('questions')
      .select('id, question_text, option_a, option_b, option_c, option_d, default_points, is_active, created_at')
      .eq('school_id', schoolId)
      .eq('question_bank_id', bankId)
      .eq('is_active', true)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async createQuestionWithPrivateKey(params: {
    schoolId: string;
    bankId: string;
    questionText: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    correctOption: AnswerOption;
    points?: number;
    explanation?: string;
  }) {
    const { data: q, error } = await supabase
      .from('questions')
      .insert({
        school_id: params.schoolId,
        question_bank_id: params.bankId,
        question_text: params.questionText.trim(),
        option_a: params.optionA.trim(),
        option_b: params.optionB.trim(),
        option_c: params.optionC.trim(),
        option_d: params.optionD.trim(),
        default_points: params.points ?? 10,
      })
      .select()
      .single();
    if (error || !q) throw new Error(error?.message ?? 'Gagal menyimpan soal.');

    // Store answer key strictly in private schema via secure RPC (ADR-06 / FR-STAFF-006)
    const { error: keyErr } = await supabase.rpc('set_question_bank_answer_key', {
      p_question_id: q.id,
      p_correct_option: params.correctOption,
      p_explanation: params.explanation?.trim() || null,
    });
    if (keyErr) throw new Error(`Soal dibuat tetapi kunci jawaban gagal disimpan: ${keyErr.message}`);
    return q;
  },

  async deleteQuestion(schoolId: string, questionId: string) {
    const { error } = await supabase
      .from('questions')
      .update({ is_active: false })
      .eq('school_id', schoolId)
      .eq('id', questionId);
    if (error) throw new Error(error.message);
  },

  async restoreQuestion(schoolId: string, questionId: string) {
    const { error } = await supabase
      .from('questions')
      .update({ is_active: true })
      .eq('school_id', schoolId)
      .eq('id', questionId);
    if (error) throw new Error(error.message);
  },

  async listStaffExams(schoolId: string) {
    const { data, error } = await supabase
      .from('exams')
      .select(
        `
        id, title, instructions, duration_minutes, starts_at, ends_at, max_attempts, status, published_at,
        access_token_hint,
        subjects ( id, name, code ),
        exam_packages ( id, version, status, is_current, published_at ),
        exam_assignments ( id, class_id, classes ( name ) )
      `,
      )
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async setExamAccessToken(params: {
    schoolId: string;
    examId: string;
    plaintextToken: string;
  }) {
    const clean = params.plaintextToken.trim().toUpperCase().replace(/\s+/g, '');
    if (clean.length < 4) {
      throw new Error('Token soal minimal 4 karakter.');
    }
    const tokenHash = sha256Hex(clean);
    const hint = `${clean.slice(0, 3)}-****`;
    const { data, error } = await supabase.rpc('set_exam_access_token', {
      p_school_id: params.schoolId,
      p_exam_id: params.examId,
      p_token_hash: tokenHash,
      p_token_hint: hint,
    });
    if (error) throw new Error(error.message);
    return { plaintextToken: clean, hint, data };
  },

  async createExamWithQuestionsAndClass(params: {
    schoolId: string;
    subjectId: string;
    membershipId: string;
    classId: string;
    bankId: string;
    title: string;
    instructions: string;
    durationMinutes: number;
    startsAt: string;
    endsAt: string;
    maxAttempts?: number;
  }) {
    const { data: exam, error } = await supabase
      .from('exams')
      .insert({
        school_id: params.schoolId,
        subject_id: params.subjectId,
        created_by_membership_id: params.membershipId,
        title: params.title.trim(),
        instructions: params.instructions.trim() || null,
        duration_minutes: params.durationMinutes,
        starts_at: params.startsAt,
        ends_at: params.endsAt,
        max_attempts: params.maxAttempts ?? 1,
        status: 'draft',
      })
      .select()
      .single();
    if (error || !exam) throw new Error(error?.message ?? 'Gagal membuat ujian.');

    // Assign to selected class
    const { error: assignErr } = await supabase.from('exam_assignments').insert({
      school_id: params.schoolId,
      exam_id: exam.id,
      class_id: params.classId,
      assigned_by_membership_id: params.membershipId,
    });
    if (assignErr) throw new Error(`Ujian dibuat tetapi penugasan kelas gagal: ${assignErr.message}`);

    // Attach active questions from selected question bank
    const bankQuestions = await this.listQuestionsByBank(params.schoolId, params.bankId);
    if (bankQuestions.length > 0) {
      const rows = bankQuestions.map((q, idx) => ({
        school_id: params.schoolId,
        exam_id: exam.id,
        question_id: q.id,
        question_number: idx + 1,
        points: q.default_points,
      }));
      const { error: eqErr } = await supabase.from('exam_questions').insert(rows);
      if (eqErr) throw new Error(`Gagal menautkan soal ke ujian: ${eqErr.message}`);
    }

    return exam;
  },

  async publishExamPackage(schoolId: string, examId: string) {
    const { data, error } = await invokeEdgeFunction<{
      packageId: string;
      version: number;
      questionCount: number;
      sha256: string;
    }>('publish-exam-package', { schoolId, examId }, { authenticated: true });
    if (error || !data) {
      throw new Error(error ?? 'Gagal menerbitkan paket ujian.');
    }
    return data;
  },

  async issueProctorToken(params: {
    schoolId: string;
    examId: string | null;
    expiresInHours?: number;
    note?: string;
  }) {
    // Strictly School Operator ONLY — generates plaintext token, hashes with deterministic SHA-256
    const rand = Crypto.randomUUID().replace(/-/g, '').toUpperCase();
    const plaintextToken = `OPS-${rand.slice(0, 4)}-${rand.slice(4, 8)}`;
    const tokenHash = sha256Hex(plaintextToken);
    const expiresAt = new Date(
      Date.now() + (params.expiresInHours ?? 12) * 3600 * 1000,
    ).toISOString();

    const { data, error } = await supabase.rpc('issue_proctor_unlock_token', {
      p_school_id: params.schoolId,
      p_exam_id: params.examId,
      p_token_hash: tokenHash,
      p_expires_at: expiresAt,
      p_max_uses: 1,
      p_note: params.note?.trim() || null,
    });
    if (error) throw new Error(error.message);

    return {
      plaintextToken,
      metadata: data,
    };
  },

  async listProctorTokens(schoolId: string, examId: string | null = null) {
    const { data, error } = await supabase.rpc('list_exam_proctor_token_hashes', {
      p_school_id: schoolId,
      p_exam_id: examId,
    });
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{
      id: string;
      token_jti: string;
      expires_at: string;
      max_uses: number;
      used_count: number;
      note: string | null;
      created_at: string;
    }>;
  },

  // ---------------- LOGIN AS (IMPERSONATION) ----------------

  async listImpersonatableUsers(schoolId?: string) {
    const { data, error } = await supabase.rpc('list_impersonatable_users', {
      p_school_id: schoolId ?? null,
    });
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{
      membership_id: string;
      user_id: string;
      school_id: string;
      role: SchoolRole;
      status: 'active';
      login_identifier: string | null;
      full_name: string;
      email_display: string | null;
      school: MembershipContext['school'];
      student_profile: MembershipContext['student_profile'];
    }>;
  },

  async logImpersonationEvent(params: {
    schoolId: string;
    targetUserId: string;
    targetRole: string;
    action: 'LOGIN_AS_START' | 'LOGIN_AS_EXIT';
  }) {
    await supabase.rpc('log_impersonation_event', {
      p_school_id: params.schoolId,
      p_target_user_id: params.targetUserId,
      p_target_role: params.targetRole,
      p_action: params.action,
    });
  },

  async listExamViolations(schoolId: string) {
    const { data, error } = await supabase
      .from('exam_violation_logs')
      .select(
        `
        id, attempt_id, event_type, occurred_at_client, received_at, metadata,
        exam_attempts ( exam_id, status, exams ( title ) )
      `,
      )
      .eq('school_id', schoolId)
      .order('received_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async listExamResults(schoolId: string) {
    const { data, error } = await supabase
      .from('exam_results')
      .select(
        `
        id, attempt_id, score, total_points, correct_count, wrong_count, unanswered_count, evaluated_at, review_status,
        exam_attempts (
          id, attempt_number, status, server_received_at,
          exams ( id, title ),
          school_memberships (
            login_identifier,
            profiles:profiles!school_memberships_user_id_fkey ( full_name )
          )
        )
      `,
      )
      .eq('school_id', schoolId)
      .order('evaluated_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  // ---------------- SCHOOL OPERATOR ----------------

  async listSchoolExamAttempts(schoolId: string) {
    const { data, error } = await supabase.rpc('list_school_exam_attempts', {
      p_school_id: schoolId,
    });
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{
      attempt_id: string;
      exam_id: string;
      exam_title: string;
      subject_name: string;
      student_membership_id: string;
      student_name: string;
      login_identifier: string;
      status: string;
      attempt_number: number;
      answer_count: number;
      score: number | null;
      total_points: number | null;
      review_status: string | null;
      server_received_at: string | null;
      client_completed_at: string | null;
    }>;
  },

  async resetStudentExamAnswers(params: {
    schoolId: string;
    examId: string;
    studentMembershipId: string;
    attemptId?: string | null;
    reason?: string;
  }) {
    const { data, error } = await supabase.rpc('reset_student_exam_answers', {
      p_school_id: params.schoolId,
      p_exam_id: params.examId,
      p_student_membership_id: params.studentMembershipId,
      p_attempt_id: params.attemptId ?? null,
      p_reason: params.reason?.trim() || null,
    });
    if (error) throw new Error(error.message);
    return data as {
      reset_id: string;
      exam_id: string;
      student_membership_id: string;
      deleted_attempts: number;
      deleted_answers: number;
      deleted_results: number;
      deleted_receipts: number;
      deleted_violations: number;
      reset_at: string;
    };
  },

  async listMyExamResets(schoolId: string) {
    const { data, error } = await supabase.rpc('list_my_exam_resets', {
      p_school_id: schoolId,
    });
    if (error) return [];
    return (data ?? []) as Array<{ exam_id: string; reset_at: string }>;
  },

  async getSchoolOverview(schoolId: string) {
    const { data, error } = await supabase.rpc('get_school_overview', { p_school_id: schoolId });
    if (error) throw new Error(error.message);
    return data as {
      student_count: number;
      teacher_count: number;
      class_count: number;
      subject_count: number;
      exam_count: number;
      published_exam_count: number;
      attempt_count: number;
      violation_count: number;
      recent_audit_logs: Array<{
        id: number;
        action: string;
        entity_table: string;
        created_at: string;
        metadata: Record<string, unknown>;
      }>;
    };
  },

  async updateSchoolProfile(schoolId: string, name: string, settings: Record<string, unknown>) {
    const { data, error } = await supabase
      .from('schools')
      .update({ name: name.trim(), settings })
      .eq('id', schoolId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async listSchoolMembers(schoolId: string) {
    const { data, error } = await supabase
      .from('school_memberships')
      .select(
        `
        id, user_id, role, status, login_identifier, created_at,
        profiles:profiles!school_memberships_user_id_fkey ( full_name, email_display, is_active ),
        student_profiles ( nisn, face_enrollment_status )
      `,
      )
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  },

  async provisionSchoolUser(params: {
    schoolId: string;
    role: 'student' | 'teacher';
    fullName: string;
    loginIdentifier: string;
    nisn: string | null;
    temporaryPassword: string;
  }) {
    const { data, error } = await invokeEdgeFunction<{
      userId: string;
      membershipId: string;
      loginIdentifier: string;
    }>('provision-user', params, { authenticated: true });
    if (error || !data) {
      throw new Error(error ?? 'Gagal membuat akun pengguna.');
    }
    return data;
  },

  async updateMemberStatus(
    schoolId: string,
    membershipId: string,
    status: 'active' | 'suspended' | 'revoked',
  ) {
    const { data, error } = await supabase.rpc('update_school_membership_status', {
      p_school_id: schoolId,
      p_membership_id: membershipId,
      p_status: status,
    });
    if (error) throw new Error(error.message);
    return data;
  },

  async createClass(params: {
    schoolId: string;
    code: string;
    name: string;
    academicYear: string;
  }) {
    const { data, error } = await supabase
      .from('classes')
      .insert({
        school_id: params.schoolId,
        code: params.code.trim().toUpperCase(),
        name: params.name.trim(),
        academic_year: params.academicYear.trim(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async createSubject(params: { schoolId: string; code: string; name: string }) {
    const { data, error } = await supabase
      .from('subjects')
      .insert({
        school_id: params.schoolId,
        code: params.code.trim().toUpperCase(),
        name: params.name.trim(),
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data;
  },

  async assignStudentToClass(params: {
    schoolId: string;
    classId: string;
    studentMembershipId: string;
  }) {
    const { error } = await supabase.from('class_memberships').insert({
      school_id: params.schoolId,
      class_id: params.classId,
      membership_id: params.studentMembershipId,
    });
    if (error) throw new Error(error.message);
  },

  async assignTeacherToClassSubject(params: {
    schoolId: string;
    classId: string;
    subjectId: string;
    teacherMembershipId: string;
  }) {
    const { error } = await supabase.from('teacher_assignments').insert({
      school_id: params.schoolId,
      class_id: params.classId,
      subject_id: params.subjectId,
      teacher_membership_id: params.teacherMembershipId,
      is_active: true,
    });
    if (error) throw new Error(error.message);
  },

  // ---------------- PLATFORM DEVELOPER OPERATOR ----------------

  async getPlatformOverview() {
    const { data, error } = await supabase.rpc('get_platform_overview');
    if (error) throw new Error(error.message);
    return data as {
      total_schools: number;
      active_schools: number;
      total_users: number;
      total_attempts: number;
      min_app_version: string;
      service_health: string;
      schools: Array<{
        id: string;
        code: string;
        name: string;
        status: 'active' | 'suspended' | 'inactive';
        member_count: number;
        active_exam_count: number;
        attempt_count: number;
        last_heartbeat: {
          last_sync_at: string | null;
          app_version: string | null;
          service_status: string;
          reported_at: string;
        } | null;
      }>;
      break_glass_logs: Array<{
        id: string;
        school_id: string;
        purpose: string;
        status: string;
        expires_at: string | null;
        created_at: string;
      }>;
    };
  },

  async createOrUpdateTenant(params: {
    action: 'create' | 'update';
    schoolId?: string;
    name?: string;
    code?: string;
    status?: 'active' | 'suspended' | 'inactive';
  }) {
    const { data, error } = await supabase.rpc('manage_school_tenant', {
      p_action: params.action,
      p_school_id: params.schoolId ?? null,
      p_name: params.name ?? null,
      p_code: params.code ?? null,
      p_status: params.status ?? 'active',
      p_settings: {},
    });
    if (error) throw new Error(error.message);
    return data;
  },

  async requestBreakGlassAccess(params: {
    schoolId: string;
    purpose: string;
    durationMinutes?: number;
  }) {
    const { data, error } = await supabase.rpc('log_break_glass_request', {
      p_school_id: params.schoolId,
      p_purpose: params.purpose.trim(),
      p_duration_minutes: params.durationMinutes ?? 30,
    });
    if (error) throw new Error(error.message);
    return data;
  },
};
