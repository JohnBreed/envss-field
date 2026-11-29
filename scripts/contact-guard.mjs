#!/usr/bin/env node
/* Contact-details guard (John t815u, 29 Nov 2026 AWST): stop new personal phone numbers and email addresses being committed.
   Checks ADDED lines only, so existing history is left alone.
     node scripts/contact-guard.mjs --staged          pre-commit: lines added in the staged diff
     node scripts/contact-guard.mjs --diff <base>      CI: lines added since <base> (e.g. origin/main)
     node scripts/contact-guard.mjs --all              report every hit in tracked files (information only, exit 0)
     node scripts/contact-guard.mjs --files a b ...    scan whole files (used by the tests)
   Flags: Australian mobiles (04xx xxx xxx, +61 4xx ...), Australian landlines (0[2378] xxxx xxxx, (08) ..., +61 8 ...),
   and email addresses. Allowed: the ENVSS office line (08) 9355 4010, ACMA's reserved fictional numbers, the documented
   ENVSS role mailboxes and lab addresses, test / example addresses. A deliberate exception can carry "contact-guard: allow"
   on the same line (reviewers should question it). Exit 1 when something is found. */
import { execSync } from "child_process";
import fs from "fs";

export const ALLOW_EMAILS = new Set([
  "lab@envss.com.au", "accounts@envss.com.au", "admin@envss.com.au", "office@envss.com.au", "developer@envss.com.au",
  "hygiene@envss.com.au", "fieldapp@envss.com.au", "ohlwa@mpl.com.au"
]);
/* Extra allowed mailboxes, one per line, in .contact-guard-allow at the repo root (for addresses the app legitimately pins, added by John) */
try { const top = execSync("git rev-parse --show-toplevel", { encoding: "utf8" }).trim(); fs.readFileSync(top + "/.contact-guard-allow", "utf8").split(/\r?\n/).map(x => x.replace(/#.*/, "").trim().toLowerCase()).filter(Boolean).forEach(x => ALLOW_EMAILS.add(x)); } catch (e) {}
const ALLOW_EMAIL_RE = [
  /@(?:[a-z0-9-]+\.)*example(?:\.(?:com|org|net))?$/i,          // example.com / client.example
  /^[^@]*test[^@]*@envss\.com\.au$/i,                            // field.test@, staff.test@, tester.a@ ...
  /@(?:b|y)\.com$/i, /^%@/                                       // a@b.com, x@y.com placeholders, LIKE patterns
];
const OFFICE = new Set(["0893554010"]);
/* ACMA fictional numbers for drama / examples (acma.gov.au "Phone numbers for use in TV shows, films and creative works") */
const ACMA_MOBILE = new Set(["006", "156", "157", "158", "159", "110", "313", "737"].map(x => "0491570" + x)
  .concat(["266", "491", "804"].map(x => "0491571" + x), ["549", "665", "983"].map(x => "0491572" + x), ["770", "087"].map(x => "0491573" + x),
    ["118", "632"].map(x => "0491574" + x), ["254", "789"].map(x => "0491575" + x), ["398", "801"].map(x => "0491576" + x),
    ["426", "644"].map(x => "0491577" + x), ["957", "148", "888"].map(x => "0491578" + x), ["212", "760", "455"].map(x => "0491579" + x)));
const ACMA_LANDLINE = /^0[2378](?:5550|7010)\d{4}$/;
const ZERO_PLACEHOLDER = /^(?:0400000000|0[2378]00000000)$/;   // 0400 000 000 and (08) 0000 0000 placeholders already used in fixtures

const MOBILE = /(?<![\d.])(?:\+?61[ -]?|0)4\d{2}[ -]?\d{3}[ -]?\d{3}(?!\d)/g;
const LANDLINE = /(?<![\d.])(?:\+?61[ -]?\(?0?|\(0|0)[2378]\)?[ -]?\d{4}[ -]?\d{4}(?!\d)/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const SKIP_FILE = /\.(png|jpe?g|gif|webp|ico|pdf|xlsx|docx|zip|woff2?|ttf|traineddata|wasm)$|(^|\/)(CNAME|package-lock\.json)$/i;

const norm = s => { let d = s.replace(/[^\d+]/g, ""); if (d.startsWith("+61")) d = "0" + d.slice(3); else if (d.startsWith("61") && d.length === 11) d = "0" + d.slice(2); return d.replace(/\D/g, ""); };
export function scanLine(line) {
  if (/contact-guard:\s*allow/i.test(line)) return [];
  line = line.replace(/\\[nrt]/g, " ");   // "...\nlab@envss.com.au" in a JS string is lab@, not nlab@
  const out = [];
  for (const m of line.matchAll(MOBILE)) { const d = norm(m[0]); if (!ACMA_MOBILE.has(d) && !ZERO_PLACEHOLDER.test(d)) out.push({ kind: "mobile", value: m[0] }); }
  for (const m of line.matchAll(LANDLINE)) { const d = norm(m[0]).replace(/^00/, "0"); if (!OFFICE.has(d) && !ACMA_LANDLINE.test(d) && !ZERO_PLACEHOLDER.test(d)) out.push({ kind: "landline", value: m[0] }); }
  for (const m of line.matchAll(EMAIL)) { const e = m[0].toLowerCase().replace(/^[^a-z0-9%]+/, ""); if (!ALLOW_EMAILS.has(e) && !ALLOW_EMAIL_RE.some(r => r.test(e))) out.push({ kind: "email", value: m[0] }); }
  return out;
}
const mask = v => { if (v.includes("@")) return v.replace(/^([^@]{0,2})[^@]*@/, "$1…@"); let k = (v.match(/\d/g) || []).length - 3; return v.replace(/\d/g, d => (k-- > 0 ? "•" : d)); };   // never echo a full number / address into logs

function addedLines(diffCmd) {
  const diff = execSync(diffCmd, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const hits = []; let file = null, ln = 0;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ ")) { file = l.slice(4).replace(/^b\//, ""); continue; }
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/); if (h) { ln = +h[1]; continue; }
    if (!file || file === "/dev/null" || SKIP_FILE.test(file)) continue;
    if (l.startsWith("+")) { scanLine(l.slice(1)).forEach(x => hits.push({ file, line: ln, ...x })); ln++; }
    else if (!l.startsWith("-")) ln++;
  }
  return hits;
}
function scanFiles(files) {
  const hits = [];
  for (const f of files) { if (SKIP_FILE.test(f) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) continue;
    fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => scanLine(l).forEach(x => hits.push({ file: f, line: i + 1, ...x }))); }
  return hits;
}
if (import.meta.url === "file://" + process.argv[1]) {
  const [mode, ...rest] = process.argv.slice(2);
  let hits;
  if (mode === "--staged") hits = addedLines("git diff --cached -U0 --no-color --diff-filter=ACMR");
  else if (mode === "--diff") hits = addedLines(`git diff -U0 --no-color --diff-filter=ACMR ${rest[0] || "origin/main"}...HEAD`);
  else if (mode === "--all") hits = scanFiles(execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean));
  else if (mode === "--files") hits = scanFiles(rest);
  else { console.error("usage: contact-guard.mjs --staged | --diff <base> | --all | --files <f...>"); process.exit(2); }
  for (const h of hits) console.log(`${h.file}:${h.line}: ${h.kind} ${mask(h.value)}`);
  if (hits.length) console.log(`\ncontact-guard: ${hits.length} contact detail(s) found. Use a made-up value (ACMA fictional numbers such as 0491 570 156, *@example.com, or a *test*@envss.com.au address), or mark a deliberate exception with "contact-guard: allow".`);
  process.exit(mode === "--all" ? 0 : hits.length ? 1 : 0);
}
