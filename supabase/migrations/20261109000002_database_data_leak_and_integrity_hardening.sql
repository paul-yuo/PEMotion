-- ============================================================================
-- PEMOTION — DATABASE DATA LEAK, RLS, TRIGGER, STORAGE & INTEGRITY HARDENING
-- Migration: 20261109000002_database_data_leak_and_integrity_hardening.sql
--
-- Enforces 5 database-level security and referential integrity protections:
--   1. Hardens `avatars` storage bucket (5 MB limit, MIME whitelist) and
--      enforces folder-ownership RLS (`(storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()`).
--   2. Restores strict column-level tamper protection in
--      `public.enforce_profile_update_security()` (`BEFORE UPDATE ON public.profiles`).
--   3. Tightens teacher ownership checks in `public.is_teacher_for_class_or_section`
--      and restricts `public.activities` `UPDATE` and `DELETE` to the creator or admin.
--   4. Auto-syncs `public.class_memberships` when `profiles.section` changes and
--      cascades `public.classes.section` renames to `profiles`, `activities`, and `submissions`.
--   5. Adds `submissions_telemetry_size_check` (64 KB max) on `public.submissions`.
-- ============================================================================

-- ============================================================================
-- 1. HARDEN STORAGE BUCKET & FOLDER OWNERSHIP RLS (`storage.buckets` & `storage.objects`)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS "Avatar images are publicly accessible" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can read avatars" ON storage.objects;
CREATE POLICY "Avatar images are publicly accessible"
  ON storage.objects
  FOR SELECT
  TO authenticated, anon
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload their own avatar" ON storage.objects;
CREATE POLICY "Users can upload their own avatar"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Users can update their own avatar" ON storage.objects;
CREATE POLICY "Users can update their own avatar"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Users can delete their own avatar" ON storage.objects;
CREATE POLICY "Users can delete their own avatar"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- ============================================================================
-- 2. RESTORE STRICT COLUMN-LEVEL TAMPER PROTECTION IN `public.enforce_profile_update_security()`
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_profile_update_security()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow all updates when executed by service_role/SQL Editor (`auth.uid() IS NULL`) or by an Administrator
  IF auth.uid() IS NULL OR public.is_admin() THEN
    new.updated_at := now();
    RETURN new;
  END IF;

  -- Non-admin updating own profile row: block tamper attempts on privileged/institutional columns
  IF new.id <> old.id
     OR new.role <> old.role
     OR new.approval_status <> old.approval_status
     OR lower(new.email) <> lower(old.email)
     OR coalesce(new.admin_id, '') <> coalesce(old.admin_id, '')
     OR coalesce(new.instructor_id, '') <> coalesce(old.instructor_id, '')
     OR coalesce(new.student_number, '') <> coalesce(old.student_number, '')
     OR coalesce(new.section, '') <> coalesce(old.section, '') THEN
    RAISE EXCEPTION 'Unauthorized: Non-administrator accounts cannot modify role, approval_status, email, institutional ID numbers, or assigned section.'
      USING ERRCODE = '42501';
  END IF;

  new.updated_at := now();
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_security ON public.profiles;
CREATE TRIGGER trg_profiles_security
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_update_security();

-- ============================================================================
-- 3. FIX TEACHER OWNERSHIP CHECK & ACTIVITY MUTATION POLICIES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_teacher_for_class_or_section(
  target_class_id uuid,
  target_section text
)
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
      AND p.role = 'teacher'
      AND p.approval_status = 'approved'
      AND (
        EXISTS (
          SELECT 1
          FROM public.class_memberships cm
          WHERE cm.user_id = auth.uid()
            AND cm.membership_role = 'teacher'
            AND cm.class_id = target_class_id
        )
        OR EXISTS (
          SELECT 1
          FROM public.classes c
          WHERE (
            c.id = target_class_id
            OR lower(trim(c.section)) = lower(trim(coalesce(target_section, '')))
            OR lower(trim(c.name)) = lower(trim(coalesce(target_section, '')))
          )
          AND (
            c.teacher_id = auth.uid()
            OR c.created_by = auth.uid()
            OR c.teacher_id IS NULL
          )
        )
      )
  );
$$;

-- Tighten `public.activities` UPDATE and DELETE policies so only the activity creator
-- (`created_by = auth.uid()`) or an administrator (`public.is_admin()`) can modify or delete an activity
DROP POLICY IF EXISTS "Teachers can update their own or class activities" ON public.activities;
DROP POLICY IF EXISTS "Teachers can update their own activities" ON public.activities;
CREATE POLICY "Teachers can update their own activities"
  ON public.activities
  FOR UPDATE
  TO authenticated
  USING (
    public.is_approved_user()
    AND (
      public.is_admin()
      OR (
        public.get_current_user_role() = 'teacher'
        AND created_by = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.is_approved_user()
    AND (
      public.is_admin()
      OR (
        public.get_current_user_role() = 'teacher'
        AND created_by = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Teachers can delete their own activities" ON public.activities;
CREATE POLICY "Teachers can delete their own activities"
  ON public.activities
  FOR DELETE
  TO authenticated
  USING (
    public.is_approved_user()
    AND (
      public.is_admin()
      OR (
        public.get_current_user_role() = 'teacher'
        AND created_by = auth.uid()
      )
    )
  );

-- Also tighten `public.activities` SELECT so students only read activities matching their current `profiles.section`
DROP POLICY IF EXISTS "Students and teachers can read authorized class activities" ON public.activities;
CREATE POLICY "Students and teachers can read authorized class activities"
  ON public.activities
  FOR SELECT
  TO authenticated
  USING (
    public.is_approved_user()
    AND (
      public.is_admin()
      OR public.get_current_user_role() = 'teacher'
      OR created_by = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.role = 'student'
          AND lower(trim(coalesce(p.section, ''))) = lower(trim(coalesce(public.activities.section, '')))
      )
    )
  );

-- ============================================================================
-- 4. AUTO-SYNC `class_memberships` ON `profiles.section` CHANGE & CASCADE CLASS SECTION RENAMES
-- ============================================================================
CREATE OR REPLACE FUNCTION public.sync_profile_section_and_role_to_memberships()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_class_id uuid;
BEGIN
  -- 1. Keep membership_role in sync when role changes
  IF new.role IS DISTINCT FROM old.role THEN
    UPDATE public.class_memberships
    SET membership_role = new.role
    WHERE user_id = new.id;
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

-- Keep legacy function alias updated as well
CREATE OR REPLACE FUNCTION public.sync_profile_role_to_memberships()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.sync_profile_section_and_role_to_memberships();
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_profile_role_to_memberships ON public.profiles;
DROP TRIGGER IF EXISTS trg_sync_profile_section_and_role_to_memberships ON public.profiles;
CREATE TRIGGER trg_sync_profile_section_and_role_to_memberships
  AFTER UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_section_and_role_to_memberships();

-- Cascade class section renames across `profiles`, `activities`, and `submissions`
CREATE OR REPLACE FUNCTION public.cascade_class_section_rename()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF new.section IS DISTINCT FROM old.section
     AND old.section IS NOT NULL
     AND trim(old.section) <> ''
     AND new.section IS NOT NULL
     AND trim(new.section) <> '' THEN
    UPDATE public.profiles
    SET section = trim(new.section)
    WHERE lower(trim(section)) = lower(trim(old.section));

    UPDATE public.activities
    SET section = trim(new.section)
    WHERE lower(trim(section)) = lower(trim(old.section))
       OR class_id = new.id;

    UPDATE public.submissions
    SET section = trim(new.section)
    WHERE lower(trim(section)) = lower(trim(old.section));
  END IF;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS trg_cascade_class_section_rename ON public.classes;
CREATE TRIGGER trg_cascade_class_section_rename
  AFTER UPDATE OF section ON public.classes
  FOR EACH ROW
  EXECUTE FUNCTION public.cascade_class_section_rename();

-- ============================================================================
-- 5. ENFORCE JSONB TELEMETRY SIZE GUARD ON `public.submissions` (64 KB MAX)
-- ============================================================================
ALTER TABLE public.submissions
  DROP CONSTRAINT IF EXISTS submissions_telemetry_size_check;

ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_telemetry_size_check
  CHECK (
    (session_metrics IS NULL OR pg_column_size(session_metrics) <= 65536)
    AND (assessment_data IS NULL OR pg_column_size(assessment_data) <= 65536)
  ) NOT VALID;
