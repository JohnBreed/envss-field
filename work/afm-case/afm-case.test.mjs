/* AFM case / stand on static samples and AFM event samples (feature/afm-case, v48.30.0, 15 Dec 2026, John).
   One field "AFM case / stand" (stand + case = one unit; label codes ENVSS-AFM-C### / ENVSS-AFM-S###); scan (live / photo / typed) or type; ONE pumped sample per case / stand,
   static passive badges may share; no "same stand for all"; stored as afmCase on the sample, synced in envss_trains.payload; CSV last column.
   Usage: ROOT=<worktree> node work/afm-case/afm-case.test.mjs [chromebook]   (Supabase mocked; no production calls, no CoC / email) */
import fs from "fs"; import path from "path"; import os from "os";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const SHOTS = process.env.SHOTS || "/workspace/afm-case-work/shots";
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 500) : "")); }
const NOW = new Date().toISOString();
const PNG = path.join(os.tmpdir(), "afm-case-1x1.png");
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
  const st = store();
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.accept = false;
  page.on("dialog", async dl => { page.dialogs.push(dl.message()); if (page.accept) await dl.accept(); else await dl.dismiss().catch(() => {}); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  await page.evaluateOnNewDocument(INIT);
  mockSupabase(page, st, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.goto(url + "/field.html", { waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(() => { try { window.pullActivity = async function () {}; } catch (e) {} });
  await page.evaluate(seed, { P1: P1.id });
  await sleep(150);
  return { page, ctx, st };
}
/* Day 2026-12-15 (all samples), day shift unless said. Hygiene EH1 / EH2 (two events, same day), AFM EA / EA2.
   HS1..HS3 static pumped; HPASS / HPASS2 static passive badges; HP1 personal pumped; HBL field blank; HNO noise; HSN static night shift; HSY static previous day;
   HEND static ended (case C020, locked); HFULL static pumped, every START field filled; A0 AFM blank; A1..A3 AFM pump (EA); A4 AFM pump (EA2). */
function seed(x) {
  const ev = (id, code, date, extra) => Object.assign({ id, projectId: x.P1, type: "hygiene", stage: "planned", date, code, multiDay: false, notes: "", uploadReady: false, operators: [], protocol: "background", taskDesc: "", audit: [] }, extra || {});
  const EH1 = ev("EH1", "0019406-HYG-001", "2026-12-15"), EH2 = ev("EH2", "0019406-HYG-002", "2026-12-15");
  const EA = ev("EA", "0019406-AFM-001", "2026-12-15", { type: "fibre" }), EA2 = ev("EA2", "0019406-AFM-002", "2026-12-15", { type: "fibre" });
  [EH1, EH2, EA, EA2].forEach(e => { if (!db.events.some(y => y.id === e.id)) db.events.push(e); });
  const mk = (e, no, kind, id, f) => { const t = fibreTrainRecord(e, no, kind); Object.assign(t, { id, contaminantId: kind.startsWith("noise") ? "NOISE" : "RES", mode: (kind === "airborne_static" || f && f.mode) ? "static" : "personal", shiftDate: "2026-12-15", shiftKind: "day" }, f || {}); if (!db.trains.some(y => y.id === id)) db.trains.push(t); return t; };
  mk(EH1, 1, "airborne_static", "HS1"); mk(EH1, 2, "airborne_static", "HS2"); mk(EH2, 1, "airborne_static", "HS3");
  mk(EH1, 3, "airborne_passive", "HPASS", { mode: "static", badgeId: "PB1001" }); mk(EH1, 4, "airborne_passive", "HPASS2", { mode: "static", badgeId: "PB1002" });
  mk(EH1, 5, "airborne_personal", "HP1"); mk(EH1, 6, "blank", "HBL", { mediaId: "IESS90" }); mk(EH1, 7, "noise_personal", "HNO");
  mk(EH1, 8, "airborne_static", "HSN", { shiftKind: "night" }); mk(EH1, 9, "airborne_static", "HSY", { shiftDate: "2026-12-14" });
  mk(EH1, 10, "airborne_static", "HEND", { afmCase: "ENVSS-AFM-C020", pumpSerial: "55001", headId: "IESS09", mediaId: "IESS09A", startFlow: "2.0", endFlow: "2.0", status: "ended", startAt: new Date(Date.now() - 8 * 3600e3).toISOString(), endAt: new Date(Date.now() - 6 * 3600e3).toISOString() });
  mk(EH2, 2, "airborne_static", "HFULL", { pumpSerial: "84274", headId: "IESS01", mediaId: "IESS01A", startFlow: "2.0", location: "Site gate", contaminantId: "RES" });
  const a0 = fibreTrainRecord(EA, 0, "blank"); a0.id = "A0"; a0.cowlNo = "11111"; a0.mediaId = "11111"; a0.shiftDate = "2026-12-15";
  const af = (e, no, id, cowl) => { const t = fibreTrainRecord(e, no, "fibre_static"); Object.assign(t, { id, cowlNo: cowl, mediaId: cowl, shiftDate: "2026-12-15" }); return t; };
  [a0, af(EA, 1, "A1", "13911"), af(EA, 2, "A2", "13912"), af(EA, 3, "A3", "13913"), af(EA2, 1, "A4", "13914")].forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); });
  persist();
}
const where = page => page.evaluate(() => ({ page: view.page, trainId: view.trainId || "", modal: !!document.getElementById("scanModal") }));
const tracks = page => page.evaluate(() => (window.__streams || []).map(s => s.getTracks().map(t => t.readyState)).flat());
const rec = (page, id) => page.evaluate(i => { const t = db.trains.find(x => x.id === i); const inp = document.getElementById("afmCase");
  return { code: t.afmCase || "", input: inp ? inp.value : null, aud: (t.audit || []).filter(a => /AFM case/i.test(a.action)).map(a => a.action + ": " + a.detail), started: !!t.startAt, status: t.status }; }, id);
async function openSample(page, id) { await page.evaluate(i => { if (window.envssScan) envssScan.close(); openTrain(i); }, id); await sleep(300); }
async function typeIn(page, v) { await page.evaluate(() => { const i = document.getElementById("scnManual"); i.value = ""; }); await page.type("#scnManual", v); await page.click("#scnLookup"); await sleep(350); }
const noteOf = (page, id) => page.evaluate(i => (document.getElementById(i) || {}).innerText || "", id);
async function scanTyped(page, id, v) { await openSample(page, id); for (let k = 0; k < 4; k++) { try { await page.evaluate(() => { const b = document.getElementById("btnCaseScan"); if (b) b.scrollIntoView({ block: "center" }); }); await sleep(120); await page.click("#btnCaseScan"); } catch (e) {} await sleep(300); if (await page.evaluate(() => !!document.getElementById("scnManual"))) break; }   /* a periodic re-render can swap the button between mousedown and mouseup: click again */
  await page.evaluate(() => envssScan.stopCam()); await typeIn(page, v); }
const L = s => vp + ": " + s;
const C = n => "ENVSS-AFM-C" + String(n).padStart(3, "0"), S = n => "ENVSS-AFM-S" + String(n).padStart(3, "0");

/* ---------- A. code parsing (pure) ---------- */
{
  const { page, ctx } = await open();
  const P = raw => page.evaluate(r => { const x = envssAfmCase.parse(r); return { code: x.code || "", kind: x.kind || "", err: x.err || "" }; }, raw);
  const accept = [["https://eq.envss.com.au/ENVSS-AFM-C001", C(1), "case"], ["http://eq.envss.com.au/ENVSS-AFM-C030/", C(30), "case"], ["eq.envss.com.au/ENVSS-AFM-S001?x=1", S(1), "stand"],
    ["ENVSS-AFM-S010", S(10), "stand"], ["  envss-afm-s010 ", S(10), "stand"], ["C005", C(5), "case"], ["s012", S(12), "stand"], ["AFM-C003", C(3), "case"], ["ENVSS-AFM-S019", S(19), "stand"],
    ["field.html#scan=https%3A%2F%2Feq.envss.com.au%2FENVSS-AFM-C002", C(2), "case"], ["https://eq.envss.com.au/ENVSS-AFM-S027#top", S(27), "stand"]];
  for (const [raw, code, kind] of accept) { const x = await P(raw); check(L("A1 '" + raw + "' -> " + code + " (" + kind + ")"), x.code === code && x.kind === kind && !x.err, x); }
  const refuse = [["ENVSS-PMP-84274", /Sampling Pump, not an AFM case/], ["84274", /cowl number or a pump serial/], ["13917", /cowl number or a pump serial/], ["DU962561", /not an AFM case/], ["IESS01", /not an AFM case/],
    ["ENVSS-ROT-0935", /Rotameter, not an AFM case/], ["ENVSS-STN-S05", /Station, not an AFM case/], ["S01", /not an AFM case/], ["C0012", /not an AFM case/], ["ENVSS-AFM-X001", /not an AFM case \(C###\) or stand \(S###\)/],
    ["ENVSS-AFM-C01", /not an AFM case \(C###\)/], ["ENVSS-AFM-C001-X", /not an AFM case \(C###\)/], ["", /Type or scan/], ["https://eq.envss.com.au/", /Type or scan/], ["ENVSS:PUMP:84279", /not an AFM case/], ["R001", /not an AFM case/], ["A038169", /not an AFM case/]];
  for (const [raw, re] of refuse) { const x = await P(raw); check(L("A2 '" + raw + "' refused: " + re), !x.code && re.test(x.err), x); }
  check(L("A3 the type code is one config constant (PREFIX AFM) and the field is REQUIRED before START (John, 15 Dec 2026)"), await page.evaluate(() => envssAfmCase.PREFIX === "AFM" && envssAfmCase.REQUIRED === true));
  check(L("A3 ENVSS-AFM asset code is now a known asset type 'AFM Case / Stand' (home Scan card)"), await page.evaluate(() => envssScan.parseAsset("ENVSS-AFM-C001").category === "AFM Case / Stand"));
  check(L("A no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- B. which samples get the field ---------- */
{
  const { page, ctx } = await open();
  const probe = async id => { await openSample(page, id); return page.evaluate(() => { const i = document.getElementById("afmCase"), b = document.getElementById("btnCaseScan"); if (!i) return { field: false, btn: !!b };
    i.scrollIntoView({ block: "center" }); const lab = document.querySelector('label[for="afmCase"]'); const bb = b && b.getBoundingClientRect(), ib = i.getBoundingClientRect();
    return { field: true, btn: !!b, n: document.querySelectorAll("#btnCaseScan").length, label: lab && lab.textContent, text: b && b.textContent, beside: !!b && Math.abs(bb.top - ib.top) < 40 && bb.left >= ib.right - 2, vis: ib.width > 100, help: (document.getElementById("afmCaseHelp") || {}).innerText || "", pumpBtn: !!document.getElementById("btnPumpScan") }; }); };
  let b = await probe("HS1");
  check(L("B1 static pumped hygiene sample: 'AFM case / stand' field with a Scan button beside it"), b.field && /^AFM case \/ stand(Needs answer)?$/.test(b.label) && b.btn && b.text === "Scan" && b.beside && b.vis && b.n === 1, b);
  check(L("B1 help says one pumped sample per case / stand (room for one pump)"), /One pumped sample per case \/ stand/.test(b.help) && /room for one pump/.test(b.help), b.help);
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-1-static-sample.png") });
  b = await probe("HPASS"); check(L("B2 static passive badge: field + Scan, help says it may share the pumped sample's case / stand"), b.field && b.btn && /passive badge may go on the same/.test(b.help) && !b.pumpBtn, b);
  b = await probe("A1"); check(L("B3 AFM pump sample: field + Scan beside it (next to the pump Scan)"), b.field && b.btn && b.beside && b.pumpBtn && /One pumped sample/.test(b.help), b);
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-2-afm-sample.png") });
  for (const [id, why] of [["HP1", "personal pumped"], ["HBL", "hygiene field blank"], ["HNO", "noise"], ["A0", "AFM field blank"]]) { b = await probe(id); check(L("B4 " + why + " sample: no AFM case / stand field"), !b.field && !b.btn, b); }
  await openSample(page, "HS1");
  check(L("B5 still exactly one case Scan button after re-render"), await page.evaluate(() => { render(); render(); return document.querySelectorAll("#btnCaseScan").length === 1 && document.querySelectorAll("#afmCase").length === 1; }));
  check(L("B6 existing pump Scan button on the static sample is unchanged"), await page.evaluate(() => document.querySelectorAll("#btnPumpScan").length === 1));
  check(L("B no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- C. scan + typed + audit + sync + reload ---------- */
{
  const { page, ctx, st } = await open();
  await openSample(page, "HS1");
  await page.click("#btnCaseScan"); await sleep(500);
  const m = await page.evaluate(() => ({ title: (document.querySelector("#scanModal h3") || {}).textContent, mode: envssScan.state().mode, active: envssScan.state().active, chips: document.querySelectorAll("#scanModal [data-scn-kind]").length,
    label: (document.querySelector("#scanModal label") || {}).textContent, ph: (document.getElementById("scnManual") || {}).placeholder, gum: window.__gum }));
  check(L("C1 case Scan opens the single-purpose 'Scan AFM case / stand' live viewfinder (rear camera, no chips)"), m.mode === "afmcase" && m.title === "Scan AFM case / stand" && m.active && m.chips === 0 && m.gum.video.facingMode.ideal === "environment" && /AFM case \/ stand code/.test(m.label) && /C001/.test(m.ph), m);
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-3-scan-modal.png") });
  await page.evaluate(() => { window.__bd.value = "https://eq.envss.com.au/ENVSS-AFM-C001"; }); await sleep(800);
  let r = await rec(page, "HS1"); let t = await tracks(page);
  check(L("C2 live QR https://eq.envss.com.au/ENVSS-AFM-C001 saved as ENVSS-AFM-C001 in the sample and the input; camera stopped; modal closed"), r.code === C(1) && r.input === C(1) && !(await where(page)).modal && t.every(s => s === "ended"), { r, t });
  check(L("C2 exactly one audit entry: Changed AFM case / stand, AFM case C001 scanned in Scan"), r.aud.length === 1 && /^Changed AFM case \/ stand: AFM case C001 scanned in Scan$/.test(r.aud[0]), r.aud);
  await page.evaluate(() => { window.__bd.value = ""; });
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-4-scanned-result.png") });
  /* typed in the scan box, then in the field itself (Tab fires change) */
  await scanTyped(page, "HS1", " s010 ");
  r = await rec(page, "HS1");
  check(L("C3 typed ' s010 ' in Scan -> ENVSS-AFM-S010 (stand), audited 'AFM stand S010 typed in Scan; was ENVSS-AFM-C001'"), r.code === S(10) && r.aud.length === 2 && /AFM stand S010 typed in Scan; was ENVSS-AFM-C001$/.test(r.aud[1]), r);
  await openSample(page, "HS1");
  await page.click("#afmCase", { clickCount: 3 }); await page.keyboard.type("c002"); await page.keyboard.press("Tab"); await sleep(300);
  r = await rec(page, "HS1");
  check(L("C4 typing c002 in the field and tabbing out normalises to ENVSS-AFM-C002, saves and audits once"), r.code === C(2) && r.input === C(2) && r.aud.length === 3 && /AFM case C002 typed; was ENVSS-AFM-S010$/.test(r.aud[2]), r);
  /* scan from photo */
  await page.click("#btnCaseScan"); await sleep(300);
  await page.evaluate(() => { envssScan.stopCam(); window.__bd.value = "ENVSS-AFM-S011"; });
  const fh = await page.$("#scnPhoto"); await fh.uploadFile(PNG); await sleep(700);
  r = await rec(page, "HS1");
  check(L("C5 Scan from photo reads ENVSS-AFM-S011 and saves it"), r.code === S(11) && !(await where(page)).modal, r);
  await page.evaluate(() => { window.__bd.value = ""; });
  /* refusals: nothing saved, no audit */
  const before = (await rec(page, "HS1")).aud.length;
  const refuse = [["ENVSS-PMP-84274", /Sampling Pump, not an AFM case/], ["84274", /cowl number or a pump serial/], ["13917", /cowl number or a pump serial/], ["DU962561", /not an AFM case/], ["IESS01", /not an AFM case/], ["ENVSS-ROT-0935", /Rotameter/], ["ENVSS-STN-S05", /Station/], ["S01", /not an AFM case/]];
  for (const [code, re] of refuse) {
    await page.evaluate(() => { envssScan.close(); envssScan.openCase(db.trains.find(x => x.id === "HS1"), document.getElementById("afmCase")); envssScan.stopCam(); }); await sleep(200);
    await typeIn(page, code);
    const n = await noteOf(page, "scnCaseNote"), rr = await rec(page, "HS1"), md = (await where(page)).modal;
    check(L("C6 case scan refuses " + code + ": message, case stays S011, no audit, modal stays open"), re.test(n) && /Not saved/.test(n) && rr.code === S(11) && rr.input === S(11) && rr.aud.length === before && md, { n, rr, md });
    if (code === "ENVSS-PMP-84274") await page.screenshot({ path: path.join(SHOTS, vp + "-case-5-refused-pump-code.png") });
  }
  await page.evaluate(() => envssScan.close());
  /* clearing */
  await openSample(page, "HS1");
  await page.click("#afmCase", { clickCount: 3 }); await page.keyboard.press("Backspace"); await page.keyboard.press("Tab"); await sleep(300);
  r = await rec(page, "HS1");
  check(L("C7 clearing the field removes the case / stand and audits 'Cleared AFM case / stand'"), r.code === "" && r.aud.some(a => /^Cleared AFM case \/ stand: Was ENVSS-AFM-S011/.test(a)), r);
  await scanTyped(page, "HS1", "C001");
  /* sync to Supabase (payload) + reload keeps it */
  await page.evaluate(() => flushQueue()); await sleep(600);
  const row = st.envss_trains.get("HS1");
  check(L("C8 the case / stand is in the synced sample payload (envss_trains.payload.afmCase = ENVSS-AFM-C001); no database change needed"), !!row && row.payload && row.payload.afmCase === C(1), row && row.payload && row.payload.afmCase);
  await page.evaluate(() => persist()); await sleep(300);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1500);
  await openSample(page, "HS1");
  r = await rec(page, "HS1");
  check(L("C9 after a reload the sample still has ENVSS-AFM-C001 in the record and the field"), r.code === C(1) && r.input === C(1), r);
  check(L("C no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- D. one pumped sample per case / stand ---------- */
{
  const { page, ctx } = await open();
  const set = async (id, code) => { await scanTyped(page, id, code); return rec(page, id); };
  const field = async (id, code) => { await openSample(page, id); await page.click("#afmCase", { clickCount: 3 }); await page.keyboard.type(code); await page.keyboard.press("Tab"); await sleep(300); return { r: await rec(page, id), msg: await noteOf(page, "afmCaseMsg") }; };
  let r = await set("HS1", "C001");
  check(L("D1 first pumped sample takes C001"), r.code === C(1), r);
  r = await set("HS2", "C001"); let n = await noteOf(page, "scnCaseNote");
  check(L("D2 second pumped sample, same event + shift / day: refused in Scan ('Not saved', names the other sample), no override, nothing saved"), r.code === "" && r.aud.length === 0 && /Not saved/.test(n) && /already on/.test(n) && /room for one pump/.test(n) && /HYG-001/.test(n), { r, n });
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-6-clash-refused.png") });
  check(L("D2 the refusal offers only 'Scan again' (no confirm / override button)"), await page.evaluate(() => { const b = [...document.querySelectorAll("#scanModal button")].map(x => x.textContent.trim()); return b.indexOf("Scan again") >= 0 && !b.some(x => /anyway|override|use it|ok/i.test(x)); }));
  await page.evaluate(() => envssScan.close());
  let f = await field("HS2", "c001");
  check(L("D3 typed in the field: refused, field reverts, visible warning under the field"), f.r.code === "" && f.r.input === "" && /Not saved/.test(f.msg) && /already on/.test(f.msg), f);
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-7-clash-typed.png") });
  r = await set("HS3", "C001");
  check(L("D4 same case on a pumped sample in ANOTHER event on the same day is refused too (HS3 in EH2)"), r.code === "" , r);
  r = await set("HS2", "S001");
  check(L("D5 a different stand (S001) is fine: HS2 takes S001 (clash is on the exact code)"), r.code === S(1), r);
  r = await set("HSN", "C001");
  check(L("D6 same case on a pumped sample on the NIGHT shift (no overlapping times) is allowed"), r.code === C(1), r);
  r = await set("HSY", "C001");
  check(L("D7 same case on a pumped sample on the PREVIOUS day is allowed"), r.code === C(1), r);
  /* overlapping times, different shift */
  await page.evaluate(() => { const a = db.trains.find(x => x.id === "HS1"), b = db.trains.find(x => x.id === "HSN"); const t0 = Date.now() - 3600e3; a.startAt = new Date(t0).toISOString(); a.endAt = new Date(t0 + 7200e3).toISOString(); b.afmCase = ""; b.startAt = new Date(t0 + 1800e3).toISOString(); b.endAt = new Date(t0 + 5400e3).toISOString(); persist(); });
  r = await set("HSN", "C001");
  check(L("D8 overlapping start / stop times clash even across shifts (same rule as the pump clash)"), r.code === "", r);
  await page.evaluate(() => { const a = db.trains.find(x => x.id === "HS1"), b = db.trains.find(x => x.id === "HSN"); a.startAt = ""; a.endAt = ""; b.startAt = ""; b.endAt = ""; b.afmCase = ""; persist(); });
  /* passive badges may share */
  r = await set("HPASS", "C001");
  check(L("D9 a static PASSIVE badge may take C001 (same case as the pumped sample HS1): saved, no warning"), r.code === C(1) && !/Not saved/.test(await noteOf(page, "scnCaseNote")), r);
  r = await set("HPASS2", "C001");
  check(L("D10 a second passive badge may share it too"), r.code === C(1), r);
  r = await set("HS2", "C001");
  check(L("D11 passive badges on C001 do not change the rule: HS2 (pumped) is still refused C001 because HS1 (pumped) holds it"), r.code === S(1), r);
  await page.evaluate(() => { db.trains.find(x => x.id === "HS1").afmCase = ""; db.trains.find(x => x.id === "HPASS").afmCase = "ENVSS-AFM-C002"; persist(); });
  r = await set("HS2", "C002");
  check(L("D12 a case held only by a passive badge (C002) can be taken by one pumped sample"), r.code === C(2), r);
  /* rejected / deleted samples release the case */
  await page.evaluate(() => { db.trains.find(x => x.id === "HS3").afmCase = "ENVSS-AFM-C005"; db.trains.find(x => x.id === "HS3").status = "rejected"; persist(); });
  r = await set("HS1", "C005");
  check(L("D13 a rejected sample no longer holds its case: HS1 can take C005"), r.code === C(5), r);
  await page.evaluate(() => { const x = db.trains.find(y => y.id === "HS1"); x.afmCase = ""; db.deletions.push({ id: "del1", trainId: "HS3", eventId: "EH2", at: new Date().toISOString() }); persist(); });
  r = await set("HS2", "C005");
  check(L("D14 a deleted sample no longer holds its case (HS2 takes C005)"), r.code === C(5), r);
  /* AFM events */
  r = await set("A1", "C010");
  check(L("D15 AFM sample A1 takes C010"), r.code === C(10), r);
  r = await set("A2", "C010");
  check(L("D16 second AFM pump sample in the same event refused C010"), r.code === "" && /Not saved/.test(await noteOf(page, "scnCaseNote")), r);
  r = await set("A4", "C010");
  check(L("D17 AFM pump sample in another AFM event the same day refused C010"), r.code === "", r);
  r = await set("A2", "S010"); check(L("D18 AFM sample A2 takes stand S010 (kind stand is fine)"), r.code === S(10), r);
  check(L("D19 a hygiene static pumped sample cannot take a case already on an AFM pump sample the same day (HS2 stays on C005)"), (await set("HS2", "C010")).code === C(5), null);
  check(L("D no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- E. START hold-back, AFM event check, merge race ---------- */
{
  const { page, ctx } = await open();
  await page.evaluate(() => { db.trains.find(x => x.id === "A1").afmCase = "ENVSS-AFM-C010"; db.trains.find(x => x.id === "A2").afmCase = "ENVSS-AFM-C010"; db.trains.find(x => x.id === "HPASS").afmCase = "ENVSS-AFM-C010"; persist(); });
  const info = await page.evaluate(() => { const ev = eventById("EA"); const items = afmEventChecks(ev).filter(i => i.code === "dup_afm_case"); const g = id => startGaps(db.trains.find(x => x.id === id)).filter(x => /AFM case/.test(x));
    return { n: items.length, sev: items[0] && items[0].severity, text: items[0] && items[0].text, ids: items[0] && items[0].sampleIds, blocked: afmCocBlocked(ev), a1: g("A1"), a2: g("A2"), a3: g("A3"), pass: g("HPASS") }; });
  check(L("E1 two AFM pump samples on one case (e.g. two devices picked it): AFM event check dup_afm_case is HARD and names both samples"), info.n === 1 && info.sev === "hard" && /C010/.test(info.text) && /room for one pump/.test(info.text) && info.ids.length === 2, info);
  check(L("E2 Create COC is blocked for that AFM event until it is fixed (afmCocBlocked)"), info.blocked === true, info);
  check(L("E3 START gap on both clashing samples (naming the other sample); the third pump sample has the plain required gap; none on the passive badge"), info.a1.length === 1 && info.a2.length === 1 && /already on/.test(info.a1[0]) && info.a3.length === 1 && info.a3[0] === "AFM case / stand" && info.pass.length === 0, info);
  await page.evaluate(() => { db.trains.find(x => x.id === "A2").afmCase = ""; persist(); });
  const info2 = await page.evaluate(() => ({ blocked: afmCocBlocked(eventById("EA")), a1: startGaps(db.trains.find(x => x.id === "A1")).filter(x => /AFM case/.test(x)).length }));
  check(L("E4 once one is cleared the block and the gap go away"), info2.blocked === false && info2.a1 === 0, info2);
  /* real START button on a fully filled static sample */
  await page.evaluate(() => { db.trains.find(x => x.id === "HFULL").afmCase = "ENVSS-AFM-C007"; db.trains.find(x => x.id === "HS1").afmCase = "ENVSS-AFM-C007"; persist(); });
  await openSample(page, "HFULL");
  const pre = await page.evaluate(() => (document.getElementById("preStart") || {}).textContent || "");
  check(L("E5 the 'needed before START' bar lists the case / stand clash"), /AFM case \/ stand \(ENVSS-AFM-C007 is already on/.test(pre), pre);
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-8-start-held.png") });
  page.dialogs.length = 0; await page.click("#btnStart"); await sleep(500);
  let st1 = await rec(page, "HFULL");
  check(L("E6 START is refused with the case / stand listed, nothing started"), !st1.started && page.dialogs.some(d => /Cannot start until/.test(d) && /AFM case \/ stand/.test(d)), { st1, d: page.dialogs });
  await page.evaluate(() => { db.trains.find(x => x.id === "HS1").afmCase = ""; persist(); });
  await openSample(page, "HFULL");
  page.dialogs.length = 0; await page.click("#btnStart"); await sleep(700);
  for (let k = 0; k < 3; k++) { if (await page.evaluate(() => !!document.getElementById("g19Yes"))) { await page.click("#g19Yes"); await sleep(900); } }   /* Chromebook: "Not at the pump?" laptop START confirm */
  st1 = await rec(page, "HFULL");
  check(L("E7 with the clash gone START works (running)"), st1.started && st1.status === "running" && page.dialogs.length === 0, { st1, d: page.dialogs });
  check(L("E8 (required) a pumped static sample with no case / stand has the START gap 'AFM case / stand'"), await page.evaluate(() => { const t = db.trains.find(x => x.id === "HFULL"); return startGaps(Object.assign({}, t, { afmCase: "", status: "prepped", startAt: "" })).some(x => x === "AFM case / stand"); }));
  check(L("E no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- F. scan separation + locked sample + exports ---------- */
{
  const { page, ctx } = await open();
  const open1 = async (mode, id, input) => { await openSample(page, id); await page.evaluate((m, i) => { envssScan.close(); const t = db.trains.find(x => x.id === i); if (m === "pump") envssScan.openPump(t, document.getElementById("pump")); else if (m === "head") envssScan.openHead(t, document.getElementById("head")); else if (m === "media") envssScan.openMedia(t, document.getElementById("media")); else if (m === "cowl") envssScan.openCowl(t, document.getElementById("cowlNo")); envssScan.stopCam(); }, mode, id); await sleep(200); };
  const idOf = { pump: "scnPumpNote", head: "scnHeadNote", media: "scnMediaNote", cowl: "scnCowlNote" };
  for (const [mode, id, codes] of [["pump", "HS1", ["ENVSS-AFM-C001", "ENVSS-AFM-S010", "C001", "S010"]], ["head", "HS1", ["ENVSS-AFM-C001", "C001"]], ["media", "HS1", ["ENVSS-AFM-C001", "S010"]], ["cowl", "A1", ["ENVSS-AFM-C001", "C001"]]]) {
    for (const code of codes) {
      await open1(mode, id); await typeIn(page, code);
      const note = await page.evaluate(i => (document.getElementById(i) || {}).innerText || "", idOf[mode]);
      const vals = await page.evaluate(() => { const g = i => (document.getElementById(i) || {}).value; return { pump: g("pump"), head: g("head"), media: g("media"), cowl: g("cowlNo") }; });
      const field = mode === "cowl" ? vals.cowl : vals[mode];
      check(L("F1 " + mode + " scan refuses the case / stand code " + code + " (message, field untouched)"), /Not filled in/.test(note) && /(AFM Case \/ Stand|AFM case \/ stand)/i.test(note) || (mode === "cowl" && /Not filled in/.test(note)), { note, field });
      check(L("F1 " + mode + " field unchanged after " + code), field === (mode === "cowl" ? "13911" : ""), field);
    }
  }
  /* home scan: a case code is an asset card, not a pump / cowl / head */
  await page.evaluate(() => { envssScan.close(); showHome && showHome(); }).catch(() => {});
  await page.evaluate(() => { view.page = "home"; render(); }); await sleep(300);
  await page.evaluate(() => { envssScan.open({ camera: false }); }); await sleep(200);
  await typeIn(page, "ENVSS-AFM-C001");
  const home = await page.evaluate(() => (document.getElementById("scnResult") || {}).innerText || "");
  check(L("F2 home Scan of ENVSS-AFM-C001 shows an asset card 'AFM Case / Stand' (not a pump / cowl / head)"), /AFM Case \/ Stand/.test(home) && !/Pump\b.*isn't on an open sample/i.test(home), home.slice(0, 300));
  await page.evaluate(() => envssScan.close());
  /* locked (stopped) sample */
  await openSample(page, "HEND");
  const lk = await page.evaluate(() => { const i = document.getElementById("afmCase"), b = document.getElementById("btnCaseScan"); return { ro: !!i && i.readOnly, locked: !!i && i.hasAttribute("data-g19lock"), disabled: !!b && b.disabled, v: i && i.value }; });
  check(L("F3 stopped sample: the case / stand is locked like the other answers and its Scan button is disabled"), lk.ro && lk.locked && lk.disabled && lk.v === C(20), lk);
  /* exports */
  await page.evaluate(() => { db.trains.find(x => x.id === "HS1").afmCase = "ENVSS-AFM-C003"; db.trains.find(x => x.id === "HPASS").afmCase = "ENVSS-AFM-C003"; db.trains.find(x => x.id === "A1").afmCase = "ENVSS-AFM-S012"; persist();
    window.__dl = {}; window.downloadText = (name, text) => { window.__dl[name] = text; }; window.download = (blob, name) => { blob.text().then(t => { window.__dl[name] = t; }); }; });
  await page.evaluate(() => { exportWorkbookCsvs("EH1"); exportCsv("EH1"); exportWorkbookCsvs("EA"); }); await sleep(1500);
  const ex = await page.evaluate(() => { const parse = txt => { const rows = []; let row = [], cur = "", q = false; for (let i = 0; i < txt.length; i++) { const ch = txt[i]; if (q) { if (ch === '"' && txt[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ",") { row.push(cur); cur = ""; } else if (ch === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; } else cur += ch; } if (cur || row.length) { row.push(cur); rows.push(row); } return rows; };
    const out = {}; for (const [k, v] of Object.entries(window.__dl)) { const rows = parse(v); out[k] = { head: rows[0], rows }; } return out; });
  const sm = ex["0019406-HYG-001-samples.csv"], ec = ex["0019406-HYG-001-ENVSS-Field.csv"], ea = ex["0019406-AFM-001-samples.csv"];
  const col = (x, name) => x.head.indexOf(name);
  check(L("F4 field-sheet samples.csv: afm_case_stand is the LAST column (existing columns unmoved); rows carry the code (static pumped + passive)"), sm && col(sm, "afm_case_stand") === sm.head.length - 1 && sm.head[sm.head.length - 2] === "not_used" && sm.rows.filter(r => r[0] === "0019406-HYG-001" && r[col(sm, "afm_case_stand")] === C(3)).length === 2 && sm.rows.every(r => r.length === sm.head.length || r.length === 1), sm && sm.head.slice(-3));
  check(L("F5 per-event CSV (Export CSV): afm_case_stand last column with the code"), ec && col(ec, "afm_case_stand") === ec.head.length - 1 && ec.rows.some(r => r[ec.head.length - 1] === C(3)), ec && ec.head.slice(-3));
  check(L("F6 AFM event samples.csv carries the stand S012 on the AFM pump sample"), ea && ea.rows.some(r => r[col(ea, "afm_case_stand")] === S(12)), ea && ea.head.slice(-2));
  check(L("F7 the noise sheet is unchanged (no afm_case_stand column)"), !(ex["0019406-HYG-001-noise.csv"] && ex["0019406-HYG-001-noise.csv"].head.indexOf("afm_case_stand") >= 0));
  /* row summaries */
  const tl = await page.evaluate(() => ({ s: titleLine(db.trains.find(x => x.id === "HS1")), p: titleLine(db.trains.find(x => x.id === "HPASS")), a: titleLine(db.trains.find(x => x.id === "A1")), none: titleLine(db.trains.find(x => x.id === "HS2")) }));
  check(L("F8 row summaries show 'case/stand C003' on static pumped + passive and 'case/stand S012' on the AFM sample; nothing extra when unset"), /case\/stand C003/.test(tl.s) && /case\/stand C003/.test(tl.p) && /case\/stand S012/.test(tl.a) && !/case\/stand/.test(tl.none), tl);
  check(L("F no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

/* ---------- G. REQUIRED before START (John, 15 Dec 2026) ---------- */
{
  const { page, ctx } = await open();
  const gapsOf = id => page.evaluate(i => startGaps(db.trains.find(x => x.id === i)).filter(x => /^AFM case/.test(x)), id);
  const fillStatic = id => page.evaluate(i => { const t = db.trains.find(x => x.id === i); Object.assign(t, { pumpSerial: "84274", headId: "IESS01", mediaId: "IESS01A", startFlow: "2.0", location: "Site gate", contaminantId: "RES", afmCase: "" }); persist(); }, id);
  const fillAfm = id => page.evaluate(i => { const t = db.trains.find(x => x.id === i); Object.assign(t, { pumpSerial: "84275", location: "Gate", startFlow: "2.0", afmCase: "" }); persist(); }, id);
  const goStart = async () => { page.dialogs.length = 0; await page.click("#btnStart"); await sleep(700); for (let k = 0; k < 3; k++) { if (await page.evaluate(() => !!document.getElementById("g19Yes"))) { await page.click("#g19Yes"); await sleep(900); } } };
  /* G1 which samples are held back */
  await fillStatic("HFULL"); await fillStatic("HS2"); await fillAfm("A1");
  await page.evaluate(() => { const p = db.trains.find(x => x.id === "HPASS"); p.person = { first: "Pat", occupation: "Fitter" }; persist(); });
  check(L("G1 pumped static ACA sample with no case / stand: START gap 'AFM case / stand'"), (await gapsOf("HFULL")).length === 1 && (await gapsOf("HFULL"))[0] === "AFM case / stand");
  check(L("G1 AFM event pump sample with no case / stand: START gap"), (await gapsOf("A1")).length === 1);
  check(L("G1 AFM event pump sample, other fields complete: the case / stand is the only gap"), await page.evaluate(() => startGaps(db.trains.find(x => x.id === "A1")).join("|") === "AFM case / stand"));
  check(L("G2 field blanks are exempt (hygiene blank HBL and AFM blank A0 have no case / stand gap)"), (await gapsOf("HBL")).length === 0 && (await gapsOf("A0")).length === 0);
  check(L("G2 static passive badge stays optional (no gap; badge + person filled)"), (await gapsOf("HPASS")).length === 0 && await page.evaluate(() => startGaps(db.trains.find(x => x.id === "HPASS")).length === 0));
  check(L("G2 personal pumped sample (not static / AFM) and noise are not asked"), (await gapsOf("HP1")).length === 0 && (await gapsOf("HNO")).length === 0);
  await page.evaluate(() => { db.trains.find(x => x.id === "HFULL").afmCase = "garbage"; });
  check(L("G3 a stored value that is not a valid case / stand code counts as missing"), (await gapsOf("HFULL")).length === 1);
  await page.evaluate(() => { db.trains.find(x => x.id === "HFULL").afmCase = ""; });
  /* G4 the real START button, message the user sees */
  await openSample(page, "HFULL");
  const pre = await page.evaluate(() => ({ bar: (document.getElementById("preStart") || {}).textContent || "", need: !!(document.getElementById("afmCase") || { classList: { contains: () => false } }).classList.contains("pf-need"), help: (document.getElementById("afmCaseHelp") || {}).textContent || "" }));
  check(L("G4 the 'needed before START' bar names the case / stand, the field is marked 'Needs answer'"), /1 of \d+ needed before START: AFM case \/ stand/.test(pre.bar) && pre.need, pre);
  check(L("G4 help text on the field says it is required before START"), /^Required before START\./.test(pre.help), pre.help);
  await page.screenshot({ path: path.join(SHOTS, vp + "-case-9-required-missing.png") });
  await goStart();
  let r1 = await rec(page, "HFULL");
  const msg = page.dialogs.find(d => /Cannot start until/.test(d)) || "";
  check(L("G4 START with no case / stand is refused: alert lists 'AFM case / stand' and tells the user to scan the label or type C001 / S010"), !r1.started && r1.status !== "running" && /• AFM case \/ stand\b/.test(msg) && /required before START/.test(msg) && /Scan the ENVSS label/.test(msg) && /C001, S010/.test(msg), { r1, msg });
  /* G5 draft: typed but never committed (no change / blur event) is picked up by START */
  await page.evaluate(() => { const i = document.getElementById("afmCase"); i.value = "c041"; });
  await goStart();
  r1 = await rec(page, "HFULL");
  check(L("G5 a case / stand typed in the open sample (no blur / change yet) is read by START, saved normalised, and the sample starts"), r1.started && r1.status === "running" && r1.code === C(41), r1);
  /* G6 a typed code cleared on screen before START: blocked */
  await openSample(page, "HS2");
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "HS2"); t.afmCase = "ENVSS-AFM-C042"; persist(); });
  await openSample(page, "HS2");
  await page.evaluate(() => { document.getElementById("afmCase").value = ""; });
  await goStart();
  r1 = await rec(page, "HS2");
  check(L("G6 field emptied on screen with no blur, then START: refused, nothing started, case cleared with an audit line"), !r1.started && r1.code === "" && page.dialogs.some(d => /AFM case \/ stand/.test(d)) && r1.aud.some(a => /^Cleared AFM case/.test(a)), { r1, d: page.dialogs });
  /* G7 offline */
  await page.setOfflineMode(true); await sleep(300);
  await openSample(page, "HS2");
  await goStart();
  r1 = await rec(page, "HS2");
  check(L("G7 OFFLINE: START with no case / stand is refused the same way"), !r1.started && page.dialogs.some(d => /Cannot start until/.test(d) && /AFM case \/ stand/.test(d)), { r1, d: page.dialogs });
  await page.evaluate(() => { const i = document.getElementById("afmCase"); i.value = "S043"; });
  await goStart();
  r1 = await rec(page, "HS2");
  check(L("G7 OFFLINE: with the case / stand typed, START works and the code is saved on the sample"), r1.started && r1.status === "running" && r1.code === S(43), r1);
  await page.setOfflineMode(false); await sleep(200);
  /* G8 AFM event START */
  await openSample(page, "A1");
  await goStart();
  r1 = await rec(page, "A1");
  check(L("G8 AFM event pump sample: START refused without a case / stand"), !r1.started && page.dialogs.some(d => /AFM case \/ stand/.test(d)), { r1, d: page.dialogs });
  await page.evaluate(() => { document.getElementById("afmCase").value = "ENVSS-AFM-C044"; });
  await goStart();
  r1 = await rec(page, "A1");
  check(L("G8 AFM event pump sample: starts once a case / stand is entered"), r1.started && r1.status === "running" && r1.code === C(44), r1);
  /* G9 clash rule still applies when the field is required */
  await fillStatic("HS1");
  await openSample(page, "HS1");
  await page.evaluate(() => { document.getElementById("afmCase").value = "C041"; });
  await goStart();
  r1 = await rec(page, "HS1");
  check(L("G9 required + clash: C041 is already on a running pumped sample today, HS1 cannot take it or start"), !r1.started && r1.code === "" && page.dialogs.some(d => /Cannot start until/.test(d) && /AFM case \/ stand/.test(d)), { r1, d: page.dialogs });
  /* G10 multi-sample / linked starts */
  const link = await page.evaluate(() => {
    const hp1 = db.trains.find(x => x.id === "HP1"), hs3 = db.trains.find(x => x.id === "HS3");
    hp1.personTag = "G"; hp1.person = { first: "Lee", last: "Test", occupation: "Fitter" }; hp1.pumpSerial = "84280"; hp1.headId = "IESS02"; hp1.mediaId = "IESS02A"; hp1.startFlow = "2.0"; hp1.contaminantId = "RES";
    persist();
    return { sibs: (v46.siblings(hp1) || []).map(x => x.id), gapHs1: startGaps(db.trains.find(x => x.id === "HS1")).includes("AFM case / stand") };
  });
  check(L("G10 static / AFM pumped samples are never person-linked siblings of a personal sample (so linked / start-all cannot carry them)"), !link.sibs.includes("HS1") && !link.sibs.includes("A2") && link.gapHs1, link);
  const lk = await page.evaluate(async () => {
    const hs1 = db.trains.find(x => x.id === "HS1"), a2 = db.trains.find(x => x.id === "A2");
    hs1.personTag = "G"; a2.personTag = "G"; hs1.afmCase = ""; a2.afmCase = ""; Object.assign(a2, { pumpSerial: "84276", location: "Gate", startFlow: "2.0" });
    const hp1 = db.trains.find(x => x.id === "HP1");
    const n = await v46StartAll(hp1).catch(() => -1);   /* needs the confirm modal: auto-answer */
    return { n, hs1: !!hs1.startAt, a2: !!a2.startAt };
  }).catch(e => ({ err: String(e) }));
  await sleep(300);
  await page.evaluate(() => { const y = document.getElementById("v46Yes"); if (y) y.click(); }); await sleep(500);
  const afterAll = await page.evaluate(() => ({ hs1: !!db.trains.find(x => x.id === "HS1").startAt, a2: !!db.trains.find(x => x.id === "A2").startAt }));
  check(L("G10 'Start all on this person' does not start a static / AFM pumped sample that has no case / stand"), !afterAll.hs1 && !afterAll.a2, { lk, afterAll });
  const forced = await page.evaluate(() => { const hp1 = db.trains.find(x => x.id === "HP1"); const hs1 = db.trains.find(x => x.id === "HS1"); hp1.status = "prepped"; hp1.startAt = ""; try { v4820StartWith(hp1, [hs1]); } catch (e) {} return true; });
  await sleep(1500); await page.evaluate(() => { const y = document.getElementById("g19Yes"); if (y) y.click(); }); await sleep(1200);
  const afterLinked = await page.evaluate(() => ({ hs1: !!db.trains.find(x => x.id === "HS1").startAt, st: db.trains.find(x => x.id === "HS1").status }));
  check(L("G10 linked START ('Also start') cannot be forced onto a pumped sample with no case / stand"), !afterLinked.hs1 && afterLinked.st !== "running", afterLinked);
  /* G11 event check: a sample started without a case (old cached app) is a warning, never blocks, never hides */
  const w = await page.evaluate(() => { const t = db.trains.find(x => x.id === "A3"); Object.assign(t, { status: "running", startAt: new Date().toISOString(), afmCase: "" }); persist(); const ev = eventById("EA"); const it = afmEventChecks(ev).filter(i => i.code === "missing_afm_case"); return { n: it.length, sev: it[0] && it[0].severity, text: it[0] && it[0].text, blocked: afmCocBlocked(ev) }; });
  check(L("G11 a pumped sample that is running with no case / stand (started by an old app version) raises a WARNING in the AFM event checks; it does not block Create COC"), w.n === 1 && w.sev === "warn" && /A?\w* ?.*missing/i.test(w.text) && w.blocked === false, w);
  check(L("G12 reload keeps the started samples and their case / stand"), await (async () => { await page.reload({ waitUntil: "networkidle0" }); await sleep(1500); return page.evaluate(() => ["HFULL", "HS2", "A1"].map(i => db.trains.find(x => x.id === i)).map(t => t.status + ":" + t.afmCase).join(",")); })().then(v => v === "running:" + C(41) + ",running:" + S(43) + ",running:" + C(44), e => false));
  check(L("G no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}

await browser.close(); server.close();
const bad = results.filter(r => !r.ok);
console.log(bad.length ? "FAILED " + bad.length + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad.length ? 1 : 0);
