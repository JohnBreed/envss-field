/* v48.26 IndexedDB-first device store tests (John 13 Dec 2026 AWST: "Quick device storage is full" on v48.25.0).
   Usage: ROOT=<worktree> BASE_ROOT=<origin/main worktree> node work/v48-26-storage/storage-idb.test.mjs
   Chromebook Chrome (headless google-chrome, Chromebook viewport + UA). Supabase mocked in memory, team-sized like 13 Dec 2026:
   74 events, 876 samples, 41 fit reports (~15 M characters). Made-up names only. */
import fs from "fs"; import path from "path"; import http from "http";
import { launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const ROOT = process.env.ROOT, BASE_ROOT = process.env.BASE_ROOT;
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null ? " — " + String(detail).slice(0, 400) : "")); }
let serveRoot = ROOT;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://127.0.0.1"); let p = path.join(serveRoot, decodeURIComponent(u.pathname)); if (u.pathname === "/") p = path.join(serveRoot, "field.html");
  fs.readFile(p, (err, buf) => { if (err) { res.writeHead(404); res.end("missing"); return; } const ext = path.extname(p);
    res.writeHead(200, { "Content-Type": ext === ".html" ? "text/html" : ext === ".js" ? "text/javascript" : ext === ".css" ? "text/css" : ext === ".svg" ? "image/svg+xml" : "application/octet-stream", "Cache-Control": "no-store" }); res.end(buf); });
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port;
const iso = h => new Date(Date.now() - h * 3600e3).toISOString();
function audit(n, tag) { const a = []; for (let i = 0; i < n; i++) a.push({ at: iso(300 - i * 0.05), who: "Field Tester <field.test@envss.com.au> · Chromebook", action: "Changed Status", field: "status", from: "running", to: "ended", detail: tag + " line " + i + " " + "x".repeat(150) }); return a; }
function teamStore(nTrains) {
  const ev = new Map(), tr = new Map(), fit = new Map();
  for (let e = 0; e < 74; e++) { const id = "ev" + e;
    ev.set(id, { id, project_id: "p" + e, updated_at: iso(200 - e), updated_by: "x", payload: { id, projectId: "p" + e, code: "00190" + String(e).padStart(2, "0") + "-001", type: "hygiene", date: "2026-12-0" + (e % 9 + 1), stage: "planned", audit: audit(e < 3 ? 1500 : 80, id) } }); }
  for (let t = 0; t < nTrains; t++) { const id = "tr" + t, eventId = "ev" + (t % 74);
    tr.set(id, { id, event_id: eventId, updated_at: iso(150 - t * 0.1), updated_by: "x", payload: { id, eventId, trainKind: "airborne_personal", mode: "personal", sampleNo: t, contaminantId: "INH", status: "ended", startAt: iso(30), endAt: iso(20), comments: "", person: { first: "Test" + t, last: "Person", occupation: "Fitter" }, notes: "n".repeat(1500), audit: audit(36, id) } }); }
  for (let f = 0; f < 41; f++) { const id = "fit" + f; fit.set(id, { id, updated_at: iso(100 - f), updated_by: "x", payload: { id, person: { first: "Fit" + f }, sigClient: "data:image/png;base64," + "A".repeat(21000), exercises: [] } }); }
  return { envss_events: ev, envss_trains: tr, envss_deletions: new Map(), envss_fit_reports: fit, envss_hires: new Map(), envss_projects: new Map() };
}
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
async function newPage(ctx, store, opts = {}) {
  const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS.chromebook.viewport); await page.setUserAgent(VIEWPORTS.chromebook.ua);
  if (opts.blockIdb) await page.evaluateOnNewDocument(() => { const o = indexedDB.open.bind(indexedDB); indexedDB.open = function (n, v) { if (n === "envss-field-v46") throw new Error("IndexedDB blocked for test"); return o(n, v); }; });
  await page.setRequestInterception(true); page.mlog = mockSupabase(page, store, {}); page.on("dialog", d => d.accept());
  return page;
}
const state = page => page.evaluate(() => ({ warn: (document.getElementById("storageWarning") || {}).textContent || "", early: (document.getElementById("storageEarly") || {}).textContent || "",
  key: (localStorage.getItem("envss-field-next-v32") || "").length, sync: (localStorage.getItem("envss-field-next-v32-sync") || "").length,
  tr: db.trains.length, ev: db.events.length, fit: (db.fitReports || []).length, pending: Object.keys(syncState.pending).sort(), quick: window._envssQuick && Object.assign({}, window._envssQuick),
  idb: window._envssIdbVerified === true, hydrated: !!window._envssHydrated }));
const idbState = page => page.evaluate(() => new Promise(res => { const q = indexedDB.open("envss-field-v46", 1); q.onsuccess = () => { const g = q.result.transaction("kv", "readonly").objectStore("kv").get("state"); g.onsuccess = () => { const b = g.result; res(b ? { tr: b.db.trains.length, fit: (b.db.fitReports || []).length, savedAt: b.savedAt, pend: Object.keys(b.sync.pending || {}).sort() } : null); }; }; q.onerror = () => res(null); }));
const writes = page => page.mlog.filter(l => /^(POST|PATCH) \/rest\/v1\/envss_(events|trains|fit_reports)/.test(l));
function editTrain(page, id, text) { return page.evaluate((id, text) => { const t = db.trains.find(x => x.id === id); t.comments = text; t.audit.push({ at: new Date().toISOString(), who: "Field Tester", action: "Changed Comments", field: "comments", from: "", to: text, detail: "" }); touch(t); save(); return true; }, id, text); }

/* ---------- 1. > 5 MB dataset on the fixed build ---------- */
{
  const store = teamStore(876);
  const total = ["envss_events", "envss_trains", "envss_fit_reports"].reduce((n, t) => n + [...store[t].values()].reduce((m, r) => m + JSON.stringify(r.payload).length, 0), 0);
  check("1 fixture is team-sized like 13 Dec (874+ samples, > 5 M characters)", total > 1.2e7, total);
  const ctx = await browser.createBrowserContext(); const page = await newPage(ctx, store);
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(4000);
  const s = await state(page);
  check("1 no red 'storage is full' banner after the full team pull", !s.warn, s.warn);
  check("1 no amber early warning either", !s.early, s.early);
  check("1 IndexedDB copy verified and quick copy is partial (bounded)", s.idb && s.quick.mode === "partial" && s.quick.omitted > 0, JSON.stringify(s.quick));
  check("1 quick copy stays at its ~2.5 M character budget (half the 5 M quota)", s.key + s.sync <= 2.6e6, s.key + s.sync);
  check("1 all 876 samples, 74 events, 41 fit reports in memory", s.tr === 876 && s.ev === 74 && s.fit === 41, s.tr + "/" + s.ev + "/" + s.fit);
  check("1 nothing queued to re-send", s.pending.length === 0, s.pending.join(","));
  const ib = await idbState(page);
  check("1 IndexedDB holds the full copy (876 samples, 41 fit reports)", ib && ib.tr === 876 && ib.fit === 41, JSON.stringify(ib));
  page.mlog.length = 0;
  await page.reload({ waitUntil: "networkidle0" }); await sleep(3000);
  const s2 = await state(page);
  check("1 online reload: all 876 samples back, nothing re-sent, no banner", s2.tr === 876 && s2.fit === 41 && writes(page).length === 0 && s2.pending.length === 0 && !s2.warn, JSON.stringify({ tr: s2.tr, fit: s2.fit, w: writes(page), warn: s2.warn }));
  const omittedId = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("envss-field-next-v32")); return (d._omitted.trains || [])[0]; });
  check("1 an older synced sample is left out of the quick copy (listed in _omitted)", !!omittedId, omittedId);
  store.offline = true;
  await page.reload({ waitUntil: "domcontentloaded" }); await sleep(3000);
  const s3 = await state(page);
  check("1 OFFLINE reload: all 876 samples come back from IndexedDB, no banner", s3.tr === 876 && s3.fit === 41 && !s3.warn, JSON.stringify({ tr: s3.tr, fit: s3.fit, warn: s3.warn }));
  await editTrain(page, omittedId, "edited offline on an omitted sample");
  await editTrain(page, "tr875", "edited offline newest");
  await sleep(800);
  const qc = await page.evaluate(id => { const d = JSON.parse(localStorage.getItem("envss-field-next-v32")); const t = d.trains.find(x => x.id === id); return { inQuick: !!t, c: t && t.comments, om: (d._omitted.trains || []).includes(id), pend: Object.keys(JSON.parse(localStorage.getItem("envss-field-next-v32-sync")).pending) }; }, omittedId);
  check("1 unsynced edit of an omitted sample is written in full to the quick copy (never left out)", qc.inQuick && !qc.om && /omitted/.test(qc.c) && qc.pend.includes("trains:" + omittedId), JSON.stringify(qc));
  await page.reload({ waitUntil: "domcontentloaded" }); await sleep(3000);
  const s4 = await state(page);
  const c4 = await page.evaluate(id => (db.trains.find(t => t.id === id) || {}).comments, omittedId);
  check("1 OFFLINE reload after edits: both edits kept, still queued, 876 samples", s4.tr === 876 && c4 === "edited offline on an omitted sample" && s4.pending.includes("trains:" + omittedId) && s4.pending.includes("trains:tr875"), JSON.stringify({ tr: s4.tr, c4, p: s4.pending }));
  store.offline = false;
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); scheduleFlush(10); }); await sleep(5000);
  const srv = store.envss_trains.get(omittedId).payload, srv2 = store.envss_trains.get("tr875").payload;
  check("1 reconnect: Supabase has both edits with the full audit trail (36 + 1)", srv.comments === "edited offline on an omitted sample" && srv.audit.length === 37 && srv2.comments === "edited offline newest" && srv2.audit.length === 37, srv.audit.length + " / " + srv2.audit.length);
  const s5 = await state(page);
  check("1 reconnect: queue empty, no banner", s5.pending.length === 0 && !s5.warn, JSON.stringify(s5.pending) + s5.warn);
  /* second tab (read-only) sees the full set */
  const p2 = await newPage(ctx, store); await p2.goto(url + "/field.html", { waitUntil: "networkidle0" }); await sleep(3000);
  const t2 = await p2.evaluate(() => ({ ro: !!window.envssReadOnly, tr: db.trains.length }));
  await p2.evaluate(() => { try { commit(); } catch (e) {} }); await sleep(1500);
  const t3 = await p2.evaluate(() => db.trains.length);
  check("1 second (read-only) tab shows all 876 samples, also after its revert-to-device-copy", t2.ro && t2.tr === 876 && t3 === 876, JSON.stringify(t2) + " after " + t3);
  check("1 no page errors", page.errs.length === 0 && p2.errs.length === 0, page.errs.concat(p2.errs).join(" | "));
  await ctx.close();
}

/* ---------- 2. migration of an existing v48.25.0 device (origin/main code) with unsynced edits ---------- */
for (const variant of ["fits", "full"]) {
  const store = teamStore(variant === "fits" ? 300 : 876);
  serveRoot = BASE_ROOT;
  const ctx = await browser.createBrowserContext(); const page = await newPage(ctx, store);
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(4000);
  const o1 = await state(page);
  if (variant === "full") check("2[" + variant + "] root cause reproduced on v48.25.0: red 'Quick device storage is full' banner", /storage is full/i.test(o1.warn), o1.warn + " key " + o1.key);
  else check("2[" + variant + "] v48.25.0 device set up (quick copy fits, no banner)", !o1.warn && o1.tr === 300, o1.warn + " " + o1.tr);
  store.offline = true;
  await editTrain(page, "tr3", "old build edit A"); await editTrain(page, "tr150", "old build edit B");
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "tr7"); db.trains.push(Object.assign(JSON.parse(JSON.stringify(t)), { id: "trNEW1", sampleNo: 9999, comments: "created offline on old build", audit: [] })); save(); });
  await sleep(1500);
  const o2 = await state(page);
  const before = await page.evaluate(() => JSON.stringify(["tr3", "tr150", "trNEW1"].map(id => { const t = db.trains.find(x => x.id === id); return { id, c: t.comments, a: t.audit.length }; })));
  if (variant === "fits") { /* worst case for migration: the IndexedDB copy is missing, the unsynced edits exist only in localStorage */
    await page.evaluate(() => new Promise(r => { const q = indexedDB.deleteDatabase("envss-field-v46"); q.onsuccess = q.onerror = q.onblocked = () => r(); })); }
  serveRoot = ROOT;   /* upgrade */
  await page.reload({ waitUntil: "domcontentloaded" }); await sleep(3500);
  const n1 = await state(page);
  const after = await page.evaluate(() => JSON.stringify(["tr3", "tr150", "trNEW1"].map(id => { const t = db.trains.find(x => x.id === id) || {}; return { id, c: t.comments, a: (t.audit || []).length }; })));
  check("2[" + variant + "] upgrade, OFFLINE reload: all 3 unsynced edits identical after migration", after === before, after);
  check("2[" + variant + "] upgrade: the same changes are still queued", JSON.stringify(n1.pending) === JSON.stringify(o2.pending) && n1.pending.length === 3, n1.pending.join(","));
  check("2[" + variant + "] upgrade: every sample still on the device, no red banner", n1.tr === (variant === "fits" ? 301 : 877) && !n1.warn, n1.tr + " " + n1.warn);
  const ib = await idbState(page);
  check("2[" + variant + "] IndexedDB now holds the full copy incl. the queued changes", ib && ib.tr === n1.tr && ["trains:tr3", "trains:tr150", "trains:trNEW1"].every(k => ib.pend.includes(k)), JSON.stringify(ib));
  if (variant === "fits") { /* team grows past the quota: quick copy shrinks only after the IndexedDB commit was verified */
    const big = teamStore(876); big.envss_trains.forEach((v, k) => { if (!store.envss_trains.has(k)) store.envss_trains.set(k, v); });
  }
  store.offline = false;
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); scheduleFlush(10); pullActivity(); }); await sleep(6000);
  const n2 = await state(page);
  const sv = ["tr3", "tr150", "trNEW1"].map(id => (store.envss_trains.get(id) || {}).payload || {});
  check("2[" + variant + "] reconnect: Supabase has all 3 changes", sv[0].comments === "old build edit A" && sv[1].comments === "old build edit B" && sv[2].comments === "created offline on old build", sv.map(x => x.comments).join(" | "));
  check("2[" + variant + "] after sync: 877 samples, queue empty, quick copy bounded, no banner", n2.tr === 877 && n2.pending.length === 0 && n2.key + n2.sync <= 2.6e6 && n2.idb && !n2.warn, JSON.stringify({ tr: n2.tr, p: n2.pending, q: n2.key + n2.sync, mode: n2.quick.mode, warn: n2.warn }));
  check("2[" + variant + "] no page errors after upgrade", page.errs.filter(e => !/IndexedDB blocked/.test(e)).length === 0, page.errs.join(" | "));
  await ctx.close();
}

/* ---------- 3. a real IndexedDB failure still shows the red warning ---------- */
{
  const store = teamStore(876);
  const ctx = await browser.createBrowserContext(); const page = await newPage(ctx, store, { blockIdb: true });
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(4000);
  const s = await state(page);
  check("3 IndexedDB broken + data over the quota: red 'Device storage is full' warning shows", /Device storage is full/.test(s.warn) && /lost if this page is closed offline/.test(s.warn), s.warn);
  check("3 IndexedDB broken: quick copy is never partial (nothing left out without a verified IndexedDB copy)", !s.idb && s.quick.mode !== "partial", JSON.stringify(s.quick));
  await ctx.close();
  const store2 = teamStore(40); store2.envss_fit_reports = new Map();
  const ctx2 = await browser.createBrowserContext(); const p2 = await newPage(ctx2, store2, { blockIdb: true });
  await p2.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await p2.evaluate(SESSION);
  await p2.reload({ waitUntil: "networkidle0" }); await sleep(3000);
  const s2 = await state(p2);
  check("3 IndexedDB broken but data fits the quick copy: no red banner (data is safe in localStorage)", !s2.warn && s2.quick.mode === "full" && s2.tr === 40, s2.warn + " " + s2.quick.mode);
  await ctx2.close();
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
