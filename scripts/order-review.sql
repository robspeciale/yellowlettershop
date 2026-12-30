-- P0.8 internal triage. Run as the local database operator. This query only reads.
-- Use internal IDs for investigation. Never resubmit, refund or dispatch from this report.
-- The owner closes proof approval four hours before hold expiry.
-- Flag the final hour before that cutoff as an early warning.
with ranked_dispatch as (
  -- The customer view compares times to the millisecond. A UUID cannot break a tie.
  select d.*, rank() over (
    partition by order_id order by date_trunc('milliseconds', dispatched_at) desc
  ) as recency
  from public.order_dispatches d
), current_dispatch as (
  select d.*, count(*) over (partition by order_id) > 1 as ambiguous,
    (shipped_at is not null and accepted_at is not null
      and date_trunc('milliseconds',accepted_at) >= date_trunc('milliseconds',dispatched_at)
      and date_trunc('milliseconds',shipped_at) between date_trunc('milliseconds',accepted_at) and date_trunc('milliseconds',now())
      and (status='delivered') = (delivered_at is not null)
      and (delivered_at is null or date_trunc('milliseconds',delivered_at)
        between date_trunc('milliseconds',shipped_at) and date_trunc('milliseconds',now()))) as timeline_matches
  from ranked_dispatch d where recency=1
), order_facts as not materialized (
  -- This checks the published reference only. Staff must verify the actual private file.
  select o.*, (o.created_by is not null and jsonb_typeof(o.metadata->'proof_sha256')='string'
    and o.metadata->>'proof_sha256' ~ '^[a-f0-9]{64}$'
    and o.proof_urls=jsonb_build_array(o.created_by||'/proofs/order-'||o.id||'-'||
      (o.metadata->>'proof_sha256')||'.pdf')) as proof_linked
  from public.orders o
), linked as (
  select o.id, o.payment_status, o.created_at, o.proof_approved_at, o.created_by, o.proof_approved_by,
    a.capture_before, a.decision, a.decided_at,
    (o.status='submitted' and o.captured_at is null and to_jsonb(o)->>'refunded_at' is null
      and coalesce(o.amount_captured,0)=0
      and coalesce(o.amount_refunded,0)=0) as unused_balance,
    o.proof_linked,
    -- Match proofDeadline's UTC formats without casting untrusted metadata.
    -- A corrupt timestamp on one order must not stop the entire report.
    (a.capture_before > timestamptz '1970-01-01 04:00:00+00'
      and a.capture_before < timestamptz '10000-01-01 00:00:00+00'
      and a.capture_before = date_trunc('milliseconds', a.capture_before)
      and regexp_replace(o.metadata->>'capture_before', '[+]00:00$', 'Z') in (
        to_char(a.capture_before at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        case when a.capture_before = date_trunc('second', a.capture_before)
          then to_char(a.capture_before at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') end
      )
    ) as deadline_matches,
    (a.id is not null and a.owner_id = o.created_by
      and o.metadata->>'attempt_id' = a.id::text
      -- Before the charge migration, the missing key keeps the attempt in review.
      and jsonb_typeof(o.metadata->'charge_id')='string'
      and o.metadata->>'charge_id' ~ '^[^[:space:]]+$'
      and to_jsonb(a)->>'charge_id' = o.metadata->>'charge_id'
      and a.intent_id = o.stripe_payment_intent_id
      and o.metadata#>>'{order_state,payment,paymentIntentId}' = a.intent_id
      and jsonb_typeof(o.metadata#>'{order_state,payment,livemode}') = 'boolean'
      and o.metadata#>>'{pricing_inputs,quoteRevision}' = a.quote_revision
      and o.metadata#>>'{order_state,payment,quoteRevision}' = a.quote_revision
      and a.amount_cents = round(100 * o.total_cost)
      and a.amount_cents = round(100 * o.amount_authorized)
      and (o.payment_status <> 'captured' or
        (a.decision = 'capture' and a.amount_cents = round(100 * o.amount_captured)
          and o.captured_at between o.proof_approved_at and now()))
    ) as matched
  from order_facts o
  left join public.checkout_attempts a on a.order_id = o.id
  where o.payment_status in ('authorized','captured')
), active as (
  select l.*,
    (l.decision='capture' and isfinite(l.decided_at) and l.decided_at<=l.proof_approved_at
      and l.proof_linked and l.proof_approved_by=l.created_by and isfinite(l.proof_approved_at)
      and l.proof_approved_at<=now() and l.deadline_matches
      and l.proof_approved_at<l.capture_before-interval '4 hours') as timely_approval
  from linked l
), notice_orders as (
  -- No markers means historical delivery is unknown. A single marker is a broken record.
  select o.id,o.created_at,o.submitted_at,o.captured_at,o.proof_approved_at,n.entries,
    case when o.payment_status='authorized' then a.capture_before end as hold_expires,
    (o.metadata->>'notice_revision' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      and case when jsonb_typeof(n.entries)='object'
        then n.entries - array['confirmation','proof','payment']='{"version":1}'::jsonb else false end) as valid,
    (o.created_by is not null and isfinite(o.submitted_at) and o.status<>'draft') as submitted,
    (o.proof_urls is not null or o.metadata->>'proof_sha256' is not null or o.proof_approved_at is not null
      or o.proof_approved_by is not null) as proof_expected,
    o.proof_linked,
    (o.payment_status in ('captured','refunded') or o.captured_at is not null or o.amount_captured>0
      or o.status in ('processing','shipped','completed')) as payment_expected,
    (o.status in ('processing','shipped','completed') and o.payment_status in ('captured','refunded')
      and o.amount_captured=o.total_cost and o.total_cost>0 and isfinite(o.captured_at)
      and o.proof_linked and o.proof_approved_by=o.created_by
      and o.proof_approved_at between o.submitted_at and o.captured_at) as processed
  from order_facts o
  left join public.checkout_attempts a on a.order_id=o.id and a.owner_id=o.created_by
  cross join lateral (select o.metadata->'order_notices' as entries) n
  where o.metadata ?| array['notice_revision','order_notices']
), notice_stages as (
  -- Only the three fixed stage names may reach the report. Never echo unknown keys or values.
  select o.id,o.created_at,o.hold_expires,s.kind,o.submitted and s.recorded as recorded,
    date_trunc('milliseconds',s.earliest) as earliest,
    date_trunc('milliseconds',case when s.kind='payment' then now()
      else least(o.proof_approved_at,o.captured_at,now()) end) as latest,n.stamp,
    case when n.stamp->>'at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
      and pg_input_is_valid(n.stamp->>'at','timestamptz') then (n.stamp->>'at')::timestamptz end as stamp_at
  from notice_orders o
  cross join lateral (values
    ('confirmation',true,true,o.submitted_at),
    ('proof',o.proof_expected or o.payment_expected,o.proof_linked,o.submitted_at),
    ('payment',o.payment_expected,o.processed,o.captured_at)
  ) s(kind,expected,recorded,earliest)
  cross join lateral (select o.entries->s.kind as stamp) n
  where o.valid and (s.expected or n.stamp is not null)
), notice_results as (
  select n.*,case when n.recorded and n.stamp_at between n.earliest and n.latest
      and n.stamp=jsonb_build_object('state',n.stamp->>'state','at',
        to_char(n.stamp_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    then n.stamp->>'state' end as outcome
  from notice_stages n
), alerts as (
  select s.issue, a.id as reference, a.created_at as since, a.capture_before as hold_expires
  from active a
  cross join lateral (values
    ('payment_match_unknown', a.matched is not true),
    ('hold_deadline_unknown', a.payment_status = 'authorized' and a.capture_before is null),
    ('hold_deadline_mismatch', a.payment_status = 'authorized' and a.capture_before is not null
      and a.deadline_matches is not true),
    ('hold_expired', a.payment_status = 'authorized' and a.capture_before <= now()),
    ('proof_cutoff_passed', a.payment_status = 'authorized' and a.capture_before > now()
      and a.capture_before <= now() + interval '4 hours'),
    ('proof_cutoff_soon', a.payment_status = 'authorized' and a.deadline_matches
      and a.capture_before > now() + interval '4 hours'
      and a.capture_before <= now() + interval '5 hours'),
    ('payment_decision_unresolved', a.payment_status='authorized' and (a.decision is not null or a.decided_at is not null)),
    -- A local reservation establishes neither the customer's decision nor a payment receipt.
    (case when a.matched and a.unused_balance and a.timely_approval then 'capture_confirmation_pending'
       else 'capture_decision_incomplete' end, a.payment_status='authorized' and a.decision='capture'),
    (case when a.matched and a.unused_balance and a.deadline_matches and isfinite(a.decided_at) and a.decided_at<=now()
       and a.proof_approved_at is null and a.proof_approved_by is null
       then 'release_pending' else 'release_conflict' end, a.payment_status='authorized' and a.decision='release'),
    ('decision_missing', a.payment_status='authorized' and a.decision is null
       and (a.decided_at is not null or a.proof_approved_at is not null or a.proof_approved_by is not null)),
    ('proof_missing', a.proof_linked is not true),
    ('proof_publication_stalled', a.payment_status='authorized' and a.unused_balance and a.decision is null and a.decided_at is null
       and a.proof_approved_at is null and a.proof_approved_by is null and a.proof_linked is not true
       and a.deadline_matches and a.capture_before>now() and a.capture_before<=now()+interval '5 hours'),
    ('paid_without_approval', a.payment_status='captured' and a.timely_approval is not true),
    -- No independent production receipt source is available to this report.
    -- Even an accepted proof or a complete-looking package cannot clear this hold.
    ('paid_without_acceptance', a.payment_status = 'captured')
  ) s(issue, flagged)
  where s.flagged
  union all
  select 'customer_notice_invalid',id,created_at,hold_expires from notice_orders where valid is not true
  union all
  -- Acceptance is not delivery. A lost result leaves 'sending' uncertain, never retryable.
  select 'customer_'||kind||case when outcome='pending' then '_pending' else '_review' end,
    id,case when outcome in ('pending','sending','review') then stamp_at else created_at end,hold_expires
  from notice_results where outcome is distinct from 'accepted'
  union all
  select 'checkout_unlinked', a.id, a.created_at, a.capture_before
    from public.checkout_attempts a left join public.orders o on o.id = a.order_id where o.id is null
  union all
  select 'refund_' || status, id, created_at, null from public.refund_operations
    where status in ('reserved','pending')
  union all
  select case when event_type like 'charge.dispute.%' then 'dispute' else 'event_unapplied' end,
    id, created_at, null from public.webhook_events where processed_at is null
  union all
  select 'validation_' || stage, job_id, updated_at, null from public.validation_receipts
    where stage not in ('completed','resolved')
  union all
  -- Original jobs can predate private receipts. Their completion does not prove a charge.
  select 'validation_receipt_missing', j.id, coalesce(j.completed_at,j.created_at), null
  from public.accuzip_validation_jobs j
  where j.status='completed' and j.total_records >= 2
    and j.column_mapping->>'validationMode'='live' and j.column_mapping->>'reusedFrom' is null
    and not exists (
      select from public.validation_receipts r
      where r.job_id=j.id and r.owner_id=j.user_id
        and (r.fingerprint=j.column_mapping->>'fingerprint'
          or (r.stage='resolved' and j.column_mapping->>'fingerprint' is null))
    )
  union all
  select 'validation_repeat_expense', r.job_id, r.created_at, null
  from public.validation_receipts r
  where r.provider_job is not null and exists (
    select from public.validation_receipts prior
    where prior.owner_id = r.owner_id and prior.fingerprint = r.fingerprint
      and prior.provider_job is not null and prior.provider_job <> r.provider_job
      and (prior.created_at,prior.job_id) < (r.created_at,r.job_id)
      and prior.created_at > r.created_at - interval '24 hours'
  )
  union all
  select 'callback_' || coalesce(outcome,'unknown'), id, received_at, null
    from public.vendor_status_callbacks
    where outcome in ('review','error','unmatched','rejected')
  union all
  select 'dispatch_missing', o.id, o.created_at, null
  from public.orders o
  where (o.status in ('shipped','completed') or o.shipped_at is not null or o.delivered_at is not null
    or o.tracking_numbers is not null)
    and not exists (select from current_dispatch d where d.order_id=o.id)
  union all
  -- Match the application's 20-attempt limit and reject a tie at any depth.
  select 'dispatch_ambiguous', order_id, max(updated_at), null
  from ranked_dispatch group by order_id
  having count(*) > 20 or count(distinct recency) <> count(*)
  union all
  -- Apply the same staging rule as consistentAttempts to every earlier record.
  -- A later staging failure cannot resolve an older printer handoff.
  select 'dispatch_prior_unresolved', d.id, d.updated_at, null
  from ranked_dispatch d
  where d.recency>1 and (d.status='failed' and d.package->'safeToRetry'='true'::jsonb
    and d.package->>'retryStage'='file_staging' and d.package->>'reviewHold' is null
    and d.accepted_at is null and d.shipped_at is null and d.delivered_at is null
    and d.tracking_number is null and d.tracking_carrier is null
    and d.package->>'shipmentNotice' is null and d.package->>'supplierJobId' is null
    and d.package->>'apiTest' is null and d.package->>'outcome' is null
    and d.package->>'supplierProofSha256' is null and d.package->>'proofRevision' is null
    and d.package->>'jobType' is null and d.package->>'dueDate' is null
    and d.package->>'trackingCorrection' is null) is not true
  union all
  -- Prefer concrete causes, then broken dates. Even matching local rows
  -- still require independent evidence of the current revision and release.
  select coalesce(s.issue, case when d.status in ('shipped','delivered') and (
      d.timeline_matches is not true
      or date_trunc('milliseconds',o.shipped_at) is distinct from date_trunc('milliseconds',d.shipped_at)
      or date_trunc('milliseconds',o.delivered_at) is distinct from date_trunc('milliseconds',d.delivered_at))
    then 'dispatch_timeline_mismatch' else 'dispatch_production_unverified' end),
    d.id, d.updated_at, null
  from current_dispatch d join public.orders o on o.id=d.order_id
  left join lateral (values
    ('dispatch_' || d.status::text, d.status in ('sending','failed')),
    (case when (o.proof_approved_at is not null or o.payment_status='captured')
      and (d.package->>'reviewHold'='excluded_address' or d.error like '%excluded address%')
      then 'excluded_after_approval' else 'dispatch_review_hold' end,
      d.package->>'reviewHold' is not null or (d.status='failed' and d.error like '%excluded address%'
        and (o.proof_approved_at is not null or o.payment_status='captured'))),
    ('shipment_notice_unresolved', d.status in ('shipped','delivered')
      and d.package->>'shipmentNotice' is distinct from 'sent'),
    ('dispatch_order_mismatch',
      (d.status='shipped' and o.status::text is distinct from 'shipped')
      or (d.status='delivered' and o.status::text is distinct from 'completed')
      or (d.status not in ('shipped','delivered') and o.status::text in ('shipped','completed'))),
    ('dispatch_assignment_mismatch', d.status not in ('failed','sending') and (
      o.vendor_assignments->>'dispatchId' is distinct from d.id::text or
      o.vendor_assignments->>'vendorId' is distinct from d.vendor_id::text)),
    ('tracking_needs_review', (d.package->>'trackingCorrection' is not null
        and d.package#>'{trackingCorrection,pending}' is distinct from 'false'::jsonb)
      or (d.tracking_number is null and d.tracking_carrier is not null)
      or (d.status in ('shipped','delivered') and o.tracking_numbers is distinct from
        case when d.tracking_number is null then null::jsonb else
          jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('number', d.tracking_number, 'carrier', d.tracking_carrier))) end))
  ) s(issue, flagged) on s.flagged
  where s.issue is not null or (not d.ambiguous and d.status in ('sent','accepted','in_production','shipped','delivered'))
  union all
  -- Neither the active order nor its dispatch is an independent mailing receipt.
  select 'campaign_without_mail_evidence', c.id, coalesce(c.sent_at,c.completed_at,c.updated_at), null
  from public.campaigns c
  where c.sent_at is not null or c.completed_at is not null or c.status::text in ('sent','completed','delivered')
), triage as (
  select alerts.*,
    case when issue in ('validation_reserved','validation_uploaded','validation_requested',
                        'validation_confirmed','proof_missing','callback_rejected') and hold_expires is null
         then 'routine' else 'urgent' end as severity
  from alerts
)
-- The incident clock starts at detection. "since" can be the age of an older order.
select issue, reference, since, hold_expires, severity,
  case when severity='urgent' then 'Pause immediately. Acknowledge in 15 minutes. Escalate at 30 minutes.'
       else 'Respond within four business hours.' end as response,
  case
    when issue in ('customer_confirmation_pending','customer_proof_pending','customer_payment_pending')
      then 'A notice was staged. Check its current state privately. Do not resend or repeat an order or payment.'
    when issue like 'customer_%'
      then 'Verify the original notice and receipt privately. Delivery is unverified. Do not resend or repeat an order or payment.'
    when issue='checkout_unlinked' then 'Match the original attempt and order first. Restore checkout link is only for the signed-in owner and an unused matching pair. Never submit another order.'
    when issue in ('capture_decision_incomplete','decision_missing','release_conflict')
      then 'Staff review required. Preserve the decision and verify the original proof, owner, hold and payment. Do not approve, capture, release or print.'
    when issue='capture_confirmation_pending'
      then 'A timely approval is recorded. Check the original capture result before any action. Never repeat an uncertain charge or hand off to the printer.'
    when issue='release_pending'
      then 'Check the original cancellation first. Only resume the same release on the same hold after verification. Never capture or hand off to the printer.'
    when issue='proof_publication_stalled' and hold_expires>now()+interval '4 hours'
      then 'Internal review only. Check rendering, private storage and publication on the original order. Verify the notice separately. Do not extend the hold.'
    when issue='proof_publication_stalled'
      then 'Keep approval and capture paused. Verify the original hold and any release. Never renew the hold to finish a missing proof.'
    when issue='proof_cutoff_soon' then 'Internal review only. Verify the payment, proof and approval eligibility before the four-hour cutoff.'
    when issue in ('proof_cutoff_passed','hold_expired','hold_deadline_unknown','hold_deadline_mismatch')
      then 'Keep capture paused. Review the original hold. Require fresh consent for a new authorization.'
    when issue='excluded_after_approval' then 'Keep printing stopped. Recheck recipient consent, payment and approval.'
    when issue='validation_receipt_missing' then 'Match the original job and statement. Do not upload or download again.'
    when issue like 'validation_%' then 'Check the original validation receipt and provider job before retrying.'
    when issue='proof_missing' then 'Check proof storage and the payment deadline. Preserve approved bytes.'
    when issue='shipment_notice_unresolved' then 'Verify the previous notice and shipment independently. Do not repeat the notice or send another job.'
    when issue in ('paid_without_acceptance','campaign_without_mail_evidence','dispatch_production_unverified')
      then 'Verify the original printer job, revision, approvals, release and mailing receipts independently. Do not send another job.'
    when issue like 'dispatch_%' or issue like 'callback_%' or issue='tracking_needs_review'
      then 'Match the original printer job, revision and quantity. Do not send another job.'
    else 'Match the original payment, order and attempt. Reconcile before any transaction.'
  end as recovery
from triage
order by (severity='urgent') desc, hold_expires nulls last, since nulls first, issue, reference;
