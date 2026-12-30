-- Disposable checkout review cases. The final exception rolls back the inner
-- block, including the fictional profiles, even when run without a test runner.
do $$
declare
  buyer uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  draft uuid := gen_random_uuid();
  second_draft uuid := gen_random_uuid();
  foreign_draft uuid := gen_random_uuid();
  sample uuid := gen_random_uuid();
  replacement uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  revision timestamptz := clock_timestamp() - interval '1 day';
  issued timestamptz := clock_timestamp() - interval '1 minute';
  patch jsonb;
  candidate public.checkout_reviews%rowtype;
  baseline public.checkout_reviews%rowtype;
  client_role text;
begin
  if not (select relrowsecurity from pg_class where oid = 'public.checkout_reviews'::regclass)
     or exists (select from pg_policies where schemaname='public' and tablename='checkout_reviews') then
    raise exception 'Review table requires server-only access';
  end if;
  foreach client_role in array array['anon','authenticated'] loop
    if has_table_privilege(client_role,'public.checkout_reviews','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
       or has_function_privilege(client_role,'public.guard_checkout_review()','EXECUTE') then
      raise exception 'Unexpected review privileges for %', client_role;
    end if;
  end loop;
  if has_table_privilege('service_role','public.checkout_reviews','DELETE,TRUNCATE,TRIGGER,REFERENCES') then
    raise exception 'Unexpected service privileges';
  end if;

  begin
    insert into auth.users(id) values (buyer), (other);
    insert into public.order_drafts(id,user_id,order_state,updated_at)
      values (draft,buyer,'{}',revision), (second_draft,buyer,'{}',revision), (foreign_draft,other,'{}',revision);

    execute 'set local role service_role';
    baseline := row(draft,buyer,sample,revision,repeat('a',64),repeat('b',64),2,repeat('c',64),
                    1275,issued,issued + interval '30 minutes',null,null);
    for patch in select value from jsonb_array_elements(jsonb_build_array(
        jsonb_build_object('owner_id',other),
        jsonb_build_object('draft_id',foreign_draft),
        jsonb_build_object('draft_revision',revision + interval '1 microsecond'),
        jsonb_build_object('draft_hash',repeat('d',63)),
        jsonb_build_object('pdf_hash',repeat('G',64)),
        jsonb_build_object('quote_revision',repeat('A',64)),
        jsonb_build_object('page_count',0),
        jsonb_build_object('amount_cents',0),
        jsonb_build_object('approval_id',receipt),
        jsonb_build_object('approved_at',issued),
        jsonb_build_object('approval_id',receipt,'approved_at',issued),
        jsonb_build_object('expires_at',issued + interval '30 minutes 1 millisecond'),
        jsonb_build_object('issued_at',issued - interval '30 minutes','expires_at',issued),
        jsonb_build_object('issued_at',issued + interval '2 minutes','expires_at',issued + interval '32 minutes')
    )) loop
      candidate := jsonb_populate_record(baseline,patch);
      begin
        insert into public.checkout_reviews select candidate.*;
        raise exception 'Invalid sample accepted for %', (select string_agg(k, ',') from jsonb_object_keys(patch) as k);
      exception when check_violation then null;
      end;
    end loop;
    insert into public.checkout_reviews select baseline.*;
    candidate := baseline;
    candidate.draft_id := second_draft;
    begin
      insert into public.checkout_reviews select candidate.*;
      raise exception 'Preview reused on a second draft';
    exception when unique_violation then null;
    end;

    -- Simulate a browser signed in as the actual owner. Even this user cannot
    -- read the review or set approval through a direct database operation.
    perform set_config('request.jwt.claim.sub',buyer::text,true);
    execute 'set local role authenticated';
    begin
      perform 1 from public.checkout_reviews where draft_id=draft;
      raise exception 'Customer could read a review';
    exception when insufficient_privilege then null;
    end;
    begin
      update public.checkout_reviews set approval_id=receipt,approved_at=clock_timestamp() where draft_id=draft;
      raise exception 'Customer could write an approval';
    exception when insufficient_privilege then null;
    end;
    execute 'set local role service_role';
    begin
      update public.checkout_reviews set pdf_hash=repeat('f',64),approval_id=receipt,
          approved_at=clock_timestamp() where draft_id=draft;
      raise exception 'PDF changed at approval';
    exception when check_violation then null;
    end;
    begin
      update public.checkout_reviews set amount_cents=1276 where draft_id=draft;
      raise exception 'Price changed on the original sample';
    exception when check_violation then null;
    end;
    begin
      update public.checkout_reviews set approval_id=receipt,approved_at=clock_timestamp()+interval '1 minute'
        where draft_id=draft;
      raise exception 'Future approval accepted';
    exception when check_violation then null;
    end;
    begin
      update public.checkout_reviews set approval_id=receipt,approved_at=issued-interval '1 second'
        where draft_id=draft;
      raise exception 'Approval before issue accepted';
    exception when check_violation then null;
    end;
    begin
      update public.checkout_reviews set draft_id=second_draft,preview_id=replacement,
        issued_at=issued+interval '1 second',expires_at=issued+interval '30 minutes 1 second' where draft_id=draft;
      raise exception 'Review reassigned to a different draft';
    exception when check_violation then null;
    end;

    -- Change only the draft after generation. Each case rolls back the edit.
    for patch in select value from jsonb_array_elements(jsonb_build_array(
        jsonb_build_object('status','submitted'),
        jsonb_build_object('updated_at',revision + interval '1 microsecond'),
        jsonb_build_object('expires_at',issued)
    )) loop
      begin
        update public.order_drafts set status=coalesce(patch->>'status',status),
          updated_at=coalesce((patch->>'updated_at')::timestamptz,updated_at),
          expires_at=coalesce((patch->>'expires_at')::timestamptz,expires_at) where id=draft;
        if not found then raise exception 'Draft change failed'; end if;
        update public.checkout_reviews set approval_id=receipt,approved_at=clock_timestamp() where draft_id=draft;
        raise exception 'Approval accepted an invalid draft';
      exception when check_violation then null;
      end;
    end loop;

    update public.checkout_reviews set approval_id=receipt,approved_at=clock_timestamp()
      where draft_id=draft and owner_id=buyer and preview_id=sample and approval_id is null;
    if not found then raise exception 'Valid approval rejected'; end if;
    update public.checkout_reviews set approval_id=gen_random_uuid(),approved_at=clock_timestamp()
      where draft_id=draft and preview_id=sample and approval_id is null;
    if found then raise exception 'Second approval succeeded'; end if;
    begin
      update public.checkout_reviews set approval_id=gen_random_uuid() where draft_id=draft;
      raise exception 'An unconditional write replaced an approval';
    exception when check_violation then null;
    end;
    begin
      update public.checkout_reviews set preview_id=replacement,issued_at=issued+interval '1 second',
        expires_at=issued+interval '30 minutes 1 second' where draft_id=draft;
      raise exception 'New sample retained the previous approval';
    exception when check_violation then null;
    end;

    candidate.preview_id := replacement;
    insert into public.checkout_reviews select candidate.*;
    begin
      update public.checkout_reviews set approval_id=receipt,approved_at=clock_timestamp() where draft_id=second_draft;
      raise exception 'Approval ID reused on another draft';
    exception when unique_violation then null;
    end;
    candidate := baseline;
    candidate.preview_id := gen_random_uuid();
    candidate.issued_at := issued + interval '1 second';
    candidate.expires_at := candidate.issued_at + interval '30 minutes';
    insert into public.checkout_reviews select candidate.* on conflict (draft_id) do update set
      preview_id=excluded.preview_id,issued_at=excluded.issued_at,expires_at=excluded.expires_at,
      approval_id=excluded.approval_id,approved_at=excluded.approved_at;
    if not exists (select from public.checkout_reviews where draft_id=draft and preview_id=candidate.preview_id
        and approved_at is null and approval_id is null) then raise exception 'Upsert kept the old approval'; end if;
    begin
      insert into public.checkout_reviews select baseline.* on conflict (draft_id) do update set
        preview_id=excluded.preview_id,issued_at=excluded.issued_at,expires_at=excluded.expires_at;
      raise exception 'A late response replaced the newer sample';
    exception when check_violation then null;
    end;
    update public.checkout_reviews set approval_id=gen_random_uuid(),approved_at=clock_timestamp()
      where draft_id=draft and preview_id=sample and approval_id is null;
    if found then raise exception 'Stale preview could approve the replacement'; end if;
    delete from public.order_drafts where id=draft;
    if not found or exists(select from public.checkout_reviews where draft_id=draft)
       or not exists(select from public.checkout_reviews where draft_id=second_draft) then
      raise exception 'Incorrect draft cascade';
    end if;
    raise exception 'Roll back synthetic checkout records' using errcode='YC001';
  exception when sqlstate 'YC001' then null;
  end;
  if exists(select from auth.users where id in (buyer,other))
     or exists(select from public.checkout_reviews where draft_id in (draft,second_draft)) then
    raise exception 'Checkout test left data behind';
  end if;
end $$;
