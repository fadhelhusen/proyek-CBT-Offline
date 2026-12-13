# Changelog EduCBT

Semua perubahan penting pada proyek EduCBT dicatat pada dokumen ini mengikuti baseline `EDUCBT-SRS-001`.

## [1.0.0] — 2026-12-07

### Ditambahkan
- **Backend & Multi-Tenant Supabase (`educbt-dev`):**
  - Migrasi `educbt_operational_rpcs` dan `educbt_revoke_anon_operational_rpcs` untuk RPC `list_active_schools`, `get_my_session_context`, `record_student_face_enrollment`, `issue_proctor_unlock_token`, `list_exam_proctor_token_hashes`, `get_school_overview`, `update_school_membership_status`, `get_platform_overview`, `manage_school_tenant`, dan `log_break_glass_request`.
  - Seed data uji non-produksi lintas tenant (`SMAN01` & `SMKN02`) untuk keempat role beserta 2 paket ujian terpublikasi dan token pengawas hash SHA-256.
  - Script pengujian RLS multi-tenant & privasi nilai (`supabase/tests/rls_verification.sql`).
- **Arsitektur Modular & Design System (`CBT/`):**
  - Design tokens tunggal Light & Dark di `src/constants/theme.ts`, komponen reusable `ThemedText`, `ThemedView`, `Card`, `InputField`, `GradientButton`, `StatusBadge`, `StateView`, `ConfirmDialog`, dan `ScreenBackground`.
  - `BottomNav` siswa disesuaikan menjadi tepat 4 menu (`Home`, `Ujian`, `Tugas`, `Profil`) tanpa tab Nilai sesuai ADR-04 & FR-STU-002.
  - Domain layer (`attemptStateMachine`, `faceVerification`, `proctorToken`, `validators` termasuk parser CSV & `assertNoAnswerKeyLeak`).
  - Lapisan offline SQLite WAL (`src/database/migrations/v1.ts`, `src/data/local/examLocalRepository.ts`) bebas kunci jawaban dan bebas embedding plaintext.
- **Alur 4 Role Penuh:**
  - Auth: Onboarding 3 tahap, Pilih Sekolah (`resolve-school` + daftar tenant), Login sekolah & Operator Developer dengan penundaan anti-bruteforce.
  - Siswa: Dashboard Home tanpa nilai, Daftar Ujian hybrid online/offline, Detail & Unduh Paket SHA-256, Persiapan Offline NetInfo + instruksi Mode Pesawat, Enrolment & Verifikasi Wajah On-Device + jalur manual Pengawas, Ruang Ujian Offline (`FLAG_SECURE`, timer persisten, autosave SQLite, Ragu-Ragu, Grid Navigator aksesibel, Proctoring Lock + Offline Token Unlock), dan Tab Tugas (Sinkronisasi idempotent & Tanda Terima Digital).
  - Guru/Pengawas: Dashboard, CRUD Bank Soal + Kunci Privat, Kelola Ujian & Publikasi Paket, Pengawasan & Penerbitan Token Sekali Pakai, Hasil Penilaian & Ekspor CSV.
  - Operator Sekolah: Dashboard & Profil Sekolah, Manajemen Akun & Impor Massal CSV, CRUD Kelas & Mapel, Monitoring Ujian & Audit Log.
  - Operator Developer: Dashboard Kesehatan Platform, CRUD Tenant Sekolah, Heartbeat Sinkronisasi & Break-Glass Access.
- **Pengujian & Dokumentasi:**
  - 12 unit test domain (`tests/unit/domain.test.ts`), konfigurasi `eas.json` & `.env.example`, serta dokumentasi wajib lengkap di `CBT/docs/`.

### Diperbarui
- **Penerapan Konsep UI/UX Peter Morville, Ben Shneiderman, & Don Norman (`docs/UX_PRINCIPLES.md`):**
  - Menambahkan sistem notifikasi **Toast/Snackbar global (`ToastContext`)** dengan dukungan aksi **Undo**, komponen **`ExamStepper` 5-tahap**, utilitas salin lintas platform (`utils/clipboard.ts`), dan `academicService.restoreQuestion()`.
  - Memperkuat komponen inti: `InputField` (signifier ikon valid/error, counter `maxLength`, atribut aksesibilitas), `GradientButton` (haptik ringan & press scale), dan `RoleSidebarLayout` (breadcrumb hierarkis `Role › Tenant`).
  - Memperbarui alur ujian & tugas siswa: `ExamStepper` pada `detail`/`prepare`/`verify-face`/`completed`, kotak penjelas constraint di `prepare.tsx`, progress bar terjawab + kontrol ukuran font `A-`/`A+` + Reset/Undo jawaban + shortcut Soal Kosong Berikutnya + shortcut keyboard Web (`A–D`/`1–4`, `←`/`→`, `R`) + timestamp autosave lokal di `room.tsx`, serta tombol Copy Receipt 1-klik di `tasks.tsx`.
  - Memperbarui panel Guru, Operator Sekolah, & Developer Operator: dialog konfirmasi pencegahan error (`ConfirmDialog`) sebelum hapus soal / suspend akun / suspend tenant, **Undo hapus soal**, pencarian cepat & filter role, serta tombol **Copy** 1-klik pada Token Soal dan Token Unlock Sesi.
- **Keamanan Layar Kunci Sesi Ujian (`room.tsx`):** Menambahkan `expo-blur` (`BlurView` intensity 95–100 dengan `experimentalBlurMethod="dimezisBlurView"` untuk Android) serta penyamaran konten soal (*skeleton masking*) di layer belakang saat pop-up **Sesi Ujian Terkunci** aktif agar soal tidak dapat diintip.
- **Navigasi Sidebar & Dashboard Kaya Informasi (`RoleSidebarLayout`):**
  - Sidebar responsif (permanen di layar lebar ≥ 900dp, slide-over drawer + quick-switch strip di ponsel) pada seluruh halaman **Guru/Pengawas**, **Operator Sekolah**, dan **Operator Developer**.
  - Menambahkan metrik KPI detail, ringkasan jadwal/paket ujian, cakupan kelas & mapel, status enrolment wajah, konfigurasi lengkap tenant, rincian operasional seluruh tenant, serta audit log & riwayat break-glass.
