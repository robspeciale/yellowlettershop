-- One current checkout sample per draft. Replacing it revokes its approval.
-- This is separate from the final proof, the card hold and permission to print.
create table public.checkout_reviews (
  draft_id uuid primary key references public.order_drafts(id) on delete cascade,
  owner_id uuid not null,
  preview_id uuid not null unique,
  draft_revision timestamptz not null check (isfinite(draft_revision)),
  draft_hash text not null check (draft_hash ~ '^[0-9a-f]{64}$'),
  pdf_hash text not null check (pdf_hash ~ '^[0-9a-f]{64}$'),
  page_count integer not null check (page_count > 0),
  quote_revision text not null check (quote_revision ~ '^[0-9a-f]{64}$'),
  amount_cents integer not null check (amount_cents > 0),
  issued_at timestamptz not null check (isfinite(issued_at)),
  expires_at timestamptz not null check (expires_at = issued_at + interval '30 minutes'),
  approval_id uuid unique,
  approved_at timestamptz,
  constraint checkout_review_approval_pair check (
    (approval_id is null and approved_at is null) or
    (approval_id is not null and approved_at is not null and approved_at >= issued_at and approved_at < expires_at)
  )
);

create index checkout_reviews_owner on public.checkout_reviews (owner_id);
alter table public.checkout_reviews enable row level security;
-- No customer policy. Override even broad platform defaults for service_role.
revoke all on public.checkout_reviews from public, anon, authenticated, service_role;
grant select, insert, update on public.checkout_reviews to service_role;

create function public.guard_checkout_review() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  draft_expiry timestamptz;
  checked_at timestamptz;
begin
  -- Both upsert and approval lock the review row first. Hold the matching draft
  -- against concurrent edits through commit. Check time *after* any lock wait.
  select d.expires_at into draft_expiry
    from public.order_drafts d
    where d.id = new.draft_id and d.user_id = new.owner_id
      and d.status = 'active' and d.updated_at = new.draft_revision
    for share;
  checked_at := clock_timestamp();
  if not found or not isfinite(draft_expiry) or draft_expiry <= checked_at
      or new.issued_at > checked_at or new.expires_at <= checked_at or new.approved_at > checked_at then
    raise exception 'Checkout review is unavailable' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    if new.draft_id <> old.draft_id or new.owner_id <> old.owner_id then
      raise exception 'Checkout review cannot be reassigned' using errcode = '23514';
    end if;
    if new.preview_id = old.preview_id then
      -- Approval is the only permitted transition for an existing sample.
      if old.approval_id is not null or new.approval_id is null or
         (to_jsonb(new) - array['approval_id','approved_at']) is distinct from
         (to_jsonb(old) - array['approval_id','approved_at']) then
        raise exception 'Checkout review changed or was already approved' using errcode = '23514';
      end if;
      return new;
    end if;
    if new.issued_at <= old.issued_at then
      raise exception 'Checkout sample was superseded' using errcode = '23514';
    end if;
  end if;
  if new.approval_id is not null then
    raise exception 'New checkout sample requires fresh approval' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_checkout_review() from public, anon, authenticated, service_role;
create trigger guard_checkout_review after insert or update on public.checkout_reviews
  for each row execute function public.guard_checkout_review();
