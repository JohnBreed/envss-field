/* afm-sync core tests (Node). Usage: node work/afm-outbound/core.test.mjs   No network; Podio is a mock built from the live 3339 snapshot. */
import fs from "fs"; import path from "path";
import { S, loadSnap, scenario, deps } from "./fixture-3339.mjs";
const HERE = path.dirname(new URL(import.meta.url).pathname);
const results = []; const check = (n, ok, d) => { results.push(!!ok); console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && d != null ? " — " + JSON.stringify(d).slice(0, 600) : "")); };
const WHO = { ok: true, email: "john@envss.com.au" };
const fresh = () => { const items = loadSnap(); const sc = scenario(items); return { items, ...sc }; };
const req = (sc, o) => S.buildRequest(sc.ev, sc.trains, { email: "john@envss.com.au" }, Object.assign({ request_id: "afm-test-" + Math.random().toString(36).slice(2, 10) }, o));
const plan = async (sc, o) => S.handle(req(sc, o), WHO, deps(sc.items));

/* decision 1: flows */
check("D1 start flow 1.0 / 1.5 / 2.0 / 2.5 / 3.0 ok", [1, 1.5, 2, "2.5", "3.0"].every(v => S.startFlowOk(v).ok));
check("D1 start flow 0.5 / 0.9 blocked (< 1.0)", !S.startFlowOk(0.5).ok && !S.startFlowOk("0.9").ok);
check("D1 start flow 2.1 / 2.05 / 1.9 blocked (off 0.5 step)", ["2.1", 2.05, 1.9].every(v => !S.startFlowOk(v).ok));
check("D1 start flow missing blocked", !S.startFlowOk("").ok);
check("D1 end flow any measured value ok when confirmed", S.endFlowOk({ endFlow: "2.015", endFlowBasis: "measured" }).ok);
check("D1 end flow not confirmed at STOP blocked", !S.endFlowOk({ endFlow: "2.0", endFlowBasis: "" }).ok);
{ const sc = fresh(); sc.trains[1].startFlow = "2.1"; const g = S.gate(req(sc)); check("D1 gate blocks Pump 1 at 2.1 L/min", !g.ok && g.hard.some(h => h.sample === "Pump 1" && /0.5/.test(h.why)), g.hard); }
{ const sc = fresh(); sc.trains[2].endFlowBasis = ""; const g = S.gate(req(sc)); check("D1 gate blocks unconfirmed end flow", !g.ok && g.hard.some(h => /not confirmed/.test(h.why)), g.hard); }
{ const sc = fresh(); sc.trains[2].endFlow = "1.8"; const g = S.gate(req(sc)); check("D1 end flow 20% off start is a warning, not a block", g.ok && g.warn.some(w => /±10%/.test(w.why)), g); }
{ const sc = fresh(); const g = S.gate(req(sc)); check("D1 field blank: no pump / rotameter / flow / time needed, never flagged", g.ok && !g.hard.concat(g.warn).some(x => x.sample === "Blank 0"), g); }
{ const sc = fresh(); Object.assign(sc.trains[0], { pumpSerial: "101597", startFlow: "2.0", endFlow: "2.0", startAt: "2026-12-13T23:00:00Z", endAt: "2026-12-14T00:00:00Z", rotameter: "2520A4A40BNBN-NL-04" });
  const o = await plan(sc); const b = o.body.samples.find(p => p.sample === "Blank 0");
  check("D1 blank never writes pump, rotameter, flows or times", b && !["equipment", "rotameter", "start-flow-rate", "end-flow-rate", "sample-start-2", "sample-end-2"].some(k => k in b.writes), b && b.writes); }

/* decision 2: Sample Failed? */
check("D2 option ids from live schema text", S.FAILED_OPT[1] === "No" && S.FAILED_OPT[2] === "Pump Failed" && S.FAILED_OPT[3] === "Flow Fault" && S.FAILED_OPT[4] === "Sample Compromised" && S.FAILED_OPT[5] === "Filter Particle Overload");
check("D2 map: none 1, pump_fault 2, flow_fault 3, compromised 4, damaged_filter (Filter failure) 4, overload 5",
  S.REJECT_TO_FAILED[""] === 1 && S.REJECT_TO_FAILED.pump_fault === 2 && S.REJECT_TO_FAILED.flow_fault === 3 && S.REJECT_TO_FAILED.compromised === 4 && S.REJECT_TO_FAILED.damaged_filter === 4 && S.REJECT_TO_FAILED.overload === 5);
{ const sc = fresh(); const o = await plan(sc); const by = n => o.body.samples.find(p => p.sample === n);
  check("D2 Pump 3 Filter failure -> pump-failed 4 (Sample Compromised)", by("Pump 3").writes["pump-failed"] === 4, by("Pump 3").writes);
  check("D2 Pump 4 pump fault -> pump-failed 2 (Pump Failed)", by("Pump 4").writes["pump-failed"] === 2);
  check("D2 Pump 1 not rejected: Podio already No (1), skipped", by("Pump 1").skipped.includes("pump-failed")); }
{ const sc = fresh(); sc.trains[3].rejectCode = "weird"; const g = S.gate(req(sc)); check("D2 unknown reject code blocks", !g.ok); }

/* decision 3: Sampled By */
{ const sc = fresh(); const r = req(sc); check("D3 Sampled By email from the signed-in tech; blank inherits it", r.samples.every(s => s.sampled_by_email === "john@envss.com.au"), r.samples.map(s => s.sampled_by_email)); }
{ const sc = fresh(); sc.trains[2].sampledByEmail = "minah@envss.com.au"; const o = await plan(sc);
  const p = o.body.samples.find(p => p.sample === "Pump 2");
  check("D3 tech not in Employees (Current) blocks the push", o.body.status === "blocked" && /not matched/.test(p.blocks.join()), p.blocks); }
{ const sc = fresh(); sc.trains[1].sampledByEmail = ""; const g = S.gate(req(sc)); check("D3 no signed-in tech recorded blocks", !g.ok); }
{ const items = loadSnap(); items[3405460940].field_values = items[3405460940].field_values.filter(f => f.external_id !== "sample-by"); const sc = scenario(items);
  const o = await S.handle(req(sc), WHO, deps(items)); const p = o.body.samples.find(p => p.sample === "Pump 1");
  check("D3 empty Podio Sampled By is filled with the Employees item id [878130514]", JSON.stringify(p.writes["sample-by"]) === "[878130514]", p.writes); }

/* decision 4: prefix + location */
check("D4 split '5 - South west corner pit'", JSON.stringify(S.splitPodioLocation("5 - South west corner pit")) === JSON.stringify({ prefix: "5", location: "South west corner pit" }));
check("D4 split '1-' (3339 planned) = prefix 1, empty location", S.splitPodioLocation("1-").prefix === "1" && S.splitPodioLocation("1-").location === "");
check("D4 assemble '{prefix} - {location}'", S.podioLocation({ podioPrefix: "2", location: "Gate" }) === "2 - Gate");
check("D4 typed '4 - East boundary' not doubled", S.podioLocation({ podioPrefix: "4", location: "4 - East boundary" }) === "4 - East boundary");
check("D4 blank always '0-Field Blank'", S.podioLocation({ blank: true, location: "x" }) === "0-Field Blank");
check("D4 prefix falls back to sample number", S.prefixOf({ sampleNo: 7 }) === "7");
{ const t = { sampleNo: 3 }; S.rememberPodio(t, { sampleNo: 3, locationRaw: "12 - Lift lobby" }); check("D4 prefix kept from Podio and read only (not re-derived)", t.podioPrefix === "12" && (S.rememberPodio(t, { sampleNo: 3, locationRaw: "9 - x" }), t.podioPrefix === "12")); }
{ const sc = fresh(); const o = await plan(sc); const by = n => o.body.samples.find(p => p.sample === n);
  check("D4 location-3 strings", by("Pump 1").writes["location-3"] === "1 - North gate" && by("Pump 2").writes["location-3"] === "2 - South west corner" && by("Pump 4").writes["location-3"] === "4 - East boundary", o.body.samples.map(p => p.writes["location-3"]));
  check("D4 blank location left as '0-Field Blank' (skipped)", by("Blank 0").skipped.includes("location-3")); }
check("D4 same location ignores spacing '5- x' vs '5 - x'", S.sameLocation("5- South pit", "5 - South pit"));

/* decision 5: CoC guard */
const guardCase = async (ext, text) => { const sc = fresh(); const ev = sc.items[3405460936]; const f = ev.field_values.find(x => x.external_id === ext); f.values = [{ id: 99, text }]; const d = deps(sc.items); const o = await S.handle(req(sc, { dry_run: false }), WHO, d); return { o, d }; };
for (const [ext, text] of [["generate-report", "Generate Field Sheet/COC"], ["send-report", "Confirmed - COC Sent to Lab"], ["send-report", "Send Field Sheet/COC to Laboratory"], ["generate-final-report", "Lab Results Loaded - Final Report Needed"], ["generate-final-report", "*Event Canceled"]]) {
  const { o, d } = await guardCase(ext, text);
  check("D5 refuse push when " + ext + " = " + text + " (no write)", o.http === 409 && o.body.status === "refused_coc" && d._writes.length === 0, o.body); }
{ const sc = fresh(); const o = await plan(sc); check("D5 3339 as read live: guard passes (CoC not generated / not sent / report not generated)", o.body.event_guard.length === 0 && o.body.status === "dry_run_ok", o.body.event_guard); }

/* gate + edges */
{ const sc = fresh(); sc.trains[2].cowlNo = "99901"; const g = S.gate(req(sc)); check("gate: duplicate cowl blocks", !g.ok && g.hard.some(h => /also on/.test(h.why))); }
{ const sc = fresh(); sc.trains[1].cowlNo = "9990"; check("gate: 4-digit cowl blocks", !S.gate(req(sc)).ok); }
{ const sc = fresh(); sc.trains[1].pumpSerial = ""; check("gate: missing pump blocks", !S.gate(req(sc)).ok); }
{ const sc = fresh(); sc.trains[1].endAt = "2026-12-13T22:00:00Z"; check("gate: stop before start blocks", !S.gate(req(sc)).ok); }
{ const sc = fresh(); sc.trains[2].pumpSerial = "101597"; sc.trains[2].startAt = "2026-12-13T23:30:00Z"; check("gate: same pump overlapping blocks", S.gate(req(sc)).hard.some(h => /also running/.test(h.why))); }
{ const sc = fresh(); sc.trains.splice(0, 1); check("gate: no field blank blocks", !S.gate(req(sc)).ok); }
{ const sc = fresh(); sc.trains[4].sampleNo = 6; check("gate: gap in sample numbers blocks", !S.gate(req(sc)).ok); }
{ const sc = fresh(); sc.trains[1].podioAfmItemId = ""; check("gate: sample with no Podio item blocks (no creates in phase 1)", !S.gate(req(sc)).ok); }
{ const sc = fresh(); sc.trains[1].pumpSerial = "NOPE"; const o = await plan(sc); check("plan: pump serial not in Sampling Pumps blocks", o.body.status === "blocked"); }
{ const items = loadSnap(); items[3405460941].field_values.find(f => f.external_id === "job-site").values = [{ item_id: 1, app_id: 21120412 }]; const sc = scenario(items);
  const o = await S.handle(req(sc), WHO, deps(items)); check("plan: sample linked to another event blocks", o.body.status === "blocked" && o.body.samples[2].blocks.some(b => /not linked/.test(b))); }
{ const sc = fresh(); const ev = sc.items[3405460936]; ev.field_values.find(f => f.external_id === "reference-3").values = [{ value: "ENVSS-HAZ-AFM-0019577-002-20261214" }]; const o = await plan(sc); check("guard: event reference mismatch refused", o.body.status === "refused_coc"); }

/* conflict-safe */
{ const sc = fresh(); sc.items[3405460941].field_values.find(f => f.external_id === "location-3").values = [{ value: "2 - Edited in Podio by office" }];
  const d = deps(sc.items); const o = await S.handle(req(sc, { dry_run: false }), WHO, d);
  const p = o.body.samples.find(p => p.sample === "Pump 2");
  check("conflict: Podio location edited after pull -> Pump 2 not written, others applied", p.status === "conflict" && p.conflicts[0].field === "location-3" && !d._writes.some(w => w.id === 3405460941) && o.body.status === "applied_with_conflicts", { st: o.body.status, p }); }
{ const sc = fresh(); const d = deps(sc.items); const r = req(sc, { dry_run: false, request_id: "afm-replay-0001" });
  await S.handle(r, WHO, d); const n = d._writes.length; const o2 = await S.handle(r, WHO, d);
  check("replay: same request_id writes nothing twice", n === 5 && d._writes.length === n && o2.body.replay === true, { n, after: d._writes.length }); }
{ const sc = fresh(); let k = 0; const d = deps(sc.items, { onUpdate: () => { if (++k === 2) throw new Error("Podio 500"); return { revision: 9 }; } });
  const o = await S.handle(req(sc, { dry_run: false }), WHO, d);
  check("partial failure: stops at the failed sample, later samples not attempted", o.body.status === "partial" && d._writes.length === 2, { st: o.body.status, w: d._writes.length }); }
{ const sc = fresh(); const d = deps(sc.items); const o = await S.handle(req(sc, { dry_run: true }), WHO, d);
  check("dry run: zero Podio writes, zero audit rows", d._writes.length === 0 && d._audit.size === 0 && o.body.dry_run === true); }
{ const sc = fresh(); const d = deps(sc.items); d.settingOn = async () => false; const o = await S.handle(req(sc, { dry_run: false }), WHO, d);
  check("server switch off: live push refused, nothing written", o.http === 403 && d._writes.length === 0); }
{ const sc = fresh(); const o = await S.handle(req(sc), { ok: false }, deps(sc.items)); check("not signed in: denied", o.http === 401); }
{ const sc = fresh(); const d = deps(sc.items, { noRecalc: true }); const o = await S.handle(req(sc, { dry_run: false }), WHO, d);
  check("live push (mock): writes use only allowed fields", d._writes.every(w => Object.keys(w.fields).every(k => ["cowl", "location-3", "equipment", "rotameter", "monitoring-type", "sample-by", "sample-start-2", "sample-end-2", "start-flow-rate", "end-flow-rate", "pump-failed"].includes(k))));
  check("live push (mock): no write to the AFM Event item", !d._writes.some(w => w.id === 3405460936));
  check("live push (mock): verify read-back flags calc mismatch (mock Podio did not recalc)", o.body.status === "verify_failed", o.body.status); }
{ const sc = fresh(); const d = deps(sc.items); const o = await S.handle(req(sc, { dry_run: false }), WHO, d);
  check("live push (Podio stand-in): all 5 samples applied and verified (calc read-back matches)", o.body.status === "applied" && o.body.samples.every(p => p.status === "applied"), o.body.samples.map(p => [p.sample, p.status, p.verify])); }
/* verify against a Podio-like recalculated item */
{ const sc = fresh(); const r = req(sc); const o = await S.handle(r, WHO, deps(sc.items)); const p = o.body.samples[1];
  const after = { field_values: [
    { external_id: "cowl", values: [{ value: "99901" }] }, { external_id: "location-3", values: [{ value: "1 - North gate" }] }, { external_id: "equipment", values: [{ item_id: 3382590127 }] },
    { external_id: "sample-start-2", values: [{ start_date: "2026-12-14", start_time: "07:00:20", start_utc: "2026-12-13 23:00:20" }] }, { external_id: "sample-end-2", values: [{ start_utc: "2026-12-14 04:54:00" }] },
    { external_id: "start-flow-rate", values: [{ value: 2 }] }, { external_id: "end-flow-rate", values: [{ value: 2 }] },
    { external_id: "sample-time-mins", values: [{ value: "354.0000" }] }, { external_id: "average-flow-rate", values: [{ value: "2.0000" }] }, { external_id: "sample-volume-lts", values: [{ value: "708.0000" }] },
    { external_id: "referenece", values: [{ value: "ENVSS-HAZ-AFM-0019577-001-99901" }] } ] };
  const bad = S.verifySample(p, r.samples[1], after);
  check("verify: spec example Pump 1 07:00:20-12:54:00 at 2.0 -> 354 min, 2.00 L/min, 708 L", bad.length === 0 && p.expected_calc["sample-time-mins"] === 354 && p.expected_calc["sample-volume-lts"] === 708, bad); }
check("times: Perth stamp = UTC + 8 h", S.perthStamp("2026-12-13T23:00:20Z") === "2026-12-14 07:00:20" && S.perthLocalToUtc("2026-12-14 07:00:00") === "2026-12-13 23:00:00");
check("edge function core is a byte-identical copy", fs.readFileSync(path.join(HERE, "../../afm-sync-core.js"), "utf8") === fs.readFileSync(path.join(HERE, "../../supabase/functions/afm-sample-write/afm-sync-core.js"), "utf8"));
const pass = results.filter(Boolean).length; console.log("\n" + pass + " pass, " + (results.length - pass) + " fail");
process.exit(pass === results.length ? 0 : 1);
