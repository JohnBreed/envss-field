-- DO NOT APPLY without John's yes.  Nothing here has been run.
-- Additive: add Podio "Job Type of HYG Event" (job-type-of-hyg-event) to the staff-only view v_field_hyg_events.
-- Why: the field app uses this field to decide hygiene vs fit-only and to refresh podioTypes. The view never
-- included it, so a Podio refresh falls back to the often-stale HYG Event Reference text.
-- After John split 0019300 by Job Type, that gap would let auto-create treat new HPFT item 177 as a hygiene
-- ACA-NSED event (the reference text still lists HPFT,RFT,ACA NSED). Existing grants and is_envss_staff() stay.
-- Read only. No table data is changed. Rollback: view_v_field_hyg_events_add_job_type_ROLLBACK.sql

create or replace view public.v_field_hyg_events with (security_invoker = false) as
select pi.item_id, pi.title, pi.last_edit_on, pi.synced_at,
       jsonb_build_object(
         'project', pi.fields->'project', 'reference-3', pi.fields->'reference-3', 'job-number', pi.fields->'job-number',
         'site-works-start-date', pi.fields->'site-works-start-date', 'site-works-start-date-status', pi.fields->'site-works-start-date-status',
         'site-contact-namephone', pi.fields->'site-contact-namephone', 'company', pi.fields->'company',
         'first-name', pi.fields->'first-name', 'last-name', pi.fields->'last-name', 'job-role', pi.fields->'job-role',
         'contact-number', pi.fields->'contact-number', 'email', pi.fields->'email', 'task-description', pi.fields->'task-description',
         'selection', pi.fields->'selection', 'which-laboratory-is-processing-samples', pi.fields->'which-laboratory-is-processing-samples',
         'report-submitted-by', pi.fields->'report-submitted-by', 'generate-report', pi.fields->'generate-report',
         'generate-final-report', pi.fields->'generate-final-report', 'equipment-details', pi.fields->'equipment-details',
         'google-drive-job-folder-link', pi.fields->'google-drive-job-folder-link', 'field-sheet-link', pi.fields->'field-sheet-link',
         'job-type-of-hyg-event', pi.fields->'job-type-of-hyg-event'
       ) as fields
from public.podio_items pi
where pi.app_id = 24280319 and not coalesce(pi.is_deleted_in_source, false) and public.is_envss_staff();
revoke all on public.v_field_hyg_events from public, anon;
grant select on public.v_field_hyg_events to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.v_field_hyg_events from authenticated, anon, public;
alter view public.v_field_hyg_events set (security_barrier = true);
comment on view public.v_field_hyg_events is 'ENVSS Field: read-only HYG Assessment Events (Podio app 24280319) from the podio_items mirror, including Job Type. Staff only via is_envss_staff(). Never written back to Podio.';
