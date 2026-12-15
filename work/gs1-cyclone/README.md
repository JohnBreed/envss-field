# v48.31.0 GS-1 cyclone + DP filter holder (feature/gs1-cyclone)

Built off main (v48.27.0, c59bf92). NOT published. Rebases after v48.28.0 (CoC lab@), v48.29.0 (RPD) and v48.30.0 (AFM case): expect textual conflicts in the version strings, the head comment at the top of field.html and sw-field.js.

- GS001..GS010 (ENVSS-CYC-GS###, SKC GS-1 single-inlet 10 mm, Cat. 225-105) are accepted as sampling heads: scanned (QR https://eq.envss.com.au/ENVSS-CYC-GS001) or typed (GS001).
- Diesel particulate (DP) samples get an optional "Filter holder (FC)" next to Sample head (t.holderId): an SKC 225-1 FC holder (ENVSS-FCH-FC### / FC001) and a GS-1 cyclone sit side by side with no warning. Scanning an FC code with the Scan beside Sample head on a DP sample fills Filter holder; non-DP samples are unchanged.
- DP001..DP010 (ENVSS-CYC-DP###) are SKC 225-8, not 225-105. The app had no text saying DP = 225-105; the new toast / help text states 225-8.
- No SQL: holderId rides in the sample payload (jsonb) like headId. CSV export is unchanged.

Test: ROOT=<worktree> node work/gs1-cyclone/gs1-cyclone.test.mjs chromebook  (Chromebook Chrome emulation, Supabase mocked)
