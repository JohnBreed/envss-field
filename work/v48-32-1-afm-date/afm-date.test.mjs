/* v48.32.1 (17 Dec 2026 AWST): AFM samples pulled from Podio take the Podio event date, not the day
   they were pulled into the app (John, 17 Dec 2026: ENVSS-HAZ-AFM-0017889-0031-20261217 showed 16 Dec).
   Chromebook 1366x768, mocked Supabase, no production reads or writes.
   Usage: ROOT=<repo> node work/v48-32-1-afm-date/afm-date.test.mjs chromebook */
process.env.ROOT = process.env.ROOT || "/workspace/envss-v48321-afmdate/repo";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v46/harness.mjs";
import fs from "fs";
import path from "path";
const vp = process.argv[2] || "chromebook";
const root = process.env.ROOT;
const shotDir = path.join(root, "work/v48-32-1-afm-date/shots");
fs.mkdirSync(shotDir, { recursive: true });
const fx = JSON.parse(fs.readFileSync(path.join(root, "work/v49/fixtures/podio-afm-20261113.json"), "utf8"));

const perth = ms => { const p = {}; new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(ms)).forEach(x => p[x.type] = x.value); return p.year + "-" + p.month + "-" + p.day; };
const addDays = (ymd, n) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const today = perth(Date.now());
const tomorrow = addDays(today, 1);
const compact = ymd => ymd.replace(/-/g, "");

/* Build a Podio AFM event for 0017889 dated TOMORROW (Perth), cloned from the 13 Nov fixture rows. */
const srcEv = fx.v_field_afm_events.find(r => String(r.item_id) === "3393177640");
const srcSamples = fx.v_field_afm_samples.filter(r => String(r.event_item_id) === "3393177640");
const NEW_ID = 3900003346;
const evRow = JSON.parse(JSON.stringify(srcEv));
evRow.item_id = NEW_ID;
evRow.title = compact(tomorrow) + "-Boundary-0017889-PESP Alliance-Perth Park";
evRow.fields["afm-title"] = evRow.title;
evRow.fields["reference-3"] = "ENVSS-HAZ-AFM-0017889-0031-" + compact(tomorrow);
evRow.fields["samples-date"] = { start: tomorrow + " 07:00:00" };
const smRows = srcSamples.map((s, i) => { const c = JSON.parse(JSON.stringify(s)); c.item_id = 3900004000 + i; c.event_item_id = String(NEW_ID); if (c.fields["job-site"]) c.fields["job-site"].item_id = NEW_ID; if (c.fields["sample-start-2"]) c.fields["sample-start-2"] = { start: tomorrow + " 07:00:00" }; return c; });

const { server, base } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const results = []; let fails = 0;
const ok = (name, cond, extra) => { const line = (cond ? "PASS " : "FAIL ") + name + (extra ? " — " + extra : ""); console.error(line); results.push(line); if (!cond) fails++; };
const page = await browser.newPage();
await page.setViewport(VIEWPORTS[vp].viewport);
await page.setUserAgent(VIEWPORTS[vp].ua);
await page.setRequestInterception(true);
const store = {
  envss_projects: new Map(fx.projects.map(p => [p.id, { id: p.id, updated_at: "2026-11-12T00:00:00Z", payload: p }])),
  v_field_afm_events: new Map([[String(NEW_ID), evRow]]),
  v_field_afm_samples: new Map(smRows.map(r => [String(r.item_id), r]))
};
mockSupabase(page, store, {});
const errs = []; page.on("pageerror", e => errs.push(String(e)));
page.on("dialog", async d => { await d.accept(); });
await page.goto(base + "/field.html", { waitUntil: "domcontentloaded" });
await page.evaluate(SESSION);
await page.reload({ waitUntil: "networkidle0" });
await sleep(1500);
const ev = (fn, ...a) => page.evaluate(fn, ...a);
const shot = n => page.screenshot({ path: path.join(shotDir, vp + "-" + n + ".png"), fullPage: true });

const boot = await ev(() => ({ v: window.APP_VERSION || (document.getElementById("appVersion") || {}).textContent, today: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) }));
ok(vp + ": running v48.32.2", String(boot.v).replace(/^v/, "") === "48.32.2", boot.v);
ok(vp + ": app today (AWST) matches test today " + today, boot.today === today, boot.today);
ok(vp + ": fixture has Podio samples for the cloned event (blank + pumps)", smRows.length >= 2 && smRows.some(s => Number(s.fields["sample-number"]) === 0), String(smRows.length));

/* 1. Start the Podio AFM event dated tomorrow */
await ev(() => openProject("podio-3387717386"));
await sleep(300);
await ev(() => window.envssAfmPodio.pull());
await sleep(400);
const started = await ev(id => { const b = document.querySelector('[data-afm-start="' + id + '"]'); if (b) { b.click(); return "menu"; } window.envssAfmPodio.start(id); return "api"; }, String(NEW_ID));
await sleep(600);
const pulled = await ev(id => {
  const e = db.events.find(x => String(x.podioAfmItemId || "") === id);
  if (!e) return null;
  const ts = trainsOf(e.id);
  const heads = [...document.querySelectorAll("h3")].map(h => h.textContent.trim()).filter(t => /Day Shift|Night Shift|Afternoon Shift|Unassigned/.test(t));
  return { code: e.code, date: e.date, n: ts.length, shifts: ts.map(t => ({ no: sampleNoOf(t), shiftDate: t.shiftDate, blank: isBlank(t) })), heads, page: view.page };
}, String(NEW_ID));
ok(vp + ": Podio AFM event started (" + started + ") with event date = Podio date " + tomorrow, !!pulled && pulled.date === tomorrow, JSON.stringify(pulled && [pulled.code, pulled.date]));
ok(vp + ": pulled samples include the field blank and pumps", !!pulled && pulled.n >= 2 && pulled.shifts.some(s => s.blank) && pulled.shifts.some(s => !s.blank), JSON.stringify(pulled && pulled.n));
ok(vp + ": every pulled sample (blank + pumps) has shiftDate " + tomorrow + ", not today " + today, !!pulled && pulled.shifts.length > 0 && pulled.shifts.every(s => s.shiftDate === tomorrow), JSON.stringify(pulled && pulled.shifts));
const dd = new Date(tomorrow + "T12:00:00"); const dayNum = dd.getDate();
ok(vp + ": event page groups the samples under the " + tomorrow + " heading (day " + dayNum + "), not today's", !!pulled && pulled.heads.length >= 1 && pulled.heads.every(h => new RegExp("\\b" + dayNum + "(st|nd|rd|th)\\b").test(h)), JSON.stringify(pulled && pulled.heads));
await shot("1-podio-afm-tomorrow");

/* 2. Manual AFM sample added by hand on that event still defaults to today (v48.21) */
const manual = await ev(id => {
  const e = db.events.find(x => String(x.podioAfmItemId || "") === id);
  const before = new Set(trainsOf(e.id).map(t => t.id));
  window.addTrain(e.id, "fibre_static");
  const t = trainsOf(e.id).find(x => !before.has(x.id));
  return t ? { no: sampleNoOf(t), shiftDate: t.shiftDate, today: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) } : null;
}, String(NEW_ID));
ok(vp + ": manual new AFM sample still defaults to today " + today, !!manual && manual.shiftDate === today, JSON.stringify(manual));

/* 3. Manual new airborne sample on a hygiene event still defaults to today */
const air = await ev(() => {
  db.projects.push({ id: "p-hyg-test", number: "0019500", name: "Hygiene test", status: "Active", active: true });
  db.events.push({ id: "e-hyg-test", projectId: "p-hyg-test", type: "hygiene", stage: "planned", date: "2099-01-01", code: "0019500-001", multiDay: false, notes: "", uploadReady: false, operators: [] });
  save();
  const before = new Set(db.trains.map(t => t.id));
  window.addTrain("e-hyg-test", "airborne");
  const t = db.trains.find(x => !before.has(x.id));
  return t ? { shiftDate: t.shiftDate, today: new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) } : null;
});
ok(vp + ": manual new airborne sample still defaults to today " + today, !!air && air.shiftDate === today, JSON.stringify(air));

ok(vp + ": no page errors", errs.length === 0, errs.join(" | "));
fs.writeFileSync(path.join(root, "work/v48-32-1-afm-date/test-output-" + vp + ".txt"), results.join("\n") + "\n");
console.log(fails ? fails + " FAILED" : "ALL PASS (" + results.length + ")");
await browser.close(); server.close();
process.exit(fails ? 1 : 0);
