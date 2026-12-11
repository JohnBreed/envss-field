/* v48.23.14 B&K 2250 meter-screen reader bench (on-device reader only, Vision unreachable, as on Ben's phone on 9-10 Dec 2026).
   Usage: ROOT=<repo> PHOTOS=<dir of N01.jpg..> GT=<truth.json> [ONLY=N01,N02] [PAR=4] OUT=<result.json> node work/v48-23-14/ocr-bench.mjs
   GT: { "N01": { "rec": "261209 001", "LAeq": 107.7, "LCeq": 106.0, "LCpeak": 126.5 }, ... } (read by eye from each photo).
   Real job photos and the truth file are NOT kept in this repo (work/ is served by GitHub Pages). */
import fs from "fs"; import path from "path"; import http from "http";
import { launch, root } from "../v48-19c/harness.mjs";
const PHOTOS = process.env.PHOTOS, GT = JSON.parse(fs.readFileSync(process.env.GT, "utf8"));
const PAR = +(process.env.PAR || 4);
let names = Object.keys(GT).filter(k => fs.existsSync(path.join(PHOTOS, k + ".jpg"))).sort();
if (process.env.ONLY) names = names.filter(n => process.env.ONLY.split(",").includes(n));
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); let p;
  if (u.pathname.startsWith("/__photo/")) p = path.join(PHOTOS, path.basename(u.pathname));
  else p = path.join(root, decodeURIComponent(u.pathname === "/" ? "/field.html" : u.pathname));
  fs.readFile(p, (e, b) => { if (e) { res.writeHead(404); return res.end(); }
    const ext = path.extname(p); res.writeHead(200, { "Content-Type": ext === ".html" ? "text/html" : ext === ".js" ? "text/javascript" : ext === ".jpg" ? "image/jpeg" : ext === ".css" ? "text/css" : "application/octet-stream", "Cache-Control": "no-store" }); res.end(b); });
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const eq = (a, b) => a != null && b != null && a !== "" && Math.abs(+a - +b) < 0.05;
const results = {};
async function worker(list) {
  const page = await browser.newPage();
  page.on("dialog", d => d.dismiss().catch(() => {}));
  await page.goto(base + "/field.html", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.ENVSS_NOISE && ENVSS_NOISE.slm && ENVSS_NOISE.slm.slmReadFile, { timeout: 60000 });
  for (const n of list) {
    const t0 = Date.now();
    const day = "20" + GT[n].rec.slice(0, 2) + "-" + GT[n].rec.slice(2, 4) + "-" + GT[n].rec.slice(4, 6);   /* the day the photo was taken (the app uses the reading's date) */
    const r = await page.evaluate(async (src, day) => {
      const b = await (await fetch(src)).blob(); const f = new File([b], "m.jpg", { type: "image/jpeg" });
      try { const S = ENVSS_NOISE.slm; const o = await S.slmReadFile(f, false); const m = S.mergeScreen(o.texts.map(S.parseSlmScreen)); if (m.recordId && S.fixRecordId) m.recordId = S.fixRecordId(m.recordId, day); return { m, how: o.how, texts: o.texts.map(x => x.slice(0, 1500)) }; }
      catch (e) { return { err: String(e && e.message || e) }; }
    }, base + "/__photo/" + n + ".jpg", day);
    const g = GT[n], m = r.m || {};
    results[n] = { ms: Date.now() - t0, err: r.err, how: r.how, got: { LAeq: m.LAeq, LCeq: m.LCeq, LCpeak: m.LCpeak, rec: m.recordId, elapsed: m.elapsed }, truth: g,
      ok: { LAeq: eq(m.LAeq, g.LAeq), LCeq: eq(m.LCeq, g.LCeq), LCpeak: eq(m.LCpeak, g.LCpeak), rec: !!m.recordId && String(m.recordId).replace(/\s+/g, " ").trim() === g.rec },
      wrong: ["LAeq", "LCeq", "LCpeak"].filter(k => m[k] && !eq(m[k], g[k])), texts: r.texts };
    const o = results[n].ok; console.log(n, Object.keys(o).map(k => k + (o[k] ? "✓" : "✗")).join(" "), JSON.stringify(results[n].got), (results[n].ms / 1000).toFixed(1) + "s");
  }
  await page.close();
}
const chunks = Array.from({ length: PAR }, (_, i) => names.filter((_, j) => j % PAR === i));
await Promise.all(chunks.map(worker));
const N = names.length, cnt = k => names.filter(n => results[n].ok[k]).length;
const summary = { photos: N, LAeq: cnt("LAeq"), LCeq: cnt("LCeq"), LCpeak: cnt("LCpeak"), recordId: cnt("rec"),
  allThree: names.filter(n => results[n].ok.LAeq && results[n].ok.LCeq && results[n].ok.LCpeak).length,
  nothing: names.filter(n => !results[n].got.LAeq && !results[n].got.LCeq && !results[n].got.LCpeak && !results[n].got.rec).length,
  wrongValues: names.reduce((a, n) => a + results[n].wrong.length, 0) };
console.log("SUMMARY " + JSON.stringify(summary));
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ summary, results }, null, 1));
await browser.close(); server.close();
