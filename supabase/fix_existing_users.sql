-- =============================================================================
-- Fix: Backfill existing auth users into role-specific tables
-- Run ONCE in Supabase SQL Editor → Dashboard → SQL Editor → New Query
-- =============================================================================

-- 1. Insert trainers (from profiles) into the trainers table
INSERT INTO public.trainers (profile_id, name, email, specialization, status, join_date)
SELECT
    p.id,
    p.name,
    p.email,
    'General Conditioning',
    'active',
    current_date
FROM public.profiles p
WHERE p.role = 'trainer'
  AND NOT EXISTS (
    SELECT 1 FROM public.trainers t WHERE t.email = p.email
  );

-- 2. Insert members (from profiles) into the members table
INSERT INTO public.members (profile_id, name, email, membership_type, status, join_date, amount_paid)
SELECT
    p.id,
    p.name,
    p.email,
    'regular',
    'active',
    current_date,
    0
FROM public.profiles p
WHERE p.role = 'member'
  AND NOT EXISTS (
    SELECT 1 FROM public.members m WHERE m.email = p.email
  );

-- 3. Verify — you should see matching counts
SELECT 'profiles' AS tbl, role, count(*)::int FROM public.profiles GROUP BY role
UNION ALL
SELECT 'trainers', 'trainer', count(*)::int FROM public.trainers
UNION ALL
SELECT 'members',  'member',  count(*)::int FROM public.members;
