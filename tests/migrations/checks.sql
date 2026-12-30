-- Synthetic rows must survive the upgrade, a lost response and restore.
do $$ begin
  if (select count(*) from public.orders where stripe_payment_intent_id = 'pi_fixture_one'
    and total_cost = 10 and created_by = '00000000-0000-4000-8000-000000000001') <> 1
    or (select count(*) from public.mailing_lists where name = 'Rehearsal' and record_count = 1) <> 1
    or (select count(*) from public.mailing_list_records where status = 'doNotContact') <> 1
    or exists (select from storage.buckets where id = 'design-previews' and public)
    or to_regnamespace('yls_batch') is not null then
    raise exception 'Preservation, recount or release boundary failed';
  end if;
end $$;
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
do $$ begin
  if exists (select from public.orders) then raise exception 'Other customer can read order'; end if;
  if exists (select from public.user_profiles where user_id <> auth.uid()) then
    raise exception 'Other profile visible with normal customer claims';
  end if;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
do $$ begin
  if (select count(*) from public.orders) <> 1 then raise exception 'Owner lost order'; end if;
  begin
    update public.user_profiles set role = 'admin' where user_id = auth.uid();
    raise exception 'Profile guard failed';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
