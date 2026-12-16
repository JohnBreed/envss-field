/* v48.25.0 (10 Dec 2026 AWST) release tests:
   a CoC check-and-send: From fieldapp@ (Reply-To lab@), the Send card reads "ref" (never "id"), and a permission-denied / missing table keeps
     or turns the card off (so it stays hidden until John's grant, and turns off again after a rollback). The tick + blocking checks are
     covered end to end by work/v48-19/coc-send.test.mjs (run with this suite); the SQL by work/v48-25-0/sql.test.mjs; the worker by
     work/coc-send-worker/worker.test.mjs.
   b End-flow confirm is neutral ("Flowmeter / rotameter reads X L/min: confirm"); a 3-decimal end flow is kept as typed; 1 decimal still fine.
   c SRS / DMIRS location code + SEG blanks are counted only on mining (DMIRS) events, never on non-mining or old events, and never block STOP.
   Usage: ROOT=<repo> node work/v48-25-0/release.test.mjs [pixel7|chromebook]   Made-up data only; Supabase mocked in memory (no production reads or writes). */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/tmp/v4825-test-shots"; fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok, name }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 700) : "")); }
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ago = h => new Date(Date.now() - h * 3600e3).toISOString();

/* ---------- static ---------- */
const rd = f => fs.readFileSync(path.join(root, f), "utf8");
const html = rd("field.html"), sw = rd("sw-field.js"), nz = rd("noise.js"), core = rd("coc-send-core.js"), cs = rd("coc-send.js"), gs = rd("work/coc-send-worker/Code.gs"), lab = rd("lab-status.js");
check("APP_VERSION / title / header are 48.32.0 (storage hotfix on top of v48.25.0)", /const APP_VERSION = "48\.32\.0";/.test(html) && /<title>ENVSS Field v48\.32\.0<\/title>/.test(html) && /id="appVersion">v48\.32\.0</.test(html));
check("every ?v= script param is 48.32.0", !/\?v=48\.(1\d|2[0-5]\.0)"/.test(html) && (html.match(/\?v=48\.32\.0"/g) || []).length >= 10);
check("sw-field.js is v48.25.0 with cache envss-field-v48-25-0", /const VERSION = "48\.32\.0";/.test(sw) && /const CACHE = "envss-field-v48-32-0";/.test(sw));
check("noise.js and lab-status.js report 48.25.0", /const NOISE_VERSION = "48\.32\.0";/.test(nz) && /var VERSION = "48\.32\.0";/.test(lab));
check("changelog: v48.25.0 header comment and APP_VERSION note", /<!-- ENVSS Field v48\.25\.1 \(13 Dec 2026 AWST\): v48\.25\.1 = v48\.25\.0 \+ storage fix \(#62\)[\s\S]*v48\.25\.0 \(12 Dec 2026 AWST\): v48\.25\.0 = v48\.24\.0 /.test(html) && /chain of custody check-and-send switched on/.test(html) && /v48\.25\.0 = v48\.24\.0 \+ 9 Dec team field fixes/.test(html));
check("a: CoC sender is fieldapp@, Reply-To and results stay lab@", /fromAddress: "fieldapp@envss\.com\.au"/.test(core) && /replyTo: "lab@envss\.com\.au"/.test(core) && /resultsTo: "lab@envss\.com\.au"/.test(core));
check("a: the app reads envss_coc_sends through ref, never id", /envss_coc_sends\?select=ref&limit=1/.test(cs) && /envss_coc_sends\?select=ref,kind,status/.test(cs) && !/envss_coc_sends\?select=id/.test(cs));
check("a: worker sends From fieldapp@ (ENVSS Field App), Reply-To lab@, test kind only to fieldapp@", /var FROM_ADDR = "fieldapp@envss\.com\.au";/.test(gs) && /var FROM_NAME = "ENVSS Field App";/.test(gs) && /test: "fieldapp@envss\.com\.au"/.test(gs) && /var REPLY_TO = "lab@envss\.com\.au";/.test(gs));
check("a: tick + blocking-check gate still in coc-send.js (Send disabled until ticked, blocked while any block)", /csTick/.test(cs) && /csGo/.test(cs) && /blocks\.length/.test(cs));
check("b: no 'Rotameter reads' button text left", !/>Rotameter reads /.test(html) && (html.match(/Flowmeter \/ rotameter reads \$\{esc\((start|sf)\)\} L\/min: confirm/g) || []).length === 2);

const person = (first, last) => ({ first, last, sex: "male", sexSet: true, dob: "1985-03-04", dobD: "04", dobM: "03", dobY: "1985", occupation: "Fitter", company: "Acme Mining", hours: "12", daysOn: "8", daysOff: "6" });
const H = (id, ev, n, extra) => Object.assign({ id, eventId: ev, trainKind: "airborne_personal", mode: "personal", sampleNo: n, pouch: String(n), contaminantId: "INH", pumpSerial: "7700" + n, headId: "IESS-" + id, mediaId: "C-" + id,
  startFlow: "2.0", endFlow: "", rotameter: "FR4A40BNBN-NL-02", shiftDate: TODAY, shiftKind: "day", status: "running", startAt: ago(2), endAt: "", comments: "", location: "Bay " + n,
  person: person("Sam" + n, "Testone"), rpd: {}, hpd: {}, audit: [{ at: ago(2), action: "START pressed", detail: "" }] }, extra || {});
function fixture() {
  return {
    catalogs: { contaminants: [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }], pumps: [], fleetPumps: [], heads: [], dosimeters: [], occupations: [], respirators: [] },
    projects: [{ id: "p1", number: "0019925", name: "v48.25 test", source: "field", site: "Test site", client: "Acme" }],
    events: [{ id: "eH", projectId: "p1", code: "0019925-001", type: "hygiene", date: TODAY, stage: "planned", audit: [] },
      { id: "eMine", projectId: "p1", code: "0019925-002", type: "hygiene", date: TODAY, stage: "planned", audit: [], minesAct: true, minesRule: "dmirs-srs" },
      { id: "eNon", projectId: "p1", code: "0019925-003", type: "hygiene", date: TODAY, stage: "planned", audit: [], minesAct: false },
      { id: "eOld", projectId: "p1", code: "0019925-004", type: "hygiene", date: TODAY, stage: "planned", audit: [] }],
    trains: [H("h1", "eH", 1), H("h2", "eH", 2), H("h3", "eH", 3, { startFlow: "1.5" }),
      H("m1", "eMine", 11, { locationCode: "", seg: "" }), H("n1", "eNon", 21, { locationCode: "", seg: "" }), H("o1", "eOld", 31, { locationCode: "", seg: "", mineCodesOn: true })],
    fitReports: [], deletions: [], hires: [], _savedAt: new Date(Date.now() + 60000).toISOString()
  };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
async function boot(vp, mockOpts, before) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
  await page.setRequestInterception(true); const store = {}; page.store = store; page.mlog = mockSupabase(page, store, mockOpts || {});
  page.dialogs = []; page.on("dialog", async d => { page.dialogs.push(d.message()); await d.accept(); });
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  const fx = fixture(); await page.evaluate((d, b) => { localStorage.setItem("envss-field-next-v32", JSON.stringify(d)); if (b) localStorage.setItem("envss-coc-send-enabled-v1", "true"); }, fx, !!before);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  await page.evaluate(d => { db.projects = d.projects; db.events = d.events; db.trains = JSON.parse(JSON.stringify(d.trains)); db.fitReports = []; db.catalogs = Object.assign(db.catalogs || {}, d.catalogs); persist(); }, fx);
  await sleep(200); return page;
}
const T = (page, id) => page.evaluate(i => JSON.parse(JSON.stringify(db.trains.find(x => x.id === i))), id);
const open = async (page, id) => { await page.evaluate(i => openTrain(i), id); await sleep(400); };
const modal = page => page.evaluate(() => { const g = document.querySelector(".g19-modal"); if (g) return "g19:" + g.dataset.g19; if (document.getElementById("v488Modal")) return "v488"; if (document.querySelector('.cg-modal[data-cg="air"]')) return "rpd"; if (document.getElementById("v483NudgeOk")) return "v483laptop"; if (document.querySelector(".cg-modal")) return "cg"; return ""; });
async function stop(page, opts) {
  opts = opts || {}; const seen = [];
  await page.evaluate(() => { const b = document.querySelector('.cg-modal[data-cg="air"] #fuLater'); if (b) b.click(); }); await sleep(100);
  await page.evaluate(() => { const e = document.getElementById("btnStop"); if (e) e.scrollIntoView({ block: "center", behavior: "instant" }); }); await sleep(100);
  await page.click("#btnStop"); await sleep(300);
  for (let i = 0; i < 6; i++) {
    const m = await modal(page); if (!m) break; seen.push(m);
    if (opts.stopAt === m) return seen;
    if (m === "rpd") await page.click("#fuLater"); else if (m === "v488") await page.click("#v488No"); else if (m === "v483laptop") await page.click("#v483NudgeOk"); else if (m === "cg") break; else await page.click("#g19Yes");
    await sleep(350);
  }
  await sleep(300); return seen;
}

const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
for (const vp of vps) {
  const L = s => `[${vp}] ${s}`;
  /* ---------- a: Send card gate ---------- */
  { const p = await boot(vp, { tableStatus: { envss_coc_sends: 404 } });
    await p.evaluate(() => openEvent("eH")); await sleep(1200); await p.evaluate(() => cocSend.probe()); await p.evaluate(() => render()); await sleep(300);
    const st = await p.evaluate(() => ({ card: !!document.getElementById("cocSendCard"), on: cocSend.enabled() }));
    check(L("a: table not created yet (404): no Send card"), !st.card && st.on === false, JSON.stringify(st));
    await p.close(); }
  { const p = await boot(vp, { tableStatus: { envss_coc_sends: 403 } }, true);   /* the device had seen it on before: a revoke turns it off */
    await p.evaluate(() => openEvent("eH")); await sleep(600); await p.evaluate(() => cocSend.probe()); await p.evaluate(() => render()); await sleep(300);
    const st = await p.evaluate(() => ({ card: !!document.getElementById("cocSendCard"), on: cocSend.enabled(), ls: localStorage.getItem("envss-coc-send-enabled-v1") }));
    check(L("a: table there but no staff grant / grant revoked (403 permission denied): card off, even if it was on before"), !st.card && st.on === false && st.ls === "false", JSON.stringify(st));
    await p.close(); }
  { const p = await boot(vp, {});
    await p.evaluate(() => openEvent("eH")); await sleep(600); await p.evaluate(() => cocSend.probe()); await p.evaluate(() => render()); await sleep(800);
    const st = await p.evaluate(() => ({ card: !!document.getElementById("cocSendCard"), on: cocSend.enabled(), from: ENVSS_COC.cfg().fromAddress, reply: ENVSS_COC.cfg().replyTo }));
    const gets = p.mlog.filter(l => /envss_coc_sends/.test(l) && /^GET/.test(l));
    check(L("a: granted: Send card shows; From fieldapp@, Reply-To lab@"), st.card && st.on === true && st.from === "fieldapp@envss.com.au" && st.reply === "lab@envss.com.au", JSON.stringify(st));
    check(L("a: every read of envss_coc_sends asks for ref, none for id"), gets.length >= 1 && gets.every(l => /select=ref/.test(l)) && !gets.some(l => /select=id/.test(l)), JSON.stringify(gets));
    check(L("a: no page errors"), p.errs.length === 0, JSON.stringify(p.errs));
    await p.close(); }

  /* ---------- b + c ---------- */
  const page = await boot(vp, {});
  await open(page, "h1");
  let seen = await stop(page, { stopAt: "v488" });
  const tx = await page.evaluate(() => ({ read: (document.getElementById("v488Read") || {}).textContent || "", btn: (document.getElementById("v488No") || {}).textContent || "" }));
  check(L("b: STOP question tells the tech to read the flowmeter (e.g. SKC Chek-Mate) or rotameter"), seen.includes("v488") && /flowmeter/i.test(tx.read) && /Chek-Mate/.test(tx.read) && /rotameter/i.test(tx.read) && /3 decimals/.test(tx.read), JSON.stringify(tx));
  check(L("b: confirm button reads 'Flowmeter / rotameter reads 2.0 L/min: confirm'"), tx.btn.trim() === "Flowmeter / rotameter reads 2.0 L/min: confirm", tx.btn);
  await page.evaluate(() => { const e = document.getElementById("v488End"); e.value = "2.015"; e.dispatchEvent(new Event("input", { bubbles: true })); }); await sleep(150);
  await page.click("#v488Save"); await sleep(500);
  for (let i = 0; i < 4; i++) { const m = await modal(page); if (!m) break; if (m === "rpd") await page.click("#fuLater"); else if (m === "v483laptop") await page.click("#v483NudgeOk"); else if (/^g19/.test(m)) await page.click("#g19Yes"); else break; await sleep(300); }
  let t = await T(page, "h1");
  check(L("b: a 3-decimal end flow (2.015) is kept exactly as typed and the sample stops"), t.endFlow === "2.015" && t.status === "ended" && t.endFlowBasis === "measured", JSON.stringify([t.endFlow, t.status, t.endFlowBasis]));
  await open(page, "h2"); seen = await stop(page, { stopAt: "v488" });
  await page.evaluate(() => { const e = document.getElementById("v488End"); e.value = "1.9"; e.dispatchEvent(new Event("input", { bubbles: true })); }); await sleep(150);
  await page.click("#v488Save"); await sleep(500);
  for (let i = 0; i < 4; i++) { const m = await modal(page); if (!m) break; if (m === "rpd") await page.click("#fuLater"); else if (m === "v483laptop") await page.click("#v483NudgeOk"); else if (/^g19/.test(m)) await page.click("#g19Yes"); else break; await sleep(300); }
  t = await T(page, "h2");
  check(L("b: 1 decimal still fine (3 decimals allowed, never required)"), t.endFlow === "1.9" && t.status === "ended", JSON.stringify([t.endFlow, t.status]));
  await open(page, "h3"); seen = await stop(page);
  t = await T(page, "h3");
  check(L("b: tapping confirm records the start flow and an audit line naming flowmeter / rotameter"), t.endFlow === "1.5" && t.status === "ended" && (t.audit || []).some(a => /flowmeter \/ rotameter reads 1\.5 L\/min/.test(a.detail || "")), JSON.stringify((t.audit || []).map(a => a.detail).slice(-4)));
  await page.screenshot({ path: path.join(OUT, `b-endflow-${vp}.png`) });

  /* c: mining event: SRS fields shown and blanks counted; STOP not blocked */
  await open(page, "m1");
  let d = await page.evaluate(() => ({ loc: !!document.getElementById("locSearch"), items: detailItems().filter(i => i.srs).map(i => i.label + ":" + i.ok), sum: (document.getElementById("qSummary") || {}).textContent || "" }));
  check(L("c: mining (DMIRS) job: SRS location code + SEG shown and counted as blank details"), d.loc && d.items.includes("Location code (SRS):false") && d.items.includes("SEG:false"), JSON.stringify(d));
  seen = await stop(page);
  t = await T(page, "m1");
  check(L("c: mining job: STOP is never blocked by a blank location code / SEG"), t.status === "ended" && !!t.endAt && !seen.some(s => /srs|loc/i.test(s)), JSON.stringify([t.status, seen]));
  await page.screenshot({ path: path.join(OUT, `c-mining-${vp}.png`) });
  /* non-mining */
  await open(page, "n1");
  d = await page.evaluate(() => ({ loc: !!document.getElementById("locSearch"), seg: !!document.getElementById("seg"), items: detailItems().filter(i => i.srs || /SRS|SEG|IRSST/.test(i.label)).map(i => i.label), sum: (document.getElementById("qSummary") || {}).textContent || "" }));
  check(L("c: non-mining job: no SRS fields, nothing SRS counted or flagged"), !d.loc && !d.seg && d.items.length === 0 && !/Location code|SEG/.test(d.sum), JSON.stringify(d));
  seen = await stop(page); t = await T(page, "n1");
  check(L("c: non-mining job: STOP works"), t.status === "ended", t.status);
  /* old event (Mining job? never answered) with the optional SRS box ticked open */
  await open(page, "o1");
  d = await page.evaluate(() => { const b = document.getElementById("mineBox"); if (b) b.style.display = ""; return { box: !!b, items: detailItems().filter(i => i.srs || /SRS|SEG|IRSST/.test(i.label)).map(i => i.label) }; });
  check(L("c: old event (not marked mining): optional SRS box never counts blanks"), d.box && d.items.length === 0, JSON.stringify(d));
  seen = await stop(page); t = await T(page, "o1");
  check(L("c: old event: STOP works"), t.status === "ended", t.status);
  check(L("no page errors"), page.errs.length === 0, JSON.stringify(page.errs));
  await page.close();
}
await browser.close(); server.close();
const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0);
