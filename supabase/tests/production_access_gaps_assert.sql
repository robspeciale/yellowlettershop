-- Assertions for 20270102032248_close_production_access_gaps.sql.
-- Runs in one transaction and rolls back, so it leaves no data.
begin;

create temp table ids on commit drop as
  select gen_random_uuid() as alice, gen_random_uuid() as bob,
         gen_random_uuid() as team, gen_random_uuid() as alice_order;
grant select on ids to anon, authenticated, service_role;

insert into auth.users(id, email)
  select alice, 'alice-gap@example.com' from ids
  union all select bob, 'bob-gap@example.com' from ids;
insert into public.teams(id, name, plan, max_seats, owner_id) select team, 'Gap team', 'team', 5, alice from ids;
insert into public.team_members(team_id, user_id, role, invited_by)
  select team, alice, 'owner', alice from ids union all select team, bob, 'member', alice from ids;
insert into public.orders(id, created_by, status, total_cost) select alice_order, alice, 'submitted', 100 from ids;
insert into storage.objects(bucket_id, name)
  select 'assets', alice || '/private.png' from ids
  union all select 'assets', alice || '/shared.png' from ids
  union all select 'assets', 'assets/' || alice || '/nested.png' from ids;
insert into public.user_assets(user_id, uploaded_by, filename, original_filename, file_type, mime_type, file_size, file_path, file_url, is_public)
  select alice, alice, 'shared.png', 'shared.png', 'image', 'image/png', 1, alice || '/shared.png', 'x', true from ids;
-- Clients can no longer create this record. It checks that the storage policy holds by itself.
insert into public.user_assets(user_id, uploaded_by, filename, original_filename, file_type, mime_type, file_size, file_path, file_url, is_public)
  select bob, bob, 'x', 'x', 'image', 'image/png', 1, alice || '/private.png', 'x', false from ids;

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

-- No session -------------------------------------------------------------------
select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.refused('anon reads orders', 'select 1 from public.orders', 'permission denied%');
select pg_temp.refused('anon deletes a team', format('select public.delete_team(%L)', team), 'permission denied%') from ids;
select pg_temp.refused('anon transfers a team', format('select public.transfer_ownership(%L,%L)', team, bob), 'permission denied%') from ids;
select pg_temp.refused('anon looks up an email', $q$select public.lookup_user_by_email('alice-gap@example.com')$q$, 'permission denied%');
select pg_temp.same('anon lists no assets', (select count(*) from storage.objects where bucket_id = 'assets'), 0);
reset role;

-- The guards must hold even if the grant comes back: run as the function owner, no session.
select pg_temp.refused('delete_team without a session', format('select public.delete_team(%L)', team), 'unauthenticated') from ids;
select pg_temp.refused('transfer_ownership without a session', format('select public.transfer_ownership(%L,%L)', team, bob), 'unauthenticated') from ids;

-- Bob: signed in, team member, not the owner -----------------------------------
select set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true) from ids;
set local role authenticated;
select pg_temp.same('bob sees no orders', (select count(*) from public.orders), 0);
select pg_temp.refused('bob deletes the team', format('select public.delete_team(%L)', team), 'only the owner can delete') from ids;
select pg_temp.refused('bob deletes a missing team', format('select public.delete_team(%L)', gen_random_uuid()), 'only the owner can delete');
select pg_temp.refused('bob transfers the team', format('select public.transfer_ownership(%L,%L)', team, bob), 'only the owner can transfer') from ids;
select pg_temp.refused('bob looks up an email', $q$select public.lookup_user_by_email('alice-gap@example.com')$q$, 'permission denied%');
select pg_temp.same('bob sees only the public asset of alice',
  (select count(*) from storage.objects o, ids where o.name like '%' || ids.alice || '%'), 1);
insert into storage.objects(bucket_id, name, owner) select 'assets', bob || '/avatar_1.png', bob from ids;
insert into storage.objects(bucket_id, name, owner) select 'assets', 'assets/' || bob || '/a.png', bob from ids;
select pg_temp.same('bob uploads to both of his folders',
  (select count(*) from storage.objects o, ids where o.name like '%' || ids.bob || '%'), 2);
select pg_temp.refused('bob uploads into the folder of alice',
  format($q$insert into storage.objects(bucket_id, name, owner) values ('assets', %L, %L)$q$, alice || '/evil.png', bob),
  '%row-level security%') from ids;
select pg_temp.refused('bob moves a file into the folder of alice',
  format('update storage.objects set name = %L where name = %L', alice || '/evil.png', bob || '/avatar_1.png'),
  '%row-level security%') from ids;
select pg_temp.same('a path claimed by bob stays hidden',
  (select count(*) from storage.objects o, ids where o.name = ids.alice || '/private.png'), 0);
reset role;

-- Alice: keeps what the app needs ------------------------------------------------
select set_config('request.jwt.claims', json_build_object('sub', alice, 'role', 'authenticated')::text, true) from ids;
set local role authenticated;
select pg_temp.same('alice reads her order', (select count(*) from public.orders), 1);
select pg_temp.refused('alice edits her total', 'update public.orders set total_cost = 1', 'permission denied%');
select pg_temp.refused('alice marks her order paid', $q$update public.orders set payment_status = 'captured'$q$, 'permission denied%');
select pg_temp.refused('alice deletes her order', 'delete from public.orders', 'permission denied%');
select pg_temp.refused('alice inserts an order', format('insert into public.orders(created_by) values (%L)', alice), 'permission denied%') from ids;
select pg_temp.same('alice sees all of her files',
  (select count(*) from storage.objects o, ids where o.name like '%' || ids.alice || '%'), 3);
-- invite_member() calls lookup_user_by_email() internally and must still find Bob.
select pg_temp.refused('re-invite of an existing member',
  format($q$select public.invite_member(%L, 'bob-gap@example.com', 'member', 'tok')$q$, team),
  'user already belongs to a team') from ids;
select public.transfer_ownership(team, bob) from ids;
reset role;
select pg_temp.same('owner can transfer', (select count(*) from public.teams t, ids where t.id = ids.team and t.owner_id = ids.bob), 1);

select set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true) from ids;
set local role authenticated;
select public.delete_team(team) from ids;
reset role;
select pg_temp.same('owner can delete', (select count(*) from public.teams t, ids where t.id = ids.team), 0);

-- Server writes ------------------------------------------------------------------
set local role service_role;
update public.orders set payment_status = 'captured' where id = (select alice_order from ids);
reset role;
select pg_temp.same('service role updates orders',
  (select count(*) from public.orders o, ids where o.id = ids.alice_order and o.payment_status = 'captured'), 1);

rollback;
