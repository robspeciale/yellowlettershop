# Private postage review

**December 21, 2026 · P0.0b / B2 / B3 / P0.4–P0.6 · Local revision 2026-12-21.15**

**No final billing accuracy claim is supported.** Zero invoices and zero pieces met all the comparison criteria. The final mailed count, qualification before billing, final postage after adjustments and a matching effective rate period did not appear together. Actual versus predicted totals, error percentages, shortfalls and range coverage for a directly comparable sample are therefore unavailable. The older invoices below test what the current budget would have been. Do not change prices from this sample.

## Evidence and exclusions

- Started with the twelve previously reviewed invoices. Checked 48 invoice attachments in total, including additional letters, postcard sizes, quantity bands, resends and revised copies. Looked for corrections, credits, final postage and final mailed counts. This was a targeted sample. It does not cover the entire account.
- Compared invoice and job references privately, then checked product, count, date and revision order. Fourteen repeated or revised documents collapsed into existing groups, leaving 34 candidate groups. One identifier pair appeared on incompatible products. Both versions of that group are excluded. A revised postage line increased by $0.06. Use its latest version once. A filename, proof approval or later resend alone cannot establish a settled invoice.
- Every reviewed copy showed a $42.50 preparation line and an equal offset. Neither enters postage. Excluded printing, minimums, service handling, packaging and all other fees. Used the postage extension shown on the invoice. Multiplying the displayed unit rate can differ by several cents. No separate postage adjustment was identified in the reviewed lines. Final adjustment records remain unverified.
- Of 34 groups, 11 have identifiable standalone card size and service in the product description. Eight more support only secondary assumptions below. Fifteen are excluded, including the conflicting identifier, a class conflict, generic commingling without a service, ambiguous products and bundled or inserted cards. A 6 × 9 envelope is not a 6 × 9 postcard. The 238-piece 6 × 9 card lacked an explicit service. No qualifying 6 × 11 card emerged. The 4.25 × 6 label maps to 4 × 6 once.
- The document dates precede the December 21 schedule. No effective-date history tied these amounts to today's schedule. Date bands below describe the documents, not inferred postal rate changes. No ZIP+4 counts were supplied or reconstructed. This analysis cannot verify actual distribution, presort savings or entitlement.
- Only anonymized figures enter the local calculation. No original attachments, recipient information, supplier references or payment information are retained here. The automated tests use invented amounts.

## Current budget applied to older product descriptions

These are **conditional scenarios**, not measured prediction accuracy. The product descriptions supply the assumed class. Quantity is the listed piece count. There is no assurance it was the final count. For First Class with no prior presort evidence the estimator flags review and plans at $0.65. Standard assumes explicit qualification only for the labeled Standard scenario. Neither price nor quantity proves qualification. The estimator was unchanged throughout the review.

| Scenario | Jobs | Pieces | Upper budget | Listed postage | Budget less listed | Absolute cents per piece | Absolute error / listed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 × 6 First Class | 7 | 39,765 | $25,847.25 | $17,475.18 | +$8,372.07 | 21.05¢ | 47.91% |
| 5 × 7 First Class | 1 | 1,164 | $756.60 | $552.51 | +$204.09 | 17.53¢ | 36.94% |
| 4 × 6 Standard | 1 | 2,702 | $1,261.83 | $1,053.78 | +$208.05 | 7.70¢ | 19.74% |
| 5 × 7 Standard | 2 | 3,427 | $1,600.41 | $1,336.53 | +$263.88 | 7.70¢ | 19.74% |
| **All standalone cards with explicit product class** | **11** | **47,058** | **$29,466.09** | **$20,418.00** | **+$9,048.09** | **19.23¢** | **44.31%** |

All 11 had at least 500 pieces. Eight come from the original twelve, three from the expanded review. January–June 2026 covered six jobs and 20,933 pieces, $12,484.84 versus $8,616.97 (+$3,867.87, 18.48¢, 44.89%). August–October covered five jobs and 26,125 pieces, $16,981.25 versus $11,801.03 (+$5,180.22, 19.83¢, 43.90%). These groups have different class mixes.

No upper estimate fell short in these 11 scenarios (0/11, total and largest shortfall $0). All three Standard amounts were below the current range, so 0/3 were inside. Fixed full-rate estimates have no range. The largest two excesses were $2,272.32 and $1,718.05 on large 4 × 6 First Class jobs. Conservative fallback and different historical pricing can explain a gap. The data cannot establish the cause or a future shortfall probability.

**Sensitivity only.** If all eight First Class jobs independently qualified for presort, 40,929 pieces would budget $20,259.87 against $18,027.69 (+$2,232.18, 5.45¢, 12.38%). One amount was inside the range, seven were below and none exceeded it. The largest excess was $566.09. Without presort evidence the same eight budget $26,603.85 (+$8,576.16). Never use these differences to infer eligibility. Do not add the two scenarios.

### Secondary scenarios

The following records lack a class in the main product description. Some have a service label on a separate handling line. These checks use hypothetical classes and caps. No handling amount enters the calculation. None qualifies as an independent forecast. The 6 × 9 letter envelope is a letter scenario only.

| Scenario | Jobs | Pieces | Upper budget | Listed postage | Difference | Absolute cents per piece | Absolute error / listed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First Class letter cap, under 200 | 1 | 62 | $50.84 | $50.84 | $0.00 | 0.00¢ | 0.00% |
| First Class letter cap, 500+ | 2 | 2,830 | $2,320.60 | $1,894.92 | +$425.68 | 15.04¢ | 22.46% |
| Standard letter cap, 500+ | 2 | 3,594 | $1,689.18 | $1,244.27 | +$444.91 | 12.38¢ | 35.76% |
| First Class 4 × 6, 500+ | 2 | 20,198 | $13,128.70 | $9,095.08 | +$4,033.62 | 19.97¢ | 44.35% |
| Standard 5 × 7, 500+, 2025 | 1 | 2,094 | $977.90 | $816.66 | +$161.24 | 7.70¢ | 19.74% |

No maximum fell short (0/8, total and largest $0). The Standard postcard was below the range. Caps are ceilings without a lower bound. No reliable historical 200–249 or 250–499 group supports a comparison. The small samples are selected and may omit later adjustments.

## Automatic presort review

**Local revision 2026-12-21.17 · P0.0b / B2 / B3.** This separate fictional exercise does not revise the historical analysis. The [private review](../lib/orders/postage-review.ts) rebuilds the distribution for each approved selection. The [decision](../lib/orders/postage-presort.ts) reports eligible, ineligible or review, with reason codes and sources. The [December 21 schedule](../dev-docs/redstone-requirements.md#postage-reconciliation) supplies the supported service ranges. Use the maximum without a cushion.

| Final fictional mailing | Decision without independent qualification | With matching qualification |
| --- | --- | --- |
| 3.5 × 5 through 6 × 9, Standard | Below 200 ineligible. From 200 review. Hold the estimate in both cases. | From 200 budget $0.467 each. |
| Same cards, First Class | Below 500 ineligible. From 500 review. Budget $0.65 in either case. | From 500 budget $0.495 each. |
| 6 × 11 First Class | Review and budget $0.82. No smaller-card threshold applies. | Only job-specific letter-like evidence supports $0.707. Check thresholds with Redstone. |
| 6 × 11 Standard | Hold for supplier terms. | No supported rate. |
| Letters | Keep qualification open. First Class has a planning cap of $0.82. Hold Standard. | Rob’s $0.47 Standard cap does not establish a qualifying service. |

The simulation accepts a separate, in-memory record for the exact tenant, order, job, revision, normalized size, class, service, final count and distribution fingerprint. The fingerprint covers the intended mailing time and individual decisions and results. The record must follow validation, exist by review time and remain valid beyond mailing. A copied reference, changed list, old revision, other tenant, other service or conflicting record cannot authorize a discount. Exact replays add nothing. An independent decline rules out the discount. An explicit unsupported discount request stays held. The automatic path may use a supported same-class full-rate scenario. Missing or disputed piece evidence blocks the whole estimate.

At 500 First Class 4 × 6 pieces, print is $67.50. Unverified postage is $325, for $392.50 combined. Qualified maximum postage is $247.50, for $315 combined. Neither ZIP density nor a batch target, invoice amount or caller flag changes that decision. The print floor applies separately. See the [fictional boundary cases](../tests/orders/postage-presort.test.ts).

The simulation issuer is a test fixture. No supplier authentication, cross-session persistence or production verification is implemented. Recreate evidence after restart. Private review accepts only approved fictional data with consent. No merging of tenant distributions, Melissa reuse, PAF operation or customer quote is permitted.

**Future Redstone validation.** Obtain the size, service, preparation and count rules, including 6 × 11 and letters. Confirm which prebilling response identifies the final job and revision, how corrections replace earlier results, and when eligibility expires. With separate authorization, compare a dated decision against the supplier’s response, then the final statement, acceptance and adjusted postage for the same mailing. Retain mismatches for review. Do not tune the rules from the billed price.

## Local verification and scope

- [Distribution](../lib/orders/postage-distribution.ts) accepts a trusted fictional staff scope and the authorized, approved revision. It preserves leading zeroes and counts multiple real pieces at one ZIP+4. Headers and padding never count as pieces. Grouped + unresolved + excluded must equal source pieces. Exact repeats and row order do not change the outcome. Conflicts, stale results, missing extensions and unmatched records stop pricing. Unauthorized or foreign scopes return no details.
- [Private review](../lib/orders/postage-review.ts) rebuilds selection and eligibility on each call. Discount evidence must match the selection fingerprint, canonical format, class and qualification. Recheck after any change. There is no production route, transfer, list storage, PAF exchange, paid validation or quote request. The fictional review does not implement production staff authorization or establish a license to reuse data.
- [Estimator](../lib/orders/postage-estimate.ts) uses four decimal places up to order totals. It separates print subtotal, adjustment to the $50 floor below 250, postage range, rounding and unknown other fees. No retail or checkout change. Small-card Standard requires 200+ and specific qualification. First Class presort requires 500+ and qualification. Oversized Standard stays held. Require separate confirmation for 6 × 11 presort. Other unknown eligibility needs review.
- Tests cover 199/200, 249/250, 499/500 and exclusions crossing them. 4 × 6 maximum print plus First Class postage before other costs is $180 at 200, $196.25 at 250 and $315 at 500 with verified presort. At 500 without the discount it is $392.50.
- [Postage-only comparison](../tests/orders/postage-comparison.ts) sums signed differences and absolute differences per invoice, then divides total absolute cents by total pieces or total listed cents. It counts each shortfall and checks closed ranges. A separate integer calculation agreed on all 25 totals and subgroups. No fitted rates.
- **Next evidence.** Pair a dated prebilling estimate and explicit service qualification with a final mailing statement, actual piece count and final net postage for the same revision. Include the rate period and any credits. Use anonymous summaries. Confirm 6 × 11 Standard and thresholds, separate fee terms and current eligibility before changing budgets.
