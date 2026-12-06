-- Rollback for data_fix_0019300_align_podio_NOT_APPLIED.sql. Only run if that file was applied.
-- Restores the three event rows from the latest backup and removes the tombstone this script inserted.
-- Does not delete field data; the events row for 001 is restored, and only our new envss_deletions row is removed.

update envss_events e
set project_id = b.project_id,
    payload = b.payload,
    updated_at = now(),
    updated_by = 'Office (per John 6 Dec) rollback'
from (
  select distinct on (id) id, project_id, payload
  from envss_events_backup_20261206_0019300_align
  where id in ('e-podio-3397438335', 'e-podio-3397904726', 'e-podio-3401960862')
  order by id, backed_up_at desc
) b
where e.id = b.id;
-- expect: UPDATE 3

delete from envss_deletions d
where d.id = 'e-podio-3397438335'
  and d.payload->>'tombstone' = 'event'
  and d.payload->>'who' = 'Office (per John 6 Dec)'
  and d.payload->>'detail' like '%3397438335 is now HPFT only%';
-- expect: DELETE 1
