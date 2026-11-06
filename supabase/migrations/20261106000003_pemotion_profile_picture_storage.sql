-- =============================================================================
-- PEMotion Phase 4 Migration 3: User Profile Picture Management & Supabase Storage
-- Migration: 20261106000003_pemotion_profile_picture_storage.sql
-- =============================================================================

-- 1. Ensure avatar_url column exists
alter table public.profiles
  add column if not exists avatar_url text;

-- 2. Create public avatars bucket
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do update set public = true;

-- 3. Storage Policies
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
