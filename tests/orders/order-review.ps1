# This PowerShell entry point is for the local Docker database only.
# Use node tests/orders/order-review-db.mjs for an empty, disposable database.
$ErrorActionPreference = 'Stop'
$mapping = docker port supabase_db_yls 5432/tcp
if ($LASTEXITCODE -ne 0 -or !($mapping -match ':42441$')) { throw 'Verify the YLS database port before this local test' }
$report = Get-Content -Raw -LiteralPath 'scripts/order-review.sql'
$setup = @'
begin;
set local statement_timeout = '30s';
set local time zone 'America/New_York';
create temporary table cases as select gen_random_uuid() as held, gen_random_uuid() as paid,
  gen_random_uuid() as event, gen_random_uuid() as job, gen_random_uuid() as own,
  gen_random_uuid() as repeated, gen_random_uuid() as campaign,
  gen_random_uuid() as receipt, gen_random_uuid() as dispatch, gen_random_uuid() as prior,
  gen_random_uuid() as unlinked;
insert into public.orders(id,status,payment_status,stripe_payment_intent_id,total_cost,amount_captured)
  select held,'submitted','authorized','example-'||held,10,null from cases;
insert into public.orders(id,status,payment_status,stripe_payment_intent_id,total_cost,amount_captured)
  select paid,'processing','captured','example-'||paid,10,10 from cases;
insert into public.checkout_attempts(draft_id,owner_id,order_id,quote_revision,amount_cents,capture_before)
  select gen_random_uuid(),own,held,repeat('a',64),1000,date_trunc('milliseconds',now())+interval '5 hours' from cases;
insert into public.webhook_events(id,stripe_event_id,event_type)
  select event,'example-'||event,'charge.dispute.created' from cases;
insert into public.validation_receipts(job_id,owner_id,fingerprint)
  select job,own,repeat('x',64) from cases;
insert into public.validation_receipts(job_id,owner_id,fingerprint,provider_job,stage,created_at)
  select gen_random_uuid(),own,repeat('y',64),gen_random_uuid(),'completed',now()-interval '1 hour' from cases
  union all select repeated,own,repeat('y',64),gen_random_uuid(),'completed',now() from cases;
insert into public.campaigns(id,name,sent_at)
  select campaign,'Synthetic status check',now() from cases;
insert into public.vendor_status_callbacks(id,source,order_id,outcome)
  select receipt,'redstone',paid,'review' from cases;
insert into public.order_dispatches(id,order_id,vendor_id,created_by,status,tracking_number,package)
  select dispatch,paid,(select id from public.vendors limit 1),own,'shipped','fixture',
    '{"shipmentNotice":"pending","trackingCorrection":{"pending":true}}' from cases;
create temporary view findings as
'@
$checks = @'
do $$
declare
  start_time timestamptz := clock_timestamp();
  detected timestamptz;
  expiry timestamptz := date_trunc('second',now()) + interval '6 hours';
  stamp text := to_char(expiry at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS');
  suffix text;
  boundary timestamptz;
  timeline record;
  example record;
  production_package jsonb;
  handoff timestamptz := date_trunc('milliseconds',now()) - interval '1 minute';
  payment_attempt uuid := gen_random_uuid();
  interrupted uuid := gen_random_uuid();
  charge_column boolean := exists(select from pg_attribute where attrelid='public.checkout_attempts'::regclass
    and attname='charge_id' and not attisdropped);
  charge_token text := 'ch_'||replace(payment_attempt::text,'-','');
  matrix_count integer := 0;
  batch uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  hold_attempt uuid;
  proof_ref jsonb;
  hold_meta jsonb;
  expected_issue text;
begin
  if exists(
    select * from (
      select 'hold_deadline_mismatch', held from cases
      union all select 'payment_match_unknown', held from cases
      union all select 'proof_missing', held from cases
      union all select 'paid_without_approval', paid from cases
      union all select 'paid_without_acceptance', paid from cases
      union all select 'dispute', event from cases
      union all select 'validation_reserved', job from cases
      union all select 'validation_repeat_expense', repeated from cases
      union all select 'campaign_without_mail_evidence', campaign from cases
      union all select 'callback_review', receipt from cases
      union all select 'shipment_notice_unresolved', dispatch from cases
      union all select 'dispatch_order_mismatch', dispatch from cases
      union all select 'tracking_needs_review', dispatch from cases
      union all select 'dispatch_assignment_mismatch', dispatch from cases
    ) expected except select issue,reference from findings
  ) then raise exception 'Missing order review alerts'; end if;
  if exists(select from findings,cases where reference=dispatch and issue='dispatch_timeline_mismatch')
    then raise exception 'Repeated alert for an already held dispatch'; end if;
  if not exists(select from findings,cases where reference=receipt and severity='urgent'
      and response like '%15 minutes%30 minutes%' and recovery like '%printer%')
    or not exists(select from findings,cases where reference=job and severity='routine'
      and response like '%four business hours%') then raise exception 'Missing response deadlines'; end if;
  detected := clock_timestamp();

  -- A missing order deadline must not prompt a customer to approve a blocked proof.
  if exists(select from findings,cases where reference=held and issue='proof_cutoff_soon')
    or not exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch'
      and severity='urgent' and response like '%15 minutes%30 minutes%' and recovery like '%capture paused%')
    then raise exception 'Missing deadline must pause approval'; end if;
  update public.orders o set metadata=jsonb_build_object('capture_before',
    to_char(a.capture_before at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    from public.checkout_attempts a,cases where o.id=held and a.order_id=o.id;
  if exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    or not exists(select from findings,cases where reference=held and issue='proof_cutoff_soon'
      and severity='urgent' and recovery like 'Internal review only.%')
    then raise exception 'Restored deadline did not restore the five-hour reminder'; end if;

  -- A corrupt timestamp must not interrupt the report, even outside the reminder window.
  update public.checkout_attempts set capture_before=expiry where order_id=(select held from cases);
  foreach suffix in array array['Z','.000Z','+00:00','.000+00:00'] loop
    update public.orders set metadata=jsonb_build_object('capture_before',stamp||suffix) where id=(select held from cases);
    if exists(select from findings,cases where reference=held and issue in ('hold_deadline_mismatch','proof_cutoff_soon'))
      then raise exception 'Valid UTC timestamp incorrectly flagged'; end if;
  end loop;
  foreach suffix in array array['','.001Z','.000000Z','-04:00','+00:01'] loop
    update public.orders set metadata=jsonb_build_object('capture_before',stamp||suffix) where id=(select held from cases);
    if not exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
      then raise exception 'Missed contradictory deadline or malformed UTC timestamp'; end if;
  end loop;
  update public.orders set metadata='{"capture_before":"2026-02-30T15:00:00Z"}' where id=(select held from cases);
  if not exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    then raise exception 'Invalid calendar date not flagged'; end if;
  update public.checkout_attempts set capture_before=expiry + interval '123 milliseconds' where order_id=(select held from cases);
  update public.orders set metadata=jsonb_build_object('capture_before',stamp||'Z') where id=(select held from cases);
  if not exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    then raise exception 'Dropped nonzero milliseconds'; end if;
  update public.orders set metadata=jsonb_build_object('capture_before',stamp||'.123+00:00') where id=(select held from cases);
  if exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    then raise exception 'Matching milliseconds incorrectly flagged'; end if;
  update public.checkout_attempts set capture_before=expiry + interval '123001 microseconds' where order_id=(select held from cases);
  if not exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    then raise exception 'Unrepresentable timestamp incorrectly rounded'; end if;
  update public.checkout_attempts set capture_before=null where order_id=(select held from cases);
  if not exists(select from findings,cases where reference=held and issue='hold_deadline_unknown')
    or exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    then raise exception 'Unknown hold incorrectly classified'; end if;

  -- The first representable millisecond after each boundary has a different response.
  foreach boundary in array array[date_trunc('milliseconds',now()) + interval '5 hours 1 ms',
                                 date_trunc('milliseconds',now()) + interval '4 hours 1 ms'] loop
    update public.checkout_attempts set capture_before=boundary where order_id=(select held from cases);
    update public.orders set metadata=jsonb_build_object('capture_before',
      to_char(boundary at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id=(select held from cases);
    if exists(select from findings,cases where reference=held and issue in ('hold_deadline_mismatch','proof_cutoff_passed'))
      or exists(select from findings,cases where reference=held and issue='proof_cutoff_soon')
        is distinct from (boundary <= now()+interval '5 hours')
      then raise exception 'Incorrect reminder window'; end if;
  end loop;
  update public.checkout_attempts set capture_before=now()+interval '4 hours' where order_id=(select held from cases);
  if exists(select from findings,cases where reference=held and issue='proof_cutoff_soon')
    or not exists(select from findings,cases where reference=held and issue='proof_cutoff_passed'
      and severity='urgent' and recovery like '%capture paused%')
    then raise exception 'Proof approval still open at cutoff'; end if;
  update public.orders set proof_approved_at=now() where id=(select paid from cases);
  update public.order_dispatches set status='failed',error='This mailing contains an excluded address.'
    where id=(select dispatch from cases);
  if not exists(select from findings,cases where reference=dispatch and issue='excluded_after_approval'
      and severity='urgent' and recovery like '%printing stopped%')
    then raise exception 'Missing late opt-out alert'; end if;
  update public.order_dispatches set error=null,package='{"reviewHold":"excluded_address","safeToRetry":false}'
    where id=(select dispatch from cases);
  if not exists(select from findings,cases where reference=dispatch and issue='excluded_after_approval')
    then raise exception 'Missing structured opt-out alert'; end if;
  -- Independent shipment recovery case. No opt-out may be bypassed on an actual order.
  insert into auth.users(id) select own from cases union all select other_owner;

  -- The order insert succeeded but the attempt still has no order reference.
  select id into strict hold_attempt from public.checkout_attempts,cases where order_id=held;
  update public.checkout_attempts set order_id=null,intent_id='pi_'||replace(held::text,'-',''),
    capture_before=expiry from cases where id=hold_attempt;
  if charge_column then
    update public.checkout_attempts set charge_id='ch_'||hold_attempt where id=hold_attempt;
  end if;
  select jsonb_build_array(own||'/proofs/order-'||held||'-'||repeat('e',64)||'.pdf'),
    jsonb_build_object('attempt_id',hold_attempt,'charge_id','ch_'||hold_attempt,'capture_before',stamp||'Z',
      'pricing_inputs',jsonb_build_object('quoteRevision',a.quote_revision),
      'order_state',jsonb_build_object('payment',jsonb_build_object('paymentIntentId',a.intent_id,
        'livemode',false,'quoteRevision',a.quote_revision)))
    into strict proof_ref,hold_meta from cases,public.checkout_attempts a where a.id=hold_attempt;
  update public.orders set created_by=own,amount_authorized=10,metadata=hold_meta,
    stripe_payment_intent_id=a.intent_id from cases,public.checkout_attempts a
    where orders.id=held and a.id=hold_attempt;
  if not exists(select from findings where reference=hold_attempt and issue='checkout_unlinked'
        and severity='urgent' and response like '%15 minutes%30 minutes%'
        and recovery like '%Restore checkout link%owner%unused matching pair%Never submit%')
    or not exists(select from findings,cases where reference=held and issue='payment_match_unknown')
    then raise exception 'Missing original attempt or order review after interrupted link'; end if;
  matrix_count := matrix_count + 1;
  update public.checkout_attempts set order_id=held from cases where id=hold_attempt;
  if exists(select from findings where reference=hold_attempt)
    or exists(select from findings,cases where reference=held and issue='payment_match_unknown')
       is distinct from (not charge_column)
    then raise exception 'Original association did not resolve only the missing link'; end if;
  matrix_count := matrix_count + 1;

  -- No published reference. Do not infer a renderer failure or a delivered notice.
  for example in select * from (values
    ('before warning',interval '5 hours 1 ms',false,false),
    ('warning',interval '5 hours',true,false),
    ('last millisecond',interval '4 hours 1 ms',true,false),
    ('cutoff',interval '4 hours',false,true),
    ('expired',interval '0 seconds',false,false)
  ) as windows(label,remaining,warn,closed) loop
    boundary := date_trunc('milliseconds',now()) + example.remaining;
    update public.checkout_attempts set capture_before=boundary where id=hold_attempt;
    update public.orders set metadata=hold_meta||jsonb_build_object('capture_before',
      to_char(boundary at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id=(select held from cases);
    if not exists(select from findings,cases where reference=held and issue='proof_missing' and severity='urgent')
      or exists(select from findings,cases where reference=held and issue='proof_cutoff_soon') is distinct from example.warn
      or exists(select from findings,cases where reference=held and issue='proof_cutoff_passed') is distinct from example.closed
      or exists(select from findings,cases where reference=held and issue='proof_publication_stalled')
          is distinct from (example.warn or example.closed)
      or (example.warn and not exists(select from findings,cases where reference=held and issue='proof_publication_stalled'
          and severity='urgent' and recovery like '%rendering%private storage%publication%notice%'))
      or (example.closed and not exists(select from findings,cases where reference=held and issue='proof_publication_stalled'
          and severity='urgent' and recovery like '%capture paused%'))
      then raise exception 'Incorrect stalled publication guidance at %',example.label; end if;
    matrix_count := matrix_count + 1;
  end loop;

  -- At cutoff, a previously timely approval still requires payment reconciliation.
  boundary := date_trunc('milliseconds',now()) + interval '4 hours';
  update public.checkout_attempts set capture_before=boundary where id=hold_attempt;
  hold_meta := hold_meta||jsonb_build_object('proof_sha256',repeat('e',64),'capture_before',
    to_char(boundary at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  for example in select * from (values
    ('release without PDF','release',0,null::integer,null::text,null::jsonb,'release_pending'),
    ('release without timestamp','release',null,null,null,null,'release_conflict'),
    ('future release','release',1,null,null,null,'release_conflict'),
    ('release with approval','release',0,-1,'owner',proof_ref,'release_conflict'),
    ('approval only',null,null,-1,'owner',proof_ref,'decision_missing'),
    ('timestamp only',null,-1,null,null,null,'decision_missing'),
    ('interrupted capture','capture',-2,null,null,proof_ref,'capture_decision_incomplete'),
    ('missing reservation time','capture',null,-1,'owner',proof_ref,'capture_decision_incomplete'),
    ('reservation after approval','capture',-1,-2,'owner',proof_ref,'capture_decision_incomplete'),
    ('missing approval time','capture',-2,null,'owner',proof_ref,'capture_decision_incomplete'),
    ('missing approver','capture',-2,-1,null,proof_ref,'capture_decision_incomplete'),
    ('wrong approver','capture',-2,-1,'other',proof_ref,'capture_decision_incomplete'),
    ('missing PDF','capture',-2,-1,'owner',null,'capture_decision_incomplete'),
    ('different revision','capture',-2,-1,'owner',jsonb_build_array(replace(proof_ref->>0,repeat('e',64),repeat('c',64))),'capture_decision_incomplete'),
    ('approval at cutoff','capture',-1,0,'owner',proof_ref,'capture_decision_incomplete'),
    ('future approval','capture',-1,1,'owner',proof_ref,'capture_decision_incomplete'),
    ('simultaneous reservation','capture',-1,-1,'owner',proof_ref,'capture_confirmation_pending'),
    ('timely approval','capture',-2,-1,'owner',proof_ref,'capture_confirmation_pending')
  ) as decisions(label,reserved,decision_ms,approval_ms,approver,files,expected) loop
    update public.checkout_attempts set decision=example.reserved,
      decided_at=boundary-interval '4 hours'+example.decision_ms*interval '1 ms' where id=hold_attempt;
    update public.orders set metadata=hold_meta,proof_urls=example.files,
      proof_approved_by=case example.approver when 'owner' then own when 'other' then other_owner end,
      proof_approved_at=boundary-interval '4 hours'+example.approval_ms*interval '1 ms'
      from cases where id=held;
    expected_issue := case when not charge_column and example.expected='release_pending' then 'release_conflict'
      when not charge_column and example.expected='capture_confirmation_pending' then 'capture_decision_incomplete'
      else example.expected end;
    if (select count(*) from findings,cases where reference=held and issue in ('release_pending','release_conflict',
      'decision_missing','capture_confirmation_pending','capture_decision_incomplete')) <> 1
      or not exists(select from findings,cases where reference=held and issue=expected_issue and severity='urgent'
        and recovery like case expected_issue when 'release_pending' then '%same release on the same hold%'
          when 'capture_confirmation_pending' then '%original capture result%' else '%Staff review required%' end)
      or exists(select from findings,cases where reference=held and issue='payment_decision_unresolved')
          is distinct from (example.reserved is not null or example.decision_ms is not null)
      or exists(select from findings,cases where reference=held and issue='proof_missing')
          is distinct from (example.files is distinct from proof_ref)
      or exists(select from findings,cases where reference=held and issue='proof_publication_stalled')
      or not exists(select from findings,cases where reference=held and issue='proof_cutoff_passed')
      then raise exception 'Incorrect decision guidance for %',example.label; end if;
    matrix_count := matrix_count + 1;
  end loop;
  update public.checkout_attempts set owner_id=other_owner where id=hold_attempt;
  if not exists(select from findings,cases where reference=held and issue='capture_decision_incomplete')
    or not exists(select from findings,cases where reference=held and issue='payment_match_unknown')
    then raise exception 'Another owner was allowed to supply the capture reservation'; end if;
  matrix_count := matrix_count + 1;
  update public.checkout_attempts set owner_id=own from cases where id=hold_attempt;
  update public.orders set amount_captured=10 where id=(select held from cases);
  if not exists(select from findings,cases where reference=held and issue='capture_decision_incomplete')
    then raise exception 'Contradictory captured amount treated as unused'; end if;
  matrix_count := matrix_count + 1;
  update public.orders set amount_captured=null where id=(select held from cases);
  update public.checkout_attempts set decision=null,decided_at=null where id=hold_attempt;
  update public.orders set proof_approved_at=null,proof_approved_by=null where id=(select held from cases);
  if exists(select from findings,cases where reference=held and issue in
      ('proof_missing','proof_publication_stalled','payment_decision_unresolved','decision_missing'))
    then raise exception 'Published proof without a decision treated as stalled'; end if;
  matrix_count := matrix_count + 1;

  boundary := boundary-interval '30 minutes';
  update public.checkout_attempts set decision='release',decided_at=now(),capture_before=boundary where id=hold_attempt;
  update public.orders set metadata=hold_meta||jsonb_build_object('capture_before',
    to_char(boundary at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) where id=(select held from cases);
  if exists(select from findings,cases where reference=held and issue='release_pending') is distinct from charge_column
    or not exists(select from findings,cases where reference=held and issue='proof_cutoff_passed')
    or exists(select from findings,cases where reference=held and issue in ('proof_cutoff_soon','capture_confirmation_pending'))
    then raise exception 'Lost original release after cutoff'; end if;
  matrix_count := matrix_count + 1;
  update public.checkout_attempts set capture_before=boundary+interval '1 ms' where id=hold_attempt;
  if not exists(select from findings,cases where reference=held and issue='release_conflict')
    or not exists(select from findings,cases where reference=held and issue='hold_deadline_mismatch')
    or exists(select from findings,cases where reference=held and issue='release_pending')
    then raise exception 'Mismatched hold treated as resumable release'; end if;
  matrix_count := matrix_count + 1;

  insert into public.accuzip_validation_jobs(id,user_id,total_records,status,column_mapping,completed_at)
    select batch,own,4,'completed',jsonb_build_object('validationMode','live','fingerprint',repeat('a',64)),now() from cases;
  if not exists(select from findings where reference=batch and issue='validation_receipt_missing'
      and severity='urgent' and recovery like '%statement%')
    then raise exception 'Completed live batch has no matching receipt'; end if;
  update public.accuzip_validation_jobs set column_mapping='{"validationMode":"skipped_dev"}' where id=batch;
  if exists(select from findings where reference=batch)
    then raise exception 'Skipped validation flagged as a supplier expense'; end if;
  update public.accuzip_validation_jobs set total_records=1,
    column_mapping=jsonb_build_object('validationMode','live','reusedFrom',gen_random_uuid()) where id=batch;
  if exists(select from findings where reference=batch)
    then raise exception 'Reused validation flagged as another expense'; end if;
  update public.accuzip_validation_jobs set total_records=4,status='processing',
    column_mapping=jsonb_build_object('validationMode','live','fingerprint',repeat('a',64)) where id=batch;
  if exists(select from findings where reference=batch)
    then raise exception 'Job still being recorded was flagged as completed'; end if;
  update public.accuzip_validation_jobs set status='completed' where id=batch;
  insert into public.validation_receipts(job_id,owner_id,fingerprint,provider_job,stage)
    values (batch,other_owner,repeat('a',64),gen_random_uuid(),'completed');
  if not exists(select from findings where reference=batch and issue='validation_receipt_missing')
    then raise exception 'Different owner cleared a missing receipt'; end if;
  update public.validation_receipts set owner_id=own,fingerprint=repeat('b',64) from cases where job_id=batch;
  if not exists(select from findings where reference=batch and issue='validation_receipt_missing')
    then raise exception 'Different batch cleared a missing receipt'; end if;
  update public.validation_receipts set fingerprint=repeat('a',64),stage='confirmed' where job_id=batch;
  if (select count(*) from findings where reference=batch) <> 1
    or not exists(select from findings where reference=batch and issue='validation_confirmed')
    then raise exception 'Expected only the existing unfinished receipt warning'; end if;
  update public.validation_receipts set stage='completed' where job_id=batch;
  if exists(select from findings where reference=batch)
    then raise exception 'Matching completed receipt did not clear the warning'; end if;
  update public.accuzip_validation_jobs set column_mapping=column_mapping - 'fingerprint' where id=batch;
  if not exists(select from findings where reference=batch and issue='validation_receipt_missing')
    then raise exception 'Missing historical fingerprint treated as matched'; end if;
  update public.validation_receipts set stage='resolved' where job_id=batch;
  if exists(select from findings where reference=batch)
    then raise exception 'Documented legacy resolution still flagged'; end if;
  -- Deliberately coherent fictional payment, proof, printer and campaign rows.
  -- Even agreement between all of them cannot supply independent release receipts.
  update public.campaigns set created_by=own,active_order_id=paid from cases where campaigns.id=campaign;
  insert into public.checkout_attempts(id,draft_id,owner_id,order_id,quote_revision,amount_cents,intent_id,decision,decided_at,capture_before)
    select payment_attempt,gen_random_uuid(),own,paid,repeat('d',64),1000,'example-'||paid,'capture',
      handoff-interval '3 minutes',expiry from cases;
  if charge_column then
    update public.checkout_attempts set charge_id=charge_token where id=payment_attempt;
  end if;
  update public.orders set created_by=own,campaign_id=campaign,record_count=2,amount_authorized=10,
    proof_approved_by=own,proof_approved_at=handoff-interval '2 minutes',captured_at=handoff-interval '1 minute',
    proof_urls=jsonb_build_array(own||'/proofs/order-'||paid||'-'||repeat('a',64)||'.pdf'),
    metadata=jsonb_build_object('proof_sha256',repeat('a',64),'attempt_id',payment_attempt,
      'charge_id',charge_token,'capture_before',stamp||'Z',
      'pricing_inputs',jsonb_build_object('quoteRevision',repeat('d',64)),
      'order_state',jsonb_build_object('payment',jsonb_build_object(
        'paymentIntentId','example-'||paid,'livemode',true,'quoteRevision',repeat('d',64)))),
    vendor_assignments=jsonb_build_object('dispatchId',d.id,'vendorId',d.vendor_id)
    from public.order_dispatches d,cases where orders.id=paid and d.id=dispatch;
  if exists(select from findings,cases where reference=paid and issue='payment_match_unknown') is distinct from (not charge_column)
    or exists(select from findings,cases where reference=paid and issue in ('proof_missing','paid_without_approval'))
    then raise exception 'Expected a complete owner approval and a payment match only with the independent charge'; end if;
  update public.orders set captured_at=proof_approved_at-interval '1 ms' where id=(select paid from cases);
  if not exists(select from findings,cases where reference=paid and issue='payment_match_unknown')
    then raise exception 'Accepted capture before approval'; end if;
  matrix_count := matrix_count + 1;
  update public.orders set captured_at=handoff-interval '1 minute' where id=(select paid from cases);
  update public.checkout_attempts set decided_at=null where id=payment_attempt;
  if not exists(select from findings,cases where reference=paid and issue='paid_without_approval')
    or not exists(select from findings,cases where reference=paid and issue='paid_without_acceptance')
    or exists(select from findings,cases where reference=paid and issue='capture_confirmation_pending')
    then raise exception 'Confirmed payment concealed a missing capture reservation time'; end if;
  matrix_count := matrix_count + 1;
  update public.checkout_attempts set decided_at=handoff-interval '3 minutes' where id=payment_attempt;
  if exists(select from findings f,cases where f.reference in (paid,held)
    and (to_jsonb(f)::text like '%'||own::text||'%' or to_jsonb(f)::text like '%'||charge_token||'%'
      or to_jsonb(f)::text like '%/proofs/%' or to_jsonb(f)::text like '%'||payment_attempt::text||'%'))
    then raise exception 'Incident details exposed owner, payment or proof data'; end if;
  matrix_count := matrix_count + 1;
  select jsonb_build_object('purpose','production','provider','redstone','vendorId',vendor_id,
    'recordCount',2,'proofSha256',repeat('a',64),'packageSha256',repeat('b',64),
    'supplierJobId','fictional-review','supplierProofSha256',repeat('c',64),
    'proofRevision',3,'apiTest',false,'safeToRetry',false)
    into strict production_package from public.order_dispatches,cases where id=dispatch;
  update public.order_dispatches set dispatched_at=handoff,accepted_at=handoff,error=null,tracking_number=null
    where id=(select dispatch from cases);
  for example in select * from (values
    ('legacy', 'accepted', '{}'::jsonb, 'dispatch_production_unverified'),
    ('proof receipt', 'accepted', production_package||'{"purpose":"proof_preparation"}', 'dispatch_production_unverified'),
    ('test', 'in_production', production_package||'{"apiTest":true}', 'dispatch_production_unverified'),
    ('wrong flag type', 'accepted', production_package||'{"apiTest":"false"}', 'dispatch_production_unverified'),
    ('unknown purpose', 'sent', production_package-'purpose', 'dispatch_production_unverified'),
    ('production acceptance', 'accepted', production_package, 'dispatch_production_unverified'),
    ('local marker', 'in_production', production_package||'{"productionVerified":true}', 'dispatch_production_unverified'),
    ('held', 'in_production', production_package||'{"reviewHold":"manual"}', 'dispatch_review_hold'),
    ('opt-out', 'accepted', production_package||'{"reviewHold":"excluded_address"}', 'excluded_after_approval')
  ) as records(label,stage,details,reason) loop
    update public.order_dispatches set status=example.stage::public.dispatch_status,package=example.details,
      accepted_at=case when example.stage='sent' then null else handoff end where id=(select dispatch from cases);
    if (select count(*) from findings,cases where reference=dispatch) <> 1
      or not exists(select from findings,cases where reference=dispatch and issue=example.reason and severity='urgent')
      or not exists(select from findings,cases where reference=paid and issue='paid_without_acceptance' and severity='urgent')
      or not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
      then raise exception 'Missing or duplicated production review for %',example.label; end if;
    matrix_count := matrix_count + 1;
  end loop;
  update public.order_dispatches set accepted_at=handoff,tracking_number='fixture',
    package=production_package||'{"shipmentNotice":"sent"}' where id=(select dispatch from cases);
  -- Offsets from printer handoff. Equal timestamps are valid at both boundaries.
  for timeline in select * from (values
    ('shipped',   null, null, true),
    ('shipped',     -1, null, true),
    ('shipped',      0,    1, true),
    ('shipped',      0, null, false),
    ('delivered', null,    1, true),
    ('delivered',   -1,    1, true),
    ('delivered',    0, null, true),
    ('delivered',    1,    0, true),
    ('delivered',    1,    1, false),
    ('delivered',    1,    2, false)
  ) as examples(stage,ship_ms,delivery_ms,held_for_review) loop
    update public.order_dispatches set status=timeline.stage::public.dispatch_status,
      shipped_at=dispatched_at + timeline.ship_ms * interval '1 ms',
      delivered_at=dispatched_at + timeline.delivery_ms * interval '1 ms'
      where id=(select dispatch from cases);
    update public.orders set status=(case when timeline.stage='shipped' then 'shipped' else 'completed' end)::public.order_status,
      shipped_at=d.shipped_at,delivered_at=d.delivered_at,tracking_numbers='[{"number":"fixture"}]'
      from public.order_dispatches d,cases where orders.id=paid and d.id=dispatch;
    if not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
      or not exists(select from findings,cases where reference=paid and issue='paid_without_acceptance')
      then raise exception 'Local dates cleared a production hold for %', timeline; end if;
    if timeline.held_for_review then
      if (select count(*) from findings,cases where reference=dispatch) <> 1
        or not exists(select from findings,cases where reference=dispatch and issue='dispatch_timeline_mismatch'
          and severity='urgent' and response like '%15 minutes%30 minutes%' and recovery like '%Do not send another job%')
        then raise exception 'Expected one urgent dispatch timeline alert for %', timeline; end if;
    elsif (select count(*) from findings,cases where reference=dispatch) <> 1
      or not exists(select from findings,cases where reference=dispatch and issue='dispatch_production_unverified'
        and severity='urgent' and response like '%15 minutes%30 minutes%' and recovery like '%Do not send another job%') then
      raise exception 'Expected one urgent production review for %', timeline;
    end if;
    matrix_count := matrix_count + 1;
  end loop;
  -- A campaign can be archived or still marked draft despite a historical send date.
  for example in select * from (values
    ('scheduled',null::timestamptz,null::timestamptz,false),
    ('draft',null,null,false),
    ('archived',null,handoff,true),
    ('sent',null,null,true),
    ('draft',handoff,null,true)
  ) as histories(stage,sent,finished,flagged) loop
    update public.campaigns set status=example.stage::public.campaign_status,
      sent_at=example.sent,completed_at=example.finished where id=(select campaign from cases);
    if exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence'
       and severity='urgent' and recovery like '%Do not send another job%') is distinct from example.flagged
      then raise exception 'Unexpected historical campaign result for %',example; end if;
    matrix_count := matrix_count + 1;
  end loop;
  for example in select * from (values
    ('missing notice','{}'::jsonb,'shipment_notice_unresolved'),
    ('lost notice','{"shipmentNotice":"unknown"}','shipment_notice_unresolved'),
    ('unsent notice','{"shipmentNotice":"pending"}','shipment_notice_unresolved'),
    ('pending correction','{"shipmentNotice":"sent","trackingCorrection":{"pending":true}}','tracking_needs_review'),
    ('malformed correction','{"shipmentNotice":"sent","trackingCorrection":{"pending":"false"}}','tracking_needs_review'),
    ('recorded correction','{"shipmentNotice":"sent","trackingCorrection":{"pending":false,"supplierReference":"fictional","previousNumber":"original","previousCarrier":null}}','dispatch_production_unverified'),
    ('held shipment','{"shipmentNotice":"sent","reviewHold":"unknown"}','dispatch_review_hold'),
    ('changed revision','{"shipmentNotice":"sent","proofRevision":2}','dispatch_production_unverified'),
    ('test shipment','{"shipmentNotice":"sent","apiTest":true,"productionVerified":true}','dispatch_production_unverified')
  ) as notices(label,details,reason) loop
    update public.order_dispatches set package=production_package||example.details where id=(select dispatch from cases);
    if (select count(*) from findings,cases where reference=dispatch) <> 1
      or not exists(select from findings,cases where reference=dispatch and issue=example.reason and severity='urgent')
      or not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
      then raise exception 'Incorrect priority for %',example.label; end if;
    matrix_count := matrix_count + 1;
  end loop;
  update public.order_dispatches set package=production_package||'{"shipmentNotice":"sent"}'
    where id=(select dispatch from cases);
  update public.order_dispatches set accepted_at=shipped_at+interval '1 millisecond' where id=(select dispatch from cases);
  if not exists(select from findings,cases where reference=dispatch and issue='dispatch_timeline_mismatch')
    then raise exception 'Shipment before acceptance was overlooked'; end if;
  update public.order_dispatches set accepted_at=handoff,delivered_at=now()+interval '1 hour'
    where id=(select dispatch from cases);
  update public.orders set delivered_at=now()+interval '1 hour' where id=(select paid from cases);
  if not exists(select from findings,cases where reference=dispatch and issue='dispatch_timeline_mismatch')
    then raise exception 'Matching dates from the future treated as valid'; end if;
  update public.order_dispatches set delivered_at=handoff+interval '2 milliseconds' where id=(select dispatch from cases);
  update public.orders set delivered_at=handoff+interval '3 milliseconds' where id=(select paid from cases);
  if not exists(select from findings,cases where reference=dispatch and issue='dispatch_timeline_mismatch')
    then raise exception 'Contradictory order and dispatch dates were overlooked'; end if;
  update public.orders set payment_status='refunded',delivered_at=d.delivered_at
    from public.order_dispatches d,cases where orders.id=paid and d.id=dispatch;
  if not exists(select from findings,cases where reference=dispatch and issue='dispatch_production_unverified')
    or not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
    or exists(select from findings,cases where reference=paid and issue='paid_without_acceptance')
    then raise exception 'Refund incorrectly settled printer evidence or counted as captured'; end if;
  update public.orders set payment_status='captured' where id=(select paid from cases);

  -- A shipped or completed order with no printer record needs review, even after a refund.
  insert into public.orders(id,status,payment_status,total_cost)
    select unlinked,'shipped','refunded',10 from cases;
  if not exists(select from findings,cases where reference=unlinked and issue='dispatch_missing'
      and severity='urgent' and recovery like '%Do not send another job%')
    then raise exception 'Shipped order missing dispatch was overlooked'; end if;
  update public.orders set status='completed' where id=(select unlinked from cases);
  if not exists(select from findings,cases where reference=unlinked and issue='dispatch_missing')
    then raise exception 'Completed order missing dispatch was overlooked'; end if;
  update public.orders set status='processing' where id=(select unlinked from cases);
  if exists(select from findings,cases where reference=unlinked and issue='dispatch_missing')
    then raise exception 'Order without a shipment was flagged'; end if;

  -- Customer status compares milliseconds. UUID order cannot settle a tied handoff.
  update public.order_dispatches set dispatched_at=date_trunc('milliseconds',dispatched_at)
    where id=(select dispatch from cases);
  insert into public.order_dispatches(id,order_id,vendor_id,created_by,status,dispatched_at)
    select prior,paid,d.vendor_id,own,'failed',d.dispatched_at from public.order_dispatches d,cases where d.id=dispatch;
  if (select count(*) from findings,cases where reference=paid and issue='dispatch_ambiguous'
        and severity='urgent' and recovery like '%Do not send another job%') <> 1
      or not exists(select from findings,cases where reference=paid and issue='paid_without_acceptance')
      or not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
    then raise exception 'Tied printer records treated as a confirmed handoff'; end if;
  update public.order_dispatches set dispatched_at=dispatched_at + interval '1 microsecond'
    where id=(select dispatch from cases);
  if not exists(select from findings,cases where reference=paid and issue='dispatch_ambiguous')
    then raise exception 'A sub-millisecond tie was hidden'; end if;
  update public.order_dispatches set dispatched_at=dispatched_at - interval '1 millisecond'
    where id=(select prior from cases);
  -- Generic failures might have reached the printer. Require a safe staging
  -- failure with no evidence of handoff before ignoring an earlier attempt.
  for example in select * from (values
    ('generic failure','{}'::jsonb,true),
    ('string flag','{"safeToRetry":"true","retryStage":"file_staging"}',true),
    ('wrong stage','{"safeToRetry":true,"retryStage":"submitted"}',true),
    ('job seen','{"safeToRetry":true,"retryStage":"file_staging","supplierJobId":"fictional"}',true),
    ('receipt mode','{"safeToRetry":true,"retryStage":"file_staging","apiTest":false}',true),
    ('test mode','{"safeToRetry":true,"retryStage":"file_staging","apiTest":true}',true),
    ('receipt outcome','{"safeToRetry":true,"retryStage":"file_staging","outcome":"accepted"}',true),
    ('proof revision','{"safeToRetry":true,"retryStage":"file_staging","proofRevision":1}',true),
    ('supplier proof','{"safeToRetry":true,"retryStage":"file_staging","supplierProofSha256":"fictional"}',true),
    ('receipt job type','{"safeToRetry":true,"retryStage":"file_staging","jobType":"post card"}',true),
    ('receipt due date','{"safeToRetry":true,"retryStage":"file_staging","dueDate":"fictional"}',true),
    ('earlier correction','{"safeToRetry":true,"retryStage":"file_staging","trackingCorrection":{"pending":false}}',true),
    ('earlier hold','{"safeToRetry":true,"retryStage":"file_staging","reviewHold":"manual"}',true),
    ('earlier notice','{"safeToRetry":true,"retryStage":"file_staging","shipmentNotice":"sent"}',true),
    ('safe staging','{"safeToRetry":true,"retryStage":"file_staging","productRevision":3,"proofSha256":"fictional"}',false)
  ) as attempts(label,details,flagged) loop
    update public.order_dispatches set package=example.details where id=(select prior from cases);
    if exists(select from findings,cases where reference=prior and issue='dispatch_prior_unresolved'
        and severity='urgent') is distinct from example.flagged
      or exists(select from findings,cases where reference=paid and issue in ('dispatch_missing','dispatch_ambiguous'))
      or not exists(select from findings,cases where reference=paid and issue='paid_without_acceptance')
      or not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
      or not exists(select from findings,cases where reference=dispatch and issue='dispatch_production_unverified')
      then raise exception 'Earlier attempt misclassified for %',example.label; end if;
    matrix_count := matrix_count + 1;
  end loop;
  -- A newer safe staging failure cannot close an older interrupted confirmation.
  insert into public.order_dispatches(id,order_id,vendor_id,created_by,status,dispatched_at,accepted_at)
    select interrupted,paid,d.vendor_id,own,'failed',handoff-interval '3 seconds',handoff-interval '2 seconds'
      from public.order_dispatches d,cases where d.id=dispatch;
  if not exists(select from findings where reference=interrupted and issue='dispatch_prior_unresolved')
    or exists(select from findings,cases where reference=prior)
    then raise exception 'Lost earlier handoff or incorrectly held later safe staging failure'; end if;
  update public.order_dispatches set accepted_at=dispatched_at where id=(select prior from cases);
  if not exists(select from findings,cases where reference=prior and issue='dispatch_prior_unresolved')
    then raise exception 'Earlier acceptance lost to a retry marker'; end if;
  -- A unique latest attempt cannot settle ties among older attempts, or a
  -- history above the 20-attempt review limit used by the application.
  update public.order_dispatches set accepted_at=null where id=(select prior from cases);
  update public.order_dispatches older set accepted_at=null,package=p.package,dispatched_at=p.dispatched_at
    from public.order_dispatches p,cases where older.id=interrupted and p.id=prior;
  if not exists(select from findings,cases where reference=paid and issue='dispatch_ambiguous')
    then raise exception 'Earlier tie hidden by a unique latest attempt'; end if;
  matrix_count := matrix_count + 1;
  update public.order_dispatches set dispatched_at=handoff-interval '3 seconds' where id=interrupted;
  insert into public.order_dispatches(id,order_id,vendor_id,created_by,status,dispatched_at,package)
    select gen_random_uuid(),paid,d.vendor_id,own,'failed',handoff-i*interval '1 second',d.package
      from public.order_dispatches d,cases,generate_series(4,20) i where d.id=prior;
  if (select count(*) from public.order_dispatches,cases where order_id=paid) <> 20
    or exists(select from findings,cases where reference=paid and issue='dispatch_ambiguous')
    or exists(select from findings f join public.order_dispatches d on f.reference=d.id,cases
      where d.order_id=paid and f.issue='dispatch_prior_unresolved')
    then raise exception 'Valid 20-row history held as ambiguous'; end if;
  matrix_count := matrix_count + 1;
  insert into public.order_dispatches(id,order_id,vendor_id,created_by,status,dispatched_at,package)
    select gen_random_uuid(),paid,d.vendor_id,own,'failed',handoff-interval '21 seconds',d.package
      from public.order_dispatches d,cases where d.id=prior;
  if not exists(select from findings,cases where reference=paid and issue='dispatch_ambiguous' and severity='urgent')
    then raise exception '21-row history did not require review'; end if;
  matrix_count := matrix_count + 1;
  update public.orders set vendor_assignments=vendor_assignments - 'vendorId' where id=(select paid from cases);
  if not exists(select from findings,cases where reference=campaign and issue='campaign_without_mail_evidence')
    or not exists(select from findings,cases where reference=dispatch and issue='dispatch_assignment_mismatch')
    then raise exception 'Missing printer identity counted as campaign evidence'; end if;

  update public.validation_receipts set stage='resolved' where job_id=(select job from cases);
  update public.webhook_events set processed_at=now() where id=(select event from cases);
  update public.checkout_attempts set capture_before=now()-interval '1 minute' where order_id=(select held from cases);
  if exists(select from findings,cases where reference in (job,event)
      or reference=held and issue in ('proof_cutoff_soon','proof_cutoff_passed'))
     or not exists(select from findings,cases where reference=held and issue='hold_expired')
    then raise exception 'Incorrect change in order review alerts'; end if;
  update public.orders set payment_status='captured',amount_captured=10 where id=(select held from cases);
  if exists(select from findings,cases where reference=held and issue in
      ('hold_deadline_mismatch','hold_deadline_unknown','hold_expired','proof_cutoff_soon','proof_cutoff_passed'))
    then raise exception 'Captured payment still flagged as an open hold'; end if;
  -- Single-user PostgreSQL can suppress NOTICE messages. Return a count only
  -- after every assertion, then roll back this temporary row along with the fixtures.
  create temporary table incident_check_result(scenarios integer not null check (scenarios >= 84));
  insert into incident_check_result values (matrix_count);
  raise notice 'Synthetic detection % ms, scripted checks and recovery % ms',
    round(1000*extract(epoch from detected-start_time),2),
    round(1000*extract(epoch from clock_timestamp()-detected),2);
end $$;
-- Notice evidence is independent of the receipt, proof and printer findings.
do $$
declare
  test_order uuid := gen_random_uuid();
  revision uuid := gen_random_uuid();
  submission timestamptz := date_trunc('milliseconds',now())-interval '2 hours';
  capture timestamptz := submission+interval '1 hour';
  expiry timestamptz := date_trunc('milliseconds',now())+interval '4 hours 30 minutes';
  submission_text text := to_char(submission at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  capture_text text := to_char(capture at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  before_text text := to_char((submission-interval '1 ms') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  later_text text := to_char((now()+interval '2 hours') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  marker jsonb := jsonb_build_object('notice_revision',revision);
  accepted jsonb := jsonb_build_object('state','accepted','at',submission_text);
  payment_stamp jsonb := jsonb_build_object('state','accepted','at',capture_text);
  waiting jsonb := accepted||'{"state":"pending"}';
  uncertain jsonb := accepted||'{"state":"sending"}';
  review jsonb := accepted||'{"state":"review"}';
  submitted jsonb := jsonb_build_object('version',1,'confirmation',accepted);
  published jsonb := submitted||jsonb_build_object('proof',accepted);
  processed jsonb := published||jsonb_build_object('payment',payment_stamp);
  example record;
  actual text;
  notice_count integer := 0;
begin
  insert into public.orders(id,status,created_by,submitted_at,payment_status,total_cost,amount_authorized)
    select test_order,'submitted',own,submission,'authorized',10,10 from cases;
  for example in select * from (values
    ('legacy','held','{}'::jsonb,null::text),
    ('legacy payment','paid','{}',null),
    ('orphan revision','held',marker,'customer_notice_invalid'),
    ('orphan entries','held',jsonb_build_object('order_notices',submitted),'customer_notice_invalid'),
    ('null markers','held','{"notice_revision":null,"order_notices":null}','customer_notice_invalid'),
    ('bad revision','held',jsonb_build_object('notice_revision','invalid','order_notices',submitted),'customer_notice_invalid'),
    ('array instead of entries','held',marker||'{"order_notices":[]}','customer_notice_invalid'),
    ('missing version','held',marker||jsonb_build_object('order_notices',submitted-'version'),'customer_notice_invalid'),
    ('string version','held',marker||'{"order_notices":{"version":"1"}}','customer_notice_invalid'),
    ('unknown version','held',marker||'{"order_notices":{"version":2}}','customer_notice_invalid'),
    ('unknown kind','held',marker||jsonb_build_object('order_notices',submitted||'{"private":"fake@example.test"}'),'customer_notice_invalid')
  ) as ledgers(label,stage,meta,expected)
  union all
  select label,stage,marker||jsonb_build_object('order_notices',entries),expected from (values
    ('saved order','held',submitted,null::text),
    ('saved proof','proof',published,null),
    ('saved payment','paid',processed,null),
    ('later refund','refunded',processed,null),
    ('missing submission','held',submitted-'confirmation','customer_confirmation_review'),
    ('missing prior stage','proof',published-'confirmation','customer_confirmation_review'),
    ('missing proof notice','proof',submitted,'customer_proof_review'),
    ('missing payment notice','paid',published,'customer_payment_review'),
    ('captured awaiting processing','settling',published,'customer_payment_review'),
    ('premature payment notice','settling',processed,'customer_payment_review'),
    ('proof before publication','held',published,'customer_proof_review'),
    ('payment before capture','proof',processed,'customer_payment_review'),
    ('confirmation pending','held',submitted||jsonb_build_object('confirmation',waiting),'customer_confirmation_pending'),
    ('proof pending','proof',submitted||jsonb_build_object('proof',waiting),'customer_proof_pending'),
    ('payment pending','paid',published||jsonb_build_object('payment',payment_stamp||'{"state":"pending"}'),'customer_payment_pending'),
    ('uncertain claim','proof',submitted||jsonb_build_object('proof',uncertain),'customer_proof_review'),
    ('uncertain outcome','paid',published||jsonb_build_object('payment',payment_stamp||'{"state":"review"}'),'customer_payment_review'),
    ('independent notices','paid',jsonb_build_object('version',1,'confirmation',review,'proof',uncertain,
        'payment',payment_stamp||'{"state":"pending"}'),'customer_confirmation_review,customer_payment_pending,customer_proof_review'),
    ('orphaned PDF','bad_file',published,'customer_proof_review'),
    ('missing owner','orphan',submitted,'customer_confirmation_review'),
    ('old receipt','held',submitted||jsonb_build_object('confirmation',accepted||jsonb_build_object('at',before_text)),'customer_confirmation_review'),
    ('pre-capture receipt','paid',published||jsonb_build_object('payment',accepted),'customer_payment_review'),
    ('proof after approval','paid',processed||jsonb_build_object('proof',payment_stamp),'customer_proof_review'),
    ('confirmation at capture','paid',processed||jsonb_build_object('confirmation',payment_stamp),'customer_confirmation_review'),
    ('receipt array','proof',published||'{"proof":["accepted"]}','customer_proof_review'),
    ('malformed outcome','held',submitted||jsonb_build_object('confirmation',accepted||'{"state":true}'),'customer_confirmation_review'),
    ('missing outcome','held',submitted||jsonb_build_object('confirmation',accepted-'state'),'customer_confirmation_review'),
    ('unknown outcome','held',submitted||jsonb_build_object('confirmation',accepted||'{"state":"delivered"}'),'customer_confirmation_review'),
    ('null stage','held',submitted||'{"confirmation":null}','customer_confirmation_review'),
    ('bad stamp','held',submitted||'{"confirmation":false}','customer_confirmation_review'),
    ('no time','held',submitted||jsonb_build_object('confirmation',accepted-'at'),'customer_confirmation_review'),
    ('extra stamp key','held',submitted||jsonb_build_object('confirmation',accepted||'{"recipient":"fake@example.test"}'),'customer_confirmation_review')
  ) as stages(label,stage,entries,expected)
  union all
  select 'bad time','held',marker||jsonb_build_object('order_notices',
      submitted||jsonb_build_object('confirmation',accepted||jsonb_build_object('at',bad_time))),
      'customer_confirmation_review'
    from unnest(array['infinity','2026-02-30T00:00:00.000Z','2026-14-01T00:00:00.000Z',
      replace(submission_text,'Z','+00:00'),replace(submission_text,'Z','001Z'),later_text]) as stamps(bad_time)
  loop
    update public.orders set
      status=(case when example.stage in ('paid','refunded') then 'processing' else 'submitted' end)::public.order_status,
      payment_status=case when example.stage='refunded' then 'refunded'
        when example.stage in ('paid','settling') then 'captured' else 'authorized' end,
      created_by=case when example.stage<>'orphan' then own end,
      proof_urls=case when example.stage in ('proof','bad_file','paid','settling','refunded')
        then jsonb_build_array(own||'/proofs/order-'||test_order||'-'||repeat('b',64)||'.pdf') end,
      metadata=example.meta||case when example.stage in ('proof','paid','settling','refunded')
        then jsonb_build_object('proof_sha256',repeat('b',64)) else '{}'::jsonb end,
      proof_approved_by=case when example.stage in ('paid','settling','refunded') then own end,
      proof_approved_at=case when example.stage in ('paid','settling','refunded') then capture-interval '1 minute' end,
      captured_at=case when example.stage in ('paid','settling','refunded') then capture+interval '100 microseconds' end,
      amount_captured=case when example.stage in ('paid','settling','refunded') then 10 end,
      amount_refunded=case when example.stage='refunded' then 10 end
      from cases where id=test_order;
    select string_agg(issue,',' order by issue) into actual from findings
      where reference=test_order and issue like 'customer_%';
    if actual is distinct from example.expected
      then raise exception 'Incorrect notice classification for %',example.label; end if;
    if exists(select from findings f,cases where reference=test_order and issue like 'customer_%' and
       (to_jsonb(f)::text like '%'||own||'%' or to_jsonb(f)::text like '%'||revision||'%'
        or to_jsonb(f)::text like '%example.test%' or to_jsonb(f)::text like '%/proofs/%'
        or recovery not like '%Do not resend%' or severity<>'urgent' or response not like '%15 minutes%30 minutes%'))
      then raise exception 'Notice report exposed private fields or missed the recovery hold'; end if;
    if example.stage in ('paid','settling') and not exists(select from findings
      where reference=test_order and issue='paid_without_acceptance')
      then raise exception 'Notification state cleared a printer alert'; end if;
    notice_count := notice_count+1;
  end loop;
  -- Observe repeated reads and rotating revisions on the same original order.
  -- Acknowledging a transport request must not clear the independent proof cutoff.
  insert into public.checkout_attempts(draft_id,owner_id,order_id,quote_revision,amount_cents,capture_before)
    select gen_random_uuid(),own,test_order,repeat('a',64),1000,expiry from cases;
  for example in select * from (values
    ('pending',waiting,'customer_proof_pending'),
    ('claimed',uncertain,'customer_proof_review'),
    ('accepted',accepted,null)
  ) as observations(label,entry,expected) loop
    revision := gen_random_uuid();
    update public.orders set
      proof_urls=jsonb_build_array(own||'/proofs/order-'||test_order||'-'||repeat('b',64)||'.pdf'),
      metadata=jsonb_build_object('proof_sha256',repeat('b',64),'notice_revision',revision,
        'capture_before',to_char(expiry at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'order_notices',submitted||jsonb_build_object('proof',example.entry))
      from cases where id=test_order;
    for pass in 1..2 loop
      select string_agg(issue,',' order by issue) into actual from findings
        where reference=test_order and issue like 'customer_%';
      if actual is distinct from example.expected
        or exists(select from findings where reference=test_order and issue like 'customer_%'
          and (since is distinct from submission or hold_expires is distinct from expiry or severity<>'urgent'))
        or not exists(select from findings where reference=test_order and issue='proof_cutoff_soon'
          and severity='urgent' and hold_expires=expiry)
        or not exists(select from public.orders where id=test_order and metadata->>'notice_revision'=revision::text
          and metadata#>'{order_notices,proof}'=example.entry)
        then raise exception 'Notice replay changed the original record or cutoff for %',example.label; end if;
    end loop;
    notice_count := notice_count+1;
  end loop;
  if notice_count<52 then raise exception 'Incomplete customer notice matrix'; end if;
  update incident_check_result set scenarios=scenarios+notice_count;
end $$;
select 'Incident matrix passed '||scenarios||' scenarios' from incident_check_result;
rollback;
'@
($setup, $report, $checks) -join [Environment]::NewLine |
  docker exec -i supabase_db_yls psql -X -U postgres -d postgres -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw 'Local alert check failed' }
