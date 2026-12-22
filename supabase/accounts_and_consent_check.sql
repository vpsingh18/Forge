-- Checks for accounts, the Forge admin, consent, photos, owner alerts and small-gym leaderboards.
-- Run in the Supabase SQL Editor. It always ends with an error on purpose, so everything is rolled back:
-- the error text is the report.
do $$
declare
    uA uuid := gen_random_uuid(); uB uuid := gen_random_uuid(); uT uuid := gen_random_uuid(); uM uuid := gen_random_uuid();
    uK uuid := gen_random_uuid(); uX uuid := gen_random_uuid();
    gA uuid; gB uuid; tA uuid; mA uuid; mK uuid; c1 uuid; c2 uuid; l1 uuid;
    r text[] := '{}'; n int; ok boolean;
begin
    -- Sign-up: nobody can make themselves an owner or the Forge admin
    ok := false;
    begin insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (gen_random_uuid(), 'chk-x@forge.test', '{"role":"owner"}', '{}'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' public owner sign-up refused');
    ok := false;
    begin insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (gen_random_uuid(), 'chk-y@forge.test', '{"role":"admin"}', '{}'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' admin sign-up refused');
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
        (uA, 'chk-a@forge.test', '{"name":"Owner A"}', '{}'), (uB, 'chk-b@forge.test', '{"name":"Owner B"}', '{}');
    gA := public.create_gym_for_owner(uA, 'Chk A', false);
    gB := public.create_gym_for_owner(uB, 'Chk B', true);
    ok := false; begin perform public.create_gym_for_owner(uA, 'Again', false); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' an owner cannot be given a second gym');
    r := r || ((case when (select not founding and trial_ends_at < now() + interval '15 days' from public.gyms where id = gA)
        and (select founding and trial_ends_at > now() + interval '29 days' from public.gyms where id = gB) then 'PASS' else 'FAIL' end) || ' new gyms: 14-day trial, 30 days when founding');
    insert into public.trainers (name, email, gym_id) values ('T', 'chk-t@forge.test', gA) returning id into tA;
    insert into public.members (name, email, gym_id, trainer_id, membership_type) values ('Adult', 'chk-m@forge.test', gA, tA, 'pt') returning id into mA;
    insert into public.members (name, email, gym_id, trainer_id, membership_type, dob) values ('Kid', 'chk-k@forge.test', gA, tA, 'pt', current_date - 5500) returning id into mK;
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
        (uT, 'chk-t@forge.test', '{"role":"trainer"}', '{}'), (uM, 'chk-m@forge.test', '{"role":"member"}', '{}'),
        (uK, 'chk-k@forge.test', '{"role":"member"}', '{}'), (uX, 'chk-adm@forge.test', '{"role":"member"}', '{}');
    update public.profiles set role = 'admin', gym_id = null where id = uX;

    -- Admin
    perform set_config('request.jwt.claims', json_build_object('sub', uX, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.admin_list_gyms() where id in (gA, gB)) = 2
        and (select owner_email = 'chk-a@forge.test' and active_members = 2 from public.admin_list_gyms() where id = gA) then 'PASS' else 'FAIL' end) || ' admin lists every gym');
    r := r || ((case when (select count(*) from public.members) = 0 and (select count(*) from public.payments) = 0 and (select count(*) from public.gyms) = 0
        and (select count(*) from public.profiles) = 1 then 'PASS' else 'FAIL' end) || ' admin cannot read gym data directly');
    perform public.admin_update_gym(gA, false, 400);
    ok := false; begin perform public.admin_update_gym(gA, false, 0); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member limit of 0 refused');
    reset role;
    r := r || ((case when (select member_limit from public.gyms where id = gA) = 400 then 'PASS' else 'FAIL' end) || ' admin changes a member limit');

    -- Owner A
    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    ok := false; begin perform public.admin_list_gyms(); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner cannot list gyms');
    ok := false; begin perform public.create_gym_for_owner(uX, 'Mine', true); exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' signed-in users cannot create gyms');
    ok := false; begin perform public.admin_update_gym(gA, true, 9999); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner cannot change plan settings');
    ok := false; begin update public.members set photos_allowed = true where id = mA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner cannot allow photos for a member');
    insert into public.challenges (title, metric, target, reward_points, start_date, end_date) values ('Earned', 'checkins', 1, 10, current_date - 2, current_date + 2) returning id into c1;
    insert into public.challenges (title, metric, target, reward_points, start_date, end_date) values ('Empty', 'checkins', 1, 10, current_date - 2, current_date + 2) returning id into c2;
    reset role; perform set_config('request.jwt.claims', '', true);
    insert into public.challenge_participants (challenge_id, member_id, completed_at, gym_id) values (c1, mA, now(), gA);

    -- Trainer
    perform set_config('request.jwt.claims', json_build_object('sub', uT, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    ok := false; begin insert into public.progress_photos (member_id, photo_url) values (mA, 'x'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' photo refused until the member allows it');
    ok := false; begin update public.members set dob = '1990-01-01' where id = mK; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot change a birth date');
    ok := false; begin update public.members set dob = '1990-01-01' where id = mA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot fill in a missing birth date');
    update public.members set goal = 'Strength' where id = mK; get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' trainer can still edit a client (control)');
    insert into public.leads (name, phone) values ('Lead', '9811100001') returning id into l1;
    update public.leads set status = 'ready' where id = l1;
    r := r || ((case when (select count(*) from public.notifications) = 0 then 'PASS' else 'FAIL' end) || ' trainer does not see owner alerts');
    ok := false; begin insert into public.parental_consents (member_id, parent_name, parent_phone, version) values (mK, 'P', '9811100009', 'v'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' trainer cannot confirm parent consent');
    reset role;

    -- Adult member
    perform set_config('request.jwt.claims', json_build_object('sub', uM, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    ok := false; begin update public.profiles set role = 'admin' where id = uM; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot make themselves admin');
    update public.members set photos_allowed = true, dob = '1990-01-01' where id = mA;
    ok := false; begin update public.members set dob = '1991-01-01' where id = mA; exception when others then ok := true; end;
    r := r || ((case when ok and (select photos_allowed and dob = '1990-01-01' from public.members where id = mA) then 'PASS' else 'FAIL' end) || ' member allows photos and fills in a missing birth date, once');
    ok := false; begin update public.members set original_join_date = '2020-01-01' where id = mA; exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot change the original join date');
    perform public.refer_friend('Friend', '9811100002');
    r := r || ((case when (select count(*) from public.notifications) = 0 then 'PASS' else 'FAIL' end) || ' member does not see owner alerts');
    reset role;

    -- Under-18 member without, then with, a parent's consent
    perform set_config('request.jwt.claims', json_build_object('sub', uK, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    update public.members set photos_allowed = true where id = mK;
    r := r || ((case when (select photos_allowed is false from public.members where id = mK) then 'PASS' else 'FAIL' end) || ' under 18: photos stay off without the parent');
    ok := false; begin insert into public.parental_consents (member_id, parent_name, parent_phone, version) values (mK, 'P', '9811100009', 'v'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' member cannot confirm their own parent consent');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    ok := false; begin insert into public.parental_consents (member_id, parent_name, parent_phone, version) values (mK, 'P', '9811100009', 'v'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' owner B cannot confirm consent for a gym A member');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', uA, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    insert into public.parental_consents (member_id, parent_name, parent_phone, photos_allowed, version) values (mK, 'Parent', '9811100009', true, 'v');
    r := r || ((case when (select confirmed_by = uA and gym_id = gA from public.parental_consents where member_id = mK) then 'PASS' else 'FAIL' end) || ' owner confirms parent consent');
    r := r || ((case when (select count(*) from public.notifications where audience = 'owner') = 2 then 'PASS' else 'FAIL' end) || ' owner is told about the ready lead and the referral');
    delete from public.challenges where id = c1; get diagnostics n = row_count;
    r := r || ((case when n = 0 then 'PASS' else 'FAIL' end) || ' a challenge with earned points cannot be deleted');
    delete from public.challenges where id = c2; get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' a challenge nobody earned from can be deleted');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', uK, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    update public.members set photos_allowed = true where id = mK;
    r := r || ((case when (select photos_allowed from public.members where id = mK) and (select count(*) from public.parental_consents) = 1 then 'PASS' else 'FAIL' end) || ' under 18: photos on once the parent agreed');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', uT, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    insert into public.progress_photos (member_id, photo_url) values (mA, 'x'), (mK, 'x');
    r := r || 'PASS photos upload once allowed'::text;
    ok := false; begin update public.progress_photos set photo_url = 'z' where member_id = mA; exception when insufficient_privilege then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' a saved photo cannot be edited');
    delete from public.progress_photos where member_id = mA; get diagnostics n = row_count;
    r := r || ((case when n = 1 then 'PASS' else 'FAIL' end) || ' a saved photo can be deleted (control)');
    reset role; perform set_config('request.jwt.claims', '', true);
    delete from public.parental_consents where member_id = mK;
    perform set_config('request.jwt.claims', json_build_object('sub', uT, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    ok := false; begin insert into public.progress_photos (member_id, photo_url) values (mK, 'y'); exception when others then ok := true; end;
    r := r || ((case when ok then 'PASS' else 'FAIL' end) || ' photos stop when the parent withdraws');
    reset role; perform set_config('request.jwt.claims', '', true);

    -- Leaderboards in a gym of 6
    insert into public.members (name, email, gym_id, imported) select 'M' || i, 'chk-lb' || i || '@forge.test', gB, i = 1 from generate_series(1, 6) i;
    insert into public.client_attendance (member_id, member_name, date, time, gym_id)
    select m.id, m.name, (now() at time zone 'Asia/Kolkata')::date, '07:00', gB from public.members m where m.gym_id = gB;
    perform set_config('request.jwt.claims', json_build_object('sub', uB, 'role', 'authenticated')::text, true); perform set_config('role', 'authenticated', true);
    r := r || ((case when (select count(*) from public.get_leaderboards() where board = 'points') = 5 then 'PASS' else 'FAIL' end) || ' at least 5 are listed in a small gym');
    r := r || ((case when (select max(total) from public.get_leaderboards() where board = 'newcomers') = 5 then 'PASS' else 'FAIL' end) || ' imported members are not newcomers');
    reset role; perform set_config('request.jwt.claims', '', true);
    raise exception E'ACCOUNTS AND CONSENT REPORT (% checks, % failed)\n%',
        array_length(r, 1), (select count(*) from unnest(r) x where x like 'FAIL%'), array_to_string(r, E'\n');
end $$;
