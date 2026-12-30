-- Run in a transaction and roll back the synthetic references.
do $$
declare
  owner uuid := gen_random_uuid();
  job uuid := gen_random_uuid();
  rejected boolean := false;
begin
  if not exists(select from pg_class where oid='public.validation_receipts'::regclass and relrowsecurity)
    or has_table_privilege('authenticated','public.validation_receipts','select,insert,update,delete')
    or has_table_privilege('anon','public.validation_receipts','select,insert,update,delete') then
    raise exception 'Validation receipts are private';
  end if;
  insert into public.validation_receipts(job_id,owner_id,fingerprint) values(job,owner,repeat('x',64));
  begin
    insert into public.validation_receipts(job_id,owner_id,fingerprint)
      values(gen_random_uuid(),owner,repeat('x',64));
  exception when unique_violation then rejected := true;
  end;
  if not rejected then raise exception 'Second unresolved job accepted'; end if;
  update public.validation_receipts set stage='confirmed', provider_job=gen_random_uuid() where job_id=job;
  update public.validation_receipts set stage='completed' where job_id=job;
  insert into public.validation_receipts(job_id,owner_id,fingerprint) values(gen_random_uuid(),owner,repeat('x',64));
end $$;
