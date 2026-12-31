# Checkout integrity

These changes are local. They are not applied to a hosted database.

## Server checkout contract

The final quote, payment intent, authorization, and submission use `createCheckoutQuote`.
It verifies list access and loads the complete source with stable pagination.
It ignores client counts and rejects source changes and old or incomplete validation jobs.
It counts deliverable records in protected validation results.
The original volume discounts and price rates remain unchanged.

The server converts the total to integer cents before it creates a Stripe authorization.
A supplied browser price is only a stale-display check.
It cannot set the payment amount.
Submission verifies ownership, USD currency, manual capture, the exact authorized amount, and the checkout digest.
A one-cent mismatch fails.
The database prevents concurrent new orders from sharing an authorization.

The digest binds the user, source, validation job, recipient set, mailing options, and total.
Stripe metadata contains the digest and safe identifiers, not recipient data.
The protected order snapshot supplies recipients for the official proof and vendor dispatch.
Dispatch does not reread a changed source list for new orders.
Confirmation emails and stored order totals use the same verified price and count.

## Existing billing rules enforced at checkout

Full service requires postage, as the current wizard already requires.
Below 200 pieces, discounted or standard postage uses the existing Forever rate.
The stored mailing option now names that effective postage type.
Digital-file orders keep the existing flat fee and do not go to a print vendor.

Physical artwork must match a supported mailing price.
The current designer and price tables share the 4×6 postcard and letter sizes.
Folded-letter prices use the letter sheet.
Unpriced 6×9 and 6×11 artwork cannot use a cheaper postcard price.
No new format price is inferred.

Saved lists take priority over client preview rows.
An unpersisted upload preview is not a complete checkout source.
Selected-record subsets remain unsupported and fail with a clear error.
The existing 100,000-record upload limit also bounds checkout.
Skipped local validation never qualifies as live validation in production.
Failed price reads stop checkout instead of silently substituting defaults.
A successful empty price-table read retains the documented default rate schedule.

## Database contract

Migration `20260830000000_checkout_integrity.sql` protects pricing, validation evidence, and placed orders.
Clients can read their own orders and validation jobs.
Clients can read active public prices.
Only server services can write these tables.
The migration changes no prices, recipients, or payment amounts.

Profile writes use an explicit list of safe personal, business, and preference fields.
Clients cannot change roles, team membership, Stripe customer IDs, account status, or billing fields.
This also protects hosted-only or future profile columns unless a later migration explicitly grants access.
Signup keeps the existing server trigger.
The current team-management functions and trusted admin services retain their write access.

New validation jobs use `checkout_version = 1`.
They require a source kind, a SHA-256 source digest, and a validation mode.
Saved-list jobs also require a list ID.
Inline jobs must not have a list ID.
Old jobs keep `checkout_version = NULL`; checkout must not trust them.

New orders use `checkout_version = 1`.
They require a nonblank `stripe_payment_intent_id`.
A partial unique index permits one new order per payment intent.
The server stores the recipient snapshot in `orders.metadata.checkout`.
New orders must keep `campaign_id = NULL`, because the legacy campaign relationship can delete linked orders.
Legacy orders keep their historical lifecycle behavior and can keep duplicate payment IDs.

## Local checks

Run the static SQL contract tests from the project root.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js tests/sql/checkout-integrity.test.ts
```

Run the PostgreSQL checks only when Docker and the cached `postgres:17.11-bookworm` image are available.

```powershell
$env:YLS_CHECKOUT_SQL_TESTS = '1'
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js tests/sql/checkout-integrity-postgres.test.ts
Remove-Item Env:\YLS_CHECKOUT_SQL_TESTS
```

The PostgreSQL tests use fake data and a temporary container.
The container has no network, published ports, host mounts, or persistent database volumes.
The tests apply the migration twice and check client access, service writes, source constraints, and payment uniqueness.
They also test table and column grants made to `PUBLIC`, `anon`, and `authenticated` before the migration.
The tests remove only their own container.
The fixture checks checkout tables, profile protection, the signup trigger, and team-management compatibility.
It does not replay the full migration chain.
Route tests use fake services and do not verify a live browser checkout.
The local build uses placeholder service settings and must not be deployed.

### Verification record: 2026-08-30

- `npm test -- --reporter dot`: 561 passed; 18 PostgreSQL cases remained opt-in.
- Separate isolated PostgreSQL suite: all 18 passed.
- `npm run typecheck:full -- --incremental false`: passed.
- Focused TypeScript checks for changed components and helpers: no errors.
- ESLint on all 47 changed code files with `--max-warnings 0`: passed.
- `npm run build` with placeholder settings: passed, with existing Supabase Edge Runtime warnings.
- The built upload route includes the final validation-status error check.
- Repository-wide ESLint: 0 errors and 830 warnings; retained archives and `next-env.d.ts` are explicit inputs excluded from lint.
- `git diff --check`: passed.
- Independent read-only security review: no additional checkout defects found.

## Release and recovery limits

A hosted release requires separate approval.
Apply this migration before code that requires its new columns.
Old validation jobs need new validation before checkout can trust them.
The active application uses server APIs for writes; unused browser order-write helpers will now fail.

Keep these protections if an application release fails.
Stop checkout until compatible server code is available.
Do not restore client write grants as a recovery step.
The migration uses a transaction and bounded lock waits, so an SQL failure does not leave partial changes.

Table grants do not control server API authorization.
Review all server routes that write protected tables before release.
These SQL tests do not prove that all API authorization is complete.
Review existing privileged profiles before release; this migration does not repair previously altered roles or billing fields.
Review existing price rows before release because they were previously client-writable.
These local checks do not certify historic orders, live rates, or customer data.
Existing unfinished authorizations do not have the new digest and require checkout to restart.
This change does not cancel old card holds.
Payment capture recovery and card-verification challenge handling remain separate work.
The older singular `/api/team` routes use direct profile writes and remain unsupported by the current server-owned membership model.

PostgreSQL removes corresponding column grants when table privileges are revoked.
See the [PostgreSQL 17 REVOKE reference](https://www.postgresql.org/docs/17/sql-revoke.html).
The [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security) explains the separate grant and policy checks.
