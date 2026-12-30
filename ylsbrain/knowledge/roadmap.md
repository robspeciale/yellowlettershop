---
kind: knowledge
slug: roadmap
status: current
updated: 2026-12-29
layer: roadmap
sources:
  - dev-docs/implementation-status.md
  - dev-docs/redstone-requirements.md
  - dev-docs/redstone-proof-review.md
  - dev-docs/pilot-policy.md
  - lib/orders/pilot-validation.ts
  - lib/fulfillment/pilot-coverage.ts
  - dev-docs/roadmap.md
  - dev-docs/todo.md
  - docs/temp/yls-feature-audit-report.md
  - TASKS.md
  - AGENTS.md
  - docs/development-history.md
  - docs/accuzip-integration.md
  - dev-docs/PRD.md
  - docs/DESIGNER_POSTAGE_BUILD_REPORT.md
  - components/pricing/pricing-section.tsx
  - components/designer/mail-spec.ts
  - app/design/customize/page.tsx
  - components/designer/designer-templates.ts
  - components/orders/steps/AddressValidationStep.tsx
  - lib/orders/accuzip-intake.ts
  - lib/orders/accuzip-mode.ts
  - app/api/accuzip/upload/route.ts
  - lib/fulfillment/dispatch-core.ts
  - lib/fulfillment/dispatch-recipients.ts
  - app/mailing-services/mailing-list-manager/components/MailingListManagerContent.tsx
  - lib/campaigns/enhanced-campaign-service.ts
  - supabase/migrations/20260616000500_assets_storage_bucket.sql
  - supabase/migrations/20261213042809_protect_customer_checkout.sql
  - .github/workflows/test.yml
  - .github/workflows/db-migrate-prod.yml
  - lib/orders/trusted-checkout.ts
  - app/api/orders/submit/route.ts
  - app/api/orders/[orderId]/approve/route.ts
  - lib/orders/order-summary.ts
  - app/api/webhooks/redstone/[token]/route.ts
  - lib/fulfillment/dispatch-status.ts
  - hooks/use-list-estimate.ts
  - lib/fulfillment/dispatch-service.ts
  - lib/list-builder/criteria-builder.ts
  - tests/fulfillment/dispatch-attempt.test.ts
  - tests/lib/orders/trusted-checkout.test.ts
  - lib/orders/postcard-4x6.ts
  - tests/orders/postcard-4x6.test.ts
  - tests/orders/checkout-flow.fixture.ts
  - tests/orders/README.md
  - tests/orders/yellow-letter-sample.ts
  - tests/orders/ivory-invitation.ts
  - tests/orders/check-letter.ts
  - tests/orders/check-letter-proof.mjs
  - lib/mailing-lists/standalone-import.ts
  - lib/jobs/deferred-jobs.ts
  - tests/orders/standalone-validation.test.ts
  - lib/orders/submission.ts
  - app/api/orders/drafts/[id]/route.ts
  - components/orders/order-proof.tsx
  - tests/orders/submission.test.ts
  - tests/orders/order-proof.test.ts
---

# YLS master development roadmap

**Revision 2026-12-29.35 · December 29, 2026 · Priority 0, PAF-1 Phases 1–6, billing, staff reconciliation, machine recovery, credit history, proof revision, postage, Economy matching, Redstone credit recovery and Smart Batch Planner reservation simulations authorized locally**

[Current checklist](../../TASKS.md) · [Development history](../../docs/development-history.md) · [Session rules](../../AGENTS.md)

**Current work · Phase 0, Yellow Letter first in local tests.** Rob selected the [fictional Yellow Letter](../../tests/orders/README.md) because it is the best seller.
Keep the 4 x 6 as the secondary regression. The [earlier proof preparation evidence](../../docs/development-history.md#redstone-proof-preparation-and-comparison) and [pilot policy](../../dev-docs/pilot-policy.md) remain specific to the postcard.
The [Check Letter window proof](../../tests/orders/README.md#separate-check-letter) is a separate local case. Redstone owns its fold. All samples remain on hold.
Apply [Rob’s requirements](../../dev-docs/redstone-requirements.md). Confirm supplier evidence under B1, B2 and B5 separately for each product.
Defer Kim’s rehearsal. Keep production approval manual. Keep the pilot, customer checkout, list sourcing, AccuZIP trial, spending, external messages, printer submission and deployment closed.
Verify that YLS can print the order before requesting a payment hold. Protect against wrong payments, duplicate actions and lost results.
Recheck exclusions before proof preparation and again before written production approval, including saved lists. A late exclusion stops the order. Never replace approved recipients silently.
The first release candidate is one immediate US mailing with customer-owned recipients and static artwork.
The test order priority does not select a first live product. The options, actual prices and printer still need approval. No product has passed the release checks below.

This document sets YLS priorities, dependencies and completion criteria. Use the current working files to establish what actually works.
The owner's current instructions control scope and permissions. Follow [Rob's standing local authorization](../../AGENTS.md#standing-authorization-for-local-yls-development) for routine development and fictional tests. A roadmap entry never authorizes implementation, spending, external contact, Git publication or release.
Keep YLS checkout independent of Tessaras. Both teams can continue development. The first connected pilot excludes purchased data and funded credits.

| Find | What to use |
|---|---|
| Next work | [Delivery sequence](#delivery-sequence) and [P0](#p0-order-readiness) |
| Current implementation | [Inventory](#feature-inventory) and [evidence](#evidence-through-december-14) |
| Release requirements | [Operational checks](#operational-checks) and [release stages](#release-stages) |
| Policy and supplier decisions | [Decision register](#decision-register) |
| Future work | [Tessaras](#p1-define-the-exchange), [sourcing](#p2-estimates-and-purchases) and [YLS expansion](#yls-expansion) |
| Earlier plans | [Reconciliation](#plan-reconciliation) and [original open checks](#original-open-checks) |

## Delivery sequence

Read the rows in order for ordinary YLS development. P1 and P2 retain their integration review IDs.
They have independent dependencies. Neither is a prerequisite for a customer-owned mailing.

| Order | Scope and lead | Start when | Evidence required to advance |
|---|---|---|---|
| 1 | P0.0a, engineering · locally restricted | Local work is authorized | No invented count or purchase path. Uploads, saved lists and manual entry still work, including manual validation requests labeled `list_builder`. |
| 2 | P0.1–P0.2 and early P0.3, payments and orders · local safeguards tested, reconciliation open | After P0.0a, or immediately for an active payment incident | Reject unprintable orders and ineligible recipients before authorization. Recheck before capture. Match payments, recover failed writes and reconcile replays and concurrent refunds. |
| 3 | P0.0b–c, G1–G4, engineering | Assess exposure immediately. Contain affected surfaces before anyone relies on them. | Verify prices, the new design default, saved data, private files, drafts and account isolation. Test current exclusions on new and legacy orders. |
| 4 | P0.4–P0.7 and remaining P0.3, orders and operations | Pilot product, rate and data rules identified | Verify validation and reuse. Bind customer approval and capture to the same package. Recheck each release. Test missed receipts and correction recovery. |
| 5 | P0.8–P0.9 and G5–G7, release owner | Resolve exceptions before external use. P0.9a–c use fictional data only. | Verify the two separate approvals, operational coverage, one complete rehearsal and recovery. Require a release decision. Real shadow review and later stages require separate authorization. |
| 6 | Y1–Y6, product | A reliable baseline and evidence of demand | Start with repeat orders. Enable each later capability separately after its own checks. |
| Separate | P1, P2 and partner teams | Synthetic examples can proceed independently within approved scope | One approved contract before connection. Separate release decisions for estimates, counts, transfers, purchases and credits. |

**Priority rule.** Protect customers, data and money first. Prefer a small reversible restriction over a large feature rebuild.
If a live risk emerges, contain the affected path first. Preserve callbacks, order history and recovery.
When a dependency blocks release, continue approved local tests and independent repairs. Never substitute simulated results for acceptance.

**Work control.** Keep one active work package in `TASKS.md`. Reference its roadmap ID. Put completed evidence in `docs/development-history.md`.
Use **Open**, **In progress**, **Blocked**, **Verified locally**, **Qualified** or **Deferred** with a reason.
An unchecked item remains open even when part works. Record the exact product, environment and revision for qualification.
If a fix changes inputs, repeat affected checks. Reopen a failed check and record the regression.
Update this document when scope, sequence, decisions or qualification change. Preserve stable IDs and earlier evidence when revising it.

## Feature inventory

**Audit basis.** The December 14 checks used `codex/repair-customer-orders` at `234bd35` plus local changes. This documentation commit excludes the application changes, tests and migrations. Check the working files before using the recorded results.
The .7 tree contained 33 page files and 118 route handlers, including 113 under `app/api`. The count includes `app/.identity/route.ts`.
The same tree contained 57 Mocha test files, 41 SQL migrations, 12 SQL assertion files and two GitHub workflows. Revision .8 adds two Mocha test files.
See [development history](../../docs/development-history.md) for the earlier audit counts. File counts alone do not establish runtime behavior.
Local checks below apply only to their stated cases. No hosted schema, external account or live supplier state was inspected for this revision.

**Scope.** The inventory groups related pages, services and handlers by customer outcome. It does not certify every route or deployment.
Use the checks in [G1–G7](#operational-checks) for each enabled feature. Test unrelated accounts and interrupted operations as well as successful use.

**Reading the tables.** “Present” means an implementation exists. “Partial” identifies a gap. “Local” means a recorded local check passed.
“Planned” and “deferred” require new work or a decision. All file paths are relative to the YLS root unless otherwise marked.
The last column names the next test or condition for offering that feature. Unqualified options stay unavailable.

### Customer experience

| Area | Current evidence | Required outcome |
|---|---|---|
| Public site, navigation and pricing | **Restricted locally.** The homepage withholds unverified prices. The approved print catalog is empty until B1, B2 and B5 have evidence. | P0.0b. Every visible offer opens the matching supported flow with the same price and terms. |
| Signup, login, password reset and sign-out | **Present.** The legacy login and signup pages lead to the auth modal. See `components/auth/auth-flow-modal` and `app/auth/callback`. | G1. Complete new and returning sessions, verification, OAuth, recovery, canceled login and safe return to the intended draft. |
| Account, profile, security and sessions | **Present.** `app/dashboard/profile`, `app/dashboard/security`, `lib/auth/mfa.ts` and `components/security/two-factor-auth.tsx` provide account and TOTP controls. | G1. Save and reload the intended profile. Prove second-factor challenge, recovery, factor removal and session revocation end to end. |
| Home dashboard and order history | **Local checks.** [Account-scoped history](../../docs/development-history.md#release-and-shipment-history) pages through older orders. Search covers loaded orders. Missing counts allow retry. Sample activity is removed. | G4. Verify the signed-in browser, navigation, roles, private counts and empty states against a disposable service. |
| Lists and recipients | **Partial.** The manager verifies each login, scopes list reads and checks individual edits locally. Unverified list and record dialogs are paused. Uploads and order contact entry remain available. Campaign links do not establish mailing history. The proposed list permissions and opt-out protections passed a local rollback test. Stored policies are unchanged. | P0.0c and G2. Save actual changes or withhold those actions. Reload in a new session and verify rows, totals and ownership. |
| Imports, mapping and data quality | **Restricted locally.** Order uploads use `/api/orders/upload-list`. Standalone CSV, spreadsheet routes, legacy bulk utilities and import jobs are paused. Standalone postal validation stays off. | G1, G2 and P0.4. Verify saved rows, ownership, exclusions and recovery before enabling a separate importer. Never treat a heuristic as paid verification. |
| Tags, duplicates, versions and bulk actions | **Partial.** [Personal tag history and media counts](../../docs/development-history.md#personal-tag-history-and-media-counts) verified personal create, edit, filters and media counts locally. [Mailing list filters and personal tags](../../docs/development-history.md#mailing-list-filters-and-personal-tags) verified shared selection and scoped links locally. [Personal files and interrupted edits](../../docs/development-history.md#personal-files-and-interrupted-edits) covered conditional display names and labels. Database policies, sharing and transfers remain open. Legacy duplicate and undo tools have limited coverage. | G2. Check saved searches and version recovery. Withhold unverified tag renames, merges, deletion and bulk changes. |
| Sender cards and multiple brands | **Verified locally in the order wizard.** Owner selection, changes, interrupted creation and stale approvals have [fictional checks](../../docs/development-history.md#current-senders-through-checkout). | G2. Verify the separate dashboard manager, team access, competing defaults, optional merge fields, rendered layouts and physical output. |
| List Builder and list sourcing | **Locally restricted.** The page and direct sourcing routes are unavailable. The order wizard still accepts owned contacts. | P0.0a, then P2. Distinguish draft criteria from a verified count, authorized purchase and licensed delivery. |
| Galleries, templates and saved designs | **Partial.** `app/templates` identifies its static examples as writing ideas. Saved designs retain their own size and orientation. `app/dashboard/templates` uses samples. The template API references `mail_templates` without a matching local creation migration. | G3 and Y1. Verify real template ownership, search, preview, save-as and reopen. Keep unavailable entries out of checkout. |
| Custom editor and postage | **Local for selected cases.** `components/designer` includes formats, layers, text, images, tables, QR, tokens, preflight and postage zones. | G3 and P0.5. Check both sides, orientation, fonts, clipping, resolution, address area, postage, bleed and final PDF. |
| Media and sharing | **Partial.** The personal library reads records and edits display names and labels. Legacy file transfers and shares are paused locally. [Complete image proofs](../../docs/development-history.md#complete-image-proofs) verified inline PNG, JPEG and QR handling. | G1. Prove private access, explicit public publishing, usage limits, download, link expiry, revocation and safe deletion. |
| Order wizard and drafts | **Partial.** Saves check the server revision. A synthetic manual draft and a saved 8.5×11 flyer survived browser reload. Local tests reject a missing or stale estimate before Review. Stale edits failed in simulated routes. Submitted 4×6 draft and designer links reopened one matching local order. | G4. Test a second tab, stale save, expired draft, failed save and interrupted submission during a complete checkout. |
| Address validation | **Local batch and reuse checks.** Single-address requests cannot start a new paid validation. Private receipts track uncertain jobs. Reuse checks the latest eligible evidence and owner. Supplier cost and capacity remain open. | P0.4, B3. Enforce the owner's exclusion of fresh single-address validation. Verify batch access, cost, reuse, failures and uncertain outcomes. |
| Checkout and terms | **Closed pending qualification.** Server checks cover current pricing, exclusions, artwork, printer capability and consent. A simulated product exercises the eligible path. | P0.0b and P0.1. Recalculate totals on the server. Reject stale data, missing terms, changed artwork or unsupported fulfillment before spending. |
| Payment methods, hold and submission | **Local simulation.** A private attempt binds the draft, owner and quote to one payment. Check the saved card owner, exact charge and deadline. Retry covers an interrupted order insert. Historical holds need review. | P0.1–P0.3. Check saved and new methods, challenge, decline, abandoned holds, duplicate submission and recovery after interrupted writes. |
| Preview, official proof and order status | **Partial.** The local 4×6 status page recovered a missing private proof and displayed both sides. The viewer and approval route check the file digest. Test delivery and deadline recovery remain open. | P0.3 and P0.5. Separate the sample from final approval. Match the immutable package and show an actionable state after failure. |
| Fulfillment, notifications and tracking | **Restricted.** Each handoff checks the current order, proof, recipients and payment after staging. Missing legacy evidence blocks release. [Local checks](../../docs/development-history.md#release-and-shipment-history) withhold uncertain updates. Unconfirmed callbacks wait for staff review. Printer acceptance remains unverified. | P0.6–P0.9. Prove acceptance, shipping, corrections and recovery with the selected printer. Distinguish posted, in transit and delivered. |
| Reorder and campaigns | **Restricted locally.** Reorder links stop with a notice. Unverified campaign sends and simulated execution records are blocked. Legacy cancellation, unsupported execution history and generic event updates are also blocked. Reconcile historical entries separately. | P0.0c, Y1 and Y3. No simulated send, silent reuse or old approval. Each new send needs current rights, exclusions and payment. |

### Staff, business operations and platform

| Area | Current evidence | Required outcome |
|---|---|---|
| Administration and access | **Local checks.** [Local staff checks](../../docs/development-history.md#staff-order-history-and-recovery) exercised both staff roles, denied accounts, private history and interrupted actions with fictional data. `app/dashboard/admin` and `lib/admin/require-admin.ts` cover user lookup, notes, credits, account actions and order tools. | G1. Test both platform roles and ordinary users. Record actor, reason and result for changes. No implicit authority to spend. |
| Teams and permissions | **Partial.** Both `app/api/team` and `app/api/teams` exist. `app/dashboard/team-management/page.tsx` requests template deletion without a matching item route under `app/api/access-control/templates`. | G1. Verify invitation, expiry, membership, transfer, resource picker, wildcard grants, revocation and template operations. Keep one behavior across callers. |
| Staff orders, prices, payments and refunds | **Local safeguards.** Unchecked status changes are blocked. [Local staff checks](../../docs/development-history.md#staff-order-history-and-recovery) verified the staff order, previous balance and receipt checks. Refunds reserve the available balance and track provider references. Disputes and uncertain results require review. | P0.1–P0.3. Prevent arbitrary status jumps. Prove matching, reconciliation, price history, partial refunds and accurate net revenue. |
| Vendors, support and communications | **Partial.** `app/api/vendors` has directory, communications and performance routes. The printer and notification paths require separate evidence. | P0.6, G5. Verify routing, delivery, customer escalation and supplier acknowledgment. Separate staff notes from confirmed supplier events. |
| Analytics, short links and admin health | **Partial.** `app/api/analytics`, `app/s/[shortCode]` and `lib/admin/analytics-core.ts` exist. [Staff dashboard checks](../../docs/development-history.md#staff-dashboard-and-service-checks) verify the current staff read. Stripe and AccuZIP remain unchecked. | G1, G5 and Y2. Scope reports to the correct owner. Reconcile spend and refunds. Distinguish configuration, connectivity and successful business results. |
| Jobs, resource limits and events | **Partial.** `lib/jobs/job-queue.ts` persists jobs but starts processing in-process. `lib/system/batch-limits.ts` simulates capacity. `lib/supabase/webhooks.ts` includes retries and failed delivery records. | G5. Interrupt work after each write. Recover once across restarts and overlapping workers. Confirm limits under load before enabling scale. |
| Database, delivery and recovery | **Partial.** Local policies, SQL assertions and migration automation exist. October storage and recovery notes identify outstanding hosted checks. | G1, G6, G7. Verify the actual target separately. Rehearse upgrade, restore and rollback without replaying external effects. |
| Expansion | **Planned or incomplete.** No complete customer flow was established for the features in Y1–Y6. | Use the acceptance examples below. Prioritize demand and margin after qualified checkout. |

## Evidence through December 14

| Scope | Evidence and limit |
|---|---|
| Recorded local checkout | [The December 13 record](../../docs/development-history.md) includes a 12-piece $14.16 Stripe test capture, a one-piece $1.18 test capture and local `supabase/tests/checkout_isolation.sql` checks. Neither proves production fulfillment. |
| Recorded address checks | Batch tests matched reordered results by reference. A cached address retained its validation time and ZIP+4. Earlier single-address fixtures covered an excluded service. Batch fees, throughput and large-list hosting limits remain open. |
| Recorded preview repair | The later PDF.js check supersedes the blank browser frame. Two sides, recipient changes, retry and download worked locally. A later local check restored a saved flyer by draft link and refresh. Broader recovery checks remain open. A rendered preview alone cannot prove final PDF identity. |
| December 13 review | 115 focused tests and four designer tests passed. The simulations below identified gaps outside those assertions. |
| December 14 review | 69 focused Mocha tests passed across checkout, payment verification, proof inputs, summaries, pricing, dispatch and Redstone status. Separate simulations used synthetic inputs and local substitutes for external services. No live transaction, printer acceptance or hosted verification. |
| December 14 review before repairs | The main chat reported 50 focused tests passed and reproduced two failures offline. Capture could precede rejection of sample artwork. Older list orders could include excluded recipients. These tests do not qualify production. |
| December 14 roadmap audit | All 340 Mocha tests and full application type checking passed. Seven local pricing assertions passed against defaults. No browser, SQL, build, external or production check ran in this documentation pass. |
| December 14 local implementation · .5 | [Local checks and recovery](../../docs/development-history.md) cover P0.0a, payment and proof simulations, concurrent refunds, exclusion checks, private validation receipts and the read-only review report. No product, supplier or release qualified. |
| December 14 local 4×6 checks · .6 | [Static postcard tests](../../docs/development-history.md#postcard-4x6-local-qualification) passed with 132 focused tests and 385 total. The two proof files matched. The full signed-in browser flow, actual costs, printer acceptance and release remain open. |
| December 14 local recovery · .8 | [Submission and proof checks](../../docs/development-history.md#interrupted-submission-and-proof-review) cover a lost response, draft recovery and proof verification. The client checks for an existing order before reporting an uncertain result. No automatic payment retry. |

Evidence includes `tests/lib/orders/trusted-checkout.test.ts`, `tests/lib/orders/accuzip-direct-mail.test.ts`, `tests/lib/orders/accuzip-single.test.ts`, `tests/lib/orders/accuzip-reuse.test.ts`, `tests/fulfillment/dispatch-attempt.test.ts`, `tests/designer/preview-modal.test.ts` and `tests/designer/preview-recipients.test.ts`. See the December 13–14 exchange in `docs/temp/`, especially responses 03 and 04. Release approval remains separate.

## P0 Order readiness

**Start with containment and payment integrity.** Prevent unreliable estimates or unfinished purchase actions from reaching customers. Reject unsupported products before payment authorization. Prioritize stranded holds and interrupted callbacks with the payment repairs. Obtain supplier confirmations separately with approval. Implement each alert with its repair. Apply these checks only to the operations each product uses.

### P0.0 Stop misleading offers and unsafe actions

- [x] **P0.0a · List estimates and purchases.** Keep customer-owned uploads, saved lists and manual orders available. Withhold unverified counts and prices in the summary and footer. Never present simulated data or a failed lookup as a real count. Suppress unsupported save and purchase actions. Explain the available alternatives.
  - Cover the header, new-campaign links, direct page, retry, sign-in and `source=list_builder` entry. A link must never imply recipients were purchased or imported.
  - Distinguish `?source=list_builder` from manual entry by the requested operation. `components/orders/steps/AddressValidationStep.tsx` uses `lib/orders/accuzip-intake.ts` for manual addresses.
  - Manual entry sends `manualRecords` as `listData.records` with `listData.source` set to `list_builder` at `/api/accuzip/upload`. Check ownership and validate the payload. Never block every use of that label or allow a purchase through it.
  - Check the estimate and usage routes plus AccuZIP count, search and create-list paths. Prevent unapproved supplier requests even through direct or older clients. Keep ordinary order validation separate.
  - Pass when disabled or unavailable sourcing returns a clear status, no invented total, no supplier call and no new order. Verify that existing drafts still open. Use P2 for reopening.
  - [x] [Saved recipient checks](../../docs/development-history.md#saved-recipients-and-list-recovery) include the older builder. Keep criteria validation separate from supplier availability. Withhold counts and estimates after empty, valid and failed searches.
  - Test a manual batch, eligible reuse, an uploaded list and a saved list alongside blocked sourcing requests. Require zero supplier calls for disabled sourcing. Use simulated validation for valid orders.
- [ ] **P0.0b · Catalog and price integrity.** Reconcile the homepage, active admin rates, designer, quote, checkout, invoice and printer options. Publish only their supported combinations. Remove unavailable choices or explain the restriction before design work. Block unknown formats instead of substituting a 4×6 postcard.
  - Use the [corrected supplier postage schedule](../../dev-docs/redstone-requirements.md#postage-reconciliation) for internal estimates. It replaces the spreadsheet comparison and the $0.74 quote. Separate retail eligibility, postage and the print floor. No change to checkout or customer rates.
  - [x] Test fictional eligible quantities at 199/200, 249/250 and 499/500, including exclusions, both 4 × 6 labels, 6 × 9 versus 6 × 11 and order-level rounding from four decimals. [Private estimate and comparison](../../docs/postage-estimate-review.md). Confirm actual postage, credits and fees separately before publishing.
  - [x] Match fictional mailing statements, invoice versions and acceptance receipts in the [private staff review](../../docs/postage-reconciliation.md). Verify independent prebilling eligibility, gross rates, discounts, credits and duplicate handling. Quarantine disputed evidence and keep incomplete jobs out of totals.
  - [x] Extract [fictional postage PDFs](../../docs/postage-reconciliation.md#read-fictional-pdfs) locally. Clear old totals and require manual review if any selected file is ambiguous. Check the original versions, totals, discounts, credits and independent acceptance.
  - [x] Rehearse [YLS batching and small orders](../../docs/yls-batching.md) privately. Test both classes separately, compatible matches, individual processing, fee disclosure, time limits, private status, tracking and staff alerts.
  - [x] **P0.0b / B2 / G1 · Smart Batch Planner.** After the regular Redstone login check, verified the [local staff simulation](../../docs/yls-batching.md#smart-batch-planner) from the [saved plan](../../.codex/plans/feature-smart-batch-planner.md). Compared fictional 4 x 6 queues, small groups first, full contribution, stranded orders, deadlines and forecasts against the current planner. Only final eligible pieces with current proofs, confirmed Stripe capture and verified mapping enter candidate runs. YLS and Stripe only. Exclude QuickBooks and defer accounting reports until after launch.
  - [x] **P0.0b / B2 / G1 · Competing staff reservations.** [Two isolated Next.js processes](../../docs/yls-batching.md#competing-staff-reservations) read the same available fictional batch. One saved all three orders. The other reported a conflict. Restart preserved ownership, blocked both retries and an overlapping selection, and left unrelated work available. Test storage only. The staff dashboard still clears its practice selections on exit.
  - [x] **P0.0b / B2 / G1 · Lost batch confirmation.** In a [local simulation](../../docs/yls-batching.md#lost-batch-confirmation), the app stopped after saving a reservation and before sending response headers. Two fresh app processes returned the original reference and all three order IDs to the same fictional reviewer. No new reservation or assignment occurred. Missing or mismatched evidence requires review.
  - [x] **P0.0b / B2 / G1 · Batch reservation backup restore.** The [local recovery simulation](../../docs/yls-batching.md#batch-reservation-backup-restore) restored a pre-save app backup with zero local reservation receipts. A separate acceptance record preserved one owner and all three orders through new app starts. Original, competing and overlapping attempts stayed blocked. Exact recovery returned the original reference without writing.
  - [x] **P0.0b / B2 / G1 · Batch reservation rollback hold.** In the [local rehearsal](../../docs/yls-batching.md#batch-reservation-rollback-hold), both pre-save histories lost the reservation. A surviving checkpoint required staff review across stale sessions and fresh processes. Returning current copies did not release the hold. No new assignment or confirmation.
  - [x] **P0.0b / B2 / G1 · Batch reservation hold resolution.** The [local staff exercise](../../docs/yls-batching.md#batch-reservation-hold-resolution) verified both recovered histories against the checkpoint, fresh evidence and a single-use approval. Only one of two competing processes confirmed the original reservation. Restarts retained the same owner, reference and order set. Unauthorized, stale, reused and incomplete decisions failed. No new assignment or production release.
  - [x] **P0.0b / B2 / G1 · Interrupted batch confirmation.** The [local exercise](../../docs/yls-batching.md#interrupted-batch-confirmation) verified a worker exit after approval consumption. A second fictional reviewer used new evidence and a new approval to confirm the original reservation once. Restarts blocked both approval replays, incomplete evidence and duplicate reservations. A second interruption stays held.
  - [x] **P0.0b / B2 / G1 · Batch reservation recovery timeline.** Verified [seven fictional events](../../docs/yls-batching.md#batch-reservation-recovery-timeline) against the interrupted rehearsal. The read-only staff view cleared on sign-out and loss of either platform role. Both roles passed local browser checks with no reappearance on reload.
  - [x] **P0.0b / B2 / G1 · Batch history after an account switch.** The [local exercise](../../docs/yls-batching.md#batch-history-after-an-account-switch) denied non-staff access on dashboard navigation. Chrome restored the original staff timeline document six times across both roles and directions without revealing details.
  - [x] **P0.0b / B2 / G1 · Batch history through regular login.** Both staff roles used the [ordinary YLS login and logout controls](../../docs/yls-batching.md#batch-history-through-regular-login). Dashboard navigation denied non-staff access. Four original staff document restores on the separate timeline showed no stale details.
  - [x] **P0.0b / B2 / G1 · Shared batch reservations.** The [disposable PostgreSQL exercise](../../docs/yls-batching.md#shared-batch-reservations) verified private access, server-reviewed choices, mutual exclusion with individual dispatch, 100 forced concurrent contests, restart, recovery approvals, staff controls and sign-out. Simulated staff and orders on one computer only. The ordinary dashboard and existing databases stay unchanged.
  - [x] **P0.0b / B2 / G1 · Isolated batch workers and checkpoint recovery.** [Two simulated staff clients](../../docs/development-history.md#isolated-batch-workers-and-checkpoint-recovery) on one computer competed for overlapping orders. One complete reservation survived a lost reply and both clients losing their files. The checkpoint detected a database and acceptance rollback across restart. Require staff review and exact records. [Runbook](../../docs/yls-batching.md#isolated-batch-workers-and-checkpoint-recovery). Two physical computers, separate hardware and network failure remain unverified.
  - [ ] **B2 / G1 · Before customer batching.** Verify independent recovery storage, application credentials with minimum privileges, authentication and separate computers. Require an authorized shared store with atomic order assignment, access controls, recovery checks and current P0.4–P0.9 evidence at acceptance and release. Require approved historical replay before automation, independent postal evidence, supplier confirmation of mapping, rates, minimums and deadlines, manual authorization and separate production approval.
  - [x] Rehearse the original Economy choices, configurable timing and profitable waivers. Revision .3 supersedes the day-seven stop in .2.
  - [x] Test the [revised Economy check-in](../../dev-docs/redstone-requirements.md#yls-batching-and-small-orders). Keep matching during silence. Preview weekly reminders and all three choices. Test retries, later matches, conflicting actions and expired holds without live actions.
  - [x] [Restore the app](../../docs/yls-batching.md#restore-before-the-redstone-credit) from a backup taken before a fictional Redstone credit. Verify the separate acceptance record prevents duplicate posting without changing customer charges.
  - [x] Restore both pre-credit backups. Verify the [Redstone checkpoint](../../docs/yls-batching.md#redstone-rollback-checkpoint) detects the restored permission, blocks reads and posting, and keeps the staff hold across restarts and the return of newer files.
  - [x] Rehearse [staff resolution](../../docs/yls-batching.md#staff-resolution-of-a-redstone-hold) with both retained records, fresh fictional supplier evidence and an independent single-use approval. Reject unauthorized decisions and duplicates. Recheck on restart. Hold another rollback.
  - [x] Rehearse [interrupted confirmation](../../docs/yls-batching.md#interrupted-redstone-staff-decision) after the first approval is spent. Require an observed stop, a different reviewer, fresh fictional evidence and a new approval. Block both approvals on reuse, including loss of a spend receipt.
  - [x] Display the [Redstone recovery timeline](../../docs/yls-batching.md#redstone-credit-recovery-timeline) to authorized local staff. Compare all six events with the interruption exercise. Show one credit and unchanged charges. Exclude actions, private approval records and customer details.
  - [x] Simulate [100 Economy postcards](../../docs/yls-batching.md#one-hundred-postcards-without-a-reply) through 21 days without a reply. Test a later match against print and postal targets. Keep expired, unconfirmed and unapproved orders intact and out of printing. Verify a valid capture separately.
  - [x] Rehearse a [separate late credit](../../docs/yls-batching.md#late-credit-and-restart), restart the local app, replay the original invoice and confirm one credit with unchanged customer charges.
  - [ ] Before production, verify independent retention of the checkpoint and review history, actual staff access controls, disaster recovery, concurrent credits and repeated interruptions. Require durable notification history and fee records across restarts. No direct customer access or real transactions are approved.
  - [x] Determine [presort eligibility](../../docs/postage-estimate-review.md#automatic-presort-review) from the final fictional list and independent evidence. Reject stale, foreign and conflicting records. Keep grouping, print minimums and customer fees separate from postal qualification.
  - [x] Reconcile [one combined fictional invoice](../../docs/yls-batching.md#combined-invoice-rehearsal) with the statement and acceptance receipt for three private Yellow Letter orders. Verify shared line rounding, direct costs, credit ownership, repeated evidence, a loss within a profitable run and scoped customer views in tests.
  - [ ] Verify real document layouts separately before any approved intake. Confirm combined artwork, lists, supplier support, per-job allocations, final adjustments, discounts, effective rates and qualification receipts. Verify letter minimums, lead time, calendar and cutoffs. Require approval for customer disclosures, guarantees and any Economy fallback. No simulation authorizes payment, customer prices or release.
  - The December 15 [public pricing review](../../docs/development-history.md#postcard-costs-and-mailing-layout) found $1.25 per First Class 4×6 below 250 pieces. This supersedes the old $0.95 example. The historical $1.18 calculation remains a test case. Verify hosted rates, postage, stock and finish before publishing.
  - [Local rate checks](../../docs/development-history.md#catalog-and-checkout-prices) passed with simulated products. Each check uses one complete set of active prices. A changed product revision or price invalidates approval. The catalog remains empty. The form and server require 250 deliverable postcards or 200 letters for Standard and discounted First Class. Verify approved combinations before publishing.
  - [x] [Local product and price checks](../../docs/development-history.md#current-design-and-price-checks) preserved the selected artwork and stopped stale or missing estimates on both wizard tabs. The gallery identifies 14 writing ideas. No price, product, printer or customer access was enabled.
  - The previous default was the 8.5×11 Real Estate Flyer (`letter_8_5x11`). New designs now use the first approved format or pause when none qualifies. Saved designs keep their format.
  - The 6×9 constant in `components/designer/mail-spec.ts` does not set that initial template. Both 6×9 and 6×11 lack default printing rates. Checkout includes 5×7 and folded letters absent from the designer format set.
  - Open a new blank order design on the first approved product with active rates and verified printer support. Show an unavailable state if none qualifies. Preserve existing drafts, saved formats and explicit template selections. Test supported and rejected combinations.
  - Test price changes, missing rates and unavailable configuration. Require a fresh quote and explicit agreement for changed terms. No hidden fallback to a cheaper or more expensive product.
  - Review public claims for free address checks, skip tracing, mail tracking, list formatting and parsing. Require an available service, approved price and delivery evidence for each claim.
- [ ] **P0.0c · Trustworthy saves and send history.** Withhold unverified list creation and editing, unsupported repeat sends, misleading activity and false verification claims. Test UI and direct callers. Confirm persistence after reload. Require real fulfillment evidence before marking a piece sent.
  - [x] [Local standalone import checks](../../docs/development-history.md#standalone-spreadsheet-imports) confirmed the schema mismatch. Block new imports and fail queued imports without counting unsaved rows as successful. Preserve the separate order upload path.
  - [x] [Standalone CSV and list checks](../../docs/development-history.md#standalone-csv-and-list-controls) verified local containment before reading any rows. The older list dialogs, list tag actions and simulated formatting, fill, replace and parse controls no longer imply a save. See the [Private list checks](../../docs/development-history.md#private-list-manager-sessions) for follow-up.
  - [x] [Private list checks](../../docs/development-history.md#private-list-manager-sessions) verified independent selections, page counts and saved single-row edits on fictional lists. Deny mixed or incomplete pages. Keep ambiguous writes on hold and recheck saved records before retrying. Test destructive actions separately.
  - [x] [Saved recipient checks](../../docs/development-history.md#saved-recipients-and-list-recovery) verified private version summaries, exclusions, inactive lists, stale changes and cancellation races. Withhold bulk updates, deletion, restores and unverifiable job results. Preserve the supported single-row and order paths.
  - [x] [Current sender checks](../../docs/development-history.md#current-senders-through-checkout) verified owner-only card selection, interrupted saves and late changes through the simulated payment and printer checks. Recheck real browser rendering and integrated Auth separately.
  - [ ] Before reopening standalone imports, confirm list permissions and data retention. Require verified persistence, owner-only reload, accurate counts, partial-write recovery and safe retry under the approved policies.
  - The [Excel import checks](../../docs/development-history.md#excel-address-import) verified formatted ZIPs in preview and save requests. Separate database checks verified owner visibility, counts and unit labels. The full rollout remains on hold.
  - [x] **P0.0c / G2 · Local order upload.** [Recovery checks](../../docs/development-history.md#mailing-field-and-upload-recovery) exercised the mapping step, authenticated route, publication, sign-out and owner reload with isolated accounts. Simultaneous saves and an interrupted confirmation recovered one complete list per open file attempt. Re-selecting a file starts another attempt. Check saved lists first.
  - The [501-row rehearsal](../../docs/development-history.md#upload-visibility-and-payment-deadlines) checked required mappings, incomplete uploads and owner-only validation reload. Separate database checks confirmed saved counts and isolation. Verify the deployed trigger and the complete signed-in path before rollout.
  - Preserve genuine order imports and edits. Keep duplicate removal and restoration on hold until verified changes and complete backups include the affected recipients. No success message may outlive a failed write.
  - [x] [Release and shipment checks](../../docs/development-history.md#release-and-shipment-history) held unconfirmed status changes, tracking and notices in the owner history and staff dispatch panel. The [dashboard and history](../../docs/development-history.md#release-and-shipment-history) also check viewer identity, pagination and missing counts in local fixtures. Check historical campaign entries and staff summaries independently.
  - [x] **P0.0c / G1 / G4.** [Local staff checks](../../docs/development-history.md#staff-order-history-and-recovery) reconciled fictional order, account and incident views with the owner history. Missing evidence requires review. Check integrated sessions and historical data independently.
  - [x] **P0.0c / G1 / G4–G5.** [Staff dashboard checks](../../docs/development-history.md#staff-dashboard-and-service-checks) covered exact record counts, UTC capture dates, incomplete refunds, ambiguous totals and private reads. The status page verifies the staff read only. No validation service, payment provider or hosting environment was checked.
  - Compare historical campaign records against dispatch evidence. Flag uncertainty for review. Never trigger a new production job to correct a status.

Evidence includes `app/mailing-services/build-lists/page.tsx`, `hooks/use-list-estimate.ts`, `lib/api/accuzip/count.ts` and `lib/api/accuzip/fetch.ts`.
Check `components/designer/mail-spec.ts`, `lib/orders/mailing-options.ts`, `lib/orders/pricing-config.ts` and `lib/fulfillment/redstone-core.ts` for product compatibility.

### P0.1 through P0.9

**December 15 local evidence.** See [payment, validation, fulfillment and incident drills](../../docs/development-history.md#phase-0-order-readiness).
The first product still needs printer acceptance, approved costs, account reconciliation and a complete customer rehearsal.
Use the owner’s B6 sequence and B9 response times. Kim is the backup. Keep the pilot closed pending a handoff drill, verified delivery and separate approval.

The following checks apply before opening each affected customer workflow. Run low-cost failure simulations first.
**Historical payment records.** Rob confirmed YellowLetterShop ending in `ijLY`. The [new local test pair](../../docs/development-history.md#yellowlettershop-test-connection) passed a test SetupIntent read and cancellation. The [test review](../../docs/development-history.md#stripe-account-review) found none of the nine historical references in that account. The [approved live review](../../docs/development-history.md#stripe-account-verification) found none of the five without mode evidence.

The [December 18 reconciliation](../../docs/development-history.md#historical-payment-and-validation-reconciliation) confirmed six test captures, one expired authorization and one open test hold in the previous account. The expired hold explains the refund field. Verify the open hold after expiry with separate authorization. One capture lacks ownership evidence and one additional local capture appears simulated. Preserve all nine outside fulfillment. Six local captures lack recorded printer acceptance. Use `scripts/order-review.sql` for read-only P0.8 triage.

Start P0.3 with P0.1 and P0.2. Check production capability before authorization. Complete proof, capture and release checks with P0.4–P0.7.

  - [x] **P0.0c.** [Staff account history and credit checks](../../docs/development-history.md#staff-account-history-and-credit-checks) corrected misleading directory counts, unavailable status, unsupported credit balances and unverified delivery claims. Follow an account to its older orders. Require an independent read before clearing staff changes.
  - [x] **P0.0c.** [Personal tag history and media counts](../../docs/development-history.md#personal-tag-history-and-media-counts) verified the original tag, write result and fresh read. One insert and one reviewed edit won concurrent attempts in disposable PostgreSQL.
  - [x] **P0.0c.** [Mailing list filters and personal tags](../../docs/development-history.md#mailing-list-filters-and-personal-tags) verified the active list directory and saved associations. Incomplete filters and invalid edits cannot silently reappear.
  - [x] **P0.0c.** [Personal files and interrupted edits](../../docs/development-history.md#personal-files-and-interrupted-edits) verified personal records and interrupted changes locally. Metadata cannot grant file access.
  - [x] **P0.0c.** [Interrupted order draft saves](../../docs/development-history.md#interrupted-order-draft-saves) retained one draft over lost responses, retry and reload. A reservation without a payment reference held the editor. Keep database serialization open.
- [ ] **P0.1 · Match payments to orders.** Load the payment from the intended order. Check the customer, operator authority, amount, currency, quote, proof decision, hold expiry and state before capture. Check the original charge and refundable balance before refunding. A mismatched ID must cause zero provider calls. Confirm exactly one intended row changed. Test both staff and customer actions, wrong accounts, stale revisions, duplicate clicks and competing requests.
  - [Local charge checks](../../docs/development-history.md#original-charge-verification) bind the charge to the hold deadline. Interrupted checkout, notification disagreement and refund recovery passed with simulated Stripe. The isolated database passed 44 migrations and 15 assertion files. Verify the schema before enabling checkout. Preserve older attempts without a confirmed charge for manual review.
  - [Installed payment recovery](../../docs/development-history.md#local-payment-installation-and-printer-template) passed on the 42-migration local database. Only `20261215190229` was added. Both list changes remain rolled back. Twelve isolated races retained one charge and one decision each. No live provider action.
  - Trace `app/api/admin/orders/[orderId]/payment/route.ts`, `lib/admin/order-service.ts`, `app/api/payments/intent/route.ts` and `lib/payments/intent-metadata.ts`. Exercise abandoned and intentionally repeated orders with identical quote inputs. Keep retries on one attempt. Give a new purchase its own identity.
  - Before creating or confirming a payment intent, run the server checks in P0.3 for staff and customer requests. Reject unsupported orders before any hold. Recheck eligibility at capture, including direct requests and retries.
  - [x] **P0.1–P0.3.** [Local staff checks](../../docs/development-history.md#staff-order-history-and-recovery) held overlapping refund reservations, changed balances, incomplete history and lost or unlinked receipts. A reservation arriving during the charge check stopped printer handoff. Verify integrated locking and recovery separately.
  - [x] **P0.1–P0.3.** [Original checkout recovery](../../docs/development-history.md#recover-the-original-checkout) restored only the original same-owner hold after a lost association. Current draft contents and the exact server review must agree. A reserved capture without timely proof approval needs staff review. Paid recovery preserves the first timestamps and rechecks refunds. Rehearse integrated concurrency separately.
  - [x] **P0.1.** [Pending checkout protection](../../docs/development-history.md#pending-checkout-protection) kept the reviewed draft and exact sample through competing saves, order linking, interrupted closure and restart. Disposable migration only. Plan rollout separately.
  - [x] [Checkout owner at each step](../../docs/development-history.md#checkout-owner-at-each-step) checked the viewer, linked billing customer, card, payment and retained references through simulated interruptions. External behavior remains unverified.
- [ ] **P0.2 · Recover money movements.** Record each operation and provider refund ID. Acknowledge durable receipt separately from successful processing. Distinguish pending, failed and completed refunds. Concurrent $3 and $4 refunds must total $7. Use valid provider reasons and separate staff notes. Reconcile missing writes, unmatched orders, disputes and lost replies. Replaying a delayed capture must keep a refunded order refunded. Keep printer cancellation separate. Recover an authorized payment even when inserting the order fails. Preserve a retryable attempt before provider contact.
- [ ] **P0.3 · Check production readiness before authorization, capture and release.** Apply the following checks on the server. Keep customer and staff actions subject to the same rules.
  - [x] **P0.1 / P0.3 / P0.5 / P0.7 / G2 · Late changes, local.** [Interrupted review and payment checks](../../docs/development-history.md#late-recipient-changes-before-payment-and-handoff) held changed recipients during checkout, proof recovery, the final payment read and paid package rendering. A lost capture reply never permits bypassing exclusions. Keep the original approval deadline. Changes after the last check still need staff reconciliation.
  - **Local controls, P0.3, P0.4 and P0.7.** Block new payment holds and proof acceptance when the proof-only route is unverified. Preserve payment recovery. Credentials cannot enable new paid validation. Staff cannot release or retry a proof-only handoff. [Checks and limits](../../docs/development-history.md#local-shadow-review).
  - **Before authorization.** Verify the size, rate, eligible recipients, quantity, artwork, options and printer capability. Reject personalized batches if YLS can produce only a sample. Unknown capability must stop checkout. Test that a blocked two-recipient order creates no payment intent, hold, charge or printer job.
  - **Before capture.** Show the official proof after submission. Recheck eligibility and production capability. Verify the customer's approved revision, quote, files and recoverable handoff. Require matched output for each personalized piece or a verified printer merge. Test changed capabilities after authorization.
  - **Two releases.** Confirm successful capture for this exact revision. Release files only for proof preparation after the supplier verifies a mandatory hold. Verify the latest merged proof before separate written production approval. Run G2, cancellation, refund, payment and hold checks at both boundaries. Track paid orders without dispatch and submitted orders without proofs. Reconcile unused holds.
  - Record the provider's capture deadline and set an earlier decision cutoff. Keep proof access, approval validity and payment expiry separate. Track rendering, private file storage, link signing and notification separately. Resume the missing step on the same order. Never replace approved bytes during recovery.
  - Alert the operator and customer when the proof stalls. Allow cancellation without a PDF. Release an unused hold on terminal failure, rejection, cancellation or cutoff. Reconcile uncertain releases and captures before retry. Require fresh consent for a new hold and a fresh decision on the current quote and proof. Never renew silently.
  - Test a failed render, failed signing, duplicate submission, delayed approval, cancellation before approval and expiry during capture. Apply the same checks to staff actions. A canceled hold must show a recovery action and allow no capture or dispatch. A lost capture reply must resolve to one confirmed outcome before production.
  - [x] **P0.3 / G1.** [Proof publication and customer notices](../../docs/development-history.md#proof-publication-and-customer-notices) rechecked the order owner, quantity, amount, current hold and proof decision around local publication and notice claims. Two PostgreSQL sessions waited on the same row and replayed four scenarios after restart with no extra notice. A notice failure did not repeat a saved order or payment.
- [x] **P0.4.** [Shared request and budget checks](../../docs/development-history.md#shared-request-and-budget-checks) reserved the final fictional cents and final job separately under contention. Actual validation remains off.
  - [x] **P0.0c.** [Verified upload publication](../../docs/development-history.md#verified-upload-publication) withheld a changed row 501 and checked concurrent saves, team changes and missing or incorrect replies. Existing databases remain unchanged.
- [ ] **P0.4 · Verify addresses and recover jobs.** Match each address version, owner, selection, purpose, validation age and rules. Test vacancy, false positives, no-stat and its exceptions, D/S, incomplete and contradictory results. Review a changed unit even when the count is unchanged. Invalidate stale approval. Save the AccuZIP job ID immediately after upload. Resume known jobs. Reconcile unknown outcomes before resubmitting. Verify fees, hosting limits and eligible reuse.
  - [x] **Signed-in history (B3 / B4).** In the [local browser check](../../docs/credit-history-revocation.md), both administrator roles lost all six events automatically while remaining signed in. Denied reloads returned no history. Keep failed, stale or stalled checks hidden. Timing remains dependent on browser and server response.
  - [x] **Two-tab revocation (B3 / B4).** [Local sessions](../../docs/credit-history-revocation.md#two-tab-exercise) cleared simultaneous active views and verified both roles with a hidden tab. Eight returns, including the first frame, showed no old details.
  - [x] **Sign-out and browser history (B3 / B4).** [Local Back and Forward checks](../../docs/credit-history-revocation.md#sign-out-and-browser-history) withheld history for both roles after sign-out in another tab. Four fresh dashboard loads and four confirmed credit component restores showed no old credit details. Hosted behavior remains unverified.
  - [x] **Account switch (B3 / B4).** [Local non-staff checks](../../docs/credit-history-revocation.md#staff-to-non-staff-account-switch) verified a different signed-in user after both staff roles. Four dashboard redirects and four original credit document restores withheld history through Back and Forward. Hosted behavior remains unverified.
  - [x] **G1 / regular local sign-in.** [Two browser account switches](../../docs/credit-history-revocation.md#regular-yls-login) exposed retained login fields and stale admin navigation. Clear the forms and refresh routes at logout. Verify the next identity and all three staff reads independently.
  - [x] **G1 / Redstone credit access.** [Local browser checks](../../docs/credit-history-revocation.md#redstone-timeline-access) verified removal on role loss, cross-tab sign-out and the regular logout menu. Prevent Reload from restoring details during logout.
  - [x] **G1 / Redstone account switch.** [Five cached page restores](../../docs/credit-history-revocation.md#redstone-history-after-switching-accounts) showed no previous credit details after either staff role switched to a non-staff account. Both directions and first frames checked locally.
  - [x] **G1 / regular Redstone login.** [Ordinary login and logout](../../docs/credit-history-revocation.md#redstone-history-through-regular-login) denied dashboard access after switching accounts. Four original component page restores stayed clear in both directions. Hosted behavior remains unverified.
  - [x] **Local billing boundaries (B3 / B4).** YLS and Tessaras matched nine provisional bands across 1,000,000 original row counts, including one header. Both simulations matched 234 download scenarios. [Checks and limits](../../docs/accuzip-integration.md#local-billing-boundaries). Hold exact equality at 50%, uncertain JSON eligibility and retrieval at 45 days. Keep YLS limits unchanged.
  - [x] **December 21 local billing exercise.** [YLS scenarios](../../tests/orders/accuzip-monthly-evidence.test.ts) distinguish the test waiver from an ordinary month, standard status from Advanced Quotes and original jobs from repeat evidence. Hold threshold conflicts, unknown amounts and header counting for review. Earlier joint results do not cover these new cases.
  - **Eric’s reply.** The elective month remains inactive. Full downloads carry no ratio fees during that month. January 31 was illustrative. For ordinary months below half downloaded, estimate 10% on undownloaded jobs only. One downloaded $4 job and ten undownloaded total $8. Standard QUOTE checks are exempt from Advanced Quote charges. Both fees can apply below half. Hold exact equality. Billing near the first covers the prior month. No setup, monthly minimum or base fee. AccuTrace is optional and included. Extras use credits. YLS owns PAF renewal with the same ID and a fresh 365 days without carryover.
  - [x] **ZIP+4 distribution.** [Reconcile authorized final pieces](../../docs/accuzip-integration.md#postage-inputs) with fictional CASS output. Preserve leading zeroes and legitimate repeats. Hold unresolved rows. Invalidate eligibility on changes. No automatic quote, PAF sharing or use of licensed lists.
  - [ ] **Supplier reconciliation.** Match each historical job to a statement. Verify charges, exclusions, minimums, repeats, reporting period, small-list terms and shared limits before considering a connected test. Require separate authorization for access, trial or spend.
  - **PAF scope.** The [local PAF-1 exchange](../../docs/paf-v1.md) excludes signup, ordinary CASS and independent checkout. Verify owner approval and the separate team link before every simulated NCOALink attempt. Hold unverifiable requests. Preserve B3, B4 and Melissa single-use limits. All three historical AccuZIP attempts still need supplier evidence.
  - **Owner decision (B3).** Exclude fresh single-address validation. Permit genuine batches of two or more within verified limits and eligible reuse. One verified recipient may still qualify for a one-piece order, including one remaining after batch review.
  - [x] **Local policy (B3 / B4).** Rehearse reuse, one approved new check per draft, five total batches and $20 total reservations. Include validation with mailing. No separate purchase, credit, paid call or trial activation.
  - [x] **YLS single-use reservations (B3 / B4).** The [local rehearsal](../../docs/accuzip-integration.md#single-use-billing-reservations) binds product, owner, draft, job, list revision, selection and cost. CASS and NCOALink share one simulated budget. Seven two-process races each produced one winner. A lost reply holds the original reservation.
  - [x] **Joint reservation checks.** Both apps passed the same ten fictional cases. [Verification record](../../docs/development-history.md#single-use-billing-reservations). Keep the customer rules and ledgers separate.
  - [x] **Staff reconciliation.** Both local dashboards passed checks for interrupted jobs, fictional statement review, duplicate holds and one-time decisions. [Results and limits](../../docs/development-history.md#staff-reconciliation-dashboard) · [Local workflow and recovery](../../docs/accuzip-integration.md#staff-reconciliation-dashboard). The three original attempts still require supplier evidence.
  - [x] **Joint month-end reconciliation.** Both apps held the same duplicate receipt. A fictional correction produced three unique expenses totaling $3, with no replay additions. The unsupported Tessaras job remains held. [Combined evidence and limits](../../docs/development-history.md#joint-month-end-reconciliation).
  - [x] **January receipt rollover.** Both apps recognized December’s receipt after restart. Each calculated $2 in new expenses and $5 across both months. A second restart and replay added nothing. [Restart evidence and limits](../../docs/development-history.md#january-receipt-rollover).
  - [x] **January supplier credit.** The $1 note corrected the duplicate on the $3 statement. Both apps kept $5 of cumulative expenses, the T2 hold and unchanged customer balances in the simulation. Replay after restart added nothing. [Evidence and limits](../../docs/development-history.md#january-supplier-credit).
  - [x] **Supplier credit restore.** Both apps recognized independent acceptance after restoring backups without the credit or its checkpoint. Neither the normal retry nor a second replay posted it again. [Restore evidence and limits](../../docs/development-history.md#restore-before-the-supplier-credit).
  - [x] **Combined credit rollback.** Both apps detected a rollback of the acceptance and application records using separately retained evidence. Retries, restart and the return of current files could not lift the staff hold. [Combined test and limits](../../docs/development-history.md#combined-credit-rollback).
  - [x] **Staff resolution of a credit hold.** Both apps [confirmed the original credit](../../docs/development-history.md#staff-resolution-of-the-credit-hold) once against complete fictional evidence. Both rejected unauthorized or reused approvals, retained T2 and prevented a second credit after restart. [Rehearsal and limits](../../docs/accuzip-integration.md#staff-resolution-of-a-credit-hold).
  - [x] **Interrupted credit confirmation.** Both apps verified the first process stopped after consuming its approval. They required fresh evidence, a different reviewer and a new approval. Both decisions stayed on record and neither could be reused. [Joint results](../../docs/development-history.md#interrupted-credit-confirmation) · [Rehearsal and limits](../../docs/accuzip-integration.md#interrupted-credit-confirmation).
  - [x] **Local YLS and Tessaras credit timelines.** Authorized staff can inspect [read-only recovery events](../../docs/accuzip-integration.md#credit-recovery-timeline). Show both approvals, the verified interruption and the replacement evidence. Only confirmation completes the history. Keep the disputed claim separate. [Cross-app checks and limits](../../docs/development-history.md#staff-credit-recovery-timelines).
  - [ ] **Supplier requirements review.** Before any connected use, reconcile the [written requirements and simulation gaps](../../docs/accuzip-integration.md#written-requirements-and-simulation-gaps). Keep nine provisional tiers and current limits. Resolve the conflicting maximum, padding treatment, missing receipts, JSON and repeat accounting. No new pricing or usage test is authorized by this entry.
  - [ ] Before real use, verify an authoritative account-wide reservation across applications, independent recovery storage, concurrent limits, supplier receipt lookup, reporting and separate spending approval. A fictional history cannot authorize real uploads.
  - [Local history checks](../../docs/development-history.md#address-reuse-and-shipment-review) block reuse if an unread batch could dispute the latest result. Tests cover both the eight-job and 500-row limits. Provider cost and capacity remain open.
  - [Local recovery checks](../../docs/development-history.md#validation-fee-review-and-batch-recovery) stop certification and downloads while processing is incomplete. Confirm the actual billing tier and reconcile December attempts. No new provider test is authorized.
  - Test a single address with missing, expired, changed or unauthorized evidence. Explain why validation is unavailable. Preserve the draft. Make no provider call even with a separate key configured. Never pad a list or bypass validation.
  - Separate the local validation job from the supplier job and any validation purchase. Verify the owner, list revision, submitted rows, price and spend approval before a billable call. Bound retries and reuse by policy. Verify cached results retain the original validation time and current recipient identity.
  - [x] **P0.4.** [Mailing exclusions before validation](../../docs/development-history.md#mailing-exclusions-before-validation) held owner-specific exclusions through validation, reuse, interrupted receipt recovery and checkout in fictional tests. Check again before use.
  - [x] **P0.4.** [Private review of saved validation results](../../docs/development-history.md#private-review-of-saved-validation-results) tested current selection, source, exclusions, expiration and unresolved jobs without creating another validation.
  - [x] **P0.4.** [Order wizard validation recovery](../../docs/development-history.md#order-wizard-validation-recovery) preserved a blocked receipt through failed reads, saved drafts and retries. Expiry stopped approval and preserved an existing simulated payment hold.
  - [x] **P0.4.** [Saved job status and recipient privacy](../../docs/development-history.md#saved-job-status-and-recipient-privacy) held expired, conflicting and pending jobs. The retired full report cannot return accepted contacts or internal diagnostics.
  - [x] **P0.4.** [Current designer recipient](../../docs/development-history.md#current-designer-recipient) checked the selected deliverable, saved mailing, exclusions and draft before exposing a personalized designer sample. Synthetic validation only.
  - [x] [Signed in preview history](../../docs/development-history.md#signed-in-preview-history) exercised the regular review step in a desktop and phone browser layout. Customer sign-out removed both previews and cleared the review controls. Actual approval and production checks remain separate.
- [ ] **P0.5 · Freeze the production package.** Bind approval to an immutable PDF revision, checksum, quantity, options and stable piece references. Match the final printer file and artwork by reference before release. Preserve Unicode, punctuation, quotes, units, joint and company names and leading zeros. Reject duplicate headers and unsafe spreadsheet values. Hold unsupported conversions for review. Omit unrelated email, phone and internal source IDs.
  - Bind the private ZIP+4 distribution and eligibility to this exact selection, recipient versions and mailing date. Recompute on correction, exclusion, format or service change. Aggregation cannot determine exact postage.
  - **Static 4 x 6 only.** [Local checks](../../docs/development-history.md#postcard-text-and-proof-verification) compare the stored PDF with a new render before capture and handoff. Preserve the exact bytes, source, rendering inputs, print option, customer, approval time, list version, merge definitions and checksums. Require a new approval for changed content. See [proof reference and audit rules](../../dev-docs/redstone-proof-review.md).
  - [x] **P0.5 · Hosted proof privacy.** [Made the proof bucket private](../../docs/development-history.md#hosted-proof-privacy) and verified that all 12 PDF versions and both approved order links survived. Tested anonymous denial, signed access, expiry and removal with fiction. The [daily PC task](../../docs/proof-storage-retention.md) ran with zero candidates. Only explicitly marked new previews qualify after 30 days plus seven days under review and a fresh check. Previous public access cannot be reconstructed.
  - [x] **P0.5 · Customer proof isolation, local.** [Two-account retest](../../docs/development-history.md#customer-proof-isolation) passed four owner PDFs and all eight cross-account and guest denials. Switching accounts and using Back and Forward cleared old proofs and order links. No app deployment.
  - [x] **P0.5 / G2 · Selected fields, local.** [Printer file checks](../../docs/development-history.md#mailing-field-and-upload-recovery) verified original row order, explicit company selection, exclusions, safe headings, checksums and printer file readback. Hold ambiguous historical mappings and unsupported conversions. Printer acceptance is outstanding.
  - [x] **P0.5 · Staff recognition after restore, local.** [Two-person recovery](../../docs/development-history.md#staff-reconciliation-of-restored-proofs) recognized each original fictional approval once after interruption, restart and another restore. Require fresh evidence from both reviewers. Keep gaps, uncertain receipts, outdated evidence and competing confirmations on hold. No payment, portal action or production permission follows from recognition.
  - [x] **P0.5 · Proof approval rollback detection, local.** The [restore exercise](../../docs/development-history.md#proof-approval-rollback-detection) restored both fictional application histories to before approval. An independent checkpoint outside each backup held two open sessions and four fresh attempts for staff review. Local staff recognition is verified separately. Independent host protection remains open.
  - [x] **P0.5 · Combined proof restart recovery, local.** [Five restarts](../../docs/development-history.md#combined-proof-restart-recovery) retained supersession, rejection and consumption for both fictional batches. A new session requires a fresh complete comparison of the latest pending revision. Each job allowed one simulated decision. The separate restore exercise covers local application rollback. Supplier recovery remains unverified.
  - [x] **P0.5 · Combined printer proof comparison, local.** [Combined PDF checks](../../docs/development-history.md#combined-printer-proof-comparison) held 31 faulty deliveries. Require exact page identity, sequence, side, content and mailing manifest. Compare the entire corrected revision against the original individual pieces. Only one simulated decision can follow a match. Keep all production approvals separate.
  - [x] **P0.5 · Personalized recipient verification, local.** [Personalized piece checks](../../docs/development-history.md#personalized-recipient-verification) matched six fictional pieces across 15 pages. Compare original, validated and frozen recipients, the approved mailing file and every side and address by reference. Hold the whole mailing on missing, repeated, mismatched or stale evidence. The first-recipient sample and local results cannot authorize dispatch.
  - [x] **P0.5 · Server checkout approval, local.** [Evidence](../../docs/development-history.md#server-checkout-approval) links the authenticated owner, active saved draft revision and content, downloaded PDF, displayed pages, trusted price and original 30-minute deadline. Require the current server receipt before payment setup, authorization or a new order. Preserve submitted-order recovery and separate final proof approval. Verified using fictional orders and disposable databases only. No regular migration or release.
  - [x] **P0.5 · Checkout preview retries, local.** [Recovery and review checks](../../docs/development-history.md#checkout-preview-retry-and-review) cover expired and interrupted samples, stale responses, account changes and save conflicts. Require a fresh PDF from the current owner's latest saved draft. Check the saved version before display, after all pages render and at confirmation. Clear previous approvals. Preserve the 30-minute limit and cleanup policy. The wizard check does not establish server-side review or authorize payment.
  - [x] **P0.5 · Open preview privacy.** [Local correction and browser test](../../docs/development-history.md#open-preview-session-privacy) verified that logout cleared the editor, sender details and inline checkout PDF. Both account switches, Back, Forward and fresh link denials passed. Preserve the 30-minute access limit. Keep older browser copies with no verified owner out of automatic recovery. No release approval.
  - [x] **P0.5 · Temporary preview links, local.** The [two-customer retest](../../docs/development-history.md#temporary-preview-privacy) passed in the built app with four exact PDFs and all eight cross-account and signed-out denials. Each new read checks the owner, preview type and fixed 30-minute window. The clock boundary was simulated. Positive checkout used fictional eligibility. Keep the pilot closed and leave cleanup and printer links unchanged. No deployment.
  - [ ] **P0.5 · Before customer use.** Review previous exposure. Verify owner-only access through the intended app release and confirm the temporary markers on both writers after separately authorized deployment. Keep old files and links protected. Stop the task before private storage maintenance or changing reference writers.
  - [x] **P0.5 / G4.** [Original checkout recovery](../../docs/development-history.md#recover-the-original-checkout) checked both displayed sides of the current official proof. A changed file, late render or display failure kept first approval closed in a simulated DOM. Actual browser review is open.
  - [x] **P0.5.** [Proof publication and customer notices](../../docs/development-history.md#proof-publication-and-customer-notices) verified immutable object contents before and after saving the private reference, including an interrupted response, changed bytes and competing writers. Owner download and approval use the same file check. Supplier file comparison stays separate.
  - [x] **P0.5.** [Complete image proofs](../../docs/development-history.md#complete-image-proofs) verified two-sided image content, held damaged or incomplete artwork before storage and cleared checkout review locally. Product approval and printer readiness remain open.
  - [x] **P0.5.** [Private artwork recovery](../../docs/development-history.md#private-artwork-recovery) verified exact original file references, independent receipt recovery, owner changes and expiry with fictional content. Require the referenced file at rendering time.
  - [x] **P0.5.** [Private artwork in proofs](../../docs/development-history.md#private-artwork-in-proofs) verified owner-bound originals, exact saved references and late changes in designer and sample rendering. Recheck each issued file when opened.
  - [x] **P0.5.** [Published private previews](../../docs/development-history.md#published-private-previews) held incomplete or changed previews, including the same stored PDF after loss of both the publication receipt and the storage label. No permission to release an order.
  - [x] **P0.5.** [Private media recovery](../../docs/development-history.md#private-media-recovery) checked exact saved PNG and JPEG originals against their receipts before use. No changes to customer approval, payment or release.
  - [x] **P0.5.** [Protected editor display](../../docs/development-history.md#protected-editor-display) coordinated the canvas and PDF bleed for images. The pilot postcard production check still holds images and unsupported content.
  - [x] **P0.5.** [Private image placement](../../docs/development-history.md#private-image-placement) checked explicit placement with fresh owner, time and file checks. Print eligibility stays separate.
  - [x] **P0.5.** [Personalized proof text](../../docs/development-history.md#personalized-proof-text) checked personalized text on both sides, holds before publication and unchanged marked and unmarked static controls.
  - [x] **P0.5.** [Complete table proofs](../../docs/development-history.md#complete-table-proofs) kept invalid table files out of both preview stores. Existing static 4 x 6 controls stayed identical.
  - [x] **P0.5.** [QR proof comparison](../../docs/development-history.md#qr-proof-comparison) compared fictional QR values against the canvas and printed PDF pixels. The 4 x 6 production format remains static and all products stay closed.
- [ ] **P0.6 · Prove each printer option.** Require distinct job instructions and supplier acknowledgment for standard and upgraded stock, finish, color, bleed, postage and delivery. Test every enabled handoff, including email. Block silent defaults. Confirm signed-file retrieval, artwork mapping and access expiry. Two 100-piece examples priced at $118 and $133 produced identical Redstone requests in simulation.
  - Check the [December 21 print quote](../../dev-docs/redstone-requirements.md#postcard-pricing-evidence) by size and stock. The same quoted price applies to 4/4, 4/1 and 1/1. Below 250 pieces use the $50 print floor as a requirement, never an added fee. Confirm the billing unit, aggregation, setup, finishing, discounts and credits before settlement. Do not stack an older gloss surcharge.
  - Treat [A6 and A7 placement](../../dev-docs/redstone-requirements.md#invitation-envelope-guidance) as illustrative. Graphics will prepare templates. Neither has arrived. Require separately marked face and flap limits, margins, bleed, barcode clearance and merged proofs. Requalify a substitution. Keep both sizes unqualified independently of the postcard.
  - Use 100# dull cover, non-gloss. Bind the actual ink specification before quoting. Supply one return address in the fixed artwork and a separate mailing list. Redstone adds recipient information, indicia, postage and barcodes. Validate all added elements. Never mask postal areas.
- [ ] **P0.7 · Prevent duplicate or lost production.** Keep the existing dispatch reservation. Hold uncertain submissions for supplier lookup. Neither timeout nor duplicate ID proves receipt of this revision. Match the supplier job, approved files and quantity before retry.
  - [x] **P0.7 / B5 · First connected fictional order.** [One explicit Boolean test](../../docs/development-history.md#first-connected-redstone-test) returned an exact sandbox receipt. The portal confirmed Pending with production blocked, two pieces, one mailing list and one art file. Temporary private storage was removed. The account-wide Testing switch remains unobserved. Preserve the [request-level checks](../../dev-docs/redstone-requirements.md#first-connected-fictional-order) and application handoff block.
  - [ ] **P0.7 / B5 / B6 · Held test proof.** Zero proofs available. Obtain a test proof on the original job without production release or a duplicate. Verify callbacks, correction, new revision, test approval and receipts separately. No live approval.
  - [Travis confirmed](../../dev-docs/redstone-requirements.md#december-21-api-reply) testing is free. Do not duplicate the access request. Preserve the unique order number. Verify lookup after timeouts, notification mapping to our order number, actual files and the latest revision. Require form notification job ID, current key and proof URLs. Rejection invalidates the key. No blind retry or channel switch.
  - [x] **Fictional proof callbacks.** [Form and rejection tests](../../dev-docs/redstone-proof-review.md#fictional-notification-exercise) require an independently mapped current job, key and complete files. Rejection retires the key. A supplier decision never authorizes payment.
  - Verify the [API contract and unresolved fields](../../dev-docs/redstone-requirements.md#current-api-evidence). Receiving files, accepting an order, releasing a proof and approving production are separate events. A duplicate, timeout or missing decision receipt requires reconciliation. Do not resend by email.
  - Apply G2 after reserving the attempt and immediately before sending to a printer, including email and retries. Stop if the checked revision changes. Never resubmit an uncertain job to correct exclusions. Escalate a late opt-out after handoff for supplier review.
  - Record a durable receipt before acknowledgment. Track application, order update and notification separately. Recover incomplete steps after a crash. Test receipt failure, failure between dispatch and order writes, and a lost acknowledgment. Replays must converge on one consistent order, one shipment notice and one production job.
  - Match the supplier job to the exact dispatch attempt. Verify which correction came last using supplier evidence. An order, status, tracking value or arrival time alone cannot establish freshness. If lookup is unavailable, hold the update for manual confirmation. Never infer a tracking number from a link.
  - [x] **P0.7–P0.8 / B5–B6 · Fictional shipment recovery.** [Local tests](../../docs/development-history.md#release-and-shipment-history) verified separate current receipts and the same attempt through interrupted writes, uncertain notices and corrections. Keep the independent production reader closed until supplier decisions, release effects, receipt storage and transactional recovery are verified.
  - [x] **P0.7–P0.8.** [Local staff checks](../../docs/development-history.md#staff-order-history-and-recovery) covered older interrupted handoffs behind safe failures, a changed reservation before submission and a bounded history of 20 attempts. The disposable incident checks retained unresolved prior work and missing approval evidence. Confirm original supplier receipts independently.
  - Test shipment A, repeat A, corrected tracking B under the same status, late A and a late failure. Preserve verified B on the dispatch and order. Prevent stage reversal, repeat notices, extra financial effects and unintended resubmission.
- [ ] **P0.8 · Make failures visible.** Before beta, assign a named responder, deadline, escalation and recovery action per alert. Payment alerts cover approaching deadlines, charges, refunds and unapplied events. Operations alerts cover missing proofs, delayed validation, repeat expense, conflicting tracking and inconsistent dispatch records. Rehearse recovery and record detection and resolution times. Alert operations when exclusions stop an approved or paid job. Show the order owner how to resolve it.
  - [x] [Owner and staff review](../../docs/development-history.md#held-mailing-recovery-for-owners-and-staff) verified local order details, conflicting attempts and access checks. Show the next step without exposing printer errors. Verify real alerts and the signed-in end-to-end path separately.
  - Hold missing or mismatched written and portal receipts independently. Plan for [reduced staffing](../../dev-docs/redstone-requirements.md#december-2026-holiday-availability) December 24 and 31 and closures December 25 and January 1. Keep response and payment deadlines unchanged.
  - Escalate missing revision receipts or uncertain supplier payment effects. API support for retrieval, approval, denial with notes and order release does not settle these cases.
  - [x] The [local drill](../../docs/development-history.md#incident-drill) flags inconsistent hold deadlines. The restricted backup desk supports incident summaries, holds, acknowledgment, notes and escalation. It delivers no alerts.
  - [ ] Deferred by Rob. Rehearse the [handoff](../../docs/order-incident-response.md#backup-drill) with Kim when authorized. Confirm hours, identity, receipt, recovery and separately approved delivery before opening intake.
  - The [shipment drill](../../docs/development-history.md#address-reuse-and-shipment-review) also covers missing dispatches, tied printer records and conflicting dates. Linked campaigns need consistent evidence. The report still requires manual execution.
  - Two December batches lack matching private receipts. The [December billing checks](../../docs/development-history.md#accuzip-billing-findings) found no posted evidence for these or the direct test. Exclude four verified reuses. Keep the $3 estimate pending supplier evidence. Follow the [reconciliation guide](../../docs/order-incident-response.md#missing-validation-receipts).
  - Track missed proof callbacks, overdue reviews, mismatches, corrections, stale revisions and unknown decision receipts. Provide an emergency stop and tested escalation before automation.
  - [x] **P0.8.** [Original checkout recovery](../../docs/development-history.md#recover-the-original-checkout) verified interrupted association, proof, capture and release reasons. The two 84-case database exercises send no alerts. Check staffing, communication and payment receipts separately.
  - [x] **P0.8.** [Proof publication and customer notices](../../docs/development-history.md#proof-publication-and-customer-notices) separated pending and uncertain notices from order and payment status. The private incident report passed 136 examples per database layout. Keep original evidence for staff and withhold ambiguous retries.
- [ ] **P0.9 · Qualify one product at a time.** Record the environment, revision, owner and evidence. Test upload, saved and manual data, draft recovery, pricing, proof approval or rejection, interrupted checkout, expired authorization, payment recovery, fulfillment and refund. Verify customer notifications and printer acceptance in an approved environment. A successful physical mailing needs one intended charge and one matching production job. Rejected work must never print.
  - Require written approval by email for the latest complete proof and separate portal approval for the order. Keep both manual and distinct from customer capture. Verify API equivalence, mandatory hold, revision-specific receipts, supplier payment and exact release effects before changing this rule.
  - [x] **Primary local example.** Render the Yellow Letter for one fictional recipient. Follow [Rob’s quarter-fold](../../dev-docs/redstone-requirements.md#yellow-letter-quarter-fold) on 8.5 × 11-inch portrait canary-yellow notepad paper or white paper. Check the vertical fold at 4.25 × 11 inches, then the horizontal fold at 4.25 × 5.5 inches. The final size is nominal. Verify physical fit and Redstone’s procedure separately. Retain both ivory envelope preferences and the stock and mandatory-size holds.
  - [ ] Verify letter and envelope codes, stock evidence, actual dimensions, artwork and flap limits, fold, matching, insertion, quote, merged proof and written release before any order. Recheck layout after every size change.
  - [x] **Separate Check Letter example.** Check the pay line, recipient and address in a simulated #10 window. Verify an aligned sample. Reject shifted positions and covered ink even when the PDF text remains extractable.
  - [ ] Confirm [Check Letter supplier requirements](../../dev-docs/redstone-requirements.md#outstanding-supplier-evidence). Verify stock, equipment, window and perforation templates, movement, actual insertion and proof hold. Never assume a fold.
  - **Supplier follow-up.** The [forward](../../docs/development-history.md#printer-response-and-file-check) was unchanged. Marquis subsequently [accepted the 4 x 6 sample](../../dev-docs/redstone-requirements.md#supplier-evidence). Rob already sent the ten-question follow-up. Await the [matching API notification example](../../dev-docs/redstone-requirements.md#outstanding-supplier-evidence), merged proof, order mapping, enforced hold, price and receipt recovery. No duplicate email.
  - **4×6 local checks.** See the [two-sided proof results](../../docs/development-history.md#postcard-4x6-local-qualification) and [signed-in recovery](../../docs/development-history.md#interrupted-submission-and-proof-review). The browser started from a simulated hold. Local handoff requires distinct stock and finish instructions. Confirm the printer accepts these instructions before a rehearsal. Operating rules and a full customer rehearsal remain open.
  - **December 15 update.** The [supplier template and local sample](../../docs/development-history.md#local-payment-installation-and-printer-template) agree on trim, bleed, cut marks and text clearance. The designer and checkout reserve the same areas. A 501-row signed-in API rehearsal verified a fresh session, paging, hidden incomplete lists and unrelated-user isolation. Complete the real customer and supplier checks separately.
  - **Customer recovery.** [Native browser checks](../../docs/development-history.md#customer-recovery-and-browser-verification) covered the preflight panel, phone and desktop data previews, and signed-in Order History. The local build uses port 42440. Authenticated API checks covered 61 synthetic orders. Canceled holds and conflicting shipment evidence now have separate recovery paths. Keep the full signed-in journey and supplier checks open.

**Redstone proof review within P0.9** · [Requirements, tests and later gates](../../dev-docs/redstone-proof-review.md)

- [x] **P0.9a · Stage 1, fictional comparison.** P0.5–6 supply the original and print rules. Compare both pages with the independently merged reference. Exercise grades A–E, altered recipient fields, shifted artwork, missing pages, color, image, font and uncertain evidence.
- [x] **P0.9b · Stage 2, offline decisions.** P0.3 and P0.7–8 govern eligibility, revision control and recovery. Simulate matched delivery, owner-reviewed corrections, decision receipts and a corrected proof. Fail closed on key reuse, wrong order, stale data and unknown outcomes.
  - [x] **B5/B6 · P0.7–P0.9, fictional revisions.** Verify complete file sets, pin the customer approval and independent merge, and distinguish persistent, returning and new differences. The [rendered exercise](../../dev-docs/redstone-proof-review.md#fictional-revision-and-receipt-exercise) requires separate simulated written and portal receipts after confirmed capture. Hold partial or uncertain outcomes. [Results and limits](../../docs/development-history.md#fictional-proof-revisions).
  - [x] **P0.9.** [Draft switching and interrupted checkout](../../docs/development-history.md#draft-switching-and-interrupted-checkout) kept a simulated payment bound to its original visit. A surviving order blocked replacement checkout after the attempt was lost. Independent records and supplier receipts remain necessary.
- [ ] **P0.9c · Stage 3, shadow review.** The [local dashboard](../../dev-docs/redstone-proof-review.md#local-exercise) replays fictional comparisons. Staff can inspect revisions, record reasons and holds, review unsent corrections, acknowledge incidents and stop recommendations. Rob retains all decisions.
  - [x] **Local P0.9c / P0.8.** [Fictional review and incident checks](../../docs/development-history.md#local-review-checks) passed. The production build rejected both reads and updates to the local review API. No production approval channel is active.
  - [ ] **P0.8 / B5 / B9 · Real shadow use.** Verify the merged proof and matching notification, retrieval, enforced production hold, tenant boundaries, independent history and recovery. Confirm staff coverage, notification delivery and authorization for the data. Keep customer access closed.
- [ ] **P0.9d · Stage 4, validation.** With separate approval, measure false approvals, missed discrepancies and unnecessary rejections against independent human reviews. Agree thresholds, review limits and regression coverage with Rob.
- [ ] **P0.9e · Stage 5, conditional automation.** Require verified written approval, delivery and recovery, acceptable evidence by product, an emergency stop and explicit owner activation. Only eligible A/B revisions may qualify. All other cases stay on hold. Never automate correction email sends.

The first two stages support Phase 0 locally. Later automation remains separate from product qualification. A future manually reviewed pilot still requires verified proof separation and every applicable release approval.

**Earlier P0 failures and current safeguards**

The following simulations exposed risks before the local repairs. See the [local test records](../../docs/development-history.md) for coverage and remaining checks. A successful simulation does not confirm supplier behavior.

| Paths | Findings and current limits |
|---|---|
| `lib/admin/order-service.ts`, `lib/payments/payment-intent-service.ts`, `app/api/payments/webhooks/stripe/route.ts` | Earlier simulations advanced order B using A's payment, recorded $4 of $7 refunded and acknowledged a failed write. Local payment checks now match attempts, reserve refunds and retain unprocessed events. Reconcile prior references separately. See `lib/payments/reconcile.ts` and `tests/payments/refund-core.test.ts`. See [Stripe event handling](https://docs.stripe.com/webhooks) and [refund states](https://docs.stripe.com/refunds). |
| `app/api/orders/[orderId]/approve/route.ts`, `lib/fulfillment/dispatch-core.ts`, `lib/orders/generate-proof.ts` | The original two-recipient sample failed dispatch after capture. The local checks now reject sample-only artwork before authorization. The official proof uses a non-overwriting path and a separate digest. Approval rechecks the stored bytes. |
| `app/api/accuzip/upload/route.ts`, `lib/orders/trusted-checkout.ts`, `lib/fulfillment/dispatch-recipients.ts`, `lib/fulfillment/dispatch-service.ts` | Earlier orders could use stale or unfiltered recipients. The local path now requires an approved snapshot. It checks current exclusions before authorization, capture and each handoff. Verify deletion and reimport history under G2. See `lib/orders/recipient-check.ts` and `lib/orders/recheck-production.ts`. |
| `app/api/orders/submit/route.ts`, `lib/orders/generate-proof.ts`, `lib/orders/order-summary.ts` | Earlier failures left a hold without a PDF or showed a canceled payment as ready. Local tests now cover proof recovery, rejection without a PDF, cancellation and lost capture replies. Confirm real deadlines and interrupted browser recovery. See [Stripe authorization expiry](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method). |
| `lib/api/accuzip/cass-results.ts`, `lib/api/accuzip/validation.ts`, `lib/orders/validation-reuse.ts` | An earlier simulated unit change reached the CSV. Current recipient checks reject unit changes. `lib/orders/validation-receipt.ts` records provider references. Recovery without a provider ID remains open. Verify charges against job logs and the [AccuZIP usage policy](https://accuzip.com/products/restful-api-for-data-cleansing-and-direct-mail/direct-mail-api/usage-policy/). |
| `lib/fulfillment/dispatch-service.ts`, `lib/fulfillment/redstone-core.ts`, `lib/fulfillment/redstone-client.ts`, `lib/fulfillment/redstone-dispatch.ts` | The old path could change recipient text and retry up to three times. The local Redstone path rejects lossy conversions, makes one attempt and holds duplicate or uncertain results for review. Stock and finish now require distinct instructions. Supplier codes remain unconfirmed. |
| `app/api/webhooks/redstone/[token]/route.ts`, `lib/fulfillment/redstone-status-core.ts`, `tests/fulfillment/redstone-status-core.test.ts` | The callback receiver exists. Earlier replays lost updates after a simulated write failure. The receiver now records callbacks before acknowledgment and holds uncertain events for verification. Confirm supplier identity and correction order separately. |
| `lib/fulfillment/dispatch-status.ts`, `lib/fulfillment/dispatch-core.ts` | In separate simulations, YLS marked a dispatch shipped despite a failed receipt insert. A failed order write left dispatch shipped, order processing and no notice after replay. Local recovery now checks the assigned attempt, supports interrupted updates and holds uncertain notices. Supplier behavior remains unverified. |

**Recovery and approval.** Pause the affected operation independently. Preserve payment, validation, receipt and dispatch references. Reconcile outstanding work before resuming or rolling back. Keep storage private and use corrective migrations. Require separate approval for live expense, supplier submission, hosted changes and deployment.

## Operational checks

Each requirement applies to features in the proposed release. Block an unsafe feature or isolate it and prove the remaining path still works.
Record each exclusion, its owner and the evidence required to reopen it.

### G1 Identity, privacy and access

- [ ] Exercise signed-out users, two unrelated customers, team owner, admin, member, revoked member and both platform roles. Cover pages, routes, background work, object links and database policies. A denied request reveals no private content and changes no records.
- [x] [Private list checks](../../docs/development-history.md#private-list-manager-sessions) reproduced and corrected the earlier reuse of list names, tags and rows on another login. Test the actual components with simulated sessions, delayed requests and Back and Forward. Verify unrelated customers separately with disposable local authentication and baseline policies.
- [x] [Saved recipient checks](../../docs/development-history.md#saved-recipients-and-list-recovery) covered changes of account during a delayed history read, desktop and phone views and cancellation of pending work. Retain both database permission holds.
- [x] [Staff dashboard checks](../../docs/development-history.md#staff-dashboard-and-service-checks) verified both platform roles and denied missing or changed viewers. The simulated pages cleared after role loss, delayed replies, sign-out and a restored page. A signed-in device and deployed policies remain separate checks.
- [x] [Staff account history and credit checks](../../docs/development-history.md#staff-account-history-and-credit-checks) verified filtered directory results, private reads, lost viewer access and the reviewed account in local simulations. Keep actual permissions and browser access open.
- [x] [Personal tag history and media counts](../../docs/development-history.md#personal-tag-history-and-media-counts) verified local viewer checks, sign-out, changed accounts and concealed edits. Verify the database policy for teamless tags separately before access.
- [x] [Mailing list filters and personal tags](../../docs/development-history.md#mailing-list-filters-and-personal-tags) tested shared lists, changed viewers and a lost auth event during a link or record read. The new checks do not change policies or prove deployed access.
- [ ] Confirm deployed access for team members, explicit grants, revoked access and direct database clients. The older team-wide rule remains unresolved. Keep both list permission changes rolled back until authorized.
- [x] [Draft switching and interrupted checkout](../../docs/development-history.md#draft-switching-and-interrupted-checkout) hid the first order during simulated navigation, checked pending edits and rejected conflicting attempts. Verify the regular browser and hosted controls separately.
- [ ] Verify server identity and resource authority on each sensitive request. `middleware.ts` matches dashboard paths. Check campaigns, tracking, analytics, List Builder usage, jobs, grants, shared lists, proofs, payments and exports separately. Test analytics user selection against database policies. Source review alone cannot confirm unauthorized disclosure.
- [x] [Personal files and interrupted edits](../../docs/development-history.md#personal-files-and-interrupted-edits) removed unverified file transfer paths from the active local library. Read and edit personal records only. The public avatar bucket is unchanged.
- [x] [Complete image proofs](../../docs/development-history.md#complete-image-proofs) verified that the local PDF renderer, editor and dimension checks withhold supplied remote references. Isolate private retrieval from public media before enabling transfers.
- [x] [Private artwork recovery](../../docs/development-history.md#private-artwork-recovery) verified a disabled-by-default private transfer path with independent local stores. Same-operation retries preserve edits. Missing confirmed rows require review. No hosted bucket, role, link or transfer setting changed.
- [x] [Private artwork in proofs](../../docs/development-history.md#private-artwork-in-proofs) checked all distinct originals together after reading their bytes. A missing or conflicting reference withholds the sample. Access to previously issued files needs its own check.
- [x] [Published private previews](../../docs/development-history.md#published-private-previews) checked sign-out during download, competing confirmations, late sender or active sample changes, time limits and loss of original access. Existing unmarked files retain their own checks.
- [x] [Private media recovery](../../docs/development-history.md#private-media-recovery) kept the editable filename separate from immutable bytes. Tested explicit recovery after interrupted verification, competing tabs, missing access, changed files, expiry and rejected originals. Ordinary transfers remain closed.
- [x] [Protected editor display](../../docs/development-history.md#protected-editor-display) withheld a full page of originals if one receipt was removed or a displayed image failed. The complete set, request and viewer are rechecked. No active storage connection or launch.
- [x] [Private image placement](../../docs/development-history.md#private-image-placement) tested owner-bound selection and upload recovery. Browser drag data contains no file details. The default transfer service remains disconnected.
- [ ] Resolve incompatible media assumptions. `supabase/migrations/20260616000500_assets_storage_bucket.sql` specifies public assets. The old create-if-missing behavior is retired locally. Verify the deployed policy and outstanding links separately. Separate public avatars from private artwork. Test direct reads, signed expiry, revoked shares and bulk access. Keep proofs and recipient exports private.
- [x] [Shared request and budget checks](../../docs/development-history.md#shared-request-and-budget-checks) verified the original transfer guard and four SQL writers locally. Hosted grants, capacities and other endpoints remain open.
- [ ] Enforce shared rate and spend limits across instances. `lib/rate-limit/index.ts` defines a database check. The scan found no application call to `checkRateLimit`. Test contention, denied access, unavailable counters and legitimate retries. Review dependencies, headers, redirects, transport, secrets and logging before release.
- [ ] Document required data, retention periods, deletion, export, account closure and dispute exceptions. Obtain appropriate policy review. Exercise a verified export and deletion request, including shared records and backups. Exclude private fields from logs and alerts. No personal information in test evidence.
- [ ] Check deployment evidence for the four debug paths retired in August. The current source inventory excludes them. Confirm secrets and errors remain private. Require a security review of exposed operations and record unresolved risks.

### G2 Customer data and sender integrity

- [x] [Verified upload publication](../../docs/development-history.md#verified-upload-publication) compared the first save and retries with the entire source file before the wizard could advance. SQL and connection simulations used fictional recipients.
- [x] [Mailing exclusions before validation](../../docs/development-history.md#mailing-exclusions-before-validation) included archived lists, unit changes, overlapping pages and opt-outs during completion. Concurrent reads still require later checks.
- [ ] Test manual, saved, uploaded and shared records independently. Cover CSV, supported spreadsheets, headers, encoding, postal zeros, apartment fields, long names, bad formats, duplicates, empty files and interrupted imports. Validate required mappings before proceeding.
- [x] [Verified upload publication](../../docs/development-history.md#verified-upload-publication) checked stale and contradictory list states, protected changed empty reservations and kept ordinary edits available after upload. Shared lists and production access remain open checks.
- [x] [Private review of saved validation results](../../docs/development-history.md#private-review-of-saved-validation-results) returned only rejected addresses in pages of 20. The local 41-row case rechecked the full list on every page.
- [x] [Order wizard validation recovery](../../docs/development-history.md#order-wizard-validation-recovery) checked the current selection again after intake and restoration. Pending issue reads, rejected-only paging and account changes ran in isolated components.
- [x] [Saved job status and recipient privacy](../../docs/development-history.md#saved-job-status-and-recipient-privacy) rechecked the complete mailing and exclusions for order recipients. The order list endpoints refused changed viewers without a data query.
- [ ] Confirm accepted, excluded and rejected counts by row ID across pages. Recompute after edits, deduplication, bulk changes, restore and retry. Confirm background imports finish before signaling success. Quarantine partial imports. Show exceptions and retain the source for authorized recovery. Verify the same revision again at submission.
- [ ] **Check current exclusions for every mailing.** Compare approved recipients with current permissions and exclusions before authorization, before capture and immediately before release to the printer. Cover new snapshots, legacy lists, manual entries, imports and future partner orders. Include automatic, staff and retry paths.
  - [x] [Local 4 x 6 checks](../../docs/development-history.md#late-recipient-changes-before-payment-and-handoff) covered current and legacy uploads, same-count replacements and opt-outs before and after capture. Do not infer partner, real supplier or distributed transaction coverage.
  - Match each approved piece to its recipient and address version using stable references. Preserve the approved snapshot. Never rebuild it from a changing list or silently substitute, add or remove recipients.
  - Stop for Do Not Contact (`doNotContact`), returned mail (`returnedMail`), revoked permission or unverifiable eligibility. Stop when legacy records lack reliable references or a lookup fails. Show the reason. Never release an empty mailing.
  - If recipients change, stop the old revision. Recalculate quantity, postage and total. Record a new revision and regenerate the affected proof. Require explicit customer approval for any change to recipients, quantity or price, even at the same count.
  - [x] [Owner and staff review](../../docs/development-history.md#held-mailing-recovery-for-owners-and-staff) covered an unused authorization, recorded holds and an incomplete decision. A partial approval blocks capture and release. Summary pages use recorded holds. Open the order to recheck current exclusions.
  - Reconcile existing holds, charges and any required refunds before a new payment attempt. Never recharge or resend automatically. Keep uncertain supplier outcomes under P0.7 review.
  - Test opt-outs after validation, after approval and after capture. Include equal-count replacements, inaccessible records, retries and an unchanged control. Require zero printer submissions on blocked paths and one matched submission for the approved control.
- [x] [Personal tag history and media counts](../../docs/development-history.md#personal-tag-history-and-media-counts) covered personal search, categories, ambiguous names, unknown counts and concurrent changes. The list and media screens need separate checks.
- [x] [Mailing list filters and personal tags](../../docs/development-history.md#mailing-list-filters-and-personal-tags) tested any or all personal labels, grouped conditions, selected lists, stable ranges and samples. A missing tag page holds its filters without losing the lists.
- [x] [Personal files and interrupted edits](../../docs/development-history.md#personal-files-and-interrupted-edits) verified personal label scope, case and commas. Competing edits produced one saved revision. Recovery after restart preserved paths, unrelated metadata and links.
- [ ] Check tags, group filters, saved searches and version history against persisted rows. Test undo, conflicting updates and permissions. Hide unsupported operations. Match the actual content of downloads, including safe spreadsheet handling.
- [x] [Local sender and review checks](../../docs/development-history.md#current-senders-through-checkout) matched all printable fields, checked the return address on a fictional 4 x 6 and blocked stale previews and authorizations. Existing official proofs remain unchanged.
- [x] [Personalized proof text](../../docs/development-history.md#personalized-proof-text) held missing fields and the unsupported Property Address. The mailing alias and postal zeros remain intact.
- [ ] Verify sender selection, business name, reply address, contact fields and optional merge tags for each piece. Changing sender, address or exclusions must invalidate outdated proofs and quotes.

### G3 Design and production fidelity

- [x] [Local editor recovery](../../docs/development-history.md#current-design-and-price-checks) checked both sides, changed formats, undo, conflicting saves, copy identity and interrupted draft links. Landscape 4 x 6, 6 x 9 and 6 x 11 guides keep a ¼-inch copy inset. Check final phone and desktop rendering, independent backup, shared use and physical output separately.
- [ ] Use real templates or a supported blank design. Check edit, save, clone, autosave, backup, shared access and restore. Verify the approved design version independently of the mutable editor. Test a fresh start against the first approved product. Confirm reopening an existing flyer or selecting another template preserves its dimensions.
- [x] [Complete image proofs](../../docs/development-history.md#complete-image-proofs) checked legacy backgrounds, hidden layers, rotation, clipping, aspect ratio, opacity and QR input failures. Independent raster checks passed on fictional sheets. Native editor comparison and physical output remain open.
- [x] [Private artwork recovery](../../docs/development-history.md#private-artwork-recovery) matched PNG and JPEG bytes using immutable original identities. Verify private images in designer, checkout and printer proofs separately.
- [x] [Private artwork in proofs](../../docs/development-history.md#private-artwork-in-proofs) verified that a fictional saved private image matches the same inline image in a two-sided PDF. Editing, downloading and printing with this storage path remain unqualified.
- [x] [Published private previews](../../docs/development-history.md#published-private-previews) compared every rendered pixel on both sides at 200 dpi with and without crop marks. A nonprinting file indicator preserves the private preview requirement after restoration.
- [x] [Protected editor display](../../docs/development-history.md#protected-editor-display) compared PDF bleed geometry to the canvas for both orientations, two sides and both crop-mark settings. Covered background-only designs, selection, expiry, hidden layers, low resolution and stale display. Native browser checks remain open.
- [x] [Private image placement](../../docs/development-history.md#private-image-placement) covered the editor, placement around mailing zones, undo, redo and reopening a saved design. Native layout remains open.
- [x] [Personalized proof text](../../docs/development-history.md#personalized-proof-text) checked all three alignments, line breaks, rotation, overhanging glyphs, larger card mailing areas and the Yellow Letter in local PDFs. Native and supplier samples remain open.
- [x] [Complete table proofs](../../docs/development-history.md#complete-table-proofs) covered rotated table cells, multiline fields, partial opacity, overlaid layers, keyboard recovery and simulated reopening. Native and physical checks stay open.
- [x] [QR proof comparison](../../docs/development-history.md#qr-proof-comparison) checked both sides, line breaks, rotation, contrast, overprinting, return and delivery zones, and the 4 x 6 hold. Physical readability and device tests remain open.
- [ ] Compare editor, two-sided preview, customer download and printer-ready output. Include fonts, overflow, rotations, background images, tables, transparency, QR readability and long replacement values. Test incorrect orientation, missing assets and unavailable fonts.
- [ ] Check physical size, safe areas, address and postage zones, bleed, stock, finish, sides, envelope and insert rules with the chosen printer. `components/designer/postage.ts` and the postage report require production verification. Block unsupported combinations before authorization.
- [ ] P0.5 verified protected temporary links, simulated expiry and designer retries locally. The [open preview correction](../../docs/development-history.md#open-preview-session-privacy) passed the local account-switch tests. The [checkout retry checks](../../docs/development-history.md#checkout-preview-retry-and-review) passed locally. The [server checkout checks](../../docs/development-history.md#server-checkout-approval) passed locally with a disposable database. [Personalized piece checks](../../docs/development-history.md#personalized-recipient-verification) passed for fictional letters and 4 x 6 postcards. The [fictional batch exercise](../../docs/development-history.md#combined-printer-proof-comparison) verified all 15 pages. [Restart recovery](../../docs/development-history.md#combined-proof-restart-recovery) passed for fictional decisions on one computer. [Pre-approval rollback](../../docs/development-history.md#proof-approval-rollback-detection) triggered staff review with independent local checkpoints. [Staff reconciliation](../../docs/development-history.md#staff-reconciliation-of-restored-proofs) kept both original fictional decisions terminal after another restore. Still verify supplier-side resolution, independent hosting, actual Redstone merged files, stable current revision references, supplier decisions and physical envelope matching. Keep the first-recipient sample clearly labeled. Require P0.5 before enabling personalized batches.

### G4 Customer journey and accessibility

- [x] [Original checkout recovery](../../docs/development-history.md#recover-the-original-checkout) checked owner and session changes, refresh after a lost reply, and one unchanged hold on a recovered order. No new approval or payment follows an uncertain response. G1 and G4 still require integrated checks.
- [x] [Staff account history and credit checks](../../docs/development-history.md#staff-account-history-and-credit-checks) exercised the older-order link, changed viewers and an explicit return to all orders in the local application components. Actual browser validation remains open.
- [x] [Personal tag history and media counts](../../docs/development-history.md#personal-tag-history-and-media-counts) checked tab and focus changes, lost confirmations, two layouts and filter navigation in React. Browser verification remains open.
- [x] [Mailing list filters and personal tags](../../docs/development-history.md#mailing-list-filters-and-personal-tags) verified table and menu sorting, calendar windows, focus after paging and closing dialogs on withdrawal in React. Browser verification remains open.
- [x] [Personal files and interrupted edits](../../docs/development-history.md#personal-files-and-interrupted-edits) checked both forms, pending and interrupted edits, tab return, hidden selections and new accounts using React. Native browser history remains open.
- [x] [Complete image proofs](../../docs/development-history.md#complete-image-proofs) verified corrective advice for rejected artwork and private error handling in both preview screens using simulated sessions.
- [x] [Private media recovery](../../docs/development-history.md#private-media-recovery) verified the personal library controls in a simulated browser, including reselecting the original, a fresh read for download, tab hiding, account switching and disposal of temporary URLs. Native browser checks remain open.
- [x] [Interrupted order draft saves](../../docs/development-history.md#interrupted-order-draft-saves) exercised Back, switching during the first save and Open Designer in a mounted wizard. Repeat in the connected browser.
- [x] [Pending checkout protection](../../docs/development-history.md#pending-checkout-protection) maintained one order and original receipt over interrupted checkout with two PostgreSQL sessions. External verification remains open.
- [x] [Current designer recipient](../../docs/development-history.md#current-designer-recipient) checked a designer selection against its source on render and reopen, with and without private artwork. Browser and hosted checks remain open.
- [x] [Checkout owner at each step](../../docs/development-history.md#checkout-owner-at-each-step) exercised delayed account changes and interrupted payments in mounted components and local routes. Signed-in browser tests remain separate.
- [x] [Signed in preview history](../../docs/development-history.md#signed-in-preview-history) verified both directions of the fictional account switch, Back, Forward, wrong-owner denials and owner recovery. Fix the signed-out tablet header and phone proof legibility before customer use.
- [x] [Change designs without losing a draft](../../docs/development-history.md#change-designs-without-losing-a-draft) fixed an editor that stayed on Loading, and protected unsaved edits, draft links and other tabs' copies during a switch. Clear the 8 test-file type errors and repeat the signed-out loopback checks before release.
- [ ] Follow each offered entry from landing page or dashboard through sign-in, data, validation, sender, design, service, quote, terms, authorization, submission, proof, decision and status. Exercise back, refresh, direct draft, sign-out, interruption, cancellation and retry.
- [ ] Test desktop and phone at `http://localhost:3010`. Verify keyboard operation, focus, labels, screen reader messages, contrast, zoom, small screens and reduced motion. Check loading, empty, error, retry and success states. Record console and network findings.
- [ ] Confirm truthful progress and instructions. Show what is held, charged, canceled, refunded or awaiting review. Never promise delivery from a scan. Verify terms, privacy, support and cancellation links before accepting an order.

### G5 Operations, support and capacity

- [x] [Proof publication and customer notices](../../docs/development-history.md#proof-publication-and-customer-notices) exercised three simulated notices, stale account and claim races, interrupted responses and a pending refund. Keep real delivery, restore evidence and independent workers open.
- [ ] Deliver confirmation, proof-ready, captured, shipment and recovery messages to an approved test inbox. Exercise bounce, retry, duplicate suppression and private link expiry. Verify sign-in and invitation mail independently. Keep order state available when email fails.
- [x] [Private artwork recovery](../../docs/development-history.md#private-artwork-recovery) checked interrupted replies, competing operations, database restarts and an empty restored index. Independent storage survived. Verify deployment topology separately.
- [x] [Shared request and budget checks](../../docs/development-history.md#shared-request-and-budget-checks) restarted the SQL counter and billing workers. Lost replies and retries preserved limits. This covers one machine.
- [ ] Test job persistence across worker failure, retries, cancellation, competing workers and restart. Measure list size, file size, memory, execution time, provider deadlines and throughput. Publish conservative limits based on measured results. Reject oversized work before charge.
- [ ] Monitor abandoned holds, payment mismatches, refunds, provider costs, failed imports, late proofs, webhook backlog, paid orders without an accepted job, delivery errors and stale tracking. Require one responder and an escalation time per alert. Drill repair from stored references.
- [x] [Staff dashboard checks](../../docs/development-history.md#staff-dashboard-and-service-checks) separated test records from recorded payment totals. Refunds belong to the capture day. An interrupted capture, incomplete history or contradictory receipt withholds the amounts. Reconcile provider totals independently. Financial reporting remains deferred.
- [x] [Staff account history and credit checks](../../docs/development-history.md#staff-account-history-and-credit-checks) exercised two PostgreSQL sessions writing from one balance. Restart and an interrupted debit left one debit and a hold for missing activity evidence. Confirm external recovery and delivery separately.
- [ ] Verify staff views, revenue, aging work, costs, notes and audit history against the same test orders. Provide an incident contact, a customer response template and a manual queue for disputes, reprints and reconciliation.

### G6 Engineering verification

The December 15 [isolated installation](../../docs/development-history.md#isolated-database-rehearsal) passed 43 migrations and 14 SQL assertion files. The two new protection migrations rolled back. Verify the intended rollout environment separately.

1. Identify the branch, base, local edits, exact candidate, approved scope and local endpoints. Check prerequisites before using a stored result.
2. Add focused success and failure tests. Use the Mocha bootstrap in `.mocharc.json`. Lint changed JS and TS using `npx eslint <changed-paths>`.
3. Run `npm run typecheck:full` and `npm test` independently. The type check excludes tests. Mocha uses transpilation without full type checking.
4. Run `npm run build` for bundling or runtime changes. The build skips TypeScript and ESLint failures. Record warnings separately.
5. For relevant data changes, use an isolated local database. Run `npx supabase db query --local -f supabase/tests/<file>.sql` for each applicable assertion. Verify existing data through an upgrade and fresh install. Include checkout isolation, membership, role, grant, approval and template tests.
6. Run applicable G4 browser checks, examine the scoped diff and record failures. Independently review payment, access, data and production failure paths.
7. Compare current CI with these checks. `.github/workflows/test.yml` runs Mocha on Windows and Ubuntu with Node 18. Include type, lint, build, SQL and browser evidence separately until automated. The local lockfile lists Node 22.13 or later for PDF.js 6.5.438. Verify a compatible runtime before release.

### G7 Deployment, rollback and ongoing care

- [ ] Compare the release candidate, active application target, database project, migration history, storage ownership and provider modes. Record the exact target without secrets. Verify hosting constraints and email configuration. Local configuration alone cannot identify production.
- [ ] Review `.github/workflows/db-migrate-prod.yml` and `scripts/apply-prod-migrations.mjs` before approving migration changes to `main`. Separate migration and app release plans. Prefer additive migrations, compatible readers, verified backfill and delayed removal. Preserve prior orders, payment references, policies and private storage.
- [ ] Rehearse rollback and restore on isolated data. Suppress outbound effects during recovery. Compare balances, orders, exclusions, jobs, receipts and deletions after restore. Record recovery times and lost-work limits. Obtain separate approval for deferred or hosted rehearsals.
- [ ] Pause new work on a serious incident. Preserve inbound events, existing customer access where safe and operator recovery. Reconcile uncertain outcomes with the relevant provider. Never resend mail or recharge from a missing local status. Resume only after documented checks and approval.
- [ ] After launch, review exceptions and supplier costs daily during the pilot. Review performance, customer feedback, incidents, dependencies and access regularly. Repeat restore tests after material changes. Assign owners and approve the continuing cadence before general availability.

## Release stages

| Stage | Required evidence | Stop or recovery rule |
|---|---|---|
| Local candidate | Exercise the local parts of P0 and G1–G7 with synthetic recipients and isolated services. Record what still needs external proof. | Stop on any simulated success in a customer path, unresolved wrong charge, wrong recipient, data leak or unsafe retry. |
| Approved supplier rehearsal | Verify provider modes, approved budget, permitted data, matched printer job, actual rendered output, transactional email and callback recovery. | No automatic conversion from a test payment to live printing. Test the printer independently under explicit supplier authorization. |
| Private customer beta | Owner selects the product, limits, accounts, terms, support contact, rates, per-order margin floor and stop conditions. Verify hosting, alerts and rollback. | Require separate approval for any live transaction or production job. Pause the affected feature on uncertain money, privacy or production state. |
| General release | Review beta results and unresolved cases. Reconcile every pilot payment and job. Obtain explicit production sign-off for each product and rollout step. | Expand in controlled groups. Restore the last verified path or keep it closed if a threshold fails. |
| Additional products | Repeat qualification for each size, fulfillment method, supplier, personalization method and connected service. | Keep unqualified combinations off the site, direct order routes and staff tools. |

**Minimum scenarios.** Each test requires a case ID, expected result, observed result, environment, candidate, date and reviewer.
Release checks require evidence from the actual approved environment. A simulated supplier cannot qualify physical production.

| Scenario | Pass condition |
|---|---|
| Static full-service pilot | One approved recipient set, one locked package, one intended payment and one matching printer receipt. Confirm the job and output before inferring shipment. |
| One eligible address | Preserve the verified unit and current recipient. Accept eligible reuse or one qualified row from a genuine batch. Reject stale or missing evidence with no fresh single-address request. |
| Twelve eligible records | Repeat the recorded $14.16 example only with matching rates. Verify upload, saved and manual totals, mismatched count rejection and isolated file access. |
| Late Do Not Contact | Run new snapshot and legacy orders. Exclude a recipient after approval and again in a separate case after capture. Stop release and retries. Require a revised quote, proof and renewed approval before mailing a changed selection. |
| Large personalized qualification | Use 1,205 synthetic rows, five rejected, 1,200 payable. Match 1,200 named outputs or verified merges, one approved revision, one capture and one production job. This blocks that capability only. |
| Adverse paths | Empty or fully excluded list, changed unit, missing rate, rejected proof, expired hold, duplicate approval, partial refund and lost printer reply all end in an explicit recoverable state. No accidental print, charge or repeated expense. |
| Connected pilot | P1 selection, replay, revocation, deletion and status checks pass. Neither application needs the other for ordinary work. |

**Measure performance.** Record wizard starts, completed submissions, time to proof, approved-to-captured rate, fulfillment exceptions, repeat orders, support contacts, scans and contribution by product.
Measure response time, failed requests, provider latency and backlog separately. Record denominators, time windows and the permitted pilot limits.
Agree numeric limits before the beta. Historical growth targets are proposals. Require zero duplicate charges, duplicate production jobs, cross-account disclosures and incorrect recipient matches.

### Product qualification record

Record one line per approved combination in development history. Link it from the affected roadmap entry.
Include product, fulfillment method, supplier, options, rate revision, environment, test IDs, operator, date, approval, exceptions and next review.
No production qualification is recorded in this audit.

| Combination | Status at this revision | Remaining condition |
|---|---|---|
| Yellow Letter, windowless ivory invitation | [Primary local test](../../tests/orders/README.md). Quarter-fold. Prefer A6 unless A7 is selected. A size change requires confirmed preferred stockout and available alternate stock. | Manual review for strict size or uncertain stock. Recheck layout. No letter SKU, price, matched proof or release verified. |
| Check Letter, windowed #10 | [Separate fictional proof](../../dev-docs/redstone-requirements.md#check-letter). Bottom perforation on an 8.5 × 11-inch sheet. Same retail price as the Yellow Letter. | Redstone chooses the fold. Confirm actual template, fit, costs and approval. No customer or printer activation. |
| Immediate full-service 4×6, customer data, static art | [Secondary regression](../../docs/development-history.md#postcard-4x6-local-qualification). Synthetic recipients and simulated payment only. | B1–B6 and B9. Pass applicable P0 and G checks. Apply B4 without a separate validation charge. |
| Personalized orders, including one manual piece | The earlier sample and test capture predate the 4×6 restrictions. The current candidate blocks personalization for any quantity. | Prove every output matches the selected recipient. Verify one-piece eligibility under B3 separately. |
| 6×9, 6×11, 5×7 and other letters | Keep separate from 4 x 6. Use page 2 of postcard 6x11 safe.pdf. 5 x 7 needs ¼ inch bleed. | Apply [letter and envelope requirements](../../dev-docs/redstone-requirements.md#order-preparation-confirmed-by-rob). Verify marked boundaries, flap and barcode clearance, mailing method, printer sample and rates for each product. |
| Processed shipment, unaddressed print and digital | Partial or proposed. Automatic dispatch is limited to full service. | Specify list requirements and delivery method per Y6.2. A manual handoff needs the same controls. |
| Purchased lists, recurring campaigns and partner mail | Separate workstreams. | Complete P2, Y3 or P1 respectively. Keep any unqualified dependency disabled. |

## Decision register

B1 records local product choices. B3 records the single-address decision and the remaining checks. This list grants no spending or release authority.

- **B1/B2 · P0.0b and P0.6.** [Reconcile both 4 × 6 invoice labels](../../dev-docs/redstone-requirements.md#postcard-pricing-evidence) to one product, including 4.25 × 6. Test one price history, unchanged artwork geometry and no duplicate counts. Keep estimates private until rates and fees are confirmed.
- **B5/B6 · P0.7–P0.9.** [Test revised files and partial approvals](../../dev-docs/redstone-proof-review.md#supplier-approval-and-revision-checks) with fictional data. Track written proof and portal order approvals separately. Confirm API equivalence and the latest-revision hold before considering automation.
- **B7 · P2.3.** [December 21 supplier follow-up](../../dev-docs/redstone-requirements.md#outstanding-supplier-evidence) leaves Melissa compliance pending. Preserve the single-mailing limit and all purchase and release holds.

| ID and owner | Decision or evidence | Until resolved |
|---|---|---|
| B1 · Owner and operations | **Rob chose the Yellow Letter first for local tests.** For the secondary postcard, Rob selected non-gloss 100# dull cover. Marquis accepted exactly 4 x 6 inches, 4.25 x 6.25 artwork, ⅛ inch bleed per edge, ¼ inch copy margin and crop marks on a 5 x 7 sheet. His sample uses 4/1. Use 4/4 when both sides contain color. | Await both marked envelope templates. The letter stops at local proof and envelope review. Four-inch guidance does not establish a square, offsets or a template for either envelope. Only the static card simulates paid checkout. Verify both products separately. Do not equate the legacy 14 pt choice with supplier stock. |
| B2 · Owner and finance | **Private estimates.** 100# gloss or dull, 4/4, 4/1 or 1/1. Print $0.135, $0.145, $0.155 and $0.170 for 4 × 6, 5 × 7, 6 × 9 and 6 × 11. Apply the print-only $50 floor below 250. Separate [customer fee and batching rules](../../docs/yls-batching.md) apply per order in simulation. | Use [corrected postage](../../dev-docs/redstone-requirements.md#postage-reconciliation) with independent qualification and upper bounds. Verify 6 × 11 thresholds and Standard, distribution, combined production, fee terms, discounts, tax, shipping, credits and margins. Keep the $25 digital fee open. |
| B3 · Owner and AccuZIP | **Local decision.** Reuse eligible evidence first. No fresh single or padded list. A verified one-piece mailing can qualify. Simulate one header plus 2–1,000 genuine addresses with CRLF or LF. | Eric reports the testing month is unstarted and elective. Keep it and all supplier calls off. Supplier range 3–1,000,000 records. Keep local limits. Apply shared upload throttling and 409 backoff. Resolve header and padding rules, missing receipts and recovery before connected use. |
| B4 · Owner and finance | **Include validation with supervised 4 x 6 mailing.** No separate sales, fees or credits. One approved new batch per draft across revisions. Stop at five total batches or $20, whichever comes first. | Simulate the [updated download and quote rules](../../docs/accuzip-integration.md#written-requirements-and-simulation-gaps). Hold exactly half and disputed terms. No automatic fees, customer penalties or restored slots on failure. Confirm shared limits, costs and the margin floor. Spending authority remains $0. |
| B5 · Operations and printer | YLS supplies sender artwork and list. Redstone merges recipients and handles postal marks. [Travis confirmed](../../dev-docs/redstone-requirements.md#december-21-api-reply) free default testing, programmatic downloads, decisions with corrections and API release. | [One sandbox receipt and both uploaded files verified](../../dev-docs/redstone-requirements.md#first-connected-fictional-order). Require account isolation, matched proofs and notifications, latest revision hold, lookup and decision receipts. The prior HTTP 500 cause remains unknown. Never switch channels on an uncertain receipt. |
| B6 · Owner and operations | **Rob confirmed the sequence.** Customer approves proof → capture → confirm capture → submit for proof preparation only → verify current Redstone proof → approve proof in writing by email → approve order separately in the portal. Close customer approval and new capture four hours before hold expiry. | Keep both supplier steps manual pending email and portal equivalence, receipts and supplier payment effects. Reconcile the original payment at cutoff. Confirm cancellations, refunds, reauthorization, disputes and reprints. Recheck payment and eligibility before both releases. |
| B7 · Owner and data seller | Confirm intended audience and permitted Melissa product, seller, price, minimums, access, processor and printer rights, license duration, replacements and deletion. Approve cancellation terms. | Use synthetic Property counts only. No purchase, export or licensed mailing without confirmed rights. |
| B8 · Owner and partner teams | Approve a single transfer specification, consent, permissions, retention, event recovery and version policy. Decide later on funding and limits for any Tessaras benefit. | Keep linked ordering, purchased data and partner-funded credits independently disabled until qualified. |
| B9 · Owner and release lead | **Rob Speciale owns payment and print incidents. Kim is his backup.** Pause urgent work immediately. Kim covers if Rob is unavailable or misses acknowledgment at 15 minutes. Escalate unresolved incidents 30 minutes after detection. Respond to routine delays within four business hours. | Limit Kim to investigation, holds, acknowledgment, notes and escalation. Verify staffed hours, delivery and handoff. Confirm data ownership, privacy, sales terms, budget, capacity, hosting, recovery and rollback. No release without approval. |

**Economics before sale.** For each quantity and option, start with net customer revenue after discounts, credits, returns and tax collected for others.
Subtract print, postage, shipping, payment processing, validation, licensed data, support and expected failure or reprint costs once.
Compare the result per order and per piece with B2. Verify actual supplier invoices, minimums and failed-job costs before approval.
Test one piece, 198/199, 999/1,000, discount thresholds, abandoned checks, failed jobs and refunds.
The [December comparison](../../docs/development-history.md#validation-fee-review-and-batch-recovery) retains the deferred $3 and $8 fees and five-cent credit for analysis only.
Use the [header-inclusive estimates](../../dev-docs/pilot-policy.md#accuzip-evidence-and-assumptions). Reconcile the original job and expense before retry. Keep partner benefits separate.

## P1 Define the exchange

- [x] **P0.4 / P1.7 · Independent recovery approval.** The local Tessaras and YLS rehearsal passed with each custodian unavailable in turn. Both workers required fresh independent staff approval. An interrupted pending decision stayed on hold. See the [local checks and limits](../../docs/validation-recovery-approval.md).
- [x] **P0.4 / P1.7 · Interrupted recovery reconciliation.** Independent review confirmed two recovery histories without duplicate transactions. An ambiguous launch stayed on hold. See [local evidence](../../docs/validation-recovery-approval.md#interrupted-recovery-reconciliation).
- [x] **P0.4 / P1.7 · Delayed transfer receipts.** A signed witness and both staff decisions matched the original transaction after an interrupted return. Two joint replays preserved one settlement with no new submission. See [local results](../../docs/development-history.md#delayed-transfer-receipts) and [limits](../../docs/validation-recovery-approval.md#delayed-independent-transfer-receipts).

- [x] **P1.1 / P0.4 · Shared PAF review.** Rob approved YLS ownership, hosting and [local architecture](../../docs/paf-v1.md) for Phases 1–6. Both projects agreed on scoped v1 access, separate revocable links, one staff workflow and [matching synthetic checks](../../tests/paf/fixtures.json). Keep [YLS pilot limits](../../docs/accuzip-integration.md#yls-pilot) independent.
- [x] **P1.1 / P0.4 · Local PAF Phases 1–6.** The two application adapters used one isolated YLS service and staff workflow. Both projects matched 18 scenarios. Five joint groups, separate PostgreSQL checks and both full suites passed. See [combined evidence and limitations](../../docs/development-history.md#shared-paf-local-rehearsal).
- [ ] **P1.1 / P0.4 · Connected use.** Require separate review of the local evidence, supplier terms, identity evidence, actual expiry, retention, hosting, cost and recovery. No trial, deployment, customer activation, supplier job or charge.
  - [x] **Local PAF renewal.** [YLS rehearsal](../../docs/paf-v1.md#renewal-rehearsal) preserves the ID and starts a fresh 365-day term on simulated renewal. Early renewal forfeits unused days. Pending approval blocks move updates for linked scopes.
  - [ ] **Connected PAF renewal.** YLS owns the single encrypted record and [annual renewal](../../docs/accuzip-integration.md#shared-paf-workflow). Verify the owner’s fresh approval, unchanged ID and actual dates in AccuZIP6. Sending never extends validity. Recheck both applications jointly. Limit Tessaras to revocable, scoped status. Preserve tenant authorization, ordinary CASS access and Melissa restrictions.

YLS keeps upload, cleanup, duplicate removal, validation, pricing, checkout, official proof, payments and fulfillment. Each app owns its accounts, permissions, billing and release. YLS customers need no Tessaras sign-in or subscription. Tessaras customers can research an audience without ordering mail.

- [ ] **P1.1 · One specification.** Treat Tessaras `docs/YLS_INTEGRATION_SPEC.md` as a draft. Replace its immediate order response in one jointly approved, versioned specification. Agree on schemas, errors, signed examples, file digests, version compatibility and rollback tests. Release compatible readers first. Keep the old push route disabled. Ask Tessaras to verify deployment, old queues and export exclusions. All paid validation entry points need one approval, one job and one net debit. A transfer alone cannot authorize paid validation.
- [ ] **P1.2 · First connected pilot.** Use customer-owned US data, one workspace, one verified YLS owner and one immediate static product. Qualify a 4×6 full-service postcard first if approved. Keep purchased records separate. Verify both identities, destination and payer. Require explicit linking, short-lived one-use authorization, restricted permissions and fresh approval. Never link by email alone. Separate export, transfer, production and spending rights.
- [ ] **P1.3 · Limited use.** Default to one approved mailing. Require separate permission, retention terms and an explicit choice to save reusable records. Bind purpose, fields, grant version, destination, selection revision, exclusions, expiry, file digest and counts. Restrict retrieval to that private object. Verify signed requests and reject stale or replayed credentials. Recheck exclusions, rights and revisions before import and release.
- [ ] **P1.4 · Receipt, import, draft, order.** Persist one transfer receipt before background work. Verify bytes, digest, field mapping and count before publishing any row. Create one resumable draft after durable import. Only submission returns a true order ID. Keep transfer, draft, validation, quote, checkout, order, approval and dispatch references distinct. Replaying the same operation returns its existing outcome. Reject changed contents under the same ID.
- [ ] **P1.5 · File compatibility.** Test restricted UTF-8 CSV in both apps and the printer output. Include two address lines, postal codes as text and only approved merge fields. Recheck downloaded files for new exclusions before use.
- [ ] **P1.6 · Selection test.** Select 12 of 100 across pages. Two exclusions, including one postal opt-out without email, and one incomplete row leave nine sources. A joint addressee combines two into one piece, yielding eight. Reject one in validation and price seven. Require one resumable draft, no reusable list and no submitted order before checkout. Replay the receipt and verify the same draft. Trace each transformation. Test a same-count unit change and one owner with three properties. Preserve the selected person, household or property rule.
- [ ] **P1.7 · Expiry and recovery.** Delete temporary transfer copies after confirmed durable import or at 72 hours from creation, whichever comes first. Alert on deletion failures. A receipt alone cannot trigger early deletion. Renewed access cannot restart the clock. Record deletion. On disconnect, stop new access and isolate partial imports. Reconcile existing orders before resuming after restore. Test missing files, revoked grants, expiry, late corrections and reconnect with fresh consent.
- [ ] **P1.8 · Order updates.** YLS owns order, proof, money and production state. Save each event with the source change. Give each change a stable YLS event ID and an increasing revision per order. Preserve both on retry. Publish a confirmed correction as a new event. Track durable receipt and successful application separately. Recover gaps from YLS before applying later changes. Run the P0.7 replay sequence in both apps. A correction must never repeat a benefit or reversal. Distinguish shipment, postal entry and individual delivery.
- [ ] **P1.9 · Later benefits.** After qualification, simulate one funded, capped Tessaras credit against verified contribution. Define sponsor, beneficiary, cap, contribution floor and expiry. Exclude postage, taxes, refunds and low-margin items. Apply late adjustments once. Never charge a card to recover a benefit. Activation needs owner approval.

**Later validation reuse.** Accept partner evidence only under verified provider rights and a versioned comparison of verdicts.
YLS rechecks identity, freshness, selection, address revision and exclusions. Test contradictory results and expired evidence.
Require explicit spend approval for a fresh batch check. B3 also excludes fresh single-address validation for partner data. Never transfer entitlement solely from a paid flag.

**Current gap.** `app/api/orders/upload-list/route.ts` activates reusable lists. `app/api/orders/drafts/route.ts` returns a draft as `orderId`. `lib/orders/trusted-checkout.ts` also uses `orderId` for a validation job. Translate these meanings explicitly at the boundary. Keep `app/api/orders/submit/route.ts` authoritative for the submitted order. No partner contract is approved by this roadmap.

## P2 Estimates and purchases

**Separate release decisions.** Verified product links and quantity-only mailing estimates may precede the Version 1.1 transfer. The synthetic count exercise can start independently. Cross-application counts, record transfer, data purchases and benefits each need separate controls. Keep customer uploads and existing orders working during outages.

Use B1, B2 and B7 for product, audience and seller decisions. Keep B4 validation credits separate from B8 partner benefits.

### P2.1 Product discovery and pricing

- [ ] Publish only combinations the designer, active rates and fulfillment route support. Distinguish digital files, bulk copies shipped to the buyer, addressed print for local mailing and full-service mail. Keep `print_only` as digital until an explicit product decision. Qualify list-free digital and unaddressed workflows separately. Keep 6×9 and 6×11 unavailable without confirmed rates.
- [ ] Start with voluntary, on-demand estimates. Verify server access separately from the current authenticated customer endpoint. Honor hidden estimates across devices. Use quantity and specifications without recipient records. Show postage, shipping, tax assumptions, discounts, currency, unknown costs, revision and expiry. Require explicit full-service postage. YLS confirms the final total. Do not promise savings after exclusions.
- [ ] Compare quotes with checkout below, at and above 200, 500, 1,000, 2,500 and 5,000 pieces. At default rates, 200 standard-mail 4×6 postcards cost $140. Removing one changed postage and raised the total to $234.82. Show the postage change and obtain fresh approval before spending more. Never restore excluded recipients to meet a tier. The $25 digital fee falls to $24.25 at 500. Recommend a flat file fee outside volume discounts, pending owner approval. Test both sides of each threshold.

Evidence includes `components/orders/steps/MailingOptionsStep.tsx`, `app/api/orders/calculate-pricing/route.ts`, `lib/orders/pricing.ts`, `lib/orders/trusted-checkout.ts` and `tests/lib/orders/pricing.test.ts`. These figures use code defaults. Verify active prices before quoting customers.

### P2.2 List Builder

**Before P0.0a.** In a local screen test, ZIP `02108` produced HTTP 500 and a simulated 56,112 records at $6,733.44. The service received `geography` but expected `geographic`. The validator rejected ZIP alone even with the expected fields. A control returned 123 matches and the hook read zero.

- [ ] **Count pilot.** Use one supplier implementation inside Tessaras with a versioned server interface and native screens in each app. Compare a synthetic US Property ZIP search for `02108` first. Confirm the intended audience with the owner. Qualify Consumer independently if required. Keep provider identities, authorization and spend limits separate. Retire duplicate supplier code only after parity, access and recovery tests. Require evidence before extracting a separate deployment.
- [ ] **Count validity.** Test each screen through request, service, simulated supplier and display. Preserve ZIP `02108` without invented demographics. Send no recipient rows. Reject unknown filters, unsupported criteria and conflicting locations before a supplier call. Block incomplete or mismatched coverage. Resolve the seven unverified Tessaras supplier cases before exposing affected capabilities.
  - Require supplier success and a nonnegative safe integer before pricing. Validate again on receipt. Test 123, genuine zero, missing, null, negative, fractional, numeric text, unsafe integer, timeout and outage. Only verified counts qualify. A failed estimate must show no substitute count or price. Each seller calculates its own price within safe currency limits.
  - Bind each result to the product, exact search revision, applied criteria and expiry. Clear or mark prior values stale immediately on edit. Test A then B with B returning first, B failing, cleared geography and expiry during sign-in. Restore only the intended search. Stale replies must never change the current result or enable purchase.

**December 14 evidence before P0.0a.** With service-compatible criteria, the YLS route priced negative, fractional, text and unsafe counts. Missing totals, null and outages returned valid zero. With hook-compatible responses, a late count of 111 replaced the newer count of 222. Local sourcing routes now return 503 without calling the supplier. Test both screens before reopening.

### P2.3 Licensed purchase

- [ ] **Commercial checks.** Separate a saved search, count, purchase authorization, supplier receipt, licensed delivery and order snapshot. Verify written rights for each account, seller, application, client, processor, printer, purpose, field, reuse and deletion. Confirm count metering, minimums, replacements and export rights. Reconcile YLS's $0.10 example and $0.12 simulation with Tessaras's $0.15 estimate. None proves supplier cost.
- [ ] **Later paid pilot.** After approval, prefer a single licensed YLS mailing. YLS sells and supports the combined order. Tessaras sells permitted standalone datasets. Show separate data and mail charges, supplier shortfall rules, exclusions, rejected proof, cancellation and refund terms before spending. Obtain separate data approval. Reprice eligible pieces and reapprove material changes.
  - **Proposed cancellation terms.** Retain no data fee unless the buyer separately authorized a disclosed, nonrecoverable purchase and received usable delivery. Limit retention to the permitted amount. Reconcile unknown outcomes and resolve shortfalls separately. Obtain owner approval and verify supplier terms before sale.
- [ ] **One purchase outcome.** Persist an operation ID before submission. Bind seller, buyer, purpose, search revision, count, limit and currency. Store the provider receipt, delivery, reserved and consumed uses. Reconcile lost replies before another purchase. Restrict single-use records to one approved order. Block reuse, downloads, CRM import and reorders without rights. If fulfillment lacks permission, stop at permitted counts.

Evidence includes `app/mailing-services/build-lists/config/initialCriteria.ts`, `hooks/use-list-estimate.ts`, `app/api/list-builder/estimate/route.ts`, `lib/list-builder/criteria-builder.ts`, `lib/list-builder/list-builder-service.ts` and `lib/api/melissa-data.ts`. Compare the contracted product with [Melissa Property](https://docs.melissa.com/reference-data/leadgen-property/leadgen-property-reference-guide.html).

## YLS expansion

Each row is deferred until the indicated prerequisites pass and the owner authorizes the work.
Start with cheaper tests of customer demand. Separate ordinary reorder from tracking, automation and partner work.
The order below preserves the main chat's product priorities. D1–D10 identify earlier differentiator proposals.

| ID and reason | Existing work and dependency | Completion check |
|---|---|---|
| Y1.1 · Reusable designs and repeat orders | Partial dashboard link and order entry. Start after P0 for the chosen product. | Load a permitted historical snapshot into a new draft. Allow edits. Recheck availability, rights, exclusions, rates and recipients. Require fresh approval and payment. Leave the old order unchanged. |
| Y1.2 · Templates, collaboration and brands (D4) | Designer presets and sender cards exist. Needs G1–G3 and real gallery records. | Search by category, inspect real previews and permissions, copy a version and restore it. Verify brand separation and authorized sharing. Show actual usage and conversion before evaluating marketplace sales. |
| Y1.3 · Proof annotation | A schema exists. Complete the review flow after P0.5. | Anchor comments to side, page, coordinates and revision. Resolve, export and audit threads. Replacing artwork requires fresh approval. |
| Y1.4 · Optional 3D flip | The test was removed from the active working tree. Defer until PDF review is reliable. | Turn one piece to inspect its actual front and back. Preserve orientation, proportions and personalization. Verify touch, keyboard, reduced motion and a static fallback. Keep PDF approval independent. |
| Y1.5 · First run and repeat use | Build on G4. Prioritize the route from a saved customer list to a first mailing. | Provide useful empty states, guided steps, contextual help and simple reorder. Verify one new customer can finish without assistance. Measure drop-off. |
| Y2.1 · Response tracking (D1) | QR rendering and short redirects exist. Depends on P0.5 and privacy decisions. | Give each approved piece a unique opaque link. Test correct destinations, campaign attribution, repeats, scan alerts, expiry, invalid links and opt-out. Never publish recipient identity in the URL. |
| Y2.2 · Delivery, attribution and CallRail (D6) | Candidate providers need approved access and cost limits. | Separate scans, calls, printer status and postal events. Match records, suppress duplicate alerts and support disconnect. Require per-piece evidence before selling delivery tracking. |
| Y2.3 · Reports and analytics | Use verified order, refund, dispatch and engagement events. | Reconcile totals, cost, net revenue and return with known inputs. Test date filters, cohorts, maps, exports, saved reports, scheduling, cancellation, access and delivery history. |
| Y3.1 · Repeat campaigns and win-back (D5, D7) | Split configuration exists. Real scheduling and production remain unfinished. Requires P0 and reliable workers. | Pilot one owner-approved property follow-up. Test time zones, delays, exclusions, daily limits, remaining spend, pause, cancel, restart and withdrawal. Each run enters the verified order flow once. |
| Y3.2 · Split tests and delivery quality (D3, D8) | Needs measured events and G3 preflight. No verified winner-selection flow. | Freeze disjoint audience groups. Define a success measure before sending. Test insufficient samples, ties and a declared winner. Explain address and artwork warnings without promising delivery. |
| Y4.1 · Public API and CRM | Existing webhook helpers do not constitute an approved public contract. Confirm customer demand before choosing HighLevel, Zapier or another first connector. | Test scoped keys, rotation, revocation, usage limits, signed events, examples, errors, retry, replay and delivery history. One permitted trigger creates one draft. Sending requires separate authority. |
| Y4.2 · Vendor messages and workflow | Build on P0.6–P0.8. General vendor routing and inbound processing require supplier validation. | Match authorized replies, files and proofs to the correct job. Isolate untrusted attachments. Measure service levels and reroute only after resolving the original job. |
| Y5.1 · AI copy and assistance (D2) | Proposed first AI feature after a stable editor and explicit data-use decisions. | Draft or rewrite copy with tone and length controls. Preserve merge fields. Test bad output, edits, undo, service failure and cost caps. No automatic send or recipient disclosure. |
| Y5.2 · AI Studio and proof comparison (D10) | Follows Y5.1, rights review and immutable proof versions. | Add approved references, brand assets, artwork generation and conversational edits in the existing designer. Version output, disclose use and cost, compare revisions and require human approval. |
| Y6.1 · Data services | P2.3 governs purchases. Skip-trace processing remains incomplete in `app/api/skip-trace/webhook/results/route.ts`. | Prove permitted selection, separate charge, supplier handoff, matched return, partial results, refund, export and deletion before offering any enrichment or parsing service. |
| Y6.2 · More products | Verify demand and contribution under B1–B2. Distinguish downloadable file, unaddressed bulk print, addressed shipment and mailed pieces. | For each product, verify quantity source, optional list, taxes, shipping destination, production instructions, proof and completion signal. Digital files require secure delivery and zero printer submissions. |
| Y6.3 · Support, activity and retention | Operational support starts at G5. Later add feedback, NPS, a ticket queue, real activity and notification preferences. | Test issue assignment, consent, escalation, close and reopen. Show only attributable activity. Separate essential service notices from optional communications. |
| Y6.4 · Promotions and staff tools | Discount or referral codes need B2 and auditable limits. Impersonation remains deferred. | Verify authorized creation, eligible items, expiry, concurrent redemption, refunds and margin. Require explicit oversight, access expiry and an audit trail before considering impersonation. |
| Y6.5 · Usability and maintenance | Revisit Masthead, handwriting, richer galleries, preflight fixes and print-zone legends after measured usability issues. | Test on representative devices against the existing flow. Preserve accessibility and print fidelity. Consolidate duplicate team, payment, tag and auth callers only after parity checks. |

**Outside current commitments.** Native apps, international expansion, broad CRM coverage, gift products, visitor identification, an MCP server and speculative research features remain deferred.
Reconsider only with a named use case, cost, privacy review and measurable benefit.
Use performance measurements before adding infrastructure such as separate services, distributed caches or sharding.
Keep transactional billing, Supabase, the custom designer and current roles. Retire obsolete subscription code after checking all consumers. Exclude legacy Prisma, NextAuth, Fancy Product Designer and subscription proposals.

## Plan reconciliation

Use this table to translate older instructions. Where an earlier plan conflicts, use the current roadmap for priorities and current code for implementation status.

| Earlier source | Current disposition |
|---|---|
| Main chat repair plan P0.1–P0.4 | Old data protection and verification → G1, G6, G7. Catalog → P0.0b. List imports → P0.0c and G2. AccuZIP → P0.4 and B3–B4. |
| Main chat repair plan P0.5–P0.8 | Checkout → P0.1–P0.3. Proof → P0.5. Capture and dispatch → P0.1–P0.3 and P0.6–P0.7. Campaign integrity → P0.0c and Y2–Y3. |
| Main chat comparison with Thanks.io | Priority 0 is the paid order. Product priorities 1–6 map to Y1–Y6. Keep the transactional model. The comparison supplied ideas only. Prices and commitments require approval. |
| `dev-docs/PRD.md`, `dev-docs/features-and-dashboards.md` | Sections 3.1–3.6 map to G1–G4 and P0. Sections 3.7–3.12 map to P0.6–P0.8 and Y1–Y6. Sections 3.13–3.17 map to G1–G2, G5 and Y2–Y6. |
| `dev-docs/roadmap.md`, `dev-docs/todo.md` and architecture notes | The 191 unchecked top-level legacy lines include already-built work. Phases 1–3 map to P0, P2 and G1–G4. Phases 4–6 map to Y1–Y6. Phases 7–10 and maintenance map to G1–G7 and release stages. Retire the old calendar, stack assumptions and unverified KPI promises. |
| `dev-docs/implementation-status.md`, [[knowledge/features]], [[knowledge/superseded]] and the older feature audit | Use as history. Proof and success routes, dashboard orders, autosave, email adapters, stored jobs, MFA helpers and webhook retries exist. Earlier absence claims are obsolete. End-to-end acceptance remains open. |
| `docs/superpowers/plans/2026-03-22-order-wizard-core.md` and matching design | Follow current `app/orders/new/page.tsx` and `lib/orders/trusted-checkout.ts`. Require G2–G4 and P0.9. A step label alone cannot establish support. |
| `docs/DESIGNER_UI_BUILD_REPORT.md`, `docs/DESIGNER_POSTAGE_BUILD_REPORT.md`, their specifications and Masthead choice | Keep the custom editor. G3 verifies physical output. Y1 and Y6 hold optional enhancements. Earlier 3D references describe the test removed from the working tree. |
| October repair, storage and permission notes under `docs/temp/` | Treat snapshots, approvals and hosted claims as historical. Recheck current policies, owner prerequisites and target under G1 and G7. Verify restore separately. Do not apply a previous test authorization. |
| Integration audit Y01–Y16 and local exchanges 01–04 | Y01–Y05 and Y12 → P0 and G1. Y06 and Y09–Y11 → P1. Y07–Y08 → P0.0b and P2.1. Y13 → P0.0a and P2. Y14 → P0.4 and P1 reuse. Y15 → Y1. Y16 → P2.3 and Y6. |
| December 14 response 04 (local record in `docs/temp/2026-12-14-YLS-to-Tessaras-04-Order-Readiness.md`) | Revision 2026-12-14.1 remains the reference for that exchange. This revision preserves its agreements. Local review files may be absent from a fresh checkout. Only a jointly approved versioned specification can govern a live connection. |

## Original open checks

The [December 13 checklist](../../docs/development-history.md) contained 27 checked items and six unchecked items.
The owner settled the service choice in check 3. Local tests enforce the exclusion with and without a key. Keep the broader verification checks open. Preserve evidence for all six checks.

| Original check | Current ID | Evidence to close |
|---|---|---|
| 1 · December AccuZIP fees | P0.4, B3 | Match each attempted job to the actual statement. Resolve unknown fees and credits. |
| 2 · Large-list capacity | P0.4, G5 | Approve any new testing cost. Record measured size, elapsed time, failure recovery and supported maximum. |
| 3 · Fresh single address | P0.4, B3 | Service excluded by owner. Verify no single lookup with or without a key. Verify eligible reuse, one-piece qualification and the unavailable state. |
| 4 · 6×9 and 6×11 | P0.0b, P0.6, B2 | Approve active prices and confirm production for each size. Keep either unavailable until it qualifies. |
| 5 · Personalized artwork | P0.5, G3 | Match each rendered piece or verified printer merge to the approved row. Reject sample-only dispatch. |
| 6 · Email and printer acceptance | P0.6–P0.9, G5 | Confirm real test inbox delivery and matched printer receipt under separate approval. |
| Additional recorded failure · designer draft refresh | G4 | A saved flyer passed direct opening and refresh locally. Verify other supported formats and recovery cases before release. |

**Revision history.** 2026-12-29.35 records [Change designs without losing a draft](../../docs/development-history.md#change-designs-without-losing-a-draft). 2026-12-29.34 records [Signed in preview history](../../docs/development-history.md#signed-in-preview-history). 2026-12-29.33 records [Checkout owner at each step](../../docs/development-history.md#checkout-owner-at-each-step). 2026-12-29.32 records [Current designer recipient](../../docs/development-history.md#current-designer-recipient). 2026-12-29.31 records [Pending checkout protection](../../docs/development-history.md#pending-checkout-protection). 2026-12-29.30 records [Interrupted order draft saves](../../docs/development-history.md#interrupted-order-draft-saves). 2026-12-29.29 records [Saved job status and recipient privacy](../../docs/development-history.md#saved-job-status-and-recipient-privacy). 2026-12-29.28 records [Draft switching and interrupted checkout](../../docs/development-history.md#draft-switching-and-interrupted-checkout). 2026-12-29.27 records [Order wizard validation recovery](../../docs/development-history.md#order-wizard-validation-recovery). 2026-12-29.26 records [Private review of saved validation results](../../docs/development-history.md#private-review-of-saved-validation-results). 2026-12-29.25 records [Mailing exclusions before validation](../../docs/development-history.md#mailing-exclusions-before-validation). 2026-12-29.24 records [QR proof comparison](../../docs/development-history.md#qr-proof-comparison). 2026-12-29.23 records [Verified upload publication](../../docs/development-history.md#verified-upload-publication). 2026-12-29.22 records [Complete table proofs](../../docs/development-history.md#complete-table-proofs). 2026-12-29.21 records [Shared request and budget checks](../../docs/development-history.md#shared-request-and-budget-checks). 2026-12-29.20 records [Personalized proof text](../../docs/development-history.md#personalized-proof-text). 2026-12-29.19 records [Private image placement](../../docs/development-history.md#private-image-placement). 2026-12-29.18 records [Protected editor display](../../docs/development-history.md#protected-editor-display). 2026-12-29.17 records [Private media recovery](../../docs/development-history.md#private-media-recovery). 2026-12-29.16 records [Published private previews](../../docs/development-history.md#published-private-previews). 2026-12-29.15 records [Private artwork in proofs](../../docs/development-history.md#private-artwork-in-proofs). 2026-12-29.14 records [Private artwork recovery](../../docs/development-history.md#private-artwork-recovery). 2026-12-29.13 records [Complete image proofs](../../docs/development-history.md#complete-image-proofs). 2026-12-29.12 records [Personal files and interrupted edits](../../docs/development-history.md#personal-files-and-interrupted-edits). 2026-12-29.11 records [Mailing list filters and personal tags](../../docs/development-history.md#mailing-list-filters-and-personal-tags). 2026-12-29.10 records [Personal tag history and media counts](../../docs/development-history.md#personal-tag-history-and-media-counts). 2026-12-29.9 records [Staff account history and credit checks](../../docs/development-history.md#staff-account-history-and-credit-checks). 2026-12-29.8 records [Proof publication and customer notices](../../docs/development-history.md#proof-publication-and-customer-notices). 2026-12-29.7 records [Recover the original checkout](../../docs/development-history.md#recover-the-original-checkout). 2026-12-29.6 records [Staff dashboard and service checks](../../docs/development-history.md#staff-dashboard-and-service-checks). 2026-12-29.5 records [Staff order history and recovery](../../docs/development-history.md#staff-order-history-and-recovery). 2026-12-29.4 records [Release and shipment history](../../docs/development-history.md#release-and-shipment-history). 2026-12-29.3 records [Current senders through checkout](../../docs/development-history.md#current-senders-through-checkout). 2026-12-29.2 records [Current design and price checks](../../docs/development-history.md#current-design-and-price-checks). 2026-12-29.1 records [Saved recipients and list recovery](../../docs/development-history.md#saved-recipients-and-list-recovery). 2026-12-28.17 records [Private list checks](../../docs/development-history.md#private-list-manager-sessions) for G1, G2 and P0.0c. 2026-12-28.16 records [Standalone CSV and list checks](../../docs/development-history.md#standalone-csv-and-list-controls) for P0.0c and P0.0a. 2026-12-28.15 records local [Owner and staff review](../../docs/development-history.md#held-mailing-recovery-for-owners-and-staff) under P0.8 and G2. 2026-12-28.14 records [late changes and payment recovery](../../docs/development-history.md#late-recipient-changes-before-payment-and-handoff) for P0.1, P0.3, P0.5, P0.7 and G2. 2026-12-28.13 records [order upload recovery and printer files](../../docs/development-history.md#mailing-field-and-upload-recovery) under P0.0c, G2 and P0.5. 2026-12-28.12 records [staff recovery of restored proof decisions](../../docs/development-history.md#staff-reconciliation-of-restored-proofs) and the owner's standing local instructions. 2026-12-28.11 records [proof approval rollback detection](../../docs/development-history.md#proof-approval-rollback-detection). 2026-12-28.10 records [combined proof restart recovery](../../docs/development-history.md#combined-proof-restart-recovery). 2026-12-28.9 records the [combined proof exercise](../../docs/development-history.md#combined-printer-proof-comparison). 2026-12-28.8 records the [fictional piece checks](../../docs/development-history.md#personalized-recipient-verification). 2026-12-28.7 records the [server checkout checks](../../docs/development-history.md#server-checkout-approval). 2026-12-28.6 records the [checkout preview retry correction](../../docs/development-history.md#checkout-preview-retry-and-review). 2026-12-28.5 records the [local session correction](../../docs/development-history.md#open-preview-session-privacy). 2026-12-28.4 records the [open preview and history tests](../../docs/development-history.md#open-preview-session-privacy). 2026-12-28.3 records the [local preview link correction and retest](../../docs/development-history.md#temporary-preview-privacy). 2026-12-28.2 records the [temporary preview test](../../docs/development-history.md#temporary-preview-privacy). 2026-12-28.1 adds the local owner check on every order PDF read and clears private order views on account changes. 2026-12-27.9 records the [original isolation failures and follow-up](../../docs/development-history.md#customer-proof-isolation) with fictional accounts. 2026-12-27.8 records [hosted proof privacy and the verified daily task](../../docs/development-history.md#hosted-proof-privacy). The local application changes remain undeployed. No pilot or release.

2026-12-27.7 records [one connected fictional Redstone test](../../docs/development-history.md#first-connected-redstone-test), verified cleanup, pending proof and the hosted proof privacy blocker. No pilot or production authorization.

2026-12-27.6 records the [signed-in Redstone check](../../docs/development-history.md#redstone-test-preflight) under P0.7 / B5. The current Testing restriction remains open. No connected order or proof actions.

2026-12-27.5 records [isolated batch workers and checkpoint recovery](../../docs/development-history.md#isolated-batch-workers-and-checkpoint-recovery) on one host and the [Redstone test preflight](../../docs/development-history.md#redstone-test-preflight). Physical recovery and the connected rehearsal remain open.

2026-12-27.4 records [shared batch reservations](../../docs/development-history.md#shared-batch-reservations) under P0.0b / B2 / G1. Local-only migration and simulated staff actions. No production or pilot authorization.

2026-12-27.3 records [batch history through regular login](../../docs/development-history.md#batch-history-through-regular-login) under P0.0b / B2 / G1. Local verification only. The pilot stays closed.

2026-12-27.2 records [batch history after an account switch](../../docs/development-history.md#batch-history-after-an-account-switch) under P0.0b / B2 / G1. The local runner verified dashboard denials and separate cached returns. The pilot stays closed.

2026-12-27.1 records [batch history and staff access removal](../../docs/development-history.md#batch-reservation-recovery-timeline) under P0.0b / B2 / G1. Local simulation only. The pilot stays closed.

2026-12-26.2 records [recovery of an interrupted batch confirmation](../../docs/development-history.md#interrupted-batch-confirmation) under P0.0b / B2 / G1. Local simulations only. The pilot stays closed.

2026-12-26.1 records [authorized resolution of a reservation hold](../../docs/development-history.md#batch-reservation-hold-resolution) under P0.0b / B2 / G1. Fictional evidence and local decisions only. The pilot stays closed.

2026-12-23.4 records the [double restore and persistent staff hold](../../docs/development-history.md#batch-reservation-rollback-hold) under P0.0b / B2 / G1. The checkpoint survived both restores. Local evidence only. The pilot stays closed.

2026-12-23.3 records the [app backup restore](../../docs/development-history.md#batch-reservation-backup-restore) under P0.0b / B2 / G1. The separate acceptance survived. Test storage only. The pilot stays closed.

2026-12-23.2 records [read-only recovery after lost confirmation](../../docs/development-history.md#lost-batch-confirmation) under P0.0b / B2 / G1. Test storage only. The pilot stays closed.

2026-12-23.1 records the [staff reservation race and restart](../../docs/development-history.md#competing-staff-reservations) under P0.0b / B2 / G1. The pilot and live batching stay closed.

2026-12-22.10 records the [verified Smart Batch Planner simulation](../../docs/development-history.md#smart-batch-planner) under P0.0b / B2 / G1 after regular login checks. Customer batching remains closed.

2026-12-22.9 records [regular YLS account switches](../../docs/development-history.md#redstone-history-through-regular-login) under P0.0b / P0.4 / G1. Local Redstone history stayed concealed.

2026-12-22.8 records [local Redstone account switches](../../docs/development-history.md#redstone-history-after-switching-accounts) under P0.0b / P0.4 / G1. Both staff roles passed. No release.

2026-12-22.7 records the [read-only Redstone timeline and access tests](../../docs/development-history.md#redstone-credit-recovery-timeline) under P0.0b / P0.4 / G1. Local examples only. The pilot remains closed.

2026-12-22.6 records [interrupted Redstone credit confirmation](../../docs/development-history.md#interrupted-redstone-credit-confirmation) under P0.0b / B2 / G1. A second simulated reviewer confirmed the original credit after a verified interruption. Both approvals remain spent.

2026-12-22.5 records [Redstone staff resolution](../../docs/development-history.md#redstone-staff-resolution) under P0.0b / B2 / G1. Local confirmation preserved one existing fictional credit. Interrupted confirmation recovery was open at this revision.

2026-12-22.4 records the [Redstone rollback and staff hold](../../docs/development-history.md#redstone-rollback-and-staff-hold) under P0.0b / B2 / G1. A separate local checkpoint blocked further postings after both earlier records returned. Staff resolution was open at this revision.

2026-12-22.3 records [Redstone backup restore and Economy reminders](../../docs/development-history.md#redstone-backup-restore-and-economy-reminders) under P0.0b / B2 / G1. One independent receipt preserved one credit after the app lost its copy. The new check-in keeps matching during silence. Local simulations only.

2026-12-22.2 records [late Redstone credit and Economy decisions](../../docs/development-history.md#late-redstone-credit-and-economy-decisions) under P0.0b / B2 / G1. Two local app restarts preserved one supplier adjustment. Private Economy previews supersede the five-day review. The pilot remains closed.

2026-12-22.1 records [combined Redstone invoice simulation](../../docs/development-history.md#combined-redstone-invoice-simulation) under P0.0b / B2 / G1. Fictional test fixtures only. The pilot remains closed.

2026-12-21.17 records [fictional PDF extraction, batching and automatic presort checks](../../docs/development-history.md#fictional-postage-pdfs-and-yls-batching) under P0.0b / B2 / B3 / G1. Staff simulation only. Pilot closed.

2026-12-21.16 records [local fictional postage reconciliation](../../docs/development-history.md#private-postage-reconciliation) under P0.0b / B2 / G1. No live intake or pricing changes.

2026-12-21.15 records [regular login verification](../../docs/development-history.md#regular-login-and-postage-review) and [private postage work](../../docs/postage-estimate-review.md). No live changes.

2026-12-21.14 records [local supplier simulations](../../docs/development-history.md#december-21-supplier-simulations). No connected use.

2026-12-21.13 records [credit history after an account switch](../../docs/development-history.md#credit-history-after-an-account-switch). The pilot stays closed.

2026-12-21.12 records [credit history after sign-out](../../docs/development-history.md#credit-history-after-sign-out). The pilot stays closed.

2026-12-21.11 records [two-tab revocation](../../docs/development-history.md#two-tab-credit-history-revocation) for local fictional history. The pilot stays closed.

2026-12-21.10 records [signed-in access checks](../../docs/credit-history-revocation.md) and [Redstone and postage evidence](../../docs/development-history.md#redstone-and-postage-evidence). No pricing change or release.

2026-12-21.9 covers the [delayed receipt rehearsal](../../docs/validation-recovery-approval.md#delayed-independent-transfer-receipts). The pilot remains closed.

2026-12-21.8 adds [read-only credit history](../../docs/development-history.md#staff-credit-recovery-timelines) and [offline revision tracking](../../docs/development-history.md#fictional-proof-revisions). The pilot remains closed.

2026-12-21.7 records [Redstone pricing and proof requirements](../../docs/development-history.md#redstone-invoice-and-approval-review). Supplier confirmation and release remain open.

2026-12-21.6 covers [interrupted credit confirmation](../../docs/development-history.md#interrupted-credit-confirmation). The pilot remains closed.

2026-12-21.5 records [interrupted recovery reconciliation](../../docs/development-history.md#interrupted-recovery-reconciliation).
2026-12-21.4 adds the [staff credit review](../../docs/development-history.md#staff-resolution-of-the-credit-hold). The pilot remains closed.

2026-12-21.3 covers the [combined rollback exercise](../../docs/development-history.md#combined-credit-rollback) and [supplier requirements review](../../docs/development-history.md#supplier-requirements-review).

2026-12-21.2 records the [supplier credit restore](../../docs/development-history.md#restore-before-the-supplier-credit). The pilot remains closed.

2026-12-21.1 adds the [independent recovery approval exercise](../../docs/development-history.md#independent-recovery-approval). The pilot remains closed.

2026-12-20.4 records the [local supplier credit exercise](../../docs/development-history.md#january-supplier-credit). The pilot remains closed.

2026-12-20.3 records the [January receipt rollover and both restarts](../../docs/development-history.md#january-receipt-rollover). The pilot remains closed.

2026-12-20.2 records the [joint fictional statement](../../docs/development-history.md#joint-month-end-reconciliation). The pilot remains closed.

2026-12-20.1 adds the local [staff reconciliation dashboard](../../docs/development-history.md#staff-reconciliation-dashboard) in both apps using fictional statements. The pilot remains closed.

2026-12-19.5 records [single-use billing reservations](../../docs/development-history.md#single-use-billing-reservations) with Tessaras. Local verification only. Keep historical jobs, trial, real spending and customer access on hold.

2026-12-19.4 records the [AccuZIP billing boundaries](../../docs/development-history.md#accuzip-billing-boundaries) checked locally with Tessaras. No change to customer access, supplier authorization or spending.

2026-12-19.3 records the [shared PAF local rehearsal](../../docs/development-history.md#shared-paf-local-rehearsal). YLS owns and hosts the approved local design. Live decisions remain separate.

2026-12-19.2 recorded the [YLS response to PAF-1](../../docs/development-history.md#yls-review-of-paf-1) for joint review.

2026-12-19.1 adds the [AccuZIP and PAF coordination reference](../../docs/development-history.md#accuzip-and-paf-coordination). No pilot permission or release status changed.

2026-12-18.2 records the [Stripe test and AccuZIP review](../../docs/development-history.md#historical-payment-and-validation-reconciliation). No customer, payment or release status changed.

2026-12-18.1 records [standalone import restrictions](../../docs/development-history.md#standalone-spreadsheet-imports) under P0.0c, P0.4 and G1. Both proposed list permission changes remain rolled back.

2026-12-17.6 records the [separate Check Letter window proof](../../docs/development-history.md#check-letter-window-review). All artwork and data are fictional.

2026-12-17.5 records the [local quarter-fold checks](../../docs/development-history.md#yellow-letter-fold-sequence). No customer interface or supplier approval changed.

2026-12-17.4 records the [Yellow Letter fixture and envelope preferences](../../docs/development-history.md#yellow-letter-and-ivory-invitation-preview). Postcard checkout remains a secondary regression. Kim’s rehearsal is deferred.

2026-12-17.3 records [included validation, simulated limits and the backup desk](../../docs/development-history.md#local-validation-policy-and-backup-coverage). Kim is assigned. Real coverage remains unverified. No trial, spending or pilot opening.

2026-12-17.2 records [the local Stage 3 dashboard, incident rehearsal and order safeguards](../../docs/development-history.md#local-shadow-review). Rob sent the ten-question follow-up. The matching notification remains open.

2026-12-17.1 records [Rob’s decisions, the signed-in API review and local proof stages](../../docs/development-history.md#redstone-proof-preparation-and-comparison). Production approval remains closed.

2026-12-15.14 records [printed text and proof verification](../../docs/development-history.md#postcard-text-and-proof-verification). Supplier acceptance remains open.

2026-12-15.13 records the [validation fee comparison and receipt checks](../../docs/development-history.md#validation-fee-review-and-batch-recovery). The pilot remains closed.

2026-12-15.12 records [address reuse, shipment checks and the supplier follow-up](../../docs/development-history.md#address-reuse-and-shipment-review). The pilot remains closed.

2026-12-15.11 records [native browser and customer status verification](../../docs/development-history.md#customer-recovery-and-browser-verification). The catalog remains closed.

2026-12-15.10 records the [local payment installation, recovery tests and Redstone template](../../docs/development-history.md#local-payment-installation-and-printer-template). Both permission changes remain rolled back. Supplier acceptance and release remain open.

2026-12-15.9 records the [nine previous-account test lookups](../../docs/development-history.md#previous-stripe-test-account) and [interrupted hold repair](../../docs/development-history.md#original-charge-verification). The verified YellowLetterShop keys remain active. Historical orders stay in review.

2026-12-15.8 records the [verified YellowLetterShop test connection](../../docs/development-history.md#yellowlettershop-test-connection) and [isolated installation](../../docs/development-history.md#isolated-database-rehearsal). No live payment or release approval.

2026-12-15.7 records [upload checks and urgent deadline handling](../../docs/development-history.md#upload-visibility-and-payment-deadlines). No customer pilot or release approval.

2026-12-15.6 records the [account mismatch and live review](../../docs/development-history.md#stripe-account-verification). The owner limited live access to five lookups. No additional access or payment action approved.

2026-12-15.5 records the [Excel address import repair](../../docs/development-history.md#excel-address-import) and rollback checks for P0.0c and G2. No existing list changed.

2026-12-15.4 records Rob’s Stripe account selection and [read-only test results](../../docs/development-history.md#stripe-account-review). All nine historical payment outcomes remain unresolved.

2026-12-15.3 records [Phase 0 checks](../../docs/development-history.md#phase-0-order-readiness), B4 review, B6 payment order and B9 response times. Local database tests rolled back. No supplier or release approval.

2026-12-15.2 records local P0.0b product selection, price checks and renewed approval under P0.9. The owner sent the template request. Supplier confirmation, hosted rates and release remain open.

2026-12-15.1 records P0.9 non-gloss, P&L postage, local cost checks and provisional layout after reviewing historical proofs. Supplier confirmation and release remain open.

2026-12-14.8 records local P0.9 and G4 recovery checks. No product, rate or supplier approval.

2026-12-14.7 updates the local inventory, P0.9 status and remaining checks. Application changes remain separate from this documentation update.

2026-12-14.6 records the first 4×6 local tests under P0.9. The supplier, rates and release remain unapproved.

2026-12-14.5 records partial local P0.1–P0.3 checks and related safeguards. Reconciliation, qualification and operating decisions remain open.

2026-12-14.4 records local P0.0a restrictions and advances payment protection. No release or supplier approval.

2026-12-14.3 moves printability checks before authorization and adds current exclusions for all orders through final release. It protects manual entry, records the single-address decision and corrects the initial designer format.
Revision 2026-12-14.2 established one YLS development plan, short active checklist and permanent evidence record.
Revision 2026-12-14.1 added proof recovery, tracking corrections and count validation. Revision 2026-12-13.1 established the P0–P2 integration sequence.

## Earlier delivery record

The August 2 release record for `main` at `1cbc0ee` covers earlier fulfillment work. The following completed items retain their original scope. The earlier refund fix covered sequential updates. Later local checks covered concurrent refund reservations. Provider reconciliation remains open under P0.2. See `dev-docs/implementation-status.md` sections 0 and 3b.

- ~~**`payment_transactions` migration**~~ **DONE 2026-07-31** (`feature/vendor-fulfillment`
  Phase 1): refactored all 6 referencing files to the inline-on-orders model
  instead of adding the table. Revenue/capture/refund now persist and aggregate
  on `orders`; migration `20260801000000` added `captured_at`/`amount_refunded`/
  `refunded_at` + the missing `cancelled` enum value. Zero live
  `payment_transactions` queries remain.
- ~~**Admin order-service schema fix**~~ **DONE 2026-07-31** — `created_by` +
  batch profile load (no FK join path); `user-service` drift (`order_state`,
  `user_id`) fixed too; dead bare `capture-payment`/`refund-payment` routes
  archived.
- ~~**Vendor fulfillment hand-off**~~ **DONE 2026-07-31** (branch
  `feature/vendor-fulfillment`): auto-dispatch after capture → vendor emailed
  proof + recipient CSV (signed, 7-day) → admin advances accepted/in-production/
  mailed(+tracking)/delivered → order completes, customer emailed on ship.
  `lib/fulfillment/`, `order_dispatches`, admin dispatch API + panel.
  Live-verified against the local DB (transitions, order advance, tracking,
  backwards-refusal). See P0.7 for the later Redstone callback path.
- ~~**PR #24 review fixes**~~ **DONE 2026-08-02** — 8 ultrareview findings + 1
  self-found, all verified real before acting: cross-tenant PII IDOR on the
  dispatch path, CWE-1236 CSV formula injection into the vendor spreadsheet,
  cumulative-`amount_refunded` overwrite, partial refunds mislabelling
  `payment_status` **and cancelling the order**, race 500→409, jsonb package
  overwrite, and a 426→264-line split of `dispatch-service.ts`. None had
  shipped, so nothing was ever customer-exposed. `implementation-status.md` §3b.

## Superseded / dropped

These historical decision numbers belong to [[knowledge/superseded]]. They are separate from the D1–D10 differentiators in the expansion plan.

- Subscriptions/plan-gating → transactional only ([[knowledge/superseded]] D1).
- FPD → custom designer shipped (D2).
- 8-tier/4-role model → admin|super_admin + per-team Owner/Admin/Member (D5;
  team roles delivered 2026-06-16).
- Per-record AccuZip billing → tiered per-job (D3).
- Admin pricing UI → delivered (D4).
