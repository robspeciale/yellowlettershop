# YLS small orders and batching

**P0.0b / B2 / G1 · December 27, 2026 · Local revision 2026-12-27.5**

Open **Billing reconciliation → Batching** in the local staff dashboard. Customer preview shows pricing disclosures, service selection, checkout and one customer's status. Staff planning shows compatible quantities, timing, warnings and temporary settings. The exercise has no live order, financial transaction or supplier action. All settings reset when the view closes. Public pricing, checkout and the pilot remain unchanged.

## Smart Batch Planner

Open **Billing reconciliation → Batching → Smart Batch Planner** with a disposable local administrator. This [staff exercise](../components/admin/reconciliation/smart-planner.tsx) uses [fictional 4 x 6 orders](../lib/orders/smart-batch-demo.ts) and simulated Stripe records. It has no connection to a provider, customer checkout or production queue. Customer preview excludes staff decisions and estimates. Leaving Batching, losing staff access or reloading the page clears the local session.

1. [Screen each order](../lib/orders/smart-ready.ts) before grouping. Verify the YLS scope, current quote, mapping, revision, proof, payment amount, capture sequence, final counts, validation age and release window. Exclude cancellations, prior reservations, printing and mailed jobs. Hold conflicts. A completed capture survives its original authorization expiry. An expired uncaptured authorization cannot support a run.
2. Forecast pending activity separately. With no validation, show 85–95% of submitted pieces, rounded down. At 85%, 295 projects to 250 and 589 to 500. Use actual final counts after exclusions. Validation must be less than 24 hours old for the proposed mailing. Recheck at actual mailing. No automated validation, list transfer or new charge occurs.
3. [Compare the queue](../lib/orders/smart-batch.ts) with [the original planner](../lib/orders/batch-planner.ts) on identical ready orders. Try smaller compatible jobs together, additions to larger runs, standalone work and Economy waiting. Only Economy can wait. Never split orders or mix incompatible production specifications. Keep Forever stamps and isolated tracking separate. The 250 print target is independent of 200 Standard and 500 First Class postal counts.
4. [Cost the whole run](../lib/orders/smart-cost.ts) against separate fictional qualification evidence for its exact members and review time. Missing Standard evidence holds the estimate. First Class may use full postage. Sum print and upper-bound postage at full precision and round once. Show the included print adjustment separately. Deduct setup once per run, each additional template and the order-specific costs. Waiting work has no savings claim. A below-target Economy-only split shows its cost for comparison but needs separate review.
5. Protect deadlines and prefer feasible complete plans. For equal contributions, prefer fewer waiting orders, fewer accumulated days left waiting and fewer runs. Compare all compatible partitions through six ready orders. For larger queues, compare limited strategies and alert staff. Display the recommendation, original plan and up to ten alternatives. Recalculate when anything changes. Selection rechecks the snapshot, costs and prior decisions. Record the choice, inputs and reason in this local view. No selection approves a proof, initiates payment, alters customer charges or dispatches a job.

### Example comparison

These dollar amounts use fictional revenue of $1.25 per piece plus any agreed customer fee. Each order carries $3 validation and $2 processing. Each run costs $4 to set up and $7 per extra template. Other variable costs are zero in these examples. Actual supplier charges remain open.

| Ready orders | Original contribution | Proposed runs | Proposed contribution | Setup total, original → proposed |
| --- | ---: | --- | ---: | ---: |
| Standard 80 + 140 + 1,200 | $887.16 | 1,420 | $887.16 | $4 → $4 |
| Standard 110 + 60 + 1,500, one pending | $1,049.16 | 1,670 | $1,049.16 | $4 → $4 |
| Same orders plus 95 confirmed | $1,098.72 | 265 and 1,500 | $1,101.72 | $4 → $8 |
| First Class 1 + 2,113 | $1,289.68 | 2,114 | $1,289.68 | $4 → $4 |

All four recommendations serve all ready orders with zero waiting days left and zero missed cutoffs. The pending example projects 85–95 pieces from 100 submissions. It cannot delay the 1,500-piece order. Once 95 qualify, another $4 setup saves $7 in templates, a $3 improvement. Separating 220 from 1,200 costs $17.30 more. The smaller run meets the Standard count but misses print by 30. Its $20.30 print adjustment outweighs the template savings. Joining only 80 to 1,200 strands 140 with 21 days already spent waiting.

**Limits.** The simulator uses fixed rules and a fictional review clock. No live quote, shared reservation, permanent audit log or automated decision follows. Rehearse approved anonymized history only after separate authorization. Confirm combined artwork, mapping, per-run postal qualification, fees and deadlines with Redstone. Require server-side atomic reservations and current approvals before any real use. YLS and Stripe remain the only planned inputs. Exclude QuickBooks. Defer accountant reports, statements and tax exports until after launch.

## Competing staff reservations

The [local restart test](../scripts/verify-batch-reservation.ts) runs the YLS planner in isolated Next.js processes. It uses two fictional staff identities and [temporary shared storage](../tests/orders/smart-reservation.ts). The regular dashboard continues to store its practice selections only in the current view. No customer, supplier or payment service participates.

1. Both reviewers load the same empty register and the same available 80, 140 and 1,200-piece orders. Each must reach the [synchronization point](../tests/orders/smart-reservation-app.ts) before either can save.
2. Rebuild the plan from fixed fictional inputs and verify the selection against current eligibility and existing reservations. The first writer to create the next exclusive file claims the entire selection. A competing writer must refresh. It cannot skip to another position or reserve only part of the plan.
3. Store a fictional owner, example name, plan key and fingerprint of the reviewed inputs. Keep a separate integrity check for each entry. A missing partner file, altered record or invalid selection stops recovery for review. Never infer permission to release a job.
4. Close both processes and start a new one with the same register. Check that all three orders are excluded. Retry the initial selection for both reviewers and a different plan with shared orders. Require unchanged files and one owner. Confirm a separate First Class selection can still succeed after refresh.

To repeat the [verified exercise](development-history.md#competing-staff-reservations), run from the YLS root in a disposable PowerShell session.

```powershell
$env:NODE_ENV = 'test'
node -r ./tests/setup/register.js scripts/verify-batch-reservation.ts
```

**Limits.** Each run creates new temporary records. Views check current evidence. Refresh after a conflict or restore before trying a new assignment. The test assumes the same local disk survives a normal process restart. Power loss, production storage, actual staff authentication and dispatch require separate verification.

## Lost batch confirmation

In the [interruption test](../scripts/verify-batch-confirmation.ts), the fictional reviewer keeps an operation ID and the exact plan request before submission. The [test register](../tests/orders/smart-reservation.ts) assigns a separate reservation ID when saving. It links both IDs to the owner, queue, reviewed inputs and selected grouping.

1. Save the entire reservation and its integrity check. Stop the disposable app process before it sends response headers. Verify the original record on disk before retrying.
2. Retry the saved request as the original authorized reviewer. Reopen and verify the register. Return the stored reservation ID and original order IDs only on an exact match. Repeating this lookup leaves the files unchanged.
3. Stop for review if evidence is missing, incomplete, altered or inconsistent. Reject unauthorized access. Keep attempts to create a fresh reservation for the same orders blocked. A confirmation gives no authority to submit, approve, charge or release.

Repeat the [verified test](development-history.md#lost-batch-confirmation) in a disposable PowerShell session from the YLS root.

```powershell
$env:NODE_ENV = 'test'
node -r ./tests/setup/register.js scripts/verify-batch-confirmation.ts
```

Recovery requires the original request and verified acceptance. The regular dashboard remains session-only.

## Batch reservation backup restore

The [test register](../tests/orders/smart-reservation.ts) keeps an independent acceptance directory outside each temporary app folder. The two stores have separate integrity checks. The independent record establishes the accepted assignments. An app restore cannot make those orders available again.

1. Before saving, verify the current fictional reviewer, plan, payment, proof and eligibility. Claim the next checkpoint position exclusively. Save the app receipt and complete the independent acceptance record. Commit the checkpoint before returning confirmation. A claim alone cannot confirm a reservation.
2. On recovery, validate both histories. Every local receipt must match an independent acceptance in order. An older app copy may lack receipts. Rebuild the reserved orders from the complete independent history. Missing, partial, conflicting or unrelated evidence stops the process for manual review.
3. Exclude reserved orders before showing available plans. A stale session must refresh before adding a different batch. A new operation cannot reserve the same orders. Only an exact retry by the original reviewer can retrieve its reference. Neither a duplicate attempt nor a lookup rewrites the restored copy.
4. In the [restore rehearsal](../scripts/verify-batch-restore.ts), back up the entire temporary app folder before saving. Keep the fictional request in that backup. Check the first confirmation against the independent file. Set aside the saved app folder and restore the backup at the original path. Verify every restored file and the absence of any local receipt. Retry across fresh app processes. Compare both stores byte for byte.

Repeat the [verified restore](development-history.md#batch-reservation-backup-restore) in a disposable PowerShell session from the YLS root.

```powershell
$env:NODE_ENV = 'test'
node -r ./tests/setup/register.js scripts/verify-batch-restore.ts
```

**Limits.** Only the app folder was restored in this test. The next exercise covers losing both copies after the writer stops.

## Batch reservation rollback hold

The [test service](../tests/orders/smart-reservation.ts) keeps a checkpoint directory outside the app and acceptance backups. Each completed entry links the test case and reservation sequence number to a fingerprint of all accepted receipts through that point. The checkpoint stores no order list, contact details or payment data.

1. Check staff access before reading the checkpoint. Verify the accepted history before offering a plan, returning a confirmation or reserving orders. Repeat the check for sessions that were open before the save.
2. If the checkpoint shows a later reservation or a different accepted history, preserve the evidence and require staff review. Move the committed marker to the review state. Even if the current copies return later, neither staff member can reserve another batch in that register or obtain a confirmation. Missing or incomplete checkpoint evidence cannot authorize a write.
3. In the [local rehearsal](../scripts/verify-batch-rollback.ts), save the 1,420-piece plan and close the app. Restore the app and acceptance directories to their exact pre-save contents. Keep the separate checkpoint. Check for HTTP 409 and `BATCH_RESERVATION_REVIEW_REQUIRED`. The first response identifies the rollback. Later attempts report the existing hold.
4. Retain both restored histories and the original evidence for staff. Never clear the hold by retrying, creating replacement records or restoring newer files. Use the separate [staff resolution simulation](#batch-reservation-hold-resolution) to confirm the original assignment.

Repeat the [verified exercise](development-history.md#batch-reservation-rollback-hold) from the YLS root in a disposable PowerShell session.

```powershell
$env:NODE_ENV = 'test'
node -r ./tests/setup/register.js scripts/verify-batch-rollback.ts
```

**Limits.** All three directories share a local disk. This test assumes the checkpoint survives and no writer is active during restore. It does not cover simultaneous loss of all three histories, device failure or production storage. The staff dashboard remains session-only.

## Batch reservation hold resolution

The [fictional staff reviewer](../tests/orders/smart-reservation-resolution.ts) can confirm an existing reservation after a rollback. The reviewer cannot create a replacement, release an order, change a charge or authorize printing. This exercise uses an independent simulated reviewer. A caller supplying an administrator role or approval flag has no review authority.

1. Recover the original app and acceptance files from the retained copies. Both histories must agree with the held checkpoint. Verify the reservation and operation IDs, original owner, queue, reviewed plan and all member orders. Missing or conflicting evidence keeps the hold in place.
2. Obtain a new signed observation for that incident. The local test uses the same five-minute validity window as credit review. Both the evidence and approval must be current when used. New evidence needs its own approval.
3. Recheck access and evidence when confirming. Only one process can move the hold into review. Store the verified evidence and spent decision separately, then mark the original reservation confirmed. An interruption during confirmation leaves the register closed for review.
4. On restart, verify the decision as of the confirmation time. Return the original reference to the original reviewer on an exact retry. Keep all member orders excluded from new batches. A later rollback at the same position opens a new incident and invalidates earlier approvals.

Repeat the [verified exercise](development-history.md#batch-reservation-hold-resolution) from the YLS root in a disposable PowerShell session.

```powershell
$env:NODE_ENV = 'test'
node -r ./tests/setup/register.js scripts/verify-batch-resolution.ts
```

**Limits.** Authority, evidence, orders and payment state are fictional. The five-minute rule is a test assumption. All storage is local. No production roles, customer access or dashboard permissions changed.

## Interrupted batch confirmation

The [local exercise](../scripts/verify-batch-interruption.ts) starts with the same three fictional orders and both original histories restored. The first reviewer consumes the approval. A [disposable worker](../tests/orders/smart-reservation-recovery.ts) saves the signed evidence, approval, time and process ID, then exits before recording confirmation. The supervisor checks the exit code, process ID, exact request and pending hold. It records the interruption only if the first confirmation is absent.

1. Keep the reservation on hold across restarts. A timeout, a missing reply or an unfinished record cannot establish that the worker stopped.
2. A separate fictional reviewer must obtain a new observation from both histories and the checkpoint. It identifies the same incident, interruption, original reservation, owner, operation, plan and member orders. The second reviewer signs a new approval for that observation. The five-minute simulation window applies independently to the evidence and approval.
3. Recheck all records and consume the second approval once. Confirm only the original reservation. Keep both reviewers' records. Reject earlier approvals, even after another rollback at the same position. A second interruption stays on hold for investigation.
4. On restart, check the signed records at the time of use. Missing or damaged confirmation evidence blocks access. Preserve all copies and investigate. Never assign the same orders again to work around a hold.

Repeat from the YLS root in a disposable PowerShell session.

```powershell
$env:NODE_ENV = 'test'
node -r ./tests/setup/register.js scripts/verify-batch-interruption.ts
```

The [focused tests](../tests/orders/smart-reservation-recovery.test.ts) exercise fictional staff authority and process interruption on one machine. A real shared store, independent authentication, recovery after machine loss and production release still require separate work. See [verification history](development-history.md#interrupted-batch-confirmation).

## Isolated batch workers and checkpoint recovery

Rob approved a one-computer simulation because a second physical computer was unavailable. **Physical recovery remains open.** The ordinary YLS application, order queue, printer connection and pilot remain unchanged.

From the YLS root, use PowerShell 7 and the existing local Docker Desktop Linux engine. Use the cached `node:22-bookworm-slim` and PostgreSQL images. No images are pulled. The supervisor checks the local engine connection before reading the installed platform definitions. Do not redirect Docker or point this exercise at a working database.

```powershell
./scripts/verify-shared-batches.ps1 -IsolatedPair
```

The [test coordinator](../scripts/verify-batch-pair.ts) starts the same disposable PostgreSQL rehearsal described below. [Two staff clients](../scripts/shared-batch-station.ts) run in separate containers. Each prepares and saves its own request in temporary memory. The coordinator maps each client to a different fictional staff identity and a separate database session. The application service runs on the host. The clients cannot mount the recovery volumes. All test containers run with networking disabled. No production credentials, real mail files, external messages, payments or provider calls participate.

The [checkpoint service](../scripts/shared-batch-vault.ts) runs the existing acceptance and review logic in a third container. The acceptance record and checkpoint use two separate local Docker volumes. Only this service mounts them. It can be replaced without initializing either record again. A host administrator still controls both volumes. See [container setup and cleanup](../scripts/shared-batch-containers.ts).

1. Prepare one three-order selection and one overlapping two-order selection. Both service calls must read the original history before either claims it. Require exactly one complete selection. This tests contention at the checkpoint. The separate 100-contest database exercise below tests SQL locking directly.
2. Lose the winning reply before the worker saves its confirmation. Recover the same request for the original actor. Reject a conflicting confirmation, another actor and a duplicate attempt.
3. Replace both clients and their SQL sessions. Verify that neither client retains a request or receipt. Stop the checkpoint service. Even an unrelated valid selection must be blocked. Replace the service and verify that the checkpoint is unchanged. Use the saved server request for a read-only lookup.
4. Restore the four assignment and event tables to their pre-reservation snapshots and set the original acceptance event aside on the copy volume. Keep the checkpoint intact. Block both workers, then restart the checkpoint service again. Restoring the database alone cannot clear the hold. Restore the exact acceptance event and require a fresh simulated review. Reject a repeated review or a second reservation. Confirm one original owner and zero dispatches.
5. Verify removal of the disposable database, both clients, checkpoint service and two volumes. The supervisor removes only test resources created for this exercise. If cleanup fails, identify the exact run and inspect its labels before any removal. Never reset a working register or delete project data.

This drill covers worker replacement, loss of a confirmation, service outage and a simulated partial restore. It cannot establish survival of hardware loss, a simultaneous rollback of all copies, independent operators, or a network partition between physical computers. Keep those checks separate from [local verification](development-history.md#isolated-batch-workers-and-checkpoint-recovery).

## Shared batch reservations

This [isolated staff exercise](../scripts/shared-batch-preview.ts) uses a disposable database. The regular dashboard still uses its practice queue. No batch writer, customer enrollment or printer release is enabled there.

### Run the exercise locally

From the YLS root in PowerShell 7, use the cached PostgreSQL image and the verified local YLS platform on database port 42441. The [installer](../tests/orders/phase0-install.ps1) reads only selected platform definitions. It imports no rows. Leave the two pending list migrations rolled back. Do not point this test at a project database.

```powershell
./scripts/verify-shared-batches.ps1
./scripts/verify-shared-batches.ps1 -Preview
```

Run one command at a time. The first runs the checks. The second requires port 3010 to be free. Open http://127.0.0.1:3010/ in the local browser. Request staff access and enter the displayed pairing command in that terminal. Open the planner. Use `revoke` to simulate loss of staff access. Use `stop` to end the preview. The [supervisor](../scripts/verify-shared-batches.ps1) creates a new container with networking disabled, no host data mounts and no published database port. It checks the instance marker, stops only its own container and verifies removal. The acceptance and checkpoint folders are temporary, separate from PostgreSQL and removed on normal shutdown. Never create a fresh checkpoint to reopen a damaged register.

### What the six phases cover

1. **Storage and authority.** The [migration](../supabase/migrations/20261227203914_shared_batch_reservations.sql) creates seven private tables under `yls_batch`. Row security is on. Public API roles receive no schema, table or function access. The server checks both the active staff roster and the current platform role. Use [SQL assertions](../supabase/tests/shared_batch_reservations.sql) and actual role denials. No exposed schema types changed.
2. **Reservation.** One assignment row covers the entire life of a managed order. PostgreSQL locks reviewed orders in stable order and accepts every selected run together. Overlap rejects the whole selection. A unique operation ID binds the reviewer and the original command. A lost response permits an exact receipt lookup. It cannot trigger a new selection. Time passing never frees a reservation. A transfer changes the owner and version. Dissolution requires current evidence and no commitment. It invalidates the old selection and keeps each order on the batch route.
3. **Current inputs.** The [server fixture](../lib/orders/shared-batch-plans.ts) rebuilds the existing planner's Standard, validated two-run and First Class examples. Nine fictional orders have separate owners. The browser supplies a reviewed reference and reason. The database checks membership, counts, mailing revisions, validation age, exclusions, qualification, approved proof, successful simulated capture, refund state, commitments and release deadlines. A full plan and an overlapping alternative share a queue. The alternative estimates contribution for the selected orders only. Changes to waiting orders invalidate the initial comparison. Recheck selected members before a handoff. The two fulfillment routes exclude each other, including while waiting or after dissolution. Use read committed isolation. No live order can enter this exercise.
4. **Recovery.** The [service](../lib/orders/shared-batch-service.ts) compares immutable receipts with current owners, versions, assignments and runs. A [separate acceptance copy and checkpoint](../lib/orders/shared-batch-witness.ts) protect acknowledgment. The test saves the original operation before returning a receipt. A confirmed rollback can clear an outstanding claim only after rechecking history. A lost database connection or interrupted checkpoint write stays blocked. A mismatched restore requires staff review even after restoring the correct records. Confirm the original selection only. Never add a replacement. If a reviewer stops after consuming approval, the supervisor verifies process exit. A different reviewer must supply new evidence and approval. A second interruption stays open for investigation.
5. **Staff rehearsal.** The [five views](../components/admin/reconciliation/shared-reservations.tsx) show available plans, personal and shared reservations, cases needing review and read-only history. A short-lived paired session identifies a fictional reviewer. Staff can reserve, transfer or dissolve with a reason. Private responses disable caching. A visible page checks access approximately every two seconds. Page hiding and sign-out clear private details. A return requires a fresh authorized response. The timeline omits reasons, customer references, payment details and approval credentials.
6. **Verification and recovery limits.** The [integration checks](../scripts/verify-shared-batches.ts) restart a worker without returning its receipt, restore synthetic tables and interrupt a reviewer. The [contention test](../scripts/shared-batch-races.ts) holds the orders until both independent database sessions are waiting. It exercises PostgreSQL directly after the service checks, without the file lock. Discard the test instance afterward. See [results and limitations](development-history.md#shared-batch-reservations).

### Before operational use

Treat every local outcome as a simulation. A database reservation never authorizes printing. The pairing, two-reviewer roster, fixture times, single-computer files and database-owner test transport are local substitutes. A common loss of the database, acceptance copy and checkpoint is outside this test. Unknown results require investigation. Do not reset the register or use the individual dispatch route to bypass a hold.

Before customer use, verify independently hosted recovery storage, restricted server credentials, trusted identity, restore procedures, concurrent computers and audit retention. Rebuild evidence from the actual queue and confirm supplier mapping, mail qualification, costs, cutoff times, current proof and portal approvals. Require proof approval, confirmed capture and all P0.4–P0.9 checks again before any separately authorized release. No automatic release, billing, validation, messages, trial or deployment.

## Batch history through regular login

The [regular-login runner](../tests/reconciliation/regular-login.mjs) provisions disposable local identities. Only the ordinary YLS **Sign In** form and account menu **Log out** change the browser session. The dashboard and the separate cacheable page both use the real batch component, protected GET and logout signal.

1. Verify local YLS on 42440 and a free port 3010. Run `node tests/reconciliation/regular-login.mjs --local --batch`. Follow the printed link in a signed-out browser. Leave any existing login untouched. Prepare three distinct masked temporary values in memory. Confirm setup with `seed <browser number>`. Use the same browser profile throughout each switch.
2. Keep **Check session**, **Open YLS** and the history check in separate tabs. Use regular email sign-in for the temporary admin or super admin. Reload **Check session** independently after each change. Expect the correct identity and the queue, original credit, permission, Redstone credit, permission, batch and permission reads in that order. Staff should get 200, 200, 204, 200, 204, 200, 204. Require seven 401 responses after logout and seven 403 responses after ordinary user sign-in. All responses must be private and noncacheable.
3. Open **Open dashboard → Batch recovery** and check all seven fictional events. Leave with **Back to Dashboard** or browser Back. Also test **Open batch history**. Record the document and display markers. Test leaving before logout, leaving after logout and keeping the page open through the switch. Require any open timeline to clear on logout.
4. Sign in as the non-staff fixture in the same browser. Test Back and Forward in both orders, then Reload. Require no batch details. Use the [original-document checks](#batch-history-after-an-account-switch) to distinguish cached returns from fresh denials. A page that received the logout signal can remain denied until reload. A cached page discarded on logout counts only as a fresh visit.
5. Log out the ordinary user and verify the signed-out result. Use `stop` and verify all three identities and profiles were removed and port 3010 is free. See [results and limitations](development-history.md#batch-history-through-regular-login).

## Batch history after an account switch

The [local account-switch exercise](../tests/reconciliation/verify-staff-revocation.mjs) can now test the batch timeline separately from both credit timelines. The guarded dashboard tests navigation through the administrator check. A second [test page](../tests/reconciliation/history-page.mjs) lets the browser retain the document without the Next.js development connection. It contains no embedded records and mounts the same component with the same protected history and permission reads.

1. Verify the local YLS gateway on 42440 and a free port 3010. Run `node tests/reconciliation/verify-staff-revocation.mjs --local --switch --batch` from YLS. Follow the loopback link and pair a disposable `admin` or `super_admin` using the displayed number.
2. From **History exercise**, open **Open reconciliation → Batch recovery** or **Open batch history**. Require a successful history read, permission check and seven events. Record the original document and positive display time with supplier `batch`.
3. Leave the populated page via its link for a Back-first test. Use browser Back instead for a Forward-first test. In the runner enter `signout`, then `user <browser number>`. Require 401 while signed out, a distinct signed-in user with an empty prior session and 403 on all seven protected reads. Also test switching while history remains visible.
4. Return with Back or Forward. For a second return via Forward, go Back to the preceding navigation page first. For a second return via Back, use **Leave history** first. Check Reload independently. No reservation detail may appear. Require denial from the dashboard guard or the protected read.
5. Count a cached staff return only when the original display and document markers match, Chrome reports `BackForwardCacheRestore` and both persisted and first-frame counters advance. Require positive clearance and zero stale details and reinsertions. Exclude discarded pages and restores of a denial page.
6. Run `verify` after each switch. Use `clear` between account pairs and `stop` at the end. Verify every disposable account and profile was removed. See [results and limits](development-history.md#batch-history-after-an-account-switch).

## Batch reservation recovery timeline

Authorized local staff can open **Billing reconciliation → Batch recovery**. The [read-only panel](../components/admin/reconciliation/batch-timeline.tsx) shows one fictional reservation for three orders totaling 1,420 pieces. Follow the hold, original check, first approval, verified interruption, fresh check, second approval and final confirmation in order. Only the last confirmation completes the review. A second interruption stays on hold. Viewing the history cannot reserve, approve, release or charge anything.

The [local example](../lib/reconciliation/batch-timeline-source.ts) uses illustrative UTC times and display references. The [comparison test](../tests/reconciliation/batch-timeline.test.ts) checks the events against a new interrupted rehearsal. It verifies both consumed approvals and the single original assignment. The browser receives no customer records, staff identities, private evidence, approval keys or raw reservation identifiers.

The [GET endpoint](../app/api/admin/reconciliation/batch-recovery/route.ts) requires local development on port 3010 and the local YLS API on 42440. It checks the current platform role and excludes the deferred backup. It returns private, noncacheable responses. An empty 204 permission response must follow the initial history read before display. While visible, the next check starts 200 ms after each successful check. A denial or failure removes the details. A stalled request clears the view 1.5 seconds after the last successful check while browser timers run.

The dashboard clears synchronously on the YLS sign-out signal and conceals the records before page suspension. Other tabs can receive the same signal. A session or role change on the server takes effect on the next check. This is a local polling test with no production latency guarantee.

### Repeat the batch access checks

1. Verify that the local YLS gateway uses 42440 and port 3010 is free. From the YLS root run `node tests/reconciliation/verify-staff-revocation.mjs --local`. Follow its loopback link and pair the browser using the displayed number and either `admin` or `super_admin`.
2. Open reconciliation and choose **Batch recovery**. Require seven visible events, a positive display time, zero overflow and a history 200 followed by a permission 204. Keep the view in the foreground.
3. Enter `revoke` for role loss or `signout` for server sign-out. To test another tab, use **History exercise → Sign out** there. Check the observer's removal time, zero focus or visibility changes before removal and zero reinsertions. Require 403 after role loss and 401 after logout on both reads. Reload and verify no details.
4. Enter `clear` between cases, pair a fresh account and repeat both cases for both roles. Use `stop` to finish. Verify account and profile cleanup. See [measured results](development-history.md#batch-reservation-recovery-timeline).

## Customer terms for the simulation

| Customer order | Fee | Processing |
| --- | ---: | --- |
| Eligible, under 250, Economy | $0 | Continue matching until a match or a customer choice to leave Economy. First check-in on business day seven by default. No guaranteed mailing date. |
| Eligible, under 250, Priority | $50 once | Plan for mailing within three business days of proof approval and confirmed payment. Proceed alone if necessary. |
| Ineligible, under 250 | $50 once | Individual processing. Confirm timing separately. |
| Any order of 250 or more | $0 | No wait for batching. Individual restrictions still apply. |

- Rob replaced the seven-day stop with a configurable initial check-in. Keep seeking compatible work. On days 4–5 show one waiting notice. On day 6 alert Rob. On day 7 offer three choices in both the status and notification. During silence, continue matching indefinitely. Never hold, charge, cancel or refund solely because the customer did not reply.
- [Simulated choices](../lib/orders/economy-choices.ts) require the current customer and order revision. Keep waiting free, agree to one Priority fee with a feasible new mail-by date, or cancel for a full fictional refund. Keep those choices available and preview weekly reminders until a match or exit. A reply to continue keeps the same reminder schedule. Recheck the cutoff at separate payment confirmation. Hold if timing changes. Require proof approval before the four-hour cutoff and capture before authorization expiry. Waiting never extends an authorization. A completed capture survives expiry.
- A verified administrator can waive the fee and schedule individual processing if estimated contribution is positive. Record reviewer, time, waived fee and profit. Manual production approvals still apply. For this preview only, assume $1.25 revenue per piece and $35 plus $0.90 per piece for individual costs. These examples do not set prices.
- Forever stamps and tracking that requires an isolated run always require individual processing. Other tracking can qualify if every customer sees only their order. Multiple exclusions incur one fee. Never downgrade First Class or convert a Standard request to First Class.
- Recalculate the fee, explanation, service and timing before payment when the quantity, options or policy change. Hold a stale quote. Never add an undisclosed fee later. A match does not remove the selected guarantee fee.
- The [policy](../lib/orders/batch-policy.ts) allows verified platform administrators to simulate changes to the threshold, fee, postal targets, classes, ordinary stamps and compatible tracking rules. The staff view checks local access before showing the simulation. Settings are in memory. Persistent settings would require a server-side authorization check and an audit trail.

## Planning rules

YLS combines compatible customer orders before submission. [Plan the run](../lib/orders/batch-planner.ts) by product, envelope, print mode, finished size, stock, finishing, class, postage method and overlapping release windows. Small jobs may pair with each other or with larger work. A scheduled job must never wait for another order. An Economy-only group waits until a compatible match meets the print target. Redstone co-mingling is a separate potential Standard postage discount for cards and letters. It cannot waive the print minimum.

The simulation combines production specifications, fictional references and quantities only. Customer artwork, mailing lists, approvals, invoices, status and tracking stay separate. Never combine tenant ZIP+4 distributions or transfer another order's qualification. Require verified combined artwork and list mapping. A missing mapping holds Economy and keeps time-sensitive work separate. Missing current proof approval, unconfirmed payment, conflicting references and an impossible deadline stop scheduling. Require customer proof approval, then capture and confirmation before printer release. Written proof approval and portal approval remain separate manual checks. The example printing and mailed states assume both. Every plan has live release disabled.

| Boundary | Independent check |
| --- | --- |
| 199 / 200 | Standard target only. A 200–249 piece run can still owe the print minimum. |
| 249 / 250 | Count the YLS fee per customer order. Check the supplier floor per qualifying production order. |
| 499 / 500 | First Class target only. A 250–499 piece order can avoid the print floor and miss the presort target. |

The supplier postcard print floor is $50 below 250, excluding postage. The letter print threshold remains provisional. The [private presort decision](postage-estimate-review.md#automatic-presort-review) requires independent evidence. Never grant a postal discount from a combined quantity. Keep retail, fees, printing and postage separate. Staff metrics use separate fictional completed costs. Count each group once for batched orders, savings, standalone costs, margin and losses. Do not treat them as results for an open plan.

## Combined invoice rehearsal

One fictional Redstone invoice covers three compatible First Class Yellow Letter orders in ivory A6 envelopes. Each order belongs to a different fictional customer and team. The supplier packet uses production segment references. YLS keeps the customer mapping, approved quotes and order histories separately. Only the local test harness reads this combined example. The dashboard still uses its own separate samples.

The **$514.11** gross invoice includes a $1.27 postage overcharge on B. The final invoice already deducts the supplier credit for that same line. The amount due in the exercise is **$512.84**. Net postage of $410.82 matches both the fictional mailing statement and the postal acceptance receipt.

| Order | Pieces | Print | Handling | Gross postage | Credit | Other | Net cost | Revenue | Contribution |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A · Economy | 101 | $18.53 | $0.81 | $82.82 | $0 | $0 | $102.16 | $125.00 | $22.84 |
| B · Priority | 125 | $22.94 | $1.00 | $103.77 | −$1.27 | $0 | $126.44 | $200.00 | $73.56 |
| C · Regular | 275 | $50.46 | $2.20 | $225.50 | $0 | $6.08 | $284.24 | $270.00 | −$14.24 |
| **Total** | **501** | **$91.93** | **$4.01** | **$412.09** | **−$1.27** | **$6.08** | **$512.84** | **$595.00** | **$82.16** |

The group contributes **13.81% of revenue** before costs outside this supplier invoice. C loses $14.24 even though the group is profitable. Flag C separately. The $50 processing fee is already included once in B's approved $200. A supplier correction never changes a customer's agreed amount.

### Allocation assumptions

- These are invented costs and revenues for a controlled exercise. Use $0.1835 per piece for printing and $0.82 for uniform full-rate postage. No presort discount follows from combining 501 pieces. The letter printing minimum remains unverified.
- Round the print extension once from $91.9335 to $91.93. For each shared line, give every order its whole-cent share by piece count. Distribute remaining cents by largest fractional remainder. Break ties by the fixed segment reference. B receives the extra print cent. A receives the extra handling cent. Reversing the input order preserves all shares.
- Use explicit supplier evidence for direct charges and credits. C alone incurs the $6.08 additional cost. Apply the original excess and its exact reversal to B only. Reject conflicting evidence even when the gross and net totals still match.
- Match the three current documents and the separate fictional segment breakdown to the approved production order. Check the independent customer mapping, revision, counts, specifications, service, proof, capture and manual approvals. Hold the entire calculation if a check fails. Exact resends and superseded invoice versions do not increase totals.
- Only a verified simulated platform administrator in the training workspace can read allocations. The simulated customer view checks team, customer and order. It returns only that order's reference, piece count, status, tracking and approved amount. No supplier invoice, other orders, credits, costs or margin appear.

### Repeat the exercise

Run `npm run test:single -- "One combined fictional Redstone invoice"` for the [allocation and privacy tests](../tests/reconciliation/combined-invoice.test.ts). Run `node tests/reconciliation/combined-invoice-check.mjs` with Node 22.13 or later for the [in-memory PDF check](../tests/reconciliation/combined-invoice-check.mjs). The [fixture](../tests/reconciliation/combined-invoice.fixture.ts) separates the three approved bookings from supplier evidence. The [calculation](../tests/reconciliation/combined-invoice.ts) rebuilds results on each run. It never posts a charge or credit.

This does not establish actual supplier billing, customer pricing, net profit, persistent replay protection or signed-in browser isolation. Confirm how Redstone identifies segments, allocates differing postage rates and issues later credits before using real records. See the [verification record](development-history.md#combined-redstone-invoice-simulation).

## Late credit and restart

For the February 8 fictional invoice, a March 3 memo reverses C’s $6.08 additional cost. Keep the original $512.84 and B’s existing $1.27 credit intact. Store the late adjustment separately. The [credit rehearsal](../tests/reconciliation/redstone-credit.ts) holds incomplete or conflicting evidence. Preserve both sets of records for review.

| Measure | Original | After credit and replay |
| --- | ---: | ---: |
| Supplier cost | $512.84 | $506.76 |
| Accepted postage | $410.82 | $410.82 |
| Customer charges A / B / C | $125 / $200 / $270 | $125 / $200 / $270 |
| C cost | $284.24 | $278.16 |
| C contribution | −$14.24 | −$8.16 |
| Combined contribution | $82.16 | $88.24 |
| Contribution as a share of revenue | 13.81% | 14.83% |

Run the [local restart test](../scripts/verify-redstone-credit.ts) using `node -r ./tests/setup/register.js scripts/verify-redstone-credit.ts` with `NODE_ENV=test`. The first isolated Next.js process records the adjustment. The second reads it before receiving any replays, then receives the original structured invoice and two copies of the credit. The third verifies the saved result independently. Compare file contents and customer views across restarts.

## Restore before the Redstone credit

With `NODE_ENV=test`, run `node -r ./tests/setup/register.js scripts/verify-redstone-restore.ts`. The [restore driver](../scripts/verify-redstone-restore.ts) uses fresh local Next.js processes and [disposable backup files](../tests/reconciliation/redstone-backup.ts).

1. Close the invoice, including B’s $1.27 credit. Copy only the original packet, customer amounts and their verification record. The backup has no late adjustment.
2. Record C’s $6.08 late credit once. A separate directory holds the single-use permission and acceptance receipt for that case, invoice and charge. Consume the permission before saving the receipt. Verify the receipt before writing the app copy.
3. Take the four generated app files offline. Restore the two original files from the backup. Verify the restored bytes match the backup exactly. The independent directory stays untouched.
4. Start a fresh process with no new invoice or memo. Recover the adjusted $506.76 cost from the independent receipt. Restart again with an ordinary credit delivery. Then replay the invoice and two credit copies in a fourth process. Verify no app credit files reappear and no customer amounts or evidence change.

The [restore tests](../tests/reconciliation/redstone-credit-restore.test.ts) also start with the invoice or memo before any read. They require staff review for incomplete evidence, contradictory records or a foreign receipt. Never recreate lost permission on retry. Stop if a receipt conflicts with an existing app copy. This first exercise restores only the app. The next exercise also restores acceptance.

## Redstone rollback checkpoint

With `NODE_ENV=test`, run `node -r ./tests/setup/register.js scripts/verify-redstone-rollback.ts`. The [five-process rehearsal](../scripts/verify-redstone-rollback.ts) restores two genuine pre-credit backups. A third directory holds the [checkpoint](../tests/reconciliation/redstone-credit.ts) outside both backups.

| Evidence after restart | Permitted result |
| --- | --- |
| Original settlement, unused acceptance and unused checkpoint | Verify the fictional memo before recording the first credit. |
| Original app backup, intact acceptance and matching posted checkpoint | Recover $506.76 from the receipt. Treat repeat deliveries as replays. |
| Both pre-credit backups, posted checkpoint | Require staff review immediately. Withhold the stale balance and block all credit attempts. |
| Review hold, including after newer files return | Keep the hold. No ordinary delivery, reset or restart can approve another posting. |
| Missing, incomplete, mismatched or interrupted checkpoint | Stop for review. Never infer permission from missing evidence. |

The initial settlement creates one checkpoint permission for this case, invoice and charge. The simulation consumes it first, records a fingerprint of the expected receipt, verifies the saved receipt and marks the checkpoint posted. Only then can it write the app copy. On a rollback the checkpoint retains the fingerprint and changes from posted to review required. The original app files, customer charges, restored permission and both backups must remain unchanged.

The [rollback tests](../tests/reconciliation/redstone-credit-rollback.test.ts) start independently with a read, invoice or credit. They verify the specific staff hold, including repeated retries, returning evidence and loss of the hold marker. A generic failure does not count as a detected rollback. Unauthorized users cannot trigger or inspect the decision. Preserve evidence for staff. This exercise provides no override or automatic resolution.

All three directories share one test computer. The checkpoint must survive independently. Restoring all three records to the same earlier state, physical disaster recovery, concurrent machines and actual production controls remain unverified.

## Staff resolution of a Redstone hold

With `NODE_ENV=test`, run `node -r ./tests/setup/register.js scripts/verify-redstone-resolution.ts`. The [local exercise](../scripts/verify-redstone-resolution.ts) starts five isolated YLS processes. The [staff simulation](../tests/reconciliation/redstone-credit-resolution.ts) is separate from the app backup, acceptance record and checkpoint. It has no supplier or payment connection.

1. Record the fictional $6.08 memo for C once. Restore both earlier backups. Detect the rollback and record the incident. Preserve the unused permission and both versions of the records.
2. Return the retained app posting and original acceptance receipt. Check both against the checkpoint, invoice and customer charges. The case remains held. If evidence is unavailable, staff cannot reconstruct a posting from a memo.
3. An independent simulated reviewer checks a fresh fictional supplier statement for this incident. Verify the supplier, workspace, invoice, job, revisions, segment, amount, currency, mailing statement and receipt. Require one applied credit. Check the prior $1.27 credit, $410.82 accepted postage and $506.76 net cost. The customer amounts must remain $125, $200 and $270.
4. Issue one approval for this exact case and evidence. Recheck staff authority, evidence and records before consuming it. Record consumption separately before confirmation. Recheck the records and completed decision before clearing the hold. No step calls the credit posting routine.
5. On restart verify the recorded approval, consumption and confirmation. The original invoice and memo are replays. A second rollback or missing decision history requires another review, even when the missing files return.

The [12 staff tests](../tests/reconciliation/redstone-credit-resolution.test.ts) use a five-minute validity window for both evidence and approval, following the existing local reconciliation exercise. Evidence must originate after the hold opens and remain current at confirmation. The exercise measures elapsed review time independently of the fictional invoice dates. The expiry test uses a controlled clock and separate cases on each side of the boundary. Historical confirmation remains valid after the window closes. These timing and reviewer assumptions are local only.

No automatic retry can spend a decision twice. A missing original record, an expired pending decision, a damaged checkpoint or an interruption after consumption requires review. See the [verification record](development-history.md#redstone-staff-resolution) and the separate recovery exercise below.

## Interrupted Redstone staff decision

With `NODE_ENV=test`, run `node -r ./tests/setup/register.js scripts/verify-redstone-interruption.ts`. The [rehearsal](../scripts/verify-redstone-interruption.ts) uses six isolated local YLS app processes and one disposable [staff worker](../tests/reconciliation/redstone-credit-worker.ts). It has no connection to Redstone, AccuZIP, payments or customer messaging.

1. Trigger the original rollback hold. Return the retained posting and acceptance files. Check those files, the approved charges and the original invoice before each decision.
2. The first reviewer obtains fictional evidence and an approval. The worker moves the checkpoint to pending, records the approval as spent and exits before confirmation. The supervisor checks that worker’s identity, exit status, approval and spend receipt. A missing confirmation, delayed worker or unobserved failure cannot start recovery.
3. The [supervisor](../tests/reconciliation/redstone-credit-recovery.ts) saves a unique record of the observed stop outside the first reviewer’s folder. The original approval stays spent. Customer charges and the existing credit remain unchanged. Reads and repeat deliveries remain on hold.
4. A different simulated reviewer obtains a fresh supplier response tied to this stop and the prior evidence reference. Recheck the same invoice, job, revisions, segment, currency, amount, postage and exactly one applied credit. Require a distinct approval bound to the new evidence. Reject the first reviewer and first approval at every recovery step.
5. Move the checkpoint to recovery pending before consuming the new approval. Record that spend outside the second reviewer’s folder. Only after rechecking both decisions and retained records can staff recognize the original credit. There is no new posting operation.
6. On restart, check the full history at the time each decision was spent. Hold any further rollback or missing confirmation. Returning files cannot clear a new hold. Keep a second interruption on hold without a third attempt.

The simulation uses the existing local timing assumptions. Evidence and approvals must each be less than five minutes old when used. The second review must complete within 15 minutes of the observed stop. A timely completed confirmation remains valid after these windows. These are test settings only.

The [interruption tests](../tests/reconciliation/redstone-credit-interruption.test.ts) also remove individual spend receipts, swap evidence between cases and simulate a second interruption. All stores share the test computer. Independent physical storage, simultaneous rollback of all records, real staff identity, concurrent production workers and supplier evidence remain unverified. See [local results](development-history.md#interrupted-redstone-credit-confirmation).

## Redstone credit recovery timeline

Open **Billing reconciliation → Redstone credit** as authorized local staff. The read-only view shows one $6.08 credit, the associated fictional invoice and receipt and a $0.00 change to customer charges. It follows the [interrupted decision](#interrupted-redstone-staff-decision) from original evidence through the first approval, interruption, superseding evidence, second approval and final confirmation. Approval alone leaves confirmation pending.

The example uses illustrative UTC times and evidence labels. [The restart test](../tests/reconciliation/redstone-timeline.test.ts) compares the displayed facts and event order with the local exercise. Opening this example never runs the exercise, reads private files, changes an approval or posts a credit. There is no live supplier feed. Staff see reviewer numbers only. Keep an uncertain credit on hold and [verify access](credit-history-revocation.md#redstone-timeline-access) before resuming review.

## One hundred postcards without a reply

Run `npm run test:single -- "100 fictional 4 x 6"` for the [local postcard exercise](../tests/orders/batch-postcard-wait.test.ts). The fictional customer approves a 100-piece 4 x 6 proof on December 29, 2026. The initial payment confirmation follows at 10 AM Eastern. The original hold expires January 3. A confirmed capture remains valid. Waiting cannot renew an uncaptured hold.

| Eastern date | What the simulation verifies |
| --- | --- |
| January 4 and 6 | One early customer update and one staff alert |
| January 7 | Seventh business day, initial check-in with all three choices |
| January 14 | First weekly reminder |
| January 19 at 10 AM | Exactly 504 hours since confirmation, still eligible for a match with no reply |
| January 21 | Second weekly reminder with the same options and no added fee |
| January 22 | Introduce compatible work in each separate class. The match stops further reminders. |

The initial schedule uses business days. Weekly reminders follow the check-in every seven calendar days. The January 7, 14 and 21 examples are seven days apart. A separate test introduces a match at exactly 21 elapsed days. A later clock check also keeps an unmatched order eligible in 2031. Silence produces no upgrade, refund, cancellation or extra fee.

| Separate simulations | Compatible pieces | Print cost | Upper postage estimate with fictional qualification |
| --- | ---: | ---: | ---: |
| Standard | 100 + 150 = 250 | $33.75 | $116.75 |
| First Class | 100 + 200 + 200 = 500 | $67.50 | $247.50 |

Only the combined print run avoids the supplier floor in these examples. Independently scope each fictional customer list. Check a separate fictional preparation list for the combined job, without transferring one customer's qualification to another. Quantity alone leaves postal eligibility under review. The first test placed mailing 24 hours and one minute after validation. YLS correctly refused that evidence. Test stale results again and use fresh simulated results for the valid estimate. The mailing time in that estimate is one hour after review. It does not establish printer capacity.

An expired authorization with no timely capture, a late capture or missing or late proof approval keeps the original 100-piece order on hold. No release, new fee or refund follows. The valid case schedules the group privately. Proof, confirmed payment and separate manual supplier approvals still govern printing. No printer command is sent.

## Rehearsal and recovery

1. Select 150 pieces and Economy. With no match, check the $0 fee, December 30–31 notice and January 4 staff alert. A compatible 120 or 500 companion clears the wait. Different stock leaves the order waiting.
2. Check the January 5 notice. Ignore it and check January 12 and January 19 reminders. Introduce a compatible match after the check-in. Verify the reminders stop. Check each choice in a separate example. On January 5 at 11 AM Eastern the proposed Priority mailing date is January 7. A profitable waiver records $17.50 for 150 pieces. At 50 pieces the estimated loss blocks a waiver.
3. Check Forever stamps and isolated tracking together. Verify one $50 fee at 249 and none at 250. Restore compatible options. Select Priority below 250. A late cutoff must alert Rob and hold the order. With an earlier time, simulate printing and mailing after manual approvals. Verify only the customer's own quantity and tracking appear.
4. Change the simulated wait, fee or threshold. Check the updated disclosures and reconfirm the service. Reset rules or exit to discard changes. When timing or supplier details are uncertain, keep the job for manual review.

The [fictional calendar](../lib/orders/batch-deadline.ts) uses Eastern time. Before 3 PM the first eligible day counts as day one. Otherwise start on the next working day. Skip weekends, December 25 and January 1. Allow one printer business day before mailing, with a 2 PM release cutoff. The December 24 morning Priority example gives December 28 at 2 PM for latest release and December 29 for mailing. Delivery time is separate.

Simulation assumptions include 1–30 configurable business days to the first check-in. Move the early notice and alert to three days and one day before the check-in, respectively. Start no earlier than day one. The check-in takes precedence over overlapping reminders. Count subsequent reminders by local calendar week. The demonstration stores choices and waivers only in the current view. It previews notifications without delivery.

**Before live use**, confirm combined artwork and list mapping, combined postal qualification, isolated reporting, print minimums for letters and grouped jobs, capacity, printer calendar, holidays, lead time and cutoffs. Verify durable message records and conflicting decisions across sessions. Obtain separate authorization for public disclosures, persistent rules and decisions, actual alerts, payments or release.

See [policy tests](../tests/orders/batch-policy.test.ts), [planning tests](../tests/orders/batch-planner.test.ts), [deadline tests](../tests/orders/batch-deadline.test.ts), [decision tests](../tests/orders/economy-choices.test.ts), [staff preview tests](../tests/reconciliation/batching-ui.test.ts), [late credit tests](../tests/reconciliation/redstone-credit.test.ts), [original restart results](development-history.md#late-redstone-credit-and-economy-decisions) and [restore and reminder results](development-history.md#redstone-backup-restore-and-economy-reminders).
