-- DRAFT, NOT APPLIED (6 Dec 2026 AWST). Needs John's yes before it is run on luyprcmjyruznluboyms.
-- Additive only: one NEW audit table + one NEW app_settings row (switch OFF). No existing table, row or policy is changed.
-- Rollback: afm_v48_24_02_status_writes_audit_ROLLBACK.sql
--
-- Audit trail for the draft "change Podio AFM status from the phone" path (edge function afm-status-write).
--   * One row per request (request_id from the phone = idempotency key; a replayed offline request never writes twice).
--   * Written ONLY by the edge function with the service role. Staff can read; nobody can update / delete from the app.
--   * Never deleted: rows move received -> applied | conflict | denied | error.
create table if not exists public.envss_afm_status_writes (
  request_id        text primary key check (length(request_id) between 8 and 80),
  item_id           bigint not null,                 -- Podio AFM Event item id (never the reference text)
  app_item_id       bigint,
  field_external_id text   not null check (field_external_id in ('generate-report','send-report','generate-final-report','send-final-report-to-client')),
  from_text         text   not null default '',      -- what the phone saw (the conflict check compares this with Podio)
  to_text           text   not null,
  to_option_id      integer,
  podio_text_before text,                            -- what Podio actually had when the function read it
  podio_revision_before integer,
  podio_revision_after  integer,
  status            text   not null default 'received' check (status in ('received','applied','conflict','denied','error')),
  detail            text   not null default '',
  requested_by      text   not null,                 -- staff email from the verified JWT
  device            text   not null default '',
  app_version       text   not null default '',
  queued_at         timestamptz,                      -- when the phone queued it (offline)
  created_at        timestamptz not null default now(),
  finished_at       timestamptz
);
create index if not exists envss_afm_status_writes_item on public.envss_afm_status_writes (item_id, created_at desc);
comment on table public.envss_afm_status_writes is 'ENVSS Field draft (6 Dec 2026): audit of AFM status changes requested from the field app and written to Podio by the afm-status-write edge function. Insert/update by service role only; never deleted.';

alter table public.envss_afm_status_writes enable row level security;
drop policy if exists envss_afm_status_writes_staff_read on public.envss_afm_status_writes;
create policy envss_afm_status_writes_staff_read on public.envss_afm_status_writes
  for select to authenticated using (public.is_envss_staff());
revoke all on public.envss_afm_status_writes from public, anon, authenticated;
grant select on public.envss_afm_status_writes to authenticated;

-- Server-side master switch, seeded OFF. The edge function refuses every write unless value = 'on'.
-- (The phone also needs ENVSS_CONFIG.afmStatusWrite = true; both must be on.)
insert into public.app_settings (key, value, note, updated_by)
values ('afm_status_write', 'off',
        'on = staff may change Podio AFM status from the field app (edge function afm-status-write). Anything else = off.',
        'v48.24 draft migration')
on conflict (key) do nothing;
