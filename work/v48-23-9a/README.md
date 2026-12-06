# v48.23.9a (draft, DO NOT MERGE) — Planned-in-Podio cards name the linked Podio project

John t1040u (6 Dec 2026): "This should be two separate projects" (0019300).

## What the data actually says (read-only, Podio + Supabase, 6 Dec 2026)
- Podio Occ Hygiene has only TWO 0019300 projects: **0019300-001 … Kewdale** (item 3397436768) and **0019300-002 … Hazelmere site** (item 3397905846). There is no bare 0019300 project. The app has the same two, both active.
- Three HYG events: item 149 (3397438335, 15 Dec) and item 153 (3397904726, 15 Dec) are BOTH linked to 0019300-001; item 170 (3401960862, 17 Dec) is linked to 0019300-002.
- The two headings John saw ("0019300-Nature Play…Kewdale" and "0019300-001-…453 Belmont Avenue") are the two events' free-text "HYG Event Reference" field, not two projects. That text is out of date / inconsistent in Podio (item 149 still carries the old bare title).
- v48.23.8 grouping is correct: 0019300-001 lists items 149 + 153, 0019300-002 lists item 170 (covered by work/v48-23-8/unpool.test.mjs, 56/56).

## Change (display only, 1 line in podioCard)
Under each planned-event heading: `Podio project: <title of the project the event is linked to>` (only when different from the heading). No grouping, event, code, sync or data change.

## Not changed
Grouping, event codes (per type on the job, John 28 Nov), Drive / Lab-Sync folders, SQL, Podio. No version bump in this draft (see PR text).

## Tests
`ROOT=<worktree> node work/v48-23-9a/podio-card-project.test.mjs [pixel7|chromebook]` (22 checks). Full suite: /workspace/run-suite.sh (logs in suite-logs/). Shots: shots/before (main v48.23.9) / shots/after.

## Data fix (NOT applied)
data_fix_0019300_event153_NOT_APPLIED.sql + _ROLLBACK.sql: only if John decides item 153 (app event -002) belongs to 0019300-002 and re-links it in Podio.

## App event <-> Podio item (for the 6 Dec question "event 002 must move to project 002")
- 0019300-ACA-NSED-001 = e-podio-3397438335 = Podio HYG item 149 (title "...453 Belmont Avenue"), Podio Project link = 0019300-001.
- 0019300-ACA-NSED-002 = e-podio-3397904726 = Podio HYG item 153 (title "...Kewdale"), Podio Project link = 0019300-001.
- 0019300-ACA-NSED-003 = e-podio-3401960862 = Podio HYG item 170 (17 Dec), Podio Project link = 0019300-002 (Hazelmere). Correct.
Podio (read 6 Dec 2026) has -002 on 0019300-001, so the app is following Podio. Re-link item 153 in Podio first, then the SQL above moves the app event.


## After John t1047u (live Podio re-read 6 Dec 2026 4:30 pm NZDT / 11:30 am AWST)
John did not move item 153 to 0019300-002. He split the work by Job Type and added a new HPFT event:
- 0019300-001: item 153 = ACA-NSED 15 Dec (keep app event -002 here); item 149 = HPFT only 15 Dec (retire the hygiene event -001).
- 0019300-002: item 170 = ACA-NSED 17 Dec (keep -003, update title/types); new item 177 = HPFT, no date (do not create a hygiene event).
Still exactly two projects; no bare 0019300. The previous move SQL is superseded.
Apply (only after John says yes): data_fix_0019300_align_podio_NOT_APPLIED.sql (3 event rows + 1 tombstone insert, 0 hard deletes).
Companion, also unapplied: view_v_field_hyg_events_add_job_type_NOT_APPLIED.sql so a later refresh can see Job Type and will not auto-create item 177 as hygiene.
