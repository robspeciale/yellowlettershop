# Disaster recovery for fictional validation transfers

**December 20, 2026 · P0.4 / B3 / B4 / P1.7 · Local simulation only**

This checklist covers the server rehearsal while the separate YLS session
maintains the active financial reconciliation checklist. No supplier access,
trial, customer data, credentials, payment operation, deployment or pilot.

- [x] Stop the receiver process completely. Reopen its existing ledger
  and original fictional mapping with a new one-use challenge.
- [x] Reject a missing, wrong or damaged signing key and require the
  original encrypted key and independent unlock material to recover.
- [x] Reject an older ledger, including its matching checkpoints. Restore
  the independently witnessed head before any operation.
- [x] Verify late receipt recovery without repeated work in both apps.
- [x] Run the focused checks, default suite, type checks, lint and build.

**Recovery.** Preserve the original evidence. On uncertainty keep all
claims held. A backup timestamp or a missing file never proves non-use.

## How to repeat the local exercise

Run the [disaster tests](../tests/orders/transfer-disaster.test.ts) with
`npm.cmd run test:single -- "YLS disaster recovery"` from YLS.
The checks create isolated temporary folders and restore the caller's
environment. The subprocess exercise uses the [JSON-lines receiver](../scripts/reconcile-validation.ts)
with the existing [validation transfer protocol](./validation-transfers.md).

1. Use a fresh private temporary directory named `yls-dr-` plus six random
   alphanumeric characters. Set the receiver's test environment and
   temporary path to this directory. Its initial frame includes
   `cold: "create"`, the fictional mapping and the sender's public key.
   Only an empty exercise or a preexisting runtime compile cache is accepted.
2. Stop the process. Maintain three independent restore sets.
   Restore the journal and its sibling `.checkpoints` together. Keep
   `keys/signer.p8` separate. Preserve the independent `witness` folder,
   including its unlock material, signed authority and transfer binding.
   The witness has an exclusive sequence of event digests. It advances
   before each checkpoint and event. A torn write keeps the job on hold.
3. Reopen the same private exercise with `cold: "resume"` and the original
   identity and mapping. Supply `now` for a fictional clock. The
   [authority](../lib/orders/transfer-disaster.ts) restores the encrypted
   Ed25519 key and the original job reference. The
   [journal](../lib/orders/paf-ledger.ts) checks each digest, sequence
   and scope before reporting counters. Check the original public key
   and use a new challenge. A late status request can recover evidence
   after the mailing deadline. The deadline still blocks new work.
4. On a failed restore, the receiver returns `{"ok":false}`. Preserve all
   evidence and restore the original missing or inconsistent material.
   Do not issue a replacement key, recreate a checkpoint, replay a claim
   or start a second job. If the evidence cannot be recovered, keep the
   original transfer held for review.

## Verification

The focused recovery, transfer, PAF, billing and mailing checks passed
113 cases. A separate test passed for a lost transfer reference during
operation and restart. The first recovery run uncovered a problem
preparing a new challenge after the mailing deadline. Historical reads
now work without authorizing progress. A subsequent 15-second timeout
in an ordinary billing test led to scoping the additional disk checks
to the cold rehearsal. The existing timeout and original checks remain.

Application TypeScript, a separate strict check including the new tests
and ESLint for all four changed TypeScript files passed.
The isolated application build generated 114 pages. Windows initially
denied the local dependency link. The approved repeat used the installed
packages, cached font data, inert service settings and no project
environment files. Both changed libraries matched the isolated copy.
The existing Edge Runtime warnings for `process.versions` remain.
The build excludes the test driver. The process tests exercise it directly.

The first full YLS run passed 790 tests. The unrelated Designer print
preview reached its 15-second limit during overlapping checks. With
the other YLS checks finished, `npm.cmd test` passed 791 tests in three
minutes with `NODE_ENV` unset at launch. The same preview test passed
unchanged in 3.98 seconds. The full total includes all 14 disaster
recovery tests and eight January rollover tests. The totals overlap.

The first joint run coordinated from Tessaras passed in 403 seconds.
Both applications stopped. Missing and replacement signing keys held
on both sides. An older YLS journal with its matching checkpoints
also held. Correct recovery preserved one YLS settlement and zero
Tessaras settlements for the original fictional transfer.

## Boundaries

See the [replacement machine exercise](./validation-machine-loss.md)
for the separate case where the original temporary directory is gone.

The extra witness is specific to the cold rehearsal. Ordinary in-process
simulations retain their existing journal and checkpoint guards.
The rehearsal separates the three restore sets within one disposable
directory. It assumes the witness remains independently available and
current. A simultaneous rollback of every copy, loss of the entire host
or a compromised witness requires independent protected infrastructure.
This test does not establish recoverability under those conditions.
No private key, wrapping material or recipient data belongs in a test
report, process command line or protocol message.
