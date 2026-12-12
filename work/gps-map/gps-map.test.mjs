/* v48.24 GPS map (AFM samples only, John 12 Dec 2026) + tighter GPS. Chromebook Chrome only (1366x768, 1920x869). Supabase mocked, geolocation faked.
   Usage: ROOT=<worktree> node work/gps-map/gps-map.test.mjs [cb1366|cb1920] */
import { setup, open, fixture, noAfmFixture, sleep, PID, VIEWPORTS } from "./common.mjs";
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (!ok && detail != null ? " — " + JSON.stringify(detail).slice(0, 900) : "")); }
const env = await setup();
const vps = process.argv[2] ? [process.argv[2]] : Object.keys(VIEWPORTS);
const SHOTS = new URL("./shots/", import.meta.url).pathname;
await import("fs").then(fs => fs.mkdirSync(SHOTS, { recursive: true }));

async function clickMap(page) {
  await page.$eval("#btnGpsMap", b => b.scrollIntoView({ block: "center" })); await sleep(150);
  const top = await page.evaluate(() => { const b = document.getElementById("btnGpsMap"), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return t === b ? "" : (t ? t.id + "|" + t.className : "none"); });
  if (top) { const info = await page.evaluate(() => { const m = document.querySelector(".v46-modal"); if (!m) return ""; const txt = m.innerText.slice(0, 160).replace(/\s+/g, " "); const b = [...m.querySelectorAll("button")].find(b => /close|cancel|not now|later|ok|dismiss|✕|×/i.test(b.innerText)); if (b) b.click(); else m.remove(); return txt + " -> " + (b ? b.innerText : "removed"); }); console.log("   note: app modal over the Map button (" + top + "): " + info); await sleep(300); }
  await page.click("#btnGpsMap");
}
async function clearModals(page) {
  for (let i = 0; i < 8; i++) {
    await sleep(250);
    const did = await page.evaluate(() => {
      const vis = n => n && n.offsetParent !== null || (n && getComputedStyle(n).position === "fixed" && n.offsetWidth > 0);
      const g = document.getElementById("g19Yes"); if (g && vis(g)) { g.click(); return "g19"; }
      const m = document.getElementById("v488Modal");
      if (m && vis(m)) { const b = [...m.querySelectorAll("button")].find(b => /confirm/i.test(b.innerText)) || [...m.querySelectorAll("button")].find(b => /^(no|save|skip|done)/i.test(b.innerText.trim())); if (b) { b.click(); return "v488:" + b.innerText.trim(); } }
      const any = [...document.querySelectorAll(".v483-modal, [class*=modal]")].filter(n => getComputedStyle(n).position === "fixed" && n.offsetWidth > 100 && n.id !== "gpsMapOverlay");
      for (const n of any) { const b = [...n.querySelectorAll("button")].find(b => /^(no|confirm|save|skip|ok|done|continue)/i.test(b.innerText.trim())); if (b) { b.click(); return "other:" + b.innerText.trim(); } }
      return "";
    });
    if (!did) return;
  }
}
const T = (page, id) => page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { status: t.status, startAt: t.startAt || "", endAt: t.endAt || "", startLoc: t.startLoc || null, endLoc: t.endLoc || null, audit: (t.audit || []).map(a => a.action + " · " + (a.detail || "")) }; }, id);
const G = page => page.evaluate(() => ({ watchers: [...__geo.watchers.keys()], cleared: __geo.cleared.slice(), calls: __geo.calls.map(c => c.opts), gcp: __geo.gcp }));

for (const vp of vps) {
  const L = s => vp + ": " + s;
  /* ---------- 1-4: AFM-only map with Leaflet ---------- */
  const snap = page => page.evaluate(() => ({ mode: gpsMapState.mode, title: (document.querySelector(".gm-title") || {}).innerText || "",
    pins: [...document.querySelectorAll("#gmMap .gm-pin")].map(p => p.dataset.gmId + ":" + p.dataset.gmCat).sort(),
    nogps: [...document.querySelectorAll("[data-gm-nogps]")].map(r => r.dataset.gmNogps).sort(), sum: (document.querySelector("#gmNoGps summary") || {}).innerText || "",
    tags: [...document.querySelectorAll("#gpsMapOverlay .gm-tag")].map(t => t.innerText.trim()), side: (document.querySelector("#gmSide") || {}).innerText || "",
    shown: (document.querySelector("#gmShown") || {}).innerText || "" }));
  const btn = page => page.evaluate(() => { const b = document.getElementById("btnGpsMap"); return b ? { scope: b.dataset.gmScope, title: b.title, page: view.page } : null; });
  const ACA = ["tA1", "tA2", "tA3", "tA4", "tN1"];
  const noAca = m => !ACA.some(id => m.pins.some(p => p.startsWith(id + ":")) || m.nogps.includes(id)) && !m.tags.some(t => t !== "AFM");
  {
    const { page, ctx } = await open(env, vp, fixture());
    await page.evaluate(p => openProject(p), PID); await sleep(500);
    const pb = await btn(page);
    check(L("Map button on Project events (project has an AFM event)"), pb && pb.scope === "project" && /AFM/.test(pb.title), pb);
    await clickMap(page);
    await page.waitForFunction(() => window.gpsMapState && gpsMapState.mode && gpsMapState.mode !== "", { timeout: 15000 }).catch(() => {});
    await sleep(1200);
    let m = await snap(page);
    check(L("1. Leaflet map renders (mode leaflet), titled AFM sample map"), m.mode === "leaflet" && /^AFM sample map/.test(m.title), m);
    check(L("1. Project map pins only AFM samples with valid GPS (tF1 running, tF4 stopped, tF5 not started)"), m.pins.join() === "tF1:run,tF4:done,tF5:wait", m);
    check(L("1. Project map never plots / lists ACA (tA1, tA2 have GPS) or noise (tN1 has GPS) samples"), noAca(m), m);
    check(L("1. no crash with AFM null / missing / non-numeric coords (no page errors)"), page.errs.length === 0, page.errs);
    check(L("1. No GPS yet lists only the 2 unmapped AFM samples (tF2, tF3; blank tFB left out; ACA tA3 / tA4 left out)"), m.nogps.join() === "tF2,tF3" && /No GPS yet \(2\)/.test(m.sum), m);
    const pin = await page.evaluate(() => { const r = document.querySelector('.gm-pin[data-gm-id="tF1"]'), d = document.querySelector('.gm-pin[data-gm-id="tF4"]'), w = document.querySelector('.gm-pin[data-gm-id="tF5"]'); const a = getComputedStyle(r), b = getComputedStyle(d), c = getComputedStyle(w); return { runBg: a.backgroundColor, runAnim: a.animationName, doneBg: b.backgroundColor, doneAnim: b.animationName, waitBg: c.backgroundColor }; });
    check(L("2. running pin green + pulsing, stopped pin slate and still, not-started pin amber"), pin.runBg === "rgb(34, 181, 115)" && pin.runAnim === "gmPulse" && pin.doneBg === "rgb(91, 107, 134)" && pin.doneAnim === "none" && pin.waitBg === "rgb(242, 138, 46)", pin);
    const circles = await page.evaluate(() => document.querySelectorAll("#gmMap path.leaflet-interactive, #gmMap path").length);
    check(L("1. accuracy circles drawn"), circles >= 3, circles);
    await page.click('.leaflet-marker-icon .gm-pin[data-gm-id="tF4"]'); await sleep(500);
    const pop2 = await page.evaluate(() => (document.querySelector(".leaflet-popup .gm-pop") || {}).innerText || "");
    check(L("1. popup: best-accuracy fix (stop ±9 m beats start ±40 m), pump, AFM tag, status"), /±9 m/.test(pop2) && /stop fix/.test(pop2) && /Pump 84277/.test(pop2) && /AFM/.test(pop2) && /Stopped/.test(pop2), pop2);
    await page.screenshot({ path: SHOTS + vp + "-1-map-all.png" });
    await page.click("#gmActiveOnly"); await sleep(1500);
    m = await snap(page);
    check(L("3. Active only hides stopped pins, keeps running + not started AFM pins"), m.pins.join() === "tF1:run,tF5:wait", m);
    check(L("3. Active only: No GPS list shows only running / not started AFM (tF2), no ACA"), m.nogps.join() === "tF2" && noAca(m), m);
    await page.click('[data-gm-layer="street"]'); await sleep(400);
    const lay = await page.evaluate(() => ({ osm: [...document.querySelectorAll("#gmMap img.leaflet-tile")].some(i => /openstreetmap/.test(i.src)), on: document.querySelector('[data-gm-layer="street"]').classList.contains("on") }));
    check(L("Satellite / Street toggle switches to OpenStreetMap tiles"), lay.on && lay.osm, lay);
    await page.screenshot({ path: SHOTS + vp + "-2-map-active-street.png" });
    await page.click('.leaflet-marker-icon .gm-pin[data-gm-id="tF1"]'); await sleep(500);
    const pop1 = await page.evaluate(() => (document.querySelector(".leaflet-popup .gm-pop") || {}).innerText || "");
    check(L("4. running popup shows ±11 m, location, Open sample"), /±11 m/.test(pop1) && /Stacker/.test(pop1) && /Open sample/.test(pop1), pop1);
    await page.click('.leaflet-popup [data-gm-open="tF1"]'); await sleep(600);
    const nav = await page.evaluate(() => ({ page: view.page, id: view.trainId, ov: !!document.getElementById("gpsMapOverlay") }));
    check(L("4. tapping Open sample opens that AFM sample in the app and closes the map"), nav.page === "train" && nav.id === "tF1" && !nav.ov, nav);
    /* AFM event screen */
    await page.evaluate(() => openEvent("E2")); await sleep(500);
    const eb = await btn(page);
    check(L("AFM event screen shows the Map button"), eb && eb.scope === "event", eb);
    await clickMap(page); await sleep(500);
    check(L("Active only choice is kept when the map is opened again"), await page.evaluate(() => gpsMapState.activeOnly === true && document.getElementById("gmActiveOnly").classList.contains("on")));
    await page.click('[data-gm-active="0"]'); await sleep(800);
    m = await snap(page);
    check(L("AFM event map: its 3 AFM pins + No GPS yet (2), no ACA"), m.pins.join() === "tF1:run,tF4:done,tF5:wait" && m.nogps.join() === "tF2,tF3" && noAca(m), m);
    await page.click('[data-gm-open="tF2"]'); await sleep(500);
    check(L("4. Open from the No GPS yet list opens the AFM sample"), await page.evaluate(() => view.page === "train" && view.trainId === "tF2"));
    /* ACA event screen: no Map button (even though tA1 / tA2 have startLoc / endLoc) */
    await page.evaluate(() => openEvent("E1")); await sleep(500);
    check(L("ACA event screen: no Map button"), (await btn(page)) === null && await page.evaluate(() => view.page === "event" && view.eventId === "E1"));
    await page.evaluate(() => openEvent("E3")); await sleep(500);
    check(L("Noise (other non-AFM) event screen: no Map button"), (await btn(page)) === null);
    await page.evaluate(p => openProject(p), PID); await sleep(500);
    check(L("back on Project events: Map button present again"), (await btn(page)) !== null);
    await page.evaluate(() => openEvent("E1")); await sleep(500);
    check(L("Project -> ACA event: Map button removed"), (await btn(page)) === null);
    const rr = await page.evaluate(p => ({ aca: gpsMapRows({ kind: "event", id: "E1" }).length, noise: gpsMapRows({ kind: "event", id: "E3" }).length, proj: gpsMapRows({ kind: "project", id: p }).map(r => r.id + ":" + r.tag) }), PID);
    check(L("rows(): ACA event scope empty, noise event scope empty, project scope = AFM samples only"), rr.aca === 0 && rr.noise === 0 && rr.proj.length === 5 && rr.proj.every(x => x.endsWith(":AFM")), rr);
    check(L("no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* project without any AFM event: no Project-level Map button */
  {
    const { page, ctx } = await open(env, vp, noAfmFixture());
    await page.evaluate(p => openProject(p), PID); await sleep(500);
    check(L("Project without AFM events: no Project-level Map button"), (await btn(page)) === null && await page.evaluate(() => view.page === "project"));
    await page.evaluate(() => openEvent("E1")); await sleep(500);
    check(L("Project without AFM events: ACA event has no Map button"), (await btn(page)) === null);
    check(L("Project without AFM events: no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* ---------- 1/4: offline fallback (Leaflet + tiles blocked), AFM event ---------- */
  {
    const { page, ctx } = await open(env, vp, fixture(), { noLeaflet: true });
    await page.evaluate(() => openEvent("E2")); await sleep(400);
    check(L("Map button on the AFM event screen (offline)"), await page.$("#btnGpsMap"));
    await clickMap(page);
    await page.waitForFunction(() => gpsMapState.mode === "plain" || gpsMapState.mode === "leaflet", { timeout: 15000 }).catch(() => {});
    const m = await snap(page);
    check(L("offline: plain coordinate view replaces Leaflet, same AFM pins"), m.mode === "plain" && m.pins.join() === "tF1:run,tF4:done,tF5:wait" && noAca(m), m);
    check(L("offline: No GPS yet lists the AFM samples without a fix only"), m.nogps.join() === "tF2,tF3", m);
    await page.screenshot({ path: SHOTS + vp + "-3-map-offline-plain.png" });
    await page.click('#gmPlain .gm-pin[data-gm-id="tF4"]'); await sleep(300);
    const pp = await page.evaluate(() => (document.querySelector(".gm-plain-pop") || {}).innerText || "");
    check(L("offline: pin popup with ±9 m"), /±9 m/.test(pp), pp);
    await page.click('.gm-plain-pop [data-gm-open="tF4"]'); await sleep(500);
    check(L("offline: Open sample jumps into the sample"), await page.evaluate(() => view.page === "train" && view.trainId === "tF4" && !document.getElementById("gpsMapOverlay")));
    check(L("offline: no page errors"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
  /* ---------- 5: tighter GPS (AFM pre-warm + first fix at once + upgrade), ACA same path ---------- */
  {
    const d = fixture();
    d.trains.push({ id: "tF9", eventId: "E2", trainKind: "fibre_static", sampleNo: 9, pouch: "9", status: "prepped", cowlNo: "11859", pumpSerial: "84279", location: "Belt 3", startFlow: "2.0", audit: [] });
    const base = d.trains.find(t => t.id === "tA3");
    d.trains.push(Object.assign(JSON.parse(JSON.stringify(base)), { id: "tA9", sampleNo: 9, pouch: "9", person: Object.assign({}, base.person, { first: "Alex", last: "Other", occupation: "Driller" }) }));
    d.trains.push(Object.assign(JSON.parse(JSON.stringify(d.trains.find(t => t.id === "tA2"))), { id: "tA8", sampleNo: 8, pouch: "8", startLoc: { lat: -32.24, lng: 115.76, acc: 75 }, endLoc: { lat: -32.24, lng: 115.76, acc: 6 } }));
    const { page, ctx } = await open(env, vp, d, { acceptDialogs: true });
    /* AFM pre-warm */
    await page.evaluate(() => openTrain("tF9")); await sleep(500);
    let g = await G(page);
    check(L("5. AFM sample screen pre-warms watchPosition (enableHighAccuracy, maximumAge 0)"), g.watchers.length === 1 && g.calls[0].enableHighAccuracy === true && g.calls[0].maximumAge === 0, g);
    await page.evaluate(() => __geo.emit(20, -32.2501, 115.7701)); await sleep(150);
    check(L("5. pre-warm keeps the fix (±20 m) ready, no sample change yet"), await page.evaluate(() => gpsWarm.best && gpsWarm.best.acc === 20 && !db.trains.find(t => t.id === "tF9").startLoc));
    await page.click("#btnStart"); await clearModals(page);
    let t = await T(page, "tF9"); g = await G(page);
    check(L("5. AFM START: warm first fix saved at once (±20 m) before any new reading"), t.status === "running" && t.startLoc && t.startLoc.acc === 20, t);
    check(L("5. AFM START: pre-warm watch stopped, capture watch running with maximumAge 0"), g.cleared.includes(1) && g.watchers.length === 1 && g.calls[1] && g.calls[1].maximumAge === 0 && g.calls[1].enableHighAccuracy === true && g.gcp === 0, g);
    check(L("5. first fix written to device storage straight away"), await page.evaluate(() => { let s = ""; for (let i = 0; i < localStorage.length; i++) s += localStorage.getItem(localStorage.key(i)); return /"tF9"[^]*?"startLoc":\{"lat":-32.2501/.test(s) || s.includes('"acc":20'); }));
    await page.evaluate(() => __geo.emit(35)); await sleep(150);
    t = await T(page, "tF9");
    check(L("5. AFM START: a worse 35 m reading does not replace the ±20 m fix"), t.startLoc.acc === 20, t.startLoc);
    await page.evaluate(() => __geo.emit(6, -32.25011, 115.77012)); await sleep(300);
    t = await T(page, "tF9"); g = await G(page);
    check(L("5. AFM START: upgraded to the 6 m fix and watch cleared early (<= 8 m)"), t.startLoc.acc === 6 && g.watchers.length === 0 && g.cleared.includes(2), { loc: t.startLoc, g });
    check(L("5. AFM START: audit has Start location + one refined line"), t.audit.filter(a => /^Start location · /.test(a)).length === 1 && t.audit.filter(a => /^Start location refined .*±6 m \(was ±20 m\)/.test(a)).length === 1, t.audit);
    await page.click("#btnStop"); await clearModals(page);
    await page.evaluate(() => __geo.emit(35)); await sleep(200);
    t = await T(page, "tF9");
    check(L("5. AFM STOP: first 35 m fix saved straight away"), !!t.endAt && t.endLoc && t.endLoc.acc === 35, t);
    await page.evaluate(() => __geo.emit(6)); await sleep(300);
    t = await T(page, "tF9"); g = await G(page);
    check(L("5. AFM STOP: endLoc upgraded to 6 m, watch cleared early"), t.endLoc.acc === 6 && g.watchers.length === 0, { t: t.endLoc, g });
    await clearModals(page);
    /* pre-warm stops on navigate-away */
    await page.evaluate(() => openTrain("tF2")); await sleep(300);
    g = await G(page); const w1 = g.watchers.length;
    await page.evaluate(() => openEvent("E2")); await sleep(300);
    g = await G(page);
    check(L("5. pre-warm stops when leaving the AFM sample screen"), w1 === 1 && g.watchers.length === 0 && (await page.evaluate(() => gpsWarm.stopReason)) === "left screen", { w1, g });
    /* ACA: no pre-warm, same capture path */
    await page.evaluate(() => openTrain("tA9")); await sleep(400);
    g = await G(page); const before = g.calls.length;
    check(L("5. ACA sample screen: no pre-warm"), g.watchers.length === 0, g);
    const gaps = await page.evaluate(() => startGaps(db.trains.find(t => t.id === "tA9")));
    await page.click("#btnStart"); await clearModals(page);
    await page.evaluate(() => __geo.emit(35)); await sleep(200);
    t = await T(page, "tA9");
    check(L("5. ACA START: first 35 m fix saved straight away"), t.status === "running" && t.startLoc && t.startLoc.acc === 35, { t, gaps });
    await page.evaluate(() => __geo.emit(6)); await sleep(300);
    t = await T(page, "tA9"); g = await G(page);
    check(L("5. ACA START: upgraded to 6 m, watch cleared early"), t.startLoc && t.startLoc.acc === 6 && g.watchers.length === 0 && g.calls.length === before + 1, { loc: t.startLoc, g });
    await page.click("#btnStop"); await clearModals(page);
    await page.evaluate(() => __geo.emit(35)); await sleep(200);
    await page.evaluate(() => __geo.emit(6)); await sleep(300);
    await clearModals(page);
    t = await T(page, "tA9"); g = await G(page);
    check(L("5. ACA STOP: endLoc upgraded to 6 m, watch cleared early"), !!t.endAt && t.endLoc && t.endLoc.acc === 6 && g.watchers.length === 0, { t, g });
    /* 9 s window without a good fix: keeps best, clears at 9 s */
    const r9 = await page.evaluate(async () => { const seen = []; const p = captureLocation(l => seen.push(l.acc)); __geo.emit(40); __geo.emit(25); __geo.emit(30); const t0 = Date.now(); const best = await p; return { best: best && best.acc, seen, ms: Date.now() - t0, open: __geo.watchers.size }; });
    check(L("5. no <= 8 m fix: resolves with the best (25 m) at ~9 s and clears the watch; onBetter got 40 then 25"), r9.best === 25 && r9.seen.join() === "40,25" && r9.ms >= 8500 && r9.ms < 10500 && r9.open === 0, r9);
    /* >50 m warning + badges kept */
    await page.evaluate(() => openTrain("tA8")); await sleep(400);
    const gb = await page.evaluate(() => ({ txt: (document.getElementById("gpsBlock") || {}).innerText || "", bands: [...document.querySelectorAll("#gpsBlock [data-gps-band]")].map(b => b.dataset.gpsBand) }));
    check(L("5. > 50 m warning still shown, colour badges poor (75 m) / good (6 m)"), /Accuracy worse than 50 m/.test(gb.txt) && gb.bands.join() === "poor,good", gb);
    await page.screenshot({ path: SHOTS + vp + "-4-gps-badges.png" });
    check(L("5. no page errors in GPS flows"), page.errs.length === 0, page.errs);
    await ctx.close();
  }
}
await env.browser.close(); env.server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
