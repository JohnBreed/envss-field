-- equip_02_tighten_views.sql  (v48.23.4 follow-up)  Applied 5 Dec 2026 (AWST) after John's OK. Rollback file kept beside this one; not used.
-- Project luyprcmjyruznluboyms.
--
-- What it does (two tightens only; no data changes):
--   (a) Revokes INSERT / UPDATE / DELETE / TRUNCATE / REFERENCES / TRIGGER on public.v_field_portacounts
--       from anon, authenticated and public. SELECT for authenticated is left in place. The field app only
--       reads this view (fit-test.js GET .../rest/v1/v_field_portacounts?select=...). Default privileges had
--       left write rights on the view; the view itself is not writable in practice, but the grants should
--       match the read-only intent.
--   (b) Recreates public.v_field_pumps with the same @envss.com.au staff-only check used by
--       v_field_rotameters (public.is_envss_staff()). The rest of the view is unchanged: Sampling Pumps
--       app 21184100, decommissioned / (D) / DUPLICATE left out, security_invoker = false.
--       authenticated already has SELECT only on this view; that is left as is.
--
-- The field app only SELECTs from both views (field.html pullEquipment on v_field_pumps; fit-test.js
-- fetch of v_field_portacounts). This file was not applied.
--
-- Rollback: work/v48-23-4/equip_02_tighten_views_rollback.sql.

begin;

revoke insert, update, delete, truncate, references, trigger on public.v_field_portacounts from anon, authenticated, public;
grant select on public.v_field_portacounts to authenticated;

create or replace view public.v_field_pumps
with (security_invoker = false) as
with base as (
  select
    i.item_id as podio_item_id,
    trim(both from regexp_replace(
      replace(regexp_replace(coalesce(i.fields ->> 'serial-number', i.fields ->> 'serial-number-2', i.title), '<[^>]+>', '', 'g'), '&nbsp;', ' '),
      '\s+', ' ', 'g')) as serial,
    nullif(i.fields ->> 'manufacturer-2', '') as make,
    nullif(i.fields ->> 'model', '') as model,
    nullif(i.fields ->> 'owner', '') as owner,
    nullif(i.fields ->> 'calibration-status', '') as status,
    nullif(i.fields ->> 'condition', '') as condition,
    (nullif(left((i.fields -> 'calibration-due-use-one') ->> 'start', 10), ''))::date as calibration_due,
    i.last_edit_on
  from public.podio_items i
  where i.app_id = 21184100
    and coalesce(i.is_deleted_in_source, false) = false
)
select distinct on (serial)
  serial,
  make,
  model,
  owner,
  status,
  condition,
  calibration_due,
  podio_item_id,
  case when owner = 'ENVSS' then 0 else 1 end as sort_group
from base
where serial <> ''
  and serial !~* '\(D\)'
  and serial !~* 'DUPLICATE'
  and coalesce(condition, '') !~* 'decommission'
  and coalesce(status, '') !~* 'decommission'
  and public.is_envss_staff()
order by serial, last_edit_on desc nulls last, podio_item_id desc;

revoke all on public.v_field_pumps from anon, authenticated, public;
grant select on public.v_field_pumps to authenticated;

commit;

-- After apply, check (read-only):
--   select has_table_privilege('authenticated','public.v_field_portacounts','INSERT');  -- false
--   select has_table_privilege('authenticated','public.v_field_portacounts','SELECT');  -- true
--   select count(*) from public.v_field_pumps;  -- 0 as a non-staff role; ~107 as @envss.com.au staff
