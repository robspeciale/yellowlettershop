# YLS independent recovery approval

**December 21, 2026 · Revision 2026-12-21.1 · P0.4 / P1.7**

This local test follows the [machine-loss rehearsal](validation-machine-loss.md).
The approved scope uses fictional records only. Keep the pilot, trial, financial
operations, supplier requests, deployment and live customer access closed.

## Acceptance checks

- Require two of three test custodians before the joint supervisor can
  release recovery material. A separate staff reviewer must approve resumption.
- Require a signed YLS decision for the exact source, public signer,
  transaction head, generation, manifest, case and custodian pair.
- Refuse reuse, stale or altered evidence, expiry and revocation. Preserve
  original-machine operation while blocking relocation without review.
- Check local tests, types, changed-file lint, isolated build and both apps.

## Delayed independent transfer receipts

**December 21, 2026 · Revision 2026-12-21.9 · P0.4 / P1.7**

This local exercise covers an interrupted return to Tessaras after
YLS completed the original transfer. The test supervisor must verify
the observed stop, original attempt, recovery evidence and both worker
histories. A missing result, partial file or cost-only decision cannot
substitute for a completed YLS transfer.

The independently signed [receipt](../lib/orders/transfer-receipt.ts)
binds the vault, generation, interrupted attempt, transfer mapping,
original receipt, completion time and stopped YLS transaction record.
Both staff decisions must commit to its exact bytes and independent
public key. The witness cannot use either application key or the
reviewer key. The completion must precede or equal the observation.
Observation, witness issue and reviewer issue must occur in that order.
The one-use release keeps its existing 15-minute test limit.

Only the trusted test supervisor supplies `MACHINE_RECEIPT_KEY` and
`MACHINE_RECEIPT_PROOF` to the recovered child process. Neither comes
from a browser or a transfer request. The
[receiver](../lib/orders/transfer-receiver.ts) checks the signed
assignment against the restored job, team, owner, selection, revisions,
purpose, original claim and supplier cost. It requires the corresponding
completed journal row. Reported counts alone cannot confirm delivery.

The restored worker can answer a signed status request. It cannot
accept offers, cancellations or any processing step. Replaying status
returns the original receipt and time. The original release cannot
start another worker. A changed head, invalid signature or missing
approval blocks the worker. Preserve the hold and investigate the
original transfer before considering another recovery.

The [authority cases](../tests/orders/transfer-receipt.test.ts)
and [workflow cases](../tests/orders/transfer-receipt-workflow.test.ts)
use synthetic signatures and disposable storage. The [joint results](development-history.md#delayed-transfer-receipts)
cover two replays and a single settlement. From the YLS root, run the
focused checks with installed dependencies.

```powershell
.\node_modules\.bin\mocha.cmd --no-config --require ./tests/setup/register.js --timeout 15000 "tests/orders/transfer-*.test.ts"
```

The supervisor and separate signers share a physical machine. This
simulation cannot verify the integrity of a real supplier statement
or protect against loss of every independent record. No supplier,
customer, pilot, billing, trial or production access is authorized.

## Interrupted recovery reconciliation

**December 21, 2026 · Revision 2026-12-21.5 · P0.4 / P1.7 · Local rehearsal verified**

- [x] Require an independent review of the interrupted interval and a
  fresh signed release for the exact recovery evidence.
- [x] Deny missing, altered, mismatched, expired or reused decisions.
  Check withdrawal while the worker is active.
- [x] Confirm the original transaction survives an interruption without
  additional processing, downloads, settlements or charges.
- [x] Verify focused tests, TypeScript and lint.
- [x] Verify the isolated local build with no live service settings.
- [x] Verify the full YLS suite. Both runs passed all 879 tests.
- [x] Verify the joint recovery and the original transaction totals.

Preserve the hold and all evidence on any discrepancy. Never clear a
consumed release or create replacement transactions to retry recovery.

The joint supervisor checks the operator request against independent
evidence of no worker activity or a complete, matching transaction history.
It must confirm the staff review and resolve the original interval once.
An ordinary worker release alone cannot settle that interval.

For a reviewed interruption the supervisor supplies the evidence digest
through `MACHINE_RECONCILIATION_HASH` to the disposable worker. The
signed YLS release must contain that digest. A separate signed
`reconciliation.json` in the same case directory must match the evidence,
case, vault, generation, manifest, custodians, roles, issue and expiry.
The worker checks its own source, signer and transaction commitment
against both documents and pins the signed decision for both apps.
The supervisor is responsible for independently checking the other app.

The receiver verifies this evidence again before claiming the new
release and before each command. A stale or missing document prevents
startup. After an active check fails, restoring a file cannot revive
that worker. The worker cannot initiate a transaction from a staff decision.

The [24 reconciliation checks](../tests/orders/transfer-reconciliation.test.ts)
and 78 approval, receiver and recovery cases passed locally. In the
[full receiver process test](../tests/orders/transfer-disaster.test.ts),
a missing decision blocked startup. The exact signed decision then
reopened the cancelled transfer with zero reservations, claims or
settlements. The next process rejected replay. The transaction file
remained byte-identical.

The first joint run launched 27 separate supervisor processes. It
refused 18 attempts. Staff confirmed a completed, staged history at
generation 3. A separate decision at generation 6 required proof that
neither worker had started. When a worker might have started and the
history could not be confirmed, recovery stayed on hold.

Three replays retained one reservation, one processing claim, one
download claim and one settlement for the same transfer. The counts
describe the original transaction. The recovery decisions did not
produce additional charges.

The 102 focused cases are part of the 879 YLS tests. The Tessaras
transfer checks passed 138 cases after strengthening the supervisor's
checks of earlier decisions.

The authoritative YLS type check and a separate TypeScript check that
included the tests both passed. ESLint passed on all four changed
TypeScript files. The isolated offline build generated 114 pages with
cached fonts and inert settings. The changed library matched the build
copy. The existing Supabase Edge Runtime warnings remain.

Run the focused checks locally from the YLS root.

```powershell
.\node_modules\.bin\mocha.cmd --no-config --require ./tests/setup/register.js --timeout 15000 tests/orders/transfer-reconciliation.test.ts tests/orders/transfer-approval.test.ts tests/orders/transfer-disaster.test.ts tests/orders/transfer-receiver.test.ts
```

## Decision and worker checks

The joint test supervisor authenticates the independent backups, verifies
the custodian pair and obtains staff approval. The requester and reviewer
have distinct test identities. The YLS receiver trusts the supervisor's
case directory, public review key and expected digest. None can be
supplied by the caller through the transfer protocol.

The [receiver](../scripts/reconcile-validation.ts) requires a new release
for every replacement-machine startup. Its [approval check](../lib/orders/transfer-approval.ts)
verifies the Ed25519 signature, application, action, roles, exact case,
vault, generation, manifest and pair. The signed subject binds the
original machine name, YLS public key and latest transaction commitment.
The signature must come from a different key than either transfer signer.
Approval starts at issue time and expires after at most 15 minutes.
The receiver uses its own clock regardless of the simulated mailing date.

On startup, an exclusive file creation consumes one approval for YLS.
A racing receiver must hold. The [authority](../lib/orders/transfer-disaster.ts)
checks the signature, expected digest, consumption record, expiry and
revocation before each command. A detected approval failure disables
the worker even if the file reappears. Ordinary restarts check the signed
digest of the original absolute path. Copying the root into another
directory under the same name cannot skip staff review. Older synthetic
snapshots without the signed path remain on hold.

## Local verification

On December 21, 2026, the Windows checks ran on Node 24.22.1 using
local working files. The three focused test files passed 78 cases.

- [Independent approval](../tests/orders/transfer-approval.test.ts)
  checked each permitted pair, the two distinct signers, tampering,
  mismatched claims, expiration boundaries and missing evidence.
- [Receiver recovery](../tests/orders/transfer-disaster.test.ts)
  launched two separate Node processes with the same decision.
  Exactly one resumed. Its next restart and advance both failed after
  revocation. A separate recovery retained a cancellation with zero
  reservations, processing claims, download claims and settlements.
- [Transfer checks](../tests/orders/transfer-receiver.test.ts)
  retained the existing hold and reconciliation rules.

Reproduce the focused checks from the YLS root.

```powershell
.\node_modules\.bin\mocha.cmd --no-config --require ./tests/setup/register.js --timeout 15000 tests/orders/transfer-approval.test.ts tests/orders/transfer-disaster.test.ts tests/orders/transfer-receiver.test.ts
```

The six changed TypeScript files passed ESLint. The full YLS type check
passed. A separate TypeScript check included the changed tests and
identified an optional path in the release reader. After explicit
validation, that check returned zero diagnostics.

The default `npm.cmd test` passed 839 cases in three minutes, including
the 78 focused cases and the seven credit restore checks. The Designer
print preview took 9.115 seconds with its existing 15-second limit.

The isolated build used installed dependencies, local cached fonts,
inert settings and no project environment files. Page collection first
stopped because a Stripe webhook placeholder was absent. Adding the
placeholder in the disposable process allowed `npm.cmd run build` to
generate all 114 pages. Existing Supabase Edge Runtime warnings about
`process.versions` remain. The two changed library files matched the
isolated copies. The test suite runs the separate receiver driver directly.

## Joint rehearsal

The Tessaras supervisor run took 399.81 seconds and used 19 separate
supervisor processes. Fourteen attempts stopped before extraction.
Each successful replacement required fresh independent staff approval.

| Unavailable custodian | Available pair | Reservations | Processing claims | Download claims | Settlements | Extra Tessaras charges |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| A | BC | 1 | 1 | 1 | 1 | 0 |
| B | AC | 1 | 1 | 1 | 1 | 0 |
| C | AB | 1 | 1 | 1 | 1 | 0 |

Each row shows the restored state of the original fictional transfer.
The rows do not add together. All 10 contacts remained protected.
Removing worker releases, requesting ordinary restart and reusing
the supervisor decision each failed. A simulated interruption after
the pending record blocked another recovery. The later
[independent review](#interrupted-recovery-reconciliation) covers that hold.

## Local scope

The test represents separate roles and machines in disposable storage.
It cannot identify a physical machine restored at the identical path.
The supervisor environment, clock and independent case records must be
trusted. The test does not model a privileged rollback of those records
or a compromised supervisor. Real custody and identity verification,
durable off-host records and live approval policy remain unverified.
Revoking a release blocks further commands. It cannot undo prior work.

## Recovery

Keep the original transfer and evidence on hold. Never remove a used decision
to retry a launch. Reconcile uncertain activity before an independent reviewer
issues a new decision. The test does not authorize a new submission or charge.
