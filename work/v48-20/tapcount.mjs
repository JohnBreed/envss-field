/* v48.20 tap-count probe (John t856u): a PREPPED airborne personal sample on a Pixel 7. Where are the fields needed to START, and START?
   Usage: ROOT=<worktree> TAG=<label> node work/v48-20/tapcount.mjs [mines yes|no]. Made-up data. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/workspace/capture-shots/v4820-quick"; fs.mkdirSync(OUT, { recursive: true });
const TAG = process.env.TAG || "x", mines = process.argv[2] || "no";
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
await page.setViewport(VIEWPORTS.pixel7.viewport); await page.setUserAgent(VIEWPORTS.pixel7.ua); await page.setRequestInterception(true); mockSupabase(page, {}, {});
page.on("dialog", d => d.accept());
await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
await page.evaluate((TODAY, mines) => { db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
  db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: mines, multiDay: "no", audit: [] }];
  db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }];
  persist(); }, TODAY, mines);
await page.evaluate(() => addTrain("e1", "airborne_personal")); await sleep(500);
await page.evaluate(() => { const t = db.trains[db.trains.length - 1]; Object.assign(t, { contaminantId: "INH", pumpSerial: "P123", headId: "IESS01", mediaId: "C001", startFlow: "2.0" }); saveQuiet(); render(); });
await sleep(400);
const info = await page.evaluate(() => {
  const y = id => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return Math.round(r.top + scrollY); };
  const t = db.trains[db.trains.length - 1];
  return { version: APP_VERSION, vh: innerHeight, pageH: document.documentElement.scrollHeight, first: y("first"), last: y("last"), occupation: y("occupation") ?? y("occSearch"), start: y("btnStart"), gaps: startGaps(t) };
});
console.log(JSON.stringify(info));
await page.screenshot({ path: OUT + "/" + TAG + "-sample-first-screen.png" });
await page.evaluate(() => openEvent("e1")); await sleep(400);
await page.screenshot({ path: OUT + "/" + TAG + "-event-first-screen.png" });
await browser.close(); server.close();
