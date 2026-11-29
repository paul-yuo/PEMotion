-- ============================================================================
-- PEMOTION — FULL SYSTEM AUDIT SECURITY, RLS, & INTEGRITY HARDENING
-- Migration: 20261127000001_audit_security_rls_and_integrity_fixes.sql
--
-- Non-destructive security and reliability fixes identified during full-stack audit:
--   1. Defines missing `public.compute_initials(text)` helper used by `handle_new_auth_user()`.
--   2. Restores `approval_status = 'approved'` enforcement inside `public.is_admin()`,
--      `public.is_teacher_or_admin()`, `admin_create_class_section()`, and `admin_update_class_section()`
--      so pending or rejected accounts cannot bypass RLS.
--   3. Closes student privilege escalation on `public.classes` (removes `OR created_by = auth.uid()`
--      from INSERT/UPDATE policies, restricts SELECT to approved users, restricts DELETE to admins).
--   4. Hardens `public.teacher_class_requests` against student email leaks and teacher self-approval:
--      - Revokes anon access, scopes SELECT to admins and the requesting teacher.
--      - Adds a unique constraint on `(teacher_email, section)` so upsert works cleanly.
--      - Adds BEFORE INSERT OR UPDATE trigger preventing non-admins from setting `status = 'approved'`.
--   5. Fixes `sync_profile_section_and_role_to_memberships()` so promoting a user to `'admin'`
--      never crashes on `class_memberships_membership_role_check`.
--   6. Adds biometric JSONB size guard (`<= 16 KB`), facial verification CHECK constraints,
--      and protects facial verification telemetry columns in `enforce_submission_security()`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DEFINE MISSING `public.compute_initials(text)` HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_initials(raw_name text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  cleaned text := trim(coalesce(raw_name, ''));
  parts text[];
BEGIN
  IF cleaned = '' THEN
    RETURN 'PE';
  END IF;

  parts := regexp_split_to_array(cleaned, '\s+');
  IF array_length(parts, 1) IS NULL OR array_length(parts, 1) = 0 THEN
    RETURN 'PE';
  ELSIF array_length(parts, 1) = 1 THEN
    RETURN upper(left(parts[1], 2));
  ELSE
    RETURN upper(left(parts[1], 1) || left(parts[array_length(parts, 1)], 1));
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.compute_initials(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.compute_initials(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. RESTORE APPROVAL ENFORCEMENT IN `is_admin()` & `is_teacher_or_admin()`
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.approval_status = 'approved'
      AND (
        p.role = 'admin'
        OR EXISTS (
          SELECT 1
          FROM public.authorized_admin_emails a
          WHERE lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
        )
      )
  )
  OR (
    NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.authorized_admin_emails a
      WHERE lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_or_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.approval_status = 'approved'
      AND (
        p.role IN ('teacher', 'admin')
        OR EXISTS (
          SELECT 1
          FROM public.authorized_admin_emails a
          WHERE lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
        )
        OR EXISTS (
          SELECT 1
          FROM public.authorized_teacher_emails t
          WHERE lower(trim(t.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
        )
      )
  )
  OR (
    NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid())
    AND (
      EXISTS (
        SELECT 1
        FROM public.authorized_admin_emails a
        WHERE lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      )
      OR EXISTS (
        SELECT 1
        FROM public.authorized_teacher_emails t
        WHERE lower(trim(t.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      )
    )
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM anon;
REVOKE ALL ON FUNCTION public.is_teacher_or_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_teacher_or_admin() TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. CLOSE STUDENT PRIVILEGE ESCALATION ON `public.classes` & HARDEN CLASS RPCs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "classes_select_authenticated" ON public.classes;
DROP POLICY IF EXISTS "Approved users can read classes" ON public.classes;
CREATE POLICY "classes_select_authenticated"
  ON public.classes
  FOR SELECT
  TO authenticated
  USING (public.is_approved_user() OR public.is_admin());

DROP POLICY IF EXISTS "classes_insert_staff" ON public.classes;
CREATE POLICY "classes_insert_staff"
  ON public.classes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR public.is_teacher_or_admin()
  );

DROP POLICY IF EXISTS "classes_update_staff" ON public.classes;
CREATE POLICY "classes_update_staff"
  ON public.classes
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR public.is_teacher_or_admin()
  )
  WITH CHECK (
    public.is_admin()
    OR public.is_teacher_or_admin()
  );

DROP POLICY IF EXISTS "classes_delete_staff" ON public.classes;
CREATE POLICY "classes_delete_staff"
  ON public.classes
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.admin_create_class_section(
  p_code text,
  p_name text,
  p_section text,
  p_department text DEFAULT 'Physical Education Department',
  p_total_students integer DEFAULT 35,
  p_description text DEFAULT NULL
)
RETURNS public.classes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_profile_exists boolean := false;
  v_clean_code text := upper(trim(coalesce(p_code, 'PE 1')));
  v_clean_name text := trim(coalesce(p_name, 'Movement Enhancement'));
  v_clean_section text := trim(coalesce(p_section, ''));
  v_clean_dept text := trim(coalesce(NULLIF(trim(p_department), ''), 'Physical Education Department'));
  v_clean_desc text := coalesce(p_description, v_clean_code || ' — ' || v_clean_dept);
  v_result public.classes;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to create a class section.'
      USING ERRCODE = '42501';
  END IF;

  IF v_clean_section = '' THEN
    RAISE EXCEPTION 'Section designation is required (e.g. BSIT 1A - PE 1).'
      USING ERRCODE = '22023';
  END IF;

  IF NOT (public.is_admin() OR public.is_teacher_or_admin()) THEN
    RAISE EXCEPTION 'Only approved administrators or instructors can create class sections.'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE lower(trim(c.section)) = lower(v_clean_section)
  ) THEN
    RAISE EXCEPTION 'Class section "%" already exists.', v_clean_section
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_caller_id
  ) INTO v_profile_exists;

  INSERT INTO public.classes (
    code,
    name,
    section,
    department,
    total_students,
    description,
    created_by
  )
  VALUES (
    v_clean_code,
    v_clean_name,
    v_clean_section,
    v_clean_dept,
    coalesce(p_total_students, 35),
    v_clean_desc,
    CASE WHEN v_profile_exists THEN v_caller_id ELSE NULL END
  )
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_class_section(
  p_class_id uuid,
  p_code text,
  p_name text,
  p_section text,
  p_department text DEFAULT 'Physical Education Department',
  p_previous_section text DEFAULT NULL
)
RETURNS public.classes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_clean_code text := upper(trim(coalesce(p_code, 'PE 1')));
  v_clean_name text := trim(coalesce(p_name, 'Movement Enhancement'));
  v_clean_section text := trim(coalesce(p_section, ''));
  v_clean_dept text := trim(coalesce(NULLIF(trim(p_department), ''), 'Physical Education Department'));
  v_result public.classes;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to update a class section.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT (public.is_admin() OR public.is_teacher_or_admin()) THEN
    RAISE EXCEPTION 'Only approved administrators or instructors can update class sections.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.classes
  SET
    code = v_clean_code,
    name = v_clean_name,
    section = v_clean_section,
    department = v_clean_dept,
    description = v_clean_code || ' — ' || v_clean_dept
  WHERE id = p_class_id
  RETURNING * INTO v_result;

  IF v_result.id IS NULL THEN
    RAISE EXCEPTION 'Class section not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF p_previous_section IS NOT NULL AND trim(p_previous_section) <> '' AND trim(p_previous_section) <> v_clean_section THEN
    UPDATE public.profiles
    SET section = v_clean_section
    WHERE trim(section) = trim(p_previous_section);

    UPDATE public.activities
    SET section = v_clean_section
    WHERE trim(section) = trim(p_previous_section);
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_class_section(text, text, text, text, integer, text) FROM anon;
REVOKE ALL ON FUNCTION public.admin_update_class_section(uuid, text, text, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_create_class_section(text, text, text, text, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_class_section(uuid, text, text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. HARDEN `public.teacher_class_requests` (ANTI-SELF-APPROVAL, NO EMAIL LEAK, UPSERT FIX)
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.teacher_class_requests FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.teacher_class_requests TO authenticated;

-- Normalize existing rows before adding standard unique constraint for upsert compatibility
UPDATE public.teacher_class_requests
SET
  teacher_email = lower(trim(teacher_email)),
  section = trim(section)
WHERE teacher_email <> lower(trim(teacher_email))
   OR section <> trim(section);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'teacher_class_requests_email_section_key'
      AND conrelid = 'public.teacher_class_requests'::regclass
  ) THEN
    ALTER TABLE public.teacher_class_requests
      ADD CONSTRAINT teacher_class_requests_email_section_key
      UNIQUE (teacher_email, section);
  END IF;
END;
$$;

-- Trigger preventing non-admin self-approval on `teacher_class_requests`
CREATE OR REPLACE FUNCTION public.enforce_teacher_class_request_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  new.teacher_email := lower(trim(coalesce(new.teacher_email, '')));
  new.section := trim(coalesce(new.section, ''));

  -- Allow admins and service_role/SQL editor full control
  IF auth.uid() IS NULL OR public.is_admin() THEN
    RETURN new;
  END IF;

  -- Non-admins MUST be approved teachers submitting/updating only their own pending request
  IF NOT public.is_teacher_or_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Only approved teachers or administrators can manage class access requests.'
      USING ERRCODE = '42501';
  END IF;

  IF new.status <> 'pending' THEN
    RAISE EXCEPTION 'Unauthorized: Only administrators can approve or reject teacher class access requests.'
      USING ERRCODE = '42501';
  END IF;

  new.teacher_id := auth.uid();
  new.reviewed_at := NULL;
  new.reviewed_by := NULL;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_teacher_class_requests_security ON public.teacher_class_requests;
CREATE TRIGGER trg_teacher_class_requests_security
  BEFORE INSERT OR UPDATE ON public.teacher_class_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_teacher_class_request_security();

DROP POLICY IF EXISTS "Authenticated users can read teacher class requests" ON public.teacher_class_requests;
CREATE POLICY "Authenticated users can read teacher class requests"
  ON public.teacher_class_requests
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_teacher_or_admin()
      AND (
        teacher_id = auth.uid()
        OR lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      )
    )
  );

DROP POLICY IF EXISTS "Teachers can insert own class requests" ON public.teacher_class_requests;
CREATE POLICY "Teachers can insert own class requests"
  ON public.teacher_class_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_teacher_or_admin()
      AND status = 'pending'
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
      AND (
        teacher_id = auth.uid()
        OR lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      )
    )
  );

DROP POLICY IF EXISTS "Teachers and admins can update class requests" ON public.teacher_class_requests;
CREATE POLICY "Teachers and admins can update class requests"
  ON public.teacher_class_requests
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR (
      public.is_teacher_or_admin()
      AND (
        teacher_id = auth.uid()
        OR lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      )
    )
  )
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_teacher_or_admin()
      AND status = 'pending'
      AND reviewed_by IS NULL
      AND reviewed_at IS NULL
      AND (
        teacher_id = auth.uid()
        OR lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
      )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. FIX `sync_profile_section_and_role_to_memberships()` FOR ADMIN PROMOTION
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_profile_section_and_role_to_memberships()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_class_id uuid;
BEGIN
  -- 1. Keep membership_role in sync without violating ('student', 'teacher') check constraint
  IF new.role IS DISTINCT FROM old.role THEN
    IF new.role IN ('student', 'teacher') THEN
      UPDATE public.class_memberships
      SET membership_role = new.role
      WHERE user_id = new.id;
    ELSE
      DELETE FROM public.class_memberships
      WHERE user_id = new.id;
    END IF;
  END IF;

  -- 2. When a student's section changes, remove stale section memberships and enroll in the new class
  IF new.role = 'student' AND new.section IS DISTINCT FROM old.section THEN
    IF old.section IS NOT NULL AND trim(old.section) <> '' THEN
      DELETE FROM public.class_memberships cm
      USING public.classes c
      WHERE cm.class_id = c.id
        AND cm.user_id = new.id
        AND (
          lower(trim(c.section)) = lower(trim(old.section))
          OR lower(trim(c.name)) = lower(trim(old.section))
        );
    END IF;

    IF new.section IS NOT NULL AND trim(new.section) <> '' THEN
      SELECT c.id INTO v_new_class_id
      FROM public.classes c
      WHERE lower(trim(c.section)) = lower(trim(new.section))
         OR lower(trim(c.name)) = lower(trim(new.section))
      LIMIT 1;

      IF v_new_class_id IS NOT NULL THEN
        INSERT INTO public.class_memberships (class_id, user_id, membership_role)
        VALUES (v_new_class_id, new.id, 'student')
        ON CONFLICT (class_id, user_id) DO UPDATE
        SET membership_role = 'student';
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. BIOMETRIC SIZE GUARD & SUBMISSION INTEGRITY CONSTRAINTS
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_face_embedding_size_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_face_embedding_size_check
  CHECK (
    face_embedding IS NULL
    OR (
      jsonb_typeof(face_embedding) = 'array'
      AND pg_column_size(face_embedding) <= 16384
    )
  ) NOT VALID;

ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_facial_verification_status_check;

ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_facial_verification_status_check
  CHECK (
    facial_verification_status IS NULL
    OR facial_verification_status IN ('verified', 'failed', 'bypassed_review')
  ) NOT VALID;

ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_facial_match_confidence_check;

ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_facial_match_confidence_check
  CHECK (
    facial_match_confidence IS NULL
    OR (facial_match_confidence >= 0 AND facial_match_confidence <= 100)
  ) NOT VALID;

CREATE OR REPLACE FUNCTION public.enforce_submission_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role text;
  caller_name text;
BEGIN
  caller_role := public.get_current_user_role();

  IF tg_op = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      IF caller_role <> 'student' OR new.student_id <> auth.uid() THEN
        RAISE EXCEPTION 'Only the authenticated student can insert their own exercise submission.';
      END IF;

      -- Harmonize legacy and normalized columns
      new.computed_score := coalesce(new.preliminary_score, new.computed_score);
      new.assessment_data := coalesce(new.session_metrics, new.assessment_data);

      -- Force initial grading fields to null / Pending Review on student insert
      new.status := 'Pending Review';
      new.final_grade := NULL;
      new.teacher_feedback := NULL;
      new.graded_by := NULL;
      new.graded_by_name := NULL;
      new.graded_at := NULL;
    END IF;
    RETURN new;
  END IF;

  IF tg_op = 'UPDATE' THEN
    IF auth.uid() IS NOT NULL THEN
      IF caller_role = 'student' THEN
        IF old.student_id <> auth.uid() THEN
          RAISE EXCEPTION 'Students can only update their own submissions.';
        END IF;
        IF old.status = 'Graded' THEN
          RAISE EXCEPTION 'Cannot overwrite a submission after it has been graded and approved by a teacher.';
        END IF;
        IF new.status <> 'Pending Review'
           OR new.final_grade IS NOT NULL
           OR new.teacher_feedback IS NOT NULL
           OR new.graded_by IS NOT NULL THEN
          RAISE EXCEPTION 'Unauthorized: Students cannot set or modify teacher grades or approval status.';
        END IF;
        new.computed_score := coalesce(new.preliminary_score, new.computed_score);
        new.assessment_data := coalesce(new.session_metrics, new.assessment_data);
      ELSIF caller_role = 'teacher' THEN
        -- Teachers cannot alter the student's recorded pose telemetry or biometric verification audit
        IF new.student_id <> old.student_id
           OR new.activity_id <> old.activity_id
           OR coalesce(new.preliminary_score, new.computed_score) <> coalesce(old.preliminary_score, old.computed_score)
           OR new.completed_reps_or_duration <> old.completed_reps_or_duration
           OR coalesce(new.facial_verification_status, '') <> coalesce(old.facial_verification_status, '')
           OR coalesce(new.facial_match_confidence, -1) <> coalesce(old.facial_match_confidence, -1) THEN
          RAISE EXCEPTION 'Teachers cannot alter the student''s recorded pose assessment or biometric verification telemetry.';
        END IF;
        SELECT full_name INTO caller_name FROM public.profiles WHERE id = auth.uid();
        new.graded_by := auth.uid();
        new.graded_by_name := coalesce(caller_name, new.graded_by_name, 'Instructor');
        new.graded_at := now();
        new.status := 'Graded';
      ELSE
        RAISE EXCEPTION 'Unauthorized role for submission update.';
      END IF;
    END IF;
    new.updated_at := now();
    RETURN new;
  END IF;

  RETURN new;
END;
$$;
