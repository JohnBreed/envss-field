-- coc_v48_32_02_cc_perth_ROLLBACK.sql
-- Restores the v48.28 Cc rule exactly as it was live before v48.32.2 (see live-before-v48.32.2.sql):
--   CHECK (((cc_addr IS NULL) OR ((kind = 'send'::text) AND (cc_addr = 'lab@envss.com.au'::text))))
-- WARNING: if any row already stores cc_addr 'lab@envss.com.au,perth@envirolab.com.au', adding the old constraint fails.
-- Check first:  select id, kind, status, cc_addr from public.envss_coc_sends where cc_addr = 'lab@envss.com.au,perth@envirolab.com.au';
-- (cc_addr cannot be updated after a row is queued: the guard trigger forbids it.) Roll the app and worker back together with this.

begin;

alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_cc_ok;
alter table public.envss_coc_sends add constraint envss_coc_sends_cc_ok
  check (cc_addr is null or (kind = 'send' and cc_addr = 'lab@envss.com.au'));

commit;
