# ENVSS Field

Offline-first sample-train capture for Environmental Site Services.

## v48.23 (30 Nov 2026 AWST)

Not published yet (feature branch `feat/v48-23-slm`). New sound level meter (SLM) workflow for noise (NSEOC) events:
- Event level: choose "Measurement by SLM" or "Dose badge" (the dose badge flow is unchanged).
- SLM setup per meter (make / model, serial, lab calibration date; the type is always Type 1, stored without asking), a daily pre-calibration check per meter (audit stamped; a backfill keeps the original stamp), "Add another SLM", and an end-of-day post-calibration check.
- One "Add SLM measurement" button. A reading is Area or Task only: SLM used (last used on this device), date, start, stop, duration, LAeq, LCpeak, LCeq, optional LAmax / LA90 / LA10, overload %, SLM record ID, and "Noise description / source" ("Task / noise source" for Task). No shift, shift date, static location, START / STOP, fault, equipment damage or comments. shiftDate follows the measured date.
- Photo of the B&K 2250 Broadband screen fills the values (Start Time DD-MM-YYYY gives the date; duration = stop - start, cross-checked with elapsed); saved as `_meter_`. Spectrum Table photo fills LZeq 16 Hz to 16 kHz, saved as `_spectrum_`. Bands the page reads disagree on (or that only one read found) are cropped from the full-size photo, softened so the LCD dot grid averages out, and read again as digits; two agreeing crop reads decide the value. Any disagreement still marks the band "check against the screen". Band boxes stay locked until the photo is taken; typed bands are a fallback after the photo, never instead of it.
- Required items block Save & next and Done: LCpeak >= 140 dB(C) or LAeq > 110 dB(A) needs the Spectrum Table photo with all 11 bands filled and no flagged band left unchecked ("Flagged values match the screen" or retype); LAeq >= 85 dB(A) needs the affected-area extent and distance. Or void the reading with a reason (kept in the list and the audit log, never deleted).
- "Save & next" opens the next reading with the same SLM and Area / Task, the number one higher and the camera ready (phone). Compact one-line list. Older noise samples keep their screens.

Tests: `node work/v48-23/slm.test.mjs` (set `NO_OCR=1` to skip the real-photo reads). Reader timing: `node work/v48-23/spectrum-bench.mjs [photo ...]`.

## v48.22 (30 Nov 2026 AWST)

The Form 302 COC .xlsx now opens in desktop Excel. MPL had reported "corrupted file" on 0019145 and 0019185.
- ExcelJS 4.4 wrote `<sheetPr>` children in the wrong schema order. The template's default-only `outlinePr` is now dropped.
- `coc-xlsx-fix.js` (with JSZip from the offline cache) then puts font and rPr children in schema order, removes `editAs` from `oneCellAnchor` and makes Print_Area absolute.
- Cell content is unchanged. Details are in `work/coc-xlsx/NOTES.md`.

Tests: `node work/coc-xlsx/coc-xlsx.test.mjs`.

## v48.21 (30 Nov 2026 AWST)

Published 30 Nov 2026 (merge 1f8fa42). Six field-app fixes on v48.20:

1. Also-stop writes stop-time and status audits on the paired sample immediately, copies the end location, and refreshes the audit snapshot so opening that sample later does not re-log the same changes.
2. Audit `who` comes from the signed-in Google account, not a stale name in device storage.
3. Noise meter-screen photos are saved to Drive as `_meter_` (new files only; existing `_filter_` names are left alone).
4. "Use this rotameter for all airborne samples" skips passive badges (no pump, so no rotameter).
5. A new sample's shift date defaults to today (Australia/Perth), with Today and Tomorrow buttons beside the date. Multi-day events still accept either day.
6. Back-filling a noise calibration keeps the original by / login / device / GPS / time stamp. The later editor is recorded separately.

Tests: `ROOT=/workspace/v4821-work node work/v48-21/fixes.test.mjs`.


Live (after Pages is on): `https://johnbreed.github.io/envss-field/`

## Enable GitHub Pages

1. Open https://github.com/JohnBreed/envss-field/settings/pages
2. Source: **Deploy from a branch**
3. Branch: `main` / folder `/` (root)
4. Save. Wait a minute.

## Google Workspace sign-in

GitHub Pages is a static site. Google sign-in uses Google Identity Services in the browser. No server secret.

1. Google Cloud Console → APIs & Services → Credentials → Create credentials → **OAuth client ID** → **Web application**.
2. Authorised JavaScript origins:
   - `https://johnbreed.github.io`
   - `http://localhost:8080`
3. Copy the client ID into `config.js` → `googleClientId`.
4. Restrict the OAuth consent screen to the `envss.com.au` Workspace if you want.

After that, staff sign in with their Google Workspace account. The name and email stay on that device until they tap Sign out.

## Vent survey measurements (v48.19, `vent.js`)

Events linked to the Podio *Vent Survey Event* app (`podioEventKind: "vent"`) record measurements instead of samples:
anemometer make/model/serial once per event, then one measurement per extraction unit + location with a numbered
velocity list (m/s), automatic average/lowest/highest, optional "distance where velocity < 0.5 m/s", comments and photos.
Measurements are ordinary train rows (`trainKind: "vent"`, data in `t.vent`) so they save offline and sync like samples.
No COC (vent trains are left out of COCs on mixed events), no Podio writes, no Drive sheet fill: the event menu has
"Export vent survey CSV" in the Drive template's column order. Tests: `work/v48-19/vent.test.mjs` (Pixel 7 + Chromebook).

**Fume cupboard audit** (type `grid`, first on the Add measurement screen) walks the tester through
AS/NZS 2243.8:2014 in four steps, each citing its clause: (1) Unit details: location, F/C number, type, make/model/serial,
new or existing installation (A4.1.3 empty / A4.1.2 normal working conditions), empty or equipment inside (photo or plan,
A5), smoke source (air current tubes, A3), fan condition. (2) Smoke test (Appendix A), done before face velocity (A4.1.1;
a soft gate with a logged "record anyway"): A4.2(b)–(k) in order, each asked as a question (paraphrased, not the
standard's text) and answered with one tap G Good / S Satisfactory / D Dangerous (A5) or N/A (always needs a reason),
with the meanings under the buttons and an optional "Help me decide" matrix (rows = what the smoke did, cell = rating).
Each position has an optional "What did you see?" note and photos; the notes feed the A4.2(l) observations in the
Figure A1 record and CSV. Result = worst rating, compliant if all S or better (A6). Step 1 and 3 prompts are questions too. (3) Face velocity
(Appendix B): opening width × height (mm) sets the B4.2(c) grid (first/last lines 100 mm in, not more than 250 mm
vertically / 500 mm horizontally, fewest lines; 2000×1800 → 5×8 = 40, 600×500 → 2×3 = 6); a manual grid (default
4×7 = 28) has an optional reason that never blocks. Points are lettered A, B, C… across each row from top left (Figure A1
note 4); Enter moves to the next letter. Older records keep their stored "point N" keys and show "was N" beside the
letter (nothing moved). Readings are stored raw; reported figures add the anemometer calibration correction (Figure A1
note 3). cl. 3.1.2 indicator (average ≥ 0.5 m/s, no point < 0.3 m/s). (4) Summary: smoke result, face velocity result,
overall, and a Figure A1-style record. "+ Another condition on this unit" copies the unit details and opening.

**Anemometer** (once per event): Owned / Hired (supplier defaults to Airmet when Hired), make, model, serial, last
calibration date, calibration due date, correction (m/s at m/s) and a "Photo of calibration certificate" (stored on the
device and uploaded under `…/t/vent-cert-<event id>/`). Warnings, never blocks: due date before the survey date, missing
dates, last calibration over 12 months before the survey (B3), missing or non-numeric correction, no certificate photo.
Shown on the event page, in step 3, the summary, the Figure A1 record and the CSV.

The single-location Face velocity type stays on the Add screen. The event page shows a velocity summary table (with Smoke
and Overall). The CSV puts the 0019340 Sheet1 columns first (distance header in metres, (m); blank column A omitted),
then app-only columns (raw reading, correction, smoke, overall, location, installation, empty, anemometer owned/hired,
supplier, calibration dates and check), a Summary block with an anemometer line, and one Figure A1 record per audit.
Type picker pictures are freely licensed (credits on each card and in `assets/vent/ATTRIBUTION.md`), precached by
`sw-field.js`, with an SVG icon if a picture fails.
