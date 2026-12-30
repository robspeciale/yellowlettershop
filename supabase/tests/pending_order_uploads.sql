-- Disposable or rollback-only. No standing rows, accounts or service calls.
do $$
declare
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  child uuid := gen_random_uuid();
  before_change text;
  after_change text;
  changed int;
begin
  if (select count(*) from pg_trigger t join pg_proc p on t.tgfoid=p.oid
      where t.tgrelid='public.mailing_list_records'::regclass
        and p.oid='public.update_mailing_list_record_count()'::regprocedure
        and t.tgenabled='O' and not p.prosecdef) <> 1 then
    raise exception 'Expected one invoker counter';
  end if;

  begin
    insert into public.mailing_lists (name, is_active, source_type, metadata)
    values ('Contradictory restore', true, 'upload', '{"orderUploadStage":"pending"}');
    raise exception 'An active stage should never be stored';
  exception when check_violation then
    if sqlerrm not like '%pending_order_upload_is_inactive%' then raise; end if;
  end;

  insert into public.mailing_lists (id, name, is_active, source_type, metadata)
  values (first_id, 'Fictional pending upload', false, 'upload',
    '{"orderUploadStage":"pending","extra":"preserve"}'),
    (second_id, 'Fictional published list', true, 'upload', '{"extra":"existing"}');

  insert into public.mailing_list_records (id, mailing_list_id, data_source, zip_code)
  values (child, first_id, 'order_upload', '01234');
  select metadata->>'orderUploadStage' into strict before_change
    from public.mailing_lists where id=first_id and record_count=1;
  if before_change is null or before_change::uuid is null then
    raise exception 'Missing upload revision';
  end if;

  update public.mailing_list_records set address_line2='Unit 2' where id=child;
  select metadata->>'orderUploadStage' into strict after_change
    from public.mailing_lists where id=first_id and record_count=1 and metadata->>'extra'='preserve';
  if after_change is null or after_change=before_change then
    raise exception 'Address change did not invalidate the stage';
  end if;
  update public.mailing_lists set is_active=true where id=first_id
    and is_active=false and record_count=1 and metadata->>'orderUploadStage'=before_change;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'A stale version became selectable'; end if;

  before_change := after_change;
  delete from public.mailing_list_records where id=child;
  insert into public.mailing_list_records (mailing_list_id, data_source, zip_code)
  values (first_id, 'order_upload', '01235');
  select metadata->>'orderUploadStage' into strict after_change from public.mailing_lists
    where id=first_id and record_count=1 and is_active=false;
  if after_change is null or after_change=before_change then
    raise exception 'An equal-count replacement kept its prior version';
  end if;

  insert into public.mailing_list_records (mailing_list_id, first_name)
  values (second_id, 'Example');
  update public.mailing_list_records set first_name='Edited', is_valid=false where mailing_list_id=second_id;
  if not exists (select from public.mailing_lists where id=second_id and is_active
      and metadata='{"extra":"existing"}'::jsonb and record_count=1) then
    raise exception 'A normal list changed its metadata or count';
  end if;
  delete from public.mailing_list_records where mailing_list_id=second_id;
  if not exists (select from public.mailing_lists where id=second_id and record_count=0) then
    raise exception 'Expected one decrement';
  end if;
  raise exception using errcode='YLU01', message='discard fictional upload records';
exception when sqlstate 'YLU01' then null;
end;
$$;
