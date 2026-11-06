-- =============================================================================
-- PEMotion Phase 4 Migration: Complete 3-Role Ecosystem (Admin, Teacher, Student)
-- Author: Senior Software Engineer & System Analyst (PEMotion CvSU-CCAT Campus)
-- Date: 2026-11-07
-- Description:
--   1. Enforces strict 3-role constraint: 'student', 'teacher', 'admin'.
--   2. Pre-authorization registry: authorized_admin_emails & authorized_teacher_emails.
--   3. 3-tier role resolution in handle_new_auth_user() (Admin -> Teacher -> Student).
--   4. Non-recursive security definer helpers: is_admin(), is_teacher_or_admin().
--   5. Comprehensive RLS policies for profiles, classes, activities, submissions.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SECURITY DEFINER HELPER FUNCTIONS (Non-recursive)
-- -----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.is_teacher_or_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('teacher', 'admin')
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. PRE-AUTHORIZATION REGISTRIES
-- -----------------------------------------------------------------------------
create table if not exists public.authorized_admin_emails (
  email text primary key,
  admin_id text not null unique,
  department text not null default 'Office of the Administrator',
  added_at timestamptz not null default now()
);

alter table public.authorized_admin_emails enable row level security;
grant select, insert, update, delete on public.authorized_admin_emails to authenticated;

drop policy if exists "Admins can view authorized admin emails" on public.authorized_admin_emails;
drop policy if exists "Admins can manage authorized admin emails" on public.authorized_admin_emails;

create policy "Admins can manage authorized admin emails"
  on public.authorized_admin_emails
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.authorized_teacher_emails (
  email text primary key,
  instructor_id text not null unique,
  department text not null default 'Physical Education Department',
  added_at timestamptz not null default now()
);

alter table public.authorized_teacher_emails enable row level security;
grant select, insert, update, delete on public.authorized_teacher_emails to authenticated;

drop policy if exists "Admins can view authorized teacher emails" on public.authorized_teacher_emails;
drop policy if exists "Admins can manage authorized teacher emails" on public.authorized_teacher_emails;

create policy "Admins can manage authorized teacher emails"
  on public.authorized_teacher_emails
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Seed initial administrative accounts
insert into public.authorized_admin_emails (email, admin_id, department)
values
  ('admin@cvsu.edu.ph', 'ADM-2026-001', 'Office of the Administrator'),
  ('head.pe@cvsu.edu.ph', 'ADM-2026-002', 'Physical Education Department Administration')
on conflict (email) do nothing;

-- -----------------------------------------------------------------------------
-- 3. PROFILES SCHEMA CONSTRAINTS & COLUMNS
-- -----------------------------------------------------------------------------
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('student', 'teacher', 'admin'));

alter table public.profiles
  add column if not exists admin_id text;

alter table public.profiles
  add column if not exists instructor_id text;

alter table public.profiles
  add column if not exists student_number text;

alter table public.profiles
  add column if not exists approval_status text not null default 'pending'
  check (approval_status in ('pending', 'approved', 'rejected'));

create index if not exists idx_profiles_role_3way
  on public.profiles(role);

create index if not exists idx_profiles_approval_status
  on public.profiles(approval_status);

-- Auto-approve pre-existing faculty and administrators
update public.profiles
   set approval_status = 'approved'
 where role in ('admin', 'teacher');

-- -----------------------------------------------------------------------------
-- 4. 3-TIER AUTH TRIGGER: handle_new_auth_user()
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

  -- Tier 1: Check authorized_admin_emails -> Auto-approved Administrator
  select a.admin_id, a.department
    into assigned_admin_id, assigned_department
    from public.authorized_admin_emails a
   where lower(trim(a.email)) = normalized_email
   limit 1;

  if assigned_admin_id is not null then
    assigned_role := 'admin';
    assigned_approval := 'approved';
  else
    -- Tier 2: Check authorized_teacher_emails -> Auto-approved PE Teacher
    select t.instructor_id, t.department
      into assigned_instructor_id, assigned_department
      from public.authorized_teacher_emails t
     where lower(trim(t.email)) = normalized_email
     limit 1;

    if assigned_instructor_id is not null then
      assigned_role := 'teacher';
      assigned_approval := 'approved';
    else
      -- Tier 3: Default public registration -> Pending Student
      assigned_role := 'student';
      assigned_approval := 'pending';
    end if;
  end if;

  -- Upsert profile record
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

  -- Default class cohort enrollment (Student and Teacher only)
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
-- 5. PROFILE UPDATE SECURITY TRIGGER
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

  -- Administrators can manage any profile
  if caller_role = 'admin' then
    return new;
  end if;

  -- Non-admins cannot alter their assigned role
  if new.role <> old.role then
    raise exception 'Unauthorized: Self-escalation of user role is strictly prohibited.';
  end if;

  -- Non-admins cannot alter their approval status
  if new.approval_status <> old.approval_status then
    raise exception 'Unauthorized: Only campus administrators can approve or reject user accounts.';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. NON-RECURSIVE ROW LEVEL SECURITY POLICIES
-- -----------------------------------------------------------------------------
-- Profiles policies
drop policy if exists "Admins can view all profiles" on public.profiles;
drop policy if exists "Admins can update all profiles" on public.profiles;

create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.is_admin());

create policy "Admins can update all profiles"
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

-- Classes policies
drop policy if exists "Admins can manage all classes" on public.classes;

create policy "Admins can manage all classes"
  on public.classes for all
  using (public.is_admin())
  with check (public.is_admin());

-- Activities policies
drop policy if exists "Admins can view all activities" on public.activities;

create policy "Admins can view all activities"
  on public.activities for select
  using (public.is_admin());

-- Submissions policies
drop policy if exists "Admins can view all submissions" on public.submissions;

create policy "Admins can view all submissions"
  on public.submissions for select
  using (public.is_admin());
