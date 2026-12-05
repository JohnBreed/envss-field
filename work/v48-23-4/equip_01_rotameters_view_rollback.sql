-- Rollback for equip_01_rotameters_view.sql: drops the view only. The app falls back to its built-in rotameter list.
drop view if exists public.v_field_rotameters;
