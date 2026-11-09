-- ============================================================================
-- PEMOTION — FULL SYSTEM RLS, ADMIN CLASS CREATION/UPDATE RPC & STORAGE FIX
-- Migration: 20261109000001_full_system_rls_and_storage_fix.sql
--
-- Resolves:
--   1. "failed to create class: new row violates row-level security policy
--      for table 'classes'" when an Administrator creates or edits a class.
--   2. Ensures `public.is_admin()` and `public.is_teacher_or_admin()` check
--      both `public.profiles` and pre-authorized email tables via JWT email.
--   3. Ensures `public.classes` has all required columns, drops `classes_name_key`,
--      and enforces `idx_classes_section_unique` on `lower(trim(section))`.
--   4. Provides `SECURITY DEFINER` RPCs `public.admin_create_class_section`
--      and `public.admin_update_class_section`.
--   5. Ensures the `avatars` storage bucket and storage RLS policies exist.
-- ============================================================================

-- 1. Ensure `public.classes` has all required columns and clean constraints
ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS code text NOT NULL DEFAULT 'PE 1',
  ADD COLUMN IF NOT EXISTS section text NOT NULL DEFAULT 'BSIT 1A - PE 1',
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'Physical Education Department',
  ADD COLUMN IF NOT EXISTS total_students integer NOT NULL DEFAULT 35,
  ADD COLUMN IF NOT EXISTS teacher_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS description text DEFAULT '';

ALTER TABLE public.classes
  ALTER COLUMN teacher_id DROP NOT NULL,
  ALTER COLUMN created_by DROP NOT NULL;

ALTER TABLE public.classes
  DROP CONSTRAINT IF EXISTS classes_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_section_unique
  ON public.classes (lower(trim(section)));

-- 2. Harden `public.is_admin()` and `public.is_teacher_or_admin()` (`SECURITY DEFINER`)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  )
  OR EXISTS (
    SELECT 1
    FROM public.authorized_admin_emails
    WHERE lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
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
    FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('teacher', 'admin')
  )
  OR EXISTS (
    SELECT 1
    FROM public.authorized_admin_emails
    WHERE lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  )
  OR EXISTS (
    SELECT 1
    FROM public.authorized_teacher_emails
    WHERE lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;

-- 3. Drop conflicting legacy policies on `public.classes` and create clean policies
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "classes_select_authenticated" ON public.classes;
DROP POLICY IF EXISTS "classes_select_enrolled_or_staff" ON public.classes;
DROP POLICY IF EXISTS "classes_insert_teacher" ON public.classes;
DROP POLICY IF EXISTS "classes_update_teacher" ON public.classes;
DROP POLICY IF EXISTS "classes_insert_staff" ON public.classes;
DROP POLICY IF EXISTS "classes_update_staff" ON public.classes;
DROP POLICY IF EXISTS "classes_delete_staff" ON public.classes;
DROP POLICY IF EXISTS "classes_all_admin" ON public.classes;
DROP POLICY IF EXISTS "Classes are viewable by everyone" ON public.classes;
DROP POLICY IF EXISTS "Teachers and admins can insert classes" ON public.classes;
DROP POLICY IF EXISTS "Teachers and admins can update classes" ON public.classes;

-- All authenticated users can view classes
CREATE POLICY "classes_select_authenticated"
  ON public.classes
  FOR SELECT
  TO authenticated
  USING (true);

-- Administrators and Teachers have full INSERT, UPDATE, and DELETE privileges
CREATE POLICY "classes_insert_staff"
  ON public.classes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR public.is_teacher_or_admin()
    OR created_by = auth.uid()
  );

CREATE POLICY "classes_update_staff"
  ON public.classes
  FOR UPDATE
  TO authenticated
  USING (
    public.is_admin()
    OR public.is_teacher_or_admin()
    OR teacher_id = auth.uid()
    OR created_by = auth.uid()
  )
  WITH CHECK (
    public.is_admin()
    OR public.is_teacher_or_admin()
    OR teacher_id = auth.uid()
    OR created_by = auth.uid()
  );

CREATE POLICY "classes_delete_staff"
  ON public.classes
  FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR public.is_teacher_or_admin()
  );

-- 4. Create `SECURITY DEFINER` RPC `public.admin_create_class_section`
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
  v_caller_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_is_authorized boolean := false;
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

  SELECT (
    public.is_admin()
    OR public.is_teacher_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = v_caller_id AND role IN ('admin', 'teacher')
    )
    OR EXISTS (
      SELECT 1 FROM public.authorized_admin_emails
      WHERE lower(trim(email)) = v_caller_email
    )
    OR EXISTS (
      SELECT 1 FROM public.authorized_teacher_emails
      WHERE lower(trim(email)) = v_caller_email
    )
  ) INTO v_is_authorized;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Only authorized administrators or instructors can create class sections.'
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

GRANT EXECUTE ON FUNCTION public.admin_create_class_section(text, text, text, text, integer, text) TO authenticated;

-- 5. Create `SECURITY DEFINER` RPC `public.admin_update_class_section`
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
  v_caller_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_is_authorized boolean := false;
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

  SELECT (
    public.is_admin()
    OR public.is_teacher_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = v_caller_id AND role IN ('admin', 'teacher')
    )
    OR EXISTS (
      SELECT 1 FROM public.authorized_admin_emails
      WHERE lower(trim(email)) = v_caller_email
    )
    OR EXISTS (
      SELECT 1 FROM public.authorized_teacher_emails
      WHERE lower(trim(email)) = v_caller_email
    )
  ) INTO v_is_authorized;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'Only authorized administrators or instructors can update class sections.'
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

GRANT EXECUTE ON FUNCTION public.admin_update_class_section(uuid, text, text, text, text, text) TO authenticated;

-- 6. Ensure `avatars` Storage Bucket and Storage RLS Policies Exist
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
CREATE POLICY "Avatar images are publicly accessible"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Users can upload their own avatar" ON storage.objects;
CREATE POLICY "Users can upload their own avatar"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update their own avatar" ON storage.objects;
CREATE POLICY "Users can update their own avatar"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete their own avatar" ON storage.objects;
CREATE POLICY "Users can delete their own avatar"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
