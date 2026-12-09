-- coc_v48_25_01_envss_coc_sends_ROLLBACK.sql
-- Undoes ONLY what coc_v48_25_01_envss_coc_sends_setup.sql and coc_v48_25_02_envss_coc_sends_staff_grant.sql create. Nothing else is touched.
-- No hard deletes: if the log holds any row (anything was queued or sent), the table is KEPT, renamed to
-- envss_coc_sends_retired_<yyyymmdd_hhmi> (AWST) with staff access removed and the worker read-only, so the send history survives.
-- Only an EMPTY table is dropped. Emails already sent are not recalled. Files in field-exports are left alone.
-- The v48.25 app turns its Send card off by itself once staff lose access (permission denied) or the table is gone.
-- Just switch sending off for staff and keep everything else:  revoke all on public.envss_coc_sends from anon, authenticated;
-- Safe to run more than once.

begin;

do $$
declare n bigint; ix text; retired text := 'envss_coc_sends_retired_' || to_char(now() at time zone 'Australia/Perth', 'YYYYMMDD_HH24MI');
begin
  if to_regclass('public.envss_coc_sends') is not null then
    -- 1. staff can no longer read or queue (undoes step 2)
    execute 'revoke all on public.envss_coc_sends from anon, authenticated';
    -- 2. remove the trigger and policies step 1 created
    execute 'drop trigger if exists envss_coc_sends_guard on public.envss_coc_sends';
    execute 'drop policy if exists envss_coc_sends_staff_select on public.envss_coc_sends';
    execute 'drop policy if exists envss_coc_sends_staff_insert on public.envss_coc_sends';
    -- 3. the table: drop only if empty, otherwise keep it under a new name
    execute 'select count(*) from public.envss_coc_sends' into n;
    if n = 0 then
      execute 'drop table public.envss_coc_sends';
    else
      execute format('alter table public.envss_coc_sends rename to %I', retired);
      -- rename its indexes too, so a later re-run of step 1 builds fresh ones (create index if not exists would otherwise skip them)
      for ix in select c.relname from pg_index i join pg_class c on c.oid = i.indexrelid
                 where i.indrelid = format('public.%I', retired)::regclass and c.relname like 'envss_coc_sends%' loop
        execute format('alter index public.%I rename to %I', ix, replace(ix, 'envss_coc_sends', retired));
      end loop;
      execute format('revoke insert, update on public.%I from service_role', retired);
      raise notice 'envss_coc_sends had % row(s): kept as public.%', n, retired;
    end if;
  end if;
end $$;

drop function if exists public.envss_coc_sends_guard();

commit;
