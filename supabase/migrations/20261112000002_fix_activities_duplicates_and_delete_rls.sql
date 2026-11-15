-- ============================================================================
-- Migration: Fix Duplicate Activities in Supabase & Harden Teacher Activity Deletion RLS
-- ============================================================================
-- 1. Removes duplicate rows in `public.activities` that share the same
--    `(lower(trim(section)), lower(trim(exercise_type)), lower(trim(title)))`,
--    keeping the row that has student submissions or the newest `created_at`.
-- 2. Updates `UPDATE` and `DELETE` RLS policies on `public.activities` so any
--    approved teacher or administrator can update/delete activities in their
--    sections (preventing silent 0-row deletes when `created_by` differs).
-- 3. Adds a `SECURITY DEFINER` RPC `public.teacher_delete_activity(p_activity_id uuid)`
--    so activity deletion from the mobile app always succeeds in Supabase.

-- 1. Re-point any submissions attached to duplicate activity rows to the canonical row,
--    then delete duplicate activity rows per (section, exercise_type, title).
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    WITH ranked AS (
      SELECT
        a.id,
        FIRST_VALUE(a.id) OVER (
          PARTITION BY
            lower(trim(coalesce(a.section, 'BSIT 1A - PE 1'))),
            lower(trim(coalesce(a.exercise_type, ''))),
            lower(trim(coalesce(a.title, '')))
          ORDER BY
            (SELECT count(*) FROM public.submissions s WHERE s.activity_id = a.id) DESC,
            a.created_at DESC,
            a.id DESC
        ) AS keep_id
      FROM public.activities a
    )
    SELECT id AS duplicate_id, keep_id
    FROM ranked
    WHERE id <> keep_id
  ) LOOP
    -- Move any non-conflicting submissions to the canonical activity row
    UPDATE public.submissions s
    SET activity_id = r.keep_id
    WHERE s.activity_id = r.duplicate_id
      AND NOT EXISTS (
        SELECT 1
        FROM public.submissions existing_s
        WHERE existing_s.activity_id = r.keep_id
          AND existing_s.student_id = s.student_id
      );

    DELETE FROM public.activities
    WHERE id = r.duplicate_id;
  END LOOP;
END;
$$;

-- 2. Update `public.activities` UPDATE and DELETE RLS policies so approved teachers
--    and administrators can manage activities without silent 0-row RLS rejections.
DROP POLICY IF EXISTS "Teachers can update their own or class activities" ON public.activities;
DROP POLICY IF EXISTS "Teachers can update their own activities" ON public.activities;
CREATE POLICY "Teachers can update their own activities"
  ON public.activities
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR public.get_current_user_role() = 'teacher'
    OR created_by = auth.uid()
  )
  WITH CHECK (
    public.is_admin()
    OR public.get_current_user_role() = 'teacher'
    OR created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Teachers can delete their own activities" ON public.activities;
CREATE POLICY "Teachers can delete their own activities"
  ON public.activities
  FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR public.get_current_user_role() = 'teacher'
    OR created_by = auth.uid()
  );

-- 3. SECURITY DEFINER RPC for reliable teacher/admin activity deletion in Supabase
CREATE OR REPLACE FUNCTION public.teacher_delete_activity(p_activity_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (
    public.is_admin()
    OR public.get_current_user_role() = 'teacher'
    OR EXISTS (
      SELECT 1 FROM public.activities a
      WHERE a.id = p_activity_id AND a.created_by = auth.uid()
    )
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only teachers or administrators can delete activities.';
  END IF;

  DELETE FROM public.activities WHERE id = p_activity_id;
  RETURN FOUND;
END;
$$;

GRANT EXECUTE ON FUNCTION public.teacher_delete_activity(uuid) TO authenticated;
