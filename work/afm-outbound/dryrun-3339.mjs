
import fs from "fs";
import { S, loadSnap, scenario, deps } from "/workspace/afm-outbound-sync/repo/work/afm-outbound/fixture-3339.mjs";
const items = loadSnap(); const { ev, trains } = scenario(items);
const req = S.buildRequest(ev, trains, { email: "john@envss.com.au" }, { request_id: "afm-3339-dryrun-" + Date.now().toString(36), dry_run: true });
const d = deps(items);
const out = await S.handle(req, { ok: true, email: "john@envss.com.au" }, d);
const lines = [];
const log = s => { lines.push(s); console.log(s); };
log("DRY RUN against live Podio snapshot of AFM event 3405460936 (app item 3339), " + new Date().toISOString());
log("http " + out.http + " status " + out.body.status + " · gate ok " + out.body.gate.ok + " · warnings " + JSON.stringify(out.body.gate.warn) + " · event guard " + JSON.stringify(out.body.event_guard));
for (const p of out.body.samples) log(p.sample + " item " + p.item_id + " rev " + p.revision_before + " WRITE " + JSON.stringify(p.writes) + " | skip " + p.skipped.join(",") + " | conflicts " + JSON.stringify(p.conflicts) + " | blocks " + JSON.stringify(p.blocks) + " | expect " + JSON.stringify(p.expected_calc));
log("Podio writes made by the dry run: " + d._writes.length + " · audit rows: " + d._audit.size);
/* CoC guard on the real event */
const it2 = JSON.parse(JSON.stringify(items)); it2[3405460936].field_values.find(f => f.external_id === "generate-report").values = [{ id: 3, text: "Generate Field Sheet/COC" }];
const d2 = deps(it2); const g2 = await S.handle(Object.assign({}, req, { request_id: req.request_id + "-coc", dry_run: false }), { ok: true, email: "john@envss.com.au" }, d2);
log("CoC guard (3339 with generate-report = 'Generate Field Sheet/COC'): http " + g2.http + " " + g2.body.status + " " + JSON.stringify(g2.body.event_guard) + " · writes " + d2._writes.length);
fs.writeFileSync("/workspace/afm-outbound-sync/repo/work/afm-outbound/dryrun-3339-output.txt", lines.join("\n") + "\n");
fs.writeFileSync("/workspace/afm-outbound-sync/plan-3339.json", JSON.stringify({ req, samples: out.body.samples }, null, 1));
