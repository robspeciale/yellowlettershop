-- Disposable synthetic order. Run inside a transaction ending in rollback.
do $$
declare
  item uuid := gen_random_uuid();
  request1 uuid := gen_random_uuid();
  request2 uuid := gen_random_uuid();
  operator_id uuid := gen_random_uuid();
  role_name text;
  tbl text;
  rejected boolean := false;
begin
  foreach tbl in array array['checkout_attempts','refund_operations'] loop
    if not exists(select from pg_class where oid=('public.' || tbl)::regclass and relrowsecurity) then
      raise exception 'Missing RLS on %',tbl;
    end if;
    foreach role_name in array array['authenticated','anon'] loop
      if has_table_privilege(role_name,'public.' || tbl,'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Unexpected % privileges for %',role_name,tbl;
      end if;
    end loop;
  end loop;
  insert into public.orders(id, status, payment_status, stripe_payment_intent_id, amount_captured,total_cost)
    values(item,'processing','captured','test-'||item,10,10);
  insert into public.refund_operations(id,order_id,intent_id,actor_id,amount_cents) values
    (request1,item,'test-'||item,operator_id,300),(request2,item,'test-'||item,operator_id,400);
  begin
    insert into public.refund_operations(id,order_id,intent_id,actor_id,amount_cents)
      values(gen_random_uuid(),item,'test-'||item,operator_id,301);
  exception when raise_exception then rejected := true;
  end;
  if not rejected then raise exception 'Excess reservation accepted'; end if;
  update public.refund_operations set status='pending',provider_id='a-'||request1 where id=request1;
  update public.refund_operations set status='succeeded',provider_id='b-'||request2 where id=request2;
  update public.refund_operations set status='succeeded' where id=request1;
  update public.refund_operations set status='succeeded' where id=request1 and status='pending';
  if not exists(select from public.orders where id=item and payment_status='captured' and amount_refunded=7
    and status='processing') then raise exception 'Wrong partial total'; end if;
  request1 := gen_random_uuid();
  insert into public.refund_operations(id,order_id,intent_id,actor_id,amount_cents)
    values(request1,item,'test-'||item,operator_id,300);
  update public.refund_operations set status='succeeded',provider_id='c-'||request1 where id=request1;
  if not exists(select from public.orders where id=item and payment_status='refunded' and amount_refunded=10
    and status='processing') then raise exception 'Full refund changed fulfillment'; end if;
  delete from public.refund_operations where order_id=item;
  delete from public.orders where id=item;
end;
$$;
