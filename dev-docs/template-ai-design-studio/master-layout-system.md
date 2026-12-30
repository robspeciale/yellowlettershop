# Master layouts and editing freedom

[Studio review](README.md) · [Decisions](decisions-and-open-questions.md) · Planning only · December 28, 2026

**Give customers a fast way to personalize a professionally composed design and an explicit path to full editing.** Both modes use the same [designer document](../../types/designer.ts). The product enforces physical restrictions in either mode.

## What a master contains

A master defines the fixed format and orientation, side order, editable objects and rules. A template is an original, named example built from one revision of a master. A customer works on a separate copy. The [library](template-library.md) records the relationship.

| Part | What the author specifies | What the editor must preserve |
|---|---|---|
| Print geometry | Product revision, trim, bleed, safe margin, guide version and reserved regions on each face | Obtain these from the product definition. A template cannot redefine them. |
| Element | Stable ID, side, role, bounds, stacking order, type, required status and permitted edits | Separate editable text, shapes and approved images. Keep an image caption editable. |
| Content | Business, campaign, optional approved recipient field or fixed label | Identify the source and permitted substitutions. Reject unknown or unresolved fields. |
| Typography | Supported font and weight, size range, line limit, alignment, padding and overflow behavior | Measure actual rendered glyphs and line height. Show a correction when text cannot fit. |
| Color and assets | Named palette roles, minimum contrast rule, image frame, cropping and usage rights | Offer compatible replacements. Reject missing assets, unusable resolution or unverified rights before publication. |
| Revision | Author, review outcome, test cases, guide and renderer version, permitted uses | Store a restorable snapshot. Retest when a dependency changes. |

## Permission model

| Action | Quick Customize | Full Designer or blank start |
|---|---|---|
| Change text, telephone, offer or permitted image | Guided fields with live preview | Direct editing and inspector |
| Adjust colors and fonts | Coordinated approved combinations | Any supported choice that passes product checks |
| Rearrange or remove creative objects | Only within the author's allowed ranges | Explicitly unlock creative groups. Retain required data or supply an alternative. |
| Change size, orientation or printing method | Select another compatible product | Create a new revision and repeat layout, price and proof checks |
| Move mailing zones, remove matching requirements or override the output rules | Never | Never |

Keep the original and an undo point when switching modes. Restore Layout reapplies structure to compatible fields and shows unplaced content before confirmation. Preserve unplaced values in the draft. Switching back to guided editing cannot silently discard custom objects. The current layer lock is an editing convenience. Enforce product restrictions again on the server.

## First worked example

**Service call-back · landscape 4 × 6.** Use a solid white background, dark business name, service question, short explanation and one telephone action. The fictional copy can read “Cypress Air”, “Is your AC ready for summer?”, “Schedule an AC check.” and “Call 407-555-0100”. No price, guarantee, logo or recipient merge.

The [geometry module](../../components/designer/mail-spec.ts) uses 100 design units per inch. At trim the face is 600 × 400. Example boxes use the upper-left trim origin. They are proposed starting coordinates, pending a real render.

| Front role | Left, top | Width × height | Fit rule |
|---|---|---|---|
| Business | 35, 35 | 530 × 55 | One short line or two smaller lines |
| Headline | 35, 110 | 530 × 90 | Two lines maximum |
| Service copy | 35, 215 | 530 × 58 | Short, factual description |
| Call to action | 35, 294 | 530 × 65 | Keep the complete phone number together |

Use a white back with no customer artwork in the first example. Reserve the full return, postage, delivery and additional local clearance areas. The supplier artwork is 6¼ × 4¼ inches including bleed, with copy at least ¼ inch inside trim. Crop marks use a 7 × 5 landscape carrier. That carrier is distinct from the pending 5 × 7 product. See [production evidence](../whats-mailing/production-specifications.md).

[Current card validation](../../lib/orders/postcard-4x6.ts) restricts visible objects to static supported text, rectangles and circles with no overlap or rotation. It restricts fonts and printable characters. Never remove accents or silently replace a name to pass. Hold unsupported text and explain why. The address uses the selected sender record. Do not duplicate the return address in artwork.

## Fitting and review

1. Try the authored size, then permitted line breaks and smaller sizes down to the role's minimum.
2. Expand only inside the permitted area. Recheck adjacent objects and all postal regions. An unresolved overflow must stay visible.
3. Offer a wider master or suggested shorter wording. Show the change and require acceptance. Never rewrite a number, name, date, claim or token to fit.
4. Check both rendered sides, printed dimensions and font availability. Where recipient variation is eventually qualified, test every final record securely and recheck after list changes. Do not send list values to AI.

**Block** clipping, missing required text, unreadable output, unsupported fonts or elements, missing rights and production conflicts. **Warn** about crowded yet valid copy or weak hierarchy. **Suggest** stronger headlines and alternate styles. Marketing preferences never block an otherwise qualified order.
