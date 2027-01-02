-- Asset records: only the server creates and edits them.
--
-- 20270102050938 still let signed-in users insert their own records with any file_url, and
-- let team admins and edit grantees change is_public on a teammate's record. /api/assets
-- already inserts and updates with the service role, so clients need neither.
--
-- Clients keep SELECT and DELETE, which the asset routes use with the user's session. The
-- insert and update policies stay in place. They have no effect without the grants, and
-- they still apply if a grant comes back.
--
-- Recovery: fix forward. If a client path fails with "permission denied for table
-- user_assets", move that write to the service-role client.
--
-- No BEGIN/COMMIT here: scripts/apply-prod-migrations.mjs wraps the file in one.

set local lock_timeout = '5s';

-- A table-level REVOKE also removes column-level grants.
revoke insert, update on table public.user_assets from public, anon, authenticated;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if has_any_column_privilege(r, 'public.user_assets', 'INSERT,UPDATE') then
      raise exception '% can still write to public.user_assets', r;
    end if;
  end loop;
  if not (has_table_privilege('authenticated', 'public.user_assets', 'SELECT')
     and has_table_privilege('authenticated', 'public.user_assets', 'DELETE')
     and has_table_privilege('service_role', 'public.user_assets', 'INSERT')
     and has_table_privilege('service_role', 'public.user_assets', 'UPDATE')) then
    raise exception 'A role is missing access to public.user_assets that the app needs';
  end if;
end $$;
