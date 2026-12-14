/* Node tests for the CoC send worker (Code.gs) with Apps Script, Gmail and Supabase mocked in memory. Nothing is sent anywhere. */
import fs from "fs"; import vm from "vm"; import path from "path"; import { fileURLToPath } from "url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, "Code.gs"), "utf8");
const results = [];
/* fake Podio items: 0019158 hyg event 182 = 3403697215 (HYG Assessment Events), test AFM event 3339 = 3405460936 (AFM Event), project item 3403696490 (Occ Hygiene) */
const ITEMS = { "3403697215": { app: 24280319, mail: "Ev182-abc123@some-weird-host.podio.com" }, "3405460936": { app: 21120412, mail: "afm3339-xyz789@other-host.podio.com" }, "3403696490": { app: 21851342, mail: "proj-qqq111@host.podio.com" }, "3400000001": { app: 30888380, mail: "noise-aaa@host.podio.com" } };
function check(n, ok, d) { results.push({ name: n, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + n + (!ok && d ? " — " + String(d).slice(0, 600) : "")); }

function world(opts) {
  opts = opts || {};
  const rows = new Map(), files = new Map(), sent = [], logs = [], podio = [], order = [], events = new Map(Object.entries(opts.events || {})); let fileSeq = 100;
  const mk = (code, body) => ({ getResponseCode: () => code, getContentText: () => typeof body === "string" ? body : JSON.stringify(body), getBlob: () => ({ getBytes: () => Array.from(body) }) });
  const ctx = {
    Logger: { log: m => logs.push(String(m)) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === "coc-worker" && !opts.noKey) ? "test-secret" : (/^podio-/.test(k) && opts.podio) ? "podio-secret-" + k : null }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }) },
    Utilities: {
      base64Encode: b => Buffer.from(b).toString("base64"),
      base64EncodeWebSafe: s => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_"),
      newBlob: (s) => ({ getBytes: () => Array.from(Buffer.from(String(s), "utf8")) }),
      getUuid: () => "00000000-0000-4000-8000-000000000001",
      formatDate: (d, tz, f) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d).map(x => [x.type, x.value])); return f.replace("dd", p.day).replace("MM", p.month).replace("yyyy", p.year).replace("HH", p.hour).replace("mm", p.minute); }
    },
    Gmail: { Users: { Messages: { send: (res, me) => { if (opts.gmailFails) throw new Error("Gmail down"); const raw = Buffer.from(res.raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); sent.push(raw); order.push("gmail-send"); return { id: "msg" + sent.length, threadId: "th" + sent.length }; } }, Settings: { SendAs: { list: () => ({ sendAs: opts.noAlias ? [{ sendAsEmail: "developer@envss.com.au", isPrimary: true }, { sendAsEmail: "lab@envss.com.au", verificationStatus: "accepted" }] : opts.primary ? [{ sendAsEmail: "fieldapp@envss.com.au", isPrimary: true }] : opts.pending ? [{ sendAsEmail: "fieldapp@envss.com.au", verificationStatus: "pending" }] : [{ sendAsEmail: "developer@envss.com.au", isPrimary: true }, { sendAsEmail: "fieldapp@envss.com.au", verificationStatus: "accepted" }] }) } } } },
    UrlFetchApp: {
      fetch: (url, o) => {
        o = o || {}; const u = new URL(url), m = String(o.method || "get").toLowerCase();
        if (u.host === "api.podio.com") {
          const p = u.pathname, auth = (o.headers || {}).Authorization || "";
          if (p === "/oauth/token") { const form = new URLSearchParams(o.payload && typeof o.payload === "object" ? o.payload : String(o.payload || "")); podio.push({ m, p, app: form.get("app_id"), auth: "" }); order.push("podio-auth");
            if (opts.podioAuthFailApp && form.get("app_id") === opts.podioAuthFailApp) return mk(401, { error: "invalid_grant" }); return opts.podioAuthFails ? mk(401, { error: "invalid_grant", error_description: "bad credentials podio-secret-x" }) : mk(200, { access_token: "PODIO-ACCESS-TOKEN", token_type: "bearer" }); }
          if (auth !== "OAuth2 PODIO-ACCESS-TOKEN") return mk(401, { error: "unauthorized" });
          const rec = { m, p, payload: o.payload && typeof o.payload === "string" ? JSON.parse(o.payload) : o.payload }; podio.push(rec);
          const im = p.match(/^\/item\/(\d+)$/), em = p.match(/^\/email\/contact\/([a-z_]+)\/item\/(\d+)$/);
          if (m === "get" && im) { order.push("podio-item"); if (opts.podioItemHttp) return mk(opts.podioItemHttp, { error: "boom" }); const it = ITEMS[im[1]]; if (!it) return mk(404, { error: "not_found" }); return mk(200, { item_id: Number(im[1]), app: { app_id: it.app } }); }
          if (m === "get" && em) { order.push("podio-mail"); if (opts.podioMailHttp) return mk(opts.podioMailHttp, { error: "boom" }); const it = ITEMS[em[2]]; return mk(200, { name: "Comment on item", mail: opts.podioMail != null ? opts.podioMail : (it ? it.mail : null) }); }
          return mk(405, { error: "unexpected " + m + " " + p });
        }
        if (u.pathname.startsWith("/storage/v1/object/")) { const p = decodeURIComponent(u.pathname.replace("/storage/v1/object/", "")); return files.has(p) ? mk(200, files.get(p)) : mk(404, "{}"); }
        if (u.pathname.startsWith("/rest/v1/envss_events")) {
          order.push("events-read"); if (opts.eventsFail) return mk(403, { message: "permission denied" });
          const id = (u.searchParams.get("id") || "").replace(/^eq\./, ""); return mk(200, events.has(id) ? [events.get(id)] : []);
        }
        if (u.pathname.startsWith("/rest/v1/envss_coc_sends")) {
          const q = u.searchParams, f = r => { for (const [k, v] of q) { if (["select", "order", "limit"].includes(k)) continue; const [op, val] = [v.split(".")[0], v.slice(v.indexOf(".") + 1)]; const x = String(r[k] == null ? "" : r[k]); if (op === "eq" && x !== val) return false; if (op === "lte" && !(x <= val)) return false; if (op === "gte" && !(x >= val)) return false; if (op === "lt" && !(Number(x) < Number(val))) return false; if (op === "in" && val.slice(1, -1).split(",").indexOf(x) < 0) return false; } return true; };
          if (m === "get") { let a = [...rows.values()].filter(f); return mk(200, a.slice(0, +(q.get("limit") || 100))); }
          if (m === "post") { const body = JSON.parse(o.payload); if (rows.has(body.id)) return mk(409, "{}"); rows.set(body.id, Object.assign({ status: "queued", next_at: "2020-01-01T00:00:00Z", tries: 0, cc_addr: null, attachments: [] }, body)); return mk(201, ""); }
          if (m === "patch") { const hit = [...rows.values()].filter(f); const body = JSON.parse(o.payload); if (opts.noPodioCols && Object.keys(body).some(k => /^podio_/.test(k))) return mk(400, { message: "column does not exist" }); hit.forEach(r => Object.assign(r, body, { updated_at: body.updated_at || new Date().toISOString() })); return mk(200, hit); }
        }
        return mk(404, "{}");
      }
    }
  };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const add = (r, fs2) => { rows.set(r.id, Object.assign({ status: "queued", next_at: "2020-01-01T00:00:00Z", tries: 0, from_addr: "fieldapp@envss.com.au", kind: "send", to_addr: "ohlwa@mpl.com.au", cc_addr: null, reply_to: "lab@envss.com.au", requested_at: "2026-11-28T00:00:00Z", body_html: "<p>hi</p>", attachments: [] }, r)); (fs2 || []).forEach(f => files.set("field-exports/" + f.path, Buffer.from(f.data))); };
  return { ctx, rows, sent, logs, podio, order, add, run: () => vm.runInContext("processCocQueue()", ctx), files };
}
const att = (n, mime) => ({ name: n, mime, bucket: "field-exports", path: "g/0019358/0019358-001/coc-send/cs_1/" + n, bytes: 4 });
const sendRow = (o) => Object.assign({ id: "cs_1", subject: "ENVSS chain of custody 0019358-001 (5 samples)", body_text: "RESULTS REQUIRED IN ESDAT FORMAT\nHello", attachments: [att("a.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), att("a.pdf", "application/pdf")] }, o || {});
const filesFor = (r) => r.attachments.map(a => ({ path: a.path, data: "DATA" + a.name }));

{ const w = world(); w.add(sendRow(), filesFor(sendRow())); w.run();
  const r = w.rows.get("cs_1"), raw = w.sent[0] || "";
  check("send row: one email sent, row marked sent with gmail ids and time", w.sent.length === 1 && r.status === "sent" && r.gmail_message_id === "msg1" && !!r.sent_at, JSON.stringify(r));
  check("email headers (v48.25.0): From ENVSS Field App <fieldapp@>, To the lab only, Reply-To lab@, no Cc when the row has none", /From: ENVSS Field App <fieldapp@envss\.com\.au>/.test(raw) && /To: ohlwa@mpl\.com\.au/.test(raw) && /Reply-To: lab@envss\.com\.au/.test(raw) && !/^Cc:/m.test(raw) && !/^Bcc:/m.test(raw), raw.slice(0, 400));
  check("email has both attachments, base64 content intact", /filename="a\.xlsx"/.test(raw) && /filename="a\.pdf"/.test(raw) && raw.includes(Buffer.from("DATAa.pdf").toString("base64")), raw.slice(0, 900));
  check("email has plain + html parts and the row id header", /text\/plain/.test(raw) && /text\/html/.test(raw) && /X-ENVSS-Row: cs_1/.test(raw)); 
  w.run(); check("running again does not send it twice (at most once)", w.sent.length === 1); }
{ const w = world(); const rr = sendRow({ id: "al_1", kind: "alert", to_addr: "john@envss.com.au", subject: "[ENVSS Field] CoC error report", body_text: "TECH FLAG: SOMETHING LOOKS WRONG\nx", attachments: [att("p.pdf", "application/pdf"), att("p.png", "image/png")] });
  w.add(rr, filesFor(rr)); w.run(); check("alert row goes to john@ with PDF + PNG attached", w.sent.length === 1 && /To: john@envss\.com\.au/.test(w.sent[0]) && /p\.png/.test(w.sent[0]) && w.rows.get("al_1").status === "sent"); }
{ const w = world(); w.add(sendRow({ to_addr: "someone@example.com" }), filesFor(sendRow())); w.run(); check("a send row to any other address is refused and marked failed", w.sent.length === 0 && w.rows.get("cs_1").status === "failed" && /recipient not allowed/.test(w.rows.get("cs_1").message)); }
{ const w = world(); w.add(sendRow({ kind: "alert", to_addr: "ohlwa@mpl.com.au", tech_flag: {} }), filesFor(sendRow())); w.run(); check("an alert to the lab address is refused", w.sent.length === 0 && w.rows.get("cs_1").status === "failed"); }
{ const w = world(); w.add(sendRow({ from_addr: "developer@envss.com.au" }), filesFor(sendRow())); w.run(); check("a row not From fieldapp@ is refused (developer@)", w.sent.length === 0 && w.rows.get("cs_1").status === "failed"); }
{ const w = world(); w.add(sendRow({ cc_addr: "tech@envss.com.au" }), filesFor(sendRow())); w.run(); check("a row with a Cc is refused (tech email must never reach the lab)", w.sent.length === 0 && w.rows.get("cs_1").status === "failed"); }
{ const w = world(); w.add(sendRow(), []); w.run(); const r = w.rows.get("cs_1"); check("missing attachment: nothing sent, row goes back to queued with a later next_at", w.sent.length === 0 && r.status === "queued" && /not found/.test(r.message) && r.next_at > "2026-01-01" && r.next_at !== "2020-01-01T00:00:00Z", JSON.stringify(r)); }
{ const w = world({ gmailFails: true }); w.add(sendRow({ tries: 4 }), filesFor(sendRow())); w.run(); check("Gmail failure on the 5th try: row marked failed (not retried forever)", w.rows.get("cs_1").status === "failed" && /Gmail down/.test(w.rows.get("cs_1").message)); }
{ const w = world({ noAlias: true }); w.add(sendRow(), filesFor(sendRow())); w.run(); check("fieldapp@ not a verified Send-as alias: nothing sent (Gmail would otherwise send From the account's own address)", w.sent.length === 0 && /Send-as/.test(w.rows.get("cs_1").message || ""), JSON.stringify(w.rows.get("cs_1"))); }
{ const w = world(); w.add(sendRow({ id: "cs_9", status: "sending", claimed_at: new Date(Date.now() - 30 * 60000).toISOString() }), []); w.run(); check("a row stuck in 'sending' for 15+ min is marked failed, never re-sent", w.sent.length === 0 && w.rows.get("cs_9").status === "failed" && /Sent folder/.test(w.rows.get("cs_9").message)); }
{ const w = world({ noKey: true }); w.add(sendRow(), filesFor(sendRow())); let err = ""; try { w.run(); } catch (e) { err = String(e.message || e); } check("no coc-worker key: stops with a clear message", /coc-worker is not set/.test(err), err); }
{ const w = world(); w.add(sendRow({ id: "cs_a", subject: "Chain – AMENDED é" }), filesFor(sendRow())); w.run(); check("non-ASCII subject is RFC 2047 encoded", /Subject: =\?UTF-8\?B\?/.test(w.sent[0] || ""), (w.sent[0] || "").slice(0, 300)); }
{ const w = world(); w.add(sendRow({ from_addr: "lab@envss.com.au" }), filesFor(sendRow())); w.run(); check("v48.25.0: a row From lab@ (a version before 48.25) is refused, nothing sent", w.sent.length === 0 && w.rows.get("cs_1").status === "failed" && /from address/.test(w.rows.get("cs_1").message)); }
{ const w = world({ primary: true }); w.add(sendRow(), filesFor(sendRow())); w.run(); check("v48.25.0: worker running as fieldapp@ itself (primary address) sends", w.sent.length === 1 && w.rows.get("cs_1").status === "sent"); }
{ const w = world({ pending: true }); w.add(sendRow(), filesFor(sendRow())); w.run(); check("v48.25.0: fieldapp@ Send-as not yet verified (pending): nothing sent", w.sent.length === 0 && w.rows.get("cs_1").status === "queued"); }
{ const w = world(); const id = vm.runInContext("queueTestSend()", w.ctx); const r0 = w.rows.get(id); w.run(); const r = w.rows.get(id), raw = w.sent[0] || "";
  check("v48.25.0: queueTestSend queues one kind=test row to fieldapp@ and the worker sends it there only (nothing to the lab)", !!r0 && r0.kind === "test" && w.sent.length === 1 && /To: fieldapp@envss\.com\.au/.test(raw) && !/ohlwa@/.test(raw) && r.status === "sent", JSON.stringify(r)); }
{ const w = world(); w.add(sendRow({ kind: "test", to_addr: "ohlwa@mpl.com.au", attachments: [] }), []); w.run(); check("v48.25.0: a test row to the lab address is refused", w.sent.length === 0 && w.rows.get("cs_1").status === "failed"); }
{ const w = world(); w.add(sendRow({ kind: "other", to_addr: "fieldapp@envss.com.au", attachments: [] }), []); w.run(); check("v48.25.0: an unknown kind is refused", w.sent.length === 0 && w.rows.get("cs_1").status === "failed"); }
{ check("v48.25.0: worker code never deletes and never prints the key", !/"delete"|method:\s*"delete"|deleteRow|\.remove\(/i.test(src.replace(/ScriptApp\.deleteTrigger/g, "")) && !/Logger\.log\([^)]*key_\(\)/.test(src)); }

const age = (w, id) => { w.rows.get(id).updated_at = new Date(Date.now() - 10 * 60000).toISOString(); };
const PID = "podio-3403696490", cc = "lab@envss.com.au";
const podioRow = (o) => sendRow(Object.assign({ project_id: PID, cc_addr: cc, sample_count: 16, event_code: "0019158-DMIRS-SRS-001", requested_by: "jerico@envss.com.au", job_number: "0019158" }, o || {}));
/* ---- v48.28: Cc lab@ ---- */
{ const w = world(); w.add(podioRow(), filesFor(sendRow())); w.run(); const raw = w.sent[0] || "";
  check("v48.28: a send row with cc_addr lab@envss.com.au goes To the lab with Cc lab@ (and no Bcc)", w.sent.length === 1 && /^To: ohlwa@mpl\.com\.au\r?$/m.test(raw) && /^Cc: lab@envss\.com\.au\r?$/m.test(raw) && !/^Bcc:/m.test(raw) && w.rows.get("cs_1").status === "sent", raw.slice(0, 300)); }
{ const w = world(); w.add(sendRow({ cc_addr: "LAB@envss.com.au" }), filesFor(sendRow())); w.run(); check("v48.28: the Cc check ignores case", w.sent.length === 1); }
{ const w = world(); w.add(sendRow({ cc_addr: "lab@envss.com.au,tech@envss.com.au" }), filesFor(sendRow())); w.run(); check("v48.28: lab@ plus anyone else is refused (list is not allowed)", w.sent.length === 0 && w.rows.get("cs_1").status === "failed" && /cc is not allowed/.test(w.rows.get("cs_1").message)); }
{ const w = world(); w.add(sendRow({ cc_addr: "ohlwa@mpl.com.au" }), filesFor(sendRow())); w.run(); check("v48.28: any other single Cc address is refused", w.sent.length === 0 && w.rows.get("cs_1").status === "failed"); }
{ const rr = sendRow({ id: "al_1", kind: "alert", to_addr: "john@envss.com.au", cc_addr: "lab@envss.com.au", attachments: [] }); const w = world(); w.add(rr, []); w.run(); check("v48.28: an alert row can never carry a Cc, even lab@", w.sent.length === 0 && w.rows.get("al_1").status === "failed"); }
{ const rr = sendRow({ id: "ts_1", kind: "test", to_addr: "fieldapp@envss.com.au", cc_addr: "lab@envss.com.au", attachments: [] }); const w = world(); w.add(rr, []); w.run(); check("v48.28: a test row can never carry a Cc", w.sent.length === 0 && w.rows.get("ts_1").status === "failed"); }

/* ---- v48.28 (t1395u): Cc the Podio EVENT item's generic Email-to-item address ---- */
const ccLine = (raw) => ((raw.match(/^Cc: (.*)$/m) || [])[1] || "").trim();
const EV = "e-podio-3403697215", PODIO_EV = "ev182-abc123@some-weird-host.podio.com", PODIO_AFM = "afm3339-xyz789@other-host.podio.com";
const evRow = (o) => podioRow(Object.assign({ event_id: EV }, o || {}));
const mailGets = (w) => w.podio.filter(x => /^\/email\/contact\//.test(x.p));
{ const w = world({ podio: true }); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1"), raw = w.sent[0] || "";
  check("v48.28 Podio: hygiene event (0019158 event 182): Cc is lab@ plus the event item's generic address (lower-cased)", w.sent.length === 1 && ccLine(raw) === "lab@envss.com.au, " + PODIO_EV, ccLine(raw));
  check("v48.28 Podio: To stays the lab, From fieldapp@, Reply-To lab@, no Bcc", /^To: ohlwa@mpl\.com\.au\r?$/m.test(raw) && /From: ENVSS Field App <fieldapp@envss\.com\.au>/.test(raw) && /^Reply-To: lab@envss\.com\.au\r?$/m.test(raw) && !/^Bcc:/m.test(raw));
  check("v48.28 Podio: the generic address is read with GET /email/contact/item_comment_app/item/3403697215 (never the personal item_comment_user address)", mailGets(w).length === 1 && mailGets(w)[0].m === "get" && mailGets(w)[0].p === "/email/contact/item_comment_app/item/3403697215", JSON.stringify(mailGets(w)));
  check("v48.28 Podio: the Podio lookups happen BEFORE the email goes out", w.order.indexOf("podio-mail") >= 0 && w.order.indexOf("podio-mail") < w.order.indexOf("gmail-send"), w.order.join(","));
  check("v48.28 Podio: only read calls to Podio (no upload, attach, comment or field change)", w.podio.every(x => x.m === "get" || x.p === "/oauth/token"), JSON.stringify(w.podio.map(x => x.m + " " + x.p)));
  check("v48.28 Podio: the row records cc_added, the event item id and the address used; status sent; stored cc_addr stays lab@", r.status === "sent" && r.podio_status === "cc_added" && r.podio_item_id === "3403697215" && r.podio_cc_addr === PODIO_EV && r.cc_addr === "lab@envss.com.au", JSON.stringify(r));
  check("v48.28 Podio: both attachments still on the email", /filename="a\.xlsx"/.test(raw) && /filename="a\.pdf"/.test(raw));
  w.run(); check("v48.28 Podio: running again sends nothing more", w.sent.length === 1); }
{ const w = world({ podio: true }); const r0 = evRow({ event_id: "e-podio-3403697215-HAV" }); w.add(r0, filesFor(r0)); w.run();
  check("v48.28 Podio: a split event id (e-podio-<item>-HAV) resolves to the same Podio item", ccLine(w.sent[0] || "") === "lab@envss.com.au, " + PODIO_EV, ccLine(w.sent[0] || "")); }
{ const w = world({ podio: true, events: { "elqprfsp": { id: "elqprfsp", payload: { type: "fibre", podioAfmItemId: "3405460936" } } } }); const r0 = evRow({ event_id: "elqprfsp", event_code: "TEST-AFM" }); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: AFM event with a local id: Podio item read from envss_events payload.podioAfmItemId, Cc gets the AFM event address", ccLine(w.sent[0] || "") === "lab@envss.com.au, " + PODIO_AFM && r.podio_item_id === "3405460936" && r.podio_status === "cc_added", ccLine(w.sent[0] || "") + " " + JSON.stringify(r));
  check("v48.28 Podio: AFM item not readable with the hygiene token, read with the AFM app token (app 21120412)", w.podio.some(x => x.p === "/oauth/token" && x.app === "21120412"), JSON.stringify(w.podio.filter(x => x.p === "/oauth/token"))); }
{ const w = world({ podio: true, events: { "efvkz9zl": { id: "efvkz9zl", payload: { type: "hygiene", podioItemId: "3403697215" } } } }); const r0 = evRow({ event_id: "efvkz9zl" }); w.add(r0, filesFor(r0)); w.run();
  check("v48.28 Podio: older hygiene event with a local id: Podio item read from payload.podioItemId", ccLine(w.sent[0] || "") === "lab@envss.com.au, " + PODIO_EV, ccLine(w.sent[0] || "")); }
{ const w = world({ podio: true, events: { "eaukk9ii": { id: "eaukk9ii", payload: { type: "hygiene" } } } }); const r0 = evRow({ event_id: "eaukk9ii" }); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: event never linked to Podio: email sent with Cc lab@ only, recorded skipped, no Podio call", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.status === "sent" && r.podio_status === "skipped" && /not linked/.test(r.podio_message) && w.podio.length === 0, JSON.stringify(r)); }
{ const w = world({ podio: true, eventsFail: true }); const r0 = evRow({ event_id: "elqprfsp" }); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: envss_events not readable: email still sent with Cc lab@ only, skipped", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.status === "sent" && r.podio_status === "skipped", JSON.stringify(r)); }
{ const w = world(); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: Podio credentials not set: email sent with Cc lab@ only, skipped with a clear message", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.podio_status === "skipped" && /not switched on/.test(r.podio_message) && w.podio.length === 0, JSON.stringify(r)); }
{ const w = world({ podio: true, podioAuthFails: true }); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: Podio sign-in fails: email sent with Cc lab@ only, failed recorded, message has no credential", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.status === "sent" && r.podio_status === "failed" && /sign-in failed/.test(r.podio_message) && !/podio-secret/.test(r.podio_message), JSON.stringify(r)); }
for (const bad of ["evil@example.com", "x1234@podio.com.evil.com", "a b@host.podio.com", "ok1234@host.podio.com, evil@example.com", "abc@podio.com", "<x1234@host.podio.com>", ""]) {
  const w = world({ podio: true, podioMail: bad }); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: an address that fails the tight Podio pattern is never Cc'd: " + JSON.stringify(bad), w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.podio_status === "failed" && /not a Podio/.test(r.podio_message), ccLine(w.sent[0]) + " " + JSON.stringify(r.podio_message)); }
{ const w = world({ podio: true, podioMailHttp: 500 }); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: address read fails (HTTP 500): email sent with Cc lab@ only, failed recorded", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.podio_status === "failed" && /HTTP 500/.test(r.podio_message), JSON.stringify(r)); }
{ const w = world({ podio: true }); const r0 = evRow({ event_id: "e-podio-3400000001" }); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: an item in another app (e.g. noise event) is not copied: Cc lab@ only, skipped", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.podio_status === "skipped" && /not a hygiene or AFM/.test(r.podio_message) && mailGets(w).length === 0, JSON.stringify(r)); }
{ const w = world({ podio: true }); const r0 = evRow({ event_id: "e-podio-3403696490" }); w.add(r0, filesFor(r0)); w.run();
  check("v48.28 Podio: the project item (Occ Hygiene) is never used as the copy target", ccLine(w.sent[0] || "") === "lab@envss.com.au" && mailGets(w).length === 0); }
{ const w = world({ podio: true }); const r0 = evRow({ event_id: "e-podio-3499999999" }); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: deleted / unknown event item: email sent with Cc lab@ only, failed recorded", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && r.podio_status === "failed", JSON.stringify(r)); }
{ const w = world({ podio: true }); const r0 = evRow({ event_id: "e-podio-3403697215/../1" }); w.add(r0, filesFor(r0)); w.run();
  check("v48.28 Podio: a malformed event id never reaches Podio", w.sent.length === 1 && ccLine(w.sent[0]) === "lab@envss.com.au" && !w.podio.some(x => /\/item\/|contact/.test(x.p)), JSON.stringify(w.podio)); }
{ const w = world({ podio: true }); const r0 = podioRow({ event_id: EV, cc_addr: null }); w.add(r0, filesFor(r0)); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: a send row with no Cc (queued before v48.28) is sent as before, no Podio copy, skipped", w.sent.length === 1 && !/^Cc:/m.test(w.sent[0]) && r.podio_status === "skipped" && w.podio.length === 0, JSON.stringify(r)); }
{ const w = world({ podio: true }); const a = sendRow({ id: "al_9", kind: "alert", to_addr: "john@envss.com.au", event_id: EV, attachments: [] }); w.add(a, []); const t = sendRow({ id: "ts_9", kind: "test", to_addr: "fieldapp@envss.com.au", event_id: EV, attachments: [] }); w.add(t, []); w.run();
  check("v48.28 Podio: alert and test rows never look up or Cc Podio", w.sent.length === 2 && w.podio.length === 0 && w.sent.every(x => !/^Cc:/m.test(x) && !/podio\.com/.test(x))); }
{ const w = world({ podio: true, noPodioCols: true }); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); w.run(); const r = w.rows.get("cs_1");
  check("v48.28 Podio: DB migration not applied yet (podio_ columns missing): email sent once, marked sent, Cc includes the event address", w.sent.length === 1 && r.status === "sent" && ccLine(w.sent[0]) === "lab@envss.com.au, " + PODIO_EV); }
{ const w = world({ podio: true }); const r0 = evRow(); w.add(r0, filesFor(r0)); w.run(); const dump = w.logs.join("|") + JSON.stringify(w.rows.get("cs_1")) + JSON.stringify(w.podio);
  check("v48.28 Podio: no key or token appears in the logs, the row or the recorded Podio requests", !/test-secret|podio-secret|PODIO-ACCESS-TOKEN/.test(dump), dump.slice(0, 200)); }
{ check("v48.28 Podio: worker makes no Podio write, upload, comment or delete call", !/podio\.com" \+ "\/file|"\/file\/|"\/comment\/|method:\s*"(put|post|delete)"/i.test(src.replace(/UrlFetchApp\.fetch\(PODIO_API \+ "\/oauth\/token", \{ method: "post"/, "")) && !/podioCall_/.test(src)); }
{ const w = world({ podio: true }); const out = vm.runInContext("checkPodio()", w.ctx); void out;
  check("v48.28 Podio: checkPodio() only reads (no email, no row change)", w.sent.length === 0 && w.podio.every(x => x.m === "get" || x.p === "/oauth/token") && w.logs.some(l => /address ok/.test(l)), w.logs.join("|")); }

const f = results.filter(r => !r.ok); console.log("\n" + (results.length - f.length) + " passed, " + f.length + " failed"); process.exit(f.length ? 1 : 0);
