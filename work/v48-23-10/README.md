# v48.23.10: lab-stage chips beside the field badge (DRAFT, not published)

Written 6 Dec 2026 (AWST). Based on v48.23.9 (`feat/v48-23-9-hide-manual-create`, PR #46, not merged when this branch was cut).
John: "YEs to lab status badges too" (t1035u). Q2 answered earlier: the CoC chip is event-level from the Form 302 "Create COC" audit.

## What staff see
- **Sample rows and the sample page:** a second chip after the unchanged field badge.
  - `At lab · PHK2288 · due 8 Dec` (the due date is the lab's own calendar date).
  - `Results received · 422654`.
  - A small `⚠ lab check` when the runner flagged something; the reason is shown on the sample page and in the event's Lab check panel.
- **Event page header:** the full trail.
  - `CoC created 27 Nov` (Perth date of the event audit "Create COC" entry; "Create COC blocked" does not count).
  - One chip per lab batch (`At lab …`, `Results n of m · batch`, `Results received · batch`).
  - `Report drafted` / `Report issued`.
- **Project page event cards:** one chip, the furthest stage.
- **ALS / Intertek:** no chips until there is a parser.
- **Where nothing shows:** nothing appears when the SQL is not applied, when signed out, or on error. Offline, the last device copy is used.

## How it is built (data safety)
- **One new file, `lab-status.js`, loaded last.**
  - It wraps `render` and paints the chips into the DOM after each render.
  - `displayStatus()`, `badge()`, `eventBadge()` and every render function are unchanged.
  - The test compares every field badge and the sample filter counts with chips on and off.
- **Read-only.** It only makes REST GETs of `envss_lab_status` (`superseded_at=is.null`, jobs on this device) and `envss_lab_events`.
  - Polls every 5 min and when the app comes back into view.
  - After a fetch it repaints the DOM only, never a full render, so nothing being typed is disturbed.
- **Kept out of synced data.** Lab data lives in `window.envssLab` and the `envss-lab-status-v1` localStorage cache. It is never put in `db` or in `envss_trains` / `envss_events` payloads, so device sync and 3-way merges are untouched (tested).
- **Kill switch:** `ENVSS_CONFIG.labChips = false`.
- **Other file changes:**
  - field.html: version and one script tag only.
  - sw-field.js: VERSION / CACHE and `lab-status.js` added to the offline cache.

## SQL (NOT applied)
- `work/lab_v48_23_10_01_envss_lab_status.sql` and its rollback `work/lab_v48_23_10_01_envss_lab_status_rollback.sql`.
  - Two new tables, RLS on.
  - SELECT for signed-in staff via `public.is_envss_staff()`, nothing for anon.
  - The service role (Lab-Sync runner) gets select/insert/update only.
  - DELETE and TRUNCATE are revoked even from the service role: corrections set `superseded_at`.
- `work/v48-23-10/backfill/lab_v48_23_10_02_backfill_0019406_0019064.sql`: the two test jobs only (37 sample rows, 1 unmatched-receipt row, 2 event rows).
- Tested in a local PGlite database (`sql.test.mjs`, 21 checks): applies twice, backfill idempotent, anon denied, non-staff see 0 rows, staff see all, no client writes, no deletes, a stage change supersedes the old row, rollback.

## Runner (NOT installed in /workspace/lab-sync-runner yet)
- **`runner/lab-sync-core.js` (labsync3) and `runner/lab-sync-core.patch`:**
  - `fieldKind` now treats `kind=blank` or `status=field_blank` as a blank whatever the pump mode.
  - `not_used` is never sent.
  - The same fix is in the repo copy `lab-sync-core.js`.
- **`runner/export-field.sql`:** adds `event_id`.
- **`runner/lab-status.mjs`:** builds the rows from the runner's parsed emails and staged field samples, and writes an upsert SQL. It never runs SQL.
- **Effect of the fix on the next Lab-Sync run.** Only the runner-created Lab-Sync sheets change; no job files.

  | Job | Effect |
  |---|---|
  | 0019406 | +2 matched (IESS123 / IESS130 blanks, unmatched list cleared) |
  | 0019145 | +4 matched (blanks IESS98, IESS111, ESSDP27, ESSDP37). App blanks 4359 / 4360 now show as "no receipt entry" next to receipt 4259 / 4260: a likely ID mismatch to check |
  | 0019185 | +3 to receipt, +1 to results |
  | 0019358 | +7 matched |

- The existing runner tests (44) pass with the patched core.

## Assumptions for Q3 to Q8 (John: overrule any of these)
- **Q3 Report stage:** read-only from the Podio project High Level Status, copied by the runner into `envss_lab_events.report_stage`.
  - Report Pending / Report in Review = **Report drafted**.
  - Closed / "REPORTING COMPLETE, DO NOT SEND UNTIL PAID IN FULL" = **Report issued**.
  - No Drive scraping, no office tick for now. No Podio writes.
- **Q4 Blanks:** blanks made from a personal train (kind blank, mode personal) count as blanks. 0019406 IESS123 / IESS130 show At lab on PHK2288.
- **Q5 0019064 sample 22:** shows Results received (matched by sample ID on the results) with a lab check: the receipt lists 274545, likely a typo on the lab receipt. Leading-zero matches (0683 = 683), which John accepted on 30 Nov, stay quiet.
- **Q6 ALS / Intertek:** no chips until a parser exists.
- **Q7 Backfill:** after the SQL is approved, backfill only 0019406 and 0019064 first. Then the runner writes rows on its normal runs.
- **Q8 Release:** unpublished v48.23.10 after v48.23.9, as a draft PR. No publish until John has seen the screenshots and says yes. v48.23.11 (office accept, auto-tidy) follows separately.

## Tests (6 Dec 2026 AWST)
- **`lab-status.test.mjs`** (Chromebook 1366x768 and Pixel 7 412x915): 50/50 pass, output in `test-output.txt`. It covers:
  - the chips on 0019406 / 0019064;
  - blanks;
  - ALS and superseded rows ignored;
  - no CoC on 0019064;
  - the report chip;
  - sample 22 flag;
  - field badge and filter counts unchanged;
  - no clipping / overlap / sideways scroll;
  - GET only;
  - no lab data in db or sync payloads;
  - offline from cache;
  - SQL not applied (404) fails open;
  - no page errors.
- **`runner.test.mjs`:** 10/10 pass.
- **`sql.test.mjs`:** 21/21 pass.

Screens: `shots/before` (v48.23.9, same data) and `shots/after`, for project-0019406, project-0019064, event-0019406, event-0019406-blanks, event-0019064, event-0019064-sample22, sample-0019064-22 and sample-0019406-IESS123-blank, each at chromebook and pixel7. `shots/after` also has event-0019406-sql-not-applied.

**Fixture:** `fixture.json` is a whitelisted copy of the live 0019406-001 / 0019064-001 samples. Names, DOB, sex, company and comments are replaced; train audits, GPS and photos are removed. The "Changed in Podio … no longer in Podio" banner in both shot sets comes from the empty mocked Podio views in the test, not from this change.
