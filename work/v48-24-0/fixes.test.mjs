/* v48.24.0 (10 Dec 2026 AWST): field-app fixes after Minah / Marisabel / Ben feedback (9 Dec).
   A cross-user daily-log reminders, B project jumping (reminder camera + late deep link), C Podio title flip / "Invalid date",
   2 linked samples fill each other's empty fields, 3 hearing protection on airborne samples, 4 location flagged only after STOP,
   5 respirator "Later" blocks Mark complete, 6 SLM LAeq block / auto-void revive / hand-arm vibration, 7 calibration merge + no future-day cal.
   Usage: ROOT=<repo> node work/v48-24-0/fixes.test.mjs   Made-up data only; Supabase mocked in memory (no production reads or writes).
   Pixel 7 (Android Chrome) + Chromebook viewports. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root } from "../v48-19c/harness.mjs";

const OUT = process.env.OUT || "/tmp/v4824-test-shots";
fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) {
  results.push({ ok: !!ok, name });
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 600) : ""));
}
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const TOMORROW = (() => { const p = TODAY.split("-").map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + 1)).toISOString().slice(0, 10); })();

/* ---------- static ---------- */
const html = fs.readFileSync(path.join(root, "field.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8");
const nz = fs.readFileSync(path.join(root, "noise.js"), "utf8");
check("APP_VERSION / title / header are 48.24.0", /const APP_VERSION = "48\.24\.0";/.test(html) && /<title>ENVSS Field v48\.24\.0<\/title>/.test(html) && /id="appVersion">v48\.24\.0</.test(html));
check("sw-field.js is v48.24.0 with cache envss-field-v48-24-0", /const VERSION = "48\.24\.0";/.test(sw) && /const CACHE = "envss-field-v48-24-0";/.test(sw));
check("noise.js reports 48.24.0", /const NOISE_VERSION = "48\.24\.0";/.test(nz));
check("fix 1 held: end-flow behaviour untouched (End Flow Prefill still in the app)", /endFlowPrefill|End Flow Prefill|endFlowBasis/.test(html));

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);

async function dismiss(page, ms = 1500) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const hit = await page.evaluate(() => {
      const b = document.querySelector("#g19Yes, #v46Yes, #v488No, #cgNo");
      if (b) { b.click(); return true; }
      const got = [...document.querySelectorAll(".v483-modal button, .cg-modal button")].find(x => /Got it|Later|No\b/i.test(x.textContent) && !x.closest('[data-v483="gate"]'));
      if (got) { got.click(); return true; }
      return false;
    });
    await sleep(hit ? 200 : 120);
  }
}
const OTHER = "Other Person <other.person@envss.com.au> · Android";
async function seed(page) {
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(600);
  await page.evaluate((TODAY, TOMORROW, OTHER) => {
    const now = new Date().toISOString(), earlier = new Date(Date.now() - 3 * 3600e3).toISOString();
    db.projects = [{ id: "p1", number: "0019901", name: "mine", source: "field", site: "Test mine" }, { id: "p2", number: "0019902", name: "other", source: "field", site: "Other site" }];
    db.events = [
      { id: "e1", projectId: "p1", code: "0019901-001", type: "hygiene", date: TODAY, stage: "planned", multiDay: true, audit: [], noiseCal: {} },
      { id: "e2", projectId: "p2", code: "0019902-001", type: "hygiene", date: TODAY, stage: "planned", multiDay: true, audit: [], noiseCal: {} },
      { id: "e3", projectId: "p1", code: "0019901-NSEOC-001", type: "noise", podioEventKind: "noise", date: TODAY, stage: "planned", multiDay: true, audit: [], noiseCal: {} }
    ];
    const P = (first, last) => ({ first, last, company: "", dob: "", sex: "", occupation: "Fitter", hours: "", daysOn: "", daysOff: "" });
    const base = (id, eventId, no, kind, extra) => Object.assign({ id, eventId, pouch: String(no), sampleNo: no, trainKind: kind, contaminantId: kind.startsWith("noise") ? "NOISE" : "INH",
      mode: kind.endsWith("static") ? "static" : "personal", status: "prepped", shiftDate: TODAY, shiftKind: "day", audit: [], person: P("", ""), rpd: {}, hpd: {} }, extra || {});
    db.trains = [
      /* A / D: my stop vs another person's stop that synced in */
      base("tMine", "e1", 1, "airborne_personal", { status: "ended", startAt: earlier, endAt: now, person: P("Ann", "Mine"), audit: [{ at: now, who: whoText(), action: "STOP pressed" }] }),
      base("tOther", "e2", 5, "airborne_personal", { status: "ended", startAt: earlier, endAt: now, person: P("Bob", "Other"), audit: [{ at: now, who: OTHER, action: "STOP pressed" }] }),
      /* 2: linked pump + dosimeter on e1 */
      base("tPump", "e1", 45, "airborne_personal", { status: "ended", startAt: earlier, endAt: now, personTag: "ptA", linkLabel: "R",
        person: { first: "Bo-Gen", last: "Tsai", company: "Leichhardt", dob: "1989-10-24", sex: "male", occupation: "Grader driver", hours: "12", daysOn: "7", daysOff: "7" },
        location: "Lake 280", locationCode: "210", comments: "Operating grader", commentAsked: "yes", rpdAsked: "no", rpd: { worn: "no" } }),
      base("tDos", "e1", 18, "noise_personal", { status: "ended", startAt: earlier, endAt: now, personTag: "ptA", linkLabel: "R",
        person: { first: "Bo-Gen", last: "", company: "Leichhardt (contractor)", dob: "", sex: "", occupation: "", hours: "", daysOn: "", daysOff: "" },
        hpdAsked: "yes", hpd: { worn: "yes", model: "3M 1100", style: "earplug", classRating: "Class 4" } }),
      base("tStranger", "e1", 19, "noise_personal", { personTag: "ptA", person: P("Carl", "Stranger") }),
      /* 3 / 4 / 5 */
      base("tRun", "e1", 2, "airborne_personal", { status: "running", startAt: earlier, person: P("Run", "Ning") }),
      base("tStatic", "e1", 3, "airborne_static", { location: "" }),
      base("tBlank", "e1", 4, "blank", {}),
      base("tPassive", "e1", 6, "airborne_passive", { status: "ended", startAt: earlier, endAt: now, badgeId: "B1", person: P("Pas", "Sive"), location: "Shop" }),
      base("tLater", "e1", 7, "airborne_personal", { status: "ended", startAt: earlier, endAt: now, person: P("Lay", "Ter"), location: "Shop", audit: [{ at: now, who: whoText(), action: "Respirator at STOP: later" }] }),
      base("tStaticEnded", "e1", 8, "airborne_static", { status: "ended", startAt: earlier, endAt: now, location: "Fan room" }),
      /* 6: SLM readings */
      base("tSlmVoid", "e3", 25, "noise_static", { status: "not_used", notUsedReason: "Empty SLM reading (opened, nothing entered)", noise: { slm23: true, v20: true, method: "slm", scope: "area", autoVoid: true, values: { LAeq: { v: "83.2", src: "manual" } }, octave: {}, hpdAtt: [] } }),
      base("tSlmPhoto", "e3", 37, "noise_static", { status: "not_used", notUsedReason: "Empty SLM reading (opened, nothing entered)", photos: [{ pid: "ph1" }], noise: { slm23: true, v20: true, method: "slm", scope: "area", autoVoid: true, values: {}, octave: {}, hpdAtt: [] } }),
      base("tSlmManVoid", "e3", 38, "noise_static", { status: "not_used", voidReason: "Wrong meter", notUsedReason: "Wrong meter", noise: { slm23: true, v20: true, method: "slm", scope: "area", values: { LAeq: { v: "80" } }, octave: {}, hpdAtt: [] } }),
      base("tSlmNoLa", "e3", 39, "noise_static", { noise: { slm23: true, v20: true, method: "slm", scope: "area", date: TODAY, startTime: "09:00:00", source: "Fans", values: { LCpeak: { v: "120", src: "manual" } }, octave: {}, hpdAtt: [] } }),
      base("tHav", "e3", 46, "noise_static", { noise: { slm23: true, v20: true, method: "slm", scope: "hav", date: TODAY, startTime: "10:00:00", source: "Angle grinder", hav: "1.514", values: {}, octave: {}, hpdAtt: [] } }),
      /* 7: dose badge for tomorrow */
      base("tTomorrow", "e3", 11, "noise_personal", { shiftDate: TOMORROW, person: P("To", "Morrow") })
    ];
    db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }, { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
    try { localStorage.setItem("envss-dailylog-queue-v4819c", JSON.stringify(["tOther"])); } catch (e) {}
    persist();
  }, TODAY, TOMORROW, OTHER);
}

for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await browser.createBrowserContext();
  try { await ctx.overridePermissions(url, ["geolocation"]); } catch (e) {}
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.on("dialog", async d => { page.dialogs.push(d.message()); await d.accept(); });
  await page.setViewport(VIEWPORTS[vp].viewport);
  await page.setUserAgent(VIEWPORTS[vp].ua);
  try { await page.setGeolocation({ latitude: -26.22272, longitude: 118.68235, accuracy: 12 }); } catch (e) {}
  await page.setRequestInterception(true); mockSupabase(page, {}, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await seed(page);
  await sleep(2600);   /* the 1.5 s daily-log scan runs at least once */

  /* ---- A / D ---- */
  const q = await page.evaluate(() => window.v44DailyLog.queue());
  check(`[${vp}] A: daily-log reminder queues my stopped sample`, q.includes("tMine"), JSON.stringify(q));
  check(`[${vp}] A: another person's synced STOP is never queued on this device (and a stale queued id is pruned)`, !q.includes("tOther"), JSON.stringify(q));
  const otherLog = await page.evaluate(() => (db.trains.find(t => t.id === "tOther").audit || []).filter(a => a.field === "dailyLog").length);
  check(`[${vp}] D: nothing on this device writes a Daily log change on the other person's sample`, otherLog === 0, otherLog);

  /* ---- B: reminder camera never jumps projects silently ---- */
  await page.evaluate(() => { openProject("p1"); openEvent("e1"); });
  page.dialogs.length = 0;
  await page.evaluate(() => window.v44DailyLog.camFor(db.trains.find(t => t.id === "tOther")));
  await sleep(200);
  check(`[${vp}] B: opening a reminder's sample on another job asks first, naming the job`, page.dialogs.some(m => /another job: 0019902/.test(m)), JSON.stringify(page.dialogs));
  page.dialogs.length = 0;
  await page.evaluate(() => { openProject("p1"); openEvent("e1"); window.v44DailyLog.camFor(db.trains.find(t => t.id === "tMine")); });
  await sleep(200);
  check(`[${vp}] B: same-job reminder opens without a question`, !page.dialogs.some(m => /another job/.test(m)) && await page.evaluate(() => view.page === "train" && view.trainId === "tMine"));
  await page.keyboard.press("Escape").catch(() => {});

  /* ---- B: a late deep link never pulls the person out of where they are now ---- */
  await page.evaluate(() => { openProject("p1"); openEvent("e1");
    sessionStorage.setItem("envss-deeplink-v4819", JSON.stringify({ event: "", sample: "tLate", at: Date.now(), where: "dash" }));
    db.trains.push(Object.assign(JSON.parse(JSON.stringify(db.trains.find(t => t.id === "tOther"))), { id: "tLate" })); });
  await sleep(1600);
  const late = await page.evaluate(() => ({ page: view.page, ev: view.eventId, left: sessionStorage.getItem("envss-deeplink-v4819") }));
  check(`[${vp}] B: a deep link that synced after the person moved on is dropped (still on 0019901-001)`, late.page === "event" && late.ev === "e1" && !late.left, JSON.stringify(late));
  await page.evaluate(() => { goDash(); sessionStorage.setItem("envss-deeplink-v4819", JSON.stringify({ event: "", sample: "tMine", at: Date.now(), where: "dash" })); });
  await sleep(1600);
  check(`[${vp}] B: a deep link opened from the projects page still opens its sample`, await page.evaluate(() => view.page === "train" && view.trainId === "tMine"));
  await page.evaluate(() => { goDash(); sessionStorage.setItem("envss-deeplink-v4819", JSON.stringify({ event: "", sample: "tMine", at: Date.now() })); });
  await sleep(1600);
  check(`[${vp}] B: a link from an email (no screen recorded) still opens its sample`, await page.evaluate(() => view.page === "train" && view.trainId === "tMine"));
  await page.evaluate(() => db.trains = db.trains.filter(t => t.id !== "tLate"));

  /* ---- C: Podio title flip / Invalid date ---- */
  const c = await page.evaluate(() => {
    const P = window.envssPodioPure;
    const out = {};
    out.valid = [P.validTitle("20261210-0019419-WCP Civil-RFT- Gnangara Office"), P.validTitle("Invalid date-0019419-WCP Civil-RFT- Gnangara Office"), P.validTitle("")];
    out.ymd = [P.validYmd("2026-12-10"), P.validYmd("Invalid date"), P.validYmd("2026-02-30"), P.validYmd("")];
    const rows = P.newestPerItem([
      { itemId: "1", lastEdit: "2026-12-09T03:00:00Z", payload: { itemId: "1", title: "old" }, src: "hyg" },
      { itemId: "1", lastEdit: "2026-12-09T04:00:00Z", payload: { itemId: "1", title: "new", appId: "30888384" } },
      { itemId: "2", lastEdit: "2026-12-09T05:00:00Z", payload: { itemId: "2", title: "x" } }]);
    out.rows = rows.map(r => r.payload.itemId + ":" + r.payload.title).sort().join(",");
    return out;
  });
  check(`[${vp}] C: "Invalid date-…" and empty titles are never valid; a good title is`, JSON.stringify(c.valid) === "[true,false,false]", JSON.stringify(c.valid));
  check(`[${vp}] C: only real dates are written (Invalid date / 30 Feb / blank refused)`, JSON.stringify(c.ymd) === "[true,false,false,false]", JSON.stringify(c.ymd));
  check(`[${vp}] C: one row per Podio item, newest last_edit_on wins`, c.rows === "1:new,2:x", c.rows);
  const flip = await page.evaluate(async () => {
    activityLoaded = true; projectsLoaded = true;
    db.projects.push({ id: "p19419", number: "0019419", name: "WCP Civil", source: "podio", podioItemId: "777" });
    const good = "20261210-0019419-WCP Civil-RFT- Gnangara Office", bad = "Invalid date-0019419-WCP Civil-RFT- Gnangara Office";
    db.events.push({ id: "e-podio-3401502874", projectId: "p19419", code: "0019419-RFT-001", type: "fit", date: "2026-12-10", stage: "planned", audit: [],
      podioItemId: "3401502874", podioAppId: "30888384", podioEventKind: "fit", podioGroup: "RFT", podioLinked: true, podioAuto: true, podioTitle: good, podioLastEdit: "2026-12-09T02:30:00Z" });
    db.trains.push({ id: "tFit", eventId: "e-podio-3401502874", sampleNo: 1, trainKind: "airborne_personal", status: "ended", startAt: "2026-12-10T01:00:00Z", endAt: "2026-12-10T02:00:00Z", audit: [], person: {} });
    const map = envssPodio.map.mapItem({ item_id: 3401502874, fields: {} });
    const row = (title, lastEdit, extra) => ({ itemId: "3401502874", lastEdit, payload: Object.assign({}, map, { itemId: "3401502874", jobNumber: "0019419", title, planned: true, startDate: "", jobTypes: ["RFT"] }, extra || {}) });
    const ev = () => db.events.find(e => e.id === "e-podio-3401502874");
    const n0 = ev().audit.length;
    /* 1. the HYG mirror's stale copy (older, Invalid date) */
    window.dispatchEvent(new CustomEvent("envss:podio-hyg", { detail: { rows: [Object.assign(row(bad, "2026-12-08T00:00:00Z"), { src: "hyg" })], complete: true } }));
    await new Promise(r => setTimeout(r, 300));
    const t1 = ev().podioTitle;
    /* 2. a NEWER row that still says Invalid date (Podio's start date blanked): title kept */
    window.dispatchEvent(new CustomEvent("envss:podio-hyg", { detail: { rows: [row(bad, "2026-12-09T05:00:00Z", { appId: "30888384" })], complete: true } }));
    await new Promise(r => setTimeout(r, 300));
    const t2 = ev().podioTitle;
    /* 3. two devices a minute apart: the same rows again -> nothing written */
    const n1 = ev().audit.length;
    window.dispatchEvent(new CustomEvent("envss:podio-hyg", { detail: { rows: [Object.assign(row(bad, "2026-12-08T00:00:00Z"), { src: "hyg" })], complete: true } }));
    await new Promise(r => setTimeout(r, 300));
    const n2 = ev().audit.length;
    return { t1, t2, good, flips: ev().audit.slice(n0).filter(a => /podioTitle/.test(a.field || "") && /Invalid date/.test(String(a.to))).length, n1, n2 };
  });
  check(`[${vp}] C: an older mirror row with "Invalid date-…" does not overwrite the title`, flip.t1 === flip.good, JSON.stringify(flip));
  check(`[${vp}] C: a newer row is still never allowed to write "Invalid date-…"`, flip.t2 === flip.good && flip.flips === 0, JSON.stringify(flip));
  check(`[${vp}] C: refreshing again with the same rows writes nothing (no audit line)`, flip.n2 === flip.n1, JSON.stringify(flip));

  /* ---- 2: linked samples ---- */
  await page.evaluate(() => { openTrain("tDos"); });
  await sleep(500); await dismiss(page, 800);
  const L = await page.evaluate(() => { const g = id => JSON.parse(JSON.stringify(db.trains.find(t => t.id === id))); return { dos: g("tDos"), pump: g("tPump"), str: g("tStranger") }; });
  check(`[${vp}] 2: dosimeter S18 gets the pump's last name, DOB, sex, occupation, roster from S45`, L.dos.person.last === "Tsai" && L.dos.person.dob === "1989-10-24" && L.dos.person.sex === "male" && L.dos.person.occupation === "Grader driver" && L.dos.person.hours === "12" && L.dos.person.daysOn === "7" && L.dos.person.daysOff === "7", JSON.stringify(L.dos.person));
  check(`[${vp}] 2: location, location code and activity comments carry across`, L.dos.location === "Lake 280" && L.dos.locationCode === "210" && L.dos.comments === "Operating grader", JSON.stringify([L.dos.location, L.dos.locationCode, L.dos.comments]));
  check(`[${vp}] 2: respirator answers go to the dosimeter and hearing protection back to the pump (both ways)`, L.dos.rpdAsked === "no" && L.pump.hpdAsked === "yes" && L.pump.hpd.model === "3M 1100" && L.pump.hpd.classRating === "Class 4", JSON.stringify([L.dos.rpdAsked, L.pump.hpdAsked, L.pump.hpd]));
  check(`[${vp}] 2: a value already on a sample is never overwritten (company kept on each)`, L.dos.person.company === "Leichhardt (contractor)" && L.pump.person.company === "Leichhardt", JSON.stringify([L.dos.person.company, L.pump.person.company]));
  /* (tStranger shares the person tag, so the older v46 / v48.7 rule still copies to it while it is not started; that rule is unchanged.
      The new both-ways layer must never treat it as the same person.) */
  check(`[${vp}] 2: a sample with a different person's name is never filled by the new linked layer`, L.str.person.last === "Stranger" && L.str.person.first === "Carl" && !(L.str.audit || []).some(a => a.action === "Filled from linked sample")
    && await page.evaluate(() => { const g = id => db.trains.find(t => t.id === id); return !v4824Linked.group(g("tDos")).includes(g("tStranger")) && !v4824Linked.group(g("tPump")).includes(g("tStranger")) && v4824Linked.group(g("tDos")).includes(g("tPump")); }), JSON.stringify(L.str.audit));
  check(`[${vp}] 2: each fill is audited on the receiving sample`, L.dos.audit.some(a => a.action === "Filled from linked sample" && /Last name/.test(a.to)) && L.pump.audit.some(a => a.action === "Filled from linked sample" && /Hearing protection/.test(a.to)));
  const typed = await page.evaluate(async () => {
    const t = db.trains.find(x => x.id === "tPump"); const d = db.trains.find(x => x.id === "tDos");
    d.comments = ""; d.commentAsked = ""; t.comments = "";
    openTrain("tPump"); await new Promise(r => setTimeout(r, 200));
    const box = document.getElementById("comments") || document.querySelector("textarea");
    if (!box) return "no box";
    box.focus(); box.value = "Gr"; box.dispatchEvent(new Event("input", { bubbles: true }));
    window.v4824Linked.run(false);
    return d.comments;
  });
  check(`[${vp}] 2: nothing is copied while a box is still being typed in`, typed === "" || typed === "no box", typed);
  const v487 = await page.evaluate(() => { const L = v4824Linked, src = db.trains.find(t => t.id === "tPump");
    const fresh = { id: "tFresh", eventId: "e1", status: "prepped", person: { first: "", last: "" }, rpd: {}, hpd: {}, audit: [] };
    const gotFresh = L.fill(fresh, src).length;                          /* not started: left to the v46 / v48.7 rules and their confirm */
    const run = { id: "tRun2", eventId: "e1", status: "running", startAt: new Date().toISOString(), person: { first: "", last: "" }, rpd: {}, hpd: {}, audit: [] };
    window.v486 && v486.fillChoice.set("tPump", false);                   /* Cancel ("this sample only") on the pump this session */
    const afterCancel = L.fill(run, src); window.v486 && v486.fillChoice.delete("tPump");
    return { gotFresh, personAfterCancel: !!run.person.last, other: afterCancel.length > 0, hasV486: !!window.v486 }; });
  check(`[${vp}] 2: a not-started sample is left to the v48.7 confirm; Cancel on a sample stops its name going anywhere`, v487.hasV486 && v487.gotFresh === 0 && !v487.personAfterCancel && v487.other, JSON.stringify(v487));

  /* ---- 3: hearing protection on an airborne personal sample ---- */
  await page.evaluate(() => { const a = document.activeElement; if (a) a.blur(); openTrain("tMine"); });
  await sleep(300); await dismiss(page, 600);
  check(`[${vp}] 3: airborne personal sample shows an optional Hearing protection box`, await page.evaluate(() => !!document.querySelector("#airHpd [data-yn='hpd']")));
  await page.evaluate(() => { openTrain("tStatic"); }); await sleep(200); await dismiss(page, 400);
  const noHpdStatic = await page.evaluate(() => !document.getElementById("airHpd"));
  await page.evaluate(() => { openTrain("tBlank"); }); await sleep(200); await dismiss(page, 400);
  check(`[${vp}] 3: not shown on static samples or field blanks`, noHpdStatic && await page.evaluate(() => !document.getElementById("airHpd")));
  check(`[${vp}] 3: hearing protection is optional on airborne samples (never needed to complete)`, await page.evaluate(() => {
    const t = Object.assign(JSON.parse(JSON.stringify(db.trains.find(x => x.id === "tPump"))), { hpdAsked: "", hpd: {}, rejectAsked: "no", equipAsked: "no", commentAsked: "no", endFlow: "2.0" });
    const u = Object.assign({}, t, { hpdAsked: "yes", hpd: { worn: "yes", model: "x" } });
    return followUpComplete(t) === followUpComplete(u);
  }));

  /* ---- 4: location ---- */
  const loc = await page.evaluate(() => { const g = id => db.trains.find(t => t.id === id); const n = window.v4819.needsLoc;
    return { running: n(g("tRun")), stopped: n(Object.assign({}, g("tRun"), { status: "ended", endAt: new Date().toISOString() })), staticPrep: n(g("tStatic")), blank: n(g("tBlank")) }; });
  check(`[${vp}] 4: a running personal sample with no location is not flagged yet`, loc.running === false, JSON.stringify(loc));
  check(`[${vp}] 4: once stopped, a missing location is flagged`, loc.stopped === true, JSON.stringify(loc));
  check(`[${vp}] 4: static samples are flagged before START; blanks never`, loc.staticPrep === true && loc.blank === false, JSON.stringify(loc));
  check(`[${vp}] 4: static still needs a location to START`, await page.evaluate(() => startGaps(db.trains.find(t => t.id === "tStatic")).includes("Location")));
  await page.evaluate(() => { openTrain("tRun"); }); await sleep(250); await dismiss(page, 400);
  check(`[${vp}] 4: no "Location missing" warning on a running personal sample`, await page.evaluate(() => !document.getElementById("g19LocMiss")));

  /* ---- 5: respirator ---- */
  const r5 = await page.evaluate(() => { const R = window.v4824Rpd, g = id => db.trains.find(t => t.id === id);
    return { later: R.rpdOutstanding(g("tLater")), passive: R.rpdOutstanding(g("tPassive")), staticEnded: R.rpdOutstanding(g("tStaticEnded")), blank: R.rpdOutstanding(g("tBlank")),
      noise: R.rpdOutstanding(g("tDos")), running: R.rpdOutstanding(g("tRun")), answered: R.rpdOutstanding(Object.assign({}, g("tLater"), { rpdAsked: "unknown" })),
      coc: R.gateReason(g("tLater"), "coc"), complete: R.gateReason(g("tLater"), "complete"), status: displayStatus(g("tLater")) }; });
  check(`[${vp}] 5: "Later" at STOP leaves the pumped sample outstanding (not complete)`, r5.later === true && r5.status !== "sample_complete", JSON.stringify(r5));
  check(`[${vp}] 5: passive badges need it too`, r5.passive === true, JSON.stringify(r5));
  check(`[${vp}] 5: blanks, static and noise samples never ask it; running samples are not flagged yet`, !r5.staticEnded && !r5.blank && !r5.noise && !r5.running, JSON.stringify(r5));
  check(`[${vp}] 5: answered (Unknown counts) clears it`, r5.answered === false, JSON.stringify(r5));
  check(`[${vp}] 5: Mark event complete is blocked; Create COC is not`, /Respirator question not answered/.test(r5.complete) && r5.coc === "", JSON.stringify(r5));
  /* the separate "Location missing" warning comes first when a stopped sample has no location (fix 4); give them one so the gate is what shows */
  await page.evaluate(() => { document.querySelectorAll(".g19-modal,.v483-modal").forEach(m => m.remove()); db.trains.filter(t => t.eventId === "e1" && !t.location).forEach(t => { t.location = "Shop"; }); openEvent("e1"); markEventUpload("e1"); }); await sleep(400);
  check(`[${vp}] 5: the Mark complete gate lists the sample with "Open (answer respirator)"`, await page.evaluate(() => { const m = document.querySelector('[data-v483="gate"]'); return !!m && /Respirator question not answered/.test(m.textContent) && /answer respirator/.test(m.textContent); }),
    await page.evaluate(() => [...document.querySelectorAll(".v483-modal,.modal,[role=dialog]")].map(m => m.textContent.slice(0, 300)).join(" || ") + " dialogs:" + JSON.stringify(window.__dlg || [])));
  await page.evaluate(() => { const m = document.querySelector('[data-v483="gate"]'); if (m) m.remove(); });

  /* ---- 6: SLM ---- */
  const s6 = await page.evaluate(() => { const S = ENVSS_NOISE.slm, g = id => db.trains.find(t => t.id === id);
    const a = S.slmRevive(g("tSlmVoid")), b = S.slmRevive(g("tSlmPhoto")), c = S.slmRevive(g("tSlmManVoid"));
    return { a, b, c, st: [g("tSlmVoid").status, g("tSlmPhoto").status, g("tSlmManVoid").status], aud: (g("tSlmVoid").audit || []).some(x => x.action === "Empty reading used again"),
      havDone: S.slmComplete(g("tHav")), havItems: S.slmItems(g("tHav")).map(x => x.key).join(","), noLaDone: S.slmComplete(g("tSlmNoLa")) }; });
  check(`[${vp}] 6: an auto-voided reading that has a value (S25 83.2 dB) comes back`, s6.a === true && s6.st[0] === "prepped" && s6.aud, JSON.stringify(s6));
  check(`[${vp}] 6: an auto-voided reading that has a photo (S37) comes back`, s6.b === true && s6.st[1] === "prepped", JSON.stringify(s6));
  check(`[${vp}] 6: a reading voided by a person with a reason stays voided`, s6.c === false && s6.st[2] === "not_used", JSON.stringify(s6));
  check(`[${vp}] 6: hand-arm vibration reading is complete with a(hv) m/s² and no LAeq`, s6.havDone === true && !/LAeq/.test(s6.havItems) && /slmHav/.test(s6.havItems), JSON.stringify(s6));
  check(`[${vp}] 6: a noise reading without LAeq is not complete`, s6.noLaDone === false, JSON.stringify(s6));
  page.dialogs.length = 0;
  await page.evaluate(() => { openEvent("e3"); openTrain("tSlmNoLa"); }); await sleep(400);
  const onPage = await page.evaluate(() => !!document.querySelector("#nzS [data-slm-next]"));
  await page.evaluate(() => { const b = document.querySelector("#nzS [data-slm-next]"); if (b) b.click(); }); await sleep(300);
  const s6b = await page.evaluate(() => ({ id: view.trainId, saved: !!(db.trains.find(t => t.id === "tSlmNoLa").noise.savedAt), aud: (db.trains.find(t => t.id === "tSlmNoLa").audit || []).filter(a => a.action === "Reading saved").length }));
  check(`[${vp}] 6: Save & next is blocked until LAeq is entered ("Reading saved" never written)`, onPage && s6b.id === "tSlmNoLa" && !s6b.saved && s6b.aud === 0 && page.dialogs.some(m => /Enter LAeq/.test(m)), JSON.stringify([onPage, s6b, page.dialogs]));
  await page.evaluate(() => { const b = document.querySelector("#nzS [data-slm-done]"); if (b) b.click(); }); await sleep(300);
  check(`[${vp}] 6: Done without LAeq leaves it unsaved and audited`, await page.evaluate(() => { const t = db.trains.find(x => x.id === "tSlmNoLa"); return !t.noise.savedAt && t.audit.some(a => a.action === "Left without LAeq"); }));
  await page.evaluate(() => { openTrain("tHav"); }); await sleep(300);
  check(`[${vp}] 6: the reading screen offers Hand-arm vibration with an a(hv) m/s² box (not Location)`, await page.evaluate(() => !!document.querySelector('#nzS [data-slm-scope="hav"].on') && !!document.getElementById("nzS-hav") && !document.getElementById("nzS-LAeq")));
  await page.evaluate(() => openTrain("tSlmNoLa")); await sleep(300);
  check(`[${vp}] 6: area / task readings still show the LAeq box and the new type chip`, await page.evaluate(() => !!document.getElementById("nzS-LAeq") && !!document.querySelector('#nzS [data-slm-scope="hav"]')));

  /* ---- 7: calibration ---- */
  const m7 = await page.evaluate(() => {
    const M = window.v46Merge, conflicts = [], theirs = [];
    const phone = { ref: "94.1", calOk: "yes", at: "2026-12-08T23:40:00.000Z", by: "Ben · Android", gps: "-32.06000, 115.75000 ±8 m" };
    const chrome = { ref: "", calOk: "", at: "2026-12-08T22:31:00.000Z", by: "Ben · Chromebook", gps: "no GPS fix" };
    const base = { id: "e9", noiseCal: {} };
    const local = { id: "e9", noiseCal: { "2026-12-09": { start: chrome } } }, server = { id: "e9", noiseCal: { "2026-12-09": { start: phone } } };
    const out = M.merge3(base, local, server, "", conflicts, theirs, new Set(), new Set());
    const s1 = out.noiseCal["2026-12-09"].start;
    const out2 = M.merge3(base, { id: "e9", noiseCal: { "2026-12-09": { start: Object.assign({}, phone, { calOk: "" }) } } }, { id: "e9", noiseCal: { "2026-12-09": { start: Object.assign({}, phone, { ref: "", gps: "no GPS fix", at: "2026-12-09T09:13:00.000Z" }) } } }, "", [], [], new Set(), new Set());
    const s2 = out2.noiseCal["2026-12-09"].start;
    return { s1, s2, theirs };
  });
  check(`[${vp}] 7: a sync clash keeps the calibration with a location fix (phone 7:40 am) over one without (Chromebook 6:31 am)`, m7.s1.gps.startsWith("-32.06") && m7.s1.ref === "94.1" && m7.s1.calOk === "yes" && m7.s1.at === "2026-12-08T23:40:00.000Z", JSON.stringify(m7));
  check(`[${vp}] 7: a sync clash never blanks a filled level or CAL OK tick`, m7.s2.ref === "94.1" && m7.s2.calOk === "yes", JSON.stringify(m7.s2));
  page.dialogs.length = 0;
  await page.evaluate(() => { openEvent("e3"); openTrain("tTomorrow"); }); await sleep(400); await dismiss(page, 500);
  const fut = await page.evaluate(() => {
    const box = document.querySelector('[data-nz-cal="start.calOk"]'), ref = document.querySelector('[data-nz-cal="start.ref"]');
    if (!box && !ref) return { none: true };
    if (ref) { ref.value = "94.0"; ref.dispatchEvent(new Event("input", { bubbles: true })); ref.dispatchEvent(new Event("change", { bubbles: true })); }
    if (box) { box.checked = true; box.dispatchEvent(new Event("change", { bubbles: true })); }
    const ev = db.events.find(e => e.id === "e3");
    return { stored: JSON.stringify((ev.noiseCal || {})), boxNow: box ? box.checked : null };
  });
  check(`[${vp}] 7: a calibration for tomorrow cannot be entered (nothing stored, warned)`, !fut.none && !/"start":\{[^}]*"ref":"94/.test(fut.stored) && !/calOk":"yes/.test(fut.stored) && page.dialogs.some(m => /Record the calibration on that day/.test(m)), JSON.stringify([fut, page.dialogs]));

  await page.screenshot({ path: `${OUT}/${vp}-end.png`, fullPage: false });
  check(`[${vp}] no page errors`, !page.errs.length, page.errs.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const pass = results.filter(r => r.ok).length;
console.log(`${pass}/${results.length} passed`);
process.exit(pass === results.length ? 0 : 1);
