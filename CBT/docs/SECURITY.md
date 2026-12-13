# Keamanan, Privasi & Batasan Anti-Kecurangan EduCBT

**Dokumen:** `SECURITY.md`  
**Acuan:** `EDUCBT-SRS-001` Bagian 7.3, 10, & 19

## 1. Secret Management
- Aplikasi mobile **hanya** menggunakan `EXPO_PUBLIC_SUPABASE_URL` dan `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`).
- `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` hanya tersimpan di environment Supabase Edge Functions dan **tidak pernah** masuk `.env` klien maupun bundle APK.
- File `.env` terdaftar pada `.gitignore`; repository hanya menyertakan `.env.example`.

## 2. Isolasi Multi-Tenant & Privasi Nilai
- Seluruh tabel di schema `public` mengaktifkan PostgreSQL RLS berbasis `auth.uid()` dan `school_memberships.school_id`.
- Kunci jawaban (`private.question_bank_answer_keys`, `private.exam_answer_keys`, `private.exam_package_answer_keys`) terisolasi di schema `private` tanpa akses Data API.
- `exam_results` hanya dapat diakses role `teacher` dan `school_operator` melalui policy `exam_results_select_staff_only`.
- Client melakukan pemeriksaan defensif `assertNoAnswerKeyLeak()` sebelum menyimpan paket soal ke SQLite.

## 3. Privasi Biometrik Wajah
- Foto mentah tidak pernah disimpan ke database atau dikirim ke server.
- Template embedding wajah disimpan terenkripsi menggunakan `expo-secure-store` (Android Keystore) dengan `allowBackup: false` dan `configureAndroidBackup: false`.
- Enrolment memerlukan persetujuan eksplisit peserta dan orang tua/wali yang tercatat di `private.biometric_consents`.
- Kamera depan langsung ditutup segera setelah proses enrolment atau verifikasi selesai (tidak aktif saat pengerjaan ujian).

## 4. Batasan BYOD yang Dinyatakan Secara Jujur (SRS Bagian 10.3)
1. Aplikasi Android standar **tidak dapat memaksa** Mode Pesawat aktif pada perangkat pribadi (BYOD). Aplikasi memeriksa status jaringan via NetInfo dan menahan mulai ujian sampai koneksi terputus.
2. Listener `AppState` mendeteksi aplikasi keluar dari foreground, namun bukan bukti mutlak terhadap seluruh skenario multi-window di setiap vendor Android; karena itu setiap lock dicatat untuk tinjauan Pengawas.
3. `expo-screen-capture` (`FLAG_SECURE`) memblokir tangkapan layar/rekaman OS Android standar, tetapi tidak mencegah kamera eksternal.
4. Perangkat BYOD bukan perangkat Kiosk MDM terkelola.
5. Verifikasi wajah tanpa model liveness tervalidasi pada dataset nyata tidak boleh diklaim tahan spoofing foto/video.

## 5. Prosedur Insiden & Break-Glass
- Operator Developer hanya dapat melihat metadata agregat lintas sekolah secara default.
- Permintaan akses dukungan rinci wajib dicatat melalui `log_break_glass_request()` dengan alasan, batas waktu (maks. 120 menit), dan audit log append-only di `private.audit_logs`.
