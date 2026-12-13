-- ENVSS Field afm-sync DRAFT (13 Dec 2026 AWST). NOT APPLIED. Needs John's approval before it is run on luyprcmjyruznluboyms.
-- Additive only: audit table for afm-sample-write + server switch seeded OFF. Staff can read; only the service role writes. Rows are never deleted.
begin;
create table if not exists public.envss_afm_sample_writes (
  request_id text primary key,
  event_item_id bigint not null,
  requested_by text,
  device text,
  app_version text,
  status text not null check (status in ('received','blocked','refused_coc','denied','applied','applied_with_conflicts','partial','verify_failed','error','rolled_back','dry_run_ok','dry_run_conflicts')),
  result jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
alter table public.envss_afm_sample_writes enable row level security;
revoke all on public.envss_afm_sample_writes from anon, authenticated;
grant select on public.envss_afm_sample_writes to authenticated;
drop policy if exists envss_afm_sample_writes_staff_read on public.envss_afm_sample_writes;
create policy envss_afm_sample_writes_staff_read on public.envss_afm_sample_writes for select to authenticated using (public.is_envss_staff());
insert into public.app_settings(key, value) values ('afm_sample_write', 'off') on conflict (key) do nothing;
commit;
