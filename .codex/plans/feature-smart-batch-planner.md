# Smart Batch Planner development plan

December 22, 2026 · Proposed sequence for P0.0b / B2 / G1 and P0.4–P0.9

## When to build

Finish the active [checklist](../../TASKS.md) first. Schedule the local planner at the next suitable order-readiness step in the [master roadmap](../../ylsbrain/knowledge/roadmap.md). Verify it before offering customer batching. Keep standalone launch work independent where feasible.

Extend the existing [staff simulation](../../docs/yls-batching.md) and [planner](../../lib/orders/batch-planner.ts). Today it pools compatible ready orders together. Add a comparison of alternative groupings and the cost of orders left behind. Start with fictional 4 x 6 orders. Recommendations require staff review. This plan authorizes no production changes.

Rob chose YLS orders and Stripe payment records. Exclude QuickBooks entirely. Defer accountant reports, statements and tax exports until after launch. Keep the order costs, payment checks and reconciliation required to operate safely.

## 1. Separate ready orders from forecasts

- Read YLS order revisions, approval status, validation results, deadlines, options and confirmed Stripe payment state. Count each order once.
- Ready orders need current proof approval, confirmed capture, verified artwork mapping, final eligible counts and an open production window. Preserve all existing release checks.
- Show unpaid, authorized-only, awaiting-proof or awaiting-validation orders as possible future matches. Never use projected pieces to qualify a run. Exclude cancelled, already committed, printing and mailed orders. Hold uncertain payments and stale revisions for review.
- Recalculate on changes to orders, validation, approvals, payment, cancellations, deadlines and production reservations. Recheck before staff acceptance. Reject stale plans and duplicate assignments. Keep an expired uncaptured hold out of production.

## 2. Find the best compatible groups

- Apply [existing rules](../../lib/orders/batch-policy.ts) for class, product, size, envelope, stock, finish, print mode, postage method, tracking privacy and timing. Keep Forever stamps and isolated tracking separate. Keep each order whole. Redstone Standard co-mingling is a separate postage option.
- Track submitted, validated and final mailed counts separately. Forecast 5–15% loss until validated. At 15% loss, 295 submitted pieces project at least 250 and 589 project at least 500. Never require that cushion after validation.
- Check the 250-piece print target separately from the Standard 200 and First Class 500 postal piece targets. Keep the letter print threshold provisional. Verify actual postal eligibility independently. Never infer a discount from quantity alone.
- Compare small plus small first, then compatible additions to larger jobs, standalone runs and waiting. Include groups of three or more. Treat 250–499 First Class pieces as potentially short of presort even when the customer owes no fee.
- Protect promised dates first. Never delay a ready regular or Priority job for a forecast. Reassess before its cutoff. If a forecast falls through, consider joining an available compatible run. Keep unmatched Economy orders waiting unless the customer chooses otherwise.
- Compare total contribution across the entire ready queue over the same time period. Include remaining orders and show unresolved costs separately. Use customer revenue less printing, setup, extra templates, postage, validation, processing and other applicable variable costs. Count each cost once. Separate the supplier print floor from the customer fee. Flag missing rates for review. Never treat a pending payment as revenue or an unserved order as savings.
- Prefer fewer stranded orders, older waiting orders and simpler runs when returns are comparable. Bound calculation time for large pools. Show when only a subset of plans was compared.

## 3. Show staff the recommendation

Display proposed groups, alternatives, validated and projected totals, shortfalls, cutoff, estimated contribution, savings against the current plan and reasons to wait. Let staff review, recalculate, defer or select a plan locally. Record the inputs, choice and reason. Keep customer views private. Selection cannot charge, change prices, approve proofs or submit a job.

Preserve the three-business-day Priority promise and one $50 fee where applicable. Keep Economy matching free and indefinite. Retain early alerts, the business-day-seven check-in, weekly reminders, voluntary Priority upgrade and full-refund cancellation. Silence triggers no charge, refund, cancellation or release.

## 4. Acceptance checks

- [ ] Standard 80 + 140 validated reaches 220. Show the 30-piece print shortfall. Compare adding both to 1,200 against waiting or paying the print floor. Avoid stranding 140 by attaching only 80.
- [ ] Standard 110 + 60 ready with 95 pending counts only 170 now. Recheck 265 after payment, approval and validation. Test 249 and 250 final pieces. Never delay the 1,500-piece job.
- [ ] With two qualifying small groups and a large job, prefer separate small groups when economical. Test reordered inputs, incompatible stock and no order assigned twice.
- [ ] First Class 1 + 2,113 may combine if compatible and economical. Test 199/200, 249/250 and 499/500 boundaries, individual exceptions and rejected addresses.
- [ ] Replay 21 days of silence, late payment, expired authorization, cancellation during review, stale approvals, duplicate events, competing reservations and missed forecasts. Verify no unauthorized action or cross-customer disclosure.
- [ ] Compare against the current planner on identical fictional queues. Measure contribution, stranded orders, setup costs, waiting time and deadline misses. Replay approved anonymized history when available before considering automation.
- [ ] Run focused and full project checks, verify the staff dashboard and record evidence. Preserve existing release restrictions. Revert to manual review if inputs conflict or savings cannot be substantiated.
