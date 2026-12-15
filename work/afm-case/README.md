# AFM case / stand (feature/afm-case, v48.30.0, 15 Dec 2026)

John, 15 Dec 2026: the AFM stand sits in the AFM case, so they are one physical unit and one field, "AFM case / stand". It applies to static samples
(hygiene airborne static, pumped or passive badge) and AFM event pump samples. There is room for only ONE pump per case / stand, so only one PUMPED sample
may hold a given case / stand; static passive badges may share the pumped sample's case / stand. No "same stand for all".

## Label code
Equipment Bot asset register (Supabase luyprcmjyruznluboyms, equipment_assets, read-only): type code **AFM**.
ENVSS-AFM-C001..C030 = "AFM Static Case Cxxx", ENVSS-AFM-S001..S030 = "AFM Static Stand Sxxx" (C001-C003 and S010-S019 had label_status = Yes on 15 Dec 2026).
QR payload: https://eq.envss.com.au/ENVSS-AFM-C001 (the case / stand serial is a letter + 3 digits, so it does not match the generic /ENVSS-[A-Z]{3}-\d{4,}/ pattern).
The type code is the single constant AFM_CASE_PREFIX in the "v48.30.0 AFM case / stand" script block of field.html (ENVSS-<AFM_CASE_PREFIX>-<C|S>###).

## Behaviour
* Field: `#afmCase` on the sample card (after Pump serial), with a Scan button (live camera, photo, typed) using the existing scan infrastructure (mode "afmcase", rear camera, BarcodeDetector) or type C001 / S010 / ENVSS-AFM-C001.
* Stored as `afmCase` = the full asset code (ENVSS-AFM-C001) on the sample record, so it syncs in envss_trains.payload (jsonb) like the other equipment fields. No database change.
* Audit: "Changed AFM case / stand" / "Cleared AFM case / stand". Locked like other answers once a sample is stopped.
* Clash rule: a second live PUMPED sample (not rejected / fault / void / not used / deleted) with the same code on the same shift / day (any event on the device), or overlapping start/stop times, is refused when typed or scanned (no override), listed as a START gap, and, on an AFM event, a hard check (Create COC blocked) if two devices picked the same one.
* Passive badges never clash and never count as the holder.
* Pump / head / cassette / cowl scans refuse a case / stand code; the case scan refuses pump, cowl, DU, head, rotameter and other asset codes.
* Shown on: sample card, sample row summaries, kit line, both CSV exports (afm_case_stand is the last column; existing columns unmoved; noise sheet unchanged).
* Config: AFM_CASE_REQUIRED = true (John, 15 Dec 2026): a pumped static ACA sample or AFM event pump sample cannot START without a valid case / stand. Field blanks and static passive badges are exempt. Every START path (START, Also start, Start all, late link) goes through startGaps. A started-without-case sample (old cached app) raises a warning, not a block, in the AFM event checks.

Tests: work/afm-case/afm-case.test.mjs (Chromebook viewport, Supabase mocked).
