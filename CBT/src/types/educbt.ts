export type AppRole = 'student' | 'teacher' | 'school_operator' | 'developer_operator';
export type SchoolRole = 'student' | 'teacher' | 'school_operator';
export type AnswerOption = 'A' | 'B' | 'C' | 'D';

export type FaceEnrollmentStatus = 'not_enrolled' | 'enrolled' | 'revoked' | 'needs_review';

export type AttemptStatus =
  | 'NOT_STARTED'
  | 'DOWNLOADED'
  | 'READY'
  | 'IN_PROGRESS'
  | 'SUSPENDED'
  | 'COMPLETED_LOCAL'
  | 'SUBMITTING'
  | 'SUBMITTED'
  | 'EVALUATED'
  | 'SYNC_FAILED'
  | 'REVIEW_REQUIRED'
  | 'CANCELLED_BY_ADMIN'
  | 'EXPIRED';

export type StudentExamUiStatus =
  | 'BELUM_DIUNDUH'
  | 'MENGUNDUH'
  | 'SIAP_DIKERJAKAN'
  | 'SEDANG_DIKERJAKAN'
  | 'TERKUNCI'
  | 'SELESAI';

export interface SchoolSummary {
  id: string;
  code: string;
  name: string;
  status?: 'active' | 'suspended' | 'inactive';
  settings?: Record<string, unknown>;
}

export interface StudentProfileInfo {
  nisn: string;
  face_enrollment_status: FaceEnrollmentStatus;
  updated_at?: string;
}

export interface MembershipContext {
  id: string;
  school_id: string;
  role: SchoolRole;
  status: 'invited' | 'active' | 'suspended' | 'revoked';
  login_identifier: string | null;
  school: SchoolSummary;
  student_profile: StudentProfileInfo | null;
}

export interface UserProfile {
  id: string;
  full_name: string;
  username: string | null;
  email_display: string | null;
  is_active: boolean;
}

export interface SessionContext {
  user_id: string;
  profile: UserProfile;
  is_platform_operator: boolean;
  memberships: MembershipContext[];
  activeRole: AppRole;
  activeMembership: MembershipContext | null;
}

export interface LocalExamRecord {
  exam_id: string;
  school_id: string;
  package_id: string;
  package_version: number;
  manifest_hash: string;
  access_token_hash: string | null;
  access_token_hint: string | null;
  title: string;
  subject_name: string;
  instructions: string;
  duration_seconds: number;
  question_count: number;
  starts_at: string;
  ends_at: string;
  status: StudentExamUiStatus;
  downloaded_at: string | null;
  needs_update: number; // 0 | 1
}

/**
 * Local question record stored in SQLite.
 * STRICT RULE (ADR-06 / FR-EXAM-006): NEVER contains correct_answer or answer key.
 */
export interface LocalQuestionRecord {
  question_id: string;
  exam_id: string;
  package_id: string;
  question_number: number;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  media_local_path: string | null;
}

export interface LocalAttemptRecord {
  attempt_id: string;
  exam_id: string;
  school_id: string;
  package_id: string;
  package_version: number;
  idempotency_key: string;
  status: AttemptStatus;
  started_at: string | null;
  remaining_seconds: number;
  last_checkpoint_at: string | null;
  current_question_index: number;
  completed_at: string | null;
  sync_status: 'PENDING' | 'SYNCING' | 'SENT' | 'FAILED';
  receipt_id: string | null;
  receipt_code: string | null;
  receipt_accepted_at: string | null;
  last_sync_error: string | null;
}

export interface LocalAnswerRecord {
  id: string;
  attempt_id: string;
  question_id: string;
  selected_option: AnswerOption | null;
  is_doubtful: number; // 0 | 1
  updated_at: string;
}

export interface LocalViolationLogRecord {
  id: string;
  attempt_id: string;
  event_type: string;
  occurred_at: string;
  metadata_json: string;
  sync_status: 'PENDING' | 'SENT';
}

export interface LocalProctorTokenHashRecord {
  token_jti: string;
  exam_id: string; // exam UUID or '*' for school-wide operator unlock token
  token_hash: string;
  expires_at: string;
  used_locally: number; // 0 | 1
}

export interface LocalSyncQueueRecord {
  id: string;
  entity_type: 'EXAM_ATTEMPT';
  entity_id: string;
  idempotency_key: string;
  status: 'PENDING' | 'SYNCING' | 'SENT' | 'FAILED';
  retry_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface RemoteAssignedExam {
  id: string;
  school_id: string;
  title: string;
  instructions: string | null;
  duration_minutes: number;
  starts_at: string;
  ends_at: string;
  max_attempts: number;
  status: string;
  subject_name: string;
  access_token_hash: string | null;
  access_token_hint: string | null;
  current_package: {
    id: string;
    version: number;
    manifest_hash: string;
    storage_path: string | null;
    question_count: number;
  } | null;
}

export interface SubmissionReceipt {
  receipt_id: string;
  receipt_code: string;
  attempt_id: string;
  accepted_at: string;
  status: string;
  idempotent_replay: boolean;
}
