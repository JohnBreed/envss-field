-- coc_v48_25_01_envss_coc_sends_setup.sql
-- ENVSS Field v48.25.0: chain of custody check-and-send, step 1 of 2 (table, checks, RLS, trigger). Project luyprcmjyruznluboyms.
-- DRAFT FOR JOHN TO RUN in the Supabase SQL editor. Written 2026-12-10 (AWST). Replaces the never-applied v48.19 draft
-- (work/coc_v48_19_01_envss_coc_sends.sql): the sender is now fieldapp@envss.com.au (John t1120u), not lab@.
--
-- What this does
--   * Creates public.envss_coc_sends, the queue + permanent log of "send the CoC to the lab" (kind send), "CoC error report to John"
--     (kind alert) and one-off setup tests to fieldapp@ itself (kind test).
--   * The TABLE decides who can be emailed, not the app: send -> the lab (ohlwa@mpl.com.au) only, alert -> John only,
--     test -> fieldapp@ only, always From fieldapp@. Changing an address is a new migration (deliberate).
--   * Row level security on. Staff get NO access in this step (no grant), so the live app keeps the Send card hidden.
--     Step 2 (coc_v48_25_02_envss_coc_sends_staff_grant.sql) gives staff read + insert, after the worker test has passed.
--   * The worker (Apps Script) uses a dedicated secret API key named coc-worker. It can read, insert (tests) and update rows. Nobody can
--     delete or truncate rows: the log is append-only (no hard deletes).
--   * Column "ref" is a copy of "id". Staff will be allowed to read every column EXCEPT id (step 2), and v48.25+ reads ref. Versions
--     before 48.25 read id, get "permission denied", and so never show the Send card (they would send From lab@, which the table refuses).
-- Safe to run more than once (if not exists / drop policy if exists / create or replace). Touches no other table, view, bucket or row.
-- Needs: public.is_envss_staff() (exists), auth.jwt() (Supabase), bucket field-exports with policy field_exports_staff_insert (exists).

begin;

create table if not exists public.envss_coc_sends (
  id              text primary key check (id ~ '^(cs|al|ts)_[A-Za-z0-9-]{8,64}$'),   -- client-generated: a retried tap is idempotent
  ref             text generated always as (id) stored,              -- what staff read (see header); never written by anyone
  kind            text not null check (kind in ('send', 'alert', 'test')),
  status          text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  resend_of       text references public.envss_coc_sends (id),       -- amended / repeat sends point at the one they follow
  job_number      text not null check (job_number ~ '^\d{7}$'),
  event_code      text not null,
  event_id        text,
  project_id      text,
  from_addr       text not null check (from_addr = 'fieldapp@envss.com.au'),
  to_addr         text not null,
  cc_addr         text check (cc_addr is null),                       -- nobody is copied, ever
  reply_to        text check (reply_to is null or reply_to = 'lab@envss.com.au'),
  subject         text not null check (length(subject) between 1 and 300),
  body_text       text not null,
  body_html       text,
  attachments     jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),   -- [{name, mime, bucket, path, bytes}]
  content_hash    text,                                               -- sha-256 of the CoC content (kind send): duplicate guard
  collection      jsonb,                                              -- {date, from, to, location}: when / where the lab collects
  sample_count    integer,
  sample_ids      jsonb,
  checks          jsonb,                                              -- warnings shown to the tech, or the failing checks for an alert
  tech_flag       jsonb,                                              -- {raised, manual, comment, at}: "Something looks wrong"
  note            text,                                               -- reason typed for an amended / repeat send
  requested_by    text not null,                                      -- the signed-in user's email (forced by the trigger for staff)
  requested_at    timestamptz not null default now(),
  app_version     text,
  device          text,
  claimed_at      timestamptz,
  sent_at         timestamptz,
  gmail_message_id text,
  gmail_thread_id  text,
  message         text,
  tries           integer not null default 0 check (tries between 0 and 50),
  next_at         timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint envss_coc_sends_to_ok check (
       (kind = 'send'  and to_addr = 'ohlwa@mpl.com.au')
    or (kind = 'alert' and to_addr = 'john@envss.com.au')
    or (kind = 'test'  and to_addr = 'fieldapp@envss.com.au')
  ),
  constraint envss_coc_sends_alert_flag check (kind <> 'alert' or (tech_flag is not null and length(coalesce(tech_flag ->> 'comment', '')) >= 20)),
  constraint envss_coc_sends_send_hash check (kind <> 'send' or (content_hash is not null and collection is not null)),
  constraint envss_coc_sends_attach_bucket check (not jsonb_path_exists(attachments, '$[*] ? (@.bucket != "field-exports")'))
);

comment on table public.envss_coc_sends is
  'ENVSS Field v48.25: CoC send queue + permanent log. App inserts (staff, after step 2); Apps Script worker (secret key coc-worker) sends From fieldapp@ and updates. No deletes.';

-- Server-side duplicate guard: one live send per CoC content per event. Amended sends differ in content_hash or carry resend_of.
create unique index if not exists envss_coc_sends_one_live_send
  on public.envss_coc_sends (event_code, content_hash)
  where kind = 'send' and resend_of is null and status in ('queued', 'sending', 'sent');
create unique index if not exists envss_coc_sends_one_live_resend
  on public.envss_coc_sends (resend_of, content_hash)
  where kind = 'send' and resend_of is not null and status in ('queued', 'sending', 'sent');
create index if not exists envss_coc_sends_due   on public.envss_coc_sends (next_at) where status = 'queued';
create index if not exists envss_coc_sends_event on public.envss_coc_sends (event_code, requested_at);
create index if not exists envss_coc_sends_resend_of on public.envss_coc_sends (resend_of) where resend_of is not null;

-- Privileges. Supabase's default privileges would give anon and authenticated everything on a new table: take that away.
alter table public.envss_coc_sends enable row level security;
revoke all on public.envss_coc_sends from public, anon, authenticated;
revoke all on public.envss_coc_sends from service_role;
grant select, insert, update on public.envss_coc_sends to service_role;   -- the coc-worker secret key; no delete, no truncate

-- Policies (they only matter for staff once step 2 grants access). The worker's secret key bypasses RLS.
drop policy if exists envss_coc_sends_staff_select on public.envss_coc_sends;
drop policy if exists envss_coc_sends_staff_insert on public.envss_coc_sends;
create policy envss_coc_sends_staff_select on public.envss_coc_sends
  for select to authenticated using (public.is_envss_staff());
create policy envss_coc_sends_staff_insert on public.envss_coc_sends
  for insert to authenticated with check (
    public.is_envss_staff()
    and kind in ('send', 'alert')                              -- staff can never queue a test row
    and status = 'queued' and sent_at is null and claimed_at is null and gmail_message_id is null and tries = 0
  );
-- no update / delete policy for staff: the log is append-only for them

-- Trigger: who = the signed-in user (staff), queued on insert, updated_at on every change, and kind / addresses / content never change.
create or replace function public.envss_coc_sends_guard()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if current_user = 'authenticated' then
      if lower(coalesce(auth.jwt() ->> 'email', '')) <> lower(coalesce(new.requested_by, '')) then
        raise exception 'requested_by must be the signed-in user';
      end if;
      if new.kind not in ('send', 'alert') then raise exception 'staff can only queue send or alert rows'; end if;
    end if;
    new.requested_at := now();
    new.created_at := now();
    new.status := 'queued';
    new.updated_at := now();
    return new;
  end if;
  -- UPDATE (worker only; staff have no update grant)
  if new.id is distinct from old.id or new.kind is distinct from old.kind or new.from_addr is distinct from old.from_addr
     or new.to_addr is distinct from old.to_addr or new.cc_addr is distinct from old.cc_addr or new.subject is distinct from old.subject
     or new.body_text is distinct from old.body_text or new.body_html is distinct from old.body_html
     or new.attachments is distinct from old.attachments or new.content_hash is distinct from old.content_hash
     or new.requested_by is distinct from old.requested_by or new.requested_at is distinct from old.requested_at
     or new.job_number is distinct from old.job_number or new.event_code is distinct from old.event_code then
    raise exception 'envss_coc_sends: only status / delivery fields may change after a row is queued';
  end if;
  if old.status = 'sent' and new.status is distinct from 'sent' then
    raise exception 'envss_coc_sends: a sent row stays sent';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.envss_coc_sends_guard() from public, anon, authenticated;

drop trigger if exists envss_coc_sends_guard on public.envss_coc_sends;
create trigger envss_coc_sends_guard before insert or update on public.envss_coc_sends
  for each row execute function public.envss_coc_sends_guard();

commit;

-- After running: the "Results" panel should say "Success. No rows returned". Then run work/v48-25-0/coc_v48_25_check.sql (read-only).
