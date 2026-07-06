# New UI Concept Exploration — Research & Comparison (new-ui-001)

**Status:** consolidated after merging all three concept-direction worktrees
into `new-ui-001`. This file replaces the per-direction research docs that
code comments in each concept reference (`NEW_UI_RESEARCH_print-studio.md`,
`NEW_UI_RESEARCH_generative-signal.md`) — those files were never actually
committed by the worktree agents; their research survives only as commit
messages and in-code rationale comments. This document reconstructs and
consolidates that material into one place, plus records what the merge
itself surfaced.

Routes (dev-only, not linked from nav):
- `/design-concepts/print-studio`
- `/design-concepts/command-deck`
- `/design-concepts/generative-signal`

---

## 1. Setup research (stage-1 commit `75807c3`)

Before any concept direction was built, a shared-dependency + competitor
research pass established the tooling every worktree would build on, so the
three parallel efforts wouldn't make divergent library/version choices.

**Direct-mail competitor UX audit:** Click2Mail, PostcardMania, Wise
Pelican, ProspectsPLUS!, Lob, PebblePost — reviewed for how incumbent direct
mail tools present templates, list building, and order/proof flows. The
consistent finding driving all three concepts away from YLS's current
baseline: incumbents skew utilitarian/form-heavy, with dated visual systems
that don't read as premium software. None of the three new directions
adopted the current app's yellow brand (`#E0B431`/`#F6CF62`) as a default —
each deliberately picked its own committed palette instead.

**Motion/WebGL taste reference:** Linear, Raycast, Stripe, Spline — reviewed
for how mature product UI uses motion and 3D/WebGL tastefully (restrained,
purposeful, never decorative-for-its-own-sake) rather than the "marketing
site gloss" failure mode. This shaped the shared constraint that every
concept's signature interactive moment gate behind `prefers-reduced-motion`
and a static SSR/pre-hydration fallback (`components/design-concepts/dynamic-canvas.tsx`).

**Shared dependency choices (as of stage 1):** `three@0.185.1`,
`@react-three/fiber@8.18.0`, `@react-three/drei@9.122.0` (pinned to the
React 18 peer-dep line — `@react-three/fiber@9` requires React 19), plus
`motion@12.42.2` as the single shared motion library. `components/design-concepts/dynamic-canvas.tsx`
was added as the one file every worktree shares: an `next/dynamic(ssr:false)`
wrapper around an r3f `<Canvas>` that falls back to static content
server-side, pre-hydration, and under reduced motion.

**Note — this pinning changed mid-exploration.** The print-studio worktree
later discovered r3f@8 crashes under Next.js 15.5's App Router regardless of
this repo's own React version (see §4), and upgraded the shared
`@react-three/fiber`/`@react-three/drei` versions to 9.x/10.x as "required
infra." Merging that upgrade in alongside command-deck's still-8.x/9.x-era
code, and alongside generative-signal's independent decision to bypass r3f
entirely, is exactly the kind of shared-dependency drift stage-1 was meant
to prevent — see §4 for what it broke and how it was fixed.

---

## 2. Per-direction summaries

### 2a. Print Studio (`worktree-wf_5534fce4-6f5-2`, commit `0aca5ed`)

**Concept:** a high-end stationery/letterpress atelier — paper, ink,
print-craft, modernized tactile minimalism. Typography-led, deliberately
restrained motion (a single staggered hero reveal, nothing else animates
gratuitously).

**Color system:** bone/warm-paper surfaces (`--ps-paper #f2efe6`, raised
`#fffefb`, sunken `#e9e4d6`) against a warm near-black ink (`--ps-ink
#1b1815`). One confident spot-ink accent — oxblood red (`--ps-oxblood
#9c3a2c`, `#d9694f` in dark mode) — plus a cooler indigo second plate
(`#2f3e52`) and a brass foil (`#a9895e`) used sparingly. Full light/dark
pair via `[data-theme]` attribute selector, toggled live on the page
("Day proof" / "Night proof"). Explicitly not the old app's yellow and not
a distressed/scrapbook paper texture — crisp, cut, modern stock.

**Type system:** Fraunces (display serif, ink-trap/soft-serif detailing —
"set type on a press, not a generic web serif") + Work Sans (humanist
grotesk body/UI, warmer x-height than the shared layout's Inter) + IBM Plex
Mono (small-caps labels, plate numbers, print specs).

**Signature interactive moment:** a real 3D mail piece rendered with r3f —
per-face materials, a canvas-drawn + bump-mapped deboss effect for the ink
impression, three swappable paper stocks that change actual thickness/
roughness/clearcoat (not just a texture swap), and a flip control to check
the address side. Lighting is a deliberate three-point raking setup (not
drei's `Environment` HDRI preset, which fetches from a CDN) so the deboss
reads under angled light, fully local/deterministic.

**Trade-offs / cost:**
- Heaviest engineering lift of the three (real material physics, custom
  bump-mapped canvas texture generation, orbit controls with auto-rotate
  resume timing).
- Needed the r3f 8→9 / drei 9→10 upgrade to work at all under this repo's
  Next 15.5 + React 18 combination (see §4) — real, not optional, infra
  work, and it rippled into the other directions' code (§4).
- Added its own `tsconfig.design-concepts.json` split out of
  `tsconfig.fullcheck.json`, since r3f's global `JSX.IntrinsicElements`
  augmentation otherwise breaks unrelated `React.ElementType` usage
  elsewhere in the repo (`components/list-builder/criteria-accordion.tsx`).
- Most "premium/editorial," least "dashboard-operator" — best fit for
  marketing/brand pages, least obviously suited to a dense ops dashboard.

### 2b. Command Deck (`worktree-wf_5534fce4-6f5-3`, commit `180b077`)

**Concept:** a precision ops-tool aesthetic for the agency/marketer running
many campaigns at once — dark-native, monospace-forward, built to be
scanned at a glance rather than read line by line.

**Color system:** near-black void/panel surfaces (`--cd-void #05070a`,
`--cd-panel #0b0f14`) with three status/accent signal colors — amber
(`#ffb13b`), teal (`#2fe6c4`), red (`#ff5c5c`) — each with a matching glow
color for blip/marker emphasis, plus a violet accent (`#8f7dff`). Dark-only
(no light-mode variant); ambient radial-gradient glows behind the hero read
as "console power-on."

**Type system:** Martian Mono (monospace, console/HUD labels, timestamps)
paired with Hanken Grotesk (sans body/UI).

**Signature interactive moment:** a live "mail-in-flight" tracking scene —
a radar-style ground plane (custom shader material with a rotating sweep +
tactical grid + vignette, all in one shader pass), a stylized US outline,
a hub marker, and one animated flight-arc + blip pair per tracked mail
record. Clicking a blip in the 3D scene updates a real 2D HUD detail panel
— the point of the exercise is 3D-drives-2D-data, not 3D as decoration.
Camera has a subtle idle rig (`camera-rig.tsx`) rather than free orbit.

**Trade-offs / cost:**
- Second-heaviest r3f lift — custom `shaderMaterial` (radar sweep), a
  `useFrame`-driven per-flight animation loop, and a `QuadraticBezierLine`
  per route.
- Its r3f/drei-facing code (`flight-arc.tsx`, `radar-material.ts`) was
  written against the *original* stage-1 pinned versions (r3f 8.x /
  drei 9.x) and broke against print-studio's later 9.x/10.x upgrade once
  merged into one tree — fixed post-merge, see §4.
- Most "internal tool," least "customer-facing marketing site" — best fit
  for a logged-in operator dashboard, would need real toning-down to work
  as a public landing page.

### 2c. Generative Signal (`worktree-wf_5534fce4-6f5-4`, commit `5d73fb1`)

**Concept:** a bold, motion-forward creative-tool aesthetic (Spline/Framer
territory) for the marketing site and template-browsing moment.

**Color system:** a dark, ultraviolet "broadcast signal" palette — void
(`#0A0712`), ink (`#150F22`), ink-raised (`#1E1533`) surfaces against four
signal accents: magenta (`#FF3D8A`, primary), cyan (`#23E8D6`, secondary),
violet (`#8A6BFF`, tertiary), ember (`#FF7D3C`, warm counterpoint).
Deliberately its own closed palette, not wired into the shared shadcn/HSL
token system in `app/globals.css`.

**Type system:** Bricolage Grotesque (display) + Instrument Sans (body) +
IBM Plex Mono (tags/HUD readout).

**Signature interactive moment:** a full-viewport domain-warped
simplex-noise shader field that reacts live to cursor position and scroll
progress, with a small HUD readout (X/Y/scroll%) as a legibility cue that
the field is actually responding to input rather than looping ambiently.
Unlike the other two directions, this is **not** an r3f scene — it's a
plain `THREE.WebGLRenderer` driven by a manual `requestAnimationFrame` loop
and a hand-written `ShaderMaterial` subclass, with pointer/scroll state fed
in via a ref (`use-pointer-signal.ts`) and eased per-frame so the field
reads as languid rather than jittery.

**Why no r3f:** this direction's build hit a genuine, reproducible
incompatibility — r3f@8 (the version stage-1 had pinned for the React 18
line) crashes under Next.js 15's App Router client runtime with "Cannot
read properties of undefined (reading 'ReactCurrentOwner')," because Next
vendors its own React internals for the `app-pages-browser` bundle
regardless of the project's installed React version, and r3f@8's
reconciler chokes reading them. r3f@9 fixes this but requires React 19, a
repo-wide upgrade judged out of scope for a concept-exploration route.
Rather than accept that limitation for the whole app, this worktree routed
around it entirely by dropping to vanilla three.js for its own scene.

**Trade-offs / cost:**
- Lightest r3f-adjacent dependency footprint of the three (doesn't
  actually need r3f/drei to render its scene at all).
- Manual render-loop/resize/dispose lifecycle management (no r3f
  convenience layer) — more boilerplate per scene, but zero exposure to
  r3f/Next/React version interactions.
- Its worktree-local fix (a version of the shared `DynamicCanvas` helper
  that skips the r3f `<Canvas>` wrapper) mutated the one file every
  direction shares, which would have silently broken the other two
  directions' scenes on merge — see §4 for the resolution.
- Most "template gallery / landing hero," least suited as-is to a dense
  data view (no HUD/data-table equivalent built here, unlike command-deck).

---

## 3. Comparison table

| Direction | Color / type summary | Interactive concept | Trade-offs |
|---|---|---|---|
| **Print Studio** | Bone paper + warm near-black ink; one oxblood spot-ink accent, indigo second plate, brass foil. Fraunces (display serif) + Work Sans (body) + IBM Plex Mono (labels). Full light/dark toggle. | Real 3D mail piece (r3f): per-face materials, bump-mapped deboss, 3 swappable paper stocks (real thickness/roughness/clearcoat), flip-to-address-side, orbit controls with auto-rotate resume. | Heaviest r3f lift; forced the shared r3f 8→9/drei 9→10 upgrade (own `tsconfig.design-concepts.json` split needed too); most editorial/premium, least "ops dashboard." |
| **Command Deck** | Near-black void/panel dark theme; amber/teal/red/violet signal accents with glow. Martian Mono (mono/HUD) + Hanken Grotesk (sans). Dark-only, no light mode. | Live radar-style mail-tracking map (r3f + custom shader ground plane), animated flight arcs/blips per record, click-to-select drives a real 2D HUD detail panel. | Second-heaviest r3f lift (custom shaderMaterial, per-frame animation); its r3f/drei code was written against the pre-upgrade API and needed post-merge fixes; best fit for logged-in ops use, not a public marketing page as-is. |
| **Generative Signal** | Dark ultraviolet "broadcast signal" palette (magenta/cyan/violet/ember on near-black). Bricolage Grotesque (display) + Instrument Sans (body) + IBM Plex Mono (tags). Own closed palette, not shadcn-wired. | Full-viewport domain-warped noise shader field reacting live to cursor + scroll, with a live X/Y/scroll HUD readout proving responsiveness. Vanilla three.js (no r3f) by design. | Lightest dependency footprint / most robust to the r3f-version churn; manual render-loop boilerplate; its local DynamicCanvas fix would have silently broken the other two directions on merge (resolved, see §4); best for marketing hero/template gallery, no dense-data-view equivalent. |

---

## 4. What the merge itself surfaced (semantic conflicts git didn't flag)

All three branches touch disjoint page/component folders, so `git merge
--no-ff` for all three completed with only one textual conflict (a comment
collision in `next.config.mjs`'s `transpilePackages` block, resolved by
keeping both sides' explanatory comments — no functional change). But two
**silent, non-textual** conflicts surfaced after merging that git's 3-way
merge could not detect, because in each case only one branch had actually
touched the shared file/API relative to the common ancestor:

**a. Shared `DynamicCanvas` helper (`components/design-concepts/dynamic-canvas.tsx`):**
generative-signal rewrote this file to stop wrapping `children` in r3f's
`<Canvas>` (see §2c). print-studio and command-deck's branches left the
file untouched, so git's merge simply took generative-signal's version —
no conflict marker, because "only one side changed it." Functionally,
though, print-studio's `MailPieceScene` and command-deck's
`CommandDeckScene` are real r3f scene graphs (JSX intrinsics like `<mesh>`/
`<ambientLight>`, hooks like `useFrame`) that require an r3f `<Canvas>`
context to mount at all — without it, `useFrame` throws ("Hooks can only be
used within the Canvas component!") the instant those routes render.
**Resolution:** restored the shared helper to the r3f-`<Canvas>`-wrapping
version print-studio/command-deck depend on, and gave generative-signal its
own local copy (`components/design-concepts/generative-signal/dynamic-canvas-raw.tsx`)
of its non-r3f variant instead of overwriting the shared file. No
direction's work was dropped — all three keep exactly the mounting
behavior their own scene needs.

**b. Shared r3f/drei dependency versions:** print-studio's branch bumped
the shared `@react-three/fiber`/`@react-three/drei` from the stage-1-pinned
8.18.0/9.122.0 to 9.6.1/10.7.7 as required infra (see §2a). Because
`package.json` is one shared file, the merged tree ends up on the newer
versions repo-wide — but command-deck's `flight-arc.tsx` and
`radar-material.ts` were written against the older drei/r3f API surface.
Post-merge, `npm run typecheck:design-concepts` caught two real breakages:
`QuadraticBezierLine`'s ref type changed from a bare `Line2` to a
`QuadraticBezierLineRef` (`Line2 & { setPoints(...) }`), and
`@react-three/fiber` no longer exports `MaterialNode` (replaced by
`ThreeElement<T>`). **Resolution:** updated both call sites to the new
9.x/10.x API (`QuadraticBezierLineRef` ref type;
`ThreeElement<typeof RadarGridMaterialImpl>` module augmentation) — a
mechanical API-surface fix, no behavior change to command-deck's radar
scene. Also note: installing the merged `package.json` requires
`npm install --legacy-peer-deps`, since `@react-three/drei@10.7.7` declares
a `react@^19` peer while this repo pins `react@^18.3.1` — print-studio's
own worktree must have installed the same way; this is pre-existing
technical debt introduced by the r3f/drei bump itself, not by the merge.

Both fixes are scoped to the design-concepts subtree and the one shared
helper file; nothing in the shipping app was touched.

---

## 5. Verification after merge

- `npm run typecheck:ui` (the gate specified for this merge): **exit 0**.
- `npm run typecheck:design-concepts` (covers all three concept routes,
  not exercised by `typecheck:ui`'s narrow include list): **exit 0** after
  the fixes in §4b.
- `npm run typecheck:full`: one pre-existing, unrelated error in
  `app/api/access-control/resources/route.ts` (last touched by an
  unrelated "Phase 1: resources endpoint" commit, not by any of these three
  merges) — out of scope for this task.
- All three routes (`/design-concepts/print-studio`, `/design-concepts/command-deck`,
  `/design-concepts/generative-signal`) re-screenshotted against a fresh
  `npm run dev` after the merge + fixes to confirm nothing broke.

---

## 6. Judge Panel Results

Six independent judges evaluated the three merged directions against
`new-ui-001` (dev server `localhost:3010`) across two lenses per direction:
**craft-divergence** (does it genuinely diverge in color/type/layout/motion
from develop and from the two sibling concepts, or is it a reskin?) and
**interactive-usefulness** (is the signature 3D/shader moment real, working,
and tied to an actual use case, or is it spectacle?).

| Slug | Lens | Score | Verdict |
|---|---|---|---|
| print-studio | craft-divergence | 5 | strong |
| print-studio | interactive-usefulness | 3 | needs-iteration |
| command-deck | craft-divergence | 4 | strong |
| command-deck | interactive-usefulness | 3 | needs-iteration |
| generative-signal | craft-divergence | 3 | needs-iteration |
| generative-signal | interactive-usefulness | 2 | weak |

### Print Studio

The craft-divergence judge scored this the panel's only 5: a light bone-paper
surface where both siblings default dark, a serif-led type system (Fraunces
+ Work Sans + IBM Plex Mono) unlike either sibling's all-grotesque or
all-mono display type, a single restrained oxblood spot-color instead of
multi-neon or HUD-glow palettes, and an explicit "no looping motion — a
single considered reveal, then stillness" philosophy that is the structural
opposite of both siblings' ambient/continuous motion. That judge did flag a
real confidence caveat, though: concurrent judge sessions were sharing one
browser instance and a global "selected page" pointer, so every screenshot
captured for this route actually rendered generative-signal's hero instead —
the 5 score rests on direct source-code inspection, not verified pixels,
which the judge called out explicitly rather than papering over.

The interactive-usefulness judge tested the signature 3D mail-piece viewer
and found a split result: the paper-stock swap (Cotton Bright / Textured
Fiber / Pearl Duplex) genuinely changes rendered color and simulated caliper,
and is grounded in a real pre-purchase decision this business's customers
actually make — a legitimate, non-gimmick payoff. But the flip-to-address-side
control — the same feature the craft-divergence judge cited approvingly as
evidence of a "physical-object-inspection metaphor" — does not work as
claimed: flipping the card shows the same front-side letter copy mirrored,
with no address block rendered at all, which fails the exact capability the
page's own copy uses to justify the feature ("check the address block reads
clean"). Drag-to-orbit and scroll-to-zoom went unverified in the available
session, leaving only one of three headline interactions demonstrably
functional, plus a console warning about deprecated `THREE.Clock` usage.

**Disagreement between lenses:** the craft-divergence judge lists the flip
control as positive evidence of the concept's distinctive interaction
language without testing whether it actually works; the usefulness judge
tested it directly and found a concrete content bug in exactly the feature
being credited. Net: the strongest visual identity in the panel, sitting on
top of a signature feature that is demonstrably not finished.

### Command Deck

The craft-divergence judge scored this a 4 (docked from 5 only for a
conventional section-stacking layout grid and a recognizable NOC/sci-fi HUD
genre): an all-mono display type (Martian Mono) that neither sibling
touches, a disciplined four-chip amber/teal/red/violet status-color system
used as real semantics rather than mood palette, and — called out as "the
strongest divergence" in the whole review — a live map with cursor-tracked
3D parallax tilt, a following conic glow, pulsing halo rings, and animated
flight tracers, verified interactively by clicking a blip and watching a
real detail panel update.

The interactive-usefulness judge confirmed that same click-to-inspect
interaction is real and useful: clicking a specific blip swapped in flight
detail text that matched, word for word, both the Alerts feed and the
Campaign Queue for the same batch — a genuine, cross-referenced tie to an
actual ops workflow. But the cursor-parallax tilt — the exact effect the
craft-divergence judge held up as the panel's strongest motion evidence —
could not be triggered despite exhaustive synthetic pointer-event testing
(multiple event types, target elements, and a 30-step slow sweep); canvas
output and computed transforms never changed, while the click interaction
responded correctly to identical methodology, which the judge treated as
specific evidence the tilt is not wired up rather than a testing artifact.
The judge also found the interactive blips carry zero accessibility
semantics (absent from the a11y tree — mouse-only) and that the map reads as
an abstract grid rather than legible geography, undercutting the page's own
"read at a glance" pitch.

**Disagreement between lenses:** this is the sharpest tension in the panel.
The craft-divergence judge cites the parallax tilt as the concept's
standout motion evidence; the interactive-usefulness judge produced
concrete, repeatable evidence that the same tilt does not fire. One claim
rests on the feature's described/coded existence, the other on failed
empirical triggers under a methodology that worked fine for the adjacent
click interaction — this needs to be resolved (confirm or fix the tilt
wiring) before either claim about it should be taken at face value.

### Generative Signal

Both lenses agree this direction is the weakest of the three, for related
but distinct reasons. The craft-divergence judge scored it a 3: the
saturated cursor-reactive mesh-gradient blob and gradient-text headline are
real, noticeable departures in color and motion, but the underlying page
skeleton — logo/nav/headline/subcopy/two-CTA hero over a glowing background
— is structurally identical to develop's own existing "Ambient" hero
variant (confirmed live on the current app, which already cycles an
"Ambient + Writing" background treatment). Unlike print-studio and
command-deck, which both changed the actual layout grid and type system,
this direction's differentiation is concentrated in color saturation and a
hover effect layered onto an already-precedented hero shape — and a
multi-color blurred gradient-mesh hero is itself a common "AI-startup"
template across the broader SaaS landscape, not a fresh invention.

The interactive-usefulness judge scored it a 2: the tech is genuinely real
and functioning (DOM-confirmed WebGL canvas responding to pointer input;
card-tilt verified via before/after `matrix3d` transform reads with
sign-flipped rotation, i.e., not a canned CSS hover), so nothing here is
broken. But neither interaction is tied to any product decision — the
shader field is mood lighting behind marketing copy with no informational
payload, and the page's own copy self-describes the card tilt as
"the same parallax language as the hero field above," i.e., aesthetic echo
by its own admission, not a usability affordance. The judge also flagged
visible unfinished scaffolding: a "Style tile" section (hex codes, type
specimens) sitting mid-page as end-user-facing content, and a template card
whose own copy admits it's "a generic content-card pattern," left exposed
rather than resolved into a real use case.

**No disagreement here** — both lenses independently converge on this being
the panel's weakest direction: least structural boldness on one axis, least
purposeful interactivity on the other.

### Overall recommendation

Not forcing a ranking between the top two: **print-studio and command-deck
are genuinely close — owner's call.** Both landed "strong" (5 and 4) on
craft-divergence and identical "needs-iteration" (3) on interactive-
usefulness, each with one verified-working interaction and one specifically
broken/unverifiable one (print-studio's flip-to-address-side vs. command-deck's
parallax tilt) — different bugs, comparable severity, no clean tiebreaker in
this data. What the evidence does support clearly: **generative-signal ranks
third.** It is the only direction with a "needs-iteration"-or-below verdict
on both lenses, both judges independently found its differentiation and its
interactivity to be the shallowest of the three, and neither judge raised a
disagreement with the other on this one. Before choosing between print-studio
and command-deck, resolve the two flagged bugs first (address-block flip
content; parallax-tilt wiring) — whichever direction's fix lands cleaner may
break the tie on its own.

---

## Round 2 (2026-07-05) — four directions after wholesale round-1 rejection

### What was rejected, and the constraints inferred from it

The owner rejected **all three round-1 directions on review, with no specific
critique given** (print-studio, command-deck, generative-signal — commits
`75807c3..d4988e3`). Their folders were moved to
`archive/design-concepts-round1/` (commit `996be6b`), with the proven 3D
scenes (r3f mail-piece viewer, tracking map, shader field) kept recoverable
for Stage-2 re-skinning onto whichever direction eventually wins.

Combined with the earlier wholesale rejection of the `light-dark-theme`
redesign (warm-paper/serif) — four total rejections: 2x warm-paper/serif/
print-craft, 2x dark-native — the round-2 setup inferred these
**low-confidence taste constraints**:

- All round-2 directions are **light-first and modern**.
- No quaint paper/serif/letterpress; no dark-native ops-console mono; no
  neon-gradient "AI-startup" hero shells.
- **NEW HARD REQUIREMENT:** the current logo's yellow family MUST be
  integrated into every direction (`#FBD364` logo / `#E0B431` CTA /
  `#F6CF62` hover / `#FACC15` yellow-400 / `#EAB308` yellow-500). The
  Stage-2 zero-reuse grep now exempts this brand-yellow family; all other
  old-baseline values remain forbidden.
- **Format change:** signature moments use cheap tech (CSS transforms, the
  installed `motion` library, canvas 2D); bespoke heavy 3D deferred to
  Stage 2. Concept agents were forbidden from touching shared files
  (`package.json`, `app/globals.css`, `tailwind.config.ts`,
  `app/layout.tsx`); each direction is self-contained under its own
  route/component folders and loads its own fonts via per-page
  `next/font/google`. No judge panel this round — the owner is the judge.

### Round-2 merge findings (this round was clean)

All four branches merged `--no-ff` into `new-ui-001` with **zero conflicts**
— every merged file was a `create`, all 59 files strictly under
`app/design-concepts/<slug>/` and `components/design-concepts/<slug>/`, with
no path overlap between concepts. The explicit shared-file hunt
(`git diff 996be6b..HEAD --stat -- package.json app/globals.css
tailwind.config.ts app/layout.tsx`) returned **empty** — no concept touched
a shared file, so round 1's two silent semantic conflicts (§4) have no
round-2 equivalent. (A `package.json` diff visible against the older base
`75807c3` is round-1's own `0aca5ed` print-studio commit — the
`typecheck:design-concepts` script + r3f 9.x bump — already in history
before round 2 began.) Post-merge, `npm run typecheck:ui` and
`npm run typecheck:design-concepts` both exit 0 with no fixes needed.

Routes (dev-only, plus an index at `/design-concepts`):
- `/design-concepts/signal-yellow`
- `/design-concepts/swiss-precision`
- `/design-concepts/sunshine-brutalist`
- `/design-concepts/golden-hour`

### Round-2 comparison table

Built from the four agents' own commit messages / in-code rationale and my
own post-merge inspection (source + rendered pages on `localhost:3010`).

| Direction | Palette / type summary | Signature moment | Honest trade-offs |
|---|---|---|---|
| **signal-yellow** (branch `new-ui-002-signal-yellow`, `3976635`) | Logistics color-block: logo yellow `#FBD364` as the **dominant surface** (DHL/Post-it confidence), warm near-black ink `#1A150F`, white utility zones for dense data, sparing signal red `#D6421F` / green `#1F7A3D`. Anton (display) + Archivo (body) + IBM Plex Mono (waybill meta). | Conveyor hero: a marquee belt of mail pieces (letters/postcards with barcodes, stamps, PRIORITY marks) with hover-pause + per-piece campaign telemetry cards (motion springs, CSS marquee, reduced-motion safe); ops strip with live-feeling dispatch log. | Loudest direction — a full-yellow ground is a big commitment and can fatigue on long sessions. Its page root is `position: fixed; inset: 0; overflow-y: auto` (an internal scroll container that hijacks document scroll): full-page screenshots and any scroll-position tooling don't work against it, and the hero's `min-height: calc(100vh - 96px)` leaves large empty yellow bands at tall viewports. White data zones do rescue table density, but everything outside them shouts. |
| **swiss-precision** (branch `worktree-wf_7011d721-755-3`, `1327ac5`) | Typographic poster: pure white `#FFFFFF` ground, strict **visible** hairline grid `#E4E6EA` (the rules are the design), ink `#101113`, yellow used surgically — `#FBD364` for the mark/highlights, `#E0B431` active underlines, never a background wash. One family, five roles: Inter Tight (poster 40–108px tight-tracked down to 11px caps labels). | Kinetic mail-merge headline: the hero headline live-merges list rows ("Dear James, … Fulton St.") with a row counter (1042 / 4,812) and hover-to-pause — personalization-as-the-product made visible; backed by a proof-card specimen and dense orders table. | Most austere of the four; "Swiss grid + giant grotesk" is itself a recognizable genre, so distinctiveness leans heavily on the merge-headline concept and grid discipline. Single-family type economy is elegant but gives fewer levers for dense-dashboard hierarchy. All-caps micro-labels at 11px flirt with legibility limits. Risk of reading cold/editorial rather than warm for a small-business audience. |
| **sunshine-brutalist** (branch `worktree-wf_7011d721-755-4`, `edf7a60`) | Chunky playful neo-brutalism: cream ground `#FFF7E6`, card `#FFFDF6`, thick ink borders `#221D11`, hard offset shadows, saturated yellow fills (full brand family), coral pop `#FF6B4A` + leaf green `#58B368` accents. Gabarito 800 (display) + Figtree (body). | Sticker sheet + press-physics: peel-and-drag stamp/sticker badges that snap back, and buttons that squash 3px into their hard shadow on press (springs, no blur, instant under reduced motion); "loud where it sells, quiet where it works" — the dense orders table deliberately drops to 1px rules and small type inside one loud frame. | Neo-brutalism is the trendiest (Gumroad/Figma-adjacent) and therefore the fastest-aging of the four; risks reading unserious for four-figure campaign spends. Hard borders + shadows everywhere is a heavy systemic commitment that gets noisy on complex screens. The table proves it *can* go quiet, but the quiet/loud split needs constant judgment per-surface — easiest system to apply badly. |
| **golden-hour** (branch `worktree-wf_7011d721-755-5`, `40171cb`) | Premium daylight SaaS: warm-white ground `#FAF7F2` (temperature, not pigment), glass cards (`#FFF` at 74% + blur, 1px translucent borders, large radii), ink `#221D12`, and the yellow family recast as **gold-as-light** — sheens, halos, gilded 1px edges, gradient light; never a flat yellow fill. Onest 600 (display) + Albert Sans (body). | A slowly-breathing volumetric sun gradient in the hero that leans toward the cursor (motion springs), plus rAF-throttled cursor-tracked gold sheen sweeping across every card; ink-primary buttons get a golden light sweep on hover. Fully static under reduced motion. | Most conventional of the four — restrained premium SaaS is a crowded look, and with the sheens missed (touch devices, reduced motion, screenshots) the brand yellow nearly vanishes into warm beige, which sits oddly against the new "yellow is required" rule. Per-card cursor-tracking JS is a real (if throttled) runtime cost multiplied across every card. Longest, heaviest page of the four. |

### Round-2 verification notes

- Merges: 4/4 clean, disjoint folders, shared files untouched (see above).
- `npm run typecheck:ui`: exit 0. `npm run typecheck:design-concepts`:
  exit 0. No fix-forward commits needed this round.
- All four routes + the new `/design-concepts` index rendered against a
  fresh `npm run dev` on `localhost:3010`; each route's own dev-badge slug
  ("CONCEPT ROUTE - <SLUG>") confirmed present in a chrome-devtools a11y
  snapshot **before** screenshotting (round-1's tab-stomping failure mode
  did not recur — this round used a single dedicated isolated browser
  context). Screenshots: `docs/temp/new-ui-screenshots/round2/{index,
  signal-yellow,swiss-precision,sunshine-brutalist,golden-hour}.png`.
- signal-yellow's fixed-root scroll container means its screenshot is a
  tall-viewport capture (1441x2053) rather than a true full-page capture;
  the other three captured full-page (~3200-3400px tall).
- Minor cosmetic inconsistency, not blocking: dev-badge casing/wording
  differs per concept ("· DEV ONLY", "· dev only", or bare slug).

**Stage-2 gate unchanged:** the owner records the winning slug (or a blend)
in `docs/temp/NEW_UI_DIRECTION_CHOICE.md`.

---

## Round 3 (2026-07-05) — four evolved directions after round-2 approval

### Owner's round-2 feedback

For the first time in this project, a round was **not rejected**. The owner's
verdict on the four round-2 directions: **"much better - build from these,
better interaction effects."** So round 3 is evolution, not replacement:
each direction descends from (or fuses) round-2 parents, keeps the brand-
yellow hard requirement and the light-first/modern constraints, and invests
specifically in richer, product-meaningful interaction effects — the one
axis the owner explicitly asked to push.

### Lineage of the round-3 directions

Built in isolated worktrees off `new-ui-001` (base `fa7f8f5`), one branch
per direction, shared files forbidden:

- **signal-press** (`worktree-wf_7598883c-380-1`, `e68253e`) — a **fusion of
  signal-yellow x swiss-precision**: signal-yellow's industrial print-floor
  energy and Anton/Archivo/Plex-Mono type stack disciplined by
  swiss-precision's grid rules and surgical yellow. Letterpress button
  states (hover lifts 1px, press drives 3px into the sheet), odometer
  stat counters, magnetic hover on CTAs, press-sheet specimen card.
- **sunshine-pop** (`worktree-wf_7598883c-380-2`, `6cd2a3f`) — **sunshine-
  brutalist evolved**: same cream/ink/hard-shadow bones, re-voiced as a
  "spring-loaded" sticker sheet. New type stack (Bricolage Grotesque 800 +
  Figtree + Spline Sans Mono), a giant MAIL IT thunk button, fling-and-
  snap-back stickers, tilt cards, springy switches, copy-hex color chips.
- **golden-standard** (`worktree-wf_7598883c-380-3`, `a854287`) — **golden-
  hour refined**, directly answering round-2's "yellow vanishes without the
  cursor" critique: "gold that stands without the cursor" — structural gold
  (standing panels, pills, gilded edges) instead of cursor-only sheens,
  plus count-up stats, self-drawing sparklines, liquid-gold button pours,
  a focus underline that pours left-to-right, and magnetic tilt cards.
- **kinetic-post** (`worktree-wf_7598883c-380-4`, `b5eba91`) — **swiss-
  precision in motion** (footer self-describes "FROM SWISS PRECISION"):
  the kinetic mail-merge headline kept and expanded into a full
  **split-flap airport dispatch board** for campaigns, with codified
  motion rules (flap 150ms halves / odometer digit strips / wipe buttons /
  hard 2px press detent / reduced-motion static fallback).

### Round-3 merge findings (clean again)

All four branches merged `--no-ff` into `new-ui-001` with **zero conflicts**
— all 88 files were `create`s, strictly under `app/design-concepts/<slug>/`
and `components/design-concepts/<slug>/`, no path overlap. The shared-file
hunt (`git diff fa7f8f5..HEAD --stat -- package.json package-lock.json
app/globals.css tailwind.config.ts app/layout.tsx next.config.mjs`)
returned **empty**. Post-merge, `npm run typecheck:ui` and
`npm run typecheck:design-concepts` both exit 0; no fix-forward commits
needed. The `/design-concepts` index now lists Round 3 above Round 2.

Routes (dev-only): `/design-concepts/{signal-press,sunshine-pop,
golden-standard,kinetic-post}`.

### Round-3 comparison table

From the agents' in-page rationale plus post-merge inspection (source +
rendered pages on `localhost:3010`, interactions exercised by hand).

| Direction | Lineage | Palette / type | Signature interaction | Honest trade-offs |
|---|---|---|---|---|
| **signal-press** | signal-yellow x swiss-precision fusion | Warm ink `#16150F` on white paper ground, brand yellows as snapped grid zones (`#FBD364` dominant, `#EAB308` rules/focus); Anton display + Archivo body + IBM Plex Mono meta. | Letterpress physics: hover lifts the slug 1px, press sinks 3px and the shadow collapses; magnetic hover on CTAs; odometer counters; re-runnable hero print animation (click the headline). | Inherited signal-yellow's `position: fixed; inset: 0; overflow-y: auto` root verbatim (tokens.module.css:26-29) — document scroll is hijacked, full-page screenshots capture only the viewport, and scroll-position tooling breaks. The fusion is confident but the loud-press voice still shouts more than swiss discipline quiets it. |
| **sunshine-pop** | sunshine-brutalist evolved | Cream `#FFF7E6` / card `#FFFDF6`, ink `#221D11`, full brand-yellow family, single coral pop `#FF6B4A`; Bricolage Grotesque 800 + Figtree + Spline Sans Mono. | The MAIL IT button — a big spring-loaded press with squash-into-shadow and a live-region payoff; fling-a-sticker-and-it-spins-home; rows nudge 4px; switches land with a thunk. | Still the trendiest/fastest-aging aesthetic, and "POP!" energy risks unserious for four-figure spends. Stat count-ups are scroll-triggered, so the a11y tree reports `0` values until the section enters the viewport — screenshots/snapshots taken early undercount. One transient dev-server "Fast Refresh full reload due to a runtime error" appeared during cross-route HMR churn; tab console was clean afterward and the route serves 200, but it went unexplained. |
| **golden-standard** | golden-hour refined | Warm daylight ground `#FBF8F1`, glass cards (`#FFF` 78% + blur), gold family used structurally (panels, pills, numerals `#EAB308`), ink `#211C11`; Onest 600 + Albert Sans. | Liquid-gold pour on primary buttons (gold fills up on hover, press dimples), copy-hex swatches, count-up stats + self-drawing sparklines, focus underline that pours left-to-right, springy tracked switch. | Directly fixes round-2's "yellow vanishes" critique, but it remains the most conventional premium-SaaS look of the four. Heaviest page again (largest screenshot at 3436px tall, most modules compiled); lots of per-card animation JS. Gold-as-structure walks close to beige-luxury cliche if the motion is missed. |
| **kinetic-post** | swiss-precision in motion | Pure white ground, hairline grid `#E4E6EA`, ink `#101113`, yellow as signal only (`#FBD364` flap flash, `#E0B431` wipes); Archivo + IBM Plex Mono, six codified type roles. | The split-flap dispatch board: click a row and its manifest expands (verified — row toggles to `expanded`/`focused`); the hero mail-merge preview cycles real list rows live (observed changing between snapshots); odometers, wipe buttons, hard 2px press detent, published motion-rules spec. | Most conceptually committed direction — if the flap metaphor doesn't land, the whole page is the metaphor. Constant ambient cycling (flaps, merge preview, odometers) is attention-taxing on long sessions even with hover-to-pause, and the board's mono-caps density flirts with the same cold/editorial risk its swiss parent had. Tallest page of the round (4251px). |

### Round-3 verification notes

- Merges: 4/4 clean `--no-ff`, disjoint folders, shared files untouched
  (diff vs `fa7f8f5` empty across all six shared files).
- `npm run typecheck:ui`: exit 0. `npm run typecheck:design-concepts`:
  exit 0. Index rewrite committed as `feat(new-ui): round-3 index update`.
- Per owner directive this round ran in the owner's **real Chrome window**
  (chrome-devtools MCP, tabs only, no isolated context, no extra windows).
  Each route's own "CONCEPT ROUTE - <SLUG>" badge was confirmed in an a11y
  snapshot before capture. Interactions exercised by hand: index card-link
  hover; signal-press magnetic CTA hover + headline print-animation click;
  sunshine-pop MAIL IT press; golden-standard gold-pour hover + swatch
  copy-hex click; kinetic-post split-flap row click (manifest expanded,
  merge headline observed cycling live).
- Screenshots: `docs/temp/new-ui-screenshots/round3/{index,signal-press,
  sunshine-pop,golden-standard,kinetic-post}.png`. signal-press is a
  viewport-only capture (1920x911) due to its fixed-root scroll container;
  the other four are true full-page captures.
- Side effect of using the real window: the still-open round-2 tabs
  auto-reloaded via HMR as round-3 routes compiled (visible as extra GETs
  in the dev log). Harmless, but it is where the one Fast Refresh warning
  surfaced.

**Stage-2 gate unchanged:** the owner records the winning slug (or a blend)
in `docs/temp/NEW_UI_DIRECTION_CHOICE.md`.
