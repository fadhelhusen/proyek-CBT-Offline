# Kontrak API, Edge Functions & RPC EduCBT

**Dokumen:** `API_CONTRACT.md`  
**Base URL:** `https://rvipugzevgebkqofamrb.supabase.co`

## 1. Edge Functions (`/functions/v1/<slug>`)

### 1.1 `POST /functions/v1/resolve-school` (Public)
- **Request:** `{ "schoolCode": "SMAN01" }`
- **Response `200`:** `{ "data": { "id": "uuid", "code": "SMAN01", "name": "SMAN 1 EduCBT Nusantara" } }`
- **Error:** `400` kode tidak valid, `404` sekolah tidak ditemukan/nonaktif.

### 1.2 `POST /functions/v1/login-identifier` (Public + Rate Limited)
- **Request:** `{ "schoolCode": "SMAN01", "identifier": "0051234567", "password": "..." }`
- **Response `200`:** `{ "session": { "access_token": "...", "refresh_token": "...", "expires_at": 123456, "token_type": "bearer" } }`
- **Error:** `401` pesan generik untuk kredensial salah, `429` terlalu banyak percobaan login (jendela 15 menit).

### 1.3 `POST /functions/v1/provision-user` (JWT — Operator Sekolah)
- **Request:** `{ "schoolId": "uuid", "role": "student"|"teacher", "fullName": "...", "loginIdentifier": "...", "nisn": "..."|null, "temporaryPassword": "..." }`
- **Response `201`:** `{ "data": { "userId": "uuid", "membershipId": "uuid", "schoolId": "uuid", "role": "...", "loginIdentifier": "..." } }`
- **Error:** `401` sesi tidak valid, `403` bukan Operator Sekolah aktif, `409` duplikat, `422` format tidak sesuai.

### 1.4 `POST /functions/v1/publish-exam-package` (JWT — Guru/Operator Sekolah)
- **Request:** `{ "schoolId": "uuid", "examId": "uuid" }`
- **Response `200`:** `{ "data": { "packageId": "uuid", "examId": "uuid", "version": 1, "questionCount": 5, "storageBucket": "educbt-exam-packages", "storagePath": "...", "sha256": "...", "status": "published" } }`
- **Jaminan:** Snapshot soal tidak memuat kunci jawaban; kunci jawaban dikunci terpisah di `private.exam_package_answer_keys`.

### 1.5 `POST /functions/v1/submit-exam-attempt` (JWT — Siswa, Idempotent)
- **Request:**
```json
{
  "attemptId": "uuid",
  "schoolId": "uuid",
  "examId": "uuid",
  "packageId": "uuid",
  "packageVersion": 1,
  "idempotencyKey": "uuid",
  "startedAt": "2026-12-07T01:00:00Z",
  "completedAt": "2026-12-07T01:30:00Z",
  "answers": [{ "question_id": "uuid", "selected_option": "B", "client_answered_at": "..." }],
  "violations": [{ "event_type": "APP_BACKGROUNDED", "occurred_at_client": "...", "metadata": {} }]
}
```
- **Response `200`:**
```json
{
  "data": {
    "receipt_id": "uuid",
    "receipt_code": "EDU-A1B2C3D4E5F67890",
    "attempt_id": "uuid",
    "accepted_at": "2026-12-07T01:35:00Z",
    "status": "accepted",
    "idempotent_replay": false
  }
}
```
- **Aturan Retry:** Mengirim ulang payload identik dengan `attemptId` & `idempotencyKey` yang sama mengembalikan receipt semula (`idempotent_replay: true`) tanpa duplikasi hasil. Payload berbeda dengan key sama ditolak `409 Conflict`.

## 2. PostgreSQL RPCs (`/rest/v1/rpc/<name>`)

| RPC | Pemanggil | Fungsi |
|---|---|---|
| `list_active_schools()` | `anon`, `authenticated` | Daftar sekolah aktif (`id, code, name`) |
| `get_my_session_context()` | `authenticated` | Profil, flag `is_platform_operator`, daftar membership + sekolah |
| `record_student_face_enrollment(...)` | Siswa aktif | Catat consent biometrik & metadata enrolment lokal (tanpa foto/embedding) |
| `set_question_bank_answer_key(...)` | Guru/Operator | Simpan kunci jawaban pada `private.question_bank_answer_keys` |
| `issue_proctor_unlock_token(...)` | Guru/Operator | Simpan hash SHA-256 token sekali pakai di `private.proctor_unlock_tokens` |
| `list_exam_proctor_token_hashes(...)` | Siswa ditugaskan / Staff | Ambil daftar hash token aktif untuk verifikasi offline |
| `get_school_overview(p_school_id)` | Operator Sekolah | Statistik sekolah & 20 audit log terbaru |
| `update_school_membership_status(...)` | Operator Sekolah | Aktifkan/tangguhkan akun anggota sekolah |
| `get_platform_overview()` | Operator Developer | Metadata agregat lintas sekolah & log break-glass |
| `manage_school_tenant(...)` | Operator Developer | Registrasi & pembaruan status tenant sekolah |
| `log_break_glass_request(...)` | Operator Developer | Catat permintaan akses dukungan teraudit dengan batas waktu |
