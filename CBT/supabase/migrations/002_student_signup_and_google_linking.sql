-- =============================================================================
-- Migration 002: Pendaftaran Khusus Siswa, Akses Penuh Admin (Google & Sandi),
--                Aktivasi Akun Guru/Admin, dan Tautkan Akun Google
-- Target: Supabase Project Kelompok 1 (gwbjxqtcuyftxhqcqgcd)
-- =============================================================================
-- Cara pakai:
--   1. Buka Supabase Dashboard -> Project Kelompok 1 -> SQL Editor.
--   2. Tempel seluruh isi file ini lalu klik Run.
--   3. Akun admin default yang tersimpan: username `abay` / password `abay123`.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Kolom status aktif, password_hash, & keunikan email Google pada `public.users`
-- -----------------------------------------------------------------------------
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS password_hash text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

-- Jika skema lama memakai kolom `password`, salin ke `password_hash` bila masih kosong
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password'
  ) THEN
    EXECUTE 'UPDATE public.users SET password_hash = password WHERE password_hash IS NULL AND password IS NOT NULL';
    EXECUTE 'ALTER TABLE public.users ALTER COLUMN password DROP NOT NULL';
  END IF;
END $$;

UPDATE public.users
SET email = NULL
WHERE email IS NOT NULL AND trim(email) = '';

UPDATE public.users
SET email = lower(trim(email))
WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_unique_lower_email
  ON public.users (lower(email))
  WHERE email IS NOT NULL AND trim(email) <> '';

CREATE INDEX IF NOT EXISTS idx_users_role_active
  ON public.users (role, is_active);

-- -----------------------------------------------------------------------------
-- 2. Sesi Admin Server-Side (untuk Admin yang login lewat username & kata sandi)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.admin_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_sessions_user
  ON private.admin_sessions (user_id, expires_at);

-- Ambil token sesi Admin dari header request (x-admin-session atau x-client-info)
CREATE OR REPLACE FUNCTION private.current_admin_session_token()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_headers jsonb;
  v_direct text;
  v_client_info text;
  v_match text[];
BEGIN
  BEGIN
    v_headers := NULLIF(current_setting('request.headers', true), '')::jsonb;
  EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
  END;

  IF v_headers IS NULL THEN
    RETURN NULL;
  END IF;

  v_direct := NULLIF(trim(COALESCE(v_headers ->> 'x-admin-session', '')), '');
  IF v_direct IS NOT NULL AND length(v_direct) >= 32 THEN
    RETURN v_direct;
  END IF;

  v_client_info := COALESCE(v_headers ->> 'x-client-info', '');
  v_match := regexp_match(v_client_info, 'admin=([0-9a-fA-F]{64})');
  IF v_match IS NOT NULL AND array_length(v_match, 1) >= 1 THEN
    RETURN lower(v_match[1]);
  END IF;

  RETURN NULL;
END;
$$;

-- ID Admin aktif saat ini (mendukung Google OAuth MAUPUN sesi token login_user Admin)
CREATE OR REPLACE FUNCTION private.current_admin_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_admin_id uuid;
  v_token text;
  v_hash text;
BEGIN
  -- 1) Cek lewat Google OAuth (auth.uid())
  IF v_uid IS NOT NULL THEN
    SELECT u.id INTO v_admin_id
    FROM public.users u
    JOIN auth.users au ON lower(u.email) = lower(au.email)
    WHERE au.id = v_uid
      AND u.role = 'admin'
      AND u.is_active = true
    LIMIT 1;

    IF v_admin_id IS NOT NULL THEN
      RETURN v_admin_id;
    END IF;
  END IF;

  -- 2) Cek lewat sesi token Admin (diterbitkan oleh login_user)
  v_token := private.current_admin_session_token();
  IF v_token IS NOT NULL THEN
    v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
    SELECT u.id INTO v_admin_id
    FROM private.admin_sessions s
    JOIN public.users u ON u.id = s.user_id
    WHERE s.token_hash = v_hash
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
      AND u.role = 'admin'
      AND u.is_active = true
    LIMIT 1;

    IF v_admin_id IS NOT NULL THEN
      RETURN v_admin_id;
    END IF;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION private.is_admin_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.current_admin_user_id() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION private.current_staff_user()
RETURNS TABLE (
  id uuid,
  role text,
  mapel text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_token text;
  v_hash text;
BEGIN
  -- 1) Cek lewat Google OAuth (auth.uid())
  IF v_uid IS NOT NULL THEN
    RETURN QUERY
    SELECT u.id, u.role, u.mapel
    FROM public.users u
    JOIN auth.users au ON lower(au.email) = lower(u.email)
    WHERE au.id = v_uid
      AND u.role IN ('admin', 'guru')
      AND u.is_active = true
    LIMIT 1;
    IF FOUND THEN
      RETURN;
    END IF;
  END IF;

  -- 2) Cek lewat token sesi staff (diterbitkan login_user untuk Admin maupun Guru)
  v_token := private.current_admin_session_token();
  IF v_token IS NOT NULL THEN
    v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
    RETURN QUERY
    SELECT u.id, u.role, u.mapel
    FROM private.admin_sessions s
    JOIN public.users u ON u.id = s.user_id
    WHERE s.token_hash = v_hash
      AND s.revoked_at IS NULL
      AND s.expires_at > now()
      AND u.role IN ('admin', 'guru')
      AND u.is_active = true
    LIMIT 1;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.is_staff_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM private.current_staff_user());
$$;

CREATE OR REPLACE FUNCTION private.guru_owns_mapel(
  p_guru_mapel text,
  p_target_mapel text
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_target text := lower(trim(COALESCE(p_target_mapel, '')));
  v_full text := lower(trim(COALESCE(p_guru_mapel, '')));
  v_item text;
BEGIN
  IF v_target = '' OR v_full = '' OR v_full = '-' THEN
    RETURN false;
  END IF;

  IF v_full = v_target THEN
    RETURN true;
  END IF;

  FOREACH v_item IN ARRAY string_to_array(v_full, ',') LOOP
    IF trim(v_item) = v_target THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. RPC Login, Restore Sesi Admin, Logout Sesi Admin, & OAuth Profile
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.login_user(text, text);
CREATE OR REPLACE FUNCTION public.login_user(
  p_username text,
  p_password text
)
RETURNS TABLE (
  id uuid,
  username text,
  nama text,
  role text,
  kelas text,
  mapel text,
  email text,
  is_active boolean,
  admin_session_token text
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user record;
  v_token text := NULL;
  v_token_hash text;
BEGIN
  SELECT u.id, u.username, u.nama, u.role, u.kelas, u.mapel, u.email, u.is_active, u.password_hash
  INTO v_user
  FROM public.users u
  WHERE lower(u.username) = lower(trim(COALESCE(p_username, '')))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF NOT COALESCE(v_user.is_active, true) THEN
    RETURN;
  END IF;

  -- Login username + kata sandi berlaku untuk siswa, guru, dan admin
  IF v_user.role NOT IN ('siswa', 'guru', 'admin') THEN
    RETURN;
  END IF;

  IF v_user.password_hash IS NULL OR (
    v_user.password_hash <> p_password
    AND v_user.password_hash <> extensions.crypt(p_password, v_user.password_hash)
  ) THEN
    RETURN;
  END IF;

  -- Untuk Admin & Guru, terbitkan token sesi aman (berlaku 7 hari) agar dapat mengakses RPC sesuai perannya
  IF v_user.role IN ('admin', 'guru') THEN
    v_token := encode(extensions.gen_random_bytes(32), 'hex');
    v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
    INSERT INTO private.admin_sessions (token_hash, user_id, expires_at)
    VALUES (v_token_hash, v_user.id, now() + interval '7 days');
  END IF;

  RETURN QUERY SELECT
    v_user.id,
    v_user.username,
    v_user.nama,
    v_user.role,
    v_user.kelas,
    v_user.mapel,
    v_user.email,
    v_user.is_active,
    v_token;
END;
$$;

GRANT EXECUTE ON FUNCTION public.login_user(text, text) TO anon, authenticated;

-- Pulihkan sesi Admin/Guru dari token tersimpan saat aplikasi dibuka ulang
CREATE OR REPLACE FUNCTION public.restore_admin_session()
RETURNS TABLE (
  id uuid,
  username text,
  nama text,
  role text,
  kelas text,
  mapel text,
  email text,
  is_active boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.nama, u.role, u.kelas, u.mapel, u.email, u.is_active
  FROM public.users u
  WHERE u.id = v_staff.id
    AND u.is_active = true
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.restore_admin_session() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.logout_admin_session()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token text := private.current_admin_session_token();
BEGIN
  IF v_token IS NOT NULL THEN
    UPDATE private.admin_sessions
    SET revoked_at = now()
    WHERE token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex')
      AND revoked_at IS NULL;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.logout_admin_session() TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_oauth_profile();
CREATE OR REPLACE FUNCTION public.get_oauth_profile()
RETURNS TABLE (
  id uuid,
  username text,
  nama text,
  role text,
  kelas text,
  mapel text,
  email text,
  is_active boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_email text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT lower(trim(au.email)) INTO v_email
  FROM auth.users au
  WHERE au.id = v_uid;

  IF v_email IS NULL OR v_email = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.username,
    u.nama,
    u.role,
    u.kelas,
    u.mapel,
    u.email,
    u.is_active
  FROM public.users u
  WHERE lower(u.email) = v_email
    AND u.is_active = true
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.get_oauth_profile() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_oauth_profile() TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. Pendaftaran Mandiri KHUSUS SISWA (`public.pendaftaran_google`)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pendaftaran_google (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE,
  google_email text NOT NULL,
  nama text NOT NULL,
  username text NOT NULL,
  role text NOT NULL DEFAULT 'siswa',
  kelas text,
  mapel text,
  notes text,
  password_hash text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

ALTER TABLE public.pendaftaran_google
  ADD COLUMN IF NOT EXISTS password_hash text;

DELETE FROM public.pendaftaran_google
WHERE role <> 'siswa' AND status = 'pending';

ALTER TABLE public.pendaftaran_google
  DROP CONSTRAINT IF EXISTS pendaftaran_google_role_check;

ALTER TABLE public.pendaftaran_google
  ADD CONSTRAINT pendaftaran_google_role_check CHECK (role = 'siswa');

CREATE INDEX IF NOT EXISTS idx_pendaftaran_google_status
  ON public.pendaftaran_google (status, created_at DESC);

ALTER TABLE public.pendaftaran_google ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pendaftaran_google_self_select ON public.pendaftaran_google;
CREATE POLICY pendaftaran_google_self_select ON public.pendaftaran_google
  FOR SELECT TO authenticated
  USING (auth_user_id = (SELECT auth.uid()) OR private.is_admin_user());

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

DROP FUNCTION IF EXISTS public.submit_google_registration(text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.submit_google_registration(text, text, text, text, text, text, text);
CREATE OR REPLACE FUNCTION public.submit_google_registration(
  p_nama text,
  p_username text,
  p_role text DEFAULT 'siswa',
  p_kelas text DEFAULT NULL,
  p_mapel text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_password text DEFAULT NULL
)
RETURNS public.pendaftaran_google
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_email text;
  v_clean_username text := trim(COALESCE(p_username, ''));
  v_clean_nama text := trim(COALESCE(p_nama, ''));
  v_clean_kelas text := NULLIF(trim(COALESCE(p_kelas, '')), '');
  v_pw_hash text;
  v_row public.pendaftaran_google;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Akun Google belum terbaca. Silakan masuk ulang dengan Google.';
  END IF;

  IF lower(trim(COALESCE(p_role, 'siswa'))) <> 'siswa' THEN
    RAISE EXCEPTION 'Pendaftaran mandiri hanya untuk siswa. Akun Guru dan Admin hanya bisa dibuat oleh Admin sekolah.';
  END IF;

  IF length(v_clean_nama) < 2 THEN
    RAISE EXCEPTION 'Nama lengkap minimal 2 karakter.';
  END IF;

  IF length(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'NISN minimal 3 karakter.';
  END IF;

  IF v_clean_kelas IS NULL OR v_clean_kelas NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas hanya boleh 7, 8, atau 9.';
  END IF;

  SELECT lower(trim(au.email)) INTO v_email
  FROM auth.users au
  WHERE au.id = v_uid;

  IF v_email IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'Email akun Google tidak ditemukan.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE lower(u.email) = v_email) THEN
    RAISE EXCEPTION 'Email Google ini sudah terhubung dengan akun sekolah.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE lower(u.username) = lower(v_clean_username)) THEN
    RAISE EXCEPTION 'NISN ini sudah terdaftar di sekolah. Gunakan menu "Tautkan Akun" untuk menghubungkan akun Google kamu.';
  END IF;

  IF p_password IS NOT NULL AND length(p_password) > 0 THEN
    IF length(p_password) < 6 THEN
      RAISE EXCEPTION 'Kata sandi minimal 6 karakter.';
    END IF;
    v_pw_hash := extensions.crypt(p_password, extensions.gen_salt('bf'));
  ELSE
    v_pw_hash := extensions.crypt('siswa123', extensions.gen_salt('bf'));
  END IF;

  INSERT INTO public.pendaftaran_google (
    auth_user_id, google_email, nama, username, role, kelas, mapel, notes, password_hash, status, rejection_reason, reviewed_at
  ) VALUES (
    v_uid, v_email, v_clean_nama, v_clean_username, 'siswa', v_clean_kelas, NULL,
    NULLIF(trim(COALESCE(p_notes, '')), ''), v_pw_hash, 'pending', NULL, NULL
  )
  ON CONFLICT (auth_user_id) DO UPDATE SET
    google_email = EXCLUDED.google_email,
    nama = EXCLUDED.nama,
    username = EXCLUDED.username,
    role = 'siswa',
    kelas = EXCLUDED.kelas,
    mapel = NULL,
    notes = EXCLUDED.notes,
    password_hash = COALESCE(EXCLUDED.password_hash, public.pendaftaran_google.password_hash),
    status = 'pending',
    rejection_reason = NULL,
    reviewed_at = NULL
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_google_registration(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_google_registration(text, text, text, text, text, text, text) TO authenticated;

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
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;
  RETURN QUERY
  SELECT * FROM public.pendaftaran_google
  ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_google_registrations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_google_registrations() TO anon, authenticated;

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
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  SELECT * INTO v_req FROM public.pendaftaran_google WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pendaftaran tidak ditemukan.';
  END IF;

  IF p_approve THEN
    INSERT INTO public.users (username, password_hash, nama, role, kelas, mapel, email, is_active)
    VALUES (
      v_req.username,
      COALESCE(v_req.password_hash, extensions.crypt('siswa123', extensions.gen_salt('bf'))),
      v_req.nama,
      'siswa',
      v_req.kelas,
      NULL,
      lower(trim(v_req.google_email)),
      true
    )
    ON CONFLICT (username) DO UPDATE SET
      email = COALESCE(NULLIF(trim(public.users.email), ''), EXCLUDED.email),
      nama = EXCLUDED.nama,
      kelas = EXCLUDED.kelas,
      is_active = true;

    UPDATE public.pendaftaran_google
    SET status = 'approved', rejection_reason = NULL, reviewed_at = now()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.pendaftaran_google
    SET status = 'rejected',
        rejection_reason = COALESCE(NULLIF(trim(p_rejection_reason), ''), 'Ditolak oleh Admin sekolah.'),
        reviewed_at = now()
    WHERE id = p_request_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_review_google_registration(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_review_google_registration(uuid, boolean, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. TAUTKAN AKUN GOOGLE (untuk SETIAP akun yang belum tertaut: siswa/guru/admin)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_google_account(
  p_username text,
  p_password text
)
RETURNS TABLE (
  id uuid,
  username text,
  nama text,
  role text,
  kelas text,
  mapel text,
  email text,
  is_active boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_google_email text;
  v_target record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Masuk dengan akun Google terlebih dahulu sebelum menautkan.';
  END IF;

  SELECT lower(trim(au.email)) INTO v_google_email
  FROM auth.users au
  WHERE au.id = v_uid;

  IF v_google_email IS NULL OR v_google_email = '' THEN
    RAISE EXCEPTION 'Email akun Google tidak ditemukan.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.users u WHERE lower(u.email) = v_google_email) THEN
    RAISE EXCEPTION 'Akun Google ini sudah tertaut ke akun lain.';
  END IF;

  SELECT u.id, u.username, u.nama, u.role, u.kelas, u.mapel, u.email, u.is_active, u.password_hash
  INTO v_target
  FROM public.users u
  WHERE lower(u.username) = lower(trim(COALESCE(p_username, '')))
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NISN atau username tidak ditemukan. Periksa kembali data akunmu.';
  END IF;

  IF NOT COALESCE(v_target.is_active, true) THEN
    RAISE EXCEPTION 'Akun ini belum diaktifkan. Hubungi Admin sekolah untuk mengaktifkannya.';
  END IF;

  IF v_target.email IS NOT NULL AND trim(v_target.email) <> '' THEN
    RAISE EXCEPTION 'Akun ini sudah tertaut dengan akun Google lain. Hubungi Admin jika perlu menggantinya.';
  END IF;

  IF v_target.password_hash IS NULL OR (
    v_target.password_hash <> p_password
    AND v_target.password_hash <> extensions.crypt(p_password, v_target.password_hash)
  ) THEN
    RAISE EXCEPTION 'Kata sandi belum cocok. Coba periksa lagi ya.';
  END IF;

  UPDATE public.users
  SET email = v_google_email
  WHERE public.users.id = v_target.id;

  DELETE FROM public.pendaftaran_google
  WHERE auth_user_id = v_uid AND status = 'pending';

  RETURN QUERY
  SELECT
    u.id,
    u.username,
    u.nama,
    u.role,
    u.kelas,
    u.mapel,
    u.email,
    u.is_active
  FROM public.users u
  WHERE u.id = v_target.id;
END;
$$;

REVOKE ALL ON FUNCTION public.link_google_account(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.link_google_account(text, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. AKSES PENUH ADMIN: Kelola Akun, Ujian, Kelas & Mapel, dan Pengawasan
--    (Bekerja baik saat Admin login lewat Google OAuth maupun `abay / abay123`)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_users();
CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (
  id uuid,
  username text,
  nama text,
  role text,
  kelas text,
  mapel text,
  email text,
  is_active boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.username,
    u.nama,
    u.role,
    u.kelas,
    u.mapel,
    u.email,
    u.is_active
  FROM public.users u
  ORDER BY
    CASE u.role WHEN 'admin' THEN 0 WHEN 'guru' THEN 1 ELSE 2 END,
    u.nama ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_user(
  p_username text,
  p_password text,
  p_nama text,
  p_role text,
  p_kelas text DEFAULT NULL,
  p_mapel text DEFAULT NULL,
  p_email text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_email text := NULLIF(lower(trim(COALESCE(p_email, ''))), '');
  v_clean_username text := trim(COALESCE(p_username, ''));
  v_clean_role text := lower(trim(COALESCE(p_role, 'siswa')));
  v_pw_hash text;
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang bisa membuat akun.';
  END IF;

  IF v_clean_role NOT IN ('siswa', 'guru', 'admin') THEN
    RAISE EXCEPTION 'Peran tidak valid.';
  END IF;

  IF v_clean_role = 'siswa' AND trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas siswa hanya boleh 7, 8, atau 9.';
  END IF;

  IF length(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'Username / NISN minimal 3 karakter.';
  END IF;

  IF v_clean_role = 'siswa' AND trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas siswa hanya boleh 7, 8, atau 9.';
  END IF;

  IF v_clean_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.users u WHERE lower(u.email) = v_clean_email
  ) THEN
    RAISE EXCEPTION 'Email Google tersebut sudah tertaut ke akun lain.';
  END IF;

  IF p_password IS NOT NULL AND length(trim(p_password)) > 0 THEN
    v_pw_hash := extensions.crypt(p_password, extensions.gen_salt('bf'));
  ELSE
    v_pw_hash := NULL;
  END IF;

  INSERT INTO public.users (username, password_hash, nama, role, kelas, mapel, email, is_active)
  VALUES (
    v_clean_username,
    v_pw_hash,
    trim(p_nama),
    v_clean_role,
    CASE WHEN v_clean_role = 'siswa' THEN NULLIF(trim(COALESCE(p_kelas, '')), '') ELSE NULL END,
    CASE WHEN v_clean_role = 'guru' THEN NULLIF(trim(COALESCE(p_mapel, '')), '') ELSE NULL END,
    v_clean_email,
    true
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_user(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_user(text, text, text, text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_id uuid,
  p_username text,
  p_nama text,
  p_role text,
  p_kelas text DEFAULT NULL,
  p_mapel text DEFAULT NULL,
  p_password_baru text DEFAULT NULL,
  p_email text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_email text := NULLIF(lower(trim(COALESCE(p_email, ''))), '');
  v_clean_role text := lower(trim(COALESCE(p_role, 'siswa')));
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang bisa mengubah akun.';
  END IF;

  IF v_clean_role NOT IN ('siswa', 'guru', 'admin') THEN
    RAISE EXCEPTION 'Peran tidak valid.';
  END IF;

  IF v_clean_role = 'siswa' AND trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas siswa hanya boleh 7, 8, atau 9.';
  END IF;

  IF v_clean_role = 'siswa' AND trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas siswa hanya boleh 7, 8, atau 9.';
  END IF;

  IF v_clean_email IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.users u WHERE lower(u.email) = v_clean_email AND u.id <> p_id
  ) THEN
    RAISE EXCEPTION 'Email Google tersebut sudah tertaut ke akun lain.';
  END IF;

  UPDATE public.users
  SET
    username = trim(p_username),
    nama = trim(p_nama),
    role = v_clean_role,
    kelas = CASE WHEN v_clean_role = 'siswa' THEN NULLIF(trim(COALESCE(p_kelas, '')), '') ELSE NULL END,
    mapel = CASE WHEN v_clean_role = 'guru' THEN NULLIF(trim(COALESCE(p_mapel, '')), '') ELSE NULL END,
    email = v_clean_email,
    password_hash = CASE
      WHEN p_password_baru IS NOT NULL AND length(p_password_baru) >= 6
        THEN extensions.crypt(p_password_baru, extensions.gen_salt('bf'))
      ELSE password_hash
    END
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user(uuid, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user(uuid, text, text, text, text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_user(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang bisa menghapus akun.';
  END IF;

  IF private.current_admin_user_id() = p_id THEN
    RAISE EXCEPTION 'Kamu tidak bisa menghapus akun Admin milikmu sendiri.';
  END IF;

  DELETE FROM public.users WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_active(
  p_id uuid,
  p_is_active boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin yang bisa mengubah status aktif akun.';
  END IF;

  IF NOT p_is_active AND private.current_admin_user_id() = p_id THEN
    RAISE EXCEPTION 'Kamu tidak bisa menonaktifkan akun Admin milikmu sendiri.';
  END IF;

  UPDATE public.users
  SET is_active = p_is_active
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_active(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_active(uuid, boolean) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. CRUD Ujian & Referensi (Kelas/Mapel) mendukung sesi Admin penuh
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_list_ujian();
CREATE OR REPLACE FUNCTION public.admin_list_ujian()
RETURNS TABLE (
  id uuid,
  judul text,
  mapel text,
  kelas text,
  guru_id uuid,
  status text,
  guru_nama text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.judul,
    u.mapel,
    u.kelas,
    u.guru_id,
    u.status,
    COALESCE(g.nama, '-') AS guru_nama
  FROM public.ujian u
  LEFT JOIN public.users g ON g.id = u.guru_id
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_ujian() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_ujian() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_ujian(
  p_judul text,
  p_mapel text,
  p_kelas text,
  p_guru_id uuid,
  p_status text DEFAULT 'terjadwal'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  IF trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas ujian hanya boleh 7, 8, atau 9.';
  END IF;

  INSERT INTO public.ujian (judul, mapel, kelas, guru_id, status)
  VALUES (trim(p_judul), trim(p_mapel), trim(p_kelas), p_guru_id, p_status);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_ujian(text, text, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_ujian(text, text, text, uuid, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_ujian(
  p_id uuid,
  p_judul text,
  p_mapel text,
  p_kelas text,
  p_guru_id uuid,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  IF trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas ujian hanya boleh 7, 8, atau 9.';
  END IF;

  UPDATE public.ujian
  SET judul = trim(p_judul),
      mapel = trim(p_mapel),
      kelas = trim(p_kelas),
      guru_id = p_guru_id,
      status = p_status
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_ujian(uuid, text, text, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_ujian(uuid, text, text, text, uuid, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_ujian(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  DELETE FROM public.ujian WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_ujian(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_ujian(uuid) TO anon, authenticated;

-- Pastikan tabel referensi tersedia untuk menu Kelas & Mapel
CREATE TABLE IF NOT EXISTS public.referensi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jenis text NOT NULL CHECK (jenis IN ('kelas', 'mapel')),
  nama text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (jenis, nama)
);

ALTER TABLE public.referensi ENABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS public.admin_list_referensi(text);
CREATE OR REPLACE FUNCTION public.admin_list_referensi(p_jenis text)
RETURNS TABLE (
  id uuid,
  nama text,
  dipakai bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.nama,
    CASE
      WHEN p_jenis = 'kelas' THEN (
        (SELECT COUNT(*) FROM public.users u WHERE u.kelas = r.nama) +
        (SELECT COUNT(*) FROM public.ujian j WHERE j.kelas = r.nama)
      )
      ELSE (
        (SELECT COUNT(*) FROM public.users u WHERE u.mapel = r.nama) +
        (SELECT COUNT(*) FROM public.ujian j WHERE j.mapel = r.nama)
      )
    END AS dipakai
  FROM public.referensi r
  WHERE r.jenis = p_jenis
  ORDER BY r.nama ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_referensi(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_referensi(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_referensi(
  p_jenis text,
  p_nama text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  IF p_jenis = 'kelas' THEN
    RAISE EXCEPTION 'Daftar kelas tetap 3 kelas saja: 7, 8, dan 9.';
  END IF;

  INSERT INTO public.referensi (jenis, nama)
  VALUES (p_jenis, trim(p_nama));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_referensi(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_referensi(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_referensi(
  p_id uuid,
  p_nama text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old public.referensi;
  v_new_nama text := trim(p_nama);
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  SELECT * INTO v_old FROM public.referensi WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data referensi tidak ditemukan.';
  END IF;

  IF v_old.jenis = 'kelas' THEN
    RAISE EXCEPTION 'Daftar kelas tetap 3 kelas saja (7, 8, 9) dan tidak dapat diubah.';
  END IF;

  UPDATE public.referensi SET nama = v_new_nama WHERE id = p_id;

  IF v_old.jenis = 'kelas' THEN
    UPDATE public.users SET kelas = v_new_nama WHERE kelas = v_old.nama;
    UPDATE public.ujian SET kelas = v_new_nama WHERE kelas = v_old.nama;
  ELSIF v_old.jenis = 'mapel' THEN
    UPDATE public.users SET mapel = v_new_nama WHERE mapel = v_old.nama;
    UPDATE public.ujian SET mapel = v_new_nama WHERE mapel = v_old.nama;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_referensi(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_referensi(uuid, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_referensi(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_old public.referensi;
BEGIN
  IF NOT private.is_admin_user() THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin sekolah.';
  END IF;

  SELECT * INTO v_old FROM public.referensi WHERE id = p_id;
  IF FOUND AND v_old.jenis = 'kelas' THEN
    RAISE EXCEPTION 'Daftar kelas tetap 3 kelas saja (7, 8, 9) dan tidak dapat dihapus.';
  END IF;

  DELETE FROM public.referensi WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_referensi(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_referensi(uuid) TO anon, authenticated;

-- Izinkan Admin yang login lewat token sesi memanggil RPC CBT dari migrasi 001 (jika sudah terpasang)
DO $$
BEGIN
  IF to_regprocedure('public.set_token_soal_ujian(uuid,text,text,integer,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.set_token_soal_ujian(uuid, text, text, integer, text) TO anon, authenticated;
  END IF;
  IF to_regprocedure('public.issue_token_sesi_kunci(uuid,text,text,timestamptz,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.issue_token_sesi_kunci(uuid, text, text, timestamptz, text) TO anon, authenticated;
  END IF;
  IF to_regprocedure('public.upsert_soal_ujian(uuid,uuid,text,text,integer,text,text,text,text,text,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text) TO anon, authenticated;
  END IF;
  IF to_regprocedure('public.delete_soal_ujian(uuid)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.delete_soal_ujian(uuid) TO anon, authenticated;
  END IF;
  IF to_regprocedure('public.list_hasil_ujian()') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.list_hasil_ujian() TO anon, authenticated;
  END IF;
  IF to_regprocedure('public.list_log_pelanggaran()') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.list_log_pelanggaran() TO anon, authenticated;
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 7b. Ubah Kata Sandi Akun (mendukung Siswa dan Admin non-Google dengan sandi lama)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.change_account_password(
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
    RAISE EXCEPTION 'Kata sandi baru minimal 6 karakter.';
  END IF;

  SELECT u.id, u.password_hash
  INTO v_user_id, v_current_hash
  FROM public.users u
  WHERE lower(u.username) = lower(trim(COALESCE(p_username, '')))
    AND u.role IN ('siswa', 'guru', 'admin')
    AND u.is_active = true
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Akun tidak ditemukan atau belum aktif.';
  END IF;

  IF v_current_hash IS NULL OR (
    v_current_hash <> p_old_password
    AND v_current_hash <> extensions.crypt(p_old_password, v_current_hash)
  ) THEN
    RAISE EXCEPTION 'Kata sandi lama belum cocok.';
  END IF;

  UPDATE public.users
  SET password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf'))
  WHERE id = v_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.change_account_password(text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7c. Kontrol Akses Ujian & Portal Soal (termasuk dukungan gambar soal & opsi):
--     - Admin: akses penuh ke SEMUA ujian & soal lintas mata pelajaran
--     - Guru: hanya boleh mengelola ujian & soal untuk mata pelajaran miliknya (`users.mapel`)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.soal_ujian') IS NOT NULL THEN
    ALTER TABLE public.soal_ujian
      ADD COLUMN IF NOT EXISTS gambar_soal text,
      ADD COLUMN IF NOT EXISTS gambar_opsi_a text,
      ADD COLUMN IF NOT EXISTS gambar_opsi_b text,
      ADD COLUMN IF NOT EXISTS gambar_opsi_c text,
      ADD COLUMN IF NOT EXISTS gambar_opsi_d text;
  END IF;
END $$;

-- Perbarui download_paket_ujian agar ikut menyertakan gambar soal & opsi (tetap BEBAS kunci jawaban)
DROP FUNCTION IF EXISTS public.download_paket_ujian(uuid);
CREATE OR REPLACE FUNCTION public.download_paket_ujian(p_ujian_id uuid)
RETURNS TABLE (
  id uuid,
  nomor_soal integer,
  pertanyaan text,
  gambar_soal text,
  opsi_a text,
  gambar_opsi_a text,
  opsi_b text,
  gambar_opsi_b text,
  opsi_c text,
  gambar_opsi_c text,
  opsi_d text,
  gambar_opsi_d text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    s.id,
    s.nomor_soal,
    s.pertanyaan,
    s.gambar_soal,
    s.opsi_a,
    s.gambar_opsi_a,
    s.opsi_b,
    s.gambar_opsi_b,
    s.opsi_c,
    s.gambar_opsi_c,
    s.opsi_d,
    s.gambar_opsi_d
  FROM public.soal_ujian s
  WHERE s.ujian_id = p_ujian_id
  ORDER BY s.nomor_soal ASC, s.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.download_paket_ujian(uuid) TO anon, authenticated;

-- Ambil daftar soal + gambar + kunci jawaban untuk Portal Soal (Admin: semua mapel, Guru: hanya mapel sendiri)
DROP FUNCTION IF EXISTS public.list_soal_ujian_staff(uuid);
CREATE OR REPLACE FUNCTION public.list_soal_ujian_staff(p_ujian_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  ujian_id uuid,
  mapel text,
  kelas text,
  guru_id uuid,
  nomor_soal integer,
  pertanyaan text,
  gambar_soal text,
  opsi_a text,
  gambar_opsi_a text,
  opsi_b text,
  gambar_opsi_b text,
  opsi_c text,
  gambar_opsi_c text,
  opsi_d text,
  gambar_opsi_d text,
  kunci_jawaban text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Guru atau Admin yang dapat membuka Portal Soal.';
  END IF;

  IF v_staff.role = 'guru' AND COALESCE(trim(v_staff.mapel), '') IN ('', '-') THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.ujian_id,
    s.mapel,
    s.kelas,
    s.guru_id,
    s.nomor_soal,
    s.pertanyaan,
    s.gambar_soal,
    s.opsi_a,
    s.gambar_opsi_a,
    s.opsi_b,
    s.gambar_opsi_b,
    s.opsi_c,
    s.gambar_opsi_c,
    s.opsi_d,
    s.gambar_opsi_d,
    COALESCE(k.kunci_jawaban, 'A') AS kunci_jawaban,
    s.created_at
  FROM public.soal_ujian s
  LEFT JOIN private.kunci_soal_ujian k ON k.soal_id = s.id
  WHERE (p_ujian_id IS NULL OR s.ujian_id = p_ujian_id)
    AND (
      v_staff.role = 'admin'
      OR private.guru_owns_mapel(v_staff.mapel, s.mapel)
    )
  ORDER BY s.nomor_soal ASC, s.created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_soal_ujian_staff(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_soal_ujian_staff(uuid) TO anon, authenticated;

-- Perbarui upsert_soal_ujian agar mendukung gambar soal & 4 gambar opsi jawaban
DROP FUNCTION IF EXISTS public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text, text, text, text, text, text);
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
  p_kunci_jawaban text,
  p_gambar_soal text DEFAULT NULL,
  p_gambar_opsi_a text DEFAULT NULL,
  p_gambar_opsi_b text DEFAULT NULL,
  p_gambar_opsi_c text DEFAULT NULL,
  p_gambar_opsi_d text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
  v_id uuid := COALESCE(p_id, gen_random_uuid());
  v_final_mapel text := trim(COALESCE(p_mapel, ''));
  v_exam_mapel text;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Guru atau Admin yang dapat mengelola soal.';
  END IF;

  IF v_staff.role = 'guru' THEN
    IF COALESCE(trim(v_staff.mapel), '') IN ('', '-') THEN
      RAISE EXCEPTION 'Mata pelajaran pada akun guru belum diatur oleh Admin.';
    END IF;
    IF v_final_mapel = '' THEN
      v_final_mapel := trim(split_part(v_staff.mapel, ',', 1));
    ELSIF NOT private.guru_owns_mapel(v_staff.mapel, v_final_mapel) THEN
      RAISE EXCEPTION 'Akses ditolak: guru hanya dapat mengelola soal untuk mata pelajaran %.', v_staff.mapel;
    END IF;

    IF p_ujian_id IS NOT NULL THEN
      SELECT u.mapel INTO v_exam_mapel FROM public.ujian u WHERE u.id = p_ujian_id;
      IF FOUND AND NOT private.guru_owns_mapel(v_staff.mapel, v_exam_mapel) THEN
        RAISE EXCEPTION 'Akses ditolak: ujian ini bukan termasuk mata pelajaran %.', v_staff.mapel;
      END IF;
    END IF;
  END IF;

  IF upper(trim(COALESCE(p_kunci_jawaban, ''))) NOT IN ('A', 'B', 'C', 'D') THEN
    RAISE EXCEPTION 'Kunci jawaban harus A, B, C, atau D.';
  END IF;

  IF COALESCE(trim(p_kelas), '') <> '' AND trim(p_kelas) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas soal hanya boleh 7, 8, atau 9.';
  END IF;

  INSERT INTO public.soal_ujian (
    id, ujian_id, mapel, kelas, guru_id, nomor_soal,
    pertanyaan, gambar_soal,
    opsi_a, gambar_opsi_a,
    opsi_b, gambar_opsi_b,
    opsi_c, gambar_opsi_c,
    opsi_d, gambar_opsi_d
  ) VALUES (
    v_id, p_ujian_id, v_final_mapel, COALESCE(NULLIF(trim(p_kelas), ''), '7'), v_staff.id,
    GREATEST(1, COALESCE(p_nomor_soal, 1)),
    COALESCE(trim(p_pertanyaan), ''), NULLIF(trim(COALESCE(p_gambar_soal, '')), ''),
    COALESCE(trim(p_opsi_a), ''), NULLIF(trim(COALESCE(p_gambar_opsi_a, '')), ''),
    COALESCE(trim(p_opsi_b), ''), NULLIF(trim(COALESCE(p_gambar_opsi_b, '')), ''),
    COALESCE(trim(p_opsi_c), ''), NULLIF(trim(COALESCE(p_gambar_opsi_c, '')), ''),
    COALESCE(trim(p_opsi_d), ''), NULLIF(trim(COALESCE(p_gambar_opsi_d, '')), '')
  )
  ON CONFLICT (id) DO UPDATE SET
    ujian_id = EXCLUDED.ujian_id,
    mapel = EXCLUDED.mapel,
    kelas = EXCLUDED.kelas,
    nomor_soal = EXCLUDED.nomor_soal,
    pertanyaan = EXCLUDED.pertanyaan,
    gambar_soal = EXCLUDED.gambar_soal,
    opsi_a = EXCLUDED.opsi_a,
    gambar_opsi_a = EXCLUDED.gambar_opsi_a,
    opsi_b = EXCLUDED.opsi_b,
    gambar_opsi_b = EXCLUDED.gambar_opsi_b,
    opsi_c = EXCLUDED.opsi_c,
    gambar_opsi_c = EXCLUDED.gambar_opsi_c,
    opsi_d = EXCLUDED.opsi_d,
    gambar_opsi_d = EXCLUDED.gambar_opsi_d;

  INSERT INTO private.kunci_soal_ujian (soal_id, kunci_jawaban, updated_at)
  VALUES (v_id, upper(trim(p_kunci_jawaban)), now())
  ON CONFLICT (soal_id) DO UPDATE SET
    kunci_jawaban = EXCLUDED.kunci_jawaban,
    updated_at = now();

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_soal_ujian(uuid, uuid, text, text, integer, text, text, text, text, text, text, text, text, text, text, text) TO anon, authenticated;

-- Perbarui delete_soal_ujian agar Guru hanya bisa menghapus soal mapel miliknya
CREATE OR REPLACE FUNCTION public.delete_soal_ujian(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
  v_soal_mapel text;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Guru atau Admin yang dapat menghapus soal.';
  END IF;

  SELECT s.mapel INTO v_soal_mapel FROM public.soal_ujian s WHERE s.id = p_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_staff.role = 'guru' THEN
    IF NOT private.guru_owns_mapel(v_staff.mapel, v_soal_mapel) THEN
      RAISE EXCEPTION 'Akses ditolak: guru hanya dapat menghapus soal mata pelajarannya sendiri.';
    END IF;
  END IF;

  DELETE FROM private.kunci_soal_ujian WHERE soal_id = p_id;
  DELETE FROM public.soal_ujian WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_soal_ujian(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_soal_ujian(uuid) TO anon, authenticated;

-- Perbarui set_token_soal_ujian agar Guru hanya bisa mengatur kode ujian mapel miliknya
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
DECLARE
  v_staff record;
  v_exam_mapel text;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Hanya Guru atau Admin yang dapat mengatur kode masuk ujian.';
  END IF;

  IF v_staff.role = 'guru' THEN
    SELECT u.mapel INTO v_exam_mapel FROM public.ujian u WHERE u.id = p_ujian_id;
    IF NOT FOUND OR NOT private.guru_owns_mapel(v_staff.mapel, v_exam_mapel) THEN
      RAISE EXCEPTION 'Akses ditolak: guru hanya dapat mengatur kode ujian untuk mata pelajarannya sendiri.';
    END IF;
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
GRANT EXECUTE ON FUNCTION public.set_token_soal_ujian(uuid, text, text, integer, text) TO anon, authenticated;

-- Guru buat/ubah ujian khusus untuk mata pelajaran miliknya (mapel dikunci otomatis dari profil guru)
DROP FUNCTION IF EXISTS public.guru_upsert_ujian(uuid, text, text, text, integer, text);
DROP FUNCTION IF EXISTS public.guru_upsert_ujian(uuid, text, text, text, integer, text, text);
CREATE OR REPLACE FUNCTION public.guru_upsert_ujian(
  p_id uuid,
  p_judul text,
  p_kelas text,
  p_status text DEFAULT 'terjadwal',
  p_durasi_menit integer DEFAULT 60,
  p_instruksi text DEFAULT NULL,
  p_mapel text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
  v_id uuid := COALESCE(p_id, gen_random_uuid());
  v_existing_mapel text;
  v_target_mapel text := trim(COALESCE(p_mapel, ''));
  v_clean_status text := CASE
    WHEN p_status IN ('terjadwal', 'berlangsung', 'selesai') THEN p_status
    ELSE 'terjadwal'
  END;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Guru atau Admin yang dapat mengatur ujian.';
  END IF;

  IF v_staff.role = 'guru' AND COALESCE(trim(v_staff.mapel), '') IN ('', '-') THEN
    RAISE EXCEPTION 'Mata pelajaran pada akun guru belum diatur oleh Admin.';
  END IF;

  IF trim(COALESCE(p_kelas, '')) NOT IN ('7', '8', '9') THEN
    RAISE EXCEPTION 'Kelas ujian hanya boleh 7, 8, atau 9.';
  END IF;

  IF v_staff.role = 'guru' THEN
    IF v_target_mapel = '' THEN
      v_target_mapel := trim(split_part(v_staff.mapel, ',', 1));
    ELSIF NOT private.guru_owns_mapel(v_staff.mapel, v_target_mapel) THEN
      RAISE EXCEPTION 'Akses ditolak: guru hanya dapat mengatur ujian untuk mata pelajaran %.', v_staff.mapel;
    END IF;
  ELSIF v_target_mapel = '' THEN
    v_target_mapel := COALESCE(NULLIF(trim(v_staff.mapel), ''), 'Umum');
  END IF;

  IF p_id IS NOT NULL THEN
    SELECT u.mapel INTO v_existing_mapel FROM public.ujian u WHERE u.id = p_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Jadwal ujian tidak ditemukan.';
    END IF;
    IF v_staff.role = 'guru' AND NOT private.guru_owns_mapel(v_staff.mapel, v_existing_mapel) THEN
      RAISE EXCEPTION 'Akses ditolak: guru hanya dapat mengubah ujian mata pelajaran %.', v_staff.mapel;
    END IF;

    UPDATE public.ujian
    SET
      judul = trim(p_judul),
      mapel = v_target_mapel,
      kelas = trim(p_kelas),
      status = v_clean_status,
      durasi_menit = GREATEST(5, COALESCE(p_durasi_menit, 60)),
      instruksi = COALESCE(p_instruksi, instruksi)
    WHERE id = p_id;

    RETURN p_id;
  END IF;

  INSERT INTO public.ujian (id, judul, mapel, kelas, guru_id, status, durasi_menit, instruksi)
  VALUES (
    v_id,
    trim(p_judul),
    v_target_mapel,
    trim(p_kelas),
    v_staff.id,
    v_clean_status,
    GREATEST(5, COALESCE(p_durasi_menit, 60)),
    COALESCE(p_instruksi, 'Kerjakan ujian dengan jujur dalam Mode Pesawat.')
  );

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.guru_upsert_ujian(uuid, text, text, text, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guru_upsert_ujian(uuid, text, text, text, integer, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.guru_delete_ujian(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
  v_existing_mapel text;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Guru atau Admin yang dapat menghapus ujian.';
  END IF;

  SELECT u.mapel INTO v_existing_mapel FROM public.ujian u WHERE u.id = p_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_staff.role = 'guru' AND NOT private.guru_owns_mapel(v_staff.mapel, v_existing_mapel) THEN
    RAISE EXCEPTION 'Akses ditolak: guru hanya dapat menghapus ujian mata pelajarannya sendiri.';
  END IF;

  DELETE FROM public.ujian WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.guru_delete_ujian(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.guru_delete_ujian(uuid) TO anon, authenticated;

-- Daftar peserta ujian (siswa aktif) untuk Admin & Guru saat melihat Kode Pembuka Harian
CREATE OR REPLACE FUNCTION public.staff_list_students()
RETURNS TABLE (
  id uuid,
  username text,
  nama text,
  kelas text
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
  SELECT u.id, u.username, u.nama, u.kelas
  FROM public.users u
  WHERE u.role = 'siswa'
    AND u.is_active = true
  ORDER BY u.kelas ASC NULLS LAST, u.nama ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_list_students() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_list_students() TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7c-2. Reset Ujian Siswa (untuk siswa yang sedang mengerjakan / sudah selesai)
--       - Admin: bisa reset siswa pada SEMUA ujian
--       - Guru Mapel: hanya bisa reset siswa pada ujian mata pelajaran miliknya
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reset_ujian_siswa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ujian_id uuid NOT NULL REFERENCES public.ujian(id) ON DELETE CASCADE,
  siswa_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reset_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT '',
  reset_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ujian_id, siswa_id)
);

CREATE INDEX IF NOT EXISTS idx_reset_ujian_siswa_siswa ON public.reset_ujian_siswa (siswa_id, reset_at DESC);
ALTER TABLE public.reset_ujian_siswa ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.staff_reset_ujian_siswa(
  p_ujian_id uuid,
  p_siswa_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
  v_ujian_mapel text;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: hanya Admin atau Guru mata pelajaran yang dapat mereset ujian siswa.';
  END IF;

  SELECT u.mapel INTO v_ujian_mapel
  FROM public.ujian u
  WHERE u.id = p_ujian_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jadwal ujian tidak ditemukan.';
  END IF;

  IF v_staff.role = 'guru' AND NOT private.guru_owns_mapel(v_staff.mapel, v_ujian_mapel) THEN
    RAISE EXCEPTION 'Akses ditolak: guru hanya dapat mereset siswa pada ujian mata pelajaran %.', v_staff.mapel;
  END IF;

  IF to_regclass('public.hasil_ujian') IS NOT NULL THEN
    DELETE FROM public.hasil_ujian
    WHERE ujian_id = p_ujian_id AND siswa_id = p_siswa_id;
  END IF;

  IF to_regclass('public.percobaan_ujian') IS NOT NULL THEN
    DELETE FROM public.percobaan_ujian
    WHERE ujian_id = p_ujian_id AND siswa_id = p_siswa_id;
  END IF;

  INSERT INTO public.reset_ujian_siswa (ujian_id, siswa_id, reset_by, reason, reset_at)
  VALUES (
    p_ujian_id,
    p_siswa_id,
    v_staff.id,
    COALESCE(NULLIF(trim(p_reason), ''), 'Direset oleh pengawas/admin agar siswa dapat mengerjakan ulang'),
    v_now
  )
  ON CONFLICT (ujian_id, siswa_id) DO UPDATE SET
    reset_by = EXCLUDED.reset_by,
    reason = EXCLUDED.reason,
    reset_at = EXCLUDED.reset_at;

  RETURN v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_reset_ujian_siswa(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_reset_ujian_siswa(uuid, uuid, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_my_exam_resets(p_siswa_id uuid)
RETURNS TABLE (
  ujian_id uuid,
  reset_at timestamptz,
  reason text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.ujian_id, r.reset_at, r.reason
  FROM public.reset_ujian_siswa r
  WHERE r.siswa_id = p_siswa_id
  ORDER BY r.reset_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_exam_resets(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_exam_resets(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.staff_list_reset_ujian(p_ujian_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid,
  ujian_id uuid,
  siswa_id uuid,
  siswa_nama text,
  siswa_username text,
  ujian_judul text,
  mapel text,
  reset_at timestamptz,
  reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_staff record;
BEGIN
  SELECT * INTO v_staff FROM private.current_staff_user() LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akses ditolak: khusus Admin atau Guru.';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.ujian_id,
    r.siswa_id,
    s.nama AS siswa_nama,
    s.username AS siswa_username,
    u.judul AS ujian_judul,
    u.mapel,
    r.reset_at,
    r.reason
  FROM public.reset_ujian_siswa r
  JOIN public.users s ON s.id = r.siswa_id
  JOIN public.ujian u ON u.id = r.ujian_id
  WHERE (p_ujian_id IS NULL OR r.ujian_id = p_ujian_id)
    AND (
      v_staff.role = 'admin'
      OR private.guru_owns_mapel(v_staff.mapel, u.mapel)
    )
  ORDER BY r.reset_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_list_reset_ujian(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_list_reset_ujian(uuid) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7d. Standarisasi Kelas: HANYA 3 kelas tetap (7, 8, 9) tanpa 7A/7B/dll
-- -----------------------------------------------------------------------------
DELETE FROM public.referensi
WHERE jenis = 'kelas' AND nama NOT IN ('7', '8', '9');

INSERT INTO public.referensi (jenis, nama)
VALUES
  ('kelas', '7'),
  ('kelas', '8'),
  ('kelas', '9')
ON CONFLICT (jenis, nama) DO NOTHING;

-- Rapikan data lama yang masih memakai huruf tambahan (7A/7B/X-A/XI/XII) menjadi 7, 8, atau 9
UPDATE public.users
SET kelas = CASE
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?7' OR trim(COALESCE(kelas, '')) ~* '^x([^i]|$)' THEN '7'
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?8' OR trim(COALESCE(kelas, '')) ~* '^xi([^i]|$)' THEN '8'
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?9' OR trim(COALESCE(kelas, '')) ~* '^xii' THEN '9'
  ELSE '7'
END
WHERE role = 'siswa'
  AND (kelas IS NULL OR trim(kelas) NOT IN ('7', '8', '9'));

UPDATE public.ujian
SET kelas = CASE
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?7' OR trim(COALESCE(kelas, '')) ~* '^x([^i]|$)' THEN '7'
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?8' OR trim(COALESCE(kelas, '')) ~* '^xi([^i]|$)' THEN '8'
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?9' OR trim(COALESCE(kelas, '')) ~* '^xii' THEN '9'
  ELSE '7'
END
WHERE kelas IS NULL OR trim(kelas) NOT IN ('7', '8', '9');

DO $$
BEGIN
  IF to_regclass('public.soal_ujian') IS NOT NULL THEN
    UPDATE public.soal_ujian
    SET kelas = CASE
      WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?7' OR trim(COALESCE(kelas, '')) ~* '^x([^i]|$)' THEN '7'
      WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?8' OR trim(COALESCE(kelas, '')) ~* '^xi([^i]|$)' THEN '8'
      WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?9' OR trim(COALESCE(kelas, '')) ~* '^xii' THEN '9'
      ELSE '7'
    END
    WHERE kelas IS NULL OR trim(kelas) NOT IN ('7', '8', '9');
  END IF;
END $$;

UPDATE public.pendaftaran_google
SET kelas = CASE
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?7' OR trim(COALESCE(kelas, '')) ~* '^x([^i]|$)' THEN '7'
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?8' OR trim(COALESCE(kelas, '')) ~* '^xi([^i]|$)' THEN '8'
  WHEN trim(COALESCE(kelas, '')) ~* '^(kelas\s*)?9' OR trim(COALESCE(kelas, '')) ~* '^xii' THEN '9'
  ELSE '7'
END
WHERE role = 'siswa'
  AND (kelas IS NULL OR trim(kelas) NOT IN ('7', '8', '9'));

-- -----------------------------------------------------------------------------
-- 8. Akun Admin (username: abay / password: abay123)
-- -----------------------------------------------------------------------------
INSERT INTO public.users (username, password_hash, nama, role, kelas, mapel, email, is_active)
VALUES (
  'abay',
  extensions.crypt('abay123', extensions.gen_salt('bf')),
  'Abay (Admin)',
  'admin',
  NULL,
  NULL,
  NULL,
  true
)
ON CONFLICT (username) DO UPDATE SET
  password_hash = extensions.crypt('abay123', extensions.gen_salt('bf')),
  nama = EXCLUDED.nama,
  role = 'admin',
  is_active = true;

-- -----------------------------------------------------------------------------
-- 9. Data Resmi Guru & Mata Pelajaran MTs. Darul Muttaqin TA 2026/2027
--    Password semua akun guru disamakan: guru123
-- -----------------------------------------------------------------------------
INSERT INTO public.referensi (jenis, nama)
VALUES
  ('mapel', 'Bahasa Indonesia'),
  ('mapel', 'Fikih'),
  ('mapel', 'Praktek Ibadah'),
  ('mapel', 'Prakarya'),
  ('mapel', 'SBY'),
  ('mapel', 'PKN'),
  ('mapel', 'Al-Qur''an Hadits'),
  ('mapel', 'Akidah Akhlak'),
  ('mapel', 'SKI'),
  ('mapel', 'B. Arab'),
  ('mapel', 'BTQ'),
  ('mapel', 'Bahasa Inggris'),
  ('mapel', 'Matematika'),
  ('mapel', 'IPS'),
  ('mapel', 'OR'),
  ('mapel', 'IPA'),
  ('mapel', 'TIK')
ON CONFLICT (jenis, nama) DO NOTHING;

INSERT INTO public.users (username, password_hash, nama, role, kelas, mapel, email, is_active)
VALUES
  ('toyib',             extensions.crypt('guru123', extensions.gen_salt('bf')), 'Toyib, S.Pd.I M.Pd',          'guru', NULL, NULL,                               NULL, true),
  ('rikedian',          extensions.crypt('guru123', extensions.gen_salt('bf')), 'Rike Dian Meliana, S.Pd',     'guru', NULL, 'Bahasa Indonesia',                 NULL, true),
  ('uummaspuroh',       extensions.crypt('guru123', extensions.gen_salt('bf')), 'Uum Maspuroh, S.Pd',          'guru', NULL, 'Fikih, Praktek Ibadah',            NULL, true),
  ('kikimurdianingsih', extensions.crypt('guru123', extensions.gen_salt('bf')), 'Kiki Murdianingsih, SE',      'guru', NULL, 'Prakarya',                         NULL, true),
  ('murodyprayitno',    extensions.crypt('guru123', extensions.gen_salt('bf')), 'Mu''rody Prayitno, S.Pd',     'guru', NULL, 'SBY, PKN',                         NULL, true),
  ('ahmadarifbillah',   extensions.crypt('guru123', extensions.gen_salt('bf')), 'Ahmad Arif Billah, S.Ag',     'guru', NULL, 'Al-Qur''an Hadits, Akidah Akhlak', NULL, true),
  ('marwanbaihaqi',     extensions.crypt('guru123', extensions.gen_salt('bf')), 'Marwan Baihaqi, S. Hum',      'guru', NULL, 'SKI',                              NULL, true),
  ('hasanbisri',        extensions.crypt('guru123', extensions.gen_salt('bf')), 'Hasan Bisri, S.Ag',           'guru', NULL, 'B. Arab',                          NULL, true),
  ('abdillah',          extensions.crypt('guru123', extensions.gen_salt('bf')), 'Abdillah, S.Pd',              'guru', NULL, 'BTQ',                              NULL, true),
  ('khoeruzzaman',      extensions.crypt('guru123', extensions.gen_salt('bf')), 'Khoeruzzaman, S.Pd',          'guru', NULL, 'Bahasa Inggris',                   NULL, true),
  ('yopasuknur',        extensions.crypt('guru123', extensions.gen_salt('bf')), 'Yopa Suknur Madyawati, S.Pd', 'guru', NULL, 'Matematika',                       NULL, true),
  ('triwidyaningsih',   extensions.crypt('guru123', extensions.gen_salt('bf')), 'Tri Widya Ningsih, S.Pd',     'guru', NULL, 'IPS',                              NULL, true),
  ('iqbalmaulana',      extensions.crypt('guru123', extensions.gen_salt('bf')), 'M. Iqbal Maulana, S.Pd',      'guru', NULL, 'OR',                               NULL, true),
  ('yulisetiani',       extensions.crypt('guru123', extensions.gen_salt('bf')), 'Yuli Setiani, S.Pd',          'guru', NULL, 'IPA',                              NULL, true),
  ('irfanmubarok',      extensions.crypt('guru123', extensions.gen_salt('bf')), 'Irfan Mubarok',               'guru', NULL, 'TIK',                              NULL, true)
ON CONFLICT (username) DO UPDATE SET
  password_hash = EXCLUDED.password_hash,
  nama = EXCLUDED.nama,
  role = 'guru',
  kelas = NULL,
  mapel = EXCLUDED.mapel,
  is_active = true;

-- -----------------------------------------------------------------------------
-- 10. Data Siswa Kelas 9 (27 siswa, password disamakan: siswa123)
-- -----------------------------------------------------------------------------
INSERT INTO public.users (username, password_hash, nama, role, kelas, mapel, email, is_active)
VALUES
  ('0111035713', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'ABDUL AJID',            'siswa', '9', NULL, NULL, true),
  ('3106445635', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'AHMAD AGUS APENDI',     'siswa', '9', NULL, NULL, true),
  ('0117875836', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'AHMAD RIFAI',           'siswa', '9', NULL, NULL, true),
  ('0113499126', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'ALIF PRIATNA',          'siswa', '9', NULL, NULL, true),
  ('0108589067', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'ANGGUN MARPUAH',        'siswa', '9', NULL, NULL, true),
  ('0114718311', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'BUANG',                 'siswa', '9', NULL, NULL, true),
  ('0125723139', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'CITRA NABILA PUTRI',    'siswa', '9', NULL, NULL, true),
  ('0118604052', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'DEWI PATONAH',          'siswa', '9', NULL, NULL, true),
  ('0114586434', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'FEBI IRWANTO',          'siswa', '9', NULL, NULL, true),
  ('0112707082', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'FITRIYANI',             'siswa', '9', NULL, NULL, true),
  ('0125612416', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'GINA FITRI AYUNINGSIH', 'siswa', '9', NULL, NULL, true),
  ('3128030314', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'HAERLINA',              'siswa', '9', NULL, NULL, true),
  ('0116054287', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'LAILATUL AWALIAH',      'siswa', '9', NULL, NULL, true),
  ('0128594078', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'M. ABDUL MUIS',         'siswa', '9', NULL, NULL, true),
  ('0123500422', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'MARSHALINDA',           'siswa', '9', NULL, NULL, true),
  ('0126269787', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'MUHAMAD IMANUL HAQ',    'siswa', '9', NULL, NULL, true),
  ('0125731724', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'NESYA',                 'siswa', '9', NULL, NULL, true),
  ('0114330156', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'PASYA ADITYA WIJAYA',   'siswa', '9', NULL, NULL, true),
  ('3110858761', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'PINO BASTIAN',          'siswa', '9', NULL, NULL, true),
  ('0119237476', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'PUTRI KHAILA SIFATUL',  'siswa', '9', NULL, NULL, true),
  ('0123098278', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'PUTRI RAMDANI',         'siswa', '9', NULL, NULL, true),
  ('3127430947', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'REGI',                  'siswa', '9', NULL, NULL, true),
  ('0126698010', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'RIAN HIDAYAT',          'siswa', '9', NULL, NULL, true),
  ('0125978522', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'SAEFUL ANWAR',          'siswa', '9', NULL, NULL, true),
  ('0148731734', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'SALMAH MAULIDAH',       'siswa', '9', NULL, NULL, true),
  ('0111918239', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'SALSA LESTARI',         'siswa', '9', NULL, NULL, true),
  ('0111072019', extensions.crypt('siswa123', extensions.gen_salt('bf')), 'SANDI ALFARO PRATAMA',  'siswa', '9', NULL, NULL, true)
ON CONFLICT (username) DO UPDATE SET
  password_hash = EXCLUDED.password_hash,
  nama = EXCLUDED.nama,
  role = 'siswa',
  kelas = '9',
  mapel = NULL,
  is_active = true;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password'
  ) THEN
    EXECUTE $sql$
      UPDATE public.users
      SET password = password_hash
      WHERE role IN ('admin', 'guru', 'siswa')
        AND password_hash IS NOT NULL
    $sql$;
  END IF;
END $$;

-- Verifikasi jumlah akun per peran & kelas
SELECT role, kelas, COUNT(*) AS jumlah
FROM public.users
GROUP BY role, kelas
ORDER BY role, kelas;
