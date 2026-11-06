-- =============================================================================
-- PEMotion Phase 4 Migration 02: Admin Account Approvals & Dynamic Activity Rubrics
-- Author: Senior Software Engineer & System Analyst (PEMotion CvSU-CCAT Campus)
-- Date: 2026-11-06
-- Description:
--   1. Adds approval_status column to public.profiles ('pending' | 'approved' | 'rejected').
--   2. Auto-approves existing faculty and administrators.
--   3. Updates handle_new_auth_user() trigger to set approval_status upon registration.
--   4. Adds rubric jsonb column to public.activities for custom assessment weights.
--   5. Implements RLS policies for administrative approval management.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ADD APPROVAL STATUS TO PROFILES
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists approval_status text not null default 'pending'
  check (approval_status in ('pending', 'approved', 'rejected'));

create index if not exists idx_profiles_approval_status
  on public.profiles(approval_status);

-- Auto-approve pre-authorized administrators and existing faculty
update public.profiles
   set approval_status = 'approved'
 where role in ('admin', 'teacher');

-- -----------------------------------------------------------------------------
-- 2. ADD ACTIVITY RUBRIC COLUMN TO ACTIVITIES
-- -----------------------------------------------------------------------------
alter table public.activities
  add column if not exists rubric jsonb not null default '{
    "completionWeight": 70,
    "formWeight": 30,
    "minFormThreshold": 60,
    "presetName": "Balanced (70/30)"
  }'::jsonb;

-- -----------------------------------------------------------------------------
-- 3. TRIGGER UPDATE: handle_new_auth_user() WITH APPROVAL WORKFLOW
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  normalized_email text;
  assigned_role text;
  assigned_approval text;
  assigned_admin_id text;
  assigned_instructor_id text;
  assigned_department text;
  assigned_full_name text;
  first_n text;
  middle_n text;
  last_n text;
  meta_full_name text;
  meta_student_no text;
  meta_section text;
  default_class_id uuid;
begin
  normalized_email := lower(trim(new.email));

  first_n := trim(coalesce(new.raw_user_meta_data->>'first_name', ''));
  middle_n := trim(coalesce(new.raw_user_meta_data->>'middle_name', ''));
  last_n := trim(coalesce(new.raw_user_meta_data->>'last_name', ''));
  meta_full_name := trim(coalesce(new.raw_user_meta_data->>'full_name', ''));

  if first_n <> '' and last_n <> '' then
    if middle_n <> '' then
      if length(middle_n) = 1 then
        assigned_full_name := first_n || ' ' || middle_n || '. ' || last_n;
      else
        assigned_full_name := first_n || ' ' || middle_n || ' ' || last_n;
      end if;
    else
      assigned_full_name := first_n || ' ' || last_n;
    end if;
  elsif meta_full_name <> '' then
    assigned_full_name := meta_full_name;
  else
    assigned_full_name := split_part(normalized_email, '@', 1);
  end if;

  meta_student_no := coalesce(
    new.raw_user_meta_data->>'id_number',
    new.raw_user_meta_data->>'student_number',
    null
  );
  meta_section := coalesce(new.raw_user_meta_data->>'section', 'BSIT 1A - PE 1');

  -- Role and approval resolution:
  -- 1. Check authorized_admin_emails -> Auto-approved admin
  select a.admin_id, a.department
    into assigned_admin_id, assigned_department
    from public.authorized_admin_emails a
   where lower(trim(a.email)) = normalized_email
   limit 1;

  if assigned_admin_id is not null then
    assigned_role := 'admin';
    assigned_approval := 'approved';
  else
    -- 2. Check authorized_teacher_emails -> Auto-approved teacher
    select t.instructor_id, t.department
      into assigned_instructor_id, assigned_department
      from public.authorized_teacher_emails t
     where lower(trim(t.email)) = normalized_email
     limit 1;

    if assigned_instructor_id is not null then
      assigned_role := 'teacher';
      assigned_approval := 'approved';
    else
      -- 3. Default student registration -> Pending administrator verification
      assigned_role := 'student';
      assigned_approval := 'pending';
    end if;
  end if;

  -- Insert profile
  insert into public.profiles (
    id,
    email,
    full_name,
    initials,
    role,
    approval_status,
    student_number,
    instructor_id,
    admin_id,
    program,
    section,
    department,
    campus
  ) values (
    new.id,
    normalized_email,
    assigned_full_name,
    public.compute_initials(assigned_full_name),
    assigned_role,
    assigned_approval,
    case when assigned_role = 'student' then coalesce(meta_student_no, '2026-00142') else null end,
    case when assigned_role = 'teacher' then coalesce(assigned_instructor_id, 'FAC-2026-019') else null end,
    case when assigned_role = 'admin' then coalesce(assigned_admin_id, 'ADM-2026-001') else null end,
    case when assigned_role = 'student' then 'BS Information Technology' else null end,
    case when assigned_role = 'student' then meta_section else null end,
    coalesce(assigned_department, case when assigned_role = 'admin' then 'Office of the Administrator' else 'Physical Education Department' end),
    'CvSU-CCAT Campus'
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = excluded.full_name,
    initials = excluded.initials;

  -- Enroll in default class ONLY if assigned_role is 'student' or 'teacher'
  if assigned_role in ('student', 'teacher') then
    select c.id into default_class_id
      from public.classes c
     where c.section = meta_section
     limit 1;

    if default_class_id is not null then
      insert into public.class_memberships (
        class_id,
        user_id,
        membership_role
      ) values (
        default_class_id,
        new.id,
        assigned_role
      )
      on conflict (class_id, user_id) do nothing;
    end if;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. PROFILE SECURITY TRIGGER: Prevent self-modification of approval_status
-- -----------------------------------------------------------------------------
create or replace function public.enforce_profile_update_security()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
begin
  select p.role into caller_role
    from public.profiles p
   where p.id = auth.uid();

  -- Admins can update any profile (including approval_status)
  if caller_role = 'admin' then
    return new;
  end if;

  -- Non-admins cannot alter their role
  if new.role <> old.role then
    raise exception 'Unauthorized: Self-escalation of user role is strictly prohibited.';
  end if;

  -- Non-admins cannot alter their approval_status
  if new.approval_status <> old.approval_status then
    raise exception 'Unauthorized: Only administrators can approve or reject user accounts.';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. ADMIN APPROVAL MANAGEMENT RLS POLICIES
-- -----------------------------------------------------------------------------
-- Admins can update any profile row (for approving/rejecting accounts)
create policy "Admins can update all profiles"
  on public.profiles
  for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );
