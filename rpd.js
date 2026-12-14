/* ENVSS Field v48.29.0: Respirators (RPD) onsite (rpd.js). OPTIONAL capture, the respirator twin of the hearing protection (HPD) card in hpd.js.
   Never blocks "Mark event complete" and is never part of answerItems. Kill switch: ENVSS_CONFIG.rpdOnsite = false.
   What it does
     - Event card "Respirators (RPD) onsite": list every respirator the crew has onsite.
       Entry: type (disposable P1, disposable P2, half-face reusable, full-face reusable, PAPR, supplied air / airline, other),
       make, model, optional size, and for the reusable types (half-face, full-face, PAPR) one or SEVERAL filters.
     - Filters use the AS/NZS 1716 class names: particulate P1 / P2 / P3; gas and vapour = type letter + class number
       (A1, A2, AX, B1, E1, K1, Hg ...); combinations (A1P2, ABEK1, ABEK1P3, Hg-P3 ...); "Other filter" is free text. Disposables show no filters.
     - "None onsite" is a valid answer. Optionally say which workers (airborne personal samples) use each respirator.
     - Sample screen and STOP question: "Pick from the onsite RPD list" fills the EXISTING Respirator brand / model box (t.rpd.model) with a
       one-line description (make, model, type, size, filters). Nothing else about the respirator question changes: worn Yes / No / Unknown,
       clean-shaven, fit-tested, the gates, the carry-across to the person's other samples and the audit log all use the same fields as before.
   Data: ev.rpd on the EVENT record (rides inside the existing envss_events payload, so no SQL is needed).
     { v:1, status:"" | "none_onsite", items:[{ id, type, make, model, size, filters:[code], filterOther, filterPart, appliesTo:[trainId], note, addedAt, addedBy }], updatedAt, by }
   No photos in this version (HPD photographs the box; the RPD list is typed / picked). */
(function (g) {
  "use strict";
  const RPD_VERSION = "48.29.0";
  const C = () => g.envssCore || {};
  const off = () => !!(g.ENVSS_CONFIG && g.ENVSS_CONFIG.rpdOnsite === false);

  /* ---------------- catalogue ---------------- */
  const TYPES = [
    { id: "disp_p1", label: "Disposable P1", short: "disposable P1", filters: false },
    { id: "disp_p2", label: "Disposable P2", short: "disposable P2", filters: false },
    { id: "half_face", label: "Half-face reusable", short: "half-face reusable", filters: true },
    { id: "full_face", label: "Full-face reusable", short: "full-face reusable", filters: true },
    { id: "papr", label: "PAPR (powered air)", short: "PAPR", filters: true },
    { id: "supplied_air", label: "Supplied air / airline", short: "supplied air / airline", filters: false },
    { id: "other", label: "Other", short: "other type", filters: false }
  ];
  /* AS/NZS 1716 names. Gas / vapour: type letter(s) + capacity class number; particulate: P1 / P2 / P3. Descriptions are plain-language only. */
  const FILTER_GROUPS = [
    { id: "part", label: "Particulate", items: [
      { code: "P1", desc: "Particulate P1 (low efficiency)" }, { code: "P2", desc: "Particulate P2 (medium efficiency)" }, { code: "P3", desc: "Particulate P3 (high efficiency)" }] },
    { id: "gas", label: "Gas / vapour", items: [
      { code: "A1", desc: "Organic vapour (boiling point above 65 °C), Class 1" }, { code: "A2", desc: "Organic vapour (boiling point above 65 °C), Class 2" },
      { code: "AX", desc: "Low boiling point organic compounds (below 65 °C)" },
      { code: "B1", desc: "Inorganic / acid gases (B), Class 1" }, { code: "E1", desc: "Sulfur dioxide / acid gases (E), Class 1" },
      { code: "K1", desc: "Ammonia (K), Class 1" }, { code: "Hg", desc: "Mercury vapour" }] },
    { id: "combo", label: "Combination (gas + particulate)", items: [
      { code: "A1P2", desc: "A1 + P2" }, { code: "A2P2", desc: "A2 + P2" }, { code: "A2P3", desc: "A2 + P3" },
      { code: "ABE1P2", desc: "A, B, E Class 1 + P2" }, { code: "ABEK1", desc: "A, B, E, K Class 1" }, { code: "ABEK1P2", desc: "A, B, E, K Class 1 + P2" },
      { code: "ABEK1P3", desc: "A, B, E, K Class 1 + P3" }, { code: "ABEK2", desc: "A, B, E, K Class 2" },
      { code: "Hg-P3", desc: "Mercury vapour + P3" }, { code: "NO-P3", desc: "Oxides of nitrogen + P3" }] }
  ];
  const FILTERS = FILTER_GROUPS.reduce((a, gr) => a.concat(gr.items.map(f => Object.assign({ group: gr.id }, f))), []);
  const MAKES = ["3M", "Sundström", "Moldex", "Honeywell / North", "MSA", "Dräger", "Scott", "Trend", "Ansell", "Gerson", "Maxisafe", "Prochoice", "Unisafe"];

  /* ---------------- pure helpers (unit tested in work/v48-29-0-rpd/rpd.test.mjs) ---------------- */
  const str = v => (v == null ? "" : String(v));
  const typeOf = id => TYPES.find(t => t.id === id) || null;
  const filterOf = code => FILTERS.find(f => f.code === code) || null;
  const needsFilters = type => { const t = typeOf(type); return !!(t && t.filters); };
  function newState() { return { v: 1, status: "", items: [], updatedAt: "" }; }
  function newItem(who, at, id) { return { id: id || ("r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)), type: "", make: "", model: "", size: "", filters: [], filterOther: "", filterPart: "", appliesTo: [], note: "", addedAt: at || "", addedBy: who || "" }; }
  /* filters shown / used for an item: only the reusable types carry filters */
  function filterCodes(it) { return needsFilters(it && it.type) ? (it.filters || []).filter(c => filterOf(c)) : []; }
  function filterText(it) {
    if (!needsFilters(it && it.type)) return "";
    const bits = filterCodes(it).slice(); const o = str(it.filterOther).trim(); if (o) bits.push(o);
    return bits.join(" + ");
  }
  const nameOf = it => [str(it.make).trim(), str(it.model).trim()].filter(Boolean).join(" ");
  /* one-line description that goes into the sample's existing "Respirator brand / model" box */
  function modelText(it) {
    const t = typeOf(it.type), nm = nameOf(it), ft = filterText(it), sz = str(it.size).trim();
    const head = nm || (t ? t.label : "Respirator");
    const bits = [];
    if (nm && t) bits.push(t.short);
    if (sz) bits.push("size " + sz);
    if (ft) bits.push("filters " + ft);
    return head + (bits.length ? " (" + bits.join(", ") + ")" : "");
  }
  /* what is still missing on an item (all optional: this only drives the chip and the hints) */
  function gaps(it) {
    const out = [];
    if (!typeOf(it.type)) out.push("type");
    if (!nameOf(it)) out.push("make / model");
    if (needsFilters(it.type) && !filterText(it)) out.push("filters");
    return out;
  }
  function summary(ev) {
    const r = ev && ev.rpd; if (!r) return { state: "none", text: "Not recorded" };
    if (r.status === "none_onsite") return { state: "none_onsite", text: "None onsite" };
    const items = r.items || []; if (!items.length) return { state: "none", text: "Not recorded" };
    const open = items.filter(i => gaps(i).length).length;
    return { state: "items", n: items.length, open, text: items.length + " respirator" + (items.length === 1 ? "" : "s") + (open ? " · " + open + " to complete" : "") };
  }
  /* does the event take airborne (respirator) samples? Not AFM / fibre, fit-test, vent or noise-only events; an event that already has RPD data always shows it. */
  function appliesTo(ev, trains) {
    if (!ev) return false;
    if (ev.rpd && ((ev.rpd.items || []).length || ev.rpd.status)) return ev.type !== "fibre";
    if (ev.type === "fibre" || ev.type === "fit" || /-FIT-\d+/i.test(str(ev.code))) return false;
    if (ev.podioEventKind === "vent") return false;
    const air = (trains || []).some(t => /^airborne/.test(str(t.trainKind || "airborne_personal")) && t.contaminantId !== "NOISE");
    if (air) return true;
    if (ev.podioEventKind === "noise") return false;
    let codes = []; try { codes = typeof g.eventServiceCodes === "function" ? g.eventServiceCodes(ev) : []; } catch (e) { codes = []; }
    if (codes.length) return codes.some(c => !/^(NSE|VENT|RFT|HPFT)/i.test(str(c)));   /* any non-noise job type (ACA, HYG ...) takes airborne samples */
    if ((trains || []).length && (trains || []).every(t => str(t.trainKind).indexOf("noise") === 0 || t.contaminantId === "NOISE")) return false;
    return true;
  }
  /* options for "Pick from the onsite RPD list": people the item is ticked for come first */
  function pickOptions(ev, trainId) {
    const items = (ev && ev.rpd && ev.rpd.items) || [];
    const opts = items.filter(it => typeOf(it.type) || nameOf(it)).map(it => ({ id: it.id, label: modelText(it), mine: !!(trainId && (it.appliesTo || []).indexOf(trainId) >= 0), only: (it.appliesTo || []).length > 0 }));
    return opts.sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0));
  }

  /* ---------------- UI ---------------- */
  const esc = s => (C().esc || g.esc)(s);
  const nowIso = () => new Date().toISOString();
  const uid = () => "r" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const evNow = () => { const v = C().view && C().view(); return v && v.page === "event" ? C().eventById(v.eventId) : null; };
  const trainsNow = ev => (C().trainsOf ? C().trainsOf(ev.id) : []) || [];
  const personLabel = t => { const p = t.person || {}; const n = [p.first, p.last].map(x => str(x).trim()).filter(Boolean).join(" "); return n || (t.seg ? "SEG " + t.seg : "Sample " + (t.sampleNo || t.pouch || "?")); };
  /* airborne samples worn by a person (pump or passive badge; not blanks, static, noise, AFM) */
  const workers = ev => trainsNow(ev).filter(t => /^airborne_(personal|passive)$/.test(str(t.trainKind || "airborne_personal")) && !(C().isBlank && C().isBlank(t)) && !(C().isStatic && C().isStatic(t)) && !(C().isNoise && C().isNoise(t)));
  const mem = { msg: "", logged: {} };   /* UI state only */
  function state(ev, write) { if (!ev.rpd || typeof ev.rpd !== "object") { if (!write) return newState(); ev.rpd = newState(); } if (!Array.isArray(ev.rpd.items)) ev.rpd.items = []; return ev.rpd; }
  function log(ev, action, detail) { ev.audit = ev.audit || []; ev.audit.push({ at: nowIso(), who: (C().who && C().who()) || "", action, field: "rpd", from: "", to: "", detail: detail || "" }); }
  function touch(ev) { const h = state(ev, true); h.updatedAt = nowIso(); h.by = (C().who && C().who()) || ""; if (C().saveQuiet) C().saveQuiet(); }
  const itemOf = (ev, id) => (state(ev).items || []).find(i => i.id === id);
  const chip = (text, cls) => '<span class="rpd-chip ' + (cls || "") + '">' + esc(text) + "</span>";

  function filterBlock(it) {
    const sel = filterCodes(it);
    const groups = FILTER_GROUPS.map(gr => '<div class="rpd-fg"><div class="rpd-fgl">' + esc(gr.label) + '</div><div class="rpd-chips">' + gr.items.map(f =>
      '<button type="button" class="rpd-fchip ' + (sel.indexOf(f.code) >= 0 ? "on" : "") + '" data-rpd="filt" data-item="' + it.id + '" data-code="' + esc(f.code) + '" aria-pressed="' + (sel.indexOf(f.code) >= 0) + '" title="' + esc(f.desc) + '">' + esc(f.code) + "</button>").join("") + "</div></div>").join("");
    return '<div class="rpd-filters"><label>Filters fitted (tick every one, several are fine)</label>' + groups
      + '<p class="rpd-help" data-rpd-sel="' + it.id + '">' + (filterText(it) ? "Fitted: " + esc(filterText(it)) : "No filter chosen yet.") + "</p>"
      + '<label>Other filter (type it, e.g. a brand part number or a type not listed)</label><input data-rpd-in="filterOther" data-item="' + it.id + '" value="' + esc(it.filterOther || "") + '" placeholder="e.g. 3M 6099 ABEK1P3" autocomplete="off">'
      + '<p class="rpd-help">Names follow AS/NZS 1716: P1 / P2 / P3 for particles; a type letter and class number for gas and vapour (A1, B1, E1, K1 ...); AX, Hg and NO as listed.</p></div>';
  }
  function itemHtml(it, ev, idx) {
    const ws = workers(ev), gp = gaps(it);
    return '<div class="rpd-item" data-rpd-item="' + it.id + '"><div class="rpd-ih"><strong>Respirator ' + (idx + 1) + ' <span class="rpd-sub" data-rpd-title="' + it.id + '">' + esc(nameOf(it)) + '</span></strong><button type="button" class="rpd-rm" data-rpd="rm" data-item="' + it.id + '">Remove</button></div>'
      + '<label>Type</label><div class="rpd-chips" role="group" aria-label="Respirator type">' + TYPES.map(t => '<button type="button" class="rpd-tchip ' + (it.type === t.id ? "on" : "") + '" data-rpd="type" data-item="' + it.id + '" data-type="' + t.id + '" aria-pressed="' + (it.type === t.id) + '">' + esc(t.label) + "</button>").join("") + "</div>"
      + '<div class="rpd-grid"><div><label>Make</label><input list="rpdMakes" data-rpd-in="make" data-item="' + it.id + '" value="' + esc(it.make || "") + '" placeholder="e.g. 3M" autocomplete="off"></div>'
      + '<div><label>Model</label><input data-rpd-in="model" data-item="' + it.id + '" value="' + esc(it.model || "") + '" placeholder="e.g. 6000 series, 8210" autocomplete="off"></div></div>'
      + '<label>Size (optional)</label><input data-rpd-in="size" data-item="' + it.id + '" value="' + esc(it.size || "") + '" placeholder="e.g. M" autocomplete="off">'
      + (needsFilters(it.type) ? filterBlock(it) : (typeOf(it.type) ? '<p class="rpd-help">' + esc(typeOf(it.type).label) + ": no filters to record.</p>" : '<p class="rpd-help">Choose the type. Reusable types (half-face, full-face, PAPR) then ask for the filters.</p>'))
      + (ws.length ? '<div class="rpd-who"><label>Worn by (optional)</label><div class="rpd-chips">' + ws.map(t => '<button type="button" class="rpd-wchip ' + ((it.appliesTo || []).indexOf(t.id) >= 0 ? "on" : "") + '" data-rpd="who" data-item="' + it.id + '" data-t="' + esc(t.id) + '">' + esc(personLabel(t)) + "</button>").join("") + '</div><p class="rpd-help">' + ((it.appliesTo || []).length ? "Only the people ticked." : "Not specified: onsite for everyone.") + "</p></div>" : "")
      + '<label>Note (optional)</label><input data-rpd-in="note" data-item="' + it.id + '" value="' + esc(it.note || "") + '" placeholder="e.g. found in the crib room, spare cartridges in the ute" autocomplete="off">'
      + (gp.length ? '<p class="rpd-help rpd-todo" data-rpd-gap="' + it.id + '">Still to add (optional): ' + esc(gp.join(", ")) + ".</p>" : '<p class="rpd-help rpd-todo" data-rpd-gap="' + it.id + '" hidden></p>') + "</div>";
  }
  function cardHtml(ev) {
    const h = state(ev), sm = summary(ev), none = h.status === "none_onsite";
    const cls = sm.state === "items" ? (sm.open ? "warn" : "ok") : sm.state === "none_onsite" ? "ok" : "";
    return '<div class="card rpd-card" id="rpdCard"><div class="rpd-top"><h3 class="brand-type" style="margin:0">Respirators (RPD) onsite</h3><span id="rpdSum">' + chip(sm.text, cls) + "</span></div>"
      + '<p class="rpd-help">Optional. List each respirator the crew has onsite, with the filters for the reusable ones. Workers can then pick from this list when they answer the respirator question. This never stops the event being completed.</p>'
      + (none ? '<p class="rpd-sumline ok">No respirators onsite.</p><button type="button" class="btn ghost rpd-btn" data-rpd="undonone">Undo: there are some</button>'
        : (h.items || []).map((it, i) => itemHtml(it, ev, i)).join("")
          + '<datalist id="rpdMakes">' + MAKES.map(m => '<option value="' + esc(m) + '"></option>').join("") + "</datalist>"
          + '<div class="rpd-add"><button type="button" class="btn rpd-btn rpd-main" data-rpd="add">+ ' + (h.items.length ? "Add another respirator" : "Add respirator") + "</button>"
          + (h.items.length ? "" : '<button type="button" class="btn ghost rpd-btn" data-rpd="none">None onsite</button>') + "</div>")
      + '<p class="rpd-msg" id="rpdMsg" aria-live="polite">' + esc(mem.msg || "") + "</p></div>";
  }
  function mount() {
    const ev = evNow(); const old = document.getElementById("rpdCard");
    if (off() || !ev || !appliesTo(ev, trainsNow(ev))) { if (old) old.remove(); return; }
    const wrap = document.querySelector("#app .wrap"); if (!wrap) return;
    const html = cardHtml(ev);
    if (old) { if (old.outerHTML !== html.trim()) old.outerHTML = html; return; }
    const hpd = document.getElementById("hpdCard");
    if (hpd) { hpd.insertAdjacentHTML("afterend", html); return; }
    const anchor = document.getElementById("sampleFilters") || wrap.querySelector(".empty") || document.getElementById("driveCopies") || wrap.querySelector(".ev-audit");
    if (anchor) anchor.insertAdjacentHTML("beforebegin", html); else wrap.insertAdjacentHTML("beforeend", html);
  }
  function repaint() { const old = document.getElementById("rpdCard"), ev = evNow(); if (!old || !ev) return mount(); const t = document.createElement("template"); t.innerHTML = cardHtml(ev).trim(); old.replaceWith(t.content.firstChild); }
  /* typing never repaints (the cursor would jump): only the chip, the item title and the "still to add" line are refreshed in place */
  function refreshLive(ev, it) {
    const sm = summary(ev), s = document.getElementById("rpdSum"); if (s) s.innerHTML = chip(sm.text, sm.state === "items" ? (sm.open ? "warn" : "ok") : sm.state === "none_onsite" ? "ok" : "");
    const t = document.querySelector('[data-rpd-title="' + it.id + '"]'); if (t) t.textContent = nameOf(it);
    const gp = gaps(it), el = document.querySelector('[data-rpd-gap="' + it.id + '"]'); if (el) { el.hidden = !gp.length; el.textContent = gp.length ? "Still to add (optional): " + gp.join(", ") + "." : ""; }
    const f = document.querySelector('[data-rpd-sel="' + it.id + '"]'); if (f) f.textContent = filterText(it) ? "Fitted: " + filterText(it) : "No filter chosen yet.";
  }

  /* ---------------- events ---------------- */
  function onClick(e) {
    const b = e.target.closest && e.target.closest("[data-rpd]"); if (!b || !b.closest("#rpdCard")) return;
    const ev = evNow(); if (!ev) return; const act = b.dataset.rpd, it = b.dataset.item ? itemOf(ev, b.dataset.item) : null, h = state(ev, true);
    if (act === "none") { h.status = "none_onsite"; h.items = []; log(ev, "RPD: none onsite", ""); touch(ev); repaint(); return; }
    if (act === "undonone") { h.status = ""; log(ev, "RPD: none onsite undone", ""); touch(ev); repaint(); return; }
    if (act === "add") { h.status = ""; const n = newItem((C().who && C().who()) || "", nowIso(), uid()); h.items.push(n); log(ev, "RPD added", "respirator " + h.items.length); touch(ev); repaint(); return; }
    if (!it) return;
    if (act === "type") { const old = it.type; it.type = old === b.dataset.type ? "" : b.dataset.type; log(ev, "RPD type set", "respirator " + (h.items.indexOf(it) + 1) + ": " + ((typeOf(it.type) || {}).label || "cleared")); touch(ev); repaint(); return; }
    if (act === "filt") { const c = b.dataset.code; if (!filterOf(c)) return; const a = it.filters = it.filters || []; const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); else a.push(c);
      log(ev, "RPD filters set", "respirator " + (h.items.indexOf(it) + 1) + ": " + (filterText(it) || "none")); touch(ev); repaint(); return; }
    if (act === "who") { const id = b.dataset.t; const a = it.appliesTo = it.appliesTo || []; const i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); touch(ev); repaint(); return; }
    if (act === "rm") { if (!confirm("Remove this respirator from the event list?")) return; h.items = h.items.filter(x => x !== it); log(ev, "RPD removed", nameOf(it) || (typeOf(it.type) || {}).label || ""); touch(ev); repaint(); }
  }
  function onInput(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.rpdIn || !el.closest("#rpdCard")) return;
    const ev = evNow(); if (!ev) return; const it = itemOf(ev, el.dataset.item); if (!it) return; const k = el.dataset.rpdIn;
    if (!/^(make|model|size|filterOther|note)$/.test(k)) return;
    it[k] = el.value; touch(ev); refreshLive(ev, it);
  }
  /* audit the typed text once, when the field is left (not per key) */
  function onBlur(e) {
    const el = e.target; if (!el || !el.dataset || !el.dataset.rpdIn || !el.closest || !el.closest("#rpdCard")) return;
    const ev = evNow(); if (!ev) return; const it = itemOf(ev, el.dataset.item); if (!it) return; const k = el.dataset.rpdIn;
    if (!/^(make|model|size|filterOther)$/.test(k)) return;
    const key = it.id + ":" + k; if (str(mem.logged[key]) === str(it[k])) return; mem.logged[key] = it[k];
    log(ev, "RPD " + (k === "filterOther" ? "other filter" : k) + " entered", "respirator " + (state(ev).items.indexOf(it) + 1) + ": " + str(it[k]).slice(0, 80)); touch(ev);
  }

  /* Sample screen and STOP question: "Pick from the onsite RPD list" fills the existing Respirator brand / model box. Nothing else changes. */
  function pickerEl(ev, trainId, inputId, wrapId) {
    const opts = pickOptions(ev, trainId); if (!opts.length) return null;
    const wrap = document.createElement("div"); wrap.id = wrapId; wrap.className = "rpd-pick";
    wrap.innerHTML = '<label>Pick from the onsite RPD list</label><select class="rpd-picksel"><option value="">Choose…</option>' + opts.map(o => '<option value="' + esc(o.id) + '">' + esc(o.label) + (o.mine ? " (ticked for this person)" : "") + "</option>").join("") + '</select><p class="rpd-help">Fills the brand / model below with the type, size and filters. Check it is what this person wears, and edit if needed.</p>';
    wrap.querySelector("select").onchange = x => { const o = opts.find(y => y.id === x.target.value); if (!o) return; const el = document.getElementById(inputId); if (!el) return;
      el.value = o.label; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };   /* change = the app's own autosave */
    return wrap;
  }
  function samplePicker() {
    if (off()) return;
    const v = C().view && C().view(); if (!v || v.page !== "train") return;
    const box = document.getElementById("rpdBox"); if (!box || document.getElementById("rpdPick")) return;
    const t = (C().db().trains || []).find(x => x.id === v.trainId); const ev = t && C().eventById(t.eventId); if (!ev) return;
    const w = pickerEl(ev, t.id, "rpdModel", "rpdPick"); if (w) box.insertAdjacentElement("afterbegin", w);
  }
  function stopPicker(node) {
    if (off() || !node || node.nodeType !== 1) return;
    const m = node.matches && node.matches('[data-cg="air"]') ? node : node.querySelector && node.querySelector('[data-cg="air"]'); if (!m) return;
    const box = m.querySelector("#fuRpdBox"); if (!box || m.querySelector("#fuRpdPick")) return;
    const t = (C().db().trains || []).find(x => x.id === m.dataset.for); const ev = t && C().eventById(t.eventId); if (!ev) return;
    const w = pickerEl(ev, t.id, "fuRpdModel", "fuRpdPick"); if (w) box.insertAdjacentElement("afterbegin", w);
  }

  function install() {
    if (g.__rpd) return; g.__rpd = true;
    if (typeof g.render === "function") { const _r = g.render; g.render = function () { const r = _r.apply(this, arguments); try { mount(); samplePicker(); } catch (e) { console.warn("rpd.js render", e); } return r; }; }
    document.addEventListener("click", onClick); document.addEventListener("input", onInput, true); document.addEventListener("focusout", onBlur, true);
    try { new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(stopPicker))).observe(document.body, { childList: true }); } catch (e) {}
    const st = document.createElement("style");
    st.textContent = ".rpd-card{margin-top:12px}.rpd-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.rpd-help{font-size:13px;opacity:.8;margin:4px 0}"
      + ".rpd-chip{display:inline-block;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;border:1px solid #6B7590;background:#232B45;color:#DDE3F5;white-space:nowrap}"
      + ".rpd-chip.ok{border-color:#2F6B55;background:#11281F;color:#9FE0C4}.rpd-chip.warn{border-color:#6B5A2E;background:#2A2412;color:#E8D9A8}"
      + ".rpd-item{margin-top:12px;padding:12px;border:1px solid var(--edge,#3A4A7A);border-radius:12px}.rpd-ih{display:flex;justify-content:space-between;align-items:center;gap:8px}.rpd-sub{font-weight:400;opacity:.75;margin-left:4px}"
      + ".rpd-rm{background:transparent;color:inherit;border:1px solid var(--edge,#3A4A7A);border-radius:8px;min-height:36px;padding:0 10px}"
      + ".rpd-chips{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}.rpd-tchip,.rpd-fchip,.rpd-wchip{min-height:44px;border-radius:999px;border:1px solid var(--edge,#3A4A7A);background:transparent;color:inherit;padding:0 14px;font-size:14px}"
      + ".rpd-fchip{min-height:40px;padding:0 12px;font-weight:700}.rpd-tchip.on,.rpd-fchip.on,.rpd-wchip.on{background:#11281F;border-color:#2F6B55;color:#9FE0C4;font-weight:700}"
      + ".rpd-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}.rpd-filters{margin-top:6px}.rpd-fgl{font-size:13px;font-weight:700;opacity:.85;margin-top:6px}"
      + ".rpd-add{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.rpd-btn{min-height:44px;display:inline-flex;align-items:center;justify-content:center;flex:1 1 150px;cursor:pointer}"
      + ".rpd-todo{color:#E8D9A8}.rpd-sumline{font-weight:700;margin:6px 0}.rpd-sumline.ok{color:#9FE0C4}.rpd-msg{font-size:14px;min-height:18px;margin:8px 0 0}.rpd-pick{margin-bottom:8px}.rpd-pick select{min-height:44px;width:100%}";
    document.head.appendChild(st);
    try { g.render(); } catch (e) {}
  }
  if (document.readyState === "complete") setTimeout(install, 0); else g.addEventListener("load", install);
  g.ENVSS_RPD = { version: RPD_VERSION, loaded: true, TYPES, FILTER_GROUPS, FILTERS, MAKES, typeOf, filterOf, needsFilters, newState, newItem, filterCodes, filterText, modelText, gaps, summary, appliesTo, pickOptions };
})(typeof window !== "undefined" ? window : globalThis);
