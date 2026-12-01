/* v48.23.2 (1 Dec 2026 AWST): server change stamp (server_updated_at) on top of the v48.23.1 sync load fix. Usage: ROOT=<repo> OUT=<dir> node work/v48-23-2/server-stamp.test.mjs
   Made-up data only. Pixel 7 (Android) + Chromebook viewports; Supabase mocked in memory with column selection, id=in.(...),
   slow / hanging replies and 503s, so the load and the "never lose a save" paths can be checked. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, sleep, SESSION, root } from "../v48-19c/harness.mjs";

const OUT = process.env.OUT || "/tmp/v48232-shots"; fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok, name }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 600) : "")); }

const html = fs.readFileSync(path.join(root, "field.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8");
check("APP_VERSION / title / header are 48.23.2", /const APP_VERSION = "48\.23\.2";/.test(html) && /<title>ENVSS Field v48\.23\.2<\/title>/.test(html) && /id="appVersion">v48\.23\.2</.test(html));
check("sync-load.js is loaded last (after coc-send.js)", html.lastIndexOf('sync-load.js?v=48.23.2') > html.lastIndexOf('coc-send.js?v=48.23.2'));
check("sw-field.js v48.23.2, new cache, sync-load.js precached", /const VERSION = "48\.23\.2";/.test(sw) && /const CACHE = "envss-field-v48-23-2";/.test(sw) && /"sync-load\.js\?v=" \+ VERSION/.test(sw));

const iso = m => new Date(Date.now() - m * 60000).toISOString();
const AUD = n => Array.from({ length: n }, (_, i) => ({ at: iso(600 - i), who: "Made Up · Android", action: "Changed location", field: "location", from: "a", to: "b", detail: "x".repeat(60) }));
function seed() {
  const s = { envss_projects: new Map(), envss_events: new Map(), envss_trains: new Map(), envss_deletions: new Map(), envss_fit_reports: new Map(), envss_hires: new Map() };
  s.envss_projects.set("p1", { id: "p1", payload: { id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine", status: "Active" }, updated_at: iso(900) });
  s.envss_events.set("e1", { id: "e1", project_id: "p1", payload: { id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: "2026-12-01", stage: "planned", audit: AUD(300) }, updated_at: iso(800) });
  for (let n = 1; n <= 30; n++) {
    const id = "t" + n;
    s.envss_trains.set(id, { id, event_id: "e1", payload: { id, eventId: "e1", trainKind: "airborne_static", mode: "static", sampleNo: n, pouch: String(n), status: "prepped", location: "Bay " + n, audit: AUD(40) }, updated_at: iso(700 - n) });
  }
  return s;
}
function mock(page, store, st) {
  st.reqs = []; st.open = 0; st.maxOpen = 0;
  page.on("request", req => {
    const u = req.url();
    if (!u.includes(".supabase.co/")) { req.continue(); return; }
    const url = new URL(u); const m = req.method();
    const hdr = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*", "Content-Type": "application/json" };
    if (m === "OPTIONS") return req.respond({ status: 200, headers: hdr, body: "" });
    const mt = url.pathname.match(/\/rest\/v1\/([a-z_]+)/);
    if (!mt) return req.respond({ status: 200, headers: hdr, body: url.pathname.includes("/rest/") ? "[]" : "{}" });
    const t = mt[1]; store[t] = store[t] || new Map();
    const wantsStamp = /server_updated_at/.test(url.search);
    if (wantsStamp && !st.stamp) return req.respond({ status: 400, headers: hdr, body: JSON.stringify({ code: "42703", message: "column server_updated_at does not exist" }) });
    const sel = url.searchParams.get("select") || "*";
    st.reqs.push({ at: Date.now(), m, t, sel, q: url.search });
    if (st.hang && (m === "GET" || st.hangWrites)) { st.open++; st.maxOpen = Math.max(st.maxOpen, st.open); req.__hung = true; return; }   /* never answers, like the outage */
    if (st.down) return req.respond({ status: 503, headers: hdr, body: "{}" });
    if (m === "GET") {
      let rows = [...store[t].values()];
      const id = url.searchParams.get("id");
      if (id && id.startsWith("eq.")) rows = rows.filter(r => r.id === id.slice(3));
      const sg = url.searchParams.get("server_updated_at"); if (sg && sg.startsWith("gt.")) { const x = Date.parse(sg.slice(3)); rows = rows.filter(r => Date.parse(r.server_updated_at || 0) > x); }
      if (id && id.startsWith("in.(")) { const want = new Set(id.slice(4, -1).split(",").map(x => x.replace(/^"|"$/g, ""))); rows = rows.filter(r => want.has(String(r.id))); }
      const cols = sel === "*" ? null : sel.split(",");
      if (cols) rows = rows.map(r => Object.fromEntries(cols.filter(c => c in r).map(c => [c, r[c]])));
      const off = +(url.searchParams.get("offset") || 0), lim = +(url.searchParams.get("limit") || 100000);
      const body = JSON.stringify(rows.slice(off, off + lim)); st.bytes = (st.bytes || 0) + body.length;
      return req.respond({ status: 200, headers: hdr, body });
    }
    let body = []; try { body = JSON.parse(req.postData() || "[]"); } catch (e) {}
    (Array.isArray(body) ? body : [body]).forEach(r => { if (r && r.id) store[t].set(r.id, Object.assign(store[t].get(r.id) || {}, r, { server_updated_at: new Date().toISOString() })); });
    return req.respond({ status: 201, headers: hdr, body: "" });
  });
  page.on("requestfailed", req => { if (req.__hung) st.open--; });
}
const fullGets = (st, t, since = 0) => st.reqs.filter(r => r.m === "GET" && r.t === t && r.at >= since && /payload/.test(r.sel) && !/id=in\./.test(r.q) && !/id=eq\./.test(r.q) && !/server_updated_at=gt/.test(r.q)).length;
const deltaGets = (st, t, since = 0) => st.reqs.filter(r => r.m === "GET" && r.t === t && r.at >= since && /server_updated_at=gt/.test(r.q)).length;
const stampNow = (store, old) => { for (const m of Object.values(store)) if (m instanceof Map) for (const r of m.values()) r.server_updated_at = r.server_updated_at || (old ? "2000-01-01T00:00:00+00:00" : "2000-01-01T00:00:00+00:00"); };
const lightGets = (st, t, since = 0) => st.reqs.filter(r => r.m === "GET" && r.t === t && r.at >= since && r.sel === "id,updated_at").length;

const { server, base: url } = await serve();
const browser = await launch();
for (const vp of (process.env.VPS || "pixel7,chromebook").split(",")) {
  const L = s => vp + ": " + s;
  const store = seed(), st = { stamp: vp === "pixel7" };
  if (st.stamp) stampNow(store, true);
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", d => d.accept());
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
  await page.evaluateOnNewDocument(() => { window.__envssSyncTuning = { readMs: 6000, writeMs: 6000, backoff: [4, 8, 16], fullEvery: 30e3 }; });
  await page.setRequestInterception(true); mock(page, store, st);
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);

  const v = await page.evaluate(() => ({ app: APP_VERSION, sl: window.__envssSyncLoad, trains: (db.trains || []).length, ev: (db.events || []).length }));
  check(L("running v48.23.2 with sync-load.js"), v.app === "48.23.2" && v.sl === "48.23.2", JSON.stringify(v));
  check(L("first pull is a full download: all 30 samples and the event arrive"), v.trains === 30 && v.ev >= 1, JSON.stringify(v));

  /* steady state: 25 s of polling, nothing changed on the server */
  const t0 = Date.now(); st.bytes = 0;
  await sleep(25000);
  const fT = fullGets(st, "envss_trains", t0), lT = lightGets(st, "envss_trains", t0), dT = deltaGets(st, "envss_trains", t0);
  if (st.stamp) check(L("column present: idle polls are 'changed since' requests only"), fT === 0 && dT >= 2 && lT <= 1, JSON.stringify({ fT, lT, dT }));
  else check(L("column missing (SQL not run): falls back to v48.23.1 light polls, no errors"), lT >= 2 && dT === 0, JSON.stringify({ fT, lT, dT, s: await page.evaluate(() => window.__envssSyncStats) }));
  const fullBytes = JSON.stringify([...store.envss_trains.values()]).length + JSON.stringify([...store.envss_events.values()]).length;
  check(L("idle polling moves far less data than one old-style poll per 8 s"), st.bytes < fullBytes * 0.3, JSON.stringify({ polled: st.bytes, oneOldPoll: fullBytes }));
  if (!st.stamp) {   /* night SQL runs while the app is open */
    st.stamp = true; stampNow(store);
    await sleep(45000);
    const sm = await page.evaluate(() => window.__envssSyncStats.stampMode);
    const tz = Date.now(); await sleep(12000);
    check(L("SQL run mid-session: app switches to 'changed since' polls within 10 min (30 s in test) without a reload"), sm.envss_trains === true && deltaGets(st, "envss_trains", tz) >= 1, JSON.stringify({ sm, d: deltaGets(st, "envss_trains", tz) }));
  }
  /* another device changes one sample */
  const t1 = Date.now();
  const r7 = store.envss_trains.get("t7"); r7.payload = Object.assign({}, r7.payload, { location: "Moved by other device" }); r7.updated_at = new Date().toISOString(); if (st.stamp) r7.server_updated_at = new Date().toISOString();
  /* a phone that was offline uploads a new sample with an OLD edit time (updated_at 3 h ago) */
  store.envss_trains.set("t99", { id: "t99", event_id: "e1", payload: { id: "t99", eventId: "e1", trainKind: "airborne_static", mode: "static", sampleNo: 99, pouch: "99", status: "prepped", location: "Offline phone", audit: [] }, updated_at: iso(180), server_updated_at: st.stamp ? new Date().toISOString() : undefined });
  await sleep(11000);
  if (process.env.DEBUG) console.log(JSON.stringify(st.reqs.filter(r => r.at >= t1 - 3000).map(r => [r.at - t1, r.m, r.t, r.sel, decodeURIComponent(r.q).slice(0, 90)])), JSON.stringify(await page.evaluate(() => ({ s: window.__envssSyncStats, last: syncState.lastPullAt, err: syncState.lastError, hidden: document.hidden }))));
  const got = await page.evaluate(() => ({ t7: (db.trains.find(t => t.id === "t7") || {}).location, t99: !!db.trains.find(t => t.id === "t99") }));
  const inReq = st.reqs.filter(r => r.at >= t1 && r.t === "envss_trains" && /id=in\./.test(r.q));
  check(L("a sample changed on another device arrives on the next poll"), got.t7 === "Moved by other device", JSON.stringify(got));
  check(L("a sample uploaded late with an old updated_at still arrives"), got.t99 === true, JSON.stringify(got));
  check(L("no full download needed to get the changes"), fullGets(st, "envss_trains", t1) === 0, JSON.stringify({ full: fullGets(st, "envss_trains", t1) }));

  /* outage: every GET hangs */
  st.hang = true; st.open = 0; st.maxOpen = 0;
  const t2 = Date.now();
  await sleep(40000);
  const hungTrains = st.reqs.filter(r => r.at >= t2 && r.t === "envss_trains" && r.m === "GET").length;
  check(L("outage: no stacking (old code: about 5 trains downloads in 40 s, each hanging)"), hungTrains <= 3, JSON.stringify({ hungTrains, maxOpen: st.maxOpen }));
  check(L("outage: hung requests are cut at the time limit (open requests stay at one pull\u2019s worth, not growing)"), st.maxOpen <= 6, JSON.stringify({ maxOpen: st.maxOpen, stats: await page.evaluate(() => window.__envssSyncStats) }));

  /* a save made during the outage is kept on the device, survives a reload and uploads when Supabase is back */
  st.hangWrites = true;
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "t3"); t.location = "Saved during outage"; touch(t); save(); });
  await sleep(9000);
  const pend = await page.evaluate(() => ({ n: pendingCount(), keys: Object.keys(syncState.pending) }));
  check(L("outage: the save is queued on the device"), pend.keys.includes("trains:t3"), JSON.stringify(pend));
  check(L("outage: nothing reached the server yet"), (store.envss_trains.get("t3").payload.location || "") === "Bay 3");
  st.hang = false; st.hangWrites = false; st.down = true;
  await page.reload({ waitUntil: "domcontentloaded" }); await sleep(4000);
  const pend2 = await page.evaluate(() => ({ keys: Object.keys(syncState.pending), loc: (db.trains.find(x => x.id === "t3") || {}).location }));
  check(L("reload while Supabase is still down: save still queued and still on screen data"), pend2.keys.includes("trains:t3") && pend2.loc === "Saved during outage", JSON.stringify(pend2));
  await page.screenshot({ path: path.join(OUT, vp + "-outage.png") });
  st.down = false;
  await sleep(20000);
  const srv = store.envss_trains.get("t3").payload.location;
  const pend3 = await page.evaluate(() => Object.keys(syncState.pending).length);
  check(L("Supabase back: the queued save uploads and the queue empties"), srv === "Saved during outage" && pend3 === 0, JSON.stringify({ srv, pend3 }));

  /* back-off is skipped by Sync now */
  st.down = true; await sleep(9000); st.down = false;
  const t3 = Date.now();
  await page.evaluate(() => { const b = document.getElementById("btnSyncNow"); if (b) b.click(); });
  await sleep(1500);
  const afterBtn = st.reqs.filter(r => r.at >= t3 && r.m === "GET" && r.t === "envss_trains").length;
  check(L("Sync now pulls straight away even during back-off"), afterBtn >= 1 || !(await page.evaluate(() => !!document.getElementById("btnSyncNow"))), JSON.stringify({ afterBtn }));
  await page.screenshot({ path: path.join(OUT, vp + "-after.png") });
  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const fails = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - fails) + " / " + results.length + " passed");
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "test-results.json"), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
process.exit(fails ? 1 : 0);
