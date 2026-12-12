/* Site overview + multi-day Stop & schedule next run (John, 12 Dec 2026 AWST). Chromebook Chrome only: 1366x768 and 1920x869.
   Usage: ROOT=<worktree> node work/site-overview/site-overview.test.mjs [cb1366|cb1920]   (Supabase mocked; no production calls) */
import path from "path"; import fs from "fs";
const HERE = path.dirname(new URL(import.meta.url).pathname); if (process.env.SHOTS) fs.mkdirSync(HERE + "/shots", { recursive: true });
import { serve, launch, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
const UA = "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36";
const VPS = { cb1366: { width: 1366, height: 768, deviceScaleFactor: 1, isMobile: false, hasTouch: true }, cb1920: { width: 1920, height: 869, deviceScaleFactor: 1, isMobile: false, hasTouch: true } };
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 900) : "")); }
const NOW = new Date().toISOString();
const awstYmd = (ms) => new Date(ms + 8 * 3600e3).toISOString().slice(0, 10);
const DAY = 864e5, T0 = Date.now();
const TODAY = awstYmd(T0), YDAY = awstYmd(T0 - DAY), D2AGO = awstYmd(T0 - 2 * DAY), TOM = awstYmd(T0 + DAY), D3 = awstYmd(T0 + 3 * DAY);
const isoAt = (ymd, hm) => new Date(Date.parse(ymd + "T" + hm + ":00+08:00")).toISOString();
const WK = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"], MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const fmtDay = ymd => { const d = new Date(ymd + "T00:00:00Z"); return WK[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()]; };
const P1 = { id: "pPESP1", number: "0019500", name: "PESP shutdown hygiene", site: "PESP Plant", client: "PESP", controller: "Field Tech" };
const P2 = { id: "pPESP2", number: "0019501", name: "PESP asbestos removal", site: "PESP plant ", client: "PESP", controller: "Field Tech" };
const PX = { id: "pOTHER", number: "0019999", name: "Other job", site: "Elsewhere", client: "X", controller: "Field Tech" };
const ev = (id, pid, code, type, date) => ({ id, projectId: pid, code, type, date, stage: "planned", multiDay: true, uploadReady: false, operators: [], audit: [] });
const EVS = [ev("E1", P1.id, "0019500-HYG-001", "hygiene", YDAY), ev("E2", P1.id, "0019500-HYG-002", "hygiene", TODAY), ev("E3", P1.id, "0019500-HYG-003", "hygiene", TOM),
  ev("E4", P1.id, "ENVSS-HYG-AFM-0019500-001", "fibre", TODAY), ev("E5", P2.id, "0019501-HYG-001", "hygiene", TODAY), ev("EX", PX.id, "0019999-HYG-001", "hygiene", TODAY)];
const person = (f, l) => ({ first: f, last: l, occupation: "Fitter", company: "PESP", hours: "12", daysOn: "7", daysOff: "7", sex: "male", sexSet: true, dob: "1985-03-04" });
const A = (who, at, action) => ({ at, who: who + " <" + who.toLowerCase().replace(/ /g, ".") + "@envss.com.au> · ChromeOS · Chrome 156", action, detail: "" });
const air = (id, eid, no, o) => Object.assign({ id, eventId: eid, trainKind: "airborne_personal", mode: "personal", sampleNo: no, pouch: String(no), contaminantId: "RES", status: "prepped", startAt: "", endAt: "", startFlow: "2.2", endFlow: "", pumpSerial: "", headId: "CYC-" + no, mediaId: "C-" + no, rotameter: "3338", v44Equip: true, shiftDate: TODAY, shiftKind: "day", location: "Mill", person: person("Worker", String(no)), rpd: { worn: "" }, audit: [A("Minah Tech", NOW, "Created")] }, o);
const T = [
  air("tRunToday", "E2", 1, { status: "running", startAt: isoAt(TODAY, "06:10"), pumpSerial: "84274", startLoc: { lat: -32.1, lng: 115.8, acc: 8 }, audit: [A("Minah Tech", isoAt(TODAY, "06:05"), "Created"), A("Sarah Weber", isoAt(TODAY, "06:10"), "START pressed")] }),
  air("tRunWeak", "E1", 2, { status: "running", shiftDate: TODAY, startAt: isoAt(TODAY, "06:20"), pumpSerial: "84275", startLoc: { lat: -32.1, lng: 115.8, acc: 120 } }),
  air("tRunNoGps", "E2", 3, { status: "running", startAt: isoAt(TODAY, "06:30"), pumpSerial: "84276" }),
  air("tPrepToday", "E2", 4, { pumpSerial: "84277" }),
  air("tTomorrow", "E3", 1, { shiftDate: TOM, pumpSerial: "84278", scheduledStartAt: isoAt(TOM, "07:00") }),
  air("tLater", "E3", 2, { shiftDate: D3, pumpSerial: "84279" }),
  air("tOverdue", "E1", 3, { shiftDate: D2AGO, pumpSerial: "84280" }),
  air("tRunYday", "E1", 4, { status: "running", shiftDate: YDAY, startAt: isoAt(YDAY, "18:00"), pumpSerial: "84281", startLoc: { lat: -32.1, lng: 115.8, acc: 15 } }),
  air("tStopped", "E1", 1, { status: "ended", shiftDate: YDAY, startAt: isoAt(YDAY, "06:00"), endAt: isoAt(YDAY, "17:00"), endFlow: "2.2", pumpSerial: "84282", startLoc: { lat: -32.1, lng: 115.8, acc: 6 }, endLoc: { lat: -32.1, lng: 115.8, acc: 9 }, rpd: { worn: "no" }, rpdAsked: "no", rejectAsked: "no", equipAsked: "no", commentAsked: "no" }),
  air("tRejected", "E2", 5, { status: "rejected", rejectCode: "pump_fault", rejectAsked: "yes", startAt: isoAt(TODAY, "06:00"), pumpSerial: "84283" }),
  { id: "tAfm0", eventId: "E4", trainKind: "blank", mode: "blank", sampleNo: 0, pouch: "0", contaminantId: "ASB", status: "prepped", cowlNo: "11111", mediaId: "11111", shiftDate: TODAY, audit: [] },
  { id: "tAfm1", eventId: "E4", trainKind: "fibre_static", mode: "static", sampleNo: 1, pouch: "1", contaminantId: "ASB", status: "running", cowlNo: "13917", mediaId: "13917", duSerial: "DU962561", pumpSerial: "92530", location: "1 - North Eastern Boundary", startFlow: "2.0", endFlow: "2.0", startAt: isoAt(TODAY, "06:45"), shiftDate: TODAY, shiftKind: "day", startLoc: { lat: -32.1, lng: 115.8, acc: 5 }, audit: [A("Minah Tech", isoAt(TODAY, "06:45"), "START pressed")] },
  air("tP2", "E5", 1, { pumpSerial: "84290" }),
  air("tOther", "EX", 1, { status: "running", startAt: isoAt(TODAY, "06:00"), pumpSerial: "99999" })
];
function store() {
  const projs = [P1, P2, PX];
  return {
    envss_projects: new Map(projs.map(p => [p.id, { id: p.id, payload: p, updated_at: NOW }])),
    envss_events: new Map(EVS.map(e => [e.id, { id: e.id, project_id: e.projectId, payload: e, updated_at: NOW }])),
    envss_trains: new Map(T.map(t => [t.id, { id: t.id, event_id: t.eventId, payload: t, updated_at: NOW }])),
    envss_deletions: new Map(), envss_hires: new Map(), envss_fit_reports: new Map(), v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map()
  };
}
const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["cb1366", "cb1920"];
async function open(vp) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.dialogs = []; page.on("dialog", async dl => { page.dialogs.push(dl.message()); await dl.accept().catch(() => {}); });
  await page.setViewport(VPS[vp]); await page.setUserAgent(UA); await page.setRequestInterception(true);
  mockSupabase(page, store(), {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" });
  await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(1800);
  await page.evaluate(x => { try { window.pullActivity = async function () {}; } catch (e) {}
    x.p.forEach(p => { if (!db.projects.some(y => y.id === p.id)) db.projects.push(p); });
    x.e.forEach(e => { if (!db.events.some(y => y.id === e.id)) db.events.push(e); });
    x.t.forEach(t => { if (!db.trains.some(y => y.id === t.id)) db.trains.push(t); }); persist(); }, { p: [P1, P2, PX], e: EVS, t: T });
  await sleep(200);
  return { page, ctx };
}
const rows = page => page.$$eval(".so-row", els => els.map(e => ({ id: e.dataset.soTrain, st: e.dataset.soState, b: e.dataset.soBucket, ev: e.dataset.soEvent, border: getComputedStyle(e).borderLeftColor, stateBg: getComputedStyle(e.querySelector(".so-state")).backgroundColor, text: e.innerText, day: (e.querySelector(".so-day") || {}).innerText })));
const GREEN = "rgb(30, 142, 78)", ORANGE = "rgb(224, 122, 31)";
async function idleModals(page, ms = 6000) {   /* answers the existing STOP follow-up questions the way a tech would */
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const did = await page.evaluate(() => {
      const offer = document.getElementById("soOffer"); if (offer) return "offer";
      const btn = [...document.querySelectorAll('.v46-modal button, .v483-modal button, #v488Modal button, .v488-modal button, .g19-modal button, .cg-modal button, .v4820-modal button')]
        .filter(b => !b.closest(".so-modal") && b.offsetParent !== null).sort((a, b) => (/^(Later|Skip)$/i.test(b.textContent.trim()) ? 1 : 0) - (/^(Later|Skip)$/i.test(a.textContent.trim()) ? 1 : 0)).find(b => /^(Rotameter reads|Press STOP|No|Later|Skip|OK|Not now|No deviation|No, same flow)/i.test(b.textContent.trim()));
      if (btn) { const t = btn.textContent.trim(); btn.click(); return "clicked:" + t; }
      return "";
    });
    if (did === "offer") return "offer";
    await sleep(300);
  }
  return "none";
}
for (const vp of vps) {
  const L = s => vp + ": " + s;
  const { page, ctx } = await open(vp);
  /* 1. aggregation */
  await page.evaluate(() => openProject("pPESP1")); await sleep(400);
  const entry = await page.$("#btnSiteOverview");
  check(L("Project events screen has a Site overview button with active / running counts"), !!entry && /Site overview/.test(await page.$eval("#btnSiteOverview", b => b.innerText)) && /\b9 active\b/.test(await page.$eval("#btnSiteOverview", b => b.innerText)), entry ? await page.$eval("#btnSiteOverview", b => b.innerText) : "missing");
  await page.click("#btnSiteOverview"); await sleep(400);
  check(L("Site overview opens (view.page = site, header + counts)"), await page.evaluate(() => view.page === "site" && !!document.getElementById("siteOverview") && /across 4 events/.test(document.getElementById("soCounts").innerText)), await page.evaluate(() => (document.getElementById("soCounts") || {}).innerText));
  await page.click("#soAll"); await sleep(300);
  let R = await rows(page);
  const evSet = [...new Set(R.map(r => r.ev))].sort();
  check(L("All: aggregates every sample across the 4 concurrent PESP events (E1–E4) in one list"), JSON.stringify(evSet) === JSON.stringify(["E1", "E2", "E3", "E4"]) && R.length === 12, { evSet, n: R.length });
  check(L("Other projects / other sites are not mixed in"), !R.some(r => r.id === "tOther" || r.id === "tP2"));
  /* whole-site toggle (same site, second Podio project) */
  check(L("Whole site chip shown (2 projects at PESP Plant)"), !!(await page.$("#soWhole")) && /2 projects/.test(await page.$eval("#soWhole", b => b.innerText)));
  await page.click("#soWhole"); await sleep(300);
  R = await rows(page);
  check(L("Whole site adds the second PESP project's event (E5) but not the other site"), R.some(r => r.id === "tP2") && !R.some(r => r.id === "tOther"), R.map(r => r.id));
  await page.click("#soWhole"); await sleep(300);
  R = await rows(page);
  /* 2. colours */
  const by = id => R.find(r => r.id === id) || {};
  check(L("Running rows are green (border + badge)"), ["tRunToday", "tRunWeak", "tRunNoGps", "tAfm1", "tRunYday"].every(id => by(id).st === "running" && by(id).border === GREEN && by(id).stateBg === GREEN), ["tRunToday", "tAfm1"].map(by));
  check(L("Not-started / scheduled rows are orange (border + badge)"), ["tPrepToday", "tTomorrow", "tLater", "tOverdue"].every(id => /notstarted|scheduled/.test(by(id).st) && by(id).border === ORANGE && by(id).stateBg === ORANGE), ["tPrepToday", "tTomorrow"].map(by));
  check(L("Stopped / rejected rows are muted (neither green nor orange)"), ["tStopped", "tRejected"].every(id => by(id).border !== GREEN && by(id).border !== ORANGE) && by("tStopped").st === "stopped" && by("tRejected").st === "void", [by("tStopped"), by("tRejected")]);
  check(L("Scheduled sample shows 'Scheduled 07:00'"), /Scheduled 07:00/.test(by("tTomorrow").text), by("tTomorrow").text);
  /* 3. active only */
  await page.click("#soActive"); await sleep(300);
  R = await rows(page);
  check(L("Active only: only running and not-started samples (stopped, rejected, blank hidden)"), R.length === 9 && R.every(r => /running|notstarted|scheduled/.test(r.st)) && !R.some(r => ["tStopped", "tRejected", "tAfm0"].includes(r.id)), R.map(r => r.id + ":" + r.st));
  check(L("Active only is the default when the overview opens"), await page.evaluate(() => { view.so = null; openSiteOverview("pPESP1"); return document.getElementById("soActive").classList.contains("on"); }));
  if (process.env.SHOTS) { await sleep(300); await page.screenshot({ path: HERE + "/shots/" + vp + "-1-site-overview-active.png", fullPage: true }); }
  /* 4. day groups */
  R = await rows(page);
  const groups = await page.$$eval(".so-group", gs => gs.map(g => ({ k: g.dataset.soGroup, h: g.querySelector(".so-gh").innerText, ids: [...g.querySelectorAll(".so-row")].map(r => r.dataset.soTrain) })));
  const G = k => groups.filter(g => g.k === k);
  check(L("Groups in order: Earlier / Overdue, Today, Tomorrow, Later days"), JSON.stringify(groups.map(g => g.k)) === JSON.stringify(["earlier", "today", "tomorrow", "later"]), groups.map(g => g.k));
  check(L("Today group (AWST " + TODAY + ") holds today's running + prepped samples"), G("today").length === 1 && ["tRunToday", "tRunWeak", "tRunNoGps", "tPrepToday", "tAfm1"].every(id => G("today")[0].ids.includes(id)) && G("today")[0].h.includes("Today · " + fmtDay(TODAY)), G("today"));
  check(L("Tomorrow group holds the scheduled 07:00 sample, labelled Tomorrow · " + fmtDay(TOM)), G("tomorrow").length === 1 && G("tomorrow")[0].ids.join() === "tTomorrow" && G("tomorrow")[0].h.includes("Tomorrow · " + fmtDay(TOM)) && by("tTomorrow").day.includes("Tomorrow"), G("tomorrow"));
  check(L("Later days group labelled " + fmtDay(D3)), G("later").length === 1 && G("later")[0].ids.join() === "tLater" && G("later")[0].h.includes(fmtDay(D3)) && R.find(r => r.id === "tLater").day === fmtDay(D3), G("later"));
  check(L("Earlier / Overdue holds unfinished prior-day samples (prepped 2 days ago, running since yesterday) with Overdue badges"), G("earlier").length === 1 && ["tOverdue", "tRunYday"].every(id => G("earlier")[0].ids.includes(id)) && R.filter(r => r.b === "earlier").every(r => /^Overdue · /.test(r.day)), { g: G("earlier"), d: R.filter(r => r.b === "earlier").map(r => r.day) });
  await page.click('[data-so-day="tomorrow"]'); await sleep(300);
  R = await rows(page);
  check(L("Day filter Tomorrow shows only tomorrow's sample"), R.length === 1 && R[0].id === "tTomorrow", R.map(r => r.id));
  await page.click('[data-so-day="all"]'); await sleep(300);
  /* 6. GPS + audit read from the sample, no copies */
  const before = await page.evaluate(() => JSON.stringify(db.trains.filter(t => /^t(Run|Stop|Prep|Tom|Lat|Over|Rej|Afm)/.test(t.id)).map(t => t)));
  await page.click("#soAll"); await sleep(300);
  R = await rows(page);
  check(L("GPS ✓ with accuracy from t.startLoc (±8 m)"), /Start GPS ✓ ±8 m/.test(by("tRunToday").text), by("tRunToday").text);
  check(L("GPS >50 m warning when the start fix was poor (±120 m)"), /Start GPS >50 m \(±120 m\)/.test(by("tRunWeak").text) && await page.$eval('[data-so-train="tRunWeak"] .so-gps', e => e.classList.contains("warn")));
  check(L("No GPS warning when started without a fix"), /Start No GPS/.test(by("tRunNoGps").text));
  check(L("Stopped sample shows start and stop GPS from startLoc / endLoc"), /Start GPS ✓ ±6 m · Stop GPS ✓ ±9 m/.test(by("tStopped").text), by("tStopped").text);
  check(L("Not-started sample shows GPS —"), /GPS —/.test(by("tPrepToday").text));
  check(L("Last audit entry (action · who · AWST time) from t.audit"), /Last: START pressed · Sarah Weber · /.test(by("tRunToday").text) && by("tRunToday").text.includes(fmtDay(TODAY) + " 06:10 AWST"), by("tRunToday").text);
  check(L("Rows show event badge, sample no, worker / location, pump serial, cowl + DU"), /HYG-002/.test(by("tRunToday").text) && /Sample 1/.test(by("tRunToday").text) && /Worker 1 · Mill/.test(by("tRunToday").text) && /Pump 84274/.test(by("tRunToday").text) && /Cowl 13917 · DU962561/.test(by("tAfm1").text) && /Pump 92530/.test(by("tAfm1").text), [by("tRunToday").text, by("tAfm1").text]);
  const after = await page.evaluate(() => JSON.stringify(db.trains.filter(t => /^t(Run|Stop|Prep|Tom|Lat|Over|Rej|Afm)/.test(t.id)).map(t => t)));
  check(L("Rendering the overview does not change any sample (no parallel GPS / audit fields)"), before === after);
  /* check-off is device-only */
  await page.click('[data-so-check="tPrepToday"]'); await sleep(300);
  const ck = await page.evaluate(() => ({ ls: JSON.parse(localStorage.getItem("envss-site-checks-v1") || "{}"), t: db.trains.find(x => x.id === "tPrepToday"), shown: !!document.querySelector('[data-so-train="tPrepToday"].so-checked') }));
  check(L("Arrival check-off ticks the row, kept on this device only (sample record untouched)"), ck.shown && ck.ls.ids && ck.ls.ids.tPrepToday && !("siteChecked" in ck.t) && ck.t.audit.length === 1, ck);
  /* Open goes to the sample, with a way back */
  await page.click('[data-so-open="tRunToday"]'); await sleep(400);
  check(L("Open jumps to the sample; ← Site overview returns"), await page.evaluate(() => view.page === "train" && view.trainId === "tRunToday" && !!document.getElementById("btnBackSite")));
  await page.click("#btnBackSite"); await sleep(300);
  check(L("Back on the site overview"), await page.evaluate(() => view.page === "site"));
  /* event screen entry */
  await page.evaluate(() => openEvent("E2")); await sleep(300);
  check(L("Event screen has a Site overview button"), !!(await page.$("#btnSiteOverviewEv")));
  check(L("no page errors so far"), page.errs.length === 0, page.errs);

  /* 5a. AFM pump: STOP -> offer -> schedule tomorrow 07:00 with a new cowl (typed) */
  await page.evaluate(() => openTrain("tAfm1")); await sleep(500);
  await page.click("#btnStop");
  const got = await idleModals(page, 9000);
  if (got !== "offer") console.log("DEBUG", await page.evaluate(() => ({ st: db.trains.find(x => x.id === "tAfm1").status, end: db.trains.find(x => x.id === "tAfm1").endAt, modals: [...document.querySelectorAll('.v46-modal, .v483-modal, #v488Modal, .g19-modal, .cg-modal, [aria-modal="true"]')].map(m => m.className + "|" + m.innerText.slice(0, 200)), page: view.page })));
  check(L("AFM: after STOP (and its follow-ups) the app offers 'Schedule next run' on this pump"), got === "offer", { got, dialogs: page.dialogs });
  if (process.env.SHOTS) await page.screenshot({ path: HERE + "/shots/" + vp + "-2-offer-after-stop.png" });
  await page.click("#soOfferYes"); await sleep(300);
  if (process.env.SHOTS) await page.screenshot({ path: HERE + "/shots/" + vp + "-3-schedule-next-run.png" });
  const pre = await page.evaluate(() => ({ ev: document.getElementById("soEvent").value, pump: document.getElementById("soPump").value, loc: document.getElementById("soLoc").value, flow: document.getElementById("soFlow").value, date: document.getElementById("soDate").value, time: document.getElementById("soTime").value, du: !!document.getElementById("soDuScan") }));
  check(L("AFM: pre-filled same event, pump, location, start flow; tomorrow (AWST) 07:00; DU scan button offered"), pre.ev === "E4" && pre.pump === "92530" && pre.loc === "1 - North Eastern Boundary" && pre.flow === "2.0" && pre.date === TOM && pre.time === "07:00" && pre.du, pre);
  await page.type("#soCowl", "1391"); await page.click("#soCreate"); await sleep(200);
  check(L("AFM: 4-digit cowl is refused"), await page.evaluate(() => !document.getElementById("soErr").hidden && /5 digits/.test(document.getElementById("soErr").textContent)));
  await page.evaluate(() => { document.getElementById("soCowl").value = ""; }); await page.type("#soCowl", "13917"); await page.click("#soCreate"); await sleep(200);
  check(L("AFM: duplicate cowl in this event is refused"), await page.evaluate(() => /already on Pump 1/.test(document.getElementById("soErr").textContent)), await page.evaluate(() => document.getElementById("soErr").textContent));
  await page.evaluate(() => { document.getElementById("soCowl").value = ""; }); await page.type("#soCowl", "14002"); await page.type("#soDu", "DU962999");
  await page.click("#soCreate"); await sleep(600);
  const made = await page.evaluate(() => { const n = db.trains.find(x => x.scheduledFromSampleId === "tAfm1"); const o = db.trains.find(x => x.id === "tAfm1"); const e = eventById("E4");
    return { n, oAudit: o.audit.slice(-3), evAudit: (e.audit || []).slice(-3), oStatus: o.status }; });
  const n = made.n || {};
  check(L("AFM: new sample created on the same pump with the new cowl, not started, tomorrow 07:00 AWST"), n.eventId === "E4" && n.pumpSerial === "92530" && n.cowlNo === "14002" && n.mediaId === "14002" && n.duSerial === "DU962999" && n.status === "prepped" && !n.startAt && n.shiftDate === TOM && n.scheduledStartAt === isoAt(TOM, "07:00") && n.location === "1 - North Eastern Boundary" && n.startFlow === "2.0" && n.trainKind === "fibre_static" && n.sampleNo === 2, n);
  check(L("AFM: previous sample stays stopped"), made.oStatus === "ended");
  check(L("AFM: logged in the existing audit trails (t.audit of both samples + ev.audit), who = signed-in account"), made.oAudit.some(a => a.action === "Next run scheduled" && /Pump 2/.test(a.detail) && /14002/.test(a.detail) && /V46 Test/.test(a.who)) && (n.audit || []).length === 1 && /scheduled next run from Pump 1/.test(n.audit[0].detail) && made.evAudit.some(a => /Pump 2 scheduled \(next run of Pump 1\)/.test(a.action)), made);
  check(L("AFM: no separate audit store created"), await page.evaluate(() => Object.keys(localStorage).filter(k => /audit/i.test(k) && !/^envss-field/.test(k)).length === 0));
  await page.click("#soToastGo"); await sleep(400);
  await page.click("#soActive"); await sleep(300);
  R = await rows(page);
  const nr = R.find(r => r.id === n.id) || {};
  check(L("AFM: the new run appears straight away under Tomorrow in orange in the site overview"), nr.b === "tomorrow" && nr.st === "scheduled" && nr.border === ORANGE && /Scheduled 07:00/.test(nr.text) && /Cowl 14002/.test(nr.text), nr);
  check(L("AFM: stopped Pump 1 is hidden by Active only"), !R.some(r => r.id === "tAfm1"));
  if (process.env.SHOTS) await page.screenshot({ path: HERE + "/shots/" + vp + "-4-tomorrow-run-in-overview.png", fullPage: true });
  await page.evaluate(id => openTrain(id), n.id); await sleep(400);
  check(L("AFM: the scheduled sample shows its scheduled start; START still works normally"), await page.evaluate(() => /Scheduled start .* 07:00 AWST/.test((document.getElementById("soSchedNote") || {}).innerText || "") && !document.getElementById("btnStart").disabled));
  await page.evaluate(() => openTrain("tAfm1")); await sleep(400);
  check(L("AFM: stopped sample shows the next run and a Schedule another run button"), await page.evaluate(() => /Pump 2/.test((document.getElementById("soNextNote") || {}).innerText || "") && /Schedule another run/.test((document.getElementById("btnScheduleNext") || {}).innerText || "")));

  /* 5b. hygiene pump sample: STOP -> follow-ups -> offer -> schedule (other date / time, same worker) */
  await page.evaluate(() => openTrain("tRunToday")); await sleep(500);
  await page.evaluate(() => { const f = document.getElementById("endFlow"); if (f) f.value = "2.2"; });
  await page.click("#btnStop");
  const got2 = await idleModals(page, 12000);
  if (got2 !== "offer") console.log("DEBUG2", await page.evaluate(() => ({ modals: [...document.querySelectorAll('.v46-modal, .v483-modal, .v488-modal, .g19-modal, .cg-modal, .v44-dlg-wrap, [aria-modal="true"], [role="dialog"]')].map(m => m.className + "|" + m.innerText.slice(0, 300) + "|" + [...m.querySelectorAll("button")].map(b => b.textContent.trim()).join(" / ")) })));
  check(L("Hygiene: after STOP + follow-ups, Schedule next run is offered"), got2 === "offer", { got2, dialogs: page.dialogs, status: await page.evaluate(() => db.trains.find(x => x.id === "tRunToday").status) });
  if (got2 === "offer") {
    await page.click("#soOfferYes"); await sleep(300);
    await page.evaluate(d => { document.getElementById("soDate").value = d; document.getElementById("soTime").value = "06:30"; }, D3);
    await page.type("#soCowl", "C-1"); await page.click("#soCreate"); await sleep(200);
    check(L("Hygiene: re-using the previous cassette is refused"), await page.evaluate(() => /already used on Sample 1/.test(document.getElementById("soErr").textContent)), await page.evaluate(() => document.getElementById("soErr").textContent));
    await page.evaluate(() => { document.getElementById("soCowl").value = ""; }); await page.type("#soCowl", "C-901");
    await page.click("#soCreate"); await sleep(600);
    const h = await page.evaluate(() => db.trains.find(x => x.scheduledFromSampleId === "tRunToday"));
    check(L("Hygiene: new sample on the same pump, worker, contaminant; edited date/time kept (" + D3 + " 06:30 AWST)"), h && h.pumpSerial === "84274" && h.mediaId === "C-901" && h.contaminantId === "RES" && h.person.first === "Worker" && h.shiftDate === D3 && h.scheduledStartAt === isoAt(D3, "06:30") && h.status === "prepped" && h.eventId === "E2" && !h.startAt && h.rpd.worn === "", h);
    await page.evaluate(() => openSiteOverview("pPESP1")); await sleep(300);
    R = await rows(page);
    const hr = R.find(r => h && r.id === h.id) || {};
    check(L("Hygiene: appears under Later days (" + fmtDay(D3) + ") in orange"), hr.b === "later" && hr.border === ORANGE, hr);
  }
  /* not offered on passive badges / noise / blanks */
  check(L("Not offered for blanks, noise or passive badges"), await page.evaluate(() => [{ trainKind: "blank" }, { trainKind: "noise_personal", contaminantId: "NOISE" }, { trainKind: "airborne_passive" }].every(x => !soInternals.eligible(Object.assign({ status: "ended", endAt: "x", audit: [] }, x)))));
  check(L("no page errors"), page.errs.length === 0, page.errs);
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter(r => !r.ok).length;
console.log(bad ? "FAILED " + bad + " of " + results.length : "ALL PASS " + results.length);
process.exit(bad ? 1 : 0);
