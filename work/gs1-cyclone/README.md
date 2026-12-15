# v48.31.0 GS-1 cyclone + DP kit (feature/gs1-cyclone)

Built off main (v48.27.0, c59bf92). NOT published. Rebases after v48.28.0 (CoC lab@), v48.29.0 (RPD) and v48.30.0 (AFM case): expect textual conflicts in the version strings, the head comment at the top of field.html, sw-field.js, and the "Also start" line (v48.30.0 makes the identical edit: `chosen.filter(x => notStarted(x) && !startGaps(x).length)`).

- GS001..GS010 (ENVSS-CYC-GS###, SKC GS-1 single-inlet 10 mm, Cat. 225-105) are accepted as sampling heads: scanned (https://eq.envss.com.au/ENVSS-CYC-GS001) or typed (GS001).
- DP### cyclones are SKC 225-8, not 225-105 (the app never said otherwise; the toast / help text now state 225-8).
- Diesel particulate (DP) samples have a "Filter holder (FC)" box (t.holderId) beside Sample head. John, 15 Dec 2026 8:37 PM: BOTH an FC holder (FC###, SKC 225-1) and a GS-1 cyclone (GS###) are REQUIRED before START on a pumped DP sample (personal or static). Field blanks, passive badges, noise, AFM and non-DP samples are unchanged.
  - startGaps() wrapper (envssGs1) -> same gate for START, the fixed START bar, Start all and "Also start" (the forced path also re-checks startGaps).
  - Typed-but-unsaved values count: START calls collectTrain(), which reads #head and #holder; the pre-START checklist reads the live boxes.
  - Offline: pure local checks, no network.
  - A DP sample already running / ended without the kit (old app version): warning on the sample screen and a "warn" level CoC check (dp_kit_missing); never blocks START, STOP or CoC.
- No SQL: holderId rides in the sample payload (jsonb). CSV export unchanged.

Test: ROOT=<worktree> node work/gs1-cyclone/gs1-cyclone.test.mjs chromebook  (Chromebook Chrome emulation, Supabase mocked)
