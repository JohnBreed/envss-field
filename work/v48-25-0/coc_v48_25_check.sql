-- coc_v48_25_check.sql  READ-ONLY. Run after step 1, after the test send, and after step 2. Changes nothing.
select to_regclass('public.envss_coc_sends') is not null as table_exists,
       (select relrowsecurity from pg_class where oid = to_regclass('public.envss_coc_sends')) as rls_on;
select grantee, privilege_type, count(*) as columns
  from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'envss_coc_sends' and grantee in ('anon', 'authenticated', 'service_role')
 group by 1, 2 order by 1, 2;                    -- after step 1: service_role only. After step 2: authenticated SELECT 36 (no id), INSERT 27.
select has_column_privilege('authenticated', 'public.envss_coc_sends', 'id', 'SELECT') as staff_can_read_id;   -- must be false
select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'envss_coc_sends' order by 1;
select id, kind, status, to_addr, sent_at, gmail_message_id is not null as has_gmail_id, message
  from public.envss_coc_sends order by requested_at desc limit 10;   -- the test row should be kind test, status sent
