-- lab_v48_23_10_01_envss_lab_status_rollback.sql
-- NOT APPLIED. Rolls back lab_v48_23_10_01_envss_lab_status.sql. The app fails open (field badge only) once the tables are gone.
-- Only these two new tables are touched; envss_trains / envss_events are never changed by v48.23.10.
begin;
drop policy if exists envss_lab_status_staff_select on public.envss_lab_status;
drop policy if exists envss_lab_events_staff_select on public.envss_lab_events;
drop table if exists public.envss_lab_status;
drop table if exists public.envss_lab_events;
commit;
