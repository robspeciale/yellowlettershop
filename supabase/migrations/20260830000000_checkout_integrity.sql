-- Checkout evidence must be server-owned. This migration changes no rates,
-- recipients, payment amounts, or existing validation results.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.accuzip_validation_jobs
  add column if not exists checkout_version integer,
  add column if not exists source_kind text,
  add column if not exists source_list_id uuid,
  add column if not exists source_digest text,
  add column if not exists validation_mode text;

-- NULL is deliberate: older jobs were client-writable and cannot be trusted.
-- No foreign key on source_list_id: deleting a list must not erase provenance.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.accuzip_validation_jobs'::regclass
      and conname = 'accuzip_jobs_checkout_source_check'
  ) then
    alter table public.accuzip_validation_jobs
      add constraint accuzip_jobs_checkout_source_check check (
        case
          when checkout_version is null then
            source_kind is null and source_list_id is null
            and source_digest is null and validation_mode is null
          when checkout_version = 1 then
            source_kind is not null and source_kind in ('saved_list', 'inline')
            and source_digest is not null and source_digest ~ '^[0-9a-f]{64}$'
            and validation_mode is not null and validation_mode in ('live', 'skipped_dev')
            and (
              (source_kind = 'saved_list' and source_list_id is not null)
              or (source_kind = 'inline' and source_list_id is null)
            )
          else false
        end
      );
  end if;
end;
$$;

alter table public.orders add column if not exists checkout_version integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_checkout_version_check'
  ) then
    alter table public.orders add constraint orders_checkout_version_check check (
      checkout_version is null or (
        checkout_version = 1
        and stripe_payment_intent_id is not null
        and btrim(stripe_payment_intent_id) <> ''
        -- The legacy campaign FK cascades deletes. New receipts do not use it.
        and campaign_id is null
      )
    );
  end if;
end;
$$;

-- Existing duplicate legacy intents do not prevent this index from applying.
create unique index if not exists orders_checkout_v1_payment_intent_unique
  on public.orders (stripe_payment_intent_id)
  where checkout_version = 1;

comment on column public.orders.checkout_version is
  'NULL: legacy order. 1: server-priced order with protected metadata.checkout recipient snapshot.';
comment on column public.accuzip_validation_jobs.checkout_version is
  'NULL: untrusted legacy validation. 1: server-owned validation with source provenance.';

-- PostgreSQL table-level REVOKE also removes corresponding column privileges.
-- PUBLIC must be included because its grants apply to every API role.
revoke all privileges on table public.pricing_config,
  public.accuzip_validation_jobs, public.orders
  from public, anon, authenticated;

grant select on table public.pricing_config to anon, authenticated;
grant select on table public.accuzip_validation_jobs, public.orders to authenticated;
grant select, insert, update, delete on table public.pricing_config,
  public.accuzip_validation_jobs, public.orders to service_role;

alter table public.pricing_config enable row level security;
alter table public.accuzip_validation_jobs enable row level security;
alter table public.orders enable row level security;

drop policy if exists "checkout_public_pricing_read" on public.pricing_config;
create policy "checkout_public_pricing_read" on public.pricing_config
  for select to anon, authenticated
  using (is_public is true and is_active is true);

drop policy if exists "accuzip_jobs_owner_all" on public.accuzip_validation_jobs;
drop policy if exists "checkout_validation_owner_read" on public.accuzip_validation_jobs;
create policy "checkout_validation_owner_read" on public.accuzip_validation_jobs
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "users view own orders" on public.orders;
drop policy if exists "Users can manage own orders" on public.orders;
drop policy if exists "Users can manage their own orders" on public.orders;
drop policy if exists "checkout_orders_owner_read" on public.orders;
create policy "checkout_orders_owner_read" on public.orders
  for select to authenticated using (created_by = (select auth.uid()));

-- Admin and mailing-list authority depends on these profiles. An owner must
-- not grant themselves a role, a team, a Stripe customer, or billing credit.
-- An allowlist also protects hosted-only and future privileged columns.
revoke all privileges on table public.user_profiles from public, anon, authenticated;
grant select on table public.user_profiles to authenticated;
grant insert (
  user_id, first_name, last_name, full_name, phone, bio, company_name, job_title,
  street_address, city, state, zip_code, country, avatar_url, timezone, settings,
  email_notifications, sms_notifications, marketing_emails
) on public.user_profiles to authenticated;
grant update (
  first_name, last_name, full_name, phone, bio, company_name, job_title,
  street_address, city, state, zip_code, country, avatar_url, timezone, settings,
  email_notifications, sms_notifications, marketing_emails
) on public.user_profiles to authenticated;
grant select, insert, update, delete on table public.user_profiles to service_role;
alter table public.user_profiles enable row level security;
-- Keep owner RLS from the baseline. The auth signup trigger and team RPCs
-- retain their existing SECURITY DEFINER rights; no new privileged RPC exists.

commit;
