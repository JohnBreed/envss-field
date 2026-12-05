-- equip_01_rotameters_view.sql  (v48.23.4)  NOT APPLIED. Needs John's OK before it is run.
-- Project luyprcmjyruznluboyms.
--
-- What it does: creates ONE read-only view, public.v_field_rotameters, over the Podio mirror table public.podio_items
-- (Podio Rotameter app 21184220, kept fresh by the Dashboard Bot incremental sync, about every 15 min). It is the
-- rotameter twin of the existing v_field_pumps (Sampling Pumps app 21184100), which already feeds the pump picker.
-- It reads Podio data only. It writes nothing, changes no existing table or view, and never touches Podio.
--
-- Left out: items deleted in Podio and anything whose Podio status / equipment status / title says Decommissioned.
-- Included: every other Rotameter-app item (type Rotameter or Flowmeter), with calibration status and due date.
-- Staff only: is_envss_staff() (signed-in @envss.com.au Google account), same gate as v_field_hyg_events.
--
-- Until this runs the app simply keeps using its built-in rotameter list (refreshed 5 Dec 2026), so nothing breaks.
-- No pump SQL is needed: v_field_pumps already exists and already leaves decommissioned pumps out.
--
-- Rollback: work/v48-23-4/equip_01_rotameters_view_rollback.sql (drops the view only).

begin;

create or replace view public.v_field_rotameters
with (security_invoker = false) as
with base as (
  select
    i.item_id as podio_item_id,
    trim(both from regexp_replace(
      replace(regexp_replace(coalesce(nullif(i.fields ->> 'serial-number', ''), i.title), '<[^>]+>', '', 'g'), '&nbsp;', ' '),
      '\s+', ' ', 'g')) as serial,
    nullif(i.fields ->> 'manufacturer-2', '') as make,
    nullif(i.fields ->> 'model', '') as model,
    nullif(i.fields ->> 'type', '') as kind,
    nullif(i.fields ->> 'calibration-status', '') as status,
    (nullif(left((i.fields -> 'calibration-due-use-one') ->> 'start', 10), ''))::date as calibration_due,
    i.last_edit_on
  from public.podio_items i
  where i.app_id = 21184220
    and coalesce(i.is_deleted_in_source, false) = false
    and coalesce(i.status_label, '') !~* 'decommission'
    and coalesce(i.fields ->> 'equipment-status', '') !~* 'decommission'
    and coalesce(i.fields ->> 'calibration-status', '') !~* 'decommission'
    and coalesce(i.title, '') !~* 'decommission'
)
select distinct on (serial)
  serial, make, model, kind, status, calibration_due, podio_item_id
from base
where serial <> ''
  and public.is_envss_staff()
order by serial, last_edit_on desc nulls last, podio_item_id desc;

-- Default privileges give new views write rights (seen on v_field_hyg_events and v_field_portacounts). Strictly read-only here.
revoke all on public.v_field_rotameters from anon, authenticated, public;
grant select on public.v_field_rotameters to authenticated;

commit;

-- After apply, check (read-only):
--   select count(*) from public.v_field_rotameters;               -- expect 14 (LF2.5-03 is decommissioned and left out)
--   select serial, status, calibration_due from public.v_field_rotameters order by serial;
