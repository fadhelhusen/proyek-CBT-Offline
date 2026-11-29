# LAPORAN PERTEMUAN 10

# 1. Ringkasan

Pertemuan 10 membahas implementasi autentikasi menggunakan Supabase Auth pada aplikasi CBT Offline, khususnya integrasi login menggunakan akun Google (Google OAuth).

Implementasi ini bertujuan untuk memungkinkan pengguna melakukan autentikasi melalui akun Google sehingga proses masuk ke aplikasi dapat dilakukan melalui penyedia identitas eksternal.

Proses autentikasi melibatkan aplikasi CBT Offline, Google sebagai penyedia autentikasi, dan Supabase Auth sebagai pengelola sesi pengguna.


## 2 Konfigurasi Supabase Auth

Konfigurasi autentikasi dilakukan melalui project Supabase dengan mengaktifkan penyedia autentikasi Google pada bagian Authentication.

Konfigurasi ini digunakan agar aplikasi CBT Offline dapat melakukan proses login menggunakan akun Google.

**Bukti:**

![alt text](image-6.png)
![alt text](image-7.png)



## 3. Implementasi di Aplikasi

### 3.1 Gambaran Umum

Aplikasi membedakan dua cara masuk sesuai peran pengguna. Siswa masuk
dengan NISN dan password, sedangkan guru dan admin hanya bisa masuk
lewat akun Google.

## 3.2 Login siswa dengan nis dan password 
Siswa mengisi NISN (disimpan di kolom username) dan password. Aplikasi
mengirimnya ke fungsi login_user di Supabase, yang memeriksa data di
tabel users.

| Komponen | Peran |
|---|---|
| Tabel users | Menyimpan NISN, password, nama, kelas, dan role siswa |
| Kolom username | Berisi NISN |
| Kolom password_hash | Pembanding password yang diketik siswa |
| Fungsi login_user(p_username, p_password) | Mencocokkan data dan mengembalikan profil |

Alurnya:

1. Siswa mengisi NISN dan password di halaman login.
2. Aplikasi memanggil login_user.
3. Jika cocok, fungsi mengembalikan profil (id, nama, role, kelas).
4. Aplikasi hanya menerima hasil dengan role siswa. Bila akun
   bukan siswa, login ditolak.

Siswa tidak memakai Supabase Auth, jadi tidak ada sesi Supabase untuk
mereka. Data login hanya disimpan di dalam aplikasi selama dipakai.

![alt text](Recording-2026-11-29-154215.gif)


## 3.3 Login Guru dan Admin dengan Google (OAuth) 

Guru dan admin masuk lewat akun Google melalui Supabase Authentication
(alur PKCE). Setelah Google mengembalikan sesi, aplikasi mencocokkan
email akun itu dengan data di tabel users.

| Komponen | Peran |
|---|---|
| auth.users | Tabel bawaan Supabase Auth, berisi akun Google yang berhasil masuk |
| Tabel users, kolom email | Email guru/admin yang didaftarkan admin |
| Tabel users, kolom auth_user_id | Terhubung ke auth.users, diisi saat login pertama |
| Fungsi get_oauth_profile() | Mencocokkan email, mengisi auth_user_id, mengembalikan profil |
| Fungsi cek_admin_google() | Memeriksa apakah pengguna yang sedang masuk adalah admin |

Alurnya:

1. Guru/admin menekan **Masuk dengan Google** dan memilih akun.
2. Supabase membuat sesi di auth.users.
3. Aplikasi memanggil get_oauth_profile().
4. Fungsi mencari baris di users yang emailnya sama, lalu mengisi
   auth_user_id.
5. Hanya role guru dan admin yang diterima. Akun Google yang
   emailnya belum terdaftar ditolak.

Karena itu admin harus mendaftarkan email Google guru lebih dulu lewat
menu Kelola Akun. Tanpa itu, akun Google yang valid pun tidak bisa masuk.

Fungsi admin_* (tambah, ubah, hapus akun dan ujian) memanggil
cek_admin_google() yang membaca auth.uid() dari sesi Google, sehingga
tidak perlu mengirim username dan password admin.

![alt text](Recording-2026-11-29-160031.gif)


### 3.4 Tabel users yang Dipakai Kedua Login

Login siswa dan login guru/admin sama-sama membaca tabel users.
Perbedaannya ada di kolom yang dipakai.

| Kolom | Dipakai oleh |
|---|---|
| username | Siswa (berisi NISN) |
| password_hash | Siswa |
| email | Guru dan admin |
| auth_user_id | Guru dan admin (diisi saat login Google pertama) |
| role | Semua, menentukan halaman setelah login |

![alt text](image-8.png)