/* v48.23.9 (John t1022u): storage early warning wording.
   At 70%+, do not say "Tap Sync now when you have signal" if nothing is waiting to upload.
   Three states: online and nothing pending; pending and online; pending and offline.
   Usage: ROOT=<worktree> node work/v48-23-9/storage-warning.test.mjs [pixel7|chromebook]
          SHOTS=<dir> writes a screenshot of each state. Supabase is mocked; nothing is written to production. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 500) : "")); }
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
const NOW = new Date().toISOString();
const emptyStore = () => ({
  envss_projects: new Map(), envss_events: new Map(), envss_trains: new Map(),
  envss_deletions: new Map(), envss_hires: new Map(),
  v_field_hyg_events: new Map(), v_field_podio_events: new Map(),
  v_field_podio_sync: new Map([["24280319", { app_id: 24280319, checked_at: NOW }]])
});

const MSG = {
  idle: pct => "Device storage " + pct + "% used. Older synced copies are being tidied automatically; nothing for you to do.",
  onlinePending: pct => "Device storage " + pct + "% used. Older synced copies are being tidied automatically; nothing waiting to upload is removed. Tap Sync now.",
  offlinePending: pct => "Device storage " + pct + "% used. Older synced copies are being tidied automatically; nothing waiting to upload is removed. Tap Sync now when you have signal."
};

for (const vp of vps) {
  const L = s => vp + ": " + s;
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  mockSupabase(page, emptyStore(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  check(L("running v48.23.9"), await page.evaluate(() => /^48\.23\.(9|10)(\.\d+)?$/.test(APP_VERSION)));

  const below = await page.evaluate(() => { storageUse.pct = 69; storageWarning = ""; return storageEarlyWarning(); });
  check(L("below 70% there is no early warning"), below === "", JSON.stringify(below));

  async function setState(online, pending, pct) {
    return page.evaluate((online, pending, pct) => {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
      syncState.pending = pending ? { "events:e1": { at: Date.now() } } : {};
      storageUse.pct = pct;
      storageWarning = "";
      const text = storageEarlyWarning();
      if (typeof paintSyncBar === "function") paintSyncBar();
      const el = document.getElementById("storageEarly");
      return { text, shown: el ? el.textContent : "", online: navigator.onLine, pending: Object.keys(syncState.pending).length };
    }, online, pending, pct);
  }
  async function shot(name) {
    if (!SHOTS) return;
    const bar = await page.$("#syncBar, .sync-bar, #storageEarly");
    if (bar) {
      await bar.evaluate(el => el.scrollIntoView({ block: "center" }));
      await sleep(80);
    }
    await page.screenshot({ path: SHOTS + "/" + name + "-" + vp + ".png", fullPage: false });
  }

  const idle = await setState(true, false, 74);
  await shot("storage-online-idle");
  check(L("online, nothing pending: tidy note only, no Tap Sync now"),
    idle.text === MSG.idle(74) && idle.shown === idle.text && !/Tap Sync now/.test(idle.text),
    JSON.stringify(idle));

  const onPend = await setState(true, true, 74);
  await shot("storage-online-pending");
  check(L("online, something waiting: Tap Sync now, not 'when you have signal'"),
    onPend.text === MSG.onlinePending(74) && onPend.shown === onPend.text && /Tap Sync now\.$/.test(onPend.text) && !/when you have signal/.test(onPend.text),
    JSON.stringify(onPend));

  const offPend = await setState(false, true, 81);
  await shot("storage-offline-pending");
  check(L("offline, something waiting: Tap Sync now when you have signal"),
    offPend.text === MSG.offlinePending(81) && offPend.shown === offPend.text && /Tap Sync now when you have signal\.$/.test(offPend.text),
    JSON.stringify(offPend));

  const offIdle = await setState(false, false, 74);
  check(L("offline, nothing pending: same tidy note, no Tap Sync now"),
    offIdle.text === MSG.idle(74) && !/Tap Sync now/.test(offIdle.text),
    JSON.stringify(offIdle));

  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log((results.length - bad) + "/" + results.length + " passed");
if (bad) process.exit(1);
