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
    lA uuid; lB uuid; wA uuid; cA uuid; cP uuid;
    wk date := date_trunc('week', ist)::date;   -- this week's Monday
begin
    -- ---------------------------------------------------------------- fixtures (as postgres)
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
        (uA, 'iso-owner-a@forge.test', '{"name":"Owner A"}', '{}'),
        (uB, 'iso-owner-b@forge.test', '{"name":"Owner B"}', '{}');
    gA := public.create_gym_for_owner(uA, 'Iso Gym A', false);
    gB := public.create_gym_for_owner(uB, 'Iso Gym B', false);
    r := r || ((case when gA is not null and gB is not null and gA <> gB then 'PASS' else 'FAIL' end) || ' each new owner gets a separate gym');

    insert into public.trainers (name, email, gym_id) values ('Trainer A', 'iso-trainer-a@forge.test', gA) returning id into tA;
    insert into public.members (name, email, gym_id) values ('Member A', 'iso-member-a@forge.test', gA) returning id into mA;
    insert into public.members (name, email, gym_id) values ('Member B', 'iso-member-b@forge.test', gB) returning id into mB;
    insert into public.members (name, email, gym_id) values ('Shared A', 'iso-shared@forge.test', gA) returning id into mShA;
    insert into public.members (name, email, gym_id) values ('Shared B', 'iso-shared@forge.test', gB) returning id into mShB;
    insert into public.members (name, email, gym_id) values ('Amb A', 'iso-amb@forge.test', gA), ('Amb B', 'iso-amb@forge.test', gB);
    r := r || 'PASS same email allowed in two gyms'::text;
    insert into public.payments (member_id, member_name, amount, gym_id) values (mA, 'Member A', 100, gA), (mB, 'Member B', 100, gB);
    insert into public.notifications (title, message, gym_id) values ('A', 'for A', gA), ('B', 'for B', gB);
    insert into public.notifications (title, message, audience, member_id, gym_id)
        values ('Private', 'Hi Member A', 'expiring', mA, gA), ('Private', 'Hi Shared A', 'expiring', mShA, gA);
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
    r := r || ((case when (select count(*) from public.notifications where title = 'Private') = 2 then 'PASS' else 'FAIL' end) || ' owner A sees every personal reminder they sent');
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
    r := r || ((case when (select count(*) from public.notifications where title = 'Private') = 0
                      and exists (select 1 from public.notifications where title = 'A') then 'PASS' else 'FAIL' end) || ' trainer sees broadcasts but no personal reminders');
    update public.sessions set status = 'Cancelled' where id = sB;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' trainer A cannot cancel a gym B session');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- ---------------------------------------------------------------- member A
    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select array_agg(member_id) from public.notifications where title = 'Private') = array[mA]
                      and exists (select 1 from public.notifications where title = 'A') then 'PASS' else 'FAIL' end) || ' member sees broadcasts and only their own personal reminder');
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

    -- ---------------------------------------------------------------- leads, consents, leaderboard
    insert into public.members (name, email, gym_id) select 'Rank ' || i, 'iso-rank-' || i || '@forge.test', gA from generate_series(1, 12) i;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    insert into public.leads (name, phone) values ('Lead B', '+91 98111 22334') returning id into lB;
    insert into public.consents (document, version) values ('terms', 'iso');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    insert into public.leads (name, phone) values ('Lead A', '+91 98111 22334') returning id into lA;
    r := r || ((case when (select gym_id from public.leads where id = lA) = gA then 'PASS' else 'FAIL' end) || ' trainer adds a lead in own gym; same phone allowed in two gyms');
    ok := false;
    begin insert into public.leads (name, phone) values ('Dup', '098111-22334'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' same phone refused twice in one gym, whatever the format');
    ok := false;
    begin insert into public.leads (name, phone, gym_id) values ('X', '9000000001', gB); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer A cannot insert a gym B lead');
    update public.leads set notes = 'x' where id = lB;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' trainer A cannot update a gym B lead');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.leads) = 1 and exists (select 1 from public.leads where id = lA) then 'PASS' else 'FAIL' end) || ' owner A sees the trainer''s lead, none of gym B');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.leads) = 0 then 'PASS' else 'FAIL' end) || ' member sees no leads');
    ok := false;
    begin insert into public.leads (name, phone) values ('M', '9000000002'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot add a lead');
    insert into public.consents (document, version) values ('health_data', 'iso');
    r := r || ((case when (select count(*) from public.consents) = 1 then 'PASS' else 'FAIL' end) || ' member records and sees only own consent');
    ok := false;
    begin insert into public.consents (document, version, profile_id) values ('terms', 'iso', uA); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' consent cannot be recorded for someone else');
    ok := false;
    begin insert into public.consents (document, version, accepted_at) values ('terms', 'iso', now() - interval '1 year'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' consent cannot be backdated');
    ok := false;
    begin update public.consents set version = 'x'; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' consent cannot be edited');
    ok := false;
    begin delete from public.consents; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' consent cannot be deleted');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.consents) = 1 and exists (select 1 from public.consents where profile_id = uMemA) then 'PASS' else 'FAIL' end) || ' owner A sees own gym consents, none of gym B');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- ---------------------------------------------------------------- points, boards, goals, challenges, referrals
    -- Shared B: a gap, then last week Mon-Wed with a workout-heavy Monday
    insert into public.client_attendance (member_id, member_name, date, time, gym_id)
        select mShB, 'Shared B', d, '07:00', gB from unnest(array[wk - 17, wk - 7, wk - 6, wk - 5]) d;
    insert into public.workout_logs (member_id, log_date, gym_id) select mShB, wk - 7, gB from generate_series(1, 4);
    r := r || ((case when (select sum(points) from public.points_ledger(gB, wk - 7, mShB)) = 290 then 'PASS' else 'FAIL' end) || ' points: 100 (capped day) + 20 + 20 + 100 weekly goal + 50 comeback');
    r := r || ((case when (select count(*) from public.points_ledger(gB, wk - 7, mShB) where kind = 'goal' and day = wk - 5) = 1 then 'PASS' else 'FAIL' end) || ' weekly goal is earned on the day it is reached');
    insert into public.weekly_goals (member_id, week_start, goal, gym_id) values (mShB, wk - 7, 4, gB);
    r := r || ((case when (select sum(points) from public.points_ledger(gB, wk - 7, mShB)) = 190 then 'PASS' else 'FAIL' end) || ' a weekly goal of 4 is not met by 3 days');
    -- Rank i has i joined referrals = 300 x i points
    insert into public.leads (name, phone, source, referred_by, status, converted_at, gym_id)
        select 'Ref', '90000' || lpad((i * 100 + k)::text, 5, '0'), 'referral', m.id, 'converted', now(), gA
        from generate_series(1, 12) i join public.members m on m.email = 'iso-rank-' || i || '@forge.test' cross join lateral generate_series(1, i) k;
    update public.members set hide_from_leaderboard = true where email = 'iso-rank-12@forge.test';
    insert into public.workouts (member_id, name, exercises, gym_id) values (mA, 'W', '[{"id":"e1","name":"Squat","sets":3,"completed":false}]', gA) returning id into wA;
    insert into public.workouts (member_id, name, exercises, gym_id) values (mShA, 'Other', '[]', gA);
    insert into public.messages (sender_id, receiver_id, content, gym_id) values (uTA, uMemA, 'Hi', gA), (uA, uTA, 'Not for members', gA);
    insert into public.diets (member_id, trainer_id, target_calories, gym_id) values (mA, tA, 2000, gA), (mShA, null, 2100, gA);
    insert into public.challenges (title, metric, target, reward_points, target_silver, silver_points, start_date, end_date, gym_id)
        values ('Tiers', 'workouts', 1, 70, 5, 80, ist::date - 3, ist::date + 3, gA) returning id into cA;
    insert into public.challenges (title, metric, target, reward_points, personal_increase, start_date, end_date, gym_id)
        values ('Personal', 'checkins', 2, 10, 20, ist::date, ist::date + 27, gA) returning id into cP;
    insert into public.client_attendance (member_id, member_name, date, time, gym_id)
        select mA, 'Member A', wk - i, '07:00', gA from generate_series(1, 10) i;

    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false;
    begin insert into public.workouts (member_id, name, exercises) values (mA, 'Own', '[]'); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot create a workout');
    update public.workouts set exercises = '[{"id":"e1","name":"Squat","sets":3,"completed":true,"completedAt":"2026-01-01"}]' where id = wA;
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' member can tick off an exercise (control)');
    ok := false;
    begin update public.workouts set exercises = '[{"id":"e1","name":"Squat","sets":1,"completed":true}]' where id = wA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot change an exercise');
    ok := false;
    begin update public.workouts set name = 'x' where id = wA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot rename a workout');
    delete from public.workouts where id = wA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' member cannot delete a workout');
    update public.diets set target_calories = 9999;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 and (select count(*) from public.diets) = 1 then 'PASS' else 'FAIL' end) || ' member reads only their own diet and cannot change it');
    delete from public.diets;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' member cannot delete a diet');
    -- messages: Trainer A wrote to Member A before this
    ok := false;
    begin insert into public.messages (sender_id, receiver_id, content) values (uTA, uMemA, 'fake'); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot send a message as their trainer');
    ok := false;
    begin insert into public.messages (sender_id, receiver_id, content, sent_at) values (uMemA, uTA, 'old', now() - interval '7 days'); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot backdate a message');
    insert into public.messages (sender_id, receiver_id, content) values (uMemA, uTA, 'Hello');
    r := r || ((case when (select array_agg(content order by content) from public.messages) = array['Hello', 'Hi'] then 'PASS' else 'FAIL' end) || ' member can send, and reads only their own messages (control)');
    update public.messages set content = 'edited';
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' nobody can edit a message, sent or received');
    delete from public.messages;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' nobody can delete a message');
    select month_points into n from public.get_my_points();
    ok := false;
    begin insert into public.workout_logs (member_id, workout_id, log_date) values (mA, wA, ist::date - 5); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot backdate a workout');
    ok := false;
    begin insert into public.workout_logs (member_id, workout_id, log_date, kcal) values (mA, wA, ist::date, 999999); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot log an absurd kcal');
    ok := false;
    begin insert into public.workout_logs (member_id, log_date) values (mA, ist::date); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot log a workout that is not theirs');
    ok := false;
    begin insert into public.client_attendance (member_id, member_name, date, time) values (mA, 'Member A', ist::date, '07:00'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot check themselves in');
    r := r || ((case when (select count(*) from public.client_attendance) = 10 then 'PASS' else 'FAIL' end) || ' member still sees own check-ins (control)');
    update public.members set points = 99999, streak = 99, goal = 'Strength' where id = mA;
    r := r || ((case when (select points = 0 and streak = 0 and goal = 'Strength' from public.members where id = mA) then 'PASS' else 'FAIL' end) || ' member cannot set own points; the rest of the edit is saved');
    ok := false;
    begin update public.members set plan_price = 1 where id = mA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot change their agreed plan price');
    insert into public.challenge_participants (challenge_id, member_id) values (cA, mA);
    ok := false;
    begin update public.challenge_participants set completed_at = now() where challenge_id = cA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' unfinished challenge cannot be claimed');
    ok := false;
    begin insert into public.challenge_participants (challenge_id, member_id, completed_at) values (cP, mA, now()); if (select completed_at from public.challenge_participants where challenge_id = cP) is null then raise exception 'x'; end if; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' joining as already completed is not possible');
    insert into public.workout_logs (member_id, workout_id, log_date) values (mA, wA, ist::date);
    update public.challenge_participants set completed_at = now() - interval '40 days' where challenge_id = cA;
    r := r || ((case when (select completed_at > now() - interval '1 hour' from public.challenge_participants where challenge_id = cA) then 'PASS' else 'FAIL' end) || ' finished challenge can be claimed, at the server''s time');
    ok := false;
    begin update public.challenge_participants set silver_at = now() where challenge_id = cA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' silver cannot be claimed on bronze progress');
    ok := false;
    begin update public.challenge_participants set completed_at = null where challenge_id = cA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' a claim cannot be undone and repeated');
    insert into public.challenge_participants (challenge_id, member_id, target) values (cP, mA, 1);
    r := r || ((case when (select target from public.challenge_participants where challenge_id = cP) = 12 then 'PASS' else 'FAIL' end) || ' personal target is 120% of the last 4 weeks, set by the database');
    r := r || ((case when (select month_points from public.get_my_points()) = n + 100 then 'PASS' else 'FAIL' end) || ' workout (30) and bronze (70) reach own month points');
    r := r || ((case when (select count(*) from public.get_my_points()) = 1 then 'PASS' else 'FAIL' end) || ' member sees only own totals');
    insert into public.weekly_goals (member_id, week_start, goal) values (mA, wk + 7, 2);
    ok := false;
    begin insert into public.weekly_goals (member_id, week_start, goal) values (mA, wk, 2); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' weekly goal cannot change for the current week');
    r := r || ((case when (select count(*) from public.weekly_goals) = 1 then 'PASS' else 'FAIL' end) || ' member sees own weekly goal, none of gym B');
    perform public.refer_friend('Friend', '98765 43210');
    perform public.refer_friend('Known', '+91 98111 22334');
    ok := false;
    begin perform public.refer_friend('Bad', '12'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' referral with a bad phone number refused');
    r := r || ((case when (select count(*) from public.leads) = 0 then 'PASS' else 'FAIL' end) || ' member still cannot read leads after referring');
    ok := false;
    begin perform public.points_ledger(gA, ist::date); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot read the points ledger');
    ok := false;
    begin insert into public.renewal_reminders (member_id) values (mA); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot add a renewal reminder');
    ok := false;
    begin update public.gyms set founding = true, member_limit = 9999; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot change gym plan settings');
    -- 15 members: top 8 listed, plus own row
    r := r || ((case when (select count(*) from public.get_leaderboards() where board = 'points') between 8 and 9 and (select max(score) from public.get_leaderboards() where board = 'points') = 3600 then 'PASS' else 'FAIL' end) || ' points board lists the top half and own row');
    r := r || ((case when (select member_id is null and name = 'Hidden member' from public.get_leaderboards() where board = 'points' and rank = 1) then 'PASS' else 'FAIL' end) || ' hidden member is listed without a name');
    r := r || ((case when (select count(*) from public.get_leaderboards() where is_me) = 3 and (select rank from public.get_leaderboards() where board = 'consistent' and is_me) is not distinct from (select rank from public.get_leaderboards() where board = 'consistent' and is_me and score > 0) then 'PASS' else 'FAIL' end) || ' own row on every board that applies; no rank without a score');
    r := r || ((case when (select count(*) from public.get_leaderboards() where rank is null and not is_me) = 0 then 'PASS' else 'FAIL' end) || ' only the caller can appear without a rank');
    r := r || ((case when (select count(*) from public.get_leaderboard()) between 8 and 9 then 'PASS' else 'FAIL' end) || ' leaderboard for older app versions still works');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    ok := false;
    begin update public.leads set status = 'converted' where id = lA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot convert a lead');
    ok := false;
    begin insert into public.leads (name, phone, status) values ('C', '9000000005', 'converted'); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot add a converted lead');
    ok := false;
    begin update public.leads set status = 'lost' where name = 'Ref'; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot undo a conversion');
    ok := false;
    begin update public.leads set referred_by = mA where name = 'Ref'; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot change the referrer of a converted lead');
    delete from public.leads where id = lA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' trainer cannot delete a lead');
    update public.leads set referred_by = mA, status = 'ready' where id = lA;
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' trainer can record a referrer and mark a lead ready (control)');
    insert into public.workouts (member_id, name, exercises) values (mA, 'T', '[]');
    update public.workouts set name = 'T2' where member_id = mA and name = 'T';
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' trainer can create and change a workout (control)');
    -- one check-in per member per day (Member A has one the day before this week, at 07:00)
    insert into public.client_attendance (member_id, member_name, date, time) values (mA, 'Member A', ist::date, '08:00');
    delete from public.client_attendance where member_id = mA and date = ist::date and time = '08:00';
    get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' trainer can check a member in (control)');
    ok := false;
    begin insert into public.client_attendance (member_id, member_name, date, time) values (mA, 'Member A', wk - 1, '09:00'); exception when unique_violation then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' a second check-in on the same day is refused');
    insert into public.client_attendance (member_id, member_name, date, time) values (mA, 'Member A', wk - 1, '09:00') on conflict (member_id, date) do nothing;
    r := r || ((case when (select array_agg(time) from public.client_attendance where member_id = mA and date = wk - 1) = array['07:00'] then 'PASS' else 'FAIL' end) || ' checking in twice from the app keeps the first time');
    ok := false;
    begin insert into public.client_attendance (member_id, member_name, date, time) values (mB, 'Member B', ist::date, '09:00'); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer A cannot check in a gym B member');
    ok := false;
    begin update public.client_attendance set member_id = mB where member_id = mA and date = wk - 1; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer A cannot move a check-in to a gym B member');
    -- Member A is trainer A's client, Shared A is not
    ok := false;
    begin insert into public.workouts (member_id, name, exercises) values (mShA, 'T', '[]'); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot give a workout to someone else''s client');
    update public.workouts set archived_at = now() where member_id = mShA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 and (select count(*) from public.workouts where member_id = mShA) = 1 then 'PASS' else 'FAIL' end) || ' trainer can read but not change another member''s workout');
    delete from public.workouts where member_id = mShA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' trainer cannot delete another member''s workout');
    ok := false;
    begin update public.workouts set member_id = mShA where member_id = mA and name = 'T2'; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot move a workout to another member');
    ok := false;
    begin perform public.save_member_with_payment(jsonb_build_object('id', mA, 'expiry_date', '2030-01-31'), jsonb_build_object('member_id', mA, 'amount', 500)); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot renew a member or record a payment');
    -- saved the way the app does it
    insert into public.diets (member_id, trainer_id, target_calories) values (mA, tA, 2200) on conflict (member_id) do update set target_calories = excluded.target_calories;
    r := r || ((case when (select target_calories from public.diets where member_id = mA) = 2200 then 'PASS' else 'FAIL' end) || ' trainer can save their own client''s diet (control)');
    ok := false;
    begin insert into public.diets (member_id, trainer_id, target_calories) values (mShA, tA, 2200) on conflict (member_id) do update set target_calories = excluded.target_calories; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot save a diet for someone else''s client');
    update public.diets set target_calories = 9999 where member_id = mShA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 and (select target_calories from public.diets where member_id = mShA) = 2100 then 'PASS' else 'FAIL' end) || ' trainer can read but not change another member''s diet');
    ok := false;
    begin update public.diets set member_id = mShB where member_id = mA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot move a diet to another member');
    insert into public.weekly_goals (member_id, week_start, goal) values (mA, wk + 7, 4) on conflict (member_id, week_start) do update set goal = 4;
    r := r || ((case when (select goal from public.weekly_goals where member_id = mA) = 4 then 'PASS' else 'FAIL' end) || ' trainer can adjust a client''s weekly goal');
    ok := false;
    begin insert into public.weekly_goals (member_id, week_start, goal) values (mB, wk + 7, 4); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot set a goal for a gym B member');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when exists (select 1 from public.leads where phone_key = '9876543210' and referred_by = mA and gym_id = gA) and not exists (select 1 from public.leads where name = 'Known') then 'PASS' else 'FAIL' end) || ' referral arrives as a lead; a known number is skipped');
    update public.leads set status = 'converted', converted_member_id = mA, converted_at = '2020-01-01' where id = lA;
    r := r || ((case when (select converted_at = now() and converted_member_id = mA from public.leads where id = lA) then 'PASS' else 'FAIL' end) || ' owner converts a lead, at the server''s time');
    ok := false;
    begin update public.leads set referred_by = (select id from public.members where email = 'iso-rank-1@forge.test') where id = lA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' referrer cannot change after conversion');
    delete from public.members where email = 'iso-rank-3@forge.test';
    r := r || ((case when not exists (select 1 from public.members where email = 'iso-rank-3@forge.test') then 'PASS' else 'FAIL' end) || ' owner can delete a member who referred converted leads (control)');
    update public.leads set status = 'contacted' where id = lA;
    r := r || ((case when (select converted_at is null from public.leads where id = lA) then 'PASS' else 'FAIL' end) || ' undoing a conversion clears its time');
    -- renewal, payment and renewal record: all or nothing
    perform public.save_member_with_payment(jsonb_build_object('id', mShA, 'expiry_date', '2030-01-31', 'amount_paid', 500, 'badges', jsonb_build_array('champion')),
        jsonb_build_object('member_id', mShA, 'member_name', 'Shared A', 'amount', 500, 'method', 'UPI', 'discount', 0, 'paid_at', now(), 'created_by', uA),
        jsonb_build_object('member_id', mShA, 'previous_expiry', '2029-12-31', 'new_expiry', '2030-01-31', 'kind', 'renewal', 'plan_change', 'none', 'renewed_at', now()));
    r := r || ((case when (select expiry_date = '2030-01-31' and amount_paid = 500 and badges = array['champion'] and name = 'Shared A' and gym_id = gA from public.members where id = mShA)
                      and (select count(*) from public.payments where member_id = mShA and amount = 500 and method = 'UPI' and gym_id = gA) = 1
                      and (select count(*) from public.membership_renewals where member_id = mShA and gym_id = gA) = 1 then 'PASS' else 'FAIL' end) || ' owner saves a renewal, its payment and its record together (control)');
    ok := false;
    begin perform public.save_member_with_payment(jsonb_build_object('id', mShA, 'expiry_date', '2031-01-31'), jsonb_build_object('member_id', mShA, 'amount', -1),
        jsonb_build_object('member_id', mShA, 'previous_expiry', '2030-01-31', 'kind', 'renewal')); exception when check_violation then ok := true; end;
    r := r || ((case when ok and (select expiry_date from public.members where id = mShA) = '2030-01-31' and (select count(*) from public.membership_renewals where member_id = mShA) = 1 then 'PASS' else 'FAIL' end) || ' payment refused: the member is not renewed either');
    v := gen_random_uuid();
    perform public.save_member_with_payment(jsonb_build_object('id', v, 'name', 'New', 'email', 'iso-new@forge.test', 'amount_paid', 700), jsonb_build_object('member_id', v, 'amount', 700), null, true);
    r := r || ((case when (select gym_id = gA and amount_paid = 700 and goal is not null from public.members where id = v) and (select count(*) from public.payments where member_id = v) = 1 then 'PASS' else 'FAIL' end) || ' owner adds a member with a first payment together');
    delete from public.members where id = v;
    ok := false;
    begin perform public.save_member_with_payment(jsonb_build_object('id', mB, 'expiry_date', '2030-01-31'), jsonb_build_object('member_id', mB, 'amount', 500)); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner A cannot renew a gym B member');
    insert into public.renewal_reminders (member_id) values (mA);
    ok := false;
    begin update public.gyms set member_limit = 9999; if not found then raise exception 'x'; end if; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner cannot raise the member limit');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.renewal_reminders) = 0 and (select count(*) from public.weekly_goals where gym_id = gA) = 0 then 'PASS' else 'FAIL' end) || ' owner B sees no gym A reminders or goals');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    update public.gyms set founding = true where id = gB;
    r := r || ((case when (select trial_ends_at = created_at + interval '30 days' from public.gyms where id = gB) then 'PASS' else 'FAIL' end) || ' founding gym gets a 30-day trial');

    -- ---------------------------------------------------------------- removed accounts (their login still works)
    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    perform public.revoke_deleted_user(uTA, null);
    perform public.revoke_deleted_user(uMemA, null);
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.members) = 0 and (select count(*) from public.sessions) = 0
                      and (select count(*) from public.leads) = 0 and (select count(*) from public.notifications) = 0
                      and (select count(*) from public.progress_logs) = 0 and (select count(*) from public.messages) = 0
                      and (select count(*) from public.gyms) = 0 and (select count(*) from public.get_leaderboards()) = 0 then 'PASS' else 'FAIL' end) || ' removed trainer sees no gym data');
    r := r || ((case when (select count(*) from public.profiles) = 1 and (select deleted_at from public.profiles where id = uTA) is not null then 'PASS' else 'FAIL' end) || ' removed trainer can read only their own profile (the app needs it to say the account was removed)');
    update public.profiles set deleted_at = null where id = uTA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' removed trainer cannot restore themselves');
    ok := false;
    begin insert into public.leads (name, phone, gym_id) values ('Removed', '9000000005', gA); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' removed trainer cannot add a lead');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.members) = 0 and (select count(*) from public.sessions) = 0
                      and (select count(*) from public.leads) = 0 and (select count(*) from public.notifications) = 0
                      and (select count(*) from public.progress_logs) = 0 and (select count(*) from public.messages) = 0
                      and (select count(*) from public.gyms) = 0 and (select count(*) from public.get_leaderboards()) = 0 then 'PASS' else 'FAIL' end) || ' removed member sees no gym data');
    r := r || ((case when (select count(*) from public.profiles) = 1 and (select deleted_at from public.profiles where id = uMemA) is not null then 'PASS' else 'FAIL' end) || ' removed member can read only their own profile (the app needs it to say the account was removed)');
    update public.profiles set deleted_at = null where id = uMemA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' removed member cannot restore themselves');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    perform public.restore_user_access('iso-trainer-a@forge.test');
    perform public.restore_user_access('iso-member-a@forge.test');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uTA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.members where gym_id = gA) > 0 then 'PASS' else 'FAIL' end) || ' restored trainer sees the gym again (control)');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    perform set_config('request.jwt.claims', json_build_object('sub', uMemA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.members where id = mA) = 1 then 'PASS' else 'FAIL' end) || ' restored member sees their own record again (control)');
    reset role;
    perform set_config('request.jwt.claims', '', true);

    -- a removed person added again starts fresh: Shared A (a member of gym A) becomes a trainer at gym B
    insert into auth.identities (provider_id, user_id, identity_data, provider) values (uProv::text, uProv, jsonb_build_object('sub', uProv, 'email', 'iso-shared@forge.test'), 'email');
    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    perform public.revoke_deleted_user(uProv, null);
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true);
    insert into public.trainers (name, email) values ('Back again', 'ISO-shared@forge.test'), ('In use', 'iso-member-a@forge.test');
    reset role;
    perform set_config('request.jwt.claims', '', true);
    r := r || ((case when (select count(*) from auth.users where email = 'iso-shared@forge.test') = 0
                      and (select email from auth.identities where user_id = uProv) like 'forgefitnessapp.team+retired-%'
                      and (select email like 'forgefitnessapp.team+retired-%' and deleted_at is not null from public.profiles where id = uProv) then 'PASS' else 'FAIL' end) || ' adding a removed person again frees their email; the old account stays removed');
    v := gen_random_uuid();
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (v, 'iso-shared@forge.test', '{"role":"trainer"}', '{}');
    r := r || ((case when (select profile_id from public.trainers where name = 'Back again' and gym_id = gB) = v
                      and (select gym_id = gB and role = 'trainer' and deleted_at is null from public.profiles where id = v) then 'PASS' else 'FAIL' end) || ' they can sign up again and join the gym that added them');
    r := r || ((case when (select email from auth.users where id = uMemA) = 'iso-member-a@forge.test' then 'PASS' else 'FAIL' end) || ' an active person''s login is never touched');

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
    ok := false;
    begin insert into public.leads (name, phone) values ('Late', '9000000003'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' inactive gym: lead insert refused');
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
    ok := false;
    begin perform public.refer_friend('Late', '9000000004'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' inactive gym: referral refused');
    update public.profiles set name = 'blocked' where id = uMemA;
    get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' inactive gym: profile edit refused');
    insert into public.consents (document, version) values ('health_data', 'iso-2');
    r := r || 'PASS inactive gym: member can still give consent'::text;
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
