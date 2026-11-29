/* v48.20 storage fix tests (John 29 Nov 2026 AWST, URGENT: "Device storage is full" on Sarah's phone).
   Usage: ROOT=<worktree> node work/v48-20/storage.test.mjs
   Supabase is mocked in memory with team-sized data shaped like 29 Nov (50 events, 420 samples, ~5.4 MB, mostly audit trails). Made-up names only. */
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null ? " — " + String(detail).slice(0, 400) : "")); }
const iso = h => new Date(Date.now() - h * 3600e3).toISOString();
function auditLines(n, tag) { const a = []; for (let i = 0; i < n; i++) a.push({ at: iso(200 - i * 0.05), who: "Field Tester <field.test@envss.com.au> · Android", action: "Changed Status", field: "status", from: "running", to: "ended", detail: tag + " line " + i + " " + "x".repeat(120) }); return a; }
function teamStore() {
  const ev = new Map(), tr = new Map();
  for (let e = 0; e < 50; e++) {
    const id = "ev" + e, big = e === 0 ? 2600 : e === 1 ? 1050 : 60;
    ev.set(id, { id, project_id: "p" + e, updated_at: iso(100 - e), updated_by: "x", payload: { id, projectId: "p" + e, code: "00199" + String(e).padStart(2, "0") + "-001", type: "hygiene", date: "2026-11-2" + (e % 9), stage: "planned", audit: auditLines(big, id) } });
  }
  for (let t = 0; t < 420; t++) {
    const id = "tr" + t, eventId = "ev" + (t % 50);
    tr.set(id, { id, event_id: eventId, updated_at: iso(90 - t * 0.1), updated_by: "x", payload: { id, eventId, trainKind: "airborne_personal", mode: "personal", sampleNo: t, contaminantId: "INH", status: "ended", startAt: iso(30), endAt: iso(20), comments: "", person: { first: "Test" + t, last: "Person", occupation: "Fitter" }, audit: auditLines(36, id) } });
  }
  return { envss_events: ev, envss_trains: tr, envss_deletions: new Map(), envss_fit_reports: new Map(), envss_hires: new Map(), envss_projects: new Map() };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
await page.setViewport(VIEWPORTS.pixel7.viewport); await page.setUserAgent(VIEWPORTS.pixel7.ua);
await page.setRequestInterception(true);
const store = teamStore(); const mlog = mockSupabase(page, store, {});
page.on("dialog", d => d.accept());
const total = [...store.envss_events.values(), ...store.envss_trains.values()].reduce((n, r) => n + JSON.stringify(r.payload).length, 0);
check("fixture is team-sized (> 5 M characters, over the Chrome quick-store limit)", total > 5.0e6, total);
await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
await page.evaluate(SESSION);
await page.evaluate(() => localStorage.setItem("envss-field-v04", JSON.stringify({ projects: [], events: [{ id: "old1" }], note: "y".repeat(200000) })));
await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
const s1 = await page.evaluate(() => ({ warn: document.getElementById("storageWarning") ? document.getElementById("storageWarning").textContent : "",
  key: (localStorage.getItem("envss-field-next-v32") || "").length, sync: (localStorage.getItem("envss-field-next-v32-sync") || "").length,
  ev0: (db.events.find(e => e.id === "ev0") || {}).audit?.length, tr: db.trains.length, pending: Object.keys(syncState.pending).length, use: window._envssStorageUse }));
check("after a full team pull the quick copy saves (no storage-full banner)", !s1.warn, s1.warn);
check("quick copy is small (< 2 M characters)", s1.key + s1.sync < 2e6, s1.key + s1.sync);
check("in memory the biggest event keeps its full audit trail (2,600)", s1.ev0 === 2600, s1.ev0);
check("all 420 samples are on the device", s1.tr === 420, s1.tr);
check("nothing is queued to re-send after the pull", s1.pending === 0, s1.pending);
check("storage use is measured", s1.use && s1.use.pct > 0 && s1.use.pct < 70, JSON.stringify(s1.use));
const qc = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("envss-field-next-v32")); const e = d.events.find(x => x.id === "ev0"); return { n: e.audit.length, stripped: (d._stripped || []).length }; });
check("quick copy keeps the last 10 audit lines of a synced record and lists it as trimmed", qc.n === 10 && qc.stripped > 400, JSON.stringify(qc));
await sleep(9000);
const lg = await page.evaluate(async () => { const r = await new Promise(res => { const q = indexedDB.open("envss-field-v46", 1); q.onsuccess = () => { const t = q.result.transaction("kv", "readonly").objectStore("kv").get("legacy-envss-field-v04"); t.onsuccess = () => res(t.result); }; }); return { inLs: !!localStorage.getItem("envss-field-v04"), inIdb: !!(r && r.raw && r.raw.length > 200000) }; });
check("old v04 copy moved into IndexedDB and then removed from the quick store", !lg.inLs && lg.inIdb, JSON.stringify(lg));
/* reload online: the full IndexedDB copy is restored, nothing re-sent */
mlog.length = 0;
await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
const s2 = await page.evaluate(() => ({ ev0: (db.events.find(e => e.id === "ev0") || {}).audit?.length, pending: Object.keys(syncState.pending).length, stripped: envssAuditStripped.size }));
const posts2 = mlog.filter(l => /^(POST|PATCH) \/rest\/v1\/envss_(events|trains)/.test(l));
check("reload: full audit back from the IndexedDB copy", s2.ev0 === 2600, JSON.stringify(s2));
check("reload: no events or samples re-sent", posts2.length === 0 && s2.pending === 0, posts2.join(", ") + " pending " + s2.pending);
/* worst case: IndexedDB copy gone, reload OFFLINE, edit a trimmed sample, then reconnect: the full Supabase audit must survive */
await page.evaluate(async () => { await new Promise(r => { const q = indexedDB.deleteDatabase("envss-field-v46"); q.onsuccess = q.onerror = q.onblocked = () => r(); }); });
store.offline = true;
await page.evaluate(() => { window.__noIdb = true; });
await page.evaluateOnNewDocument(() => { const o = indexedDB.open.bind(indexedDB); indexedDB.open = function (n, v) { if (n === "envss-field-v46" && sessionStorage.getItem("blockIdb")) throw new Error("blocked for test"); return o(n, v); }; });
await page.evaluate(() => sessionStorage.setItem("blockIdb", "1"));
await page.reload({ waitUntil: "domcontentloaded" }); await sleep(2500);
const s3 = await page.evaluate(() => ({ n: (db.trains.find(t => t.id === "tr7") || {}).audit?.length, pending: Object.keys(syncState.pending).length, stripped: envssAuditStripped.size }));
check("offline reload without IndexedDB: trimmed copy loads, nothing marked to re-send", s3.n === 10 && s3.pending === 0 && s3.stripped > 400, JSON.stringify(s3));
await page.evaluate(() => { const t = db.trains.find(x => x.id === "tr7"); t.comments = "edited offline"; t.audit.push({ at: new Date().toISOString(), who: "Field Tester", action: "Changed Comments?", field: "comments", from: "", to: "edited offline", detail: "" }); touch(t); save(); });
const p3 = await page.evaluate(() => Object.keys(syncState.pending));
check("the edit is queued", p3.includes("trains:tr7"), p3.join(","));
store.offline = false;
await page.evaluate(() => { window.dispatchEvent(new Event("online")); scheduleFlush(10); }); await sleep(4000);
const sent = store.envss_trains.get("tr7").payload;
check("after reconnect Supabase has the edit AND the full audit trail (36 + 1)", sent.comments === "edited offline" && sent.audit.length === 37, sent.comments + " / " + sent.audit.length);
const ev0srv = store.envss_events.get("ev0").payload.audit.length;
check("untouched records were not overwritten with a trimmed trail", ev0srv === 2600, ev0srv);
/* early warning near the quota */
await page.evaluate(() => { localStorage.setItem("filler-test", "z".repeat(3300000)); storageUse.otherAt = 0; save(); });
await sleep(300);
const early = await page.evaluate(() => { const e = document.getElementById("storageEarly"); return e ? e.textContent : ""; });
check("early warning shows at about 70% of the quick-store allowance", /Device storage \d+% used/.test(early), early);
await page.evaluate(() => { localStorage.removeItem("filler-test"); storageUse.otherAt = 0; save(); }); await sleep(200);
const early2 = await page.evaluate(() => !!document.getElementById("storageEarly"));
check("early warning clears when space is back", !early2);
check("no page errors", page.errs.length === 0, page.errs.join(" | "));
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
