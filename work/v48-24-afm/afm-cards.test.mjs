/* DRAFT (6 Dec 2026 AWST) AFM cards by Podio project + Podio AFM status + inline awaiting lab + label modes + write-back (OFF by default).
   Data = the live v_field_afm_status rows read (select only) on 6 Dec 2026 from the Podio mirror, plus made-up field events that
   stress the keys (two field events sharing one code / reference for 3309 + 3310; an AFM field event on the CLOSED Burswood-010 project).
   Supabase and the edge function are MOCKED; nothing reaches Podio or Supabase.
   Usage: ROOT=<worktree> node work/v48-24-afm/afm-cards.test.mjs [pixel7|chromebook]
          SHOTS=<dir> adds screenshots. BEFORE=1 = screenshots only (run against main for the 'before' set). */
import fs from "fs"; import path from "path";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../projlist/harness.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const LIVE = JSON.parse(fs.readFileSync(path.join(HERE, "live_status_rows_20261206.json"), "utf8"));
const results = [];
function check(name, ok, detail) { results.push({ ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail != null && !ok ? " — " + String(detail).slice(0, 700) : "")); }
const BEFORE = !!process.env.BEFORE, SHOTS = process.env.SHOTS || "";
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const TODAY = "2026-12-06", NOW = new Date().toISOString();

const proj = (item, job, name, status, controller, site) => ({ id: "podio-" + item, payload: { id: "podio-" + item, number: job, name, source: "podio", status, active: !/closed|cancel|hold/i.test(status), podioItemId: String(item), controller, site, client: name.split("-")[1] || "" }, updated_at: NOW });
const fibre = (id, projectId, code, item, date, stage, extra) => ({ id, payload: Object.assign({ id, projectId, type: "fibre", stage, date, code, podioReference: code, podioAfmItemId: String(item), multiDay: false, minesAct: false, operators: [], audit: [] }, extra || {}), updated_at: NOW });

function afmEventsView() {   /* what the live v_field_afm_events returns today: open (planned) events only */
  return LIVE.filter(r => r.afm_stage === "planned").map(r => ({ item_id: r.item_id, title: "x", last_edit_on: NOW, synced_at: NOW, fields: {
    project: { title: r.project_title, app_id: 21851342, item_id: r.project_item_id }, "reference-3": r.reference,
    "samples-date": { start: r.start_local + ":00" }, "generate-report": r.coc_generated, "send-report": r.coc_sent,
    "generate-final-report": r.report_status, "send-final-report-to-client": r.send_final, company: "Client" } }));
}
function afmSamplesView() {
  return [
    { item_id: 99000001, event_item_id: "3402363104", title: "s", last_edit_on: NOW, synced_at: NOW, fields: { "job-site": { item_id: 3402363104, title: "x" }, "sample-number": 0, default: "Yes", "sample-by": [{ title: "Jade Van Schalkwyk", item_id: 1 }, { title: "Jerico Sanchez", item_id: 2 }] } },
    { item_id: 99000002, event_item_id: "3402363104", title: "s", last_edit_on: NOW, synced_at: NOW, fields: { "job-site": { item_id: 3402363104, title: "x" }, "sample-number": 1, "sample-by": [{ title: "Jade Van Schalkwyk", item_id: 1 }] } }
  ];
}
function store(opts = {}) {
  const live = LIVE.map(r => Object.assign({}, r, (opts.patch || {})[r.item_id] || {}));
  return {
    envss_projects: new Map([
      proj(3399845489, "0017889", "0017889-PESP Alliance-HAZ-ACS-Perth Park-011", "In Progress", "Jade Van Schalkwyk", "Perth Park"),
      proj(3387717386, "0017889", "0017889-PESP Alliance-HAZ-ACS-Burswood WA 6100-010", "Closed", "Candice Shehan", "Burswood WA 6100"),
      proj(3399882790, "0018811", "0018811-Acrtech-HYG-ACS-Cape Lambert - Karratha", "In Progress", "Talis Powdrill", "Cape Lambert"),
      proj(3400171423, "0019438", "0019438-Main Roads Western Australia-HYG-AFM-VCC-DR-Perth Park LAA Works-001", "In Progress", "Jerico Sanchez", "Perth Park LAA Works"),
      proj(3368512303, "0018563", "0018563-AZTech Services-HYG-AFM,VCC-Pier St Exchange", "In Progress", "Ben Adcock", "Pier St Exchange")
    ].map(p => [p.id, p])),
    envss_events: new Map([
      fibre("eburs001", "podio-3387717386", "ENVSS-HYG-AFM-0017889-0011-20261113", 3393177640, "2026-11-13", "ev_prepped"),        /* closed project: must drop off */
      fibre("e3309aaa", "podio-3399845489", "ENVSS-HAZ-AFM-0017889-002-20261202", 3400400374, "2026-12-02", "upload_ready"),    /* same code ... */
      fibre("e3310bbb", "podio-3399845489", "ENVSS-HAZ-AFM-0017889-002-20261202", 3400409193, "2026-12-02", "upload_ready"),    /* ... different Podio item */
      fibre("e3314ccc", "podio-3399882790", "ENVSS-HYG-AFM-0018811-001-20261203", 3401463615, "2026-12-03", "upload_ready")
    ].map(r => [r.id, r])),
    envss_trains: new Map(), envss_deletions: new Map(), envss_hires: new Map(),
    v_field_hyg_events: new Map(), v_field_podio_events: new Map(), v_field_podio_sync: new Map(),
    v_field_afm_events: new Map(afmEventsView().map(r => [String(r.item_id), r])),
    v_field_afm_samples: new Map(afmSamplesView().map(r => [String(r.item_id), r])),
    v_field_afm_status: new Map(opts.noStatus ? [] : live.map(r => [String(r.item_id), r]))
  };
}

const { server, base: url } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const vps = process.argv[2] ? [process.argv[2]] : ["pixel7", "chromebook"];

async function open(vp, st, mopts, pre) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage();
  page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
  page.fnBodies = []; page.podioHits = [];
  const pending = new Map();
  page.on("requestfailed", r => { if (pending.has(r)) { const i = page.fnBodies.indexOf(pending.get(r)); if (i >= 0) page.fnBodies.splice(i, 1); } });
  page.on("request", r => { const u = r.url(); if (u.includes("/functions/v1/afm-status-write") && r.method() === "POST") { try { const b = JSON.parse(r.postData() || "{}"); pending.set(r, b); page.fnBodies.push(b); } catch (e) {} } if (/podio\.com/.test(u) && !/^https:\/\/podio\.com\/envsscomau\//.test(u)) page.podioHits.push(u); });
  await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua); await page.setRequestInterception(true);
  page.mopts = mopts || {};
  page.mlog = mockSupabase(page, st, page.mopts); page.on("dialog", d => d.accept());
  await page.evaluateOnNewDocument(p => { window.ENVSS_PROJLIST_FIXTURE = { today: "2026-12-06" }; window.ENVSS_AFM_TODAY = "2026-12-06"; window.ENVSS_AFM_CONFIRM = () => true; Object.assign(window, p || {}); }, pre || {});
  await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(() => localStorage.clear()); await page.evaluate(SESSION);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(2200);
  await page.evaluate(() => { if (window.envssAfmPodio && window.envssAfmPodio.pull) return window.envssAfmPodio.pull(); });
  await sleep(1200);
  await page.evaluate(() => { view.page = "dash"; view.plrOpen = ""; view.plrHideNone = false; view.plrCollapse = { nodate: false, test: true }; render(); });
  await sleep(300);
  return { page, ctx };
}
const cards = page => page.evaluate(() => [...document.querySelectorAll(".plr-card")].map(el => ({
  id: el.getAttribute("data-project"), group: (el.closest("[data-plr-group]") || {}).getAttribute ? el.closest("[data-plr-group]").getAttribute("data-plr-group") : "",
  head: (el.querySelector(".brand-type") || {}).textContent || "", text: el.innerText.replace(/\s+/g, " ").trim(),
  rows: [...el.querySelectorAll(".plr-evrow")].map(r => ({ item: r.getAttribute("data-afm-row"), text: r.innerText.replace(/\s+/g, " ").trim() }))
})));
async function expand(page, id) { await page.evaluate(id => { view.plrOpen = id; render(); }, id); await sleep(250); }
async function shot(page, name, sel) {
  if (!SHOTS) return;
  if (sel) { const el = await page.$(sel); if (el) { await el.evaluate(e => { e.scrollIntoView({ block: "start" }); window.scrollBy(0, -80); }); await sleep(150); } }
  await page.screenshot({ path: path.join(SHOTS, name + ".png") });
}
async function openEvent(page, id) { await page.evaluate(id => { if (typeof openEvent === "function") openEvent(id); else { view.page = "event"; view.eventId = id; render(); } }, id); await sleep(600); }

for (const vp of vps) {
  const L = s => vp + ": " + s;
  /* ---- A: draft defaults (new labels, write OFF) ---- */
  {
    const { page, ctx } = await open(vp, store());
    await shot(page, vp + "-list");
    await expand(page, "podio-3399845489");
    await shot(page, vp + "-0017889-011-expanded", '[data-project="podio-3399845489"]');
    await page.evaluate(() => window.scrollBy(0, 500)); await sleep(150); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, vp + "-0017889-011-expanded-2.png") });
    const cs = await cards(page);
    const pp = cs.find(c => c.id === "podio-3399845489") || { rows: [], text: "" };
    if (BEFORE) { await expand(page, "podio-3399882790"); await shot(page, vp + "-0018811-awaiting-lab", '[data-project="podio-3399882790"]'); }
    if (!BEFORE) {
      check(L("Perth Park-011 card heading is 0017889-011"), pp.head.trim() === "0017889-011", pp.head);
      check(L("Perth Park-011: 10 of 13 events done (Podio report sent = done)"), /10 of 13 events done/.test(pp.text), pp.text);
      check(L("Perth Park-011: 13 event rows, all Podio items"), pp.rows.length === 13 && pp.rows.every(r => /^\d+$/.test(r.item || "")), JSON.stringify(pp.rows.map(r => r.item)));
      check(L("3309 and 3310 (same reference) are two separate rows, keyed by Podio item id"), pp.rows.some(r => r.item === "3400400374") && pp.rows.some(r => r.item === "3400409193"), JSON.stringify(pp.rows.map(r => r.item)));
      check(L("closed Burswood-010 AFM field event is not on the Perth Park-011 card"), !/20261113|13 Nov/.test(pp.text) && !pp.rows.some(r => /0011-20261113/.test(r.text)), pp.text);
      const r11 = pp.rows.find(r => r.item === "3402363104") || { text: "" };
      check(L("row label: AFM 11 · Boundary · Mon 7 Dec"), /AFM 11 · Boundary · Mon 7 Dec/.test(r11.text), r11.text);
      const r12 = pp.rows.find(r => r.item === "3402365637") || { text: "" };
      check(L("row label without identifier: AFM 12 · Mon 7 Dec"), /AFM 12 · Mon 7 Dec/.test(r12.text), r12.text);
      const r1 = pp.rows.find(r => r.item === "3399847658") || { text: "" };
      check(L("all sampler names shown (Jade Van Schalkwyk, Jerico Sanchez)"), /Jade Van Schalkwyk, Jerico Sanchez/.test(r1.text), r1.text);
      check(L("row 11 samplers from Podio samples: both names"), /Jade Van Schalkwyk, Jerico Sanchez/.test(r11.text), r11.text);
      check(L("done rows show Podio: Report sent; planned rows Podio: Planned"), /Podio: Report sent/.test(r1.text) && /Podio: Planned/.test(r11.text), r1.text + " | " + r11.text);
      check(L("Podio link on a row goes to the AFM Event item (app_item_id 3322)"), await page.$eval('[data-afm-row="3402363104"] a.afm-link', a => a.href).then(h => h === "https://podio.com/envsscomau/sampling/apps/afm-event/items/3322").catch(() => false));
      check(L("Perth Park-011 is in Next 7 days (next unfinished event Mon 7 Dec)"), pp.group === "week", pp.group);
      const ms = cs.find(c => c.id === "podio-3400171423") || { text: "" };
      check(L("0019438-001: 3 of 4 done (report generated counts as done), heading 0019438-001"), /3 of 4 events done/.test(ms.text) && ms.head.trim() === "0019438-001", ms.head + " | " + ms.text);
      const az = cs.find(c => c.id === "podio-3368512303") || { text: "" };
      check(L("0018563: cancelled Oct / Nov events (finished, before this month) are off the card"), /No field events yet/.test(az.text) && az.group !== "week", az.text);
      await expand(page, "podio-3399882790");
      await shot(page, vp + "-0018811-awaiting-lab", '[data-project="podio-3399882790"]');
      const ac = (await cards(page)).find(c => c.id === "podio-3399882790") || { rows: [] };
      const o1 = ac.rows.find(r => r.item === "3401463615") || { text: "" }, o2 = ac.rows.find(r => r.item === "3401521572") || { text: "" };
      check(L("0018811 AFM 1: lab overdue flagged (3 days since samples went in, > 2)"), /Lab results overdue · 3 days/.test(o1.text), o1.text);
      check(L("0018811 AFM 2: awaiting lab, not flagged (1 day), due Mon 7 Dec"), /Awaiting lab · results due Mon 7 Dec/.test(o2.text) && !/overdue/.test(o2.text), o2.text);
      check(L("0018811 card shows the overdue flag (worst event), not just the current one"), /Lab results overdue/.test(ac.text || (cs.find(c => c.id === "podio-3399882790") || {}).text), ac.text);
      const flagged = await page.$$eval('[data-project="podio-3399882790"] [data-afm-lab="overdue"]', l => l.length);
      check(L("overdue flag on 0018811: card + AFM 1 row only (AFM 2 not flagged)"), flagged === 2, flagged);
      check(L("no separate 'awaiting lab' section was added"), !(await page.$$eval("[data-plr-group]", g => g.map(x => x.getAttribute("data-plr-group")))).some(k => /awaiting|afmlab/.test(k)));
      check(L("write-back OFF by default: no Change Podio status control"), (await page.$$(".afm-acts")).length === 0);
      /* event page */
      await openEvent(page, "e3314ccc");
      await shot(page, vp + "-event-0018811-afm1", "#afmPodioStatus");
      const evBox = await page.$eval("#afmPodioStatus", e => e.innerText).catch(() => "");
      check(L("AFM event page shows Podio status + overdue lab line"), /Podio: COC sent to lab/.test(evBox) && /Lab results overdue/.test(evBox), evBox);
      await openEvent(page, "e3310bbb");
      const evBox2 = await page.$eval("#afmPodioStatus", e => e.innerText).catch(() => "");
      check(L("3310 event page shows its own Podio row (Report sent, AFM 2 work area)"), /Report sent/.test(evBox2) && /AFM 2 · Wed 2 Dec/.test(evBox2), evBox2);
      check(L("no edge-function call and no Podio API call with write-back off"), page.fnBodies.length === 0 && page.podioHits.length === 0, JSON.stringify(page.fnBodies) + page.podioHits.join(","));
      check(L("no page errors"), page.errs.length === 0, page.errs.join(" | "));
    }
    await ctx.close();
  }
  if (BEFORE) continue;
  /* ---- B: old labels for comparison ---- */
  {
    const { page, ctx } = await open(vp, store(), {}, { ENVSS_AFM_LABELS: "old" });
    await expand(page, "podio-3399845489");
    await shot(page, vp + "-old-labels-0017889-011-expanded", '[data-project="podio-3399845489"]');
    const pp = (await cards(page)).find(c => c.id === "podio-3399845489") || { rows: [], head: "" };
    check(L("old labels: heading stays 0017889, rows show the Podio reference"), pp.head.trim() === "0017889" && pp.rows.some(r => /ENVSS-HAZ-AFM-0017889-0011-20261207/.test(r.text)), pp.head + " | " + (pp.rows[0] || {}).text);
    check(L("old labels: grouping / counts unchanged (10 of 13)"), /10 of 13 events done/.test(pp.rows.length ? (await cards(page)).find(c => c.id === "podio-3399845489").text : ""));
    check(L("old labels: no page errors"), page.errs.length === 0, page.errs.join(" | "));
    await ctx.close();
  }
  /* ---- C: a finished FUTURE event drops out of Next 7 days ---- */
  {
    const { page, ctx } = await open(vp, store({ patch: { 3402362313: { afm_stage: "cancelled", report_status: "*Event Canceled" } } }));
    const ms = (await cards(page)).find(c => c.id === "podio-3400171423") || {};
    check(L("0019438-001 with its 7 Dec event cancelled: not in Next 7 days, 4 of 4 done"), ms.group !== "week" && /4 of 4 events done/.test(ms.text || ""), ms.group + " | " + ms.text);
    await ctx.close();
  }
  /* ---- D: view not applied (404): v48.23.10 behaviour, no chips ---- */
  {
    const { page, ctx } = await open(vp, store({ noStatus: true }), { tableStatus: { v_field_afm_status: 404 } });
    await expand(page, "podio-3399845489");
    const pp = (await cards(page)).find(c => c.id === "podio-3399845489") || { rows: [], text: "" };
    check(L("view missing: no Podio status chips (fails open)"), (await page.$$(".afm-chip")).length === 0, pp.text);
    check(L("view missing: planned AFM events still listed from the v48.5 pull, keyed by item id"), pp.rows.length >= 3, JSON.stringify(pp.rows));
    check(L("view missing: no page errors"), page.errs.length === 0, page.errs.join(" | "));
    await ctx.close();
  }
  /* ---- E: write-back ON (mocked edge function) ---- */
  {
    const mopts = { fnStatus: 200, fnBody: { status: "applied", revision: 9 } };
    const st = store();
    const { page, ctx } = await open(vp, st, mopts, { ENVSS_AFM_STATUS_WRITE: true });
    await expand(page, "podio-3399845489");
    await page.evaluate(() => { const d = document.querySelector('[data-afm-acts="3402363104"]'); if (d) d.open = true; });
    await shot(page, vp + "-write-on-actions", '[data-afm-row="3402363104"]');
    const acts = await page.$$eval('[data-afm-acts="3402363104"] [data-afm-action]', b => b.map(x => x.getAttribute("data-afm-action")));
    check(L("write ON: planned event offers coc_confirmed, coc_na, cancel only"), acts.join(",") === "coc_confirmed,coc_na,cancel", acts.join(","));
    const doneActs = await page.$$('[data-afm-acts="3399847658"]');
    check(L("write ON: report-sent event offers no change"), doneActs.length === 0);
    /* offline: queued, nothing sent */
    st.offline = true;
    await page.evaluate(() => document.querySelector('[data-afm-acts="3402363104"] [data-afm-action="coc_confirmed"]').click());
    await sleep(500);
    const q = await page.evaluate(() => window.envssAfmStatus.outbox());
    check(L("offline: change queued on the device with the value the phone saw"), q.length === 1 && q[0].itemId === "3402363104" && q[0].changes[0].from === "Field Sheet/COC not sent" && q[0].changes[0].to === "Confirmed - COC Sent to Lab", JSON.stringify(q));
    const pend = await page.$eval('[data-afm-row="3402363104"]', e => e.innerText).catch(() => "");
    check(L("offline: row shows 'Waiting to send to Podio'"), /Waiting to send to Podio/.test(pend), pend);
    check(L("offline: nothing reached the edge function"), page.fnBodies.length === 0);
    st.offline = false;
    await page.evaluate(() => window.envssAfmStatus.flush()); await sleep(600);
    check(L("back online: one POST with item id, action, from/to, request id"), page.fnBodies.length === 1 && page.fnBodies[0].item_id === "3402363104" && page.fnBodies[0].action === "coc_confirmed" && /^[A-Za-z0-9-]{8,}$/.test(page.fnBodies[0].request_id), JSON.stringify(page.fnBodies));
    const q2 = await page.evaluate(() => window.envssAfmStatus.outbox());
    check(L("applied: kept until Podio shows it (sentOk), no resend"), q2.length === 1 && q2[0].sentOk === true, JSON.stringify(q2));
    await page.evaluate(() => window.envssAfmStatus.flush()); await sleep(300);
    check(L("applied: flush again sends nothing more"), page.fnBodies.length === 1, page.fnBodies.length);
    /* Podio now shows it -> settles */
    st.v_field_afm_status.set("3402363104", Object.assign({}, st.v_field_afm_status.get("3402363104"), { coc_sent: "Confirmed - COC Sent to Lab", afm_stage: "coc_sent" }));
    await page.evaluate(() => window.envssAfmStatus.pull()); await sleep(400);
    check(L("after the Podio copy shows the change, the queue is empty"), (await page.evaluate(() => window.envssAfmStatus.outbox())).length === 0);
    /* conflict: Podio wins */
    mopts.fnStatus = 409; mopts.fnBody = { status: "conflict", podio_now: "Send Field Sheet/COC to Laboratory" };
    await page.evaluate(() => { view.plrOpen = "podio-3399845489"; render(); const d = document.querySelector('[data-afm-acts="3402365637"]'); if (d) d.open = true; });
    await page.evaluate(() => document.querySelector('[data-afm-acts="3402365637"] [data-afm-action="coc_na"]').click());
    await sleep(600);
    const notices = await page.evaluate(() => window.envssAfmStatus.state.notices.map(n => n.text));
    check(L("conflict: change dropped, staff told Podio wins"), (await page.evaluate(() => window.envssAfmStatus.outbox())).length === 0 && notices.some(t => /Podio wins/.test(t)), JSON.stringify(notices));
    /* server switch off */
    mopts.fnStatus = 403; mopts.fnBody = { status: "disabled", detail: "Podio status changes are switched off on the server" };
    await page.evaluate(() => { render(); const d = document.querySelector('[data-afm-acts="3402367497"]'); if (d) d.open = true; });
    await page.evaluate(() => document.querySelector('[data-afm-acts="3402367497"] [data-afm-action="cancel"]').click());
    await sleep(600);
    const n2 = await page.evaluate(() => window.envssAfmStatus.state.notices.map(n => n.text));
    check(L("server switch off: refused, nothing queued, staff told"), (await page.evaluate(() => window.envssAfmStatus.outbox())).length === 0 && n2.some(t => /switched off/.test(t)), JSON.stringify(n2));
    check(L("cancel request carried both fields"), page.fnBodies.length === 3 && page.fnBodies[2].changes.length === 2 && page.fnBodies[2].changes[0].to === "*Event Canceled", JSON.stringify(page.fnBodies[2]));
    check(L("the app never calls the Podio API directly"), page.podioHits.length === 0, page.podioHits.join(","));
    check(L("write ON: no page errors"), page.errs.length === 0, page.errs.join(" | "));
    await ctx.close();
  }
}
await browser.close(); server.close();
const fails = results.filter(r => !r.ok).length;
console.log(fails ? fails + " FAILED of " + results.length : "ALL PASS (" + results.length + ")");
process.exit(fails ? 1 : 0);
