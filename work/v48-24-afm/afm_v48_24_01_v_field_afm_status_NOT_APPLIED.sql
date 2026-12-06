-- DRAFT, NOT APPLIED (6 Dec 2026 AWST). Needs John's yes before it is run on luyprcmjyruznluboyms.
-- Read-only and additive: one NEW view. v_field_afm_events / v_field_afm_samples (the live AFM pull) are not touched.
-- Rollback: afm_v48_24_01_v_field_afm_status_ROLLBACK.sql  (drop view if exists public.v_field_afm_status;)
--
-- What it is for (draft PR "DRAFT DO NOT MERGE", AFM cards by Podio project):
--   every AFM Event (app 21120412) on an ACTIVE Occ Hygiene project (app 21851342), done / cancelled ones included,
--   so a project card can show all of its events, "x of y done" and Podio's own AFM status.
--   Keyed by Podio item id (item_id / app_item_id), never by the AFM Event Reference text (two events can share it,
--   e.g. 3309 / 3310 on 0017889 Perth Park-011).
-- Kept light: active projects only, no POC / contact fields, one pass over AFM samples for sampler names.
-- Source of truth stays Podio (podio_items mirror). Nothing is written anywhere by this view.
create or replace view public.v_field_afm_status with (security_invoker = false, security_barrier = true) as
with ev as (
  select e.item_id, e.fields, e.last_edit_on, e.synced_at,
         (e.fields->'project'->>'item_id')::bigint as project_item_id
  from public.podio_items e
  where e.app_id = 21120412
    and not coalesce(e.is_deleted_in_source, false)
), proj as (
  select p.item_id, p.title, p.status_label, p.fields->>'id' as app_item_id
  from public.podio_items p
  where p.app_id = 21851342
    and not coalesce(p.is_deleted_in_source, false)
    and coalesce(p.status_label, '') not in ('Closed', 'Cancelled', 'Canceled', 'Lost', 'On Hold')
), live as (
  select ev.*, proj.title as project_title, proj.app_item_id as project_app_item_id
  from ev join proj on proj.item_id = ev.project_item_id
), smp as (
  select (s.fields->'job-site'->>'item_id')::bigint as event_item_id,
         string_agg(distinct nullif(trim(coalesce(b->>'title', '')), ''), ', ') as samplers,
         count(*) as podio_samples
  from public.podio_items s
  cross join lateral jsonb_array_elements(
    case jsonb_typeof(s.fields->'sample-by') when 'array' then s.fields->'sample-by'
         when 'object' then jsonb_build_array(s.fields->'sample-by') else '[]'::jsonb end) b
  where s.app_id = 21120488
    and not coalesce(s.is_deleted_in_source, false)
    and (s.fields->'job-site'->>'item_id') in (select live.item_id::text from live)
  group by 1
)
select live.item_id,
       nullif(live.fields->>'id', '')::numeric::bigint                              as app_item_id,      -- Podio URL number
       live.fields->>'reference-3'                                          as reference,
       live.project_item_id,
       live.project_title,
       nullif(live.project_app_item_id, '')::numeric::bigint                        as project_app_item_id,
       left(live.fields->'samples-date'->>'start', 16)                      as start_local,      -- naive Perth time, as in Podio
       nullif(trim(regexp_replace(coalesce(live.fields->>'optional-identifier-field', ''), '<[^>]*>', '', 'g')), '') as identifier,
       left(coalesce(live.fields->'date-samples-submitted'->>'start', live.fields->>'date-samples-submitted', ''), 10) as samples_submitted,
       live.fields->>'generate-report'                                      as coc_generated,
       live.fields->>'send-report'                                          as coc_sent,
       live.fields->>'generate-final-report'                                as report_status,
       live.fields->>'send-final-report-to-client'                          as send_final,
       case
         when coalesce(live.fields->>'generate-report', '') ~* 'cancel'
           or coalesce(live.fields->>'generate-final-report', '') ~* 'cancel'
           or coalesce(live.fields->>'send-final-report-to-client', '') ~* 'no report required'           then 'cancelled'
         when coalesce(live.fields->>'generate-final-report', '') in ('Report Sent to Client', 'Invoiced')
           or coalesce(live.fields->>'send-final-report-to-client', '') = 'Confirmed - Report Sent to Client' then 'report_sent'
         when coalesce(live.fields->>'generate-final-report', '') = 'Report Generated'                      then 'report_generated'
         when coalesce(live.fields->>'generate-final-report', '') in ('Lab Results Loaded - Final Report Needed', 'Generate Final Report')
                                                                                                             then 'results_loaded'
         when coalesce(live.fields->>'send-report', '') in ('Send Field Sheet/COC to Laboratory', 'Confirmed - COC Sent to Lab')
                                                                                                             then 'coc_sent'
         else 'planned'
       end                                                                  as afm_stage,
       smp.samplers,
       coalesce(smp.podio_samples, 0)                                       as podio_samples,
       live.last_edit_on, live.synced_at
from live
left join smp on smp.event_item_id = live.item_id
where public.is_envss_staff();

revoke all on public.v_field_afm_status from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.v_field_afm_status from authenticated;
grant select on public.v_field_afm_status to authenticated;
comment on view public.v_field_afm_status is 'ENVSS Field draft (6 Dec 2026): read-only Podio AFM status for every AFM event on an active Occ Hygiene project, keyed by Podio item id. Staff only. Not a write path.';
