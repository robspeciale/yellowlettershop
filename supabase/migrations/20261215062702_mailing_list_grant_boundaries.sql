-- Remove permissive profile-based access. A stale team_id must never substitute
-- for a current team_members row. Use team_role here because is_team_admin also
-- includes platform-wide super admins. Other resource policies are unchanged.
alter table public.mailing_lists enable row level security;
alter table public.mailing_list_records enable row level security;
revoke truncate, trigger on public.mailing_lists, public.mailing_list_records
  from public, anon, authenticated;

drop policy if exists "Users can manage own mailing lists" on public.mailing_lists;
drop policy if exists "Users can manage records in own lists" on public.mailing_list_records;
drop policy if exists "Users can create mailing lists" on public.mailing_lists;
create policy mailing_lists_owner_insert on public.mailing_lists for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (team_id is null or public.team_role(team_id) is not null)
  );

drop policy if exists mailing_lists_grant_select on public.mailing_lists;
create policy mailing_lists_grant_select on public.mailing_lists for select to authenticated
  using (
    created_by = (select auth.uid())
    or public.team_role(team_id) in ('owner', 'admin')
    or (public.team_role(team_id) is not null
        and public.my_resource_permission('mailing_list', id::text, team_id) is not null)
  );

-- PostgreSQL applies USING to the updated row as well when WITH CHECK is omitted.
drop policy if exists mailing_lists_grant_update on public.mailing_lists;
create policy mailing_lists_grant_update on public.mailing_lists for update to authenticated
  using (
    created_by = (select auth.uid())
    or public.team_role(team_id) in ('owner', 'admin')
    or (public.team_role(team_id) is not null
        and public.my_resource_permission('mailing_list', id::text, team_id) = 'edit')
  );

-- Read records through parent RLS. The existing owner policies retain exclusive
-- authority to insert or delete records and delete lists. An edit grant permits
-- UPDATE, including on records, but never grants those additional operations.
create policy mailing_list_records_grant_select on public.mailing_list_records for select to authenticated
  using (exists (select 1 from public.mailing_lists l where l.id = mailing_list_id));

create policy mailing_list_records_grant_update on public.mailing_list_records for update to authenticated
  using (exists (
    select 1 from public.mailing_lists l
    where l.id = mailing_list_id
      and (l.created_by = (select auth.uid())
           or public.team_role(l.team_id) in ('owner', 'admin')
           or (public.team_role(l.team_id) is not null
               and public.my_resource_permission('mailing_list', l.id::text, l.team_id) = 'edit'))
  ));

-- A permitted UPDATE could otherwise make the editor the new owner, reassign
-- the list to a different team, or move rows into a separately controlled list.
-- Use invoker privileges so trusted maintenance retains its existing behavior.
create or replace function public.guard_mailing_list_authority()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception using errcode = '42501', message = 'List ownership, team and record links cannot be reassigned.';
  end if;
  return new;
end
$$;

revoke all on function public.guard_mailing_list_authority() from public, anon, authenticated, service_role;

create trigger guard_mailing_list_authority
before update on public.mailing_lists
for each row when (old.id is distinct from new.id
                   or old.created_by is distinct from new.created_by
                   or old.team_id is distinct from new.team_id)
execute function public.guard_mailing_list_authority();

create trigger guard_mailing_list_record_authority
before update on public.mailing_list_records
for each row when (old.id is distinct from new.id or old.mailing_list_id is distinct from new.mailing_list_id)
execute function public.guard_mailing_list_authority();
