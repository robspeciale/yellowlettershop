# Operating costs and business case

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**Proposed first experiment · $0 external spend.** Use simulated providers, local fictional inputs and no paid services. Staff time still has a cost. No supplier price, customer price, budget or provider is approved by these scenarios.

## Unit assumptions

These are the December 28 discussion rates in USD. Published prices were checked during brainstorming. No billable request was measured. Recheck availability, acceptable use, included capacity and rates before any purchase.

| Reference | Rate used | Planning assumption |
|---|---|---|
| [OpenAI API pricing](https://developers.openai.com/api/docs/pricing) | GPT-6 Luna $0.10 input and $0.50 output per million tokens. GPT-6.1 Terra $1 input and $5 output per million. | Standard short requests. Count all billable input, including images, and all billed output. No cache discount assumed. |
| [Image calculator](https://developers.openai.com/api/docs/guides/image-generation#calculating-costs) | GPT-Image-2.6 at 1024 × 1024 medium, 1,449 tokens × $30 per million = $0.04347 per output. Text input $5 per million. | A 300-token text prompt adds $0.00150. Excludes image references, edits and retries. At 300 pixels per inch, 1,024 pixels cover about 3.41 inches. Larger artwork needs its own estimate. |
| [Firecrawl monthly plans](https://www.firecrawl.dev/pricing) | 1,000 basic pages free, 15,000 for $19, 100,000 for $99 per month. | Three basic pages per business. Monthly billing, no premium extraction, no retry traffic. Assumes the plan is available and capacity is dedicated to this use. |

## Internal generation

| Activity | Arithmetic | Example cost |
|---|---|---:|
| One permitted listing | Luna with 4,000 input and 600 output tokens | $0.0007 |
| Complex listing recheck | Terra at the same volume | $0.007 |
| Initial analysis plus recheck | 18,332 positions × $0.0007 plus 1,834 rechecks × $0.007 | $25.67 |
| One original text and layout attempt | Terra with 5,000 input and 2,000 output tokens | $0.015 |
| One accepted text design | Assume two attempts per acceptance | $0.03 |
| One accepted illustrated design | Two text attempts plus two image outputs with 300-token prompts | $0.11994 |

**Scale sensitivity.** Under those assumptions, 100 licensed examples with 10 rechecks and 30 accepted designs cost about $1.04 for text or $3.74 with imagery. At 4,325 accepted designs and the larger catalog scenario, totals are $155.42 or $544.41. These are hypothetical processing totals. Catalog rights, unique records and acceptance rates remain unknown. No bulk access is required for the initial experiment.

The earlier $575–$2,000 allowance covered broader retry, image and review scenarios. It is an unvalidated range, separate from the simple totals. Neither figure is a development estimate. At six review minutes per accepted template, 4,325 templates require 432.5 hours. At an illustrative $30/hour, that alone costs $12,975. Record review time for rejected candidates too.

## Website personalization

One confirmed business could supply copy and color choices for many layouts. Assume 10,000 Terra input and 2,000 output tokens, or $0.02 per business. Basic rendering uses no additional generation calls. Rendering infrastructure still costs money.

| New businesses per month | Basic pages | Retrieval plan | AI analysis and copy | Base total | Total with three medium images each |
|---:|---:|---:|---:|---:|---:|
| 100 | 300 | $0 | $2 | $2 | $15.04 |
| 1,000 | 3,000 | $19 | $20 | $39 | $169.41 |
| 5,000 | 15,000 | $19 | $100 | $119 | $771.05 |
| 10,000 | 30,000 | $99 | $200 | $299 | $1,603.10 |

The last column adds image output only to match the earlier discussion. At 1,000 businesses, three 300-token prompts each add another $4.50. The $50–$100 monthly planning range for 1,000 businesses assumes limited image use. Generating three images for everyone exceeds it. Prefer confirmed artwork and on-demand generation.

## What to measure before spending

- Record attempts, accepted candidates, page counts, actual provider usage, failures, retries, render time, staff minutes and rejected work. Divide total incremental cost by unique accepted designs or confirmed business profiles. Zero accepted results leave cost per acceptance undefined.
- Track staff build and support hours separately from recurring provider usage. Estimate build cost after scoping shared proof, storage and authentication changes. Add infrastructure, licensing, storage, transfer, retries, monitoring and taxes. None is priced here.
- Require an approved provider, maximum bill per run and month, rate limits and reconciliation after timeouts. Stop chargeable requests at the limit. Let staff continue manual work.
- Compare assisted and ordinary visitors on paid mailings, repeat contribution and refunds. Break-even extra orders equal incremental monthly cost divided by verified contribution per additional order, rounded up when contribution is positive. At $100 cost and a hypothetical $25 contribution, four extra orders cover the expense.
- Keep separate retail, postage and supplier economics. [Rob confirmed](../whats-mailing/supplier-questions.md#commercial-evidence) that matching production specifications allow different artwork and lists to meet print minimums and earn volume discounts. Redstone charges no extra setup or artwork fees per design. Never assume postage savings, API compatibility or a change to customer tiers. **5 × 7 base and volume prices remain pending Marquis’s reply.**
