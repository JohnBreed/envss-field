# v48.26 storage fix: IndexedDB-first device store (draft, 13 Dec 2026 AWST)

John hit the red "Quick device storage is full" banner on v48.25.0 (Chromebook, 13 Dec 2026).

## Root cause (measured on Supabase, 13 Dec 2026, read-only query)
The quick copy (`localStorage` key `envss-field-next-v32`) holds the whole team's data. Even with the v48.20 last-10 audit trim it needs ~5.5 M characters, over Chrome's ~5 M per-site limit:

| What | Rows | In Supabase | In the trimmed quick copy |
|---|---|---|---|
| Samples (`trains`) | 876 | 9.8 M (8.3 M audit) | **3.8 M** (2.3 M is the last 10 audit lines, 1.5 M sample fields: person, noise, dailyLog, photoRefs …) |
| Fit reports | 41 | 1.3 M | **1.3 M** (0.88 M client signature images `sigClient`, 0.26 M OCR word boxes) |
| Events | 74 | 4.7 M | 0.32 M |
| Projects (active) / deletions | 61 / 152 | — | 0.02 M / 0.03 M |

So every save's `localStorage.setItem` threw `QuotaExceededError`. The full IndexedDB copy (`envss-field-v46` / `state`) was still being written, so no data was lost, but the banner showed on every device with the full team history.

## Fix
- IndexedDB `envss-field-v46` / `state` is the primary full device copy (written after every save, as before).
- `localStorage` keeps a bounded quick copy (`QUICK_BUDGET` 2.5 M characters). When everything does not fit it becomes *partial*:
  every event, project, deletion, hire and catalog, plus every sample / fit report that is pending or not yet confirmed by Supabase, is always kept in full;
  synced samples / fit reports are kept newest first until the budget is used; the rest are listed in `_omitted`.
- Partial mode only starts once an IndexedDB write has been read back this session (`_envssIdbVerified`), so nothing leaves `localStorage` before IndexedDB holds it.
- On reload omitted records are filled back from IndexedDB, only when they match their last synced hash (an older copy is never re-sent; Supabase supplies it on the next pull).
- No IndexedDB write happens before the restore finishes (`_envssHydrated`), so a half-loaded copy never overwrites the full one.
- Red banner only when IndexedDB fails (or the device itself is out of space) and the quick copy is not complete on its own.
- Read-only second tab: its "back to the device copy" also refills from IndexedDB.
- A trimmed record that is edited keeps its "trimmed" mark across reloads (no false "Merged with a newer copy" line).

## Tests
`BASE_ROOT=<origin/main worktree> work/v48-26-storage/run-suite.sh` runs `storage-idb.test.mjs` (36 checks) plus the existing suite.
