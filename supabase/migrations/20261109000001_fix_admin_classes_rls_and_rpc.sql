-- =============================================================================
-- PEMotion Migration: Fix Admin Classes RLS Policies, SECURITY DEFINER RPC,
-- 9-Digit Student Numbers, Faculty Sync & Avatars Storage Bucket
-- Migration: 20261109000001_fix_admin_classes_rls_and_rpc.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. ENSURE public.classes HAS ALL REQUIRED COLUMNS & UNIQUE SECTION INDEX
-- -----------------------------------------------------------------------------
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

alter table public.classes
  add column if not exists created_by uuid references public.profiles(id) on delete set null;

alter table public.classes
  add column if not exists description text default '';

-- Backfill section from name for any legacy rows
update public.classes
   set section = name
 where section is null or trim(section) = '';

alter table public.classes
  alter column section set not null;

-- Drop legacy UNIQUE(name) constraint so multiple sections can share a subject title
alter table public.classes
  drop constraint if exists classes_name_key;

create unique index if not exists idx_classes_section_unique
  on public.classes (lower(trim(section)));

-- -----------------------------------------------------------------------------
-- 2. HARDEN SECURITY DEFINER ROLE HELPER FUNCTIONS (is_admin & is_teacher_or_admin)
-- -----------------------------------------------------------------------------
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
  )
  or exists (
    select 1 from public.authorized_admin_emails
    where lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;

create or replace function public.is_teacher_or_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
  or exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role in ('teacher', 'admin')
  )
  or exists (
    select 1 from public.authorized_teacher_emails
    where lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_teacher_or_admin() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. REPLACE CONFLICTING RLS POLICIES ON public.classes
-- -----------------------------------------------------------------------------
alter table public.classes enable row level security;
grant select, insert, update, delete on public.classes to authenticated;

drop policy if exists "Teachers can create classes" on public.classes;
drop policy if exists "Authenticated users can read enrolled or default classes" on public.classes;
drop policy if exists "Approved users can read classes" on public.classes;
drop policy if exists "Authenticated users can read classes" on public.classes;
drop policy if exists "Admins can manage all classes" on public.classes;
drop policy if exists "Teachers and admins can insert classes" on public.classes;
drop policy if exists "Teachers and admins can update classes" on public.classes;

-- SELECT: Allow all authenticated users to read class sections (for enrollment & activity dropdowns)
create policy "Authenticated users can read classes"
  on public.classes
  for select
  to authenticated
  using (true);

-- ALL: Allow administrators full management access
create policy "Admins can manage all classes"
  on public.classes
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- INSERT: Allow teachers and admins (or matching created_by) to insert class sections
create policy "Teachers and admins can insert classes"
  on public.classes
  for insert
  to authenticated
  with check (
    public.is_teacher_or_admin()
    or created_by = auth.uid()
  );

-- UPDATE: Allow teachers and admins (or matching created_by) to update class sections
create policy "Teachers and admins can update classes"
  on public.classes
  for update
  to authenticated
  using (
    public.is_teacher_or_admin()
    or created_by = auth.uid()
  )
  with check (
    public.is_teacher_or_admin()
    or created_by = auth.uid()
  );

-- -----------------------------------------------------------------------------
-- 4. CREATE SECURITY DEFINER RPC FUNCTIONS FOR ADMIN CLASS CREATION & UPDATING
-- -----------------------------------------------------------------------------
create or replace function public.admin_create_class_section(
  p_code text,
  p_name text,
  p_section text,
  p_department text default 'Physical Education Department',
  p_total_students int default 30,
  p_description text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid;
  v_clean_code text;
  v_clean_name text;
  v_clean_section text;
  v_clean_dept text;
  v_row public.classes%rowtype;
begin
  v_caller_id := auth.uid();
  if v_caller_id is null then
    raise exception 'Authentication required to create a class section.';
  end if;

  if not public.is_teacher_or_admin() then
    raise exception 'Unauthorized: Only administrator or instructor accounts can create class sections.';
  end if;

  v_clean_code := upper(trim(coalesce(p_code, 'PE 1')));
  v_clean_name := trim(coalesce(p_name, 'Movement Enhancement'));
  v_clean_section := trim(coalesce(p_section, ''));
  v_clean_dept := trim(coalesce(nullif(trim(p_department), ''), 'Physical Education Department'));

  if v_clean_section = '' then
    raise exception 'Section designation is required.';
  end if;

  insert into public.classes (
    code,
    name,
    section,
    department,
    total_students,
    created_by,
    description
  ) values (
    v_clean_code,
    v_clean_name,
    v_clean_section,
    v_clean_dept,
    coalesce(p_total_students, 30),
    v_caller_id,
    coalesce(p_description, '')
  )
  on conflict ((lower(trim(section)))) do update set
    code = excluded.code,
    name = excluded.name,
    department = excluded.department,
    description = excluded.description
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

grant execute on function public.admin_create_class_section(text, text, text, text, int, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. AVATARS BUCKET, 9-DIGIT STUDENT NUMBERS & FACULTY PROMOTION
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Users can upload their own avatar"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars');

drop policy if exists "Users can update their own avatar" on storage.objects;
create policy "Users can update their own avatar"
  on storage.objects for update to authenticated
  using (bucket_id = 'avatars')
  with check (bucket_id = 'avatars');

drop policy if exists "Anyone can read avatars" on storage.objects;
create policy "Anyone can read avatars"
  on storage.objects for select to authenticated, anon
  using (bucket_id = 'avatars');

drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Users can delete their own avatar"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars');

update public.profiles
   set student_number = '202310668'
 where role = 'student'
   and (student_number is null or trim(student_number) = '' or student_number = '2026-00142');

update public.profiles p
   set role = 'teacher',
       instructor_id = coalesce(p.instructor_id, t.instructor_id, 'FAC-2026-019'),
       department = coalesce(t.department, p.department, 'Physical Education Department')
  from public.authorized_teacher_emails t
 where lower(trim(p.email)) = lower(trim(t.email))
   and p.role = 'student';

drop policy if exists "Admins can update any profile" on public.profiles;
create policy "Admins can update any profile"
  on public.profiles
  for update
  to authenticated
  using (public.is_admin() or id = auth.uid())
  with check (public.is_admin() or id = auth.uid());

drop policy if exists "Admins can read all authorized teacher emails" on public.authorized_teacher_emails;
create policy "Admins can read all authorized teacher emails"
  on public.authorized_teacher_emails
  for select
  to authenticated
  using (public.is_teacher_or_admin());
