# EduCBT — Sistem Ujian Berbasis Komputer Offline

**EduCBT** adalah aplikasi ujian berbasis komputer (CBT) untuk perangkat Android yang dirancang agar peserta dapat mengunduh paket soal secara online, memverifikasi identitas wajah secara lokal (on-device), mengerjakan ujian dalam kondisi offline penuh dengan penyimpanan transaksi SQLite, serta menyinkronkan jawaban secara idempotent ke server Supabase setelah koneksi internet kembali tersedia.

## Arsitektur & Stack Utama

- **Mobile App:** React Native + Expo SDK 58 + TypeScript + Expo Router (`CBT/`)
- **Backend & Auth:** Supabase Auth + PostgreSQL 17 Multi-Tenant (`educbt-dev`)
- **Keamanan Data:** Row Level Security (RLS) berbasis `school_id`, schema `private` untuk kunci jawaban, `expo-secure-store` (Android Keystore) untuk sesi & template biometrik
- **Offline Storage:** Expo SQLite (WAL mode + migrasi terversi)
- **Proctoring & Proteksi:** `@react-native-community/netinfo`, `AppState`, `expo-screen-capture` (`FLAG_SECURE`), token pembukaan pengawas berbasis hash SHA-256
- **Build:** Expo Development Build (`expo-dev-client`) & EAS Build (`CBT/eas.json`)

## Empat Role dalam Satu Aplikasi

1. **Siswa:** Home, Ujian (unduh paket SHA-256, persiapan offline, verifikasi wajah on-device, ruang ujian), Tugas (antrean sinkronisasi & tanda terima digital), Profil. **Tanpa tab Nilai dan tanpa nilai numerik.**
2. **Guru / Pengawas:** CRUD bank soal pilihan ganda A–D + kunci jawaban privat, kelola jadwal & terbitkan paket ujian, terbitkan token pembukaan sekali pakai, pantau log pelanggaran, lihat & ekspor hasil penilaian server-side.
3. **Operator Sekolah:** Kelola profil sekolah, provisioning akun siswa/guru melalui Edge Function server, impor massal CSV tervalidasi, CRUD kelas & mata pelajaran, monitoring ujian sekolah & audit log.
4. **Operator Developer:** Registrasi & status tenant lintas sekolah, pantauan kesehatan layanan & heartbeat sinkronisasi (agregat tanpa isi jawaban siswa), serta pencatatan akses dukungan *break-glass* teraudit.

## Prasyarat & Instalasi

```bash
cd CBT
npm install
cp .env.example .env
# Isi EXPO_PUBLIC_SUPABASE_URL dan EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (JANGAN taruh service_role key)
```

### Perintah Pengembangan & Pengujian

```bash
npm run typecheck          # Validasi TypeScript (tsc --noEmit)
npm test                   # Jalankan unit test domain (state machine, face math, proctor token, CSV/leak guard)
npx expo start             # Jalankan dev server Expo
npx eas-cli@latest build -p android --profile development  # Development Build Android (kamera/native)
npx eas-cli@latest build -p android --profile preview      # APK UAT/Preview Android
```

## Akun Uji Non-Produksi (`educbt-dev`)

| Role | Kode Sekolah | Identifier / Email | Password |
|---|---|---|---|
| Siswa (SMAN 1) | `SMAN01` | `0051234567` | `Siswa123!` |
| Siswa (SMKN 2 — uji isolasi RLS) | `SMKN02` | `0069876543` | `Siswa123!` |
| Guru / Pengawas | `SMAN01` | `GURU001` | `Guru123!` |
| Operator Sekolah | `SMAN01` | `OPS001` | `Operator123!` |
| Operator Developer (Mode Developer) | — | `dev@educbt.id` | `DevAdmin123!` |

**Token Soal Demo (berbeda per mapel, wajib dimasukkan setelah verifikasi wajah):**
- UAS Matematika Wajib: `MTK-2026`
- UAS Bahasa Indonesia: `BIN-2026`

**Token Unlock Sesi Terkunci (Eksklusif Operator Sekolah, SHA-256 single-use):** `OPS-UNLOCK-2026`, `EDU-UNLOCK-01`, `EDU-UNLOCK-02`

## Dokumentasi Lengkap

Seluruh dokumentasi teknis baseline UAS tersedia pada folder [`CBT/docs/`](./CBT/docs/):
- [`ARCHITECTURE.md`](./CBT/docs/ARCHITECTURE.md)
- [`DATABASE.md`](./CBT/docs/DATABASE.md)
- [`API_CONTRACT.md`](./CBT/docs/API_CONTRACT.md)
- [`SECURITY.md`](./CBT/docs/SECURITY.md)
- [`TEST_PLAN.md`](./CBT/docs/TEST_PLAN.md)
- [`USER_GUIDE.md`](./CBT/docs/USER_GUIDE.md)
- [`MODEL_CARD.md`](./CBT/docs/MODEL_CARD.md)
- [`CHANGELOG.md`](./CBT/docs/CHANGELOG.md)
