# Signed-in credit history revocation

**December 21, 2026 · P0.4 / B3 / B4 · Signed-in YLS checks passed locally.**
Follow-up to the [staff timeline](development-history.md#staff-credit-recovery-timelines).
Only disposable staff accounts and fictional supplier history were used.
The pilot, hosted access, payments, supplier traffic and AccuZIP trial stayed off.

- [x] Observe the original behavior with a signed-in timeline. Revoke the test role without reloading or switching tabs.
- [x] Verify removal without interaction. Test delayed or failed checks, refocus and stale responses.
- [x] Confirm both platform roles, a current signed-in denial and cleanup of the exact disposable accounts.
- [x] Run the relevant checks and record timing, limits and recovery.

## Redstone history through regular login

**December 22, 2026 · Revision 2026-12-22.9 · P0.0b / P0.4 / G1.** No Redstone credit details appeared after switching to a non-staff account. This check used the ordinary YLS **Sign In** dialog and account menu **Log out**. Both staff roles first saw six events. The [regular login test](../tests/reconciliation/regular-login.mjs) provisions only disposable profiles and never sets a YLS session.

| Local path | Observation after account change |
| --- | --- |
| Built-in browser, admin | Back and Forward on the real dashboard ended outside the staff area. Both separate history visits loaded fresh 403 denials. |
| Chrome, navigate away while still staff | Chrome discarded the original admin and super_admin pages. It reported cache flushes and a logout message (`BroadcastChannelOnMessage`). The new requests returned 403. Restores of a denial page do not count as staff restores. |
| Chrome, log out while history is open | The original admin page cleared before leaving. After user login, Back then Forward restored it twice. The original super_admin page passed Forward then Back. Both reloads returned 403. |

All four restores retained the original document and six-event display markers. Chrome reported `BackForwardCacheRestore` each time. Persisted returns and first-frame counts advanced from zero to two on each document. The observer found zero stale details at return, on the first frame or later. The signed-out component stayed denied without a new read until reload. The [cacheable test page](../tests/reconciliation/history-page.mjs) uses the same component and protected route as the dashboard. Only the separate page proved actual cache restoration. This measures page content, not screenshots retained by the operating system.

### Repeat regular Redstone login

1. Follow [regular account setup](#repeat-the-regular-account-switch) with `node tests/reconciliation/regular-login.mjs --local --redstone`. Use a clean browser. Keep the same profile and tabs throughout each switch.
2. Reload **Check session** independently at each step. Expect queue, original history, permission, Redstone history and permission to give 200, 200, 204, 200 and 204 for staff. Expect five 401 responses after logout and five 403 responses for the ordinary user. Fail on any unexpected response, including incorrect denial content or caching headers.
3. Check **Open dashboard → Redstone credit** and **Open Redstone history**. Verify the six events and record the separate page's document marker. Test leaving the page before logout. On another run keep it open until logout clears it. Use the regular header in the other tab. Do not disable the logout signal.
4. For Back first, choose **Leave history**. For Forward first, go Back. Sign in as the ordinary user. Return in both directions using the [history steps](#repeat-the-redstone-switch). Verify markers, stale counters and server reads. Reload to test fresh denial. Sign out, stop and verify cleanup.

## Redstone history after switching accounts

**December 22, 2026 · Revision 2026-12-22.8 · P0.0b / P0.4 / G1.** Back and Forward did not expose the previous account's Redstone credit. The same browser retained its pairing across each switch. Only disposable local users and the six fictional [Redstone events](yls-batching.md#redstone-credit-recovery-timeline) were used.

| Browser and first role | Back | Forward | Reload of credit view |
| --- | --- | --- | --- |
| Built-in, admin | Dashboard redirected. History request denied. | Denial page and fresh history denial | Denied |
| Built-in, super_admin | Fresh history denial | Dashboard redirected. History request denied. | Denied |
| Chrome, admin | Original document restored, clear | Browser discarded document, fresh denial | Denied |
| Chrome, super_admin | Original document restored, clear | Original document restored, clear | Denied |
| Chrome, new admin | Original document restored, clear | Original document restored, clear | Denied |

The two dashboard entries passed through the [admin layout](../app/dashboard/admin/layout.tsx) and returned 307 to the local denial destination. The development dashboard can reload on navigation. For an actual cache test, the [cacheable page](../tests/reconciliation/history-page.mjs) mounts the same Redstone component without the Next development connection. The HTML contains no credit facts. The protected API still uses private, noncacheable responses.

Each Chrome restore required all of the following evidence.

- The original document time origin, six-event display marker and Redstone supplier stayed unchanged.
- Chrome reported `BackForwardCacheRestore`. The persisted page and restore frame counters each advanced by one.
- No history appeared on return, on the first visible frame or in later insertions. A new Redstone history request returned 403 and the page showed an access denial.

Five restores met those criteria. The first admin Forward reported `CacheFlushed`, so it counted only as a fresh denial. A new admin and non-staff pair repeated Forward first. The browser also logged closed message-channel errors on the history and navigation pages. Their source remains uncertain. All expected access checks completed.

### Repeat the Redstone switch

1. Verify the local YLS gateway on 42440, an unused 3010 and zero disposable accounts. Start `node tests/reconciliation/verify-staff-revocation.mjs --local --switch --redstone`. Without the final flag the original AccuZIP exercise remains available.
2. In one browser, pair separate tabs through the printed start link. Enter the staff role and browser number in the terminal. Open **History exercise**. Reserve a tab for **Sign out**. Use **Open reconciliation → Redstone credit** for dashboard access and **Open Redstone history** for cache checks. Verify six events, an uncleared Redstone marker and 200 then 204.
3. For Back first, leave the displayed history through its link. For Forward first, use Back from the displayed history. Sign out in the other tab and verify 401. Enter `user` and the same browser number. Require a different signed-in user, an empty former session, unchanged roles and five 403 denials without data.
4. Return with Back or Forward. Check the original markers, denial and server read. After Back, use Back to the earlier navigation page and Forward into history. After Forward, use **Leave history** and Back. Check Reload separately. Never count a fresh request alone as a browser cache restore.
5. Enter `verify`, then `clear` before another pair or `stop` to end. Verify cleanup. Restart the isolated runner before changing browsers.

The runner holds its disposable sessions locally and leaves unrelated logins alone. It does not exercise the regular login dialog or hosted caching. See [development history](development-history.md#redstone-history-after-switching-accounts).

## Redstone timeline access

**December 22, 2026 · Revision 2026-12-22.7 · P0.0b / P0.4 / G1.** The local staff dashboard has a separate **Redstone credit** view. It shows a [fictional interrupted review](yls-batching.md#redstone-credit-recovery-timeline). The initial **Credit recovery** view still shows AccuZIP. The two histories never share a response.

The local GET route checks the current staff role on each request and excludes the deferred backup. The Redstone view sends `x-yls-credit-supplier: redstone`. A second read with `x-yls-access-only: 1` must return 204 before display. This check returns no credit data. The next check starts 200 ms after a successful Redstone check. A failed check clears the history. A stalled check expires the view 1.5 seconds after the last success while the browser is running. Hidden pages discard the details before restoration. A fresh result must pass another access check.

The header signals sign-out locally and to other same-origin tabs. The whole review panel closes on that signal, including Reload. This prevents a second request while sign-out is pending. A browser without cross-tab messaging still checks the server. Role removal uses these repeated checks. The measured timings below include the wait for the next check.

| Built-in browser on 3010, local YLS on 42440 | Time to hide from account change | Time from first denied browser check | Reload |
| --- | ---: | ---: | --- |
| Removed admin role while signed in | 262–299 ms | 5 ms | Statement access denied |
| Signed out super_admin in a second tab | 196–264 ms | 3 ms | Page unavailable, 404 |
| Removed super_admin role while signed in | 112–129 ms | 6 ms | Statement access denied |
| Signed out admin in a second tab | 126–214 ms | 18 ms | Page unavailable, 404 |

The interval brackets each local account operation between its start and completion. The isolated runner signed out on the server, so both sign-out rows measure the polling path alone. The dashboard stayed visible throughout each operation. The observer recorded zero focus or visibility changes before clearing and no later insertions. The queue, both histories and their two permission checks returned 403 after revocation and 401 after sign-out. No response included credit details. Neither role required a click in the observing tab.

To repeat, run [the isolated staff exercise](../tests/reconciliation/verify-staff-revocation.mjs) with `--local` after verifying the local stack and unused 3010. Pair only disposable accounts. Select **Redstone credit** and verify six entries, supplier redstone, no previous clear and no overflow. Use `revoke` with the first account, then `clear`. With a fresh account, use **History exercise → Sign out** in the second paired tab. Check removal against the terminal times, reload and use `stop`. Verify both accounts and profiles were removed. Do not reuse a real sign-in.

After adding the dashboard sign-out lock, the regular login runner detected an existing session in the built-in browser. It left that session untouched. Chrome started signed out. The regular YLS form signed in a disposable admin. **Redstone credit** showed the six events. On **Log out**, the dashboard immediately replaced both the timeline and Reload with **Staff review ended** before the sign-out request completed. A separate paired tab still recognized the admin during that first transition. It then verified signed-out status and 401 on its queue and default history checks. Back and Forward showed no credit details. Back hit a denied navigation, so this was not proof of a cached document restore.

The first two measurements preceded the Reload fix. The last two used the final dashboard with the roles reversed. All three runs removed their own disposable accounts and profiles, seven total. The local count returned to zero and port 3010 closed.

The earlier account-switch and browser cache results below concern AccuZIP. These measurements do not establish a fixed delivery time on other devices, hosted access, or a restored Redstone document from browser cache.

## Regular YLS login

**December 21, 2026 · P0.4 / G1 · Revision 2026-12-21.15.** Chrome on Windows used the regular YLS email form and the header’s **Log out** menu. The built-in browser had an existing login. The test refused that session and left it alone. Local Supabase ran on 42440. No live account, customer record or supplier was used.

| Check | Observed |
| --- | --- |
| Each of admin and super_admin | Profile and browser identity matched. Both saw all six fictional events in the regular reconciliation dashboard. Queue, history and permission returned 200, 200 and 204. |
| After header logout | Signed out, three 401 responses. Reopened email and password fields were empty with the password masked. |
| Sign in as a different ordinary user | Verified user profile and three 403 responses with the expected private, noncacheable denial. No credit details on Back, Forward or reload. |
| Restoring the original timeline | Chrome restored each role’s original six-event document with Back and Forward. Four confirmed restores. Zero stale events at return, on the first animation frame or subsequently. Each ended in the denial state. |
| Regular dashboard | A fresh Forward redirected to the unauthorized dashboard. An in-app Back to the prior layout denied the statement and withheld all history, but displayed the admin menu. After the route refresh fix both paths redirected without the stale menu. |

The original login dialog kept input values after sign-out in the same tab. Closing the dialog, signing out and leaving the page now clear form state, including password visibility and Remember me. A failed attempt still permits correction. The app refreshes the router cache on sign-out. No role policy changed. The dialog uses its generated accessible description.

The ordinary dashboard uses the Next development socket. Browser history can fetch a new page or reuse the app layout. To distinguish these cases from Chrome’s back/forward cache, a second local page mounts the same credit component and calls the same protected route with the ordinary session. Count only restores with the same time origin, a persisted pageshow, a measured frame and Chrome’s restore event. The four measured restores preceded the final router refresh change. The component and route were unchanged. In the last run Chrome flushed the cache and returned fresh 403s instead. Those navigations add no restore evidence.

### Repeat the regular account switch

1. Verify local YLS containers, an unused 3010 and no matching disposable profiles. From the repo root start `node tests/reconciliation/regular-login.mjs --local`. Use a separate signed-out browser. Stop on any existing login.
2. Open the printed loopback address. Enter three unique, disposable 28–56 character values in the masked controls. Keep them only in memory. Use **Prepare fixtures**, then enter `seed` and the displayed browser number in the terminal. Never put credentials in the terminal. The test provisions only three locally confirmed fictional profiles.
3. Use **Continue**. Open **Check session** in separate tabs using the links so they share the pairing. Use **Open YLS** and the regular sign-in form. Verify the staff role and all three status codes. Open the dashboard and select **Credit recovery**. Verify six entries.
4. For Forward, navigate Back from that dashboard. For in-app Back use **Back to Dashboard** first. In another tab open **Open credit history** and verify six events before **Leave history** or Back. Record the document marker. Use the header logout, verify 401s, reopen Sign In, confirm empty fields and sign in as the ordinary user. Verify 403s, then return on each history path. Check both directions and distinguish reloading from an actual restore. Repeat for the other staff role.
5. Log out and type `stop`. Verify each disposable identity and profile is gone, the fixture count is zero and 3010 is free. Abort on any discrepancy. Never clean up by a broad account pattern.

The wrapper restricts requests to the loopback exercise. It does not sign the browser in or inject credentials. This verifies local application behavior. It does not cover password managers, browser screenshots, hosted caching, production infrastructure or every browser.

## Staff to non-staff account switch

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.13.**
After either staff role signed out, a different signed-in user could
not see the previous account’s credit history through Back or Forward.
Both tabs kept the same browser pairing throughout each run.

| Local check | Administrator to user | Super administrator to user |
| --- | --- | --- |
| Built-in browser, two previously authorized dashboards | Back and Forward both redirected | Back and Forward both redirected |
| Chrome, original credit document | Back then Forward restored the original twice | Forward then Back restored the original twice |
| Credit read after each restore and on Reload | 403 each time | 403 each time |

Each original document displayed six fictional events. The four fresh
dashboard requests passed through the [YLS admin layout](../app/dashboard/admin/layout.tsx).
It returned 307 to `/dashboard?error=unauthorized` each time. The runner
served a static denial at that destination. No credit details appeared.

For the four Chrome restores we required `BackForwardCacheRestore`,
an unchanged document time origin, the original six-event marker and
increasing `pageshow.persisted` and first-frame counts. The observer
found no old credit details on return, on the first animation frame
or in later insertions. Each return made a fresh request as the second
user. In an earlier attempt Chrome discarded the staff document and
then restored a denial page. We excluded both visits from the count.

### Repeat the account switch

1. Use the [local setup](#repeat-locally) with
   `node tests/reconciliation/verify-staff-revocation.mjs --local --switch`.
   Pair two tabs and sign in as disposable staff from the test terminal.
2. Prepare the dashboard or credit page as in the [sign-out check](#repeat-the-sign-out-check).
   Keep one tab on the neutral page between history entries. Sign out
   using the other tab. Confirm an empty staff session and a 401.
3. In the terminal enter `user` followed by a space and the browser
   number. Wait for both identity verification and all three 403 checks
   before navigating. An early switch command was refused in testing.
4. Use Back and Forward in the history tab. Record the redirects or
   restored document evidence above. Test Reload on the credit page.
   Enter `verify` and require all checks again. Use `clear` for both
   accounts. Repeat for the other role. Use `stop` before changing browsers.

The [session check](../tests/reconciliation/staff-session.mjs) verifies
a distinct authenticated user, the default `user` role, the unchanged
staff role and an empty previous cookie jar. The [runner](../tests/reconciliation/verify-staff-revocation.mjs)
requires the exact `Admin access required` response and `private, no-store`
for the queue, credit history and permission-only reads. A signed-out 401,
missing profile or unpaired request fails that check.

These checks used local Supabase sign-in through the paired runner.
Chrome restored the real credit component in the [isolated test page](../tests/reconciliation/history-page.mjs).
The normal login screen, production hosting, browser thumbnails and
other dashboard panels remain outside this exercise.
See [verification and cleanup](development-history.md#credit-history-after-an-account-switch).

## Sign-out and browser history

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.12.**
Both test roles signed out in a separate tab after the other tab showed
six fictional events. The sign-out button used [Supabase sign-out](../tests/reconciliation/staff-session.mjs)
for the paired session. The runner verified that the session and its
cookies were gone, the platform role remained unchanged and a separate
credit request returned 401 without history.

| Local browser path | Administrator | Super administrator |
| --- | --- | --- |
| Built-in browser, YLS development dashboard | Back and Forward requested fresh pages. Both returned 404. | Both fresh requests returned 404. |
| Chrome, cached YLS credit component | Back then Forward restored the same document. Both reads returned 401. | Forward then Back restored the same document. Both reads returned 401. |

The four Chrome restores kept the original document time origin.
Chrome reported `BackForwardCacheRestore` and the page recorded
`pageshow.persisted`. The observer found no old details at restoration,
on the first animation frame or in subsequent insertions. Both earlier
Chrome attempts reported `CacheFlushed` for the credit documents.
Those fresh loads also denied access and were excluded from the four
cached results. One slow initial permission check withheld history.
We retried only after confirming the six authorized events.

The [test page](../tests/reconciliation/history-page.mjs) bundles the
actual credit component without the development connection. Only its
empty shell is eligible for caching. It contains no account or history
data. Credit reads use the same local YLS route and retain private,
no-store responses. The isolated tab control calls the same sign-out
method as the [YLS header](../components/layout/header.tsx) using an
in-memory session. This exercise excludes the normal header, other
dashboard panels, browser thumbnails, hosted accounts and real records.

**Regression.** A [test](../tests/reconciliation/dashboard.test.ts)
first found the prior credit in the document immediately after
`pagehide`. The component now commits removal synchronously on page
hide and when a tab becomes hidden. A restored view must check access
again. A delayed read from before sign-out cannot restore a denied view.

### Repeat the sign-out check

1. Follow steps 1 and 2 of the [local setup](#repeat-locally) through
   sign-in. Leave the staff role unchanged. Open **History exercise**
   in both tabs of the paired browser. Reserve one tab for **Sign out**.
2. In the other tab choose **Open credit history** and confirm six
   events. Record the document time origin. Select **Leave history**.
3. Sign out in the reserved tab. Wait for the signed-out confirmation
   and independent denial. In the history tab go Back to the credit page,
   Back to the earlier navigation page, then Forward to the credit page.
4. Use `clear` and sign in with the other test role. Reopen both
   navigation pages. This time go Back from the authorized
   history before signing out. After sign-out go Forward, choose
   **Leave history** and go Back. Check the document identity, restore
   counters, first frames, zero reinsertions and 401 responses. Record
   fresh loads separately. Never count a fresh 401 as a cache restore.
5. To check fresh dashboard requests use **Open reconciliation** and
   select **Credit recovery**. Place a dashboard on both sides of the
   navigation page. Sign out in the other tab and visit both entries.
   Stop the runner and verify cleanup as described below.

## Browser result

The original page checked access on load or return. The server denied
the demoted administrator, but the six events were still visible 7.45
seconds later. Reload cleared them.

The [timeline](../components/admin/reconciliation/credit-timeline.tsx)
now rechecks a nonempty response before display. While open, it starts
another check 400 ms after the last success. The [GET handler](../app/api/admin/reconciliation/credit-recovery/route.ts)
checks the current identity and platform role before returning an empty,
uncached 204. It reads no history for these checks. Denials and errors
clear the display. A separate timer clears it after 1.5 seconds without
confirmation. Switching away discards history and cancels pending reads.

| Final local browser run | Authorized events | Time from role update to removal | Events left | Reload |
| --- | ---: | ---: | ---: | --- |
| Administrator, desktop | 6 | 71–138 ms | 0 | Denied |
| Super administrator, 390 × 844 viewport | 6 | 240–280 ms | 0 | Denied |

Each range starts with the time from the database response to removal.
The upper bound includes the whole role update. A browser observer timed
removal on the same machine. Neither test had a focus or visibility change
during display. The credit, receipt, evidence and approval details disappeared.
The same user remained authenticated. A separate full read returned 403
without history, as did Reload. No browser errors or warnings appeared.

These are single observations per role. Earlier checks before the extra
pre-display check took up to 977 ms and 584 ms. Timing depends on the
check interval, server response and browser scheduling. A suspended
browser cannot run a timer. These tests establish automatic removal
in active local sessions. They do not establish instantaneous removal,
remote performance or erasure of copies already viewed.

## Two-tab exercise

**December 21, 2026 · P0.4 / B3 / B4 · Revision 2026-12-21.11.** The
test runner observed the existing application without changing its access
rules. Each pair shared one real local sign-in. Both tabs showed six
fictional events when authorized. The runner removed only the disposable
account's platform role. The session still identified the same account.

| Browser and role | Tabs at revocation | Removal after role change | Result |
| --- | --- | --- | --- |
| Built-in browser, administrator | Both visible | A 251–286 ms, B 477–512 ms | Both cleared without interaction and denied Reload |
| Chrome, super administrator | A hidden, B visible | B 168–189 ms | A was already clear. Both denied on return and Reload |
| Chrome, administrator | B hidden, A visible | A 81–93 ms | B was already clear. Both denied on return and Reload |

The built-in browser kept both pages visible. In Chrome, turning off
simulated focus for the test tabs allowed real visibility changes.
Each background tab removed the six events before revocation. No
credit-history responses appeared in its monitored network interval
while hidden. The active tab received 403 without a focus change.
An independent read under the same sign-in also returned 403.

In each completed Chrome run we switched four times after revocation,
twice to each tab. The observer checked the page when it became visible,
on the first animation frame and during subsequent changes. No credit,
receipt, evidence, approval or event list returned in any of the eight
checks. Every switch and both Reload actions per run returned 403.
These measurements cover the page content, not browser thumbnails,
frozen processes or copies made before revocation. They do not measure
hosted performance.

**Interrupted run.** A separate administrator check stalled while the
account was still authorized. The 1.5 second timer cleared the timeline
before the role changed. That run is excluded from the timings above.
Both tabs subsequently denied access. A fresh account passed the repeat.
Chrome logged extension disconnects and asynchronous message errors
during navigation. The message errors had no application stack. We
could not attribute them to a specific component. The built-in browser
reported no console errors in this exercise.

### Repeat the two-tab check

1. Use the setup below. Open the timeline in A, then follow the runner's
   start link in B in the same browser. Check that the browser numbers match.
   Do not create a second sign-in. Open the timeline in B.
2. Confirm A recorded a hide and lost its list. B must show six events.
   If both remain visible, count that as a separate simultaneous-view test.
3. Enter `revoke` with B untouched. Verify a fresh 403 for B, zero events,
   a still-authenticated session and the separate signed-in denial. A
   timeout before revocation must not count as an access denial.
4. Switch back to A without navigation. Require a recorded return, a
   first frame and no stale content or reinsertions. Check Reload. Repeat
   in B and switch again to each tab. Keep the original page timestamps.
5. Clear the account. Repeat with a new role and reversed tab order.
   Stop the runner and verify cleanup as below.

## Repeat locally

Use an authorized disposable-account exercise only. The standalone
[runner](../tests/reconciliation/verify-staff-revocation.mjs) mounts the
YLS page and GET handlers on loopback. It uses the real role checks and
[local password sign-in](../tests/reconciliation/staff-session.mjs).
The session cookie jar stays in memory behind a temporary browser cookie.
This isolates the exercise from existing logins. It excludes the surrounding
admin layout, regular login screen, hosted systems and live supplier data.

1. Verify the local YLS Docker stack on 42440 and a free port 3010.
   Run `node tests/reconciliation/verify-staff-revocation.mjs --local` from YLS.
2. Open the displayed loopback link and choose **Start local staff check**.
   In the test terminal enter `admin`
   followed by a space and the number on the page. Open reconciliation
   and select **Credit recovery**. Wait for all six events.
3. Enter `revoke` in the terminal. Leave the page alone. Check the removal
   time, zero focus changes, access denial and empty timeline. Check Reload.
4. Use `clear` to remove the account. Repeat with `super_admin` and the
   same browser number. Reload the dashboard before opening the second timeline.
5. Use `stop`. Verify cleanup of both the account and profile. If interrupted,
   confirm the exact disposable identity before cleanup. Never change other
   accounts or use a hosted project.

## Verification

For revision .12, all 24 focused tests and 12 entry and access checks
passed. Lint passed on all five changed source and test files. The
application, UI and test type checks passed. The offline build generated
114 pages with two existing Edge Runtime warnings. The designer preview
timed out in the first full run. It passed alone and again as part of
the full [953-test rerun](development-history.md#credit-history-after-sign-out).
The runner checked removal of six disposable accounts and profiles.
The final count was zero and port 3010 was free.

For revision .11 the standalone runner passed syntax, lint and six local
entry checks. Its start page serves one static link and sets no cookie.
The pairing, dashboard and history guards refused cross-site requests.
The start page refused framing. An unpaired dashboard request failed.
All 22 focused tests passed. All four disposable accounts and profiles
were removed, including the interrupted run. The final local count was
zero and port 3010 was free.

For revision .10 the local Windows working files passed 22 focused
checks and all 951 YLS tests. Full application, UI and reconciliation test
type checks passed. ESLint passed for the seven changed source and test
files. The focused checks include delayed reads, idle revocation, failed
checks, stale success, refocus and visibility changes. Both disposable
roles were removed after each run. The local database showed zero test
accounts remaining. The offline build used inert provider settings and
a simulated font response. It generated 114 static pages and listed the
dynamic reconciliation dashboard and credit history route. Two existing warnings
about `process.versions` in the Edge Runtime remain. All 28 checked local
links resolved. See [development history](development-history.md#signed-in-credit-history-revocation).

**Recovery.** If access cannot be checked, keep history hidden. Restore the
local service and reload only after verifying the staff role. No credit,
submission or payment needs to be repeated.
