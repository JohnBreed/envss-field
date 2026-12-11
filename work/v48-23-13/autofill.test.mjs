/* v48.23.13 (John 11:18 AWST): unused / not deployed samples auto-fill follow-up answers (blanks only, audited).
   Usage: ROOT=<tree> node work/v48-23-13/autofill.test.mjs [pixel7|chromebook]   (Supabase mocked) */
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
import fs from "fs"; import path from "path";
import { S10, S28, S1, BL, EVENT } from "./fixture.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const results = [];
const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + "  " + n + (d != null && !ok ? " — " + JSON.stringify(d).slice(0, 600) : "")); };
const NOW = new Date().toISOString(); const clone = o => JSON.parse(JSON.stringify(o));
const NU = Object.assign(clone(S1), { id: "tNU", sampleNo: 12, pouch: "12", status: "not_used", notUsedReason: "Spare: prepped but not deployed", startAt: "", endAt: "", endFlow: "", rejectAsked: undefined, equipAsked: undefined, commentAsked: undefined, rpdAsked: undefined, rotameter: "", comments: "" });
const FAULTREJ = Object.assign(clone(S10), { id: "tPF", sampleNo: 14, pouch: "14", rejectCode: "pump_fault" });
const PART = Object.assign(clone(S10), { id: "tPART", sampleNo: 16, pouch: "16", equipAsked: "yes", equipNote: "Pump clip broken", rotameter: "2520A4" });
function data() {
  const pid = FX.projects[0].id;
  return { ev: Object.assign(clone(EVENT), { projectId: pid }), trains: [S1, BL, S28, S10, NU, FAULTREJ, PART].map(clone) };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
for (const vp of (process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"])) {
  const L = s => vp + ": " + s;
  const d = data();
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.on("dialog", dl => dl.dismiss().catch(() => {}));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  mockSupabase(page, {
    envss_projects: new Map(FX.projects.map(p => [p.id, { id: p.id, payload: p, updated_at: NOW }])),
    envss_events: new Map([[d.ev.id, { id: d.ev.id, project_id: d.ev.projectId, payload: d.ev, updated_at: NOW }]]),
    envss_trains: new Map(d.trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(), v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map()
  }, {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2000);
  await page.evaluate(x => { window.pullActivity = async function () {}; if (!db.events.some(e => e.id === x.ev.id)) db.events.push(x.ev); x.trains.forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); }); persist(); }, d);
  const get = id => page.evaluate(i => { const t = db.trains.find(x => x.id === i); return { equipAsked: t.equipAsked, equipNote: t.equipNote, commentAsked: t.commentAsked, comments: t.comments, rpdAsked: t.rpdAsked, rotameter: t.rotameter, status: t.status, rejectCode: t.rejectCode, af: (t.audit || []).filter(a => /^Auto-filled/.test(a.action || "")).map(a => a.detail), gaps: answerGaps(t).map(g => g.key) }; }, id);

  await page.evaluate(() => openTrain("tqlk4qr5")); await sleep(700);
  let s = await get("tqlk4qr5");
  check(L("Sample 10 (rejected: unused) auto-filled on open: equipment No, comments Yes + reason, respirator No, rotameter N/A"),
    s.equipAsked === "no" && s.commentAsked === "yes" && /Unused \/ not deployed/.test(s.comments) && s.rpdAsked === "no" && s.rotameter === "N/A", s);
  check(L("Sample 10 has nothing left to answer"), s.gaps.length === 0, s);
  check(L("Sample 10 auto-fill is in the audit log"), s.af.length === 1 && /Rotameter/.test(s.af[0]), s);
  check(L("Sample 10 stays rejected: unused"), s.status === "rejected" && s.rejectCode === "unused", s);
  const txt = await page.evaluate(() => document.getElementById("app").innerText);
  const summ = await page.evaluate(() => (document.getElementById("qSummary") || {}).innerText || "");
  check(L("Sample 10 screen summary no longer lists equipment / comments / respirator / rotameter"), !/equipment damaged|Comments\?|Respirator worn|Rotameter/i.test(summ), summ);
  await page.evaluate(() => { openEvent("E1"); openTrain("tqlk4qr5"); }); await sleep(500);
  s = await get("tqlk4qr5");
  check(L("re-opening does not add a second auto-fill audit"), s.af.length === 1, s);

  await page.evaluate(() => openTrain("tNU")); await sleep(600);
  s = await get("tNU");
  check(L("Not used / void sample auto-filled with its void reason as the comment"), s.equipAsked === "no" && s.commentAsked === "yes" && /Spare: prepped but not deployed/.test(s.comments) && s.rpdAsked === "no" && s.rotameter === "N/A" && s.status === "not_used", s);

  await page.evaluate(() => openTrain("tPART")); await sleep(600);
  s = await get("tPART");
  check(L("answers already entered are kept (equipment Yes + note, rotameter), only blanks filled"), s.equipAsked === "yes" && s.equipNote === "Pump clip broken" && s.rotameter === "2520A4" && s.commentAsked === "yes" && s.rpdAsked === "no", s);

  await page.evaluate(() => openTrain("tPF")); await sleep(600);
  s = await get("tPF");
  check(L("rejected for pump fault: NOT auto-filled, still asks the follow-up questions"), !s.equipAsked && !s.commentAsked && !s.rpdAsked && !s.rotameter && s.af.length === 0 && s.gaps.length >= 3, s);

  await page.evaluate(() => openTrain("t75oogcy")); await sleep(600);
  s = await get("t75oogcy");
  check(L("Sample 28 (pump fault, answered) unchanged"), s.af.length === 0 && /kinked/.test(s.comments), s);

  /* tap path: a deployed-then-stopped sample with no follow-ups, reject = Unused / not deployed via the chips */
  await page.evaluate(() => { const t = db.trains.find(x => x.id === "tOk1"); Object.assign(t, { rejectAsked: "", equipAsked: "", commentAsked: "", comments: "", rpdAsked: "", rotameter: "" }); openTrain("tOk1"); }); await sleep(600);
  const tap = async sel => { const ok = await page.evaluate(s => { const e = document.querySelector(s); if (e) e.click(); return !!e; }, sel); await sleep(400); return ok; };
  const a1 = await tap('[data-yn="reject"][data-val="yes"]');
  const a2 = await tap('[data-rej="unused"]');
  s = await get("tOk1");
  check(L("tap path: Sample rejected? Yes + Unused / not deployed auto-fills the blanks and audits it"), a1 && a2 && s.status === "rejected" && s.equipAsked === "no" && s.commentAsked === "yes" && /Unused/.test(s.comments) && s.rpdAsked === "no" && s.rotameter === "N/A" && s.af.length === 1, { a1, a2, s });

  await page.evaluate(() => openEvent("E1")); await sleep(400);
  await page.evaluate(() => markEventUpload("E1")); await sleep(500);
  check(L("event can be marked complete"), await page.evaluate(() => !!eventById("E1").uploadReady));
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter(x => !x).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
