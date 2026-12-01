-- Undo 05_server_stamp.sql without losing anything: stop stamping (drop the triggers). The column and index stay
-- (harmless; the v48.23.2 app falls back to v48.23.1 behaviour only when the column is missing, so with the column left
-- but no trigger, ALSO set the app back to v48.23.1 or re-run 05). To remove the column too, ask John first.
begin;
do $$
declare t text;
begin
  foreach t in array array['envss_trains','envss_events','envss_deletions','envss_fit_reports','envss_hires'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop trigger if exists %I on public.%I', t || '_server_stamp', t);
  end loop;
end $$;
commit;
