import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const { server, base: url } = await serve();
const browser = await launch();
const iso = m => new Date(Date.now() - m * 60000).toISOString();
const store = { envss_projects: new Map(), envss_events: new Map(), envss_trains: new Map() };
const page = await browser.newPage();
await page.setViewport(VIEWPORTS.pixel7.viewport); await page.setUserAgent(VIEWPORTS.pixel7.ua);
await page.setRequestInterception(true); mockSupabase(page, store, {});
await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
const res = await page.evaluate(async () => {
  const p = { id: "pT", number: "0019389", name: "Test", client: "Test", source: "field" };
  const ev = { id: "eT", projectId: "pT", code: "0019389-001", type: "hygiene", date: "2026-12-01", stage: "planned", audit: [] };
  const mk = (id, n, extra) => Object.assign({ id, eventId: "eT", sampleNo: n, pouch: String(n), status: "ended", audit: [], person: { first: "A", last: "B" }, rpd: {}, hpd: {},
    startAt: new Date(Date.now() - 3600e3).toISOString(), endAt: new Date().toISOString(), startFlow: "1", endFlow: "1", shiftDate: "2026-12-01" }, extra);
  db.projects.push(p); db.events.push(ev);
  db.trains.push(mk("t34", 34, { trainKind: "airborne_personal", mediaId: "IESS216", contaminantId: "INH", analyses: [{ code: "INH", name: "Inhalable dust" }] }));
  db.trains.push(mk("t35", 35, { trainKind: "airborne_passive", badgeId: "3859", mediaId: "", contaminantId: "DBK", analyses: [{ code: "DBK", name: "Diisobutyl ketone (DIBK)" }] }));
  const out = await buildCocV45c(ev, {});
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(out.buf);
  const ws = wb.worksheets[0];
  return { ids: [ws.getCell(18, 2).value, ws.getCell(19, 2).value], analytes: out.analyteNames };
});
console.log(JSON.stringify(res));
await browser.close(); server.close();
