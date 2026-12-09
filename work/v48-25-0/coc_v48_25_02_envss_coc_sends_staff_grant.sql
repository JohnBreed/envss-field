-- coc_v48_25_02_envss_coc_sends_staff_grant.sql
-- ENVSS Field v48.25.0: chain of custody check-and-send, step 2 of 2: let signed-in ENVSS staff read and queue rows.
-- DRAFT FOR JOHN TO RUN in the Supabase SQL editor, ONLY after: step 1 is in, the coc-worker key is in the Apps Script, the test email
-- to fieldapp@ has arrived (row status = sent), and v48.25.0 is published. Running this is what turns the Send card on in v48.25+.
-- Staff read every column EXCEPT id (they read "ref", the same value). Versions before 48.25 read "id", get "permission denied",
-- and so never show the Send card. RLS (step 1) still limits rows to @envss.com.au staff and inserts to queued send / alert rows.
-- Safe to run more than once. Undo: work/v48-25-0/coc_v48_25_01_envss_coc_sends_ROLLBACK.sql (part A only, or all of it).

begin;

do $$ begin
  if to_regclass('public.envss_coc_sends') is null then
    raise exception 'Run coc_v48_25_01_envss_coc_sends_setup.sql first';
  end if;
end $$;

revoke all on public.envss_coc_sends from anon;
revoke all on public.envss_coc_sends from authenticated;

grant select (ref, kind, status, resend_of, job_number, event_code, event_id, project_id, from_addr, to_addr, cc_addr, reply_to,
              subject, body_text, body_html, attachments, content_hash, collection, sample_count, sample_ids, checks, tech_flag, note,
              requested_by, requested_at, app_version, device, claimed_at, sent_at, gmail_message_id, gmail_thread_id, message, tries,
              next_at, created_at, updated_at)
  on public.envss_coc_sends to authenticated;

grant insert (id, kind, status, resend_of, job_number, event_code, event_id, project_id, from_addr, to_addr, cc_addr, reply_to,
              subject, body_text, body_html, attachments, content_hash, collection, sample_count, sample_ids, checks, tech_flag, note,
              requested_by, requested_at, app_version, device)
  on public.envss_coc_sends to authenticated;

commit;

-- Optional, John's call (not part of this file): raise the minimum app version so phones still on 48.24 or older must update before
-- adding new work:   update public.app_settings set value = '48.25.0', updated_at = now() where key = 'min_field_app_version';
-- (today it is 48.18; see the backup file for the current row before changing it).
