# v48.23.6: linked STOP follow-ups, daily log by link, noise entry switch keeps values

Field feedback 4 Dec 2026 (linked air + noise pair, 0019185-003) and the earlier 0019401 noise wipe.

1. **Linked STOP follow-ups in order** (`followUps()` in the v48.20 linked STOP block):
   - Air first: end flow (when missing), respirator (worn / model / clean-shaven / fit-tested), comments.
   - Then one daily log for the worker.
   - Then noise: hearing protection, LAeq / LCpeak, and an optional meter photo.
   - Later works on every step, and whatever is left is listed once at the end.
   - Respirator and comments are now in `stillToEnter()`.
   - Single-sample STOP on a personal pump sample (not a blank, passive badge or static) asks the respirator question the same way, after the end-flow question; once per STOP, Later is fine (John t984u).
2. **Daily log shared by link** (`personTag`), not by typed name (untagged samples still match on name):
   - A photo on one sample fills the linked samples automatically (ref + audit).
   - Pages are merged, never replaced: a sample that holds pages is never overwritten.
   - "Photo attached" is only stored once a page is stored. Picking it, or Take photo on the STOP reminder, just opens the camera; cancelling leaves it waiting.
   - The reminder's Take photo opens the camera on the stopped sample, even if another sample is open.
   - There is one reminder per worker.
3. **Noise entry mode** (typed <-> from photo) keeps LAeq / LCpeak / LCeq.
   - OCR only writes a value it actually read.
   - A typed or corrected value is only replaced after the user confirms.
   - noise.js 48.23.6.

Tests: `ROOT=<worktree> node work/v48-23-6/linked-stop-dailylog.test.mjs`. Pixel 7 + Chromebook, offline, slow photo store, mismatched name spelling, single-STOP respirator (and none for passive / static). 80/80. All suites (v48-20 linked, v48-19c, v48-21, v48-23 slm, v48-19 noise, v48-6, v48-23-4 equip) pass; old 48.23 version pins updated to 48.23.6. Made-up data, Supabase mocked.
