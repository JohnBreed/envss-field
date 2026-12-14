/* Sampling head scan (feat/head-scan, v48.27.0, 14 Dec 2026): Scan button beside Sample head on hygiene airborne samples (not blank / noise / passive / AFM),
   bare head IDs + ENVSS-CYC / IOM / FCH fleet QR codes (mapped to the head ID, unmappable codes refused), duplicate-head warning with override,
   audit "Changed Sample head ... scanned/typed in Scan", home Scan lookup by headId and assign-to-sample. Cassette (mediaId) scanning was added later the same day (see pump-cassette.test.mjs).
   Usage: ROOT=<worktree> node work/head-scan/head-scan.test.mjs [chromebook|chromebook1920]   (Supabase mocked; no production calls) */
import fs from "fs"; import path from "path"; import os from "os";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const SHOTS = process.env.SHOTS || path.join(HERE, "shots");
fs.mkdirSync(SHOTS, { recursive: true });
const VPS = Object.assign({}, VIEWPORTS, { chromebook1920: { viewport: { width: 1920, height: 869, deviceScaleFactor: 1, isMobile: false, hasTouch: true }, ua: VIEWPORTS.chromebook.ua } });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 900) : "")); }
const NOW = new Date().toISOString();
const PNG = path.join(os.tmpdir(), "head-scan-test-1x1.png");
fs.writeFileSync(PNG, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const P1 = FX.projects[0], P2 = FX.projects[1];
function store() {
  const proj = new Map([P1, P2].map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }]));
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
const vps = process.argv[2] ? [process.argv[2]] : ["chromebook"];
async function open(vp, opts) {
  opts = opts || {};
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.accept = false;
  page.on("dialog", async dl => { page.dialogs.push(dl.message()); if (page.accept) await dl.accept(); else await dl.dismiss().catch(() => {}); });
  await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
  if (opts.noCam) await page.evaluateOnNewDocument("window.__noCam = true; try { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); } catch (e) {}");
  await page.evaluateOnNewDocument(INIT);
  mockSupabase(page, store(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.goto(url + "/field.html", { waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(() => { try { window.pullActivity = async function () {}; } catch (e) {} });
  await page.evaluate(seed, { P1: P1.id, P2: P2.id });
  await sleep(150);
  return { page, ctx };
}
/* EH1 (P1 hygiene, open, 12 Dec): TH1 personal planned no head; TH2 personal RUNNING head R001; TH3 static planned head I001; TH4 personal planned no head;
   TBL field blank; TNO noise; TPA passive badge; TEN personal ENDED head I010.   EH2 (P2 hygiene, open, 13 Dec): TX1 personal planned head I001; TX2 RUNNING head R005.
   EA (P1 AFM event) with TA1 (planned) and TA0 (blank).  ED (P2 hygiene, COMPLETED) TD1 ended head IESS77. */
function seed(x) {
  const ev = (id, pid, code, date, extra, type) => Object.assign({ id, projectId: pid, type: type || "hygiene", stage: "planned", date, code, multiDay: false, notes: "", uploadReady: false, operators: [], protocol: "background", taskDesc: "", tat: "next_0700", rotameter: "", podioLinked: false, podioUnplanned: false }, extra || {});
  const EH1 = ev("EH1", x.P1, "0019406-HYG-001", "2026-12-12"), EH2 = ev("EH2", x.P2, "0019064-HYG-001", "2026-12-13"), ED = ev("ED", x.P2, "0019064-HYG-000", "2026-11-20", { uploadReady: true });
  const EA = ev("EA", x.P1, "0019406-AFM-001", "2026-12-12", { type: "fibre", protocol: "background" });
  [EH1, EH2, ED, EA].forEach(e => { if (!db.events.some(y => y.id === e.id)) db.events.push(e); });
  const run = () => new Date(Date.now() - 1800e3).toISOString();
  const mk = (e, no, kind, id, f) => { const t = fibreTrainRecord(e, no, kind); Object.assign(t, { id, contaminantId: kind.startsWith("noise") ? "NOISE" : "RES", mode: kind === "airborne_static" ? "static" : "personal", headId: "", mediaId: "" }, f || {}); if (!db.trains.some(y => y.id === id)) db.trains.push(t); return t; };
  mk(EH1, 1, "airborne_personal", "TH1"); mk(EH1, 2, "airborne_personal", "TH2", { headId: "R001", startAt: run(), status: "running", pumpSerial: "84274", startFlow: "2.2", shiftDate: "2026-12-12" });
  mk(EH1, 3, "airborne_static", "TH3", { headId: "I001" }); mk(EH1, 4, "airborne_personal", "TH4");
  mk(EH1, 5, "blank", "TBL"); mk(EH1, 6, "noise_personal", "TNO"); mk(EH1, 7, "airborne_passive", "TPA");
  mk(EH1, 8, "airborne_personal", "TEN", { headId: "I010", startAt: "2026-12-12T00:00:00.000Z", endAt: "2026-12-12T06:00:00.000Z", endFlow: "2.2", startFlow: "2.2", status: "ended", pumpSerial: "55001", shiftDate: "2026-12-12" });
  mk(EH2, 1, "airborne_personal", "TX1", { headId: "I001" }); mk(EH2, 2, "airborne_personal", "TX2", { headId: "R005", startAt: run(), status: "running", pumpSerial: "99001", startFlow: "2.2", shiftDate: "2026-12-13" });
  mk(ED, 1, "airborne_personal", "TD1", { headId: "IESS77", startAt: "2026-11-20T00:00:00.000Z", endAt: "2026-11-20T06:00:00.000Z", endFlow: "2.0", status: "ended", pumpSerial: "77001", shiftDate: "2026-11-20" });
  const ta = fibreTrainRecord(EA, 1, "fibre_static"); ta.id = "TA1"; const tb = fibreTrainRecord(EA, 0, "blank"); tb.id = "TA0";
  [ta, tb].forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); });
  persist();
}
const where = page => page.evaluate(() => ({ page: view.page, trainId: view.trainId || "", modal: !!document.getElementById("scanModal") }));
const tracks = page => page.evaluate(() => (window.__streams || []).map(s => s.getTracks().map(t => t.readyState)).flat());
const tr = (page, id) => page.evaluate(i => { const t = db.trains.find(x => x.id === i); return { head: t.headId, audit: (t.audit || []).filter(a => a.action === "Changed Sample head").map(a => a.detail), media: t.mediaId, input: (document.getElementById("head") || {}).value }; }, id);
async function typeIn(page, v) {
  await page.evaluate(() => { const i = document.getElementById("scnManual"); i.value = ""; });
  await page.type("#scnManual", v); await page.click("#scnLookup"); await sleep(300);
}
const note = page => page.evaluate(() => (document.getElementById("scnHeadNote") || {}).innerText || "");

for (const vp of vps) {
  const L = s => vp + ": " + s;
  /* 1. button shows only on hygiene airborne samples */
  {
    const { page, ctx } = await open(vp);
    const probe = async id => { await page.evaluate(i => openTrain(i), id); await sleep(300); return page.evaluate(() => { const b = document.getElementById("btnHeadScan"), h = document.getElementById("head"); if (!b) return { btn: false, head: !!h }; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); const md = document.getElementById("media"); return { btn: true, head: !!h, text: b.textContent, vis: r.width > 40 && r.height > 20 && r.top >= 0 && r.bottom <= innerHeight, beside: !!(h && b.parentElement.contains(h)), n: document.querySelectorAll("#btnHeadScan").length, mediaBtn: !!(md && ((md.nextElementSibling && md.nextElementSibling.tagName === "BUTTON") || (md.previousElementSibling && md.previousElementSibling.tagName === "BUTTON") || md.closest(".scn-head-row") || [...document.querySelectorAll("button")].some(x => /media|cassette/i.test(x.id || "")))) }; }); };
    let b = await probe("TH1");
    check(L("1 hygiene airborne personal sample: Scan button beside the Sample head input"), b.btn && b.head && b.text === "Scan" && b.vis && b.beside && b.n === 1, b);
    check(L("1 Scan button on the Cassette / filter / tube field (cassette scanning hold lifted 14 Dec 1:44 PM; covered by pump-cassette.test.mjs)"), b.mediaBtn, b);
    await page.screenshot({ path: path.join(SHOTS, vp + "-head-1-sample-scan-button.png") });
    b = await probe("TH3"); check(L("1 hygiene static airborne sample shows the head Scan button"), b.btn && b.beside, b);
    b = await probe("TH2"); check(L("1 running hygiene sample shows the head Scan button"), b.btn, b);
    b = await probe("TBL"); check(L("1 field blank: no head Scan button"), !b.btn, b);
    b = await probe("TNO"); check(L("1 noise sample: no head Scan button"), !b.btn && !b.head, b);
    b = await probe("TPA"); check(L("1 passive badge: no head Scan button"), !b.btn && !b.head, b);
    b = await probe("TA1"); check(L("1 AFM sample: no head Scan button"), !b.btn, b);
    b = await probe("TA0"); check(L("1 AFM field blank: no head Scan button"), !b.btn, b);
    await page.evaluate(() => openTrain("TH1")); await sleep(250);
    check(L("1 button survives a re-render (still exactly one)"), await page.evaluate(() => { render(); return document.querySelectorAll("#btnHeadScan").length === 1; }));
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* 2. live scan, normalisation, audit */
  {
    const { page, ctx } = await open(vp);
    await page.evaluate(() => openTrain("TH1")); await sleep(300);
    await page.click("#btnHeadScan"); await sleep(500);
    const m = await page.evaluate(() => ({ title: (document.querySelector("#scanModal h3") || {}).textContent, mode: envssScan.state().mode, active: envssScan.state().active, chips: document.querySelectorAll("#scanModal [data-scn-kind]").length, lab: (document.querySelector("#scanModal label") || {}).textContent, gum: window.__gum }));
    check(L("2 Scan opens the live viewfinder in head mode (rear camera, no pump/cowl chips)"), m.mode === "head" && /sampling head/i.test(m.title) && m.active && m.chips === 0 && m.gum.video.facingMode.ideal === "environment", m);
    await page.screenshot({ path: path.join(SHOTS, vp + "-head-2-scan-modal.png") });
    await page.evaluate(() => { window.__bd.value = "iess01"; }); await sleep(800);
    let r = await tr(page, "TH1"); let t = await tracks(page);
    check(L("2 live scan 'iess01' is normalised to IESS01, saved on the sample and in the input, camera stopped, modal closed"), r.head === "IESS01" && r.input === "IESS01" && !(await where(page)).modal && t.every(s => s === "ended"), { r, t });
    check(L("2 audit entry 'Changed Sample head': Head IESS01 scanned in Scan"), r.audit.some(d => /^Head IESS01 scanned in Scan/.test(d)) && r.audit.length === 1, r);
    await page.screenshot({ path: path.join(SHOTS, vp + "-head-3-scanned-result.png") });
    /* typed: mixed case + spaces */
    await page.evaluate(() => { window.__bd.value = ""; });
    await page.click("#btnHeadScan"); await sleep(300); await page.evaluate(() => envssScan.stopCam());
    await typeIn(page, " ress 5 ");
    r = await tr(page, "TH1");
    check(L("2 typed ' ress 5 ' -> RESS5 (upper-case, spaces removed), audited as typed, was IESS01"), r.head === "RESS5" && r.audit.some(d => /^Head RESS5 typed in Scan; was IESS01/.test(d)), r);
    check(L("2 cassette / filter / tube field untouched by a head scan"), r.media === "", r);
    /* photo fallback */
    await page.click("#btnHeadScan"); await sleep(300);
    await page.evaluate(() => { envssScan.stopCam(); window.__bd.value = "DP003"; });
    const fh = await page.$("#scnPhoto"); await fh.uploadFile(PNG); await sleep(700);
    r = await tr(page, "TH1");
    check(L("2 Scan from photo reads DP003 and saves it"), r.head === "DP003" && !(await where(page)).modal, r);
    await page.evaluate(() => { window.__bd.value = ""; });
    /* manual typing in the input itself still works */
    await page.evaluate(() => { const i = document.getElementById("head"); i.value = "iess09"; i.dispatchEvent(new Event("input", { bubbles: true })); collectTrain(db.trains.find(x => x.id === "TH1")); });
    check(L("2 typing directly in the Sample head input still works (upper-cased)"), (await tr(page, "TH1")).head === "IESS09");
    /* no camera / no detector: typed only */
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  {
    const { page, ctx } = await open(vp, { noCam: true });
    await page.evaluate(() => { window.BarcodeDetector = undefined; });
    await page.evaluate(() => openTrain("TH4")); await sleep(300);
    await page.click("#btnHeadScan"); await sleep(400);
    const msg = await page.$eval("#scnStatus", e => e.textContent);
    check(L("2 no camera: modal says so and typed entry still saves the head"), /isn't available|No camera|can't/i.test(msg), msg);
    await typeIn(page, "R010");
    check(L("2 typed R010 with no camera saved"), (await tr(page, "TH4")).head === "R010");
    await ctx.close();
  }
  /* 3. fleet QR codes */
  {
    const { page, ctx } = await open(vp);
    const cases = [
      ["https://eq.envss.com.au/ENVSS-CYC-R002", "R002", "ENVSS-CYC-R002", "live"], ["ENVSS-CYC-DP005", "DP005", "ENVSS-CYC-DP005", "typed"], ["ENVSS-IOM-I003", "I003", "ENVSS-IOM-I003", "typed"],
      ["eq.envss.com.au/ENVSS-FCH-FC004/", "FC004", "ENVSS-FCH-FC004", "typed"], ["http://eq.envss.com.au/envss-cyc-r011?x=1", "R011", "ENVSS-CYC-R011", "typed"]];
    for (const [code, want, asset, mode] of cases) {
      await page.evaluate(() => { window.__bd.value = ""; openTrain("TH1"); }); await sleep(250);
      await page.click("#btnHeadScan"); await sleep(350);
      if (mode === "live") { await page.evaluate(v => { window.__bd.value = v; }, code); await sleep(800); }
      else { await page.evaluate(() => envssScan.stopCam()); await typeIn(page, code); }
      const r = await tr(page, "TH1");
      check(L("3 " + mode + " " + code + " -> head " + want + " (mapped from " + asset + "), audited with its asset code"), r.head === want && r.audit.some(d => d.indexOf("Head " + want + " ") === 0 && d.indexOf("(from " + asset + ")") > 0) && !(await where(page)).modal, r);
      await page.evaluate(() => { window.__bd.value = ""; });
    }
    /* refusals leave the head untouched and say so */
    await page.evaluate(() => { db.trains.find(x => x.id === "TH1").headId = "KEEP1"; openTrain("TH1"); }); await sleep(250);
    const auditBefore = (await tr(page, "TH1")).audit.length;
    const refuse = [["ENVSS-CYC-SCC110-1", /ambient \/ environmental cyclone label, not a hygiene sample head ID/], ["ENVSS-CYC-PM10SCC-21", /ambient \/ environmental cyclone/], ["ENVSS-PMP-84274", /Sampling Pump, not a sample head/],
      ["ENVSS-DST-00123", /Dust Monitor, not a sample head/], ["ENVSS-CYC-XYZ", /not a hygiene sample head ID/], ["DU962561", /cassette DU serial, not a sample head/], ["84274", /pump serial or cowl number/], ["ENVSS:COWL:13917", /pump serial or cowl number/]];
    for (const [code, re] of refuse) {
      await page.evaluate(() => { envssScan.close(); envssScan.openHead(db.trains.find(x => x.id === "TH1"), document.getElementById("head")); envssScan.stopCam(); }); await sleep(200);
      await typeIn(page, code);
      const n = await note(page), r = await tr(page, "TH1"), md = (await where(page)).modal;
      check(L("3 " + code + " is refused clearly (not guessed): head stays KEEP1, modal stays open"), re.test(n) && /Not filled in/.test(n) && r.head === "KEEP1" && r.audit.length === auditBefore && md, { n, r, md });
      if (code === "ENVSS-CYC-SCC110-1") await page.screenshot({ path: path.join(SHOTS, vp + "-head-4-unmapped-cyclone.png") });
    }
    await page.evaluate(() => envssScan.close());
    /* unit-level mapping */
    const mp = await page.evaluate(() => ["ENVSS-CYC-R018", "ENVSS-CYC-DP010", "ENVSS-IOM-I016", "ENVSS-FCH-FC018", "ENVSS-CYC-SCC112-24", "ENVSS-HYG-007144", "IESS01", "ABC-9"].map(c => { const h = envssScan.headFrom(c); return c + "=" + (h.id || "ERR") + (h.loose ? "?" : ""); }));
    check(L("3 mapping table: CYC/IOM/FCH asset serials are the head IDs; SCC/HYG/other refused; unusual bare text kept but flagged"), mp.join("|") === "ENVSS-CYC-R018=R018|ENVSS-CYC-DP010=DP010|ENVSS-IOM-I016=I016|ENVSS-FCH-FC018=FC018|ENVSS-CYC-SCC112-24=ERR|ENVSS-HYG-007144=ERR|IESS01=IESS01|ABC-9=ABC-9?", mp);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* 4. duplicate warning */
  {
    const { page, ctx } = await open(vp);
    const scan = async (id, code) => { await page.evaluate(i => { envssScan.close(); openTrain(i); }, id); await sleep(250); await page.click("#btnHeadScan"); await sleep(250); await page.evaluate(() => envssScan.stopCam()); await typeIn(page, code); };
    page.accept = false; page.dialogs.length = 0;
    await scan("TH1", "R001");   /* R001 is running on TH2 in the same event */
    let r = await tr(page, "TH1");
    check(L("4 head already on a running sample in the same event -> warning naming that sample; Cancel keeps the old value"), page.dialogs.length === 1 && /Sample head R001 is already on .*Sample 2|Sample head R001 is already on/.test(page.dialogs[0]) && r.head === "" && r.audit.length === 0, { d: page.dialogs, r });
    check(L("4 cancelled duplicate says Not saved and offers Scan again (modal stays open)"), /Not saved/.test(await note(page)) && (await where(page)).modal);
    page.accept = true; page.dialogs.length = 0;
    await scan("TH1", "R001");
    r = await tr(page, "TH1");
    check(L("4 OK overrides: R001 saved on TH1, audit says already on the other sample, confirmed"), page.dialogs.length === 1 && r.head === "R001" && r.audit.some(d => /^Head R001 typed in Scan; already on .*confirmed/.test(d)), { d: page.dialogs, r });
    page.accept = false; page.dialogs.length = 0;
    await scan("TH4", "I010");   /* I010 is on an ENDED sample in this event */
    r = await tr(page, "TH4");
    check(L("4 head on an ENDED sample in the same event -> no warning"), page.dialogs.length === 0 && r.head === "I010", { d: page.dialogs, r });
    await scan("TH4", "R005");   /* R005 is running in a DIFFERENT event */
    r = await tr(page, "TH4");
    check(L("4 head running in a different event -> no warning (scope is the same event)"), page.dialogs.length === 0 && r.head === "R005", { d: page.dialogs, r });
    await scan("TH4", "R005");   /* same head re-scanned on the same sample -> no self-warning */
    check(L("4 re-scanning the head already on this sample -> no warning"), page.dialogs.length === 0 && (await tr(page, "TH4")).head === "R005", page.dialogs);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* 5. home lookup + assign */
  {
    const { page, ctx } = await open(vp);
    const home = async () => { await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(250); };
    await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(250);
    await page.click("#btnScanHome"); await sleep(350);
    const ui = await page.evaluate(() => ({ chips: [...document.querySelectorAll("#scanModal [data-scn-kind]")].map(b => b.textContent), title: document.querySelector("#scanModal h3").textContent }));
    check(L("5 home Scan modal has a Sampling head chip and the existing Pump / Cowl / Rotameter chips"), ["Pump or cowl", "Pump", "Cowl", "Sampling head", "Rotameter"].every(c => ui.chips.includes(c)) && /sampling head/i.test(ui.title), ui);
    await page.evaluate(() => envssScan.close());
    await home(); await typeIn(page, "r001");
    let w = await where(page);
    check(L("5 typed r001 (auto) -> head on one RUNNING sample -> opens that sample (TH2)"), w.page === "train" && w.trainId === "TH2" && !w.modal, w);
    await home(); await typeIn(page, "I001");
    let ch = await page.evaluate(() => ({ chooser: !!document.getElementById("scnChooser"), rows: [...document.querySelectorAll("#scnResult .scn-hit")].map(r => r.innerText.replace(/\s+/g, " ")), m: envssScan.state().matches.map(x => x.trainId + "|" + x.state + "|" + x.date + "|" + x.via) }));
    check(L("5 I001 on two open samples (two events) -> chooser, most recent first, labelled head"), ch.chooser && ch.rows.length === 2 && ch.m[0].startsWith("TX1") && ch.m[1].startsWith("TH3") && ch.m.every(x => /\|head$/.test(x)), ch);
    await page.screenshot({ path: path.join(SHOTS, vp + "-head-5-home-chooser.png") });
    await page.click("#scnResult [data-scn-go='0']"); await sleep(250);
    w = await where(page);
    check(L("5 chooser Open goes to the chosen sample"), w.page === "train" && w.trainId === "TX1" && !w.modal, w);
    /* ordering: RUNNING before PLANNED */
    const rk = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH3"); t.startAt = new Date().toISOString(); t.status = "running"; persist(); return envssScan.lookup("I001").map(m => m.trainId + ":" + m.state); });
    check(L("5 RUNNING sorts before PLANNED for heads"), rk[0] === "TH3:RUNNING" && rk[1] === "TX1:PLANNED", rk);
    await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH3"); t.startAt = ""; t.status = ""; persist(); });
    /* head only on an ended / completed sample -> assign prompt (reusable head, no single-use warning) */
    await home(); await typeIn(page, "IESS77");
    let un = await page.evaluate(() => ({ note: (document.getElementById("scnUnassigned") || {}).innerText || "", reuse: !!document.getElementById("scnReuse"), evs: [...document.querySelectorAll("[data-scn-ev]")].map(b => b.closest(".scn-hit").innerText.replace(/\s+/g, " ")) }));
    check(L("5 IESS77 only on a completed job -> 'isn't on an open sample yet (last used on ...)' + only the open hygiene event that still has a sample waiting for a head (not HYG-002: all headed; no AFM / completed events), no single-use cowl warning"), /Head IESS77 isn't on an open sample yet \(last used on/.test(un.note) && /0019064-HYG-000/.test(un.note) && !un.reuse && un.evs.length === 1 && /0019406-HYG-001/.test(un.evs[0]) && !un.evs.some(e => /AFM|HYG-000|HYG-002/.test(e)), un);
    await page.screenshot({ path: path.join(SHOTS, vp + "-head-6-home-assign-prompt.png") });
    const idx = await page.evaluate(() => [...document.querySelectorAll("[data-scn-ev]")].findIndex(b => /0019406-HYG-001/.test(b.closest(".scn-hit").innerText)));
    await page.click("[data-scn-ev='" + idx + "']"); await sleep(200);
    const tg = await page.evaluate(() => [...document.querySelectorAll("[data-scn-as]")].map(b => b.dataset.scnAs + ":" + b.dataset.kind));
    check(L("5 assign list = not-started airborne samples with no head (TH1, TH4); not running, headed, ended, blank, noise, passive"), JSON.stringify(tg.map(x => x.split(":")[0]).sort()) === JSON.stringify(["TH1", "TH4"]) && tg.every(x => /:head$/.test(x)), tg);
    await page.click("[data-scn-as='TH4']"); await sleep(300);
    const as = await tr(page, "TH4"); w = await where(page);
    check(L("5 Put head here saves IESS77 on TH4, audited (typed in Scan), opens it"), as.head === "IESS77" && as.audit.some(d => /^Head IESS77 typed in Scan/.test(d)) && w.page === "train" && w.trainId === "TH4" && as.input === "IESS77", { as, w });
    /* newly assigned head now scans straight to its sample */
    await home(); await typeIn(page, "IESS77");
    w = await where(page);
    check(L("5 the newly assigned head now scans straight to its sample"), w.page === "train" && w.trainId === "TH4", w);
    /* assign duplicate within event -> confirm */
    page.accept = false; page.dialogs.length = 0;
    await home(); await typeIn(page, "ENVSS-IOM-I099");
    await page.click("#scnEqFind"); await sleep(300);
    const un2 = await page.evaluate(() => ({ note: (document.getElementById("scnUnassigned") || {}).innerText || "", kind: envssScan.state().kind }));
    check(L("5 ENVSS-IOM-I099 asset card -> Find in field samples -> looks up head I099 (kind switched to Sampling head)"), /Head I099 isn't on an open sample yet/.test(un2.note) && un2.kind === "head", un2);
    await home(); await page.click("[data-scn-kind='head']"); await typeIn(page, "R001");   /* R001 is running on TH2 -> open match jumps */
    w = await where(page);
    check(L("5 Sampling head chip + R001 -> opens the running sample"), w.page === "train" && w.trainId === "TH2", w);
    await home(); await page.click("[data-scn-kind='head']"); await typeIn(page, "T777");
    const evi = await page.evaluate(() => [...document.querySelectorAll("[data-scn-ev]")].findIndex(b => /0019406-HYG-001/.test(b.closest(".scn-hit").innerText)));
    await page.click("[data-scn-ev='" + evi + "']"); await sleep(200);
    await page.evaluate(() => { db.trains.find(x => x.id === "TH1").headId = ""; db.trains.find(x => x.id === "TH3").headId = "T777"; persist(); });
    /* TH3 (static) now has T777 and is planned -> reopen lookup instead: duplicate on assign */
    await home(); await page.click("[data-scn-kind='head']"); await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH3"); t.startAt = new Date().toISOString(); t.status = "running"; persist(); }); await typeIn(page, "T777");
    w = await where(page);
    check(L("5 head on a running static sample opens it (TH3)"), w.page === "train" && w.trainId === "TH3", w);
    await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH3"); t.endAt = new Date().toISOString(); t.status = "ended"; persist(); });
    /* stale asset: unmapped CYC card note */
    await home(); await typeIn(page, "ENVSS-CYC-SCC110-1");
    const card = await page.evaluate(() => ({ head: (document.getElementById("scnAssetHead") || {}).innerText || "", card: (document.getElementById("scnAsset") || {}).dataset && document.getElementById("scnAsset").dataset.asset }));
    check(L("5 home ENVSS-CYC-SCC110-1 card says it is not a hygiene sample head ID"), card.card === "ENVSS-CYC-SCC110-1" && /Not a hygiene sample head ID/.test(card.head), card);
    await home(); await typeIn(page, "https://eq.envss.com.au/ENVSS-CYC-R001");
    const card2 = await page.evaluate(() => ({ head: (document.getElementById("scnAssetHead") || {}).innerText || "", open: (document.getElementById("scnEqOpen") || { getAttribute: () => "" }).getAttribute("href") }));
    check(L("5 home ENVSS-CYC-R001 card shows 'Sample head ID: R001' and keeps the equipment-page link"), /Sample head ID: R001/.test(card2.head) && card2.open === "https://eq.envss.com.au/ENVSS-CYC-R001", card2);
    await page.screenshot({ path: path.join(SHOTS, vp + "-head-7-home-cyc-card.png") });
    await page.click("#scnEqFind"); await sleep(300);
    w = await where(page);
    check(L("5 Find in field samples on ENVSS-CYC-R001 -> opens R001's running sample (TH2)"), w.page === "train" && w.trainId === "TH2", w);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* 6. regression: existing pump / cowl / DU / rotameter / asset paths unchanged */
  {
    const { page, ctx } = await open(vp);
    const home = async () => { await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(250); };
    await home(); await typeIn(page, "84274");
    let w = await where(page);
    check(L("6 pump 84274 (running on TH2) still opens its sample"), w.page === "train" && w.trainId === "TH2", w);
    await home(); await typeIn(page, "ENVSS-PMP-84274");
    const c = await page.evaluate(() => ({ card: (document.getElementById("scnAsset") || {}).dataset && document.getElementById("scnAsset").dataset.asset, head: !!document.getElementById("scnAssetHead") }));
    check(L("6 pump asset code still shows its equipment card, with no head line"), c.card === "ENVSS-PMP-84274" && !c.head, c);
    await page.click("#scnEqFind"); await sleep(300); w = await where(page);
    check(L("6 pump asset 'Find in field samples' still looks up the pump"), w.page === "train" && w.trainId === "TH2", w);
    await home(); await typeIn(page, "99999");
    const u = await page.evaluate(() => (document.getElementById("scnUnassigned") || {}).innerText || "");
    check(L("6 unknown 5-digit code behaves as before (pump-or-cowl wording, not head)"), /99999 isn't on an open sample as a pump or a cowl yet/.test(u), u);
    await home(); await typeIn(page, "3338");
    check(L("6 bare rotameter 3338 still recognised as rotameter"), /Rotameter 3338/.test(await page.evaluate(() => (document.getElementById("scnRotaFound") || {}).innerText || "")));
    await page.evaluate(() => { envssScan.close(); openTrain("TH1"); }); await sleep(250);
    await page.click("#btnRotaScan"); await sleep(300);
    const rs = await page.evaluate(() => ({ mode: envssScan.state().mode, head: !!document.getElementById("btnHeadScan"), rota: !!document.getElementById("btnRotaScan") }));
    check(L("6 rotameter Scan button still works beside the head Scan button"), rs.mode === "rota" && rs.head, rs);
    await page.evaluate(() => envssScan.close());
    await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH1"); const inp = document.createElement("input"); document.body.appendChild(inp); envssScan.openRow(t, inp); }); await sleep(300);
    await typeIn(page, "DU970002");
    check(L("6 sample-row DU scan unchanged"), await page.evaluate(() => db.trains.find(x => x.id === "TH1").duSerial === "DU970002"));
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
