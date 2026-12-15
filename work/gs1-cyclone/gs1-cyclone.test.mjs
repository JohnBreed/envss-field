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
const warns = page => page.evaluate(() => document.querySelectorAll("#app .pump-warn, #app .clash-warn, #app .scn-warn, #scanModal .scn-warn").length);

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
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
