-- coc_v48_28_01_cc_lab_podio_copy_ROLLBACK.sql  (DRAFT, NOT APPLIED)
-- Puts the v48.25 Cc rule and guard trigger back. Keeps every row and every podio_* column and value (nothing is dropped or rewritten),
-- so the log stays complete. Rows already queued WITH lab@ as Cc are left as they are: the old rule is re-added NOT VALID, so it only
-- applies to new rows. Safe to run more than once. Run it BEFORE rolling the worker back if the new worker is still live.
begin;
alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_cc_ok;
alter table public.envss_coc_sends drop constraint if exists envss_coc_sends_cc_addr_check;
alter table public.envss_coc_sends add constraint envss_coc_sends_cc_addr_check check (cc_addr is null) not valid;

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
commit;
