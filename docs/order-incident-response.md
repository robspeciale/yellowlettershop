# Order incident response

**P0.1–P0.3 / P0.8 / P0.9c / B9 / G5 · December 29, 2026 · Local rehearsal**

Rob Speciale owns payment and printer incidents. Kim is the designated backup for investigation and escalation.
The [pilot policy](../dev-docs/pilot-policy.md) keeps customer access closed. Assignment alone does not confirm coverage or grant account permissions.

The [order review report](../scripts/order-review.sql) reads records. It sends no alerts and changes no orders. Run it only in the approved environment.

## First response

1. Pause the affected order immediately for an urgent issue. Preserve its payment, proof, recipient and printer records.
2. Record the detection time and time zone. The report’s `since` value can be the order creation time.
3. Rob must acknowledge within 15 minutes. Kim takes over if Rob is unavailable or has not acknowledged by then.
4. Escalate unresolved cases 30 minutes after detection. Never restart the clock at handoff. Record any coverage gap and keep the hold.
5. Respond to a routine delay within four business hours. Use the urgent deadline if the same order has an urgent finding.
6. Confirm who owns each open case before handing it over. Record the next check time.

## Backup drill

Agree on staffed hours, time zone, alert channel and absence coverage. Keep intake closed outside confirmed coverage.
Use the [local exercise](../dev-docs/redstone-proof-review.md#local-exercise) with fictional data. The preview sends no alerts.

1. Simulate an unconfirmed capture on YLS-1039. Record detection and pause the order immediately.
2. Simulate a missed acknowledgment. Have Kim inspect the order and payment summaries at `/dashboard/pilot-incidents`.
3. Acknowledge the case, record the next check and escalate to Rob. Record both deadlines and actual response times.
4. Verify the hold and history on Rob’s dashboard. Keep the hold if Rob cannot respond.
5. Verify delivery separately under explicit authorization before relying on live coverage.

The backup may inspect incident summaries, place a hold, acknowledge, add a note and escalate.
The backup cannot clear a hold, capture or refund money, approve proofs, release or resubmit jobs, change settings or send messages.
The local server checks the confirmed account against `YLS_PILOT_BACKUP_EMAIL`. Keep this contact in the private local environment.
No invitation, account change or delivery follows from saving it. A recorded escalation is not proof of delivery.

## Manual review queue

Use a private support record for each case. Keep case data out of Git, email drafts and screenshots. Link related findings to the same case.

| Field | What to record |
|---|---|
| Case | Internal reference, environment, category, order revision and report finding |
| Timing | Detection, acknowledgment, escalation deadline, actual escalation and next check, with time zones |
| Responsibility | Responder, backup, handoff acknowledgment and current status |
| Evidence | Restricted links to the original receipt, approval, charge, dispatch and notice history as applicable |
| Resolution | Verified outcome, authorization for any action, action taken, customer update and closure time |

| Category | First checks | Before closing |
|---|---|---|
| Payment or dispute | Match account, mode, owner, order, attempt, quote, currency, amount and charge. Check pending operations and provider events. | Confirm the existing outcome and reconcile each operation once. Preserve dispute evidence and deadlines. Never collect again to fix a missing receipt. |
| Hold or missing proof | Compare the order and attempt deadlines with the original authorization. Check the approved file digest. | Approval and new capture stop four hours before expiry. The one-hour warning is for internal review. Confirm any earlier capture before considering another action. |
| Validation or import | Check the original job, receipt, source columns, active row count and exclusions. | Resolve the first request before retry. A changed address or quantity needs a new review. Keep partial lists unavailable. |
| Printer or reprint | Match the supplier, job, approved files, revision, quantity and acceptance. Check late opt-outs. | Confirm the first job’s disposition. Require approval for a replacement. A refund does not stop an existing print job. |
| Tracking or notification | Match the dispatch and latest confirmed correction. Check the prior delivery receipt. | Preserve the verified tracking value. Resolve uncertain delivery before resending. |

## Interrupted checkout and proof approval

Keep the order paused. Link all findings to one private case and use the earliest detection time. Follow the [first response deadlines](#first-response). A fresh report, a restored link or a new shift never restarts those deadlines. In this rehearsal, use only fictional receipts. The report cannot verify a provider outcome, PDF contents or notice delivery.

1. **Find the original order.** `checkout_unlinked` identifies the checkout attempt. `payment_match_unknown` identifies an order. Check for an interrupted save between them. Confirm the owner, original active draft and revision, checkout review, order, account mode, quote, currency, amount, intent, charge and unexpired hold. Never create a new order, hold or printer job to replace a missing link.
2. **Restore only the original association.** The signed-in owner may explicitly select **Restore checkout link** if the original submitted order and unused, unassigned attempt match. The action can close only the matching draft revision. If confirmation is lost, refresh the existing order and check its association. A changed draft, previous decision, published proof, conflicting link, missing receipt or expired hold needs staff review. Restoring a link neither approves the proof nor extends the deadline.
3. **Check the proof separately.** `proof_missing` includes a missing or conflicting private reference. Verify rendering, private file bytes, the owner and revision on the published reference, and the customer notice separately. Resume only the missing step on the same order after checks pass. Preserve approved bytes. Verify an uncertain notice before any separately authorized resend.
4. **Use the original deadline.** `proof_publication_stalled` flags an unpublished proof during the final hour before cutoff or after cutoff while the hold is still active. It cannot identify which step failed. At five hours remaining, `proof_cutoff_soon` starts an internal warning. At exactly four hours remaining, stop new approval and capture. Keep proof access available. A missing or mismatched deadline also blocks approval and capture. A verified unused hold may still be released without a PDF. An expired deadline alone cannot prove a release.

For `payment_decision_unresolved`, check the related order finding below. A disputed payment, uncertain result or inconsistent record requires staff review. Keep printing and handoff blocked throughout.

| Finding | What staff must verify |
|---|---|
| `capture_decision_incomplete`, `decision_missing` or `release_conflict` | Match the owner, original decision, timestamps, proof revision and payment. A decision and its timestamp must be present together. Never clear or replace a decision, backfill approval, charge or release to resolve a conflict. |
| `capture_confirmation_pending` | The recorded reservation preceded or coincided with the owner’s approval. Both preceded cutoff. Verify the exact original payment result and any refund or dispute. Reconcile a confirmed capture once, preserving its original date. Never retry an uncertain charge. |
| `release_pending` | Check the original cancellation. If already canceled, reconcile the existing result. If the original uncaptured authorization is still open and the decision still matches, the owner can retry that same release. Never start a different transaction. |

For `paid_without_approval` or `paid_without_acceptance`, preserve the payment receipt and verify each missing approval or printer receipt independently. A confirmed charge alone never authorizes handoff.

## Customer notice review

The private report uses the order ID for confirmation, proof and payment notices. Follow the [urgent response deadlines](#first-response). Keep the first detection time when the notice changes state. The report only reads the current record. **Manual review never authorizes a send.** Never resend a notice or repeat an order, proof publication, payment or printer request to fill a gap.

| Finding | Staff action |
|---|---|
| `customer_confirmation_pending`, `customer_proof_pending` or `customer_payment_pending` | The order, proof or processing step saved a pending notice. Check the latest record for a claim or result. Preserve the original card deadline. |
| `customer_confirmation_review`, `customer_proof_review` or `customer_payment_review` | A claim may still be in progress, or the result may be missing, stale or inconsistent. Check the order owner, stage, timestamps and original receipt in the private case. Keep uncertain results on hold. |
| `customer_notice_invalid` | The revision or notice record is missing or malformed. Preserve the record and investigate its source. Never replace it with an empty history. |

1. Confirm each saved step independently. Check submission for the order confirmation and the exact private PDF and revision for the proof notice. A capture recorded while the order is still submitted needs separate payment reconciliation. The payment notice belongs to the saved transition to processing. A missing entry never establishes that anyone should have sent a message.
2. Treat `sending` as uncertain after interruption. A request may have reached the provider before the result was saved. Keep `review` open until the original evidence is reconciled. `accepted` records provider acceptance only. Verify delivery separately under explicit approval.
3. Check all other alerts even after a notice alert clears. A notice cannot satisfy proof approval, payment, printer acceptance or release requirements. An older order with neither notice marker has unverified delivery history. Once an order has markers, check missing earlier notices as well.

The revision changes on each saved notice transition. One snapshot cannot establish previous revisions or detect a complete rollback to another internally consistent record. Keep addresses, provider responses and private references out of the report and shared notes. No scheduler, automatic retry or new communication channel is part of this check.

## Historical test payments

Use the [December reconciliation](development-history.md#historical-payment-and-validation-reconciliation) for the original nine.
Keep provider status, local status, ownership and permission to fulfill separate.

1. Preserve the original records. Do not run the payment webhook handler, recovery service or printer retry to investigate an old reference.
2. If Stripe reports zero captured and a linked `expired_uncaptured_charge`, record an expired hold in the review. Never issue another refund for that release.
3. An open test hold requires verification after its recorded deadline. Get approval for the exact read first. A deadline alone cannot prove cancellation.
4. Keep missing provider references and missing ownership links in review. A timestamp, matching amount or test label cannot establish a customer link.
5. Require separate approval for any historical correction. Keep old test payments out of customer revenue and fulfillment.

## Missing validation receipts

The `validation_receipt_missing` reference is the local validation job ID. A completed result can predate the private receipt table.

1. Pause new checks for the affected selection. Preserve the original job, owner, list version and submitted count.
2. Compare the supplier job log with the original upload time, record count, download and invoice. Check separately for credits and adjustments.
3. Match the supplier reference to the same owner, local job and selection fingerprint. A matching count alone is insufficient.
4. If an older job lacks a fingerprint, document the original evidence and obtain approval before recording a resolution.
5. Keep uncertain charges open. Never re-upload the list or download results to determine whether the earlier request cost money.

The report excludes skipped checks and cached single-address results. It cannot detect an upload made outside YLS. Reconcile those attempts separately.

The [December billing review](development-history.md#accuzip-billing-findings) covers two local jobs and a separate direct test.
Use the correct API account and period. Include both charged and uncharged entries. Reconcile the two four-address attempts separately.
If the statement omits an attempt, obtain supplier confirmation before closing it. A missing portal entry is insufficient evidence of a waiver.

## Shipment records

Use the order ID for `dispatch_missing` and `dispatch_ambiguous`. Use the dispatch ID for `dispatch_timeline_mismatch`.

1. Pause the order. Check the original supplier receipt, printer identity, assigned job and approved revision.
2. If the newest records share a millisecond, ask for evidence of the actual sequence. Never choose by record ID.
3. Confirm the handoff, shipment and any delivery in that order. Equal shipment and delivery times can be valid.
4. Recheck the order, campaign and any previous customer notice after an authorized correction. Keep conflicting records in review.

The report can show several findings for one order. A missing or ambiguous handoff cannot confirm printer acceptance. Do not resend the job.

The local app has no qualified production receipt source. Keep historical claims on hold. Match the proof, capture, written decision, portal decision, production release and current job independently. An accepted proof file, a package flag, an order status or a webhook alone cannot establish a mailing.

A partial update may advance only the missing step after independent verification. Compare order and dispatch timestamps, the whole tracking pair and the current correction reference. Preserve the previous notice when tracking changes. If delivery of the notice is uncertain, verify the original receipt before considering any separately authorized action. Never repeat a submission or notification to test whether it worked.

See the [fictional interruption and recovery checks](../tests/orders/README.md#check-shipment-evidence). The incident report and a local simulation cannot certify a supplier decision.

## Staff order checks

The staff list filters by the original status. Check the badge and the current dispatch separately. A missing owner profile, incomplete search or unavailable amount does not prove an order or payment is missing. Verify the original record before considering any replacement. The account page shows a total count and up to 20 recent orders. Its payment records cover only those recent orders. Use the original order to verify each capture and refund.

1. Treat `paid_without_acceptance`, `campaign_without_mail_evidence` and `dispatch_production_unverified` as missing independent evidence. Match the original job, proof revision, approvals and release. Link related findings to the same case. Local status and dates alone cannot clear it.
2. Investigate each `dispatch_prior_unresolved` and `dispatch_review_hold`. Confirm that previous attempts stopped while preparing files, before any printer handoff. The order views stop for review when they see more than 20 attempts. The SQL report checks every earlier attempt. Never resend to fill in a missing receipt.
3. When a refund is reserved, pending or interrupted, keep the order on hold. Match the exact original operation, order, charge, amount, currency and provider receipt. Compare all confirmed refunds with the balance in the order. Reconcile an uncertain result independently before another attempt. Retain overlapping reservations until reviewed. Never create a new reference to retry an unresolved operation. A confirmed failure or cancellation closes that refund attempt. Before another action, verify the current balance and any printer work separately. Never infer that printing was canceled.
4. Hiding or refreshing a screen does not resolve an alert. Do not repeat an uncertain account change, credit adjustment, notice or printer action. Confirm the original result and record the evidence in the private case.

Pause urgent cases immediately. Acknowledge within 15 minutes and escalate at 30 minutes. See the [staff history and incident checks](../tests/orders/README.md#check-staff-order-history).

## Customer message for review

Use only confirmed facts. Check the recipient and obtain authorization before sending. Replace the bracketed text.

> Hi [first name],
>
> We’re reviewing [brief description of the issue] for order [customer order number]. Please do not submit another order while we check it.
>
> [Confirmed payment or printing status, if available.] We’ll update you by [date, time and time zone].
>
> [Required customer action, if any. Use the signed-in order page for private details.]

## Rehearsal check

Use synthetic cases. Verify the intended responder receives the alert. Record acknowledgment and handoff times separately from SQL execution time.
Check that repeated findings preserve the first detection time. Confirm that a restored case appears only once and generates no duplicate action.
Keep the [release checks](../ylsbrain/knowledge/roadmap.md#g5-operations-support-and-capacity) open until delivery and human response have evidence.
