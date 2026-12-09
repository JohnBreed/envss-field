# v48.24.0: field fixes from the 9 Dec 2026 feedback (branch only)

Test: `ROOT=$PWD OUT=/tmp/v4824 node work/v48-24-0/fixes.test.mjs` (Pixel 7 and Chromebook viewports, mocked Supabase, no network writes).

Root causes (line numbers are v48.23.12 / origin/main `ad535f2`):

| | What happened | Root cause |
|---|---|---|
| A | Field-sheet reminders on another person's samples | `field.html:6268-6272`: the daily-log reminder interval scanned every synced sample and queued any whose last STOP audit was newer than this tab's start, with no check of who pressed STOP (`remind` 6257). |
| B | Phone jumped from 0019401 into 0019404 | `field.html:6234` `camFor` (Take photo on such a reminder) calls `openTrain` on the other job's sample; also the deep-link retry (`tryLink` 14914, timer 14930) kept trying for 10 min and could open a sample after the person moved on. |
| C | Event titles flip, "Invalid date-…" | One refresh runs the auto-create pass twice (`field.html:13731` with HYG rows from `v_field_hyg_events` read at 10222, then 13736 with those plus `v_field_podio_events` rows from `pullExtra` 13701/13735). An item in both views has two titles; `refreshLinked` (13314, title at 13328) applied each without a `last_edit_on` check. "Invalid date-…" is Podio's own calculated title when the start date is blank. |
| D | Audit names the wrong person | Same as A: the other person's device tapped Later on the reminder, so the audit correctly names that device. |

Fixes: A/B/D, C, 2, 3, 4, 5, 6, 7 (see commit messages). Fix 1 (end-flow pre-fill) is on hold (John is reconsidering it); end-flow behaviour is unchanged.
No database schema change is needed; no SQL in this release.

Known limits:
- The older v46 / v48.7 copy rule (same person tag, sample not started) is unchanged.
- Hand-arm vibration readings are new SLM items; noise report outputs have not been changed to treat them separately.
- The daily validation emails are server-side and unchanged.
- Nothing restores existing data: the 0019404 9 Dec start calibration, the photo on 0019404-HHMP-001 S5 and the 10 Dec calibration entered on 9 Dec are left for John to decide.
