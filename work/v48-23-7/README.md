# v48.23.7: respirator question for passive badges at STOP, and the DMIRS-SRS mining rule

Branch fix/v48-23-7-badge-rpd-dmirs, from live v48.23.6. Not merged or published.

## 1. Respirator at STOP for passive badges (John t986u)
"Passive badges need respirator info too, whether they're linked or not."
- Linked STOP: unchanged. Badges were already asked.
- Single-sample STOP: `rpdAtStop` now asks for passive badges as well as pumps.
- Still skipped: blanks, static samples, noise, rejected samples, and samples whose respirator is already answered.
- Test: work/v48-23-6/linked-stop-dailylog.test.mjs, blocks 5 and 6.

## 2. DMIRS-SRS sets Mining job? Yes (FAM-62, John t983u)
- `podioIsMining(payload)` looks for DMIRS-SRS in the Podio job types, or in the type list of the reference (the part after -HYG-/-HAZ-).
- **On create** (auto-create, Start fieldwork from Podio, and the older startFromPodio fallback): sets minesAct true with an audit note. Every new event gets `minesRule: "dmirs-srs"`.
- **On Podio refresh**, minesAct is set true only when all of these hold:
  - the event was made under the rule (`minesRule`), or the opt-in switch `ENVSS_CONFIG.minesRefreshExisting === true` is on and the event is podioAuto;
  - it is not a fit event;
  - no person has answered Mining job? (checked in the audit).
- The refresh never sets No, and never turns Yes off when DMIRS-SRS is removed in Podio.
- **No backfill by default.** Events created before v48.23.7 have no minesRule, so they are left alone.
- Test: work/v48-23-7/dmirs.test.mjs.
