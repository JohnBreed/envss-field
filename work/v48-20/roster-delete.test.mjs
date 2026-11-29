/* v48.20 (John t880u, 29 Nov 2026 AWST): Delete report for UNSIGNED fit reports (hide only, record + photos kept, logged) and
   "Same roster as previous worker" (company, hours, days on / off, location; never name, DOB, sex, occupation).
   Usage: ROOT=<worktree> node work/v48-20/roster-delete.test.mjs. Made-up data. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/workspace/capture-shots/v4820-roster-delete"; fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 400) : "")); }
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
for (const vp of ["pixel7", "chromebook"]) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true); mockSupabase(page, {}, {});
  page.dialogs = []; page.on("dialog", d => { page.dialogs.push(d.message()); d.accept(); });
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  await page.evaluate(TODAY => {
    db.projects = [{ id: "p1", number: "0019919", name: "probe", source: "field", site: "Test mine" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0019919-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: "no", multiDay: "no", audit: [] },
      { id: "ef", projectId: "p1", code: "0019919-RFT-001", type: "fit", date: TODAY, stage: "planned", audit: [] }];
    db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }];
    const rep = (id, o) => Object.assign({ id, eventId: "ef", projectId: "p1", eventCode: "0019919-RFT-001", exercises: [], photo: "", photoRefs: {} }, o);
    db.fitReports = [rep("frA", { firstName: "Trial", lastName: "Report", company: "Co", model: "M1", photo: "envss-photo:abc", photoRefs: { abc: { pid: "abc", path: "p/x/abc.jpg", uploaded: true } } }),
      rep("frE", { firstName: "", lastName: "" }),
      rep("frS", { firstName: "Signed", lastName: "Person", company: "Co", model: "M1", result: "PASS", protocol: "OSHA", sigClient: "data:image/png;base64,AA", signedAt: new Date().toISOString(), techSignOff: { name: "T" } })];
    persist(); }, TODAY);

  /* ---------- Delete report ---------- */
  await page.evaluate(() => openEvent("ef")); await sleep(500);
  const rows0 = await page.evaluate(() => [...document.querySelectorAll("[data-fit-open]")].map(r => r.getAttribute("data-fit-open")));
  check(vp + ": fit event lists all three reports first", ["frA", "frE", "frS"].every(id => rows0.includes(id)), JSON.stringify(rows0));
  await page.evaluate(() => document.querySelector('[data-fit-open="frA"]').click()); await sleep(500);
  const hasDel = await page.evaluate(() => !!document.getElementById("fitDeleteReport"));
  check(vp + ": unsigned report has a Delete report button", hasDel);
  await page.evaluate(() => document.getElementById("fitDeleteReport").scrollIntoView({ block: "center" })); await sleep(200);
  await page.screenshot({ path: `${OUT}/${vp}-1-delete-report-button.png` });
  const nd = page.dialogs.length;
  await page.evaluate(() => document.getElementById("fitDeleteReport").click()); await sleep(600);
  const a = await page.evaluate(() => { const r = db.fitReports.find(x => x.id === "frA"); const ev = db.events.find(e => e.id === "ef"); return { n: db.fitReports.length, del: r.deleted, at: r.deletedAt, by: r.deletedBy, audit: (r.audit || []).map(x => x.action), photo: r.photo, refs: Object.keys(r.photoRefs || {}), evlog: (ev.audit || []).map(x => x.action + ": " + x.detail), rows: [...document.querySelectorAll("[data-fit-open]")].map(x => x.getAttribute("data-fit-open")), page: view.fitScreen }; });
  check(vp + ": asks to confirm, says the record and photos are kept", /Delete this unsigned fit-test report/.test(page.dialogs.slice(nd).join(" ")) && /photos are kept/.test(page.dialogs.slice(nd).join(" ")), page.dialogs.slice(nd).join(" | "));
  check(vp + ": record kept (not removed), marked deleted with who + when, audited", a.n === 3 && a.del === true && a.at && /field\.test/.test(a.by) && a.audit.includes("Report deleted"), JSON.stringify(a));
  check(vp + ": photos kept on the record", a.photo === "envss-photo:abc" && a.refs.includes("abc"), JSON.stringify(a));
  check(vp + ": event audit has 'Fit-test report deleted'", a.evlog.some(x => /Fit-test report deleted/.test(x)), JSON.stringify(a.evlog));
  check(vp + ": deleted report no longer listed or counted", !a.rows.includes("frA") && a.rows.includes("frS"), JSON.stringify(a.rows));
  await page.screenshot({ path: `${OUT}/${vp}-2-after-delete.png` });
  await page.evaluate(() => document.querySelector('[data-fit-open="frE"]').click()); await sleep(400);
  await page.evaluate(() => document.getElementById("fitDeleteReport").click()); await sleep(500);
  check(vp + ": empty report can be deleted too", await page.evaluate(() => db.fitReports.find(x => x.id === "frE").deleted === true && !document.querySelector('[data-fit-open="frE"]')));
  await page.evaluate(() => document.querySelector('[data-fit-open="frS"]').click()); await sleep(400);
  check(vp + ": signed report has NO Delete report button", await page.evaluate(() => !document.getElementById("fitDeleteReport")));
  check(vp + ": synced as a change (pending upload)", await page.evaluate(() => { try { return JSON.stringify(localStorage).includes("frA"); } catch (e) { return false; } }));

  /* ---------- Same roster as previous worker ---------- */
  await page.evaluate(() => { addTrain("e1", "airborne_personal"); }); await sleep(300);
  await page.evaluate(() => { addTrain("e1", "airborne_personal"); }); await sleep(300);
  const ids = await page.evaluate(() => { const ts = trainsOf("e1"); const [a, b] = ts;
    Object.assign(a, { person: { first: "Ana", last: "Lee", occupation: "Fitter", sex: "female", dob: "1990-01-02", company: "Meeka Metals", hours: "12", daysOn: "8", daysOff: "6" }, location: "Gold Room", locationCode: "447" });
    Object.assign(b, { person: { first: "Ben", occupation: "Driller", company: "" } });
    a.audit = (a.audit || []).concat([{ at: new Date().toISOString(), action: "Changed Days off", detail: "" }]);
    saveQuiet(); openTrain(b.id); return { a: a.id, b: b.id }; });
  await sleep(500);
  const btn = await page.evaluate(() => { const b = document.getElementById("v4820RosterBtn"); return b ? b.textContent : ""; });
  check(vp + ": person fields offer 'Same roster as Ana Lee'", /Same roster as Ana Lee/.test(btn), btn);
  await page.evaluate(() => document.getElementById("v4820RosterBtn").scrollIntoView({ block: "center" })); await sleep(200);
  await page.screenshot({ path: `${OUT}/${vp}-3-roster-button.png` });
  await page.click("#v4820RosterBtn"); await sleep(600);
  const r = await page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { p: t.person, loc: t.location, code: t.locationCode, audit: (t.audit || []).map(a => a.action + ": " + (a.detail || "")), dom: ["company", "hours", "daysOn", "daysOff", "location"].map(i => (document.getElementById(i) || {}).value), help: (document.getElementById("v4820RosterHelp") || {}).textContent }; }, ids.b);
  check(vp + ": copies company, hours, days on / off, location (+ SRS code)", r.p.company === "Meeka Metals" && r.p.hours === "12" && r.p.daysOn === "8" && r.p.daysOff === "6" && r.loc === "Gold Room" && r.code === "447", JSON.stringify(r));
  check(vp + ": never name, DOB, sex or occupation", r.p.first === "Ben" && !r.p.last && r.p.occupation === "Driller" && !r.p.sex && !r.p.dob, JSON.stringify(r.p));
  check(vp + ": each copied field is logged + one line naming the source", ["Company", "Hours / shift", "Days on", "Days off", "Location"].every(l => r.audit.some(x => x.startsWith("Changed " + l))) && r.audit.some(x => /Same roster as previous worker: copied from Ana Lee/.test(x)), JSON.stringify(r.audit));
  check(vp + ": the screen shows the copied values", r.dom.join("|") === "Meeka Metals|12|8|6|Gold Room", JSON.stringify(r.dom));
  await page.screenshot({ path: `${OUT}/${vp}-4-roster-copied.png` });
  /* a value already typed is kept */
  await page.evaluate(() => { addTrain("e1", "airborne_personal"); }); await sleep(300);
  const c = await page.evaluate(() => { const t = trainsOf("e1").slice(-1)[0]; t.person = { first: "Cy", occupation: "Fitter", hours: "10" }; saveQuiet(); openTrain(t.id); return t.id; }); await sleep(400);
  await page.click("#v4820RosterBtn"); await sleep(500);
  const k = await page.evaluate(id => db.trains.find(x => x.id === id).person, c);
  check(vp + ": a box already filled is kept (hours 10 stays)", k.hours === "10" && k.company === "Meeka Metals", JSON.stringify(k));
  check(vp + ": no page errors", page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
