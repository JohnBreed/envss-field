-- Backup of the LIVE definitions on Supabase project luyprcmjyruznluboyms, read 18 Dec 2026 ~12:16 PM AWST before v48.32.2.
-- Table public.envss_coc_sends.

-- Constraint envss_coc_sends_cc_ok (the only rule that checks cc_addr):
-- CHECK (((cc_addr IS NULL) OR ((kind = 'send'::text) AND (cc_addr = 'lab@envss.com.au'::text))))

-- Trigger:
-- CREATE TRIGGER envss_coc_sends_guard BEFORE INSERT OR UPDATE ON public.envss_coc_sends FOR EACH ROW EXECUTE FUNCTION envss_coc_sends_guard()

-- Guard function (does NOT need changing for v48.32.2; kept for reference / rollback completeness):
CREATE OR REPLACE FUNCTION public.envss_coc_sends_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$
;

-- RLS policies on envss_coc_sends (unchanged by v48.32.2):
-- envss_coc_sends_staff_insert: INSERT roles={authenticated} check=(is_envss_staff() AND (kind = ANY (ARRAY['send'::text, 'alert'::text])) AND (status = 'queued'::text) AND (sent_at IS NULL) AND (claimed_at IS NULL) AND (gmail_message_id IS NULL) AND (tries = 0))
-- envss_coc_sends_staff_select: SELECT roles={authenticated} using=is_envss_staff()

-- Rows at backup time: send/sent cc=lab@ x3, send/sent cc=null x1, test/sent cc=null x1. No queued rows.
