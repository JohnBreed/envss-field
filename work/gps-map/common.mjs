
/* v48.24-gps-map test helpers: fake geolocation (controllable watchPosition), fixture with ACA + AFM + noise events. Supabase mocked.
   AFM only map (John, 12 Dec 2026): AFM samples now carry GPS fixes (tF1 running, tF4 stopped, tF5 not started) so pins can be checked. */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS as V0, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
import { S1, BL, EVENT } from "../v48-23-13/fixture.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
export { sleep };
const CB_UA = V0.chromebook.ua;
export const VIEWPORTS = {
  "cb1366": { viewport: { width: 1366, height: 768, deviceScaleFactor: 1, isMobile: false, hasTouch: true }, ua: CB_UA },
  "cb1920": { viewport: { width: 1920, height: 869, deviceScaleFactor: 1, isMobile: false, hasTouch: true }, ua: CB_UA }
};
const clone = o => JSON.parse(JSON.stringify(o));
export const PID = FX.projects[0].id;
export function fixture() {
  const E1 = Object.assign(clone(EVENT), { id: "E1", projectId: PID, code: "0019406-ACA-001", minesAct: false });
  const E2 = { id: "E2", projectId: PID, code: "0019406-AFM-001", type: "fibre", date: "2026-12-12", stage: "planned", operators: [], audit: [] };
  const base = clone(S1);
  const A1 = Object.assign(clone(base), { id: "tA1", sampleNo: 1, pouch: "1", status: "running", endAt: "", endFlow: "", location: "Crusher feed", startLoc: { lat: -32.2401, lng: 115.7601, acc: 11, at: "2026-12-12T00:00:00Z" } });
  const A2 = Object.assign(clone(base), { id: "tA2", sampleNo: 2, pouch: "2", status: "ended", location: "Workshop", startLoc: { lat: -32.2410, lng: 115.7620, acc: 40, at: "x" }, endLoc: { lat: -32.2411, lng: 115.7621, acc: 9, at: "y" } });
  const A3 = Object.assign(clone(base), { id: "tA3", sampleNo: 3, pouch: "3", status: "prepped", startAt: "", endAt: "", endFlow: "" });
  const A4 = Object.assign(clone(base), { id: "tA4", sampleNo: 4, pouch: "4", status: "ended", startLoc: { lat: null, lng: null, acc: null }, endLoc: null });
  const F1 = { id: "tF1", eventId: "E2", trainKind: "fibre_static", sampleNo: 1, pouch: "1", status: "running", startAt: "2026-12-12T00:30:00.000Z", cowlNo: "11850", pumpSerial: "84274", location: "Stacker", startFlow: "2.0", startLoc: { lat: -32.2405, lng: 115.7610, acc: 11, at: "2026-12-12T00:30:00Z" }, audit: [] };
  const F4 = { id: "tF4", eventId: "E2", trainKind: "fibre_static", sampleNo: 4, pouch: "4", status: "ended", startAt: "2026-12-11T00:30:00.000Z", endAt: "2026-12-11T06:30:00.000Z", cowlNo: "11853", pumpSerial: "84277", location: "Conveyor", startFlow: "2.0", endFlow: "2.0", startLoc: { lat: -32.2412, lng: 115.7625, acc: 40, at: "x" }, endLoc: { lat: -32.2413, lng: 115.7626, acc: 9, at: "y" }, audit: [] };
  const F5 = { id: "tF5", eventId: "E2", trainKind: "fibre_static", sampleNo: 5, pouch: "5", status: "prepped", cowlNo: "11854", pumpSerial: "84278", location: "Office", startLoc: { lat: -32.2398, lng: 115.7605, acc: 6, at: "z" }, audit: [] };
  const E3 = { id: "E3", projectId: PID, code: "0019406-NOISE-001", type: "hygiene", podioEventKind: "noise", date: "2026-12-12", stage: "planned", operators: [], audit: [] };
  const N1 = { id: "tN1", eventId: "E3", trainKind: "noise_personal", mode: "personal", sampleNo: 1, pouch: "1", contaminantId: "NOISE", dosimeterSerial: "D-1", status: "running", startAt: "2026-12-12T00:40:00.000Z", endAt: "", startLoc: { lat: -32.2420, lng: 115.7630, acc: 8, at: "n" }, audit: [] };
  const F2 = { id: "tF2", eventId: "E2", trainKind: "fibre_static", sampleNo: 2, pouch: "2", status: "prepped", cowlNo: "11851", pumpSerial: "84275", location: "Gate", startLoc: { lat: null, lng: null }, audit: [] };
  const F3 = { id: "tF3", eventId: "E2", trainKind: "fibre_static", sampleNo: 3, pouch: "3", status: "ended", startAt: "2026-12-11T00:30:00.000Z", endAt: "2026-12-11T06:30:00.000Z", cowlNo: "11852", pumpSerial: "84276", startFlow: "2.0", endFlow: "2.0", endLoc: { lat: "abc", lng: 115 }, audit: [] };
  const FB = { id: "tFB", eventId: "E2", trainKind: "blank", sampleNo: 0, pouch: "0", status: "field_blank", cowlNo: "11800", audit: [] };
  return { events: [E1, E2, E3], trains: [A1, A2, A3, A4, clone(BL), F1, F2, F3, F4, F5, FB, N1] };
}
/* same project with the AFM event and its samples removed: Project-level Map button must not appear */
export function noAfmFixture() {
  const d = fixture();
  d.events = d.events.filter(e => e.id !== "E2"); d.trains = d.trains.filter(t => t.eventId !== "E2");
  return d;
}
function store(d) {
  const NOW = new Date().toISOString();
  return {
    envss_projects: new Map(FX.projects.map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }])),
    envss_events: new Map(d.events.map(e => [e.id, { id: e.id, project_id: e.projectId, payload: e, updated_at: NOW }])),
    envss_trains: new Map(d.trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map()
  };
}
/* fake geolocation installed before any page script runs */
const GEO = () => {
  const w = { watchers: new Map(), cleared: [], calls: [], gcp: 0, next: 1 };
  window.__geo = w;
  const geo = {
    watchPosition(ok, err, opts) { const id = w.next++; w.watchers.set(id, { ok, err, opts }); w.calls.push({ id, opts: Object.assign({}, opts), at: Date.now() }); return id; },
    clearWatch(id) { w.cleared.push(id); w.watchers.delete(id); },
    getCurrentPosition(ok, err, opts) { w.gcp++; }
  };
  w.emit = (acc, lat, lng) => { [...w.watchers.values()].forEach(x => x.ok({ coords: { latitude: lat == null ? -32.25 : lat, longitude: lng == null ? 115.77 : lng, accuracy: acc }, timestamp: Date.now() })); return w.watchers.size; };
  Object.defineProperty(navigator, "geolocation", { configurable: true, get: () => geo });
  try { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = d => d && d.name === "geolocation" ? Promise.resolve({ state: window.__geoPerm || "granted" }) : q(d); } catch (e) {}
};
export async function setup() {
  const { server, base } = await serve();
  const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
  return { server, base, browser };
}
export async function open(env, vp, d, opts = {}) {
  const ctx = await env.browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.on("dialog", async dl => { page.dialogs.push(dl.message()); await (opts.acceptDialogs ? dl.accept() : dl.dismiss()).catch(() => {}); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
  await page.evaluateOnNewDocument(GEO);
  if (opts.noLeaflet) await page.evaluateOnNewDocument(() => { window.__noLeaflet = true; });
  await page.setRequestInterception(true);
  mockSupabase(page, store(d), {});
  if (opts.noLeaflet) { const cdp = await page.createCDPSession(); await cdp.send("Network.enable"); await cdp.send("Network.setBlockedURLs", { urls: ["*leaflet*", "*arcgisonline*", "*openstreetmap*"] }); }
  await page.goto(env.base + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(x => { try { window.pullActivity = async function () {}; } catch (e) {}
    x.events.forEach(e => { if (!db.events.some(y => y.id === e.id)) db.events.push(e); });
    x.trains.forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); }); persist(); }, d);
  await sleep(200);
  return { page, ctx };
}
