-- coc_v48_32_02_cc_perth.sql
-- ENVSS Field v48.32.2. Approved by John Breed in chat, 18 Dec 2026 12:12 PM AWST:
--   "Add Perth@envirolab.com.au as a Cc alongside lab@envss.com.au, go ahead and publish"
-- Project luyprcmjyruznluboyms, table public.envss_coc_sends.
--
-- Minimal change: only the check constraint envss_coc_sends_cc_ok is replaced.
--   Before: CHECK (((cc_addr IS NULL) OR ((kind = 'send'::text) AND (cc_addr = 'lab@envss.com.au'::text))))
--   After:  a Cc is still allowed only on a send row, and only exactly 'lab@envss.com.au' (older app versions / queued rows)
--           or exactly 'lab@envss.com.au,perth@envirolab.com.au' (the v48.32.2 app: (labCc).join(",")).
-- The guard trigger envss_coc_sends_guard() is NOT changed: a send row that arrives with no Cc still gets lab@ filled in.
-- Alert and test rows still cannot carry any Cc. No other table, policy, grant or row is touched.
-- Order: deploy the worker first (it must accept both), then this file, then publish the app.
-- Rollback: coc_v48_32_02_cc_perth_ROLLBACK.sql

begin;

alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_cc_ok;
alter table public.envss_coc_sends add constraint envss_coc_sends_cc_ok
  check (cc_addr is null
         or (kind = 'send' and cc_addr in ('lab@envss.com.au', 'lab@envss.com.au,perth@envirolab.com.au')));

commit;
