/* ENVSS Field v48.23.1 (1 Dec 2026 AWST): sync load fix after the 1 Dec Supabase outage (8:15 am to 12:30 pm AWST).
   Before: every open app downloaded the whole of envss_events, envss_trains, envss_deletions, envss_hires and
   envss_fit_reports (fit reports twice) with every payload and audit trail (about 6.7 MB) every 8 seconds, with no
   "already running" check, no time limit and no back-off. When the database slowed, each phone stacked a new set of
   downloads every 8 s on top of the ones still hanging, which kept the small database pinned.
   Now (this file only; it is loaded last and wraps the existing functions, nothing else changes):
   1. One pull at a time. A pull asked for while one is running joins it instead of starting another.
   2. Light polls. Each poll asks for id + updated_at only (no payload), then downloads payloads only for rows that are
      new or whose updated_at changed. A full download still happens on the first pull after the app opens and every
      10 minutes, so nothing edited server-side without a new updated_at is missed for long.
      updated_at is set by the sending device, so "changed since" filtering is NOT used (a phone that was offline
      uploads with its older edit time); comparing each row's updated_at with the copy this device holds catches it.
   3. Time limits. Supabase data calls give up after 30 s (reads) / 60 s (writes) instead of hanging for minutes.
      A write that times out stays in the persisted send queue and is retried (the upsert is by id, so a retry of a
      write that did land is harmless). Photo uploads (storage) are not time-limited here.
   4. Back-off with jitter after a failed pull: 15 s, 30 s, 60 s, 2 min, then every 5 min (+/- 30 %), so 20 phones do
      not retry in step. "Sync now" skips the wait. Saves are never dropped: the send queue is untouched. */
(function () {
  "use strict";
  var root = window;
  if (root.__envssSyncLoad) return;
  root.__envssSyncLoad = "48.23.2";
  var DELTA = { envss_events: 1, envss_trains: 1, envss_deletions: 1, envss_fit_reports: 1, envss_hires: 1 };
  var COLL = { envss_events: "events", envss_trains: "trains", envss_deletions: "deletions", envss_fit_reports: "fitReports", envss_hires: "hires" };
  var T = root.__envssSyncTuning || {};   /* tests only: shorter timers */
  var FULL_EVERY = T.fullEvery || 10 * 60e3, READ_MS = T.readMs || 30e3, WRITE_MS = T.writeMs || 60e3, CHUNK = 40, BACKOFF = T.backoff || [15, 30, 60, 120, 300];
  var known = {};      /* table -> { id: updated_at } as last downloaded by this device */
  var fullAt = {};     /* table -> ms of the last full download */
  var stats = root.__envssSyncStats = { light: 0, full: 0, rows: 0, skipped: 0, joined: 0, timeouts: 0, failures: 0 };

  function hasFn(n) { return typeof root[n] === "function"; }
  if (!hasFn("sbFetch") || !hasFn("sbGet") || !hasFn("pullActivity")) { console.warn("[ENVSS] sync-load: base functions missing"); return; }

  /* 3. time limits on Supabase REST calls */
  var _sbFetch = root.sbFetch;
  root.sbFetch = sbFetch = async function (url, init) {
    var u = String(url || "");
    if (u.indexOf("/rest/v1/") < 0 || (init && init.signal) || typeof AbortController !== "function") return _sbFetch.apply(this, arguments);
    var method = String((init && init.method) || "GET").toUpperCase();
    var ms = method === "GET" || method === "HEAD" ? READ_MS : WRITE_MS;
    var ac = new AbortController();
    var t = setTimeout(function () { ac.abort(); }, ms);
    try { return await _sbFetch.call(this, url, Object.assign({}, init || {}, { signal: ac.signal })); }
    catch (e) {
      if (ac.signal.aborted) { stats.timeouts++; var err = new Error("timed out after " + Math.round(ms / 1000) + " s"); err.timeout = true; throw err; }
      throw e;
    } finally { clearTimeout(t); }
  };

  function pendingId(table, id) {
    try { return !!(root.syncState && root.syncState.pending && root.syncState.pending[COLL[table] + ":" + id]); } catch (e) { return false; }
  }
  function remember(table, rows) {
    var m = known[table] || (known[table] = {});
    (rows || []).forEach(function (r) { if (r && r.id != null && !pendingId(table, r.id)) m[r.id] = String(r.updated_at || ""); });
  }

  /* 2. light polls */
  var _sbGet = root.sbGet;
  /* v48.23.2: server change stamp. Once envss_* tables have server_updated_at (set by a database trigger, night run
     1 Dec 2026), each poll asks only for rows the SERVER changed since the last one (minus a 15 s overlap), so a phone that
     uploads late with an old edit time is still seen. The id + updated_at comparison still runs every 10 min as a safety
     net. If the column is missing (migration not run, or rolled back) this falls back to the v48.23.1 behaviour and
     checks again every 10 min, so the order of publishing and running the SQL does not matter. */
  var mark = {}, markStr = {}, stamp = {}, noStampAt = {}, OVERLAP = 15e3;   /* REST writes commit in ms; 15 s covers clock-to-commit gaps */
  stats.delta = 0; stats.stampMode = {};
  function noteStamps(table, rows) {
    var sm = stamp[table] || (stamp[table] = {});
    (rows || []).forEach(function (r) {
      if (!r || !r.server_updated_at) return;
      if (!pendingId(table, r.id)) sm[r.id] = String(r.server_updated_at);
      var ms = Date.parse(r.server_updated_at);
      if (ms && (!mark[table] || ms > mark[table] || (ms === mark[table] && String(r.server_updated_at) > (markStr[table] || "")))) { mark[table] = ms; markStr[table] = String(r.server_updated_at); }
    });
  }
  async function fullFetch(table, base, self) {
    var tryStamp = !noStampAt[table] || Date.now() - noStampAt[table] > FULL_EVERY;
    if (tryStamp) {
      var res = await root.sbFetch(base + "?select=id,payload,updated_at,server_updated_at", { headers: root.sbHeaders() });
      if (res.ok) { var rows = await res.json(); delete noStampAt[table]; stats.stampMode[table] = true; noteStamps(table, rows); if (mark[table] === undefined) mark[table] = 0; return rows; }
      if (res.status !== 400) throw new Error(table + " " + res.status);
      noStampAt[table] = Date.now(); stats.stampMode[table] = false; delete mark[table]; delete markStr[table];
    }
    return _sbGet.call(self, table);
  }
  async function compareFetch(table, base) {
    var res = await root.sbFetch(base + "?select=id,updated_at", { headers: root.sbHeaders() });
    if (!res.ok) throw new Error(table + " " + res.status);
    var list = await res.json();
    var m = known[table];
    var want = (list || []).filter(function (r) { return r && r.id != null && (m[r.id] !== String(r.updated_at || "") || pendingId(table, r.id)); }).map(function (r) { return String(r.id); });
    stats.light++;
    var out = [];
    var cols = stats.stampMode[table] ? "id,payload,updated_at,server_updated_at" : "id,payload,updated_at";
    for (var i = 0; i < want.length; i += CHUNK) {
      var ids = want.slice(i, i + CHUNK).map(function (id) { return '"' + id.replace(/"/g, "") + '"'; }).join(",");
      var r2 = await root.sbFetch(base + "?select=" + cols + "&id=in." + encodeURIComponent("(" + ids + ")"), { headers: root.sbHeaders() });
      if (!r2.ok) throw new Error(table + " " + r2.status);
      out.push.apply(out, (await r2.json()) || []);
    }
    return out;
  }
  async function deltaFetch(table, base) {
    /* overlap only while the newest change is recent (a write still committing); after that, strictly newer than the exact stamp */
    var since = !mark[table] ? "1970-01-01T00:00:00Z" : (Date.now() - mark[table] > 2 * OVERLAP ? markStr[table] : new Date(mark[table] - OVERLAP).toISOString());
    var res = await root.sbFetch(base + "?select=id,payload,updated_at,server_updated_at&server_updated_at=gt." + encodeURIComponent(since) + "&order=server_updated_at.asc", { headers: root.sbHeaders() });
    if (res.status === 400) { noStampAt[table] = Date.now(); stats.stampMode[table] = false; delete mark[table]; delete markStr[table]; return null; }   /* column gone: back to v48.23.1 */
    if (!res.ok) throw new Error(table + " " + res.status);
    var rows = (await res.json()) || [];
    var sm = stamp[table] || {};
    stats.delta++;
    return rows.filter(function (r) { return r && r.id != null && (sm[r.id] !== String(r.server_updated_at || "") || pendingId(table, r.id)); });
  }
  root.sbGet = sbGet = async function (table) {
    if (!DELTA[table] || arguments.length > 1) return _sbGet.apply(this, arguments);
    var c = root.sbCfg && root.sbCfg();
    if (!c) return _sbGet.apply(this, arguments);
    var base = c.supabaseUrl + "/rest/v1/" + table;
    var now = Date.now();
    var stampMode = mark[table] !== undefined;
    var due = !fullAt[table] || now - fullAt[table] > FULL_EVERY;
    if (!known[table] || root.__envssForceFull || (!stampMode && due)) {
      var all = await fullFetch(table, base, this);
      known[table] = {}; remember(table, all); fullAt[table] = Date.now(); stats.full++; stats.rows += (all || []).length;
      return all;
    }
    var out = [];
    if (stampMode) {
      var d = await deltaFetch(table, base);
      if (d === null) { var all2 = await fullFetch(table, base, this); known[table] = {}; remember(table, all2); fullAt[table] = Date.now(); stats.full++; return all2; }
      out = d;
      if (due) {   /* safety net */
        var seen = {}; out.forEach(function (r) { seen[r.id] = 1; });
        (await compareFetch(table, base)).forEach(function (r) { if (!seen[r.id]) out.push(r); });
        fullAt[table] = Date.now();
      }
    } else {
      out = await compareFetch(table, base);
    }
    remember(table, out); noteStamps(table, out); stats.rows += out.length;
    return out;
  };

  /* 1 + 4. one pull at a time, back-off with jitter after a failure */
  var _pull = root.pullActivity;
  var inflight = null, fails = 0, nextAt = 0, force = false;
  function delay(n) { var s = BACKOFF[Math.min(n - 1, BACKOFF.length - 1)] * 1000; return Math.round(s * (0.7 + Math.random() * 0.6)); }
  root.pullActivity = pullActivity = function () {
    var args = arguments;
    if (inflight) { stats.joined++; return inflight; }
    var f = force; force = false;
    if (!f && fails && Date.now() < nextAt) { stats.skipped++; return Promise.resolve(); }
    var before = root.syncState && root.syncState.lastPullAt;
    inflight = (async function () {
      try { return await _pull.apply(root, args); }
      finally {
        var pulled = !!(root.syncState && root.syncState.lastPullAt && root.syncState.lastPullAt !== before);
        var failed = !pulled && root._envssSync === "err";   /* a pull the app chose to skip (read-only tab, no config) is not a failure */
        if (!failed) { if (pulled) { fails = 0; nextAt = 0; } }
        else { fails++; stats.failures++; nextAt = Date.now() + delay(fails); try { if (root.syncState) root.syncState.nextPullAt = new Date(nextAt).toISOString(); } catch (e) {} }
        inflight = null;
      }
    })();
    return inflight;
  };
  document.addEventListener("click", function (e) { var b = e.target && e.target.closest && e.target.closest("#btnSyncNow"); if (b) { force = true; fails = 0; nextAt = 0; } }, true);
  root.addEventListener("online", function () { fails = 0; nextAt = 0; }, true);
})();
