# Arsitektur Sistem EduCBT

**Dokumen:** `ARCHITECTURE.md`  
**Acuan:** `EDUCBT-SRS-001` v1.0

## 1. Diagram Konteks & Trust Boundary

```mermaid
flowchart LR
    subgraph Device["Perangkat Android BYOD (Untrusted Client)"]
        UI["Expo Router UI (4 Role)"]
        Domain["Domain Layer (State Machine & Validators)"]
        SQLite["Expo SQLite WAL (Paket & Jawaban - Tanpa Kunci)"]
        Keystore["SecureStore / Android Keystore (Session & Template Wajah)"]
        Guard["Proctoring Guard (NetInfo, AppState, FLAG_SECURE)"]
        Camera["Kamera Depan & On-Device Face Verification"]
        UI --> Domain --> SQLite
        UI --> Keystore
        UI --> Guard
        UI --> Camera --> Keystore
    end

    subgraph Cloud["Supabase Cloud (Trusted Boundary)"]
        Edge["Edge Functions (resolve-school, login-identifier, provision-user, publish-exam-package, submit-exam-attempt)"]
        Auth["Supabase Auth (JWT)"]
        PGPublic["PostgreSQL public.* (Multi-Tenant RLS)"]
        PGPrivate["PostgreSQL private.* (Answer Keys, Proctor Hashes, Audit Logs)"]
        Storage["Supabase Storage (educbt-exam-packages)"]
        Edge --> Auth
        Edge --> PGPublic
        Edge --> PGPrivate
        Edge --> Storage
    end

    UI -- "HTTPS + Publishable Key + JWT (Online Only)" --> Edge
    UI -- "HTTPS + RLS (Online Only)" --> PGPublic
    UI -- "HTTPS Signed Download (Online Only)" --> Storage
```

## 2. Pembagian Lapisan Kode (Clean Layered Architecture)

| Lapisan | Lokasi | Tanggung Jawab |
|---|---|---|
| Presentation | `src/app/`, `src/components/`, `src/constants/theme.ts` | Layar berbasis role, navigasi 4 tab siswa, light/dark tokens, loading/empty/error/offline state |
| Application / State | `src/stores/AuthContext.tsx`, `src/services/` | Orkestrasi login online/offline resume, download paket, sinkronisasi idempotent, proctoring |
| Domain | `src/domain/state-machines/`, `src/domain/rules/`, `src/domain/validators/` | Aturan transisi attempt, cosine similarity & EER, verifikasi token hash offline, parser CSV, answer-key leak guard |
| Data | `src/database/`, `src/data/local/` | Migrasi SQLite v1, transaksi penyimpanan jawaban, outbox sinkronisasi |
| Infrastructure | `expo-sqlite`, `expo-secure-store`, `expo-camera`, `expo-screen-capture`, `@react-native-community/netinfo` | Integrasi OS Android, keamanan penyimpanan, pemantauan jaringan & lifecycle |

## 3. Alur Online vs Offline

1. **Fase Online (Pra-Ujian):**
   - Login melalui Edge Function `login-identifier` -> token disimpan di `expo-secure-store`.
   - Enrolment wajah lokal menyimpan embedding terenkripsi di Keystore, lalu mencatat consent + metadata ke server via RPC `record_student_face_enrollment`.
   - Unduh paket ujian dari Storage / `exam_package_questions`, validasi SHA-256 dan `assertNoAnswerKeyLeak`, lalu simpan ke SQLite beserta hash SHA-256 token pengawas.
2. **Fase Offline Penuh (Pelaksanaan Ujian):**
   - `prepare.tsx` memeriksa NetInfo (`isConnected === false`). Jika jaringan aktif, mulai ujian ditahan.
   - `verify-face.tsx` mencocokkan wajah dengan template Keystore lokal (atau jalur manual pengawas) lalu menutup kamera segera.
   - `room.tsx` mengaktifkan `FLAG_SECURE`, menjalankan timer persisten dengan checkpoint 5 detik ke SQLite, menyimpan setiap jawaban secara transaksional, dan mengunci sesi (`SUSPENDED`) jika `AppState` berpindah ke background atau jaringan aktif kembali.
3. **Fase Online (Pasca-Ujian):**
   - Siswa menyalakan internet dan mengirim antrean pada tab **Tugas** (`tasks.tsx`) ke Edge Function `submit-exam-attempt` memakai `(attemptId, idempotencyKey)`.
   - Server memvalidasi penugasan, paket, dan jawaban, menghitung nilai menggunakan `private.exam_package_answer_keys`, menyimpan `exam_results`, dan mengembalikan `submission_receipts` tanpa nilai numerik ke perangkat siswa.
   - Setelah receipt tersimpan, baris soal lokal pada SQLite dibersihkan (`cleanupQuestionsAfterReceipt`).
