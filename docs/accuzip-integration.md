# AccuZIP integration and PAF management

**December 21, 2026 · YLS P0.4, B3, B4 and P1.1.** This is a development
reference. The [master roadmap](../ylsbrain/knowledge/roadmap.md#decision-register)
sets pilot limits. Supplier capabilities do not change YLS permissions.
Rob approved YLS ownership, hosting and Phases 1–6 with fictional tests.
See [local implementation, joint checks and limits](paf-v1.md). The original
planning text below remains as the historical cross-project reference.
No supplier connection, live deployment or transfer of customer data is approved.

Authorized staff on this checkout can consult the Git-ignored
`docs/private/accuzip/supplier-reference.md` for current interpretations,
source correspondence, price tables, earlier manuals and training notes.
Never copy supplier credentials or customer files into these documents.

## YLS pilot

- Follow [pilot policy](../lib/orders/pilot-validation.ts) and the
  [provider gate](../lib/orders/accuzip-mode.ts). Real spending authority
  remains zero. Keep the trial, paid requests, customer checkout,
  printer submission and production release closed.
- Reuse only eligible evidence for the same authorized owner, address
  version, selection, purpose, age and rules. A valid one-piece mailing
  may reuse evidence. No fresh single-address checks or padded lists.
- Simulate 2–1,000 genuine addresses plus one header. Include validation
  with the supervised 4 × 6 scenario. No separate sales, fees or credits.
  One new batch per draft across revisions. Stop the simulation at five
  batches or $20 total, whichever comes first. Hold uncertain outcomes.
  Failed or canceled jobs do not restore a slot.
- Keep the [December reconciliation](./development-history.md#accuzip-billing-findings)
  open. Match the direct test and two YLS batches separately. Four reuses
  are not new submissions. Never replay historical jobs to obtain receipts.

## Interrupted credit confirmation

**P0.4 / B3 / B4 · Fictional records only.** Run from YLS with both
projects installed. Use temporary histories. Keep all live access closed.

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-supplier-credit.ts --interruption
node --require ./tests/setup/register.js scripts/verify-credit-review-race.ts --interruption
```

1. Reproduce the [credit rollback](#rollback-of-credit-acceptance).
   Restore the verified current files while keeping the staff hold.
2. Consume a valid first approval. Stop its process before confirmation.
   Require the supervisor to match the worker exit to the original case
   and spent decision. Restart and check that both ordinary attempts
   and replay still require review.
3. Require [fresh fictional evidence](../tests/reconciliation/credit-recheck.json)
   that supersedes the original evidence. Match the same supplier account,
   statements, receipt, original claimant, disputed job, amount and one
   existing posting. The new evidence belongs to this interruption only.
4. A different reviewer must approve the new evidence under a separate
   authority. Bind that approval to the interrupted decision. Refuse
   the first reviewer, earlier evidence, either approval on reuse and
   any second posting. Leave T2 held and customer balances unchanged.
5. Restart both apps and verify that neither retry path changes the
   statement, acceptance or staff history. The second command tests two
   YLS processes presenting the same replacement approval simultaneously.

Both simulations allow less than 15 minutes after the observed stop
and less than five minutes after the replacement approval. YLS also
requires the separate supplier response to be less than five minutes
old when the reviewer acts. Completed decisions remain verifiable after
these deadlines. These are local test settings.

**Recovery.** Preserve both decisions and both versions of the evidence.
Keep the hold if the stop cannot be proven, a record is missing, a time
limit expires or a second interruption occurs. Never restart the first
approval or automatically issue a third. The [YLS simulation](../tests/reconciliation/credit-recovery.ts)
does not establish real supplier authenticity, staff identity, independent
off-machine storage or the outcome after every trusted copy rolls back.

## Staff resolution of a credit hold

Run this local rehearsal from YLS with both projects installed. All
records, staff sessions, statements and approvals are fictional.

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-supplier-credit.ts --resolution
node --require ./tests/setup/register.js scripts/verify-credit-review-race.ts
```

1. Reproduce the [combined rollback](#rollback-of-credit-acceptance).
   Return the current files. Both applications must still require staff review.
2. Compare the [fictional supplier evidence](../tests/reconciliation/credit-evidence.json)
   with the original acceptance and the application’s verified credit and
   checkpoint. Confirm the same account, currency, January statement, receipt,
   claim, amount, reason and single posting. Match the original December
   owner Y2 and keep the competing claim T2 on hold.
3. Refuse incomplete evidence and unauthorized staff. A separate reviewer
   can confirm only the existing credit. Bind the decision to this history,
   action and evidence. Accept it once within five minutes of issue.
   The time limit is a test setting.
4. Reject the same approval from another process. Restart both apps for
   an ordinary retry and a replay. Neither may post the credit or change
   the original balances. January stays at $2 net. The two months retain
   five unique expenses totaling $5. The customer adjustment stays at zero.

YLS uses a [simulated staff authority](../tests/reconciliation/credit-resolution.ts)
outside the two backups. It marks the approval spent before saving its
confirmation. A second rollback or damaged confirmation requires fresh
investigation. Preserve the evidence and stop. Never recreate a missing
approval, reset the permission, issue another credit or release T2.

The [second command](../scripts/verify-credit-review-race.ts) starts two
YLS reviewers in separate processes. Both receive the same approval.
Require one confirmation, one explicit refusal and zero additional credits.
An application error or timeout does not count as a refusal.

The two apps model separate authorized staff sessions. The exercise
cannot establish real supplier authenticity, production staff access,
or recovery if every independent record is lost. Keep the pilot closed.

## Rollback of credit acceptance

An old acceptance can look unused even after SIM-CN-001 was recorded.
Each app retains a separate record of the latest credit state outside
both backups. It binds the original history to the credit decision and
advances before the first local posting. Recovery cannot issue a new grant.

Run the [combined simulation](../scripts/verify-supplier-credit.ts) in
a disposable PowerShell session from YLS with both projects installed.

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-supplier-credit.ts --rollback
```

First restore only the application histories. With current acceptance,
an ordinary retry returns the original decision without another posting.
Then roll back both acceptance records as well. Both restored apps must
return `SUPPLIER_CREDIT_REVIEW_REQUIRED` and retain a hold. An HTTP error,
timeout, the original T2 hold or an ordinary duplicate response cannot
satisfy this check. Restart and replay, then restore the newer files and
retry. Neither step may release the hold or change either restored ledger.

**Staff action.** Preserve the held history and both versions of the
evidence. Reconcile the original supplier note, period, account, currency,
receipt, claim and amount against the latest verified posting. Keep T2
held and leave customer balances unchanged. The rollback command stops
at the hold. Only the separate staff exercise tests confirmation.
The separate latest-state record is a local simulation.
Rolling back every trusted copy would remove the evidence needed to
recognize an older history.

## Restore before the January credit

The credit note SIM-CN-001 has one acceptance per application history.
Each app protects its own record outside the files included in its backup.
The simulated acceptance binds the original history, verified statement
and exact credit decision. No shared customer data or hosted service is
involved.

1. Close December and post January using the fictional statements. Save
   a separate backup of each app before accepting the credit.
2. Record the $1 credit once and retain the acceptance outside that backup.
   Each app consumes the right to record it before writing the local credit.
   An interrupted write stays on hold for review.
3. Restore both applications to their pre-credit histories. Both the local
   note and its local checkpoint must be absent in each application.
4. Retry the ordinary credit operation first. Verify that it recognizes
   the independent acceptance, leaves the local files absent and makes
   no new posting. Restart again and replay the same decision.

Run the [joint restore check](../scripts/verify-supplier-credit.ts) in a
disposable PowerShell session from YLS with both projects installed.

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-supplier-credit.ts --restore
```

**Recovery.** Preserve the acceptance, both original statements and the
T2 hold. Missing or conflicting independent evidence, an incomplete credit
pair or a missing original close requires review. Never issue another
permission or rebuild the original credit to clear a hold. The independent
directories share the test computer. This exercise cannot guarantee safety
if all copies, including independent evidence, roll back together.

## Supplier credit for the January duplicate

The [fictional credit note](../tests/reconciliation/supplier-credit.json)
SIM-CN-001 offsets only the $1 duplicate on SIM-2027-01. The original
SIM-003 expense belongs to YLS Y2 in December. January’s T2 claim was
excluded before the credit arrived. The credit corrects the supplier
statement. It does not authorize a customer credit, refund or job release.

| Check | Before | After |
| --- | ---: | ---: |
| January statement after supplier adjustments | $3 | $2 |
| January expenses | $2 | $2 |
| December and January expenses | $5 | $5 |
| Distinct expense receipts | 5 | 5 |
| Customer adjustment | $0 | $0 |

Require the original corrected December close, the January exclusion and
the exact account, currency, statement, receipt, claimant, amount and
reason. The supplier note has its own record and checkpoint. Replaying
the same note must leave both original months and the credit unchanged.
A second note, conflicting ID, partial credit, missing record or altered
checkpoint requires review. Keep T2 held. Preserve the surviving evidence
and recover the original matching records before retrying.

Run the [joint check](../scripts/verify-supplier-credit.ts) in a disposable
PowerShell session from YLS with both local projects installed.

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-supplier-credit.ts
```

The optional `--compare-only` argument checks both calculations and invalid
inputs without testing persistence. The full run starts isolated Next.js
test processes. It uses temporary records and fictional billing activity.
This single full-credit example does not establish how AccuZIP issues
credits or authorize importing real statements.

## Receipt carried into January

The [fictional January statement](../tests/reconciliation/rollover.json)
uses the same supplier account and currency as the corrected [December
statement](../tests/reconciliation/month-end.json). Check the original
receipt across both apps before matching the new amount or claimant.
The month and claimant can change without creating a new expense.

| January statement line | January treatment |
| --- | --- |
| SIM-003 for $1 | Already recorded by YLS in December. Exclude it from January. Keep the unsupported Tessaras job T2 on hold. |
| SIM-004 for $1 | New expense assigned to YLS |
| SIM-005 for $1 | New expense assigned to Tessaras |

January lists $3. The $1 repeat needs review and adds no expense. The two
new dollars bring the total for both months to $5 across five receipts.
Neither the duplicate nor a missing receipt authorizes another payment,
upload, refund or release of results.

Use the [restart check](../scripts/verify-rollover.ts) from the YLS root in
a disposable PowerShell session with both projects installed locally.

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-rollover.ts
```

The runner compares both projects' fixtures and independent calculations.
It runs December close, January posting and replay in separate local
application processes. Both apps use their own Next.js installation, an
isolated test route and temporary storage. No customer application needs
to stop. Adding `--compare-only` skips all server and restart checks.

On a missing or inconsistent close, preserve the ledger, checkpoints and
correction evidence. Recover the original records before any further action.
Starting a fresh rehearsal creates a separate history. It cannot restore
an interrupted one. The checks do not prove production backup coverage,
live supplier finality or agreement after all independent copies are lost.

## Joint month-end reconciliation

This local exercise uses one [fictional USD statement](../tests/reconciliation/month-end.json)
for December 2026. No date, charge, approval or account on the statement
is actual supplier evidence. Only synthetic references and cents enter
the combined check. The two applications retain their own local records.

| Receipt | Opening review | With independent fictional evidence |
| --- | --- | --- |
| SIM-001 | YLS previously recorded $1 | Retain that entry once |
| SIM-002 | Tessaras matched $1 | Retain that entry once |
| SIM-003 | Both apps claimed it. Hold both claims and count $1 pending | YLS records $1. Tessaras withdraws its reference and keeps its underlying job on hold |
| Total | $2 accounted for and $1 pending | $3 accounted for and $0 pending |

The [YLS checks](../tests/reconciliation/month-end-review.ts) use a fresh
review history and two cases from the local dashboard. The
[joint runner](../scripts/verify-month-end.ts) loads the Tessaras test
register, compares the two files, checks evidence revisions and replays
the final record. The result reports supplier expense in cents. It grants
no right to use results, release a job or collect a customer payment.
The withdrawn claim has no replacement receipt.

To repeat, use both local checkouts in their current sibling directories.
In a disposable PowerShell session at the YLS root run

```powershell
$env:NODE_ENV = 'test'
node --require ./tests/setup/register.js scripts/verify-month-end.ts
```

The stand-alone [YLS tests](../tests/reconciliation/month-end.test.ts)
also run in Mocha without the other checkout. Tessaras separately
exercises its local reservation in `tests/unit/validation/month-end.test.ts`.
Its matching report is in `docs/validation-month-end.md` in Tessaras.
No shared runtime or live synchronization was added. A new run creates
a new rehearsal. Preserve earlier records when evidence changes. If a
ledger, statement or correction is missing, stop and recover the original
evidence. Never upload or charge again to reconstruct it.

## Credit recovery timeline

**December 21, 2026 · P0.4 / B3 / B4 · Local fictional history only.** In
**Admin → Reconciliation → Credit recovery**, follow the original evidence,
first approval, observed stop, fresh evidence, independent approval and
confirmation. SIM-CN-001 for receipt SIM-003 was posted once for $1.00.
Confirmation does not post a credit. The customer adjustment stays $0.00.
The T2 dispute remains on hold even when the review is complete.

YLS serves a [fictional snapshot](../lib/reconciliation/credit-timeline-source.ts)
with illustrative UTC times. The [rehearsal test](../tests/reconciliation/credit-timeline.test.ts)
checks the same display rules against the actual simulated stop, new
evidence, second decision and final receipt. No private reviewer files,
secrets, signatures or approval material pass to the browser. The example
is separate from the editable December statement and the real accounts.

The [history endpoint](../app/api/admin/reconciliation/credit-recovery/route.ts)
allows only local reads with platform administrator access. It checks the
request and role each time. It rejects the deferred backup, customers,
anonymous access and unverified identities. No action, identifier or
selection is accepted. The view clears old details on reload, lost access,
invalid evidence or a hidden page. Only the final confirmation completes
the timeline. Incomplete history requires review. Never issue a replacement
credit from this display.

An open timeline [rechecks the signed-in role](credit-history-revocation.md)
before showing a nonempty result and after each 400 ms pause. Only the
initial read returns history. Permission checks return an empty response.
Denial or a failed check clears the display. An independent 1.5 second
timer also clears it if a check stalls. These checks run only while the
history is visible. Browser scheduling and network delay affect removal time.

Tessaras scopes its read to the signed-in staff workspace and verifies its
own fictional history locally. Compare the order of events and the credit,
receipt, evidence references and held claim. Never share a reviewer key or
read the other application's storage. See [verification and limits](development-history.md#staff-credit-recovery-timelines).

## Staff reconciliation dashboard

Rob authorized fictional supplier statements in both apps. In YLS, open
**Admin → Reconciliation** at `/dashboard/admin/reconciliation` on the local
development server at port 3010. The [staff endpoint](../app/api/admin/reconciliation/route.ts)
checks the local environment, same origin, local Supabase on 42440 and
platform administrator rights on each request. Backup access stays deferred.
No real reservations, contacts, supplier records or historical jobs enter the exercise.

1. Search for a job, receipt, owner or statement line. Check the interruption
   and compare job, receipt, owner, address count and expense side by side.
   The server binds the original fictional selection to a single CASS claim.
   A statement alone cannot certify delivery of the selected addresses.
2. Use **Statement** to open the specific line, including either copy of a
   duplicate. Missing, duplicate, mismatched, partial and unmatched evidence
   allows a hold only. A timeout cannot establish failure.
3. **Match receipt** records the original expense. **Accept statement cost**
   records a documented fictional difference after a second confirmation.
   Place the case on hold if the evidence is unclear. Reopen it from
   **On hold** when sufficient evidence is available. No amount, actor,
   payment action or new supplier request can be supplied by the browser.
4. Check **Resolved** and **Review history**. An expense decision retains
   the original reservation and budget exposure. It cannot certify results,
   restart the job, settle a customer fee, grant credits or release a mailing.
   Each example has its own simulated billing history. The eight cases
   do not represent an increase to the shared pilot allowance.

The [review service](../lib/reconciliation/service.ts) replays the server
fixtures and a local [journal](../lib/reconciliation/journal.ts) in temporary
storage. Each event requires an exclusive checkpoint and the original
statement and estimates. After a lost response, reload and inspect the same
case first. A stale revision requires fresh review. For incomplete history
or a changed source, preserve both directories and stop. Never reset a
case to bypass uncertainty. Loss or rollback of both local copies cannot
be detected reliably. This exercise provides no production recovery guarantee.

Run the following focused checks from the YLS root.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 15000 "tests/reconciliation/*.test.ts"
```

For a separate demonstration with a fictional reviewer and no app
credentials, use `node tests/reconciliation/preview.mjs --preview` with port
3010 free. Open [the preview](http://127.0.0.1:3010/dashboard/admin/reconciliation).
Enter `stop` in its terminal to release the port. The preview uses a separate
history. Only the authenticated application checks real staff sessions.

In Tessaras use **Job Center → Billing reconciliation** at
`/dashboard/jobs/reconciliation`. Its workspace checks, customer balances
and staff records stay separate. Corrected receipt evidence must establish
the original outcome before staff can settle or release a fictional reservation.
See `docs/validation-reconciliation.md` in the Tessaras project.

## Single-use billing reservations

Rob approved local simulations with fictional data. YLS and Tessaras
each keep their own reservations and terms. The shared PAF service
grants no payment rights. No hosted schema, supplier request, payment,
customer route or trial is part of this rehearsal.

YLS uses one [local journal](../lib/orders/paf-ledger.ts) for all workers,
teams and drafts in a test run. Both [ordinary CASS](../lib/orders/cass-simulation.ts)
and [the NCOALink simulation](../lib/orders/paf-simulation.ts) use the
same [reservation rules](../lib/orders/billing-reservation.ts). CASS does
not require PAF. The NCOALink path still checks the verified owner and
team link before handoff. Eligible prior evidence can avoid a new job.

1. Bind the authorized team, supplier, owner, job, draft, original attempt,
   product, service, purpose, list revision, selected records and price.
   The CASS fixture compares the exact row IDs. The NCOALink fixture
   uses its server-owned selection reference. The journal stores digests
   of these references. Never supply customer data or real provider IDs.
2. Reserve the estimated expense and claim the one simulated upload
   in the same journal entry. Concurrent workers compete for an exclusive
   checkpoint. Losing a write or finding a damaged sequence means stop.
   Re-read the same journal after restart. A new directory represents a
   separate test run and cannot recover an earlier one.
3. For CASS, record the original supplier receipt. Claim processing, record
   confirmation, then claim one download. A receipt belongs to a single
   job across both services. A missing reply requires verified evidence
   for the original attempt. Never repeat an upload or transfer to get it.
   Stop new processing and retrieval at 45 elapsed days, counted
   conservatively from the earliest possible simulated handoff.
4. Check the complete returned selection before marking results saved.
   Finalize once. A restart between saving and finalizing cannot trigger
   a new transfer. The NCOALink fixture models one combined handoff
   with a fictional receipt and a second approval status check.
5. Keep unresolved amounts reserved across drafts. Staff can record a
   verified cost against the same attempt without accepting results.
   A confirmed overrun increases the total. A lower cost, failure or
   cancellation never restores the original budget or draft slot.
   B3 and B4 still prohibit separate customer charges or credits.

### Local checks

Run these commands from the YLS root. The joint PAF test uses a fresh
loopback PostgreSQL 17 cluster and the neighboring Tessaras checkout.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 15000 tests/orders/billing-reservations.test.ts tests/orders/paf-simulation.test.ts
node -r ./tests/setup/register.js scripts/verify-billing-races.ts
node -r ./tests/setup/register.js scripts/paf/joint.ts ..\..\data-management\tessaras
```

The [common cases](../tests/orders/fixtures/billing-reservations.json)
match Tessaras `tests/unit/validation/billing-reservations.json`. Count
accepted reservations, simulated supplier attempts and successful
completions. A completion records a result and never moves money.
See [both apps' results](development-history.md#single-use-billing-reservations).

These local checkpoints are on one machine. They do not protect against
loss of both the journal and its checkpoint directory. Older scratch
receipts that lack the required binding remain on hold. Before connected
use, verify the authoritative account budget across apps, actual receipt
lookups, recovery storage and rollback, supplier terms and authorization.
Never start a fresh history to clear a hold.

## Local billing boundaries

Run `node -r ./tests/setup/register.js scripts/verify-accuzip-pricing.ts`
from the YLS root with the private rate reference and the neighboring
`data-management/tessaras` checkout available. The script reads the private
Direct Mail table, then loads the two local pricing and download simulations
from Tessaras. Run only against reviewed local files. It prints aggregate
counts. Keep private rates, identifiers and original statements out of logs.
The YLS app needs neither the private file nor a Tessaras checkout.

- Compare the original CSV row count, including one header and excluding the
  trailing newline. Use inclusive endpoints and integer cents per original job.
  Duplicates, suppression, corrections and the ultimate number mailed do not
  reduce the original count. The nine provisional bands end at 1,000,000 total
  rows. Hold larger jobs pending written clarification of the maximum.
  A header alone cannot form an order.
- Keep the [pricing calculation](../lib/orders/accuzip-pricing.ts) separate
  from the YLS intake ceiling of 100,000 addresses and the 1,000-address
  rehearsal limit. YLS prohibits padding. Tessaras simulates small-list
  padding separately from customer records, monthly allowances and credits.
  Neither app's retail rules set the other app's prices or grant supplier use.
- For one fictional account and reporting period, count each original job
  once. Distinguish a duplicate receipt, a second transfer and a new upload.
  A timely list, complete ZIP or documentation download counts toward the
  simulated ratio. Documents alone do not demonstrate row completeness.
  Exclude previews and quotes. Review an Advanced Quote without a qualifying
  download. Hold retrieval at 45 elapsed days from original creation.
- [Download evidence](../lib/orders/accuzip-billing-evidence.ts) separates
  estimated exposure, confirmed transfers and row verification. Reserve a
  possible full-result cost once per job, including JSON and ambiguous
  transfers. A successful JSON response alone leaves eligibility unresolved.
  A failed call cannot prove a download. Review missing or conflicting
  evidence, repeats, empty periods and ratios at or below half. Do not
  calculate penalties, infer a free retry or automatically approve work.

### Written requirements and simulation gaps

The December 19 offer remains unsigned. Rob relayed a December 21
clarification from Eric. Staff can compare the earlier offer and
`clarifications-2026-12-21.md` in the private AccuZIP directory.
These statements have not been checked against live billing.
No account setup, testing month or spending is authorized.

- The free month has not started. YLS selects the date. The printed
  end date was illustrative. Full downloads during that month have no
  ratio requirement or extra fees. The fictional waiver cannot activate
  a trial or relax pilot, approval, evidence or intake controls.
- Use the new record range only in [fictional boundary checks](../tests/orders/accuzip-monthly-evidence.test.ts).
  Both interpretations of header counting are tested. Keep existing
  limits, the nine bands, genuine records and no padding. Confirm the
  header treatment before changing the first or last permitted job.
- In the new monthly example, fewer than half of jobs downloaded is
  necessary for either surcharge. Apply the violation estimate only to
  undownloaded jobs. Standard QUOTE status checks are excluded from
  Advanced Quote fees. An Advanced Quote can add a charge in the same
  month. Flag possible overlap for review without adding an unknown fee.
- Exactly half conflicts with the offer below. Keep it on hold despite
  the newer example yielding no estimated violation at equality.
  Duplicate evidence cannot create another job. Unknown JSON, conflicting
  or missing receipts and fractional-cent rounding need reconciliation.
- Reconcile the previous month around the first. Keep optional
  enhancements and tracking off. The signed terms, invoice and credit
  accounting still require review. Do not change customer prices.

### Postage inputs

**December 21 · B2/B3, P0.4–P0.6.** The [CASS result parser](../lib/api/accuzip/cass-results.ts)
checks a five-digit ZIP and four-digit extension. [AccuZIP's guide](https://docs.accuzip.com/)
describes ZIP+4 output and estimated presort postage. Redstone determines its own
price. See [supplier rates and quantity checks](../dev-docs/redstone-requirements.md#postage-reconciliation).

- Reuse authorized, current results for the correct tenant, order and list
  revision. Count each approved mailable piece once after exclusions and
  duplicate handling. Preserve leading zeros. Two legitimate recipients
  at the same ZIP+4 contribute two pieces. Do not deduplicate by ZIP.
- Reject mismatched, stale or incomplete results for exact costing.
  Reconcile missing extensions, excluded rows and the mailable count.
  Test leading zeros, duplicates, changed lists, class and size changes,
  unresolved addresses and cross-tenant reads with fictional data only.
- Keep the distribution private and subject to the source license.
  Do not log recipient data, share cross-tenant counts, or send data to
  Redstone without approval. The shared PAF system exchanges authority,
  not mailing lists. Keep PAF checks specific to NCOALink.
- Use applicable upper bounds for planning. Do not trigger validation,
  presort, Advanced Quote, live orders or a free trial to compute counts.
  Ordinary QUOTE polling checks status. A provider estimate does not
  establish the printer's actual debit.

### Offer comparison

**Earlier offer and remaining controls.** Preserve the December 19
comparison below to identify unresolved differences.

- The first nine price bands agree with the existing reference. A larger
  quoted tier does not resolve contradictory header-inclusive upload
  limits. Preserve both applications’ current intake, pilot and retail
  limits. Require one header and at least two genuine detail rows with
  CRLF or LF endings. Do not infer how padding would be billed.
- Coordinate the documented per-minute upload limit across every caller
  using the same key. Respect `Retry-After` on a rate-limit HTTP 409.
  Independent application counters cannot establish account-wide compliance.
- The offer required qualifying non-preview downloads to exceed
  half of uploads. Exactly half fails that wording. The current
  [local calculation](../lib/orders/accuzip-billing-evidence.ts) flags
  equality for review. Its distinct-job estimate cannot establish the
  supplier's final counts.
- The offer used a separate above-half test for non-billable Advanced
  Quotes. Reconcile that language with the reply before applying either
  interpretation to real invoices. Never pass penalties to customers.
- The new YLS-only fixture tests below, at and above half separately
  from the earlier joint evidence. Shared caller throttling, a combined
  statement and cross-project acceptance of these clarifications remain open.

Before connected testing, reconcile all three historical attempts.
Confirm the effective limits, JSON and repeat accounting, retrieval cutoff
and outstanding terms. Keep the trial, customer pilot and spending closed.

## Validation and billing

The [Direct Mail client](../lib/api/accuzip/direct-mail.ts) uploads CSV,
reports the GUID, polls QUOTE, runs CASS and downloads JSON. This path
does not establish NCOALink, PAF automation or a live entitlement.

1. Authenticate the actor and verify ownership, permitted purpose, list
   revision and cost before a job. Keep each owner's records separate.
   Treat customer uploads, licensed rentals and corrected data according
   to their source terms. The first connected pilot excludes purchased
   lists. Preserve Melissa single-use restrictions after any correction.
2. Follow the [intake](../lib/orders/accuzip-intake.ts) and
   [processor](../lib/orders/accuzip-processor.ts). Persist the GUID at
   upload. Reconcile uncertain outcomes before another upload. An accepted
   import or quote does not prove CASS finished. Treat callbacks only as
   prompts to verify the correct job.
3. Check completeness, original row references, owner and revision before
   applying corrections. Flag missing or repeated rows, vacancy, no-stat,
   missing or invalid units and contradictory results. Do not silently
   change a destination. Recheck eligibility at checkout and dispatch.
4. Estimate supplier cost separately from customer charges. Count the
   original header for supplier tiers. Record the job creation time and
   45-day retrieval deadline. Track successful downloads per distinct job.
   Verify the data itself separately from download accounting. Do not
   automatically upload again after expiry or charge for uncertain work.
5. Keep CASS, NCOALink, Point of Entry, EDDM, presort, postage and
   PostalOne! separate. Never use move information for prospecting.
   Treat the 18-month NCOALink period as move history. Verify PAF validity
   separately before every NCOALink submission.

## Shared PAF workflow

A Processing Acknowledgment Form (PAF) is required for NCOALink.
Ordinary CASS validation does not depend on a PAF. See the
[AccuZIP demonstration](https://www.youtube.com/watch?v=58_qU4LkfW8).

1. Use available profile details. At first NCOALink selection confirm
   the actual Mail List Owner, who can differ from the buyer. Do not send
   a form at signup. Check for a valid approval or an existing request.
2. Prepare a reviewed copy for staff. Check company, first and last names,
   title, approval email, street address, city, state, ZIP, phone and NAICS.
   AccuZIP6 restricts company names to letters, numbers and spaces. It
   excludes PO boxes on this form. Preserve the original profile. Have
   staff review name changes, address corrections and industry selection.
3. In Windows Print Only, verify the prefilled broker details, use address
   validation and the NAICS lookup, then select **Send For Approval**.
   AccuZIP emails the list owner. The owner reads it and selects **Approve**.
   Customers do not install software. A signup checkbox does not qualify.
4. Staff save an approval visible in the open form. Otherwise reopen the
   pending form and use **Check Status**. Record the verified PAF ID once
   it replaces pending. A transaction ID alone is insufficient. The
   supplier offers no PAF management API. Staff verify and record status.
5. The proposed staff dashboard filters requests by needs details,
   ready, pending, verified or needs review. Show assignee, sent time,
   last check and next action. Protect staff actions on the server.
   Encrypt details and identifiers, mask IDs and audit state changes.
   Customers see only their own status and next action. When a send is
   uncertain, check the existing request before trying again.
6. A PAF lasts one year. YLS staff renew the existing PAF in Windows
   AccuZIP6 with **Send for Approval**. Sending does not extend validity.
   Require fresh owner approval by email and staff verification of the
   ID and effective and expiry dates. Keep one encrypted record under
   YLS control. Tessaras receives only scoped, revocable status. The
   [local approval simulation](../lib/paf/staff.ts) now retains the
   fictional ID. Renewal starts a new 365-day term with no carryover.
   See [renewal evidence](paf-v1.md#renewal-rehearsal) for the clock assumption.
   No workstation configuration or supplier setup is authorized.

## Coordination with Tessaras

**Joint planning reference PAF-1 · December 19, 2026.** This section
preserves the original proposal. The [current decisions](paf-v1.md)
assign YLS ownership, hosting and annual renewal. Connected use remains
disabled.

- **One approval record.** The Yellow Letter Shop staff operate AccuZIP6.
  Use one staff workflow and one authoritative approval record per verified
  supplier account and Mail List Owner. Do not build independent writable
  registers or duplicate email senders. Agree on the hosting project and
  service owner before implementation. Multiple Windows installations do
  not establish shared storage or automatic synchronization.
- **Separate permissions.** Each project owns its authentication, customer
  experience, review and submission gates. No Tessaras login is required
  for YLS customers. Require explicit, revocable links between each local
  team or workspace and the verified owner. Never infer a link from an
  email, company name, payment or transfer. Do not expose another tenant's
  approval. Independent local evidence is required for validation reuse.
- **Minimal exchange.** Agree on a versioned server contract before
  connecting. Use an opaque owner reference, authorized scope, request
  reference, status, revision, verification time and verified expiry when
  known. Only an authorized submission service may retrieve the protected
  PAF ID. No shared database access, credentials or raw customer lists.
  Enforce authenticated, scoped requests, duplicate protection, revocation
  and audit redaction. An event or redirect alone never proves approval.
- **Safe failure.** Recheck authority, owner, service and current validity
  before every NCOALink submission. Block when the record cannot be
  verified, including after disconnect or conflicting updates. Keep
  ordinary validation independent under each project's existing rules.
  A PAF grants no payment, list reuse, transfer or mailing authority.
- **Joint checks.** Before either team implements the exchange, agree on
  the owner, field meanings, retention, failure handling and rollback.
  Use identical synthetic cases for simultaneous requests from both apps,
  approval, delayed checks, duplicate events, expiry, revoked links,
  unrelated tenants, outages and reconnect. Expect one pending request
  and no unauthorized access. Disable the exchange and reconcile pending
  records manually if the checks fail. Keep all live actions on hold.

The matching section in Tessaras is `docs/ACCUZIP_API_REQUIREMENTS.md`
under **Coordination with YLS**. Proposed changes to PAF-1 require review
in both projects. Resolve disagreement before enabling any connected path.

## YLS response to PAF-1

**December 19, 2026 · Original proposal.** The later joint review and Rob’s
approval settled local architecture and testing. The [shared proposal](#coordination-with-tessaras)
is preserved for comparison with Tessaras. See [current decisions](paf-v1.md).

YLS proposes to run the staff workflow. YLS staff would review a copy of
the actual Mail List Owner's details, request approval through AccuZIP6
Print Only on Windows and verify the resulting approval in that application.
AccuZIP sends the email. There is no supplier PAF management API.

**Where staff record approval.** The Tessaras dashboard plan describes
manual entry. YLS proposes one entry against the common request, wherever
the staff screen is hosted. Both apps would read the same verified revision
through their own authorized views. Neither would maintain a second register
or send its own approval email. Rob selected YLS as service owner and host.

**Where each app decides.** Each team or workspace needs its own explicit,
revocable link to the verified owner. A second authorized team could use
the same valid approval without learning who else has access. Revoking one
link blocks that team. Revoking the underlying approval blocks all uses of
that approval. Recheck both immediately before every NCOALink submission,
including retries. Hold the request if current validity cannot be verified.
The 18-month move history cannot establish PAF validity.

### Decisions required before implementation

The table records the original questions. The local rehearsal uses a single
YLS staff workflow. Real identity evidence, verified dates and retention still need review.

| Decision | What both projects must settle |
|---|---|
| Service owner and host | Name one accountable operator and one host. Decide where staff verify the supplier account and owner, claim pending work and resolve conflicting entries across workstations. |
| Versioned interface | Agree on the [minimum fields](#coordination-with-tessaras), permitted operations, caller identity, scope, revision checks, duplicate handling and version compatibility. Reject unknown or stale authority. |
| Access and renewal | Specify who may issue or revoke a link, how to block revoked access even during a retry, what proves current validity and how corrections, expiry and renewal affect pending submissions. |
| Retention | Agree how long to retain encrypted owner details, encrypted PAF IDs, evidence and redacted audit records. Define deletion and backup recovery. Authorized staff enter the verified ID. Only the authorized submission service may retrieve it from storage. |
| Outage and rollback | Assign manual review and recovery. Stop affected NCOALink work, preserve pending requests and disable the exchange on disagreement. Reconcile against AccuZIP6 before resuming. Never resend automatically or restore revoked permissions from a backup. |

### Proposed joint test cases

Use fictional owners A and B, two supplier accounts, one YLS team, one
Tessaras workspace and two staff workstations. These are expected results
for joint review. Both projects agreed to these cases and the additional
[shared scenarios](../tests/paf/fixtures.json).

| Case | Expected result |
|---|---|
| Signup or CASS only | No PAF lookup, request or email. YLS checkout remains independent of Tessaras and subject to [B3 and B4](#yls-pilot). |
| Both apps request A at once | With separate valid links to A on the same supplier account, both requests lead to one pending item. Only one workstation can claim the send. |
| Uncertain send or repeated event | Preserve the pending request. Staff check the original in AccuZIP6. No second email or duplicate approval. |
| Owner approves immediately or later | Checkbox, redirect and transaction ID leave the request unverified. Staff confirm approval and the issued PAF ID in AccuZIP6 before marking the matching revision verified. |
| Wrong owner, account or workspace | B cannot inherit A's approval even with the same email. Changing supplier account or using an unlinked workspace reveals no approval or identifier. |
| Scoped access and redaction | Each customer sees only their status and next action. Staff queues mask IDs. Audit logs omit personal details and PAF IDs. No credentials or raw lists cross the interface. |
| Approval changes before submission | Reject expired, stale or unconfirmed approvals. A delayed event cannot override a newer decision. Check again on retry. |
| Link revoked or approval withdrawn | Stop the revoked workspace immediately. A separately authorized team keeps its own link. A withdrawn approval blocks both. |
| Outage, reconnect or rollback | No submission from cached status. Recover open requests once, reconcile revisions and recheck current access. No automatic send, charge or job replay. |

A successful PAF check cannot authorize payment, list transfer, reuse or
mailing. Melissa single-use restrictions still apply to corrected data.
Keep all tests local and synthetic. No live access or trial is authorized.

## Verification before implementation and release

- [x] Compared the local [pilot simulation](../tests/orders/pilot-validation.test.ts),
      [single-address](../tests/lib/orders/accuzip-single.test.ts),
      [reuse](../tests/lib/orders/accuzip-reuse.test.ts) and
      [Direct Mail](../tests/lib/orders/accuzip-direct-mail.test.ts)
      checks against proposed changes. Keep all supplier calls simulated.
- [x] Simulated genuine row counts of 1, 2, 198, 199, 200, 999, 1,000 and
      1,001 with a header. Preserved pilot limits and fee boundaries.
- [ ] Before connected validation, verify supplier evidence for missing receipts,
      partial results, retries and expired jobs. Do not replay historical jobs.
- [x] Reviewed the same fictional PAF cases with Tessaras. Block mismatched
      owners and stale records. Verify staff permissions and isolation.
      Confirm that CASS alone never triggers a PAF email.
- [ ] Verify current terms, permitted processing, workstation setup, limits,
      costs, PAF expiry, renewal and submission details before seeking live
      approval. No external test or supplier message is authorized here.
