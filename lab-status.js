/* ENVSS Field v48.23.10 (6 Dec 2026 AWST): lab-stage chips beside the field badge.
   Self-contained and read-only:
   - reads public.envss_lab_status / public.envss_lab_events (written only by the Lab-Sync runner with the service role; staff SELECT via is_envss_staff())
   - never writes to Supabase, never puts lab data into db, envss_trains / envss_events payloads or device sync
   - leaves displayStatus(), badge(), eventBadge() and every render function's output untouched: chips are painted into the DOM after render
   - CoC is event-level, from the event audit "Create COC" entry (Form 302 download), so it works before the SQL is applied
   - Envirolab / MPL only: ALS and Intertek get no chips until there is a parser
   - fails open: no table (SQL not applied yet), signed out, offline or an error = the field badge alone, exactly as v48.23.9
   Kill switch: ENVSS_CONFIG.labChips = false. */
(function () {
  "use strict";
  var VERSION = "48.23.10";
  var CACHE_KEY = "envss-lab-status-v1";
  var POLL_MS = 5 * 60 * 1000, MISSING_RETRY_MS = 30 * 60 * 1000;
  var LAB_OK = /envirolab|mpl/i;
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var state = { rows: [], events: {}, at: 0, missing: false, lastTry: 0, lastError: "", busy: false };
  var byTrain = {}, unmatchedByBatch = {};

  function cfg() { return window.ENVSS_CONFIG || {}; }
  function off() { return cfg().labChips === false; }
  function h(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  /* a calendar date from the lab (due / received): no time-zone shift */
  function dayLabel(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || "")); return m ? (+m[3]) + " " + MON[+m[2] - 1] : ""; }
  /* a timestamp shown as its Perth (AWST) calendar date */
  function perthDay(iso) {
    var t = Date.parse(iso); if (!isFinite(t)) return "";
    var d = new Date(t + 8 * 3600 * 1000); return d.getUTCDate() + " " + MON[d.getUTCMonth()];
  }
  function labOk(r) { return r && LAB_OK.test(r.lab || ""); }
  var RANK = { at_lab: 1, results_received: 2 };

  function index() {
    byTrain = {}; unmatchedByBatch = {};
    state.rows.forEach(function (r) {
      if (!labOk(r) || r.superseded_at) return;
      if (r.row_kind === "unmatched_receipt") { (unmatchedByBatch[r.batch || ""] = unmatchedByBatch[r.batch || ""] || []).push(r); return; }
      if (r.row_kind !== "sample" || !r.train_id || !RANK[r.stage]) return;
      var cur = byTrain[r.train_id];
      /* most advanced live row per train (a re-sent sample on a second batch: the later stage wins) */
      if (!cur || RANK[r.stage] > RANK[cur.stage] || (RANK[r.stage] === RANK[cur.stage] && String(r.updated_at || "") > String(cur.updated_at || ""))) byTrain[r.train_id] = r;
    });
  }

  /* ---------- chip text ---------- */
  function sampleChip(r) {
    if (!r) return "";
    if (r.stage === "results_received") return '<span class="lab-chip l-results" data-lab="results_received" title="Lab results received' + (r.lab_no ? " · lab no. " + h(r.lab_no) : "") + '">Results received' + (r.batch ? " · " + h(r.batch) : "") + "</span>";
    var due = dayLabel(r.due_on);
    return '<span class="lab-chip l-at" data-lab="at_lab" title="At the lab' + (r.received_on ? " · received " + h(dayLabel(r.received_on)) : "") + (r.lab_no ? " · lab no. " + h(r.lab_no) : "") + '">At lab' + (r.batch ? " · " + h(r.batch) : "") + (due ? " · due " + h(due) : "") + "</span>";
  }
  /* leading zeros on all-digit IDs (0683 = 683) were accepted by John on 30 Nov 2026, so that note stays in the row but is not shown as a warning */
  var QUIET = { leading_zero_assumed: 1 };
  function flagTexts(r) { return (r && Array.isArray(r.flags) ? r.flags : []).filter(function (f) { return !(f && QUIET[f.code]); }).map(function (f) { return typeof f === "string" ? f : (f && f.text) || ""; }).filter(Boolean); }
  function cocAt(ev) {
    var a = (ev && Array.isArray(ev.audit) ? ev.audit : []).filter(function (x) { return x && x.action === "Create COC"; });
    if (a.length) return a[a.length - 1].at || a[a.length - 1].ts || a[a.length - 1].time || "";
    var le = state.events[ev && ev.id]; return le && le.coc_created_at || "";
  }
  function eventSummary(ev) {
    var ts = (typeof trainsOf === "function" ? trainsOf(ev.id) : []) || [];
    var batches = {}, order = [];
    ts.forEach(function (t) { var r = byTrain[t.id]; if (!r) return; var b = r.batch || ""; if (!batches[b]) { batches[b] = { batch: b, n: 0, res: 0, due: r.due_on || "", rows: [] }; order.push(b); } var x = batches[b]; x.n++; x.rows.push(r); if (r.stage === "results_received") x.res++; if (r.due_on && (!x.due || r.due_on < x.due)) x.due = r.due_on; });
    return order.map(function (b) { return batches[b]; });
  }
  function batchChip(x) {
    if (x.res === x.n) return '<span class="lab-chip l-results" data-lab="results_received">Results received' + (x.batch ? " · " + h(x.batch) : "") + "</span>";
    if (x.res > 0) return '<span class="lab-chip l-results l-part" data-lab="results_partial">Results ' + x.res + " of " + x.n + (x.batch ? " · " + h(x.batch) : "") + "</span>";
    var due = dayLabel(x.due);
    return '<span class="lab-chip l-at" data-lab="at_lab">At lab' + (x.batch ? " · " + h(x.batch) : "") + (due ? " · due " + h(due) : "") + "</span>";
  }
  function reportChip(ev) {
    var le = state.events[ev.id]; if (!le || !le.report_stage) return "";
    var title = le.report_source ? ' title="' + h(le.report_source) + '"' : "";
    return le.report_stage === "issued" ? '<span class="lab-chip l-issued" data-lab="report_issued"' + title + ">Report issued</span>"
      : le.report_stage === "drafted" ? '<span class="lab-chip l-drafted" data-lab="report_drafted"' + title + ">Report drafted</span>" : "";
  }
  function cocChip(ev, short) {
    var at = cocAt(ev); if (!at) return "";
    return '<span class="lab-chip l-coc" data-lab="coc_created" title="Chain of custody (Form 302) created in the app">' + (short ? "CoC " : "CoC created ") + h(perthDay(at)) + "</span>";
  }
  /* full trail on the event page; one chip (the furthest stage) on cards */
  function eventChips(ev, full) {
    var sum = eventSummary(ev), rep = reportChip(ev);
    if (full) return cocChip(ev, false) + sum.slice(0, 3).map(batchChip).join("") + (sum.length > 3 ? '<span class="lab-chip l-at">+' + (sum.length - 3) + " batches</span>" : "") + rep;
    if (rep) return rep;
    if (sum.length) return batchChip(sum.slice().sort(function (a, b) { return (b.res / b.n) - (a.res / a.n); })[0]) + (sum.length > 1 ? '<span class="lab-chip l-at">+' + (sum.length - 1) + "</span>" : "");
    return cocChip(ev, false);
  }
  function eventWarnings(ev) {
    var out = [], seenB = {};
    ((typeof trainsOf === "function" ? trainsOf(ev.id) : []) || []).forEach(function (t) {
      var r = byTrain[t.id]; if (!r) return;
      flagTexts(r).forEach(function (f) { out.push("Sample " + h(r.sample_no || t.sampleNo || "") + " (" + h(r.field_id || "") + "): " + h(f)); });
      if (r.batch && !seenB[r.batch]) seenB[r.batch] = 1;
    });
    /* receipt lines with no app sample, unless a sample warning already explains that line (0019064: 274545 is sample 22's typo) */
    Object.keys(seenB).forEach(function (b) { (unmatchedByBatch[b] || []).forEach(function (u) {
      if (u.lab_no && out.some(function (x) { return x.indexOf(h(u.lab_no)) >= 0; })) return;
      flagTexts(u).forEach(function (f) { out.push(h(f)); }); }); });
    return out;
  }

  /* ---------- paint (DOM only, after render) ---------- */
  function clear() {
    document.querySelectorAll("#app .lab-pair").forEach(function (p) { while (p.firstChild) { if (p.firstChild.classList && (p.firstChild.classList.contains("lab-chip") || p.firstChild.classList.contains("lab-flag"))) p.firstChild.remove(); else p.parentNode.insertBefore(p.firstChild, p); } p.remove(); });
    document.querySelectorAll("#app .lab-chip, #app .lab-note, #app .lab-flag").forEach(function (e) { e.remove(); });
  }
  function paint() {
    try {
      clear();
      if (off() || typeof db === "undefined" || typeof view === "undefined") return;
      var app = document.getElementById("app"); if (!app) return;
      /* sample rows */
      app.querySelectorAll('.train[onclick^="openTrain("]').forEach(function (row) {
        var m = /openTrain\('([^']+)'\)/.exec(row.getAttribute("onclick") || ""); if (!m) return;
        var r = byTrain[m[1]]; if (!r) return;
        var bd = null; for (var i = 0; i < row.children.length; i++) if (row.children[i].classList.contains("badge")) bd = row.children[i];
        var pair = document.createElement("span"); pair.className = "lab-pair";
        if (bd) { row.insertBefore(pair, bd); pair.appendChild(bd); } else row.appendChild(pair);
        pair.insertAdjacentHTML("beforeend", sampleChip(r));
        if (flagTexts(r).length) pair.insertAdjacentHTML("beforeend", '<span class="lab-flag" title="' + h(flagTexts(r).join(" ")) + '">⚠ lab check</span>');
      });
      /* sample page header */
      if (view.page === "train" && view.trainId) {
        var r = byTrain[view.trainId], hb = app.querySelector(".wrap > .row .badge");
        if (r && hb) {
          var after = document.getElementById("v483HeadChip") || hb;
          after.insertAdjacentHTML("afterend", sampleChip(r));
          var fl = flagTexts(r);
          var row = hb.closest(".row");
          if (fl.length && row) row.insertAdjacentHTML("afterend", '<div class="lab-note">' + fl.map(function (f) { return "<div>⚠ " + h(f) + "</div>"; }).join("") + "</div>");
        }
      }
      /* event cards (project page) and the event page header */
      app.querySelectorAll(".ev-badges").forEach(function (eb) {
        var card = eb.closest('[onclick^="openEvent("]'), id = null, full = false;
        if (card) { var m = /openEvent\('([^']+)'\)/.exec(card.getAttribute("onclick") || ""); id = m && m[1]; }
        else if (view.page === "event") { id = view.eventId; full = true; }
        var ev = id && typeof eventById === "function" ? eventById(id) : null; if (!ev) return;
        var html = eventChips(ev, full); if (html) eb.insertAdjacentHTML("beforeend", html);
        if (full) {
          var w = eventWarnings(ev), host = eb.closest(".row") || eb.parentElement;
          if (w.length && host && !app.querySelector(".lab-note")) host.insertAdjacentHTML("afterend", '<div class="lab-note"><b>Lab check</b>' + w.map(function (x) { return "<div>⚠ " + x + "</div>"; }).join("") + "</div>");
        }
      });
    } catch (e) { console.warn("lab-status paint", e); }
  }

  /* ---------- read-only fetch ---------- */
  function load() {
    try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); if (c && c.v === 1) { state.rows = c.rows || []; state.events = c.events || {}; state.at = c.at || 0; } } catch (e) {}
    index();
  }
  function save() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 1, at: state.at, rows: state.rows, events: state.events })); } catch (e) { /* storage full: chips still work this session */ }
  }
  var KEEP = ["id", "row_kind", "train_id", "event_id", "event_code", "job_number", "field_id", "sample_no", "lab", "batch", "lab_no", "stage", "received_on", "due_on", "results_at", "flags", "updated_at"];
  function jobsOnDevice() {
    var s = {}; (db && db.events || []).forEach(function (e) { var j = String(e.code || "").slice(0, 7); if (/^\d{7}$/.test(j)) s[j] = 1; });
    return Object.keys(s).sort();
  }
  async function refresh(force) {
    if (off() || state.busy) return false;
    if (typeof sbCfg !== "function" || typeof sbFetch !== "function" || !sbCfg()) return false;
    if (typeof accessToken === "function" && !accessToken()) return false;   // signed out: staff-only tables
    if (navigator.onLine === false) return false;
    var now = Date.now();
    if (!force && state.missing && now - state.lastTry < MISSING_RETRY_MS) return false;
    var jobs = jobsOnDevice(); if (!jobs.length) return false;
    state.busy = true; state.lastTry = now;
    try {
      var base = sbCfg().supabaseUrl + "/rest/v1/", inJobs = "in.(" + jobs.map(encodeURIComponent).join(",") + ")";
      var ctl = typeof AbortController === "function" ? new AbortController() : null, timer = ctl ? setTimeout(function () { ctl.abort(); }, 30000) : null;
      var opt = { headers: { Accept: "application/json" }, signal: ctl ? ctl.signal : undefined };
      var r1 = await sbFetch(base + "envss_lab_status?select=" + KEEP.join(",") + "&superseded_at=is.null&job_number=" + inJobs + "&order=updated_at.desc&limit=5000", opt);
      if (r1.status === 404 || r1.status === 400) { state.missing = true; state.lastError = "lab tables not set up (" + r1.status + ")"; return false; }
      if (!r1.ok) { state.lastError = "lab status " + r1.status; return false; }
      var rows = await r1.json();
      var r2 = await sbFetch(base + "envss_lab_events?select=event_id,event_code,job_number,coc_created_at,report_stage,report_source,updated_at&job_number=" + inJobs, opt);
      var evs = r2.ok ? await r2.json() : [];
      if (timer) clearTimeout(timer);
      var evMap = {}; (Array.isArray(evs) ? evs : []).forEach(function (e) { if (e && e.event_id) evMap[e.event_id] = e; });
      var before = JSON.stringify([state.rows, state.events]);
      state.rows = Array.isArray(rows) ? rows : []; state.events = evMap; state.at = now; state.missing = false; state.lastError = "";
      index(); save();
      if (before !== JSON.stringify([state.rows, state.events])) paint();   // DOM only: never re-renders, so nothing being typed is disturbed
      return true;
    } catch (e) { state.lastError = String(e && e.message || e); return false; }
    finally { state.busy = false; }
  }

  /* ---------- styles (injected here so field.html only gains a script tag) ---------- */
  function css() {
    if (document.getElementById("labStatusCss")) return;
    var st = document.createElement("style"); st.id = "labStatusCss";
    st.textContent = ".lab-chip{display:inline-block;font-size:13px;line-height:1.25;padding:6px 11px;border-radius:10px;font-weight:700;letter-spacing:.02em;white-space:nowrap;border:1px solid transparent;vertical-align:middle}"
      + ".lab-chip.l-coc{background:transparent;color:#DDEAFF;border-color:#5B8FD6}"
      + ".lab-chip.l-at{background:#0F5561;color:#D6F7FB;border-color:#3FB6C8}"
      + ".lab-chip.l-results{background:#4E3A99;color:#F1EBFF;border-color:#8E72E0}"
      + ".lab-chip.l-part{background:#2E2560}"
      + ".lab-chip.l-drafted{background:transparent;color:#FFE3A3;border:1px dashed #E0B44A}"
      + ".lab-chip.l-issued{background:#14532D;color:#DCFCE7;border-color:#3DDC97}"
      + ".lab-flag{font-size:12px;font-weight:700;color:#FFD27A;white-space:nowrap}"
      + ".lab-pair{display:flex;flex-direction:column;align-items:flex-end;gap:6px}"
      + ".lab-note{margin:10px 0 4px;padding:10px 12px;border:1px solid #E0B44A;border-radius:10px;background:rgba(224,180,74,.10);color:#FFE3A3;font-size:14px;line-height:1.4}"
      + ".lab-note b{display:block;margin-bottom:4px;color:#FFD27A}"
      + "@media (max-width:799px){.train>.lab-pair{grid-column:2;justify-self:start;flex-direction:row;flex-wrap:wrap;align-items:center}.lab-chip{font-size:12px;padding:5px 9px}}"
      + "@media print{.lab-chip,.lab-flag,.lab-note{display:none}}";
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- wire up ---------- */
  css();
  load();
  var _render = window.render;
  if (typeof _render === "function") {
    window.render = render = function () { var r = _render.apply(this, arguments); paint(); return r; };   // eslint-disable-line no-global-assign
  }
  setTimeout(function () { refresh(); }, 1500);
  setInterval(function () { if (document.visibilityState !== "hidden") refresh(); }, POLL_MS);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && Date.now() - state.at > 60000) refresh(); });
  window.addEventListener("online", function () { refresh(); });
  window.envssLab = { version: VERSION, state: state, get byTrain() { return byTrain; }, refresh: refresh, paint: paint, eventChips: eventChips, _dayLabel: dayLabel, _perthDay: perthDay };
  paint();
})();
