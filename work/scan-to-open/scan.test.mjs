/* Scan to open (feat/scan-to-open, 12 Dec 2026): home Scan button, #scan launch, live BarcodeDetector viewfinder (mocked
   detector + synthetic canvas MediaStream), pump / cowl / DU reverse lookup (local + Podio AFM mirror), chooser, single-use
   warning, unassigned prompt + assign, typed entry with no camera, sample-row DU scan, photo inputs unchanged.
   Usage: ROOT=<worktree> node work/scan-to-open/scan.test.mjs [chromebook|chromebook1920]   (Supabase mocked; no production calls) */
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
const PNG = path.join(os.tmpdir(), "scan-test-1x1.png");
fs.writeFileSync(PNG, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"));
const P1 = FX.projects[0], P2 = FX.projects[1];
/* Podio AFM mirror rows (raw view shape) for job 0019064 */
const AFM_EVENTS = [{ item_id: 9001, title: "12122026-0019064-AFM", last_edit_on: NOW, synced_at: NOW, fields: { "reference-3": "AFM-0019064-007", project: [{ title: P2.name, item_id: Number(P2.podioItemId) }], "samples-date": "2026-12-12 07:00:00", "send-final-report-to-client": "Report not sent", "generate-final-report": "Final Report not Generated", company: "McCorkell" } }];
const AFM_SAMPLES = [
  { item_id: 9101, event_item_id: 9001, title: "s1", last_edit_on: NOW, synced_at: NOW, fields: { "job-site": [{ item_id: 9001, title: "x" }], "sample-number": 1, equipment: [{ title: "92530" }], cowl: "13999" } },
  { item_id: 9102, event_item_id: 9001, title: "s2", last_edit_on: NOW, synced_at: NOW, fields: { "job-site": [{ item_id: 9001, title: "x" }], "sample-number": 2, equipment: [{ title: "100880" }], cowl: "" } }
];
function store() {
  const proj = new Map([P1, P2].map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }]));
  return { envss_projects: proj, envss_events: new Map(), envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(),
    v_field_afm_events: new Map(AFM_EVENTS.map(r => [String(r.item_id), r])), v_field_afm_samples: new Map(AFM_SAMPLES.map(r => [String(r.item_id), r])) };
}
const INIT = function () {
  window.__bd = { value: "", formats: null, calls: 0 };
  window.BarcodeDetector = class { static async getSupportedFormats() { return ["qr_code", "code_128", "data_matrix", "aztec"]; } constructor(o) { window.__bd.formats = o && o.formats; } async detect(src) { window.__bd.calls++; return window.__bd.value ? [{ rawValue: window.__bd.value, format: "code_128" }] : []; } };
  window.__streams = [];
  if (!window.__noCam) {
    const md = navigator.mediaDevices || {};
    md.getUserMedia = async function (c) {
      window.__gum = c;
      const cv = document.createElement("canvas"); cv.width = 320; cv.height = 240; const ctx = cv.getContext("2d");
      setInterval(() => { ctx.fillStyle = "#" + ((Math.random() * 0xffffff) | 0).toString(16).padStart(6, "0"); ctx.fillRect(0, 0, 320, 240); }, 40);
      const s = cv.captureStream(15); window.__streams.push(s); return s;
    };
    try { Object.defineProperty(navigator, "mediaDevices", { value: md, configurable: true }); } catch (e) {}
  }
};
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9", "--autoplay-policy=no-user-gesture-required"]);
const vps = process.argv[2] ? [process.argv[2]] : ["chromebook", "chromebook1920"];
async function open(vp, opts) {
  opts = opts || {};
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.on("dialog", async dl => { page.dialogs.push(dl.message()); if (opts.accept) await dl.accept(); else await dl.dismiss().catch(() => {}); });
  await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
  if (opts.noCam) await page.evaluateOnNewDocument("window.__noCam = true; try { Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true }); } catch (e) {}");
  if (!opts.noDetector) await page.evaluateOnNewDocument(INIT);
  else await page.evaluateOnNewDocument("try { delete window.BarcodeDetector; window.BarcodeDetector = undefined; } catch (e) {}");
  page.log = mockSupabase(page, store(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.goto(url + "/field.html" + (opts.hash || ""), { waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(p => { try { window.pullActivity = async function () {}; } catch (e) {} }, null);
  await page.evaluate(seed, { P1: P1.id, P2: P2.id });
  await sleep(150);
  return { page, ctx };
}
/* seed local events: EA (P1, open, Pump1 running 84274 / 13917 / DU962561, Pump2 prepped empty), EB (P1, open, Pump1 prepped 100880),
   EC (P2, open, Pump1 prepped 100880), ED (P2, completed, Pump1 DU555555 / 12345 / 77777 complete) */
function seed(x) {
  const mk = (id, pid, code, date, extra) => Object.assign({ id, projectId: pid, type: "fibre", stage: "planned", date, code, multiDay: false, notes: "", uploadReady: false, operators: [], protocol: "background", taskDesc: "", tat: "next_0700", rotameter: "R1", podioLinked: false, podioUnplanned: false }, extra || {});
  const EA = mk("EA", x.P1, "0019406-AFM-001", "2026-12-12"), EB = mk("EB", x.P1, "0019406-AFM-002", "2026-12-11"), EC = mk("EC", x.P2, "0019064-AFM-001", "2026-12-10"), ED = mk("ED", x.P2, "0019064-AFM-000", "2026-11-20", { uploadReady: true });
  [EA, EB, EC, ED].forEach(e => { if (!db.events.some(y => y.id === e.id)) db.events.push(e); });
  const tr = (ev, no, kind, id, f) => { const t = fibreTrainRecord(ev, no, kind); t.id = id; Object.assign(t, f || {}); if (!db.trains.some(y => y.id === id)) db.trains.push(t); return t; };
  tr(EA, 0, "blank", "TA0", { cowlNo: "11111", mediaId: "11111" });
  tr(EA, 1, "fibre_static", "TA1", { pumpSerial: "84274", cowlNo: "13917", mediaId: "13917", duSerial: "DU962561", duSerialSource: "data_matrix", location: "1 - North", startAt: new Date(Date.now() - 3600e3).toISOString(), status: "running", shiftDate: "2026-12-12" });
  tr(EA, 2, "fibre_static", "TA2", { shiftDate: "2026-12-12" });
  tr(EB, 1, "fibre_static", "TB1", { pumpSerial: "100880", shiftDate: "2026-12-11" });
  tr(EC, 1, "fibre_static", "TC1", { pumpSerial: "100880", shiftDate: "2026-12-10" });
  tr(ED, 1, "fibre_static", "TD1", { pumpSerial: "77777", cowlNo: "12345", mediaId: "12345", duSerial: "DU555555", startAt: "2026-11-20T00:00:00.000Z", endAt: "2026-11-20T06:00:00.000Z", endFlow: "2.0", status: "ended", equipAsked: "no", commentAsked: "no", rejectAsked: "no", shiftDate: "2026-11-20" });
  persist();
  try { localStorage.setItem("envss-podio-afm-v49-scan-test", "1"); } catch (e) {}
}
async function loadAfm(page) {
  await page.evaluate(async () => { await envssAfmPodio.pull(); });
  await sleep(200);
  return page.evaluate(() => { const c = envssAfmPodio.cache(); return { ev: c.events.length, sm: c.samples.length }; });
}
const where = page => page.evaluate(() => ({ page: view.page, trainId: view.trainId || "", eventId: view.eventId || "", modal: !!document.getElementById("scanModal") }));
const tracks = page => page.evaluate(() => (window.__streams || []).map(s => s.getTracks().map(t => t.readyState)).flat());
async function typeLookup(page, v) {
  await page.evaluate(() => { const i = document.getElementById("scnManual"); i.value = ""; });
  await page.type("#scnManual", v); await page.click("#scnLookup"); await sleep(250);
}

for (const vp of vps) {
  const L = s => vp + ": " + s;
  /* 1. home button + #scan */
  {
    const { page, ctx } = await open(vp);
    await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(200);
    const btn = await page.evaluate(() => { const b = document.getElementById("btnScanHome"); if (!b) return null; const r = b.getBoundingClientRect(); return { text: b.textContent, vis: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight }; });
    check(L("1 home screen has a visible Scan button"), btn && btn.text === "Scan" && btn.vis, btn);
    await page.screenshot({ path: path.join(SHOTS, vp + "-1-home-scan-button.png") });
    await page.click("#btnScanHome"); await sleep(500);
    const m = await page.evaluate(() => ({ modal: !!document.getElementById("scanModal"), manual: !!document.getElementById("scnManual"), photo: (document.getElementById("scnPhoto") || {}).getAttribute && document.getElementById("scnPhoto").getAttribute("capture"), lookup: !!document.getElementById("scnLookup") }));
    check(L("1 Scan opens the modal with live view, Scan from photo (capture=environment) and typed Lookup"), m.modal && m.manual && m.photo === "environment" && m.lookup, m);
    await sleep(400);
    await page.screenshot({ path: path.join(SHOTS, vp + "-1-scan-modal-live.png") });
    /* 2. live viewfinder */
    const live = await page.evaluate(() => ({ st: envssScan.state(), gum: window.__gum, formats: window.__bd.formats, playing: (() => { const v = document.getElementById("scnVideo"); return !!(v && v.srcObject); })() }));
    check(L("2 getUserMedia asked for the rear camera (facingMode ideal environment)"), live.gum && live.gum.video && live.gum.video.facingMode && live.gum.video.facingMode.ideal === "environment", live.gum);
    check(L("2 detector formats = supported ∩ wanted (aztec dropped, unsupported never passed)"), JSON.stringify(live.formats) === JSON.stringify(["code_128", "data_matrix", "qr_code"]), live.formats);
    check(L("2 live loop running with a stream on the video"), live.st.active && live.st.hasStream && live.playing, live);
    await sleep(500);
    const calls = await page.evaluate(() => window.__bd.calls);
    check(L("2 frames are fed continuously to BarcodeDetector.detect"), calls >= 3, calls);
    await page.click("#scnClose"); await sleep(200);
    const t1 = await tracks(page);
    check(L("2 Close stops every camera track"), t1.length >= 1 && t1.every(s => s === "ended") && !(await where(page)).modal, t1);
    /* lock DU962561 -> assigned -> jumps */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open(); }); await sleep(400);
    await page.evaluate(() => { window.__bd.value = "DU962561"; }); await sleep(600);
    let w = await where(page); let tr = await tracks(page);
    check(L("2+5 live lock DU962561 -> jumps to its sample (Pump 1 on 0019406-AFM-001), tracks stopped"), w.page === "train" && w.trainId === "TA1" && !w.modal && tr.every(s => s === "ended"), { w, tr });
    await page.evaluate(() => { window.__bd.value = ""; view.page = "dash"; render(); envssScan.open(); }); await sleep(400);
    await page.evaluate(() => { window.__bd.value = "84274"; }); await sleep(600);
    w = await where(page); tr = await tracks(page);
    check(L("2+3 live lock 84274 -> single open match jumps to the running sample, tracks stopped"), w.page === "train" && w.trainId === "TA1" && !w.modal && tr.every(s => s === "ended"), { w, tr });
    /* page hide stops camera */
    await page.evaluate(() => { window.__bd.value = ""; envssScan.open(); }); await sleep(400);
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); }); await sleep(150);
    tr = await tracks(page);
    check(L("2 page hidden stops the camera"), tr.every(s => s === "ended") && !(await page.evaluate(() => envssScan.state().active)), tr);
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); envssScan.close(); });
    /* photo fallback */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); window.__bd.value = "DU962561"; }); await sleep(200);
    const fh = await page.$("#scnPhoto"); await fh.uploadFile(PNG); await sleep(600);
    w = await where(page);
    check(L("2 Scan from photo reads the barcode and jumps"), w.page === "train" && w.trainId === "TA1" && !w.modal, w);
    await page.evaluate(() => { window.__bd.value = ""; });
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* #scan launch */
  {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
    await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
    await page.evaluateOnNewDocument(INIT); mockSupabase(page, store(), {});
    await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
    await page.goto(url + "/field.html#scan", { waitUntil: "networkidle0" }); await sleep(2500);
    const s = await page.evaluate(() => ({ modal: !!document.getElementById("scanModal"), hash: location.hash, st: window.envssScan && envssScan.state() }));
    check(L("1 field.html#scan opens the scanner on launch (camera on) and clears the hash"), s.modal && s.hash === "" && s.st.active, s);
    await page.evaluate(() => envssScan.close());
    await page.evaluate(() => { location.hash = "scan"; }); await sleep(400);
    check(L("1 changing the hash to #scan opens the scanner"), await page.evaluate(() => !!document.getElementById("scanModal")));
    await ctx.close();
  }
  /* 3/4/5/6: lookups with typing and no camera at all */
  {
    const { page, ctx } = await open(vp, { noCam: true, noDetector: true });
    const afm = await loadAfm(page);
    check(L("Podio AFM mirror cache loaded (mocked v_field_afm_events / samples)"), afm.ev === 1 && afm.sm === 2, afm);
    await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(150);
    await page.click("#btnScanHome"); await sleep(300);
    const msg = await page.$eval("#scnStatus", e => e.textContent);
    check(L("6 no camera / no BarcodeDetector: modal says so and typing still works"), /isn't available|No camera/.test(msg), msg);
    await typeLookup(page, "84274");
    let w = await where(page);
    check(L("3+6 typed pump 84274 (local, 1 open match) -> direct jump to event sample"), w.page === "train" && w.trainId === "TA1", w);
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "92530");
    w = await where(page);
    const pt = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); const ev = t && eventById(t.eventId); return t ? { pump: t.pumpSerial, podio: t.podioAfmItemId, ev: ev && ev.podioAfmItemId, code: ev && ev.code, proj: ev && ev.projectId } : null; });
    check(L("3 typed pump 92530 found only in the Podio AFM mirror -> starts the Podio AFM event and opens Pump 1"), w.page === "train" && pt && pt.pump === "92530" && pt.podio === "9101" && pt.ev === "9001" && pt.proj === P2.id, { w, pt });
    await page.screenshot({ path: path.join(SHOTS, vp + "-3-podio-mirror-jump.png") });
    /* 92530 again: now local, still 1 match (podio copy is deduped) */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "92530");
    w = await where(page);
    check(L("3 second scan of 92530 opens the now-local sample (Podio copy not double counted, no duplicate event)"), w.page === "train" && (await page.evaluate(() => db.events.filter(e => e.podioAfmItemId === "9001").length)) === 1, w);
    /* 4: 100880 -> EB, EC local + Podio sample 9102 (now local too since event 9001 started) -> chooser */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "100880");
    const ch = await page.evaluate(() => ({ chooser: !!document.getElementById("scnChooser"), rows: [...document.querySelectorAll("#scnResult .scn-hit")].map(r => r.innerText.replace(/\s+/g, " ")) , st: envssScan.state().matches.map(m => m.event + "|" + m.state + "|" + m.date) }));
    const dates = ch.st.map(s => s.split("|")[2]);
    check(L("4 pump 100880 on 3 open events -> chooser, newest first"), ch.chooser && ch.rows.length === 3 && dates.join() === dates.slice().sort().reverse().join(), ch);
    await page.screenshot({ path: path.join(SHOTS, vp + "-4-pump-chooser.png") });
    const want = await page.evaluate(() => { const m = envssScan.state().matches[1]; return m.trainId || ""; });
    await page.click("#scnResult [data-scn-go='1']"); await sleep(250);
    w = await where(page);
    check(L("4 one-tap Open on the chooser opens that sample"), w.page === "train" && !!want && w.trainId === want && !w.modal, { w, want });
    /* RUNNING outranks PLANNED */
    const rk = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TC1"); t.startAt = new Date().toISOString(); t.status = "running"; persist(); return envssScan.lookup("100880").map(m => m.state + ":" + (m.trainId || m.podioSampleItemId)); });
    check(L("4 RUNNING sorts before PLANNED"), /^RUNNING:TC1/.test(rk[0]) && rk.slice(1).every(s => /^PLANNED/.test(s)), rk);
    /* 5: cowl 13917 */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "13917");
    w = await where(page);
    check(L("5 typed 5-digit cowl 13917 -> jumps to its open sample"), w.page === "train" && w.trainId === "TA1", w);
    /* closed-job cowl reuse */
    for (const code of ["DU555555", "12345"]) {
      await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
      await typeLookup(page, code);
      const r = await page.evaluate(() => ({ warn: (document.getElementById("scnReuse") || {}).innerText || "", w: { page: view.page, modal: !!document.getElementById("scanModal") }, evs: document.querySelectorAll("[data-scn-ev]").length }));
      check(L("5 cowl " + code + " on a completed job -> single-use warning naming job, event and date; old job not opened"), /Single-use cowl/.test(r.warn) && /0019064/.test(r.warn) && /0019064-AFM-000/.test(r.warn) && /2026-11-20/.test(r.warn) && r.w.modal && r.w.page === "dash" && r.evs > 0, r);
      if (code === "DU555555") await page.screenshot({ path: path.join(SHOTS, vp + "-5-cowl-reuse-warning.png") });
    }
    /* unassigned DU */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "du 962 999");
    const un = await page.evaluate(() => ({ note: (document.getElementById("scnUnassigned") || {}).innerText || "", evs: [...document.querySelectorAll("[data-scn-ev]")].map(b => b.closest(".scn-hit").innerText.replace(/\s+/g, " ")) }));
    check(L("5 unassigned DU962999 -> 'isn't assigned to an active sample yet. Assign it to a sample first' + open event shortcuts (no completed event)"), /Cowl DU962999 isn't assigned to an active sample yet\. Assign it to a sample first/.test(un.note) && un.evs.length >= 2 && !un.evs.some(s => /AFM-000/.test(s)), un);
    await page.screenshot({ path: path.join(SHOTS, vp + "-5-unassigned-prompt.png") });
    const idx = await page.evaluate(() => [...document.querySelectorAll("[data-scn-ev]")].findIndex(b => /0019406-AFM-001/.test(b.closest(".scn-hit").innerText)));
    await page.click("[data-scn-ev='" + idx + "']"); await sleep(200);
    const tg = await page.evaluate(() => [...document.querySelectorAll("[data-scn-as]")].map(b => b.dataset.scnAs + ":" + b.dataset.kind));
    check(L("5 assign shortcut lists samples on that event still without a DU (Pump 2, field blank; not the running Pump 1)"), tg.includes("TA2:du") && !tg.includes("TA1:du"), tg);
    await page.click("[data-scn-as='TA2']"); await sleep(250);
    const as = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TA2"); return { du: t.duSerial, src: t.duSerialSource, audit: (t.audit || []).some(a => /DU DU962999 typed in Scan/.test(a.detail || "")), page: view.page, tid: view.trainId }; });
    check(L("5 Put DU here saves DU962999 on Pump 2 (typed, audited) and opens it"), as.du === "DU962999" && as.src === "manual" && as.audit && as.page === "train" && as.tid === "TA2", as);
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "DU962999");
    w = await where(page);
    check(L("5 the newly assigned DU now scans straight to its sample"), w.page === "train" && w.trainId === "TA2", w);
    /* unassigned pump + Podio start-and-assign path present */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(150);
    await page.click("[data-scn-kind='pump']"); await typeLookup(page, "55555");
    const up = await page.evaluate(() => ({ note: (document.getElementById("scnUnassigned") || {}).innerText || "", n: document.querySelectorAll("[data-scn-ev]").length }));
    check(L("5/3 unassigned pump 55555 (Pump mode) -> assign prompt with open events"), /Pump 55555 isn't on an open sample yet/.test(up.note) && up.n >= 2, up);
    await page.evaluate(() => envssScan.close());
    /* 6: manual typing on the sample row (no camera) */
    await page.evaluate(() => openTrain("TA2")); await sleep(250);
    const rowIn = await page.evaluate(() => ({ cowl: !!document.getElementById("cowlNo"), du: !!document.getElementById("duSerial"), pump: !!document.getElementById("pump") }));
    check(L("6 sample row keeps typeable cowl, DU and pump boxes"), rowIn.cowl && rowIn.du && rowIn.pump, rowIn);
    await page.evaluate(() => { document.getElementById("cowlNo").value = ""; document.getElementById("pump").value = ""; });
    await page.type("#cowlNo", "13920"); await page.type("#pump", "84275");
    await page.evaluate(() => leaveSample("TA2", "EA")); await sleep(250);
    const rv = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TA2"); return { cowl: t.cowlNo, pump: t.pumpSerial, du: t.duSerial }; });
    check(L("6 typed cowl and pump on the sample row are saved"), rv.cowl === "13920" && rv.pump === "84275" && rv.du === "DU962999", rv);
    await page.evaluate(() => openTrain("TA2")); await sleep(200);
    await page.click("#btnDuScan"); await sleep(250);
    const rm = await page.evaluate(() => ({ modal: !!document.getElementById("scanModal"), title: (document.querySelector("#scanModal h3") || {}).textContent, val: (document.getElementById("scnManual") || {}).value, filePickers: [...document.querySelectorAll("body > input[type=file]")].length }));
    check(L("6 sample-row DU Scan opens the scanner modal (prefilled, typed fallback), not a bare file picker"), rm.modal && /DU serial/.test(rm.title) && rm.val === "DU962999" && rm.filePickers === 0, rm);
    await page.evaluate(() => { document.getElementById("scnManual").value = ""; }); await page.type("#scnManual", "DU970001"); await page.click("#scnLookup"); await sleep(200);
    const rs = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TA2"); return { du: t.duSerial, src: t.duSerialSource, box: document.getElementById("duSerial").value, modal: !!document.getElementById("scanModal") }; });
    check(L("6 typed DU in the row scanner fills the sample row"), rs.du === "DU970001" && rs.src === "manual" && rs.box === "DU970001" && !rs.modal, rs);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* row scanner live + reuse confirm; 7: photo inputs */
  {
    const { page, ctx } = await open(vp);
    await page.evaluate(() => openTrain("TA2")); await sleep(250);
    await page.click("#btnDuScan"); await sleep(400);
    await page.evaluate(() => { window.__bd.value = "DU962561"; }); await sleep(600);
    const r = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TA2"); return { du: t.duSerial, modal: !!document.getElementById("scanModal") }; });
    check(L("6 row live scan of a DU already on another sample asks first; declining keeps the row unchanged"), page.dialogs.some(d => /DU962561 is already on/.test(d)) && !r.du && r.modal, { r, d: page.dialogs });
    await page.evaluate(() => { window.__bd.value = "DU970002"; envssScan.startCam(); }); await sleep(600);
    const r2 = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TA2"); return { du: t.duSerial, src: t.duSerialSource, modal: !!document.getElementById("scanModal") }; });
    const tr = await tracks(page);
    check(L("6 row live scan DU970002 fills the row as scanned (data_matrix source) and stops the camera"), r2.du === "DU970002" && r2.src === "data_matrix" && !r2.modal && tr.every(s => s === "ended"), { r2, tr });
    /* 7: hygiene airborne sample still has #photo and #equipPhoto file inputs */
    const ph = await page.evaluate(() => {
      const ev = { id: "EH", projectId: db.projects[0].id, type: "hygiene", stage: "planned", date: "2026-12-12", code: "0019406-HYG-001", uploadReady: false, operators: [] };
      db.events.push(ev);
      const t = Object.assign(fibreTrainRecord(ev, 1, "airborne_personal"), { id: "TH1", contaminantId: "RES", mode: "personal", headId: "", mediaId: "" });
      db.trains.push(t); persist(); openTrain("TH1");
      const q = id => { const e = document.getElementById(id); return e ? e.type + "|" + e.accept + "|" + e.getAttribute("capture") : ""; };
      return { photo: q("photo"), equip: q("equipPhoto") };
    });
    check(L("7 sample equipment photo input unchanged (#equipPhoto, image/*, capture=environment)"), /^file\|image\/\*\|environment$/.test(ph.equip), ph);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
}

/* ===== rotameter scanning (John pt1254u, 12 Dec 2026) ===== */
for (const vp of vps) {
  const L = s => vp + ": " + s;
  {
    const { page, ctx } = await open(vp);
    await page.evaluate(() => {
      const pid = db.projects[0].id;
      const EH = { id: "EH", projectId: pid, type: "hygiene", stage: "planned", date: "2026-12-12", code: "0019406-HYG-001", uploadReady: false, operators: [], rotameter: "" };
      db.events.push(EH);
      const mk = (id, no, kind, f) => { const t = Object.assign(fibreTrainRecord(EH, no, kind), { id, contaminantId: kind.startsWith("noise") ? "NOISE" : "RES", mode: "personal" }, f || {}); db.trains.push(t); return t; };
      mk("TH1", 1, "airborne_personal"); mk("TH2", 2, "airborne_static", { mode: "static" });
      mk("TP1", 3, "airborne_passive"); mk("TN1", 1, "noise_personal");
      persist();
    });
    const has = (id) => page.evaluate(i => !!document.getElementById(i), id);
    /* hygiene airborne sample */
    await page.evaluate(() => openTrain("TH1")); await sleep(300);
    const hb = await page.evaluate(() => { const b = document.getElementById("btnRotaScan"); const sel = document.getElementById("g19RotaSel") || document.getElementById("rotameter"); if (!b) return null; const r = b.getBoundingClientRect(); return { same: !!(sel && b.parentElement.contains(sel)), vis: r.width > 0 && r.height > 0, text: b.textContent }; });
    check(L("R1 hygiene airborne sample row has a Scan button beside the rotameter picker"), hb && hb.same && hb.vis && hb.text === "Scan", hb);
    await page.screenshot({ path: path.join(SHOTS, vp + "-r1-hygiene-rotameter-scan.png") });
    await page.click("#btnRotaScan"); await sleep(450);
    let m = await page.evaluate(() => ({ title: (document.querySelector("#scanModal h3") || {}).textContent, mode: envssScan.state().mode, active: envssScan.state().active, chips: document.querySelectorAll("#scanModal [data-scn-kind]").length }));
    check(L("R1 rotameter Scan opens the live viewfinder modal (rotameter mode)"), m.mode === "rota" && /rotameter/i.test(m.title) && m.active && m.chips === 0, m);
    await page.evaluate(() => { window.__bd.value = "23555271"; }); await sleep(700);
    let rr = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH1"); const sel = document.getElementById("g19RotaSel"); const inp = document.getElementById("rotameter"); return { rota: t.rotameter, sel: sel && sel.value, inp: inp && inp.value, modal: !!document.getElementById("scanModal"), audit: (t.audit || []).filter(a => a.action === "Changed Rotameter").map(a => a.detail), note: (document.getElementById("rotameterNote") || {}).textContent || "", all: !!document.getElementById("rotameterAll"), allDisabled: (document.getElementById("rotameterAll") || {}).disabled }; });
    let tr = await tracks(page);
    check(L("R1 live scan 23555271 selects 'SKC (375-0550) 23555271' on the sample (picker + input), audited, camera stopped"), rr.rota === "SKC (375-0550) 23555271" && (!rr.sel || rr.sel === rr.rota) && rr.inp === rr.rota && !rr.modal && rr.audit.some(d => /scanned \(matched SKC \(375-0550\) 23555271/.test(d)) && tr.every(s => s === "ended"), { rr, tr });
    check(L("R1 calibration note and 'Use this Rotameter for all airborne samples' still shown/enabled after scan"), /cal due/i.test(rr.note) && rr.all && rr.allDisabled === false, rr);
    await page.screenshot({ path: path.join(SHOTS, vp + "-r1-hygiene-rotameter-scanned.png") });
    /* calibration-due warning preserved: HF30LPM-01 due 2024 */
    await page.evaluate(() => { window.__bd.value = ""; });   /* clear the previous barcode so it is not re-read the instant the camera starts */
    await page.click("#btnRotaScan"); await sleep(400);
    await page.evaluate(() => { window.__bd.value = "HF30LPM-01"; }); await sleep(700);
    rr = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH1"); return { rota: t.rotameter, note: (document.getElementById("rotameterNote") || {}).innerHTML || "" }; });
    check(L("R1 scanned overdue rotameter HF30LPM-01 keeps the existing calibration-due warning"), rr.rota === "HF30LPM-01" && /pump-warn/.test(rr.note) && /calibration due 27\/04\/2024/i.test(rr.note), rr);
    await page.screenshot({ path: path.join(SHOTS, vp + "-r1-hygiene-cal-due-warning.png") });
    /* unknown code fallback: typed in the modal, no camera */
    await page.evaluate(() => { window.__bd.value = ""; });
    await page.click("#btnRotaScan"); await sleep(300);
    await page.evaluate(() => { envssScan.stopCam(); });
    await page.type("#scnManual", "ZZ-999-ROTA"); await page.click("#scnLookup"); await sleep(300);
    rr = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH1"); const sel = document.getElementById("g19RotaSel"); return { rota: t.rotameter, selTxt: sel ? sel.options[sel.selectedIndex].text : "", note: (document.getElementById("rotameterNote") || {}).textContent || "", scanNote: (document.getElementById("scnRotaNote") || {}).textContent || "", audit: (t.audit || []).filter(a => /not in the rotameter list; free text kept/.test(a.detail || "")).map(a => a.detail).pop(), modal: !!document.getElementById("scanModal") }; });
    check(L("R1 unknown rotameter code is kept as typed free text, with a clear note, audited"), rr.rota === "ZZ-999-ROTA" && /not in the rotameter list/i.test(rr.scanNote) && /free text/.test(rr.audit || "") && !rr.modal, rr);
    await page.screenshot({ path: path.join(SHOTS, vp + "-r1-unknown-rotameter-note.png") });
    /* manual entry still works */
    await page.evaluate(() => { const sel = document.getElementById("g19RotaSel"); if (sel) { sel.value = "3338"; sel.dispatchEvent(new Event("change", { bubbles: true })); } }); await sleep(250);
    check(L("R1 manual rotameter pick still works after scanning"), (await page.evaluate(() => db.trains.find(x => x.id === "TH1").rotameter)) === "3338");
    /* exclusions */
    await page.evaluate(() => openTrain("TP1")); await sleep(250);
    check(L("R1 passive badge sample has no rotameter Scan button"), !(await has("btnRotaScan")));
    await page.evaluate(() => openTrain("TA0")); await sleep(250);
    check(L("R1 AFM field blank (0) has no rotameter Scan button"), !(await has("btnRotaScan")));
    /* AFM sample row + event */
    await page.evaluate(() => openTrain("TA2")); await sleep(300);
    const ab = await page.evaluate(() => { const b = document.getElementById("btnRotaScan"); return b ? { text: b.textContent, near: /rotameter/i.test((b.parentElement || {}).textContent || "") } : null; });
    check(L("R2 AFM sample row shows a Scan button beside the event rotameter line"), ab && ab.text === "Scan" && ab.near, ab);
    await page.screenshot({ path: path.join(SHOTS, vp + "-r2-afm-sample-rotameter-scan.png") });
    await page.click("#btnRotaScan"); await sleep(450);
    await page.evaluate(() => { window.__bd.value = "ENVSS:ROTA:4435"; }); await sleep(700);
    const ae = await page.evaluate(() => { const ev = eventById("EA"); return { rota: ev.rotameter, t1: db.trains.find(x => x.id === "TA1").rotameter, t2: db.trains.find(x => x.id === "TA2").rotameter, blank: db.trains.find(x => x.id === "TA0").rotameter, audit: (ev.audit || []).some(a => /Rotameter 4435 scanned/.test(a.detail || "")), page: view.page, tid: view.trainId, modal: !!document.getElementById("scanModal") }; });
    tr = await tracks(page);
    check(L("R2 AFM live scan ENVSS:ROTA:4435 sets the event rotameter (copied to its pump samples, not the blank), audited, back on the sample"), ae.rota === "4435" && ae.t2 === "4435" && !ae.blank && ae.audit && ae.page === "train" && ae.tid === "TA2" && !ae.modal && tr.every(s => s === "ended"), { ae, tr });
    await page.evaluate(() => openEvent("EA")); await sleep(300);
    check(L("R2 AFM event rotameter picker also has a Scan button"), await has("btnEvRotaScan"));
    /* home modal: rotameter chip, QR URL, prefixes */
    await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(200);
    await page.click("#btnScanHome"); await sleep(300);
    check(L("R3 home Scan modal has a Rotameter chip"), await page.evaluate(() => !!document.querySelector('#scanModal [data-scn-kind="rota"]')));
    await page.evaluate(() => { envssScan.stopCam(); });
    await page.click('[data-scn-kind="rota"]');
    await typeLookup(page, "4435");
    let hm = await page.evaluate(() => ({ found: (document.getElementById("scnRotaFound") || {}).innerText || "", warn: !!document.querySelector("#scnRotaFound.scn-warn"), using: (document.getElementById("scnRotaUsing") || {}).textContent || "", txt: (document.getElementById("scnResult") || {}).innerText || "", modal: !!document.getElementById("scanModal") }));
    check(L("R3 home: rotameter 4435 (Rotameter chip) shows the rotameter, its cal status, and open AFM event EA using it"), /Rotameter 4435/.test(hm.found) && /0019406-AFM-001/.test(hm.txt) && /using rotameter/.test(hm.using) && hm.modal, hm);
    await page.screenshot({ path: path.join(SHOTS, vp + "-r3-home-rotameter-lookup.png") });
    const ai = await page.evaluate(() => [...document.querySelectorAll("[data-scn-rassign]")].findIndex(b => /0019406-HYG-001/.test(b.closest(".scn-hit").innerText)));
    check(L("R3 home: offers open AFM / airborne events to assign the rotameter (hygiene EH listed)"), ai >= 0);
    if (ai >= 0) {
      await page.click('[data-scn-rassign="' + ai + '"]'); await sleep(200);
      const opts = await page.evaluate(() => ({ ev: !!document.querySelector("[data-scn-revall]"), samples: [...document.querySelectorAll("[data-scn-rsample]")].map(b => b.dataset.scnRsample) }));
      check(L("R3 assign lists 'Set on event' and the airborne samples (not passive / noise)"), opts.ev && opts.samples.includes("TH2") && !opts.samples.includes("TP1") && !opts.samples.includes("TN1"), opts);
      await page.click('[data-scn-rsample="TH2"]'); await sleep(250);
      const asg = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH2"); return { rota: t.rotameter, audit: (t.audit || []).some(a => a.action === "Changed Rotameter" && /4435/.test(a.detail)), page: view.page, tid: view.trainId }; });
      check(L("R3 'Put on this sample' sets rotameter 4435 on TH2, audited, opens it"), asg.rota === "4435" && asg.audit && asg.page === "train" && asg.tid === "TH2", asg);
    }
    /* auto: rotameter serial that is not a pump is recognised */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(200);
    await typeLookup(page, "ENVSS:ROTA:HF30LPM-01");
    hm = await page.evaluate(() => ({ found: (document.getElementById("scnRotaFound") || {}).innerText || "", warn: !!document.querySelector("#scnRotaFound.scn-warn") }));
    check(L("R3 prefixed ENVSS:ROTA:HF30LPM-01 recognised as rotameter with its calibration-due warning"), /Rotameter HF30LPM-01/.test(hm.found) && /calibration due 27\/04\/2024/i.test(hm.found) && hm.warn, hm);
    await page.evaluate(() => { envssScan.close(); envssScan.open({ camera: false }); }); await sleep(200);
    await typeLookup(page, "https://field.envss.com.au/field.html#scan=84274");
    let w = await where(page);
    check(L("R3 QR URL https://field.envss.com.au/field.html#scan=84274 -> pump 84274 -> opens its sample"), w.page === "train" && w.trainId === "TA1" && !w.modal, w);
    await page.evaluate(() => { envssScan.open({ camera: false }); }); await sleep(200);
    await typeLookup(page, "ENVSS:PUMP:84274");
    w = await where(page);
    check(L("R3 prefixed ENVSS:PUMP:84274 -> opens its sample"), w.page === "train" && w.trainId === "TA1" && !w.modal, w);
    await page.evaluate(() => { envssScan.open({ camera: false }); }); await sleep(200);
    await typeLookup(page, "ENVSS:COWL:13917");
    w = await where(page);
    check(L("R3 prefixed ENVSS:COWL:13917 -> opens its sample"), w.page === "train" && w.trainId === "TA1" && !w.modal, w);
    await page.evaluate(() => { envssScan.open({ camera: false }); }); await sleep(200);
    await typeLookup(page, "3338");
    hm = await page.evaluate(() => ({ found: (document.getElementById("scnRotaFound") || {}).innerText || "" }));
    check(L("R3 bare rotameter serial 3338 (Pump or cowl mode) auto-recognised as rotameter"), /Rotameter 3338/.test(hm.found), hm);
    check(L("R no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* #scan=<value> landing */
  for (const [hash, want] of [["#scan=84274", { page: "train", id: "TA1" }], ["#scan=ENVSS%3AROTA%3A3338", { rota: "3338" }]]) {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
    await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
    await page.evaluateOnNewDocument(INIT); mockSupabase(page, store(), {});
    await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
    await page.evaluate(seed, { P1: P1.id, P2: P2.id });
    await page.goto(url + "/field.html" + hash, { waitUntil: "networkidle0" }); await sleep(2500);
    await page.evaluate(seed, { P1: P1.id, P2: P2.id }); await sleep(800);
    const s = await page.evaluate(() => ({ page: view.page, tid: view.trainId, hash: location.hash, modal: !!document.getElementById("scanModal"), found: (document.getElementById("scnRotaFound") || {}).innerText || "" }));
    if (want.id) check(L("R3 landing on field.html" + hash + " opens the scanner and looks up 84274 -> sample"), s.page === "train" && s.tid === want.id && !s.modal && s.hash === "", s);
    else check(L("R3 landing on field.html" + hash + " opens the scanner and looks up rotameter 3338"), s.modal && /Rotameter 3338/.test(s.found) && s.hash === "", s);
    await ctx.close();
  }
}

/* ===== v48.24.0 fleet QR asset codes (John, 12 Dec 2026): https://eq.envss.com.au/ENVSS-<PREFIX>-<ID> and bare ENVSS-<PREFIX>-<ID>
   home Scan / typed / photo / #scan launch -> equipment card with a same-tab link to https://eq.envss.com.au/<ASSET_CODE>;
   sample-row rotameter / DU scans take the bare serial. ===== */
const PARSE_CASES = [
  ["https://eq.envss.com.au/ENVSS-PMP-84274", "ENVSS-PMP-84274", "PMP", "84274"],
  ["http://eq.envss.com.au/ENVSS-PMP-84274", "ENVSS-PMP-84274", "PMP", "84274"],
  ["eq.envss.com.au/ENVSS-PMP-84274", "ENVSS-PMP-84274", "PMP", "84274"],
  ["https://eq.envss.com.au/ENVSS-PMP-84274/", "ENVSS-PMP-84274", "PMP", "84274"],
  ["https://EQ.ENVSS.COM.AU/envss-pmp-84274?src=qr#x", "ENVSS-PMP-84274", "PMP", "84274"],
  ["https://eq.envss.com.au/ENVSS-PMP-84274#top", "ENVSS-PMP-84274", "PMP", "84274"],
  ["  ENVSS-PMP-84274  ", "ENVSS-PMP-84274", "PMP", "84274"],
  ["envss-pmp-84274", "ENVSS-PMP-84274", "PMP", "84274"],
  ["ENVSS-DST-00123", "ENVSS-DST-00123", "DST", "00123"],
  ["ENVSS-NSE-00685", "ENVSS-NSE-00685", "NSE", "00685"],
  ["ENVSS-NSED-1234", "ENVSS-NSED-1234", "NSED", "1234"],
  ["ENVSS-ROT-23555271", "ENVSS-ROT-23555271", "ROT", "23555271"],
  ["https://eq.envss.com.au/ENVSS-ROT-23555271", "ENVSS-ROT-23555271", "ROT", "23555271"],
  ["ENVSS-ENV-M-001", "ENVSS-ENV-M-001", "ENV-M", "001"],
  ["https://eq.envss.com.au/ENVSS-ENV-M-001", "ENVSS-ENV-M-001", "ENV-M", "001"],
  ["ENVSS-ENVM-002", "ENVSS-ENVM-002", "ENVM", "002"],
  ["ENVSS-VEH-1ABC234", "ENVSS-VEH-1ABC234", "VEH", "1ABC234"],
  ["ENVSS-PMP-A038169", "ENVSS-PMP-A038169", "PMP", "A038169"],
  ["field.html#scan=https%3A%2F%2Feq.envss.com.au%2FENVSS-PMP-84274", "ENVSS-PMP-84274", "PMP", "84274"],
  ["ENVSS-XYZ-77", "ENVSS-XYZ-77", "XYZ", "77"]
].concat(["CHG","CYC","MIC","VIB","STN","LOG","MDM","BAT","SOL","REG","SNS","GWM","DOS","SLM","HYG","THM","CAL","GEN","CMP","PHN"].map(p => ["https://eq.envss.com.au/ENVSS-" + p + "-10" + p.length, "ENVSS-" + p + "-10" + p.length, p, "10" + p.length]));
const LEGACY_CASES = [["84274", "84274", ""], ["DU962561", "DU962561", ""], ["13917", "13917", ""], ["ENVSS:PUMP:84274", "84274", "pump"], ["ENVSS:ROTA:23555271", "23555271", "rota"],
  ["ENVSS:COWL:13917", "13917", "cowl"], ["ENVSS:DU:DU962561", "DU962561", "cowl"], ["ENVSS-PUMP-84274", "84274", "pump"], ["https://johnbreed.github.io/envss-field/field.html#scan=84274", "84274", ""],
  ["field.html?scan=84274", "84274", ""], ["#scan:13917", "13917", ""], ["ENVSS84274", "84274", ""]];
for (const vp of vps) {
  const L = s => vp + ": A " + s;
  {
    const { page, ctx } = await open(vp);
    await page.evaluate(() => { window.__opens = []; window.open = function (u) { window.__opens.push(String(u)); return null; }; window.__eqRoutes = []; window.__envssEqRoute = u => window.__eqRoutes.push(u); });
    /* parser */
    const pr = await page.evaluate((cases, legacy) => ({
      a: cases.map(c => { const r = envssScan.parseCode(c[0]); return { in: c[0], ok: r.isAssetCode === true && r.assetCode === c[1] && r.prefix === c[2] && r.serial === c[3] && r.eqUrl === "https://eq.envss.com.au/" + c[1] && r.code === c[3].toUpperCase(), r }; }),
      l: legacy.map(c => { const r = envssScan.parseCode(c[0]); return { in: c[0], ok: !r.isAssetCode && r.code === c[1] && r.hint === c[2], r }; })
    }), PARSE_CASES, LEGACY_CASES);
    const badA = pr.a.filter(x => !x.ok), badL = pr.l.filter(x => !x.ok);
    check(L("parseCode: " + PARSE_CASES.length + " eq.envss.com.au URL / bare ENVSS-<PREFIX>-<ID> forms (all 3-letter prefixes, NSED, ENV-M, ENVM, generic) -> assetCode, prefix, serial, eqUrl"), !badA.length, badA);
    check(L("parseCode: https://eq.envss.com.au/ENVSS-PMP-84274 -> assetCode ENVSS-PMP-84274, prefix PMP, serial 84274, isAssetCode true"), pr.a[0].ok, pr.a[0]);
    check(L("parseCode: " + LEGACY_CASES.length + " legacy forms unchanged (#scan=, ?scan=, #scan:, ENVSS:PUMP/ROTA/COWL/DU, ENVSS-PUMP-, bare serial / cowl / DU)"), !badL.length, badL);
    const cats = await page.evaluate(() => ["ENVSS-PMP-1", "ENVSS-DST-1", "ENVSS-NSE-1", "ENVSS-ROT-1", "ENVSS-ENV-M-1", "ENVSS-VEH-1", "ENVSS-QQQ-1"].map(c => envssScan.parseCode(c).category));
    check(L("category labels (Sampling Pump, Dust Monitor, Environmental Noise Monitor, Rotameter, Environmental Monitor, Vehicle, generic)"), JSON.stringify(cats) === JSON.stringify(["Sampling Pump", "Dust Monitor", "Environmental Noise Monitor", "Rotameter", "Environmental Monitor", "Vehicle", "ENVSS Equipment"]), cats);
    /* home typed full URL */
    await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(200);
    await page.click("#btnScanHome"); await sleep(400);
    await typeLookup(page, "https://eq.envss.com.au/ENVSS-PMP-84274");
    const card = () => page.evaluate(() => { const a = document.getElementById("scnEqOpen"); const c = document.getElementById("scnAsset"); return { card: c && c.dataset.asset, cat: (document.getElementById("scnAssetCat") || {}).textContent || "", href: a && a.getAttribute("href"), target: a && a.getAttribute("target"), find: !!document.getElementById("scnEqFind"), page: view.page, modal: !!document.getElementById("scanModal"), st: envssScan.state(), opens: window.__opens.slice(), routes: window.__eqRoutes.slice() }; });
    let c = await card();
    check(L("typed https://eq.envss.com.au/ENVSS-PMP-84274 on home Scan -> equipment card ENVSS-PMP-84274 · Sampling Pump · serial 84274"), c.card === "ENVSS-PMP-84274" && /Sampling Pump · serial 84274/.test(c.cat) && c.modal, c);
    check(L("routes to https://eq.envss.com.au/ENVSS-PMP-84274 (primary same-tab link, test hook, state.asset.url), no window.open / popup"), c.href === "https://eq.envss.com.au/ENVSS-PMP-84274" && c.target === "_self" && c.routes.slice(-1)[0] === "https://eq.envss.com.au/ENVSS-PMP-84274" && c.st.asset && c.st.asset.url === c.href && c.opens.length === 0, c);
    check(L("asset scan does not jump into a field sample on its own; 'Find in field samples' offered"), c.page === "dash" && c.find, c);
    await page.screenshot({ path: path.join(SHOTS, vp + "-a1-eq-asset-card.png") });
    await page.click("#scnEqFind"); await sleep(300);
    let w = await where(page);
    check(L("'Find in field samples' on ENVSS-PMP-84274 -> pump 84274 -> opens its running sample (TA1)"), w.page === "train" && w.trainId === "TA1" && !w.modal, w);
    /* live camera lock on the QR URL */
    await page.evaluate(() => { view.page = "dash"; render(); }); await sleep(200);
    await page.click("#btnScanHome"); await sleep(500);
    await page.evaluate(() => { window.__bd.value = "https://eq.envss.com.au/ENVSS-PMP-84274"; }); await sleep(700);
    c = await card(); let tr = await tracks(page);
    check(L("live camera QR https://eq.envss.com.au/ENVSS-PMP-84274 -> same equipment card + route, camera stopped"), c.card === "ENVSS-PMP-84274" && c.href === "https://eq.envss.com.au/ENVSS-PMP-84274" && !c.st.active && tr.every(s => s === "ended"), { c, tr });
    await page.evaluate(() => { window.__bd.value = ""; });
    /* photo fallback */
    await page.evaluate(() => { envssScan.close(); envssScan.open({ camera: false }); window.__bd.value = "https://eq.envss.com.au/ENVSS-DST-00123"; }); await sleep(200);
    const fi = await page.$("#scnPhoto"); await fi.uploadFile(PNG); await sleep(600);
    c = await card();
    check(L("Scan from photo of https://eq.envss.com.au/ENVSS-DST-00123 -> Dust Monitor card -> https://eq.envss.com.au/ENVSS-DST-00123"), c.card === "ENVSS-DST-00123" && /Dust Monitor/.test(c.cat) && c.href === "https://eq.envss.com.au/ENVSS-DST-00123", c);
    await page.evaluate(() => { window.__bd.value = ""; });
    /* typed bare codes */
    for (const [code, cat] of [["ENVSS-PMP-84274", "Sampling Pump"], ["ENVSS-DST-00123", "Dust Monitor"], ["ENVSS-NSE-00685", "Environmental Noise Monitor"], ["ENVSS-NSED-1234", "Environmental Noise Monitor"], ["ENVSS-ROT-23555271", "Rotameter"], ["ENVSS-ENV-M-001", "Environmental Monitor"], ["ENVSS-VEH-1ABC234", "Vehicle"]]) {
      await page.evaluate(() => { envssScan.close(); envssScan.open({ camera: false }); }); await sleep(150);
      await typeLookup(page, code);
      c = await card();
      check(L("typed bare " + code + " -> " + cat + " card -> https://eq.envss.com.au/" + code), c.card === code && c.cat.indexOf(cat) === 0 && c.href === "https://eq.envss.com.au/" + code && c.target === "_self" && c.routes.slice(-1)[0] === c.href, c);
    }
    check(L("no window.open used by any asset route"), (await page.evaluate(() => window.__opens.length)) === 0);
    /* legacy hyphen form still a pump lookup */
    await page.evaluate(() => { envssScan.close(); envssScan.open({ camera: false }); }); await sleep(150);
    await typeLookup(page, "ENVSS-PUMP-84274");
    w = await where(page);
    check(L("legacy ENVSS-PUMP-84274 still opens pump 84274's sample (not an asset card)"), w.page === "train" && w.trainId === "TA1" && !w.modal, w);
    /* sample-row rotameter scan with an eq ROT sticker */
    await page.evaluate(() => {
      const pid = db.projects[0].id;
      const EH = { id: "EH", projectId: pid, type: "hygiene", stage: "planned", date: "2026-12-12", code: "0019406-HYG-001", uploadReady: false, operators: [], rotameter: "" };
      db.events.push(EH);
      const t = Object.assign(fibreTrainRecord(EH, 1, "airborne_personal"), { id: "TH1", contaminantId: "RES", mode: "personal" }); db.trains.push(t);
      persist();
    });
    await page.evaluate(() => openTrain("TH1")); await sleep(300);
    await page.click("#btnRotaScan"); await sleep(450);
    await page.evaluate(() => { window.__bd.value = "https://eq.envss.com.au/ENVSS-ROT-23555271"; }); await sleep(700);
    let rr = await page.evaluate(() => { const t = db.trains.find(x => x.id === "TH1"); return { rota: t.rotameter, inp: (document.getElementById("rotameter") || {}).value, modal: !!document.getElementById("scanModal"), audit: (t.audit || []).filter(a => a.action === "Changed Rotameter").map(a => a.detail), page: view.page }; });
    check(L("sample-row rotameter Scan of https://eq.envss.com.au/ENVSS-ROT-23555271 fills the bare serial (SKC (375-0550) 23555271), audited, no asset card"), rr.rota === "SKC (375-0550) 23555271" && rr.inp === rr.rota && !rr.modal && rr.page === "train" && rr.audit.some(d => /scanned \(matched SKC \(375-0550\) 23555271/.test(d)), rr);
    await page.evaluate(() => { window.__bd.value = ""; });
    /* AFM event rotameter with a typed eq URL */
    await page.evaluate(() => openTrain("TA2")); await sleep(300);
    await page.click("#btnRotaScan"); await sleep(400);
    await typeLookup(page, "eq.envss.com.au/ENVSS-ROT-4435/");
    await sleep(300);
    const ae = await page.evaluate(() => ({ rota: eventById("EA").rotameter, modal: !!document.getElementById("scanModal") }));
    check(L("AFM sample-row rotameter typed eq.envss.com.au/ENVSS-ROT-4435/ sets event rotameter 4435"), ae.rota === "4435" && !ae.modal, ae);
    /* DU row scan with an eq code keeps the bare value */
    await page.evaluate(() => { const t = db.trains.find(x => x.id === "TA2"); const inp = document.createElement("input"); document.body.appendChild(inp); window.__duIn = inp; envssScan.openRow(t, inp); }); await sleep(300);
    await typeLookup(page, "https://eq.envss.com.au/ENVSS-CYC-DU970009");
    const du = await page.evaluate(() => ({ du: db.trains.find(x => x.id === "TA2").duSerial, box: window.__duIn.value, modal: !!document.getElementById("scanModal") }));
    check(L("sample-row DU scanner given an eq URL fills the bare serial, no asset card"), du.du === "DU970009" && du.box === "DU970009" && !du.modal, du);
    /* home Rotameter asset -> Find -> rotameter view */
    await page.evaluate(() => { view.page = "dash"; render(); envssScan.open({ camera: false }); }); await sleep(200);
    await typeLookup(page, "ENVSS-ROT-4435");
    await page.click("#scnEqFind"); await sleep(300);
    const hr = await page.evaluate(() => (document.getElementById("scnRotaFound") || {}).innerText || "");
    check(L("home ENVSS-ROT-4435 -> 'Find in field samples' -> rotameter 4435 lookup"), /Rotameter 4435/.test(hr), hr);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* #scan=<eq URL> launch */
  for (const hash of ["#scan=https%3A%2F%2Feq.envss.com.au%2FENVSS-PMP-84274", "#scan=ENVSS-PMP-84274"]) {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
    await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
    await page.evaluateOnNewDocument(INIT); mockSupabase(page, store(), {});
    await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
    await page.goto(url + "/field.html" + hash, { waitUntil: "networkidle0" }); await sleep(2500);
    const s = await page.evaluate(() => ({ card: (document.getElementById("scnAsset") || {}).dataset ? document.getElementById("scnAsset").dataset.asset : "", href: (document.getElementById("scnEqOpen") || { getAttribute: () => "" }).getAttribute("href"), hash: location.hash }));
    check(L("landing on field.html" + hash + " -> equipment card ENVSS-PMP-84274 -> https://eq.envss.com.au/ENVSS-PMP-84274, hash cleared"), s.card === "ENVSS-PMP-84274" && s.href === "https://eq.envss.com.au/ENVSS-PMP-84274" && s.hash === "", s);
    check(L("no page errors on " + hash), page.errs.length === 0, page.errs);
    await ctx.close();
  }
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
