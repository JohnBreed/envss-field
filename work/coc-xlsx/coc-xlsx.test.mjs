/* fix/coc-xlsx tests. Builds the Form 302 COC with the app code (fixture data, made-up names) and checks it is a strictly valid .xlsx.
   Usage: node work/coc-xlsx/coc-xlsx.test.mjs   (ROOT defaults to this worktree; BEFORE=<worktree of main> adds a before/after compare)
   Needs: Chrome + puppeteer-core (work/v48-19/harness.mjs), python3 + openpyxl, LibreOffice (soffice), optional .NET 8 SDK for the
   Open XML SDK validator (VALIDATOR=<path to validator.dll>, built from Validator.Program.cs with DocumentFormat.OpenXml 3.1.0). */
import fs from "fs"; import path from "path"; import os from "os"; import { execFileSync } from "child_process"; import { createRequire } from "module";
import { fileURLToPath } from "url";
const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.ROOT || path.resolve(__dir, "../.."); process.env.ROOT = ROOT;
const { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } = await import("../v48-19/harness.mjs");
const { fixture } = await import("../v48-19/coc-fixture.mjs");
const require = createRequire(import.meta.url);
const F = require(path.resolve(__dir, "../../coc-xlsx-fix.js"));
const OUT = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), "cocx-")); fs.mkdirSync(OUT, { recursive: true });
const results = []; let fails = 0;
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info: info || "" }); if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info ? " :: " + info : "")); };

/* 1. unit: the four XML fixes */
check("sheetPr reordered", F.fixSheet('<sheetPr><pageSetUpPr fitToPage="1"/><outlinePr summaryBelow="1"/></sheetPr>') === '<sheetPr><outlinePr summaryBelow="1"/><pageSetUpPr fitToPage="1"/></sheetPr>');
check("font children in schema order", F.fixStyles('<font><color theme="1"/><family val="2"/><scheme val="minor"/><sz val="11"/><name val="Calibri"/><b/></font>') === '<font><b/><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>');
check("font with unknown child left alone", F.fixStyles('<font><x:odd/><sz val="1"/></font>') === '<font><x:odd/><sz val="1"/></font>');
check("editAs removed from oneCellAnchor only", F.fixDrawing('<xdr:oneCellAnchor editAs="oneCell"><a/></xdr:oneCellAnchor><xdr:twoCellAnchor editAs="oneCell">') === '<xdr:oneCellAnchor><a/></xdr:oneCellAnchor><xdr:twoCellAnchor editAs="oneCell">');
check("print area absolute, print titles untouched", F.fixWorkbook('<definedName name="_xlnm.Print_Area" localSheetId="0">&apos;Client&apos;!$A1:$W34</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">&apos;Client&apos;!$16:$17</definedName>')
  === '<definedName name="_xlnm.Print_Area" localSheetId="0">&apos;Client&apos;!$A$1:$W$34</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">&apos;Client&apos;!$16:$17</definedName>');

/* 2. browser builds: normal (JSZip loads) and offline-ish (JSZip blocked: model fix only) */
async function build(root, label, blockZip) {
  process.env.ROOT = root;
  const { server, base } = await serve();
  const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
  const page = await browser.newPage(); await page.setViewport(VIEWPORTS.pixel7.viewport);
  await page.setRequestInterception(true);
  mockSupabase(page, {}, {}); page.on("dialog", d => d.accept());
  const fx = fixture();
  fx.trains[0].comments = "Tom & Jerry <x> \u0007bell"; /* XML-special and a control character in a comment */
  await page.goto(base + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
  await page.evaluate(d => localStorage.setItem("envss-field-next-v32", JSON.stringify(d)), fx);
  await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
  await page.evaluate(d => { db.projects = d.projects; db.events = d.events; db.trains = JSON.parse(JSON.stringify(d.trains)); persist(); }, fx);
  const r = await page.evaluate(async (blockZip) => {
    if (blockZip) { window.JSZip = undefined; window.cocLoadJsZip = () => Promise.resolve(null); }   /* JSZip not available */
    window._v483CocScope = true;
    const out = await buildCocV45c(eventById("eC"), { turnaround: "standard", now: new Date(2026, 10, 28, 16, 0, 0) });
    const u8 = new Uint8Array(out.buf); let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    return { b64: btoa(s), tidy: window._cocXlsxTidy || "n/a" };
  }, !!blockZip);
  const file = path.join(OUT, label + ".xlsx"); fs.writeFileSync(file, Buffer.from(r.b64, "base64"));
  await browser.close(); server.close(); process.env.ROOT = ROOT;
  return { file, tidy: r.tidy };
}
/* mode: "clean" (fixed build), "fallback" (fixed, JSZip missing: root cause fixed, logo anchor still ExcelJS-style), "before" (bug reproduced) */
function validate(file, label, mode) {
  const expectSdkClean = mode === "clean";
  const bytes = fs.readFileSync(file);
  check(label + ": zip signature", bytes.slice(0, 4).toString("hex") === "504b0304");
  let t = ""; try { t = execFileSync("unzip", ["-t", file]).toString(); } catch (e) { t = String(e.stdout || e); }
  check(label + ": unzip -t", /No errors detected/.test(t));
  const ct = execFileSync("unzip", ["-p", file, "\\[Content_Types\\].xml"]).toString();
  check(label + ": content types", /spreadsheetml\.sheet\.main\+xml/.test(ct) && /worksheet\+xml/.test(ct) && /styles\+xml/.test(ct));
  const xmlNames = execFileSync("unzip", ["-Z1", file]).toString().split("\n").filter(n => /\.(xml|rels)$/.test(n));
  const ctrl = xmlNames.filter(n => /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(execFileSync("unzip", ["-p", file, n.replace(/[\[\]]/g, "\\$&")]).toString("utf8")));
  check(label + ": no control characters in XML", !ctrl.length, ctrl.join(","));
  const sheetPr = (execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"]).toString().match(/<sheetPr>.*?<\/sheetPr>/) || [""])[0];
  const orderOk = !/pageSetUpPr.*outlinePr/.test(sheetPr);
  check(label + (mode === "before" ? ": sheetPr out of order (bug reproduced)" : ": sheetPr order"), mode === "before" ? !orderOk : orderOk, sheetPr);
  let logo = -1;
  try { logo = +execFileSync("python3", ["-c", "import openpyxl,sys,warnings;warnings.filterwarnings('ignore');wb=openpyxl.load_workbook(sys.argv[1]);ws=wb.worksheets[0];assert wb.sheetnames==['Client'];print(len(ws._images))", file]).toString().trim(); }
  catch (e) { check(label + ": openpyxl load", false, String(e.stderr || e).split("\n").slice(-2).join(" ")); }
  if (logo >= 0) check(label + ": openpyxl load" + (mode === "clean" ? " + logo read" : " (logo dropped: editAs on oneCellAnchor)"), mode === "clean" ? logo === 1 : logo === 0, "images " + logo);
  try { const od = fs.mkdtempSync(path.join(os.tmpdir(), "lo-")); execFileSync("soffice", ["--headless", "--convert-to", "pdf", "--outdir", od, file], { timeout: 90000, stdio: "pipe" });
    const pdf = path.join(od, path.basename(file).replace(/\.xlsx$/, ".pdf")); check(label + ": LibreOffice converts", fs.existsSync(pdf) && fs.statSync(pdf).size > 5000); }
  catch (e) { check(label + ": LibreOffice converts", false, String(e).slice(0, 200)); }
  const v = process.env.VALIDATOR;
  if (v && fs.existsSync(v)) {
    let o = ""; try { o = execFileSync("dotnet", [v, file]).toString(); } catch (e) { o = String(e.stdout || e); }
    const errs = [...o.matchAll(/errors: (\d+)/g)].map(m => +m[1]);
    if (expectSdkClean) check(label + ": Open XML SDK validator (Office 2010 + 2019) clean", errs.length === 2 && errs.every(n => n === 0), o.split("\n").filter(l => /- /.test(l)).slice(0, 3).join(" | "));
    else check(label + (mode === "before" ? ": Open XML SDK validator flags the bug" : ": Open XML SDK validator still flags font order / editAs (JSZip missing)"), errs.some(n => n > 0), "errors " + errs.join("/"));
  }
}
if (process.env.BUILD_ONLY) { const r = await build(ROOT, process.env.BUILD_ONLY, false); console.log("BUILT " + JSON.stringify(r)); process.exit(0); }
const a = await build(ROOT, "after", false);
check("after: tidy step ran", a.tidy === "ok", a.tidy); validate(a.file, "after", "clean");
const off = await build(ROOT, "after-nojszip", true);
check("no-JSZip fallback: tidy skipped, file still made", /skipped|failed/.test(off.tidy), off.tidy); validate(off.file, "after-nojszip", "fallback");
if (process.env.BEFORE) {
  const o1 = execFileSync("node", [fileURLToPath(import.meta.url)], { env: Object.assign({}, process.env, { ROOT: process.env.BEFORE, BUILD_ONLY: "before", OUT }) }).toString();
  const b = JSON.parse(o1.match(/BUILT (.*)/)[1]);
  validate(b.file, "before", "before");
  let o = ""; try { o = execFileSync("python3", [path.join(__dir, "compare.py"), b.file, a.file]).toString(); } catch (e) { o = String(e.stdout || e); }
  const cellsSame = !/cells differ|merges differs|pa differs|pt differs|fit differs|cols differs|rows differs|title differs/.test(o);
  check("before vs after: same cells, styles, merges, widths, heights, print setup (logo now readable)", cellsSame, o.trim().split("\n").join(" | "));
}
fs.writeFileSync(path.join(__dir, "test-results.json"), JSON.stringify({ when: new Date().toISOString(), out: OUT, fails, results }, null, 1));
console.log(fails ? fails + " FAILED" : "ALL PASS (" + results.length + ")"); process.exit(fails ? 1 : 0);
