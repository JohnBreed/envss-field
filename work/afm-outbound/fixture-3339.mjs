/* Test scenario for Podio test AFM event 3339 (item 3405460936, "TEST ONLY", job 0019577), 13 Dec 2026 AWST.
   Podio snapshot: work/afm-outbound/podio-3339-*.json (read live, no writes). Field-app values below are test values. */
import fs from "fs"; import path from "path"; import { createRequire } from "module";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(import.meta.url);
export const S = require(path.join(HERE, "../../afm-sync-core.js"));
export function loadSnap(dir) {
  const d = dir || HERE;
  const ev = JSON.parse(fs.readFileSync(path.join(d, "podio-3339-event.json"), "utf8"));
  const sm = JSON.parse(fs.readFileSync(path.join(d, "podio-3339-snapshot.json"), "utf8"));
  const items = {};
  items[ev.item_id] = { item_id: ev.item_id, app_id: 21120412, revision: ev.revision, field_values: ev.field_values };
  sm.samples.forEach(s => { items[s.item_id] = { item_id: s.item_id, app_id: 21120488, revision: s.revision, field_values: s.fv.map(f => ({ external_id: f.ext, field_id: f.id, type: f.type, values: f.values })) }; });
  return items;
}
export const LOOKUPS = {
  employees: { "john@envss.com.au": 878130514 },
  pumps: { "101597": 3382590127, "101561": 3382588812, "101312": 3382585039, "101570": 3382584364 },
  rotameters: { "2520A4A40BNBN-NL-04": 886991768 }
};
export const lookups = { employeeByEmail: e => LOOKUPS.employees[String(e || "").toLowerCase()] || null, pumpBySerial: s => LOOKUPS.pumps[s] || null, rotameterBySerial: s => LOOKUPS.rotameters[s] || null };
/* mirror rows (as M.sample maps them) for the baseline */
export function mirrorSample(item) {
  const t = ext => S.textOf(item, ext), ids = ext => S.refIds(item, ext).map(String);
  return { sampleNo: S.numOf(item, "sample-number"), cowl: t("cowl"), locationRaw: t("location-3"), failed: t("pump-failed"), protoText: t("monitoring-type"),
    sampledByIds: ids("sample-by"), rotameterId: ids("rotameter")[0] || "", pumpId: ids("equipment")[0] || "",
    startFlowRaw: S.numOf(item, "default") === null ? null : S.numOf(item, "start-flow-rate"), endFlowRaw: S.numOf(item, "end-flow-rate"), plannedStart: S.dateOf(item, "sample-start-2").local, plannedEnd: S.dateOf(item, "sample-end-2").local };
}
const IDS = { 0: 3405460939, 1: 3405460940, 2: 3405460941, 3: 3405460942, 4: 3405460944 };
const at = hm => "2026-12-13T" + hm + "Z";   /* 14 Dec 2026 Perth = 13 Dec UTC + 8 h */
export function scenario(items) {
  const ev = { id: "e-3339", podioAfmItemId: "3405460936", podioAfmReference: "ENVSS-HAZ-AFM-0019577-001-20261214", code: "ENVSS-HAZ-AFM-0019577-001-20261214", protocol: "control", rotameter: "2520A4A40BNBN-NL-04" };
  const mk = (no, o) => Object.assign({ id: "t" + no, eventId: ev.id, sampleNo: no, pouch: String(no), trainKind: no === 0 ? "blank" : "fibre_static", podioAfmItemId: String(IDS[no]), monitorType: "control", rotameter: no === 0 ? "" : "2520A4A40BNBN-NL-04", status: "ended", sampledByEmail: "john@envss.com.au" }, o);
  const trains = [
    mk(0, { cowlNo: "99900", status: "prepped", sampledByEmail: "" }),
    mk(1, { cowlNo: "99901", pumpSerial: "101597", location: "North gate", startAt: at("23:00:20").replace("13T", "13T"), endAt: "2026-12-14T04:54:00Z", startFlow: "2.0", endFlow: "2.0", endFlowBasis: "confirmed_equal" }),
    mk(2, { cowlNo: "99902", pumpSerial: "101561", location: "South west corner", startAt: "2026-12-13T23:05:00Z", endAt: "2026-12-14T04:05:00Z", startFlow: "1.5", endFlow: "1.6", endFlowBasis: "measured" }),
    mk(3, { cowlNo: "99903", pumpSerial: "101312", location: "Site office", startAt: "2026-12-13T23:10:00Z", endAt: "2026-12-14T03:40:00Z", startFlow: "2.5", endFlow: "2.5", endFlowBasis: "confirmed_equal", status: "rejected", rejectCode: "damaged_filter", rejectReason: "TEST: filter torn" }),
    mk(4, { cowlNo: "99904", pumpSerial: "101570", location: "4 - East boundary", startAt: "2026-12-13T23:15:00Z", endAt: "2026-12-14T00:15:00Z", startFlow: "1.0", endFlow: "1.0", endFlowBasis: "typed_equal", status: "rejected", rejectCode: "pump_fault", rejectReason: "TEST: pump stopped" })
  ];
  trains.forEach(t => { const it = items && items[t.podioAfmItemId]; if (it) S.rememberPodio(t, mirrorSample(it)); });
  return { ev, trains };
}
/* a small Podio stand-in: stores the written values and recalculates minutes / average / volume / reference like the Podio calc fields */
export function podioApply(item, fields) {
  const set = (ext, values) => { let f = item.field_values.find(x => x.external_id === ext); if (!f) { f = { external_id: ext, values: [] }; item.field_values.push(f); } f.values = values; };
  Object.keys(fields).forEach(ext => { const v = fields[ext];
    if (Array.isArray(v)) set(ext, v.map(id => ({ item_id: id })));
    else if (v && typeof v === "object" && v.start_utc) set(ext, [{ start_utc: v.start_utc }]);
    else if (["pump-failed", "monitoring-type"].includes(ext)) set(ext, [{ id: v, text: ext === "pump-failed" ? S.FAILED_OPT[v] : S.MONITOR_TEXT[v] }]);
    else set(ext, [{ value: v }]); });
  const st = S.dateOf(item, "sample-start-2").utc, en = S.dateOf(item, "sample-end-2").utc;
  const a = S.numOf(item, "start-flow-rate") || 0, b = S.numOf(item, "end-flow-rate") || 0;
  const mins = st && en ? S.podioMinutes(st.replace(" ", "T") + "Z", en.replace(" ", "T") + "Z") : 0;
  set("sample-time-mins", [{ value: mins.toFixed(4) }]); set("average-flow-rate", [{ value: ((a + b) / 2).toFixed(4) }]); set("sample-volume-lts", [{ value: ((a + b) / 2 * mins).toFixed(4) }]);
  set("referenece", [{ value: "ENVSS-HAZ-AFM-0019577-001-" + (S.textOf(item, "cowl") || "null") }]);
}
export function deps(items, extra) {
  const writes = [], reads = [];
  const audit = new Map();
  const d = {
    settingOn: async () => true,
    audit: { get: async id => audit.get(id) || null, insert: async r => { audit.set(r.request_id, r); }, update: async (id, p) => { audit.set(id, Object.assign(audit.get(id) || {}, p)); } },
    podio: { getItem: async id => { reads.push(id); const it = items[id]; if (!it) throw new Error("404"); return JSON.parse(JSON.stringify(it)); },
             update: async (id, fields, rev) => { writes.push({ id, fields, rev }); if (extra && extra.onUpdate) { const r = extra.onUpdate(id, fields, rev); if (!(extra && extra.noRecalc)) podioApply(items[id], fields); return r; } if (!(extra && extra.noRecalc)) podioApply(items[id], fields); return { revision: (rev || 0) + 1 }; } },
    lookups, now: () => "2026-12-13T12:00:00.000Z"
  };
  return Object.assign(d, { _writes: writes, _reads: reads, _audit: audit });
}
