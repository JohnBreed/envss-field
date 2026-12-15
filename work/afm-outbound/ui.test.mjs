/* afm-sync Chromebook Chrome test (feat/afm-outbound-sync, 13 Dec 2026 AWST). Supabase mocked; no production calls, no Podio calls.
   Usage: ROOT=<worktree> node work/afm-outbound/ui.test.mjs [chromebook|chromebook1920] */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const VPS = Object.assign({}, VIEWPORTS, { chromebook1920: { viewport: { width: 1920, height: 869, deviceScaleFactor: 1, isMobile: false, hasTouch: true }, ua: VIEWPORTS.chromebook.ua } });
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && d != null ? " — " + JSON.stringify(d).slice(0, 600) : "")); };
const NOW = new Date().toISOString(); const P2 = FX.projects[1];
const EV = { item_id: 3405460936, title: "20261214-TEST ONLY-0019577-TEST Client- Test Project", last_edit_on: NOW, synced_at: NOW, fields: { "reference-3": "ENVSS-HAZ-AFM-0019577-001-20261214", project: [{ title: P2.name, item_id: Number(P2.podioItemId) }], "samples-date": "2026-12-14 07:00:00", "send-final-report-to-client": "Report not sent", "generate-final-report": "Final Report not Generated", "generate-report": "Field Sheet/COC not Generated", "send-report": "Field Sheet/COC not sent", company: "TEST Client" } };
const ids = [3405460939, 3405460940, 3405460941, 3405460942, 3405460944];
const SM = ids.map((id, no) => ({ item_id: id, event_item_id: EV.item_id, title: no + " - x", last_edit_on: NOW, synced_at: NOW, fields: { "job-site": [{ item_id: EV.item_id, title: "x" }], "sample-number": no, default: no === 0 ? "Yes" : "-", "location-3": no === 0 ? "0-Field Blank" : no + "-", "sample-by": [{ item_id: 878130514, title: "John Breed" }], rotameter: [{ item_id: 886991768, title: "2520A4A40BNBN-NL-04" }], "monitoring-type": "Control", "pump-failed": "No" } }));
function store() {
  const proj = new Map([FX.projects[0], P2].map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }]));
  return { envss_projects: proj, envss_events: new Map(), envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(),
    v_field_afm_events: new Map([[String(EV.item_id), EV]]), v_field_afm_samples: new Map(SM.map(r => [String(r.item_id), r])) };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["chromebook", "chromebook1920"];
for (const vp of vps) {
  const L = s => vp + ": " + s;
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", async dl => { await dl.accept().catch(() => {}); });
  await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
  page.log = mockSupabase(page, store(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.goto(url + "/field.html", { waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(() => { try { window.pullActivity = async function () {}; } catch (e) {} });
  check(L("afm-sync-core and afm-sync loaded"), await page.evaluate(() => !!window.ENVSS_AFM_SYNC && !!window.afmSync));
  await page.evaluate(async () => { await envssAfmPodio.pull(); }); await sleep(300);
  const pid = await page.evaluate(() => { const c = envssAfmPodio.cache(); const e = c.events[0]; const p = (db.projects || []).find(x => x.podioItemId && e && String(x.podioItemId) === String(e.projectItemId)) || db.projects.find(x => /0019064/.test(x.number || x.name)); return p ? p.id : (db.projects[1] || {}).id; });
  await page.evaluate(pid => { view.projectId = pid; envssAfmPodio.start("3405460936"); }, pid); await sleep(500);
  const st = await page.evaluate(() => { const ev = db.events.find(e => String(e.podioAfmItemId) === "3405460936"); const ts = ev ? trainsOf(ev.id) : []; return { ev: !!ev, n: ts.length, pre: ts.map(t => [t.sampleNo, t.podioPrefix, t.location]), base: ts.map(t => t.podioBaseline && t.podioBaseline["location-3"]), by: ts.map(t => t.podioBaseline && t.podioBaseline["sample-by"]) }; });
  check(L("Start AFM from Podio (3339 shape): 5 samples, prefix kept read only from Podio"), st.ev && st.n === 5 && st.pre.every(([n, p]) => String(p) === String(n)), st);
  check(L("baseline remembered from Podio (location-3 '1-', Sampled By 878130514)"), st.base[1] === "1-" && st.by[1] === "878130514", st);
  /* open Pump 1 */
  await page.evaluate(() => { const ev = db.events.find(e => String(e.podioAfmItemId) === "3405460936"); const t = trainsOf(ev.id).find(x => x.sampleNo === 1); view.page = "train"; view.trainId = t.id; view.eventId = ev.id; render(); }); await sleep(300);
  const pf = await page.evaluate(() => { const i = document.getElementById("afmPrefix"); return i ? { v: i.value, dis: i.disabled, help: (document.getElementById("afmPrefixHelp") || {}).textContent } : null; });
  check(L("D4 sample prefix field shown read only (value 1)"), pf && pf.v === "1" && pf.dis === true, pf);
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); Object.assign(t, { pumpSerial: "101597", cowlNo: "99901", mediaId: "99901", location: "North gate", startFlow: "2.1" }); render(); }); await sleep(200);
  const gaps = await page.evaluate(() => startGaps(db.trains.find(x => x.id === view.trainId)));
  check(L("D1 start flow 2.1 blocks START (0.5 L/min steps)"), gaps.some(g => /0.5 L\/min/.test(g)), gaps);
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); t.startFlow = "0.5"; }); 
  check(L("D1 start flow 0.5 blocks START (at least 1.0)"), (await page.evaluate(() => startGaps(db.trains.find(x => x.id === view.trainId)))).some(g => /at least 1.0/.test(g)));
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); t.startFlow = "2.0"; render(); }); await sleep(200);
  check(L("D1 start flow 2.0 passes the step rule"), !(await page.evaluate(() => startGaps(db.trains.find(x => x.id === view.trainId)))).some(g => /0.5|1.0/.test(g)));
  await page.evaluate(() => { const set = (id, v) => { const i = document.getElementById(id); if (i) { i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); } };
    set("cowlNo", "99901"); set("afmCase", "C050"); set("pump", "101597"); set("location", "North gate"); set("startFlow", "2.0"); }); await sleep(400);
  await page.evaluate(() => { const b = document.getElementById("btnStart"); if (b) b.click(); }); await sleep(800);
  for (let i = 0; i < 4; i++) { const more = await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find(x => x.offsetParent && /^(Press START anyway|START anyway|Start anyway|Yes, start|Continue|OK)$/i.test(x.textContent.trim())); if (b) { b.click(); return true; } return false; }); if (!more) break; await sleep(500); }
  if (process.env.DBG) console.log(await page.evaluate(() => ({ gaps: startGaps(db.trains.find(x => x.id === view.trainId)), btns: Array.from(document.querySelectorAll("button")).filter(x => x.offsetParent).map(x => x.id + ":" + x.textContent.trim().slice(0, 40)).slice(-15), modal: Array.from(document.querySelectorAll("[role=dialog],.modal,.sheet")).map(x => x.textContent.slice(0, 300)) })));
  const s1 = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { startAt: t.startAt, status: t.status, by: t.sampledByEmail, endFlow: t.endFlow }; });
  check(L("D3 START records the signed-in tech (field.test@envss.com.au)"), !!s1.startAt && s1.by === "field.test@envss.com.au", s1);
  check(L("D1 end flow pre-filled from start flow (2.0)"), String(s1.endFlow) === "2.0", s1);
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); t.startAt = new Date(Date.now() - 6 * 3600e3).toISOString(); render(); }); await sleep(300);
  await page.evaluate(() => { const b = document.getElementById("btnStop"); if (b) b.click(); }); await sleep(600);
  for (let i = 0; i < 3 && !(await page.evaluate(() => !!document.getElementById("v488Modal"))); i++) { await page.evaluate(() => { const b = document.getElementById("g19Yes") || Array.from(document.querySelectorAll("button")).find(x => x.offsetParent && /STOP anyway/i.test(x.textContent)); if (b) b.click(); }); await sleep(500); }
  if (process.env.DBG) console.log(await page.evaluate(() => Array.from(document.querySelectorAll("button")).filter(x => x.offsetParent).map(x => x.id + ":" + x.textContent.trim().slice(0, 40)).slice(-8)));
  const modal = await page.evaluate(() => !!document.getElementById("v488Modal"));
  check(L("D1 STOP asks the tech to confirm the end flow"), modal);
  await page.evaluate(() => { const i = document.getElementById("v488End"); if (i) { i.value = "2.015"; i.dispatchEvent(new Event("input")); } const b = document.getElementById("v488Save"); if (b) b.click(); }); await sleep(1200);
  for (let i = 0; i < 6; i++) { const more = await page.evaluate(() => { const b = Array.from(document.querySelectorAll("button")).find(x => x.offsetParent && /^(Press STOP anyway|STOP anyway|Stop anyway|Continue|OK|No|Skip|Later|Done)$/i.test(x.textContent.trim()) && x.closest("[role=dialog], .v488-modal, .modal, .sheet")); if (b) { b.click(); return true; } return false; }); if (!more) break; await sleep(500); }
  const s2 = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { endFlow: t.endFlow, basis: t.endFlowBasis, endAt: t.endAt }; });
  check(L("D1 end flow edited to any measured value (2.015) and recorded as measured"), s2.endFlow === "2.015" && s2.basis === "measured", s2);
  /* event page: push card */
  await page.evaluate(() => { view.page = "event"; render(); }); await sleep(400);
  const card = await page.evaluate(() => { const c = document.getElementById("afmPushCard"); return c ? { off: !!document.getElementById("afmPushOff"), bad: !!document.getElementById("afmGateBad"), dry: !!document.getElementById("btnAfmDry"), txt: c.textContent.slice(0, 400) } : null; });
  check(L("Podio push card on the AFM event; gate blocks (other pumps not run); push switched ON by default since v48.26.0 (afmSampleWrite true)"), card && !card.off && card.bad && card.dry, card);
  check(L("config.js ships afmSampleWrite: true"), await page.evaluate(() => window.ENVSS_CONFIG && ENVSS_CONFIG.afmSampleWrite === true));
  await page.evaluate(() => { window.ENVSS_CONFIG.afmSampleWrite = false; render(); }); await sleep(300);
  const cardOff = await page.evaluate(() => ({ off: !!document.getElementById("afmPushOff"), dry: !!document.getElementById("btnAfmDry") }));
  check(L("afmSampleWrite false still hides the server buttons (kill switch in config)"), cardOff.off && !cardOff.dry, cardOff);
  await page.evaluate(() => { window.ENVSS_CONFIG.afmSampleWrite = true; render(); }); await sleep(300);
  const card2 = await page.evaluate(() => ({ dry: !!document.getElementById("btnAfmDry"), dryDis: (document.getElementById("btnAfmDry") || {}).disabled, push: (document.getElementById("btnAfmPush") || {}).disabled }));
  check(L("with afmSampleWrite on: dry run and Push disabled while the gate fails"), card2.dry && card2.dryDis === true && card2.push === true, card2);
  const fnCalls = page.log ? JSON.stringify(page.log).match(/functions\/v1/g) : null;
  check(L("no server function called (nothing sent to Podio)"), !fnCalls, fnCalls);
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
await browser.close(); server.close();
const pass = results.filter(Boolean).length; console.log("\n" + pass + " pass, " + (results.length - pass) + " fail");
process.exit(pass === results.length ? 0 : 1);
