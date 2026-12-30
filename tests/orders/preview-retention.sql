begin;
-- Disposable, empty database only. Inject scripts/proof-preview-review.sql with
-- now() fixed at 2027-05-01T00:00:00Z. Run psql with ON_ERROR_STOP enabled.
set local time zone 'UTC';
create schema if not exists storage;
create table storage.buckets (id text primary key, public boolean);
create table storage.objects (
  id uuid primary key, name text, bucket_id text, version text, owner_id text, owner uuid,
  metadata jsonb, user_metadata jsonb, created_at timestamptz, updated_at timestamptz,
  last_accessed_at timestamptz
);
alter table storage.objects enable row level security;
create table public.order_drafts (
  user_id uuid, order_state jsonb, status text, expires_at timestamptz
);
create temporary table protected_tables (rel text primary key);
insert into protected_tables select unnest(array[
  'orders','saved_designs','system_templates','design_templates','user_assets',
  'order_dispatches','short_link_tracking','change_history','data_snapshots',
  'mail_pieces','campaigns','vendor_status_callbacks','proof_annotations',
  'asset_share_links','background_jobs','webhook_dead_letters','webhook_events','webhook_deliveries'
]);
do $$
declare r text;
begin
  for r in select rel from protected_tables loop
    execute format('create table public.%I (id uuid, payload jsonb)', r);
  end loop;
end $$;

insert into storage.buckets values ('design-previews',false), ('other',false);
-- Only 1 and 2 qualify. Give the twelve originals (21–32) otherwise valid
-- metadata to prove the cutoff itself protects them.
with fixtures as (
  select i, lpad(i::text,12,'0') as suffix,
    case when i >= 21 then timestamptz '2026-12-27 23:14:59Z'
         when i = 3 then timestamptz '2027-04-01 00:00:01Z'
         else timestamptz '2027-04-01 00:00:00Z' end as created
  from generate_series(1,32) s(i)
)
insert into storage.objects
select ('bbbbbbbb-bbbb-4bbb-8bbb-'||suffix)::uuid,
  case when i = 1 then '22222222-2222-4222-8222-222222222222/'
       when i = 4 then 'wrong-account/'
       else '11111111-1111-4111-8111-111111111111/' end ||
  case when i = 2 then 'proofs/' when i = 5 then 'orders/'
       when i = 6 then 'proofs/../' else '' end ||
  case when i = 7 then 'aaaaaaaa-aaaa-1aaa-8aaa-' else 'aaaaaaaa-aaaa-4aaa-8aaa-' end ||
  suffix || case when i = 8 then '.csv' else '.pdf' end,
  case when i = 9 then 'other' else 'design-previews' end,
  case when i <> 10 then 'cccccccc-cccc-4ccc-8ccc-'||suffix end,
  case when i = 11 then '11111111-1111-4111-8111-111111111111' end,
  case when i = 12 then '22222222-2222-4222-8222-222222222222'::uuid end,
  case when i = 13 then null
       when i = 14 then '{"mimetype":"application/pdf","size":42}'::jsonb
       when i = 15 then '{"mimetype":"application/pdf","eTag":"test","size":0}'::jsonb
       else '{"mimetype":"application/pdf","eTag":"test","size":42}'::jsonb end,
  case when i = 16 then null when i = 17 then '{"yls_preview":"official"}'::jsonb
       else '{"yls_preview":"temporary-v1"}'::jsonb end,
  created, case when i = 18 then created + interval '1 second'
                when i = 19 then created - interval '1 second' else created end,
  case when i = 20 then created + interval '1 second' end
from fixtures;

create temporary view preview_report as
-- INCLUDE REVIEW QUERY
;

do $$
declare
  account constant uuid := '11111111-1111-4111-8111-111111111111';
  other_account constant uuid := '33333333-3333-4333-8333-333333333333';
  preview_id constant text := 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';
  checkout constant text := account::text || '/proofs/' || preview_id || '.pdf';
  designer constant text := '22222222-2222-4222-8222-222222222222/aaaaaaaa-aaaa-4aaa-8aaa-000000000001.pdf';
  previous text;
  r text;
begin
  if (select array_agg(name order by name) from preview_report)
      is distinct from array[checkout, designer] then
    raise exception 'Wrong set at the 720-hour boundary or unsafe file included';
  end if;
  select fingerprint into strict previous from preview_report where name = checkout;
  update storage.objects set version = 'dddddddd-dddd-4ddd-8ddd-000000000002' where name = checkout;
  if previous is null or not exists (
    select from preview_report where name = checkout and fingerprint <> previous
  ) then raise exception 'Version change did not invalidate the review'; end if;

  insert into public.order_drafts values (account, '{}', 'active', '2027-05-02T00:00:00Z');
  if (select array_agg(name) from preview_report) is distinct from array[designer] then
    raise exception 'New active draft must protect previews for its own account';
  end if;
  update public.order_drafts set expires_at = null;
  if exists (select from preview_report where name = checkout) then
    raise exception 'Unknown draft expiration must hold the file';
  end if;
  update public.order_drafts set expires_at = '2027-04-30T23:59:59Z';
  if not exists (select from preview_report where name = checkout) then
    raise exception 'Expired unrelated draft incorrectly blocks review';
  end if;
  update public.order_drafts set user_id = other_account,
    order_state = jsonb_build_object('nested', jsonb_build_array(jsonb_build_object(
      'previewUrl','https://example.test/storage/v1/object/sign/design-previews/' ||
        replace(upper(checkout), '/', '%2F') || '?test=1')));
  if exists (select from preview_report where name = checkout) then
    raise exception 'Encoded link on another account’s expired draft lost protection';
  end if;
  update public.order_drafts set order_state = '{}';

  for r in select rel from protected_tables loop
    if not exists (select from preview_report where name = checkout) then
      raise exception 'Missing control before testing %', r;
    end if;
    execute format('insert into public.%I values ($1, $2)', r)
      using other_account, jsonb_build_object('history',jsonb_build_array(preview_id));
    if exists (select from preview_report where name = checkout) then
      raise exception 'Missed bare preview ID in %', r;
    end if;
    execute format('update public.%I set payload = null', r);
  end loop;
  if (select count(*) from preview_report) <> 2 then raise exception 'Missing controls'; end if;
  create policy preview_write on storage.objects for update using (true);
  if exists (select from preview_report) then raise exception 'Unexpected writer must block removal'; end if;
  drop policy preview_write on storage.objects;
  if (select count(*) from preview_report) <> 2 then raise exception 'Failed to restore controls'; end if;
  update storage.buckets set public = true where id = 'design-previews';
  if exists (select from preview_report) then raise exception 'Public bucket must hold all files'; end if;
end $$;
rollback;
