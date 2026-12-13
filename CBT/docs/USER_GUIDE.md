# Panduan Pengguna EduCBT (User Guide)

**Dokumen:** `USER_GUIDE.md`  
**Versi:** 1.0

## 1. Panduan Siswa

### A. Login & Enrolment Wajah (Saat Online)
1. Buka aplikasi **EduCBT**, baca panduan onboarding singkat, lalu pilih sekolah Anda (atau ketik kode sekolah, mis. `SMAN01`).
2. Masukkan **NISN** dan **Kata Sandi** yang diberikan oleh Operator Sekolah, lalu tekan **Masuk**.
3. Buka tab **Profil** -> tekan **Daftar Wajah Sekarang**.
4. Baca informasi privasi biometrik, centang persetujuan peserta & orang tua/wali, lalu arahkan wajah ke kamera depan. Foto mentah tidak dikirim ke server.

### B. Mengunduh Paket Ujian (Saat Online)
1. Buka tab **Ujian**, pilih ujian yang ditugaskan.
2. Tekan **Unduh Paket Ujian** dan tunggu hingga status berubah menjadi **Siap & Terverifikasi**.

### C. Melaksanakan Ujian (Mode Offline Penuh)
1. Tekan **Lanjut ke Persiapan Offline**.
2. Matikan Wi-Fi & Data Seluler, lalu aktifkan **Mode Pesawat** pada Pengaturan Android Anda.
3. Setelah status menjadi **Offline Aman**, tekan **Lanjut ke Verifikasi Wajah**.
4. Posisikan wajah di tengah bingkai kamera lalu tekan **Verifikasi Wajah & Mulai Ujian**. Jika kamera bermasalah atau gelap, gunakan tombol **Verifikasi Manual Pengawas** dan minta pengawas memasukkan token satu kali pakai.
5. Kerjakan soal dengan tenang. Setiap jawaban otomatis tersimpan di SQLite lokal. Gunakan tombol **Ragu-Ragu** dan **Navigator Soal (ikon Grid)** untuk meninjau soal.
6. **Penting:** Jangan keluar dari aplikasi atau menyalakan internet selama ujian. Jika sesi terkunci, panggil Pengawas untuk memasukkan token pembukaan. Jawaban Anda tetap aman.

### D. Mengirim Hasil Ujian (Setelah Selesai)
1. Setelah menekan **Selesai Ujian**, matikan Mode Pesawat dan hubungkan kembali internet.
2. Buka tab **Tugas** -> tekan **Kirim Hasil Sekarang**.
3. Simpan **Kode Tanda Terima Digital** (`EDU-...`) sebagai bukti sah pengiriman. Nilai hanya dapat dilihat oleh Guru dan Operator Sekolah.

---

## 2. Panduan Guru / Pengawas
1. Login dengan Kode Sekolah + Username Guru (`GURU001`).
2. **Bank Soal & Kunci Privat:** Buat bank soal lalu tambahkan soal A–D beserta kunci jawabannya (disimpan aman di schema privat server).
3. **Kelola Ujian:** Buat draft ujian, pilih mata pelajaran, kelas, dan bank soal, lalu tekan **Terbitkan Paket Ujian** agar paket SHA-256 tersedia untuk diunduh siswa.
4. **Pengawasan & Token:** Sebelum sesi offline dimulai, terbitkan token satu kali pakai dan catat kode yang muncul. Pantau log pelanggaran pasca-sinkronisasi.
5. **Hasil Penilaian:** Lihat skor otomatis dari server dan gunakan tombol **Ekspor Rekap Nilai (CSV)** untuk membagikan laporan.

---

## 3. Panduan Operator Sekolah
1. Login dengan Kode Sekolah + Username Operator (`OPS001`).
2. **Manajemen Akun & Impor CSV:** Tambahkan akun siswa/guru satu per satu atau tempel data CSV (`full_name,role,login_identifier,nisn,temporary_password`), tekan **Validasi & Preview**, lalu jalankan impor.
3. **Kelas & Mata Pelajaran:** Tambahkan rombel dan mata pelajaran aktif.
4. **Dashboard & Audit Log:** Perbarui profil sekolah dan pantau log aktivitas administratif.

---

## 4. Panduan Operator Developer
1. Pada layar **Pilih Sekolah**, tekan **Masuk sebagai Operator Developer (Pusat)** dan login memakai akun platform (`dev@educbt.id`).
2. **Tenant Sekolah:** Daftarkan sekolah baru atau aktifkan/tangguhkan tenant.
3. **Heartbeat & Break-Glass:** Pantau sinkronisasi terakhir per sekolah dan catat setiap permintaan akses dukungan khusus pada log *break-glass*.
