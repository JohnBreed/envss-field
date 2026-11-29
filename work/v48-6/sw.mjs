/* Service worker check (first written for v48.8; v48.19: the expected version and cache name are read from the checkout's
   field.html / sw-field.js instead of being pinned): the single envss-field-v{X-Y} cache holds field.html and work/projlist/review.js;
   offline reload still loads the current version with the Layout A project list. Supabase and the CDN are mapped to a dead port.
   Usage: SRC=<checkout> node work/v48-6/sw.mjs [chromebook|pixel7] */
import { execSync } from "child_process";
import fs from "fs";
const src = process.env.SRC || "/workspace/envss-li";
const VER = (fs.readFileSync(src + "/field.html", "utf8").match(/const APP_VERSION = "([^"]+)"/) || [])[1];
const CACHE = (fs.readFileSync(src + "/sw-field.js", "utf8").match(/const CACHE = "([^"]+)"/) || [])[1];
const tmp = "/tmp/v487-swroot-" + process.pid;
/* v48.19: copy the whole checkout (minus .git) so every precached asset (vent.js, CoC, HPD, fit-test, assets/vent) is there and install succeeds */
execSync(`rm -rf ${tmp} && mkdir -p ${tmp} && cd ${src} && tar --exclude=.git --exclude=node_modules -cf - . | tar -xf - -C ${tmp}`);
process.env.ROOT = tmp;
const { serve, launch, VIEWPORTS, sleep, SESSION } = await import("./harness.mjs");
const vp = process.argv[2] || "chromebook";
const { server, base } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9,MAP cdn.jsdelivr.net 127.0.0.1:9"]);
const page = await browser.newPage();
await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
const errs = []; page.on("pageerror", e => errs.push(String(e)));
const res = []; let f = 0; const ok = (n, c, x) => { res.push((c ? "PASS " : "FAIL ") + `[${vp}] ` + n + (x && !c ? " — " + x : "")); if (!c) f++; };
await page.goto(base + "/field.html", { waitUntil: "load" });
await page.evaluate(SESSION);
await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await sleep(2000);
await page.reload({ waitUntil: "load" }); await sleep(1500);
ok("service worker controls field.html", await page.evaluate(() => !!navigator.serviceWorker.controller));
const keys = await page.evaluate(async (CACHE) => { const n = await caches.keys(); const c = await caches.open(CACHE); return { names: n, urls: (await c.keys()).map(r => r.url.replace(location.origin, "")) }; }, CACHE);
ok("cache is " + CACHE + " only", keys.names.filter(k => k.startsWith("envss-field-")).join() === CACHE, keys.names.join());
ok("cache holds field.html and work/projlist/review.js", keys.urls.includes("/field.html") && keys.urls.includes("/work/projlist/review.js"), keys.urls.join(" "));
await page.setOfflineMode(true);
await page.reload({ waitUntil: "load" }).catch(e => errs.push("reload " + e.message)); await sleep(1500);
const off = await page.evaluate(() => ({ app: typeof APP_VERSION !== "undefined" ? APP_VERSION : "", title: document.title, head: (document.getElementById("appVersion") || {}).textContent, plr: !!window.__envssProjlistReview, link: !!window.v486 })).catch(e => ({ err: String(e) }));
ok("offline reload: v" + VER + " page, header and title, project list (review.js) and linked samples loaded", off.app === VER && off.title === "ENVSS Field v" + VER && off.head === "v" + VER && off.plr && off.link, JSON.stringify(off));
ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
console.log(res.join("\n") + `\n${res.length - f}/${res.length} passed`);
await browser.close(); server.close(); execSync(`rm -rf ${tmp}`); process.exit(f ? 1 : 0);
