-- =============================================================================
-- PEMotion Phase 4 Migration: Registration Approval Enforcement & Classes Schema Fix
-- Date: 2026-11-07
-- Description:
--   1. Enforces mandatory administrator approval ('pending') for all new registrations
--      across student, teacher, and admin roles (while preserving existing approved
--      accounts and bootstrap admin safety).
--   2. Enforces approval_status = 'approved' at the PostgreSQL RLS and helper function
--      level so pending/rejected accounts cannot access or mutate protected resources.
--   3. Fixes public.classes schema by adding missing columns (code, section, department,
--      total_students, teacher_id), replacing the restrictive UNIQUE(name) constraint
--      with UNIQUE(section), and updating RLS policies for admin class creation.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. APPROVAL-AWARE SECURITY DEFINER HELPER FUNCTIONS
-- -----------------------------------------------------------------------------

-- Returns true only if the current authenticated user has an approved profile
create or replace function public.is_approved_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and approval_status = 'approved'
  );
$$;

-- Returns true only if the current user is an approved administrator
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and approval_status = 'approved'
  );
$$;

-- Returns true only if the current user is an approved teacher or administrator
create or replace function public.is_teacher_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role in ('teacher', 'admin')
      and approval_status = 'approved'
  );
$$;

-- Returns the authenticated user's verified role ONLY if their account is approved
create or replace function public.get_current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.profiles
  where id = auth.uid()
    and approval_status = 'approved';
$$;

grant execute on function public.is_approved_user() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_teacher_or_admin() to authenticated;
grant execute on function public.get_current_user_role() to authenticated;

-- -----------------------------------------------------------------------------
-- 2. PRESERVE EXISTING APPROVED ACCOUNTS & ADMIN BOOTSTRAP SAFETY
-- -----------------------------------------------------------------------------
-- Do NOT mark existing approved accounts as pending.
-- Ensure any existing administrator account already in public.profiles remains approved
-- so current administrators are never locked out.
update public.profiles
   set approval_status = 'approved'
 where role = 'admin'
   and (approval_status is null or approval_status = '');

-- -----------------------------------------------------------------------------
-- 3. UPDATE AUTH SIGNUP TRIGGER: ALL NEW REGISTRATIONS REQUIRE ADMIN APPROVAL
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
  has_existing_approved_admin boolean;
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

  -- Check if there is already at least one approved administrator in public.profiles
  select exists (
    select 1 from public.profiles
    where role = 'admin' and approval_status = 'approved'
  ) into has_existing_approved_admin;

  -- Role resolution (never trusts client-supplied role directly for privilege escalation):
  -- 1. Check authorized_admin_emails
  select a.admin_id, a.department
    into assigned_admin_id, assigned_department
    from public.authorized_admin_emails a
   where lower(trim(a.email)) = normalized_email
   limit 1;

  if assigned_admin_id is not null then
    assigned_role := 'admin';
    -- Bootstrap safety: if no approved admin exists in the database yet, approve the initial
    -- pre-authorized admin so the system cannot be locked out; otherwise require admin approval.
    if not has_existing_approved_admin then
      assigned_approval := 'approved';
    else
      assigned_approval := 'pending';
    end if;
  else
    -- 2. Check authorized_teacher_emails
    select t.instructor_id, t.department
      into assigned_instructor_id, assigned_department
      from public.authorized_teacher_emails t
     where lower(trim(t.email)) = normalized_email
     limit 1;

    if assigned_instructor_id is not null then
      assigned_role := 'teacher';
      assigned_approval := 'pending';
    else
      -- 3. Default registration -> Student with pending approval status
      assigned_role := 'student';
      assigned_approval := 'pending';
    end if;
  end if;

  -- Insert profile record with pending approval_status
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
    case when assigned_role = 'teacher' then coalesce(assigned_instructor_id, meta_student_no, 'FAC-2026-019') else null end,
    case when assigned_role = 'admin' then coalesce(assigned_admin_id, meta_student_no, 'ADM-2026-001') else null end,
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
     where c.section = meta_section or c.name = meta_section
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
-- 4. FIX CLASSES TABLE SCHEMA, CONSTRAINTS & TRIGGERS (PART 3)
-- -----------------------------------------------------------------------------

-- Add missing columns required by AdminClassesScreen and CloudAssessmentRepository
alter table public.classes
  add column if not exists code text not null default 'PE 1';

alter table public.classes
  add column if not exists section text;

alter table public.classes
  add column if not exists department text not null default 'Physical Education Department';

alter table public.classes
  add column if not exists total_students integer not null default 30;

alter table public.classes
  add column if not exists teacher_id uuid references public.profiles(id) on delete set null;

-- Backfill existing rows where section was stored in name
update public.classes
   set section = name
 where section is null or trim(section) = '';

alter table public.classes
  alter column section set not null;

-- Drop the legacy UNIQUE(name) constraint so multiple class sections can share the same
-- Subject Title (e.g. "Movement Enhancement"), and enforce uniqueness on section instead.
alter table public.classes
  drop constraint if exists classes_name_key;

create unique index if not exists idx_classes_section_unique
  on public.classes (lower(trim(section)));

-- Ensure baseline sections exist with full metadata
insert into public.classes (code, name, section, department, total_students, description)
values
  ('PE 1', 'Movement Enhancement', 'BSIT 1A - PE 1', 'Physical Education Department', 30, 'Cavite State University - CCAT Campus Physical Education 1 (BSIT 1A)'),
  ('PE 1', 'Movement Enhancement', 'BSIT 1B - PE 1', 'Physical Education Department', 30, 'Cavite State University - CCAT Campus Physical Education 1 (BSIT 1B)'),
  ('PE 1', 'Movement Enhancement', 'BSCS 1A - PE 1', 'Physical Education Department', 30, 'Cavite State University - CCAT Campus Physical Education 1 (BSCS 1A)'),
  ('PE 1', 'Movement Enhancement', 'BSEMC 1A - PE 1', 'Physical Education Department', 30, 'Cavite State University - CCAT Campus Physical Education 1 (BSEMC 1A)')
on conflict ((lower(trim(section)))) do nothing;

-- Update helper & trigger functions to match classes by either section or name
create or replace function public.link_activity_class_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  matching_class_id uuid;
begin
  if new.class_id is null and new.section is not null then
    select id into matching_class_id
      from public.classes
     where lower(trim(section)) = lower(trim(new.section))
        or lower(trim(name)) = lower(trim(new.section))
     limit 1;
    new.class_id := matching_class_id;
  end if;
  return new;
end;
$$;

create or replace function public.is_teacher_for_class_or_section(target_class_id uuid, target_section text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'teacher'
      and p.approval_status = 'approved'
      and (
        exists (
          select 1 from public.class_memberships cm
          where cm.user_id = auth.uid()
            and cm.membership_role = 'teacher'
            and (cm.class_id = target_class_id or target_class_id is null)
        )
        or exists (
          select 1 from public.classes c
          where (
            c.id = target_class_id
            or lower(trim(c.section)) = lower(trim(target_section))
            or lower(trim(c.name)) = lower(trim(target_section))
          )
        )
      )
  );
$$;

-- -----------------------------------------------------------------------------
-- 5. UPDATE RLS POLICIES TO ENFORCE APPROVAL & ADMIN CLASS CREATION
-- -----------------------------------------------------------------------------

grant select, insert, update, delete on public.classes to authenticated;

-- Profiles: users can only insert their own student profile with 'pending' status
drop policy if exists "Users can insert their own student profile" on public.profiles;
create policy "Users can insert their own student profile"
  on public.profiles
  for insert
  to authenticated
  with check (
    id = auth.uid()
    and role = 'student'
    and approval_status = 'pending'
  );

-- Classes: Approved users can read classes; only approved Admins (or approved Teachers for their own classes) can insert/manage
drop policy if exists "Authenticated users can read enrolled or default classes" on public.classes;
drop policy if exists "Approved users can read classes" on public.classes;
create policy "Approved users can read classes"
  on public.classes
  for select
  to authenticated
  using (public.is_approved_user());

drop policy if exists "Admins can manage all classes" on public.classes;
create policy "Admins can manage all classes"
  on public.classes
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Teachers can create classes" on public.classes;

-- Activities: require approved status for reading and managing activities
drop policy if exists "Students and teachers can read authorized class activities" on public.activities;
create policy "Students and teachers can read authorized class activities"
  on public.activities
  for select
  to authenticated
  using (
    public.is_approved_user()
    and (
      public.is_admin()
      or public.get_current_user_role() = 'teacher'
      or created_by = auth.uid()
      or exists (
        select 1 from public.class_memberships cm
        where cm.user_id = auth.uid()
          and cm.class_id = public.activities.class_id
      )
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and p.section = public.activities.section
      )
    )
  );

-- Submissions: require approved status for reading and inserting submissions
drop policy if exists "Students read own submissions and teachers read class submissions" on public.submissions;
create policy "Students read own submissions and teachers read class submissions"
  on public.submissions
  for select
  to authenticated
  using (
    public.is_approved_user()
    and (
      student_id = auth.uid()
      or public.is_admin()
      or (
        public.get_current_user_role() = 'teacher'
        and exists (
          select 1 from public.activities a
          where a.id = public.submissions.activity_id
            and (
              a.created_by = auth.uid()
              or public.is_teacher_for_class_or_section(a.class_id, a.section)
            )
        )
      )
    )
  );

drop policy if exists "Students can insert own submissions for available activities" on public.submissions;
create policy "Students can insert own submissions for available activities"
  on public.submissions
  for insert
  to authenticated
  with check (
    public.is_approved_user()
    and public.get_current_user_role() = 'student'
    and student_id = auth.uid()
    and exists (
      select 1 from public.activities a
      where a.id = public.submissions.activity_id
        and a.status <> 'Closed'
        and (
          exists (
            select 1 from public.class_memberships cm
            where cm.user_id = auth.uid()
              and cm.class_id = a.class_id
          )
          or exists (
            select 1 from public.profiles p
            where p.id = auth.uid()
              and p.section = a.section
          )
        )
    )
  );
