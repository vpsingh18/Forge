-- =============================================================================
-- Fix: Backfill existing auth users into role-specific tables & link profile_id
-- Safe to re-run in Supabase SQL Editor -> Dashboard -> SQL Editor -> New Query
-- =============================================================================

-- 1. Link & insert trainers (from profiles) into the trainers table
UPDATE public.trainers t
SET profile_id = p.id
FROM public.profiles p
WHERE p.role = 'trainer'
  AND t.profile_id IS NULL
  AND lower(t.email) = lower(p.email);

INSERT INTO public.trainers (profile_id, name, email, specialization, status, join_date)
SELECT
    p.id,
    p.name,
    p.email,
    'General Conditioning',
    'active',
    coalesce(p.created_at::date, current_date)
FROM public.profiles p
WHERE p.role = 'trainer'
  AND p.deleted_at IS NULL
  AND NOT coalesce(p.role_record_created, false)
  AND NOT EXISTS (
    SELECT 1 FROM public.trainers t
    WHERE t.profile_id = p.id OR lower(t.email) = lower(p.email)
  )
ON CONFLICT (email) DO UPDATE
    SET profile_id = coalesce(public.trainers.profile_id, excluded.profile_id);

-- 2. Link & insert members (from profiles) into the members table
UPDATE public.members m
SET profile_id = p.id
FROM public.profiles p
WHERE p.role = 'member'
  AND m.profile_id IS NULL
  AND lower(m.email) = lower(p.email);

INSERT INTO public.members (profile_id, name, email, membership_type, status, join_date, amount_paid)
SELECT
    p.id,
    p.name,
    p.email,
    'regular',
    'active',
    coalesce(p.created_at::date, current_date),
    0
FROM public.profiles p
WHERE p.role = 'member'
  AND p.deleted_at IS NULL
  AND NOT coalesce(p.role_record_created, false)
  AND NOT EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.profile_id = p.id OR lower(m.email) = lower(p.email)
  )
ON CONFLICT (email) DO UPDATE
    SET profile_id = coalesce(public.members.profile_id, excluded.profile_id);

-- 3. Verify — you should see matching counts
SELECT 'profiles' AS tbl, role, count(*)::int FROM public.profiles GROUP BY role
UNION ALL
SELECT 'trainers', 'trainer', count(*)::int FROM public.trainers
UNION ALL
SELECT 'members',  'member',  count(*)::int FROM public.members;
