/* v48.23.9a (John t1040u, 6 Dec 2026): "Planned in Podio" cards say which Podio project the event is linked to.
   Why: on 0019300-001 the two cards were headed by each event's own free-text "HYG Event Reference" in Podio
   ("0019300-Nature Play...Kewdale" and "0019300-001-...453 Belmont Avenue"), which read like two projects. Both events are linked to ONE
   Podio project (0019300-001, item 3397436768); 0019300-002 (item 3397905846) has its own 17 Dec event. Grouping (v48.23.8) was already right.
   Data below = live shapes read from Podio on 6 Dec 2026. Supabase is mocked; Podio is never called.
   Usage: ROOT=<worktree> node work/v48-23-9a/podio-card-project.test.mjs [pixel7|chromebook]
          SHOTS=<dir> adds screenshots. BEFORE=1 = screenshots only, no asserts (run against main). */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 700) : "")); }
const BEFORE = !!process.env.BEFORE, SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const PF = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" });
const TODAY = PF.format(new Date()), NOW = new Date().toISOString();
const D = n => { const d = new Date(TODAY + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const proj = (item, job, name, status, controller, site) => ({ id: "podio-" + item, payload: { id: "podio-" + item, number: job, name, source: "podio", status, active: !/closed|cancel|hold/i.test(status), podioItemId: String(item), controller, site, client: "" }, updated_at: NOW });
const ev = (id, projectId, code, extra) => ({ id, payload: Object.assign({ id, projectId, type: "hygiene", stage: "planned", date: D(2), code, multiDay: false, minesAct: false, operators: [], audit: [] }, extra || {}), updated_at: NOW });
const jt = title => ({ title, app_id: 18249487, item_id: 1 });
const hygItem = (item, projItem, projTitle, job, ref3, evTitle, types, dayOff) => ({ item_id: item, title: evTitle, last_edit_on: NOW, synced_at: NOW, fields: {
  project: projItem ? { title: projTitle, app_id: 21851342, item_id: projItem } : null, "reference-3": ref3,
  "job-type-of-hyg-event": types.map(t => jt(t + ", " + t)), "site-works-start-date": { start: D(dayOff) + " 00:00:00" },
  "site-works-start-date-status": "Site Works Start Date is now Confirmed", "generate-final-report": "Pending", company: "Test Client", "first-name": "Pat", "last-name": "Contact" } });
const NP = "Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-";
const T001 = "0019300-001-" + NP + "Kewdale", T002 = "0019300-002-" + NP + "Hazelmere site";
const N185 = "Construction Sciences-HYG-ACA NSED-";
const store = () => ({
  envss_projects: new Map([
    proj(3397436768, "0019300", T001, "In Progress", "Talis Powdrill", "Kewdale"),
    proj(3397905846, "0019300", T002, "In Progress", "Marisabel Cuspoca", "453 Belmont Avenue, Kewdale WA 6105"),
    proj(3397470443, "0019185", "0019185-003-" + N185 + "Port Hedland Laboratory", "In Progress", "Marisabel Cuspoca", "x"),
    proj(3397471580, "0019185", "0019185-004-" + N185 + "Newman Laboratory", "In Progress", "Marisabel Cuspoca", "x"),
    proj(3383101083, "0019321", "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", "Report Pending", "Ben Adcock", "Rama Gold Project")
  ].map(p => [p.id, p])),
  v_field_hyg_events: new Map([
    /* live Podio item 149: linked to 0019300-001; its own reference text is the old bare title */
    hygItem(3397438335, 3397436768, T001, "0019300", "0019300-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Kewdale", "20261215-0019300-Nature Play Solutions-HPFT- 453 Belmont Avenue, Kewdale WA 6105", ["ACA"], 9),
    /* live Podio item 153: linked to 0019300-001; reference text says -001 ... 453 Belmont Avenue */
    hygItem(3397904726, 3397436768, T001, "0019300", "0019300-001-" + NP + "453 Belmont Avenue, Kewdale WA 6105", "20261215-0019300-Nature Play Solutions-HPFT-Kewdale", ["RFT"], 9),
    /* live Podio item 170: linked to 0019300-002; reference text = project title */
    hygItem(3401960862, 3397905846, T002, "0019300", T002, "20261217-0019300-Nature Play Solutions-HPFT- 453 Belmont Avenue, Kewdale WA 6105", ["ACA"], 11),
    hygItem(3401021937, 3397470443, "0019185-003-" + N185 + "Port Hedland Laboratory", "0019185", "0019185-003-" + N185 + "Port Hedland Laboratory", "x-0019185", ["ACA"], 7),
    hygItem(3400000001, 3383101083, "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", "0019321", "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", "x-0019321", ["DMIRS-SRS"], 4),
    /* no Project link in Podio at all */
    hygItem(3400000002, 0, "", "0019321", "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", "x-unlinked", ["DMIRS-SRS"], 5)
  ].map(r => [String(r.item_id), r])),
  v_field_podio_events: new Map(), v_field_podio_sync: new Map([["24280319", { app_id: 24280319, checked_at: NOW }]]),
  envss_events: new Map([
    ev("e-podio-3397438335", "podio-3397436768", "0019300-ACA-NSED-001", { date: D(9), podioItemId: "3397438335", podioAuto: true, podioLinked: true }),
    ev("e-podio-3397904726", "podio-3397436768", "0019300-ACA-NSED-002", { date: D(9), podioItemId: "3397904726", podioAuto: true, podioLinked: true }),
    ev("e-podio-3401960862", "podio-3397905846", "0019300-ACA-NSED-003", { date: D(11), podioItemId: "3401960862", podioAuto: true, podioLinked: true })
  ].map(r => [r.id, r])),
  envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map()
});
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
for (const vp of vps) {
  const L = s => vp + ": " + s;
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  const st = store(); const mlog = mockSupabase(page, st, {}); page.on("dialog", d => d.accept());
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1500);
  await page.evaluate(() => envssPodio.refresh()); await sleep(1800);
  const shot = async n => { if (SHOTS) { await page.evaluate(() => { const h = document.getElementById("podioPlan"); if (h) h.scrollIntoView({ block: "start" }); }); await sleep(200); await page.screenshot({ path: SHOTS + "/" + n + "-" + vp + ".png" }); } };
  async function open(id) { await page.evaluate(i => { openProject(i); }, id); await sleep(1500);
    return page.evaluate(() => ({ job: (document.querySelector(".proj-job") || {}).textContent || "",
      cards: [...document.querySelectorAll("#podioPlan .podio-ev")].map(c => ({ item: c.getAttribute("data-podio-item"), head: (c.querySelector(".brand-type") || {}).textContent || "", proj: (c.querySelector("[data-podio-project]") || {}).textContent || null, projId: (c.querySelector("[data-podio-project]") || {}).getAttribute ? c.querySelector("[data-podio-project]").getAttribute("data-podio-project") : null })),
      planText: ((document.getElementById("podioPlan") || {}).innerText || "").replace(/\s+/g, " ") })); }
  const pg1 = await open("podio-3397436768"); await shot("project-0019300-001-planned");
  if (BEFORE) { await open("podio-3397905846"); await shot("project-0019300-002-planned"); await ctx.close(); continue; }
  check(L("running v48.23.9 build (no version bump in this draft)"), await page.evaluate(() => /^48\.23\./.test(APP_VERSION)));
  check(L("0019300-001 page lists exactly the two 15 Dec Podio events (149, 153), not the 17 Dec one"), JSON.stringify(pg1.cards.map(c => c.item).sort()) === JSON.stringify(["3397438335", "3397904726"]), JSON.stringify(pg1.cards));
  check(L("both 0019300-001 cards say 'Podio project: 0019300-001-...-Kewdale' (same project, id 3397436768)"), pg1.cards.length === 2 && pg1.cards.every(c => c.proj === "Podio project: " + T001 && c.projId === "3397436768"), JSON.stringify(pg1.cards));
  check(L("0019300-001 page shows no 17 Dec / Hazelmere text"), !/Hazelmere|3401960862/.test(pg1.planText), pg1.planText);
  check(L("page header on 0019300-001 is the full code"), pg1.job === "0019300-001", pg1.job);
  const pg2 = await open("podio-3397905846"); await shot("project-0019300-002-planned");
  check(L("0019300-002 page lists only its own 17 Dec event (170)"), JSON.stringify(pg2.cards.map(c => c.item)) === JSON.stringify(["3401960862"]), JSON.stringify(pg2.cards));
  check(L("0019300-002 card: heading already equals the project title, so no repeated line"), pg2.cards.length === 1 && pg2.cards[0].proj === null && pg2.cards[0].head === T002, JSON.stringify(pg2.cards));
  const pg3 = await open("podio-3397470443");
  check(L("0019185-003 (split job, heading = project title): unchanged, no extra line"), pg3.job === "0019185-003" && pg3.cards.length === 1 && pg3.cards[0].proj === null, JSON.stringify(pg3));
  const pg321 = await open("podio-3383101083");
  check(L("0019321 (single project): linked event has no extra line; the event with no Project link has none either"), pg321.cards.length >= 1 && pg321.cards.every(c => c.proj === null), JSON.stringify(pg321.cards));
  /* nothing written: display only */
  const w = mlog.filter(l => /^(POST|PATCH|PUT|DELETE) /.test(l) && /envss_projects|podio/i.test(l));
  check(L("no writes to envss_projects, no Podio calls (the mock events written are the v48.7 auto-create of the extra test items, as in v48.23.8 tests)"), w.length === 0, JSON.stringify(w));
  check(L("no page errors"), page.errs.length === 0, JSON.stringify(page.errs));
  await ctx.close();
}
await browser.close(); server.close();
const f = results.filter(r => !r.ok).length;
console.log(`\n${results.length - f}/${results.length} passed`);
process.exit(f ? 1 : 0);
