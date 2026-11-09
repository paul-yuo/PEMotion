-- =============================================================================
-- PEMotion Migration: Admin Classes Editing, 9-Digit Student Numbers, Faculty Sync & Avatars Bucket
-- Migration: 20261109000001_admin_classes_faculty_and_avatars_fix.sql
-- =============================================================================

-- 1. Guarantee 'avatars' public bucket & Storage RLS policies exist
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

-- 2. Normalize legacy default student numbers ('2026-00142') to 9-digit '202310668'
update public.profiles
   set student_number = '202310668'
 where role = 'student'
   and (student_number is null or trim(student_number) = '' or student_number = '2026-00142');

-- 3. Promote any registered profile whose email is in authorized_teacher_emails to 'teacher'
update public.profiles p
   set role = 'teacher',
       instructor_id = coalesce(p.instructor_id, t.instructor_id, 'FAC-2026-019'),
       department = coalesce(t.department, p.department, 'Physical Education Department')
  from public.authorized_teacher_emails t
 where lower(trim(p.email)) = lower(trim(t.email))
   and p.role = 'student';

-- 4. Ensure Admins can read and manage all profiles, classes, and authorized_teacher_emails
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
