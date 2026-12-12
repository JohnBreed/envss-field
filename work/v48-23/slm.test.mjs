/* v48.23 SLM workflow (John t918u, 30 Nov 2026 AWST). Usage: ROOT=<repo> node work/v48-23/slm.test.mjs
   Pixel 7 + Chromebook viewports. Made-up data only; Supabase is mocked in memory (no production reads or writes).
   The meter photos are John's two B&K 2250 examples (work/v48-23/fixtures). The on-device reader (Tesseract, from jsDelivr)
   needs internet; set NO_OCR=1 to skip the real-photo reads. SHOTS=<dir> saves the screenshots. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root } from "../v48-19c/harness.mjs";

const OUT = process.env.SHOTS || process.env.OUT || "/tmp/v4823-shots";
fs.mkdirSync(OUT, { recursive: true });
const FIX = path.join(path.dirname(new URL(import.meta.url).pathname), "fixtures");
const results = [];
function check(name, ok, detail) {
  results.push({ ok: !!ok, name });
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 600) : ""));
}
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/* ---------- static ---------- */
const html = fs.readFileSync(path.join(root, "field.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8");
const nzs = fs.readFileSync(path.join(root, "noise.js"), "utf8");
check("APP_VERSION / title / header are 48.23.14", /const APP_VERSION = "48\.23\.14";/.test(html) && /<title>ENVSS Field v48\.23\.14<\/title>/.test(html) && /id="appVersion">v48.23.14</.test(html));
check("sw-field.js is v48.23.14 with cache envss-field-v48-23-14", /const VERSION = "48\.23\.14";/.test(sw) && /const CACHE = "envss-field-v48-23-14";/.test(sw));
check("noise.js reports 48.23.14; no ?v=48.22 left in field.html", /const NOISE_VERSION = "48\.23\.14";/.test(nzs) && !/\?v=48\.22/.test(html));
check("spectrum photos are named _spectrum_, meter photos stay _meter_", /field === "noiseSpectrum"\) return "spectrum"/.test(html) && /field === "noiseScreen"\) return "meter"/.test(html));

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);

/* v48.23.14 lockdown: new hard-required reading fields (equipment, task, state, position, meter photo) */
async function fillReq(page) { await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); if (!t || !t.noise) return; const n = t.noise; n.equipName = n.equipName || "Extraction fan"; n.equipTask = n.equipTask || "Normal operation"; n.equipState = n.equipState || "Operating"; n.measPosition = n.measPosition || "1 m from source"; if (!n.photo) n.photo = "envss-photo:test-fixture"; save && save(); }); await sleep(150); }

async function dismiss(page, ms = 1500) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const hit = await page.evaluate(() => {
      const b = document.querySelector("#g19Yes, #v46Yes, #v488No, #cgNo");
      if (b) { b.click(); return true; }
      const got = [...document.querySelectorAll(".v483-modal button, .cg-modal button")].find(x => /Got it|Later|No\b/i.test(x.textContent));
      if (got) { got.click(); return true; }
      return false;
    });
    await sleep(hit ? 200 : 120);
  }
}
async function seed(page) {
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(500);
  await page.evaluate(TODAY => {
    db.projects = [{ id: "p1", number: "0019358", name: "probe noise", source: "field", site: "Test site" }];
    db.events = [
      { id: "e1", projectId: "p1", code: "0019358-NSEOC-ACA-001", type: "noise", podioEventKind: "noise", date: TODAY, stage: "planned", multiDay: true, audit: [], noiseCal: {} },
      /* older event with the v48.19 SLM sample and a dose badge: must still show the old screens */
      { id: "eOld", projectId: "p1", code: "0019358-NSEOC-ACA-000", type: "noise", date: "2026-11-20", stage: "planned", audit: [], noiseCal: { "2026-11-20": { start: { ref: "94.0", reading: "94.0", at: "2026-11-20T00:00:00.000Z", by: "test" } } },
        noiseEquip: [{ id: "eqOld", type: "slm", model: "B&K 2250", serial: "OLD123" }] }
    ];
    db.trains = (db.trains || []).filter(t => false);
    db.trains.push({ id: "tOldSlm", eventId: "eOld", pouch: "1", sampleNo: 1, trainKind: "noise_static", contaminantId: "NOISE", mode: "static", status: "ended", shiftDate: "2026-11-20", shiftKind: "day", location: "Fan room",
      startAt: "2026-11-20T01:00:00.000Z", endAt: "2026-11-20T01:01:00.000Z", dosimeterSerial: "OLD123", audit: [],
      noise: { method: "slm", v20: true, scope: "area", entry: "manual", values: { LAeq: { v: "84.1", src: "manual" } }, octave: {}, hpdAtt: [], source: "Fans" } });
    db.trains.push({ id: "tOldDose", eventId: "eOld", pouch: "2", sampleNo: 2, trainKind: "noise_personal", contaminantId: "NOISE", mode: "personal", status: "prepped", shiftDate: "2026-11-20", shiftKind: "day", person: { first: "Pat", occupation: "Fitter" }, audit: [] });
    db.catalogs.contaminants = [{ id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
    persist();
  }, TODAY);
}
const shot = async (page, vp, name) => { await page.screenshot({ path: `${OUT}/${vp}-${name}.png`, fullPage: true }); };
const click = (page, sel) => page.evaluate(s => { const b = document.querySelector(s); if (!b) return false; b.scrollIntoView({ block: "center" }); b.click(); return true; }, sel);
async function type(page, sel, v) {
  return page.evaluate((s, v) => { const e = document.querySelector(s); if (!e) return false; e.focus(); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); e.blur(); return true; }, sel, v);
}
async function upload(page, sel, file) {
  const el = await page.$(sel); if (!el) return false;
  await el.uploadFile(file); await sleep(600);
  for (let i = 0; i < 20; i++) { if (await click(page, "#nzCropWhole")) break; await sleep(200); }
  return true;
}
async function waitOcr(page, which, ms) {
  const end = Date.now() + ms; let st = "";
  while (Date.now() < end) { st = await page.evaluate(w => { const t = db.trains.find(x => x.id === view.trainId); return t ? (document.querySelector(w === "spectrum" ? "#nzS-specphoto .nz-ocrst" : "#nzS-photo .nz-ocrst") || {}).textContent || "" : ""; }, which); if (st && !/Reading the photo/.test(st)) return st; await sleep(500); }
  return st;
}
const cur = page => page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return t ? JSON.parse(JSON.stringify(t)) : null; });

for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await browser.createBrowserContext();
  try { await ctx.overridePermissions(url, ["geolocation"]); } catch (e) {}
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", d => { if (d.type() === "prompt") d.accept(page.promptText == null ? "Test reason" : page.promptText); else if (page.dlg === "dismiss") d.dismiss(); else d.accept(); });
  await page.setViewport(VIEWPORTS[vp].viewport);
  await page.setUserAgent(VIEWPORTS[vp].ua);
  try { await page.setGeolocation({ latitude: -31.95, longitude: 115.86, accuracy: 10 }); } catch (e) {}
  await page.setRequestInterception(true);
  const store = {}; mockSupabase(page, store, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await seed(page); await dismiss(page);
  const L = s => vp + ": " + s;

  check(L("running v48.23.14 (app + noise.js)"), await page.evaluate(() => /^48\.23\.14$/.test(APP_VERSION) && ENVSS_NOISE.version === "48.23.14"));
  const mg = await page.evaluate(() => { const S = ENVSS_NOISE.slm, T = ["31.5 Hz 50.0 dB", "31.5 Hz 50.0 dB", "31.5 Hz 59.0 dB"];
    return { crop: S.mergeSpectrum(T, { "31.5": ["59.0", "59.0"] }), split: S.mergeSpectrum(T, { "31.5": ["59.0", "99.0"] }), none: S.mergeSpectrum(T), cv: [S.cropValue("59.0"), S.cropValue("590"), S.cropValue("5 9 . 0"), S.cropValue("9")] }; });
  check(L("spectrum merge: two agreeing crop reads decide the band and it stays flagged; split crops fall back to the majority"), mg.crop.bands["31.5"] === "59.0" && !!mg.crop.unsure["31.5"] && mg.split.bands["31.5"] === "50.0" && mg.none.bands["31.5"] === "50.0" && !!mg.none.unsure["31.5"] && mg.cv.join() === "59.0,59.0,59.0,", JSON.stringify(mg));

  /* 1. event: the two options first */
  await page.evaluate(() => openEvent("e1")); await sleep(400); await dismiss(page, 600);
  const ch = await page.evaluate(() => ({ mode: !!document.getElementById("nzMode"), btns: [...document.querySelectorAll("[data-slm-mode]")].map(b => b.textContent.trim()), equip: !!document.getElementById("nzEquip") }));
  check(L("new NSEOC event starts with 'Measurement by SLM' / 'Dose badge' (no Equipment used card yet)"), ch.mode && ch.btns.length === 2 && /Measurement by SLM/.test(ch.btns[0]) && /Dose badge/.test(ch.btns[1]) && !ch.equip, JSON.stringify(ch));
  await shot(page, vp, "01-event-choice");

  /* dose badge keeps the existing flow (Equipment used card), and can be changed */
  await click(page, '[data-slm-mode="dose"]'); await sleep(300);
  const dose = await page.evaluate(() => ({ line: !!document.getElementById("nzModeLine"), equip: !!document.getElementById("nzEquip"), mode: eventById("e1").noiseMode }));
  check(L("Dose badge: existing Equipment used card + 'Measuring by dose badge' line"), dose.line && dose.equip && dose.mode === "dose", JSON.stringify(dose));
  await click(page, "#nzModeLine [data-slm-mode-change]"); await sleep(300);
  await click(page, '[data-slm-mode="slm"]'); await sleep(300);

  /* 2. SLM setup */
  const s0 = await page.evaluate(() => ({ card: !!document.getElementById("nzSlm"), form: !!document.getElementById("nzSlmForm"), equip: !!document.getElementById("nzEquip"), add: !!document.querySelector("[data-slm-new]"), audit: (eventById("e1").audit || []).map(a => a.action + ":" + a.to).join("|") }));
  check(L("SLM: setup card with the meter form; Equipment used card gone; no Add measurement yet"), s0.card && s0.form && !s0.equip && !s0.add && /Noise measured by:slm/.test(s0.audit), JSON.stringify(s0));
  check(L("SLM setup does not ask the SLM type (always Type 1)"), await page.evaluate(() => !document.querySelector("[data-slm-cls]") && !/SLM type/i.test(document.getElementById("nzSlmForm").innerText)));
  await type(page, '[data-slmf="model"]', "Brüel & Kjær 2250");
  await type(page, '[data-slmf="serial"]', "3005012");
  await type(page, '[data-slmf="labCal"]', "2026-03-12");
  await shot(page, vp, "02-slm-setup");
  await click(page, "[data-slm-meter-save]"); await sleep(300);
  const s1 = await page.evaluate(() => { const ev = eventById("e1"); const m = (ev.noiseEquip || []).find(x => x.type === "slm"); return { m, cal: !!document.getElementById("nzSlmCal"), ref: (document.querySelector('[data-slmc="ref"]') || {}).value }; });
  check(L("SLM saved on the event (Type 1, model, serial, lab cal date, stamped) and the pre-cal check opens"), s1.m && s1.m.slmClass === "1" && s1.m.serial === "3005012" && s1.m.labCal === "2026-03-12" && !!s1.m.at && !!s1.m.device && s1.cal && s1.ref === "94.0", JSON.stringify(s1));
  await type(page, '[data-slmc="calSerial"]', "CAL-4231-77");
  await type(page, '[data-slmc="reading"]', "93.9");
  const live = await page.evaluate(() => (document.getElementById("nzSlmCalRes") || {}).textContent);
  check(L("pre-cal shows PASS and the deviation while typing"), /PASS/.test(live) && /-0\.1/.test(live), live);
  await shot(page, vp, "03-precal");
  await click(page, '[data-slm-calsave="pre"]'); await sleep(300);
  const s2 = await page.evaluate(TODAY => { const ev = eventById("e1"); const m = ev.noiseEquip.find(x => x.type === "slm"); const c = ev.noiseCal[TODAY]; return { pre: c.meters[m.id].pre, legacy: c.start, add: !!document.querySelector("[data-slm-new]"), another: !!document.querySelector("[data-slm-addmeter]") }; }, TODAY);
  check(L("pre-cal saved per meter per day (calibrator, levels, PASS, who / login / device / GPS) and mirrored to the day's start for older reports"),
    s2.pre && s2.pre.calSerial === "CAL-4231-77" && s2.pre.result === "pass" && s2.pre.dev === -0.1 && /field\.test@envss\.com\.au/.test(s2.pre.login) && !!s2.pre.device && !!s2.pre.gps && s2.legacy && s2.legacy.mirrored, JSON.stringify(s2));
  check(L("then 'Add SLM measurement' and 'Add another SLM' are offered"), s2.add && s2.another);

  /* backfill keeps the original stamp (v48.21 rule) */
  const firstAt = s2.pre.at;
  await click(page, '[data-slm-cal][data-which="pre"]'); await sleep(200);
  await type(page, '[data-slmc="reading"]', "94.1");
  await click(page, '[data-slm-calsave="pre"]'); await sleep(300);
  const s3 = await page.evaluate(TODAY => { const ev = eventById("e1"); const m = ev.noiseEquip.find(x => x.type === "slm"); return ev.noiseCal[TODAY].meters[m.id].pre; }, TODAY);
  check(L("editing the pre-cal keeps the original stamp and records the editor separately"), s3.at === firstAt && !!s3.editedAt && s3.reading === "94.1" && /V46 Test/.test(s3.editedBy || ""), JSON.stringify(s3));

  /* second meter (two techs) */
  await click(page, "[data-slm-addmeter]"); await sleep(200);
  await type(page, '[data-slmf="model"]', "Svantek SV 971");
  await type(page, '[data-slmf="serial"]', "77881");
  await type(page, '[data-slmf="labCal"]', "2025-08-01");
  await click(page, "[data-slm-meter-save]"); await sleep(300);
  await type(page, '[data-slmc="reading"]', "94.0");
  await click(page, '[data-slm-calsave="pre"]'); await sleep(300);
  const s4 = await page.evaluate(TODAY => { const ev = eventById("e1"); const ms = ev.noiseEquip.filter(x => x.type === "slm"); return { n: ms.length, cal2: ev.noiseCal[TODAY].meters[ms[1].id].pre, calSerialDefault: ev.noiseCal[TODAY].meters[ms[1].id].pre.calSerial }; }, TODAY);
  check(L("a second SLM with its own pre-cal (calibrator serial carried over)"), s4.n === 2 && s4.cal2 && s4.cal2.result === "pass" && s4.calSerialDefault === "CAL-4231-77", JSON.stringify(s4));
  await shot(page, vp, "04-event-ready");

  /* 3. Add SLM measurement: only Area / Task first */
  await click(page, "[data-slm-new]"); await sleep(400); await dismiss(page, 500);
  const m0 = await page.evaluate(() => ({ page: view.page, scope: [...document.querySelectorAll("[data-slm-scope]")].map(b => b.textContent), fields: !!document.querySelector("#nzS-LAeq"),
    banned: ["#shiftDate", "[data-shift-day]", "#location", "#btnStart", "#btnStop", '[data-yn="reject"]', '[data-yn="equip"]', '[data-yn="comment"]', "#comments", "#nzEquipPick", ".startstop"].filter(s => document.querySelector(s)),
    pumpHelp: /Start and stop at the pump/i.test(document.getElementById("app").textContent), withoutStart: /without START/i.test(document.getElementById("app").textContent) }));
  check(L("reading screen opens with only Area reading / Task reading"), m0.page === "train" && m0.scope.join("|") === "Area reading|Task reading" && !m0.fields, JSON.stringify(m0));
  check(L("no shift / shift date / static location / START-STOP / 'Enter time without START' / pump help / fault / equipment damage / comments"), !m0.banned.length && !m0.pumpHelp && !m0.withoutStart, JSON.stringify(m0));
  await shot(page, vp, "05-reading-choose");
  await click(page, '[data-slm-scope="area"]'); await sleep(300);
  const m1 = await page.evaluate(() => ({ ids: ["#nzS-meter", "#nzS-date", "#nzS-startTime", "#nzS-stopTime", "#nzS-duration", "#nzS-LAeq", "#nzS-LCpeak", "#nzS-LCeq", "#nzS-LAmax", "#nzS-overload", "#nzS-recordId", "#nzS-source", '[data-slm-take="screen"]', "[data-slm-next]"].filter(s => !document.querySelector(s)),
    label: [...document.querySelectorAll("#nzS label")].map(l => l.textContent).find(x => /source/i.test(x)), meter: (document.querySelector("#nzS-meter") || {}).value, lastM: eventById("e1").noiseEquip.filter(x => x.type === "slm")[1].id,
    specLink: !!document.querySelector("[data-slm-spec]"), specBox: !!document.getElementById("nzS-specbox") }));
  check(L("Area: SLM used, date, start, stop, duration, LAeq, LCpeak, LCeq, LAmax, overload, record ID, source, photo, Save & next"), !m1.ids.length && /Noise description \/ source/.test(m1.label), JSON.stringify(m1));
  check(L("SLM used defaults to the last one set up / used on this device"), m1.meter === m1.lastM, JSON.stringify(m1));
  check(L("no spectrum prompt before any values: only the small 'Add spectrum (optional)' link"), m1.specLink && !m1.specBox, JSON.stringify(m1));

  /* real broadband photo through the reader */
  if (!process.env.NO_OCR) {
    await upload(page, '#nzS [data-slm-take="screen"]', path.join(FIX, "bk2250-broadband.jpg"));
    const st = await waitOcr(page, "screen", 240000);
    const t = await cur(page);
    const n = t.noise, v = k => (n.values[k] || {}).v;
    const exp = { LAeq: v("LAeq") === "60.3", LCpeak: v("LCpeak") === "86.5", LCeq: v("LCeq") === "65.1", date: n.date === "2026-11-10", start: n.startTime === "13:10:31", stop: n.stopTime === "13:10:36", duration: n.duration === "0:05", overload: n.overload === "0.0", recordId: n.recordId === "261110 001", elapsed: n.elapsed === "00:00:05" };
    const got = Object.values(exp).filter(Boolean).length;
    const raw1 = await page.evaluate(id => ENVSS_NOISE.slm.ocrState(id, "screen"), t.id);
    fs.writeFileSync(`${OUT}/${vp}-ocr-broadband.json`, JSON.stringify({ texts: raw1 && raw1.texts, status: st, expected: exp, values: n.values, date: n.date, startTime: n.startTime, stopTime: n.stopTime, duration: n.duration, overload: n.overload, recordId: n.recordId, elapsed: n.elapsed }, null, 2));
    console.log("      broadband photo: " + got + "/10 fields read correctly · " + st);
    check(L("real B&K 2250 Broadband photo: LAeq 60.3, LCpeak 86.5, LCeq 65.1, 10-11-2026 13:10:31 → 13:10:36, 0:05, overload 0.0, record 261110 001"), got === 10, JSON.stringify(exp));
    check(L("photo times give startAt / endAt (AWST) and the shift date follows the measured date"), t.startAt === "2026-11-10T05:10:31.000Z" && t.endAt === "2026-11-10T05:10:36.000Z" && t.shiftDate === "2026-11-10", t.startAt + " " + t.endAt + " " + t.shiftDate);
    check(L("LAF(SPL) 61.8 is not taken as a result"), !Object.values(n.values).some(x => x.v === "61.8"));
    check(L("photo stored as noiseScreen (Drive name _meter_) with an audit of what was read"), !!n.photo && (t.audit || []).some(a => /Values read from the meter photo/.test(a.action)), JSON.stringify((t.audit || []).map(a => a.action)));
  } else {
    await type(page, "#nzS-date", "2026-11-10"); await type(page, "#nzS-startTime", "13:10:31"); await type(page, "#nzS-stopTime", "13:10:36");
    await type(page, "#nzS-LAeq", "60.3"); await type(page, "#nzS-LCpeak", "86.5"); await type(page, "#nzS-LCeq", "65.1"); await type(page, "#nzS-recordId", "261110 001");
  }
  await type(page, "#nzS-source", "Two extraction fans running");
  await shot(page, vp, "06-reading-area");

  /* A6 prompts: LAeq >= 85 -> extent + distance; LCpeak >= 140 -> spectrum photo. Both required: they block Save & next / Done until done or voided */
  await type(page, "#nzS-LAeq", "92.4"); await sleep(200);
  const p1 = await page.evaluate(() => ({ ext: !!document.getElementById("nzS-extent"), spec: !!document.getElementById("nzS-specbox"), flags: [...document.querySelectorAll("#nzS-checks li")].map(l => l.dataset.flag) }));
  check(L("LAeq ≥ 85 requires the affected-area extent + distance, no spectrum prompt yet"), p1.ext && !p1.spec && p1.flags.includes("a85") && !p1.flags.includes("spec"), JSON.stringify(p1));
  await type(page, "#nzS-LCpeak", "141.9"); await sleep(200);
  const p2 = await page.evaluate(() => ({ spec: !!document.getElementById("nzS-specbox"), title: ((document.querySelector("#nzS-specbox strong") || {}).textContent || ""), flags: [...document.querySelectorAll("#nzS-checks li")].map(l => l.dataset.flag), items: answerItems(db.trains.find(x => x.id === view.trainId)).filter(i => !i.ok).map(i => i.label) }));
  check(L("LCpeak ≥ 140 requires the Spectrum Table photo; both show as required items"), p2.spec && /Spectrum Table photo needed/.test(p2.title) && p2.flags.includes("spec") && p2.items.some(x => /Spectrum/.test(x)) && p2.items.some(x => /extent/.test(x)), JSON.stringify(p2));
  const nb = await page.evaluate(() => ({ need: (document.getElementById("nzS-need") || {}).innerText || "", blocked: !!document.querySelector("#nzS [data-slm-next].nz-blocked") }));
  check(L("what is still needed is shown above Save & next, and the button shows as blocked"), /Spectrum Table photo/.test(nb.need) && /extent \+ distance/.test(nb.need) && /Void reading/.test(nb.need) && nb.blocked, JSON.stringify(nb));
  await page.evaluate(() => document.getElementById("nzS-need").scrollIntoView({ block: "center" })); await sleep(150);
  await page.screenshot({ path: `${OUT}/${vp}-06b-required-blocking.png` });
  /* blocked: Save & next and Done stay on this reading and say what is needed */
  const id0 = (await cur(page)).id;
  page.dlg = "dismiss";
  const msgs = []; const onD = d => msgs.push(d.message()); page.on("dialog", onD);
  await click(page, "[data-slm-next]"); await sleep(300);
  await click(page, "[data-slm-done]"); await sleep(300);
  page.off("dialog", onD); page.dlg = "accept";
  const still = await cur(page);
  check(L("with the extent and spectrum photo missing, Save & next and Done are blocked and list what is needed"), still.id === id0 && still.status !== "not_used" && !still.noise.savedAt && msgs.length === 2 && /Spectrum Table photo/.test(msgs[0]) && /extent and distance/.test(msgs[0]), JSON.stringify(msgs));
  await type(page, "#nzS-extentTxt", "x"); await type(page, "#nzS-extentDistance", "1");
  check(L("once extent + distance are in, only the spectrum photo is still listed"), await page.evaluate(() => { const t = document.getElementById("nzS-need").innerText; return /Spectrum Table photo/.test(t) && !/extent/.test(t); }));
  await type(page, "#nzS-extentTxt", "Whole fan room"); await type(page, "#nzS-extentDistance", "4");
  /* the photo comes first: no typing bands without it, and typed bands alone never satisfy the requirement */
  const pf = await page.evaluate(() => {
    const t = db.trains.find(x => x.id === view.trainId), dis = !!(document.getElementById("nzS-band-1000") || {}).disabled;
    ENVSS_NOISE.slm.SLM_BANDS.forEach(b => { t.noise.octave[b] = "50.0"; });
    const f = ENVSS_NOISE.slm.slmFlags(t).filter(x => x.k === "spec").map(x => x.text);
    t.noise.octave = {};
    return { dis, f };
  });
  check(L("spectrum required: band boxes are locked until the photo is taken; typed bands without a photo do not count"), pf.dis && pf.f.length === 1 && /Spectrum Table photo/.test(pf.f[0]), JSON.stringify(pf));
  if (!process.env.NO_OCR) {
    await upload(page, '#nzS [data-slm-take="spectrum"]', path.join(FIX, "bk2250-spectrum-table.jpg"));
    const st = await waitOcr(page, "spectrum", 240000);
    const t = await cur(page);
    const EXP = { "16": "56.2", "31.5": "59.0", "63": "54.6", "125": "57.9", "250": "56.6", "500": "60.8", "1000": "54.7", "2000": "47.4", "4000": "45.8", "8000": "36.8", "16000": "25.5" };
    const ok = Object.keys(EXP).filter(k => t.noise.octave[k] === EXP[k]).length;
    const raw2 = await page.evaluate(id => ENVSS_NOISE.slm.ocrState(id, "spectrum"), t.id);
    fs.writeFileSync(`${OUT}/${vp}-ocr-spectrum.json`, JSON.stringify({ texts: raw2 && raw2.texts, status: st, expected: EXP, read: t.noise.octave }, null, 2));
    console.log("      spectrum photo: " + ok + "/11 bands read correctly · " + st);
    const uns = t.noise.octUnsure || {}, wrong = Object.keys(EXP).filter(k => t.noise.octave[k] !== EXP[k]);
    console.log("      spectrum bands flagged to check: " + JSON.stringify(uns) + " · wrong: " + JSON.stringify(wrong));
    check(L("real Spectrum Table photo: all 11 LZeq bands right (31.5 Hz = 59.0 from the per-row crop)"), ok === 11, JSON.stringify(t.noise.octave));
    check(L("the page reads disagreed on 31.5 Hz, so it is still flagged 'check against the screen'"), !!uns["31.5"] && wrong.every(k => uns[k]), JSON.stringify(uns));
    const ub = await page.evaluate(() => ({ warn: !!document.getElementById("nzS-specunsure"), marked: document.querySelectorAll("#nzS .nz-unsure").length }));
    check(L("bands the photo reads disagree on are marked on screen"), Object.keys(uns).length === 0 || (ub.warn && ub.marked === Object.keys(uns).length), JSON.stringify(ub));
    if (Object.keys(uns).length) {
      const n1 = await page.evaluate(() => document.getElementById("nzS-need").innerText);
      check(L("flagged bands keep the reading blocked until checked"), /check flagged spectrum/.test(n1), n1);
      await page.evaluate(() => document.getElementById("nzS-specunsure").scrollIntoView({ block: "center" })); await sleep(150);
      await page.screenshot({ path: `${OUT}/${vp}-07a-spectrum-flagged.png` });
      await click(page, "[data-slm-specok]"); await sleep(200);
      const n2 = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { need: document.getElementById("nzS-need").innerText, aud: (t.audit || []).some(a => /Flagged spectrum bands checked/.test(a.action)), u: Object.keys(t.noise.octUnsure || {}).length }; });
      check(L("'Flagged values match the screen' clears the flags (audited) and the spectrum is satisfied"), !/spectrum/i.test(n2.need) && n2.aud && n2.u === 0, JSON.stringify(n2));
    }
    check(L("spectrum read does not touch start / stop / record ID / LAeq"), t.noise.startTime === "13:10:31" && t.noise.recordId === "261110 001" && t.noise.values.LAeq.v === "92.4", JSON.stringify(t.noise));
  } else {
    /* reader off (as if it failed): the photo is attached, then the typed bands satisfy the requirement */
    await page.evaluate(() => { window.__drp = envssFit.deviceReadPasses; envssFit.deviceReadPasses = async () => { throw new Error("test: reader off"); }; });
    await upload(page, '#nzS [data-slm-take="spectrum"]', path.join(FIX, "bk2250-spectrum-table.jpg"));
    await waitOcr(page, "spectrum", 60000);
    const fb = await page.evaluate(() => ({ dis: !!document.getElementById("nzS-band-1000").disabled, need: document.getElementById("nzS-need").innerText }));
    check(L("reader failed: photo kept, band boxes open, still blocked until the bands are typed"), !fb.dis && /spectrum 16 Hz/.test(fb.need) && /type from the screen/.test(fb.need), JSON.stringify(fb));
    const EXPT = { "16": "56.2", "31.5": "59.0", "63": "54.6", "125": "57.9", "250": "56.6", "500": "60.8", "1000": "54.7", "2000": "47.4", "4000": "45.8", "8000": "36.8", "16000": "25.5" };
    for (const [b, v] of Object.entries(EXPT)) await type(page, "#nzS-band-" + b.replace(".", "_"), v);
    const fb2 = await page.evaluate(() => (document.getElementById("nzS-need").innerText || ""));
    check(L("typed bands after a failed read satisfy the spectrum requirement (photo still attached)"), !/spectrum/i.test(fb2), fb2);
    await page.evaluate(() => { envssFit.deviceReadPasses = window.__drp; });
  }
  await shot(page, vp, "07-spectrum");

  /* 4. Save & next: same SLM + Area, number + 1, camera asked for (on the phone) */
  await fillReq(page);
  const before = await cur(page);
  await click(page, "[data-slm-next]"); await sleep(500);
  const nx = await cur(page);
  const prev = await page.evaluate(id => JSON.parse(JSON.stringify(db.trains.find(x => x.id === id))), before.id);
  check(L("Save & next opens the next reading: same SLM, same Area, number one higher, empty values"), nx.id !== before.id && nx.sampleNo === before.sampleNo + 1 && nx.noise.scope === "area" && nx.noise.slmId === before.noise.slmId && !nx.noise.values.LAeq, JSON.stringify({ a: before.sampleNo, b: nx.sampleNo, s: nx.noise.scope }));
  check(L("once the extent, distance and spectrum photo are in, the reading saves (ended, savedAt, complete)"), prev.status === "ended" && !!prev.noise.savedAt && prev.noise.extent === "Whole fan room" && !!prev.noise.spectrumPhoto && (prev.audit || []).some(a => a.action === "Reading saved"), JSON.stringify({ st: prev.status, s: prev.noise.savedAt }));
  check(L("'Open the camera after Save & next' is on by default on the phone, off on the Chromebook"), await page.evaluate(() => !!(document.querySelector("[data-slm-camopt]") || {}).checked) === (vp === "pixel7"));
  await shot(page, vp, "08-save-next");

  /* Task reading, typed */
  await click(page, '[data-slm-scope="task"]'); await sleep(300);
  const tl = await page.evaluate(() => [...document.querySelectorAll("#nzS label")].map(l => l.textContent).find(x => /source/i.test(x)));
  check(L("Task reading labels the text 'Task / noise source'"), /Task \/ noise source/.test(tl || ""), tl);
  await type(page, "#nzS-date", TODAY); await type(page, "#nzS-startTime", "09:00:00"); await type(page, "#nzS-stopTime", "09:01:30");
  await type(page, "#nzS-LAeq", "84.2"); await type(page, "#nzS-LCpeak", "120.4"); await type(page, "#nzS-LCeq", "90.1"); await type(page, "#nzS-recordId", "261110 001");
  await type(page, "#nzS-source", "Operating angle grinder");
  await fillReq(page);
  const tk = await cur(page);
  const flags = await page.evaluate(() => [...document.querySelectorAll("#nzS-checks li")].map(l => l.dataset.flag));
  check(L("typed times work out the duration (1:30)"), tk.noise.duration === "1:30", tk.noise.duration);
  check(L("the same SLM record ID twice is flagged as a possible duplicate photo"), flags.includes("dup"), JSON.stringify(flags));
  await shot(page, vp, "09-reading-task");
  await type(page, "#nzS-recordId", "261110 002");
  await fillReq(page);
  const done = await page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { ds: displayStatus(t), gaps: answerItems(t).filter(i => !i.ok).length }; }, tk.id);
  check(L("a complete reading (no to-follow items) shows as sample complete"), done.gaps === 0, JSON.stringify(done));

  /* over 85 and no extent: void with a reason instead (kept, listed, audited) */
  await click(page, "[data-slm-next]"); await sleep(400);
  await type(page, "#nzS-date", TODAY); await type(page, "#nzS-startTime", "10:00:00"); await type(page, "#nzS-stopTime", "10:01:00"); await type(page, "#nzS-LAeq", "95.0"); await type(page, "#nzS-source", "Compressor");
  const vId = (await cur(page)).id; page.promptText = "Wrong spot, retaken"; page.dlg = "accept";
  await click(page, "[data-slm-next]"); await sleep(400); page.promptText = null;
  const vv = await page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { st: t.status, voided: t.voided, why: t.voidReason, aud: (t.audit || []).some(a => a.action === "Reading voided"), moved: view.trainId !== id, tomb: (db.deletions || []).some(d => d.trainId === id) }; }, vId);
  check(L("blocked reading can be voided with a reason instead: kept (not deleted), audited, and Save & next carries on"), vv.st === "not_used" && vv.voided && vv.why === "Wrong spot, retaken" && vv.aud && vv.moved && !vv.tomb, JSON.stringify(vv));
  await click(page, "[data-slm-done]"); await sleep(400);
  const vl = await page.evaluate(id => [...document.querySelectorAll("#nzSlmRows .nz-srow")].some(r => r.dataset.slmOpen === id && /voided/.test(r.textContent)), vId);
  check(L("the voided reading stays in the list, marked voided"), vl);
  check(L("the list header counts it as voided, not as needing values"), await page.evaluate(() => /1 voided/.test(document.querySelector(".nz-shead").innerText) && !/need values/.test(document.querySelector(".nz-shead").innerText)));
  await page.evaluate(() => { const r = document.getElementById("nzSlmRows"); if (r) r.scrollIntoView({ block: "center" }); }); await sleep(150);
  await page.screenshot({ path: `${OUT}/${vp}-09b-list-voided.png` });
  await click(page, "[data-slm-new]"); await sleep(400);

  /* leaving an empty reading: not used (kept), and used again by the next Add */
  const empty = await cur(page);
  await click(page, "[data-slm-done]"); await sleep(400);
  const em = await page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { st: t.status, auto: t.noise.autoVoid, gone: (db.deletions || []).some(d => d.trainId === id) }; }, empty.id);
  check(L("Done on an untouched reading marks it not used (record kept, no delete)"), em.st === "not_used" && em.auto && !em.gone, JSON.stringify(em));
  await click(page, "[data-slm-new]"); await sleep(400);
  const re = await cur(page);
  check(L("the next Add SLM measurement uses that empty reading again (no gap in the numbers)"), re.id === empty.id && re.status === "prepped", JSON.stringify({ a: empty.id, b: re.id, s: re.status }));
  await click(page, "[data-slm-back]"); await sleep(400);

  /* 5. many readings: speed and the compact list */
  const perf = await page.evaluate(async () => {
    const ev = eventById("e1"); const N = 150; const S = ENVSS_NOISE.slm;
    const t0 = performance.now();
    let prev = null;
    for (let i = 0; i < N; i++) {
      const t = S.slmNew(ev, prev);
      t.noise.scope = i % 3 ? "area" : "task"; t.noise.date = todayAwst(); t.noise.startTime = String(7 + Math.floor(i / 60)).padStart(2, "0") + ":" + String(i % 60).padStart(2, "0") + ":00"; t.noise.stopTime = t.noise.startTime.slice(0, 6) + "30";
      t.noise.values.LAeq = { v: (70 + (i % 20)).toFixed(1), src: "manual" }; t.noise.values.LCpeak = { v: "110.0", src: "manual" }; t.noise.source = "Bay " + (i % 12) + " pumps"; t.noise.recordId = "R" + i; t.noise.values.LCeq = { v: "90.0", src: "manual" }; t.noise.equipName = "Pump " + (i % 12); t.noise.equipTask = "Pumping"; t.noise.equipState = "Operating"; t.noise.measPosition = "1 m"; t.noise.photo = "envss-photo:test-bulk";
      t.status = "ended"; t.noise.savedAt = new Date().toISOString(); prev = t;
    }
    const tBulk = performance.now() - t0;
    saveQuiet();
    openEvent("e1");
    const r0 = performance.now(); render(); const tRender = performance.now() - r0;
    /* one more real Save & next from the screen, timed */
    openTrain(prev.id);
    const s0 = performance.now(); document.querySelector("[data-slm-next]").click(); const tNext = performance.now() - s0;
    /* typing one value: no full render */
    let renders = 0; const _r = window.render; window.render = function () { renders++; return _r.apply(this, arguments); };
    const inp = document.getElementById("nzS-LAeq"); for (const ch of "88.8") { inp.value += ch; inp.dispatchEvent(new Event("input", { bubbles: true })); }
    window.render = _r;
    return { tBulk: Math.round(tBulk), tRender: Math.round(tRender), tNext: Math.round(tNext), renders, total: trainsOf("e1").length };
  });
  check(L("Save & next with 150+ readings on the event is quick (< 400 ms on this machine) and typing does not re-render the screen"), perf.tNext < 400 && perf.renders === 0, JSON.stringify(perf));
  console.log("      perf " + JSON.stringify(perf));
  await click(page, "[data-slm-back]"); await sleep(500);
  const lst = await page.evaluate(() => ({ rows: document.querySelectorAll("#nzSlmRows .nz-srow").length, all: !!document.querySelector("[data-slm-all]"), oldRows: document.querySelectorAll("#app .train").length, head: (document.querySelector(".nz-shead") || {}).textContent, tf: document.querySelectorAll("#nzSlmRows .nz-tf").length }));
  check(L("event list is compact (one line per reading, newest first, 60 then 'Show all'), readings are not repeated as big sample cards"), lst.rows === 60 && lst.all && lst.oldRows === 0 && /Readings \(15\d\)/.test(lst.head), JSON.stringify(lst));
  check(L("the list flags readings still needing a spectrum photo or extent"), lst.tf >= 1 && /still need/.test(lst.head), JSON.stringify(lst));
  await shot(page, vp, "10-list-many");
  await click(page, "[data-slm-all]"); await sleep(300);
  check(L("Show all lists every reading"), await page.evaluate(() => document.querySelectorAll("#nzSlmRows .nz-srow").length) >= 150);

  /* upload: every reading reaches the (mock) server */
  for (let i = 0; i < 60; i++) { const n = await page.evaluate(() => pendingCount()); if (!n) break; await sleep(500); }
  const up = await page.evaluate(() => ({ pending: pendingCount(), ids: trainsOf("e1").map(t => t.id) }));
  const srv = store.envss_trains ? [...store.envss_trains.keys()] : [];
  check(L("all readings uploaded (mock envss_trains), queue empty"), up.pending === 0 && up.ids.every(id => srv.includes(id)), JSON.stringify({ pending: up.pending, local: up.ids.length, server: srv.length }));

  /* end-of-day check + drift */
  await click(page, '[data-slm-cal][data-which="post"]'); await sleep(200);
  await type(page, '[data-slmc="reading"]', "94.3");
  await click(page, '[data-slm-calsave="post"]'); await sleep(300);
  const post = await page.evaluate(TODAY => { const ev = eventById("e1"); const m = ev.noiseEquip.find(x => x.type === "slm"); return { post: ev.noiseCal[TODAY].meters[m.id].post, end: ev.noiseCal[TODAY].end, line: document.querySelector(".nz-meter .nz-calline:nth-of-type(2)") ? 1 : 0, txt: document.getElementById("nzSlm").textContent }; }, TODAY);
  check(L("end-of-day check saved with drift shown"), post.post && post.post.result === "pass" && /drift \+0\.2 dB/.test(post.txt) && post.end && post.end.mirrored, JSON.stringify(post.post));

  /* 6. older data still opens on its old screens */
  await page.evaluate(() => openTrain("tOldSlm")); await sleep(400); await dismiss(page, 400);
  const o1 = await page.evaluate(() => ({ panel: !!document.getElementById("nzPanel"), slm: !!document.getElementById("nzS"), laeq: (document.getElementById("nzLAeq") || {}).value }));
  check(L("an older (v48.19) SLM sample still opens on its old screen with its values"), o1.panel && !o1.slm && o1.laeq === "84.1", JSON.stringify(o1));
  await page.evaluate(() => openTrain("tOldDose")); await sleep(400); await dismiss(page, 400);
  const o2 = await page.evaluate(() => ({ start: !!document.getElementById("btnStart"), slm: !!document.getElementById("nzS") }));
  check(L("a dose badge sample keeps START / STOP"), o2.start && !o2.slm, JSON.stringify(o2));
  await page.evaluate(() => openEvent("eOld")); await sleep(400);
  const o3 = await page.evaluate(() => ({ mode: !!document.getElementById("nzMode"), equip: !!document.getElementById("nzEquip"), rows: document.querySelectorAll("#app .train").length }));
  check(L("an older event in use shows the choice plus its Equipment used card and sample cards"), o3.mode && o3.equip && o3.rows === 2, JSON.stringify(o3));

  /* 7. a wrong reading: staff mark it not used (kept); delete stays admin-only (existing tombstone rule) */
  await page.evaluate(() => openEvent("e1")); await sleep(300);
  const tid = await page.evaluate(() => { const t = trainsOf("e1").filter(x => x.noise && x.noise.slm23 && x.status === "ended").slice(-1)[0]; openTrain(t.id); return t.id; }); await sleep(300);
  await page.evaluate(() => { window.__p = window.prompt; window.prompt = () => "Wrong position"; });
  await click(page, "[data-slm-void]"); await sleep(300);
  const vd = await page.evaluate(id => { window.prompt = window.__p; deleteSample(id); const t = db.trains.find(x => x.id === id); return { st: t && t.status, why: t && t.notUsedReason, still: !!t, tomb: (db.deletions || []).some(d => d.trainId === id), btn: !!document.querySelector("[data-slm-unvoid]") }; }, tid);
  check(L("Void reading keeps it with a reason; a non-admin cannot delete it (no row removed)"), vd.st === "not_used" && vd.why === "Wrong position" && vd.still && !vd.tomb && vd.btn, JSON.stringify(vd));

  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}

const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "test-results.json"), JSON.stringify({ when: new Date().toISOString(), passed: results.length - failed, total: results.length, results }, null, 2));
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
