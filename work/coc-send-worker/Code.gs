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
 *    From fieldapp@ only. No Cc, no Bcc.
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
/* v48.28 (John t1394u, 14 Dec 2026): the CoC to the lab is also Cc'd to lab@. That is the ONLY Cc ever allowed (send rows only); alert and test rows never carry one. */
var ALLOWED_CC = { send: "lab@envss.com.au" };
/* v48.28: after a successful send, a copy of the CoC (xlsx + PDF) goes to the event's Podio project item. Podio "app" sign-in (Script Properties, never in code):
 *   podio-client-id, podio-client-secret, podio-occ-hygiene-app-token  (app id below). Missing properties = the copy is skipped and recorded, the email is unaffected. */
var PODIO_API = "https://api.podio.com";
var PODIO_APP_ID = "21851342";   /* Occ Hygiene: the project items (job numbers) live here */
var PODIO_MAX_TRIES = 3;
var PODIO_RETRY_HOURS = 24;
var PODIO_RETRY_WAIT_MIN = 3;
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
  if (row.cc_addr && String(row.cc_addr).toLowerCase() !== ALLOWED_CC[row.kind]) { failRow_(row, "cc is not allowed (only " + (ALLOWED_CC[row.kind] || "nobody") + " for kind " + row.kind + ")"); return "failed"; }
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
  var sent;
  try {
    if (!aliasOk_()) throw new Error(FROM_ADDR + " is not this account's address or a verified Send-as alias on it");
    sent = Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(buildMime_(row, files)) }, "me");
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
  if (u.code < 300 && row.kind === "send") { try { podioCopy_(Object.assign({}, row, { sent_at: new Date().toISOString() }), files); } catch (e) { Logger.log("podio copy " + row.id + ": " + String(e && e.message || e).slice(0, 200)); } }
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
    try { retryPodio_(); } catch (e) { Logger.log("podio retry: " + String(e && e.message || e).slice(0, 200)); }
  } finally { lock.releaseLock(); }
}

/* ---------------- v48.28: copy of the sent CoC to the Podio project item ---------------- */
var podioTokenCache_ = null;
function podioProp_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ""; }
function podioConfigured_() { return !!(podioProp_("podio-client-id") && podioProp_("podio-client-secret") && podioProp_("podio-occ-hygiene-app-token")); }
/* Podio "app" sign-in for the Occ Hygiene app. The access token is held in memory for this run only and never logged. */
function podioToken_() {
  if (podioTokenCache_) return podioTokenCache_;
  var res = UrlFetchApp.fetch(PODIO_API + "/oauth/token", { method: "post", muteHttpExceptions: true,
    payload: { grant_type: "app", app_id: PODIO_APP_ID, app_token: podioProp_("podio-occ-hygiene-app-token"), client_id: podioProp_("podio-client-id"), client_secret: podioProp_("podio-client-secret") } });
  var j = null; try { j = JSON.parse(res.getContentText() || "{}"); } catch (e) { j = null; }
  if (res.getResponseCode() !== 200 || !j || !j.access_token) throw new Error("Podio sign-in failed (HTTP " + res.getResponseCode() + ")");
  podioTokenCache_ = j.access_token;
  return podioTokenCache_;
}
function podioCall_(method, path, payload, json) {
  var o = { method: method, headers: { Authorization: "OAuth2 " + podioToken_() }, muteHttpExceptions: true };
  if (payload != null) { if (json) { o.contentType = "application/json"; o.payload = JSON.stringify(payload); } else o.payload = payload; }
  var res = UrlFetchApp.fetch(PODIO_API + path, o), text = res.getContentText() || "", body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
  if (res.getResponseCode() >= 300) throw new Error("Podio " + method.toUpperCase() + " " + path.replace(/\d+/g, "#") + " HTTP " + res.getResponseCode() + " " + String((body && (body.error_description || body.error)) || "").slice(0, 120));
  return body;
}
function podioItemId_(row) { var m = String(row.project_id || "").match(/^podio-(\d{5,12})$/); return m ? m[1] : ""; }
function podioStamp_(iso) { return Utilities.formatDate(new Date(iso), "Australia/Perth", "dd/MM/yyyy HH:mm") + " AWST"; }
function podioComment_(row) {
  var who = row.requested_by || "the field app", n = row.sample_count != null ? row.sample_count + " samples, " : "";
  return (row.resend_of ? "AMENDED chain of custody sent" : "Chain of custody sent") + " to MPL (" + row.to_addr + "), copy to " + (row.cc_addr || ALLOWED_CC.send) + ", " + podioStamp_(row.sent_at || new Date().toISOString())
    + " by " + who + ", " + n + "event " + row.event_code + ". Form 302 (xlsx and PDF) attached to this project.";
}
function podioPatch_(row, f) { var r = patch_(row.id, f); if (r.code >= 300) Logger.log("podio status not recorded for " + row.id + ": HTTP " + r.code); return r; }

/** Uploads the row's attachments to Podio, attaches them to the project item, adds the comment. Each stage is saved on the row, so a retry resumes
 *  where it stopped (a file is never uploaded or attached twice, the comment is never posted twice). Never throws; records done / failed / skipped. */
function podioCopy_(row, files) {
  var itemId = podioItemId_(row);
  if (!itemId) { podioPatch_(row, { podio_status: "skipped", podio_message: "event has no Podio project id" }); return "skipped"; }
  if (!podioConfigured_()) { podioPatch_(row, { podio_status: "skipped", podio_message: "Podio credentials are not set in the worker's Script Properties" }); return "skipped"; }
  var st = { files: (row.podio_file_ids || []).slice(), comment: row.podio_comment_id || null, tries: (row.podio_tries || 0) + 1 };
  podioPatch_(row, { podio_status: "pending", podio_item_id: itemId, podio_tries: st.tries });
  try {
    files = files || (row.attachments || []).map(fetchFile_);
    files.forEach(function (f) {
      var rec = st.files.filter(function (x) { return x.name === f.name; })[0];
      if (!rec) {
        var up = podioCall_("post", "/file/", { source: Utilities.newBlob(f.bytes, f.mime, f.name), filename: f.name }, false);
        if (!up || !up.file_id) throw new Error("Podio upload of " + f.name + " returned no file id");
        rec = { name: f.name, file_id: up.file_id, attached: false }; st.files.push(rec);
        podioPatch_(row, { podio_file_ids: st.files });
      }
      if (!rec.attached) {
        podioCall_("post", "/file/" + rec.file_id + "/attach", { ref_type: "item", ref_id: Number(itemId) }, true);
        rec.attached = true;
        podioPatch_(row, { podio_file_ids: st.files });
      }
    });
    if (!st.comment) {
      var c = podioCall_("post", "/comment/item/" + itemId + "/", { value: podioComment_(row) }, true);
      st.comment = c && c.comment_id || 0;
      podioPatch_(row, { podio_comment_id: st.comment });
    }
    podioPatch_(row, { podio_status: "done", podio_at: new Date().toISOString(), podio_message: "" });
    return "done";
  } catch (e) {
    podioPatch_(row, { podio_status: "failed", podio_message: String(e && e.message || e).slice(0, 300) });
    return "failed";
  }
}

/** Picks up Podio copies that failed or were interrupted (sent rows only, last 24 h, at most 3 tries each, 3 per run). */
function retryPodio_() {
  if (!podioConfigured_()) return;
  var since = new Date(Date.now() - PODIO_RETRY_HOURS * 3600000).toISOString(), settled = new Date(Date.now() - PODIO_RETRY_WAIT_MIN * 60000).toISOString();
  /* only rows whose last update is at least PODIO_RETRY_WAIT_MIN old: a copy that has just failed (or is mid-way) waits a few minutes before the next try */
  var res = sb_("get", "/rest/v1/envss_coc_sends?kind=eq.send&status=eq.sent&podio_status=in.(pending,failed)&podio_tries=lt." + PODIO_MAX_TRIES + "&sent_at=gte." + encodeURIComponent(since) + "&updated_at=lte." + encodeURIComponent(settled) + "&order=sent_at.asc&limit=3");
  if (res.code >= 300) return;   /* e.g. the v48.28 columns are not there yet: nothing to retry */
  (res.json || []).forEach(function (row) { try { podioCopy_(row, null); } catch (e) { Logger.log("podio retry " + row.id + ": " + String(e && e.message || e).slice(0, 200)); } });
}

/** Run from the editor after the Script Properties are set. Sends nothing and writes nothing: signs in to Podio and reads one item. */
function checkPodio() {
  Logger.log("podio properties set: " + podioConfigured_());
  var it = podioCall_("get", "/item/3403696490");   /* a project item in the Occ Hygiene app (0019158): read only */
  Logger.log("podio read ok, item " + (it && it.item_id));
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
