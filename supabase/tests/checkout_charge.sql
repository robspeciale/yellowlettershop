-- Run inside the isolated migration rehearsal. Each case uses synthetic references.
do $$
declare
  attempt uuid := gen_random_uuid();
  old_attempt uuid := gen_random_uuid();
  original text := 'ch_' || attempt;
  expiry timestamptz := now() + interval '6 hours';
  client_role text;
begin
  foreach client_role in array array['anon','authenticated'] loop
    if has_column_privilege(client_role,'public.checkout_attempts','charge_id','SELECT,INSERT,UPDATE') then
      raise exception 'Unexpected charge access for %', client_role;
    end if;
  end loop;
  if not has_column_privilege('service_role','public.checkout_attempts','charge_id','UPDATE') then
    raise exception 'Service cannot record a hold';
  end if;

  insert into public.checkout_attempts(id,draft_id,owner_id,quote_revision,amount_cents,intent_id,capture_before)
    values (attempt,gen_random_uuid(),gen_random_uuid(),repeat('a',64),100,'pi_'||attempt,null),
           (old_attempt,gen_random_uuid(),gen_random_uuid(),repeat('b',64),100,'pi_'||old_attempt,expiry);
  begin
    update public.checkout_attempts set charge_id=original where id=attempt;
    raise exception 'Accepted a charge without a deadline';
  exception when check_violation then null;
  end;
  begin
    update public.checkout_attempts set charge_id=' ', capture_before=expiry where id=attempt;
    raise exception 'Accepted a blank charge';
  exception when check_violation then null;
  end;
  update public.checkout_attempts set charge_id=original, capture_before=expiry
    where id in (attempt,old_attempt) and charge_id is null and capture_before is null;
  if not exists(select from public.checkout_attempts where id=attempt and charge_id=original and capture_before=expiry)
    or exists(select from public.checkout_attempts where id=old_attempt and charge_id is not null)
    then raise exception 'Incorrect initial hold or automatic backfill'; end if;
  update public.checkout_attempts set charge_id='ch_other', capture_before=expiry
    where id=attempt and charge_id is null and capture_before is null;
  if found then raise exception 'Competing retry replaced the charge'; end if;
  begin
    update public.checkout_attempts set charge_id=original where id=old_attempt;
    raise exception 'A second attempt claimed the same charge';
  exception when unique_violation then null;
  end;
end $$;
