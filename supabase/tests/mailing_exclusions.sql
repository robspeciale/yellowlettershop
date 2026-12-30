-- Run after 20261215062508 in the same local transaction. This block also
-- rolls back its own fixtures when invoked independently.
do $$
declare
  owner_id uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  original_list uuid := gen_random_uuid();
  imported_list uuid := gen_random_uuid();
  opted_out uuid := gen_random_uuid();
  returned uuid := gen_random_uuid();
  unknown_state uuid := gen_random_uuid();
  imported uuid := gen_random_uuid();
  attempts integer := 0;
begin
  if has_function_privilege('authenticated', 'public.protect_mailing_exclusion()', 'execute')
    or has_function_privilege('anon', 'public.protect_mailing_exclusion_owner()', 'execute') then
    raise exception 'Exclusion triggers are private';
  end if;
  insert into auth.users (id) values (owner_id), (outsider);
  insert into public.mailing_lists (id, name, created_by) values
    (original_list, 'Original', owner_id), (imported_list, 'Later import', owner_id);
  insert into public.mailing_list_records (id, mailing_list_id, address_line1, zip_code, status) values
    (opted_out, original_list, '1 TEST ST', '02108', 'active'),
    (unknown_state, original_list, '2 TEST ST', '02108', null),
    (imported, imported_list, '1 TEST ST', '02108', 'active');
  insert into public.mailing_list_records (id, mailing_list_id, status, additional_data)
    values (returned, original_list, 'returnedMail', '{"address":"3 TEST ST","address_line_2":"Unit 1","zip":"02108"}');

  perform set_config('request.jwt.claims', json_build_object('sub', owner_id)::text, true);
  set local role authenticated;
  update public.mailing_list_records set status = 'doNotContact' where id = opted_out;
  if not found then raise exception 'Owner could not record an exclusion'; end if;
  update public.mailing_list_records set first_name = 'Updated', additional_data = additional_data || '{"note":"ok"}'
    where id = returned;
  if not found then raise exception 'Unrelated record changes were lost'; end if;
  update public.mailing_lists set is_active = false, name = 'Archived' where id = original_list;
  if not found then raise exception 'Owner could not archive the list'; end if;
  begin
    update public.mailing_list_records set status = 'active' where id = opted_out;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    delete from public.mailing_list_records where id = returned;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    delete from public.mailing_lists where id = original_list;
  exception when check_violation then attempts := attempts + 1;
  end;
  reset role;
  if attempts <> 3 then raise exception 'An owner erased an exclusion'; end if;

  -- Trusted workers, bulk restores and UPSERTs must obey the same constraints.
  begin
    update public.mailing_lists set created_by = outsider where id = original_list;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    update public.mailing_list_records set mailing_list_id = imported_list where id = opted_out;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    update public.mailing_list_records set address_line2 = 'Unit 4' where id = opted_out;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    update public.mailing_list_records set additional_data = '{"address":"4 TEST ST"}' where id = returned;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    insert into public.mailing_list_records (id, mailing_list_id, status)
      values (opted_out, original_list, 'active')
      on conflict (id) do update set status = excluded.status;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    update public.mailing_list_records set status = 'active' where id = unknown_state;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    update public.mailing_list_records set status = 'returnedMail', zip_code = '02109' where id = imported;
  exception when check_violation then attempts := attempts + 1;
  end;
  begin
    delete from public.mailing_list_records where id in (imported, opted_out);
  exception when check_violation then attempts := attempts + 1;
  end;
  if attempts <> 11 then raise exception 'A write bypassed a protected mailing exclusion'; end if;

  if not exists (select 1 from public.mailing_list_records r
      join public.mailing_lists l on l.id = r.mailing_list_id
      join public.mailing_list_records i on i.id = imported and i.address_line1 = r.address_line1
        and i.zip_code = r.zip_code and i.status = 'active'
      where r.id = opted_out and r.status = 'doNotContact' and l.created_by = owner_id and not l.is_active) then
    raise exception 'Reimport lost an owner exclusion or a blocked bulk change partially succeeded';
  end if;
  delete from public.mailing_lists where id = imported_list;
  if not found or exists(select 1 from public.mailing_list_records where id = imported) then
    raise exception 'Deleting a list with active rows only should still work';
  end if;
  raise exception using errcode = 'Z0001', message = 'Rollback fixtures';
exception when sqlstate 'Z0001' then
  raise notice 'PASS: mailing exclusions survive edits, restores, deletion and reimport';
end $$;
