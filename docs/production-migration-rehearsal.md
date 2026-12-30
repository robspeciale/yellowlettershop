# Production migration rehearsal for Yellow Letter Shop

G6 engineering verification and G7 deployment recovery · December 28, 2026 · Local Phases 1 and 2 and follow-up profile correction

**The local profile correction passed. Hosted changes remain on hold.** The original rehearsal reproduced a cross-account read from customer-editable metadata. The seven original changes did not address it. The follow-up rehearsal reproduced the same defect, then observed zero unrelated profiles after the standalone fix. These checks used fictional accounts and do not establish what happened on the hosted system.

## Progress and decision

- [x] Reconcile the original 46 local files with the 38 hosted records observed for YLS-1.
- [x] Require a verified project, exact phase list and matching plan fingerprint. Remove implicit apply and blanket history repair.
- [x] Recreate the relevant public schema from local files and verified metadata with synthetic rows.
- [x] Rehearse three upgrade groups, failure, interruption, privilege boundaries, local restore and repeat upgrade.
- [x] Add a standalone profile policy and test it before the other upgrades, after failures and after recovery.
- [ ] Verify existing privileged assignments and hosted recovery prerequisites before a release proposal.
- [ ] Obtain separate approval before any hosted migration, Git operation or deployment.

The shared checkout checklist remains with P0.5. This report records the scoped rehearsal only. The pilot stays closed.

## Reconciliation

The target is YLS-1, project `lmtpfgfulkynrktdkgpu`. The regular local ledger has 42 entries, including the four Phase 3 files. It was left unchanged. The hosted inspection matched 34 records by version and name only. Those rows have no stored SQL, so historical execution cannot be proven from them. Never replay or stamp over the baseline.

The [manifest](../scripts/migrations/yls-manifest.json) pins the full local inventory with SHA-256 after converting CRLF to LF and trimming outer whitespace. Four August records have different hosted versions. Three stored statements match directly. For the fourth, only explanatory comments differ. Both specific digests are pinned. The runner never accepts a match by name alone or ignores arbitrary comment changes.

| File version | Hosted version | Name |
| --- | --- | --- |
| 20260801000000 | 20260802231511 | orders_refund_columns |
| 20260801010000 | 20260802231556 | order_dispatches |
| 20260801020000 | 20260802231636 | dispatch_uniqueness_and_payment_status |
| 20260803000000 | 20260803192236 | vendor_status_callbacks |

The profile correction brought the December 28 inventory to 47 files, nine beyond the historical snapshot. On December 29 the [upload revision check](development-history.md#verified-upload-publication) brought it to 48, ten beyond that same snapshot. The pending checkout proposal brings this to 49, eleven beyond the snapshot. The new plan fingerprint invalidates older selections. The planner still selects only the profile correction first. No fresh hosted inspection or change was made.

| Future phase | Explicit versions in order | Rehearsal |
| --- | --- | --- |
| Profile correction | 20261228191426 | Independent review before the four checkout and payment changes. |
| 3 | 20261213042809, 20261214173805, 20261214180733, 20261215190229 | Checkout privacy, payment and refund records, validation receipts, charge binding. Four in one transaction. |
| 4 | 20261215062508, 20261215062702 | Mailing exclusions and list permissions. Two in one transaction. |
| 5 | 20261228180819 | Checkout review records. The main application's end-to-end signoff remains separate. |
| 6 | 20261227203914 | Deferred. Simulation-only payment assumptions and independent checkpoint requirements remain. Excluded from upgrade execution. |
| 6 | 20261229155853 | Deferred. Test the upload guard with the installed policies, team membership and PostgREST before considering a separate rollout. No upgrade group includes it. |
| 6 | 20261229185816 | Deferred. The pending checkout references require the exact draft and approval schema. Review interrupted closure, retention and legacy recovery before a separate rollout. No upgrade group includes this change. |

The December 29 inventory check covers three deferred files with simulated history. The separate [checkout reservation](../tests/orders/README.md#verify-the-checkout-reservation) and upload exercises use disposable PostgreSQL 17. The earlier 47-file installer and eight-change upgrade results below apply to their original revisions. Repeat the entire installation and restore before a release.

The [hosted command](../scripts/apply-prod-migrations.mjs) now permits only a single read-only history query on the designated project. The [workflow](../.github/workflows/db-migrate-prod.yml) is manual, main-only and inspection-only in this working copy. No hosted workflow ran. Do not merge migration files under the old automatic workflow. The actual main branch, environment reviewers, project secret binding, hosted transaction transport and backup availability need verification before a release.

## Profile correction and repeat rehearsal

The [profile migration](../supabase/migrations/20261228191426_protect_profile_access.sql) replaces the known hosted and fresh-install policies in one transaction. It stops for unexpected policies. Owners can read and edit their own permitted fields. Customers cannot grant themselves a role, change the profile owner, change their account status, set team or payment links, or delete the protected record. An indexed lookup in a private schema checks the caller's current active platform role. Team authority and token metadata grant no additional access. See [Supabase's guidance on authorization and private functions](https://supabase.com/docs/guides/database/postgres/row-level-security) and [PostgreSQL column privileges](https://www.postgresql.org/docs/17/sql-revoke.html).

The [profile assertions](../supabase/tests/profile_access.sql) covered anonymous access, a missing profile, safe self-creation, ordinary edits, attempted privileged writes, team owners, team admins, team members and both platform roles. Active admins and super admins could read other profiles without direct cross-user writes. Suspension or removal of the role stopped those reads on the next query using unchanged session claims. This verifies database access. Server-side clients bypass these policies. The existing admin route guard checks the stored role, and account suspension enforcement across those routes was outside this correction.

- The historical fixture exposed one unrelated profile. A failed privacy receipt restored the original policies and ledger. An extra unrecognized policy stopped the migration.
- After the standalone correction the same check exposed zero unrelated profiles. Attempts to repeat the same plan were blocked. Failed payment upgrades left the fix intact.
- The installer passed all 47 migrations and 18 SQL assertion files in an isolated fresh database. Its rollback check passed. The separate upgrade rehearsal applied eight changes to the 38-record snapshot, with the batch change deferred.
- Restoring a pre-fix snapshot also restored the defect. Keep older backups isolated until the correction and access tests pass. The rehearsal repaired the restored database before later upgrades and confirmed matching schema and history.
- The focused runner, earlier preview timeout case and 20 related access, admin, team and payment tests passed. Changed JavaScript files passed lint. The previous full-suite result below predates this SQL and tooling change. No application code or generated API types changed.

## Original reconciliation and recovery evidence

The [planner](../scripts/migrations/yls-plan.mjs) matched the captured history offline. The test transport executes the approved group in a single transaction, including its receipts. The first pinned checkout script's outer transaction is removed inside that group only. The runner locks and rechecks the history before any changes. It rejects incomplete baselines, partial groups, changed SQL, duplicate records, unknown files, stale selections and out-of-order operations. It reads the ledger after a lost response and never retries automatically. A plan fingerprint identifies a proposed change. It does not grant approval.

Focused Mocha, full TypeScript checking without incremental output, changed-file ESLint and workflow YAML checks passed. An in-memory inventory test changed, removed, renamed, added and duplicated files. All five variations stopped before a connection. The hosted command was tested using simulated responses only. No application build was needed for these command-line and test changes.

The full application suite recorded 1,274 passes and one designer preview timeout. The same preview test passed in 14.113 seconds on a focused rerun with its original 15-second limit. The migration test also passed on that rerun. The complete suite was not rerun. No preview or checkout code changed for this work.

The [rehearsal](../tests/migrations/rehearse-yls.mjs) used a network-isolated PostgreSQL 17.6 container. It used local platform definitions, reconstructed the first 38 files and applied a [fixture](../tests/migrations/hosted-baseline.sql) for documented differences. Empty storage and two fictional customer accounts supplied the test data. Setup initially failed on active background connections, GraphQL dependencies in a schema-only copy and database ownership. The final test starts the temporary instance without background workers and copies the empty database with the correct owner. It also models hosted pricing row security and qualifies Auth references consistently.

The [metadata comparison](../tests/migrations/schema-metadata.sql) matched all nine measured groups. They cover 49 tables with row security flags, 597 columns, 49 table grant sets, 59 policies, 11 triggers, 29 application functions, 172 constraints, 160 indexes and five enums. This is a comparison of selected definitions. It excludes the platform helper `rls_auto_enable()`, extension internals, live Auth and Storage services, function privileges outside the assertions, production data and load. No customer rows, credentials or hosted SQL bodies were copied into fixtures.

| Case | Verified local result |
| --- | --- |
| Duplicate payment reference | First change stopped. Original schema, history and list count survived. |
| Failure recording the last receipt of four | All four changes and the list recount rolled back. |
| History changed after planning | Transaction refused the stale plan. |
| Lost confirmation after commit | All four receipts were present. Reuse of the old selection was blocked. |
| Seven existing SQL assertion files | Checkout isolation, payments, validation, charge binding, exclusions, list grants and checkout reviews passed. |
| Customer access | Owner kept the order. Another customer could not read it. Normal customer claims exposed no other profile. The role write guard blocked profile changes to admin. |
| Original profile read boundary | **Failed before the new correction.** One unrelated profile was visible with a role in user-editable metadata before upgrade, after Phase 3, after Phase 5 and after restore and reapplication. |
| Local recovery | A pre-upgrade database snapshot restored the original ledger and list count. Reapplication produced identical measured schema, history and preserved synthetic records. The test container was removed. |

**Next review.** The previous hosted policy allowed broad self-edits. Confirm all existing platform admin and super admin assignments against an independent, approved staff list before trusting stored roles. Verify grant, policy and function ownership, including the absence of unexpected privileges or unsupported profile writers. No change here rewrites existing roles. Stop if an assignment is unexplained. Review the standalone correction separately from Phase 3.

## Reproduction and recovery

Run from the repository root on Windows with local Docker Desktop and the existing YLS stack. The rehearsal reads only the platform definitions it needs. It does not start the regular stack, pull images or use a hosted connection.

```powershell
node tests/migrations/yls-runner.mjs
node tests/migrations/rehearse-yls.mjs
```

The rehearsal requires the historical failure to reproduce and then requires zero unrelated profiles after the correction. It stops on unexpected results. Run `pwsh.exe -NoProfile -File tests/orders/phase0-install.ps1` for the separate fresh-install check. The local snapshot test does not prove that hosted backups or stored PDFs can be restored.

Before a production proposal, refresh the read-only history and schema comparison. Confirm a restorable database backup, separate storage protection, released application compatibility, exact reviewed files, a maintenance window, access controls and Rob's written approval for that phase. The local changes do not provide a hosted write path. Verify that the future transport supports the transaction as rehearsed.

On any unexpected response, stop further work. Check the ledger and actual schema, permissions, data counts and receipts before deciding whether a retry is safe. Never delete or forge history. After a committed change, prefer a reviewed correction. Restore only with explicit approval and a plan for writes since the backup.
