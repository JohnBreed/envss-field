# v48.24 GPS map + tighter GPS (DRAFT, not published) — 12 Dec 2026 AWST

Branch `feat/gps-map-view` off origin/main add1214 (v48.23.13). field.html only. APP_VERSION not bumped (to be numbered at release).

## Built
- **Sample map** (Map button on Project events and on each event): Leaflet 1.9.4 (no API key), Satellite (Esri World Imagery) / Street (OSM) / Plain toggle; plain coordinate plot if Leaflet or tiles cannot load (offline).
  Pins only where startLoc/endLoc has finite numeric lat/lng (not 0,0). Best fix = lower acc of start vs stop (start while running). Accuracy circle, popup (ACA/AFM tag, event, sample, pump, cowl/head, location, status, ±X m), Open sample.
  Green pulsing = running, slate = stopped/complete, amber = not started. Active only = running + not started (kept between opens). "No GPS yet (N)" list with Open for ACA/AFM samples with no usable fix. Blanks and deleted samples left out. Read-only.
- **captureLocation(onBetter)**: watchPosition (enableHighAccuracy, maximumAge 0) up to 9 s (12 s if no fix at all), keeps the lowest acc, stops early at <= 8 m; Promise resolves with the best fix (old callers unchanged). START / STOP / Start all save the first fix at once (save()), then upgrade silently (saveQuiet) and add one "Start/Stop location refined … ±6 m (was ±35 m)" audit line. ACA and AFM use the same handler.
- **AFM pre-warm**: while an AFM sample (not blank / stopped / void) is open, a watchPosition runs only if location permission is already granted; stops on navigate-away, tab hidden, 15 s or <= 8 m. START/STOP use a warm fix (<= 20 s old) as the immediate first fix.
- Colour badges in gpsLines (<= 10 m Good, 10–50 m Fair, > 50 m Poor); the > 50 m warning text unchanged. No geofencing.

## Tests (Chromebook Chrome 1366x768 + 1920x869, Supabase mocked, geolocation faked)
`ROOT=<worktree> node work/gps-map/gps-map.test.mjs` → ALL PASS 78 (test-output.txt). Shots in shots/.
Deployment prerequisite: Android Chrome location permission must be **Precise** (approximate caps accuracy at ~1–3 km).

## AFM only (John, 12 Dec 2026 AWST: "We dont need Mapping for ACA samples, only AFM samples")
- Event screen: Map button only on AFM events (fibre type / -AFM- code, or an event holding a fibre sample). Hidden on ACA, noise and other non-AFM events; removed when navigating from an AFM screen to a non-AFM one.
- Project events screen: Map button only if the project has at least one AFM event / sample; the map is titled "AFM sample map".
- rows() returns AFM (fibre) samples only, so ACA / noise samples are never plotted and never listed under "No GPS yet", even with startLoc / endLoc.
- Unchanged: Leaflet Satellite / Street / Plain offline view, pin colours, Active only, accuracy circles, popups + Open sample, AFM No GPS yet list, and the tighter captureLocation / AFM pre-warm GPS upgrade.
- Tests: ROOT=<worktree> node work/gps-map/gps-map.test.mjs -> ALL PASS 102 (51 per Chromebook viewport: 1366x768, 1920x869).
