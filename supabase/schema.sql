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
    role text not null check (role in ('owner', 'trainer', 'member', 'admin')),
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
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('owner', 'trainer', 'member', 'admin'));

-- Helper function to read current user's role cleanly in RLS policies. A removed account has no role and no gym
-- (current_user_gym_id below), so its old login can only read its own profile and consents.
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from public.profiles where id = auth.uid() and deleted_at is null;
$$;

-- -----------------------------------------------------------------------------
-- 1b. Gyms (tenants). Each profile belongs to exactly one gym.
-- -----------------------------------------------------------------------------
create table if not exists public.gyms (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    created_at timestamptz not null default now()
);
-- New tables are not auto-granted to API roles on this project. Read only: RLS limits users to their
-- own gym; no client role may write gyms (subscription status is changed server-side).
grant select on public.gyms to authenticated, service_role;

-- Nullable until sign-up assigns a gym (later tenancy task); then made NOT NULL.
alter table public.profiles add column if not exists gym_id uuid references public.gyms(id);
create index if not exists idx_profiles_gym on public.profiles(gym_id);

-- Current user's gym; used as the gym_id column default and in RLS policies.
create or replace function public.current_user_gym_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select gym_id from public.profiles where id = auth.uid() and deleted_at is null;
$$;

-- Subscription state; set server-side only (manually or by billing). 'inactive' makes the gym read-only.
alter table public.gyms add column if not exists subscription_status text not null default 'active'
    check (subscription_status in ('active', 'inactive'));

-- Razorpay billing (written only by the billing Edge Functions, as service role).
-- A new gym gets a 14-day trial; after that it must have a paid subscription to write. A failed renewal
-- sets grace_until = now() + 7 days; once that passes the gym is read-only until a payment succeeds.
-- billing_exempt gyms (the pre-SaaS beta gym) never need to pay. No scheduled job is needed: the rule
-- below is evaluated against now() on every write.
alter table public.gyms add column if not exists razorpay_subscription_id text unique;
alter table public.gyms add column if not exists billing_interval text check (billing_interval in ('monthly', 'yearly'));
alter table public.gyms add column if not exists grace_until timestamptz;
alter table public.gyms add column if not exists billing_status text; -- Razorpay subscription status, e.g. created/active/pending/halted
alter table public.gyms add column if not exists trial_ends_at timestamptz not null default now() + interval '14 days';
alter table public.gyms add column if not exists billing_exempt boolean not null default false;
grant update (razorpay_subscription_id, billing_interval, grace_until, billing_status) on public.gyms to service_role;

-- The single source of truth for "may this gym write?". Used by RLS (via current_gym_is_active),
-- the app (rpc current_gym_is_active) and the Edge Functions (rpc gym_is_active, service role).
create or replace function public.gym_is_active(p_gym uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((
        select g.subscription_status = 'active' and (
            g.billing_exempt
            or (g.billing_status in ('authenticated', 'active', 'pending', 'halted')
                and (g.grace_until is null or g.grace_until > now()))
            or g.trial_ends_at > now())
        from public.gyms g where g.id = p_gym), false);
$$;
-- Any gym's status is not for clients to probe; they use current_gym_is_active() for their own gym.
revoke execute on function public.gym_is_active(uuid) from public, anon, authenticated;
grant execute on function public.gym_is_active(uuid) to service_role;

-- False when the caller has no gym or their gym may not write (see gym_is_active); gates every write.
create or replace function public.current_gym_is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.gym_is_active(public.current_user_gym_id());
$$;

-- -----------------------------------------------------------------------------
-- 2. Trainers
-- -----------------------------------------------------------------------------
create table if not exists public.trainers (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid unique references public.profiles(id) on delete set null,
    name text not null,
    email text not null, -- unique per gym (uq_trainers_gym_email)
    phone text,
    specialization text default 'General Conditioning',
    experience integer default 0,
    rating numeric(2,1) default 4.8,
    certifications text[] default '{}',
    status text not null default 'active' check (status in ('active', 'inactive')),
    join_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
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
    email text not null, -- unique per gym (uq_members_gym_email)
    phone text,
    age integer,
    dob date,
    gender text,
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
    join_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
    expiry_date date,
    amount_paid numeric(10,2) default 0,
    streak integer not null default 0,
    total_workouts integer not null default 0,
    points integer not null default 0,
    badges text[] default '{}',
    checkin_secret text not null default replace(gen_random_uuid()::text, '-', ''), -- signs the member's rotating check-in QR
    created_at timestamptz not null default now()
);

-- Ensure columns exist if upgrading from an earlier schema version
alter table public.members add column if not exists dob date;
alter table public.members add column if not exists gender text;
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
-- Volatile default: each existing row gets its own random secret
alter table public.members add column if not exists checkin_secret text not null default replace(gen_random_uuid()::text, '-', '');

create index if not exists idx_members_trainer on public.members(trainer_id);
create index if not exists idx_members_expiry on public.members(expiry_date);

-- Links a trainer/member profile to the record an owner added with the same email.
-- Trainers and members never get a record created for them: only owners add them.
-- A gymless profile links only when exactly one gym has an unlinked record for the email
-- (one person = one gym); it then joins that gym. Internal: called by the trigger and RPC below.
create or replace function public.link_role_record(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_prof  record;
    v_tbl   text;
    v_count integer;
    v_gym   uuid;
begin
    select id, role, email, gym_id, deleted_at into v_prof
    from public.profiles
    where id = p_uid;

    if not found or v_prof.deleted_at is not null or v_prof.role not in ('trainer', 'member') then
        return;
    end if;

    v_tbl := case v_prof.role when 'trainer' then 'trainers' else 'members' end;

    execute format('select gym_id from public.%I where profile_id = $1 limit 1', v_tbl)
        into v_gym using p_uid;

    if v_gym is null then
        execute format(
            'select count(*) from public.%I
             where profile_id is null and gym_id is not null and lower(email) = lower($1)
               and ($2::uuid is null or gym_id = $2)', v_tbl)
            into v_count using v_prof.email, v_prof.gym_id;

        if v_count <> 1 then
            return;
        end if;

        execute format(
            'update public.%I set profile_id = $3
             where profile_id is null and gym_id is not null and lower(email) = lower($1)
               and ($2::uuid is null or gym_id = $2)
             returning gym_id', v_tbl)
            into v_gym using v_prof.email, v_prof.gym_id, p_uid;
    end if;

    update public.profiles
    set gym_id = coalesce(gym_id, v_gym),
        role_record_created = true
    where id = p_uid;
end;
$$;

revoke execute on function public.link_role_record(uuid) from public, anon, authenticated;

-- Gym owners are added by the Forge admin (create_gym_for_owner below), so a sign-up asking for the owner or admin
-- role is refused. app_metadata can't be used to tell them apart: Auth saves it after this trigger has run.
-- On sign-up: create the profile; a trainer/member links to the
-- owner-added record for their email (or stays gymless until an owner adds them).
-- raw_app_meta_data.gym_id is set only by the create-member-account Edge Function (service role);
-- it pins the account to the provisioning owner's gym so linking never picks another gym.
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
    v_gym_hint uuid := nullif(new.raw_app_meta_data->>'gym_id', '')::uuid;
begin
    if v_role not in ('trainer', 'member') then
        raise exception 'This kind of account can only be created by Forge' using errcode = '42501';
    end if;

    insert into public.profiles (id, role, name, email, gym_name, must_reset_password, role_record_created, gym_id)
    values (new.id, v_role, v_name, new.email, v_gym, v_must_reset, false, v_gym_hint)
    on conflict (id) do nothing;

    if not found then
        return new;
    end if;

    perform public.link_role_record(new.id);
    return new;
end;
$$;

-- Turns a new login without a gym into the owner of a new gym. Server only: called by the create-gym-account Edge
-- Function after it has checked that the caller is the Forge admin.
create or replace function public.create_gym_for_owner(p_user uuid, p_gym_name text, p_founding boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_gym uuid;
begin
    if length(trim(coalesce(p_gym_name, ''))) = 0
        or not exists (select 1 from public.profiles where id = p_user and role = 'member' and gym_id is null and deleted_at is null) then
        raise exception 'A gym name and a new login without a gym are required' using errcode = '22023';
    end if;
    insert into public.gyms (name, founding, trial_ends_at)
    values (trim(p_gym_name), p_founding, now() + case when p_founding then interval '30 days' else interval '14 days' end)
    returning id into v_gym;
    update public.profiles set role = 'owner', gym_id = v_gym, gym_name = trim(p_gym_name) where id = p_user;
    return v_gym;
end;
$$;
revoke execute on function public.create_gym_for_owner(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.create_gym_for_owner(uuid, text, boolean) to service_role;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- Idempotent RPC so a trainer/member links on login to a record the owner added after they signed up.
create or replace function public.link_own_role_record()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null then
        perform public.link_role_record(auth.uid());
    end if;
end;
$$;

-- RLS cannot restrict columns, so identity fields on profiles are guarded here. Server-side code (sign-up
-- trigger, SECURITY DEFINER functions, service role) runs as another db role and is not affected.
-- gym_id and role: never changed from the app (no self-escalation or moving into another gym).
-- deleted_at: never on your own profile; an owner may set it on other profiles of their gym (RLS confines it).
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if current_user not in ('authenticated', 'anon') then
        return new;
    end if;

    if new.gym_id is distinct from old.gym_id or new.role is distinct from old.role then
        raise exception 'A profile''s gym or role cannot be changed' using errcode = '42501';
    end if;

    if new.deleted_at is distinct from old.deleted_at
        and (old.id = auth.uid() or public.current_user_role() is distinct from 'owner') then
        raise exception 'Only the gym owner can remove or restore another account' using errcode = '42501';
    end if;

    return new;
end;
$$;

drop trigger if exists protect_profile_gym on public.profiles;
drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
    before update on public.profiles
    for each row execute function public.protect_profile_fields();

-- One gym has one owner. A trigger, not a unique index, because the beta gym keeps its two
-- pre-SaaS owners: only a new owner, or a change of role/gym, is checked.
create or replace function public.enforce_one_owner_per_gym()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if new.role = 'owner' and new.gym_id is not null
       and (tg_op = 'INSERT' or new.role is distinct from old.role or new.gym_id is distinct from old.gym_id)
       and exists (select 1 from public.profiles p
                   where p.gym_id = new.gym_id and p.role = 'owner' and p.id <> new.id) then
        raise exception 'This gym already has an owner';
    end if;
    return new;
end;
$$;

drop trigger if exists enforce_one_owner_per_gym on public.profiles;
create trigger enforce_one_owner_per_gym
    before insert or update on public.profiles
    for each row execute function public.enforce_one_owner_per_gym();

-- Revoke login access when an owner deletes a member or trainer of their own gym
create or replace function public.revoke_deleted_user(p_profile_id uuid default null, p_email text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if public.current_user_role() is distinct from 'owner' or not public.current_gym_is_active() then
        return;
    end if;

    update public.profiles
    set deleted_at = now(),
        role_record_created = true
    where gym_id = public.current_user_gym_id()
      and ((p_profile_id is not null and id = p_profile_id)
        or (p_email is not null and lower(email) = lower(p_email)));
end;
$$;

-- Restore access if an owner intentionally re-adds a previously deleted email of their own gym
create or replace function public.restore_user_access(p_email text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if public.current_user_role() is distinct from 'owner' or p_email is null
        or not public.current_gym_is_active() then
        return;
    end if;

    update public.profiles
    set deleted_at = null
    where gym_id = public.current_user_gym_id()
      and lower(email) = lower(p_email);
end;
$$;

-- A removed person added again, at any gym and in any role, starts fresh: their old login still holds the email, so it
-- moves to a placeholder address (as in the create-member-account Edge Function) and they can sign up again.
create or replace function public.free_removed_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_old uuid;
    v_retired text;
begin
    if public.current_user_role() is distinct from 'owner' then
        return new;
    end if;
    select id into v_old from public.profiles where lower(email) = lower(trim(new.email)) and deleted_at is not null;
    if found then
        v_retired := 'forgefitnessapp.team+retired-' || v_old || '@gmail.com';
        update auth.users set email = v_retired, updated_at = now() where id = v_old;
        update auth.identities set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(v_retired)), updated_at = now()
        where user_id = v_old and provider = 'email';
        update public.profiles set email = v_retired where id = v_old;
    end if;
    return new;
end;
$$;
revoke execute on function public.free_removed_email() from public, anon, authenticated;

drop trigger if exists free_removed_email on public.trainers;
create trigger free_removed_email after insert on public.trainers
    for each row execute function public.free_removed_email();
drop trigger if exists free_removed_email on public.members;
create trigger free_removed_email after insert on public.members
    for each row execute function public.free_removed_email();

-- Which of these emails already belong to someone in Forge (any gym, any role): an active
-- profile, a member/trainer record, or a login with no profile. Deleted accounts count as free.
-- Owners and the Forge admin only, and it returns just the matching emails so other gyms' details stay hidden.
create or replace function public.emails_in_use(p_emails text[])
returns text[]
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(array_agg(distinct n.e), '{}')
    from unnest(p_emails) as raw(e0)
    cross join lateral (select lower(trim(raw.e0)) as e) n
    where public.current_user_role() in ('owner', 'admin')
      and (exists (select 1 from public.profiles p where lower(p.email) = n.e and p.deleted_at is null)
        or exists (select 1 from public.members m where lower(m.email) = n.e)
        or exists (select 1 from public.trainers t where lower(t.email) = n.e)
        or exists (select 1 from auth.users u where lower(u.email) = n.e
                   and not exists (select 1 from public.profiles p2 where p2.id = u.id)));
$$;

revoke execute on function public.emails_in_use(text[]) from public, anon;
grant execute on function public.emails_in_use(text[]) to authenticated;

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
-- Assigning a new program archives the old workouts (kept as history) instead of deleting them.
-- program_name is a snapshot so history still reads right if the program is deleted later.
alter table public.workouts add column if not exists archived_at timestamptz;
alter table public.workouts add column if not exists program_name text;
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
    date date not null default ((now() at time zone 'Asia/Kolkata')::date),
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
    taken_at date not null default ((now() at time zone 'Asia/Kolkata')::date),
    created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 8. Attendance (Client QR Check-ins & Trainer Shifts)
-- -----------------------------------------------------------------------------
create table if not exists public.client_attendance (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    member_name text not null,
    date date not null default ((now() at time zone 'Asia/Kolkata')::date),
    time text not null,
    marked_by uuid references public.trainers(id) on delete set null,
    created_at timestamptz not null default now()
);

-- One check-in per member per day, even when two devices save at once
create unique index if not exists client_attendance_one_per_day on public.client_attendance(member_id, date);
drop index if exists public.idx_client_att_member; -- same columns, replaced by the one above

create table if not exists public.trainer_attendance (
    id uuid primary key default gen_random_uuid(),
    trainer_id uuid not null references public.trainers(id) on delete cascade,
    date date not null default ((now() at time zone 'Asia/Kolkata')::date),
    check_in text,
    check_out text,
    status text default 'Present',
    created_at timestamptz not null default now(),
    unique (trainer_id, date)
);

-- The database runs in UTC; date defaults use the gym's IST date so rows written 00:00–05:30 IST aren't dated yesterday.
-- shortcut: hard-coded Asia/Kolkata, move to a per-gym timezone setting if gyms outside India are onboarded.
-- (create table if not exists does not update defaults on existing tables, hence the alters.)
alter table public.trainers alter column join_date set default ((now() at time zone 'Asia/Kolkata')::date);
alter table public.members alter column join_date set default ((now() at time zone 'Asia/Kolkata')::date);
alter table public.progress_logs alter column date set default ((now() at time zone 'Asia/Kolkata')::date);
alter table public.progress_photos alter column taken_at set default ((now() at time zone 'Asia/Kolkata')::date);
alter table public.client_attendance alter column date set default ((now() at time zone 'Asia/Kolkata')::date);
alter table public.trainer_attendance alter column date set default ((now() at time zone 'Asia/Kolkata')::date);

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

-- Enquiries, from first contact to paying member. A lost lead is kept (archived_at set), not deleted.
-- phone_key (last 10 digits) blocks a second lead for the same phone number in the same gym.
create table if not exists public.leads (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    phone text not null check (length(regexp_replace(phone, '\D', '', 'g')) >= 7),
    phone_key text generated always as (right(regexp_replace(phone, '\D', '', 'g'), 10)) stored,
    email text,
    source text not null default 'walk_in' check (source in ('walk_in', 'referral', 'instagram', 'call', 'website', 'other')),
    referred_by uuid references public.members(id) on delete set null,
    goal text,
    status text not null default 'new' check (status in ('new', 'contacted', 'trial_booked', 'trial_done', 'converted', 'lost')),
    next_follow_up date,
    last_contacted_at timestamptz,
    trial_date date,
    trial_trainer_id uuid references public.trainers(id) on delete set null,
    notes text,
    lost_reason text check (lost_reason in ('price', 'timing', 'distance', 'other')),
    archived_at timestamptz,
    converted_member_id uuid references public.members(id) on delete set null,
    converted_at timestamptz,
    created_by uuid default auth.uid() references public.profiles(id) on delete set null,
    created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.leads to authenticated;

-- What each person agreed to, which version and when. Append-only: clients may send only the document and
-- version, so person and time cannot be forged. Not a gym table: consent must also work in a read-only gym.
create table if not exists public.consents (
    id uuid primary key default gen_random_uuid(),
    profile_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
    document text not null check (document in ('terms', 'privacy', 'health_data')),
    version text not null,
    accepted_at timestamptz not null default now(),
    unique (profile_id, document, version)
);
grant select, insert (document, version) on public.consents to authenticated;

-- A member's weekly goal in active days (a check-in or a completed workout), from a given Monday on. 3 until they
-- choose. A change starts next Monday (RLS), so a goal can't be lowered to fit a week already under way.
create table if not exists public.weekly_goals (
    member_id uuid not null references public.members(id) on delete cascade,
    week_start date not null check (extract(isodow from week_start) = 1),
    goal smallint not null check (goal between 2 and 5),
    primary key (member_id, week_start)
);
grant select, insert, update on public.weekly_goals to authenticated;

-- One row per member per renewal reminder sent, for the "renewals saved" report
create table if not exists public.renewal_reminders (
    id uuid primary key default gen_random_uuid(),
    member_id uuid not null references public.members(id) on delete cascade,
    sent_at timestamptz not null default now()
);
create index if not exists idx_renewal_reminders_member on public.renewal_reminders(member_id, sent_at);
grant select, insert on public.renewal_reminders to authenticated;

-- A parent's signed consent for a member under 18, confirmed by the gym owner. Deleting the row withdraws it.
create table if not exists public.parental_consents (
    member_id uuid primary key references public.members(id) on delete cascade,
    parent_name text not null check (length(trim(parent_name)) between 1 and 100),
    parent_phone text not null check (length(regexp_replace(parent_phone, '\D', '', 'g')) between 7 and 15),
    photos_allowed boolean not null default false,
    version text not null,
    confirmed_by uuid default auth.uid() references public.profiles(id) on delete set null,
    confirmed_at timestamptz not null default now()
);
grant select, delete, insert (member_id, parent_name, parent_phone, photos_allowed, version) on public.parental_consents to authenticated;

-- =============================================================================
-- 9b. Gym tenancy columns
-- Every domain table gets gym_id, defaulting to the inserting user's gym so the
-- client never has to send it. Nullable until all writers set it (later task).
-- =============================================================================
do $$
declare
    tbl text;
    tables text[] := array[
        'trainers', 'members', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments', 'trainer_ratings',
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs', 'leads',
        'weekly_goals', 'renewal_reminders', 'parental_consents'
    ];
begin
    foreach tbl in array tables loop
        execute format(
            'alter table public.%I add column if not exists gym_id uuid references public.gyms(id) default public.current_user_gym_id()',
            tbl);
        execute format('create index if not exists %I on public.%I(gym_id)', 'idx_' || tbl || '_gym', tbl);
    end loop;
end $$;

-- One-time backfill: pre-tenancy data all belongs to a single gym.
-- Guarded so it only runs while at most one gym exists; once real tenants are
-- onboarded, a null gym_id is a bug to fix, not something to sweep into a gym.
do $$
declare
    v_gym uuid;
    tbl text;
    tables text[] := array[
        'profiles', 'trainers', 'members', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments', 'trainer_ratings',
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs', 'leads',
        'weekly_goals', 'renewal_reminders', 'parental_consents'
    ];
begin
    if (select count(*) from public.gyms) > 1 then
        return;
    end if;
    if not exists (select 1 from public.profiles) then
        return; -- fresh database: nothing to backfill
    end if;

    select id into v_gym from public.gyms limit 1;
    if v_gym is null then
        -- The pre-SaaS beta gym never has to pay
        insert into public.gyms (name, billing_exempt)
        values (coalesce(
            (select s.gym_name from public.gym_settings s order by s.updated_at limit 1),
            (select p.gym_name from public.profiles p where p.role = 'owner' order by p.created_at limit 1),
            'Forge Fitness Hub'), true)
        returning id into v_gym;
    end if;

    foreach tbl in array tables loop
        execute format('update public.%I set gym_id = $1 where gym_id is null', tbl) using v_gym;
    end loop;
end $$;

-- Every domain row belongs to a gym. (profiles.gym_id stays nullable: a trainer/member who signs up
-- before an owner adds them has no gym yet.)
do $$
declare
    tbl text;
    tables text[] := array[
        'trainers', 'members', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments', 'trainer_ratings',
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs', 'leads',
        'weekly_goals', 'renewal_reminders', 'parental_consents'
    ];
begin
    foreach tbl in array tables loop
        execute format('alter table public.%I alter column gym_id set not null', tbl);
    end loop;
end $$;

-- Trainer/member emails are unique per gym, not platform-wide (another gym may add the same email).
alter table public.trainers drop constraint if exists trainers_email_key;
alter table public.members drop constraint if exists members_email_key;
create unique index if not exists uq_trainers_gym_email on public.trainers(gym_id, email);
create unique index if not exists uq_members_gym_email on public.members(gym_id, email);
create unique index if not exists uq_leads_gym_phone on public.leads(gym_id, phone_key);

drop function if exists public.get_leaderboard(); -- its return columns changed once

-- =============================================================================
-- 9c. Points, weekly goals, challenge tiers, referrals, reminders, gym plan limits
-- Points are worked out from dated records, never stored by a client:
--   check-in day 20, workout 30 (at most 100 a day from these), weekly goal met +100, first active day after
--   7+ days away +50, challenge tiers their own reward, a referred friend who joins +300.
-- members.points is the balance earned before this went live (2026-12-23); it only counts in the lifetime total.
-- =============================================================================
alter table public.members add column if not exists hide_from_leaderboard boolean not null default false;

alter table public.challenges add column if not exists target_silver integer check (target_silver > 0);
alter table public.challenges add column if not exists target_gold integer check (target_gold > 0);
alter table public.challenges add column if not exists silver_points integer not null default 0 check (silver_points >= 0);
alter table public.challenges add column if not exists gold_points integer not null default 0 check (gold_points >= 0);
-- Personal target: this many % above the member's own last 4 weeks, never below target
alter table public.challenges add column if not exists personal_increase smallint check (personal_increase between 1 and 100);
alter table public.challenges drop constraint if exists challenges_tiers_check;
alter table public.challenges add constraint challenges_tiers_check check (
    (target_silver is null or target_silver > target)
    and (target_gold is null or (target_silver is not null and target_gold > target_silver))
    and (personal_increase is null or target_silver is null));
alter table public.challenge_participants add column if not exists target integer; -- personal target, set on joining
alter table public.challenge_participants add column if not exists silver_at timestamptz;
alter table public.challenge_participants add column if not exists gold_at timestamptz;

alter table public.payments add column if not exists discount numeric(10,2) not null default 0 check (discount >= 0);

-- Forge's own plan settings, changed by the Forge admin only (admin_update_gym; clients have no write access to gyms).
-- member_limit counts active members and only warns. Setting founding = true extends the trial to 30 days.
alter table public.gyms add column if not exists member_limit integer not null default 150 check (member_limit > 0);
alter table public.gyms add column if not exists founding boolean not null default false;

create or replace function public.extend_founding_trial()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if new.founding and not old.founding then
        new.trial_ends_at := greatest(new.trial_ends_at, new.created_at + interval '30 days');
    end if;
    return new;
end;
$$;
drop trigger if exists extend_founding_trial on public.gyms;
create trigger extend_founding_trial before update of founding on public.gyms
    for each row execute function public.extend_founding_trial();

create index if not exists idx_client_attendance_gym_date on public.client_attendance(gym_id, date);
create index if not exists idx_workout_logs_gym_date on public.workout_logs(gym_id, log_date);

-- Internal: a member's progress on a challenge measure between two days (same rules as getChallengeProgress in the app)
create or replace function public.challenge_progress(p_metric text, p_member uuid, p_from date, p_to date)
returns integer
language sql
stable
security definer
set search_path = public
as $$
    select case p_metric
        when 'checkins' then (select count(distinct a.date) from public.client_attendance a
                              where a.member_id = p_member and a.date between p_from and p_to)
        when 'kcal' then (select coalesce(sum(l.kcal), 0) from public.workout_logs l
                          where l.member_id = p_member and l.log_date between p_from and p_to)
        else (select count(*) from public.workout_logs l
              where l.member_id = p_member and l.log_date between p_from and p_to)
    end::integer;
$$;
revoke execute on function public.challenge_progress(text, uuid, date, date) from public, anon, authenticated;

-- Members join and claim through plain table writes; this decides the personal target and refuses a claim that
-- isn't earned. Claim times are the server's.
create or replace function public.guard_challenge_participation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    c public.challenges;
    v_days integer;
    v_progress integer;
    v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
    if auth.uid() is null then
        return new;
    end if;
    select * into c from public.challenges where id = new.challenge_id;

    if tg_op = 'INSERT' then
        new.completed_at := null;
        new.silver_at := null;
        new.gold_at := null;
        new.target := null;
        if c.personal_increase is not null then
            v_days := c.end_date - c.start_date + 1;
            new.target := greatest(c.target, ceil(
                public.challenge_progress(c.metric, new.member_id, v_today - 28, v_today - 1)
                * v_days / 28.0 * (1 + c.personal_increase / 100.0))::integer);
            if c.metric = 'checkins' then
                new.target := greatest(c.target, least(new.target, v_days)); -- one check-in a day
            end if;
        end if;
        return new;
    end if;

    new.id := old.id;
    new.challenge_id := old.challenge_id;
    new.member_id := old.member_id;
    new.joined_at := old.joined_at;
    new.target := old.target;
    v_progress := public.challenge_progress(c.metric, new.member_id, c.start_date, c.end_date);
    if new.completed_at is distinct from old.completed_at then
        if old.completed_at is not null or v_progress < coalesce(old.target, c.target) then
            raise exception 'Challenge target not reached' using errcode = '42501';
        end if;
        new.completed_at := now();
    end if;
    if new.silver_at is distinct from old.silver_at then
        if old.silver_at is not null or c.target_silver is null or v_progress < c.target_silver then
            raise exception 'Challenge target not reached' using errcode = '42501';
        end if;
        new.silver_at := now();
    end if;
    if new.gold_at is distinct from old.gold_at then
        if old.gold_at is not null or c.target_gold is null or v_progress < c.target_gold then
            raise exception 'Challenge target not reached' using errcode = '42501';
        end if;
        new.gold_at := now();
    end if;
    return new;
end;
$$;
drop trigger if exists guard_challenge_participation on public.challenge_participants;
create trigger guard_challenge_participation before insert or update on public.challenge_participants
    for each row execute function public.guard_challenge_participation();

-- Internal: every point earned in a gym (or by one member) from p_from on
create or replace function public.points_ledger(p_gym uuid, p_from date, p_member uuid default null)
returns table (member_id uuid, day date, kind text, points integer)
language sql
stable
security definer
set search_path = public
as $$
    with days as ( -- from 6 days earlier, so the week that contains p_from is complete
        select x.member_id, x.day, date_trunc('week', x.day)::date as week,
               max(x.checkin) as checkin, sum(x.workout) as workouts
        from (
            select a.member_id, a.date as day, 1 as checkin, 0 as workout
            from public.client_attendance a
            where a.gym_id = p_gym and a.date >= p_from - 6 and (p_member is null or a.member_id = p_member)
            union all
            select l.member_id, l.log_date, 0, 1
            from public.workout_logs l
            where l.gym_id = p_gym and l.log_date >= p_from - 6 and (p_member is null or l.member_id = p_member)
        ) x
        group by x.member_id, x.day
    ),
    numbered as (
        select d.*,
               row_number() over (partition by d.member_id, d.week order by d.day) as nth_in_week,
               lag(d.day) over (partition by d.member_id order by d.day) as previous_day
        from days d
    ),
    earned as (
        select n.member_id, n.day, 'day' as kind, least(100, n.checkin * 20 + n.workouts * 30)::integer as points
        from numbered n
        union all
        select n.member_id, n.day, 'goal', 100
        from numbered n
        where n.nth_in_week = coalesce((
            select g.goal from public.weekly_goals g
            where g.member_id = n.member_id and g.week_start <= n.week
            order by g.week_start desc limit 1), 3)
        union all
        select n.member_id, n.day, 'comeback', 50
        from numbered n
        where n.day - coalesce(n.previous_day, greatest(
            (select max(a.date) from public.client_attendance a where a.member_id = n.member_id and a.date < n.day),
            (select max(l.log_date) from public.workout_logs l where l.member_id = n.member_id and l.log_date < n.day))) >= 7
        union all
        select p.member_id, (t.at at time zone 'Asia/Kolkata')::date, 'challenge', t.points
        from public.challenge_participants p
        join public.challenges c on c.id = p.challenge_id
        cross join lateral (values (p.completed_at, c.reward_points), (p.silver_at, c.silver_points), (p.gold_at, c.gold_points)) t(at, points)
        where p.gym_id = p_gym and t.at is not null and (p_member is null or p.member_id = p_member)
        union all
        select l.referred_by, (l.converted_at at time zone 'Asia/Kolkata')::date, 'referral', 300
        from public.leads l
        where l.gym_id = p_gym and l.status = 'converted' and l.converted_at is not null
          and l.referred_by is not null and (p_member is null or l.referred_by = p_member)
    )
    select e.member_id, e.day, e.kind, e.points from earned e where e.day >= p_from;
$$;
revoke execute on function public.points_ledger(uuid, date, uuid) from public, anon, authenticated;

-- The signed-in member's own totals
create or replace function public.get_my_points()
returns table (member_id uuid, month_points integer, lifetime_points integer)
language sql
stable
security definer
set search_path = public
as $$
    select m.id,
           coalesce(sum(l.points) filter (where l.day >= t.month_start), 0)::integer,
           (m.points + coalesce(sum(l.points) filter (where l.day >= date '2026-12-23'), 0))::integer
    from public.members m
    cross join (select date_trunc('month', now() at time zone 'Asia/Kolkata')::date as month_start) t
    left join lateral public.points_ledger(m.gym_id, least(t.month_start, date '2026-12-23'), m.id) l on true
    where m.profile_id = auth.uid()
    group by m.id, m.points;
$$;
revoke execute on function public.get_my_points() from public, anon;
grant execute on function public.get_my_points() to authenticated;

-- Four boards for the caller's gym: this month's points, consistent (% of the last 4 weekly goals met), improved
-- (points above the same days of last month) and newcomers (added in the last 60 days, not imported).
-- Only the top half of a board, at most 10 members but at least 5, is listed. The caller always gets their own row,
-- without a rank if they are neither in the top half nor listed. No contact details; members who chose to hide are listed without a name.
create or replace function public.get_leaderboards()
returns table (
    board text, member_id uuid, is_me boolean, name text, score integer, active_days integer,
    badges text[], rank integer, total integer, points_to_next integer
)
language sql
stable
security definer
set search_path = public
as $$
    with t as (
        select x.today, date_trunc('month', x.today)::date as month_start,
               (date_trunc('month', x.today) - interval '1 month')::date as last_start,
               date_trunc('week', x.today)::date as week_start,
               public.current_user_gym_id() as gym
        from (select (now() at time zone 'Asia/Kolkata')::date as today) x
    ),
    totals as (
        select l.member_id,
               coalesce(sum(l.points) filter (where l.day >= t.month_start), 0) as month,
               coalesce(sum(l.points) filter (where l.day < t.month_start and l.day <= t.last_start + (t.today - t.month_start)
                                                and l.day >= t.last_start), 0) as last_month,
               count(*) filter (where l.kind = 'day' and l.day >= t.month_start) as active_days,
               count(*) filter (where l.kind = 'goal' and l.day >= t.week_start - 28 and l.day < t.week_start) as goals_met
        from t cross join lateral public.points_ledger(t.gym, least(t.last_start, t.week_start - 28)) l
        group by l.member_id
    ),
    scored as (
        select b.board, m.id, m.profile_id, m.name, m.badges, m.hide_from_leaderboard,
               b.score::integer as score, coalesce(p.active_days, 0)::integer as active_days
        from t
        join public.members m on m.gym_id = t.gym
        left join totals p on p.member_id = m.id
        cross join lateral (values
            ('points', coalesce(p.month, 0), true),
            ('consistent', coalesce(p.goals_met, 0) * 25, true),
            ('improved', greatest(0, coalesce(p.month, 0) - coalesce(p.last_month, 0)), m.created_at < t.month_start),
            ('newcomers', coalesce(p.month, 0), not m.imported and m.created_at >= now() - interval '60 days')
        ) b(board, score, eligible)
        where auth.role() = 'authenticated' and b.eligible
          and (m.expiry_date is null or m.expiry_date >= t.today or b.score > 0 or m.profile_id = auth.uid())
    ),
    ranked as (
        select s.*,
               rank() over (partition by s.board order by s.score desc)::integer as place,
               row_number() over (partition by s.board order by s.score desc, s.active_days desc, s.id) as pos,
               count(*) over (partition by s.board)::integer as total
        from scored s
    )
    select r.board,
           case when r.hide_from_leaderboard and r.profile_id is distinct from auth.uid() then null else r.id end,
           r.profile_id is not distinct from auth.uid(),
           case when r.hide_from_leaderboard and r.profile_id is distinct from auth.uid() then 'Hidden member' else r.name end,
           r.score, r.active_days,
           case when r.hide_from_leaderboard and r.profile_id is distinct from auth.uid() then '{}' else r.badges end,
           case when r.score > 0 and (r.place <= ceil(r.total / 2.0) or r.pos <= 5) then r.place end,
           r.total,
           (select min(o.score) from ranked o where o.board = r.board and o.score > r.score) - r.score
    from ranked r
    where (r.score > 0 and r.pos <= greatest(5, least(10, ceil(r.total / 2.0)))) or r.profile_id = auth.uid()
    order by r.board, r.pos;
$$;
revoke execute on function public.get_leaderboards() from public, anon;
grant execute on function public.get_leaderboards() to authenticated;

-- For app versions from before the four boards. Remove once no gym runs one.
create or replace function public.get_leaderboard()
returns table (
    id uuid, profile_id uuid, name text, points integer, streak integer,
    total_workouts integer, badges text[], rank integer, points_to_next integer
)
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(b.member_id, gen_random_uuid()), case when b.is_me then auth.uid() end, b.name, b.score, 0,
           coalesce(m.total_workouts, 0), b.badges, b.rank, b.points_to_next
    from public.get_leaderboards() b
    left join public.members m on m.id = b.member_id
    where b.board = 'points'
    order by b.score desc;
$$;
revoke execute on function public.get_leaderboard() from public, anon;
grant execute on function public.get_leaderboard() to authenticated;

-- A member sends a friend's details to their gym as a lead. Members can't read leads, and a number the gym already
-- has is skipped silently, so this never reveals who else enquired.
create or replace function public.refer_friend(p_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_member uuid;
    v_gym uuid;
begin
    select m.id, m.gym_id into v_member, v_gym from public.members m
    where m.profile_id = auth.uid() and m.gym_id = public.current_user_gym_id();
    if v_member is null or public.current_user_role() is distinct from 'member' or not public.current_gym_is_active() then
        raise exception 'Only a member of an active gym can refer a friend' using errcode = '42501';
    end if;
    if length(trim(coalesce(p_name, ''))) not between 1 and 100
        or length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 7 and 15 then
        raise exception 'Enter a name and a valid phone number' using errcode = '22023';
    end if;
    if (select count(*) from public.leads l where l.created_by = auth.uid() and l.created_at > now() - interval '1 day') >= 5 then
        raise exception 'You can refer up to 5 friends a day' using errcode = '54000';
    end if;
    insert into public.leads (name, phone, source, referred_by, next_follow_up, gym_id)
    values (trim(p_name), trim(p_phone), 'referral', v_member, (now() at time zone 'Asia/Kolkata')::date + 1, v_gym)
    on conflict (gym_id, phone_key) do nothing;
end;
$$;
revoke execute on function public.refer_friend(text, text) from public, anon;
grant execute on function public.refer_friend(text, text) to authenticated;

-- =============================================================================
-- 9d. Photo permission, parent consent, join date, archived challenges, GST settings, owner alerts, Forge admin
-- =============================================================================
-- photos_allowed: null = not asked yet; only the member can set it (protect_member_plan_fields)
alter table public.members add column if not exists photos_allowed boolean;
alter table public.members add column if not exists original_join_date date; -- when they first joined the gym, if before Forge
alter table public.members add column if not exists imported boolean not null default false; -- imported members are not newcomers

-- The plan's price when the member joined or renewed, so a later price change never alters what they owe. Null: today's price.
alter table public.members add column if not exists plan_price numeric(10,2) check (plan_price >= 0);
update public.members m
set plan_price = (t->>'price')::numeric
from public.gym_settings s cross join lateral jsonb_array_elements(s.tiers) t
where s.gym_id = m.gym_id and t->>'id' = m.plan_id and m.plan_price is null and t->>'price' ~ '^\d+(\.\d+)?$';

-- A reminder for one member: only they and the owner can read it (notifications_read_all). Null: a broadcast.
alter table public.notifications add column if not exists member_id uuid references public.members(id) on delete cascade;
create index if not exists idx_notifications_member on public.notifications(member_id);

-- A challenge someone earned points from is archived, not deleted (policy challenges_keep_earned)
alter table public.challenges add column if not exists archived_at timestamptz;

-- For the GST report. The owner enters the rate; there is no default because it depends on the gym's registration.
alter table public.gym_settings add column if not exists gst_registered boolean not null default false;
alter table public.gym_settings add column if not exists gst_rate numeric(4,2) check (gst_rate >= 0);
alter table public.gym_settings add column if not exists prices_include_gst boolean not null default true;

-- May progress photos of this member of the caller's gym be uploaded? Under 18, the parent must have agreed too.
create or replace function public.photos_permitted(p_member uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((
        select m.photos_allowed and (
            m.dob is null
            or m.dob <= (now() at time zone 'Asia/Kolkata')::date - interval '18 years'
            or exists (select 1 from public.parental_consents c where c.member_id = m.id and c.photos_allowed))
        from public.members m
        where m.id = p_member and m.gym_id = public.current_user_gym_id()), false);
$$;
revoke execute on function public.photos_permitted(uuid) from public, anon;
grant execute on function public.photos_permitted(uuid) to authenticated;

alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads add constraint leads_status_check
    check (status in ('new', 'contacted', 'trial_booked', 'trial_done', 'ready', 'converted', 'lost'));

-- Tells the owner about a member's referral and about a lead a trainer marked ready to join (audience 'owner')
create or replace function public.notify_owner_of_lead()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_role text := public.current_user_role();
begin
    if tg_op = 'INSERT' and new.referred_by is not null and v_role = 'member' then
        insert into public.notifications (title, message, audience, channel, recipient_count, gym_id)
        select 'New referral', m.name || ' referred ' || new.name || '. Follow up from Leads.', 'owner', 'In-App', 1, new.gym_id
        from public.members m where m.id = new.referred_by;
    elsif tg_op = 'UPDATE' and new.status = 'ready' and old.status <> 'ready' and v_role = 'trainer' then
        insert into public.notifications (title, message, audience, channel, recipient_count, gym_id)
        values ('Lead ready to join', new.name || ' is ready to join. Convert them from Leads.', 'owner', 'In-App', 1, new.gym_id);
    end if;
    return null;
end;
$$;
revoke execute on function public.notify_owner_of_lead() from public, anon, authenticated;
drop trigger if exists notify_owner_of_lead on public.leads;
create trigger notify_owner_of_lead after insert or update on public.leads
    for each row execute function public.notify_owner_of_lead();

-- A converted referral earns the referrer points, so only the owner converts a lead or undoes it, at the server's time
create or replace function public.protect_lead_conversion()
returns trigger
language plpgsql
set search_path = public
as $$
declare
    v_was boolean := tg_op = 'UPDATE' and old.status = 'converted';
begin
    if auth.uid() is null then
        return new;
    end if;
    if public.current_user_role() is distinct from 'owner'
        and ((new.status = 'converted') is distinct from v_was
            or new.converted_member_id is distinct from case when tg_op = 'UPDATE' then old.converted_member_id end) then
        raise exception 'Only the gym owner can convert a lead' using errcode = '42501';
    end if;
    -- Clearing is allowed to the owner: deleting the referring member does it
    if v_was and new.status = 'converted' and new.referred_by is distinct from old.referred_by
        and (new.referred_by is not null or public.current_user_role() is distinct from 'owner') then
        raise exception 'The referrer cannot change after a lead is converted' using errcode = '42501';
    end if;
    new.converted_at := case when new.status <> 'converted' then null when v_was then old.converted_at else now() end;
    return new;
end;
$$;
revoke execute on function public.protect_lead_conversion() from public, anon, authenticated;
drop trigger if exists protect_lead_conversion on public.leads;
create trigger protect_lead_conversion before insert or update on public.leads
    for each row execute function public.protect_lead_conversion();

-- Forge's own admin: profiles.role = 'admin', no gym, so no gym's rows are visible. It works only through these two
-- functions and the create-gym-account Edge Function. Set the role in the SQL editor; sign-up can never get it.
-- Dropped first because Postgres can't replace a function whose returned columns changed
drop function if exists public.admin_list_gyms();
create or replace function public.admin_list_gyms()
returns table (
    id uuid, name text, owner_name text, owner_email text, created_at timestamptz, active_members integer,
    member_limit integer, founding boolean, trial_ends_at timestamptz, billing_status text, billing_exempt boolean, can_write boolean,
    billing_interval text
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
    if public.current_user_role() is distinct from 'admin' then
        raise exception 'Only the Forge admin can list gyms' using errcode = '42501';
    end if;
    return query
    select g.id, coalesce(s.gym_name, g.name), o.name, o.email, g.created_at,
           (select count(*)::integer from public.members m where m.gym_id = g.id
              and case when m.expiry_date is null then m.status <> 'expired'
                       else m.expiry_date >= (now() at time zone 'Asia/Kolkata')::date end),
           g.member_limit, g.founding, g.trial_ends_at, g.billing_status, g.billing_exempt, public.gym_is_active(g.id),
           g.billing_interval
    from public.gyms g
    left join lateral (select x.gym_name from public.gym_settings x where x.gym_id = g.id order by x.updated_at desc limit 1) s on true
    left join lateral (select p.name, p.email from public.profiles p
                       where p.gym_id = g.id and p.role = 'owner' and p.deleted_at is null order by p.created_at limit 1) o on true
    order by g.created_at desc;
end;
$$;
revoke execute on function public.admin_list_gyms() from public, anon;
grant execute on function public.admin_list_gyms() to authenticated;

create or replace function public.admin_update_gym(p_gym uuid, p_founding boolean, p_member_limit integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if public.current_user_role() is distinct from 'admin' then
        raise exception 'Only the Forge admin can change a gym' using errcode = '42501';
    end if;
    if p_founding is null or p_member_limit is null or p_member_limit not between 1 and 100000 then
        raise exception 'Enter a member limit of at least 1' using errcode = '22023';
    end if;
    update public.gyms set founding = p_founding, member_limit = p_member_limit where id = p_gym;
    if not found then
        raise exception 'Gym not found' using errcode = 'P0002';
    end if;
end;
$$;
revoke execute on function public.admin_update_gym(uuid, boolean, integer) from public, anon;
grant execute on function public.admin_update_gym(uuid, boolean, integer) to authenticated;

-- Average and count per trainer in the caller's gym; individual ratings stay private (RLS below)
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
      and r.gym_id = (select public.current_user_gym_id())
    group by r.trainer_id;
$$;
grant execute on function public.get_trainer_ratings() to authenticated;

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
alter table public.leads enable row level security;
alter table public.consents enable row level security;
alter table public.weekly_goals enable row level security;
alter table public.renewal_reminders enable row level security;
alter table public.parental_consents enable row level security;

-- Gyms: users read only their own gym; writes go through server-side code only.
alter table public.gyms enable row level security;
drop policy if exists "gyms_select_own" on public.gyms;
create policy "gyms_select_own" on public.gyms
    for select using (id = (select public.current_user_gym_id()));

-- Gym isolation: a RESTRICTIVE policy is ANDed with every permissive policy below, so whatever a
-- role may do, it can only see or write rows of its own gym (inserts get gym_id by default).
do $$
declare
    tbl text;
    tables text[] := array[
        'trainers', 'members', 'programs', 'workouts', 'diets',
        'sessions', 'progress_logs', 'progress_photos',
        'client_attendance', 'trainer_attendance',
        'notifications', 'messages', 'gym_settings', 'payments', 'trainer_ratings',
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs', 'leads',
        'weekly_goals', 'renewal_reminders', 'parental_consents'
    ];
begin
    foreach tbl in array tables loop
        execute format('drop policy if exists gym_isolation on public.%I', tbl);
        execute format(
            'create policy gym_isolation on public.%I as restrictive for all
             using (gym_id = (select public.current_user_gym_id()))
             with check (gym_id = (select public.current_user_gym_id()))', tbl);

        -- Inactive subscription = read-only: reads still pass, every write is refused.
        execute format('drop policy if exists gym_active_insert on public.%I', tbl);
        execute format('create policy gym_active_insert on public.%I as restrictive for insert
             with check ((select public.current_gym_is_active()))', tbl);
        execute format('drop policy if exists gym_active_update on public.%I', tbl);
        execute format('create policy gym_active_update on public.%I as restrictive for update
             using ((select public.current_gym_is_active()))', tbl);
        execute format('drop policy if exists gym_active_delete on public.%I', tbl);
        execute format('create policy gym_active_delete on public.%I as restrictive for delete
             using ((select public.current_gym_is_active()))', tbl);
    end loop;
end $$;

-- Profiles: your own profile (even before you have a gym) or profiles in your gym
drop policy if exists "gym_isolation" on public.profiles;
create policy "gym_isolation" on public.profiles as restrictive for all
    using (id = auth.uid() or gym_id = (select public.current_user_gym_id()))
    with check (id = auth.uid() or gym_id = (select public.current_user_gym_id()));

drop policy if exists "gym_active_update" on public.profiles;
create policy "gym_active_update" on public.profiles as restrictive for update
    using ((select public.current_gym_is_active()));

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

-- A renewal, a recorded payment or a new member's first payment: the member, payment and renewal record are all saved,
-- or none is. It runs as the caller, so the row rules still decide who may do this. Only the columns sent are written.
create or replace function public.save_member_with_payment(p_member jsonb, p_payment jsonb default null, p_renewal jsonb default null, p_is_new boolean default false)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
    cols text; sets text; n int; t text; j jsonb;
begin
    select string_agg(quote_ident(k), ', '), string_agg(format('%1$I = r.%1$I', k), ', ') into cols, sets from jsonb_object_keys(p_member) k;
    if p_is_new then
        execute format('insert into public.members (%1$s) select %1$s from jsonb_populate_record(null::public.members, $1) r on conflict (gym_id, email) do update set %2$s',
            cols, replace(sets, '= r.', '= excluded.')) using p_member;
    else
        execute format('update public.members m set %s from jsonb_populate_record(null::public.members, $1) r where m.id = r.id', sets) using p_member;
    end if;
    get diagnostics n = row_count;
    if n = 0 then
        raise exception 'Member not found' using errcode = '42501';
    end if;

    for t, j in select * from (values ('payments', p_payment), ('membership_renewals', p_renewal)) x(t, j) where x.j is not null loop
        select string_agg(quote_ident(k), ', ') into cols from jsonb_object_keys(j) k;
        execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)', t, cols) using j;
    end loop;
end;
$$;
revoke execute on function public.save_member_with_payment(jsonb, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.save_member_with_payment(jsonb, jsonb, jsonb, boolean) to authenticated;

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

-- Owners don't manage workout plans: they read programs via authenticated_read_programs only
drop policy if exists "owner_all_programs" on public.programs;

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

-- RLS cannot restrict columns, so plan/payment fields, trainer_id, email, profile_id and checkin_secret on members are guarded here: only the owner
-- (or server contexts with no auth.uid(), e.g. the sign-up trigger and service role) may set them.
-- Exception: a trainer may set trainer_id from empty to themselves (via claim_member).
create or replace function public.protect_member_plan_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if auth.uid() is null then
        return new;
    end if;

    -- Photo permission is the member's own choice; under 18 it also needs the parent's
    if tg_op = 'INSERT' then
        new.photos_allowed := null;
    elsif new.photos_allowed is distinct from old.photos_allowed then
        if old.profile_id is distinct from auth.uid() then
            raise exception 'Only the member can allow progress photos' using errcode = '42501';
        end if;
        if new.photos_allowed and new.dob > (now() at time zone 'Asia/Kolkata')::date - interval '18 years'
            and not exists (select 1 from public.parental_consents c where c.member_id = new.id and c.photos_allowed) then
            new.photos_allowed := false;
        end if;
    end if;

    if public.current_user_role() = 'owner' then
        return new;
    end if;

    if tg_op = 'INSERT' then
        -- Self-created member rows always start with no plan and nothing paid
        new.membership_type := 'regular';
        new.plan_id := null;
        new.plan_price := null;
        new.discount := 0;
        new.status := 'active';
        new.join_date := (now() at time zone 'Asia/Kolkata')::date;
        new.expiry_date := null;
        new.amount_paid := 0;
        new.trainer_id := null;
        new.points := 0;
        new.streak := 0;
        new.checkin_secret := replace(gen_random_uuid()::text, '-', '');
        return new;
    end if;

    -- Points come from dated records (points_ledger). Older app versions still send them: ignored, not refused.
    new.points := old.points;
    new.streak := old.streak;

    -- A member may fill in their own missing date of birth. Only the owner can change it: it decides whether a parent must consent
    if new.dob is distinct from old.dob and (old.dob is not null or old.profile_id is distinct from auth.uid()) then
        raise exception 'Only the gym owner can change a date of birth' using errcode = '42501';
    end if;

    if new.original_join_date is distinct from old.original_join_date or new.imported is distinct from old.imported then
        raise exception 'Only the gym owner can change a member''s join date' using errcode = '42501';
    end if;

    if new.checkin_secret is distinct from old.checkin_secret then
        raise exception 'Only the gym owner can change a member''s check-in secret'
            using errcode = '42501';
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
        or new.plan_price is distinct from old.plan_price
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
    if public.current_user_role() is distinct from 'trainer' or not public.current_gym_is_active() then
        return false;
    end if;

    select id into v_trainer_id from public.trainers where profile_id = auth.uid();
    if v_trainer_id is null then
        return false;
    end if;

    update public.members
    set trainer_id = v_trainer_id
    where id = p_member_id and trainer_id is null
      and gym_id = public.current_user_gym_id();

    return found;
end;
$$;

revoke execute on function public.claim_member(uuid) from public, anon;
grant execute on function public.claim_member(uuid) to authenticated;

-- Programs: a gym-wide library. Every signed-in user can read (authenticated_read_programs below);
-- trainers create programs as themselves and may change/delete only their own, and may not delete
-- one that any member is still assigned to. A program with no recorded creator can't be changed
-- from the app (backfill created_by for those).
alter table public.programs alter column created_by set default auth.uid();

drop policy if exists "trainer_all_programs" on public.programs;

drop policy if exists "trainer_insert_own_programs" on public.programs;
create policy "trainer_insert_own_programs" on public.programs
    for insert with check (public.current_user_role() = 'trainer' and created_by = auth.uid());

drop policy if exists "trainer_update_own_programs" on public.programs;
create policy "trainer_update_own_programs" on public.programs
    for update using (public.current_user_role() = 'trainer' and created_by = auth.uid())
    with check (created_by = auth.uid());

drop policy if exists "trainer_delete_own_programs" on public.programs;
create policy "trainer_delete_own_programs" on public.programs
    for delete using (
        public.current_user_role() = 'trainer'
        and created_by = auth.uid()
        and not exists (select 1 from public.members m where m.assigned_program_id = programs.id)
    );

drop policy if exists "authenticated_read_programs" on public.programs;
create policy "authenticated_read_programs" on public.programs
    for select using (auth.role() = 'authenticated');

-- Workouts: a trainer changes only their own clients' workouts and reads any in the gym; members read their own and tick off exercises (logging them earns points)
drop policy if exists "trainer_assigned_workouts" on public.workouts;

drop policy if exists "trainer_own_client_workouts" on public.workouts;
create policy "trainer_own_client_workouts" on public.workouts
    for all using (
        (select public.current_user_role()) = 'trainer'
        and member_id in (
            select id from public.members
            where trainer_id in (select id from public.trainers where profile_id = (select auth.uid()))
        )
    );

drop policy if exists "trainer_read_workouts" on public.workouts;
create policy "trainer_read_workouts" on public.workouts
    for select using ((select public.current_user_role()) = 'trainer');

drop policy if exists "member_read_own_workouts" on public.workouts;
create policy "member_read_own_workouts" on public.workouts
    for select using (member_id in (select id from public.members where profile_id = (select auth.uid())));

drop policy if exists "member_tick_own_workouts" on public.workouts;
create policy "member_tick_own_workouts" on public.workouts
    for update using (member_id in (select id from public.members where profile_id = (select auth.uid())));

-- RLS cannot restrict columns: anyone but the owner and trainers may only change the exercises' completed marks
create or replace function public.protect_workout_content()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if auth.uid() is null or public.current_user_role() in ('owner', 'trainer') then
        return new;
    end if;
    if to_jsonb(new) - 'exercises' is distinct from to_jsonb(old) - 'exercises'
        or (select jsonb_agg(t.e - 'completed' - 'completedAt' order by t.n) from jsonb_array_elements(new.exercises) with ordinality t(e, n))
            is distinct from
           (select jsonb_agg(t.e - 'completed' - 'completedAt' order by t.n) from jsonb_array_elements(old.exercises) with ordinality t(e, n)) then
        raise exception 'Only your trainer can change a workout' using errcode = '42501';
    end if;
    return new;
end;
$$;
revoke execute on function public.protect_workout_content() from public, anon, authenticated;
drop trigger if exists protect_workout_content on public.workouts;
create trigger protect_workout_content before update on public.workouts
    for each row execute function public.protect_workout_content();

-- Diets: a trainer changes only their own clients' diets (saving replaces the plan, with no old copy kept);
-- trainers read any diet in the gym, members read their own
drop policy if exists "trainer_assigned_diets" on public.diets;

drop policy if exists "trainer_own_client_diets" on public.diets;
create policy "trainer_own_client_diets" on public.diets
    for all using (
        (select public.current_user_role()) = 'trainer'
        and member_id in (
            select id from public.members
            where trainer_id in (select id from public.trainers where profile_id = (select auth.uid()))
        )
    );

drop policy if exists "trainer_member_read_diets" on public.diets;
create policy "trainer_member_read_diets" on public.diets
    for select using (
        (select public.current_user_role()) = 'trainer'
        or member_id in (select id from public.members where profile_id = (select auth.uid()))
    );

-- Sessions: the trainer has full access to their sessions; the member can read and update (cancel) theirs only.
-- What a member may change is limited further by the protect_member_session_update trigger.
drop policy if exists "trainer_member_sessions" on public.sessions;
drop policy if exists "trainer_own_sessions" on public.sessions;
create policy "trainer_own_sessions" on public.sessions
    for all using (
        trainer_id in (select id from public.trainers where profile_id = auth.uid())
    );

drop policy if exists "member_read_own_sessions" on public.sessions;
create policy "member_read_own_sessions" on public.sessions
    for select using (
        member_id in (select id from public.members where profile_id = auth.uid())
    );

drop policy if exists "member_update_own_sessions" on public.sessions;
create policy "member_update_own_sessions" on public.sessions
    for update using (
        member_id in (select id from public.members where profile_id = auth.uid())
    ) with check (
        member_id in (select id from public.members where profile_id = auth.uid())
    );

-- Members may only change a session's status, and only to:
--   * Cancelled (from Pending/Confirmed) at least 12 hours before it starts (gym time: Asia/Kolkata), or
--   * the app's close-out of past days: checked in -> Completed, Confirmed -> No-show, Pending -> Cancelled.
-- Mirrors MEMBER_CANCEL_NOTICE_HOURS in src/utils/helpers.js. Owners, trainers and the service role are unaffected.
create or replace function public.protect_member_session_update()
returns trigger
language plpgsql
set search_path = public
as $$
declare
    v_start_time time;
    v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
    if public.current_user_role() is distinct from 'member' then
        return new;
    end if;

    if (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
        raise exception 'Members can only cancel a PT session'
            using errcode = '42501';
    end if;

    if new.status = old.status then
        return new;
    end if;

    if old.status not in ('Pending', 'Confirmed') then
        raise exception 'This PT session can no longer be changed'
            using errcode = '42501';
    end if;

    -- Close-out of a past day, same rules as the app's auto-close in AppContext
    if old.date < v_today then
        if (new.status = 'Completed' and old.check_in is not null)
            or (new.status = 'No-show' and old.status = 'Confirmed' and old.check_in is null)
            or (new.status = 'Cancelled' and old.status = 'Pending' and old.check_in is null) then
            return new;
        end if;
        raise exception 'Invalid status change for a past PT session'
            using errcode = '42501';
    end if;

    if new.status <> 'Cancelled' then
        raise exception 'Members can only cancel a PT session'
            using errcode = '42501';
    end if;

    begin
        v_start_time := old.time_from::time;  -- accepts '07:00' and '07:00 AM'
    exception when others then
        v_start_time := null;  -- unparseable time: allow, as the app does
    end;

    if v_start_time is not null
        and ((old.date + v_start_time) at time zone 'Asia/Kolkata') < now() + interval '12 hours' then
        raise exception 'PT sessions can only be cancelled at least 12 hours before they start. Contact your trainer.'
            using errcode = '42501';
    end if;

    return new;
end;
$$;

drop trigger if exists protect_member_session_update on public.sessions;
create trigger protect_member_session_update
    before update on public.sessions
    for each row execute function public.protect_member_session_update();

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

drop policy if exists "photos_need_permission" on public.progress_photos;
create policy "photos_need_permission" on public.progress_photos as restrictive
    for insert with check (public.photos_permitted(member_id));
-- Permission is checked on upload, so a saved photo is never edited, only deleted
revoke update on public.progress_photos from anon, authenticated;

-- Parent consent: the owner records or withdraws it for a member of their gym; the member reads their own
drop policy if exists "owner_all_parental_consents" on public.parental_consents;
create policy "owner_all_parental_consents" on public.parental_consents
    for all using ((select public.current_user_role()) = 'owner')
    with check ((select public.current_user_role()) = 'owner'
        and member_id in (select m.id from public.members m where m.gym_id = (select public.current_user_gym_id())));
drop policy if exists "member_read_parental_consent" on public.parental_consents;
create policy "member_read_parental_consent" on public.parental_consents
    for select using (member_id in (select id from public.members where profile_id = (select auth.uid())));

-- Attendance
drop policy if exists "trainer_member_client_attendance" on public.client_attendance;
create policy "trainer_member_client_attendance" on public.client_attendance
    for all using (public.current_user_role() = 'trainer');

-- Only for members of the same gym: with one check-in per day, a row from another gym would block the real one
drop policy if exists "client_attendance_own_gym_member" on public.client_attendance;
create policy "client_attendance_own_gym_member" on public.client_attendance as restrictive
    for all using (true)
    with check (exists (select 1 from public.members m where m.id = member_id and m.gym_id = client_attendance.gym_id));

-- Check-ins earn points, so members only read theirs; a trainer or the owner records them
drop policy if exists "member_read_client_attendance" on public.client_attendance;
create policy "member_read_client_attendance" on public.client_attendance
    for select using (member_id in (select id from public.members where profile_id = auth.uid()));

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

drop policy if exists "challenges_keep_earned" on public.challenges;
create policy "challenges_keep_earned" on public.challenges as restrictive
    for delete using (not exists (
        select 1 from public.challenge_participants p
        where p.challenge_id = challenges.id and coalesce(p.completed_at, p.silver_at, p.gold_at) is not null));

drop policy if exists "authenticated_read_challenges" on public.challenges;
create policy "authenticated_read_challenges" on public.challenges
    for select using (auth.role() = 'authenticated');

-- Participants: everyone signed in reads (participant counts); a member joins, leaves or completes
-- only their own row, and cannot leave once completed. guard_challenge_participation checks every claim.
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
    for update using (member_id in (select id from public.members where profile_id = auth.uid()))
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
    with check (
        member_id in (select id from public.members where profile_id = auth.uid())
        -- Logs earn points: only today's (a day either way for time zones), for the member's own workout, with a believable kcal
        and log_date between (now() at time zone 'Asia/Kolkata')::date - 1 and (now() at time zone 'Asia/Kolkata')::date + 1
        and workout_id in (select w.id from public.workouts w where w.member_id = workout_logs.member_id)
        and kcal <= 5000
    );

-- Weekly goals: the member and their trainer set them, from next week on; the owner reads
drop policy if exists "weekly_goals_select" on public.weekly_goals;
create policy "weekly_goals_select" on public.weekly_goals
    for select using (
        (select public.current_user_role()) in ('owner', 'trainer')
        or member_id in (select id from public.members where profile_id = (select auth.uid()))
    );
drop policy if exists "weekly_goals_insert" on public.weekly_goals;
create policy "weekly_goals_insert" on public.weekly_goals
    for insert with check (
        week_start > (now() at time zone 'Asia/Kolkata')::date
        and member_id in (select id from public.members where profile_id = (select auth.uid())
            or trainer_id in (select id from public.trainers where profile_id = (select auth.uid())))
    );
drop policy if exists "weekly_goals_update" on public.weekly_goals;
create policy "weekly_goals_update" on public.weekly_goals
    for update using (
        week_start > (now() at time zone 'Asia/Kolkata')::date
        and member_id in (select id from public.members where profile_id = (select auth.uid())
            or trainer_id in (select id from public.trainers where profile_id = (select auth.uid())))
    );

drop policy if exists "owner_all_renewal_reminders" on public.renewal_reminders;
create policy "owner_all_renewal_reminders" on public.renewal_reminders
    for all using ((select public.current_user_role()) = 'owner');

-- Leads: the gym's owner and trainers work every lead; members have no access
drop policy if exists "staff_all_leads" on public.leads;
create policy "staff_all_leads" on public.leads
    for all using ((select public.current_user_role()) in ('owner', 'trainer'));

drop policy if exists "only_owner_deletes_leads" on public.leads;
create policy "only_owner_deletes_leads" on public.leads as restrictive
    for delete using ((select public.current_user_role()) = 'owner');

-- Consents: each person adds and reads their own; an owner reads those of their gym. No update or delete.
drop policy if exists "consents_insert_own" on public.consents;
create policy "consents_insert_own" on public.consents
    for insert with check (profile_id = (select auth.uid()));

drop policy if exists "consents_select" on public.consents;
create policy "consents_select" on public.consents
    for select using (
        profile_id = (select auth.uid())
        or ((select public.current_user_role()) = 'owner'
            and profile_id in (select p.id from public.profiles p where p.gym_id = (select public.current_user_gym_id())))
    );

-- Messages: sender and receiver can read; people send only as themselves, at the server's time.
-- No update or delete policy: a sent message can't be changed or removed from the app
drop policy if exists "messages_own" on public.messages;

drop policy if exists "messages_read_own" on public.messages;
create policy "messages_read_own" on public.messages
    for select using (sender_id = (select auth.uid()) or receiver_id = (select auth.uid()));

drop policy if exists "messages_send_as_self" on public.messages;
create policy "messages_send_as_self" on public.messages
    for insert with check (sender_id = (select auth.uid()) and sent_at = now());

-- Notifications & Gym Settings: authenticated users can read; alerts for the owner name leads, so only the owner sees them,
-- and a reminder for one member is seen by that member and the owner
drop policy if exists "notifications_read_all" on public.notifications;
create policy "notifications_read_all" on public.notifications
    for select using (auth.role() = 'authenticated' and ((select public.current_user_role()) = 'owner'
        or (audience <> 'owner' and (member_id is null
            or member_id in (select id from public.members where profile_id = (select auth.uid()))))));

drop policy if exists "authenticated_read_settings" on public.gym_settings;
create policy "authenticated_read_settings" on public.gym_settings
    for select using (auth.role() = 'authenticated');

-- =============================================================================
-- 11. Link Existing Profiles to Owner-Added Trainer & Member Records (Idempotent)
-- Never creates records: trainers and members exist only when an owner adds them.
-- =============================================================================
do $$
declare
    v_id uuid;
begin
    for v_id in
        select id from public.profiles where role in ('trainer', 'member') and deleted_at is null
    loop
        perform public.link_role_record(v_id);
    end loop;
end $$;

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
        'membership_renewals', 'challenges', 'challenge_participants', 'workout_logs', 'leads',
        'weekly_goals', 'renewal_reminders', 'parental_consents'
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
