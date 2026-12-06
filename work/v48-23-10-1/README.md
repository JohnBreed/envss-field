# v48.23.10.1 - lab status at the project level

Rolls the event / sample lab stage (envss_lab_status, envss_lab_events, lab-status.js) up to the project: home list cards,
the "Awaiting lab / report" group, and the Project events header. DOM only, read only. No SQL, no new tables, no Podio writes.

Switches: `ENVSS_CONFIG.labChips = false` (everything off) or `ENVSS_CONFIG.labProjectChips = false` (project roll-up only; event/sample chips stay).
`ENVSS_CONFIG.labAwaitingFlagDays` (default 2) sets the awaiting-lab flag threshold.

Rules
- Event rank: 0 awaiting lab (CoC created, nothing receipted) | 1 at lab | 2 results in | 3 report drafted | 4 report issued | none (not lab-bound).
- The project shows its least advanced lab-bound event, with counts. Events with no CoC, no lab rows and no report stage show nothing (ALS / Intertek jobs are never "awaiting").
- Report stages follow the Podio project status (Report Pending / Report in Review = drafted; Closed / REPORTING COMPLETE = issued).
- Flag "awaiting lab N days": CoC created N AWST days ago, nothing receipted, N >= 2.
- No app lab rows but Podio says Lab Results Pending: muted chip "Lab results pending · Podio" (never "awaiting lab").
- Lab tables not loaded / 404: no app-derived claims.
- The lab group is re-ordered (DOM only): overdue first, then least advanced. Header shows the counts.

Tests: `ROOT=<worktree> node work/v48-23-10-1/rollup.test.mjs [pixel7|chromebook]` (39 checks per width). `BEFORE=1 SHOTS=<dir>` against the v48.23.10 tree takes screenshots only.
