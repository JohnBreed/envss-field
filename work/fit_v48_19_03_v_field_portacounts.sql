-- DRAFT, NOT APPLIED. v48.19: PortaCount picker for the Fit Test event screen.
-- Read-only view over the Podio mirror (Equipment Register, app 20352048, Type = "Portacount "), same pattern as v_field_pumps.
-- Podio fields: serial-number, manufacturer-2, model, lat-calibrated-use-this-one (sic), calibration-due-use-one, status.
-- Decommissioned units (for example 8048203606) are left out. Never written back to Podio.
-- Until this exists the app uses its built-in seed list of the three active units (8038221014, 8048192704, 8048204806).
create or replace view public.v_field_portacounts as
select
  i.item_id as podio_item_id,
  nullif(i.fields ->> 'manufacturer-2', '') as make,
  nullif(i.fields ->> 'model', '') as model,
  trim(both from regexp_replace(regexp_replace(coalesce(i.fields ->> 'serial-number', i.title), '<[^>]+>', '', 'g'), '\s+', ' ', 'g')) as serial,
  nullif(left(i.fields -> 'lat-calibrated-use-this-one' ->> 'start', 10), '')::date as last_calibrated,
  nullif(left(i.fields -> 'calibration-due-use-one' ->> 'start', 10), '')::date as calibration_due,
  coalesce(i.status_label, i.fields ->> 'status') as status
from public.podio_items i
where i.app_id = 20352048
  and coalesce(i.is_deleted_in_source, false) = false
  and trim(both from coalesce(i.fields ->> 'type', '')) ilike 'portacount'
  and coalesce(i.status_label, i.fields ->> 'status', '') !~* 'decommission'
  and coalesce(i.fields ->> 'serial-number', i.title, '') !~* 'decommission';

revoke all on public.v_field_portacounts from anon;
grant select on public.v_field_portacounts to authenticated;
