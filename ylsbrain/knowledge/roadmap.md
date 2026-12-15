---
kind: knowledge
slug: roadmap
status: current
updated: 2026-12-14
layer: roadmap
sources:
  - dev-docs/implementation-status.md
  - dev-docs/roadmap.md
  - dev-docs/todo.md
  - docs/temp/yls-feature-audit-report.md
  - TASKS.md
  - AGENTS.md
  - docs/development-history.md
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
---

# YLS master development roadmap

**Revision 2026-12-14.7 · December 14, 2026 · Priority 0 implementation authorized locally**

[Current checklist](../../TASKS.md) · [Development history](../../docs/development-history.md) · [Session rules](../../AGENTS.md)

**Current work · P0.9, first 4×6 candidate.** The [local simulations passed](../../docs/development-history.md#postcard-4x6-local-qualification). Confirm the product and costs under B1 and B2. Keep list sourcing and customer checkout closed.
Verify that YLS can print the order before requesting a payment hold. Protect against wrong payments, duplicate actions and lost results.
Recheck current recipient exclusions on every order immediately before printing, including orders with a saved copy of the approved recipients.
The first release candidate is one immediate US mailing with customer-owned recipients and static artwork.
The owner selected 4×6 for local qualification first. The options, actual prices and printer still need approval. No product has passed the release checks below.

This document sets YLS priorities, dependencies and completion criteria. Use the current working files to establish what actually works.
The owner's current instructions control scope and permissions. A roadmap entry never authorizes implementation, spending, external contact, Git publication or release.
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
| 4 | P0.4–P0.7 and remaining P0.3, orders and operations | Pilot product, rate and data rules identified | Prove batch validation, reuse and proof recovery. Bind approval and capture to the production package. Recheck eligibility immediately before each printer handoff. Prove recovery. |
| 5 | P0.8–P0.9 and G5–G7, release owner · P0.9 local candidate under review | Build alerts with each repair. Finish before external use. | Record all applicable checks, one complete rehearsal, recovery and explicit release decisions. |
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
The local tree contains 33 page files and 118 route handlers, including 113 under `app/api`. The count includes `app/.identity/route.ts`.
The same tree contains 57 Mocha test files, 41 SQL migrations, 12 SQL assertion files and two GitHub workflows.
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
| Home dashboard and order history | **Partial.** `app/dashboard/page.tsx` and `app/dashboard/orders/page.tsx` load orders. The dashboard points to `/dashboard/users/invite` without a matching page. Activity uses samples. | G4. Match real counts, roles, search, filters, order links and empty states. Fix or remove dead links and sample activity. |
| Lists and recipients | **Partial.** Unverified list and record dialogs are paused. Uploads and order contact entry remain available. List and record history still need review. | P0.0c and G2. Save actual changes or withhold those actions. Reload in a new session and verify rows, totals and ownership. |
| Imports, mapping and data quality | **Partial.** `app/api/mailing-lists`, `lib/utils/excel-parser.ts`, `lib/orders/persist-upload.ts` and `lib/validation` cover distinct paths. Separate address and mailbox checks simulate results. | G2 and P0.4. Compare real rows after import. Reject unsupported inputs clearly. Never treat a heuristic as paid verification. |
| Tags, duplicates, versions and bulk actions | **Partial.** `app/api/tags` and `app/api/bulk-operations` exist. Some tag statistics and duplicate detection are simulated. `lib/version-history/undo-redo.ts` has limited coverage. | G2. Test add, rename, search, merge, restore and cancellation on supported resources. Show actual affected rows and preserve unrelated changes. |
| Sender cards and multiple brands | **Present.** `app/dashboard/contact-cards`, `app/api/contact-cards` and `components/orders/steps/ContactCardsStep.tsx` cover sender selection. | G2. Verify create, edit, default, deletion and team access. Match the approved sender in design, proof and printer output. |
| List Builder and list sourcing | **Locally restricted.** The page and direct sourcing routes are unavailable. The order wizard still accepts owned contacts. | P0.0a, then P2. Distinguish draft criteria from a verified count, authorized purchase and licensed delivery. |
| Galleries, templates and saved designs | **Partial.** `app/templates` uses static data. `app/dashboard/templates` uses samples. The template API references `mail_templates` without a matching local creation migration. | G3 and Y1. Verify real template ownership, search, preview, save-as and reopen. Keep unavailable entries out of checkout. |
| Custom editor and postage | **Local for selected cases.** `components/designer` includes formats, layers, text, images, tables, QR, tokens, preflight and postage zones. | G3 and P0.5. Check both sides, orientation, fonts, clipping, resolution, address area, postage, bleed and final PDF. |
| Media and sharing | **Partial.** `app/api/assets`, `lib/assets/share-service.ts` and `app/share/[token]` support media and share links. Bucket privacy assumptions differ. | G1. Prove private access, explicit public publishing, usage limits, download, link expiry, revocation and safe deletion. |
| Order wizard and drafts | **Partial.** Saves check the server revision. A synthetic manual draft and a saved 8.5×11 flyer survived browser reload. Stale edits failed in simulated routes. | G4. Resume direct links and refresh without losing or crossing orders. Test a second tab, stale save, expired draft and failed save. |
| Address validation | **Local batch and reuse checks.** Single-address requests cannot start a new paid validation. Private receipts track uncertain jobs. Supplier cost and capacity remain open. | P0.4, B3. Enforce the owner's exclusion of fresh single-address validation. Verify batch access, cost, reuse, failures and uncertain outcomes. |
| Checkout and terms | **Closed pending qualification.** Server checks cover current pricing, exclusions, artwork, printer capability and consent. A simulated product exercises the eligible path. | P0.0b and P0.1. Recalculate totals on the server. Reject stale data, missing terms, changed artwork or unsupported fulfillment before spending. |
| Payment methods, hold and submission | **Local simulation.** A private attempt binds the draft, owner and quote to one payment. Retry covers an interrupted order insert. Historical holds need review. | P0.1–P0.3. Check saved and new methods, challenge, decline, abandoned holds, duplicate submission and recovery after interrupted writes. |
| Preview, official proof and order status | **Partial.** Proof recovery uses an order-specific file and SHA-256 digest. Approval checks the current bytes. Test delivery and deadline recovery remain open. | P0.3 and P0.5. Separate the sample from final approval. Match the immutable package and show an actionable state after failure. |
| Fulfillment, notifications and tracking | **Restricted.** Each handoff checks the current order, proof, recipients and payment after staging. Missing legacy evidence blocks release. Printer acceptance remains unverified. | P0.6–P0.9. Prove acceptance, shipping, corrections and recovery with the selected printer. Distinguish posted, in transit and delivered. |
| Reorder and campaigns | **Restricted locally.** Reorder links stop with a notice. Unverified campaign sends and simulated execution records are blocked. Historical entries still need reconciliation. | P0.0c, Y1 and Y3. No simulated send, silent reuse or old approval. Each new send needs current rights, exclusions and payment. |

### Staff, business operations and platform

| Area | Current evidence | Required outcome |
|---|---|---|
| Administration and access | **Present.** `app/dashboard/admin` and `lib/admin/require-admin.ts` cover user lookup, notes, credits, account actions and order tools. | G1. Test both platform roles and ordinary users. Record actor, reason and result for changes. No implicit authority to spend. |
| Teams and permissions | **Partial.** Both `app/api/team` and `app/api/teams` exist. `app/dashboard/team-management/page.tsx` requests template deletion without a matching item route under `app/api/access-control/templates`. | G1. Verify invitation, expiry, membership, transfer, resource picker, wildcard grants, revocation and template operations. Keep one behavior across callers. |
| Staff orders, prices, payments and refunds | **Local safeguards.** Unchecked status changes are blocked. Refunds reserve the available balance and track provider references. Disputes and uncertain results require review. | P0.1–P0.3. Prevent arbitrary status jumps. Prove matching, reconciliation, price history, partial refunds and accurate net revenue. |
| Vendors, support and communications | **Partial.** `app/api/vendors` has directory, communications and performance routes. The printer and notification paths require separate evidence. | P0.6, G5. Verify routing, delivery, customer escalation and supplier acknowledgment. Separate staff notes from confirmed supplier events. |
| Analytics, short links and admin health | **Partial.** `app/api/analytics`, `app/s/[shortCode]` and `lib/admin/analytics-core.ts` exist. The AccuZIP health check only checks for configuration. | G1, G5 and Y2. Scope reports to the correct owner. Reconcile spend and refunds. Distinguish configuration, connectivity and successful business results. |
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
  - Test a manual batch, eligible reuse, an uploaded list and a saved list alongside blocked sourcing requests. Require zero supplier calls for disabled sourcing. Use simulated validation for valid orders.
- [ ] **P0.0b · Catalog and price integrity.** Reconcile the homepage, active admin rates, designer, quote, checkout, invoice and printer options. Publish only their supported combinations. Remove unavailable choices or explain the restriction before design work. Block unknown formats instead of substituting a 4×6 postcard.
  - The previous public table listed $0.95 for one first-class 4×6. Code defaults yield $1.18. Neither confirms the current hosted rate. Verify the same tier, postage, stock and finish on every surface.
  - The previous default was the 8.5×11 Real Estate Flyer (`letter_8_5x11`). New designs now use the first approved format or pause when none qualifies. Saved designs keep their format.
  - The 6×9 constant in `components/designer/mail-spec.ts` does not set that initial template. Both 6×9 and 6×11 lack default printing rates. Checkout includes 5×7 and folded letters absent from the designer format set.
  - Open a new blank order design on the first approved product with active rates and verified printer support. Show an unavailable state if none qualifies. Preserve existing drafts, saved formats and explicit template selections. Test supported and rejected combinations.
  - Test price changes, missing rates and unavailable configuration. Require a fresh quote and explicit agreement for changed terms. No hidden fallback to a cheaper or more expensive product.
  - Review public claims for free address checks, skip tracing, mail tracking, list formatting and parsing. Require an available service, approved price and delivery evidence for each claim.
- [ ] **P0.0c · Trustworthy saves and send history.** Withhold unverified list creation and editing, unsupported repeat sends, misleading activity and false verification claims. Test UI and direct callers. Confirm persistence after reload. Require real fulfillment evidence before marking a piece sent.
  - Preserve genuine order imports and edits. Test the separate list-manager dialogs with unique synthetic values. No success message may outlive a failed write.
  - Compare historical campaign records against dispatch evidence. Flag uncertainty for review. Never trigger a new production job to correct a status.

Evidence includes `app/mailing-services/build-lists/page.tsx`, `hooks/use-list-estimate.ts`, `lib/api/accuzip/count.ts` and `lib/api/accuzip/fetch.ts`.
Check `components/designer/mail-spec.ts`, `lib/orders/mailing-options.ts`, `lib/orders/pricing-config.ts` and `lib/fulfillment/redstone-core.ts` for product compatibility.

### P0.1 through P0.9

The following checks apply before opening each affected customer workflow. Run low-cost failure simulations first.
**Unresolved payment records from .5.** Two historical authorizations have unknown deadlines. Six local captures lack recorded printer acceptance. Check existing references before any action. Use the local repair file `scripts/order-review.sql` for P0.8 triage. It sends no notifications. The simulated checkout and SQL tests do not close provider or release checks.

Start P0.3 with P0.1 and P0.2. Check production capability before authorization. Complete proof, capture and release checks with P0.4–P0.7.

- [ ] **P0.1 · Match payments to orders.** Load the payment from the intended order. Check the customer, operator authority, amount, currency, quote, proof decision, hold expiry and state before capture. Check the original charge and refundable balance before refunding. A mismatched ID must cause zero provider calls. Confirm exactly one intended row changed. Test both staff and customer actions, wrong accounts, stale revisions, duplicate clicks and competing requests.
  - Trace `app/api/admin/orders/[orderId]/payment/route.ts`, `lib/admin/order-service.ts`, `app/api/payments/intent/route.ts` and `lib/payments/intent-metadata.ts`. Exercise abandoned and intentionally repeated orders with identical quote inputs. Keep retries on one attempt. Give a new purchase its own identity.
  - Before creating or confirming a payment intent, run the server checks in P0.3 for staff and customer requests. Reject unsupported orders before any hold. Recheck eligibility at capture, including direct requests and retries.
- [ ] **P0.2 · Recover money movements.** Record each operation and provider refund ID. Acknowledge durable receipt separately from successful processing. Distinguish pending, failed and completed refunds. Concurrent $3 and $4 refunds must total $7. Use valid provider reasons and separate staff notes. Reconcile missing writes, unmatched orders, disputes and lost replies. Replaying a delayed capture must keep a refunded order refunded. Keep printer cancellation separate. Recover an authorized payment even when inserting the order fails. Preserve a retryable attempt before provider contact.
- [ ] **P0.3 · Check production readiness before authorization, capture and release.** Apply the following checks on the server. Keep customer and staff actions subject to the same rules.
  - **Before authorization.** Verify the size, rate, eligible recipients, quantity, artwork, options and printer capability. Reject personalized batches if YLS can produce only a sample. Unknown capability must stop checkout. Test that a blocked two-recipient order creates no payment intent, hold, charge or printer job.
  - **Before capture.** Show the official proof after submission. Recheck eligibility and production capability. Verify the customer's approved revision, quote, files and recoverable handoff. Require matched output for each personalized piece or a verified printer merge. Test changed capabilities after authorization.
  - **Before release.** Require confirmed payment for this revision and apply the final exclusion check in G2 immediately before each production attempt. Keep the paid-order dispatch check in place. Detect paid orders with no dispatch. Release unused holds safely.
  - Record the provider's capture deadline and set an earlier decision cutoff. Keep proof access, approval validity and payment expiry separate. Track rendering, private file storage, link signing and notification separately. Resume the missing step on the same order. Never replace approved bytes during recovery.
  - Alert the operator and customer when the proof stalls. Allow cancellation without a PDF. Release an unused hold on terminal failure, rejection, cancellation or cutoff. Reconcile uncertain releases and captures before retry. Require fresh consent for a new hold and a fresh decision on the current quote and proof. Never renew silently.
  - Test a failed render, failed signing, duplicate submission, delayed approval, cancellation before approval and expiry during capture. Apply the same checks to staff actions. A canceled hold must show a recovery action and allow no capture or dispatch. A lost capture reply must resolve to one confirmed outcome before production.
- [ ] **P0.4 · Verify addresses and recover jobs.** Match each address version, owner, selection, purpose, validation age and rules. Test vacancy, false positives, no-stat and its exceptions, D/S, incomplete and contradictory results. Review a changed unit even when the count is unchanged. Invalidate stale approval. Save the AccuZIP job ID immediately after upload. Resume known jobs. Reconcile unknown outcomes before resubmitting. Verify fees, hosting limits and eligible reuse.
  - **Owner decision (B3).** Exclude fresh single-address validation. Permit genuine batches of two or more within verified limits and eligible reuse. One verified recipient may still qualify for a one-piece order, including one remaining after batch review.
  - Test a single address with missing, expired, changed or unauthorized evidence. Explain why validation is unavailable. Preserve the draft. Make no provider call even with a separate key configured. Never pad a list or bypass validation.
  - Separate the local validation job from the supplier job and any validation purchase. Verify the owner, list revision, submitted rows, price and spend approval before a billable call. Bound retries and reuse by policy. Verify cached results retain the original validation time and current recipient identity.
- [ ] **P0.5 · Freeze the production package.** Bind approval to an immutable PDF revision, checksum, quantity, options and stable piece references. Match the final printer file and artwork by reference before release. Preserve Unicode, punctuation, quotes, units, joint and company names and leading zeros. Reject duplicate headers and unsafe spreadsheet values. Hold unsupported conversions for review. Omit unrelated email, phone and internal source IDs.
- [ ] **P0.6 · Prove each printer option.** Require distinct job instructions and supplier acknowledgment for standard and upgraded stock, finish, color, bleed, postage and delivery. Test every enabled handoff, including email. Block silent defaults. Confirm signed-file retrieval, artwork mapping and access expiry. Two 100-piece examples priced at $118 and $133 produced identical Redstone requests in simulation.
- [ ] **P0.7 · Prevent duplicate or lost production.** Keep the existing dispatch reservation. Hold uncertain submissions for supplier lookup. Neither timeout nor duplicate ID proves receipt of this revision. Match the supplier job, approved files and quantity before retry.
  - Apply G2 after reserving the attempt and immediately before sending to a printer, including email and retries. Stop if the checked revision changes. Never resubmit an uncertain job to correct exclusions. Escalate a late opt-out after handoff for supplier review.
  - Record a durable receipt before acknowledgment. Track application, order update and notification separately. Recover incomplete steps after a crash. Test receipt failure, failure between dispatch and order writes, and a lost acknowledgment. Replays must converge on one consistent order, one shipment notice and one production job.
  - Match the supplier job to the exact dispatch attempt. Verify which correction came last using supplier evidence. An order, status, tracking value or arrival time alone cannot establish freshness. If lookup is unavailable, hold the update for manual confirmation. Never infer a tracking number from a link.
  - Test shipment A, repeat A, corrected tracking B under the same status, late A and a late failure. Preserve verified B on the dispatch and order. Prevent stage reversal, repeat notices, extra financial effects and unintended resubmission.
- [ ] **P0.8 · Make failures visible.** Before beta, assign a named responder, deadline, escalation and recovery action per alert. Payment alerts cover approaching deadlines, charges, refunds and unapplied events. Operations alerts cover missing proofs, delayed validation, repeat expense, conflicting tracking and inconsistent dispatch records. Rehearse recovery and record detection and resolution times. Alert operations when exclusions stop an approved or paid job. Show the order owner how to resolve it.
- [ ] **P0.9 · Qualify one product at a time.** Record the environment, revision, owner and evidence. Test upload, saved and manual data, draft recovery, pricing, proof approval or rejection, interrupted checkout, expired authorization, payment recovery, fulfillment and refund. Verify customer notifications and printer acceptance in an approved environment. A successful physical mailing needs one intended charge and one matching production job. Rejected work must never print.
  - **4×6 local checks.** See the [two-sided proof results](../../docs/development-history.md#postcard-4x6-local-qualification). The Redstone request omits paper stock and finish. Confirm both before a supplier rehearsal. Operating rules and a full customer rehearsal remain open.

**Earlier P0 failures and current safeguards**

The following simulations exposed risks before the local repairs. See the [local test records](../../docs/development-history.md) for coverage and remaining checks. A successful simulation does not confirm supplier behavior.

| Paths | Findings and current limits |
|---|---|
| `lib/admin/order-service.ts`, `lib/payments/payment-intent-service.ts`, `app/api/payments/webhooks/stripe/route.ts` | Earlier simulations advanced order B using A's payment, recorded $4 of $7 refunded and acknowledged a failed write. Local payment checks now match attempts, reserve refunds and retain unprocessed events. Reconcile prior references separately. See `lib/payments/reconcile.ts` and `tests/payments/refund-core.test.ts`. See [Stripe event handling](https://docs.stripe.com/webhooks) and [refund states](https://docs.stripe.com/refunds). |
| `app/api/orders/[orderId]/approve/route.ts`, `lib/fulfillment/dispatch-core.ts`, `lib/orders/generate-proof.ts` | The original two-recipient sample failed dispatch after capture. The local checks now reject sample-only artwork before authorization. The official proof uses a non-overwriting path and a separate digest. Approval rechecks the stored bytes. |
| `app/api/accuzip/upload/route.ts`, `lib/orders/trusted-checkout.ts`, `lib/fulfillment/dispatch-recipients.ts`, `lib/fulfillment/dispatch-service.ts` | Earlier orders could use stale or unfiltered recipients. The local path now requires an approved snapshot. It checks current exclusions before authorization, capture and each handoff. Verify deletion and reimport history under G2. See `lib/orders/recipient-check.ts` and `lib/orders/recheck-production.ts`. |
| `app/api/orders/submit/route.ts`, `lib/orders/generate-proof.ts`, `lib/orders/order-summary.ts` | Earlier failures left a hold without a PDF or showed a canceled payment as ready. Local tests now cover proof recovery, rejection without a PDF, cancellation and lost capture replies. Confirm real deadlines and interrupted browser recovery. See [Stripe authorization expiry](https://docs.stripe.com/payments/place-a-hold-on-a-payment-method). |
| `lib/api/accuzip/cass-results.ts`, `lib/api/accuzip/validation.ts`, `lib/orders/validation-reuse.ts` | An earlier simulated unit change reached the CSV. Current recipient checks reject unit changes. `lib/orders/validation-receipt.ts` records provider references. Recovery without a provider ID remains open. Verify charges against job logs and the [AccuZIP usage policy](https://accuzip.com/products/restful-api-for-data-cleansing-and-direct-mail/direct-mail-api/usage-policy/). |
| `lib/fulfillment/dispatch-service.ts`, `lib/fulfillment/redstone-core.ts`, `lib/fulfillment/redstone-client.ts`, `lib/fulfillment/redstone-dispatch.ts` | The old path could change recipient text and retry up to three times. The local Redstone path rejects lossy conversions, makes one attempt and holds duplicate or uncertain results for review. Stock and finish remain unspecified. |
| `app/api/webhooks/redstone/[token]/route.ts`, `lib/fulfillment/redstone-status-core.ts`, `tests/fulfillment/redstone-status-core.test.ts` | The callback receiver exists. It reserves an order/status key before the transition. After a simulated write failure, the replay and changed tracking both received success without another transition. Verify supplier behavior separately. |
| `lib/fulfillment/dispatch-status.ts`, `lib/fulfillment/dispatch-core.ts` | In separate simulations, YLS marked a dispatch shipped despite a failed receipt insert. A failed order write left dispatch shipped, order processing and no notice after replay. The transition guard rejects repeat shipment but accepts `failed` after shipping. Supplier behavior remains unverified. |

**Recovery and approval.** Pause the affected operation independently. Preserve payment, validation, receipt and dispatch references. Reconcile outstanding work before resuming or rolling back. Keep storage private and use corrective migrations. Require separate approval for live expense, supplier submission, hosted changes and deployment.

## Operational checks

Each requirement applies to features in the proposed release. Block an unsafe feature or isolate it and prove the remaining path still works.
Record each exclusion, its owner and the evidence required to reopen it.

### G1 Identity, privacy and access

- [ ] Exercise signed-out users, two unrelated customers, team owner, admin, member, revoked member and both platform roles. Cover pages, routes, background work, object links and database policies. A denied request reveals no private content and changes no records.
- [ ] Verify server identity and resource authority on each sensitive request. `middleware.ts` matches dashboard paths. Check campaigns, tracking, analytics, List Builder usage, jobs, grants, shared lists, proofs, payments and exports separately. Test analytics user selection against database policies. Source review alone cannot confirm unauthorized disclosure.
- [ ] Resolve incompatible media assumptions. `supabase/migrations/20260616000500_assets_storage_bucket.sql` specifies public assets. `app/api/assets/route.ts` creates a missing bucket as private. Verify the deployed policy separately. Separate public avatars from private artwork. Test direct reads, signed expiry, revoked shares and bulk access. Keep proofs and recipient exports private.
- [ ] Enforce shared rate and spend limits across instances. `lib/rate-limit/index.ts` defines a database check. The scan found no application call to `checkRateLimit`. Test contention, denied access, unavailable counters and legitimate retries. Review dependencies, headers, redirects, transport, secrets and logging before release.
- [ ] Document required data, retention periods, deletion, export, account closure and dispute exceptions. Obtain appropriate policy review. Exercise a verified export and deletion request, including shared records and backups. Exclude private fields from logs and alerts. No personal information in test evidence.
- [ ] Check deployment evidence for the four debug paths retired in August. The current source inventory excludes them. Confirm secrets and errors remain private. Require a security review of exposed operations and record unresolved risks.

### G2 Customer data and sender integrity

- [ ] Test manual, saved, uploaded and shared records independently. Cover CSV, supported spreadsheets, headers, encoding, postal zeros, apartment fields, long names, bad formats, duplicates, empty files and interrupted imports. Validate required mappings before proceeding.
- [ ] Confirm accepted, excluded and rejected counts by row ID across pages. Recompute after edits, deduplication, bulk changes, restore and retry. Confirm background imports finish before signaling success. Quarantine partial imports. Show exceptions and retain the source for authorized recovery. Verify the same revision again at submission.
- [ ] **Check current exclusions for every mailing.** Compare approved recipients with current permissions and exclusions before authorization, before capture and immediately before release to the printer. Cover new snapshots, legacy lists, manual entries, imports and future partner orders. Include automatic, staff and retry paths.
  - Match each approved piece to its recipient and address version using stable references. Preserve the approved snapshot. Never rebuild it from a changing list or silently substitute, add or remove recipients.
  - Stop for Do Not Contact (`doNotContact`), returned mail (`returnedMail`), revoked permission or unverifiable eligibility. Stop when legacy records lack reliable references or a lookup fails. Show the reason. Never release an empty mailing.
  - If recipients change, stop the old revision. Recalculate quantity, postage and total. Record a new revision and regenerate the affected proof. Require explicit customer approval for any change to recipients, quantity or price, even at the same count.
  - Reconcile existing holds, charges and any required refunds before a new payment attempt. Never recharge or resend automatically. Keep uncertain supplier outcomes under P0.7 review.
  - Test opt-outs after validation, after approval and after capture. Include equal-count replacements, inaccessible records, retries and an unchanged control. Require zero printer submissions on blocked paths and one matched submission for the approved control.
- [ ] Check tags, group filters, saved searches and version history against persisted rows. Test undo, conflicting updates and permissions. Hide unsupported operations. Match the actual content of downloads, including safe spreadsheet handling.
- [ ] Verify sender selection, business name, reply address, contact fields and optional merge tags for each piece. Changing sender, address or exclusions must invalidate outdated proofs and quotes.

### G3 Design and production fidelity

- [ ] Use real templates or a supported blank design. Check edit, save, clone, autosave, backup, shared access and restore. Verify the approved design version independently of the mutable editor. Test a fresh start against the first approved product. Confirm reopening an existing flyer or selecting another template preserves its dimensions.
- [ ] Compare editor, two-sided preview, customer download and printer-ready output. Include fonts, overflow, rotations, background images, tables, transparency, QR readability and long replacement values. Test incorrect orientation, missing assets and unavailable fonts.
- [ ] Check physical size, safe areas, address and postage zones, bleed, stock, finish, sides, envelope and insert rules with the chosen printer. `components/designer/postage.ts` and the postage report require production verification. Block unsupported combinations before authorization.
- [ ] Test protected preview links, expired links and retries. Match every personalized piece to its recipient. Keep the first-recipient sample clearly labeled. Require P0.5 before enabling personalized batches.

### G4 Customer journey and accessibility

- [ ] Follow each offered entry from landing page or dashboard through sign-in, data, validation, sender, design, service, quote, terms, authorization, submission, proof, decision and status. Exercise back, refresh, direct draft, sign-out, interruption, cancellation and retry.
- [ ] Test desktop and phone at `http://localhost:3010`. Verify keyboard operation, focus, labels, screen reader messages, contrast, zoom, small screens and reduced motion. Check loading, empty, error, retry and success states. Record console and network findings.
- [ ] Confirm truthful progress and instructions. Show what is held, charged, canceled, refunded or awaiting review. Never promise delivery from a scan. Verify terms, privacy, support and cancellation links before accepting an order.

### G5 Operations, support and capacity

- [ ] Deliver confirmation, proof-ready, captured, shipment and recovery messages to an approved test inbox. Exercise bounce, retry, duplicate suppression and private link expiry. Verify sign-in and invitation mail independently. Keep order state available when email fails.
- [ ] Test job persistence across worker failure, retries, cancellation, competing workers and restart. Measure list size, file size, memory, execution time, provider deadlines and throughput. Publish conservative limits based on measured results. Reject oversized work before charge.
- [ ] Monitor abandoned holds, payment mismatches, refunds, provider costs, failed imports, late proofs, webhook backlog, paid orders without an accepted job, delivery errors and stale tracking. Require one responder and an escalation time per alert. Drill repair from stored references.
- [ ] Verify staff views, revenue, aging work, costs, notes and audit history against the same test orders. Provide an incident contact, a customer response template and a manual queue for disputes, reprints and reconciliation.

### G6 Engineering verification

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
| Immediate full-service 4×6, customer data, static art | [First local candidate](../../docs/development-history.md#postcard-4x6-local-qualification). Synthetic recipients and simulated payment only. | B1–B3, B5–B6 and B9. Pass applicable P0 and G checks. Resolve B4 before charging for validation. |
| Personalized orders, including one manual piece | The earlier sample and test capture predate the 4×6 restrictions. The current candidate blocks personalization for any quantity. | Prove every output matches the selected recipient. Verify one-piece eligibility under B3 separately. |
| 6×9, 6×11, 5×7 and letters | Incomplete format, rate or printer coverage. | Confirm each size, orientation, postal method, envelope or insert requirements and final printer sample. |
| Processed shipment, unaddressed print and digital | Partial or proposed. Automatic dispatch is limited to full service. | Specify list requirements and delivery method per Y6.2. A manual handoff needs the same controls. |
| Purchased lists, recurring campaigns and partner mail | Separate workstreams. | Complete P2, Y3 or P1 respectively. Keep any unqualified dependency disabled. |

## Decision register

B1 records the first local size. B3 records the single-address decision and the remaining checks. Other entries describe proposals or outstanding checks. This list grants no spending or release authority.

| ID and owner | Decision or evidence | Until resolved |
|---|---|---|
| B1 · Owner and operations | **Selected for local tests only.** Start with the 4×6 postcard. **Open.** Confirm a US small business with its own recipients, YLS as seller and one static 4×6 full-service postcard. Confirm Redstone or another printer, 14 pt matte, color, bleed, postage and quantity range. | Treat this as the first test candidate. Keep customer production closed. |
| B2 · Owner and finance | Approve effective rates, discounts, taxes, shipping, postage, minimum contribution and any volume caps. Decide whether the digital file stays flat at $25. | Require P0.0b and verified costs before publishing a price. |
| B3 · Owner and AccuZIP | **Decided.** YLS excludes fresh single-address validation. Keep eligible reuse and genuine batch validation. A verified one-piece mailing can qualify. **Open.** Reconcile December charges, account access, batch limits and recovery without a provider ID. | Enforce the exclusion even if `ACCUZIP_CASS_API_KEY` is present. Verify reuse and batch costs separately. Assume no free credits. B4 pricing remains a proposal. |
| B4 · Owner and finance | Decide whether to charge upfront for validation. The earlier proposal charges $3 for 2–199 and $8 for 200–1,000. Larger tiers need separate approval. Test a $0.05 credit per qualifying mailed piece capped at the paid validation fee. | Simulate only. Verify the eligible mailing event, cap, refund, expiration, cancellation and repeat-use rules before implementation. |
| B5 · Operations and printer | Reconfirm the August `createOrder` endpoint guidance and earlier HTTP 500 result. Confirm provisioning, accepted characters, merge output, stock, finish, signed files, duplicate IDs, receipt lookup, tracking updates and response ordering. Verify fallback by email separately. | Keep uncertain jobs in review. Never switch printers until the first outcome is known. |
| B6 · Owner and operations | Confirm proof deadline, cancellation, reauthorization, refund, dispute and reprint policy. Decide whether printer acceptance should precede capture (D9). | Follow P0.3. Do not release work without confirmed payment. Require review for every change to the sequence. |
| B7 · Owner and data seller | Confirm intended audience and permitted Melissa product, seller, price, minimums, access, processor and printer rights, license duration, replacements and deletion. Approve cancellation terms. | Use synthetic Property counts only. No purchase, export or licensed mailing without confirmed rights. |
| B8 · Owner and partner teams | Approve a single transfer specification, consent, permissions, retention, event recovery and version policy. Decide later on funding and limits for any Tessaras benefit. | Keep linked ordering, purchased data and partner-funded credits independently disabled until qualified. |
| B9 · Owner and release lead | Name pilot support, incident and data owners. Approve privacy and sales terms, supplier budget, alert deadlines, capacity, hosting, restore rehearsal and rollback limits. | No customer beta or deployment until affected gates pass and approval is recorded. |

**Economics before sale.** For each quantity and option, start with net customer revenue after discounts, credits, returns and tax collected for others.
Subtract print, postage, shipping, payment processing, validation, licensed data, support and expected failure or reprint costs once.
Compare the result per order and per piece with B2. Verify actual supplier invoices, minimums and failed-job costs before approval.
Stress test one piece, 199/200, discount thresholds, maximum batch, abandoned validation, full credit and partial refund.
Keep a validation purchase separate from the mailing hold and any Tessaras benefit. Match permission, selection digest, payer, quote, job, result and payment.
In the B4 simulation, 10 eligible mailed pieces would earn $0.50 on a $3 purchase. At 100, cap the credit at $3.
Replays must not duplicate a credit. Failures and cancellations require a documented adjustment and an auditable remaining balance.

## P1 Define the exchange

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

**Revision history.** 2026-12-14.7 updates the local inventory, P0.9 status and remaining checks. Application changes remain separate from this documentation update.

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
