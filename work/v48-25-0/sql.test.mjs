/* Local Postgres (PGlite, in memory) test of the v48.25.0 CoC send SQL. Never touches Supabase. */
/* Needs PGlite (Postgres in WASM): npm i @electric-sql/pglite@0.2 in a scratch folder, then PGLITE=<that folder>/node_modules/@electric-sql/pglite/dist/index.js */
const { PGlite } = await import(process.env.PGLITE || "/workspace/envss-v4824/sqltest/node_modules/@electric-sql/pglite/dist/index.js");
import fs from "fs";
const W = process.env.W || new URL(".", import.meta.url).pathname;
const setup = fs.readFileSync(W + "coc_v48_25_01_envss_coc_sends_setup.sql", "utf8");
const grant = fs.readFileSync(W + "coc_v48_25_02_envss_coc_sends_staff_grant.sql", "utf8");
const rollback = fs.readFileSync(W + "coc_v48_25_01_envss_coc_sends_ROLLBACK.sql", "utf8");
const check_ = fs.readFileSync(W + "coc_v48_25_check.sql", "utf8");
const results = [];
const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && d ? " — " + String(d).slice(0, 400) : "")); };
async function fresh() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant execute on function auth.jwt() to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    CREATE OR REPLACE FUNCTION public.is_envss_staff() RETURNS boolean LANGUAGE sql STABLE SET search_path TO '' AS $f$
      select coalesce((auth.jwt() ->> 'role') = 'authenticated' and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
        and lower(auth.jwt() ->> 'email') like '%@envss.com.au', false); $f$;
    create table public.app_settings (key text primary key, value text);
  `);
  return db;
}
const STAFF = JSON.stringify({ role: "authenticated", email: "tech.one@envss.com.au" });
const OUTSIDER = JSON.stringify({ role: "authenticated", email: "someone@gmail.com" });
async function as(db, role, claims, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claims', '${(claims || "").replace(/'/g, "''")}', false); set role ${role};`);
  try { const r = await db.query(sql, params || []); return { ok: true, rows: r.rows }; }
  catch (e) { return { ok: false, err: String(e.message || e) }; }
  finally { await db.exec("reset role;"); }
}
const sendIns = (o = {}) => {
  const r = Object.assign({ id: "cs_11111111-2222-4333-8444-555555555555", kind: "send", status: "queued", job_number: "0019358", event_code: "0019358-001", from_addr: "fieldapp@envss.com.au",
    to_addr: "ohlwa@mpl.com.au", reply_to: "lab@envss.com.au", subject: "ENVSS CoC 0019358-001", body_text: "hi", attachments: '[{"name":"a.pdf","bucket":"field-exports","path":"g/x/a.pdf"}]',
    content_hash: "h1", collection: '{"date":"2026-12-11"}', requested_by: "tech.one@envss.com.au", app_version: "48.25.0" }, o);
  const k = Object.keys(r);
  return { sql: `insert into public.envss_coc_sends (${k.join(",")}) values (${k.map((_, i) => "$" + (i + 1)).join(",")})`, params: Object.values(r) };
};

let db = await fresh();
await db.exec(setup); await db.exec(setup);
check("setup runs twice without error (idempotent)", true);
let r = await db.query("select count(*)::int n from information_schema.column_privileges where table_name='envss_coc_sends' and grantee in ('anon','authenticated')");
check("after step 1: anon / authenticated have NO privileges (Supabase default grants removed)", r.rows[0].n === 0, JSON.stringify(r.rows));
r = await db.query("select relrowsecurity from pg_class where relname='envss_coc_sends'"); check("RLS is on", r.rows[0].relrowsecurity === true);
let q = sendIns(); let x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("after step 1: staff insert is refused (live app cannot queue)", !x.ok && /permission denied/.test(x.err), x.err);
x = await as(db, "authenticated", STAFF, "select id from public.envss_coc_sends limit 1");
check("after step 1: old-version probe (select id) gets permission denied", !x.ok && /permission denied/.test(x.err), x.err);
/* worker test row (service_role = coc-worker secret key) */
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "insert into public.envss_coc_sends (id,kind,job_number,event_code,from_addr,to_addr,reply_to,subject,body_text,requested_by,app_version) values ('ts_abcdefgh-1234','test','0000000','SETUP-TEST','fieldapp@envss.com.au','fieldapp@envss.com.au','lab@envss.com.au','test','body','coc-worker setup test','worker')");
check("worker key can queue a kind=test row to fieldapp@", x.ok, x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "insert into public.envss_coc_sends (id,kind,job_number,event_code,from_addr,to_addr,subject,body_text,requested_by) values ('ts_abcdefgh-9999','test','0000000','SETUP-TEST','fieldapp@envss.com.au','ohlwa@mpl.com.au','t','b','w')");
check("a test row to the lab address is refused by the table", !x.ok && /envss_coc_sends_to_ok/.test(x.err), x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "update public.envss_coc_sends set status='sending', claimed_at=now(), tries=1 where id='ts_abcdefgh-1234' and status='queued' returning id, status");
check("worker can claim (queued -> sending) with a conditional update", x.ok && x.rows.length === 1, x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "update public.envss_coc_sends set status='sent', sent_at=now(), gmail_message_id='m1' where id='ts_abcdefgh-1234' returning status");
check("worker can mark it sent", x.ok && x.rows[0].status === "sent", x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "update public.envss_coc_sends set status='queued' where id='ts_abcdefgh-1234'");
check("a sent row cannot go back to queued (no double send)", !x.ok && /stays sent/.test(x.err), x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "update public.envss_coc_sends set to_addr='someone@example.com' where id='ts_abcdefgh-1234'");
check("worker cannot change the recipient / content after queueing", !x.ok, x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "delete from public.envss_coc_sends");
check("worker key cannot delete rows (no hard deletes)", !x.ok && /permission denied/.test(x.err), x.err);
x = await as(db, "service_role", JSON.stringify({ role: "service_role" }), "truncate public.envss_coc_sends");
check("worker key cannot truncate", !x.ok, x.err);

/* step 2 */
await db.exec(grant); await db.exec(grant);
check("staff grant runs twice without error", true);
q = sendIns(); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("after step 2: staff can queue a send row From fieldapp@ to the lab", x.ok, x.err);
x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("same id twice: primary-key conflict (the app treats it as already queued)", !x.ok && /envss_coc_sends_pkey/.test(x.err), x.err);
q = sendIns({ id: "cs_22222222-2222-4333-8444-555555555555" }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("same CoC content again: refused by the one-live-send index (no duplicate email)", !x.ok && /one_live_send/.test(x.err), x.err);
q = sendIns({ id: "cs_33333333-2222-4333-8444-555555555555", from_addr: "lab@envss.com.au", content_hash: "h2" }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("a row From lab@ (versions before 48.25) is refused", !x.ok && /from_addr/.test(x.err), x.err);
q = sendIns({ id: "cs_44444444-2222-4333-8444-555555555555", to_addr: "someone@example.com", content_hash: "h3" }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("a send to any address but the lab is refused", !x.ok && /to_ok/.test(x.err), x.err);
q = sendIns({ id: "cs_55555555-2222-4333-8444-555555555555", cc_addr: "tech.one@envss.com.au", content_hash: "h4" }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("a Cc is refused", !x.ok, x.err);
q = sendIns({ id: "ts_66666666-2222-4333-8444-555555555555", kind: "test", to_addr: "fieldapp@envss.com.au", content_hash: null, collection: null }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("staff cannot queue a test row", !x.ok, x.err);
q = sendIns({ id: "cs_77777777-2222-4333-8444-555555555555", requested_by: "boss@envss.com.au", content_hash: "h5" }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("requested_by must be the signed-in user", !x.ok && /signed-in user/.test(x.err), x.err);
q = sendIns({ id: "cs_88888888-2222-4333-8444-555555555555", status: "sent", content_hash: "h6" }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
r = await db.query("select status from public.envss_coc_sends where id='cs_88888888-2222-4333-8444-555555555555'");
check("a staff row claiming status sent is stored as queued (the worker still has to send it)", x.ok && r.rows[0].status === "queued", x.err);
q = sendIns({ id: "cs_99999999-2222-4333-8444-555555555555", content_hash: "h7", requested_by: "someone@gmail.com" }); x = await as(db, "authenticated", OUTSIDER, q.sql, q.params);
check("a non-ENVSS account cannot queue (RLS)", !x.ok, x.err);
q = sendIns({ id: "al_99999999-2222-4333-8444-555555555555", kind: "alert", to_addr: "john@envss.com.au", content_hash: null, tech_flag: '{"comment":"the volume for sample 3 is wrong here"}' }); x = await as(db, "authenticated", STAFF, q.sql, q.params);
check("staff can queue an error report to John (comment >= 20 chars)", x.ok, x.err);
x = await as(db, "authenticated", STAFF, "select ref, status from public.envss_coc_sends where event_code='0019358-001' order by ref");
check("v48.25 probe / refresh (select ref) works for staff", x.ok && x.rows.length === 3, x.err || JSON.stringify(x.rows));
x = await as(db, "authenticated", STAFF, "select id from public.envss_coc_sends limit 1");
check("after step 2: old-version probe (select id) still gets permission denied (Send card stays hidden on 48.24 and older)", !x.ok && /permission denied/.test(x.err), x.err);
x = await as(db, "authenticated", OUTSIDER, "select ref from public.envss_coc_sends");
check("a non-ENVSS account sees no rows", x.ok && x.rows.length === 0, x.err);
x = await as(db, "authenticated", STAFF, "update public.envss_coc_sends set status='cancelled'");
check("staff cannot update rows", !x.ok && /permission denied/.test(x.err), x.err);
x = await as(db, "authenticated", STAFF, "delete from public.envss_coc_sends");
check("staff cannot delete rows", !x.ok && /permission denied/.test(x.err), x.err);
x = await as(db, "anon", "", "select ref from public.envss_coc_sends");
check("anon has no access", !x.ok, x.err);
r = await db.query("select count(*)::int n from public.app_settings"); check("other tables untouched", r.rows[0].n === 0);
{ let ok = true, err = ""; try { await db.exec(check_); } catch (e) { ok = false; err = e.message; } check("check.sql runs", ok, err); }
r = await db.query("select grantee, privilege_type, count(*)::int n from information_schema.column_privileges where table_name='envss_coc_sends' and grantee='authenticated' group by 1,2 order by 2");
check("after step 2: staff SELECT on 36 columns (all but id), INSERT on 27", JSON.stringify(r.rows.map(x => [x.privilege_type, x.n])) === JSON.stringify([["INSERT", 27], ["SELECT", 36]]), JSON.stringify(r.rows));

/* rollback with rows: kept as a tombstone */
await db.exec(rollback);
r = await db.query("select relname from pg_class where relname like 'envss_coc_sends%' and relkind='r'");
check("rollback with rows: table kept, renamed envss_coc_sends_retired_<stamp>", r.rows.length === 1 && /^envss_coc_sends_retired_\d{8}_\d{4}$/.test(r.rows[0].relname), JSON.stringify(r.rows));
const ret = r.rows[0] && r.rows[0].relname;
r = await db.query(`select count(*)::int n from public.${ret}`); check("rollback kept every row (4)", r.rows[0].n === 4, r.rows[0].n);
x = await as(db, "authenticated", STAFF, `select ref from public.${ret}`); check("rollback: staff lose access to the kept table", !x.ok, x.err);
r = await db.query("select count(*)::int n from pg_proc where proname='envss_coc_sends_guard'"); check("rollback dropped the trigger function", r.rows[0].n === 0);
await db.exec(rollback); check("rollback runs again without error (nothing left to undo)", true);
await db.exec(setup); r = await db.query("select count(*)::int n from public.envss_coc_sends"); check("setup can be re-applied after a rollback (fresh, empty table)", r.rows[0].n === 0);
r = await db.query("select indexname from pg_indexes where tablename='envss_coc_sends' order by 1");
check("re-applied setup has its own duplicate-guard indexes again", r.rows.map(x => x.indexname).join(",") === "envss_coc_sends_due,envss_coc_sends_event,envss_coc_sends_one_live_resend,envss_coc_sends_one_live_send,envss_coc_sends_pkey,envss_coc_sends_resend_of", JSON.stringify(r.rows));
await db.exec(rollback); r = await db.query("select count(*)::int n from pg_class where relname='envss_coc_sends'"); check("rollback of an EMPTY table drops it", r.rows[0].n === 0);
r = await db.query(`select count(*)::int n from public.${ret}`); check("the earlier retired table is still there", r.rows[0].n === 4);
const f = results.filter(v => !v).length; console.log(`\n${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
