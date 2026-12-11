/* v48.23.14 (John, 11 Dec 2026, after Austal 0019404-HHMP-003): SLM equipment / task fields + photo, separate
   "+ Vibration measurement" (HAVIB, V01 ...) with HAV meter + tool info, blank-value warning at Save & next, reader helpers.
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
  /* blank-value warning */
  page.dlg = "dismiss"; msgs.length = 0; const id0 = await page.evaluate(() => view.trainId);
  await click(page, "[data-slm-next]"); await sleep(300); page.dlg = "accept";
  const b1 = await page.evaluate(() => view.trainId);
  check(L("Save & next with LAeq / LCpeak / LCeq blank: a warning names them and Cancel stays on the reading"), b1 === id0 && msgs.some(m => /LAeq, LCpeak, LCeq/.test(m) && /Cancel = go back/.test(m)), JSON.stringify(msgs));
  /* photo read finished with nothing: the warning on the reading */
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); ENVSS_NOISE.slm.ocrState; });
  await type(page, "#nzS-LAeq", "80.0"); msgs.length = 0; page.dlg = "dismiss";
  await click(page, "[data-slm-next]"); await sleep(300); page.dlg = "accept";
  check(L("with LAeq typed, the warning still lists LCpeak and LCeq"), msgs.some(m => /LCpeak, LCeq/.test(m) && !/LAeq,/.test(m)), JSON.stringify(msgs));
  await page.screenshot({ path: `${OUT}/${vp}-03-slm-reading-equipment.png`, fullPage: true });
  await type(page, "#nzS-LCpeak", "114.5"); await type(page, "#nzS-LCeq", "93.9"); await type(page, "#nzS-startTime", "09:57:59");
  await type(page, "#nzS-extentTxt", "Around the grinder"); await type(page, "#nzS-extentDistance", "3");
  msgs.length = 0; await click(page, "[data-slm-next]"); await sleep(400);
  const nx = await page.evaluate(id => ({ moved: view.trainId !== id, prev: db.trains.find(t => t.id === id).noise.savedAt }), id0);
  check(L("with all three values in, Save & next goes straight on (no warning)"), nx.moved && !!nx.prev && !msgs.some(m => /values still needed|Cancel = go back/.test(m)), JSON.stringify({ nx, msgs }));
  /* banner when a background read finishes without values after leaving */
  const bn = await page.evaluate(() => { const S = ENVSS_NOISE; const t = db.trains.find(x => x.id === "tOld"); return typeof S.slm.ocrState === "function"; });
  check(L("no page errors or console errors"), !errs.length, JSON.stringify(errs));
  void bn; await ctx.close();
}
await browser.close(); server.close();
const fail = results.filter(r => !r.ok).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "test-results.json"), JSON.stringify({ when: new Date().toISOString(), passed: results.length - fail, failed: fail, results }, null, 1));
process.exit(fail ? 1 : 0);
