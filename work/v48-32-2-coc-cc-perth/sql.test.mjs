/* Local Postgres (PGlite, in memory) test of the v48.32.2 SQL (Cc lab@ + perth@envirolab.com.au) on top of v48.25 + v48.28. Never touches Supabase.
   Usage: node work/v48-32-2-coc-cc-perth/sql.test.mjs */
const { PGlite } = await import(process.env.PGLITE || "/workspace/pgtest-local/node_modules/@electric-sql/pglite/dist/index.js");
import fs from "fs";
const W25 = new URL("../v48-25-0/", import.meta.url).pathname, W28 = new URL("../v48-28-0-coc-cc-podio/", import.meta.url).pathname, W = new URL(".", import.meta.url).pathname + "/";
const rd = p => fs.readFileSync(p, "utf8");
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
const STAFF = JSON.stringify({ role: "authenticated", email: "tech.one@envss.com.au" });
async function as(role, claims, sql, params) {
  await db.exec("reset role; select set_config('request.jwt.claims', '" + (claims || "").replace(/'/g, "''") + "', false); set role " + role + ";");
  try { const r = await db.query(sql, params || []); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, err: String(e.message || e) }; } finally { await db.exec("reset role;"); }
}
let seq = 0;
const ins = (o = {}) => { seq++; const r = Object.assign({ id: "cs_" + String(10000000 + seq) + "-2222-4333-8444-555555555555", kind: "send", status: "queued", job_number: "0019158", event_code: "0019158-DMIRS-SRS-001", project_id: "podio-3403696490",
  from_addr: "fieldapp@envss.com.au", to_addr: "ohlwa@mpl.com.au", reply_to: "lab@envss.com.au", subject: "CoC", body_text: "hi", attachments: '[{"name":"a.pdf","bucket":"field-exports","path":"g/x/a.pdf"}]',
  content_hash: "h" + seq, collection: '{"date":"2026-12-15"}', requested_by: "tech.one@envss.com.au", app_version: "48.32.2" }, o), k = Object.keys(r);
  return { sql: "insert into public.envss_coc_sends (" + k.join(",") + ") values (" + k.map((_, i) => "$" + (i + 1)).join(",") + ")", params: Object.values(r), hash: r.content_hash }; };
const PAIR = "lab@envss.com.au,perth@envirolab.com.au";
const cdef = async () => (await db.query("select pg_get_constraintdef(oid) d from pg_constraint where conname='envss_coc_sends_cc_ok'")).rows[0].d;

await db.exec(rd(W25 + "coc_v48_25_01_envss_coc_sends_setup.sql")); await db.exec(rd(W25 + "coc_v48_25_02_envss_coc_sends_staff_grant.sql")); await db.exec(rd(W28 + "coc_v48_28_01_cc_lab_podio_copy.sql"));
check("before: v48.28 rule (lab@ only)", /cc_addr = 'lab@envss.com.au'/.test(await cdef()), await cdef());
let q = ins({ cc_addr: "lab@envss.com.au" }); let x = await as("authenticated", STAFF, q.sql, q.params);
check("before: staff can queue a send with Cc lab@", x.ok, x.err);
q = ins({ cc_addr: PAIR }); x = await as("authenticated", STAFF, q.sql, q.params);
check("before: the new pair is refused by the v48.28 rule", !x.ok && /cc_ok/.test(x.err), x.err);

await db.exec(rd(W + "coc_v48_32_02_cc_perth.sql"));
check("after: constraint allows lab@ alone or the pair on send rows", /perth@envirolab.com.au/.test(await cdef()), await cdef());
q = ins({ cc_addr: PAIR }); x = await as("authenticated", STAFF, q.sql, q.params);
check("after: staff can queue a send with Cc lab@,perth@envirolab.com.au", x.ok, x.err);
q = ins({ cc_addr: "lab@envss.com.au" }); x = await as("authenticated", STAFF, q.sql, q.params);
check("after: staff on v48.32.1 can still queue a send with Cc lab@ alone", x.ok, x.err);
q = ins({}); x = await as("authenticated", STAFF, q.sql, q.params);
let r = await db.query("select cc_addr from public.envss_coc_sends where content_hash=$1", [q.hash]);
check("after: a send with no Cc still gets lab@ filled in by the guard", x.ok && r.rows[0] && r.rows[0].cc_addr === "lab@envss.com.au", x.err || JSON.stringify(r.rows));
for (const bad of ["perth@envirolab.com.au", "perth@envirolab.com.au,lab@envss.com.au", "lab@envss.com.au, perth@envirolab.com.au", PAIR + ",tech@envss.com.au", "lab@envss.com.au,tech@envss.com.au", "LAB@envss.com.au,PERTH@ENVIROLAB.COM.AU"]) {
  q = ins({ cc_addr: bad }); x = await as("authenticated", STAFF, q.sql, q.params);
  check("after: send Cc " + JSON.stringify(bad) + " is refused", !x.ok && /cc_ok/.test(x.err), x.err);
}
q = ins({ id: "al_11111111-2222-4333-8444-555555555555", kind: "alert", to_addr: "john@envss.com.au", cc_addr: PAIR, tech_flag: '{"comment":"Something looks wrong on this CoC please check"}', content_hash: null, collection: null });
x = await as("authenticated", STAFF, q.sql, q.params);
check("after: an alert row carrying the pair is refused", !x.ok && /cc_ok/.test(x.err), x.err);

let rbErr = ""; try { await db.exec(rd(W + "coc_v48_32_02_cc_perth_ROLLBACK.sql")); } catch (e) { rbErr = String(e.message || e); try { await db.exec("rollback"); } catch (_) {} }
check("rollback refuses while a row still stores the pair (documented in the rollback file), rule unchanged", /violated by some row/.test(rbErr) && /perth/.test(await cdef()), rbErr);
await db.exec("delete from public.envss_coc_sends where cc_addr = '" + PAIR + "'");   /* local test database only */
await db.exec(rd(W + "coc_v48_32_02_cc_perth_ROLLBACK.sql"));
check("rollback: constraint back to lab@ only", /cc_addr = 'lab@envss.com.au'/.test(await cdef()) && !/perth/.test(await cdef()), await cdef());
q = ins({ cc_addr: "lab@envss.com.au" }); x = await as("authenticated", STAFF, q.sql, q.params);
check("rollback: Cc lab@ still accepted", x.ok, x.err);
const f = results.filter(v => !v).length;
console.log("\n" + (results.length - f) + " passed, " + f + " failed");
process.exit(f ? 1 : 0);
