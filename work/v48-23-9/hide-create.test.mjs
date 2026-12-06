/* v48.23.9 (John t1012u / t1013u): hide in-app project and event creation.
   The only way to create an event is from a planned Podio event on a Podio project.
   Flags (default off) leave the code in place: ENVSS_ALLOW_MANUAL_PROJECTS, ENVSS_ALLOW_MANUAL_EVENTS.
   Usage: ROOT=<worktree> node work/v48-23-9/hide-create.test.mjs [pixel7|chromebook]
          SHOTS=<dir> writes screenshots. Supabase is mocked; Podio is never called. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 700) : "")); }
const SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const NOW = new Date().toISOString();
const D = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const proj = (item, job, name, extra) => ({ id: "podio-" + item, payload: Object.assign({ id: "podio-" + item, number: job, name, source: "podio", status: "In Progress", active: true, podioItemId: String(item), controller: "Talis Powdrill", site: "Site" }, extra || {}), updated_at: NOW });
const ev = (id, projectId, code, extra) => ({ id, payload: Object.assign({ id, projectId, type: "hygiene", stage: "planned", date: D(-2), code, multiDay: false, minesAct: false, operators: [], audit: [] }, extra || {}), updated_at: NOW });
const hyg = (item, projItem, projTitle, job, dayOff) => ({ item_id: item, title: "x-" + job, last_edit_on: NOW, synced_at: NOW, fields: {
  project: { title: projTitle, app_id: 21851342, item_id: projItem }, "reference-3": projTitle,
  "job-type-of-hyg-event": [{ title: "ACA, ACA", app_id: 18249487, item_id: 1 }],
  "site-works-start-date": { start: D(dayOff) + " 00:00:00" },
  "site-works-start-date-status": "Site Works Start Date is now Confirmed",
  "generate-final-report": "Pending", company: "Test Client", "first-name": "Pat", "last-name": "Contact"
} });

const P_HYG = proj(3388587688, "0019185", "0019185-001-Construction Sciences-HYG-ACA NSED-Bunbury Laboratory");
const P_AFM = proj(3399845489, "0017889", "0017889-PESP Alliance-HAZ-ACS-Perth Park-011");
function store() {
  return {
    envss_projects: new Map([P_HYG, P_AFM].map(p => [p.id, p])),
    v_field_hyg_events: new Map([
      hyg(3390000001, 3388587688, P_HYG.payload.name, "0019185", 5)   /* planned, not yet a field event — Start fieldwork */
    ].map(r => [String(r.item_id), r])),
    v_field_podio_events: new Map(),
    v_field_podio_sync: new Map([["24280319", { app_id: 24280319, checked_at: NOW }]]),
    envss_events: new Map([
      ev("e8a9lc4j", "podio-3388587688", "0019185-001", { date: D(-12), podioItemId: "3397412481" })
    ].map(r => [r.id, r])),
    envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map()
  };
}

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];

async function boot(vp, before) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  if (before) await page.evaluateOnNewDocument(before);
  const st = store(); const mlog = mockSupabase(page, st, {}); page.on("dialog", d => d.accept());
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  if (before) await page.evaluate(before);   /* again after clear, in case */
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1400);
  await page.evaluate(() => { if (window.envssPodio && envssPodio.refresh) envssPodio.refresh(); }); await sleep(1200);
  await page.evaluate(() => { view.page = "dash"; view.plrOpen = ""; view.plrHideNone = false; view.plrCollapse = {}; view.controller = "all"; view.statusFilter = "all"; render(); }); await sleep(400);
  return { page, ctx, mlog, st };
}

function shot(page, name) {
  if (!SHOTS) return Promise.resolve();
  return page.screenshot({ path: SHOTS + "/" + name + ".png", fullPage: name.includes("full") || name.includes("project") || name.includes("event") || name.includes("menu") || name.includes("form") });
}

for (const vp of vps) {
  const L = s => vp + ": " + s;
  const { page, ctx, mlog } = await boot(vp);
  check(L("running v48.23.9"), await page.evaluate(() => /^48\.23\.(9|10)(\.\d+)?$/.test(APP_VERSION)));
  check(L("flags default off"), await page.evaluate(() => ALLOW_MANUAL_PROJECTS === false && ALLOW_MANUAL_EVENTS === false && envssManualProjectsAllowed() === false && envssManualEventsAllowed() === false));

  /* --- project list --- */
  const list = await page.evaluate(() => ({
    newP: !!document.getElementById("btnNewProject") || [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "New project"),
    hire: !!document.getElementById("btnHireRequests"),
    text: (document.querySelector("#app") || document.body).innerText,
    addVis: (() => { const b = document.querySelector('[data-go="add"]'); return b && getComputedStyle(b).visibility !== "hidden" && getComputedStyle(b).display !== "none"; })()
  }));
  await shot(page, "list-" + vp);
  await shot(page, "list-full-" + vp);
  check(L("project list hides New project"), !list.newP && !/\bNew project\b/.test(list.text), JSON.stringify({ newP: list.newP, snippet: list.text.slice(0, 240) }));
  check(L("project list still has Hire requests (not a create-project path)"), list.hire);

  /* openNewProject / createProject are no-ops */
  const blocked = await page.evaluate(() => {
    const before = db.projects.length;
    openNewProject();
    const pageAfter = view.page;
    const form = !!document.getElementById("btnCreateProj") || !!document.getElementById("nnum");
    createProject();
    return { pageAfter, form, added: db.projects.length !== before, n: db.projects.length };
  });
  check(L("openNewProject does not open the form; createProject does not add a project"), blocked.pageAfter === "dash" && !blocked.form && !blocked.added, JSON.stringify(blocked));

  /* --- project page (hygiene) --- */
  await page.evaluate(() => openProject("podio-3388587688")); await sleep(1200);
  const projPage = await page.evaluate(() => ({
    job: (document.querySelector(".proj-job") || {}).textContent || "",
    newEv: !!document.getElementById("btnNewEventTop") || [...document.querySelectorAll("button")].some(b => /New project event/.test(b.textContent)),
    menuAdd: !!document.getElementById("menuAddEvent"),
    menu: !!document.getElementById("projectMenu"),
    menuText: ((document.querySelector("#projectMenu") || {}).innerText || ""),
    start: [...document.querySelectorAll("[data-podio-start]")].map(b => b.textContent.trim()),
    plan: ((document.getElementById("podioPlan") || {}).innerText || "").replace(/\s+/g, " "),
    addHidden: (() => { const b = document.querySelector('[data-go="add"]'); return !b || b.disabled || getComputedStyle(b).visibility === "hidden"; })()
  }));
  await shot(page, "project-" + vp);
  check(L("project page has no New project event and no Add event not in Podio"), !projPage.newEv && !projPage.menuAdd, JSON.stringify(projPage));
  check(L("project page still starts from the planned Podio event (Start fieldwork or auto-created), not a manual New event"),
    (projPage.start.some(t => /Start fieldwork/.test(t)) || /Start fieldwork|created automatically|Field event/.test(projPage.plan)) && !projPage.newEv && !projPage.menuAdd,
    JSON.stringify(projPage));
  check(L("Add tab stays in the bar but is hidden/disabled on the project page (not used to create an event)"), projPage.addHidden);

  /* --- event page: Add sample kept --- */
  await page.evaluate(() => openEvent("e8a9lc4j")); await sleep(800);
  const evPage = await page.evaluate(() => {
    const add = document.querySelector('[data-go="add"]');
    const fab = document.querySelector(".fab, #fab");
    return {
      addLabel: add ? (add.innerText || "").replace(/\s+/g, " ").trim() : "",
      addVisible: !!(add && !add.disabled && getComputedStyle(add).visibility !== "hidden"),
      addSampleTop: !!document.getElementById("btnAddSampleTop") || [...document.querySelectorAll("button")].some(b => /Add sample/.test(b.textContent)),
      fabHidden: !fab || fab.hidden || getComputedStyle(fab).display === "none",
      fabText: fab ? (fab.innerText || "").replace(/\s+/g, " ").trim() : "",
      newP: !!document.getElementById("btnNewProject"),
      newEv: !!document.getElementById("btnNewEventTop")
    };
  });
  await shot(page, "event-" + vp);
  check(L("event page keeps Add sample (bottom Add tab and/or Add sample control); no New project / New event"),
    (evPage.addVisible || evPage.addSampleTop || (!evPage.fabHidden && /sample/i.test(evPage.fabText))) && !evPage.newP && !evPage.newEv,
    JSON.stringify(evPage));

  /* --- Start AFM from Podio still reachable (☰ is created when needed) --- */
  await page.evaluate(() => {
    localStorage.setItem("envss-podio-afm-v49", JSON.stringify({ at: new Date().toISOString(), samples: [], events: [
      { itemId: "9101", reference: "ENVSS-HAZ-AFM-0017889-0011-20261207", jobNumber: "0017889", projectItemId: "3399845489", open: true, date: "2026-12-07" }
    ] }));
    if (window.envssAfmPodio && envssAfmPodio.ensureProjects) envssAfmPodio.ensureProjects();
  });
  await page.evaluate(() => openProject("podio-3399845489")); await sleep(1200);
  const afm = await page.evaluate(() => {
    const menu = document.getElementById("projectMenu");
    if (menu) menu.open = true;
    return {
      menu: !!menu,
      items: menu ? [...menu.querySelectorAll(".v4814-menu-item, [data-afm-start]")].map(b => b.textContent.trim()) : [],
      addEvent: !!document.getElementById("menuAddEvent"),
      newEv: !!document.getElementById("btnNewEventTop"),
      starts: [...document.querySelectorAll("[data-afm-start]")].map(b => b.textContent.trim())
    };
  });
  await shot(page, "project-afm-menu-" + vp);
  check(L("Start AFM from Podio is still offered (☰ appears for it); no Add event not in Podio"),
    (afm.starts.length > 0 || afm.items.some(t => /Start AFM from Podio/.test(t))) && !afm.addEvent && !afm.newEv,
    JSON.stringify(afm));

  const w = mlog.filter(l => /^(POST|PATCH|PUT|DELETE) /.test(l) && (/envss_projects/i.test(l) || /\/podio/i.test(l) || /functions\/v1\/.*podio/i.test(l)));
  check(L("no writes to envss_projects and no Podio API calls (auto-create may POST envss_events from a planned Podio row)"), w.length === 0, JSON.stringify(w));
  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();

  /* --- flags bring the entry points back (reversible) --- */
  const { page: pageOn, ctx: ctxOn } = await boot(vp, () => {
    window.ENVSS_ALLOW_MANUAL_PROJECTS = true;
    window.ENVSS_ALLOW_MANUAL_EVENTS = true;
  });
  const flagsOn = await pageOn.evaluate(() => ({ p: ALLOW_MANUAL_PROJECTS, e: ALLOW_MANUAL_EVENTS }));
  const listOn = await pageOn.evaluate(() => !!document.getElementById("btnNewProject") && [...document.querySelectorAll("button")].some(b => b.textContent.trim() === "New project"));
  await shot(pageOn, "list-flags-on-" + vp);
  check(L("with both flags on, New project is shown again"), flagsOn.p && flagsOn.e && listOn, JSON.stringify({ flagsOn, listOn }));
  await pageOn.evaluate(() => openNewProject()); await sleep(400);
  const form = await pageOn.evaluate(() => ({ page: view.page, create: !!document.getElementById("btnCreateProj"), num: !!document.getElementById("nnum"),
    title: ([...document.querySelectorAll("#app h2, #app .wrap h2")].map(h => h.textContent.trim()).join(" | ")) }));
  await shot(pageOn, "form-new-project-" + vp);
  check(L("with the project flag on, openNewProject shows the New project form"), form.page === "newProject" && form.create && form.num, JSON.stringify(form));
  await pageOn.evaluate(() => openProject("podio-3388587688")); await sleep(1000);
  const evOn = await pageOn.evaluate(() => {
    const menu = document.getElementById("projectMenu");
    if (menu) menu.open = true;
    return { add: !!document.getElementById("menuAddEvent"), top: !!document.getElementById("btnNewEventTop") };
  });
  await shot(pageOn, "project-flags-on-" + vp);
  check(L("with the event flag on, Add event not in Podio is in the ☰ menu"), evOn.add, JSON.stringify(evOn));
  await ctxOn.close();
}

await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log((results.length - bad) + "/" + results.length + " passed");
if (bad) process.exit(1);
