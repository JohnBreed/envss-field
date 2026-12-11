/* Sample 10 behaviour after a refresh: load the event, do NOT open the sample, then Mark event complete. Supabase mocked. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
import { S10, S28, S1, BL, EVENT } from "./fixture.mjs";
const FX = JSON.parse(fs.readFileSync(new URL("../v48-23-10/fixture.json", import.meta.url), "utf8"));
const NOW = new Date().toISOString(); const c = o => JSON.parse(JSON.stringify(o));
const ev = Object.assign(c(EVENT), { projectId: FX.projects[0].id }); const trains = [S1, BL, S28, S10].map(c);
const st = { envss_projects: new Map(FX.projects.map(p => [p.id, { id: p.id, payload: p, updated_at: NOW }])), envss_events: new Map([[ev.id, { id: ev.id, project_id: ev.projectId, payload: ev, updated_at: NOW }]]), envss_trains: new Map(trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])), envss_deletions: new Map(), envss_hires: new Map(), v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map() };
const { server, base } = await serve(); const b = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await b.createBrowserContext(); const page = await ctx.newPage(); const dl = []; page.on("dialog", d => { dl.push(d.message()); d.dismiss().catch(() => {}); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true); mockSupabase(page, st, {});
  await page.goto(base + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION); await page.reload({ waitUntil: "networkidle0" }); await sleep(2000);
  await page.evaluate(x => { window.pullActivity = async function () {}; if (!db.events.some(e => e.id === x.ev.id)) db.events.push(x.ev); x.trains.forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); }); persist(); }, { ev, trains });
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2000);   /* refresh */
  await page.evaluate(() => openEvent("E1")); await sleep(500);
  const before = await page.evaluate(() => { const t = db.trains.find(x => x.id === "tqlk4qr5"); return { equipAsked: t.equipAsked || "", commentAsked: t.commentAsked || "", rpdAsked: t.rpdAsked || "", rotameter: t.rotameter || "", af: (t.audit || []).filter(a => /^Auto-filled/.test(a.action)).length }; });
  dl.length = 0; await page.evaluate(() => markEventUpload("E1")); await sleep(600);
  const after = await page.evaluate(() => ({ ready: !!eventById("E1").uploadReady, stage: deriveEventStage(eventById("E1")) }));
  console.log(vp, "version", await page.evaluate(() => APP_VERSION), "| Sample 10 after refresh, not opened:", JSON.stringify(before), "| dialogs:", JSON.stringify(dl), "|", JSON.stringify(after));
  await ctx.close();
}
await b.close(); server.close();
