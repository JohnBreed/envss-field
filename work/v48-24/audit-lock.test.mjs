/* v48.24 (1 Dec 2026 AWST, John t930u): audit log fixes + after-sampling questions locked until STOP.
   Usage: ROOT=<repo> OUT=<shots dir> node work/v48-24/audit-lock.test.mjs
   Made-up data only (no real names or contact details). Pixel 7 (Android) + Chromebook viewports; Supabase mocked in memory. */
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

/* ---------- static ---------- */
const html = fs.readFileSync(path.join(root, "field.html"), "utf8");
const sw = fs.readFileSync(path.join(root, "sw-field.js"), "utf8");
check("APP_VERSION / title / header are 48.24", /const APP_VERSION = "48\.24";/.test(html) && /<title>ENVSS Field v48\.24<\/title>/.test(html) && /id="appVersion">v48\.24</.test(html));
check("sw-field.js is v48.24 with cache envss-field-v48-24", /const VERSION = "48\.24";/.test(sw) && /const CACHE = "envss-field-v48-24";/.test(sw));
check("v40 diff flags after-sampling answers made before STOP", /window\.envssPreStop\(r, k\)\) \{ e\.preStop = true;/.test(html));
check("startedBy / stoppedBy are not diffed as user edits", /"startedBy", "stoppedBy", "audit"/.test(html));
check("no contact details added in the v48.24 block", !/@envss\.com\.au|9355 4010/.test(html.slice(html.indexOf("===== v48.24"), html.indexOf("coc-send.js?v=48.24"))));

const { server, base: url } = await serve();
const browser = await launch();
const iso = m => new Date(Date.now() - m * 60000).toISOString();

async function dismiss(page, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const hit = await page.evaluate(() => {
      const b = document.querySelector("#g19Yes, #v46Yes, #v488No, #cgNo");
      if (b) { b.click(); return true; }
      const got = [...document.querySelectorAll(".v483-modal button, .cg-modal button, .g19-modal button")].find(x => /Got it|Later|OK|Start anyway|Carry on/i.test(x.textContent));
      if (got) { got.click(); return true; }
      return false;
    });
    await sleep(hit ? 250 : 150);
  }
}

for (const vp of ["pixel7", "chromebook"]) {
  const L = s => vp + ": " + s;
  const store = {};
  const ctx = await browser.createBrowserContext();
  try { await ctx.overridePermissions(url, ["geolocation"]); } catch (e) {}
  const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", d => d.accept());
  await page.setViewport(VIEWPORTS[vp].viewport);
  await page.setUserAgent(VIEWPORTS[vp].ua);
  try { await page.setGeolocation({ latitude: -26.2227, longitude: 118.6823, accuracy: 12 }); } catch (e) {}
  await page.setRequestInterception(true); mockSupabase(page, store, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);

  const ver = await page.evaluate(() => ({ app: APP_VERSION, title: document.title, head: (document.getElementById("appVersion") || {}).textContent, v: !!window.v4824 }));
  check(L("running v48.24 with the v48.24 layer"), ver.app === "48.24" && ver.title === "ENVSS Field v48.24" && ver.head === "v48.24" && ver.v, JSON.stringify(ver));

  /* seed: one hygiene event, made-up workers */
  await page.evaluate((TODAY, iso5h, iso4h, iso3h) => {
    db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: "no", multiDay: true, audit: [], noiseCal: {} }];
    db.catalogs.contaminants = [
      { id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" },
      { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }
    ];
    const P = (first) => ({ first, last: "Tester", occupation: "Fitter", company: "Test Co", hours: "12", daysOn: "14", daysOff: "14" });
    const base = (id, n, extra) => Object.assign({ id, eventId: "e1", trainKind: "airborne_personal", mode: "personal", sampleNo: n, pouch: String(n), contaminantId: "INH",
      analyses: [{ code: "INH", name: "Inhalable dust" }], pumpSerial: "P" + n, headId: "IESS" + n, mediaId: "C" + n, startFlow: "2.0", endFlow: "", rotameter: "R-01",
      shiftDate: TODAY, shiftKind: "day", location: "Workshop", person: P("Wkr" + n), rpd: {}, hpd: {}, v44Equip: true, status: "prepped", audit: [{ at: iso5h, action: "Created", detail: "airborne_personal" }] }, extra || {});
    db.trains = [
      /* running sample with a prefilled answer from an older version (no preStop marker) */
      base("t1", 31, { status: "running", startAt: iso4h, personTag: "ptA", equipAsked: "no", audit: [{ at: iso5h, action: "Created" },
        { at: iso4h, who: "Made Up <tech@example.test> · Android", action: "START pressed", detail: "" },
        { at: iso3h, who: "Made Up <tech@example.test> · Mac", action: "Changed ENVSS equipment damaged?", field: "equipAsked", from: "", to: "no", detail: "(empty) → no" }] }),
      base("t2", 32),                                                     /* prepped: START from its own screen */
      base("t3", 33, { trainKind: "airborne_passive", status: "running", startAt: iso4h, pumpSerial: "", headId: "", startFlow: "", badgeId: "B33" }),
      Object.assign(base("b1", 0), { trainKind: "blank", person: {}, pumpSerial: "", startFlow: "" }),
      Object.assign(base("n1", 13), { trainKind: "noise_personal", contaminantId: "NOISE", analyses: [], dosimeterSerial: "D13", personTag: "ptA", headId: "", mediaId: "", pumpSerial: "", startFlow: "", rotameter: "", fieldCalibrator: "FC-1" })
    ];
    persist(); openEvent("e1");
  }, TODAY, iso(300), iso(240), iso(180));
  await sleep(500);

  /* 1. running sample: after-sampling questions are locked with a note */
  await page.evaluate(() => openTrain("t1")); await sleep(600);
  /* the v48.20 linked-start offer for the same worker's prepped noise sample: Not now (tested through code in step 4) */
  await page.evaluate(() => { const n = document.getElementById("v4820LateNo"); if (n) n.click(); }); await sleep(300);
  const lock = await page.evaluate(() => {
    const sel = ['[data-yn="reject"]', '[data-yn="equip"]', '[data-yn="comment"]', '[data-yn="rpd"]'];
    const st = sel.map(s => [...document.querySelectorAll("#app " + s)].map(b => b.disabled));
    const notes = [...document.querySelectorAll("#app .pa24-note")].map(n => n.textContent);
    const preStart = document.querySelector("#app #pumpSerial, #app [id=pumpSerial]");
    return { st, notes, hasCard: !!document.getElementById("ss24Card"), card: (document.getElementById("ss24Card") || {}).innerText || "" };
  });
  check(L("running sample: Sample rejected / equipment damaged / comments / respirator worn are disabled"),
    lock.st.length === 4 && lock.st.every(g => g.length >= 2 && g.every(Boolean)), JSON.stringify(lock.st));
  check(L("running sample: 'Answer after the sample is stopped' shown, and the prefilled answer is called out"),
    lock.notes.filter(n => /Answer after the sample is stopped/.test(n)).length >= 4 && lock.notes.some(n => /already answered before STOP/.test(n)), JSON.stringify(lock.notes));
  check(L("Start / stop record shows the START from the phone (older line: device from the who text)"),
    lock.hasCard && /START/.test(lock.card) && /Android/.test(lock.card) && /phone/.test(lock.card) && /STOP\s*not yet/.test(lock.card), lock.card);
  await page.evaluate(() => { const c = document.getElementById("ss24Card"); if (c) c.scrollIntoView({ block: "start" }); }); await sleep(200);
  await page.screenshot({ path: path.join(OUT, vp + "-1-running-locked-start-record.png") });
  await page.evaluate(() => { const b = document.querySelector('#app [data-yn="reject"]'); if (b) b.scrollIntoView({ block: "center" }); }); await sleep(200);
  await page.screenshot({ path: path.join(OUT, vp + "-2-running-questions-locked.png") });

  /* a click on a locked chip changes nothing; nothing saved is cleared */
  await page.evaluate(() => { const b = document.querySelector('#app [data-yn="comment"][data-val="no"]'); if (b) { b.disabled = false; b.click(); } });
  await sleep(300);
  const after = await page.evaluate(() => { const t = db.trains.find(x => x.id === "t1"); return { c: t.commentAsked || "", e: t.equipAsked }; });
  check(L("click on a locked chip is ignored; the prefilled 'equipment damaged = No' is kept"), after.c === "" && after.e === "no", JSON.stringify(after));

  /* the older prefilled line is flagged 'answered before STOP' on screen */
  await page.evaluate(() => { const h = document.getElementById("auditToggle"); if (h) h.click(); }); await sleep(250);
  const au = await page.evaluate(() => ({ pre: document.querySelectorAll("#auditBox .au-row-pre").length, chips: [...document.querySelectorAll("#auditBox [data-au24f]")].map(b => b.textContent) }));
  check(L("audit list flags the old prefilled answer and offers All / START · STOP / Answered before STOP"),
    au.pre >= 1 && au.chips.length === 3 && /Answered before STOP \(1\)/.test(au.chips[2]), JSON.stringify(au));

  /* a change made through code while running is flagged on the new line (write-time marker) */
  const flagged = await page.evaluate(() => { const t = db.trains.find(x => x.id === "t1"); t.rpdAsked = "no"; save(); const a = t.audit.filter(x => x.field === "rpdAsked").slice(-1)[0]; return a ? { pre: a.preStop, d: a.detail } : null; });
  check(L("an after-sampling answer saved while running gets preStop: true and 'answered before STOP'"), flagged && flagged.pre === true && /answered before STOP/.test(flagged.d), JSON.stringify(flagged));

  /* 2. passive badge (running) is locked too; field blank shows no questions and no errors */
  await page.evaluate(() => openTrain("t3")); await sleep(500);
  const pas = await page.evaluate(() => ({ any: document.querySelectorAll('#app [data-yn="equip"]').length, dis: [...document.querySelectorAll('#app [data-yn="equip"], #app [data-yn="rpd"]')].every(b => b.disabled) }));
  check(L("running passive badge: questions locked"), pas.any > 0 && pas.dis, JSON.stringify(pas));
  await page.evaluate(() => openTrain("b1")); await sleep(500);
  const blk = await page.evaluate(() => ({ locked: document.querySelectorAll("#app .pa24-lock").length, notes: document.querySelectorAll("#app .pa24-note").length, applies: v4824.lockApplies(db.trains.find(x => x.id === "b1")) }));
  check(L("field blank: nothing locked, no note"), blk.locked === 0 && blk.notes === 0 && blk.applies === false, JSON.stringify(blk));
  const slm = await page.evaluate(() => v4824.lockApplies({ id: "x", trainKind: "noise_static", noise: { slm23: true } }));
  check(L("SLM reading is never locked (v48.23 has no such questions)"), slm === false);

  /* 3. START from the sample's own screen: device stamp + startedBy + phone / laptop */
  await page.evaluate(() => openTrain("t2")); await sleep(500);
  const gaps = await page.evaluate(() => { try { return startGaps(db.trains.find(x => x.id === "t2")); } catch (e) { return ["err " + e.message]; } });
  await page.evaluate(() => { const b = document.getElementById("btnStart"); if (b) b.scrollIntoView({ block: "center" }); });
  await page.evaluate(() => { const b = document.getElementById("btnStart"); if (b) b.click(); });
  await dismiss(page, 2500);
  /* 'Also start' (same worker) may show; say No so only t2 starts here */
  await page.evaluate(() => { const n = document.querySelector("#v4820AlsoNo, .v4820-modal .btn.ghost"); if (n) n.click(); });
  await sleep(1200);
  const st = await page.evaluate(() => { const t = db.trains.find(x => x.id === "t2"); const a = (t.audit || []).filter(x => x.action === "START pressed").slice(-1)[0]; return { status: t.status, a, by: t.startedBy, card: (document.getElementById("ss24Card") || {}).innerText || "" }; });
  const wantPhone = vp === "pixel7";
  check(L("START line carries login, device, app version and phone / laptop"),
    st.a && st.a.login === "field.test@envss.com.au" && st.a.v === "48.24" && st.a.mob === wantPhone && (wantPhone ? /Android 14/.test(st.a.dv) : /ChromeOS/.test(st.a.dv)), JSON.stringify({ gaps, st }));
  check(L("sample keeps startedBy (who / login / device / version / pressed)"), st.by && st.by.how === "pressed" && st.by.v === "48.24" && st.by.mobile === wantPhone, JSON.stringify(st.by));
  check(L("Start / stop record says " + (wantPhone ? "phone" : "laptop / desktop")), new RegExp(wantPhone ? "phone" : "laptop / desktop").test(st.card), st.card);
  await page.evaluate(() => { const c = document.getElementById("ss24Card"); if (c) c.scrollIntoView({ block: "start" }); }); await sleep(200);
  await page.screenshot({ path: path.join(OUT, vp + "-3-start-record-after-start.png") });

  /* 4. linked start from another sample's screen: field lines + event line + snapshot refreshed */
  const linked = await page.evaluate(() => {
    const src = db.trains.find(x => x.id === "t1"), x = db.trains.find(y => y.id === "n1");
    openTrain("t1");
    x.startAt = src.startAt; x.status = "running";
    audit(x, "START (linked)", "same start time as " + displayNo(src) + " · linked start, not a manual entry");
    save();
    const ev = eventById("e1");
    const evLine = (ev.audit || []).filter(a => a.sample === "n1" && /START \(linked\)/.test(a.action)).slice(-1)[0];
    const fieldLines = x.audit.filter(a => a.field === "startAt" || a.field === "status").map(a => a.action);
    const stampLine = x.audit.filter(a => a.action === "START (linked)").slice(-1)[0];
    return { evLine, fieldLines, stamp: stampLine && stampLine.dv, by: x.startedBy && x.startedBy.how, n: x.audit.length };
  });
  check(L("linked start writes Changed Start time / Changed Status on the linked sample"), linked.fieldLines.includes("Changed Start time") && linked.fieldLines.includes("Changed Status"), JSON.stringify(linked));
  check(L("linked start is in the event audit log (was missing for Noise 13 / 14 / 15 on 0019389-001)"), !!linked.evLine && /Started/.test(linked.evLine.detail), JSON.stringify(linked.evLine));
  check(L("linked start stamped (device) and startedBy.how = linked"), !!linked.stamp && linked.by === "linked", JSON.stringify(linked));
  await page.evaluate(() => openTrain("n1")); await sleep(500);
  const reopen = await page.evaluate(n => { const x = db.trains.find(y => y.id === "n1"); return { n: x.audit.length, relog: x.audit.slice(n).filter(a => a.field === "startAt" || a.field === "status").length }; }, linked.n);
  check(L("opening the linked sample later does not re-log the start under the opener's name"), reopen.relog === 0, JSON.stringify(reopen));

  /* 5. stop t1 -> unlocked; the earlier answers are called out; a new answer after STOP is not flagged; event line keeps 'Sample rejected? No' */
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "t1"); t.endAt = new Date().toISOString(); t.endFlow = "2.0"; t.status = "ended"; save(); openTrain("t1"); });
  await sleep(600);
  const un = await page.evaluate(() => ({ dis: [...document.querySelectorAll('#app [data-yn="reject"], #app [data-yn="comment"]')].some(b => b.disabled), chk: (document.querySelector("#app .pa24-chk") || {}).textContent || "" }));
  check(L("stopped sample: questions unlocked, with a 'check the answers entered before STOP' notice"), !un.dis && /entered before STOP/.test(un.chk), JSON.stringify(un));
  await page.evaluate(() => { const b = document.querySelector('#app [data-yn="reject"][data-val="no"]'); if (b) b.scrollIntoView({ block: "center" }); }); await sleep(150);
  await page.screenshot({ path: path.join(OUT, vp + "-4-stopped-unlocked-check-notice.png") });
  await page.click('#app [data-yn="reject"][data-val="no"]'); await sleep(500);
  const rej = await page.evaluate(() => { const t = db.trains.find(x => x.id === "t1"); const a = t.audit.filter(x => x.field === "rejectAsked").slice(-1)[0]; const ev = eventById("e1"); const e = (ev.audit || []).filter(x => x.sample === "t1").slice(-1)[0]; return { val: t.rejectAsked, pre: a && a.preStop, ev: e && e.detail }; });
  check(L("answer after STOP is saved and not flagged"), rej.val === "no" && !rej.pre, JSON.stringify(rej));
  check(L("event audit line now includes 'Sample rejected? No'"), /Sample rejected\? No/.test(rej.ev || ""), JSON.stringify(rej));

  /* 6. event audit log: START / STOP filter finds the starts under newer lines */
  await page.evaluate(() => { const ev = eventById("e1"); for (let i = 0; i < 70; i++) ev.audit.push({ at: new Date().toISOString(), who: "Made Up · Mac", action: "Sample 31: changed", field: "sample", sample: "t1", detail: "Sex" }); save(); openEvent("e1"); });
  await sleep(600);
  const evf = await page.evaluate(() => {
    const d = document.getElementById("evAudit"); if (!d) return null; d.open = true;
    const b = d.querySelector('[data-au24f="ss"]'); if (b) b.click();
    const rows = [...d.querySelectorAll(".au-row .au-act")].map(x => x.textContent);
    return { rows: rows.length, allStart: rows.length > 0 && rows.every(r => /START|STOP/.test(r)) };
  });
  check(L("event audit log: START / STOP filter shows only start / stop lines"), evf && evf.allStart, JSON.stringify(evf));
  await page.evaluate(() => { const d = document.getElementById("evAudit"); if (d) d.scrollIntoView({ block: "start" }); }); await sleep(200);
  await page.screenshot({ path: path.join(OUT, vp + "-5-event-audit-start-stop-filter.png") });

  /* 7. trimmed record (v48.20) offers Load the full log; Supabase has the full trail */
  await page.evaluate(() => {
    const t = db.trains.find(x => x.id === "t2");
    window.__fullAudit = t.audit.slice();
    t.audit = t.audit.slice(-3);
    window.envssAuditStripped.add("trains:t2");
  });
  store.envss_trains = store.envss_trains || new Map();
  const fullAudit = await page.evaluate(() => window.__fullAudit);
  store.envss_trains.set("t2", { id: "t2", payload: { id: "t2", audit: fullAudit } });
  await page.evaluate(() => openTrain("t2")); await sleep(500);
  await page.evaluate(() => { const h = document.getElementById("auditToggle"); if (h) h.click(); }); await sleep(200);
  const before = await page.evaluate(() => ({ btn: !!document.querySelector("[data-au24full]"), rows: document.querySelectorAll("#auditBox .au-row").length }));
  await page.evaluate(() => { const b = document.querySelector("[data-au24full]"); if (b) b.click(); }); await sleep(1200);
  const afterFull = await page.evaluate(() => ({ rows: document.querySelectorAll("#auditBox .au-row").length, kept: db.trains.find(x => x.id === "t2").audit.length }));
  check(L("trimmed record: 'Load the full log' shows the full trail (display only, record unchanged)"), before.btn && afterFull.rows > before.rows && afterFull.kept === 3, JSON.stringify({ before, afterFull, n: fullAudit.length }));
  await page.evaluate(() => window.envssAuditStripped.delete("trains:t2"));

  /* 8. noise calibration event lines are named */
  const cal = await page.evaluate(TODAY => { openEvent("e1"); const ev = eventById("e1"); ev.noiseCal = { [TODAY]: { start: { calOk: "yes", ref: "94.0" } } }; save(); return (ev.audit || []).filter(a => /Noise calibration/.test(a.action || "")).map(a => a.action); }, TODAY);
  check(L("noise calibration event lines read 'Noise calibration <day> start: …'"), cal.length >= 1 && cal.every(a => /Noise calibration \d{4}-\d{2}-\d{2} start: /.test(a)), JSON.stringify(cal));

  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const fails = results.filter(r => !r.ok).length;
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "test-results.json"), JSON.stringify({ at: new Date().toISOString(), pass: results.length - fails, fail: fails, results }, null, 1));
console.log(`\n${results.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
