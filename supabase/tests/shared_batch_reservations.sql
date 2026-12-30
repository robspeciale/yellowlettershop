-- Disposable SQL checks, including the customer and privileged API roles.
do $$
declare
  actor uuid:=gen_random_uuid();
  order_ref uuid:=gen_random_uuid();
  vendor uuid:=gen_random_uuid();
  role_name text;
begin
  foreach role_name in array array['anon','authenticated','service_role'] loop
    if has_schema_privilege(role_name,'yls_batch','usage') or
      has_function_privilege(role_name,'yls_batch.apply(uuid,jsonb,boolean)','execute') or
      exists(select from pg_class c where relnamespace='yls_batch'::regnamespace and relkind='r'
        and (not relrowsecurity or has_table_privilege(role_name,c.oid,'SELECT,INSERT,UPDATE,DELETE'))) then
      raise exception 'Batch rights exposed';
    end if;
  end loop;
  insert into auth.users(id) values (actor);
  insert into public.user_profiles(user_id,role) values(actor,'user') on conflict(user_id) do update set role='user';
  insert into yls_batch.staff values(actor,'Reviewer',true);
  begin
    perform yls_batch.authorize(actor);
    raise exception 'Customer was treated as staff';
  exception when insufficient_privilege then null;
  end;
  update public.user_profiles set role='admin' where user_id=actor;
  perform yls_batch.authorize(actor);
  update yls_batch.staff set enabled=false where label='Reviewer';
  begin
    perform yls_batch.authorize(actor);
    raise exception 'Revoked staff access allowed';
  exception when insufficient_privilege then null;
  end;
  insert into public.vendors(id,name,vendor_type,contact_info) values(vendor,'SIM',array['print'],'{}');
  insert into public.orders(id,created_by,record_count) values(order_ref,actor,50);
  insert into yls_batch.order_assignments(order_id,owner_id,label,production_key,final_count,evidence,validated_at)
    values(order_ref,actor,'SIM-ONLY','not-approved',50,'{}',now());
  if yls_batch.eligible(order_ref) then raise exception 'Incomplete evidence accepted'; end if;
  begin
    insert into public.order_dispatches(order_id,vendor_id,status,created_by) values(order_ref,vendor,'sending',actor);
    raise exception 'Single dispatch bypassed waiting route';
  exception when sqlstate 'YB409' then null;
  end;
  rollback;
end $$;
