-- Run after 20261215062702 in a local transaction. This block rolls back its
-- synthetic users, teams, lists and grants on success as well as failure.
do $$
declare
  creator uuid := gen_random_uuid();
  adm uuid := gen_random_uuid();
  grantee uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  platform uuid := gen_random_uuid();
  tid uuid := gen_random_uuid();
  other_team uuid := gen_random_uuid();
  lid uuid := gen_random_uuid();
  sibling uuid := gen_random_uuid();
  foreign_list uuid := gen_random_uuid();
  personal uuid := gen_random_uuid();
  rid uuid := gen_random_uuid();
  other_record uuid := gen_random_uuid();
  permission_id uuid := gen_random_uuid();
  actor uuid;
  scenario text;
begin
  if has_function_privilege('authenticated', 'public.guard_mailing_list_authority()', 'execute')
    or has_table_privilege('authenticated', 'public.mailing_lists', 'truncate')
    or has_table_privilege('authenticated', 'public.mailing_list_records', 'trigger') then
    raise exception 'Direct client privileges can circumvent list restrictions';
  end if;
  insert into auth.users(id) values (creator), (adm), (grantee), (outsider), (platform);
  insert into public.teams(id, name, plan, owner_id) values
    (tid, 'First', 'team', adm), (other_team, 'Second', 'team', outsider);
  insert into public.team_members(team_id, user_id, role) values
    (tid, adm, 'admin'), (tid, creator, 'member'), (tid, grantee, 'member'), (other_team, outsider, 'owner');
  -- Stale profiles must not widen access, even with a platform role.
  insert into public.user_profiles(user_id, team_id, role) values
    (grantee, tid, 'user'), (outsider, tid, 'user'), (platform, null, 'super_admin')
    on conflict (user_id) do update set team_id = excluded.team_id, role = excluded.role;
  insert into public.mailing_lists(id, name, team_id, created_by) values
    (lid, 'Shared', tid, creator), (sibling, 'Other', tid, creator),
    (foreign_list, 'Foreign', other_team, outsider), (personal, 'Personal', null, grantee);
  insert into public.mailing_list_records(id, mailing_list_id, status) values
    (rid, lid, 'active'), (other_record, foreign_list, 'active');

  perform set_config('request.jwt.claims', '{}', true);
  set local role anon;
  begin
    if exists (select 1 from public.mailing_lists where id = lid) then raise exception 'Anonymous list access'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    if exists (select 1 from public.mailing_list_records where id = rid) then raise exception 'Anonymous record access'; end if;
  exception when insufficient_privilege then null;
  end;
  reset role;

  foreach actor in array array[grantee, outsider, platform] loop
    perform set_config('request.jwt.claims', json_build_object('sub', actor)::text, true);
    set local role authenticated;
    if exists (select 1 from public.mailing_lists where id = lid)
      or exists (select 1 from public.mailing_list_records where id = rid) then
      raise exception 'Ungranted list or record access';
    end if;
    update public.mailing_lists set name = 'Denied' where id = lid;
    if found then raise exception 'Ungranted list edit'; end if;
    update public.mailing_list_records set first_name = 'Denied' where id = rid;
    if found then raise exception 'Ungranted record edit'; end if;
    delete from public.mailing_lists where id = lid;
    if found then raise exception 'Ungranted list deletion'; end if;
    delete from public.mailing_list_records where id = rid;
    if found then raise exception 'Ungranted record deletion'; end if;
    reset role;
  end loop;

  insert into public.resource_permissions(id, user_id, granted_by, resource_type, resource_id, permission_level, team_id)
    values (permission_id, grantee, adm, 'mailing_list', lid::text, 'view_only', tid);
  perform set_config('request.jwt.claims', json_build_object('sub', grantee)::text, true);
  set local role authenticated;
  if not exists (select 1 from public.mailing_lists where id = lid)
    or not exists (select 1 from public.mailing_list_records where id = rid)
    or exists (select 1 from public.mailing_lists where id = sibling) then
    raise exception 'The view grant did not match exactly one list and its records';
  end if;
  update public.mailing_lists set name = 'Denied' where id = lid;
  if found then raise exception 'Viewer could edit a list'; end if;
  update public.mailing_list_records set status = 'doNotContact' where id = rid;
  if found then raise exception 'Viewer could change a recipient'; end if;
  begin
    insert into public.mailing_lists(name, team_id, created_by) values ('Invalid', other_team, grantee);
    raise exception 'User created a list in another team';
  exception when insufficient_privilege then null;
  end;
  reset role;

  update public.resource_permissions set permission_level = 'edit' where id = permission_id;
  foreach actor in array array[grantee, adm] loop
    perform set_config('request.jwt.claims', json_build_object('sub', actor)::text, true);
    set local role authenticated;
    update public.mailing_lists set name = 'Edited' where id = lid;
    if not found then raise exception 'Editor cannot update list'; end if;
    update public.mailing_list_records set first_name = 'Edited' where id = rid;
    if not found then raise exception 'Editor cannot update record'; end if;
    if exists (select 1 from public.mailing_lists where id = foreign_list)
      or exists (select 1 from public.mailing_list_records where id = other_record) then
      raise exception 'Editor can view another team';
    end if;
    begin
      update public.mailing_lists set created_by = actor where id = lid;
      raise exception 'Editor took ownership';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.mailing_lists set team_id = other_team where id = lid;
      raise exception 'Editor changed team';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.mailing_list_records set mailing_list_id = personal where id = rid;
      raise exception 'Editor moved a record';
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.mailing_list_records(mailing_list_id, status) values (lid, 'active');
      raise exception 'Editor added an unapproved record';
    exception when insufficient_privilege then null;
    end;
    delete from public.mailing_list_records where id = rid;
    if found then raise exception 'Editor deleted a record'; end if;
    delete from public.mailing_lists where id = lid;
    if found then raise exception 'Editor deleted a list'; end if;
    reset role;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', grantee)::text, true);
  update public.resource_permissions set resource_id = '*' where id = permission_id;
  set local role authenticated;
  if not exists (select 1 from public.mailing_lists where id = sibling)
    or not exists (select 1 from public.mailing_list_records where id = rid)
    or exists (select 1 from public.mailing_list_records where id = other_record) then
    raise exception 'Wildcard grant escaped its team or omitted team records';
  end if;
  reset role;
  foreach scenario in array array['wrong team', 'expired', 'revoked', 'removed member'] loop
    update public.resource_permissions set
      team_id = case when scenario = 'wrong team' then other_team else tid end,
      expires_at = case when scenario = 'expired' then now() end,
      revoked_at = case when scenario = 'revoked' then now() end
    where id = permission_id;
    if scenario = 'removed member' then
      delete from public.team_members where user_id = grantee and team_id = tid;
    end if;
    set local role authenticated;
    if exists (select 1 from public.mailing_lists where id in (lid, sibling, foreign_list))
      or exists (select 1 from public.mailing_list_records where id in (rid, other_record)) then
      raise exception 'Grant still permits access after %', scenario;
    end if;
    update public.mailing_list_records set first_name = 'Denied' where id = rid;
    if found then raise exception 'Grant permits changes after %', scenario; end if;
    reset role;
  end loop;

  set local role authenticated;
  insert into public.mailing_list_records(mailing_list_id, status) values (personal, 'active');
  delete from public.mailing_list_records where mailing_list_id = personal;
  if not found then raise exception 'Owner could not delete an active record'; end if;
  delete from public.mailing_lists where id = personal;
  if not found then raise exception 'Owner could not delete personal list'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', creator)::text, true);
  set local role authenticated;
  insert into public.mailing_lists(name, team_id, created_by) values ('Owner list', tid, creator);
  delete from public.mailing_lists where id = lid;
  if not found then raise exception 'Owner could not delete team list'; end if;
  reset role;
  raise exception using errcode = 'Z0001', message = 'Rollback fixtures';
exception when sqlstate 'Z0001' then
  raise notice 'PASS: list and record permissions follow ownership, active roles and current grants';
end $$;
