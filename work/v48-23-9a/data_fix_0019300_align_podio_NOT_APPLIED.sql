-- v48.23.9a  DO NOT APPLY without John's yes.  Nothing here has been run.
-- Align 0019300 field events with live Podio (source of truth), re-read 6 Dec 2026 4:30 pm NZDT / 11:30 am AWST after John t1047u.
--
-- Live Podio (Occ Hygiene still has exactly two projects; no bare 0019300):
--   0019300-001 Kewdale  (item 3397436768)  In Progress, Talis Powdrill
--     item 153 / 3397904726  15 Dec  ACA-NSED  title 20261215-...-ACA-NSED-Kewdale     <-- keep on -001 (do NOT move)
--     item 149 / 3397438335  15 Dec  HPFT only title 20261215-...-HPFT-Kewdale          <-- retire hygiene event (fit tests are not auto-created)
--   0019300-002 Hazelmere (item 3397905846) In Progress, Marisabel Cuspoca
--     item 170 / 3401960862  17 Dec  ACA-NSED  title 20261217-...-ACA-NSED-Hazelmere    <-- already on -002, update title/types
--     item 177 / 3402558572  no date HPFT only title NODATE-...-HPFT-453 Belmont...     <-- not in the app; do not create a hygiene event
--
-- This script:
--   1. Backs up the three existing envss_events rows (and any overlapping envss_deletions row).
--   2. Dry-run: must return the three events, each with 0 trains, still on the projects below.
--   3. Updates e-podio-3397904726 and e-podio-3401960862: podioTitle + podioTypes/podioJobTypes from live Podio.
--      Codes and project_id stay as they are. podioReference is left alone (Podio itself still has the old combined text).
--   4. Retires e-podio-3397438335 (0019300-ACA-NSED-001) with a tombstone in envss_deletions. The events row is kept
--      (never deleted). podioGroup is left empty so auto-create skips the whole Podio item (it is now HPFT-only).
--   5. Does not insert a field event for item 177.
--
-- Audit who: 'Office (per John 6 Dec)'. updated_at = now() so the newest-value-wins merge keeps these values.
-- Also see view_v_field_hyg_events_add_job_type_NOT_APPLIED.sql (the staff view omits Job Type, so a later
-- refresh cannot see the split and might auto-create item 177 as a hygiene ACA-NSED event from the stale reference).

-- 1. backups
create table if not exists envss_events_backup_20261206_0019300_align (like envss_events including defaults);
alter table envss_events_backup_20261206_0019300_align add column if not exists backed_up_at timestamptz default now();
insert into envss_events_backup_20261206_0019300_align (id, project_id, payload, updated_at, updated_by, server_updated_at)
select id, project_id, payload, updated_at, updated_by, server_updated_at
from envss_events
where id in ('e-podio-3397438335', 'e-podio-3397904726', 'e-podio-3401960862');

create table if not exists envss_deletions_backup_20261206_0019300_align (like envss_deletions including defaults);
alter table envss_deletions_backup_20261206_0019300_align add column if not exists backed_up_at timestamptz default now();
insert into envss_deletions_backup_20261206_0019300_align (id, event_id, payload, updated_at, updated_by, server_updated_at)
select id, event_id, payload, updated_at, updated_by, server_updated_at
from envss_deletions
where id in ('e-podio-3397438335', 'e-podio-3397904726', 'e-podio-3401960862');

-- 2. dry-run (expect 3 rows, trains = 0, projects as listed, no existing tombstone on 001)
select e.id, e.project_id, e.payload->>'code' as code, e.payload->>'podioTitle' as title,
       e.payload->'podioTypes' as types,
       (select count(*) from envss_trains t where t.payload->>'eventId' = e.id) as trains,
       exists (select 1 from envss_deletions d where d.id = e.id and d.payload->>'tombstone' = 'event') as already_tombstoned
from envss_events e
where e.id in ('e-podio-3397438335', 'e-podio-3397904726', 'e-podio-3401960862')
order by e.id;

-- 3a. item 153 = 0019300-ACA-NSED-002, stay on 0019300-001, title + types only
update envss_events e
set payload = jsonb_set(
              jsonb_set(
              jsonb_set(e.payload, '{podioTitle}', to_jsonb('20261215-0019300-Nature Play Solutions-ACA-NSED-Kewdale'::text)),
                '{podioTypes}', '["ACA-NSED"]'::jsonb),
                '{podioJobTypes}', '["ACA-NSED"]'::jsonb)
            || jsonb_build_object(
                'audit', coalesce(e.payload->'audit', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                  'at', to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                  'who', 'Office (per John 6 Dec)',
                  'action', 'Updated from Podio',
                  'field', 'podioTitle, podioTypes, podioJobTypes',
                  'from', concat_ws(' | ', e.payload->>'podioTitle', coalesce(e.payload->>'podioTypes', '')),
                  'to', '20261215-0019300-Nature Play Solutions-ACA-NSED-Kewdale | ["ACA-NSED"]',
                  'detail', 'Aligned with live Podio item 3397904726 after John t1047u: still on 0019300-001; Job Type is now ACA-NSED only'))),
    updated_at = now(),
    updated_by = 'Office (per John 6 Dec)'
where e.id = 'e-podio-3397904726'
  and e.project_id = 'podio-3397436768'
  and e.payload->>'code' = '0019300-ACA-NSED-002'
  and e.payload->>'podioItemId' = '3397904726'
  and not exists (select 1 from envss_trains t where t.payload->>'eventId' = e.id)
  and jsonb_array_length(coalesce(e.payload->'samples', '[]'::jsonb)) = 0
  and e.payload->>'podioTitle' is distinct from '20261215-0019300-Nature Play Solutions-ACA-NSED-Kewdale';
-- expect: UPDATE 1

-- 3b. item 170 = 0019300-ACA-NSED-003, stay on 0019300-002, title + types only
update envss_events e
set payload = jsonb_set(
              jsonb_set(
              jsonb_set(e.payload, '{podioTitle}', to_jsonb('20261217-0019300-Nature Play Solutions-ACA-NSED-Hazelmere'::text)),
                '{podioTypes}', '["ACA-NSED"]'::jsonb),
                '{podioJobTypes}', '["ACA-NSED"]'::jsonb)
            || jsonb_build_object(
                'audit', coalesce(e.payload->'audit', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                  'at', to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                  'who', 'Office (per John 6 Dec)',
                  'action', 'Updated from Podio',
                  'field', 'podioTitle, podioTypes, podioJobTypes',
                  'from', concat_ws(' | ', e.payload->>'podioTitle', coalesce(e.payload->>'podioTypes', '')),
                  'to', '20261217-0019300-Nature Play Solutions-ACA-NSED-Hazelmere | ["ACA-NSED"]',
                  'detail', 'Aligned with live Podio item 3401960862 after John t1047u: still on 0019300-002; Job Type is now ACA-NSED only'))),
    updated_at = now(),
    updated_by = 'Office (per John 6 Dec)'
where e.id = 'e-podio-3401960862'
  and e.project_id = 'podio-3397905846'
  and e.payload->>'code' = '0019300-ACA-NSED-003'
  and e.payload->>'podioItemId' = '3401960862'
  and not exists (select 1 from envss_trains t where t.payload->>'eventId' = e.id)
  and jsonb_array_length(coalesce(e.payload->'samples', '[]'::jsonb)) = 0
  and e.payload->>'podioTitle' is distinct from '20261217-0019300-Nature Play Solutions-ACA-NSED-Hazelmere';
-- expect: UPDATE 1

-- 4. item 149 = 0019300-ACA-NSED-001: audit the events row, then tombstone (row kept, hidden). HPFT is not a hygiene event.
update envss_events e
set payload = e.payload || jsonb_build_object(
                'audit', coalesce(e.payload->'audit', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                  'at', to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                  'who', 'Office (per John 6 Dec)',
                  'action', 'Retired from hygiene',
                  'field', 'tombstone',
                  'from', 'planned hygiene 0019300-ACA-NSED-001',
                  'to', 'hidden by tombstone (event row kept)',
                  'detail', 'Podio item 3397438335 is now HPFT only on 0019300-001 (John t1047u). Fit tests are not created automatically. 0 samples.'))),
    updated_at = now(),
    updated_by = 'Office (per John 6 Dec)'
where e.id = 'e-podio-3397438335'
  and e.project_id = 'podio-3397436768'
  and e.payload->>'code' = '0019300-ACA-NSED-001'
  and e.payload->>'podioItemId' = '3397438335'
  and not exists (select 1 from envss_trains t where t.payload->>'eventId' = e.id)
  and jsonb_array_length(coalesce(e.payload->'samples', '[]'::jsonb)) = 0
  and not exists (select 1 from envss_deletions d where d.id = e.id and d.payload->>'tombstone' = 'event');
-- expect: UPDATE 1

insert into envss_deletions (id, event_id, payload, updated_at, updated_by)
select 'e-podio-3397438335',
       'e-podio-3397438335',
       jsonb_build_object(
         'at', to_char(timezone('utc', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'id', 'e-podio-3397438335',
         'who', 'Office (per John 6 Dec)',
         'code', '0019300-ACA-NSED-001',
         'type', 'hygiene',
         'detail', 'event deleted · Podio item 3397438335 is now HPFT only (John t1047u); hygiene event retired; 0 samples; podioGroup left empty so auto-create skips the whole item',
         'eventId', 'e-podio-3397438335',
         'podioAuto', true,
         'projectId', 'podio-3397436768',
         'tombstone', 'event',
         'podioGroup', '',
         'podioItemId', '3397438335',
         'podioLinked', true,
         'sampleCount', 0,
         'deletedEventId', 'e-podio-3397438335',
         'podioUnplanned', false
       ),
       now(),
       'Office (per John 6 Dec)'
where exists (
  select 1 from envss_events e
  where e.id = 'e-podio-3397438335' and e.project_id = 'podio-3397436768'
    and not exists (select 1 from envss_trains t where t.payload->>'eventId' = e.id)
)
  and not exists (select 1 from envss_deletions d where d.id = 'e-podio-3397438335' and d.payload->>'tombstone' = 'event');
-- expect: INSERT 1

-- 5. verify (after apply): 002 and 003 titles/types updated, 001 tombstoned, no new event for item 177
select e.id, e.project_id, e.payload->>'code' as code, e.payload->>'podioTitle' as title, e.payload->'podioTypes' as types,
       exists (select 1 from envss_deletions d where d.id = e.id and d.payload->>'tombstone' = 'event') as tombstoned
from envss_events e
where e.id in ('e-podio-3397438335', 'e-podio-3397904726', 'e-podio-3401960862', 'e-podio-3402558572')
order by e.id;
