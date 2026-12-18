/**
 * ENVSS CoC send worker (Apps Script). v48.25.0: sends From fieldapp@envss.com.au (the ENVSS Field App address), Reply-To lab@envss.com.au.
 * Sends the queued emails in public.envss_coc_sends: the chain of custody to the lab, CoC error reports to John, and (v48.25.0) one-off
 * setup tests to fieldapp@ itself. Runs every minute once installTrigger has been run.
 *
 * Which account: the project runs as the Google account that installs the trigger. fieldapp@ must be that account's own address or a
 * verified Gmail "Send as" address on it (Gmail -> Settings -> Accounts -> Send mail as). The sent copy lands in that account's Sent folder.
 *
 * Safety rules:
 *  - AT MOST ONCE. A row is claimed (queued -> sending) with a conditional update before anything is sent. If a send succeeds but the
 *    "sent" update fails, the row stays "sending" and is never retried by itself (it goes "failed: check Sent mail" after 15 min).
 *  - Recipients are re-checked here as well as in the table: kind=send -> the lab only, kind=alert -> John only, kind=test -> fieldapp@ only,
 *    From fieldapp@ only. Cc: lab@ alone or (v48.32.2) lab@ + perth@envirolab.com.au, plus (v48.28, send rows) the Podio event item's Email-to-item address that the worker itself read. No Bcc.
 *  - If fieldapp@ is not this account's address or a verified Send-as, Gmail would silently send From the account's own address.
 *    This worker checks first and refuses to send otherwise.
 *  - The Supabase key is the Script Property coc-worker (a dedicated, revocable secret API key). Never in the app, the logs or git.
 *  - Never deletes anything.
 */
var SUPABASE_URL = "https://luyprcmjyruznluboyms.supabase.co";
var FROM_ADDR = "fieldapp@envss.com.au";   /* v48.25.0 (John t1120u); was lab@ */
var FROM_NAME = "ENVSS Field App";
var REPLY_TO = "lab@envss.com.au";          /* lab replies and receipts keep going to lab@ */
var ALLOWED_TO = { send: "ohlwa@mpl.com.au", alert: "john@envss.com.au", test: "fieldapp@envss.com.au" };
/* v48.28 (John t1394u, 14 Dec 2026): the CoC to the lab is also Cc'd to lab@. Alert and test rows never carry a Cc. */
var ALLOWED_CC = { send: "lab@envss.com.au" };
/* v48.32.2 (John, 18 Dec 2026 12:12 PM AWST): "Add Perth@envirolab.com.au as a Cc alongside lab@envss.com.au".
 * A send row's Cc may now be exactly lab@ alone (older app versions / queued rows), or exactly lab@,perth@envirolab.com.au (v48.32.2 app).
 * Anything else, any other order, or any extra address is refused. The Podio event item address is still appended after this check. */
var ALLOWED_CC_LISTS = { send: ["lab@envss.com.au", "lab@envss.com.au,perth@envirolab.com.au"] };
function ccAllowed_(kind, cc) {
  var list = ALLOWED_CC_LISTS[kind] || [];
  return list.indexOf(String(cc).toLowerCase()) >= 0;
}
/* v48.28 (John t1395u, 14 Dec 2026 5:28 PM): the CoC email is also copied to the Podio EVENT item (HYG Assessment Events or AFM Event) through that item's
 * generic "Email to item" address, so the email and its attachments land on the event item as a comment. Just before sending, the worker finds the event's
 * Podio item and reads its generic address (GET /email/contact/item_comment_app/item/{item_id}, read only). The address is added to the Cc header next to lab@.
 * Podio "app" sign-in (Script Properties, never in code): podio-client-id, podio-client-secret, and the app token of each event app:
 *   podio-hyg-events-app-token (HYG Assessment Events 24280319), podio-afm-events-app-token (AFM Event 21120412).
 * Missing properties, no Podio event, or a Podio error = the email still goes out with Cc lab@ only, and the row records why. */
var PODIO_API = "https://api.podio.com";
var PODIO_EVENT_APPS = [
  { appId: 24280319, token: "podio-hyg-events-app-token" },   /* HYG Assessment Events */
  { appId: 21120412, token: "podio-afm-events-app-token" }    /* AFM Event */
];
/* Tight pattern for a Podio "Email to item" address: one local part, a host under podio.com. Nothing else is ever added to Cc. */
var PODIO_MAIL_RE = /^[a-z0-9][a-z0-9._+-]{3,80}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+podio\.com$/;
var MAX_TRIES = 5;
var STUCK_MIN = 15;
var MAX_BYTES = 20 * 1024 * 1024;

function key_() {
  var k = PropertiesService.getScriptProperties().getProperty("coc-worker");
  if (!k) throw new Error("Script property coc-worker is not set. Create a Supabase secret API key named coc-worker and paste it there.");
  return k;
}

function sb_(method, path, body, prefer) {
  var k = key_();
  var headers = { apikey: k, Authorization: "Bearer " + k };
  if (prefer) headers.Prefer = prefer;
  var opts = { method: method, headers: headers, muteHttpExceptions: true };
  if (body != null) { opts.contentType = "application/json"; opts.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch(SUPABASE_URL + path, opts);
  var text = res.getContentText() || "", json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
  return { code: res.getResponseCode(), text: text, json: json, res: res };
}

function patch_(id, fields, extraFilter) {
  fields.updated_at = new Date().toISOString();
  return sb_("patch", "/rest/v1/envss_coc_sends?id=eq." + encodeURIComponent(id) + (extraFilter || ""), fields, "return=representation");
}

/** True when fieldapp@ is this account's own address (primary) or a verified Send-as alias on it. */
function aliasOk_() {
  var list = Gmail.Users.Settings.SendAs.list("me");
  var found = (list.sendAs || []).filter(function (s) { return String(s.sendAsEmail).toLowerCase() === FROM_ADDR; })[0];
  return !!found && (found.isPrimary === true || !found.verificationStatus || found.verificationStatus === "accepted");
}

function b64lines_(bytes) {
  var s = Utilities.base64Encode(bytes), out = [];
  for (var i = 0; i < s.length; i += 76) out.push(s.substr(i, 76));
  return out.join("\r\n");
}
function encWord_(s) { return /^[\x20-\x7e]*$/.test(s) ? s : "=?UTF-8?B?" + Utilities.base64Encode(Utilities.newBlob(s).getBytes()) + "?="; }
function safeName_(s) { return String(s || "file").replace(/[^\w.\- ]+/g, "_"); }

function buildMime_(row, files) {
  var b1 = "=_mixed_" + row.id, b2 = "=_alt_" + row.id, L = [];
  L.push("From: " + encWord_(FROM_NAME) + " <" + FROM_ADDR + ">");
  L.push("To: " + row.to_addr);
  if (row.cc_addr) L.push("Cc: " + row.cc_addr);
  L.push("Reply-To: " + (row.reply_to || REPLY_TO));
  L.push("Subject: " + encWord_(row.subject));
  L.push("X-ENVSS-Row: " + row.id);
  L.push("MIME-Version: 1.0");
  L.push("Content-Type: multipart/mixed; boundary=\"" + b1 + "\"", "");
  L.push("--" + b1, "Content-Type: multipart/alternative; boundary=\"" + b2 + "\"", "");
  L.push("--" + b2, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines_(Utilities.newBlob(row.body_text, "text/plain").getBytes()));
  if (row.body_html) L.push("--" + b2, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64lines_(Utilities.newBlob(row.body_html, "text/html").getBytes()));
  L.push("--" + b2 + "--", "");
  files.forEach(function (f) {
    L.push("--" + b1, "Content-Type: " + f.mime + "; name=\"" + safeName_(f.name) + "\"", "Content-Disposition: attachment; filename=\"" + safeName_(f.name) + "\"", "Content-Transfer-Encoding: base64", "", b64lines_(f.bytes));
  });
  L.push("--" + b1 + "--", "");
  return L.join("\r\n");
}

function fetchFile_(a) {
  var path = String(a.path).split("/").map(encodeURIComponent).join("/");
  var res = UrlFetchApp.fetch(SUPABASE_URL + "/storage/v1/object/" + encodeURIComponent(a.bucket) + "/" + path, { method: "get", headers: { apikey: key_(), Authorization: "Bearer " + key_() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error("attachment " + a.name + " not found (HTTP " + res.getResponseCode() + ")");
  var bytes = res.getBlob().getBytes();
  return { name: a.name, mime: a.mime || "application/octet-stream", bytes: bytes };
}

function failRow_(row, msg) { patch_(row.id, { status: "failed", message: String(msg).slice(0, 300) }); }

function sendOne_(row) {
  /* claim: only one runner can move queued -> sending */
  var c = patch_(row.id, { status: "sending", claimed_at: new Date().toISOString(), tries: (row.tries || 0) + 1 }, "&status=eq.queued");
  if (c.code >= 300 || !c.json || !c.json.length) return "not claimed";
  /* checks that cannot be fixed by retrying */
  if (String(row.from_addr).toLowerCase() !== FROM_ADDR) { failRow_(row, "from address is not " + FROM_ADDR); return "failed"; }
  if (String(row.to_addr).toLowerCase() !== ALLOWED_TO[row.kind]) { failRow_(row, "recipient not allowed for kind " + row.kind); return "failed"; }
  if (row.cc_addr && !ccAllowed_(row.kind, row.cc_addr)) { failRow_(row, "cc is not allowed (only " + ((ALLOWED_CC_LISTS[row.kind] || []).join(" or ") || "nobody") + " for kind " + row.kind + ")"); return "failed"; }   /* v48.32.2: lab@ alone or lab@ + perth@envirolab.com.au */
  var files, total = 0;
  try {
    files = (row.attachments || []).map(fetchFile_);
    files.forEach(function (f) { total += f.bytes.length; });
    if (total > MAX_BYTES) throw new Error("attachments are over 20 MB");
  } catch (e) {
    /* nothing has been sent yet: safe to retry later */
    var tries = row.tries || 0;
    if (tries + 1 >= MAX_TRIES) patch_(row.id, { status: "failed", message: String(e.message || e).slice(0, 300) });
    else patch_(row.id, { status: "queued", message: String(e.message || e).slice(0, 300), next_at: new Date(Date.now() + 2 * 60000 * (tries + 1)).toISOString() });
    return "retry";
  }
  /* v48.28: Podio event copy. Read-only lookups before the send; any problem leaves the Cc as it was (lab@ only). */
  var podioCc = null;
  if (row.kind === "send" && !row.cc_addr) podioCc = { status: "skipped", message: "row has no Cc lab@ (queued before v48.28), so no Podio copy was added" };
  else if (row.kind === "send") { try { podioCc = podioEventMail_(row); } catch (e) { podioCc = { status: "failed", message: String(e && e.message || e).slice(0, 300) }; } }
  var out = row;
  if (podioCc && podioCc.mail && row.cc_addr) out = Object.assign({}, row, { cc_addr: row.cc_addr + ", " + podioCc.mail });   /* the row Cc is lab@ (checked above); a row without Cc stays without the Podio copy too */
  var sent;
  try {
    if (!aliasOk_()) throw new Error(FROM_ADDR + " is not this account's address or a verified Send-as alias on it");
    sent = Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(buildMime_(out, files)) }, "me");
  } catch (e) {
    var t = row.tries || 0, m = String(e.message || e).slice(0, 300);
    /* the Gmail call itself failed, so nothing went out */
    if (t + 1 >= MAX_TRIES) patch_(row.id, { status: "failed", message: m });
    else patch_(row.id, { status: "queued", message: m, next_at: new Date(Date.now() + 5 * 60000 * (t + 1)).toISOString() });
    return "retry";
  }
  var u = patch_(row.id, { status: "sent", sent_at: new Date().toISOString(), gmail_message_id: sent && sent.id || null, gmail_thread_id: sent && sent.threadId || null, message: "" });
  if (u.code >= 300) Logger.log("SENT but could not mark row " + row.id + ": " + u.code + " " + u.text);
  /* v48.28: the Podio copy runs only after the email is sent and marked sent, in its own try/catch and its own updates: it can never undo or delay the send's status. */
  if (u.code < 300 && row.kind === "send" && podioCc) {
    try {
      var f = { podio_status: podioCc.mail ? "cc_added" : podioCc.status, podio_item_id: podioCc.itemId || null, podio_cc_addr: podioCc.mail || null,
                podio_message: podioCc.mail ? "" : String(podioCc.message || "").slice(0, 300), podio_at: new Date().toISOString() };
      var pr = patch_(row.id, f); if (pr.code >= 300) Logger.log("podio cc status not recorded for " + row.id + ": HTTP " + pr.code);
    } catch (e) { Logger.log("podio cc status " + row.id + ": " + String(e && e.message || e).slice(0, 200)); }
  }
  return "sent";
}

function failStuck_() {
  var cutoff = new Date(Date.now() - STUCK_MIN * 60000).toISOString();
  var r = sb_("get", "/rest/v1/envss_coc_sends?status=eq.sending&claimed_at=lte." + encodeURIComponent(cutoff) + "&select=id");
  (r.json || []).forEach(function (x) { patch_(x.id, { status: "failed", message: "stuck while sending: check the Sent folder of the worker account before sending again" }, "&status=eq.sending"); });
}

function processCocQueue() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    failStuck_();
    var now = new Date().toISOString();
    var res = sb_("get", "/rest/v1/envss_coc_sends?status=eq.queued&next_at=lte." + encodeURIComponent(now) + "&order=requested_at.asc&limit=5");
    if (res.code >= 300) throw new Error("queue read " + res.code + " " + res.text.slice(0, 160));
    (res.json || []).forEach(function (row) {
      try { sendOne_(row); } catch (e) { Logger.log("row " + row.id + ": " + (e && e.message || e)); }
    });
  } finally { lock.releaseLock(); }
}

/* ---------------- v48.28: copy of the CoC email to the Podio EVENT item (Email to item) ---------------- */
var podioTokens_ = {};
function podioProp_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ""; }
function podioAnyConfigured_() { return !!(podioProp_("podio-client-id") && podioProp_("podio-client-secret") && PODIO_EVENT_APPS.some(function (a) { return !!podioProp_(a.token); })); }
/* Podio "app" sign-in, one token per event app. Access tokens are held in memory for this run only and never logged. */
function podioToken_(app) {
  if (podioTokens_[app.appId]) return podioTokens_[app.appId];
  var res = UrlFetchApp.fetch(PODIO_API + "/oauth/token", { method: "post", muteHttpExceptions: true,
    payload: { grant_type: "app", app_id: String(app.appId), app_token: podioProp_(app.token), client_id: podioProp_("podio-client-id"), client_secret: podioProp_("podio-client-secret") } });
  var j = null; try { j = JSON.parse(res.getContentText() || "{}"); } catch (e) { j = null; }
  if (res.getResponseCode() !== 200 || !j || !j.access_token) throw new Error("Podio sign-in failed for app " + app.appId + " (HTTP " + res.getResponseCode() + ")");
  podioTokens_[app.appId] = j.access_token;
  return j.access_token;
}
function podioGet_(app, path) {
  var res = UrlFetchApp.fetch(PODIO_API + path, { method: "get", headers: { Authorization: "OAuth2 " + podioToken_(app) }, muteHttpExceptions: true });
  var text = res.getContentText() || "", body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  return { code: res.getResponseCode(), body: body };
}
function digits_(v) { var m = String(v == null ? "" : v).match(/^(\d{5,12})$/); return m ? m[1] : ""; }

/** The Podio item id of the event this CoC belongs to, or "". Events made from Podio have id "e-podio-<item>" (sometimes with a suffix such as -HAV);
 *  older events keep the Podio item in payload.podioItemId (hygiene) or payload.podioAfmItemId (AFM). Events never linked to Podio give "". */
function podioEventItemId_(row) {
  var m = String(row.event_id || "").match(/^e-podio-(\d{5,12})(?:-[A-Za-z0-9-]+)?$/);
  if (m) return m[1];
  if (!row.event_id) return "";
  var r = sb_("get", "/rest/v1/envss_events?id=eq." + encodeURIComponent(row.event_id) + "&select=id,payload");
  if (r.code >= 300 || !r.json || !r.json.length) return "";
  var pl = r.json[0].payload || {};
  return digits_(pl.podioItemId) || digits_(pl.podioAfmItemId);
}

/** Read-only. Returns { mail, itemId } when the event item's generic Email-to-item address was read and passed the pattern,
 *  otherwise { status: "skipped" | "failed", message, itemId }. Never throws for ordinary Podio problems. */
function podioEventMail_(row) {
  var itemId = podioEventItemId_(row);
  if (!itemId) return { status: "skipped", message: "event is not linked to a Podio event item" };
  if (!podioAnyConfigured_()) return { status: "skipped", itemId: itemId, message: "Podio event copy is not switched on (no Podio credentials on the worker, by design); sent with Cc lab@ only" };
  var lastErr = "";
  for (var i = 0; i < PODIO_EVENT_APPS.length; i++) {
    var app = PODIO_EVENT_APPS[i];
    if (!podioProp_(app.token)) continue;
    var it;
    try { it = podioGet_(app, "/item/" + itemId); } catch (e) { lastErr = String(e.message || e); continue; }
    if (it.code === 403 || it.code === 404 || it.code === 410) continue;   /* not in this app (or no access with this app token): try the other event app */
    if (it.code >= 300) { lastErr = "Podio item read HTTP " + it.code; continue; }
    var appId = it.body && it.body.app && Number(it.body.app.app_id);
    if (appId !== app.appId && PODIO_EVENT_APPS.some(function (a) { return a.appId === appId; })) continue;   /* an event item of the other event app: read it with that app's token */
    if (appId !== app.appId) return { status: "skipped", itemId: itemId, message: "event item is in Podio app " + appId + ", not a hygiene or AFM event app" };
    var c = podioGet_(app, "/email/contact/item_comment_app/item/" + itemId);
    if (c.code >= 300) return { status: "failed", itemId: itemId, message: "Podio email address read HTTP " + c.code };
    var mail = String(c.body && c.body.mail || "").trim().toLowerCase();
    if (!PODIO_MAIL_RE.test(mail)) return { status: "failed", itemId: itemId, message: "Podio returned an address that is not a Podio Email-to-item address" };
    return { mail: mail, itemId: itemId };
  }
  return { status: "failed", itemId: itemId, message: lastErr || "event item not readable with the hygiene or AFM event app token" };
}

/** Run from the editor after the Script Properties are set. Sends nothing and writes nothing: reads the 0019158 event item (hyg event 182)
 *  and its generic Email-to-item address, and logs only whether it looks like a Podio address (the address itself is logged for John to check). */
function checkPodio() {
  Logger.log("podio properties set: " + podioAnyConfigured_());
  var r = podioEventMail_({ event_id: "e-podio-3403697215" });
  Logger.log("0019158 event item 3403697215: " + (r.mail ? "address ok (" + r.mail + ")" : r.status + ": " + r.message));
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "processCocQueue") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("processCocQueue").timeBased().everyMinutes(1).create();
}

/** Run from the editor after setup. Sends nothing. Logs whether fieldapp@ can be used and whether the queue can be read. */
function checkSetup() {
  Logger.log("coc-worker key set: " + !!PropertiesService.getScriptProperties().getProperty("coc-worker"));
  Logger.log(FROM_ADDR + " usable as From on this account: " + aliasOk_());
  var r = sb_("get", "/rest/v1/envss_coc_sends?select=id&limit=1");
  Logger.log("queue readable: " + (r.code < 300) + " (HTTP " + r.code + ")");
}

/** v48.25.0: run from the editor once, after checkSetup, to queue ONE test email to fieldapp@ itself (nothing goes to the lab or to staff).
 *  The every-minute trigger then sends it; check fieldapp@'s inbox and the row's status (sent, with a Gmail message id). */
function queueTestSend() {
  var id = "ts_" + Utilities.getUuid();
  var row = {
    id: id, kind: "test", job_number: "0000000", event_code: "SETUP-TEST", from_addr: FROM_ADDR, to_addr: ALLOWED_TO.test, reply_to: REPLY_TO,
    subject: "[ENVSS Field] CoC sender setup test " + new Date().toISOString(),
    body_text: "Setup test from the ENVSS CoC send worker. Nothing was sent to the lab. You can ignore this email.",
    requested_by: "coc-worker setup test", app_version: "worker"
  };
  var r = sb_("post", "/rest/v1/envss_coc_sends", row, "return=minimal");
  Logger.log("test row " + id + " queued: " + (r.code < 300) + " (HTTP " + r.code + ")" + (r.code < 300 ? "" : " " + r.text.slice(0, 200)));
  return id;
}
