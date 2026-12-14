-- coc_v48_28_01_cc_lab_podio_copy.sql
-- ENVSS Field v48.28 (DRAFT, NOT APPLIED to any database). Written 14 Dec 2026 (AWST) for John's t1394u and t1395u:
--   "The email should also go to Lab@envss.com.au and the podio project should get a copy too."
--   "ok, can the email just include the Podio Project email too? Then it would also cc in podio item?"  (later: the Podio EVENT item)
-- Project luyprcmjyruznluboyms. For John (or the Field App Manager after John's OK) to run in the SQL editor. Safe to run more than once.
--
-- What this does (nothing else; no other table, view, bucket or row is touched, no row is rewritten):
--   1. Cc: the old column rule "cc_addr is null" is replaced by: a Cc is allowed only on a send row, and only lab@envss.com.au.
--      A send row that arrives with no Cc (an old phone, an offline queue made before the update) gets lab@ filled in by the guard trigger,
--      so every send is copied to lab@ whatever app version queued it. Alert and test rows can never carry a Cc.
--      The Podio event item's Email-to-item address is NOT stored in cc_addr: the worker reads it from Podio just before sending and adds it
--      to the Cc header itself. Staff and the app can never put an address there.
--   2. Podio copy log: five new columns the worker fills in AFTER the email is sent: podio_status (cc_added / failed / skipped),
--      podio_item_id (the event item), podio_cc_addr (the Podio address that was Cc'd; must look like a Podio Email-to-item address),
--      podio_message, podio_at. Staff cannot write them (no insert grant) and, as before, cannot update anything.
--   3. Guard trigger: same rules as v48.25 plus the above; podio_* may only be set on a row that is already sent, and a recorded
--      "cc_added" never goes back.
-- Staff column grants are NOT changed (SELECT stays on the 36 columns, INSERT on the 27). Podio status is read by John in the SQL editor.
-- Order matters: deploy the worker FIRST, then run this file, then publish the app (see README.md).

begin;

do $$ begin
  if to_regclass('public.envss_coc_sends') is null then raise exception 'Run coc_v48_25_01_envss_coc_sends_setup.sql first'; end if;
end $$;

-- 1. Cc rule
alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_cc_addr_check;
alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_cc_ok;
alter table public.envss_coc_sends add constraint envss_coc_sends_cc_ok
  check (cc_addr is null or (kind = 'send' and cc_addr = 'lab@envss.com.au'));

-- 2. Podio copy log (all nullable; null = not attempted)
alter table public.envss_coc_sends
  add column if not exists podio_status   text,
  add column if not exists podio_item_id  text,
  add column if not exists podio_cc_addr  text,
  add column if not exists podio_message  text,
  add column if not exists podio_at       timestamptz;

alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_podio_status_ok;
alter table public.envss_coc_sends add constraint envss_coc_sends_podio_status_ok
  check (podio_status is null or (kind = 'send' and podio_status in ('cc_added', 'failed', 'skipped')));
alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_podio_item_ok;
alter table public.envss_coc_sends add constraint envss_coc_sends_podio_item_ok
  check (podio_item_id is null or podio_item_id ~ '^\d{5,12}$');
alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_podio_cc_ok;
alter table public.envss_coc_sends add constraint envss_coc_sends_podio_cc_ok
  check (podio_cc_addr is null or (podio_status = 'cc_added'
    and podio_cc_addr ~ '^[a-z0-9][a-z0-9._+-]{3,80}@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+podio\.com$'));

-- the worker key (service_role) already has table-level select / insert / update, which covers the new columns; staff get nothing new.

-- 3. Guard trigger (v48.25 rules + Cc fill-in + podio rules)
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
    if new.kind = 'send' and new.cc_addr is null then new.cc_addr := 'lab@envss.com.au'; end if;   -- v48.28: every send is copied to lab@
    new.podio_status := null; new.podio_item_id := null; new.podio_cc_addr := null;
    new.podio_message := null; new.podio_at := null;                                              -- only the worker fills these in, after the send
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
  if (new.podio_status is not null or new.podio_item_id is not null or new.podio_cc_addr is not null) and new.status <> 'sent' then
    raise exception 'envss_coc_sends: the Podio copy is only recorded on a sent row';
  end if;
  if old.podio_status = 'cc_added' and new.podio_status is distinct from 'cc_added' then
    raise exception 'envss_coc_sends: a Podio copy that was added stays recorded';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.envss_coc_sends_guard() from public, anon, authenticated;

commit;

-- Check afterwards (read-only):
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.envss_coc_sends'::regclass and conname like '%cc%';
--   select ref, status, cc_addr, podio_status, podio_item_id, podio_cc_addr, podio_message from public.envss_coc_sends order by requested_at desc limit 5;
