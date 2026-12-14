/* v48.29.0 RPD on site unit tests (pure helpers in rpd.js). Usage: node work/v48-29-0-rpd/rpd.test.mjs   No browser, no network. */
import fs from "fs"; import path from "path"; import vm from "vm"; import { fileURLToPath } from "url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sandbox = { document: { readyState: "loading", addEventListener() {} }, navigator: {}, console, addEventListener() {} };
sandbox.globalThis = sandbox; sandbox.window = sandbox; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "rpd.js"), "utf8"), sandbox);
const R = sandbox.ENVSS_RPD;
let fails = 0; const res = [];
function check(n, ok, d) { res.push({ name: n, ok: !!ok, detail: ok ? "" : String(d || "") }); if (!ok) fails++; console.log((ok ? "PASS" : "FAIL") + "  " + n + (ok ? "" : " — " + d)); }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const item = o => Object.assign(R.newItem("t", "2026-12-14T00:00:00Z", "r1"), o);

check("version is 48.29.0", R.version === "48.29.0", R.version);
/* types */
check("seven RPD types in the agreed order", eq(R.TYPES.map(t => t.id), ["disp_p1", "disp_p2", "half_face", "full_face", "papr", "supplied_air", "other"]), JSON.stringify(R.TYPES.map(t => t.id)));
check("only half-face, full-face and PAPR take filters", eq(R.TYPES.filter(t => t.filters).map(t => t.id), ["half_face", "full_face", "papr"]));
check("needsFilters", R.needsFilters("half_face") && R.needsFilters("full_face") && R.needsFilters("papr") && !R.needsFilters("disp_p2") && !R.needsFilters("supplied_air") && !R.needsFilters("other") && !R.needsFilters(""));
/* filters */
const codes = R.FILTERS.map(f => f.code);
check("filter codes unique", new Set(codes).size === codes.length);
for (const c of ["P1", "P2", "P3", "A1", "A2", "B1", "E1", "K1", "AX", "Hg", "ABEK1", "A1P2", "ABEK1P3", "Hg-P3"]) check("filter list has " + c, codes.indexOf(c) >= 0);
check("every filter has a plain description", R.FILTERS.every(f => f.desc && f.desc.length > 3));
check("groups are particulate, gas / vapour, combination", eq(R.FILTER_GROUPS.map(g => g.id), ["part", "gas", "combo"]));
/* text helpers */
let it = item({ type: "half_face", make: "3M", model: "6000 series", size: "M", filters: ["A1", "P2"] });
check("filterText joins several filters", R.filterText(it) === "A1 + P2", R.filterText(it));
check("modelText for a half-face with two filters and a size", R.modelText(it) === "3M 6000 series (half-face reusable, size M, filters A1 + P2)", R.modelText(it));
it = item({ type: "full_face", make: "Sundström", model: "SR 200", filters: ["ABEK1P3"], filterOther: "SR 510 spare" });
check("modelText adds the free-text filter", R.modelText(it) === "Sundström SR 200 (full-face reusable, filters ABEK1P3 + SR 510 spare)", R.modelText(it));
it = item({ type: "disp_p2", make: "3M", model: "8210", filters: ["P2"] });
check("disposable ignores filters even if some are stored", R.filterText(it) === "" && R.modelText(it) === "3M 8210 (disposable p2)".replace("disposable p2", "disposable P2"), R.modelText(it));
check("unknown filter codes are ignored", R.filterText(item({ type: "papr", filters: ["P3", "ZZZ"] })) === "P3");
check("modelText with only a type", R.modelText(item({ type: "supplied_air" })) === "Supplied air / airline");
check("modelText with only a name", R.modelText(item({ make: "Acme", model: "X1" })) === "Acme X1");
/* gaps */
check("gaps: new empty item", eq(R.gaps(item({})), ["type", "make / model"]));
check("gaps: reusable without filters", eq(R.gaps(item({ type: "half_face", make: "3M" })), ["filters"]));
check("gaps: reusable with only a typed filter is complete", eq(R.gaps(item({ type: "half_face", make: "3M", filterOther: "6099" })), []));
check("gaps: disposable needs no filters", eq(R.gaps(item({ type: "disp_p1", model: "9322" })), []));
/* summary */
check("summary not recorded", R.summary({}).text === "Not recorded" && R.summary({ rpd: R.newState() }).text === "Not recorded");
check("summary none onsite", R.summary({ rpd: { status: "none_onsite", items: [] } }).text === "None onsite");
check("summary counts respirators and those to complete", R.summary({ rpd: { items: [item({ type: "disp_p2", make: "3M" }), item({ type: "half_face", make: "3M" })] } }).text === "2 respirators · 1 to complete");
check("summary singular, complete", R.summary({ rpd: { items: [item({ type: "disp_p2", make: "3M" })] } }).text === "1 respirator");
/* event eligibility */
const air = { trainKind: "airborne_personal", contaminantId: "INH" }, stat = { trainKind: "airborne_static", contaminantId: "INH" }, nz = { trainKind: "noise_personal", contaminantId: "NOISE" };
check("appliesTo: hygiene event with an airborne sample", R.appliesTo({ id: "e", type: "hygiene" }, [air]));
check("appliesTo: planned hygiene event, no samples yet, no job types", R.appliesTo({ id: "e", type: "hygiene" }, []));
check("appliesTo: ACA + NSED event with only noise samples so far", (sandbox.eventServiceCodes = () => ["ACA", "NSED"], R.appliesTo({ id: "e", type: "hygiene" }, [nz])) );
check("appliesTo: noise-only Podio event", (sandbox.eventServiceCodes = () => ["NSEOC"], !R.appliesTo({ id: "e", type: "hygiene", podioEventKind: "noise" }, [nz])));
check("appliesTo: noise job types, noise samples", (sandbox.eventServiceCodes = () => ["NSED"], !R.appliesTo({ id: "e", type: "hygiene" }, [nz])));
check("appliesTo: not AFM / fibre", !R.appliesTo({ id: "e", type: "fibre" }, [air]));
check("appliesTo: not a fit-test event", !R.appliesTo({ id: "e", type: "fit" }, []) && !R.appliesTo({ id: "e", type: "hygiene", code: "0019000-FIT-001" }, []));
check("appliesTo: not a vent survey", !R.appliesTo({ id: "e", type: "hygiene", podioEventKind: "vent" }, []));
check("appliesTo: an event with RPD data keeps showing it", (sandbox.eventServiceCodes = () => ["NSEOC"], R.appliesTo({ id: "e", type: "hygiene", podioEventKind: "noise", rpd: { items: [item({ type: "papr" })] } }, [nz])));
check("appliesTo: AFM with stray RPD data still hidden", !R.appliesTo({ id: "e", type: "fibre", rpd: { items: [item({})] } }, []));
check("appliesTo: static airborne counts", (sandbox.eventServiceCodes = () => [], R.appliesTo({ id: "e", type: "hygiene" }, [stat])));
/* pick list */
const ev = { rpd: { items: [item({ id: "a", type: "half_face", make: "3M", model: "6000", filters: ["P2"] }), item({ id: "b", type: "disp_p2", make: "3M", model: "8210", appliesTo: ["t9"] }), item({ id: "c" })] } };
let po = R.pickOptions(ev, "t9");
check("pick list drops empty items", po.length === 2 && !po.some(o => o.id === "c"), JSON.stringify(po));
check("pick list puts the ticked respirator first", po[0].id === "b" && po[0].mine === true && po[1].id === "a", JSON.stringify(po));
check("pick list labels are the text for the brand / model box", po[1].label === "3M 6000 (half-face reusable, filters P2)", po[1].label);
check("pick list with no event data is empty", R.pickOptions({}, "t").length === 0);
/* data shape */
const ni = R.newItem("who", "now", "x1");
check("new item shape", eq(Object.keys(ni).sort(), ["addedAt", "addedBy", "appliesTo", "filterOther", "filterPart", "filters", "id", "make", "model", "note", "size", "type"]), JSON.stringify(Object.keys(ni)));
check("new state shape", eq(R.newState(), { v: 1, status: "", items: [], updatedAt: "" }));
/* JSON round trip (the event payload is JSON) */
check("state survives JSON", eq(JSON.parse(JSON.stringify(ev)), ev));
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "rpd-unit-results.json");
fs.writeFileSync(out, JSON.stringify({ passed: res.filter(r => r.ok).length, failed: fails, results: res }, null, 1));
console.log("\n" + res.filter(r => r.ok).length + "/" + res.length + " passed");
process.exit(fails ? 1 : 0);
