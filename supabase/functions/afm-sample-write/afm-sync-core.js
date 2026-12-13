/* ENVSS Field: AFM outbound sync, pure core (feat/afm-outbound-sync, 13 Dec 2026 AWST, DRAFT).
   Field app -> Podio AFM Samples (21120488) for one AFM Event (21120412). Spec: "AFM Outbound Sync Spec" page, decisions locked by John 12 Dec 2026:
     1. Pre (start) flow on 0.5 L/min steps, at least 1.0 L/min. End flow pre-fills from start, may be any measured value, confirmed at STOP.
        Field blanks have no pump, rotameter, flows or times (never written, never flagged).
     2. Reject reasons map to Podio "Sample Failed?" options (Filter failure -> Sample Compromised).
     3. Sampled By = signed-in tech on the device, mapped by email to Podio Employees (21061319).
     4. Sample prefix is a separate read-only field; Podio location-3 is rebuilt as "{prefix} - {location}" ("0-Field Blank" for blanks).
     5. Push refused once a CoC has been generated / sent in Podio (or the final report has moved on).
   No DOM, no network. Browser: window.ENVSS_AFM_SYNC. Node / Deno: module.exports / globalThis.ENVSS_AFM_SYNC. */
(function (root) {
  "use strict";
  const VERSION = "afm-sync-1";
  const APPS = { event: 21120412, samples: 21120488, employees: 21061319, pumps: 21184100, rotameters: 21184220 };
  /* field ids read live from Podio 13 Dec 2026 (AWST) */
  const F = {
    sampleNo: { ext: "sample-number", id: 173192018 },
    blank: { ext: "default", id: 174337555 },
    eventLink: { ext: "job-site", id: 173128750 },
    sampledBy: { ext: "sample-by", id: 173128813 },
    cowl: { ext: "cowl", id: 174327830 },
    location: { ext: "location-3", id: 181683050 },
    pump: { ext: "equipment", id: 173136293 },
    rotameter: { ext: "rotameter", id: 174330547 },
    monitorType: { ext: "monitoring-type", id: 182197567 },
    start: { ext: "sample-start-2", id: 173128748 },
    end: { ext: "sample-end-2", id: 173128749 },
    startFlow: { ext: "start-flow-rate", id: 173128315 },
    endFlow: { ext: "end-flow-rate", id: 173128316 },
    failed: { ext: "pump-failed", id: 195014231 },
    calcMins: { ext: "sample-time-mins", id: 173136944 },
    calcAvg: { ext: "average-flow-rate", id: 173128329 },
    calcVol: { ext: "sample-volume-lts", id: 173138060 },
    reference: { ext: "referenece", id: 173314701 }
  };
  const EVENT_F = { cocStatus: { ext: "generate-report", id: 173317303 }, cocSend: { ext: "send-report", id: 174391674 }, reportStatus: { ext: "generate-final-report", id: 190154853 }, reference: { ext: "reference-3", id: 173314309 } };
  const BLANK_OPT = { yes: 1, no: 2 };
  const FAILED_OPT = { 1: "No", 2: "Pump Failed", 3: "Flow Fault", 4: "Sample Compromised", 5: "Filter Particle Overload" };
  /* Decision 2: field app reject code -> Podio Sample Failed? option id */
  const REJECT_TO_FAILED = { "": 1, pump_fault: 2, flow_fault: 3, compromised: 4, damaged_filter: 4, overload: 5 };
  const MONITOR_OPT = { control: 1, clearance: 2, exposure: 3, background: 4 };
  const MONITOR_TEXT = { 1: "Control", 2: "Clearance", 3: "Exposure", 4: "Background" };
  /* Decision 5: the only Podio event states a push is allowed from */
  const EVENT_OK = { cocStatus: ["Field Sheet/COC not Generated"], cocSend: ["Field Sheet/COC not sent", "N/A"], reportStatus: ["Final Report not Generated"] };
  const BLANK_LOCATION = "0-Field Blank";

  function num(v) { if (v == null || v === "") return null; const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; }
  function str(v) { return v == null ? "" : String(v).trim(); }
  function cowlDigits(v) { let s = str(v).toUpperCase().replace(/[\s-]+/g, ""); s = s.replace(/^(ENVSS|ESS)(?=\d)/, ""); return s.replace(/\D/g, ""); }
  function cowlValid(v) { return /^\d{5}$/.test(cowlDigits(v)); }

  /* ---------- decision 1: flows ---------- */
  function startFlowOk(v) {
    const n = num(v);
    if (n == null) return { ok: false, why: "Start flow missing" };
    if (n < 1.0 - 1e-9) return { ok: false, why: "Start flow must be at least 1.0 L/min" };
    if (Math.abs(n * 2 - Math.round(n * 2)) > 1e-9) return { ok: false, why: "Start flow must be on a 0.5 L/min step (1.0, 1.5, 2.0, 2.5 ...)" };
    return { ok: true, why: "" };
  }
  function endFlowOk(t) {
    const n = num(t && t.endFlow);
    if (n == null) return { ok: false, why: "End flow missing" };
    if (n <= 0) return { ok: false, why: "End flow must be above 0" };
    const basis = str(t.endFlowBasis);
    if (!basis) return { ok: false, why: "End flow not confirmed by the tech at STOP" };
    return { ok: true, why: "" };
  }

  /* ---------- decision 4: prefix + location ---------- */
  function splitPodioLocation(raw) {
    const s = str(raw);
    const m = s.match(/^\s*(\d+)\s*[-\u2013\u2014]\s*(.*)$/);
    if (!m) return { prefix: "", location: s };
    return { prefix: m[1], location: m[2].trim() };
  }
  function prefixOf(t) {
    const p = str(t && t.podioPrefix);
    if (/^\d+$/.test(p)) return p;
    const n = t && (t.sampleNo != null ? t.sampleNo : t.pouch);
    return n == null || n === "" ? "" : String(Math.round(Number(n)));
  }
  function podioLocation(t) {
    if (t && t.blank) return BLANK_LOCATION;
    const prefix = prefixOf(t);
    let loc = str(t && t.location);
    /* a location the tech typed with the same prefix ("3 - Gate") is not doubled */
    const sp = splitPodioLocation(loc);
    if (sp.prefix && sp.prefix === prefix) loc = sp.location;
    return loc ? prefix + " - " + loc : "";
  }
  function sameLocation(a, b) {
    const x = splitPodioLocation(a), y = splitPodioLocation(b);
    return x.prefix === y.prefix && x.location.replace(/\s+/g, " ").toLowerCase() === y.location.replace(/\s+/g, " ").toLowerCase();
  }

  /* ---------- times (Perth, UTC+8, no DST) ---------- */
  function pad(n) { return String(n).padStart(2, "0"); }
  function utcStamp(iso) { const d = new Date(iso); if (!Number.isFinite(d.getTime())) return ""; return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()); }
  function perthStamp(iso) { const d = new Date(iso); if (!Number.isFinite(d.getTime())) return ""; return utcStamp(new Date(d.getTime() + 8 * 3600e3).toISOString()); }
  function podioMinutes(startIso, endIso) { const ms = new Date(endIso) - new Date(startIso); return Number.isFinite(ms) ? Math.round(Math.abs(ms) / 60000) : null; }


  /* ---------- client side: Podio baseline remembered the first time a sample is pulled (never refreshed, so a later Podio edit is a conflict, not overwritten) ---------- */
  const FAILED_BY_TEXT = { "no": 1, "pump failed": 2, "flow fault": 3, "sample compromised": 4, "filter particle overload": 5 };
  function perthLocalToUtc(local) { const m = str(local).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/); if (!m) return ""; return utcStamp(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 8, +m[5], +(m[6] || 0))).toISOString()); }
  function baselineFromMirror(s) {
    const b = {};
    b[F.cowl.ext] = cowlDigits(s.cowl);
    b[F.location.ext] = str(s.locationRaw);
    b[F.failed.ext] = FAILED_BY_TEXT[str(s.failed).toLowerCase()] || (str(s.failed) ? null : "");
    b[F.monitorType.ext] = MONITOR_OPT[str(s.protoText || "").toLowerCase()] || "";
    b[F.sampledBy.ext] = (s.sampledByIds || []).slice().sort().join(",");
    b[F.rotameter.ext] = str(s.rotameterId);
    b[F.pump.ext] = str(s.pumpId);
    b[F.startFlow.ext] = s.startFlowRaw == null ? "" : s.startFlowRaw;
    b[F.endFlow.ext] = s.endFlowRaw == null ? "" : s.endFlowRaw;
    b[F.start.ext] = perthLocalToUtc(s.plannedStart);
    b[F.end.ext] = perthLocalToUtc(s.plannedEnd);
    return b;
  }
  function rememberPodio(t, s) {
    if (!t || !s) return t;
    const sp = splitPodioLocation(s.locationRaw);
    if (!/^\d+$/.test(str(t.podioPrefix))) t.podioPrefix = sp.prefix || (s.sampleNo != null ? String(s.sampleNo) : "");
    const b = baselineFromMirror(s), have = t.podioBaseline || {};
    Object.keys(b).forEach(k => { if (!Object.prototype.hasOwnProperty.call(have, k)) have[k] = b[k]; });
    t.podioBaseline = have;
    return t;
  }

  /* ---------- client side: request from the field-app event + samples ---------- */
  function sampleFromTrain(t, ev) {
    const blank = t.trainKind === "blank" || Number(t.sampleNo) === 0;
    return {
      podio_item_id: str(t.podioAfmItemId), sample_no: Number(t.sampleNo != null ? t.sampleNo : t.pouch), blank,
      prefix: prefixOf(t), location: blank ? "" : str(t.location), cowl: cowlDigits(t.cowlNo || t.mediaId),
      pump_serial: blank ? "" : str(t.pumpSerial), rotameter: blank ? "" : str(t.rotameter || (ev && ev.rotameter) || ""),
      monitor_type: str(t.monitorType || (ev && ev.protocol) || ""),
      start_at: blank ? "" : str(t.startAt), end_at: blank ? "" : str(t.endAt),
      start_flow: blank ? null : num(t.startFlow), end_flow: blank ? null : num(t.endFlow), end_flow_basis: str(t.endFlowBasis),
      reject_code: str(t.rejectCode) || (t.status === "rejected" ? "compromised" : ""), reject_reason: str(t.rejectReason),
      not_used: !!(t.notUsed || t.status === "void"),
      sampled_by_email: str(t.sampledByEmail).toLowerCase(),
      baseline: t.podioBaseline || null
    };
  }
  function buildRequest(ev, trains, who, opts) {
    const o = opts || {};
    const out = {
      request_id: o.request_id || ("afm-" + str(ev.podioAfmItemId) + "-" + Date.now().toString(36)),
      dry_run: o.dry_run !== false,
      event_item_id: str(ev.podioAfmItemId), event_reference: str(ev.podioAfmReference || ev.code),
      requested_by: str(who && who.email).toLowerCase(), device: str(o.device), app_version: str(o.app_version),
      samples: (trains || []).map(t => sampleFromTrain(t, ev)).sort((a, b) => a.sample_no - b.sample_no)
    };
    /* the field blank has no START: Sampled By = the tech who ran the pumps (else the person pushing) */
    const firstTech = (out.samples.find(x => !x.blank && x.sampled_by_email) || {}).sampled_by_email || out.requested_by;
    out.samples.forEach(x => { if (x.blank && !x.sampled_by_email) x.sampled_by_email = firstTech; });
    return out;
  }

  /* ---------- gate (runs on the phone and again on the server) ---------- */
  function gate(req) {
    const hard = [], warn = [];
    const S = (req && req.samples) || [];
    if (!/^\d{6,12}$/.test(str(req && req.event_item_id))) hard.push({ sample: "event", why: "Not linked to a Podio AFM event" });
    const blanks = S.filter(s => s.blank);
    if (blanks.length !== 1) hard.push({ sample: "event", why: "Needs exactly one field blank (sample 0); has " + blanks.length });
    const nos = S.map(s => s.sample_no);
    if (new Set(nos).size !== nos.length) hard.push({ sample: "event", why: "Duplicate sample numbers" });
    const sorted = nos.slice().sort((a, b) => a - b);
    sorted.forEach((n, i) => { if (n !== i) hard.push({ sample: "event", why: "Sample numbers must run 0, 1, 2 ... without gaps (missing " + i + ")" }); });
    const cowls = {};
    S.forEach(s => {
      const L = s.blank ? "Blank 0" : "Pump " + s.sample_no;
      const H = why => hard.push({ sample: L, why }), W = why => warn.push({ sample: L, why });
      if (!/^\d{6,12}$/.test(s.podio_item_id)) H("No Podio sample item (creating Podio samples is not in phase 1)");
      if (!cowlValid(s.cowl)) H("Cowl must be exactly 5 digits");
      else if (cowls[s.cowl]) H("Cowl " + s.cowl + " is also on " + cowls[s.cowl]); else cowls[s.cowl] = L;
      if (!s.sampled_by_email) H("Sampled By: no signed-in tech recorded");
      if (s.blank) return;   /* AFM field blanks: no pump, rotameter, flow, times (John 23 Nov 2026) */
      if (s.not_used) { H("Not used / void: office decides in Podio"); return; }
      const rejected = !!s.reject_code;
      if (!str(s.location)) H("Location missing");
      if (!s.prefix) H("Sample prefix missing");
      if (!rejected || s.start_at) {
        if (!s.pump_serial) H("Pump serial missing");
        if (!s.rotameter) H("Rotameter missing");
        const sf = startFlowOk(s.start_flow); if (!sf.ok) H(sf.why);
        const ef = endFlowOk({ endFlow: s.end_flow, endFlowBasis: s.end_flow_basis }); if (!ef.ok && !rejected) H(ef.why);
        if (!s.start_at || !s.end_at) { if (!rejected) H("Start and stop times needed"); }
        else if (new Date(s.end_at) <= new Date(s.start_at)) H("Stop time must be after start time");
        else if ((podioMinutes(s.start_at, s.end_at) || 0) < 1) H("Sampling time under 1 minute");
        if (s.start_flow != null && s.end_flow != null && s.start_flow > 0) {
          const pct = Math.abs(s.end_flow - s.start_flow) / s.start_flow * 100;
          if (pct > 10 + 1e-9 && s.reject_code !== "flow_fault") W("End flow " + pct.toFixed(1) + "% from start (over ±10%): confirm or mark Flow Fault");
        }
        if (s.start_at && s.end_at && s.start_flow != null && s.end_flow != null) {
          const v = (s.start_flow + s.end_flow) / 2 * podioMinutes(s.start_at, s.end_at);
          if (v < 333) W("Volume " + v.toFixed(0) + " L is under about 333 L (soft note)");
        }
      }
      if (rejected && !(s.reject_code in REJECT_TO_FAILED)) H("Unknown reject reason " + s.reject_code);
    });
    /* pump clash: same pump, overlapping run times */
    const run = S.filter(s => !s.blank && s.pump_serial && s.start_at && s.end_at);
    for (let i = 0; i < run.length; i++) for (let j = i + 1; j < run.length; j++) {
      const a = run[i], b = run[j];
      if (a.pump_serial === b.pump_serial && new Date(a.start_at) < new Date(b.end_at) && new Date(b.start_at) < new Date(a.end_at)) hard.push({ sample: "Pump " + a.sample_no, why: "Pump " + a.pump_serial + " also running on Pump " + b.sample_no });
    }
    const rotas = new Set(S.filter(s => !s.blank && s.rotameter).map(s => s.rotameter));
    if (rotas.size > 1) warn.push({ sample: "event", why: "More than one rotameter used in this event" });
    return { ok: hard.length === 0, hard, warn };
  }

  /* ---------- Podio item helpers (works on native items and on MCP get_item field_values) ---------- */
  function fieldList(item) { return (item && (item.fields_native || item.field_values || (Array.isArray(item.fields) ? item.fields : null))) || []; }
  function fv(item, ext) { const f = fieldList(item).find(x => x.external_id === ext); return f ? (f.values || []) : []; }
  function textOf(item, ext) { const v = fv(item, ext)[0]; if (!v) return ""; const x = v.value != null ? v.value : v; if (x && typeof x === "object") return str(x.text != null ? x.text : x.title != null ? x.title : ""); return str(x); }
  function numOf(item, ext) { const v = fv(item, ext)[0]; return v ? num(v.value != null ? v.value : v) : null; }
  function optId(item, ext) { const v = fv(item, ext)[0]; if (!v) return null; const x = v.value != null && typeof v.value === "object" ? v.value : v; return x && x.id != null ? Number(x.id) : null; }
  function refIds(item, ext) { return fv(item, ext).map(v => Number((v.value && v.value.item_id) || v.item_id)).filter(Boolean); }
  function dateOf(item, ext) { const v = fv(item, ext)[0]; if (!v) return { local: "", utc: "" }; return { local: str((v.start_date || "") + (v.start_time ? " " + v.start_time : "")) || str(v.start), utc: str(v.start_utc ? v.start_utc : "") }; }

  /* ---------- decision 5 ---------- */
  function eventGuard(eventItem, req) {
    const out = [];
    const coc = textOf(eventItem, EVENT_F.cocStatus.ext), send = textOf(eventItem, EVENT_F.cocSend.ext), rep = textOf(eventItem, EVENT_F.reportStatus.ext);
    if (!EVENT_OK.cocStatus.includes(coc)) out.push("CoC already generated or requested in Podio (" + (coc || "blank") + "); the attached CoC would go stale. Ask the office.");
    if (!EVENT_OK.cocSend.includes(send)) out.push("CoC already sent / being sent to the lab (" + (send || "blank") + ")");
    if (!EVENT_OK.reportStatus.includes(rep)) out.push("Final report already past 'Final Report not Generated' (" + (rep || "blank") + ")");
    const ref = textOf(eventItem, EVENT_F.reference.ext);
    if (req && req.event_reference && ref && ref !== req.event_reference) out.push("Event reference differs: Podio " + ref + ", field app " + req.event_reference);
    return out;
  }

  /* ---------- plan one sample: per-field decision (skip / write / conflict) ---------- */
  function wanted(s, lk) {
    const w = {};
    w[F.cowl.ext] = { value: s.cowl, cmp: s.cowl };
    w[F.location.ext] = { value: podioLocation({ blank: s.blank, podioPrefix: s.prefix, sampleNo: s.sample_no, location: s.location }), cmpFn: "location" };
    w[F.failed.ext] = { value: REJECT_TO_FAILED[s.reject_code || ""], cmp: REJECT_TO_FAILED[s.reject_code || ""] };
    const emp = lk.employeeByEmail(s.sampled_by_email);
    if (emp) w[F.sampledBy.ext] = { value: [emp], cmp: String(emp), kind: "ref" };
    if (s.blank) return { w, emp };
    const mt = MONITOR_OPT[str(s.monitor_type).toLowerCase()];
    if (mt) w[F.monitorType.ext] = { value: mt, cmp: mt };
    if (s.pump_serial) { const p = lk.pumpBySerial(s.pump_serial); w[F.pump.ext] = { value: p ? [p] : null, cmp: p ? String(p) : null, kind: "ref", miss: !p && "Pump " + s.pump_serial + " not found (or not unique) in Sampling Pumps" }; }
    if (s.rotameter) { const r = lk.rotameterBySerial(s.rotameter); w[F.rotameter.ext] = { value: r ? [r] : null, cmp: r ? String(r) : null, kind: "ref", miss: !r && "Rotameter " + s.rotameter + " not found (or not unique) in Rotameter" }; }
    if (s.start_at) w[F.start.ext] = { value: { start_utc: utcStamp(s.start_at) }, cmp: utcStamp(s.start_at), kind: "date", perth: perthStamp(s.start_at) };
    if (s.end_at) w[F.end.ext] = { value: { start_utc: utcStamp(s.end_at) }, cmp: utcStamp(s.end_at), kind: "date", perth: perthStamp(s.end_at) };
    if (s.start_flow != null) w[F.startFlow.ext] = { value: s.start_flow, cmp: s.start_flow };
    if (s.end_flow != null) w[F.endFlow.ext] = { value: s.end_flow, cmp: s.end_flow };
    return { w, emp };
  }
  function current(item, ext, kind) {
    if (ext === F.cowl.ext) return cowlDigits(textOf(item, ext));
    if (ext === F.location.ext) return textOf(item, ext);
    if (kind === "ref") { const ids = refIds(item, ext); return ids.length ? ids.slice().sort().join(",") : ""; }
    if (kind === "date") return dateOf(item, ext).utc;
    if ([F.failed.ext, F.monitorType.ext].includes(ext)) return optId(item, ext);
    return numOf(item, ext);
  }
  function same(ext, a, b) {
    if (ext === F.location.ext) return sameLocation(a, b);
    if (a == null || a === "") return b == null || b === "";
    return String(a) === String(b);
  }
  function planSample(s, item, eventItemId, lk) {
    const L = s.blank ? "Blank 0" : "Pump " + s.sample_no;
    const res = { sample: L, item_id: Number(s.podio_item_id), writes: {}, skipped: [], conflicts: [], blocks: [], expected_calc: null };
    if (!item) { res.blocks.push("Podio sample item not readable"); return res; }
    const appId = Number((item.app && item.app.app_id) || item.app_id || 0);
    if (appId && appId !== APPS.samples) res.blocks.push("Item is not in AFM Samples");
    if (!refIds(item, F.eventLink.ext).includes(Number(eventItemId))) res.blocks.push("Item is not linked to this AFM event");
    if (numOf(item, F.sampleNo.ext) !== s.sample_no) res.blocks.push("Sample number differs (Podio " + numOf(item, F.sampleNo.ext) + ")");
    if ((optId(item, F.blank.ext) === BLANK_OPT.yes) !== !!s.blank) res.blocks.push("Blank / pumped mismatch with Podio");
    const { w, emp } = wanted(s, lk);
    if (!emp) res.blocks.push("Sampled By " + (s.sampled_by_email || "(none)") + " not matched to a current Podio Employees item");
    const base = s.baseline || {};
    Object.keys(w).forEach(ext => {
      const x = w[ext];
      if (x.miss) { res.blocks.push(x.miss); return; }
      const cur = current(item, ext, x.kind);
      const target = ext === F.location.ext ? x.value : x.cmp;
      if (same(ext, cur, target)) { res.skipped.push(ext); return; }
      const hasBase = Object.prototype.hasOwnProperty.call(base, ext);
      const empty = cur == null || cur === "" || (ext === F.location.ext && splitPodioLocation(cur).location === "") || (ext === F.failed.ext && cur === 1) || ((ext === F.startFlow.ext || ext === F.endFlow.ext) && Number(cur) === 0);
      /* sampled-by and rotameter from the planned Podio event are routine: write when Podio still holds the baseline */
      if (empty || (hasBase && same(ext, cur, base[ext]))) {
        if (x.kind === "ref" && ext === F.rotameter.ext && refIds(item, ext).length > 1) { res.conflicts.push({ field: ext, podio: cur, field_app: target, baseline: base[ext], why: "Podio holds several rotameters" }); return; }
        res.writes[ext] = x.value;
      } else res.conflicts.push({ field: ext, podio: cur, field_app: target, baseline: hasBase ? base[ext] : "(no baseline)" });
    });
    if (!s.blank && s.start_at && s.end_at && s.start_flow != null && s.end_flow != null) {
      const mins = podioMinutes(s.start_at, s.end_at), avg = (s.start_flow + s.end_flow) / 2;
      res.expected_calc = { "sample-time-mins": mins, "average-flow-rate": Math.round(avg * 10000) / 10000, "sample-volume-lts": Math.round(avg * mins * 10000) / 10000, reference_ends_with: s.cowl };
    } else res.expected_calc = { reference_ends_with: s.cowl };
    return res;
  }
  function verifySample(plan, s, after) {
    const bad = [];
    Object.keys(plan.writes).forEach(ext => {
      const kind = ext === F.pump.ext || ext === F.rotameter.ext || ext === F.sampledBy.ext ? "ref" : (ext === F.start.ext || ext === F.end.ext) ? "date" : "";
      const cur = current(after, ext, kind);
      const v = plan.writes[ext];
      const target = kind === "ref" ? v.slice().sort().join(",") : kind === "date" ? v.start_utc : v;
      if (!same(ext, cur, target)) bad.push(ext + ": wrote " + JSON.stringify(target) + ", Podio now " + JSON.stringify(cur));
    });
    const e = plan.expected_calc || {};
    if (e["sample-time-mins"] != null) {
      const m = numOf(after, F.calcMins.ext), a = numOf(after, F.calcAvg.ext), v = numOf(after, F.calcVol.ext);
      if (m == null || Math.abs(m - e["sample-time-mins"]) > 1e-6) bad.push("sample-time-mins Podio " + m + " expected " + e["sample-time-mins"]);
      if (a == null || Math.abs(a - e["average-flow-rate"]) > 0.0051) bad.push("average-flow-rate Podio " + a + " expected " + e["average-flow-rate"]);
      if (v == null || Math.abs(v - e["sample-volume-lts"]) > 0.051) bad.push("sample-volume-lts Podio " + v + " expected " + e["sample-volume-lts"]);
    }
    if (e.reference_ends_with && !textOf(after, F.reference.ext).endsWith(e.reference_ends_with)) bad.push("AFM Sample Reference does not end with cowl " + e.reference_ends_with + " (" + textOf(after, F.reference.ext) + ")");
    return bad;
  }

  /* ---------- server pipeline (afm-sample-write). deps:
     { settingOn(), audit:{get,insert,update}, podio:{getItem(id), update(id, fieldsByExternalId, revision)}, lookups:{employeeByEmail, pumpBySerial, rotameterBySerial}, now() } */
  async function handle(req, who, deps) {
    const now = () => (deps.now ? deps.now() : new Date().toISOString());
    if (!who || !who.ok) return { http: 401, body: { status: "denied", detail: "Sign in with an @envss.com.au account." } };
    const dry = !(req && req.dry_run === false);
    if (!dry && !(await deps.settingOn())) return { http: 403, body: { status: "disabled", detail: "AFM sample writes are switched off on the server" } };
    if (!req || !/^[A-Za-z0-9-]{8,80}$/.test(str(req.request_id))) return { http: 400, body: { status: "denied", detail: "request_id missing" } };
    if (!dry) { const prev = await deps.audit.get(req.request_id); if (prev) return { http: 200, body: Object.assign({}, prev.result || {}, { status: prev.status, replay: true }) }; }
    const g = gate(req);
    const body = { status: "", dry_run: dry, request_id: req.request_id, event_item_id: Number(req.event_item_id), gate: g, event_guard: [], samples: [] };
    const fin = async (status, http) => { body.status = status; if (!dry) await deps.audit.update(req.request_id, { status, result: body, finished_at: now() }); return { http, body }; };
    if (!dry) await deps.audit.insert({ request_id: req.request_id, event_item_id: Number(req.event_item_id), requested_by: who.email, status: "received", created_at: now() });
    if (!g.ok) return fin("blocked", 422);
    let ev;
    try { ev = await deps.podio.getItem(Number(req.event_item_id)); } catch (e) { body.detail = "Podio event read failed"; return fin("error", 502); }
    const evApp = Number((ev && ev.app && ev.app.app_id) || (ev && ev.app_id) || 0);
    if (evApp && evApp !== APPS.event) { body.detail = "not an AFM Event item"; return fin("denied", 403); }
    body.event_guard = eventGuard(ev, req);
    if (body.event_guard.length) return fin("refused_coc", 409);
    const plans = [];
    for (const s of req.samples) {
      let item = null; try { item = await deps.podio.getItem(Number(s.podio_item_id)); } catch (e) { item = null; }
      const p = planSample(s, item, req.event_item_id, deps.lookups); p.revision_before = item ? (item.revision != null ? item.revision : item.current_revision) : null;
      plans.push(p); body.samples.push(p);
    }
    if (plans.some(p => p.blocks.length)) return fin("blocked", 422);
    if (dry) return fin(plans.some(p => p.conflicts.length) ? "dry_run_conflicts" : "dry_run_ok", 200);
    for (let i = 0; i < plans.length; i++) {
      const p = plans[i], s = req.samples[i];
      if (p.conflicts.length) { p.status = "conflict"; continue; }
      if (!Object.keys(p.writes).length) { p.status = "skipped"; continue; }
      try { const r = await deps.podio.update(p.item_id, p.writes, p.revision_before); p.revision_after = r && r.revision != null ? r.revision : null; }
      catch (e) { p.status = "error"; p.detail = String(e && e.message || e).slice(0, 200); body.detail = "stopped after a failed write; later samples not attempted"; return fin("partial", 502); }
      let after = null; try { after = await deps.podio.getItem(p.item_id); } catch (e) {}
      const bad = after ? verifySample(p, s, after) : ["read back failed"];
      p.verify = bad;
      if (bad.length) { p.status = "verify_failed"; body.detail = "verify failed; stopped"; return fin("verify_failed", 502); }
      p.status = "applied";
    }
    return fin(plans.some(p => p.status === "conflict") ? "applied_with_conflicts" : "applied", 200);
  }

  const api = { VERSION, APPS, F, EVENT_F, FAILED_OPT, REJECT_TO_FAILED, MONITOR_OPT, MONITOR_TEXT, EVENT_OK, BLANK_LOCATION, num, cowlDigits, cowlValid, startFlowOk, endFlowOk,
    splitPodioLocation, prefixOf, perthLocalToUtc, baselineFromMirror, rememberPodio, podioLocation, sameLocation, utcStamp, perthStamp, podioMinutes, sampleFromTrain, buildRequest, gate,
    textOf, numOf, optId, refIds, dateOf, eventGuard, planSample, verifySample, handle };
  root.ENVSS_AFM_SYNC = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
