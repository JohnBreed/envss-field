/* ENVSS Field DRAFT (6 Dec 2026 AWST, NOT DEPLOYED): core of the afm-status-write edge function.
   Pure logic, no Deno / network APIs, so it is unit-tested in node with mocks (work/v48-24-afm/write.test.mjs).
   Rules:
     * Only the ACTIONS below (non-trigger options of Podio AFM Event app 21120412, read live 6 Dec 2026).
       Options that press a Globiflow "button" (generate / send COC, generate / send final report), office-only stages
       (Report Generated, Report Sent to Client, Invoiced) and the lab-script stage (Lab Results Loaded) are never allowed.
     * Server switch app_settings.afm_status_write must be 'on' (seeded 'off').
     * Idempotent on request_id (an offline replay never writes twice).
     * Podio wins: the item is re-read and every field must still hold the value the phone saw, else nothing is written.
     * Keyed by Podio item id; the item must be in app 21120412.
     * Every request is audited (received -> applied | conflict | denied | error); rows are never deleted. */
export const AFM_APP_ID = 21120412;
export const FIELDS = ["generate-report", "send-report", "generate-final-report", "send-final-report-to-client"];
export const NEVER = {
  "generate-report": ["Generate Field Sheet/COC"],
  "send-report": ["Send Field Sheet/COC to Laboratory"],
  "generate-final-report": ["Generate Final Report", "Lab Results Loaded - Final Report Needed", "Report Generated", "Report Sent to Client", "Invoiced"],
  "send-final-report-to-client": ["Send final Report to Client", "Confirmed - Report Sent to Client", "No Report Required", "Report not sent"]
};
export const ACTIONS = {
  coc_confirmed: [{ field: "send-report", from: ["Field Sheet/COC not sent"], to: "Confirmed - COC Sent to Lab" }],
  coc_na:        [{ field: "send-report", from: ["Field Sheet/COC not sent"], to: "N/A" }],
  cancel:        [{ field: "generate-final-report", from: ["Final Report not Generated"], to: "*Event Canceled" },
                  { field: "generate-report", from: ["Field Sheet/COC not Generated", ""], to: "No Field Sheet Needed - Event Canceled" }],
  undo_coc:      [{ field: "send-report", from: ["Confirmed - COC Sent to Lab", "N/A"], to: "Field Sheet/COC not sent" }],
  undo_cancel:   [{ field: "generate-final-report", from: ["*Event Canceled"], to: "Final Report not Generated" },
                  { field: "generate-report", from: ["No Field Sheet Needed - Event Canceled", ""], to: "Field Sheet/COC not Generated" }]
};

/* Podio item -> { field external_id: { fieldId, text, options:[{id,text,status}] } } */
export function podioFields(item) {
  const out = {};
  (item && item.fields || []).forEach(f => {
    if (!FIELDS.includes(f.external_id)) return;
    const v = (f.values || [])[0];
    const val = v && v.value ? v.value : null;
    out[f.external_id] = {
      fieldId: f.field_id,
      text: val && typeof val === "object" ? String(val.text || "") : "",
      options: ((f.config && f.config.settings && f.config.settings.options) || []).map(o => ({ id: o.id, text: o.text, status: o.status }))
    };
  });
  return out;
}

export function validate(req) {
  const r = req || {};
  if (!/^[A-Za-z0-9-]{8,80}$/.test(String(r.request_id || ""))) return "request_id missing";
  if (!/^\d{6,12}$/.test(String(r.item_id || ""))) return "item_id must be the Podio item id";
  const plan = ACTIONS[r.action];
  if (!plan) return "action not allowed";
  const changes = Array.isArray(r.changes) ? r.changes : [];
  if (changes.length !== plan.length) return "changes do not match the action";
  for (let i = 0; i < plan.length; i++) {
    const c = changes[i] || {}, p = plan[i];
    if (c.field !== p.field || c.to !== p.to) return "changes do not match the action";
    if (!p.from.includes(String(c.from == null ? "" : c.from))) return "action not allowed from " + (c.from || "(blank)");
    if ((NEVER[c.field] || []).includes(c.to)) return "that Podio option is never set from the app";
  }
  return "";
}

/* deps: { settingOn(): bool, audit: { get(id), insert(row), update(id, patch) }, podio: { getItem(id), setValue(itemId, fieldId, optionId) }, now() } */
export async function handle(req, who, deps) {
  const now = () => (deps.now ? deps.now() : new Date().toISOString());
  if (!who || !who.ok) return { http: 401, body: { status: "denied", detail: "Sign in with an @envss.com.au account." } };
  if (!(await deps.settingOn())) return { http: 403, body: { status: "disabled", detail: "Podio status changes are switched off on the server" } };
  const bad = validate(req);
  const prev = req && req.request_id ? await deps.audit.get(String(req.request_id)) : null;
  if (prev) return { http: prev.status === "applied" ? 200 : prev.status === "conflict" ? 409 : prev.status === "received" ? 202 : 403, body: { status: prev.status, detail: prev.detail || "", replay: true, podio_now: prev.podio_text_before || "" } };
  const base = {
    request_id: String(req && req.request_id || "x" + Date.now()), item_id: Number(req && req.item_id) || 0,
    field_external_id: (req && req.changes && req.changes[0] && req.changes[0].field) || "send-report",
    from_text: (req && req.changes || []).map(c => c.from || "").join(" | "), to_text: (req && req.changes || []).map(c => c.to || "").join(" | "),
    requested_by: who.email, device: String(req && req.device || "").slice(0, 200), app_version: String(req && req.app_version || "").slice(0, 20),
    queued_at: req && req.queued_at || null, status: "received", created_at: now()
  };
  if (bad) {
    await deps.audit.insert(Object.assign(base, { status: "denied", detail: bad, finished_at: now() }));
    return { http: 403, body: { status: "denied", detail: bad } };
  }
  await deps.audit.insert(base);
  let item;
  try { item = await deps.podio.getItem(Number(req.item_id)); }
  catch (e) { await deps.audit.update(base.request_id, { status: "error", detail: "Podio read failed: " + String(e && e.message || e).slice(0, 200), finished_at: now() }); return { http: 502, body: { status: "error", detail: "Podio could not be read; nothing was changed" } }; }
  if (!item || !item.app || Number(item.app.app_id) !== AFM_APP_ID) {
    await deps.audit.update(base.request_id, { status: "denied", detail: "not an AFM Event item", finished_at: now() });
    return { http: 403, body: { status: "denied", detail: "not an AFM Event item" } };
  }
  const pf = podioFields(item);
  const before = req.changes.map(c => (pf[c.field] ? pf[c.field].text : ""));
  const conflict = req.changes.some((c, i) => before[i] !== String(c.from || ""));
  const patchBase = { app_item_id: item.app_item_id || null, podio_text_before: before.join(" | "), podio_revision_before: item.current_revision != null ? item.current_revision : null };
  if (conflict) {
    await deps.audit.update(base.request_id, Object.assign(patchBase, { status: "conflict", detail: "Podio changed since the phone read it", finished_at: now() }));
    return { http: 409, body: { status: "conflict", detail: "Podio changed since the phone read it; Podio wins", podio_now: before.join(" | ") } };
  }
  const writes = [];
  for (const c of req.changes) {
    const f = pf[c.field];
    const opt = f && f.options.find(o => o.text === c.to && o.status !== "deleted");
    if (!f || !opt) {
      await deps.audit.update(base.request_id, Object.assign(patchBase, { status: "error", detail: "option not found in Podio: " + c.to, finished_at: now() }));
      return { http: 422, body: { status: "error", detail: "Podio option not found; nothing was changed" } };
    }
    writes.push({ fieldId: f.fieldId, optionId: opt.id, to: c.to });
  }
  let rev = null; const done = [];
  for (const w of writes) {
    try { const r = await deps.podio.setValue(Number(req.item_id), w.fieldId, w.optionId); rev = r && r.revision != null ? r.revision : rev; done.push(w.to); }
    catch (e) {
      await deps.audit.update(base.request_id, Object.assign(patchBase, { status: "error", to_option_id: w.optionId, podio_revision_after: rev,
        detail: "Podio write failed after " + done.length + " of " + writes.length + " change(s): " + String(e && e.message || e).slice(0, 200), finished_at: now() }));
      return { http: 502, body: { status: "error", detail: done.length ? "Podio partly updated (" + done.join(", ") + "); check the item" : "Podio write failed; nothing was changed" } };
    }
  }
  await deps.audit.update(base.request_id, Object.assign(patchBase, { status: "applied", to_option_id: writes[0].optionId, podio_revision_after: rev, detail: "", finished_at: now() }));
  return { http: 200, body: { status: "applied", revision: rev } };
}
