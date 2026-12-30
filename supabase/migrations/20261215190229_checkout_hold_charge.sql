-- Existing holds have no independently recorded charge. Keep those rows for review.
alter table public.checkout_attempts
  add column charge_id text,
  add constraint checkout_attempts_charge_has_hold check (
    charge_id is null or (
      charge_id <> '' and charge_id !~ '[[:space:]]' and
      intent_id is not null and capture_before is not null
    )
  );

create unique index checkout_attempts_charge_once
  on public.checkout_attempts (charge_id) where charge_id is not null;
