# EduCBT Mobile Application (`CBT/`)

Aplikasi mobile Android **EduCBT** berbasis React Native + Expo SDK 58 + TypeScript sesuai spesifikasi baseline `EDUCBT-SRS-001`.

## Struktur Kode Modular

```text
CBT/
├── src/
│   ├── app/
│   │   ├── (auth)/               # Onboarding, Pilih Sekolah, Login
│   │   ├── (student)/            # 4 Tabs (Home, Ujian, Tugas, Profil), Enrolment Wajah, Ruang Ujian Offline
│   │   ├── (teacher)/            # Dashboard Guru, Bank Soal Privat, Kelola Ujian, Pengawasan, Hasil
│   │   ├── (school-operator)/    # Dashboard Sekolah, Akun & Impor CSV, Kelas/Mapel, Monitoring
│   │   └── (developer-operator)/ # Dashboard Pusat, Tenant Sekolah, Heartbeat & Break-Glass
│   ├── components/               # Reusable UI, Theme wrappers, BottomNav 4-menu, Feedback dialogs
│   ├── constants/theme.ts        # Design tokens tunggal Light & Dark
│   ├── domain/                   # State machine attempt, face math, proctor token rules, validators
│   ├── database/                 # Expo SQLite WAL + migrasi versi 1
│   ├── data/local/               # Repository SQLite lokal (bebas kunci jawaban)
│   ├── services/                 # Supabase client, Auth, ExamPackage, Sync, FaceAI, Proctoring, Academic
│   ├── stores/AuthContext.tsx    # State autentikasi, offline session resume, & role redirect
│   └── types/educbt.ts           # Kontrak tipe TypeScript domain
├── supabase/tests/               # Pengujian RLS multi-tenant & privasi nilai
├── tests/unit/                   # Unit test domain (node:test)
└── docs/                         # Dokumentasi wajib SRS
```

## Menjalankan Proyek

```bash
npm install
cp .env.example .env
npm run typecheck
npm test
npx expo start
```

> **Catatan Build Native (ADR-08):** Expo Go hanya untuk pratinjau UI dasar. Untuk pengujian kamera, screen capture protection (`FLAG_SECURE`), dan integrasi TFLite, bangun Android Development Build menggunakan `npx eas-cli@latest build -p android --profile development`.
