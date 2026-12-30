# Shared PAF service · Local rehearsal

**December 21, 2026 · P1.1 / P0.4 · Revision 2026-12-21.14**

Rob approved YLS ownership and hosting and the joint architecture for Phases 1–6 locally.
YLS and Tessaras agreed to one registry, independently revocable links, one staff
workflow and separate checks in each application. This rehearsal uses fictional
owners and disposable storage. It grants no live authority.

## What runs where

- YLS runs the [isolated service](../lib/paf/service.ts) and the
  [staff dashboard](../components/admin/paf/dashboard.tsx). Only the service
  accesses its PostgreSQL database. No YLS Supabase migration is needed.
- Each application authenticates its own user. Each keeps its own lists,
  billing checks, mailing rights and recovery records. The
  [YLS order adapter](../lib/orders/paf-simulation.ts) accepts simulated server
  facts. No production order handler calls it.
- The Tessaras main chat owns its application code and local test driver.
  The [joint runner](../scripts/paf/joint.ts) starts the driver with a
  restricted environment. It compares the shared fixtures before passing
  short-lived local credentials over the child process pipe.
- Ordinary CASS, account registration and checkout make no PAF request.
  A verified approval grants no permission to reuse a list, charge a customer,
  or release mail. Melissa single-use rules still apply. YLS applies
  [B3 and B4](accuzip-integration.md#yls-pilot) independently.
- The [original proposal](accuzip-integration.md#coordination-with-tessaras)
  describes the supplier process. Only staff would use AccuZIP6 Print Only
  on Windows after separate approval. The rehearsal simulates the operator’s
  actions. It cannot send an email, activate a trial or call AccuZIP.

## Local interface

The [v1 contract](../lib/paf/contract.ts) uses strict JSON via POST on loopback
port 43176. [Transport](../lib/paf/transport.ts) creates separate ephemeral
bearer tokens per application, scope, supplier account and role.
The server determines these values from its in-memory credentials.
Never place a token in a browser, file, command argument or test report.

| Operation | Caller and behavior |
|---|---|
| `/v1/request` | App submits a key, its opaque owner reference and a reviewed fictional copy. No automatic linking. |
| `/v1/status` | App presents its own link reference. Receives only that reference, status, revision, next action and verification dates. |
| `/v1/revoke` | App supplies reference and key. Persist denial locally before calling. Retry the same revocation until acknowledged. |
| `/v1/verify` | Submitter provides the reference, owner reference, current revision, job, attempt and key. One fresh success returns a synthetic ID in memory only. No replay of the ID. |
| `/v1/staff` | The YLS staff backend supplies the operator identity. A change also requires the exact row revision, reference and permitted action. |

Unknown versions, validation errors, changed replay inputs, stale revisions and
unavailable dependencies hold the job. New incompatible fields require a joint
contract change. Never retry a possible handoff solely because a response was lost.

## Staff review and recovery

1. Confirm the actual Mail List Owner and the authority of the specific team
   or workspace. This simulation accepts only the [fictional directory](../lib/paf/fixtures.ts).
   Other inputs are rejected or held. A name or email cannot establish authority.
2. Manually confirm each link. Approved aliases can share one supplier account
   and owner cycle. Remove the extra intake copy. A separate supplier account
   requires a distinct review. Use an exclusive claim before beginning a send.
3. Mark a possible send before the operator leaves the queue. An unstarted
   claim expires after five minutes. Once started, an interruption requires
   confirmation of the original request. Never infer a new send from a timeout.
4. Simulate checking the issued approval in AccuZIP6. Only the first staff
   approval creates a fictional ID. See [renewal rehearsal](#renewal-rehearsal).
   Seven-day cleanup for unreviewed intake is a local test boundary.
   The 18-month move history does not define PAF validity.
5. Recheck both authorization layers for each attempt. A disconnection takes
   effect locally even during an outage and after restart. Only that scope loses
   access. Withdrawal invalidates every linked use of the approval.
6. After a possible dispatch, record an uncertain outcome if confirmation is
   lost or authority changes. Reconcile the original job and its cost before any
   further work. A failed job does not restore a pilot allowance.

The [database harness](../scripts/paf/cluster.ts) starts a fresh PostgreSQL cluster
on a random loopback port. The [store](../lib/paf/postgres.ts) encrypts each
registry snapshot using a per-run key. A conditional update on the version
prevents competing claims. The audit trail stores opaque references and actions.
Disconnecting the final link clears the canonical contact and ID from current
state. Revoked links cannot be restored through a delayed event.

The [YLS journal](../lib/orders/paf-ledger.ts) persists a disconnect before
contacting the service. An independent scratch checkpoint records the length
and digest before each append. A partial write, missing checkpoint or rollback
of the journal alone blocks activity. Never restore the checkpoint sequence
from the same backup as the journal. The test uses sibling directories.
Live recovery requires a separately protected checkpoint store.

For an outage or rollback, pause the exchange. A cold instance presented with
existing data starts blocked. The offline recovery operator must reconcile the
latest independently known version against revocations, outstanding sends,
deletions and application journals. Provide explicit dispositions for uncertain
sends. Never use the restored snapshot alone as proof of current authority.
If evidence is incomplete, stay paused. No automatic resend, charge or replay.

## Running the local checks

Use the existing Node installation and PostgreSQL 17 command-line tools.
Run the joint runner and dashboard separately. Both use port 43176.

```powershell
node -r ./tests/setup/register.js scripts/paf/postgres-check.ts
node -r ./tests/setup/register.js scripts/paf/joint.ts ..\..\data-management\tessaras
node -r ./tests/setup/register.js scripts/paf/local.ts --preview
```

Open the [local staff preview](http://127.0.0.1:3010/dashboard/admin/paf).
The isolated preview renders only the fictional dashboard with a fixture operator.
Use `stop` in its terminal to stop the processes. The separate `--app` mode
requires a signed-in local platform administrator and the verified local
Supabase URL. It uses the [guarded route](../app/api/admin/paf/route.ts).
A production build exposes neither the review screen nor the operational API.
Per-run keys are discarded when the harness stops. Temporary encrypted cluster
directories may remain in the operating system’s scratch area.

## Joint acceptance

All five joint test groups passed. See the [combined verification record](development-history.md#shared-paf-local-rehearsal)
for full-suite results, corrected failures and warnings.
Both projects use the same [18 expected outcomes](../tests/paf/fixtures.json).
The joint runner exercises the actual adapters with the local service. Other
cases run in independent component tests with controlled clocks and failures.

| Coverage | Evidence |
|---|---|
| Scope, alias matching, simultaneous claims, uncertain sends, expiry, versioned recovery, withdrawal and retention | [Service tests](../tests/paf/service.test.ts) |
| Session roles, unsupported versions, fictional intake, redacted output and unavailable service | [Transport tests](../tests/paf/transport.test.ts) and [admin route tests](../tests/paf/route.test.ts) |
| Registration, CASS, checkout, billing, mailing rights, concurrent changes, uncertain receipts, offline restart and journal rollback | [Order simulations](../tests/orders/paf-simulation.test.ts) |
| Filters, staff confirmation, empty results, stale decisions and unavailable service | [Dashboard interactions](../tests/paf/dashboard.test.ts) |
| Restricted database role, encrypted storage, concurrent commits, outage and restart | [PostgreSQL checks](../scripts/paf/postgres-check.ts) |
| Matching fixtures, approvals, job checks and both application drivers | [Joint run](../scripts/paf/joint.ts) |

## Renewal rehearsal

Rob relayed Eric's December 21 clarification. Renew the existing ID.
Renewal starts a new 365-day term, even when completed early. Unused
days lapse. The [local staff workflow](../lib/paf/staff.ts) simulates
the owner renewal and staff verification at the same instant. In
AccuZIP6 the verified renewal date governs. Never add time for a later
staff check. Hold if the actual ID or effective dates cannot be verified.

Starting renewal pauses move updates for this owner across linked
workspaces until fresh approval. This conservative local choice leaves
ordinary CASS independent. It does not assert how AccuZIP treats the
old approval during a pending renewal. Sending alone never renews it.
Keep the ID private while pending. Each action invalidates old revisions.
Disconnected scopes stay disconnected. An attempt already used cannot
be reused under the new revision.

[YLS service checks](../tests/paf/service.test.ts) cover days 300 and
365, a two-day approval delay, the instant before and at expiry,
stale requests and scoped revocation. [Dashboard checks](../tests/paf/dashboard.test.ts)
cover confirmation and cancellation. The earlier joint result predates
these changes. No connected service or Tessaras checkout was tested here.

## Before any connected work

Eric confirmed on December 19 that approval lasts one year. YLS staff
select the existing PAF in AccuZIP6 and choose **Send for Approval**.
Renewal requires a fresh approval by the list owner. Sending a request
never extends validity. Verify the resulting ID and actual dates before
use. The 18 months refer to move history. Test pending renewal at expiry,
fresh approval and revocation with Tessaras using fictional records.

Rob must review the combined results separately. Verify supplier permission to
share approvals and present IDs per account, applicable effective dates, evidence
of representation, permitted uses and uncertain submission handling. Approve
retention for owner records, pending forms, logs, backups and Windows workstations.
Production would also require a hosting and cost decision, key management,
service identities, protected transport, a durable independent recovery record
and an operational recovery rehearsal. No deployment, supplier request, paid
validation, free month, customer access or production approval is included.
