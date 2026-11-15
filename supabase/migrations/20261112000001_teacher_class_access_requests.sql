-- Migration: 20261112000001_teacher_class_access_requests.sql
-- Adds public.teacher_class_requests table and RLS policies so teachers must request
-- administrator permission to be assigned to a class section before publishing PE activities.

create table if not exists public.teacher_class_requests (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid references public.profiles(id) on delete cascade,
  teacher_name text not null,
  teacher_email text not null,
  teacher_initials text not null default 'PE',
  instructor_id text,
  department text default 'Physical Education Department',
  section text not null,
  class_id uuid references public.classes(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null
);

create unique index if not exists idx_teacher_class_requests_unique
  on public.teacher_class_requests (lower(trim(teacher_email)), lower(trim(section)));

alter table public.teacher_class_requests enable row level security;

drop policy if exists "Authenticated users can read teacher class requests" on public.teacher_class_requests;
create policy "Authenticated users can read teacher class requests"
  on public.teacher_class_requests
  for select
  to authenticated
  using (true);

drop policy if exists "Teachers can insert own class requests" on public.teacher_class_requests;
create policy "Teachers can insert own class requests"
  on public.teacher_class_requests
  for insert
  to authenticated
  with check (
    teacher_id = auth.uid()
    or lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    or public.is_admin()
  );

drop policy if exists "Teachers and admins can update class requests" on public.teacher_class_requests;
create policy "Teachers and admins can update class requests"
  on public.teacher_class_requests
  for update
  to authenticated
  using (
    teacher_id = auth.uid()
    or lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    or public.is_admin()
  )
  with check (
    teacher_id = auth.uid()
    or lower(trim(teacher_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    or public.is_admin()
  );
