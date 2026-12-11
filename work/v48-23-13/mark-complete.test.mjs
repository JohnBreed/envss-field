/* v48.23.13 (John t1139u): Mark event complete is blocked by an unused sample that was rejected ("Unused / not deployed"),
   while the badge says SAMPLES COMPLETE. Reproduces the 10 Dec Leichhardt 0019401-DMIRS-SRS-001 case.
   Usage: ROOT=<worktree> node work/v48-23-13/mark-complete.test.mjs [pixel7|chromebook]   (Supabase mocked; no production calls) */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
import { S10, S28, S1, BL, EVENT } from "./fixture.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700) : "")); }
const NOW = new Date().toISOString();
const clone = o => JSON.parse(JSON.stringify(o));
function build(extraTrains) {
  const pid = FX.projects[0].id;
  const ev = Object.assign(clone(EVENT), { projectId: pid });
  const trains = [S1, BL, S28, S10].map(clone).concat(extraTrains || []);
  return { ev, trains };
}
function store(d) {
  return {
    envss_projects: new Map(FX.projects.map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }])),
    envss_events: new Map([[d.ev.id, { id: d.ev.id, project_id: d.ev.projectId, payload: d.ev, updated_at: NOW }]]),
    envss_trains: new Map(d.trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map()
  };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
async function open(vp, d) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.on("dialog", async dl => { page.dialogs.push(dl.message()); await dl.dismiss().catch(() => dl.accept().catch(() => {})); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  mockSupabase(page, store(d), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2000);
  await page.evaluate(x => { try { window.pullActivity = async function () {}; } catch (e) {}
    if (!db.events.some(e => e.id === x.ev.id)) db.events.push(x.ev);
    x.trains.forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); }); persist(); }, d);
  await sleep(200);
  return { page, ctx };
}
const state = (page) => page.evaluate(() => { const ev = eventById("E1"); return { stage: deriveEventStage(ev), ready: !!ev.uploadReady, flags: eventFlags(ev), badge: (document.querySelector(".ev-badges") || {}).innerText || "" }; });

for (const vp of vps) {
  const L = s => vp + ": " + s;
  const d = build();
  const { page, ctx } = await open(vp, d);
  await page.evaluate(() => openEvent("E1")); await sleep(500);
  const s0 = await state(page);
  check(L("badge logic says Samples complete with 2 rejected (the 10 Dec screen)"), s0.stage === "ev_complete" && s0.flags.rejected === 2, s0);
  const gap10 = await page.evaluate(() => answerGaps(db.trains.find(t => t.id === "tqlk4qr5")).map(g => g.key));
  console.log("   Sample 10 unanswered per answerItems:", gap10.join(", "));
  const gap28 = await page.evaluate(() => answerGaps(db.trains.find(t => t.id === "t75oogcy")).map(g => g.key));
  check(L("Sample 28 (rejected, fully answered) has no gaps"), gap28.length === 0, gap28);
  page.dialogs.length = 0;
  await page.evaluate(() => markEventUpload("E1")); await sleep(500);
  const dlg = page.dialogs.slice();
  const s1 = await state(page);
  const modal = await page.evaluate(() => !!document.querySelector('.v483-modal[data-v483="gate"]'));
  if (process.env.BEFORE) {
    check(L("BEFORE: reproduces the plain alert naming Sample 10"), dlg.length === 1 && /cannot be marked complete until all samples are complete\.\nIncomplete: Sample 10$/.test(dlg[0]) && !s1.ready && !modal, { dlg, s1, modal });
  } else {
    check(L("AFTER: no \"cannot be marked complete\" alert, event marked complete with a rejected (unused) Sample 10 (only the normal Create COC prompt shows)"), !dlg.some(m => /cannot be marked complete/.test(m)) && s1.ready && s1.stage === "upload_ready", { dlg, s1 });
    check(L("AFTER: audit records the completion"), await page.evaluate(() => (eventById("E1").audit || []).some(a => /Marked event complete/i.test(a.action || ""))));
  }
  await ctx.close();

  /* normal complete path unchanged: event with only finished samples */
  {
    const dd = build(); dd.trains = [S1, BL, S28].map(clone);
    const c = await open(vp, dd); c.page.dialogs.length = 0;
    await c.page.evaluate(() => markEventUpload("E1")); await sleep(500);
    const st = await state(c.page);
    check(L("normal complete path unchanged: event of finished samples is marked complete"), st.ready && st.stage === "upload_ready" && !c.page.dialogs.some(m => /cannot be marked complete/.test(m)), { st, dlg: c.page.dialogs });
    await c.ctx.close();
  }

  /* guards that must still hold */
  if (!process.env.BEFORE) {
    const mk = (extra) => { const dd = build([clone(extra)]); return dd; };
    const cases = [
      ["a still-prepped sample still blocks (gate list)", Object.assign(clone(S1), { id: "tP", sampleNo: 90, pouch: "90", status: "prepped", startAt: "", endAt: "", endFlow: "" }), r => r.modal && !r.ready],
      ["a running sample still blocks (gate list)", Object.assign(clone(S1), { id: "tR", sampleNo: 91, pouch: "91", status: "running", endAt: "", endFlow: "" }), r => r.modal && !r.ready],
      ["an ended sample with unanswered questions still blocks (alert names it)", Object.assign(clone(S1), { id: "tE", sampleNo: 92, pouch: "92", equipAsked: undefined, commentAsked: undefined }), r => !r.ready && r.dlg.some(m => /Incomplete: Sample 92/.test(m))],
      ["a rejected sample with NO reason still blocks (alert names it)", Object.assign(clone(S10), { id: "tNR", sampleNo: 93, pouch: "93", rejectCode: "", rejectAsked: "" }), r => !r.ready && (r.dlg.some(m => /Sample 93/.test(m)) || r.modal)],
      ["a not-used sample (void) is exempt", Object.assign(clone(S1), { id: "tNU", sampleNo: 94, pouch: "94", status: "not_used", startAt: "", endAt: "", endFlow: "", equipAsked: undefined, commentAsked: undefined }), r => r.ready],
      ["fault (noise) sample WITH a reason counts complete even with open questions", Object.assign(Object.assign(clone(S1), { id: "tNZ", trainKind: "noise_personal", mediaId: "", rotameter: "", endFlow: "" }), { id: "tF1", sampleNo: 95, pouch: "95", status: "fault", rejectAsked: "yes", rejectCode: "pump_fault", equipAsked: undefined, commentAsked: undefined, hpdAsked: undefined }), r => r.ready && !r.dlg.some(m => /cannot be marked complete/.test(m))],
      ["fault (noise) sample with NO reason still blocks (alert names it)", Object.assign(Object.assign(clone(S1), { id: "tNZ", trainKind: "noise_personal", mediaId: "", rotameter: "", endFlow: "" }), { id: "tF2", sampleNo: 96, pouch: "96", status: "fault", rejectAsked: "", rejectCode: "", equipAsked: undefined, commentAsked: undefined, hpdAsked: undefined }), r => !r.ready && r.dlg.some(m => /Incomplete: .*Sample 96/.test(m))],
      ["a not-used / void sample that was never started is exempt (path unchanged)", Object.assign(clone(S1), { id: "tNU2", sampleNo: 97, pouch: "97", status: "not_used", notUsedReason: "Spare: prepped but not deployed", startAt: "", endAt: "", endFlow: "", rejectAsked: undefined, equipAsked: undefined, commentAsked: undefined }), r => r.ready],
    ];
    for (const [name, t, ok] of cases) {
      const c = await open(vp, mk(t));
      c.page.dialogs.length = 0;
      await c.page.evaluate(() => markEventUpload("E1")); await sleep(500);
      const r = Object.assign(await state(c.page), { dlg: c.page.dialogs.slice(), modal: await c.page.evaluate(() => !!document.querySelector('.v483-modal[data-v483="gate"]')) });
      check(L(name), ok(r), r);
      await c.ctx.close();
    }
  }
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
