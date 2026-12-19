-- =============================================================================
-- Forge — cross-gym isolation check
-- Creates two throwaway gyms with owners, a trainer and members, then acts as each user
-- (via request.jwt.claims + role, as PostgREST does) and tries to reach the other gym.
-- It always ends by raising an exception, so EVERYTHING is rolled back. The exception
-- message is the report: one PASS/FAIL line per check. Run it after schema/RLS changes.
-- =============================================================================
do $$
declare
    uA uuid := gen_random_uuid();      -- owner, gym A
    uB uuid := gen_random_uuid();      -- owner, gym B
    uTA uuid := gen_random_uuid();     -- trainer, gym A (self sign-up, owner-added record)
    uMemA uuid := gen_random_uuid();   -- member, gym A (self sign-up, owner-added record)
    uProv uuid := gen_random_uuid();   -- member provisioned by owner A (Edge Function style)
    uAmb uuid := gen_random_uuid();    -- member sign-up whose email both gyms added
    uStray uuid := gen_random_uuid();  -- member sign-up no gym added
    gA uuid; gB uuid;
    tA uuid; mA uuid; mB uuid; mShA uuid; mShB uuid;
    sFar uuid; sNear uuid; sPast uuid; sB uuid;   -- PT sessions: >12h ahead, <12h ahead, past day, gym B
    ist timestamp := now() at time zone 'Asia/Kolkata';
    r text[] := '{}';
    n int; ok boolean; b boolean; v uuid;
begin
    -- ---------------------------------------------------------------- fixtures (as postgres)
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
        (uA, 'iso-owner-a@forge.test', '{"role":"owner","name":"Owner A","gym_name":"Iso Gym A"}', '{}'),
        (uB, 'iso-owner-b@forge.test', '{"role":"owner","name":"Owner B","gym_name":"Iso Gym B"}', '{}');
    select gym_id into gA from public.profiles where id = uA;
    select gym_id into gB from public.profiles where id = uB;
    r := r || ((case when gA is not null and gB is not null and gA <> gB then 'PASS' else 'FAIL' end) || ' owner sign-up creates a separate gym each');

    insert into public.trainers (name, email, gym_id) values ('Trainer A', 'iso-trainer-a@forge.test', gA) returning id into tA;
    insert into public.members (name, email, gym_id) values ('Member A', 'iso-member-a@forge.test', gA) returning id into mA;
    insert into public.members (name, email, gym_id) values ('Member B', 'iso-member-b@forge.test', gB) returning id into mB;
    insert into public.members (name, email, gym_id) values ('Shared A', 'iso-shared@forge.test', gA) returning id into mShA;
    insert into public.members (name, email, gym_id) values ('Shared B', 'iso-shared@forge.test', gB) returning id into mShB;
    insert into public.members (name, email, gym_id) values ('Amb A', 'iso-amb@forge.test', gA), ('Amb B', 'iso-amb@forge.test', gB);
    r := r || 'PASS same email allowed in two gyms'::text;
    insert into public.payments (member_id, member_name, amount, gym_id) values (mA, 'Member A', 100, gA), (mB, 'Member B', 100, gB);
    insert into public.notifications (title, message, gym_id) values ('A', 'for A', gA), ('B', 'for B', gB);
    insert into public.sessions (trainer_id, member_id, client_name, date, time_from, status, gym_id)
        values (tA, mA, 'Member A', (ist + interval '3 days')::date, '10:00', 'Confirmed', gA) returning id into sFar;
    insert into public.sessions (trainer_id, member_id, client_name, date, time_from, status, gym_id)
        values (tA, mA, 'Member A', (ist + interval '2 hours')::date, to_char(ist + interval '2 hours', 'HH24:MI'), 'Confirmed', gA) returning id into sNear;
    insert into public.sessions (trainer_id, member_id, client_name, date, time_from, status, gym_id)
        values (tA, mA, 'Member A', (ist - interval '2 days')::date, '10:00', 'Confirmed', gA) returning id into sPast;
    insert into public.sessions (member_id, client_name, date, time_from, status, gym_id)
        values (mB, 'Member B', (ist + interval '3 days')::date, '10:00', 'Confirmed', gB) returning id into sB;

    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
        (uTA, 'iso-trainer-a@forge.test', '{"role":"trainer"}', '{}'),
        (uMemA, 'iso-member-a@forge.test', '{"role":"member"}', '{}'),
        (uProv, 'iso-shared@forge.test', '{"role":"member"}', json_build_object('gym_id', gA)::jsonb),
        (uAmb, 'iso-amb@forge.test', '{"role":"member"}', '{}'),
        (uStray, 'iso-stray@forge.test', '{"role":"member"}', '{}');

    r := r || ((case when (select profile_id from public.trainers where id = tA) = uTA
                      and (select gym_id from public.profiles where id = uTA) = gA then 'PASS' else 'FAIL' end) || ' trainer sign-up links to owner-added record, joins gym A');
    r := r || ((case when (select profile_id from public.members where id = mShA) = uProv
                      and (select profile_id from public.members where id = mShB) is null then 'PASS' else 'FAIL' end) || ' provisioned member links in the provisioning gym only');
    r := r || ((case when (select gym_id from public.profiles where id = uAmb) is null
                      and not exists (select 1 from public.members where profile_id = uAmb) then 'PASS' else 'FAIL' end) || ' email added by two gyms: public sign-up links to neither');
    r := r || ((case when (select gym_id from public.profiles where id = uStray) is null
                      and not exists (select 1 from public.members where profile_id = uStray) then 'PASS' else 'FAIL' end) || ' unknown member sign-up gets no gym and no record');

    -- ---------------------------------------------------------------- owner A
    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);

    r := r || ((case when (select count(*) from public.members where gym_id <> gA) = 0
                      and (select count(*) from public.members where id = mA) = 1 then 'PASS' else 'FAIL' end) || ' owner A sees own members, none of gym B');
    r := r || ((case when (select count(*) from public.payments where gym_id <> gA) = 0 then 'PASS' else 'FAIL' end) || ' owner A sees no gym B payments');
    r := r || ((case when (select count(*) from public.notifications where gym_id <> gA) = 0 then 'PASS' else 'FAIL' end) || ' owner A sees no gym B notifications');
    r := r || ((case when (select count(*) from public.profiles where id = uB) = 0 then 'PASS' else 'FAIL' end) || ' owner A cannot read gym B profiles');
    r := r || ((case when (select count(*) from public.gyms where id <> gA) = 0 then 'PASS' else 'FAIL' end) || ' owner A sees only own gym row');
    r := r || ((case when (select count(*) from public.get_leaderboard() where id in (mB, mShB)) = 0 then 'PASS' else 'FAIL' end) || ' leaderboard RPC excludes gym B');

    ok := false;
    begin
        insert into public.members (name, email, gym_id) values ('Intruder', 'iso-intruder@forge.test', gB);
    exception when others then ok := true;
    end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner A cannot insert into gym B');

    update public.members set name = 'hacked' where id = mB;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' owner A cannot update gym B member');

    delete from public.payments where gym_id = gB;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' owner A cannot delete gym B payments');

    insert into public.notifications (title, message) values ('auto', 'gym default') returning gym_id into v;
    r := r || ((case when v = gA then 'PASS' else 'FAIL' end) || ' insert without gym_id lands in own gym');

    perform public.revoke_deleted_user(null, 'iso-owner-b@forge.test');
    reset role;
    perform set_config('request.jwt.claims', '', true);
    r := r || ((case when (select deleted_at from public.profiles where id = uB) is null then 'PASS' else 'FAIL' end) || ' owner A cannot revoke a gym B account');

    -- ---------------------------------------------------------------- trainer A
    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    b := public.claim_member(mB);
    r := r || ((case when not b then 'PASS' else 'FAIL' end) || ' trainer A cannot claim gym B member');
    b := public.claim_member(mA);
    r := r || ((case when b then 'PASS' else 'FAIL' end) || ' trainer A can claim own-gym member (control)');
    r := r || ((case when (select count(*) from public.members where gym_id <> gA) = 0 then 'PASS' else 'FAIL' end) || ' trainer A sees no gym B members');
    r := r || ((case when (select count(*) from public.sessions where id = sB) = 0 then 'PASS' else 'FAIL' end) || ' trainer A sees no gym B sessions');
    update public.sessions set status = 'Cancelled' where id = sB;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' trainer A cannot cancel a gym B session');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- ---------------------------------------------------------------- member A
    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false;
    begin update public.profiles set gym_id = gB where id = uMemA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot move own profile to gym B');
    ok := false;
    begin update public.profiles set role = 'owner' where id = uMemA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot make themselves owner');
    ok := false;
    begin update public.profiles set deleted_at = now() where id = uMemA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot change own deleted_at');
    update public.profiles set name = 'Member A renamed' where id = uMemA;
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' member can still edit own name (control)');
    r := r || ((case when (select count(*) from public.get_leaderboard() where id in (mB, mShB)) = 0 then 'PASS' else 'FAIL' end) || ' member leaderboard excludes gym B');

    -- PT sessions (member A): view + cancel only, 12h notice, no cross-gym access
    r := r || ((case when (select count(*) from public.sessions where id = sB) = 0
                      and (select count(*) from public.sessions where id in (sFar, sNear, sPast)) = 3 then 'PASS' else 'FAIL' end) || ' member sees own sessions, none of gym B');
    update public.sessions set status = 'Cancelled' where id = sB;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' member cannot cancel a gym B session');
    ok := false;
    begin update public.sessions set status = 'Cancelled' where id = sNear; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot cancel within 12 hours of start');
    ok := false;
    begin update public.sessions set date = date + 7 where id = sFar; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot edit session fields other than status');
    ok := false;
    begin update public.sessions set status = 'Completed' where id = sFar; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot mark an upcoming session Completed');
    update public.sessions set status = 'Cancelled' where id = sFar;
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' member can cancel 12+ hours ahead (control)');
    ok := false;
    begin update public.sessions set status = 'Completed' where id = sPast; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot mark a past session Completed without check-in');
    update public.sessions set status = 'No-show' where id = sPast;
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' past-day auto-close (Confirmed -> No-show) still allowed (control)');
    ok := false;
    begin
        insert into public.sessions (trainer_id, member_id, client_name, date, time_from, status)
            values (tA, mA, 'Member A', (ist + interval '5 days')::date, '10:00', 'Confirmed');
    exception when others then ok := true;
    end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot create a session');
    delete from public.sessions where id = sNear;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' member cannot delete a session');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- Trainer can still cancel inside the 12h window (the rule binds members only)
    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.sessions set status = 'Cancelled' where id = sNear;
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' trainer can cancel within 12 hours (control)');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- ---------------------------------------------------------------- gymless user
    perform set_config('request.jwt.claims', json_build_object('sub', uStray, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.members) = 0
                      and (select count(*) from public.gyms) = 0
                      and (select count(*) from public.get_leaderboard()) = 0 then 'PASS' else 'FAIL' end) || ' gymless user sees no gym data');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- ---------------------------------------------------------------- anonymous
    perform set_config('role', 'anon', true);
    begin
        select count(*) into n from public.members;
    exception when insufficient_privilege then n := 0;
    end;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' anonymous caller sees no members');
    begin
        perform public.revoke_deleted_user(null, 'iso-member-a@forge.test');
    exception when insufficient_privilege then null;
    end;
    reset role;
    r := r || ((case when (select deleted_at from public.profiles where id = uMemA) is null then 'PASS' else 'FAIL' end) || ' anonymous caller cannot revoke accounts');

    -- ---------------------------------------------------------------- read-only (inactive) gym A
    update public.gyms set subscription_status = 'inactive' where id = gA;

    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.members where gym_id = gA) > 0 then 'PASS' else 'FAIL' end) || ' inactive gym: owner can still read');
    ok := false;
    begin insert into public.notifications (title, message) values ('x', 'y'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' inactive gym: insert refused');
    update public.members set name = 'changed' where id = mA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' inactive gym: update refused');
    delete from public.payments where gym_id = gA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' inactive gym: delete refused');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    b := public.claim_member(mShA);
    r := r || ((case when not b then 'PASS' else 'FAIL' end) || ' inactive gym: claim_member refused');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    update public.profiles set name = 'blocked' where id = uMemA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' inactive gym: profile edit refused');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- ---------------------------------------------------------------- billing rule (gym B, as owner B)
    -- New gym: inside its 14-day trial, so it can write
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when public.current_gym_is_active() then 'PASS' else 'FAIL' end) || ' new gym can write during its trial');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set trial_ends_at = now() - interval '1 day' where id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false;
    begin insert into public.notifications (title, message) values ('x', 'y'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trial over, unpaid: writes refused');
    r := r || ((case when (select count(*) from public.members where gym_id = gB) > 0 then 'PASS' else 'FAIL' end) || ' trial over, unpaid: reads still allowed');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set billing_status = 'active' where id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    insert into public.notifications (title, message) values ('paid', 'ok');
    r := r || 'PASS paid subscription after trial: writes allowed'::text;
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set billing_status = 'pending', grace_until = now() + interval '3 days' where id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when public.current_gym_is_active() then 'PASS' else 'FAIL' end) || ' failed payment inside 7-day grace: still writable');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set grace_until = now() - interval '1 minute' where id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false;
    begin insert into public.notifications (title, message) values ('x', 'y'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' grace over: writes refused');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set billing_status = null, razorpay_subscription_id = null, grace_until = null where id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when not public.current_gym_is_active() then 'PASS' else 'FAIL' end) || ' cancelled after trial: read-only (no escape by cancelling)');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set billing_exempt = true where id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when public.current_gym_is_active() then 'PASS' else 'FAIL' end) || ' billing-exempt gym can write without paying');
    ok := false;
    begin perform public.gym_is_active(gA); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' signed-in user cannot probe another gym''s status');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- Always abort: the report is the error message and nothing is kept.
    raise exception E'ISOLATION REPORT (% checks, % failed)\n%',
        array_length(r, 1),
        (select count(*) from unnest(r) x where x like 'FAIL%'),
        array_to_string(r, E'\n');
end $$;
