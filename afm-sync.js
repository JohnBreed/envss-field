/* ENVSS Field: AFM outbound sync, client (feat/afm-outbound-sync, 13 Dec 2026 AWST, DRAFT).
   - Decision 3: records the signed-in tech's email on an AFM sample at START (t.sampledByEmail); mapped to Podio Employees on the server.
   - "Podio push" card on a Podio-linked AFM event: local gate preview, server dry run, and Push to Podio.
     Server calls only when ENVSS_CONFIG.afmSampleWrite === true (default off). Push is never automatic. */
(function () {
  "use strict";
  var S = window.ENVSS_AFM_SYNC; if (!S) return;
  var FN = "afm-sample-write";
  function cfg() { return window.ENVSS_CONFIG || {}; }
  function on() { return cfg().afmSampleWrite === true; }
  function e_(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function me() { try { var s = getSession(); return s && s.user && s.user.email ? String(s.user.email).toLowerCase() : ""; } catch (e) { return ""; } }
  function fibre(t) { try { return isFibreTrain(t); } catch (e) { return false; } }
  function curT() { return view.page === "train" ? (db.trains || []).find(function (x) { return x.id === view.trainId; }) : null; }

  /* decision 3: who started it */
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("#btnStart"); if (!b || b.disabled) return;
    var t = curT(); if (!t || !fibre(t)) return;
    setTimeout(function () {
      var x = (db.trains || []).find(function (y) { return y.id === t.id; });
      if (x && x.startAt && !x.sampledByEmail && me()) { x.sampledByEmail = me(); try { audit(x, "Sampled by", me() + " (signed in on this device)"); saveQuiet(); } catch (err) {} }
    }, 400);
  }, false);

  var last = {};
  function request(ev, dry) {
    return S.buildRequest(ev, trainsOf(ev.id), { email: me() }, { dry_run: dry, device: typeof deviceLabel === "function" ? deviceLabel() : "", app_version: typeof APP_VERSION !== "undefined" ? APP_VERSION : "" });
  }
  function list(items) { return items.length ? "<ul>" + items.map(function (x) { return "<li>" + e_(x.sample + ": " + x.why) + "</li>"; }).join("") + "</ul>" : ""; }
  function card(ev) {
    var g = S.gate(request(ev, true)), r = last[ev.id];
    var h = '<div class="card" id="afmPushCard"><h3>Podio push (AFM Samples)</h3>';
    h += '<p class="help">Sends cowl, location, pump, rotameter, times, flows, Sampled By and Sample Failed? to the Podio samples of this event. Podio calculates minutes, average flow and volume. Nothing is sent until you press Push.</p>';
    h += g.ok ? '<p class="help" id="afmGateOk" style="color:var(--ok,#3DBE8B);font-weight:700">All checks pass.</p>' : '<p class="help" id="afmGateBad" style="color:var(--danger);font-weight:700">Push blocked until these are fixed:</p>' + list(g.hard);
    if (g.warn.length) h += '<p class="help">Warnings:</p>' + list(g.warn);
    if (!on()) h += '<p class="help muted" id="afmPushOff">Podio push is switched off in this version.</p>';
    else {
      h += '<button type="button" class="btn mid" id="btnAfmDry" ' + (g.ok ? "" : "disabled") + '>Check with Podio (dry run)</button> ';
      h += '<button type="button" class="btn green" id="btnAfmPush" ' + (g.ok && r && r.status === "dry_run_ok" ? "" : "disabled") + '>Push to Podio</button>';
      if (r) h += '<p class="help" id="afmPushResult">' + e_(r.status + (r.detail ? ": " + r.detail : "")) + "</p>" + (r.event_guard || []).map(function (x) { return '<p class="help" style="color:var(--danger)">' + e_(x) + "</p>"; }).join("")
        + (r.samples || []).map(function (p) { return '<p class="help">' + e_(p.sample + ": " + Object.keys(p.writes || {}).length + " field(s) to write" + (p.blocks && p.blocks.length ? " · blocked: " + p.blocks.join("; ") : "") + (p.conflicts && p.conflicts.length ? " · conflict: " + p.conflicts.map(function (c) { return c.field; }).join(", ") : "")) + "</p>"; }).join("");
    }
    return h + "</div>";
  }
  async function call(ev, dry) {
    var c = typeof sbCfg === "function" ? sbCfg() : null; if (!c) return { status: "error", detail: "Not connected to the server" };
    var req = request(ev, dry);
    try {
      var res = await (typeof sbFetch === "function" ? sbFetch : fetch)(c.supabaseUrl + "/functions/v1/" + FN, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, typeof sbHeaders === "function" ? sbHeaders() : {}), body: JSON.stringify(req) });
      var body = await res.json().catch(function () { return {}; });
      if (res.status === 404) return { status: "error", detail: "Podio push is not set up on the server yet" };
      return body;
    } catch (e) { return { status: "error", detail: "Could not reach the server" }; }
  }
  function paint() {
    try {
      if (view.page !== "event") return;
      var ev = eventById(view.eventId); if (!ev || !ev.podioAfmItemId || !isFibreEvent(ev)) return;
      var old = document.getElementById("afmPushCard"), html = card(ev);
      if (old) old.outerHTML = html; else { var app = document.getElementById("app"); if (app) app.insertAdjacentHTML("beforeend", html); }
      var d = document.getElementById("btnAfmDry"), p = document.getElementById("btnAfmPush");
      if (d) d.onclick = async function () { d.disabled = true; last[ev.id] = await call(ev, true); paint(); };
      if (p) p.onclick = async function () {
        if (!confirm("Push this event's samples to Podio now?")) return;
        p.disabled = true; var r = await call(ev, false); last[ev.id] = r;
        try { ev.podioPush = (ev.podioPush || []).concat([{ at: nowIso(), by: me(), status: r.status, request_id: r.request_id }]).slice(-20); saveQuiet(); } catch (e) {}
        paint();
      };
    } catch (e) { console.warn("afm-sync paint", e); }
  }
  var _r = render;
  render = function () { var x = _r.apply(this, arguments); paint(); return x; };
  window.render = render;
  window.afmSync = { request: request, card: card, paint: paint, me: me };
})();
