/* ENVSS Field — noise module (noise.js).
   Split out of field.html in v46 (John, 11 Nov 2026) with no change in behaviour, so noise can be refreshed on its own.
   Loaded by field.html straight after config.js; cached by sw-field.js and always re-checked with the server when online.

   Stable interface this module uses from the core app (window.envssCore, defined by field.html):
     db() · save() · saveQuiet() · audit(t, action, detail) · photos (envssPhotos) · sync (envssSync)
     operator() / who() · captureLocation() · render() · esc() · yn() · view() · trainsOf(eventId) · eventById(id)
     isNoise(t) · isStatic(t) · isBlank(t)
   What the core app calls in here (window.ENVSS_NOISE):
     version · rejects() · startGaps(t) · equipHtml(t) · hpdFields(t) · installTrainLayer()
   Field blanks and airborne flows stay in the core app.

   v47 noise module (section A, John 11 Nov 2026). Built only in this file; the core app is unchanged.
     A1  Area / task readings on a sound level meter (SLM); personal readings on a dose badge.
     A2  Start- and end-of-day calibration with drift, every day of a multi-day job (kept on the event, per day).
     A3  LAeq required; LCpeak and LCeq captured.          A5  NSEOC 0019340 fields (Measurements + HPD Attenuation).
     A4  Values from a photo (OCR, tesseract.js loaded only when needed, offline-safe) OR typed — never both.
         A misread value can be corrected; the photo's original reading is kept beside it.
     A6  LCpeak >= 140 dB(C) or LAeq > 110 dB(A) asks for a Spectrum Table photo; area LAeq >= 85 asks for the
         affected-area extent and distance.                A7  No meter download, no charts.
     A8  Checks with a field note: start after stop / bad duration, LCpeak < LCeq, missed calibration, drift.
     A10 Save or share a photo to the device.  A11 Photos shrunk by envssPhotos.  A12 Crop guide before saving.
     A13/G25 Every audit entry on a noise sample also keeps login, GPS and device (existing collapsed audit log).
     A14 Saved with the sample / event, so the core offline queue and sync carry it.
     A15 Possible duplicate flagged within the same event only.

   v48 (12 Nov 2026 AWST): LAeq "required" clears once a value is entered (REQ-010).
     Dose-badge UI hides the Noise readings heading, badge type, firmware, LCeq and the
     Spectrum Table prompt (REQ-012/015/033). Existing stored values are left intact. */
(function (g) {
  "use strict";
  const NOISE_VERSION = "48.23.14";
  const C = () => g.envssCore || {};
  const esc = s => (C().esc || g.esc)(s);

  /* noise fault reasons (was noiseRejects() in field.html) */
  function rejects() {
    return [
      { code: "battery_fault", label: "Battery fault", photo: false },
      { code: "measurement_fault", label: "Measurement fault", photo: false }
    ];
  }

  /* START gate for noise (B10). Noise personal: dosimeter serial, first name, last name, occupation.
     Noise static: dosimeter serial, location. Returns the missing labels. */
  function startGaps(t) {
    const miss = [];
    if (!t.dosimeterSerial) miss.push("Dosimeter serial");
    if (C().isStatic(t)) { if (!t.location) miss.push("Location"); }
    else {
      if (!t.person?.first) miss.push("First name");   /* v48.20 (John t849u): last name no longer needed to START */
      if (!String(t.person?.occupation || "").trim()) miss.push("Occupation");
    }
    return miss;
  }

  /* dosimeter + field calibrator inputs on the sample screen (left column) */
  function equipHtml(t) {
    const slm = C().isStatic(t) && t.noise && t.noise.method === "slm";
    return `
          <label>${slm ? "Sound level meter serial" : "Dosimeter serial"}</label>
          <div class="combo">
            <input id="dosimeter" value="${esc(t.dosimeterSerial)}" placeholder="${slm ? "SLM serial (e.g. 2250 SN)" : "Badge serial"}">
            <div class="suggest" id="sug-dosimeter"></div>
          </div>
          <p class="help">${slm ? "Serial of the sound level meter used for this reading." : "Serial on the badge (not the noise sample number)."}</p>
          <label>Field calibrator</label>
          <div class="combo">
            <input id="fieldCal" value="${esc(t.fieldCalibrator || "")}" placeholder="Acoustic calibrator serial" autocomplete="off">
            <div class="suggest" id="sug-fieldCal"></div>
          </div>
          <p class="help">Acoustic calibrator used for the dosimeter field calibration check.</p>`;
  }

  /* hearing protection (noise personal only). Not carried across a person's samples. */
  function hpdFields(t) {
    const yn = C().yn || g.yn;
    const h = t.hpd || {};
    const asked = t.hpdAsked || "";
    const on = asked === "yes";
    return `<div class="${asked ? "" : "need-yn"}">
      <label>Hearing protection worn?</label>
      ${yn("hpd", asked, [["yes","Yes"],["no","No"],["unknown","Unknown"]])}
    </div>
    <div id="hpdBox" style="${on ? "" : "display:none"}">
      <label>Brand / model</label>
      <input id="hpdModel" value="${esc(h.model)}" placeholder="Brand model or Unknown">
      <label>Style</label>
      <input id="hpdStyle" value="${esc(h.style)}" placeholder="earmuff / earplug">
      <label>Class / attenuation</label>
      <input id="hpdClass" value="${esc(h.classRating)}" placeholder="e.g. Class 4 / SLC80 or Unknown">
    </div>`;
  }

  /* v41 (moved): noise samples have no analyses. The "Add analysis" box is not shown for noise (personal or static);
     the contaminant stays NOISE (a stray analysis picked earlier is kept on the record, hidden, and never becomes the
     contaminant). Installed by field.html at the same point in its screen layers as before. */
  function installTrainLayer() {
    const c = C();
    function fixNoise(t) { if (t && c.isNoise(t) && !c.isBlank(t) && (t.trainKind || "").startsWith("noise") && t.contaminantId !== "NOISE") { t.contaminantId = "NOISE"; return true; } return false; }
    const _th41 = g.trainHtml;
    g.trainHtml = function () {
      let html = _th41.apply(this, arguments);
      const v = c.view();
      const t = c.db().trains.find(x => x.id === v.trainId);
      if (t && c.isNoise(t)) { fixNoise(t); const tp = document.createElement("template"); tp.innerHTML = html; tp.content.querySelectorAll(".analysis-box").forEach(e => e.remove()); html = tp.innerHTML; }
      return html;
    };
    try { let n = 0; (c.db().trains || []).forEach(t => { if (fixNoise(t)) n++; }); if (n) c.saveQuiet(); } catch (e) { console.warn("noise.js v41", e); }
  }


  /* ======================= v47 noise module ======================= */
  const NUM = /^-?\d{1,3}(?:[.,]\d{1,2})?$/;
  const OCTAVES = ["31.5", "63", "125", "250", "500", "1000", "2000", "4000", "8000"];
  const DRIFT_LIMIT = 0.5;   // dB, field calibration drift / deviation check
  const ocrMem = new Map();   // per sample, this session only: { state, error }
  const ocrS = t => ocrMem.get(t.id) || {};
  const VAL = { LAeq: "LAeq dB(A)", LCpeak: "LCpeak dB(C)", LCeq: "LCeq dB(C)" };
  const num = v => { const n = parseFloat(String(v == null ? "" : v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
  const str = v => (v == null ? "" : String(v));
  /* nz(t) is READ-ONLY: it never changes the saved sample (opening or listing a sample must not create a change that
     syncs over newer data from another device). nz(t, true) is used only where the user actually enters noise data. */
  function defaultMethod(t) { return C().isStatic(t) ? ((t.startAt || t.endAt) && t.dosimeterSerial ? "dose" : "") : "dose"; }
  function nz(t, write) {
    const has = !!t.noise && typeof t.noise === "object";
    if (!write) {
      const n = has ? t.noise : {};
      if (has && n.method && n.values && n.octave && Array.isArray(n.hpdAtt)) return n;
      return Object.assign({}, n, { method: n.method || defaultMethod(t), values: n.values || {}, octave: n.octave || {}, hpdAtt: Array.isArray(n.hpdAtt) ? n.hpdAtt : [] });
    }
    if (!has) t.noise = {};
    const n = t.noise;
    if (!n.method) n.method = defaultMethod(t);
    n.values = n.values || {};
    n.octave = n.octave || {};
    n.hpdAtt = Array.isArray(n.hpdAtt) ? n.hpdAtt : [];
    return n;
  }
  const dn = t => (C().displayNo || g.displayNo)(t);
  const isSlm = t => C().isStatic(t) && nz(t).method === "slm";
  function evOf(t) { return C().eventById(t.eventId) || {}; }
  function dayOf(t) { return str(t.shiftDate || evOf(t).date || (t.startAt || "").slice(0, 10) || new Date().toISOString().slice(0, 10)).slice(0, 10); }
  function calDay(ev, day) { ev.noiseCal = ev.noiseCal || {}; ev.noiseCal[day] = ev.noiseCal[day] || {}; return ev.noiseCal[day]; }
  function curTrain() { const v = C().view(); return v.page === "train" ? C().db().trains.find(x => x.id === v.trainId) : null; }
  function val(t, k) { const x = nz(t).values[k]; return x ? x.v : ""; }

  /* ----- device, GPS, login for the audit log (A13 / G25) ----- */
  let gps = null, gpsAt = 0;
  function refreshGps() {
    if (!navigator.geolocation || Date.now() - gpsAt < 120e3) return;
    gpsAt = Date.now();
    navigator.geolocation.getCurrentPosition(p => { gps = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }; }, () => {}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
  }
  function device() {
    const ua = navigator.userAgent || "";
    const os = /CrOS/.test(ua) ? "ChromeOS" : /Android ([\d.]+)/.test(ua) ? "Android " + RegExp.$1 : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "device";
    const model = (/Android [\d.]+; ([^;)]+)/.exec(ua) || [])[1] || "";
    const br = /Edg\/(\d+)/.test(ua) ? "Edge " + RegExp.$1 : /Chrome\/(\d+)/.test(ua) ? "Chrome " + RegExp.$1 : /Firefox\/(\d+)/.test(ua) ? "Firefox " + RegExp.$1 : /Safari\//.test(ua) ? "Safari" : "browser";
    return [os, model.trim(), br, window.innerWidth + "×" + window.innerHeight].filter(Boolean).join(" · ");
  }
  function login() {
    try { if (C().sessionLogin) { const v = C().sessionLogin(); if (v) return v; } } catch (e) {}
    try { if (typeof getSession === "function") { const s = getSession(); if (s && s.user && s.user.email) return String(s.user.email).toLowerCase(); } } catch (e2) {}
    const o = (C().operator && C().operator()) || {};
    return o.email || o.name || C().who();
  }
  function gpsText(g) { return g ? g.lat.toFixed(5) + ", " + g.lng.toFixed(5) + " ±" + g.acc + " m" : "no GPS fix"; }
  const INSTALLED_AT = new Date().toISOString();
  function stamp(entry) {
    if (!entry || entry.device || !(String(entry.at || "") >= INSTALLED_AT)) return false;   // never back-stamp older history
    entry.login = login(); entry.device = device(); entry.gps = gps ? Object.assign({}, gps) : null;
    try { entry.who = C().who(); } catch (e) {}   /* v48.21: keep who in step with the signed-in account, not a stale operator name */
    entry.detail = str(entry.detail) + (entry.detail ? " · " : "") + "GPS " + gpsText(gps) + " · " + entry.device;
    return true;
  }
  function note(t, action, detail, field, from, to) {
    t.audit = t.audit || [];
    const e = { at: new Date().toISOString(), who: C().who(), action, field: field || "", from: from == null ? "" : String(from), to: to == null ? "" : String(to), detail: detail || "" };
    stamp(e); t.audit.push(e);
  }

  /* ----- checks (A2, A6, A8, A15) ----- */
  /* v48.20: one calibration entry is complete with a level and either a numeric meter reading (sound level meter) or CAL OK ticked (dose badge) */
  function calEntryOk(x) { return !!(x && num(x.ref) != null && (num(x.reading) != null || x.calOk === "yes")); }
  function calState(t) {
    const c = (evOf(t).noiseCal || {})[dayOf(t)] || {};
    const dev = x => (x && num(x.reading) != null && num(x.ref) != null) ? +(num(x.reading) - num(x.ref)).toFixed(2) : null;
    const s = dev(c.start), e = dev(c.end);
    const drift = c.start && c.end && num(c.start.reading) != null && num(c.end.reading) != null ? +(num(c.end.reading) - num(c.start.reading)).toFixed(2) : null;
    return { c, startDev: s, endDev: e, drift };
  }
  function dayDone(t) {
    const day = dayOf(t);
    const list = C().trainsOf(t.eventId).filter(x => C().isNoise(x) && !C().isBlank(x) && dayOf(x) === day);
    return list.length && list.every(x => x.endAt || x.status === "fault" || x.status === "rejected");
  }
  function durationMin(t) {
    if (isSlm(t)) { const d = str(nz(t).duration).trim(); if (!d) return null; const m = /^(\d+):(\d{1,2})$/.exec(d); return m ? (+m[1] + +m[2] / 60) : num(d) != null ? num(d) / 60 : null; }
    if (!t.startAt || !t.endAt) return null;
    return (new Date(t.endAt) - new Date(t.startAt)) / 60000;
  }
  function duplicates(t) {
    const me = nz(t); const out = [];
    C().trainsOf(t.eventId).forEach(x => {
      if (x === t || !C().isNoise(x) || C().isBlank(x) || !x.noise) return;
      const o = x.noise;
      const sameSlm = isSlm(t) && isSlm(x) && str(me.slmNo).trim() && str(me.slmNo).trim() === str(o.slmNo).trim() && str(t.dosimeterSerial) === str(x.dosimeterSerial) && dayOf(t) === dayOf(x);
      const tri = ["LAeq", "LCpeak", "LCeq"].map(k => str((me.values[k] || {}).v)), triO = ["LAeq", "LCpeak", "LCeq"].map(k => str(((o.values || {})[k] || {}).v));
      const sameVals = tri.every(Boolean) && tri.join("|") === triO.join("|");
      const overlap = !isSlm(t) && !isSlm(x) && t.dosimeterSerial && t.dosimeterSerial === x.dosimeterSerial && t.startAt && x.startAt
        && new Date(t.startAt) < new Date(x.endAt || Date.now()) && new Date(x.startAt) < new Date(t.endAt || Date.now());
      if (sameSlm || sameVals || overlap) out.push({ x, why: sameSlm ? "same SLM reading number" : sameVals ? "same LAeq, LCpeak and LCeq" : "same dose badge at overlapping times" });
    });
    return out;
  }
  function flags(t) {
    const n = nz(t), f = [];
    const la = num(val(t, "LAeq")), pk = num(val(t, "LCpeak")), ce = num(val(t, "LCeq"));
    if (t.startAt && t.endAt && new Date(t.startAt) >= new Date(t.endAt)) f.push({ k: "time", sev: "bad", text: "Start is not before stop. Check the times." });
    const d = durationMin(t);
    if (d != null && (d <= 0 || d > 24 * 60)) f.push({ k: "dur", sev: "bad", text: "Duration looks wrong (" + (Math.round(d * 10) / 10) + " min)." });
    if (isSlm(t) && str(n.duration).trim() && d == null) f.push({ k: "dur", sev: "bad", text: "Duration not understood. Use mm:ss or seconds." });
    if (pk != null && ce != null && pk < ce) f.push({ k: "peak", sev: "bad", text: "LCpeak (" + pk + ") is below LCeq (" + ce + "). Re-check the reading." });
    if (isSlm(t) && pk != null && pk >= 140) f.push({ k: "p140", sev: "warn", text: "LCpeak at or above 140 dB(C). Take a Spectrum Table photo." });
    if (isSlm(t) && la != null && la > 110) f.push({ k: "l110", sev: "warn", text: "LAeq above 110 dB(A). Take a Spectrum Table photo." });
    if (C().isStatic(t) && la != null && la >= 85 && !(str(n.extent).trim() && str(n.extentDistance).trim())) f.push({ k: "a85", sev: "warn", text: (nz(t).scope === "task" ? "Task LAeq at or above 85 dB(A). Record the extent and distance." : "Area LAeq at or above 85 dB(A). Record the affected-area extent and distance.") });
    const cs = calState(t);
    if ((t.startAt || la != null) && !cs.c.start) f.push({ k: "calS", sev: "bad", text: "No start-of-day calibration recorded for " + dayOf(t) + "." });
    if (dayDone(t) && !cs.c.end) f.push({ k: "calE", sev: "bad", text: "No end-of-day calibration recorded for " + dayOf(t) + "." });
    if (cs.startDev != null && Math.abs(cs.startDev) > DRIFT_LIMIT) f.push({ k: "devS", sev: "bad", text: "Start calibration off by " + cs.startDev + " dB (limit ±" + DRIFT_LIMIT + ")." });
    if (cs.endDev != null && Math.abs(cs.endDev) > DRIFT_LIMIT) f.push({ k: "devE", sev: "bad", text: "End calibration off by " + cs.endDev + " dB (limit ±" + DRIFT_LIMIT + ")." });
    if (cs.drift != null && Math.abs(cs.drift) > DRIFT_LIMIT) f.push({ k: "drift", sev: "bad", text: "Calibration drift " + (cs.drift > 0 ? "+" : "") + cs.drift + " dB over the day (limit ±" + DRIFT_LIMIT + ")." });
    duplicates(t).forEach(dp => f.push({ k: "dup", sev: "warn", text: "Possible duplicate of " + dn(dp.x) + " (" + dp.why + ")." }));
    return f;
  }

  /* ----- OCR (A4): tesseract.js only when asked, never needed offline ----- */
  const TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
  let tessP = null;
  function loadTess() {
    if (g.Tesseract) return Promise.resolve(g.Tesseract);
    if (!navigator.onLine) return Promise.reject(new Error("offline"));
    if (!tessP) tessP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = TESS; s.async = true; s.onload = () => g.Tesseract ? res(g.Tesseract) : rej(new Error("OCR did not load")); s.onerror = () => { tessP = null; rej(new Error("OCR could not be downloaded")); }; document.head.appendChild(s); });
    return tessP;
  }
  /* read LAeq / LCpeak / LCeq / elapsed time from a meter screen's text (B&K 2250 Broadband, 4448 / Work Noise Partner) */
  function parseScreen(text) {
    const tx = String(text || "").replace(/\r/g, "").replace(/[|]/g, " ");
    const grab = re => { const m = re.exec(tx); return m ? m[1].replace(",", ".") : ""; };
    const out = {
      LAeq: grab(/L\s*A\s*e\s*q(?![\s,]*8\s*h)[^0-9\n]{0,12}(\d{2,3}[.,]\d{1,2})/i),
      LCpeak: grab(/L\s*C\s*p\s*e\s*a\s*k[^0-9\n]{0,12}(\d{2,3}[.,]\d{1,2})/i),
      LCeq: grab(/L\s*C\s*e\s*q[^0-9\n]{0,12}(\d{2,3}[.,]\d{1,2})/i)
    };
    const el = /(?:Elapsed|Duration)[^0-9\n]{0,12}(\d{1,2}:\d{2}(?::\d{2})?)/i.exec(tx);
    if (el) out.duration = el[1].split(":").length === 3 ? (+el[1].split(":")[0] * 60 + +el[1].split(":")[1]) + ":" + el[1].split(":")[2] : el[1];
    return out;
  }
  async function ocr(t, file) {
    const n = nz(t, true);
    ocrMem.set(t.id, { state: "reading" }); paint();
    try {
      const T = await loadTess();
      const r = await T.recognize(file, "eng");
      const got = parseScreen(r && r.data && r.data.text);
      let hits = 0; const kept = [];
      /* v48.23.6: only a value the photo actually read is written; a typed or corrected value is replaced only if the user agrees */
      Object.keys(VAL).forEach(k => {
        if (!got[k]) return;
        hits++;
        const x = n.values[k] || {}, have = str(x.v).trim();
        if (have && have === got[k]) { if (x.src !== "manual" && x.src !== "corrected") n.values[k] = { v: got[k], src: "ocr", ocr: got[k] }; return; }
        if (have && (x.src === "manual" || x.src === "corrected" || !x.src) && !confirm("The photo reads " + VAL[k] + " " + got[k] + " but " + have + " is already entered. Replace " + have + " with " + got[k] + "?")) { kept.push(k + " " + have + " (photo read " + got[k] + ")"); return; }
        n.values[k] = { v: got[k], src: "ocr", ocr: got[k] };
      });
      if (got.duration && isSlm(t) && !str(n.duration).trim()) { n.duration = got.duration; n.durationSrc = "ocr"; }
      ocrMem.set(t.id, { state: hits ? "done" : "none" });
      note(t, "Values read from photo", (hits ? Object.keys(VAL).filter(k => got[k]).map(k => k + " " + got[k]).join(", ") : "nothing readable") + (kept.length ? "; kept the entered " + kept.join(", ") : ""));
    } catch (e) {
      const err = /offline/.test(e.message) ? "offline" : e.message;
      ocrMem.set(t.id, { state: "failed", error: err });
      note(t, "Photo reading not possible", err);
    }
    C().saveQuiet(); paint();
  }

  /* ----- photos with crop guide (A10–A12) ----- */
  function cropFlow(file) {
    return new Promise(res => {
      const url = URL.createObjectURL(file);
      const w = document.createElement("div"); w.className = "nz-modal"; w.id = "nzCrop";
      w.innerHTML = `<div class="nz-dialog"><p class="nz-q">Fit the meter screen inside the frame</p>
        <div class="nz-crop"><img id="nzCropImg" src="${url}" alt="photo"><div class="nz-guide"></div></div>
        <p class="help">Crop to the frame keeps only the screen (smaller, easier to read). Use whole photo keeps everything.</p>
        <div class="row" style="gap:8px;justify-content:flex-end;flex-wrap:wrap"><button type="button" class="btn ghost" id="nzCropCancel">Cancel</button><button type="button" class="btn mid" id="nzCropWhole">Use whole photo</button><button type="button" class="btn green" id="nzCropYes">Crop to frame</button></div></div>`;
      document.body.appendChild(w);
      const done = v => { w.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); res(v); };
      w.querySelector("#nzCropCancel").onclick = () => done(null);
      w.querySelector("#nzCropWhole").onclick = () => done({ file, cropped: false });
      w.querySelector("#nzCropYes").onclick = () => {
        const im = w.querySelector("#nzCropImg");
        const W = im.naturalWidth || 1, H = im.naturalHeight || 1, x = Math.round(W * 0.1), y = Math.round(H * 0.15);
        const cv = document.createElement("canvas"); cv.width = W - 2 * x; cv.height = H - 2 * y;
        cv.getContext("2d").drawImage(im, x, y, cv.width, cv.height, 0, 0, cv.width, cv.height);
        cv.toBlob(b => done({ file: b ? new File([b], "noise-screen.jpg", { type: "image/jpeg" }) : file, cropped: !!b }), "image/jpeg", 0.92);
      };
    });
  }
  async function takePhoto(t, which, file) {
    const r = await cropFlow(file); if (!r) return;
    const ph = C().photos;
    const ref = ph && ph.attach ? await ph.attach(r.file, t, which === "spectrum" ? "noiseSpectrum" : "noiseScreen") : "";
    const n = nz(t, true);
    if (which === "spectrum") { n.spectrumPhoto = ref; note(t, "Spectrum Table photo added", r.cropped ? "cropped to frame" : "whole photo"); }
    else { n.photo = ref; n.photoCropped = r.cropped; note(t, "Meter screen photo added", r.cropped ? "cropped to frame" : "whole photo"); }
    C().saveQuiet(); paint();
    if (which !== "spectrum") ocr(t, r.file);
  }
  async function photoBlob(which) {
    for (let i = 0; i < 8; i++) {
      const im = document.querySelector(`[data-nz-photo="${which}"] img`);
      if (im && im.src && !im.src.startsWith("data:image/gif")) { try { return await (await fetch(im.src)).blob(); } catch (e) { return null; } }
      try { await (C().photos && C().photos.hydrate && C().photos.hydrate()); } catch (e) {}
      await new Promise(r => setTimeout(r, 200));
    }
    return null;
  }
  async function saveToDevice(t, which) {
    const b = await photoBlob(which); if (!b) { alert("The photo is not on this device yet."); return; }
    const name = (evOf(t).code || "event") + "_" + dn(t).replace(/\s+/g, "") + "_" + which + ".jpg";
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    note(t, "Photo saved to device", name); C().saveQuiet();
  }
  async function share(t, which) {
    const b = await photoBlob(which); if (!b) { alert("The photo is not on this device yet."); return; }
    const f = new File([b], (evOf(t).code || "event") + "_" + which + ".jpg", { type: "image/jpeg" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: dn(t) }); note(t, "Photo shared", which); C().saveQuiet(); } catch (e) {} }
    else saveToDevice(t, which);
  }

  /* ----- panel ----- */
  const esc2 = v => esc(v == null ? "" : v);
  function inp(path, value, ph, extra) { return `<input data-nz="${path}" id="nz-${path.replace(/\W/g, "_")}" value="${esc2(value)}" placeholder="${esc2(ph || "")}" ${extra || ""}>`; }
  function photoBox(t, which, ref, label) {
    const ph = C().photos;
    return `<div class="nz-photo" data-nz-photo="${which}">${ref ? (ph && ph.imgTag ? ph.imgTag(ref, label) : "") + `<div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap"><button type="button" class="btn ghost" data-nz-save="${which}">Save to device</button><button type="button" class="btn ghost" data-nz-share="${which}">Share</button><label class="btn ghost">Retake<input type="file" accept="image/*" capture="environment" data-nz-take="${which}" hidden></label></div>`
      : `<label class="btn mid nz-take">${esc2(label)}<input type="file" accept="image/*" capture="environment" data-nz-take="${which}" hidden></label>`}</div>`;
  }
  function valueRow(t, k) {
    const n = nz(t), x = n.values[k] || {};
    const filled = String(x.v == null ? "" : x.v).trim() !== "";
    /* v48.19c: LAeq and LCpeak are both required before a noise sample can be stopped (LCpeak shown as required until the sample has ended) */
    const req = !filled && (k === "LAeq" || (k === "LCpeak" && !t.endAt));
    if (n.entry === "photo") {
      const shown = x.v ? esc2(x.v) : "—";
      return `<div class="nz-val" data-nz-row="${k}"><label>${VAL[k]}${req ? ' <span class="nz-req">required</span>' : ""}</label>
        <div class="row" style="gap:8px;align-items:center"><input id="nz${k}" value="${esc2(x.v || "")}" readonly class="nz-ro" placeholder="from photo">
        <button type="button" class="btn ghost" data-nz-fix="${k}">${x.v ? "Correct" : "Enter"}</button></div>
        ${x.src === "corrected" ? `<p class="help nz-orig">Photo read <b>${esc2(x.ocr || "nothing")}</b> → corrected to <b>${shown}</b> by ${esc2(x.by || "")}</p>` : x.src === "ocr" ? `<p class="help">Read from the photo.</p>` : ""}</div>`;
    }
    return `<div class="nz-val" data-nz-row="${k}"><label>${VAL[k]}${req ? ' <span class="nz-req">required</span>' : ""}</label><input data-nz="values.${k}" id="nz${k}" value="${esc2(x.v || "")}" inputmode="decimal" placeholder="e.g. ${k === "LAeq" ? "84.9" : k === "LCpeak" ? "103.8" : "90.9"}"></div>`;
  }
  function calCard(t) {
    const ev = evOf(t), day = dayOf(t), cs = calState(t), c = cs.c;
    const row = (which, label) => {
      const x = c[which] || {};
      /* v48.20 (John t849u, Ben's 24 Nov photos): a B&K Type 4448 dose badge shows "CALIBRATE ? OK 94.0 dB" then "CAL OK 94.0 dB".
       It shows the calibration level and CAL OK, never a separate measured reading. So for dose badges: calibrator level + a CAL OK tickbox;
       the meter reading box is only for a sound level meter (or a unit that does show a reading, kept as an optional box). */
    if (!isSlm(t)) {
      return `<div class="nz-cal-row"><strong>${label}</strong>
        <div class="nz-grid3"><div><label>Calibration level on screen (dB)</label><input data-nz-cal="${which}.ref" value="${esc2(x.ref || "")}" inputmode="decimal" placeholder="94.0"></div>
        <div><label class="check-row nz-calok"><input type="checkbox" data-nz-cal="${which}.calOk" ${x.calOk === "yes" ? "checked" : ""}> Dosimeter showed CAL OK</label></div>
        <div><label>Time</label><input value="${x.at ? esc2(new Date(x.at).toLocaleTimeString("en-AU", { timeZone: "Australia/Perth", hour: "2-digit", minute: "2-digit" }) + " AWST") : ""}" readonly placeholder="set when saved"></div></div>
        ${x.reading ? `<p class="help">Reading recorded earlier: ${esc2(x.reading)} dB</p>` : ""}
        ${x.by ? `<p class="help">${esc2(x.by)}</p>` : ""}</div>`;
    }
    return `<div class="nz-cal-row"><strong>${label}</strong>
        <div class="nz-grid3"><div><label>Calibrator level (dB)</label><input data-nz-cal="${which}.ref" value="${esc2(x.ref || "")}" inputmode="decimal" placeholder="94.0 / 114.0"></div>
        <div><label>Meter reading (dB)</label><input data-nz-cal="${which}.reading" value="${esc2(x.reading || "")}" inputmode="decimal" placeholder="e.g. 93.9"></div>
        <div><label>Time</label><input value="${x.at ? esc2(new Date(x.at).toLocaleTimeString("en-AU", { timeZone: "Australia/Perth", hour: "2-digit", minute: "2-digit" }) + " AWST") : ""}" readonly placeholder="set when saved"></div></div>
        ${x.by ? `<p class="help">${esc2(x.by)}${(which === "start" ? cs.startDev : cs.endDev) != null ? " · off by " + (which === "start" ? cs.startDev : cs.endDev) + " dB" : ""}</p>` : ""}</div>`;
    };
    const days = Object.keys(ev.noiseCal || {}).sort();
    return `<div class="card nz-card" id="nzCal"><h3 class="brand-type nz-h">Calibration · ${esc2(day)}</h3>
      <p class="help">Start and end of every day on this event (multi-day jobs: each day again). Calibrator: ${esc2(t.fieldCalibrator || "not set")}.</p>
      ${row("start", "Start of day")}${row("end", "End of day")}
      ${cs.drift != null ? `<p class="${Math.abs(cs.drift) > DRIFT_LIMIT ? "nz-bad" : "help"}">Drift over the day: ${cs.drift > 0 ? "+" : ""}${cs.drift} dB (limit ±${DRIFT_LIMIT} dB)</p>` : ""}
      ${days.length > 1 ? `<p class="help">Days on this event: ${days.map(d => esc2(d) + ((ev.noiseCal[d].start ? " start ✓" : " start ✗") + (ev.noiseCal[d].end ? " end ✓" : " end ✗"))).join(" · ")}</p>` : ""}</div>`;
  }
  function panelHtml(t) {
    const n = nz(t), stat = C().isStatic(t), slm = isSlm(t);
    /* v48: dose-badge UI hides the "Noise readings" heading, badge type, firmware, LCeq and spectrum prompt.
       Stored values (including those hidden fields) are left intact. */
    let h = `<div class="card nz-card" id="nzPanel">`;
    if (slm) h += `<h3 class="brand-type nz-h">Noise readings <span class="nz-ver">noise module v${NOISE_VERSION}</span></h3>`;
    else h += `<span class="nz-ver" hidden>noise module v${NOISE_VERSION}</span>`;
    if (stat && !n.v20) h += `<label>Measured with${n.method ? "" : ' <span class="nz-req">needs answer</span>'}</label><div class="filters">${[["slm", "Sound level meter (area / task)"], ["dose", "Dose badge at a location"]].map(([v, l]) => `<button type="button" class="chip ${n.method === v ? "on" : ""}" data-nz-method="${v}">${l}</button>`).join("")}</div>`;
    else if (stat) h += `<p class="help nz-with">Measured with: <b>${slm ? "Sound level meter (area / task)" : "Dose badge at a location"}</b>. To change it, change the Measurement type below.</p>`;
    else h += `<p class="help">Personal reading on a dose badge (serial above).</p>`;
    if (stat && !n.method) return h + "</div>";
    if (slm) {
      const task = n.scope === "task";
      h += `<label>Area or task?${n.v20 && !n.scope ? ' <span class="nz-req">needs answer</span>' : ""}</label><div class="filters">${[["area", "Area"], ["task", "Task"]].map(([v, l]) => `<button type="button" class="chip ${n.scope === v ? "on" : ""}" data-nz-kind="${v}">${l}</button>`).join("")}</div>`;
      if (task) h += `<label>What the worker is doing${n.v20 && !str(n.task).trim() ? ' <span class="nz-req">needs answer</span>' : ""}</label>${sugField("task", n.task, "e.g. operating a drill", "task")}`;
      h += `<div class="nz-grid2"><div><label>SLM reading number</label>${inp("slmNo", n.slmNo, "e.g. 12 (Meas012)", 'inputmode="numeric"')}</div><div><label>ENVSS reading number</label>${inp("envssNo", n.envssNo || (n.v20 ? "" : String(t.sampleNo || "")), "e.g. 1", 'inputmode="numeric"')}</div></div>
      <label>Noise description / source</label>${sugField("source", n.source, "e.g. Two extraction fans running", "source")}
      <label>Operating conditions / processes</label>${sugField("conditions", n.conditions, "e.g. Fans only, no noisy work", "conditions")}
      <label>Measurement position</label>${sugField("position", n.position, task ? "operator's ear" : "e.g. 1.5 m, left of machine", "position")}${task ? `<p class="help">Task readings: measure at the operator's ear unless you note otherwise.</p>` : ""}
      <label>Duration (mm:ss)</label>${inp("duration", n.duration, "e.g. 1:00")}${n.durationSrc === "ocr" ? '<p class="help">Read from the photo.</p>' : ""}`;
      if (!n.v20) h += `<div class="nz-grid2"><div><label>Microphone serial</label>${inp("micSerial", n.micSerial, "e.g. 4189 SN")}</div><div><label>SLM make / model</label>${sugField("slmModel", n.slmModel, "e.g. B&K 2250", "eqmodel")}</div></div>`;
    }
    if (slm || isNoiseEvent(evOf(t))) h += eqMeasurementHtml(t, slm);
    /* v48: badge type and firmware stay in t.noise if already stored; they are not shown for a dose badge */
    h += `<label>How are the values entered?${n.entry ? "" : ' <span class="nz-req">needs answer</span>'}</label><div class="filters">${[["photo", "From a photo of the screen"], ["manual", "Type them in"]].map(([v, l]) => `<button type="button" class="chip ${n.entry === v ? "on" : ""}" data-nz-entry="${v}">${l}</button>`).join("")}</div>
      <p class="help">Switching keeps the values already entered. A photo reading only replaces a value if you agree.</p>`;
    if (n.entry === "photo") {
      h += photoBox(t, "screen", n.photo, "Take photo of the meter screen");
      const os = ocrS(t);
      if (os.state === "reading") h += `<p class="help" id="nzOcrState">Reading the photo…</p>`;
      else if (os.state === "failed") h += `<p class="nz-warn" id="nzOcrState">${os.error === "offline" ? "Reading the photo needs a connection. The photo is saved; tap Read photo again when online, or Enter each value from the photo." : "The photo could not be read (" + esc2(os.error) + "). Enter each value from the photo."}</p>`;
      else if (os.state === "none") h += `<p class="nz-warn" id="nzOcrState">No values found on the photo. Retake it closer, or Enter each value from the photo.</p>`;
      if (n.photo && os.state !== "reading") h += `<button type="button" class="btn ghost" id="nzReadAgain">Read photo again</button>`;
    }
    if (n.entry) h += Object.keys(VAL).filter(k => slm || k !== "LCeq").map(k => valueRow(t, k)).join("");
    if (n.entry && slm) h += `<details class="nz-oct" ${OCTAVES.some(o => str(n.octave[o]).trim()) ? "open" : ""}><summary>Octave bands (optional, dB)</summary><div class="nz-grid9">${OCTAVES.map(o => `<div><label>${o === "1000" ? "1 kHz" : o === "2000" ? "2 kHz" : o === "4000" ? "4 kHz" : o === "8000" ? "8 kHz" : o + " Hz"}</label>${inp("octave." + o, n.octave[o], "", 'inputmode="decimal"')}</div>`).join("")}</div></details>`;
    const la = num(val(t, "LAeq")), pk = num(val(t, "LCpeak"));
    if (slm && ((pk != null && pk >= 140) || (la != null && la > 110))) h += `<div class="nz-prompt" id="nzSpectrum"><strong>Spectrum Table photo needed</strong><p class="help">${pk != null && pk >= 140 ? "LCpeak ≥ 140 dB(C). " : ""}${la != null && la > 110 ? "LAeq > 110 dB(A). " : ""}Photograph the meter's Spectrum Table.</p>${photoBox(t, "spectrum", n.spectrumPhoto, "Take Spectrum Table photo")}</div>`;
    if (stat && la != null && la >= 85) h += `<div class="nz-prompt" id="nzExtent"><strong>${n.scope === "task" ? "Task LAeq at or above 85 dB(A): extent and distance" : "Affected area (LAeq ≥ 85 dB(A))"}</strong><div class="nz-grid2"><div><label>Extent of affected area</label>${inp("extent", n.extent, "e.g. entire bay / around the fan")}</div><div><label>Distance (m)</label>${inp("extentDistance", n.extentDistance, "e.g. 2", 'inputmode="decimal"')}</div></div></div>`;
    if (slm) h += `<label>Additional comments</label><textarea data-nz="comments" id="nz-comments" rows="2" placeholder="Anything else about this reading">${esc2(n.comments || "")}</textarea>`;
    if (n.entry && stat) {
      const lc = num(val(t, "LCeq"));
      h += `<details class="nz-hpd" ${n.hpdAtt.length ? "open" : ""}><summary>HPD attenuation (optional)</summary><p class="help">Attenuated result = LCeq − expected attenuation (0019340 HPD Attenuation tab).</p>
        ${n.hpdAtt.map((r, i) => `<div class="nz-grid3"><div><label>HPD</label><input data-nz-hpd="${i}.name" value="${esc2(r.name)}" placeholder="e.g. 3M E-A-Rsoft SuperFit"></div><div><label>Expected attenuation (dB)</label><input data-nz-hpd="${i}.att" value="${esc2(r.att)}" inputmode="decimal"></div><div><label>Attenuated result</label><input readonly value="${lc != null && num(r.att) != null ? (lc - num(r.att)).toFixed(2) : lc != null ? lc.toFixed(2) : ""}"></div></div>`).join("")}
        <button type="button" class="btn ghost" id="nzAddHpd">Add HPD</button></details>`;
    }
    const fl = flags(t);
    h += `<div class="nz-checks" id="nzChecks">${fl.length ? `<strong>Checks</strong><ul>${fl.map(f => `<li class="nz-${f.sev}" data-flag="${f.k}">${esc2(f.text)}</li>`).join("")}</ul>
      <label>Field note about these checks</label><textarea data-nz="flagNote" id="nz-flagNote" rows="2" placeholder="What happened (kept with the sample)">${esc2(n.flagNote || "")}</textarea>` : `<p class="help nz-okline">No checks raised.</p>`}</div>`;
    return h + "</div>";
  }
  function paint() {
    const t = curTrain(); if (!t || !C().isNoise(t) || C().isBlank(t) || isSlm23(t)) return;   /* v48.23 readings have their own screen */
    const ss = document.querySelector("#app .startstop");
    const p = document.getElementById("nzPanel"), c = document.getElementById("nzCal");
    const active = document.activeElement && document.activeElement.dataset ? (document.activeElement.dataset.nz || document.activeElement.dataset.nzCal || "") : "";
    const caret = active && document.activeElement.selectionStart;
    const openD = new Set([...document.querySelectorAll("#nzPanel details[open]")].map(d => d.className));
    const ph = panelHtml(t), ch = calCard(t);
    if (p) p.outerHTML = ph; else if (ss) { const help = ss.nextElementSibling && ss.nextElementSibling.classList.contains("help") ? ss.nextElementSibling : ss; help.insertAdjacentHTML("afterend", ph); }
    if (c) c.outerHTML = ch; else if (ss) ss.insertAdjacentHTML("beforebegin", ch);
    document.querySelectorAll("#nzPanel details").forEach(d => { if (openD.has(d.className)) d.open = true; });
    if (active) { const e = document.querySelector(`[data-nz="${active}"],[data-nz-cal="${active}"]`); if (e) { e.focus(); try { e.setSelectionRange(caret, caret); } catch (x) {} } }
    try { C().photos && C().photos.hydrate && C().photos.hydrate(); } catch (e) {}
  }
  function splitPath(path) { const m = /^octave\.(\d+(?:\.\d+)?)$/.exec(path); return m ? ["octave", m[1]] : path.split("."); }
  function setPath(o, path, v) { const ps = splitPath(path); let a = o; for (let i = 0; i < ps.length - 1; i++) { a[ps[i]] = a[ps[i]] || {}; a = a[ps[i]]; } a[ps[ps.length - 1]] = v; }
  function getPath(o, path) { return splitPath(path).reduce((a, p) => (a == null ? a : a[p]), o); }
  let typingTimer = null;
  function onInput(e) {
    const el = e.target; if (!el || !el.dataset) return;
    const t = curTrain(); if (!t || !C().isNoise(t)) return;
    if (!el.dataset.nz && !el.dataset.nzCal && !el.dataset.nzHpd) return;   // not a noise field: leave the record alone
    const n = nz(t, true);
    if (el.dataset.nz) {
      const path = el.dataset.nz;
      if (path.startsWith("values.")) {
        const k = path.slice(7); n.values[k] = { v: el.value.trim(), src: "manual" };
        if (k === "LAeq") {
          const row = el.closest(".nz-val");
          const lab = row && row.querySelector("label");
          let badge = row && row.querySelector(".nz-req");
          if (el.value.trim()) { if (badge) badge.style.display = "none"; }
          else if (lab) {
            if (!badge) { badge = document.createElement("span"); badge.className = "nz-req"; badge.textContent = "required"; lab.appendChild(document.createTextNode(" ")); lab.appendChild(badge); }
            else badge.style.display = "";
          }
        }
      }
      else { setPath(n, path, el.value); if (path === "duration") n.durationSrc = "manual"; }
    } else if (el.dataset.nzCal) {
      const [which, key] = el.dataset.nzCal.split(".");
      const ev = evOf(t); const c = calDay(ev, dayOf(t)); c[which] = c[which] || {};
      const isBox = el.type === "checkbox";
      if (isBox && e.type !== "change") return;
      c[which][key] = isBox ? (el.checked ? "yes" : "") : el.value.trim();
      if (isBox && el.checked && !String(c[which].ref || "").trim()) c[which].ref = "94.0";   /* the 4448 calibrates at 94.0 dB */
      if (e.type === "change") {
        const now = new Date().toISOString();
        if (!c[which].at) { c[which].at = now; c[which].by = C().who(); c[which].login = login(); c[which].device = device(); c[which].gps = gpsText(gps); }
        else { c[which].editedAt = now; c[which].editedBy = C().who(); c[which].editLogin = login(); c[which].editDevice = device(); c[which].editGps = gpsText(gps); }
        note(t, (which === "start" ? "Start" : "End") + "-of-day calibration (" + dayOf(t) + ")", isBox ? (el.checked ? "dosimeter showed CAL OK at " + c[which].ref + " dB" : "CAL OK tick removed") : (key === "ref" ? "calibrator level " : "meter reading ") + el.value.trim() + " dB"); }
    } else if (el.dataset.nzHpd) {
      const [i, key] = el.dataset.nzHpd.split("."); n.hpdAtt[+i] = n.hpdAtt[+i] || {}; n.hpdAtt[+i][key] = el.value;
    } else return;
    clearTimeout(typingTimer);
    if (e.type === "change") { C().saveQuiet(); softPaint(); }
    else typingTimer = setTimeout(() => paintChecks(t), 300);   // saved on change / leaving the field, like the rest of the sample
  }
  /* repaint after a change, but never while a finger / mouse is down (a tap on a button must not land on a replaced node) */
  let pointerDown = false, pendingPaint = false;
  function softPaint() { if (pointerDown) pendingPaint = true; else paint(); }
  document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
  document.addEventListener("pointerup", () => { pointerDown = false; if (pendingPaint) { pendingPaint = false; setTimeout(paint, 0); } }, true);
  document.addEventListener("pointercancel", () => { pointerDown = false; if (pendingPaint) { pendingPaint = false; setTimeout(paint, 0); } }, true);
  function paintChecks(t) {
    const box = document.getElementById("nzChecks"); if (!box) return;
    const tp = document.createElement("template"); tp.innerHTML = panelHtml(t);
    const fresh = tp.content.getElementById("nzChecks");
    const ta = document.getElementById("nz-flagNote");
    if (fresh && !(ta && document.activeElement === ta)) box.replaceWith(fresh);
  }
  async function onClick(e) {
    const b = e.target.closest && e.target.closest("[data-nz-kind],[data-nz-method],[data-nz-entry],[data-nz-fix],[data-nz-save],[data-nz-share],#nzReadAgain,#nzAddHpd");
    if (!b) return;
    const t = curTrain(); if (!t || !C().isNoise(t)) return;
    const n = (b.dataset.nzSave || b.dataset.nzShare) ? nz(t) : nz(t, true);
    if (b.dataset.nzKind) {
      const to = b.dataset.nzKind; if (n.scope === to) return;
      note(t, "Area or task", to === "task" ? "Task" : "Area", "noise.scope", n.scope || "", to);
      n.scope = to; C().saveQuiet(); paint();
    } else if (b.dataset.nzMethod) { if (n.method !== b.dataset.nzMethod) { note(t, "Noise measured with", n.method ? (n.method === "slm" ? "SLM → dose badge" : "dose badge → SLM") : (b.dataset.nzMethod === "slm" ? "sound level meter" : "dose badge"), "noise.method", n.method, b.dataset.nzMethod); n.method = b.dataset.nzMethod; C().save(); } else paint(); }
    else if (b.dataset.nzEntry) {
      const to = b.dataset.nzEntry; if (n.entry === to) return;
      /* v48.23.6 (Marisabel 4 Dec, Minah 0019401): changing how the values are entered never clears them. Captured LAeq / LCpeak / LCeq are kept;
         a photo only replaces a value when it actually reads one, and a typed value only after the user agrees (see ocr()). */
      const had = Object.keys(VAL).filter(k => (n.values[k] || {}).v);
      note(t, "Values entered " + (to === "photo" ? "from a photo" : "by hand"), had.length ? "kept " + had.map(k => k + " " + n.values[k].v + " (" + (n.values[k].src || "") + ")").join(", ") : "", "noise.entry", n.entry || "", to);
      n.entry = to; ocrMem.delete(t.id);
      C().saveQuiet(); paint();
    } else if (b.dataset.nzFix) {
      const k = b.dataset.nzFix, x = n.values[k] || {};
      const v = prompt((x.v ? "Correct " : "Enter ") + VAL[k] + " as shown on the photo" + (x.v ? " (photo read " + x.v + ")" : ""), x.v || "");
      if (v == null) return;
      const nv = v.trim(); if (nv && !NUM.test(nv)) { alert("Enter a number like 84.9"); return; }
      const orig = x.src === "corrected" ? x.ocr : (x.src === "ocr" ? x.v : "");
      n.values[k] = { v: nv, src: "corrected", ocr: orig, by: C().who(), at: new Date().toISOString() };
      note(t, (orig ? "Corrected " : "Entered ") + VAL[k] + " from the photo", (orig || "(not read)") + " → " + nv + " (photo reading kept)", "noise." + k, orig, nv);
      C().saveQuiet(); paint();
    } else if (b.dataset.nzSave) saveToDevice(t, b.dataset.nzSave);
    else if (b.dataset.nzShare) share(t, b.dataset.nzShare);
    else if (b.id === "nzReadAgain") {
      const blob = await photoBlob("screen"); if (!blob) { alert("The photo is not on this device yet."); return; }
      ocr(t, new File([blob], "noise-screen.jpg", { type: "image/jpeg" }));
    } else if (b.id === "nzAddHpd") { n.hpdAtt.push({ name: "", att: "" }); C().saveQuiet(); paint(); }
  }
  function onFile(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.nzTake || !el.files || !el.files[0]) return;
    const t = curTrain(); if (!t) return;
    takePhoto(t, el.dataset.nzTake, el.files[0]);
  }

  /* v48.19c (John, 28 Nov 2026): "they should have to enter the results before stopping". LAeq and LCpeak must both be numbers before a noise sample
     (personal, SLM or static dose badge) can be stopped, by STOP or by typing a stop time. Guards apply going forward: a sample already stopped is not touched.
     Personal samples are also asked for hearing protection if it has not been answered (same hpdAsked / hpd record the sample screen uses). */
  function stopGaps(t) {
    const out = [];
    if (!t || !C().isNoise(t) || C().isBlank(t) || t.rejectAsked === "yes") return out;
    if (num(val(t, "LAeq")) == null) out.push("LAeq");
    if (num(val(t, "LCpeak")) == null) out.push("LCpeak");
    return out;
  }
  const needsHpdAtStop = t => !!t && C().isNoise(t) && !C().isBlank(t) && !C().isStatic(t) && !t.hpdAsked;
  function setStopValues(t, vals, hpd) {
    const n = nz(t, true), at = new Date().toISOString();
    Object.keys(vals || {}).forEach(k => {
      const v = String(vals[k] == null ? "" : vals[k]).trim().replace(",", ".");
      if (!v) return;
      const was = (n.values[k] || {}).v;
      n.values[k] = { v, src: "manual", at, via: "stop" };
      note(t, VAL[k] + " entered at STOP", (was ? was + " → " : "") + v + " dB", "noise.values." + k, was || "", v);
    });
    if (hpd && hpd.asked) {
      t.hpdAsked = hpd.asked;
      t.hpd = Object.assign({}, t.hpd || {}, { worn: hpd.asked });
      if (hpd.asked === "yes") Object.assign(t.hpd, { model: hpd.model || t.hpd.model || "", style: hpd.style || t.hpd.style || "", classRating: hpd.classRating || t.hpd.classRating || "" });
      note(t, "Hearing protection answered at STOP", hpd.asked, "hpdAsked", "", hpd.asked);
    }
    C().saveQuiet();
  }

  /* follow-up list: LAeq required (A3), method and entry chosen */
  function extraItems(t) {
    const out = []; if (!t || !C().isNoise(t) || C().isBlank(t) || t.rejectAsked === "yes" || isSlm23(t)) return out;
    const n = nz(t);
    if (C().isStatic(t)) out.push({ key: "nzMethod", label: "Noise: measured with (SLM or dose badge)", ok: !!n.method, sel: "#nzPanel" });
    if (n.v20 && n.method === "slm") {
      out.push({ key: "nzScope", label: "Noise: area or task", ok: !!n.scope, sel: "#nzPanel" });
      if (n.scope === "task") out.push({ key: "nzTask", label: "Noise: what the worker is doing", ok: !!str(n.task).trim(), sel: "#nz-task" });
    }
    out.push({ key: "nzEntry", label: "Noise: values from a photo or typed", ok: !!n.entry, sel: "#nzPanel" });
    out.push({ key: "nzLAeq", label: "LAeq dB(A)", ok: num(val(t, "LAeq")) != null, sel: "#nzLAeq" });
    return out;
  }

  /* ======================= v48.19 noise changes (Add measurement) ======================= */
  /* On a noise event (Podio Occ Noise / type noise) the Add sample screen becomes Add measurement and offers only the three noise types.
     Stored trainKind values do not change: noise_personal stays noise_personal, and noise_static carries t.noise.method
     ("slm" | "dose"). Only the wording is different on noise events; hygiene events and airborne samples are untouched. */
  const isNoiseEvent = ev => !!ev && (ev.podioEventKind === "noise" || ev.type === "noise");
  const curEvent = () => { try { return C().eventById(C().view().eventId); } catch (e) { return null; } };
  const NZ_TYPES = [
    ["noise_personal", "Noise · personal (dose badge)", "Dose badge worn by a person. HPD. No cassette."],
    ["noise_slm", "Noise · area / task (sound level meter)", "Sound level meter, at a place (area) or on a worker's task."],
    ["noise_staticdose", "Noise · static dose badge", "Dose badge left at a location."]
  ];
  function optionOf(t) {
    if (!t) return "";
    if (t.trainKind === "noise_personal") return "noise_personal";
    if (t.trainKind === "noise_static") { const m = nz(t).method; return m === "slm" ? "noise_slm" : m === "dose" ? "noise_staticdose" : "noise_static"; }
    return t.trainKind || "";
  }
  function nzKindName(t) {
    const o = optionOf(t); const x = NZ_TYPES.find(a => a[0] === o);
    return x ? x[1] : o === "noise_static" ? "Noise · static" : "";
  }
  /* v48.23: Add measurement -> SLM. With the SLM set up and today's pre-cal done, open a new reading; otherwise set the event to SLM and show the setup. */
  function slmAdd(eventId) {
    const c = C(), ev = c.eventById(eventId); if (!ev) return;
    if (ev.noiseMode !== "slm") { const was = ev.noiseMode || ""; ev.noiseMode = "slm"; evNote(ev, "Noise measured by", "Measurement by SLM", "noiseMode", was, "slm"); c.saveQuiet(); g.openEvent(eventId); return; }
    if (!meters(ev).some(m => calOk(mcal(ev, todayA(), m.id).pre))) { g.openEvent(eventId); return; }
    const t = slmNew(ev, null); if (t) g.openTrain(t.id);
  }
  function addMeasurement(eventId, which) {
    const c = C();
    if (which === "personal") { g.addTrain(eventId, "noise_personal"); return; }
    if (which === "slm") { slmAdd(eventId); return; }   /* v48.23: SLM readings use the SLM workflow */
    if (which === "slm-legacy") which = "slm";   /* the v48.19 single-sample SLM screen (no button; kept so its suite still covers existing samples) */
    const before = new Set((c.db().trains || []).map(x => x.id));
    g.addTrain(eventId, "noise_static");
    const t = (c.db().trains || []).find(x => !before.has(x.id) && x.eventId === eventId);
    if (!t) return;   // the person said no to the confirmation
    const n = nz(t, true); n.method = which === "slm" ? "slm" : "dose"; n.v20 = true;
    if (which === "slm") n.envssNo = String(nextEnvssNo(eventId, t));
    note(t, "Measurement type", which === "slm" ? "Noise · area / task (sound level meter)" : "Noise · static dose badge", "noise.method", "", n.method);
    c.saveQuiet(); c.render();
  }
  function nextEnvssNo(eventId, self) {
    let max = 0, cnt = 0;
    C().trainsOf(eventId).forEach(x => { if (x === self || !C().isNoise(x) || C().isBlank(x)) return; cnt++; const v = parseInt(str(nz(x).envssNo), 10); if (Number.isFinite(v) && v > max) max = v; });
    return Math.max(max, cnt) + 1;
  }
  function nzMixed(ev) {   /* NSEOC-ACA etc: noise plus airborne on one event */
    if (!ev) return false;
    let codes = [];
    try { if (typeof g.eventServiceCodes === "function") codes = [].concat(g.eventServiceCodes(ev) || []); } catch (e) {}
    const txt = [str(ev.code)].concat(codes.map(x => typeof x === "string" ? x : JSON.stringify(x))).join(" ").toUpperCase();
    return /(^|[^A-Z])ACA([^A-Z]|$)/.test(txt);
  }
  function pickHtml20() {
    const ev = curEvent(), id = C().view().eventId;
    return `<div class="wrap">
    <button class="btn ghost" onclick="openEvent('${id}')">← ${ev ? esc2(ev.code) : "Event"}</button>
    <h2 class="brand-type" style="color:var(--navy)">Add measurement</h2>
    ${[["personal", NZ_TYPES[0]], ["slm", NZ_TYPES[1]], ["dose", NZ_TYPES[2]]].map(([w, a]) => `<div class="card" style="cursor:pointer" data-nz-add="${w}" onclick="ENVSS_NOISE.addMeasurement('${id}','${w}')">
      <strong>${a[1]}</strong><div class="muted">${w === "slm" ? (ev && ev.noiseMode === "slm" ? "Next SLM reading (Area or Task), same as Add SLM measurement on the event." : "Sets up the sound level meter(s) and the daily pre-calibration check first.") : a[2]}</div>
    </div>`).join("")}
    ${nzMixed(ev) ? `<div class="card" style="cursor:pointer" id="nzFullPick" onclick="window.__nzFullPick=true;openPickType('${id}')"><strong>Airborne / other sample types</strong><div class="muted">Pumps, badges and blanks on this event (e.g. NSEOC-ACA: noise + airborne contaminants).</div></div>` : ""}
  </div>`;
  }

  /* ----- measurement wording: display only, on noise events ----- */
  function meas(s) {
    return s.replace(/\bNoise Sample\b/g, "Noise Measurement").replace(/\bSAMPLES\b/g, "MEASUREMENTS").replace(/\bSAMPLE\b/g, "MEASUREMENT")
      .replace(/\bSamples\b/g, "Measurements").replace(/\bSample\b/g, "Measurement").replace(/\bsamples\b/g, "measurements").replace(/\bsample\b/g, "measurement");
  }
  function wordingScope() {
    const v = C().view(); if (!v) return "";
    if (v.page === "event" || v.page === "pickType") return isNoiseEvent(C().eventById(v.eventId)) ? "event" : "";
    if (v.page === "train") { const t = curTrain(); return t && C().isNoise(t) && !C().isBlank(t) && isNoiseEvent(evOf(t)) ? "train" : ""; }
    return "";
  }
  function wording() {
    const scope = wordingScope(); if (!scope) return;
    const app = document.getElementById("app"); if (!app) return;
    const tw = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
    const todo = []; let nd;
    while ((nd = tw.nextNode())) {
      if (!/sample|Noise trains can switch/i.test(nd.nodeValue)) continue;
      const p = nd.parentElement; if (!p || /^(SCRIPT|STYLE|TEXTAREA|INPUT)$/.test(p.tagName)) continue;
      const row = p.closest(".train[onclick]");
      if (row) {
        const m = /openTrain\('([^']+)'\)/.exec(row.getAttribute("onclick") || "");
        const t = m && C().db().trains.find(x => x.id === m[1]);
        if (!t || !C().isNoise(t) || C().isBlank(t)) continue;
      }
      todo.push(nd);
    }
    todo.forEach(x => { const s = x.nodeValue.replace("Noise trains can switch personal ↔ static only.", "Noise measurements can switch between personal, area / task and static dose badge.").replace("Sample train type", "Measurement type"); x.nodeValue = meas(s); });
    /* previous / next arrows (outside #app on wide screens, a bar on phones): only the "Noise Sample N" labels change */
    document.querySelectorAll(".v484-side, #v484Nav").forEach(box => {
      const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); let x;
      while ((x = w.nextNode())) if (/Noise Sample/.test(x.nodeValue)) x.nodeValue = x.nodeValue.replace(/Noise Sample/g, "Noise Measurement");
      box.querySelectorAll("[aria-label]").forEach(b => { b.setAttribute("aria-label", b.getAttribute("aria-label").replace(/sample$/, "measurement")); });
    });
    /* the bottom bar and the + button */
    const fab = document.querySelector(".fab");
    if (fab && /Add sample/i.test(fab.textContent)) fab.innerHTML = "<b>+</b>Add measurement";
    const ns = document.querySelector('nav.bnav [data-go="add"] span'); if (ns && /^sample$/i.test(ns.textContent.trim())) ns.textContent = "Measure";
  }

  /* ----- drop-downs built from values already used (this event first, then earlier events) ----- */
  function usedValues(kind, t, typ) {
    const evId = t && t.eventId, tally = new Map();
    const add = (v, w) => { v = str(v).trim(); if (!v) return; const k = v.toLowerCase(); const o = tally.get(k) || { v, c: 0, w: 0 }; o.c++; o.w += w; tally.set(k, o); };
    const trains = C().db().trains || [];
    const evEq = ev => (Array.isArray(ev && ev.noiseEquip) ? ev.noiseEquip : []);
    if (kind === "eqmodel") {
      typ = typ || "";
      (C().db().events || []).forEach(ev => evEq(ev).forEach(it => { if (!typ || it.type === typ) add(it.model, ev.id === evId ? 1000 : 0); }));
      trains.forEach(x => { const o = x.noise; if (!o) return; if (typ === "slm") add(o.slmModel, 0); });
    } else if (kind === "calserial") {   /* v48.23: acoustic calibrators already used */
      (C().db().events || []).forEach(ev => { evEq(ev).forEach(it => { if (it.type === "cal") add(it.serial, ev.id === evId ? 1000 : 0); }); if (ev.fieldCalibrator) add(ev.fieldCalibrator, ev.id === evId ? 1000 : 0); });
      trains.forEach(x => { if (C().isNoise(x) && x.fieldCalibrator) add(x.fieldCalibrator, x.eventId === evId ? 500 : 0); });
    } else {
      trains.forEach(x => { if (!C().isNoise(x) || C().isBlank(x) || !x.noise) return; add(x.noise[kind], x.eventId === evId ? 1000 : 0); });
    }
    const list = [...tally.values()].sort((a, b) => (b.w - a.w) || (b.c - a.c) || a.v.localeCompare(b.v)).map(o => o.v);
    if (kind === "position" && t && nz(t).scope === "task") { const i = list.findIndex(v => /^operator'?s ear$/i.test(v)); if (i >= 0) list.splice(i, 1); list.unshift("Operator's ear"); }
    return list;
  }
  function sugBox(el) { const c = el.closest(".combo"); return c && c.querySelector(".suggest"); }
  function showSug(el) {
    const box = sugBox(el); if (!box) return;
    const t = curTrain();
    const kind = el.dataset.nzSug;
    let list;
    if (kind === "eqmodel") { const f = el.closest("[data-nz-eqform],[data-nz-eqrow]"); const ty = f ? ((f.querySelector("[data-nz-eqf=type]") || {}).value || f.dataset.nzEqtype) : el.dataset.nzEqtype; list = usedValues("eqmodel", t || { eventId: C().view().eventId }, ty || ""); }
    else if (kind === "calserial") list = usedValues("calserial", { eventId: C().view().eventId });
    else if (t) list = usedValues(kind, t); else list = [];
    const q = el.value.trim().toLowerCase();
    list = list.filter(v => !q || (v.toLowerCase().includes(q) && v.toLowerCase() !== q)).slice(0, 30);
    if (!list.length) { box.classList.remove("on"); box.innerHTML = ""; return; }
    box.innerHTML = list.map(v => `<div data-v="${esc2(v)}">${esc2(v)}</div>`).join(""); box.classList.add("on");
  }
  function hideSugs() { document.querySelectorAll(".combo .suggest.on").forEach(b => b.classList.remove("on")); }
  function sugField(path, value, ph, kind, extra) {
    return `<div class="combo nz-combo"><input data-nz="${path}" data-nz-sug="${kind}" id="nz-${path.replace(/\W/g, "_")}" value="${esc2(value)}" placeholder="${esc2(ph || "")}" autocomplete="off" ${extra || ""}><div class="suggest"></div></div>`;
  }

  /* ----- Equipment Used (once per event) ----- */
  const EQ_TYPES = [["mic", "Microphone"], ["slm", "Type 1 Sound Level Meter"], ["cal", "Sound Calibrator"]];
  const eqName = k => (EQ_TYPES.find(a => a[0] === k) || [])[1] || k;
  const eqItems = ev => (Array.isArray(ev && ev.noiseEquip) ? ev.noiseEquip.filter(x => x && x.id) : []);
  const eqText = it => [it.model, it.serial ? "SN " + it.serial : ""].filter(Boolean).join(" · ") || "(no details)";
  const MIRROR = { mic: ["micSerial", "micModel"], slm: ["slmModel"], cal: [] };
  function mirrorPick(t, type, it) {
    const n = nz(t, true); n.equip = n.equip || {}; n.equip[type] = it ? it.id : "";
    if (!it) return;
    if (type === "mic") { n.micSerial = it.serial || ""; n.micModel = it.model || ""; }
    else if (type === "slm") { t.dosimeterSerial = it.serial || ""; n.slmModel = it.model || ""; const e = document.getElementById("dosimeter"); if (e) e.value = t.dosimeterSerial; }
    else if (type === "cal") { t.fieldCalibrator = it.serial || ""; const e = document.getElementById("fieldCal"); if (e) e.value = t.fieldCalibrator; }
  }
  function pickedItem(t, type) {
    const ev = evOf(t), n = nz(t); const id = n.equip && n.equip[type];
    return id ? eqItems(ev).find(x => x.id === id) || null : null;
  }
  function eqSelect(t, type) {
    const ev = evOf(t), items = eqItems(ev).filter(x => x.type === type), cur = pickedItem(t, type);
    const n = nz(t);
    const legacy = type === "mic" ? n.micSerial : type === "slm" ? t.dosimeterSerial : t.fieldCalibrator;
    let opts = `<option value="">${items.length ? "— choose —" : "— none entered for this event —"}</option>` + items.map(x => `<option value="${esc2(x.id)}" ${cur && cur.id === x.id ? "selected" : ""}>${esc2(eqText(x))}</option>`).join("");
    if (!cur && str(legacy).trim()) opts += `<option value="__legacy" selected>${esc2(str(legacy))} (this measurement only)</option>`;
    return `<div><label>${eqName(type)}</label><select data-nz-eqpick="${type}" id="nz-eq-${type}">${opts}</select></div>`;
  }
  /* what is typed in an Add equipment form is kept in memory, so a screen refresh in the middle of typing does not lose it */
  const eqDraft = { e: {}, m: {} };
  function eqFormHtml(ctx, defType) {
    const d = eqDraft[ctx] || {}, ty = d.type || defType;
    return `<div class="nz-eqform" data-nz-eqform="${ctx}">
      <div class="nz-grid3"><div><label>Type</label><select data-nz-eqf="type">${EQ_TYPES.map(([k, l]) => `<option value="${k}" ${k === ty ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div><label>Make / model</label><div class="combo nz-combo"><input data-nz-eqf="model" data-nz-sug="eqmodel" autocomplete="off" placeholder="e.g. B&amp;K 2250" value="${esc2(d.model || "")}"><div class="suggest"></div></div></div>
      <div><label>Serial</label><input data-nz-eqf="serial" autocomplete="off" placeholder="e.g. 3005012" value="${esc2(d.serial || "")}"></div></div>
      <button type="button" class="btn mid" data-nz-eqadd="${ctx}">Add equipment</button></div>`;
  }
  function eqKeepDraft(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.nzEqf) return;
    const f = el.closest("[data-nz-eqform]"); if (!f) return;
    (eqDraft[f.dataset.nzEqform] = eqDraft[f.dataset.nzEqform] || {})[el.dataset.nzEqf] = el.value;
  }
  function eqMeasurementHtml(t, slm) {
    const types = slm ? ["slm", "mic", "cal"] : ["cal"];
    return `<div class="nz-equip" id="nzEquipPick"><label class="nz-sub">Equipment used</label><div class="nz-grid3">${types.map(k => eqSelect(t, k)).join("")}</div>
      <details class="nz-eqadd"><summary>Add equipment to this event</summary><p class="help">Entered once for the whole event, then picked here for each measurement.</p>${eqFormHtml("m", types[0])}</details></div>`;
  }
  let eqOpenState = false;
  function eqCardHtml(ev, keepOpen) {
    const items = eqItems(ev);
    const rows = items.map(it => `<div class="nz-eqrow" data-nz-eqrow="${esc2(it.id)}" data-nz-eqtype="${it.type}"><strong>${eqName(it.type)}</strong>
      <div class="nz-grid2"><div><label>Make / model</label><div class="combo nz-combo"><input data-nz-eqedit="${esc2(it.id)}.model" data-nz-sug="eqmodel" autocomplete="off" value="${esc2(it.model)}"><div class="suggest"></div></div></div>
      <div><label>Serial</label><input data-nz-eqedit="${esc2(it.id)}.serial" autocomplete="off" value="${esc2(it.serial)}"></div></div>
      <button type="button" class="btn ghost" data-nz-eqdel="${esc2(it.id)}">Remove</button></div>`).join("");
    return `<div class="card nz-card" id="nzEquip"><h3 class="brand-type nz-h">Equipment used</h3>
      <p class="help">Enter each item once for this event: microphone, Type 1 sound level meter and sound calibrator. Each measurement then picks from this list.</p>
      ${rows || '<p class="help">No equipment entered yet.</p>'}
      <details class="nz-eqadd" ${items.length && !keepOpen && !eqOpenState ? "" : "open"}><summary>Add equipment</summary>${eqFormHtml("e", "slm")}</details></div>`;
  }
  function paintEvent() {
    const v = C().view(); if (!v || v.page !== "event") return;
    const ev = C().eventById(v.eventId); if (!isNoiseEvent(ev)) return;
    if (slmEventPaint(ev)) return;   /* v48.23: SLM mode replaces the Equipment used card; no mode chosen yet shows the choice */
    if (!ev.noiseMode && !eqItems(ev).length && !C().trainsOf(ev.id).some(x => C().isNoise(x))) return;   /* an event already in use keeps its Equipment used card under the choice */
    const old = document.getElementById("nzEquip");
    const html = eqCardHtml(ev, !!(old && old.querySelector("details.nz-eqadd[open]")));
    if (old) { old.outerHTML = html; return; }
    const btn = document.getElementById("btnAddSampleTop"); const row = btn && (btn.closest(".row") || btn.parentElement);
    if (row) row.insertAdjacentHTML("afterend", html);
  }
  function eqChange(e) {
    const el = e.target; if (!el || !el.dataset) return false;
    if (el.dataset.nzEqpick) {
      const t = curTrain(); if (!t || !C().isNoise(t)) return true;
      const type = el.dataset.nzEqpick, id = el.value;
      if (id === "__legacy") return true;
      const it = id ? eqItems(evOf(t)).find(x => x.id === id) : null;
      const before = (nz(t).equip || {})[type] || "";
      mirrorPick(t, type, it);
      if (id !== before) note(t, "Equipment picked", eqName(type) + ": " + (it ? eqText(it) : "none"), "noise.equip." + type, before, id);
      C().saveQuiet(); softPaint(); return true;
    }
    if (el.dataset.nzEqedit) {
      const [id, key] = el.dataset.nzEqedit.split("."); const v = C().view();
      const ev = C().eventById(v.eventId); const it = eqItems(ev).find(x => x.id === id); if (!it) return true;
      const val2 = el.value.trim(); if (it[key] === val2) return true;
      const old = it[key]; it[key] = val2;
      (C().trainsOf(ev.id) || []).forEach(x => { if (!C().isNoise(x)) return; const n = nz(x); if (n.equip && n.equip[it.type] === id) { mirrorPick(x, it.type, it); note(x, "Equipment details changed on the event", eqName(it.type) + " " + key + ": " + old + " → " + val2, "noise.equip." + it.type + "." + key, old, val2); } });
      C().saveQuiet(); return true;
    }
    return !!(el.dataset.nzEqf);
  }
  function eqClick(e) {
    const b = e.target.closest && e.target.closest("[data-nz-eqadd],[data-nz-eqdel]"); if (!b) return false;
    const v = C().view();
    if (b.dataset.nzEqdel) {
      const ev = C().eventById(v.eventId); if (!ev || !Array.isArray(ev.noiseEquip)) return true;
      const it = ev.noiseEquip.find(x => x.id === b.dataset.nzEqdel); if (!it) return true;
      if (!confirm("Remove " + eqName(it.type) + " " + eqText(it) + " from this event? Measurements that already used it keep what they recorded.")) return true;
      ev.noiseEquip = ev.noiseEquip.filter(x => x.id !== it.id);
      (C().trainsOf(ev.id) || []).forEach(x => { const n = x.noise; if (n && n.equip && n.equip[it.type] === it.id) { n.equip[it.type] = ""; note(x, "Equipment removed from the event", eqName(it.type) + " " + eqText(it) + " (this measurement keeps its recorded value)"); } });
      C().saveQuiet(); paintEvent(); return true;
    }
    const f = b.closest("[data-nz-eqform]"); const ctx = f.dataset.nzEqform;
    const q = k => (f.querySelector(`[data-nz-eqf=${k}]`) || {}).value || "";
    const type = q("type"), model = q("model").trim(), serial = q("serial").trim();
    if (!model && !serial) { alert("Enter the make / model or the serial."); return true; }
    const t = ctx === "m" ? curTrain() : null;
    const ev = ctx === "m" ? (t && evOf(t)) : C().eventById(v.eventId); if (!ev) return true;
    ev.noiseEquip = Array.isArray(ev.noiseEquip) ? ev.noiseEquip : [];
    let it = ev.noiseEquip.find(x => x.type === type && str(x.model).trim().toLowerCase() === model.toLowerCase() && str(x.serial).trim().toLowerCase() === serial.toLowerCase());
    if (!it) { it = { id: "eq" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type, model, serial }; ev.noiseEquip.push(it); }
    if (t) { mirrorPick(t, type, it); note(t, "Equipment picked", eqName(type) + ": " + eqText(it), "noise.equip." + type, "", it.id); }
    eqDraft[ctx] = {};
    C().saveQuiet(); if (t) paint(); else paintEvent();
    return true;
  }


  /* ---- v48.23 SLM photo reader: pure text functions (also used by the tests) ---- */
  /* words [{t,x0,y0,x1,y1}] -> text lines, rebuilt by row (Vision returns a two-column screen label-column first) */
  function linesFromWords(words) {
    const ws = (words || []).filter(w => w && String(w.t || "").trim()).map(w => ({ t: String(w.t), x0: +w.x0, x1: +w.x1, y0: +w.y0, y1: +w.y1, yc: (+w.y0 + +w.y1) / 2, h: Math.max(1, +w.y1 - +w.y0) }));
    if (!ws.length) return "";
    const hs = ws.map(w => w.h).sort((a, b) => a - b), mh = hs[Math.floor(hs.length / 2)];
    ws.sort((a, b) => a.yc - b.yc);
    const rows = [];
    ws.forEach(w => {
      const r = rows.find(r => Math.abs(r.yc - w.yc) <= Math.max(mh, Math.min(w.h, r.h)) * 0.55);
      if (r) { r.w.push(w); r.yc = (r.yc * (r.w.length - 1) + w.yc) / r.w.length; r.h = Math.max(r.h, w.h); }
      else rows.push({ yc: w.yc, h: w.h, w: [w] });
    });
    rows.sort((a, b) => a.yc - b.yc);
    return rows.map(r => { r.w.sort((a, b) => a.x0 - b.x0); let s = "", px = null; r.w.forEach(w => { if (px != null) s += (w.x0 - px > mh * 1.2 ? "   " : " "); s += w.t; px = w.x1; }); return s; }).join("\n");
  }
  /* common OCR slips on a B&K screen: d8 / dB / db, O for 0 inside numbers, comma decimals */
  function slmNorm(text) {
    return String(text || "").replace(/\r/g, "").replace(/[|]/g, " ")
      .replace(/\b[dD][B8bS]\b/g, "dB").replace(/(\d)\s*[dD][B8b]\b/g, "$1 dB")
      .replace(/(\d)[oO](?=[\d.,])/g, "$10").replace(/(?<=[\d.,])[oO](\d)/g, "0$1")
      .replace(/(\d),(\d)/g, "$1.$2");
  }
  const SLM_NUM = "(\\d{2,3}\\.\\d)";
  /* DD-MM-YYYY hh:mm:ss (B&K 2250 / 2270 Start Time, Stop Time) -> { date: YYYY-MM-DD, time: HH:MM:SS } */
  function slmDateTime(s) {
    const m = /(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})\D{1,4}(\d{1,2})\s*[:.]\s*(\d{2})\s*[:.]\s*(\d{2})/.exec(s || "");
    if (!m) return null;
    const d = +m[1], mo = +m[2], y = +m[3], h = +m[4], mi = +m[5], se = +m[6];
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 2000 || y > 2100 || h > 23 || mi > 59 || se > 59) return null;
    const p = n => String(n).padStart(2, "0");
    return { date: y + "-" + p(mo) + "-" + p(d), time: p(h) + ":" + p(mi) + ":" + p(se) };
  }
  /* Broadband screen -> { LAeq, LCpeak, LCeq, LAmax, LA90, LA10, start:{date,time}, stop:{date,time}, elapsed, overload, recordId } */
  function parseSlmScreen(text) {
    const lines = slmNorm(text).split("\n").map(s => s.trim()).filter(Boolean);
    const out = {};
    const numAfter = (i, re) => {
      const m = re.exec(lines[i]); if (!m) return "";
      const rest = lines[i].slice(m.index + m[0].length);
      let n = new RegExp("^[^0-9\\n]{0,14}" + SLM_NUM).exec(rest.replace(/(\d),(\d)/g, "$1.$2"));
      if (n) return n[1];
      /* label alone on its line: value on the next line that has no label of its own */
      const nx = lines[i + 1] || "";
      n = new RegExp("^\\s*" + SLM_NUM + "\\s*dB").exec(nx);
      return n ? n[1] : "";
    };
    const LBL = [
      ["LAeq", /\bL\s*A\s*[ecg][qgo9](?![\s,]*8\s*h)\b/i],
      ["LCpeak", /\bL\s*C\s*p\s*[eao]?\s*[ae]?\s*k\b/i],
      ["LCeq", /\bL\s*C\s*[ec][qgno9]\b/i],
      ["LAmax", /\bL\s*A\s*[FS]?\s*max\b/i],
      ["LA90", /\bL\s*A\s*[FS]?\s*90(?:[.,]0)?\b(?!\s*dB)/i],
      ["LA10", /\bL\s*A\s*[FS]?\s*10(?:[.,]0)?\b(?!\s*dB)/i]
    ];
    lines.forEach((ln, i) => {
      if (/L\s*A\s*F\s*\(?\s*SPL/i.test(ln)) return;   /* instantaneous level, not a result */
      LBL.forEach(([k, re]) => { if (!out[k] && re.test(ln)) { const v = numAfter(i, re); if (v && +v >= 20 && +v <= 200) out[k] = v; } });
      if (!out.start && /St\s*a\s*r\s*t/i.test(ln)) { const d = slmDateTime(ln) || (slmDateTime(lines[i + 1]) && !/St\s*o\s*p/i.test(lines[i + 1]) ? slmDateTime(lines[i + 1]) : null); if (d) out.start = d; }
      if (!out.stop && /St\s*o\s*p/i.test(ln)) { const d = slmDateTime(ln) || (slmDateTime(lines[i + 1]) && !/St\s*a\s*r\s*t/i.test(lines[i + 1]) ? slmDateTime(lines[i + 1]) : null); if (d) out.stop = d; }
      if (out.overload == null && /Over\s*l\s*o\s*a\s*d/i.test(ln)) { const m = /Over\s*l\s*o\s*a\s*d[^0-9]{0,10}(\d{1,3}(?:\.\d)?)\s*%?/i.exec(ln); if (m) out.overload = m[1]; }
      /* v48.23.14: "Overldar 0.0%" (letters lost) still counts when a % follows */
      if (out.overload == null && /Over\s*l/i.test(ln)) { const m = /Over\s*l[A-Za-z]{0,5}[^0-9]{0,6}(\d{1,3}(?:\.\d)?)\s*%/i.exec(ln); if (m) out.overload = m[1]; }
      if (!out.recordId) {
        const m = /(?:Internal\s*Disk|Memory\s*Card|SD\s*Card|Disk|Card)\s*[\\\/|:]?\s*([A-Za-z0-9_-]{3,})(?:\s+([0-9OoDQIlL]{3})\b)?/i.exec(ln);
        if (m) out.recordId = m[1] + (m[2] ? " " + m[2].replace(/[OoDQ]/g, "0").replace(/[IlL]/g, "1") : "");
        /* v48.23.14: "Internal Disk" is often misread ("Errol Dick"); the B&K project name YYMMDD NNN in the top third still counts */
        if (out.recordId && !/^\d{6} \d{3}$/.test(out.recordId)) { const k = /\b(\d{6})\s*(\d{3})\b/.exec(ln); if (k) out.recordId = k[1] + " " + k[2]; }
        if (!out.recordId && i < lines.length * 0.4) { const k = /(?:^|[\\\/\s])(\d{6})\s+(\d{3})(?!\d)/.exec(ln); if (k && +k[1].slice(2, 4) >= 1 && +k[1].slice(2, 4) <= 12) out.recordId = k[1] + " " + k[2]; }
      }
    });
    /* elapsed time: the first hh:mm:ss not on a date line and not the status-bar clock (which is the last line with a time) */
    const timeLines = lines.map((ln, i) => ({ ln, i })).filter(x => /\b\d{1,2}:\d{2}:\d{2}\b/.test(x.ln) && !slmDateTime(x.ln));
    const clock = timeLines.length > 1 ? timeLines[timeLines.length - 1].i : -1;
    const el = timeLines.find(x => x.i !== clock && (x.i < lines.length * 0.6 || /Elapsed|Duration/i.test(x.ln)));
    if (el) out.elapsed = /\b(\d{1,2}:\d{2}:\d{2})\b/.exec(el.ln)[1].replace(/^(\d):/, "0$1:");
    /* v48.23.14: B&K 2250 Broadband tab layout is fixed: under the big LAeq come LAF(SPL), LCeq, LCpeak, each "NN.N dB" at the
       right. When the small labels are lost but three values are read in order under LAeq, they are taken by position
       (LAF(SPL) is never a result); flagged posGuess so the screen asks the user to check them against the photo. */
    {
      const li = lines.findIndex(l => LBL[0][1].test(l));
      if (li >= 0 && (!out.LCeq || !out.LCpeak)) {
        const vals = [];
        let splSeen = false;
        for (let i = li + 1; i < lines.length && vals.length < 3; i++) {
          if (/Spec|Broad|XXL/i.test(lines[i])) break;
          if (/S\s*P\s*L/i.test(lines[i])) { splSeen = true; continue; }   /* LAF(SPL) is the live level, never a result */
          const m = /(\d{2,3}[.,]\d)\s*(?:d|c|4[58]|g|\b)/.exec(lines[i].replace(/,/g, "."));
          if (m && +m[1] >= 20 && +m[1] <= 200) vals.push(m[1].replace(",", "."));
        }
        out.posKeys = [];
        if (splSeen && vals.length === 2 && Math.abs(+vals[0] - +vals[1]) >= 5) {   /* SPL row skipped: the two left are LCeq and LCpeak, LCpeak is the higher */
          const lo = Math.min(+vals[0], +vals[1]) === +vals[0] ? vals[0] : vals[1], hi = lo === vals[0] ? vals[1] : vals[0];
          if (!out.LCeq) { out.LCeq = lo; out.posKeys.push("LCeq"); } if (!out.LCpeak) { out.LCpeak = hi; out.posKeys.push("LCpeak"); }
        } else if (!splSeen && vals.length === 3 && +vals[2] >= +vals[1]) { if (!out.LCeq) { out.LCeq = vals[1]; out.posKeys.push("LCeq"); } if (!out.LCpeak) { out.LCpeak = vals[2]; out.posKeys.push("LCpeak"); } }
        out.posGuess = out.posKeys.length > 0;
      }
    }
    /* v48.23.14 plausibility (Austal bench): LCeq sits within 20 dB of LAeq and LCpeak is above both; a value outside that is a misread, left blank */
    { const la = +out.LAeq;
      if (out.LAeq && out.LCeq && Math.abs(+out.LCeq - la) > 20) delete out.LCeq;
      if (out.LAeq && out.LCpeak && (+out.LCpeak < la || +out.LCpeak - la > 60)) delete out.LCpeak;
      if (out.LCeq && out.LCpeak && +out.LCpeak < +out.LCeq + 3) delete out.LCpeak; }   /* peak is always well above the C-weighted average */
    if (!out.LAeq) {   /* the big LAeq can lose its label: take a lone "NN.N dB" line above LCpeak */
      const pi = lines.findIndex(l => LBL[1][1].test(l));
      for (let i = pi - 1; i >= 0 && pi > 0 && i >= pi - 2; i--) { const m = new RegExp("^[^A-Za-z0-9]{0,3}" + SLM_NUM + "\\s*dB\\s*$").exec(lines[i]); if (m) { out.LAeq = m[1]; out.LAeqGuess = true; break; } }
    }
    return out;
  }
  /* Spectrum Table screen -> { bands: { "16": "56.2", ..., "16000": "25.5" }, n } (LZeq: the last level on each row) */
  const SLM_BANDS = ["16", "31.5", "63", "125", "250", "500", "1000", "2000", "4000", "8000", "16000"];
  function parseSlmSpectrum(text) {
    const bands = {};
    slmNorm(text).split("\n").forEach(raw => {
      const ln = raw.replace(/\b[Bb]\s*(?=k\s*H)/, "8").replace(/(^|\s)S(?=([\d.]{1,4})\s*[kK]?\s*[Hh])/, (x, sp, d) => sp + (["3", "5"].find(c => SLM_BANDS.includes(String(parseFloat(c + d) === 315 ? 31.5 : parseFloat(c + d)))) || "3"))
        .replace(/(\d)\s*[kK]\s*[Hh]\s*[zZe2]/g, "$1 kHz").replace(/(\d)\s*[Hh]\s*[zZe2]\b/g, "$1 Hz");
      const m = /(?:^|[^\d.])(\d{1,3}(?:\.\d)?)\s*(k)?Hz\b(.*)$/i.exec(ln); if (!m) return;
      let f = parseFloat(m[1]) * (m[2] ? 1000 : 1);
      if (f === 315) f = 31.5;   /* the dot is often lost */
      /* nearest octave band within 5 % (e.g. "120 Hz" read for 125 Hz) */
      const key = SLM_BANDS.find(b => Math.abs(+b - f) <= +b * 0.05);
      if (!key) return;
      const vals = (m[3].match(/\d{1,3}\.\d/g) || []).filter(v => +v >= -10 && +v <= 200);
      if (vals.length && !bands[key]) bands[key] = vals[vals.length - 1];
    });
    return { bands, n: Object.keys(bands).length };
  }

  /* ======================= v48.23 SLM workflow (John t918u, 30 Nov 2026 AWST) =======================
     Event level on a noise event: first "Measurement by SLM" or "Dose badge" (ev.noiseMode). Dose badge keeps the existing flow.
     SLM: each sound level meter is entered once for the event (make / model, serial, lab calibration date; always Type 1, stored without asking; stored in
     ev.noiseEquip as type "slm", so older code and reports still see it), then a daily pre-calibration check per meter
     (ev.noiseCal[day].meters[slmId].pre / .post, stamped with who / login / device / GPS; a later edit keeps the original stamp
     and adds edited*), then one "Add SLM measurement" button. A reading is a noise_static sample (t.noise.slm23 = true) with only
     Area / Task, SLM used, date, start, stop, duration, LAeq, LCpeak, LCeq, optional LAmax / LA90 / LA10, overload, SLM record ID,
     noise description / source and an optional spectrum photo (octave-band LZeq 16 Hz to 16 kHz). No shift, no shift date
     question (shiftDate follows the measured date), no static location, no START / STOP, no fault / equipment damage / comments.
     "Save & next" opens the next reading with the same SLM and Area / Task, the camera ready and the number one higher.
     Existing noise samples (v47 / v48.19 SLM, dose badges) keep their screens. Nothing is deleted. */
  const isSlm23 = t => !!(t && t.noise && t.noise.slm23);
  const todayA = () => { try { return g.todayAwst(); } catch (e) { return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); } };
  const MOBILE = (() => { const ua = navigator.userAgent || ""; return !/CrOS/i.test(ua) && /Android|iPhone|iPad|iPod|Mobile/i.test(ua); })();
  const S_VAL = { LAeq: "LAeq dB(A)", LCpeak: "LCpeak dB(C)", LCeq: "LCeq dB(C)", LAmax: "LAmax dB(A)", LA90: "LA90 dB(A)", LA10: "LA10 dB(A)" };
  const S_MAIN = ["LAeq", "LCpeak", "LCeq"], S_MORE = ["LAmax", "LA90", "LA10"];
  const bandLabel = b => +b >= 1000 ? (+b / 1000) + " kHz" : b + " Hz";
  const slmUi = { form: null, draft: {}, cal: null, calDraft: {}, all: false };   /* event card state, this screen only */
  function lsGet(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  const lastMeter = evId => (lsGet("envss-slm-last-meter", {}) || {})[evId] || "";
  function setLastMeter(evId, id) { const m = lsGet("envss-slm-last-meter", {}) || {}; m[evId] = id; lsSet("envss-slm-last-meter", m); }
  const camAfterNext = () => lsGet("envss-slm-camera-next", MOBILE);
  function nowStamp(o, edit) {
    const now = new Date().toISOString();
    if (!edit) { o.at = now; o.by = C().who(); o.login = login(); o.device = device(); o.gps = gpsText(gps); }
    else { o.editedAt = now; o.editedBy = C().who(); o.editLogin = login(); o.editDevice = device(); o.editGps = gpsText(gps); }
    return o;
  }
  function evNote(ev, action, detail, field, from, to) {
    ev.audit = Array.isArray(ev.audit) ? ev.audit : [];
    const e = { at: new Date().toISOString(), who: C().who(), action, field: field || "", from: from == null ? "" : String(from), to: to == null ? "" : String(to), detail: detail || "" };
    stamp(e); ev.audit.push(e);
  }
  const SLM_CLASS = "1";
  const meters = ev => eqItems(ev).filter(x => x.type === "slm");
  const meterById = (ev, id) => meters(ev).find(x => x.id === id) || null;
  const meterText = m => [m.slmClass ? "Type " + m.slmClass : "", m.model, m.serial ? "SN " + m.serial : ""].filter(Boolean).join(" · ") || "(no details)";
  const meterReady = m => !!(m && str(m.model).trim() && str(m.serial).trim() && m.labCal);
  function mcal(ev, day, id, write) {
    if (!write) { const d = ((ev.noiseCal || {})[day] || {}); return ((d.meters || {})[id]) || {}; }
    const c = calDay(ev, day); c.meters = c.meters || {}; c.meters[id] = c.meters[id] || {}; return c.meters[id];
  }
  const calOk = x => !!(x && num(x.ref) != null && num(x.reading) != null);
  function calRes(x) { if (!calOk(x)) return null; const dev = +(num(x.reading) - num(x.ref)).toFixed(2); return { dev, pass: Math.abs(dev) <= DRIFT_LIMIT }; }
  const hm = iso => { try { return new Date(iso).toLocaleTimeString("en-AU", { timeZone: "Australia/Perth", hour: "numeric", minute: "2-digit" }).replace(/\s+/g, " ").toLowerCase(); } catch (e) { return ""; } };
  const fmtDay = ymd => { const d = new Date(ymd + "T12:00:00"); return isNaN(d) ? ymd : d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" }); };
  function slmReadings(evId) { return C().trainsOf(evId).filter(isSlm23); }
  function slmEmpty(t) {
    const n = t.noise || {};
    return !n.photo && !n.spectrumPhoto && !n.taskPhoto && !(Array.isArray(n.taskPhotos) && n.taskPhotos.length) && !str(n.equipSerial).trim() && !str(n.equipState).trim() && !str(n.measPosition).trim() && !str(n.equipName).trim() && !str(n.equipMake).trim() && !str(n.equipTask).trim() && !str(n.source).trim() && !str(n.startTime).trim() && !str(n.stopTime).trim() && !str(n.recordId).trim()
      && !Object.keys(n.values || {}).some(k => str((n.values[k] || {}).v).trim()) && !Object.keys(n.octave || {}).some(k => str(n.octave[k]).trim());
  }
  const sv = (t, k) => str(((t.noise || {}).values || {})[k] && t.noise.values[k].v);
  /* the reading's own result: LAeq + a start time (or a duration) */
  /* 10 Nov 2026 rule (A6, same as the v48.18 static prompts): LCpeak >= 140 dB(C) or LAeq > 110 dB(A) -> Spectrum Table photo required;
     LAeq >= 85 dB(A) -> affected-area extent + distance required. John (30 Nov, 10:57 pm): these BLOCK Save & next / Done until done,
     or until the reading is voided with a reason (status not_used = the app's existing void, kept in the list and audit, never deleted). */
  const needSpec = t => { const la = num(sv(t, "LAeq")), pk = num(sv(t, "LCpeak")); return (pk != null && pk >= 140) || (la != null && la > 110); };
  /* John 30 Nov 11:45 pm: the Spectrum Table photo comes first. Typed bands only count as a fallback once the photo is attached
     (the reader failed, missed a band or flagged one). Without a photo, typed bands never satisfy the requirement. */
  function specGap(t) {
    const n = t.noise || {};
    if (!n.spectrumPhoto) return "Spectrum Table photo";
    const miss = SLM_BANDS.filter(b => !str((n.octave || {})[b]).trim());
    if (miss.length && ocrOf(t, "spectrum").state === "reading") return "spectrum photo still being read";
    if (miss.length) return "spectrum " + miss.map(bandLabel).join(", ") + " (type from the screen)";
    const u = SLM_BANDS.filter(b => (n.octUnsure || {})[b]);
    if (u.length) return "check flagged spectrum " + u.map(bandLabel).join(", ");
    return "";
  }
  const hasSpec = t => !specGap(t);
  const anySpec = t => !!(t.noise.spectrumPhoto || SLM_BANDS.some(b => str(t.noise.octave[b]).trim()));
  const needExtent = t => { const la = num(sv(t, "LAeq")); return la != null && la >= 85; };
  const hasExtent = t => !!(str(t.noise.extent).trim() && str(t.noise.extentDistance).trim());
  function toFollow(t) { const o = []; if (needSpec(t) && !hasSpec(t)) o.push("spectrum"); if (needExtent(t) && !hasExtent(t)) o.push("extent"); return o; }
  const slmComplete = t => !toFollow(t).length && num(sv(t, "LAeq")) != null && !!(str(t.noise.startTime).trim() || str(t.noise.duration).trim()) && !!t.noise.scope;

  /* ======================= v48.23.14 lockdown (John, 12 Dec 2026, after Ben's Austal 0019404 readings) =======================
     "Make everything a required field that we need, and really step them through it." Readings made from this version on carry
     t.noise.req = 1 and cannot be saved (Save & next / Done / + Same equipment) or followed by a new reading until every required
     field is in: LAeq, LCeq, LCpeak, location / area (source), equipment / tool, task, operational state, measurement position and
     a meter photo. Void with a reason stays the only way out of an aborted reading. Older readings (no req flag) open and save as
     before. Equipment / task photos are now a list (t.noise.taskPhotos[]; t.noise.taskPhoto stays = the first, for older code). */
  const STATE_CHIPS = ["Idle", "Running", "Full load", "Grinding", "Cutting", "Welding"];
  const POS_CHIPS = ["Operator ear", "1 m", "3 m", "Area boundary"];
  const taskPhotos = n => { const a = Array.isArray(n && n.taskPhotos) ? n.taskPhotos.filter(Boolean) : []; return a.length ? a : (n && n.taskPhoto ? [n.taskPhoto] : []); };
  const reqd = t => !!(t && t.noise && t.noise.req);
  function slmReqMissing(t) {
    const n = t.noise || {}, o = [], add = (k, label, sel) => o.push({ k, label, sel });
    if (!n.scope) add("scope", "Area or task", "#nzS .nz-scope");
    if (!n.photo) add("photo", "Meter screen photo", "#nzS-photo");
    S_MAIN.forEach(k => { if (num(sv(t, k)) == null) add(k, S_VAL[k], "#nzS-" + k); });
    if (!str(n.source).trim()) add("source", "Location / area (noise source)", "#nzS-source");
    if (!str(n.equipName).trim()) add("equipName", "Equipment / tool name", "#nzS-equipName");
    if (!str(n.equipTask).trim()) add("equipTask", "Task / activity", "#nzS-equipTask");
    if (!str(n.equipState).trim()) add("equipState", "Operational state", "#nzS-equipState");
    if (!str(n.measPosition).trim()) add("measPosition", "Measurement position", "#nzS-measPosition");
    return o;
  }
  const slmDone = t => slmComplete(t) && (!reqd(t) || !slmReqMissing(t).length);
  function slmOpenIncomplete(ev, except) {
    return slmReadings(ev.id).filter(x => x !== except && x.status !== "not_used" && reqd(x) && !slmEmpty(x) && slmReqMissing(x).length).sort((a, b) => (a.sampleNo || 0) - (b.sampleNo || 0))[0] || null;
  }
  const slmLastLive = ev => slmReadings(ev.id).filter(x => x.status !== "not_used" && !slmEmpty(x)).sort((a, b) => (b.sampleNo || 0) - (a.sampleNo || 0))[0] || null;
  const preToday = ev => meters(ev).some(m => calOk(mcal(ev, todayA(), m.id).pre));
  const PLATE_MAKES = ["Atlas Copco", "Ingersoll Rand", "Chicago Pneumatic", "Milwaukee", "Makita", "DeWalt", "Bosch", "Hilti", "Metabo", "Ryobi", "Festool", "HiKOKI", "Hitachi", "Stihl", "Husqvarna", "Lincoln Electric", "Lincoln", "Miller", "ESAB", "Kemppi", "Fronius", "Caterpillar", "CAT", "Komatsu", "Honda", "Kubota", "Cummins", "Sullair", "Kaeser", "Fein", "Flex", "Panasonic", "Hyster", "Toyota", "Genie", "JLG", "Wacker Neuson", "Ozito", "Dynapac", "Volvo", "John Deere", "Doosan", "Kobelco", "Yanmar", "Desoutter", "Uryu", "Sioux", "Dynabrade", "3M"];
  function parsePlate(text) {
    const lines = str(text).replace(/\r/g, "").split("\n").map(x => x.trim()).filter(Boolean), flat = " " + lines.join(" \n ") + " ";
    const out = { make: "", model: "", serial: "" }, lo = flat.toLowerCase();
    for (const mk of PLATE_MAKES) { if (new RegExp("(^|[^a-z])" + mk.toLowerCase() + "([^a-z]|$)").test(lo)) { out.make = mk; break; } }
    let m = /(?:serial\s*(?:no|number|#)?|s\s*\/\s*n|ser\.?\s*no|\bsn)\s*[.:#]?\s*([A-Z0-9][A-Z0-9\-\/]{3,})/i.exec(flat); if (m) out.serial = m[1].replace(/[.,;]+$/, "");
    m = /(?:model|mod\.|type|cat\.?\s*no)\s*[.:#]?\s*([A-Z0-9][A-Z0-9\-\/\.]{1,20})/i.exec(flat);
    if (m) out.model = m[1].trim().replace(/[.,;]+$/, "");
    if (out.serial && out.model === out.serial) out.model = "";
    out.any = !!(out.make || out.model || out.serial);
    return out;
  }

  /* ---- times: the meter shows DD-MM-YYYY and local time (AWST) ---- */
  const tsec = s => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(str(s).trim()); return m ? (+m[1] * 3600 + +m[2] * 60 + +(m[3] || 0)) : null; };
  const isoAwst = (ymd, hms) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(str(ymd)) || tsec(hms) == null) return ""; const s = tsec(hms), p = n => String(n).padStart(2, "0"); const d = new Date(ymd + "T" + p(Math.floor(s / 3600)) + ":" + p(Math.floor(s / 60) % 60) + ":" + p(s % 60) + "+08:00"); return isNaN(d) ? "" : d.toISOString(); };
  function mmss(sec) { if (sec == null || sec < 0) return ""; return Math.floor(sec / 60) + ":" + String(Math.round(sec % 60)).padStart(2, "0"); }
  function slmDurSec(n) {
    const a = tsec(n.startTime), b = tsec(n.stopTime);
    if (a == null || b == null) return null;
    let d = b - a; if (d < 0 && (!n.stopDate || n.stopDate !== n.date)) d += 86400;   /* past midnight */
    return d;
  }
  /* writes startAt / endAt / shiftDate / status from the reading's own fields (reports and filters keep working) */
  function slmDerive(t) {
    const n = t.noise;
    const st = isoAwst(n.date, n.startTime);
    let en = isoAwst(n.stopDate || n.date, n.stopTime);
    if (st && en && en < st && !n.stopDate) en = new Date(new Date(en).getTime() + 864e5).toISOString();
    t.startAt = st; t.endAt = en;
    if (/^\d{4}-\d{2}-\d{2}$/.test(str(n.date))) t.shiftDate = n.date;
    t.shiftKind = t.shiftKind || "day";
    if (t.status !== "not_used") t.status = slmComplete(t) ? "ended" : (t.status === "ended" ? "ended" : "prepped");
    t.location = str(n.source).trim();   /* the description / source stands in for the static location on reports and the COC */
    /* v48.23.14: the equipment / tool (and make / model) follow it when entered; older readings are unchanged */
    { const eq = [str(n.equipName).trim(), str(n.equipMake).trim() ? "(" + str(n.equipMake).trim() + ")" : ""].filter(Boolean).join(" ");
      if (eq && t.location.toLowerCase().indexOf(str(n.equipName).trim().toLowerCase()) < 0) t.location = [t.location, eq].filter(Boolean).join(" · "); }
  }

  /* ---- checks on one reading ---- */
  function slmFlags(t) {
    const n = t.noise, f = [], ev = evOf(t);
    const la = num(sv(t, "LAeq")), pk = num(sv(t, "LCpeak")), ce = num(sv(t, "LCeq"));
    if (!n.scope) f.push({ k: "scope", sev: "bad", text: "Choose Area or Task." });
    if (la == null) f.push({ k: "laeq", sev: "bad", text: "LAeq needed." });
    const d = slmDurSec(n);
    if (d != null && d <= 0) f.push({ k: "time", sev: "bad", text: "Start is not before stop. Check the times." });
    const el = tsec(n.elapsed);
    if (d != null && el != null && Math.abs(d - el) > 2) f.push({ k: "elapsed", sev: "warn", text: "Stop minus start is " + mmss(d) + " but the screen showed " + n.elapsed + " elapsed. Check the times (a paused measurement can do this)." });
    if (pk != null && ce != null && pk < ce) f.push({ k: "peak", sev: "bad", text: "LCpeak (" + pk + ") is below LCeq (" + ce + "). Re-check the reading." });
    if (num(n.overload) != null && num(n.overload) > 0) f.push({ k: "over", sev: "warn", text: "Overload " + n.overload + " %. The meter was overloaded during this reading." });
    if (needSpec(t) && !hasSpec(t)) f.push({ k: "spec", sev: "bad", text: "Required: " + specGap(t) + " (" + [pk != null && pk >= 140 ? "LCpeak ≥ 140 dB(C)" : "", la != null && la > 110 ? "LAeq > 110 dB(A)" : ""].filter(Boolean).join(", ") + ")." });
    if (needExtent(t) && !hasExtent(t)) f.push({ k: "a85", sev: "bad", text: "Required: " + (n.scope === "task" ? "task LAeq at or above 85 dB(A), record the extent and distance." : "LAeq at or above 85 dB(A), record the affected-area extent and distance.") });
    const m = meterById(ev, n.slmId);
    if (!n.slmId) f.push({ k: "meter", sev: "bad", text: "Pick the SLM used." });
    else if (n.date && !calOk(mcal(ev, n.date, n.slmId).pre)) f.push({ k: "calS", sev: "bad", text: "No pre-calibration check for " + (m ? meterText(m) : "this SLM") + " on " + n.date + "." });
    if (n.date && n.date > todayA()) f.push({ k: "future", sev: "bad", text: "The date is in the future. Check the date (the meter shows day-month-year)." });
    const rid = str(n.recordId).trim();
    if (rid) slmReadings(t.eventId).forEach(x => { if (x !== t && x.status !== "not_used" && str(x.noise.recordId).trim() === rid) f.push({ k: "dup", sev: "warn", text: "SLM record " + rid + " is already saved as reading " + (x.sampleNo || x.pouch) + ". Same photo twice?" }); });
    return f;
  }
  function slmItems(t) {
    const n = t.noise || {};
    return [
      { key: "slmScope", label: "Area or task", ok: !!n.scope, sel: "#nzS .nz-scope" },
      { key: "slmMeter", label: "SLM used", ok: !!n.slmId, sel: "#nzS-meter" },
      { key: "slmLAeq", label: "LAeq dB(A)", ok: num(sv(t, "LAeq")) != null, sel: "#nzS-LAeq" },
      { key: "slmTime", label: "Start time or duration", ok: !!(str(n.startTime).trim() || str(n.duration).trim()), sel: "#nzS-startTime" }
    ].concat(needSpec(t) ? [{ key: "slmSpec", label: "Spectrum Table photo (required)", ok: hasSpec(t), sel: "#nzS-specbox" }] : [])
     .concat(needExtent(t) ? [{ key: "slmExtent", label: "Affected-area extent and distance (required)", ok: hasExtent(t), sel: "#nzS-extent" }] : []);
  }

  /* ---- photo reader (A4) for the SLM screen and the Spectrum Table: Vision first when online, then the on-device reader ---- */
  const slmOcr = new Map();   /* trainId -> { screen: {state, error}, spectrum: {...} } (this session) */
  const ocrOf = (t, which) => (slmOcr.get(t.id) || {})[which] || {};
  function setOcr(t, which, o) { const m = slmOcr.get(t.id) || {}; m[which] = o; slmOcr.set(t.id, m); }
  function smoothDownscale(file, edge) {
    return new Promise(res => {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => {
        let w = img.naturalWidth, h = img.naturalHeight, src = img;
        const k = Math.min(1, edge / Math.max(w, h)), tw = Math.max(1, Math.round(w * k)), th = Math.max(1, Math.round(h * k));
        while (w / 2 > tw) {   /* halve in steps: one big jump turns the LCD pixel grid into noise */
          const c = document.createElement("canvas"); c.width = Math.round(w / 2); c.height = Math.round(h / 2);
          const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height);
          src = c; w = c.width; h = c.height;
        }
        const c = document.createElement("canvas"); c.width = tw; c.height = th;
        const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, tw, th);
        URL.revokeObjectURL(url);
        c.toBlob(b => res(b || file), "image/jpeg", 0.9);
      };
      img.onerror = () => { URL.revokeObjectURL(url); res(file); };
      img.src = url;
    });
  }
  const toB64 = blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).replace(/^data:[^;]+;base64,/, "")); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); });
  async function visionText(file) {
    const cfg = g.sbCfg && g.sbCfg(); if (!cfg || !cfg.supabaseUrl || navigator.onLine === false) return null;
    const small = await smoothDownscale(file, 1600);
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null; const timer = ctl ? setTimeout(() => ctl.abort(), 30000) : null;
    try {
      const res = await fetch(cfg.supabaseUrl + "/functions/v1/ocr-fit-report", { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, (g.sbHeaders && g.sbHeaders()) || {}), body: JSON.stringify({ image: await toB64(small), mime: "image/jpeg" }), signal: ctl ? ctl.signal : undefined });
      if (!res.ok) return null;
      const j = await res.json().catch(() => ({}));
      const words = g.envssFit && g.envssFit.wordsFromVision ? g.envssFit.wordsFromVision(j) : [];
      return { text: words.length ? linesFromWords(words) : str(j.text), how: "Vision" };
    } catch (e) { return null; } finally { if (timer) clearTimeout(timer); }
  }
  /* B&K LCD photos read best at about 900 px in block mode; a couple of nearby sizes are tried until the key values are found */
  const PASSES = [{ edge: 900, psm: "6" }, { edge: 800, psm: "6" }, { edge: 1000, psm: "6" }];
  /* v48.23.14 (John, 11 Dec 2026, Austal 0019404-HHMP-003): on Ben's 83 real B&K 2250 photos the whole-photo passes read
     nothing on 34 and LCeq / LCpeak on fewer than 1 in 8. The meter screen is only about a fifth of a hand-held photo, so at
     900 px the small LCeq / LCpeak / Internal Disk lines are 6 to 8 px tall. The reader now finds the lit LCD first (it is the
     largest bluish-white area: B&K LCD backlight is lavender, the keypad and body are beige / grey), crops it from the
     full-size photo with a margin, turns a sideways screen upright, greys and contrast-stretches it, and reads that at about
     1100 px tall before falling back to the old whole-photo passes. */
  function lcdBox(img) {
    const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height; if (!W0 || !H0) return null;
    const k = 200 / Math.max(W0, H0), W = Math.max(1, Math.round(W0 * k)), H = Math.max(1, Math.round(H0 * k));
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.drawImage(img, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, n = W * H, m = new Uint8Array(n), m2 = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]; const lum = (r * 299 + gg * 587 + b * 114) / 1000; if (b - (r + gg) / 2 > 12 && lum > 70) m[i] = 1; }
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { if (!m[y * W + xx]) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, x2 = xx + dx; if (yy >= 0 && yy < H && x2 >= 0 && x2 < W) m2[yy * W + x2] = 1; } }
    const lab = new Int32Array(n); let best = null, id = 0; const q = new Int32Array(n);
    for (let s0 = 0; s0 < n; s0++) {
      if (!m2[s0] || lab[s0]) continue;
      id++; let qh = 0, qt = 0; q[qt++] = s0; lab[s0] = id; let cnt = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
      while (qh < qt) { const p = q[qh++], py = (p / W) | 0, px = p % W; cnt += m[p]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
        const nb = [px > 0 ? p - 1 : -1, px < W - 1 ? p + 1 : -1, py > 0 ? p - W : -1, py < H - 1 ? p + W : -1];
        for (const z of nb) if (z >= 0 && m2[z] && !lab[z]) { lab[z] = id; q[qt++] = z; } }
      if (!best || cnt > best.cnt) best = { cnt, x0, y0, x1, y1 };
    }
    if (!best || best.cnt < n * 0.02) return null;
    return { x: best.x0 / W, y: best.y0 / H, w: (best.x1 - best.x0 + 1) / W, h: (best.y1 - best.y0 + 1) / H };
  }
  async function lcdCrops(file) {
    const img = await new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("photo could not be opened")); }; im.src = u; });
    const bx = lcdBox(img); if (!bx) return [];
    const W = img.naturalWidth, H = img.naturalHeight, side = bx.w * W > bx.h * H * 1.15;
    /* margin: the top header (Internal Disk, elapsed) is darker and often left out of the bluish area, so more above */
    const mx = side ? 0.10 : 0.06, myT = side ? 0.06 : 0.22, myB = side ? 0.06 : 0.06;
    const sx = Math.max(0, Math.round((bx.x - (side ? (bx.w * 0.18) : bx.w * mx)) * W)), sy = Math.max(0, Math.round((bx.y - bx.h * myT) * H));
    const ex = Math.min(W, Math.round((bx.x + bx.w + bx.w * mx) * W)), ey = Math.min(H, Math.round((bx.y + bx.h + bx.h * myB) * H));
    const sw = ex - sx, sh = ey - sy; if (sw < 40 || sh < 40) return [];
    const make = (rot, bin) => {
      const up = rot ? sw : sh, k = Math.min(2.5, 1100 / up), cw = Math.round(sw * k), ch = Math.round(sh * k);
      const c = document.createElement("canvas"); c.width = rot ? ch : cw; c.height = rot ? cw : ch;
      const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
      if (rot) { x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 2); x.drawImage(img, sx, sy, sw, sh, -cw / 2, -ch / 2, cw, ch); x.setTransform(1, 0, 0, 1, 0, 0); }
      else x.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
      const d = x.getImageData(0, 0, c.width, c.height), px = d.data, N = c.width * c.height, hist = new Uint32Array(256), gr = new Uint8Array(N);
      for (let i = 0; i < N; i++) { const v = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]); gr[i] = v; hist[v]++; }
      let lo = 0, hi = 255, acc = 0; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= N * 0.02) { lo = i; break; } }
      acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= N * 0.02) { hi = i; break; } }
      const span = Math.max(20, hi - lo);
      for (let i = 0; i < N; i++) gr[i] = Math.max(0, Math.min(255, Math.round((gr[i] - lo) * 255 / span)));
      if (bin) {   /* local (adaptive) threshold: the small grey LCeq / LCpeak values and glare patches survive */
        const Wc = c.width, Hc = c.height, I = new Float64Array((Wc + 1) * (Hc + 1)), r = Math.max(8, Math.round(Wc / 16));
        for (let y = 0; y < Hc; y++) { let row = 0; for (let xx = 0; xx < Wc; xx++) { row += gr[y * Wc + xx]; I[(y + 1) * (Wc + 1) + xx + 1] = I[y * (Wc + 1) + xx + 1] + row; } }
        for (let y = 0; y < Hc; y++) for (let xx = 0; xx < Wc; xx++) {
          const a0 = Math.max(0, xx - r), b0 = Math.max(0, y - r), a1 = Math.min(Wc, xx + r + 1), b1 = Math.min(Hc, y + r + 1);
          const mean = (I[b1 * (Wc + 1) + a1] - I[b0 * (Wc + 1) + a1] - I[b1 * (Wc + 1) + a0] + I[b0 * (Wc + 1) + a0]) / ((a1 - a0) * (b1 - b0));
          const v = gr[y * Wc + xx] < mean - 10 ? 0 : 255, i = y * Wc + xx; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255;
        }
      } else for (let i = 0; i < N; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = gr[i]; px[i * 4 + 3] = 255; }
      x.putImageData(d, 0, 0);
      return new Promise(r => c.toBlob(b => r(b), "image/jpeg", 0.92));
    };
    const out = [];
    for (const bin of [false, true]) { if (side) { out.push(await make(1, bin)); out.push(await make(-1, bin)); } else out.push(await make(0, bin)); }
    return out.filter(Boolean);
  }
  async function deviceTexts(file, enough) {
    const F = g.envssFit;
    if (F && F.deviceReadPasses) {
      const pre = await smoothDownscale(file, 1000);
      const outs = [];
      const passes = [];
      let lcd = []; try { lcd = await lcdCrops(file); } catch (e) { lcd = []; }
      /* order: the LCD crop (grey, then adaptive threshold), the older whole-photo passes, then the LCD at 1000 */
      lcd.forEach(b => passes.push({ src: b, edge: 1400, psm: "6" }));
      for (const ps of PASSES) passes.push({ edge: ps.edge, psm: ps.psm });
      lcd.forEach(b => passes.push({ src: b, edge: 1000, psm: "6" }));
      const res = await F.deviceReadPasses(pre, passes, arr => { const last = arr[arr.length - 1]; outs.push(linesFromWords(last.words) || last.text); return enough(outs); });
      return outs.length ? outs : res.map(r => linesFromWords(r.words) || r.text);
    }
    const T = await loadTess(); const r = await T.recognize(await smoothDownscale(file, 900), "eng"); return [str(r && r.data && r.data.text)];
  }
  /* ---- Spectrum Table: per-row crops (v48.23, John 30 Nov 11:45 pm) ----
     After the page reads, any band the reads disagree on (or that only one read found) is cropped from the full-size photo
     around its LZeq value, enlarged, thresholded and read again as a digits-only line. Crop reads are higher resolution, so when
     they agree they decide the value; the band is still flagged when any read disagreed. */
  const CROP_MAX_BANDS = 4;
  /* soft: the crop is first shrunk to about 16 px tall so the LCD dot grid averages out (read at full size, the grid turns 9 into 0) */
  const CROP_VARIANTS = [{ bin: "otsu", soft: 16, height: 64, tag: "otsu" }, { bin: null, soft: 16, height: 64, tag: "grey" }, { bin: "otsu", soft: 20, height: 64, tag: "otsu20" }];
  function rowsOf(page) {
    const ws = (page.words || []).filter(w => w && String(w.t || "").trim()).map(w => Object.assign({}, w, { yc: (w.y0 + w.y1) / 2, h: Math.max(1, w.y1 - w.y0) }));
    if (!ws.length) return [];
    const hs = ws.map(w => w.h).sort((a, b) => a - b), mh = hs[Math.floor(hs.length / 2)];
    ws.sort((a, b) => a.yc - b.yc);
    const rows = [];
    ws.forEach(w => { const r = rows.find(r => Math.abs(r.yc - w.yc) <= Math.max(mh, Math.min(w.h, r.h)) * 0.55); if (r) { r.w.push(w); r.yc = (r.yc * (r.w.length - 1) + w.yc) / r.w.length; r.h = Math.max(r.h, w.h); } else rows.push({ yc: w.yc, h: w.h, w: [w] }); });
    rows.forEach(r => r.w.sort((a, b) => a.x0 - b.x0));
    return rows;
  }
  /* where each band's LZeq value sits on one page read (fractions of the photo) */
  function bandBoxes(page) {
    const W = page.w, H = page.h, out = {}; if (!W || !H) return out;
    const rows = rowsOf(page), vx = [];
    rows.forEach(r => {
      const b = parseSlmSpectrum(r.w.map(w => w.t).join(" ")).bands, key = Object.keys(b)[0];
      const vals = r.w.filter(w => /\d{1,3}[.,]\d/.test(w.t) && !/[Hh][zZ2e]/.test(w.t));
      const v = vals[vals.length - 1];
      if (v) vx.push([v.x0, v.x1]);
      const lab = r.w.find(w => /\d/.test(w.t) && !/\d[.,]\d$/.test(w.t)) || r.w[0];
      if (key) out[key] = { ly0: lab.y0, ly1: lab.y1, v: v ? { x0: v.x0, x1: v.x1, y0: v.y0, y1: v.y1 } : null };
    });
    if (!vx.length) return {};
    const med = a => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
    const cx0 = med(vx.map(x => x[0])), cx1 = med(vx.map(x => x[1]));
    const vh = med(Object.values(out).filter(o => o.v).map(o => o.v.y1 - o.v.y0)) || 10;
    Object.keys(out).forEach(k => {
      const o = out[k], v = o.v && (o.v.y1 - o.v.y0) <= vh * 1.4 ? o.v : null;
      /* centre on the value when its box is a normal height, else on the row; the height is the typical value height (a merged box spans two rows) */
      const yc = v ? (v.y0 + v.y1) / 2 : (o.ly0 + o.ly1) / 2;
      const x0 = Math.max(0, Math.min(v ? v.x0 : cx0, cx0) - vh * 0.4), x1 = Math.min(W, Math.max(v ? v.x1 : cx1, cx1) + vh * 0.25);
      out[k] = { x: x0 / W, y: Math.max(0, yc - vh * 0.85) / H, w: (x1 - x0) / W, h: Math.min(H, vh * 1.7) / H };
    });
    return out;
  }
  function cropValue(text) {
    const t = String(text || "").replace(/\s+/g, "").replace(/,/g, ".");
    let m = /(\d{2,3})\.(\d)/.exec(t); if (m) return m[1] + "." + m[2];
    m = /^(\d{2,3})(\d)$/.exec(t); if (m) return m[1] + "." + m[2];   /* the dot lost */
    return "";
  }
  function bandVotes(texts) { const v = {}; texts.forEach(x => { const b = parseSlmSpectrum(x).bands; Object.keys(b).forEach(k => (v[k] = v[k] || []).push(b[k])); }); return v; }
  function cropPlan(pages, texts, file) {
    const v = bandVotes(texts);
    const want = SLM_BANDS.filter(k => !v[k] || v[k].length < 2 || new Set(v[k]).size > 1)
      .sort((a, b) => (v[b] && new Set(v[b]).size > 1 ? 1 : 0) - (v[a] && new Set(v[a]).size > 1 ? 1 : 0)).slice(0, CROP_MAX_BANDS);
    const boxes = pages.map(bandBoxes), plan = [];
    want.forEach(k => {
      const bx = boxes.map(b => b[k]).filter(Boolean); if (!bx.length) return;
      const med = a => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
      const crop = { x: med(bx.map(b => b.x)), y: med(bx.map(b => b.y)), w: med(bx.map(b => b.w)), h: med(bx.map(b => b.h)) };
      CROP_VARIANTS.forEach(cv => plan.push({ src: file, crop, band: k, psm: "7", whitelist: "0123456789.", bin: cv.bin, soft: cv.soft, height: cv.height, tag: k + ":" + cv.tag }));
    });
    return plan;
  }
  async function deviceSpectrum(file) {
    const F = g.envssFit;
    if (!F || !F.deviceReadPasses) return { texts: await deviceTexts(file, specEnough), crops: {} };
    const pre = await smoothDownscale(file, 1000);
    const pages = [], crops = {}; let queue = null, cur = null, tCrop = 0, nCrop = 0; const t0 = performance.now();
    await F.deviceReadPasses(pre, out => {
      const last = out[out.length - 1];
      if (last && !last.crop) pages.push(last);
      if (last && last.crop && cur) { const val = cropValue(last.text || last.words.map(w => w.t).join("")); if (val) (crops[cur.band] = crops[cur.band] || []).push(val); }
      if (queue == null) {
        const texts = pages.map(p => linesFromWords(p.words) || p.text);
        if (pages.length < PASSES.length && !specEnough(texts)) return Object.assign({}, PASSES[pages.length]);
        queue = cropPlan(pages, texts, file); tCrop = performance.now();
      }
      if (last && last.crop) nCrop++;
      cur = queue.shift() || null;
      /* stop a band early once two crop reads agree */
      while (cur && crops[cur.band] && crops[cur.band].length >= 2 && crops[cur.band][0] === crops[cur.band][1]) cur = queue.shift() || null;
      return cur;
    });
    const t1 = performance.now();
    return { texts: pages.map(p => linesFromWords(p.words) || p.text), crops, timing: { pagesMs: Math.round((tCrop || t1) - t0), cropsMs: tCrop ? Math.round(t1 - tCrop) : 0, cropReads: nCrop } };
  }
  function mergeScreen(list) {
    const out = {};
    const keys = ["LAeq", "LCpeak", "LCeq", "LAmax", "LA90", "LA10", "overload", "recordId", "elapsed", "start", "stop"];
    keys.forEach(k => {
      const tally = new Map();
      const pos = o => (o.posKeys || []).includes(k);   /* v48.23.14: a value taken by position never outvotes a labelled one */
      list.forEach(o => { if (o[k] == null || (k === "LAeq" && o.LAeqGuess && list.some(x => x.LAeq && !x.LAeqGuess)) || (pos(o) && list.some(x => x[k] != null && !pos(x)))) return; const v = JSON.stringify(o[k]); tally.set(v, (tally.get(v) || 0) + 1); });
      let best = null, bc = 0; tally.forEach((c, v) => { if (c > bc) { best = v; bc = c; } });
      if (best != null) out[k] = JSON.parse(best);
    });
    /* v48.23.14: when the reads disagree on the stop time, keep the one that fits start + elapsed (the screen shows all three) */
    const sec = x => { const m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(String(x || "")); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : null; };
    if (out.start && out.elapsed && sec(out.elapsed) != null) {
      const fits = o => o && o.time && sec(o.time) != null && Math.abs((sec(o.time) - sec(out.start.time) + 86400) % 86400 - sec(out.elapsed)) <= 1;
      if (!fits(out.stop)) { const alt = list.map(o => o.stop).find(fits); if (alt) out.stop = alt; }
    }
    return out;
  }
  /* v48.23.14: on the device, stop once LAeq, LCeq, LCpeak and the record ID agree in a read (the Broadband tab has no start / stop dates) */
  const screenEnoughDevice = outs => { const m = mergeScreen(outs.map(parseSlmScreen)); return screenEnough(outs) || (!!(m.LAeq && m.LCpeak && m.LCeq && m.recordId) && !outs.some(x => /St\s*a\s*r\s*t\s*T|St\s*o\s*p\s*T/i.test(x))); };
  const screenEnough = outs => { const m = mergeScreen(outs.map(parseSlmScreen)); if (!(m.LAeq && m.LCpeak && m.LCeq && m.start && m.stop)) return false;
    const sec = x => { const q = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(String(x || "")); return q ? +q[1] * 3600 + +q[2] * 60 + +q[3] : null; };
    /* v48.23.14: keep reading while stop - start does not match the elapsed time, or the overload line has not been read yet */
    if (m.elapsed && sec(m.elapsed) != null && sec(m.start.time) != null && sec(m.stop.time) != null && Math.abs((sec(m.stop.time) - sec(m.start.time) + 86400) % 86400 - sec(m.elapsed)) > 1) return false;
    if (m.overload == null && outs.length < 3 && outs.some(x => /Over\s*l/i.test(x))) return false;
    return true; };
  /* spectrum: majority vote per band across the reads; any disagreement is kept so the band is shown as "check this" */
  function mergeSpectrum(texts, crops) {
    const votes = {}; texts.forEach(x => { const b = parseSlmSpectrum(x).bands; Object.keys(b).forEach(k => (votes[k] = votes[k] || []).push(b[k])); });
    const bands = {}, unsure = {}; crops = crops || {};
    new Set(Object.keys(votes).concat(Object.keys(crops))).forEach(k => {
      const all = (votes[k] || []).concat(crops[k] || []), c = new Map(); all.forEach(v => c.set(v, (c.get(v) || 0) + 1));
      const cr = crops[k] || [], cc = new Map(); cr.forEach(v => cc.set(v, (cc.get(v) || 0) + 1));
      let best = null, bc = 0;
      /* crop reads (larger, cleaner) decide when at least two of them agree and none of them disagree */
      if (cc.size === 1 && cr.length >= 2) best = cr[0];
      else c.forEach((n, v) => { if (n > bc) { best = v; bc = n; } });
      if (best == null) return;
      bands[k] = best; if (c.size > 1) unsure[k] = [...c.keys()];
    });
    return { bands, unsure };
  }
  /* stop once every band is read twice the same way (one read alone is not trusted), or all passes are done */
  const specEnough = outs => { const v = {}; outs.forEach(x => { const b = parseSlmSpectrum(x).bands; Object.keys(b).forEach(k => (v[k] = v[k] || []).push(b[k])); });
    return SLM_BANDS.every(k => v[k] && v[k].some((x, i) => v[k].indexOf(x) !== i)) && !SLM_BANDS.some(k => new Set(v[k]).size > 1); };
  /* fill only fields that are empty or were filled by an earlier photo read: a typed value is never overwritten */
  function canFill(n, k) { const s = (n.src || {})[k]; if (s === "manual" || s === "corrected") return false; return true; }
  /* v48.23.14: the record ID starts with the measured day (YYMMDD). A misread day one or two digits off ("251208" for
     "261209") is put right from the reading's date. */
  function fixRecordId(rec, ymd) {
    const m = /^(\d{6}) (\d{3})$/.exec(str(rec).trim()); if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(str(ymd))) return rec;
    const day = ymd.slice(2, 4) + ymd.slice(5, 7) + ymd.slice(8, 10); if (m[1] === day) return rec;
    let diff = 0; for (let i = 0; i < 6; i++) if (m[1][i] !== day[i]) diff++;
    return diff <= 2 ? day + " " + m[2] : rec;
  }
  function fillScreen(t, got, how) {
    const n = t.noise; n.src = n.src || {}; const filled = [];
    if (got.recordId) got.recordId = fixRecordId(got.recordId, (got.start && got.start.date) || n.date || todayA());
    const put = (k, v) => { if (v == null || v === "" || !canFill(n, k)) return; n[k] = v; n.src[k] = "ocr"; filled.push(k + " " + v); };
    S_MAIN.concat(S_MORE).forEach(k => { const v = got[k]; if (!v || !canFill(n, k)) return; n.values[k] = { v, src: "ocr", ocr: v }; n.src[k] = "ocr"; filled.push(k + " " + v); });
    if (got.start) { put("date", got.start.date); put("startTime", got.start.time); }
    if (got.stop) { put("stopTime", got.stop.time); if (got.start && got.stop.date !== got.start.date) put("stopDate", got.stop.date); }
    let ov = got.overload; if (ov != null && /^\d\d$/.test(ov)) ov = ov[0] + "." + ov[1];   /* "00" read for "0.0" */
    put("overload", ov); put("recordId", got.recordId); put("elapsed", got.elapsed);
    const d = slmDurSec(n);
    if (canFill(n, "duration")) { if (d != null && d > 0) put("duration", mmss(d)); else if (got.elapsed && tsec(got.elapsed) != null) put("duration", mmss(tsec(got.elapsed))); }
    slmDerive(t);
    note(t, "Values read from the meter photo (" + how + ")", filled.length ? filled.join(", ") : "nothing readable");
    return filled.length;
  }
  function fillSpectrum(t, bands, how, unsure) {
    const n = t.noise; n.src = n.src || {}; const filled = []; n.octUnsure = n.octUnsure || {};
    Object.keys(bands).forEach(b => { if (!canFill(n, "band." + b)) return; n.octave[b] = bands[b]; n.src["band." + b] = "ocr"; filled.push(bandLabel(b) + " " + bands[b]);
      if (unsure && unsure[b]) n.octUnsure[b] = unsure[b]; else delete n.octUnsure[b]; });
    const nRead = filled.length; const u = Object.keys(n.octUnsure); if (u.length) filled.push("check " + u.map(b => bandLabel(b) + " (" + n.octUnsure[b].join(" / ") + ")").join(", "));
    note(t, "Spectrum LZeq read from the photo (" + how + ")", filled.length ? filled.join(", ") : "nothing readable");
    return nRead;
  }
  /* read one photo: Vision when online, then the on-device reader. Spectrum: majority vote + disagreement flags. */
  async function slmReadFile(file, spec) {
    let texts = [], how = "";
    const v = await visionText(file);
    if (v && v.text) { texts.push(v.text); how = v.how; }
    /* Vision on its own is trusted for the spectrum when it found all 11 bands (it reads the whole photo at full size) */
    const ok = spec ? (texts.length > 0 && parseSlmSpectrum(texts[0]).n >= SLM_BANDS.length) : screenEnough(texts);
    let crops = {}, timing = null;
    if (!ok) { try {
      if (spec) { const r = await deviceSpectrum(file); texts = texts.concat(r.texts); crops = r.crops; timing = r.timing; }
      else texts = texts.concat(await deviceTexts(file, screenEnoughDevice));
      how = how ? how + " + on-device" : "on-device";
    } catch (e) { if (!texts.length) throw e; } }
    return { texts, how, crops, timing, spectrum: spec ? mergeSpectrum(texts, crops) : null };
  }
  async function slmRead(t, which, file) {
    setOcr(t, which, { state: "reading" }); slmPaintPhoto(t);
    const spec = which === "spectrum";
    try {
      const { texts, how, spectrum } = await slmReadFile(file, spec);
      let n;
      if (spec) n = fillSpectrum(t, spectrum.bands, how, spectrum.unsure);
      else n = fillScreen(t, mergeScreen(texts.map(parseSlmScreen)), how);
      const miss = spec ? [] : slmMissing(t);
      setOcr(t, which, { state: !n ? "none" : miss.length ? "partial" : "done", n, miss, texts: texts.map(x => x.slice(0, 2000)) });
      if (!spec && miss.length) {
        note(t, "Photo reading incomplete", "not read: " + miss.join(", "));
        if (curTrain() !== t && t.status !== "not_used") { slmUi.missed = slmUi.missed || {}; slmUi.missed[t.id] = { no: t.sampleNo || t.pouch || "", miss }; slmMissBanner(); }
      }   /* raw text kept for this session only (support / tests) */
    } catch (e) {
      const err = /offline/i.test(String(e && e.message)) || navigator.onLine === false ? "offline" : String(e && e.message || e);
      setOcr(t, which, { state: "failed", error: err });
      note(t, "Photo reading not possible", err);
    }
    C().saveQuiet();
    if (curTrain() === t) slmFillInputs(t);
  }
  async function slmTake(t, which, file) {
    const r = await cropFlow(file); if (!r) return;
    const ph = C().photos;
    const ref = ph && ph.attach ? await ph.attach(r.file, t, which === "spectrum" ? "noiseSpectrum" : which === "task" ? "noiseTask" : "noiseScreen") : "";
    const n = t.noise;
    if (which === "task" || which === "plate") {   /* v48.23.14: several equipment / task photos per reading; a nameplate photo joins them */
      n.taskPhotos = taskPhotos(n).concat([ref]); n.taskPhoto = n.taskPhotos[0];
      note(t, which === "plate" ? "Nameplate photo added" : "Equipment / task photo added", "photo " + n.taskPhotos.length + (r.cropped ? " · cropped" : ""));
      C().saveQuiet(); slmPaintTask(t); slmPaintChecks(t);
      if (which === "plate") plateRead(t, r.file);
      return;
    }
    if (which === "spectrum") { n.spectrumPhoto = ref; note(t, "Spectrum photo added", r.cropped ? "cropped to frame" : "whole photo"); }
    else { n.photo = ref; n.photoCropped = r.cropped; n.entry = "photo"; note(t, "Meter screen photo added", r.cropped ? "cropped to frame" : "whole photo"); }
    C().saveQuiet();
    if (curTrain() === t) { if (which === "spectrum") slmPaintFollow(t); else slmPaintPhoto(t); slmPaintChecks(t); }
    slmRead(t, which, r.file);   /* background: Save & next never waits for it */
  }

  /* ---- event screen ---- */
  function modeCardHtml(ev) {
    return `<div class="card nz-card" id="nzMode"><h3 class="brand-type nz-h">How are you measuring noise?</h3>
      <div class="nz-modes">
        <button type="button" class="nz-modebtn" data-slm-mode="slm"><strong>Measurement by SLM</strong><span>Sound level meter: area and task readings</span></button>
        <button type="button" class="nz-modebtn" data-slm-mode="dose"><strong>Dose badge</strong><span>Personal dose badges (the existing flow)</span></button>
      </div></div>`;
  }
  function meterFormHtml(ev) {
    const d = slmUi.draft, editing = slmUi.form && slmUi.form !== "new";
    return `<div class="nz-sform" id="nzSlmForm"><strong>${editing ? "Edit sound level meter" : meters(ev).length ? "Add another SLM" : "Sound level meter"}</strong>
      <label>Make / model</label><div class="combo nz-combo"><input data-slmf="model" data-nz-sug="eqmodel" data-nz-eqtype="slm" autocomplete="off" placeholder="e.g. Brüel &amp; Kjær 2250" value="${esc2(d.model || "")}"><div class="suggest"></div></div>
      <div class="nz-grid2"><div><label>Serial number</label><input data-slmf="serial" autocomplete="off" placeholder="e.g. 3005012" value="${esc2(d.serial || "")}"></div>
      <div><label>Lab calibration date</label><input type="date" data-slmf="labCal" value="${esc2(d.labCal || "")}" max="${todayA()}"></div></div>
      <div class="row nz-btnrow">${meters(ev).length ? `<button type="button" class="btn ghost" data-slm-formcancel>Cancel</button>` : ""}<button type="button" class="btn green" data-slm-meter-save>${editing ? "Save changes" : "Save SLM"}</button></div></div>`;
  }
  function calFormHtml(ev, m, which) {
    const d = slmUi.calDraft;
    const dev = calRes(d);
    return `<div class="nz-sform" id="nzSlmCal"><strong>${which === "pre" ? "Daily pre-calibration check" : "End-of-day calibration check"}</strong>
      <p class="help">${esc2(meterText(m))} · ${esc2(fmtDay(todayA()))}. Fit the calibrator, read the level on the meter.</p>
      <label>Calibrator serial</label><div class="combo nz-combo"><input data-slmc="calSerial" data-nz-sug="calserial" autocomplete="off" placeholder="Acoustic calibrator serial" value="${esc2(d.calSerial || "")}"><div class="suggest"></div></div>
      <label>Reference level (dB)</label><div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">${["94.0", "114.0"].map(v => `<button type="button" class="chip ${str(d.ref) === v ? "on" : ""}" data-slm-ref="${v}">${v}</button>`).join("")}<input data-slmc="ref" inputmode="decimal" value="${esc2(d.ref || "")}" style="max-width:110px"></div>
      <label>Meter reading (dB)</label><input data-slmc="reading" inputmode="decimal" placeholder="e.g. 93.9" value="${esc2(d.reading || "")}">
      <p class="${dev ? (dev.pass ? "nz-pass" : "nz-bad") : "help"}" id="nzSlmCalRes">${dev ? (dev.pass ? "PASS" : "FAIL") + " · off by " + (dev.dev > 0 ? "+" : "") + dev.dev + " dB (limit ±" + DRIFT_LIMIT + " dB)" : "Pass / fail shows once both levels are in."}</p>
      <div class="row nz-btnrow"><button type="button" class="btn ghost" data-slm-calcancel>Cancel</button><button type="button" class="btn green" data-slm-calsave="${which}">Save ${which === "pre" ? "pre-cal" : "end-of-day"} check</button></div></div>`;
  }
  function calLine(ev, m, which) {
    const x = mcal(ev, todayA(), m.id)[which];
    const lbl = which === "pre" ? "Pre-cal" : "End of day";
    if (!calOk(x)) return `<div class="nz-calline ${which === "pre" ? "nz-need" : ""}"><span>${lbl}: ${which === "pre" ? "needed today" : "not done yet"}</span><button type="button" class="btn ${which === "pre" ? "mid" : "ghost"}" data-slm-cal="${esc2(m.id)}" data-which="${which}">${which === "pre" ? "Do pre-cal check" : "End-of-day check"}</button></div>`;
    const r = calRes(x), pre = mcal(ev, todayA(), m.id).pre;
    const drift = which === "post" && calOk(pre) ? +(num(x.reading) - num(pre.reading)).toFixed(2) : null;
    return `<div class="nz-calline"><span>${lbl}: <b class="${r.pass ? "nz-pass" : "nz-bad"}">${r.pass ? "PASS" : "FAIL"}</b> ${esc2(x.ref)} → ${esc2(x.reading)} dB (${r.dev > 0 ? "+" : ""}${r.dev}) · ${esc2(hm(x.at))}${x.calSerial ? " · cal " + esc2(x.calSerial) : ""}${drift != null ? ` · <span class="${Math.abs(drift) > DRIFT_LIMIT ? "nz-bad" : ""}">drift ${drift > 0 ? "+" : ""}${drift} dB</span>` : ""}${x.editedAt ? " · edited" : ""}</span><button type="button" class="btn ghost" data-slm-cal="${esc2(m.id)}" data-which="${which}">Edit</button></div>`;
  }
  function slmRowHtml(t) {
    const n = t.noise, la = sv(t, "LAeq"), ok = slmDone(t);
    const tm = str(n.startTime).slice(0, 5);
    return `<button type="button" class="nz-srow ${t.status === "not_used" ? "nz-void" : ok ? "" : "nz-inc"}" data-slm-open="${esc2(t.id)}"><b>${esc2(t.sampleNo || t.pouch || "")}</b><span class="k">${n.scope === "task" ? "Task" : n.scope === "area" ? "Area" : "—"}</span><span class="s">${t.status === "not_used" && str(n.source).trim() ? "voided · " : ""}${esc2([str(n.source).trim(), str(n.equipName).trim()].filter(Boolean).join(" · ") || (ok ? "" : t.status === "not_used" ? "voided" : "draft"))}</span><span class="v">${la ? esc2(la) : "—"}</span><span class="tm">${esc2(tm)}</span>${toFollow(t).length && t.status !== "not_used" ? `<span class="nz-tf">⚑ needed: ${toFollow(t).map(x => x === "spectrum" ? "spectrum photo" : "extent + distance").join(", ")}</span>` : ""}</button>`;
  }
  function slmListHtml(ev) {
    const all = slmReadings(ev.id).filter(t => !(t.status === "not_used" && slmEmpty(t)));
    if (!all.length) return `<p class="help">No readings yet.</p>`;
    const list = all.slice().sort((a, b) => (b.sampleNo || 0) - (a.sampleNo || 0));
    const cap = slmUi.all ? list.length : 60;
    const voided = list.filter(t => t.status === "not_used").length, live = list.filter(t => t.status !== "not_used");
    const done = live.filter(slmDone).length;
    const tf = live.filter(t => toFollow(t).length).length, nv = live.length - done - tf;
    return `<div class="nz-shead"><strong>Readings (${list.length})</strong><span class="muted">${done} complete${nv > 0 ? " · " + nv + " need values" : ""}${tf ? " · " + tf + " still need a spectrum photo or extent" : ""}${voided ? " · " + voided + " voided" : ""}</span></div>
      <div class="nz-srow nz-srow-h"><b>No.</b><span class="k">Type</span><span class="s">Source</span><span class="v">LAeq</span><span class="tm">Start</span></div>
      <div id="nzSlmRows">${list.slice(0, cap).map(slmRowHtml).join("")}</div>
      ${list.length > cap ? `<button type="button" class="btn ghost" data-slm-all>Show all ${list.length}</button>` : ""}`;
  }
  function slmCardHtml(ev) {
    const ms = meters(ev), day = todayA();
    if (!ms.length && !slmUi.form) slmUi.form = "new";
    const needCal = ms.find(m => !calOk(mcal(ev, day, m.id).pre));
    let h = `<div class="card nz-card" id="nzSlm"><div class="row"><h3 class="brand-type nz-h grow">Measurement by SLM</h3><button type="button" class="btn ghost" data-slm-mode-change>Change</button></div>`;
    h += ms.map(m => `<div class="nz-meter" data-slm-m="${esc2(m.id)}"><div class="row"><div class="grow"><strong>${esc2(meterText(m))}</strong><div class="muted">${m.labCal ? "Lab calibration " + esc2(fmtDay(m.labCal)) : '<span class="nz-req">lab calibration date needed</span>'}${meterReady(m) ? "" : ' <span class="nz-req">details needed</span>'}</div></div><button type="button" class="btn ghost" data-slm-medit="${esc2(m.id)}">Edit</button></div>
      ${slmUi.cal && slmUi.cal.id === m.id ? calFormHtml(ev, m, slmUi.cal.which) : calLine(ev, m, "pre") + (calOk(mcal(ev, day, m.id).pre) ? calLine(ev, m, "post") : "")}</div>`).join("");
    if (slmUi.form) h += meterFormHtml(ev);
    const ready = ms.some(m => calOk(mcal(ev, day, m.id).pre));
    if (!slmUi.form && !slmUi.cal) {
      if (needCal && !ready) h += `<p class="help nz-next">Next: do the pre-calibration check for ${esc2(meterText(needCal))}.</p>`;
      const open = ready ? slmOpenIncomplete(ev) : null, last = slmLastLive(ev), can = ready && !open;
      if (!ready && ms.length) h += `<div class="nz-need" id="nzPreGate"><strong>Step 1: today's SLM pre-calibration check first.</strong> New readings stay locked until it is done. <button type="button" class="btn mid" data-slm-jumpcal>Go to the pre-cal check</button></div>`;
      if (open) h += `<div class="nz-need" id="nzOpenGate"><strong>Reading ${esc2(open.sampleNo || open.pouch || "")} is not finished</strong> (still needed: ${esc2(slmReqMissing(open).map(x => x.label).join(", "))}). Finish it, or void it with a reason, before adding another. <button type="button" class="btn mid" data-slm-gateopen="${esc2(open.id)}">Open reading ${esc2(open.sampleNo || open.pouch || "")}</button></div>`;
      h += `<div class="nz-sactions">${can ? `<button type="button" class="btn green nz-big" data-slm-new>+ Add SLM measurement</button>` : `<button type="button" class="btn nz-big" data-slm-new-locked disabled>+ Add SLM measurement</button>${ready ? "" : `<p class="help">Available once one SLM has today's pre-calibration check.</p>`}`}
        ${last ? `<button type="button" class="btn mid nz-big" data-slm-same-ev ${can ? "" : "disabled"}>+ Same equipment / task / area</button>` : ""}
        <button type="button" class="btn ghost" data-slm-addmeter>+ Add another SLM</button></div>`;
    }
    h += slmListHtml(ev);
    h += `<p class="help"><button type="button" class="linkish" data-slm-other>Dose badge or other measurement types</button></p></div>`;
    return h;
  }
  function slmEventPaint(ev) { const r = slmEventPaint0(ev); try { havPaint(ev); } catch (e) { console.warn("havib card", e); } try { stepsPaint(ev); } catch (e) { console.warn("noise steps", e); } return r; }
  /* ---- v48.23.14 lockdown: step checklist at the top of noise events + the Mark event complete gate ---- */
  function hpdDone(ev) { const H = g.ENVSS_HPD; return !!(H && H.auditDone && H.auditDone(ev)); }
  function calPairs(ev) {   /* [day, meterId] that need a pre and an end-of-day check: every day / meter with a live reading */
    const out = {}; slmReadings(ev.id).forEach(t => { if (t.status === "not_used" || slmEmpty(t)) return; const d = str(t.noise.date || t.shiftDate || todayA()).slice(0, 10); if (t.noise.slmId) out[d + "|" + t.noise.slmId] = [d, t.noise.slmId]; });
    return Object.values(out);
  }
  function noiseSteps(ev) {
    const slm = ev.noiseMode === "slm", ms = meters(ev), pairs = calPairs(ev);
    const live = slmReadings(ev.id).filter(t => t.status !== "not_used" && !slmEmpty(t)), bad = live.filter(t => !slmDone(t));
    const hav = havLive(ev), hbad = hav.filter(h => havNeed(h).length);
    const preMiss = pairs.filter(([d, id]) => !calOk(mcal(ev, d, id).pre)), postMiss = pairs.filter(([d, id]) => !calOk(mcal(ev, d, id).post));
    const pre1 = pairs.length ? !preMiss.length : preToday(ev);
    const steps = [];
    if (slm) steps.push({ n: 1, key: "pre", label: "Start-of-day SLM pre-calibration", ok: pre1 && ms.length > 0, detail: !ms.length ? "Add the sound level meter" : pre1 ? "Done" : preMiss.length ? "Missing for " + preMiss.map(([d]) => d).join(", ") : "Do today's pre-cal check", jump: "#nzSlm" });
    steps.push({ n: slm ? 2 : 1, key: "hpd", label: "Onsite hearing protection (HPD) audit", ok: hpdDone(ev), detail: hpdDone(ev) ? ((g.ENVSS_HPD && g.ENVSS_HPD.summary(ev).text) || "Done") : "Photograph each HPD onsite, or None onsite with a reason", jump: "#hpdCard" });
    if (slm) {
      steps.push({ n: 3, key: "meas", label: "SLM & HAVIB measurements", ok: (live.length + hav.length) > 0 && !bad.length && !hbad.length,
        detail: !(live.length + hav.length) ? "No measurements yet" : [bad.length ? bad.length + " SLM reading" + (bad.length === 1 ? "" : "s") + " not finished (" + bad.slice(0, 6).map(t => "N" + String(t.sampleNo || "").padStart(2, "0")).join(", ") + (bad.length > 6 ? " …" : "") + ")" : "", hbad.length ? hbad.length + " vibration measurement" + (hbad.length === 1 ? "" : "s") + " not finished (" + hbad.map(havNo).join(", ") + ")" : ""].filter(Boolean).join(" · ") || live.length + " SLM, " + hav.length + " HAVIB done",
        jump: bad.length ? "[data-slm-open=\"" + bad[0].id + "\"]" : hbad.length ? "#nzHav" : "#nzSlm", openTrain: bad.length ? bad[0].id : "" });
      const post = pairs.length ? !postMiss.length : false;
      steps.push({ n: 4, key: "post", label: "End-of-day SLM post-calibration & Mark event complete", ok: post && !!ev.uploadReady, detail: (post ? "Post-cal done" : pairs.length ? "End-of-day check missing for " + postMiss.map(([d]) => d).join(", ") : "Needs readings first") + (ev.uploadReady ? " · event complete" : " · then Mark event complete"), postOk: post, jump: "#nzSlm" });
    }
    return steps;
  }
  function noiseBlockers(ev) { return noiseSteps(ev).filter(s => s.key === "post" ? !s.postOk : !s.ok); }
  function stepsHtml(ev) {
    const st = noiseSteps(ev);
    return `<div class="card nz-card nz-steps" id="nzSteps"><h3 class="brand-type nz-h">Noise event steps</h3><ol class="nz-steplist">${st.map(s => `<li class="${s.ok ? "ok" : "todo"}" data-step="${s.key}"><span class="nz-stepic">${s.ok ? "✓" : s.n}</span><span class="grow"><b>${esc2(s.label)}</b><br><span class="help">${esc2(s.detail)}</span></span>${s.ok ? "" : `<button type="button" class="btn ghost" data-nz-jump="${esc2(s.jump)}" data-nz-jumptrain="${esc2(s.openTrain || "")}">Go</button>`}</li>`).join("")}</ol></div>`;
  }
  function stepsPaint(ev) {
    if (!isNoiseEvent(ev)) return;
    const old = document.getElementById("nzSteps"), html = stepsHtml(ev);
    if (old) { if (old.outerHTML !== html) old.outerHTML = html; return; }
    const a = document.getElementById("nzSlm") || document.getElementById("nzMode") || document.getElementById("nzModeLine");
    if (a) a.insertAdjacentHTML("beforebegin", html); else insertEventCard(html);
  }
  function jumpTo(sel, trainId) {
    if (trainId) { g.openTrain(trainId); return; }
    let el = null; try { el = document.querySelector(sel); } catch (e) {}
    if (!el) return; el.scrollIntoView({ block: "center" }); el.classList.add("nz-flash"); setTimeout(() => el.classList.remove("nz-flash"), 1600);
  }
  function blockModal(ev, list) {
    const o = document.getElementById("nzBlockModal"); if (o) o.remove();
    const d = document.createElement("div"); d.className = "nz-modal"; d.id = "nzBlockModal";
    d.innerHTML = `<div class="nz-dialog"><p class="nz-q">${esc2(ev.code || "This event")} cannot be marked complete yet</p><ul class="nz-blist">${list.map(s => `<li data-block="${s.key}"><b>${esc2(s.label)}</b>: ${esc2(s.detail)} <button type="button" class="btn ghost" data-nz-jump="${esc2(s.jump)}" data-nz-jumptrain="${esc2(s.openTrain || "")}">Go</button></li>`).join("")}</ul><div class="row nz-btnrow"><button type="button" class="btn" data-nz-blockclose>Close</button></div></div>`;
    document.body.appendChild(d);
  }
  function slmEventPaint0(ev) {
    const old = document.getElementById("nzSlm") || document.getElementById("nzMode");
    const mode = ev.noiseMode || "";
    const eqOld = document.getElementById("nzEquip");
    if (mode === "slm") {
      if (eqOld) eqOld.remove();
      const focus = document.activeElement && document.activeElement.closest && document.activeElement.closest("#nzSlm") ? (document.activeElement.dataset.slmf || document.activeElement.dataset.slmc) : "";
      const html = slmCardHtml(ev);
      if (old) old.outerHTML = html; else insertEventCard(html);
      if (focus) { const e = document.querySelector(`[data-slmf="${focus}"],[data-slmc="${focus}"]`); if (e) { e.focus(); try { const L = e.value.length; e.setSelectionRange(L, L); } catch (x) {} } }
      return true;
    }
    if (!mode) { if (old) old.outerHTML = modeCardHtml(ev); else insertEventCard(modeCardHtml(ev)); return false; }
    /* dose badge: the existing Equipment used card stays; a small line says how it is measured */
    if (old) old.remove();
    if (!document.getElementById("nzModeLine")) insertEventCard(`<p class="help" id="nzModeLine">Measuring by <b>dose badge</b>. <button type="button" class="linkish" data-slm-mode-change>Change</button></p>`);
    return false;
  }
  function insertEventCard(html) {
    const btn = document.getElementById("btnAddSampleTop"); const row = btn && (btn.closest(".row") || btn.parentElement);
    if (row) row.insertAdjacentHTML("afterend", html);
  }
  function slmRepaintEvent() { const v = C().view(); if (!v || v.page !== "event") return; const ev = C().eventById(v.eventId); if (ev && isNoiseEvent(ev)) slmEventPaint(ev); }

  /* ======================= v48.23.14 Hand-arm vibration (HAVIB) measurements (John, 11 Dec 2026) =======================
     "Needs a separate '+ Vibration measurement' option" and "also need to capture the HAVIB equipment info". A vibration
     measurement is its own record on the event (ev.havib[], numbered V01, V02, ...), never a noise sample: it is not in
     db.trains, so it never changes N## numbers, sample counts, the COC or noise results. Each one holds the HAV meter
     (model, default SVANTEK SV 103; serial; hand adapter / mounting; calibration date / check, carried over from the last
     measurement on the event and remembered on this device), the tool (name / type, make / model, power source), task /
     activity, location / work area, estimated daily trigger time, A(8) m/s², exposure points, meter time, operator, notes,
     a tool / task photo (_task_) and an SV103 screen photo (_havib_). Photos go through the same store / Supabase / Drive
     queue as sample photos (field.html markOnRecord / onPhotoUploaded handle field "havibTask" / "havibMeter"). Edits are
     audited on the measurement and the event audit log. Older events simply have no ev.havib. */
  const HAV_ADAPT = ["Palm adapter", "Handle adapter / strap", "Direct mount (stud / glue)", "Clamp"];
  const HAV_POWER = ["Air / pneumatic", "Cordless / battery", "Corded electric", "Petrol / engine", "Hydraulic", "Manual / other"];
  const HAV_METER_DEFAULT = "SVANTEK SV 103";
  const havUi = { open: null };
  const havList = ev => (ev && Array.isArray(ev.havib) ? ev.havib : []);
  const havNo = h => "V" + String((h && h.no) || 0).padStart(2, "0");
  const havLive = ev => havList(ev).filter(h => h.status !== "void");
  function havDone(h) { return num(h.a8) != null && !!str(h.equipName).trim(); }
  function havNote(ev, h, action, detail, field, from, to) {
    h.audit = Array.isArray(h.audit) ? h.audit : [];
    const e = { at: new Date().toISOString(), who: C().who(), action, field: field || "", from: from == null ? "" : String(from), to: to == null ? "" : String(to), detail: detail || "" };
    stamp(e); h.audit.push(e); evNote(ev, havNo(h) + " " + action, detail, field ? "havib." + field : "havib", from, to);
  }
  function havNew(ev, pre) {
    if (!Array.isArray(ev.havib)) ev.havib = [];
    const prev = ev.havib.slice().reverse().find(h => h.status !== "void" && (h.meterModel || h.meterSerial)) || null;
    const mem = lsGet("envss-havib-meter", {}) || {};
    const no = ev.havib.reduce((m, h) => Math.max(m, +h.no || 0), 0) + 1;
    const src = prev || mem;
    const h = { id: "hv" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), no, kind: "havib", status: "draft", date: todayA(),
      meterModel: src.meterModel || HAV_METER_DEFAULT, meterSerial: src.meterSerial || "", adapter: src.adapter || "", calDate: src.calDate || "", calCheck: src.calCheck || "",
      equipName: "", equipMake: "", equipSerial: "", power: "", task: "", location: "", exposureMin: "", a8: "", pts: "", meterTime: "", operator: "", notes: "",
      taskPhoto: "", meterPhoto: "", photoRefs: {}, createdAt: new Date().toISOString(), audit: [] };
    if (pre) { ["equipName", "equipMake", "equipSerial", "location", "task"].forEach(k => { if (str(pre[k]).trim()) h[k] = str(pre[k]).trim(); }); if (pre.fromSlm) { h.fromSlm = pre.fromSlm; h.fromSlmNo = str(pre.fromSlmNo); } }
    nowStamp(h);
    ev.havib.push(h);
    havNote(ev, h, "Vibration measurement added", (prev ? "meter carried over from " + havNo(prev) + ": " : "") + [h.meterModel, h.meterSerial ? "SN " + h.meterSerial : ""].filter(Boolean).join(" · ") + (h.fromSlm ? " · tool, make / model, serial, area and task from SLM reading " + (h.fromSlmNo || "") : ""));
    havUi.open = h.id; C().saveQuiet(); return h;
  }
  function havRowHtml(h) {
    return `<button type="button" class="nz-srow nz-hrow ${h.status === "void" ? "nz-void" : havDone(h) ? "" : "nz-inc"}" data-hav-open="${esc2(h.id)}"><b class="nz-vbadge" style="background:#6A1B9A;color:#fff;border-radius:6px;padding:0 6px">${havNo(h)}</b><span class="k">HAVIB</span><span class="s">${esc2([h.equipName, h.task].filter(x => str(x).trim()).join(" · ") || (h.status === "void" ? "voided" : "draft"))}</span><span class="v">${str(h.a8).trim() ? esc2(h.a8) + " m/s²" : "—"}</span><span class="tm">${esc2(str(h.meterTime).slice(0, 5))}</span></button>`;
  }
  const havSel = (key, list, v) => `<select data-hav="${key}" id="nzH-${key}"><option value="">— pick —</option>${list.map(x => `<option ${x === v ? "selected" : ""}>${esc2(x)}</option>`).join("")}${v && !list.includes(v) ? `<option selected>${esc2(v)}</option>` : ""}</select>`;
  const havIn = (key, label, h, ph, extra) => `<div><label>${label}</label><input data-hav="${key}" id="nzH-${key}" autocomplete="off" value="${esc2(h[key] || "")}" placeholder="${esc2(ph || "")}"${extra || ""}></div>`;
  function havPhotoHtml(h, which) {
    const ref = which === "task" ? h.taskPhoto : h.meterPhoto, ph = C().photos, label = which === "task" ? "📷 Tool / task photo" : "📷 SV103 screen photo";
    if (!ref) return `<label class="btn ${which === "task" ? "mid" : "orange"} nz-take">${label}<input type="file" accept="image/*" capture="environment" data-hav-take="${which}" hidden></label>`;
    return `<div class="nz-photo nz-thumb" data-nz-photo="hav-${which}" style="max-width:220px">${ph && ph.imgTag ? ph.imgTag(ref, label) : ""}</div><label class="btn ghost">Retake ${which === "task" ? "tool / task" : "SV103 screen"} photo<input type="file" accept="image/*" capture="environment" data-hav-take="${which}" hidden></label>`;
  }
  function havFormHtml(ev, h) {
    return `<div class="nz-sform nz-hform" id="nzHForm" data-hav-id="${esc2(h.id)}"><div class="row"><strong class="grow">Vibration measurement ${havNo(h)}${h.status === "void" ? " (voided)" : ""}</strong><button type="button" class="btn ghost" data-hav-close>Close</button></div>
      ${h.fromSlm && C().db().trains.some(x => x.id === h.fromSlm) ? `<div class="row nz-hback"><button type="button" class="btn mid" data-hav-backslm="${esc2(h.fromSlm)}">← Back to SLM reading ${esc2(h.fromSlmNo || "")}</button><span class="help grow">Tool, area and task copied from that reading.</span></div>` : ""}
      <p class="help">Separate from the SLM noise readings (N01, N02 …). Saved as you type.</p>
      <div class="nz-prompt"><strong>HAV meter (instrument)</strong>
        <div class="nz-grid2">${havIn("meterModel", "Meter model", h, HAV_METER_DEFAULT)}${havIn("meterSerial", "Meter serial number", h, "e.g. 12345")}
        <div><label>Hand adapter / mounting</label>${havSel("adapter", HAV_ADAPT, h.adapter)}</div>${havIn("calDate", "Calibration date (lab)", h, "", ' type="date"')}</div>
        ${havIn("calCheck", "Calibration / function check (optional)", h, "e.g. checked against 10 m/s² reference")}
        <p class="help">Carried over to the next vibration measurement on this event, so the serial is typed once.</p></div>
      <div class="nz-prompt"><strong>Tool / equipment measured</strong>
        <div class="nz-grid2">${havIn("equipName", "Tool name / type", h, "e.g. Air powered grinder")}${havIn("equipMake", "Make / model", h, "e.g. Atlas Copco GTG21")}
        ${havIn("equipSerial", "Tool serial (optional)", h, "from the nameplate")}<div><label>Power source</label>${havSel("power", HAV_POWER, h.power)}</div>${havIn("location", "Location / work area", h, "e.g. Bay 3 hull block")}</div>
        ${havIn("task", "Task / activity", h, "e.g. Grinding welds on deck plate")}
        <div class="nz-grid2">${havIn("exposureMin", "Estimated daily trigger time (min)", h, "e.g. 120", ' inputmode="decimal"')}${havIn("operator", "Operator (optional)", h, "")}</div>
        <div id="nzH-taskphoto">${havPhotoHtml(h, "task")}</div></div>
      <div class="nz-prompt"><strong>Result (from the SV103 screen)</strong>
        <div id="nzH-meterphoto">${havPhotoHtml(h, "meter")}</div>
        <div class="nz-grid3">${havIn("a8", "A(8) (m/s²)", h, "e.g. 5.46", ' inputmode="decimal"')}${havIn("pts", "Exposure points (pts)", h, "e.g. 476", ' inputmode="numeric"')}${havIn("meterTime", "Meter time", h, "", ' type="time" step="1"')}</div>
        ${havIn("date", "Date", h, "", ' type="date"')}
        <label>Notes (optional)</label><input data-hav="notes" id="nzH-notes" autocomplete="off" value="${esc2(h.notes || "")}"></div>
      <div id="nzH-need">${havNeedHtml(h)}</div>
      <div class="row nz-btnrow">${h.status === "void" ? `<button type="button" class="btn ghost" data-hav-unvoid>Un-void</button>` : `<button type="button" class="btn ghost" data-hav-void>Void measurement</button>`}<button type="button" class="btn green" data-hav-save>Save</button><button type="button" class="btn mid" data-hav-next>Save &amp; next vibration</button></div>
      <details class="nz-saudit"><summary class="brand-type">Audit log</summary>${(h.audit || []).slice().reverse().map(a => `<div class="muted" style="margin-bottom:6px">${esc2(g.fmtTime ? g.fmtTime(a.at) : a.at)} · ${esc2(a.who || "")} · ${esc2(a.action)}${a.detail ? " · " + esc2(a.detail) : ""}</div>`).join("") || '<p class="muted">No edits yet.</p>'}</details></div>`;
  }
  function havNeed(h) { const o = []; if (!str(h.equipName).trim()) o.push("tool name / type"); if (num(h.a8) == null) o.push("A(8) m/s²"); if (!str(h.meterSerial).trim()) o.push("meter serial"); return o; }
  function havNeedHtml(h) { const o = h.status === "void" ? [] : havNeed(h); return o.length ? `<div class="nz-need"><strong>Still needed:</strong> ${o.join(", ")}.</div>` : ""; }
  function havCardHtml(ev) {
    const all = havList(ev), live = havLive(ev), open = all.find(h => h.id === havUi.open);
    let h = `<div class="card nz-card" id="nzHav"><div class="row"><h3 class="brand-type nz-h grow">Hand-arm vibration (HAVIB)</h3><span class="muted">${live.length} measurement${live.length === 1 ? "" : "s"}</span></div>`;
    if (open) h += havFormHtml(ev, open);
    else h += `<div class="nz-sactions"><button type="button" class="btn nz-big" style="background:#6A1B9A;color:#fff" data-hav-new>+ Vibration measurement</button></div>`;
    h += all.length ? `<div class="nz-slist">${all.slice().sort((a, b) => (b.no || 0) - (a.no || 0)).map(havRowHtml).join("")}</div>` : `<p class="help">No vibration measurements yet. Use this when a HAV meter (e.g. SVANTEK SV103) is on the tool, not the SLM notes.</p>`;
    return h + "</div>";
  }
  function havPaint(ev) {
    if (!ev || !isNoiseEvent(ev)) return;
    const old = document.getElementById("nzHav"), html = havCardHtml(ev);
    const a = document.activeElement, key = a && a.dataset && a.dataset.hav && old && old.contains(a) ? a.dataset.hav : "";
    if (old) old.outerHTML = html;
    else { const after = document.getElementById("nzSlm") || document.getElementById("nzMode") || document.getElementById("nzModeLine"); if (after) after.insertAdjacentHTML("afterend", html); else insertEventCard(html); }
    if (key) { const e = document.querySelector(`#nzHav [data-hav="${key}"]`); if (e) e.focus(); }
    try { C().photos && C().photos.hydrate && C().photos.hydrate(); } catch (e) {}
  }
  function havCur() { const f = document.getElementById("nzHForm"); if (!f) return null; const v = C().view(); const ev = v && C().eventById(v.eventId); const h = havList(ev).find(x => x.id === f.dataset.havId); return h ? { ev, h } : null; }
  function havClick(e) {
    const b = e.target.closest && e.target.closest("[data-hav-new],[data-hav-open],[data-hav-close],[data-hav-save],[data-hav-next],[data-hav-void],[data-hav-unvoid],[data-hav-backslm]");
    if (!b) return false;
    const v = C().view(); const ev = v && C().eventById(v.eventId); if (!ev) return true;
    if (b.hasAttribute("data-hav-new")) { havNew(ev); havPaint(ev); return true; }
    if (b.dataset.havOpen) { havUi.open = b.dataset.havOpen; havPaint(ev); return true; }
    const cur = havCur(); if (!cur) return true; const h = cur.h;
    if (b.dataset.havBackslm) {   /* v48.23.14 quick switcher: back to the SLM reading this tool came from (saved as typed; no confirm) */
      if (h.status !== "void") { const was = h.status; h.status = havDone(h) ? "done" : "draft"; if (was !== h.status) havNote(ev, h, "Status", h.status, "status", was, h.status); }
      havUi.open = null; C().saveQuiet(); g.openTrain(b.dataset.havBackslm); return true;
    }
    if (b.hasAttribute("data-hav-close") || b.hasAttribute("data-hav-save") || b.hasAttribute("data-hav-next")) {
      const need = h.status === "void" ? [] : havNeed(h);
      if (need.length && !b.hasAttribute("data-hav-close") && !confirm("⚠ Vibration " + havNo(h) + " still needs: " + need.join(", ") + ".\n\nOK = save anyway (marked as needing values). Cancel = go back.")) return true;
      if (h.status !== "void") { const was = h.status; h.status = havDone(h) ? "done" : "draft"; if (was !== h.status) havNote(ev, h, "Status", h.status, "status", was, h.status); }
      lsSet("envss-havib-meter", { meterModel: h.meterModel, meterSerial: h.meterSerial, adapter: h.adapter, calDate: h.calDate, calCheck: h.calCheck });
      havUi.open = null; C().saveQuiet();
      if (b.hasAttribute("data-hav-next")) havNew(ev);
      havPaint(ev); return true;
    }
    if (b.hasAttribute("data-hav-void")) { const why = prompt("Reason for voiding vibration " + havNo(h) + "? (kept in the list and the audit log)", ""); if (why == null) return true; if (!why.trim()) { alert("A reason is needed."); return true; } const was = h.status; h.status = "void"; h.voidReason = why.trim(); havNote(ev, h, "Voided", why.trim(), "status", was, "void"); C().saveQuiet(); havPaint(ev); return true; }
    if (b.hasAttribute("data-hav-unvoid")) { h.status = havDone(h) ? "done" : "draft"; h.voidReason = ""; havNote(ev, h, "Used again", "", "status", "void", h.status); C().saveQuiet(); havPaint(ev); return true; }
    return true;
  }
  function havInput(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.hav) return false;
    const cur = havCur(); if (!cur) return true; const { ev, h } = cur, k = el.dataset.hav, val = String(el.value || "").trim();
    if (e.type !== "change" || str(h[k]) === val) return true;
    havNote(ev, h, "Changed " + k, "", k, h[k] || "", val);
    h[k] = val;
    { C().saveQuiet(); const nb = document.getElementById("nzH-need"); if (nb) nb.innerHTML = havNeedHtml(h); }
    return true;
  }
  async function havFile(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.havTake || !el.files || !el.files[0]) return false;
    const cur = havCur(); if (!cur) return true; const { ev, h } = cur, which = el.dataset.havTake, f = el.files[0]; el.value = "";
    const ph = C().photos, host = { id: h.id, eventId: ev.id, photoRefs: h.photoRefs || {} };
    const ref = ph && ph.attach ? await ph.attach(f, host, which === "task" ? "havibTask" : "havibMeter") : "";
    h.photoRefs = host.photoRefs;
    if (which === "task") h.taskPhoto = ref; else h.meterPhoto = ref;
    havNote(ev, h, which === "task" ? "Tool / task photo added" : "SV103 screen photo added", "");
    C().saveQuiet();
    const box = document.getElementById(which === "task" ? "nzH-taskphoto" : "nzH-meterphoto"); if (box) box.innerHTML = havPhotoHtml(h, which);
    try { ph.hydrate && ph.hydrate(); } catch (x) {}
    return true;
  }
  /* summary line for exports / summaries: one row per vibration measurement */
  function havSummary(ev) {
    return havList(ev).map(h => ({ no: havNo(h), status: h.status, date: h.date, meterModel: h.meterModel, meterSerial: h.meterSerial, adapter: h.adapter, calDate: h.calDate, calCheck: h.calCheck,
      tool: h.equipName, makeModel: h.equipMake, toolSerial: h.equipSerial || "", power: h.power, task: h.task, location: h.location, exposureMin: h.exposureMin, a8: h.a8, pts: h.pts, meterTime: h.meterTime, operator: h.operator, notes: h.notes,
      taskPhoto: !!h.taskPhoto, meterPhoto: !!h.meterPhoto, voidReason: h.voidReason || "" }));
  }

  /* ---- new reading (Add SLM measurement / Save & next) ---- */
  function slmNew(ev, prev, opts) {
    const c = C(), db = c.db();
    const ms = meters(ev); if (!ms.length) { alert("Add the sound level meter first."); return null; }
    const day = todayA();
    opts = opts || {};
    if (!preToday(ev)) { alert("Step 1 first: do today's SLM pre-calibration check. New readings are locked until it is done."); return null; }
    { const open = slmOpenIncomplete(ev, prev); if (open) { alert("Reading " + (open.sampleNo || "") + " is not finished (still needed: " + slmReqMissing(open).map(x => x.label).join(", ") + ").\n\nFinish it, or void it with a reason, before adding another reading."); return null; } }
    let mid = (prev && prev.noise.slmId) || lastMeter(ev.id);
    if (!meterById(ev, mid)) mid = (ms.find(m => calOk(mcal(ev, day, m.id).pre)) || ms[0]).id;
    const m = meterById(ev, mid), cal = mcal(ev, day, mid).pre || {};
    const scope = prev ? prev.noise.scope : "";
    /* an empty reading left open earlier on this event is used again (no gaps in the numbers, nothing deleted) */
    let t = slmReadings(ev.id).filter(x => x !== prev && slmEmpty(x) && (x.status === "prepped" || (x.status === "not_used" && x.noise.autoVoid))).sort((a, b) => (a.sampleNo || 0) - (b.sampleNo || 0))[0];
    if (t) {
      if (t.status === "not_used") { t.status = "prepped"; delete t.noise.autoVoid; t.notUsedReason = ""; note(t, "Empty reading used again", "", "status", "not_used", "prepped"); }
      Object.assign(t.noise, { slmId: mid, slmModel: m.model || "", slmClass: m.slmClass || "", equip: { slm: mid }, scope: scope || t.noise.scope || "" });
      t.dosimeterSerial = m.serial || ""; if (cal.calSerial) t.fieldCalibrator = cal.calSerial;
    } else {
      const no = g.nextSampleNo(ev.id, true);
      t = {
        id: g.uid("t"), eventId: ev.id, pouch: String(no), sampleNo: no, trainKind: "noise_static", contaminantId: "NOISE",
        pumpSerial: "", dosimeterSerial: m.serial || "", headId: "", mediaId: "", startFlow: "", endFlow: "", desiredVolumeL: "", minMinutes: "", mode: "static",
        person: { first: "", last: "", sex: "", dob: "", occupation: "", company: "", hours: "", daysOn: "", daysOff: "" },
        rpd: { worn: "", model: "", shaven: "", fit: "" }, hpd: { worn: "", model: "", style: "", classRating: "" },
        location: "", startAt: "", endAt: "", status: "prepped", comments: "", shiftDate: day, shiftKind: "day",
        rejectReason: "", rejectCode: "", photo: "", fieldCalibrator: cal.calSerial || "",
        audit: [{ at: new Date().toISOString(), who: c.who(), action: "Created", detail: "SLM reading (v48.23)" + (prev ? " · Save & next" : "") }],
        noise: { slm23: true, v20: true, method: "slm", scope, slmId: mid, slmModel: m.model || "", slmClass: m.slmClass || "", equip: { slm: mid }, envssNo: String(no), values: {}, octave: {}, hpdAtt: [], src: {} }
      };
      stamp(t.audit[0]);
      db.trains.push(t);
      evNote(ev, "Noise Measurement " + no + " added", "SLM reading" + (scope ? " · " + (scope === "task" ? "Task" : "Area") : "") + " · " + meterText(m), "sample");
    }
    t.noise.req = 1;   /* v48.23.14 lockdown: hard required fields on this reading */
    if (opts.same && opts.from) {
      const f = opts.from.noise || {};
      ["source", "equipName", "equipMake", "equipSerial", "equipTask"].forEach(k => { t.noise[k] = str(f[k]); });
      t.noise.scope = f.scope || t.noise.scope || "";
      t.noise.equipState = ""; t.noise.measPosition = "";
      const ps = opts.reuse ? taskPhotos(f) : [];
      t.noise.taskPhotos = ps.slice(); t.noise.taskPhoto = ps[0] || "";
      if (ps.length) { t.photoRefs = Object.assign({}, t.photoRefs); ps.forEach(r => { const pid = String(r).replace(/^envss-photo:/, ""); const m = (opts.from.photoRefs || {})[pid]; if (m) t.photoRefs[pid] = Object.assign({}, m, { reusedFrom: opts.from.id }); }); }
      t.noise.sameAs = opts.from.id;
      note(t, "Same equipment / task / area", "as reading " + (opts.from.sampleNo || "") + " · " + (ps.length ? "reused " + ps.length + " photo" + (ps.length === 1 ? "" : "s") : "new photos") + " · operational state, position and meter values cleared");
    }
    setLastMeter(ev.id, mid);
    c.saveQuiet();
    return t;
  }
  /* "+ Same equipment / task / area": reuse the last reading's photos, or start with new ones (John, 12 Dec 2026 t1222u) */
  function samePhotoChoice(from) {
    const ps = taskPhotos(from.noise || {});
    if (!ps.length) return Promise.resolve("new");
    return new Promise(res => {
      const d = document.createElement("div"); d.className = "nz-modal"; d.id = "nzSameModal";
      d.innerHTML = `<div class="nz-dialog"><p class="nz-q">Same equipment / task / area as reading ${esc2(from.sampleNo || "")}</p>
        <p class="help">${esc2([from.noise.source, from.noise.equipName, from.noise.equipTask].filter(x => str(x).trim()).join(" · "))}. Operational state, measurement position and the meter values start blank.</p>
        <p class="help">Photos of the equipment / task:</p>
        <div class="nz-btnrow row" style="flex-wrap:wrap"><button type="button" class="btn green" id="nzSameReuse">Reuse last photos (${ps.length})</button><button type="button" class="btn mid" id="nzSameNew">Add new photos</button><button type="button" class="btn ghost" id="nzSameCancel">Cancel</button></div>
        <p class="help">Reuse keeps the same photo files (nothing copied) and you can still add more.</p></div>`;
      document.body.appendChild(d);
      d.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; d.remove(); res(b.id === "nzSameReuse" ? "reuse" : b.id === "nzSameNew" ? "new" : null); });
    });
  }
  async function slmSame(ev, from, cur) {
    const pick = await samePhotoChoice(from); if (!pick) return;
    if (cur) { slmLeave(cur, "next"); C().saveQuiet(); }
    const t = slmNew(ev, cur || null, { same: true, from, reuse: pick === "reuse" }); if (!t) return;
    g.openTrain(t.id);
    setTimeout(() => { const e = document.getElementById("nzS-equipState"); if (e) { e.scrollIntoView({ block: "center" }); try { e.focus(); } catch (x) {} } }, 60);
  }
  /* leaving a reading: an untouched one is marked not used (record kept, off the COC, not counted); a complete one is saved */
  /* v48.23.14 quick switcher (John, 12 Dec 2026 t1224u/t1225u): "+ Log HAVIB for this tool" on an SLM reading. The reading is
     already saved as typed; an unfinished one (lockdown readings) stays a draft after a clear warning and still blocks the next
     SLM reading until it is finished or voided. A new V## on the same event gets the area (source), tool name, make / model,
     serial and task, and a "← Back to SLM reading" button. Nothing is copied into the noise sample numbering. */
  function slmToHav(t) {
    if (!t || !isSlm23(t)) return null;
    const n = t.noise, ev = evOf(t); if (!ev) return null;
    if (!str(n.equipName).trim() && !str(n.equipTask).trim()) {
      alert("Enter the equipment / tool name (and task) on this reading first, so the vibration measurement can be filled in from it.");
      const el = document.getElementById("nzS-equipName"); if (el) { try { el.scrollIntoView({ block: "center" }); el.focus(); } catch (x) {} }
      return null;
    }
    const miss = t.status !== "not_used" && reqd(t) ? slmReqMissing(t) : [];
    if (miss.length && !confirm("Reading " + (t.sampleNo || "") + " is kept as a draft: everything typed is saved.\nStill needed to finish it: " + miss.map(x => x.label).join(", ") + ".\nIt must be finished (or voided with a reason) before another SLM reading can be added.\n\nOK = keep it as a draft and log HAVIB for this tool.\nCancel = stay and finish the reading.")) { slmReqGate(t); return null; }
    slmLeave(t, "havib");
    const h = havNew(ev, { equipName: n.equipName, equipMake: n.equipMake, equipSerial: n.equipSerial, location: n.source, task: n.equipTask, fromSlm: t.id, fromSlmNo: t.sampleNo || t.pouch || "" });
    note(t, "Log HAVIB for this tool", havNo(h) + " opened with this reading's tool / area / task" + (miss.length ? " · reading kept as a draft (still needed: " + miss.map(x => x.label).join(", ") + ")" : ""));
    C().saveQuiet();
    g.openEvent(ev.id);
    setTimeout(() => { const f = document.getElementById("nzHForm") || document.getElementById("nzHav"); if (f) { try { f.scrollIntoView({ block: "start" }); } catch (x) {} } }, 80);
    return h;
  }
  function slmLeave(t, how) {
    if (!t || !isSlm23(t)) return;
    if (slmEmpty(t)) { if (t.status === "prepped") { t.status = "not_used"; t.notUsedReason = "Empty SLM reading (opened, nothing entered)"; t.noise.autoVoid = true; note(t, "Marked not used", "empty SLM reading, nothing entered", "status", "prepped", "not_used"); } return; }
    slmDerive(t);
    if (!t.noise.savedAt && (how === "next" || how === "done" || slmComplete(t))) { t.noise.savedAt = new Date().toISOString(); note(t, "Reading saved", (how === "next" ? "Save & next" : how === "done" ? "Done" : "left the screen") + " · " + (slmComplete(t) ? "complete" : "values still needed")); }
  }

  /* ---- reading screen ---- */
  function slmPageHtml(t) {
    const ev = evOf(t), n = t.noise, task = n.scope === "task";
    const ms = meters(ev), m = meterById(ev, n.slmId);
    const count = slmReadings(ev.id).filter(x => !(x.status === "not_used" && slmEmpty(x))).length;
    const audit = t.audit || [];
    let h = `<div class="wrap nz-slm" id="nzS" data-slm-id="${esc2(t.id)}">
      <div class="row"><button type="button" class="btn ghost back-ctl" data-slm-back>← ${esc2(ev.code || "Event")}</button><span class="muted grow" style="text-align:right">${count} reading${count === 1 ? "" : "s"}</span></div>
      <h2 class="brand-type" style="margin:8px 0 4px;color:var(--navy)">SLM reading ${esc2(t.sampleNo || t.pouch || "")}</h2>
      <div class="filters nz-scope">${[["area", "Area reading"], ["task", "Task reading"]].map(([v, l]) => `<button type="button" class="chip nz-scopebtn ${n.scope === v ? "on" : ""}" data-slm-scope="${v}">${l}</button>`).join("")}</div>`;
    if (t.status === "not_used" && !n.autoVoid) h += `<div class="nz-prompt" id="nzS-voided"><strong>Voided</strong><p class="help">${esc2(t.voidReason || t.notUsedReason || "")}. Kept in the list and the audit log, left off the results.</p></div>`;
    if (!n.scope) return h + `<p class="help">Choose Area reading or Task reading.</p>${slmFootHtml(t, audit)}</div>`;
    const cal = m && n.date ? mcal(ev, n.date, m.id).pre : m ? mcal(ev, todayA(), m.id).pre : null;
    h += `<label>SLM used</label><select id="nzS-meter" data-slm-meter>${ms.map(x => `<option value="${esc2(x.id)}" ${x.id === n.slmId ? "selected" : ""}>${esc2(meterText(x))}</option>`).join("")}${!m ? `<option value="" selected>— pick —</option>` : ""}</select>
      <p class="help" id="nzS-cal">${m ? (calOk(cal) ? "Pre-cal " + (calRes(cal).pass ? "PASS" : "FAIL") + " " + esc2(hm(cal.at)) : '<span class="nz-bad">No pre-cal check for this SLM on this day.</span>') : ""}</p>
      <div id="nzS-photo">${slmPhotoHtml(t, "screen")}</div>
      <div class="nz-grid2 nz-sfields">
        <div><label>Date</label><input type="date" id="nzS-date" data-slm="date" value="${esc2(n.date || "")}"></div>
        <div><label>SLM record ID</label><input id="nzS-recordId" data-slm="recordId" value="${esc2(n.recordId || "")}" placeholder="e.g. 261110 001" autocomplete="off"></div>
        <div><label>Start time</label><input type="time" step="1" id="nzS-startTime" data-slm="startTime" value="${esc2(n.startTime || "")}"></div>
        <div><label>Stop time</label><input type="time" step="1" id="nzS-stopTime" data-slm="stopTime" value="${esc2(n.stopTime || "")}"></div>
        <div><label>Duration (mm:ss)</label><input id="nzS-duration" data-slm="duration" value="${esc2(n.duration || "")}" placeholder="from start / stop" autocomplete="off"></div>
        <div><label>Overload %</label><input id="nzS-overload" data-slm="overload" inputmode="decimal" value="${esc2(n.overload || "")}" placeholder="e.g. 0.0"></div>
      </div>
      <div class="nz-grid3 nz-svals">${S_MAIN.map(k => slmValHtml(t, k)).join("")}</div>
      <details class="nz-smore" ${S_MORE.some(k => sv(t, k)) ? "open" : ""}><summary>More values (optional)</summary><div class="nz-grid3">${S_MORE.map(k => slmValHtml(t, k)).join("")}</div></details>
      <label>${task ? "Task / noise source" : "Noise description / source"}</label><div class="combo nz-combo"><input id="nzS-source" data-slm="source" data-nz-sug="source" autocomplete="off" value="${esc2(n.source || "")}" placeholder="${task ? "e.g. Operating angle grinder" : "e.g. Two extraction fans running"}"><div class="suggest"></div></div>
      ${slmEquipHtml(t)}
      <div id="nzS-follow">${slmFollowHtml(t)}</div>
      <div id="nzS-checks">${slmChecksHtml(t)}</div>
      <label class="check-row nz-camopt"><input type="checkbox" data-slm-camopt ${camAfterNext() ? "checked" : ""}> Open the camera after Save &amp; next</label>
      <div id="nzS-need">${slmNeedHtml(t)}</div>
      <div id="nzS-req">${slmReqHtml(t)}</div>
      <div class="nz-sbar"><button type="button" class="btn ghost" data-slm-done>Done</button><button type="button" class="btn green nz-big${slmBlockers(t).length && t.status !== "not_used" ? " nz-blocked" : ""}" data-slm-next>Save &amp; next</button><button type="button" class="btn mid nz-same" data-slm-same>+ Same equipment / task / area</button></div>`;
    return h + slmFootHtml(t, audit) + "</div>";
  }
  /* v48.23.14 (John, 11 Dec 2026, after Austal 0019404-HHMP-003): the equipment / tool and task behind each reading, and a
     photo of it, have their own fields (they were going into the notes or separate camera photos). Stored on t.noise
     (equipName, equipMake, equipTask, taskPhoto); older readings simply have none. Photos use the same store / Supabase /
     Drive path as the meter photo, named _task_ (e.g. 0019404-HHMP-003_N01_task_1.jpg). */
  function slmEquipHtml(t) {
    const n = t.noise;
    return `<div class="nz-prompt nz-equip" id="nzS-equip"><strong>Equipment / tool and task</strong>
      <div class="row nz-plate" style="gap:8px;flex-wrap:wrap;align-items:center"><label class="btn ghost">📷 Scan nameplate<input type="file" accept="image/*" capture="environment" data-slm-take="plate" hidden></label><span class="help" id="nzS-platest">${esc2(plateMsg(t))}</span></div>
      <div class="nz-grid2"><div><label>Equipment / tool name${rq(t, "equipName")}</label><input id="nzS-equipName" data-slm="equipName" autocomplete="off" value="${esc2(n.equipName || "")}" placeholder="e.g. Air powered grinder"></div>
      <div><label>Make / model</label><input id="nzS-equipMake" data-slm="equipMake" autocomplete="off" value="${esc2(n.equipMake || "")}" placeholder="e.g. Makita GA9020"></div>
      <div><label>Equipment serial</label><input id="nzS-equipSerial" data-slm="equipSerial" autocomplete="off" value="${esc2(n.equipSerial || "")}" placeholder="from the nameplate"></div>
      <div><label>Task / activity${rq(t, "equipTask")}</label><input id="nzS-equipTask" data-slm="equipTask" autocomplete="off" value="${esc2(n.equipTask || "")}" placeholder="e.g. Grinding weld on deck plate"></div></div>
      <label>Operational state${rq(t, "equipState")}</label><input id="nzS-equipState" data-slm="equipState" autocomplete="off" value="${esc2(n.equipState || "")}" placeholder="e.g. Running / full load">
      <div class="filters nz-chips">${STATE_CHIPS.map(v => `<button type="button" class="chip ${n.equipState === v ? "on" : ""}" data-slm-chip="equipState" data-v="${esc2(v)}">${esc2(v)}</button>`).join("")}</div>
      <label>Measurement position${rq(t, "measPosition")}</label><input id="nzS-measPosition" data-slm="measPosition" autocomplete="off" value="${esc2(n.measPosition || "")}" placeholder="e.g. Operator ear, 1 m from the tool">
      <div class="filters nz-chips">${POS_CHIPS.map(v => `<button type="button" class="chip ${n.measPosition === v ? "on" : ""}" data-slm-chip="measPosition" data-v="${esc2(v)}">${esc2(v)}</button>`).join("")}</div>
      <div id="nzS-taskphoto">${slmPhotoHtml(t, "task")}</div>
      <div class="nz-havlink"><button type="button" class="btn nz-big" style="background:#6A1B9A;color:#fff" data-slm-havib>+ Log HAVIB for this tool</button><p class="help">Opens a new vibration measurement (V##) on this event with the area, tool, make / model, serial and task already filled in.</p></div></div>`;
  }
  const slmMissing = t => S_MAIN.filter(k => num(sv(t, k)) == null);
  const rq = (t, k) => reqd(t) && !str((t.noise || {})[k]).trim() ? ' <span class="nz-req">required</span>' : "";
  function slmReqHtml(t) {
    if (slmUi.reqShow !== t.id || t.status === "not_used" || !reqd(t)) return "";
    const miss = slmReqMissing(t); if (!miss.length) return "";
    return `<div class="nz-need nz-reqlist" id="nzS-reqlist"><strong>Required before this reading can be saved or another added:</strong><ul>${miss.map(m => `<li data-req="${m.k}">${esc2(m.label)}</li>`).join("")}</ul>${ocrOf(t, "screen").state === "reading" ? '<p class="help">The meter photo is still being read: wait a moment, or type the values.</p>' : ""}<p class="help">Aborted reading? Tap <em>Void reading</em> below and give a reason.</p></div>`;
  }
  function slmPaintReq(t) { const b = document.getElementById("nzS-req"); if (b) { const h = slmReqHtml(t); if (b.innerHTML !== h) b.innerHTML = h; } }
  function slmReqGate(t) {   /* hard gate (readings with t.noise.req): true = may go on */
    if (t.status === "not_used" || !reqd(t)) return true;
    const miss = slmReqMissing(t); if (!miss.length) return true;
    slmUi.reqShow = t.id; slmPaintReq(t);
    const el = document.querySelector(miss[0].sel);
    if (el) { try { el.scrollIntoView({ block: "center" }); } catch (e) {} const f = el.matches("input,select,textarea") ? el : el.querySelector("input:not([type=file]),select,button"); try { f && f.focus(); } catch (e) {} el.classList.add("nz-flash"); setTimeout(() => el.classList.remove("nz-flash"), 1600); }
    note(t, "Save blocked: required fields missing", miss.map(x => x.label).join(", "));
    return false;
  }
  function slmPaintTask(t) { if (curTrain() !== t) return; const b = document.getElementById("nzS-taskphoto"); if (b) b.innerHTML = slmPhotoHtml(t, "task"); try { C().photos && C().photos.hydrate && C().photos.hydrate(); } catch (e) {} }
  const plateMsg = t => { const o = ocrOf(t, "plate"); return o.state === "reading" ? "Reading the nameplate…" : o.state === "done" ? "Read from the nameplate: " + o.got + ". Check against the plate." : o.state === "none" ? "Nothing read from the nameplate: type the details." : o.state === "failed" ? "Nameplate could not be read (" + (o.error || "") + "): type the details." : "Fills make / model and serial from a photo of the plate."; };
  async function plateText(file) {
    let txt = "";
    try { const v = await visionText(file); if (v && v.text) txt = v.text; } catch (e) {}
    if (parsePlate(txt).any) return txt;
    const F = g.envssFit;
    if (F && F.deviceReadPasses) { const pre = await smoothDownscale(file, 1600); const res = await F.deviceReadPasses(pre, [{ edge: 1400, psm: "6" }, { edge: 1000, psm: "11" }], arr => parsePlate(arr.map(a => linesFromWords(a.words) || a.text).join("\n")).serial !== ""); return txt + "\n" + res.map(r => linesFromWords(r.words) || r.text).join("\n"); }
    const T = await loadTess(); const r = await T.recognize(await smoothDownscale(file, 1400), "eng"); return txt + "\n" + str(r && r.data && r.data.text);
  }
  async function plateRead(t, file) {
    setOcr(t, "plate", { state: "reading" }); const st0 = document.getElementById("nzS-platest"); if (st0 && curTrain() === t) st0.textContent = plateMsg(t);
    try {
      const p = parsePlate(await (g.ENVSS_PLATE_TEXT ? g.ENVSS_PLATE_TEXT(file) : plateText(file))), n = t.noise, got = [];
      const fill = (k, v, lbl) => { if (!v) return; if (str(n[k]).trim() && n.src && n.src[k] === "manual") return; const was = str(n[k]); n[k] = v; n.src = n.src || {}; n.src[k] = "plate"; got.push(lbl + " " + v); note(t, "Read from nameplate", lbl + " " + v, "noise." + k, was, v); };
      fill("equipMake", [p.make, p.model].filter(Boolean).join(" "), "make / model"); fill("equipSerial", p.serial, "serial");
      if (!str(n.equipName).trim() && p.make) fill("equipName", p.make + (p.model ? " " + p.model : ""), "equipment");
      setOcr(t, "plate", { state: got.length ? "done" : "none", got: got.join(", ") });
    } catch (e) { setOcr(t, "plate", { state: "failed", error: String(e && e.message || e) }); }
    C().saveQuiet();
    if (curTrain() === t) { slmFillInputs(t); const st = document.getElementById("nzS-platest"); if (st) st.textContent = plateMsg(t); }
  }
  /* v48.23.14: Save & next / Done no longer go through quietly with blank LAeq / LCeq / LCpeak (Ben tapped through 80 of them) */
  function slmBlankOk(t, how) {
    if (t.status === "not_used") return true;
    const miss = slmMissing(t); if (!miss.length) return true;
    const os = ocrOf(t, "screen");
    if (os.state === "reading") { slmUi.watch = slmUi.watch || {}; slmUi.watch[t.id] = 1; return true; }   /* the warning comes when the read finishes */
    const why = t.noise.photo ? (os.state === "none" || os.state === "partial" ? "The meter photo did not give " : os.state === "failed" ? "The meter photo could not be read, so no " : "Not read from the photo and not typed: ") : "No meter photo and not typed: ";
    return confirm("⚠ Reading " + (t.sampleNo || "") + ": " + why + miss.join(", ") + ".\n\nType them from the meter screen, or retake the photo closer and straight on.\n\nOK = " + (how === "done" ? "finish" : "save and go to the next reading") + " anyway (it stays marked 'values still needed').\nCancel = go back and enter them.");
  }
  function slmMissBanner() {
    let el = document.getElementById("nzMissBanner"); const list = Object.keys(slmUi.missed || {});
    if (!list.length) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "nzMissBanner"; el.className = "nz-missbanner"; el.style.cssText = "position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;background:#FDECEA;border:2px solid #C62828;color:#7F1D1D;border-radius:10px;padding:10px 12px;box-shadow:0 4px 16px rgba(0,0,0,.25);font-size:15px"; document.body.appendChild(el); }
    el.innerHTML = list.map(id => { const x = slmUi.missed[id]; return `<div style="margin:2px 0"><b>⚠ Reading ${esc2(x.no)}:</b> the meter photo did not give ${esc2(x.miss.join(", "))}. <button type="button" class="btn mid" data-slm-missopen="${esc2(id)}">Open and type them</button></div>`; }).join("") + `<button type="button" class="btn ghost" data-slm-missclose style="margin-top:4px">Later</button>`;
  }
  function slmFollowHtml(t) {
    const n = t.noise, la = num(sv(t, "LAeq")), pk = num(sv(t, "LCpeak")), want = needSpec(t), open = want || slmUi.specOpen === t.id || anySpec(t);
    let h = "";
    if (needExtent(t)) h += `<div class="nz-prompt" id="nzS-extent"><strong>${n.scope === "task" ? "Task LAeq at or above 85 dB(A): extent and distance" : "Affected area (LAeq ≥ 85 dB(A))"}</strong>${hasExtent(t) ? "" : ' <span class="nz-req">required</span>'}
      <div class="nz-grid2"><div><label>Extent of affected area</label><input id="nzS-extentTxt" data-slm="extent" value="${esc2(n.extent || "")}" placeholder="e.g. entire bay / around the fan" autocomplete="off"></div><div><label>Distance (m)</label><input id="nzS-extentDistance" data-slm="extentDistance" inputmode="decimal" value="${esc2(n.extentDistance || "")}" placeholder="e.g. 2"></div></div>
      <p class="help">Needed before Save &amp; next (or void the reading with a reason).</p></div>`;
    if (!open) return h + `<p class="help"><button type="button" class="linkish" data-slm-spec>+ Add spectrum (optional)</button></p>`;
    return h + `<div class="${want ? "nz-prompt" : "nz-specopt"}" id="nzS-specbox"><strong>${want ? "Spectrum Table photo needed" : "Spectrum (optional)"}</strong>${want && !hasSpec(t) ? ' <span class="nz-req">required</span>' : ""}
      <p class="help">${want ? (pk != null && pk >= 140 ? "LCpeak ≥ 140 dB(C). " : "") + (la != null && la > 110 ? "LAeq > 110 dB(A). " : "") + "Photograph the meter's Spectrum Table. " : ""}The photo fills the LZeq octave bands. If a band does not read, type it from the screen.${want ? " The photo is needed before Save &amp; next (or void the reading with a reason)." : " Optional: never needed to save."}</p>
      <div id="nzS-specphoto">${slmPhotoHtml(t, "spectrum")}</div>
      ${Object.keys(n.octUnsure || {}).length ? `<p class="nz-warn" id="nzS-specunsure">Check against the screen: ${SLM_BANDS.filter(b => n.octUnsure[b]).map(b => bandLabel(b) + " (photo read " + n.octUnsure[b].map(esc2).join(" or ") + ")").join(", ")}.</p>` : ""}
      <div class="nz-grid4">${SLM_BANDS.map(b => `<div${(n.octUnsure || {})[b] ? ' class="nz-unsure"' : ""}><label>${bandLabel(b)}${(n.octUnsure || {})[b] ? " ⚠" : ""}</label><input id="nzS-band-${b.replace(".", "_")}" data-slm="band.${b}" inputmode="decimal" value="${esc2(n.octave[b] || "")}"${n.spectrumPhoto ? "" : ' disabled placeholder="photo first"'}></div>`).join("")}</div>
      ${n.spectrumPhoto ? "" : `<p class="help">Take the photo first. If it does not read, type the bands from the screen.</p>`}
      ${Object.keys(n.octUnsure || {}).length ? `<button type="button" class="btn ghost" data-slm-specok>Flagged values match the screen</button>` : ""}</div>`;
  }
  function slmPaintFollow(t) {
    const b = document.getElementById("nzS-follow"); if (!b || curTrain() !== t) return;
    const a = document.activeElement, key = a && a.dataset && a.dataset.slm && b.contains(a) ? a.dataset.slm : "";
    b.innerHTML = slmFollowHtml(t);
    if (key) { const e = b.querySelector(`[data-slm="${key}"]`); if (e) { e.focus(); try { const L = e.value.length; e.setSelectionRange(L, L); } catch (x) {} } }
    try { C().photos && C().photos.hydrate && C().photos.hydrate(); } catch (e) {}
  }
  function slmFootHtml(t, audit) {
    return `<div class="footer-actions">${t.status === "not_used" ? `<button class="btn ghost" type="button" data-slm-unvoid>Un-void this reading</button>` : `<button class="btn ghost" type="button" data-slm-void>Void reading</button>`}<button class="btn danger" id="btnDelete" type="button" onclick="event.stopPropagation(); deleteSample('${esc2(t.id)}')">Delete reading</button></div>
      <details class="nz-saudit"><summary class="brand-type">Audit log</summary>${audit.length ? `<div class="card">${audit.slice().reverse().map(a => `<div class="muted" style="margin-bottom:6px">${esc2(g.fmtTime ? g.fmtTime(a.at) : a.at)} · ${esc2(a.who || "")} · ${esc2(a.action)}${a.detail ? " · " + esc2(a.detail) : ""}</div>`).join("")}</div>` : `<p class="muted">No edits yet.</p>`}</details>`;
  }
  function slmValHtml(t, k) {
    const x = (t.noise.values || {})[k] || {};
    const req = k === "LAeq" && !str(x.v).trim();
    return `<div class="nz-val"><label>${S_VAL[k]}${req ? ' <span class="nz-req">required</span>' : ""}</label><input id="nzS-${k}" data-slm="values.${k}" inputmode="decimal" value="${esc2(x.v || "")}" placeholder="${k === "LAeq" ? "e.g. 85.4" : ""}">${x.src === "corrected" ? `<p class="help nz-orig">Photo read ${esc2(x.ocr || "nothing")}</p>` : ""}</div>`;
  }
  function slmPhotoHtml(t, which) {
    const n = t.noise, ref = which === "spectrum" ? n.spectrumPhoto : which === "task" ? n.taskPhoto : n.photo, ph = C().photos;
    const label = which === "spectrum" ? "Photo of the Spectrum Table" : which === "task" ? "📷 Equipment / task photo" : "📷 Photo of the meter screen";
    if (which === "task") { const ps = taskPhotos(n), pidOf = r => String(r).replace(/^envss-photo:/, "");
      return ps.length ? `<div class="nz-gallery" id="nzS-gallery">${ps.map((r, i) => `<figure class="nz-gfig" data-nz-photo="task">${ph && ph.imgTag ? ph.imgTag(r, label + " " + (i + 1)) : ""}<figcaption>${i + 1}${((t.photoRefs || {})[pidOf(r)] || {}).reusedFrom ? " · reused" : ""}<button type="button" class="nz-gdel" data-slm-tdel="${i}" aria-label="Remove photo ${i + 1}">✕</button></figcaption></figure>`).join("")}</div>
        <label class="btn ghost">+ Add photo<input type="file" accept="image/*" capture="environment" data-slm-take="task" hidden></label>`
      : `<label class="btn mid nz-take">${label}<input type="file" accept="image/*" capture="environment" data-slm-take="task" hidden></label><p class="help">Separate from the meter screen photo: the tool, the task and where it is. You can add several.</p>`; }
    const os = ocrOf(t, which);
    const st = os.state === "reading" ? `<p class="help nz-ocrst">Reading the photo… you can carry on (Save &amp; next does not wait).</p>`
      : os.state === "failed" ? `<p class="nz-warn nz-ocrst">${os.error === "offline" ? "No signal: the photo is saved. Type the values, or tap Read again when online." : "The photo could not be read (" + esc2(os.error) + "). Type the values."}</p>`
      : os.state === "none" ? `<p class="nz-warn nz-ocrst nz-ocrblank" style="font-weight:700;border:2px solid #C62828;padding:8px;border-radius:8px">⚠ Nothing read from this photo: LAeq, LCeq and LCpeak are still blank. Type them from the meter screen, or retake the photo closer and straight on (no glare).</p>`
      : os.state === "partial" ? `<p class="nz-warn nz-ocrst nz-ocrblank" style="font-weight:700;border:2px solid #C62828;padding:8px;border-radius:8px">⚠ Not read from this photo: ${esc2((os.miss || []).join(", "))}. Type ${(os.miss || []).length === 1 ? "it" : "them"} from the meter screen, or retake the photo.</p>`
      : os.state === "done" ? `<p class="help nz-ocrst">${os.n} value${os.n === 1 ? "" : "s"} read from the photo. Check them against the screen.</p>` : "";
    if (!ref) return `<label class="btn ${which === "spectrum" ? "mid" : "orange nz-big"} nz-take">${label}<input type="file" accept="image/*" capture="environment" data-slm-take="${which}" hidden></label>${st}`;
    return `<div class="nz-photo" data-nz-photo="${which}">${ph && ph.imgTag ? ph.imgTag(ref, label) : ""}</div>
      <div class="row" style="gap:8px;margin-top:6px;flex-wrap:wrap"><label class="btn ghost">Retake<input type="file" accept="image/*" capture="environment" data-slm-take="${which}" hidden></label>${os.state !== "reading" ? `<button type="button" class="btn ghost" data-slm-reread="${which}">Read again</button>` : ""}</div>${st}`;
  }
  function slmChecksHtml(t) {
    const fl = slmFlags(t);
    return fl.length ? `<div class="nz-checks"><ul>${fl.map(f => `<li class="nz-${f.sev}" data-flag="${f.k}">${esc2(f.text)}</li>`).join("")}</ul></div>` : `<p class="help nz-okline">No checks raised.</p>`;
  }
  /* targeted updates (no full screen render while typing) */
  function slmNeedHtml(t) {
    const need = t.status === "not_used" ? [] : toFollow(t).map(x => x === "spectrum" ? specGap(t) : "affected-area extent + distance");
    return need.length ? `<div class="nz-need"><strong>Still needed before Save &amp; next:</strong> ${need.join(", ")}. <span class="help">Or tap <em>Void reading</em> below and give a reason.</span></div>` : "";
  }
  function slmPaintChecks(t) {
    const b = document.getElementById("nzS-checks"); if (b) b.innerHTML = slmChecksHtml(t);
    const nd = document.getElementById("nzS-need"); if (nd) { const h = slmNeedHtml(t); if (nd.innerHTML !== h) nd.innerHTML = h; }
    const nx = document.querySelector("#nzS [data-slm-next]"); if (nx) nx.classList.toggle("nz-blocked", !!((slmBlockers(t).length || (reqd(t) && slmReqMissing(t).length)) && t.status !== "not_used"));
    slmPaintReq(t);
  }
  function slmPaintPhoto(t) {
    if (curTrain() !== t) return;
    ["screen", "spectrum"].forEach(w => { const b = document.getElementById(w === "spectrum" ? "nzS-specphoto" : "nzS-photo"); if (b) b.innerHTML = slmPhotoHtml(t, w); });
    try { C().photos && C().photos.hydrate && C().photos.hydrate(); } catch (e) {}
  }
  function slmFillInputs(t) {
    if (curTrain() !== t) return;
    const n = t.noise, a = document.activeElement;
    document.querySelectorAll("#nzS [data-slm]").forEach(el => {
      if (el === a) return;
      const p = el.dataset.slm;
      const v = p.startsWith("values.") ? sv(t, p.slice(7)) : p.startsWith("band.") ? str(n.octave[p.slice(5)]) : str(n[p]);
      if (el.value !== v) el.value = v;
    });
    const lab = document.querySelector("#nzS-LAeq") && document.querySelector("#nzS-LAeq").closest(".nz-val").querySelector(".nz-req");
    if (lab) lab.style.display = sv(t, "LAeq") ? "none" : "";
    slmPaintFollow(t); slmPaintPhoto(t); slmPaintChecks(t);
  }
  function slmInput(e) {
    const el = e.target; if (!el || !el.dataset) return false;
    if (el.dataset.slmf) { slmUi.draft[el.dataset.slmf] = el.value; return true; }
    if (el.dataset.slmc) {
      slmUi.calDraft[el.dataset.slmc] = el.value.trim();
      const r = document.getElementById("nzSlmCalRes"), dev = calRes(slmUi.calDraft);
      if (r) { r.className = dev ? (dev.pass ? "nz-pass" : "nz-bad") : "help"; r.textContent = dev ? (dev.pass ? "PASS" : "FAIL") + " · off by " + (dev.dev > 0 ? "+" : "") + dev.dev + " dB (limit ±" + DRIFT_LIMIT + " dB)" : "Pass / fail shows once both levels are in."; }
      if (el.dataset.slmc === "ref") document.querySelectorAll("[data-slm-ref]").forEach(b => b.classList.toggle("on", b.dataset.slmRef === el.value.trim()));
      return true;
    }
    if (!el.dataset.slm) return false;
    const t = curTrain(); if (!isSlm23(t)) return true;
    const n = t.noise, p = el.dataset.slm, v = el.value.trim();
    n.src = n.src || {};
    if (p.startsWith("values.")) { const k = p.slice(7), x = n.values[k] || {}; if (str(x.v) !== v) n.values[k] = x.src === "ocr" || x.src === "corrected" ? { v, src: "corrected", ocr: x.ocr, by: C().who(), at: new Date().toISOString() } : { v, src: "manual" }; n.src[k] = n.values[k].src; }
    else if (p.startsWith("band.")) { n.octave[p.slice(5)] = v; n.src[p] = "manual"; if (n.octUnsure && n.octUnsure[p.slice(5)]) { delete n.octUnsure[p.slice(5)]; const w = document.querySelector(`[data-slm="${p}"]`); if (w && w.parentNode) { w.parentNode.classList.remove("nz-unsure"); const l = w.parentNode.querySelector("label"); if (l) l.textContent = bandLabel(p.slice(5)); } } }
    else { if (str(n[p]) !== v) { n[p] = v; n.src[p] = "manual"; } }
    if ((p === "startTime" || p === "stopTime" || p === "date") && n.src.duration !== "manual") {
      const d = slmDurSec(n); if (d != null && d > 0) { n.duration = mmss(d); n.src.duration = "auto"; const de = document.getElementById("nzS-duration"); if (de && de !== document.activeElement) de.value = n.duration; }
    }
    if (p === "values.LAeq") { const b = el.closest(".nz-val") && el.closest(".nz-val").querySelector(".nz-req"); if (b) b.style.display = v ? "none" : ""; }
    if (e.type === "change") {
      slmDerive(t); C().saveQuiet(); slmPaintChecks(t);
      const sig = [needSpec(t), needExtent(t), specGap(t), hasExtent(t)].join();
      if (p.startsWith("values.") || p === "extent" || p === "extentDistance" || p.startsWith("band.")) { const b = document.getElementById("nzS-follow"); if (b && b.dataset.sig !== sig) { slmPaintFollow(t); b.dataset.sig = sig; } }
    }
    return true;
  }
  function slmVoid(t, why) {
    const was = t.status; t.status = "not_used"; t.voided = true; t.notUsedReason = t.voidReason = str(why).trim() || "Voided"; delete t.noise.autoVoid;
    note(t, "Reading voided", t.voidReason, "status", was, "not_used"); C().saveQuiet();
  }
  /* what still stops this reading from being finished (Save & next / Done) */
  function slmBlockers(t) {
    return toFollow(t).map(x => x === "spectrum" ? specGap(t).replace(/^./, c => c.toUpperCase()) + " (LCpeak ≥ 140 dB(C) or LAeq > 110 dB(A))" : "Affected-area extent and distance (LAeq ≥ 85 dB(A))");
  }
  function slmBlocked(t) {
    const need = slmBlockers(t); if (!need.length || t.status === "not_used") return false;
    const tgt = document.getElementById(toFollow(t)[0] === "spectrum" ? "nzS-specbox" : "nzS-extent");
    if (tgt) { tgt.scrollIntoView({ block: "center" }); tgt.classList.add("nz-flash"); setTimeout(() => tgt.classList.remove("nz-flash"), 1600); }
    if (!confirm("Reading " + (t.sampleNo || "") + " still needs:\n• " + need.join("\n• ") + "\n\nOK = void this reading (kept in the list and the audit log) and carry on.\nCancel = go back and add them.")) return true;
    const why = prompt("Reason for voiding reading " + (t.sampleNo || "") + "?", ""); if (why == null || !why.trim()) { alert("A reason is needed to void a reading."); return true; }
    slmVoid(t, why); return false;
  }
  function slmOpenCamera() { const i = document.querySelector('#nzS [data-slm-take="screen"]'); if (i) { try { i.click(); } catch (e) {} } }
  function slmClick(e) {
    const mb = e.target.closest && e.target.closest("[data-slm-missopen],[data-slm-missclose]");
    if (mb) { if (mb.dataset.slmMissopen) { const id = mb.dataset.slmMissopen; delete (slmUi.missed || {})[id]; slmMissBanner(); g.openTrain(id); } else { slmUi.missed = {}; slmMissBanner(); } return true; }
    const jb = e.target.closest && e.target.closest("[data-nz-jump],[data-nz-blockclose]");
    if (jb) { const m = document.getElementById("nzBlockModal"); if (m) m.remove(); if (jb.dataset.nzJump != null) jumpTo(jb.dataset.nzJump, jb.dataset.nzJumptrain); return true; }
    if (havClick(e)) return true;
    const b = e.target.closest && e.target.closest("[data-slm-mode],[data-slm-mode-change],[data-slm-meter-save],[data-slm-formcancel],[data-slm-medit],[data-slm-addmeter],[data-slm-cal],[data-slm-ref],[data-slm-calsave],[data-slm-calcancel],[data-slm-new],[data-slm-open],[data-slm-all],[data-slm-other],[data-slm-scope],[data-slm-next],[data-slm-done],[data-slm-back],[data-slm-reread],[data-slm-camopt],[data-slm-spec],[data-slm-specok],[data-slm-void],[data-slm-unvoid],[data-slm-jumpcal],[data-slm-gateopen],[data-slm-same],[data-slm-same-ev],[data-slm-chip],[data-slm-tdel],[data-slm-havib]");
    if (!b) return false;
    const c = C(), v = c.view();
    if (b.hasAttribute("data-slm-camopt")) { lsSet("envss-slm-camera-next", !!b.checked); return true; }
    if (v.page === "event" || b.hasAttribute("data-slm-mode")) {
      const ev = c.eventById(v.eventId); if (!ev) return true;
      if (b.dataset.slmMode) { const was = ev.noiseMode || ""; ev.noiseMode = b.dataset.slmMode; evNote(ev, "Noise measured by", ev.noiseMode === "slm" ? "Measurement by SLM" : "Dose badge", "noiseMode", was, ev.noiseMode); slmUi.form = null; c.saveQuiet(); c.render(); return true; }
      if (b.hasAttribute("data-slm-mode-change")) { if (!confirm("Change how noise is measured on this event? Nothing already recorded is removed.")) return true; const was = ev.noiseMode; ev.noiseMode = ""; evNote(ev, "Noise measured by", "changed (choose again)", "noiseMode", was, ""); c.saveQuiet(); c.render(); return true; }
      if (b.hasAttribute("data-slm-addmeter")) { slmUi.form = "new"; slmUi.draft = {}; slmUi.cal = null; slmRepaintEvent(); return true; }
      if (b.dataset.slmMedit) { const m = meterById(ev, b.dataset.slmMedit); if (!m) return true; slmUi.form = m.id; slmUi.draft = { slmClass: m.slmClass || "", model: m.model || "", serial: m.serial || "", labCal: m.labCal || "" }; slmUi.cal = null; slmRepaintEvent(); return true; }
      if (b.hasAttribute("data-slm-formcancel")) { slmUi.form = null; slmUi.draft = {}; slmRepaintEvent(); return true; }
      if (b.hasAttribute("data-slm-meter-save")) {
        document.querySelectorAll("#nzSlmForm [data-slmf]").forEach(x => { slmUi.draft[x.dataset.slmf] = x.value; });
        const d = slmUi.draft, model = str(d.model).trim(), serial = str(d.serial).trim();
        d.slmClass = SLM_CLASS;   /* John 30 Nov 11:46 pm: always Type 1, stored but not asked */
        const miss = [!model && "make / model", !serial && "serial number", !d.labCal && "lab calibration date"].filter(Boolean);
        if (miss.length) { alert("Enter the " + miss.join(", ") + "."); return true; }
        if (d.labCal > todayA()) { alert("The lab calibration date is in the future."); return true; }
        ev.noiseEquip = Array.isArray(ev.noiseEquip) ? ev.noiseEquip : [];
        if (slmUi.form && slmUi.form !== "new") {
          const m = meterById(ev, slmUi.form); if (!m) return true;
          const ch = ["slmClass", "model", "serial", "labCal"].filter(k => str(m[k]) !== str(k === "model" ? model : k === "serial" ? serial : d[k]));
          ch.forEach(k => { const to = k === "model" ? model : k === "serial" ? serial : d[k]; evNote(ev, "SLM details changed", meterText(m) + ": " + k + " " + (m[k] || "(empty)") + " → " + to, "noiseEquip." + k, m[k] || "", to); m[k] = to; });
          nowStamp(m, true);
          slmReadings(ev.id).forEach(x => { if (x.noise.slmId === m.id) { x.dosimeterSerial = m.serial; x.noise.slmModel = m.model; x.noise.slmClass = m.slmClass; } });
        } else {
          let m = ev.noiseEquip.find(x => x.type === "slm" && str(x.serial).trim().toLowerCase() === serial.toLowerCase());
          if (m) { Object.assign(m, { slmClass: d.slmClass, model, labCal: d.labCal, v23: true }); nowStamp(m, true); evNote(ev, "SLM details completed", meterText(m)); }
          else { m = nowStamp({ id: "eq" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: "slm", v23: true, slmClass: d.slmClass, model, serial, labCal: d.labCal }); ev.noiseEquip.push(m); evNote(ev, "SLM added", meterText(m) + " · lab calibration " + d.labCal); }
          if (!calOk(mcal(ev, todayA(), m.id).pre)) { slmUi.cal = { id: m.id, which: "pre" }; slmUi.calDraft = calDefaults(ev, m.id, "pre"); }
        }
        slmUi.form = null; slmUi.draft = {};
        c.saveQuiet(); slmRepaintEvent(); return true;
      }
      if (b.dataset.slmCal) { slmUi.cal = { id: b.dataset.slmCal, which: b.dataset.which || "pre" }; slmUi.calDraft = calDefaults(ev, b.dataset.slmCal, slmUi.cal.which); slmUi.form = null; slmRepaintEvent(); return true; }
      if (b.dataset.slmRef) { slmUi.calDraft.ref = b.dataset.slmRef; const i = document.querySelector('[data-slmc="ref"]'); if (i) { i.value = b.dataset.slmRef; i.dispatchEvent(new Event("input", { bubbles: true })); } document.querySelectorAll("[data-slm-ref]").forEach(x => x.classList.toggle("on", x === b)); return true; }
      if (b.hasAttribute("data-slm-calcancel")) { slmUi.cal = null; slmUi.calDraft = {}; slmRepaintEvent(); return true; }
      if (b.dataset.slmCalsave) {
        document.querySelectorAll("#nzSlmCal [data-slmc]").forEach(x => { slmUi.calDraft[x.dataset.slmc] = x.value.trim(); });
        const d = slmUi.calDraft, which = b.dataset.slmCalsave, m = meterById(ev, slmUi.cal && slmUi.cal.id); if (!m) return true;
        const miss = [!str(d.calSerial).trim() && "calibrator serial", num(d.ref) == null && "reference level", num(d.reading) == null && "meter reading"].filter(Boolean);
        if (miss.length) { alert("Enter the " + miss.join(", ") + "."); return true; }
        const day = todayA(), slot = mcal(ev, day, m.id, true), x = slot[which] = slot[which] || {};
        const had = calOk(x), before = had ? x.ref + " → " + x.reading + " dB, cal " + (x.calSerial || "") : "";
        x.calSerial = str(d.calSerial).trim(); x.ref = str(d.ref).trim(); x.reading = str(d.reading).trim();
        const r = calRes(x); x.dev = r.dev; x.result = r.pass ? "pass" : "fail";
        if (!x.at) nowStamp(x); else nowStamp(x, true);   /* v48.21 rule: a later edit keeps the original stamp */
        const lc = calDay(ev, day), legacy = which === "pre" ? "start" : "end";   /* first SLM's check also fills the day's start / end for older reports */
        if (!lc[legacy] || lc[legacy].slmId === m.id) lc[legacy] = Object.assign({}, x, { slmId: m.id, mirrored: true });
        if (!eqItems(ev).some(q => q.type === "cal" && str(q.serial).trim().toLowerCase() === x.calSerial.toLowerCase())) ev.noiseEquip.push({ id: "eq" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: "cal", model: "", serial: x.calSerial, v23: true });
        ev.fieldCalibrator = x.calSerial;
        setLastMeter(ev.id, m.id);   /* the meter just calibrated on this device is the default for its readings */
        evNote(ev, (which === "pre" ? "Pre-calibration check" : "End-of-day calibration check") + " (" + day + ")", meterText(m) + ": " + (had ? before + " → " : "") + x.ref + " → " + x.reading + " dB (" + (r.dev > 0 ? "+" : "") + r.dev + ") " + x.result.toUpperCase() + " · cal " + x.calSerial, "noiseCal." + day + "." + m.id + "." + which, before, x.ref + "/" + x.reading);
        if (!r.pass) alert("Calibration is off by " + r.dev + " dB (limit ±" + DRIFT_LIMIT + " dB). Check the calibrator is seated and repeat the check, or note it.");
        slmUi.cal = null; slmUi.calDraft = {};
        c.saveQuiet(); slmRepaintEvent(); return true;
      }
      if (b.hasAttribute("data-slm-new")) { const t = slmNew(ev, null); if (t) { g.openTrain(t.id); } return true; }
      if (b.hasAttribute("data-slm-jumpcal")) { const x = document.querySelector('#nzSlm [data-slm-cal][data-which="pre"]'); if (x) { x.scrollIntoView({ block: "center" }); x.click(); } return true; }
      if (b.dataset.slmGateopen) { g.openTrain(b.dataset.slmGateopen); return true; }
      if (b.hasAttribute("data-slm-same-ev")) { const from = slmLastLive(ev); if (from) slmSame(ev, from, null); return true; }
      if (b.dataset.slmOpen) { g.openTrain(b.dataset.slmOpen); return true; }
      if (b.hasAttribute("data-slm-all")) { slmUi.all = true; slmRepaintEvent(); return true; }
      if (b.hasAttribute("data-slm-other")) { g.openPickType(ev.id); return true; }
      return true;
    }
    const t = curTrain(); if (!isSlm23(t)) return false;
    const ev = evOf(t), n = t.noise;
    if (b.dataset.slmScope) { const to = b.dataset.slmScope; if (n.scope !== to) { note(t, "Area or task", to === "task" ? "Task reading" : "Area reading", "noise.scope", n.scope || "", to); n.scope = to; slmDerive(t); c.saveQuiet(); c.render(); } return true; }
    if (b.hasAttribute("data-slm-void")) {   /* a wrong reading is kept and left out (only an admin can delete) */
      const why = prompt("Reason for voiding reading " + (t.sampleNo || "") + "? (kept in the list and the audit log)", ""); if (why == null) return true;
      if (!why.trim()) { alert("A reason is needed to void a reading."); return true; }
      slmVoid(t, why); c.render(); return true;
    }
    if (b.hasAttribute("data-slm-unvoid")) { t.status = "prepped"; t.notUsedReason = ""; t.voided = false; t.voidReason = ""; delete n.autoVoid; slmDerive(t); note(t, "Reading used again", "", "status", "not_used", t.status); c.saveQuiet(); c.render(); return true; }
    if (b.hasAttribute("data-slm-spec")) { slmUi.specOpen = t.id; slmPaintFollow(t); return true; }
    if (b.dataset.slmReread) { photoBlob(b.dataset.slmReread).then(bl => { if (!bl) { alert("The photo is not on this device yet."); return; } slmRead(t, b.dataset.slmReread, new File([bl], "noise-" + b.dataset.slmReread + ".jpg", { type: "image/jpeg" })); }); return true; }
    if (b.hasAttribute("data-slm-back")) {
      if (reqd(t) && t.status !== "not_used" && !slmEmpty(t) && slmReqMissing(t).length) {
        if (!confirm("Reading " + (t.sampleNo || "") + " is not finished. Still needed: " + slmReqMissing(t).map(x => x.label).join(", ") + ".\n\nOK = void this reading with a reason (kept in the list and the audit log).\nCancel = stay and finish it.")) { slmReqGate(t); return true; }
        const why = prompt("Reason for voiding reading " + (t.sampleNo || "") + "?", ""); if (why == null || !why.trim()) { alert("A reason is needed to void a reading."); return true; }
        slmVoid(t, why);
      }
      slmLeave(t, "back"); c.saveQuiet(); g.openEvent(t.eventId); return true; }
    if (b.hasAttribute("data-slm-specok")) {
      const u = Object.keys(n.octUnsure || {}); if (!u.length) return true;
      note(t, "Flagged spectrum bands checked against the screen", u.map(x => bandLabel(x) + " " + str(n.octave[x])).join(", "));
      n.octUnsure = {}; C().saveQuiet(); slmPaintFollow(t); slmPaintChecks(t); return true;
    }
    if (b.dataset.slmChip) { const k = b.dataset.slmChip, i = document.getElementById("nzS-" + k); if (i) { i.value = b.dataset.v; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new Event("change", { bubbles: true })); } b.parentNode.querySelectorAll(".chip").forEach(x => x.classList.toggle("on", x === b)); return true; }
    if (b.hasAttribute("data-slm-tdel")) {
      const i = +b.dataset.slmTdel, ps = taskPhotos(n); if (!ps[i] || !confirm("Remove equipment / task photo " + (i + 1) + " from this reading?")) return true;
      const gone = ps.splice(i, 1)[0]; n.taskPhotos = ps; n.taskPhoto = ps[0] || "";
      const pid = String(gone).replace(/^envss-photo:/, ""), shared = C().db().trains.some(x => x !== t && x.noise && taskPhotos(x.noise).includes(gone));
      if (!shared && !((t.photoRefs || {})[pid] || {}).reusedFrom && c.photos && c.photos.discard) c.photos.discard(pid);
      note(t, "Equipment / task photo removed", "photo " + (i + 1) + (shared ? " (still on another reading)" : "")); c.saveQuiet(); slmPaintTask(t); slmPaintChecks(t); return true;
    }
    if (b.hasAttribute("data-slm-havib")) { slmToHav(t); return true; }
    if (b.hasAttribute("data-slm-same")) {
      if (slmEmpty(t)) { alert("Nothing entered on this reading yet."); return true; }
      if (slmBlocked(t)) return true;
      if (!slmReqGate(t)) return true;
      if (!reqd(t) && !slmBlankOk(t, "next")) return true;
      slmSame(ev, t, t); return true;
    }
    if (b.hasAttribute("data-slm-done")) { if (!slmEmpty(t) && slmBlocked(t)) return true; if (!slmEmpty(t) && !slmReqGate(t)) return true; if (!slmEmpty(t) && !reqd(t) && !slmBlankOk(t, "done")) return true; slmLeave(t, "done"); c.saveQuiet(); g.openEvent(t.eventId); return true; }
    if (b.hasAttribute("data-slm-next")) {
      const reading = ocrOf(t, "screen").state === "reading";
      if (slmEmpty(t)) { alert("Nothing entered on this reading yet."); return true; }
      if (slmBlocked(t)) return true;
      if (!slmReqGate(t)) return true;   /* v48.23.14 lockdown: hard required fields */
      if (!reqd(t) && !slmBlankOk(t, "next")) return true;   /* v48.23.14: replaces the LAeq-only confirm; lists every blank main value */
      void reading;
      slmLeave(t, "next");
      const nx = slmNew(ev, t); if (!nx) return true;
      g.openTrain(nx.id);
      if (camAfterNext()) slmOpenCamera();   /* same tap, so the browser allows the camera to open */
      return true;
    }
    return true;
  }
  function calDefaults(ev, id, which) {
    const cur = mcal(ev, todayA(), id)[which];
    if (calOk(cur)) return { calSerial: cur.calSerial || "", ref: cur.ref || "", reading: cur.reading || "" };
    const pre = mcal(ev, todayA(), id).pre;
    return { calSerial: (calOk(pre) && pre.calSerial) || ev.fieldCalibrator || "", ref: (calOk(pre) && pre.ref) || "94.0", reading: "" };
  }
  function slmFile(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.slmTake || !el.files || !el.files[0]) return false;
    const t = curTrain(); if (!isSlm23(t)) return true;
    const f = el.files[0]; el.value = "";
    slmTake(t, el.dataset.slmTake, f);
    return true;
  }
  function slmPickMeter(e) {
    const el = e.target; if (!el || !el.dataset || !el.hasAttribute("data-slm-meter")) return false;
    const t = curTrain(); if (!isSlm23(t)) return true;
    const ev = evOf(t), m = meterById(ev, el.value); if (!m) return true;
    const n = t.noise, was = n.slmId;
    if (was === m.id) return true;
    n.slmId = m.id; n.slmModel = m.model || ""; n.slmClass = m.slmClass || ""; n.equip = { slm: m.id }; t.dosimeterSerial = m.serial || "";
    const cal = mcal(ev, n.date || todayA(), m.id).pre; if (calOk(cal)) t.fieldCalibrator = cal.calSerial || t.fieldCalibrator;
    note(t, "SLM used", meterText(m), "noise.slmId", was || "", m.id);
    setLastMeter(ev.id, m.id); C().saveQuiet(); C().render();
    return true;
  }

  function installV20() {
    const c = C();
    if (typeof g.pickTypeHtml === "function") { const _p = g.pickTypeHtml; g.pickTypeHtml = function () { if (g.__nzFullPick) { g.__nzFullPick = false; return _p.apply(this, arguments); } return isNoiseEvent(curEvent()) ? pickHtml20() : _p.apply(this, arguments); }; }
    if (typeof g.kindLabel === "function") { const _k = g.kindLabel; g.kindLabel = function (t) { try { if (t && (t.trainKind || "").startsWith("noise")) { const nm = nzKindName(t); if (nm) return nm; } } catch (e) {} return _k.apply(this, arguments); }; }
    if (typeof g.trainKindOptions === "function") {
      const _o = g.trainKindOptions;
      g.trainKindOptions = function (t) {
        if (!t || !(t.trainKind || "").startsWith("noise")) return _o.apply(this, arguments);
        const cur = optionOf(t), list = NZ_TYPES.map(a => [a[0], a[1]]);
        if (cur === "noise_static") list.push(["noise_static", "Noise · static (method not chosen yet)"]);
        return list.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("");
      };
    }
    if (typeof g.applyTrainKind === "function") {
      const _a = g.applyTrainKind;
      g.applyTrainKind = function (t, kind) {
        if (kind === "noise_slm" || kind === "noise_staticdose") {
          const r = _a.call(this, t, "noise_static"); const n = nz(t, true), m = kind === "noise_slm" ? "slm" : "dose";
          if (n.method !== m) { note(t, "Measurement type", NZ_TYPES.find(a => a[0] === kind)[1], "noise.method", n.method, m); n.method = m; }
          return r;
        }
        return _a.apply(this, arguments);
      };
    }
    const _cf = g.confirm.bind(g);
    g.confirm = function (m) { try { if (typeof m === "string" && /add a new sample\?/i.test(m) && isNoiseEvent(curEvent())) m = m.replace(/sample/i, "measurement"); } catch (e) {} return _cf(m); };
  }
  /* v48.23 hooks into the core app (all by wrapping, nothing in field.html is replaced) */
  let slmLastId = null;
  function slmTrack() {   /* leaving a reading by any route (back, arrows, bottom bar): tidy it up */
    try {
      const v = C().view(), cur = v && v.page === "train" ? v.trainId : null;
      if (slmLastId && slmLastId !== cur) { const t = C().db().trains.find(x => x.id === slmLastId); if (isSlm23(t)) { slmLeave(t, "nav"); C().saveQuiet(); } }
      const t2 = cur && C().db().trains.find(x => x.id === cur);
      slmLastId = isSlm23(t2) ? cur : null;
      try { document.body.classList.toggle("nz-slm-page", !!slmLastId); } catch (e) {}
    } catch (e) { console.warn("noise.js v48.23 track", e); }
  }
  function installSlm23() {
    if (typeof g.trainHtml === "function") { const _t = g.trainHtml; g.trainHtml = function () { try { const t = curTrain(); if (isSlm23(t)) return slmPageHtml(t); } catch (e) { console.warn("noise.js v48.23 page", e); } return _t.apply(this, arguments); }; }
    if (typeof g.answerItems === "function") { const _a = g.answerItems; g.answerItems = function (t) { if (isSlm23(t)) return t.status === "not_used" ? [] : slmItems(t); return _a.apply(this, arguments); }; }
    if (typeof g.collectTrain === "function") { const _c = g.collectTrain; g.collectTrain = function (t) { if (isSlm23(t)) return; return _c.apply(this, arguments); }; }   /* the reading screen writes its own fields */
    if (typeof g.eventListHtml === "function") {
      const _l = g.eventListHtml;
      g.eventListHtml = function (ts) {
        try {
          const ev = C().eventById(C().view().eventId);
          if (ev && isNoiseEvent(ev) && Array.isArray(ts) && ts.some(isSlm23)) { const rest = ts.filter(t => !isSlm23(t)); return rest.length ? _l.call(this, rest) : ""; }   /* readings are listed compactly on the SLM card */
        } catch (e) { console.warn("noise.js v48.23 list", e); }
        return _l.apply(this, arguments);
      };
    }
  }
  function installLate() {
    if (g.__nz47) return; g.__nz47 = true;
    if (typeof g.answerItems === "function") { const _ai = g.answerItems; g.answerItems = function (t) { const r = _ai.apply(this, arguments); try { return r.concat(extraItems(t)); } catch (e) { return r; } }; }
    let stamping = false;
    if (typeof g.commit === "function") {
      const _c = g.commit;
      g.commit = function () {
        const r = _c.apply(this, arguments);
        if (stamping) return r;
        try {
          const t = curTrain(); let ch = false;
          if (t && C().isNoise(t)) (t.audit || []).forEach(a => { if (stamp(a)) ch = true; });
          if (ch) { stamping = true; try { _c.apply(this, arguments); } finally { stamping = false; } }
        } catch (e) { console.warn("noise.js audit stamp", e); }
        return r;
      };
    }
    if (typeof g.markEventUpload === "function") {   /* v48.23.14 lockdown: noise events need the steps done before Mark event complete */
      const _mk = g.markEventUpload;
      g.markEventUpload = function (id) {
        try { const ev = C().eventById(id); if (ev && isNoiseEvent(ev) && !ev.uploadReady) { const b = noiseBlockers(ev); if (b.length) { evNote(ev, "Mark event complete blocked", b.map(x => x.label + ": " + x.detail).join(" · ")); C().saveQuiet(); blockModal(ev, b); return; } } } catch (e) { console.warn("noise.js complete gate", e); }
        return _mk.apply(this, arguments);
      };
    }
    installV20();
    installSlm23();
    if (typeof g.render === "function") {
      const _r = g.render;
      g.render = function () { slmTrack(); const r = _r.apply(this, arguments); try { paintEvent(); wording(); } catch (e) { console.warn("noise.js v48.19 ui", e); } try { const t = curTrain(); if (t && C().isNoise(t) && !C().isBlank(t)) { refreshGps(); paint(); } } catch (e) { console.warn("noise.js paint", e); } return r; };
    }
    document.addEventListener("input", e => { if (e.target && e.target.dataset && e.target.dataset.hav) return; if (!slmInput(e)) onInput(e); }, true);
    document.addEventListener("change", e => { if (e.target && e.target.dataset && e.target.dataset.havTake) { havFile(e); return; } if (havInput(e)) return; if (slmFile(e) || slmPickMeter(e)) return; if (e.target && e.target.dataset && (e.target.dataset.slm || e.target.dataset.slmf || e.target.dataset.slmc)) { slmInput(e); return; } if (e.target && e.target.dataset && e.target.dataset.nzTake) onFile(e); else if (!eqChange(e)) onInput(e); }, true);
    document.addEventListener("click", e => { if (slmClick(e)) return; if (!eqClick(e)) onClick(e); });
    document.addEventListener("focusin", e => { const el = e.target; if (el && el.dataset && el.dataset.nzSug) showSug(el); }, true);
    document.addEventListener("input", e => { eqKeepDraft(e); const el = e.target; if (el && el.dataset && el.dataset.nzSug) showSug(el); }, true);
    document.addEventListener("change", eqKeepDraft, true);
    document.addEventListener("toggle", e => { if (e.target && e.target.matches && e.target.matches("#nzEquip details.nz-eqadd")) eqOpenState = e.target.open; }, true);
    document.addEventListener("mousedown", e => {
      const d = e.target.closest && e.target.closest(".nz-combo .suggest [data-v]");
      if (d) { e.preventDefault(); const inpEl = d.closest(".combo").querySelector("input"); inpEl.value = d.dataset.v; hideSugs(); inpEl.dispatchEvent(new Event("input", { bubbles: true })); inpEl.dispatchEvent(new Event("change", { bubbles: true })); }
      else if (!(e.target.closest && e.target.closest(".nz-combo"))) hideSugs();
    }, true);
    document.addEventListener("focusout", () => setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest(".nz-combo"))) hideSugs(); }, 120), true);
    const st = document.createElement("style");
    st.textContent = ".nz-card{margin-top:12px}.nz-h{margin:0 0 6px;color:var(--navy)}.nz-ver{font-size:11px;font-weight:600;opacity:.7;margin-left:6px}"
      + ".nz-req{font-size:11px;font-weight:700;background:#3A2A0E;color:#FFC861;border-radius:999px;padding:1px 8px;margin-left:6px}"
      + ".nz-grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}.nz-grid3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:0 8px}"
      + ".nz-grid9{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:0 6px}.nz-grid9 input{padding-left:6px;padding-right:4px}.nz-grid9 label{font-size:12px;white-space:nowrap}"
      + "@media (max-width:599px){.nz-grid3{grid-template-columns:1fr 1fr}.nz-grid9{grid-template-columns:repeat(3,minmax(0,1fr))}.nz-equip .nz-grid3{grid-template-columns:1fr}}"
      + ".nz-ro{flex:1}.nz-orig{color:#FFC861}.nz-prompt{margin-top:10px;padding:10px;border-radius:10px;border:2px solid #FFB020}"
      + ".nz-checks ul{margin:6px 0 6px 18px;padding:0}.nz-checks li{margin:4px 0;font-weight:700}.nz-bad,.nz-checks .nz-bad{color:#FF7A7A;font-weight:700}.nz-warn,.nz-checks .nz-warn{color:#FFC861;font-weight:700}"
      + ".nz-cal-row{margin-top:8px}.nz-photo img{max-width:100%!important}.nz-take{display:inline-block;margin-top:8px}"
      + ".nz-modal{position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;z-index:9999;padding:12px}"
      + ".nz-dialog{background:var(--surf2,#1c2233);color:var(--text,#fff);border-radius:14px;padding:14px;max-width:560px;width:100%}.nz-q{font-weight:700;margin:0 0 8px}"
      + ".nz-crop{position:relative}.nz-crop img{width:100%;display:block;border-radius:8px}.nz-guide{position:absolute;left:10%;right:10%;top:15%;bottom:15%;border:3px dashed #FFB020;border-radius:6px;box-shadow:0 0 0 999px rgba(0,0,0,.35)}"
      + ".nz-combo{position:relative}.nz-combo .suggest{max-height:220px;overflow:auto}.nz-sub{display:block;margin-top:10px;font-weight:700}.nz-eqrow{margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,.12)}.nz-eqadd{margin-top:10px}.nz-eqadd summary{cursor:pointer;font-weight:700}.nz-equip select{width:100%}"
      + ".nz-oct,.nz-hpd{margin-top:10px}.nz-oct summary,.nz-hpd summary{cursor:pointer;font-weight:700}"
      /* v48.23 SLM workflow */
      + ".nz-modes{display:grid;grid-template-columns:1fr 1fr;gap:10px}.nz-modebtn{display:flex;flex-direction:column;gap:4px;text-align:left;padding:16px;border-radius:12px;border:2px solid var(--navy,#2D3A6A);background:var(--surf,#fff);color:inherit;font:inherit;cursor:pointer;min-height:84px}.nz-modebtn strong{font-size:18px}.nz-modebtn span{font-size:13px;opacity:.8}"
      + "@media (max-width:599px){.nz-modes{grid-template-columns:1fr}}"
      + ".nz-meter{border-top:1px solid rgba(127,127,127,.25);padding:10px 0}.nz-calline{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-top:6px;font-size:14px}.nz-calline.nz-need span{color:#C77700;font-weight:700}"
      + ".nz-sform{border:2px solid #FFB020;border-radius:12px;padding:12px;margin:10px 0}.nz-btnrow{gap:8px;justify-content:flex-end;margin-top:10px}.nz-pass{color:#1E8E3E;font-weight:700}"
      + ".nz-sactions{display:flex;flex-direction:column;gap:8px;margin:12px 0}.nz-big{width:100%;min-height:56px;font-size:18px;font-weight:700}.nz-next{font-weight:700}"
      + ".nz-shead{display:flex;justify-content:space-between;align-items:baseline;margin:14px 0 4px}"
      + ".nz-srow{display:grid;grid-template-columns:3em 3.4em 1fr 3.6em 3.4em;gap:6px;align-items:center;width:100%;text-align:left;padding:9px 6px;border:0;border-bottom:1px solid rgba(127,127,127,.2);background:none;color:inherit;font:inherit;font-size:14px;cursor:pointer}"
      + ".nz-srow .s{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.nz-srow .v{font-weight:700;text-align:right}.nz-srow .tm{text-align:right;opacity:.8}.nz-srow-h{cursor:default;font-size:12px;opacity:.7;font-weight:700}"
      + ".nz-srow.nz-inc{border-left:4px solid #FFB020}.nz-srow .nz-tf{grid-column:2 / -1;font-size:12px;color:#C77700;font-weight:700}.nz-unsure input{border:2px solid #E8A33D;background:rgba(232,163,61,.16)}.nz-need{margin:10px 0;padding:10px 12px;border:2px solid #FF7A7A;border-radius:10px;background:rgba(255,122,122,.08);font-size:15px}.nz-need strong{color:#FF7A7A}.nz-blocked{opacity:.55}.nz-flash{outline:4px solid #FF7A7A;outline-offset:2px}.nz-specopt{margin-top:10px;padding:10px;border-radius:10px;border:1px dashed rgba(127,127,127,.5)}.nz-srow.nz-void{opacity:.5;text-decoration:line-through}"
      + ".nz-slm .nz-scope .chip{flex:1;min-height:48px;font-size:16px}.nz-slm .nz-scope{display:flex;gap:8px}.nz-slm select{width:100%}"
      + ".nz-take.nz-big{display:flex;align-items:center;justify-content:center;margin:10px 0}.nz-grid4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0 8px}.nz-smore,.nz-spec,.nz-saudit{margin-top:12px}.nz-smore summary,.nz-spec summary,.nz-saudit summary{cursor:pointer;font-weight:700}"
      + ".nz-sbar{position:sticky;bottom:0;display:grid;grid-template-columns:1fr 2fr;gap:8px;padding:10px 0;background:var(--bg,#fff);z-index:5;margin-top:8px}.nz-camopt{margin-top:10px;font-size:13px}"
      + "@media (min-width:900px){.nz-slm{max-width:860px}.nz-slm .nz-sfields{grid-template-columns:repeat(3,1fr)}.nz-grid4{grid-template-columns:repeat(6,minmax(0,1fr))}}"
      + "body.nz-slm-page .fab{display:none}"
      + ".nz-sbar .nz-same{grid-column:1 / -1;min-height:46px;font-weight:700}.nz-chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}.nz-chips .chip{min-height:40px}"
      + ".nz-gallery{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}.nz-gfig{margin:0;width:110px}.nz-gfig img{width:110px!important;height:110px;object-fit:cover;max-width:110px!important}.nz-gfig figcaption{display:flex;justify-content:space-between;align-items:center;font-size:12px}.nz-gdel{min-width:32px;min-height:32px;border-radius:8px;border:1px solid rgba(127,127,127,.5);background:transparent;color:inherit}"
      + ".nz-reqlist ul{margin:6px 0 6px 18px;padding:0}.nz-reqlist li{font-weight:700;color:#C62828}.nz-steplist{list-style:none;margin:0;padding:0}.nz-steplist li{display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid rgba(127,127,127,.2)}.nz-stepic{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:30px;border-radius:50%;font-weight:700;background:#FFB020;color:#222}.nz-steplist li.ok .nz-stepic{background:#1E8E3E;color:#fff}.nz-blist{margin:6px 0 6px 18px;padding:0}.nz-blist li{margin:6px 0}";
    document.head.appendChild(st);
    try { g.render(); } catch (e) {}
  }
  if (document.readyState === "complete") setTimeout(installLate, 0); else g.addEventListener("load", installLate);

  g.ENVSS_NOISE = { version: NOISE_VERSION, loaded: true, rejects, startGaps, equipHtml, hpdFields, installTrainLayer, stopGaps, needsHpdAtStop, setStopValues,
    flags, parseScreen, calState, calEntryOk, duplicates, extraItems, device,
    addMeasurement, isNoiseEvent, nextEnvssNo, usedValues, optionOf,
    havib: { list: havList, summary: havSummary, no: havNo, newMeasurement: havNew, done: havDone, need: havNeed, fromSlm: slmToHav, open: id => { havUi.open = id || null; } },
    lockdown: { reqMissing: slmReqMissing, done: slmDone, steps: noiseSteps, blockers: noiseBlockers, parsePlate, taskPhotos, openIncomplete: slmOpenIncomplete, hasData: t => isSlm23(t) ? !slmEmpty(t) : !!(t && (t.startAt || t.endAt)) },
    slm: { preToday, openIncomplete: slmOpenIncomplete, lastLive: slmLastLive, readings: slmReadings, isEmpty: slmEmpty, lcdBox, lcdCrops, fixRecordId, ocrState: (id, w) => (slmOcr.get(id) || {})[w] || null, isSlm23, parseSlmScreen, parseSlmSpectrum, linesFromWords, mergeScreen, slmFlags, slmReadFile, bandBoxes, cropPlan, cropValue, mergeSpectrum, slmNew, slmAdd, slmComplete, meters, mcal, SLM_BANDS, fillScreen, fillSpectrum } };
})(window);
