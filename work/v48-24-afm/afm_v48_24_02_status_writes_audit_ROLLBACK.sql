-- Rollback for afm_v48_24_02_status_writes_audit_NOT_APPLIED.sql.
-- Data safety: the audit rows are KEPT (renamed, not dropped) in case any write was made; only the switch is turned off.
update public.app_settings set value = 'off', updated_at = now(), updated_by = 'rollback v48.24 afm status write'
 where key = 'afm_status_write';
alter table if exists public.envss_afm_status_writes rename to envss_afm_status_writes_rolledback_v48_24;
-- To remove the switch row entirely (only if no write was ever made): delete is NOT used here by policy; leave it at 'off'.
