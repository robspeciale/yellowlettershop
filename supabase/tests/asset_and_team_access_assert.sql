-- Assertions for *_tighten_asset_and_team_access.sql and *_asset_records_server_writes_only.sql.
-- Runs in one transaction and rolls back, so it leaves no data.
begin;

create temp table ids on commit drop as
  select gen_random_uuid() as alice, gen_random_uuid() as bob, gen_random_uuid() as team,
         gen_random_uuid() as bob_asset, gen_random_uuid() as list, gen_random_uuid() as other_team;
grant select on ids to anon, authenticated, service_role;

insert into auth.users(id, email)
  select alice, 'alice-tighten@example.com' from ids
  union all select bob, 'bob-tighten@example.com' from ids;
insert into public.teams(id, name, plan, max_seats, owner_id) select other_team, 'Other team', 'team', 5, alice from ids;
-- Bob owns the team, so he is also its admin.
insert into public.teams(id, name, plan, max_seats, owner_id) select team, 'Tighten team', 'team', 5, bob from ids;
insert into public.team_members(team_id, user_id, role, invited_by)
  select team, bob, 'owner', bob from ids union all select team, alice, 'member', bob from ids;
insert into public.user_assets(id, user_id, uploaded_by, team_id, filename, original_filename, file_type, mime_type, file_size, file_path, file_url, is_public)
  select bob_asset, bob, bob, team, 'b.png', 'b.png', 'image', 'image/png', 1, bob || '/b.png', 'x', false from ids;
insert into public.mailing_lists(id, name, created_by) select list, 'Tighten list', alice from ids;

-- Runs a statement as the current role. Fails unless it is refused for the expected reason.
create function pg_temp.refused(label text, stmt text, expected text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    if sqlerrm not like expected then
      raise exception 'FAIL: % refused for the wrong reason: %', label, sqlerrm;
    end if;
    raise notice 'PASS: % refused', label;
    return;
  end;
  raise exception 'FAIL: % was allowed', label;
end $$;

create function pg_temp.same(label text, actual bigint, expected bigint) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception 'FAIL: % (expected %, got %)', label, expected, actual;
  end if;
  raise notice 'PASS: %', label;
end $$;

-- Returns the number of rows a statement changed.
create function pg_temp.changed(stmt text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute stmt;
  get diagnostics n = row_count;
  return n;
end $$;

create function pg_temp.new_asset(owner uuid, path text, asset_team uuid default null) returns text language sql as $$
  select format('insert into public.user_assets(user_id, uploaded_by, team_id, filename, original_filename, file_type, mime_type, file_size, file_path, file_url)
    values (%L, %L, %L, ''n.png'', ''n.png'', ''image'', ''image/png'', 1, %L, ''x'')', owner, owner, asset_team, path);
$$;

-- No session -------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.refused('anon adds an audit row', $q$insert into public.mailing_list_audit_log(action_type) values ('fake')$q$, 'permission denied%');
select pg_temp.refused('anon raises a rate limit', $q$select public.increment_rate_limit('k', 60)$q$, 'permission denied%');
select pg_temp.refused('anon clears rate limits', 'select public.cleanup_rate_limit_counters()', 'permission denied%');
select pg_temp.refused('anon adds an asset', pg_temp.new_asset(bob, bob || '/anon.png'), 'permission denied%') from ids;
select pg_temp.refused('anon changes a team', $q$update public.teams set name = 'x'$q$, 'permission denied%');
reset role;

-- Bob: team owner and admin ----------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true) from ids;
set local role authenticated;
select pg_temp.refused('bob gives his asset record to alice',
  format('update public.user_assets set user_id = %L where id = %L', alice, bob_asset), 'permission denied%') from ids;
select pg_temp.refused('bob points his asset record at a file of alice',
  format('update public.user_assets set file_path = %L where id = %L', alice || '/private.png', bob_asset), 'permission denied%') from ids;
select pg_temp.refused('bob changes the uploader',
  format('update public.user_assets set uploaded_by = %L where id = %L', alice, bob_asset), 'permission denied%') from ids;
select pg_temp.refused('bob changes the team of an asset',
  format('update public.user_assets set team_id = null where id = %L', bob_asset), 'permission denied%') from ids;
select pg_temp.refused('bob changes the file link',
  format('update public.user_assets set file_url = ''y'' where id = %L', bob_asset), 'permission denied%') from ids;
select pg_temp.refused('bob makes an asset public directly',
  format('update public.user_assets set is_public = true where id = %L', bob_asset), 'permission denied%') from ids;
select pg_temp.refused('bob inserts a record directly', pg_temp.new_asset(bob, bob || '/c.png'), 'permission denied%') from ids;
select pg_temp.same('bob still reads his record', (select count(*) from public.user_assets a, ids where a.id = ids.bob_asset), 1);
reset role;

-- The insert policy must hold even if the grant comes back.
grant insert on public.user_assets to authenticated;
set local role authenticated;
select pg_temp.refused('bob registers a file of alice', pg_temp.new_asset(bob, alice || '/private.png'), '%row-level security%') from ids;
select pg_temp.refused('bob registers a nested file of alice', pg_temp.new_asset(bob, 'assets/' || alice || '/p.png'), '%row-level security%') from ids;
select pg_temp.refused('bob creates a record owned by alice', pg_temp.new_asset(alice, alice || '/p.png'), '%row-level security%') from ids;
select pg_temp.refused('bob registers a path that climbs out: ' || p, pg_temp.new_asset(bob, bob || p), '%row-level security%')
  from ids, unnest(array['/../' || alice || '/p.png', '/%2e%2e/' || alice || '/p.png', '/..\' || alice || '\p.png', E'/.\t./' || alice || '/p.png']) as p;
select pg_temp.refused('bob attaches a record to another team', pg_temp.new_asset(bob, bob || '/t.png', other_team), '%row-level security%') from ids;
select pg_temp.same('bob attaches a record to his team', pg_temp.changed(pg_temp.new_asset(bob, bob || '/t.png', team)), 1) from ids;
select pg_temp.same('bob registers a file in his folder', pg_temp.changed(pg_temp.new_asset(bob, bob || '/c.png')), 1) from ids;
select pg_temp.same('bob registers a file in his nested folder', pg_temp.changed(pg_temp.new_asset(bob, 'assets/' || bob || '/d.png')), 1) from ids;
select pg_temp.same('bob deletes his record', pg_temp.changed(format('delete from public.user_assets where file_path = %L', bob || '/c.png')), 1) from ids;
reset role;
revoke insert on public.user_assets from authenticated;
set local role authenticated;

select pg_temp.refused('bob raises his seat limit', format('update public.teams set max_seats = 999 where id = %L', team), 'permission denied%') from ids;
select pg_temp.refused('bob changes his plan', format('update public.teams set plan = ''enterprise'' where id = %L', team), 'permission denied%') from ids;
select pg_temp.refused('bob changes the owner directly', format('update public.teams set owner_id = %L where id = %L', alice, team), 'permission denied%') from ids;
select pg_temp.refused('bob inserts a team', format('insert into public.teams(name, plan, max_seats, owner_id) values (''x'', ''team'', 999, %L)', bob), 'permission denied%') from ids;
select pg_temp.refused('bob deletes the team directly', format('delete from public.teams where id = %L', team), 'permission denied%') from ids;
select pg_temp.same('bob renames his team', pg_temp.changed(format('update public.teams set name = ''Renamed'' where id = %L', team)), 1) from ids;
select pg_temp.refused('bob raises a rate limit', $q$select public.increment_rate_limit('k', 60)$q$, 'permission denied%');
select pg_temp.refused('bob clears rate limits', 'select public.cleanup_rate_limit_counters()', 'permission denied%');
reset role;

-- Alice: team member, owns a mailing list ---------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true) from ids;
set local role authenticated;
select pg_temp.same('alice cannot rename the team', pg_temp.changed(format('update public.teams set name = ''Hijack'' where id = %L', team)), 0) from ids;
select pg_temp.refused('alice adds an audit row', $q$insert into public.mailing_list_audit_log(action_type) values ('fake')$q$, 'permission denied%');
insert into public.mailing_list_records(mailing_list_id, first_name) select list, 'Ann' from ids;
update public.mailing_list_records set first_name = 'Anne' where mailing_list_id = (select list from ids);
delete from public.mailing_list_records where mailing_list_id = (select list from ids);
select pg_temp.same('the trigger still logs create, update and delete as alice',
  (select count(distinct action_type) from public.mailing_list_audit_log a, ids where a.mailing_list_id = ids.list and a.user_id = ids.alice), 3);
select pg_temp.refused('alice erases the audit log', 'delete from public.mailing_list_audit_log', 'permission denied%');
reset role;

-- A user with no team still creates one through the function ---------------------
insert into auth.users(id, email) values ('00000000-0000-4000-8000-00000000c0de', 'carol-tighten@example.com');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000c0de","role":"authenticated"}', true);
set local role authenticated;
select public.create_team_and_owner('Carol team');
select pg_temp.same('carol creates a team with the normal seat limit',
  (select max_seats from public.teams where name = 'Carol team'), 25);
select public.delete_team(id) from public.teams where name = 'Carol team';
select pg_temp.same('carol deletes her team', (select count(*) from public.teams where name = 'Carol team'), 0);
reset role;

-- Server -----------------------------------------------------------------------
set local role service_role;
select pg_temp.same('the server counts a request', public.increment_rate_limit('tighten-test', 60), 1);
select pg_temp.same('the server counts a second request', public.increment_rate_limit('tighten-test', 60), 2);
select public.cleanup_rate_limit_counters();
select pg_temp.same('the server moves an asset file', pg_temp.changed(format(
  'update public.user_assets set file_path = %L where id = %L', bob || '/moved.png', bob_asset)), 1) from ids;
reset role;

rollback;
