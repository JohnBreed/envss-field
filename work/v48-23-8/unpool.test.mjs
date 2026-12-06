/* v48.23.8 (John t995u): projects are not pooled by the 7-digit job number in the UI.
   Each Podio Occ Hygiene item (podio-<item id>) is its own card and page, labelled with its full title code.
   Data below mirrors the live shapes read on 6 Dec 2026 (0019185-001..004, 0019300-001/002, 0017889 with closed siblings, 0019219 field duplicate,
   0019321 single project) plus one made-up bare 0019185 project to cover "0019185 alone". Supabase is mocked; Podio is never called.
   Usage: ROOT=<worktree> node work/v48-23-8/unpool.test.mjs [pixel7|chromebook]
          SHOTS=<dir> adds screenshots (list + project pages). BEFORE=1 only takes the screenshots (for the v48.23.7 'before' set; no asserts). */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 700) : "")); }
const BEFORE = !!process.env.BEFORE, SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const PF = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" });
const TODAY = PF.format(new Date()), NOW = new Date().toISOString();
const D = n => { const d = new Date(TODAY + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const proj = (item, job, name, status, controller, site, extra) => ({ id: "podio-" + item, payload: Object.assign({ id: "podio-" + item, number: job, name, source: "podio", status, active: !/closed|cancel|hold/i.test(status), podioItemId: String(item), controller, site, client: "" }, extra || {}), updated_at: NOW });
const fieldProj = (id, job, name, controller) => ({ id, payload: { id, number: job, name, source: "field", status: "In Progress", active: true, controller, site: "" }, updated_at: NOW });
const ev = (id, projectId, code, extra) => ({ id, payload: Object.assign({ id, projectId, type: "hygiene", stage: "planned", date: D(2), code, multiDay: false, minesAct: false, operators: [], audit: [] }, extra || {}), updated_at: NOW });
const jt = title => ({ title, app_id: 18249487, item_id: 1 });
const hygItem = (item, projItem, projTitle, job, ref3, types, dayOff) => ({ item_id: item, title: "x-" + job, last_edit_on: NOW, synced_at: NOW, fields: {
  project: { title: projTitle, app_id: 21851342, item_id: projItem }, "reference-3": ref3,
  "job-type-of-hyg-event": types.map(t => jt(t + ", " + t)), "site-works-start-date": { start: D(dayOff) + " 00:00:00" },
  "site-works-start-date-status": "Site Works Start Date is now Confirmed", "generate-final-report": "Pending", company: "Test Client", "first-name": "Pat", "last-name": "Contact" } });

const N185 = "Construction Sciences-HYG-ACA NSED-";
const P185 = [
  proj(3388587688, "0019185", "0019185-001-" + N185 + "Bunbury Laboratory", "Report Pending", "Talis Powdrill", "Perth, Newman, Port Hedland & Bunbury Laboratories"),
  proj(3397469171, "0019185", "0019185-002-" + N185 + "Belmont Laboratory", "Lab Results Pending", "Talis Powdrill", "Perth, Newman, Port Hedland & Bunbury Laboratories"),
  proj(3397470443, "0019185", "0019185-003-" + N185 + "Port Hedland Laboratory", "In Progress", "Marisabel Cuspoca", "Perth, Newman, Port Hedland & Bunbury Laboratories"),
  proj(3397471580, "0019185", "0019185-004-" + N185 + "Newman Laboratory", "In Progress", "Marisabel Cuspoca", "Perth, Newman, Port Hedland & Bunbury Laboratories"),
  proj(3399000001, "0019185", "0019185-" + N185 + "Perth Laboratory", "In Progress", "Talis Powdrill", "Perth, Newman, Port Hedland & Bunbury Laboratories")   /* made up: "0019185 alone" */
];
const store = () => ({
  envss_projects: new Map([].concat(P185, [
    proj(3397436768, "0019300", "0019300-001-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Kewdale", "In Progress", "Talis Powdrill", "Kewdale"),
    proj(3397905846, "0019300", "0019300-002-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Hazelmere site", "In Progress", "Marisabel Cuspoca", "453 Belmont Avenue, Kewdale WA 6105"),
    proj(3383101083, "0019321", "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", "Report Pending", "Ben Adcock", "Rama Gold Project"),
    proj(3387717386, "0017889", "0017889-PESP Alliance-HAZ-ACS-Burswood WA 6100-010", "Closed", "Candice Shehan", "Burswood WA 6100"),
    proj(3399845489, "0017889", "0017889-PESP Alliance-HAZ-ACS-Perth Park-011", "In Progress", "Jade Van Schalkwyk", "Perth Park"),
    proj(3388602579, "0019219", "0019219-John XXIII College-HYG-ACA-John XXIII College", "Closed", "Marisabel Cuspoca", "John XXIII College"),
    fieldProj("p5gh5mu9", "0019219", "0019219_John XXIII COLLEGE", "Marisabel")
  ]).map(p => [p.id, p])),
  v_field_hyg_events: new Map([
    hygItem(3397412481, 3388587688, "0019185-001-" + N185 + "Bunbury Laboratory", "0019185", "0019185-001-" + N185 + "Bunbury Laboratory", ["ACA"], 3),
    hygItem(3398823278, 3397469171, "0019185-002-" + N185 + "Belmont Laboratory", "0019185", "0019185-002-" + N185 + "Belmont Laboratory", ["ACA"], 5),
    hygItem(3401021937, 3397470443, "0019185-003-" + N185 + "Port Hedland Laboratory", "0019185", "0019185-003-" + N185 + "Port Hedland Laboratory", ["ACA"], 7),
    hygItem(3397438335, 3397436768, "0019300-001-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Kewdale", "0019300", "0019300-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Kewdale", ["ACA"], 9),
    hygItem(3397904726, 3397436768, "0019300-001-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Kewdale", "0019300", "0019300-001-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-453 Belmont Avenue, Kewdale WA 6105", ["RFT"], 9),
    hygItem(3401960862, 3397905846, "0019300-002-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Hazelmere site", "0019300", "0019300-002-Nature Play Solutions-HYG-HPFT,RFT,ACA NSED-Hazelmere site", ["ACA"], 11),
    hygItem(3400000001, 3383101083, "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", "0019321", "0019321-MEGA Resources-HYG-DMIRS-SRS-Rama Gold Project", ["DMIRS-SRS"], 4)
  ].map(r => [String(r.item_id), r])),
  v_field_podio_events: new Map(), v_field_podio_sync: new Map([["24280319", { app_id: 24280319, checked_at: NOW }]]),
  envss_events: new Map([
    ev("e8a9lc4j", "podio-3388587688", "0019185-001", { date: D(-12), stage: "upload_ready", podioItemId: "3397412481" }),
    ev("ek7n739x", "podio-3397469171", "0019185-002", { date: D(-9), stage: "upload_ready", podioItemId: "3398823278" }),
    ev("e-podio-3401021937", "podio-3397470443", "0019185-ACA-NSED-001", { date: D(-2), podioItemId: "3401021937", podioAuto: true, podioLinked: true }),
    ev("e-podio-3397438335", "podio-3397436768", "0019300-ACA-NSED-001", { date: D(9), podioItemId: "3397438335", podioAuto: true, podioLinked: true }),
    ev("e-podio-3397904726", "podio-3397436768", "0019300-ACA-NSED-002", { date: D(9), podioItemId: "3397904726", podioAuto: true, podioLinked: true }),
    ev("e-podio-3401960862", "podio-3397905846", "0019300-ACA-NSED-003", { date: D(11), podioItemId: "3401960862", podioAuto: true, podioLinked: true }),
    ev("e2000a01", "podio-3399000001", "0019185-005", { date: D(1) }),                                  /* made-up bare 0019185 project's own event */
    ev("e3210a01", "podio-3383101083", "0019321-001", { date: D(-20), stage: "upload_ready" }), ev("e3210a02", "podio-3383101083", "0019321-002", { date: D(-19), stage: "ev_complete" }),
    ev("e7889a01", "podio-3387717386", "0017889-009", { date: D(-30), stage: "upload_ready" }),           /* closed sibling: still pooled on the single active card */
    ev("e7889a02", "podio-3399845489", "0017889-010", { date: D(2) }),
    ev("e9219a01", "p5gh5mu9", "0019219-001", { date: D(-3), stage: "ev_complete" }),
    ev("e9219a02", "podio-3388602579", "0019219-002", { date: D(-10), stage: "upload_ready" })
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
  await page.evaluate(() => { view.page = "dash"; view.plrOpen = ""; view.plrHideNone = false; view.plrCollapse = { nodate: false, test: false }; view.controller = "all"; view.statusFilter = "all"; render(); }); await sleep(500);
  const shot = async n => { if (SHOTS) await page.screenshot({ path: SHOTS + "/" + n + "-" + vp + ".png", fullPage: n.endsWith("-full") }); };
  if (process.env.DBG) console.log(JSON.stringify(await page.evaluate(() => db.events.map(e => [e.id, e.code, e.projectId, e.podioItemId, e.podioAuto, e.date])), null, 0));
  await shot("list"); await shot("list-full");
  if (BEFORE) {
    /* project page of 0019185 as it is today, for the before set */
    await page.evaluate(() => { const p = db.projects.find(x => x.id === "podio-3397470443"); openProject(p.id); }); await sleep(1200);
    await shot("project-0019185-003");
    await ctx.close(); continue;
  }
  check(L("running v48.23.9"), await page.evaluate(() => /^48\.23\.(9|10)(\.\d+)?$/.test(APP_VERSION)));
  const cards = await page.evaluate(() => [...document.querySelectorAll(".plr-card")].map(el => ({ id: el.getAttribute("data-project"), code: (el.querySelector(".brand-type") || {}).textContent || "", title: (el.querySelector(".plr-title") || {}).textContent || "", text: el.innerText.replace(/\s+/g, " ").trim() })));
  const codes = cards.map(c => c.code).sort();
  const c185 = cards.filter(c => c.code.startsWith("0019185")).map(c => c.code).sort();
  check(L("0019185 shows 5 separate cards: 0019185, -001, -002, -003, -004"), JSON.stringify(c185) === JSON.stringify(["0019185", "0019185-001", "0019185-002", "0019185-003", "0019185-004"]), JSON.stringify(c185));
  check(L("0019185 cards are the 5 distinct projects (ids)"), new Set(cards.filter(c => c.code.startsWith("0019185")).map(c => c.id)).size === 5);
  const c300 = cards.filter(c => c.code.startsWith("0019300")).map(c => c.code).sort();
  check(L("0019300 shows 2 cards: -001 Kewdale and -002 Hazelmere"), JSON.stringify(c300) === JSON.stringify(["0019300-001", "0019300-002"]), JSON.stringify(c300));
  check(L("card title line has no stray '001-' prefix"), cards.filter(c => c.code === "0019185-001").every(c => /^Construction Sciences-HYG-ACA NSED-Bunbury Laboratory/.test(c.title)), JSON.stringify(cards.filter(c => c.code === "0019185-001")));
  /* v48.24 draft: John chose the new short labels (6 Dec). 0017889's title ends in -011, so the heading is 0017889-011.
     0019321 and 0019219 have no trailing -NNN and stay the plain job number. One card each, unchanged. */
  check(L("single-project jobs keep one card: 0019321, 0017889-011 (new labels), 0019219"), ["0019321", "0017889-011", "0019219"].every(j => cards.filter(c => c.code === j).length === 1) && cards.filter(c => /^(0019321|0017889|0019219)/.test(c.code)).length === 3, JSON.stringify(codes));
  /* old-labels variant (cheap in-session flip): heading reverts to the plain job number, as on v48.23.10. */
  await page.evaluate(() => { window.ENVSS_AFM_LABELS = "old"; render(); });
  await sleep(300);
  const codesOld = await page.evaluate(() => [...document.querySelectorAll(".plr-card")].map(el => (el.querySelector(".brand-type") || {}).textContent || "").sort());
  check(L("old labels: 0017889 heading is the plain job number (0019321 and 0019219 unchanged)"), ["0019321", "0017889", "0019219"].every(j => codesOld.filter(c => c === j).length === 1) && codesOld.filter(c => /^(0019321|0017889|0019219)/.test(c)).length === 3, JSON.stringify(codesOld));
  await page.evaluate(() => { window.ENVSS_AFM_LABELS = "new"; render(); });
  await sleep(300);
  check(L("every card is a different project (no job number repeated except split jobs)"), (() => { const n = cards.map(c => c.id); return new Set(n).size === n.length; })());

  /* events per card */
  const evs = await page.evaluate(() => {
    const out = {};
    db.projects.forEach(p => { try { out[p.id] = envssProjlist.liveEvsOf(p).map(e => (e.podioItemId ? "i" + e.podioItemId : e.code)).filter((v, i, a) => a.indexOf(v) === i).sort(); } catch (e) { out[p.id] = "ERR " + e; } });
    return out;
  });
  const E = (k, ...x) => JSON.stringify(evs[k]) === JSON.stringify(x.sort());
  check(L("0019185-001 lists only its own event (3397412481)"), E("podio-3388587688", "i3397412481"), JSON.stringify(evs["podio-3388587688"]));
  check(L("0019185-002 lists only its own event (3398823278)"), E("podio-3397469171", "i3398823278"), JSON.stringify(evs["podio-3397469171"]));
  check(L("0019185-003 lists only its own event (3401021937)"), E("podio-3397470443", "i3401021937"), JSON.stringify(evs["podio-3397470443"]));
  check(L("0019185-004 has no events (none belong to it)"), E("podio-3397471580"), JSON.stringify(evs["podio-3397471580"]));
  check(L("bare 0019185 lists only its own hand-made event"), E("podio-3399000001", "0019185-005"), JSON.stringify(evs["podio-3399000001"]));
  check(L("0019300-001 lists its two events, -002 lists its one"), E("podio-3397436768", "i3397438335", "i3397904726") && E("podio-3397905846", "i3401960862"), JSON.stringify([evs["podio-3397436768"], evs["podio-3397905846"]]));
  check(L("single 0019321 unchanged: its 2 events + 1 planned Podio event"), E("podio-3383101083", "0019321-001", "0019321-002", "i3400000001") || E("podio-3383101083", "0019321-001", "0019321-002", "i3400000001"), JSON.stringify(evs["podio-3383101083"]));
  /* 0017889: closed sibling event pooled on the one active card (unchanged behaviour) + AFM cache event for the active project */
  await page.evaluate(() => { localStorage.setItem("envss-podio-afm-v49", JSON.stringify({ at: new Date().toISOString(), samples: [], events: [{ itemId: "9001", reference: "ENVSS-HAZ-AFM-0017889-0011-20261207", jobNumber: "0017889", projectItemId: "3399845489", open: true, date: "" }, { itemId: "9002", reference: "ENVSS-HAZ-AFM-0017889-0010-20261107", jobNumber: "0017889", projectItemId: "3387717386", open: true, date: "" }] })); });
  const e7889 = await page.evaluate(() => envssProjlist.liveEvsOf(db.projects.find(x => x.id === "podio-3399845489")).map(e => e.podioItemId || e.code).sort());
  check(L("0017889 (one active project) still pools its closed sibling's event and AFM rows"), JSON.stringify(e7889) === JSON.stringify(["0017889-009", "0017889-010", "9001", "9002"].sort()), JSON.stringify(e7889));
  const e9219 = await page.evaluate(() => envssProjlist.liveEvsOf(db.projects.find(x => x.id === "p5gh5mu9")).map(e => e.code).sort());
  check(L("0019219 field project still pools the closed Podio duplicate's event"), JSON.stringify(e9219) === JSON.stringify(["0019219-001", "0019219-002"]), JSON.stringify(e9219));
  /* AFM rows narrow in a split job */
  await page.evaluate(() => { localStorage.setItem("envss-podio-afm-v49", JSON.stringify({ at: new Date().toISOString(), samples: [], events: [{ itemId: "9101", reference: "ENVSS-HAZ-AFM-0019185-0001-X", jobNumber: "0019185", projectItemId: "3397470443", open: true, date: "" }, { itemId: "9102", reference: "ENVSS-HAZ-AFM-0019185-0002-X", jobNumber: "0019185", projectItemId: "3397471580", open: true, date: "" }] })); });
  const u = a => a.filter((v, i, x) => x.indexOf(v) === i).sort();
  const afm = await page.evaluate(() => { const u = a => a.filter((v, i, x) => x.indexOf(v) === i).sort(); return { p3: u(envssProjlist.liveEvsOf(db.projects.find(x => x.id === "podio-3397470443")).map(e => e.podioItemId)), p4: u(envssProjlist.liveEvsOf(db.projects.find(x => x.id === "podio-3397471580")).map(e => e.podioItemId)) }; });
  check(L("AFM Podio rows in a split job go to their own project only"), JSON.stringify(afm) === JSON.stringify({ p3: ["3401021937", "9101"], p4: ["9102"] }), JSON.stringify(afm));
  /* the controller filter must not change what a card lists */
  const filt = await page.evaluate(() => { view.controller = "Marisabel Cuspoca"; view.page = "dash"; render(); const ids = [...document.querySelectorAll(".plr-card")].map(el => el.getAttribute("data-project")).filter(i => /^podio-33974(7|3)/.test(i) || /^podio-3397/.test(i)); const ev = envssProjlist.liveEvsOf(db.projects.find(x => x.id === "podio-3397470443")).map(e => e.podioItemId).filter((v, i, a) => a.indexOf(v) === i).sort(); view.controller = "all"; render(); return { ids, ev }; });
  check(L("'My jobs' filter keeps -003 / -004 as their own cards with the same events"), filt.ids.includes("podio-3397470443") && filt.ids.includes("podio-3397471580") && !filt.ids.includes("podio-3388587688") && JSON.stringify(filt.ev) === JSON.stringify(["3401021937", "9101"]), JSON.stringify(filt));
  /* split-job rows with no project link do not land on every card */
  const orphan = await page.evaluate(() => { const rows = [{ payload: { itemId: "1", projectItemId: "" } }, { payload: { itemId: "2", projectItemId: "3397470443" } }, { payload: { itemId: "3", projectItemId: "", fieldCode: "0019185-003" } }];
    const pick = r => ({ itemId: r.payload.projectItemId, code: r.payload.fieldCode }); const f = id => envssRowsForProject(db.projects.find(x => x.id === id), rows, pick).map(r => r.payload.itemId);
    return { p3: f("podio-3397470443"), p1: f("podio-3388587688"), single: envssRowsForProject(db.projects.find(x => x.id === "podio-3383101083"), rows, pick).length }; });
  check(L("unlinked Podio rows: hidden in a split job (matched by code if the reference is the code); all shown in a single-project job"), JSON.stringify(orphan) === JSON.stringify({ p3: ["2", "3"], p1: [], single: 3 }), JSON.stringify(orphan));

  /* project pages: header code, Planned in Podio, event list */
  async function open(id) { await page.evaluate(i => { openProject(i); }, id); await sleep(1300); return page.evaluate(() => ({ job: (document.querySelector(".proj-job") || {}).textContent || "", name: (document.querySelector(".proj-name") || {}).textContent || "",
    planned: [...document.querySelectorAll("#podioPlan .card, #podioPlan [data-podio-start]")].length, planText: ((document.getElementById("podioPlan") || {}).innerText || "").replace(/\s+/g, " "), evCodes: [...document.querySelectorAll("#app .card .brand-type")].filter(e => !e.closest("#podioPlan")).map(e => e.textContent.trim().split(/\s·\s/)[0]).filter(t => /^\d{7}/.test(t)) })); }
  const pg3 = await open("podio-3397470443"); await shot("project-0019185-003");
  check(L("project page 0019185-003: header code and only its own events"), pg3.job === "0019185-003" && pg3.evCodes.every(c => /^0019185-/.test(c)) && pg3.evCodes.length === 1, JSON.stringify(pg3));
  check(L("project page 0019185-003 'Planned in Podio' shows only Port Hedland (3401021937)"), /Port Hedland|3401021937|0019185-003/.test(pg3.planText) && !/Bunbury|Belmont/.test(pg3.planText), pg3.planText);
  const pg1 = await open("podio-3388587688"); await shot("project-0019185-001");
  check(L("project page 0019185-001: header code, Bunbury only (not Belmont / Port Hedland)"), pg1.job === "0019185-001" && !/Port Hedland|Belmont/.test(pg1.planText), JSON.stringify(pg1));
  const pg4 = await open("podio-3397471580"); await shot("project-0019185-004");
  check(L("project page 0019185-004 (Newman): no planned events of its own, says so, lists none of the others"), pg4.job === "0019185-004" && /No planned Podio events on this project/.test(pg4.planText) && pg4.evCodes.length === 0, JSON.stringify(pg4));
  const pgb = await open("podio-3399000001");
  check(L("bare 0019185 project page: header is the plain job number"), pgb.job === "0019185", JSON.stringify(pgb));
  const pg321 = await open("podio-3383101083"); await shot("project-0019321-single");
  check(L("single project 0019321 page unchanged: plain job number, shows its planned Podio event"), pg321.job === "0019321" && !/No planned Podio events/.test(pg321.planText), JSON.stringify(pg321));
  const pg300 = await open("podio-3397905846");
  check(L("0019300-002 page: header code and only Hazelmere's event"), pg300.job === "0019300-002" && pg300.evCodes.every(c => /^0019300-/.test(c)) && pg300.evCodes.length === 1, JSON.stringify(pg300));
  /* nothing extra written by the list change: no project rows, no Podio */
  const w = mlog.filter(l => /^(POST|PATCH|PUT|DELETE) /.test(l) && /envss_projects|podio/i.test(l));
  check(L("no writes to envss_projects, no Podio calls"), w.length === 0, JSON.stringify(w));
  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(BEFORE ? "before shots done" : (results.length - bad) + "/" + results.length + " passed");
if (bad) process.exit(1);
