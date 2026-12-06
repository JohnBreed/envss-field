# v48.23.8: one card per Podio project (no pooling by 7-digit job number in the UI)

Branch feat/v48-23-8-unpool-projects, stacked on fix/v48-23-7-badge-rpd-dmirs (PR #44). Not merged or published. Display only.
John t995u: "Projects with just a 001XXXX, and 001XXXX-001/002/003/004 etc should show as individual projects."

## What changed
- Project list (work/projlist/review.js): `uniqueByJob` no longer merges real Podio projects (`podio-<item id>` with a Podio item id) that share a job number. Each is its own card, headed with the full Podio title code (`0019185-001`; plain `0019185` when the title has no -NNN). Field-made duplicates, AFM stubs and old-style rows still collapse as before, and are dropped when the job has a real Podio project.
- Events on a card (`liveEvsOf`): when a job has more than one ACTIVE Podio project ("split" job) a card lists only its own project's app events, its own planned Podio rows (by the row's Podio `project` link, `projectItemId`) and its own AFM Podio rows. A job with a single active Podio project pools its closed siblings and field duplicate exactly as before (0017889, 0019219 behave the same).
- Project page (field.html): header shows the full code; "Planned in Podio" and the AFM "Start AFM from Podio" menu narrow to that project in a split job (`envssRowsForProject`). Wording says "this project" instead of "this job" only in a split job.
- Title line on the card drops the "001-" prefix ("Construction Sciences-HYG-ACA NSED-Bunbury Laboratory").
- Helpers in field.html: envssJob7, envssProjItemId, envssRealPodio, envssProjectCode, envssSplitJob, envssRowsForProject.

## Not changed
Event codes and numbering, Drive / Lab-Sync folders, SQL, data, `startFromPodio`, the Podio cache (still keyed by job number; filtered when read), auto-create (already linked by `projectItemId`). No Podio writes.

## Edge cases to know
- A planned Podio row in a split job with no Project link in Podio (and a reference that is not a plain code) shows on no card. Rows in a single-project job still all show.
- Events of a closed project or a field-made duplicate in a split job are not listed on any card (no such events exist for 0019185 / 0019300 today).
- "My jobs" / controller filters never change what a card lists.

## Tests
`ROOT=<worktree> node work/v48-23-8/unpool.test.mjs [pixel7|chromebook]` (56 checks; SHOTS=<dir> writes screenshots, BEFORE=1 only screenshots on the old build). Mock Supabase, made-up bare 0019185 project plus the live shapes read 6 Dec 2026.
Full suite: /workspace/run-suite.sh <root> <logdir>.
