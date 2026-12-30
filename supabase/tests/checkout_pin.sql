-- Exercise the real private tables. Roll all fictional records back even
-- when this block runs by itself.
do $$
declare
  buyer uuid := gen_random_uuid();
  other_buyer uuid := gen_random_uuid();
  draft uuid := gen_random_uuid();
  picture uuid := gen_random_uuid();
  chosen uuid := gen_random_uuid();
  candidate uuid := gen_random_uuid();
  revision timestamptz := clock_timestamp() - interval '6 minutes';
  issued timestamptz := revision + interval '1 minute';
  approved timestamptz := issued + interval '1 minute';
  expires timestamptz := issued + interval '30 minutes';
  field_name text;
  client_role text;
  patch text;
  violation text;
begin
  foreach field_name in array array['pending_draft_id','closed_draft_revision','review_draft_revision','review_preview_id',
    'review_approved_at','review_expires_at','review_pdf_hash'] loop
    foreach client_role in array array['anon','authenticated'] loop
      if has_column_privilege(client_role,'public.checkout_attempts',field_name,'SELECT,INSERT,UPDATE') then
        raise exception 'Unexpected review access for %',client_role;
      end if;
    end loop;
    if not has_column_privilege('service_role','public.checkout_attempts',field_name,'SELECT') then
      raise exception 'Cannot recover review state';
    end if;
  end loop;

  begin
    insert into auth.users(id) values(buyer),(other_buyer);
    insert into public.order_drafts(id,user_id,updated_at,order_state) values(draft,buyer,revision,'{}');
    insert into public.checkout_reviews(draft_id,owner_id,draft_revision,preview_id,draft_hash,pdf_hash,
      quote_revision,page_count,amount_cents,issued_at,expires_at)
      values(draft,buyer,revision,picture,repeat('a',64),repeat('b',64),repeat('c',64),2,1250,issued,expires);
    begin
      insert into public.checkout_attempts(id,draft_id,owner_id,quote_revision,amount_cents,
        review_draft_revision,review_preview_id,review_approved_at,review_expires_at,review_pdf_hash)
        values(candidate,draft,buyer,repeat('c',64),1250,revision,picture,approved,expires,repeat('b',64));
      raise exception 'Unapproved preview was reserved';
    exception when foreign_key_violation then
      get stacked diagnostics violation = constraint_name;
      if violation <> 'checkout_pending_sample' then raise; end if;
    end;
    update public.checkout_reviews set approval_id=chosen,approved_at=approved where draft_id=draft;
    insert into public.checkout_attempts(id,draft_id,owner_id,quote_revision,amount_cents,
      review_draft_revision,review_preview_id,review_approved_at,review_expires_at,review_pdf_hash)
      values(candidate,draft,buyer,repeat('c',64),1250,revision,picture,approved,expires,repeat('b',64));
    if not exists(select 1 from public.checkout_attempts where id=candidate and pending_draft_id=draft) then
      raise exception 'Missing pending draft';
    end if;
    foreach patch in array array[
      'owner_id=$2','draft_id=gen_random_uuid()','review_preview_id=gen_random_uuid()',
      'review_draft_revision=review_draft_revision+interval ''1 microsecond''',
      'review_approved_at=review_approved_at+interval ''1 microsecond''',
      'review_expires_at=review_expires_at+interval ''1 microsecond''',
      'amount_cents=1251','quote_revision=repeat(''d'',64)','review_pdf_hash=repeat(''e'',64)'
    ] loop
      begin
        execute 'update public.checkout_attempts set ' || patch || ' where id=$1' using candidate,other_buyer;
        raise exception 'Unexpected checkout change';
      exception when foreign_key_violation then
        get stacked diagnostics violation = constraint_name;
        if violation not in ('checkout_pending_draft','checkout_pending_sample') then raise; end if;
      end;
    end loop;
    begin
      update public.checkout_attempts set review_pdf_hash=null where id=candidate;
      raise exception 'Partial checkout evidence';
    exception when check_violation then
      get stacked diagnostics violation = constraint_name;
      if violation <> 'checkout_complete_sample' then raise; end if;
    end;
    begin
      update public.order_drafts set updated_at=clock_timestamp(),order_state='{"step":4}' where id=draft;
      raise exception 'Changed the reserved draft';
    exception when foreign_key_violation then
      get stacked diagnostics violation = constraint_name;
      if violation <> 'checkout_pending_draft' then raise; end if;
    end;
    begin
      update public.checkout_reviews set preview_id=gen_random_uuid(),approved_at=null,approval_id=null,
        issued_at=issued+interval '1 second',expires_at=expires+interval '1 second' where draft_id=draft;
      raise exception 'Replaced the reserved review';
    exception when foreign_key_violation then
      get stacked diagnostics violation = constraint_name;
      if violation <> 'checkout_pending_sample' then raise; end if;
    end;
    if not exists(select 1 from public.checkout_reviews where draft_id=draft and approval_id=chosen) then
      raise exception 'Lost the original review';
    end if;

    begin
      update public.checkout_attempts set closed_draft_revision=revision where id=candidate;
      raise exception 'Acknowledged closure before association';
    exception when check_violation then
      get stacked diagnostics violation = constraint_name;
      if violation <> 'checkout_closed_revision' then raise; end if;
    end;
    update public.checkout_attempts set order_id=gen_random_uuid() where id=candidate;
    if not exists(select 1 from public.checkout_attempts where id=candidate and pending_draft_id=draft) then
      raise exception 'Attachment alone released the draft';
    end if;
    update public.order_drafts set status='submitted' where id=draft;
    begin
      update public.checkout_attempts set closed_draft_revision=revision+interval '1 microsecond' where id=candidate;
      raise exception 'Acknowledged closure of the wrong draft revision';
    exception when check_violation then
      get stacked diagnostics violation = constraint_name;
      if violation <> 'checkout_closed_revision' then raise; end if;
    end;
    update public.checkout_attempts set closed_draft_revision=revision where id=candidate;
    if not exists(select 1 from public.checkout_attempts
        where id=candidate and pending_draft_id is null and review_preview_id=picture) then
      raise exception 'Incorrect checkout association';
    end if;
    raise sqlstate 'YLS01';
  exception when sqlstate 'YLS01' then null;
  end;
  if exists(select 1 from auth.users where id in (buyer,other_buyer))
      or exists(select 1 from public.checkout_attempts where id=candidate) then
    raise exception 'Rollback was incomplete';
  end if;
end;
$$;
