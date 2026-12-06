# DRAFT DO NOT MERGE: AFM cards by Podio project, Podio AFM status, inline awaiting lab, label options, write-back (OFF)

Branch `feat/afm-podio-cards-draft`, based on main 451967a (v48.23.10). **No version bump.** Nothing is published, applied or sent.
Written on 6 Dec 2026 (AWST).

## What changes for staff (once John approves)
1. **One card per Podio project.** The AFM events come from Podio by the project's **item id**, not by pooling the 7-digit job.
   * A card shows all of its events in the current month, plus any earlier event that isn't done yet. It stays open until
     the month ends or its last event is done, whichever is later.
   * Events from closed projects drop off. For example, the closed Burswood-010 13 Nov event no longer lands on Perth Park-011.
   * AFM events are keyed by the Podio item id (`podioAfmItemId` / `item_id`) and **never by the reference text**.
     3309 and 3310 share `ENVSS-HAZ-AFM-0017889-002-20261202` and now show as two rows.
2. **Podio AFM status** shows on every AFM row and on the AFM event page, as Planned / COC sent to lab /
   Lab results in · report needed / Report generated / Report sent / Cancelled.
   * Report generated, report sent and cancelled count as **done**, so Perth Park-011 shows **10 of 13 events done**
     (it was "0 of 5").
   * Done events drop out of Next 7 days.
3. **Awaiting lab** is an inline line on the event, not a separate section. After the COC is sent it reads
   "Awaiting lab · results due Mon 7 Dec".
   * It is flagged only when more than 2 days have passed since Date Samples Submitted (or the event date if that's
     blank), e.g. "Lab results overdue · 3 days since Thu 3 Dec".
   * The card shows the flag if any of its events is overdue.
4. **Labels.** John chose the new short labels (6 Dec, 9:39 pm NZDT). `ENVSS_CONFIG.afmLabels` stays `"new"` (heading `0017889-011`, rows `AFM 11 · Boundary · Mon 7 Dec`, all samplers). `"old"` still gives the v48.23.10 labels for comparison.
   * The heading becomes `0017889-011`: job number plus the title's trailing `-011`, used only when the title doesn't
     already start with `0000000-000`.
   * Rows read `AFM 11 · Boundary · Mon 7 Dec`, using Podio's own event number and Optional Identifier.
   * Every sampler is shown, taken from all `sample-by` names on the Podio samples. The old pull kept only the first name.
5. **Change Podio status from the phone.** This is built but **OFF**: `ENVSS_CONFIG.afmStatusWrite: false` and the
   server switch `app_settings.afm_status_write = 'off'`.

## Proposed staff-settable statuses
These were read live from Podio AFM Event app 21120412 on 6 Dec 2026. Only options that do **not** press a Globiflow button are included.

| Phone action | Podio change | Allowed when Podio shows |
|---|---|---|
| COC is with the lab (confirm) | Send Lab Field Sheet/COC to Lab → **Confirmed - COC Sent to Lab** (opt 3) | Field Sheet/COC not sent |
| No COC needed (N/A) | Send Lab Field Sheet/COC to Lab → **N/A** (opt 4) | Field Sheet/COC not sent |
| Event didn't go ahead (cancel) | AFM Event Final Report Status → ***Event Canceled** (opt 6) **and** Generate Field Sheet/COC → **No Field Sheet Needed - Event Canceled** (opt 8) | Final Report not Generated |
| Undo: COC not sent yet | Send Lab Field Sheet/COC to Lab → Field Sheet/COC not sent (opt 2) | Confirmed - COC Sent to Lab / N/A, no samples-submitted date |
| Undo cancel | Final Report Status → Final Report not Generated (opt 2) and Generate Field Sheet/COC → Field Sheet/COC not Generated (opt 7) | *Event Canceled |

**These are never set from the app (refused server-side too):**
* Globiflow button options: Generate Field Sheet/COC, Send Field Sheet/COC to Laboratory, Generate Final Report and
  Send final Report to Client. These email the lab or the client.
* Office stages: Report Generated, Report Sent to Client, Invoiced, Confirmed - Report Sent to Client and No Report Required.
* The lab-upload script's stage: Lab Results Loaded - Final Report Needed.
* Deleted options.

## Write-back design (`supabase/functions/afm-status-write/`, NOT deployed)
* **Phone side (`afm-status.js`).**
  * A request is `{request_id, item_id, action, changes:[{field, from, to}]}`, where `from` is what the phone saw.
  * It is queued in `localStorage["envss-afm-status-outbox-v1"]` so it works offline, and shows as
    "Waiting to send to Podio".
  * It is sent when the phone is online and signed in. One request per event at a time. A request older than 24 h is
    dropped with a notice and never sent late.
* **Server side (`index.ts` + `core.js`).** The Podio app token stays in the Edge Function secrets
  (`PODIO_AFM_APP_TOKEN`, `PODIO_CLIENT_ID`, `PODIO_CLIENT_SECRET`) and never reaches the browser. The function:
  1. checks the staff JWT (@envss.com.au) and the server switch;
  2. validates the action and transition against the table above;
  3. is idempotent on `request_id`;
  4. **re-reads the Podio item**. If any field differs from what the phone saw, it returns **409 and writes nothing
     (Podio wins)**. For the two-field cancel, both fields are checked before either is written;
  5. maps the option text to the live option id and writes with `PUT /item/{id}/value/{field_id}?hook=false`, so no
     Globiflow flow fires unless `PODIO_HOOKS=true`.
* **Audit.** `envss_afm_status_writes` holds one row per request. It moves received → applied / conflict / denied / error and records:
  * who and which device;
  * Podio's value before the write;
  * the revision before and after.
  * Only the service role writes it, staff can read it, and rows are never deleted.

## SQL (NOT_APPLIED, each with a rollback)
| File | What it does |
|---|---|
| `afm_v48_24_01_v_field_afm_status_NOT_APPLIED.sql` | New read-only view: AFM events on active Occ Hygiene projects only, staff-gated. A test select ran in 31.6 ms and returned 22 rows. |
| `afm_v48_24_01_v_field_afm_status_ROLLBACK.sql` | `drop view if exists public.v_field_afm_status;` |
| `afm_v48_24_02_status_writes_audit_NOT_APPLIED.sql` | New audit table plus the `afm_status_write = 'off'` setting. Only needed if write-back goes ahead. |
| `afm_v48_24_02_status_writes_audit_ROLLBACK.sql` | Switch off; the audit table is renamed, not dropped. |

The app fails open without the view: a 404 or an empty result gives the v48.23.10 behaviour, and the test covers this.

## Tests
* `write.test.mjs`: the edge-function core with mocked Podio and audit (26 checks).
* `afm-cards.test.mjs`: browser tests on Pixel 7 and Chromebook 1366x768 (45 checks each). Supabase and the function are mocked.
* `work/v48-23-8/unpool.test.mjs`: the single-project heading check now expects `0017889-011` under the default new labels, plus a cheap in-session old-labels flip that expects the plain `0017889` heading.
* Plus the full existing suite (see the PR).

## Screenshots
`shots/before` is main 451967a and `shots/after` is this branch, both using the same live-shaped data.
* `*-list`
* `*-0017889-011-expanded(-2)`
* `*-0018811-awaiting-lab`
* `*-event-0018811-afm1` (after only)
* `*-old-labels-0017889-011-expanded` (after only, the "old" label mode)
* `*-write-on-actions` (after only, with write-back switched on in the test)

## One-event live test plan (needs John's yes; not done)
1. John picks **one** planned AFM event he is happy to change. A suggestion is a spare test event he creates in Podio
   on an active project, rather than a real client event.
2. Apply SQL 01 and SQL 02. Deploy `afm-status-write` with its secrets set. The Podio AFM Event **app token** must be
   added by John as a secret; it is a different app from Occ Hygiene 21851342.
3. Set `app_settings.afm_status_write = 'on'`. Turn the app switch on **on John's Chromebook only**
   (`window.ENVSS_AFM_STATUS_WRITE = true` in the Chrome console), with no publish. Steps 4-6 are on that Chromebook.
4. On that event, tap **COC is with the lab (confirm)**. Check that Podio shows Confirmed - COC Sent to Lab, that the
   audit row says applied, and that no Globiflow email went out.
5. Test the conflict path. Tap **Undo: COC not sent yet**, which puts the event back to Field Sheet/COC not sent.
   Then take the Chromebook offline (Wi-Fi off) and tap **No COC needed (N/A)**; it is queued as "Waiting to send".
   * In Podio, set Send Lab Field Sheet/COC to Lab to **Confirmed - COC Sent to Lab** by hand. This is not a Globiflow button.
   * Turn Wi-Fi back on. The app must say "Podio wins", the audit row must say conflict, and Podio must still show
     Confirmed.
6. Tap **Undo: COC not sent yet** to put the event back as it started. Set `afm_status_write = 'off'`. Report the audit
   rows to John.
