-- v48.23.9a  DO NOT APPLY without John's yes.  Nothing here has been run.
-- ONLY needed if John decides Podio HYG event 153 (item 3397904726, "20261215-0019300-...-Kewdale", app event 0019300-ACA-NSED-002)
-- belongs to Podio project 0019300-002 (item 3397905846, Hazelmere site, site = 453 Belmont Avenue) and changes its Project link in Podio himself.
-- The app never moves an existing event to another project on refresh (auto-create picks the project once), so the app event must be moved here.
-- Moves ONE event row. No delete. Event code stays 0019300-ACA-NSED-002 (codes are numbered per type on the JOB, John 28 Nov).
-- The event has 0 samples (envss_trains has no rows for it, checked 6 Dec 2026), so no sample rows move. Drive / Lab-Sync folders are per job: unchanged.

-- 1. backup (whole row, before)
create table if not exists envss_events_backup_20261206_0019300_move (like envss_events including defaults);
alter table envss_events_backup_20261206_0019300_move add column if not exists backed_up_at timestamptz default now();
insert into envss_events_backup_20261206_0019300_move (id, project_id, payload, updated_at, updated_by, server_updated_at)
select id, project_id, payload, updated_at, updated_by, server_updated_at from envss_events where id = 'e-podio-3397904726';

-- 2. dry-run: must return exactly 1 row, with ns = 0
select id, project_id, (select count(*) from jsonb_array_elements(coalesce(payload->'samples','[]'::jsonb))) ns,
       (select count(*) from envss_trains t where t.payload->>'eventId' = e.id) trains
from envss_events e where id = 'e-podio-3397904726' and project_id = 'podio-3397436768';

-- 3. the move (guarded: only if still on -001 and no samples / trains). updated_at = now() so the newest-value-wins merge keeps it.
update envss_events e
set project_id = 'podio-3397905846',
    payload = jsonb_set(
                jsonb_set(e.payload, '{projectId}', '"podio-3397905846"'),
                '{audit}', coalesce(e.payload->'audit','[]'::jsonb) || jsonb_build_array(jsonb_build_object(
                  'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'who', 'Field App Manager (John Breed approved)',
                  'action', 'Moved to Podio project', 'field', 'projectId',
                  'from', 'podio-3397436768 (0019300-001)', 'to', 'podio-3397905846 (0019300-002)',
                  'detail', 'Podio HYG event 3397904726 re-linked to 0019300-002 in Podio; samples: 0'))),
    updated_at = now(), updated_by = 'Field App Manager (John Breed approved)'
where e.id = 'e-podio-3397904726' and e.project_id = 'podio-3397436768'
  and not exists (select 1 from envss_trains t where t.payload->>'eventId' = e.id)
  and jsonb_array_length(coalesce(e.payload->'samples','[]'::jsonb)) = 0;
-- expect: UPDATE 1.  Then verify: event e-podio-3397904726 shows under 0019300-002 with 0 samples; 0019300-001 keeps e-podio-3397904726 only.
