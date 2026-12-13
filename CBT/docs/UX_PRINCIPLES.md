# Implementasi Konsep UI/UX EduCBT

Dokumen ini memetakan implementasi nyata tiga kerangka kerja UI/UX klasik — **Peter Morville (UX Honeycomb)**, **Ben Shneiderman (8 Golden Rules of Interface Design)**, dan **Don Norman (6 Principles of Interaction Design)** — ke komponen, layar, dan alur fungsional di EduCBT.

---

## 1. Peter Morville — UX Honeycomb (7 Facets)

| Facet | Penerapan Konkret di EduCBT | Lokasi Kode Utama |
|---|---|---|
| **1. Useful** | Menyelesaikan masalah inti ujian CBT offline: unduh paket terverifikasi SHA-256 tanpa kunci jawaban, validasi dua lapis (Face AI on-device + Token Soal per mapel), anti-cheating offline, autosave SQLite WAL, dan sinkronisasi idempotent dengan digital receipt. | `src/app/(student)/exam/[id]/room.tsx`, `src/services/examPackageService.ts`, `src/services/syncService.ts` |
| **2. Usable** | Alur ujian linear 5 tahap dengan indikator visual (`ExamStepper`), kontrol ukuran teks soal (`A-`/`A+`), navigasi `Sebelumnya`/`Berikutnya` konsisten, dan operasi 1-klik salin token/receipt (`copyOrShareText`). | `src/components/exam/ExamStepper.tsx`, `src/utils/clipboard.ts`, `src/app/(student)/exam/[id]/room.tsx` |
| **3. Desirable** | Sistem desain Light & Dark terpadu (`src/constants/theme.ts`), tipografi Inter, card elevasi bersih, `DashboardMetricGrid` simetris 2/3/4 kolom, animasi Toast/Snackbar halus, dan feedback haptik ringan pada tombol utama. | `src/constants/theme.ts`, `src/components/GradientButton.tsx`, `src/stores/ToastContext.tsx` |
| **4. Findable** | Breadcrumb hierarkis (`Role › Tenant`) + sidebar responsif & quick-switch strip di panel staf; pencarian cepat + filter tab di Tugas/Sync siswa, Bank Soal guru, Nilai guru, Anggota Sekolah (filter Siswa/Guru), dan Daftar Tenant developer. | `src/components/layout/RoleSidebarLayout.tsx`, `src/app/(student)/(tabs)/tasks.tsx`, `src/app/(teacher)/questions.tsx`, `src/app/(teacher)/results.tsx`, `src/app/(school-operator)/users.tsx`, `src/app/(developer-operator)/schools.tsx` |
| **5. Accessible** | Kontrol ukuran font soal (`16sp / 18sp / 20sp`), `TouchTarget.minHeight` ≥ 48dp, warna + ikon + label simbol (`✓`, `?`, `○`) di Navigator Soal (tidak mengandalkan warna semata), serta atribut `accessibilityRole`, `accessibilityLabel`, `accessibilityHint`, `accessibilityState`, dan `accessibilityLiveRegion="polite"`. | `src/app/(student)/exam/[id]/room.tsx`, `src/components/InputField.tsx`, `src/components/GradientButton.tsx`, `src/stores/ToastContext.tsx` |
| **6. Credible** | Transparansi keamanan & privasi: verifikasi checksum SHA-256 terlihat di Detail Ujian, timestamp simpan lokal (`Tersimpan HH:MM:SS`), layar kunci ujian otomatis diblur (`BlurView`) + skeleton masking, audit log terstruktur, serta kepatuhan kebijakan privasi (nol nilai numerik di UI/API siswa). | `src/app/(student)/exam/[id]/detail.tsx`, `src/app/(student)/exam/[id]/room.tsx`, `src/app/(student)/exam/[id]/completed.tsx`, `src/components/feedback/LoginAsBanner.tsx` |
| **7. Valuable** | Menyederhanakan operasional sekolah dari end-to-end: import/export CSV massal untuk soal, pengguna, nilai, dan log proctoring; Token Unlock eksklusif Operator Sekolah; serta fitur Login As beraudit untuk dukungan teknis cepat. | `src/utils/csvTransfer.ts`, `src/app/(school-operator)/unlock-tokens.tsx`, `src/app/(school-operator)/users.tsx`, `src/app/(teacher)/questions.tsx` |

---

## 2. Ben Shneiderman — 8 Golden Rules of Interface Design

| # | Golden Rule | Implementasi di EduCBT |
|---|---|---|
| **1** | **Strive for Consistency** | Seluruh layar memakai token warna/tipografi/radius tunggal (`theme.ts`), komponen standar (`Card`, `InputField`, `GradientButton`, `StatusBadge`, `StateView`, `ConfirmDialog`), dan navigasi `RoleSidebarLayout` yang seragam di semua peran staf/admin. |
| **2** | **Enable Frequent Users to Use Shortcuts (Universal Usability)** | Shortcut **"Soal Kosong Berikutnya"** di bar atas dan Navigator Soal; **keyboard shortcuts di Web** (`A–D` / `1–4` pilih opsi, `←` / `→` pindah soal, `R` tandai ragu); tombol **Sync All** 1-klik di Tab Tugas; tombol **Copy** 1-klik untuk Receipt, Token Soal, dan Token Unlock. |
| **3** | **Offer Informative Feedback** | Sistem Toast global (`useToast()`) dengan tone `info/success/warning/error`, timestamp autosave lokal (`Tersimpan HH:MM:SS`) setelah commit SQLite, progress bar unduh paket & progres terjawab, serta feedback haptik + visual pada aksi tombol. |
| **4** | **Design Dialogs to Yield Closure** | Alur ujian memakai `ExamStepper` 5 langkah (`Paket → Offline → Gate AI → Ujian → Sync`), diakhiri `ConfirmDialog` ringkasan sebelum submit dan layar `completed.tsx` (step 5) + Receipt Digital pasca-sinkronisasi. |
| **5** | **Prevent Errors** | Validasi input inline (`InputField` dengan signifier error/valid & counter `maxLength`), preview validasi CSV sebelum import, tombol `Lanjut` terkunci dengan penjelasan syarat yang belum terpenuhi di `prepare.tsx`, serta `ConfirmDialog` sebelum hapus soal, suspend/aktivasi akun, suspend/aktivasi tenant, selesai ujian, dan logout. |
| **6** | **Permit Easy Reversal of Actions** | **Undo perubahan / reset jawaban** di `room.tsx` lewat aksi `Undo` pada Toast; tombol **Reset** pilihan jawaban; serta **Undo hapus soal** di `questions.tsx` yang memanggil `academicService.restoreQuestion(schoolId, questionId)`. |
| **7** | **Keep Users in Control** | Peserta bebas berpindah antar nomor soal via Navigator Soal, menandai Ragu-Ragu, mengatur ukuran teks `A-`/`A+`, dan memilih kapan menyinkronkan antrean; Operator memiliki banner persisten `LoginAsBanner` untuk keluar dari sesi impersonasi kapan saja. |
| **8** | **Reduce Short-Term Memory Load** | Header ujian selalu menampilkan nomor soal, sisa waktu, status simpan, dan progress bar; `ExamStepper` menjaga konteks tahap ujian; `RoleSidebarLayout` menampilkan breadcrumb (`Role › Tenant`) dan badge jumlah item; form token soal menampilkan hint per mata pelajaran. |

---

## 3. Don Norman — 6 Principles of Interaction Design

| # | Prinsip Don Norman | Implementasi di EduCBT |
|---|---|---|
| **1** | **Visibility (Discoverability)** | Status jaringan, progres download SHA-256, status simpan SQLite, sisa waktu, progres terjawab, jumlah antrean belum dikirim, serta banner `LoginAsBanner` ditampilkan secara eksplisit pada posisi yang langsung terlihat. |
| **2** | **Feedback** | Setiap interaksi menghasilkan umpan balik segera: state press (`scale` + `opacity`) + haptik ringan pada `GradientButton`, checkmark langsung pada opsi jawaban terpilih, Toast konfirmasi/peringatan, serta loading spinner saat proses asinkron. |
| **3** | **Constraints** | *Physical/Logical constraints*: tombol **Lanjut ke Verifikasi Wajah** dinonaktifkan sampai paket valid, jadwal aktif, dan perangkat benar-benar offline (disertai kotak penjelasan constraint); tombol hardware Back diblokir selama ujian aktif; penerbitan Token Unlock dibatasi secara UI dan RLS/RPC khusus `school_operator`. |
| **4** | **Mapping** | Pemetaan spasial natural: tombol **Sebelumnya** selalu di kiri (`arrow-back`) dan **Berikutnya** di kanan (`arrow-forward`), opsi jawaban tersusun vertikal A→D dengan label huruf dan status terpilih, serta breadcrumb hierarkis `Role › Tenant → Halaman`. |
| **5** | **Consistency** | Pola warna semantik konsisten lintas seluruh modul: Biru (`primary`/`info`) untuk aksi utama, Hijau (`success`) untuk terverifikasi/terkirim, Kuning (`warning`) untuk ragu-ragu/antrean, Merah (`danger`) untuk pelanggaran/aksi destruktif. |
| **6** | **Affordances & Signifiers** | Field input memiliki label, border fokus, ikon validasi hijau (`checkmark-circle`) atau peringatan merah (`alert-circle`), serta counter karakter; kartu opsi soal menampilkan highlight border + ikon checkmark saat terpilih; kartu metrik yang bisa diklik menampilkan signifier `chevron-forward`; tombol Copy menampilkan ikon `copy-outline`. |

---

## 4. Verifikasi Fungsional

Seluruh perubahan diverifikasi melalui:
1. `npm run typecheck` (`tsc --noEmit`) — memastikan tidak ada error tipe TypeScript.
2. `npm test` (`node --test tests/unit/domain.test.ts`) — memastikan seluruh aturan domain (state machine, face verification, proctor token, CSV parser, no-answer-key-leak) tetap lulus.
3. `npx expo export --platform android` — memastikan bundle produksi Android terkompilasi tanpa error modul atau aset.
