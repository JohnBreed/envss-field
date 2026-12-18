/* v48.29.0 RPD on site: Chromebook Chrome browser test. Usage: ROOT=$PWD OUT=work/v48-29-0-rpd/shots node work/v48-29-0-rpd/rpd-browser.test.mjs
   Supabase is mocked in memory and *.supabase.co is mapped to a dead local port: nothing reaches production. Names are made up. */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19/harness.mjs";
const OUT = process.env.OUT || "/workspace/guard-shots/v48-29-0-rpd"; fs.mkdirSync(OUT, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail == null ? "" : String(detail) }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail && !ok ? " — " + String(detail).slice(0, 500) : "")); }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const person = (first, last) => ({ first, last, sex: "male", sexSet: true, dob: "1985-03-04", dobD: "04", dobM: "03", dobY: "1985", occupation: "Fitter", company: "Acme Mining", hours: "12", daysOn: "7", daysOff: "7" });
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vp = "chromebook";
const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = [];
page.on("pageerror", e => page.errs.push(String(e))); page.on("console", m => { if (m.type() === "warning" && /rpd/i.test(m.text())) page.errs.push(m.text()); });
await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
const store = {}; mockSupabase(page, store, {});
const ext = []; page.on("request", r => { const u = r.url(); if (!u.startsWith(url) && !u.startsWith("data:") && !/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com|\.supabase\.co\//.test(u)) ext.push(r.method() + " " + u.split("?")[0]); });
const dialogs = []; page.on("dialog", async d => { dialogs.push(d.type() + ": " + d.message()); await d.accept(); });
await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
check("running v48.32.0 with rpd.js loaded (rpd.js module version stays 48.29.0)", await page.evaluate(() => APP_VERSION === "48.32.2" && !!window.ENVSS_RPD && ENVSS_RPD.version === "48.29.0" && document.title === "ENVSS Field v48.32.2"));
check("sw-field precaches rpd.js", fs.readFileSync(path.resolve("sw-field.js"), "utf8").indexOf('"rpd.js?v=" + VERSION') > 0);
await page.evaluate(TODAY => {
  window.ENVSS_CONFIG.admins = ["field.test@envss.com.au"];
  db.projects = [{ id: "p29", number: "0019929", name: "v48.29 RPD test", source: "field", site: "Test site", client: "Acme Mining" }];
  db.events = [
    { id: "eH", projectId: "p29", code: "0019929-001", type: "hygiene", podioJobTypes: ["HYG"], date: TODAY, stage: "planned", audit: [] },
    { id: "eN", projectId: "p29", code: "0019929-002", type: "hygiene", podioEventKind: "noise", podioJobTypes: ["NSEOC"], date: TODAY, stage: "planned", audit: [] },
    { id: "eA", projectId: "p29", code: "0019929-003", type: "hygiene", podioJobTypes: ["ACA", "NSED"], date: TODAY, stage: "planned", audit: [] },
    { id: "eF", projectId: "p29", code: "0019929-AFM-004", type: "fibre", date: TODAY, stage: "planned", audit: [] },
    { id: "eX", projectId: "p29", code: "0019929-005", type: "hygiene", podioJobTypes: ["HYG"], date: TODAY, stage: "planned", audit: [] }];
  db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }, { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
  persist(); }, TODAY);
for (const [e, k] of [["eH", "airborne_personal"], ["eH", "airborne_personal"], ["eH", "airborne_static"], ["eA", "airborne_personal"], ["eX", "airborne_personal"]]) { await page.evaluate((e, k) => addTrain(e, k), e, k); await sleep(200); }
const ids = await page.evaluate((TODAY, p1, p2) => {
  const start = new Date(Date.now() - 2 * 3600e3).toISOString();
  const th = trainsOf("eH"), a = th.filter(t => t.trainKind === "airborne_personal");
  a.forEach((t, i) => Object.assign(t, { contaminantId: "INH", pumpSerial: "P29" + i, headId: "IESS29" + i, mediaId: "C29" + i, startFlow: "2.0", shiftDate: TODAY }));
  Object.assign(a[0], { person: p1, status: "ended", startAt: start, endAt: new Date(Date.now() - 600e3).toISOString(), endFlow: "2.0" });
  Object.assign(a[1], { person: p2, status: "running", startAt: start });
  const ta = trainsOf("eA")[0], tx = trainsOf("eX")[0]; Object.assign(ta, { contaminantId: "INH", person: p1 }); Object.assign(tx, { contaminantId: "INH", person: p2 });
  saveQuiet(); return { A: a[0].id, B: a[1].id, EA: ta.id, EX: tx.id }; }, TODAY, person("Noel", "Testone"), person("Pat", "Testtwo"));
const openEv = async id => { await page.evaluate(i => openEvent(i), id); await sleep(450); };
const EV = id => page.evaluate(i => JSON.parse(JSON.stringify(db.events.find(x => x.id === i))), id);
const T = id => page.evaluate(i => JSON.parse(JSON.stringify(db.trains.find(x => x.id === i))), id);
const shot = async (name, sel, idx) => { if (sel) await page.evaluate((s, i) => { const l = document.querySelectorAll(s); const e = i == null ? l[0] : (i < 0 ? l[l.length + i] : l[i]); if (e) { e.scrollIntoView({ block: "start" }); window.scrollBy(0, -90); } }, sel, idx); await sleep(250); await page.screenshot({ path: path.join(OUT, "rpd-" + vp + "-" + name + ".png") }); };
const has = () => page.evaluate(() => !!document.getElementById("rpdCard"));
const click = sel => page.evaluate(s => document.querySelector(s).click(), sel);

/* 1. where the card shows */
await openEv("eH"); check("card on a hygiene event with airborne samples", await has());
await openEv("eA"); check("card on an ACA + NSED event", await has());
await openEv("eN"); check("no card on a noise-only event", !(await has()));
await openEv("eF"); check("no card on an AFM (fibre) event", !(await has()));
await openEv("eH");
check("card sits with the HPD card position: after sample filters is not required, but it is inside the event page", await page.evaluate(() => !!document.querySelector("#app .wrap #rpdCard")));
await shot("01-empty-card", "#rpdCard");

/* 2. add a half-face reusable with several filters */
await click('#rpdCard [data-rpd="add"]'); await sleep(250);
let ev = await EV("eH");
check("Add respirator creates one blank entry", ev.rpd && ev.rpd.items.length === 1 && ev.rpd.items[0].type === "" && eq(ev.rpd.items[0].filters, []), JSON.stringify(ev.rpd));
check("blank entry shows no filter block until a type is chosen", await page.evaluate(() => !document.querySelector("#rpdCard .rpd-filters")));
check("seven type buttons", await page.evaluate(() => document.querySelectorAll('#rpdCard [data-rpd="type"]').length === 7));
await click('#rpdCard [data-rpd="type"][data-type="half_face"]'); await sleep(250);
check("half-face reusable shows the filter block with every group", await page.evaluate(() => !!document.querySelector("#rpdCard .rpd-filters") && document.querySelectorAll("#rpdCard .rpd-fgl").length === 3 && /Particulate/.test(document.querySelector("#rpdCard .rpd-filters").innerText) && /Gas \/ vapour/.test(document.querySelector("#rpdCard .rpd-filters").innerText) && /Combination/.test(document.querySelector("#rpdCard .rpd-filters").innerText)));
await page.type('#rpdCard [data-rpd-in="make"]', "3M"); await page.type('#rpdCard [data-rpd-in="model"]', "6000 series"); await page.type('#rpdCard [data-rpd-in="size"]', "M");
await click('#rpdCard [data-rpd="filt"][data-code="A1"]'); await sleep(200); await click('#rpdCard [data-rpd="filt"][data-code="P2"]'); await sleep(200);
await click('#rpdCard [data-rpd="filt"][data-code="ABEK1P3"]'); await sleep(200);
ev = await EV("eH"); let it0 = ev.rpd.items[0];
check("make / model / size typed and saved on the event", it0.make === "3M" && it0.model === "6000 series" && it0.size === "M" && it0.type === "half_face", JSON.stringify(it0));
check("several filters can be ticked at once (A1, P2, ABEK1P3)", eq(it0.filters, ["A1", "P2", "ABEK1P3"]), JSON.stringify(it0.filters));
await click('#rpdCard [data-rpd="filt"][data-code="ABEK1P3"]'); await sleep(200);
ev = await EV("eH"); check("tapping a ticked filter unticks it", eq(ev.rpd.items[0].filters, ["A1", "P2"]), JSON.stringify(ev.rpd.items[0].filters));
await page.type('#rpdCard [data-rpd-in="filterOther"]', "3M 6099 spare"); await sleep(150);
check("'Other filter' text is kept", (await EV("eH")).rpd.items[0].filterOther === "3M 6099 spare");
check("fitted line shows the filters live", await page.evaluate(() => /Fitted: A1 \+ P2 \+ 3M 6099 spare/.test(document.querySelector("[data-rpd-sel]").innerText)));
check("top chip says 1 respirator, nothing to complete", await page.evaluate(() => /^1 respirator$/.test(document.getElementById("rpdSum").innerText.trim())), await page.evaluate(() => document.getElementById("rpdSum").innerText));
await shot("02-half-face-with-filters", "#rpdCard .rpd-item");

/* 3. disposable: no filters; PAPR/full-face: filters */
await click('#rpdCard [data-rpd="add"]'); await sleep(250);
await page.evaluate(() => { const it = document.querySelectorAll("#rpdCard .rpd-item")[1]; it.querySelector('[data-type="disp_p2"]').click(); }); await sleep(250);
check("disposable P2 shows no filter block", await page.evaluate(() => !document.querySelectorAll("#rpdCard .rpd-item")[1].querySelector(".rpd-filters") && /no filters to record/.test(document.querySelectorAll("#rpdCard .rpd-item")[1].innerText)));
await page.evaluate(() => { const it = document.querySelectorAll("#rpdCard .rpd-item")[1]; const s = (k, v) => { const el = it.querySelector('[data-rpd-in="' + k + '"]'); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("focusout", { bubbles: true })); }; s("make", "3M"); s("model", "8210"); });
await sleep(200);
await page.evaluate(() => document.querySelectorAll("#rpdCard .rpd-item")[1].querySelector('[data-type="papr"]').click()); await sleep(250);
check("switching to PAPR shows filters", await page.evaluate(() => !!document.querySelectorAll("#rpdCard .rpd-item")[1].querySelector(".rpd-filters")));
check("PAPR with no filter is flagged 'to complete' on the chip", await page.evaluate(() => /1 to complete/.test(document.getElementById("rpdSum").innerText)), await page.evaluate(() => document.getElementById("rpdSum").innerText));
await page.evaluate(() => document.querySelectorAll("#rpdCard .rpd-item")[1].querySelector('[data-code="P3"]').click()); await sleep(250);
await page.evaluate(() => document.querySelectorAll("#rpdCard .rpd-item")[1].querySelector('[data-type="disp_p2"]').click()); await sleep(250);
ev = await EV("eH");
check("filters chosen on PAPR are ignored when the type goes back to disposable (text, not stored as used)", await page.evaluate(() => ENVSS_RPD.filterText(db.events.find(e => e.id === "eH").rpd.items[1]) === "" && ENVSS_RPD.modelText(db.events.find(e => e.id === "eH").rpd.items[1]) === "3M 8210 (disposable P2)"), JSON.stringify(ev.rpd.items[1]));
/* full-face + supplied air */
await click('#rpdCard [data-rpd="add"]'); await sleep(250);
await page.evaluate(() => { const it = document.querySelectorAll("#rpdCard .rpd-item")[2]; it.querySelector('[data-type="full_face"]').click(); }); await sleep(250);
await page.evaluate(() => { const it = document.querySelectorAll("#rpdCard .rpd-item")[2]; const s = (k, v) => { const el = it.querySelector('[data-rpd-in="' + k + '"]'); el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("focusout", { bubbles: true })); }; s("make", "Sundström"); s("model", "SR 200"); });
for (const c of ["Hg-P3", "ABEK1"]) { await page.evaluate(c => document.querySelectorAll("#rpdCard .rpd-item")[2].querySelector('[data-code="' + c + '"]').click(), c); await sleep(200); }
await click('#rpdCard [data-rpd="add"]'); await sleep(250);
await page.evaluate(() => document.querySelectorAll("#rpdCard .rpd-item")[3].querySelector('[data-type="supplied_air"]').click()); await sleep(250);
ev = await EV("eH");
check("four entries with the expected types", eq(ev.rpd.items.map(i => i.type), ["half_face", "disp_p2", "full_face", "supplied_air"]), JSON.stringify(ev.rpd.items.map(i => i.type)));
check("full-face has Hg-P3 and ABEK1", eq(ev.rpd.items[2].filters, ["Hg-P3", "ABEK1"]), JSON.stringify(ev.rpd.items[2].filters));
check("supplied air shows no filters", await page.evaluate(() => !document.querySelectorAll("#rpdCard .rpd-item")[3].querySelector(".rpd-filters")));
/* worn by */
await page.evaluate(() => { const b = [...document.querySelectorAll('#rpdCard .rpd-item')[0].querySelectorAll('[data-rpd="who"]')].find(x => /Testone/.test(x.innerText)); b.click(); }); await sleep(250);
ev = await EV("eH");
check("worn-by tick saved against the sample id; only airborne personal samples listed (not static)", eq(ev.rpd.items[0].appliesTo, [ids.A]) && await page.evaluate(() => document.querySelectorAll('#rpdCard .rpd-item')[0].querySelectorAll('[data-rpd="who"]').length === 2), JSON.stringify(ev.rpd.items[0].appliesTo));
check("every change is in the event audit log (field rpd)", ev.audit.filter(a => a.field === "rpd").length >= 10 && ev.audit.some(a => a.action === "RPD filters set" && /A1 \+ P2/.test(a.detail)) && ev.audit.some(a => a.action === "RPD type set"), ev.audit.filter(a => a.field === "rpd").length);
await shot("03-four-respirators", "#rpdCard");
await shot("03b-full-face-and-supplied-air", "#rpdCard .rpd-item", 2);

/* 4. data survives a reload and goes out in the event payload */
await page.evaluate(() => { persist(); }); await sleep(300);
const before = JSON.stringify((await EV("eH")).rpd);
await page.reload({ waitUntil: "networkidle0" }); await sleep(1000);
check("RPD list survives a reload (device store)", JSON.stringify((await EV("eH")).rpd) === before);
const pushed = await page.evaluate(async () => { try { if (typeof window.syncNow === "function") await window.syncNow(); else if (typeof flushNow === "function") await flushNow(); } catch (e) {} return true; }); await sleep(1500);
const row = store.envss_events && store.envss_events.get("eH");
check("event payload sent to Supabase carries ev.rpd (no SQL needed)", !!(row && row.payload && row.payload.rpd && row.payload.rpd.items.length === 4), row ? JSON.stringify(Object.keys(row.payload || {})).slice(0, 300) : "no row; tables: " + Object.keys(store).join(","));

/* 5. sample screen: pick from the onsite RPD list */
await page.evaluate(id => openTrain(id), ids.A); await sleep(500);
await page.evaluate(() => document.querySelector('[data-yn="rpd"][data-val="yes"]').click()); await sleep(400);
check("sample screen shows 'Pick from the onsite RPD list' above Brand / model", await page.evaluate(() => { const p = document.getElementById("rpdPick"); return !!p && p.parentElement.id === "rpdBox" && /Pick from the onsite RPD list/.test(p.innerText); }));
const opts = await page.evaluate(() => [...document.querySelectorAll("#rpdPickSel, #rpdPick select option")].map(o => o.textContent));
check("pick list has the four respirators, with the ticked one first and marked", /3M 6000 series \(half-face reusable, size M, filters A1 \+ P2 \+ 3M 6099 spare\) \(ticked for this person\)/.test(opts[1] || "") && opts.length === 5, JSON.stringify(opts));
await shot("04-sample-pick", "#rpdBox");
await page.evaluate(() => { const s = document.querySelector("#rpdPick select"); s.value = s.options[1].value; s.dispatchEvent(new Event("change", { bubbles: true })); }); await sleep(500);
const tA = await T(ids.A);
check("picking fills the existing Respirator brand / model box and saves it on the sample", tA.rpd && /^3M 6000 series \(half-face reusable, size M, filters A1 \+ P2 \+ 3M 6099 spare\)$/.test(tA.rpd.model) && tA.rpdAsked === "yes", JSON.stringify(tA.rpd));
check("the change is audited like a typed answer", (tA.audit || []).some(a => /Respirator brand \/ model/.test(a.action + a.field) ), JSON.stringify((tA.audit || []).slice(-3)));
check("the box can still be edited by hand afterwards", await page.evaluate(() => { const el = document.getElementById("rpdModel"); el.value = el.value + " - old cartridges"; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return true; }));
await sleep(400); check("hand edit saved", /old cartridges$/.test((await T(ids.A)).rpd.model));
check("another person's sample lists all four (nothing ticked for them)", await (async () => { await page.evaluate(id => openTrain(id), ids.B); await sleep(400); return page.evaluate(() => !!document.getElementById("rpdPick") && document.querySelectorAll("#rpdPick select option").length === 5 && !/ticked for this person/.test(document.getElementById("rpdPick").innerText)); })());

/* 6. STOP question picker (single STOP, respirator only) */
await page.evaluate(id => openTrain(id), ids.B); await sleep(400);
await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
await click("#btnStop"); await sleep(400);
let kind = "";
for (let i = 0; i < 40 && kind !== "air"; i++) { kind = await page.evaluate(() => { if (document.querySelector('.cg-modal[data-cg="air"]')) return "air"; for (const s of ["#g19Yes", "#v488No", "#v4820AlsoStopNo"]) { const b = document.querySelector(s); if (b) { b.click(); return s; } } const got = [...document.querySelectorAll(".v483-modal button")].find(b => /Got it|OK|Yes/i.test(b.textContent)); if (got) { got.click(); return "got"; } return ""; }); await sleep(250); }
check("STOP opens the respirator question", kind === "air", kind);
await page.evaluate(() => document.querySelector('[data-fu="rpd"] [data-v="yes"]').click()); await sleep(200);
check("STOP question shows 'Pick from the onsite RPD list' inside the Yes block", await page.evaluate(() => { const p = document.getElementById("fuRpdPick"); return !!p && p.parentElement.id === "fuRpdBox" && p.querySelectorAll("option").length === 5; }));
await page.screenshot({ path: path.join(OUT, "rpd-" + vp + "-05-stop-question-pick.png") });
await page.evaluate(() => { const s = document.querySelector("#fuRpdPick select"); s.value = s.options[3].value; s.dispatchEvent(new Event("change", { bubbles: true })); }); await sleep(200);
check("STOP: the pick fills Brand / model", await page.evaluate(() => /^Sundström SR 200 \(full-face reusable, filters Hg-P3 \+ ABEK1\)$/.test(document.getElementById("fuRpdModel").value)), await page.evaluate(() => document.getElementById("fuRpdModel").value));
await page.evaluate(() => { document.querySelector('[data-fu="shaven"] [data-v="yes"]').click(); document.querySelector('[data-fu="fit"] [data-v="yes"]').click(); const c = document.querySelector('[data-fu="com"] [data-v="no"]'); if (c) c.click(); });
await click("#fuSave"); await sleep(500);
const tB = await T(ids.B);
check("STOP: respirator answer saved exactly as before (Yes, model, shaven, fit) and audited", tB.rpdAsked === "yes" && /^Sundström SR 200/.test(tB.rpd.model) && tB.rpd.shaven === "yes" && tB.rpd.fit === "yes" && tB.audit.some(a => a.action === "Changed Respirator brand / model" || /Respirator brand/.test(a.action)), JSON.stringify(tB.rpd));

/* 7. none onsite + picker absent when the list is empty */
await openEv("eA"); await click('#rpdCard [data-rpd="none"]'); await sleep(300);
ev = await EV("eA");
check("None onsite is a valid answer", ev.rpd.status === "none_onsite" && ev.rpd.items.length === 0 && await page.evaluate(() => /No respirators onsite/.test(document.getElementById("rpdCard").innerText) && /None onsite/.test(document.getElementById("rpdSum").innerText)));
await shot("06-none-onsite", "#rpdCard");
await click('#rpdCard [data-rpd="undonone"]'); await sleep(250); check("Undo brings the list back", (await EV("eA")).rpd.status === "" && await page.evaluate(() => !!document.querySelector('#rpdCard [data-rpd="add"]')));
await page.evaluate(id => openTrain(id), ids.EA); await sleep(400);
await page.evaluate(() => document.querySelector('[data-yn="rpd"][data-val="yes"]').click()); await sleep(300);
check("no picker on a sample whose event has no RPD list (box works as before)", await page.evaluate(() => !document.getElementById("rpdPick") && !!document.getElementById("rpdModel")));

/* 8. the respirator question and completion are unchanged by an RPD list (gate reads only the sample) */
const gate = await page.evaluate(ids => { const x = db.trains.find(t => t.id === ids.EX); const a = JSON.stringify(answerItems(x)); const evx = db.events.find(e => e.id === "eX"); evx.rpd = { v: 1, status: "", items: [{ id: "q1", type: "half_face", make: "", model: "", size: "", filters: [], filterOther: "", filterPart: "", appliesTo: [], note: "", addedAt: "", addedBy: "" }] }; const b = JSON.stringify(answerItems(x)); delete evx.rpd; return a === b; }, ids);
check("answerItems (the completion gate) is identical with an incomplete RPD entry on the event", gate);
check("rpd.js is not read anywhere in field.html except the script tag", await page.evaluate(async () => { const t = await (await fetch("field.html")).text(); return (t.match(/\.rpd\b/g) || []).length > 0 && !/\b(ev|event|evt|e)\.rpd\b/.test(t.replace(/<!--[\s\S]*?-->/g, "")); }));

/* 9. kill switch */
await openEv("eH"); check("card present before the kill switch", await has());
await page.evaluate(() => { ENVSS_CONFIG.rpdOnsite = false; render(); }); await sleep(300);
check("ENVSS_CONFIG.rpdOnsite = false removes the card", !(await has()));
await page.evaluate(id => openTrain(id), ids.A); await sleep(400);
check("... and the sample picker", await page.evaluate(() => !document.getElementById("rpdPick")));
await page.evaluate(() => { ENVSS_CONFIG.rpdOnsite = true; render(); }); await sleep(300);
await openEv("eH"); check("switching it back on restores the card with the data", await has() && (await EV("eH")).rpd.items.length === 4);

check("no page errors", page.errs.length === 0, page.errs.join(" | "));
check("nothing left the box (only local + mocked Supabase)", ext.length === 0, ext.join(" | "));
await browser.close(); server.close();
const pass = results.filter(r => r.ok).length;
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), "rpd-browser-results.json"), JSON.stringify({ viewport: vp, passed: pass, failed: results.length - pass, results }, null, 1));
console.log("\n" + pass + "/" + results.length + " passed");
process.exit(pass === results.length ? 0 : 1);
