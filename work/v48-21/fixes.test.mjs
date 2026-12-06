/* v48.21 fixes (30 Nov 2026 AWST): Also-stop field audits + end location, audit who from the signed-in account,
   meter photo names, rotameter skips passive badges, new-sample shift date defaults to today (AWST) with Today / Tomorrow,
   noise cal backfill keeps the original stamp. Usage: ROOT=/workspace/v4821-work node work/v48-21/fixes.test.mjs
   Made-up data only. Pixel 7 + Chromebook viewports. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root } from "../v48-19c/harness.mjs";

const OUT = process.env.OUT || "/tmp/v4821-test-shots";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) {
  results.push({ ok: !!ok, name });
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 500) : ""));
}

const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const TOMORROW = (() => {
  const p = TODAY.split("-").map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1)).toISOString().slice(0, 10);
})();

/* ---------- static ---------- */
const html = fs.readFileSync(path.join(root, "field.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8");
const nz = fs.readFileSync(path.join(root, "noise.js"), "utf8");
check("APP_VERSION is 48.23.9", /const APP_VERSION = "48\.23\.(9|10)(\.\d+)?";/.test(html));
check("sw-field.js is v48.23.9 with cache envss-field-v48-23-9", /const VERSION = "48\.23\.(9|10)(\.\d+)?";/.test(sw) && /const CACHE = "envss-field-v48-23-(9|10)(-\d+)?";/.test(sw));
check("noise.js reports 48.23.6", /const NOISE_VERSION = "48\.23\.6";/.test(nz));
check("whoText prefers the signed-in session", /audit "who" comes from the signed-in Google account/.test(html) && /function sessionLogin\(\)/.test(html));
check("photoTypeOf maps noiseScreen to meter (v48.23: noiseSpectrum has its own _spectrum_ name)", /field === "noiseScreen"\) return "meter"/.test(html) && /field === "noiseSpectrum"\) return "spectrum"/.test(html));
check("rotameter wants() skips passive badges", /isPassive\(t\)\) return false/.test(html));
check("addTrain / fibreTrainRecord default to todayAwst()", (html.split("shiftDate: todayAwst()").length - 1) === 2);
check("Today and Tomorrow buttons sit on the shift date field", /data-shift-day="today"/.test(html) && /data-shift-day="tomorrow"/.test(html));
check("cal backfill writes editedBy / editLogin instead of overwriting the original stamp", /c\[which\]\.editedBy = C\(\)\.who\(\)/.test(nz) && /if \(!c\[which\]\.at\)/.test(nz));
check("Also-stop writes field-level stop time / status audits and refreshes the snapshot", /Changed Stop time/.test(html) && /window.envssAuditSnap/.test(html));

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);

async function dismiss(page, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const hit = await page.evaluate(() => {
      const b = document.querySelector("#g19Yes, #v46Yes, #v488No, #cgNo");
      if (b) { b.click(); return true; }
      const got = [...document.querySelectorAll(".v483-modal button, .cg-modal button")].find(x => /Got it|Later|No\b/i.test(x.textContent));
      if (got) { got.click(); return true; }
      return false;
    });
    if (hit) await sleep(250); else await sleep(150);
  }
}

async function seed(page, eventDate) {
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  await page.evaluate((eventDate, TODAY) => {
    db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: eventDate, stage: "planned", minesAct: "no", multiDay: true, audit: [], noiseCal: {} }];
    db.catalogs.contaminants = [
      { id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" },
      { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }
    ];
    persist();
  }, eventDate, TODAY);
}

for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await browser.createBrowserContext();
  try { await ctx.overridePermissions(url, ["geolocation"]); } catch (e) {}
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", d => d.accept());
  await page.setViewport(VIEWPORTS[vp].viewport);
  await page.setUserAgent(VIEWPORTS[vp].ua);
  try { await page.setGeolocation({ latitude: -26.22272, longitude: 118.68235, accuracy: 12 }); } catch (e) {}
  await page.setRequestInterception(true); mockSupabase(page, {}, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await seed(page, "2026-11-26");

  const ver = await page.evaluate(() => ({ app: APP_VERSION, title: document.title, head: (document.getElementById("appVersion") || {}).textContent, noise: ENVSS_NOISE && ENVSS_NOISE.version, today: todayAwst(), tom: addDaysAwst(todayAwst(), 1) }));
  check(vp + ": running v48.23.9 (today/tomorrow helpers agree with AWST)", /^48\.23\.(9|10)(\.\d+)?$/.test(ver.app) && ver.title === "ENVSS Field v" + ver.app && ver.head === "v" + ver.app && ver.noise === "48.23.6" && ver.today === TODAY && ver.tom === TOMORROW, JSON.stringify(ver));

  /* 2. who comes from the signed-in session, not a stale operator name in device storage */
  const who = await page.evaluate(() => {
    localStorage.setItem("envss-field-operator", JSON.stringify({ name: "Other Tech", email: "other.tech@example.com", source: "manual", device: "Android", setAt: new Date().toISOString() }));
    const w = whoText();
    const login = sessionLogin();
    const t = { id: "tWho", audit: [] };
    audit(t, "Test action", "who-check");
    const row = t.audit[0];
    if (typeof auditStamp === "function") auditStamp(row, { lat: -26.22272, lng: 118.68235, acc: 12 });
    /* unstamped leftover with a stale who, as on a noise sample after commit */
    const stale = { at: new Date().toISOString(), who: "Other Tech <other.tech@example.com> · Android", action: "Changed Daily log", detail: "at STOP" };
    if (window.envssCore && envssCore.auditStamp) envssCore.auditStamp(stale, { lat: -26.22, lng: 118.68, acc: 10 });
    /* noise.js stamp path: who must be rewritten to the session name when it stamps */
    return { w, login, rowWho: row.who, rowLogin: row.login, staleWho: stale.who, staleLogin: stale.login };
  });
  check(vp + ": whoText / new audits use the signed-in account, not the stale operator name",
    /V46 Test/.test(who.w) && /field\.test@envss\.com\.au/.test(who.w) && !/Other Tech/.test(who.w)
    && who.login === "field.test@envss.com.au"
    && /V46 Test/.test(who.rowWho) && who.rowLogin === "field.test@envss.com.au"
    && /V46 Test/.test(who.staleWho) && who.staleLogin === "field.test@envss.com.au",
    JSON.stringify(who));

  /* 3 + 5. new sample on a multi-day event that started 26 Nov defaults to today; Today / Tomorrow work */
  await page.evaluate(() => addTrain("e1", "airborne_personal")); await sleep(300);
  const created = await page.evaluate(() => {
    const t = trainsOf("e1").slice(-1)[0];
    const ev = eventById("e1");
    const inp = document.getElementById("shiftDate");
    const todayBtn = document.querySelector("[data-shift-day=today]");
    const tomBtn = document.querySelector("[data-shift-day=tomorrow]");
    return { id: t.id, shift: t.shiftDate, evDate: ev.date, multi: ev.multiDay, inp: inp && inp.value, hasToday: !!todayBtn, hasTom: !!tomBtn };
  });
  check(vp + ": new sample on a multi-day event dated 26 Nov defaults to today, not the event start",
    created.shift === TODAY && created.inp === TODAY && created.evDate === "2026-11-26" && created.multi === true && created.hasToday && created.hasTom,
    JSON.stringify(created));

  await page.click("[data-shift-day=tomorrow]"); await sleep(400);
  const tom = await page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { shift: t.shiftDate, inp: (document.getElementById("shiftDate") || {}).value }; }, created.id);
  check(vp + ": Tomorrow sets the shift date to tomorrow (still allowed on a multi-day event)", tom.shift === TOMORROW && tom.inp === TOMORROW, JSON.stringify(tom));

  await page.click("[data-shift-day=today]"); await sleep(400);
  const back = await page.evaluate(id => db.trains.find(x => x.id === id).shiftDate, created.id);
  check(vp + ": Today sets the shift date back to today", back === TODAY, back);

  /* 4. meter photo type / filename; existing filter naming unchanged */
  const names = await page.evaluate(() => {
    const D = window.envssDrive;
    return {
      meter: D.photoTypeOf("noiseScreen"),
      spectrum: D.photoTypeOf("noiseSpectrum"),
      filter: D.photoTypeOf("photo"),
      log: D.photoTypeOf("dailyLog"),
      meterName: D.photoFileName("0019389-001", true, 12, "meter", 1),
      filterName: D.photoFileName("0019389-001", false, 3, "filter", 1)
    };
  });
  check(vp + ": noiseScreen → meter filename 0019389-001_N12_meter_1.jpg; filter names unchanged",
    names.meter === "meter" && names.spectrum === "spectrum" && names.filter === "filter" && names.log === "log"
    && names.meterName === "0019389-001_N12_meter_1.jpg" && names.filterName === "0019389-001_S03_filter_1.jpg",
    JSON.stringify(names));

  /* 5. rotameter apply-all skips a passive badge */
  await page.evaluate(TODAY => {
    const ev = eventById("e1");
    const air = trainsOf("e1").find(t => t.trainKind === "airborne_personal") || trainsOf("e1")[0];
    air.rotameter = "2520A4A0BNBN-NL-05";
    air.status = "prepped";
    let pass = trainsOf("e1").find(t => t.trainKind === "airborne_passive");
    if (!pass) {
      addTrain("e1", "airborne_passive");
      pass = trainsOf("e1").slice(-1)[0];
    }
    pass.rotameter = "";
    pass.shiftDate = TODAY;
    saveQuiet();
    openTrain(air.id);
    return pass.id;
  }, TODAY);
  await sleep(400);
  const applied = await page.evaluate(() => {
    const btn = document.getElementById("rotameterAll");
    if (btn) btn.click();
    return !!btn;
  });
  await sleep(300);
  await page.evaluate(() => { const ok = document.getElementById("v44AllOk"); if (ok) ok.click(); });
  await sleep(400);
  const rota = await page.evaluate((hasBtn) => {
    const air = trainsOf("e1").filter(t => t.trainKind === "airborne_personal");
    const pass = trainsOf("e1").filter(t => t.trainKind === "airborne_passive");
    return {
      hasBtn,
      air: air.map(t => t.rotameter),
      pass: pass.map(t => t.rotameter || ""),
      ev: (eventById("e1") || {}).rotameter || ""
    };
  }, applied);
  check(vp + ": rotameter apply-all fills other airborne samples but leaves the passive badge empty",
    rota.pass.length >= 1 && rota.pass.every(v => v === "") && rota.air.some(v => v === "2520A4A0BNBN-NL-05"),
    JSON.stringify(rota));

  /* 6. cal backfill keeps the original stamp */
  await page.evaluate(() => addTrain("e1", "noise_personal")); await sleep(300);
  const calId = await page.evaluate(TODAY => {
    const t = trainsOf("e1").filter(isNoise).slice(-1)[0];
    t.dosimeterSerial = "1504062";
    t.shiftDate = TODAY;
    t.person = { first: "Pat", last: "Lee", occupation: "Fitter" };
    const ev = eventById("e1");
    ev.noiseCal = ev.noiseCal || {};
    ev.noiseCal[TODAY] = { start: { ref: "94.0", calOk: "yes", at: "2026-11-27T07:00:00.000Z", by: "Original Tech", login: "orig@example.com", device: "macOS · Chrome 138 · 1440×665", gps: "-31.95000, 115.86000 ±20 m" } };
    saveQuiet(); openTrain(t.id);
    return t.id;
  }, TODAY);
  await sleep(500);
  const afterCal = await page.evaluate(TODAY => {
    const ev = eventById("e1");
    const box = document.querySelector("[data-nz-cal='start.calOk']");
    /* flip off then on, or type a reading, so a change event fires on an already-stamped entry */
    const reading = document.querySelector("[data-nz-cal='start.reading']");
    if (reading) {
      reading.value = "94.1";
      reading.dispatchEvent(new Event("input", { bubbles: true }));
      reading.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (box) {
      box.checked = false;
      box.dispatchEvent(new Event("change", { bubbles: true }));
      box.checked = true;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const row = ev.noiseCal[TODAY].start;
    return row;
  }, TODAY);
  check(vp + ": cal backfill keeps original at/by/login/device/gps and records the later editor separately",
    afterCal && afterCal.at === "2026-11-27T07:00:00.000Z" && afterCal.by === "Original Tech"
    && afterCal.login === "orig@example.com" && /macOS/.test(afterCal.device || "") && /115\.86/.test(afterCal.gps || "")
    && afterCal.editedBy && /V46 Test/.test(afterCal.editedBy) && afterCal.editLogin === "field.test@envss.com.au" && afterCal.editedAt,
    JSON.stringify(afterCal));

  /* 1. Also-stop writes field audits immediately, copies end location, does not re-log on open */
  const ids = await page.evaluate(TODAY => {
    addTrain("e1", "airborne_personal");
    addTrain("e1", "noise_personal");
    const ts = trainsOf("e1");
    const a = ts.filter(t => t.trainKind === "airborne_personal").slice(-1)[0];
    const n = ts.filter(isNoise).slice(-1)[0];
    const start = new Date(Date.now() - 3600e3).toISOString();
    Object.assign(a, { contaminantId: "INH", pumpSerial: "P201", headId: "IESS20", mediaId: "C020", startFlow: "2.0", endFlow: "2.0",
      status: "running", startAt: start, shiftDate: TODAY, person: { first: "Alex", last: "Ng", occupation: "Fitter" }, personTag: "ptAN" });
    Object.assign(n, { dosimeterSerial: "1969253", status: "running", startAt: start, shiftDate: TODAY,
      person: { first: "Alex", last: "Ng", occupation: "Fitter" }, personTag: "ptAN" });
    saveQuiet(); openTrain(a.id);
    return { a: a.id, n: n.id };
  }, TODAY);
  await sleep(500);
  await page.evaluate(() => { const b = document.getElementById("btnStop"); if (b) b.scrollIntoView({ block: "center" }); });
  await page.click("#btnStop"); await sleep(350);
  const prompt = await page.evaluate(() => {
    const m = document.querySelector(".v4820-modal");
    return m ? { txt: m.innerText, ticked: [...m.querySelectorAll("[data-also-stop]")].map(c => c.checked) } : null;
  });
  check(vp + ": STOP offers Also stop, ticked", prompt && /Also stop/.test(prompt.txt) && prompt.ticked[0] === true, JSON.stringify(prompt));
  await page.click("#v4820AlsoStopYes");
  await dismiss(page, 5000);
  /* if GPS did not land on the primary, set endLoc so the 5 s copy can run */
  await page.evaluate(id => {
    const t = db.trains.find(x => x.id === id);
    if (t && t.endAt && !t.endLoc) t.endLoc = { lat: -26.22272, lng: 118.68235, acc: 12, at: new Date().toISOString() };
  }, ids.a);
  await sleep(1200);
  const stopped = await page.evaluate((aId, nId) => {
    const a = db.trains.find(x => x.id === aId), n = db.trains.find(x => x.id === nId);
    const acts = (n.audit || []).map(x => x.action);
    const afterStop = (() => { const i = (n.audit || []).findIndex(x => x.action === "STOP pressed"); return i < 0 ? [] : (n.audit || []).slice(i); })();
    const stopTime = afterStop.filter(x => x.field === "endAt" || x.action === "Changed Stop time");
    const status = afterStop.filter(x => x.field === "status" || x.action === "Changed Status");
    const loc = afterStop.filter(x => /Stop location/i.test(x.action));
    return {
      aStatus: a.status, nStatus: n.status, aEnd: a.endAt, nEnd: n.endAt, same: a.endAt && a.endAt === n.endAt,
      aLoc: !!(a.endLoc && a.endLoc.lat), nLoc: !!(n.endLoc && n.endLoc.lat),
      acts, stopTimeN: stopTime.length, statusN: status.length, locN: loc.length,
      who: (stopTime[0] || {}).who, login: (stopTime[0] || {}).login, device: (stopTime[0] || {}).device,
      stopFrom: (stopTime[0] || {}).from, stopTo: (stopTime[0] || {}).to
    };
  }, ids.a, ids.n);
  check(vp + ": Also-stop ends both samples with one shared end time",
    stopped.aStatus === "ended" && stopped.nStatus === "ended" && stopped.same, JSON.stringify(stopped));
  check(vp + ": paired sample has immediate Changed Stop time / Status audits (once) with signed-in who/login/device",
    stopped.stopTimeN === 1 && stopped.statusN === 1 && /V46 Test/.test(stopped.who || "")
    && stopped.login === "field.test@envss.com.au" && !!stopped.device && !stopped.stopFrom && stopped.stopTo === stopped.nEnd,
    JSON.stringify(stopped));
  check(vp + ": end location was copied onto the paired sample",
    stopped.aLoc && stopped.nLoc, JSON.stringify({ a: stopped.aLoc, n: stopped.nLoc, locN: stopped.locN }));

  /* reopen the noise sample and commit: must not double-log stop time / status */
  await page.evaluate(id => { openTrain(id); }, ids.n); await sleep(500);
  await page.evaluate(() => { if (typeof save === "function") save(); }); await sleep(400);
  const again = await page.evaluate(nId => {
    const n = db.trains.find(x => x.id === nId);
    const i = (n.audit || []).findIndex(x => x.action === "STOP pressed");
    const after = i < 0 ? [] : (n.audit || []).slice(i);
    return {
      stopTimeN: after.filter(x => x.field === "endAt" || x.action === "Changed Stop time").length,
      statusN: after.filter(x => x.field === "status" || x.action === "Changed Status").length
    };
  }, ids.n);
  check(vp + ": opening the paired sample later does not re-log stop time or status",
    again.stopTimeN === 1 && again.statusN === 1, JSON.stringify(again));

  await page.screenshot({ path: `${OUT}/${vp}-v4821.png` });
  check(vp + ": no page errors", page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}

const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
