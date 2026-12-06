/* Unit tests for supabase/functions/afm-status-write/core.js. Podio and the audit table are MOCKED; nothing reaches Podio or Supabase.
   Usage: ROOT=/workspace/envss-afm-cards node work/v48-24-afm/write.test.mjs */
import path from "path";
const ROOT = process.env.ROOT || "/workspace/envss-afm-cards";
const core = await import(path.join(ROOT, "supabase/functions/afm-status-write/core.js"));
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (!ok && detail ? " — " + String(detail).slice(0, 300) : "")); }

/* option lists as read live from Podio app 21120412 on 6 Dec 2026 */
const OPTS = {
  "generate-report": [[7, "Field Sheet/COC not Generated"], [3, "Generate Field Sheet/COC"], [1, "COC Report", "deleted"], [8, "No Field Sheet Needed - Event Canceled"]],
  "send-report": [[2, "Field Sheet/COC not sent"], [1, "Send Field Sheet/COC to Laboratory"], [3, "Confirmed - COC Sent to Lab"], [4, "N/A"]],
  "generate-final-report": [[2, "Final Report not Generated"], [1, "Lab Results Loaded - Final Report Needed"], [7, "Generate Final Report"], [3, "Report Generated"], [4, "Report Sent to Client"], [5, "Invoiced"], [6, "*Event Canceled"]],
  "send-final-report-to-client": [[2, "Report not sent"], [1, "Send final Report to Client"], [3, "Confirmed - Report Sent to Client"], [4, "No Report Required"]]
};
const FID = { "generate-report": 173317303, "send-report": 174391674, "generate-final-report": 190154853, "send-final-report-to-client": 190154855 };
function item(vals, extra = {}) {
  return Object.assign({ item_id: 3402363104, app_item_id: 3322, current_revision: 7, app: { app_id: 21120412 },
    fields: Object.keys(OPTS).map(k => ({ external_id: k, field_id: FID[k], values: vals[k] ? [{ value: { id: (OPTS[k].find(o => o[1] === vals[k]) || [0])[0], text: vals[k] } }] : [],
      config: { settings: { options: OPTS[k].map(o => ({ id: o[0], text: o[1], status: o[2] || "active" })) } } })) }, extra);
}
const PLANNED = { "generate-report": "Field Sheet/COC not Generated", "send-report": "Field Sheet/COC not sent", "generate-final-report": "Final Report not Generated", "send-final-report-to-client": "Report not sent" };
function mkDeps(it, opts = {}) {
  const audit = new Map(); const writes = [];
  return { audit, writes, deps: {
    settingOn: async () => opts.off ? false : true,
    now: () => "2026-12-06T03:00:00.000Z",
    audit: { get: async id => audit.get(id) || null, insert: async r => { audit.set(r.request_id, Object.assign({}, r)); }, update: async (id, p) => { audit.set(id, Object.assign(audit.get(id) || {}, p)); } },
    podio: { getItem: async id => { if (opts.readFail) throw new Error("boom"); return typeof it === "function" ? it() : it; },
      setValue: async (itemId, fieldId, optionId) => { if (opts.writeFailAt != null && writes.length === opts.writeFailAt) throw new Error("Podio 500"); writes.push({ itemId, fieldId, optionId }); return { revision: 8 + writes.length }; } }
  } };
}
const WHO = { ok: true, email: "staff@envss.com.au" };
const req = (action, changes, id = "req-00000001") => ({ request_id: id, item_id: "3402363104", action, changes, device: "Pixel 7", app_version: "48.23.10", queued_at: "2026-12-06T02:59:00Z" });

/* 1 confirm COC */
{
  const m = mkDeps(item(PLANNED));
  const out = await core.handle(req("coc_confirmed", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "Confirmed - COC Sent to Lab" }]), WHO, m.deps);
  check("coc_confirmed: applied (200)", out.http === 200 && out.body.status === "applied", JSON.stringify(out));
  check("coc_confirmed: one Podio write, send-report option 3 (Confirmed - COC Sent to Lab)", m.writes.length === 1 && m.writes[0].fieldId === 174391674 && m.writes[0].optionId === 3, JSON.stringify(m.writes));
  const a = m.audit.get("req-00000001");
  check("coc_confirmed: audit row applied with who / device / revisions", a && a.status === "applied" && a.requested_by === "staff@envss.com.au" && a.device === "Pixel 7" && a.podio_revision_before === 7 && a.podio_revision_after === 9 && a.app_item_id === 3322, JSON.stringify(a));
  const again = await core.handle(req("coc_confirmed", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "Confirmed - COC Sent to Lab" }]), WHO, m.deps);
  check("replay of the same request_id: no second Podio write", again.body.replay === true && m.writes.length === 1, JSON.stringify(again));
}
/* 2 conflict: Podio changed since the phone looked -> Podio wins */
{
  const m = mkDeps(item(Object.assign({}, PLANNED, { "send-report": "Send Field Sheet/COC to Laboratory" })));
  const out = await core.handle(req("coc_confirmed", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "Confirmed - COC Sent to Lab" }]), WHO, m.deps);
  check("conflict: 409, nothing written, Podio value returned", out.http === 409 && m.writes.length === 0 && /Send Field Sheet/.test(out.body.podio_now), JSON.stringify(out));
  check("conflict: audited as conflict", m.audit.get("req-00000001").status === "conflict");
}
/* 3 cancel = two fields; conflict on the second blocks both */
{
  const m = mkDeps(item(PLANNED));
  const out = await core.handle(req("cancel", [{ field: "generate-final-report", from: "Final Report not Generated", to: "*Event Canceled" }, { field: "generate-report", from: "Field Sheet/COC not Generated", to: "No Field Sheet Needed - Event Canceled" }]), WHO, m.deps);
  check("cancel: applied, final report status 6 then generate-report 8", out.http === 200 && m.writes.map(w => w.optionId).join(",") === "6,8", JSON.stringify(m.writes));
  const m2 = mkDeps(item(Object.assign({}, PLANNED, { "generate-report": "Generate Field Sheet/COC" })));
  const out2 = await core.handle(req("cancel", [{ field: "generate-final-report", from: "Final Report not Generated", to: "*Event Canceled" }, { field: "generate-report", from: "Field Sheet/COC not Generated", to: "No Field Sheet Needed - Event Canceled" }]), WHO, m2.deps);
  check("cancel: second field changed in Podio -> 409 and NO write at all", out2.http === 409 && m2.writes.length === 0, JSON.stringify(out2));
}
/* 4 never-allowed options and tampering */
{
  const m = mkDeps(item(PLANNED));
  const t1 = await core.handle(req("coc_confirmed", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "Send Field Sheet/COC to Laboratory" }], "req-tamper1"), WHO, m.deps);
  const t2 = await core.handle(req("send_final", [{ field: "send-final-report-to-client", from: "Report not sent", to: "Send final Report to Client" }], "req-tamper2"), WHO, m.deps);
  const t3 = await core.handle(req("coc_confirmed", [{ field: "send-report", from: "N/A", to: "Confirmed - COC Sent to Lab" }], "req-tamper3"), WHO, m.deps);
  check("Globiflow trigger option (Send Field Sheet/COC to Laboratory) refused", t1.http === 403 && t1.body.status === "denied");
  check("unknown action (send final report) refused", t2.http === 403 && t2.body.status === "denied");
  check("action from a state it isn't allowed from refused", t3.http === 403);
  check("refusals wrote nothing to Podio and were audited as denied", m.writes.length === 0 && ["req-tamper1", "req-tamper2", "req-tamper3"].every(k => m.audit.get(k).status === "denied"));
  ["Generate Field Sheet/COC", "Send Field Sheet/COC to Laboratory", "Generate Final Report", "Send final Report to Client", "Report Generated", "Report Sent to Client", "Invoiced", "Lab Results Loaded - Final Report Needed"].forEach(txt => {
    const used = Object.values(core.ACTIONS).some(list => list.some(c => c.to === txt));
    check("no action ever sets '" + txt + "'", !used);
  });
}
/* 5 switch off, not signed in, wrong app, Podio errors */
{
  const m = mkDeps(item(PLANNED), { off: true });
  const out = await core.handle(req("coc_na", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "N/A" }]), WHO, m.deps);
  check("server switch off: 403 disabled, no write, no audit row", out.http === 403 && out.body.status === "disabled" && m.writes.length === 0 && m.audit.size === 0);
  const m2 = mkDeps(item(PLANNED));
  const o2 = await core.handle(req("coc_na", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "N/A" }]), { ok: false }, m2.deps);
  check("not signed in as staff: 401, no write", o2.http === 401 && m2.writes.length === 0);
  const m3 = mkDeps(item(PLANNED, { app: { app_id: 21851342 } }));
  const o3 = await core.handle(req("coc_na", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "N/A" }]), WHO, m3.deps);
  check("item in another Podio app: refused", o3.http === 403 && m3.writes.length === 0);
  const m4 = mkDeps(item(PLANNED), { readFail: true });
  const o4 = await core.handle(req("coc_na", [{ field: "send-report", from: "Field Sheet/COC not sent", to: "N/A" }]), WHO, m4.deps);
  check("Podio read fails: 502, nothing written, audited error", o4.http === 502 && m4.writes.length === 0 && m4.audit.get("req-00000001").status === "error");
  const m5 = mkDeps(item(PLANNED), { writeFailAt: 1 });
  const o5 = await core.handle(req("cancel", [{ field: "generate-final-report", from: "Final Report not Generated", to: "*Event Canceled" }, { field: "generate-report", from: "Field Sheet/COC not Generated", to: "No Field Sheet Needed - Event Canceled" }]), WHO, m5.deps);
  check("second write fails: reported as partly updated and audited", o5.http === 502 && /partly/.test(o5.body.detail) && /after 1 of 2/.test(m5.audit.get("req-00000001").detail));
  check("item id must be the Podio item id, not a reference", /item id/.test(core.validate({ request_id: "req-00000009", item_id: "ENVSS-HAZ-AFM-0017889-002-20261202", action: "coc_na", changes: [] })));
}
const fails = results.filter(r => !r.ok).length;
console.log(fails ? fails + " FAILED of " + results.length : "ALL PASS (" + results.length + ")");
process.exit(fails ? 1 : 0);
