/* v48.20 features (John t849u, 29 Nov 2026 AWST): Worker card at the top (first name + occupation to START, last name / sex optional),
   IRSST hidden on noise samples, dose-badge calibration = level + CAL OK tickbox. Usage: ROOT=<worktree> node work/v48-20/features.test.mjs. Made-up data. */
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 400) : "")); }
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true); mockSupabase(page, {}, {});
  page.on("dialog", d => d.accept());
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  await page.evaluate(TODAY => { db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: "yes", multiDay: "no", audit: [] },
      { id: "e2", projectId: "p1", code: "0019919-002", type: "hygiene", date: TODAY, stage: "planned", minesAct: "no", multiDay: "no", audit: [] }];
    db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }, { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
    persist(); }, TODAY);
  /* airborne personal, not a mining job */
  await page.evaluate(() => addTrain("e2", "airborne_personal")); await sleep(500);
  const a = await page.evaluate(() => { const card = document.getElementById("v4820Who"); const y = id => { const e = document.getElementById(id); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : -1; };
    return { card: !!card, inCard: ["first", "occupation", "last"].map(id => !!(card && card.contains(document.getElementById(id)))), yFirst: y("first"), yPump: y("pump"), gaps: startGaps(db.trains[db.trains.length - 1]) }; });
  check(vp + ": Worker card at the top holds first name, occupation, last name", a.card && a.inCard.every(Boolean), JSON.stringify(a));
  check(vp + ": first name is above the equipment (pump) fields", a.yFirst > 0 && a.yFirst < a.yPump, JSON.stringify(a));
  check(vp + ": START needs first name + occupation, not last name", a.gaps.includes("First name") && a.gaps.includes("Occupation") && !a.gaps.includes("Last name"), a.gaps.join(", "));
  await page.focus("#first"); await page.keyboard.type("Alex"); await page.focus("#occupation"); await page.keyboard.type("Fitter"); await page.keyboard.press("Tab"); await sleep(300);
  await page.evaluate(() => { const t = db.trains[db.trains.length - 1]; collectTrain(t); saveQuiet(); render(); }); await sleep(300);
  const b = await page.evaluate(() => { const t = db.trains[db.trains.length - 1]; return { p: t.person, gaps: startGaps(t), items: answerItems(t).map(i => i.key) }; });
  check(vp + ": typing in the moved fields saves to the sample", b.p.first === "Alex" && b.p.occupation === "Fitter", JSON.stringify(b.p));
  check(vp + ": person part of the START gate is clear with only first name + occupation", !b.gaps.includes("First name") && !b.gaps.includes("Occupation") && !b.gaps.includes("Last name"), b.gaps.join(", "));
  check(vp + ": Sex is not a required answer any more", !b.items.includes("sex"), b.items.join(","));
  /* mining job: SRS occupation search moves into the card; noise sample: no IRSST */
  await page.evaluate(() => addTrain("e1", "airborne_personal")); await sleep(500);
  const c = await page.evaluate(() => { const card = document.getElementById("v4820Who"); return { srs: !!(card && card.contains(document.getElementById("occSearch"))), irsst: !!document.getElementById("irsst") }; });
  check(vp + ": Mines Reg job: SRS occupation search is in the Worker card; IRSST still offered on airborne", c.srs && c.irsst, JSON.stringify(c));
  await page.evaluate(() => addTrain("e1", "noise_personal")); await sleep(600);
  const n = await page.evaluate(() => ({ irsst: !!document.getElementById("irsst"), card: !!document.getElementById("v4820Who"), gaps: startGaps(db.trains[db.trains.length - 1]) }));
  check(vp + ": noise sample on a Mines Reg job has no IRSST category", !n.irsst, JSON.stringify(n));
  check(vp + ": noise sample has the Worker card and no last-name gate", n.card && !n.gaps.includes("Last name"), JSON.stringify(n));
  /* dose badge calibration */
  const cal = await page.evaluate(() => { const box = document.querySelector('[data-nz-cal="start.calOk"]'); const rd = document.querySelector('[data-nz-cal="start.reading"]'); return { box: !!box, reading: !!rd }; });
  check(vp + ": dose badge calibration shows a CAL OK tickbox and no meter-reading box", cal.box && !cal.reading, JSON.stringify(cal));
  await page.evaluate(() => { const box = document.querySelector('[data-nz-cal="start.calOk"]'); box.scrollIntoView({ block: "center" }); });
  await page.click('[data-nz-cal="start.calOk"]'); await sleep(500);
  const saved = await page.evaluate(TODAY => { const t = db.trains[db.trains.length - 1]; const ev = eventById(t.eventId); const day = String(t.shiftDate || ev.date).slice(0, 10);
    const c = ((ev.noiseCal || {})[day] || {}).start || {}; return { c, ok: ENVSS_NOISE.calEntryOk(c), flags: ENVSS_NOISE.flags(t).map(f => f.k), audit: (t.audit || []).find(a => /CAL OK/.test(a.detail || "")) }; }, TODAY);
  check(vp + ": ticking CAL OK records calOk=yes with the 94.0 dB level and an audit line", saved.c.calOk === "yes" && saved.c.ref === "94.0" && /CAL OK/.test((saved.audit || {}).detail || ""), JSON.stringify(saved));
  check(vp + ": level + CAL OK counts as a complete start calibration", saved.ok && !saved.flags.includes("calS"), JSON.stringify(saved.flags));
  check(vp + ": no page errors", page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
