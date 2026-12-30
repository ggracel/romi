// @ts-nocheck
// foqs.romi: vsa logika igre teče tukaj. Klient pošlje akcijo, strežnik preveri pravila in vrne pogled igralca (brez tujih kart).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import * as E from "./engine.js";

const ORIGINS = new Set(["https://foqs.si", "https://www.foqs.si", "https://ggracel.github.io", "http://127.0.0.1:4173", "http://localhost:4173", "http://127.0.0.1:5500", "http://localhost:5500"]);
function cors(origin) {
  return { "Access-Control-Allow-Origin": ORIGINS.has(origin) ? origin : "https://foqs.si", "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Max-Age": "7200", "Vary": "Origin", "Cache-Control": "no-store" };
}
const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));

async function bump(roomId, patch = {}) {
  await admin.rpc("romi_bump", { p_room: roomId, p_status: patch.status ?? null });
}
async function loadGame(roomId) {
  const { data } = await admin.from("romi_games").select("state").eq("room_id", roomId).single();
  return data?.state ?? null;
}
// zapis potez ne potuje več v stanju igre (to je z vsako potezo raslo in se bralo pri vsakem klicu), ampak se dodaja v svojo tabelo
async function saveGame(roomId, g) {
  const rec = g.rec && g.rec.length ? g.rec : null; if (rec) g.rec = [];
  const ops = [admin.from("romi_games").upsert({ room_id: roomId, state: g, updated_at: new Date().toISOString() })];
  if (rec) ops.push(admin.rpc("romi_rec_add", { p_room: roomId, p_moves: rec }).then((x) => { if (x.error) console.error("rec", x.error); }));
  await Promise.all(ops);
}
async function room(roomId) {
  const { data } = await admin.from("romi_rooms").select("*").eq("id", roomId).single();
  if (!data) throw ue("Te sobe ni več.");
  return data;
}
async function players(roomId) {
  const { data } = await admin.from("romi_players").select("*").eq("room_id", roomId).order("seat");
  return data ?? [];
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// trgovina: cene so samo na strežniku
const SHOP = { back_classic: 0, face_classic: 0, felt_classic: 0, back_markec: 0, back_jozi: 0, back_gold: 400, back_night: 300, back_wine: 300, face_big: 500, felt_zelena: 250, felt_modra: 250, felt_bordo: 250, felt_kava: 250, felt_grafit: 250,
  back_ember: 900, back_darinka: 0, back_krka: 0, back_topo: 1000, back_marmor: 1000, back_nebo: 1200, back_deco: 1200, back_neon: 1500, back_pivo: 0, back_lisjak: 0, back_jama: 0, back_med: 0, back_proga: 0, back_vitraz: 0, back_polz: 0, back_krona: 0, back_gracel: 0, felt_gracel: 0, back_bic: 0, felt_polz: 0, felt_klet: 0, back_polica: 0, felt_studenec: 0, felt_karo: 400, felt_les: 450, felt_zvezdna: 500, felt_casino: 700, felt_stiribarve: 1200, felt_lipa: 1500,
  frame_classic: 0, frame_neon: 250, frame_gold: 300, frame_wood: 0, frame_ruleta: 800, frame_fire: 900, frame_volt: 1000, frame_wave: 0, frame_opal: 1000, frame_aurora: 1000, frame_sunset: 1000,
  fx_classic: 0, fx_sij: 300, fx_odmev: 400, fx_as: 400,
  snd_classic: 0, snd_karta: 150, snd_pop: 200, snd_svist: 300, snd_prdec: 400, snd_surprise: 400 };
// nagrade kampanje: hrbet šefa (kjer ni zapisan pri nivoju) in hrbet za vse zvezdice v vasi
const CAMP_REW = { boss: { 50: "back_pivo", 60: "felt_gracel" }, boss3: { 60: "back_gracel" }, perfect: { 2: "back_lisjak", 4: "back_jama", 5: "back_med" } };
function campDue(stars) {
  const out = []; for (const l of E.CAMPAIGN.levels) { if (!(stars[l.n] > 0)) continue; const u = l.unlock || CAMP_REW.boss[l.n]; if (u) out.push(...[].concat(u)); if (stars[l.n] >= 3 && CAMP_REW.boss3[l.n]) out.push(CAMP_REW.boss3[l.n]); }
  for (const c of E.CAMPAIGN.chapters) { const it = CAMP_REW.perfect[c.n]; if (it && E.CAMPAIGN.levels.filter((l) => l.ch === c.n).every((l) => stars[l.n] >= 3)) out.push(it); }
  return out;
}
async function campGrant(uid, stars) {
  const { data: w } = await admin.from("romi_wallet").select("owned").eq("user_id", uid).maybeSingle();
  const miss = campDue(stars || {}).filter((it) => !(w?.owned || []).includes(it));
  for (const it of miss) await admin.rpc("romi_grant_item", { p_user: uid, p_item: it });
  return miss;
}
// okvir imena, učinek in zvok ob odpiranju vidijo (slišijo) vsi za mizo: prebereta se ob začetku igre in ob vsaki novi rundi
async function setLooks(g) {
  // šefi kampanje igrajo s svojim hrbtom kart
  const BB = { Markec: "markec", "Joži": "jozi", Darinka: "darinka", Florjan: "krka", Downey: "pivo", Gracel: "gracel", Gracl: "gracel", "Polžar": "polz", Mimi: "bic", "Jakob s Hriba": "polica" };
  for (const p of g.players) if (p.bot && BB[p.name]) p.back = BB[p.name];
  const ids = g.players.filter((p) => !p.bot && !p.left && UUID.test(String(p.id))).map((p) => p.id); if (!ids.length) return;
  const { data } = await admin.from("romi_wallet").select("user_id,frame,fx,snd,back").in("user_id", ids);
  for (const w of data || []) { const p = g.players.find((x) => x.id === w.user_id); if (p) { p.frame = w.frame && w.frame !== "classic" ? w.frame : null; p.fx = w.fx && w.fx !== "classic" ? w.fx : null; p.snd = w.snd && w.snd !== "classic" ? w.snd : null; p.back = w.back && w.back !== "classic" ? w.back : null; } }
}
// dnevne naloge: vsak dan 3 (enake za vse), vsaka +15, vse tri +20
const TASKS = {
  play1: { label: "Odigraj eno igro do konca", target: 1 }, daily: { label: "Odigraj dnevni izziv", target: 1 },
  lay3: { label: "Položi 3 kombinacije", target: 3, ev: "lay" }, swap: { label: "Zamenjaj jokerja na mizi", target: 1, ev: "swap" },
  run5: { label: "Položi niz s 5+ kartami", target: 1, ev: "run5" }, out2: { label: "Dvakrat pojdi prvi ven", target: 2, ev: "out" },
  add3: { label: "Dodaj 3 karte drugim na mizo", target: 3, ev: "add" }, set4: { label: "Položi štiri enake", target: 1, ev: "set4" },
};
const TASK_REW = 15, TASK_BONUS = 20;
function tasksFor(day) {
  const h = E.seedOf("naloge-" + day); const easy = ["play1", "daily"][h % 2];
  const rest = Object.keys(TASKS).filter((k) => k !== "play1" && k !== "daily"); const a = rest[(h >>> 3) % rest.length]; const r2 = rest.filter((k) => k !== a);
  return [easy, a, r2[(h >>> 7) % r2.length]];
}
// napredek nalog: ključ dogodka iz igre -> ključ naloge
async function pushTasks(g) {
  for (const p of g.players) { if (p.bot || p.left) continue; const ev = p.ev || {}; const sent = p.evSent || {}; const inc = {};
    for (const k of Object.keys(ev)) { const d = (ev[k] || 0) - (sent[k] || 0); if (d > 0) inc[k] = d; }
    if (Object.keys(inc).length) { await admin.rpc("romi_tasks_inc", { p_user: p.id, p_inc: inc }); p.evSent = { ...ev }; } }
}
const DAILY_REW = [10, 15, 20, 25, 30, 40, 80];
function today(d = new Date()) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana" }).format(d); }
function yesterday() { return today(new Date(Date.now() - 864e5)); }
async function wallet(uid) {
  await admin.from("romi_wallet").upsert({ user_id: uid }, { onConflict: "user_id", ignoreDuplicates: true });
  const { data } = await admin.from("romi_wallet").select("*").eq("user_id", uid).single();
  return data;
}
// žeton je že preveril prehod (verify_jwt), zato ga tu samo preberemo, brez dodatnega klica na auth strežnik
function jwtUser(token) {
  try {
    const b = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"); const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b + "===".slice((b.length + 3) % 4)), (c) => c.charCodeAt(0))));
    if (p.role !== "authenticated" || !p.sub || (p.exp && p.exp * 1000 < Date.now())) return null;
    return { id: p.sub, email: p.email || "", user_metadata: p.user_metadata || {} };
  } catch (_) { return null; }
}
function savedSum(g) {
  return { pot: g.pot && !g.potDone ? g.pot : 0, round: g.round, goal: g.goal, turn: g.players[g.turn]?.name, players: g.players.map((p) => ({ id: p.id, name: p.name.replace(" (avtomatsko)", ""), score: p.score, bot: !!p.bot && !p.left, away: !!p.away })) };
}
// dnevnik: ena vrstica na zaključeno igro (za vse človeške igralce)
async function saveHistory(roomId, roomName, g) {
  if (g.histDone || g.abandoned) return; g.histDone = true;
  const players = g.players.map((p) => ({ seat: p.seat, id: p.id, name: p.name.replace(" (avtomatsko)", ""), score: p.score, bot: !!p.bot && !p.left, coins: g.awards?.[p.seat]?.credited ?? null }));
  const ids = g.players.filter((p) => (!p.bot || p.left) && UUID.test(String(p.id))).map((p) => p.id);
  if (!ids.length) return;
  const { error } = await admin.from("romi_history").upsert({ room_id: roomId, name: roomName, kind: g.daily ? "daily" : g.campaign ? "campaign" : "room", goal: g.goal, winner: g.winner ?? null, is_natural: !!g.finishedNaturally || !!g.daily, players, rounds: g.rounds || [], outs: g.outs && g.outs.length === (g.rounds || []).length ? g.outs : null, dur_s: Math.round(E.playMs(g, Date.now()) / 1000), user_ids: ids }, { onConflict: "room_id" });
  if (error) console.error("history", error);
  // zapis potez za analizo igranja (tabela romi_replays, bere jo samo strežnik)
  const { data: rr } = await admin.from("romi_rec").select("moves").eq("room_id", roomId).maybeSingle();
  const moves = [...((rr && Array.isArray(rr.moves)) ? rr.moves : []), ...(g.rec || [])];
  if (moves.length) {
    const { error: e2 } = await admin.from("romi_replays").upsert({ room_id: roomId, kind: g.daily ? "daily" : g.campaign ? "campaign" : "room", goal: g.goal, winner: g.winner ?? null, players: g.players.map((p) => ({ seat: p.seat, id: p.id, name: p.name.replace(" (avtomatsko)", ""), bot: !!p.bot && !p.left, lvl: p.lvl || null, score: p.score })), rounds: g.rounds || [], outs: g.outs || [], moves }, { onConflict: "room_id" });
    if (e2) console.error("replay", e2); else { g.rec = []; await admin.from("romi_rec").delete().eq("room_id", roomId); }
  }
}
function ue(m) { const e = new Error(m); e.user = true; return e; }
/* ---------- vložek in kasa (samo sobe z ljudmi; zmagovalec pobere vse) ---------- */
const STAKE_MAX = 500;
async function stakeInfo(roomId, r, ps) {
  ps = ps || await players(roomId); const hum = ps.filter((p) => !p.is_bot); const bots = ps.some((p) => p.is_bot);
  const { data: ws } = hum.length ? await admin.from("romi_wallet").select("user_id,coins").in("user_id", hum.map((p) => p.user_id)) : { data: [] };
  const coins = (id) => (ws || []).find((w) => w.user_id === id)?.coins ?? 0;
  const max = bots ? 0 : Math.max(0, Math.min(STAKE_MAX, ...hum.map((p) => coins(p.user_id))));
  return { stake: r.stake || 0, max, bots, short: (r.stake || 0) > 0 ? hum.filter((p) => coins(p.user_id) < r.stake).map((p) => p.user_id) : [] };
}
// kdo je še za mizo (ni odšel, ni računalnik)
const stayed = (g) => g.players.filter((p) => !p.left && (!p.bot) && UUID.test(String(p.id)));
// izplačilo ali vračilo kase; vsaka kasa se poravna samo enkrat (to varuje tudi baza)
async function settlePot(roomId, g, how, now) {
  if (!g || !g.pot || g.potDone) return;
  if (how === "refund") {
    const ids = stayed(g).map((p) => p.id);
    const { data } = await admin.rpc("romi_pot_refund", { p_room: roomId, p_users: ids.length ? ids : null });
    g.potDone = true; g.potBack = data && data.ok ? { each: data.each, n: data.n, amts: data.amts || null } : null;
    if (data && data.ok) g.log.push({ t: now, m: "Vložki so vrnjeni." });
    return;
  }
  // zmagovalec: če je zmagal tisti, ki je odšel (zanj je igral računalnik), kaso dobi najboljši med tistimi, ki so ostali
  const st = stayed(g); let w = g.winner != null ? g.players[g.winner] : null;
  if (!w || w.left || w.bot) w = [...st].sort((a, b) => b.score - a.score)[0] || null;
  if (how === "last") w = st.length === 1 ? st[0] : null;
  if (!w) { if (how === "last") return; return settlePot(roomId, g, "refund", now); }
  const { data: got } = await admin.rpc("romi_pot_pay", { p_room: roomId, p_winner: w.id });
  g.potDone = true; g.potWin = { seat: w.seat, total: got ?? 0 };
  if (g.stakes) { const st = Object.fromEntries(Object.entries(g.stakes).map(([k, v]) => [String(k), +v])); const sp = E.potSplit(st, String(w.seat)); g.potWin.back = Object.fromEntries(Object.entries(sp).filter(([k, v]) => k !== String(w.seat) && v > 0)); }
  if (got) g.log.push({ t: now, m: w.name + " pobere kaso: " + got + " cekinov." });
}
async function beginGame(roomId, r, ps, uid, now, pot) {
  const g = E.newGame(ps.map((p, i) => ({ ...p, seat: i })), r.turn_time, r.goal);
  g.starter = Math.floor(Math.random() * ps.length);
  if (pot) {
    g.stake = pot.stake; g.pot = pot.total; g.stakes = {};
    ps.forEach((p, i) => { g.stakes[i] = +(pot.stakes[p.user_id] ?? pot.stake); });
    g.log.push({ t: now, m: "V kasi je " + pot.total + " cekinov." });
  }
  try {
    E.startRound(g, now); await setLooks(g);
    await Promise.all([...ps.map((p, i) => admin.from("romi_players").update({ seat: i }).eq("room_id", roomId).eq("user_id", p.user_id)), saveGame(roomId, g)]);
    await bump(roomId, { status: "playing" });
  } catch (e) { if (g.pot) { await admin.rpc("romi_pot_refund", { p_room: roomId, p_users: null }); await admin.from("romi_rooms").update({ bet: null }).eq("id", roomId); } throw e; }
  return E.view(g, ps.findIndex((p) => p.user_id === uid), now);
}
function displayName(user) {
  const m = user.user_metadata || {};
  return (m.name || m.full_name || (user.email || "").split("@")[0] || "Igralec").toString().slice(0, 24);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = { ...cors(origin), "Content-Type": "application/json" };
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Samo POST." }), { status: 405, headers });
  try {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    let user = jwtUser(token);
    if (!user) { const { data: ud, error: uerr } = await admin.auth.getUser(token); if (uerr || !ud?.user) return new Response(JSON.stringify({ error: "Prijavi se s foqs. računom." }), { status: 401, headers }); user = ud.user; }
    const uid = user.id;
    const body = await req.json().catch(() => ({}));
    const action = body.action; const now = Date.now();

    if (action === "create") {
      const name = String(body.name || "Nova soba").trim().slice(0, 40) || "Nova soba";
      const turn_time = [60, 120, 180].includes(+body.turn_time) ? +body.turn_time : 60;
      // en igralec je lahko samo v eni odprti sobi
      await admin.from("romi_players").delete().eq("user_id", uid);
      let stake = Math.max(0, Math.min(STAKE_MAX, Math.floor(+body.stake || 0)));
      if (stake) { const { data: w0 } = await admin.from("romi_wallet").select("coins").eq("user_id", uid).maybeSingle(); stake = Math.min(stake, w0?.coins ?? 0); }
      const { data: r, error } = await admin.from("romi_rooms").insert({ name, admin: uid, turn_time, stake }).select().single();
      if (error) throw error;
      const me = { room_id: r.id, user_id: uid, name: displayName(user), seat: 0, is_bot: false };
      await admin.from("romi_players").insert(me);
      return ok({ room: r, players: [me] });
    }
    /* ---------- cekini, trgovina, dnevni izziv ---------- */
    if (action === "wallet") {
      try { await admin.rpc("romi_pot_sweep"); } catch (_) { /* varovalka ne sme ustaviti denarnice */ }
      const w = await wallet(uid); const d = today();
      const s = w.last_daily === yesterday() ? w.streak + 1 : Math.max(w.streak - 1, 0) + 1; const ns = s > 7 ? 1 : s;
      const [{ data: dr }, { data: tr }] = await Promise.all([admin.from("romi_daily_results").select("*").eq("day", d).eq("user_id", uid).maybeSingle(), admin.from("romi_tasks").select("*").eq("day", d).eq("user_id", uid).maybeSingle()]);
      const prog = tr?.progress || {}; const claimed = tr?.claimed || [];
      const tasks = tasksFor(d).map((k) => { const t = TASKS[k]; const key = t.ev || k; return { key: k, label: t.label, target: t.target, progress: Math.min(t.target, prog[key] || 0), claimed: claimed.includes(key), reward: TASK_REW }; });
      return ok({ wallet: w, today: d, dailyAvail: w.last_daily !== d, nextDaily: { streak: ns, amount: DAILY_REW[ns - 1] }, dailyResult: dr || null, tasks, tasksBonus: { amount: TASK_BONUS, claimed: claimed.includes("all") } });
    }
    if (action === "claim_task") {
      const d = today(); const keys = tasksFor(d); const k = String(body.key || ""); if (!keys.includes(k)) throw ue("Ta naloga danes ni na sporedu.");
      const t = TASKS[k]; const evKey = t.ev || k;
      // napredek se šteje po ključu dogodka; za potrditev prenesemo vrednost na ključ naloge
      const { data: tr } = await admin.from("romi_tasks").select("progress").eq("day", d).eq("user_id", uid).maybeSingle();
      if (((tr?.progress || {})[evKey] || 0) < t.target) throw ue("Ta naloga še ni opravljena.");
      const { data, error } = await admin.rpc("romi_task_claim", { p_user: uid, p_key: evKey, p_target: t.target, p_reward: TASK_REW, p_keys: keys.map((x) => TASKS[x].ev || x), p_bonus: TASK_BONUS }); if (error) throw error;
      if (!data.ok) throw ue(data.error);
      return ok({ claim: data, wallet: await wallet(uid) });
    }
    if (action === "claim_daily") {
      const { data, error } = await admin.rpc("romi_claim_daily", { p_user: uid }); if (error) throw error;
      return ok({ claim: data, wallet: await wallet(uid) });
    }
    if (action === "spin_daily") {
      // dnevni avtomat: dobitek izbere baza (romi_spin_daily), stran ga samo pokaže
      const { data, error } = await admin.rpc("romi_spin_daily", { p_user: uid }); if (error) throw error;
      return ok({ spin: data, wallet: await wallet(uid) });
    }
    if (action === "buy") {
      const item = String(body.item || ""); if (!(item in SHOP) || !SHOP[item]) throw ue("Tega v trgovini ni.");
      const { data, error } = await admin.rpc("romi_buy", { p_user: uid, p_item: item, p_price: SHOP[item] }); if (error) throw error;
      if (!data.ok) throw ue(data.error);
      return ok({ wallet: await wallet(uid) });
    }
    if (action === "equip") {
      const item = String(body.item || ""); const w = await wallet(uid);
      if (!(item in SHOP)) throw ue("Tega predmeta ne poznamo.");
      if (!w.owned.includes(item) && !item.endsWith("_classic")) throw ue("Tega še nimaš.");
      const [kind, name] = item.split("_"); if (!["back", "face", "felt", "frame", "fx", "snd"].includes(kind)) throw ue("Tega predmeta ne poznamo.");
      await admin.from("romi_wallet").update({ [kind]: name, updated_at: new Date().toISOString() }).eq("user_id", uid);
      return ok({ wallet: await wallet(uid) });
    }
    if (action === "daily_start") {
      const d = today();
      const { data: had } = await admin.from("romi_daily_results").select("day").eq("day", d).eq("user_id", uid).maybeSingle();
      if (had) throw ue("Današnji izziv je že odigran. Nov te čaka jutri.");
      const { data: mine } = await admin.from("romi_players").select("room_id, romi_rooms!inner(status)").eq("user_id", uid);
      if ((mine || []).some((x) => x.romi_rooms?.status === "playing")) throw ue("Najprej dokončaj igro, ki jo igraš.");
      await admin.from("romi_players").delete().eq("user_id", uid);
      const { data: rr, error } = await admin.from("romi_rooms").insert({ name: "Dnevni izziv", admin: uid, turn_time: 120, private: true }).select().single();
      if (error) throw error;
      const ps = [{ room_id: rr.id, user_id: uid, name: displayName(user), seat: 0, is_bot: false }, { room_id: rr.id, user_id: crypto.randomUUID(), name: "Ana", seat: 1, is_bot: true }, { room_id: rr.id, user_id: crypto.randomUUID(), name: "Bor", seat: 2, is_bot: true }];
      await admin.from("romi_players").insert(ps);
      const g = E.newGame(ps, 120, 9999); g.seed = E.seedOf("romi-" + d); g.maxRounds = 1; g.daily = d; g.starter = 0;
      E.startRound(g, now); await setLooks(g);
      await saveGame(rr.id, g);
      await Promise.all([bump(rr.id, { status: "playing" }), admin.from("romi_daily_results").insert({ day: d, user_id: uid, name: displayName(user), room_id: rr.id })]);
      return ok({ room: { ...rr, status: "playing" }, view: E.view(g, 0, now) });
    }

    if (action === "campaign_info") {
      const [{ data: mine }, { data: top }] = await Promise.all([admin.from("romi_campaign").select("*").eq("user_id", uid).maybeSingle(), admin.from("romi_campaign").select("name,total,user_id,stars").order("total", { ascending: false }).limit(12)]);
      const granted = await campGrant(uid, mine?.stars);
      return ok({ stars: mine?.stars || {}, total: mine?.total || 0, top: top || [], granted });
    }
    if (action === "campaign_start") {
      const lv = E.CAMPAIGN.levels.find((x) => x.n === +body.level); if (!lv) throw ue("Tega nivoja ni.");
      const { data: mine } = await admin.from("romi_campaign").select("stars").eq("user_id", uid).maybeSingle();
      if (!E.campOpen(mine?.stars || {}, lv.n)) throw ue("Najprej premagaj prejšnji nivo.");
      const { data: busy } = await admin.from("romi_players").select("room_id, romi_rooms!inner(status)").eq("user_id", uid);
      if ((busy || []).some((x) => x.romi_rooms?.status === "playing")) throw ue("Najprej dokončaj igro, ki jo igraš.");
      await admin.from("romi_players").delete().eq("user_id", uid);
      const tt = body.noTimer ? 3600 : 90;
      const { data: rr, error } = await admin.from("romi_rooms").insert({ name: "Kampanja · " + lv.n + ". " + lv.title, admin: uid, turn_time: tt, goal: lv.goal, private: true }).select().single();
      if (error) throw error;
      const ps = [{ room_id: rr.id, user_id: uid, name: displayName(user), seat: 0, is_bot: false }, ...lv.bots.map(([nm], i) => ({ room_id: rr.id, user_id: crypto.randomUUID(), name: nm, seat: i + 1, is_bot: true }))];
      await admin.from("romi_players").insert(ps);
      const g = E.newGame(ps.map((p, i) => ({ ...p, lvl: i ? lv.bots[i - 1][1] : undefined })), tt, lv.goal); g.campaign = lv.n; g.noTimer = !!body.noTimer; g.starter = 0;
      E.startRound(g, now); await setLooks(g);
      await saveGame(rr.id, g); await bump(rr.id, { status: "playing" });
      return ok({ room: { ...rr, status: "playing" }, view: E.view(g, 0, now) });
    }

    /* ---------- dnevnik predlogov in napak ---------- */
    if (action === "feedback") {
      const kind = String(body.kind || ""); if (!["napaka", "predlog", "drugo"].includes(kind)) throw ue("Izberi, ali gre za napako, predlog ali drugo.");
      const text = String(body.text || "").trim().slice(0, 2000); if (text.length < 3) throw ue("Napiši vsaj nekaj besed.");
      const since = new Date(Date.now() - 864e5).toISOString();
      const { count } = await admin.from("romi_feedback").select("id", { count: "exact", head: true }).eq("user_id", uid).gte("created_at", since);
      if ((count || 0) >= 15) throw ue("Danes si poslal že veliko sporočil. Hvala, poskusi spet jutri.");
      let shot = typeof body.shot === "string" && body.shot.startsWith("data:image/") ? body.shot : null; if (shot && shot.length > 2500000) shot = null;
      let ctx = body.ctx && typeof body.ctx === "object" ? body.ctx : null; if (ctx && JSON.stringify(ctx).length > 20000) ctx = { cut: true };
      const { data: fb, error } = await admin.from("romi_feedback").insert({ user_id: uid, name: displayName(user), kind, body: text, expected: String(body.expected || "").trim().slice(0, 1000) || null, ctx, shot }).select("id").single();
      if (error) throw error;
      return ok({ ok: true, id: fb.id });
    }
    /* ---------- shranjene igre ---------- */
    if (action === "saved_list") {
      const { data: rs } = await admin.from("romi_rooms").select("*").in("status", ["saved", "playing"]).contains("saved_ids", [uid]).gt("saved_until", new Date().toISOString());
      const out = [];
      for (const r of rs || []) { const g = await loadGame(r.id); if (!g || g.status !== "playing") continue; out.push({ room: r, sum: savedSum(g) }); }
      return ok({ saved: out });
    }
    const roomId = body.room_id; if (!roomId) throw ue("Soba manjka.");
    const [r, gPre] = await Promise.all([room(roomId), loadGame(roomId)]);

    if (action === "join") {
      if (r.private) throw ue("Ta soba je zasebna.");
      if (r.status !== "waiting") throw ue("V tej sobi že igrajo.");
      if (r.bet && !r.bet.done) throw ue("V tej sobi ravno stavijo. Poskusi čez minuto.");
      const ps = await players(roomId);
      if (ps.some((p) => p.user_id === uid)) return ok({ room: r });
      if (ps.length >= 4) throw ue("Soba je polna.");
      await admin.from("romi_players").delete().eq("user_id", uid);
      const seat = [0, 1, 2, 3].find((s) => !ps.some((p) => p.seat === s));
      const me = { room_id: roomId, user_id: uid, name: displayName(user), seat, is_bot: false };
      await Promise.all([admin.from("romi_players").insert(me), bump(roomId)]);
      return ok({ room: r, players: [...ps, me] });
    }
    if (action === "stake_info") { return ok({ info: await stakeInfo(roomId, r) }); }
    if (action === "set_stake") {
      if (r.admin !== uid) throw ue("Vložek lahko določi samo admin.");
      if (r.status !== "waiting" || r.bet) throw ue("Med igro vložka ni mogoče spremeniti.");
      const ps = await players(roomId); const want = Math.max(0, Math.min(STAKE_MAX, Math.floor(+body.stake || 0)));
      const inf = await stakeInfo(roomId, { ...r, stake: want }, ps);
      if (want > 0 && inf.bots) throw ue("V sobi z botom vložek ni mogoč.");
      if (want > inf.max) throw ue("Največji možen vložek je " + inf.max + " cekinov, ker ima nekdo v sobi samo toliko.");
      await admin.from("romi_rooms").update({ stake: want }).eq("id", roomId); await bump(roomId);
      return ok({ room: { ...r, stake: want }, info: { ...inf, stake: want, short: [] } });
    }
    if (action === "leave") {
      if (r.status === "saved") { await admin.from("romi_players").delete().eq("room_id", roomId).eq("user_id", uid); await bump(roomId); return ok({}); }
      if (r.status === "waiting") {
        if (r.bet) { await admin.rpc("romi_pot_refund", { p_room: roomId, p_users: null }); await admin.from("romi_rooms").update({ bet: null }).eq("id", roomId); }
        await admin.from("romi_players").delete().eq("room_id", roomId).eq("user_id", uid);
        const ps = await players(roomId);
        if (!ps.length || r.admin === uid) await admin.from("romi_rooms").delete().eq("id", roomId); else await bump(roomId);
      }
      return ok({});
    }
    if (action === "kick") {
      if (r.admin !== uid) throw ue("To lahko naredi samo admin.");
      if (r.status !== "waiting" || r.bet) throw ue("Med igro to ne gre.");
      await Promise.all([admin.from("romi_players").delete().eq("room_id", roomId).eq("user_id", body.user_id), bump(roomId)]);
      return ok({ room: r, players: await players(roomId) });
    }
    if (action === "add_bot") {
      if (r.admin !== uid) throw ue("To lahko naredi samo admin.");
      if (r.status !== "waiting" || r.bet) throw ue("Med igro to ne gre.");
      const ps = await players(roomId); if (ps.length >= 4) throw ue("Soba je polna.");
      const names = ["Bot Ana", "Bot Bor", "Bot Cene", "Bot Dana"]; const name = names.find((n) => !ps.some((p) => p.name === n)) || "Bot";
      const seat = [0, 1, 2, 3].find((s) => !ps.some((p) => p.seat === s));
      const bot = { room_id: roomId, user_id: crypto.randomUUID(), name, seat, is_bot: true };
      if (r.stake > 0) await admin.from("romi_rooms").update({ stake: 0 }).eq("id", roomId);
      await Promise.all([admin.from("romi_players").insert(bot), bump(roomId)]);
      return ok({ room: { ...r, stake: 0 }, players: [...ps, bot], stakeOff: r.stake > 0 });
    }
    if (action === "start") {
      if (r.admin !== uid) throw ue("Igro lahko začne samo admin.");
      if (r.status !== "waiting") throw ue("Igra že teče.");
      if (r.bet && !r.bet.done) throw ue("Krog stav že teče.");
      const ps = await players(roomId);
      if (ps.length < 2) throw ue("Za igro rabiš vsaj 2 igralca.");
      let stake = r.stake || 0;
      if (stake > 0 && ps.some((p) => p.is_bot)) { stake = 0; await admin.from("romi_rooms").update({ stake: 0 }).eq("id", roomId); }
      if (stake > 0) {
        await admin.from("romi_pots").delete().eq("room_id", roomId).eq("status", "refunded");
        const { data: tk, error: te } = await admin.rpc("romi_pot_take", { p_room: roomId, p_users: ps.map((p) => p.user_id), p_stake: stake });
        if (te) throw te;
        if (!tk || !tk.ok) { const names = ps.filter((p) => (tk?.short || []).includes(p.user_id)).map((p) => p.name); throw ue(names.length ? names.join(", ") + (names.length > 1 ? " nimajo" : " nima") + " dovolj cekinov za vložek " + stake + "." : "Vložkov ni bilo mogoče zakleniti. Poskusi še enkrat."); }
        // stara stran (brez kroga stav): vsi dajo enako in igra se takoj začne
        if (!body.bet) return ok({ view: await beginGame(roomId, r, ps, uid, now, { stake, total: tk.total, stakes: Object.fromEntries(ps.map((p) => [p.user_id, stake])) }) });
        // krog stav: začne admin, potem po vrsti sedežev
        const { data: ws } = await admin.from("romi_wallet").select("user_id,coins").in("user_id", ps.map((p) => p.user_id));
        const ai = Math.max(0, ps.findIndex((p) => p.user_id === r.admin)); const ord = [...ps.slice(ai), ...ps.slice(0, ai)];
        const b = E.betNew(ord.map((p) => ({ id: p.user_id, name: p.name, coins: (ws || []).find((w) => w.user_id === p.user_id)?.coins ?? 0 })), stake, now);
        const { error: be } = await admin.from("romi_rooms").update({ bet: b, updated_at: new Date().toISOString() }).eq("id", roomId);
        if (be) { await admin.rpc("romi_pot_refund", { p_room: roomId, p_users: null }); throw be; }
        await bump(roomId);
        return ok({ bet: b });
      }
      return ok({ view: await beginGame(roomId, r, ps, uid, now, null) });
    }
    if (action === "bet" || action === "bet_tick") {
      if (r.status !== "waiting" || !r.bet) throw ue("Krog stav ne teče.");
      const b = r.bet; const v0 = b.v; let delta = 0, late = false;
      if (b.done) return ok({ bet: b });
      if (action === "bet_tick" || now > b.dl + 1000) { late = action === "bet"; if (!E.betTimeout(b, now, action === "bet_tick" ? 1200 : 0)) return ok({ bet: b }); }
      else {
        if (!b.order.includes(uid)) throw ue("Nisi v tem krogu stav.");
        try { delta = E.betAct(b, uid, String(body.type || ""), body.to, now); } catch (e) { throw ue(e.message); }
        if (delta > 0) {
          const { data: ad, error: ae } = await admin.rpc("romi_pot_add", { p_room: roomId, p_user: uid, p_amount: delta });
          if (ae) throw ae; if (!ad || !ad.ok) throw ue(ad?.err === "short" ? "Premalo cekinov." : "Vložka ni bilo mogoče dodati.");
        }
      }
      const { data: upd } = await admin.from("romi_rooms").update({ bet: b, updated_at: new Date().toISOString() }).eq("id", roomId).eq("bet->>v", String(v0)).select("id");
      if (!upd || !upd.length) { if (delta > 0) await admin.rpc("romi_pot_add", { p_room: roomId, p_user: uid, p_amount: -delta }); throw ue("Nekdo je bil hitrejši. Poskusi še enkrat."); }
      await bump(roomId);
      if (b.done) {
        const ps = await players(roomId); const { data: pot } = await admin.from("romi_pots").select("total,stakes").eq("room_id", roomId).maybeSingle();
        const view = await beginGame(roomId, { ...r, bet: b }, ps, uid, now, { stake: b.base, total: pot?.total ?? E.betPot(b), stakes: pot?.stakes || b.cur });
        return ok({ bet: b, view });
      }
      return ok({ bet: b, late });
    }
    if (action === "end") {
      if (r.admin !== uid) throw ue("To lahko naredi samo admin.");
      const g = await loadGame(roomId);
      if (g) { if (!g.endedAt) g.endedAt = g.paused && g.pausedAt ? g.pausedAt : now; g.status = "finished"; g.log.push({ t: now, m: "Admin je končal igro." }); if (g.rounds && g.rounds.length) { if (g.winner == null) g.winner = [...g.players].sort((a, b) => b.score - a.score)[0].seat; await saveHistory(roomId, r.name, g); } await settlePot(roomId, g, "refund", now); await saveGame(roomId, g); }
      await bump(roomId, { status: "finished" }); return ok({});
    }

    if (action === "saved_info" || action === "rejoin" || action === "resume_saved") {
      if (!(r.saved_ids || []).includes(uid)) throw ue("V tej igri ne igraš.");
      if (!gPre || gPre.status !== "playing" || (r.saved_until && new Date(r.saved_until).getTime() < now)) throw ue("Shranjena igra je potekla.");
      const g = gPre;
      if (action === "rejoin") {
        const seat = g.players.findIndex((p) => p.id === uid); if (seat < 0) throw ue("V tej igri ne igraš.");
        const { data: busy } = await admin.from("romi_players").select("room_id, romi_rooms!inner(status)").eq("user_id", uid).neq("room_id", roomId);
        if ((busy || []).some((x) => x.romi_rooms?.status === "playing")) throw ue("Najprej dokončaj igro, ki jo igraš.");
        await admin.from("romi_players").delete().eq("user_id", uid).neq("room_id", roomId);
        await admin.from("romi_players").upsert({ room_id: roomId, user_id: uid, name: g.players[seat].name, seat, is_bot: false }, { onConflict: "room_id,user_id" });
        if (r.status === "playing" && g.players[seat].away) { g.players[seat].away = false; g.players[seat].idle = 0; g.log.push({ t: now, m: g.players[seat].name + " je spet v igri." }); await saveGame(roomId, g); }
        await bump(roomId);
      }
      if (action === "resume_saved") {
        if (r.admin !== uid) throw ue("Igro lahko nadaljuje samo admin.");
        if (r.status !== "saved") throw ue("Igra že teče.");
        const { data: ps } = await admin.from("romi_players").select("user_id").eq("room_id", roomId).eq("is_bot", false);
        const present = (ps || []).map((x) => x.user_id);
        const active = g.players.filter((p) => p.bot || p.left || present.includes(p.id)).length;
        if (active < 2) throw ue("Za nadaljevanje rabiš v sobi vsaj še enega igralca.");
        E.resumeSaved(g, present, now); await setLooks(g);
        await saveGame(roomId, g); await bump(roomId, { status: "playing" });
        return ok({ room: { ...r, status: "playing" }, view: E.view(g, g.players.findIndex((p) => p.id === uid), now) });
      }
      const { data: ps } = await admin.from("romi_players").select("user_id").eq("room_id", roomId).eq("is_bot", false);
      return ok({ room: r, sum: savedSum(g), present: (ps || []).map((x) => x.user_id) });
    }

    // akcije v igri
    const g = gPre; if (!g) throw ue("Igra se še ni začela.");
    if (r.saved_until && new Date(r.saved_until).getTime() < now && g.status === "playing") { g.status = "finished"; g.abandoned = true; g.log.push({ t: now, m: "24 ur je mimo, shranjena igra je izbrisana." }); if (g.pot && !g.potDone) { await admin.rpc("romi_pot_refund", { p_room: roomId, p_users: r.saved_ids || null }); g.potDone = true; } await saveGame(roomId, g); await bump(roomId, { status: "finished" }); return ok({ view: E.view(g, g.players.findIndex((p) => p.id === uid), now) }); }
    const seat = g.players.findIndex((p) => p.id === uid && !p.left); if (seat < 0) throw ue("Nisi več v tej igri.");
    let changed = false;
    if (action === "quit") {
      E.quit(g, seat, now);
      // prosto mesto za druge sobe; admin preide na naslednjega človeka
      await admin.from("romi_players").delete().eq("room_id", roomId).eq("user_id", uid);
      if (r.admin === uid) { const next = g.players.find((p) => !p.bot && !p.left); if (next) await admin.from("romi_rooms").update({ admin: next.id }).eq("id", roomId); }
      if (g.pot && !g.potDone) { if (g.abandoned || !stayed(g).length) await settlePot(roomId, g, "refund", now); else if (g.status === "finished") await settlePot(roomId, g, "win", now); else await settlePot(roomId, g, "last", now); }
      if (g.status === "finished" && !g.abandoned && !g.histDone) await saveHistory(roomId, r.name, g);
      await Promise.all([saveGame(roomId, g), bump(roomId, g.status === "finished" ? { status: "finished" } : {})]);
      return ok({ quit: true });
    }
    if (action === "hint") {
      if (!g.campaign && !g.daily) throw ue("Namig dobiš samo v kampanji in dnevnem izzivu.");
      if (g.turn !== seat || g.phase !== "play") throw ue("Namig dobiš, ko si na vrsti in že vlečeš.");
      const h = E.findHint(g, seat); if (!h) return ok({ hint: null, view: E.view(g, seat, now) });
      const { data: paid, error: he } = await admin.rpc("romi_use_hint", { p_user: uid, p_price: 20 }); if (he) throw he;
      if (!paid || !paid.ok) throw ue("Za namig rabiš 20 cekinov.");
      return ok({ hint: h, free: !!paid.free, freeLeft: paid.left || 0, view: E.view(g, seat, now) });
    }
    if (action === "save") {
      if (r.admin !== uid) throw ue("Igro lahko shrani samo admin.");
      if (r.private || g.daily || g.campaign) throw ue("Te igre ne moreš shraniti.");
      if (g.status !== "playing") throw ue("Igra je že končana.");
      const { data: other } = await admin.from("romi_rooms").select("id,name").eq("admin", uid).eq("status", "saved").neq("id", roomId);
      if ((other || []).length && !body.confirm) return ok({ needConfirm: true, other: other[0].name });
      for (const o of other || []) { const og = await loadGame(o.id); if (og) { og.status = "finished"; og.abandoned = true; og.log.push({ t: now, m: "Igra je izbrisana, ker je admin shranil novo." }); if (og.pot && !og.potDone) { await admin.rpc("romi_pot_refund", { p_room: o.id, p_users: null }); og.potDone = true; } await saveGame(o.id, og); } await admin.from("romi_rooms").update({ status: "finished" }).eq("id", o.id); await bump(o.id); }
      if (!g.paused) { g.paused = true; g.pausedAt = now; } g.saved = now; g.savedUntil = g.savedUntil || now + 24 * 3600e3;
      g.log.push({ t: now, m: g.players[seat].name + " shrani igro." });
      const ids = g.players.filter((p) => !p.bot && !p.left).map((p) => p.id);
      await saveGame(roomId, g);
      await admin.from("romi_rooms").update({ status: "saved", saved_ids: ids, saved_until: new Date(g.savedUntil).toISOString() }).eq("id", roomId);
      await admin.from("romi_players").delete().eq("room_id", roomId).eq("is_bot", false);
      await bump(roomId);
      return ok({ saved: true, until: g.savedUntil });
    }
    if (action === "pause" || action === "resume") {
      if (r.admin !== uid) throw ue("Pavzo lahko da samo admin.");
      if (action === "pause" && !g.paused) { g.paused = true; g.pausedAt = now; g.log.push({ t: now, m: "Admin je dal pavzo." }); changed = true; }
      if (action === "resume" && g.paused) { g.turnStarted += now - g.pausedAt; g.pausedMs = (g.pausedMs || 0) + (now - g.pausedAt); g.paused = false; g.log.push({ t: now, m: "Gremo naprej." }); changed = true; }
    } else if (action === "view" || action === "tick") {
      changed = E.checkTimeout(g, now) || E.botStep(g, now);
    } else {
      changed = E.checkTimeout(g, now);
      if (!changed) { const r0 = g.round; E.act(g, seat, { type: action, ...body }, now); changed = true; if (g.round !== r0) await setLooks(g); }
      else if (action !== "ready") throw ue("Čas je potekel, poteza se je odigrala sama.");
    }
    if (changed) {
      // globalna lestvica: samo naravno zaključene igre, enkrat
      await pushTasks(g);
      if (g.status === "finished" && !g.tasksDone && !g.abandoned && (g.finishedNaturally || g.daily)) {
        g.tasksDone = true;
        await Promise.all(g.players.filter((p) => !p.bot && !p.left).map((p) => admin.rpc("romi_tasks_inc", { p_user: p.id, p_inc: g.daily ? { play1: 1, daily: 1 } : { play1: 1 } })));
      }
      // kampanja: zvezdice in cekini (ne šteje v globalno lestvico)
      if (g.campaign && g.status === "finished" && !g.coinsDone && !g.abandoned) {
        g.coinsDone = true; g.statsDone = true; g.awards = {};
        const res = E.campaignResult(g);
        if (res) {
          const p = g.players[res.seat]; const lv = E.CAMPAIGN.levels.find((x) => x.n === g.campaign);
          const { data: prev } = await admin.rpc("romi_campaign_result", { p_user: p.id, p_name: p.name, p_level: g.campaign, p_stars: res.stars });
          const parts = [];
          if (res.won && !prev) parts.push({ label: "Prva zmaga na nivoju " + lv.n, n: lv.coins });
          if (res.stars > (prev || 0)) parts.push({ label: "Nove zvezdice ×" + (res.stars - (prev || 0)), n: 10 * (res.stars - (prev || 0)) });
          if (res.won && prev) parts.push({ label: "Spet zmaga", n: 5 });
          const total = parts.reduce((a, x) => a + x.n, 0);
          const { data: got } = total ? await admin.rpc("romi_award", { p_user: p.id, p_amount: total, p_reason: "campaign", p_meta: { level: lv.n, stars: res.stars }, p_bot: false }) : { data: 0 };
          let unlock = null; if (res.won) { const { data: cw } = await admin.from("romi_campaign").select("stars").eq("user_id", p.id).maybeSingle(); const miss = await campGrant(p.id, cw?.stars); if (miss.length) unlock = miss; }
          g.awards[res.seat] = { total, parts, credited: got ?? 0, place: res.won ? 0 : 1, campaign: { ...res, prev: prev || 0, unlock } };
        }
      }
      if (g.status === "finished" && g.finishedNaturally && !g.statsDone) {
        g.statsDone = true;
        await Promise.all(g.players.filter((p) => !p.bot).map((p) => admin.rpc("romi_add_stat", { p_user: p.id, p_name: p.name, p_points: p.score, p_win: p.seat === g.winner })));
      }
      // cekini: enkrat ob koncu igre (naravno končane ali dnevni izziv)
      if (g.status === "finished" && !g.coinsDone && !g.abandoned && (g.finishedNaturally || g.daily)) {
        g.coinsDone = true; g.awards = {};
        const aw = E.computeAwards(g) || {};
        for (const [st, a] of Object.entries(aw)) {
          const p = g.players[+st];
          const { data: got } = await admin.rpc("romi_award", { p_user: p.id, p_amount: a.total, p_reason: g.daily ? "daily_game" : "game", p_meta: { room: roomId, parts: a.parts }, p_bot: !!a.solo });
          g.awards[st] = { ...a, credited: got ?? 0, limited: !!a.solo && !got && a.total > 0 };
          if (g.daily) await admin.from("romi_daily_results").update({ score: g.rounds[0]?.[+st] ?? p.score, won: a.place === 0 }).eq("day", g.daily).eq("user_id", p.id);
        }
      }
      if (g.status === "finished" && g.pot && !g.potDone) await settlePot(roomId, g, g.abandoned ? "refund" : "win", now);
      if (g.status === "finished" && !g.abandoned && !g.histDone) await saveHistory(roomId, r.name, g);
      await Promise.all([saveGame(roomId, g), bump(roomId, g.status === "finished" ? { status: "finished" } : {})]);
    }
    return ok({ view: E.view(g, seat, now) });
  } catch (e) {
    const msg = e?.user ? e.message : "Napaka na strežniku: " + (e?.message || e);
    if (!e?.user) console.error(e);
    return new Response(JSON.stringify({ error: msg }), { status: e?.user ? 400 : 500, headers });
  }
  function ok(o) { return new Response(JSON.stringify(o), { headers }); }
});
