/* Spectrum Table reader benchmark (v48.23). Usage: ROOT=<repo> node work/v48-23/spectrum-bench.mjs [image ...]
   Reads each photo with the on-device reader (Vision is unreachable here), reports bands right / flagged and the time,
   at full desktop speed and with the CPU slowed 4x, page and reader worker (roughly a mid-range Android phone). */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, sleep, SESSION } from "../v48-19c/harness.mjs";
const EXP = { "16": "56.2", "31.5": "59.0", "63": "54.6", "125": "57.9", "250": "56.6", "500": "60.8", "1000": "54.7", "2000": "47.4", "4000": "45.8", "8000": "36.8", "16000": "25.5" };
const here = path.dirname(new URL(import.meta.url).pathname);
const imgs = process.argv.slice(2).length ? process.argv.slice(2) : [path.join(here, "fixtures/bk2250-spectrum-table.jpg")];
const RUNS = +(process.env.RUNS || 2);
const { server, base } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const page = await browser.newPage();
await page.setViewport(VIEWPORTS.pixel7.viewport); await page.setUserAgent(VIEWPORTS.pixel7.ua);
await page.goto(base + "/field.html", { waitUntil: "networkidle0" });
await page.evaluate(SESSION); await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
const cdp = await page.target().createCDPSession();
/* the reader runs in a Web Worker: slow those down too (CDP throttling is per target) */
let RATE = 1; const wlog = [];
page.on("workercreated", w => { const c = w.client || (w._client && w._client()); if (!c) { wlog.push("no client"); return; } c.send("Emulation.setCPUThrottlingRate", { rate: RATE }).then(() => wlog.push("ok " + RATE), e => wlog.push("err " + e.message)); });
const out = [];
for (const img of imgs) {
  const b64 = fs.readFileSync(img).toString("base64");
  await page.evaluate(b => { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); window.__img = new File([u], "spec.jpg", { type: "image/jpeg" }); }, b64);
  await page.evaluate(() => ENVSS_NOISE.slm.slmReadFile(window.__img, true));   /* warm-up: reader download / start */
  for (const rate of [1, 4]) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate }); RATE = rate;
    for (let r = 0; r < RUNS; r++) {
      const res = await page.evaluate(async () => { const t0 = performance.now(); const x = await ENVSS_NOISE.slm.slmReadFile(window.__img, true); return { ms: Math.round(performance.now() - t0), bands: x.spectrum.bands, unsure: x.spectrum.unsure, passes: x.texts.length, crops: x.crops || null, timing: x.timing }; });
      const right = Object.keys(EXP).filter(k => res.bands[k] === EXP[k]);
      const row = { img: path.basename(img), cpu: rate + "x", run: r + 1, ms: res.ms, right: right.length, wrong: Object.keys(EXP).filter(k => res.bands[k] !== EXP[k]).map(k => k + "=" + (res.bands[k] || "-")), flagged: Object.keys(res.unsure || {}), passes: res.passes, crops: res.crops, timing: res.timing, b315: res.bands["31.5"] };
      out.push(row); console.log(JSON.stringify(row));
    }
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
}
console.log("worker throttle:", [...new Set(wlog)].join(", "));
if (process.env.OUTJSON) fs.writeFileSync(process.env.OUTJSON, JSON.stringify(out, null, 2));
await browser.close(); server.close();
