/* v48.23.6 (John, 5 Dec 2026 AWST, field feedback on a 4 Dec linked air + noise pair):
   1. linked STOP follow-ups grouped by type: air (end flow, respirator, comments), one daily log for the worker, then noise (HPD, LAeq / LCpeak, meter photo)
   2. daily log shared by link (personTag), not typed name; merged never replaced; never "Photo attached" without a photo; Take photo opens the right sample
   3. noise entry-mode switch keeps captured LAeq / LCpeak; a photo only replaces a value it actually read, and a typed one only if confirmed
   Offline + slow photo, mismatched name spelling on the linked pair. Made-up data, Supabase mocked (no production calls).
   Usage: ROOT=<worktree> OUT=<dir> node work/v48-23-6/linked-stop-dailylog.test.mjs */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-19c/harness.mjs";
const OUT = process.env.OUT || "/tmp/v48236-shots"; fs.mkdirSync(OUT, { recursive: true });
const PAGE_JPG = process.env.PAGE_JPG || "/tmp/v48236-page.jpg", METER_JPG = process.env.METER_JPG || "/tmp/v48236-meter.jpg";
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 500) : "")); }
const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9,MAP cdn.jsdelivr.net 127.0.0.1:9"]);
const kind = page => page.evaluate(() => { const m = document.querySelectorAll(".cg-modal"); if (m.length) return [...m].map(x => x.dataset.cg).join("+");
  if (document.getElementById("v488Modal")) return "v488"; if (document.querySelector(".g19-modal")) return "g19"; if (document.getElementById("v4820StopTodo")) return "summary"; return ""; });
async function waitKind(page, want, ms = 6000) { const end = Date.now() + ms; let k = ""; while (Date.now() < end) { k = await kind(page); if (k === want) return k; await sleep(150); } return k; }
async function clearPre(page, ms = 4000) {   /* the pressed sample's own STOP checks (laptop check, flow deviation, notes) */
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const c = await page.evaluate(() => { if (document.querySelector(".cg-modal")) return "cg"; for (const s of ["#g19Yes", "#v488No"]) { const b = document.querySelector(s); if (b) { b.click(); return s; } }
      const got = [...document.querySelectorAll(".v483-modal button")].find(b => /Got it/i.test(b.textContent)); if (got) { got.click(); return "got"; } return ""; });
    if (c === "cg") return; await sleep(200);
  }
}
for (const vp of ["pixel7", "chromebook"]) {
  const P = vp + ": ";
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  const store = {}; mockSupabase(page, store, {});
  let confirmYes = true; const dialogs = [];
  page.on("dialog", d => { dialogs.push(d.type() + ": " + d.message()); if (d.type() === "confirm") return confirmYes ? d.accept() : d.dismiss(); return d.accept(); });
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  check(P + "running v48.23.9 (app + noise.js)", await page.evaluate(() => /^48\.23\.(9|10)(\.\d+)?$/.test(APP_VERSION) && ENVSS_NOISE.version === "48.23.6"));
  await page.evaluate(TODAY => {
    db.projects = [{ id: "p1", number: "0099001", name: "probe", source: "field", site: "Test site" }];
    db.events = [{ id: "e1", projectId: "p1", code: "0099001-001", type: "hygiene", date: TODAY, stage: "planned", minesAct: "no", multiDay: "no", audit: [], noiseCal: { [TODAY]: { start: { ref: "94.0", calOk: "yes" } } } }];
    db.catalogs.contaminants = [{ id: "INH", name: "Inhalable dust", code: "INH", kind: "airborne", headHint: "IESS", flowTolPct: 10, defaultFlow: "2.0" }, { id: "NOISE", name: "Noise dose", code: "NOISE", kind: "noise" }];
    persist(); }, TODAY);
  for (const k of ["airborne_personal", "airborne_personal", "airborne_personal", "airborne_personal", "airborne_personal", "noise_personal", "noise_personal", "airborne_passive", "airborne_static", "airborne_passive", "noise_personal"]) { await page.evaluate(k => addTrain("e1", k), k); await sleep(200); }
  const ids = await page.evaluate(() => {
    const ts = trainsOf("e1"), air = ts.filter(t => !isNoise(t) && t.trainKind === "airborne_personal"), nz = ts.filter(isNoise), start = new Date(Date.now() - 2 * 3600e3).toISOString();
    air.forEach((t, i) => Object.assign(t, { contaminantId: "INH", pumpSerial: "P20" + i, headId: "IESS2" + i, mediaId: "C20" + i, startFlow: "2.0" }));
    nz.forEach((t, i) => { t.dosimeterSerial = "990000" + i; });
    /* linked pair, names typed differently on each sample (the 4 Dec case) */
    Object.assign(air[0], { personTag: "ptH", linkLabel: "A", person: { first: "Sam", last: "Carter", occupation: "Operator" }, status: "running", startAt: start });
    Object.assign(nz[0], { personTag: "ptH", linkLabel: "A", person: { first: "Sam", last: "Cartre", occupation: "Operator" }, status: "running", startAt: start });
    /* second pair, already stopped: airborne holds the sheet, noise was left "attached" with no page (the state that wiped the pages) */
    const end = new Date(Date.now() - 600e3).toISOString();
    Object.assign(air[1], { personTag: "ptB", linkLabel: "B", person: { first: "Kim", last: "Ng", occupation: "Fitter" }, status: "ended", startAt: start, endAt: end, endFlow: "2.0" });
    Object.assign(nz[1], { personTag: "ptB", linkLabel: "B", person: { first: "Kim", last: "Ngg", occupation: "Fitter" }, status: "ended", startAt: start, endAt: end });
    const pg = (pid, at) => ({ pid, path: "p/p1/e/e1/t/" + air[1].id + "/" + pid + ".jpg", bytes: 1000, w: 1502, h: 2000, takenAt: at, at, uploaded: true });
    air[1].dailyLog = { status: "attached", at: end, who: "test", photos: [pg("pa1", "2026-12-04T05:47:28Z"), pg("pa2", "2026-12-04T05:47:36Z")] };
    nz[1].dailyLog = { status: "attached", at: end, who: "test" };
    /* untagged single samples */
    Object.assign(air[2], { person: { first: "Lee", last: "Cole", occupation: "Driller" }, status: "ended", startAt: start, endAt: end, endFlow: "2.0" });
    Object.assign(air[3], { person: { first: "Ray", last: "Moss", occupation: "Driller" }, status: "running", startAt: start });
    Object.assign(air[4], { person: { first: "Joe", last: "Park", occupation: "Driller" }, status: "running", startAt: start });
    const pass = ts.filter(t => t.trainKind === "airborne_passive"), pas = pass[0], sta = ts.find(t => t.trainKind === "airborne_static");
    /* linked passive badge + noise (v48.23.7, John t986u: badges need respirator info, linked or not) */
    const pb = pass[1], np = nz[2]; np.dosimeterSerial = "9900009";
    Object.assign(pb, { contaminantId: "INH", badgeId: "B301", personTag: "ptP", linkLabel: "C", person: { first: "Val", last: "Reid", occupation: "Driller" }, status: "running", startAt: start });
    Object.assign(np, { personTag: "ptP", linkLabel: "C", person: { first: "Val", last: "Reid", occupation: "Driller" }, status: "running", startAt: start });
    Object.assign(pas, { contaminantId: "INH", badgeId: "B300", person: { first: "Ann", last: "Bell", occupation: "Driller" }, status: "running", startAt: start });
    Object.assign(sta, { contaminantId: "INH", pumpSerial: "P300", headId: "IESS30", mediaId: "C300", startFlow: "2.0", location: "Workshop", status: "running", startAt: start });
    saveQuiet(); return { A: air[0].id, N: nz[0].id, A2: air[1].id, N2: nz[1].id, C: air[2].id, D: air[3].id, F: air[4].id, PAS: pas.id, STA: sta.id, PB: pb.id, NP: np.id }; });
  const T = id => page.evaluate(id => JSON.parse(JSON.stringify(db.trains.find(x => x.id === id))), id);
  const D = (fn, id) => page.evaluate((fn, id) => { const t = db.trains.find(x => x.id === id); return v44DailyLog[fn](t); }, fn, id);

  /* ===== 1. linked STOP, offline, slow photo, mismatched name spelling ===== */
  await page.setOfflineMode(true);
  await page.evaluate(() => { const add = envssPhotos.add; envssPhotos.add = async function () { await new Promise(r => setTimeout(r, 2500)); return add.apply(this, arguments); }; });
  check(P + "linked pair with different name spelling counts as one worker (by link)", await page.evaluate(id => v44DailyLog.siblings(db.trains.find(x => x.id === id)).length === 1, ids.A));
  await page.evaluate(id => openTrain(id), ids.A); await sleep(400);
  await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
  await page.click("#btnStop"); await sleep(300);
  check(P + "STOP offers Also stop the linked noise sample", await page.evaluate(() => !!document.getElementById("v4820AlsoStopYes")));
  await page.click("#v4820AlsoStopYes"); await clearPre(page);
  const order = [];
  let k = await waitKind(page, "air"); order.push(k);
  const airTxt = await page.evaluate(() => (document.querySelector('.cg-modal[data-cg="air"]') || {}).innerText || "");
  check(P + "first follow-up is the airborne sample: respirator + comments (one modal at a time)", k === "air" && /Respirator worn\?/.test(airTxt) && /Comments\?/.test(airTxt) && !/End flow/.test(airTxt), k + " | " + airTxt);
  check(P + "no daily-log sheet and no noise prompt while the air follow-ups are open", await page.evaluate(() => !document.getElementById("dlRemind") && !document.querySelector('.cg-modal[data-cg="noise"]')));
  await page.screenshot({ path: `${OUT}/${vp}-1-air-followups.png` });
  await page.click('[data-fu="rpd"] [data-v="yes"]'); await page.type("#fuRpdModel", "3M 6500");
  await page.click('[data-fu="shaven"] [data-v="yes"]'); await page.click('[data-fu="fit"] [data-v="yes"]'); await page.click('[data-fu="com"] [data-v="no"]');
  await page.click("#fuSave"); await sleep(300);
  const a1 = await T(ids.A);
  check(P + "respirator + comments saved on the airborne sample, audited", a1.rpdAsked === "yes" && a1.rpd.model === "3M 6500" && a1.rpd.shaven === "yes" && a1.rpd.fit === "yes" && a1.commentAsked === "no"
    && a1.audit.some(e => e.action === "Changed Respirator worn?" && e.to === "yes" && /after linked STOP/.test(e.detail)) && a1.audit.some(e => e.action === "Changed Comments?"), JSON.stringify({ r: a1.rpd, c: a1.commentAsked }));
  k = await waitKind(page, "log"); order.push(k);
  const logTxt = await page.evaluate(() => (document.querySelector('.cg-modal[data-cg="log"]') || {}).innerText || "");
  check(P + "then ONE daily log for the worker, covering both linked samples", k === "log" && /One field sheet for Sample \d+ \+ Noise Sample \d+/.test(logTxt), logTxt);
  await page.screenshot({ path: `${OUT}/${vp}-2-one-daily-log.png` });
  const [fc] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.click("#fuLogPhoto")]);
  check(P + "Take photo opens the camera on the airborne sample's screen", await page.evaluate(id => view.page === "train" && view.trainId === id, ids.A));
  await fc.accept([PAGE_JPG]); await sleep(800);
  const mid = await page.evaluate(id => { const t = db.trains.find(x => x.id === id); return { st: v44DailyLog.statusOf(t), stored: (t.dailyLog || {}).status || "" }; }, ids.A);
  check(P + "slow photo: nothing marked 'Photo attached' while the page is still being stored", mid.st !== "attached" && mid.stored !== "attached", JSON.stringify(mid));
  for (let i = 0; i < 30 && !(await page.evaluate(id => v44DailyLog.own(db.trains.find(x => x.id === id)).length, ids.A)); i++) await sleep(300);
  const a2 = await T(ids.A), n2 = await T(ids.N);
  check(P + "offline: the page is stored on the airborne sample (on the device, waiting to upload)", (a2.dailyLog.photos || []).length === 1 && a2.dailyLog.status === "attached" && a2.dailyLog.photos[0].uploaded !== true, JSON.stringify(a2.dailyLog));
  check(P + "the linked noise sample gets the same sheet automatically (by link, despite Carter / Cartre)", (await D("statusOf", ids.N)) === "attached" && n2.dailyLog.ref === ids.A && n2.audit.some(e => e.field === "dailyLog" && /Same worker, linked/.test(e.detail)), JSON.stringify(n2.dailyLog));
  check(P + "offline: both changes wait in the device sync queue", await page.evaluate(ids => !!(syncState.pending[ids.A] || syncState.pending["t:" + ids.A] || Object.keys(syncState.pending).some(k => k.includes(ids.A))), ids));
  k = await waitKind(page, "noise"); order.push(k);
  const nzTxt = await page.evaluate(() => (document.querySelector('.cg-modal[data-cg="noise"]') || {}).innerText || "");
  check(P + "then the noise sample: LAeq, LCpeak and hearing protection", k === "noise" && /LAeq/.test(nzTxt) && /LCpeak/.test(nzTxt) && /Hearing protection/.test(nzTxt), nzTxt);
  await page.type("#cgLAeq", "85.1"); await page.type("#cgLCpeak", "104.2"); await page.click('[data-hpd="no"]'); await page.click("#cgYes"); await sleep(300);
  k = await waitKind(page, "meter"); order.push(k);
  check(P + "then the optional meter photo for the noise sample", k === "meter");
  await page.screenshot({ path: `${OUT}/${vp}-3-meter-photo-step.png` });
  await page.click("#fuMeterSkip"); await sleep(700);
  check(P + "order was air → daily log → noise → meter photo", order.join(",") === "air,log,noise,meter", order.join(","));
  check(P + "nothing left to enter, so no 'still to enter' list", !(await page.evaluate(() => !!document.getElementById("v4820StopTodo"))));
  await sleep(2000);
  check(P + "no leftover daily-log reminder for either sample", await page.evaluate(() => !document.getElementById("dlRemind") && v44DailyLog.queue().length === 0), await page.evaluate(() => JSON.stringify(v44DailyLog.queue())));
  const n3 = await T(ids.N);
  check(P + "noise readings saved (typed at STOP)", n3.noise.values.LAeq.v === "85.1" && n3.noise.values.LCpeak.v === "104.2" && n3.hpdAsked === "no");
  await page.setOfflineMode(false);

  /* ===== 2. noise entry mode switch keeps LAeq / LCpeak ===== */
  await page.evaluate(id => openTrain(id), ids.N); await sleep(500);
  const e0 = (await T(ids.N)).noise.entry || "";
  if (e0 !== "manual") { await page.evaluate(() => document.querySelector('[data-nz-entry="manual"]').click()); await sleep(250); }
  await page.evaluate(() => document.querySelector('[data-nz-entry="photo"]').click()); await sleep(300);
  const sw = await T(ids.N);
  check(P + "typed → from photo keeps LAeq and LCpeak, no clearing confirm, logged as kept", sw.noise.entry === "photo" && sw.noise.values.LAeq.v === "85.1" && sw.noise.values.LCpeak.v === "104.2"
    && sw.audit.some(e => /Values entered from a photo/.test(e.action) && /kept LAeq 85.1/.test(e.detail)) && !dialogs.some(d => /will be cleared/.test(d)), JSON.stringify(sw.noise.values));
  await page.evaluate(() => { window.Tesseract = { recognize: async () => ({ data: { text: "smudge 12 ab" } }) }; });
  const up = await page.$('input[data-nz-take="screen"]'); await up.uploadFile(METER_JPG); await sleep(700);
  await page.evaluate(() => { const b = document.getElementById("nzCropWhole"); if (b) b.click(); }); await sleep(2500);
  const r1 = await T(ids.N);
  check(P + "photo read nothing: values untouched", r1.noise.values.LAeq.v === "85.1" && r1.noise.values.LCpeak.v === "104.2" && r1.audit.some(e => /Values read from photo/.test(e.action) && /nothing readable/.test(e.detail)), JSON.stringify(r1.noise.values));
  await page.evaluate(() => { window.Tesseract = { recognize: async () => ({ data: { text: "LAeq 86.0 dB\nLCpeak 104.2 dB" } }) }; });
  confirmYes = false; dialogs.length = 0;
  await page.evaluate(() => { const b = document.getElementById("nzReadAgain"); if (b) b.click(); }); await sleep(2000);
  const r2 = await T(ids.N);
  check(P + "photo reads a different LAeq: asks first; 'Cancel' keeps the typed 85.1", dialogs.some(d => /The photo reads LAeq.* 86\.0 but 85\.1/.test(d)) && r2.noise.values.LAeq.v === "85.1" && r2.audit.some(e => /kept the entered LAeq 85.1/.test(e.detail)), dialogs.join(" | ") + " " + JSON.stringify(r2.noise.values));
  confirmYes = true;
  await page.evaluate(() => { const b = document.getElementById("nzReadAgain"); if (b) b.click(); }); await sleep(2000);
  const r3 = await T(ids.N);
  check(P + "confirmed overwrite replaces it with the photo reading", r3.noise.values.LAeq.v === "86.0" && r3.noise.values.LAeq.src === "ocr" && r3.noise.values.LCpeak.v === "104.2", JSON.stringify(r3.noise.values));
  await page.evaluate(() => document.querySelector('[data-nz-entry="manual"]').click()); await sleep(300);
  const r4 = await T(ids.N);
  check(P + "from photo → typed keeps the values too", r4.noise.entry === "manual" && r4.noise.values.LAeq.v === "86.0" && r4.noise.values.LCpeak.v === "104.2");

  /* ===== 3. merged, never replaced (second pair) ===== */
  await page.evaluate(id => openTrain(id), ids.N2); await sleep(500);
  const c2 = await page.evaluate(() => ({ figs: document.querySelectorAll("#dailyLogCard .dl-photos figure").length, chip: (document.querySelector("#dailyLogCard .dl-chip") || {}).textContent || "", sib: !!document.getElementById("dlSibs") }));
  check(P + "noise sample with 'attached' but no own page shows the airborne's sheet (2 pages)", c2.figs === 2 && /attached \(2\)/.test(c2.chip), JSON.stringify(c2));
  if (c2.sib) { await page.click("#dlSibs"); await sleep(300); }
  const a2b = await T(ids.A2);
  check(P + "Apply to the other samples never overwrites the airborne's own pages", (a2b.dailyLog.photos || []).map(p => p.pid).join(",") === "pa1,pa2" && a2b.dailyLog.status === "attached", JSON.stringify(a2b.dailyLog));
  const fin = await page.$("#dlFiles"); await fin.uploadFile(PAGE_JPG);
  for (let i = 0; i < 40 && !(await page.evaluate(id => v44DailyLog.own(db.trains.find(x => x.id === id)).length, ids.N2)); i++) await sleep(250);
  const a2c = await T(ids.A2), n2c = await T(ids.N2);
  check(P + "a page added on the noise sample is added, the airborne keeps its 2", (n2c.dailyLog.photos || []).length === 1 && (a2c.dailyLog.photos || []).map(p => p.pid).join(",") === "pa1,pa2", JSON.stringify({ n: n2c.dailyLog, a: a2c.dailyLog.photos.length }));
  check(P + "both linked samples show the merged set (3 pages)", (await page.evaluate(ids => [ids.A2, ids.N2].map(id => v44DailyLog.pages(db.trains.find(x => x.id === id)).length).join(","), ids)) === "3,3");
  await page.evaluate(id => openTrain(id), ids.A2); await sleep(500);
  const c3 = await page.evaluate(() => ({ figs: document.querySelectorAll("#dailyLogCard .dl-photos figure").length, del: document.querySelectorAll("#dailyLogCard [data-dldel]").length, help: [...document.querySelectorAll("#dailyLogCard .help")].map(p => p.textContent).join(" ") }));
  check(P + "airborne card shows 3 pages; only its own 2 can be removed there", c3.figs === 3 && c3.del === 2 && /Also showing pages held on/.test(c3.help), JSON.stringify(c3));
  await page.screenshot({ path: `${OUT}/${vp}-4-merged-pages.png`, fullPage: true });

  /* ===== 4. never 'Photo attached' without a photo; reminder camera goes to the right sample ===== */
  await page.evaluate(id => openTrain(id), ids.C); await sleep(400);
  await page.evaluate(() => document.getElementById("dailyLogCard").scrollIntoView({ block: "center" }));
  const [fc2] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.click('#dailyLogCard [data-dl="attached"]')]);
  await fc2.cancel(); await sleep(400);
  const cC = await T(ids.C);
  check(P + "'Photo attached' then camera cancelled: nothing stored as attached", (cC.dailyLog || {}).status !== "attached" && (await D("statusOf", ids.C)) === "", JSON.stringify(cC.dailyLog || null));
  await page.evaluate(id => openTrain(id), ids.D); await sleep(400);
  await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
  await page.click("#btnStop"); await sleep(300);
  for (let i = 0; i < 10; i++) { const c = await page.evaluate(() => { for (const s of ["#g19Yes", "#v488No"]) { const b = document.querySelector(s); if (b) { b.click(); return s; } } return ""; }); if (!c && i > 3) break; await sleep(250); }
  /* v48.23.6 (John t984u): single-sample STOP on a personal pump sample asks the respirator question, as the linked flow does */
  const kD = await waitKind(page, "air");
  const rTxt = await page.evaluate(() => (document.querySelector('.cg-modal[data-cg="air"]') || {}).innerText || "");
  check(P + "single STOP (personal pump sample) asks Respirator worn? only (no end flow / comments repeat)", kD === "air" && /Respirator worn\?/.test(rTxt) && !/Comments\?/.test(rTxt) && !/End flow/.test(rTxt), kD + " | " + rTxt);
  await page.screenshot({ path: `${OUT}/${vp}-5-single-stop-respirator.png` });
  await page.click('[data-fu="rpd"] [data-v="yes"]'); await page.type("#fuRpdModel", "3M 7500"); await page.click('[data-fu="shaven"] [data-v="no"]'); await page.click('[data-fu="fit"] [data-v="yes"]');
  await page.click("#fuSave"); await sleep(400);
  const dR = await T(ids.D);
  check(P + "single STOP respirator answer saved and audited 'at STOP'", dR.rpdAsked === "yes" && dR.rpd.model === "3M 7500" && dR.rpd.shaven === "no" && dR.rpd.fit === "yes" && dR.audit.some(e => e.action === "Changed Respirator worn?" && /at STOP/.test(e.detail)), JSON.stringify(dR.rpd));
  let sheet = ""; for (let i = 0; i < 20 && !sheet; i++) { sheet = await page.evaluate(() => (document.getElementById("dlRemind") || {}).dataset ? document.getElementById("dlRemind").dataset.dlFor : ""); if (!sheet) await sleep(200); }
  check(P + "single STOP still shows the daily-log reminder for that sample", sheet === ids.D, sheet);
  await page.evaluate(id => openTrain(id), ids.C); await sleep(400);   /* another sample is open when the reminder is answered */
  const [fc3] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.click('#dlRemind [data-r="photo"]')]);
  check(P + "reminder Take photo opens the camera on the stopped sample, not the open one", await page.evaluate(id => view.trainId === id, ids.D));
  await fc3.cancel(); await page.evaluate(() => window.dispatchEvent(new Event("focus"))); await sleep(400);
  check(P + "camera cancelled: still not attached", (await D("statusOf", ids.D)) === "" && ((await T(ids.D)).dailyLog || {}).status !== "attached");
  let back = ""; for (let i = 0; i < 20 && !back; i++) { back = await page.evaluate(() => document.getElementById("dlRemind") ? document.getElementById("dlRemind").dataset.dlFor : ""); if (!back) await sleep(250); }
  check(P + "cancelled reminder comes back (still waiting)", back === ids.D, back);
  const [fc4] = await Promise.all([page.waitForFileChooser({ timeout: 5000 }), page.click('#dlRemind [data-r="photo"]')]);
  await fc4.accept([PAGE_JPG]);
  for (let i = 0; i < 40 && !(await page.evaluate(id => v44DailyLog.own(db.trains.find(x => x.id === id)).length, ids.D)); i++) await sleep(250);
  const dD = await T(ids.D);
  check(P + "photo taken from the reminder lands on that sample", (dD.dailyLog.photos || []).length === 1 && (await D("statusOf", ids.D)) === "attached" && (await D("statusOf", ids.C)) === "", JSON.stringify(dD.dailyLog));
  /* ===== 4b. Later on the single-STOP respirator question: asked once, not again (the end-flow question re-presses STOP) ===== */
  await page.evaluate(() => document.querySelectorAll("#dlRemind [data-r=later]").forEach(b => b.click()));
  await page.evaluate(id => openTrain(id), ids.F); await sleep(400);
  await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
  await page.click("#btnStop"); await sleep(300);
  for (let i = 0; i < 10; i++) { const c = await page.evaluate(() => { for (const s of ["#g19Yes", "#v488No"]) { const b = document.querySelector(s); if (b) { b.click(); return s; } } return ""; }); if (!c && i > 3) break; await sleep(250); }
  const kF = await waitKind(page, "air");
  await page.evaluate(() => { const b = document.getElementById("fuLater"); if (b) b.click(); }); await sleep(1800);
  const fF = await T(ids.F);
  check(P + "single STOP respirator: Later closes it and it is not asked a second time", kF === "air" && !(await page.evaluate(() => !!document.querySelector('.cg-modal[data-cg="air"]'))) && fF.status === "ended" && !fF.rpdAsked && fF.audit.filter(e => e.action === "Respirator at STOP: later").length === 1, kF);
  /* ===== 5. v48.23.7 (John t986u): passive badge asked at single STOP too; static still skips ===== */
  for (const [key, label, want] of [["PAS", "passive badge", true], ["STA", "static sample", false]]) {
    await page.evaluate(() => document.querySelectorAll("#dlRemind [data-r=later]").forEach(b => b.click()));
    await page.evaluate(id => openTrain(id), ids[key]); await sleep(400);
    await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
    await page.click("#btnStop"); await sleep(300);
    for (let i = 0; i < 10; i++) { const c = await page.evaluate(() => { for (const s of ["#g19Yes", "#v488No"]) { const b = document.querySelector(s); if (b) { b.click(); return s; } } return ""; }); if (!c && i > 3) break; await sleep(250); }
    await sleep(1200);
    const st = await T(ids[key]);
    const txt = await page.evaluate(() => (document.querySelector('.cg-modal[data-cg="air"]') || {}).innerText || "");
    if (want) {
      check(P + label + ": STOP recorded, then Respirator worn? asked (single STOP)", st.status === "ended" && /Respirator worn\?/.test(txt) && !/End flow/.test(txt), st.status + " | " + txt);
      await page.click('[data-fu="rpd"] [data-v="no"]'); await page.click("#fuSave"); await sleep(400);
      const st2 = await T(ids[key]);
      check(P + label + ": answer saved, audited 'at STOP'", st2.rpdAsked === "no" && st2.audit.some(e => e.action === "Changed Respirator worn?" && /at STOP/.test(e.detail)), st2.rpdAsked);
    } else check(P + label + ": STOP recorded, no respirator question", st.status === "ended" && !txt, st.status + " | " + txt);
  }
  /* ===== 6. linked passive badge + noise: respirator still asked for the badge ===== */
  await page.evaluate(() => document.querySelectorAll("#dlRemind [data-r=later]").forEach(b => b.click()));
  await page.evaluate(id => openTrain(id), ids.PB); await sleep(400);
  await page.evaluate(() => document.getElementById("btnStop").scrollIntoView({ block: "center" }));
  await page.click("#btnStop"); await sleep(300);
  await page.evaluate(() => { const b = document.getElementById("v4820AlsoStopYes"); if (b) b.click(); }); await clearPre(page);
  const kP = await waitKind(page, "air");
  const pTxt = await page.evaluate(() => (document.querySelector('.cg-modal[data-cg="air"]') || {}).innerText || "");
  check(P + "linked STOP: passive badge is asked Respirator worn? (no end flow for a badge)", kP === "air" && /Respirator worn\?/.test(pTxt) && !/End flow/.test(pTxt), kP + " | " + pTxt);
  await page.click('[data-fu="rpd"] [data-v="unknown"]'); await page.click('[data-fu="com"] [data-v="no"]'); await page.click("#fuSave"); await sleep(300);
  check(P + "linked STOP: badge respirator answer saved", (await T(ids.PB)).rpdAsked === "unknown");
  for (let i = 0; i < 30; i++) { const k = await page.evaluate(() => { const l = document.getElementById("fuLogLater"); if (l) { l.click(); return "log"; } const n = document.getElementById("cgNo"); if (n) { n.click(); return "noise"; } const m = document.getElementById("fuMeterSkip"); if (m) { m.click(); return "meter"; } const o = document.getElementById("v4820StopOk"); if (o) { o.click(); return "done"; } return ""; }); if (k === "done") break; await sleep(250); }
  check(P + "no page errors", page.errs.length === 0, page.errs.join(" | "));
  await ctx.close();
}
const failed = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - failed) + "/" + results.length + " passed");
await browser.close(); server.close(); process.exit(failed ? 1 : 0);
