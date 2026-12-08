/* John 8 Dec 2026 (t1072u): analysis types must NOT be marked X when a sample is voided / rejected.
   Builds the Form 302 CoC with the app's own code (fixture data, made-up names; Supabase mocked and dead-ported: no email, no DB writes)
   and the CoC send checks, then reads the spreadsheet back.
   Usage: ROOT=<worktree> node work/coc-void-no-x/coc-void-no-x.test.mjs   (needs Chrome + puppeteer-core at /tmp/pw, python3 openpyxl) */
import fs from "fs"; import path from "path"; import os from "os"; import { execFileSync } from "child_process"; import { fileURLToPath } from "url";
const __dir = path.dirname(fileURLToPath(import.meta.url));
process.env.ROOT = process.env.ROOT || path.resolve(__dir, "../..");
const { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } = await import("../v48-19/harness.mjs");
const { fixture, H } = await import("../v48-19/coc-fixture.mjs");
const results = []; let fails = 0;
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info: info || "" }); if (!ok) fails++; console.log((ok ? "PASS " : "FAIL ") + name + (info && !ok ? " :: " + info : "")); };
const OUT = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), "covoid-")); fs.mkdirSync(OUT, { recursive: true });
/* fixture: s4 is rejected (rejectCode + rejectAsked), plus every other way a sample can be voided, plus a not-used one */
const fx = fixture({ extraTrains: [
  H("s5", 5, { contaminantId: "RES", status: "rejected", rejectCode: "pump_fault", rejectAsked: "yes", endAt: "", endFlow: "" }),      /* like 0019454 IESS18 / IESS106 */
  H("s6", 6, { status: "fault", endAt: "", endFlow: "", rejectCode: "pump_fault" }),
  H("s7", 7, { rejectAsked: "yes", rejectCode: "other", rejectReason: "Dropped" }),
  H("s8", 8, { status: "not_used", notUsedReason: "Not worn" })
] });
const { server, base } = await serve();
const browser = await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const page = await browser.newPage(); await page.setViewport(VIEWPORTS.chromebook.viewport);
await page.setRequestInterception(true); mockSupabase(page, {}, {}); page.on("dialog", d => d.accept());
await page.goto(base + "/field.html", { waitUntil: "domcontentloaded" }); await page.evaluate(SESSION);
await page.evaluate(d => localStorage.setItem("envss-field-next-v32", JSON.stringify(d)), fx);
await page.reload({ waitUntil: "networkidle0" }); await sleep(800);
await page.evaluate(d => { db.projects = d.projects; db.events = d.events; db.trains = JSON.parse(JSON.stringify(d.trains)); persist(); }, fx);
const r = await page.evaluate(async () => {
  window._v483CocScope = true;
  const ev = eventById("eC");
  const out = await buildCocV45c(ev, { turnaround: "standard", now: new Date(2026, 11, 8, 14, 19, 0) });
  const u8 = new Uint8Array(out.buf); let s = ""; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
  window._v483CocScope = false;
  const voided = trainsOf(ev.id).filter(t => cocRejected(t)).map(t => t.mediaId);
  return { b64: btoa(s), analytes: out.analytes, voided };
});
const file = path.join(OUT, "void.xlsx"); fs.writeFileSync(file, Buffer.from(r.b64, "base64"));
const py = `import openpyxl,sys,json,warnings;warnings.filterwarnings('ignore')
ws=openpyxl.load_workbook(sys.argv[1]).worksheets[0]
hdr=[ws.cell(17,c).value for c in range(6,20)]
rows=[]
for r in range(18,60):
    if ws.cell(r,2).value is None: break
    n=len(sys.argv[2:])
    rows.append({'id':ws.cell(r,2).value,'x':[ws.cell(r,c).value for c in range(6,6+n)],'run':ws.cell(r,6+n).value,'vol':ws.cell(r,6+n+1).value,'com':ws.cell(r,6+n+2).value})
print(json.dumps(rows))`;
fs.writeFileSync(path.join(OUT, "rd.py"), py);
const rows = JSON.parse(execFileSync("python3", [path.join(OUT, "rd.py"), file].concat(r.analytes)).toString());
const byId = id => rows.find(x => x.id === id);
check("voided set seen by the app = C-104,C-105,C-106,C-107", ["C-104", "C-105", "C-106", "C-107"].every(i => r.voided.includes(i)) && r.voided.length === 4, r.voided.join(","));
["C-104", "C-105", "C-106", "C-107"].forEach(id => { const x = byId(id);
  check("voided " + id + ": no X in any test column", x && x.x.every(v => v == null || v === ""), JSON.stringify(x));
  check("voided " + id + ": still on the CoC with its void comment", x && /voided needs clean and return/.test(x.com || ""), JSON.stringify(x));
  check("voided " + id + ": run time and volume blank (v48.23.12)", x && (x.run == null || x.run === "") && (x.vol == null || x.vol === ""), JSON.stringify(x)); });
check("normal sample C-101 keeps its run time and volume", byId("C-101") && typeof byId("C-101").run === "number" && typeof byId("C-101").vol === "number", JSON.stringify(byId("C-101")));
check("field blank C-BLANK keeps N/A run time and volume", byId("C-BLANK") && byId("C-BLANK").run === "N/A" && byId("C-BLANK").vol === "N/A", JSON.stringify(byId("C-BLANK")));
check("not-used sample C-108 is left off the CoC (unchanged)", !byId("C-108"));
check("normal sample C-101 still ticked (INH)", byId("C-101") && byId("C-101").x.includes("X"), JSON.stringify(byId("C-101")));
check("normal sample C-102 still ticks RES + SIL", byId("C-102") && byId("C-102").x.filter(v => v === "X").length === 2, JSON.stringify(byId("C-102")));
check("field blank C-BLANK still ticked, N/A kept", byId("C-BLANK") && byId("C-BLANK").x.includes("X"));
/* the send checks (real app path) must accept the voided rows: no analyte_mismatch / no_analysis / void_ticked */
await page.evaluate(() => openEvent("eC")); await sleep(500);
await page.click("#cocSendOpen"); await page.waitForFunction(() => { const s = cocSend.state(); return s && s.r && !s.busy; }, { timeout: 30000 }); await sleep(250);
const st = await page.evaluate(() => { const s = cocSend.state(); return { blocks: s.r.blocks.map(b => b.id), samples: s.r.model.samples.map(x => [x.id, x.codes.length, x.analytes.length, x.comment, x.run, x.vol]) }; });
check("send checks: no analyte_mismatch / no_analysis / void_ticked / void_runvol on voided rows", !st.blocks.some(b => /analyte_mismatch|no_analysis|void_ticked|void_runvol|run_mismatch|vol_mismatch/.test(b)), st.blocks.join(","));
check("send model: voided rows carry zero analyses and the void comment", ["C-104", "C-105", "C-106", "C-107"].every(id => { const m = st.samples.find(x => x[0] === id); return m && m[1] === 0 && m[2] === 0 && /voided/.test(m[3]) && m[4] == null && m[5] == null; }), JSON.stringify(st.samples));
await browser.close(); server.close();
fs.writeFileSync(path.join(__dir, "test-results.json"), JSON.stringify({ when: new Date().toISOString(), fails, results }, null, 1));
console.log(fails ? fails + " FAILED" : "ALL PASS (" + results.length + ")"); process.exit(fails ? 1 : 0);
