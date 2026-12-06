/* v48.23.10.1 project-level lab status: browser test.
   Real data: 0019406 (9 samples, Envirolab Perth PHK2288 at the lab) and 0019064 (28 samples, results in, report drafted) from the v48.23.10 sanitised
   fixture + the runner's backfill output. Synthetic projects (cloned from real complete static trains) cover the other roll-up cases.
   Sign-in and Supabase are mocked in memory; Podio is never called.
   Usage: ROOT=<worktree> node work/v48-23-10-1/rollup.test.mjs [pixel7|chromebook]
          SHOTS=<dir> adds screenshots. BEFORE=1 (run against the v48.23.10 worktree) only takes the screenshots, no asserts. */
import fs from "fs";
import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 700) : "")); }
const BEFORE = !!process.env.BEFORE, SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const FX = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/fixture.json"), "utf8"));
const LAB = JSON.parse(fs.readFileSync(path.join(HERE, "../v48-23-10/backfill/lab-status.json"), "utf8"));
const NOW = new Date().toISOString();
const TODAY = "2026-12-07";               // pinned "today" (AWST) for the day counts
const E406 = "e8jj1syj", E064 = "epspr66m", P406 = "podio-3392089404", P064 = "podio-3372717281";
const TPL = FX.trains.filter(t => t.eventId === E406 && t.trainKind === "airborne_personal").slice(0, 4);
const tpl = FX.events.find(e => e.id === E406);

/* synthetic projects: [job, status, [events: [coc ISO | null, nTrains, rowStage[] ]]] */
const SYN = [
  { job: "0019500", status: "In Progress", evs: [{ coc: null, n: 3 }] },                                                     // field work only, no lab rows
  { job: "0018637", status: "Lab Results Pending", evs: [] },                                                                // no field events at all, Podio says lab pending
  { job: "0019501", status: "Lab Results Pending", evs: [{ coc: "2026-12-02T08:00:00Z", n: 3 }, { coc: "2026-12-01T08:00:00Z", n: 3, rows: ["at_lab", "at_lab", "at_lab"], batch: "PHK3001" }, { coc: "2026-12-01T08:00:00Z", n: 3, rows: ["results_received", "results_received", "results_received"], batch: "PHK3002" }] },
  { job: "0019502", status: "In Progress", evs: [{ coc: "2026-12-04T08:00:00Z", n: 3 }, { coc: "2026-12-06T08:00:00Z", n: 3 }] },    // 3 and 1 days
  { job: "0019507", status: "In Progress", evs: [{ coc: "2026-12-06T08:00:00Z", n: 3 }] },                                    // 1 day: under the flag
  { job: "0019503", status: "Lab Results Pending", evs: [{ coc: "2026-12-02T08:00:00Z", n: 4, rows: ["at_lab", "at_lab", "at_lab"], batch: "PHK3003", due: "2026-12-10" }] },
  { job: "0019504", status: "Lab Results Pending", evs: [{ coc: "2026-12-02T08:00:00Z", n: 4, rows: ["results_received", "results_received", "at_lab", "at_lab"], batch: "PHK3004" }] },
  { job: "0019505", status: "Lab Results Pending", evs: [{ coc: "2026-12-02T08:00:00Z", n: 3, rows: ["results_received", "results_received", "results_received"], batch: "PHK3005" }] },
  { job: "0019506", status: "Report Pending", evs: [{ coc: null, n: 3 }] },                                                   // report stage from Podio only
  { job: "0019508", status: "Lab Results Pending", evs: [{ coc: "2026-12-02T08:00:00Z", n: 3 }] }                              // Podio says lab pending, app has no rows yet
];
function build(opts = {}) {
  const projects = FX.projects.map(p => Object.assign({ controller: "Field Tech", site: "Site" }, p));
  const events = FX.events.slice(), trains = FX.trains.slice(), lab = LAB.rows.map(r => Object.assign({}, r)), levs = LAB.events.map(e => Object.assign({}, e));
  let k = 0;
  SYN.forEach((s, si) => {
    const pid = "podio-90000" + si;
    projects.push({ id: pid, number: s.job, name: s.job + "-001-Test Client-HYG-ACA-Synthetic Site " + s.job, source: "podio", status: s.status, active: true, podioItemId: "90000" + si, controller: "Field Tech", site: "Synthetic" });
    s.evs.forEach((e, ei) => {
      const eid = "ev" + si + "x" + ei;
      const audit = [{ at: "2026-12-01T01:00:00Z", field: "event", action: "Marked event complete", detail: "All samples complete", who: "Field Tech" }];
      if (e.coc) audit.push({ at: e.coc, field: "event", action: "Create COC", detail: "Envirolab Form 302 downloaded", who: "Field Tech" });
      events.push(Object.assign({}, tpl, { id: eid, projectId: pid, code: s.job + "-00" + (ei + 1), podioItemId: "9100" + si + ei, audit }));
      for (let i = 0; i < e.n; i++) {
        const tid = "tz" + (++k), src = TPL[i % TPL.length];
        trains.push(Object.assign({}, src, { id: tid, eventId: eid, mediaId: "ZZ" + k, sampleNo: i + 1 }));
        if (e.rows && e.rows[i]) lab.push({ id: "s:" + tid + ":" + e.batch + ":" + e.rows[i], row_kind: "sample", train_id: tid, event_id: eid, event_code: s.job + "-00" + (ei + 1), job_number: s.job, field_id: "ZZ" + k, sample_no: String(i + 1), lab: "Envirolab Perth", batch: e.batch, lab_no: e.batch + "-0" + (i + 1), stage: e.rows[i], received_on: "2026-12-03", due_on: e.rows[i] === "at_lab" ? (e.due || "2026-12-09") : null, results_at: e.rows[i] === "results_received" ? "2026-12-05T01:00:00Z" : null, flags: [], superseded_at: null, updated_at: NOW });
      }
    });
  });
  return {
    envss_projects: new Map(projects.map(p => [p.id, { id: p.id, payload: p, updated_at: NOW }])),
    envss_events: new Map(events.map(e => [e.id, { id: e.id, project_id: e.projectId, payload: e, updated_at: NOW }])),
    envss_trains: new Map(trains.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(),
    envss_lab_status: new Map(opts.noLab ? [] : lab.map(r => [r.id, r])),
    envss_lab_events: new Map(opts.noLab ? [] : levs.map(e => [e.event_id, e]))
  };
}
const pidOf = job => job === "0019406" ? P406 : job === "0019064" ? P064 : "podio-90000" + SYN.findIndex(s => s.job === job);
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
  await page.evaluate(t => { window.ENVSS_LAB_TODAY = t; }, TODAY);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2500);
  await page.evaluate(t => { window.ENVSS_LAB_TODAY = t; }, TODAY);
  if (!BEFORE) { await page.evaluate(() => window.envssLab && envssLab.refresh(true)); await sleep(600); }
  return { ctx, page, mlog };
}
const home = async page => { await page.evaluate(() => { view.page = "dash"; view.plrOpen = ""; view.plrHideNone = false; view.plrCollapse = { nodate: true, test: true }; render(); window.scrollTo(0, 0); }); await sleep(700); };
const proj = async (page, id) => { await page.evaluate(i => { openProject(i); window.scrollTo(0, 0); }, id); await sleep(700); };
const card = (page, job) => page.evaluate(j => {
  const c = [...document.querySelectorAll(".plr-card")].find(x => ((x.querySelector(".brand-type") || {}).textContent || "").slice(0, 7) === j); if (!c) return null;
  const lp = c.querySelector(".lab-proj"), ch = lp && lp.querySelector(".lab-chip"), r = c.getBoundingClientRect();
  const kids = lp ? [...lp.children].map(e => e.getBoundingClientRect()) : [];
  const inside = kids.every(b => b.left >= r.left - 1 && b.right <= r.right + 1);
  const badge = c.querySelector(".plr-right .badge");
  return { group: c.closest(".plr-group").getAttribute("data-plr-group"), chip: ch ? ch.textContent.trim() : "", cls: ch ? ch.className : "", flags: lp ? [...lp.querySelectorAll(".lab-flag")].map(e => e.textContent.trim()) : [], has: !!lp, inside, badge: badge ? badge.className + "|" + badge.textContent.trim() : "" };
}, job);
const head = page => page.evaluate(() => {
  const lp = document.querySelector("#app .lab-proj-head"), ch = lp && lp.querySelector(".lab-chip"), nm = document.querySelector("#app .proj-name");
  return { has: !!lp, chip: ch ? ch.textContent.trim() : "", cls: ch ? ch.className : "", flags: lp ? [...lp.querySelectorAll(".lab-flag")].map(e => e.textContent.trim()) : [], line: lp && lp.querySelector(".lab-proj-line") ? lp.querySelector(".lab-proj-line").textContent.trim() : "",
    after: !!(lp && nm && nm.nextElementSibling === lp), evBadges: [...document.querySelectorAll("#app .ev-badges")].map(e => e.innerText.replace(/\s+/g, " ").trim()) };
});
const groupOrder = (page, key) => page.evaluate(k => [...document.querySelectorAll('.plr-group[data-plr-group="' + k + '"] .plr-card .brand-type')].map(e => e.textContent.slice(0, 7)), key);
const grpHead = page => page.evaluate(() => { const g = document.querySelector('.plr-group[data-plr-group="lab"] .plr-head'); const s = g && g.querySelector(".lab-grp"); const h3 = g && g.querySelector("h3"); const r = g && g.getBoundingClientRect(); return { text: s ? s.textContent : "", count: g ? g.querySelector(".plr-count").textContent : "", title: h3 ? h3.textContent : "", fits: !g || g.scrollWidth <= g.clientWidth + 1 }; });
const shot = async (page, n, vp) => { if (SHOTS) await page.screenshot({ path: SHOTS + "/" + n + "-" + vp + ".png", fullPage: false }); };
const shotGroup = async (page, n, vp) => { await page.evaluate(() => { const e = document.querySelector('.plr-group[data-plr-group="lab"]'); if (e) { e.scrollIntoView({ block: "start" }); window.scrollBy(0, -110); } }); await sleep(300); await shot(page, n, vp); };

for (const vp of vps) {
  const L = s => vp + ": " + s;
  const st = build();
  const { ctx, page, mlog } = await open(vp, st);
  /* screenshots: home list lab group, then the three project pages */
  await home(page); await shotGroup(page, "home-awaiting-lab-group", vp);
  const gOrder = BEFORE ? [] : await groupOrder(page, "lab");
  await proj(page, P064); await shot(page, "project-0019064", vp);
  await proj(page, P406); await shot(page, "project-0019406", vp);
  await proj(page, pidOf("0019500")); await shot(page, "project-no-lab-0019500", vp);
  if (BEFORE) { console.log(L("before shots taken")); await ctx.close(); continue; }

  check(L("running v48.23.10.1 with lab-status.js"), await page.evaluate(() => APP_VERSION === "48.23.10.1" && window.envssLab && envssLab.version === "48.23.10.1" && typeof envssLab.projectSummary === "function"));
  /* ---- home cards ---- */
  await home(page);
  const C = {}; for (const j of ["0019406", "0019064", "0018637", "0019500", "0019501", "0019502", "0019507", "0019503", "0019504", "0019505", "0019506", "0019508"]) C[j] = await card(page, j);
  check(L("0019406 card: At lab · PHK2288 · due 8 Dec, no flag"), C["0019406"].chip === "At lab · PHK2288 · due 8 Dec" && !C["0019406"].flags.length && /l-at/.test(C["0019406"].cls), C["0019406"]);
  check(L("0019064 card: Report drafted (Podio project status Report Pending) + ⚠ lab check (sample 22 receipt typo)"), C["0019064"].chip === "Report drafted" && /l-drafted/.test(C["0019064"].cls) && C["0019064"].flags.join() === "⚠ lab check", C["0019064"]);
  check(L("0018637 (no field events, Podio Lab Results Pending): muted 'Lab results pending · Podio'"), C["0018637"].chip === "Lab results pending · Podio" && /l-podio/.test(C["0018637"].cls), C["0018637"]);
  check(L("0019500 (field work only, no lab rows, no CoC): no lab chip at all"), C["0019500"] && !C["0019500"].has, C["0019500"]);
  check(L("0019501 (3 events: awaiting / at lab / results in): 'Awaiting lab · 1 of 3 events' + ⚠ 5 days"), C["0019501"].chip === "Awaiting lab · 1 of 3 events" && C["0019501"].flags.join("|") === "⚠ awaiting lab 5 days", C["0019501"]);
  check(L("0019502 (two events awaiting, CoCs 3 and 1 days old): 'Awaiting lab · 2 of 2 events' + ⚠ 3 days (oldest)"), C["0019502"].chip === "Awaiting lab · 2 of 2 events" && C["0019502"].flags.join("|") === "⚠ awaiting lab 3 days", C["0019502"]);
  check(L("0019507 (CoC 1 day ago): 'Awaiting lab · 3 samples', under the 2-day flag"), C["0019507"].chip === "Awaiting lab · 3 samples" && !C["0019507"].flags.length, C["0019507"]);
  check(L("0019503 (3 of 4 receipted): 'At lab · PHK3003 · 3/4 receipted' + ⚠ 1 sample not on receipt"), C["0019503"].chip === "At lab · PHK3003 · 3/4 receipted" && C["0019503"].flags.join("|") === "⚠ 1 sample not on receipt", C["0019503"]);
  check(L("0019504 (2 of 4 results): 'At lab · PHK3004 · 2/4 results'"), C["0019504"].chip === "At lab · PHK3004 · 2/4 results" && !C["0019504"].flags.length, C["0019504"]);
  check(L("0019505 (all results): 'Results in 3/3'"), C["0019505"].chip === "Results in 3/3" && /l-results/.test(C["0019505"].cls), C["0019505"]);
  check(L("0019506 (Podio Report Pending, no app rows): 'Report drafted'"), C["0019506"].chip === "Report drafted", C["0019506"]);
  check(L("0019508 (Podio says lab pending, app has CoC but no rows): NOT 'Awaiting lab', shows the Podio-only chip"), C["0019508"].chip === "Lab results pending · Podio", C["0019508"]);
  check(L("chips and flags stay inside their card"), Object.values(C).every(c => c && c.inside), Object.entries(C).filter(([, c]) => c && !c.inside).map(([j]) => j));
  /* ---- Awaiting lab / report group ---- */
  const expectOrder = ["0019501", "0018637", "0019406", "0019503", "0019504", "0019508", "0019505", "0019064", "0019506"];
  check(L("lab group holds exactly the 9 lab/report jobs"), gOrder.slice().sort().join() === expectOrder.slice().sort().join(), gOrder);
  check(L("lab group sorted: overdue first, then least advanced (awaiting, at lab, results in, report)"), gOrder.join() === expectOrder.join(), gOrder);
  const gh = await grpHead(page);
  check(L("group header summary: ⚠ 1 over 2 days · 1 awaiting lab · 5 at lab · 3 report / results in"), gh.text === "⚠ 1 over 2 days · 1 awaiting lab · 5 at lab · 3 report / results in" && gh.count === "9" && gh.title === "Awaiting lab / report", gh);
  check(L("jobs outside the lab group keep their order and still get chips (0019502 awaiting, In Progress)"), C["0019502"].group !== "lab" && C["0019502"].has);
  /* ---- Project events header ---- */
  const H = {};
  for (const j of ["0019064", "0019406", "0019500", "0019501", "0019503", "0019506", "0018637"]) { await proj(page, pidOf(j)); H[j] = await head(page); }
  check(L("0019064 project header: Report drafted; line '1 event: 1 report drafted.'"), H["0019064"].chip === "Report drafted" && H["0019064"].after && /1 event: 1 report drafted\.$/.test(H["0019064"].line), H["0019064"]);
  check(L("0019064 event row still carries its own Report drafted chip"), H["0019064"].evBadges.some(t => /Report drafted/.test(t)), H["0019064"].evBadges);
  check(L("0019406 project header: At lab · PHK2288 · due 8 Dec; line '1 event: 1 at lab (PHK2288).'"), H["0019406"].chip === "At lab · PHK2288 · due 8 Dec" && H["0019406"].line === "1 event: 1 at lab (PHK2288).", H["0019406"]);
  check(L("0019500 (no lab rows) project header: nothing added"), !H["0019500"].has, H["0019500"]);
  check(L("0019501 project header: chip, ⚠ 5 days and the per-stage line"), H["0019501"].chip === "Awaiting lab · 1 of 3 events" && H["0019501"].flags.join() === "⚠ awaiting lab 5 days" && H["0019501"].line === "3 events: 1 awaiting lab · 1 at lab (PHK3001) · 1 results in (3/3).", H["0019501"]);
  check(L("0019503 project header: 3/4 receipted + flag"), H["0019503"].chip === "At lab · PHK3003 · 3/4 receipted" && H["0019503"].flags.join() === "⚠ 1 sample not on receipt", H["0019503"]);
  check(L("0019506 header: Report drafted from Podio with an honest line"), H["0019506"].chip === "Report drafted" && /Stage from the Podio project status: Report Pending/.test(H["0019506"].line), H["0019506"]);
  check(L("0018637 header: Podio-only chip, line says the app has no rows"), H["0018637"].chip === "Lab results pending · Podio" && /no lab rows/.test(H["0018637"].line), H["0018637"]);
  check(L("no horizontal scroll"), await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  /* ---- field badges and ordering untouched with the switches off ---- */
  const labCards = async () => { await home(page); return page.evaluate(() => [...document.querySelectorAll(".plr-card")].map(c => ((c.querySelector(".brand-type") || {}).textContent || "").slice(0, 7) + "|" + ((c.querySelector(".plr-right .badge") || {}).textContent || "").trim() + "|" + ((c.querySelector(".plr-sum") || {}).textContent || ""))); };
  const withOn = await labCards();
  await page.evaluate(() => { ENVSS_CONFIG.labProjectChips = false; }); await home(page);
  const offProj = await page.evaluate(() => ({ lp: document.querySelectorAll("#app .lab-proj, #app .lab-grp").length, order: [...document.querySelectorAll('.plr-group[data-plr-group="lab"] .plr-card .brand-type')].map(e => e.textContent.slice(0, 7)) }));
  await proj(page, P406); const evChipOff = await head(page);
  check(L("ENVSS_CONFIG.labProjectChips = false: no project chips, no group summary, original (job number) order; event chips stay"), offProj.lp === 0 && offProj.order.join() === offProj.order.slice().sort().join() && !evChipOff.has && evChipOff.evBadges.some(t => /At lab/.test(t)), [offProj, evChipOff]);
  const withProjOff = await labCards();
  await page.evaluate(() => { ENVSS_CONFIG.labProjectChips = true; ENVSS_CONFIG.labChips = false; }); await home(page);
  const offAll = await page.evaluate(() => document.querySelectorAll("#app .lab-chip, #app .lab-proj, #app .lab-grp, #app .lab-flag").length);
  const withAllOff = await labCards();
  await page.evaluate(() => { ENVSS_CONFIG.labChips = true; }); await home(page);
  check(L("ENVSS_CONFIG.labChips = false: nothing painted anywhere"), offAll === 0);
  const sortByCode = a => a.slice().sort();
  check(L("field stage badge and 'events done' line identical with the roll-up on and off (card set unchanged)"), JSON.stringify(sortByCode(withOn)) === JSON.stringify(sortByCode(withProjOff)) && JSON.stringify(sortByCode(withOn)) === JSON.stringify(sortByCode(withAllOff)), [withOn.length, withProjOff.length]);
  check(L("ENVSS_CONFIG.labAwaitingFlagDays = 5 moves the flag threshold (0019502's 3 days no longer flagged)"), await (async () => { await page.evaluate(() => { ENVSS_CONFIG.labAwaitingFlagDays = 5; }); await home(page); const a = await card(page, "0019502"), b = await card(page, "0019501"); await page.evaluate(() => { delete ENVSS_CONFIG.labAwaitingFlagDays; }); await home(page); return a.flags.length === 0 && b.flags.length === 1; })());
  /* ---- data safety ---- */
  const writes = mlog.filter(l => /^(POST|PATCH|DELETE|PUT) /.test(l) && /envss_lab/.test(l));
  check(L("no writes to envss_lab_status / envss_lab_events"), writes.length === 0, writes);
  check(L("lab tables only read with GET (no extra requests from the roll-up)"), page.labUrls.every(l => /^(GET|OPTIONS) /.test(l)) && page.labUrls.filter(l => /^GET /.test(l)).length <= 8, page.labUrls);
  const dbJson = await page.evaluate(() => JSON.stringify(db));
  check(L("no lab data in db (device sync payloads)"), !/PHK2288|PHK3001|422654|lab_no|results_received|l-await|Awaiting lab/.test(dbJson));
  const pushed = JSON.stringify([...st.envss_trains.values(), ...st.envss_events.values(), ...st.envss_projects.values()].map(r => r.payload));
  check(L("no lab data in the mocked envss_trains / envss_events / envss_projects payloads"), !/PHK2288|PHK3001|422654|lab_no|results_received|Awaiting lab/.test(pushed));
  /* ---- offline: project chips come from the device cache ---- */
  st.offline = true; await page.reload({ waitUntil: "domcontentloaded" }); await sleep(2500);
  await page.evaluate(t => { window.ENVSS_LAB_TODAY = t; }, TODAY); await home(page);
  const o1 = await card(page, "0019406"), o2 = await card(page, "0019501");
  check(L("offline reload: project chips from the device cache"), o1.chip === "At lab · PHK2288 · due 8 Dec" && o2.chip === "Awaiting lab · 1 of 3 events", [o1, o2]);
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();

  /* ---- lab tables empty / SQL not applied: never claim awaiting lab from the app ---- */
  const st2 = build({ noLab: true });
  const b = await open(vp, st2, { tableStatus: { envss_lab_status: 404, envss_lab_events: 404 } });
  await home(b.page);
  const n1 = await card(b.page, "0019501"), n2 = await card(b.page, "0019064"), n3 = await card(b.page, "0018637"), n4 = await card(b.page, "0019406");
  const ready = await b.page.evaluate(() => ({ missing: envssLab.state.missing, at: envssLab.state.at }));
  check(L("lab tables 404: no app-derived lab claims; only the Podio-status chips remain"), ready.missing && n1.chip === "Lab results pending · Podio" && n2.chip === "Report drafted" && n3.chip === "Lab results pending · Podio" && n4.chip === "Lab results pending · Podio" && !n1.flags.length, [ready, n1, n4]);
  check(L("lab tables 404: no page errors"), b.page.errs.length === 0, b.page.errs);
  await b.ctx.close();
}
await browser.close(); server.close();
const fails = results.filter(r => !r.ok).length;
if (!BEFORE) fs.writeFileSync(path.join(HERE, "test-results-" + (process.argv[2] || "all") + ".json"), JSON.stringify({ when: NOW, fails, results }, null, 1));
console.log(BEFORE ? "before shots done" : fails ? fails + " FAILED of " + results.length : "ALL PASS (" + results.length + ")");
