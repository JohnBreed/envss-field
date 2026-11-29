/* v48.19.1 hotfix (John t857u, 29 Nov 2026 AWST): dose-badge calibration = level + CAL OK tickbox; the 1 Dec 2026 start-of-day
   calibration block is removed (reminder only). Usage: ROOT=<worktree> node work/v48-19-1/hotfix.test.mjs. Made-up data. */
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 400) : "")); }
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
for (const vp of ["pixel7", "chromebook"]) {
  for (const fake of ["", "2026-12-02T01:00:00Z"]) {
    const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
    await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true); mockSupabase(page, {}, {});
    page.on("dialog", d => d.accept());
    if (fake) await page.evaluateOnNewDocument(f => { const T = Date.parse(f), off = T - Date.now(); const D = Date; class FD extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])); } static now() { return D.now() + off; } } window.Date = FD; }, fake);
    await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
    await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
    const day = fake ? fake.slice(0, 10) : TODAY, tag = vp + (fake ? " (clock 2 Dec)" : "");
    await page.evaluate(day => { db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
      db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: day, stage: "planned", minesAct: "no", multiDay: "no", audit: [] }];
      db.catalogs.contaminants = [{ id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
      persist(); }, day);
    await page.evaluate(() => addTrain("e1", "noise_personal")); await sleep(600);
    await page.evaluate(() => { const t = db.trains[db.trains.length - 1]; t.dosimeterSerial = "2821257"; t.person = Object.assign(t.person || {}, { first: "Alex", last: "Test", occupation: "Fitter" }); saveQuiet(); render(); return null; });
    await sleep(400);
    const g2 = await page.evaluate(() => { const t = db.trains[db.trains.length - 1];
      return { gaps: startGaps(t), blocks: window.v4819 && v4819.calBlocks ? v4819.calBlocks() : null, gate: { mode: (document.getElementById("g19CalGate") || { dataset: {} }).dataset.mode } }; });
    check(tag + ": no calibration yet does NOT block START", !g2.gaps.some(x => /calibration/i.test(x)), JSON.stringify(g2));
    check(tag + ": calibration reminder still shown (warn, not block)", g2.gate && g2.gate.mode === "warn", JSON.stringify(g2.gate));
    const cal = await page.evaluate(() => ({ box: !!document.querySelector('[data-nz-cal="start.calOk"]'), reading: !!document.querySelector('[data-nz-cal="start.reading"]') }));
    check(tag + ": dose badge calibration has a CAL OK tickbox, no meter-reading box", cal.box && !cal.reading, JSON.stringify(cal));
    await page.evaluate(() => document.querySelector('[data-nz-cal="start.calOk"]').scrollIntoView({ block: "center" }));
    await page.click('[data-nz-cal="start.calOk"]'); await sleep(300); await page.evaluate(() => render()); await sleep(400);
    const s = await page.evaluate(() => { const t = db.trains[db.trains.length - 1]; const ev = eventById(t.eventId); const d = String(t.shiftDate || ev.date).slice(0, 10); const c = ((ev.noiseCal || {})[d] || {}).start || {};
      return { c, ok: ENVSS_NOISE.calEntryOk(c), flags: ENVSS_NOISE.flags(t).map(f => f.k), audit: !!(t.audit || []).find(a => /CAL OK/.test(a.detail || "")), gate: !!document.getElementById("g19CalGate") }; });
    check(tag + ": tick records calOk=yes, level 94.0 and an audit line", s.c.calOk === "yes" && s.c.ref === "94.0" && s.audit, JSON.stringify(s));
    check(tag + ": level + CAL OK = complete start calibration (no flag, reminder gone)", s.ok && !s.flags.includes("calS") && !s.gate, JSON.stringify(s));
    check(tag + ": no page errors", page.errs.length === 0, page.errs.join(" | "));
    await ctx.close();
  }
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
