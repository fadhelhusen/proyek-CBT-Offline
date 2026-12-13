# Rencana & Bukti Pengujian EduCBT

**Dokumen:** `TEST_PLAN.md`  
**Tanggal Eksekusi Baseline:** 7 Desember 2026

## 1. Ringkasan Hasil Pengujian Otomatis

| Suite Pengujian | Perintah / Target | Hasil | Detail |
|---|---|---|---|
| Unit Test Domain | `npm test` (`tests/unit/domain.test.ts`) | **PASS (12/12)** | State machine attempt, cosine similarity & EER, offline proctor token hash, CSV import validator, answer-key leak guard, schedule window |
| TypeScript Strict Check | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 error)** | Seluruh screen 4 role, domain, SQLite, dan services lolos strict typecheck |
| Android Production Bundle | `npx expo export --platform android` | **PASS** | 1663 modul ter-bundle menjadi Hermes bytecode `.hbc` (4,6 MB) |
| Database RLS & Multi-Tenant | `supabase/tests/rls_verification.sql` pada `educbt-dev` | **PASS** | Siswa SMAN01 tidak bisa baca SMKN02 & `exam_results`; Guru terisolasi per tenant; Developer hanya agregat |
| Supabase Security Advisor | MCP `get_advisors(security)` | **PASS** | Tidak ada tabel `public` tanpa RLS; RPC terautentikasi dicabut dari `anon` |

## 2. Pemetaan Kriteria Penerimaan (AC-01 – AC-15)

| ID | Kriteria | Status Implementasi & Verifikasi |
|---|---|---|
| AC-01 | Siswa login menggunakan akun resmi sekolah | Terhubung ke Edge Function `login-identifier` + `SMAN01` / `0051234567` |
| AC-02 | Siswa hanya melihat ujian yang ditugaskan | Diverifikasi melalui RLS `exams_select_assigned` |
| AC-03 | Paket ujian dapat diunduh & lolos validasi | `examPackageService` memverifikasi SHA-256 & jumlah soal sebelum simpan SQLite |
| AC-04 | Tidak ada kunci jawaban di perangkat siswa | Skema `local_questions` bebas kolom kunci + unit test `assertNoAnswerKeyLeak` |
| AC-05 | Ujian dapat dimulai saat offline | `prepare.tsx` menahan saat online dan membuka `verify-face` -> `room` saat offline |
| AC-06 | Jawaban pulih setelah aplikasi dimulai ulang | Autosave transaksi SQLite + pemulihan checkpoint timer & nomor soal terakhir |
| AC-07 | Pelanggaran mengunci sesi & tercatat | Listener NetInfo & `AppState` mengunci `SUSPENDED`, buka dengan token hash pengawas |
| AC-08 | Kamera berhenti setelah verifikasi | Lifecycle unmount & state `cameraOpen = false` sebelum navigasi ke ruang ujian |
| AC-09 | Attempt selesai dapat disinkronkan | Tab Tugas memanggil `submit-exam-attempt` dan menyimpan `receipt_code` |
| AC-10 | Retry tidak membuat hasil ganda | Idempotent via `(attemptId, idempotencyKey)` dan `submission_receipts` |
| AC-11 | Siswa tidak bisa membaca nilai/kunci | UI siswa tanpa tab Nilai; RLS `exam_results_select_staff_only` mengembalikan 0 baris |
| AC-12 | Guru & Operator Sekolah mengelola data sesuai role | CRUD Bank Soal, Ujian, Paket, Token, Akun, CSV, Kelas, Mapel aktif terhubung DB |
| AC-13 | Operator Developer pantau lintas sekolah tanpa data rinci default | `get_platform_overview()` hanya agregat + mekanisme `log_break_glass_request()` |
| AC-14 | APK dapat diinstal di Android acuan | Konfigurasi `app.json` + `eas.json` (`development`, `preview`, `production`) siap EAS Build |
| AC-15 | Dokumentasi & repository siap dijalankan | `README.md`, `docs/*`, `.env.example`, dan seed non-produksi tersedia |

## 3. Pengujian Perangkat Fisik yang Wajib Dilakukan Saat UAT
- Uji instalasi APK hasil `eas build -p android --profile preview` pada minimal 2 perangkat Android fisik (RAM 4GB+, Android 11–14).
- Uji nyata Mode Pesawat, `FLAG_SECURE` screenshot block, force-close & buka ulang aplikasi di tengah ujian, kamera depan dalam pencahayaan ruang kelas, dan sinkronisasi saat koneksi kembali aktif.
