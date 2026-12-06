# Grey out Mark event complete once the event is complete

Draft change, no version bump (bumped at publish). John t1054u, 6 Dec 2026: after the v48.23.10 screenshot of 0019406-001, "The mark complete button should grey out."

## What staff see
Once an event already shows the Event complete badge (`uploadReady`), the green "Mark event complete" button is disabled, uses the existing grey disabled style, and reads **Event completed** plus the Perth (AWST) date from the event audit entry "Marked event complete" when that stamp is present (e.g. "Event completed 27 Nov"). If there is no audit stamp, it is just "Event completed".

The same rule applies to hygiene, AFM, fit-test and vent events (every type that has this button). An event that is not yet marked complete is unchanged: the button stays green and tappable, and the existing incomplete-sample / unsigned-report gates still run on tap.

## Reopen
There was no reopen / undo-complete item in the event ☰ menu, and none is added. The menu is unchanged (Export, Print, Create COC, and admin Delete event stay as they are). `markEventUpload` is a no-op when the event is already complete, so a second tap cannot add another audit or reopen the Create COC prompt.

## Code
- `field.html`: helpers `eventCompletedAt`, `eventCompletedDay`, `eventCompletedButtonLabel`, `markCompleteButtonHtml` used by the event-page button. A late script is the outermost `markEventUpload` guard and a post-render paint (so a cached `fit-test.js` still greys the control).
- `fit-test.js`: `#fitMarkComplete` uses the same label and is disabled when the event is complete.
- No APP_VERSION / cache / `?v=` bump. No data or SQL changes. No Podio or Supabase writes.

## Tests
`ROOT=<worktree> node work/mark-complete-grey/complete-btn.test.mjs [pixel7|chromebook]`

`SHOTS=<dir>` writes screenshots. `BEFORE=1` only screenshots the unfixed button. Supabase is mocked; Podio is never called. Fixture job 0019406 is the sanitised live copy already used by the v48.23.10 lab-status tests (made-up extra events cover open / no-date / AFM / fit / vent).

Screenshots: `work/mark-complete-grey/shots/before` (v48.23.10) and `shots/after`.

## Full existing suite
Re-run 6 Dec 2026 against this branch (live app still v48.23.10; no version bump):
- New tests 42/42, lab-status 50/50, runner 10/10, SQL 21/21, and the v48.23.9-era suites whose behavioural checks all passed.
- The only failures are pre-existing pins that still expect `APP_VERSION === "48.23.9"` (24 checks across hide-create, storage-warning, unpool, dmirs, linked-stop, v48-19c, fixes, slm, equip-refresh, projlist). Those pins were already stale on main after the v48.23.10 publish. No behavioural failure was introduced by this change.
