/* Grey out Mark event complete once the event is already complete (John t1054u, 6 Dec 2026).
   Hygiene, AFM, fit-test and vent events. No data/SQL changes.
   Usage: ROOT=<worktree> node work/mark-complete-grey/complete-btn.test.mjs [pixel7|chromebook]
          SHOTS=<dir> writes screenshots. BEFORE=1 only takes screenshots of the current (unfixed) button. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700) : ""));
}
const BEFORE = !!process.env.BEFORE;
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const NOW = new Date().toISOString();
const E406 = "e8jj1syj";
const COMPLETE_AT = "2026-11-27T07:10:07.634Z"; /* 15:10 AWST on 27 Nov */

function extraEvents() {
  const p = FX.projects[0];
  const pid = p.id;
  const signed = {
    id: "rFit1", eventId: "eFitDone", firstName: "Ann", lastName: "Tester", company: "Acme",
    model: "3M Aura 9322A+", protocol: "OSHA FAST-FILTERING FACE", overall: "PASS", passLevel: "100",
    signedAt: "2026-12-01T02:00:00.000Z", testDate: "2026-12-01"
  };
  return {
    events: [
      { id: "eOpen", projectId: pid, code: "0019406-OPEN", type: "hygiene", date: "2026-12-06",
        stage: "planned", uploadReady: false, audit: [], operators: [], multiDay: false },
      { id: "eNoAudit", projectId: pid, code: "0019406-NA", type: "hygiene", date: "2026-12-06",
        stage: "planned", uploadReady: true, audit: [], operators: [], multiDay: false },
      { id: "eAfm", projectId: pid, code: "ENVSS-HYG-AFM-0019406-001-20261206", type: "fibre",
        date: "2026-12-06", stage: "planned", uploadReady: true, protocol: "background",
        audit: [{ at: "2026-12-02T04:00:00.000Z", who: "V46 Test", action: "Marked event complete", field: "event", detail: "All samples complete" }],
        operators: [], multiDay: false },
      { id: "eFitDone", projectId: pid, code: "0019406-RFT-001", type: "fit", date: "2026-12-01",
        stage: "planned", uploadReady: true,
        audit: [{ at: "2026-12-01T06:30:00.000Z", who: "V46 Test", action: "Marked event complete", field: "event", detail: "All fit-test reports signed" }],
        operators: [], multiDay: false },
      { id: "eFitOpen", projectId: pid, code: "0019406-RFT-002", type: "fit", date: "2026-12-01",
        stage: "planned", uploadReady: false, audit: [], operators: [], multiDay: false },
      { id: "eVent", projectId: pid, code: "0019406-VENT-001", type: "hygiene", podioEventKind: "vent",
        podioAppId: "30888385", date: "2026-12-06", stage: "planned", uploadReady: true,
        audit: [{ at: "2026-12-03T02:15:00.000Z", who: "V46 Test", action: "Marked event complete", field: "event", detail: "1 vent measurement complete" }],
        operators: [], multiDay: false }
    ],
    trains: [
      { id: "tOpen", eventId: "eOpen", trainKind: "airborne_personal", mode: "personal", sampleNo: 1, pouch: "1",
        contaminantId: "INH", status: "prepped", startAt: "", endAt: "", audit: [], person: { first: "Sam", last: "Open" } },
      { id: "tNoAudit", eventId: "eNoAudit", trainKind: "airborne_personal", mode: "personal", sampleNo: 1, pouch: "1",
        contaminantId: "INH", status: "ended", startAt: "2026-12-06T00:00:00.000Z", endAt: "2026-12-06T06:00:00.000Z",
        startFlow: "2.0", endFlow: "2.0", pumpSerial: "77001", headId: "IESS-1", mediaId: "C-1",
        rotameter: "3338", shiftDate: "2026-12-06", shiftKind: "day", location: "Bay",
        person: { first: "Sam", last: "Done", occupation: "Baker", company: "Tip Top", hours: "8", daysOn: "5", daysOff: "2", sex: "male", sexSet: true, dob: "1985-03-04" },
        rpd: { worn: "no" }, audit: [] },
      { id: "tAfm", eventId: "eAfm", trainKind: "fibre", mode: "static", sampleNo: 1, pouch: "1",
        status: "ended", startAt: "2026-12-06T00:00:00.000Z", endAt: "2026-12-06T06:00:00.000Z",
        startFlow: "2.0", endFlow: "2.0", location: "Boundary", audit: [] },
      { id: "tVent", eventId: "eVent", trainKind: "vent", mode: "vent", sampleNo: 1, pouch: "1",
        status: "ended", vent: { unit: "FC-1", location: "Lab", type: "fume", readings: ["0.6", "0.7"] }, audit: [] }
    ],
    fitReports: [signed]
  };
}

function store() {
  const extra = extraEvents();
  const events = FX.events.concat(extra.events);
  const trains = FX.trains.concat(extra.trains);
  return {
    envss_projects: new Map(FX.projects.map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }])),
    envss_events: new Map(events.map(e => [e.id, { id: e.id, project_id: e.projectId, payload: e, updated_at: NOW }])),
    envss_trains: new Map(trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(),
    envss_fit_reports: new Map(extra.fitReports.map(r => [r.id, { id: r.id, event_id: r.eventId, payload: r, updated_at: NOW }])),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map()
  };
}

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
const shot = async (page, n, vp) => { if (SHOTS) await page.screenshot({ path: SHOTS + "/" + n + "-" + vp + ".png", fullPage: false }); };

function btnSel(kind) {
  if (kind === "fit") return "#fitMarkComplete";
  return "#btnMarkComplete, button[onclick*=\"markEventUpload\"], button";
}

async function open(vp) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.on("dialog", async d => { page.dialogs.push(d.message()); await d.dismiss().catch(() => d.accept().catch(() => {})); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  mockSupabase(page, store(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(2000);
  const extra = extraEvents();
  await page.evaluate(d => {
    try { window.pullActivity = async function () {}; } catch (e) {}
    (d.events || []).forEach(e => { if (!db.events.some(x => x.id === e.id)) db.events.push(e); });
    (d.trains || []).forEach(t => { if (!db.trains.some(x => x.id === t.id)) db.trains.push(t); });
    db.fitReports = db.fitReports || [];
    (d.fitReports || []).forEach(r => { if (!db.fitReports.some(x => x.id === r.id)) db.fitReports.push(r); });
    if (typeof persist === "function") persist();
  }, extra);
  await sleep(200);
  return { page, ctx };
}

async function readMarkBtn(page, evId) {
  await page.evaluate(id => openEvent(id), evId);
  await sleep(400);
  return page.evaluate(() => {
    const ev = eventById(view.eventId);
    const nodes = [...document.querySelectorAll("button")].filter(b => /mark event complete|event completed/i.test(b.textContent || ""));
    const b = document.getElementById("btnMarkComplete") || document.getElementById("fitMarkComplete") || nodes[0] || null;
    if (!b) return { found: false, evReady: !!(ev && ev.uploadReady), stage: ev && typeof deriveEventStage === "function" ? deriveEventStage(ev) : "" };
    const cs = getComputedStyle(b);
    return {
      found: true,
      id: b.id || "",
      text: (b.textContent || "").replace(/\s+/g, " ").trim(),
      disabled: !!b.disabled,
      aria: b.getAttribute("aria-disabled"),
      onclick: b.getAttribute("onclick") || "",
      bg: cs.backgroundColor,
      color: cs.color,
      evReady: !!(ev && ev.uploadReady),
      stage: ev && typeof deriveEventStage === "function" ? deriveEventStage(ev) : "",
      labelFn: typeof eventCompletedButtonLabel === "function" ? eventCompletedButtonLabel(ev) : null
    };
  });
}

function isGrey(bg) {
  const m = String(bg || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map(Number);
  /* live disabled style is #3A4258; reject the bright green #3DBE8B */
  return g < 140 && r < 140 && b < 160 && !(g > r + 40);
}

for (const vp of vps) {
  const { page, ctx } = await open(vp);
  const L = s => vp + ": " + s;

  /* --- 0019406-001, the event in John's screenshot --- */
  const done = await readMarkBtn(page, E406);
  await page.evaluate(() => { const b = document.getElementById("btnMarkComplete") || document.getElementById("fitMarkComplete") || [...document.querySelectorAll("button")].find(x => /mark event complete|event completed/i.test(x.textContent || "")); if (b) b.scrollIntoView({ block: "center", behavior: "instant" }); });
  await sleep(150);
  await shot(page, "event-0019406", vp);

  if (BEFORE) {
    check(L("BEFORE 0019406 button is still the active Mark event complete control"), done.found && /Mark event complete/i.test(done.text) && !done.disabled, done);
  } else {
    check(L("0019406 button found"), done.found, done);
    check(L("0019406 badge stage is Event complete (upload_ready)"), done.stage === "upload_ready", done);
    check(L("0019406 button is disabled"), done.disabled === true, done);
    check(L("0019406 button text is Event completed 27 Nov"), done.text === "Event completed 27 Nov", done);
    check(L("0019406 button looks grey, not bright green"), isGrey(done.bg), done);
    check(L("0019406 button has no markEventUpload onclick"), !/markEventUpload/.test(done.onclick), done);

    const auditBefore = await page.evaluate(id => ((eventById(id).audit || []).length), E406);
    page.dialogs.length = 0;
    await page.evaluate(() => {
      const b = document.getElementById("btnMarkComplete") || [...document.querySelectorAll("button")].find(x => /event completed/i.test(x.textContent || ""));
      if (b) { b.click(); if (typeof markEventUpload === "function") markEventUpload(view.eventId); }
    });
    await sleep(300);
    const auditAfter = await page.evaluate(id => ((eventById(id).audit || []).length), E406);
    check(L("0019406: clicking or calling markEventUpload does not add another audit or a dialog"), auditAfter === auditBefore && page.dialogs.length === 0, { auditBefore, auditAfter, dialogs: page.dialogs });
  }

  /* --- still-open hygiene event --- */
  const openBtn = await readMarkBtn(page, "eOpen");
  await page.evaluate(() => { const b = document.getElementById("btnMarkComplete") || [...document.querySelectorAll("button")].find(x => /mark event complete|event completed/i.test(x.textContent || "")); if (b) b.scrollIntoView({ block: "center", behavior: "instant" }); });
  await sleep(150);
  await shot(page, "event-open", vp);
  if (!BEFORE) {
    check(L("open event button stays enabled and says Mark event complete"), openBtn.found && openBtn.text === "Mark event complete" && openBtn.disabled === false, openBtn);
    check(L("open event button is not greyed"), !isGrey(openBtn.bg), openBtn);
  }

  /* --- complete, no audit date --- */
  const noAudit = await readMarkBtn(page, "eNoAudit");
  await shot(page, "event-no-audit", vp);
  if (!BEFORE) {
    check(L("complete event with no audit date says Event completed (no date)"), noAudit.found && noAudit.disabled && noAudit.text === "Event completed", noAudit);
  }

  /* --- AFM --- */
  const afm = await readMarkBtn(page, "eAfm");
  await page.evaluate(() => { const b = document.getElementById("btnMarkComplete") || [...document.querySelectorAll("button")].find(x => /mark event complete|event completed/i.test(x.textContent || "")); if (b) b.scrollIntoView({ block: "center", behavior: "instant" }); });
  await sleep(150);
  await shot(page, "event-afm", vp);
  if (!BEFORE) {
    check(L("AFM complete button is disabled and says Event completed 2 Dec"), afm.found && afm.disabled && afm.text === "Event completed 2 Dec", afm);
  }

  /* --- fit test complete --- */
  const fit = await readMarkBtn(page, "eFitDone");
  await page.evaluate(() => { const b = document.getElementById("fitMarkComplete") || [...document.querySelectorAll("button")].find(x => /mark event complete|event completed/i.test(x.textContent || "")); if (b) b.scrollIntoView({ block: "center", behavior: "instant" }); });
  await sleep(150);
  await shot(page, "event-fit", vp);
  if (!BEFORE) {
    check(L("fit-test complete button (#fitMarkComplete) is disabled and says Event completed 1 Dec"), fit.found && fit.id === "fitMarkComplete" && fit.disabled && fit.text === "Event completed 1 Dec", fit);
  }

  /* --- fit test still open --- */
  const fitOpen = await readMarkBtn(page, "eFitOpen");
  if (!BEFORE) {
    check(L("open fit-test button stays enabled and says Mark event complete"), fitOpen.found && fitOpen.text === "Mark event complete" && fitOpen.disabled === false, fitOpen);
  }

  /* --- vent --- */
  const vent = await readMarkBtn(page, "eVent");
  await page.evaluate(() => { const b = document.getElementById("btnMarkComplete") || [...document.querySelectorAll("button")].find(x => /mark event complete|event completed/i.test(x.textContent || "")); if (b) b.scrollIntoView({ block: "center", behavior: "instant" }); });
  await sleep(150);
  await shot(page, "event-vent", vp);
  if (!BEFORE) {
    check(L("vent complete button is disabled and says Event completed 3 Dec"), vent.found && vent.disabled && vent.text === "Event completed 3 Dec", vent);
  }

  /* --- ☰ menu still has no reopen, existing items remain --- */
  if (!BEFORE) {
    await page.evaluate(id => openEvent(id), E406);
    await sleep(300);
    const menu = await page.evaluate(() => {
      const btn = document.getElementById("btnMenu") || document.getElementById("btnEventMenu");
      if (btn) btn.click();
      const items = [...document.querySelectorAll("#eventMenu button, #cocMenu button, .menu button")].map(b => (b.textContent || "").trim());
      return { items, hasReopen: items.some(t => /reopen|undo complete|mark incomplete|unmark/i.test(t)) };
    });
    check(L("event ☰ menu has no reopen/undo-complete item"), menu.hasReopen === false, menu);
    check(L("event ☰ menu still has Export or Create COC / Print"), menu.items.some(t => /Export|Print|Create COC|Delete event/i.test(t)), menu);
  }

  /* --- helper date formatting (AWST, not the box clock) --- */
  if (!BEFORE) {
    const days = await page.evaluate(() => {
      if (typeof eventCompletedDay !== "function") return null;
      return {
        a: eventCompletedDay("2026-11-27T07:10:07.634Z"),
        b: eventCompletedDay("2026-11-26T16:00:00.000Z"),
        c: eventCompletedDay("2026-11-26T15:59:00.000Z"),
        d: eventCompletedDay("")
      };
    });
    check(L("eventCompletedDay uses AWST (27 Nov 07:10Z -> 27 Nov)"), days && days.a === "27 Nov", days);
    check(L("eventCompletedDay rolls 26 Nov 16:00Z to 27 Nov AWST"), days && days.b === "27 Nov", days);
    check(L("eventCompletedDay keeps 26 Nov 15:59Z as 26 Nov AWST"), days && days.c === "26 Nov", days);
    check(L("eventCompletedDay returns empty string for a missing stamp"), days && days.d === "", days);
    check(L("no page errors"), page.errs.length === 0, page.errs);
  }

  await ctx.close().catch(() => {});
}

await browser.close();
server.close();
const fails = results.filter(r => !r.ok).length;
if (!BEFORE) fs.writeFileSync(path.join(HERE, "test-results-" + (process.argv[2] || "all") + ".json"), JSON.stringify({ when: NOW, fails, results }, null, 1));
console.log(BEFORE ? "before shots done (" + results.length + " checks)" : fails ? fails + " FAILED of " + results.length : "ALL PASS (" + results.length + ")");
process.exit(fails ? 1 : 0);
