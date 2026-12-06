-- Rollback for data_fix_0019300_event153_NOT_APPLIED.sql: restore the row exactly as backed up (newest backup row).
update envss_events e
set project_id = b.project_id, payload = b.payload, updated_at = now(), updated_by = 'Field App Manager (rollback)'
from (select * from envss_events_backup_20261206_0019300_move where id = 'e-podio-3397904726' order by backed_up_at desc limit 1) b
where e.id = b.id;
