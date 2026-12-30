-- Private, opt-in fulfillment route. No public RPC, customer columns, live
-- enrollment, data backfill, dispatch, payment or permission changes.
create schema yls_batch;
revoke all on schema yls_batch from public, anon, authenticated, service_role;

create table yls_batch.staff (
  actor uuid primary key references auth.users(id),
  label text unique not null check (length(label) between 1 and 80),
  enabled boolean not null default false
);
create table yls_batch.batch_plans (
  id uuid primary key,
  reviewed_at timestamptz not null default clock_timestamp(),
  -- Immutable server selection, including independent qualification and costing.
  snapshot text not null check (length(snapshot)=64),
  choice text not null,
  runs jsonb not null check (jsonb_typeof(runs)='array' and jsonb_array_length(runs)>0),
  versions jsonb not null check(jsonb_typeof(versions)='object'),
  contribution_cents bigint not null,
  label text not null
);
create table yls_batch.batch_reservations (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null unique references yls_batch.batch_plans,
  owner_id uuid not null references yls_batch.staff,
  state text not null default 'reserved' check(state in ('reserved','held','dissolved')),
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default clock_timestamp()
);
create index batch_owner on yls_batch.batch_reservations(owner_id,state);
create table yls_batch.batch_runs (
  reservation_id uuid not null references yls_batch.batch_reservations,
  run_no integer not null check(run_no>0),
  members uuid[] not null check(cardinality(members)>0),
  pieces integer not null check(pieces>0),
  primary key (reservation_id,run_no)
);
-- A single row for the order's entire lifetime, including Economy waiting.
-- No lease expiry. Dissolution keeps the batch route and advances the version.
create table yls_batch.order_assignments (
  order_id uuid primary key references public.orders(id),
  owner_id uuid not null references auth.users(id),
  label text unique not null,
  reservation_id uuid,
  run_no integer,
  version integer not null default 1 check(version>0),
  production_key text not null,
  final_count integer not null check(final_count>0),
  evidence jsonb not null,
  validated_at timestamptz not null,
  release_by timestamptz,
  commitment text not null default 'none' check(commitment in ('none','uncertain','committed')),
  foreign key (reservation_id,run_no) references yls_batch.batch_runs match full
);
create index batch_members on yls_batch.order_assignments(reservation_id,run_no);
create table yls_batch.batch_events (
  seq bigint generated always as identity primary key,
  operation_id uuid unique not null,
  actor uuid not null references yls_batch.staff,
  reservation_id uuid not null references yls_batch.batch_reservations,
  request jsonb not null,
  receipt jsonb not null,
  occurred_at timestamptz not null default clock_timestamp()
);
create index batch_history on yls_batch.batch_events(reservation_id,seq);
-- Redacted read model only. Independent checkpoint records authorize recovery.
create table yls_batch.batch_recovery_reviews (
  incident uuid not null, ordinal integer not null,
  milestone text not null, reviewer text not null, occurred_at timestamptz not null,
  primary key (incident,ordinal)
);

create function yls_batch.authorize(who uuid) returns text
language plpgsql set search_path = '' as $$
declare result text;
begin
  select s.label into result from yls_batch.staff s join public.user_profiles u on u.user_id=s.actor
    where s.actor=who and s.enabled and u.role in ('admin','super_admin') for share of s,u;
  if result is null then raise insufficient_privilege; end if;
  return result;
end $$;

-- Both existing dispatch entry points insert order_dispatches. Serialize even
-- the first claim on the parent order, when no assignment row exists yet.
create function yls_batch.route_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The query after the parent lock must see the previous writer's commit.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='YB409', message='Refresh fulfillment session';
  end if;
  if tg_op='UPDATE' and new.order_id is distinct from old.order_id then
    raise exception using errcode='YB409', message='Cannot change fulfillment identity';
  end if;
  perform 1 from public.orders where id=new.order_id for update;
  if tg_table_schema='public' then
    if exists(select from yls_batch.order_assignments where order_id=new.order_id) then
      raise exception using errcode='YB409', message='Reserved for batch review';
    end if;
  elsif exists(select from public.order_dispatches where order_id=new.order_id) then
    -- A failed individual dispatch can still be ambiguous.
    raise exception using errcode='YB409', message='Reconcile prior dispatch';
  end if;
  return new;
end $$;
create trigger guard_individual_route before insert or update on public.order_dispatches
  for each row execute function yls_batch.route_guard();
create trigger guard_batch_route before insert or update of order_id on yls_batch.order_assignments
  for each row execute function yls_batch.route_guard();

create function yls_batch.immutable() returns trigger language plpgsql set search_path='' as $$
begin
  raise exception using errcode='YB409', message='Immutable batch record';
end $$;
do $$
declare t text;
begin
  foreach t in array array['staff','batch_plans','batch_reservations','batch_runs','order_assignments',
                            'batch_events','batch_recovery_reviews'] loop
    execute format('alter table yls_batch.%I enable row level security',t);
    if t in ('batch_plans','batch_runs','batch_events','batch_recovery_reviews') then
      execute format('create trigger preserve before update or delete on yls_batch.%I for each row execute function yls_batch.immutable()',t);
    end if;
  end loop;
end $$;
create trigger preserve_order_route before delete on yls_batch.order_assignments
  for each row execute function yls_batch.immutable();

-- Eligibility is checked under locks at acceptance and again before any
-- downstream decision. No external calls inside the transaction.
create function yls_batch.production_key(o public.orders) returns text
language sql stable set search_path='' set timezone='UTC' as $$
  select encode(sha256(convert_to(jsonb_build_array(o.created_by,o.record_count,o.proof_urls,o.metadata,
    o.mail_piece_id,o.campaign_id,o.vendor_assignments,o.expected_delivery_date,o.cost_per_piece,
    o.amount_authorized,o.refunded_at,o.shipped_at,o.delivered_at,o.tracking_numbers,
    o.total_cost,o.mail_class,o.postage_type,o.proof_approved_by,o.proof_approved_at,
    o.stripe_payment_intent_id,o.amount_captured,o.captured_at)::text,'UTF8')),'hex')
$$;

create function yls_batch.eligible(item uuid) returns boolean
language sql volatile set search_path='' as $$
  select exists(
    select 1 from public.orders o join yls_batch.order_assignments a on a.order_id=o.id
      join public.checkout_attempts c on c.order_id=o.id
    where o.id=item and a.owner_id=o.created_by and o.proof_approved_by=o.created_by
      and o.status='processing' and o.payment_status='captured' and o.amount_captured=o.total_cost
      and o.total_cost>0 and coalesce(o.amount_refunded,0)=0 and o.vendor_order_id is null
      and o.vendor_assignments is null and o.refunded_at is null and o.shipped_at is null
      and o.delivered_at is null and o.tracking_numbers is null
      and o.amount_authorized=o.total_cost
      and o.proof_urls=jsonb_build_array(o.created_by::text||'/proofs/order-'||o.id::text||'-'||(o.metadata->>'proof_sha256')||'.pdf')
      and o.metadata->>'proof_sha256' ~ '^[0-9a-f]{64}$'
      and c.intent_id=o.stripe_payment_intent_id and c.decision='capture' and c.owner_id=o.created_by
      and c.amount_cents=round(o.amount_captured*100) and c.charge_id=o.metadata->>'charge_id'
      and c.quote_revision=o.metadata#>>'{pricing_inputs,quoteRevision}'
      and c.quote_revision=o.metadata#>>'{order_state,payment,quoteRevision}'
      and c.intent_id=o.metadata#>>'{order_state,payment,paymentIntentId}'
      and o.metadata#>'{order_state,payment,livemode}'='false'::jsonb
      and c.id::text=o.metadata->>'attempt_id' and c.capture_before=(o.metadata->>'capture_before')::timestamptz
      and o.proof_approved_at<=o.captured_at and o.proof_approved_at<c.capture_before-interval '4 hours'
      and c.decided_at<c.capture_before-interval '4 hours'
      and c.decided_at<=o.captured_at and o.captured_at<c.capture_before and o.captured_at<=clock_timestamp()
      and o.record_count=a.final_count and a.commitment='none'
      and a.production_key=yls_batch.production_key(o)
      and a.validated_at<=clock_timestamp() and a.validated_at>clock_timestamp()-interval '24 hours'
      and (a.release_by is null or a.release_by>clock_timestamp())
      and a.evidence @> '{"mapping":true,"qualified":true,"compatible":true,"exclusionsClear":true,"proof":true,"paymentClear":true,"supplierClear":true}'
      and not exists(select from public.refund_operations f where f.order_id=item and f.status in ('reserved','pending','succeeded'))
      and not exists(select from public.order_dispatches d where d.order_id=item)
  )
$$;

create function yls_batch.members(groups jsonb) returns table(item uuid,run integer)
language sql immutable set search_path='' as $$
  select id::uuid,n::int from jsonb_array_elements(groups) with ordinality g(v,n)
  cross join lateral jsonb_array_elements_text(v->'orders') m(id)
$$;

create function yls_batch.versions(groups jsonb) returns jsonb
language sql stable set search_path='' set timezone='UTC' as $$
  select jsonb_object_agg(a.order_id, jsonb_build_array(a.version,a.production_key,a.final_count,
    a.evidence,a.validated_at,a.release_by,encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex')))
    from yls_batch.members(groups) m
    join yls_batch.order_assignments a on a.order_id=m.item
    join public.checkout_attempts c on c.order_id=m.item
$$;

-- A recommendation can leave ready orders waiting. They affect the initial
-- comparison, but a later change to them cannot undo a different accepted run.
create function yls_batch.scope(reviewed jsonb) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_array(jsonb_build_object('orders',jsonb_agg(id order by id)))
    from jsonb_object_keys(reviewed) id
$$;

create function yls_batch.current_plan(p yls_batch.batch_plans, selected uuid)
returns boolean language sql volatile set search_path='' as $$
  select (select count(*) from yls_batch.members(p.runs))>0
    and (select bool_and(p.versions->v.key is not distinct from v.value)
           from jsonb_each(yls_batch.versions(p.runs)) v) is true
    and (selected is not null or (
      p.versions=yls_batch.versions(yls_batch.scope(p.versions))
      and not exists(select from yls_batch.members(yls_batch.scope(p.versions)) w
        left join yls_batch.order_assignments a on a.order_id=w.item
        where a.reservation_id is not null or not yls_batch.eligible(w.item))
    ))
    and not exists(select from yls_batch.members(p.runs) m
      left join yls_batch.order_assignments a on a.order_id=m.item
      where a.reservation_id is distinct from selected or not yls_batch.eligible(m.item)
        or (selected is not null and a.run_no is distinct from m.run))
    and not exists(select from jsonb_array_elements(p.runs) g where
      (g->>'pieces')::int is distinct from (select sum(final_count) from yls_batch.order_assignments
        where order_id in (select value::uuid from jsonb_array_elements_text(g->'orders'))))
$$;

create function yls_batch.apply(who uuid, cmd jsonb, lookup_only boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare
  action text := cmd->>'action';
  op uuid := (cmd->>'operationId')::uuid;
  p yls_batch.batch_plans;
  r yls_batch.batch_reservations;
  previous yls_batch.batch_events;
  members uuid[];
  reviewed uuid[];
  target uuid;
  answer jsonb;
  total integer;
begin
  perform yls_batch.authorize(who);
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception using errcode='YB409', message='Refresh reservation session';
  end if;
  if op is null or action is null or action not in ('reserve','transfer','dissolve')
      or coalesce(length(btrim(cmd->>'reason')),0) not between 1 and 300 then
    raise exception using errcode='YB409',message='Invalid decision';
  end if;
  -- Only the actor and the exact request can recover a lost reply.
  select * into previous from yls_batch.batch_events where operation_id=op;
  if found then
    if previous.actor=who and previous.request=cmd then return previous.receipt; end if;
    raise exception using errcode='YB409',message='Operation mismatch';
  end if;
  if lookup_only is not false then raise exception using errcode='YB404',message='Review missing receipt'; end if;
  if action='reserve' then
    select * into p from yls_batch.batch_plans where id=(cmd->>'planId')::uuid;
  else
    select * into r from yls_batch.batch_reservations where id=(cmd->>'reservationId')::uuid for update;
    if r.state is distinct from 'reserved' or r.version is distinct from (cmd->>'version')::int then
      raise exception using errcode='YB409',message='Refresh reservation';
    end if;
    select * into p from yls_batch.batch_plans where id=r.plan_id;
  end if;
  select array_agg(distinct m.item order by m.item),count(*) into members,total from yls_batch.members(p.runs) m;
  if total=0 or total<>cardinality(members) or array_position(members,null) is not null then
    raise exception using errcode='YB409',message='Invalid selection';
  end if;
  select array_agg(distinct ref order by ref) into reviewed from (
    select unnest(members) ref union all
    select item from yls_batch.members(yls_batch.scope(p.versions)) where action='reserve'
  ) scope;
  perform 1 from public.orders where id=any(reviewed) order by id for update;
  perform 1 from public.checkout_attempts where order_id=any(reviewed) order by order_id for update;
  perform 1 from yls_batch.order_assignments where order_id=any(reviewed) order by order_id for update;
  perform 1 from public.refund_operations where order_id=any(reviewed) order by order_id,id for update;
  if yls_batch.current_plan(p,r.id) is not true then
    raise exception using errcode='YB409',message='Refresh plan or resolve hold';
  end if;
  if action='reserve' then
    insert into yls_batch.batch_reservations(plan_id,owner_id) values(p.id,who) returning * into r;
    insert into yls_batch.batch_runs(reservation_id,run_no,members,pieces)
      select r.id,n,array(select value::uuid from jsonb_array_elements_text(g->'orders')),(g->>'pieces')::integer
      from jsonb_array_elements(p.runs) with ordinality t(g,n);
    update yls_batch.order_assignments a set reservation_id=r.id,run_no=m.run
      from yls_batch.members(p.runs) m where a.order_id=m.item and a.reservation_id is null;
    if (select count(*) from yls_batch.order_assignments where reservation_id=r.id)<>total then
      raise exception using errcode='YB409',message='Incomplete assignment';
    end if;
  else
    if action='transfer' then
      -- The two-person rehearsal has exactly one other eligible assignee.
      select actor into strict target from yls_batch.staff where enabled and actor<>r.owner_id;
      perform yls_batch.authorize(target);
    else
      update yls_batch.order_assignments set reservation_id=null,run_no=null,version=version+1
        where reservation_id=r.id;
      -- Only the just-rechecked selection can be offered again. Old tabs keep
      -- their old plan ID and cannot reacquire a dissolved reservation.
      insert into yls_batch.batch_plans(id,snapshot,choice,runs,versions,contribution_cents,label)
        select gen_random_uuid(),p.snapshot,p.choice,p.runs,yls_batch.versions(p.runs),p.contribution_cents,p.label
        where not exists(select from jsonb_object_keys(p.versions) k where k::uuid<>all(members));
    end if;
    update yls_batch.batch_reservations set version=version+1,owner_id=coalesce(target,owner_id),
      state=case when action='dissolve' then 'dissolved' else state end where id=r.id returning * into r;
  end if;
  answer=jsonb_build_object('reservationId',r.id,'owner',r.owner_id,'state',r.state,'version',r.version,
    'planId',p.id,'snapshot',p.snapshot,'orders',members,'runs',p.runs);
  insert into yls_batch.batch_events(operation_id,actor,reservation_id,request,receipt)
    values(op,who,r.id,cmd,answer);
  return answer;
end $$;

-- No Data API grants, including on helper functions created with default privileges.
revoke all on all tables in schema yls_batch from public, anon, authenticated, service_role;
revoke all on all sequences in schema yls_batch from public, anon, authenticated, service_role;
revoke all on all functions in schema yls_batch from public, anon, authenticated, service_role;
