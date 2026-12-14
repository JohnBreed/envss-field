/* Local Postgres (PGlite, in memory) test of the v48.28 SQL (Cc lab@ + Podio copy log) applied on top of v48.25 steps 1 and 2. Never touches Supabase. */
const { PGlite } = await import(process.env.PGLITE || "/workspace/pgtest-local/node_modules/@electric-sql/pglite/dist/index.js");
import fs from "fs";
const W25 = process.env.W25 || new URL("../v48-25-0/", import.meta.url).pathname, W = new URL(".", import.meta.url).pathname;
const setup = fs.readFileSync(W25 + "coc_v48_25_01_envss_coc_sends_setup.sql", "utf8"), grant = fs.readFileSync(W25 + "coc_v48_25_02_envss_coc_sends_staff_grant.sql", "utf8");
const mig = fs.readFileSync(W + "coc_v48_28_01_cc_lab_podio_copy.sql", "utf8"), rb = fs.readFileSync(W + "coc_v48_28_01_cc_lab_podio_copy_ROLLBACK.sql", "utf8");
const results = [];
const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && d ? " — " + String(d).slice(0, 400) : "")); };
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
    select coalesce((auth.jwt() ->> 'role') = 'authenticated' and lower(auth.jwt() ->> 'email') like '%@envss.com.au', false); $f$;
`);
const STAFF = JSON.stringify({ role: "authenticated", email: "tech.one@envss.com.au" }), SVC = JSON.stringify({ role: "service_role" });
async function as(role, claims, sql, params) {
  await db.exec("reset role; select set_config('request.jwt.claims', '" + (claims || "").replace(/'/g, "''") + "', false); set role " + role + ";");
  try { const r = await db.query(sql, params || []); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, err: String(e.message || e) }; } finally { await db.exec("reset role;"); }
}
const ins = (o = {}) => { const r = Object.assign({ id: "cs_11111111-2222-4333-8444-555555555555", kind: "send", status: "queued", job_number: "0019158", event_code: "0019158-DMIRS-SRS-001", project_id: "podio-3403696490",
  from_addr: "fieldapp@envss.com.au", to_addr: "ohlwa@mpl.com.au", reply_to: "lab@envss.com.au", subject: "CoC", body_text: "hi", attachments: '[{"name":"a.pdf","bucket":"field-exports","path":"g/x/a.pdf"}]',
  content_hash: "h1", collection: '{"date":"2026-12-15"}', requested_by: "tech.one@envss.com.au", app_version: "48.27.0" }, o), k = Object.keys(r);
  return { sql: "insert into public.envss_coc_sends (" + k.join(",") + ") values (" + k.map((_, i) => "$" + (i + 1)).join(",") + ")", params: Object.values(r) }; };

await db.exec(setup); await db.exec(grant);
/* BEFORE the migration: a row exactly like Jerico's 14 Dec send (no Cc, sent) */
let q = ins({ id: "cs_f7833928-5fb4-4620-b51c-8c434bee857f", content_hash: "old" }); let x = await as("authenticated", STAFF, q.sql, q.params);
check("before: staff can queue a send with no Cc (v48.25 behaviour)", x.ok, x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set status='sent', sent_at=now(), gmail_message_id='m1' where id='cs_f7833928-5fb4-4620-b51c-8c434bee857f' returning status"); check("before: that row is marked sent by the worker", x.ok, x.err);
q = ins({ id: "cs_aaaaaaaa-2222-4333-8444-555555555555", content_hash: "old2", cc_addr: "lab@envss.com.au" }); x = await as("authenticated", STAFF, q.sql, q.params);
check("before: a Cc of lab@ is refused by the v48.25 rule", !x.ok && /cc_addr_check/.test(x.err), x.err);

await db.exec(mig); await db.exec(mig);
check("migration runs twice without error (idempotent)", true);
let r = await db.query("select cc_addr, status, podio_status from public.envss_coc_sends where id='cs_f7833928-5fb4-4620-b51c-8c434bee857f'");
check("existing row untouched by the migration (Cc still null, still sent, podio_status null)", r.rows.length === 1 && r.rows[0].cc_addr === null && r.rows[0].status === "sent" && r.rows[0].podio_status === null, JSON.stringify(r.rows));
r = await db.query("select count(*)::int n from public.envss_coc_sends"); check("migration did not add or remove rows", r.rows[0].n === 1);

/* Cc rule */
q = ins({ id: "cs_bbbbbbbb-2222-4333-8444-555555555555", content_hash: "n1", cc_addr: "lab@envss.com.au" }); x = await as("authenticated", STAFF, q.sql, q.params);
check("after: staff can queue a send with Cc lab@envss.com.au", x.ok, x.err);
q = ins({ id: "cs_cccccccc-2222-4333-8444-555555555555", content_hash: "n2" }); x = await as("authenticated", STAFF, q.sql, q.params);
r = await db.query("select cc_addr from public.envss_coc_sends where id='cs_cccccccc-2222-4333-8444-555555555555'");
check("after: a send queued with NO Cc (old phone / offline queue) gets lab@envss.com.au filled in by the table", x.ok && r.rows[0].cc_addr === "lab@envss.com.au", x.err || JSON.stringify(r.rows));
for (const [n, cc] of [["tech.one@envss.com.au", "tech.one@envss.com.au"], ["ohlwa@mpl.com.au", "ohlwa@mpl.com.au"], ["LAB@ENVSS.COM.AU (not exact)", "LAB@ENVSS.COM.AU"], ["lab@ plus another", "lab@envss.com.au,tech.one@envss.com.au"]]) {
  q = ins({ id: "cs_dddddddd-" + n.length.toString().padStart(4, "0") + "-4333-8444-555555555555", content_hash: "x" + n.length, cc_addr: cc }); x = await as("authenticated", STAFF, q.sql, q.params);
  check("after: a Cc of " + n + " is refused", !x.ok && /cc_ok/.test(x.err), x.err); }
q = ins({ id: "al_eeeeeeee-2222-4333-8444-555555555555", kind: "alert", to_addr: "john@envss.com.au", content_hash: null, tech_flag: '{"comment":"the volume for sample 3 is wrong here"}', cc_addr: "lab@envss.com.au" }); x = await as("authenticated", STAFF, q.sql, q.params);
check("after: an alert row with a Cc (even lab@) is refused", !x.ok && /cc_ok/.test(x.err), x.err);
q = ins({ id: "al_ffffffff-2222-4333-8444-555555555555", kind: "alert", to_addr: "john@envss.com.au", content_hash: null, tech_flag: '{"comment":"the volume for sample 3 is wrong here"}' }); x = await as("authenticated", STAFF, q.sql, q.params);
r = await db.query("select cc_addr from public.envss_coc_sends where id='al_ffffffff-2222-4333-8444-555555555555'");
check("after: an alert with no Cc stays without one", x.ok && r.rows[0].cc_addr === null, x.err);
x = await as("service_role", SVC, "insert into public.envss_coc_sends (id,kind,job_number,event_code,from_addr,to_addr,cc_addr,subject,body_text,requested_by) values ('ts_abcdefgh-1234','test','0000000','SETUP-TEST','fieldapp@envss.com.au','fieldapp@envss.com.au','lab@envss.com.au','t','b','w')");
check("after: a test row with a Cc is refused", !x.ok && /cc_ok/.test(x.err), x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set cc_addr='lab@envss.com.au' where id='cs_f7833928-5fb4-4620-b51c-8c434bee857f'");
check("after: the Cc of an already-queued row cannot be changed afterwards (not even by the worker)", !x.ok && /only status/.test(x.err), x.err);

/* Podio columns */
q = ins({ id: "cs_99999999-2222-4333-8444-555555555555", content_hash: "p1", podio_status: "cc_added" }); x = await as("authenticated", STAFF, q.sql, q.params);
check("staff cannot write podio_status (no grant)", !x.ok && /permission denied/.test(x.err), x.err);
x = await as("authenticated", STAFF, "select podio_status from public.envss_coc_sends"); check("staff cannot read the podio columns (no select grant, unchanged staff grants)", !x.ok && /permission denied/.test(x.err), x.err);
x = await as("authenticated", STAFF, "select ref, cc_addr, status from public.envss_coc_sends"); check("staff can still read the v48.25 columns including cc_addr", x.ok && x.rows.length >= 3, x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='failed', podio_item_id='3403697215' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'");
check("podio_status cannot be set on a row that is not sent yet", !x.ok && /only recorded on a sent row/.test(x.err), x.err);
await as("service_role", SVC, "update public.envss_coc_sends set status='sending', claimed_at=now(), tries=1 where id='cs_bbbbbbbb-2222-4333-8444-555555555555' and status='queued'");
x = await as("service_role", SVC, "update public.envss_coc_sends set status='sent', sent_at=now(), gmail_message_id='m2' where id='cs_bbbbbbbb-2222-4333-8444-555555555555' returning status");
check("the email's own sent update does not touch podio columns and works (deploy-order safe)", x.ok && x.rows[0].status === "sent", x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='failed', podio_item_id='3403697215', podio_message='Podio sign-in failed' where id='cs_bbbbbbbb-2222-4333-8444-555555555555' returning podio_status");
check("worker can record a failed Podio copy on a sent row", x.ok && x.rows[0].podio_status === "failed", x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_cc_addr='ev182-abc@host.podio.com' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'");
check("a Podio address can only be recorded together with cc_added", !x.ok && /podio_cc_ok/.test(x.err), x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='bogus' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("podio_status only takes cc_added / failed / skipped", !x.ok && /podio_status_ok/.test(x.err), x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='done' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("the old upload status 'done' is no longer accepted", !x.ok && /podio_status_ok/.test(x.err), x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_item_id='3403697215/../x' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("podio_item_id must be digits", !x.ok && /podio_item_ok/.test(x.err), x.err);
for (const bad of ["evil@example.com", "x1234@podio.com.evil.com", "a b@host.podio.com", "abc@podio.com"]) {
  x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='cc_added', podio_cc_addr=$1 where id='cs_bbbbbbbb-2222-4333-8444-555555555555'", [bad]);
  check("recorded Podio address must match the tight Podio pattern: " + JSON.stringify(bad), !x.ok && /podio_cc_ok/.test(x.err), x.err); }
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='cc_added', podio_cc_addr='ev182-abc123@some-weird-host.podio.com', podio_message='', podio_at=now() where id='cs_bbbbbbbb-2222-4333-8444-555555555555' returning podio_status, podio_cc_addr");
check("worker can record cc_added with the event item's Podio address", x.ok && x.rows[0].podio_status === "cc_added" && x.rows[0].podio_cc_addr === "ev182-abc123@some-weird-host.podio.com", x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set podio_status='failed' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("a recorded cc_added never goes back to failed", !x.ok && /stays recorded/.test(x.err), x.err);
x = await as("authenticated", STAFF, "select podio_cc_addr from public.envss_coc_sends"); check("staff cannot read podio_cc_addr (the item address stays off staff screens)", !x.ok && /permission denied/.test(x.err), x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set status='queued' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("a sent row still stays sent (v48.25 rule kept)", !x.ok && /stays sent/.test(x.err), x.err);
x = await as("service_role", SVC, "update public.envss_coc_sends set to_addr='x@example.com' where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("recipient still cannot change after queueing (v48.25 rule kept)", !x.ok, x.err);
x = await as("service_role", SVC, "delete from public.envss_coc_sends"); check("still no deletes for the worker key", !x.ok && /permission denied/.test(x.err), x.err);
x = await as("authenticated", STAFF, "update public.envss_coc_sends set status='cancelled'"); check("staff still cannot update", !x.ok && /permission denied/.test(x.err), x.err);
q = ins({ id: "cs_12121212-2222-4333-8444-555555555555", content_hash: "dupe-test" }); x = await as("authenticated", STAFF, q.sql, q.params);
q = ins({ id: "cs_34343434-2222-4333-8444-555555555555", content_hash: "dupe-test" }); x = await as("authenticated", STAFF, q.sql, q.params); check("duplicate-send index still refuses the same CoC twice", !x.ok && /one_live_send/.test(x.err), x.err);
r = await db.query("select grantee, privilege_type, count(*)::int n from information_schema.column_privileges where table_name='envss_coc_sends' and grantee='authenticated' group by 1,2 order by 2");
check("staff column grants unchanged: SELECT 36, INSERT 27", JSON.stringify(r.rows.map(x => [x.privilege_type, x.n])) === JSON.stringify([["INSERT", 27], ["SELECT", 36]]), JSON.stringify(r.rows));

/* rollback */
r = await db.query("select count(*)::int n from public.envss_coc_sends"); const nBefore = r.rows[0].n;
await db.exec(rb); await db.exec(rb);
r = await db.query("select count(*)::int n from public.envss_coc_sends"); check("rollback keeps every row (and runs twice)", r.rows[0].n === nBefore);
r = await db.query("select podio_status, podio_cc_addr from public.envss_coc_sends where id='cs_bbbbbbbb-2222-4333-8444-555555555555'"); check("rollback keeps the podio columns and values", r.rows[0].podio_status === "cc_added" && r.rows[0].podio_cc_addr === "ev182-abc123@some-weird-host.podio.com", JSON.stringify(r.rows));
q = ins({ id: "cs_56565656-2222-4333-8444-555555555555", content_hash: "rb1", cc_addr: "lab@envss.com.au" }); x = await as("authenticated", STAFF, q.sql, q.params); check("after rollback: Cc refused again for new rows", !x.ok && /cc_addr_check/.test(x.err), x.err);
q = ins({ id: "cs_78787878-2222-4333-8444-555555555555", content_hash: "rb2" }); x = await as("authenticated", STAFF, q.sql, q.params);
r = await db.query("select cc_addr from public.envss_coc_sends where id='cs_78787878-2222-4333-8444-555555555555'"); check("after rollback: a send with no Cc stays without one (no auto fill)", x.ok && r.rows[0].cc_addr === null, x.err);
const f = results.filter(v => !v).length; console.log("\n" + (results.length - f) + " passed, " + f + " failed"); process.exit(f ? 1 : 0);
