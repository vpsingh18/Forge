-- =============================================================================
-- Forge Gym Management — Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Safe to re-run in the Supabase SQL Editor (Dashboard -> SQL Editor).
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Profiles (1-to-1 with auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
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

alter table public.profiles add column if not exists must_reset_password boolean not null default false;
alter table public.profiles add column if not exists role_record_created boolean not null default false;
alter table public.profiles add column if not exists deleted_at timestamptz;

-- Helper function to read current user's role cleanly in RLS policies
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles where id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- 2. Trainers
-- -----------------------------------------------------------------------------
create table if not exists public.trainers (
    id uuid primary key default gen_random_uuid(),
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

-- -----------------------------------------------------------------------------
-- 3. Members
-- -----------------------------------------------------------------------------
create table if not exists public.members (
    id uuid primary key default gen_random_uuid(),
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

-- Ensure columns exist if upgrading from an earlier schema version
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

create index if not exists idx_members_trainer on public.members(trainer_id);
create index if not exists idx_members_expiry on public.members(expiry_date);

-- Auto-create profile row AND link/create trainer or member row when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_role text := coalesce(new.raw_user_meta_data->>'role', 'member');
    v_name text := coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1));
    v_gym  text := coalesce(new.raw_user_meta_data->>'gym_name', 'Forge Fitness Hub');
    v_must_reset boolean := coalesce((new.raw_user_meta_data->>'must_reset_password')::boolean, false);
begin
    insert into public.profiles (id, role, name, email, gym_name, must_reset_password, role_record_created)
    values (new.id, v_role, v_name, new.email, v_gym, v_must_reset, (v_role in ('trainer', 'member')))
    on conflict (id) do nothing;

    if v_role = 'trainer' then
        insert into public.trainers (profile_id, name, email, specialization, status, join_date)
        values (new.id, v_name, new.email, 'General Conditioning', 'active', current_date)
        on conflict (email) do update
            set profile_id = coalesce(public.trainers.profile_id, excluded.profile_id);
    elsif v_role = 'member' then
        insert into public.members (profile_id, name, email, membership_type, status, join_date, amount_paid)
        values (new.id, v_name, new.email, 'regular', 'active', current_date, 0)
        on conflict (email) do update
            set profile_id = coalesce(public.members.profile_id, excluded.profile_id);
    end if;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- Idempotent RPC so existing users or owner-precreated members/trainers link on login.
-- Never regenerates rows for deleted/revoked users or profiles whose record was already created and later deleted.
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

    select id, role, name, email, deleted_at, role_record_created into v_prof
    from public.profiles
    where id = v_uid;

    if not found or v_prof.deleted_at is not null then
        return;
    end if;

    if v_prof.role = 'trainer' then
        update public.trainers
        set profile_id = v_uid
        where profile_id is null and lower(email) = lower(v_prof.email);

        if exists (select 1 from public.trainers where profile_id = v_uid) then
            update public.profiles set role_record_created = true where id = v_uid and not role_record_created;
        elsif not coalesce(v_prof.role_record_created, false) then
            insert into public.trainers (profile_id, name, email, specialization, status, join_date)
            values (v_uid, v_prof.name, v_prof.email, 'General Conditioning', 'active', current_date)
            on conflict (email) do update set profile_id = v_uid;
            update public.profiles set role_record_created = true where id = v_uid;
        end if;
    elsif v_prof.role = 'member' then
        update public.members
        set profile_id = v_uid
        where profile_id is null and lower(email) = lower(v_prof.email);

        if exists (select 1 from public.members where profile_id = v_uid) then
            update public.profiles set role_record_created = true where id = v_uid and not role_record_created;
        elsif not coalesce(v_prof.role_record_created, false) then
            insert into public.members (profile_id, name, email, membership_type, status, join_date, amount_paid)
            values (v_uid, v_prof.name, v_prof.email, 'regular', 'active', current_date, 0)
            on conflict (email) do update set profile_id = v_uid;
            update public.profiles set role_record_created = true where id = v_uid;
        end if;
    end if;
end;
$$;

-- Revoke login access when an owner deletes a member or trainer so they cannot regenerate on login
create or replace function public.revoke_deleted_user(p_profile_id uuid default null, p_email text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if public.current_user_role() <> 'owner' then
        return;
    end if;

    update public.profiles
    set deleted_at = now(),
        role_record_created = true
    where (p_profile_id is not null and id = p_profile_id)
       or (p_email is not null and lower(email) = lower(p_email));
end;
$$;

-- Restore access if an owner intentionally re-adds a previously deleted email
create or replace function public.restore_user_access(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if public.current_user_role() <> 'owner' or p_email is null then
        return;
    end if;

    update public.profiles
    set deleted_at = null
    where lower(email) = lower(p_email);
end;
$$;

-- Safe leaderboard RPC so members see gym rankings without exposing PII (email/phone/fees)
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
    order by m.points desc;
$$;

-- -----------------------------------------------------------------------------
-- 4. Workout Programs & Member Workouts
-- -----------------------------------------------------------------------------
create table if not exists public.programs (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    goal text,
    level text,
    days jsonb not null default '[]'::jsonb,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

create table if not exists public.workouts (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    trainer_id uuid references public.trainers(id) on delete set null,
    program_id uuid,
    name text not null,
    day text,
    exercises jsonb not null default '[]'::jsonb,
    created_at timestamptz not null default now()
);

alter table public.workouts add column if not exists program_id uuid;
create index if not exists idx_workouts_member on public.workouts(member_id);

-- -----------------------------------------------------------------------------
-- 5. Diet Plans (PT Members)
-- -----------------------------------------------------------------------------
create table if not exists public.diets (
    id uuid primary key default gen_random_uuid(),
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

-- -----------------------------------------------------------------------------
-- 6. PT Sessions
-- -----------------------------------------------------------------------------
create table if not exists public.sessions (
    id uuid primary key default gen_random_uuid(),
    trainer_id uuid references public.trainers(id) on delete set null,
    member_id uuid references public.members(id) on delete cascade,
    client_name text not null,
    date date not null,
    time_from text not null,
    time_to text,
    notes text,
    status text not null default 'Pending' check (status in ('Pending', 'Confirmed', 'Cancelled', 'Completed', 'No-show')),
    check_in text,
    check_out text,
    created_at timestamptz not null default now()
);

-- Trainer T6: session attendance (Completed / No-show, check-in and check-out times)
alter table public.sessions add column if not exists check_in text;
alter table public.sessions add column if not exists check_out text;
alter table public.sessions drop constraint if exists sessions_status_check;
alter table public.sessions add constraint sessions_status_check
    check (status in ('Pending', 'Confirmed', 'Cancelled', 'Completed', 'No-show'));

create index if not exists idx_sessions_date on public.sessions(date);
create index if not exists idx_sessions_member on public.sessions(member_id);

-- -----------------------------------------------------------------------------
-- 7. Body Composition Progress Logs & Photos
-- -----------------------------------------------------------------------------
create table if not exists public.progress_logs (
    id uuid primary key default gen_random_uuid(),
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

create index if not exists idx_progress_member_date on public.progress_logs(member_id, date);

create table if not exists public.progress_photos (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    photo_url text not null,
    caption text,
    taken_at date not null default current_date,
    created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 8. Attendance (Client QR Check-ins & Trainer Shifts)
-- -----------------------------------------------------------------------------
create table if not exists public.client_attendance (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    member_name text not null,
    date date not null default current_date,
    time text not null,
    marked_by uuid references public.trainers(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists idx_client_att_member on public.client_attendance(member_id, date);

create table if not exists public.trainer_attendance (
    id uuid primary key default gen_random_uuid(),
    trainer_id uuid not null references public.trainers(id) on delete cascade,
    date date not null default current_date,
    check_in text,
    check_out text,
    status text default 'Present',
    created_at timestamptz not null default now(),
    unique (trainer_id, date)
);

-- -----------------------------------------------------------------------------
-- 9. Notifications, Messages & Gym Settings
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    message text not null,
    audience text not null default 'all',
    channel text not null default 'Push Notification',
    recipient_count integer not null default 0,
    sent_by uuid references public.profiles(id) on delete set null,
    sent_at timestamptz not null default now()
);

create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    sender_id uuid not null references public.profiles(id) on delete cascade,
    receiver_id uuid not null references public.profiles(id) on delete cascade,
    content text not null,
    sent_at timestamptz not null default now()
);

create index if not exists idx_messages_pair on public.messages(sender_id, receiver_id, sent_at);

create table if not exists public.gym_settings (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid unique references public.profiles(id) on delete cascade,
    gym_name text not null default 'Forge Fitness Hub',
    currency text not null default 'INR (₹)',
    logo_url text,
    theme text not null default 'dark',
    tiers jsonb not null default '[]'::jsonb,
    updated_at timestamptz not null default now()
);

-- Individual payment records; member_id is nulled (not cascaded) on member delete so revenue history survives
create table if not exists public.payments (
    id uuid primary key default gen_random_uuid(),
    member_id uuid references public.members(id) on delete set null,
    member_name text,
    amount numeric(10,2) not null check (amount > 0),
    paid_at timestamptz not null default now(),
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

alter table public.payments add column if not exists method text check (method in ('Cash', 'UPI', 'Card'));

create index if not exists idx_payments_member on public.payments(member_id);
create index if not exists idx_payments_paid_at on public.payments(paid_at);
-- New tables are not auto-granted to API roles on this project; RLS below still restricts rows
grant select, insert, update, delete on public.payments to authenticated;

-- One row per owner "Renew" action, for the renewal-rate KPI. member_id is nulled on member delete so history survives.
-- kind: 'renewal' if renewed by previous_expiry + 15 days (or earlier), else 'rejoin' (churned, then rejoined).
-- plan_change compares the old and new plans' total list prices.
create table if not exists public.membership_renewals (
    id uuid primary key default gen_random_uuid(),
    member_id uuid references public.members(id) on delete set null,
    previous_expiry date not null,
    new_expiry date,
    previous_plan_id text,
    new_plan_id text,
    kind text not null check (kind in ('renewal', 'rejoin')),
    plan_change text not null default 'none' check (plan_change in ('none', 'upsell', 'downgrade')),
    renewed_at timestamptz not null default now(),
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);

create index if not exists idx_membership_renewals_member on public.membership_renewals(member_id);
create index if not exists idx_membership_renewals_previous_expiry on public.membership_renewals(previous_expiry);
grant select, insert, update, delete on public.membership_renewals to authenticated;

-- Member ratings of their trainer: one per member per trainer, editable; the latest value counts
create table if not exists public.trainer_ratings (
    id uuid primary key default gen_random_uuid(),
    trainer_id uuid not null references public.trainers(id) on delete cascade,
    member_id uuid not null references public.members(id) on delete cascade,
    rating smallint not null check (rating between 1 and 5),
    comment text,
    updated_at timestamptz not null default now(),
    unique (trainer_id, member_id)
);

create index if not exists idx_trainer_ratings_trainer on public.trainer_ratings(trainer_id);
grant select, insert, update on public.trainer_ratings to authenticated;

-- Average and count per trainer for everyone signed in; individual ratings stay private (owner + the member who rated)
create or replace function public.get_trainer_ratings()
returns table (trainer_id uuid, avg_rating numeric, rating_count integer)
language sql
stable
security definer
set search_path = public
as $$
    select r.trainer_id, round(avg(r.rating), 1), count(*)::integer
    from public.trainer_ratings r
    where auth.role() = 'authenticated'
    group by r.trainer_id;
$$;
grant execute on function public.get_trainer_ratings() to authenticated;

-- Owner-created challenges. Progress is computed in the app from client_attendance / workout_logs
-- dated between start_date and end_date (inclusive).
create table if not exists public.challenges (
    id uuid primary key default gen_random_uuid(),
    title text not null,
    description text,
    metric text not null check (metric in ('checkins', 'workouts', 'kcal')),
    target integer not null check (target > 0),
    reward_points integer not null default 0 check (reward_points >= 0),
    badge text,
    start_date date not null,
    end_date date not null,
    created_by uuid references public.profiles(id) on delete set null,
    created_at timestamptz not null default now(),
    check (end_date >= start_date)
);
grant select, insert, update, delete on public.challenges to authenticated;

-- One row per member per joined challenge; completed_at is set once, when the reward is claimed
create table if not exists public.challenge_participants (
    id uuid primary key default gen_random_uuid(),
    challenge_id uuid not null references public.challenges(id) on delete cascade,
    member_id uuid not null references public.members(id) on delete cascade,
    joined_at timestamptz not null default now(),
    completed_at timestamptz,
    unique (challenge_id, member_id)
);
create index if not exists idx_challenge_participants_member on public.challenge_participants(member_id);
grant select, insert, update, delete on public.challenge_participants to authenticated;

-- One row per workout a member marks complete; kcal from the MET formula at completion time.
-- log_date is the member's local calendar day (sent by the app), so a workout counts once per local day.
create table if not exists public.workout_logs (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    workout_id uuid references public.workouts(id) on delete set null,
    kcal integer not null default 0 check (kcal >= 0),
    log_date date not null,
    completed_at timestamptz not null default now()
);
create index if not exists idx_workout_logs_member on public.workout_logs(member_id, completed_at);
create unique index if not exists uq_workout_logs_member_workout_day on public.workout_logs(member_id, workout_id, log_date);
grant select, insert, delete on public.workout_logs to authenticated;

-- =============================================================================
-- 10. Row-Level Security (RLS)
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.trainers enable row level security;
alter table public.members enable row level security;
alter table public.trainer_ratings enable row level security;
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
alter table public.payments enable row level security;
alter table public.membership_renewals enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_participants enable row level security;
alter table public.workout_logs enable row level security;

-- Profiles
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
    for select using (id = auth.uid() or public.current_user_role() in ('owner', 'trainer'));

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
    for update using (id = auth.uid());

drop policy if exists "owner_update_profiles" on public.profiles;
create policy "owner_update_profiles" on public.profiles
    for update using (public.current_user_role() = 'owner');

-- Owners: full access to gym tables
drop policy if exists "owner_all_trainers" on public.trainers;
create policy "owner_all_trainers" on public.trainers
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_members" on public.members;
create policy "owner_all_members" on public.members
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_payments" on public.payments;
create policy "owner_all_payments" on public.payments
    for all using (public.current_user_role() = 'owner');

-- Members may read (only) payments recorded against their own member record
drop policy if exists "member_read_own_payments" on public.payments;
create policy "member_read_own_payments" on public.payments
    for select using (
        member_id in (select id from public.members where profile_id = auth.uid())
    );

drop policy if exists "owner_all_membership_renewals" on public.membership_renewals;
create policy "owner_all_membership_renewals" on public.membership_renewals
    for all using (public.current_user_role() = 'owner');

-- Members may read (only) renewals recorded against their own member record
drop policy if exists "member_read_own_membership_renewals" on public.membership_renewals;
create policy "member_read_own_membership_renewals" on public.membership_renewals
    for select using (
        member_id in (select id from public.members where profile_id = auth.uid())
    );

drop policy if exists "owner_all_programs" on public.programs;
create policy "owner_all_programs" on public.programs
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_workouts" on public.workouts;
create policy "owner_all_workouts" on public.workouts
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_diets" on public.diets;
create policy "owner_all_diets" on public.diets
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_sessions" on public.sessions;
create policy "owner_all_sessions" on public.sessions
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_progress_logs" on public.progress_logs;
create policy "owner_all_progress_logs" on public.progress_logs
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_progress_photos" on public.progress_photos;
create policy "owner_all_progress_photos" on public.progress_photos
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_client_attendance" on public.client_attendance;
create policy "owner_all_client_attendance" on public.client_attendance
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_trainer_attendance" on public.trainer_attendance;
create policy "owner_all_trainer_attendance" on public.trainer_attendance
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_notifications" on public.notifications;
create policy "owner_all_notifications" on public.notifications
    for all using (public.current_user_role() = 'owner');

drop policy if exists "owner_all_settings" on public.gym_settings;
create policy "owner_all_settings" on public.gym_settings
    for all using (public.current_user_role() = 'owner');

-- Trainers & Members policies
drop policy if exists "authenticated_read_trainers" on public.trainers;
create policy "authenticated_read_trainers" on public.trainers
    for select using (auth.role() = 'authenticated');

drop policy if exists "trainer_update_own" on public.trainers;
create policy "trainer_update_own" on public.trainers
    for update using (profile_id = auth.uid());

drop policy if exists "trainer_insert_own" on public.trainers;
create policy "trainer_insert_own" on public.trainers
    for insert with check (profile_id = auth.uid());

drop policy if exists "member_own_record" on public.members;
create policy "member_own_record" on public.members
    for select using (
        profile_id = auth.uid()
        or public.current_user_role() = 'trainer'
    );

drop policy if exists "member_insert_own" on public.members;
create policy "member_insert_own" on public.members
    for insert with check (profile_id = auth.uid());

drop policy if exists "member_update_own" on public.members;
create policy "member_update_own" on public.members
    for update using (profile_id = auth.uid());

drop policy if exists "trainer_update_clients" on public.members;
create policy "trainer_update_clients" on public.members
    for update using (
        public.current_user_role() = 'trainer'
        and trainer_id in (select id from public.trainers where profile_id = auth.uid())
    );

-- RLS cannot restrict columns, so plan/payment fields, trainer_id, email and profile_id on members are guarded here: only the owner
-- (or server contexts with no auth.uid(), e.g. the sign-up trigger and service role) may set them.
-- Exception: a trainer may set trainer_id from empty to themselves (via claim_member).
create or replace function public.protect_member_plan_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if auth.uid() is null or public.current_user_role() = 'owner' then
        return new;
    end if;

    if tg_op = 'INSERT' then
        -- Self-created member rows always start with no plan and nothing paid
        new.membership_type := 'regular';
        new.plan_id := null;
        new.discount := 0;
        new.status := 'active';
        new.join_date := current_date;
        new.expiry_date := null;
        new.amount_paid := 0;
        new.trainer_id := null;
        return new;
    end if;

    if new.trainer_id is distinct from old.trainer_id
        and not (
            old.trainer_id is null
            and public.current_user_role() = 'trainer'
            and new.trainer_id in (select id from public.trainers where profile_id = auth.uid())
        ) then
        raise exception 'Only the gym owner can change a member''s trainer'
            using errcode = '42501';
    end if;

    -- Login identity: only a member linking an unlinked record to themselves (link_own_role_record) is allowed
    if new.email is distinct from old.email
        or (new.profile_id is distinct from old.profile_id
            and not (
                old.profile_id is null
                and new.profile_id = auth.uid()
                and public.current_user_role() = 'member'
            )) then
        raise exception 'Only the gym owner can change a member''s email or linked account'
            using errcode = '42501';
    end if;

    if new.membership_type is distinct from old.membership_type
        or new.plan_id is distinct from old.plan_id
        or new.discount is distinct from old.discount
        or new.status is distinct from old.status
        or new.join_date is distinct from old.join_date
        or new.expiry_date is distinct from old.expiry_date
        or new.amount_paid is distinct from old.amount_paid then
        raise exception 'Only the gym owner can change membership plan or payment details'
            using errcode = '42501';
    end if;

    return new;
end;
$$;

drop trigger if exists protect_member_plan_fields on public.members;
create trigger protect_member_plan_fields
    before insert or update on public.members
    for each row execute function public.protect_member_plan_fields();

-- Trainer assigns an unassigned member to themselves. Returns false if the member already has a trainer.
create or replace function public.claim_member(p_member_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
    v_trainer_id uuid;
begin
    if public.current_user_role() <> 'trainer' then
        return false;
    end if;

    select id into v_trainer_id from public.trainers where profile_id = auth.uid();
    if v_trainer_id is null then
        return false;
    end if;

    update public.members
    set trainer_id = v_trainer_id
    where id = p_member_id and trainer_id is null;

    return found;
end;
$$;

revoke execute on function public.claim_member(uuid) from public, anon;
grant execute on function public.claim_member(uuid) to authenticated;

-- Programs: trainers can create/read/delete; authenticated members can read assigned programs
drop policy if exists "trainer_all_programs" on public.programs;
create policy "trainer_all_programs" on public.programs
    for all using (public.current_user_role() = 'trainer');

drop policy if exists "authenticated_read_programs" on public.programs;
create policy "authenticated_read_programs" on public.programs
    for select using (auth.role() = 'authenticated');

-- Workouts: trainers manage client workouts; members read/update their own workouts
drop policy if exists "trainer_assigned_workouts" on public.workouts;
create policy "trainer_assigned_workouts" on public.workouts
    for all using (
        public.current_user_role() = 'trainer'
        or member_id in (select id from public.members where profile_id = auth.uid())
    );

-- Diets: trainers manage PT client diets; members read their own
drop policy if exists "trainer_assigned_diets" on public.diets;
create policy "trainer_assigned_diets" on public.diets
    for all using (
        public.current_user_role() = 'trainer'
        or member_id in (select id from public.members where profile_id = auth.uid())
    );

-- Sessions: trainers and members involved can read/create/update
drop policy if exists "trainer_member_sessions" on public.sessions;
create policy "trainer_member_sessions" on public.sessions
    for all using (
        trainer_id in (select id from public.trainers where profile_id = auth.uid())
        or member_id in (select id from public.members where profile_id = auth.uid())
    );

-- Progress logs & photos
drop policy if exists "trainer_member_progress_logs" on public.progress_logs;
create policy "trainer_member_progress_logs" on public.progress_logs
    for all using (
        member_id in (
            select id from public.members
            where profile_id = auth.uid()
               or trainer_id in (select id from public.trainers where profile_id = auth.uid())
        )
    );

drop policy if exists "trainer_member_progress_photos" on public.progress_photos;
create policy "trainer_member_progress_photos" on public.progress_photos
    for all using (
        member_id in (
            select id from public.members
            where profile_id = auth.uid()
               or trainer_id in (select id from public.trainers where profile_id = auth.uid())
        )
    );

-- Attendance
drop policy if exists "trainer_member_client_attendance" on public.client_attendance;
create policy "trainer_member_client_attendance" on public.client_attendance
    for all using (
        public.current_user_role() = 'trainer'
        or member_id in (select id from public.members where profile_id = auth.uid())
    );

drop policy if exists "trainer_own_attendance" on public.trainer_attendance;
create policy "trainer_own_attendance" on public.trainer_attendance
    for all using (
        trainer_id in (select id from public.trainers where profile_id = auth.uid())
    );

-- Trainer ratings: owner reads all; a member reads and writes only their own rating, and only for their current trainer.
-- Trainers get no row access (they see the average through get_trainer_ratings()).
drop policy if exists "owner_read_trainer_ratings" on public.trainer_ratings;
create policy "owner_read_trainer_ratings" on public.trainer_ratings
    for select using (public.current_user_role() = 'owner');

drop policy if exists "member_read_own_rating" on public.trainer_ratings;
create policy "member_read_own_rating" on public.trainer_ratings
    for select using (member_id in (select id from public.members where profile_id = auth.uid()));

drop policy if exists "member_insert_own_rating" on public.trainer_ratings;
create policy "member_insert_own_rating" on public.trainer_ratings
    for insert with check (
        exists (select 1 from public.members m
                where m.id = trainer_ratings.member_id and m.profile_id = auth.uid() and m.trainer_id = trainer_ratings.trainer_id)
    );

drop policy if exists "member_update_own_rating" on public.trainer_ratings;
create policy "member_update_own_rating" on public.trainer_ratings
    for update using (member_id in (select id from public.members where profile_id = auth.uid()))
    with check (
        exists (select 1 from public.members m
                where m.id = trainer_ratings.member_id and m.profile_id = auth.uid() and m.trainer_id = trainer_ratings.trainer_id)
    );

-- Challenges: owner manages; everyone signed in reads
drop policy if exists "owner_all_challenges" on public.challenges;
create policy "owner_all_challenges" on public.challenges
    for all using (public.current_user_role() = 'owner');

drop policy if exists "authenticated_read_challenges" on public.challenges;
create policy "authenticated_read_challenges" on public.challenges
    for select using (auth.role() = 'authenticated');

-- Participants: everyone signed in reads (participant counts); a member joins, leaves or completes
-- only their own row, and cannot leave or change it once completed
drop policy if exists "owner_all_challenge_participants" on public.challenge_participants;
create policy "owner_all_challenge_participants" on public.challenge_participants
    for all using (public.current_user_role() = 'owner');

drop policy if exists "authenticated_read_challenge_participants" on public.challenge_participants;
create policy "authenticated_read_challenge_participants" on public.challenge_participants
    for select using (auth.role() = 'authenticated');

drop policy if exists "member_insert_own_participation" on public.challenge_participants;
create policy "member_insert_own_participation" on public.challenge_participants
    for insert with check (
        completed_at is null
        and member_id in (select id from public.members where profile_id = auth.uid())
    );

drop policy if exists "member_update_own_participation" on public.challenge_participants;
create policy "member_update_own_participation" on public.challenge_participants
    for update using (
        completed_at is null
        and member_id in (select id from public.members where profile_id = auth.uid())
    )
    with check (member_id in (select id from public.members where profile_id = auth.uid()));

drop policy if exists "member_delete_own_participation" on public.challenge_participants;
create policy "member_delete_own_participation" on public.challenge_participants
    for delete using (
        completed_at is null
        and member_id in (select id from public.members where profile_id = auth.uid())
    );

-- Workout logs: owner reads all; members read and add their own
drop policy if exists "owner_read_workout_logs" on public.workout_logs;
create policy "owner_read_workout_logs" on public.workout_logs
    for select using (public.current_user_role() = 'owner');

drop policy if exists "member_own_workout_logs" on public.workout_logs;
create policy "member_own_workout_logs" on public.workout_logs
    for all using (member_id in (select id from public.members where profile_id = auth.uid()))
    with check (member_id in (select id from public.members where profile_id = auth.uid()));

-- Messages: sender or receiver can read/insert
drop policy if exists "messages_own" on public.messages;
create policy "messages_own" on public.messages
    for all using (sender_id = auth.uid() or receiver_id = auth.uid());

-- Notifications & Gym Settings: authenticated users can read
drop policy if exists "notifications_read_all" on public.notifications;
create policy "notifications_read_all" on public.notifications
    for select using (auth.role() = 'authenticated');

drop policy if exists "authenticated_read_settings" on public.gym_settings;
create policy "authenticated_read_settings" on public.gym_settings
    for select using (auth.role() = 'authenticated');

-- =============================================================================
-- 11. Backfill Existing Profiles into Trainers & Members (Idempotent)
-- =============================================================================
update public.trainers t
set profile_id = p.id
from public.profiles p
where p.role = 'trainer'
  and t.profile_id is null
  and lower(t.email) = lower(p.email);

insert into public.trainers (profile_id, name, email, specialization, status, join_date)
select p.id, p.name, p.email, 'General Conditioning', 'active', coalesce(p.created_at::date, current_date)
from public.profiles p
where p.role = 'trainer'
  and p.deleted_at is null
  and not coalesce(p.role_record_created, false)
  and not exists (
      select 1 from public.trainers t
      where t.profile_id = p.id or lower(t.email) = lower(p.email)
  )
on conflict (email) do update
    set profile_id = coalesce(public.trainers.profile_id, excluded.profile_id);

update public.members m
set profile_id = p.id
from public.profiles p
where p.role = 'member'
  and m.profile_id is null
  and lower(m.email) = lower(p.email);

insert into public.members (profile_id, name, email, membership_type, status, join_date, amount_paid)
select p.id, p.name, p.email, 'regular', 'active', coalesce(p.created_at::date, current_date), 0
from public.profiles p
where p.role = 'member'
  and p.deleted_at is null
  and not coalesce(p.role_record_created, false)
  and not exists (
      select 1 from public.members m
      where m.profile_id = p.id or lower(m.email) = lower(p.email)
  )
on conflict (email) do update
    set profile_id = coalesce(public.members.profile_id, excluded.profile_id);

update public.profiles p
set role_record_created = true
where not coalesce(p.role_record_created, false)
  and (
      exists (select 1 from public.trainers t where t.profile_id = p.id)
      or exists (select 1 from public.members m where m.profile_id = p.id)
  );

-- =============================================================================
-- 12. Enable Supabase Realtime for Cross-Device Sync
-- =============================================================================
do $$
declare
    tbl text;
    tables text[] := array[
        'members', 'trainers', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments', 'trainer_ratings',
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs'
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
