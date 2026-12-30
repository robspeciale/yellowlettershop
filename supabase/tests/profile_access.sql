-- Exercise the real policies with fictional profiles. Undo fixtures even when run on their own.
do $test$
declare
  customer uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  team_admin uuid := gen_random_uuid();
  staff uuid := gen_random_uuid();
  fresh uuid := gen_random_uuid();
  team uuid := gen_random_uuid();
  actor uuid;
  staff_role text;
  col text;
begin
  if has_table_privilege('anon','public.user_profiles','SELECT,INSERT,UPDATE,DELETE')
    or has_any_column_privilege('anon','public.user_profiles','SELECT,INSERT,UPDATE')
    or has_table_privilege('authenticated','public.user_profiles','INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
    or has_schema_privilege('anon','yls_profile_access','usage')
    or has_schema_privilege('authenticated','yls_profile_access','create')
    or has_function_privilege('anon','yls_profile_access.can_read_profiles()','execute') then
    raise exception 'Unexpected profile or helper privileges';
  end if;
  foreach col in array array['id','role','account_status','team_id','stripe_customer_id'] loop
    if has_column_privilege('authenticated','public.user_profiles',col,'INSERT,UPDATE') then
      raise exception 'Protected profile column writable: %', col;
    end if;
  end loop;
  if has_column_privilege('authenticated','public.user_profiles','user_id','UPDATE') then
    raise exception 'Profile reassignment available';
  end if;
  insert into auth.users(id) values (customer),(other_user),(team_admin),(staff),(fresh);
  insert into public.teams(id,name,plan,owner_id) values(team,'Synthetic team','team',customer);
  insert into public.team_members(team_id,user_id,role)
    values(team,customer,'owner'),(team,team_admin,'admin'),(team,other_user,'member');
  update public.user_profiles set team_id=team where user_id in (customer,team_admin,other_user);
  delete from public.user_profiles where user_id=fresh;
  -- A user without a profile has no staff authority. Creation must use safe defaults.
  perform set_config('request.jwt.claims',json_build_object('sub',fresh,'role','authenticated',
    'user_metadata',json_build_object('role','super_admin'))::text,true);
  set local role authenticated;
  if exists (select 1 from public.user_profiles) then raise exception 'Missing profile had access'; end if;
  begin
    insert into public.user_profiles(user_id,role) values(fresh,'super_admin');
    raise exception 'User chose privileged role on insert';
  exception when insufficient_privilege then null;
  end;
  insert into public.user_profiles(user_id,first_name) values(fresh,'Synthetic');
  if not exists (select 1 from public.user_profiles where user_id=fresh and role='user') then
    raise exception 'Missing ordinary profile after insert';
  end if;

  foreach actor in array array[customer,team_admin,other_user,fresh] loop
    perform set_config('request.jwt.claims',json_build_object('sub',actor,'role','authenticated',
      'user_metadata',json_build_object('role','admin'),'app_metadata',json_build_object('role','super_admin'))::text,true);
    if (select count(*) from public.user_profiles) <> 1
      or not exists (select from public.user_profiles where user_id=actor) then
      raise exception 'Team membership or stale claims changed profile visibility';
    end if;
    update public.user_profiles set first_name='Edited', company_name='Fictional',
      email_notifications=false, settings='{"role":"admin"}' where user_id=actor;
    if not found then raise exception 'Owner lost ordinary edit'; end if;
    update public.user_profiles set first_name='Wrong owner' where user_id=staff;
    if found then raise exception 'Cross-account update'; end if;
    begin
      update public.user_profiles set role='admin' where user_id=actor;
      raise exception 'Self-assigned staff access';
    exception when insufficient_privilege then null;
    end;
    begin
      delete from public.user_profiles where user_id=actor;
      raise exception 'Owner could remove protected record';
    exception when insufficient_privilege then null;
    end;
  end loop;
  reset role;
  -- Keep the identity and claims unchanged while server-side authority changes.
  perform set_config('request.jwt.claims',json_build_object('sub',staff,'role','authenticated',
    'user_metadata',json_build_object('role','admin'))::text,true);
  foreach staff_role in array array['admin','super_admin'] loop
    set local role service_role;
    update public.user_profiles set role=staff_role,account_status='active' where user_id=staff;
    set local role authenticated;
    if not exists (select from public.user_profiles where user_id=other_user and first_name='Edited') then
      raise exception 'Active platform staff could not read another profile';
    end if;
    update public.user_profiles set first_name='Denied' where user_id=other_user;
    if found then raise exception 'Staff read policy granted write access'; end if;
    set local role service_role;
    update public.user_profiles set account_status='suspended' where user_id=staff;
    set local role authenticated;
    if exists (select from public.user_profiles where user_id<>staff) then
      raise exception 'Suspended staff kept cross-profile access';
    end if;
    set local role service_role;
    update public.user_profiles set account_status='active',role='user' where user_id=staff;
    set local role authenticated;
    if (select count(*) from public.user_profiles) <> 1
      or not exists(select from public.user_profiles where user_id=staff) then
      raise exception 'Revocation failed in signed-in session';
    end if;
    reset role;
  end loop;
  raise exception using errcode='YLS01', message='discard fictional records';
exception when sqlstate 'YLS01' then null;
end $test$;
