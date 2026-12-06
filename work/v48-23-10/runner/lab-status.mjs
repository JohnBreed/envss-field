/* v48.23.10 Lab-Sync runner: lab-status rows for the app's second chip.
   Read-only on its inputs: the runner's parsed lab emails (state/parsed/*.json) and staged field samples (field/<job>.tsv).
   Output: rows for public.envss_lab_status / public.envss_lab_events, as JSON and as an upsert SQL file.
   It never runs SQL itself. The runner applies the SQL with the service role ONLY after John approves the migration.
   Rules: no deletes (rows that no longer apply get superseded_at), Envirolab / MPL only (ALS and Intertek have no parser yet).
   Usage: node lab-status.mjs --runner /workspace/lab-sync-runner --jobs 0019406,0019064 [--event-ids ids.json] [--hls hls.json] --out <dir> */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const HERE = path.dirname(new URL(import.meta.url).pathname);

export const LAB_OK = /envirolab|mpl/i;
const nz = s => String(s || "").replace(/^0+(?=\d)/, "");
const normId = s => String(s || "").toUpperCase().replace(/[\s_\-]+/g, "");

/* Podio project High Level Status -> report stage (assumption Q3: John can overrule). */
export function reportStageFromHls(hls) {
  const h = String(hls || "").trim().toLowerCase();
  if (!h) return null;
  if (h === "report pending" || h === "report in review") return "drafted";
  if (h === "closed" || h.startsWith("reporting complete")) return "issued";
  return null;
}

/* one edit apart, same length: a likely typo between the app's sample ID and the receipt's (0019064 sample 22: app 274544, receipt 274545) */
function oneOff(a, b) {
  a = normId(a); b = normId(b);
  if (!a || !b || a === b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d === 1;
}

function mergeEsdat(list) { return { samples: [].concat(...list.map(e => e.samples || [])) }; }
/* the sample list of Envirolab Excel results, keyed the same way as build.mjs excelToEsdat (Sydney lab number = Reference/fieldId) */
function excelSamples(rec, sraSamples) {
  const clientBy = {}; sraSamples.forEach(s => { clientBy[nz(normId(s.clientId))] = s; });
  const out = [];
  rec.excel.samples.forEach(sm => {
    const m = sm.meta || {}, id = m["Air Kit Security No."] || m["Sample Description"] || "", rc = clientBy[nz(normId(id))];
    const sydney = rec.lab === "Envirolab Sydney", fieldId = rc ? rc.clientId : id;
    const labNo = sydney ? (m["Reference"] + "/" + fieldId) : (rc ? rc.labNo : m["Reference"] + "-" + ("00" + m["Sample No."]).slice(-2));
    if (!/dust gauge|deposition/i.test(String(m["Type of Sample"] || m["Type of sample"] || ""))) out.push({ labNo, fieldId });
  });
  return out;
}

export function loadInputs(runner, job) {
  const L = require(path.join(HERE, "lab-sync-core.js"));
  const dir = path.join(runner, "state", "parsed");
  const recs = fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
    .filter(r => r.job === job).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const tsv = path.join(runner, "field", job + ".tsv");
  const rows = fs.existsSync(tsv) ? L.parseTsv(fs.readFileSync(tsv, "utf8")) : [];
  const field = L.fieldFromTable(rows);
  rows.forEach((r, i) => { field[i].eventCode = r.event_code || ""; field[i].eventId = r.event_id || field[i].eventId || ""; field[i].trainKind = r.train_kind || field[i].trainKind || ""; });
  return { L, recs, field };
}

export function buildLabStatus(job, { L, recs, field }, opts = {}) {
  const eventIds = opts.eventIds || {}, hls = opts.hls || {}, now = opts.now || new Date().toISOString();
  const receipts = recs.filter(r => r.kind === "receipt" && LAB_OK.test(r.lab || ""));
  const results = recs.filter(r => r.kind === "results" && LAB_OK.test(r.lab || ""));
  const sra = { samples: [].concat(...receipts.map(r => r.sra.samples.map(s => Object.assign({}, s, { msg: r.id, _rec: r })))) };
  const resBy = {};   // lab number -> results email
  const esList = [];
  results.forEach(r => {
    const ss = r.format === "ESDAT" ? (r.esdat.samples || []) : r.format === "Envirolab Excel" ? excelSamples(r, sra.samples) : [];
    ss.forEach(s => { if (!resBy[s.labNo]) resBy[s.labNo] = r; });
    esList.push({ samples: ss });
  });
  const esdat = mergeEsdat(esList);
  const m = L.matchAll(field, { samples: sra.samples }, esdat);
  const eventIdOf = f => f.eventId || eventIds[f.eventCode] || null;
  const rows = [], seen = {};
  const matchedLab = new Set();
  m.links.forEach(l => {
    const f = l.field, s = l.sra, e = l.esdat;
    if (!s && !e) return;                                   // nothing at a lab yet: the app shows the field badge only
    const rec = s ? s._rec : null, rr = e ? resBy[e.labNo] : null;
    const batch = rec ? rec.labRef : (rr ? rr.labRef : "");
    if (s) matchedLab.add(s.labNo);
    const flags = [];
    if (l.esdatVia === "Field_ID only") {
      const typo = sra.samples.find(x => !m.links.some(k => k.sra && k.sra.labNo === x.labNo) && oneOff(x.clientId, f.fieldId));
      flags.push(typo ? { code: "receipt_id_differs", text: "Lab receipt lists " + typo.clientId + " (" + typo.labNo + "), not " + f.fieldId + ": results matched by sample ID. Likely a typo on the lab receipt: check with the lab." }
                      : { code: "results_by_id_only", text: "Results matched by sample ID only; no receipt line for " + f.fieldId + "." });
    }
    (l.leadingZeroAssumed || []).forEach(t => flags.push({ code: "leading_zero_assumed", text: "Leading zero assumed: " + t + "." }));
    const key = f.trainId + "|" + batch;
    if (seen[key]) return; seen[key] = 1;
    rows.push({
      id: "s:" + f.trainId + ":" + (batch || "-") + ":" + (e ? "results_received" : "at_lab"),
      row_kind: "sample", train_id: f.trainId, event_id: eventIdOf(f), event_code: f.eventCode || null, job_number: job,
      field_id: f.fieldId || null, sample_no: f.sampleNo || null, lab: (rec || rr).lab, batch: batch || null,
      lab_no: s ? s.labNo : (e ? e.labNo : null), stage: e ? "results_received" : "at_lab", coc_created_at: null,
      received_on: rec && rec.header ? rec.header.received || null : null, due_on: rec && rec.header ? rec.header.resultsExpected || null : null,
      results_at: rr ? rr.date : null, receipt_message_id: rec ? rec.id : null, results_message_id: rr ? rr.id : null,
      match_via: s ? "receipt sample ID" : "results Field_ID", flags, source: { runner: "lab-status.mjs", core: L.VERSION || "", field_kind: L.fieldKind(f) },
      superseded_at: null, updated_at: now
    });
  });
  /* receipt lines with no app sample: shown as a warning on the event (never as a chip) */
  sra.samples.filter(s => !matchedLab.has(s.labNo)).forEach(s => {
    const near = field.find(f => oneOff(f.fieldId, s.clientId));
    rows.push({
      id: "r:" + job + ":" + s.labNo, row_kind: "unmatched_receipt", train_id: null, event_id: near ? eventIdOf(near) : null, event_code: near ? near.eventCode : null,
      job_number: job, field_id: s.clientId || null, sample_no: null, lab: s._rec.lab, batch: s._rec.labRef, lab_no: s.labNo, stage: "at_lab", coc_created_at: null,
      received_on: s._rec.header.received || null, due_on: s._rec.header.resultsExpected || null, results_at: resBy[s.labNo] ? resBy[s.labNo].date : null,
      receipt_message_id: s.msg, results_message_id: resBy[s.labNo] ? resBy[s.labNo].id : null, match_via: null,
      flags: [{ code: "receipt_no_app_sample", text: "Lab receipt " + s._rec.labRef + " line " + s.labNo + " (" + s.clientId + ") has no app sample" + (near ? "; closest is " + near.fieldId + " (sample " + near.sampleNo + ")" : "") + "." }],
      source: { runner: "lab-status.mjs" }, superseded_at: null, updated_at: now
    });
  });
  /* one row per app event of this job */
  const events = {};
  field.forEach(f => { const id = eventIdOf(f); if (id && !events[id]) events[id] = { event_id: id, event_code: f.eventCode || null, job_number: job }; });
  const evRows = Object.values(events).map(ev => {
    const h = hls[job] || null;
    return Object.assign(ev, { podio_item_id: null, coc_created_at: null, coc_source: "app event audit (Create COC)", coc_media_ids: [],
      report_stage: reportStageFromHls(h), report_source: h ? "Podio project High Level Status: " + h : null, report_doc_url: null,
      podio_coc_status: null, podio_hls: h, flags: [], updated_at: now });
  });
  return { rows, events: evRows, stats: m.stats };
}

const q = v => v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
const qj = v => q(JSON.stringify(v == null ? [] : v)) + "::jsonb";
const SCOLS = ["id","row_kind","train_id","event_id","event_code","job_number","field_id","sample_no","lab","batch","lab_no","stage","coc_created_at","received_on","due_on","results_at","receipt_message_id","results_message_id","match_via","flags","source","updated_at"];
const ECOLS = ["event_id","event_code","job_number","podio_item_id","coc_created_at","coc_source","coc_media_ids","report_stage","report_source","report_doc_url","podio_coc_status","podio_hls","flags","updated_at"];
const JSONB = new Set(["flags","source","coc_media_ids"]);
const val = (r, c) => JSONB.has(c) ? (r[c] == null ? "null" : qj(r[c])) : q(r[c]);

/* Upsert SQL for one job. Statement 1 supersedes live rows of the job that are not in this run (no deletes). Statement 2 inserts or refreshes. */
export function upsertSql(job, out) {
  const ids = out.rows.map(r => q(r.id)).join(", ") || "''";
  const s = [];
  s.push("-- lab status for job " + job + " (generated by lab-status.mjs; apply with the service role only after John approves)");
  s.push("begin;");
  s.push("update public.envss_lab_status set superseded_at = now(), updated_at = now() where job_number = " + q(job) + " and superseded_at is null and id not in (" + ids + ");");
  if (out.rows.length) {
    s.push("insert into public.envss_lab_status (" + SCOLS.join(", ") + ") values\n" + out.rows.map(r => "  (" + SCOLS.map(c => val(r, c)).join(", ") + ")").join(",\n"));
    s.push("on conflict (id) do update set " + SCOLS.filter(c => c !== "id").map(c => c + " = excluded." + c).join(", ") + ", superseded_at = null;");
  }
  if (out.events.length) {
    s.push("insert into public.envss_lab_events (" + ECOLS.join(", ") + ") values\n" + out.events.map(r => "  (" + ECOLS.map(c => val(r, c)).join(", ") + ")").join(",\n"));
    s.push("on conflict (event_id) do update set " + ECOLS.filter(c => c !== "event_id" && c !== "coc_created_at" && c !== "podio_item_id").map(c => c + " = excluded." + c).join(", ") + ";");
  }
  s.push("commit;");
  return s.join("\n") + "\n";
}

if (process.argv[1] && process.argv[1].endsWith("lab-status.mjs")) {
  const arg = k => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : null; };
  const runner = arg("runner") || "/workspace/lab-sync-runner", jobs = String(arg("jobs") || "").split(",").filter(Boolean), outDir = arg("out") || ".";
  const eventIds = arg("event-ids") ? JSON.parse(fs.readFileSync(arg("event-ids"), "utf8")) : {};
  const hls = arg("hls") ? JSON.parse(fs.readFileSync(arg("hls"), "utf8")) : {};
  fs.mkdirSync(outDir, { recursive: true });
  const all = { rows: [], events: [] }; let sql = "";
  jobs.forEach(job => { const o = buildLabStatus(job, loadInputs(runner, job), { eventIds, hls, now: arg("now") || undefined }); all.rows.push(...o.rows); all.events.push(...o.events); sql += upsertSql(job, o) + "\n"; console.error(job, JSON.stringify(o.stats), "rows", o.rows.length); });
  fs.writeFileSync(path.join(outDir, "lab-status.json"), JSON.stringify(all, null, 1));
  fs.writeFileSync(path.join(outDir, "lab-status-upsert.sql"), sql);
}
