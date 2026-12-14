# v48.28.0 (DRAFT, not deployed): CoC send Cc lab@ + Podio copy

Branch: draft/coc-cc-lab-podio (from origin/main c59bf92). Nothing here is live.

## What it does
1. Every CoC send now has Cc lab@envss.com.au (To = the lab, From = fieldapp@, Reply-To = lab@). Only lab@ is allowed as Cc, enforced in the DB constraint, the guard trigger (auto-fill), the Apps Script worker and the app default (coc-send-core.js labCc).
2. After a successful send the worker uploads the CoC PDF and xlsx to the event's Podio project item and posts a short comment. The result is stored in podio_* columns on the send row. A Podio failure never changes the email status. Failed copies are retried (max 3 tries, within 24 h, 3 min apart).

## Deploy order (each step needs John's OK)
1. Create a rollback-vN git tag of the live app (standing rule).
2. Worker: add Script Properties podio-client-id, podio-client-secret, podio-occ-hygiene-app-token. Run checkPodio() (read-only). Push work/coc-send-worker/Code.gs. The worker tolerates the old DB, so it goes first.
3. DB: apply work/v48-28-0-coc-cc-podio/coc_v48_28_01_cc_lab_podio_copy.sql. Rollback: ..._ROLLBACK.sql.
4. Publish the app (shows the Cc line, sends cc_addr).

## Tests
node work/coc-send-worker/worker.test.mjs (47)
node work/v48-28-0-coc-cc-podio/sql.test.mjs (37)
PGLITE=<path> node work/v48-25-0/sql.test.mjs (43)
ROOT=$PWD node work/v48-19/coc-send-core.test.mjs (63)
ROOT=$PWD OUT=/tmp/x node work/v48-19/coc-send.test.mjs chromebook (87)
