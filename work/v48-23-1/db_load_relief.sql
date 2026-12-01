-- ENVSS Field v48.23.1 (1 Dec 2026 AWST): database relief after the 1 Dec outage. NOT APPLIED. Run only with John's yes,
-- once the database answers again, one step at a time, in the SQL editor (VACUUM cannot run inside a transaction).
-- Nothing here deletes rows. Read-only checks first.

-- 0. Checks (read-only)
select relname, n_live_tup, n_dead_tup, last_autovacuum, pg_size_pretty(pg_total_relation_size(relid)) total
from pg_stat_user_tables where schemaname = 'public' order by pg_total_relation_size(relid) desc limit 10;
-- 1 Dec 12:45 pm AWST: podio_items 169 live rows, 557 dead, heap 184 MB + TOAST 119 MB + indexes 35 MB (~337 MB of a 366 MB
-- database) and never autovacuumed. sync_envss_projects_from_podio (cron job 2, every 15 min) reads it each run
-- (~5,000 blocks from disk per call, 6.3 s average), on a 1 GB compute with 224 MB shared_buffers.

-- 1. Optional, during recovery: pause the 15-minute Podio project sync so it stops reading podio_items (reversible).
-- select cron.alter_job(2, active := false);
-- ...and turn it back on afterwards:
-- select cron.alter_job(2, active := true);

-- 2. Reclaim podio_items dead space. Plain VACUUM marks the space reusable (no lock on readers/writers):
VACUUM (VERBOSE, ANALYZE) public.podio_items;
-- To give the ~300 MB back (rewrites the table; holds an exclusive lock on podio_items only, seconds for 169 rows;
-- run in a quiet moment, not while the Podio sync is running):
-- VACUUM (FULL, VERBOSE, ANALYZE) public.podio_items;

-- 3. Make autovacuum look at podio_items sooner (it is small but its rows are huge and rewritten often).
ALTER TABLE public.podio_items SET (autovacuum_vacuum_scale_factor = 0.05, autovacuum_vacuum_threshold = 50);

-- 4. Statistics for the app tables (cheap).
ANALYZE public.envss_trains; ANALYZE public.envss_events; ANALYZE public.envss_fit_reports; ANALYZE public.envss_deletions;

-- Not needed: indexes on updated_at / event_id. The app tables are tiny (467 samples, 50 events, 10 fit reports);
-- the cost was reading every payload + audit trail (~6.7 MB) on every 8-second poll, which v48.23.1 removes.
