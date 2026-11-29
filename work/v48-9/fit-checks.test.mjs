/* v48.19 tests: PortaCount instrument, daily check, report sanity checks. Supabase mocked in memory. Fixture names made up.
   Usage: ROOT=/workspace/envss-v4819-fit-help node work/v48-9/fit-checks.test.mjs [pixel7|chromebook] */
import fs from "fs"; import path from "path"; import { execSync } from "child_process";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root as REPO } from "./harness.mjs";
const FIX = path.join(path.dirname(new URL(import.meta.url).pathname), "fit-fixtures");
const OUT = process.env.OUT || "/tmp/fit-checks"; fs.mkdirSync(OUT, { recursive: true });
const SHOTS = "/workspace/guard-shots/v4819"; fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail) }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail && !ok ? " — " + String(detail).slice(0, 600) : "")); }
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const dmyOf = iso => iso.slice(8) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);

const OCR_TEXT = `FIT TEST REPORT 25/11/2026
ID NUMBER ENVSS1
LAST NAME Breed
FIRST NAME John
COMPANY ENVSS
LOCATION Various
TEST DATE 25/11/2026 10:45
DUE DATE 25/11/2027
PORTACOUNT S/N 8048192704
N95-COMPANION Yes
RESPIRATOR 3M Aura 9322A+ Disposable P2 Flat-fold, 3-panel de
[100] N95
MANUFACTURER 3M
MODEL Aura 9322A+
RESPIRATOR STYLE Disposable P2 Flat-fold, 3-panel design with exhalation
valve
RESPIRATOR SIZE One Size
PROTOCOL OSHA FAST-FILTERING FACE
PASS LEVEL 100
APPROVAL
EFFICIENCY<99% Yes
EXERCISE DURATION FIT FACTOR PASS
BENDING OVER 50s 200+ Yes
TALKING 30 200+ Yes
HEAD SIDE TO SIDE 30 200+ Yes
HEAD UP AND DOWN 30 200+ Yes
OVERALL FF 200+ Yes
FITTEST OPERATOR EA
NAME John Breed`;

const INST = { id: "seed-8048192704", source: "seed", make: "TSI", model: "8048", serial: "8048192704", lastCal: "2026-11-02", due: "2027-11-02" };
const DAILY = (extra) => Object.assign({ id: "dc1", eventId: "eU", date: "2026-11-25", time: "09:30", serial: "8048192704", zero: { result: "pass" }, particle: { result: "pass" }, result: "pass", photoRefs: { px: { field: "fitDaily" } }, at: "2026-11-25T01:30:00Z" }, extra || {});
function fixture() {
  return {
    catalogs: { contaminants: [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }], pumps: [], fleetPumps: [], heads: [], dosimeters: [] },
    projects: [{ id: "p489", number: "0019489", name: "v48.19 fit checks", source: "field", site: "Test site" }],
    events: [
      { id: "eH", projectId: "p489", code: "0019489-001", type: "hygiene", date: TODAY, stage: "planned", audit: [] },
      { id: "eFit", projectId: "p489", code: "0019489-RFT-001", type: "fit", date: "2026-11-25", stage: "planned", parentEventId: "eH", audit: [] }
    ],
    trains: [], hires: [], fitReports: [], deletions: []
  };
}
const { server, base: url } = await serve();
const browser = await launch();
async function boot(vp, ocr, pre) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage(); page._envssCtx = ctx;
  const _close = page.close.bind(page);
  page.close = async function () { try { await _close(); } finally { try { await ctx.close(); } catch (e) {} } };
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
  await page.setRequestInterception(true);
  const store = { ocrStatus: (ocr && ocr.status) || 503, ocrBody: (ocr && ocr.body) || { error: "OCR_NOT_CONFIGURED", message: "OCR not set up yet, enter manually" } };
  if (pre) pre(store);
  page.store = store; page.mlog = mockSupabase(page, store, {});
  page.dialogs = []; page.on("dialog", async d => { page.dialogs.push(d.message()); await d.accept(); });
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  const fx = fixture(); await page.evaluate(d => { localStorage.setItem("envss-field-next-v32", JSON.stringify(d)); }, fx);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  await page.evaluate(async () => {
    try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); } catch (e) {}
    if (!window.PDFLib) await new Promise(res => { const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js"; s.onload = res; s.onerror = () => res(); document.head.appendChild(s); });
  });
  await page.evaluate(d => { db.projects = d.projects; db.events = d.events; db.trains = []; db.fitReports = []; db.catalogs = Object.assign(db.catalogs || {}, d.catalogs); persist(); pullActivity = async function () {}; window.pullActivity = pullActivity; }, fx);
  await sleep(300); return page;
}
const walk = page => page.evaluate(() => ({ cur: [...document.querySelectorAll("#fitWalk .fit-steps li")].map(l => l.className.split(" ")[0]), next: (document.getElementById("fitNext") || {}).innerText || "", cite: (document.getElementById("fitCite") || {}).innerText || "" }));
const click = (page, sel) => page.evaluate(s => { const b = document.querySelector(s); if (!b) throw new Error("missing " + s); b.click(); }, sel);
const setSel = (page, id, v) => page.evaluate((i, val) => { const e = document.getElementById(i); e.value = val; e.dispatchEvent(new Event("change", { bubbles: true })); }, id, v);

/* ---------- 1. checks matrix, no UI ---------- */
async function matrix(vp) {
  const page = await boot(vp);
  const out = await page.evaluate((INST, DAILY_STR) => {
    const DAILY = (x) => Object.assign(JSON.parse(DAILY_STR), x || {});
    const ex = (names, ff, pass) => names.map(n => ({ exercise: n, duration: "30", fitFactorRaw: ff, pass, fitFactor: { raw: ff, value: parseFloat(ff), plus: /\+$/.test(ff) } }));
    const FFR = ["BENDING OVER", "TALKING", "HEAD SIDE TO SIDE", "HEAD UP AND DOWN"];
    const mkEv = (o) => Object.assign({ id: "eU", projectId: "p489", code: "0019489-RFT-009", type: "fit", date: "2026-11-25", audit: [], fitInstrument: INST, fitDaily: { "2026-11-25": { "8048192704": [DAILY()] } } }, o || {});
    const base = (o) => {
      const r = Object.assign({ id: "r1", eventId: "eU", projectId: "p489", eventCode: "x", lastName: "Breed", firstName: "John", model: "Aura 9322A+", respirator: "",
        testDate: { iso: "2026-11-25", display: "25/11/2026" }, testDateDisplay: "25/11/2026", testTime: "10:45", dueDate: { iso: "2027-11-25", display: "25/11/2027" },
        portaCountSn: "8048192704", protocol: "OSHA FAST-FILTERING FACE", passLevel: "100", overallFf: "200+", result: "PASS", exercises: ex(FFR, "200+", "yes"),
        photo: "envss-photo:p1", photoHash: "h1", respiratorSize: "One Size" }, o || {});
      r.ocrSnap = envssFit.snapOf(r);
      if (o && o.noSnap) r.ocrSnap = null;
      return r;
    };
    const ids = (r, e) => envssFit.fitChecks(r, e || mkEv()).map(i => i.level + ":" + i.id);
    const res = {};
    res.good = ids(base());
    res.future = ids(base({ testDate: { iso: "2027-11-25", display: "25/11/2027" }, testDateDisplay: "25/11/2027" }));
    res.notEventDay = ids(base({ testDate: { iso: "2026-11-24", display: "24/11/2026" }, testDateDisplay: "24/11/2026" }), mkEv({ fitDaily: { "2026-11-24": { "8048192704": [DAILY({ date: "2026-11-24" })] } } }));
    res.dueBefore = ids(base({ dueDate: { iso: "2026-01-01", display: "01/01/2026" } }));
    res.noLevel = ids(base({ passLevel: "" }));
    res.mismatch = ids(base({ overallFf: "50" }));
    const failEx = ex(FFR, "50", "no");
    res.realFail = ids(base({ overallFf: "50", result: "FAIL", exercises: failEx }));
    res.exMismatch = ids(base({ exercises: ex(FFR, "200+", "yes").map((e, i) => i === 0 ? Object.assign(e, { fitFactorRaw: "50", fitFactor: { raw: "50", value: 50 } }) : e) }));
    res.exBelow = ids(base({ exercises: ex(FFR, "200+", "yes").map((e, i) => i === 1 ? Object.assign(e, { fitFactorRaw: "50", fitFactor: { raw: "50", value: 50 }, pass: "no" }) : e) }));
    res.exMissing = ids(base({ exercises: ex(FFR, "200+", "yes").slice(0, 3).filter((e, i) => i !== 1).concat([]) }));
    res.elast = ids(base({ protocol: "OSHA FAST-ELASTOMERIC" }));
    res.protoUnknown = ids(base({ protocol: "Quantitative Ambient" }));
    res.protoBlank = ids(base({ protocol: "" }));
    res.serialMismatch = ids(base({ portaCountSn: "8048204806" }));
    res.serialBlank = ids(base({ portaCountSn: "" }));
    res.noInst = ids(base(), mkEv({ fitInstrument: null }));
    res.calPast = ids(base(), mkEv({ fitInstrument: Object.assign({}, INST, { due: "2025-01-01" }) }));
    res.calSoon = ids(base(), mkEv({ fitInstrument: Object.assign({}, INST, { due: "2026-12-10" }) }));
    res.calFromLast = ids(base(), mkEv({ fitInstrument: Object.assign({}, INST, { due: "", lastCal: "2025-11-01" }) }));
    res.calFromLastOk = ids(base(), mkEv({ fitInstrument: Object.assign({}, INST, { due: "", lastCal: "2026-06-01" }) }));
    res.calNone = ids(base(), mkEv({ fitInstrument: Object.assign({}, INST, { due: "", lastCal: "" }) }));
    res.dailyNone = ids(base(), mkEv({ fitDaily: {} }));
    res.dailyFail = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8048192704": [DAILY({ result: "fail", zero: { result: "fail" } })] } } }));
    res.dailyPassThenFail = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8048192704": [DAILY({ time: "07:00" }), DAILY({ id: "dc2", time: "09:00", result: "fail" })] } } }));
    res.dailyFailThenPass = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8048192704": [DAILY({ time: "07:00", result: "fail" }), DAILY({ id: "dc2", time: "09:00" })] } } }));
    res.dailyLate = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8048192704": [DAILY({ time: "11:30" })] } } }));
    res.dailyNoPhoto = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8048192704": [DAILY({ photoRefs: {} })] } } }));
    res.dailyNaParticle = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8048192704": [DAILY({ particle: { result: "na" } })] } } }));
    res.dailyOtherSerial = ids(base(), mkEv({ fitDaily: { "2026-11-25": { "8038221014": [DAILY({ serial: "8038221014" })] } } }));
    const changedCrit = base(); changedCrit.overallFf = "100"; changedCrit.result = "PASS";
    res.snapCrit = ids(changedCrit);
    const changedMinor = base(); changedMinor.lastName = "Breeds";
    res.snapMinor = ids(changedMinor);
    const filled = base({ lastName: "" }); filled.ocrSnap = envssFit.snapOf(filled); filled.lastName = "Breed";
    res.snapFill = ids(filled);
    res.noPhoto = ids(base({ photo: "", noSnap: true }));
    res.noRead = ids(base({ noSnap: true }));
    res.weak = ids(Object.assign(base(), { ocrSnap: Object.assign(envssFit.snapOf(base()), { testDate: "", passLevel: "", overallFf: "", result: "", portaCountSn: "" }) }));
    db.fitReports = [base({ id: "other1", lastName: "Dup", firstName: "Dee", model: "Mask A", testTime: "10:00", photoHash: "same" })];
    res.dupPhoto = ids(base({ photoHash: "same" }));
    res.dupTest = ids(base({ lastName: "Dup", firstName: "Dee", model: "Mask A", testTime: "10:00", photoHash: "diff" }));
    res.dupOtherMask = ids(base({ lastName: "Dup", firstName: "Dee", model: "Mask B", testTime: "10:00", photoHash: "diff" }));
    db.fitReports = [];
    /* gate */
    const gReason = base({ overallFf: "100" }); gReason.overallFf = "100"; gReason.ocrSnap.overallFf = "200+";
    const g1 = envssFit.gateReport(gReason, mkEv());
    gReason.checkReason = "Printout smudged";
    const g2 = envssFit.gateReport(gReason, mkEv());
    const gWarn = base({ photo: "", noSnap: true });
    const w1 = envssFit.gateReport(gWarn, mkEv());
    gWarn.checkAck = true; gWarn.checkAckKey = w1.warnKey;
    const w2 = envssFit.gateReport(gWarn, mkEv());
    gWarn.checkAckKey = "stale";
    const w3 = envssFit.gateReport(gWarn, mkEv());
    res.gate = { reasonNeeded: !g1.ok && /reason/i.test(g1.msg), reasonOk: g2.ok, warnNeeded: !w1.ok && /Tick/.test(w1.msg), warnOk: w2.ok, staleAck: !w3.ok };
    return res;
  }, INST, JSON.stringify(DAILY()));
  const has = (k, ...x) => x.every(i => out[k].includes(i));
  const lacks = (k, ...x) => x.every(i => !out[k].includes(i));
  const d = k => k + " = " + JSON.stringify(out[k]);
  check(`[${vp}] good report: no block, reason or warn`, out.good.length === 0, d("good"));
  check(`[${vp}] future test date is a block`, has("future", "block:date-future"), d("future"));
  check(`[${vp}] test date not on the event date is a warn`, has("notEventDay", "warn:date-event"), d("notEventDay"));
  check(`[${vp}] due date before test date is a warn`, has("dueBefore", "warn:date-due"), d("dueBefore"));
  check(`[${vp}] missing pass level is a block`, has("noLevel", "block:passlevel"), d("noLevel"));
  check(`[${vp}] overall FF below pass level but result PASS is a block`, has("mismatch", "block:result-mismatch"), d("mismatch"));
  check(`[${vp}] a real FAIL (50 vs 100, exercises Fail) is consistent: no block, info only`, out.realFail.every(x => !x.startsWith("block:") && !x.startsWith("reason:")) && has("realFail", "info:fail"), d("realFail"));
  check(`[${vp}] exercise FF vs Pass column mismatch is a block`, has("exMismatch", "block:ex-mismatch:BENDING OVER"), d("exMismatch"));
  check(`[${vp}] overall PASS with an exercise below the level is a warn`, has("exBelow", "warn:ex-below"), d("exBelow"));
  check(`[${vp}] FFR exercise set incomplete needs a reason`, has("exMissing", "reason:ex-missing"), d("exMissing"));
  check(`[${vp}] elastomeric protocol with FFR exercises: missing JOGGING and extra TALKING`, has("elast", "reason:ex-missing", "reason:ex-extra"), d("elast"));
  check(`[${vp}] unknown or blank protocol only warns`, has("protoUnknown", "warn:protocol-unknown") && has("protoBlank", "warn:protocol-missing") && lacks("protoUnknown", "reason:ex-missing"), d("protoUnknown") + d("protoBlank"));
  check(`[${vp}] serial on report differs from event PortaCount is a block; blank serial warns`, has("serialMismatch", "block:serial-mismatch") && has("serialBlank", "warn:serial-missing"), d("serialMismatch") + d("serialBlank"));
  check(`[${vp}] no instrument on the event is a block`, has("noInst", "block:inst-missing"), d("noInst"));
  check(`[${vp}] calibration past due is a block (stored due date, and last calibrated + 365 days)`, has("calPast", "block:cal-due") && has("calFromLast", "block:cal-due") && lacks("calFromLastOk", "block:cal-due"), d("calPast") + d("calFromLast") + d("calFromLastOk"));
  check(`[${vp}] calibration due within 30 days warns; no calibration data blocks`, has("calSoon", "warn:cal-soon") && has("calNone", "block:cal-unknown"), d("calSoon") + d("calNone"));
  check(`[${vp}] no daily check for that instrument and date is a block (also when only another instrument was checked)`, has("dailyNone", "block:daily-missing") && has("dailyOtherSerial", "block:daily-missing"), d("dailyNone") + d("dailyOtherSerial"));
  check(`[${vp}] a daily check with particle count missing or "na" does not count as a pass`, has("dailyNaParticle", "block:daily-fail"), d("dailyNaParticle"));
  check(`[${vp}] latest daily check decides: fail blocks, pass-then-fail blocks, fail-then-pass clears`, has("dailyFail", "block:daily-fail") && has("dailyPassThenFail", "block:daily-fail") && lacks("dailyFailThenPass", "block:daily-fail", "block:daily-missing"), d("dailyFail") + d("dailyPassThenFail") + d("dailyFailThenPass"));
  check(`[${vp}] daily check after the first fit test warns; daily check without photo warns`, has("dailyLate", "warn:daily-late") && has("dailyNoPhoto", "warn:daily-nophoto"), d("dailyLate") + d("dailyNoPhoto"));
  check(`[${vp}] changed critical value after photo read needs a reason; changed minor value warns; filling an empty read is fine`, has("snapCrit", "reason:snap-crit") && has("snapMinor", "warn:snap-minor") && out.snapFill.length === 0, d("snapCrit") + d("snapMinor") + d("snapFill"));
  check(`[${vp}] no photo and unread photo both warn; weak read warns`, has("noPhoto", "warn:no-photo") && has("noRead", "warn:no-read") && has("weak", "warn:weak-read"), d("noPhoto") + d("noRead") + d("weak"));
  check(`[${vp}] duplicate photo and same person/mask/time warn; same person, different mask does not`, has("dupPhoto", "warn:dup-photo") && has("dupTest", "warn:dup-test") && lacks("dupOtherMask", "warn:dup-test", "warn:dup-photo"), d("dupPhoto") + d("dupTest") + d("dupOtherMask"));
  check(`[${vp}] gate: reason needed, warn needs a matching tick`, out.gate.reasonNeeded && out.gate.reasonOk && out.gate.warnNeeded && out.gate.warnOk && out.gate.staleAck, JSON.stringify(out.gate));
  await page.close();
}

/* ---------- 2. UI ---------- */
async function ui(vp) {
  const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, `fit2-${vp}-${n}.png`), fullPage: true });
  const page = await boot(vp, { status: 503 }, store => {
    store.v_field_portacounts = new Map();
  });
  await page.evaluate(() => openEvent("eFit")); await sleep(400);
  const seed = await page.evaluate(() => ({
    opts: [...document.querySelectorAll("#fitInstSel option")].map(o => o.textContent),
    status: document.getElementById("fitInstStatus").textContent,
    daily: document.getElementById("fitDailyStatus").textContent,
    dailyBtn: !!document.getElementById("fitDailyOpen"),
    helpOnce: ((document.body.innerText.match(/does not read a photo/g)) || []).length
  }));
  check(`[${vp}] instrument list is the seed: 8038221014, 8048192704, 8048204806, not the decommissioned unit`, ["8038221014", "8048192704", "8048204806"].every(s => seed.opts.some(o => o.includes(s))) && !seed.opts.some(o => /8048203606/.test(o)) && seed.opts.some(o => /Other/.test(o)), JSON.stringify(seed.opts));
  check(`[${vp}] nothing picked: status says so, daily check asks to pick first, Enter manually is still explained once`, /No PortaCount picked/.test(seed.status) && /Pick the PortaCount above first/.test(seed.daily) && seed.helpOnce === 1, JSON.stringify(seed));
  const w1 = await walk(page);
  const heads = await page.evaluate(() => ["fitStep3", "fitStep4"].map(i => (document.getElementById(i) || {}).textContent) .concat([document.querySelector("#fitInstCard h3").textContent, document.querySelector("#fitDailyCard h3").textContent]));
  check(`[${vp}] walkthrough: 4 steps shown, step 1 (PortaCount) is current, "what's next" and the calibration/OSHA method are cited`, w1.cur.join() === "cur,todo,todo,todo" && /Step 1 of 4 · Pick the PortaCount/.test(w1.next) && /Part I\.C\.3/.test(w1.cite) && /^Step 1/.test(heads[2]) && /^Step 2/.test(heads[3]) && /^Step 3/.test(heads[0]) && /^Step 4/.test(heads[1]), JSON.stringify([w1, heads]));
  const order = await page.evaluate(() => { const a = document.getElementById("fitStep3"), m = document.getElementById("fitMarkComplete"), s4 = document.getElementById("fitStep4"); return { markAfterStep4: !!(s4.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING), step4AfterStep3: !!(a.compareDocumentPosition(s4) & Node.DOCUMENT_POSITION_FOLLOWING) }; });
  check(`[${vp}] Mark event complete sits under "Step 4", after step 3`, order.markAfterStep4 && order.step4AfterStep3, JSON.stringify(order));
  /* pick an instrument that is nearly due */
  await setSel(page, "fitInstSel", "seed-8048204806"); await sleep(300);
  const picked = await page.evaluate(() => ({ ev: eventById("eFit").fitInstrument, line: document.getElementById("fitInstLine").textContent, status: document.getElementById("fitInstStatus").textContent, cls: document.getElementById("fitInstStatus").className }));
  const today = TODAY;
  check(`[${vp}] picking a PortaCount stores it on the event with model, serial, last calibration and due date`, picked.ev && picked.ev.serial === "8048204806" && picked.ev.model === "8048" && picked.ev.lastCal === "2025-12-11" && /last calibrated 11\/12\/2025/.test(picked.line) && /due 11\/12\/2026/.test(picked.line), JSON.stringify(picked));
  check(`[${vp}] nearly-due calibration shows amber (due 11/12/2026 is within 30 days of ${dmyOf(today)})`, (today >= "2026-11-11" && today <= "2026-12-11") ? (/fit-chk-warn/.test(picked.cls) && /Still in date/.test(picked.status)) : true, JSON.stringify(picked.status));
  await setSel(page, "fitInstSel", "seed-8048192704"); await sleep(300);
  /* typed instrument */
  await setSel(page, "fitInstSel", "__other"); await sleep(300);
  await page.evaluate(() => { const set = (i, v) => { const e = document.getElementById(i); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); }; set("fitInstModel", "8048"); set("fitInstSerial", "8048 111 222 "); set("fitInstCal", "2025-12-01"); });
  const typed = await page.evaluate(() => ({ ev: eventById("eFit").fitInstrument, status: document.getElementById("fitInstStatus").textContent }));
  check(`[${vp}] "Other" instrument: serial cleaned to digits, due defaults to 12 months after last calibrated`, typed.ev.source === "typed" && typed.ev.serial === "8048111222" && typed.ev.lastCal === "2025-12-01" && /01\/12\/2026/.test(await page.evaluate(() => document.getElementById("fitInstLine").textContent)), JSON.stringify(typed));
  await setSel(page, "fitInstSel", "seed-8048192704"); await sleep(300);
  const w2 = await walk(page);
  check(`[${vp}] after picking the PortaCount, step 1 is done and step 2 (daily check) is current with the TSI method cited`, w2.cur.join() === "done,cur,todo,todo" && /Step 2 of 4 · Record today/.test(w2.next) && /TSI PortaCount operating manual/.test(w2.cite), JSON.stringify(w2));

  /* daily check screen */
  await click(page, "#fitDailyOpen"); await sleep(400);
  const form = await page.evaluate(() => ({ screen: !!document.getElementById("fitDaily"), time: document.getElementById("fitDailyTime").value, particle: [...document.querySelectorAll("#fitDailyPart option")].map(o => o.textContent) }));
  check(`[${vp}] daily check screen: time defaults to now (Perth); particle count has only Pass/Fail (no "not reported" option)`, form.screen && /^\d{2}:\d{2}$/.test(form.time) && form.particle.join("|") === "Choose…|Pass|Fail" && !/not reported/i.test(await page.evaluate(() => document.getElementById("fitDaily").innerText)), JSON.stringify(form));
  await shot(page, "daily-form");
  page.dialogs.length = 0;
  await click(page, "#fitDailySave"); await sleep(200);
  check(`[${vp}] saving with no zero result is refused`, page.dialogs.some(d => /zero check/.test(d)) && !!(await page.$("#fitDaily")), page.dialogs.join("|"));
  await setSel(page, "fitDailyZero", "pass");
  page.dialogs.length = 0;
  await click(page, "#fitDailySave"); await sleep(200);
  check(`[${vp}] saving with zero chosen but no particle count result is refused`, page.dialogs.some(d => /particle count check/.test(d) && /every PortaCount/.test(d)) && !!(await page.$("#fitDaily")), page.dialogs.join("|"));
  await setSel(page, "fitDailyPart", "fail");
  page.dialogs.length = 0;
  await click(page, "#fitDailySave"); await sleep(500);
  const pf = await page.evaluate(() => { const ev = eventById("eFit"); const day = Object.keys(ev.fitDaily)[0]; const r = ev.fitDaily[day]["8048192704"]; return { n: r.length, result: r[0].result, zero: r[0].zero.result, part: r[0].particle.result, card: document.getElementById("fitDailyStatus").textContent }; });
  check(`[${vp}] zero Pass with particle count Fail is a FAILED daily check (both must pass)`, pf.n === 1 && pf.result === "fail" && pf.zero === "pass" && pf.part === "fail" && /FAILED/.test(pf.card) && /particle count check FAIL/.test(pf.card), JSON.stringify(pf));
  await click(page, "#fitDailyOpen"); await sleep(300);
  await setSel(page, "fitDailyZero", "fail"); await setSel(page, "fitDailyPart", "pass");
  page.dialogs.length = 0;
  await click(page, "#fitDailySave"); await sleep(500);
  const failed = { card: await page.evaluate(() => document.getElementById("fitDailyStatus").textContent) };
  check(`[${vp}] a failed zero check is saved as FAIL, warns the tech, and the card turns red`, page.dialogs.some(d => /no photo/i.test(d)) && page.dialogs.some(d => /FAILED/.test(d)) && /FAILED/.test(failed.card), page.dialogs.join("|") + " / " + failed.card);
  /* a passing check with a photo */
  await click(page, "#fitDailyOpen"); await sleep(300);
  await setSel(page, "fitDailyZero", "pass"); await setSel(page, "fitDailyPart", "pass");
  await page.evaluate(() => { const e = document.getElementById("fitDailyZeroReading"); e.value = "0"; });
  const inp = await page.$("#fitDailyPhotoInput"); await inp.uploadFile(FIX + "/daily1.jpg"); await sleep(1200);
  const withPhoto = await page.evaluate(() => ({ img: !!document.getElementById("fitDailyPhotoImg") || !!document.querySelector("#fitDailyPhotoWrap img, #fitDailyPhotoWrap div"), refs: Object.keys(view.fitDailyDraft.photoRefs || {}).length, photo: view.fitDailyDraft.photo, keep: document.getElementById("fitDailyZeroReading").value }));
  check(`[${vp}] daily photo attaches to the draft through the photo queue and keeps typed values`, withPhoto.refs === 1 && /^envss-photo:/.test(withPhoto.photo) && withPhoto.keep === "0", JSON.stringify(withPhoto));
  page.dialogs.length = 0;
  await click(page, "#fitDailySave"); await sleep(500);
  const passed = await page.evaluate(() => { const ev = eventById("eFit"); const day = Object.keys(ev.fitDaily)[0]; const rec = ev.fitDaily[day]["8048192704"]; return { n: rec.length, last: rec[rec.length - 1], card: document.getElementById("fitDailyStatus").textContent, list: document.getElementById("fitDailyList").textContent, host: !!envssFit.dailyHostById(rec[rec.length - 1].id) }; });
  check(`[${vp}] passing daily check with photo: card green with photo noted, earlier FAIL kept in the list, record reachable for photo upload marking`, passed.n === 3 && passed.last.result === "pass" && Object.keys(passed.last.photoRefs).length === 1 && /✓ Daily check passed/.test(passed.card) && /photo attached/.test(passed.card) && /FAIL/.test(passed.list) && passed.host && page.dialogs.length === 0, JSON.stringify(passed));
  await page.evaluate(() => window.scrollTo(0, 0)); await sleep(200);
  const w3 = await walk(page);
  check(`[${vp}] after a passing daily check, step 3 (fit tests) is current and the OSHA Fast protocols and pass levels are cited`, w3.cur.join() === "done,done,cur,todo" && /Step 3 of 4 · Fit test each person/.test(w3.next) && /Part I\.C\.5/.test(w3.cite) && /Part I\.C\.4/.test(w3.cite) && /100 for a half-mask/.test(w3.cite), JSON.stringify(w3));
  await shot(page, "instrument-daily");

  /* sign-off gating through the UI: report dated in the future */
  await page.evaluate((today) => {
    const ev = eventById("eFit"); ev.date = today;
    const r = envssFit.blankReport(ev);
    Object.assign(r, { lastName: "Breed", firstName: "John", company: "Acme Mining", model: "Aura 9322A+", testDateDisplay: dmyFut(), testTime: "10:45", portaCountSn: "8048192704", protocol: "OSHA FAST-FILTERING FACE", passLevel: "100", overallFf: "200+", result: "PASS" });
    function dmyFut() { return "25/11/2099"; }
    r.testDate = { raw: "25/11/2099", iso: "2099-11-25", display: "25/11/2099", displayDashed: "25-11-2099", flag: "" };
    r.exercises = ["BENDING OVER", "TALKING", "HEAD SIDE TO SIDE", "HEAD UP AND DOWN"].map(n => ({ exercise: n, duration: "30", fitFactorRaw: "200+", pass: "yes", fitFactor: { raw: "200+", value: 200, plus: true } }));
    db.fitReports.push(r); persist();
    view.page = "event"; view.eventId = "eFit"; view.fitScreen = "confirm"; view.fitReportId = r.id; render();
  }, TODAY);
  await sleep(500);
  const pw = await page.evaluate(() => ({ strip: [...document.querySelectorAll("#fitPersonWalk li")].map(l => l.className.split(" ")[0]).join(), next: document.getElementById("fitPersonNext").innerText, note: (document.getElementById("fitProtocolNote") || {}).innerText || "" }));
  check(`[${vp}] confirm screen shows the per-person strip (photo/manual done, confirm current, sign next) and the OSHA protocol note`, pw.strip === "done,cur,todo" && /Continue to signature/.test(pw.next) && /Part I\.C\.5/.test(pw.note), JSON.stringify(pw));
  await shot(page, "checks-block");
  page.dialogs.length = 0;
  await click(page, "#fitToSign"); await sleep(400);
  const blocked = await page.evaluate(() => ({ screen: view.fitScreen, panel: document.getElementById("fitChecks").innerText }));
  check(`[${vp}] Continue to signature is blocked on a future date and the panel lists it`, blocked.screen === "confirm" && page.dialogs.some(d => /future/.test(d)) && /Fix before signing/.test(blocked.panel) && /in the future/.test(blocked.panel), JSON.stringify(blocked).slice(0, 300) + page.dialogs.join("|"));
  /* fix the date to today: event day matches; now real FAIL data, manual no photo => ack needed */
  await page.evaluate((today) => {
    const dm = today.slice(8) + "/" + today.slice(5, 7) + "/" + today.slice(0, 4);
    document.getElementById("fitTestDate").value = dm;
    document.getElementById("fitOverallFf").value = "50"; document.getElementById("fitResult").value = "FAIL";
    document.querySelectorAll("[data-fit-ex]").forEach(row => { const i = row.getAttribute("data-fit-ex"); document.getElementById("fitExF" + i).value = "50"; document.getElementById("fitExP" + i).value = "no"; });
    document.getElementById("fitRecheck").click();
  }, TODAY);
  await sleep(500);
  await page.evaluate(() => { const l = document.querySelector("#fitChecks"); l.scrollIntoView(); });
  const afterFix = await page.evaluate(() => document.getElementById("fitChecks").innerText);
  check(`[${vp}] after fixing the date, the FAIL result is consistent (no block); the daily-check time was recorded today so only the photo warnings remain`, !/Fix before signing/.test(afterFix) && /This is a FAIL/.test(afterFix) && /No photo of the printout/.test(afterFix), afterFix.slice(0, 400));
  page.dialogs.length = 0;
  await click(page, "#fitToSign"); await sleep(300);
  check(`[${vp}] amber warnings need the "I have checked" tick before signing`, page.dialogs.some(d => /Tick/.test(d)) && (await page.evaluate(() => view.fitScreen)) === "confirm", page.dialogs.join("|"));
  await shot(page, "checks-warn");
  await page.evaluate(() => { document.getElementById("fitAck").checked = true; });
  page.dialogs.length = 0;
  await click(page, "#fitToSign"); await sleep(500);
  check(`[${vp}] with the tick, Continue opens the signature screen`, !!(await page.$("#fitSigClient")), page.dialogs.join("|"));
  const sw = await page.evaluate(() => ({ strip: [...document.querySelectorAll("#fitPersonWalk li")].map(l => l.className.split(" ")[0]).join(), next: document.getElementById("fitPersonNext").innerText }));
  check(`[${vp}] sign screen shows the per-person strip with Person signs current and what comes next`, sw.strip === "done,done,cur" && /mark the event complete \(step 4\)/.test(sw.next), JSON.stringify(sw));
  const sig = await page.$("#fitSigClient"); const bb = await sig.boundingBox();
  await page.mouse.move(bb.x + 20, bb.y + 20); await page.mouse.down(); await page.mouse.move(bb.x + bb.width - 20, bb.y + bb.height - 20, { steps: 6 }); await page.mouse.up();
  await page.evaluate(() => { const b = document.getElementById("fitMakePdf"); b.scrollIntoView({ block: "center" }); });
  await sleep(200); await click(page, "#fitMakePdf");
  for (let i = 0; i < 40 && !(await page.evaluate(() => !!(db.fitReports[0] && db.fitReports[0].pdfName))); i++) await sleep(500);
  const signed = await page.evaluate(() => { const r = db.fitReports[0]; return { name: r.pdfName, checks: r.checks, signed: !!r.signedAt }; });
  check(`[${vp}] FAIL report is signed, named *_Fail_*, and recorded as flagged to the office`, signed.signed && /_Fail_/.test(signed.name || "") && signed.checks && signed.checks.flagged && signed.checks.fail, JSON.stringify(signed));
  await page.evaluate(() => { view.fitScreen = ""; openEvent("eFit"); }); await sleep(400);
  const evText = await page.evaluate(() => document.body.innerText);
  check(`[${vp}] event screen marks the report "flagged to the office"`, /flagged to the office/.test(evText) && !!(await page.$("#fitFlagged")), evText.slice(0, 200));
  const w4 = await walk(page);
  check(`[${vp}] once every report is signed, step 4 (complete the event) is current`, w4.cur.join() === "done,done,done,cur" && /Step 4 of 4 · Mark the event complete/.test(w4.next), JSON.stringify(w4));
  await shot(page, "event-flagged");
  page.dialogs.length = 0;
  await click(page, "#fitMarkComplete"); await sleep(500);
  const w5 = await walk(page);
  check(`[${vp}] after Mark event complete all four steps show done`, w5.cur.join() === "done,done,done,done" && /Event complete/.test(w5.next), JSON.stringify([w5, page.dialogs]));
  await page.evaluate(() => { const ev = eventById("eFit"); window.__keep = { i: ev.fitInstrument, d: ev.fitDaily }; ev.fitInstrument = null; ev.fitDaily = {}; render(); }); await sleep(300);
  const w6 = await walk(page);
  check(`[${vp}] older completed event with no instrument or daily check still reads as complete (data stays compatible)`, w6.cur.join() === "done,done,done,done", JSON.stringify(w6));
  await shot(page, "event-complete-walk");
  await page.evaluate(() => { const ev = eventById("eFit"); ev.fitInstrument = window.__keep.i; ev.fitDaily = window.__keep.d; });
  /* PDF footer */
  const b64 = await page.evaluate(async () => { const r = db.fitReports[0]; const out = await envssFit.buildReportPdf(r, { signed: true }); const ab = await out.blob.arrayBuffer(); let s = ""; new Uint8Array(ab).forEach(b => s += String.fromCharCode(b)); return btoa(s); });
  const pdfPath = path.join(OUT, vp + "-fail.pdf"); fs.writeFileSync(pdfPath, Buffer.from(b64, "base64"));
  const txt = execSync("pdftotext -layout " + JSON.stringify(pdfPath) + " -", { encoding: "utf8" }).replace(/\s+/g, " ");
  execSync("pdftoppm -png -r 110 -singlefile " + JSON.stringify(pdfPath) + " " + JSON.stringify(path.join(SHOTS, `fit2-${vp}-pdf-fail`)));
  check(`[${vp}] PDF footer carries the instrument (serial, calibration) and the daily check`, /Instrument: TSI 8048 S\/N 8048192704/.test(txt) && /last calibrated 02\/11\/2026/.test(txt) && /due 02\/11\/2027/.test(txt) && /Daily check/.test(txt) && /PASS \(zero check pass, particle count check pass\)/.test(txt) && /envss\.com\.au/.test(txt), txt.slice(-400));
  const pageErrs = page.errs.filter(e => !/Failed to load|ocr-fit-report|jszip|pdf-lib/i.test(e));
  check(`[${vp}] no unexpected page errors`, pageErrs.length === 0, pageErrs.join(" | "));
  await page.close();
}

/* ---------- 3. photo read, snapshot, reason flow, live instrument list ---------- */
async function photoFlow(vp) {
  const shot = (page, n) => page.screenshot({ path: path.join(SHOTS, `fit2-${vp}-${n}.png`), fullPage: true });
  const live = [
    { podio_item_id: 1, make: "TSI", model: "8048", serial: "<p>9999999999</p>", last_calibrated: "2026-10-01", calibration_due: "2027-10-01", status: "Active" },
    { podio_item_id: 2, make: "TSI", model: "8048", serial: "8048203606 Decommissioned", last_calibrated: "2020-08-31", calibration_due: "2021-08-31", status: "Decommissioned" }
  ];
  const page = await boot(vp, { status: 200, body: { text: OCR_TEXT, pages: [], annotations: [] } }, store => { store.v_field_portacounts = new Map(live.map(r => [String(r.podio_item_id), r])); });
  await page.evaluate((INST, D) => { const ev = eventById("eFit"); ev.fitInstrument = INST; ev.fitDaily = { "2026-11-25": { "8048192704": [D] }, "2026-11-24": { "8048192704": [Object.assign({}, D, { id: "dc8", date: "2026-11-24" })] } }; persist(); openEvent("eFit"); }, INST, DAILY({ id: "dc9", eventId: "eFit" }));
  await sleep(1200);
  const list = await page.evaluate(() => [...document.querySelectorAll("#fitInstSel option")].map(o => o.textContent));
  check(`[${vp}] live view v_field_portacounts replaces the seed (decommissioned left out)`, list.length === 3 && list.some(o => /9999999999/.test(o)) && !list.some(o => /8048203606/.test(o)), JSON.stringify(list));
  /* photo with OCR */
  const inp = await page.$("#fitNewPhoto"); await inp.uploadFile(FIX + "/dup1.jpg");
  for (let i = 0; i < 30 && !(await page.evaluate(() => !!document.getElementById("fitConfirm"))); i++) await sleep(400);
  await sleep(500);
  const read = await page.evaluate(() => { const r = db.fitReports[0]; return { snap: !!r.ocrSnap, last: r.ocrSnap && r.ocrSnap.lastName, ff: r.ocrSnap && r.ocrSnap.overallFf, ex: r.ocrSnap && r.ocrSnap.exercises.length, hash: (r.photoHash || "").length, src: r.ocrSource, panel: document.getElementById("fitChecks").innerText }; });
  check(`[${vp}] photo read stores a snapshot of what OCR read and a photo hash; a clean read shows no block or warn`, read.snap && read.last === "Breed" && read.ff === "200+" && read.ex === 4 && read.hash === 64 && /Checks passed/.test(read.panel), JSON.stringify(read));
  /* tech changes the overall FF and test date: reason needed */
  await page.evaluate(() => {
    document.getElementById("fitTestDate").value = "24/11/2026";
    document.getElementById("fitOverallFf").value = "150";
    document.getElementById("fitRecheck").click();
  });
  await sleep(500);
  const panel = await page.evaluate(() => document.getElementById("fitChecks").innerText);
  check(`[${vp}] editing the printed overall FF and date shows "Changed from what the photo read" with a reason box`, /Changed from what the photo read/.test(panel) && /Overall fit factor \(photo read “200\+”, now “150”\)/.test(panel) && /Test date \(photo read “25\/11\/2026”, now “24\/11\/2026”\)/.test(panel) && !!(await page.$("#fitReason")), panel.slice(0, 600));
  await shot(page, "checks-reason");
  page.dialogs.length = 0;
  await page.evaluate(() => { document.getElementById("fitAck") && (document.getElementById("fitAck").checked = true); });
  await click(page, "#fitToSign"); await sleep(400);
  check(`[${vp}] without a typed reason Continue is refused`, page.dialogs.some(d => /reason/i.test(d)) && (await page.evaluate(() => view.fitScreen)) === "confirm", page.dialogs.join("|"));
  await page.evaluate(() => {
    document.getElementById("fitReason").value = "Printout creased; read 150 under the crease";
    document.getElementById("fitOverallFf").value = "200+"; document.getElementById("fitRecheck").click();
  });
  await sleep(500);
  await page.evaluate(() => { document.getElementById("fitReason") && (document.getElementById("fitReason").value = "Test was the day before"); document.getElementById("fitAck") && (document.getElementById("fitAck").checked = true); });
  page.dialogs.length = 0;
  await click(page, "#fitToSign"); await sleep(500);
  const afterReason = await page.evaluate(() => ({ screen: view.fitScreen, checks: db.fitReports[0].checks, daily: !!document.getElementById("fitSigClient") }));
  check(`[${vp}] with the date change acknowledged (event-day warn) the report continues and the summary is flagged to the office`, page.dialogs.length === 0 && afterReason.daily && afterReason.checks && afterReason.checks.flagged && /Test was the day before/.test(afterReason.checks.reason), JSON.stringify(afterReason) + page.dialogs.join("|"));
  /* second report from the same photo file: duplicate */
  await page.evaluate(() => { view.fitScreen = ""; openEvent("eFit"); }); await sleep(400);
  const inp2 = await page.$("#fitNewPhoto"); await inp2.uploadFile(FIX + "/dup1.jpg");
  for (let i = 0; i < 30 && !(await page.evaluate(() => db.fitReports.length === 2 && !!document.getElementById("fitConfirm"))); i++) await sleep(400);
  await sleep(500);
  const dup = await page.evaluate(() => document.getElementById("fitChecks").innerText);
  check(`[${vp}] the same photo on a second report is flagged as a duplicate`, /already attached to Breed, John/.test(dup), dup.slice(0, 400));
  const pageErrs = page.errs.filter(e => !/Failed to load|ocr-fit-report|jszip|pdf-lib/i.test(e));
  check(`[${vp}] no unexpected page errors`, pageErrs.length === 0, pageErrs.join(" | "));
  await page.close();
}

/* ---------- 4. "Stuck? Watch how" links ---------- */
async function helpLinks(vp) {
  const page = await boot(vp);
  const PAGE = "https://tsi.com/learn/portacount-fit-testing-videos-resources", LIST = "https://www.youtube.com/playlist?list=PLhVqGWPimcyl96eMMdm2bPwAjXOVjChbn", VID = "https://www.youtube.com/watch?v=TtitRvSfrEA";
  const links = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s + " a")].map(a => ({ href: a.href, target: a.target, rel: a.rel, text: a.textContent })), sel);
  const okSet = (ls, hrefs) => hrefs.every(h => ls.some(l => l.href === h && l.target === "_blank" && /noopener/.test(l.rel))) ;
  await page.evaluate(() => openEvent("eFit")); await sleep(500);
  const walk1 = await links(page, "#fitNext .fit-help-links"), inst = await links(page, "#fitInstCard .fit-help-links"), daily = await links(page, "#fitDailyCard .fit-help-links");
  const step3 = await page.evaluate(() => [...document.querySelectorAll("#fitStep3 ~ .fit-help-links a")].map(a => ({ href: a.href, target: a.target, rel: a.rel })));
  const lead = await page.evaluate(() => (document.querySelector("#fitNext .fit-help-links") || {}).innerText || "");
  check(`[${vp}] step 1 and 2 help: PortaCount card links to TSI Set Up page + 8040/8048 playlist, daily card to Daily Check page + playlist, all new-tab`, /^Stuck\? Watch how/.test(lead) && okSet(inst, [PAGE, LIST]) && okSet(daily, [PAGE, LIST]) && okSet(walk1, [PAGE, LIST]) && /Set Up/.test(inst[0].text) && /Daily Check/.test(daily[0].text), JSON.stringify({ lead, inst, daily }));
  check(`[${vp}] step 3 (each person) help: TSI page (Mask Prep, FitCheck/failed test) + TSI video TtitRvSfrEA`, okSet(step3, [PAGE, VID]), JSON.stringify(step3));
  await page.screenshot({ path: path.join(SHOTS, `fit2-${vp}-help-links.png`), fullPage: false });
  /* walkthrough link follows the current step */
  await page.evaluate((INST, D) => { const ev = eventById("eFit"); ev.fitInstrument = INST; ev.fitDaily = { [new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth" }).format(new Date())]: { "8048192704": [Object.assign({}, D, { date: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth" }).format(new Date()) })] } }; render(); }, INST, DAILY({ eventId: "eFit" })); await sleep(300);
  const walk3 = await links(page, "#fitNext .fit-help-links");
  check(`[${vp}] when step 3 is current the walkthrough box offers the per-person links`, okSet(walk3, [PAGE, VID]), JSON.stringify(walk3));
  /* confirm, sign and daily screens */
  await page.evaluate(() => { const ev = eventById("eFit"); const r = envssFit.blankReport(ev); db.fitReports.push(r); persist(); view.page = "event"; view.eventId = "eFit"; view.fitScreen = "confirm"; view.fitReportId = r.id; render(); }); await sleep(400);
  const conf = await links(page, "#fitPersonWalk .fit-help-links");
  await page.evaluate(() => { view.fitScreen = "sign"; render(); }); await sleep(300);
  const sgn = await links(page, "#fitPersonWalk .fit-help-links");
  await page.evaluate(() => { db.fitReports = []; view.fitScreen = ""; view.fitDailyDraft = { id: "dcx", eventId: "eFit", projectId: "p489", date: "2026-11-25", time: "09:00", zeroRes: "", zeroReading: "", partRes: "", partReading: "", note: "", photoRefs: {}, photo: "" }; view.fitScreen = "daily"; render(); }); await sleep(300);
  const dl = await links(page, "#fitDaily .fit-help-links");
  check(`[${vp}] confirm and sign screens link to the per-person help; the daily check screen links to the daily-check help`, okSet(conf, [PAGE, VID]) && okSet(sgn, [PAGE, VID]) && okSet(dl, [PAGE, LIST]), JSON.stringify({ conf, sgn, dl }));
  await page.evaluate(() => { view.fitDailyDraft = null; view.fitScreen = ""; render(); }); await sleep(300);
  /* one config object */
  await page.evaluate(() => { envssFit.FIT_HELP.steps.daily = [{ label: "ENVSS daily check video", url: "https://envss.example/daily-check" }]; render(); }); await sleep(300);
  const swapped = await links(page, "#fitDailyCard .fit-help-links");
  check(`[${vp}] links come from one config object (envssFit.FIT_HELP): replacing the daily entry changes the link`, swapped.length === 1 && swapped[0].href === "https://envss.example/daily-check" && /ENVSS daily check video/.test(swapped[0].text), JSON.stringify(swapped));
  /* offline: note shows, links remain, nothing blocked */
  await page.setOfflineMode(true); await sleep(300);
  const off = await page.evaluate(() => {
    let prevented = null; const h = e => { prevented = e.defaultPrevented; e.preventDefault(); }; document.addEventListener("click", h, true);
    const a = document.querySelector("#fitInstCard .fit-help-links a");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true }); document.removeEventListener("click", h, true);
    let pv = null; const h2 = e => { pv = e.defaultPrevented; e.preventDefault(); }; document.addEventListener("click", h2); a.dispatchEvent(click); document.removeEventListener("click", h2);
    return { notes: [...document.querySelectorAll(".fit-offline")].map(e => ({ hidden: e.hidden, text: e.textContent })), linkStillThere: !!a, defaultPrevented: pv, btnDisabled: ["fitAddReport", "fitAddManual", "fitDailyOpen", "fitMarkComplete"].some(i => document.getElementById(i).disabled) };
  });
  check(`[${vp}] offline: "(needs internet)" shows beside the links, links stay clickable, no button is disabled`, off.notes.length >= 3 && off.notes.every(n => !n.hidden && /needs internet/.test(n.text)) && off.linkStillThere && off.defaultPrevented === false && !off.btnDisabled, JSON.stringify(off));
  await page.evaluate(() => render()); await sleep(300);
  const offRender = await page.evaluate(() => [...document.querySelectorAll(".fit-offline")].every(e => !e.hidden));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(SHOTS, `fit2-${vp}-help-links-offline.png`), fullPage: false });
  await page.setOfflineMode(false); await sleep(300);
  const on = await page.evaluate(() => [...document.querySelectorAll(".fit-offline")].every(e => e.hidden));
  check(`[${vp}] back online the note hides again (also after a re-render while offline it was shown)`, on && offRender, JSON.stringify({ on, offRender }));
  const pageErrs = page.errs.filter(e => !/Failed to load|ocr-fit-report|jszip|pdf-lib|ERR_INTERNET_DISCONNECTED/i.test(e));
  check(`[${vp}] no unexpected page errors`, pageErrs.length === 0, pageErrs.join(" | "));
  await page.close();
}

const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
for (const vp of vps) {
  for (const f of [matrix, ui, photoFlow, helpLinks]) { try { await f(vp); } catch (e) { check(`[${vp}] ${f.name} threw`, false, e && e.stack || e); } }
}
await browser.close(); server.close();
fs.writeFileSync(path.join(OUT, "fit-checks-results.json"), JSON.stringify({ results, repo: REPO }, null, 2));
console.log("\n" + results.filter(r => r.ok).length + " passed, " + results.filter(r => !r.ok).length + " failed");
process.exit(results.every(r => r.ok) ? 0 : 1);
