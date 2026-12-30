-- A reservation pins the reviewed draft and sample until the original
-- order is linked and the draft is closed. A stale save and a reservation cannot both
-- commit. No new table, policy, role, function or privilege.
--
-- Earlier attempts have no verifiable pin. Keep their evidence intact for
-- reconciliation. Never infer the pin from the most recent review.
create unique index checkout_draft_generation
  on public.order_drafts (id, user_id, updated_at);

create unique index checkout_approved_sample
  on public.checkout_reviews (draft_id, owner_id, draft_revision, preview_id,
    approved_at, expires_at, pdf_hash, quote_revision, amount_cents);

alter table public.checkout_attempts
  add column review_draft_revision timestamptz,
  add column review_preview_id uuid,
  add column review_approved_at timestamptz,
  add column review_expires_at timestamptz,
  add column review_pdf_hash text,
  add column closed_draft_revision timestamptz,
  add column pending_draft_id uuid generated always as
    (case when order_id is null or
      (review_draft_revision is not null and closed_draft_revision is null)
      then draft_id end) stored,
  add constraint checkout_closed_revision check (
    closed_draft_revision is null or (order_id is not null and review_draft_revision is not null
      and closed_draft_revision = review_draft_revision)
  ),
  add constraint checkout_complete_sample check (
    num_nonnulls(review_draft_revision, review_preview_id, review_approved_at,
      review_expires_at, review_pdf_hash) = 0
    or (
      num_nonnulls(review_draft_revision, review_preview_id, review_approved_at,
        review_expires_at, review_pdf_hash) = 5
      and isfinite(review_draft_revision) and isfinite(review_approved_at)
      and isfinite(review_expires_at) and review_pdf_hash ~ '^[a-f0-9]{64}$'
      and review_approved_at >= review_expires_at - interval '30 minutes'
      and review_approved_at < review_expires_at
    )
  );

-- MATCH SIMPLE skips legacy rows and releases only the temporary references
-- once the service confirms closure of the exact revision. An interruption
-- after linking keeps both protections. The receipt survives sample cleanup.
alter table public.checkout_attempts
  add constraint checkout_pending_draft foreign key
    (pending_draft_id, owner_id, review_draft_revision)
    references public.order_drafts (id, user_id, updated_at),
  add constraint checkout_pending_sample foreign key
    (pending_draft_id, owner_id, review_draft_revision, review_preview_id,
      review_approved_at, review_expires_at, review_pdf_hash, quote_revision, amount_cents)
    references public.checkout_reviews (draft_id, owner_id, draft_revision, preview_id,
      approved_at, expires_at, pdf_hash, quote_revision, amount_cents);

create index checkout_pending_lookup on public.checkout_attempts (pending_draft_id)
  where pending_draft_id is not null;
