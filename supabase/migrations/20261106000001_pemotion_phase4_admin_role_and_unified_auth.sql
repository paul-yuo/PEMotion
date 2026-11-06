-- =============================================================================
-- PEMotion Phase 4 Migration 01: Administrator Role, Unified Auth, & System Policies
-- Author: Senior Software Engineer & System Analyst (PEMotion CvSU-CCAT Campus)
-- Date: 2026-11-06
-- Description:
--   1. Introduces the 3rd role: 'admin' (alongside 'student' and 'teacher').
--   2. Creates public.authorized_admin_emails for pre-authorized administrative access.
--   3. Updates public.profiles check constraint and adds admin_id column.
--   4. Updates handle_new_auth_user() to detect admin emails and assemble discrete name fields.
--   5. Implements Administrator RLS policies across profiles, classes, activities, and submissions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. AUTHORIZED ADMINISTRATOR EMAILS TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.authorized_admin_emails (
  email text primary key,
  admin_id text not null unique,
  department text not null default 'Office of the Administrator',
  added_at timestamptz not null default now()
);

alter table public.authorized_admin_emails enable row level security;

-- Only authenticated admins can view authorized admin emails
create policy "Admins can view authorized admin emails"
  on public.authorized_admin_emails
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

-- Seed initial campus administrator accounts
insert into public.authorized_admin_emails (email, admin_id, department)
values
  ('admin@cvsu.edu.ph', 'ADM-2026-001', 'Office of the Administrator'),
  ('head.pe@cvsu.edu.ph', 'ADM-2026-002', 'Physical Education Department Administration')
on conflict (email) do nothing;

-- -----------------------------------------------------------------------------
-- 2. UPDATE PROFILES CONSTRAINT FOR 3-ROLE SYSTEM
-- -----------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('student', 'teacher', 'admin'));

alter table public.profiles
  add column if not exists admin_id text;

create index if not exists idx_profiles_role_3way
  on public.profiles(role);

-- -----------------------------------------------------------------------------
-- 3. UPDATE AUTH TRIGGER: handle_new_auth_user()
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

  -- Role resolution order:
  -- 1. Check authorized_admin_emails
  select a.admin_id, a.department
    into assigned_admin_id, assigned_department
    from public.authorized_admin_emails a
   where lower(trim(a.email)) = normalized_email
   limit 1;

  if assigned_admin_id is not null then
    assigned_role := 'admin';
  else
    -- 2. Check authorized_teacher_emails
    select t.instructor_id, t.department
      into assigned_instructor_id, assigned_department
      from public.authorized_teacher_emails t
     where lower(trim(t.email)) = normalized_email
     limit 1;

    if assigned_instructor_id is not null then
      assigned_role := 'teacher';
    else
      -- 3. Default to student
      assigned_role := 'student';
    end if;
  end if;

  -- Insert profile
  insert into public.profiles (
    id,
    email,
    full_name,
    initials,
    role,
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
  -- (Preserves class_memberships constraint: membership_role in ('student', 'teacher'))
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
-- 4. PROFILE SECURITY TRIGGER: Prevent client-side role escalation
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

  -- Admins can update profiles
  if caller_role = 'admin' then
    return new;
  end if;

  -- Non-admins cannot alter their role
  if new.role <> old.role then
    raise exception 'Unauthorized: Self-escalation of user role is strictly prohibited.';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. ADMINISTRATOR ROW LEVEL SECURITY POLICIES
-- -----------------------------------------------------------------------------

-- Admin can view all profiles
create policy "Admins can view all profiles"
  on public.profiles
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

-- Admin can view and manage all classes
create policy "Admins can manage all classes"
  on public.classes
  for all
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

-- Admin can view all activities
create policy "Admins can view all activities"
  on public.activities
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

-- Admin can view all submissions for institutional oversight
create policy "Admins can view all submissions"
  on public.submissions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );
