# Returning validation receipts to Tessaras

**December 20, 2026 · P0.4 / B3 / B4 / P1 · Local simulation only.**

- [x] Verify the signed request against an independently prepared mailing.
- [x] Serialize acceptance, reservation, cancellation and settlement in one journal.
- [x] Test interruptions, late evidence, replay, expiry, cancellation and restart.
- [x] Exercise both applications with fictional records. Check Mocha, types and lint.

No provider access, real customers, pilot, spending, deployment or trial.
On uncertainty, keep the original journal and its independent checkpoints.
Hold the job until the same transfer has definitive evidence.
For a complete process shutdown, see the
[disaster recovery rehearsal](./validation-disaster-recovery.md).

## Receipt rules

The [receiver](../lib/orders/transfer-receiver.ts) answers only fictional
Tessaras requests. It requires a separate trusted mapping and verification
key. A signature covers the owner, team, link, mailing, date, revision,
transfer, operation, single-use challenge, timestamp, complete ordered
selection and the ordered subset that needs new checks. Every request and
response is specific to one attempt. This rehearsal uses a 60-second
response window. It does not set supplier retention or freshness terms.

| Evidence | Reply | Recovery |
| --- | --- | --- |
| Status before receipt of the offer | No signed verdict | Keep the original hold until an authenticated offer or cancellation arrives. |
| Offer accepted | Accepted | Retry status without buying anything. |
| Cancellation before any claim, including before delivery | Cancelled | Record a permanent block against late delivery or a new start on that draft. |
| Original handoff started, including an unknown outcome | Uncertain | Keep both holds. Reconcile the original evidence only. |
| Cancellation after the first claim | Uncertain | Deny new processing or download claims. Accept proof of already requested work. |
| Exact original results saved and settlement committed | Completed | Return the same local receipt reference and completion time on retries. |
| Altered signature, scope, key, local selection or missing journal | No signed verdict | Fail closed. Restore trusted evidence before continuing. |

The [wire format](../lib/orders/transfer-wire.ts) accepts only
Ed25519-signed local simulation messages. No raw address, supplier
identifier, customer price or provider cost crosses the boundary.
Repeated status reads return the same state sequence with the new
challenge. A cancellation acknowledgment after a claim can still
report the same uncertain sequence. It cannot attest non-use.

The [journal](../lib/orders/paf-ledger.ts) records the assignment and
its billing events in the same exclusive sequence. The
[transfer checks](../lib/orders/transfer-book.ts) apply during both
append and replay. A previously prepared start cannot use a checkpoint
that cancellation claimed first. The original CASS and PAF paths cannot
spend against a fenced draft. Expense-only staff decisions never verify
address results or assert that no work occurred.

An offer cannot spend. Each job transition rechecks the independently
approved YLS selection, current authority and a
[fresh Tessaras statement](./validation-reuse.md). The existing product,
margin, exclusions, batch and shared budget checks remain in force.
The outcome of this rehearsal cannot approve a mailing, print or checkout.
The actual [local test driver](../scripts/reconcile-validation.ts) opens
one scratch journal. Restart discards the receiver and prepared challenge.
The harness keeps the fictional authority, original keys, receipt source
and journal. This does not simulate recovery of a lost key or a whole
machine rollback.

## Repeat locally

Use the installed dependencies, no project credentials and a disposable
temporary directory. Run the [YLS cases](../tests/orders/transfer-receiver.test.ts)
with the existing Mocha loader. No global environment setting is required.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 15000 tests/orders/transfer-receiver.test.ts
npm.cmd test
```

The Tessaras joint test runs the driver as a child process with JSON
lines on standard input. The harness owns the fictional clock, independent
context and disposable public keys. No customer-facing API calls this driver.
The full joint setup is in `docs/validation-recovery.md` in Tessaras.

## Observed results

On December 20, 2026 the Windows simulation passed 145 focused checks,
including 31 new receiver cases and 114 existing validation, billing
and PAF checks. A writer paused before reserving lost its slot to a
cancellation. A paused cancellation also lost its slot when the reservation
won first. Neither outcome could produce both a claim and proof of non-use.
The original draft remained protected across actor changes and revisions.

The late-upload test dropped the first cancellation request, accepted
the original upload acknowledgment, then lost the retry response. A
late duplicate cancellation stayed uncertain. No processing claim followed.
The receiver cannot know about an undelivered cancellation. The sender
must stop issuing authority for further work while it waits.

After an earlier download, missing and partial results stayed unresolved.
Once the exact original result set arrived the journal closed once and
returned the same receipt across a receiver restart. An adjustment to a
supplier cost alone left the transfer uncertain.

The initial run from Tessaras passed four joint exercises through the
YLS driver. See the Tessaras report for the final joint scenarios.
The first full YLS run with `NODE_ENV=test` passed 762 tests. The
focused run also covers cases added during that full run. Totals
overlap. Full application
TypeScript, a separate strict check of all eight changed TypeScript
files including the driver and tests, and changed-file ESLint passed.

The YLS team subsequently reproduced 24 receiver failures under the
default Mocha launcher. The rehearsal correctly refused to run without
an explicit test environment. The fixture now sets test mode for each
case and restores the original environment afterward. All 32 receiver
tests passed with `NODE_ENV` absent at launch, including a direct check
that production mode refuses the receiver. No application guard changed.
The final default `npm.cmd test` run with `NODE_ENV` absent at launch
passed all 769 tests in three minutes. The separate strict TypeScript
check and changed-test ESLint check also passed after this correction.

Windows initially denied the link to installed dependencies for the
isolated build. The approved local repeat used no project environment
files, cached fonts and inert settings. It generated 114 pages. All six
changed library files matched the isolated copy. Existing Edge Runtime
warnings about `process.versions` remain. The build verifies the
application bundle. The driver and receipt worker are test processes.

## Remaining work

Keep pilot and supplier access closed. Live recovery needs a trusted
authority, managed keys, verified owner links, durable storage, a supported
receipt source and a tested restore process. A lost or inconsistent
checkpoint, expired mapping or conflicting evidence requires review.
No timeout, cost adjustment or cancellation after possible dispatch
authorizes a fresh submission.
