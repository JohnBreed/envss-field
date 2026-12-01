-- ENVSS Field night run (decision 5, John t937u): server-side change stamp for the app tables.
-- Adds server_updated_at (set by the database on every insert / update) + index, so the app can ask
-- "rows changed since X" by the SERVER's clock. updated_at is left exactly as it is (the app's own edit time).
-- Nothing is deleted. Safe to run while the app is in use: ADD COLUMN with a constant DEFAULT does not rewrite the table (PG 11+).
-- Run as one script in the SQL editor. Tables that do not exist are skipped.
begin;
set local lock_timeout = '5s';          -- give up rather than queue behind a busy table
set local statement_timeout = '60s';

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.envss_stamp_server_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.server_updated_at := now();
  return new;
end;
$$;
revoke all on function private.envss_stamp_server_updated_at() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['envss_trains','envss_events','envss_deletions','envss_fit_reports','envss_hires'] loop
    if to_regclass('public.' || t) is null then raise notice 'skip % (no table)', t; continue; end if;
    -- existing rows get a fixed old stamp (they have not changed since), new writes get now() from the trigger
    execute format('alter table public.%I add column if not exists server_updated_at timestamptz not null default ''2000-01-01T00:00:00Z''', t);
    execute format('alter table public.%I alter column server_updated_at set default now()', t);
    execute format('create index if not exists %I on public.%I (server_updated_at)', t || '_server_updated_at_idx', t);
    execute format('create or replace trigger %I before insert or update on public.%I for each row execute function private.envss_stamp_server_updated_at()', t || '_server_stamp', t);
    raise notice 'stamped %', t;
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';          -- PostgREST sees the new column straight away

-- Check (read-only):
-- select table_name from information_schema.columns where table_schema='public' and column_name='server_updated_at';
-- select id, updated_at, server_updated_at from public.envss_trains order by server_updated_at desc limit 5;
