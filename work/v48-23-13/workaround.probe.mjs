/* Today's path for Minah on the LIVE code (run with ROOT=<checkout of main>): answer Sample 10's 4 open questions, then Mark event complete. */
import fs from "fs";
import { serve, launch, VIEWPORTS, mockSupabase, sleep, SESSION } from "../v48-7/harness.mjs";
import { S10, S28, S1, BL, EVENT } from "./fixture.mjs";
const FX = JSON.parse(fs.readFileSync(new URL("../v48-23-10/fixture.json", import.meta.url), "utf8"));
const NOW=new Date().toISOString(); const c=o=>JSON.parse(JSON.stringify(o));
const ev=Object.assign(c(EVENT),{projectId:FX.projects[0].id}); const trains=[S1,BL,S28,S10].map(c);
const st={envss_projects:new Map(FX.projects.map(p=>[p.id,{id:p.id,payload:Object.assign({controller:"Field Tech",site:"Site"},p),updated_at:NOW}])),envss_events:new Map([[ev.id,{id:ev.id,project_id:ev.projectId,payload:ev,updated_at:NOW}]]),envss_trains:new Map(trains.map(t=>[t.id,{id:t.id,event_id:t.eventId,payload:t,updated_at:NOW}])),envss_deletions:new Map(),envss_hires:new Map(),envss_fit_reports:new Map(),v_field_hyg_events:new Map(),v_field_podio_events:new Map(),v_field_podio_sync:new Map()};
const {server,base}=await serve(); const b=await launch(["--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9"]);
const ctx=await b.createBrowserContext(); const page=await ctx.newPage(); const dl=[]; page.on("dialog",d=>{dl.push(d.message());d.dismiss();});
await page.setViewport(VIEWPORTS.chromebook.viewport); await page.setUserAgent(VIEWPORTS.chromebook.ua); await page.setRequestInterception(true); mockSupabase(page,st,{});
await page.goto(base+"/field.html",{waitUntil:"domcontentloaded"}); await page.evaluate(()=>localStorage.clear()); await page.evaluate(SESSION); await page.reload({waitUntil:"networkidle0"}); await sleep(2000);
await page.evaluate(x=>{window.pullActivity=async function(){};if(!db.events.some(e=>e.id===x.ev.id))db.events.push(x.ev);x.trains.forEach(t=>{if(!db.trains.some(y=>y.id===t.id))db.trains.push(t);});persist();},{ev,trains}); await sleep(300);
console.log("version", await page.evaluate(()=>APP_VERSION));
await page.evaluate(()=>openEvent("E1")); await sleep(500);
/* the four answers the sample screen asks for (equipment damaged? No / comments? Yes + text / respirator? Unknown / rotameter picked), set as the taps would */
await page.evaluate(()=>{ const t=db.trains.find(x=>x.id==="tqlk4qr5"); t.equipAsked="no"; t.commentAsked="yes"; t.comments="Not deployed, no SEG staff available"; t.rpdAsked="unknown"; t.rotameter="2520A4A40BNBN-NL-04"; });
const gaps = await page.evaluate(()=>answerGaps(db.trains.find(x=>x.id==="tqlk4qr5")).map(g=>g.key));
dl.length=0; await page.evaluate(()=>markEventUpload("E1")); await sleep(500);
console.log("gaps after answers:", JSON.stringify(gaps), "| dialogs:", JSON.stringify(dl), "| uploadReady:", await page.evaluate(()=>!!eventById("E1").uploadReady));
await b.close(); server.close();
