/* ENVSS Field DRAFT (6 Dec 2026 AWST, "DRAFT DO NOT MERGE", no version bump): Podio AFM status on AFM cards and events.
   - Reads public.v_field_afm_status (NOT_APPLIED SQL work/v48-24-afm/afm_v48_24_01_*): every AFM Event on an ACTIVE
     Occ Hygiene project, done / cancelled included, keyed by Podio item id (never by the AFM Event Reference text:
     3309 / 3310 on 0017889 Perth Park-011 share one reference).
   - Fails open: view missing (404), offline, signed out -> the last device copy, else nothing (v48.23.10 behaviour).
   - Inline lab line on an AFM event: "Awaiting lab" after COC sent; flagged only once 2 days have passed with no results.
   - Optional write-back (change Podio status from the phone): OFF unless ENVSS_CONFIG.afmStatusWrite === true
     (or window.ENVSS_AFM_STATUS_WRITE = true before load) AND the server switch app_settings.afm_status_write = 'on'.
     Requests are queued on the device (offline safe), sent to the edge function afm-status-write which holds the Podio
     token server-side, re-reads Podio and refuses if Podio changed since the phone looked (Podio wins). Every request is
     audited in envss_afm_status_writes. The app never talks to Podio directly.
   - Labels: ENVSS_CONFIG.afmLabels = "new" (default in this draft) | "old" (v48.23.10 labels) for side-by-side review.
   Loaded after lab-status.js; painted after render; no change to db / sync payloads. */
(function () {
  "use strict";
  if (window.envssAfmStatus) return;
  var VERSION = "draft-afm-status-1";
  var CACHE = "envss-afm-status-v1";
  var OUTBOX = "envss-afm-status-outbox-v1";
  var POLL_MS = 15 * 60 * 1000;
  var LAB_DAYS = 2;
  var FN = "afm-status-write";
  var MAX_QUEUE_AGE_MS = 24 * 3600 * 1000;
  var PODIO_EVENT_URL = "https://podio.com/envsscomau/sampling/apps/afm-event/items/";

  var STAGES = {
    planned:          { label: "Planned",          done: false, cls: "a-planned" },
    coc_sent:         { label: "COC sent to lab",           done: false, cls: "a-coc" },
    results_loaded:   { label: "Lab results in · report needed", done: false, cls: "a-results" },
    report_generated: { label: "Report generated",          done: true,  cls: "a-done" },
    report_sent:      { label: "Report sent",               done: true,  cls: "a-done" },
    cancelled:        { label: "Cancelled",                 done: true,  cls: "a-cancel" }
  };

  /* Proposed staff-settable statuses (read live from Podio app 21120412 on 6 Dec 2026). Only options that do NOT
     trigger a Globiflow send / generate button. The edge function enforces the same list (core.js ACTIONS). */
  var ACTIONS = [
    { id: "coc_confirmed", label: "COC is with the lab (confirm)", help: "Sets Send Lab Field Sheet/COC to Lab = Confirmed - COC Sent to Lab. Use when the COC went with the samples or by the app's COC email.",
      when: function (r) { return r.cocSent === "Field Sheet/COC not sent" && r.stage === "planned"; },
      changes: [{ field: "send-report", to: "Confirmed - COC Sent to Lab" }] },
    { id: "coc_na", label: "No COC needed (N/A)", help: "Sets Send Lab Field Sheet/COC to Lab = N/A.",
      when: function (r) { return r.cocSent === "Field Sheet/COC not sent" && r.stage === "planned"; },
      changes: [{ field: "send-report", to: "N/A" }] },
    { id: "cancel", label: "Event didn't go ahead (cancel)", help: "Sets AFM Event Final Report Status = *Event Canceled and Generate Field Sheet/COC = No Field Sheet Needed - Event Canceled.",
      when: function (r) { return r.stage === "planned"; },
      changes: [{ field: "generate-final-report", to: "*Event Canceled" }, { field: "generate-report", to: "No Field Sheet Needed - Event Canceled" }] },
    { id: "undo_coc", label: "Undo: COC not sent yet", help: "Sets Send Lab Field Sheet/COC to Lab back to Field Sheet/COC not sent.",
      when: function (r) { return (r.cocSent === "Confirmed - COC Sent to Lab" || r.cocSent === "N/A") && !r.submitted && (r.stage === "coc_sent" || r.stage === "planned"); },
      changes: [{ field: "send-report", to: "Field Sheet/COC not sent" }] },
    { id: "undo_cancel", label: "Undo cancel (event is going ahead)", help: "Sets Final Report Status back to Final Report not Generated and Generate Field Sheet/COC back to Field Sheet/COC not Generated.",
      when: function (r) { return r.reportStatus === "*Event Canceled"; },
      changes: [{ field: "generate-final-report", to: "Final Report not Generated" }, { field: "generate-report", to: "Field Sheet/COC not Generated" }] }
  ];
  var FIELD_KEY = { "send-report": "cocSent", "generate-report": "cocGenerated", "generate-final-report": "reportStatus", "send-final-report-to-client": "sendFinal" };

  var state = { at: 0, busy: false, missing: false, err: "", note: "", notices: [] };
  var cache = { at: "", rows: [] };

  function cfg() { return window.ENVSS_CONFIG || {}; }
  function writeOn() {
    if (window.ENVSS_AFM_STATUS_WRITE != null) return window.ENVSS_AFM_STATUS_WRITE === true;
    return cfg().afmStatusWrite === true;
  }
  function labelsNew() { var v = window.ENVSS_AFM_LABELS || cfg().afmLabels || "new"; return v !== "old"; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function today() {
    var fx = window.ENVSS_PROJLIST_FIXTURE;
    if (window.ENVSS_AFM_TODAY) return window.ENVSS_AFM_TODAY;
    if (fx && fx.today) return fx.today;
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth" }).format(new Date());
  }
  function addDays(ymd, n) { var d = new Date(ymd + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function dayDiff(a, b) { return Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 864e5); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function dowDate(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || "")) return "No date set";
    var d = new Date(ymd + "T00:00:00Z");
    return DOW[d.getUTCDay()] + " " + d.getUTCDate() + " " + MON[d.getUTCMonth()];
  }
  function afmNo(ref) {
    var m = /-AFM-(?:[A-Za-z]+-)?\d{7}-(\d{3,4})-\d{8}/i.exec(String(ref || ""));
    return m ? Number(m[1]) : null;
  }
  function names(v) {
    var out = [], seen = {};
    (Array.isArray(v) ? v : String(v == null ? "" : v).split(/,\s*/)).forEach(function (n) {
      var t = String(n || "").trim(), k = t.toLowerCase();
      if (t && !seen[k]) { seen[k] = 1; out.push(t); }
    });
    return out;
  }
  function norm(r) {
    var ref = String(r.reference || "");
    var ident = String(r.identifier || "").replace(/<[^>]*>/g, "").trim();
    if (!ident && /-AFM-Boundary-/i.test(ref)) ident = "Boundary";
    var start = String(r.start_local || "");
    return {
      itemId: String(r.item_id || ""), appItemId: r.app_item_id != null ? String(r.app_item_id) : "",
      reference: ref, projectItemId: r.project_item_id != null ? String(r.project_item_id) : "", projectTitle: r.project_title || "",
      date: start.slice(0, 10), time: start.slice(11, 16), identifier: ident,
      boundary: /boundary/i.test(ident), submitted: String(r.samples_submitted || "").slice(0, 10),
      cocGenerated: r.coc_generated || "", cocSent: r.coc_sent || "", reportStatus: r.report_status || "", sendFinal: r.send_final || "",
      stage: STAGES[r.afm_stage] ? r.afm_stage : "planned", samplers: names(r.samplers), podioSamples: Number(r.podio_samples) || 0,
      afmNo: afmNo(ref), lastEdit: r.last_edit_on || "", syncedAt: r.synced_at || ""
    };
  }
  function podioUrl(row) { return row && row.appItemId ? PODIO_EVENT_URL + encodeURIComponent(row.appItemId) : ""; }

  /* ---------- cache / outbox ---------- */
  function load() { try { var c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && Array.isArray(c.rows)) cache = c; } catch (e) {} }
  function save() { try { localStorage.setItem(CACHE, JSON.stringify(cache)); } catch (e) {} }
  function outbox() { try { var o = JSON.parse(localStorage.getItem(OUTBOX) || "[]"); return Array.isArray(o) ? o : []; } catch (e) { return []; } }
  function saveOutbox(o) { try { localStorage.setItem(OUTBOX, JSON.stringify(o)); } catch (e) {} }

  function ready() { return !!(cache.rows && cache.rows.length); }   /* empty / missing view: v48.23.10 behaviour */
  function rows() {
    var pend = {};
    outbox().forEach(function (q) { pend[q.itemId] = q; });
    return (cache.rows || []).map(function (raw) {
      var r = norm(raw);
      var q = pend[r.itemId];
      if (q) {
        r.pending = q.label;
        (q.changes || []).forEach(function (c) { if (FIELD_KEY[c.field]) r[FIELD_KEY[c.field]] = c.to; });
      }
      return r;
    });
  }
  function byItem(itemId) {
    var id = String(itemId || "");
    if (!id) return null;
    return rows().find(function (r) { return r.itemId === id; }) || null;
  }
  function forProject(projectItemId) {
    var id = String(projectItemId || "");
    return rows().filter(function (r) { return id && r.projectItemId === id; });
  }
  function stageInfo(r) { return STAGES[(r && r.stage) || "planned"] || STAGES.planned; }
  function isDone(r) { return !!stageInfo(r).done; }

  /* Awaiting lab: COC sent and no results yet. Clock starts at Date Samples Submitted, else the event date.
     Flag only when more than 2 days have passed (John 6 Dec: results normally back within 2 days). */
  function labLine(r, t) {
    if (!r) return null;
    t = t || today();
    if (r.stage === "results_loaded") return { flag: false, text: "Lab results in · report needed" };
    if (r.stage !== "coc_sent") return null;
    var start = r.submitted || r.date;
    if (!start) return { flag: false, text: "Awaiting lab" };
    var days = dayDiff(t, start);
    if (days > LAB_DAYS) return { flag: true, text: "Lab results overdue · " + days + " days since " + dowDate(start) };
    return { flag: false, text: "Awaiting lab · results due " + dowDate(addDays(start, LAB_DAYS)) };
  }
  function rowLabel(r) {
    var bits = ["AFM" + (r.afmNo != null ? " " + r.afmNo : "")];
    if (r.identifier) bits.push(r.identifier);
    bits.push(dowDate(r.date));
    return bits.join(" · ");
  }
  function projectCode(p) {
    var name = String(p && p.name || "").trim();
    var m = /^(\d{7}-\d{3})(?!\d)/.exec(name);
    if (m) return m[1];
    var job = /^(\d{7})(?!\d)/.exec(name) || /^(\d{7})(?!\d)/.exec(String(p && p.number || ""));
    var tail = /-(\d{3})\s*$/.exec(name);
    if (job && tail) return job[1] + "-" + tail[1];
    return "";
  }

  /* ---------- pull ---------- */
  function headers() { return typeof sbHeaders === "function" ? sbHeaders() : {}; }
  function doFetch(url, opt) { return typeof sbFetch === "function" ? sbFetch(url, opt) : fetch(url, opt); }
  async function pull() {
    var c = typeof sbCfg === "function" ? sbCfg() : null;
    if (!c || !navigator.onLine || typeof hasSession !== "function" || !hasSession()) return false;
    if (state.busy) return false;
    state.busy = true;
    try {
      var res = await doFetch(c.supabaseUrl + "/rest/v1/v_field_afm_status?select=*&order=item_id.asc&limit=5000", { method: "GET", headers: headers() });
      if (res.status === 404) { state.missing = true; state.note = "Podio AFM status isn't switched on yet (view waiting on approval)."; return false; }
      if (!res.ok) { state.err = "Could not load Podio AFM status (" + res.status + ")."; return false; }
      var list = await res.json();
      cache = { at: new Date().toISOString(), rows: Array.isArray(list) ? list : [] };
      state.missing = false; state.err = ""; state.at = Date.now();
      save();
      settle();
      return true;
    } catch (e) { state.err = ""; return false; }
    finally { state.busy = false; try { if (typeof render === "function") render(); } catch (e) {} }
  }
  /* a queued change Podio already shows is finished */
  function settle() {
    var o = outbox(), keep = o.filter(function (q) {
      var raw = (cache.rows || []).find(function (r) { return String(r.item_id) === q.itemId; });
      if (!raw || !q.sentOk) return true;
      var r = norm(raw);
      return !(q.changes || []).every(function (c) { return r[FIELD_KEY[c.field]] === c.to; });
    });
    if (keep.length !== o.length) saveOutbox(keep);
  }

  /* ---------- write path (OFF by default) ---------- */
  function actionsFor(r) {
    if (!writeOn() || !r || r.pending) return [];
    return ACTIONS.filter(function (a) { try { return a.when(r); } catch (e) { return false; } });
  }
  function uuid() {
    try { if (crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function whoAmI() { try { var s = typeof getSession === "function" ? getSession() : null; return (s && s.user && s.user.email) || ""; } catch (e) { return ""; } }
  function queue(itemId, actionId) {
    if (!writeOn()) return { ok: false, why: "off" };
    var r = byItem(itemId);
    if (!r) return { ok: false, why: "unknown item" };
    var a = actionsFor(r).find(function (x) { return x.id === actionId; });
    if (!a) return { ok: false, why: "not allowed" };
    var o = outbox();
    if (o.some(function (q) { return q.itemId === r.itemId; })) return { ok: false, why: "already queued" };
    var q = {
      requestId: uuid(), itemId: r.itemId, appItemId: r.appItemId, actionId: a.id, label: a.label,
      changes: a.changes.map(function (c) { return { field: c.field, from: r[FIELD_KEY[c.field]] || "", to: c.to }; }),
      queuedAt: new Date().toISOString(), by: whoAmI(), device: (navigator.userAgent || "").slice(0, 120),
      appVersion: typeof APP_VERSION !== "undefined" ? APP_VERSION : ""
    };
    o.push(q); saveOutbox(o);
    flush();
    return { ok: true, request: q };
  }
  function notice(kind, text) { state.notices.unshift({ kind: kind, text: text, at: Date.now() }); state.notices = state.notices.slice(0, 5); }
  async function flush() {
    if (!writeOn()) return 0;
    var c = typeof sbCfg === "function" ? sbCfg() : null;
    if (!c || !navigator.onLine || typeof hasSession !== "function" || !hasSession()) return 0;
    var o = outbox(), sent = 0;
    for (var i = 0; i < o.length; i++) {
      var q = o[i];
      if (q.sentOk) continue;
      if (Date.now() - Date.parse(q.queuedAt || 0) > MAX_QUEUE_AGE_MS) {
        q.drop = true; notice("warn", "Not sent to Podio (older than 24 h, so it was dropped): " + q.label + " on " + (q.appItemId ? "AFM event " + q.appItemId : "item " + q.itemId) + "."); continue;
      }
      var res, body = {};
      try {
        res = await doFetch(c.supabaseUrl + "/functions/v1/" + FN, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers()),
          body: JSON.stringify({ request_id: q.requestId, item_id: q.itemId, action: q.actionId, changes: q.changes, queued_at: q.queuedAt, device: q.device, app_version: q.appVersion }) });
        body = await res.json().catch(function () { return {}; });
      } catch (e) { break; }   /* offline / unreachable: keep queued */
      if (res.status === 202 || body.status === "received") { continue; }   /* still being written on the server: keep, retry later */
      if (res.ok && body.status === "applied") { q.sentOk = true; sent++; notice("ok", "Podio updated: " + q.label + "."); }
      else if (res.status === 409 || body.status === "conflict") { q.drop = true; notice("warn", "Podio was changed by someone else since you looked (" + (body.podio_now || "now different") + "). Your change was not sent; Podio wins."); }
      else if (res.status === 403 || body.status === "disabled" || body.status === "denied") { q.drop = true; notice("warn", "Podio status change refused: " + (body.detail || "switched off on the server") + ". Nothing was changed."); }
      else if (res.status === 401) { break; }
      else if (res.status >= 500 || res.status === 429) { break; }
      else { q.drop = true; notice("warn", "Podio status change failed (" + res.status + "). Nothing was changed."); }
    }
    saveOutbox(o.filter(function (q) { return !q.drop; }));
    if (sent) setTimeout(pull, 2000);
    try { if (typeof render === "function") render(); } catch (e) {}
    return sent;
  }

  /* ---------- paint ---------- */
  function chipHtml(r, t) {
    if (!r) return "";
    var s = stageInfo(r), lab = labLine(r, t);
    return '<span class="afm-chip ' + s.cls + '" data-afm-stage="' + esc(r.stage) + '">Podio: ' + esc(s.label) + "</span>"
      + (lab ? ' <span class="afm-lab' + (lab.flag ? " flag" : "") + '" data-afm-lab="' + (lab.flag ? "overdue" : "awaiting") + '">' + esc(lab.text) + "</span>" : "")
      + (r.pending ? ' <span class="afm-pend">Waiting to send to Podio: ' + esc(r.pending) + "</span>" : "");
  }
  function actionsHtml(r) {
    var acts = actionsFor(r);
    if (!acts.length) return "";
    return '<details class="afm-acts" data-afm-acts="' + esc(r.itemId) + '"><summary>Change Podio status</summary>'
      + acts.map(function (a) { return '<button type="button" class="btn ghost afm-act" data-afm-item="' + esc(r.itemId) + '" data-afm-action="' + esc(a.id) + '">' + esc(a.label) + '</button><p class="help">' + esc(a.help) + "</p>"; }).join("")
      + '<p class="help">Podio is checked first; if someone changed it since this copy, your change is not sent.</p></details>';
  }
  function eventBox(ev) {
    var r = byItem(ev && ev.podioAfmItemId);
    if (!r) return "";
    var url = podioUrl(r);
    var h = '<div class="card" id="afmPodioStatus"><div class="row" style="flex-wrap:wrap;gap:6px;align-items:center">' + chipHtml(r)
      + (url ? ' <a class="afm-link" href="' + esc(url) + '" target="_blank" rel="noopener">Open in Podio ↗</a>' : "") + "</div>"
      + '<p class="help">' + esc(rowLabel(r)) + (r.samplers.length ? " · " + esc(r.samplers.join(", ")) : "") + "</p>"
      + actionsHtml(r);
    state.notices.forEach(function (n) { h += '<p class="help afm-notice ' + esc(n.kind) + '">' + esc(n.text) + "</p>"; });
    return h + "</div>";
  }
  function paint() {
    try {
      var old = document.getElementById("afmPodioStatus");
      if (typeof view === "undefined" || view.page !== "event") { if (old) old.remove(); return; }
      var ev = typeof eventById === "function" ? eventById(view.eventId) : null;
      var html = ev ? eventBox(ev) : "";
      if (!html) { if (old) old.remove(); return; }
      if (old) { old.outerHTML = html; return; }
      var host = document.getElementById("afmPodioPrefill");
      var wrap = document.createElement("div"); wrap.innerHTML = html;
      if (host && host.parentNode) host.parentNode.insertBefore(wrap.firstChild, host);
      else { var app = document.getElementById("app") || document.querySelector("main") || document.body; app.insertBefore(wrap.firstChild, app.firstChild ? app.firstChild.nextSibling : null); }
    } catch (e) { console.warn("afm-status paint", e); }
  }
  document.addEventListener("click", function (e) {
    var keep = e.target && e.target.closest && e.target.closest(".afm-acts summary, .afm-link");
    if (keep && keep.closest(".open-project")) { e.stopPropagation(); return; }   /* link / summary inside a project card: don't open the project */
    var b = e.target && e.target.closest && e.target.closest("[data-afm-action]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var r = byItem(b.getAttribute("data-afm-item"));
    var a = ACTIONS.find(function (x) { return x.id === b.getAttribute("data-afm-action"); });
    if (!r || !a) return;
    var ok = (window.ENVSS_AFM_CONFIRM || window.confirm)("Change Podio for " + rowLabel(r) + " (" + r.reference + ")?\n\n" + a.label + "\n" + a.help + "\n\nIf you're offline it is sent when you're back online.");
    if (!ok) return;
    var res = queue(r.itemId, a.id);
    if (!res.ok) notice("warn", "Not queued: " + res.why + ".");
    try { if (typeof render === "function") render(); } catch (x) {}
  }, true);
  function css() {
    var st = document.createElement("style");
    st.textContent = ".afm-chip{display:inline-block;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;border:1px solid #5B6B8C;background:#22304A;color:#DCE6F5;white-space:nowrap}"
      + ".afm-chip.a-coc{background:#3A2E12;color:#FFE3A3;border-color:#E0B44A}.afm-chip.a-results{background:#4E3A99;color:#F1EBFF;border-color:#8E72E0}"
      + ".afm-chip.a-done{background:#14532D;color:#DCFCE7;border-color:#3DDC97}.afm-chip.a-cancel{background:#333;color:#ccc;border-color:#777;text-decoration:line-through}"
      + ".afm-lab{font-size:12px;opacity:.9}.afm-lab.flag{color:#FFD27A;font-weight:700}.afm-pend{font-size:12px;color:#9FD0FF}"
      + ".afm-acts summary{cursor:pointer;font-weight:700;margin-top:6px;min-height:44px;display:flex;align-items:center}.afm-act{width:100%;margin-top:6px;min-height:44px}"
      + ".afm-notice.warn{color:#FFD27A;font-weight:700}.afm-notice.ok{color:#6BE3AE}.afm-link{font-size:13px}"
      + "@media print{.afm-acts,.afm-pend,.afm-notice{display:none}}";
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- wire up ---------- */
  css();
  load();
  /* labels: card / project-page heading 0017889-011 for titles that carry -011 at the end (AFM titles) */
  var _code = window.envssProjectCode;
  if (typeof _code === "function") {
    window.envssProjectCode = envssProjectCode = function (p) {   // eslint-disable-line no-global-assign
      var base = _code.apply(this, arguments);
      if (!labelsNew()) return base;
      return /^\d{7}-\d{3}$/.test(base || "") ? base : (projectCode(p) || base);
    };
  }
  var _render = window.render;
  if (typeof _render === "function") {
    window.render = render = function () { var r = _render.apply(this, arguments); paint(); return r; };   // eslint-disable-line no-global-assign
  }
  /* refresh with the existing AFM pull (project open / Refresh from Podio) */
  function hookPull() {
    var a = window.envssAfmPodio;
    if (!a || a.__statusHooked || typeof a.pull !== "function") return;
    var orig = a.pull;
    a.pull = function () { var p = orig.apply(this, arguments); Promise.resolve(p).then(function () { pull(); flush(); }); return p; };
    a.__statusHooked = true;
  }
  hookPull();
  setTimeout(function () { hookPull(); pull().then(flush); }, 1500);
  setInterval(function () { if (document.visibilityState !== "hidden") pull().then(flush); }, POLL_MS);
  window.addEventListener("online", function () { pull().then(flush); });
  window.envssAfmStatus = {
    version: VERSION, state: state, STAGES: STAGES, ACTIONS: ACTIONS,
    ready: ready, rows: rows, byItem: byItem, forProject: forProject, isDone: isDone, stageInfo: stageInfo,
    labLine: labLine, rowLabel: rowLabel, projectCode: projectCode, chipHtml: chipHtml, actionsHtml: actionsHtml, podioUrl: podioUrl,
    writeOn: writeOn, labelsNew: labelsNew, actionsFor: actionsFor, queue: queue, flush: flush, outbox: outbox, pull: pull, paint: paint,
    _afmNo: afmNo, _dowDate: dowDate, _today: today
  };
  paint();
})();
