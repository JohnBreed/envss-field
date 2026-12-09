# v48.25.0 (10 Dec 2026 AWST): CoC check-and-send on, neutral end-flow confirm, SRS codes only on mining jobs

Branch `release/v48-25-0`, built on PR #56 (v48.24.0, unmerged), so publishing this also publishes v48.24.0.
Rollback point for the live app: tag `rollback-v48.23.12` (main ad535f2). Supabase snapshot taken before any change:
`/workspace/backups/supabase-pre-v48-25-0-20261210-0636-AWST.json` and `...-schema.sql` (box only; read-only export).

## What changes
1. **Chain of custody check-and-send (John t1119u / t1120u).** The v48.19 review / check / tick / Send screen is switched on, with the
   email sent **From fieldapp@envss.com.au** ("ENVSS Field App"), Reply-To lab@ (lab replies and receipts still reach lab@, Lab-Sync
   unchanged), results to lab@, invoices to accounts@. Every v48.19 blocking check and the tech's **"I have checked the CoC"** tick stay
   mandatory before Send; "Something looks wrong" still blocks and sends John an error report instead.
   The Send card only appears once John's step-2 grant is in, and only on v48.25+: staff can read every column except `id`, the app
   reads `ref` (the same value). Versions before 48.25 read `id`, get "permission denied" and never show the card (they would send From lab@,
   which the table refuses anyway). A permission-denied reply now also turns the card off (used by the rollback).
2. **End-flow confirm is neutral (John t1116u / t1118u).** "Rotameter reads X L/min: confirm" is now **"Flowmeter / rotameter reads X
   L/min: confirm"** (STOP question and linked-STOP follow-up), and the help line names the SKC Chek-Mate. Up to 3 decimals are kept as
   typed (they already were); nothing requires them. Audit lines say "flowmeter / rotameter reads".
3. **SRS / DMIRS codes only on mining jobs (John t1116u item 22).** The SRS location code, SEG and IRSST were already shown only on
   Mining job? Yes events and never blocked STOP or Mark complete. The one gap: an old event (Mining job? never answered) with the optional
   SRS box open counted a blank SEG as a "detail blank". Now blanks inside the SRS box are counted only on mining events. Missing codes on
   mining jobs are left to the reminders and event validation.

## Files
| File | What |
|---|---|
| `coc_v48_25_01_envss_coc_sends_setup.sql` | Step 1 (John runs). Table, checks, indexes, RLS, policies, guard trigger. No staff access yet. |
| `coc_v48_25_02_envss_coc_sends_staff_grant.sql` | Step 2 (John runs, after the test email). Staff read (not `id`) + insert. This switches the Send card on for v48.25+. |
| `coc_v48_25_01_envss_coc_sends_ROLLBACK.sql` | Undoes steps 1 and 2 only. Keeps the log (renamed `envss_coc_sends_retired_<stamp>`) if it has any row; drops only an empty table. |
| `coc_v48_25_check.sql` | Read-only checks after each step. |
| `../coc-send-worker/Code.gs`, `appsscript.json` | Apps Script sender, From fieldapp@, plus `queueTestSend()` (one email to fieldapp@ only). Not pushed. |
| `release.test.mjs` | Browser tests for 1 to 3 (Pixel 7 + Chromebook). |
| `sql.test.mjs` | The SQL on a local in-memory Postgres (PGlite): permissions, RLS, guard, idempotency, rollback. Never touches Supabase. |

The v48.19 drafts `work/coc_v48_19_01_envss_coc_sends*.sql` (From lab@) were never applied and are superseded: do not run them.

## What the table enforces
- send -> ohlwa@mpl.com.au only; alert -> John only; test -> fieldapp@ only; From fieldapp@ only; no Cc; Reply-To lab@ or empty; attachments only from `field-exports`.
- Staff (signed-in @envss.com.au) may only insert queued send / alert rows as themselves; never update, delete or queue a test.
- The worker key may read, insert and update; nobody may delete or truncate. After queueing, recipient / subject / body / attachments / content hash never change; a sent row stays sent.
- One live send per CoC content per event (unique index), so two phones cannot send the same CoC twice.

## John's steps (in order; nothing goes to the lab until step 7)
1. **SQL step 1.** supabase.com/dashboard -> project `luyprcmjyruznluboyms` -> **SQL Editor** -> **New query** -> paste all of
   `coc_v48_25_01_envss_coc_sends_setup.sql` -> **Run**. Expect "Success. No rows returned". Then paste and run `coc_v48_25_check.sql`.
2. **Key.** Same project -> **Project Settings -> API Keys -> Secret keys -> New secret key**, name **`coc-worker`**. Copy it once; do not
   paste it in chat or email. It is revocable on its own.
3. **Apps Script push (Field App Manager, after telling John).** New project "ENVSS CoC send" with `Code.gs` + `appsscript.json`, owned by
   the Google account that has fieldapp@ as a verified Send-as (John's account today).
4. **Store the key.** In that project: **Project Settings (gear) -> Script Properties -> Add script property**: name **`coc-worker`**,
   value = the key -> Save. Nowhere else.
5. **Test send.** In the editor run `checkSetup` (approve the Gmail permissions; it sends nothing and logs "fieldapp@ usable as From: true"
   and "queue readable: true"), then `queueTestSend`, then `processCocQueue`. One email "[ENVSS Field] CoC sender setup test" arrives at
   fieldapp@. `coc_v48_25_check.sql` shows the row kind test, status sent. Then run `installTrigger` (every minute).
6. **Grant (SQL step 2).** SQL Editor -> paste `coc_v48_25_02_envss_coc_sends_staff_grant.sql` -> Run; run the check again
   (staff SELECT 36 columns, INSERT 27, staff_can_read_id = false).
7. **Publish v48.25.0** (merge the release PR; tag rollback-v48.23.12 already made). The Send card then appears on v48.25 phones.

Rollback: run `coc_v48_25_01_envss_coc_sends_ROLLBACK.sql` (or only its revoke line to pause sending), delete the trigger in the Apps
Script project, revoke the `coc-worker` key; app rollback = tag `rollback-v48.23.12`.

## Tests
`ROOT=$PWD node work/v48-25-0/release.test.mjs` · `node work/v48-25-0/sql.test.mjs` (PGLITE=<pglite dist/index.js>) ·
`node work/coc-send-worker/worker.test.mjs` · `ROOT=$PWD node work/v48-19/coc-send.test.mjs` · full suite: `tools/full-suite.sh` (box).
