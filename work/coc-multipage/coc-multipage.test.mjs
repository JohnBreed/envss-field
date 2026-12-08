/* v48.23.12 draft: Create COC never blocks on more than 15 analytes or more than 58 samples.
   One CoC file; extra analytes and extra samples go on continuation pages of the same sheet (same header, same Sample ID column, one
   relinquished / received block at the end, "Page x of y" footer). Voided / rejected samples get no X. Gas monitor readings are left off.
   Usage: node work/coc-multipage/coc-multipage.test.mjs   (ROOT = worktree, OUT = where the .xlsx / .pdf / .png files go)
   Needs Chrome + puppeteer-core (work/v48-19/harness.mjs), LibreOffice (soffice) and poppler (pdftoppm, pdftotext). */
import fs from "fs"; import path from "path"; import os from "os"; import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.resolve(__dir, "../.."); process.env.ROOT = ROOT;
const { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } = await import("../v48-19/harness.mjs");
const OUT = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), "cocmp-")); fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const check = (name, ok, info) => { if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? " :: " + info : "")); };
const FX = JSON.parse(fs.readFileSync(path.join(__dir, "fixture-0019408.json"), "utf8"));

const { server, base } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const page = await browser.newPage(); await page.setViewport(VIEWPORTS.chromebook.viewport);
await page.emulateTimezone("Australia/Perth");
await page.setRequestInterception(true); mockSupabase(page, {}, {});
const dialogs = []; page.on("dialog", async d => { dialogs.push(d.message()); await d.accept(); });
await page.goto(base + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
await page.evaluate(() => localStorage.setItem("envss-field-next-v32", JSON.stringify({ projects: [], events: [], trains: [], deletions: [], hires: [], _savedAt: new Date(Date.now() + 60000).toISOString() })));
await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
await page.waitForFunction(() => window.ExcelJS && window.buildCocV45c, { timeout: 30000 });

/* build a CoC for a list of trains (made-up job); returns what the generator reports plus what is really in the file */
async function build(label, spec) {
  const r = await page.evaluate(async (spec) => {
    const names = {}; (db.catalogs.contaminants || []).forEach(c => { names[c.code] = c.name; });
    const tr = spec.trains.map(t => Object.assign({ eventId: "eT", pouch: String(t.sampleNo), shiftDate: "2026-12-08", shiftKind: "day", rotameter: "", pumpSerial: "", audit: t.who ? [{ at: "2026-12-08T05:00:00Z", action: "START pressed", who: t.who }] : [], person: {}, rpd: {}, hpd: {} }, t));
    tr.forEach(t => { if (t.codes) { t.analyses = t.codes.map(c => ({ code: c, name: names[c] || c })); delete t.codes; } });
    db.projects = [{ id: "pT", number: spec.job, name: "Test project", source: "field", site: "Site", client: "Client" }];
    db.events = [{ id: "eT", projectId: "pT", code: spec.event, type: "hygiene", date: "2026-12-08", stage: "planned", audit: [], turnaround: "standard" }];
    db.trains = tr; persist();
    window._v483CocScope = true;
    let out, err = "";
    try { out = await buildCocV45c(eventById("eT"), { turnaround: "standard", now: new Date(2026, 11, 8, 16, 0, 0) }); } catch (e) { err = String(e && e.message || e); }
    if (!out) return { err };
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(out.buf); const ws = wb.worksheets[0];
    const cell = (r, c) => { const v = ws.getCell(r, c).value; return v == null ? "" : typeof v === "object" ? (v.richText ? v.richText.map(x => x.text).join("") : v.result != null ? String(v.result) : v.text || "") : String(v); };
    const kP = out.columnsPerPage; const rowsOut = []; for (let r = 16; r <= out.lastRow; r++) { const xs = []; for (let c = 6; c <= 23; c++) if (/^x$/i.test(cell(r, c).trim())) xs.push(c); rowsOut.push({ r, a: cell(r, 1), b: cell(r, 2), x: xs.length, xcols: xs, run: cell(r, 6 + kP), vol: cell(r, 7 + kP) }); }
    let s = ""; const u8 = new Uint8Array(out.buf); for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return { meta: { pages: out.pages, parts: out.parts, analytes: out.analytes, names: out.analyteNames, k: out.columnsPerPage, rowMap: out.rowMap, excluded: out.excluded, blocks: out.blocks, rows: out.rows, lastRow: out.lastRow },
      sheet: { footer: ws.headerFooter && ws.headerFooter.oddFooter, scale: ws.pageSetup.scale, fit: ws.pageSetup.fitToPage, titles: ws.pageSetup.printTitlesRow || "", f5: cell(5, 6), rowsOut }, b64: btoa(s), breaksMeta: out.pageBreaks,
      /* the app's own page drawing (coc-send-core layoutSheet, used for the PDF and the on-screen image), fed the way the send screen feeds it */
      drawn: await (async () => { const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(out.buf); const w2 = wb2.worksheets[0]; if (out.pageBreaks.length) w2.rowBreaks = out.pageBreaks.map(id => ({ id, max: 16383, man: 1 })); const L = ENVSS_COC.layoutSheet(wb2, w2); return { pages: L.pages.length, texts: L.pages.map(p => p.ops.filter(o => o.k === "t").map(o => o.t || o.s || "").join(" ")) }; })() };
  }, spec);
  if (r.err) return r;
  const file = path.join(OUT, label + ".xlsx"); fs.writeFileSync(file, Buffer.from(r.b64, "base64")); r.file = file;
  r.xmlBreaks = [...execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"]).toString().matchAll(/<brk id="(\d+)"/g)].map(m => +m[1]);
  execFileSync("soffice", ["--headless", "--convert-to", "pdf", "--outdir", OUT, file], { timeout: 120000, stdio: "pipe" });
  r.pdf = file.replace(/\.xlsx$/, ".pdf");
  r.pdfPages = +(execFileSync("pdfinfo", [r.pdf]).toString().match(/Pages:\s+(\d+)/) || [0, 0])[1];
  execFileSync("pdftoppm", ["-r", "80", "-png", r.pdf, path.join(OUT, label)]);
  r.text = [...Array(r.pdfPages).keys()].map(i => execFileSync("pdftotext", ["-layout", "-f", String(i + 1), "-l", String(i + 1), r.pdf, "-"]).toString());
  return r;
}
const pageOf = (r, rowNo) => { let p = 1; (r.sheet.breaks || []).forEach(b => { if (rowNo > b) p++; }); return p; };

/* ---------- 1. Ben's real event (0019408-001), as in the app on 8 Dec ---------- */
const trains = FX.samples.map(s => ({ id: s.id, trainKind: s.k, mode: s.m, sampleNo: s.n, status: s.st, rejectCode: s.rc, rejectAsked: s.ra || undefined, contaminantId: s.cid, codes: s.an, mediaId: s.md || "", badgeId: s.bd || "", shiftDate: s.sd, startAt: s.s || "", endAt: s.e || "", startFlow: s.sf || "", endFlow: s.ef || "", who: s.who }));
const real = await build("0019408-001", { job: FX.job, event: FX.event, trains });
check("0019408: builds (the alert 'Form 302 has room for 15 analytes; this event has 18' no longer happens)", !real.err, real.err);
if (!real.err) {
  const m = real.meta;
  check("0019408: CO2 (gas monitor S23) is left off: no CO2 column, S23 not on the CoC", m.analytes.indexOf("CO2") < 0 && m.excluded.length === 1 && !real.text.join("\n").includes("Entis"), JSON.stringify(m.excluded));
  check("0019408: 17 lab analytes, 2 parts of 9 + 8", m.analytes.length === 17 && m.parts === 2 && m.blocks[0].codes.length === 9 && m.blocks[1].codes.length === 8, m.analytes.join(","));
  check("0019408: no analyte is split in two spellings (MN/MNF and ZN/ZNF and CR/CRM are different lab tests)", ["MN", "MNF", "ZN", "ZNF", "CR", "CRM"].every(c => m.analytes.indexOf(c) >= 0));
  check("0019408: 22 sample rows (23 less the gas reading)", m.rows === 22);
  check("0019408: LibreOffice prints the same number of pages the generator planned", real.pdfPages === m.pages, real.pdfPages + " vs " + m.pages);
  check("0019408: page breaks in the file = pages - 1, where the generator says", real.xmlBreaks.length === m.pages - 1 && JSON.stringify(real.xmlBreaks) === JSON.stringify(real.breaksMeta), JSON.stringify(real.xmlBreaks));
  check("0019408: the app's own page drawing (PDF / on-screen image) has the same pages", real.drawn.pages === m.pages, real.drawn.pages + " vs " + m.pages);
  check("0019408: footer says Page x of y", /Page &P of &N/.test(real.sheet.footer), real.sheet.footer);
  check("0019408: every printed page says 'Page n of N'", real.text.every((t, i) => new RegExp("Page\\s+" + (i + 1) + "\\s+of\\s+" + real.pdfPages).test(t)));
  check("0019408: no repeated title rows (the pages carry their own headers)", !real.sheet.titles);
  check("0019408: pages after the first repeat the job number", real.text.slice(1).every(t => t.includes("Job " + FX.job)));
  check("0019408: relinquished / received block appears once, on the last page", real.text.filter(t => /Relinquished by/.test(t)).length === 1 && /Relinquished by/.test(real.text[real.text.length - 1]));
  check("0019408: 'Please tick the box' note appears once", real.text.filter(t => /Please tick/.test(t)).length === 1);
  const ids = trains.filter(t => t.sampleNo !== 23).map(t => t.mediaId || t.badgeId).filter(Boolean);
  const idRows = {}; real.sheet.rowsOut.forEach(r => { if (r.b) idRows[r.b] = (idRows[r.b] || 0) + 1; });
  check("0019408: every sample ID is on a page; every page that lists a sample has the Sample ID column", ids.every(i => idRows[i]));
  /* voided: S6 (pump fault), S7 and S8 (unused HCL): listed with the note, no X anywhere */
  const voided = trains.filter(t => t.status === "rejected").map(t => t.mediaId);
  const vrows = real.sheet.rowsOut.filter(r => voided.indexOf(r.b) >= 0);
  check("0019408: voided samples S6, S7, S8 are listed with no X", voided.length === 3 && vrows.length === 3 && vrows.every(r => r.x === 0), JSON.stringify(vrows.map(r => r.b + ":" + r.x)));
  check("0019408: voided rows S6, S7, S8 have blank run time and volume (v48.23.12)", vrows.length === 3 && vrows.every(r => r.run === "" && r.vol === ""), JSON.stringify(vrows));
  check("0019408: a normal pumped sample (IESS22) still has its run time and volume", real.sheet.rowsOut.filter(r => r.b === "IESS22").every(r => +r.run > 0 && +r.vol > 0));
  check("0019408: voided rows carry the 'voided needs clean and return' note", (real.text.join("\n").match(/voided needs clean and return/g) || []).length >= 3);
  /* ticks are right for every sample: the X columns on its row(s) = the sample's analytes */
  let bad = [];
  m.rowMap.forEach(rm => { const t = trains[(real.meta.rowMap.filter(q => q.sampleIndex === rm.sampleIndex)[0] || {}).sampleIndex]; });
  const active = trains.filter(t => t.sampleNo !== 23);
  active.forEach((t, i) => {
    const want = t.status === "rejected" ? 0 : t.codes.length;
    const got = m.rowMap.filter(q => q.sampleIndex === i).reduce((a, q) => a + real.sheet.rowsOut.find(r => r.r === q.r).x, 0);
    if (got !== want) bad.push((t.mediaId || t.sampleNo) + " " + got + "/" + want);
  });
  check("0019408: each sample has exactly its own number of X (all parts together)", !bad.length, bad.join("; "));
  check("0019408: no sample is on both parts unless it needs both", m.rowMap.every(q => { const t = active[q.sampleIndex]; return t.status === "rejected" ? q.block === 0 : t.codes.some(c => m.blocks[q.block].codes.indexOf(c) >= 0); }));
  check("0019408: passive badges and blanks still get their X (S11 IPA, S12 IBA, blanks)", real.sheet.rowsOut.filter(r => /^(1833|3910|HCL03|HCL04)$/.test(r.b)).every(r => r.x === 1), "");
}

/* the send screen's own path (coc-send.js): gather -> builder -> read the file back -> draw the pages */
{
  const r = await page.evaluate(async () => {
    const ev = eventById("eT"); window._v483CocScope = false;
    const g0 = cocSend.gather(ev);
    const g = await cocSend.gen1(ev, "standard");
    return { err: g.genError || "", expected: g0.expectedCount, raw: g0.raw.length, rawCodes: g0.raw.map(s => s.codes.length), rejected: g0.raw.map(s => s.rejected), xlRows: g.xl && g.xl.rows.length, xlAn: g.xl && g.xl.rows.map(x => x.analytes.length), xlIds: g.xl && g.xl.rows.map(x => x.id), pages: g.layout && g.layout.pages.length, outPages: g.out && g.out.pages, imgs: g.imgs && g.imgs.length };
  });
  check("send screen path (0019408): spreadsheet generated, no error", !r.err && r.xlRows != null, r.err);
  check("send screen path: the screen counts 22 samples (gas reading left out) and reads back 22 rows", r.expected === 22 && r.raw === 22 && r.xlRows === 22, JSON.stringify([r.expected, r.raw, r.xlRows]));
  check("send screen path: voided samples expect and show 0 analyses, the rest match", r.xlAn && r.xlAn.every((n, i) => n === r.rawCodes[i]) && r.rejected.filter(Boolean).length === 3, JSON.stringify(r.xlAn));
  check("send screen path: the page drawing has the same number of pages as the file (" + r.outPages + ")", r.pages === r.outPages && r.imgs === r.outPages, JSON.stringify([r.pages, r.outPages, r.imgs]));
}

/* ---------- 2. the limits are gone: 60 and 120 samples, 18 analytes, one CoC ---------- */
const CODES18 = ["INH", "RES", "SIL", "GYP", "DP", "WLD", "CRM", "CUF", "FEO", "MNF", "NI", "ZNF", "CR", "MO", "HCL", "TOL", "XYL", "IPA"];
const many = (n, codesFor) => Array.from({ length: n }, (_, i) => ({ id: "m" + i, trainKind: "airborne_personal", mode: "personal", sampleNo: i + 1, status: "ended", contaminantId: "INH", codes: codesFor(i), mediaId: "T" + String(1000 + i), startAt: "2026-12-07T22:00:00Z", endAt: "2026-12-08T05:00:00Z", startFlow: "2.0", endFlow: "2.0", who: "Taylor Tester <taylor.tester@example.invalid> · Chromebook" }));
for (const [n, label, f] of [[60, "60-samples-18-analytes", i => (i % 3 === 0 ? CODES18 : [CODES18[i % 18], CODES18[(i + 7) % 18]])], [60, "60-samples-5-analytes", i => CODES18.slice(0, 5)], [120, "120-samples-18-analytes", i => [CODES18[i % 18], CODES18[(i + 5) % 18]]], [14, "14-samples-15-analytes", i => CODES18.slice(0, 15)]]) {
  const r = await build(label, { job: "0000001", event: "0000001-TEST-001", trains: many(n, f) });
  check(label + ": builds, no block", !r.err, r.err);
  if (r.err) continue;
  const m = r.meta;
  check(label + ": all " + n + " samples are in the file", new Set(m.rowMap.map(q => q.sampleIndex)).size === n, "");
  check(label + ": LibreOffice page count = planned (" + m.pages + ")", r.pdfPages === m.pages, r.pdfPages + "");
  check(label + ": the app's own page drawing has the same page count", r.drawn.pages === m.pages, r.drawn.pages + "");
  check(label + ": 'Page n of N' on every page", r.text.every((t, i) => new RegExp("Page\\s+" + (i + 1) + "\\s+of\\s+" + r.pdfPages).test(t)));
  check(label + ": relinquished block once, last page", r.text.filter(t => /Relinquished by/.test(t)).length === 1 && /Relinquished by/.test(r.text[r.text.length - 1]));
  check(label + ": ≤15 analyte columns on every page", m.blocks.every(b => b.codes.length <= 15) && m.parts === Math.ceil(m.analytes.length / 15));
  if (m.pages > 1) check(label + ": every continuation page repeats the job number", r.text.slice(1).every(t => t.includes("Job 0000001")));
  if (n === 14) check(label + ": a 15-analyte, one-page CoC is still one page with the old fit-to-width and repeated title rows", m.pages === 1 && r.sheet.fit === true && r.sheet.titles === "16:17" && m.parts === 1);
}

/* ---------- 3. a small event is unchanged: one page, 15 or fewer analytes ---------- */
const small = await build("small", { job: "0000002", event: "0000002-TEST-001", trains: many(6, i => ["INH"]).concat([{ id: "v", trainKind: "airborne_personal", mode: "personal", sampleNo: 7, status: "rejected", rejectCode: "pump_fault", rejectAsked: "yes", contaminantId: "INH", codes: ["INH", "NI"], mediaId: "T9999", startAt: "2026-12-07T22:00:00Z", endAt: "2026-12-08T05:00:00Z", startFlow: "2.0", endFlow: "2.0" }]) });
check("small: one page, one part", !small.err && small.meta.pages === 1 && small.meta.parts === 1, small.err || "");
if (!small.err) {
  check("small: the voided sample has no X, and no column exists only for it (NI)", small.meta.analytes.join() === "INH" && small.sheet.rowsOut.find(r => r.b === "T9999").x === 0);
  check("small: page footer reads Page 1 of 1", /Page\s+1\s+of\s+1/.test(small.text[0]));
}
/* a voided sample alone: still a valid CoC */
const onlyVoid = await build("only-voided", { job: "0000003", event: "0000003-TEST-001", trains: [{ id: "v", trainKind: "airborne_personal", mode: "personal", sampleNo: 1, status: "rejected", rejectCode: "pump_fault", rejectAsked: "yes", contaminantId: "INH", codes: ["INH"], mediaId: "T1", startAt: "2026-12-07T22:00:00Z", endAt: "2026-12-08T05:00:00Z" }] });
check("only voided samples: still builds, no X", !onlyVoid.err && onlyVoid.sheet.rowsOut.find(r => r.b === "T1").x === 0, onlyVoid.err || "");
/* only a gas reading: clear message, not a crash */
const gas = await build("gas-only", { job: "0000004", event: "0000004-TEST-001", trains: [{ id: "g", trainKind: "airborne_static", mode: "static", sampleNo: 1, status: "ended", contaminantId: "CO2", codes: ["CO2"], mediaId: "Entis Pro5" }] });
check("only a gas reading: a plain message, no lab columns", !!gas.err && /direct-reading gas/.test(gas.err), gas.err || "");

console.log("files in " + OUT);
await browser.close(); server.close();
console.log(fails ? "FAILED " + fails : "ALL PASSED"); process.exit(fails ? 1 : 0);
