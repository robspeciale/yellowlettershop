-- Only for order-review-db.mjs. The runner starts one transaction and inserts
-- the named CREATE TABLE statements from the repository, without grants or policies.
do $$
begin
  if current_user <> 'fictional_incidents' or inet_server_port() is not null
    or current_setting('listen_addresses') <> '' or current_setting('unix_socket_directories') <> ''
    or to_regnamespace('auth') is not null or to_regclass('public.orders') is not null then
    raise exception 'Expected an isolated, empty incident test database';
  end if;
end $$;

create schema auth;
create table auth.users(id uuid primary key);
create table public.vendors(id uuid primary key);
insert into public.vendors values (gen_random_uuid());
create type public.order_status as enum ('draft','submitted','processing','shipped','completed','failed','cancelled');
create type public.campaign_status as enum ('draft','scheduled','sending','sent','archived');
create type public.dispatch_status as enum ('sending','sent','accepted','in_production','shipped','delivered','failed');

-- include table campaigns
-- include table orders
alter table public.campaigns add primary key (id);
alter table public.orders add primary key (id), add column captured_at timestamptz, add column amount_refunded numeric(10,2);
-- include table order_dispatches
create unique index uq_order_dispatches_live on public.order_dispatches(order_id) where status <> 'failed';
-- include table vendor_status_callbacks
-- include table webhook_events
-- include table accuzip_validation_jobs
-- include table validation_receipts
-- include table checkout_attempts
-- include table refund_operations
