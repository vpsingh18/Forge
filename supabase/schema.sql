-- =============================================================================
-- Forge Gym Management — Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Multi-tenant gym_id isolation. Safe to re-run in the Supabase SQL Editor.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 0. Gyms (Tenant Root)
-- -----------------------------------------------------------------------------
create table if not exists public.gyms (
    id uuid primary key default gen_random_uuid(),
    name text not null default 'Forge Fitness Hub',
    join_code text unique not null,
    owner_id uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create or replace function public.generate_gym_join_code()
returns text
language sql
volatile
as $$
    select 'FORGE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
$$;

-- -----------------------------------------------------------------------------
-- 1. Profiles (1-to-1 with auth.users, scoped to gym_id)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    gym_id uuid references public.gyms(id) on delete cascade,
    role text not null check (role in ('owner', 'trainer', 'member')),
    name text not null,
    email text unique not null,
    gym_name text default 'Forge Fitness Hub',
    avatar_url text,
    must_reset_password boolean not null default false,
    role_record_created boolean not null default false,
    deleted_at timestamptz,
    created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists gym_id uuid references public.gyms(id) on delete cascade;
alter table public.profiles add column if not exists must_reset_password boolean not null default false;
alter table public.profiles add column if not exists role_record_created boolean not null default false;
alter table public.profiles add column if not exists deleted_at timestamptz;

create index if not exists idx_profiles_gym on public.profiles(gym_id);

-- Helper functions to read current user's role & tenant gym_id cleanly in RLS policies
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles where id = auth.uid();
$$;

create or replace function public.current_user_gym_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select gym_id from public.profiles where id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 2. Trainers
-- -----------------------------------------------------------------------------
create table if not exists public.trainers (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    profile_id uuid unique references public.profiles(id) on delete set null,
    name text not null,
    email text unique not null,
    phone text,
    specialization text default 'General Conditioning',
    experience integer default 0,
    rating numeric(2,1) default 4.8,
    certifications text[] default '{}',
    status text not null default 'active' check (status in ('active', 'inactive')),
    join_date date not null default current_date,
    sessions_this_month integer not null default 0,
    created_at timestamptz not null default now()
);

alter table public.trainers add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_trainers_gym on public.trainers(gym_id);

-- -----------------------------------------------------------------------------
-- 3. Members
-- -----------------------------------------------------------------------------
create table if not exists public.members (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    profile_id uuid unique references public.profiles(id) on delete set null,
    trainer_id uuid references public.trainers(id) on delete set null,
    name text not null,
    email text unique not null,
    phone text,
    age integer,
    dob date,
    weight numeric(5,2),
    height numeric(5,2),
    bmi numeric(4,1),
    body_fat numeric(4,1),
    fat_free_weight numeric(5,2),
    visceral_fat integer,
    muscle_mass numeric(5,2),
    bone_mass numeric(4,2),
    body_water numeric(4,1),
    goal text default 'General Fitness',
    membership_type text not null default 'regular' check (membership_type in ('regular', 'pt')),
    plan_id text,
    discount numeric(10,2) default 0,
    assigned_program_id uuid,
    status text not null default 'active' check (status in ('active', 'expiring', 'expired')),
    join_date date not null default current_date,
    expiry_date date,
    amount_paid numeric(10,2) default 0,
    streak integer not null default 0,
    total_workouts integer not null default 0,
    points integer not null default 0,
    badges text[] default '{}',
    created_at timestamptz not null default now()
);

alter table public.members add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
alter table public.members add column if not exists payment_method text default 'UPI';
alter table public.members add column if not exists dob date;
alter table public.members add column if not exists plan_id text;
alter table public.members add column if not exists discount numeric(10,2) default 0;
alter table public.members add column if not exists assigned_program_id uuid;
alter table public.members add column if not exists bmi numeric(4,1);
alter table public.members add column if not exists body_fat numeric(4,1);
alter table public.members add column if not exists fat_free_weight numeric(5,2);
alter table public.members add column if not exists visceral_fat integer;
alter table public.members add column if not exists muscle_mass numeric(5,2);
alter table public.members add column if not exists bone_mass numeric(4,2);
alter table public.members add column if not exists body_water numeric(4,1);

create index if not exists idx_members_gym on public.members(gym_id);
create index if not exists idx_members_trainer on public.members(trainer_id);
create index if not exists idx_members_expiry on public.members(expiry_date);

-- -----------------------------------------------------------------------------
-- 4. Workout Programs & Member Workouts
-- -----------------------------------------------------------------------------
create table if not exists public.programs (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    name text not null,
    goal text,
    level text,
    days jsonb not null default '[]'::jsonb,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

alter table public.programs add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_programs_gym on public.programs(gym_id);

create table if not exists public.workouts (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    member_id uuid not null references public.members(id) on delete cascade,
    trainer_id uuid references public.trainers(id) on delete set null,
    program_id uuid,
    name text not null,
    day text,
    exercises jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.workouts add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
alter table public.workouts add column if not exists program_id uuid;
create index if not exists idx_workouts_gym on public.workouts(gym_id);
create index if not exists idx_workouts_member on public.workouts(member_id);

-- -----------------------------------------------------------------------------
-- 5. Diet Plans (PT Members)
-- -----------------------------------------------------------------------------
create table if not exists public.diets (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    member_id uuid unique not null references public.members(id) on delete cascade,
    trainer_id uuid references public.trainers(id) on delete set null,
    target_calories integer not null default 2400,
    target_protein integer not null default 160,
    target_carbs integer not null default 260,
    target_fat integer not null default 70,
    meals jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.diets add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_diets_gym on public.diets(gym_id);

-- -----------------------------------------------------------------------------
-- 6. PT Sessions
-- -----------------------------------------------------------------------------
create table if not exists public.sessions (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    trainer_id uuid references public.trainers(id) on delete set null,
    member_id uuid references public.members(id) on delete cascade,
    client_name text not null,
    date date not null,
    time_from text not null,
    time_to text,
    notes text,
    status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'Cancelled')),
    created_at timestamptz not null default now()
);

alter table public.sessions add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_sessions_gym on public.sessions(gym_id);
create index if not exists idx_sessions_date on public.sessions(date);
create index if not exists idx_sessions_member on public.sessions(member_id);

-- -----------------------------------------------------------------------------
-- 7. Body Composition Progress Logs & Photos
-- -----------------------------------------------------------------------------
create table if not exists public.progress_logs (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    member_id uuid not null references public.members(id) on delete cascade,
    date date not null default current_date,
    weight numeric(5,2),
    bmi numeric(4,1),
    body_fat numeric(4,1),
    fat_free_weight numeric(5,2),
    visceral_fat integer,
    muscle_mass numeric(5,2),
    bone_mass numeric(4,2),
    body_water numeric(4,1),
    metabolic_age integer,
    created_at timestamptz not null default now()
);

alter table public.progress_logs add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_progress_gym on public.progress_logs(gym_id);
create index if not exists idx_progress_member_date on public.progress_logs(member_id, date);

create table if not exists public.progress_photos (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    member_id uuid not null references public.members(id) on delete cascade,
    photo_url text not null,
    caption text,
    taken_at date not null default current_date,
    created_at timestamptz not null default now()
);

alter table public.progress_photos add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_photos_gym on public.progress_photos(gym_id);

-- -----------------------------------------------------------------------------
-- 8. Attendance (Client QR Check-ins & Trainer Shifts)
-- -----------------------------------------------------------------------------
create table if not exists public.client_attendance (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    member_id uuid not null references public.members(id) on delete cascade,
    member_name text not null,
    date date not null default current_date,
    time text not null,
    marked_by uuid references public.trainers(id) on delete set null,
    created_at timestamptz not null default now()
);

alter table public.client_attendance add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_client_att_gym on public.client_attendance(gym_id);
create index if not exists idx_client_att_member on public.client_attendance(member_id, date);

create table if not exists public.trainer_attendance (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    trainer_id uuid not null references public.trainers(id) on delete cascade,
    date date not null default current_date,
    check_in text,
    check_out text,
    status text default 'Present',
    created_at timestamptz not null default now(),
    unique (trainer_id, date)
);

alter table public.trainer_attendance add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_trainer_att_gym on public.trainer_attendance(gym_id);

-- -----------------------------------------------------------------------------
-- 9. Notifications, Messages & Gym Settings
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    title text not null,
    message text not null,
    audience text not null default 'all',
    channel text not null default 'Push Notification',
    recipient_count integer not null default 0,
    sent_by uuid references public.profiles(id) on delete set null,
    sent_at timestamptz not null default now()
);

alter table public.notifications add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_notifications_gym on public.notifications(gym_id);

create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    sender_id uuid not null references public.profiles(id) on delete cascade,
    receiver_id uuid not null references public.profiles(id) on delete cascade,
    content text not null,
    sent_at timestamptz not null default now()
);

alter table public.messages add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create index if not exists idx_messages_gym on public.messages(gym_id);
create index if not exists idx_messages_pair on public.messages(sender_id, receiver_id, sent_at);

create table if not exists public.gym_settings (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid unique references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    owner_id uuid unique references public.profiles(id) on delete cascade,
    gym_name text not null default 'Forge Fitness Hub',
    currency text not null default 'INR (₹)',
    logo_url text,
    theme text not null default 'dark',
    tiers jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now()
);

alter table public.gym_settings add column if not exists gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id();
create unique index if not exists idx_gym_settings_gym_unique on public.gym_settings(gym_id);

-- -----------------------------------------------------------------------------
-- 9b. Payments Ledger
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
    id uuid primary key default gen_random_uuid(),
    gym_id uuid references public.gyms(id) on delete cascade default public.current_user_gym_id(),
    member_id uuid references public.members(id) on delete set null,
    member_name text not null,
    member_email text,
    plan_id text,
    plan_name text,
    membership_type text not null default 'regular',
    amount numeric(10,2) not null default 0,
    discount numeric(10,2) not null default 0,
    payment_method text not null default 'UPI',
    receipt_no text not null,
    paid_at date not null default current_date,
    created_at timestamptz not null default now()
);

create index if not exists idx_payments_gym_date on public.payments(gym_id, paid_at desc);
alter table public.payments enable row level security;

drop policy if exists "owner_all_payments" on public.payments;
create policy "owner_all_payments" on public.payments
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "member_own_payments" on public.payments;
create policy "member_own_payments" on public.payments
    for select
    using (
        gym_id = public.current_user_gym_id()
        and member_id in (select id from public.members where profile_id = auth.uid())
    );

-- -----------------------------------------------------------------------------
-- 10. Auth Triggers & Tenant-Isolated RPCs
-- -----------------------------------------------------------------------------

-- Auto-create profile row, isolate each new owner into a brand-new gym_id,
-- bind pre-created members/trainers to their existing gym_id, and bind
-- self-registered members only to the gym matching their Gym Join Code.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_requested_role text := coalesce(new.raw_user_meta_data->>'role', 'member');
    v_role text := 'member';
    v_name text := coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1));
    v_gym_name text := coalesce(nullif(trim(new.raw_user_meta_data->>'gym_name'), ''), 'Forge Fitness Hub');
    v_must_reset boolean := coalesce((new.raw_user_meta_data->>'must_reset_password')::boolean, false);
    v_join_code text := upper(trim(coalesce(new.raw_user_meta_data->>'gym_code', '')));
    v_meta_gym_id uuid;
    v_gym_id uuid := null;
    v_pre_member record;
    v_pre_trainer record;
begin
    begin
        v_meta_gym_id := nullif(trim(coalesce(new.raw_user_meta_data->>'gym_id', '')), '')::uuid;
    exception when others then
        v_meta_gym_id := null;
    end;

    -- 1. Check if an Owner pre-created this member or trainer by email
    select id, gym_id into v_pre_member
    from public.members
    where lower(email) = lower(new.email)
    limit 1;

    select id, gym_id into v_pre_trainer
    from public.trainers
    where lower(email) = lower(new.email)
    limit 1;

    if v_pre_trainer.id is not null then
        v_role := 'trainer';
        v_gym_id := v_pre_trainer.gym_id;
    elsif v_pre_member.id is not null then
        v_role := 'member';
        v_gym_id := v_pre_member.gym_id;
    elsif v_requested_role = 'owner' then
        -- Self-registered owner ALWAYS gets a brand-new isolated gym tenant; never shares existing gym data
        v_role := 'owner';
        insert into public.gyms (name, join_code, owner_id)
        values (v_gym_name, public.generate_gym_join_code(), new.id)
        returning id into v_gym_id;
    else
        -- Self-signup cannot escalate to 'trainer' without an Owner pre-created trainer row
        v_role := 'member';
        if v_join_code <> '' then
            select id, name into v_gym_id, v_gym_name
            from public.gyms
            where upper(join_code) = v_join_code
            limit 1;
        elsif v_meta_gym_id is not null then
            select id, name into v_gym_id, v_gym_name
            from public.gyms
            where id = v_meta_gym_id
            limit 1;
        end if;
    end if;

    insert into public.profiles (id, gym_id, role, name, email, gym_name, must_reset_password, role_record_created)
    values (new.id, v_gym_id, v_role, v_name, new.email, v_gym_name, v_must_reset, (v_role in ('trainer', 'member') and v_gym_id is not null))
    on conflict (id) do nothing;

    if v_role = 'owner' and v_gym_id is not null then
        insert into public.gym_settings (gym_id, owner_id, gym_name)
        values (v_gym_id, new.id, v_gym_name)
        on conflict (gym_id) do nothing;
    elsif v_role = 'trainer' and v_gym_id is not null then
        update public.trainers
        set profile_id = new.id
        where id = v_pre_trainer.id and profile_id is null;
    elsif v_role = 'member' and v_gym_id is not null then
        if v_pre_member.id is not null then
            update public.members
            set profile_id = new.id
            where id = v_pre_member.id and profile_id is null;
        else
            insert into public.members (gym_id, profile_id, name, email, membership_type, status, join_date, amount_paid)
            values (v_gym_id, new.id, v_name, new.email, 'regular', 'active', current_date, 0)
            on conflict (email) do update
                set profile_id = coalesce(public.members.profile_id, excluded.profile_id),
                    gym_id = coalesce(public.members.gym_id, excluded.gym_id);
        end if;
    end if;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- Idempotent RPC so pre-created members/trainers link cleanly on first login within their gym_id.
-- Never regenerates rows for deleted/revoked users or creates uninvited cross-tenant rows.
create or replace function public.link_own_role_record()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid   uuid := auth.uid();
    v_prof  record;
begin
    if v_uid is null then
        return;
    end if;

    select id, gym_id, role, name, email, deleted_at, role_record_created into v_prof
    from public.profiles
    where id = v_uid;

    if not found or v_prof.deleted_at is not null then
        return;
    end if;

    if v_prof.role = 'trainer' then
        update public.trainers
        set profile_id = v_uid
        where profile_id is null
          and lower(email) = lower(v_prof.email)
          and (v_prof.gym_id is null or gym_id = v_prof.gym_id);

        if exists (select 1 from public.trainers where profile_id = v_uid) then
            update public.profiles
            set role_record_created = true,
                gym_id = coalesce(gym_id, (select gym_id from public.trainers where profile_id = v_uid limit 1))
            where id = v_uid;
        end if;
    elsif v_prof.role = 'member' then
        update public.members
        set profile_id = v_uid
        where profile_id is null
          and lower(email) = lower(v_prof.email)
          and (v_prof.gym_id is null or gym_id = v_prof.gym_id);

        if exists (select 1 from public.members where profile_id = v_uid) then
            update public.profiles
            set role_record_created = true,
                gym_id = coalesce(gym_id, (select gym_id from public.members where profile_id = v_uid limit 1))
            where id = v_uid;
        elsif v_prof.gym_id is not null and not coalesce(v_prof.role_record_created, false) then
            insert into public.members (gym_id, profile_id, name, email, membership_type, status, join_date, amount_paid)
            values (v_prof.gym_id, v_uid, v_prof.name, v_prof.email, 'regular', 'active', current_date, 0)
            on conflict (email) do update set profile_id = v_uid;
            update public.profiles set role_record_created = true where id = v_uid;
        end if;
    end if;
end;
$$;

-- Allow an authenticated user without a gym yet to join a gym using a valid Gym Join Code
create or replace function public.join_gym_by_code(p_join_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid uuid := auth.uid();
    v_prof record;
    v_gym record;
begin
    if v_uid is null or p_join_code is null or trim(p_join_code) = '' then
        return null;
    end if;

    select id, gym_id, role, name, email, deleted_at into v_prof
    from public.profiles
    where id = v_uid;

    if not found or v_prof.deleted_at is not null then
        return null;
    end if;

    select id, name into v_gym
    from public.gyms
    where upper(join_code) = upper(trim(p_join_code))
    limit 1;

    if not found then
        return null;
    end if;

    update public.profiles
    set gym_id = v_gym.id,
        gym_name = v_gym.name,
        role = case when role = 'owner' then 'owner' else 'member' end,
        role_record_created = true
    where id = v_uid;

    insert into public.members (gym_id, profile_id, name, email, membership_type, status, join_date, amount_paid)
    values (v_gym.id, v_uid, v_prof.name, v_prof.email, 'regular', 'active', current_date, 0)
    on conflict (email) do update
        set profile_id = v_uid,
            gym_id = v_gym.id;

    return v_gym.id;
end;
$$;

-- Revoke login access when an owner deletes a member or trainer in their gym
create or replace function public.revoke_deleted_user(p_profile_id uuid default null, p_email text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_gym_id uuid := public.current_user_gym_id();
begin
    if public.current_user_role() <> 'owner' or v_gym_id is null then
        return;
    end if;

    update public.profiles
    set deleted_at = now(),
        role_record_created = true
    where gym_id = v_gym_id
      and (
          (p_profile_id is not null and id = p_profile_id)
          or (p_email is not null and lower(email) = lower(p_email))
      );
end;
$$;

-- Restore access if an owner intentionally re-adds a previously deleted email in their gym
create or replace function public.restore_user_access(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_gym_id uuid := public.current_user_gym_id();
begin
    if public.current_user_role() <> 'owner' or v_gym_id is null or p_email is null then
        return;
    end if;

    update public.profiles
    set deleted_at = null
    where gym_id = v_gym_id
      and lower(email) = lower(p_email);
end;
$$;

-- Tenant-scoped leaderboard RPC so members only see rankings within their own gym_id
create or replace function public.get_leaderboard()
returns table (
    id uuid,
    profile_id uuid,
    name text,
    points integer,
    streak integer,
    total_workouts integer,
    badges text[]
)
language sql
stable
security definer
set search_path = public
as $$
    select m.id, m.profile_id, m.name, m.points, m.streak, m.total_workouts, m.badges
    from public.members m
    where auth.role() = 'authenticated'
      and m.gym_id = public.current_user_gym_id()
    order by m.points desc;
$$;

-- =============================================================================
-- 11. Row-Level Security (Strict gym_id Tenant Isolation on Every Table)
-- =============================================================================
alter table public.gyms enable row level security;
alter table public.profiles enable row level security;
alter table public.trainers enable row level security;
alter table public.members enable row level security;
alter table public.programs enable row level security;
alter table public.workouts enable row level security;
alter table public.diets enable row level security;
alter table public.sessions enable row level security;
alter table public.progress_logs enable row level security;
alter table public.progress_photos enable row level security;
alter table public.client_attendance enable row level security;
alter table public.trainer_attendance enable row level security;
alter table public.notifications enable row level security;
alter table public.messages enable row level security;
alter table public.gym_settings enable row level security;

-- Gyms: authenticated users can read ONLY their own gym
drop policy if exists "gyms_select_own" on public.gyms;
create policy "gyms_select_own" on public.gyms
    for select using (id = public.current_user_gym_id() or owner_id = auth.uid());

drop policy if exists "gyms_update_owner" on public.gyms;
create policy "gyms_update_owner" on public.gyms
    for update using (id = public.current_user_gym_id() and public.current_user_role() = 'owner');

-- Profiles: own profile or owner/trainer within SAME gym_id
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
    for select using (
        id = auth.uid()
        or (gym_id = public.current_user_gym_id() and public.current_user_role() in ('owner', 'trainer'))
    );

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
    for update using (id = auth.uid());

drop policy if exists "owner_update_profiles" on public.profiles;
create policy "owner_update_profiles" on public.profiles
    for update using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

-- Owners: full access ONLY within their own gym_id
drop policy if exists "owner_all_trainers" on public.trainers;
create policy "owner_all_trainers" on public.trainers
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_members" on public.members;
create policy "owner_all_members" on public.members
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_programs" on public.programs;
create policy "owner_all_programs" on public.programs
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_workouts" on public.workouts;
create policy "owner_all_workouts" on public.workouts
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_diets" on public.diets;
create policy "owner_all_diets" on public.diets
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_sessions" on public.sessions;
create policy "owner_all_sessions" on public.sessions
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_progress_logs" on public.progress_logs;
create policy "owner_all_progress_logs" on public.progress_logs
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_progress_photos" on public.progress_photos;
create policy "owner_all_progress_photos" on public.progress_photos
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_client_attendance" on public.client_attendance;
create policy "owner_all_client_attendance" on public.client_attendance
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_trainer_attendance" on public.trainer_attendance;
create policy "owner_all_trainer_attendance" on public.trainer_attendance
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_notifications" on public.notifications;
create policy "owner_all_notifications" on public.notifications
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

drop policy if exists "owner_all_settings" on public.gym_settings;
create policy "owner_all_settings" on public.gym_settings
    for all
    using (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'owner' and gym_id = public.current_user_gym_id());

-- Trainers & Members policies (strictly scoped to gym_id)
drop policy if exists "authenticated_read_trainers" on public.trainers;
create policy "authenticated_read_trainers" on public.trainers
    for select using (gym_id = public.current_user_gym_id());

drop policy if exists "trainer_update_own" on public.trainers;
create policy "trainer_update_own" on public.trainers
    for update using (profile_id = auth.uid() and gym_id = public.current_user_gym_id());

drop policy if exists "trainer_insert_own" on public.trainers;
create policy "trainer_insert_own" on public.trainers
    for insert with check (profile_id = auth.uid() and gym_id = public.current_user_gym_id());

drop policy if exists "member_own_record" on public.members;
create policy "member_own_record" on public.members
    for select using (
        gym_id = public.current_user_gym_id()
        and (profile_id = auth.uid() or public.current_user_role() = 'trainer')
    );

drop policy if exists "member_insert_own" on public.members;
create policy "member_insert_own" on public.members
    for insert with check (profile_id = auth.uid() and gym_id = public.current_user_gym_id());

drop policy if exists "member_update_own" on public.members;
create policy "member_update_own" on public.members
    for update using (profile_id = auth.uid() and gym_id = public.current_user_gym_id());

drop policy if exists "trainer_update_clients" on public.members;
create policy "trainer_update_clients" on public.members
    for update using (
        public.current_user_role() = 'trainer'
        and gym_id = public.current_user_gym_id()
        and trainer_id in (select id from public.trainers where profile_id = auth.uid())
    );

-- Programs
drop policy if exists "trainer_all_programs" on public.programs;
create policy "trainer_all_programs" on public.programs
    for all
    using (public.current_user_role() = 'trainer' and gym_id = public.current_user_gym_id())
    with check (public.current_user_role() = 'trainer' and gym_id = public.current_user_gym_id());

drop policy if exists "authenticated_read_programs" on public.programs;
create policy "authenticated_read_programs" on public.programs
    for select using (gym_id = public.current_user_gym_id());

-- Workouts
drop policy if exists "trainer_assigned_workouts" on public.workouts;
create policy "trainer_assigned_workouts" on public.workouts
    for all
    using (
        gym_id = public.current_user_gym_id()
        and (
            public.current_user_role() = 'trainer'
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    )
    with check (
        gym_id = public.current_user_gym_id()
        and (
            public.current_user_role() = 'trainer'
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    );

-- Diets
drop policy if exists "trainer_assigned_diets" on public.diets;
create policy "trainer_assigned_diets" on public.diets
    for all
    using (
        gym_id = public.current_user_gym_id()
        and (
            public.current_user_role() = 'trainer'
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    )
    with check (
        gym_id = public.current_user_gym_id()
        and (
            public.current_user_role() = 'trainer'
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    );

-- Sessions
drop policy if exists "trainer_member_sessions" on public.sessions;
create policy "trainer_member_sessions" on public.sessions
    for all
    using (
        gym_id = public.current_user_gym_id()
        and (
            trainer_id in (select id from public.trainers where profile_id = auth.uid())
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    )
    with check (
        gym_id = public.current_user_gym_id()
        and (
            trainer_id in (select id from public.trainers where profile_id = auth.uid())
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    );

-- Progress logs & photos
drop policy if exists "trainer_member_progress_logs" on public.progress_logs;
create policy "trainer_member_progress_logs" on public.progress_logs
    for all
    using (
        gym_id = public.current_user_gym_id()
        and member_id in (
            select id from public.members
            where profile_id = auth.uid()
               or trainer_id in (select id from public.trainers where profile_id = auth.uid())
        )
    )
    with check (
        gym_id = public.current_user_gym_id()
        and member_id in (
            select id from public.members
            where profile_id = auth.uid()
               or trainer_id in (select id from public.trainers where profile_id = auth.uid())
        )
    );

drop policy if exists "trainer_member_progress_photos" on public.progress_photos;
create policy "trainer_member_progress_photos" on public.progress_photos
    for all
    using (
        gym_id = public.current_user_gym_id()
        and member_id in (
            select id from public.members
            where profile_id = auth.uid()
               or trainer_id in (select id from public.trainers where profile_id = auth.uid())
        )
    )
    with check (
        gym_id = public.current_user_gym_id()
        and member_id in (
            select id from public.members
            where profile_id = auth.uid()
               or trainer_id in (select id from public.trainers where profile_id = auth.uid())
        )
    );

-- Attendance
drop policy if exists "trainer_member_client_attendance" on public.client_attendance;
create policy "trainer_member_client_attendance" on public.client_attendance
    for all
    using (
        gym_id = public.current_user_gym_id()
        and (
            public.current_user_role() = 'trainer'
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    )
    with check (
        gym_id = public.current_user_gym_id()
        and (
            public.current_user_role() = 'trainer'
            or member_id in (select id from public.members where profile_id = auth.uid())
        )
    );

drop policy if exists "trainer_own_attendance" on public.trainer_attendance;
create policy "trainer_own_attendance" on public.trainer_attendance
    for all
    using (
        gym_id = public.current_user_gym_id()
        and trainer_id in (select id from public.trainers where profile_id = auth.uid())
    )
    with check (
        gym_id = public.current_user_gym_id()
        and trainer_id in (select id from public.trainers where profile_id = auth.uid())
    );

-- Messages: sender or receiver within same gym_id
drop policy if exists "messages_own" on public.messages;
create policy "messages_own" on public.messages
    for all
    using (gym_id = public.current_user_gym_id() and (sender_id = auth.uid() or receiver_id = auth.uid()))
    with check (gym_id = public.current_user_gym_id() and sender_id = auth.uid());

-- Notifications & Gym Settings: scoped strictly to gym_id
drop policy if exists "notifications_read_all" on public.notifications;
create policy "notifications_read_all" on public.notifications
    for select using (gym_id = public.current_user_gym_id());

drop policy if exists "authenticated_read_settings" on public.gym_settings;
create policy "authenticated_read_settings" on public.gym_settings
    for select using (gym_id = public.current_user_gym_id());

-- =============================================================================
-- 12. Backfill Existing Gyms & Legacy Records (Idempotent)
-- =============================================================================
do $$
declare
    v_default_gym_id uuid;
    v_owner record;
begin
    -- Create a gym for each existing owner profile that does not yet have a gym_id
    for v_owner in
        select id, coalesce(nullif(trim(gym_name), ''), 'Forge Fitness Hub') as gname
        from public.profiles
        where role = 'owner' and gym_id is null
        order by created_at asc
    loop
        insert into public.gyms (name, join_code, owner_id)
        values (v_owner.gname, public.generate_gym_join_code(), v_owner.id)
        returning id into v_default_gym_id;

        update public.profiles set gym_id = v_default_gym_id where id = v_owner.id;
    end loop;

    -- Fallback gym if only non-owner rows exist
    select id into v_default_gym_id from public.gyms order by created_at asc limit 1;
    if v_default_gym_id is null then
        insert into public.gyms (name, join_code)
        values ('Forge Fitness Hub', public.generate_gym_join_code())
        returning id into v_default_gym_id;
    end if;

    update public.profiles set gym_id = v_default_gym_id where gym_id is null;
    update public.trainers set gym_id = v_default_gym_id where gym_id is null;
    update public.members set gym_id = v_default_gym_id where gym_id is null;
    update public.programs set gym_id = v_default_gym_id where gym_id is null;
    update public.workouts set gym_id = v_default_gym_id where gym_id is null;
    update public.diets set gym_id = v_default_gym_id where gym_id is null;
    update public.sessions set gym_id = v_default_gym_id where gym_id is null;
    update public.progress_logs set gym_id = v_default_gym_id where gym_id is null;
    update public.progress_photos set gym_id = v_default_gym_id where gym_id is null;
    update public.client_attendance set gym_id = v_default_gym_id where gym_id is null;
    update public.trainer_attendance set gym_id = v_default_gym_id where gym_id is null;
    update public.notifications set gym_id = v_default_gym_id where gym_id is null;
    update public.messages set gym_id = v_default_gym_id where gym_id is null;
    update public.gym_settings gs
    set gym_id = coalesce((select p.gym_id from public.profiles p where p.id = gs.owner_id), v_default_gym_id)
    where gs.gym_id is null;
end $$;

update public.trainers t
set profile_id = p.id
from public.profiles p
where p.role = 'trainer'
  and t.profile_id is null
  and lower(t.email) = lower(p.email)
  and t.gym_id = p.gym_id;

update public.members m
set profile_id = p.id
from public.profiles p
where p.role = 'member'
  and m.profile_id is null
  and lower(m.email) = lower(p.email)
  and m.gym_id = p.gym_id;

update public.profiles p
set role_record_created = true
where not coalesce(p.role_record_created, false)
  and (
      exists (select 1 from public.trainers t where t.profile_id = p.id)
      or exists (select 1 from public.members m where m.profile_id = p.id)
  );

-- =============================================================================
-- 13. Enable Supabase Realtime for Cross-Device Sync
-- =============================================================================
do $$
declare
    tbl text;
    tables text[] := array[
        'gyms', 'members', 'trainers', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments'
    ];
begin
    foreach tbl in array tables loop
        if not exists (
            select 1
            from pg_publication_tables
            where pubname = 'supabase_realtime'
              and schemaname = 'public'
              and tablename = tbl
        ) then
            execute format('alter publication supabase_realtime add table public.%I', tbl);
        end if;
    end loop;
end $$;
