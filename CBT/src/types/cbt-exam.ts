export type AnswerOption = 'A' | 'B' | 'C' | 'D';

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
  kelas: string;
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
 * Local question record stored in SQLite for students.
 * STRICT RULE: NEVER contains correct_option or answer key.
 */
export interface LocalQuestionRecord {
  question_id: string;
  exam_id: string;
  package_id: string;
  question_number: number;
  question_text: string;
  question_image?: string | null;
  option_a: string;
  option_a_image?: string | null;
  option_b: string;
  option_b_image?: string | null;
  option_c: string;
  option_c_image?: string | null;
  option_d: string;
  option_d_image?: string | null;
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
  exam_id: string; // exam UUID or '*' for global unlock token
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

export interface SubmissionReceipt {
  receipt_id: string;
  receipt_code: string;
  attempt_id: string;
  accepted_at: string;
  status: string;
  idempotent_replay: boolean;
}

/**
 * Bank soal item (hanya untuk Guru / Admin).
 */
export interface BankSoalItem {
  id: string;
  exam_id: string | null;
  mapel: string;
  kelas: string;
  guru_id: string;
  question_number: number;
  question_text: string;
  question_image?: string | null;
  option_a: string;
  option_a_image?: string | null;
  option_b: string;
  option_b_image?: string | null;
  option_c: string;
  option_c_image?: string | null;
  option_d: string;
  option_d_image?: string | null;
  correct_option: AnswerOption;
  created_at: string;
}

/**
 * Metadata ujian yang diperkaya untuk alur offline-first.
 */
export interface ExamCatalogItem {
  id: string;
  judul: string;
  mapel: string;
  kelas: string;
  guruId: string;
  guruNama?: string;
  status: 'berlangsung' | 'terjadwal' | 'selesai';
  durasiMenit: number;
  jumlahSoal: number;
  instruksi: string;
  accessTokenHash: string | null;
  accessTokenHint: string | null;
  /** Hanya tampil untuk Guru / Admin saat baru diterbitkan */
  accessTokenPlain?: string | null;
  startsAt: string;
  endsAt: string;
  packageVersion: number;
}

export interface UnlockTokenRecord {
  id: string;
  token_jti: string;
  exam_id: string; // '*' atau exam UUID
  exam_title?: string;
  token_hash: string;
  issued_by_name: string;
  issued_by_role: 'admin' | 'guru';
  note: string;
  expires_at: string;
  used: boolean;
  created_at: string;
}

export interface ExamResultSummary {
  id: string;
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  mapel: string;
  kelas: string;
  student_id: string;
  student_name: string;
  student_nisn: string;
  correct_count: number;
  total_questions: number;
  score: number;
  violation_count: number;
  submitted_at: string;
  receipt_code: string;
}

export interface ViolationAuditRecord {
  id: string;
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  student_name: string;
  event_type: string;
  reason: string;
  occurred_at: string;
}
