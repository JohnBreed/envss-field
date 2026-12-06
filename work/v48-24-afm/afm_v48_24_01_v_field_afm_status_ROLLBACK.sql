-- Rollback for afm_v48_24_01_v_field_afm_status_NOT_APPLIED.sql. Removes only the new view; no table or row is touched.
-- The app fails open without it (AFM cards fall back to the v48.23.10 behaviour).
drop view if exists public.v_field_afm_status;
