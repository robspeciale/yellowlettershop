-- Tighten the remaining client write access found in the 2027-01-01 production check.
--
-- 1. user_assets: a team admin could change the owner, team or file path of a record.
--    A user could also create a record that points at another user's file, or attach a
--    record to a team they do not belong to.
-- 2. teams: owners could change any column directly, including max_seats and plan, and
--    any signed-in user could insert a team with any seat limit.
-- 3. mailing_list_audit_log: anyone could add rows. Only the trigger should.
-- 4. Rate-limit functions: anyone could raise or clear counters. Only the server should.
--
-- The app keeps working: /api/assets and checkRateLimit() use the service role, team
-- create/transfer/delete/seats go through SECURITY DEFINER functions, and
-- /api/teams/settings changes only teams.name.
--
-- Recovery: fix forward. If a client path fails with "permission denied", grant that one
-- column or function, or move the write to the service-role client.
--
-- No BEGIN/COMMIT here: scripts/apply-prod-migrations.mjs wraps the file in one.

set local lock_timeout = '5s';

-- 1. user_assets --------------------------------------------------------------
-- Column grants, because RLS cannot compare the old row with the new one.
-- A table-level REVOKE UPDATE also removes earlier column-level grants.

revoke insert, update, delete, truncate on table public.user_assets from public, anon;
revoke update, truncate on table public.user_assets from authenticated;
grant update (filename, file_type, is_public, metadata) on table public.user_assets to authenticated;

-- Same two folder layouts as the storage policies in 20270102032248. The path must also be
-- plain: a URL parser would resolve '<own id>/../<other id>/file' to the other folder.
-- '%', '\' and control characters can hide the same trick.
-- Databases built from the migration files also have an older insert policy from
-- 20260509000000. Production does not. Permissive policies add up, so drop both.
drop policy if exists "Users can insert own assets" on public.user_assets;
drop policy if exists "user_assets_insert" on public.user_assets;
create policy "user_assets_insert"
  on public.user_assets for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and uploaded_by = (select auth.uid())
    and (team_id is null or public.team_role(team_id) is not null)
    and file_path !~ '\.\.|[%\\[:cntrl:]]'
    and (
      split_part(file_path, '/', 1) = (select auth.uid())::text
      or (split_part(file_path, '/', 1) = 'assets' and split_part(file_path, '/', 2) = (select auth.uid())::text)
    )
  );

-- 2. teams --------------------------------------------------------------------
-- The "Team owners can manage teams" policy still limits the name change to the owner.

revoke insert, update, delete, truncate on table public.teams from public, anon, authenticated;
grant update (name) on table public.teams to authenticated;

-- 3. mailing_list_audit_log ---------------------------------------------------
-- The trigger ran as the signed-in user, so it needed the open insert policy. Run it as
-- its owner instead. auth.uid() still returns the user who made the change.

alter function public.create_audit_log_entry() security definer set search_path = public, pg_temp;
revoke execute on function public.create_audit_log_entry() from public, anon, authenticated;

drop policy if exists mlal_insert_trigger on public.mailing_list_audit_log;
revoke insert, update, delete, truncate on table public.mailing_list_audit_log from public, anon, authenticated;

-- 4. rate-limit functions -----------------------------------------------------

alter function public.increment_rate_limit(text, integer) set search_path = public, pg_temp;
alter function public.cleanup_rate_limit_counters() set search_path = public, pg_temp;
revoke execute on function public.increment_rate_limit(text, integer), public.cleanup_rate_limit_counters()
  from public, anon, authenticated;
grant execute on function public.increment_rate_limit(text, integer), public.cleanup_rate_limit_counters()
  to service_role;

-- Postconditions --------------------------------------------------------------
-- Production has drifted from the migration files before. Roll back if a gap survives.

do $$
declare r text; c text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    for c in
      select a.attrelid::regclass || '.' || a.attname
      from pg_catalog.pg_attribute a
      where a.attrelid in ('public.user_assets'::regclass, 'public.teams'::regclass)
        and a.attnum > 0 and not a.attisdropped
        and has_column_privilege(r, a.attrelid, a.attnum, 'UPDATE')
        and not (r = 'authenticated' and (
          (a.attrelid = 'public.teams'::regclass and a.attname = 'name')
          or (a.attrelid = 'public.user_assets'::regclass
              and a.attname in ('filename', 'file_type', 'is_public', 'metadata'))))
    loop
      raise exception '% can still update %', r, c;
    end loop;
    if has_table_privilege(r, 'public.teams', 'INSERT,DELETE,TRUNCATE')
       or has_any_column_privilege(r, 'public.teams', 'INSERT') then
      raise exception '% can still add or remove teams', r;
    end if;
    if has_table_privilege(r, 'public.mailing_list_audit_log', 'INSERT,UPDATE,DELETE,TRUNCATE')
       or has_any_column_privilege(r, 'public.mailing_list_audit_log', 'INSERT,UPDATE') then
      raise exception '% can still write to mailing_list_audit_log', r;
    end if;
    if has_function_privilege(r, 'public.increment_rate_limit(text,integer)', 'EXECUTE')
       or has_function_privilege(r, 'public.cleanup_rate_limit_counters()', 'EXECUTE') then
      raise exception '% can still execute a rate-limit function', r;
    end if;
  end loop;

  if not (has_function_privilege('service_role', 'public.increment_rate_limit(text,integer)', 'EXECUTE')
     and has_table_privilege('service_role', 'public.user_assets', 'INSERT')
     and has_table_privilege('service_role', 'public.user_assets', 'UPDATE')) then
    raise exception 'service_role is missing access that the app needs';
  end if;
  if not has_function_privilege('authenticated', 'public.team_role(uuid)', 'EXECUTE') then
    raise exception 'authenticated cannot execute team_role, so asset inserts would fail';
  end if;
  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'user_assets' and permissive = 'PERMISSIVE'
      and cmd in ('INSERT', 'ALL') and policyname <> 'user_assets_insert'
  ) then
    raise exception 'Unexpected insert policy on public.user_assets; review before applying';
  end if;
end $$;
