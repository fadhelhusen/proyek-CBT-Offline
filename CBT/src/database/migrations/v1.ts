/**
 * SQLite Migration v1 — Local Offline Schema per SRS Section 8.1.
 * SECURITY INVARIANTS:
 * 1. local_questions NEVER has correct_option / answer key column (ADR-06 / NFR-SEC-003).
 * 2. Biometric embeddings are NEVER stored in SQLite (ADR-07 / NFR-SEC-004).
 * 3. local_proctor_tokens stores only SHA-256 hashes, never plaintext tokens (FR-OFF-011).
 */
export const SCHEMA_VERSION = 2;

export const MIGRATION_V1_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS local_schema_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS local_profile (
    user_id TEXT PRIMARY KEY NOT NULL,
    school_id TEXT NOT NULL,
    school_code TEXT NOT NULL,
    school_name TEXT NOT NULL,
    nisn TEXT,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL,
    face_enrollment_status TEXT NOT NULL DEFAULT 'not_enrolled',
    synced_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS local_exams (
    exam_id TEXT PRIMARY KEY NOT NULL,
    school_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    package_version INTEGER NOT NULL,
    manifest_hash TEXT NOT NULL,
    access_token_hash TEXT,
    access_token_hint TEXT,
    title TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    instructions TEXT NOT NULL DEFAULT '',
    duration_seconds INTEGER NOT NULL,
    question_count INTEGER NOT NULL DEFAULT 0,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'BELUM_DIUNDUH',
    downloaded_at TEXT,
    needs_update INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE TABLE IF NOT EXISTS local_questions (
    question_id TEXT NOT NULL,
    exam_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    question_number INTEGER NOT NULL,
    question_text TEXT NOT NULL,
    option_a TEXT NOT NULL,
    option_b TEXT NOT NULL,
    option_c TEXT NOT NULL,
    option_d TEXT NOT NULL,
    media_local_path TEXT,
    PRIMARY KEY (exam_id, question_id)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_local_questions_exam_num
    ON local_questions (exam_id, question_number);`,
  `CREATE TABLE IF NOT EXISTS local_attempts (
    attempt_id TEXT PRIMARY KEY NOT NULL,
    exam_id TEXT NOT NULL,
    school_id TEXT NOT NULL,
    package_id TEXT NOT NULL,
    package_version INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL,
    started_at TEXT,
    remaining_seconds INTEGER NOT NULL,
    last_checkpoint_at TEXT,
    current_question_index INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    sync_status TEXT NOT NULL DEFAULT 'PENDING',
    receipt_id TEXT,
    receipt_code TEXT,
    receipt_accepted_at TEXT,
    last_sync_error TEXT
  );`,
  `CREATE INDEX IF NOT EXISTS idx_local_attempts_exam
    ON local_attempts (exam_id, status);`,
  `CREATE TABLE IF NOT EXISTS local_answers (
    id TEXT PRIMARY KEY NOT NULL,
    attempt_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    selected_option TEXT,
    is_doubtful INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE (attempt_id, question_id)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_local_answers_attempt
    ON local_answers (attempt_id);`,
  `CREATE TABLE IF NOT EXISTS local_violation_logs (
    id TEXT PRIMARY KEY NOT NULL,
    attempt_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    sync_status TEXT NOT NULL DEFAULT 'PENDING'
  );`,
  `CREATE INDEX IF NOT EXISTS idx_local_violations_attempt
    ON local_violation_logs (attempt_id);`,
  `CREATE TABLE IF NOT EXISTS local_sync_queue (
    id TEXT PRIMARY KEY NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'PENDING',
    retry_count INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS local_package_files (
    id TEXT PRIMARY KEY NOT NULL,
    exam_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    checksum TEXT NOT NULL,
    download_status TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS local_proctor_tokens (
    token_jti TEXT PRIMARY KEY NOT NULL,
    exam_id TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_locally INTEGER NOT NULL DEFAULT 0
  );`,
];
