/* ENVSS Field v48.13: Respirator fit testing (standalone event type, TSI-layout Vision OCR with an on-device fallback,
   closer TSI PDF with branded header, no photo page, How-to guide link, one Drive copy per PDF/zip).
   Event type "fit", codes {job}-RFT-{seq} (legacy {job}-FIT-{seq} still recognised); it does not link to any other event. Photo + Google Vision OCR (default);
   with no internet the photo is read on the device (Tesseract.js, cached for offline use) and re-read with Vision
   when back online if nobody has edited it yet. Confirm, the individual signs on the phone, and the ENVSS
   technician’s sign-off is filled in from their Google sign-in (name, email, date and time AWST). A4 TSI-layout
   PDF (signed or unsigned), Drive copy into {job}_Field-App/Fit-Tests, zip download. No Podio writes. */
(function (root) {
  "use strict";
  const VERSION = "48.23";   /* v48.23: deviceReadPasses exported for the noise SLM photo reader (fit-test reading unchanged).  v48.22: version bump only.  v48.21: version bump only.  v48.20: version bump only.  v48.19 release: capture guards (v48.19c) + fit help. v48.19c: a report cannot be signed or made into a PDF until pass/fail, company, respirator model and protocol are filled in; the confirm form can no longer blank values the photo reader found (collectForm keeps the record value for any box the tech did not touch); OCR (first read and retake) lands on the live record and fills the fields; "Still to fill in" list; an empty report is not saved or counted. v48.19 fit help: event-screen button helpers, Enter manually help, list unsigned reports before complete, guided walkthrough, PortaCount daily check, checks panel. v48.18: version bump only */

  const PDF_SRC = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
  const ZIP_SRC = "https://cdn.jsdelivr.net/npm/jszip@3.10.2/dist/jszip.min.js";
  const OCR_FN = "ocr-fit-report";
  /* Drive copy worker (Apps Script v48.13) files fit-test PDFs and zips in {job}_Field-App/Fit-Tests (it routes on the
     -RFT- / legacy -FIT- event code; this name is for display and tests). */
  const DRIVE_SUBFOLDER = "Fit-Tests";
  /* On-device OCR (offline fallback). Pinned versions; assets are kept in their own Cache Storage bucket. */
  const TESS = {
    lib: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js",
    worker: "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
    coreSimd: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core-simd-lstm.wasm.js",
    core: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1/tesseract-core-lstm.wasm.js",
    langDir: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int",
    lang: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    cache: "envss-ocr-tesseract-5.1.1",
    edge: 2000,
    psm: "11"
  };
  const LABEL_ROWS = [
    ["ID NUMBER", "idNumber"],
    ["LAST NAME", "lastName"],
    ["FIRST NAME", "firstName"],
    ["COMPANY", "company"],
    ["LOCATION", "location"],
    ["TEST DATE", "testDateRaw"],
    ["DUE DATE", "dueDateRaw"],
    ["PORTACOUNT S/N", "portaCountSn"],
    ["PORTACOUNT SN", "portaCountSn"],
    ["N95-COMPANION", "n95Companion"],
    ["N95 COMPANION", "n95Companion"],
    ["RESPIRATOR STYLE", "respiratorStyle"],
    ["RESPIRATOR SIZE", "respiratorSize"],
    ["SIZE", "respiratorSize"],
    ["MANUFACTURER", "manufacturer"],
    ["MODEL", "model"],
    ["PROTOCOL", "protocol"],
    ["PASS LEVEL", "passLevelRaw"],
    ["APPROVAL", "approval"],
    ["EFFICIENCY<99%", "efficiency"],
    ["EFFICIENCY <99%", "efficiency"],
    ["OVERALL FF", "overallFfRaw"],
    ["FITTEST OPERATOR", "operator"],
    ["FIT TEST OPERATOR", "operator"],
    ["NAME", "operatorName"],
    ["RESPIRATOR", "respirator"],
    ["NOTE", "note"]
  ];

  function pad(n) { return String(n).padStart(2, "0"); }
  function trim(s) { return String(s == null ? "" : s).trim(); }
  function esc(s) { return typeof root.esc === "function" ? root.esc(s) : String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  function isFitEvent(ev) {
    return !!(ev && (ev.type === "fit" || /-(FIT|RFT|HPFT)-\d+/i.test(String(ev.code || ""))));
  }
  function fitSeqOf(code) {
    const m = String(code || "").match(/-(?:FIT|RFT|HPFT)-(\d+)/i);
    return m ? m[1] : "";
  }
  function nextFitSeq(projectId, events, deletions) {
    const evs = events || (typeof db !== "undefined" && db && db.events) || [];
    const dels = deletions || (typeof db !== "undefined" && db && db.deletions) || [];
    const codes = evs.filter(e => e.projectId === projectId && isFitEvent(e)).map(e => e.code)
      .concat(dels.filter(d => d && d.tombstone === "event" && d.projectId === projectId && (d.type === "fit" || /-(FIT|RFT|HPFT)-\d+/i.test(String(d.code || "")))).map(d => d.code));
    const max = codes.map(c => parseInt(fitSeqOf(c), 10) || 0).reduce((a, b) => Math.max(a, b), 0);
    return String(max + 1).padStart(3, "0");
  }
  function fitEventCode(project, seq) {
    const num = (project && project.number) || "";
    return num + "-RFT-" + seq;
  }

  function safeToken(s, fallback) {
    const t = trim(s).replace(/[^\w]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    return t || fallback || "Unknown";
  }
  function fileNameFor(rep) {
    const d = (rep && rep.testDate) || parseTsiDate(rep && rep.testDateRaw);
    const datePart = (d && d.displayDashed) || "undated";
    const sur = safeToken(rep && (rep.lastName || (rep.person && rep.person.last)), "Surname");
    const first = safeToken(rep && (rep.firstName || (rep.person && rep.person.first)), "First");
    const model = safeToken(rep && (rep.model || rep.respirator), "Respirator");
    const fail = rep && rep.result === "FAIL" ? "_Fail" : "";
    return sur + "_" + first + "_" + model + fail + "_" + datePart + ".pdf";
  }

  function monthNum(s) {
    const m = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
    return m[String(s || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4)] || m[String(s || "").toUpperCase().slice(0, 3)] || 0;
  }
  function expandMergedDate(raw) {
    /* "2412NOV2026", "25NOV2026", "25 NOV2026", "25 NOV 2026 10:45" */
    const t = String(raw || "").toUpperCase().replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
    if (!t) return "";
    const compact = t.replace(/\s+/g, "");
    const m = compact.match(/^(\d{1,2})(\d{2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*(\d{4}|\d{2})(?:[ T]?(\d{1,2})[:.]?(\d{2})?)?$/);
    if (m) {
      const day = +m[1], mon = monthNum(m[3]), y = +(m[4].length === 2 ? 2000 + +m[4] : m[4]);
      if (day && mon && y) {
        let out = pad(day) + "/" + pad(mon) + "/" + y;
        if (m[5] != null) out += " " + pad(m[5]) + ":" + pad(m[6]);
        return out;
      }
    }
    const spaced = t.match(/\b(\d{1,2})\s*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEPT?|OCT|NOV|DEC)[A-Z]*\s+(\d{4}|\d{2})(?:\s+(\d{1,2})[:.](\d{2}))?\b/);
    if (spaced) {
      const day = +spaced[1], mon = monthNum(spaced[2]), y = +(spaced[3].length === 2 ? 2000 + +spaced[3] : spaced[3]);
      if (day && mon && y) {
        let out = pad(day) + "/" + pad(mon) + "/" + y;
        if (spaced[4] != null) out += " " + pad(spaced[4]) + ":" + spaced[5];
        return out;
      }
    }
    return "";
  }
  function parseTsiDate(raw) {
    const out = { raw: trim(raw), iso: "", display: "", displayDashed: "", time: "", flag: "", year: 0, month: 0, day: 0 };
    if (!out.raw) { out.flag = "missing"; return out; }
    const expanded = expandMergedDate(out.raw);
    const src = expanded || out.raw;
    const m = String(src).match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (!m) { out.flag = "unparsed"; return out; }
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    let day, month, flag = "";
    if (a > 12 && b >= 1 && b <= 12) { day = a; month = b; }
    else if (b > 12 && a >= 1 && a <= 12) { day = b; month = a; } /* US order, resolved silently */
    else if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      day = a; month = b;
      if (a !== b) flag = "ambiguous";
    }
    else { out.flag = "unparsed"; return out; }
    out.year = y; out.month = month; out.day = day; out.flag = flag;
    out.iso = y + "-" + pad(month) + "-" + pad(day);
    out.display = pad(day) + "/" + pad(month) + "/" + y;
    out.displayDashed = pad(day) + "-" + pad(month) + "-" + y;
    if (m[4] != null) out.time = pad(m[4]) + ":" + m[5];
    else {
      const tm = String(out.raw).match(/\b(\d{1,2})[:.](\d{2})\b/);
      if (tm) out.time = pad(tm[1]) + ":" + tm[2];
    }
    return out;
  }

  function parseFf(s) {
    const raw = trim(s);
    if (!raw) return { raw: "", value: null, plus: false };
    const plus = /\+$/.test(raw);
    const n = parseFloat(raw.replace(/,/g, "").replace(/\+$/, ""));
    return { raw, value: Number.isFinite(n) ? n : null, plus };
  }
  function ffMeets(ff, level) {
    if (!ff || ff.value == null || level == null || !Number.isFinite(level)) return null;
    return ff.value >= level;
  }
  function parseYesNo(s) {
    const t = trim(s).toLowerCase();
    if (/^(yes|y|pass|true)$/.test(t)) return "yes";
    if (/^(no|n|fail|false)$/.test(t)) return "no";
    return "";
  }
  function labelKey(line) {
    const u = normTok(line).replace(/:$/, "");
    let best = null, bestLen = 0;
    LABEL_ROWS.forEach(function (pair) {
      const lab = pair[0];
      if (u === lab || u.indexOf(lab + " ") === 0 || u.indexOf(lab + ":") === 0) {
        if (lab.length > bestLen) { best = pair; bestLen = lab.length; }
      }
    });
    return best;
  }
  function valueAfter(line, lab) {
    const re = new RegExp("^" + lab.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*[:#]?", "i");
    return trim(line.replace(re, ""));
  }

  function parseExercises(lines, startAt) {
    const rows = [];
    let i = startAt;
    for (; i < lines.length; i++) {
      const u = lines[i].toUpperCase().replace(/\s+/g, " ");
      if (/^OVERALL\s*FF/.test(u) || /^FITTEST\s*OPERATOR/.test(u) || /^FIT TEST OPERATOR/.test(u)) break;
      if (/^EXERCISE\b/.test(u) && /FIT FACTOR/.test(u)) continue;
      const m = lines[i].match(/^(.+?)\s+(\d+\s*s?)\s+(\d[\d.+]*)\s+(Yes|No|PASS|FAIL|Y|N)\s*$/i);
      if (m) {
        rows.push({ exercise: trim(m[1]), duration: trim(m[2]), fitFactorRaw: trim(m[3]), passRaw: trim(m[4]), fitFactor: parseFf(m[3]), pass: parseYesNo(m[4]) });
        continue;
      }
      const m2 = lines[i].match(/^(.+?)\s+(\d[\d.+]*)\s+(Yes|No|PASS|FAIL|Y|N)\s*$/i);
      if (m2 && !labelKey(lines[i])) {
        rows.push({ exercise: trim(m2[1]), duration: "", fitFactorRaw: trim(m2[2]), passRaw: trim(m2[3]), fitFactor: parseFf(m2[2]), pass: parseYesNo(m2[3]) });
      }
    }
    return { rows, next: i };
  }

  function normTok(s) {
    return String(s || "").toUpperCase().replace(/[™®©]/g, "").replace(/[_.,]/g, "").replace(/\s+/g, " ").trim();
  }
  function boxOf(bb, pw, ph) {
    const verts = (bb && (bb.vertices || bb.normalizedVertices)) || [];
    const norm = !!(bb && bb.normalizedVertices && !bb.vertices);
    const pts = verts.map(function (v) {
      const x = v && v.x != null ? v.x : 0, y = v && v.y != null ? v.y : 0;
      return { x: norm ? x * pw : x, y: norm ? y * ph : y };
    });
    if (!pts.length) return null;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    return { x0: Math.min.apply(null, xs), x1: Math.max.apply(null, xs), y0: Math.min.apply(null, ys), y1: Math.max.apply(null, ys) };
  }
  function withCenter(b) {
    if (!b) return null;
    b.w = b.x1 - b.x0; b.h = b.y1 - b.y0;
    b.xc = (b.x0 + b.x1) / 2; b.yc = (b.y0 + b.y1) / 2;
    return b;
  }
  function unionBox(a, b) {
    return withCenter({ x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) });
  }
  function yOverlap(a, b) {
    const top = Math.max(a.y0, b.y0), bot = Math.min(a.y1, b.y1);
    return Math.max(0, bot - top);
  }
  function sameRow(a, b) {
    const ov = yOverlap(a, b);
    const lim = Math.max(8, 0.35 * Math.min(a.h || (a.y1 - a.y0), b.h || (b.y1 - b.y0), 40));
    if (ov >= lim) return true;
    return Math.abs(a.yc - b.yc) <= Math.max(a.h, b.h, 14) * 0.7;
  }

  function wordsFromPages(pages) {
    const words = [];
    (pages || []).forEach(function (page) {
      const pw = page.width || 1, ph = page.height || 1;
      (page.blocks || []).forEach(function (block) {
        (block.paragraphs || []).forEach(function (para) {
          (para.words || []).forEach(function (word) {
            const text = (word.symbols || []).map(s => s.text || "").join("");
            const b = withCenter(boxOf(word.boundingBox, pw, ph));
            if (text && b) words.push({ text: text, n: normTok(text), used: false, pageW: pw, pageH: ph, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, xc: b.xc, yc: b.yc, w: b.w, h: b.h });
          });
        });
      });
    });
    return words;
  }
  function wordsFromAnnotations(annotations) {
    const words = [];
    (annotations || []).forEach(function (a, i) {
      if (i === 0) return; /* first item is the full text */
      const text = a.description || a.text || "";
      const b = withCenter(boxOf(a.boundingPoly || a.boundingBox, 1, 1));
      if (text && b && !/\n/.test(text)) words.push({ text: text, n: normTok(text), used: false, pageW: 0, pageH: 0, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, xc: b.xc, yc: b.yc, w: b.w, h: b.h });
    });
    return words;
  }
  function wordsFromVision(extras) {
    extras = extras || {};
    let words = wordsFromPages(extras.pages);
    if (!words.length) words = wordsFromAnnotations(extras.annotations);
    words.sort(function (a, b) { return a.yc - b.yc || a.x0 - b.x0; });
    return words;
  }

  function labelTokens(lab) {
    const u = normTok(lab).replace(/<99%/g, " <99%").replace(/N95-COMPANION/g, "N95 COMPANION").replace(/S\/N/g, "S/N");
    const parts = u.split(" ").filter(Boolean);
    const out = [];
    parts.forEach(function (p) {
      if (p === "S/N" || p === "SN") out.push(["S/N", "SN", "S"]);
      else if (p === "N95") out.push(["N95-COMPANION", "N95COMPANION", "N95"]);
      else if (p === "COMPANION") out.push(["COMPANION", "-COMPANION"]);
      else if (p.indexOf("EFFICIENCY") === 0) out.push(["EFFICIENCY<99%", "EFFICIENCY"]);
      else out.push([p]);
    });
    return out;
  }
  function tokMatch(wordN, options) {
    return options.some(function (opt) {
      if (wordN === opt) return true;
      if (opt === "S" && (wordN === "S" || wordN === "S/" || wordN === "S/N")) return true;
      if (opt === "N95" && (wordN === "N95" || wordN.indexOf("N95-") === 0)) return true;
      if (opt === "EFFICIENCY" && wordN.indexOf("EFFICIENCY") === 0) return true;
      return false;
    });
  }
  function findLabelHits(words) {
    const specs = LABEL_ROWS.map(function (pair, idx) { return { lab: pair[0], field: pair[1], toks: labelTokens(pair[0]), idx: idx, len: pair[0].length }; });
    specs.sort(function (a, b) { return b.len - a.len; });
    const hits = [];
    const taken = new Set();
    function closeOnRow(a, b) {
      if (!sameRow(a, b)) return false;
      const gap = b.x0 - a.x1;
      return gap >= -4 && gap < Math.max(28, a.h * 2.2);
    }
    specs.forEach(function (spec) {
      for (let i = 0; i < words.length; i++) {
        if (taken.has(i) || !tokMatch(words[i].n, spec.toks[0])) continue;
        const idxs = [i];
        let ok = true;
        let last = words[i];
        for (let t = 1; t < spec.toks.length; t++) {
          let found = -1;
          for (let j = 0; j < words.length; j++) {
            if (taken.has(j) || idxs.indexOf(j) >= 0) continue;
            if (tokMatch(words[j].n, spec.toks[t]) && closeOnRow(last, words[j])) { found = j; break; }
          }
          /* S/N may arrive as S / N */
          if (found < 0 && spec.toks[t][0] === "S/N") {
            for (let j = 0; j < words.length; j++) {
              if (taken.has(j)) continue;
              if ((words[j].n === "N" || words[j].n === "/N") && closeOnRow(last, words[j])) { found = j; break; }
            }
          }
          if (found < 0) { ok = false; break; }
          idxs.push(found); last = words[found];
        }
        if (!ok) continue;
        /* "NAME" must not be the NAME in FIRST/LAST NAME */
        if (spec.lab === "NAME") {
          const box0 = words[idxs[0]];
          const stolen = words.some(function (w, wi) {
            return !idxs.includes(wi) && (w.n === "FIRST" || w.n === "LAST") && sameRow(w, box0) && box0.x0 - w.x1 < 40;
          });
          if (stolen) continue;
        }
        if (spec.lab === "SIZE") {
          const box0 = words[idxs[0]];
          const stolen = words.some(function (w, wi) {
            return !idxs.includes(wi) && (w.n === "ONE" || w.n === "RESPIRATOR") && sameRow(w, box0) && Math.abs(w.x0 - box0.x0) < 200;
          });
          if (stolen) continue;
        }
        let box = { x0: words[idxs[0]].x0, x1: words[idxs[0]].x1, y0: words[idxs[0]].y0, y1: words[idxs[0]].y1 };
        idxs.forEach(function (k) { box = unionBox(box, words[k]); });
        idxs.forEach(function (k) { taken.add(k); words[k].used = true; });
        /* Swallow leftover hyphen / S/N fragments on the same row (Vision often splits N95-COMPANION and S/N). */
        words.forEach(function (w, wi) {
          if (taken.has(wi) || !sameRow(w, box)) return;
          if (w.x0 < box.x1 - 2 || w.x0 - box.x1 > 22) return;
          const trail = /^(COMPANION|-COMPANION|\/N|\/|N|S\/N|SN|<99%|99%)$/;
          if (trail.test(w.n) || (spec.field === "n95Companion" && /COMPANION/.test(w.n)) || (spec.field === "portaCountSn" && /^(S\/N|SN|\/N|\/|N)$/.test(w.n)) || (spec.field === "efficiency" && /99/.test(w.n))) {
            taken.add(wi); w.used = true; idxs.push(wi); box = unionBox(box, w);
          }
        });
        hits.push({ field: spec.field, lab: spec.lab, box: box, idxs: idxs, xc: box.xc, yc: box.yc });
        break;
      }
    });
    return hits;
  }

  function joinWords(ws) {
    if (!ws.length) return "";
    const rows = [];
    ws.slice().sort(function (a, b) { return a.yc - b.yc || a.x0 - b.x0; }).forEach(function (w) {
      const last = rows[rows.length - 1];
      if (!last || !sameRow(last[0], w)) rows.push([w]);
      else last.push(w);
    });
    return rows.map(function (row) {
      row.sort(function (a, b) { return a.x0 - b.x0; });
      let out = "";
      row.forEach(function (w, i) {
        const prev = row[i - 1];
        const glued = prev && (w.x0 - prev.x1 < 2);
        out += (i && !glued ? " " : "") + w.text;
      });
      return out;
    }).join(" ").replace(/\s+/g, " ").trim();
  }
  function isSectionHeader(w) {
    const n = w.n;
    return n === "EXERCISE" || n === "DURATION" || n === "OVERALL" || n === "FITTEST" || n === "PROTOCOL" || n === "APPROVAL" || n === "EFFICIENCY" || n.indexOf("EFFICIENCY") === 0;
  }

  function isValidFfToken(s) {
    return /^\d+\+?$/.test(trim(s));
  }
  function isClockToken(s) {
    const t = trim(s).toUpperCase().replace(/\s+/g, "");
    return /^\d{1,2}:\d{2}(AM|PM)$/.test(t) || t === "AM" || t === "PM";
  }
  function isTaskbarToken(s) {
    const n = normTok(s);
    if (n === "SEARCH" || n === "ENG" || n === "CORTANA" || n === "TASKVIEW") return true;
    if (isClockToken(s)) return true;
    return false;
  }
  function clipWordsToReport(words) {
    if (!words.length) return words;
    const pageH = (words[0].pageH) || Math.max.apply(null, words.map(w => w.y1));
    const pageW = (words[0].pageW) || Math.max.apply(null, words.map(w => w.x1));
    const title = words.filter(function (w) { return w.n === "FIT" || w.n === "TEST" || w.n === "REPORT"; });
    let top = 0;
    if (title.length) top = Math.min.apply(null, title.map(w => w.y0)) - 30;
    const foot = words.filter(function (w) {
      return w.n === "NAME" || w.n === "FITTEST" || w.n === "OPERATOR" || (w.n === "DATE" && w.yc > pageH * 0.4);
    });
    let bottom = pageH;
    if (foot.length) {
      const fy = Math.max.apply(null, foot.map(w => w.y1));
      bottom = Math.max(fy + 80, pageH * 0.55);
    }
    /* Taskbar lives at the bottom of a laptop screenshot. */
    const barY = pageH * 0.9;
    return words.filter(function (w) {
      if (w.yc < top - 8) return false;
      if (isTaskbarToken(w.text) || isTaskbarToken(w.n)) return false;
      /* "US" keyboard tile next to ENG / the clock, near the bottom */
      if (w.n === "US" && w.yc > barY) return false;
      if (w.yc > bottom && w.yc > barY) return false;
      if (w.yc > barY && /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(w.text)) return false;
      return true;
    });
  }
  function clusterLabelRows(hits) {
    const sorted = hits.slice().sort(function (a, b) { return a.box.yc - b.box.yc || a.box.x0 - b.box.x0; });
    const rows = [];
    sorted.forEach(function (h) {
      const row = rows.find(function (r) { return sameRow(r[0].box, h.box); });
      if (row) row.push(h);
      else rows.push([h]);
    });
    rows.forEach(function (r) { r.sort(function (a, b) { return a.box.x0 - b.box.x0; }); });
    return rows;
  }
  function columnSpanFor(hit, row, pageW) {
    const i = row.indexOf(hit);
    const prev = i > 0 ? row[i - 1] : null;
    const next = row[i + 1] || null;
    const left = prev ? (prev.box.x1 + hit.box.x0) / 2 : Math.max(-10, hit.box.x0 - 30);
    const right = next ? (hit.box.x1 + next.box.x0) / 2 : pageW + 20;
    return { left: left, right: right };
  }
  function nextRowY(hit, rows) {
    const yi = rows.findIndex(function (r) { return r.indexOf(hit) >= 0; });
    if (yi < 0 || yi === rows.length - 1) return 1e9;
    return Math.min.apply(null, rows[yi + 1].map(function (h) { return h.box.y0; }));
  }
  function valueWordsForSpan(hit, row, rows, words, pageW, limitY) {
    const span = columnSpanFor(hit, row, pageW);
    const unused = words.filter(function (w) { return !w.used; });
    unused.forEach(function (w) {
      if (isSectionHeader(w) && w.y0 > hit.box.y1 && w.xc >= span.left && w.x0 < span.right) limitY = Math.min(limitY, w.y0);
    });
    const same = unused.filter(function (w) {
      return w.x0 >= hit.box.x1 - 4 && w.x0 < span.right && w.x1 > hit.box.x1 && sameRow(w, hit.box) && !isSectionHeader(w) && !isTaskbarToken(w.text);
    });
    let chosen = same.slice();
    const lineH = Math.max(14, hit.box.h * 1.8);
    if (!chosen.length) {
      const cap = Math.min(limitY, hit.box.y1 + lineH * 8);
      chosen = unused.filter(function (w) {
        return w.yc > hit.box.y1 - 2 && w.y0 < cap - 2 && w.xc >= span.left && w.xc < span.right && !isSectionHeader(w) && !isTaskbarToken(w.text);
      });
    } else {
      const maxY = chosen.reduce(function (m, w) { return Math.max(m, w.y1); }, hit.box.y1);
      unused.forEach(function (w) {
        if (chosen.indexOf(w) >= 0 || isSectionHeader(w) || isTaskbarToken(w.text)) return;
        if (w.y0 >= maxY - 2 && w.y0 < limitY - 2 && w.xc >= span.left && w.xc < span.right) {
          if (w.y0 - maxY < Math.max(36, lineH * 2.4)) chosen.push(w);
        }
      });
    }
    const nextInCol = (function () {
      const yi = rows.findIndex(function (r) { return r.indexOf(hit) >= 0; });
      for (let r = yi + 1; r < rows.length; r++) {
        const h = rows[r].find(function (x) {
          const s = columnSpanFor(x, rows[r], pageW);
          return x.box.xc >= span.left && x.box.xc < span.right;
        });
        if (h) return h;
      }
      return null;
    })();
    chosen = chosen.filter(function (w) {
      if (nextInCol && (sameRow(w, nextInCol.box) || w.yc >= nextInCol.box.y0 - 2)) return false;
      return !row.some(function (h) {
        if (h === hit) return false;
        return w.x0 < h.box.x1 && w.x1 > h.box.x0 && w.y0 < h.box.y1 && w.y1 > h.box.y0;
      });
    });
    return chosen;
  }
  function parseExercisesFromWords(words, hits) {
    const headers = {};
    words.forEach(function (w) {
      const n = w.n;
      if (n === "EXERCISE" && !headers.exercise) headers.exercise = w;
      else if (n === "DURATION" && !headers.duration) headers.duration = w;
      else if ((n === "FIT" || n === "FACTOR") && !headers.factor) {
        const other = words.find(function (x) { return (n === "FIT" ? x.n === "FACTOR" : x.n === "FIT") && sameRow(x, w) && Math.abs(x.x0 - w.x0) < 90; });
        if (other) headers.factor = n === "FIT" ? w : other;
      } else if (n === "PASS" && !headers.pass) {
        if ((headers.factor && sameRow(w, headers.factor) && w.x0 > headers.factor.x0) ||
            (headers.duration && sameRow(w, headers.duration) && w.x0 > headers.duration.x0)) headers.pass = w;
      }
    });
    if (!headers.exercise) return { rows: [], overall: null };
    const top = headers.exercise.y1;
    const op = words.find(function (w) { return w.n === "FITTEST" || w.n === "OPERATOR"; });
    const bottom = op ? op.y0 : 1e9;
    const xEx = headers.exercise.x0 - 16;
    const xDur = headers.duration ? headers.duration.x0 - 16 : xEx + 120;
    const xFf = headers.factor ? headers.factor.x0 - 16 : xDur + 80;
    const xPass = headers.pass ? headers.pass.x0 - 16 : xFf + 80;
    const body = words.filter(function (w) { return w.yc > top + 1 && w.y0 < bottom - 1 && !isTaskbarToken(w.text); });
    const ys = body.slice().sort(function (a, b) { return a.yc - b.yc; });
    const rows = [];
    ys.forEach(function (w) {
      const last = rows[rows.length - 1];
      if (!last || w.yc - last[0].yc > Math.max(14, (w.h || 12) * 0.9)) rows.push([w]);
      else last.push(w);
    });
    function col(texts, from, to) {
      return joinWords(texts.filter(function (w) { return w.xc >= from && w.xc < to; }));
    }
    const raw = [];
    rows.forEach(function (row) {
      const texts = row.slice().sort(function (a, b) { return a.x0 - b.x0; });
      const name = col(texts, -10, xDur);
      const dur = col(texts, xDur, xFf);
      const ff = col(texts, xFf, xPass);
      const p = col(texts, xPass, 1e9);
      raw.push({ exercise: name, duration: dur, fitFactorRaw: ff, passRaw: p, words: texts });
    });
    /* Merge a tilted split ("HEAD UP" / "AND DOWN") into one row. */
    const merged = [];
    raw.forEach(function (r) {
      const prev = merged[merged.length - 1];
      const name = trim(r.exercise);
      const ffOk = isValidFfToken(r.fitFactorRaw);
      const passOk = !!parseYesNo(r.passRaw);
      if (prev && name && !ffOk && !passOk && !isValidFfToken(prev.fitFactorRaw)) {
        prev.exercise = trim(prev.exercise + " " + name);
        if (r.duration) prev.duration = trim((prev.duration || "") + " " + r.duration);
        return;
      }
      if (prev && name && !/^OVERALL/i.test(name) && !ffOk && !passOk && (isValidFfToken(prev.fitFactorRaw) || parseYesNo(prev.passRaw)) && !trim(r.duration)) {
        /* orphan name fragment under a complete row: only merge if it continues the name */
        if (/^(AND|DOWN|SIDE|TO|OVER|UP)$/i.test(name) || /^(AND|UP|DOWN|SIDE)/i.test(name)) {
          prev.exercise = trim(prev.exercise + " " + name);
          return;
        }
      }
      merged.push(r);
    });
    const out = [];
    let overall = null;
    merged.forEach(function (r) {
      const name = trim(r.exercise).replace(/\s+/g, " ");
      if (!name || /^EXERCISE$/i.test(name)) return;
      /* Keep only a duration that looks like seconds, a validated FF, and Yes/No. */
      let dur = trim(r.duration);
      const durM = dur.match(/\b(\d{1,3})\s*s?\b/i);
      dur = durM ? durM[1] : "";
      let ffRaw = trim(r.fitFactorRaw);
      if (!isValidFfToken(ffRaw)) {
        const m = ffRaw.match(/\b(\d+\+)\b/) || ffRaw.match(/\b(\d{2,4})\b/);
        ffRaw = m && isValidFfToken(m[1]) ? m[1] : "";
      }
      const pass = parseYesNo(r.passRaw);
      if (/^OVERALL\s*FF?$/i.test(name)) {
        overall = { fitFactorRaw: ffRaw, passRaw: pass ? (pass === "yes" ? "Yes" : "No") : "", fitFactor: parseFf(ffRaw), pass: pass };
        return;
      }
      if (!ffRaw && !pass && !dur) return;
      if (ffRaw && !isValidFfToken(ffRaw)) return;
      out.push({ exercise: name, duration: dur, fitFactorRaw: ffRaw, passRaw: r.passRaw, fitFactor: parseFf(ffRaw), pass: pass });
    });
    return { rows: out, overall: overall };
  }

  /* v48.13: on-device photos are often tilted or slightly curved, so a row's name, duration, fit factor and Pass can sit
     at different heights. Pair the table by order down each column instead of by height (used for device reads only). */
  function parseExercisesByRank(words) {
    const exHead = words.find(function (w) { return w.n === "EXERCISE"; });
    if (!exHead) return { rows: [], overall: null };
    const durHead = words.find(function (w) { return w.n === "DURATION"; });
    const ffHead = words.find(function (w) { return w.n === "FACTOR" || w.n === "FACTO" || w.n === "FACTO!"; }) || words.find(function (w) { return w.n === "FIT" && w.yc > exHead.y0 - 40 && w.x0 > exHead.x1 + 200; });
    const passHead = words.find(function (w) { return w.n === "PASS" && w.yc > exHead.y0 - 40 && w.yc < exHead.y1 + 40 && (!ffHead || w.x0 > ffHead.x1); });
    const op = words.find(function (w) { return (w.n === "FITTEST" || w.n === "OPERATOR") && w.yc > exHead.yc; });
    const top = Math.min(exHead.y1, durHead ? durHead.y1 : 1e9, ffHead ? ffHead.y1 : 1e9) - 2;
    const bottom = op ? op.y0 - 2 : 1e9;
    const body = words.filter(function (w) { return w.yc > top && w.yc < bottom && !isTaskbarToken(w.text); });
    const xDur = durHead ? durHead.x0 - 20 : exHead.x1 + 260;
    const xFf = ffHead ? (ffHead.n === "FIT" ? ffHead.x0 : ffHead.x0 - 40) - 30 : xDur + 220;
    const xPass = passHead ? passHead.x0 - 40 : xFf + 220;
    const nameWords = body.filter(function (w) { return w.xc >= exHead.x0 - 30 && w.xc < xDur && /[A-Z]{2,}/.test(w.n) && w.n !== "EXERCISE"; });
    const lines = [];
    nameWords.slice().sort(function (a, b) { return a.yc - b.yc; }).forEach(function (w) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(w.yc - last.yc) < Math.max(8, w.h * 0.6)) { last.words.push(w); }
      else lines.push({ yc: w.yc, words: [w] });
    });
    const names = lines.map(function (l) { return { yc: l.yc, text: joinWords(l.words), words: l.words }; })
      .filter(function (l) { return /^(OVERALL|[A-Z ]{3,})/.test(normTok(l.text)); });
    const col = function (from, to, test) {
      return body.filter(function (w) { return w.xc >= from && w.xc < to && test(w.text); }).sort(function (a, b) { return a.yc - b.yc; });
    };
    const durs = col(xDur, xFf, function (t) { return /^\d{1,3}$/.test(trim(t)); });
    const ffs = col(xFf, xPass, isValidFfToken);
    const passes = col(xPass, 1e9, function (t) { return !!parseYesNo(t); });
    function pick(list, i, n) {
      if (list.length === n) return list[i] || null;
      /* Counts differ: nearest by height after the first item's offset. */
      if (!list.length || !names.length) return null;
      const off = list[0].yc - names[0].yc;
      const want = names[i].yc + off;
      let best = null, bd = 1e9;
      list.forEach(function (w) { const d = Math.abs(w.yc - want); if (d < bd) { bd = d; best = w; } });
      return bd < 18 ? best : null;
    }
    const out = [];
    let overall = null;
    const exNames = names.filter(function (l) { return !/^OVERALL/.test(normTok(l.text)); });
    const nOverall = names.length - exNames.length;
    names.forEach(function (l, i) {
      const isOverall = /^OVERALL/.test(normTok(l.text));
      const ff = pick(ffs, i, names.length);
      const ps = pick(passes, i, names.length);
      if (isOverall) {
        const raw = ff ? trim(ff.text) : "";
        const pass = ps ? parseYesNo(ps.text) : "";
        overall = { fitFactorRaw: raw, passRaw: ps ? ps.text : "", fitFactor: parseFf(raw), pass: pass };
        return;
      }
      const d = pick(durs, i, exNames.length + (durs.length > exNames.length ? nOverall : 0));
      const raw = ff ? trim(ff.text) : "";
      const name = trim(l.text).replace(/\s+/g, " ").toUpperCase();
      const known = KNOWN_EXERCISES.find(function (k) { return k === name; }) || name;
      out.push({ exercise: known, duration: d ? trim(d.text) : "", fitFactorRaw: raw, passRaw: ps ? ps.text : "", fitFactor: parseFf(raw), pass: ps ? parseYesNo(ps.text) : "" });
    });
    return { rows: out.filter(function (r) { return r.fitFactorRaw || r.pass || r.duration; }), overall: overall };
  }

  function estimateAngle(words) {
    const angs = [];
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j < words.length; j++) {
        const a = words[i], b = words[j];
        const dx = b.xc - a.xc, dy = b.yc - a.yc;
        if (Math.abs(dx) > 80 && Math.abs(dy) < 22) angs.push(Math.atan2(dy, dx));
      }
    }
    if (angs.length < 6) return 0;
    angs.sort(function (a, b) { return a - b; });
    return angs[Math.floor(angs.length / 2)];
  }
  function applyDeskew(words, angle) {
    if (!angle || Math.abs(angle) < (0.4 * Math.PI / 180)) return words;
    const c = Math.cos(-angle), s = Math.sin(-angle);
    const cx = words.reduce((m, w) => m + w.xc, 0) / words.length;
    const cy = words.reduce((m, w) => m + w.yc, 0) / words.length;
    function rot(x, y) { return { x: c * (x - cx) - s * (y - cy) + cx, y: s * (x - cx) + c * (y - cy) + cy }; }
    words.forEach(function (w) {
      const a = rot(w.x0, w.y0), b = rot(w.x1, w.y0), d = rot(w.x0, w.y1), e = rot(w.x1, w.y1);
      const xs = [a.x, b.x, d.x, e.x], ys = [a.y, b.y, d.y, e.y];
      w.x0 = Math.min.apply(null, xs); w.x1 = Math.max.apply(null, xs);
      w.y0 = Math.min.apply(null, ys); w.y1 = Math.max.apply(null, ys);
      w.xc = (w.x0 + w.x1) / 2; w.yc = (w.y0 + w.y1) / 2; w.w = w.x1 - w.x0; w.h = w.y1 - w.y0;
    });
    words.sort(function (a, b) { return a.yc - b.yc || a.x0 - b.x0; });
    return words;
  }
  /* v48.13 (device reads only): TSI centres a label on a two-line value, and photos tilt, so give each value word to the
     label in its column whose centre is nearest in height. */
  function assignDeviceValues(hits, rows, words, pageW) {
    const labels = hits.filter(function (h) { return h.field !== "overallFfRaw"; });
    const spans = labels.map(function (h) {
      const row = rows.find(function (r) { return r.indexOf(h) >= 0; }) || [h];
      return { hit: h, span: columnSpanFor(h, row, pageW), lines: [] };
    });
    const tableTop = (words.find(function (w) { return w.n === "EXERCISE"; }) || {}).y0 || 1e9;
    const free = words.filter(function (w) { return !w.used && !isSectionHeader(w) && !isTaskbarToken(w.text) && !/^(DATE|FIT|FACTOR|FACTO!?|PASS|\(SEC\)|SEC|DURATION|NAME|NOTE:?|OPERATOR|FITTEST)$/.test(w.n); })
      .sort(function (a, b) { return a.x0 - b.x0; });
    /* Chain neighbours into text lines (tilt-tolerant: each word only has to line up with the one before it). */
    const lines = [];
    free.forEach(function (w) {
      const line = lines.find(function (l) {
        const last = l[l.length - 1];
        const gap = w.x0 - last.x1;
        return gap > -4 && gap < Math.max(30, last.h * 2.5) && Math.abs(w.yc - last.yc) < Math.max(6, Math.min(w.h, last.h) * 0.55);
      });
      if (line) line.push(w); else lines.push([w]);
    });
    lines.forEach(function (l) {
      const w0 = l[0];
      let best = null, bd = 1e9;
      spans.forEach(function (sp) {
        const h = sp.hit.box;
        if (w0.x0 < h.x1 - 4 || w0.xc < sp.span.left || w0.xc >= sp.span.right) return;
        if ((w0.yc < tableTop) !== (h.yc < tableTop)) return;
        const d = Math.abs(w0.yc - h.yc);
        if (d < bd) { bd = d; best = sp; }
      });
      if (best && bd <= Math.max(30, best.hit.box.h * 2.2)) best.lines.push(l);
    });
    const out = spans.map(function (sp) {
      sp.lines.sort(function (a, b) { return a[0].yc - b[0].yc; });
      sp.lines.forEach(function (l) { l.forEach(function (w) { w.used = true; }); });
      const text = sp.lines.map(function (l) {
        let t = "";
        l.forEach(function (w, i) { t += (i && w.x0 - l[i - 1].x1 >= 2 ? " " : "") + w.text; });
        return t;
      }).join(" ").replace(/\s+/g, " ").trim();
      return { field: sp.hit.field, text: text, hit: sp.hit };
    });
    /* NAME is sometimes missed on device; the printed name sits under the second signature line, below the operator. */
    const opHit = labels.find(function (h) { return h.field === "operator"; });
    if (opHit && !labels.some(function (h) { return h.field === "operatorName"; })) {
      const opSpan = spans.find(function (sp) { return sp.hit === opHit; }).span;
      const below = lines.filter(function (l) {
        const w0 = l[0];
        return !w0.used && w0.yc > opHit.box.y1 + opHit.box.h * 3 && w0.yc < opHit.box.y1 + opHit.box.h * 9 && w0.x0 > opHit.box.x1 && w0.xc < opSpan.right && l.every(function (w) { return /^[A-Za-z'.-]+$/.test(w.text); });
      }).sort(function (a, b) { return a[0].yc - b[0].yc; });
      if (below.length) out.push({ field: "operatorName", text: below[below.length - 1].map(function (w) { return w.text; }).join(" ") });
    }
    return out;
  }
  function parseReportFromBoxes(words, extras) {
    const fields = {};
    const ang = estimateAngle(words), deg = ang * 180 / Math.PI;
    if (deg && Math.abs(deg) >= 0.8 && Math.abs(deg) <= 12) applyDeskew(words, ang);
    const clipped = clipWordsToReport(words);
    const hits = findLabelHits(clipped);
    const pageW = (clipped[0] && clipped[0].pageW) || Math.max.apply(null, clipped.map(function (w) { return w.x1; }).concat([1]));
    const rows = clusterLabelRows(hits.filter(function (h) { return h.field !== "overallFfRaw"; }));
    let ex = parseExercisesFromWords(clipped, hits);
    if (extras && extras.source === "device") {
      const byRank = parseExercisesByRank(clipped);
      const good = function (r) { return r.rows.filter(function (x) { return x.exercise && isValidFfToken(x.fitFactorRaw) && x.pass; }).length; };
      if (good(byRank) >= good(ex)) ex = byRank;
    }
    if (ex.rows.length) fields.exercises = ex.rows;
    if (ex.overall && ex.overall.fitFactorRaw) fields.overallFfRaw = ex.overall.fitFactorRaw;
    if (ex.overall && ex.overall.pass) fields.overallPassRaw = ex.overall.pass;
    /* Mark exercise-table body used so field values do not swallow it. */
    const exHead = clipped.find(function (w) { return w.n === "EXERCISE"; });
    const opHead = clipped.find(function (w) { return w.n === "FITTEST"; });
    if (exHead) {
      clipped.forEach(function (w) {
        if (w.yc > exHead.y1 && (!opHead || w.y0 < opHead.y0)) {
          if (isValidFfToken(w.text) || parseYesNo(w.text) || /^(EXERCISE|DURATION|SEC|FACTOR|PASS|OVERALL|FF)$/i.test(w.n) || /\b(BENDING|TALKING|HEAD|SIDE|DOWN|GRIMACE)\b/i.test(w.n)) w.used = true;
        }
      });
    }
    if (extras && extras.source === "device") {
      assignDeviceValues(hits, rows, clipped, pageW).forEach(function (pair) {
        fields[pair.field] = pair.text;
      });
    } else hits.forEach(function (hit) {
      if (hit.field === "overallFfRaw") return;
      const row = rows.find(function (r) { return r.indexOf(hit) >= 0; }) || [hit];
      const limitY = nextRowY(hit, rows);
      const vals = valueWordsForSpan(hit, row, rows, clipped, pageW, limitY);
      const text = joinWords(vals);
      if (text) {
        fields[hit.field] = (fields[hit.field] ? fields[hit.field] + " " : "") + text;
        vals.forEach(function (w) { w.used = true; });
      } else if (fields[hit.field] == null) {
        fields[hit.field] = "";
      }
    });
    const title = clipped.find(function (w) { return w.n === "REPORT" || w.n === "FIT"; });
    if (title && !fields.headerDateRaw) {
      const head = clipped.filter(function (w) { return sameRow(w, title) && w.x0 > title.x1 && !w.used && !isTaskbarToken(w.text); });
      const ht = joinWords(head);
      if (ht) fields.headerDateRaw = ht;
    }
    return fields;
  }

  const TABLE_HEADS = /^(EXERCISE|DURATION|DURATION \(SEC\)|DURATION\(SEC\)|FIT FACTOR|PASS)$/i;
  const KNOWN_EXERCISES = [
    "BENDING OVER", "TALKING", "HEAD SIDE TO SIDE", "HEAD UP AND DOWN",
    "DEEP BREATHING", "GRIMACE", "NORMAL BREATHING", "JOGGING IN PLACE"
  ];
  function exactLabelLine(line) {
    const raw = trim(line).replace(/:$/, "");
    const u = normTok(raw);
    if (TABLE_HEADS.test(u) || u === "FIT TEST REPORT" || u === "DATE" || u === "SEC") return null;
    if (u === "OVERALL FF" || u === "OVERALL") return ["OVERALL FF", "overallFfRaw"];
    const pair = labelKey(u) || labelKey(raw);
    if (!pair) return null;
    /* A stacked label is the label alone. "ID NUMBER ENVSS1" is same-line, not a row header. */
    if (trim(valueAfter(raw, pair[0]))) return null;
    return pair;
  }
  function clipTextLines(lines) {
    const out = [];
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i];
      const n = normTok(raw);
      if (isTaskbarToken(raw) || n === "SEARCH" || n === "ENG") continue;
      if (n === "US" && i >= lines.length - 6) continue;
      if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(n) && i >= lines.length - 3) continue;
      out.push(raw);
    }
    return out;
  }
  function looksLikeField(field, val) {
    const v = trim(val);
    if (!v) return false;
    if (field === "portaCountSn") return /^\d{6,14}$/.test(v);
    if (field === "n95Companion" || field === "efficiency") return !!parseYesNo(v);
    if (field === "passLevelRaw") return /^\d{2,4}$/.test(v);
    if (field === "testDateRaw" || field === "dueDateRaw") return /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(v) || /NOV|DEC|JAN/i.test(v);
    if (field === "protocol") return /OSHA|FAST/i.test(v);
    if (field === "respiratorSize") return /^(One Size|Standard|Small|Medium|Large|OS)$/i.test(v);
    if (field === "manufacturer") return /^(3M|Honeywell|MSA|Moldex|Avon|Drager|Dräger|GVS|CleanSpace)$/i.test(v);
    if (field === "model") return /Aura|1870|\+/i.test(v) && v.length < 40;
    if (field === "operator") return /^[A-Z]{1,4}$/.test(v);
    if (field === "idNumber") return /^[A-Z0-9][A-Z0-9\-]{1,20}$/i.test(v) && !/^\d{1,2}\//.test(v);
    if (field === "approval") return !parseYesNo(v);
    return true;
  }
  function shouldWrapField(field, nextVal, nextLab) {
    if (!trim(nextVal)) return false;
    if (nextLab && looksLikeField(nextLab[1], nextVal)) return false;
    if (field === "respirator" || field === "respiratorStyle") {
      if (/^(\[100\]|N95|valve|design|with|exhalation|flat-?fold|3-?panel|de)\b/i.test(nextVal)) return true;
      if (nextVal.length > 18 && !(nextLab && looksLikeField(nextLab[1], nextVal))) return true;
    }
    return false;
  }
  function setIfEmpty(fields, key, val) {
    if (!key || !trim(val)) return;
    if (!trim(fields[key])) fields[key] = trim(val);
  }
  function assignLabelRow(labs, vals, fields) {
    if (!labs.length) return;
    if (labs.length === 1) {
      setIfEmpty(fields, labs[0][1], vals.join(" "));
      return;
    }
    if (vals.length === labs.length) {
      const wrapped = vals.slice();
      let merged = false;
      for (let i = 0; i < labs.length - 1; i++) {
        if (shouldWrapField(labs[i][1], wrapped[i + 1], labs[i + 1])) {
          wrapped[i] = trim(wrapped[i] + " " + wrapped[i + 1]);
          wrapped[i + 1] = "";
          merged = true;
        }
      }
      if (!merged) {
        labs.forEach(function (l, i) { setIfEmpty(fields, l[1], vals[i]); });
        return;
      }
      /* Reassign remaining non-empty values by type after a wrap merge. */
      assignLabelRow(labs, wrapped.filter(Boolean), fields);
      return;
    }
    if (vals.length < labs.length) {
      /* Typical: APPROVAL is blank and EFFICIENCY is Yes. Assign from the right when types match. */
      const used = new Set();
      for (let li = labs.length - 1; li >= 0; li--) {
        let pick = -1;
        for (let vi = vals.length - 1; vi >= 0; vi--) {
          if (used.has(vi)) continue;
          if (looksLikeField(labs[li][1], vals[vi])) { pick = vi; break; }
        }
        if (pick >= 0) { setIfEmpty(fields, labs[li][1], vals[pick]); used.add(pick); }
      }
      return;
    }
    let vi = 0;
    labs.forEach(function (l, li) {
      if (vi >= vals.length) return;
      let v = vals[vi++];
      const nextLab = labs[li + 1];
      while (vi < vals.length && shouldWrapField(l[1], vals[vi], nextLab)) v += " " + vals[vi++];
      setIfEmpty(fields, l[1], v);
    });
  }
  function parseExercisesFromText(lines, fields) {
    const names = [];
    const durs = [];
    const ffs = [];
    const passes = [];
    let iEx = lines.findIndex(function (l) { return /^EXERCISE\b/i.test(l) && !/FIT FACTOR/.test(l.toUpperCase()) || /^EXERCISE\b.*DURATION/i.test(l); });
    if (iEx < 0) iEx = lines.findIndex(function (l) { return /^EXERCISE\b/i.test(l); });
    let iOv = lines.findIndex(function (l, i) { return i > 0 && /^OVERALL\s*FF/i.test(l); });
    let iFf = lines.findIndex(function (l) { return /^FIT FACTOR$/i.test(trim(l)) || /^EXERCISE\b/i.test(l) && /FIT FACTOR/i.test(l); });
    const headOneLine = lines.find(function (l) { return /^EXERCISE\b/i.test(l) && /FIT FACTOR/i.test(l); });
    if (headOneLine) {
      /* already handled by parseExercises on one-line rows; still harvest if needed */
    }
    const start = iEx >= 0 ? iEx + 1 : 0;
    const mid = iOv >= 0 ? iOv : (iFf >= 0 && iFf > start ? iFf : lines.length);
    for (let i = start; i < mid; i++) {
      const u = normTok(lines[i]);
      if (TABLE_HEADS.test(u) || u === "SEC" || u === "DURATION SEC") continue;
      if (exactLabelLine(lines[i]) && !/^OVERALL/.test(u)) break;
      const known = KNOWN_EXERCISES.find(function (n) { return u === n || u.indexOf(n) === 0 || n.indexOf(u) === 0; });
      if (known) { names.push(known); continue; }
      /* fragments */
      if (/^(BENDING|TALKING|HEAD|SIDE|UP|DOWN|AND|OVER)$/.test(u)) {
        const prev = names[names.length - 1];
        if (prev && !KNOWN_EXERCISES.includes(prev) || (prev && /HEAD|BENDING/.test(prev))) {
          const joined = trim((prev || "") + " " + u);
          const match = KNOWN_EXERCISES.find(function (n) { return n.indexOf(normTok(joined)) === 0 || normTok(joined).indexOf(n) === 0 || n === normTok(joined); });
          names[names.length - 1] = match || joined;
        } else {
          names.push(u);
        }
        continue;
      }
      const dm = trim(lines[i]).match(/^(\d{1,3})\s*s?$/i);
      if (dm && +dm[1] >= 5 && +dm[1] <= 180) durs.push(dm[1]);
    }
    const ffStart = iFf >= 0 ? iFf + 1 : mid;
    for (let i = ffStart; i < lines.length; i++) {
      const t = trim(lines[i]);
      if (/^FITTEST|^NAME$|^DATE$|^NOTE/i.test(t)) {
        /* keep scanning Yes/200+ a little; stop on obvious footer if we already have enough */
        if (ffs.length >= Math.max(4, names.length) && passes.length >= names.length) break;
      }
      if (isTaskbarToken(t)) break;
      if (isValidFfToken(t)) ffs.push(t);
      else if (parseYesNo(t)) passes.push(parseYesNo(t) === "yes" ? "Yes" : "No");
    }
    /* Also harvest one-line "NAME DUR FF Yes" rows already parsed elsewhere. */
    if (names.length && (ffs.length || durs.length)) {
      const rows = [];
      let overall = null;
      const nEx = names.length;
      for (let i = 0; i < nEx; i++) {
        const ff = ffs[i] || "";
        const p = passes[i] || "";
        const dur = durs[i] || "";
        rows.push({ exercise: names[i], duration: dur, fitFactorRaw: ff, passRaw: p, fitFactor: parseFf(ff), pass: parseYesNo(p) });
      }
      if (ffs.length > nEx) {
        const ff = ffs[nEx];
        const p = passes[nEx] || passes[passes.length - 1] || "";
        overall = { fitFactorRaw: ff, pass: parseYesNo(p), fitFactor: parseFf(ff) };
      }
      const validNew = rows.filter(function (r) { return r.exercise && isValidFfToken(r.fitFactorRaw); }).length;
      const validOld = (fields.exercises || []).filter(function (r) { return r.exercise && isValidFfToken((r.fitFactor && r.fitFactor.raw) || r.fitFactorRaw || ""); }).length;
      if (rows.length && validNew > validOld) fields.exercises = rows;
      if (overall && overall.fitFactorRaw && !isValidFfToken(fields.overallFfRaw || "")) fields.overallFfRaw = overall.fitFactorRaw;
    }
    return fields;
  }
  function parseReportFromLines(lines, fields) {
    const clipped = clipTextLines(lines);
    /* One-line "EXERCISE DURATION FIT FACTOR PASS" tables (unit fixtures). */
    for (let i = 0; i < clipped.length; i++) {
      const u = clipped[i].toUpperCase();
      if (/^EXERCISE\b/.test(u) && /FIT FACTOR/.test(u)) {
        const ex = parseExercises(clipped, i + 1);
        if (!fields.exercises || !fields.exercises.length) fields.exercises = ex.rows;
        /* overall may sit on the next line, parseExercises stops at OVERALL */
        break;
      }
    }
    let i = 0;
    while (i < clipped.length) {
      const u = clipped[i].toUpperCase();
      /* Same-line "LABEL value" (printed dumps and the v48.9 unit fixture). */
      const same = labelKey(clipped[i]);
      if (same && trim(valueAfter(clipped[i], same[0]))) {
        if (same[1] === "overallFfRaw") {
          const rest = valueAfter(clipped[i], same[0]);
          const fm = rest.match(/(\d+\+?)/);
          if (fm && !isValidFfToken(fields.overallFfRaw || "")) fields.overallFfRaw = fm[1];
          const py = parseYesNo(rest);
          if (py) fields.overallPassRaw = py;
          i++; continue;
        }
        let val = valueAfter(clipped[i], same[0]);
        if (same[1] === "respirator" || same[1] === "respiratorStyle") {
          let j = i + 1;
          while (j < clipped.length && !labelKey(clipped[j]) && !/^EXERCISE\b/i.test(clipped[j]) && !/^OVERALL\b/i.test(clipped[j])) {
            val = (val ? val + " " : "") + clipped[j];
            j++;
          }
          i = j - 1;
        }
        setIfEmpty(fields, same[1], val);
        i++; continue;
      }
      if (/^FIT\s*TEST\s*REPORT$/i.test(trim(clipped[i])) || /^FIT\s*TEST\s*REPORT\b/i.test(u)) {
        const rest = clipped[i].replace(/.*FIT\s*TEST\s*REPORT/i, "").trim();
        if (rest) setIfEmpty(fields, "headerDateRaw", rest);
        else if (clipped[i + 1] && /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}/.test(clipped[i + 1])) {
          setIfEmpty(fields, "headerDateRaw", clipped[i + 1]);
          i += 2; continue;
        }
        i++; continue;
      }
      if (TABLE_HEADS.test(normTok(clipped[i]).replace(/:$/, "")) || /^DURATION\b/i.test(clipped[i])) {
        i++; continue;
      }
      if (/^DATE$/i.test(trim(clipped[i]))) {
        i++; continue;
      }
      const rowLabs = [];
      let j = i;
      function sectionOf(field) {
        if (/^(idNumber|lastName|firstName|company|location|testDateRaw|dueDateRaw)$/.test(field)) return "id";
        if (/^(operator|operatorName|note|overallFfRaw)$/.test(field)) return "foot";
        return "equip";
      }
      while (j < clipped.length) {
        const lk = exactLabelLine(clipped[j]);
        if (!lk) break;
        if (rowLabs.length && sectionOf(rowLabs[rowLabs.length - 1][1]) !== sectionOf(lk[1])) break;
        rowLabs.push(lk);
        j++;
      }
      if (rowLabs.length) {
        const vals = [];
        let k = j;
        while (k < clipped.length && !exactLabelLine(clipped[k]) && !TABLE_HEADS.test(normTok(clipped[k]).replace(/:$/, "")) && !/^DATE$/i.test(trim(clipped[k])) && !/^FIT\s*TEST\s*REPORT/i.test(clipped[k]) && !/^DURATION\b/i.test(clipped[k])) {
          vals.push(clipped[k]);
          k++;
        }
        /* Don't treat exercise names as values of OVERALL FF / OPERATOR / NOTE. */
        const filtered = vals.filter(function (v) {
          const n = normTok(v);
          if (KNOWN_EXERCISES.indexOf(n) >= 0) return false;
          if (isTaskbarToken(v)) return false;
          return true;
        });
        const labs = rowLabs.filter(function (l) {
          /* OVERALL FF values come from the table, not the next label block. */
          return l[1] !== "overallFfRaw";
        });
        if (labs.length) assignLabelRow(labs, filtered, fields);
        i = k;
        continue;
      }
      i++;
    }
    parseExercisesFromText(clipped, fields);
    /* Footer: DATE / EA / DATE / NAME / John Breed */
    for (let i2 = 0; i2 < clipped.length - 1; i2++) {
      if (/^DATE$/i.test(trim(clipped[i2])) && /^[A-Z]{1,4}$/.test(trim(clipped[i2 + 1]))) {
        setIfEmpty(fields, "operator", trim(clipped[i2 + 1]));
      }
      if (/^NAME$/i.test(trim(clipped[i2])) && clipped[i2 + 1] && !exactLabelLine(clipped[i2 + 1])) {
        setIfEmpty(fields, "operatorName", trim(clipped[i2 + 1]));
      }
    }
    return fields;
  }

  function tidyFields(fields) {
    const sn = String(fields.portaCountSn || "");
    const snm = sn.match(/^(\d{6,14})(?:\s+[\s\S]*)?$/);
    if (snm) {
      const rest = trim(sn.slice(snm[1].length));
      fields.portaCountSn = snm[1];
      if (rest && /Aura|1870|Disposable|3M/i.test(rest) && rest.length > String(fields.respirator || "").length) fields.respirator = rest;
      else if (rest && !trim(fields.respirator) && !parseYesNo(rest) && !/OSHA|FAST/i.test(rest)) fields.respirator = rest;
    }
    if (/^\d{1,2}\/\d{1,2}\/\d{2,4}/.test(fields.idNumber || "")) {
      if (!fields.testDateRaw) fields.testDateRaw = fields.idNumber;
      fields.idNumber = "";
    }
    if (isTaskbarToken(fields.note || "") || /^:\s*Search/i.test(fields.note || "") || /^Search$/i.test(trim(fields.note || "")) || /^\d{6,14}$/.test(trim(fields.note || "")) || /COMPANION|PORTACOUNT/i.test(fields.note || "")) fields.note = "";
    if (isClockToken(fields.overallFfRaw || "") || !isValidFfToken(String(fields.overallFfRaw || "").split(/\s+/)[0] || "") && fields.overallFfRaw) {
      if (!isValidFfToken(trim(fields.overallFfRaw || ""))) {
        const m = String(fields.overallFfRaw).match(/\b(\d+\+)\b/);
        fields.overallFfRaw = m ? m[1] : "";
      }
    }
    const plParts = String(fields.passLevelRaw || "").match(/\d+(?:\.\d+)?/g) || [];
    const pl = plParts.map(Number).find(function (n) { return n >= 5 && n <= 1000; });
    if (pl != null) fields.passLevelRaw = String(pl);
    if (/^[\d.+]+$/.test(trim(fields.operator || ""))) fields.operator = "";
    if (isTaskbarToken(fields.operator || "") || isClockToken(fields.operator || "")) fields.operator = "";
    if (trim(fields.operator) && /\s/.test(trim(fields.operator))) {
      const toks = trim(fields.operator).match(/\b([A-Z]{1,4})\b/g) || [];
      const pick = toks.find(function (t) { return !/^(YES|NO|PASS|FAIL|FF|N95|AND|UP|TO|THE|SEC)$/.test(t); });
      if (pick) fields.operator = pick;
    }
    if (trim(fields.operator) && !trim(fields.operatorName)) {
      const parts = trim(fields.operator).split(/\s+/);
      if (parts.length > 1 && /^[A-Z]{1,4}$/.test(parts[0])) {
        fields.operator = parts[0];
        fields.operatorName = parts.slice(1).join(" ");
      }
    }
    if (!trim(fields.operator) && trim(fields.operatorName)) {
      const parts = trim(fields.operatorName).split(/\s+/);
      if (/^[A-Z]{1,4}$/.test(parts[0]) && parts.length > 1) {
        fields.operator = parts[0];
        fields.operatorName = parts.slice(1).join(" ");
      }
    }
    if ((!fields.model || /^\+$/.test(trim(fields.model))) && fields.respirator) {
      const mm = String(fields.respirator).match(/\b(Aura\s+\S+|1870\+?|[A-Za-z0-9.-]+\+)/);
      if (mm) fields.model = mm[1].replace(/,$/, "");
    }
    return fields;
  }
  function recoverFromText(fields, raw) {
    const u = String(raw || "").replace(/\s+/g, " ");
    const dateLike = /\b(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}\s*NOV[A-Z]*\s*\d{4})\b/i;
    const parsedTest = parseTsiDate(fields.testDateRaw || "");
    if (!trim(fields.testDateRaw) || parsedTest.flag === "unparsed" || parsedTest.flag === "missing") {
      const dates = []; let m; const re = new RegExp(dateLike.source, "gi");
      while ((m = re.exec(u))) dates.push(m[1]);
      const due = (fields.dueDateRaw || "").replace(/\s+/g, "");
      const pick = dates.find(function (d) { return d.replace(/\s+/g, "") !== due; }) || dates[0];
      if (pick) fields.headerDateRaw = pick;
      if (/^\d{1,2}:\d{2}$/.test(trim(fields.testDateRaw || ""))) fields.testTime = fields.testTime || trim(fields.testDateRaw);
      if (parsedTest.flag === "unparsed") fields.testDateRaw = pick || fields.testDateRaw;
    }
    if (!trim(fields.idNumber) || /^\d{1,2}\/\d{1,2}\//.test(fields.idNumber)) {
      const id = u.match(/\b(ENVSS\d+|T-\d+|[A-Z]{2,6}-\d{2,5})\b/);
      if (id) fields.idNumber = id[1];
    }
    if (!/OSHA\s+FAST[- ]?FILTERING\s+FACE/i.test(fields.protocol || "")) {
      const pr = u.match(/OSHA\s+FAST[- ]?FILTERING\s+FACE/i);
      if (pr) fields.protocol = pr[0].replace(/\s+/g, " ").replace(/FAST-/i, "FAST-");
    }
    if (!trim(fields.portaCountSn) || !/^\d{6,14}$/.test(trim(fields.portaCountSn))) {
      const sn = u.match(/PORTACOUNT\s*S\/N\s*™?\s*(\d{6,14})/i) || u.match(/\b(8048\d{6,8})\b/) || u.match(/\b(\d{10,12})\b/);
      if (sn) fields.portaCountSn = sn[1];
    }
    if (!parseYesNo(fields.n95Companion || "")) {
      const n95 = u.match(/N95-?COMPANION\S*(?:\s+\d{6,14})?\s+(Yes|No)/i) || u.match(/N95-?COMPANION[™®©\s]*\s*(Yes|No)/i);
      if (n95) fields.n95Companion = n95[1];
    }
    if (!trim(fields.respiratorSize)) {
      const sz = u.match(/RESPIRATOR\s+SIZE\s+(One Size|Standard|Small|Medium|Large)/i) || u.match(/\b(One Size)\b/i);
      if (sz) fields.respiratorSize = sz[1];
    }
    if (!trim(fields.manufacturer) || trim(fields.manufacturer).length > 24 || /N95|\[100\]|Disposable|Aura|valve/i.test(fields.manufacturer || "")) {
      const mf = u.match(/\bMANUFACTURER\s+(3M|Honeywell|MSA|Moldex)\b/i) || u.match(/\b(3M)\b/);
      if (mf) fields.manufacturer = (mf[1] || "").replace(/^MANUFACTURER\s+/i, "") || "3M";
    }
    if (!/^\d{2,4}$/.test(String(fields.passLevelRaw || fields.passLevel || ""))) {
      const pl = u.match(/PASS\s*LEVEL\s+(\d{2,4})/i);
      if (pl) fields.passLevelRaw = pl[1];
    }
    if (!parseYesNo(fields.efficiency || "")) {
      const ef = u.match(/EFFICIENCY\s*<\s*99%\s*(Yes|No)/i);
      if (ef) fields.efficiency = ef[1];
    }
    const opBad = !trim(fields.operator) || isValidFfToken(fields.operator) || isClockToken(fields.operator) || parseYesNo(fields.operator) || /COMPANION|PORTACOUNT|NOTE|SEARCH|PROTOCOL|N95/i.test(fields.operator || "");
    if (opBad) {
      const op = u.match(/FITTEST\s+OPERATOR\s+([A-Z]{1,4})\b/) || u.match(/\bDATE\s+([A-Z]{1,4})\s+DATE\b/);
      if (op) fields.operator = op[1];
    }
    /* A report label is never the operator's initials (e.g. "DATE" when the initials were not read): leave it blank for the user. */
    if (/^(DATE|NAME|FIT|FITTEST|OPERATOR|TEST|PASS|LEVEL|NOTE|SEC|DUE|FF|FACTOR)$/i.test(trim(fields.operator || ""))) fields.operator = "";
    const nameHit = u.match(/(?<!LAST )(?<!FIRST )NAME\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})\b/);
    if (nameHit && !/^FIRST|^LAST/.test(nameHit[1].toUpperCase())) {
      const cleaned = nameHit[1].replace(/\s+(Search|Eng|Us|Cortana)$/i, "").trim();
      if (cleaned && (!trim(fields.operatorName) || fields.operatorName === fields.lastName || /Search|Eng/i.test(fields.operatorName) || fields.operatorName.split(/\s+/).length < cleaned.split(/\s+/).length)) {
        fields.operatorName = cleaned;
      }
    }
    if (!isValidFfToken(trim(fields.overallFfRaw || ""))) {
      const o = u.match(/OVERALL\s*FF?\s+(\d+\+?)/i) || u.match(/\b(200\+)\b/);
      if (o && isValidFfToken(o[1])) fields.overallFfRaw = o[1];
    }
    if (!trim(fields.model) || trim(fields.model).length < 3 || /^(\+|disposable\b)/i.test(trim(fields.model))) {
      const m = u.match(/\b(Aura\s+9322A\+?|Aura\s+[A-Z0-9+]+|1870\+?)/i);
      if (m) fields.model = m[1];
    }
    if (!/exhalation/i.test(fields.respiratorStyle || "")) {
      const st = u.match(/Disposable[^\n]{0,90}exhalation\s*\.?\s*valve/i);
      if (st) fields.respiratorStyle = st[0].replace(/\s+/g, " ").trim();
    }
    if (!/Aura|1870/i.test(fields.respirator || "") || (!/\[100\]/i.test(fields.respirator || "") && /\[100\]\s*N95/i.test(u))) {
      const r = u.match(/3M\s+Aura\s+\S+(?:\s+Disposable[^\[]{0,80})?(?:\[100\]\s*N95)?/i) || u.match(/3M\s+1870\+[^\n]{0,60}/i);
      if (r) fields.respirator = r[0].replace(/\s+/g, " ").trim();
    }
    return fields;
  }
  function finalizeFields(fields, extras) {
    extras = extras || {};
    tidyFields(fields);
    if (extras.rawText) recoverFromText(fields, extras.rawText);
    const missing = [];
    const flags = [];
    const testDate = parseTsiDate(fields.testDateRaw || fields.headerDateRaw || "");
    const dueDate = parseTsiDate(fields.dueDateRaw || "");
    fields.testDate = testDate;
    fields.dueDate = dueDate;
    if (testDate.time) fields.testTime = testDate.time;
    else {
      const tm = String(fields.testDateRaw || "").match(/\b(\d{1,2}:\d{2})\b/);
      if (tm) fields.testTime = tm[1].length === 4 ? "0" + tm[1] : tm[1];
    }
    /* Only warn when both parts are ≤12 and they differ. A part over 12 was resolved silently. */
    if (testDate.flag === "ambiguous") flags.push({ field: "testDate", reason: "Date could be DD/MM or MM/DD. Treated as DD/MM/YYYY (" + testDate.display + "). Check this." });
    if (testDate.flag === "unparsed" && fields.testDateRaw) flags.push({ field: "testDate", reason: "Could not read the test date." });
    if (dueDate.flag === "ambiguous") flags.push({ field: "dueDate", reason: "Due date could be DD/MM or MM/DD. Treated as DD/MM/YYYY (" + dueDate.display + ")." });

    const passLevel = parseFloat(String(fields.passLevelRaw || "").replace(/[^\d.]/g, ""));
    fields.passLevel = Number.isFinite(passLevel) ? passLevel : null;
    if (!isValidFfToken(trim(fields.overallFfRaw || ""))) {
      const trail = String(fields.overallFfRaw || "").match(/\b(\d+\+)\b/);
      fields.overallFfRaw = trail ? trail[1] : "";
    }
    const overallFf = parseFf(fields.overallFfRaw);
    fields.overallFf = overallFf;
    const overallByLevel = ffMeets(overallFf, fields.passLevel);
    const overallYn = parseYesNo(fields.overallPassRaw || "");
    fields.exercises = (fields.exercises || []).filter(function (ex) {
      const n = trim(ex.exercise || "");
      if (n.length < 4 || /^OVERALL/i.test(n) || /^DATE$/i.test(n) || /^HEAD UP$/i.test(n) && !/DOWN/i.test(n) && !isValidFfToken((ex.fitFactor && ex.fitFactor.raw) || ex.fitFactorRaw || "")) return false;
      const ffRaw = (ex.fitFactor && ex.fitFactor.raw) || ex.fitFactorRaw || "";
      if (ffRaw && !isValidFfToken(ffRaw) && !isValidFfToken(String(ex.fitFactor && ex.fitFactor.value || ""))) return false;
      return isValidFfToken(ffRaw) || ex.pass || trim(ex.duration || "");
    });
    fields.exercises.forEach(function (ex) {
      if (ex.fitFactorRaw && isValidFfToken(ex.fitFactorRaw) && !(ex.fitFactor && ex.fitFactor.value != null)) ex.fitFactor = parseFf(ex.fitFactorRaw);
      const byLevel = ffMeets(ex.fitFactor, fields.passLevel);
      if (!ex.pass && byLevel === false) ex.pass = "no";
      if (!ex.pass && byLevel === true) ex.pass = "yes";
      ex.fail = ex.pass === "no" || byLevel === false;
    });
    const exerciseFails = fields.exercises.filter(function (ex) { return ex.fail; });
    fields.exerciseFails = exerciseFails.map(function (ex) { return ex.exercise; });
    let overallPass = overallByLevel;
    if (overallPass == null && overallYn) overallPass = overallYn === "yes";
    fields.overallPass = overallPass;
    fields.result = overallPass === true ? "PASS" : overallPass === false ? "FAIL" : "";
    if (exerciseFails.length && fields.result === "PASS") {
      flags.push({ field: "result", reason: "Overall is a pass, but " + exerciseFails.length + " exercise" + (exerciseFails.length === 1 ? "" : "s") + " failed: " + fields.exerciseFails.join(", ") + "." });
    }
    if (exerciseFails.length && fields.result === "FAIL") {
      flags.push({ field: "result", reason: "Overall is a fail. Failed exercise" + (exerciseFails.length === 1 ? "" : "s") + ": " + fields.exerciseFails.join(", ") + "." });
    }

    const required = [
      ["lastName", "Last name"],
      ["firstName", "First name"],
      ["testDateRaw", "Test date"],
      ["company", "Company"],
      ["model", "Respirator model"],
      ["protocol", "Protocol"]
    ];
    required.forEach(function (r) {
      if (!trim(fields[r[0]]) && !(r[0] === "model" && trim(fields.respirator))) missing.push(r[1]);
    });
    if (!fields.result) missing.push("Pass/fail");

    const low = (extras.lowFields || []).slice();
    flags.forEach(function (f) { if (low.indexOf(f.field) < 0) low.push(f.field); });
    missing.forEach(function (label) {
      const map = { "Last name": "lastName", "First name": "firstName", "Test date": "testDate", "Company": "company", "Respirator model": "model", "Protocol": "protocol", "Pass/fail": "result" };
      if (map[label] && low.indexOf(map[label]) < 0) low.push(map[label]);
    });

    return { fields: fields, missing: missing, flags: flags, low: low, confidence: extras.confidence == null ? null : extras.confidence };
  }

  function slimOcrWords(words) {
    return (words || []).slice(0, 800).map(function (w) {
      return { t: w.text, x0: Math.round(w.x0), y0: Math.round(w.y0), x1: Math.round(w.x1), y1: Math.round(w.y1) };
    });
  }
  function wordsFromSlim(list, pageW, pageH) {
    return (list || []).map(function (w) {
      const x0 = +w.x0 || 0, y0 = +w.y0 || 0, x1 = +w.x1 || 0, y1 = +w.y1 || 0;
      const text = w.t || w.text || "";
      return { text: text, n: normTok(text), used: false, pageW: pageW || 0, pageH: pageH || 0, x0: x0, x1: x1, y0: y0, y1: y1, xc: (x0 + x1) / 2, yc: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
    });
  }

  /* v48.13: on-device (Tesseract) words. Tesseract often glues label words (IDNUMBER, TESTDATE), reads S/N as SIN and
     picks up moiré noise at the screen edges. Clean the words here so the same TSI box parser can read them. */
  const DEVICE_SPLITS = {
    IDNUMBER: ["ID", "NUMBER"], LASTNAME: ["LAST", "NAME"], FIRSTNAME: ["FIRST", "NAME"], TESTDATE: ["TEST", "DATE"],
    DUEDATE: ["DUE", "DATE"], PASSLEVEL: ["PASS", "LEVEL"], FITTESTOPERATOR: ["FITTEST", "OPERATOR"],
    FITFACTOR: ["FIT", "FACTOR"], OVERALLFF: ["OVERALL", "FF"],
    RESPIRATORSTYLE: ["RESPIRATOR", "STYLE"], RESPIRATORSIZE: ["RESPIRATOR", "SIZE"], FITTESTREPORT: ["FIT", "TEST", "REPORT"],
    TESTREPORT: ["TEST", "REPORT"], HEADSIDE: ["HEAD", "SIDE"], BENDINGOVER: ["BENDING", "OVER"], N95COMPANION: ["N95-", "COMPANION"]
  };
  function splitWord(w, parts) {
    const total = parts.reduce(function (n, p) { return n + p.length; }, 0) || 1;
    let x = w.x0;
    return parts.map(function (p) {
      const wd = (w.x1 - w.x0) * p.length / total;
      const out = { text: p, x0: x, x1: x + wd, y0: w.y0, y1: w.y1, c: w.c, pageW: w.pageW, pageH: w.pageH };
      x += wd;
      return out;
    });
  }
  function normalizeDeviceWords(list, pageW, pageH) {
    const out = [];
    (list || []).forEach(function (raw) {
      let text = String(raw.t != null ? raw.t : raw.text || "").replace(/[\u2014\u2013]/g, "-").replace(/[™®©|]/g, "").trim();
      if (!text) return;
      const conf = raw.c == null ? 100 : +raw.c;
      /* Junk: no letters or digits, or a low-confidence short scrap with no digit in it. */
      if (!/[A-Za-z0-9]/.test(text)) return;
      if (conf < 60 && text.length <= 3 && !/\d/.test(text) && !/^(ID|FF|NO|YES|S\/N|SIN|3M|UP|TO)$/i.test(text)) return;
      if (conf < 25 && !/\d/.test(text)) return;
      const w = { text: text, x0: +raw.x0 || 0, y0: +raw.y0 || 0, x1: +raw.x1 || 0, y1: +raw.y1 || 0, c: conf, pageW: pageW || 0, pageH: pageH || 0 };
      const key = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (DEVICE_SPLITS[key]) {
        splitWord(w, DEVICE_SPLITS[key]).forEach(function (x) { out.push(x); });
        return;
      }
      if (/^EFFICIENCY/i.test(text)) {
        splitWord(w, ["EFFICIENCY", "<99%"]).forEach(function (x) { out.push(x); });
        return;
      }
      out.push(w);
    });
    /* S/N after PORTACOUNT arrives as SIN, S/IN, 5/N, SN */
    out.forEach(function (w, i) {
      if (/^(SIN|S\/IN|5\/N|S\/M|SM|S1N|SN)$/i.test(w.text)) {
        const prev = out.find(function (p) { return /^PORTACOUNT$/i.test(p.text) && Math.abs((p.y0 + p.y1) / 2 - (w.y0 + w.y1) / 2) < Math.max(12, (w.y1 - w.y0)) && w.x0 >= p.x1 - 4 && w.x0 - p.x1 < 60; });
        if (prev) w.text = "S/N";
      }
      if (/^N95[.,]?$/i.test(w.text)) w.text = "N95-";
      if (/^OTE:?$/i.test(w.text) || /^NOTE:?$/i.test(w.text)) w.text = "NOTE:";
    });
    return out.map(function (w) {
      return { text: w.text, n: normTok(w.text), used: false, pageW: w.pageW, pageH: w.pageH, x0: w.x0, x1: w.x1, y0: w.y0, y1: w.y1, xc: (w.x0 + w.x1) / 2, yc: (w.y0 + w.y1) / 2, w: w.x1 - w.x0, h: w.y1 - w.y0, c: w.c };
    }).sort(function (a, b) { return a.yc - b.yc || a.x0 - b.x0; });
  }
  /* Text lines rebuilt from cleaned words (one line per visual row), for the line-based fallback parser. */
  function linesFromWords(words) {
    const rows = [];
    words.slice().sort(function (a, b) { return a.yc - b.yc || a.x0 - b.x0; }).forEach(function (w) {
      const last = rows[rows.length - 1];
      if (!last || !sameRow(last[0], w)) rows.push([w]); else last.push(w);
    });
    return rows.map(function (row) { return row.sort(function (a, b) { return a.x0 - b.x0; }).map(function (w) { return w.text; }).join(" "); }).join("\n");
  }

  function parseReport(text, extras) {
    extras = extras || {};
    let raw = String(text || "").replace(/\r/g, "");
    if (extras.source === "device" && extras.ocrWords && extras.ocrWords.length) raw = linesFromWords(normalizeDeviceWords(extras.ocrWords, extras.pageW, extras.pageH));
    const lines = raw.split(/\n+/).map(function (l) { return l.replace(/[ \t]+/g, " ").trim(); }).filter(Boolean);
    let fields = {};
    const header = lines.find(function (l) { return /FIT\s*TEST\s*REPORT/i.test(l); }) || "";
    const headerDate = header.replace(/.*FIT\s*TEST\s*REPORT/i, "").trim();
    if (headerDate) fields.headerDateRaw = headerDate;

    let words = extras.source === "device" ? [] : wordsFromVision(extras);
    if (!words.length && extras.ocrWords) {
      words = extras.source === "device"
        ? normalizeDeviceWords(extras.ocrWords, extras.pageW, extras.pageH)
        : wordsFromSlim(extras.ocrWords, extras.pageW, extras.pageH);
    }
    if (words.length) {
      fields = Object.assign(fields, parseReportFromBoxes(words, extras));
    }
    parseReportFromLines(lines, fields);
    recoverFromText(fields, raw);

    extras.rawText = extras.rawText || raw;
    const done = finalizeFields(fields, extras);
    done.rawText = raw;
    done.ocrWords = words.length ? slimOcrWords(words) : (extras.ocrWords || []);
    return done;
  }

  const api = {
    version: VERSION, isFitEvent, fitSeqOf, nextFitSeq, fitEventCode, fileNameFor,
    parseReport, parseTsiDate, parseFf, ffMeets, safeToken, parseYesNo, wordsFromVision, findLabelHits, parseExercisesFromWords, parseReportFromBoxes, joinWords, clipWordsToReport, slimOcrWords, normalizeDeviceWords,
    driveSubfolder: DRIVE_SUBFOLDER, tesseractAssets: TESS,
    isReportSigned, makeTechSignOff, techDisplayName, techSignOffLine, formatAwst, formatDateOnly,
    missingFields, isEmptyReport, applyParsed, isReportComplete
  };
  root.envssFit = api;

  if (typeof document === "undefined") return;

  /* ---------- live app wiring ---------- */
  const PDF_LIB = PDF_SRC, ZIP_LIB = ZIP_SRC;

  function gdb() { return db; }
  function reportsOf(eventId) {
    return ((typeof db !== "undefined" && db && db.fitReports) || []).filter(r => r && r.eventId === eventId && !r.deleted);   /* v48.20: a deleted report is hidden and never counted */
  }
  /* v48.19c: a report started with "Enter manually" lives in memory (draft) until something is typed; only then is it added to db.fitReports. */
  let draftRep = null;
  const activeOcr = new Set();   /* report ids being read in THIS session; a "running" status left over from a reload / another device is stale */
  function reportById(id) {
    const hit = ((typeof db !== "undefined" && db && db.fitReports) || []).find(r => r && r.id === id);
    if (hit) return hit;
    return draftRep && draftRep.id === id ? draftRep : null;
  }
  /* The five things a signed report must carry (John, 28 Nov 2026): pass/fail, company, respirator model, protocol (+ the person's name). */
  const REQUIRED = [["lastName", "Last name"], ["firstName", "First name"], ["result", "Pass/fail"], ["company", "Company"], ["model", "Respirator model"], ["protocol", "Protocol"]];
  function missingFields(rep) {
    if (!rep) return [];
    return REQUIRED.filter(function (r) {
      const v = trim(rep[r[0]]);
      if (r[0] === "result") return v !== "PASS" && v !== "FAIL";
      return !v;
    }).map(function (r) { return { key: r[0], label: r[1] }; });
  }
  function isEmptyReport(rep) {
    if (!rep) return true;
    if (rep.photo || rep.photoDataUrl || rep.sigClient || rep.signedAt || rep.pdfName) return false;
    const keys = ["idNumber", "lastName", "firstName", "company", "location", "testDateRaw", "dueDateRaw", "portaCountSn", "respirator", "manufacturer", "model", "respiratorStyle", "respiratorSize", "protocol", "passLevel", "approval", "efficiency", "overallFf", "result", "operator", "operatorName", "note"];
    if (keys.some(function (k) { return trim(rep[k]); })) return false;
    return !(rep.exercises || []).some(function (x) { return x && (trim(x.exercise) || trim(x.fitFactorRaw) || trim(x.duration) || x.pass); });
  }
  function isReportComplete(rep) { return isReportSigned(rep) && !missingFields(rep).length; }
  function addDraftToDb(rep) {
    if (draftRep && draftRep.id === rep.id) {
      (db.fitReports || (db.fitReports = [])).push(rep);
      draftRep = null;
      evLog(root.eventById && root.eventById(rep.eventId), "Fit-test report added", [rep.lastName, rep.firstName].filter(Boolean).join(", ") || "entered by hand");
    }
  }
  function evLog(ev, action, detail) {
    if (!ev) return;
    ev.audit = ev.audit || [];
    ev.audit.push({ at: (root.nowIso && root.nowIso()) || new Date().toISOString(), who: (root.whoText && root.whoText()) || "", action, detail: detail || "" });
  }
  function uid(p) { return (root.uid && root.uid(p)) || (p || "fr") + "_" + Math.random().toString(36).slice(2, 10); }
  function save() { if (typeof root.save === "function") root.save(); else if (typeof root.saveQuiet === "function") root.saveQuiet(); }
  function saveQuiet() { if (typeof root.saveQuiet === "function") root.saveQuiet(); else save(); }

  function installSync() {
    try {
      if (typeof COLLS !== "undefined" && COLLS.indexOf("fitReports") < 0) COLLS.push("fitReports");
      if (typeof TABLE !== "undefined") TABLE.fitReports = "envss_fit_reports";
      if (typeof DEFAULT !== "undefined" && !Array.isArray(DEFAULT.fitReports)) DEFAULT.fitReports = [];
      if (typeof db !== "undefined" && db && !Array.isArray(db.fitReports)) db.fitReports = [];
      if (typeof syncState !== "undefined" && syncState.hash && !syncState.hash.fitReports) syncState.hash.fitReports = {};
    } catch (e) { console.warn("[ENVSS] fit sync init", e); }
    if (typeof root.baseLoad === "function") {
      const _bl = root.baseLoad;
      root.baseLoad = function (d) {
        const out = _bl.apply(this, arguments);
        if (out && !Array.isArray(out.fitReports)) out.fitReports = [];
        return out;
      };
      root.baseLoad = root.baseLoad;
    }
    if (typeof root.pullActivity === "function") {
      const _pa = root.pullActivity;
      root.pullActivity = async function () {
        const r = await _pa.apply(this, arguments);
        try {
          if (root.sbGet && root.mergeRemote && root.sbCfg && root.sbCfg()) {
            try {
              const rows = await root.sbGet("envss_fit_reports");
              const h = root.mergeRemote("fitReports", rows);
              if (root.syncState) root.syncState.fitReportsAt = new Date().toISOString();
              if (h && h.changed && typeof root.render === "function" && !(root.userIsTyping && root.userIsTyping())) root.render();
            } catch (he) {
              if (root.syncState) root.syncState.fitReportsError = String(he && he.message || he);
            }
          }
        } catch (e) { console.warn("[ENVSS] fit pull", e); }
        return r;
      };
      root.pullActivity = root.pullActivity;
    }
    if (typeof root.sendOne === "function") {
      const _so = root.sendOne;
      root.sendOne = async function (p) {
        if (p && p.coll === "fitReports") {
          /* fall through to original after ensuring denormalised columns via a lightweight wrap */
        }
        const orig = root.sbUpsert;
        if (p && p.coll === "fitReports" && typeof orig === "function") {
          root.sbUpsert = async function (table, row) {
            if (table === "envss_fit_reports") {
              const rec = (root.findRec && root.findRec("fitReports", p.id)) || reportById(p.id) || {};
              row.event_id = rec.eventId || rec.event_id || "";
              row.project_id = rec.projectId || rec.project_id || "";
            }
            return orig.apply(this, arguments);
          };
          try { return await _so.apply(this, arguments); }
          finally { root.sbUpsert = orig; }
        }
        return _so.apply(this, arguments);
      };
      root.sendOne = root.sendOne;
    }
  }

  function operatorRecord() {
    try {
      if (typeof root.getOperator === "function") return root.getOperator() || null;
      if (typeof getOperator === "function") return getOperator() || null;
    } catch (e) {}
    return null;
  }
  function makeTechSignOff(at) {
    const o = operatorRecord() || {};
    return {
      name: trim(o.name || ""),
      email: trim(o.email || ""),
      signedAt: at || new Date().toISOString(),
      source: o.source || ""
    };
  }
  function techDisplayName(off) {
    off = off || {};
    return trim(off.name) || trim(off.email) || "";
  }
  function techSignOffLine(off) {
    const name = techDisplayName(off) || "Unknown";
    const email = trim(off && off.email || "");
    const when = formatAwst(off && off.signedAt);
    if (email && name !== email) return "Electronically signed by " + name + " (" + email + ") " + when;
    if (email) return "Electronically signed by " + email + " " + when;
    return "Electronically signed by " + name + " " + when;
  }
  function reportLabel(rep) {
    const who = [rep && rep.lastName, rep && rep.firstName].filter(Boolean).join(", ") || "Details not filled in";
    const mask = (rep && (rep.model || rep.respirator)) || "Respirator not set";
    return who + " · " + mask;
  }
  /* A report is complete once the person tested has signed. New reports also store signedAt + techSignOff
     (identity from the signed-in Google account). Older reports that already have a technician pad image
     still count as signed when both pad images are present. */
  function isReportSigned(rep) {
    if (!rep || !rep.sigClient) return false;
    return !!(rep.signedAt || rep.sigTech);
  }

  function stageOf(ev) {
    if (!isFitEvent(ev)) return null;
    const reps = reportsOf(ev.id).filter(function (r) { return !isEmptyReport(r); });   /* v48.19c: an empty report is not counted */
    if (!reps.length) return ev.uploadReady ? "upload_ready" : "planned";
    const allSigned = reps.every(isReportComplete);
    if (allSigned && ev.uploadReady) return "upload_ready";
    if (allSigned) return "ev_complete";
    return "ev_needs";
  }

  /* ---------- v48.19: PortaCount instrument, daily check and report checks (John 28 Nov 2026) ----------
     TSI PortaCount only. Annual calibration: due = last calibrated + 365 days, or the Podio Calibration Due date when present.
     Instrument list: Podio Equipment Register (app 20352048) through the read-only view v_field_portacounts when it exists
     (draft SQL, not applied), otherwise this seed list (decommissioned 8048203606 left out on purpose).
     The event keeps ev.fitInstrument (once per event) and ev.fitDaily[date][serial] = [daily check records]. */
  const SEED_PORTACOUNTS = [
    { id: "seed-8038221014", make: "TSI", model: "8038", serial: "8038221014", lastCal: "2026-01-20", due: "2027-01-20", source: "seed" },
    { id: "seed-8048192704", make: "TSI", model: "8048", serial: "8048192704", lastCal: "2026-11-02", due: "2027-11-02", source: "seed" },
    { id: "seed-8048204806", make: "TSI", model: "8048", serial: "8048204806", lastCal: "2025-12-11", due: "2026-12-11", source: "seed" }
  ];
  const CAL_DAYS = 365;
  const CAL_SOON_DAYS = 30;
  /* The two OSHA protocols in use. Printed names seen so far: "OSHA FAST-FILTERING FACE". The elastomeric printout name is
     matched loosely (ELASTOMERIC / FULL / HALF) until a real printout is seen. */
  const PROTOCOLS = {
    ffr: { label: "OSHA Fast FFR (filtering facepiece)", exercises: ["BENDING OVER", "TALKING", "HEAD SIDE TO SIDE", "HEAD UP AND DOWN"] },
    elast: { label: "OSHA Fast elastomeric (full-face and half-mask)", exercises: ["BENDING OVER", "JOGGING IN PLACE", "HEAD SIDE TO SIDE", "HEAD UP AND DOWN"] }
  };
  function protocolKind(p) {
    const u = String(p || "").toUpperCase();
    if (!u.trim()) return "";
    if (/FILTER|FFR/.test(u)) return "ffr";
    if (/ELASTOMER|FULL|HALF/.test(u)) return "elast";
    return "other";
  }
  function normEx(s) { return String(s || "").toUpperCase().replace(/&/g, " AND ").replace(/[^A-Z]+/g, " ").trim(); }
  function perthIso(d) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(d || new Date());
  }
  function perthHM(d) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: "Australia/Perth", hour: "2-digit", minute: "2-digit", hour12: false }).format(d || new Date());
  }
  function isoAddDays(iso, n) {
    const d = new Date(iso + "T00:00:00Z");
    if (isNaN(d.getTime())) return "";
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function isoDiffDays(a, b) { return Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(b + "T00:00:00Z")) / 864e5); }
  function dmy(iso) { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + "/" + m[2] + "/" + m[1] : String(iso || ""); }
  function cleanSerial(s) { return String(s == null ? "" : s).replace(/\D+/g, ""); }
  function instDue(inst) {
    if (!inst) return "";
    if (/^\d{4}-\d{2}-\d{2}/.test(inst.due || "")) return String(inst.due).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}/.test(inst.lastCal || "")) return isoAddDays(String(inst.lastCal).slice(0, 10), CAL_DAYS);
    return "";
  }
  function instLabel(inst) {
    if (!inst) return "";
    return [inst.make || "TSI", inst.model, inst.serial ? "S/N " + inst.serial : ""].filter(Boolean).join(" ");
  }
  function portaList() {
    const live = db && db.catalogs && Array.isArray(db.catalogs.portacounts) ? db.catalogs.portacounts : [];
    return live.length ? live : SEED_PORTACOUNTS;
  }
  let portaLoadedAt = 0;
  async function loadPortaList() {
    const cfg = root.sbCfg && root.sbCfg();
    if (!cfg || !cfg.supabaseUrl || isOffline() || Date.now() - portaLoadedAt < 600000) return 0;
    portaLoadedAt = Date.now();
    try {
      const res = await fetch(cfg.supabaseUrl + "/rest/v1/v_field_portacounts?select=podio_item_id,make,model,serial,last_calibrated,calibration_due,status&order=serial.asc&limit=100",
        { headers: (root.sbHeaders && root.sbHeaders()) || {} });
      if (!res.ok) return 0;
      const rows = await res.json();
      if (!Array.isArray(rows) || !rows.length) return 0;
      const list = rows.filter(function (r) { return r && r.serial && !/decommission/i.test((r.status || "") + " " + r.serial); }).map(function (r) {
        return { id: "podio-" + r.podio_item_id, make: r.make || "TSI", model: r.model || "", serial: cleanSerial(r.serial), lastCal: r.last_calibrated || "", due: r.calibration_due || "", source: "podio", podioItemId: r.podio_item_id };
      });
      if (!list.length) return 0;
      db.catalogs = db.catalogs || {};
      if (JSON.stringify(db.catalogs.portacounts || []) === JSON.stringify(list)) return list.length;
      db.catalogs.portacounts = list;
      if (typeof root.persist === "function") root.persist();
      if (typeof root.render === "function" && !(root.userIsTyping && root.userIsTyping())) root.render();
      return list.length;
    } catch (e) { return 0; }
  }
  function dailyList(ev, dateIso, serial) {
    const day = ev && ev.fitDaily && ev.fitDaily[dateIso];
    const arr = (day && day[cleanSerial(serial)]) || [];
    return arr.slice().sort(function (a, b) { return String(a.time || "").localeCompare(String(b.time || "")) || String(a.at || "").localeCompare(String(b.at || "")); });
  }
  /* state: none | fail | pass. The LATEST check of the day decides; firstPass is the earliest passing one. */
  function dailyStatus(ev, dateIso, serial) {
    const list = dailyList(ev, dateIso, serial);
    if (!list.length) return { state: "none", list: list, latest: null, firstPass: null };
    const latest = list[list.length - 1];
    /* A daily check passes only if the zero check AND the particle count check both pass (required on every PortaCount). */
    const okRec = function (r) { return r.result === "pass" && r.zero && r.zero.result === "pass" && r.particle && r.particle.result === "pass"; };
    const firstPass = list.find(okRec) || null;
    return { state: okRec(latest) ? "pass" : "fail", list: list, latest: latest, firstPass: firstPass };
  }
  function dailyPhotoCount(rec) { return rec && rec.photoRefs ? Object.keys(rec.photoRefs).length : 0; }

  const CRITICAL_SNAP = [["testDate", "Test date"], ["passLevel", "Pass level"], ["overallFf", "Overall fit factor"], ["result", "Pass/fail"], ["portaCountSn", "PortaCount serial"]];
  const MINOR_SNAP = [["lastName", "Last name"], ["firstName", "First name"], ["testTime", "Test time"], ["model", "Respirator model"], ["respiratorSize", "Respirator size"], ["protocol", "Protocol"]];
  function snapVal(o, k) {
    if (k === "testDate") return trim(o.testDateDisplay || (o.testDate && o.testDate.display) || "");
    return trim(o[k]);
  }
  function normSnap(v) { return String(v == null ? "" : v).toUpperCase().replace(/\s+/g, " ").trim(); }
  function snapOf(rep) {
    const s = {};
    CRITICAL_SNAP.concat(MINOR_SNAP).forEach(function (p) { s[p[0]] = snapVal(rep, p[0]); });
    s.exercises = (rep.exercises || []).map(function (ex) {
      return { exercise: trim(ex.exercise), ff: trim(ex.fitFactorRaw || (ex.fitFactor && ex.fitFactor.raw) || ""), pass: ex.pass || "" };
    });
    s.at = new Date().toISOString();
    return s;
  }
  function hasPhotoAttached(rep) { return !!(rep && (rep.photoDataUrl || (rep.photo && rep.photo !== "") || (rep.photoRefs && Object.keys(rep.photoRefs).length))); }

  /* Returns [{ level, id, text }]. level: block (cannot continue) | reason (cannot continue without a typed reason) | warn (tech ticks "checked", shown as flagged to the office) | info. */
  function fitChecks(rep, ev) {
    const items = [];
    const add = function (level, id, text) { items.push({ level: level, id: id, text: text }); };
    if (!rep) return items;
    const today = perthIso();
    const td = rep.testDate && rep.testDate.iso ? rep.testDate.iso : "";
    const pl = parseFloat(rep.passLevel);
    const of = parseFf(rep.overallFf);
    const level = Number.isFinite(pl) ? pl : null;

    /* required */
    if (!trim(rep.lastName) || !trim(rep.firstName)) add("block", "name", "Enter the worker’s last and first name.");
    if (!trim(rep.model) && !trim(rep.respirator)) add("block", "model", "Enter the respirator model.");
    if (!td) add("block", "date-missing", "The test date is missing or could not be read. Enter it as DD/MM/YYYY.");
    /* dates */
    if (td && td > today) add("block", "date-future", "Test date " + dmy(td) + " is in the future (today is " + dmy(today) + "). Check the date against the photo.");
    if (td && ev && ev.date && td !== ev.date) add("warn", "date-event", "Test date " + dmy(td) + " is not the event date " + dmy(ev.date) + ".");
    const dd = rep.dueDate && rep.dueDate.iso ? rep.dueDate.iso : "";
    if (td && dd && dd < td) add("warn", "date-due", "The due date " + dmy(dd) + " is before the test date " + dmy(td) + ".");
    /* pass level, overall, exercises */
    if (level == null || level <= 0) add("block", "passlevel", "Pass level is missing. Type the pass level printed on the report.");
    else if (level !== 100 && level !== 500) add("warn", "passlevel-odd", "The printed pass level is " + level + ", not 100 or 500. Check it against the photo.");
    if (of.value == null) add("block", "overall-missing", "The overall fit factor is missing. Type it as printed (for example 200+).");
    else if (level != null && level > 0) {
      const want = of.value >= level ? "PASS" : "FAIL";
      if (!rep.result) add("block", "result-missing", "Pass/fail is not set. An overall fit factor of " + of.raw + " against a pass level of " + level + " is a " + want + ".");
      else if (rep.result !== want) add("block", "result-mismatch", "Overall fit factor " + of.raw + " against pass level " + level + " is a " + want + ", but the report says " + rep.result + ".");
    }
    const exs = (rep.exercises || []).filter(function (ex) { return trim(ex.exercise) || trim(ex.fitFactorRaw) || (ex.fitFactor && ex.fitFactor.raw); });
    let exFailBelow = [];
    exs.forEach(function (ex) {
      const f = ex.fitFactor && ex.fitFactor.value != null ? ex.fitFactor : parseFf(ex.fitFactorRaw);
      const name = trim(ex.exercise) || "An exercise";
      if (f.value == null) { add("block", "ex-ff:" + normEx(name), name + ": fit factor is missing."); return; }
      if (level != null && level > 0) {
        const want = f.value >= level ? "yes" : "no";
        const p = ex.pass === "yes" || ex.pass === "no" ? ex.pass : "";
        if (!p) add("block", "ex-pass:" + normEx(name), name + ": the Pass column is empty. " + f.raw + " against " + level + " is a " + (want === "yes" ? "Pass" : "Fail") + ".");
        else if (p !== want) add("block", "ex-mismatch:" + normEx(name), name + ": fit factor " + f.raw + " against pass level " + level + " is a " + (want === "yes" ? "Pass" : "Fail") + ", but the Pass column says " + (p === "yes" ? "Pass" : "Fail") + ".");
        if (want === "no") exFailBelow.push(name);
      }
    });
    if (rep.result === "PASS" && exFailBelow.length) add("warn", "ex-below", "Overall passes, but " + exFailBelow.join(", ") + " " + (exFailBelow.length === 1 ? "is" : "are") + " below the pass level. Check the printout.");
    /* protocol and exercise set */
    const kind = protocolKind(rep.protocol);
    if (!kind) add("warn", "protocol-missing", "No protocol entered, so the exercise set was not checked.");
    else if (kind === "other") add("warn", "protocol-unknown", "Protocol “" + trim(rep.protocol) + "” is not one of the two OSHA Fast protocols (filtering facepiece or elastomeric). The exercise set was not checked.");
    else {
      const want = PROTOCOLS[kind].exercises, have = exs.map(function (ex) { return normEx(ex.exercise); }).filter(Boolean);
      const missing = want.filter(function (w) { return have.indexOf(w) < 0; });
      const extra = have.filter(function (h) { return want.indexOf(h) < 0; });
      if (missing.length) add("reason", "ex-missing", PROTOCOLS[kind].label + " needs " + want.join(", ") + ". Missing: " + missing.join(", ") + ". (" + (kind === "ffr" ? CITE.ffr : CITE.elast) + ")");
      if (extra.length) add("reason", "ex-extra", "Not part of " + PROTOCOLS[kind].label + ": " + extra.join(", ") + ".");
    }
    /* instrument, calibration, daily check */
    const inst = ev && ev.fitInstrument && ev.fitInstrument.serial ? ev.fitInstrument : null;
    if (!inst) add("block", "inst-missing", "Pick the PortaCount used on this event (event screen, “PortaCount used on this event”).");
    else {
      const ps = cleanSerial(rep.portaCountSn);
      if (!ps) add("warn", "serial-missing", "No PortaCount serial on the report, so it could not be checked against the event’s instrument (" + inst.serial + ").");
      else if (ps !== cleanSerial(inst.serial)) add("block", "serial-mismatch", "The report’s PortaCount serial " + ps + " is not the event’s instrument " + inst.serial + ". Correct the serial from the photo, or change the instrument on the event.");
      const due = instDue(inst);
      if (!due) add("block", "cal-unknown", "No calibration date is recorded for PortaCount " + inst.serial + ".");
      else if (td && td > due) add("block", "cal-due", "PortaCount " + inst.serial + " calibration was due " + dmy(due) + " (annual). Use an in-date instrument.");
      else if (td && isoDiffDays(due, td) <= CAL_SOON_DAYS) add("warn", "cal-soon", "PortaCount " + inst.serial + " calibration is due " + dmy(due) + ", " + isoDiffDays(due, td) + " day" + (isoDiffDays(due, td) === 1 ? "" : "s") + " after this test.");
      const day = td || (ev && ev.date) || "";
      if (day) {
        const st = dailyStatus(ev, day, inst.serial);
        if (st.state === "none") add("block", "daily-missing", "No daily check is recorded for PortaCount " + inst.serial + " on " + dmy(day) + ". Do the zero check (HEPA filter on) and the particle count check, then record them on the event screen.");
        else if (st.state === "fail") add("block", "daily-fail", "The latest daily check for PortaCount " + inst.serial + " on " + dmy(day) + " (" + (st.latest.time || "no time") + ") FAILED. Re-check and record a pass before testing.");
        else {
          const sameDay = reportsOf(rep.eventId || (ev && ev.id)).filter(function (r) { return r && r.testDate && r.testDate.iso === day && trim(r.testTime); }).map(function (r) { return trim(r.testTime); });
          if (trim(rep.testTime) && sameDay.indexOf(trim(rep.testTime)) < 0) sameDay.push(trim(rep.testTime));
          sameDay.sort();
          if (st.firstPass && st.firstPass.time && sameDay.length && st.firstPass.time > sameDay[0]) add("warn", "daily-late", "The daily check (" + st.firstPass.time + ") was recorded after the first fit test that day (" + sameDay[0] + ").");
          if (st.latest && !dailyPhotoCount(st.latest)) add("warn", "daily-nophoto", "The daily check has no photo of the PortaCount screen.");
        }
      }
    }
    /* photo versus form */
    const photo = hasPhotoAttached(rep);
    if (!photo) add("warn", "no-photo", "No photo of the printout is attached, so the typed values could not be checked against it.");
    else if (!rep.ocrSnap) add("warn", "no-read", "The photo was not read (OCR unavailable or failed), so the values could not be checked against it.");
    else {
      const snap = rep.ocrSnap, changedCrit = [], changedMinor = [];
      CRITICAL_SNAP.forEach(function (p) {
        const s = normSnap(snap[p[0]]), c = normSnap(snapVal(rep, p[0]));
        if (s && s !== c) changedCrit.push(p[1] + " (photo read “" + snap[p[0]] + "”, now “" + snapVal(rep, p[0]) + "”)");
      });
      MINOR_SNAP.forEach(function (p) {
        const s = normSnap(snap[p[0]]), c = normSnap(snapVal(rep, p[0]));
        if (s && s !== c) changedMinor.push(p[1] + " (photo read “" + snap[p[0]] + "”, now “" + snapVal(rep, p[0]) + "”)");
      });
      (snap.exercises || []).forEach(function (se, i) {
        const cur = (rep.exercises || [])[i];
        if (!cur) return;
        const sFf = normSnap(se.ff), cFf = normSnap(cur.fitFactorRaw || (cur.fitFactor && cur.fitFactor.raw) || "");
        if (sFf && sFf !== cFf) changedCrit.push((se.exercise || "Exercise " + (i + 1)) + " fit factor (photo read “" + se.ff + "”, now “" + (cur.fitFactorRaw || "") + "”)");
        if (se.pass && cur.pass && se.pass !== cur.pass) changedCrit.push((se.exercise || "Exercise " + (i + 1)) + " Pass column (photo read " + (se.pass === "yes" ? "Pass" : "Fail") + ", now " + (cur.pass === "yes" ? "Pass" : "Fail") + ")");
      });
      if (changedCrit.length) add("reason", "snap-crit", "Changed from what the photo read: " + changedCrit.join("; ") + ".");
      if (changedMinor.length) add("warn", "snap-minor", "Edited after the photo was read: " + changedMinor.join("; ") + ".");
      const unread = CRITICAL_SNAP.filter(function (p) { return !normSnap(snap[p[0]]); }).map(function (p) { return p[1]; });
      if (unread.length >= 3) add("warn", "weak-read", "Weak read: the photo gave no " + unread.join(", ") + ". Check every field against the photo.");
    }
    if (rep.ocrSource === "device" && rep.ocrPendingVision) add("warn", "device-read", "Read on the device only; Google Vision will re-read the photo when back online if nothing is edited.");
    /* duplicates (same person on another mask is normal and is not flagged) */
    const others = ((typeof db !== "undefined" && db && db.fitReports) || []).filter(function (r) { return r && r.id !== rep.id && r.projectId === rep.projectId && !r.deleted; });
    if (rep.photoHash) {
      const same = others.find(function (r) { return r.photoHash && r.photoHash === rep.photoHash; });
      if (same) add("warn", "dup-photo", "This photo is already attached to " + ([same.lastName, same.firstName].filter(Boolean).join(", ") || "another report") + " (" + (same.eventCode || "another event") + ").");
    }
    const nm = (trim(rep.lastName) + "|" + trim(rep.firstName)).toLowerCase(), mdl = normSnap(rep.model || rep.respirator);
    if (nm !== "|" && td && trim(rep.testTime)) {
      const dup = others.find(function (r) {
        return (trim(r.lastName) + "|" + trim(r.firstName)).toLowerCase() === nm && normSnap(r.model || r.respirator) === mdl && r.testDate && r.testDate.iso === td && trim(r.testTime) === trim(rep.testTime);
      });
      if (dup) add("warn", "dup-test", "Looks like a duplicate: same person, same mask, same date and time as " + (dup.eventCode || "another report") + ".");
    }
    if (rep.result === "FAIL") add("info", "fail", "This is a FAIL. It still needs the person’s signature, and the file name will say Fail.");
    return items;
  }
  function checkKey(items, levels) {
    return items.filter(function (i) { return levels.indexOf(i.level) >= 0; }).map(function (i) { return i.id; }).sort().join(",");
  }
  /* The gate used by Continue to signature and Save signed PDF. */
  function gateReport(rep, ev) {
    const items = fitChecks(rep, ev);
    const blocks = items.filter(function (i) { return i.level === "block"; });
    const reasons = items.filter(function (i) { return i.level === "reason"; });
    const warns = items.filter(function (i) { return i.level === "warn"; });
    const msgs = [];
    if (blocks.length) msgs.push("Fix these before this report can be signed:\n• " + blocks.map(function (b) { return b.text; }).join("\n• "));
    if (reasons.length && !trim(rep.checkReason)) msgs.push("Type a reason in the box on the page for:\n• " + reasons.map(function (b) { return b.text; }).join("\n• "));
    const warnKey = checkKey(items, ["warn"]);
    if (warns.length && !(rep.checkAck && rep.checkAckKey === warnKey)) msgs.push("Tick “I have checked these against the printout” for the amber items.");
    return { ok: !msgs.length, msg: msgs.join("\n\n"), items: items, blocks: blocks, reasons: reasons, warns: warns, warnKey: warnKey };
  }
  function recordCheckSummary(rep, g) {
    rep.checks = {
      at: new Date().toISOString(),
      blocks: 0,
      reasons: g.reasons.map(function (i) { return i.text; }),
      warns: g.warns.map(function (i) { return i.text; }),
      reason: trim(rep.checkReason),
      fail: rep.result === "FAIL",
      flagged: !!(g.reasons.length || g.warns.length || rep.result === "FAIL")
    };
  }
  function flaggedToOffice(r) { return !!(r && ((r.checks && r.checks.flagged) || r.result === "FAIL")); }

  /* ---------- v48.19 UI: instrument card, daily check card and screen, checks panel ---------- */
  function instStatus(inst, ev) {
    if (!inst || !inst.serial) return { cls: "", text: "" };
    const due = instDue(inst), today = perthIso();
    if (!due) return { cls: "fit-chk-block", text: "No calibration date recorded for this PortaCount. Reports cannot be signed until one is entered." };
    if (due < today) return { cls: "fit-chk-block", text: "Calibration PAST DUE (was due " + dmy(due) + "). Do not use this PortaCount; pick another." };
    const days = isoDiffDays(due, today);
    if (days <= CAL_SOON_DAYS) return { cls: "fit-chk-warn", text: "Calibration due " + dmy(due) + " (" + days + " day" + (days === 1 ? "" : "s") + "). Still in date." };
    return { cls: "fit-chk-ok", text: "In calibration until " + dmy(due) + "." };
  }
  /* ---------- v48.19 walkthrough: 1 PortaCount > 2 daily check > 3 each person > 4 complete (John, t744u) ----------
     Methods cited on screen: OSHA 29 CFR 1910.134 Appendix A Part I.C.3 (ambient aerosol CNC / PortaCount protocol, pass level 100 for
     half-mask incl. filtering facepiece, 500 for full-facepiece), Part I.C.5 (modified protocol, filtering facepiece = OSHA Fast FFR) and
     Part I.C.4 (modified protocol, elastomeric = OSHA Fast elastomeric). Daily checks follow the TSI PortaCount operating manual. */
  const CITE = {
    cnc: "OSHA 29 CFR 1910.134 Appendix A, Part I.C.3 (ambient aerosol CNC protocol, PortaCount)",
    ffr: "OSHA 29 CFR 1910.134 Appendix A, Part I.C.5 (OSHA Fast FFR)",
    elast: "OSHA 29 CFR 1910.134 Appendix A, Part I.C.4 (OSHA Fast elastomeric)",
    daily: "TSI PortaCount operating manual (daily checks: particle check, then zero check with the HEPA/zero filter fitted), done once each day before the first fit test",
    passLevel: "Pass level: 100 for a half-mask (elastomeric or filtering facepiece), 500 for a full-facepiece (Part I.C.3)"
  };
  /* v48.19: "Stuck? Watch how" links. One config object: replace the entries below (or set envssFit.FIT_HELP at runtime) to point at
     ENVSS's own videos later. Official TSI links for now. Links open in a new tab and never block the app. */
  const FIT_HELP = {
    note: "Official TSI videos (open in a new tab).",
    steps: {
      portacount: [
        { label: "TSI resources: Set Up", url: "https://tsi.com/learn/portacount-fit-testing-videos-resources" },
        { label: "TSI 8040/8048 playlist", url: "https://www.youtube.com/playlist?list=PLhVqGWPimcyl96eMMdm2bPwAjXOVjChbn" }
      ],
      daily: [
        { label: "TSI resources: Daily Check", url: "https://tsi.com/learn/portacount-fit-testing-videos-resources" },
        { label: "TSI 8040/8048 playlist", url: "https://www.youtube.com/playlist?list=PLhVqGWPimcyl96eMMdm2bPwAjXOVjChbn" }
      ],
      person: [
        { label: "TSI resources: Mask Prep, FitCheck and a failed test", url: "https://tsi.com/learn/portacount-fit-testing-videos-resources" },
        { label: "TSI video", url: "https://www.youtube.com/watch?v=TtitRvSfrEA" }
      ]
    }
  };
  function helpLinksHtml(key) {
    const list = (FIT_HELP.steps && FIT_HELP.steps[key]) || [];
    if (!list.length) return "";
    return "<p class=\"help fit-help-links\" data-help=\"" + esc(key) + "\">Stuck? Watch how: "
      + list.map(function (l) { return "<a href=\"" + esc(l.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + esc(l.label) + "</a>"; }).join(" · ")
      + " <span class=\"fit-offline\"" + (isOffline() ? "" : " hidden") + ">(needs internet)</span></p>";
  }
  function syncOfflineNotes() {
    const off = isOffline();
    document.querySelectorAll(".fit-offline").forEach(function (e) { e.hidden = !off; });
  }
  if (typeof window !== "undefined" && window.addEventListener && !window.__fitOfflineNote) {
    window.__fitOfflineNote = true;
    window.addEventListener("online", syncOfflineNotes);
    window.addEventListener("offline", syncOfflineNotes);
  }
  function walkState(ev) {
    const reps = reportsOf(ev.id);
    const inst = ev.fitInstrument && ev.fitInstrument.serial ? ev.fitInstrument : null;
    const today = perthIso();
    const calBad = inst && (!instDue(inst) || instDue(inst) < today);
    const dstate = inst ? dailyStatus(ev, today, inst.serial).state : "none";
    const allSigned = reps.length > 0 && reps.every(isReportSigned);
    const done = ev.uploadReady
      ? [true, true, true, true]
      : [!!inst && !calBad, !!inst && dstate === "pass", allSigned, false];
    let cur = done.findIndex(function (d) { return !d; });
    if (cur < 0) cur = 4;
    return { done: done, cur: cur, reps: reps, inst: inst, dstate: dstate, calBad: !!calBad, allSigned: allSigned, complete: !!ev.uploadReady };
  }
  const WALK_TITLES = ["PortaCount", "Daily check", "Fit tests", "Complete"];
  function walkNextText(ev, w) {
    const n = w.reps.length, unsigned = w.reps.filter(function (r) { return !isReportSigned(r); }).length;
    if (w.complete) return { head: "Event complete", body: "Every report is signed and the event is marked complete.", cite: "" };
    if (w.cur === 0) return { head: "Step 1 of 4 · Pick the PortaCount you are using", body: w.calBad ? "That PortaCount is past its calibration date. Pick one that is in date." : "Pick it from the list under step 1. Its serial number and calibration date are checked on every report.", cite: "Calibration is annual (due = last calibrated + 12 months, or the Podio Calibration Due date). " + CITE.cnc + "." };
    if (w.cur === 1) return { head: "Step 2 of 4 · Record today’s daily check (compulsory)", body: w.dstate === "fail" ? "The latest daily check failed. Fix the PortaCount, then record a new check." : "Do the daily check on the PortaCount, then tap “Record daily check” under step 2. Reports cannot be signed until it passes.", cite: "Method: " + CITE.daily + ". " + CITE.cnc + "." };
    if (w.cur === 2) return { head: "Step 3 of 4 · Fit test each person", body: n === 0
      ? "For each person: photograph the printout (or enter it manually), check the fields and the Checks panel, then the person signs. Start with “Add individual report”."
      : (unsigned + " report" + (unsigned === 1 ? " is" : "s are") + " not signed yet. Open " + (unsigned === 1 ? "it" : "each") + " from the list below, or add the next person."), cite: "Protocols: " + CITE.ffr + " or " + CITE.elast + ". " + CITE.passLevel + "." };
    return { head: "Step 4 of 4 · Mark the event complete", body: "All " + n + " report" + (n === 1 ? " is" : "s are") + " signed. Tap “Mark event complete” under step 4. There is no laboratory chain of custody for fit testing.", cite: "" };
  }
  function walkHtml(ev) {
    const w = walkState(ev), nx = walkNextText(ev, w);
    const items = WALK_TITLES.map(function (t, i) {
      const cls = w.done[i] ? "done" : (i === w.cur ? "cur" : "todo");
      return "<li class=\"" + cls + "\" data-step=\"" + (i + 1) + "\"" + (i === w.cur ? " aria-current=\"step\"" : "") + "><span class=\"fit-step-n\">" + (w.done[i] ? "✓" : (i + 1)) + "</span><span class=\"fit-step-t\">" + esc(t) + "</span></li>";
    }).join("");
    return "<div class=\"card fit-walk\" id=\"fitWalk\">"
      + "<ol class=\"fit-steps\" aria-label=\"Fit test steps\">" + items + "</ol>"
      + "<div class=\"fit-next\" id=\"fitNext\"><strong>" + esc(nx.head) + "</strong><p>" + esc(nx.body) + "</p>"
      + (nx.cite ? "<p class=\"help\" id=\"fitCite\">" + esc(nx.cite) + "</p>" : "") + helpLinksHtml(["portacount", "daily", "person"][w.cur] || "") + "</div></div>";
  }
  /* The per-person strip on the confirm and sign screens: photo/manual > confirm and checks > sign. */
  function personWalkHtml(n, nextText) {
    const t = ["Photo or manual entry", "Confirm and checks", "Person signs"];
    return "<div class=\"card fit-walk fit-walk-person\" id=\"fitPersonWalk\"><div class=\"help\" style=\"margin:0 0 4px\">Step 3 of 4 · fit test for this person</div>"
      + "<ol class=\"fit-steps\">" + t.map(function (x, i) {
        const cls = i + 1 < n ? "done" : (i + 1 === n ? "cur" : "todo");
        return "<li class=\"" + cls + "\"><span class=\"fit-step-n\">" + (i + 1 < n ? "✓" : (i + 1)) + "</span><span class=\"fit-step-t\">" + esc(x) + "</span></li>";
      }).join("") + "</ol>"
      + "<div class=\"fit-next\" id=\"fitPersonNext\"><strong>Next:</strong> " + esc(nextText) + "</div>" + helpLinksHtml("person") + "</div>";
  }
  function protocolNote(rep) {
    const k = protocolKind(rep && rep.protocol);
    const cite = k === "ffr" ? CITE.ffr : k === "elast" ? CITE.elast : CITE.ffr + " or " + CITE.elast;
    return "<p class=\"help\" id=\"fitProtocolNote\">Exercises and timing: " + esc(cite) + ". " + esc(CITE.passLevel) + ".</p>";
  }

  function instLine(inst) {
    return instLabel(inst) + " · last calibrated " + (inst.lastCal ? dmy(inst.lastCal) : "not recorded") + " · due " + (instDue(inst) ? dmy(instDue(inst)) : "not recorded");
  }
  function instrumentHtml(ev) {
    const inst = ev.fitInstrument || null;
    const list = portaList();
    const typed = !!(inst && inst.source === "typed");
    const match = inst && !typed ? list.find(function (i) { return cleanSerial(i.serial) === cleanSerial(inst.serial); }) : null;
    const opts = "<option value=\"\">Choose the PortaCount…</option>"
      + list.map(function (i) { return "<option value=\"" + esc(i.id) + "\"" + (match && match.id === i.id ? " selected" : "") + ">" + esc(instLabel(i)) + " · due " + esc(dmy(instDue(i))) + "</option>"; }).join("")
      + "<option value=\"__other\"" + (typed ? " selected" : "") + ">Other (type it in)</option>";
    const typedHtml = typed
      ? "<div class=\"fit-inst-typed\">"
        + "<label>Model<input id=\"fitInstModel\" value=\"" + esc(inst.model || "") + "\" placeholder=\"8048\"></label>"
        + "<label>Serial number<input id=\"fitInstSerial\" value=\"" + esc(inst.serial || "") + "\" inputmode=\"numeric\"></label>"
        + "<label>Last calibrated<input id=\"fitInstCal\" type=\"date\" value=\"" + esc(inst.lastCal || "") + "\"></label>"
        + "<label>Calibration due (blank = 12 months after last calibrated)<input id=\"fitInstDue\" type=\"date\" value=\"" + esc(inst.due || "") + "\"></label></div>"
      : "";
    const stt = inst ? instStatus(inst, ev) : { cls: "fit-chk-block", text: "No PortaCount picked yet. Reports cannot be signed until you pick one." };
    return "<div class=\"card fit-card\" id=\"fitInstCard\">"
      + "<h3 class=\"brand-type\" style=\"margin:0 0 4px\">Step 1 · PortaCount used on this event</h3>"
      + "<p class=\"help\">Pick it once. Every report on this event is checked against its serial number and calibration date.</p>"
      + "<select id=\"fitInstSel\" aria-label=\"PortaCount used on this event\">" + opts + "</select>"
      + typedHtml
      + "<p class=\"fit-inst-line\" id=\"fitInstLine\">" + (inst && inst.serial ? esc(instLine(inst)) : "") + "</p>"
      + "<p class=\"fit-chk " + stt.cls + "\" id=\"fitInstStatus\">" + esc(stt.text) + "</p>"
      + helpLinksHtml("portacount")
      + "</div>";
  }
  function dailySummaryText(rec) {
    const z = rec.zero && rec.zero.result === "pass" ? "zero check pass" : "zero check FAIL";
    const p = rec.particle && rec.particle.result === "pass" ? "particle count check pass" : (rec.particle && rec.particle.result === "fail" ? "particle count check FAIL" : "particle count check not recorded");
    return z + ", " + p;
  }
  function dailyCardHtml(ev) {
    const inst = ev.fitInstrument && ev.fitInstrument.serial ? ev.fitInstrument : null;
    const today = perthIso();
    let status;
    if (!inst) status = "<p class=\"fit-chk fit-chk-warn\" id=\"fitDailyStatus\">Pick the PortaCount above first, then record its daily check.</p>";
    else {
      const st = dailyStatus(ev, today, inst.serial);
      if (st.state === "pass") status = "<p class=\"fit-chk fit-chk-ok\" id=\"fitDailyStatus\">✓ Daily check passed at " + esc(st.latest.time || "") + " today (" + esc(dailySummaryText(st.latest)) + ")" + (dailyPhotoCount(st.latest) ? ", photo attached." : ", no photo.") + "</p>";
      else if (st.state === "fail") status = "<p class=\"fit-chk fit-chk-block\" id=\"fitDailyStatus\">✗ Daily check FAILED at " + esc(st.latest.time || "") + " today (" + esc(dailySummaryText(st.latest)) + "). Fix the PortaCount, then record a new check.</p>";
      else status = "<p class=\"fit-chk fit-chk-block\" id=\"fitDailyStatus\">Not done today. Reports cannot be signed until a passing daily check is recorded for this PortaCount.</p>";
    }
    const all = [];
    Object.keys(ev.fitDaily || {}).sort().reverse().forEach(function (d) {
      Object.keys(ev.fitDaily[d] || {}).forEach(function (sn) { (ev.fitDaily[d][sn] || []).forEach(function (r) { all.push({ d: d, sn: sn, r: r }); }); });
    });
    const hist = all.length
      ? "<ul class=\"fit-daily-list\" id=\"fitDailyList\">" + all.slice(0, 6).map(function (a) {
        return "<li>" + esc(dmy(a.d)) + " " + esc(a.r.time || "") + " · S/N " + esc(a.sn) + " · <strong>" + (a.r.result === "pass" ? "Pass" : "FAIL") + "</strong> · " + esc(dailySummaryText(a.r)) + (dailyPhotoCount(a.r) ? " · photo" : "") + "</li>";
      }).join("") + "</ul>" : "";
    return "<div class=\"card fit-card\" id=\"fitDailyCard\">"
      + "<h3 class=\"brand-type\" style=\"margin:0 0 4px\">Step 2 · Daily check (compulsory, start of each testing day)</h3>"
      + "<p class=\"help\">Once each day before the first fit test: the zero check with the HEPA filter fitted, and the particle count check (required on every PortaCount). Record both here. The check passes only if both pass. Method: TSI PortaCount operating manual daily checks.</p>"
      + status
      + "<button type=\"button\" class=\"btn mid\" id=\"fitDailyOpen\">Record daily check</button>"
      + helpLinksHtml("daily")
      + hist + "</div>";
  }
  function newDailyDraft(ev) {
    return { id: uid("dc"), eventId: ev.id, projectId: ev.projectId, date: perthIso(), time: perthHM(), zeroRes: "", zeroReading: "", partRes: "", partReading: "", note: "", photoRefs: {}, photo: "" };
  }
  function dailyScreenHtml(ev, d) {
    const inst = ev.fitInstrument || {};
    const sel = function (id, val, opts) {
      return "<select id=\"" + id + "\"><option value=\"\">Choose…</option>" + opts.map(function (o) { return "<option value=\"" + o[0] + "\"" + (val === o[0] ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>";
    };
    const photoPidD = photoPidOf(d);
    const pic = photoPidD && root.envssPhotos && root.envssPhotos.imgTag ? root.envssPhotos.imgTag(photoPidD, "PortaCount daily check photo").replace("<img ", "<img id=\"fitDailyPhotoImg\" ")
      : (d.photoInline ? "<img id=\"fitDailyPhotoImg\" alt=\"PortaCount daily check photo\" src=\"" + d.photoInline + "\" style=\"max-width:220px;border-radius:8px\">" : "");
    return "<div class=\"wrap fit-screen\" id=\"fitDaily\">"
      + "<button class=\"btn ghost back-ctl\" id=\"fitDailyBack\">← " + esc(ev.code) + "</button>"
      + "<h2 class=\"brand-type\" style=\"color:var(--navy)\">Step 2 · PortaCount daily check</h2>"
      + "<div class=\"fit-next\" id=\"fitDailyNext\"><strong>Next:</strong> save the check, then go back and start step 3 (fit test each person). Method: " + esc(CITE.daily) + ". " + esc(CITE.cnc) + ".</div>"
      + helpLinksHtml("daily")
      + "<p class=\"help\">" + esc(instLabel(inst)) + " · " + esc(dmy(d.date)) + "</p>"
      + "<div class=\"card\">"
      + "<label>Time<input id=\"fitDailyTime\" type=\"time\" value=\"" + esc(d.time) + "\"></label>"
      + "<label>1. Zero check (HEPA filter fitted)</label>"
      + sel("fitDailyZero", d.zeroRes, [["pass", "Pass"], ["fail", "Fail"]])
      + "<label>Zero check reading (optional)<input id=\"fitDailyZeroReading\" value=\"" + esc(d.zeroReading) + "\" placeholder=\"for example 0\"></label>"
      + "<label>2. Particle count check</label>"
      + sel("fitDailyPart", d.partRes, [["pass", "Pass"], ["fail", "Fail"]])
      + "<label>Particle count reading (optional)<input id=\"fitDailyPartReading\" value=\"" + esc(d.partReading) + "\" placeholder=\"for example 1050\"></label>"
      + "<label>Photo of the PortaCount screen (recommended)</label>"
      + (pic ? "<div id=\"fitDailyPhotoWrap\">" + pic + "</div>" : "")
      + "<div class=\"row\" style=\"margin-top:6px\"><button type=\"button\" class=\"btn mid\" id=\"fitDailyPhotoBtn\">" + (pic ? "Retake photo" : "Take photo") + "</button>"
      + "<input id=\"fitDailyPhotoInput\" type=\"file\" accept=\"image/*\" capture=\"environment\" hidden></div>"
      + "<label>Note (optional)<textarea id=\"fitDailyNote\" rows=\"2\">" + esc(d.note) + "</textarea></label>"
      + "</div>"
      + "<div class=\"footer-actions\"><button type=\"button\" class=\"btn orange\" id=\"fitDailySave\">Save daily check</button></div>"
      + "</div>";
  }
  function photoPidOf(d) { const v = d && d.photo || ""; return String(v).indexOf("envss-photo:") === 0 ? String(v).slice(12) : ""; }
  function collectDaily(d) {
    const g = function (id) { return trim((document.getElementById(id) || {}).value); };
    if (!document.getElementById("fitDaily")) return d;
    d.time = g("fitDailyTime"); d.zeroRes = g("fitDailyZero"); d.zeroReading = g("fitDailyZeroReading");
    d.partRes = g("fitDailyPart"); d.partReading = g("fitDailyPartReading"); d.note = g("fitDailyNote");
    return d;
  }
  function saveDaily(ev, d) {
    const inst = ev.fitInstrument;
    if (!inst || !inst.serial) { alert("Pick the PortaCount on the event screen first."); return false; }
    if (!d.zeroRes) { alert("Choose Pass or Fail for the zero check."); return false; }
    if (!d.partRes) { alert("Choose Pass or Fail for the particle count check. It is required on every PortaCount."); return false; }
    if (!/^\d{2}:\d{2}$/.test(d.time || "")) { alert("Enter the time of the check."); return false; }
    if (!photoPidOf(d) && !d.photoInline) {
      if (!confirm("There is no photo of the PortaCount screen. A photo is the proof the check was done. Save without one?")) return false;
    }
    const pass = d.zeroRes === "pass" && d.partRes === "pass";
    const rec = {
      id: d.id, eventId: ev.id, projectId: ev.projectId, date: d.date, time: d.time, serial: cleanSerial(inst.serial),
      zero: { result: d.zeroRes, reading: d.zeroReading }, particle: { result: d.partRes, reading: d.partReading },
      result: pass ? "pass" : "fail", note: d.note, photo: d.photo || "", photoRefs: d.photoRefs || {},
      at: (root.nowIso && root.nowIso()) || new Date().toISOString(), by: (root.whoText && root.whoText()) || "", updatedAt: new Date().toISOString()
    };
    if (d.photoInline) rec.photoInline = d.photoInline;
    ev.fitDaily = ev.fitDaily || {};
    ev.fitDaily[d.date] = ev.fitDaily[d.date] || {};
    ev.fitDaily[d.date][rec.serial] = (ev.fitDaily[d.date][rec.serial] || []).concat([rec]);
    ev.updatedAt = new Date().toISOString();
    evLog(ev, "PortaCount daily check", rec.serial + " " + d.date + " " + d.time + " " + (pass ? "pass" : "FAIL") + " (" + dailySummaryText(rec) + ")");
    save();
    return rec;
  }
  /* A photo taken on the daily check screen is held on the record itself (host = the record). */
  function dailyHostById(id) {
    if (typeof view !== "undefined" && view && view.fitDailyDraft && view.fitDailyDraft.id === id) return view.fitDailyDraft;
    const evs = (typeof db !== "undefined" && db && db.events) || [];
    for (const ev of evs) {
      const days = (ev && ev.fitDaily) || {};
      for (const d of Object.keys(days)) for (const sn of Object.keys(days[d] || {})) {
        const r = (days[d][sn] || []).find(function (x) { return x && x.id === id; });
        if (r) return r;
      }
    }
    return null;
  }
  function checksPanelHtml(rep, ev) {
    const items = fitChecks(rep, ev);
    const warnKey = checkKey(items, ["warn"]);
    const mk = function (level, cls, title) {
      const l = items.filter(function (i) { return i.level === level; });
      return l.length ? "<div class=\"fit-chk " + cls + "\"><strong>" + title + "</strong><ul>" + l.map(function (i) { return "<li data-chk=\"" + esc(i.id) + "\">" + esc(i.text) + "</li>"; }).join("") + "</ul></div>" : "";
    };
    const hasReason = items.some(function (i) { return i.level === "reason"; });
    const hasWarn = items.some(function (i) { return i.level === "warn"; });
    const blocks = items.filter(function (i) { return i.level === "block"; }).length;
    const okLine = !items.filter(function (i) { return i.level !== "info"; }).length ? "<p class=\"fit-chk fit-chk-ok\">✓ Checks passed: dates, pass/fail, exercises, instrument, calibration and daily check.</p>" : "";
    return "<div class=\"card fit-card\" id=\"fitChecks\">"
      + "<h3 class=\"brand-type\" style=\"margin:0 0 4px\">Checks</h3>"
      + okLine
      + mk("block", "fit-chk-block", "Fix before signing")
      + mk("reason", "fit-chk-reason", "Needs a typed reason")
      + (hasReason ? "<label>Reason<textarea id=\"fitReason\" rows=\"2\" placeholder=\"Why was this changed or incomplete?\">" + esc(rep.checkReason || "") + "</textarea></label>" : "")
      + mk("warn", "fit-chk-warn", "Check against the printout (flagged to the office)")
      + (hasWarn ? "<label class=\"fit-ack\"><input type=\"checkbox\" id=\"fitAck\" data-key=\"" + esc(warnKey) + "\"" + (rep.checkAck && rep.checkAckKey === warnKey ? " checked" : "") + "> I have checked these against the printout</label>" : "")
      + mk("info", "fit-chk-info", "For information")
      + "<div class=\"row\" style=\"margin-top:8px\"><button type=\"button\" class=\"btn ghost\" id=\"fitRecheck\">Run the checks again</button>"
      + (blocks ? "<span class=\"help\" style=\"margin-left:8px\">" + blocks + " to fix</span>" : "") + "</div>"
      + "</div>";
  }

  function incompleteHtml(reps) {
    const unsigned = (reps || []).filter(function (r) { return !isReportSigned(r); });
    if (!(reps || []).length) {
      return "<p class=\"fit-warn\" id=\"fitIncomplete\">Add and sign at least one fit-test report before you can mark this event complete.</p>";
    }
    if (!unsigned.length) return "";
    return "<div class=\"fit-warn\" id=\"fitIncomplete\"><p>Not yet complete — sign these before you can mark the event complete:</p><ul>"
      + unsigned.map(function (r) { return "<li>" + esc(reportLabel(r)) + (r.result ? " · " + esc(r.result) : "") + "</li>"; }).join("")
      + "</ul></div>";
  }

  function blankReport(ev) {
    return {
      id: uid("fr"),
      eventId: ev.id,
      projectId: ev.projectId,
      eventCode: ev.code,
      idNumber: "", lastName: "", firstName: "", company: "", location: "",
      testDateRaw: "", testDateDisplay: "", testTime: "", dueDateRaw: "", dueDateDisplay: "",
      dateFlag: "",
      portaCountSn: "", n95Companion: "", respirator: "", manufacturer: "", model: "",
      respiratorStyle: "", respiratorSize: "", protocol: "", passLevel: "", approval: "", efficiency: "",
      exercises: [], overallFf: "", overallPass: null, result: "", operator: "", operatorName: "", note: "",
      exerciseFails: [],
      flags: [], missing: [], low: [],
      photo: "", photoDataUrl: "",
      sigTech: "", sigClient: "", signedAt: "", techSignOff: null,
      pdfName: "", ocrStatus: "", ocrMessage: "",
      audit: [],
      updatedAt: new Date().toISOString()
    };
  }

  /* v48.19c: mode "replace" (default) = the photo reader's non-blank values win and a blank read never blanks a value already on the report
     (a retake that misses a field keeps what was there); mode "fill" = only blank fields are filled (the tech typed while the photo was being read). */
  function applyParsed(rep, parsed, mode) {
    const before = {};
    ["idNumber", "lastName", "firstName", "company", "location", "testDateRaw", "testDateDisplay", "testTime", "dueDateRaw", "dueDateDisplay", "portaCountSn", "n95Companion", "respirator", "manufacturer", "model", "respiratorStyle", "respiratorSize", "protocol", "passLevel", "approval", "efficiency", "overallFf", "result", "operator", "operatorName", "note"].forEach(function (k) { before[k] = rep[k]; });
    const hadEx = (rep.exercises || []).filter(function (x) { return x && (trim(x.exercise) || trim(x.fitFactorRaw)); });
    applyParsedRaw(rep, parsed);
    Object.keys(before).forEach(function (k) {
      const old = before[k];
      if (!trim(old)) return;
      if (mode === "fill" || !trim(rep[k])) rep[k] = old;
    });
    if (hadEx.length && (mode === "fill" || !(rep.exercises || []).length)) rep.exercises = hadEx;
    rep.overallPass = rep.result === "PASS" ? true : rep.result === "FAIL" ? false : rep.overallPass;
    if (trim(before.testDateRaw) && (mode === "fill" || !trim(rep.testDateRaw))) { rep.testDate = parseTsiDate(rep.testDateRaw); }
    rep.missing = missingFields(rep).map(function (m) { return m.label; });
    return rep;
  }
  function applyParsedRaw(rep, parsed) {
    const f = (parsed && parsed.fields) || {};
    rep.idNumber = f.idNumber || "";
    rep.lastName = f.lastName || "";
    rep.firstName = f.firstName || "";
    rep.company = f.company || "";
    rep.location = f.location || "";
    rep.testDateRaw = (f.testDate && f.testDate.raw) || f.testDateRaw || "";
    rep.testDateDisplay = (f.testDate && f.testDate.display) || "";
    rep.testTime = f.testTime || (f.testDate && f.testDate.time) || "";
    rep.dueDateRaw = (f.dueDate && f.dueDate.raw) || f.dueDateRaw || "";
    rep.dueDateDisplay = (f.dueDate && f.dueDate.display) || "";
    rep.dateFlag = (f.testDate && f.testDate.flag) || "";
    rep.testDate = f.testDate || parseTsiDate(rep.testDateRaw);
    rep.dueDate = f.dueDate || parseTsiDate(rep.dueDateRaw);
    rep.portaCountSn = f.portaCountSn || "";
    rep.n95Companion = f.n95Companion || "";
    rep.respirator = f.respirator || "";
    rep.manufacturer = f.manufacturer || "";
    rep.model = f.model || "";
    rep.respiratorStyle = f.respiratorStyle || "";
    rep.respiratorSize = f.respiratorSize || "";
    rep.protocol = f.protocol || "";
    rep.passLevel = f.passLevel != null ? String(f.passLevel) : (f.passLevelRaw || "");
    rep.approval = f.approval || "";
    rep.efficiency = f.efficiency || "";
    rep.exercises = f.exercises || [];
    rep.overallFf = (f.overallFf && f.overallFf.raw) || f.overallFfRaw || "";
    rep.overallPass = f.overallPass;
    rep.result = f.result || "";
    rep.operator = f.operator || "";
    rep.operatorName = f.operatorName || "";
    rep.note = f.note || "";
    rep.exerciseFails = f.exerciseFails || [];
    rep.flags = parsed.flags || [];
    rep.missing = parsed.missing || [];
    rep.low = parsed.low || [];
    rep.ocrSnap = snapOf(rep);
    return rep;
  }

  /* v48.19c: the confirm form writes back ONLY the boxes the tech changed. Every box remembers what it was drawn with (data-v0); a box still
     showing that value is left alone, so a form drawn before the photo was read (blank) can never wipe what the photo reader put on the record.
     A box the tech changed (even to blank) is written as typed. */
  function collectForm(rep) {
    const cur = {
      fitIdNumber: rep.idNumber, fitLast: rep.lastName, fitFirst: rep.firstName, fitCompany: rep.company, fitLocation: rep.location,
      fitTestDate: rep.testDateDisplay || (rep.testDate && rep.testDate.display) || "", fitTestTime: rep.testTime, fitDueDate: rep.dueDateDisplay || (rep.dueDate && rep.dueDate.display) || "",
      fitPorta: rep.portaCountSn, fitN95: rep.n95Companion, fitRespirator: rep.respirator, fitMfr: rep.manufacturer, fitModel: rep.model, fitStyle: rep.respiratorStyle,
      fitSize: rep.respiratorSize, fitProtocol: rep.protocol, fitPassLevel: rep.passLevel, fitApproval: rep.approval, fitEfficiency: rep.efficiency, fitOverallFf: rep.overallFf,
      fitResult: rep.result, fitOperator: rep.operator, fitOperatorName: rep.operatorName, fitNote: rep.note
    };
    const g = id => {
      const el = document.getElementById(id);
      if (!el) return cur[id] == null ? "" : String(cur[id]);
      if (el.dataset && el.dataset.v0 !== undefined && String(el.value) === el.dataset.v0 && cur[id] != null) return String(cur[id]);   /* untouched box: keep the record's value */
      return el.value || "";
    };
    rep.idNumber = trim(g("fitIdNumber"));
    rep.lastName = trim(g("fitLast"));
    rep.firstName = trim(g("fitFirst"));
    rep.company = trim(g("fitCompany"));
    rep.location = trim(g("fitLocation"));
    rep.testDateDisplay = trim(g("fitTestDate"));
    rep.testDateRaw = rep.testDateDisplay || rep.testDateRaw;
    rep.testDate = parseTsiDate(rep.testDateDisplay || rep.testDateRaw);
    if (rep.testDate.flag === "us" || rep.testDate.flag === "ambiguous") rep.dateFlag = rep.testDate.flag;
    else if (rep.testDate.display) { rep.testDateDisplay = rep.testDate.display; rep.dateFlag = rep.testDate.flag; }
    rep.testTime = trim(g("fitTestTime"));
    rep.dueDateDisplay = trim(g("fitDueDate"));
    rep.dueDateRaw = rep.dueDateDisplay || rep.dueDateRaw;
    rep.dueDate = parseTsiDate(rep.dueDateDisplay || rep.dueDateRaw);
    rep.portaCountSn = trim(g("fitPorta"));
    rep.n95Companion = trim(g("fitN95"));
    rep.respirator = trim(g("fitRespirator"));
    rep.manufacturer = trim(g("fitMfr"));
    rep.model = trim(g("fitModel"));
    rep.respiratorStyle = trim(g("fitStyle"));
    rep.respiratorSize = trim(g("fitSize"));
    rep.protocol = trim(g("fitProtocol"));
    rep.passLevel = trim(g("fitPassLevel"));
    rep.approval = trim(g("fitApproval"));
    rep.efficiency = trim(g("fitEfficiency"));
    rep.overallFf = trim(g("fitOverallFf"));
    rep.result = trim(g("fitResult"));
    rep.operator = trim(g("fitOperator"));
    rep.operatorName = trim(g("fitOperatorName"));
    rep.note = trim(g("fitNote"));
    if (document.getElementById("fitReason")) rep.checkReason = trim(g("fitReason"));
    if (document.getElementById("fitAck")) {
      rep.checkAck = !!document.getElementById("fitAck").checked;
      rep.checkAckKey = rep.checkAck ? (document.getElementById("fitAck").getAttribute("data-key") || "") : "";
    }
    const pl = parseFloat(rep.passLevel);
    const of = parseFf(rep.overallFf);
    if (rep.result !== "PASS" && rep.result !== "FAIL") {
      const meet = ffMeets(of, pl);
      if (meet === true) rep.result = "PASS";
      else if (meet === false) rep.result = "FAIL";
    }
    rep.overallPass = rep.result === "PASS";
    const ex = [];
    document.querySelectorAll("[data-fit-ex]").forEach(row => {
      const i = row.getAttribute("data-fit-ex");
      ex.push({
        exercise: trim((document.getElementById("fitExN" + i) || {}).value),
        duration: trim((document.getElementById("fitExD" + i) || {}).value),
        fitFactorRaw: trim((document.getElementById("fitExF" + i) || {}).value),
        pass: parseYesNo((document.getElementById("fitExP" + i) || {}).value),
        fitFactor: parseFf((document.getElementById("fitExF" + i) || {}).value)
      });
    });
    const domHasEx = ex.some(function (r) { return r.exercise || r.fitFactorRaw || r.duration || r.pass; });
    const recHasEx = (rep.exercises || []).some(function (r) { return r && (trim(r.exercise) || trim(r.fitFactorRaw)); });
    if (ex.length && (domHasEx || !recHasEx)) {   /* v48.19c: an all-blank table (drawn before the photo was read) never replaces exercises already on the record */
      const level = parseFloat(rep.passLevel);
      ex.forEach(r => { r.fail = r.pass === "no" || ffMeets(r.fitFactor, level) === false; });
      rep.exercises = ex;
      rep.exerciseFails = ex.filter(r => r.fail).map(r => r.exercise);
    }
    return rep;
  }

  function lowClass(rep, field) {
    if (missingFields(rep).some(function (m) { return m.key === field; })) return " fit-low";
    return (rep.low || []).indexOf(field) >= 0 ? " fit-low" : "";
  }

  function photoPid(rep) {
    const v = (rep && (rep.photo || rep.photoDataUrl)) || "";
    if (String(v).indexOf("envss-photo:") === 0) return String(v).slice("envss-photo:".length);
    return "";
  }
  function photoSrc(rep) {
    if (rep.photoDataUrl && String(rep.photoDataUrl).indexOf("data:") === 0) return rep.photoDataUrl;
    if (rep.photo && String(rep.photo).indexOf("data:") === 0) return rep.photo;
    return "";
  }

  function isReading(rep) { return !!rep && rep.ocrStatus === "running" && activeOcr.has(rep.id); }
  function missingHtml(rep) {
    const m = missingFields(rep);
    return "<div class=\"fit-missing\" id=\"fitMissing\"" + (m.length ? "" : " hidden") + ">"
      + (isReading(rep) ? "<p class=\"fit-warn\" id=\"fitReading\">Still reading the photo. The boxes fill in when it finishes.</p>" : "")
      + (m.length ? "<p class=\"fit-warn\">Still to fill in before this can be signed: <strong id=\"fitMissingList\">" + esc(m.map(function (x) { return x.label; }).join(", ")) + "</strong></p>" : "")
      + "</div>";
  }
  function confirmHtml(rep, ev) {
    const psrc = photoSrc(rep);
    const flags = (rep.flags || []).map(f => "<li>" + esc(f.reason) + "</li>").join("");
    const msg = (rep.ocrSource === "device" ? "<p class=\"fit-device\" id=\"fitDeviceBadge\">Read on device</p>" : "")
      + (rep.ocrMessage ? "<p class=\"help\" id=\"fitOcrMsg\">" + esc(rep.ocrMessage) + "</p>" : "");
    const fails = (rep.exerciseFails || []).length
      ? "<p class=\"fit-warn\">Exercise fail" + (rep.exerciseFails.length === 1 ? "" : "s") + ": " + esc(rep.exerciseFails.join(", ")) + "</p>"
      : "";
    const exRows = (rep.exercises && rep.exercises.length ? rep.exercises : [{ exercise: "", duration: "", fitFactorRaw: "", pass: "" }]).map((ex, i) => {
      return "<tr data-fit-ex=\"" + i + "\"><td><input id=\"fitExN" + i + "\" value=\"" + esc(ex.exercise || "") + "\"></td>"
        + "<td><input id=\"fitExD" + i + "\" value=\"" + esc(ex.duration || "") + "\"></td>"
        + "<td><input id=\"fitExF" + i + "\" value=\"" + esc(ex.fitFactorRaw || (ex.fitFactor && ex.fitFactor.raw) || "") + "\"></td>"
        + "<td><select id=\"fitExP" + i + "\"><option value=\"\"></option>"
        + "<option value=\"yes\"" + (ex.pass === "yes" ? " selected" : "") + ">Pass</option>"
        + "<option value=\"no\"" + (ex.pass === "no" ? " selected" : "") + ">Fail</option></select></td></tr>";
    }).join("");
    const inp = (id, field, label, val, extra) =>
      "<label class=\"" + lowClass(rep, field) + "\">" + esc(label) + "<input id=\"" + id + "\" value=\"" + esc(val || "") + "\" data-v0=\"" + esc(val || "") + "\" " + (extra || "") + "></label>";
    return "<div class=\"wrap fit-screen\" id=\"fitConfirm\">"
      + "<button class=\"btn ghost back-ctl\" id=\"fitBackEvent\">← " + esc(ev.code) + "</button>"
      + "<h2 class=\"brand-type\" style=\"color:var(--navy)\">Confirm fit-test report</h2>"
      + personWalkHtml(2, "fix anything under “Fix before signing” in the Checks panel, then tap Continue to signature.")
      + "<p class=\"help\">Check every field against the photo before the person who was tested signs. Your ENVSS sign-off is filled in from your sign-in.</p>"
      + msg
      + missingHtml(rep)
      + (flags ? "<ul class=\"fit-flags\">" + flags + "</ul>" : "")
      + fails
      + checksPanelHtml(rep, ev)
      + protocolNote(rep)
      + "<div class=\"fit-grid\">"
      + "<div class=\"fit-photo-col\"><div class=\"card\">"
      + (psrc ? "<img id=\"fitPhotoImg\" alt=\"Fit-test report photo\" src=\"" + psrc + "\">" : (photoPid(rep) && root.envssPhotos && root.envssPhotos.imgTag ? root.envssPhotos.imgTag(photoPid(rep), "Fit-test report photo").replace("<img ", "<img id=\"fitPhotoImg\" style=\"width:100%;max-height:70vh;object-fit:contain\" ") : "<p class=\"help\">No photo attached.</p>"))
      + "<div class=\"row\" style=\"margin-top:8px\"><button type=\"button\" class=\"btn mid\" id=\"fitRetake\">Retake photo</button>"
      + "<input id=\"fitPhotoInput\" type=\"file\" accept=\"image/*\" capture=\"environment\" hidden></div>"
      + "</div></div>"
      + "<div class=\"fit-fields card\">"
      + inp("fitIdNumber", "idNumber", "ID number", rep.idNumber)
      + inp("fitLast", "lastName", "Last name", rep.lastName)
      + inp("fitFirst", "firstName", "First name", rep.firstName)
      + inp("fitCompany", "company", "Company", rep.company)
      + inp("fitLocation", "location", "Location", rep.location)
      + inp("fitTestDate", "testDate", "Test date (DD/MM/YYYY)", rep.testDateDisplay || (rep.testDate && rep.testDate.display) || "")
      + inp("fitTestTime", "testTime", "Test time", rep.testTime)
      + inp("fitDueDate", "dueDate", "Due date (DD/MM/YYYY)", rep.dueDateDisplay || (rep.dueDate && rep.dueDate.display) || "")
      + inp("fitPorta", "portaCountSn", "PortaCount S/N", rep.portaCountSn)
      + inp("fitN95", "n95Companion", "N95-Companion", rep.n95Companion)
      + "<label class=\"" + lowClass(rep, "respirator") + "\">Respirator<textarea id=\"fitRespirator\" rows=\"2\" data-v0=\"" + esc(rep.respirator || "") + "\">" + esc(rep.respirator || "") + "</textarea></label>"
      + inp("fitMfr", "manufacturer", "Manufacturer", rep.manufacturer)
      + inp("fitModel", "model", "Model", rep.model)
      + "<label>Respirator style<textarea id=\"fitStyle\" rows=\"2\" data-v0=\"" + esc(rep.respiratorStyle || "") + "\">" + esc(rep.respiratorStyle || "") + "</textarea></label>"
      + inp("fitSize", "respiratorSize", "Respirator size", rep.respiratorSize)
      + inp("fitProtocol", "protocol", "Protocol", rep.protocol)
      + inp("fitPassLevel", "passLevel", "Pass level", rep.passLevel)
      + inp("fitApproval", "approval", "Approval", rep.approval)
      + inp("fitEfficiency", "efficiency", "Efficiency &lt;99%", rep.efficiency)
      + inp("fitOverallFf", "overallFf", "Overall fit factor", rep.overallFf)
      + "<label class=\"" + lowClass(rep, "result") + "\">Overall result<select id=\"fitResult\" data-v0=\"" + esc(rep.result || "") + "\">"
      + "<option value=\"\"></option><option value=\"PASS\"" + (rep.result === "PASS" ? " selected" : "") + ">PASS</option>"
      + "<option value=\"FAIL\"" + (rep.result === "FAIL" ? " selected" : "") + ">FAIL</option></select></label>"
      + inp("fitOperator", "operator", "Fit-test operator", rep.operator)
      + inp("fitOperatorName", "operatorName", "Name on report", rep.operatorName)
      + "<label>Note<textarea id=\"fitNote\" rows=\"2\" data-v0=\"" + esc(rep.note || "") + "\">" + esc(rep.note || "") + "</textarea></label>"
      + "<h3 class=\"brand-type\" style=\"margin-top:12px\">Exercises</h3>"
      + "<div class=\"fit-ex-wrap\"><table class=\"fit-ex\"><thead><tr><th>Exercise</th><th>Duration</th><th>Fit factor</th><th>Pass</th></tr></thead><tbody>"
      + exRows + "</tbody></table></div>"
      + "<button type=\"button\" class=\"btn ghost\" id=\"fitAddEx\">Add exercise</button>"
      + "</div></div>"
      + "<div class=\"footer-actions\">"
      + (isReportSigned(rep) ? "" : "<button type=\"button\" class=\"btn danger\" id=\"fitDeleteReport\">Delete report</button>")   /* v48.20 (John t880u): unsigned only */
      + "<button type=\"button\" class=\"btn mid\" id=\"fitSaveDraft\">Save without signing</button>"
      + "<button type=\"button\" class=\"btn orange\" id=\"fitToSign\"" + (isReading(rep) ? " disabled" : "") + ">" + (isReading(rep) ? "Reading the photo…" : "Continue to signature") + "</button>"
      + "</div></div>";
  }

  function signHtml(rep, ev) {
    const existing = rep && rep.techSignOff && (rep.techSignOff.name || rep.techSignOff.email) ? rep.techSignOff : null;
    const off = existing || makeTechSignOff(rep && rep.signedAt);
    const who = techDisplayName(off);
    const email = trim(off.email || "");
    const recorded = existing && (rep.signedAt || off.signedAt);
    let preview;
    if (who) {
      preview = "<p class=\"fit-esign-name\">" + esc(who) + "</p>"
        + (email && who !== email ? "<p class=\"help\">" + esc(email) + "</p>" : "")
        + (recorded
          ? "<p class=\"help\">" + esc(techSignOffLine(off)) + "</p>"
          : "<p class=\"help\">This is filled in from your ENVSS sign-in. The date and time (AWST) are recorded when you save the signed PDF.</p>");
    } else {
      preview = "<p class=\"help fit-warn\">No signed-in name or email was found on this device. You can still collect the individual’s signature; the technician line will show as Unknown.</p>";
    }
    return "<div class=\"wrap fit-screen\" id=\"fitSign\">"
      + "<button class=\"btn ghost back-ctl\" id=\"fitBackConfirm\">← Back to details</button>"
      + "<h2 class=\"brand-type\" style=\"color:var(--navy)\">Sign fit-test report</h2>"
      + "<p class=\"help\">" + esc([rep.lastName, rep.firstName].filter(Boolean).join(", ") || "Unnamed") + " · " + esc(rep.model || rep.respirator || "") + " · " + esc(rep.result || "result not set") + "</p>"
      + personWalkHtml(3, "after Save signed PDF, add the next person, or mark the event complete (step 4) once everyone has signed.")
      + "<p class=\"help\">Your ENVSS sign-off is filled in from your sign-in. Hand the phone to the person who was tested so they can sign.</p>"
      + "<div class=\"card\" id=\"fitTechSignOff\"><label>ENVSS technician</label>" + preview + "</div>"
      + "<div class=\"card\"><label>Person tested</label><canvas id=\"fitSigClient\" class=\"fit-sig\" width=\"700\" height=\"220\"></canvas>"
      + "<button type=\"button\" class=\"btn ghost\" id=\"fitClearClient\">Clear</button></div>"
      + "<div class=\"footer-actions\"><button type=\"button\" class=\"btn orange\" id=\"fitMakePdf\">Save signed PDF</button></div>"
      + (missingFields(rep).length ? "<p class=\"fit-warn\" id=\"fitSignMissing\">Not complete: " + esc(missingFields(rep).map(function (x) { return x.label; }).join(", ")) + ". Go back to details and fill these in before saving the signed PDF.</p>" : "")
      + "</div>";
  }

  function eventFitHtml(ev) {
    const p = root.project && root.project(ev.projectId);
    const reps = reportsOf(ev.id);
    const rows = reps.length ? reps.map(r => {
      const signed = isReportSigned(r);
      const empty = isEmptyReport(r), gaps = missingFields(r);
      const who = [r.lastName, r.firstName].filter(Boolean).join(", ") || (empty ? "Empty report (not counted)" : "Details not filled in");
      const res = r.result ? "<strong>" + esc(r.result) + "</strong>" : "No result yet";
      const fail = (r.exerciseFails || []).length ? " · exercise fail: " + esc(r.exerciseFails.join(", ")) : "";
      return "<div class=\"train\" data-fit-open=\"" + esc(r.id) + "\">"
        + "<div class=\"pouch\">" + (signed && !gaps.length ? "✓" : "…") + "</div>"
        + "<div><div class=\"row-title\">" + esc(who) + " · " + esc(r.model || r.respirator || "Respirator not set") + "</div>"
        + "<div class=\"muted\">" + res + fail + (signed ? " · signed" : " · not signed") + (!empty && gaps.length ? " · <span class=\"fit-warn\">still to fill in: " + esc(gaps.map(x => x.label).join(", ")) + "</span>" : "") + (flaggedToOffice(r) ? " · ⚑ flagged to the office" : "") + (r.ocrSource === "device" ? " · read on device" + (r.ocrPendingVision ? " (Vision re-read when online)" : "") : "") + (r.pdfName ? " · " + esc(r.pdfName) : "") + "</div></div>"
        + "<span class=\"badge " + (signed && !gaps.length ? "s-ok" : "s-needs") + "\">" + (signed ? (gaps.length ? "Signed, incomplete" : "Signed") : "In progress") + "</span></div>";
    }).join("") : "<div class=\"empty\">No fit-test reports yet. Add one from a PortaCount report photo, or enter the details by hand.</div>";
    const st = stageOf(ev);
    return "<div class=\"wrap\" id=\"fitEvent\">"
      + "<button class=\"btn ghost back-ctl\" onclick=\"openProject('" + ev.projectId + "')\">← Project events</button>"
      + "<div class=\"row\" style=\"margin-top:10px\"><div class=\"grow\">"
      + "<div class=\"muted\" onclick=\"openEditEvent('" + ev.id + "')\" style=\"cursor:pointer\">" + esc(p ? p.number + " · " + (p.name || "") : "") + " · tap to edit event</div>"
      + "<h2 class=\"brand-type\" style=\"margin:4px 0;color:var(--navy)\">" + esc(ev.code) + "</h2>"
      + "<div class=\"muted\">" + esc((root.eventTypeLabel && root.eventTypeLabel(ev)) || "Respirator fit testing") + (ev.date ? " · " + esc(ev.date) : "") + "</div>"
      + "</div>" + (root.eventBadge ? root.eventBadge(ev) : "") + "</div>"
      + walkHtml(ev)
      + instrumentHtml(ev)
      + dailyCardHtml(ev)
      + "<h3 class=\"brand-type\" id=\"fitStep3\" style=\"margin:14px 0 2px\">Step 3 · Fit test each person</h3>"
      + "<p class=\"help\">For each person: photograph the printout (or enter it manually), check the fields and the Checks panel, then the person signs. Protocol: " + esc(CITE.ffr) + " or " + esc(CITE.elast) + ".</p>"
      + helpLinksHtml("person")
      + "<div class=\"fit-actions\" id=\"fitEventActions\">"
      + "<div class=\"fit-action\"><button type=\"button\" class=\"btn mid\" id=\"fitAddReport\">Add individual report</button>"
      + "<p class=\"help fit-action-help\">Photograph the PortaCount printout. The app reads the fields, then you check them and the person who was tested signs.</p></div>"
      + "<input id=\"fitNewPhoto\" type=\"file\" accept=\"image/*\" capture=\"environment\" hidden>"
      + "<div class=\"fit-action\"><button type=\"button\" class=\"btn mid\" id=\"fitAddManual\">Enter manually</button>"
      + "<p class=\"help fit-action-help\" id=\"fitManualHelp\">Opens a blank form and does not read a photo. Use it when the printout will not photograph clearly, the PortaCount printer failed, or you would rather type than wait for a signal. You can attach a photo afterwards with Retake photo. Then the person who was tested signs. Photographing the printout is still the usual way, because the app fills the fields from it.</p></div>"
      + (reps.some(r => r.signedAt || r.pdfBlob || r.pdfName) ? "<div class=\"fit-action\"><button type=\"button\" class=\"btn mid\" id=\"fitZip\">Download all (zip)</button>"
        + "<p class=\"help fit-action-help\">Save a zip of every signed report PDF from this event.</p></div>" : "")
      + "</div>"
      + incompleteHtml(reps)
      + (reps.some(flaggedToOffice) ? "<p class=\"fit-chk fit-chk-warn\" id=\"fitFlagged\">⚑ " + reps.filter(flaggedToOffice).length + " report" + (reps.filter(flaggedToOffice).length === 1 ? "" : "s") + " flagged to the office (warnings you acknowledged, changed values with a reason, or a FAIL).</p>" : "")
      + rows
      + "<h3 class=\"brand-type\" id=\"fitStep4\" style=\"margin:14px 0 2px\">Step 4 · Complete the event</h3>"
      + (function () {
        const done = !!ev.uploadReady;
        const label = (root.eventCompletedButtonLabel ? root.eventCompletedButtonLabel(ev) : (done ? "Event completed" : "Mark event complete"));
        const help = done ? "This event is already marked complete. There is no laboratory chain of custody for fit testing." : "Once all fit tests are done and every report is signed. There is no laboratory chain of custody for fit testing.";
        return "<div class=\"fit-actions\"><div class=\"fit-action\"><button type=\"button\" class=\"btn green\" id=\"fitMarkComplete\"" + (done ? " disabled aria-disabled=\"true\"" : "") + ">" + esc(label) + "</button>"
          + "<p class=\"help fit-action-help\">" + help + "</p></div></div>";
      })()
      + "<p class=\"help\" id=\"fitHowTo\"><a href=\"help/fit-test.html\" target=\"_blank\" rel=\"noopener\">How to record a fit test (video and step-by-step guide)</a></p>"
      + "<p class=\"help\">ENVSS Field v" + (root.APP_VERSION || VERSION) + " · Status follows signed reports, not samples. There is no laboratory COC for fit testing.</p>"
      + "</div>";
  }

  function bindFitInstrument(ev) {
    if (!document.getElementById("fitInstSel") && !document.getElementById("fitDaily")) return;
    const sel = document.getElementById("fitInstSel");
    if (sel) {
      loadPortaList();
      sel.onchange = function () {
        const v = sel.value, before = ev.fitInstrument ? instLabel(ev.fitInstrument) : "none";
        if (!v) ev.fitInstrument = null;
        else if (v === "__other") ev.fitInstrument = { id: "typed", source: "typed", make: "TSI", model: "", serial: "", lastCal: "", due: "" };
        else { const it = portaList().find(function (i) { return i.id === v; }); ev.fitInstrument = it ? Object.assign({}, it, { pickedAt: new Date().toISOString() }) : null; }
        ev.updatedAt = new Date().toISOString();
        evLog(ev, "PortaCount selected", before + " → " + (ev.fitInstrument ? instLabel(ev.fitInstrument) : "none"));
        save();
        root.render();
      };
      const typedField = function (id, key, clean) {
        const el = document.getElementById(id);
        if (!el) return;
        el.onchange = function () {
          if (!ev.fitInstrument) return;
          ev.fitInstrument[key] = clean ? clean(el.value) : trim(el.value);
          ev.updatedAt = new Date().toISOString();
          saveQuiet();
          const st = instStatus(ev.fitInstrument, ev);
          const stEl = document.getElementById("fitInstStatus"), lnEl = document.getElementById("fitInstLine");
          if (stEl) { stEl.textContent = ev.fitInstrument.serial ? st.text : "No PortaCount picked yet. Reports cannot be signed until you pick one."; stEl.className = "fit-chk " + (ev.fitInstrument.serial ? st.cls : "fit-chk-block"); }
          if (lnEl) lnEl.textContent = ev.fitInstrument.serial ? instLine(ev.fitInstrument) : "";
          const wk = document.getElementById("fitWalk");
          if (wk) wk.outerHTML = walkHtml(ev);
        };
      };
      typedField("fitInstModel", "model");
      typedField("fitInstSerial", "serial", cleanSerial);
      typedField("fitInstCal", "lastCal");
      typedField("fitInstDue", "due");
    }
    const open = document.getElementById("fitDailyOpen");
    if (open) open.onclick = function () {
      if (!ev.fitInstrument || !ev.fitInstrument.serial) { alert("Pick the PortaCount above first."); return; }
      view.fitDailyDraft = newDailyDraft(ev);
      view.fitScreen = "daily";
      root.render();
    };
    const d = view.fitDailyDraft;
    const back = document.getElementById("fitDailyBack");
    if (back) back.onclick = function () {
      if (d && root.envssPhotos && root.envssPhotos.discard) Object.keys(d.photoRefs || {}).forEach(function (pid) { try { root.envssPhotos.discard(pid); } catch (e) {} });
      view.fitDailyDraft = null; view.fitScreen = ""; root.render();
    };
    const btn = document.getElementById("fitDailyPhotoBtn"), inp = document.getElementById("fitDailyPhotoInput");
    if (btn && inp && d) {
      btn.onclick = function () { inp.click(); };
      inp.onchange = async function () {
        const f = inp.files && inp.files[0];
        inp.value = "";
        if (!f) return;
        collectDaily(d);
        const small = await downscaleBlob(f, 1600, 0.72);
        const oldPid = photoPidOf(d);
        if (oldPid && root.envssPhotos && root.envssPhotos.discard) { try { root.envssPhotos.discard(oldPid); } catch (e) {} delete d.photoRefs[oldPid]; }
        d.photo = ""; delete d.photoInline;
        try {
          if (root.envssPhotos && root.envssPhotos.attach) {
            const ref = await root.envssPhotos.attach(small, d, "fitDaily");
            if (ref && String(ref).indexOf("data:") === 0) d.photoInline = ref; else d.photo = ref;
          } else d.photoInline = await blobToDataUrl(small);
        } catch (e) { try { d.photoInline = await blobToDataUrl(small); } catch (e2) {} }
        root.render();
      };
    }
    const save1 = document.getElementById("fitDailySave");
    if (save1 && d) save1.onclick = function () {
      collectDaily(d);
      const rec = saveDaily(ev, d);
      if (!rec) return;
      view.fitDailyDraft = null; view.fitScreen = "";
      root.render();
      if (rec.result !== "pass") alert("Daily check FAILED. Do not use this PortaCount for fit testing until it passes. Fix it (clean or replace the HEPA filter, check the sample tube), then record a new daily check.");
    };
  }

  function wirePad(canvas, existing) {
    const ctx = canvas.getContext("2d");
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 700, h = canvas.clientHeight || 180;
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    if (existing) {
      const img = new Image();
      img.onload = () => { ctx.drawImage(img, 0, 0, w, h); };
      img.src = existing;
    }
    let drawing = false, dirty = !!existing;
    function pos(ev) {
      const r = canvas.getBoundingClientRect();
      const t = ev.touches ? ev.touches[0] : ev;
      return { x: (t.clientX - r.left) * (w / r.width), y: (t.clientY - r.top) * (h / r.height) };
    }
    function start(ev) { ev.preventDefault(); drawing = true; dirty = true; const p = pos(ev); ctx.beginPath(); ctx.moveTo(p.x, p.y); }
    function move(ev) { if (!drawing) return; ev.preventDefault(); const p = pos(ev); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    function end(ev) { if (!drawing) return; ev.preventDefault(); drawing = false; }
    canvas.addEventListener("pointerdown", start);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointerleave", end);
    canvas.addEventListener("mousedown", start);
    canvas.addEventListener("mousemove", move);
    canvas.addEventListener("mouseup", end);
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    canvas.addEventListener("touchend", end);
    return {
      clear: () => { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); dirty = false; },
      isDirty: () => dirty,
      toDataURL: () => canvas.toDataURL("image/png")
    };
  }

  function loadScript(src) {
    return new Promise(function (res, rej) {
      const ready = () => (src.indexOf("pdf-lib") >= 0 && (root.PDFLib || (typeof PDFLib !== "undefined" && PDFLib)))
        || (src.indexOf("jszip") >= 0 && (root.JSZip || (typeof JSZip !== "undefined" && JSZip)));
      if (ready()) return res();
      const existing = [...document.getElementsByTagName("script")].find(s => s.src === src || s.getAttribute("src") === src);
      if (existing && ready()) return res();
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => ready() || src ? res() : rej(new Error("Library loaded but the global was missing: " + src));
      s.onerror = () => rej(new Error("Could not load " + src));
      document.head.appendChild(s);
    });
  }

  function downscaleBlob(file, maxEdge, quality) {
    return new Promise(function (res, rej) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, (maxEdge || 1600) / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => res(b || file), "image/jpeg", quality == null ? 0.72 : quality);
      };
      img.onerror = () => { URL.revokeObjectURL(url); res(file); };
      img.src = url;
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  }
  function dataUrlToBase64(dataUrl) { return String(dataUrl || "").replace(/^data:[^;]+;base64,/, ""); }

  /* ---------- OCR: Google Vision first, on-device fallback (v48.13) ---------- */
  function isOffline() { return typeof navigator !== "undefined" && navigator.onLine === false; }
  function visionPost(cfg, blob) {
    return blobToDataUrl(blob).then(function (dataUrl) {
      const headers = (root.sbHeaders && root.sbHeaders()) || {};
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctl ? setTimeout(function () { ctl.abort(); }, 60000) : null;
      return fetch(cfg.supabaseUrl + "/functions/v1/" + OCR_FN, {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, headers),
        body: JSON.stringify({ image: dataUrlToBase64(dataUrl), mime: "image/jpeg" }),
        signal: ctl ? ctl.signal : undefined
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (j) { return { res: res, j: j }; });
      }).finally(function () { if (timer) clearTimeout(timer); });
    });
  }
  /* A gateway error is treated like no signal: the photo can still be read on the device. */
  function visionUnreachable(out) {
    const st = out && out.res ? out.res.status : 0;
    if (out && out.j && out.j.error === "OCR_NOT_CONFIGURED") return false;
    return st === 0 || st === 502 || st === 503 || st === 504;
  }
  function applyVision(rep, j) {
    const parsed = parseReport(j.text || "", { pages: j.pages, annotations: j.annotations, confidence: null });
    applyParsed(rep, parsed, rep.fieldsEdited ? "fill" : "replace");
    rep.ocrText = j.text || "";
    if (parsed.ocrWords && parsed.ocrWords.length) rep.ocrWords = parsed.ocrWords;
    rep.ocrStatus = "ok";
    rep.ocrSource = "vision";
    rep.ocrPendingVision = false;
    return parsed;
  }

  /* v48.19c: the result of a read always lands on the report that is in db.fitReports NOW (looked up by id after every await), never on a
     stale copy the closure was holding (a sync pull can swap the object while Vision is answering), and it is stamped changed so it is sent. */
  function liveOf(rep) { return reportById(rep.id) || rep; }
  function stamped(rep) { if (typeof root.touch === "function") root.touch(rep); return rep; }
  async function runOcr(rep, file) {
    activeOcr.add(rep.id);
    try { await runOcrInner(rep, file); }
    finally {
      activeOcr.delete(rep.id);
      const live = liveOf(rep);
      if (live.ocrStatus === "running") { live.ocrStatus = "failed"; live.ocrMessage = "The photo could not be read. Fill in the boxes, or retake the photo."; }
      stamped(live);
    }
  }
  async function runOcrInner(rep, file) {
    let live = liveOf(rep);
    live.ocrStatus = "running";
    live.ocrMessage = "Reading the photo…";
    live.fieldsEdited = false;
    let small = file;
    try { small = await downscaleBlob(file, 1600, 0.72); } catch (e) { small = file; }
    if (isOffline()) { await runDeviceOcr(rep, file, small, "offline"); return; }
    const cfg = root.sbCfg && root.sbCfg();
    if (!cfg || !cfg.supabaseUrl) {
      live = liveOf(rep);
      live.ocrStatus = "unavailable";
      live.ocrMessage = "OCR not set up yet, enter manually";
      return;
    }
    let out;
    try {
      out = await visionPost(cfg, small);
    } catch (e) {
      /* fetch threw: no signal, DNS, captive portal, or timed out */
      await runDeviceOcr(rep, file, small, "network");
      return;
    }
    const res = out.res, j = out.j;
    live = liveOf(rep);
    if (res.status === 503 && j.error === "OCR_NOT_CONFIGURED") {
      live.ocrStatus = "not_configured";
      live.ocrMessage = "OCR not set up yet, enter manually";
      return;
    }
    if (visionUnreachable(out)) { await runDeviceOcr(rep, file, small, "network"); return; }
    if (!res.ok) {
      live.ocrStatus = "failed";
      live.ocrMessage = j.message || "Could not read the photo. Enter the details manually, or retake it.";
      return;
    }
    const parsed = applyVision(live, j);
    await dropPending(live.id);
    live = liveOf(rep);
    const still = missingFields(live);
    live.ocrMessage = still.length || parsed.flags.length
      ? "Check the highlighted fields against the photo." + (still.length ? " The photo did not give: " + still.map(function (x) { return x.label; }).join(", ") + "." : "")
      : "Fields were filled from the photo. Please check them before signing.";
  }

  /* --- on-device reader: Tesseract.js, lazy-loaded, kept in Cache Storage so it works with no signal --- */
  function hasCaches() { return typeof caches !== "undefined" && caches && typeof caches.open === "function"; }
  async function ocrCached(url) {
    if (hasCaches()) {
      try { const c = await caches.open(TESS.cache); const hit = await c.match(url); if (hit) return hit; } catch (e) { /* fall through */ }
    }
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!res.ok) throw new Error("download " + res.status);
    if (hasCaches()) { try { const c = await caches.open(TESS.cache); await c.put(url, res.clone()); } catch (e) { /* quota: still usable this time */ } }
    return res;
  }
  function simdOk() {
    try { return typeof WebAssembly !== "undefined" && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); }
    catch (e) { return false; }
  }
  function deviceAssets() { return [TESS.lib, TESS.worker, simdOk() ? TESS.coreSimd : TESS.core, TESS.lang]; }
  async function deviceOcrReady() {
    if (!hasCaches()) return false;
    try {
      const c = await caches.open(TESS.cache);
      for (const u of deviceAssets()) { if (!(await c.match(u))) return false; }
      return true;
    } catch (e) { return false; }
  }
  let warming = null;
  /* Download the on-device reader once (about 7 MB) so a later photo can be read with no signal. Runs in the
     background after the app is idle; never on first paint, never on Data Saver. */
  function warmDeviceOcr(force) {
    if (warming) return warming;
    if (!force) {
      if (isOffline()) return Promise.resolve(false);
      const cn = typeof navigator !== "undefined" && navigator.connection;
      if (cn && cn.saveData) return Promise.resolve(false);
    }
    warming = (async function () {
      try {
        for (const u of deviceAssets()) {
          const r = await ocrCached(u);
          if (r && r.body && typeof r.body.cancel === "function" && !r.bodyUsed) { try { await r.body.cancel(); } catch (e) {} }
        }
        return true;
      } catch (e) {
        console.warn("[ENVSS] on-device OCR download", e);
        return false;
      } finally { warming = null; }
    })();
    return warming;
  }
  let tessLoading = null;
  function loadTesseract() {
    if (root.Tesseract && root.Tesseract.createWorker) return Promise.resolve(root.Tesseract);
    if (!tessLoading) {
      tessLoading = (async function () {
        const txt = await (await ocrCached(TESS.lib)).text();
        const url = URL.createObjectURL(new Blob([txt], { type: "text/javascript" }));
        try {
          await new Promise(function (res, rej) {
            const sc = document.createElement("script");
            sc.src = url; sc.onload = res; sc.onerror = function () { rej(new Error("could not start the reader")); };
            document.head.appendChild(sc);
          });
        } finally { URL.revokeObjectURL(url); }
        if (!root.Tesseract || !root.Tesseract.createWorker) throw new Error("reader library missing");
        return root.Tesseract;
      })().catch(function (e) { tessLoading = null; throw e; });
    }
    return tessLoading;
  }
  /* One worker script = fetch shim (serves the language file from our cache) + Tesseract core + Tesseract worker,
     so nothing inside the worker needs the network or the service worker. */
  async function deviceWorkerUrl() {
    const parts = await Promise.all([ocrCached(simdOk() ? TESS.coreSimd : TESS.core).then(r => r.text()), ocrCached(TESS.worker).then(r => r.text())]);
    const shim = "(function(){var C=" + JSON.stringify(TESS.cache) + ",F=self.fetch.bind(self);"
      + "self.fetch=function(u,o){var k=typeof u==='string'?u:(u&&u.url)||'';"
      /* Only http(s) URLs go through the cache: Cache.match() on the core's data: URI (the embedded wasm) can return an
         unrelated entry, which then fails to compile. data:/blob: always go straight to the real fetch. */
      + "if(!/^https?:/i.test(k)||!self.caches)return F(u,o);"
      + "var hitP=caches.open(C).then(function(c){return c.match(k);}).catch(function(){return null;});"
      + "return hitP.then(function(hit){if(hit&&hit.url&&hit.url!==k)hit=null;if(hit)return hit;return F(u,o).then(function(r){if(r&&r.ok){var cl=r.clone();caches.open(C).then(function(c){return c.put(k,cl);}).catch(function(){});}return r;});});};})();\n";
    return URL.createObjectURL(new Blob([shim, parts[0], "\n;\n", parts[1]], { type: "text/javascript" }));
  }
  function imageDims(blob) {
    return new Promise(function (res) {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height }); };
      img.onerror = function () { URL.revokeObjectURL(url); res({ w: 0, h: 0 }); };
      img.src = url;
    });
  }
  function withTimeout(p, ms, label) {
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error(label || "timed out")); }, ms); })]);
  }
  /* Returns { text, words: [{t,x0,y0,x1,y1,c}], pageW, pageH } in the same shape the TSI box parser reads. */
  async function deviceRead(file) {
    const T = await loadTesseract();
    const img = await downscaleBlob(file, TESS.edge, 0.9);
    const dims = await imageDims(img);
    const wurl = await deviceWorkerUrl();
    let worker = null, failed = null, gaveUp = false;
    /* A crash inside the worker (e.g. wasm abort) never settles Tesseract's promises, so every step races an error/timeout. */
    const crash = new Promise(function (_, rej) { failed = rej; });
    crash.catch(function () {});
    try {
      const made = T.createWorker("eng", 1, {
        workerPath: wurl, workerBlobURL: false, corePath: simdOk() ? TESS.coreSimd : TESS.core,
        langPath: TESS.langDir, gzip: true, cacheMethod: "none",
        errorHandler: function (e) { failed(e instanceof Error ? e : new Error(String(e && e.message || e || "reader error"))); }
      });
      made.then(function (w) { if (gaveUp) { try { w.terminate(); } catch (e) {} } }, function () {});
      try { worker = await Promise.race([withTimeout(made, 90000, "the on-device reader did not start"), crash]); }
      catch (e) { gaveUp = true; throw e; }
      await Promise.race([withTimeout(worker.setParameters({ tessedit_pageseg_mode: TESS.psm }), 30000, "reader setup timed out"), crash]);
      const r = await Promise.race([withTimeout(worker.recognize(img, {}, { text: true, blocks: true }), 240000, "reading took too long"), crash]);
      const words = [];
      ((r.data && r.data.blocks) || []).forEach(function (b) {
        (b.paragraphs || []).forEach(function (p) {
          (p.lines || []).forEach(function (l) {
            (l.words || []).forEach(function (wd) {
              if (wd && wd.text && wd.bbox) words.push({ t: wd.text, x0: wd.bbox.x0, y0: wd.bbox.y0, x1: wd.bbox.x1, y1: wd.bbox.y1, c: Math.round(wd.confidence || 0) });
            });
          });
        });
      });
      return { text: (r.data && r.data.text) || "", words: words, pageW: dims.w, pageH: dims.h };
    } finally {
      try { if (worker) await worker.terminate(); } catch (e) {}
      URL.revokeObjectURL(wurl);
    }
  }

  /* v48.23: the same on-device reader for the noise SLM photo reader (noise.js). One worker, several passes
     [{ edge, psm }] (a B&K LCD reads best downscaled to about 900 px, block mode 6); stops early when done(words) says so.
     Returns [{ edge, psm, words, text }]. Fit-test reading (deviceRead) is unchanged. */
  /* v48.23: decoded photos are kept while a read runs, so per-row crops do not decode a 12 MP photo again */
  const decoded = new WeakMap();
  function decodeImage(file) {
    if (decoded.has(file)) return decoded.get(file);
    const p = new Promise(function (res, rej) {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("photo could not be opened")); };
      img.src = url;
    });
    decoded.set(file, p); return p;
  }
  /* crop (fractions of the photo), scale so the crop is about `height` px tall, grey, optional threshold ("otsu" or 0-255) */
  async function prepCrop(file, ps) {
    const img = await decodeImage(file);
    const W = img.naturalWidth, H = img.naturalHeight, cr = ps.crop;
    const sx = Math.max(0, Math.round(cr.x * W)), sy = Math.max(0, Math.round(cr.y * H));
    const sw = Math.max(1, Math.min(W - sx, Math.round(cr.w * W))), sh = Math.max(1, Math.min(H - sy, Math.round(cr.h * H)));
    /* soften first: shrink in halves to about `soft` px tall so the LCD dot grid averages out, then enlarge */
    let src = img, bx = sx, by = sy, bw = sw, bh = sh;
    if (ps.soft && sh > ps.soft) {
      const tgt = ps.soft / sh;
      let cw = sw, ch = sh, cur = null;
      while (ch / 2 >= ps.soft) {
        const c2 = document.createElement("canvas"); c2.width = Math.max(1, Math.round(cw / 2)); c2.height = Math.max(1, Math.round(ch / 2));
        const x2 = c2.getContext("2d"); x2.imageSmoothingEnabled = true; x2.imageSmoothingQuality = "high";
        if (cur) x2.drawImage(cur, 0, 0, c2.width, c2.height); else x2.drawImage(img, sx, sy, sw, sh, 0, 0, c2.width, c2.height);
        cur = c2; cw = c2.width; ch = c2.height;
      }
      const c3 = document.createElement("canvas"); c3.width = Math.max(1, Math.round(sw * tgt)); c3.height = Math.max(1, Math.round(sh * tgt));
      const x3 = c3.getContext("2d"); x3.imageSmoothingEnabled = true; x3.imageSmoothingQuality = "high";
      if (cur) x3.drawImage(cur, 0, 0, c3.width, c3.height); else x3.drawImage(img, sx, sy, sw, sh, 0, 0, c3.width, c3.height);
      src = c3; bx = 0; by = 0; bw = c3.width; bh = c3.height;
    }
    const pad = Math.round((ps.height || 64) * 0.25);
    const k = (ps.height || 64) / sh, iw = Math.max(1, Math.round(sw * k)), ih = Math.max(1, Math.round(sh * k)), tw = iw + 2 * pad, th = ih + 2 * pad;
    const c = document.createElement("canvas"); c.width = tw; c.height = th;
    const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(src, bx, by, bw, bh, pad, pad, iw, ih);
    /* pad with the crop's own edge colour (median of the border) so the threshold sees a plain background */
    { const e = x.getImageData(pad, pad, iw, ih).data, br = []; for (let i = 0; i < iw; i++) { br.push(e[i * 4 + 1]); br.push(e[((ih - 1) * iw + i) * 4 + 1]); } br.sort((p, q) => p - q); const m = br[Math.floor(br.length / 2)];
      x.fillStyle = "rgb(" + m + "," + m + "," + m + ")"; x.fillRect(0, 0, tw, pad); x.fillRect(0, th - pad, tw, pad); x.fillRect(0, 0, pad, th); x.fillRect(tw - pad, 0, pad, th); }
    const d = x.getImageData(0, 0, tw, th), px = d.data, n = tw * th, g = new Uint8Array(n), hist = new Array(256).fill(0);
    for (let i = 0; i < n; i++) { const v = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]); g[i] = v; hist[v]++; }
    let thr = null;
    if (ps.bin === "otsu") {
      let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
      let sB = 0, wB = 0, best = -1; thr = 128;
      for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) * (mB - mF); if (between > best) { best = between; thr = i; } }
      thr += ps.shift || 0;
    } else if (typeof ps.bin === "number") thr = ps.bin;
    for (let i = 0; i < n; i++) { let v = thr == null ? g[i] : (g[i] > thr ? 255 : 0); if (ps.invert) v = 255 - v; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v; px[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0);
    return { blob: await new Promise(function (r) { c.toBlob(function (b) { r(b); }, "image/png"); }), w: tw, h: th };
  }
  async function deviceReadPasses(file, passes, done) {
    const T = await loadTesseract();
    const wurl = await deviceWorkerUrl();
    let worker = null, failed = null, gaveUp = false;
    const crash = new Promise(function (_, rej) { failed = rej; });
    crash.catch(function () {});
    const out = [];
    try {
      const made = T.createWorker("eng", 1, {
        workerPath: wurl, workerBlobURL: false, corePath: simdOk() ? TESS.coreSimd : TESS.core,
        langPath: TESS.langDir, gzip: true, cacheMethod: "none",
        errorHandler: function (e) { failed(e instanceof Error ? e : new Error(String(e && e.message || e || "reader error"))); }
      });
      made.then(function (w) { if (gaveUp) { try { w.terminate(); } catch (e) {} } }, function () {});
      try { worker = await Promise.race([withTimeout(made, 90000, "the on-device reader did not start"), crash]); }
      catch (e) { gaveUp = true; throw e; }
      /* passes: a list, or a function (results so far) -> next pass or null (v48.23: per-row crops chosen after the page reads) */
      const list = typeof passes === "function" ? null : (passes || []);
      for (let i = 0; ; i++) {
        const ps = list ? list[i] : await passes(out);
        if (!ps) break;
        let img, iw = 0, ih = 0;
        if (ps.crop) { const pc = await prepCrop(ps.src || file, ps); img = pc.blob; iw = pc.w; ih = pc.h; }
        else {
          img = await downscaleBlob(ps.src || file, ps.edge || TESS.edge, 0.9);
          try { const im = await decodeImage(ps.src || file), k = Math.min(1, (ps.edge || TESS.edge) / Math.max(im.naturalWidth, im.naturalHeight)); iw = Math.round(im.naturalWidth * k); ih = Math.round(im.naturalHeight * k); } catch (e) { /* size unknown: no crops */ }
        }
        await Promise.race([withTimeout(worker.setParameters({ tessedit_pageseg_mode: String(ps.psm || "6"), tessedit_char_whitelist: ps.whitelist || "" }), 30000, "reader setup timed out"), crash]);
        const r = await Promise.race([withTimeout(worker.recognize(img, {}, { text: true, blocks: true }), 120000, "reading took too long"), crash]);
        const words = [];
        ((r.data && r.data.blocks) || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) { (l.words || []).forEach(function (wd) {
          if (wd && wd.text && wd.bbox) words.push({ t: wd.text, x0: wd.bbox.x0, y0: wd.bbox.y0, x1: wd.bbox.x1, y1: wd.bbox.y1, c: Math.round(wd.confidence || 0) });
        }); }); }); });
        out.push({ edge: ps.edge, psm: ps.psm, crop: ps.crop || null, tag: ps.tag || "", w: iw, h: ih, words: words, text: (r.data && r.data.text) || "" });
        if (done && done(out)) break;
      }
      return out;
    } finally {
      try { if (worker) await worker.terminate(); } catch (e) {}
      URL.revokeObjectURL(wurl);
    }
  }

  /* The downscaled photo is kept (Cache Storage, this device only) until Vision has re-read it or someone edits a field. */
  const PENDING_CACHE = "envss-ocr-pending-v1";
  function pendingKey(id) { return new URL("__envss_ocr_pending/" + encodeURIComponent(id), (root.location && root.location.href) || "https://field.envss.com.au/").href; }
  async function savePending(id, blob) {
    if (!hasCaches() || !blob) return false;
    try { const c = await caches.open(PENDING_CACHE); await c.put(pendingKey(id), new Response(blob, { headers: { "Content-Type": "image/jpeg" } })); return true; }
    catch (e) { return false; }
  }
  async function loadPending(id) {
    if (!hasCaches()) return null;
    try { const c = await caches.open(PENDING_CACHE); const hit = await c.match(pendingKey(id)); return hit ? await hit.blob() : null; }
    catch (e) { return null; }
  }
  async function dropPending(id) {
    if (!hasCaches()) return;
    try { const c = await caches.open(PENDING_CACHE); await c.delete(pendingKey(id)); } catch (e) {}
  }

  const DEVICE_MSG = "Read on device (no internet). Check every field against the photo. When you are back online it is re-read with Google Vision, unless you have changed a field.";
  async function runDeviceOcr(rep, file, small, why) {
    liveOf(rep).ocrMessage = "No internet. Reading the photo on this device…";
    try {
      const reader = typeof root.__envssDeviceOcr === "function" ? root.__envssDeviceOcr : deviceRead;
      const out = await reader(file);
      const parsed = parseReport(out.text || "", { ocrWords: out.words || [], pageW: out.pageW, pageH: out.pageH, source: "device" });
      rep = liveOf(rep);
      applyParsed(rep, parsed, rep.fieldsEdited ? "fill" : "replace");
      rep.ocrText = out.text || "";
      if (parsed.ocrWords && parsed.ocrWords.length) rep.ocrWords = parsed.ocrWords;
      rep.ocrStatus = "ok";
      rep.ocrSource = "device";
      rep.ocrDeviceAt = new Date().toISOString();
      rep.ocrMessage = DEVICE_MSG;
    } catch (e) {
      rep = liveOf(rep);
      console.warn("[ENVSS] on-device OCR", e);
      const ready = await deviceOcrReady();
      rep.ocrStatus = "failed";
      rep.ocrSource = "";
      rep.ocrMessage = ready
        ? "No internet, and this device could not read the photo (" + (e && e.message || e) + "). Enter the details manually; it is re-read with Google Vision when you are back online unless you change a field."
        : "No internet, and the on-device reader has not been downloaded yet (it downloads once while the app is open online). Enter the details manually; it is re-read with Google Vision when you are back online unless you change a field.";
    }
    rep = liveOf(rep);
    rep.ocrOfflineReason = why || "offline";
    rep.ocrPendingVision = await savePending(rep.id, small);
  }

  /* Someone typed in, or confirmed, the fields: never let a later Vision read overwrite them. */
  function markFieldsEdited(rep, why) {
    if (!rep || rep.fieldsEdited) return;
    rep.fieldsEdited = true;
    if (rep.ocrPendingVision) {
      rep.ocrPendingVision = false;
      dropPending(rep.id);
      const ev = root.eventById && root.eventById(rep.eventId);
      evLog(ev, "Fit-test Vision re-read cancelled", why || "fields edited");
    }
  }

  let rereading = false;
  async function rereadPending() {
    if (rereading || isOffline()) return 0;
    const cfg = root.sbCfg && root.sbCfg();
    if (!cfg || !cfg.supabaseUrl) return 0;
    rereading = true;
    let n = 0;
    try {
      const reps = ((typeof db !== "undefined" && db && db.fitReports) || []).filter(function (r) {
        return r && !r.deleted && r.ocrPendingVision && !r.fieldsEdited && !isReportSigned(r);
      });
      for (const rep of reps) {
        const blob = await loadPending(rep.id);
        if (!blob) continue; /* another device's report, or the photo was cleared */
        let out;
        try { out = await visionPost(cfg, blob); } catch (e) { break; /* still no signal */ }
        if (visionUnreachable(out)) break;
        if (!out.res.ok) continue;
        /* The tech may have started typing while Vision was reading. */
        if (rep.fieldsEdited || isReportSigned(rep) || !rep.ocrPendingVision) continue;
        const wasDevice = rep.ocrSource === "device";
        const parsed = applyVision(rep, out.j);
        rep.ocrRereadAt = new Date().toISOString();
        rep.ocrMessage = (wasDevice ? "Re-read with Google Vision now you are back online (it was read on the device). " : "Read with Google Vision now you are back online. ")
          + (parsed.missing.length || parsed.flags.length ? "Check the highlighted fields against the photo." : "Please check the fields before signing.");
        if (typeof root.touch === "function") root.touch(rep);
        await dropPending(rep.id);
        evLog(root.eventById && root.eventById(rep.eventId), "Fit-test photo re-read with Google Vision", [rep.lastName, rep.firstName].filter(Boolean).join(", "));
        n++;
      }
      if (n) {
        saveQuiet();
        if (typeof root.render === "function" && !(root.userIsTyping && root.userIsTyping())) root.render();
      }
    } finally { rereading = false; }
    return n;
  }

  async function sha256Hex(blob) {
    try {
      const buf = await (blob.arrayBuffer ? blob.arrayBuffer() : new Response(blob).arrayBuffer());
      const h = await crypto.subtle.digest("SHA-256", buf);
      return Array.prototype.map.call(new Uint8Array(h), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    } catch (e) { return ""; }
  }
  async function attachPhoto(rep, ev, file) {
    const small = await downscaleBlob(file, 1600, 0.72);
    rep.photoHash = await sha256Hex(small);
    delete rep.photoDataUrl;
    try {
      if (root.envssPhotos && root.envssPhotos.attach) {
        const host = { id: rep.id, eventId: ev.id, projectId: ev.projectId || rep.projectId, photoRefs: Object.assign({}, rep.photoRefs) };
        const ref = await root.envssPhotos.attach(small, host, "photo");
        rep.photoRefs = host.photoRefs || rep.photoRefs;
        if (ref && String(ref).indexOf("data:") === 0) {
          /* IndexedDB unavailable: keep only the already-downscaled last-resort copy. */
          rep.photoDataUrl = ref; rep.photo = "inline";
        } else {
          rep.photo = ref; delete rep.photoDataUrl;
        }
      } else {
        /* Last resort if the photo store is missing: a downscaled data URL, never the original. */
        rep.photoDataUrl = await blobToDataUrl(small);
        rep.photo = "inline";
      }
    } catch (e) {
      console.warn("[ENVSS] fit photo store", e);
      try { rep.photoDataUrl = await blobToDataUrl(small); } catch (e2) {}
      rep.photo = "inline";
    }
  }

  function openConfirm(rep) {
    view.page = "event";
    if (rep && rep.eventId) view.eventId = rep.eventId;
    view.fitScreen = "confirm";
    view.fitReportId = rep.id;
    if (typeof root.render === "function") root.render();
  }
  function openSign(rep) {
    view.page = "event";
    if (rep && rep.eventId) view.eventId = rep.eventId;
    view.fitScreen = "sign";
    view.fitReportId = rep.id;
    if (typeof root.render === "function") root.render();
  }

  async function startFromFile(ev, file, manual) {
    const rep = blankReport(ev);
    if (file) {
      (db.fitReports || (db.fitReports = [])).push(rep);
      await attachPhoto(rep, ev, file);
      if (!manual) {
        /* v48.19c: show the confirm screen straight away with "Reading the photo…" (Continue is off until the read finishes), so nobody types into, or signs, a half-read form. */
        const reading = runOcr(rep, file);
        openConfirm(rep);
        await reading;
      } else { rep.ocrStatus = "skipped"; rep.ocrMessage = "Entered manually."; }
      const live = liveOf(rep);
      evLog(ev, "Fit-test report added", live.lastName || "new report");
      save();
      if (view.page === "event" && view.eventId === ev.id) openConfirm(live);
    } else {
      /* v48.19c: "Enter manually" starts an in-memory draft. Nothing is saved, synced or counted until something is typed (28 Nov: an empty report was saved from a Mac). */
      rep.ocrStatus = "skipped";
      rep.ocrMessage = "Entered manually. You can attach a photo with Retake photo.";
      draftRep = rep;
      openConfirm(rep);
    }
  }

  async function jpegForPdf(rep) {
    let src = photoSrc(rep);
    if (!src) {
      const pid = photoPid(rep);
      if (pid && root.envssPhotos && root.envssPhotos.blobOf) {
        const blob = await root.envssPhotos.blobOf(pid);
        if (blob) src = await blobToDataUrl(blob);
      }
    }
    if (!src) return null;
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const k = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const data = c.toDataURL("image/jpeg", 0.62);
    return { data, w: c.width, h: c.height, bytes: dataUrlToBase64(data) };
  }

  function formatAwst(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return String(iso || "");
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Australia/Perth",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(d);
    const g = t => (parts.find(x => x.type === t) || {}).value || "";
    return g("day") + "/" + g("month") + "/" + g("year") + " " + g("hour") + ":" + g("minute") + " AWST";
  }
  function formatDateOnly(iso) {
    const d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return String(iso || "");
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Australia/Perth",
      year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(d);
    const g = t => (parts.find(x => x.type === t) || {}).value || "";
    return g("day") + "/" + g("month") + "/" + g("year");
  }

  function wrapPdfText(font, text, size, maxW) {
    const words = String(text == null ? "" : text).split(/\s+/);
    const lines = [];
    let cur = "";
    words.forEach(function (w) {
      if (!w && !cur) return;
      const t = cur ? cur + " " + w : w;
      if (font.widthOfTextAtSize(t, size) <= maxW || !cur) cur = t;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  }
  function fieldText(rep, key) {
    if (key === "testDate") {
      const d = (rep.testDate && rep.testDate.display) || rep.testDateDisplay || "";
      const t = rep.testTime || (rep.testDate && rep.testDate.time) || "";
      return t ? (d + " " + t) : d;
    }
    if (key === "dueDate") return (rep.dueDate && rep.dueDate.display) || rep.dueDateDisplay || "";
    if (key === "overallFf") return (rep.overallFf && rep.overallFf.raw) || rep.overallFf || "";
    if (key === "passLevel") return (rep.passLevel == null || rep.passLevel === "") ? "" : String(rep.passLevel);
    if (key === "approval" || key === "note") return trim(rep[key] || "");
    const v = rep[key];
    if (v == null) return "";
    if (typeof v === "object") return v.raw || v.display || "";
    return String(v);
  }
  function pdfSafe(str) {
    return String(str == null ? "" : str)
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/\u2026/g, "...");
  }
  function addUriLink(page, lib, x, y, w, h, url) {
    try {
      const PDFString = lib.PDFString;
      if (!PDFString || typeof page.node.addAnnot !== "function") return;
      const annot = page.doc.context.obj({
        Type: "Annot",
        Subtype: "Link",
        Rect: [x, y, x + w, y + h],
        Border: [0, 0, 0],
        A: { Type: "Action", S: "URI", URI: PDFString.of(String(url)) }
      });
      page.node.addAnnot(page.doc.context.register(annot));
    } catch (e) { console.warn("[ENVSS] pdf link", e); }
  }
  let _logoPngBytes = null, _logoTried = false;
  async function envssLogoBytes(opts) {
    if (opts && opts.logoBytes && opts.logoBytes.length) return opts.logoBytes;
    if (_logoPngBytes) return _logoPngBytes;
    if (_logoTried) return null;
    _logoTried = true;
    try {
      if (typeof fetch !== "function") return null;
      const res = await fetch("vOSog.png");
      if (!res.ok) return null;
      _logoPngBytes = new Uint8Array(await res.arrayBuffer());
      return _logoPngBytes;
    } catch (e) { return null; }
  }

  /* Closer TSI PortaCount FIT TEST REPORT layout on one A4 page, plus a slim ENVSS brand band. */
  async function buildReportPdf(rep, opts) {
    opts = opts || {};
    const signed = !!opts.signed;
    await loadScript(PDF_LIB);
    const lib = root.PDFLib || (typeof PDFLib !== "undefined" ? PDFLib : null);
    if (!lib) throw new Error("The PDF library did not load. Go online once, then try again.");
    const doc = await lib.PDFDocument.create();
    const a4 = (lib.PageSizes && lib.PageSizes.A4) || null;
    const page = a4 ? doc.addPage(a4) : doc.addPage();
    if (!a4) page.setSize(595.28, 841.89);
    const font = await doc.embedFont(lib.StandardFonts.Helvetica);
    const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
    const italic = await doc.embedFont(lib.StandardFonts.TimesRomanItalic);
    const black = lib.rgb(0, 0, 0);
    const navy = lib.rgb(33 / 255, 55 / 255, 108 / 255);
    const W = 595.28, H = 841.89, L = 42, R = 560;
    const size = 9, leading = 13;
    const labelEdge = 142, valueX = 152, valueMaxW = 178;
    const rightLabelEdge = 422, rightValueX = 430, rightValueMaxW = R - rightValueX;

    function text(str, x, yy, sz, f, color) {
      const s = pdfSafe(str);
      if (!s) return;
      try { page.drawText(s, { x: x, y: yy, size: sz || size, font: f || font, color: color || black }); }
      catch (e) {
        const ascii = s.replace(/[^\x20-\x7E]/g, "");
        if (ascii) page.drawText(ascii, { x: x, y: yy, size: sz || size, font: f || font, color: color || black });
      }
    }
    function rightLabel(lab, edge, yy, sz, f, color) {
      const s = pdfSafe(lab);
      const fn = f || bold;
      const use = sz || size;
      text(s, edge - fn.widthOfTextAtSize(s, use), yy, use, fn, color);
    }
    function centerAt(str, cx, yy, sz, f, color) {
      const s = pdfSafe(str);
      if (!s) return;
      const fn = f || font, use = sz || size;
      text(s, cx - fn.widthOfTextAtSize(s, use) / 2, yy, use, fn, color);
    }
    function underlineAt(x, yy, w, thick) {
      page.drawLine({ start: { x: x, y: yy }, end: { x: x + w, y: yy }, thickness: thick || 0.8, color: black });
    }
    function drawWrapped(val, x, yy, maxW, sz, f) {
      const lines = wrapPdfText(f || font, pdfSafe(val), sz || size, maxW);
      lines.forEach(function (ln, i) { text(ln, x, yy - i * leading, sz || size, f || font); });
      return Math.max(1, lines.length);
    }

    /* Slim brand band above the TSI title: logo (or wordmark) + clickable website and admin email. */
    const logoBytes = await envssLogoBytes(opts);
    let logoH = 22, usedLogo = false;
    if (logoBytes) {
      try {
        const img = await doc.embedPng(logoBytes);
        const logoW = logoH * (img.width / img.height);
        const yImg = H - 14 - logoH;
        page.drawImage(img, { x: L, y: yImg, width: logoW, height: logoH });
        addUriLink(page, lib, L, yImg, logoW, logoH, "https://envss.com.au");
        usedLogo = true;
      } catch (e) { usedLogo = false; }
    }
    if (!usedLogo) {
      const mark = "Environmental Site Services";
      const mSize = 11;
      const yMark = H - 28;
      text(mark, L, yMark, mSize, bold, navy);
      addUriLink(page, lib, L, yMark - 3, bold.widthOfTextAtSize(mark, mSize), mSize + 5, "https://envss.com.au");
      logoH = 16;
    }
    const linkSize = 8;
    const url = "https://envss.com.au";
    const mail = "admin@envss.com.au";
    const urlW = font.widthOfTextAtSize(url, linkSize);
    const mailW = font.widthOfTextAtSize(mail, linkSize);
    const gap = 16;
    const linksX = R - (urlW + gap + mailW);
    const midY = H - 14 - Math.max(logoH, 22) / 2 - linkSize / 3;
    text(url, linksX, midY, linkSize, font, navy);
    underlineAt(linksX, midY - 1.4, urlW, 0.4);
    addUriLink(page, lib, linksX, midY - 3, urlW, linkSize + 5, url);
    const mailX = linksX + urlW + gap;
    text(mail, mailX, midY, linkSize, font, navy);
    underlineAt(mailX, midY - 1.4, mailW, 0.4);
    addUriLink(page, lib, mailX, midY - 3, mailW, linkSize + 5, "mailto:admin@envss.com.au");
    const ruleY = H - 14 - Math.max(logoH, 22) - 8;
    page.drawLine({ start: { x: L, y: ruleY }, end: { x: R, y: ruleY }, thickness: 0.5, color: navy });

    let y = ruleY - 22;

    /* Title: FIT TEST REPORT, bold, underlined, centred. Date (DD/MM/YYYY) centred under it. */
    const title = "FIT TEST REPORT";
    const tSize = 12;
    const tw = bold.widthOfTextAtSize(title, tSize);
    const tx = (W - tw) / 2;
    text(title, tx, y, tSize, bold);
    underlineAt(tx, y - 2.4, tw, 1);
    y -= 16;
    const titleDate = (rep.testDate && rep.testDate.display) || rep.testDateDisplay || "";
    if (titleDate) centerAt(titleDate, W / 2, y, 9, bold);
    y -= 26;

    /* Left labels right-aligned; values left-aligned beside them. */
    const idRows = [
      ["ID NUMBER", fieldText(rep, "idNumber")],
      ["LAST NAME", fieldText(rep, "lastName")],
      ["FIRST NAME", fieldText(rep, "firstName")],
      ["COMPANY", fieldText(rep, "company")],
      ["LOCATION", fieldText(rep, "location")]
    ];
    idRows.forEach(function (row) {
      rightLabel(row[0], labelEdge, y);
      drawWrapped(row[1], valueX, y, valueMaxW, size, font);
      y -= leading;
    });

    y -= 16;
    const yTest = y;
    rightLabel("TEST DATE", labelEdge, y);
    text(fieldText(rep, "testDate"), valueX, y, size, font);
    rightLabel("PORTACOUNT S/N", rightLabelEdge, y);
    text(fieldText(rep, "portaCountSn"), rightValueX, y, size, font);
    y -= leading;
    rightLabel("DUE DATE", labelEdge, y);
    text(fieldText(rep, "dueDate"), valueX, y, size, font);
    rightLabel("N95-COMPANION\u2122", rightLabelEdge, y);
    text(fieldText(rep, "n95Companion"), rightValueX, y, size, font);
    y -= 20;

    const leftKeys = [
      ["respirator", "RESPIRATOR"],
      ["manufacturer", "MANUFACTURER"],
      ["model", "MODEL"],
      ["respiratorStyle", "RESPIRATOR STYLE"],
      ["respiratorSize", "RESPIRATOR SIZE"]
    ];
    const firstY = {};
    leftKeys.forEach(function (pair) {
      firstY[pair[0]] = y;
      rightLabel(pair[1], labelEdge, y);
      const n = drawWrapped(fieldText(rep, pair[0]), valueX, y, valueMaxW, size, font);
      y -= n * leading;
    });

    function rightPair(lab, val, yy) {
      if (yy == null) return;
      rightLabel(lab, rightLabelEdge, yy);
      drawWrapped(val, rightValueX, yy, rightValueMaxW, size, font);
    }
    rightPair("PROTOCOL", fieldText(rep, "protocol"), firstY.respirator);
    rightPair("PASS LEVEL", fieldText(rep, "passLevel"), firstY.manufacturer);
    rightPair("APPROVAL", fieldText(rep, "approval"), firstY.respiratorStyle);
    rightPair("EFFICIENCY<99%", fieldText(rep, "efficiency"), firstY.respiratorSize);

    y = Math.min(y, (firstY.respiratorSize || y) - leading) - 18;

    /* Exercise table: underlined bold headers; duration / fit factor / pass centred. */
    const xEx = L;
    const durCx = 278, ffCx = 400, passCx = 520;
    const headers = [
      { t: "EXERCISE", x: xEx, cx: null },
      { t: "DURATION (sec)", x: null, cx: durCx },
      { t: "FIT FACTOR", x: null, cx: ffCx },
      { t: "PASS", x: null, cx: passCx }
    ];
    headers.forEach(function (h) {
      const w = bold.widthOfTextAtSize(h.t, size);
      const x = h.cx != null ? h.cx - w / 2 : h.x;
      text(h.t, x, y, size, bold);
      underlineAt(x, y - 2, w, 0.8);
    });
    y -= 16;

    function passLabel(p, raw) {
      if (p === "no" || p === "fail") return "No";
      if (p === "yes" || p === "pass") return "Yes";
      return raw || "";
    }
    (rep.exercises || []).forEach(function (ex) {
      const nameLines = wrapPdfText(font, pdfSafe(ex.exercise || ""), size, durCx - 70 - xEx);
      nameLines.forEach(function (ln, i) { text(ln, xEx, y - i * leading, size, font); });
      centerAt(ex.duration || "", durCx, y, size, font);
      centerAt(ex.fitFactorRaw || (ex.fitFactor && ex.fitFactor.raw) || "", ffCx, y, size, font);
      centerAt(passLabel(ex.pass, ex.passRaw), passCx, y, size, font);
      y -= Math.max(leading, nameLines.length * leading);
    });

    y -= 14;
    text("OVERALL FF", xEx, y, size, bold);
    centerAt(fieldText(rep, "overallFf"), ffCx, y, size, font);
    const overallPass = (rep.overallPass === true || rep.result === "PASS") ? "Yes"
      : (rep.overallPass === false || rep.result === "FAIL") ? "No" : "";
    centerAt(overallPass, passCx, y, size, font);

    y -= 36;

    /* Signature lines: marks sit on the line; names centred under it; DATE + date on the right.
       New reports: the technician line is an electronic sign-off (italic name + attestation), not a drawn image.
       Older reports that already have a technician pad image are drawn the same way as before. */
    const lineStart = 150, dateLabW = bold.widthOfTextAtSize("DATE", size);
    const dateLabX = 400, dateLineX = dateLabX + dateLabW + 8;
    const signDate = signed && (rep.signedAt || (rep.techSignOff && rep.techSignOff.signedAt))
      ? formatDateOnly(rep.signedAt || rep.techSignOff.signedAt) : "";
    const operatorUnder = fieldText(rep, "operator");
    const first = trim(fieldText(rep, "firstName"));
    const last = trim(fieldText(rep, "lastName"));
    const nameUnder = trim([first, last].filter(Boolean).join(" ")) || fieldText(rep, "operatorName") || "";

    async function paintSigOnLine(data, x0, x1, lineY) {
      if (!signed || !data) return;
      try {
        const b64 = String(data).replace(/^data:[^;]+;base64,/, "");
        const bytes = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
        const img = String(data).indexOf("image/jpeg") >= 0 ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
        const maxW = Math.max(48, (x1 - x0) * 0.5), maxH = 26;
        let iw = maxW, ih = iw * (img.height / img.width);
        if (ih > maxH) { ih = maxH; iw = ih * (img.width / img.height); }
        page.drawImage(img, { x: (x0 + x1) / 2 - iw / 2, y: lineY + 1, width: iw, height: ih });
      } catch (e) {}
    }
    function paintDateLine(lineY) {
      rightLabel("DATE", dateLabX + dateLabW, lineY);
      underlineAt(dateLineX, lineY, R - dateLineX, 0.7);
      if (signDate) {
        const dw = font.widthOfTextAtSize(signDate, size);
        text(signDate, dateLineX + Math.max(4, (R - dateLineX - dw) / 2), lineY + 2, size, font);
      }
    }
    function paintElectronicSignOff(off, x0, x1, lineY) {
      if (!signed || !off) return 0;
      const display = techDisplayName(off) || "Unknown";
      const maxW = Math.max(48, x1 - x0 - 8);
      let sz = 13;
      const safe = pdfSafe(display);
      while (sz > 8 && italic.widthOfTextAtSize(safe, sz) > maxW) sz -= 0.5;
      const dw = italic.widthOfTextAtSize(safe, sz);
      text(safe, (x0 + x1) / 2 - dw / 2, lineY + 3, sz, italic);
      const email = trim(off.email || "");
      const who = (email && display !== email) ? (display + " (" + email + ")") : (email || display);
      const lines = wrapPdfText(font, pdfSafe("Electronically signed by " + who), 7, maxW);
      lines.push(formatAwst(off.signedAt));
      lines.forEach(function (ln, i) {
        centerAt(ln, (x0 + x1) / 2, lineY - 10 - i * 9, 7, font);
      });
      return lines.length;
    }

    const sigX0 = lineStart, sigX1 = dateLabX - 16;
    rightLabel("FITTEST OPERATOR", lineStart - 8, y);
    underlineAt(lineStart, y, sigX1 - lineStart, 0.7);
    let techUnder = 12;
    if (signed && rep.sigTech) {
      await paintSigOnLine(rep.sigTech, sigX0, sigX1, y);
      centerAt(operatorUnder, (sigX0 + sigX1) / 2, y - 12, size, font);
    } else if (signed && rep.techSignOff) {
      /* The italic name and attestation already identify the ENVSS technician; keep the PortaCount
         operator initials off this line so they do not sit under the sign-off. */
      const nLines = paintElectronicSignOff(rep.techSignOff, sigX0, sigX1, y);
      techUnder = 10 + nLines * 9;
    } else {
      centerAt(operatorUnder, (sigX0 + sigX1) / 2, y - 12, size, font);
    }
    paintDateLine(y);

    y -= Math.max(40, techUnder + 28);
    rightLabel("NAME", lineStart - 8, y);
    underlineAt(lineStart, y, sigX1 - lineStart, 0.7);
    await paintSigOnLine(rep.sigClient, sigX0, sigX1, y);
    paintDateLine(y);
    centerAt(nameUnder, (sigX0 + sigX1) / 2, y - 12, size, font);

    /* NOTE: bottom left. Keep it on this page; drop no fields. */
    y = Math.min(y - 36, 92);
    if (y < 64) y = 64;
    const note = fieldText(rep, "note");
    text("NOTE:", L, y, size, bold);
    const noteX = L + bold.widthOfTextAtSize("NOTE:", size) + 6;
    if (note) drawWrapped(note, noteX, y, R - noteX, size, font);

    /* v48.19 footer: instrument and daily check that this report was checked against, in ENVSS dark blue. */
    {
      const pev = opts.ev || (root.eventById && root.eventById(rep.eventId)) || null;
      const inst = pev && pev.fitInstrument && pev.fitInstrument.serial ? pev.fitInstrument : null;
      const brand = lib.rgb(45 / 255, 58 / 255, 106 / 255);
      if (inst) {
        page.drawLine({ start: { x: L, y: 52 }, end: { x: R, y: 52 }, thickness: 0.6, color: brand });
        const day = (rep.testDate && rep.testDate.iso) || pev.date || "";
        const st = day ? dailyStatus(pev, day, inst.serial) : { state: "none" };
        text("Instrument: " + instLine(inst), L, 41, 7.5, bold, brand);
        const dcTxt = st.state === "none" ? "Daily check: none recorded for this date"
          : "Daily check " + dmy(day) + " " + (st.latest.time || "") + ": " + (st.latest.result === "pass" ? "PASS" : "FAIL") + " (" + dailySummaryText(st.latest) + ")";
        text(dcTxt, L, 31, 7.5, font, brand);
      }
    }

    const bytes = await doc.save();
    let name = fileNameFor(Object.assign({}, rep, { testDate: rep.testDate || parseTsiDate(rep.testDateDisplay || rep.testDateRaw) }));
    if (!signed) name = name.replace(/\.pdf$/i, "_unsigned.pdf");
    const blob = new Blob([bytes], { type: "application/pdf" });
    return { blob: blob, name: name, bytes: bytes.byteLength };
  }

  async function buildPdf(rep, ev) {
    return buildReportPdf(rep, { signed: isReportSigned(rep) });
  }

  /* v48.13 (from PR #24): the app-wide download() already queues a Drive copy of every export, so only queue here when it is
     missing. Before v48.13 each signed PDF/zip was queued twice and the second copy landed in Drive as name_2.pdf. */
  function queueDrive(blob, name) {
    if (typeof root.download === "function") return;
    try {
      if (root.envssDrive && root.envssDrive.enqueueExport) root.envssDrive.enqueueExport(blob, name);
    } catch (e) { console.warn("[ENVSS] fit drive enqueue", e); }
  }
  function downloadBlob(blob, name) {
    if (typeof root.download === "function") { root.download(blob, name); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function finishPdf(rep, ev, signed) {
    const gaps = missingFields(rep);
    if (gaps.length) throw new Error("The PDF can't be made yet. Still to fill in: " + gaps.map(x => x.label).join(", ") + ".");
    const out = await buildReportPdf(rep, { signed: signed !== false && isReportSigned(rep) });
    rep.pdfName = out.name;
    rep.pdfBytes = out.bytes;
    evLog(ev, "Fit-test PDF created", out.name + " (" + out.bytes + " bytes)");
    save();
    queueDrive(out.blob, out.name);
    downloadBlob(out.blob, out.name);
    return out;
  }

  async function zipAll(ev) {
    const reps = reportsOf(ev.id).filter(isReportSigned);
    if (!reps.length) { alert("Sign at least one report first."); return; }
    await loadScript(ZIP_LIB);
    const JSZ = root.JSZip || (typeof JSZip !== "undefined" ? JSZip : null);
    if (!JSZ) throw new Error("The zip library did not load. Go online once, then try again.");
    const zip = new JSZ();
    const used = [];
    for (const r of reps) {
      const out = await buildReportPdf(r, { signed: isReportSigned(r) });
      let name = out.name;
      if (root.envssDrive && root.envssDrive.versionedName) name = root.envssDrive.versionedName(name, used);
      else if (used.indexOf(name) >= 0) name = name.replace(/\.pdf$/i, "_2.pdf");
      used.push(name);
      zip.file(name, out.blob);
    }
    const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" });
    const zipName = ev.code + "_Fit-Tests.zip";
    queueDrive(blob, zipName);
    downloadBlob(blob, zipName);
    evLog(ev, "Fit-test zip downloaded", zipName);
    save();
  }

  function hookUi() {
    const _etl = root.eventTypeLabel;
    root.eventTypeLabel = function (e) {
      if (isFitEvent(e)) return "Respirator fit testing";
      return _etl ? _etl(e) : (e && e.type === "fibre" ? "Airborne fibre monitoring" : "Hygiene event");
    };
    root.window && (root.eventTypeLabel = root.eventTypeLabel);

    const _neh = root.newEventHtml;
    if (_neh) {
      root.newEventHtml = function () {
        let html = _neh.apply(this, arguments);
        if (html.indexOf("value=\"fit\"") === -1) {
          html = html.replace("<option value=\"fibre\">Airborne fibre monitoring (AFM)</option>",
            "<option value=\"fibre\">Airborne fibre monitoring (AFM)</option>\n      <option value=\"fit\">Respirator fit testing</option>");
        }
        if (html.indexOf("id=\"fitEventFields\"") === -1) {
          html = html.replace("<div class=\"footer-actions\">",
            "<div id=\"fitEventFields\" style=\"display:none\">"
            + "<p class=\"help\">Code: {job}-RFT-001, 002, … — its own event under this job. There is no laboratory COC for fit testing.</p>"
            + "</div><div class=\"footer-actions\">");
        }
        return html;
      };
    }
    const _tog = root.toggleEventTypeFields;
    root.toggleEventTypeFields = function () {
      if (_tog) _tog.apply(this, arguments);
      const type = (document.getElementById("ntype") || {}).value;
      const box = document.getElementById("fitEventFields");
      const fibre = document.getElementById("fibreEventFields");
      const hyg = document.getElementById("hygieneEventFields");
      if (box) box.style.display = type === "fit" ? "" : "none";
      if (type === "fit") {
        if (fibre) fibre.style.display = "none";
        if (hyg) hyg.style.display = "none";
      }
    };
    root.toggleEventTypeFields = root.toggleEventTypeFields;

    const _ce = root.createEvent;
    root.createEvent = function () {
      const type = (document.getElementById("ntype") || {}).value || "hygiene";
      if (type !== "fit") return _ce ? _ce.apply(this, arguments) : null;
      if (typeof root.envssManualEventsAllowed === "function" && !root.envssManualEventsAllowed()) return null;   /* v48.19: events come from Podio */
      const projectId = view.projectId;
      const p = root.project && root.project(projectId);
      if (!p) { alert("Open a project first."); return; }
      const date = (document.getElementById("ndate") || {}).value || "";
      const ev = {
        id: uid("e"), projectId, type: "fit", stage: "planned", date,
        code: fitEventCode(p, nextFitSeq(projectId)),
        multiDay: false, notes: "", uploadReady: false, operators: [],
        audit: []
      };
      db.events.push(ev);
      evLog(ev, "Fit-testing event created", ev.code);
      save();
      if (typeof root.openEvent === "function") root.openEvent(ev.id);
      return ev;
    };
    root.createEvent = root.createEvent;

    const _des = root.deriveEventStage;
    root.deriveEventStage = function (ev) {
      if (isFitEvent(ev)) return stageOf(ev);
      return _des ? _des(ev) : "planned";
    };

    const _coc = root.createCoc;
    if (_coc) {
      root.createCoc = async function () {
        const ev = root.eventById && root.eventById(view.eventId);
        if (isFitEvent(ev)) { alert("Fit-testing events do not have a laboratory COC."); return false; }
        return _coc.apply(this, arguments);
      };
      root.createCoc = root.createCoc;
    }
    const _mark = root.markEventUpload;
    root.markEventUpload = function (id) {
      const ev = root.eventById && root.eventById(id);
      if (!isFitEvent(ev)) return _mark ? _mark.apply(this, arguments) : null;
      const reps = reportsOf(ev.id).filter(r => !isEmptyReport(r));   /* v48.19c: an empty report is not counted */
      if (!reps.length) { alert("Add and sign at least one fit-test report before marking this event complete."); return; }
      const unsigned = reps.filter(r => !isReportSigned(r));
      if (unsigned.length) {
        alert("This event cannot be marked complete until every report is signed.\nNot yet complete:\n• " + unsigned.map(reportLabel).join("\n• "));
        return;
      }
      const incomplete = reps.filter(r => missingFields(r).length);
      if (incomplete.length) { alert("This event cannot be marked complete until every report has pass/fail, company, respirator model and protocol filled in.\nIncomplete: " + incomplete.map(r => ([r.lastName, r.firstName].filter(Boolean).join(", ") || "unnamed") + " (" + missingFields(r).map(x => x.label).join(", ") + ")").join("; ") + "."); return; }
      ev.uploadReady = true;
      evLog(ev, "Marked event complete", "All fit-test reports signed");
      saveQuiet();
      if (typeof root.render === "function") root.render();
      alert("Event marked complete.");
    };

    const _opt = root.openPickType;
    root.openPickType = function (eventId) {
      const ev = root.eventById && root.eventById(eventId);
      if (isFitEvent(ev)) { const inp = document.getElementById("fitNewPhoto"); if (inp) inp.click(); else startFromFile(ev, null, true); return; }
      return _opt ? _opt.apply(this, arguments) : null;
    };

    const _eh = root.eventHtml;
    root.eventHtml = function () {
      const ev = root.eventById && root.eventById(view.eventId);
      if (ev && isFitEvent(ev)) {
        if (view.fitScreen === "confirm") {
          const rep = reportById(view.fitReportId);
          if (rep) return confirmHtml(rep, ev);
        }
        if (view.fitScreen === "sign") {
          const rep = reportById(view.fitReportId);
          if (rep) return signHtml(rep, ev);
        }
        if (view.fitScreen === "daily" && view.fitDailyDraft) return dailyScreenHtml(ev, view.fitDailyDraft);
        view.fitScreen = "";
        return eventFitHtml(ev);
      }
      let html = _eh ? _eh.apply(this, arguments) : "";
      return html;
    };

    const _bind = root.bind;
    root.bind = function () {
      if (_bind) _bind.apply(this, arguments);
      const ev = root.eventById && root.eventById(view.eventId);
      if (!ev || !isFitEvent(ev)) return;
      const add = document.getElementById("fitAddReport");
      const inp = document.getElementById("fitNewPhoto") || document.getElementById("fitPhotoInput");
      if (add && document.getElementById("fitNewPhoto")) add.onclick = () => document.getElementById("fitNewPhoto").click();
      const newInp = document.getElementById("fitNewPhoto");
      if (newInp && !newInp.dataset.bound) {
        newInp.dataset.bound = "1";
        newInp.onchange = () => { const f = newInp.files && newInp.files[0]; newInp.value = ""; if (f) startFromFile(ev, f, false); };
      }
      const man = document.getElementById("fitAddManual");
      if (man) man.onclick = () => startFromFile(ev, null, true);
      bindFitInstrument(ev);
      const recheck = document.getElementById("fitRecheck");
      if (recheck) recheck.onclick = () => { const r = reportById(view.fitReportId); if (!r) return; collectForm(r); saveQuiet(); openConfirm(r); };
      const mark = document.getElementById("fitMarkComplete");
      if (mark && !mark.disabled) mark.onclick = () => root.markEventUpload(ev.id);
      const zip = document.getElementById("fitZip");
      if (zip) zip.onclick = () => zipAll(ev).catch(e => alert(e.message || String(e)));
      document.querySelectorAll("[data-fit-open]").forEach(row => {
        row.onclick = () => { const r = reportById(row.getAttribute("data-fit-open")); if (r) openConfirm(r); };
      });
      const confirmBox = document.getElementById("fitConfirm");
      if (confirmBox && !confirmBox.dataset.editWatch) {
        confirmBox.dataset.editWatch = "1";
        const onEdit = function (e) {
          const t = e && e.target;
          if (!t || !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.type === "file") return;
          const rep = reportById(view.fitReportId);
          if (!rep) return;
          if (draftRep && draftRep.id === rep.id) { collectForm(rep); if (!isEmptyReport(rep)) { addDraftToDb(rep); saveQuiet(); } }
          if (!rep.fieldsEdited) { markFieldsEdited(rep, "fields edited"); saveQuiet(); }
          /* live "Still to fill in" list from what is on screen (a copy: nothing is written until the tech continues or saves) */
          try {
            const tmp = Object.assign({}, rep); collectForm(tmp);
            const gaps = missingFields(tmp), box = document.getElementById("fitMissing");
            if (box) {
              box.hidden = !gaps.length;
              const lst = document.getElementById("fitMissingList");
              if (lst) lst.textContent = gaps.map(x => x.label).join(", ");
              else if (gaps.length) box.innerHTML += "<p class=\"fit-warn\">Still to fill in before this can be signed: <strong id=\"fitMissingList\">" + esc(gaps.map(x => x.label).join(", ")) + "</strong></p>";
            }
          } catch (e2) {}
        };
        confirmBox.addEventListener("input", onEdit);
        confirmBox.addEventListener("change", onEdit);
      }
      const backEv = document.getElementById("fitBackEvent");
      if (backEv) backEv.onclick = () => {
        if (draftRep && draftRep.id === view.fitReportId) { try { collectForm(draftRep); } catch (e) {} if (isEmptyReport(draftRep)) draftRep = null; else { const d = draftRep; addDraftToDb(d); save(); } }
        view.fitScreen = ""; view.fitReportId = ""; root.render();
      };
      const retake = document.getElementById("fitRetake");
      const retakeInp = document.getElementById("fitPhotoInput");
      if (retake && retakeInp) {
        retake.onclick = () => retakeInp.click();
        if (!retakeInp.dataset.bound) {
          retakeInp.dataset.bound = "1";
          retakeInp.onchange = async () => {
            const f = retakeInp.files && retakeInp.files[0];
            retakeInp.value = "";
            const rep = reportById(view.fitReportId);
            if (!f || !rep) return;
            await attachPhoto(rep, ev, f);
            if (draftRep && draftRep.id === rep.id) addDraftToDb(rep);
            const reading = runOcr(rep, f);
            openConfirm(rep);   /* v48.19c: reading banner + Continue off until the new photo has been read */
            await reading;
            const live = liveOf(rep);
            evLog(ev, "Fit-test photo retaken", missingFields(live).length ? "still to fill in: " + missingFields(live).map(x => x.label).join(", ") : "all required fields read");
            stamped(live);
            save();
            if (view.page === "event" && view.eventId === ev.id) openConfirm(live);
          };
        }
      }
      const addEx = document.getElementById("fitAddEx");
      if (addEx) addEx.onclick = () => {
        const rep = reportById(view.fitReportId);
        if (!rep) return;
        collectForm(rep);
        markFieldsEdited(rep, "exercise added");
        rep.exercises = (rep.exercises || []).concat([{ exercise: "", duration: "", fitFactorRaw: "", pass: "" }]);
        saveQuiet();
        openConfirm(rep);
      };
      /* v48.20 (John t880u, 29 Nov 2026): Delete report, UNSIGNED reports only. The row is never deleted: the report is marked
         deleted (who / when, audited, synced), hidden from the event and not counted. Photos and PDFs already saved are kept. */
      const del = document.getElementById("fitDeleteReport");
      if (del) del.onclick = () => {
        const rep = reportById(view.fitReportId);
        if (!rep) return;
        if (isReportSigned(rep)) { alert("A signed report cannot be deleted."); return; }
        const who = [rep.lastName, rep.firstName].filter(Boolean).join(", ") || "empty report";
        if (!confirm("Delete this unsigned fit-test report (" + who + ")?\n\nIt is hidden from the event and not counted. Nothing is removed from the server and photos are kept. This is logged.")) return;
        if (draftRep && draftRep.id === rep.id) { draftRep = null; view.fitScreen = ""; view.fitReportId = ""; root.render(); return; }   /* never saved: just dropped */
        const at = (root.nowIso && root.nowIso()) || new Date().toISOString(), by = (root.whoText && root.whoText()) || "";
        rep.deleted = true; rep.deletedAt = at; rep.deletedBy = by;
        rep.audit = rep.audit || []; rep.audit.push({ at, who: by, action: "Report deleted", detail: "unsigned report hidden (not counted); record, photos and files kept" });
        evLog(ev, "Fit-test report deleted", who + " · unsigned · record kept");
        save();
        view.fitScreen = ""; view.fitReportId = ""; root.render();
      };
      const draft = document.getElementById("fitSaveDraft");
      if (draft) draft.onclick = async () => {
        const rep = reportById(view.fitReportId);
        if (!rep) return;
        collectForm(rep);
        markFieldsEdited(rep, "saved without signing");
        if (draftRep && draftRep.id === rep.id) { if (isEmptyReport(rep)) { alert("Nothing has been entered yet, so there is nothing to save."); return; } addDraftToDb(rep); }
        evLog(ev, "Fit-test report saved", "unsigned draft");
        save();
        const gaps = missingFields(rep);
        if (gaps.length) {
          alert("Saved. The PDF is made once these are filled in: " + gaps.map(x => x.label).join(", ") + ".");
          view.fitScreen = ""; root.render(); return;
        }
        try {
          draft.disabled = true;
          await finishPdf(rep, ev, false);
        } catch (e) {
          alert(e.message || String(e));
        } finally {
          draft.disabled = false;
        }
        view.fitScreen = "";
        root.render();
      };
      const toSign = document.getElementById("fitToSign");
      if (toSign) toSign.onclick = () => {
        const rep = reportById(view.fitReportId);
        if (!rep) return;
        collectForm(rep);
        markFieldsEdited(rep, "fields confirmed");
        if (!trim(rep.lastName) || !trim(rep.firstName)) { alert("Enter the worker’s last and first name before signing."); return; }
        if (isReading(rep)) { alert("Still reading the photo. Wait for the boxes to fill in."); return; }
        const gaps = missingFields(rep);
        if (gaps.length) {
          if (draftRep && draftRep.id === rep.id) addDraftToDb(rep);
          saveQuiet();
          const gate0 = gateReport(rep, ev);   /* v48.19 release: name the Checks-panel blocks in the same message, so the tech sees everything at once */
          alert("This report can't be signed yet. Still to fill in: " + gaps.map(x => x.label).join(", ") + "." + (gate0.ok ? "" : "\n\n" + gate0.msg));
          const list = document.getElementById("fitMissingList"); if (list) list.textContent = gaps.map(x => x.label).join(", ");
          return;
        }
        if (draftRep && draftRep.id === rep.id) addDraftToDb(rep);
        const gate = gateReport(rep, ev);
        saveQuiet();
        if (!gate.ok) { alert(gate.msg); openConfirm(rep); return; }
        recordCheckSummary(rep, gate);
        saveQuiet();
        openSign(rep);
      };
      const backC = document.getElementById("fitBackConfirm");
      if (backC) backC.onclick = () => { const r = reportById(view.fitReportId); if (r) openConfirm(r); };
      if (document.getElementById("fitSign") && typeof window.scrollTo === "function") {
        try { window.scrollTo(0, 0); } catch (e) {}
      }
      const cliC = document.getElementById("fitSigClient");
      let pads = null;
      if (cliC) {
        const rec = reportById(view.fitReportId);
        pads = { client: wirePad(cliC, rec && rec.sigClient) };
        const cc = document.getElementById("fitClearClient");
        if (cc) cc.onclick = () => pads.client.clear();
      }
      const make = document.getElementById("fitMakePdf");
      if (make) make.onclick = async () => {
        const rep = reportById(view.fitReportId);
        if (!rep || !pads || !pads.client) return;
        const gaps = missingFields(rep);
        if (gaps.length) { alert("This report can't be signed yet. Still to fill in: " + gaps.map(x => x.label).join(", ") + "."); return; }
        if (!pads.client.isDirty()) { alert("The person who was tested needs to sign."); return; }
        const gate = gateReport(rep, ev);
        if (!gate.ok) { alert(gate.msg); openConfirm(rep); return; }
        recordCheckSummary(rep, gate);
        const at = new Date().toISOString();
        rep.sigClient = pads.client.toDataURL();
        /* Do not invent a handwritten technician image. Keep any legacy pad image already stored. */
        rep.techSignOff = makeTechSignOff(at);
        rep.signedAt = at;
        evLog(ev, "Fit-test report signed", [rep.lastName, rep.firstName].filter(Boolean).join(", ") + " · " + techSignOffLine(rep.techSignOff));
        save();
        try {
          make.disabled = true;
          await finishPdf(rep, ev);
          view.fitScreen = "";
          root.render();
        } catch (e) {
          make.disabled = false;
          alert(e.message || String(e));
        }
      };
    };

    if (root.envssFit && typeof root.envssFit === "object") {
      /* keep */
    }
    const pl = root.envssProjlist;
    /* typeLab is inside review.js IIFE; patched in review.js source. */
  }

  function injectCss() {
    if (document.getElementById("fitTestCss")) return;
    const st = document.createElement("style");
    st.id = "fitTestCss";
    st.textContent = ".fit-grid{display:grid;grid-template-columns:minmax(220px,1fr) 1.4fr;gap:14px;margin-top:10px}"
      + "@media(max-width:800px){.fit-grid{grid-template-columns:1fr}}"
      + ".fit-photo-col img{width:100%;max-height:70vh;object-fit:contain;border-radius:10px;background:#0b1020}"
      + ".fit-fields label,.fit-screen label{display:block;margin:8px 0 0;font-weight:700}"
      + ".fit-fields input,.fit-fields textarea,.fit-fields select,.fit-screen select{width:100%;box-sizing:border-box}"
      + ".fit-low{background:#3A1616;border-radius:10px;padding:6px 8px;color:#FFC9C4}"
      + ".fit-missing{margin:8px 0}.fit-flags{color:#FFD9A8;font-weight:600}.fit-warn{color:#FFC9C4;font-weight:700}"
      + ".fit-ex-wrap{overflow:auto}.fit-ex{width:100%;border-collapse:collapse;font-size:13px}"
      + ".fit-ex th,.fit-ex td{padding:4px;border-bottom:1px solid var(--edge,#3A4A7A)}"
      + ".fit-sig{width:100%;height:180px;background:#fff;border:2px solid var(--edge,#3A4A7A);border-radius:12px;touch-action:none}"
      + ".fit-esign-name{font-family:Georgia,\"Times New Roman\",Times,serif;font-style:italic;font-size:28px;color:#111;margin:8px 0 4px;padding:10px 14px;background:#fff;border-radius:10px;line-height:1.25}"
      + ".fit-device{display:inline-block;margin:6px 0 0;padding:3px 10px;border-radius:999px;background:#FFF4E5;color:#8A4B08;font-weight:700;font-size:13px}"
      + ".fit-walk{margin:10px 0}.fit-steps{list-style:none;display:flex;gap:6px;margin:0 0 8px;padding:0;flex-wrap:wrap}"
      + ".fit-steps li{flex:1 1 70px;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:10px;background:#1B2547;color:#9AA7CF;font-size:13px;font-weight:700}"
      + ".fit-steps li.cur{background:#F0801E;color:#fff}.fit-steps li.done{background:#12301F;color:#B8F0CC}"
      + ".fit-step-n{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;border-radius:50%;background:rgba(255,255,255,.18)}"
      + ".fit-help-links{margin:6px 0 0}.fit-help-links a{color:#9CC4FF;font-weight:700}.fit-offline{color:#FFE9A8;font-weight:700}"
      + ".fit-next{font-size:14px;line-height:1.4}.fit-next p{margin:4px 0 0}"
      + ".fit-card{margin:10px 0}.fit-card select,.fit-card input[type=date],.fit-card input,.fit-card textarea{width:100%;box-sizing:border-box}"
      + ".fit-inst-typed label,.fit-card label{display:block;margin:8px 0 0;font-weight:700}"
      + ".fit-inst-line{margin:8px 0 0;font-weight:700}"
      + ".fit-chk{margin:8px 0;padding:8px 10px;border-radius:10px;font-weight:600;line-height:1.35}.fit-chk ul{margin:4px 0 0;padding-left:20px}"
      + ".fit-chk-block{background:#3A1616;color:#FFC9C4}.fit-chk-reason{background:#3A2A12;color:#FFD9A8}.fit-chk-warn{background:#3A3012;color:#FFE9A8}"
      + ".fit-chk-ok{background:#12301F;color:#B8F0CC}.fit-chk-info{background:#16264A;color:#BFD9FF}"
      + ".fit-ack{display:flex!important;gap:8px;align-items:flex-start}.fit-ack input{width:auto!important;margin-top:3px}"
      + ".fit-daily-list{margin:8px 0 0;padding-left:18px;font-size:13px}"
      + ".fit-actions{display:flex;flex-wrap:wrap;gap:12px 16px;margin:10px 0;align-items:flex-start}"
      + ".fit-action{flex:1 1 180px;max-width:320px;min-width:160px}"
      + ".fit-action .btn{width:100%}"
      + ".fit-action-help{margin:6px 0 0}"
            + "#fitIncomplete{margin:8px 0 12px}"
      + "#fitIncomplete ul{margin:6px 0 0 1.2em}"
      + ".s-ok{background:#E5F4EE;color:#1F6B4A}.s-needs{background:#FFF4E5;color:#8A4B08}";
    document.head.appendChild(st);
  }

  function boot() {
    installSync();
    injectCss();
    hookUi();
    root.isFitEvent = isFitEvent;
    api.reportsOf = reportsOf;
    api.stageOf = stageOf;
    api.applyParsed = applyParsed;
    api.startFromFile = startFromFile;
    api.buildPdf = buildPdf;
    api.buildReportPdf = buildReportPdf;
    api.zipAll = zipAll;
    api.finishPdf = finishPdf;
    api.blankReport = blankReport;
    api.reportLabel = reportLabel;
    api.isReportSigned = isReportSigned;
    api.FIT_HELP = FIT_HELP; api.helpLinksHtml = helpLinksHtml; api.fitChecks = fitChecks; api.gateReport = gateReport; api.dailyStatus = dailyStatus; api.portaList = portaList; api.dailyHostById = dailyHostById; api.loadPortaList = loadPortaList; api.instStatus = instStatus; api.PROTOCOLS = PROTOCOLS; api.snapOf = snapOf; api.sha256Hex = sha256Hex;
    api.runOcr = runOcr;
    api.deviceRead = deviceRead;
    api.deviceReadPasses = deviceReadPasses;
  api.prepCrop = prepCrop;   /* v48.23: noise SLM photo reader */
    api.deviceOcrReady = deviceOcrReady;
    api.warmDeviceOcr = warmDeviceOcr;
    api.rereadPending = rereadPending;
    api.markFieldsEdited = markFieldsEdited;
    api.missingFields = missingFields;
    api.isEmptyReport = isEmptyReport;
    api.isReportComplete = isReportComplete;
    api.collectForm = collectForm;
    api.reportById = reportById;
    api.loadPending = loadPending;
    root.envssFit = api;
    /* Vision re-read of photos that were read on the device, once the signal is back. */
    root.addEventListener && root.addEventListener("online", function () { setTimeout(function () { rereadPending().catch(function () {}); }, 4000); });
    setTimeout(function () { rereadPending().catch(function () {}); }, 6000);
    /* Background download of the on-device reader: after load and idle, online only, skipped on Data Saver and in
       automated test browsers (tests call warmDeviceOcr(true) themselves). */
    if (!(typeof navigator !== "undefined" && navigator.webdriver)) {
      setTimeout(function () {
        const go = function () { warmDeviceOcr(false); };
        if (typeof root.requestIdleCallback === "function") root.requestIdleCallback(go, { timeout: 20000 }); else go();
      }, 30000);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
