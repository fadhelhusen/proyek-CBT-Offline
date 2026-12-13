# Dokumentasi Database EduCBT (Cloud PostgreSQL & Local SQLite)

**Dokumen:** `DATABASE.md`  
**Proyek Supabase:** `educbt-dev` (`rvipugzevgebkqofamrb`, PostgreSQL 17)

## 1. Diagram Relasi Entitas Cloud (Multi-Tenant)

```mermaid
erDiagram
    schools ||--o{ school_memberships : "has"
    profiles ||--o{ school_memberships : "belongs"
    school_memberships ||--o| student_profiles : "extends"
    schools ||--o{ classes : "owns"
    schools ||--o{ subjects : "owns"
    classes ||--o{ class_memberships : "enrolls"
    schools ||--o{ question_banks : "owns"
    question_banks ||--o{ questions : "contains"
    questions ||--|| private_question_bank_answer_keys : "secured_by"
    schools ||--o{ exams : "schedules"
    exams ||--o{ exam_assignments : "assigned_to"
    exams ||--o{ exam_packages : "publishes"
    exam_packages ||--o{ exam_package_questions : "snapshots"
    exam_packages ||--o{ private_exam_package_answer_keys : "private_keys"
    exams ||--o{ exam_attempts : "tracks"
    exam_attempts ||--o{ exam_attempt_answers : "records"
    exam_attempts ||--o| exam_results : "evaluated_as"
    exam_attempts ||--o| submission_receipts : "proves"
    exam_attempts ||--o{ exam_violation_logs : "audits"
```

## 2. Schema Cloud (`public` vs `private`)

### Schema `public` (Dilindungi RLS Wajib)
- `schools`, `profiles`, `school_memberships`, `student_profiles`
- `classes`, `class_memberships`, `subjects`, `teacher_assignments`
- `question_banks`, `questions` *(tanpa kolom kunci jawaban)*
- `exams`, `exam_assignments`, `exam_questions`, `exam_packages`, `exam_package_questions`
- `exam_attempts`, `exam_attempt_answers`, `exam_results` *(RLS: khusus staff sekolah, siswa dilarang baca)*, `submission_receipts`
- `exam_violation_logs`, `proctor_unlock_events`, `device_installations`, `school_heartbeats`

### Schema `private` (Tidak Terekspos Data API / Deny-All)
- `private.question_bank_answer_keys` — kunci jawaban bank soal
- `private.exam_answer_keys` & `private.exam_package_answer_keys` — snapshot kunci jawaban untuk penilaian server-side
- `private.proctor_unlock_tokens` — hash SHA-256 token pengawas (`max_uses = 1`, tanpa plaintext)
- `private.biometric_consents` & `private.face_enrollment_metadata` — bukti persetujuan & versi model (tanpa foto/embedding)
- `private.platform_operators` — daftar Operator Developer terotorisasi
- `private.break_glass_access` — pencatatan akses dukungan khusus lintas tenant
- `private.audit_logs` — log audit administratif append-only
- `private.auth_login_rate_limits` — proteksi rate limiting login

## 3. Kebijakan RLS Utama

1. Semua tabel di `public` mengaktifkan RLS dengan role eksplisit `TO authenticated` (tidak menggunakan `auth.role()`).
2. Otorisasi membaca dari `school_memberships` dan `private.platform_operators`, BUKAN `user_metadata`.
3. Isolasi multi-tenant diverifikasi: siswa/guru/operator `SMAN01` tidak dapat membaca baris milik `SMKN02`.
4. `exam_results` menggunakan policy `exam_results_select_staff_only` sehingga siswa mendapat 0 baris meski memanggil REST API langsung.
5. Seluruh RPC `SECURITY DEFINER` menggunakan `SET search_path = ''`, memeriksa `auth.uid()`, dan mencabut hak `EXECUTE` dari `PUBLIC` serta `anon` (kecuali `list_active_schools` yang hanya mengembalikan `id, code, name` sekolah aktif).

## 4. Schema Lokal Offline (Expo SQLite v1 — `educbt_offline.db`)

| Tabel | Tujuan | Catatan Keamanan |
|---|---|---|
| `local_profile` | Cache profil minimum untuk offline resume | Tidak menyimpan password |
| `local_exams` | Metadata ujian, versi paket, manifest hash, status UI | Tervalidasi SHA-256 |
| `local_questions` | Butir soal & opsi A–D | **Tidak memiliki kolom kunci jawaban** |
| `local_attempts` | State attempt, timer checkpoint, status sync, receipt | Transaksi WAL |
| `local_answers` | Pilihan jawaban & status Ragu-Ragu per soal | Autosave transaksional |
| `local_violation_logs` | Log event proctoring offline | Disinkronkan saat submit |
| `local_sync_queue` | Outbox antrean pengiriman per `idempotency_key` | Retry aman tanpa duplikasi |
| `local_package_files` | Manifest & checksum file paket | Diverifikasi sebelum siap |
| `local_proctor_tokens` | Hash SHA-256 token pengawas & flag `used_locally` | Tanpa plaintext token |
