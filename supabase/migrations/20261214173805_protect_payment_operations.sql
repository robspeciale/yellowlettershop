-- Server-owned payment state survives failed checkout and provider replies.
-- Keep this ledger on rollback. Reconcile outstanding operations before re-enabling checkout.
create table public.checkout_attempts (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null unique,
  owner_id uuid not null,
  quote_revision text not null check(length(quote_revision) = 64),
  amount_cents bigint not null check(amount_cents > 0),
  intent_id text unique,
  order_id uuid unique,
  capture_before timestamptz,
  decision text check(decision in ('capture','release')),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index checkout_attempts_owner on public.checkout_attempts(owner_id);
create table public.refund_operations (
  id uuid primary key,
  order_id uuid not null references public.orders(id),
  intent_id text not null,
  actor_id uuid not null,
  amount_cents bigint not null check(amount_cents > 0),
  staff_note text check(length(staff_note) <= 500),
  provider_id text unique,
  status text not null default 'reserved' check(status in ('reserved','pending','succeeded','failed','canceled')),
  created_at timestamptz not null default now()
);
create index refund_operations_order on public.refund_operations(order_id,status);
alter table public.checkout_attempts enable row level security;
alter table public.refund_operations enable row level security;
revoke all on public.checkout_attempts, public.refund_operations from public, anon, authenticated;
grant select,insert,update on public.checkout_attempts, public.refund_operations to service_role;

-- Serialize reservations and final cumulative totals on the same order.
create function public.guard_order_refund() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  target public.orders%rowtype;
  remaining bigint;
  reserved bigint;
begin
  select * into strict target from public.orders where id = new.order_id for update;
  if target.stripe_payment_intent_id is distinct from new.intent_id or
      target.payment_status is distinct from 'captured' or target.amount_captured is null then
    raise exception 'Cannot refund unmatched payment';
  end if;
  remaining := round((target.amount_captured - coalesce(target.amount_refunded,0)) * 100);
  if tg_op = 'INSERT' then
    if new.status <> 'reserved' or new.provider_id is not null then raise exception 'Reservation required'; end if;
    select coalesce(sum(amount_cents),0) into reserved from public.refund_operations
      where order_id = new.order_id and status in ('reserved','pending');
    if reserved + new.amount_cents > remaining then raise exception 'Refund exceeds remaining balance'; end if;
  else
    if (old.id,old.order_id,old.intent_id,old.amount_cents,old.actor_id) is distinct from
       (new.id,new.order_id,new.intent_id,new.amount_cents,new.actor_id)
       or old.status not in ('reserved','pending') or new.status = 'reserved' or new.provider_id is null
       or (old.provider_id is not null and new.provider_id <> old.provider_id) then
      raise exception 'Refund needs reconciliation';
    end if;
    if new.status = 'succeeded' then
      if new.amount_cents > remaining then raise exception 'Refund needs reconciliation'; end if;
      update public.orders set amount_refunded = coalesce(amount_refunded,0) + new.amount_cents / 100.0,
        refunded_at = now(), payment_status = case when new.amount_cents = remaining then 'refunded' else 'captured' end
        where id = new.order_id;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_order_refund() from public, anon, authenticated;
grant execute on function public.guard_order_refund() to service_role;
create trigger check_order_refunds before insert or update on public.refund_operations
  for each row execute function public.guard_order_refund();
