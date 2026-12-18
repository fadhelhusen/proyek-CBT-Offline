-- =============================================================================
-- CBT Exam Engine Migration (001_cbt_exam_engine.sql)
-- Jalankan di SQL Editor Supabase project Fadli (gwbjxqtcuyftxhqcqgcd).
-- Menambahkan fitur alur pengerjaan ujian offline-first, Token Soal (6 kapital + QR),
-- Token Sesi Kunci (6 angka SHA-256), Bank Soal + Kunci Privat, Sinkronisasi
-- Idempotent + Tanda Terima Digital, Log Proctoring, Rekap Nilai, & Ubah Password.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Schema private (tidak terekspos Data API) untuk kunci jawaban & token hash
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

-- 2. Perluas tabel `public.ujian` yang sudah ada
ALTER TABLE public.ujian
  ADD COLUMN IF NOT EXISTS durasi_menit integer NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS instruksi text NOT NULL DEFAULT 'Kerjakan ujian secara jujur dalam mode offline (Mode Pesawat).',
  ADD COLUMN IF NOT EXISTS access_token_hash text,
  ADD COLUMN IF NOT EXISTS access_token_hint text,
  ADD COLUMN IF NOT EXISTS starts_at timestamptz NOT NULL DEFAULT now() - interval '1 day',
  ADD COLUMN IF NOT EXISTS ends_at timestamptz NOT NULL DEFAULT now() + interval '30 days';

-- 3. Tabel Soal Ujian (public — TANPA kolom kunci jawaban!)
CREATE TABLE IF NOT EXISTS public.soal_ujian (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ujian_id uuid REFERENCES public.ujian(id) ON DELETE CASCADE,
  guru_id uuid,
  mapel text NOT NULL,
  kelas text NOT NULL DEFAULT '',
  nomor_soal integer NOT NULL DEFAULT 1,
  pertanyaan text NOT NULL,
  opsi_a text NOT NULL,
  opsi_b text NOT NULL,
  opsi_c text NOT NULL,
  opsi_d text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_soal_ujian_ujian_id ON public.soal_ujian (ujian_id, nomor_soal);
CREATE INDEX IF NOT EXISTS idx_soal_ujian_mapel ON public.soal_ujian (mapel);

-- 4. Kunci Jawaban Privat (di schema private — mustahil dibaca siswa via REST API)
CREATE TABLE IF NOT EXISTS private.kunci_soal_ujian (
  soal_id uuid PRIMARY KEY REFERENCES public.soal_ujian(id) ON DELETE CASCADE,
  kunci_jawaban text NOT NULL CHECK (kunci_jawaban IN ('A', 'B', 'C', 'D')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Token Sesi Kunci (6 angka -> hanya simpan SHA-256 hash, single-use, TTL)
CREATE TABLE IF NOT EXISTS private.token_sesi_kunci (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ujian_id uuid REFERENCES public.ujian(id) ON DELETE CASCADE,
  token_jti text NOT NULL UNIQUE,
  token_hash text NOT NULL,
  issued_by_auth_id uuid,
  note text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_token_sesi_kunci_ujian ON private.token_sesi_kunci (ujian_id, expires_at);

-- 6. Percobaan Ujian, Jawaban, Hasil Penilaian, dan Log Pelanggaran
CREATE TABLE IF NOT EXISTS public.percobaan_ujian (
  attempt_id uuid PRIMARY KEY,
  ujian_id uuid NOT NULL REFERENCES public.ujian(id) ON DELETE CASCADE,
  siswa_id uuid,
  idempotency_key text NOT NULL UNIQUE,
  started_at timestamptz,
  completed_at timestamptz NOT NULL DEFAULT now(),
  receipt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  receipt_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'accepted',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_percobaan_ujian_ujian_id ON public.percobaan_ujian (ujian_id);
CREATE INDEX IF NOT EXISTS idx_percobaan_ujian_siswa_id ON public.percobaan_ujian (siswa_id);

CREATE TABLE IF NOT EXISTS public.jawaban_ujian (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.percobaan_ujian(attempt_id) ON DELETE CASCADE,
  soal_id text NOT NULL,
  selected_option text CHECK (selected_option IS NULL OR selected_option IN ('A', 'B', 'C', 'D')),
  is_doubtful boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, soal_id)
);

CREATE INDEX IF NOT EXISTS idx_jawaban_ujian_attempt_id ON public.jawaban_ujian (attempt_id);

CREATE TABLE IF NOT EXISTS public.hasil_ujian (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.percobaan_ujian(attempt_id) ON DELETE CASCADE,
  ujian_id uuid NOT NULL REFERENCES public.ujian(id) ON DELETE CASCADE,
  siswa_id uuid,
  jumlah_benar integer NOT NULL DEFAULT 0,
  total_soal integer NOT NULL DEFAULT 0,
  nilai numeric(5, 2) NOT NULL DEFAULT 0,
  jumlah_pelanggaran integer NOT NULL DEFAULT 0,
  receipt_code text NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hasil_ujian_ujian_id ON public.hasil_ujian (ujian_id);

CREATE TABLE IF NOT EXISTS public.log_pelanggaran (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.percobaan_ujian(attempt_id) ON DELETE CASCADE,
  ujian_id uuid NOT NULL REFERENCES public.ujian(id) ON DELETE CASCADE,
  siswa_id uuid,
  event_type text NOT NULL,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_log_pelanggaran_ujian_id ON public.log_pelanggaran (ujian_id, occurred_at DESC);

-- 7. Aktifkan RLS di semua tabel public baru (default deny-all; akses terkontrol lewat RPC / policy staff)
ALTER TABLE public.soal_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.percobaan_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jawaban_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hasil_ujian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_pelanggaran ENABLE ROW LEVEL SECURITY;

-- Helper: cek apakah auth.uid() adalah guru atau admin di tabel public.users
CREATE OR REPLACE FUNCTION private.is_staff_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    JOIN auth.users au ON lower(u.email) = lower(au.email)
    WHERE au.id = (SELECT auth.uid())
      AND u.role IN ('admin', 'guru')
  );
$$;

-- Policy khusus staff (Guru & Admin) untuk baca/tulis tabel public baru
DROP POLICY IF EXISTS soal_ujian_staff_all ON public.soal_ujian;
CREATE POLICY soal_ujian_staff_all ON public.soal_ujian
  FOR ALL TO authenticated
  USING (private.is_staff_user())
  WITH CHECK (private.is_staff_user());

DROP POLICY IF EXISTS hasil_ujian_staff_select ON public.hasil_ujian;
CREATE POLICY hasil_ujian_staff_select ON public.hasil_ujian
  FOR SELECT TO authenticated
  USING (private.is_staff_user());

DROP POLICY IF EXISTS log_pelanggaran_staff_select ON public.log_pelanggaran;
CREATE POLICY log_pelanggaran_staff_select ON public.log_pelanggaran
  FOR SELECT TO authenticated
  USING (private.is_staff_user());

-- =============================================================================
-- 8. RPC OPERASIONAL
-- =============================================================================

-- 8.1 Unduh Paket Soal (BEBAS kunci jawaban!)
CREATE OR REPLACE FUNCTION public.download_paket_ujian(p_ujian_id uuid)
RETURNS TABLE (
  id uuid,
  nomor_soal integer,
  pertanyaan text,
  opsi_a text,
  opsi_b text,
  opsi_c text,
  opsi_d text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.id, s.nomor_soal, s.pertanyaan, s.opsi_a, s.opsi_b, s.opsi_c, s.opsi_d
  FROM public.soal_ujian s
  WHERE s.ujian_id = p_ujian_id
  ORDER BY s.nomor_soal ASC, s.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.download_paket_ujian(uuid) TO anon, authenticated;

-- 8.2 Atur Token Soal (6 kode kapital -> simpan SHA-256 hash + hint) — Khusus Guru/Admin
CREATE OR REPLACE FUNCTION public.set_token_soal_ujian(
  p_ujian_id uuid,
  p_token_hash text,
  p_token_hint text,
  p_durasi_menit integer DEFAULT NULL,
  p_instruksi text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Hanya Guru atau Admin yang dapat mengatur Token Soal.';
  END IF;

  UPDATE public.ujian
  SET
    access_token_hash = p_token_hash,
    access_token_hint = p_token_hint,
    durasi_menit = COALESCE(p_durasi_menit, durasi_menit),
    instruksi = COALESCE(p_instruksi, instruksi)
  WHERE id = p_ujian_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_token_soal_ujian(uuid, text, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_token_soal_ujian(uuid, text, text, integer, text) TO authenticated;

-- 8.3 Terbitkan Token Sesi Kunci (6 angka -> hanya simpan SHA-256 hash) — Khusus Guru/Admin
CREATE OR REPLACE FUNCTION public.issue_token_sesi_kunci(
  p_ujian_id uuid,
  p_token_jti text,
  p_token_hash text,
  p_expires_at timestamptz,
  p_note text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Hanya Guru atau Admin yang dapat menerbitkan Token Sesi Kunci.';
  END IF;

  INSERT INTO private.token_sesi_kunci (ujian_id, token_jti, token_hash, issued_by_auth_id, note, expires_at)
  VALUES (p_ujian_id, p_token_jti, lower(p_token_hash), (SELECT auth.uid()), COALESCE(p_note, ''), p_expires_at);
END;
$$;

REVOKE ALL ON FUNCTION public.issue_token_sesi_kunci(uuid, text, text, timestamptz, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.issue_token_sesi_kunci(uuid, text, text, timestamptz, text) TO authenticated;

-- 8.4 Ambil daftar hash SHA-256 Token Sesi Kunci aktif untuk cache offline siswa (tanpa plaintext)
CREATE OR REPLACE FUNCTION public.list_token_sesi_kunci_hashes(p_ujian_id uuid)
RETURNS TABLE (
  token_jti text,
  ujian_id text,
  token_hash text,
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    t.token_jti,
    COALESCE(t.ujian_id::text, '*') AS ujian_id,
    t.token_hash,
    t.expires_at
  FROM private.token_sesi_kunci t
  WHERE t.used_at IS NULL
    AND t.expires_at > now()
    AND (t.ujian_id IS NULL OR t.ujian_id = p_ujian_id);
$$;

GRANT EXECUTE ON FUNCTION public.list_token_sesi_kunci_hashes(uuid) TO anon, authenticated;

-- 8.5 CRUD Soal + Kunci Privat — Khusus Guru/Admin
CREATE OR REPLACE FUNCTION public.upsert_soal_ujian(
  p_id uuid,
  p_ujian_id uuid,
  p_mapel text,
  p_kelas text,
  p_nomor_soal integer,
  p_pertanyaan text,
  p_opsi_a text,
  p_opsi_b text,
  p_opsi_c text,
  p_opsi_d text,
  p_kunci_jawaban text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid := COALESCE(p_id, gen_random_uuid());
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Hanya Guru atau Admin yang dapat mengelola Bank Soal.';
  END IF;

  INSERT INTO public.soal_ujian (
    id, ujian_id, mapel, kelas, nomor_soal, pertanyaan, opsi_a, opsi_b, opsi_c, opsi_d
  ) VALUES (
    v_id, p_ujian_id, p_mapel, COALESCE(p_kelas, ''), p_nomor_soal,
    p_pertanyaan, p_opsi_a, p_opsi_b, p_opsi_c, p_opsi_d
  )
  ON CONFLICT (id) DO UPDATE SET
    ujian_id = EXCLUDED.ujian_id,
    mapel = EXCLUDED.mapel,
    kelas = EXCLUDED.kelas,
    nomor_soal = EXCLUDED.nomor_soal,
    pertanyaan = EXCLUDED.pertanyaan,
    opsi_a = EXCLUDED.opsi_a,
    opsi_b = EXCLUDED.opsi_b,
    opsi_c = EXCLUDED.opsi_c,
    opsi_d = EXCLUDED.opsi_d;

  INSERT INTO private.kunci_soal_ujian (soal_id, kunci_jawaban, updated_at)
  VALUES (v_id, upper(p_kunci_jawaban), now())
  ON CONFLICT (soal_id) DO UPDATE SET
    kunci_jawaban = EXCLUDED.kunci_jawaban,
    updated_at = now();

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_soal_ujian(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Hanya Guru atau Admin yang dapat menghapus soal.';
  END IF;
  DELETE FROM public.soal_ujian WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_soal_ujian(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_soal_ujian(uuid) TO authenticated;

-- 8.6 Submit Percobaan Ujian (Idempotent + Penilaian Server-Side Privat + Tanda Terima Digital Tanpa Nilai)
CREATE OR REPLACE FUNCTION public.submit_percobaan_ujian(
  p_attempt_id uuid,
  p_ujian_id uuid,
  p_siswa_id uuid,
  p_idempotency_key text,
  p_started_at timestamptz,
  p_completed_at timestamptz,
  p_answers jsonb DEFAULT '[]'::jsonb,
  p_violations jsonb DEFAULT '[]'::jsonb
)
RETURNS TABLE (
  receipt_id uuid,
  receipt_code text,
  accepted_at timestamptz,
  status text,
  idempotent_replay boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing public.percobaan_ujian%ROWTYPE;
  v_receipt_id uuid := gen_random_uuid();
  v_receipt_code text;
  v_total_soal integer := 0;
  v_benar integer := 0;
  v_nilai numeric(5, 2) := 0;
  v_viol_count integer := 0;
  v_item jsonb;
BEGIN
  SELECT * INTO v_existing
  FROM public.percobaan_ujian
  WHERE attempt_id = p_attempt_id OR idempotency_key = p_idempotency_key
  LIMIT 1;

  IF FOUND THEN
    RETURN QUERY SELECT
      v_existing.receipt_id,
      v_existing.receipt_code,
      v_existing.created_at,
      v_existing.status,
      true;
    RETURN;
  END IF;

  v_receipt_code := 'CBT-' || upper(substr(encode(extensions.digest(p_attempt_id::text || ':' || p_idempotency_key, 'sha256'), 'hex'), 1, 12));

  INSERT INTO public.percobaan_ujian (
    attempt_id, ujian_id, siswa_id, idempotency_key, started_at, completed_at, receipt_id, receipt_code, status
  ) VALUES (
    p_attempt_id, p_ujian_id, p_siswa_id, p_idempotency_key, p_started_at, COALESCE(p_completed_at, now()),
    v_receipt_id, v_receipt_code, 'accepted'
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_answers, '[]'::jsonb))
  LOOP
    INSERT INTO public.jawaban_ujian (attempt_id, soal_id, selected_option, is_doubtful, updated_at)
    VALUES (
      p_attempt_id,
      v_item->>'question_id',
      NULLIF(v_item->>'selected_option', ''),
      COALESCE((v_item->>'is_doubtful')::boolean, false),
      COALESCE((v_item->>'updated_at')::timestamptz, now())
    )
    ON CONFLICT (attempt_id, soal_id) DO NOTHING;
  END LOOP;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_violations, '[]'::jsonb))
  LOOP
    INSERT INTO public.log_pelanggaran (attempt_id, ujian_id, siswa_id, event_type, metadata_json, occurred_at)
    VALUES (
      p_attempt_id,
      p_ujian_id,
      p_siswa_id,
      COALESCE(v_item->>'event_type', 'VIOLATION'),
      COALESCE((v_item->>'metadata_json')::jsonb, '{}'::jsonb),
      COALESCE((v_item->>'occurred_at')::timestamptz, now())
    );
    v_viol_count := v_viol_count + 1;
  END LOOP;

  SELECT COUNT(*) INTO v_total_soal FROM public.soal_ujian WHERE ujian_id = p_ujian_id;
  IF v_total_soal = 0 THEN
    SELECT COUNT(*) INTO v_total_soal FROM public.jawaban_ujian WHERE attempt_id = p_attempt_id;
  END IF;

  SELECT COUNT(*) INTO v_benar
  FROM public.jawaban_ujian j
  JOIN private.kunci_soal_ujian k ON k.soal_id::text = j.soal_id
  WHERE j.attempt_id = p_attempt_id
    AND upper(COALESCE(j.selected_option, '')) = k.kunci_jawaban;

  IF v_total_soal > 0 THEN
    v_nilai := round((v_benar::numeric / v_total_soal::numeric) * 100, 2);
  END IF;

  INSERT INTO public.hasil_ujian (
    attempt_id, ujian_id, siswa_id, jumlah_benar, total_soal, nilai, jumlah_pelanggaran, receipt_code
  ) VALUES (
    p_attempt_id, p_ujian_id, p_siswa_id, v_benar, v_total_soal, v_nilai, v_viol_count, v_receipt_code
  );

  RETURN QUERY SELECT v_receipt_id, v_receipt_code, now(), 'accepted'::text, false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_percobaan_ujian(uuid, uuid, uuid, text, timestamptz, timestamptz, jsonb, jsonb) TO anon, authenticated;

-- 8.7 Daftar Hasil Nilai & Log Pelanggaran (Khusus Guru/Admin)
CREATE OR REPLACE FUNCTION public.list_hasil_ujian()
RETURNS TABLE (
  id uuid,
  attempt_id uuid,
  ujian_id uuid,
  ujian_judul text,
  mapel text,
  kelas text,
  siswa_id uuid,
  siswa_nama text,
  siswa_username text,
  jumlah_benar integer,
  total_soal integer,
  nilai numeric,
  jumlah_pelanggaran integer,
  receipt_code text,
  submitted_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Guru atau Admin.';
  END IF;

  RETURN QUERY
  SELECT
    h.id,
    h.attempt_id,
    h.ujian_id,
    u.judul,
    u.mapel,
    u.kelas,
    h.siswa_id,
    COALESCE(usr.nama, 'Siswa'),
    COALESCE(usr.username, '-'),
    h.jumlah_benar,
    h.total_soal,
    h.nilai,
    h.jumlah_pelanggaran,
    h.receipt_code,
    h.submitted_at
  FROM public.hasil_ujian h
  JOIN public.ujian u ON u.id = h.ujian_id
  LEFT JOIN public.users usr ON usr.id = h.siswa_id
  ORDER BY h.submitted_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_hasil_ujian() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_hasil_ujian() TO authenticated;

CREATE OR REPLACE FUNCTION public.list_log_pelanggaran()
RETURNS TABLE (
  id uuid,
  attempt_id uuid,
  ujian_id uuid,
  ujian_judul text,
  siswa_nama text,
  event_type text,
  reason text,
  occurred_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Guru atau Admin.';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.attempt_id,
    l.ujian_id,
    u.judul,
    COALESCE(usr.nama, 'Siswa'),
    l.event_type,
    COALESCE(l.metadata_json->>'reason', l.event_type),
    l.occurred_at
  FROM public.log_pelanggaran l
  JOIN public.ujian u ON u.id = l.ujian_id
  LEFT JOIN public.users usr ON usr.id = l.siswa_id
  ORDER BY l.occurred_at DESC
  LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.list_log_pelanggaran() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_log_pelanggaran() TO authenticated;

-- 8.8 Ubah Password Siswa (verifikasi password lama via login_user / crypt lalu update)
CREATE OR REPLACE FUNCTION public.change_student_password(
  p_username text,
  p_old_password text,
  p_new_password text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_current_hash text;
BEGIN
  IF length(COALESCE(p_new_password, '')) < 6 THEN
    RAISE EXCEPTION 'Password baru minimal 6 karakter.';
  END IF;

  SELECT u.id, u.password_hash
  INTO v_user_id, v_current_hash
  FROM public.users u
  WHERE u.username = trim(p_username)
    AND u.role = 'siswa'
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Akun siswa tidak ditemukan.';
  END IF;

  IF v_current_hash IS NULL OR (
    v_current_hash <> p_old_password
    AND v_current_hash <> extensions.crypt(p_old_password, v_current_hash)
  ) THEN
    RAISE EXCEPTION 'Password lama tidak sesuai.';
  END IF;

  UPDATE public.users
  SET password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf'))
  WHERE id = v_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.change_student_password(text, text, text) TO anon, authenticated;


-- =============================================================================
-- 9. PENDAFTARAN AKUN GOOGLE & PERSETUJUAN ADMIN
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.pendaftaran_google (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE,
  google_email text NOT NULL,
  nama text NOT NULL,
  username text NOT NULL,
  role text NOT NULL CHECK (role IN ('siswa', 'guru', 'admin')),
  kelas text,
  mapel text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_pendaftaran_google_status ON public.pendaftaran_google (status, created_at DESC);

ALTER TABLE public.pendaftaran_google ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pendaftaran_google_self_select ON public.pendaftaran_google;
CREATE POLICY pendaftaran_google_self_select ON public.pendaftaran_google
  FOR SELECT TO authenticated
  USING (auth_user_id = (SELECT auth.uid()) OR private.is_staff_user());

CREATE OR REPLACE FUNCTION public.get_my_google_registration()
RETURNS SETOF public.pendaftaran_google
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT * FROM public.pendaftaran_google
  WHERE auth_user_id = (SELECT auth.uid())
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_google_registration() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_google_registration() TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_google_registration(
  p_nama text,
  p_username text,
  p_role text,
  p_kelas text DEFAULT NULL,
  p_mapel text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.pendaftaran_google
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_email text;
  v_row public.pendaftaran_google;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi Google tidak ditemukan.';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_uid;

  INSERT INTO public.pendaftaran_google (
    auth_user_id, google_email, nama, username, role, kelas, mapel, notes, status, rejection_reason, reviewed_at
  ) VALUES (
    v_uid, lower(COALESCE(v_email, '')), trim(p_nama), trim(p_username), p_role,
    CASE WHEN p_role = 'siswa' THEN NULLIF(trim(COALESCE(p_kelas, '')), '') ELSE NULL END,
    CASE WHEN p_role = 'guru' THEN NULLIF(trim(COALESCE(p_mapel, '')), '') ELSE NULL END,
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    'pending', NULL, NULL
  )
  ON CONFLICT (auth_user_id) DO UPDATE SET
    google_email = EXCLUDED.google_email,
    nama = EXCLUDED.nama,
    username = EXCLUDED.username,
    role = EXCLUDED.role,
    kelas = EXCLUDED.kelas,
    mapel = EXCLUDED.mapel,
    notes = EXCLUDED.notes,
    status = 'pending',
    rejection_reason = NULL,
    reviewed_at = NULL
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_google_registration(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_google_registration(text, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_my_google_registration()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.pendaftaran_google
  WHERE auth_user_id = (SELECT auth.uid())
    AND status = 'pending';
$$;

REVOKE ALL ON FUNCTION public.cancel_my_google_registration() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cancel_my_google_registration() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_google_registrations()
RETURNS SETOF public.pendaftaran_google
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin.';
  END IF;
  RETURN QUERY
  SELECT * FROM public.pendaftaran_google
  ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_google_registrations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_google_registrations() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_review_google_registration(
  p_request_id uuid,
  p_approve boolean,
  p_rejection_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_req public.pendaftaran_google;
BEGIN
  IF NOT private.is_staff_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin.';
  END IF;

  SELECT * INTO v_req FROM public.pendaftaran_google WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pengajuan tidak ditemukan.';
  END IF;

  IF p_approve THEN
    INSERT INTO public.users (username, password_hash, nama, role, kelas, mapel, email)
    VALUES (
      v_req.username,
      extensions.crypt('siswa123', extensions.gen_salt('bf')),
      v_req.nama,
      v_req.role,
      v_req.kelas,
      v_req.mapel,
      v_req.google_email
    )
    ON CONFLICT (username) DO UPDATE SET
      email = EXCLUDED.email,
      nama = EXCLUDED.nama,
      role = EXCLUDED.role,
      kelas = EXCLUDED.kelas,
      mapel = EXCLUDED.mapel;

    UPDATE public.pendaftaran_google
    SET status = 'approved', rejection_reason = NULL, reviewed_at = now()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.pendaftaran_google
    SET status = 'rejected', rejection_reason = COALESCE(NULLIF(trim(p_rejection_reason), ''), 'Ditolak oleh Admin.'), reviewed_at = now()
    WHERE id = p_request_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_google_registration(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_review_google_registration(uuid, boolean, text) TO authenticated;
