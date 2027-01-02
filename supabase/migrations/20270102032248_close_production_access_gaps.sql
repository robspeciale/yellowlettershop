-- Close client access gaps found in the 2027-01-01 read-only production check.
--
-- 1. orders: signed-in customers could insert, update and delete their own rows
--    through the Data API, including total_cost, payment_status and amount_captured.
-- 2. delete_team / transfer_ownership: `owner_id <> caller` is NULL when there is no
--    session, so the guard did not raise and a caller with no account passed it.
-- 3. lookup_user_by_email: anyone could test whether an email has an account.
-- 4. assets bucket: anyone could list every file, and any signed-in user could
--    upload into another user's folder.
--
-- The assets bucket stays public on purpose. Profile pictures are saved as
-- getPublicUrl() links, so a private bucket would break them. Anyone who already has
-- a file's full URL can still open it. A private bucket needs an app change first.
--
-- Recovery: fix forward. Do not restore client writes on orders. If a server path
-- fails with "permission denied for table orders", move it to the service-role client.
--
-- No BEGIN/COMMIT here: scripts/apply-prod-migrations.mjs wraps the file in one.

set local lock_timeout = '5s';

-- 1. orders -------------------------------------------------------------------
-- Every live order write uses the service role, which keeps its own grants.

revoke all on table public.orders from public, anon, authenticated;
grant select on table public.orders to authenticated;

alter table public.orders enable row level security;
drop policy if exists "Users can manage own orders" on public.orders;
drop policy if exists "Users can manage their own orders" on public.orders;
drop policy if exists orders_owner_select on public.orders;
create policy orders_owner_select
  on public.orders for select
  to authenticated
  using (created_by = (select auth.uid()));

-- 2. team ownership functions -------------------------------------------------
-- Same bodies as 20260616000300_membership_rpcs.sql except for the guards.

create or replace function public.transfer_ownership(p_team_id uuid, p_new_owner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'unauthenticated'; end if;
  if (select owner_id from public.teams where id=p_team_id) is distinct from caller
    then raise exception 'only the owner can transfer'; end if;
  if not exists (select 1 from public.team_members where team_id=p_team_id and user_id=p_new_owner and status='active')
    then raise exception 'new owner must be an active team member'; end if;
  update public.team_members set role='admin', updated_at=now() where team_id=p_team_id and user_id=caller;
  update public.team_members set role='owner', updated_at=now() where team_id=p_team_id and user_id=p_new_owner;
  update public.teams set owner_id=p_new_owner, updated_at=now() where id=p_team_id;
  insert into public.team_activity_log(team_id, actor_id, action_type, target_user_id)
    values (p_team_id, caller, 'ownership_transferred', p_new_owner);
end; $$;

create or replace function public.delete_team(p_team_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare caller uuid := auth.uid();
begin
  if caller is null then raise exception 'unauthenticated'; end if;
  if (select owner_id from public.teams where id=p_team_id) is distinct from caller
    then raise exception 'only the owner can delete'; end if;
  update public.resource_permissions set revoked_at=now(), revoked_by=caller where team_id=p_team_id and revoked_at is null;
  update public.team_invitations set status='revoked' where team_id=p_team_id and status='pending';
  update public.user_profiles set team_id=null where team_id=p_team_id;
  delete from public.team_members where team_id=p_team_id;     -- resources keep created_by; not deleted
  delete from public.teams where id=p_team_id;
end; $$;

revoke execute on function public.transfer_ownership(uuid, uuid), public.delete_team(uuid) from public, anon;
grant execute on function public.transfer_ownership(uuid, uuid), public.delete_team(uuid) to authenticated;

-- 3. email lookup -------------------------------------------------------------
-- Only invite_member() needs it, and that runs as the function owner.

revoke execute on function public.lookup_user_by_email(text) from public, anon, authenticated;

-- 4. assets bucket ------------------------------------------------------------
-- Two folder layouts are in use: '<user id>/...' (avatars, /api/assets) and
-- 'assets/<user id>/...' (AssetService).

create index if not exists idx_user_assets_file_path on public.user_assets (file_path);

-- Read and sign: your own folder, or a file whose user_assets row you may read.
-- The subquery runs as the caller, so user_assets RLS (public, team, grant) applies.
-- The row's owner must match the folder, so registering someone else's path as your
-- own asset does not unlock their file.
drop policy if exists "assets public read" on storage.objects;
drop policy if exists "assets scoped read" on storage.objects;
create policy "assets scoped read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'assets'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or (split_part(name, '/', 1) = 'assets' and split_part(name, '/', 2) = (select auth.uid())::text)
      or exists (
        select 1 from public.user_assets a
        where a.file_path = objects.name
          and (
            split_part(objects.name, '/', 1) = a.user_id::text
            or (split_part(objects.name, '/', 1) = 'assets' and split_part(objects.name, '/', 2) = a.user_id::text)
          )
      )
    )
  );

drop policy if exists "assets authenticated insert" on storage.objects;
create policy "assets authenticated insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'assets'
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or (split_part(name, '/', 1) = 'assets' and split_part(name, '/', 2) = (select auth.uid())::text)
    )
  );

-- Owners could also move their own file into another user's folder.
drop policy if exists "assets owner update" on storage.objects;
create policy "assets owner update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'assets' and owner = (select auth.uid()))
  with check (
    bucket_id = 'assets'
    and owner = (select auth.uid())
    and (
      split_part(name, '/', 1) = (select auth.uid())::text
      or (split_part(name, '/', 1) = 'assets' and split_part(name, '/', 2) = (select auth.uid())::text)
    )
  );

-- Postconditions --------------------------------------------------------------
-- Production has drifted from the migration files before. Roll back if a gap survives.

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_table_privilege(r, 'public.orders', 'INSERT,UPDATE,DELETE,TRUNCATE')
       or has_any_column_privilege(r, 'public.orders', 'INSERT,UPDATE') then
      raise exception '% can still write to public.orders', r;
    end if;
    if has_function_privilege(r, 'public.lookup_user_by_email(text)', 'EXECUTE') then
      raise exception '% can still execute lookup_user_by_email', r;
    end if;
  end loop;

  if has_table_privilege('anon', 'public.orders', 'SELECT') then
    raise exception 'anon can still read public.orders';
  end if;
  if has_function_privilege('anon', 'public.delete_team(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.transfer_ownership(uuid,uuid)', 'EXECUTE') then
    raise exception 'anon can still execute a team ownership function';
  end if;
  if not (has_table_privilege('service_role', 'public.orders', 'SELECT')
     and has_table_privilege('service_role', 'public.orders', 'INSERT')
     and has_table_privilege('service_role', 'public.orders', 'UPDATE')) then
    raise exception 'service_role is missing access to public.orders';
  end if;
  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'orders' and policyname <> 'orders_owner_select'
  ) then
    raise exception 'Unexpected policy on public.orders; review before applying';
  end if;
  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'storage' and tablename = 'objects' and permissive = 'PERMISSIVE'
      and roles && array['public', 'anon']::name[]
      and (coalesce(qual, '') like '%''assets''%' or coalesce(with_check, '') like '%''assets''%')
  ) then
    raise exception 'A policy still opens the assets bucket to callers with no session';
  end if;
end $$;
