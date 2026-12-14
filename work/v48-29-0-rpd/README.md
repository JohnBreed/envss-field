# v48.29.0 RPD on site (respirators onsite) — DRAFT

Branch `feature/rpd-on-site` off main c59bf92 (v48.27.0 live). Not published, not deployed. **No SQL / no migration** (see Data).
Version: v48.28.0 is taken by the draft CoC Cc-lab@ / Podio copy branch (`draft/coc-cc-lab-podio`), so this is **v48.29.0**. If the CoC branch ships first, nothing here conflicts except the version pins in `work/**/*.test.mjs` (line-level) and the `sw-field.js` cache name, which are a trivial rebase.

## What John asked (14 Dec 2026, 5:30 PM AWST)
"You know how we have the HPD section to see what HPD is on site, can we do the same with RPD? For reusable it would also need the filter types, which could be several."

## How HPD works (what was mirrored)
* `hpd.js` (+ `hpd-library.js`), loaded by `field.html` after `fit-test.js`; precached in `sw-field.js`.
* **Event card** "Hearing protection onsite", only on events that include noise. Optional: not in `answerItems`, not on Mark event complete, not on Create COC.
* **Data**: `ev.hpd` on the event record, inside the existing `envss_events` payload (whole-payload upsert), so no SQL. Each change adds an `ev.audit` entry (field `hpd`).
* **Downstream**: the worker's own sample screen gets "Pick from the onsite HPD list", which fills the existing Hearing protection brand / style / class boxes on the sample. Nothing else reads `ev.hpd` (no CoC, lab-sync or Podio use).

## RPD on site (new `rpd.js`, same pattern)
* **Where**: event screen, card "Respirators (RPD) onsite", under the HPD card when both show. Shown on events that take airborne samples (any airborne sample, or an ACA / HYG-type job type, or an event with nothing recorded yet and no noise-only job types). Not shown on AFM (fibre), fit-test, vent survey or noise-only events. An event that already holds RPD data keeps showing it.
* **Entry fields**: Type (Disposable P1, Disposable P2, Half-face reusable, Full-face reusable, PAPR, Supplied air / airline, Other), Make (type-ahead of common makes), Model, Size (optional), Filters, Worn by (optional, airborne personal samples), Note (optional). "None onsite" is a valid answer (undo available).
* **Filters** (half-face, full-face and PAPR only; several allowed; disposables, supplied air and other show none). AS/NZS 1716 names, tick as many as are fitted:
  * Particulate: P1, P2, P3
  * Gas / vapour: A1, A2, AX, B1, E1, K1, Hg
  * Combination: A1P2, A2P2, A2P3, ABE1P2, ABEK1, ABEK1P2, ABEK1P3, ABEK2, Hg-P3, NO-P3
  * "Other filter" free text (brand / part number or a type not listed). Filters ticked and then hidden by switching to a no-filter type are ignored.
* **Data**: `ev.rpd = { v:1, status:"" | "none_onsite", items:[{ id, type, make, model, size, filters:[code], filterOther, filterPart, appliesTo:[trainId], note, addedAt, addedBy }], updatedAt, by }` on the event, inside the existing `envss_events` payload. No SQL needed, so there is no migration and no ROLLBACK file. Audit entries use field `rpd`. `filterPart` is reserved (not shown yet).
* **STOP respirator question**: unchanged. Both the sample screen (inside the Brand / model block) and the STOP "Respirator worn?" dialog (inside the Yes block) get "Pick from the onsite RPD list". Picking writes a one-line text into the existing Brand / model box, for example `3M 6000 series (half-face reusable, size M, filters A1 + P2)`, and fires the box's own input / change events, so the existing autosave, audit ("Changed Respirator brand / model"), completion gate (Yes needs a model), clean-shaven / fit-tested questions and the carry-across to the person's other samples work exactly as for a typed answer. The text stays editable. People ticked as "Worn by" see their respirator first. The respirator answer is not stored as a structured link to the onsite entry (the carry-across and `collectTrain` only keep `worn/model/shaven/fit`).
* **Kill switch**: `ENVSS_CONFIG.rpdOnsite = false` removes the card and both pickers.
* **No photos** in this version (HPD photographs the box; RPD is typed / picked). Easy follow-up if wanted.
* Filter names are labelled per AS/NZS 1716 naming as described by WorkSafe Queensland and a supplier guide (the standard itself is paywalled and was not read): worth a check against the standard before filter descriptions go in a report.

## Files
* `rpd.js` (new), `field.html` (script tag, version, changelog comment), `sw-field.js` (precache rpd.js, version, cache name), `config.js` (`rpdOnsite: true`), `noise.js` / `lab-status.js` (version strings), test version pins.

## Tests
* `node work/v48-29-0-rpd/rpd.test.mjs` (54 unit checks)
* `ROOT=$PWD OUT=work/v48-29-0-rpd/shots node work/v48-29-0-rpd/rpd-browser.test.mjs` (Chromebook Chrome via the repo's Puppeteer harness, Supabase mocked, 50 checks; screenshots in `work/v48-29-0-rpd/shots`)
* Regression: the existing suites (see PR).
