# v48.28.0 (DRAFT, not deployed): CoC send Cc lab@ + copy to the Podio EVENT item by Email to item

Branch: draft/coc-cc-lab-podio (from origin/main c59bf92). Nothing here is live.

## What it does
1. Every CoC send has Cc lab@envss.com.au (To = the lab, From = fieldapp@, Reply-To = lab@). The table stores only lab@ in cc_addr (constraint + guard auto-fill).
2. Just before sending, the worker finds the event's Podio item (event_id "e-podio-<item>[-suffix]", else envss_events payload.podioItemId / podioAfmItemId), checks the item is in HYG Assessment Events (24280319) or AFM Event (21120412), and reads its generic Email-to-item address (GET /email/contact/item_comment_app/item/{id}, read only). If the address passes a tight *.podio.com pattern it is added to the Cc header after lab@. Podio then files the email and its attachments on the event item as a comment.
3. If anything fails (no Podio link, no credentials, Podio error, bad address) the email still goes with Cc lab@ only, and podio_status / podio_message on the row say why. The earlier Podio file-upload path is removed.

## Deploy order (each step needs John's OK)
1. Create a rollback-vN git tag of the live app (standing rule).
2. Worker: set Script Properties podio-client-id, podio-client-secret, podio-hyg-events-app-token, podio-afm-events-app-token. Run checkPodio() (read-only; logs the 0019158 event 182 address). Push Code.gs. The worker tolerates the old DB.
3. DB: apply coc_v48_28_01_cc_lab_podio_copy.sql. Rollback: ..._ROLLBACK.sql.
4. Publish the app (Cc line on the review screen, cc_addr lab@).
5. First real send: check the event item in Podio got the comment with both attachments. If Podio rejected mail from fieldapp@, see the fallback note in the report.

## Tests
node work/coc-send-worker/worker.test.mjs
node work/v48-28-0-coc-cc-podio/sql.test.mjs
PGLITE=<path> node work/v48-25-0/sql.test.mjs
ROOT=$PWD node work/v48-19/coc-send-core.test.mjs
ROOT=$PWD OUT=/tmp/x node work/v48-19/coc-send.test.mjs chromebook
