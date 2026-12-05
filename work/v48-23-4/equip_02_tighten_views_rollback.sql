-- Rollback for equip_02_tighten_views.sql. NOT APPLIED with the forward file.
-- Restores: write grants on v_field_portacounts to authenticated (the pre-change default-privilege state),
-- and v_field_pumps without the is_envss_staff() check (same filters and columns as before).

begin;

grant insert, update, delete, truncate, references, trigger, select on public.v_field_portacounts to authenticated;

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
order by serial, last_edit_on desc nulls last, podio_item_id desc;

revoke all on public.v_field_pumps from anon, authenticated, public;
grant select on public.v_field_pumps to authenticated;

commit;
