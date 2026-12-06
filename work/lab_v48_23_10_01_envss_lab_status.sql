-- lab_v48_23_10_01_envss_lab_status.sql  (ENVSS Field v48.23.10 lab-status chips)
-- NOT APPLIED. DO NOT APPLY until John Breed approves this exact change. Rollback: lab_v48_23_10_01_envss_lab_status_rollback.sql
-- Written 6 Dec 2026 (AWST). Tested locally in PGlite: work/v48-23-10/sql.test.mjs. Project luyprcmjyruznluboyms.
-- Purpose: hold lab and report stages for the ENVSS Field app, written only by the
-- Lab-Sync runner (service_role). The app and signed-in staff may SELECT only.
-- Never write lab or report data into envss_trains / envss_events payloads.
-- Depends on: public.is_envss_staff() (already live).
-- No rows are deleted. Corrections set superseded_at and insert a new row.

begin;

create table if not exists public.envss_lab_status (
  id                    text primary key,                 -- 's:' || train_id || ':' || batch || ':' || stage  or  'r:' || job_number || ':' || lab_no
  row_kind              text not null check (row_kind in ('sample', 'unmatched_receipt')),
  train_id              text,                             -- envss_trains.id; null for unmatched receipt lines
  event_id              text,                             -- envss_events.id when known
  event_code            text,
  job_number            text not null check (job_number ~ '^[0-9]{7}$'),
  field_id              text,                             -- cassette / filter / tube / badge number (client sample id)
  sample_no             text,
  lab                   text,                             -- e.g. Envirolab Perth, Envirolab Sydney
  batch                 text,                             -- e.g. PHK2288, 422654
  lab_no                text,                             -- e.g. PHK2288-01, 422654/7521
  stage                 text not null check (stage in ('coc_created', 'at_lab', 'results_received')),
  coc_created_at        timestamptz,
  received_on           date,                             -- SRA Date Sample Received (calendar date from the lab, not a zone conversion)
  due_on                date,                             -- SRA Date Results Expected
  results_at            timestamptz,                      -- results email date
  receipt_message_id    text,
  results_message_id    text,
  match_via             text,                             -- 'lab number', 'Field_ID only', 'leading zero assumed', 'blank matcher', 'unmatched receipt'
  flags                 jsonb not null default '[]'::jsonb,
  source                jsonb not null default '{}'::jsonb,  -- lab-sync sheet id, parsed message ids; no names/DOB
  superseded_at         timestamptz,                      -- set when a later row replaces this one; never delete
  updated_at            timestamptz not null default now(),
  updated_by            text not null default 'lab-sync-runner',
  constraint envss_lab_status_sample_chk check (
    (row_kind = 'sample' and coalesce(train_id, '') <> '')
    or
    (row_kind = 'unmatched_receipt' and train_id is null and coalesce(lab_no, '') <> '')
  )
);

create unique index if not exists envss_lab_status_sample_live
  on public.envss_lab_status (train_id, coalesce(batch, ''))
  where row_kind = 'sample' and superseded_at is null;

create unique index if not exists envss_lab_status_receipt_live
  on public.envss_lab_status (job_number, lab_no)
  where row_kind = 'unmatched_receipt' and superseded_at is null;

create index if not exists envss_lab_status_event
  on public.envss_lab_status (event_id)
  where superseded_at is null;

create index if not exists envss_lab_status_job
  on public.envss_lab_status (job_number)
  where superseded_at is null;

create index if not exists envss_lab_status_field
  on public.envss_lab_status (job_number, field_id)
  where superseded_at is null and field_id is not null;

create index if not exists envss_lab_status_updated
  on public.envss_lab_status (updated_at desc);

comment on table public.envss_lab_status is
  'Lab stage per field sample or unmatched receipt line. Written only by the Lab-Sync runner. Not part of device sync merge.';

create table if not exists public.envss_lab_events (
  event_id              text primary key,                 -- envss_events.id
  event_code            text,
  job_number            text not null check (job_number ~ '^[0-9]{7}$'),
  podio_item_id         text,
  coc_created_at        timestamptz,                      -- from ev.audit "Create COC" / Form 302 download
  coc_source            text,                             -- 'event_audit', 'office', 'unknown'
  coc_media_ids         jsonb not null default '[]'::jsonb, -- snapshot of lab sample ids on the COC when known; may be empty on backfill
  report_stage          text check (report_stage is null or report_stage in ('drafted', 'issued')),
  report_source         text,                             -- 'podio_hls', 'office', 'drive_doc'
  report_doc_url        text,
  podio_coc_status      text,                             -- read-only copy, e.g. Lab Results Received
  podio_hls             text,                             -- read-only copy of project High Level Status
  flags                 jsonb not null default '[]'::jsonb, -- field-not-on-receipt, unmatched receipt, typo
  updated_at            timestamptz not null default now(),
  updated_by            text not null default 'lab-sync-runner'
);

create index if not exists envss_lab_events_job
  on public.envss_lab_events (job_number);

comment on table public.envss_lab_events is
  'Event-level COC and report stage. Written by the Lab-Sync runner. Optional later office tick would need a narrow extra policy, not added here.';

alter table public.envss_lab_status enable row level security;
alter table public.envss_lab_events enable row level security;

revoke all on public.envss_lab_status from anon, authenticated, public;
revoke all on public.envss_lab_events from anon, authenticated, public;

drop policy if exists envss_lab_status_staff_select on public.envss_lab_status;
drop policy if exists envss_lab_events_staff_select on public.envss_lab_events;

create policy envss_lab_status_staff_select on public.envss_lab_status
  for select to authenticated using (public.is_envss_staff());

create policy envss_lab_events_staff_select on public.envss_lab_events
  for select to authenticated using (public.is_envss_staff());

grant select on public.envss_lab_status to authenticated;
grant select on public.envss_lab_events to authenticated;
-- The Lab-Sync runner writes with the service role (bypasses RLS): select, insert and update only.
-- No deletes for anyone, the runner included: rows that no longer apply get superseded_at.
grant select, insert, update on public.envss_lab_status to service_role;
grant select, insert, update on public.envss_lab_events to service_role;
revoke delete, truncate on public.envss_lab_status from service_role;
revoke delete, truncate on public.envss_lab_events from service_role;
-- No INSERT/UPDATE/DELETE policies for authenticated or anon.

commit;
