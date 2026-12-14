/* Pump scan + cassette / cowl scan on sample rows (feat/head-scan, v48.27.0, 14 Dec 2026).
   Pump: Scan button beside Pump serial on pumped samples (hygiene airborne personal / static, AFM pump samples; not blanks / passive / noise), "Scan pump" mode,
   bare serial or ENVSS-PMP QR, refusals, running-pump warning with OK, audit. Cassette: Scan beside Cassette / filter / tube on hygiene airborne samples and field blanks,
   Scan beside the AFM Cowl number (DU scan kept), duplicate warning, refusals, audit. Home Scan pump flow unchanged.
   Usage: ROOT=<worktree> node work/head-scan/pump-cassette.test.mjs [chromebook]   (Supabase mocked; no production calls) */
import fs from "fs"; import path from "path"; import os from "os";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const SHOTS = process.env.SHOTS || "/workspace/head-scan/shots";
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 900) : "")); }
const NOW = new Date().toISOString();
const PNG = path.join(os.tmpdir(), "pump-cassette-1x1.png");
fs.writeFileSync(PNG, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const P1 = FX.projects[0], P2 = FX.projects[1];
function store() {
  const proj = new Map([P1, P2].map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }]));
  return { envss_projects: proj, envss_events: new Map(), envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(), v_field_afm_events: new Map(), v_field_afm_samples: new Map() };
}
const INIT = function () {
  window.__bd = { value: "" };
  window.BarcodeDetector = class { static async getSupportedFormats() { return ["qr_code", "code_128", "data_matrix"]; } constructor() {} async detect() { window.__bd.calls = (window.__bd.calls || 0) + 1; return window.__bd.value ? [{ rawValue: window.__bd.value, format: "qr_code" }] : []; } };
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
async function open() {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.accept = false;
  page.on("dialog", async dl => { page.dialogs.push(dl.message()); if (page.accept) await dl.accept(); else await dl.dismiss().catch(() => {}); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  await page.evaluateOnNewDocument(INIT);
  mockSupabase(page, store(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.goto(url + "/field.html", { waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(() => { try { window.pullActivity = async function () {}; } catch (e) {} });
  await page.evaluate(seed, { P1: P1.id });
  await sleep(150);
  return { page, ctx };
}
/* EH1 hygiene: TH1 personal planned (no pump); TH2 personal RUNNING pump 84274; TH3 static planned; TH4 personal planned;
   TBL field blank (media IESS90); TNO noise; TPA passive; TEN personal ENDED pump 55001.
   TH5 planned with media IESS50; TH6 ended with media IESS60.  EA AFM: TA0 blank, TA1 running pump 84279 cowl 13917, TA2 planned cowl 13918. */
function seed(x) {
  const ev = (id, code, date, extra) => Object.assign({ id, projectId: x.P1, type: "hygiene", stage: "planned", date, code, multiDay: false, notes: "", uploadReady: false, operators: [], protocol: "background", taskDesc: "", tat: "next_0700", rotameter: "", podioLinked: false, podioUnplanned: false }, extra || {});
  const EH1 = ev("EH1", "0019406-HYG-001", "2026-12-12"), EA = ev("EA", "0019406-AFM-001", "2026-12-12", { type: "fibre" });
  [EH1, EA].forEach(e => { if (!db.events.some(y => y.id === e.id)) db.events.push(e); });
  const run = () => new Date(Date.now() - 1800e3).toISOString();
  const mk = (e, no, kind, id, f) => { const t = fibreTrainRecord(e, no, kind); Object.assign(t, { id, contaminantId: kind.startsWith("noise") ? "NOISE" : "RES", mode: kind === "airborne_static" ? "static" : "personal", headId: "", mediaId: "" }, f || {}); if (!db.trains.some(y => y.id === id)) db.trains.push(t); return t; };
  mk(EH1, 1, "airborne_personal", "TH1");
  mk(EH1, 2, "airborne_personal", "TH2", { startAt: run(), status: "running", pumpSerial: "84274", startFlow: "2.2", shiftDate: "2026-12-12" });
  mk(EH1, 3, "airborne_static", "TH3"); mk(EH1, 4, "airborne_personal", "TH4");
  mk(EH1, 5, "blank", "TBL", { mediaId: "IESS90" }); mk(EH1, 6, "noise_personal", "TNO"); mk(EH1, 7, "airborne_passive", "TPA");
  mk(EH1, 8, "airborne_personal", "TEN", { startAt: "2026-12-12T00:00:00.000Z", endAt: "2026-12-12T06:00:00.000Z", endFlow: "2.2", startFlow: "2.2", status: "ended", pumpSerial: "55001", shiftDate: "2026-12-12" });
  mk(EH1, 9, "airborne_personal", "TH5", { mediaId: "IESS50" });
  mk(EH1, 10, "airborne_personal", "TH6", { mediaId: "IESS60", startAt: "2026-12-12T00:00:00.000Z", endAt: "2026-12-12T06:00:00.000Z", status: "ended", pumpSerial: "55002", shiftDate: "2026-12-12" });
  const ta0 = fibreTrainRecord(EA, 0, "blank"); ta0.id = "TA0"; ta0.cowlNo = "11111"; ta0.mediaId = "11111";
  const ta1 = fibreTrainRecord(EA, 1, "fibre_static"); ta1.id = "TA1"; Object.assign(ta1, { pumpSerial: "84279", cowlNo: "13917", mediaId: "13917", startAt: run(), status: "running", shiftDate: "2026-12-12" });
  const ta2 = fibreTrainRecord(EA, 2, "fibre_static"); ta2.id = "TA2"; Object.assign(ta2, { cowlNo: "13918", mediaId: "13918", shiftDate: "2026-12-12" });
  [ta0, ta1, ta2].forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); });
  persist();
}
const where = page => page.evaluate(() => ({ page: view.page, trainId: view.trainId || "", modal: !!document.getElementById("scanModal") }));
const tracks = page => page.evaluate(() => (window.__streams || []).map(s => s.getTracks().map(t => t.readyState)).flat());
const rec = (page, id) => page.evaluate(i => { const t = db.trains.find(x => x.id === i); return { pump: t.pumpSerial || "", media: t.mediaId || "", cowl: t.cowlNo || "", head: t.headId || "", du: t.duSerial || "",
  pumpIn: (document.getElementById("pump") || {}).value, mediaIn: (document.getElementById("media") || {}).value, cowlIn: (document.getElementById("cowlNo") || {}).value,
  aPump: (t.audit || []).filter(a => a.action === "Changed Pump serial").map(a => a.detail), aMedia: (t.audit || []).filter(a => a.action === "Changed Cassette / filter / tube").map(a => a.detail), aCowl: (t.audit || []).filter(a => a.action === "Changed Cowl").map(a => a.detail) }; }, id);
async function typeIn(page, v) { await page.evaluate(() => { const i = document.getElementById("scnManual"); i.value = ""; }); await page.type("#scnManual", v); await page.click("#scnLookup"); await sleep(350); }
const noteOf = (page, id) => page.evaluate(i => (document.getElementById(i) || {}).innerText || "", id);
async function openSample(page, id) { await page.evaluate(i => { if (window.envssScan) envssScan.close(); openTrain(i); }, id); await sleep(300); }
async function openScanTyped(page, btn) { await page.click(btn); await sleep(350); await page.evaluate(() => envssScan.stopCam()); }
const L = s => vp + ": " + s;

/* ---------- PUMP ---------- */
{
  const { page, ctx } = await open();
  const probe = async id => { await openSample(page, id); return page.evaluate(() => { const b = document.getElementById("btnPumpScan"), p = document.getElementById("pump"); if (!b) return { btn: false, pump: !!p }; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { btn: true, pump: !!p, text: b.textContent, vis: r.width > 40 && r.height > 20 && r.top >= 0 && r.bottom <= innerHeight, beside: !!(p && b.parentElement.contains(p)), n: document.querySelectorAll("#btnPumpScan").length }; }); };
  let b = await probe("TH1");
  check(L("P1 hygiene airborne personal sample: Scan button beside Pump serial"), b.btn && b.pump && b.text === "Scan" && b.vis && b.beside && b.n === 1, b);
  await page.screenshot({ path: path.join(SHOTS, vp + "-pump-1-sample-scan-button.png") });
  b = await probe("TH3"); check(L("P1 hygiene static airborne sample shows the pump Scan button"), b.btn && b.beside, b);
  b = await probe("TH2"); check(L("P1 running hygiene sample shows the pump Scan button"), b.btn, b);
  b = await probe("TA2"); check(L("P1 AFM pump sample shows the pump Scan button beside Pump serial"), b.btn && b.beside, b);
  b = await probe("TBL"); check(L("P1 hygiene field blank: no pump Scan button"), !b.btn, b);
  b = await probe("TA0"); check(L("P1 AFM field blank: no pump Scan button"), !b.btn, b);
  b = await probe("TNO"); check(L("P1 noise sample: no pump Scan button"), !b.btn, b);
  b = await probe("TPA"); check(L("P1 passive badge: no pump Scan button"), !b.btn, b);
  await openSample(page, "TH1");
  check(L("P1 still exactly one pump Scan button after re-render"), await page.evaluate(() => { render(); return document.querySelectorAll("#btnPumpScan").length === 1; }));
  check(L("P no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
{
  const { page, ctx } = await open();
  await openSample(page, "TH1");
  await page.click("#btnPumpScan"); await sleep(500);
  const m = await page.evaluate(() => ({ title: (document.querySelector("#scanModal h3") || {}).textContent, mode: envssScan.state().mode, active: envssScan.state().active, chips: document.querySelectorAll("#scanModal [data-scn-kind]").length, gum: window.__gum }));
  check(L("P2 pump Scan opens the single-purpose 'Scan pump' live viewfinder (rear camera, no chips)"), m.mode === "pump" && m.title === "Scan pump" && m.active && m.chips === 0 && m.gum.video.facingMode.ideal === "environment", m);
  await page.evaluate(() => { window.__bd.value = "84293"; }); await sleep(800);
  let r = await rec(page, "TH1"); let t = await tracks(page);
  check(L("P2 live scan 84293 saved on the sample and in the input, camera stopped, modal closed"), r.pump === "84293" && r.pumpIn === "84293" && !(await where(page)).modal && t.every(s => s === "ended"), { r, t });
  check(L("P2 audit 'Changed Pump serial': Pump 84293 scanned in Scan"), r.aPump.length === 1 && /^Pump 84293 scanned in Scan/.test(r.aPump[0]), r.aPump);
  await page.screenshot({ path: path.join(SHOTS, vp + "-pump-2-scanned-result.png") });
  await page.evaluate(() => { window.__bd.value = ""; });
  /* ENVSS-PMP QR, live */
  await page.click("#btnPumpScan"); await sleep(450);
  await page.evaluate(() => { window.__bd.value = "https://eq.envss.com.au/ENVSS-PMP-92530"; }); await sleep(800);
  r = await rec(page, "TH1");
  check(L("P2 live QR https://eq.envss.com.au/ENVSS-PMP-92530 fills the bare serial 92530, audited with the asset code"), r.pump === "92530" && r.pumpIn === "92530" && r.aPump.some(d => /^Pump 92530 scanned in Scan \(from ENVSS-PMP-92530\); was 84293/.test(d)), r);
  await page.evaluate(() => { window.__bd.value = ""; });
  /* typed lower-case + spaces, bare asset code, legacy prefix */
  for (const [v, want] of [[" a038169 ", "A038169"], ["ENVSS-PMP-84224", "84224"], ["ENVSS:PUMP:84279", "84279"]]) {
    await openScanTyped(page, "#btnPumpScan"); await typeIn(page, v);
    r = await rec(page, "TH1");
    check(L("P2 typed '" + v + "' -> " + want + ", audited as typed"), r.pump === want && r.aPump.some(d => d.indexOf("Pump " + want + " typed in Scan") === 0), r);
  }
  /* photo fallback */
  await page.click("#btnPumpScan"); await sleep(300);
  await page.evaluate(() => { envssScan.stopCam(); window.__bd.value = "85030"; });
  const fh = await page.$("#scnPhoto"); await fh.uploadFile(PNG); await sleep(700);
  r = await rec(page, "TH1");
  check(L("P2 Scan from photo reads 85030 and saves it"), r.pump === "85030" && !(await where(page)).modal, r);
  await page.evaluate(() => { window.__bd.value = ""; });
  /* refusals */
  await page.evaluate(() => { db.trains.find(x => x.id === "TH1").pumpSerial = "KEEP9"; persist(); openTrain("TH1"); }); await sleep(300);
  const before = (await rec(page, "TH1")).aPump.length;
  const refuse = [["R001", /sample head ID/], ["IESS01", /cassette ID|sample head/], ["PESS34", /cassette ID/], ["DU962561", /cassette DU serial/], ["ENVSS-CYC-R001", /Cyclone, not a pump/], ["ENVSS-ROT-23555271", /Rotameter, not a pump/], ["ENVSS-IOM-I003", /not a pump/], ["ENVSS-DST-00123", /Dust Monitor, not a pump/], ["3338", /rotameter serial/], ["SCC110-1", /cyclone serial/]];
  for (const [code, re] of refuse) {
    await page.evaluate(() => { envssScan.close(); envssScan.openPump(db.trains.find(x => x.id === "TH1"), document.getElementById("pump")); envssScan.stopCam(); }); await sleep(200);
    await typeIn(page, code);
    const n = await noteOf(page, "scnPumpNote"), rr = await rec(page, "TH1"), md = (await where(page)).modal;
    check(L("P3 " + code + " refused with a message; pump stays KEEP9; no audit; modal stays open"), re.test(n) && /Not filled in/.test(n) && rr.pump === "KEEP9" && rr.pumpIn === "KEEP9" && rr.aPump.length === before && md, { n, rr, md });
    if (code === "ENVSS-CYC-R001") await page.screenshot({ path: path.join(SHOTS, vp + "-pump-3-refused-cyclone.png") });
  }
  await page.evaluate(() => envssScan.close());
  /* unknown serial kept as entered, noted in audit */
  await openScanTyped(page, "#btnPumpScan"); await typeIn(page, "HIRE-77");
  r = await rec(page, "TH1");
  check(L("P3 unknown / hire pump serial HIRE-77 kept as entered and audited as not in the pump list"), r.pump === "HIRE-77" && r.aPump.some(d => /not in the pump list/.test(d)), r);
  /* manual typing still works */
  await page.evaluate(() => { const i = document.getElementById("pump"); i.value = "84274"; i.dispatchEvent(new Event("input", { bubbles: true })); collectTrain(db.trains.find(x => x.id === "TH1")); });
  check(L("P3 typing directly in Pump serial still works"), (await rec(page, "TH1")).pump === "84274");
  check(L("P no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
{
  /* AFM pump row */
  const { page, ctx } = await open();
  await openSample(page, "TA2");
  await openScanTyped(page, "#btnPumpScan"); await typeIn(page, "ENVSS-PMP-84224");
  const r = await rec(page, "TA2");
  check(L("P4 AFM sample row: typed ENVSS-PMP-84224 fills bare 84224, audited"), r.pump === "84224" && r.aPump.some(d => /from ENVSS-PMP-84224/.test(d)), r);
  await ctx.close();
}
{
  /* duplicate running pump */
  const { page, ctx } = await open();
  page.accept = false;
  await openSample(page, "TH1"); await openScanTyped(page, "#btnPumpScan"); await typeIn(page, "84274");   /* running on TH2 */
  let r = await rec(page, "TH1");
  check(L("P5 pump already running on another sample in the event -> confirm names it; Cancel keeps the field"), page.dialogs.length === 1 && /Pump 84274 is already on .*running, not stopped/.test(page.dialogs[0]) && r.pump === "" && r.aPump.length === 0, { d: page.dialogs, r });
  check(L("P5 cancelled: Not saved note, modal stays open"), /Not saved/.test(await noteOf(page, "scnPumpNote")) && (await where(page)).modal);
  await page.screenshot({ path: path.join(SHOTS, vp + "-pump-4-running-warning-cancelled.png") });
  page.accept = true; page.dialogs.length = 0;
  await openSample(page, "TH1"); await openScanTyped(page, "#btnPumpScan"); await typeIn(page, "84274");
  r = await rec(page, "TH1");
  check(L("P5 OK overrides: pump saved, audit says already running on the other sample, confirmed"), page.dialogs.length === 1 && r.pump === "84274" && r.aPump.some(d => /already running on .*confirmed/.test(d)), { d: page.dialogs, r });
  page.accept = false; page.dialogs.length = 0;
  await openSample(page, "TH4"); await openScanTyped(page, "#btnPumpScan"); await typeIn(page, "55001");   /* on ENDED TEN */
  r = await rec(page, "TH4");
  check(L("P5 pump on a stopped/ended sample only -> no warning"), page.dialogs.length === 0 && r.pump === "55001", { d: page.dialogs, r });
  await openSample(page, "TH3"); await openScanTyped(page, "#btnPumpScan"); await typeIn(page, "84279");   /* running AFM pump in another event */
  r = await rec(page, "TH3");
  check(L("P5 pump running in a different event -> no warning (scope is the same event)"), page.dialogs.length === 0 && r.pump === "84279", { d: page.dialogs, r });
  check(L("P no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
{
  /* home Scan pump flow unchanged */
  const { page, ctx } = await open();
  await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(250);
  await page.click("#btnScanHome"); await sleep(350);
  await page.evaluate(() => envssScan.stopCam());
  await page.click("[data-scn-kind='pump']"); await typeIn(page, "84274");
  let w = await where(page);
  check(L("P6 home Scan (Pump chip) 84274 still opens the running sample TH2"), w.page === "train" && w.trainId === "TH2" && !w.modal, w);
  await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(250);
  await typeIn(page, "ENVSS-PMP-84274");
  const c = await page.evaluate(() => ({ card: (document.getElementById("scnAsset") || {}).dataset && document.getElementById("scnAsset").dataset.asset }));
  check(L("P6 home ENVSS-PMP-84274 still shows the equipment card"), c.card === "ENVSS-PMP-84274", c);
  await page.click("#scnEqFind"); await sleep(300); w = await where(page);
  check(L("P6 'Find in field samples' still looks up pump 84274 -> TH2"), w.page === "train" && w.trainId === "TH2", w);
  check(L("P no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- CASSETTE / COWL ---------- */
{
  const { page, ctx } = await open();
  const probe = async id => { await openSample(page, id); return page.evaluate(() => { const m = document.getElementById("btnMediaScan"), c = document.getElementById("btnCowlScan"), mi = document.getElementById("media"), ci = document.getElementById("cowlNo"); const b = m || c; const f = m ? mi : ci; if (!b) return { btn: false, media: !!mi, cowl: !!ci }; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { btn: true, kind: m ? "media" : "cowl", text: b.textContent, vis: r.width > 40 && r.height > 20 && r.top >= 0 && r.bottom <= innerHeight, beside: !!(f && b.parentElement.contains(f)), n: document.querySelectorAll("#btnMediaScan, #btnCowlScan").length, du: !!document.getElementById("btnDuScan") }; }); };
  let b = await probe("TH1");
  check(L("C1 hygiene airborne personal sample: Scan button beside Cassette / filter / tube"), b.btn && b.kind === "media" && b.text === "Scan" && b.vis && b.beside && b.n === 1, b);
  await page.screenshot({ path: path.join(SHOTS, vp + "-cassette-1-sample-scan-button.png") });
  b = await probe("TH3"); check(L("C1 hygiene static sample shows the cassette Scan button"), b.btn && b.beside, b);
  b = await probe("TBL"); check(L("C1 hygiene field blank shows the cassette Scan button beside Cassette / filter / tube"), b.btn && b.kind === "media" && b.beside, b);
  await page.screenshot({ path: path.join(SHOTS, vp + "-cassette-2-blank-scan-button.png") });
  b = await probe("TNO"); check(L("C1 noise sample: no cassette Scan button"), !b.btn, b);
  b = await probe("TPA"); check(L("C1 passive badge: no cassette Scan button"), !b.btn, b);
  b = await probe("TA2"); check(L("C1 AFM pump sample: Scan button beside Cowl number, existing DU Scan kept"), b.btn && b.kind === "cowl" && b.beside && b.du, b);
  b = await probe("TA0"); check(L("C1 AFM field blank (cowl only): Scan button beside Cowl number"), b.btn && b.kind === "cowl" && b.beside, b);
  await openSample(page, "TH1");
  check(L("C1 still exactly one cassette Scan button after re-render"), await page.evaluate(() => { render(); return document.querySelectorAll("#btnMediaScan").length === 1; }));
  check(L("C no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
{
  const { page, ctx } = await open();
  await openSample(page, "TH1");
  await page.click("#btnMediaScan"); await sleep(500);
  const m = await page.evaluate(() => ({ title: (document.querySelector("#scanModal h3") || {}).textContent, mode: envssScan.state().mode, active: envssScan.state().active, chips: document.querySelectorAll("#scanModal [data-scn-kind]").length }));
  check(L("C2 cassette Scan opens the single-purpose live viewfinder"), m.mode === "media" && /cassette/i.test(m.title) && m.active && m.chips === 0, m);
  await page.evaluate(() => { window.__bd.value = "pess34"; }); await sleep(800);
  let r = await rec(page, "TH1"); let t = await tracks(page);
  check(L("C2 live scan 'pess34' -> PESS34 saved in mediaId and the input, camera stopped, modal closed"), r.media === "PESS34" && r.mediaIn === "PESS34" && !(await where(page)).modal && t.every(s => s === "ended"), { r, t });
  check(L("C2 audit 'Changed Cassette / filter / tube': Cassette PESS34 scanned in Scan"), r.aMedia.length === 1 && /^Cassette PESS34 scanned in Scan/.test(r.aMedia[0]), r.aMedia);
  await page.screenshot({ path: path.join(SHOTS, vp + "-cassette-3-scanned-result.png") });
  await page.evaluate(() => { window.__bd.value = ""; });
  for (const [v, want] of [[" ress 132 ", "RESS132"], ["DESS11", "DESS11"], ["essdp13", "ESSDP13"], ["0123", "0123"]]) {
    await openScanTyped(page, "#btnMediaScan"); await typeIn(page, v);
    r = await rec(page, "TH1");
    check(L("C2 typed '" + v + "' -> " + want), r.media === want, r);
  }
  check(L("C2 typed cassette audited as typed, with the previous value"), r.aMedia.some(d => /^Cassette 0123 typed in Scan; was ESSDP13/.test(d)), r.aMedia);
  /* photo fallback */
  await page.click("#btnMediaScan"); await sleep(300);
  await page.evaluate(() => { envssScan.stopCam(); window.__bd.value = "IESS77"; });
  const fh = await page.$("#scnPhoto"); await fh.uploadFile(PNG); await sleep(700);
  r = await rec(page, "TH1");
  check(L("C2 Scan from photo reads IESS77 and saves it"), r.media === "IESS77" && !(await where(page)).modal, r);
  await page.evaluate(() => { window.__bd.value = ""; });
  /* refusals */
  await page.evaluate(() => { db.trains.find(x => x.id === "TH1").mediaId = "KEEP-M"; persist(); openTrain("TH1"); }); await sleep(300);
  const before = (await rec(page, "TH1")).aMedia.length;
  for (const [code, re] of [["84274", /pump serial/], ["R001", /sample head ID/], ["FC001", /sample head ID/], ["DP001", /sample head ID/], ["3338", /rotameter serial/], ["ENVSS-PMP-84274", /Sampling Pump label, not a cassette/], ["ENVSS-CYC-R001", /Cyclone label, not a cassette/], ["ENVSS-ROT-3338", /Rotameter label/]]) {
    await page.evaluate(() => { envssScan.close(); envssScan.openMedia(db.trains.find(x => x.id === "TH1"), document.getElementById("media")); envssScan.stopCam(); }); await sleep(200);
    await typeIn(page, code);
    const n = await noteOf(page, "scnMediaNote"), rr = await rec(page, "TH1"), md = (await where(page)).modal;
    check(L("C3 " + code + " refused with a message; cassette stays KEEP-M; no audit; modal stays open"), re.test(n) && /Not filled in/.test(n) && rr.media === "KEEP-M" && rr.aMedia.length === before && md, { n, rr, md });
  }
  await page.evaluate(() => envssScan.close());
  /* blank: cassette scan works */
  await openSample(page, "TBL"); await openScanTyped(page, "#btnMediaScan"); await typeIn(page, "IESS91");
  r = await rec(page, "TBL");
  check(L("C2 field blank: typed IESS91 saved on the blank, audited"), r.media === "IESS91" && r.aMedia.some(d => /^Cassette IESS91 typed in Scan; was IESS90/.test(d)), r);
  check(L("C no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
{
  /* duplicate cassette in event */
  const { page, ctx } = await open();
  page.accept = false;
  await openSample(page, "TH1"); await openScanTyped(page, "#btnMediaScan"); await typeIn(page, "iess50");   /* on TH5 */
  let r = await rec(page, "TH1");
  check(L("C4 cassette already on another sample in the event -> confirm; Cancel keeps the field"), page.dialogs.length === 1 && /Cassette \/ filter \/ tube IESS50 is already on/.test(page.dialogs[0]) && r.media === "" && r.aMedia.length === 0, { d: page.dialogs, r });
  page.accept = true; page.dialogs.length = 0;
  await openSample(page, "TH1"); await openScanTyped(page, "#btnMediaScan"); await typeIn(page, "IESS50");
  r = await rec(page, "TH1");
  check(L("C4 OK overrides: saved, audit notes already on another sample, confirmed"), page.dialogs.length === 1 && r.media === "IESS50" && r.aMedia.some(d => /already on .*confirmed/.test(d)), { d: page.dialogs, r });
  page.accept = false; page.dialogs.length = 0;
  await openSample(page, "TH4"); await openScanTyped(page, "#btnMediaScan"); await typeIn(page, "IESS60");   /* on ended TH6: cassettes are single use, so still warn */
  r = await rec(page, "TH4");
  check(L("C4 cassette on an ended sample in the same event still warns (single-use cassette)"), page.dialogs.length === 1 && r.media === "", { d: page.dialogs, r });
  page.dialogs.length = 0;
  await openSample(page, "TBL"); await openScanTyped(page, "#btnMediaScan"); await typeIn(page, "IESS50");
  check(L("C4 field blank scanning a cassette used on another sample in the event warns"), page.dialogs.length === 1, page.dialogs);
  await page.evaluate(() => envssScan.close());
  check(L("C no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
{
  /* AFM cowl scan */
  const { page, ctx } = await open();
  await openSample(page, "TA2");
  await page.click("#btnCowlScan"); await sleep(500);
  const m = await page.evaluate(() => ({ title: (document.querySelector("#scanModal h3") || {}).textContent, mode: envssScan.state().mode }));
  check(L("C5 AFM cowl Scan opens the single-purpose 'Scan cowl number' viewfinder"), m.mode === "cowl" && m.title === "Scan cowl number", m);
  await page.evaluate(() => envssScan.stopCam());
  await typeIn(page, "13920");
  let r = await rec(page, "TA2");
  check(L("C5 typed cowl 13920 saved to cowlNo and mediaId, input updated, audited 'Changed Cowl'"), r.cowl === "13920" && r.media === "13920" && r.cowlIn === "13920" && r.aCowl.some(d => /^Cowl 13920 typed in Scan; was 13918/.test(d)), r);
  await page.screenshot({ path: path.join(SHOTS, vp + "-cowl-1-afm-scanned-result.png") });
  page.accept = false; page.dialogs.length = 0;
  await openSample(page, "TA2"); await openScanTyped(page, "#btnCowlScan"); await typeIn(page, "13917");   /* on TA1 */
  r = await rec(page, "TA2");
  check(L("C5 cowl already on another sample in the event -> confirm; Cancel keeps 13920"), page.dialogs.length === 1 && /Cowl 13917 is already on .*needs its own cowl/.test(page.dialogs[0]) && r.cowl === "13920", { d: page.dialogs, r });
  page.accept = true; page.dialogs.length = 0;
  await openSample(page, "TA2"); await openScanTyped(page, "#btnCowlScan"); await typeIn(page, "11111");   /* on the field blank TA0 */
  r = await rec(page, "TA2");
  check(L("C5 cowl on the field blank also warns; OK overrides and audits the confirmation"), page.dialogs.length === 1 && r.cowl === "11111" && r.aCowl.some(d => /already on another sample in this event, confirmed/.test(d)), { d: page.dialogs, r });
  page.accept = false;
  for (const [code, re] of [["1391", /not a 5-digit cowl/], ["DU962561", /DU serial/], ["1064817", /not a 5-digit cowl/], ["ENVSS-PMP-84274", /Sampling Pump label/]]) {
    await page.evaluate(() => { envssScan.close(); envssScan.openCowl(db.trains.find(x => x.id === "TA2"), document.getElementById("cowlNo")); envssScan.stopCam(); }); await sleep(200);
    await typeIn(page, code);
    const n = await noteOf(page, "scnCowlNote"), rr = await rec(page, "TA2");
    check(L("C5 " + code + " refused on the cowl scan; cowl stays 11111"), re.test(n) && rr.cowl === "11111", { n, rr });
  }
  await page.evaluate(() => envssScan.close());
  /* existing DU scan still works */
  await openSample(page, "TA2");
  await page.click("#btnDuScan"); await sleep(400);
  const dm = await page.evaluate(() => ({ mode: envssScan.state().mode, title: (document.querySelector("#scanModal h3") || {}).textContent }));
  await page.evaluate(() => envssScan.stopCam()); await typeIn(page, "DU970002");
  r = await rec(page, "TA2");
  check(L("C6 existing AFM 'Scan cassette DU serial' button still works (DU970002 saved)"), dm.mode === "row" && /DU serial/.test(dm.title) && r.du === "DU970002", { dm, r });
  /* live scan of a cowl */
  await openSample(page, "TA2"); await page.click("#btnCowlScan"); await sleep(450);
  await page.evaluate(() => { window.__bd.value = "13925"; }); await sleep(800);
  r = await rec(page, "TA2");
  check(L("C5 live scan of cowl 13925 saved"), r.cowl === "13925" && !(await where(page)).modal, r);
  await page.evaluate(() => { window.__bd.value = ""; });
  check(L("C no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
