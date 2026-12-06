/* ENVSS Field DRAFT (6 Dec 2026 AWST): afm-status-write edge function. NOT DEPLOYED. Needs John's approval to deploy.
   Changes one Podio AFM Event status for a signed-in @envss.com.au staff member (see core.js for the rules).
   Secrets (Edge Function secrets only, never sent to the browser, never logged):
     PODIO_CLIENT_ID, PODIO_CLIENT_SECRET, PODIO_AFM_APP_TOKEN (app token for AFM Event app 21120412).
   PODIO_HOOKS=true lets Podio webhooks / Globiflow run on the change (default: hook=false, so no flow fires). */
import { handle, AFM_APP_ID } from "./core.js";

const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};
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
  return fetch(env("SUPABASE_URL") + "/rest/v1/" + path, Object.assign({}, init, {
    headers: Object.assign({ apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" }, (init.headers || {}) as Record<string, string>)
  }));
}

let podioToken = { token: "", until: 0 };
async function podioAuth() {
  if (podioToken.token && Date.now() < podioToken.until) return podioToken.token;
  const body = new URLSearchParams({ grant_type: "app", app_id: String(AFM_APP_ID), app_token: env("PODIO_AFM_APP_TOKEN"),
    client_id: env("PODIO_CLIENT_ID"), client_secret: env("PODIO_CLIENT_SECRET") });
  const res = await fetch("https://api.podio.com/oauth/token", { method: "POST", body });
  if (!res.ok) throw new Error("Podio auth " + res.status);
  const j = await res.json();
  podioToken = { token: j.access_token, until: Date.now() + Math.max(60, (Number(j.expires_in) || 3600) - 120) * 1000 };
  return podioToken.token;
}
async function podio(path: string, init: RequestInit = {}) {
  const t = await podioAuth();
  const res = await fetch("https://api.podio.com" + path, Object.assign({}, init, { headers: { Authorization: "OAuth2 " + t, "Content-Type": "application/json" } }));
  if (!res.ok) throw new Error("Podio " + res.status);
  return res.json();
}

const deps = {
  settingOn: async () => {
    const r = await rest("app_settings?select=value&key=eq.afm_status_write");
    const rows = r.ok ? await r.json() : [];
    return String((rows[0] || {}).value || "").toLowerCase() === "on";
  },
  audit: {
    get: async (id: string) => { const r = await rest("envss_afm_status_writes?select=*&request_id=eq." + encodeURIComponent(id)); const rows = r.ok ? await r.json() : []; return rows[0] || null; },
    insert: async (row: Record<string, unknown>) => { const r = await rest("envss_afm_status_writes", { method: "POST", body: JSON.stringify(row), headers: { Prefer: "return=minimal" } }); if (!r.ok) throw new Error("audit insert " + r.status); },
    update: async (id: string, patch: Record<string, unknown>) => { await rest("envss_afm_status_writes?request_id=eq." + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify(patch), headers: { Prefer: "return=minimal" } }); }
  },
  podio: {
    getItem: (id: number) => podio("/item/" + id),
    setValue: (itemId: number, fieldId: number, optionId: number) =>
      podio("/item/" + itemId + "/value/" + fieldId + "?hook=" + (env("PODIO_HOOKS") === "true" ? "true" : "false"), { method: "PUT", body: JSON.stringify([optionId]) })
  }
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("", { status: 200, headers: cors });
  if (req.method !== "POST") return json(405, { status: "denied", detail: "POST only" });
  const who = await caller(req);
  let body: unknown = {};
  try { body = await req.json(); } catch (_e) { return json(400, { status: "denied", detail: "bad JSON" }); }
  try {
    const out = await handle(body, who, deps);
    return json(out.http, out.body);
  } catch (e) {
    console.error("afm-status-write", String((e as Error).message || e).slice(0, 200));
    return json(500, { status: "error", detail: "server error; nothing confirmed" });
  }
});
