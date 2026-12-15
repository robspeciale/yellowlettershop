# YLS development history

[Master roadmap](../ylsbrain/knowledge/roadmap.md) · [Current checklist](../TASKS.md)

This file records completed work, limits and recovery notes. Use the roadmap for current priorities and release checks.
For new entries, record the date, roadmap ID, code revision, environment, checks, outcomes, unresolved issues and recovery steps.
Keep secrets and customer records out of this file.

**Scope of the December 14 records.** The tests below used local application changes on top of `234bd35`. The four-document commit excludes those changes, including tests, SQL and migrations. A checkout of that commit alone cannot reproduce the recorded application results.

## December 14, 2026 · P0.9 documentation review · 2026-12-14.7

- Compared the four development documents with local source files, test records, configuration and GitHub workflows on `codex/repair-customer-orders`. The base was `234bd35`.
- Recounted the source and test files. Updated the [feature inventory](../ylsbrain/knowledge/roadmap.md#feature-inventory) and separated earlier failures from local safeguards. P0.9 remains open.
- Reran `npm test -- --reporter dot --no-color` on Windows with Node 24.22.1. All 385 tests passed. The CI workflow uses Node 18, below the local PDF.js requirement.
- No new browser, build, database, supplier or hosted checks ran during this review. Keep checkout closed pending the [remaining checks](../TASKS.md).

## Postcard 4x6 local qualification

**December 14, 2026 · P0.9 · Roadmap 2026-12-14.6 · Local checks only**

| Candidate | Fulfillment and options | Test record | Approval and next review |
|---|---|---|---|
| Static 4×6 postcard, landscape, immediate US mailing to customer-owned recipients | Full service. Simulated Redstone mapping. Assumed 14 pt matte, color on both sides, ⅛-inch bleed and first-class stamps. | `local-4x6-20261214-1` · Windows, Node 24.22.1 · Codex · December 14, 2026 · `approve`, `reject`, `reject-proof`, `upload`, `saved`, `reuse` | Rob selected the size for local tests only. No approved supplier, rate or release. Review B1 and B2 before an external rehearsal. Confirm batch access and fees under B3. Resolve B5, B6, B9 and the release checks. |

- Used `codex/repair-customer-orders` at `234bd35` with prior uncommitted changes. The real catalog stays closed. The test candidate exists only in an isolated test process. Its 1–12 piece range is a fixture limit. New designs still wait for an approved product.
- Read the local Docker YLS rates without changing data. Printing was 45 cents and postage was 73 cents. Stock, finish and full-service shipping added zero. Test totals were $1.18 for one, $2.36 for two and $14.16 for twelve. Checked the printing discount at 499 and 500 separately. The figures exclude validation and tax. They do not establish costs, margin or approved customer prices.
- Added checks for current sender ownership, return address fit, matching product and rates, static artwork and clear mailing space. Block unsupported formats, postage and services instead of substituting alternatives. The 4×6 proof includes the sender on the reverse. The recipient file stays separate. Only simple static text and shapes passed this preflight. Images, personalization, complex text and other formats need separate checks.
- Used the actual proof renderer and compared the review PDF with the stored proof by SHA-256. Both pages have a 432 × 288 point trim and 450 × 306 point bleed box. Inspected both rendered pages and the twelve text lines. The sample has a fictional sender and an open delivery area. Sample SHA-256 was `2f8d3b4d6e635d6be072b46d02190e21f57be1d617349920dab9046efaaacdda`. Poppler warned about missing Symbol and ArialUnicode display fonts. The sample uses Helvetica. Verify actual font, crop, address and barcode handling with the printer.
- Exercised draft conflicts, manual entries, CSV mapping, saved recipients, a simulated two-record batch and one verified reuse. No fresh single-address lookup. Checked unit and ZIP+4 retention. Verified payment stops for changed inputs, an expired hold and altered proof bytes. Tested failed order insertion, failed rendering and a lost capture response. Replays produced one order, one simulated capture and one simulated refund. Rejection with or without a proof released the hold once and prevented capture.
- Added a Do Not Contact record before authorization, before capture and after capture. Both repeated checks against the stored recipients stopped. The actual dispatch guard blocks test payments. Used a stub for handoff and inspected the CSV and job fields offline. No Stripe, AccuZIP, email or printer operation left the simulation. No spending, database writes, deployment or change to Git history.
- Initial regression checks exposed missing PDF trim boxes, unsupported printer defaults and one-piece personalization. The corrected checks passed. Corrected the PDF font enum type before the final type check. The session restarted during verification. Rechecked the file hash and reran checks with missing results.
- Final checks passed for 132 focused tests, ESLint on 17 edited TypeScript files, `npm run typecheck:full -- --incremental false --pretty false` and `npm test -- --reporter dot --no-color` (385 passing).
- PDF.js rendered both sides locally at 900 × 612 and 1800 × 1224. The second check used the viewer's rendering options. The right half of the trimmed reverse remained clear. Corrected a Windows font path in the first local diagnostic. Regenerating the file after restart reproduced the original bytes. Changing the sender or headline changed the file.
- The first build after restart failed because the isolated environment cleared the required Stripe webhook value. Reran `npm run build` with a temporary local value. All 110 static pages built. Supabase Realtime still warns about Node APIs in the Edge runtime. No Stripe settings changed.
- Restored the local build at 127.0.0.1 on port 3010 with test keys, reuse only and outgoing mail and printing disabled. The order page returned 200. Signed-out catalog and pricing requests returned 401. Docker was offline after restart. The browser, console, network and signed-in database flow remain unverified for this product. The simulated route tests do not depend on Docker.
- **Still open.** One active local print vendor had no Redstone integration flag. The job fields do not specify stock or finish. Confirm exact paper, print and postal requirements, supplier pricing, supported quantities, approval deadlines and recovery rules. A supplier must confirm the finished job and recipient placement. No full signed-in browser checkout, provider notifications, challenge flow or physical print was verified for this candidate. Check browser recovery after a lost submission response before release.
- **Recovery.** Keep checkout and handoff closed. Preserve orders, proofs, references and receipts. Reconcile prior holds, charges and supplier outcomes before retrying. Changes to recipients, options, quantity, price or proof require a fresh quote and approval. Keep the two unresolved authorization records and six captures without printer acceptance under review. Get separate owner approval for any external action, spending, supplier test or release.

## December 14, 2026 · P0.1–P0.2 and early P0.3 · .5 local safeguards

- Local working tree on `codex/repair-customer-orders`, base `234bd35`, including prior uncommitted work. Node 24.22.1. Next.js on 3010. Existing Docker YLS uses API 42440 and database 42441. The tracked config says 62440 and 62441. Check the project and ports before running migrations.
- Applied the additive migrations `20261214173805_protect_payment_operations.sql` and `20261214180733_protect_validation_receipts.sql` only to local YLS. Regenerated public schema types using the local Supabase generator. Keep these private tables on rollback. Prevent direct client access. Do not remove pending records.
- P0.1–P0.2. The server reserves an attempt before payment. It checks the draft, owner, amount, quote, provider mode and existing reference. Approval and release compete for one decision. A refund reserves the outstanding balance. Webhook receipt and application are separate. Disputes and uncertain results remain open. Staff cannot bypass the checked actions with status edits.
- P0.3, G2, P0.5 and P0.7. Verify the product, rates, artwork, printer, current list and exclusions before authorizing and again before capture. Verify the private proof bytes against the approved digest. Recheck after staging immediately before email or Redstone submission. Missing legacy snapshots and changed orders stop. Uncertain supplier replies stay reserved. No automatic replay or fallback to another printer.
- P0.0b–c and G4. The homepage withholds unverified prices. Unverified list edits, repeat orders and campaign sends are paused. Active draft saves require the previous server revision. New designs wait for an approved product. Saved files keep their format. No format has qualified. The 4×6 appears only as a candidate in this work.
- B3 and P0.4. Fresh single-address validation stays off with either key configuration. Tests cover genuine batches, eligible reuse, verified one-piece recipients and blocked requests. A private receipt preserves progress around billable validation. Uncertain jobs require reconciliation. Costs, capacity and supplier recovery remain open.
- P0.8. Run `scripts/order-review.sql` against local YLS for internal references. It makes no changes. A one-hour warning is for review only. It sets no customer deadline. The local database has ten older orders. Nine active payment records lack the new matching and proof evidence. Two authorized records lack mode and deadline evidence. Six of seven captures lack recorded printer acceptance. These checks cannot determine actual processor or printer status. No prior order or payment was changed.
- Route simulation with `tests/orders/checkout-attempt.test.ts` uses isolated service substitutes and a synthetic product. Stale saves, unsupported personalized batches, changed prices, quantities, missing snapshots, exclusions and changed proof bytes blocked the relevant steps. A failed insert, render failure, duplicate requests and lost capture reply recovered with one order, one simulated capture and one dispatch request. A separate cancellation released one simulated hold without a proof. The printer call and PDF renderer were simulated in this test.
- All 12 local SQL assertion files passed on the upgraded database using PostgreSQL with error-stop. The first wrapper conflicted with nine files that manage their own transactions. Reran those unchanged and wrapped the other three for rollback. The checkout isolation check also passed through the local Supabase CLI. The additional `tests/orders/order-review.ps1` check passed with rollback. Two concurrent $3 and $4 refunds on a synthetic $10 capture totaled $7. Only one competing $2 reservation fit the remaining $3. Verified fixture cleanup.
- 142 focused Mocha tests passed. One full run timed out in the two-sided PDF preview test. It passed alone in eight seconds. All 375 passed on the full rerun with the original timeout. Full TypeScript passed with incremental writes off. ESLint on the changed application and test files passed with 16 warnings in the list manager, filter bar and order provider. The Next.js build generated 110 pages. Supabase Realtime still warns about Node APIs in the Edge runtime. The build skips lint and types. Checked both separately. The tracked diff and new file checks passed.
- Desktop and phone checks used the local production build and a synthetic account. A saved flyer kept its text, 8.5×11 size and portrait orientation after refresh. Blank designs and unsupported repeat orders stopped. Upload, existing list and manual entry remained visible. The manual form opened. The list toolbar initially overflowed at 390 pixels. After wrapping the buttons, the page fit at widths 320, 390 and 1280. Repeated the route checks after a truncated network buffer. No new console errors or failed responses appeared during the final checks. The full checkout ran in the isolated route simulation. The unapproved catalog prevented a complete browser payment.
- Recovery. Keep affected orders and new checkout closed. Review the original reference, mode, owner, approved revision, actual payment and supplier status before taking action. Do not infer receipt from a timeout or missing record. Changes require a new quote, proof and consent. Keep pending references and private proof files intact. Retry only a confirmed safe step. Keep historical cases separate from the new attempt model.
- Still open. No fresh install or hosted checks. Confirm B1/B2/B5/B6. Prove challenges, expired hold recovery, automated cutoff, customer and staff alerts, changed-order reapproval, permission history, suppression after deletion, supplier acceptance and end-to-end release. No provider writes, spending, deployment, Git operation changing state or Tessaras changes.

## December 14, 2026 · P0.0a and B3 · local repair

- On `codex/repair-customer-orders`, base `234bd35`, Node 24.22.1, two offline counts for ZIP 02108 produced 5,684 and 5,725. A new regression test observed zero instead of an unavailable result.
- Replaced the signed-out landing, signed-in summary and purchase footer with one unavailable page. Removed the header offer and changed the campaign link. Direct sourcing links stop before mounting the order provider. Existing draft IDs still go to the owned draft loader. No search criteria or order records were removed.
- The estimate, usage, count, search and create-list handlers now return 503 without consulting a supplier, reading input or writing data. The obsolete build route did not exist. No client estimate timer or simulated value can replace an unavailable result.
- The authenticated upload route retains the manual `list_builder` discriminator. Strict input checks reject mixed purchase requests. Applied B3 at this boundary. Fresh single checks stay unavailable even with a separate key. Batch and eligible reuse tests use an in-memory database and simulated transport.
- 35 focused tests passed. The first full run had a PDF preview timeout under concurrent load. All 348 passed on a separate run with the original time limit. TypeScript passed. ESLint passed after correcting an unescaped apostrophe, with two existing header warnings. Diff check passed. The initial build could not fetch Inter in the sandbox. The approved build retry passed. Signed-out and signed-in checks showed the unavailable page on desktop and phone. The five local endpoints returned 503. Signed-out upload returned 401. The wizard offered uploads, saved lists and manual entry. Source handling used offline tests. The existing list selector and manual form opened. A synthetic manual draft survived reload with a stale sourcing link.
- Corrected a session restore redirect and a missing dashboard team link. The expanded focused run passed 37 tests. The browser logged an expired prior session and a script error during the server switch. Repeat broad checks with the next package. No paid validation or printer test ran.
- Local YLS Docker uses 42440/42441. Project configuration lists 62440/62441. Read-only local reconciliation counted seven captures, two authorizations and one cancellation. Recorded amounts matched. The two authorizations lack mode evidence. This does not confirm provider state. Never recapture, release or refund them without reconciliation.
- Recovery keeps sourcing and fresh single checks disabled. Preserve the existing order, validation and draft references. No provider transaction, email, printer submission or deployment.

## December 14, 2026 · Roadmap revision 2026-12-14.2

**Scope.** YLS documentation review on `codex/repair-customer-orders`, base `234bd35` with pre-existing working changes.
Application code and deployment settings remained unchanged. No provider transaction ran.

- Inventoried 33 page modules, 116 route handlers, 48 Mocha test files, 39 migrations and ten SQL assertion files.
- On local Node 24.22.1, `npm test -- --reporter dot --no-color` passed all 340 tests.
- `npm run typecheck:full -- --incremental false --pretty false` passed. The application type check excludes test files.
- Seven in-memory pricing controls passed with default rates. First-class 4×6 totals were $1.18 for one and $14.16 for twelve.
- Standard postage input gave $234.82 for 199 and $140 for 200. The 6×9 and 6×11 defaults rejected quotes. The digital fee gave $24.25 at 500.
- The homepage's $0.95 first-class 4×6 price requires reconciliation under P0.0b. Hosted prices remain unverified.
- Reviewed the main chat's priorities, historical plans and review notes. Mapped six open tasks and the draft refresh failure to the roadmap.
- The previous 69-test review and separate synthetic failure cases remain in the roadmap. The full suite does not resolve those findings.
- No new build, browser, database, supplier or production verification ran. P0.0a remains open. No development or release approval is implied.

## December 13, 2026 · Original customer order checklist

The following record preserves the original `TASKS.md` before the December 14 planning update.
Its check marks refer to the stated scenarios. Later tests supersede earlier results only for the same scenario.
Open items are mapped in the master roadmap. Historical test budgets and settings grant no current permission.

**Superseded by B3 on December 14.** YLS excludes fresh single-address requests even with a key. The original test notes below describe the earlier service investigation. Keep eligible reuse, genuine batches and verified one-piece orders.

---

# Customer order repairs

## Single addresses and validation speed

- [x] Verify the supported AccuZIP service for one address and the batch timing rules.
- [x] Route one address safely. Check valid, invalid, incomplete and unavailable responses offline.
- [x] Reduce wait time for unchanged lists. Check ownership, changed records and duplicate submissions.
- [x] Run relevant tests, changed-file lint, full TypeScript, tests, build and diff review.
- [x] Check one customer order in the browser through proof approval, Stripe test capture and order status.
- [x] Verify no paid address call, real payment, email or dispatch from this test.

### Browser checks on December 13, 2026

- All 30 focused tests and 337 full-suite tests passed. Changed-file lint, TypeScript, test-file diagnostics and diff review passed.
- The build generated 109 pages with Supabase Edge warnings. Tests also reported a dialog description warning.

- The local server used ACCUZIP_CACHE_ONLY=true with both provider keys removed, test Stripe keys and email disabled.
- Reusing a verified address from a previous batch took 1.355 seconds. An identical repeat took 0.215 seconds. Both used one local validation job.
- The order kept the new recipient, the original validation time and ZIP+4. The validation controls fit at desktop and phone widths.
- The order used a manual DC address, an example sender, a personalized 4×6 postcard and one immediate full-service mailing.
- Both proof files rendered with two pages and the correct first name. The embedded designer preview was blank in the in-app browser.
- The sample order showed a $1.18 test authorization before proof approval. The order history showed one piece in processing after approval.
- Stripe confirmed a $1.18 test capture and no remaining hold. No print dispatch, real payment or outbound email occurred.
- A second draft blocked an invalid ZIP and rejected a changed apartment number in cache-only mode. Correcting the address allowed validation. No second order was submitted.
- New addresses require separate CASS access. We tested that request and reply with local fixtures. New live validation times are unknown.
- If a provider call has an unknown result, check the provider job before retrying. An upload can incur another fee.

## AccuZIP batch repair

- [x] Verify CSV, CASS and download behavior with offline tests, including error paths.
- [x] Check a mixed live batch and match each result to its source.
- [x] Verify local checkout with real validation, a Stripe test payment and no dispatch.
- [x] Repeat with a final independent CSV batch. Stop after three jobs.
- [ ] Reconcile the actual provider fees when AccuZIP posts the December job logs.
- [x] Run targeted lint, full type checks, tests, build and final diff review.

- [x] Match uploaded, saved and manual recipient counts in validation and checkout.
- [x] Match design size to an available price. Reject unsupported sizes.
- [x] Identify skipped validation and block unverified production orders.
- [x] Check private proof and recipient access with local SQL assertions.
- [x] Verify payment ownership, totals, replay handling and failed vendor delivery with local simulations.
- [x] Check personalized proofs, navigation, draft recovery and payment review.
- [x] Run lint, type checks, tests, build and local customer checks. Record remaining gaps.
- [x] Authorize and capture one $14.16 order through the repaired checkout in Stripe test mode.

## Local evidence

- The browser reached payment with a saved test card. I checked the review at desktop and phone widths.
- One initial load failed while the development server compiled. The next load worked. The final review showed no network or console errors.
- The 12-row CSV and saved list both produced 12 pieces at $14.16 for a 4×6 postcard. A manual address produced one at $1.18.
- A 10-row claim against 12 records failed. Missing pricing stopped checkout for 6×9 and 6×11.
- The two-page PDF contained the first recipient. A public request and a different account could not read the proof.
- I applied 20261213042809_protect_customer_checkout.sql only to local Supabase. checkout_isolation.sql passed. No list counts differed from their rows.
- Simulated payment requests used the order routes and the local database. A duplicate submission returned one order.
- A retry recovered a lost capture response. A failed release kept the hold active until a successful retry.
- On December 13, 2026, Stripe held $14.16 for the 12-piece sample order. Stripe showed $0 captured before final proof approval.
- After approval, Stripe recorded one $14.16 test capture and no remaining hold. YLS recorded one matching order in processing and no vendor dispatch.
- The vendor tests blocked unverified jobs, test payments, incorrect proofs and personalized samples for multiple recipients.
- The 29 targeted tests and all 318 Mocha tests passed. Full TypeScript and git diff --check passed. ESLint reported 27 warnings and zero errors.
- The production build generated 109 of 109 pages. After restart, /orders/new returned HTTP 200 with the Create New Order heading.
- The full TypeScript check excludes ignored copies in docs/temp. Generated public database types retain the project's existing aliases.

## Open checks before launch

- [x] Verify batch address validation with AccuZIP and authorized test data.
- [ ] Verify large-list hosting limits and measure new batch speed with a separate testing budget.
- [ ] **Historical check 3, replaced by B3.** Test that a new single-address request stays blocked. Verify eligible reuse separately.
- [x] Check designer PDF display and the default recipient selection for a manual order.
- [ ] Confirm prices for 6×9 and 6×11 before enabling them. Only immediate, single mailings are supported.
- [ ] Prepare production artwork for each personalized piece. Verify each piece against its recipient before enabling batch dispatch.
- [ ] Verify transactional email and printer acceptance in an approved test environment. No email or print job was sent.

## Recovery

Keep checkout and vendor delivery paused during a production rollback. Keep the bucket private and preserve payment uniqueness.
Review existing holds without a matching quote before capture. Reconcile a pending payment or vendor attempt before any retry.
Use a corrective migration for permission or count issues. Do not reset customer data or restore the duplicate counter.

## AccuZIP verification on December 13, 2026

- The four-row provider test returned results in a different order. The row references matched every input.
- The JSON file included delivery flags that the CSV omitted. One misspelled street was corrected.
- The local API test excluded three of four rows. Both proof PDFs had two pages.
- Stripe held and captured $1.18 in test mode for the one confirmed address. No vendor dispatch occurred.
- The five-row CSV test rejected a stale count before upload. Two recipients qualified for a $2.36 quote.
- The two YLS validation requests took approximately 70 seconds each. Large batches remain untested.
- All 326 tests passed on rerun after one preview timeout. The timeout setting stayed unchanged.
- Changed-file lint, full TypeScript and the diff check passed. The build generated 109 pages with Supabase Edge warnings.
- The restarted local server returned HTTP 200 and the Create New Order heading. This session skips AccuZIP and disables email. Stripe uses test keys.
- Reserve the full $3 at the quoted rate. The portal still showed only the 18 earlier jobs.
- If a live request fails, reconcile the job before submitting another list. A new upload can incur another charge.

## Embedded proof repair

- [x] Confirm that private storage serves a two-page PDF on the active local YLS stack.
- [x] Show both sides of that PDF in the designer and keep the download available.
- [x] Check that recipient changes, failed requests and retries never show an older proof.
- [x] Check that the order preview uses the same eligible recipients as checkout.
- [x] Run preview tests, changed-file lint, full type checks, the Mocha suite and a production build.
- [x] Check the local browser preview, including the front and back controls.

The in-app browser blocked the PDF frame after storage returned HTTP 200. PDF.js now displays both pages locally.
The manual test used a cached address. The preview showed the new name and ZIP+4. No order was submitted.
Desktop and phone checks covered both sides. Desktop checks included zoom, fit, search, download, failed request and retry.
The focused run passed 20 tests after an initial timeout during the build. The full suite passed 340 tests.
The build generated 109 pages with existing Edge Runtime warnings. Local testing used the active database API on port 42440.
Opening a designer draft link directly or refreshing it returned to the dashboard. The order wizard opened the designer successfully.
