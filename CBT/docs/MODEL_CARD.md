# Model Card — Verifikasi Wajah On-Device EduCBT

**Dokumen:** `MODEL_CARD.md`  
**Acuan:** `EDUCBT-SRS-001` Bagian 2.4, 4.5, 10.2, & 15.3

## 1. Status Aset Model Baseline (Pengungkapan Jujur)

| Komponen | Status pada Baseline v1.0 | Keterangan |
|---|---|---|
| `mobilefacenet.tflite` | **Belum disertakan dalam arsip awal (SRS 2.4)** | Arsitektur service (`src/services/faceAiService.ts`) dan metrik domain (`src/domain/rules/faceVerification.ts`) telah disiapkan untuk output vektor L2-normalized 192-D dan cosine similarity. Baseline saat ini memakai adapter deterministik lokal (`mobilefacenet-tflite-adapter`) agar alur enrolment/verifikasi offline, Keystore encryption, penutupan kamera otomatis, dan fallback pengawas dapat diuji penuh. |
| `liveness.tflite` | **Belum tervalidasi produksi (SRS 2.4 & 15.3)** | Script latihan materi kuliah yang menggunakan data sintetis **tidak** dipakai sebagai bukti anti-spoofing produksi. Fitur liveness baru dapat diklaim setelah pelatihan/validasi pada dataset serangan cetak & replay nyata yang sah. |

## 2. Spesifikasi Pipeline Target (MobileFaceNet TFLite)
- **Input:** Crop wajah teralign `112 × 112 × 3` RGB, normalisasi `[-1, 1]` (`(pixel - 127.5) / 128.0`).
- **Output:** Embedding `float32[192]`, dinormalisasi L2 (`l2Normalize()`).
- **Metrik Pembanding:** Cosine similarity (`cosineSimilarity(template, probe)`).
- **Penyimpanan:** Terenkripsi secara lokal melalui `expo-secure-store` (Android Keystore) tanpa cloud backup. Tidak ada foto mentah atau embedding yang dikirim ke server.

## 3. Kalibrasi Threshold & Metrik Evaluasi
Fungsi `findEqualErrorThreshold()` dan `evaluateAtThreshold()` pada `src/domain/rules/faceVerification.ts` menyediakan perhitungan empiris:
- **FAR (False Acceptance Rate):** Proporsi pasangan impostor yang keliru diterima.
- **FRR (False Rejection Rate):** Proporsi pasangan genuine yang keliru ditolak.
- **EER (Equal Error Rate):** Titik di mana `|FAR - FRR|` minimum.
- **Threshold Awal Terkalibrasi:** `0.65` (wajib dikalibrasi ulang menggunakan dataset uji nyata sekolah minimal 20 subjek lintas kondisi pencahayaan & perangkat Android sebelum deploy produksi).

## 4. Keterbatasan & Mitigasi Adil
- Pencahayaan gelap, silau balik, atau kamera depan beresolusi rendah dapat meningkatkan FRR.
- Kegagalan verifikasi wajah **bukan** bukti kecurangan; peserta mendapat maksimal 3 percobaan (`MAX_FACE_VERIFY_ATTEMPTS = 3`), kemudian dialihkan ke jalur **Verifikasi Manual oleh Pengawas** (`FR-FACE-010`) yang tercatat di log.
