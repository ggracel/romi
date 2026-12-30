// foqs.romi: povabila na igro in obvestila na telefon. Tece samo, ko kdo nekaj klikne (brez casovnika).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const ORIGINS = new Set(["https://foqs.si", "https://www.foqs.si", "https://ggracel.github.io", "http://localhost:8791", "http://127.0.0.1:8791"]);
const cors = (o: string) => ({ "Access-Control-Allow-Origin": ORIGINS.has(o) ? o : "https://foqs.si", "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "7200", "Vary": "Origin", "Cache-Control": "no-store" });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class UE extends Error {}
const ue = (m: string) => new UE(m);
// samo pravi naslovi potisnih storitev, da funkcija ne klice poljubnih strani
const PUSH_HOST = /(^|\.)(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/i;
function goodEndpoint(e: unknown) {
  if (typeof e !== "string" || e.length > 1000) return false;
  try { const u = new URL(e); return u.protocol === "https:" && !u.port && PUSH_HOST.test(u.hostname); } catch { return false; }
}
let cfg: any = null;
async function config() {
  if (cfg) return cfg;
  const { data, error } = await admin.rpc("push_config");
  const c = Array.isArray(data) ? data[0] : data;
  if (error || !c) throw new Error("push_config: " + (error?.message || "prazno"));
  webpush.setVapidDetails(c.vapid_subject, c.vapid_public, c.vapid_private);
  return (cfg = c);
}
type Sub = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
async function push(subs: Sub[], payload: (s: Sub) => Record<string, string>, ttl: number) {
  await config();
  const okUsers = new Set<string>();
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload(s)), { TTL: ttl, urgency: "high", timeout: 8000 });
      okUsers.add(s.user_id);
    } catch (e: any) {
      const code = e?.statusCode;
      if (code === 404 || code === 410) await admin.from("romi_push").delete().eq("id", s.id);
      else console.error("push", code, String(e?.body || e?.message || e).slice(0, 200));
    }
  }));
  return okUsers;
}

Deno.serve(async (req: Request) => {
  const headers = { ...cors(req.headers.get("origin") ?? ""), "Content-Type": "application/json" };
  const out = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return out({ error: "Samo POST." }, 405);
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: ud, error: uerr } = await admin.auth.getUser(token);
    if (uerr || !ud?.user) return out({ error: "Prijavi se s foqs. računom." }, 401);
    const uid = ud.user.id;
    const body: any = await req.json().catch(() => ({}));
    const { data: c } = await admin.from("romi_invite_cfg").select("open,testers").eq("id", 1).single();
    if (!c || (!c.open && !(c.testers || []).includes(uid))) throw ue("Povabila še niso vklopljena.");

    if (body.action === "list") {
      const { data, error } = await admin.rpc("romi_invite_people", { p_user: uid });
      if (error) throw error;
      return out({ people: data || [] });
    }
    if (body.action === "key") return out({ key: (await config()).vapid_public });
    if (body.action === "sub") {
      const s = body.sub || {}, k = s.keys || {};
      if (!goodEndpoint(s.endpoint) || typeof k.p256dh !== "string" || typeof k.auth !== "string" || k.p256dh.length > 200 || k.auth.length > 100) throw ue("Obvestil na tej napravi ni bilo mogoče vklopiti.");
      // naprava pripada tistemu, ki je na njej prijavljen zdaj
      const { error } = await admin.from("romi_push").upsert({ user_id: uid, endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth, updated_at: new Date().toISOString() }, { onConflict: "endpoint" });
      if (error) throw error;
      // najvec 6 naprav na igralca
      const { data: all } = await admin.from("romi_push").select("id").eq("user_id", uid).order("updated_at", { ascending: false });
      const old = (all || []).slice(6).map((x: any) => x.id);
      if (old.length) await admin.from("romi_push").delete().in("id", old);
      return out({ ok: true });
    }
    if (body.action === "unsub") {
      await admin.from("romi_push").delete().eq("user_id", uid).eq("endpoint", String(body.endpoint || ""));
      return out({ ok: true });
    }
    if (body.action === "test") {
      const { data: subs } = await admin.from("romi_push").select("id,user_id,endpoint,p256dh,auth").eq("user_id", uid).eq("endpoint", String(body.endpoint || ""));
      const ok = await push((subs || []) as Sub[], () => ({ title: "Obvestila delajo", body: "Tako izveš, ko te kdo povabi na igro.", tag: "romi-test", url: "./" }), 60);
      return out({ ok: ok.size > 0 });
    }
    if (body.action === "send") {
      if (!UUID.test(String(body.room_id))) throw ue("Soba manjka.");
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).filter((x: unknown) => UUID.test(String(x))))].slice(0, 12);
      if (!ids.length) throw ue("Izberi, koga povabiš.");
      const msg = [...String(body.msg || "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069]/g, " ").replace(/\s+/g, " ").trim()].slice(0, 60).join("").slice(0, 60).trim();
      if (!msg) throw ue("Napiši sporočilo.");
      const now = Date.now(); let at: Date | null = null, when = "";
      if (body.mins != null) { const m = Math.max(5, Math.min(60, Math.round(+body.mins || 0))); at = new Date(now + m * 60000); when = "Čez " + m + " minut."; }
      else if (body.at != null) {
        const d = new Date(body.at); if (!(d.getTime() > now - 60000 && d.getTime() < now + 12 * 3600000)) throw ue("Ta ura je že mimo.");
        at = d; when = "Ob " + new Intl.DateTimeFormat("sl-SI", { timeZone: "Europe/Ljubljana", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d) + ".";
      }
      const { data: rows, error } = await admin.rpc("romi_invite_create", { p_from: uid, p_room: body.room_id, p_ids: ids, p_msg: msg, p_when: when, p_at: at ? at.toISOString() : null });
      if (error) { if (error.code === "P0001") throw ue(error.message); throw error; }
      const list = (rows || []) as { id: string; to_id: string; to_name: string; state: string }[];
      const live = new Map(list.filter((r) => r.state === "sent").map((r) => [r.to_id, r.id]));
      if (live.size) {
        const [{ data: subs }, { data: nm }] = await Promise.all([admin.from("romi_push").select("id,user_id,endpoint,p256dh,auth").in("user_id", [...live.keys()]), admin.rpc("romi_live_name", { u: uid })]);
        const text = when ? msg + (/[.!?]$/.test(msg) ? " " : ". ") + when : msg;
        // napaka pri obvestilu ne sme podreti povabila: v igri ga prejemnik vseeno vidi
        try { if (subs?.length) await push(subs as Sub[], (s) => ({ title: (nm || "Prijatelj") + " te vabi na Rome", body: text, tag: "romi-inv-" + uid, url: "./?povabilo=" + live.get(s.user_id), inv: live.get(s.user_id)! }), at ? Math.max(1800, Math.round((at.getTime() - now) / 1000)) : 1800); } catch (e) { console.error("push", e); }
      }
      return out({ sent: list.filter((r) => r.state === "sent" || r.state === "muted").map((r) => r.to_name), wait: list.filter((r) => r.state === "wait").map((r) => r.to_name), limit: list.some((r) => r.state === "limit") });
    }
    if (body.action === "reply") {
      if (!UUID.test(String(body.id)) || !["y", "l", "n"].includes(body.reply)) throw ue("Povabila ni več.");
      const { data, error } = await admin.from("romi_invites").update({ reply: body.reply, replied_at: new Date().toISOString() }).eq("id", body.id).eq("to_id", uid).select("id,room_id,at").maybeSingle();
      if (error) throw error; if (!data) throw ue("Povabila ni več.");
      // vstop v sobo prestavi čas zadnje aktivnosti na zdaj; za kasnejši termin ga vrnemo na uro igre
      if (data.at && Date.parse(data.at) > Date.now()) await admin.from("romi_rooms").update({ updated_at: data.at }).eq("id", data.room_id).eq("status", "waiting").lt("updated_at", data.at);
      return out({ ok: true });
    }
    if (body.action === "mute") {
      if (!UUID.test(String(body.user_id)) || body.user_id === uid) throw ue("Tega igralca ni mogoče utišati.");
      const { error } = body.on === false ? await admin.from("romi_invite_mute").delete().eq("user_id", uid).eq("muted_id", body.user_id) : await admin.from("romi_invite_mute").upsert({ user_id: uid, muted_id: body.user_id });
      if (error) throw error;
      return out({ ok: true });
    }
    if (body.action === "muted") {
      const { data } = await admin.from("romi_invite_mute").select("muted_id").eq("user_id", uid);
      const list = await Promise.all((data || []).map(async (m: any) => ({ id: m.muted_id, name: (await admin.rpc("romi_live_name", { u: m.muted_id })).data || "Igralec" })));
      return out({ muted: list });
    }
    throw ue("Neznana akcija.");
  } catch (e: any) {
    if (e instanceof UE) return out({ error: e.message }, 400);
    console.error(e);
    return out({ error: "Povabilo ni uspelo. Poskusi še enkrat." }, 500);
  }
});
