# Duplicate address validation prevention

**December 20, 2026 · P0.4, B3, B4 and P1 · Local simulation only.**

- [x] Check signed fictional Tessaras evidence against the independent
  YLS selection. Reject changed revisions, dates, rights and verdicts.
- [x] Check YLS evidence independently. Hold missing or conflicting
  results. Verify that approved new work excludes every covered address.
- [x] Test checkout, retry and release checks, one-piece limits, a lost
  response, durable replay and zero customer validation fees.
- [x] Check cross-app scenarios, Mocha, typing, lint and the isolated build.
  Record evidence and remaining production requirements.

Keep spending, supplier jobs, customer checkout and the trial disabled.
A failed check holds the draft. A possible prior handoff needs reconciliation
of the original receipt before any further attempt.

## Decisions

The [YLS rehearsal](../lib/orders/mailing-validation.ts) checks server-owned
fictional facts at intake, checkout, retry and release. None of these checks
submits a customer order. Signing a statement grants no spending authority.
An earlier validation fee or a current PAF is never evidence of delivery.

| Evidence | YLS decision |
| --- | --- |
| All current addresses covered by either or both sources | Reuse once per recipient. No supplier claim, charge or credit. One covered recipient can qualify. |
| Independently established uncovered rows | Hold checkout. Require separate approval of just those recipients and the corresponding estimate before a new simulated batch. |
| Only one uncovered address | Hold. Never send covered addresses again to make a batch. No padding. |
| Duplicate destination, changed mapping, disputed result, missing response, revoked grant, incomplete history or unknown cost | Hold for review. Never replace missing proof by starting another job. |

The [signed statement check](../lib/orders/validation-statement.ts) accepts
only the v1 simulation pair, ordinary CASS and customer-owned records.
The test harness supplies a trusted Ed25519 verification key. Every order
check creates a new challenge. The statement binds the link, team, owner,
draft, selection revision, planned mailing time and the complete set of
opaque recipient references and revisions. Even an uncovered recipient
must appear in the signed selection. A separate array covers confirmed
results only. An explicitly empty results array can establish that no
addresses are covered. A missing reply cannot. It carries no contact text.
Require ZIP+4 on every covered result,
an issuance age below one minute and an original result valid through
mailing. YLS caps that age at less than 24 hours under its current local
rule. A shorter expiry wins. These are simulation limits. Supplier terms
and permitted mailing dates still need confirmation.

The approved YLS selection binds the exact local address, suite, postal
extension, revision, purpose and product. The independent linked snapshot
must still match. An address edit followed by local reapproval cannot
reassign the old reference. Only use a [postal key](../lib/orders/postal-key.ts)
to flag possible duplicates. A normalized match never establishes reuse.
Local prior evidence must be an original approved result for that exact
recipient and scope. A conflict with any required source stops the check.

Only an explicit start can claim a fresh batch. It uses the existing
[CASS simulation](../lib/orders/cass-simulation.ts) and the shared
[billing controls](accuzip-integration.md#single-use-billing-reservations).
The journal binds the approved mailing and uncovered subset. Recheck
authority and evidence before each simulated transfer. Preserve the
one-batch draft limit, header-based estimate, loss review, global limits
and unresolved holds. A lost response never frees a slot. A completed
expense cannot replace the separate recipient evidence needed for checkout.
No real customer route, provider client, database or payment system reads
these simulation decisions.

## Local checks

Run the focused tests from YLS with existing dependencies.

```powershell
node node_modules/mocha/bin/mocha.js --no-config --require ./tests/setup/register.js --timeout 15000 --reporter dot tests/orders/validation-statement.test.ts tests/orders/mailing-validation.test.ts tests/orders/billing-reservations.test.ts tests/orders/paf-simulation.test.ts tests/orders/pilot-validation.test.ts tests/lib/orders/accuzip-reuse.test.ts
```

The [one-shot driver](../scripts/verify-validation-reuse.ts) uses the same
verification function as the YLS order rehearsal. In a test process with
`NODE_ENV=test`, call `node -r ./tests/setup/register.js scripts/verify-validation-reuse.ts`.
Send one fictional case or an array as JSON on standard input and close it.
The initiating harness supplies a disposable public key, the signed
statement, a fictional clock and the independently expected context.
Only counts and a decision return. The harness cannot grant fresh approval.
The [YLS tests](../tests/orders/mailing-validation.test.ts) separately
exercise the full server-owned snapshot, approval and journal.

### Evidence from December 20

The Tessaras team ran `tests/unit/validation/reuse-joint.test.ts` in
its own project with the YLS driver above. The first 22 signed cases matched.
Four complete presentations qualified for reuse. One partially covered
selection stayed on hold. Seventeen invalid presentations stayed on hold.
No case approved new spend. Review then found that signing only the
covered subset left the remaining selection unbound. Both simulations
now require the complete mapping as well as the covered subset.

In the repeat, Tessaras verified the revised contract against this driver
as part of its 80-case local PostgreSQL run. All 27 joint cases matched.
Four fully covered selections qualified for reuse. Two selections, one
partly covered and one without coverage, required explicit review of the
uncovered batch. Twenty-one invalid presentations stayed on hold.

The updated YLS working files passed 114 focused Mocha checks on Windows with
Node 24.22.1. They cover one recipient, the pilot maximum, altered
addresses, conflicts, exclusions, grant loss during review, repeated
challenges, the original result clock, native history, header boundaries,
independent PAF limits, interrupted processing and repeated saves.
Three competing local callers produced one reservation. Ten newly
checked recipients in a mixed selection produced one processing claim,
one download claim and one settlement. The same selection qualified
for reuse only after complete recipient evidence was available.

The full application TypeScript check passed. After the selection change,
strict TypeScript and ESLint passed on all six simulation, test and driver
files. A production-mode invocation of the driver returned only a hold.
The isolated Next.js build initially lacked a webhook configuration
placeholder. A repeat with an inert value, local fonts and no environment
files generated 114 pages. Existing Edge Runtime warnings about
`process.versions` remain. This build covered the customer app. It does
not import the new simulation. No YLS customer interface changed.

The first full Mocha run overlapped staff dashboard edits. It passed 725
tests and reported six errors in the separate reconciliation controls.
A clean repeat against the updated working files passed all 730 tests.
No changes to those controls were made for this task. Totals overlap.

**Next check.** Rehearse a late authorization change or delayed receipt
between the two local simulations. Require both systems to keep the
original job on hold when proof or acknowledgment is uncertain.

## Release limits

Use a new test journal only for a new simulation. Preserve the original
journal and its checkpoint across restart or uncertain outcomes. Inspect
the original receipt before any further decision. Loss of either copy
requires investigation. No production approval, trusted partner key
exchange, active customer link, approved data transfer, equivalent
supplier verdict mapping or live provider rights follow from these tests.
Keep the [pilot and provider restrictions](accuzip-integration.md#yls-pilot)
in effect. NCOALink, rented data and unsupported products remain outside
this CASS-only local simulation.
