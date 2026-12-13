-- EduCBT RLS & Multi-Tenant Isolation Verification Script (SRS Section 7.3 & 15.2)
-- Run inside a transaction (BEGIN ... ROLLBACK) against educbt-dev to verify security invariants.

BEGIN;

-- 1. Verify Student SMAN01 can read assigned exams, CANNOT read SMKN02 schools, CANNOT read exam_results
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222204","role":"authenticated"}', true);

DO $$
DECLARE
  v_school_count integer;
  v_exam_count integer;
  v_result_count integer;
BEGIN
  SELECT count(*) INTO v_school_count FROM public.schools;
  IF v_school_count <> 1 THEN
    RAISE EXCEPTION 'RLS FAIL: Student SMAN01 saw % schools instead of 1', v_school_count;
  END IF;

  SELECT count(*) INTO v_exam_count FROM public.exams;
  IF v_exam_count < 1 THEN
    RAISE EXCEPTION 'RLS FAIL: Student SMAN01 could not see assigned exams';
  END IF;

  SELECT count(*) INTO v_result_count FROM public.exam_results;
  IF v_result_count <> 0 THEN
    RAISE EXCEPTION 'PRIVACY FAIL: Student could read exam_results rows (%)', v_result_count;
  END IF;
END $$;

-- 2. Verify Student SMKN02 CANNOT see SMAN01 exams or packages (cross-tenant isolation)
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222205","role":"authenticated"}', true);

DO $$
DECLARE
  v_sman01_exams integer;
BEGIN
  SELECT count(*) INTO v_sman01_exams
  FROM public.exams
  WHERE school_id = '11111111-1111-4111-8111-111111111101';

  IF v_sman01_exams <> 0 THEN
    RAISE EXCEPTION 'TENANT ISOLATION FAIL: Student SMKN02 saw % SMAN01 exams', v_sman01_exams;
  END IF;
END $$;

-- 3. Verify Teacher SMAN01 CAN see SMAN01 exams & question_banks, CANNOT see SMKN02
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222203","role":"authenticated"}', true);

DO $$
DECLARE
  v_own_banks integer;
  v_other_schools integer;
BEGIN
  SELECT count(*) INTO v_own_banks FROM public.question_banks;
  IF v_own_banks < 1 THEN
    RAISE EXCEPTION 'RLS FAIL: Teacher SMAN01 cannot read own question_banks';
  END IF;

  SELECT count(*) INTO v_other_schools
  FROM public.schools
  WHERE id = '11111111-1111-4111-8111-111111111102';
  IF v_other_schools <> 0 THEN
    RAISE EXCEPTION 'TENANT ISOLATION FAIL: Teacher SMAN01 saw SMKN02';
  END IF;
END $$;

-- 4. Verify Platform Operator CAN call get_platform_overview() and sees aggregate school metadata
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222201","role":"authenticated"}', true);

DO $$
DECLARE
  v_overview jsonb;
BEGIN
  SELECT public.get_platform_overview() INTO v_overview;
  IF COALESCE((v_overview->>'total_schools')::integer, 0) < 2 THEN
    RAISE EXCEPTION 'PLATFORM FAIL: Developer overview returned unexpected school count';
  END IF;
END $$;

ROLLBACK;
