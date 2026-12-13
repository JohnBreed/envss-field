-- Rollback for afm_sync_01_envss_afm_sample_writes.sql (keeps nothing; run only if the table holds no audit rows you need)
begin;
delete from public.app_settings where key = 'afm_sample_write';
drop table if exists public.envss_afm_sample_writes;
commit;
