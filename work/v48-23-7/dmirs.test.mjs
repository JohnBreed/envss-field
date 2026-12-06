/* v48.23.7 FAM-62 (John t983u): Podio DMIRS-SRS -> Mining job? Yes. Create: on. Refresh: on for events made under the rule, never over a
   person's answer, never No, never turned off. Events made before v48.23.7 are not backfilled unless ENVSS_CONFIG.minesRefreshExisting.
   Usage: ROOT=<worktree> node work/v48-23-7/dmirs.test.mjs [pixel7|chromebook] (default both). Supabase mocked, Podio never called, made-up data. */
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 600) : "")); }
const PF = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" });
const TODAY = PF.format(new Date()), NOW = new Date().toISOString();
const D = n => { const d = new Date(TODAY + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const proj = (job, name) => ({ id: "podio-p" + job, payload: { id: "podio-p" + job, number: job, name, source: "podio", status: "Active", podioItemId: "p" + job, site: "Test site" }, updated_at: NOW });
const ev = (id, job, code, extra) => ({ id, payload: Object.assign({ id, projectId: "podio-p" + job, type: "hygiene", stage: "planned", date: D(2), code, multiDay: false, minesAct: false, operators: [], audit: [] }, extra || {}), updated_at: NOW });
const jt = title => ({ title, app_id: 18249487, item_id: 1 });
const hygItem = (id, job, title, types) => ({ item_id: id, title, last_edit_on: NOW, synced_at: NOW, fields: {
  project: { title: job + " " + title, item_id: 77000 + id }, "reference-3": job + "-Test Client-HYG-" + types + "-" + title,
  "job-type-of-hyg-event": String(types).split(",").map(t => jt(t + ", " + t)), "site-works-start-date": { start: D(2) + " 00:00:00" },
  "site-works-start-date-status": "Site Works Start Date is now Confirmed", "generate-final-report": "Pending", company: "Test Client", "first-name": "Pat", "last-name": "Contact" } });
const linked = (id, item, job, code, types, extra) => ev(id, job, code, Object.assign({ podioItemId: String(item), podioAuto: true, podioLinked: true, podioTypes: types, podioJobTypes: types,
  podioGroup: types[0] === "NSEOC" ? "NSEOC" : types[0], podioSeen: { startDate: D(2), jobNumber: job, reference: "x" } }, extra || {}));
function fixture() {
  return {
    envss_projects: new Map([proj("0019500", "New mining"), proj("0019501", "Existing")].map(p => [p.id, p])),
    v_field_hyg_events: new Map([
      hygItem(5001, "0019500", "Pit", "DMIRS-SRS,NSEOC"),      /* new: auto-created, mining */
      hygItem(5002, "0019500", "Office", "ACA"),               /* new: auto-created, not mining */
      hygItem(5010, "0019501", "Legacy", "DMIRS-SRS"),         /* existing auto event from before v48.23.7 */
      hygItem(5011, "0019501", "Rule", "DMIRS-SRS"),           /* existing rule event, DMIRS-SRS added later in Podio */
      hygItem(5012, "0019501", "TechNo", "DMIRS-SRS"),         /* rule event, a tech answered No */
      hygItem(5013, "0019501", "Removed", "ACA")               /* rule event Yes, DMIRS-SRS removed in Podio */
    ].map(r => [String(r.item_id), r])),
    v_field_podio_events: new Map(),
    v_field_podio_sync: new Map([["24280319", { app_id: 24280319, checked_at: NOW }]]),
    envss_events: new Map([
      linked("e-podio-5010", 5010, "0019501", "0019501-DMIRS-SRS-001", ["DMIRS-SRS"]),
      linked("e-podio-5011", 5011, "0019501", "0019501-DMIRS-SRS-002", ["ACA"], { minesRule: "dmirs-srs" }),
      linked("e-podio-5012", 5012, "0019501", "0019501-DMIRS-SRS-003", ["DMIRS-SRS"], { minesRule: "dmirs-srs",
        audit: [{ at: NOW, who: "Field Tech · Android", action: "Changed Mining job?", field: "minesAct", from: "yes", to: "no", detail: "yes → no" }] }),
      linked("e-podio-5013", 5013, "0019501", "0019501-ACA-001", ["ACA"], { minesRule: "dmirs-srs", minesAct: true })
    ].map(r => [r.id, r])),
    envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map()
  };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];
for (const vp of vps) {
  const L = s => vp + ": " + s;
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  const store = fixture(); mockSupabase(page, store, {}); page.on("dialog", d => d.accept());
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1200);
  check(L("running v48.23.9"), await page.evaluate(() => /^48\.23\.(9|10)(\.\d+)?$/.test(APP_VERSION)));
  const unit = await page.evaluate(() => [
    podioIsMining({ jobTypes: ["DMIRS-SRS", "NSEOC"] }), podioIsMining({ jobTypes: [], reference: "0019403-Client-HYG-DMIRS-SRS,NSEOC-Tom Price Quarry" }),
    podioIsMining({ jobTypes: ["ACA"], reference: "0019500-Client-HYG-ACA-Site" }), podioIsMining({ jobTypes: [], reference: "0019500-Client-HYG-ACA-DMIRS Road" }), podioIsMining(null)]);
  check(L("DMIRS-SRS found in job types or the reference; not in ACA / a site name / nothing"), JSON.stringify(unit) === "[true,true,false,false,false]", JSON.stringify(unit));
  const end = Date.now() + 15000;
  while (Date.now() < end && !(await page.evaluate(() => db.events.some(e => e.podioItemId === "5001")))) { await page.evaluate(() => window.envssPodio && envssPodio.refresh && envssPodio.refresh()); await sleep(1500); }
  await page.evaluate(() => window.envssPodio.refresh()); await sleep(1500);
  const E = await page.evaluate(() => JSON.parse(JSON.stringify(db.events)));
  const of = item => E.filter(e => e.podioItemId === String(item));
  const n1 = of(5001), n2 = of(5002);
  check(L("new DMIRS-SRS item: every auto-created event is Mining job? Yes, marked under the rule, audited"), n1.length >= 1 && n1.every(e => e.minesAct === true && e.minesRule === "dmirs-srs" && /Mining job\? Yes \(Podio job type DMIRS-SRS\)/.test(e.audit[0].detail)), JSON.stringify(n1.map(e => [e.code, e.minesAct, e.minesRule])));
  check(L("new non-mining item: Mining job? stays No (rule marker only)"), n2.length === 1 && n2[0].minesAct === false && n2[0].minesRule === "dmirs-srs", JSON.stringify(n2.map(e => [e.code, e.minesAct])));
  const g = id => E.find(e => e.id === id);
  check(L("existing event from before v48.23.7 is NOT backfilled (stays No)"), g("e-podio-5010").minesAct === false && !g("e-podio-5010").audit.some(a => /minesAct/.test(a.field || "")), JSON.stringify(g("e-podio-5010").minesAct));
  check(L("rule event: DMIRS-SRS added in Podio turns Mining job? on, audited as a Podio refresh"), g("e-podio-5011").minesAct === true && g("e-podio-5011").audit.some(a => a.action === "Updated from Podio" && /minesAct/.test(a.field) && /minesAct: no → yes/.test(a.detail)), JSON.stringify(g("e-podio-5011").audit.slice(-1)));
  check(L("rule event a tech set to No: left as No"), g("e-podio-5012").minesAct === false);
  check(L("explicit Yes kept when DMIRS-SRS is removed in Podio (never turned off)"), g("e-podio-5013").minesAct === true);
  /* manual start uses the same rule */
  const man = await page.evaluate(() => { const p = db.projects.find(x => x.number === "0019500"); const id = envssAuto.startManual(p, { itemId: "5099", reference: "0019500-Test Client-HYG-DMIRS-SRS-Manual", jobTypes: ["DMIRS-SRS"], startDate: "" }); const e = db.events.find(x => x.id === id); return e ? { m: e.minesAct, r: e.minesRule } : null; });
  check(L("Start fieldwork (manual) on a DMIRS-SRS item: Mining job? Yes"), man && man.m === true && man.r === "dmirs-srs", JSON.stringify(man));
  /* opt-in backfill switch (off by default): auto-created events from before v48.23.7 */
  await page.evaluate(() => { window.ENVSS_CONFIG.minesRefreshExisting = true; }); await page.evaluate(() => window.envssPodio.refresh()); await sleep(1500);
  const b = await page.evaluate(() => JSON.parse(JSON.stringify(db.events.find(e => e.id === "e-podio-5010"))));
  check(L("with ENVSS_CONFIG.minesRefreshExisting = true, the old auto event is turned on (audited)"), b.minesAct === true && b.audit.some(a => /minesAct: no → yes/.test(a.detail || "")), b.minesAct);
  check(L("tech No still kept with the switch on"), await page.evaluate(() => db.events.find(e => e.id === "e-podio-5012").minesAct === false));
  /* Mines Reg badge on the project event list and event screen: after the code, and after the service label when there is one (John t998u) */
  const rows = await page.evaluate(async () => {
    const pj = db.projects.find(x => x.number === "0019501");
    db.events.push({ id: "eplain1", projectId: pj.id, type: "hygiene", stage: "planned", date: "", code: "0019501-009", multiDay: false, minesAct: true, operators: [], audit: [] });
    openProject(pj.id); await new Promise(r => setTimeout(r, 600));
    const row = code => { const el = [...document.querySelectorAll("#app .card .brand-type")].find(e => e.textContent.trim().indexOf(code) === 0); return el ? el.innerText.replace(/\s+/g, " ").trim() : null; };
    const out = { labelled: row("0019501-DMIRS-SRS-001"), plain: row("0019501-009"), aca: row("0019501-ACA-001") };
    const le = db.events.find(e => e.id === "e-podio-5010"); openEvent(le.id); await new Promise(r => setTimeout(r, 400));
    out.h2 = (document.querySelector("#app h2.brand-type") || document.querySelector("#app h2") || {}).innerText || "";
    return out;
  });
  check(L("labelled mine event shows both the service label and the Mines Reg badge, label first"), /^0019501-DMIRS-SRS-001 · DMIRS-SRS Mines Reg$/i.test(rows.labelled || ""), JSON.stringify(rows));
  check(L("another labelled mine event (ACA) shows label then Mines Reg"), /^0019501-ACA-001 · ACA Mines Reg$/i.test(rows.aca || ""), JSON.stringify(rows));
  check(L("unlabelled mine event still shows Mines Reg after the code"), /^0019501-009 Mines Reg$/i.test(rows.plain || ""), JSON.stringify(rows));
  check(L("event screen heading shows the code and Mines Reg"), /^0019501-DMIRS-SRS-001\s+Mines Reg$/i.test((rows.h2 || "").replace(/\s+/g, " ").trim()), JSON.stringify(rows.h2));
  check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
