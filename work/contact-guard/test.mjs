/* Tests for scripts/contact-guard.mjs. Usage: node work/contact-guard/test.mjs
   Flagged samples are assembled at run time (j()) so this file itself passes the guard; they are made-up digits, not anyone's number. */
import { scanLine } from "../../scripts/contact-guard.mjs";
import { execSync } from "child_process"; import fs from "fs"; import os from "os"; import path from "path"; import { fileURLToPath } from "url";
const j = (...p) => p.join("");
let pass = 0, fail = 0;
const check = (name, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : " — " + JSON.stringify(d))); ok ? pass++ : fail++; };
const kinds = s => scanLine(s).map(h => h.kind).join(",");
check("mobile spaced", kinds(j("Mob: 04", "12 345 678")) === "mobile", scanLine(j("Mob: 04", "12 345 678")));
check("mobile unspaced", kinds(j("x = \"04", "12345678\"")) === "mobile");
check("mobile +61", kinds(j("+61 4", "12 345 678")) === "mobile");
check("landline (08)", kinds(j("Ph (08) 92", "34 5678")) === "landline");
check("landline 02 spaced", kinds(j("02 92", "34 5678")) === "landline");
check("landline +61 8", kinds(j("+61 8 92", "34 5678")) === "landline");
check("personal email", kinds(j("to: jane.citizen", "@", "gmail.com")) === "email");
check("staff email", kinds(j("sam", "@", "envss.com.au")) === "email");
check("office line allowed (all formats)", kinds("(08) 9355 4010 / 08 9355 4010 / 0893554010 / +61 8 9355 4010") === "");
check("ACMA fictional mobile allowed", kinds("0491 570 156 / 0491570156 / +61 491 570 156") === "");
check("ACMA fictional landline allowed", kinds("(08) 5550 1234") === "");
check("role mailboxes and lab allowed", kinds("lab@envss.com.au accounts@envss.com.au ohlwa@mpl.com.au hygiene@envss.com.au") === "");
check("test / example addresses allowed", kinds("field.test@envss.com.au staff.test@envss.com.au poc@example.com alex@client.example a@b.com") === "");
check("serials, Podio ids, dates not flagged", kinds("8048192704 1298652082 2026-11-29 20352048 0019919-RFT-001 v48.19") === "");
check("escaped newline before an allowed address", kinds("\"Results to:\\nlab@envss.com.au\"") === "");
check("0400 000 000 / (08) 0000 0000 placeholders allowed", kinds("0400 000 000 (08) 0000 0000") === "");
check("inline allow marker", kinds(j("sam", "@", "envss.com.au // contact-guard: allow")) === "");
/* end to end: a staged file with a real-looking number is refused by the hook script; an allowed one passes */
const here = path.dirname(fileURLToPath(import.meta.url)), script = path.resolve(here, "../../scripts/contact-guard.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cg-"));
const sh = c => execSync(c, { cwd: tmp, stdio: "pipe", encoding: "utf8" });
sh("git init -q && git config user.email t@example.com && git config user.name t");
fs.writeFileSync(path.join(tmp, "a.js"), "const office = '(08) 9355 4010';\n"); sh("git add a.js");
let ok1 = true; try { sh(`node ${script} --staged`); } catch (e) { ok1 = false; }
check("hook: allowed content commits", ok1);
fs.writeFileSync(path.join(tmp, "b.mjs"), j("export const fx = { mobile: '04", "12 345 678' };\n")); sh("git add b.mjs");
let out = "", code = 0; try { out = sh(`node ${script} --staged`); } catch (e) { code = e.status; out = String(e.stdout); }
check("hook: staged mobile refused, number masked in the output", code === 1 && /b\.mjs:1: mobile/.test(out) && !out.includes(j("345 ", "678")), out);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
