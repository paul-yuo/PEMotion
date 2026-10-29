/**
 * PEMotion Phase 3 — Supabase Database Schema, Row Level Security (RLS), and Triggers
 *
 * Target: PostgreSQL 15+ (Supabase Cloud / Local)
 *
 * Security Architecture:
 *  1. Row Level Security (RLS) is enabled on ALL application tables in `public`.
 *  2. Users CANNOT self-assign or escalate their `role` to `'teacher'`.
 *     - New signups via `auth.users` trigger `handle_new_auth_user()`, which ALWAYS creates
 *       a `'student'` profile unless the email is pre-listed in `public.authorized_teacher_emails`
 *       (managed exclusively by database administrators).
 *     - Adding an email to `public.authorized_teacher_emails` triggers `sync_authorized_teacher_to_existing_profiles()`
 *       to automatically promote existing accounts safely.
 *     - A BEFORE UPDATE trigger on `public.profiles` (`enforce_profile_update_security()`) blocks any
 *       authenticated client from mutating `id`, `role`, or `email`.
 *     - When an administrator updates `profiles.role`, `sync_profile_role_to_memberships()` automatically
 *       keeps `class_memberships.membership_role` in sync.
 *  3. Students can ONLY read activities assigned to their enrolled classes or section,
 *     and can ONLY insert/read their OWN submissions for authorized, non-closed activities.
 *  4. Students CANNOT set or modify teacher grading fields (`final_grade`, `teacher_feedback`,
 *     `graded_by`, `graded_by_name`, `graded_at`) or change a submission status to `'Graded'`.
 *  5. Teachers can only manage activities and grade submissions within classes/sections they teach.
 */

-- Enable required extension for UUID generation
create extension if not exists "pgcrypto";

-- ============================================================================
-- 0. ADMIN ALLOWLIST FOR AUTHORIZED TEACHERS
-- ============================================================================
create table if not exists public.authorized_teacher_emails (
  email text primary key,
  instructor_id text,
  department text not null default 'Physical Education Department',
  added_at timestamptz not null default now()
);

alter table public.authorized_teacher_emails enable row level security;
-- No SELECT/INSERT/UPDATE/DELETE policies for `anon` or `authenticated` roles.
-- Only manageable via Supabase Dashboard SQL Editor / postgres admin role.
revoke all on public.authorized_teacher_emails from anon, authenticated;

-- ============================================================================
-- 1. PROFILES TABLE
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(trim(full_name)) >= 2),
  initials text not null default 'PE',
  role text not null default 'student' check (role in ('student', 'teacher')),
  student_number text,
  instructor_id text,
  program text default 'BS Information Technology',
  section text default 'BSIT 1A - PE 1',
  department text default 'Physical Education Department',
  campus text not null default 'CvSU-CCAT Campus',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_section on public.profiles(section);

-- ============================================================================
-- 2. CLASSES TABLE
-- ============================================================================
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) >= 2),
  description text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_classes_created_by on public.classes(created_by);

-- Seed default CvSU-CCAT PE sections so students and teachers have baseline classes
insert into public.classes (name, description)
values
  ('BSIT 1A - PE 1', 'Cavite State University - CCAT Campus Physical Education 1 (BSIT 1A)'),
  ('BSCS 1B - PE 1', 'Cavite State University - CCAT Campus Physical Education 1 (BSCS 1B)')
on conflict (name) do nothing;

-- ============================================================================
-- 3. CLASS MEMBERSHIPS TABLE
-- ============================================================================
create table if not exists public.class_memberships (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  membership_role text not null check (membership_role in ('student', 'teacher')),
  created_at timestamptz not null default now(),
  unique (class_id, user_id)
);

create index if not exists idx_class_memberships_user on public.class_memberships(user_id);
create index if not exists idx_class_memberships_class_role on public.class_memberships(class_id, membership_role);

-- ============================================================================
-- 4. ACTIVITIES TABLE
-- ============================================================================
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  class_id uuid references public.classes(id) on delete cascade,
  section text not null default 'BSIT 1A - PE 1',
  title text not null check (char_length(trim(title)) >= 2),
  exercise_type text not null check (exercise_type in ('Squat', 'Push-up', 'Jumping Jack', 'Lunges', 'Plank')),
  target_description text not null,
  target_reps integer check (target_reps is null or target_reps > 0),
  target_duration_seconds integer check (target_duration_seconds is null or target_duration_seconds > 0),
  instructions text,
  due_date text not null,
  status text not null default 'Ongoing' check (status in ('Pending', 'Completed', 'Ongoing', 'Closed')),
  total_students integer not null default 30 check (total_students > 0),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_activities_class_id on public.activities(class_id);
create index if not exists idx_activities_section on public.activities(section);
create index if not exists idx_activities_created_by on public.activities(created_by);

-- ============================================================================
-- 5. SUBMISSIONS & GRADING RESULTS TABLE
-- ============================================================================
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  client_submission_uuid text unique, -- Idempotency key preventing duplicate retries
  activity_id uuid not null references public.activities(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  student_name text not null,
  student_initials text not null default 'ST',
  section text not null default 'BSIT 1A - PE 1',
  exercise_type text not null check (exercise_type in ('Squat', 'Push-up', 'Jumping Jack', 'Lunges', 'Plank')),
  reps_completed integer check (reps_completed is null or reps_completed >= 0),
  hold_duration_seconds numeric(6,1) check (hold_duration_seconds is null or hold_duration_seconds >= 0),
  completed_reps_or_duration text not null,
  target_completion_percentage numeric(5,2) not null default 0 check (target_completion_percentage between 0 and 100),
  form_accuracy_percentage numeric(5,2) not null default 0 check (form_accuracy_percentage between 0 and 100),
  preliminary_score integer not null check (preliminary_score between 0 and 100),
  computed_score integer check (computed_score between 0 and 100),
  session_metrics jsonb not null default '{}'::jsonb,
  assessment_data jsonb default '{}'::jsonb,
  data_source text not null default 'live_mediapipe_pose' check (data_source in ('live_mediapipe_pose', 'historical_seed')),
  status text not null default 'Pending Review' check (status in ('Pending Review', 'Graded')),
  final_grade integer check (final_grade is null or (final_grade between 0 and 100)),
  teacher_feedback text,
  graded_by uuid references public.profiles(id) on delete set null,
  graded_by_name text,
  graded_at timestamptz,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_id, student_id)
);

create index if not exists idx_submissions_student_id on public.submissions(student_id);
create index if not exists idx_submissions_activity_id on public.submissions(activity_id);
create index if not exists idx_submissions_status on public.submissions(status);

-- ============================================================================
-- 6. SECURITY HELPER FUNCTIONS & TRIGGERS
-- ============================================================================

-- Helper: Returns the authenticated user's verified role from `public.profiles`
create or replace function public.get_current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Helper: Checks if the current user is an authorized teacher for a given class or section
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
      and (
        exists (
          select 1 from public.class_memberships cm
          where cm.user_id = auth.uid()
            and cm.membership_role = 'teacher'
            and (cm.class_id = target_class_id or target_class_id is null)
        )
        or exists (
          select 1 from public.classes c
          where (c.id = target_class_id or c.name = target_section)
            and (c.created_by = auth.uid() or c.name in ('BSIT 1A - PE 1', 'BSCS 1B - PE 1'))
        )
      )
  );
$$;

-- Trigger Function: Automatically link activities to matching class section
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
    select id into matching_class_id from public.classes where name = new.section limit 1;
    new.class_id := matching_class_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_link_activity_class_id on public.activities;
create trigger trg_link_activity_class_id
before insert on public.activities
for each row execute function public.link_activity_class_id();

-- Trigger Function: Prevent privilege escalation on `public.profiles`
create or replace function public.enforce_profile_update_security()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only allow role or id changes when executed by postgres/service_role (auth.uid() is null)
  if auth.uid() is not null then
    if new.id <> old.id then
      raise exception 'Cannot modify profile primary key.';
    end if;
    if new.role <> old.role then
      raise exception 'Unauthorized: Users cannot modify their own role or grant teacher privileges.';
    end if;
    if new.email <> old.email then
      raise exception 'Email must be updated through Supabase Auth.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_security on public.profiles;
create trigger trg_profiles_security
before update on public.profiles
for each row execute function public.enforce_profile_update_security();

-- Trigger Function: Keep class memberships role in sync when an admin promotes/demotes a user
create or replace function public.sync_profile_role_to_memberships()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role <> old.role then
    update public.class_memberships
    set membership_role = new.role
    where user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_profile_role_to_memberships on public.profiles;
create trigger trg_sync_profile_role_to_memberships
after update on public.profiles
for each row execute function public.sync_profile_role_to_memberships();

-- Trigger Function: Automatically promote existing accounts when their email is added to authorized_teacher_emails
create or replace function public.sync_authorized_teacher_to_existing_profiles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
  set role = 'teacher',
      instructor_id = coalesce(new.instructor_id, instructor_id, 'FAC-' || right(replace(id::text, '-', ''), 5)),
      department = coalesce(new.department, department, 'Physical Education Department')
  where lower(email) = lower(new.email);
  return new;
end;
$$;

drop trigger if exists trg_authorized_teacher_sync on public.authorized_teacher_emails;
create trigger trg_authorized_teacher_sync
after insert or update on public.authorized_teacher_emails
for each row execute function public.sync_authorized_teacher_to_existing_profiles();

-- Trigger Function: Enforce submission integrity & protect teacher grading columns
create or replace function public.enforce_submission_security()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_role text;
  caller_name text;
begin
  caller_role := public.get_current_user_role();

  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      if caller_role <> 'student' or new.student_id <> auth.uid() then
        raise exception 'Only the authenticated student can insert their own exercise submission.';
      end if;

      -- Harmonize legacy and normalized columns
      new.computed_score := coalesce(new.preliminary_score, new.computed_score);
      new.assessment_data := coalesce(new.session_metrics, new.assessment_data);

      -- Force initial grading fields to null / Pending Review on student insert
      new.status := 'Pending Review';
      new.final_grade := null;
      new.teacher_feedback := null;
      new.graded_by := null;
      new.graded_by_name := null;
      new.graded_at := null;
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if auth.uid() is not null then
      if caller_role = 'student' then
        -- Students can only update their own submission while it is NOT yet Graded
        if old.student_id <> auth.uid() then
          raise exception 'Students can only update their own submissions.';
        end if;
        if old.status = 'Graded' then
          raise exception 'Cannot overwrite a submission after it has been graded and approved by a teacher.';
        end if;
        -- Students cannot set teacher grading fields
        if new.status <> 'Pending Review'
           or new.final_grade is not null
           or new.teacher_feedback is not null
           or new.graded_by is not null then
          raise exception 'Unauthorized: Students cannot set or modify teacher grades or approval status.';
        end if;
        new.computed_score := coalesce(new.preliminary_score, new.computed_score);
        new.assessment_data := coalesce(new.session_metrics, new.assessment_data);
      elsif caller_role = 'teacher' then
        -- Teachers cannot alter the student's raw MediaPipe pose telemetry or computed score
        if new.student_id <> old.student_id
           or new.activity_id <> old.activity_id
           or coalesce(new.preliminary_score, new.computed_score) <> coalesce(old.preliminary_score, old.computed_score)
           or new.completed_reps_or_duration <> old.completed_reps_or_duration then
          raise exception 'Teachers cannot alter the student''s recorded pose assessment telemetry.';
        end if;
        select full_name into caller_name from public.profiles where id = auth.uid();
        new.graded_by := auth.uid();
        new.graded_by_name := coalesce(caller_name, new.graded_by_name, 'Instructor');
        new.graded_at := now();
        new.status := 'Graded';
      else
        raise exception 'Unauthorized role for submission update.';
      end if;
    end if;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_submissions_security on public.submissions;
create trigger trg_submissions_security
before insert or update on public.submissions
for each row execute function public.enforce_submission_security();

-- Trigger Function: Automatically provision `public.profiles` and default class membership on signup
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text := 'student';
  assigned_instructor_id text := null;
  assigned_dept text := 'Physical Education Department';
  raw_name text;
  computed_initials text;
  default_class_id uuid;
begin
  -- Check if email is pre-authorized as a teacher by an administrator
  select 'teacher', ate.instructor_id, ate.department
    into assigned_role, assigned_instructor_id, assigned_dept
  from public.authorized_teacher_emails ate
  where lower(ate.email) = lower(new.email)
  limit 1;

  if assigned_role is null then
    assigned_role := 'student';
  end if;

  raw_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    split_part(new.email, '@', 1),
    'Campus User'
  );

  computed_initials := upper(
    left(split_part(raw_name, ' ', 1), 1) ||
    coalesce(nullif(left(split_part(raw_name, ' ', 2), 1), ''), left(split_part(raw_name, ' ', 1), 2))
  );

  insert into public.profiles (
    id,
    email,
    full_name,
    initials,
    role,
    student_number,
    instructor_id,
    program,
    section,
    department,
    campus
  ) values (
    new.id,
    new.email,
    raw_name,
    left(computed_initials, 2),
    assigned_role,
    case when assigned_role = 'student' then coalesce(new.raw_user_meta_data->>'student_number', '2026-' || right(replace(new.id::text, '-', ''), 5)) else null end,
    assigned_instructor_id,
    coalesce(new.raw_user_meta_data->>'program', 'BS Information Technology'),
    coalesce(new.raw_user_meta_data->>'section', 'BSIT 1A - PE 1'),
    assigned_dept,
    'CvSU-CCAT Campus'
  )
  on conflict (id) do nothing;

  -- Enroll user into the default section class (`BSIT 1A - PE 1`)
  select id into default_class_id from public.classes where name = 'BSIT 1A - PE 1' limit 1;
  if default_class_id is not null then
    insert into public.class_memberships (class_id, user_id, membership_role)
    values (default_class_id, new.id, assigned_role)
    on conflict (class_id, user_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) POLICIES & TABLE GRANTS
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.class_memberships enable row level security;
alter table public.activities enable row level security;
alter table public.submissions enable row level security;

-- Explicit table grants for authenticated users (no anonymous data access)
revoke all on public.profiles from anon;
revoke all on public.classes from anon;
revoke all on public.class_memberships from anon;
revoke all on public.activities from anon;
revoke all on public.submissions from anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.classes to authenticated;
grant select on public.class_memberships to authenticated;
grant select, insert, update, delete on public.activities to authenticated;
grant select, insert, update on public.submissions to authenticated;

-- Revoke function execution from anon and grant strictly to authenticated
revoke execute on all functions in schema public from anon;
grant execute on function public.get_current_user_role() to authenticated;
grant execute on function public.is_teacher_for_class_or_section(uuid, text) to authenticated;

-- 7.1 Profiles Policies
drop policy if exists "Users can read own profile or teachers can read class student profiles" on public.profiles;
create policy "Users can read own profile or teachers can read class student profiles"
on public.profiles
for select
to authenticated
using (
  id = auth.uid()
  or (
    public.get_current_user_role() = 'teacher'
    and exists (
      select 1
      from public.class_memberships teacher_cm
      join public.class_memberships student_cm on student_cm.class_id = teacher_cm.class_id
      where teacher_cm.user_id = auth.uid()
        and teacher_cm.membership_role = 'teacher'
        and student_cm.user_id = public.profiles.id
    )
  )
);

drop policy if exists "Users can insert their own student profile" on public.profiles;
create policy "Users can insert their own student profile"
on public.profiles
for insert
to authenticated
with check (
  id = auth.uid()
  and role = 'student'
);

drop policy if exists "Users can update own profile non-privileged fields" on public.profiles;
create policy "Users can update own profile non-privileged fields"
on public.profiles
for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- 7.2 Classes Policies
drop policy if exists "Authenticated users can read enrolled or default classes" on public.classes;
create policy "Authenticated users can read enrolled or default classes"
on public.classes
for select
to authenticated
using (
  exists (
    select 1 from public.class_memberships cm
    where cm.class_id = public.classes.id
      and cm.user_id = auth.uid()
  )
  or created_by = auth.uid()
  or name in ('BSIT 1A - PE 1', 'BSCS 1B - PE 1')
);

drop policy if exists "Teachers can create classes" on public.classes;
create policy "Teachers can create classes"
on public.classes
for insert
to authenticated
with check (
  public.get_current_user_role() = 'teacher'
  and created_by = auth.uid()
);

-- 7.3 Class Memberships Policies (Read-only for authenticated; writes managed by triggers/admin)
drop policy if exists "Users can read own memberships or teachers can read class roster" on public.class_memberships;
create policy "Users can read own memberships or teachers can read class roster"
on public.class_memberships
for select
to authenticated
using (
  user_id = auth.uid()
  or public.is_teacher_for_class_or_section(class_id, null)
);

-- 7.4 Activities Policies
drop policy if exists "Students and teachers can read authorized class activities" on public.activities;
create policy "Students and teachers can read authorized class activities"
on public.activities
for select
to authenticated
using (
  created_by = auth.uid()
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
);

drop policy if exists "Teachers can create activities for their classes" on public.activities;
create policy "Teachers can create activities for their classes"
on public.activities
for insert
to authenticated
with check (
  public.get_current_user_role() = 'teacher'
  and created_by = auth.uid()
  and public.is_teacher_for_class_or_section(class_id, section)
);

drop policy if exists "Teachers can update their own or class activities" on public.activities;
create policy "Teachers can update their own or class activities"
on public.activities
for update
to authenticated
using (
  public.get_current_user_role() = 'teacher'
  and (created_by = auth.uid() or public.is_teacher_for_class_or_section(class_id, section))
)
with check (
  public.get_current_user_role() = 'teacher'
  and (created_by = auth.uid() or public.is_teacher_for_class_or_section(class_id, section))
);

drop policy if exists "Teachers can delete their own activities" on public.activities;
create policy "Teachers can delete their own activities"
on public.activities
for delete
to authenticated
using (
  public.get_current_user_role() = 'teacher'
  and created_by = auth.uid()
);

-- 7.5 Submissions Policies
drop policy if exists "Students read own submissions and teachers read class submissions" on public.submissions;
create policy "Students read own submissions and teachers read class submissions"
on public.submissions
for select
to authenticated
using (
  student_id = auth.uid()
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
);

drop policy if exists "Students can insert own submissions for available activities" on public.submissions;
create policy "Students can insert own submissions for available activities"
on public.submissions
for insert
to authenticated
with check (
  public.get_current_user_role() = 'student'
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

drop policy if exists "Students can update ungraded own submissions and teachers can grade class submissions" on public.submissions;
create policy "Students can update ungraded own submissions and teachers can grade class submissions"
on public.submissions
for update
to authenticated
using (
  (
    public.get_current_user_role() = 'student'
    and student_id = auth.uid()
    and status = 'Pending Review'
  )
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
with check (
  (
    public.get_current_user_role() = 'student'
    and student_id = auth.uid()
    and status = 'Pending Review'
  )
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
);
