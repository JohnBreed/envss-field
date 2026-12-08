/* v48.23.10 runner-side tests (node --test): fieldKind blank fix and the lab-status rows for 0019406 / 0019064 from the runner's staged data (read-only). */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const HERE = path.dirname(new URL(import.meta.url).pathname);
const L = require(path.join(HERE, "runner/lab-sync-core.js"));
const R = require(path.join(HERE, "../../lab-sync-core.js"));
const G = await import(path.join(HERE, "runner/lab-status.mjs"));
const RUNNER = process.env.RUNNER || "/workspace/lab-sync-runner";
const ids = { "0019406-001": "e8jj1syj", "0019064-001": "epspr66m" };

for (const [name, core] of [["runner core", L], ["repo core", R]]) {
  test(name + ": fieldKind treats kind=blank / status=field_blank as a blank whatever the mode", () => {
    assert.equal(core.fieldKind({ mode: "personal", trainKind: "blank", status: "field_blank" }), "blank");
    assert.equal(core.fieldKind({ mode: "personal", trainKind: "", status: "field_blank" }), "blank");
    assert.equal(core.fieldKind({ mode: "personal", trainKind: "blank", status: "prepped" }), "blank");
    assert.equal(core.fieldKind({ mode: "blank", status: "prepped" }), "blank");
    assert.equal(core.fieldKind({ mode: "personal", status: "ended", startMs: 1, endMs: 2 }), "sample");
    assert.equal(core.fieldKind({ mode: "personal", status: "prepped" }), "unused");
    assert.equal(core.fieldKind({ mode: "blank", status: "not_used" }), "unused");
    assert.equal(core.fieldKind({ mode: "personal", status: "not_used", startMs: 1, endMs: 2 }), "unused");
  });
  test(name + ": fieldFromTable carries train_kind", () => {
    assert.equal(core.fieldFromTable([{ media_id: "X1", train_kind: "blank", mode: "personal", status: "field_blank" }])[0].trainKind, "blank");
  });
}
/* v48.23.12: the runner's staged data is live. PHK2288 results arrived after this test was written, so the "at lab" state is now
   checked on the receipt alone (as it was when written) and the results state is checked separately. Same expectations, no weakening. */
const receiptOnly = inp => Object.assign({}, inp, { recs: inp.recs.filter(r => r.kind === "receipt") });
test("0019406: 9 rows at lab on PHK2288 including blanks IESS123 / IESS130", () => {
  const o = G.buildLabStatus("0019406", receiptOnly(G.loadInputs(RUNNER, "0019406")), { eventIds: ids });
  assert.equal(o.rows.length, 9);
  assert.ok(o.rows.every(r => r.row_kind === "sample" && r.stage === "at_lab" && r.batch === "PHK2288" && r.due_on === "2026-12-08" && r.event_id === "e8jj1syj"));
  for (const f of ["IESS123", "IESS130"]) assert.equal(o.rows.find(r => r.field_id === f).source.field_kind, "blank");
});
test("0019406: once the PHK2288 results email is staged, all 9 rows (blanks too) are results received", () => {
  const inp = G.loadInputs(RUNNER, "0019406");
  if (!inp.recs.some(r => r.kind !== "receipt" && r.labRef === "PHK2288")) return;   /* results not staged on this box yet */
  const o = G.buildLabStatus("0019406", inp, { eventIds: ids });
  assert.equal(o.rows.length, 9);
  assert.ok(o.rows.every(r => r.row_kind === "sample" && r.stage === "results_received" && r.batch === "PHK2288" && r.event_id === "e8jj1syj"));
  for (const f of ["IESS123", "IESS130"]) assert.equal(o.rows.find(r => r.field_id === f).source.field_kind, "blank");
});
test("0019406 blanks were unmatched before the fix (old fieldKind)", () => {
  const old = f => f.mode === "blank" ? "blank" : (f.startMs != null && f.endMs != null ? "sample" : "unused");
  const inp = G.loadInputs(RUNNER, "0019406");
  assert.deepEqual(inp.field.filter(f => old(f) === "unused").map(f => f.fieldId).sort(), ["IESS123", "IESS130"]);
});
test("0019064: 28 results rows, sample 22 typo flag, one unmatched receipt line 274545", () => {
  const o = G.buildLabStatus("0019064", G.loadInputs(RUNNER, "0019064"), { eventIds: ids, hls: { "0019064": "Report Pending" } });
  const s = o.rows.filter(r => r.row_kind === "sample"), u = o.rows.filter(r => r.row_kind === "unmatched_receipt");
  assert.equal(s.length, 28); assert.ok(s.every(r => r.stage === "results_received" && r.batch === "422654"));
  const s22 = s.find(r => r.sample_no === "22");
  assert.equal(s22.field_id, "274544"); assert.equal(s22.flags[0].code, "receipt_id_differs"); assert.match(s22.flags[0].text, /274545/);
  assert.equal(u.length, 1); assert.equal(u[0].field_id, "274545"); assert.equal(u[0].event_id, "epspr66m");
  assert.equal(o.events[0].report_stage, "drafted");
});
test("report stage from Podio High Level Status (assumption Q3)", () => {
  assert.equal(G.reportStageFromHls("Report Pending"), "drafted");
  assert.equal(G.reportStageFromHls("Report in Review"), "drafted");
  assert.equal(G.reportStageFromHls("Closed"), "issued");
  assert.equal(G.reportStageFromHls("REPORTING COMPLETE, DO NOT SEND UNTIL PAID IN FULL"), "issued");
  assert.equal(G.reportStageFromHls("Lab Results Pending"), null);
  assert.equal(G.reportStageFromHls("In Progress"), null);
});
test("ALS / Intertek receipts give no rows (no parser yet)", () => {
  const inp = G.loadInputs(RUNNER, "0019406");
  const als = inp.recs.map(r => Object.assign({}, r, { lab: "ALS Perth" }));
  assert.equal(G.buildLabStatus("0019406", Object.assign({}, inp, { recs: als }), { eventIds: ids }).rows.length, 0);
  const itk = inp.recs.map(r => Object.assign({}, r, { lab: "Intertek" }));
  assert.equal(G.buildLabStatus("0019406", Object.assign({}, inp, { recs: itk }), { eventIds: ids }).rows.length, 0);
});
test("upsert SQL never deletes", () => {
  const sql = G.upsertSql("0019406", G.buildLabStatus("0019406", G.loadInputs(RUNNER, "0019406"), { eventIds: ids }));
  assert.doesNotMatch(sql, /\bdelete\b|\btruncate\b|\bdrop\b/i);
  assert.match(sql, /set superseded_at = now\(\)/);
});
