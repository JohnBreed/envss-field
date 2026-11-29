# v48.20 additions (29 Nov 2026 AWST, on PR #39; not published)

| Change | Where | Why |
|---|---|---|
| Storage fix | `field.html` persist / v46 IndexedDB block | Sarah's phone (0019389, Andy Well) showed "Device storage is full". Every device keeps the whole team's events + samples in one localStorage entry (~5 MB Chrome limit); on 29 Nov that was 5.4 MB, 4.7 MB of it audit trails. The quick copy now keeps full records only while they wait to sync; synced events/samples keep their last 10 audit lines there (full trail in Supabase and in the full IndexedDB copy, which is restored on reload). A trimmed record that is edited rejoins the Supabase audit trail before it is sent. Old `envss-field-v04` copy moved into IndexedDB (removed from localStorage only after the IndexedDB write is read back). Podio event caches older than 14 days dropped. Uploaded photos pruned after 2 days (not 30) when storage is tight; unuploaded photos never pruned. Amber early warning from 70%; the red banner now says the backup copy exists (and falls back to the old wording if IndexedDB also fails). |
| Worker card | `field.html` (last script before coc-send.js) | John t849u. First name + Occupation (SRS search on Mines Reg jobs) + Last name moved to the top of every personal sample (inputs moved, not copied). START needs first name + occupation only. |
| Last name / Sex optional | `field.html` startGaps / answerItems, `noise.js` startGaps | Last name no longer blocks START; Sex no longer holds the sample status back (still shown and saved). |
| IRSST on noise | `field.html` v34 mineCodesHtml | IRSST category hidden on noise samples (Mines Reg SRS box). |
| Dose-badge calibration | `noise.js` calCard / input handler, `field.html` calOk + halfCalibration | B&K Type 4448 shows "CALIBRATE ? OK 94.0 dB" then "CAL OK 94.0 dB", no separate reading (Ben, 24 Nov photos). Dose badges now record the level (defaults 94.0) + a "Dosimeter showed CAL OK" tick; SLMs keep level + reading. Level + CAL OK satisfies the 1 Dec start-of-day calibration gate and the auto-update "half entered" check. |

Tests: `ROOT=$PWD node work/v48-20/storage.test.mjs` (18), `ROOT=$PWD node work/v48-20/features.test.mjs` (26, Pixel 7 + Chromebook).
Probe: `ROOT=$PWD node work/v48-20/start-probe.mjs airborne_personal yes` lists every field and its page position on a phone.
Regression run on this branch: v48-19c 68, v48-19 178, noise 145, multi 105, v48-18 52, v48-17 21, v48-16 83, v48-8 57, v48-9 50, v48-7 193 (all pass).
