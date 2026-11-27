-- ============================================================================
-- PEMotion Migration: Expand Exercise Types from 5 to 9 MediaPipe Exercises
--
-- Adds:
--   - Sit-ups
--   - High Knees
--   - Standing Crunches
--   - Wall Sit
--
-- Safely drops any existing exercise_type CHECK constraint on public.activities
-- and public.submissions via dynamic pg_constraint lookup, then recreates named
-- constraints supporting all 9 exercises.
-- ============================================================================

do $$
declare
  c_name text;
begin
  -- 1. Drop existing exercise_type CHECK constraints on public.activities
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'activities'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%exercise_type%'
  loop
    execute format('alter table public.activities drop constraint if exists %I', c_name);
  end loop;

  alter table public.activities
    add constraint activities_exercise_type_check
    check (
      exercise_type in (
        'Squat',
        'Push-up',
        'Jumping Jack',
        'Lunges',
        'Plank',
        'Sit-ups',
        'High Knees',
        'Standing Crunches',
        'Wall Sit'
      )
    );

  -- 2. Drop existing exercise_type CHECK constraints on public.submissions (if table exists)
  if to_regclass('public.submissions') is not null then
    for c_name in
      select con.conname
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
      where nsp.nspname = 'public'
        and rel.relname = 'submissions'
        and con.contype = 'c'
        and pg_get_constraintdef(con.oid) ilike '%exercise_type%'
    loop
      execute format('alter table public.submissions drop constraint if exists %I', c_name);
    end loop;

    alter table public.submissions
      add constraint submissions_exercise_type_check
      check (
        exercise_type in (
          'Squat',
          'Push-up',
          'Jumping Jack',
          'Lunges',
          'Plank',
          'Sit-ups',
          'High Knees',
          'Standing Crunches',
          'Wall Sit'
        )
      );
  end if;
end $$;
