/* ENVSS Field DRAFT (13 Dec 2026 AWST, NOT DEPLOYED): afm-sample-write edge function. Needs John's approval to deploy.
   Pushes verified field-app AFM samples to Podio AFM Samples (21120488) for one AFM Event (21120412).
   Logic: ./afm-sync-core.js (byte-identical copy of /afm-sync-core.js; work/afm-outbound/core.test.mjs checks it).
   Secrets (Edge Function secrets only): PODIO_CLIENT_ID, PODIO_CLIENT_SECRET, PODIO_AFM_APP_TOKEN (21120412), PODIO_AFM_SAMPLES_APP_TOKEN (21120488).
   Switch: app_settings.afm_sample_write = 'on' (seeded 'off'); dry runs work with the switch off. Writes use hook=false. */
import "./afm-sync-core.js";
// deno-lint-ignore no-explicit-any
const S: any = (globalThis as any).ENVSS_AFM_SYNC;
const cors: Record<string, string> = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json" };
const env = (k: string) => (Deno.env.get(k) || "").trim();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: cors });
async function caller(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const anon = env("SUPABASE_ANON_KEY"), service = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!jwt || jwt === anon || jwt === service) return { ok: false, email: "" };
  const res = await fetch(env("SUPABASE_URL") + "/auth/v1/user", { headers: { Authorization: "Bearer " + jwt, apikey: anon || service } });
  const user = await res.json().catch(() => ({} as { email?: string }));
  const email = String(user.email || "").toLowerCase();
  return { ok: res.ok && email.endsWith("@envss.com.au"), email };
}
function rest(path: string, init: RequestInit = {}) {
  const service = env("SUPABASE_SERVICE_ROLE_KEY");
  return fetch(env("SUPABASE_URL") + "/rest/v1/" + path, Object.assign({}, init, { headers: Object.assign({ apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" }, (init.headers || {}) as Record<string, string>) }));
}
const tokens: Record<string, { token: string; until: number }> = {};
async function podioAuth(appId: number, appToken: string) {
  const k = String(appId), c = tokens[k];
  if (c && Date.now() < c.until) return c.token;
  const body = new URLSearchParams({ grant_type: "app", app_id: k, app_token: appToken, client_id: env("PODIO_CLIENT_ID"), client_secret: env("PODIO_CLIENT_SECRET") });
  const res = await fetch("https://api.podio.com/oauth/token", { method: "POST", body });
  if (!res.ok) throw new Error("Podio auth " + res.status);
  const j = await res.json();
  tokens[k] = { token: j.access_token, until: Date.now() + Math.max(60, (Number(j.expires_in) || 3600) - 120) * 1000 };
  return tokens[k].token;
}
async function podio(appId: number, path: string, init: RequestInit = {}) {
  const t = await podioAuth(appId, appId === S.APPS.event ? env("PODIO_AFM_APP_TOKEN") : env("PODIO_AFM_SAMPLES_APP_TOKEN"));
  const res = await fetch("https://api.podio.com" + path, Object.assign({}, init, { headers: { Authorization: "OAuth2 " + t, "Content-Type": "application/json" } }));
  if (!res.ok) throw new Error("Podio " + res.status);
  return res.json();
}
// deno-lint-ignore no-explicit-any
async function rows(path: string): Promise<any[]> { const r = await rest(path); return r.ok ? await r.json() : []; }
async function lookups() {
  const [emp, pumps, rotas] = await Promise.all([
    rows("podio_items?select=item_id,fields&app_id=eq." + S.APPS.employees + "&is_deleted_in_source=is.false"),
    rows("podio_items?select=item_id,title&app_id=eq." + S.APPS.pumps + "&is_deleted_in_source=is.false"), rows("podio_items?select=item_id,title&app_id=eq." + S.APPS.rotameters + "&is_deleted_in_source=is.false")]);
  /* matched on the Podio item title (= serial); several items with one serial is "not unique" and blocks the push */
  const one = (list: number[]) => (list.length === 1 ? list[0] : null);
  return {
    employeeByEmail: (e: string) => one(emp.filter(r => String(r.fields?.status || "") === "Current" && String(r.fields?.email?.value || "").toLowerCase() === String(e || "").toLowerCase()).map(r => Number(r.item_id))),
    pumpBySerial: (s: string) => one(pumps.filter(r => String(r.title || "").trim() === String(s || "").trim()).map(r => Number(r.item_id))),
    rotameterBySerial: (s: string) => one(rotas.filter(r => String(r.title || "").trim() === String(s || "").trim()).map(r => Number(r.item_id)))
  };
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("", { status: 200, headers: cors });
  if (req.method !== "POST") return json(405, { status: "denied", detail: "POST only" });
  const who = await caller(req);
  /* auth first: an unauthenticated / anon call gets 401 whatever its body looks like */
  if (!who.ok) return json(401, { status: "denied", detail: "Sign in with an @envss.com.au account." });
  let body: unknown = {};
  try { body = await req.json(); } catch (_e) { return json(400, { status: "denied", detail: "bad JSON" }); }
  try {
    const deps = {
      settingOn: async () => String(((await rows("app_settings?select=value&key=eq.afm_sample_write"))[0] || {}).value || "").toLowerCase() === "on",
      audit: {
        get: async (id: string) => (await rows("envss_afm_sample_writes?select=*&request_id=eq." + encodeURIComponent(id)))[0] || null,
        insert: async (row: Record<string, unknown>) => { const q = (body || {}) as Record<string, unknown>; const meta = { device: String(q.device || "").slice(0, 120) || null, app_version: String(q.app_version || "").slice(0, 40) || null }; const r = await rest("envss_afm_sample_writes", { method: "POST", body: JSON.stringify(Object.assign({}, row, meta)), headers: { Prefer: "return=minimal" } }); if (!r.ok) throw new Error("audit insert " + r.status); },
        update: async (id: string, patch: Record<string, unknown>) => { await rest("envss_afm_sample_writes?request_id=eq." + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(patch), headers: { Prefer: "return=minimal" } }); }
      },
      podio: {
        getItem: (id: number) => podio(S.APPS.samples, "/item/" + id).catch(() => podio(S.APPS.event, "/item/" + id)).then((it: Record<string, unknown>) => Object.assign({}, it, { fields_native: it.fields })),
        update: (id: number, fields: Record<string, unknown>, revision: number) => podio(S.APPS.samples, "/item/" + id + "?hook=false&silent=true", { method: "PUT", body: JSON.stringify({ fields, revision }) })
      },
      lookups: await lookups()
    };
    const out = await S.handle(body, who, deps);
    return json(out.http, out.body);
  } catch (e) {
    console.error("afm-sample-write", String((e as Error).message || e).slice(0, 200));
    return json(500, { status: "error", detail: "server error; nothing confirmed" });
  }
});
