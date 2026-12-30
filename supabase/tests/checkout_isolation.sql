do $$
declare
  tbl text;
  client text;
  operation text;
begin
  if not exists (select from storage.buckets where id = 'design-previews' and not public) then
    raise exception 'Missing private proof bucket';
  end if;
  foreach tbl in array array['orders','accuzip_validation_jobs','pricing_config','order_dispatches'] loop
    if not exists (select from pg_class where oid = ('public.' || tbl)::regclass and relrowsecurity) then
      raise exception 'Missing RLS on %', tbl;
    end if;
    foreach client in array array['anon','authenticated'] loop
      foreach operation in array array['INSERT','UPDATE','DELETE','TRUNCATE'] loop
        if has_table_privilege(client,'public.' || tbl,operation) then
          raise exception 'Unexpected write privilege for % on %', client, tbl;
        end if;
        if not has_table_privilege('service_role','public.' || tbl,operation) then
          raise exception 'Missing server privilege on %', tbl;
        end if;
      end loop;
    end loop;
  end loop;
  if not exists (select from pg_index where indexrelid = 'public.orders_unique_stripe_payment_intent'::regclass and indisunique and indisvalid) then
    raise exception 'Authorization reuse is possible';
  end if;
  if not exists (select from pg_trigger where tgname = 'protect_checkout_profile' and tgenabled = 'O') then
    raise exception 'Missing customer binding guard';
  end if;
  if (select count(*) from pg_trigger where tgrelid = 'public.mailing_list_records'::regclass
      and tgfoid = 'public.update_mailing_list_record_count()'::regprocedure and tgenabled = 'O') <> 1 then
    raise exception 'Invalid number of counter triggers';
  end if;
  if not exists (select from pg_enum where enumtypid = 'public.dispatch_status'::regtype and enumlabel = 'sending') then
    raise exception 'Missing sending status';
  end if;
end;
$$;
