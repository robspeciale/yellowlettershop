# YLS validation recovery after complete machine loss

**December 20, 2026 · P0.4 / P0.8 / B3 / B4 · Fictional transfers only**

This checklist covers the YLS receiver for the joint recovery rehearsal.
The separate supplier credit session owns the active finance checklist.
Keep the pilot, provider access, billing, trial and deployment disabled.

- [x] Restore into a new temporary directory after losing the original machine.
- [x] Require the original signer, source identity and peer mapping.
- [x] Reject stale transactions even if every local copy agrees.
- [x] Preserve the original receipt or cancellation with no new claims.
- [x] Verify the focused and default tests, type checks, lint and build.
- [x] Record joint evidence, recovery steps and remaining limits.

When evidence conflicts, keep the transfer held and preserve the original
records. Never recreate a lost key, reissue a job or infer non-use from age.

## Restore contract

Start with the [ordinary process recovery checks](./validation-disaster-recovery.md).
The [local receiver](../scripts/reconcile-validation.ts) also accepts
`cold: "recover"` from the trusted test supervisor. This mode starts
in a new private temporary directory. It never reads a path requested
through the protocol. The original machine can be gone.

Since revision 2026-12-21.1, a relocated worker also requires a
[fresh independent staff approval](validation-recovery-approval.md).
The three recovery values below identify the restore candidate.
They do not authorize resumption.

The supervisor must authenticate the current backup generation,
original signing identity and complete transaction evidence independently.
Restore the journal, checkpoints, encrypted signing key, separate unlock
material, signed authority, signed assignment and transaction witness.
Keep the original directory names inside the new root. Never take the
expected values from the unverified restore candidate.

The initial frame requires the original context, peer public key and
exactly three additional public values in `recovery`.

| Field | Independent expected value |
| --- | --- |
| `source` | Original `yls-dr-` directory name with six random alphanumeric characters. This is signed identity metadata. |
| `signer` | Original YLS Ed25519 public key in the exact PEM encoding returned at creation. |
| `head` | Lowercase SHA-256 digest of the raw bytes of the latest numbered JSON file under `witness/<ledger>`. Slot zero identifies an empty ledger. |

The [authority](../lib/orders/transfer-disaster.ts) binds the source,
peer and original mailing to the signed mapping. It checks the signing
key and compares the current transaction witness with the independently
provided digest. The [journal reader](../lib/orders/paf-ledger.ts)
verifies each entry against both full sequences. Missing slots, modified
evidence or an inconsistent history block startup before new work.

After any accepted event, the running receiver retains the new digest.
The supervisor must preserve the updated independent evidence before
the next recovery. A previous approval to restore cannot be reused
after the ledger advances. Use fresh challenges for subsequent checks.
Ordinary `create` and `resume` reject a recovery proof. A relocated
copy cannot use ordinary `resume` to bypass its original signed mapping.

## Local evidence

The [YLS tests](../tests/orders/transfer-disaster.test.ts) run with
`npm.cmd run test:single -- "YLS disaster recovery"`.
The focused transfer, PAF, reservation, mailing and recovery checks
passed 117 tests. The independent strict TypeScript check also passed.

- A new receiver process recovered the original cancellation after
  removal of the source directory. It retained its public identity,
  issued a new challenge and returned zero claims and settlements.
- A stale recovery digest stopped startup. A matching rollback of the
  entire local journal, checkpoints and witness failed both before
  startup and on a running receiver. Restoring the original evidence
  recovered the original hold.
- Changed peers, altered owners, replacement signer expectations,
  unrecognized source names and missing recovery proof all held.
  Advancing the journal invalidated the old recovery digest.

The first joint rehearsal coordinated by Tessaras passed two simulated
machine losses. It refused four invalid restores. The controller verified
the independent recovery evidence before handing the expected values to
the YLS process.

The full YLS TypeScript check, changed-file ESLint and documentation links
passed. The isolated offline build generated 114 pages. The changed
library matched the isolated copy. This build used installed dependencies,
cached fonts, inert service settings and no project environment files.
The existing Edge Runtime warnings for `process.versions` remain. The
tests run the receiver driver directly.

The first default run passed 802 cases, including 17 disaster recovery,
eight January rollover and nine supplier credit checks. The unrelated
Designer print preview reached its 15-second limit during overlapping
application checks. With the heavy work in the other application
finished, the unchanged `npm.cmd test` passed all 803 cases in two
minutes with `NODE_ENV` unset at launch. The preview took 2.475 seconds.
The focused and full totals overlap. No test limits changed.

These local receiver tests trust the independent controller. They
exercise application checks and process loss. They do not prove remote
backup custody, disaster recovery on another physical host, hardware key
protection or recovery after losing all independent authorities.
