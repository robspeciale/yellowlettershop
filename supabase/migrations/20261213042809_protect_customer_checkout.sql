-- Keep prior orders and assets. A duplicate authorization aborts the migration.
begin;

create unique index if not exists orders_unique_stripe_payment_intent
  on public.orders (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

alter type public.dispatch_status add value if not exists 'sending' before 'sent';

insert into storage.buckets (id, name, public)
values ('design-previews', 'design-previews', false)
on conflict (id) do update set public = false;

-- Server routes verify ownership before writing these records.
revoke all on public.orders, public.accuzip_validation_jobs, public.order_dispatches,
  public.pricing_config from public, anon, authenticated;
grant select on public.orders, public.accuzip_validation_jobs to authenticated;
grant all on public.orders, public.accuzip_validation_jobs, public.order_dispatches,
  public.pricing_config to service_role;
alter table public.pricing_config enable row level security;
create policy pricing_read_active_public on public.pricing_config for select
  to anon, authenticated using (is_public and is_active);
grant select on public.pricing_config to anon, authenticated;

drop policy if exists "Users can manage own orders" on public.orders;
drop policy if exists "Users can manage their own orders" on public.orders;
create policy customer_read_orders on public.orders for select to authenticated
  using (created_by = (select auth.uid()));
drop policy if exists accuzip_jobs_owner_all on public.accuzip_validation_jobs;
create policy customer_read_validation on public.accuzip_validation_jobs for select to authenticated
  using (user_id = (select auth.uid()));

-- Never allow a profile edit to redirect a saved card to another account.
create or replace function public.protect_checkout_profile()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and (
    (tg_op = 'INSERT' and (new.stripe_customer_id is not null or new.role <> 'user' or new.team_id is not null))
    or (tg_op = 'UPDATE' and (
      new.stripe_customer_id is distinct from old.stripe_customer_id
      or new.role is distinct from old.role or new.team_id is distinct from old.team_id
    ))
  ) then
    raise exception 'Use an authorized server operation' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.protect_checkout_profile() from public, anon, authenticated;
create trigger protect_checkout_profile before insert or update on public.user_profiles
  for each row execute function public.protect_checkout_profile();

-- Both historical triggers call the same incremental counter. Keep one.
drop trigger if exists update_mailing_list_record_count_trigger on public.mailing_list_records;
update public.mailing_lists l set record_count = c.n
from (
  select ml.id, count(r.id)::int as n
  from public.mailing_lists ml left join public.mailing_list_records r on r.mailing_list_id = ml.id
  group by ml.id
) c
where l.id = c.id and l.record_count is distinct from c.n;

commit;
