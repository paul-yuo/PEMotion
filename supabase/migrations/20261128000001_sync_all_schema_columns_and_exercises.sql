-- ============================================================================
-- PEMotion Master Idempotent Migration:
-- Sync All Schema Columns (Rubrics, Biometrics, Submission Metadata)
-- & Expand Exercise Types to All 9 MediaPipe Exercises
--
-- Safe to run repeatedly in the Supabase SQL Editor or via `supabase db push`.
-- Ends with `NOTIFY pgrst, 'reload schema';` to refresh PostgREST's cache.
-- ============================================================================

-- 1. Ensure `public.activities` has `rubric` (jsonb) and structured target columns
ALTER TABLE public.activities
  ADD COLUMN IF NOT EXISTS rubric jsonb NOT NULL DEFAULT '{
    "completionWeight": 70,
    "formWeight": 30,
    "minFormThreshold": 60,
    "presetName": "Balanced (70/30)"
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS target_reps integer,
  ADD COLUMN IF NOT EXISTS target_duration_seconds integer;

-- 2. Ensure `public.profiles` has 1:1 facial biometric enrollment columns
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS face_embedding jsonb DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS face_enrolled_at timestamptz DEFAULT NULL;

COMMENT ON COLUMN public.profiles.face_embedding IS
  'Normalized 128-d numerical biometric feature vector embedding for 1:1 facial identity matching. Never stores raw biometric images.';
COMMENT ON COLUMN public.profiles.face_enrolled_at IS
  'Timestamp of baseline multi-sample facial biometric enrollment.';

-- 3. Ensure `public.submissions` has biometric & assessment metadata columns
ALTER TABLE public.submissions
  ADD COLUMN IF NOT EXISTS facial_verification_status text DEFAULT 'verified',
  ADD COLUMN IF NOT EXISTS facial_match_confidence numeric DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS completed_reps_or_duration text,
  ADD COLUMN IF NOT EXISTS computed_score integer,
  ADD COLUMN IF NOT EXISTS assessment_data jsonb DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.submissions.facial_verification_status IS
  'Identity verification outcome: verified, failed, or bypassed_review.';
COMMENT ON COLUMN public.submissions.facial_match_confidence IS
  'Biometric match confidence percentage (0-100%) against enrolled profile embedding.';

-- 4. Update `exercise_type` CHECK constraints on `public.activities` and `public.submissions`
--    to allow all 9 supported MediaPipe exercises.
DO $$
DECLARE
  c_name text;
BEGIN
  -- 4a. Drop any existing exercise_type CHECK constraints on public.activities
  IF to_regclass('public.activities') IS NOT NULL THEN
    FOR c_name IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public'
        AND rel.relname = 'activities'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) ILIKE '%exercise_type%'
    LOOP
      EXECUTE format('ALTER TABLE public.activities DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;

    ALTER TABLE public.activities
      ADD CONSTRAINT activities_exercise_type_check
      CHECK (
        exercise_type IN (
          'Squat',
          'Push-up',
          'Jumping Jack',
          'Lunges',
          'Plank',
          'Sit-ups',
          'High Knees',
          'Standing Crunches',
          'Wall Sit'
        )
      );
  END IF;

  -- 4b. Drop any existing exercise_type CHECK constraints on public.submissions
  IF to_regclass('public.submissions') IS NOT NULL THEN
    FOR c_name IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public'
        AND rel.relname = 'submissions'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) ILIKE '%exercise_type%'
    LOOP
      EXECUTE format('ALTER TABLE public.submissions DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;

    ALTER TABLE public.submissions
      ADD CONSTRAINT submissions_exercise_type_check
      CHECK (
        exercise_type IN (
          'Squat',
          'Push-up',
          'Jumping Jack',
          'Lunges',
          'Plank',
          'Sit-ups',
          'High Knees',
          'Standing Crunches',
          'Wall Sit'
        )
      );
  END IF;
END $$;

-- 5. Immediately reload PostgREST schema cache so newly added columns take effect right away
NOTIFY pgrst, 'reload schema';
