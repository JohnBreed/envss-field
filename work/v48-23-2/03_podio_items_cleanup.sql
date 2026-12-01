-- ENVSS Field night run (decision 3, John t937u): reclaim podio_items. Nothing is deleted (VACUUM only removes dead row
-- versions left by updates). Run each statement on its own in the SQL editor (VACUUM cannot run inside a transaction).
-- The Podio project sync (cron job 2) was paused at 1:03 pm AWST 1 Dec; keep it paused until step 4.

-- 1. Before (read-only). 1 Dec 12:45 pm AWST: 169 live, 557 dead, heap 184 MB, TOAST 119 MB, indexes 35 MB, never autovacuumed.
select n_live_tup, n_dead_tup, last_autovacuum, last_vacuum,
       pg_size_pretty(pg_relation_size('public.podio_items')) heap,
       pg_size_pretty(pg_total_relation_size('public.podio_items')) total
from pg_stat_user_tables where relid = 'public.podio_items'::regclass;
-- Nothing else using it right now? (should return no rows)
select pid, state, now() - query_start dur, left(query, 80) from pg_stat_activity where query ilike '%podio_items%' and pid <> pg_backend_pid();

-- 2. Rewrite and compact (exclusive lock on podio_items only, seconds for 169 rows; stop at the lock timeout if busy).
set lock_timeout = '10s';
set statement_timeout = '15min';
VACUUM (FULL, VERBOSE, ANALYZE) public.podio_items;
reset lock_timeout; reset statement_timeout;

-- 3. Keep it tidy: autovacuum podio_items after 50 + 5 % changed rows (was 50 + 20 %).
ALTER TABLE public.podio_items SET (autovacuum_vacuum_scale_factor = 0.05, autovacuum_vacuum_threshold = 50,
                                    autovacuum_analyze_scale_factor = 0.05);
ANALYZE public.envss_trains; ANALYZE public.envss_events; ANALYZE public.envss_fit_reports; ANALYZE public.envss_deletions;

-- 4. After (read-only), then resume the Podio project sync:
select pg_size_pretty(pg_total_relation_size('public.podio_items')) total_after, (select count(*) from public.podio_items) rows_after;
select cron.alter_job(2, active := true);
select jobid, jobname, schedule, active from cron.job order by jobid;   -- job 2 active = true
