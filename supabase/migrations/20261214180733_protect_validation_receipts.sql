-- Keep the supplier reference private even from the customer-facing job row.
-- Preserve all unresolved receipts on rollback. Never re-submit an uncertain operation.
create table public.validation_receipts (
  job_id uuid primary key,
  owner_id uuid not null,
  fingerprint text not null check(length(fingerprint)=64),
  provider_job uuid unique,
  stage text not null default 'reserved'
    check(stage in ('reserved','uploaded','requested','confirmed','completed','resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(stage in ('reserved','resolved') or provider_job is not null)
);
create unique index validation_pending on public.validation_receipts(owner_id,fingerprint)
  where stage not in ('completed','resolved');
alter table public.validation_receipts enable row level security;
revoke all on public.validation_receipts from public, anon, authenticated;
grant select,insert,update on public.validation_receipts to service_role;
