-- An order upload is inactive until every child record matches the source.
-- A changed child must invalidate an earlier publication comparison, even
-- when the number of active records does not change.
-- Apply the file in one transaction owned by the caller.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'public.mailing_list_records'::regclass
      and p.oid = 'public.update_mailing_list_record_count()'::regprocedure
      and t.tgname = 'update_list_record_count' and t.tgenabled = 'O'
      and not p.prosecdef
  ) or (
    select count(*) from pg_catalog.pg_trigger
    where tgrelid = 'public.mailing_list_records'::regclass
      and tgfoid = 'public.update_mailing_list_record_count()'::regprocedure
      and tgenabled <> 'D'
  ) <> 1 then
    raise exception 'Check the single mailing list counter before this migration';
  end if;
end;
$$;

-- Keep the installed counter function, invoker and grants. Ordinary lists
-- have no stage marker. No completed list or address is backfilled.
create or replace function public.update_mailing_list_record_count()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  parent_id uuid;
  delta integer;
begin
  if tg_op = 'UPDATE' then
    update public.mailing_lists
       set metadata = pg_catalog.jsonb_set(metadata, '{orderUploadStage}', pg_catalog.to_jsonb(pg_catalog.gen_random_uuid())),
           updated_at = pg_catalog.now()
     where id in (old.mailing_list_id, new.mailing_list_id)
       and source_type = 'upload'
       and is_active = false and metadata ? 'orderUploadStage';
    return new;
  end if;

  if tg_op = 'INSERT' then
    parent_id := new.mailing_list_id;
    delta := 1;
  elsif tg_op = 'DELETE' then
    parent_id := old.mailing_list_id;
    delta := -1;
  else
    raise exception 'Unknown mailing list counter operation';
  end if;

  update public.mailing_lists
     set record_count = record_count + delta,
         updated_at = pg_catalog.now(),
         metadata = case
           when is_active = false and source_type = 'upload' and metadata ? 'orderUploadStage'
           then pg_catalog.jsonb_set(metadata, '{orderUploadStage}', pg_catalog.to_jsonb(pg_catalog.gen_random_uuid()))
           else metadata
         end
   where id = parent_id;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

-- One trigger only. Edit checks now include address and metadata changes.
create or replace trigger update_list_record_count
after insert or delete or update on public.mailing_list_records
for each row execute function public.update_mailing_list_record_count();

-- A restored partial list cannot be made selectable with its marker intact.
-- Do not rewrite prior rows or change any policies or grants.
alter table public.mailing_lists add constraint pending_order_upload_is_inactive
  check (is_active is not true or not (metadata ? 'orderUploadStage')) not valid;

-- A membership may have changed while the client compared pages. Lock the
-- current membership for this short transition. No credentials or RPC. The
-- trigger can only refuse the caller's own update under the caller's rights.
create function public.confirm_order_upload_scope()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  active_team uuid;
begin
  if old.created_by is null or old.created_by is distinct from new.created_by
     or old.team_id is distinct from new.team_id or old.name is distinct from new.name
     or old.source_type is distinct from 'upload' or new.source_type is distinct from 'upload'
     or old.record_count is distinct from new.record_count or coalesce(new.record_count, 0) < 1
     or (old.metadata->>'orderUploadStage') is null or old.metadata->>'orderUploadStage' = 'pending'
     or new.metadata is distinct from nullif(old.metadata - 'orderUploadStage', '{}'::jsonb) then
    return null;
  end if;
  select team_id into active_team from public.team_members
   where user_id = old.created_by and status = 'active' for share;
  if active_team is distinct from new.team_id then return null; end if;
  return new;
end;
$function$;

create trigger confirm_order_upload_scope
before update of is_active on public.mailing_lists
for each row when (old.is_active is false and new.is_active is true and old.metadata ? 'orderUploadStage')
execute function public.confirm_order_upload_scope();
