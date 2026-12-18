/* v48.32.2 (John, 18 Dec 2026 12:12 PM AWST): CoC sends are Cc'd to lab@envss.com.au AND perth@envirolab.com.au.
   Supabase is mocked in memory and *.supabase.co is mapped to a dead port: NO real email, NO production writes. The worker runs in a Node vm with Gmail/Supabase mocked.
   Usage: ROOT=<repo> node work/v48-32-2-coc-cc-perth/cc-perth.test.mjs [chromebook]      (browser part always uses the Chromebook viewport) */
import fs from "fs"; import path from "path"; import vm from "vm";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION, root } from "../v48-19/harness.mjs";
import { TOMORROW, fixture } from "../v48-19/coc-fixture.mjs";
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? "PASS" : "FAIL") + "  " + name + (detail && !ok ? " — " + String(detail).slice(0, 600) : "")); }
const PAIR = "lab@envss.com.au,perth@envirolab.com.au";

/* ---------------- app (Chromebook Chrome) ---------------- */
{
  const { server, base: url } = await serve();
  const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
  const vp = "chromebook";
  async function boot(fx) {
    const ctx = browser.createBrowserContext ? await browser.createBrowserContext() : await browser.createIncognitoBrowserContext();
    const page = await ctx.newPage(); page.errs = []; page.on("pageerror", e => page.errs.push(String(e)));
    await page.setViewport(VIEWPORTS[vp].viewport); await page.setUserAgent(VIEWPORTS[vp].ua);
    await page.setRequestInterception(true); const store = {}; page.store = store; page.mlog = mockSupabase(page, store, {});
    await page.goto(url + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
    await page.evaluate(d => { localStorage.setItem("envss-field-next-v32", JSON.stringify(d)); }, fx);
    await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
    await page.evaluate(d => { db.projects = d.projects; db.events = d.events; db.trains = JSON.parse(JSON.stringify(d.trains)); db.catalogs = Object.assign(db.catalogs || {}, d.catalogs); persist(); }, fx);
    await sleep(200); return page;
  }
  const tbl = (page, t) => [...(page.store[t] || new Map()).values()];
  const txt = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : null; }, sel);
  async function setVal(page, sel, v) { await page.evaluate((s, x) => { const e = document.querySelector(s); e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, sel, v); }
  async function waitChecks(page) { await page.waitForFunction(() => { const s = cocSend.state(); return s && s.r && !s.busy; }, { timeout: 30000 }); await sleep(250); }
  async function openScreen(page) { await page.evaluate(() => openEvent("eC")); await sleep(500); await page.click("#cocSendOpen"); await waitChecks(page); }
  async function fillCollection(page) { await setVal(page, "#csDate", TOMORROW); await setVal(page, "#csFrom", "09:00"); await setVal(page, "#csTo2", "12:00"); await sleep(700); await waitChecks(page); }

  const page = await boot(fixture());
  const ver = await page.evaluate(() => ({ v: APP_VERSION, core: window.ENVSS_COC && ENVSS_COC.VERSION, cc: ENVSS_COC.cfg().labCc }));
  check("chromebook: running v48.32.2", ver.v === "48.32.2", JSON.stringify(ver));
  check("coc-send-core default labCc is [lab@, perth@envirolab.com.au] (lowercase)", JSON.stringify(ver.cc) === JSON.stringify(["lab@envss.com.au", "perth@envirolab.com.au"]), JSON.stringify(ver.cc));
  await openScreen(page); await fillCollection(page);
  const ccTxt = await page.evaluate(() => (document.getElementById("csCc") || {}).textContent || "");
  check("confirm card shows both Cc addresses: 'lab@envss.com.au, perth@envirolab.com.au'", ccTxt === "lab@envss.com.au, perth@envirolab.com.au", ccTxt);
  const blocks = await page.evaluate(() => cocSend.state().r.blocks.map(b => b.id));
  check("no privacy block from the new Cc address (checks pass)", !blocks.includes("privacy") && blocks.length === 0, JSON.stringify(blocks));
  await page.evaluate(() => document.getElementById("csTick").click()); await sleep(200);
  await page.evaluate(() => document.getElementById("csGo").click()); await sleep(1800);
  const sends = tbl(page, "envss_coc_sends").filter(r => r.kind === "send");
  check("queued send row cc_addr = 'lab@envss.com.au,perth@envirolab.com.au'", sends.length === 1 && sends[0].cc_addr === PAIR, JSON.stringify(sends.map(r => r.cc_addr)));
  check("queued send row: To stays ohlwa@mpl.com.au, From fieldapp@, Reply-To lab@", sends[0] && sends[0].to_addr === "ohlwa@mpl.com.au" && sends[0].from_addr === "fieldapp@envss.com.au" && sends[0].reply_to === "lab@envss.com.au");
  check("no page errors (send)", page.errs.length === 0, page.errs.join(" | "));
  await page.close();

  /* alert row: error report to John, no Cc */
  const p2 = await boot(fixture());
  await p2.evaluate(() => { const v = window.volumeLitres; window.volumeLitres = t => { const x = v(t); return x == null ? x : x * 10; }; });
  await openScreen(p2); await fillCollection(p2);
  await p2.evaluate(() => document.getElementById("csFlagTick").click()); await sleep(200);
  await setVal(p2, "#csFlagText", "Sample 1 volume says 8400 L but it ran 420 min at 2.0 L/min, should be 840 L."); await sleep(150);
  await p2.evaluate(() => document.getElementById("csFlagSend").click()); await sleep(2200);
  const al = tbl(p2, "envss_coc_sends").filter(r => r.kind === "alert");
  check("alert row (error report) queued with no Cc", al.length === 1 && al[0].cc_addr == null, JSON.stringify(al.map(r => [r.kind, r.cc_addr])));
  check("no send row to the lab from the error report", tbl(p2, "envss_coc_sends").filter(r => r.kind === "send").length === 0);
  await p2.close();
  await browser.close(); server.close();
}

/* ---------------- worker (Code.gs in a vm, everything mocked) ---------------- */
{
  const src = fs.readFileSync(path.join(root, "work/coc-send-worker/Code.gs"), "utf8");
  /* mock world copied from work/coc-send-worker/worker.test.mjs */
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
  const ccLine = raw => ((raw.match(/^Cc: (.*)$/m) || [])[1] || "").trim();
  const attempt = (row, opts) => { const w = world(opts); const full = sendRow(row); w.add(full, filesFor(full)); w.run(); const r = w.rows.get(row.id); return { sent: w.sent, row: r, cc: ccLine(w.sent[0] || "") }; };

  let x = attempt({ id: "cs_1", cc_addr: "lab@envss.com.au" });
  check("worker: send row with Cc lab@ alone is still sent, Cc lab@", x.sent.length === 1 && x.row.status === "sent" && x.cc === "lab@envss.com.au", x.cc + " " + x.row.status + " " + x.row.message);
  x = attempt({ id: "cs_1", cc_addr: PAIR });
  check("worker: send row with Cc lab@,perth@envirolab.com.au is sent with exactly that Cc", x.sent.length === 1 && x.row.status === "sent" && x.cc === PAIR, x.cc + " " + x.row.status + " " + x.row.message);
  x = attempt({ id: "cs_1", cc_addr: "LAB@envss.com.au,Perth@Envirolab.com.au" });
  check("worker: the new Cc pair is accepted regardless of case", x.sent.length === 1 && x.row.status === "sent", x.row.status + " " + x.row.message);
  for (const bad of ["perth@envirolab.com.au", "perth@envirolab.com.au,lab@envss.com.au", "lab@envss.com.au, perth@envirolab.com.au", PAIR + ",tech@envss.com.au", "lab@envss.com.au,tech@envss.com.au", "lab@envss.com.au," + PAIR, "tech@envss.com.au"]) {
    x = attempt({ id: "cs_1", cc_addr: bad });
    check("worker: send row Cc " + JSON.stringify(bad) + " is refused, nothing sent", x.sent.length === 0 && x.row.status === "failed" && /cc is not allowed/.test(x.row.message || ""), x.row.status + " " + x.row.message);
  }
  x = attempt({ id: "al_1", kind: "alert", to_addr: "john@envss.com.au", cc_addr: PAIR });
  check("worker: an alert row carrying the new Cc pair is refused", x.sent.length === 0 && x.row.status === "failed", x.row.status);
  x = attempt({ id: "ts_1", kind: "test", to_addr: "fieldapp@envss.com.au", cc_addr: PAIR });
  check("worker: a test row carrying the new Cc pair is refused", x.sent.length === 0 && x.row.status === "failed", x.row.status);
  x = attempt({ id: "al_1", kind: "alert", to_addr: "john@envss.com.au", cc_addr: null });
  check("worker: an alert row with no Cc is sent with no Cc header", x.sent.length === 1 && x.cc === "", x.row.status + " " + x.cc);
  x = attempt({ id: "cs_1", cc_addr: PAIR, event_id: "e-podio-3403697215" }, { podio: true });
  check("worker: Podio event copy is still appended after the pair: Cc lab@, perth@, <event>@...podio.com", x.sent.length === 1 && x.cc === PAIR + ", ev182-abc123@some-weird-host.podio.com", x.cc + " " + x.row.status + " " + x.row.podio_status + " " + x.row.podio_message);
}

const f = results.filter(r => !r.ok).length;
console.log("\n" + (results.length - f) + " passed, " + f + " failed");
process.exit(f ? 1 : 0);
