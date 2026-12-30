# Private postage reconciliation

**P0.0b / B2 / G1 · Local rehearsal · December 21, 2026**

In the local admin dashboard, open **Billing reconciliation → Postage**. Only a verified local platform administrator or super administrator may read the sample. The backup rehearsal remains deferred. All jobs, documents, dates and decisions in this exercise are fictional. This view has no payment, printer, upload, supplier lookup, customer adjustment or approval action.

## Read fictional PDFs

1. From the project root, run `node tests/reconciliation/postage-pdf-samples.mjs` on Node 22.13 or newer. The [generator](../tests/reconciliation/postage-pdf-samples.mjs) prints the path to a new local folder under `.cache/postage-extraction/`.
2. In **Postage**, choose **Import files** and select all 16 numbered PDFs together. The result should match the table below. The receipt replay counts once. One statement spans two pages.
3. Include `unclear.pdf` in a new selection. The repeated postage field must trigger **Manual review required**. File positions refer to the selection order. No totals appear because an unreadable file could replace a readable one.
4. Check the original training documents. Select the complete corrected set or choose **Restore sample**. Do not remove a disputed revision just to obtain a match.

The [PDF reader](../lib/reconciliation/postage-pdf.ts) uses the local PDF.js worker and checks visible text, layout, page sequence and identity. The [field checks](../lib/reconciliation/postage-pdf-fields.ts) validate exact cents, four-decimal rates, counts, credits and totals before matching. Filenames do not determine identity. Error messages use a position and a reason. The browser does not upload or save the files.

Choose 1–24 PDFs, up to 1 MiB per file and 8 MiB in total. Each must have 1–3 upright, letter-size pages using the fictional text layout. Scans, unreadable or incomplete documents, unexpected graphics, obscured values, repeated fields, attachments, active content and unsupported layouts require review. This exercise has no OCR or real supplier template support. Keep JSON and PDF selections separate.

## Run the JSON example

1. Inspect the five sample mailings. Expand any row to compare preparation, invoice, acceptance and budget. Use **Open jobs only** to focus on exceptions.
2. Select **Import files**. Choose these [statements](../lib/reconciliation/postage-demo/statements.json) and [invoices](../lib/reconciliation/postage-demo/invoices.json) together. No job can match without independent acceptance.
3. Select both files again and include the [receipts](../lib/reconciliation/postage-demo/receipts.json). Document order is immaterial. The entire selection replaces the previous one. A malformed import clears the old results.
4. Use **Restore sample** or **Reload** for recovery. Hiding the tab, navigating away or losing access discards the import. Reopening requires fresh authorization.

| Fictional job | Expected outcome | Net invoice | Staff check |
| --- | --- | ---: | --- |
| SIM-J101 · First-Class letter | Matched | $518.60 | Count the identical receipt once. |
| SIM-J102 · First-Class 4 x 6 | Matched | $275.52 | Version 2 includes a $1 postage credit. Preserve the 4.25 x 6 invoice label. |
| SIM-J103 · Standard 5 x 7 | Needs review | $175.55 | Statement and receipt show $174.30. Investigate the extra $1.25. |
| SIM-J104 · Standard 4 x 6 | Missing evidence | $91.13 | The amount agrees. Obtain acceptance before counting it. |
| SIM-J105 · First-Class 6 x 9 | Needs review | — | Obtain the invoice for the approved revision. |

Only the two complete jobs contribute to the matched total of **1,400 pieces and $794.12**. Three stay open. A match indicates agreement among the supplied fictional records. It gives no authority to change billing or release mail.

## Evidence rules

- The [local read endpoint](../app/api/admin/reconciliation/postage/route.ts) uses the development host and local Supabase checks. A separate access probe rechecks the staff role before display and while the view stays open. Denial, failed verification, timeout or page exit hides the evidence. Responses are private and uncached.
- The [prebilling sample](../lib/reconciliation/postage-source.ts) supplies the sole training tenant, approved orders and eligibility decisions. Imports cannot replace them. Use the [strict JSON schema](../lib/reconciliation/postage-contract.ts). Select up to 12 UTF-8 JSON arrays totaling 256 KiB and at most 300 documents. Each record must use the fictional tenant and reference formats. Unknown fields and foreign scopes reject the batch. Do not use real files.
- The [matcher](../lib/reconciliation/postage-match.ts) checks job, order, revision, product, class, pieces, mailing date and rate period. Unassigned records are visible separately. Cross-job claims, ambiguous document versions and conflicting reuse block affected matches. Exact repeats count once. Only the highest supplied version of a single invoice may qualify and it must be final.
- Recompute the private budget from the independent prebilling decision under the unchanged December 21 schedule. Check individual gross rate bands where a range applies. Sum in ten-thousandths of a dollar, deduct the stated Full-Service discount once, and round once per mailing. This simulation recognizes zero or half a cent per eligible piece. The latter is a training assumption. Verify future terms independently.
- Compare the postage extension less postage credits to the statement. A positive difference means the invoice is higher. Keep printing, handling and other fees separate. Compare USPS total adjusted postage including the affixed amount. Never add affixed postage again. A prepared statement alone cannot prove postal acceptance.
- No record persists between selections, sessions or months. This rehearsal cannot authenticate a supplier file, prove a final revision chain, verify real rate eligibility or prevent duplicate payments. It has no access to payment systems. Real PDFs, scans, commingled allocations, retained data, actual adjustments and production access need separate verification and approval.

## Verification

See the [development record](development-history.md#private-postage-reconciliation) and the [focused matching](../tests/reconciliation/postage.test.ts), [staff access](../tests/reconciliation/postage-route.test.ts) and [dashboard](../tests/reconciliation/dashboard.test.ts) tests. The isolated browser preview uses a simulated reviewer. Its test endpoint lives outside the main app.

Run `node tests/reconciliation/postage-pdf-check.mjs` separately on Node 22.13 or newer to check actual PDF bytes. The ordinary suite checks parsing and cancellation without loading the PDF.js worker. Node 18 CI alone cannot verify the reader. See [PDF and batching results](development-history.md#fictional-postage-pdfs-and-yls-batching).

**Combined invoice.** The [December 22 local exercise](yls-batching.md#combined-invoice-rehearsal) matches one fictional invoice, statement and acceptance receipt to three private orders. A separate breakdown identifies segments and directs the credit. The dashboard importer still handles one approved mailing per job. Mixed rates, later adjustments and real supplier records remain outside this exercise.
