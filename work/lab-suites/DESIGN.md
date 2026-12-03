# Lab suites as a contaminant (feat/lab-suites, 3 Dec 2026 AWST, NOT published)

Ask (John, 3 Dec): pick the lab SUITE as the contaminant, then tick the analytes to report inside it. The lab sees the suite on the CoC; spreadsheets, reports and validation show the analytes.

## Data (lab-suites.js, `window.ENVSS_SUITES`)
- 7 suites from Marisabel's sheet: VOC Air Suite 1 (8), 2 (31), 3 (76), 4 (92), VOC Alcohols Full Suite (10), Isocyanates (4), PAH (15). Suites 1-3 sit inside the next one up. Limits rechecked on 3 Dec 2026 against the official SWA WEL November 2025 PDF (John's copy).
- 121 analytes keyed by CAS, each with SWA WEL TWA/STEL (November 2025 official PDF), unit (isocyanates are mg/m3 as NCO), notations (Sk, RSEN, DSEN, OTO) where the official list has them, an existing SRS code where the app already has one, and a flag ("No WEL", "NTGC: no WEL", "Peak limit").
- Each suite is also merged into `db.catalogs.contaminants` as a pseudo-contaminant (`labSuite: true`, code `LS-VOC3` etc.) so `contam(t.contaminantId)` keeps working (name, flow tolerance, titles).

## On the sample
- `labSuites: [{code, name, analytes: [CAS ids]}]` is what the lab sees.
- `analyses: [{code: CAS, name, cas, suite: 'LS-VOC3', srs?}]` is what we report. Same shape as before plus `suite`/`cas`, so older readers (validation report, lab-sync, audit) keep working.
- `contaminantId` = first suite code (or the first plain analysis when there is no suite).
- A sample can hold more than one suite and plain analyses (e.g. INH) together.
- Samples with no `labSuites` are untouched.

## Phone-first UI (sample screen, "Add analysis" box)
- "Choose lab suite..." button, or type a suite or analyte ("cumene", "71-36-3"). An analyte hit opens the suite already used on that sample/event, else the smallest suite holding it, with the analyte ticked.
- Full-screen sheet: suite list -> analyte checklist (48 px rows, search, Select shown, Clear, WEL under each name, sticky Save N analytes). Re-opening a suite edits it. A sample's analytes are pre-ticked from the previous sample on the event that used the same suite (a note says so).
- On the sample the suite is one line with the analyte names under it, plus Edit and Remove.

## Where each output reads
| Output | Shows |
|---|---|
| CoC xlsx (buildCocV45c) and CoC send (coc-send.js gather) | one column per suite (`cocCodes`), plain analyses keep their own column. Frees columns: Form 302 only has room for 15. |
| Kit line on the sample | `VOC Air Suite 3 (Xylene, Ethylbenzene +3)` |
| "Export workbook CSVs" / "Export CSV" | contaminant cell = analytes ticked (joined with +) |
| Validation report | analyses names (already read `analyses[].name`) |
| Lab-sync | ignores unknown codes; VOC result matching is NOT built (see below) |

## Not done / needs decisions
Media and lab product code per suite (not in the source sheet), WEL pass/fail on VOC results in reports, SRS upload code mapping for analytes with no SRS code, lab-sync VOC columns, refresh of the older app solvent limits (see the sheet tab "App catalogue vs WEL"). Everyone must be on the new version before suite samples are created: older app versions show a suite sample's analytes one by one on the CoC.

## Tests
`node work/lab-suites/data.test.mjs` (data + model), `ROOT=$PWD node work/lab-suites/ui.test.mjs` (mock Supabase; Pixel 7 and Chromebook).
