# 4 x 6 postcard pilot policy

**December 17, 2026 · P0.4 / P0.8 / P0.9c · B3 / B4 / B9 · Revision 2026-12-17.3**

Rob approved these rules for local development. The customer pilot stays closed. The spending authority is **$0**.
Do not start AccuZIP’s free testing month. Do not submit data, buy validation, charge customers, send messages or release orders.

## Owner decisions

1. **Include validation with the supervised mailing.** Charge $0 separately. Issue no validation credit. Keep standalone sales off.
   The old $3 and $8 fees and five-cent mailing credit remain historical comparisons only.
2. **Reuse eligible evidence first.** Match the owner, recipients, address versions, age, selection and applicable rules.
   One eligible result can support one piece. Never request a fresh single check or add dummy rows.
   Allow one approved new batch per draft across all list revisions. Preserve the draft if a fresh check cannot proceed.
3. **Limit the whole exercise.** Stop new batches at five batches or $20 in total reservations, whichever comes first.
   Reject a batch before it exceeds either limit. These limits never authorize spending or trial activation.
4. **Hold exceptions for review.** A missing receipt stops new batches. Match the original check before continuing.
   Keep the original reservation and batch count on failure, cancellation or reconciliation. Record any higher confirmed cost.
   Repeating an identical event costs nothing. A conflicting event needs review. Hold an estimated loss for manual review.
   Reuse consumes no batch or budget. Failure and cancellation create no customer validation charge or credit.
5. **Use limited backup coverage.** Rob Speciale owns payment and printer incidents. Kim is the designated backup.
   Follow the [response guide](../docs/order-incident-response.md#first-response). Verify staffed hours, delivery and handoff before opening the pilot.

## AccuZIP evidence and assumptions

The [December 16 reply](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/1a27fd53390cc58e) confirms that the header counts.
The [earlier pricing email](https://mail.google.com/mail/u/?authuser=rob%40yellowlettershop.com#all/19c2577fb30177fc) supplies the estimates below.
Use one header per file. Count genuine submitted addresses before exclusions. Do not price from the final mailed quantity.

| Genuine addresses for a new batch | Rows with header | Estimated reservation |
| --- | --- | --- |
| 2–198 | 3–199 | $1 |
| 199–999 | 200–1,000 | $4 |
| 1,000 | 1,001 | $6 |

The local exercise stops above 1,000 addresses. These estimates do not verify actual charges, capacity or final margins.
Reconcile the two missing December receipts with supplier records. Confirm current terms and failed-job charges before any spending decision.
The simulator uses the 4 x 6 First Class contribution after print, P&L postage and validation.
It excludes unconfirmed setup costs, processing, support and reprints. A positive estimate gives no release authority.

AccuZIP permits separate sales. Rob has deferred them. Full non-preview downloads count toward the [usage requirement](https://accuzip.com/products/restful-api-for-data-cleansing-and-direct-mail/direct-mail-api/usage-policy/).
Plan for more than half of uploads to qualify. Confirm account compliance before use.
The offered testing month needs a coordinated start. Assume no free jobs. A supplier download window does not authorize customer data retention.

## Local verification and recovery

Use the [fictional proof exercise](redstone-proof-review.md#local-exercise). Open **Validation simulation** under `/dashboard/admin/proofs`.
Only a non-backup `super_admin` can run the preset cases. The server controls the numbers, eligibility and outcomes.

- Simulate H with a missing receipt. Try C. Match H’s receipt. Retry C after reconciliation.
- Run B with 199 addresses. Try its revised list. The revision must use no additional slot.
- Run D and F. The five reservations total $20. A must stop. G can still reuse an eligible result.
- Check the incident desk at `/dashboard/pilot-incidents`. Use only fictional information. No alert leaves the application.

In local development, keep the proof evidence, history and receipts together. Reload after any conflict or interrupted save.
Stop on missing evidence. Never erase records to regain a slot. The isolated browser preview uses temporary memory.
These rehearsals cannot authorize real users, establish supplier receipt or enforce a shared production budget.

## Before real use

The current order flow can reach address checks before product selection. Keep new provider calls disabled.
Bind the owner, eligible product, stable draft, approved selection and cost to a shared reservation before any future upload.
Verify concurrent requests, recovery, receipts and expense reconciliation across servers. Obtain separate approval for data, spending and activation.
Confirm [Redstone’s remaining requirements](redstone-requirements.md#outstanding-supplier-evidence) and staffing independently.
The customer must approve the proof before capture. Confirm successful capture before printer handoff for proof preparation.
Require separate written production approval. Keep automatic approval, customer access and deployment off.
