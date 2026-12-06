/* v48.23.4: rotameter + pump lists refresh from Podio via Supabase views. Usage: ROOT=<repo> OUT=<dir> node work/v48-23-4/equip-refresh.test.mjs
   Made-up data only. Supabase is mocked in memory (no production calls, no writes). Pixel 7 (Android) + Chromebook viewports. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, sleep, SESSION, root } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/tmp/v48234-shots"; fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok, name }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 700) : "")); }
const html = fs.readFileSync(path.join(root, "field.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8");
check("APP_VERSION / title / header are 48.23.9", /const APP_VERSION = "48\.23\.(9|10)(\.\d+)?";/.test(html) && /<title>ENVSS Field v48\.23\.(9|10)(\.\d+)?<\/title>/.test(html) && /id="appVersion">v48\.23\.(9|10)(\.\d+)?</.test(html));
check("sw-field.js v48.23.9 with new cache", /const VERSION = "48\.23\.(9|10)(\.\d+)?";/.test(sw) && /const CACHE = "envss-field-v48-23-(9|10)(-\d+)?";/.test(sw) && /v48\.23\.4: rotameter/.test(sw));
check("no Podio write and no new write path in the equipment code", !/podio\.com\/(item|app)/.test(html.slice(html.indexOf("var EQUIP_VIEWS"), html.indexOf("function refreshProjects"))) && /method:\s*"(POST|PATCH|PUT|DELETE)"/.test(html.slice(html.indexOf("var EQUIP_VIEWS"), html.indexOf("function refreshProjects"))) === false);

const iso = m => new Date(Date.now() - m * 60000).toISOString();
const ROT_LIVE = [
  { serial: "3338", make: "LPM Air", model: "0-5LPM", kind: "Rotameter", status: "Calibrated", calibration_due: "2028-01-09", podio_item_id: 1 },
  { serial: "NEW-ROTA-9", make: "SKC", model: "0-5LPM", kind: "Rotameter", status: "Calibrated", calibration_due: "2027-12-01", podio_item_id: 2 },
  { serial: "4435", make: "LPM Air", model: "0-5LPM", kind: "Rotameter", status: "Calibration Due - Arrange calibration", calibration_due: "2026-12-30", podio_item_id: 3 }
];
const PUMP_LIVE = [
  { serial: "100438", make: "SKC", model: "Airchek XR5000", owner: "ENVSS", status: "Calibrated", condition: "+4 L/pm and battery good", calibration_due: "2027-05-04", podio_item_id: 11, sort_group: 0 },
  { serial: "999001", make: "SKC", model: "Airchek XR5000", owner: "ENVSS", status: "Calibrated", condition: "Out Of Service", calibration_due: "2027-05-04", podio_item_id: 12, sort_group: 0 }
];
function seed() {
  const s = { envss_projects: new Map(), envss_events: new Map(), envss_trains: new Map(), envss_deletions: new Map(), envss_fit_reports: new Map(), envss_hires: new Map() };
  s.envss_projects.set("p1", { id: "p1", payload: { id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine", status: "Active" }, updated_at: iso(900) });
  s.envss_events.set("e1", { id: "e1", project_id: "p1", payload: { id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: "2026-12-05", stage: "planned", audit: [] }, updated_at: iso(800) });
  s.envss_trains.set("t1", { id: "t1", event_id: "e1", payload: { id: "t1", eventId: "e1", trainKind: "airborne_personal", mode: "personal", sampleNo: 1, pouch: "1", status: "prepped", location: "Bay 1", contaminant: "INH", audit: [] }, updated_at: iso(700) });
  return s;
}
function mock(page, store, st) {
  st.reqs = [];
  page.on("request", req => {
    const u = req.url();
    if (!u.includes(".supabase.co/")) { req.continue(); return; }
    const url = new URL(u); const m = req.method();
    const hdr = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*", "Content-Type": "application/json" };
    if (m === "OPTIONS") return req.respond({ status: 200, headers: hdr, body: "" });
    const mt = url.pathname.match(/\/rest\/v1\/([a-z_]+)/);
    if (!mt) return req.respond({ status: 200, headers: hdr, body: url.pathname.includes("/rest/") ? "[]" : "{}" });
    const t = mt[1];
    st.reqs.push({ at: Date.now(), m, t });
    if (st.offline) return req.abort("internetdisconnected");
    if (t === "v_field_rotameters") { if (!st.rotView) return req.respond({ status: 404, headers: hdr, body: JSON.stringify({ code: "42P01", message: "relation does not exist" }) }); return req.respond({ status: 200, headers: hdr, body: JSON.stringify(st.rotRows) }); }
    if (t === "v_field_pumps") return req.respond({ status: 200, headers: hdr, body: JSON.stringify(st.pumpRows) });
    store[t] = store[t] || new Map();
    if (m === "GET") {
      let rows = [...store[t].values()];
      const id = url.searchParams.get("id");
      if (id && id.startsWith("eq.")) rows = rows.filter(r => r.id === id.slice(3));
      if (id && id.startsWith("in.(")) { const want = new Set(id.slice(4, -1).split(",").map(x => x.replace(/^"|"$/g, ""))); rows = rows.filter(r => want.has(String(r.id))); }
      const sel = url.searchParams.get("select") || "*"; const cols = sel === "*" ? null : sel.split(",");
      if (cols) rows = rows.map(r => Object.fromEntries(cols.filter(c => c in r).map(c => [c, r[c]])));
      return req.respond({ status: 200, headers: hdr, body: JSON.stringify(rows) });
    }
    return req.respond({ status: 201, headers: hdr, body: "" });
  });
}
const count = (st, t, since = 0) => st.reqs.filter(r => r.t === t && r.at >= since).length;
const CHEK = "SKC (375-0550) 23555271";

const { server, base: url } = await serve();
const browser = await launch();
for (const vp of (process.env.VPS || "pixel7,chromebook").split(",")) {
  const L = s => vp + ": " + s;
  const store = seed(), st = { rotView: false, rotRows: ROT_LIVE, pumpRows: PUMP_LIVE };
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", d => d.accept());
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
  await page.setRequestInterception(true); mock(page, store, st);
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);

  /* A. rotameter view not applied yet (404): built-in list, Chek-Mate present, decommissioned absent, no errors for the user */
  let r = await page.evaluate(() => { const l = window.ENVSS_V44_EQUIP.rotameters; return { n: l.length, serials: l.map(x => x.serial), chek: l.find(x => /23555271/.test(x.serial)), err: syncState.rotametersError || "", live: (db.catalogs.fleetRotameters || []).length, pumps: (db.catalogs.fleetPumps || []).length }; });
  check(L("view missing (404): app keeps the built-in rotameter list (15 incl. Chek-Mate), error only noted in sync state"), r.n === 15 && r.live === 0 && /404/.test(r.err), JSON.stringify(r));
  check(L("built-in list has the Chek-Mate: SKC, Chek-Mate 375-0550 0-5 L/min, due 2027-03-30"), r.chek && r.chek.make === "SKC" && /Chek-Mate 375-0550 0-5 L\/min/.test(r.chek.model) && r.chek.due === "2027-03-30" && r.chek.serial === CHEK, JSON.stringify(r.chek));
  check(L("built-in list leaves out the decommissioned LF2.5-03"), !r.serials.includes("LF2.5-03"));
  check(L("pump list pulled from v_field_pumps on open (2 live rows cached)"), r.pumps === 2, JSON.stringify(r));
  check(L("no page errors on load"), page.errs.length === 0, page.errs.join(" | "));

  /* B. picker UI on a sample uses the list (select in the sample screen) */
  await page.evaluate(() => { openTrain("t1"); }); await sleep(1500);
  let opts = await page.evaluate(() => { const s = document.getElementById("g19RotaSel"); return s ? [...s.options].map(o => o.value) : null; });
  check(L("sample screen rotameter picker lists the Chek-Mate and keeps the label Rotameter"), opts && opts.includes(CHEK) && /Rotameter/.test(await page.evaluate(() => document.body.innerText)), JSON.stringify(opts));
  await page.screenshot({ path: path.join(OUT, `v48234-${vp}-1-sample-before.png`) });

  /* C. view applied: live list replaces built-in; Podio-only changes appear; Chek-Mate extra stays until Podio has it */
  st.rotView = true;
  await page.evaluate(() => window.envssSync.refreshEquipment()); await sleep(1200);
  r = await page.evaluate(() => { const l = window.ENVSS_V44_EQUIP.rotameters; return { serials: l.map(x => x.serial), d3338: (l.find(x => x.serial === "3338") || {}).due, cal4435: (l.find(x => x.serial === "4435") || {}).cal, at: syncState.rotametersAt, err: syncState.rotametersError }; });
  check(L("view live: list is the Podio rows plus the Chek-Mate extra (4 items), changed due date shows"), r.serials.length === 4 && r.serials.includes("NEW-ROTA-9") && r.serials.includes(CHEK) && r.d3338 === "2028-01-09" && !r.err, JSON.stringify(r));
  check(L("view live: an item Podio no longer lists (e.g. 0935, LF2.5-03) disappears from the picker"), !r.serials.includes("0935") && !r.serials.includes("LF2.5-03"));
  await page.evaluate(() => { openEvent("e1"); }); await sleep(500); await page.evaluate(() => { openTrain("t1"); }); await sleep(1200);
  opts = await page.evaluate(() => { const s = document.getElementById("g19RotaSel"); return s ? [...s.options].map(o => o.value) : null; });
  check(L("sample screen picker now shows live list + Chek-Mate"), opts && opts.includes("NEW-ROTA-9") && opts.includes(CHEK) && !opts.includes("0935"), JSON.stringify(opts));
  await page.screenshot({ path: path.join(OUT, `v48234-${vp}-2-sample-live.png`) });

  /* D. when Podio gets the Chek-Mate record, Podio wins and no duplicate */
  st.rotRows = ROT_LIVE.concat([{ serial: "SKC Chek-Mate 375-0550 S/N 23555271", make: "SKC", model: "Chek-Mate", kind: "Flowmeter", status: "Calibrated", calibration_due: "2027-03-30", podio_item_id: 9 }]);
  await page.evaluate(() => window.envssSync.refreshEquipment()); await sleep(1000);
  r = await page.evaluate(() => window.ENVSS_V44_EQUIP.rotameters.filter(x => /23555271/.test(x.serial)).map(x => x.serial));
  check(L("Podio record for the Chek-Mate replaces the built-in extra (one entry, Podio's name)"), r.length === 1 && r[0] === "SKC Chek-Mate 375-0550 S/N 23555271", JSON.stringify(r));

  /* E. refresh timing: re-check at most every 15 min */
  const t0 = Date.now();
  await page.evaluate(() => { pullEquipment(); }); await sleep(800);
  check(L("a second check inside 15 min makes no request"), count(st, "v_field_rotameters", t0) === 0 && count(st, "v_field_pumps", t0) === 0);
  await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 16 * 60e3; window.__realNow = real; pullEquipment(); }); await sleep(1000);
  await page.evaluate(() => { Date.now = window.__realNow; });
  check(L("after 16 min a check fetches both lists again"), count(st, "v_field_rotameters", t0) === 1 && count(st, "v_field_pumps", t0) === 1, JSON.stringify({ r: count(st, "v_field_rotameters", t0), p: count(st, "v_field_pumps", t0) }));
  const t1 = Date.now();
  await page.evaluate(() => { document.getElementById("btnRefreshProjects") ? document.getElementById("btnRefreshProjects").click() : refreshProjects(); }); await sleep(1200);
  check(L("Refresh projects also refreshes both lists straight away"), count(st, "v_field_rotameters", t1) >= 1 && count(st, "v_field_pumps", t1) >= 1, JSON.stringify({ r: count(st, "v_field_rotameters", t1), p: count(st, "v_field_pumps", t1) }));

  /* F. pumps: live rows used; Out Of Service stays in the list, labelled, and warned when picked */
  r = await page.evaluate(() => { const l = allPumps(); return { n: l.length, snap: l.some(p => p.snapshot), sers: l.map(p => p.serial), warn: pumpWarn(l.find(p => p.serial === "999001")) }; });
  check(L("pump picker uses the live Podio rows (not the snapshot) and still lists the Out Of Service pump"), r.n === 2 && !r.snap && r.sers.includes("100438") && r.sers.includes("999001"), JSON.stringify(r));
  check(L("an Out Of Service pump is still warned when picked"), /Out Of Service/.test(r.warn), r.warn);
  await page.evaluate(() => { openTrain("t1"); }); await sleep(1200);
  r = await page.evaluate(() => {
    const inp = document.getElementById("pump"); const box = document.getElementById("sug-pump");
    if (!inp || !box) return { has: false };
    inp.focus(); inp.dispatchEvent(new Event("input", { bubbles: true }));
    const row = [...box.querySelectorAll("div[data-v]")].find(d => d.dataset.v === "999001");
    return { has: true, text: row ? row.innerText : "", html: row ? row.innerHTML : "", open: box.classList.contains("on") };
  });
  check(L("pump picker list entry for an Out Of Service pump is labelled Out Of Service"), r.has && /Out Of Service/.test(r.text || r.html), JSON.stringify(r));

  /* G. offline: cached lists survive a reload with no network */
  st.offline = true;
  await page.reload({ waitUntil: "domcontentloaded" }); await sleep(3000);
  r = await page.evaluate(() => ({ rot: window.ENVSS_V44_EQUIP.rotameters.map(x => x.serial), pumps: allPumps().map(p => p.serial) }));
  check(L("offline reload: rotameter + pump lists come from the device cache"), r.rot.includes("NEW-ROTA-9") && r.pumps.includes("999001"), JSON.stringify(r));

  /* H. first ever load with no cache and offline: built-in pumps + rotameters */
  const ctx2 = await browser.createBrowserContext(); const p2 = await ctx2.newPage(); p2.errs = []; p2.on("pageerror", e => p2.errs.push(String(e)));
  await p2.setViewport(VIEWPORTS[vp].viewport); await p2.setUserAgent(VIEWPORTS[vp].ua); await p2.setRequestInterception(true);
  const st2 = { offline: true, rotRows: [], pumpRows: [] }; mock(p2, seed(), st2);
  await p2.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await p2.evaluate(SESSION); await p2.reload({ waitUntil: "domcontentloaded" }); await sleep(3000);
  r = await p2.evaluate(() => ({ rot: window.ENVSS_V44_EQUIP.rotameters.length, pumps: allPumps().length, snap: allPumps().every(p => p.snapshot), dec: allPumps().some(p => /decommission/i.test((p.condition || "") + (p.status || ""))), oos: (allPumps().find(p => p.serial === "84274") || {}).condition }));
  check(L("fresh device, offline: built-in snapshot has 15 rotameters and 107 pumps, none decommissioned, Out Of Service pump 84274 still listed"), r.rot === 15 && r.pumps === 107 && r.snap && !r.dec && /Out Of Service/i.test(r.oos), JSON.stringify(r));
  check(L("fresh device, offline: no page errors"), p2.errs.length === 0, p2.errs.join(" | "));
  await ctx2.close();

  check(L("no page errors in the whole run"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter(x => !x.ok);
fs.writeFileSync(path.join(OUT, "test-results.json"), JSON.stringify({ at: new Date().toISOString(), total: results.length, failed: bad.length, results }, null, 1));
console.log(`\n${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
