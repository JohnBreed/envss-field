/* v48.20 start flow + linked samples (John t856u (b), t858u, t859u, t860u; Sarah 29 Nov 2026 AWST): START right under first name + occupation,
   fixed START bar, START offers "Also start", STOP offers "Also stop", allocation to a running worker offers the same start time.
   (The event Quick start card is HELD, John t874u.) Usage: ROOT=<worktree> node work/v48-20/linked.test.mjs. Made-up data. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/workspace/capture-shots/v4820-quick"; fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 400) : "")); }
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
async function confirmModals(page, ms = 4000) {   /* laptop check on a Chromebook ("Press START anyway"), etc. */
  const end = Date.now() + ms; let n = 0;
  while (Date.now() < end) {
    const hit = await page.evaluate(() => { const b = document.querySelector("#g19Yes, #v46Yes"); if (b) { b.click(); return true; } return false; });
    if (hit) { n++; await sleep(300); } else await sleep(150);
  }
  return n;
}
for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true); mockSupabase(page, {}, {});
  page.on("dialog", d => d.accept());
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  await page.evaluate(TODAY => {
    db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: "no", multiDay: "no", audit: [], noiseCal: { [TODAY]: { start: { ref: "94.0", calOk: "yes" } } } }];
    db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }, { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
    persist(); }, TODAY);
  for (const k of ["airborne_personal", "airborne_personal", "airborne_personal", "noise_personal", "airborne_personal", "airborne_personal", "noise_personal"]) { await page.evaluate(k => addTrain("e1", k), k); await sleep(250); }
  const ids = await page.evaluate(() => { const ts = trainsOf("e1"); const air = ts.filter(t => !isNoise(t)), nz = ts.filter(isNoise);
    air.forEach((t, i) => Object.assign(t, { contaminantId: "INH", pumpSerial: "P10" + i, headId: "IESS0" + i, mediaId: "C00" + i, startFlow: "2.0" }));
    nz.forEach((t, i) => { t.dosimeterSerial = "282125" + i; });
    air[3].pumpSerial = "";   /* not prepped */
    /* James Allen: airborne a5 + noise nz2 already allocated (person tag), not started */
    Object.assign(air[4], { personTag: "ptJA", person: { first: "James", last: "Allen", occupation: "Sample preparation operator" } });
    Object.assign(nz[1], { personTag: "ptJA", person: { first: "James", last: "Allen", occupation: "Sample preparation operator" } });
    saveQuiet(); return { a1: air[0].id, a2: air[1].id, a3: air[2].id, a4: air[3].id, nz: nz[0].id, ja: air[4].id, jn: nz[1].id }; });
  const T = id => page.evaluate(id => JSON.parse(JSON.stringify(db.trains.find(x => x.id === id))), id);

  /* ---- sample screen: card right after the sample number, START under first name + occupation ---- */
  await page.evaluate(id => openTrain(id), ids.a1); await sleep(400);
  const lay = await page.evaluate(() => { const card = document.getElementById("v4820Who"); const prev = card && card.previousElementSibling;
    const kids = card ? [...card.querySelectorAll("#first, #occupation, #btnStart, #last")].map(e => e.id) : [];
    const r = id => document.getElementById(id).getBoundingClientRect();
    return { afterNo: !!(prev && prev.querySelector("h2")), kids, startBottom: Math.round(r("btnStart").bottom), vh: innerHeight, stop: !!(card && card.contains(document.getElementById("btnStop"))) }; });
  check(vp + ": Worker card sits right after the sample number", lay.afterNo, JSON.stringify(lay));
  check(vp + ": order in the card is First name, Occupation, START, Last name (optional)", lay.kids.join(",") === "first,occupation,btnStart,last", JSON.stringify(lay));
  check(vp + ": START is on the first screen (no scrolling)", lay.startBottom < lay.vh, JSON.stringify(lay));
  check(vp + ": STOP moved with START", lay.stop, JSON.stringify(lay));
  const kit = await page.evaluate(() => { const k = document.getElementById("v4820Kit"); const card = document.getElementById("v4820Who"); return k ? { txt: k.textContent, inCard: card.contains(k), first: k.previousElementSibling && k.previousElementSibling.classList.contains("v4820-h"), lines: Math.round(k.getBoundingClientRect().height / parseFloat(getComputedStyle(k).lineHeight)), inputs: k.querySelectorAll("input,select,textarea").length } : null; });
  check(vp + ": kit summary is the first line under the Worker heading: pump, contaminant, head, cassette", kit && kit.first && /Pump P100/.test(kit.txt) && /Inhalable dust/.test(kit.txt) && /Head IESS00/.test(kit.txt) && /Cassette C000/.test(kit.txt), JSON.stringify(kit));
  check(vp + ": kit summary is read-only and at most 2 lines", kit && kit.inputs === 0 && kit.lines <= 2, JSON.stringify(kit));
  await page.screenshot({ path: `${OUT}/${vp}-1-sample-top.png` });
  await page.evaluate(id => openTrain(id), ids.a4); await sleep(400);
  const kit4 = await page.evaluate(() => { const k = document.getElementById("v4820Kit"); return { txt: k && k.textContent, unset: k ? k.querySelectorAll(".v4820-unset").length : 0, startBottom: Math.round(document.getElementById("btnStart").getBoundingClientRect().bottom), vh: innerHeight }; });
  check(vp + ": a missing pump shows 'not set' (muted)", /Pump not set/.test(kit4.txt) && kit4.unset === 1, JSON.stringify(kit4));
  check(vp + ": START still on the first screen with the kit line", kit4.startBottom < kit4.vh, JSON.stringify(kit4));
  await page.screenshot({ path: `${OUT}/${vp}-1b-kit-not-set.png` });
  await page.evaluate(id => openTrain(id), ids.nz); await sleep(400);
  const kitn = await page.evaluate(() => (document.getElementById("v4820Kit") || {}).textContent || "");
  check(vp + ": noise sample shows its dosimeter", /Dosimeter 2821250/.test(kitn), kitn);
  await page.evaluate(id => openTrain(id), ids.a1); await sleep(400);
  await page.focus("#first"); await page.keyboard.type("Alex"); await page.focus("#occupation"); await page.keyboard.type("Fitter"); await page.keyboard.press("Tab"); await sleep(400);
  await page.evaluate(() => { const t = db.trains.find(x => x.id === view.trainId); collectTrain(t); saveQuiet(); });
  const bar0 = await page.evaluate(() => { v4820Quick.paintBar(); return document.getElementById("qsBar").hidden; });
  check(vp + ": fixed START bar hidden while START is visible", bar0 === true);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(400);
  const bar1 = await page.evaluate(() => { const b = document.getElementById("qsBar"); const r = b.getBoundingClientRect(); return { hidden: b.hidden, txt: b.textContent, inView: r.bottom <= innerHeight && r.top > 0 }; });
  check(vp + ": scrolled down: fixed START bar shows (startable)", !bar1.hidden && bar1.inView && /START/.test(bar1.txt), JSON.stringify(bar1));
  await page.screenshot({ path: `${OUT}/${vp}-2-fixed-start-bar.png` });
  await page.click("#qsBarStart"); await confirmModals(page, 2500); await sleep(300);
  const s1 = await T(ids.a1);
  check(vp + ": fixed bar START starts the sample through the normal START (audited)", s1.status === "running" && s1.startAt && s1.audit.some(a => a.action === "START pressed"), JSON.stringify({ st: s1.status, a: s1.audit.map(a => a.action) }));
  check(vp + ": bar gone once running", await page.evaluate(() => document.getElementById("qsBar").hidden));

  /* ---- plain START on James Allen's airborne: "Also start Noise …" ticked, one tap starts both ---- */
  await page.evaluate(id => openTrain(id), ids.ja); await sleep(400);
  await page.click("#btnStart"); await sleep(300);
  const q = await page.evaluate(() => { const m = document.querySelector(".v4820-modal"); return m ? { txt: m.innerText, ticked: [...m.querySelectorAll("[data-also]")].map(c => c.checked), yes: m.querySelector("#v4820AlsoYes").textContent } : null; });
  check(vp + ": plain START asks 'Also start' the noise sample, ticked by default", q && /Also start/.test(q.txt) && q.ticked.length === 1 && q.ticked[0] && /START 2/.test(q.yes), JSON.stringify(q));
  check(vp + ": nothing started before the answer", (await T(ids.ja)).status !== "running");
  await page.screenshot({ path: `${OUT}/${vp}-3-also-start-prompt.png` });
  await page.click("#v4820AlsoYes"); await confirmModals(page, 2500); await sleep(400);
  const ja = await T(ids.ja), jn = await T(ids.jn);
  check(vp + ": one tap started both at the same time (no second 'Start 2 samples?' question)", ja.status === "running" && jn.status === "running" && ja.startAt === jn.startAt, JSON.stringify({ a: [ja.status, ja.startAt], n: [jn.status, jn.startAt] }));
  check(vp + ": both audited as START pressed", ja.audit.some(a => a.action === "START pressed") && jn.audit.some(a => a.action === "START pressed"), "");
  check(vp + ": no leftover modal", await page.evaluate(() => !document.querySelector(".v46-modal, .g19-modal")));



  /* ---- linked STOP: STOP on James's airborne offers "Also stop" the noise sample, one shared end time ---- */
  await page.evaluate(id => openTrain(id), ids.ja); await sleep(400);
  await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
  await page.click("#btnStop"); await sleep(300);
  const qs2 = await page.evaluate(() => { const m = document.querySelector(".v4820-modal"); return m ? { txt: m.innerText, ticked: [...m.querySelectorAll("[data-also-stop]")].map(c => c.checked), yes: m.querySelector("#v4820AlsoStopYes").textContent } : null; });
  check(vp + ": STOP asks 'Also stop' the running noise sample, ticked by default", qs2 && /Also stop/.test(qs2.txt) && qs2.ticked.length === 1 && qs2.ticked[0] && /STOP 2/.test(qs2.yes), JSON.stringify(qs2));
  await page.screenshot({ path: `${OUT}/${vp}-7-also-stop-prompt.png` });
  await page.click("#v4820AlsoStopYes");
  for (let i = 0; i < 12; i++) { const c = await page.evaluate(() => { for (const sel of ["#g19Yes", "#v488No"]) { const b = document.querySelector(sel); if (b) { b.click(); return sel; } } const got = [...document.querySelectorAll(".v483-modal button")].find(b => /Got it/i.test(b.textContent)); if (got) { got.click(); return "got"; } return ""; }); await sleep(300); if (!c && i > 4) break; }
  await sleep(500);
  const ja2 = await T(ids.ja), jn2 = await T(ids.jn);
  check(vp + ": one STOP ended both with one shared end time", ja2.status === "ended" && jn2.status === "ended" && ja2.endAt && ja2.endAt === jn2.endAt, JSON.stringify({ a: [ja2.status, ja2.endAt], n: [jn2.status, jn2.endAt] }));
  check(vp + ": noise sample audited 'stopped with' the airborne", jn2.audit.some(a => a.action === "STOP pressed" && /stopped with/.test(a.detail)), "");
  /* v48.23.6: air follow-ups (respirator, comments) and the worker's one daily log come first; Later on both */
  for (let i = 0; i < 30; i++) { const k = await page.evaluate(() => { const m = document.querySelector(".cg-modal"); if (!m) return ""; if (m.dataset.cg === "air") { document.getElementById("fuLater").click(); return "air"; } if (m.dataset.cg === "log") { document.getElementById("fuLogLater").click(); return "log"; } return m.dataset.cg; }); if (k === "noise") break; await sleep(200); }
  let cgT = ""; for (let i = 0; i < 20 && !cgT; i++) { cgT = await page.evaluate(() => { const m = document.querySelector('.cg-modal[data-cg="noise"]'); return m ? m.innerText : ""; }); if (!cgT) await sleep(200); }
  check(vp + ": then asks for the noise sample's own readings (LAeq / LCpeak), with Later", /noise readings/.test(cgT) && /Noise Sample/.test(cgT) && /LAeq/.test(cgT) && /Later/.test(cgT), cgT);
  await page.screenshot({ path: `${OUT}/${vp}-8-stopped-together-noise-readings.png` });
  await page.evaluate(() => { const b = document.getElementById("cgNo"); if (b) b.click(); }); await sleep(400);
  /* v48.23.6: then the optional meter photo (Skip) and one "still to enter" list for what was left for later */
  let sumTxt = ""; for (let i = 0; i < 20; i++) { const r = await page.evaluate(() => { const sk = document.getElementById("fuMeterSkip"); if (sk) { sk.click(); return ""; } const s = document.getElementById("v4820StopTodo"); return s ? s.parentElement.innerText : ""; }); if (r) { sumTxt = r; break; } await sleep(250); }
  check(vp + ": what was left for later is listed once (air: respirator, comments; noise: LAeq)", /respirator/.test(sumTxt) && /comments/.test(sumTxt) && /LAeq/.test(sumTxt), sumTxt);
  await page.evaluate(() => { const b = document.getElementById("v4820StopOk"); if (b) b.click(); }); await sleep(300);
  check(vp + ": Later leaves the noise sample stopped, needing readings", (await T(ids.jn)).status === "ended" && await page.evaluate(id => !!(ENVSS_NOISE.stopGaps(db.trains.find(x => x.id === id)) || []).length, ids.jn));

  /* ---- allocated while running: "Use the same start time" (the James Allen case) ---- */
  await page.evaluate(() => addTrain("e1", "airborne_personal")); await sleep(300);
  await page.evaluate(() => addTrain("e1", "noise_personal")); await sleep(300);
  const late = await page.evaluate(() => { const ts = trainsOf("e1"); const a = ts.filter(t => !isNoise(t)).slice(-1)[0], n = ts.filter(isNoise).slice(-1)[0];
    Object.assign(a, { contaminantId: "INH", pumpSerial: "P199", headId: "IESS99", mediaId: "C099", startFlow: "2.0", status: "running", startAt: new Date(Date.now() - 90e3).toISOString(), person: { first: "Ana", last: "Lee", occupation: "Fitter" } });
    n.dosimeterSerial = "1504062"; saveQuiet(); openTrain(a.id); return { a: a.id, n: n.id }; });
  await sleep(500);
  const p0 = await page.evaluate(() => !!document.getElementById("v4820LateQ"));
  check(vp + ": no question before the noise sample is allocated", !p0);
  page.evaluate((a, n) => v46Allocate(db.trains.find(x => x.id === a), [n]).then(k => { if (k) render(); }), late.a, late.n);
  await sleep(300); await page.evaluate(() => { const y = document.getElementById("v46Yes"); if (y) y.click(); }); await sleep(800);
  const lq = await page.evaluate(() => { const m = document.getElementById("v4820LateQ"); return m ? { txt: m.parentElement.innerText, ticked: [...document.querySelectorAll("[data-late]")].map(c => c.checked) } : null; });
  check(vp + ": allocating to a running worker offers 'Use the same start time', ticked", lq && /Use the same start time/.test(lq.txt) && lq.ticked[0] === true, JSON.stringify(lq));
  await page.screenshot({ path: `${OUT}/${vp}-9-same-start-time.png` });
  await page.click("#v4820LateYes"); await sleep(500);
  const la = await T(late.a), ln = await T(late.n);
  check(vp + ": noise sample now running with the airborne's start time, logged as linked (not manual)", ln.status === "running" && ln.startAt === la.startAt && ln.audit.some(a => a.action === "START (linked)" && /not a manual entry/.test(a.detail)) && !ln.audit.some(a => /entered manually/i.test(a.action)), JSON.stringify({ st: ln.status, s: [ln.startAt, la.startAt] }));
  await page.evaluate(id => openTrain(id), late.a); await sleep(500);
  check(vp + ": not asked again", await page.evaluate(() => !document.getElementById("v4820LateQ")));
  check(vp + ": no page errors", page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
