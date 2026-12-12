/* v48.23.14 (John, 11 Dec 2026, after Austal 0019404-HHMP-003): SLM equipment / task fields + photo, separate
   "+ Vibration measurement" (HAVIB, V01 ...) with HAV meter + tool info, blank-value warning at Save & next, reader helpers.
   Quick switcher (12 Dec): sticky switcher bar, + Measure router, + Log HAVIB for this tool.
   Usage: ROOT=<repo> [SHOTS=<dir>] node work/v48-23-14/slm-havib.test.mjs
   Chromebook 1366x768 + 1920x869 and Pixel 7. Made-up data only; Supabase mocked in memory (no production reads or writes). */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root } from "../v48-19c/harness.mjs";
const OUT = process.env.SHOTS || "/tmp/v482314-shots"; fs.mkdirSync(OUT, { recursive: true });
const FIX = path.join(root, "work/v48-23/fixtures");
const results = []; function check(name, ok, detail) { results.push({ ok: !!ok, name }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 600) : "")); }
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const html = fs.readFileSync(path.join(root, "field.html"), "utf8"), sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8"), nzs = fs.readFileSync(path.join(root, "noise.js"), "utf8");
check("APP_VERSION / title / header 48.23.14; sw cache envss-field-v48-23-14; noise.js 48.23.14", /const APP_VERSION = "48\.23\.14";/.test(html) && /<title>ENVSS Field v48\.23\.14<\/title>/.test(html) && /id="appVersion">v48.23.14</.test(html) && /const CACHE = "envss-field-v48-23-14";/.test(sw) && /const NOISE_VERSION = "48\.23\.14";/.test(nzs) && !/\?v=48\.23\.13/.test(html));
check("photo names: noiseTask/havibTask -> _task_, havibMeter -> _havib_, vibration files are V## (never N##)", /field === "noiseTask"\) return "task"/.test(html) && /field === "havibTask"\) return "task"/.test(html) && /field === "havibMeter"\) return "havib"/.test(html) && /"_V" \+ String\(h \? h\.no : 0\)\.padStart\(2, "0"\)/.test(html));
const VPS = { chromebook: VIEWPORTS.chromebook, chromebook1920: { viewport: Object.assign({}, VIEWPORTS.chromebook.viewport, { width: 1920, height: 869 }), ua: VIEWPORTS.chromebook.ua }, pixel7: VIEWPORTS.pixel7 };
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const screenshot = (page, name) => page.screenshot({ path: OUT + "/" + name + ".png", fullPage: true });
const click = (page, sel) => page.evaluate(s => { const b = document.querySelector(s); if (!b) return false; b.scrollIntoView({ block: "center" }); b.click(); return true; }, sel);
const type = (page, sel, v) => page.evaluate((s, v) => { const e = document.querySelector(s); if (!e) return false; e.focus(); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); e.blur(); return true; }, sel, v);
async function upload(page, sel, file, crop) { const el = await page.$(sel); if (!el) return false; await el.uploadFile(file); await sleep(700); if (crop) for (let i = 0; i < 20; i++) { if (await click(page, "#nzCropWhole")) break; await sleep(200); } await sleep(500); return true; }
async function dismiss(page, ms = 1200) { const end = Date.now() + ms; while (Date.now() < end) { const hit = await page.evaluate(() => { const b = document.querySelector("#g19Yes, #v46Yes, #v488No, #cgNo"); if (b) { b.click(); return true; } const got = [...document.querySelectorAll(".v483-modal button, .cg-modal button")].find(x => /Got it|Later|No\b/i.test(x.textContent)); if (got) { got.click(); return true; } return false; }); await sleep(hit ? 200 : 120); } }
for (const vp of Object.keys(VPS)) {
  const L = s => vp + ": " + s;
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  const errs = []; page.on("pageerror", e => errs.push(String(e))); page.on("console", m => { if (m.type() === "error" && !/supabase|net::|Failed to load resource|127\.0\.0\.1:9/i.test(m.text())) errs.push(m.text()); });
  const msgs = []; page.on("dialog", d => { msgs.push(d.message()); if (d.type() === "prompt") d.accept("Test reason"); else if (page.dlg === "dismiss") d.dismiss(); else d.accept(); });
  await page.setViewport(VPS[vp].viewport); await page.setUserAgent(VPS[vp].ua); await page.setRequestInterception(true);
  const store = {}; mockSupabase(page, store, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(SESSION); await page.reload({ waitUntil: "networkidle0" }); await sleep(500);
  await page.evaluate(TODAY => {
    db.projects = [{ id: "p1", number: "0019999", name: "probe noise", source: "field", site: "Test site" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0019999-HHMP-003", type: "noise", podioEventKind: "noise", date: TODAY, stage: "planned", audit: [], noiseMode: "slm",
      noiseEquip: [{ id: "m1", type: "slm", model: "B&K 2250", serial: "3005012", slmClass: "1", labCal: "2026-03-12" }],
      noiseCal: { [TODAY]: { meters: { m1: { pre: { ref: "94.0", reading: "93.9", calSerial: "CAL1", at: new Date().toISOString(), by: "test", result: "pass", dev: -0.1 } } } } } }];
    db.trains = [{ id: "tOld", eventId: "e1", pouch: "1", sampleNo: 1, trainKind: "noise_static", contaminantId: "NOISE", mode: "static", status: "prepped", shiftDate: TODAY, audit: [], location: "Fans",
      noise: { slm23: true, v20: true, method: "slm", scope: "area", slmId: "m1", values: { LAeq: { v: "84.1", src: "manual" } }, octave: {}, hpdAtt: [], src: {}, source: "Fans" } }];
    db.catalogs.contaminants = [{ id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
    persist();
  }, TODAY);
  /* reader helpers */
  const u = await page.evaluate(() => { const S = ENVSS_NOISE.slm;
    const p1 = S.parseSlmScreen("FREQUENCY ANALYZER ADV.\nErrol Dick \\ 261209 002\n00:00:41\nLAF 78.5 dB\nLAeq 95.0 dB\n| 79.5 dB\n{Creal 93,9 dB\n114.5 gg\nSpec Broad XL");
    const p2 = S.parseSlmScreen("LAeq 95.0 dB\nLCeq 29.3 dB\nLCpeak 80.1 dB");
    return { p1, p2, fix: [S.fixRecordId("251208 002", "2026-12-09"), S.fixRecordId("261209 002", "2026-12-09"), S.fixRecordId("110101 002", "2026-12-09")], lcd: typeof S.lcdCrops === "function" && typeof S.lcdBox === "function" }; });
  check(L("reader: labels lost under LAeq -> LCeq / LCpeak taken by position; record ID read without 'Internal Disk'"), u.p1.LAeq === "95.0" && u.p1.LCeq === "93.9" && u.p1.LCpeak === "114.5" && u.p1.recordId === "261209 002" && u.p1.posGuess, JSON.stringify(u.p1));
  check(L("reader: implausible LCeq (66 dB under LAeq) and LCpeak below LAeq are dropped, not saved"), u.p2.LAeq === "95.0" && !u.p2.LCeq && !u.p2.LCpeak, JSON.stringify(u.p2));
  check(L("reader: record day one or two digits off is put right from the reading date; far-off left alone"), u.fix[0] === "261209 002" && u.fix[1] === "261209 002" && u.fix[2] === "110101 002" && u.lcd, JSON.stringify(u.fix));
  /* event: vibration card */
  await page.evaluate(() => openEvent("e1")); await sleep(500); await dismiss(page, 600);
  const e0 = await page.evaluate(() => ({ card: !!document.getElementById("nzHav"), btn: (document.querySelector("[data-hav-new]") || {}).textContent || "", slm: !!document.querySelector("[data-slm-new]") }));
  check(L("noise event shows its own Hand-arm vibration card with '+ Vibration measurement' beside '+ Add SLM measurement'"), e0.card && /\+ Vibration measurement/.test(e0.btn) && e0.slm, JSON.stringify(e0));
  const trainsBefore = await page.evaluate(() => db.trains.length);
  await click(page, "[data-hav-new]"); await sleep(300);
  const f0 = await page.evaluate(() => ({ form: !!document.getElementById("nzHForm"), title: (document.querySelector("#nzHForm strong") || {}).textContent, model: (document.getElementById("nzH-meterModel") || {}).value,
    ids: ["meterModel", "meterSerial", "adapter", "calDate", "calCheck", "equipName", "equipMake", "power", "location", "task", "exposureMin", "operator", "a8", "pts", "meterTime", "date", "notes"].filter(k => !document.getElementById("nzH-" + k)),
    take: ['[data-hav-take="task"]', '[data-hav-take="meter"]'].filter(s => !document.querySelector(s)) }));
  check(L("V01 form: HAV meter (model default SVANTEK SV 103, serial, adapter, cal date / check), tool (name, make / model, power source, location, task, daily trigger time), A(8), pts, meter time, both photo buttons"), f0.form && /V01/.test(f0.title) && f0.model === "SVANTEK SV 103" && !f0.ids.length && !f0.take.length, JSON.stringify(f0));
  for (const [k, v] of [["meterSerial", "SV-55120"], ["equipName", "Air powered grinder"], ["equipMake", "Atlas Copco GTG21"], ["location", "Bay 3"], ["task", "Grinding welds"], ["exposureMin", "120"], ["a8", "5.46"], ["pts", "476"], ["meterTime", "09:56:00"]]) await type(page, "#nzH-" + k, v);
  await page.select("#nzH-adapter", "Palm adapter"); await page.select("#nzH-power", "Air / pneumatic");
  await upload(page, '[data-hav-take="task"]', path.join(FIX, "bk2250-broadband.jpg"));
  await upload(page, '[data-hav-take="meter"]', path.join(FIX, "bk2250-broadband.jpg"));
  await page.screenshot({ path: `${OUT}/${vp}-01-vibration-form.png`, fullPage: true });
  const h1 = await page.evaluate(() => JSON.parse(JSON.stringify(eventById("e1").havib[0])));
  check(L("V01 saved on the event as structured data (meter, adapter, tool, power, task, A(8) 5.46, 476 pts) with tool and SV103 photos stored"), h1.no === 1 && h1.meterSerial === "SV-55120" && h1.adapter === "Palm adapter" && h1.power === "Air / pneumatic" && h1.equipName === "Air powered grinder" && h1.a8 === "5.46" && h1.pts === "476" && /^envss-photo:/.test(h1.taskPhoto) && /^envss-photo:/.test(h1.meterPhoto) && h1.taskPhoto !== h1.meterPhoto && Object.values(h1.photoRefs).map(r => r.field).sort().join() === "havibMeter,havibTask", JSON.stringify(h1).slice(0, 500));
  check(L("every vibration edit is audited on V01 and on the event"), (h1.audit || []).some(a => /Changed a8/.test(a.action) && a.to === "5.46") && await page.evaluate(() => (eventById("e1").audit || []).some(a => /^V01 /.test(a.action))));
  await click(page, "[data-hav-next]"); await sleep(300);
  const h2 = await page.evaluate(() => { const l = eventById("e1").havib; return { n: l.length, v1: l[0].status, v2: l[1] && { no: l[1].no, serial: l[1].meterSerial, adapter: l[1].adapter, a8: l[1].a8 }, title: (document.querySelector("#nzHForm strong") || {}).textContent }; });
  check(L("Save & next vibration: V01 done, V02 opens with the meter serial / adapter carried over (tool and result blank)"), h2.n === 2 && h2.v1 === "done" && h2.v2.no === 2 && h2.v2.serial === "SV-55120" && h2.v2.adapter === "Palm adapter" && !h2.v2.a8 && /V02/.test(h2.title), JSON.stringify(h2));
  page.dlg = "dismiss"; msgs.length = 0; await click(page, "[data-hav-save]"); await sleep(200); page.dlg = "accept";
  check(L("saving V02 with no tool / A(8) warns and lists what is missing"), msgs.some(m => /V02 still needs/.test(m) && /A\(8\)/.test(m)) && await page.evaluate(() => !!document.getElementById("nzHForm")), JSON.stringify(msgs));
  await click(page, "[data-hav-close]"); await sleep(200);
  const l1 = await page.evaluate(() => ({ rows: [...document.querySelectorAll("#nzHav .nz-hrow b")].map(b => b.textContent), trains: db.trains.length, slmRows: document.querySelectorAll("#nzSlm [data-slm-open]").length }));
  check(L("vibration rows are V02 / V01 (own badge), never noise samples: db.trains and the SLM list are unchanged"), l1.rows.join() === "V02,V01" && l1.trains === trainsBefore && l1.slmRows === 1, JSON.stringify(l1));
  await page.screenshot({ path: `${OUT}/${vp}-02-event-cards.png`, fullPage: true });
  /* SLM reading: equipment fields + task photo */
  const old0 = await page.evaluate(() => JSON.stringify(db.trains.find(t => t.id === "tOld").noise));
  await page.evaluate(() => openTrain("tOld")); await sleep(400);
  const old1 = await page.evaluate(() => ({ n: JSON.stringify(db.trains.find(t => t.id === "tOld").noise), eq: !!document.getElementById("nzS-equipName") }));
  check(L("an older SLM reading opens with the new (empty) equipment fields and is not changed by opening it"), old1.eq && old1.n === old0, old1.n);
  await page.evaluate(() => openEvent("e1")); await sleep(300);
  await click(page, "[data-slm-new]"); await sleep(400); await dismiss(page, 400);
  await click(page, '[data-slm-scope="task"]'); await sleep(300);
  const s0 = await page.evaluate(() => ({ ids: ["#nzS-equipName", "#nzS-equipMake", "#nzS-equipTask", '[data-slm-take="task"]', '[data-slm-take="screen"]'].filter(s => !document.querySelector(s)) }));
  check(L("SLM reading: Equipment / tool name, Make / model, Task / activity and a separate Equipment / task photo button"), !s0.ids.length, JSON.stringify(s0));
  await type(page, "#nzS-equipName", "Air powered grinder"); await type(page, "#nzS-equipMake", "Makita GA9020"); await type(page, "#nzS-equipTask", "Grinding weld");
  await type(page, "#nzS-source", "Grinding on deck");
  await upload(page, '#nzS [data-slm-take="task"]', path.join(FIX, "bk2250-broadband.jpg"), true);
  for (let i = 0; i < 40 && !(await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return !!(t && t.noise.taskPhoto); })); i++) await sleep(250);   /* slow phone profile: wait for the photo store */
  const s1 = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { n: JSON.parse(JSON.stringify(t.noise)), loc: t.location, refs: Object.values(t.photoRefs || {}).map(r => r.field), ocr: ENVSS_NOISE.slm.ocrState(t.id, "screen"), audit: (t.audit || []).map(a => a.action) }; });
  check(L("equipment saved on t.noise; task photo stored as noiseTask (not the meter photo, no reading of it)"), s1.n.equipName === "Air powered grinder" && s1.n.equipMake === "Makita GA9020" && s1.n.equipTask === "Grinding weld" && /^envss-photo:/.test(s1.n.taskPhoto) && !s1.n.photo && s1.refs.join() === "noiseTask" && !s1.ocr && s1.audit.some(a => /Equipment \/ task photo added/.test(a)), JSON.stringify(s1).slice(0, 600));
  check(L("reports / COC location carries the equipment after the source"), s1.loc === "Grinding on deck · Air powered grinder (Makita GA9020)", s1.loc);
  /* v48.23.14 lockdown: hard required fields (new readings carry noise.req) */
  page.dlg = "accept"; msgs.length = 0; const id0 = await page.evaluate(() => view.trainId);
  check(L("new readings carry the lockdown flag; new fields: equipment serial, operational state + chips, measurement position + chips, Scan nameplate"), await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return t.noise.req === 1 && ["#nzS-equipSerial", "#nzS-equipState", "#nzS-measPosition", '[data-slm-chip="equipState"]', '[data-slm-chip="measPosition"]', '[data-slm-take="plate"]', "[data-slm-same]"].every(s => document.querySelector(s)); }));
  await click(page, "[data-slm-next]"); await sleep(300);
  const g1 = await page.evaluate(() => ({ id: view.trainId, list: [...document.querySelectorAll("#nzS-reqlist li")].map(l => l.dataset.req), act: document.activeElement && document.activeElement.id }));
  check(L("Save & next blocked: red list names every missing required field, focus on the first, no confirm to click through"), g1.id === id0 && ["photo", "LAeq", "LCpeak", "LCeq", "equipState", "measPosition"].every(k => g1.list.includes(k)) && !g1.list.includes("equipName") && !msgs.length, JSON.stringify({ g1, msgs }));
  await click(page, "[data-slm-done]"); await sleep(300);
  check(L("Done is blocked the same way"), await page.evaluate(id => view.trainId === id && !!document.getElementById("nzS-reqlist"), id0));
  await click(page, '[data-slm-chip="equipState"][data-v="Grinding"]'); await sleep(150); await click(page, '[data-slm-chip="measPosition"][data-v="Operator ear"]'); await sleep(150);
  await type(page, "#nzS-LAeq", "80.0"); await type(page, "#nzS-LCpeak", "114.5"); await type(page, "#nzS-LCeq", "93.9"); await type(page, "#nzS-startTime", "09:57:59");
  const g2 = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { st: t.noise.equipState, pos: t.noise.measPosition, list: [...document.querySelectorAll("#nzS-reqlist li")].map(l => l.dataset.req) }; });
  check(L("chips fill operational state / position; the red list shrinks live to what is still missing (meter photo)"), g2.st === "Grinding" && g2.pos === "Operator ear" && g2.list.join() === "photo", JSON.stringify(g2));
  await click(page, "[data-slm-next]"); await sleep(300);
  check(L("still blocked with only the meter photo missing"), await page.evaluate(id => view.trainId === id, id0));
  await upload(page, '#nzS [data-slm-take="screen"]', path.join(FIX, "bk2250-broadband.jpg"), true);
  for (let i = 0; i < 40 && !(await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return !!(t && t.noise.photo); })); i++) await sleep(250);
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); t.noise.values.LAeq = { v: "80.0", src: "manual" }; t.noise.values.LCpeak = { v: "114.5", src: "manual" }; t.noise.values.LCeq = { v: "93.9", src: "manual" }; t.noise.src = { LAeq: "manual", LCpeak: "manual", LCeq: "manual" }; t.noise.date = todayAwst(); t.shiftDate = todayAwst(); });
  /* multiple task photos + delete */
  await upload(page, '#nzS [data-slm-take="task"]', path.join(FIX, "bk2250-broadband.jpg"), true);
  for (let i = 0; i < 40 && !(await page.evaluate(() => (db.trains.find(x => x.id === view.trainId).noise.taskPhotos || []).length >= 2)); i++) await sleep(250);
  const mp = await page.evaluate(() => { const n = db.trains.find(x => x.id === view.trainId).noise; return { n: (n.taskPhotos || []).length, first: n.taskPhoto === n.taskPhotos[0], figs: document.querySelectorAll("#nzS-gallery .nz-gfig").length, del: document.querySelectorAll("[data-slm-tdel]").length }; });
  check(L("multiple equipment / task photos: list t.noise.taskPhotos (2), gallery with a delete button each, taskPhoto = first"), mp.n === 2 && mp.first && mp.figs === 2 && mp.del === 2, JSON.stringify(mp));
  await screenshot(page, vp + "-04-lockdown-reading");
  /* nameplate OCR (text source stubbed so the test is offline and repeatable) */
  await page.evaluate(() => { window.ENVSS_PLATE_TEXT = async () => "MAKITA\nANGLE GRINDER\nModel GA9020\n230V 2200W\nSerial No. 123456Y"; const t = db.trains.find(x => x.id === view.trainId); t.noise.equipMake = ""; t.noise.src.equipMake = ""; });
  await upload(page, '#nzS [data-slm-take="plate"]', path.join(FIX, "bk2250-broadband.jpg"), true);
  for (let i = 0; i < 40 && !(await page.evaluate(() => (db.trains.find(x => x.id === view.trainId).noise.taskPhotos || []).length >= 3 && !!db.trains.find(x => x.id === view.trainId).noise.equipSerial)); i++) await sleep(250);
  const pl = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { make: t.noise.equipMake, serial: t.noise.equipSerial, name: t.noise.equipName, n: t.noise.taskPhotos.length, inp: document.getElementById("nzS-equipSerial").value, p2: ENVSS_NOISE.lockdown.parsePlate("ATLAS COPCO\nType: GTG21 F085\nS/N: B1234567"), p3: ENVSS_NOISE.lockdown.parsePlate("Milwaukee M18 FUEL\nCat. No. 2880-20\nSER. NO. J45A21300123") }; });
  check(L("Scan nameplate: make / model and serial filled (editable), equipment name kept, nameplate photo added to the task photos"), pl.make === "Makita GA9020" && pl.serial === "123456Y" && pl.inp === "123456Y" && pl.name === "Air powered grinder" && pl.n === 3, JSON.stringify(pl));
  check(L("nameplate parser: Atlas Copco Type / S/N, Milwaukee Cat. No. / SER. NO."), pl.p2.make === "Atlas Copco" && pl.p2.model === "GTG21" && pl.p2.serial === "B1234567" && pl.p3.make === "Milwaukee" && pl.p3.model === "2880-20" && pl.p3.serial === "J45A21300123", JSON.stringify([pl.p2, pl.p3]));
  msgs.length = 0; await click(page, "[data-slm-tdel='2']"); await sleep(300);
  check(L("a task photo can be removed one at a time (audited)"), await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return t.noise.taskPhotos.length === 2 && (t.audit || []).some(a => /Equipment \/ task photo removed/.test(a.action)); }));
  /* + Same equipment / task / area: reuse last photos */
  await click(page, "[data-slm-same]"); await sleep(300);
  const sm0 = await page.evaluate(() => ({ modal: !!document.getElementById("nzSameModal"), reuse: (document.getElementById("nzSameReuse") || {}).textContent || "", nw: !!document.getElementById("nzSameNew") }));
  check(L("+ Same equipment / task / area asks: Reuse last photos (2) or Add new photos"), sm0.modal && /Reuse last photos \(2\)/.test(sm0.reuse) && sm0.nw, JSON.stringify(sm0));
  await click(page, "#nzSameReuse"); await sleep(500); await dismiss(page, 300);
  const sm1 = await page.evaluate(id => { const a = db.trains.find(x => x.id === id), t = db.trains.find(x => x.id === view.trainId); return { moved: t !== a, prevSaved: !!a.noise.savedAt, f: ["source", "equipName", "equipMake", "equipSerial", "equipTask", "scope"].every(k => t.noise[k] === a.noise[k]), cleared: !t.noise.equipState && !t.noise.measPosition && !t.noise.photo && !Object.keys(t.noise.values || {}).length, ph: JSON.stringify(t.noise.taskPhotos) === JSON.stringify(a.noise.taskPhotos), refs: Object.values(t.photoRefs || {}).every(r => r.reusedFrom === a.id), gal: document.querySelectorAll("#nzS-gallery .nz-gfig").length, add: !!document.querySelector('#nzS-taskphoto [data-slm-take="task"]'), req: t.noise.req }; }, id0);
  check(L("Reuse: new reading has source / equipment / make / serial / task / scope copied, state + position + meter values + meter photo cleared, the 2 photo references reused, + Add photo still there"), sm1.moved && sm1.prevSaved && sm1.f && sm1.cleared && sm1.ph && sm1.refs && sm1.gal === 2 && sm1.add && sm1.req === 1, JSON.stringify(sm1));
  const id1 = await page.evaluate(() => view.trainId);
  /* back with an unfinished reading: void with reason or stay */
  page.dlg = "dismiss"; await click(page, "[data-slm-back]"); await sleep(300); page.dlg = "accept";
  check(L("leaving an unfinished reading by ← asks: void with a reason, or stay (Cancel stays)"), await page.evaluate(id => view.trainId === id, id1) && msgs.some(m => /is not finished/.test(m)));
  /* event card gates */
  await page.evaluate(() => openEvent("e1")); await sleep(400); await dismiss(page, 300);
  const gc = await page.evaluate(() => ({ gate: !!document.getElementById("nzOpenGate"), add: !!document.querySelector("[data-slm-new]"), locked: !!document.querySelector("[data-slm-new-locked]"), same: !!document.querySelector("[data-slm-same-ev]") }));
  check(L("event card: an unfinished new reading locks + Add SLM measurement / + Same (notice with Open reading)"), gc.gate && !gc.add && gc.locked && gc.same, JSON.stringify(gc));
  await page.evaluate(id => { const t = db.trains.find(x => x.id === id); t.status = "not_used"; t.voided = true; t.voidReason = "test void"; persist(); render(); }, id1); await sleep(300);
  await click(page, "[data-slm-same-ev]"); await sleep(300);
  await click(page, "#nzSameNew"); await sleep(500); await dismiss(page, 300);
  const sm2 = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { ph: (t.noise.taskPhotos || []).length, eq: t.noise.equipName, sameAs: !!t.noise.sameAs }; });
  check(L("event card + Same with Add new photos: equipment copied, task photo list starts empty"), sm2.ph === 0 && sm2.eq === "Air powered grinder" && sm2.sameAs, JSON.stringify(sm2));
  const id2 = await page.evaluate(() => view.trainId);
  await page.evaluate(id => { const t = db.trains.find(x => x.id === id); t.status = "not_used"; t.voided = true; t.voidReason = "test void"; persist(); }, id2);
  /* legacy reading keeps the old warning (no hard block) */
  await page.evaluate(() => openTrain("tOld")); await sleep(300); msgs.length = 0; page.dlg = "dismiss";
  await click(page, "[data-slm-next]"); await sleep(300); page.dlg = "accept";
  check(L("older reading (no lockdown flag) keeps the old confirm for blank LCpeak / LCeq and is never hard-blocked"), msgs.some(m => /LCpeak, LCeq/.test(m) && /Cancel = go back/.test(m)) && !(await page.evaluate(() => !!document.getElementById("nzS-reqlist"))), JSON.stringify(msgs));
  /* steps checklist + HPD required + Mark event complete gate (reading dates set to today: the meter photo read can set the fixture's own date) */
  await page.evaluate(() => { db.trains.forEach(t => { if (t.eventId === "e1" && t.noise) { t.noise.date = todayAwst(); t.shiftDate = todayAwst(); } }); persist(); openEvent("e1"); }); await sleep(400); await dismiss(page, 300);
  const st = await page.evaluate(() => ({ steps: [...document.querySelectorAll("#nzSteps li")].map(l => l.dataset.step + ":" + l.className), hpd: (document.querySelector("#hpdCard .hpd-help") || {}).textContent || "", order: !!document.querySelector("#nzSteps + #nzSlm, #nzSteps ~ #nzSlm"), det: ENVSS_NOISE.lockdown.steps(eventById("e1")).map(x => x.detail) }));
  check(L("noise event shows the 4-step checklist (pre-cal done; HPD, measurements, post-cal to do) above the SLM card"), st.steps.join() === "pre:ok,hpd:todo,meas:todo,post:todo" && st.order, JSON.stringify(st));
  check(L("Hearing protection onsite card says Required (step 2) on noise events"), /Required \(step 2\)/.test(st.hpd), st.hpd);
  await page.evaluate(() => markEventUpload("e1")); await sleep(300);
  const bm = await page.evaluate(() => ({ modal: !!document.getElementById("nzBlockModal"), items: [...document.querySelectorAll("#nzBlockModal [data-block]")].map(l => l.dataset.block), done: !!eventById("e1").uploadReady, logged: (eventById("e1").audit || []).some(a => /Mark event complete blocked/.test(a.action)) }));
  check(L("Mark event complete blocked with a checklist (HPD, unfinished measurements, post-cal) and jump buttons; event not completed; audited"), bm.modal && ["hpd", "meas", "post"].every(k => bm.items.includes(k)) && !bm.done && bm.logged, JSON.stringify(bm));
  await click(page, '#nzBlockModal [data-nz-jump="#hpdCard"]'); await sleep(200);
  msgs.length = 0; await click(page, '#hpdCard [data-hpd="none"]'); await sleep(300);
  const hp = await page.evaluate(() => ({ st: eventById("e1").hpd.status, why: eventById("e1").hpd.noneReason, done: ENVSS_HPD.auditDone(eventById("e1")), legacy: ENVSS_HPD.auditDone({ hpd: { status: "none_onsite" } }) }));
  check(L("None onsite asks for a reason; HPD audit done with it; an older None onsite with no reason is not done"), hp.st === "none_onsite" && hp.why === "Test reason" && hp.done && !hp.legacy && msgs.some(m => /no hearing protection onsite/i.test(m)), JSON.stringify(hp));
  await page.screenshot({ path: OUT + "/" + vp + "-05-steps-hpd.png", fullPage: true });
  /* pre-cal gate on a fresh noise event */
  await page.evaluate(TODAY => { db.events.push({ id: "e4", projectId: "p1", code: "0019999-NSEOC-001", type: "hygiene", podioEventKind: "noise", date: TODAY, stage: "planned", audit: [], noiseMode: "slm", noiseEquip: [{ id: "m2", type: "slm", model: "B&K 2250", serial: "3005099", slmClass: "1", labCal: "2026-03-12" }] }); persist(); openEvent("e4"); }, TODAY); await sleep(400); await dismiss(page, 300);
  const pg = await page.evaluate(() => ({ gate: !!document.getElementById("nzPreGate"), jump: !!document.querySelector("[data-slm-jumpcal]"), add: !!document.querySelector("[data-slm-new]"), made: ENVSS_NOISE.slm.slmNew(eventById("e4"), null) }));
  check(L("Step 1 gate: no pre-cal today = + Add SLM locked, notice with Go to the pre-cal check, and slmNew refuses"), pg.gate && pg.jump && !pg.add && pg.made === null, JSON.stringify(pg));
  await click(page, "[data-slm-jumpcal]"); await sleep(300);
  check(L("Go to the pre-cal check opens the pre-calibration form"), await page.evaluate(() => !!document.getElementById("nzSlmCal")));
  /* Podio mapping, locked titles, duplicates, Event Audit */
  const pm = await page.evaluate(TODAY => { const A = envssAuto;
    const vent = A.groupsOf({ jobTypes: ["HHMP", "VENT", "NSEOC-ACA"] }, { appId: "30888385", kind: "vent", fieldType: "hygiene" })[0].token;
    const noise = A.groupsOf({ jobTypes: ["HHMP", "VENT", "NSEOC-ACA"] }, { appId: "30888380", kind: "noise", fieldType: "hygiene" })[0].token;
    const k = ["NSEOC", "NSEOC-ACA", "HAVIB", "VENT", "RFT", "AFM", "HHMP", "HYG", "DMIRS-SRS", "ACA"].map(t => t + "=" + A.kindOfToken(t)).join(",");
    const p = db.projects[0];
    const id1 = A.startManual(p, { itemId: "9001", jobNumber: "0019999", startDate: TODAY, planned: true, jobTypes: ["NSEOC-ACA"], reference: "0019999-Probe-HYG-NSEOC-ACA-Site" });
    const ev1 = eventById(id1);
    const id2 = A.startManual(p, { itemId: "9002", jobNumber: "0019999", startDate: TODAY, planned: true, jobTypes: ["HAVIB"], reference: "0019999-Probe-HYG-HAVIB-Site" });
    const ev2 = eventById(id2);
    const id3 = A.startManual(p, { itemId: "9003", jobNumber: "0019999", startDate: TODAY, planned: true, jobTypes: ["NSEOC"], reference: "0019999-Probe-HYG-NSEOC-Site" });
    return { vent, noise, k, c1: ev1 && ev1.code, k1: ev1 && ev1.podioEventKind, t1: ev1 && ev1.type, c2: ev2 && ev2.code, h2: ev2 && ev2.havibEvent, id3, dup: !!document.getElementById("evDupPrompt"), lbl: ev2 && eventTypeLabel(ev2) }; }, TODAY);
  check(L("Podio mapping: Vent Survey / Occ Noise apps take their own code (VENT / NSEOC-ACA, never HHMP); NSEOC*, HAVIB -> noise, VENT -> vent, RFT -> fit, AFM -> fibre, HHMP / HYG / DMIRS-SRS / ACA -> hygiene"), pm.vent === "VENT" && pm.noise === "NSEOC-ACA" && pm.k === "NSEOC=noise,NSEOC-ACA=noise,HAVIB=noise,VENT=vent,RFT=fit,AFM=fibre,HHMP=,HYG=,DMIRS-SRS=,ACA=", JSON.stringify(pm));
  check(L("HYG item NSEOC-ACA -> 0019999-NSEOC-ACA-001 Noise event (type stays hygiene); HAVIB -> 0019999-HAVIB-001 'Noise / vibration event'"), pm.c1 === "0019999-NSEOC-ACA-001" && pm.k1 === "noise" && pm.t1 === "hygiene" && pm.c2 === "0019999-HAVIB-001" && pm.h2 && pm.lbl === "Noise / vibration event", JSON.stringify(pm));
  check(L("starting another noise event while an unused planned one is on the same date is blocked with 'Open existing planned event'"), pm.id3 === false && pm.dup && /Open existing planned event/.test(await page.evaluate(() => document.getElementById("evDupOpen").textContent)), JSON.stringify(pm));
  await click(page, "#evDupOpen"); await sleep(300);
  check(L("Open existing planned event opens it"), await page.evaluate(() => view.page === "event" && /NSEOC/.test(eventById(view.eventId).code)));
  await page.evaluate(TODAY => { db.events.push({ id: "e2", projectId: "p1", code: "0019999-HHMP-002", type: "hygiene", podioEventKind: "vent", date: TODAY, stage: "planned", audit: [] }, { id: "e3", projectId: "p1", code: "0019999-VENT-001", type: "hygiene", podioEventKind: "vent", date: TODAY, stage: "planned", audit: [] }); persist(); openProject("p1"); }, TODAY); await sleep(500); await dismiss(page, 300);
  const au = await page.evaluate(() => ({ card: !!document.getElementById("evAuditCard"), kinds: [...document.querySelectorAll("#evAuditCard [data-evaudit]")].map(l => l.dataset.evaudit + ":" + l.textContent.split(":")[0]) }));
  check(L("Event Audit card on the project: HHMP title on a Vent survey, unused PLANNED duplicate, readings with data still PREPPED"), au.card && au.kinds.includes("title:0019999-HHMP-002") && au.kinds.some(k => /^duplicate:/.test(k)) && au.kinds.includes("prepped:0019999-HHMP-003"), JSON.stringify(au));
  await page.screenshot({ path: OUT + "/" + vp + "-06-event-audit.png", fullPage: true });
  await page.evaluate(() => { view.page = "editEvent"; view.eventId = "e2"; render(); }); await sleep(300);
  const ed = await page.evaluate(() => ({ ro: !!(document.getElementById("ecode") || {}).readOnly, locked: !!document.getElementById("ecodeLocked"), ovr: !!document.getElementById("ecodeOverride") }));
  check(L("Edit event: title shown read-only; staff see 'Only the office / an admin can change'"), ed.ro && (ed.locked || ed.ovr), JSON.stringify(ed));
  await page.evaluate(() => { window.isAdmin = () => true; render(); }); await sleep(300);
  await page.evaluate(() => { const o = document.getElementById("ecodeOverride"); o.checked = true; o.dispatchEvent(new Event("change", { bubbles: true })); document.getElementById("ecodeNew").value = "0019999-VENT-002"; });
  msgs.length = 0; await page.evaluate(() => saveEventEdits()); await sleep(200);
  check(L("override with no reason is refused"), await page.evaluate(() => eventById("e2").code === "0019999-HHMP-002") && msgs.some(m => /reason/i.test(m)), JSON.stringify(msgs));
  await page.evaluate(() => { view.page = "editEvent"; view.eventId = "e2"; render(); const o = document.getElementById("ecodeOverride"); o.checked = true; document.getElementById("ecodeNew").value = "0019999-vent-002"; document.getElementById("ecodeWhy").value = "Vent survey titled HHMP by mistake"; saveEventEdits(); }); await sleep(300);
  const ov = await page.evaluate(() => { const e = eventById("e2"); return { code: e.code, o: e.codeOverride && e.codeOverride.reason, a: (e.audit || []).some(a => /office \/ admin override/.test(a.action) && a.from === "0019999-HHMP-002" && a.to === "0019999-VENT-002"), keep: envssAuto.canRenameCode(e) }; });
  check(L("Office / Admin override with a reason changes the title, logs it on the event audit, and a Podio refresh can no longer rename it"), ov.code === "0019999-VENT-002" && ov.o && ov.a && ov.keep === false, JSON.stringify(ov));
  /* banner when a background read finishes without values after leaving */
  const bn = await page.evaluate(() => { const S = ENVSS_NOISE; const t = db.trains.find(x => x.id === "tOld"); return typeof S.slm.ocrState === "function"; });

  /* ===== v48.23.14 quick switcher (John, 12 Dec 2026 t1224u / t1225u): sticky switcher bar, + Measure router, + Log HAVIB for this tool ===== */
  page.dlg = "accept";
  await page.evaluate(TODAY => {
    db.projects.push({ id: "p2", number: "0019888", name: "probe switcher", source: "field", site: "Test site" }, { id: "p3", number: "0019777", name: "probe router", source: "field", site: "Test site" });
    const tr = (id, ev, no, kind, extra) => Object.assign({ id, eventId: ev, pouch: String(no), sampleNo: no, trainKind: kind, contaminantId: kind.startsWith("noise") ? "NOISE" : "", mode: kind.endsWith("static") ? "static" : "personal", status: "prepped", shiftDate: TODAY, audit: [], location: "", person: { first: "A", last: "B" }, rpd: {}, hpd: {} }, extra || {});
    db.events.push({ id: "a1", projectId: "p2", code: "0019888-HHMP-001", type: "hygiene", date: TODAY, stage: "planned", audit: [] },
      { id: "n1", projectId: "p2", code: "0019888-NSEOC-ACA-001", type: "hygiene", podioEventKind: "noise", date: TODAY, stage: "planned", audit: [], noiseMode: "slm", noiseEquip: [{ id: "m9", type: "slm", model: "B&K 2250", serial: "3008286", slmClass: "1", labCal: "2026-03-12" }] },
      { id: "v1", projectId: "p2", code: "0019888-VENT-001", type: "hygiene", podioEventKind: "vent", date: TODAY, stage: "planned", audit: [] },
      { id: "h3", projectId: "p3", code: "0019777-HHMP-001", type: "hygiene", date: TODAY, stage: "planned", audit: [] });
    db.trains.push(tr("qa1", "a1", 1, "airborne_personal"), tr("qa2", "a1", 2, "airborne_personal"), tr("qd1", "a1", 3, "noise_personal"));
    persist();
  }, TODAY);
  await page.evaluate(() => openEvent("a1")); await sleep(400); await dismiss(page, 400);
  const qb = await page.evaluate(() => { const b = document.getElementById("qswBar"), hh = Math.round(document.querySelector(".app-header").getBoundingClientRect().height);
    return { bar: !!b, keys: [...document.querySelectorAll("#qswBar [data-qsw]")].map(x => x.dataset.qsw + "=" + x.textContent + (x.classList.contains("on") ? "*" : "")), pos: b && getComputedStyle(b).position, top: b && parseInt(b.style.top, 10), hh, measure: !!document.getElementById("qswMeasure"), over: document.documentElement.scrollWidth - innerWidth, pillsOver: b ? b.getBoundingClientRect().right - innerWidth : 99 }; });
  check(L("switcher bar on the event screen: Air (2)* / Dose badges (1) / SLM (0) / HAVIB (0) / Vent (0) pills, current one highlighted, + Measure"), qb.bar && qb.keys.join() === "air=Air (2)*,dose=Dose badges (1),slm=SLM (0),havib=HAVIB (0),vent=Vent (0)" && qb.measure, JSON.stringify(qb));
  check(L("switcher bar is sticky under the app header with no horizontal page overflow"), qb.pos === "sticky" && qb.top === qb.hh && qb.over <= 0 && qb.pillsOver <= 1, JSON.stringify(qb));
  await page.evaluate(() => window.scrollTo(0, 400)); await sleep(150);
  check(L("bar stays at the top while scrolling"), await page.evaluate(() => { const b = document.getElementById("qswBar"), r = b.getBoundingClientRect(); return document.documentElement.scrollHeight <= innerHeight + 5 || Math.abs(r.top - parseInt(b.style.top, 10)) <= 2; }));
  await screenshot(page, vp + "-07-switcher-air");
  await click(page, '#qswBar [data-qsw="slm"]'); await sleep(400); await dismiss(page, 300);
  const qs1 = await page.evaluate(() => ({ ev: view.eventId, on: ((document.querySelector("#qswBar .qsw-pill.on") || {}).dataset || {}).qsw, slm: !!document.getElementById("nzSlm"), page: view.page }));
  check(L("one tap on SLM opens the noise event (no Project events screen) with SLM highlighted and its card shown"), qs1.page === "event" && qs1.ev === "n1" && qs1.on === "slm" && qs1.slm, JSON.stringify(qs1));
  await click(page, '#qswBar [data-qsw="vent"]'); await sleep(400); await dismiss(page, 300);
  check(L("one tap on Vent opens the vent survey"), await page.evaluate(() => view.page === "event" && view.eventId === "v1" && document.querySelector("#qswBar .qsw-pill.on").dataset.qsw === "vent"));
  await click(page, '#qswBar [data-qsw="dose"]'); await sleep(400); await dismiss(page, 300);
  check(L("Dose badges goes to the event that holds the dose badges (the hygiene event here)"), await page.evaluate(() => view.eventId === "a1" && document.querySelector("#qswBar .qsw-pill.on").dataset.qsw === "dose"));
  /* + Measure from Project events: SLM with no pre-cal today -> pre-cal check, nothing created */
  const nEv0 = await page.evaluate(() => db.events.length), nT0 = await page.evaluate(() => db.trains.length);
  await page.evaluate(() => openProject("p2")); await sleep(400); await dismiss(page, 300);
  check(L("Project events screen has + Measure"), await click(page, "#qswMeasureProj"));
  await sleep(200);
  const mn = await page.evaluate(() => [...document.querySelectorAll("#qswMenu [data-qsw-add]")].map(b => b.dataset.qswAdd + ":" + (b.textContent.match(/→ (\S+)/) || [])[1]));
  check(L("+ Measure picker: Air / Dose badge / SLM / Vibration / Vent, each naming the event it goes into"), mn.join() === "air:0019888-HHMP-001,dose:0019888-NSEOC-ACA-001,slm:0019888-NSEOC-ACA-001,havib:0019888-NSEOC-ACA-001,vent:0019888-VENT-001", JSON.stringify(mn));
  await screenshot(page, vp + "-08-measure-menu");
  await click(page, '[data-qsw-add="slm"]'); await sleep(500); await dismiss(page, 300);
  const pc = await page.evaluate(() => ({ page: view.page, ev: view.eventId, cal: !!document.getElementById("nzSlmCal"), toast: (document.getElementById("qswToast") || {}).textContent || "", n: db.trains.length, e: db.events.length }));
  check(L("+ SLM reading honours Step 1: no pre-cal today = opens the noise event's pre-cal check with the notice, no reading made, no event made"), pc.page === "event" && pc.ev === "n1" && pc.cal && /Step 1/.test(pc.toast) && pc.n === nT0 && pc.e === nEv0, JSON.stringify(pc));
  await page.evaluate(() => { const ev = eventById("n1"); ev.noiseCal = { [todayAwst()]: { meters: { m9: { pre: { ref: "94.0", reading: "94.0", calSerial: "CAL9", at: new Date().toISOString(), by: "test", result: "pass", dev: 0 } } } } }; persist(); openEvent("a1"); }); await sleep(400); await dismiss(page, 300);
  await click(page, "#qswMeasure"); await sleep(200); await click(page, '[data-qsw-add="slm"]'); await sleep(500); await dismiss(page, 300);
  const sr = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { page: view.page, ev: t && t.eventId, slm: !!(t && t.noise && t.noise.slm23), req: t && t.noise.req, e: db.events.length, form: !!document.getElementById("nzS") }; });
  check(L("+ SLM reading from the event bar (pre-cal done) opens a new SLM reading on the existing noise event, no duplicate event"), sr.page === "train" && sr.ev === "n1" && sr.slm && sr.req === 1 && sr.form && sr.e === nEv0, JSON.stringify(sr));
  const slmId = await page.evaluate(() => view.trainId);
  /* + Log HAVIB for this tool */
  await click(page, '[data-slm-scope="task"]'); await sleep(300);
  check(L("SLM reading shows + Log HAVIB for this tool beside the equipment fields"), await page.evaluate(() => /Log HAVIB for this tool/.test((document.querySelector("#nzS-equip [data-slm-havib]") || {}).textContent || "")));
  for (const [k, v] of [["source", "Bay 2 hull block"], ["equipName", "Needle scaler"], ["equipMake", "Atlas Copco RRC 22"], ["equipSerial", "SN778"], ["equipTask", "Descaling weld spatter"]]) await type(page, "#nzS-" + k, v);
  page.dlg = "dismiss"; msgs.length = 0; await click(page, "[data-slm-havib]"); await sleep(300); page.dlg = "accept";
  check(L("unfinished reading: + Log HAVIB warns it stays a draft (lists what is missing); Cancel stays on the reading with the red list"), msgs.some(m => /kept as a draft/.test(m) && /Meter screen photo/.test(m)) && await page.evaluate(id => view.page === "train" && view.trainId === id && !!document.getElementById("nzS-reqlist"), slmId), JSON.stringify(msgs));
  msgs.length = 0; await click(page, "[data-slm-havib]"); await sleep(500); await dismiss(page, 300);
  const hv = await page.evaluate(id => { const ev = eventById("n1"), h = (ev.havib || []).slice(-1)[0] || {}, v = k => (document.getElementById("nzH-" + k) || {}).value; const t = db.trains.find(x => x.id === id);
    return { page: view.page, ev: view.eventId, title: (document.querySelector("#nzHForm strong") || {}).textContent, f: [v("location"), v("equipName"), v("equipMake"), v("equipSerial"), v("task")], from: h.fromSlm === id, back: !!document.querySelector('[data-hav-backslm="' + id + '"]'), kept: t && t.status === "prepped" && t.noise.equipName === "Needle scaler", audit: (t.audit || []).some(a => /Log HAVIB for this tool/.test(a.action)), pill: (document.querySelector('#qswBar [data-qsw="havib"]') || {}).textContent }; }, slmId);
  check(L("+ Log HAVIB opens V01 on the same noise event with area, tool, make / model, serial and task filled; reading kept (draft) and audited"), hv.page === "event" && hv.ev === "n1" && /V01/.test(hv.title) && hv.f.join("|") === "Bay 2 hull block|Needle scaler|Atlas Copco RRC 22|SN778|Descaling weld spatter" && hv.from && hv.kept && hv.audit, JSON.stringify(hv));
  check(L("HAVIB form has ← Back to SLM reading; switcher pill counts live: HAVIB (V01)"), hv.back && hv.pill === "HAVIB (V01)", JSON.stringify(hv));
  await screenshot(page, vp + "-09-havib-from-slm");
  await click(page, "[data-hav-backslm]"); await sleep(400);
  check(L("← Back to SLM reading returns to the same reading"), await page.evaluate(id => view.page === "train" && view.trainId === id, slmId));
  /* the hard required-field gate still holds through + Measure */
  await page.evaluate(() => openEvent("v1")); await sleep(300); await dismiss(page, 300);
  const nT1 = await page.evaluate(() => db.trains.length);
  await click(page, "#qswMeasure"); await sleep(200); await click(page, '[data-qsw-add="slm"]'); await sleep(500); await dismiss(page, 300);
  const og = await page.evaluate(() => ({ page: view.page, id: view.trainId, n: db.trains.length, toast: (document.getElementById("qswToast") || {}).textContent }));
  check(L("+ SLM reading with an unfinished reading opens that reading (required-field gate kept), no new reading"), og.page === "train" && og.id === slmId && og.n === nT1 && /not finished/.test(og.toast), JSON.stringify(og));
  /* + Vibration and + Air from the router */
  await page.evaluate(() => openProject("p2")); await sleep(300); await click(page, "#qswMeasureProj"); await sleep(200); await click(page, '[data-qsw-add="havib"]'); await sleep(500); await dismiss(page, 300);
  check(L("+ Vibration (HAVIB) from Project events opens a new V02 on the existing noise event"), await page.evaluate(() => view.page === "event" && view.eventId === "n1" && /V02/.test((document.querySelector("#nzHForm strong") || {}).textContent || "") && db.events.filter(e => e.projectId === "p2").length === 3));
  await click(page, "#qswMeasure"); await sleep(200); await click(page, '[data-qsw-add="air"]'); await sleep(400);
  check(L("+ Air sample opens Add sample on the hygiene event"), await page.evaluate(() => view.page === "pickType" && view.eventId === "a1"));
  await click(page, "#qswMeasure"); await sleep(100);
  check(L("no + Measure on the Add sample screen (event screens and Project events only)"), !(await page.evaluate(() => !!document.getElementById("qswMeasure"))));
  /* router makes a locked event only when none of that type is open */
  await page.evaluate(() => openProject("p3")); await sleep(300);
  page.dlg = "dismiss"; msgs.length = 0; await click(page, "#qswMeasureProj"); await sleep(200); await click(page, '[data-qsw-add="havib"]'); await sleep(300); page.dlg = "accept";
  check(L("no noise event: + Vibration asks before making one; Cancel makes nothing"), msgs.some(m => /Create 0019777-HAVIB-001/.test(m)) && await page.evaluate(() => db.events.filter(e => e.projectId === "p3").length === 1), JSON.stringify(msgs));
  await click(page, "#qswMeasureProj"); await sleep(200); await click(page, '[data-qsw-add="vent"]'); await sleep(500);
  const mk = await page.evaluate(() => { const e = db.events.find(x => x.projectId === "p3" && x.podioEventKind === "vent"); return { code: e && e.code, kind: e && eventTypeLabel(e), audit: e && e.audit.some(a => a.action === "Created from + Measure" && a.to === e.code), page: view.page, ev: view.eventId === (e && e.id), rename: e && window.envssEventLock.mismatch(e) }; });
  check(L("no vent event: + Vent reading makes 0019777-VENT-001 (Vent survey, locked title, audited) and opens Add measurement in it"), mk.code === "0019777-VENT-001" && mk.kind === "Vent survey" && mk.audit && mk.page === "pickType" && mk.ev && !mk.rename, JSON.stringify(mk));
  await page.evaluate(() => openProject("p3")); await sleep(300); await click(page, "#qswMeasureProj"); await sleep(200); await click(page, '[data-qsw-add="vent"]'); await sleep(400);
  check(L("+ Vent reading again routes into 0019777-VENT-001 (never a duplicate)"), await page.evaluate(() => db.events.filter(e => e.projectId === "p3").length === 2 && eventById(view.eventId).code === "0019777-VENT-001"));
  await page.evaluate(() => openProject("p3")); await sleep(300); await click(page, "#qswMeasureProj"); await sleep(200); await click(page, '[data-qsw-add="dose"]'); await sleep(400);
  const dz = await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); return { page: view.page, kind: t && t.trainKind, ev: t && eventById(t.eventId).code, n: db.events.filter(e => e.projectId === "p3").length }; });
  check(L("+ Dose badge with no noise event goes into the hygiene event as a noise · personal dose badge"), dz.page === "train" && dz.kind === "noise_personal" && dz.ev === "0019777-HHMP-001" && dz.n === 2, JSON.stringify(dz));
  check(L("no page errors or console errors"), !errs.length, JSON.stringify(errs));
  void bn; await ctx.close();
}
await browser.close(); server.close();
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "test-results.json"), JSON.stringify({ when: new Date().toISOString(), passed: results.length - fail, failed: fail, results }, null, 1));
process.exit(fail ? 1 : 0);
