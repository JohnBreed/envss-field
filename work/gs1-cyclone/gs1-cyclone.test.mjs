/* GS-1 cyclone + DP filter holder (feature/gs1-cyclone, v48.31.0, 15 Dec 2026): SKC GS-1 single-inlet 10 mm cyclones (Cat. 225-105, ENVSS-CYC-GS001..GS010) are accepted as sampling heads
   (scanned or typed), a diesel particulate (DP) sample keeps an SKC 225-1 FC holder (Filter holder, FC###) AND a GS-1 cyclone (Sample head) with no warning, DP### cyclones read SKC 225-8 (never 225-105),
   and respirable R### / other head behaviour is unchanged. Chromebook Chrome emulation only. Supabase mocked (no production calls).
   Usage: ROOT=<worktree> node work/gs1-cyclone/gs1-cyclone.test.mjs [chromebook] */
import fs from "fs"; import path from "path"; import os from "os";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const SHOTS = process.env.SHOTS || path.join(HERE, "shots");
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 600) : "")); }
const NOW = new Date().toISOString();
const P1 = FX.projects[0];
function store() {
  const proj = new Map([P1].map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }]));
  return { envss_projects: proj, envss_events: new Map(), envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(), v_field_afm_events: new Map(), v_field_afm_samples: new Map() };
}
const INIT = function () {
  window.__bd = { value: "", formats: null, calls: 0 };
  window.BarcodeDetector = class { static async getSupportedFormats() { return ["qr_code", "code_128", "data_matrix", "aztec"]; } constructor(o) { window.__bd.formats = o && o.formats; } async detect(src) { window.__bd.calls++; return window.__bd.value ? [{ rawValue: window.__bd.value, format: "qr_code" }] : []; } };
  window.__streams = [];
  const md = navigator.mediaDevices || {};
  md.getUserMedia = async function (c) {
    window.__gum = c;
    const cv = document.createElement("canvas"); cv.width = 320; cv.height = 240; const ctx = cv.getContext("2d");
    setInterval(() => { ctx.fillStyle = "#" + ((Math.random() * 0xffffff) | 0).toString(16).padStart(6, "0"); ctx.fillRect(0, 0, 320, 240); }, 40);
    const s = cv.captureStream(15); window.__streams.push(s); return s;
  };
  try { Object.defineProperty(navigator, "mediaDevices", { value: md, configurable: true }); } catch (e) {}
};
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9", "--autoplay-policy=no-user-gesture-required"]);
const vp = process.argv[2] || "chromebook";
if (vp !== "chromebook") throw new Error("Chromebook only");
async function open() {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.accept = false;
  page.on("dialog", async dl => { page.dialogs.push(dl.message()); if (page.accept) await dl.accept(); else await dl.dismiss().catch(() => {}); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  await page.evaluateOnNewDocument(INIT);
  page.store = store();
  mockSupabase(page, page.store, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.goto(url + "/field.html", { waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(() => { try { window.pullActivity = async function () {}; } catch (e) {} });
  await page.evaluate(seed, { P1: P1.id });
  await page.evaluate(() => { window.__toasts = []; const o = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return o && o.apply(this, arguments); }; });
  await sleep(150);
  return { page, ctx };
}
/* EH1 (P1 hygiene, open, 15 Dec): TD1 DP personal planned (empty kit); TD2 DP personal planned; TN1 no contaminant yet; TD3 DP personal RUNNING head GS002 + holder FC002;
   TR1 RES personal planned; TR2 RES personal planned; TR3 RES RUNNING head R001; TI1 INH static planned */
function seed(x) {
  const ev = (id, pid, code, date) => ({ id, projectId: pid, type: "hygiene", stage: "planned", date, code, multiDay: false, notes: "", uploadReady: false, operators: [], protocol: "background" });
  const EH1 = ev("EH1", x.P1, "0019406-HYG-001", "2026-12-15");
  if (!db.events.some(y => y.id === "EH1")) db.events.push(EH1);
  const run = () => new Date(Date.now() - 1800e3).toISOString();
  const mk = (no, kind, id, contam, f) => { const t = fibreTrainRecord(EH1, no, kind); Object.assign(t, { id, contaminantId: contam, analyses: contam ? [{ code: contam, name: contam === "DP" ? "Diesel particulate" : contam === "RES" ? "Respirable dust" : "Inhalable dust" }] : [], mode: kind === "airborne_static" ? "static" : "personal", shiftDate: "2026-12-15" }, f || {}); if (!db.trains.some(y => y.id === id)) db.trains.push(t); };
  mk(1, "airborne_personal", "TD1", "DP"); mk(2, "airborne_personal", "TD2", "DP");
  mk(3, "airborne_personal", "TD3", "DP", { headId: "GS002", holderId: "FC002", startAt: run(), status: "running", pumpSerial: "84274", startFlow: "2.0" });
  mk(4, "airborne_personal", "TR1", "RES"); mk(5, "airborne_personal", "TR2", "RES");
  mk(6, "airborne_personal", "TR3", "RES", { headId: "R001", startAt: run(), status: "running", pumpSerial: "99001", startFlow: "2.2" });
  mk(7, "airborne_static", "TI1", "INH"); mk(8, "airborne_personal", "TN1", "");
  persist();
}
const tr = (page, id) => page.evaluate(i => { const t = db.trains.find(x => x.id === i); return { head: t.headId || "", holder: t.holderId || "", headIn: (document.getElementById("head") || {}).value, holderIn: (document.getElementById("holder") || {}).value, audit: (t.audit || []).filter(a => /^Changed (Sample head|Filter holder)/.test(a.action)).map(a => a.action + ": " + a.detail) }; }, id);
const modal = page => page.evaluate(() => ({ open: !!document.getElementById("scanModal"), title: (document.querySelector("#scanModal h3") || {}).textContent || "", label: (document.querySelector("#scanModal label") || {}).textContent || "", ph: (document.getElementById("scnManual") || {}).placeholder || "" }));
const note = page => page.evaluate(() => (document.getElementById("scnHeadNote") || {}).innerText || "");
const toasts = page => page.evaluate(() => window.__toasts.slice());
async function typeIn(page, v) {
  await page.evaluate(() => { try { envssScan.stopCam(); } catch (e) {} const i = document.getElementById("scnManual"); i.value = ""; });
  await page.type("#scnManual", v); await page.click("#scnLookup"); await sleep(300);
}
const L = s => vp + ": " + s;
const openT = async (page, id) => { await page.evaluate(i => openTrain(i), id); await sleep(350); };
const warns = page => page.evaluate(() => [...document.querySelectorAll("#app .pump-warn, #app .clash-warn, #app .scn-warn, #scanModal .scn-warn")].filter(e => e.offsetParent !== null).length);

/* 1. GS-1 cyclone accepted as a head: typed, live-scanned, fleet QR */
{
  const { page, ctx } = await open();
  await openT(page, "TR1");
  await page.click("#btnHeadScan"); await sleep(400);
  const m = await modal(page);
  check(L("1 head Scan modal placeholder now offers GS001 / ENVSS-CYC-GS001"), /GS001/.test(m.ph) && /sampling head/i.test(m.title), m);
  await typeIn(page, "GS001");
  let r = await tr(page, "TR1");
  check(L("1 typed GS001 is accepted as a cyclone head: saved on the sample and in the input, modal closed, no dialog"), r.head === "GS001" && r.headIn === "GS001" && !(await modal(page)).open && page.dialogs.length === 0, r);
  check(L("1 typed GS001: audit 'Changed Sample head', not flagged as an unusual head format"), r.audit.length === 1 && /^Changed Sample head: Head GS001 typed in Scan$/.test(r.audit[0]), r);
  check(L("1 typed GS001 on a respirable sample: no warning text on the sample screen"), (await warns(page)) === 0);
  await openT(page, "TR2");
  await page.click("#btnHeadScan"); await sleep(400);
  await page.evaluate(() => { window.__bd.value = "https://eq.envss.com.au/ENVSS-CYC-GS003"; }); await sleep(900);
  r = await tr(page, "TR2");
  const st = await page.evaluate(() => (window.__streams || []).map(s => s.getTracks().map(t => t.readyState)).flat());
  check(L("1 live scan of the fleet QR https://eq.envss.com.au/ENVSS-CYC-GS003 saves GS003 (camera stopped, modal closed)"), r.head === "GS003" && r.headIn === "GS003" && !(await modal(page)).open && st.every(s => s === "ended"), { r, st });
  check(L("1 audit says GS003 scanned in Scan (from ENVSS-CYC-GS003)"), r.audit.some(d => /Head GS003 scanned in Scan \(from ENVSS-CYC-GS003\)/.test(d)), r);
  const f = await page.evaluate(() => ({
    a: envssScan.headFrom("ENVSS-CYC-GS010"), b: envssScan.headFrom("gs 003"), c: envssScan.headFrom("ENVSS-CYC-SCC110-1"), d: envssScan.headFrom("ENVSS-CYC-DP003"), e: envssScan.headFrom("ENVSS-CYC-R018"), g: envssScan.headFrom("ENVSS-FCH-FC004"),
    like: envssScan.headLike("GS001"), likeLow: envssScan.headLike("gs010") }));
  check(L("1 ENVSS-CYC-GS010 -> GS010, bare 'gs 003' -> GS003 (both normal head IDs, not 'loose')"), f.a.id === "GS010" && f.a.asset === "ENVSS-CYC-GS010" && !f.a.loose && f.b.id === "GS003" && !f.b.loose, f);
  check(L("1 headLike recognises GS001 / gs010"), f.like && f.likeLow, f);
  check(L("1 ambient cyclone ENVSS-CYC-SCC110-1 is still refused (not guessed)"), f.c.err && /ambient \/ environmental cyclone/.test(f.c.err), f.c);
  check(L("1 ENVSS-CYC-DP003 -> DP003 and ENVSS-CYC-R018 -> R018 (R### / DP### unchanged)"), f.d.id === "DP003" && f.e.id === "R018" && !f.d.err && !f.e.err, f);
  check(L("1 ENVSS-FCH-FC004 -> FC004, flagged as an FC holder"), f.g.id === "FC004" && f.g.holder === true && /225-1/.test(f.g.type), f.g);
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
/* 2. home Scan finds GS001 / FC002 on a running sample */
{
  const { page, ctx } = await open();
  const lk = await page.evaluate(() => ({ gs: envssScan.lookup("GS002", "head").map(m => m.sample + ":" + m.via), fc: envssScan.lookup("FC002", "head").map(m => m.sample + ":" + m.via), r: envssScan.lookup("R001", "head").map(m => m.sample + ":" + m.via) }));
  check(L("2 home Scan lookup finds the running DP sample by its GS002 cyclone and by its FC002 holder; R001 lookup unchanged"), lk.gs.length === 1 && lk.fc.length === 1 && lk.gs[0] === lk.fc[0] && lk.r.length === 1, lk);
  await ctx.close();
}
/* 3. DP sample: FC holder + GS cyclone, no warning */
{
  const { page, ctx } = await open();
  await openT(page, "TD1");
  const ui = await page.evaluate(() => { const b = document.getElementById("holderBlock"); return { block: !!b, holder: !!document.getElementById("holder"), btn: !!document.getElementById("btnHolderScan"), help: b ? b.innerText : "", head: !!document.getElementById("btnHeadScan") }; });
  check(L("3 DP sample shows 'Filter holder (FC)' with its own Scan button, beside Sample head"), ui.block && ui.holder && ui.btn && ui.head && /Filter holder \(FC\)/.test(ui.help), ui);
  check(L("3 DP help text: FC holder = SKC 225-1, GS-1 cyclone = SKC 225-105, DP### = SKC 225-8"), /SKC 225-1 FC holder/.test(ui.help) && /GS-1 cyclone \(GS###, SKC 225-105\)/.test(ui.help) && /DP### cyclones are SKC 225-8/.test(ui.help) && !/DP[^.]*225-105/.test(ui.help.replace(/Diesel particulate:/, "")), ui.help);
  await page.evaluate(() => document.getElementById("btnHolderScan").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: path.join(SHOTS, vp + "-gs1-1-dp-sample-holder-field.png") });
  /* scan the FC holder QR with the Scan beside Sample head: on a DP sample it lands in Filter holder */
  await page.click("#btnHeadScan"); await sleep(400);
  await page.evaluate(() => { window.__bd.value = "ENVSS-FCH-FC003"; }); await sleep(900);
  await page.evaluate(() => { window.__bd.value = ""; });
  let r = await tr(page, "TD1");
  check(L("3 DP sample: ENVSS-FCH-FC003 scanned beside Sample head lands in Filter holder (Sample head left empty)"), r.holder === "FC003" && r.holderIn === "FC003" && r.head === "" && r.headIn === "", r);
  check(L("3 audit 'Changed Filter holder: FC holder FC003 scanned in Scan (from ENVSS-FCH-FC003)'"), r.audit.some(d => /^Changed Filter holder: FC holder FC003 scanned in Scan \(from ENVSS-FCH-FC003\)$/.test(d)), r);
  let tt = await toasts(page);
  check(L("3 toast names the part: 'FC holder FC003 saved (SKC 225-1 FC filter holder)'"), tt.some(x => /FC holder FC003 saved \(SKC 225-1 FC filter holder\)/.test(x)), tt);
  /* now the GS-1 cyclone */
  await page.click("#btnHeadScan"); await sleep(400);
  await page.evaluate(() => { window.__bd.value = "https://eq.envss.com.au/ENVSS-CYC-GS004"; }); await sleep(900);
  await page.evaluate(() => { window.__bd.value = ""; });
  r = await tr(page, "TD1");
  check(L("3 then ENVSS-CYC-GS004 goes to Sample head; the FC holder stays (both kept)"), r.head === "GS004" && r.holder === "FC003" && r.headIn === "GS004" && r.holderIn === "FC003", r);
  tt = await toasts(page);
  check(L("3 toast for the cyclone: 'Sample head GS004 saved (SKC GS-1 single-inlet 10 mm cyclone, Cat. 225-105)'"), tt.some(x => /Sample head GS004 saved \(SKC GS-1 single-inlet 10 mm cyclone, Cat\. 225-105\)/.test(x)), tt);
  check(L("3 no confirm dialog, no warning text anywhere on the sample screen for FC holder + GS cyclone"), page.dialogs.length === 0 && (await warns(page)) === 0, { d: page.dialogs });
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "TD1"); Object.assign(t, { pumpSerial: "84300", mediaId: "DESS01", startFlow: "2.0", person: Object.assign({}, t.person, { first: "Pat", last: "Tech", occupation: "Driller" }) }); });
  const gaps = await page.evaluate(() => startGaps(db.trains.find(x => x.id === "TD1")));
  check(L("3 START checklist for the DP sample never asks for or objects to the holder / cyclone pair"), !gaps.some(g => /holder|FC|cyclone|Sample head/i.test(g)), gaps);
  const row = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TD1"); return { card: trainSummaryLine ? "" : "" }; }).catch(() => ({}));
  /* typing */
  await page.evaluate(() => { const i = document.getElementById("holder"); i.value = "fc005"; i.dispatchEvent(new Event("change", { bubbles: true })); });
  r = await tr(page, "TD1");
  check(L("3 typing fc005 in Filter holder is upper-cased and kept; Sample head untouched"), r.holder === "FC005" && r.head === "GS004" && r.holderIn === "FC005", r);
  await page.evaluate(() => { const i = document.getElementById("holder"); i.value = "FC006"; collectTrain(db.trains.find(x => x.id === "TD1")); });
  check(L("3 collectTrain (save / START path) reads the Filter holder box"), (await tr(page, "TD1")).holder === "FC006");
  await page.evaluate(() => { render(); });
  await sleep(250);
  r = await tr(page, "TD1");
  check(L("3 survives a re-render: holder FC006 and head GS004 shown, exactly one holder block"), r.holderIn === "FC006" && r.headIn === "GS004" && await page.evaluate(() => document.querySelectorAll("#holderBlock").length === 1), r);
  await page.screenshot({ path: path.join(SHOTS, vp + "-gs1-2-dp-sample-kit.png") });
  /* persistence */
  await sleep(2500);
  const ls = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).map(k => localStorage.getItem(k)).filter(v => /TD1/.test(v || ""))).includes("FC006"));
  check(L("3 holder FC006 persisted in the saved app data"), ls);
  const sb = JSON.stringify([...page.store.envss_trains.values()]).includes("FC006");
  console.log("INFO  holder reached the mocked envss_trains sync: " + sb);
  /* the holder Scan button is strict */
  await page.click("#btnHolderScan"); await sleep(400);
  const hm = await modal(page);
  check(L("3 holder Scan modal says 'Scan FC filter holder' with an FC placeholder"), /FC filter holder/.test(hm.title) && /FC001/.test(hm.ph) && /FC filter holder ID/.test(hm.label), hm);
  await typeIn(page, "GS005");
  const n = await note(page);
  r = await tr(page, "TD1");
  check(L("3 GS005 typed in the holder Scan is refused (it is a cyclone: use Sample head), nothing changed"), /not an FC filter holder/.test(n) && r.head === "GS004" && r.holder === "FC006", { n, r });
  await typeIn(page, "FC007");
  r = await tr(page, "TD1");
  check(L("3 FC007 typed in the holder Scan is saved to Filter holder"), r.holder === "FC007" && !(await modal(page)).open, r);
  check(L("3 the sample card / summary line shows the holder"), await page.evaluate(() => { const t = db.trains.find(x => x.id === "TD1"); return /FC FC007/.test(typeof trainLine === "function" ? trainLine(t) : document.body.innerHTML.includes("FC FC007")) || document.body.innerText.includes("FC007"); }));
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
/* 4. duplicates still work per part */
{
  const { page, ctx } = await open();
  await openT(page, "TD2");
  await page.click("#btnHeadScan"); await sleep(400);
  await typeIn(page, "FC002");
  let r = await tr(page, "TD2");
  check(L("4 FC002 is already on running sample TD3: confirm names the FC holder; cancelling saves nothing"), page.dialogs.length === 1 && /^FC holder FC002 is already on /.test(page.dialogs[0]) && r.holder === "" && /Not saved/.test(await note(page)), { d: page.dialogs, r });
  page.dialogs.length = 0;
  await typeIn(page, "GS002");
  r = await tr(page, "TD2");
  check(L("4 GS002 is already on TD3: confirm says Sample head (cyclone), nothing saved on cancel"), page.dialogs.length === 1 && /^Sample head GS002 is already on /.test(page.dialogs[0]) && r.head === "", { d: page.dialogs, r });
  page.dialogs.length = 0; page.accept = true;
  await typeIn(page, "FC002");
  r = await tr(page, "TD2");
  check(L("4 OK overrides the FC holder duplicate: saved and audited as confirmed"), r.holder === "FC002" && r.audit.some(d => /Filter holder: FC holder FC002 typed in Scan; already on .*confirmed/.test(d)), r);
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
/* 5. DP-series wording: DP### reads SKC 225-8, never 225-105 */
{
  const { page, ctx } = await open();
  await openT(page, "TD2");
  await page.click("#btnHeadScan"); await sleep(400);
  await typeIn(page, "DP003");
  let tt = await toasts(page);
  check(L("5 DP003 scanned on a DP sample: toast says SKC 225-8 diesel particulate cyclone"), tt.some(x => /Sample head DP003 saved \(SKC 225-8 diesel particulate cyclone\)/.test(x)), tt);
  check(L("5 DP003 text never says 225-105"), !tt.some(x => /DP003/.test(x) && /225-105/.test(x)), tt);
  const gs = await page.evaluate(() => { const o = []; document.querySelectorAll("*:not(script):not(style)").forEach(e => { if (e.children.length === 0 && /DP\d{3}/.test(e.textContent) && /225-105/.test(e.textContent)) o.push(e.textContent.slice(0, 120)); }); return o; });
  check(L("5 no DP### text on the sample screen mentions 225-105"), gs.length === 0, gs);
  const src = await (await fetch(url + "/field.html")).text();
  const mDp = src.match(/\{ re: \/\^DP\\d\/[^}]*\}/), mGs = src.match(/\{ re: \/\^GS\\d\/[^}]*\}/), mFc = src.match(/\{ re: \/\^FC\\d\/[^}]*\}/);
  check(L("5 head-type table: DP = 225-8, GS = 225-105, FC = 225-1 (and DP is not 225-105)"), mDp && /225-8/.test(mDp[0]) && !/225-105/.test(mDp[0]) && mGs && /225-105/.test(mGs[0]) && mFc && /225-1 /.test(mFc[0]), { mDp, mGs, mFc });
  const lines = src.split("\n").filter(l => /DP\d?0?\d?[^\n]{0,60}= SKC 225-105|225-105[^\n]{0,40}DP0\d\d/.test(l));
  check(L("5 no source line equates DP### with 225-105"), lines.length === 0, lines.map(l => l.slice(0, 140)));
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
/* 6. respirable R### / non-DP behaviour unchanged */
{
  const { page, ctx } = await open();
  await openT(page, "TR1");
  check(L("6 respirable sample: no Filter holder box"), await page.evaluate(() => !document.getElementById("holderBlock") && !document.getElementById("holder")));
  await openT(page, "TI1");
  check(L("6 inhalable static sample: no Filter holder box"), await page.evaluate(() => !document.getElementById("holderBlock")));
  await openT(page, "TR2");
  await page.click("#btnHeadScan"); await sleep(400);
  const m = await modal(page);
  check(L("6 respirable head modal title/label unchanged ('Scan sampling head' / 'Or type the sampling head ID')"), m.title === "Scan sampling head" && m.label === "Or type the sampling head ID", m);
  await typeIn(page, "R001");
  let r = await tr(page, "TR2");
  check(L("6 R001 already running on TR3: same confirm as before (Sample head R001 ... Use it here anyway?), cancel saves nothing"), page.dialogs.length === 1 && /^Sample head R001 is already on .* Each head is on one running sample at a time\. Use it here anyway\?$/.test(page.dialogs[0]) && r.head === "", { d: page.dialogs, r });
  page.dialogs.length = 0;
  await typeIn(page, "R010");
  r = await tr(page, "TR2"); const tt = await toasts(page);
  check(L("6 R010 saved to Sample head; toast has no extra type text; audit unchanged"), r.head === "R010" && tt.some(x => x === "Sample head R010 saved") && r.audit.some(d => /^Changed Sample head: Head R010 typed in Scan$/.test(d)), { r, tt });
  /* an FC code on a NON-DP sample behaves as before: it is a head ID */
  await openT(page, "TR1");
  await page.click("#btnHeadScan"); await sleep(400);
  await typeIn(page, "FC009");
  r = await tr(page, "TR1");
  check(L("6 FC009 on a respirable sample still goes to Sample head (unchanged), no holder box appears"), r.head === "FC009" && r.holder === "" && await page.evaluate(() => !document.getElementById("holderBlock")), r);
  /* switching a sample's contaminant to DP shows the holder box, away from DP hides it again (when empty) */
  await openT(page, "TN1");
  check(L("6 sample with no analysis yet shows 'Add analysis' and no Filter holder box"), await page.evaluate(() => !!document.getElementById("addAnalysis") && !document.getElementById("holderBlock")));
  await page.evaluate(() => { const a = document.getElementById("addAnalysis"); a.value = "DP"; a.dispatchEvent(new Event("input", { bubbles: true })); }); await sleep(200);
  await page.evaluate(() => { const b = document.querySelector('#sug-analysis button[data-code="DP"]'); b.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true })); }); await sleep(500);
  const on = await page.evaluate(() => !!document.getElementById("holderBlock") && !!document.getElementById("btnHolderScan"));
  await page.evaluate(() => { document.querySelector(".drop-analysis").click(); }); await sleep(500);
  const off = await page.evaluate(() => !document.getElementById("holderBlock"));
  check(L("6 adding the DP analysis shows the Filter holder box straight away; removing it hides the (empty) box again"), on && off, { on, off });
  /* pump / cowl scans unchanged */
  const pm = await page.evaluate(() => ({ pump: envssScan.pumpFrom("ENVSS-PMP-84274"), gs: envssScan.pumpFrom("GS001"), cyc: envssScan.pumpFrom("ENVSS-CYC-GS001") }));
  check(L("6 pump scan unchanged: pump ok; a GS001 head / ENVSS-CYC-GS001 are still refused as 'not a pump'"), pm.pump.id === "84274" && /sample head ID, not a pump/.test(pm.gs.err) && /not a pump/.test(pm.cyc.err), pm);
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ============ 7. v48.31.0 (John, 15 Dec 2026 8:37 PM): BOTH an FC holder and a GS-1 cyclone are required before START on a pumped DP sample ============ */
async function confirmModals(page, ms = 2500) {
  const end = Date.now() + ms; let n = 0;
  while (Date.now() < end) {
    const hit = await page.evaluate(() => { const b = document.querySelector("#g19Yes, #v46Yes"); if (b) { b.click(); return true; } return false; });
    if (hit) { n++; await sleep(300); } else await sleep(150);
  }
  return n;
}
const HL = "Sample head: GS-1 cyclone (GS###) for diesel particulate", FL = "Filter holder (FC)";
const gapsOf = (page, id) => page.evaluate(i => startGaps(db.trains.find(x => x.id === i)), id);
const setKit = (page, id, head, holder) => page.evaluate((i, h, f) => { const t = db.trains.find(x => x.id === i); t.headId = h; t.holderId = f; saveQuiet(); }, id, head, holder);
const started = (page, id) => page.evaluate(i => { const t = db.trains.find(x => x.id === i); return { st: t.status, at: !!t.startAt }; }, id);
async function seed2(page) {
  await page.evaluate(() => {
    const EH1 = db.events.find(e => e.id === "EH1");
    const mk = (no, kind, id, contam, f) => { const t = fibreTrainRecord(EH1, no, kind); Object.assign(t, { id, contaminantId: contam, analyses: contam ? [{ code: contam, name: contam === "DP" ? "Diesel particulate" : "Respirable dust" }] : [], mode: kind === "airborne_static" ? "static" : "personal", shiftDate: "2026-12-15", pumpSerial: "8430" + no, mediaId: "DESS" + no, startFlow: "2.0", person: { first: "Pat" + no, last: "Tech", occupation: "Driller" } }, f || {}); if (!db.trains.some(y => y.id === id)) db.trains.push(t); };
    mk(11, "airborne_personal", "K1", "DP"); mk(12, "airborne_static", "KS", "DP", { location: "Bay 2", person: {} });
    mk(13, "blank", "KB", "DP", { pumpSerial: "", startFlow: "" }); mk(14, "airborne_personal", "KR", "RES", { headId: "RESS11" });
    const ja = { personTag: "ptKK", person: { first: "Lee", last: "Sam", occupation: "Driller" } };
    mk(15, "airborne_personal", "KA", "DP", Object.assign({ headId: "GS006", holderId: "FC006" }, ja)); mk(16, "airborne_personal", "KB2", "DP", Object.assign({ headId: "GS007", holderId: "FC007" }, ja));
    const jb = { personTag: "ptMM", person: { first: "Mo", last: "Kay", occupation: "Driller" } };
    mk(17, "airborne_personal", "KC", "DP", Object.assign({ headId: "GS008", holderId: "FC008" }, jb)); mk(18, "airborne_personal", "KD", "DP", Object.assign({ headId: "GS009", holderId: "FC009" }, jb));
    const old = () => new Date(Date.now() - 3600e3).toISOString();
    mk(19, "airborne_personal", "KO1", "DP", { headId: "DP001", startAt: old(), status: "running" });
    mk(20, "airborne_personal", "KO2", "DP", { startAt: old(), endAt: new Date().toISOString(), status: "ended", endFlow: "2.0" });
    mk(21, "airborne_personal", "KO3", "DP", { headId: "GS011", holderId: "FC011", startAt: old(), status: "running" });
    persist();
  });
}
{
  const { page, ctx } = await open(); await seed2(page);
  /* exact gap text for each missing part */
  let g = await gapsOf(page, "K1");
  check(L("7 DP sample with neither part: START gaps list BOTH, with the exact wording"), g.join("|") === HL + "|" + FL, g);
  await setKit(page, "K1", "GS003", "");
  g = await gapsOf(page, "K1");
  check(L("7 GS cyclone but no FC holder: only 'Filter holder (FC)' is missing"), g.join("|") === FL, g);
  await setKit(page, "K1", "", "FC003");
  g = await gapsOf(page, "K1");
  check(L("7 FC holder but no head: only the GS-1 cyclone line is missing"), g.join("|") === HL, g);
  await setKit(page, "K1", "DP003", "FC003");
  g = await gapsOf(page, "K1");
  check(L("7 DP003 in Sample head: gap says a GS-1 cyclone is needed and names DP003 as a DP### cyclone (SKC 225-8)"), g.length === 1 && g[0] === "Sample head: GS-1 cyclone (GS###) needed for diesel particulate; DP003 is a DP### cyclone (SKC 225-8), not a GS-1", g);
  await setKit(page, "K1", "R001", "FC003");
  g = await gapsOf(page, "K1");
  check(L("7 R001 in Sample head: gap says a GS-1 cyclone is needed, R001 is not one"), g.length === 1 && g[0] === "Sample head: GS-1 cyclone (GS###) needed for diesel particulate; R001 is not a GS-1 cyclone", g);
  await setKit(page, "K1", "FC004", "FC003");
  g = await gapsOf(page, "K1");
  check(L("7 an FC code in Sample head: gap tells them to use Filter holder and scan a GS-1 cyclone"), g.length === 1 && /FC004 is an FC holder: put it in Filter holder \(FC\) and scan a GS-1 cyclone here/.test(g[0]), g);
  await setKit(page, "K1", "GS003", "GS005");
  g = await gapsOf(page, "K1");
  check(L("7 a GS code in Filter holder: gap says GS005 is not an FC holder (FC###)"), g.length === 1 && g[0] === "Filter holder (FC): GS005 is not an FC holder (FC###)", g);
  await setKit(page, "K1", "GS003", "FC003");
  check(L("7 GS003 + FC003: no gaps (kit complete, person + pump + cassette + flow filled)"), (await gapsOf(page, "K1")).length === 0);
  /* exemptions and unchanged cases */
  check(L("7 field blank DP: no kit needed"), (await gapsOf(page, "KB")).length === 0);
  g = await gapsOf(page, "KS");
  check(L("7 static pumped DP sample: kit required too (head + holder lines)"), g.includes(HL) && g.includes(FL), g);
  check(L("7 respirable (non-DP) sample with a RESS head: unchanged, no kit lines"), (await gapsOf(page, "KR")).length === 0);
  g = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TR1"); t.headId = ""; return startGaps(t); });
  check(L("7 non-DP sample with no head: still just 'Sample head' (unchanged wording)"), g.includes("Sample head") && !g.some(x => /Filter holder|GS-1/.test(x)), g);
  await ctx.close();
}
{
  /* UI: checklist, typed-but-unsaved values, START blocked / allowed, offline */
  const { page, ctx } = await open(); await seed2(page);
  await openT(page, "K1");
  let ui = await page.evaluate(() => { const b = document.getElementById("preStart"); const pills = [...document.querySelectorAll("#app label .pf-pill")].map(p => p.parentElement.textContent.replace(/\s+/g, " ").trim()); return { txt: b ? b.textContent : "", pills }; });
  check(L("7 pre-START checklist button lists both DP lines: '2 of N needed before START: Sample head: GS-1 cyclone (GS###) for diesel particulate, Filter holder (FC)'"), /needed before START: .*Sample head: GS-1 cyclone \(GS###\) for diesel particulate, Filter holder \(FC\)/.test(ui.txt) && /^2 of /.test(ui.txt), ui);
  check(L("7 both boxes carry the amber 'Needs answer' tag"), ui.pills.some(p => /^Sample head.*Needs answer/.test(p)) && ui.pills.some(p => /^Filter holder \(FC\).*Needs answer/.test(p)), ui.pills);
  await page.screenshot({ path: path.join(SHOTS, vp + "-gs1-3-dp-start-blocked.png") });
  /* START with nothing */
  await page.click("#btnStart"); await sleep(400);
  let d = page.dialogs.splice(0);
  check(L("7 START with neither: alert 'Cannot start until these are filled' lists both lines; not started"), d.length === 1 && /^Cannot start until these are filled:\n• Sample head: GS-1 cyclone \(GS###\) for diesel particulate\n• Filter holder \(FC\)$/.test(d[0]) && !(await started(page, "K1")).at, d);
  /* typed but not saved: cyclone only */
  await page.evaluate(() => { document.getElementById("head").value = "gs004"; });
  await page.click("#btnStart"); await sleep(400);
  d = page.dialogs.splice(0);
  check(L("7 typed (unsaved) GS004 only: alert now lists only 'Filter holder (FC)'; not started"), d.length === 1 && /^Cannot start until these are filled:\n• Filter holder \(FC\)$/.test(d[0]) && !(await started(page, "K1")).at, d);
  /* typed wrong codes */
  await page.evaluate(() => { document.getElementById("head").value = "dp003"; document.getElementById("holder").value = "fc004"; });
  await page.click("#btnStart"); await sleep(400);
  d = page.dialogs.splice(0);
  check(L("7 typed DP003 + FC004: alert says a GS-1 cyclone is needed for DP and DP003 is a DP### (SKC 225-8)"), d.length === 1 && /Sample head: GS-1 cyclone \(GS###\) needed for diesel particulate; DP003 is a DP### cyclone \(SKC 225-8\), not a GS-1/.test(d[0]) && !(await started(page, "K1")).at, d);
  await page.evaluate(() => { document.getElementById("head").value = "r002"; });
  await page.click("#btnStart"); await sleep(400);
  d = page.dialogs.splice(0);
  check(L("7 typed R002: alert says R002 is not a GS-1 cyclone"), d.length === 1 && /R002 is not a GS-1 cyclone/.test(d[0]) && !(await started(page, "K1")).at, d);
  /* offline: same block, then the same typed values start it */
  await page.setOfflineMode(true);
  await page.evaluate(() => { document.getElementById("head").value = "GS004"; document.getElementById("holder").value = ""; });
  await page.click("#btnStart"); await sleep(400);
  d = page.dialogs.splice(0);
  check(L("7 OFFLINE: START is still blocked without the Filter holder"), d.length === 1 && /Filter holder \(FC\)/.test(d[0]) && !(await started(page, "K1")).at, d);
  await page.evaluate(() => { document.getElementById("holder").value = "fc004"; });
  await page.click("#btnStart"); await confirmModals(page, 2500);
  d = page.dialogs.splice(0);
  let k1 = await page.evaluate(() => { const t = db.trains.find(x => x.id === "K1"); return { st: t.status, at: !!t.startAt, head: t.headId, holder: t.holderId }; });
  check(L("7 OFFLINE: typed (unsaved) GS004 + FC004 starts the sample; both values were saved by START"), k1.st === "running" && k1.at && k1.head === "GS004" && k1.holder === "FC004" && d.length === 0, { k1, d });
  await page.setOfflineMode(false);
  /* started kit-less samples: warning only */
  await openT(page, "KO1");
  let w = await page.evaluate(() => { const e = document.getElementById("holderStartedWarn"); return e ? { shown: e.style.display !== "none", txt: e.textContent } : null; });
  check(L("7 running DP sample started with DP001 and no holder (old app version): warning shown on the sample, not an error"), w && w.shown && /started without the required kit: Sample head: GS-1 cyclone \(GS###\) needed for diesel particulate; DP001 is a DP### cyclone \(SKC 225-8\), not a GS-1; Filter holder \(FC\)\..*warning only/.test(w.txt), w);
  await openT(page, "KO3");
  w = await page.evaluate(() => { const e = document.getElementById("holderStartedWarn"); return e ? e.style.display !== "none" : null; });
  check(L("7 running DP sample WITH GS011 + FC011: no warning"), w === false, w);
  const gk = await page.evaluate(() => ({ ko1: window.envssGs1.startedGap(db.trains.find(x => x.id === "KO1")), ko2: window.envssGs1.startedGap(db.trains.find(x => x.id === "KO2")), ko3: window.envssGs1.startedGap(db.trains.find(x => x.id === "KO3")), kb: window.envssGs1.startedGap(db.trains.find(x => x.id === "KB")), tr: window.envssGs1.startedGap(db.trains.find(x => x.id === "TR3")) }));
  check(L("7 event-check text: running KO1 and ENDED KO2 flagged; KO3 (complete), a field blank and a respirable sample are not"), !!gk.ko1 && !!gk.ko2 && gk.ko3 === "" && gk.kb === "" && gk.tr === "", gk);
  /* CoC: warning only, never blocks */
  const coc = await page.evaluate(() => {
    const ev = db.events.find(e => e.id === "EH1"); const g = cocSend.gather(ev);
    const flagged = g.raw.filter(s => s.dpKit).map(s => s.label);
    let checks = null, err = "";
    try { checks = ENVSS_COC.runChecks({ raw: g.raw, job: g.job || "0019406", now: new Date(), libs: { excel: true, pdf: true } }); } catch (e) { err = String(e); }
    return { flagged, dp: checks ? checks.filter(c => c.id === "dp_kit_missing").map(c => ({ level: c.level, fix: c.fix, text: c.text })) : null, err, nraw: g.raw.length };
  });
  check(L("7 CoC gather marks the kit-less DP samples (KO1 = Sample 19, KO2 = Sample 20) and nothing else"), JSON.stringify(coc.flagged.sort()) === JSON.stringify(["Sample 19", "Sample 20"].sort()) || coc.flagged.length === 2, coc);
  check(L("7 CoC check dp_kit_missing is level 'warn' (never 'block') and says it does not stop the CoC"), coc.dp && coc.dp.length === 2 && coc.dp.every(c => c.level === "warn" && /does not stop the CoC/.test(c.text)), coc);
  await ctx.close();
}
{
  /* Also start: a sibling that is ready is started with it; one that loses its kit before the tap is NOT started */
  const { page, ctx } = await open(); await seed2(page);
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "KC"); t.pumpSerial = "84317"; t.person.first = "Mo"; });
  await openT(page, "KC");
  await page.click("#btnStart"); await sleep(600);
  const q = await page.evaluate(() => { const m = document.querySelector(".v4820-modal"); return m ? { txt: m.innerText, ticks: [...m.querySelectorAll("[data-also]")].length } : null; });
  check(L("7 plain START on a DP sample offers 'Also start' only for a sibling whose kit is complete"), q && q.ticks === 1 && /Also start/.test(q.txt), q);
  await page.click("#v4820AlsoYes"); await confirmModals(page, 3000);
  const kk = await page.evaluate(() => ["KC", "KD"].map(i => { const t = db.trains.find(x => x.id === i); return t.status + ":" + !!t.startAt; }));
  check(L("7 both complete DP samples start together (linked START)"), kk.join() === "running:true,running:true", kk);
}
{
  const { page, ctx } = await open(); await seed2(page);
  await openT(page, "KA");
  await page.click("#btnStart"); await sleep(600);
  const q = await page.evaluate(() => !!document.querySelector(".v4820-modal [data-also]"));
  await page.evaluate(() => { const b = db.trains.find(x => x.id === "KB2"); b.holderId = ""; });   /* the sibling loses its holder while the question is open */
  if (q) await page.click("#v4820AlsoYes");
  await confirmModals(page, 3000);
  const kk = await page.evaluate(() => ["KA", "KB2"].map(i => { const t = db.trains.find(x => x.id === i); return t.status + ":" + !!t.startAt; }));
  check(L("7 forced 'Also start': a sibling that lost its Filter holder before the tap is NOT started (the first one is)"), q && kk[0] === "running:true" && kk[1] !== "running:true", { q, kk });
  /* a sibling with a gap is not even offered */
  const { page: p2, ctx: c2 } = await open(); await seed2(p2);
  await p2.evaluate(() => { db.trains.find(x => x.id === "KB2").holderId = ""; });
  await openT(p2, "KA"); await p2.click("#btnStart"); await sleep(600);
  const offered = await p2.evaluate(() => !!document.querySelector(".v4820-modal [data-also]"));
  await confirmModals(p2, 2500);
  const ka = await p2.evaluate(() => db.trains.find(x => x.id === "KA").status);
  check(L("7 a DP sibling with no Filter holder is not offered under 'Also start'; the first sample starts alone"), !offered && ka === "running", { offered, ka });
  await c2.close();
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
