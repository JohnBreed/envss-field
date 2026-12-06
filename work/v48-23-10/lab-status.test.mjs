/* v48.23.10 lab-stage chips: browser test on the sanitised live copy of 0019406-001 (9 samples, Envirolab Perth PHK2288 at the lab)
   and 0019064-001 (28 samples, Envirolab Sydney 422654 results in, report drafted). Lab rows are the runner's backfill output
   (work/v48-23-10/backfill/lab-status.json), plus an ALS row and a superseded row that must NOT show. Supabase is mocked in memory.
   Usage: ROOT=<worktree> node work/v48-23-10/lab-status.test.mjs [pixel7|chromebook]
          SHOTS=<dir> adds screenshots. BEFORE=1 (run against the v48.23.9 worktree) only takes the screenshots, no asserts. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700) : "")); }
const BEFORE = !!process.env.BEFORE, SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "fixture.json"), "utf8"));
const LAB = JSON.parse(fs.readFileSync(path.join(HERE, "backfill/lab-status.json"), "utf8"));
const NOW = new Date().toISOString();
const E406 = "e8jj1syj", E064 = "epspr66m", P406 = "podio-3392089404", P064 = "podio-3372717281";
const T202 = "tuxei6wo", T123 = "ti7782ix", T22 = "toss1lay";
function store(opts = {}) {
  const lab = LAB.rows.map(r => Object.assign({}, r));
  /* must be ignored: ALS (no parser yet) and a superseded row */
  lab.push({ id: "s:tuxei6wo:ALS1:results_received", row_kind: "sample", train_id: T202, job_number: "0019406", lab: "ALS Perth", batch: "EP2601234", stage: "results_received", flags: [], superseded_at: null, updated_at: NOW });
  lab.push({ id: "s:tuxei6wo:PHK2288:results_received", row_kind: "sample", train_id: T202, job_number: "0019406", lab: "Envirolab Perth", batch: "PHK2288", stage: "results_received", flags: [], superseded_at: NOW, updated_at: NOW });
  return {
    envss_projects: new Map(FX.projects.map(p => [p.id, { id: p.id, payload: Object.assign({ controller: "Field Tech", site: "Site" }, p), updated_at: NOW }])),
    envss_events: new Map(FX.events.map(e => [e.id, { id: e.id, project_id: e.projectId, payload: e, updated_at: NOW }])),
    envss_trains: new Map(FX.trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(),
    envss_lab_status: new Map(opts.noLab ? [] : lab.map(r => [r.id, r])),
    envss_lab_events: new Map(opts.noLab ? [] : LAB.events.map(e => [e.event_id, e]))
  };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];

async function open(vp, st, mopts) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  const mlog = mockSupabase(page, st, mopts || {}); page.on("dialog", d => d.accept());
  page.labUrls = []; page.on("request", r => { if (/\/rest\/v1\/envss_lab_/.test(r.url())) page.labUrls.push(r.method() + " " + decodeURIComponent(r.url().split(".co")[1])); });
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
  if (!BEFORE) { await page.evaluate(() => window.envssLab && envssLab.refresh(true)); await sleep(600); }
  return { ctx, page, mlog };
}
const go = async (page, js) => { await page.evaluate(js); await page.evaluate(() => scrollTo(0, 0)); await sleep(700); };
const rowsInfo = page => page.evaluate(() => [...document.querySelectorAll('#app .train[onclick^="openTrain("]')].map(r => {
  const id = /openTrain\('([^']+)'\)/.exec(r.getAttribute("onclick"))[1];
  const bd = r.querySelector(".badge"), ch = r.querySelector(".lab-chip"), fl = r.querySelector(".lab-flag"), title = r.querySelector(".row-title");
  const rr = r.getBoundingClientRect(), cr = ch && ch.getBoundingClientRect(), br = bd && bd.getBoundingClientRect(), tr = title && title.getBoundingClientRect();
  const inside = x => !x || (x.left >= rr.left - 1 && x.right <= rr.right + 1 && x.top >= rr.top - 1 && x.bottom <= rr.bottom + 1);
  const overlap = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  return { id, badge: bd ? bd.className + "|" + bd.textContent.trim() : "", chip: ch ? ch.textContent.trim() : "", flag: fl ? fl.textContent.trim() : "",
    inside: inside(cr) && inside(br), overlap: !!(overlap(cr, br) || overlap(cr, tr) || overlap(br, tr)) };
}));
const shot = async (page, n, vp) => { if (SHOTS) await page.screenshot({ path: SHOTS + "/" + n + "-" + vp + ".png", fullPage: false }); };
const scrollTo = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: "center" }); }, sel);

for (const vp of vps) {
  const L = s => vp + ": " + s;
  const st = store();
  const { ctx, page, mlog } = await open(vp, st);
  /* the screens: project card, event pages, sample pages */
  await go(page, `openProject("${P406}")`); await shot(page, "project-0019406", vp);
  const card406 = BEFORE ? "" : await page.evaluate(id => { const c = document.querySelector(`[onclick="openEvent('${id}')"] .ev-badges`); return c ? c.innerText : ""; }, E406);
  await go(page, `openProject("${P064}")`); await shot(page, "project-0019064", vp);
  const card064 = BEFORE ? "" : await page.evaluate(id => { const c = document.querySelector(`[onclick="openEvent('${id}')"] .ev-badges`); return c ? c.innerText : ""; }, E064);
  await go(page, `openEvent("${E406}")`); await shot(page, "event-0019406", vp);
  await scrollTo(page, `[onclick="openTrain('${T123}')"]`); await sleep(300); await shot(page, "event-0019406-blanks", vp);
  const r406 = await rowsInfo(page);
  const head406 = await page.evaluate(() => { const e = document.querySelector("#app .ev-badges"); return e ? e.innerText : ""; });
  const filt406 = await page.evaluate(() => (document.getElementById("sampleFilters") || {}).innerText || "");
  await go(page, `openEvent("${E064}")`); await shot(page, "event-0019064", vp);
  const r064 = await rowsInfo(page);
  const head064 = await page.evaluate(() => { const e = document.querySelector("#app .ev-badges"); return e ? e.innerText : ""; });
  const note064 = await page.evaluate(() => (document.querySelector("#app .lab-note") || {}).innerText || "");
  await scrollTo(page, `[onclick="openTrain('${T22}')"]`); await sleep(300); await shot(page, "event-0019064-sample22", vp);
  await go(page, `openTrain("${T22}")`); await page.evaluate(() => scrollTo(0, 0)); await sleep(200); await shot(page, "sample-0019064-22", vp);
  const s22 = await page.evaluate(() => ({ chip: (document.querySelector("#app .lab-chip") || {}).innerText || "", note: (document.querySelector("#app .lab-note") || {}).innerText || "", first: (document.querySelector("#app .badge") || {}).className || "" }));
  await go(page, `openTrain("${T123}")`); await page.evaluate(() => scrollTo(0, 0)); await sleep(200); await shot(page, "sample-0019406-IESS123-blank", vp);
  const s123 = await page.evaluate(() => (document.querySelector("#app .lab-chip") || {}).innerText || "");
  if (BEFORE) { console.log(L("before shots taken")); await ctx.close(); continue; }

  check(L("running v48.23.10 (or its .1 follow-up) with lab-status.js"), await page.evaluate(() => /^48\.23\.10(\.1)?$/.test(APP_VERSION) && window.envssLab && envssLab.version === APP_VERSION));
  const sampleRows406 = r406.filter(r => r.chip);
  check(L("0019406: all 9 samples show 'At lab · PHK2288 · due 8 Dec'"), r406.length === 9 && r406.every(r => r.chip === "At lab · PHK2288 · due 8 Dec"), r406.map(r => r.chip));
  check(L("0019406: blanks IESS123 / IESS130 (kind blank, mode personal) show At lab"), r406.filter(r => r.id === T123 || r.id === "trej1gg6").every(r => r.chip.startsWith("At lab")) && s123.startsWith("At lab"), s123);
  check(L("0019406: ALS row and superseded results row ignored (IESS202 still At lab)"), (r406.find(r => r.id === T202) || {}).chip === "At lab · PHK2288 · due 8 Dec");
  check(L("0019406 event header: CoC created 27 Nov + At lab chip"), /CoC created 27 Nov/.test(head406) && /At lab · PHK2288 · due 8 Dec/.test(head406), head406);
  check(L("0019406 project card: one lab chip (At lab)"), /At lab · PHK2288 · due 8 Dec/.test(card406) && !/CoC/.test(card406), card406);
  check(L("0019064: all 28 samples show 'Results received · 422654'"), r064.length === 28 && r064.every(r => r.chip === "Results received · 422654"), r064.map(r => r.chip));
  check(L("0019064: no CoC chip (only 'Create COC blocked' in the audit)"), !/CoC/.test(head064) && !/CoC/.test(card064), head064);
  check(L("0019064 event header: Results received + Report drafted"), /Results received · 422654/.test(head064) && /Report drafted/.test(head064), head064);
  check(L("0019064 project card: Report drafted"), /Report drafted/.test(card064), card064);
  check(L("0019064 sample 22: lab check flag on the row, receipt 274545 explained on event and sample page"), (r064.find(r => r.id === T22) || {}).flag === "⚠ lab check" && /274545/.test(note064) && /274545/.test(s22.note) && s22.chip === "Results received · 422654", { note064, s22 });
  check(L("0019064: only sample 22 carries a row flag (accepted leading-zero notes on blanks 13/14 stay quiet)"), r064.filter(r => r.flag).length === 1 && !/Leading zero/.test(note064), r064.filter(r => r.flag).map(r => r.id));
  check(L("sample page: the first #app .badge is still the field badge (v41 status painter target)"), /\bs-/.test(s22.first) && !/lab-chip/.test(s22.first), s22.first);
  check(L("no chip clipped outside its row and no overlap with the title or field badge"), r406.concat(r064).every(r => r.inside && !r.overlap), r406.concat(r064).filter(r => !r.inside || r.overlap));
  check(L("no horizontal scroll"), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  /* field badge and filter counts are exactly what v48.23.9 shows: compare with chips switched off on the same page */
  await page.evaluate(() => { ENVSS_CONFIG.labChips = false; }); await go(page, `openEvent("${E406}")`);
  const r406off = await rowsInfo(page); const filtOff = await page.evaluate(() => (document.getElementById("sampleFilters") || {}).innerText || "");
  await go(page, `openEvent("${E064}")`); const r064off = await rowsInfo(page);
  await page.evaluate(() => { ENVSS_CONFIG.labChips = true; }); await go(page, "render()");
  check(L("field badges identical with chips on and off (displayStatus / badge untouched)"), JSON.stringify(r406.map(r => r.badge)) === JSON.stringify(r406off.map(r => r.badge)) && JSON.stringify(r064.map(r => r.badge)) === JSON.stringify(r064off.map(r => r.badge)) && r406off.every(r => !r.chip), { a: r406.map(r => r.badge), b: r406off.map(r => r.badge) });
  check(L("sample filter counts unchanged"), filt406 === filtOff, [filt406, filtOff]);
  /* data safety */
  const writes = mlog.filter(l => /^(POST|PATCH|DELETE|PUT) /.test(l) && /envss_lab/.test(l));
  check(L("no writes to envss_lab_status / envss_lab_events"), writes.length === 0, writes);
  check(L("lab tables read with GET and superseded_at=is.null"), page.labUrls.some(l => /^GET \/rest\/v1\/envss_lab_status\?select=.*&superseded_at=is\.null&job_number=in\.\(0019064,0019406\)/.test(l)) && page.labUrls.every(l => /^(GET|OPTIONS) /.test(l)), page.labUrls.slice(0, 4));
  const dbJson = await page.evaluate(() => JSON.stringify(db));
  check(L("no lab data in db (device sync payloads)"), !/PHK2288|422654|lab_no|results_received/.test(dbJson));
  const pushed = JSON.stringify([...st.envss_trains.values(), ...st.envss_events.values()].map(r => r.payload));
  check(L("no lab data in the mocked envss_trains / envss_events payloads"), !/PHK2288|422654|lab_no|results_received/.test(pushed));
  /* offline: chips come from the device cache */
  st.offline = true; await page.reload({ waitUntil: "domcontentloaded" }); await sleep(2500);
  await go(page, `openEvent("${E064}")`);
  const rOff = await rowsInfo(page);
  check(L("offline reload: chips from the device cache"), rOff.length === 28 && rOff.every(r => r.chip === "Results received · 422654"), rOff.map(r => r.chip));
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();

  /* SQL not applied yet: tables answer 404 -> field badge only, no errors */
  const st2 = store({ noLab: true });
  const b = await open(vp, st2, { tableStatus: { envss_lab_status: 404, envss_lab_events: 404 } });
  await go(b.page, `openEvent("${E406}")`);
  const r404 = await rowsInfo(b.page);
  const s404 = await b.page.evaluate(() => ({ missing: envssLab.state.missing, err: envssLab.state.lastError }));
  check(L("SQL not applied (404): field badge only, no chips, fails open"), r404.length === 9 && r404.every(r => !r.chip && r.badge) && s404.missing, s404);
  await shot(b.page, "event-0019406-sql-not-applied", vp);
  check(L("SQL not applied: no page errors"), b.page.errs.length === 0, b.page.errs);
  await b.ctx.close();
}
await browser.close(); server.close();
const fails = results.filter(r => !r.ok).length;
if (!BEFORE) fs.writeFileSync(path.join(HERE, "test-results-" + (process.argv[2] || "all") + ".json"), JSON.stringify({ when: NOW, fails, results }, null, 1));
console.log(BEFORE ? "before shots done" : fails ? fails + " FAILED of " + results.length : "ALL PASS (" + results.length + ")");
process.exit(fails ? 1 : 0);
