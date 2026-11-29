/* v48.20 probe: what a tech sees and must fill to START one personal sample on a phone (Pixel 7 viewport). Made-up data. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/workspace/capture-shots/v4820-start"; fs.mkdirSync(OUT, { recursive: true });
const kind = process.argv[2] || "airborne_personal", mines = process.argv[3] || "yes";
const TODAY = new Date().toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
await page.setViewport(VIEWPORTS.pixel7.viewport); await page.setUserAgent(VIEWPORTS.pixel7.ua); await page.setRequestInterception(true); mockSupabase(page, {}, {});
page.on("dialog", d => d.accept());
await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
await page.evaluate((TODAY, mines) => { db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
  db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: mines, multiDay: "no", audit: [] }];
  db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }, { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
  persist(); }, TODAY, mines);
await page.evaluate(k => addTrain("e1", k), kind); await sleep(600);
const info = await page.evaluate(() => {
  const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !e.closest("[hidden],details:not([open]) > :not(summary)"); };
  const fields = [...document.querySelectorAll("main input, main select, main textarea, #app input, #app select, #app textarea")].filter(vis).map(e => {
    const lab = (e.closest("div,label") && (e.closest("div").querySelector("label") || {}).textContent) || e.placeholder || e.id;
    return { id: e.id, type: e.type || e.tagName, label: String(lab).trim().slice(0, 40), y: Math.round(e.getBoundingClientRect().top + scrollY) };
  });
  const start = document.getElementById("btnStart"); const sy = start ? Math.round(start.getBoundingClientRect().top + scrollY) : -1;
  const chips = [...document.querySelectorAll("[data-yn],[data-rq],.chip,.seg button")].filter(vis).length;
  return { fields, startY: sy, pageH: document.documentElement.scrollHeight, vh: innerHeight, chips, gaps: startGaps(db.trains[db.trains.length - 1]) };
});
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: OUT + "/" + kind + "-" + mines + "-full.png", fullPage: true });
await browser.close(); server.close();
