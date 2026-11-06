-- =============================================================================
-- PEMotion Phase 4 Migration 04: Fix RLS Recursion on Profiles & Batch Approve Students
-- Author: Senior Software Engineer & System Analyst (PEMotion CvSU-CCAT Campus)
-- Date: 2026-11-06
-- Description:
--   1. Replaces recursive public.profiles subqueries with SECURITY DEFINER functions.
--   2. Drops recursive "Admins can view all profiles" and "Admins can update all profiles".
--   3. Recreates non-recursive RLS policies using public.is_admin().
--   4. Batch approves existing students who are pending approval.
-- =============================================================================

-- Create security definer helper to avoid recursive policies on profiles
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

-- Drop problematic recursive policies
drop policy if exists "Admins can view all profiles" on public.profiles;
drop policy if exists "Admins can update all profiles" on public.profiles;

-- Re-create non-recursive policies
create policy "Admins can view all profiles"
  on public.profiles for select
  using (public.is_admin());

create policy "Admins can update all profiles"
  on public.profiles for update
  using (public.is_admin());

-- Batch approve all existing students who are currently stuck in pending
update public.profiles
set approval_status = 'approved'
where role = 'student' and approval_status = 'pending';
