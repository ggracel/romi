// foqs.romi - klient. Vsa pravila preveri strežnik (edge funkcija "romi"); tukaj je samo prikaz, predogled in animacije.
import * as E from './engine.js?v=43';
import * as LV from './live.js?v=5';
import * as LN from './learn.js?v=1';
import * as IV from './invite.js?v=1';
import { createFeel } from './feel.js?v=1';
import { createBarve } from './miza-barve.js?v=1';
import { createLipa } from './miza-lipa.js?v=1';
const { validate, arrange, addOptions, addPlan, isJ, parse, val, RANKS } = E;

const SB_URL = 'https://cgnihdlprjqpawvpznsw.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNnbmloZGxwcmpxcGF3dnB6bnN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU3ODAwODAsImV4cCI6MjEwMTM1NjA4MH0.HQgn-5op-0BYAMllyE3rbhwlLPILxvl1OVnqXau_33g';
const MOCK = new URLSearchParams(location.search).has('mock');
const COLORS = ['var(--teal)', 'var(--warn)', 'var(--pos)', 'var(--viol)'];
const MH = { mv: 'home', inst: null }; // prva stran za telefon (v114)
const $ = (s) => document.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const red = (s) => s === '♥' || s === '♦';

/* ================= stanje klienta ================= */
const S = { user: null, rooms: [], room: null, players: [], view: null, sel: new Set(), order: [], sort: 'rank', offset: 0, handOrder: [], busy: false, lastLogLen: 0, prevTurn: null, prevRound: 0 };

/* ================= transport ================= */
let sb = null, iapi, api, subscribeRooms, subscribeRoom, unsubscribeRoom, auth, beacon = () => {}, kepSend = () => {};
if (!MOCK) {
  if (!window.supabase) { document.body.dataset.screen = 'login'; document.querySelector('[data-view="login"]').hidden = false; document.getElementById('lgErr').textContent = 'Prijava se ni naložila. Osveži stran.'; throw new Error('supabase-js manjka'); }
  // Brez navigator.locks: ko je hub odprt v drugem zavihku, zaklep lahko zadrži romi in getSession vrne prazno.
  sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, lock: async (_name, _timeout, fn) => fn() } });
  let memSession = null;
  sb.auth.onAuthStateChange((_e, s) => { if (s) memSession = s; });
  async function token(force) {
    let s = null;
    if (!force) { try { s = (await sb.auth.getSession()).data.session; } catch (_) { s = null; } }
    if (!s || force || (s.expires_at && s.expires_at * 1000 < Date.now() + 30000)) { try { const r = await sb.auth.refreshSession(); if (r.data.session) s = r.data.session; } catch (_) { /* naprej */ } }
    if (!s && memSession && memSession.expires_at * 1000 > Date.now()) s = memSession;
    if (s) memSession = s;
    return s ? s.access_token : null;
  }
  async function post(body, tok, fn = 'romi') { const r = await fetch(SB_URL + '/functions/v1/' + fn + '?forceFunctionRegion=eu-west-1', { method: 'POST', headers: { apikey: SB_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({ error: 'Strežnik se ne odziva. Poskusi še enkrat.' })); return { r, j }; }
  // klic, ki preživi zaprtje zavihka (keepalive), brez čakanja na odgovor
  beacon = (body) => { const tok = memSession && memSession.access_token; if (!tok) return; try { fetch(SB_URL + '/functions/v1/romi?forceFunctionRegion=eu-west-1', { method: 'POST', keepalive: true, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); } catch (_) {} };
  api = async (body) => {
    let tok = await token(false);
    if (!tok) { needLogin(); throw new Error('Prijava je potekla, prijavi se znova.'); }
    let { r, j } = await post(body, tok);
    if (r.status === 401) { tok = await token(true); if (tok) ({ r, j } = await post(body, tok)); }
    if (r.status === 401) { needLogin(); throw new Error('Prijava je potekla, prijavi se znova.'); }
    if (!r.ok) throw new Error(j.error || 'Napaka.');
    return j;
  };
  // povabila: ista prijava, ločena funkcija
  iapi = async (body) => { let tok = await token(false); if (!tok) throw new Error('Prijava je potekla, prijavi se znova.'); let { r, j } = await post(body, tok, 'romi-invite'); if (r.status === 401) { tok = await token(true); if (tok) ({ r, j } = await post(body, tok, 'romi-invite')); } if (!r.ok) throw new Error(j.error || 'Napaka.'); return j; };
  auth = {
    async session() { let s = null; try { s = (await sb.auth.getSession()).data.session; } catch (_) {} if (!s) { try { s = (await sb.auth.refreshSession()).data.session; } catch (_) {} } if (s) memSession = s; return s?.user ?? null; },
    async login(email, password) { const { data, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw new Error('Napačen e-naslov ali geslo.'); memSession = data.session; return data.user; },
    /* nov račun: ime gre v isto polje kot pri registraciji v hubu (user_metadata.name) */
    async signup(name, email, password) { const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: 'https://foqs.si/romi/' } });
      if (error) { const m = String(error.message || '').toLowerCase(); throw new Error(m.includes('registered') || m.includes('exists') ? 'Ta e-naslov že ima račun. Preklopi na Prijava.' : m.includes('password') ? 'Geslo mora imeti vsaj 6 znakov.' : m.includes('rate') || m.includes('seconds') ? 'Preveč poskusov. Počakaj minuto in poskusi znova.' : m.includes('email') ? 'Ta e-naslov ni videti pravi.' : 'Računa ni bilo mogoče ustvariti. Poskusi znova.'); }
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) throw new Error('Ta e-naslov že ima račun. Preklopi na Prijava.');
      if (!data.session) return null; memSession = data.session; return data.user; },
    /* pozabljeno geslo: pošljemo povezavo, ki človeka pripelje nazaj v Romi, kjer vpiše novo geslo */
    async recover(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      if (error) { const m = String(error.message || '').toLowerCase(); throw new Error(m.includes('rate') || m.includes('seconds') || m.includes('too many') ? 'Preveč poskusov. Počakaj minuto in poskusi znova.' : m.includes('email') ? 'Ta e-naslov ni videti pravi.' : 'Povezave ni bilo mogoče poslati. Poskusi znova.'); } },
    /* povezava iz e-pošte: #access_token=...&refresh_token=...&type=recovery (ali #error=...) */
    async recovery() { const hs = location.hash || ''; if (!/type=recovery|error=|error_code=/.test(hs)) return null; const p = new URLSearchParams(hs.slice(1)); const clean = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} };
      if (p.get('error') || p.get('error_code')) { clean(); return { err: 'Povezava ni več veljavna. Klikni Pozabljeno geslo in zahtevaj novo.' }; }
      const at = p.get('access_token'), rt = p.get('refresh_token'); if (!at || !rt) return null;
      try { const { data, error } = await sb.auth.setSession({ access_token: at, refresh_token: rt }); clean(); if (error || !data.session) return { err: 'Povezava ni več veljavna. Klikni Pozabljeno geslo in zahtevaj novo.' }; memSession = data.session; return { ok: true }; } catch (_) { clean(); return { err: 'Povezava ni več veljavna. Klikni Pozabljeno geslo in zahtevaj novo.' }; } },
    async setPassword(password) { const { data, error } = await sb.auth.updateUser({ password }); if (error) { const m = String(error.message || '').toLowerCase(); throw new Error(m.includes('different') || m.includes('same') ? 'Novo geslo mora biti drugačno od starega.' : m.includes('password') ? 'Geslo mora imeti vsaj 6 znakov.' : 'Gesla ni bilo mogoče shraniti. Zahtevaj novo povezavo.'); } return data.user; },
    async logout() { await sb.auth.signOut({ scope: 'local' }); },
  };
  let roomsCh = null, roomCh = null;
  subscribeRooms = (cb) => { if (roomsCh) return; roomsCh = sb.channel('romi-lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'romi_rooms' }, cb).on('postgres_changes', { event: '*', schema: 'public', table: 'romi_players' }, cb).subscribe(); };
  subscribeRoom = (id, cb) => { unsubscribeRoom(); roomCh = sb.channel('romi-room-' + id).on('postgres_changes', { event: '*', schema: 'public', table: 'romi_rooms', filter: 'id=eq.' + id }, cb).on('postgres_changes', { event: '*', schema: 'public', table: 'romi_players', filter: 'room_id=eq.' + id }, cb).on('broadcast', { event: 'kep' }, (m) => { try { kepIn(m.payload); } catch (_) {} }).subscribe(); };
  kepSend = (p) => { try { if (roomCh) roomCh.send({ type: 'broadcast', event: 'kep', payload: p }); } catch (_) {} };
  unsubscribeRoom = () => { if (roomCh) { sb.removeChannel(roomCh); roomCh = null; } };
} else {
  /* ---- lokalni testni način (?mock=1): igra teče v brskalniku, 3 soigralci igrajo sami ---- */
  const M = { rooms: [{ id: 'r1', name: 'Testna soba', admin: 'me', turn_time: 60, goal: 500, status: 'waiting' }], players: [{ room_id: 'r1', user_id: 'me', name: 'Gašper', seat: 0 }, { room_id: 'r1', user_id: 'b1', name: 'Jaka', seat: 1 }, { room_id: 'r1', user_id: 'b2', name: 'Nejc', seat: 2 }, { room_id: 'r1', user_id: 'b3', name: 'Maja', seat: 3 }], game: null, cbs: new Set() };
  const notify = () => M.cbs.forEach((cb) => setTimeout(cb, 30));
  const SRV = /[?&]srv=1/.test(location.search);
  const botPlay = () => { if (SRV) return; const g = M.game; if (!g || g.status !== 'playing' || g.phase === 'roundEnd' || g.paused) return; const p = g.players[g.turn]; if (p.id === 'me') return;
    setTimeout(function step() { if (Date.now() < (S.animUntil || 0) + BOT_GAP) return void setTimeout(step, 120); const g2 = M.game; if (!g2 || g2.paused || g2.players[g2.turn].id !== p.id || g2.phase === 'roundEnd') return; const now = Date.now();
      try { if (g2.phase === 'draw') E.act(g2, g2.turn, { type: 'draw', from: Math.random() < .3 && g2.discard.length ? 'top' : 'deck' }, now);
        const hand = p.hand.map(parse); let laid = false;
        for (let a = 0; a < hand.length && !laid; a++) for (let b = a + 1; b < hand.length && !laid; b++) for (let c = b + 1; c < hand.length && !laid; c++) { const cs = [hand[a], hand[b], hand[c]]; if (validate(cs) && p.hand.length > 3) { E.act(g2, g2.turn, { type: 'lay', ids: cs.map((x) => x.id) }, now); laid = true; } }
        const nonJ = p.hand.filter((c) => !isJ(c)); const pool = nonJ.length ? nonJ : p.hand; E.act(g2, g2.turn, { type: 'discard', id: pool[0] }, now);
      } catch (e) { console.warn('bot', e.message); E.checkTimeout(g2, now + 999999); }
      mockAward(g2); notify(); botPlay(); }, 1500 + Math.random() * 1500); };
  const botsReady = () => setTimeout(() => { const g = M.game; if (g && g.phase === 'roundEnd') { g.players.forEach((p) => { if (p.id !== 'me') p.ready = true; }); if (g.players.every((p) => p.ready)) { E.startRound(g, Date.now()); botPlay(); } notify(); } }, 2500);
  const mDay = () => new Date().toISOString().slice(0, 10);
  M.camp = { 1: 3, 2: 2, 3: 1 }; M.taskProg = { play1: 0, lay: 2, swap: 1 }; M.taskClaimed = [];
  M.wallet = { coins: 340, streak: 2, last_daily: '', owned: ['back_classic', 'face_classic'], back: 'classic', face: 'classic', felt: 'classic', frame: 'classic', fx: 'classic', snd: 'classic' }; M.dailyResult = null;
  const MSHOP = { back_gold: 400, back_night: 300, back_wine: 300, face_big: 500, felt_zelena: 250, felt_modra: 250, felt_bordo: 250, felt_kava: 250, felt_grafit: 250, back_ember: 900, back_topo: 1000, back_marmor: 1000, back_nebo: 1200, back_deco: 1200, back_neon: 1500, felt_karo: 400, felt_les: 450, felt_zvezdna: 500, felt_casino: 700, felt_stiribarve: 1200, felt_lipa: 1500, frame_neon: 250, frame_gold: 300, frame_ruleta: 800, frame_fire: 900, frame_volt: 1000, frame_opal: 1000, frame_aurora: 1000, frame_sunset: 1000, fx_sij: 300, fx_odmev: 400, fx_as: 400, snd_karta: 150, snd_pop: 200, snd_svist: 300, snd_prdec: 400, snd_surprise: 400 };
  const mockTasks = (g) => { if (!g) return; const p = g.players[0]; const ev = p.ev || {}, sent = p.evSent || {}; for (const k of Object.keys(ev)) M.taskProg[k] = (M.taskProg[k] || 0) + (ev[k] - (sent[k] || 0)); p.evSent = { ...ev }; if (g.status === 'finished' && !g.tasksDone && !g.abandoned) { g.tasksDone = true; M.taskProg.play1 = (M.taskProg.play1 || 0) + 1; } };
  const mockCamp = (g) => { if (!g || !g.campaign || g.status !== 'finished' || g.coinsDone || g.abandoned) return; g.coinsDone = true; g.awards = {}; const res = E.campaignResult(g); if (!res) return; const lv = E.CAMPAIGN.levels.find((x) => x.n === g.campaign); const prev = M.camp[g.campaign] || 0; const parts = []; if (res.won && !prev) parts.push({ label: 'Prva zmaga na nivoju ' + lv.n, n: lv.coins }); if (res.stars > prev) parts.push({ label: 'Nove zvezdice ×' + (res.stars - prev), n: 10 * (res.stars - prev) }); if (res.won && prev) parts.push({ label: 'Spet zmaga', n: 5 }); const total = parts.reduce((a, x) => a + x.n, 0); if (res.stars > prev) M.camp[g.campaign] = res.stars; M.wallet.coins += total; let unlock = null; if (res.won && !prev && lv.unlock) { M.wallet.owned.push(...[].concat(lv.unlock)); unlock = lv.unlock; } g.awards[res.seat] = { total, parts, credited: total, place: res.won ? 0 : 1, campaign: { ...res, prev, unlock } }; };
  M.coins = { b1: 732, b2: 210, b3: 130 };
  const mockPot = (g) => { if (!g || !g.pot || g.potDone || g.status !== 'finished') return; g.potDone = true; const st = g.stakes || Object.fromEntries(g.players.map((p) => [p.seat, g.stake])); const give = (seat, n) => { const id = g.players[seat].id; if (id === 'me') M.wallet.coins += n; else if (M.coins[id] != null) M.coins[id] += n; };
    if (g.abandoned || !g.finishedNaturally) { const amts = {}; Object.entries(st).forEach(([k, v]) => { give(+k, v); amts[g.players[+k].id] = v; }); g.potBack = { each: g.stake, n: Object.keys(st).length, amts }; }
    else { const w = g.players[g.winner]; const sp = E.potSplit(Object.fromEntries(Object.entries(st).map(([k, v]) => [String(k), v])), String(w.seat)); Object.entries(sp).forEach(([k, v]) => give(+k, v)); g.potWin = { seat: w.seat, total: sp[String(w.seat)], back: Object.fromEntries(Object.entries(sp).filter(([k, v]) => k !== String(w.seat) && v > 0)) }; } };
  const mockAward = (g) => { mockPot(g); mockTasks(g); mockCamp(g); if (g && g.status === 'finished' && !g.coinsDone && !g.abandoned && (g.finishedNaturally || g.daily)) { g.coinsDone = true; g.awards = {}; const aw = E.computeAwards(g) || {}; for (const [st, a] of Object.entries(aw)) { g.awards[st] = { ...a, credited: a.total, limited: false }; if (g.players[+st].id === 'me') { M.wallet.coins += a.total; if (g.daily) M.dailyResult = { ...M.dailyResult, score: g.rounds[0][+st], won: a.place === 0 }; } } } };
  api = async (body) => { const now = Date.now(); await new Promise((r) => setTimeout(r, window.__slow || 80));
    if (body.action === 'wallet') { const w = M.wallet; const pr = M.taskProg; const tasks = [['play1', 'Odigraj eno igro do konca', 1, 'play1'], ['lay3', 'Položi 3 kombinacije', 3, 'lay'], ['swap', 'Zamenjaj jokerja na mizi', 1, 'swap']].map(([key, label, target, ek]) => ({ key, label, target, progress: Math.min(target, pr[ek] || 0), claimed: M.taskClaimed.includes(ek), reward: 15 }));
      return { wallet: { ...w }, today: mDay(), dailyAvail: w.last_daily !== mDay(), nextDaily: { streak: w.streak >= 7 ? 1 : w.streak + 1, amount: 0 }, dailyResult: M.dailyResult, tasks, tasksBonus: { amount: 20, claimed: M.taskClaimed.includes('all') } }; }
    if (body.action === 'claim_task') { const ek = { play1: 'play1', lay3: 'lay', swap: 'swap' }[body.key]; const tg = { play1: 1, lay3: 3, swap: 1 }[body.key]; if ((M.taskProg[ek] || 0) < tg) throw new Error('Naloga še ni opravljena.'); if (M.taskClaimed.includes(ek)) throw new Error('To si že pobral.'); M.taskClaimed.push(ek); M.wallet.coins += 15; let bonus = 0; if (['play1', 'lay', 'swap'].every((k) => M.taskClaimed.includes(k)) && !M.taskClaimed.includes('all')) { M.taskClaimed.push('all'); bonus = 20; M.wallet.coins += 20; } return { claim: { ok: true, amount: 15, bonus }, wallet: { ...M.wallet } }; }
    if (body.action === 'campaign_info') { const tot = Object.values(M.camp).reduce((a, b) => a + b, 0); return { stars: { ...M.camp }, total: tot, top: [{ name: 'Jaka', total: 11, user_id: 'b1', stars: { 1: 3, 2: 2, 3: 3, 4: 2, 5: 1 } }, { name: 'Anžej', total: 20, user_id: 'b2', stars: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, 1 + (i * 5) % 3])) }, { name: 'Gašper', total: tot, user_id: 'me', stars: { ...M.camp } }].sort((a, b) => b.total - a.total) }; }
    if (body.action === 'campaign_start') { const lv = E.CAMPAIGN.levels.find((x) => x.n === +body.level); if (!E.campOpen(M.camp, lv.n)) throw new Error('Najprej premagaj prejšnji nivo.'); const ps = [{ user_id: 'me', name: 'Gašper', seat: 0 }, ...lv.bots.map(([nm, l], i) => ({ user_id: 'c' + i, name: nm, seat: i + 1, is_bot: true, lvl: l }))];
      M.game = E.newGame(ps, body.noTimer ? 3600 : 90, lv.goal); M.game.campaign = lv.n; M.game.noTimer = !!body.noTimer; M.game.starter = 0; E.startRound(M.game, now);
      M.dailyRoom = { id: 'k' + lv.n, name: 'Kampanja · ' + lv.n + '. ' + lv.title, admin: 'me', turn_time: 90, goal: lv.goal, status: 'playing', private: true }; botPlay(); return { room: M.dailyRoom, view: JSON.parse(JSON.stringify(E.view(M.game, 0, now))) }; }
    if (body.action === 'feedback') { M.fb = M.fb || []; M.fb.push({ ...body, at: Date.now() }); return { ok: true, id: M.fb.length }; }
    if (body.action === 'spin_daily') { const w = M.wallet; if (w.last_daily === mDay()) return { spin: { ok: false }, wallet: { ...w } }; w.streak = w.streak >= 7 ? 1 : w.streak + 1; const s7 = w.streak === 7; const T7 = [[34, 100, 0], [27, 150, 0], [8, 0, 5], [18, 300, 0], [10, 500, 0], [3, 0, 0]], T1 = [[40, 10, 0], [25, 20, 0], [18, 40, 0], [4, 0, 2], [10, 100, 0], [3, 300, 0]]; const T = s7 ? T7 : T1; let r = Math.random() * 100, idx = 0; if (M.spinForce != null) idx = M.spinForce; else for (let i = 0; i < T.length; i++) { r -= T[i][0]; if (r < 0) { idx = i; break; } }
      let amount = T[idx][1]; const hints = T[idx][2]; let item = null, dup = false; if (s7 && idx === 5) { if (w.owned.includes('back_krona')) { dup = true; amount = 500; } else { item = 'back_krona'; w.owned.push(item); } } w.coins += amount; w.free_hints = (w.free_hints || 0) + hints; w.last_daily = mDay(); return { spin: { ok: true, streak: w.streak, idx, amount, hints, item, dup, coins: w.coins }, wallet: { ...w, owned: [...w.owned] } }; }
    if (body.action === 'claim_daily') { const w = M.wallet; if (w.last_daily === mDay()) return { claim: { ok: false }, wallet: { ...w } }; w.streak++; const amt = [10, 15, 20, 25, 30, 40, 80][w.streak - 1]; w.coins += amt; w.last_daily = mDay(); return { claim: { ok: true, amount: amt, streak: w.streak }, wallet: { ...w } }; }
    if (body.action === 'buy') { const w = M.wallet; const pr = MSHOP[body.item]; if (!pr) throw new Error('Tega v trgovini ni.'); if (w.owned.includes(body.item)) throw new Error('To že imaš.'); if (w.coins < pr) throw new Error('Premalo cekinov.'); w.coins -= pr; w.owned.push(body.item); return { wallet: { ...w } }; }
    if (body.action === 'equip') { const w = M.wallet; if (!w.owned.includes(body.item) && !body.item.endsWith('_classic')) throw new Error('Tega še nimaš.'); const [k, n] = body.item.split('_'); w[k] = n; return { wallet: { ...w } }; }
    if (body.action === 'daily_start') { if (M.dailyResult) throw new Error('Današnji izziv je že odigran. Nov te čaka jutri.'); const ps = [{ user_id: 'me', name: 'Gašper', seat: 0 }, { user_id: 'b1', name: 'Ana', seat: 1, is_bot: true }, { user_id: 'b2', name: 'Bor', seat: 2, is_bot: true }];
      M.game = E.newGame(ps, 120, 9999); M.game.seed = E.seedOf('romi-' + mDay()); M.game.maxRounds = 1; M.game.daily = mDay(); M.game.starter = 0; M.game.players.forEach((p, i) => (p.bot = i > 0)); E.startRound(M.game, now);
      M.dailyRoom = { id: 'd1', name: 'Dnevni izziv', admin: 'me', turn_time: 120, goal: 9999, status: 'playing', private: true }; M.dailyResult = { score: null }; botPlay(); return { room: M.dailyRoom, view: JSON.parse(JSON.stringify(E.view(M.game, 0, now))) }; }
    const mTake = (id, n) => { if (id === 'me') M.wallet.coins -= n; else M.coins[id] -= n; };
    const mCoin = (id) => (id === 'me' ? M.wallet.coins : (M.coins[id] ?? 0)); const mHum = () => M.players.filter((p) => !p.is_bot);
    const mInfo = (st) => { const bots = M.players.some((p) => p.is_bot), bids = M.rooms[0].bids || {}, eff = {}, cap = {}; if (st > 0 && !bots) mHum().forEach((p) => { eff[p.user_id] = E.effStake(st, bids[p.user_id], mCoin(p.user_id)); cap[p.user_id] = Math.min(500, mCoin(p.user_id)); });
      return { stake: st, bots, max: bots ? 0 : Math.max(0, Math.min(500, mCoin(M.rooms[0].admin || 'me'))), short: st > 0 ? mHum().filter((p) => mCoin(p.user_id) < st).map((p) => p.user_id) : [], eff, cap, open: 1 }; };
    if (body.action === 'bid') { const st = M.rooms[0].stake || 0; if (!(st > 0)) throw new Error('V tej sobi ni vložka.'); const want = Math.floor(+body.to); if (want > Math.min(500, mCoin('me'))) throw new Error('Toliko cekinov nimaš.'); const to = E.effStake(st, want, mCoin('me')); M.rooms[0].bids = { ...(M.rooms[0].bids || {}) }; if (to === E.effStake(st, null, mCoin('me'))) delete M.rooms[0].bids.me; else M.rooms[0].bids.me = to;
      // testni soigralci se odzovejo: eden izenači, drugi včasih dvigne
      clearTimeout(M.bidT); M.bidT = setTimeout(() => { const inf = mInfo(st), top = Math.max(0, ...Object.values(inf.eff)); const oth = mHum().filter((p) => p.user_id !== 'me'); if (!oth.length || M.rooms[0].status !== 'waiting') return; const a = oth[0]; M.rooms[0].bids = { ...M.rooms[0].bids, [a.user_id]: Math.min(top, inf.cap[a.user_id]) }; if (oth[1] && Math.random() < .5 && inf.cap[oth[1].user_id] >= top + 25) M.rooms[0].bids[oth[1].user_id] = top + 25; notify(); }, 1300);
      notify(); return { room: M.rooms[0], info: mInfo(st) }; }
    if (body.action === 'create') { M.rooms[0] = { ...M.rooms[0], name: body.name, turn_time: body.turn_time, status: 'waiting', stake: Math.max(0, Math.min(500, M.wallet.coins, Math.floor(+body.stake || 0))) }; M.game = null; notify(); return { room: M.rooms[0] }; }
    if (body.action === 'stake_info') return { info: mInfo(M.rooms[0].stake || 0) };
    if (body.action === 'set_stake') { const w = Math.max(0, Math.min(500, Math.floor(+body.stake || 0))); const inf = mInfo(w); if (w > 0 && inf.bots) throw new Error('V sobi z botom vložek ni mogoč.'); if (w > inf.max) throw new Error('Največja možna osnova je ' + inf.max + ' cekinov, ker jih imaš toliko.'); M.rooms[0].stake = w; if (!w) M.rooms[0].bids = {}; notify(); return { room: M.rooms[0], info: mInfo(w) }; }
    if (body.action === 'add_bot') { const names = ['Bot Ana', 'Bot Bor']; const off = M.rooms[0].stake > 0; M.rooms[0].stake = 0; M.players.push({ room_id: 'r1', user_id: 'x' + M.players.length, name: names[0], seat: M.players.length, is_bot: true }); notify(); return { room: M.rooms[0], players: M.players, stakeOff: off }; }
    if (body.action === 'join') return { room: M.rooms[0] };
    if (body.action === 'leave') { const bb = M.rooms[0].bet; if (bb && !bb.done && M.rooms[0].status === 'waiting') { clearTimeout(M.betT); bb.order.forEach((id) => { if (id === 'me') M.wallet.coins += bb.cur[id]; else M.coins[id] += bb.cur[id]; }); M.rooms[0].bet = null; notify(); } if (M.rooms[0].status === 'saved') { M.players = M.players.filter((p) => p.user_id !== 'me'); notify(); } return {}; }
    if (body.action === 'kick') { M.players = M.players.filter((p) => p.user_id !== body.user_id); notify(); return {}; }
    const mBetStart = () => { const b = M.rooms[0].bet; M.game = E.newGame(M.players, M.rooms[0].turn_time, 500); M.game.starter = 0; M.game.stake = b.base; M.game.pot = E.betPot(b); M.game.stakes = {}; M.players.forEach((p, i) => (M.game.stakes[i] = b.cur[p.user_id] || 0)); return mGo(); };
    const mBetBot = () => { clearTimeout(M.betT); const b = M.rooms[0].bet; if (!b || b.done || b.turn === 'me' || M.betStop) return; M.betT = setTimeout(() => { const b2 = M.rooms[0].bet; if (!b2 || b2.done || b2.turn === 'me') return; const id = b2.turn; const o = E.betOpts(b2, id); let t = 'check', to;
        if (id === 'b1') { if (o.raise.length && b2.raises[id] < 2 && b2.top < 200 && Math.random() < .6) { t = 'raise'; to = o.raise[Math.min(1, o.raise.length - 1)]; } else t = o.check ? 'check' : b2.top <= 300 ? 'call' : 'fold'; }
        else t = o.check ? 'check' : (b2.top <= 150 || o.allin) ? 'call' : 'fold';
        const d = E.betAct(b2, id, t, to, Date.now()); if (d) mTake(id, d); if (b2.done) mBetStart(); else mBetBot(); notify(); }, 1300 + Math.random() * 800); };
    if (body.action === 'bet' || body.action === 'bet_tick') { const b = M.rooms[0].bet; if (!b || M.rooms[0].status !== 'waiting') throw new Error('Krog stav ne teče.'); if (b.done) return { bet: b };
      if (body.action === 'bet_tick') { if (!E.betTimeout(b, now, 1200)) return { bet: b }; } else { const d = E.betAct(b, 'me', body.type, body.to, now); if (d) mTake('me', d); }
      let view = null; if (b.done) view = mBetStart(); else mBetBot(); notify(); return view ? { bet: b, view } : { bet: b }; }
    if (body.action === 'start' && body.open && (M.rooms[0].stake || 0) > 0 && !M.players.some((p) => p.is_bot)) { const st0 = M.rooms[0].stake, inf = mInfo(st0), pay = Object.entries(inf.eff).filter(([, v]) => v > 0); M.game = E.newGame(M.players, M.rooms[0].turn_time, 500); M.game.starter = 0; M.rooms[0].bids = {};
      if (pay.length >= 2) { pay.forEach(([id, v]) => mTake(id, v)); M.game.stake = st0; M.game.pot = pay.reduce((x, [, v]) => x + v, 0); M.game.stakes = {}; M.players.forEach((p, i) => (M.game.stakes[i] = inf.eff[p.user_id] || 0)); } return { view: mGo() }; }
    if (body.action === 'start') { const st0 = M.rooms[0].stake || 0; if (st0 > 0) { const inf = mInfo(st0); if (inf.short.length) throw new Error(M.players.filter((p) => inf.short.includes(p.user_id)).map((p) => p.name).join(', ') + ' nima dovolj cekinov za vložek ' + st0 + '.'); }
      if (st0 > 0 && !M.players.some((p) => p.is_bot)) { if (M.rooms[0].bet && !M.rooms[0].bet.done) throw new Error('Krog stav že teče.'); mHum().forEach((p) => mTake(p.user_id, st0)); M.rooms[0].bet = E.betNew(M.players.map((p) => ({ id: p.user_id, name: p.name, coins: mCoin(p.user_id) })), st0, now); mBetBot(); notify(); return { bet: M.rooms[0].bet }; }
      M.game = E.newGame(M.players, M.rooms[0].turn_time, 500); M.game.starter = 0; return { view: mGo() }; }
    function mGo() { const now = Date.now(); [['fire', 'sij'], ['ruleta', 'as'], ['aurora', 'odmev']].forEach(([f, x], i) => { const p = M.game.players[i + 1]; if (p) { p.back = ['pivo', 'neon', 'nebo'][i]; p.frame = f; p.fx = x; p.snd = ['prdec', 'pop', 'svist'][i]; } }); E.startRound(M.game, now); M.rooms[0].status = 'playing'; notify(); botPlay(); return JSON.parse(JSON.stringify(E.view(M.game, 0, now))); }
    if (body.action === 'end') { M.game.status = 'finished'; M.rooms[0].status = 'finished'; mockAward(M.game); notify(); return {}; }
    const mSum = (g) => ({ round: g.round, goal: g.goal, turn: g.players[g.turn].name, players: g.players.map((p) => ({ id: p.id, name: p.name, score: p.score, bot: !!p.bot && !p.left, away: !!p.away })) });
    if (body.action === 'save') { const g = M.game, r = M.rooms[0]; if (M.savedOther && !body.confirm) return { needConfirm: true, other: 'Stara igra' }; M.savedOther = false; g.paused = true; g.pausedAt = now; g.savedUntil = g.savedUntil || now + 864e5; r.status = 'saved'; r.saved_ids = g.players.filter((p) => !p.bot).map((p) => p.id); r.saved_until = new Date(g.savedUntil).toISOString(); M.players = M.players.filter((p) => p.is_bot); notify(); return { saved: true, until: g.savedUntil }; }
    if (body.action === 'saved_list') { const r = M.rooms[0]; const meIn = M.players.some((p) => p.user_id === 'me'); return { saved: M.game && r.saved_ids && (r.status === 'saved' || (r.status === 'playing' && !meIn)) ? [{ room: { ...r }, sum: mSum(M.game) }] : [] }; }
    if (body.action === 'saved_info') { return { room: { ...M.rooms[0] }, sum: mSum(M.game), present: M.players.filter((p) => !p.is_bot).map((p) => p.user_id) }; }
    if (body.action === 'rejoin') { const g = M.game, r = M.rooms[0]; const seat = g.players.findIndex((p) => p.id === 'me'); if (!M.players.some((p) => p.user_id === 'me')) M.players.push({ room_id: r.id, user_id: 'me', name: g.players[seat].name, seat }); if (r.status === 'playing') g.players[seat].away = false; notify(); return { room: { ...r } }; }
    if (body.action === 'resume_saved') { const g = M.game, r = M.rooms[0]; const present = M.players.filter((p) => !p.is_bot).map((p) => p.user_id); if (g.players.filter((p) => p.bot || present.includes(p.id)).length < 2) throw new Error('Za nadaljevanje mora biti v sobi vsaj še en igralec.'); E.resumeSaved(g, present, now); r.status = 'playing'; notify(); botPlay(); return { room: { ...r }, view: JSON.parse(JSON.stringify(E.view(g, 0, now))) }; }
    const g = M.game; if (!g) throw new Error('Igra še ni začeta.');
    if (body.action === 'quit') { E.quit(g, 0, now); M.players = M.players.filter((p) => p.user_id !== 'me'); notify(); return { quit: true }; }
    if (body.action === 'hint') { const fh = M.wallet.free_hints || 0; if (!fh && M.wallet.coins < 20) throw new Error('Za namig rabiš 20 cekinov.'); const h = E.findHint(g, 0); if (h) { if (fh) M.wallet.free_hints = fh - 1; else M.wallet.coins -= 20; } return { hint: h, free: !!(h && fh), freeLeft: M.wallet.free_hints || 0, view: JSON.parse(JSON.stringify(E.view(g, 0, now))) }; }
    if (body.action === 'pause') { g.paused = true; g.pausedAt = now; } else if (body.action === 'resume') { g.turnStarted += now - g.pausedAt; g.pausedMs = (g.pausedMs || 0) + (now - g.pausedAt); g.paused = false; botPlay(); }
    else if (body.action === 'view' || body.action === 'tick') { if (SRV) { g.players.forEach((p) => { if (p.id !== 'me' && !p.bot) { p.bot = true; p.lvl = 3; } }); if (E.checkTimeout(g, now) || E.botStep(g, now)) setTimeout(notify, 500 + Math.random() * 900); } else if (E.checkTimeout(g, now)) { botPlay(); notify(); } mockAward(g); return { view: JSON.parse(JSON.stringify(E.view(g, 0, now))) }; }
    else { if (E.checkTimeout(g, now)) { botPlay(); throw new Error('Čas je potekel, poteza se je odigrala sama.'); } E.act(g, 0, { type: body.action, ...body }, now); if (body.action === 'discard') botPlay(); if (g.phase === 'roundEnd') botsReady(); }
    mockAward(g); notify(); return { view: JSON.parse(JSON.stringify(E.view(g, 0, now))) }; };
  auth = { async session() { return { id: 'me', email: 'gasper@foqs.si', created_at: /[?&]new=1/.test(location.search) ? new Date().toISOString() : '2026-01-01T00:00:00Z', user_metadata: { name: 'Gašper' } }; }, async login() { return this.session(); }, async signup(name) { const u = await this.session(); u.user_metadata.name = name; return u; }, async recover() {}, async recovery() { return /type=recovery/.test(location.hash) ? { ok: true } : /error=/.test(location.hash) ? { err: 'Povezava ni več veljavna. Klikni Pozabljeno geslo in zahtevaj novo.' } : null; }, async setPassword() { return this.session(); }, async logout() {} };
  subscribeRooms = (cb) => M.cbs.add(cb); subscribeRoom = (id, cb) => M.cbs.add(cb); unsubscribeRoom = () => {};
  window.__mock = M;
  // sobe/igralci v mocku beremo iz M namesto iz baze
  window.__mockRooms = () => ({ rooms: M.rooms, players: M.players, dailyRoom: M.dailyRoom });
}

/* ================= pomožno ================= */
let tt; function toast(msg, kind = '', ms = 2400) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show ' + kind; clearTimeout(tt); tt = setTimeout(() => (t.className = 'toast'), ms); }
function show(name) { document.body.dataset.screen = name; $$('.view').forEach((v) => (v.hidden = v.dataset.view !== name)); fbVis(); LN.screen(name); campLook(); }
function ini(n) { return (n || '?').trim()[0].toUpperCase(); }
function myName() { const m = S.user?.user_metadata || {}; return m.name || m.full_name || (S.user?.email || '').split('@')[0]; }
// odprte stave: te klice opravi baza neposredno (kot pri igrah v živo); v testnem načinu jih odigra testni strežnik
async function rrpc(fn, rid, args) {
  if (MOCK) { if (fn === 'romi_bid_info') return (await api({ room_id: rid, action: 'stake_info' })).info; if (fn === 'romi_set_base') { const r = await api({ room_id: rid, action: 'set_stake', stake: args.p_stake }); return { stake: r.room.stake, info: r.info }; }
    if (fn === 'romi_bid') { const r = await api({ room_id: rid, action: 'bid', to: args.p_to }); return { bids: r.room.bids || {}, info: r.info }; } return { mode: 'mock' }; }
  const { data, error } = await sb.rpc(fn, { p_room: rid, ...(args || {}) }); if (error) throw new Error(error.message || 'Napaka'); return data; }
/* v128: merjenje odzivnosti. Zadnjih 300 klicev strežnika (kaj, koliko ms) in zastoji risanja nad 250 ms ostanejo v spominu brskalnika
   in se priložijo poročilu v Predlogi in napake. Nikamor se ne pošiljajo sami. */
const NETLOG = [], JANK = []; { const raw = api; api = async (body) => { const t = performance.now(); let ok = 1; try { return await raw(body); } catch (e) { ok = 0; throw e; } finally { NETLOG.push([(body && body.action) || '?', Math.round(performance.now() - t), ok, Date.now()]); if (NETLOG.length > 300) NETLOG.shift(); } }; }
{ let p = performance.now(); const f = (t) => { const d = t - p; p = t; if (d > 250 && document.visibilityState === 'visible' && document.body.dataset.screen === 'game') { JANK.push([Math.round(d), Date.now()]); if (JANK.length > 60) JANK.shift(); } requestAnimationFrame(f); }; requestAnimationFrame(f); document.addEventListener('visibilitychange', () => { p = performance.now(); }); }
function netSum() { const now = Date.now(), L = NETLOG.filter((x) => now - x[3] < 30 * 60000), ms = L.map((x) => x[1]).sort((a, b) => a - b), q = (k) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * k))] : null), J = JANK.filter((x) => now - x[1] < 30 * 60000);
  return { n: L.length, p50: q(.5), p95: q(.95), max: q(1), err: L.filter((x) => !x[2]).length, slow: L.filter((x) => x[1] > 800).slice(-10).map((x) => [x[0], x[1], Math.round((now - x[3]) / 1000)]), stalls: J.length, stallMax: J.length ? Math.max(...J.map((x) => x[0])) : 0, lastStalls: J.slice(-6).map((x) => [x[0], Math.round((now - x[1]) / 1000)]) }; }
window.__net = netSum;
async function call(body, { quiet } = {}) {
  if (S.busy && !quiet) return null; if (quiet && S.pending) return null; S.busy = !quiet; if (!quiet) document.body.classList.add('wait');
  const my = ++S.seq;
  try { const r = await api({ room_id: S.room?.id, ...body }); if (r.view && my > S.applied && !S.pending) { S.applied = my; applyView(r.view); } if (r.players && !r.view) { S.room = r.room || S.room; S.players = r.players; if (document.body.dataset.screen === 'create') renderRoom(); } return r; }
  catch (e) { if (!quiet) toast(e.message, 'bad'); else console.warn(e.message); return null; }
  finally { if (!quiet) S.busy = false; document.body.classList.remove('wait'); }
}
// poteze v igri: takoj lokalno, strežniku po vrsti (brez čakanja na odgovor prejšnje); pogled vzamemo samo iz zadnjega odgovora
S.q = Promise.resolve(); S.pending = 0; S.seq = 0; S.applied = 0;
function play(body) {
  S.pending++; const my = ++S.seq;
  const run = async () => { try { const r = await api({ room_id: S.room?.id, ...body }); if (r.view && S.pending === 1 && my > S.applied) { S.applied = my; applyView(r.view); } return r; }
    catch (e) { toast(e.message, 'bad'); S.needSync = true; return null; }
    finally { S.pending--; if (!S.pending && S.needSync) { S.needSync = false; viewSoon(); } } };
  const p = S.q.then(run); S.q = p; return p;
}

/* ================= karte ================= */
const PIPS = { 3: [[1, 0], [1, 3], [1, 6]], 4: [[0, 0], [2, 0], [0, 6], [2, 6]], 5: [[0, 0], [2, 0], [1, 3], [0, 6], [2, 6]], 6: [[0, 0], [2, 0], [0, 3], [2, 3], [0, 6], [2, 6]], 7: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [0, 6], [2, 6]], 8: [[0, 0], [2, 0], [1, 1.5], [0, 3], [2, 3], [1, 4.5], [0, 6], [2, 6]], 9: [[0, 0], [2, 0], [0, 2], [2, 2], [1, 3], [0, 4], [2, 4], [0, 6], [2, 6]], 10: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2], [0, 4], [2, 4], [1, 5], [0, 6], [2, 6]] };
function cardEl(c, cls = '', as = null) {
  if (typeof c === 'string') c = parse(c);
  const e = document.createElement('div');
  e.className = 'card ' + (red(c.s) ? 'red ' : '') + (isJ(c) ? 'joker ' : '') + cls; e.dataset.id = c.id;
  const ix = `<span class="ix">${c.r}<i>${c.s}</i></span><span class="ix b">${c.r}<i>${c.s}</i></span>`;
  if (isJ(c)) { e.innerHTML = ix + `<div class="jk"><b>2</b></div><b class="jl">${as && as.r !== '?' ? '= ' + as.r + (as.s !== '?' ? as.s : '') : 'JOKER'}</b>`; return e; }
  if (c.r === 'A') e.innerHTML = ix + `<div class="ace">${c.s}</div>`;
  else if (['J', 'Q', 'K'].includes(c.r)) e.innerHTML = ix + `<div class="face"><b data-s="${c.s}">${c.r}</b><small>${{ J: 'FANT', Q: 'DAMA', K: 'KRALJ' }[c.r]}</small></div>`;
  else { const n = +c.r; e.innerHTML = ix + `<div class="pips">${(PIPS[n] || []).map(([x, y]) => `<span class="${y > 3 ? 'f' : ''}" style="left:${x * 50}%;top:${y / 6 * 100}%">${c.s}</span>`).join('')}</div>`; }
  return e;
}
function backEl(skin) { const e = document.createElement('div'); e.className = 'card back' + (skin ? ' v-' + skin : ''); e.innerHTML = '<i class="q"></i>'; return e; }
const RVH = (c) => (E.RV(c) === 1 ? 14 : E.RV(c)); // As je najvišji
/* "kar paše skupaj": najprej cele kombinacije (nizi, seti), potem pari in sosedi, potem jokerji, na koncu ostale po vrednosti */
function groupSort(h) { const J = h.filter((c) => E.isJ(c)), N = h.filter((c) => !E.isJ(c)); const cand = [];
  for (const s of E.SUITS) { const xs = N.filter((c) => c.s === s).sort((a, b) => RVH(a) - RVH(b)); let run = []; for (const c of xs) { if (run.length && RVH(c) === RVH(run[run.length - 1]) + 1) run.push(c); else { if (run.length >= 3) cand.push(run); run = [c]; } } if (run.length >= 3) cand.push(run); }
  for (const r of E.RANKS) { const xs = N.filter((c) => c.r === r); const u = xs.filter((c, i) => xs.findIndex((d) => d.s === c.s) === i); if (u.length >= 3) cand.push(u.slice(0, 4)); }
  cand.sort((a, b) => b.length - a.length); const used = new Set(), out = [];
  for (const g of cand) if (g.every((c) => !used.has(c.id))) { g.forEach((c) => used.add(c.id)); out.push(...g); }
  let rest = N.filter((c) => !used.has(c.id)).sort((a, b) => RVH(a) - RVH(b) || E.SUITS.indexOf(a.s) - E.SUITS.indexOf(b.s)); const pairs = [];
  // pari: najprej ista vrednost, potem sosedi iste barve, potem razmik ena karta
  const cp = []; rest.forEach((c, i) => rest.slice(i + 1).forEach((d) => { const sc = d.r === c.r ? 3 : d.s === c.s && Math.abs(RVH(d) - RVH(c)) === 1 ? 2 : d.s === c.s && Math.abs(RVH(d) - RVH(c)) === 2 ? 1 : 0; if (sc) cp.push([sc, c, d]); }));
  cp.sort((x, y) => y[0] - x[0]); for (const [, c, d] of cp) if (!used.has(c.id) && !used.has(d.id)) { used.add(c.id); used.add(d.id); pairs.push(...(RVH(c) <= RVH(d) ? [c, d] : [d, c])); }
  rest = rest.filter((c) => !used.has(c.id)); return [...out, ...pairs, ...J, ...rest]; }
function sortHand(h, mode) { if (mode === 'group') return groupSort(h); const key = mode === 'rank' ? (c) => RVH(c) * 10 + E.SUITS.indexOf(c.s) : (c) => E.SUITS.indexOf(c.s) * 20 + RVH(c); return [...h].sort((a, b) => key(a) - key(b)); }
/* vrstni red kart v roki: uporabnik ga lahko premika z miško; nove karte gredo na konec */
function handOrdered(hand) {
  const ids = hand.map((c) => c.id);
  // samodejno razvrščanje: ko se roka spremeni (vlečeš, položiš), se karte uredijo po izbranem načinu
  if (S.sortAuto) { const key = [...ids].sort().join(','); if (key !== S.sortKey) { S.sortKey = key; S.handOrder = sortHand(hand, S.sort).map((c) => c.id); } }
  S.handOrder = (S.handOrder || []).filter((id) => ids.includes(id));
  for (const id of ids) if (!S.handOrder.includes(id)) S.handOrder.push(id);
  return S.handOrder.map((id) => hand.find((c) => c.id === id));
}
function applySort(mode) { const v = S.view; if (!v) return; gsnd('sort'); S.handOrder = sortHand(v.me.hand.map(parse), mode).map((c) => c.id); render(); }

/* ================= telefon / tablica ================= */
function layoutMode() {
  const w = innerWidth, h = innerHeight, b = document.body.classList; const mob = w < 1100 || h < 600;
  b.toggle('mob', mob); b.toggle('por', mob && h >= w); b.toggle('land', mob && w > h); b.toggle('tab', mob && Math.min(w, h) >= 700);
  if (!mob) b.remove('menu-open');
}
layoutMode();
let rsT; addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { layoutMode(); if (document.body.dataset.screen === 'lobby' && typeof hubSync === 'function') hubSync(); if (S.view && document.body.dataset.screen === 'game') render(); }, 120); });
/* ================= novosti ob posodobitvi =================
   A: pikice na novih stvareh (miška čez ali tap = videno), B: kartica "Novo" v glavnem meniju (enkrat), potem en teden kot oznaka "Novo".
   Videno se shrani na račun (user_metadata), zato se ne ponovi na drugi napravi. Pravil igre tu nikoli ne omenjamo. */
const NEWS = { id: '2026-12-g', from: '2026-12-12', chipDays: 7, dotDays: 30, items: [], slides: [
  { id: 'gtbl', desk: 1, a: 'pod', k: 'Novo', t: 'Prva miza, ki se odziva na igro', d: 'Graclova miza zdaj rahlo sveti glede na to, kaj se dogaja: kdo je na potezi, kdo je tik pred koncem, kdaj kdo položi karte. Vidi jo samo tisti, ki jo ima izbrano. Takih miz bo še več.', c: 'rgba(70,190,197,.30)' },
  { id: 'polica', a: 'pod', k: 'Kampanja', t: 'Nova vas: Polica', d: 'Pot proti Ljubljani se nadaljuje. Polica se odpre, ko premagaš Polžarja v Višnji Gori. Šef Jakob s Hriba čuva mizo Studenec, na kateri voda valovi ob vsaki potezi.', c: 'rgba(70,150,200,.30)' },
  { id: 'kepa', desk: 1, a: 'pod', k: 'Zima', t: 'Kepanje za mizo', d: 'Na 3D mizi primi sneg z zadnjega roba, zamahni proti soigralcu in spusti. Meče se, ko nisi na potezi. Izklopiš ga v nastavitvah pri Snegu.', c: 'rgba(234,244,246,.30)' },
  { id: 'bids', a: 'pod', k: 'Kasa', t: 'Stave že v čakalnici', d: 'Krog stav po začetku igre je ukinjen. Admin določi osnovo, potem lahko vsak v čakalnici svoj vložek dvigne ali izenači, dokler se igra ne začne. Kdor ima manj cekinov od osnove, igra za toliko, kot ima.', c: 'rgba(240,195,90,.30)' },
  { id: 'prof', a: 'set', k: 'Nastavitve', t: 'Nastavitve gredo s tabo', d: 'Zvok, glasnost, pogled na mizo, razvrščanje in velikost kart se zdaj shranijo v tvoj profil. Ko se prijaviš drugje ali ti brskalnik pobriše spomin, so nastavitve spet tam.', c: 'rgba(70,190,197,.30)' },
  { id: 'sneg', desk: 1, a: 'tbl', k: 'Zima', t: 'Na mizi sneži', d: 'Do 10. januarja sneži na prvi strani in v igri. Sneg se nabira na robu mize, na luči in na gumbih. Z miško ga odpihneš. Če ti ni všeč, ga izklopiš v Nastavitvah. Vidiš ga samo ti.', c: 'rgba(234,244,246,.26)' },
  { id: 'hb', mobonly: 1, a: 'pod', k: 'Telefon', t: 'Poteg nazaj zdaj deluje', d: 'Poteg z roba te vrne en korak nazaj: zapre okno ali te pelje na prejšnji zaslon. V igri te prej vpraša, na prvi strani pa aplikacijo zapre šele drugi poteg.', c: 'rgba(70,190,197,.30)' },
  { id: 'mbg', mobonly: 1, a: 'pod', k: 'Videz', t: 'Novo ozadje na telefonu', d: 'Mrežo črt je zamenjalo mirno ozadje z velikim foqs Q v kotu in obrisi kart. V igri ostane tvoja miza.', c: 'rgba(70,190,197,.30)' },
  { id: 'gdm', mobonly: 1, a: 'pod', k: 'Trgovina', t: 'Nova trgovina na telefonu', d: 'Trgovina je zdaj garderoba: zgoraj izbereš razdelek, s prstom listaš po vrtiljaku, spodaj vidiš, kaj trenutno nosiš. Učinek ali zvok preizkusiš s tapom na kartico v sredini.', c: 'rgba(240,195,90,.30)' },
  { id: 'live', a: 'ics', k: 'Novo', t: 'Igre v živo', d: 'Igrate s pravimi kartami, točke pa vpišete v Romi. Eden naredi mizo in pokaže kodo, ostali se pridružijo s svojim profilom. Ko je konec vpisan, gre igra takoj na lestvico. Na telefonu: prva stran, V živo.', c: 'rgba(255,123,110,.30)' },
  { id: 'razcep', a: 'pod', k: 'Kampanja', t: 'Dve novi vasi: Višnja Gora in Bič', d: 'Po Graclu se pot razcepi. Izbereš sam, kam greš najprej: 7A Višnja Gora ali 7B Bič. V vsaki čaka 10 miz, močnejši nasprotniki in šef, ki ti za zmago da novo mizo in nov hrbet kart.', c: 'rgba(240,195,90,.30)' },
  { id: 'mhome', mobonly: 1, a: 'ics', k: 'Novo', t: 'Nova prva stran', d: 'Vse je zdaj na enem zaslonu: Igraj, Kampanja, Dnevni izziv, avtomat, lestvica in naloge. V Profilu lahko Romi dodaš na domači zaslon, da se odpre kot aplikacija.', c: 'rgba(70,190,197,.30)' },
  { id: 'potek', desk: 1, a: 'pod', k: 'Novo', t: 'Potek igre na koncu', d: 'Ko se igra konča, zdaj vidiš graf točk skozi vse runde. Z miško greš čez graf in vidiš, kdo je imel koliko v vsaki rundi. Cekine, ki si jih dobil, razpreš s klikom.', c: 'rgba(240,195,90,.30)' },
  { id: 'gard', desk: 1, a: 'ics', k: 'Trgovina', t: 'Trgovina je zdaj garderoba', d: 'Na računalniku zdaj po trgovini listaš kot po omari: zgoraj izbereš sekcijo, v sredini vrtiš z miško, koleščkom ali puščicami. Desno kupiš, spodaj vidiš, kaj trenutno nosiš.', c: 'rgba(240,195,90,.30)' },
  { id: 'surprise', a: 'tbl', k: 'Trgovina', t: 'Nov zvok: Surprise!', d: 'V trgovini je nov zvok za odpiranje. Kupiš ga za 400 cekinov, slišijo ga vsi za mizo, ko položiš prvo kombinacijo.', c: 'rgba(70,190,197,.30)' },
  { id: 'predlogi', a: 'tbl', k: 'Novo', t: 'Predlog ali napaka', d: 'Spodaj levo je nov gumb (na telefonu med igro v meniju). Če kaj ne dela ali imaš idejo, klikni nanj, obkroži na posnetku, kje je težava, in napiši en stavek. Gašper prebere vsako sporočilo.', c: 'rgba(70,190,197,.30)' },
  { id: 'zemljevid', pc: 1, a: 'tbl', k: 'Kampanja', t: 'Kampanja ima nov zemljevid', d: 'Vsaka vas je zdaj svoj otok s svojimi desetimi mizami. Zemljevid premikaš tako, da ga primeš in povlečeš, s koleščkom ga povečaš ali pomanjšaš. Za Ivančno se pot razcepi proti Višnji Gori in Biču, oba kraja sta še v megli.', c: 'rgba(70,190,197,.30)' },
  { id: 'ivancna', a: 'tbl', k: 'Kampanja', t: 'Nova vas: Ivančna Gorica', d: 'Za Muljavo te čaka Ivančna Gorica z desetimi novimi mizami. Na koncu te šef Gracl pričaka v svoji rezidenci na Partizanski. Ko ga premagaš, dobiš njegovo mizo, za tri zvezdice pa še njegov hrbet kart.', c: 'rgba(70,190,197,.30)' },
  { id: 'stave', a: 'tbl', k: 'Novo', t: 'Krog stav pred igro', d: 'Admin določi osnovo, potem gre beseda po vrsti: check, call ali raise. Kdor po dvigu da check, igra za toliko, kolikor je dal do zdaj. Zmagovalec dobi od vsakega največ toliko, kolikor je dal sam, ostanek se vrne.', c: 'rgba(240,195,90,.30)' },
  { id: 'kasa', a: 'tbl', k: 'Novo', t: 'Vložek in kasa', d: 'Ko ustvariš sobo, lahko določiš vložek cekinov. Cekini se vzamejo šele ob začetku igre, v kasi pa čakajo do konca. Kdor igro zapusti, pusti vložek za mizo.', c: 'rgba(240,195,90,.30)' },
  { id: 't3d', desk: 1, a: 'tbl', k: 'Miza', t: 'Miza s pogledom igralca', d: 'Miza je zdaj nagnjena, kot bi sedel za njo. Nasprotniki držijo karte pokonci, vsak s svojim hrbtom. Ko greš z miško čez položeno kombinacijo, se ti pokaže povečana. Pogled od zgoraj vklopiš nazaj v Nastavitvah.', c: 'rgba(255,214,150,.30)' },
  { id: 'spin', a: 'ics', k: 'Vsak dan', t: 'Dnevni avtomat', d: 'Dnevno nagrado je zamenjal avtomat. Enkrat na dan potegneš ročico in nekaj vedno dobiš. Sedmi dan zapored igraš na zlatem avtomatu z višjimi dobitki.', c: 'rgba(229,184,74,.30)' },
  { id: 'obk', a: 'tbl', k: 'Miza', t: 'Tvoj hrbet kart vidijo vsi', d: 'Hrbet, ki ga izbereš v trgovini, zdaj vidijo tudi soigralci. Vsak ima v roki svoje karte, kup na sredini ostane enak za vse.', c: 'rgba(70,190,197,.30)' },
  { id: 'camp', a: 'tbl', k: 'Kampanja', t: 'Ena pot čez vse vasi', d: 'Kampanja je zdaj ena dolga pot od Ambrusa naprej. Pred vsako mizo vidiš nasprotnike, na lestvici pa, do katere mize so prišli drugi in koliko zvezdic imajo.', c: 'rgba(255,214,150,.30)' },
  { id: 'mul', a: 'ics', k: 'Novo poglavje', t: 'Muljava: Bar pri Lili', d: 'Deset novih miz in najtežji nasprotniki doslej. Na koncu te čaka šef Downey. Naslednja postaja je Ivančna Gorica.', c: 'rgba(70,190,197,.30)' },
  { id: 'backs', a: 'ics', k: 'Trgovina', t: 'Novi hrbti kart', d: 'V trgovini je pet novih hrbtov, vsi se premikajo. Na zemljevidu kampanje pri vsaki vasi vidiš, kateri hrbet dobiš za šefa in katerega za vse zvezdice.', c: 'rgba(229,184,74,.30)' },
  { id: 'lit', desk: 1, lit: 1, a: 'tbl', k: 'Novo', t: 'Luč sledi potezi', d: 'Topla luč na mizi zdrsne k igralcu, ki je na vrsti, njegovo ime pa zasveti. Roka in gumbi spodaj so dobili novo stekleno podobo.', c: 'rgba(255,214,150,.30)' },
  { id: 'tbl', desk: 1, tbl: 1, a: 'tbl', k: 'Novo', t: 'Nova igralna miza', d: 'Zelena miza pod lučjo. Ob velikih trenutkih se čez mizo izpiše napis: tvoja poteza, odprtje, joker in zmaga runde.', c: 'rgba(255,214,150,.30)' },
  { id: 'snd', snd: 1, k: 'Novo', t: 'Karte zdaj zvenijo', d: 'Vlečenje, polaganje, metanje in mešanje imajo prave zvoke kart. Slišiš tudi, ko igrajo drugi za mizo. Glasnost nastaviš v Nastavitvah.', c: 'rgba(70,190,197,.30)', a: 'snd' },
  { id: 'hub1', hub: 1, a: 'tbl', k: 'Novo', t: 'Nova prva stran', d: 'Na računalniku te zdaj pričaka miza v gostilni. Premikaj miško in pogled se zamakne, predmeti na mizi se odzovejo.', c: 'rgba(255,214,150,.30)' },
  { id: 'hub2', hub: 1, a: 'ics', k: 'Kako deluje', t: 'Vse je na mizi', d: 'Karte so Igraj, medalja je dnevni izziv, zemljevid je kampanja, cekini so trgovina, zvezek je dnevnik. Klikni predmet in odpre se.', c: 'rgba(70,190,197,.30)' },
  { id: 'hub3', hub: 1, a: 'pod', k: 'Lestvica', t: 'Najboljši trije na vidiku', d: 'Na stopničkah stojijo prvi trije z okvirji in točkami. Ko greš z miško nanje, vidiš še svoje mesto.', c: 'rgba(229,184,74,.30)' },
] };
const HOVER = matchMedia('(hover:hover) and (pointer:fine)').matches; const NDAY = 864e5; const nFrom = new Date(NEWS.from + 'T00:00:00').getTime();
// vsaka stran obvestila ima svoj id; kar je igralec že videl, se mu ne pokaže več (shranjeno v brskalniku in na računu)
const NEWS_OLD = { '2026-12-a': ['hub1', 'hub2', 'hub3'], '2026-12-b': ['hub1', 'hub2', 'hub3', 'snd'], '2026-12-c': ['hub1', 'hub2', 'hub3', 'snd', 'tbl'], '2026-12-d': ['hub1', 'hub2', 'hub3', 'snd', 'tbl', 'lit'], '2026-12-e': ['hub1', 'hub2', 'hub3', 'snd', 'tbl', 'lit'] };
// videno: unija treh virov (naprava, uporabnik na tej napravi, račun), nikoli se ne briše; nov paket pokaže samo strani, ki jih v tem seznamu še ni
const NEWS_DEV = 'romi-news-seen';
function newsSeen() { if (S.news && S.news._u === (S.user ? S.user.id : null)) return S.news; const uid = S.user ? S.user.id : null; let s = null, dev = [];
  try { dev = JSON.parse(localStorage.getItem(NEWS_DEV) || '[]') || []; } catch (_) {}
  if (uid) { try { s = JSON.parse(localStorage.getItem('romi-news-' + uid) || 'null'); } catch (_) {} }
  const m = (S.user && S.user.user_metadata && S.user.user_metadata.romi_news) || null;
  const seen = new Set([...dev, ...((s && s.seen) || []), ...((m && m.seen) || [])]);
  for (const o of [s, m]) if (o && NEWS_OLD[o.id]) NEWS_OLD[o.id].forEach((k) => seen.add(k));
  const out = { id: NEWS.id, f: { ...((m && m.f) || {}), ...((s && s.f) || {}) }, seen: [...seen], _u: uid }; if (uid) S.news = out; return out; }
const newsSlides = () => { if (!S.user) return []; const s = newsSeen(); return NEWS.slides.filter((x) => (!x.hub || hubOn()) && (!x.desk || hubOn()) && (!x.pc || innerWidth > 900) && (!x.mobonly || document.body.classList.contains('mob')) && !s.seen.includes(x.id)); };
function newsSaw(ids) { const s = newsSeen(); let ch = false; for (const k of ids) if (!s.seen.includes(k)) { s.seen.push(k); ch = true; } if (ch) newsSave(); }
let nSaveT; function newsSave() { const s = S.news || newsSeen(); const uid = S.user ? S.user.id : null; try { localStorage.setItem(NEWS_DEV, JSON.stringify(s.seen)); if (uid) localStorage.setItem('romi-news-' + uid, JSON.stringify({ id: s.id, f: s.f, seen: s.seen })); } catch (_) {}
  clearTimeout(nSaveT); nSaveT = setTimeout(() => { if (MOCK || !sb) return; sb.auth.updateUser({ data: { romi_news: { id: NEWS.id, f: s.f, seen: s.seen } } }).catch(() => {}); }, 800); }
function newsActive(days) { const now = Date.now(); if (now < nFrom || now > nFrom + days * NDAY) return false; const c = S.user && S.user.created_at ? new Date(S.user.created_at).getTime() : 0; return !(c && c > nFrom); }
function newsMark(k) { const s = newsSeen(); if (s.f[k]) return; s.f[k] = 1; newsSave(); newsDots(); }
function newsTipHide() { const t = $('#newsTip'); if (t) t.remove(); }
function newsTip(it, el) { newsTipHide(); const r = el.getBoundingClientRect(); const t = document.createElement('div'); t.id = 'newsTip'; t.className = 'news-tip';
  t.innerHTML = `<span class="k">Novo</span><b>${it.t}</b>${it.d}`; document.body.appendChild(t);
  const w = t.offsetWidth, h = t.offsetHeight; let x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8); let y = r.bottom + 10; if (y + h > innerHeight - 8) y = r.top - h - 10;
  t.style.left = x + 'px'; t.style.top = Math.max(8, y) + 'px'; }
function newsDots() {
  $$('.ndot').forEach((d) => d.remove()); if (!S.user || !newsActive(NEWS.dotDays)) return; const s = newsSeen(); const mob = document.body.classList.contains('mob');
  let menuHas = false;
  NEWS.items.forEach((it) => { if (s.f[it.k] || (it.desk && mob)) return; const el = it.sel.map((q) => $(q)).find((e) => e && e.offsetParent !== null) || (it.menu && mob && document.body.dataset.screen === 'game' ? it.sel.map((q) => $(q)).find(Boolean) : null); if (!el) return;
    if (it.menu && mob) menuHas = true;
    const d = document.createElement('span'); d.className = 'ndot'; d.title = 'Novo'; el.appendChild(d);
    const open = (e) => { if (e) { e.stopPropagation(); e.preventDefault(); } S.nOpen = it.k; newsTip(it, el); };
    d.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') open(e); });
    d.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
    if (!el.dataset.nb) { el.dataset.nb = 1;
      el.addEventListener('mouseenter', () => { if (!HOVER) return; const k = el.dataset.nk; const x = NEWS.items.find((i) => i.k === k); if (x && !newsSeen().f[k]) { S.nOpen = k; newsTip(x, el); } });
      el.addEventListener('mouseleave', () => { if (!HOVER) return; const k = el.dataset.nk; if (S.nOpen === k) { S.nOpen = null; newsTipHide(); newsMark(k); } });
      el.addEventListener('click', () => { const k = el.dataset.nk; if (k && !newsSeen().f[k]) { newsTipHide(); newsMark(k); } }); }
    el.dataset.nk = it.k; });
  const bm = $('#bMenu'); if (bm && mob && menuHas) { const d = document.createElement('span'); d.className = 'ndot'; bm.appendChild(d); }
}
document.addEventListener('pointerdown', (e) => { if (S.nOpen && !e.target.closest('.ndot') && !e.target.closest('#newsTip')) { const k = S.nOpen; S.nOpen = null; newsTipHide(); newsMark(k); } }, true);
function newsCard(open) {
  $$('#newsCard').forEach((x) => x.remove()); if (document.body.dataset.screen !== 'lobby' || !S.user) return; const s = newsSeen(); const SL = newsSlides();
  const chip = newsActive(NEWS.chipDays) && (NEWS.items.length || SL.length) > 0; const first = newsActive(NEWS.dotDays) && SL.length > 0;
  if (open && !SL.length) return;
  if (!open && !first && !chip) return;
  const c = document.createElement('div'); c.id = 'newsCard';
  if (open || (first && !S.nMin)) { const md = $('#mDaily'); if (md && !md.hidden) { setTimeout(() => newsCard(open), 1200); return; }
    // okno s tremi stranmi: pokaže se enkrat, potem ostane en teden kot oznaka "Novo"
    let i = 0; const nm = myName() || 'G'; c.className = 'news-modal';
    const gear = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>';
    const IC = { igraj: '<rect x="3" y="5" width="11" height="15" rx="2"/><path d="M10 4.2l7.6-1.9a2 2 0 0 1 2.4 1.5l2.9 11.6a2 2 0 0 1-1.5 2.4L17 19"/>', izziv: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>', kampanja: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>', trgovina: '<path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>', lestvica: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 6h3v1.5A3.5 3.5 0 0 1 16.6 11M7 6H4v1.5A3.5 3.5 0 0 0 7.4 11M12 14v3.5M8.5 20.5h7"/>', dnevnik: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>' };
    const ART = { snd: '<div class="nw-snd"><i class="c0"></i><i class="c1"></i><i class="c2"></i><b class="w0"></b><b class="w1"></b><b class="w2"></b></div>', set: '<div class="nw-set">' + ['Vlečeš s kupa', 'Položiš kombinacijo', 'Vržeš karto'].map((t, k) => `<span style="--d:${k * .12}s"><em>${t}</em><i></i><u>▶</u></span>`).join('') + '</div>' };
    const arts0 = ['<div class="nw-tbl"><i class="nw-cord"></i><i class="nw-shade"></i><i class="nw-cone"></i><i class="nw-felt"></i></div>',
      '<div class="nw-ics">' + Object.keys(IC).map((k) => `<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</svg></span>`).join('') + '</div>',
      [['ruleta', 'N'], ['fire', 'J'], ['aurora', 'M']].map(([f, n], k) => `<span class="nw-pod p${k}">${avHTML(n, COLORS[k + 1], f, 'nwp' + k)}${k === 1 ? '<i class="nw-crown"></i>' : ''}</span>`).join('')];
    Object.assign(ART, { tbl: arts0[0], ics: arts0[1], pod: arts0[2] }); const arts = SL.map((x) => ART[x.a] || '');
    c.innerHTML = `<div class="nw-in"><div class="nw-art">${arts.map((x, k) => `<div class="${{ tbl: 'a0', ics: 'a1', pod: 'a2', snd: 'a3', set: 'a4' }[SL[k].a]}">${x}</div>`).join('')}</div><div class="nw-tx"><span class="nw-k"></span><h3></h3><p></p></div><div class="nw-ft"><button class="nw-skip">Preskoči</button><div class="nw-pg${SL.length > 10 ? ' bar' : ''}">${SL.length > 10 ? '<u></u>' : SL.map(() => '<i></i>').join('')}</div><button class="btn pri nw-nx">Naprej</button></div></div>`;
    const done = () => { S.nMin = false; newsSaw(SL.map((x) => x.id)); newsCard(false); };
    const paint = () => { const m = SL[i]; c.querySelector('.nw-k').textContent = m.k + ' · ' + (i + 1) + '/' + SL.length; c.querySelector('h3').textContent = m.t; c.querySelector('p').textContent = m.d; c.querySelector('.nw-art').style.setProperty('--ac', m.c);
      $$('.nw-art > div', c).forEach((e, k) => e.classList.toggle('on', k === i)); $$('.nw-pg i', c).forEach((e, k) => e.classList.toggle('on', k === i)); $$('.nw-pg u', c).forEach((e) => (e.style.width = (i + 1) / SL.length * 100 + '%')); c.querySelector('.nw-nx').textContent = i === SL.length - 1 ? 'Gremo' : 'Naprej'; fireAttach(c); syncAnims(); };
    c.querySelector('.nw-nx').onclick = () => { if (i === SL.length - 1) return done(); newsSaw([SL[i].id]); i++; paint(); };
    c.querySelector('.nw-skip').onclick = done; c.addEventListener('click', (e) => { if (e.target === c) done(); });
    document.body.appendChild(c); paint(); return; }
  else { if (!chip && !first) return; c.className = 'news-chip'; c.innerHTML = `<span>Novo</span><b>${NEWS.items.length || SL.length}</b>`; c.onclick = () => { S.nMin = false; newsCard(true); }; }
  document.body.appendChild(c);
}
function newsInit() { newsDots(); newsCard(false); }
const _show = show; show = function (n) { _show(n); if (n !== 'lobby') $$('#newsCard').forEach((x) => x.remove()); newsTipHide(); };

/* velikost kart (nastavitev na napravi): roka, kup in odložene, položene karte */
const SZ_KEY = 'romi-size'; S.size = { hand: 100, pile: 100, meld: 100 };
try { Object.assign(S.size, JSON.parse(localStorage.getItem(SZ_KEY) || '{}')); } catch (_) {}
function scaleVars(el, pct) { if (!el) return; el.style.removeProperty('--cw'); el.style.removeProperty('--ch'); if (pct === 100) return; const cs = getComputedStyle(el); const cw = parseFloat(cs.getPropertyValue('--cw')), ch = parseFloat(cs.getPropertyValue('--ch')); if (!cw || !ch) return; el.style.setProperty('--cw', (cw * pct) / 100 + 'px'); el.style.setProperty('--ch', (ch * pct) / 100 + 'px'); }
function applySizes() { document.body.style.setProperty('--zm', S.size.meld / 100); scaleVars($('.center'), S.size.pile); if (S.view && document.body.dataset.screen === 'game') { fitHand(); feel.place(true); } }
/* 3D miza: stranska kombinacija se ob miški obrne k meni; dvignemo jo za toliko, da ne zleze proti igralcu */
const meldAt = (t) => t && (t.closest('.meld') || (t.closest('.mh') && t.closest('.mh').firstElementChild)) || null;
document.addEventListener('mousemove', (e) => { if (S.hvMi == null) return; const w = e.target.closest && e.target.closest('.mh'); if (w && +w.dataset.mi === S.hvMi) return; S.hvMi = null; $$('.mh.hv').forEach((x) => x.classList.remove('hv')); }, { passive: true });
function renderSize() { ['hand', 'pile', 'meld'].forEach((k) => { $(`#mSize [data-v="${k}"]`).value = S.size[k]; $(`#mSize [data-o="${k}"]`).textContent = S.size[k] + ' %'; }); }
function setSize(k, v) { S.size[k] = v; try { localStorage.setItem(SZ_KEY, JSON.stringify(S.size)); } catch (_) {} renderSize(); applySizes(); }
function openSize() { document.body.classList.remove('menu-open'); renderSize(); renderSnd(); renderVol(); IV.settings($('#ivSet')); $('#mSize').hidden = false; }
document.body.style.setProperty('--zm', S.size.meld / 100);
const T3D_KEY = 'romi-3d'; S.t3d = true; try { if (localStorage.getItem(T3D_KEY) === '0') S.t3d = false; } catch (_) {}
$$('.sz-3d [data-3d]').forEach((b) => (b.onclick = () => { S.t3d = b.dataset['3d'] === '1'; try { localStorage.setItem(T3D_KEY, S.t3d ? '1' : '0'); } catch (_) {} apply3d(); }));
document.body.classList.toggle('t3d', !!S.t3d); $$('.sz-3d [data-3d]').forEach((b) => b.classList.toggle('on', (b.dataset['3d'] === '1') === !!S.t3d));
$('#bSize').onclick = openSize; $('#btnSize').onclick = openSize; $('#sizeX').onclick = () => ($('#mSize').hidden = true);
$('#mSize').addEventListener('click', (e) => { if (e.target.id === 'mSize') $('#mSize').hidden = true; });
$$('#mSize input[type=range]').forEach((r) => (r.oninput = () => setSize(r.dataset.v, +r.value)));
$$('#mSize [data-p]').forEach((b) => (b.onclick = () => { ['hand', 'pile', 'meld'].forEach((k) => (S.size[k] = +b.dataset.p)); setSize('hand', +b.dataset.p); }));
/* zvok, ko si na potezi in igre nimaš pred sabo (nastavitev na napravi); narejen s kodo, brez datotek */
const SND_KEY = 'romi-turnsnd'; const SND_IDS = ['dva', 'kaplja', 'trk', 'off']; S.turnSnd = 'dva';
try { const x = localStorage.getItem(SND_KEY); if (SND_IDS.includes(x)) S.turnSnd = x; } catch (_) {}
let AC = null;
function audio() { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (_) {} return AC; }
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { if (S.vol) audio(); }, { passive: true }));
function sPing(c, out, t, f, dur, vol) { [[1, 1], [2, 0.22], [3.01, 0.06]].forEach(([m, g]) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m; const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol * g, t + 0.006); e.gain.exponentialRampToValueAtTime(0.0008, t + dur / (m > 1 ? 1.8 : 1)); o.connect(e); e.connect(out); o.start(t); o.stop(t + dur + 0.05); }); }
function sKnock(c, out, t, vol) {
  const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.07); const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(vol, t + 0.003); e.gain.exponentialRampToValueAtTime(0.001, t + 0.13); o.connect(e); e.connect(out); o.start(t); o.stop(t + 0.2);
  const n = c.createBufferSource(), b = c.createBuffer(1, Math.ceil(c.sampleRate * 0.03), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); n.buffer = b; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.2; const g = c.createGain(); g.gain.value = vol * 0.5; n.connect(bp); bp.connect(g); g.connect(out); n.start(t);
}
const TURN_SND = {
  dva: (c, o, t) => { sPing(c, o, t, 659.25, 0.5, 0.5); sPing(c, o, t + 0.14, 880, 0.7, 0.5); },
  kaplja: (c, o, t) => { const os = c.createOscillator(); os.type = 'sine'; os.frequency.setValueAtTime(520, t); os.frequency.exponentialRampToValueAtTime(1150, t + 0.07); const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.6, t + 0.008); e.gain.exponentialRampToValueAtTime(0.001, t + 0.22); os.connect(e); e.connect(o); os.start(t); os.stop(t + 0.3); },
  trk: (c, o, t) => { sKnock(c, o, t, 0.8); sKnock(c, o, t + 0.16, 0.65); },
};
function playTurnSnd(k) { if (!S.vol) return; const c = audio(); if (!c || !TURN_SND[k]) return; try { const g = c.createGain(); g.gain.value = 0.9 * volGain(); g.connect(c.destination); TURN_SND[k](c, g, c.currentTime + 0.03); } catch (_) {} }
const PAGE_T = document.title; const away = () => document.hidden || !document.hasFocus();
function turnAlert() { if (!away()) return; document.title = '● Na potezi si · Romi'; if (S.turnSnd !== 'off') playTurnSnd(S.turnSnd); }
function titleBack() { if (document.title !== PAGE_T) document.title = PAGE_T; }
document.addEventListener('visibilitychange', () => { if (!away()) titleBack(); }); window.addEventListener('focus', titleBack);
function renderSnd() { $$('#mSize [data-snd]').forEach((b) => b.classList.toggle('on', b.dataset.snd === S.turnSnd)); }
$$('#mSize [data-snd]').forEach((b) => (b.onclick = () => { S.turnSnd = b.dataset.snd; try { localStorage.setItem(SND_KEY, S.turnSnd); } catch (_) {} renderSnd(); if (S.turnSnd !== 'off') playTurnSnd(S.turnSnd); }));
/* glasnost vseh zvokov (nastavitev na napravi) in zvoki ob odpiranju iz trgovine (datoteke v mapi snd/) */
const VOL_KEY = 'romi-vol'; S.vol = 70; try { const x = parseInt(localStorage.getItem(VOL_KEY), 10); if (x >= 0 && x <= 100) S.vol = x; } catch (_) {} S.volLast = S.vol || 70;
function volGain() { return Math.pow(S.vol / 100, 1.6); }
const OSND = ['karta', 'pop', 'svist', 'prdec', 'surprise']; const OBUF = {};
function wavPcm(ab) { const a = new Uint8Array(ab), dv = new DataView(ab); const sr = dv.getUint32(24, true); let p = 12; while (p + 8 <= a.length) { const id = String.fromCharCode(a[p], a[p + 1], a[p + 2], a[p + 3]), sz = dv.getUint32(p + 4, true); if (id === 'data') { const n = Math.floor(Math.min(sz, a.length - p - 8) / 2), f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = dv.getInt16(p + 8 + i * 2, true) / 32768; return { sr, f }; } p += 8 + sz + (sz % 2); } return null; }
function loadOsnd(k) { if (!OSND.includes(k)) return null; if (!(k in OBUF)) OBUF[k] = fetch('snd/' + k + '.wav?v=2').then((r) => (r.ok ? r.arrayBuffer() : null)).then((ab) => (ab ? wavPcm(ab) : null)).catch(() => null); return OBUF[k]; }
function playOsnd(k, force) { if (!S.vol || !OSND.includes(k)) return; const c = audio(); if (!c) return;
  Promise.resolve(loadOsnd(k)).then((p) => { if (!p || (c.state !== 'running' && !force)) return; if (!p.buf) { p.buf = c.createBuffer(1, p.f.length, p.sr); p.buf.getChannelData(0).set(p.f); } const s = c.createBufferSource(); s.buffer = p.buf; const g = c.createGain(); g.gain.value = volGain(); s.connect(g); g.connect(c.destination); s.start(); }).catch(() => {}); }
/* zvoki kart (Kenney Casino Audio, CC0, mapa snd/k/); vsak gib ima svoj izbor, shranjeno na napravi */
const GS_GROUPS = [['Drsenje', 'slide', 8], ['Polaganje', 'place', 4], ['Potisk', 'shove', 4], ['Pahljača', 'fan', 2]];
const GS_OPTS = (() => { const o = []; GS_GROUPS.forEach(([n, k, c]) => { o.push([n, k + '*', n + ' (naključno)']); for (let i = 1; i <= c; i++) o.push([n, 'card-' + k + '-' + i, n + ' ' + i]); });
  o.push(['Paket kart', 'card-shuffle', 'Mešanje'], ['Paket kart', 'cards-pack-open-1', 'Odpiranje paketa 1'], ['Paket kart', 'cards-pack-open-2', 'Odpiranje paketa 2'], ['Paket kart', 'cards-pack-take-out-1', 'Iz paketa 1'], ['Paket kart', 'cards-pack-take-out-2', 'Iz paketa 2']);
  for (let i = 1; i <= 6; i++) o.push(['Žetoni', 'chips-handle-' + i, 'Žetoni v roki ' + i]); for (let i = 1; i <= 6; i++) o.push(['Žetoni', 'chips-stack-' + i, 'Kupček žetonov ' + i]);
  for (let i = 1; i <= 3; i++) o.push(['Žetoni', 'chip-lay-' + i, 'En žeton ' + i]); for (let i = 1; i <= 4; i++) o.push(['Žetoni', 'chips-collide-' + i, 'Trk žetonov ' + i]);
  o.push(['', 'off', 'Brez zvoka']); return o; })();
const GS_ACT = [['select', 'Izbereš karto', 'card-place-4', .35], ['draw', 'Vlečeš s kupa', 'slide*', .8], ['take', 'Vzameš z odloženih', 'shove*', .8], ['lay', 'Položiš kombinacijo', 'card-place-4', .8],
  ['add', 'Dodaš k mizi', 'place*', .8], ['discard', 'Vržeš karto', 'card-place-1', .85], ['sort', 'Razvrstiš roko', 'card-fan-2', .6], ['deal', 'Deljenje nove runde', 'riffle', .7],
  ['opp_draw', 'Soigralec vleče', 'slide*', .45], ['opp_lay', 'Soigralec položi', 'card-place-2', .55], ['opp_dis', 'Soigralec vrže', 'place*', .5], ['coins', 'Cekini', 'chips-handle-1', .7]];
const GS_KEY = 'romi-gsnd'; S.gsnd = {}; try { localStorage.removeItem(GS_KEY); } catch (_) {}
const gsPick = (k) => { const a = GS_ACT.find((x) => x[0] === k); return a ? a[2] : 'off'; };
const GBUF = {}; const GLAST = {};
function gsFile(id) { if (!id.endsWith('*')) return id; const g = GS_GROUPS.find((x) => x[1] + '*' === id); return 'card-' + g[1] + '-' + (1 + Math.floor(Math.random() * g[2])); }
function gsLoad(f) { const c = audio(); if (!c) return Promise.resolve(null); if (!GBUF[f]) GBUF[f] = fetch('snd/k/' + f + '.wav?v=2').then((r) => (r.ok ? r.arrayBuffer() : null)).then((ab) => (ab ? new Promise((res) => c.decodeAudioData(ab, res, () => res(null))) : null)).catch(() => null); return GBUF[f]; }
function gsPlay(f, gain, at = 0, force) { if (!S.vol || !f || f === 'off') return; const c = audio(); if (!c) return; gsLoad(f).then((b) => { if (!b || (c.state !== 'running' && !force)) return; const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = .96 + Math.random() * .08; const g = c.createGain(); g.gain.value = gain * volGain(); s.connect(g); g.connect(c.destination); s.start(c.currentTime + at); }); }
function gsRiffle(gain) { if (!S.vol) return; const c = audio(); if (!c || c.state !== 'running') return; const n = Math.ceil(c.sampleRate * 0.02); let t = c.currentTime + 0.02;
  for (let k = 0; k < 16; k++) { t += 0.017 + Math.random() * 0.012; const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n); const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2600 + Math.random() * 900; const g = c.createGain(); g.gain.value = 0.22 * (1 - k / 32) * gain * volGain(); s.connect(f); f.connect(g); g.connect(c.destination); s.start(t); } }
function gsnd(k, delayMs = 0) { const a = GS_ACT.find((x) => x[0] === k); if (!a) return; if (a[2] === 'riffle') { setTimeout(() => gsRiffle(a[3]), delayMs); return; } const now = performance.now() + delayMs; if (GLAST[k] && Math.abs(now - GLAST[k]) < 70) return; GLAST[k] = now; gsPlay(gsFile(gsPick(k)), a[3], delayMs / 1000); }
/* zvok pristanka: glasni del posnetka zadene točno čez ms milisekund */
function gsHit(f, gain, ms = 0, rate = 1) { if (!S.vol) return; const c = audio(); if (!c) return; const t0 = performance.now(); gsLoad(gsFile(f)).then((b) => { if (!b || c.state !== 'running') return;
  if (b.atk == null) { const d = b.getChannelData(0); let p = 0, i = 0; for (const x of d) p = Math.max(p, Math.abs(x)); while (i < d.length && Math.abs(d[i]) < p * .5) i++; b.atk = i / b.sampleRate; }
  const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; const g = c.createGain(); g.gain.value = gain * volGain(); s.connect(g); g.connect(c.destination); s.start(c.currentTime + Math.max(0, (ms - (performance.now() - t0)) / 1000 - b.atk / rate)); }); }
function gsPreload() { ['card-place-1', 'card-place-2', 'card-place-4', 'chips-handle-1'].forEach(gsLoad); GS_ACT.forEach((a) => { const p = gsPick(a[0]); if (p !== 'off' && p !== 'riffle') gsLoad(gsFile(p)); }); }
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { if (S.vol && !S.gsPre) { S.gsPre = true; setTimeout(gsPreload, 50); } }, { passive: true }));
function renderGs() { const box = $('#gsList'); if (!box) return; const opt = (cur) => { let h = '', grp = null; GS_OPTS.forEach(([g, id, n]) => { if (g !== grp) { if (grp) h += '</optgroup>'; grp = g; h += g ? `<optgroup label="${g}">` : ''; } h += `<option value="${id}"${id === cur ? ' selected' : ''}>${n}</option>`; }); return h + (grp ? '</optgroup>' : ''); };
  box.innerHTML = GS_ACT.map(([k, n]) => `<div class="gs-row"><span>${n}</span><select data-gs="${k}" aria-label="${n}">${opt(gsPick(k))}</select><button data-gsp="${k}" aria-label="Poslušaj">▶</button></div>`).join('');
  $$('#gsList [data-gs]').forEach((s) => (s.onchange = () => { S.gsnd[s.dataset.gs] = s.value; try { localStorage.setItem(GS_KEY, JSON.stringify(S.gsnd)); } catch (_) {} audio(); const a = GS_ACT.find((x) => x[0] === s.dataset.gs); gsPlay(gsFile(s.value), a[3], 0, true); }));
  $$('#gsList [data-gsp]').forEach((b) => (b.onclick = () => { audio(); const a = GS_ACT.find((x) => x[0] === b.dataset.gsp); gsPlay(gsFile(gsPick(a[0])), a[3], 0, true); })); }
$('#gsReset') && ($('#gsReset').onclick = () => { S.gsnd = {}; try { localStorage.removeItem(GS_KEY); } catch (_) {} renderGs(); });
const SPK = (off) => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9z"/>${off ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'}</svg>`;
function renderVol() { $('#volR').value = S.vol; $('#volO').textContent = S.vol ? S.vol + ' %' : 'izklopljeno'; $('#volMut').innerHTML = SPK(!S.vol); $('#volMut').classList.toggle('off', !S.vol); }
function setVol(v, sample) { S.vol = Math.max(0, Math.min(100, v)); if (typeof hubSend === 'function') hubSend({ t: 'vol', v: S.vol }); if (S.vol) S.volLast = S.vol; try { localStorage.setItem(VOL_KEY, String(S.vol)); } catch (_) {} renderVol(); if (sample && S.vol) { audio(); playTurnSnd(S.turnSnd !== 'off' ? S.turnSnd : 'dva'); } }
$('#volR').oninput = () => setVol(+$('#volR').value, false); $('#volR').onchange = () => setVol(+$('#volR').value, true);
$('#volMut').onclick = () => setVol(S.vol ? 0 : S.volLast || 70, true);
/* roka na malem zaslonu: karte se razporedijo po širini, pokončno po potrebi v 2 vrsti; ko so karte prevelike, roka drsi vodoravno */
function fitHand() {
  const h = $('#hand'); const cards = $$('#hand .card'); scaleVars(h, S.size.hand); const wrap = h.parentElement; h.style.width = ''; wrap.classList.remove('scrolly');
  if (!document.body.classList.contains('mob')) { h.style.height = ''; cards.forEach((e) => { e.style.left = e.style.top = e.style.zIndex = ''; });
    /* namizje: pri veliko kartah se karte bolj prekrijejo, da roka ostane v stekleni podlagi */
    const cwD = cards[0] ? cards[0].offsetWidth : 0, nD = cards.length, av = wrap.clientWidth - 48; h.style.removeProperty('--hov'); if (cwD && nD > 1 && av > cwD) { const step = Math.min(cwD - 14, (av - cwD) / (nD - 1)); if (step < cwD - 14) h.style.setProperty('--hov', Math.round(step - cwD) + 'px'); } return; }
  const cs = getComputedStyle(h); const cw = parseFloat(cs.getPropertyValue('--cw')) || 60, ch = parseFloat(cs.getPropertyValue('--ch')) || 84; let W = h.clientWidth; const n = cards.length;
  const top = 14, gap = 8; const rows = document.body.classList.contains('por') && n * cw * 0.55 + cw * 0.45 > W ? 2 : 1; const per = Math.ceil(n / rows) || 1;
  // premalo prostora (velike karte, veliko kart): karte ostanejo berljive, roka se drsa vodoravno
  const minStep = cw * 0.42; if (per > 1 && (W - cw) / (per - 1) < minStep) { W = Math.ceil(cw + minStep * (per - 1) + 8); h.style.width = W + 'px'; wrap.classList.add('scrolly'); }
  cards.forEach((e, i) => { const r = Math.floor(i / per), k = i - r * per, inRow = r === rows - 1 ? n - r * per : per; const step = inRow > 1 ? Math.min(cw + 6, (W - cw) / (inRow - 1)) : 0; const x0 = (W - (step * (inRow - 1) + cw)) / 2;
    e.style.left = x0 + k * step + 'px'; e.style.top = top + r * (ch + gap) + 'px'; e.style.zIndex = i + 1; });
  h.style.height = top + rows * ch + (rows - 1) * gap + 4 + 'px';
}
$('#bMenu').onclick = () => document.body.classList.toggle('menu-open');
$('#menuShade').onclick = () => document.body.classList.remove('menu-open');
$('.scores').addEventListener('click', (e) => { if (e.target.closest('button')) document.body.classList.remove('menu-open'); });
/* zaslon ne ugasne med igro; ob vrnitvi v aplikacijo takoj osveži stanje */
let wakeL = null;
async function wake() { try { if ('wakeLock' in navigator && !wakeL && document.visibilityState === 'visible') { wakeL = await navigator.wakeLock.request('screen'); wakeL.addEventListener('release', () => (wakeL = null)); } } catch (_) { wakeL = null; } }
function unwake() { try { if (wakeL) wakeL.release(); } catch (_) {} wakeL = null; }
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.user) return; const sc = document.body.dataset.screen;
  if (sc === 'game' && S.room) { viewSoon(); wake(); } else if (sc === 'lobby') loadRooms(); else if (sc === 'create' && S.room) refreshRoom();
});

/* ================= prijava ================= */
let resumeAfterLogin = null;
function needLogin() { if (document.body.dataset.screen === 'login') return; resumeAfterLogin = { screen: document.body.dataset.screen, room: S.room }; $('#lgErr').textContent = 'Prijava je potekla. Prijavi se še enkrat, nato nadaljuješ, kjer si ostal.'; $('#lgErr').className = 'authmsg err'; show('login'); }
async function boot() {
  drawBg();
  const rec = await auth.recovery();
  if (rec && rec.ok) { show('login'); lgMode('new'); $('#lgPass').focus(); return; }
  const u = await auth.session();
  if (!u) { show('login'); if (rec && rec.err) { $('#lgErr').textContent = rec.err; $('#lgErr').className = 'authmsg err'; } return; }
  S.user = u; $('#meName').textContent = myName(); $('#meIni').textContent = ini(myName());
  await enterLobby();
}
$('#loginForm').addEventListener('submit', async (e) => { e.preventDefault(); const b = $('#lgBtn'); b.disabled = true; $('#lgErr').textContent = ''; $('#lgErr').className = 'authmsg';
  try { if (LGM === 'fg') { const em = $('#lgEmail').value.trim(); if (!em) throw new Error('Vpiši e-naslov svojega računa.'); await auth.recover(em);
      $('#lgErr').textContent = 'Če ta e-naslov ima račun, je povezava za novo geslo na poti. Odpri e-pošto in klikni povezavo.'; $('#lgErr').className = 'authmsg ok'; return; }
    if (LGM === 'new') { const pw = $('#lgPass').value; if (pw.length < 6) throw new Error('Geslo mora imeti vsaj 6 znakov.'); S.user = await auth.setPassword(pw); lgMode('in'); toast('Novo geslo je shranjeno'); }
    else if (LGM === 'up') { const nm = $('#lgName').value.trim().slice(0, 24), em = $('#lgEmail').value.trim(), pw = $('#lgPass').value;
      if (nm.length < 2) throw new Error('Vpiši ime, ki ga bodo videli soigralci.'); if (pw.length < 6) throw new Error('Geslo mora imeti vsaj 6 znakov.');
      const u = await auth.signup(nm, em, pw); if (!u) { lgMode('in'); $('#lgErr').textContent = 'Račun je ustvarjen. Odpri e-pošto, potrdi naslov in se prijavi.'; $('#lgErr').className = 'authmsg ok'; return; } S.user = u; }
    else if (LGM === 'in') S.user = await auth.login($('#lgEmail').value.trim(), $('#lgPass').value); $('#meName').textContent = myName(); $('#meIni').textContent = ini(myName()); const rs = resumeAfterLogin; resumeAfterLogin = null; if (rs && rs.room) { S.room = rs.room; if (rs.screen === 'game') startGame(); else enterRoom(rs.room); } else if (rs && rs.screen === 'create') { show('create'); } else await enterLobby(); } catch (err) { $('#lgErr').textContent = err.message; $('#lgErr').className = 'authmsg err'; } finally { b.disabled = false; } });
let LGM = 'in';
function lgMode(m) { LGM = ['up', 'fg', 'new'].includes(m) ? m : 'in'; const up = LGM === 'up', fg = LGM === 'fg', nw = LGM === 'new'; $$('#lgSeg button').forEach((b) => { const on = b.dataset.m === LGM; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $('#lgSeg').hidden = fg || nw; $('#lgNameF').classList.toggle('hide', !up); $('#lgName').required = up; $('#lgEmailF').hidden = nw; $('#lgEmail').required = !nw; $('#lgPassF').hidden = fg; $('#lgFgP').hidden = LGM !== 'in'; $('#lgBackP').hidden = !(fg || nw);
  $('#lgBtn').textContent = up ? 'Ustvari račun in igraj' : fg ? 'Pošlji povezavo' : nw ? 'Shrani novo geslo' : 'Prijava';
  $('#lgNote').textContent = up ? 'Ustvari račun in takoj sedi za mizo.' : fg ? 'Vpiši e-naslov svojega računa. Poslali ti bomo povezavo za novo geslo.' : nw ? 'Vpiši novo geslo za svoj račun.' : 'Prijavi se s svojim foqs. računom.';
  $('#lgPassL').textContent = nw ? 'Novo geslo' : 'Geslo'; const pw = $('#lgPass'); pw.required = !fg; pw.autocomplete = up || nw ? 'new-password' : 'current-password'; pw.placeholder = up || nw ? 'vsaj 6 znakov' : '••••••••'; if (up || nw) pw.minLength = 6; else pw.removeAttribute('minlength');
  if (nw || fg) pw.value = ''; lgEye(false); $('#lgErr').textContent = ''; $('#lgErr').className = 'authmsg'; }
/* oko pri geslu: klik pokaže ali skrije vpisano geslo */
function lgEye(on) { const pw = $('#lgPass'), b = $('#lgEye'); pw.type = on ? 'text' : 'password'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const t = on ? 'Skrij geslo' : 'Pokaži geslo'; b.setAttribute('aria-label', t); b.title = t; }
$('#lgEye').onclick = () => { lgEye($('#lgPass').type === 'password'); $('#lgPass').focus(); };
$('#lgForgot').onclick = () => { lgMode('fg'); $('#lgEmail').focus(); };
$('#lgBack').onclick = () => { lgMode('in'); $('#lgEmail').focus(); };
$$('#lgSeg button').forEach((b) => (b.onclick = () => { lgMode(b.dataset.m); (b.dataset.m === 'up' ? $('#lgName') : $('#lgEmail')).focus(); }));
$('#btnLogout').onclick = async () => { await Promise.race([IV.pushOff(), new Promise((r) => setTimeout(r, 2500))]).catch(() => {}); await auth.logout(); location.reload(); };

/* ================= prva stran na računalniku: miza v gostilni (hub.html v okvirju) =================
   Na računalniku je prva stran 3D miza (hub.html). Klik na predmet odpre isto vsebino kot prej:
   Igraj, Dnevni izziv in Lestvica se odprejo v oknu desno (premaknemo obstoječe elemente), ostalo odpre svoj zaslon. */
const HUBC = ['#46BEC5', '#e8b463', '#5ad8ae', '#b28cf0'];
const hubOn = () => !document.body.classList.contains('mob') && matchMedia('(hover:hover) and (pointer:fine)').matches;
const HUB = { f: null, ready: false, k: null, home: {} }; window.__HUB = HUB;
function hubSend(m) { if (HUB.f && HUB.ready) try { HUB.f.contentWindow.postMessage(m, '*'); } catch (_) {} }
function hubSync() {
  const on = hubOn(); document.body.classList.toggle('hubon', on);
  if (!on) { hubPanel(null); return; }
  if (!HUB.f) { const f = document.createElement('iframe'); f.id = 'hubFrame'; f.title = 'Miza'; f.src = 'hub.html?v=12'; $('section[data-view="lobby"]').prepend(f); HUB.f = f; }
}
const HP = {
  igraj: { el: '#rooms', k: 'Igraj s prijatelji', h: 'Sedi za mizo', p: 'Pridruži se sobi ali odpri svojo. 2 do 4 igralci, igra se do 500 točk.' },
  izziv: { el: '#today', k: 'Danes', h: 'Dnevni izziv in nagrade', p: '' },
  lestvica: { el: '#lb', k: 'Lestvica', h: 'Kdo je šef mize', p: '' },
};
function hubPanel(k) {
  if (HUB.k && HP[HUB.k]) { const n = $(HP[HUB.k].el), h = HUB.home[HUB.k]; if (n && h && h.parentNode) h.parentNode.insertBefore(n, h); }
  HUB.k = k && HP[k] ? k : null; const pn = $('#hpanel'); if (!pn) return;
  if (!HUB.k) { pn.classList.remove('on'); return; }
  const c = HP[HUB.k]; const n = $(c.el); if (!n) return;
  if (!HUB.home[HUB.k]) { const ph = document.createComment('hub-' + HUB.k); n.parentNode.insertBefore(ph, n); HUB.home[HUB.k] = ph; }
  $('#hpK').textContent = c.k; $('#hpH').textContent = c.h; $('#hpP').textContent = c.p; $('#hpP').hidden = !c.p; $('#hpB').appendChild(n); pn.scrollTop = 0; pn.classList.add('on');
}
function hubClose() { hubPanel(null); hubSend({ t: 'close' }); }
function hubOpen(k) {
  try { localStorage.setItem('romi-hub-hint', String((+localStorage.getItem('romi-hub-hint') || 0) + 1)); } catch (_) {}
  if (HP[k]) return hubPanel(k);
  hubPanel(null);
  const go = { trgovina: () => openShop(), kampanja: () => openCampaign(), dnevnik: () => openHist() }[k];
  if (go) setTimeout(() => { if (document.body.dataset.screen === 'lobby') go(); }, 520);
}
addEventListener('message', (e) => { if (!HUB.f || e.source !== HUB.f.contentWindow) return; const m = e.data || {};
  if (m.t === 'ready') { HUB.ready = true; hubData(); } else if (m.t === 'open') hubOpen(m.k); else if (m.t === 'closed') hubPanel(null); });
$('#hpX').onclick = hubClose;
$('#hpanel').addEventListener('pointerenter', () => hubSend({ t: 'leave' }));
$('section[data-view="lobby"] .lobby-top').addEventListener('pointerenter', () => hubSend({ t: 'leave' }));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && HUB.k && document.body.dataset.screen === 'lobby' && $('#mShop').hidden) hubClose(); });
new MutationObserver(() => { if ($('#mShop').hidden && document.body.classList.contains('hubon') && document.body.dataset.screen === 'lobby') hubSend({ t: 'close' }); }).observe($('#mShop'), { attributes: true, attributeFilter: ['hidden'] });
const nCek = (n) => { const m = n % 100; return n + ' ' + (m === 1 ? 'cekin' : m === 2 ? 'cekina' : m === 3 || m === 4 ? 'cekini' : 'cekinov'); };
const fmtPts = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
function hubData() {
  if (!HUB.ready || !S.user) return;
  const nm = (myName() || '').split(' ')[0]; const info = S.walletInfo; const w = S.wallet;
  const wait = (S.rooms || []).filter((r) => r.status === 'waiting').length;
  const dr = info && info.dailyResult; const dDone = !!(dr && dr.score != null);
  const td = info && info.today ? new Date(info.today + 'T12:00:00') : new Date();
  const mid = new Date(); mid.setHours(24, 0, 0, 0); const ms = mid - Date.now(); const hh = Math.floor(ms / 36e5), mm = Math.floor((ms % 36e5) / 6e4);
  const izBub = !dr ? `še ${hh} h ${mm} min · do <b>+75</b> <i class="qc">Q</i>` : dDone ? `Tvoj rezultat: <b>${dr.score}</b>` : 'Jutri nova mešanica';
  const rows = S.lbRows || []; const top = rows.slice(0, 3).map((r, i) => ({ name: r.name, pts: r.points, frame: frameOf(r.user_id), color: HUBC[i], html: avHTML(r.name, HUBC[i], frameOf(r.user_id), 'hub' + i) }));
  const myI = rows.findIndex((r) => r.user_id === S.user.id); const me = myI >= 0 ? { rank: myI + 1, pts: rows[myI].points } : null;
  const C = S.camp || { stars: {} }; const L = E.CAMPAIGN.levels; const won = (n) => (C.stars[n] || 0) > 0; const nWon = L.filter((l) => won(l.n)).length; const next = campNextLv(C.stars) || L.length; const curCh = chOf(next);
  const chS = Math.max(0, Math.min(E.CAMPAIGN.chapters.length - 4, curCh.n - 4)); const chs = E.CAMPAIGN.chapters.slice(chS, chS + 4);
  const towns = chs.map((ch) => { const lv = L.filter((l) => l.ch === ch.n); const wn = lv.filter((l) => won(l.n)).length; const b = bossOf(ch); return { place: ch.place, state: wn === lv.length ? 'done' : ch.n === curCh.n || (wn > 0 && E.campOpen(C.stars, ch.from)) ? 'now' : 'lock', won: wn, total: lv.length, boss: b && b.bots[0] ? b.bots[0][0] : '' }; });
  const curI = Math.max(0, chs.findIndex((c) => c.n === curCh.n));
  const g = (S.hist || [])[0]; let last = 'še ni iger'; if (g) { const r = myRes(g); last = r.won ? 'zadnja: zmaga' : r.place ? 'zadnja: ' + r.place + '. mesto' : 'zadnja igra'; }
  const sub = { igraj: wait ? wait + ' ' + (wait === 1 ? 'soba čaka' : wait === 2 ? 'sobi čakata' : wait < 5 ? 'sobe čakajo' : 'sob čaka') : 'odpri novo sobo',
    izziv: !dr ? 'še ni odigran' : dDone ? 'opravljeno · ' + dr.score + ' točk' : 'jutri nov', kampanja: nWon >= L.length ? 'vse premagano' : curCh.place + ' · nivo ' + next,
    trgovina: w ? nCek(w.coins) : 'videz in zvoki', lestvica: me ? 'ti si ' + me.rank + '. · ' + fmtPts(me.pts) : 'odigraj igro do konca', dnevnik: last };
  let hint = true; try { hint = (+localStorage.getItem('romi-hub-hint') || 0) < 3; } catch (_) {}
  hubSend({ t: 'data', d: { name: nm, sub, top, me, camp: { cur: curI, level: next, towns }, izziv: { day: td.getDate(), mon: td.getMonth(), bub: izBub, open: !dr }, vol: S.vol, hint } });
}

/* v136: vrstica s sobo, ki čaka (samo prva stran na računalniku). Gumbi sprožijo iste kartice kot plošča Igraj, zato je pot v sobo ena sama. */
const nSob = (n) => { const m = n % 100; return n + ' ' + (m === 1 ? 'soba' : m === 2 ? 'sobi' : m === 3 || m === 4 ? 'sobe' : 'sob'); };
function dockRender() {
  const d = $('#dock'); if (!d || !S.user) return; const uid = S.user.id; const inR = (r) => (S.allPlayers || []).filter((p) => p.room_id === r.id).sort((a, b) => a.seat - b.seat);
  const all = $$('#rooms .room[data-id], #rooms .room[data-saved], #rooms .room.lvr.mine').length; const lv = S.live && S.live.active, sv = (S.saved || [])[0];
  const mine = S.rooms.find((r) => inR(r).some((p) => p.user_id === uid)), open = S.rooms.find((r) => r.status === 'waiting' && inR(r).length < 4), r = mine || open;
  let q, name, sub, btn, av = '';
  if (lv) { q = '.room.lvr.mine'; name = lv.name; sub = 'V živo · koda ' + lv.code; btn = 'Vrni se k mizi'; }
  else if (!mine && sv) { q = `.room[data-saved="${sv.room.id}"]`; name = sv.room.name; sub = (sv.room.status === 'playing' ? 'Igra teče brez tebe' : 'Shranjena igra') + ' · runda ' + sv.sum.round; btn = sv.room.status === 'playing' ? 'Vrni se v igro' : 'Vrni se v sobo'; }
  else if (r) { const ps = inR(r), k = 4 - ps.length; q = `.room[data-id="${r.id}"]`; name = r.name; btn = mine ? 'Vrni se v sobo' : 'Pridruži se';
    sub = (k < 1 ? 'soba je polna' : k === 1 ? '1 prosto mesto' : k === 2 ? '2 prosti mesti' : k + ' prosta mesta') + ' · ' + r.turn_time + ' s na potezo · ' + (r.stake > 0 ? 'vložek ' + r.stake : 'brez vložka');
    av = ps.map((p, i) => avHTML(p.name, COLORS[i], p.is_bot ? null : frameOf(p.user_id), 'dk' + r.id + i)).join('') + Array.from({ length: k }, () => '<div class="av empty">+</div>').join(''); }
  const n = all - (q ? 1 : 0);
  const html = `<div class="who"><b title="${esc(name || '')}">${q ? esc(name) : 'Nobena soba ne čaka'}</b><small>${q ? esc(sub) : 'Odpri svojo in prijatelji jo vidijo na seznamu.'}</small></div>${av ? `<div class="avs">${av}</div>` : ''}${q ? `<button class="btn pri" data-d="go">${btn}</button>` : ''}${n > 0 ? `<button class="btn" data-d="all">${q ? 'Še ' + nSob(n) : 'Poglej sobe'}</button>` : ''}${IV.isOn() && !mine && !lv ? `<button class="btn${q ? '' : ' pri'}" data-d="inv">${q ? 'Povabi' : 'Povabi na igro'}</button>` : ''}${mine || (q && n > 0) ? '' : `<button class="btn${q || IV.isOn() ? '' : ' pri'}" data-d="new">Nova soba</button>`}`;
  d.dataset.q = q || ''; if (d.__h !== html) { d.__h = html; d.innerHTML = html; } d.classList.add('on'); fireAttach(d); syncAnims();
}
$('#dock').onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; if (b.dataset.d === 'inv') return IV.open(); if (b.dataset.d === 'all') return hubSend({ t: 'open', k: 'igraj' }); const t = b.dataset.d === 'new' ? $('#roomNew') : $('#rooms ' + $('#dock').dataset.q); if (t && !b.dataset.w) { b.dataset.w = 1; setTimeout(() => delete b.dataset.w, 1200); t.click(); } };
$('#dock').addEventListener('pointerenter', () => hubSend({ t: 'leave' }));
const meMenu = (on) => { $('#meMenu').classList.toggle('on', on); $('#meChip').setAttribute('aria-expanded', on); };
$('#meChip').onclick = () => { if (document.body.classList.contains('hubon')) meMenu(!$('#meMenu').classList.contains('on')); };
addEventListener('pointerdown', (e) => { if (!e.target.closest('#meMenu,#meChip')) meMenu(false); });
addEventListener('blur', () => meMenu(false)); addEventListener('keydown', (e) => { if (e.key === 'Escape') meMenu(false); });

/* ================= sobe ================= */
async function loadRooms() {
  if (MOCK) { const m = window.__mockRooms(); S.rooms = m.rooms.filter((r) => r.status === 'waiting' || r.status === 'playing'); S.allPlayers = m.players; }
  else {
    const since = new Date(Date.now() - 24 * 3600e3).toISOString();
    const [{ data: rooms }, { data: players }] = await Promise.all([sb.from('romi_rooms').select('*').eq('private', false).in('status', ['waiting', 'playing']).gt('updated_at', since).order('created_at', { ascending: false }), sb.from('romi_players').select('*')]);
    S.rooms = rooms || []; S.allPlayers = players || [];
  }
  const sv = await api({ action: 'saved_list' }).catch(() => null); S.saved = (sv && sv.saved) || [];
  renderRooms(); ensureLooks((S.allPlayers || []).filter((p) => !p.is_bot).map((p) => p.user_id)).then((ch) => { if (ch && document.body.dataset.screen === 'lobby') renderRooms(); });
}
/* igre v živo: stanje za oznako na prvi strani telefona in za seznam sob */
// pravila, namigi in vodena prva igra (learn.js)
LN.init({ cardEl, backEl, toast, snd: (k) => gsnd(k), esc: (s) => esc(s), name: () => myName(), fresh: () => Date.now() - Date.parse(S.user?.created_at || 0) < 3 * 864e5, seen: (set) => { if (set && !PF.srv.learn) { PF.srv.learn = true; pfRpc('romi_prefs_set', { p: { learn: true } }).catch((e) => console.warn('povabilo', e && e.message)); } return !!PF.srv.learn; }, play: async () => { if (document.body.dataset.screen !== 'lobby') await enterLobby(); $('#roomNew')?.click(); } });
['#btnRules', '#btnRules2', '#mhRules', '#bRules'].forEach((q) => ($(q).onclick = () => LN.sheet('rules')));
// povabila na igro (invite.js)
IV.init({ MOCK, sb: () => sb, fn: (b) => iapi(b), user: () => S.user, room: () => S.room, players: () => S.players, toast, esc: (s) => esc(s), av: (n, i, id, k) => avHTML(n, COLORS[i % 4], frameOf(id), k), looks: (ids) => ensureLooks(ids), fire: (el) => { fireAttach(el); syncAnims(); }, coins: () => (S.wallet && S.wallet.coins) || 0, snd: () => gsnd('coins'),
  create: async (stake) => { const r = await call({ action: 'create', name: 'Soba · ' + myName().split(' ')[0], turn_time: 60, stake }); return r && r.room; }, enterRoom: (r) => enterRoom(r), join: (id) => call({ action: 'join', room_id: id }), leave: async () => { await call({ action: 'leave' }); unsubscribeRoom(); S.room = null; },
  renderRoom: () => { if (document.body.dataset.screen === 'create') renderRoom(); }, redraw: () => { if (document.body.dataset.screen === 'lobby') { dockRender(); MH.hk = null; mhRender(); } else if (document.body.dataset.screen === 'create') renderRoom(); },
  modalOpen: () => $$('.modal,.spinw,.news-modal,#learn').some((m) => !m.hidden && m.getClientRects().length) });
LV.init({ sb: () => sb, MOCK, user: () => S.user, name: () => myName(), onChange: () => { S.live = LV.state(); if (document.body.dataset.screen === 'lobby') { renderRooms0(); mhRender(); loadLeaderboard(); loadHist().then(histMini); } } });
function lvBadge() { const l = S.live || {}; return l.pending ? '<span class="bd">VPISANA IGRA</span>' : l.active ? '<span class="bd">MIZA TEČE</span>' : ''; }
function liveSync() { if (!S.user) return; LV.check().then((st) => { S.live = st; if (document.body.dataset.screen === 'lobby') { renderRooms0(); mhRender(); } }).catch(() => {});
  let lc = null; try { lc = new URLSearchParams(location.search).get('live'); } catch (_) {} if (lc && !S.liveParam) { S.liveParam = 1; try { history.replaceState(null, '', location.pathname + (MOCK ? '?mock=1' : '')); } catch (_) {} LV.open({ code: lc }); } }
// povabilo k učenju počaka na nastavitve iz profila, da se zaprto povabilo ne pokaže še enkrat
async function learnInvite() { for (let i = 0; i < 20 && !(S.user && PF.ready && PF.uid === S.user.id); i++) await new Promise((r) => setTimeout(r, 300)); if (PF.ready && document.body.dataset.screen === 'lobby') LN.invite(true); }
async function enterLobby() {
  unwake(); document.body.classList.remove('menu-open'); show('lobby'); MH.mv = 'home'; MH.pop = true; MH.hk = null; mhRender(); hubSync(); hubPanel(null); hubSend({ t: 'close' }); newsInit(); loadLeaderboard(); loadHist().then(histMini); learnInvite(); liveSync(); IV.enter(); await loadRooms(); subscribeRooms(() => { if (document.body.dataset.screen === 'lobby') loadRooms(); });
  // če sem že v sobi (npr. osvežitev strani), me vrni vanjo
  loadCamp().then(() => renderToday()); loadWallet(); giftCheck();
  const mine = S.allPlayers.find((p) => p.user_id === S.user.id); const r = mine && S.rooms.find((x) => x.id === mine.room_id);
  if (r) return enterRoom(r);
  // dnevni izziv (zasebna soba) po osvežitvi strani: vrni se v igro
  if (mine && !MOCK) { const { data: pr } = await sb.from('romi_rooms').select('*').eq('id', mine.room_id).maybeSingle(); if (pr && pr.private && pr.status === 'playing') { S.room = pr; subscribeRoom(pr.id, () => refreshRoom()); startGame(); } }
}
function renderRooms() { renderRooms0(); fireAttach($('#rooms')); syncAnims(); hubData(); mhRender(); }
function renderRooms0() {
  const el = $('#rooms'); const uid = S.user.id;
  const cards = S.rooms.map((r) => { const ps = S.allPlayers.filter((p) => p.room_id === r.id).sort((a, b) => a.seat - b.seat); const mine = ps.some((p) => p.user_id === uid); const adminName = ps.find((p) => p.user_id === r.admin)?.name || '?';
    const st = r.status === 'playing' ? '<i></i>Igra teče' : `<i class="w"></i>Čaka igralce · ${ps.length}/4`;
    const btn = mine ? '<button class="btn pri join">Vrni se v sobo</button>' : r.status === 'playing' ? '<button class="btn join" disabled>Že igrajo</button>' : ps.length >= 4 ? '<button class="btn join" disabled>Soba je polna</button>' : '<button class="btn join">Pridruži se</button>';
    return `<div class="room ${mine ? 'mine' : ''}" data-id="${r.id}"><div class="st">${st}</div><h3>${esc(r.name)}</h3>${r.stake > 0 ? `<div class="rstake"><span class="coin">Q</span>Vložek ${r.stake}</div>` : ''}<div class="avs">${ps.map((p, i) => avHTML(p.name, COLORS[i], p.is_bot ? null : frameOf(p.user_id), 'rm' + r.id + i)).join('')}${Array.from({ length: 4 - ps.length }, () => '<div class="av empty">+</div>').join('')}</div><div class="mono">Admin: ${esc(adminName)} · ${r.turn_time} s na potezo</div>${btn}</div>`; });
  const left = (t) => { const ms = new Date(t).getTime() - Date.now(); if (ms <= 0) return 'čas je potekel'; const h = Math.floor(ms / 36e5), m = Math.floor((ms % 36e5) / 6e4); return 'še ' + (h ? h + ' h ' : '') + m + ' min'; };
  const saved = (S.saved || []).map(({ room: r, sum }) => { const playing = r.status === 'playing';
    return `<div class="room saved" data-saved="${r.id}"><div class="st"><i></i>${playing ? 'Igra teče brez tebe' : 'Shranjena igra'} · runda ${sum.round}</div><h3>${esc(r.name)}</h3>${sum.pot ? `<div class="rstake"><span class="coin">Q</span>Kasa ${sum.pot}</div>` : ''}<div class="dl">⏱ ${left(r.saved_until)}</div><div class="sv-sc">${sum.players.map((p) => `<div>${esc(p.name)}<b>${p.score}</b></div>`).join('')}</div><button class="btn pri join">${playing ? 'Vrni se v igro' : 'Vrni se v sobo'}</button></div>`; });
  const lv = ((S.live && S.live.open) || []).map((o) => `<div class="room lvr" data-live="1"><div class="st"><i></i>V živo · prave karte</div><h3>${esc(o.name)}</h3><div class="mono">${esc((o.names || []).join(', '))}</div><button class="btn join">Vpiši kodo mize</button></div>`);
  const lvA = S.live && S.live.active ? [`<div class="room lvr mine" data-live="1"><div class="st"><i></i>V živo · tvoja miza</div><h3>${esc(S.live.active.name)}</h3><div class="mono">koda ${esc(S.live.active.code)}</div><button class="btn pri join">Vrni se k mizi</button></div>`] : [];
  el.innerHTML = saved.join('') + lvA.join('') + cards.join('') + lv.join('') + (lvA.length ? '' : '<div class="room new lvn" data-live="1"><div><div class="plus">♠</div><b>Miza v živo</b><span style="font-size:13px">Prave karte, točke vpišeš tukaj.</span></div></div>') + '<div class="room new" id="roomNew"><div><div class="plus">+</div><b>Nova soba</b><span style="font-size:13px">Ti si admin in ti začneš igro.</span></div></div>';
  $$('#rooms .room[data-id]').forEach((c) => (c.onclick = async () => { const r = S.rooms.find((x) => x.id === c.dataset.id); if (!r) return; const mine = S.allPlayers.some((p) => p.room_id === r.id && p.user_id === uid); if (!mine && r.status !== 'waiting') return toast('Igra v tej sobi že teče'); if (!mine) { const res = await call({ action: 'join', room_id: r.id }); if (!res) return; if (r.stake > 0 && S.wallet && S.wallet.coins < r.stake) toast('Vložek v tej sobi je ' + r.stake + ' cekinov, ti jih imaš ' + S.wallet.coins + '.', 'bad'); } enterRoom(r); }));
  $$('#rooms .room[data-saved]').forEach((c) => (c.onclick = () => rejoinSaved(c.dataset.saved)));
  $$('#rooms .room[data-live]').forEach((c) => (c.onclick = () => LV.open()));
  $('#roomNew').onclick = () => { S.room = null; $('#crForm').hidden = false; $('#crInfo').hidden = true; $('#crName').value = ''; $('#rp').innerHTML = ''; $('#rpN').textContent = '0/4'; $('#bStart').disabled = true; $('#crSub').textContent = ''; S.crStake = 0; renderCrStake(); show('create'); };
  dockRender();
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
$('#crTime').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; $$('#crTime button').forEach((x) => x.setAttribute('aria-pressed', x === b)); };
$('#btnCreate').onclick = async () => { const name = $('#crName').value.trim() || 'Nova soba'; const t = +$('#crTime [aria-pressed="true"]').dataset.t; const r = await call({ action: 'create', name, turn_time: t, stake: S.crStake || 0 }); if (r?.room) { S.room = r.room; S.players = r.players || []; S.crStake = 0; S.stakeInfo = null; stkKey = ''; $('#crForm').hidden = true; $('#crInfo').hidden = false; renderRoom(); stakeFetch(); subscribeRoom(r.room.id, () => refreshRoom()); } };
$('#btnBack').onclick = () => { unsubscribeRoom(); S.room = null; enterLobby(); };
$('#btnLeave').onclick = async () => { await call({ action: 'leave' }); unsubscribeRoom(); S.room = null; enterLobby(); };
$('#bStart').onclick = async () => { const b = $('#bStart'); if (b.dataset.go || !S.room) return; b.dataset.go = '1'; const rid = S.room.id;
  try { let r = null; const os = await rrpc('romi_open_start', rid);
    // baza je vzela vložke in pripravila sobo: strežnik igro zažene z isto potjo kot prej po krogu stav
    if (os.mode === 'bet') { r = await call({ action: 'bet_tick' }); if (r && !r.view) { await new Promise((z) => setTimeout(z, 700)); r = await call({ action: 'bet_tick' }, { quiet: true }) || r; } }
    else r = await call(os.mode === 'mock' ? { action: 'start', open: 1 } : { action: 'start' });
    if (r?.view) startGame(); else if (S.room) { stkKey = ''; await refreshRoom(); stakeFetch(true); } }
  catch (e) { toast(e.message || 'Igre ni bilo mogoče začeti', 'bad'); stkKey = ''; stakeFetch(true); } finally { delete b.dataset.go; } };

/* ================= vložek in kasa ================= */
/*STK-JS-START*/
const STK_CH = [10, 25, 50, 100], STK_MAX = 500;
const stkSplit = (n) => { const out = []; for (const v of [100, 50, 25, 10]) while (n >= v) { out.push(v); n -= v; } return out; };
const plIg = (n) => n + (n === 2 ? ' igralca' : ' igralci');
// sukno z zloženimi žetoni; ro = samo za branje (brez pladnja)
function stkFelt(el, { value, chips, players, ro, none, label, pot }) {
  if (none) return `<div class="stk-felt"><div class="stk-none">${none}</div></div>`;
  const groups = {}; chips.forEach((v) => (groups[v] = (groups[v] || 0) + 1)); const last = el._last; const cap = 8;
  const piles = Object.keys(groups).sort((x, y) => y - x).map((v) => { const n = Math.min(groups[v], cap); return `<div class="stk-col" data-v="${v}" style="height:${17 + (n - 1) * 6}px">${Array.from({ length: n }, (_, i) => `<i class="stk-disc${+v === last && i === n - 1 ? ' nw' : ''}" style="bottom:${i * 6}px"></i>`).join('')}${groups[v] > cap ? `<span class="stk-more" style="bottom:${(n - 1) * 6 + 2}px">×${groups[v]}</span>` : ''}<small>${v}</small></div>`; }).join('');
  return `<div class="stk-felt"><div class="stk-plq"><span class="stk-plq-l">${label || 'Vložek na igralca'}</span><b class="stk-n${value ? '' : ' zero'}">${value}</b><small class="stk-s">${value ? (players > 1 ? `kasa <b>${pot != null ? pot : value * players}</b> · ${plIg(players)}` : 'zmagovalec pobere vse') : 'Brez vložka. Igra se kot zdaj.'}</small></div>` +
    `<div class="stk-pile">${piles || (ro ? '' : '<em>Tapni žeton in ga položi na sukno.</em>')}</div>` +
    (ro ? '' : `<div class="stk-tools"><button type="button" data-a="undo" title="Vzemi zadnji žeton nazaj"${chips.length ? '' : ' disabled'}>↶</button><button type="button" data-a="clr" title="Počisti"${chips.length ? '' : ' disabled'}>✕</button></div>`) + '</div>';
}
// el._chips je seznam žetonov v vrstnem redu, kot jih je igralec dodal; onChange dobi novo vsoto
function stakePicker(el, { value = 0, max = 0, capNote = '', players = 0, onChange, label, pot }) {
  if (!el._chips || el._chips.reduce((x, y) => x + y, 0) !== value) el._chips = stkSplit(value);
  const chips = el._chips; const total = value; const prev = el._shown == null ? total : el._shown; const fly = el._fly; el._fly = null;
  el.className = 'stk';
  el.innerHTML = stkFelt(el, { value: total, chips, players, label, pot }) +
    `<div class="stk-rack">${STK_CH.map((v) => `<div class="stk-slot"><button type="button" class="stk-chip" data-v="${v}"${total + v > max ? ' disabled' : ''} aria-label="Dodaj ${v} cekinov"><span>${v}</span></button></div>`).join('')}</div>` + (capNote ? `<div class="stk-cap">${esc(capNote)}</div>` : '');
  el._last = null; el._shown = total;
  // številka priteče do nove vrednosti
  const nb = el.querySelector('.stk-n'); if (nb && prev !== total) { nb.classList.add('bump'); const t0 = performance.now(); const step = (t) => { const p = Math.min(1, (t - t0) / 260); nb.textContent = Math.round(prev + (total - prev) * (1 - Math.pow(1 - p, 3))); if (p < 1 && nb.isConnected) requestAnimationFrame(step); }; nb.textContent = prev; requestAnimationFrame(step); }
  // žeton poleti s pladnja na sukno
  const nw = el.querySelector('.stk-disc.nw');
  if (fly && nw && !matchMedia('(prefers-reduced-motion:reduce)').matches) { const to = nw.getBoundingClientRect(); nw.style.setProperty('--dl', '210ms'); const f = document.createElement('span'); f.className = 'fchip'; f.dataset.v = fly.v; const s = 30; f.style.left = (fly.r.left + fly.r.width / 2 - s / 2) + 'px'; f.style.top = (fly.r.top + fly.r.height / 2 - s / 2) + 'px'; document.body.appendChild(f);
    const dx = to.left + to.width / 2 - (fly.r.left + fly.r.width / 2), dy = to.top + to.height / 2 - (fly.r.top + fly.r.height / 2);
    f.animate([{ transform: 'translate(0,0) scale(1.5)', opacity: 1 }, { transform: `translate(${dx * .55}px,${dy * .55 - 26}px) scale(1.3) rotate(140deg)`, opacity: 1, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(1.1,.45) rotate(220deg)`, opacity: .9 }], { duration: 250, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' }).onfinish = () => f.remove(); }
  const set = (n, lastV, fl) => { el._last = lastV || null; el._fly = fl || null; onChange(n); };
  el.querySelectorAll('.stk-chip').forEach((b) => (b.onclick = () => { const v = +b.dataset.v; if (total + v > max) return; chips.push(v); gsnd('coins'); set(total + v, v, { v, r: b.getBoundingClientRect() }); }));
  el.querySelector('[data-a="undo"]').onclick = () => { if (!chips.length) return; const v = chips.pop(); set(total - v); };
  el.querySelector('[data-a="clr"]').onclick = () => { el._chips = []; set(0); };
}
// samo za branje: sukno z zneskom ali z enim stavkom
function stakeShow(el, { value = 0, players = 0, none = '', label, pot }) { el._chips = null; el._shown = null; el._last = null; el.className = 'stk ro'; el.innerHTML = stkFelt(el, { value, chips: stkSplit(value), players, ro: true, none, label, pot }); }
/*STK-JS-END*/
S.crStake = 0;
function renderCrStake() { const el = $('#crStake'); if (!el) return; const mine = S.wallet ? S.wallet.coins : 0; const max = Math.min(STK_MAX, mine); if (S.crStake > max) S.crStake = 0;
  stakePicker(el, { value: S.crStake, max, capNote: 'Največ ' + max + ' cekinov' + (mine < STK_MAX ? ', ker jih imaš toliko.' : '.') + ' Vložek lahko v čakalnici še spremeniš.', onChange: (n) => { S.crStake = n; renderCrStake(); } }); }
// stanje vložka v čakalnici pove strežnik (kdo ima dovolj, koliko je največ); stanj drugih igralcev stran ne vidi
let stkKey = '', stkT = null, stkLocal = null;
async function stakeFetch(force) { if (!S.room || S.room.status !== 'waiting') return; const isAdmin = S.room.admin === S.user.id; if (!isAdmin && !(S.room.stake > 0)) { S.stakeInfo = null; return; }
  const key = S.room.id + '|' + (S.room.stake || 0) + '|' + S.players.map((p) => p.user_id + (p.is_bot ? 'b' : '')).join(',') + '|' + JSON.stringify(S.room.bids || {}); if (!force && key === stkKey) return; stkKey = key;
  let r = null; try { r = { info: await rrpc('romi_bid_info', S.room.id) }; } catch (e) { console.warn(e.message); stkKey = ''; } if (!r || !r.info || !S.room) return; S.stakeInfo = { ...r.info, room: S.room.id }; if (document.body.dataset.screen === 'create') renderRoom(); }
function renderWiStake() { const el = $('#wiStake'); if (!el || !S.room) return; const isAdmin = S.room.admin === S.user.id; const st = S.room.stake || 0; const hum = S.players.filter((p) => !p.is_bot).length; const hasBot = S.players.some((p) => p.is_bot);
  const inf = S.stakeInfo && S.stakeInfo.room === S.room.id ? S.stakeInfo : null;
  const eff = (inf && inf.stake === st && inf.eff) || {}, pot = st && Object.keys(eff).length ? Object.values(eff).reduce((x, y) => x + y, 0) : null;
  if (hasBot) { bidUI(null); return stakeShow(el, { none: 'V sobi z botom vložek ni mogoč.' }); }
  bidUI(st > 0 ? inf : null);
  if (!isAdmin) return stakeShow(el, st ? { value: st, players: hum, label: 'Osnova', pot } : { none: 'Brez vložka. Igra se kot zdaj.' });
  const max = inf ? inf.max : Math.min(STK_MAX, S.wallet ? S.wallet.coins : 0);
  stakePicker(el, { value: st, max, players: hum, label: 'Osnova', pot, capNote: 'Največ ' + max + ' cekinov' + (max < STK_MAX ? ', ker jih imaš toliko.' : '.') + ' To je osnova za vse. Spodaj lahko vsak svoj vložek še dvigne.',
    onChange: (n) => { stkLocal = n; S.room = { ...S.room, stake: n }; renderRoom(); clearTimeout(stkT); stkT = setTimeout(async () => { if (!S.room) { stkLocal = null; return; } const rid = S.room.id;
      try { const r = await rrpc('romi_set_base', rid, { p_stake: n }); if (stkLocal === n) stkLocal = null; if (S.room && S.room.id === rid && r.info) { S.stakeInfo = { ...r.info, room: rid }; stkKey = ''; renderRoom(); } }
      catch (e) { stkLocal = null; toast(e.message || 'Vložka ni bilo mogoče shraniti', 'bad'); stkKey = ''; await refreshRoom(); stakeFetch(true); } }, 450); } }); }
// odprte stave v čakalnici (v125): vsak nastavi svoj vložek. Izenači najvišjega, dvigne ali se vrne na osnovo, kadarkoli pred začetkom.
let bidBusy = false;
function bidUI(inf) { const el = $('#wiBid'); if (!el) return; const me = S.user && S.user.id; if (!inf || !S.room || !(S.room.stake > 0) || !inf.eff || inf.eff[me] == null) { el.hidden = true; el.innerHTML = ''; return; }
  const base = S.room.stake, mine = inf.eff[me], cap = inf.cap[me] ?? mine, vals = Object.values(inf.eff), top = Math.max(0, ...vals), low = E.effStake(base, null, cap), others = Object.entries(inf.eff).filter(([k]) => k !== me).map(([, v]) => v), topO = others.length ? Math.max(...others) : 0;
  const B = (to, txt, cls) => `<button type="button" class="bid-b ${cls || ''}" data-to="${to}"${bidBusy ? ' disabled' : ''}>${txt}</button>`; let btn = '';
  if (topO > mine && cap >= topO) btn += B(topO, 'Izenači <b>' + topO + '</b>', 'call'); else if (topO > mine && cap > mine) btn += B(cap, 'Vse, kar imam: <b>' + cap + '</b>', 'call');
  [25, 50, 100].forEach((x) => { const to = Math.max(top, mine) + x; if (to <= cap) btn += B(to, '+' + x, 'up'); });
  if (mine > low) btn += B(low, 'Nazaj na ' + low, 'back');
  const st = mine <= 0 ? 'Nimaš cekinov, igraš brez vložka.' : cap < base ? 'Imaš manj kot osnova, zato igraš za vse, kar imaš.' : topO > mine ? 'Nekdo je dvignil na ' + topO + '. Lahko izenačiš ali ostaneš pri svojem.' : mine > base ? (!others.some((v) => v < mine) ? 'Vsi ste na istem.' : topO >= mine ? 'Si na najvišjem vložku. Ostali lahko še izenačijo.' : 'Dvignil si. Ostali lahko izenačijo.') : 'Lahko dvigneš. Ostali potem izenačijo ali ostanejo pri svojem.';
  el.hidden = false; el.innerHTML = `<div class="bid-top"><span class="mono">Tvoj vložek</span><b class="bid-n">${mine}</b><span class="bid-s">${esc(st)}</span></div>${btn ? `<div class="bid-btns">${btn}</div>` : ''}<p class="bid-note">Zmagovalec od vsakega dobi največ toliko, kot je vložil sam. Kar je kdo vložil več, dobi nazaj.</p>`;
  el.querySelectorAll('[data-to]').forEach((b) => (b.onclick = async () => { if (bidBusy || !S.room) return; bidBusy = true; const rid = S.room.id; b.classList.add('go'); gsnd('coins');
    try { const r = await rrpc('romi_bid', rid, { p_to: +b.dataset.to }); if (S.room && S.room.id === rid) { if (r.bids) S.room = { ...S.room, bids: r.bids }; if (r.info) S.stakeInfo = { ...r.info, room: rid }; stkKey = rid + '|' + (S.room.stake || 0) + '|' + S.players.map((p) => p.user_id + (p.is_bot ? 'b' : '')).join(',') + '|' + JSON.stringify(S.room.bids || {}); } }
    catch (e) { toast(e.message || 'Vložka ni bilo mogoče spremeniti', 'bad'); stkKey = ''; stakeFetch(true); } finally { bidBusy = false; if (document.body.dataset.screen === 'create') renderRoom(); } })); }
// kasa na mizi
function walletSync() { call({ action: 'wallet' }, { quiet: true }).then((r) => { if (r && r.wallet) { S.wallet = r.wallet; if (S.walletInfo) S.walletInfo.wallet = r.wallet; setCoins(r.wallet.coins); } }); }
function potUI(v, prev) { const tag = $('#potTag'); if (!tag) return; const has = v.pot > 0; tag.hidden = !has; if (!has) return; $('#potN').textContent = v.pot; tag.classList.toggle('done', !!(v.potWin || v.potBack));
  const rid = S.room && S.room.id;
  if (S.potIntro !== rid) { S.potIntro = rid; const fresh = v.round === 1 && v.roundStartedAt && (Date.now() - S.offset - v.roundStartedAt) < 15000; if (fresh) { setTimeout(walletSync, 900); if (!document.body.classList.contains('mob')) setTimeout(() => potIntro(v), T3D() ? 4700 : 1700); } }
  if (prev && !prev.potWin && v.potWin && v.status !== 'finished') { const me = v.potWin.seat === v.me.seat; toast(me ? 'Ostal si zadnji za mizo. Kasa je tvoja: +' + v.potWin.total + ' cekinov' : v.players[v.potWin.seat].name + ' pobere kaso', me ? 'ok' : ''); if (me) { gsnd('coins'); walletSync(); } }
  if (prev && prev.status !== 'finished' && v.status === 'finished') setTimeout(walletSync, 600);
}
// ob začetku igre žetoni vseh igralcev poletijo v kaso
function potIntro(v) { const tag = $('#potTag'); if (!tag || tag.hidden || document.body.dataset.screen !== 'game') return; const to = rectOf(tag); const srcs = [...$$('.game .table .zone:not([hidden]) .zh')].map(rectOf).filter((r) => r.w); let n = 0; gsnd('coins', 250);
  srcs.forEach((r, k) => { for (let i = 0; i < 4; i++) { const e = document.createElement('span'); e.className = 'fchip'; e.dataset.v = [50, 100, 25, 50][i]; e.style.width = '24px'; const x0 = r.x + r.w / 2 - 12, y0 = r.y + r.h / 2 - 12; e.style.left = x0 + 'px'; e.style.top = y0 + 'px'; document.body.appendChild(e); n++;
      e.animate([{ transform: 'translate(0,0) scale(1)', opacity: 0 }, { opacity: 1, offset: .12 }, { transform: `translate(${(to.x + to.w / 2 - 11 - x0) * .5}px,${(to.y - y0) * .5 - 46}px) scale(1.2) rotate(200deg)`, opacity: 1, offset: .55 }, { transform: `translate(${to.x + 16 - x0}px,${to.y + to.h / 2 - 12 - y0}px) scale(.8,.4) rotate(360deg)`, opacity: .9 }], { duration: 720, delay: k * 130 + i * 70, easing: EASE, fill: 'forwards' }).onfinish = () => { e.remove(); if (--n === 0) { tag.classList.remove('pop'); void tag.offsetWidth; tag.classList.add('pop'); } }; } }); }
function renderFinPot(v) { const el = $('#finPot'); if (!el) return; const key = (S.room && S.room.id) + '|' + (v.potWin ? 'w' : v.potBack ? 'b' : '');
  if (v.potWin && v.potWin.total) { if (el.dataset.k === key) return; el.dataset.k = key; const w = v.players[v.potWin.seat]; const me = v.potWin.seat === v.me.seat; const np = v.stakes ? Object.keys(v.stakes).length : v.stake ? Math.round(v.pot / v.stake) : 0; const back = !me && v.potWin.back ? v.potWin.back[v.me.seat] || 0 : 0;
    el.innerHTML = `<div class="fp ${me ? 'win-me' : ''}"><span class="coin">Q</span><div><b>${me ? 'Kasa je tvoja' : esc(w.name.replace(' (avtomatsko)', '')) + ' pobere kaso'}</b><small>${back ? 'tebi se vrne ' + back + ' cekinov' : 'kasa ' + v.pot + ' · ' + plIg(np)}</small></div><b class="fp-n">+0</b></div>`;
    const b = el.querySelector('.fp-n'); const t0 = performance.now(); const tick = (t) => { const p = Math.min(1, (t - t0) / 900); b.textContent = '+' + Math.round(v.potWin.total * (1 - Math.pow(1 - p, 3))); if (p < 1 && b.isConnected) requestAnimationFrame(tick); }; requestAnimationFrame(tick); if (me) gsnd('coins', 200); }
  else if (v.potBack) { if (el.dataset.k === key) return; el.dataset.k = key; const mine = v.potBack.amts && v.players[v.me.seat] ? v.potBack.amts[v.players[v.me.seat].id] : null; el.innerHTML = `<div class="fp back"><span class="coin">Q</span><div><b>Vložki so vrnjeni</b><small>igra se ni odigrala do konca</small></div><b class="fp-n">+${mine ?? v.potBack.each}</b></div>`; }
  else { el.dataset.k = ''; el.innerHTML = ''; } }

/*BET-JS-START*/
// krog stav pred igro: check, call, raise (check po dvigu = igraš za svoje). Stanje je v sobi (room.bet), čas teče od zadnje spremembe.
let betSeen = null, betRaf = 0, betTickAt = 0, betBusy = false, betMenu = false;
function betLeftMs(b) { if (!betSeen || betSeen.v !== b.v) return b.dl - b.ts; return b.dl - b.ts - (Date.now() - betSeen.local); }
function betChips(fromEl, toEl, amount) { if (!fromEl || !toEl || amount <= 0) return; const a = fromEl.getBoundingClientRect(), z = toEl.getBoundingClientRect(); if (!a.width || !z.width) return; const vals = []; let n = amount; for (const v of [100, 50, 25, 10]) while (n >= v && vals.length < 5) { vals.push(v); n -= v; } if (!vals.length) vals.push(10);
  vals.forEach((v, i) => { const e = document.createElement('span'); e.className = 'fchip'; e.dataset.v = v; e.style.width = '26px'; const x0 = a.left + a.width / 2 - 13, y0 = a.top + a.height / 2 - 13; e.style.left = x0 + 'px'; e.style.top = y0 + 'px'; e.style.zIndex = 70; document.body.appendChild(e);
    const dx = z.left + 12 - x0, dy = z.top + z.height / 2 - 13 - y0;
    e.animate([{ transform: 'translate(0,0) scale(1.2)', opacity: 0 }, { opacity: 1, offset: .12 }, { transform: `translate(${dx * .55}px,${dy * .55 - 34}px) scale(1.15) rotate(170deg)`, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(.9,.45) rotate(320deg)`, opacity: .9 }], { duration: 520, delay: i * 75, easing: EASE, fill: 'forwards' }).onfinish = () => { e.remove(); if (i === vals.length - 1) { const p = $('#betPot'); if (p) { p.classList.remove('pop'); void p.offsetWidth; p.classList.add('pop'); } } }; }); }
// strežnik piše "fold"; igralcem pokažemo "check" (po dvigu ostaneš pri svojem vložku)
const betTxt = (s) => String(s || '').replace(/^Fold\b/, 'Check').replace(/ fold\b/g, ' check');
function betRender() {
  const ov = $('#betOv'); if (!ov) return; const r = S.room; const b = r && r.status === 'waiting' && r.bet && !r.bet.done && !r.bet.open ? r.bet : null;
  if (!b) { ov.hidden = true; betSeen = null; cancelAnimationFrame(betRaf); betMenu = false; return; }
  const fresh = !betSeen || betSeen.v !== b.v; const prev = betSeen && betSeen.b; if (fresh) { betSeen = { v: b.v, local: Date.now(), b: JSON.parse(JSON.stringify(b)) }; betMenu = false; }
  const wasHidden = ov.hidden; ov.hidden = false; if (!fresh && !wasHidden) return;
  const me = S.user.id, ids = b.order, ps = S.players;
  $('#betSeats').style.setProperty('--n', ids.length);
  $('#betSeats').innerHTML = ids.map((id) => { const i = Math.max(0, ps.findIndex((p) => p.user_id === id)); const bub = b.bub[id]; const out = b.fold[id] || b.allin[id]; const pop = fresh && b.last && b.last.id === id;
    return `<div class="bt-s ${b.turn === id ? 'turn' : ''} ${b.fold[id] ? 'stay' : ''}" data-id="${id}">${bub ? `<span class="bt-bub ${bub.c} ${pop ? 'pop' : ''}">${esc(betTxt(bub.t))}</span>` : ''}<div class="bt-av">${avHTML(b.names[id], COLORS[i % 4], frameOf(id), 'bt' + i)}${b.turn === id ? '<span class="bt-ring"></span>' : ''}</div><div class="bt-nm">${id === me ? 'Ti' : esc(b.names[id])}</div><div class="bt-put">${b.cur[id]}</div><div class="bt-left">${out ? (b.allin[id] ? 'all-in' : 'igra za ' + b.cur[id]) : 'še ' + b.left[id] + '<span class="bt-c"> cekinov</span>'}</div></div>`; }).join('');
  $('#betPot').textContent = E.betPot(b); $('#betTop').textContent = b.top;
  $('#betLog').innerHTML = b.log.slice(-3).map((l) => `<li>${esc(betTxt(l.m))}</li>`).join('');
  const bar = $('#betBar'); const my = b.turn === me; bar.classList.toggle('my', my);
  if (!ids.includes(me)) bar.innerHTML = '<div class="bet-who">Gledaš krog stav.</div>';
  else if (!my) { const done = b.fold[me] || b.allin[me]; bar.innerHTML = `<div class="bet-who"><span class="bet-dots"><i></i><i></i><i></i></span><span>Na vrsti je <b>${esc(b.names[b.turn])}</b>.${done ? ' Ti igraš za ' + b.cur[me] + '.' : ' Počakaj.'}</span></div>`; }
  else { const o = E.betOpts(b, me);
    bar.innerHTML = `<div class="bet-who"><span class="bet-t" id="betT"><span>15</span></span><span>Na vrsti si ti. ${o.toCall ? `Za call rabiš še <b>${o.call - b.cur[me]}</b>.` : 'Nihče ni dvignil, lahko daš check.'}</span></div>
      <div class="bet-btns${o.fold ? '' : ' two'}">${o.toCall ? `<button class="btn pri" data-b="call">${o.allin ? 'All-in ' + o.call : 'Call ' + o.call}<small>${o.allin ? 'daš vse, kar imaš' : 'ujameš'}</small></button>` : `<button class="btn" data-b="check">Check<small>nič ne dodaš</small></button>`}
      <button class="btn gold" data-b="raise" ${o.raise.length ? '' : 'disabled'}>Raise<small>${o.raise.length ? 'dvigni' : 'ni več mogoče'}</small></button>
      ${o.fold ? `<button class="btn fold" data-b="fold">Check<small>ostaneš pri ${b.cur[me]}</small></button>` : ''}</div>
      <div class="bet-raise" id="betRaise" hidden>${o.raise.map((v) => `<button class="btn" data-to="${v}">na ${v}</button>`).join('')}</div>`;
    bar.querySelectorAll('[data-b]').forEach((x) => (x.onclick = () => { if (x.dataset.b === 'raise') { betMenu = !betMenu; $('#betRaise').hidden = !betMenu; return; } betDo(x.dataset.b); }));
    bar.querySelectorAll('[data-to]').forEach((x) => (x.onclick = () => betDo('raise', +x.dataset.to))); }
  // žetoni poletijo v kaso, ko kdo doda
  if (fresh && prev && prev.v < b.v) { let any = false; ids.forEach((id) => { const d = (b.cur[id] || 0) - (prev.cur[id] || 0); if (d > 0) { any = true; betChips($(`#betSeats .bt-s[data-id="${id}"] .bt-put`), $('#betPot'), d); } }); if (any) gsnd('coins'); }
  if (fresh && b.turn === me && (!prev || prev.turn !== me)) gsnd('select');
  cancelAnimationFrame(betRaf); const tick = () => { const rb = S.room && S.room.bet; if (!rb || rb.v !== b.v || rb.done) return; const left = betLeftMs(b); const p = Math.max(0, Math.min(1, left / E.BET_MS));
    $$('#betSeats .bt-ring').forEach((x) => x.style.setProperty('--p', p)); const t = $('#betT'); if (t) { t.style.setProperty('--p', p); t.firstElementChild.textContent = Math.max(0, Math.ceil(left / 1000)); }
    if (left < -1300 && Date.now() - betTickAt > 2500) { betTickAt = Date.now(); call({ action: 'bet_tick' }, { quiet: true }).then(betResp); }
    betRaf = requestAnimationFrame(tick); }; betRaf = requestAnimationFrame(tick); }
function betResp(r) { if (!r) return; if (r.view) { startGame(); return; } if (r.late) toast('Čas je potekel, poteza se je odigrala sama.'); if (r.bet && S.room && (!S.room.bet || r.bet.v >= S.room.bet.v)) { S.room = { ...S.room, bet: r.bet }; betRender(); } }
async function betDo(type, to) { if (betBusy) return; betBusy = true; $$('#betBar button').forEach((x) => (x.disabled = true)); try { betResp(await call({ action: 'bet', type, to })); } finally { betBusy = false; if (S.room && S.room.bet && !S.room.bet.done) { betSeen = null; betRender(); } } }
$('#betQuit').onclick = async () => { if (!confirm('Res zapustiš sobo? Krog stav se prekine in vsi dobijo svoje cekine nazaj.')) return; await call({ action: 'leave' }); unsubscribeRoom(); S.room = null; betRender(); enterLobby(); };
/*BET-JS-END*/

/* ================= čakalnica ================= */
async function enterRoom(r) {
  S.room = r; show('create');
  $('#crForm').hidden = true; $('#crInfo').hidden = false;
  subscribeRoom(r.id, () => refreshRoom());
  await refreshRoom();
}
async function refreshRoom() {
  if (!S.room) return;
  if (MOCK) { const m = window.__mockRooms(); if (S.room.private) return; S.room = { ...m.rooms[0] }; S.players = m.players; if (savedRoute()) return; if (stkLocal != null) S.room.stake = stkLocal; }
  else {
    const [{ data: r }, { data: ps }] = await Promise.all([sb.from('romi_rooms').select('*').eq('id', S.room.id).maybeSingle(), sb.from('romi_players').select('*').eq('room_id', S.room.id).order('seat')]);
    if (!r) { toast('Soba je bila zaprta'); unsubscribeRoom(); S.room = null; return enterLobby(); }
    S.room = r; S.players = ps || []; if (stkLocal != null) S.room.stake = stkLocal;
    if (savedRoute()) return;
    if (!S.players.some((p) => p.user_id === S.user.id)) { toast('Admin te je odstranil iz sobe'); unsubscribeRoom(); S.room = null; return enterLobby(); }
  }
  renderRoom(); stakeFetch();
}
/* ================= shranjena igra ================= */
// vrne true, če je zaslon preusmerila zaradi shranjene igre
function savedRoute() {
  const r = S.room, sc = document.body.dataset.screen;
  if (r.status === 'saved') {
    if (sc === 'game') { stopGame(); toast(r.admin === S.user.id ? 'Igra je shranjena. Za konec imate 24 ur.' : 'Admin je shranil igro. Najdeš jo na seznamu sob.', 'ok'); unsubscribeRoom(); S.room = null; enterLobby(); return true; }
    if (sc === 'resume') { renderResume(); return true; }
    if (sc === 'create') { unsubscribeRoom(); S.room = null; enterLobby(); return true; }
  }
  if (sc === 'resume') {
    if (r.status === 'playing' && S.players.some((p) => p.user_id === S.user.id)) { startGame(); return true; }
    if (r.status === 'finished') { toast('Shranjena igra je potekla'); unsubscribeRoom(); S.room = null; enterLobby(); return true; }
    return true;
  }
  return false;
}
function stopGame() { clearInterval(timerIv); clearInterval(pollIv); unwake(); document.body.classList.remove('menu-open'); }
async function rejoinSaved(id) {
  const r = await call({ action: 'rejoin', room_id: id }); if (!r || !r.room) return loadRooms();
  S.room = r.room; subscribeRoom(r.room.id, () => refreshRoom());
  if (r.room.status === 'playing') return startGame();
  show('resume'); renderResume();
}
async function renderResume() {
  if (!S.room) return; const info = await api({ room_id: S.room.id, action: 'saved_info' }).catch((e) => { toast(e.message, 'bad'); return null; });
  if (!info) { unsubscribeRoom(); S.room = null; return enterLobby(); }
  if (info.room.status === 'playing') { S.room = info.room; return startGame(); }
  const isAdmin = info.room.admin === S.user.id; const sum = info.sum; const pres = new Set(info.present);
  $('#rsName').textContent = info.room.name; $('#rsSet').textContent = 'Runda ' + sum.round + ' · na potezi ' + sum.turn + ' · do ' + sum.goal + ' točk';
  const ms = new Date(info.room.saved_until).getTime() - Date.now(); const h = Math.max(0, Math.floor(ms / 36e5)), m = Math.max(0, Math.floor((ms % 36e5) / 6e4)); $('#rsDl').textContent = h + ' h ' + m + ' min';
  const humans = sum.players.filter((p) => !p.bot); const missing = humans.filter((p) => !pres.has(p.id));
  $('#rsList').innerHTML = sum.players.map((p, i) => { const here = p.bot || pres.has(p.id); return `<div class="rpl ${here ? '' : 'abs'}">${avHTML(p.name, COLORS[i], p.bot ? null : frameOf(p.id), 'rs' + i)}<div class="nm">${esc(p.name)}${p.id === info.room.admin ? ' <small>admin</small>' : ''}${p.id === S.user.id ? ' <span class="small-note">(ti)</span>' : ''}<div class="small-note">${p.score} točk</div></div><span class="st">${p.bot ? 'računalnik' : here ? '✓ je tu' : 'še ga ni'}</span></div>`; }).join('');
  $('#rsNote').textContent = isAdmin ? 'Ko so vsi tu, klikni Nadaljuj. Lahko začneš tudi prej, kdor manjka, se priključi kasneje.' : 'Počakaj, da admin nadaljuje. Stran se osveži sama.';
  const go = $('#rsGo'); go.hidden = !isAdmin; const active = sum.players.filter((p) => p.bot || pres.has(p.id)).length;
  go.disabled = active < 2; go.textContent = active < 2 ? 'Rabiš še vsaj enega igralca' : missing.length ? 'Nadaljuj brez: ' + missing.map((p) => p.name).join(', ') : 'Nadaljuj igro';
  $('#rsHint').textContent = isAdmin && missing.length && active >= 2 ? 'Kdor manjka, se lahko priključi kasneje in igra naprej s svojimi kartami. Do takrat njegove poteze preskakujemo.' : '';
}
$('#rsGo').onclick = async () => { const r = await call({ action: 'resume_saved' }); if (r?.room) { S.room = r.room; startGame(); } };
$('#rsBack').onclick = async () => { await call({ action: 'leave' }); unsubscribeRoom(); S.room = null; enterLobby(); };
$('#bSave').onclick = async () => {
  if (!confirm('Shranimo igro? Igra se ustavi za vse in imate 24 ur, da jo dokončate. Ko se vrnete v sobo, klikneš Nadaljuj in igrate naprej z istimi kartami. Če v 24 urah ne končate, se igra izbriše.')) return;
  let r = await call({ action: 'save' }); if (!r) return;
  if (r.needConfirm) { if (!confirm('Že imaš shranjeno igro "' + r.other + '". Če shraniš to, se tista izbriše. Greš naprej?')) return; r = await call({ action: 'save', confirm: true }); if (!r) return; }
  stopGame(); toast('Igra je shranjena. Za konec imate 24 ur.', 'ok'); unsubscribeRoom(); S.room = null; enterLobby();
};

$('#wiStkT').onclick = () => { const o = $('#crInfo').classList.toggle('stk-open'); $('#wiStkT').setAttribute('aria-expanded', o); renderRoom(); };
function renderRoom() {
  if (!S.room) return;
  if (S.room.status !== 'waiting') betRender();
  if (S.room.status === 'playing') { if (document.body.dataset.screen !== 'game') startGame(); else viewSoon(); return; }
  if (S.room.status === 'finished') { return; }
  const isAdmin = S.room.admin === S.user.id;
  $('#wiName').textContent = S.room.name; $('#wiSet').textContent = S.room.turn_time + ' s na potezo · do 500 točk';
  $('#crSub').textContent = isAdmin ? '' : 'Čakalnica · igro zažene admin.';
  $('#wiNote').textContent = isAdmin ? 'Prijatelji vidijo sobo na seznamu in se kar pridružijo.' : 'Počakaj, da admin začne igro. Stran se osveži sama.';
  const stIn = S.stakeInfo && S.stakeInfo.room === S.room.id ? S.stakeInfo : null; const stShort = (S.room.stake > 0 && stIn && stIn.stake === S.room.stake ? stIn.short : []) || []; const stEff = (S.room.stake > 0 && stIn && stIn.stake === S.room.stake && stIn.eff) || {};
  renderWiStake(); $('#wiStkN').textContent = (S.room.stake > 0 ? S.room.stake + ' cekinov' : 'brez') + ($('#crInfo').classList.contains('stk-open') ? ' ▴' : ' ▾');
  $('#rp').innerHTML = S.players.map((p, i) => `<div class="rpl">${avHTML(p.name, COLORS[i], p.is_bot ? null : frameOf(p.user_id), 'rp' + i)}<div class="nm">${esc(p.name)}${p.user_id === S.room.admin ? ' <small>admin</small>' : ''}${p.is_bot ? ' <span class="small-note">bot</span>' : ''}${p.user_id === S.user.id ? ' <span class="small-note">(ti)</span>' : ''}${stEff[p.user_id] != null ? ` <span class="bidc${stShort.includes(p.user_id) ? ' all' : stEff[p.user_id] > S.room.stake ? ' up' : ''}">${stShort.includes(p.user_id) ? (stEff[p.user_id] > 0 ? 'vse: ' + stEff[p.user_id] : 'brez vložka') : stEff[p.user_id]}</span>` : ''}</div>${isAdmin && p.user_id !== S.user.id ? `<button class="x" data-k="${p.user_id}" title="Odstrani">×</button>` : ''}</div>`).join('') + Array.from({ length: 4 - S.players.length }, () => IV.seat(isAdmin)).join('');
  $$('#rp .x').forEach((b) => (b.onclick = () => call({ action: 'kick', user_id: b.dataset.k })));
  fireAttach($('#rp')); syncAnims(); ensureLooks(S.players.filter((p) => !p.is_bot).map((p) => p.user_id)).then((ch) => { if (ch && document.body.dataset.screen === 'create') renderRoom(); });
  if (isAdmin && S.players.length < 4) { const bb = document.createElement('button'); bb.className = 'btn'; bb.style.cssText = 'width:100%;justify-content:center;margin-top:4px;font-size:12.5px'; bb.textContent = '+ Dodaj testnega bota'; bb.onclick = () => { if (S.room.stake > 0 && !confirm('Z botom v sobi vložek ni mogoč. Dodam bota in umaknem vložek?')) return; call({ action: 'add_bot' }); }; $('#rp').appendChild(bb); }
  IV.roomDraw($('#rp'), S.room, S.players);
  $('#rpN').textContent = S.players.length + '/4'; $('#rpLive').innerHTML = '<span class="spin"></span> v živo';
  const b = $('#bStart'); b.hidden = !isAdmin; { const stOn = S.room.stake > 0 && !S.players.some((p) => p.is_bot); const potN = stOn ? Object.values(stEff).reduce((x, y) => x + y, 0) : 0; b.disabled = S.players.length < 2; b.textContent = S.players.length < 2 ? 'Čakamo še enega igralca' : 'Začni igro (' + plIg(S.players.length) + ')' + (stOn && potN ? ' · kasa ' + potN : ''); if (S.room.bet && !S.room.bet.done) b.disabled = true; }
  $('#btnLeave').textContent = isAdmin ? 'Zapri sobo' : 'Zapusti sobo';
  betRender();
}

/* ================= igra ================= */
let timerIv = null, pollIv = null;
async function startGame() {
  show('game'); S.sel.clear(); S.order = []; S.prevTurn = null; S.prevRound = 0;
  $('#gRoom').textContent = S.room.name;
  const isAdmin = S.room.admin === S.user.id && !S.room.private; $('#bPause').hidden = !isAdmin; $('#bEnd').hidden = !isAdmin; $('#bSave').hidden = !isAdmin; $('#bResume').hidden = !isAdmin; $('#bShop').hidden = !!S.room.private;
  await call({ action: 'view' }, { quiet: true });
  clearInterval(timerIv); timerIv = setInterval(tickTimer, 500); wake();
  clearInterval(pollIv); pollIv = setInterval(() => { if (document.body.dataset.screen === 'game' && !S.busy) viewSoon(); }, 8000);
}
/* Strežnik ob vsakem branju stanja odigra bota, če je ta na vrsti že dovolj dolgo. Zato z branjem počakamo,
   da se prejšnja poteza nariše do konca in mine še kratek premor. Tako boti igrajo eden za drugim, ne eden čez drugega. */
const BOT_GAP = 600; let viewT = null;
function botHold() { const v = S.view; if (!v || v.paused || v.phase === 'roundEnd') return 0; const p = v.players[v.turn]; if (!p || !p.bot) return 0; const now = Date.now(); return Math.max(0, (S.animUntil || 0) + BOT_GAP - now, v.turnStarted + 2000 - (now - S.offset)); }
function viewSoon() { const w = document.body.dataset.screen === 'game' ? botHold() : 0; if (w <= 0) return call({ action: 'view' }, { quiet: true }); if (viewT) return Promise.resolve(); return new Promise((res) => { viewT = setTimeout(() => { viewT = null; if (document.body.dataset.screen === 'game' && S.room && !S.busy) call({ action: 'view' }, { quiet: true }).finally(res); else res(); }, Math.min(w, 6000) + 30); }); }
function applyView(v) {
  const prev = S.view; S.view = v; S.offset = Date.now() - v.now;
  // izbor očisti, če kart ni več v roki
  S.order = S.order.filter((id) => v.me.hand.includes(id)); S.sel = new Set(S.order);
  render(prev); animDraws(prev, v);
}
function animDraws(prev, v) {
  const key = (l) => l.t + '|' + l.m; const log = v.log || [];
  if (!prev || !prev.log || prev.id !== v.id || document.body.dataset.screen !== 'game') return;
  const last = prev.log.length ? key(prev.log[prev.log.length - 1]) : null; let i = last ? log.map(key).lastIndexOf(last) : -1; if (last && i < 0) return;
  const fresh = log.slice(i + 1); if (!fresh.length || fresh.length > 8) return;
  const map = seatMap(); const zoneOf = {}; Object.entries(map).forEach(([z, s]) => (zoneOf[s] = z));
  const zoneFor = (name) => { const p = v.players.find((x) => x.name === name); if (!p || p.seat === v.me.seat) return null; const z = $(`.zone[data-z="${zoneOf[p.seat]}"]`); return z && !z.hidden ? { p, z, dst: z.querySelector('.fan') || z.querySelector('.av') } : null; };
  // zaporedje potez drugih igralcev: vlečenje, polaganje, odlaganje (eno za drugim, da se igri lažje sledi)
  const disIdx = fresh.map((l, j) => (/(zavrgel|vrže) karto\.$/.test(l.m) ? j : -1)).filter((j) => j >= 0); const lastDis = disIdx[disIdx.length - 1];
  const takenAfter = lastDis != null && fresh.slice(lastDis + 1).some((l) => / (je vzel|vzame|pobere) /.test(l.m));
  let t = 0;
  fresh.forEach((l, j) => {
    let m = l.m.match(/^(.+?) (?:je )?(potegnil s kupa|vleče s kupa|vzel (\S+) z odloženih|vzame (\S+) z odloženih|vzel cel kupček|pobere cel kupček)/);
    if (m) { const Z = zoneFor(m[1]); if (!Z || !Z.dst) return; const deck = /s kupa/.test(m[2]); m[3] = m[3] || m[4]; const src = deck ? $('#pDeck .stack') : $('#disStack'); if (!src) return;
      const fr = rectOf(src); const cw = fr.w || 60, ch = fr.h || 86; const tr = rectOf(Z.dst); const to = { x: tr.x + tr.w / 2 - cw * .2, y: tr.y + tr.h / 2 - ch * .2, w: cw * .4, h: ch * .4 };
      const node = m[3] ? cardEl(m[3]) : backEl(Z.p && S.view ? lookOf(S.view, Z.p.seat).back : null); if (node.dataset) delete node.dataset.id; fly(node, { x: fr.x, y: fr.y, w: cw, h: ch }, to, { dur: 520, delay: t, rot: -8, fade: 'out' }); gsnd('opp_draw', t); t += 560; return; }
    const js = l.m.match(/^(.+?) zamenja dvojko in premeša kup\.$/);
    if (js) { const Z = zoneFor(js[1]); const deck = $('#pDeck .stack'); if (Z && Z.dst && deck) { const dr = rectOf(deck), fr = rectOf(Z.dst); const sm = { x: fr.x + fr.w / 2 - dr.w * .2, y: fr.y + fr.h / 2 - dr.h * .2, w: dr.w * .4, h: dr.h * .4 }; const t0 = t;
        fly(backEl(), sm, dr, { dur: 460, delay: t0, rot: 10, fade: 'in' }); shuffleFx(t0 + 460).then(() => fly(backEl(), dr, sm, { dur: 460, rot: -8, fade: 'out' })); t += 1900; } return; }
    if (/ (je položil|je dodal|je s .+ zamenjal|položi|doda|zamenja jokerja)/.test(l.m)) { const pn = (l.m.match(/^(.+?) (?:je )?(?:položil|položi|dodal|doda|zamenja|je s )/) || [])[1]; const pp = pn && v.players.find((x) => x.name === pn); const opening = pp && prev.players[pp.seat] && !prev.players[pp.seat].opened && pp.opened; if (!(opening && OSND.includes(lookOf(v, pp.seat).snd))) gsnd('opp_lay', t); t += 320; return; }
    m = l.m.match(/^(?:Čas je potekel, app je za |Čas je potekel: )?(.+?) (?:je |avtomatsko )?(?:zavrgel|vrže) karto\.$/);
    if (m && j === lastDis && !takenAfter && v.discard && v.discard.length) { const Z = zoneFor(m[1]); const ds = $('#disStack'); if (!Z || !Z.dst || !ds) return;
      const top = ds.lastElementChild; const to = rectOf(top || ds); const tr = rectOf(Z.dst); const cw = to.w || 60, ch = to.h || 86;
      const from = { x: tr.x + tr.w / 2 - cw * .3, y: tr.y + tr.h / 2 - ch * .3, w: cw * .6, h: ch * .6 };
      if (top) top.style.visibility = 'hidden';
      const node = cardEl(v.discard[v.discard.length - 1]); if (node.dataset) delete node.dataset.id; const p = Z.p; const d0 = t + 120;
      gsnd('opp_dis', d0 + 520); bRipple(to, d0 + 600); fly(node, from, { x: to.x, y: to.y, w: cw, h: ch }, { dur: 620, delay: d0, rot: 10, fade: 'in' }).then(() => { const tp = $('#disStack') && $('#disStack').lastElementChild; if (tp) tp.style.visibility = ''; showDisBy(p); });
      t += 760; }
  });
  if (t > 0) S.animUntil = Math.max(S.animUntil || 0, Date.now() + t);
}
function showDisBy(p) {
  const pile = $('#pDis'); if (!pile) return; $$('#pDis .dis-by').forEach((x) => x.remove());
  const b = document.createElement('span'); b.className = 'dis-by'; b.innerHTML = `<i style="background:${COLORS[p.seat]}">${ini(p.name)}</i>${esc(p.name.replace(' (avtomatsko)', ''))}`; pile.appendChild(b);
  const ds = $('#disStack .card:last-child'); if (ds) { ds.classList.remove('just'); void ds.offsetWidth; ds.classList.add('just'); }
  setTimeout(() => { b.classList.add('out'); setTimeout(() => b.remove(), 400); }, 3200);
}
function seatMap() { // moj sedež spodaj, ostali v smeri urinega kazalca: levo, zgoraj, desno
  const v = S.view; const n = v.players.length; const me = v.me.seat; const order = []; for (let i = 1; i < n; i++) order.push((me + i) % n);
  const zones = n === 2 ? ['top'] : n === 3 ? ['left', 'right'] : ['left', 'top', 'right'];
  const map = { me }; zones.forEach((z, i) => (map[z] = order[i])); return map;
}
function turnLeft() { const v = S.view; if (!v) return 0; if (v.paused) return Math.max(0, Math.ceil((v.turnTime * 1000 - (v.pausedAt || 0)) / 1000)); return Math.max(0, Math.ceil((v.turnTime * 1000 - (Date.now() - S.offset - v.turnStarted)) / 1000)); }
/* čas igre: teče samo med igranjem, ob pavzi in shranjeni igri obstane */
const fmtPlay = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; const p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`; };
function gameClock() {
  const el = $('#gTime'); const v = S.view; if (!el) return; if (!v || v.playMs == null) { el.hidden = true; return; } el.hidden = false;
  const run = !!v.playRun; const s = (v.playMs + (run ? Math.max(0, Date.now() - S.offset - v.now) : 0)) / 1000;
  el.classList.toggle('paused', !!v.paused && v.status === 'playing'); el.classList.toggle('run', run);
  const t = el.querySelector('.time'); const str = fmtPlay(s); if (t.dataset.v === str) return; const old = t.dataset.v || '';
  if (old.length !== str.length) t.innerHTML = [...str].map((ch) => (ch === ':' ? '<i class="sep">:</i>' : `<span class="d"><span>${ch}</span></span>`)).join('');
  else [...str].forEach((ch, i) => { if (ch === ':' || ch === old[i]) return; const d = t.children[i]; if (!d) return; const o = document.createElement('span'); o.textContent = old[i]; o.className = 'out'; o.setAttribute('aria-hidden', 'true'); const n = document.createElement('span'); n.textContent = ch; n.className = 'in'; d.replaceChildren(o, n); });
  t.dataset.v = str; const sec = Math.floor(s) % 60; el.querySelector('.hand').style.transform = `rotate(${sec * 6}deg)`; el.querySelector('.prog').style.strokeDashoffset = 32.7 * (1 - sec / 60);
}
function tickTimer() {
  gameClock();
  const v = S.view; if (!v || v.phase === 'roundEnd' || v.status !== 'playing') { document.body.classList.remove('hurry', 'hurry2'); return; }
  const left = v.paused ? Math.ceil((v.turnTime * 1000 - (v.pausedAtLeft || 0)) / 1000) : turnLeft();
  $$('[data-timer]').forEach((e) => { e.textContent = left; e.style.setProperty('--p', left / v.turnTime); });
  const live = left > 0 && !v.paused && !v.noTimer; const mine = v.turn === v.me.seat && v.phase !== 'roundEnd';
  $$('.ring').forEach((r) => { r.classList.toggle('hurry', live && left <= 30 && left > 10); r.classList.toggle('urgent', live && left <= 10); });
  // zadnjih 30 s, ko si na potezi: opozorilo (enkrat na potezo) in utripanje okoli roke
  const b = document.body.classList; b.toggle('hurry', live && mine && left <= 30); b.toggle('hurry2', live && mine && left <= 10);
  const tk = v.round + ':' + v.turnStarted; if (live && mine && left <= 30 && left > 25 && S.hurryWarned !== tk) { S.hurryWarned = tk; toast('Še ' + left + ' sekund za potezo!', 'bad'); }
  if (live && mine && left <= 10 && left > 5 && S.sndWarned !== tk) { S.sndWarned = tk; turnAlert(); }
  const curP = v.players[v.turn]; if (curP && curP.bot && !v.paused && !S.busy && !S.ticked && Date.now() - S.offset - v.turnStarted > 2600 && Date.now() > (S.animUntil || 0) + BOT_GAP) { S.ticked = true; call({ action: 'tick' }, { quiet: true }).finally(() => setTimeout(() => (S.ticked = false), 350)); return; }
  if (left <= 0 && !v.paused && !S.busy && !S.ticked) { S.ticked = true; call({ action: 'tick' }, { quiet: true }).finally(() => setTimeout(() => (S.ticked = false), 2000)); }
}
/* ena navadna karta + jokerji: igralec izbere, ali so to enake karte ali niz (in kateri); zadnja izbira ostane privzeta */
const SET_NM = { A: 'asi', 3: 'trojke', 4: 'štirice', 5: 'petice', 6: 'šestice', 7: 'sedmice', 8: 'osmice', 9: 'devetke', 10: 'desetke', J: 'fanti', Q: 'dame', K: 'kralji' };
const optPts = (o) => o.arr.reduce((a, x) => a + E.tableVal(x), 0);
const optName = (o) => { if (o.v.type === 'set') { const r = o.arr.find((x) => !isJ(x.c)).c.r; const fem = !['A', 'J', 'K'].includes(r); return (o.arr.length === 4 ? (fem ? 'Štiri ' : 'Štirje ') : (fem ? 'Tri ' : 'Trije ')) + SET_NM[r]; } const su = o.arr.find((x) => !isJ(x.c)).c.s; return o.arr.map((x) => (x.as ? x.as.r : x.c.r)).join('-') + su; };
try { S.layPref = localStorage.getItem('romi-laypref') || 'set'; } catch (_) { S.layPref = 'set'; }
function layPick(cs) { const ops = E.layOptions(cs); if (ops.length < 2) return { ops, op: ops[0] || null };
  const sig = cs.map((c) => c.id).sort().join(','); let op = S.pickSig === sig ? ops.find((o) => o.key === S.pick) : null;
  if (!op) op = ops.find((o) => o.def) || null;
  if (!op) { const runs = ops.filter((o) => o.v.type === 'run'); op = S.layPref === 'run' && runs.length ? runs[runs.length - 1] : ops[0]; }
  return { ops, op, sig }; }
/*PICK-JS-START*/
// izbira mesta za dvojko (samo računalnik): plošča z vsemi možnostmi kot pravimi kartami nad roko
function pickPanel(pv, lp) {
  const i = lp.ops.indexOf(lp.op), key = lp.sig + '|' + lp.ops.length;
  if (pv.classList.contains('pick2') && pv.dataset.k === key) { pv.querySelectorAll('.pk-o').forEach((b, k) => b.classList.toggle('on', k === i)); return; }
  pv.dataset.k = key; pv.className = 'prev on pick2';
  const best = Math.max(...lp.ops.map(optPts)); const nBest = lp.ops.filter((o) => optPts(o) === best).length;
  const jw = (o) => o.arr.filter((x) => x.as).map((x) => x.as.r + (x.as.s && x.as.s !== '?' ? x.as.s : '')).join(', ');
  pv.style.setProperty('--n', Math.min(lp.ops.length, 4));
  pv.innerHTML = `<div class="pk-h"><b><span class="pk-j">2</span>Kam gre dvojka?</b><span>${lp.ops.length} možnosti · klikni eno, potem Položi</span></div><div class="pk-os">${lp.ops.map((o, k) => `<button class="pk-o${k === i ? ' on' : ''}" data-k="${o.key}" style="--i:${k}">${nBest === 1 && optPts(o) === best ? '<span class="pk-best">največ točk</span>' : ''}<span class="pk-ck">✓</span><span class="pk-mini">${o.arr.map((x) => cardEl(x.c, x.as ? 'pk-as' : '', x.as).outerHTML).join('')}</span><span class="pk-t">${optName(o)}</span><span class="pk-p">dvojka = ${jw(o)} · ${optPts(o)} točk</span></button>`).join('')}</div>`;
  pv.querySelectorAll('.pk-o').forEach((b) => (b.onclick = (ev) => { ev.stopPropagation(); S.pick = b.dataset.k; S.pickSig = lp.sig; if (lp.ops.some((o) => o.key === 'set')) { S.layPref = b.dataset.k === 'set' ? 'set' : 'run'; try { localStorage.setItem('romi-laypref', S.layPref); } catch (_) {} } const l = $('#bLay'); l.classList.remove('pk-flash'); void l.offsetWidth; l.classList.add('pk-flash'); render(); }));
}
function pickAfter(pv, lp) {
  if (!lp && pv.classList.contains('pick2')) { pv.classList.remove('pick2'); pv.dataset.k = ''; pv.style.removeProperty('--n'); }
  const bl = $('#bLay .bl'); if (bl) bl.textContent = lp ? 'Položi ' + optName(lp.op) : 'Položi';
  let beam = $('#pkBeam'); const j = lp ? $('#hand .card.sel.joker') : null;
  if (!j) { if (beam) beam.classList.remove('on'); return; }
  if (!beam) { beam = document.createElement('div'); beam.id = 'pkBeam'; document.body.appendChild(beam); }
  requestAnimationFrame(() => { const a = j.getBoundingClientRect(), p = pv.getBoundingClientRect(); if (!a.width || !p.width) return; const y1 = p.bottom + 9, y2 = a.top; beam.style.left = (a.left + a.width / 2 - 1) + 'px'; beam.style.top = y1 + 'px'; beam.style.height = Math.max(0, y2 - y1) + 'px'; beam.classList.toggle('on', y2 - y1 > 4); });
}
/*PICK-JS-END*/
function selCards() { return S.order.map((id) => parse(id)); }
function needDraw() { const v = S.view; return !!v && v.status === 'playing' && v.phase === 'draw' && v.turn === v.me.seat && !v.paused; }
function nudgeDraw() { toast('Najprej vleci: s kupa ali z odloženih', 'bad'); $$('#pDeck, #pDis').forEach((e) => { e.classList.remove('nudge'); void e.offsetWidth; e.classList.add('nudge'); }); }
function toggleSel(id) { if (needDraw()) return nudgeDraw(); gsnd('select'); if (S.sel.has(id)) { S.sel.delete(id); S.order = S.order.filter((x) => x !== id); } else { S.sel.add(id); S.order.push(id); } render(); }
function meldObj(m) { return { cards: m.cards.map((x) => ({ c: parse(x.c), by: x.by, as: x.as })) }; }

function render(prev) { campLook();
  const v = S.view; if (!v) return;
  setTimeout(() => gtSync(v, prev), 0);
  const myTurn = v.turn === v.me.seat && v.phase !== 'roundEnd' && v.status === 'playing';
  const cs = selCards(); const val3 = validate(cs);
  $('#gRound').textContent = v.round; $('#gGoal').textContent = v.daily ? '1 runda' : v.goal;
  $('#gCoin').textContent = v.me.coins || 0; $('#bHint').hidden = !(v.campaign || v.daily) || !(v.turn === v.me.seat && v.phase === 'play'); hintPrice();
  if (prev && prev.me && (v.me.coins || 0) > (prev.me.coins || 0)) { const k = Object.keys(v.me.ev || {}).find((x) => (v.me.ev[x] || 0) > ((prev.me.ev || {})[x] || 0)); coinPop(v.me.coins - (prev.me.coins || 0), k && E.COIN_EV[k] ? E.COIN_EV[k].label : 'Dobra poteza'); }
  $('#scores').innerHTML = v.players.map((p) => `<span class="chip"><i style="background:${COLORS[p.seat]}">${ini(p.name)}</i>${esc(p.name)} <em>${p.score}</em></span>`).join('');
  $('#deckN').innerHTML = `<b>${v.deckCount}</b><span>${v.deckCount === 1 ? 'karta' : v.deckCount === 2 ? 'karti' : v.deckCount < 5 && v.deckCount > 0 ? 'karte' : 'kart'}</span>`; $('#disN').textContent = v.discardCount + ' kart';
  const ds = $('#disStack'); ds.innerHTML = ''; for (let k = 0; k < Math.min(2, v.discardCount - 1 - (v.disUnder ? 1 : 0)); k++) { const b = document.createElement('div'); b.className = 'card blank'; ds.appendChild(b); } if (v.disUnder && v.discardCount > 1) ds.appendChild(cardEl(v.disUnder)); v.discard.forEach((c) => ds.appendChild(cardEl(c))); if (S.disHold && v.discardCount && ds.lastElementChild.dataset.id === S.disHold) ds.lastElementChild.style.visibility = 'hidden'; if (!v.discardCount) ds.innerHTML = '<div class="dis-empty"><svg viewBox="0 0 24 24"><path d="M12 4v13M6 12l6 6 6-6"/></svg></div>';
  $('#bAll').hidden = !(myTurn && v.phase === 'draw' && v.discardCount > 1); $('#bAllN').textContent = v.discardCount;
  document.body.classList.toggle('no-timer', !!v.noTimer);
  const hot = myTurn && v.phase === 'draw'; $('#pDeck').classList.toggle('hot', hot); $('#pDis').classList.toggle('hot', hot); document.body.classList.toggle('need-draw', hot && !v.paused);
  requestAnimationFrame(() => { fitTable(); bSpot(); mobMe(); });
  const map = seatMap(); let anyAdd = false;
  $$('.zone').forEach((z) => { const seat = map[z.dataset.z]; if (seat === undefined) { z.hidden = true; return; } z.hidden = false; const p = v.players[seat];
    { const on = v.turn === seat && v.phase !== 'roundEnd'; z.classList.toggle('turn', on); z.classList.toggle('tnew', on && S.spotSeat !== seat); }
    z.dataset.seat = seat; const zbk = lookOf(v, seat).back;
    z.innerHTML = `<span class="tag">na potezi</span><div class="zh">${avHTML(p.name, COLORS[seat], lookOf(v, seat).frame, 'z' + seat)}<div class="nm">${esc(p.name)}${seat === v.me.seat ? ' <span class="small-note">(ti)</span>' : ''}<small>${p.handCount} kart · ${p.score} točk${p.opened ? '' : ' · ni odprt'}${p.away ? ' · ni prisoten' : !p.bot && p.idle >= 2 ? ' · odsoten?' : ''}</small></div>${seat !== v.me.seat ? '<div class="fan" style="--fn:' + Math.min(p.handCount, document.body.classList.contains('mob') ? 14 : T3D() ? 11 : 7) + '">' + Array.from({ length: Math.min(p.handCount, document.body.classList.contains('mob') ? 14 : T3D() ? 11 : 7) }, (_, fi) => '<div class="card back' + (zbk ? ' v-' + zbk : '') + '" style="--i:' + fi + '"></div>').join('') + '<b class="fan-n">' + p.handCount + '</b>' + '</div>' : ''}<div class="ring"><span data-timer>${turnLeft()}</span></div></div><div class="zm"></div>`;
    const zm = z.querySelector('.zm'); const mine = v.melds.map((m, i) => [m, i]).filter(([m]) => m.owner === seat);
    if (!mine.length) zm.innerHTML = '<div class="none">' + (seat === v.me.seat ? 'Še nisi odprt. Izberi vsaj 3 karte, ki gredo skupaj, in klikni Položi.' : 'Še ni odprt') + '</div>';
    mine.forEach(([m, i]) => { const e = document.createElement('div'); e.className = 'meld'; e.dataset.mi = i; e.dataset.n = m.cards.length; const vv = E.meldKind(meldObj(m)); if (vv && vv.type === 'set' && m.cards.length === 4) e.classList.add('complete'); if (vv && vv.type === 'run' && m.cards.length >= 10) e.classList.add('complete');
      const canAddNow = myTurn && v.phase === 'play' && v.me.opened;
      const opt = canAddNow && cs.length === 1 ? addOptions(meldObj(m), cs[0]) : null; if (opt) e.classList.add('can');
      const many = canAddNow && cs.length > 1 && addPlan(meldObj(m), cs) ? cs.length : 0; if (many) { e.classList.add('can', 'many'); e.dataset.add = many; anyAdd = true; } if (opt) anyAdd = true;
      e.style.setProperty('--n', m.cards.length); e.appendChild(Object.assign(document.createElement('i'), { className: 'mbg' })); m.cards.forEach((x, k) => { const ce = cardEl(x.c, x.by !== m.owner ? 'added' : '', x.as); ce.style.setProperty('--i', k); if (S.flying && S.flying.has(x.c)) ce.style.visibility = 'hidden'; if (x.by !== m.owner) ce.style.setProperty('--who', COLORS[x.by]);
        if (opt && opt.swap === k) { ce.classList.add('swap'); const sp = document.createElement('button'); sp.className = 'pad sw'; sp.dataset.side = 'swap'; sp.innerHTML = '⇄<small>zamenjaj</small>'; sp.onclick = (ev) => { ev.stopPropagation(); doAdd(i, 'swap'); }; ce.appendChild(sp); }
        e.appendChild(ce); });
      // kombinacija z jokerjem: vsi za mizo vidijo, kaj jokerji pomenijo (npr. 3× 10 ali 10-J-Q♠)
      if (m.cards.some((x) => isJ(x.c))) { const nat = m.cards.find((x) => !isJ(x.c)); const t = document.createElement('span'); t.className = 'mtag' + (nat && red(parse(nat.c).s) && vv && vv.type === 'run' ? ' red' : '');
        t.textContent = !nat ? m.cards.length + '× joker' : vv && vv.type === 'run' ? ((rs) => (rs.length > 6 ? rs[0] + ' … ' + rs[rs.length - 1] : rs.join('-')))(m.cards.map((x) => (x.as && x.as.r !== '?' ? x.as.r : parse(x.c).r))) + parse(nat.c).s : m.cards.length + '× ' + parse(nat.c).r; e.appendChild(t); }
      if (opt && opt.swap !== undefined) { e.classList.add('swapable'); e.onclick = () => doAdd(i, 'swap'); }
      else if (opt && opt.lo && opt.hi) { e.classList.add('two'); const L = document.createElement('button'); L.className = 'pad lo'; L.dataset.side = 'lo'; L.innerHTML = `<i>◀ 2 =</i>${opt.lo.as.r}${opt.lo.as.s}`; L.onclick = (ev) => { ev.stopPropagation(); doAdd(i, 'lo'); }; const R = document.createElement('button'); R.className = 'pad hi'; R.dataset.side = 'hi'; R.innerHTML = `<i>2 = ▶</i>${opt.hi.as.r}${opt.hi.as.s}`; R.onclick = (ev) => { ev.stopPropagation(); doAdd(i, 'hi'); }; e.prepend(L); e.appendChild(R); }
      else if (many) e.onclick = () => doAddMany(i);
      else e.onclick = () => doAdd(i);
      // 3D miza: kombinacija je v ovoju, ki se nikoli ne premakne. Ovoj zaznava miško, zato ob robu nič ne utripa.
      if (T3D()) { const w = document.createElement('div'); w.className = 'mh'; w.dataset.mi = i; w.appendChild(e); zm.appendChild(w);
        w.onclick = (ev) => { if (ev.target === w) e.click(); };
        w.onmouseenter = () => { S.hvMi = i; w.classList.add('hv'); };
        w.onmouseleave = () => { if (S.hvMi === i) S.hvMi = null; w.classList.remove('hv'); };
        if (S.hvMi === i) { w.classList.add('hv', 'nt'); requestAnimationFrame(() => requestAnimationFrame(() => w.classList.remove('nt'))); } }
      else zm.appendChild(e); });
    if (seat === v.me.seat) { const away = v.melds.flatMap((m, i) => m.cards.filter((x) => x.by === seat && m.owner !== seat).map((x) => ({ x, m, i })));
      if (away.length) { const side = document.createElement('div'); side.className = 'away'; side.innerHTML = '<span class="mono">Dodal drugim</span>';
        away.forEach(({ x, m, i }) => { const w = document.createElement('div'); w.className = 'aw'; w.innerHTML = `<span class="aw-who" style="color:${COLORS[m.owner]}">${esc(v.players[m.owner].name)}</span>`; w.prepend(cardEl(x.c, 'xs', x.as)); w.onclick = () => { const t = $(`.meld[data-mi="${i}"]`); if (t) t.animate([{ boxShadow: '0 0 0 0 rgba(70,190,197,.7)' }, { boxShadow: '0 0 0 14px rgba(70,190,197,0)' }], { duration: 700 }); }; side.appendChild(w); });
        z.appendChild(side); } }
  });
  // roka
  const h = $('#hand'); const before = new Map(); $$('#hand .card').forEach((e) => before.set(e.dataset.id, e.getBoundingClientRect()));
  h.innerHTML = ''; handOrdered(v.me.hand.map(parse)).forEach((c) => { const e = cardEl(c, S.sel.has(c.id) ? 'sel' : ''); const o = document.createElement('span'); o.className = 'ord'; o.textContent = S.order.indexOf(c.id) + 1; e.appendChild(o); e.onclick = () => toggleSel(c.id); h.appendChild(e); });
  scaleVars($('.center'), S.size.pile); fitHand(); newsDots(); fireAttach($('#game') || document); syncAnims();
  if (feel.on()) feel.place(); else { feel.place(); flipHand(before); }
  if (S.hideNew) $$('#hand .card').forEach((e) => { if (!S.hideNew.has(e.dataset.id)) e.style.visibility = 'hidden'; });
  // med deljenjem so vidne samo karte, ki so že priletele, tudi če se roka vmes nariše na novo
  if (S.deal) $$('#hand .card').forEach((e) => { if (!S.deal.has(e.dataset.id)) e.style.visibility = 'hidden'; });
  if (S.jsBusy && S.jsBefore) $$('#hand .card').forEach((e) => { if (!S.jsBefore.has(e.dataset.id)) e.style.visibility = 'hidden'; });
  // predogled
  const pv = $('#prev');
  const lp = val3 ? layPick(cs) : null;
  const jLeft = (used) => { const rest = v.me.hand.filter((x) => !used.includes(x)); return rest.length === 1 && isJ(rest[0]); };
  const jEnd = myTurn && v.phase === 'play' && cs.length > 0 && ((cs.length === 1 && isJ(cs[0]) && v.me.hand.length === 1) || (val3 && jLeft(cs.map((c) => c.id))));
  if (jEnd) { pv.className = 'prev on bad jend'; pv.innerHTML = '<span class="lab">Z dvojko ne moreš zaključiti</span><span class="dh">Obdrži karto, ki jo lahko vržeš</span>'; }
  else if (lp && lp.ops.length > 1 && !document.body.classList.contains('mob')) pickPanel(pv, lp);
  else if (lp && lp.ops.length > 1) { pv.className = 'prev on pick';
    pv.innerHTML = '<span class="lab">Položi kot</span>' + lp.ops.map((o) => `<button class="opt${o === lp.op ? ' on' : ''}" data-k="${o.key}">${optName(o)}<small>${optPts(o)}</small></button>`).join('');
    $$('.opt', pv).forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); S.pick = b.dataset.k; S.pickSig = lp.sig; if (lp.ops.some((o) => o.key === 'set')) { S.layPref = b.dataset.k === 'set' ? 'set' : 'run'; try { localStorage.setItem('romi-laypref', S.layPref); } catch (_) {} } render(); }; });
    const on = pv.querySelector('.opt.on'); if (on && pv.scrollWidth > pv.clientWidth) pv.scrollLeft = on.offsetLeft - 60; }
  else if (cs.length >= 2) { const arr = arrange(cs, val3); pv.className = 'prev on ' + (val3 ? '' : anyAdd ? 'fit' : 'bad');
    pv.innerHTML = val3 ? `<span class="lab">${val3.label}</span>` + arr.map((x) => x.as ? `<span class="pc j">2 = ${x.as.r}${x.as.s !== '?' ? x.as.s : ''}</span>` : `<span class="pc ${red(x.c.s) ? 'red' : ''}">${x.c.r}${x.c.s}</span>`).join('') : (anyAdd ? `<span class="lab">Paše na mizo</span>` : `<span class="lab">Ne gre skupaj</span>`) + cs.map((c) => `<span class="pc ${red(c.s) ? 'red' : ''}">${c.r}${c.s}</span>`).join('') + (anyAdd ? '<span class="tipx go">Klikni označeno kombinacijo</span>' : '');
    if (val3 && anyAdd) pv.innerHTML += '<span class="tipx go">ali klikni označeno kombinacijo na mizi</span>'; }
  else if (myTurn && v.phase === 'draw') { pv.className = 'prev on draw'; pv.innerHTML = '<span class="lab">Najprej vleci</span><span class="dh">Tapni kup ali odložene ↑</span>'; }
  else if (myTurn && v.phase === 'play' && !cs.length && v.me.opened && v.melds.length) { pv.className = 'prev on tip'; pv.innerHTML = '<span class="dh">Izberi eno ali več kart, potem klikni kombinacijo, kamor pašejo</span>'; }
  else pv.className = 'prev';
  const keep = v.turnsInRound < v.playersCount ? 2 : 1;
  const canLay = myTurn && v.phase === 'play' && val3 && v.me.hand.length - cs.length >= keep && !jEnd;
  pickAfter(pv, lp && lp.ops.length > 1 && !document.body.classList.contains('mob') ? lp : null);
  $('#bLay').disabled = !canLay; $('#bLay').title = jEnd ? 'Z dvojko ne moreš zaključiti' : myTurn && v.phase === 'play' && val3 && !canLay ? (keep === 2 ? 'V prvem krogu še ne moreš ven, obdrži vsaj 2 karti' : 'Eno karto obdrži, da jo na koncu vržeš') : '';
  const onlyJ = v.me.hand.every((c) => isJ(c)); const lastCardBlocked = v.me.hand.length === 1 && v.turnsInRound < v.playersCount;
  const canDis = myTurn && v.phase === 'play' && cs.length === 1 && (!isJ(cs[0]) || onlyJ) && !lastCardBlocked && !jEnd;
  $('#bDis').disabled = !canDis; $('#bDis').title = jEnd ? 'Z dvojko ne moreš zaključiti' : cs.length === 1 && isJ(cs[0]) && !onlyJ ? 'Jokerja ne smeš vreči' : lastCardBlocked && cs.length === 1 ? 'V prvem krogu še ne moreš ven' : '';
  { const js = !!(myTurn && v.phase === 'play' && v.me.canJSwap && !S.jsBusy); const b = $('#bJSwap'); if (js && b.hidden) { b.hidden = false; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } else if (!js) b.hidden = true; $('.hand-wrap').classList.toggle('js-on', js); }
  { const pk = myTurn && v.phase === 'play'; if (pk && !S.shinePlay) ['#bLay', '#bDis'].forEach((s) => { const b = $(s); b.classList.remove('shine'); void b.offsetWidth; b.classList.add('shine'); }); S.shinePlay = pk; }
  [['s1', myTurn && v.phase === 'draw' ? 'on' : myTurn ? 'done' : ''], ['s2', myTurn && v.phase === 'play' ? 'on' : ''], ['s3', myTurn && v.phase === 'play' && cs.length === 1 ? 'on' : '']].forEach(([id, c]) => ($('#' + id).className = 'step ' + c));
  // pavza, konec, dnevnik
  // kampanja: pavza je na voljo tudi tu (igraš sam proti botom); zapreš zavihek med pavzo = igra se konča
  if (v.campaign) { $('#bPause').hidden = false; $('#bResume').hidden = false; }
  $('#pause').classList.toggle('camp', !!v.campaign);
  $('#pause').hidden = !v.paused; $('#bPause').textContent = v.paused ? 'Nadaljuj' : 'Pavza';
  potUI(v, prev);
  if (v.status === 'finished') { renderAward(v); renderFinPot(v); }
  if (v.status !== 'finished') againStop(); $('#finNext').hidden = true; $('#finStars').innerHTML = ''; $('#finBack').textContent = v.campaign ? 'Na zemljevid' : 'Nazaj na sobe';
  if (v.status === 'finished' && v.campaign) { const a = v.me.award; const c = a && a.campaign; const lv = E.CAMPAIGN.levels[v.campaign - 1]; const w = v.players[v.winner];
    $('#finT').textContent = v.abandoned ? 'Igra se je zaprla' : c && c.won ? 'Nivo ' + v.campaign + ' premagan!' : 'Tokrat ni šlo';
    $('#finP').textContent = v.abandoned ? 'Dlje časa ni bilo nobene poteze, zato se je igra zaprla. Poskusi znova.' : c && c.won ? (lv.boss && c.stars ? (lv.boss === 'šefica' ? 'Šefica ' : 'Šef ') + esc(lv.bots[0][0]) + (lv.boss === 'šefica' ? ' je premagana!' : ' je premagan!') + ' Celo poglavje ' + chOf(lv.n).place + ' je tvoje.' : c.stars === 3 ? 'Popolno, vse tri zvezdice. Pravi gostilniški mojster!' : 'Bravo! Za več zvezdic zmagaj z večjo razliko.') : 'Tokrat zmaga ' + (w ? esc(w.name) : 'nasprotnik') + '. Nič hudega, naslednjič bo tvoja.';
    if (c) $('#finStars').innerHTML = '<span>' + [1, 2, 3].map((i) => `<i class="${i <= c.stars ? 'on' : ''}">★</i>`).join('') + '</span>' + (c.unlock ? '<p class="nt">Odklenjeno: ' + unlText(c.unlock) + '! Čaka te v trgovini.</p>' : '');
    const bossW = c && c.won && lv.boss; const nx = c && c.won && !lv.boss ? v.campaign + 1 : null; $('#finNext').hidden = v.abandoned || !!bossW; $('#finNext').textContent = nx ? 'Naslednji nivo: ' + E.CAMPAIGN.levels[nx - 1].title : 'Poskusi znova'; $('#finNext').dataset.lv = nx || v.campaign; $('#fin').hidden = false; }
  else if (v.status === 'finished' && v.daily) { const mine = v.players[v.me.seat]; const order = [...v.players].sort((a, b) => b.score - a.score); const pl = order.findIndex((p) => p.seat === v.me.seat) + 1; $('#finT').textContent = v.abandoned ? 'Izziv ni dokončan' : pl === 1 ? 'Izziv je tvoj!' : 'Izziv je končan'; $('#finP').textContent = v.abandoned ? 'Dlje časa ni bilo nobene poteze, zato se je igra zaprla. Jutri te čaka nov izziv.' : 'Tvoj rezultat: ' + mine.score + ' točk · ' + pl + '. mesto od ' + v.players.length + '. Lestvico dneva najdeš v glavnem meniju.'; $('#fin').hidden = false; }
  else if (v.status === 'finished') { const w = v.abandoned ? null : v.players[v.winner]; $('#finT').textContent = w ? (w.seat === v.me.seat ? 'Zmaga je tvoja!' : w.name + ' zmaga!') : 'Igra je končana'; $('#finP').textContent = w ? w.score + ' točk · ' + v.round + ' rund' : v.abandoned ? 'Soba se je zaprla, ker nihče več ne igra.' : 'Admin je končal igro.'; $('#fin').hidden = false; if (!v.abandoned) againStart(); }
  else $('#fin').hidden = true;
  finViz(v);
  // učinek in zvok, ko se igralec odpre (prvič položi karte v rundi): kratek, ob njegovem imenu
  if (v.status === 'playing') v.players.forEach((pl) => loadOsnd(lookOf(v, pl.seat).snd));
  let fxNow = false;
  if (prev && prev.round === v.round && v.status === 'playing') { const zm = seatMap();
    v.players.forEach((pl) => { const was = prev.players[pl.seat]; if (!was || was.opened || !pl.opened) return; const lk = lookOf(v, pl.seat); playOsnd(lk.snd); if (pl.seat === v.me.seat) { bCall('Zdaj si odprt', 'g'); bSparks(seatRect(pl.seat), 12); } else bCall(pl.name.replace(' (avtomatsko)', '') + ' se je odprl', 's'); const fxk = lk.fx; const zk = Object.keys(zm).find((k) => zm[k] === pl.seat); const avEl = zk && $(`.zone[data-z="${zk}"] .avw`); if (fxk && avEl && playFx(fxk, rectOf(avEl))) fxNow = true; }); }
  if (v.phase === 'roundEnd' && v.status === 'playing' && prev && prev.phase !== 'roundEnd' && prev.round === v.round && v.roundEnd) { const wn = v.roundEnd.winner; if (wn === v.me.seat) { const big = () => { bCall('Lepaaa, GG', 'g'); bSparks(seatRect(wn), 16); if (feel.on()) feel.finale(rectOf($('#disStack')), $$('.zone.z-me .meld .card')); }; const w = feel.on() ? (S.landAt || 0) - performance.now() : 0; if (w > 0) setTimeout(big, w); else big(); } else if (v.players[wn]) bCall(v.players[wn].name.replace(' (avtomatsko)', '') + ' je zaključil', 's'); fxNow = true; }
  if (v.phase === 'roundEnd' && v.status === 'playing') {
    // če se je nekdo odprl in šel ven v isti potezi, se najprej vidi učinek, šele potem dnevnik
    if (fxNow) { S.fxWait = true; setTimeout(() => { S.fxWait = false; const cv = S.view; if (cv && cv.phase === 'roundEnd' && cv.status === 'playing') showLog(true); }, feel.on() && v.roundEnd && v.roundEnd.winner === v.me.seat ? 1900 : 1500); }
    if (!S.fxWait) showLog(true); }
  else if (S.logAuto) { $('#log').hidden = true; S.logAuto = false; }
  if (prev && prev.round === v.round && v.status === 'playing' && v.phase !== 'roundEnd') v.players.forEach((pl) => { const was = prev.players[pl.seat]; if (pl.seat !== v.me.seat && was && was.handCount > 1 && pl.handCount === 1) bLast(pl.seat); });
  // mini dnevnik
  $('#miniLog').innerHTML = v.log.slice(-4).map((l) => `<div>${esc(l.m)}</div>`).join('');
  // obvestila ob spremembi poteze / runde
  if (prev && prev.turn !== v.turn && myTurn) { bCall('Tvoja poteza', 't', v.phase === 'draw' ? 'Najprej vleci' : ''); turnAlert(); }
  if (!myTurn) titleBack();
  if (v.round >= 1 && v.phase !== 'roundEnd' && S.dealtRound !== v.round) { S.dealtRound = v.round; if (v.campaign) setTimeout(() => campTell(v), 700); if (myTurn && v.phase === 'draw') { setTimeout(() => bCall('Začneš ti', 't', 'Najprej vleci'), T3D() ? 4300 : 1400); turnAlert(); } S.handOrder = sortHand(v.me.hand.map(parse), S.sort).map((c) => c.id); dealHide(); render(); if (T3D()) { top3(true, false); const tt = $('.game .table'); if (tt) tt.classList.add('dealing'); } setTimeout(() => dealAnim(), 250); return; }
  if (prev && prev.log.length && v.log.length && v.log[v.log.length - 1].m !== prev.log[prev.log.length - 1].m) { const last = v.log[v.log.length - 1].m; if (!last.startsWith(myName())) toast(last); }
}
/* miza B: veliki napisi čez mizo, iskrice, val ob pristanku karte (samo transform/opacity) */
const RMOT = matchMedia('(prefers-reduced-motion: reduce)').matches;
const feel = createFeel({ S, $, $$, rectOf, hit: gsHit, RMOT });
function tableRect() { const t = $('.game .table'); const r = t ? t.getBoundingClientRect() : null; return r && r.width > 50 ? r : { left: 0, top: 0, width: innerWidth, height: innerHeight * .7 }; }
function bCall(txt, kind, sub) { if (document.body.dataset.screen !== 'game') return; $$('.bcall').forEach((x) => x.remove()); const r = tableRect();
  const c = document.createElement('div'); c.className = 'bcall ' + kind; c.style.left = (r.left + r.width / 2) + 'px'; c.style.top = (r.top + r.height * .42) + 'px';
  const w = document.createElement('div'); w.className = 'w'; [...txt].forEach((ch, k) => { const s = document.createElement('span'); s.textContent = ch === ' ' ? ' ' : ch; w.appendChild(s); if (!RMOT) s.animate([{ transform: 'translateY(55%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, delay: k * 28, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }); });
  c.appendChild(w); const ln = document.createElement('div'); ln.className = 'ln'; c.appendChild(ln); if (!RMOT) ln.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 600, delay: 200, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
  if (sub) { const p = document.createElement('div'); p.className = 'sub'; p.textContent = sub; c.appendChild(p); }
  document.body.appendChild(c); c.animate([{ opacity: 1 }, { opacity: 1, offset: .75 }, { opacity: 0, transform: 'translate(-50%,-50%) translateY(-16px)' }], { duration: 1800, easing: 'ease-in', fill: 'forwards' }).finished.then(() => c.remove()); }
function bSparks(r, n) { if (RMOT || !r) return; const cx = r.x + r.w / 2, cy = r.y + r.h / 2; for (let k = 0; k < n; k++) { const s = document.createElement('i'); s.className = 'bspk'; s.style.left = cx + 'px'; s.style.top = cy + 'px'; document.body.appendChild(s); const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 90;
  s.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px),calc(-50% + ${Math.sin(a) * d}px)) scale(${.8 + Math.random()}) rotate(180deg)`, opacity: 0 }], { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => s.remove()); } }
function bRipple(r, delay = 0) { if (RMOT || !r) return; setTimeout(() => { const e = document.createElement('i'); e.className = 'brip'; e.style.left = (r.x + r.w / 2) + 'px'; e.style.top = (r.y + r.h / 2) + 'px'; document.body.appendChild(e);
  e.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: .7 }, { transform: 'translate(-50%,-50%) scale(1.6)', opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.then(() => e.remove()); }, delay); }
function bLast(seat) { const zm = seatMap(); const zk = Object.keys(zm).find((k) => zm[k] === seat); const z = zk && $(`.zone[data-z="${zk}"]`); if (!z) return; z.classList.remove('blast'); void z.offsetWidth; z.classList.add('blast'); setTimeout(() => z.classList.remove('blast'), 1600);
  if (!RMOT) { const v = document.createElement('i'); v.className = 'bvign'; document.body.appendChild(v); v.animate([{ opacity: 0 }, { opacity: .6 }, { opacity: 0 }], { duration: 1200 }).finished.then(() => v.remove()); } }
/* miza se prilagodi oknu: če polja igralcev ali kupa ne gredo v mizo, se karte na mizi pomanjšajo (samo namizje) */
/* telefon: ko prideš na vrsto, se seznam igralcev pomakne tako, da vidiš svoje položene karte */
function mobMe() { const v = S.view; const on = !!(v && v.turn === v.me.seat && v.phase !== 'roundEnd'); const key = on ? v.round + ':' + v.turnsInRound + ':' + v.me.hand.length : ''; const was = S.mobMeKey; S.mobMeKey = key; if (!on || was === key || !document.body.classList.contains('mob')) return;
  const zs = $('.zones'), me = $('.zone.z-me'); if (!zs || !me || zs.scrollHeight <= zs.clientHeight + 2) return; const a = zs.getBoundingClientRect(), b = me.getBoundingClientRect();
  if (b.bottom > a.bottom || b.top < a.top) zs.scrollTo({ top: zs.scrollTop + (b.bottom > a.bottom ? b.bottom - a.bottom + 8 : b.top - a.top - 8), behavior: RMOT ? 'auto' : 'smooth' }); }
// ---------- miza s pogledom igralca (3D): samo namizje, izklopi se v Nastavitvah ----------
const T3D = () => S.t3d && !document.body.classList.contains('mob');
function apply3d() { document.body.classList.toggle('t3d', !!S.t3d); if (window.__snw && window.__snw.on) window.__snw.col = {}; { const tt = $('.game .table'); if (tt) tt.classList.remove('top3', 'dealing', 'noanim'); const gg = $('.game'); if (gg && !S.t3d) gg.style.removeProperty('--pp'); } $$('.sz-3d [data-3d]').forEach((b) => b.classList.toggle('on', (b.dataset['3d'] === '1') === !!S.t3d)); const t = $('.game .table'); if (t && !T3D()) { ['--tw', '--th', '--tb'].forEach((k) => t.style.removeProperty(k)); $$('.zone', t).forEach((z) => z.style.removeProperty('--zf')); } if (S.view && document.body.dataset.screen === 'game') { render(); } }
// velikost mize: spodnji rob je tik nad roko, zgornji (oddaljeni) rob pusti prostor za imena nasprotnikov
function fit3d() { const t = $('.game .table'), g = $('.game'), me = $('.game .me'); if (!t || !g || !me) return; t.style.removeProperty('--tf');
  const gr = g.getBoundingClientRect(), mr = me.getBoundingClientRect(); if (!gr.width || !mr.height) return;
  const A = 54 * Math.PI / 180, cs = Math.cos(A), sn = Math.sin(A); const ac = $('.game .acts'), hw = $('.game .hand-wrap'); const rim = (() => { const m = /(\d+)px\s+(?:rgb|#)/.exec((getComputedStyle(t).boxShadow.match(/0px 0px 0px \d+px/g) || []).map((x) => x.split(' ')[3]).sort((p, q) => parseFloat(q) - parseFloat(p))[0] + ' rgb'); return m ? +m[1] : 20; })();
  // spodnji rob mize (z lesenim robom vred) ostane nad ploščo z gumbi in nad roko
  const lim = Math.min(ac ? ac.getBoundingClientRect().top : 1e9, hw ? hw.getBoundingClientRect().top : 1e9); const yb = Math.min(mr.top - gr.top + 34, lim - gr.top - rim - 26), topLim = 96, oy = -.06 * gr.height, want = Math.max(150, yb - topLim);
  const proj = (th, P) => yb - (oy + (yb - th * cs - oy) * P / (P + th * sn));
  const solve = (tw) => { const P = Math.max(1300, tw * 1.15); let lo = 240, hi = tw * .5; if (proj(hi, P) <= want) return [hi, P]; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (proj(m, P) < want) lo = m; else hi = m; } return [lo, P]; };
  let tw = Math.max(700, Math.min(2100, gr.width - 150)); let [th, P] = solve(tw); if (th < tw * .36) { tw = Math.max(700, th / .36); [th, P] = solve(tw); }
  tw = Math.round(tw); th = Math.round(th); g.style.setProperty('--pp', Math.round(P) + 'px');
  t.style.setProperty('--tw', tw + 'px'); t.style.setProperty('--th', th + 'px'); t.style.setProperty('--tb', Math.round(gr.height - yb) + 'px'); t.style.setProperty('--tsc0', Math.min(1, (yb - 70) / th).toFixed(3));
  t.style.setProperty('--bs', Math.max(.9, Math.min(1.5, tw / 1250)).toFixed(2)); t.style.setProperty('--ps', Math.max(.6, Math.min(1.4, th / 520)).toFixed(2));
  // kombinacije ob straneh ležijo obrnjene k meni, zato ima njihov ovoj zamenjani stranici
  const mz = S.size.meld / 100; $$('.zone.z-left .mh,.zone.z-right .mh', t).forEach((w) => { const m = w.firstElementChild; w.style.width = Math.ceil(m.offsetHeight * mz) + 'px'; w.style.height = Math.ceil(m.offsetWidth * mz) + 'px'; });
  // kombinacije vsakega igralca se pomanjšajo, če ne gredo v njegovo polje (na velikem zaslonu so večje)
  $$('.zone:not([hidden])', t).forEach((z) => { const zm = z.querySelector('.zm'); if (!zm) return; const room = z.clientHeight - (parseFloat(getComputedStyle(z).paddingBottom) || 0); let f = Math.max(1, Math.min(1.5, tw / 1250));
    for (let k = 0; k < 24; k++) { z.style.setProperty('--zf', f.toFixed(2)); if (zm.offsetHeight * f <= room + 1 && zm.scrollWidth <= zm.clientWidth + 1) break; f -= .07; if (f < .42) { z.style.setProperty('--zf', '.42'); break; } } }); }
// začetek runde: miza od zgoraj, karte se razdelijo, potem se kamera spusti za igralčev hrbet
function top3(on, anim) { const t = $('.game .table'); if (!t) return; t.classList.toggle('noanim', !anim); t.classList.toggle('top3', !!on); if (!anim) { void t.offsetWidth; requestAnimationFrame(() => t.classList.remove('noanim')); } }
function fitTable() { const t = $('.game .table'); if (!t) return; if (document.body.classList.contains('mob')) { t.style.removeProperty('--tf'); return; }
  if (T3D()) return fit3d();
  const over = () => { const tr = t.getBoundingClientRect(); const lim = tr.bottom - (parseFloat(getComputedStyle(t).paddingBottom) || 0) + 1; let mx = 0; $$('.zone:not([hidden]) > *, .zone:not([hidden]) .meld, .center .pile', t).forEach((e) => { const b = e.getBoundingClientRect().bottom; if (b > mx) mx = b; }); return mx - lim; };
  // začne pri trenutni velikosti: najprej poskusi malo večje (če je prostor), potem po potrebi manjše; vse v istem okvirju, brez utripanja
  const set = (x) => t.style.setProperty('--tf', x.toFixed(2)); let f = parseFloat(t.style.getPropertyValue('--tf')) || 1;
  while (f < 1) { const up = Math.min(1, f + .06); set(up); if (over() > 0) { set(f); break; } f = up; }
  for (let k = 0; k < 10 && over() > 0 && f > .5; k++) { f = Math.max(.5, f - .06); set(f); } }
/* luč na mizi sledi igralcu, ki je na potezi (samo namizje) */
function bSpot() { const sp = $('#bSpot'); if (!sp) return; const v = S.view; const z = v && v.status === 'playing' && v.phase !== 'roundEnd' && !document.body.classList.contains('mob') ? $('.table .zone.turn') : null; const zh = z && z.querySelector('.zh'); const tb = $('.game .table');
  if (!zh || !tb) { sp.classList.remove('on'); S.spotSeat = null; return; }
  if (T3D()) { const P = { me: [50, 84], left: [11, 46], top: [50, 12], right: [89, 46] }[z.dataset.z] || [50, 50]; sp.style.setProperty('--sx', P[0] + '%'); sp.style.setProperty('--sy', P[1] + '%'); sp.classList.add('on'); S.spotSeat = v.turn; return; }
  const a = tb.getBoundingClientRect(), r = zh.getBoundingClientRect(), zr = z.getBoundingClientRect(); if (!a.width || !r.width) return;
  const x = Math.round(r.left + r.width / 2 - a.left), y = Math.round(Math.min(r.top + r.height / 2 + 46, zr.bottom) - a.top);
  const first = !sp.classList.contains('on'); sp.classList.toggle('snap', first); sp.style.transform = `translate(${x}px,${y}px)`; if (first) void sp.offsetWidth; sp.classList.add('on'); S.spotSeat = v.turn; }
function seatRect(seat) { const zm = seatMap(); const zk = Object.keys(zm).find((k) => zm[k] === seat); const av = zk && $(`.zone[data-z="${zk}"] .avw`); return av ? rectOf(av) : null; }
function banner(t) { const b = document.createElement('div'); b.className = 'turn-banner'; b.textContent = t; document.body.appendChild(b); setTimeout(() => b.remove(), 1700); }

/* ================= akcije ================= */
async function doDraw(from) { const v = S.view; if (!v || v.turn !== v.me.seat) return toast('Še nisi na vrsti'); if (v.phase !== 'draw') return toast('Vlečeš lahko samo enkrat na potezo'); if (S.busy) return;
  const src = from === 'deck' ? $('#pDeck .stack') : $('#disStack'); const srcR = rectOf(src); const before = new Set(v.me.hand);
  const hs = $$('#hand .card'); const last = hs[hs.length - 1]; const lr = last ? rectOf(last) : rectOf($('#hand')); const dest = { x: lr.x + (last ? lr.w - 18 : 0), y: lr.y, w: srcR.w, h: srcR.h };
  const ghost = from === 'deck' ? backEl(myBack()) : (v.discard[0] ? cardEl(v.discard[0]) : backEl());
  const fl = feel.on() && from !== 'all'; let nid = null, dead = false; if (fl) S.hideNew = before;
  const anim = from === 'all' ? Promise.resolve() : fl ? feel.fly(ghost, srcR, () => (nid && feel.slot(nid)) || dest, { dur: 360, arc: 46, rot: -7, ready: () => !!nid, dead: () => dead, face: from === 'deck' ? () => cardEl(nid) : null, snd: ['card-place-2', .5] }) : fly(ghost, srcR, dest, { dur: 380, rot: -10 }); gsnd(from === 'deck' ? 'draw' : 'take');
  // v130: vlečenje s kupa gre neposredno v bazo (romi_draw_deck), brez vmesne funkcije, ker je ta pot nekajkrat hitrejša in skoraj brez počasnih klicev.
  // Baza obdela samo običajen primer; za vse ostalo (prazen kup, pavza, potekel čas) vrne ok=false in vlečenje gre po stari poti.
  let r = null; const fd = from !== 'deck' || !S.room ? null : MOCK ? window.__fastDraw : (sb ? (rid) => sb.rpc('romi_draw_deck', { p_room: rid }) : null);
  if (fd) { S.busy = true; document.body.classList.add('wait'); const t0 = performance.now(); let okf = 0;
    try { const { data, error } = await fd(S.room.id);
      if (!error && data && data.ok) { okf = 1; S.applied = ++S.seq;
        if (S.view === v) { const v2 = JSON.parse(JSON.stringify(v)); v2.me.hand.push(data.card); v2.phase = 'play'; v2.deckCount = data.deck; v2.players[v2.me.seat].handCount++; v2.now = Date.now() - S.offset; applyView(v2); r = { view: v2 }; S.busy = false; setTimeout(() => call({ action: 'view' }, { quiet: true }), 250); }
        else { S.busy = false; r = (await call({ action: 'view' }, { quiet: true })) || {}; } } }
    catch (e) { console.warn('hitro vlečenje', e); }
    finally { S.busy = false; document.body.classList.remove('wait'); NETLOG.push(['draw_fast', Math.round(performance.now() - t0), okf, Date.now()]); if (NETLOG.length > 300) NETLOG.shift(); } }
  if (!r) r = await call({ action: 'draw', from });
  if (fl) { nid = r && S.view.me.hand.find((x) => !before.has(x)); if (!nid) dead = true; await anim; if (S.hideNew === before) S.hideNew = null; const e = nid && $(`#hand .card[data-id="${CSS.escape(nid)}"]`); $$('#hand .card').forEach((x) => { if (!before.has(x.dataset.id)) x.style.visibility = ''; });
    if (e) { feel.landed(nid); ziveMize.forEach((m) => m.draw()); if (from === 'deck' && isJ(nid)) { bCall('Joker', 'j'); bSparks(rectOf(e), 10); wlGlow(); ziveMize.forEach((m) => m.joker()); } } return; }
  if (!r) return;
  await anim;
  ziveMize.forEach((m) => m.draw());
  $$('#hand .card').forEach((e) => { if (!before.has(e.dataset.id)) { e.animate([{ transform: 'translateY(-10px)', opacity: .6 }, { transform: 'none', opacity: 1 }], { duration: 220 }); if (from === 'deck' && E.isJ && E.isJ(e.dataset.id)) { bCall('Joker', 'j'); bSparks(rectOf(e), 10); wlGlow(); ziveMize.forEach((m) => m.joker()); } } }); }
/* mešanje kupa: hrbti kart se razdelijo na dva kupčka in se prepletejo nazaj */
function shuffleFx(delay = 0) { const st = $('#pDeck .stack'); if (!st) return Promise.resolve(); const r = rectOf(st); if (RMOT) return new Promise((ok) => setTimeout(ok, delay + 300));
  return new Promise((ok) => setTimeout(() => { const box = document.createElement('div'); box.className = 'shuf-fx'; box.style.cssText = `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;z-index:80;pointer-events:none`;
    const n = 8; const cs = []; for (let i = 0; i < n; i++) { const c = backEl(); c.style.cssText = `position:absolute;inset:0;width:100%;height:100%;margin:0`; box.appendChild(c); cs.push(c); }
    document.body.appendChild(box); gsnd('deal'); st.classList.add('shuffling');
    const anims = cs.map((c, i) => { const side = i % 2 ? 1 : -1; const k = Math.floor(i / 2); return c.animate([
      { transform: 'translate(0,0) rotate(0)' }, { transform: `translate(${side * r.w * .62}px,${-6 - k * 2}px) rotate(${side * 9}deg)`, offset: .3 },
      { transform: `translate(${side * r.w * .62}px,${-6 - k * 2}px) rotate(${side * 9}deg)`, offset: .45 }, { transform: `translate(${side * r.w * .08}px,${-k * 3}px) rotate(${side * 2}deg)`, offset: .75 }, { transform: 'translate(0,0) rotate(0)' }],
      { duration: 760, delay: (i % 2 ? 30 : 0) + Math.floor(i / 2) * 45, easing: 'cubic-bezier(.45,.05,.3,1)', fill: 'both' }); });
    Promise.all(anims.map((x) => x.finished)).then(() => { box.remove(); st.classList.remove('shuffling'); ok(); });
  }, delay)); }
async function doJSwap() { const v = S.view; if (!v || !v.me.canJSwap || S.jsBusy) return; S.jsBusy = true;
  const sel = selCards(); const jid = sel.length === 1 && isJ(sel[0]) ? sel[0].id : v.me.hand.find((c) => isJ(c));
  const el = $(`#hand .card[data-id="${CSS.escape(jid)}"]`); const from = el ? rectOf(el) : null; const deck = rectOf($('#pDeck .stack')); const before = new Set(v.me.hand.filter((x) => x !== jid)); S.jsBefore = before;
  v.me.hand = v.me.hand.filter((x) => x !== jid); v.me.canJSwap = false; S.sel.clear(); S.order = []; render();
  const go = from ? fly(cardEl(jid), from, deck, { dur: 460, rot: 14 }) : Promise.resolve(); gsnd('discard', 300);
  const req = call({ action: 'swapJ', id: jid });
  await go; await shuffleFx(0); const r = await req; if (!r) { S.jsBusy = false; S.jsBefore = null; render(); return; }
  const fresh = $$('#hand .card').find((e) => !before.has(e.dataset.id));
  if (fresh) { const to = rectOf(fresh); fresh.style.visibility = 'hidden'; gsnd('draw'); await fly(backEl(myBack()), deck, to, { dur: 420, rot: -10 }); fresh.style.visibility = ''; fresh.animate([{ transform: 'rotateY(90deg) translateY(-8px)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
    if (isJ(fresh.dataset.id)) { bCall('Joker', 'j'); bSparks(rectOf(fresh), 10); } }
  S.jsBusy = false; S.jsBefore = null; render(); }
$('#bJSwap').onclick = (e) => { e.stopPropagation(); doJSwap(); };
const jLeftH = (used) => { const rest = S.view.me.hand.filter((x) => !used.includes(x)); return rest.length === 1 && isJ(rest[0]); };
/* od kod karta poleti: z mesta v roki ali od tam, kjer si jo spustil med vlečenjem */
function handFrom(id) { if (S.dropFrom && S.dropFrom.id === id) return S.dropFrom.r; const el = $(`#hand .card[data-id="${CSS.escape(id)}"]`); return el ? rectOf(el) : null; }
/* karte sedejo na kombinacijo ena za drugo, vsaka s svojim zvokom (malo višji ton pri vsaki naslednji) */
function landMeld(mi, ids, froms, end) { const q = (id) => $(`.meld[data-mi="${mi}"] .card[data-id="${CSS.escape(id)}"]`); const L = ids.filter((id) => froms[id] && q(id)); if (!L.length) return end && end(); let left = L.length;
  S.animUntil = Math.max(S.animUntil || 0, Date.now() + 270 + 85 * L.length);
  L.forEach((id, i) => { S.flying.add(id); q(id).style.visibility = 'hidden'; const x = S.view.melds[mi].cards.find((y) => y.c === id);
    feel.fly(cardEl(id, '', x && x.as), froms[id], () => { const e = q(id); return e ? rectOf(e) : null; }, { dur: 270, delay: i * 85, arc: 34, rot: -6, z: 80 + i, snd: ['card-place-4', .75, 1 + Math.min(i, 6) * .07] }).then(() => { S.flying.delete(id); const e = q(id); if (e) { e.style.visibility = ''; feel.punch(e); feel.ring(rectOf(e)); } if (!--left && end) end(); }); }); }
async function doLay() { const cs = selCards(); const lp = layPick(cs); if (!lp.op) return toast('Te karte ne gredo skupaj', 'bad'); if (jLeftH(cs.map((c) => c.id))) return toast('Z dvojko ne moreš zaključiti. Obdrži karto, ki jo lahko vržeš', 'bad');
  const v = S.view; const ids = cs.map((c) => c.id); const wasOpen = !!v.me.opened;
  const froms = {}; cs.forEach((c) => { froms[c.id] = handFrom(c.id); });
  // lokalno takoj (enako kot strežnik), animacija steče brez čakanja
  v.melds.push({ owner: v.me.seat, cards: lp.op.arr.map((x) => ({ c: x.c.id, by: v.me.seat, as: x.as })) }); v.me.hand = v.me.hand.filter((id) => !ids.includes(id)); v.me.opened = true; S.sel.clear(); S.order = []; render();
  const meld = $(`.meld[data-mi="${v.melds.length - 1}"]`);
  if (feel.on()) { const pts = optPts(lp.op), mi = v.melds.length - 1; landMeld(mi, lp.op.arr.map((x) => x.c.id), froms, () => { feel.hop($$(`.meld[data-mi="${mi}"] .card`)); const m = $(`.meld[data-mi="${mi}"]`); if (m) feel.points(rectOf(m), pts); }); }
  else if (meld) $$('.card', meld).forEach((e, i) => { const f = froms[e.dataset.id]; if (!f) return; e.style.visibility = 'hidden'; fly(e, f, rectOf(e), { delay: i * 50, dur: 380, rot: -6 }).then(() => { e.style.visibility = ''; e.animate([{ transform: 'scale(1.1)' }, { transform: 'none' }], { duration: 200 }); }); });
  if (!feel.on() && !(wasOpen === false && OSND.includes(lookOf(v, v.me.seat).snd))) gsnd('lay', 330); play(lp.ops.length > 1 ? { action: 'lay', ids, pick: lp.op.key } : { action: 'lay', ids }); }
async function doAdd(mi, side) { const cs = selCards(); if (cs.length !== 1) return toast('Za dodajanje izberi eno karto'); if (!S.view.me.opened) return toast('Najprej se odpri: položi svojo kombinacijo', 'bad');
  const v = S.view; const card = cs[0]; const m = v.melds[mi]; if (!m) return;
  const f = handFrom(card.id);
  const opt = addOptions(meldObj(m), card); if (!opt) return toast('Ta karta ne paše sem', 'bad'); if (opt.swap === undefined && jLeftH([card.id])) return toast('Z dvojko ne moreš zaključiti. Obdrži karto, ki jo lahko vržeš', 'bad');
  let joker = null;
  if (opt.swap !== undefined) { const old = m.cards[opt.swap]; joker = old.c; m.cards[opt.swap] = { c: card.id, by: old.by, as: null }; v.me.hand = v.me.hand.filter((x) => x !== card.id); v.me.hand.push(joker); }
  else { const arr = side === 'lo' && opt.lo ? opt.lo.arr : side === 'hi' && opt.hi ? opt.hi.arr : opt.auto; m.cards = arr.map((x) => { const o = m.cards.find((y) => y.c === x.c.id); return { c: x.c.id, by: o ? o.by : v.me.seat, as: x.as }; }); v.me.hand = v.me.hand.filter((x) => x !== card.id); }
  S.sel.clear(); S.order = []; render();
  const t = $(`.meld[data-mi="${mi}"] .card[data-id="${CSS.escape(card.id)}"]`);
  if (feel.on() && t && f) landMeld(mi, [card.id], { [card.id]: f });
  else if (t && f) { t.style.visibility = 'hidden'; fly(t, f, rectOf(t), { dur: 380, rot: -6 }).then(() => { t.style.visibility = ''; t.closest('.meld').animate([{ boxShadow: '0 0 0 0 rgba(70,190,197,.6)' }, { boxShadow: '0 0 0 14px rgba(70,190,197,0)' }], { duration: 500 }); }); }
  if (joker && t) { const jn = $(`#hand .card[data-id="${CSS.escape(joker)}"]`); if (jn) { jn.style.visibility = 'hidden'; fly(jn, rectOf(t), rectOf(jn), { dur: 420, delay: 150, rot: 8 }).then(() => (jn.style.visibility = '')); toast('Zamenjal si jokerja, dvojka je v tvoji roki', 'ok'); } }
  if (!feel.on()) gsnd('add', 330); play({ action: 'add', meld: mi, id: card.id, side }); }
async function doAddMany(mi) { const cs = selCards(); const v = S.view; const m = v.melds[mi]; if (!m || cs.length < 2) return; if (!v.me.opened) return toast('Najprej se odpri: položi svojo kombinacijo', 'bad');
  const keep = v.turnsInRound < v.playersCount ? 2 : 1; if (v.me.hand.length - cs.length < keep) return toast(keep === 2 ? 'V prvem krogu še ne moreš ven, obdrži vsaj 2 karti' : 'Eno karto obdrži, da jo na koncu vržeš', 'bad');
  const plan = addPlan(meldObj(m), cs); if (!plan) return toast('Te karte ne pašejo sem', 'bad'); if (jLeftH(cs.map((c) => c.id))) return toast('Z dvojko ne moreš zaključiti. Obdrži karto, ki jo lahko vržeš', 'bad');
  const ids = cs.map((c) => c.id); const from = {}; ids.forEach((id) => { from[id] = handFrom(id); });
  m.cards = plan.map((x) => { const o = m.cards.find((y) => y.c === x.c.id); return { c: x.c.id, by: o ? o.by : v.me.seat, as: x.as }; }); v.me.hand = v.me.hand.filter((x) => !ids.includes(x));
  S.sel.clear(); S.order = []; render();
  if (feel.on()) landMeld(mi, m.cards.map((x) => x.c).filter((x) => ids.includes(x)), from, () => feel.hop($$(`.meld[data-mi="${mi}"] .card`)));
  else ids.forEach((id, k) => { const t = $(`.meld[data-mi="${mi}"] .card[data-id="${CSS.escape(id)}"]`); const f = from[id]; if (!t || !f) return; t.style.visibility = 'hidden'; fly(t, f, rectOf(t), { dur: 380, delay: k * 70, rot: -6 }).then(() => { t.style.visibility = ''; if (k === ids.length - 1) t.closest('.meld').animate([{ boxShadow: '0 0 0 0 rgba(70,190,197,.6)' }, { boxShadow: '0 0 0 14px rgba(70,190,197,0)' }], { duration: 500 }); }); });
  if (!feel.on()) ids.forEach((_, k) => gsnd('add', 330 + k * 85)); play({ action: 'add', meld: mi, ids }); }
async function doDiscard() { const cs = selCards(); if (cs.length !== 1) return toast('Izberi eno karto, ki jo vržeš');
  const v = S.view; const card = cs[0]; if (isJ(card) && v.me.hand.length === 1) return toast('Z dvojko ne moreš zaključiti. Obdrži karto, ki jo lahko vržeš', 'bad');
  const from = handFrom(card.id); const to = rectOf($('#disStack')); const fl = feel.on() && !!from, out = v.me.hand.length === 1; if (fl) S.disHold = card.id;
  v.me.hand = v.me.hand.filter((x) => x !== card.id); v.disUnder = (v.discard || [])[0] || null; v.discard = [card.id]; v.discardCount++; v.phase = 'done'; S.sel.clear(); S.order = []; render();
  if (fl) { const dur = out ? 400 : 300; S.landAt = performance.now() + dur; const top = () => { const e = $('#disStack').lastElementChild; return e && e.dataset.id === card.id ? e : null; };
    feel.fly(cardEl(card), from, () => { const e = top(); return e ? rectOf(e) : null; }, { dur, arc: out ? 90 : 44, rot: out ? 20 : 12, snd: ['card-place-1', out ? 1 : .85] }).then(() => { if (S.disHold === card.id) S.disHold = null; const e = top(); if (e) { e.style.visibility = ''; feel.punch($('#disStack'), out ? .84 : .91); feel.ring(rectOf(e)); } }); play({ action: 'discard', id: card.id }); return; }
  if (from) fly(cardEl(card), from, { x: to.x + 6, y: to.y - 6, w: from.w, h: from.h }, { rot: 12, dur: 360 }); gsnd('discard', 250); bRipple(to, 330);
  play({ action: 'discard', id: card.id }); }
$('#pDeck').onclick = () => doDraw('deck'); $('#disStack').onclick = () => doDraw('top'); $('#bAll').onclick = () => doDraw('all');
$$('#pDis .split button').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); doDraw(b.dataset.from); }));
$('#bLay').onclick = doLay; $('#bDis').onclick = doDiscard;
/* razvrščanje: gumb odpre izbiro načina in stikalo za samodejno razvrščanje; R razvrsti enkrat po izbranem načinu */
const SORT_KEY = 'romi-sort'; const SORT_NAME = { rank: 'po vrednosti', suit: 'po barvi', group: 'kar paše skupaj' };
try { const o = JSON.parse(localStorage.getItem(SORT_KEY) || 'null'); if (o && SORT_NAME[o.mode]) { S.sort = o.mode; S.sortAuto = !!o.auto; } } catch (_) {}
function sortSave() { try { localStorage.setItem(SORT_KEY, JSON.stringify({ mode: S.sort, auto: !!S.sortAuto })); } catch (_) {} sortUI(); }
function sortUI() { const b = $('#bSort'); if (!b) return; b.classList.toggle('auto', !!S.sortAuto); b.setAttribute('aria-expanded', !$('#sortPop').hidden); const sv = b.querySelector('.sv'); if (sv) sv.textContent = S.sortAuto ? 'samodejno' : '';
  $$('#sortPop [data-sm]').forEach((x) => x.classList.toggle('on', x.dataset.sm === S.sort)); const sw = $('#spAuto'); sw.classList.toggle('on', !!S.sortAuto); sw.setAttribute('aria-checked', !!S.sortAuto); }
function sortPop(open) { const p = $('#sortPop'); p.hidden = open === undefined ? !p.hidden : !open; sortUI(); }
$('#bSort').onclick = (e) => { e.stopPropagation(); sortPop(); };
$$('#sortPop [data-sm]').forEach((x) => (x.onclick = (e) => { e.stopPropagation(); S.sort = x.dataset.sm; S.sortKey = ''; applySort(S.sort); sortSave(); toast('Razvrščeno ' + SORT_NAME[S.sort]); }));
$('#spAuto').onclick = (e) => { e.stopPropagation(); S.sortAuto = !S.sortAuto; S.sortKey = ''; if (S.sortAuto) applySort(S.sort); sortSave(); toast(S.sortAuto ? 'Karte se razvrščajo samodejno, ' + SORT_NAME[S.sort] : 'Samodejno razvrščanje izklopljeno'); };
$('#sortPop').onclick = (e) => e.stopPropagation();
document.addEventListener('click', () => { const p = $('#sortPop'); if (p && !p.hidden) sortPop(false); });
sortUI();
addEventListener('pagehide', () => { const v = S.view; if (!MOCK && v && v.campaign && v.paused && v.status === 'playing' && document.body.dataset.screen === 'game') beacon({ action: 'quit', room_id: S.room && S.room.id }); });
$('#bPause').onclick = () => call({ action: S.view?.paused ? 'resume' : 'pause' }); $('#bResume').onclick = () => call({ action: 'resume' });
$('#bEnd').onclick = () => { const v = S.view; const held = v && v.pot > 0 && !v.potWin && !v.potBack; if (confirm('Boš res končal igro za vse?' + (held ? ' Vložki se vrnejo vsem, ki so še za mizo.' : ''))) call({ action: 'end' }); };
$('#bLog').onclick = () => showLog(false);
$('#bQuit').onclick = async () => { const v0 = S.view; const held = v0 && v0.pot > 0 && !v0.potWin && !v0.potBack; if (!confirm('Res greš? Namesto tebe do konca igra računalnik, točke pa ne štejejo na lestvico.' + (held ? ' Tvoj vložek ' + (v0.stakes && v0.me ? v0.stakes[v0.me.seat] ?? v0.stake : v0.stake) + ' cekinov ostane v kasi.' : ''))) return; const r = await call({ action: 'quit' }); if (!r) return; clearInterval(timerIv); clearInterval(pollIv); unsubscribeRoom(); S.room = null; S.view = null; $('#fin').hidden = true; $('#log').hidden = true; toast('Nasvidenje! Igra gre naprej brez tebe.'); enterLobby(); };
$('#logClose').onclick = () => { $('#log').hidden = true; };
/* še ena igra: prvi, ki klikne, odpre novo sobo z istimi nastavitvami, ostali iz iste igre se ji pridružijo */
let AG = null;
function againStop() { if (AG) clearInterval(AG.iv); AG = null; $('#finAgain').hidden = true; $('#finBack').classList.add('pri'); }
function againStart() {
  const r = S.room; if (!r || r.private || (AG && AG.id === r.id)) return; againStop();
  AG = { id: r.id, at: r.created_at, name: r.name, turn_time: r.turn_time, stake: r.stake || 0, ids: S.players.filter((p) => !p.is_bot).map((p) => p.user_id), next: null };
  const b = $('#finAgain'); b.hidden = false; b.disabled = false; b.textContent = 'Še ena igra'; $('#finBack').classList.remove('pri');
  AG.iv = setInterval(againLook, 3000); againLook();
}
async function againFind(g) {
  if (MOCK || !g.ids.length) return null;
  const { data, error } = await sb.from('romi_rooms').select('*').eq('private', false).eq('status', 'waiting').in('admin', g.ids).gt('created_at', g.at).neq('id', g.id).order('created_at').limit(1);
  if (error) throw error; return (data && data[0]) || null;
}
async function againLook() { const g = AG; if (!g || g.busy || document.hidden) return; try { const n = await againFind(g); if (AG !== g || g.busy) return; g.next = n; const p = n && S.view && g.ids.includes(n.admin) ? (S.players.find((x) => x.user_id === n.admin) || {}).name : ''; $('#finAgain').textContent = n ? 'Še ena igra' + (p ? ' (čaka ' + p + ')' : '') : 'Še ena igra'; } catch (_) { /* poskusi spet čez 3 s */ } }
$('#finAgain').onclick = async () => {
  const g = AG; if (!g || g.busy) return; g.busy = true; const b = $('#finAgain'); b.disabled = true;
  const go = async (r) => { againStop(); $('#fin').hidden = true; clearInterval(timerIv); clearInterval(pollIv); unsubscribeRoom(); S.view = null; S.stakeInfo = null; stkKey = ''; await enterRoom(r); };
  try {
    const n = await againFind(g); if (n) { const res = await call({ action: 'join', room_id: n.id }); if (res) return await go(res.room || n); return; }
    const res = await call({ action: 'create', name: g.name, turn_time: g.turn_time, stake: g.stake }); if (!res || !res.room) return;
    // če sta dva kliknila hkrati, velja starejša soba
    const first = await againFind(g).catch(() => null);
    if (first && first.id !== res.room.id && first.admin !== S.user.id) { await call({ action: 'leave', room_id: res.room.id }); const j = await call({ action: 'join', room_id: first.id }); if (j) return await go(j.room || first); return enterLobby(); }
    await go(res.room);
  } catch (e) { toast(e.message || 'Nove igre ni bilo mogoče odpreti', 'bad'); } finally { g.busy = false; b.disabled = false; }
};
$('#finBack').onclick = () => { againStop(); const camp = S.view && S.view.campaign; { const aw = S.view && S.view.me && S.view.me.award; if (camp && aw && aw.campaign && aw.campaign.won) CAMP.just = camp; } $('#fin').hidden = true; clearInterval(timerIv); clearInterval(pollIv); unsubscribeRoom(); S.room = null; S.view = null; if (camp) { loadWallet(); openCampaign(); } else enterLobby(); };
$('#finNext').onclick = () => { const n = +$('#finNext').dataset.lv; $('#fin').hidden = true; clearInterval(timerIv); clearInterval(pollIv); unsubscribeRoom(); S.room = null; S.view = null; S.campSel = n; loadWallet(); startCampaign(n); };
document.addEventListener('keydown', (e) => { if (document.body.dataset.screen !== 'game' || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || $('#fbDr').classList.contains('on')) return; if (e.key === 'r' || e.key === 'R') { S.sortKey = ''; applySort(S.sort); } if (e.key === 'Enter' && !$('#bLay').disabled) doLay(); if ((e.key === 'd' || e.key === 'D') && !$('#bDis').disabled) doDiscard(); if (e.key === 'Escape') { sortPop(false); S.sel.clear(); S.order = []; render(); } });

/* ================= dnevnik ================= */
function showLog(auto) {
  const v = S.view; if (!v) return; const o = $('#log'); S.logAuto = auto;
  const sig = [v.phase, v.round, v.rounds.length, v.players.map((p) => p.ready ? 1 : 0).join(''), v.status].join('|');
  if (!o.hidden && S.logSig === sig) return; S.logSig = sig; o.hidden = false;
  const re = v.roundEnd; const f = (n) => `<span class="${n > 0 ? 'pos' : n < 0 ? 'neg' : ''}">${n > 0 ? '+' : ''}${n}</span>`;
  $('#logSub').textContent = re && v.phase === 'roundEnd' ? 'Runda ' + re.round + ' · konec' : 'Dnevnik · runda ' + v.round;
  $('#logT').textContent = re && v.phase === 'roundEnd' ? (re.winner === v.me.seat ? 'Runda je tvoja!' : v.players[re.winner].name.replace(' (avtomatsko)', '') + ' gre ven') : 'Točke do zdaj';
  const all = v.rounds; const tot = v.players.map((p) => p.score); const lead = Math.max(...tot);
  $('#pts').innerHTML = `<thead><tr><th>Runda</th>${v.players.map((p) => `<th class="num"><i class="dot" style="background:${COLORS[p.seat]}"></i>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${all.length ? all.map((r, i) => `<tr class="${i === all.length - 1 && v.phase === 'roundEnd' ? 'cur' : ''}"><td>${i + 1}</td>${r.map((n) => `<td class="num">${f(n)}</td>`).join('')}</tr>`).join('') : '<tr><td colspan="5" class="small-note">Prva runda še teče.</td></tr>'}</tbody><tfoot><tr><td>Skupaj <small>/ ${v.goal}</small></td>${tot.map((n) => `<td class="num ${n === lead && all.length ? 'lead' : ''}">${n}</td>`).join('')}</tr></tfoot>`;
  const mini = (cs) => cs.length ? cs.map((c) => cardEl(c, 'xs').outerHTML).join('') : '<em>nič</em>';
  const grpPts = (cs) => cs.reduce((s, x) => s + E.tableVal({ c: parse(x.c), as: x.as }), 0);
  const gcards = (cs) => `<div class="cs">${cs.map((x) => cardEl(x.c, 'xs', x.as).outerHTML).join('')}</div>`;
  const kk = (n) => (n === 1 ? 'karta' : n === 2 ? 'karti' : n < 5 ? 'karte' : 'kart');
  if (re && re.rows.every((r) => r.melds)) $('#cards').innerHTML = re.rows.map((r) => { const p = v.players[r.seat]; const out = re.winner === r.seat; const tot = r.table - r.hand; const nm = (s) => { const n = v.players[s].name.replace(' (avtomatsko)', ''); return n.endsWith('a') ? n.slice(0, -1) + 'i' : n + 'u'; };
    return `<div class="rr ${out ? 'rout' : ''}"><div class="rr-h">${avHTML(p.name, COLORS[r.seat], lookOf(v, r.seat).frame, 'rr' + r.seat)}<b>${esc(p.name.replace(' (avtomatsko)', ''))}${r.seat === v.me.seat ? ' <small>(ti)</small>' : ''}</b>${out ? '<span class="rr-out">ven</span>' : ''}
      <div class="rr-sum"><div class="pos"><small>miza</small><b>+${r.table}</b></div><div class="${r.hand ? 'neg' : ''}"><small>roka</small><b>${r.hand ? '-' + r.hand : '0'}</b></div><div class="rr-tot ${tot >= 0 ? 'pos' : 'neg'}"><small>runda</small><b>${tot >= 0 ? '+' : ''}${tot}</b></div></div></div>
      <div class="rr-b"><div><div class="rr-l">Na mizi</div><div class="rr-ms">${r.melds.map((m) => `<div class="rg"><div class="rg-t">${esc(m.t)}<em>+${grpPts(m.cards)}</em></div>${gcards(m.cards)}</div>`).join('')}${r.give.map((g) => `<div class="rg give"><div class="rg-t">Dodal<em>+${grpPts(g.cards)}</em></div>${gcards(g.cards)}<div class="rg-to">k ${esc(nm(g.to))}</div></div>`).join('')}${!r.melds.length && !r.give.length ? '<em class="rr-none">nič položenega</em>' : ''}</div></div>
      <div><div class="rr-l">V roki</div>${r.handCards.length ? `<div class="rh"><div class="rg-t">${r.handCards.length} ${kk(r.handCards.length)}<em>-${r.hand}</em></div>${gcards(r.handCards.map((c) => ({ c })))}</div>` : '<div class="rh empty">nič v roki ✓</div>'}</div></div></div>`; }).join('');
  else $('#cards').innerHTML = re ? re.rows.map((r) => { const p = v.players[r.seat]; return `<div class="cr"><div class="cr-h"><i class="dot" style="background:${COLORS[r.seat]}"></i><b>${esc(p.name)}</b><span class="mono">${f(r.table)} miza · ${f(-r.hand)} roka</span><b class="cr-sum ${r.hand ? 'neg' : 'pos'}">${r.hand ? '-' + r.hand : '0'} v roki</b></div><div class="cr-l"><span class="mono">Miza</span><div class="cs">${mini(r.tableCards)}</div></div><div class="cr-l"><span class="mono">Roka</span><div class="cs">${mini(r.handCards)}</div></div></div>`; }).join('') : '<p class="small-note">Karte se pokažejo ob koncu runde.</p>';
  const rn = v.players.filter((p) => p.ready).length; $('#readyN').textContent = rn; $('#readyT').textContent = v.players.length;
  const inEnd = v.phase === 'roundEnd' && v.status === 'playing';
  $('#readys').innerHTML = inEnd ? v.players.map((p) => `<button class="ready ${p.ready ? 'on' : ''}" ${p.seat === v.me.seat && !p.ready ? 'data-me="1"' : 'disabled'}>${p.seat === v.me.seat ? 'Ti · Ready' : esc(p.name)}</button>`).join('') : '';
  const meBtn = $('#readys [data-me]'); if (meBtn) meBtn.onclick = () => call({ action: 'ready' });
  $('#logClose').hidden = inEnd; $('#cnt').hidden = true;
  if (!inEnd && auto) { o.hidden = true; }
}
$$('#log [data-t]').forEach((b) => (b.onclick = () => { $$('#log [data-t]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#pts').hidden = b.dataset.t !== 'pts'; $('#cards').hidden = b.dataset.t !== 'cards'; }));

/* ================= animacije ================= */
const EASE = 'cubic-bezier(.2,.8,.2,1)';
function rectOf(el) { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }
S.flying = new Set();
function fly(node, from, to, { dur = 520, delay = 0, rot = 0, fade = '' } = {}) {
  const fid = node && node.dataset ? node.dataset.id : null; if (fid) S.flying.add(fid);
  if (delay > 0) return new Promise((res) => setTimeout(() => fly(node, from, to, { dur, delay: 0, rot, fade }).then(res), delay));
  return new Promise((res) => { const g = node.cloneNode(true); g.classList.add('ghost'); g.style.cssText += `;position:fixed;left:${from.x}px;top:${from.y}px;width:${from.w}px;height:${from.h}px;--cw:${from.w}px;--ch:${from.h}px;margin:0;z-index:80;pointer-events:none;transform:none;transform-origin:0 0;visibility:visible`; document.body.appendChild(g);
    if (document.body.classList.contains('mob')) fade = '';
    if (fade === 'out') g.animate([{ opacity: 1 }, { opacity: 1, offset: .35 }, { opacity: 0, offset: .8 }, { opacity: 0 }], { duration: dur, easing: 'linear', fill: 'forwards' }); else if (fade === 'in') g.animate([{ opacity: 0 }, { opacity: 0, offset: .08 }, { opacity: 1, offset: .4 }, { opacity: 1 }], { duration: dur, easing: 'linear', fill: 'forwards' });
    const dx = to.x - from.x, dy = to.y - from.y, sx = to.w / from.w, sy = to.h / from.h;
    g.animate([{ transform: 'translate(0,0) rotate(0deg)' }, { transform: `translate(${dx * .5}px,${dy * .5 - 40}px) rotate(${rot}deg) scale(${(1 + sx) / 2},${(1 + sy) / 2})`, offset: .5 }, { transform: `translate(${dx}px,${dy}px) rotate(0deg) scale(${sx},${sy})` }], { duration: dur, delay, easing: EASE, fill: 'forwards' }).onfinish = () => { g.remove(); if (fid) { S.flying.delete(fid); $$(`.meld .card[data-id="${CSS.escape(fid)}"], #hand .card[data-id="${CSS.escape(fid)}"]`).forEach((e) => (e.style.visibility = '')); } res(); }; });
}
function flipHand(before) { $$('#hand .card').forEach((e) => { const o = before.get(e.dataset.id); if (!o) return; const n = e.getBoundingClientRect(); const dx = o.left - n.left, dy = o.top - n.top; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return; e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }], { duration: 380, easing: EASE, composite: 'add' }); }); }
function dealHide() { const d = S.deal = new Set(); clearTimeout(S.dealT); S.dealT = setTimeout(() => { if (S.deal === d) dealShow(); }, 9000); }
function dealShow() { S.deal = null; clearTimeout(S.dealT); $$('#hand .card').forEach((e) => (e.style.visibility = '')); }
function dealAnim(tries = 0) {
  const deck = $('#pDeck .stack'); const tb = $('.game .table'); const intro = T3D() && tb && tb.classList.contains('top3');
  // igra se včasih še odpira: počakaj, da je miza na zaslonu, da se deljenje res vidi
  if (!deck || document.body.dataset.screen !== 'game' || !rectOf(deck).w) { if (tries < 14) return void setTimeout(() => dealAnim(tries + 1), 180); if (tb) { tb.classList.remove('dealing'); top3(false, true); } dealShow(); return; }
  const go = () => { const dr = rectOf(deck); gsnd('deal');
    const mine = $$('#hand .card').map((e) => e.dataset.id), deal = S.deal, mineEl = (id) => (id ? $(`#hand .card[data-id="${CSS.escape(id)}"]`) : null);
    const zones = $$('.zone:not([hidden])').filter((z) => z.dataset.z !== 'me'); let k = 0;
    for (let i = 0; i < 7; i++) { [null, ...zones].forEach((z) => { const delay = k++ * 55;
      if (!z) { const id = mine[i], e0 = mineEl(id); if (!e0) return; fly(backEl(myBack()), dr, rectOf(e0), { delay, dur: 420, rot: -12 }).then(() => { if (deal) deal.add(id); const e = mineEl(id); if (!e || S.deal !== deal) return; e.style.visibility = ''; e.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 180 }); }); }
      else { const fc = intro ? z.querySelectorAll('.fan .card')[i] : null; const av = fc || z.querySelector('.av'); if (!av) return; const zr = rectOf(av); const bk = backEl(S.view && z.dataset.seat != null && S.view.players[+z.dataset.seat] ? lookOf(S.view, +z.dataset.seat).back : null);
        if (fc) fly(bk, dr, zr, { delay, dur: 420, rot: -12 }).then(() => fc.classList.add('in'));
        else if (i < 6) fly(bk, dr, { x: zr.x + 40 + i * 4, y: zr.y - 8, w: dr.w * .4, h: dr.h * .4 }, { delay, dur: 420, rot: -12 }); } }); }
    const end = k * 55 + 600; setTimeout(() => { if (S.deal === deal) dealShow(); }, end);
    if (intro) setTimeout(() => { tb.classList.remove('dealing'); $$('.fan .card.in', tb).forEach((c) => c.classList.remove('in')); top3(false, true); }, end + 350); };
  if (intro) setTimeout(go, 550); else go();
}
/* drag & drop iz roke */
(function () { let drag = null;
  const nearDis = (x, y) => { const p = $('#pDis'); if (!p || !p.classList.contains('dz')) return false; const r = p.getBoundingClientRect(); const pad = document.body.classList.contains('mob') ? 28 : 56; return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad; };
  const endDrag = () => { document.body.classList.remove('dragging'); const p = $('#pDis'); if (p) p.classList.remove('dz'); $$('.drop-over').forEach((x) => x.classList.remove('drop-over')); };
  document.addEventListener('pointerdown', (e) => { const c = e.target.closest('#hand .card'); if (!c || e.button !== 0) return; drag = { id: c.dataset.id, x: e.clientX, y: e.clientY, ghost: null, moved: false }; });
  document.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) { if (Math.hypot(dx, dy) < 8) return; drag.moved = true; drag.group = !needDraw() && S.sel.has(drag.id) && S.sel.size > 1 ? S.sel.size : 0; if (!drag.group) { S.sel.clear(); S.order = []; if (!needDraw()) toggleSel(drag.id); else render(); }
      const el = $(`#hand .card[data-id="${CSS.escape(drag.id)}"]`); const r = el.getBoundingClientRect(); drag.ox = e.clientX - r.left; drag.oy = e.clientY - r.top; drag.ghost = el.cloneNode(true); drag.ghost.classList.add('ghost', 'drag'); drag.ghost.classList.remove('sel'); drag.ghost.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:90;pointer-events:none;transform:rotate(-4deg) scale(1.05)`; if (drag.group) { const gb = document.createElement('b'); gb.className = 'gcount'; gb.textContent = drag.group; drag.ghost.appendChild(gb); } document.body.appendChild(drag.ghost); el.style.visibility = 'hidden'; document.body.classList.add('dragging'); $('#pDis').classList.toggle('dz', !$('#bDis').disabled); }
    drag.ghost.style.left = (e.clientX - drag.ox) + 'px'; drag.ghost.style.top = (e.clientY - drag.oy) + 'px';
    $$('.drop-over').forEach((x) => x.classList.remove('drop-over')); const t = document.elementFromPoint(e.clientX, e.clientY); const tgt = t && (t.closest('.pad') || (meldAt(t) && meldAt(t).classList.contains('can') ? meldAt(t) : null) || t.closest('#pDis') || (t.closest('#hand .card') && t.closest('#hand .card').dataset.id !== drag.id ? t.closest('#hand .card') : null)); const tg = tgt || (nearDis(e.clientX, e.clientY) ? $('#pDis') : null); if (tg) tg.classList.add('drop-over'); });
  document.addEventListener('pointerup', (e) => { if (!drag) return; const d = drag; drag = null; if (!d.moved) return;
    const gr = { x: e.clientX - d.ox, y: e.clientY - d.oy, w: d.ghost.offsetWidth, h: d.ghost.offsetHeight }; if (feel.on()) { S.dropFrom = { id: d.id, r: gr }; feel.dropAt(d.id, gr); setTimeout(() => { S.dropFrom = null; }, 0); }
    d.ghost.remove(); const nd = nearDis(e.clientX, e.clientY); endDrag();
    const el = $(`#hand .card[data-id="${CSS.escape(d.id)}"]`); if (el) el.style.visibility = '';
    const t = document.elementFromPoint(e.clientX, e.clientY); if (!t) return;
    const pad = t.closest('.pad'); const meld = meldAt(t); const dis = t.closest('#pDis') || (nd && !meld && !t.closest('#hand'));
    const hc = t.closest('#hand .card');
    if (pad && meld) doAdd(+meld.dataset.mi, pad.dataset.side); else if (meld && meld.classList.contains('swapable')) doAdd(+meld.dataset.mi, 'swap'); else if (meld && meld.classList.contains('many')) doAddMany(+meld.dataset.mi); else if (meld && meld.classList.contains('can')) doAdd(+meld.dataset.mi); else if (dis && !$('#bDis').disabled) doDiscard();
    else if (hc && hc.dataset.id !== d.id) { const r = hc.getBoundingClientRect(); const after = e.clientX > r.left + r.width / 2; const o = S.handOrder.filter((x) => x !== d.id); let idx = o.indexOf(hc.dataset.id) + (after ? 1 : 0); o.splice(idx, 0, d.id); S.handOrder = o; S.sel.clear(); S.order = []; render(); }
    else if (t.closest('#hand') || t.closest('.me')) { S.sel.clear(); S.order = []; render(); } });
  // na telefonu lahko brskalnik prekine vlečenje (npr. drsenje strani): počisti
  document.addEventListener('pointercancel', () => { if (!drag) return; const d = drag; drag = null; if (d.ghost) d.ghost.remove(); endDrag(); const el = $(`#hand .card[data-id="${CSS.escape(d.id)}"]`); if (el) el.style.visibility = ''; });
})();
/* ozadje: poligoni, nariše se enkrat */
function drawBg() { const c = $('#bg canvas'), x = c.getContext('2d'); function d() { c.width = innerWidth; c.height = innerHeight; x.clearRect(0, 0, c.width, c.height); const pts = []; for (let i = 0; i < 70; i++) pts.push([Math.random() * c.width, Math.random() * c.height]); x.strokeStyle = 'rgba(70,190,197,.07)'; x.lineWidth = 1; pts.forEach((p, i) => { pts.slice(i + 1).forEach((q) => { const dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd < 190) { x.beginPath(); x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.stroke(); } }); }); } d(); addEventListener('resize', d); }

boot();
window.__S = S;

/* ================= cekini, trgovina, dnevni izziv ================= */
const SHOP = [
  { id: 'back_classic', kind: 'back', name: 'foqs. klasika', price: 0 }, { id: 'back_night', kind: 'back', name: 'Modra noč', price: 300 },
  { id: 'back_wine', kind: 'back', name: 'Rdeči žamet', price: 300 }, { id: 'back_gold', kind: 'back', name: 'Zlati hrbet', price: 400 },
  { id: 'back_markec', kind: 'back', name: 'Markčev hrbet', price: 0, locked: 'Premagaj šefa Markca (Ambrus)' },
  { id: 'back_jozi', kind: 'back', name: 'Jožin hrbet', price: 0, locked: 'Premagaj šefico Joži (Zagradec)' },
  { id: 'back_ember', kind: 'back', name: 'Žerjavica', price: 900 },
  { id: 'back_topo', kind: 'back', name: 'Topografija', price: 1000 }, { id: 'back_marmor', kind: 'back', name: 'Marmor', price: 1000 },
  { id: 'back_nebo', kind: 'back', name: 'Nočno nebo', price: 1200 }, { id: 'back_deco', kind: 'back', name: 'Art deco', price: 1200 },
  { id: 'back_neon', kind: 'back', name: 'Neon', price: 1500 },
  { id: 'back_darinka', kind: 'back', name: 'Darinkin hrbet', price: 0, locked: 'Premagaj šefico Darinko (Marinča vas)' },
  { id: 'back_krka', kind: 'back', name: 'Hrbet Krka', price: 0, locked: 'Premagaj šefa Florjana (Krka)' },
  { id: 'back_pivo', kind: 'back', name: 'Hrbet Pivo', price: 0, locked: 'Premagaj šefa Downeyja (Muljava)' },
  { id: 'back_lisjak', kind: 'back', name: 'Hrbet Lisjak', price: 0, locked: 'Zberi vse zvezdice v Zagradcu' },
  { id: 'back_jama', kind: 'back', name: 'Hrbet Jama', price: 0, locked: 'Zberi vse zvezdice na Krki' },
  { id: 'back_med', kind: 'back', name: 'Hrbet Med', price: 0, locked: 'Zberi vse zvezdice na Muljavi' },
  { id: 'back_krona', kind: 'back', name: 'Hrbet Krona', price: 0, locked: 'Zadeni 5 kron na zlatem avtomatu (7. dan zapored)' },
  { id: 'back_gracel', kind: 'back', name: 'Graclov hrbet', price: 0, locked: 'Premagaj šefa Gracla s 3 zvezdicami (Ivančna Gorica)' },
  { id: 'back_polz', kind: 'back', name: 'Hrbet Polž', price: 0, locked: 'Premagaj šefa Polžarja (Višnja Gora)' },
  { id: 'back_bic', kind: 'back', name: 'Hrbet Bič', price: 0, locked: 'Premagaj šefico Mimi (Bič)' },
  { id: 'back_polica', kind: 'back', name: 'Romarski hrbet', price: 0, locked: 'Premagaj šefa Jakoba s Hriba (Polica)' },
  { id: 'face_classic', kind: 'face', name: 'Klasične karte', price: 0 }, { id: 'face_big', kind: 'face', name: 'Velike številke', price: 500, note: 'Velike številke, lažje za branje.' },
  { id: 'felt_classic', kind: 'felt', name: 'Klasična miza', price: 0 }, { id: 'felt_zelena', kind: 'felt', name: 'Zelena čoha', price: 250 },
  { id: 'felt_modra', kind: 'felt', name: 'Polnočno modra', price: 250 }, { id: 'felt_bordo', kind: 'felt', name: 'Bordo', price: 250 },
  { id: 'felt_kava', kind: 'felt', name: 'Kava', price: 250 }, { id: 'felt_grafit', kind: 'felt', name: 'Grafit', price: 250 },
  { id: 'felt_karo', kind: 'felt', name: 'Gostilniški karo', price: 400 }, { id: 'felt_les', kind: 'felt', name: 'Hrastova miza', price: 450 },
  { id: 'felt_zvezdna', kind: 'felt', name: 'Zvezdna noč', price: 500 }, { id: 'felt_casino', kind: 'felt', name: 'Kazino', price: 700 },
  { id: 'felt_stiribarve', kind: 'felt', name: 'Štiri barve', price: 1200 }, { id: 'felt_lipa', kind: 'felt', name: 'Stara lipa', price: 1500 },
  { id: 'felt_gracel', kind: 'felt', name: 'Graclova miza', price: 0, locked: 'Premagaj šefa Gracla (Ivančna Gorica)' },
  { id: 'felt_polz', kind: 'felt', name: 'Višnjanski trg', price: 0, locked: 'Premagaj šefa Polžarja (Višnja Gora)' },
  { id: 'felt_klet', kind: 'felt', name: 'Martinova klet', price: 0, locked: 'Premagaj šefico Mimi (Bič)' },
  { id: 'felt_studenec', kind: 'felt', name: 'Studenec', price: 0, locked: 'Premagaj šefa Jakoba s Hriba (Polica)' },
  { id: 'frame_classic', kind: 'frame', name: 'Brez okvirja', price: 0 }, { id: 'frame_neon', kind: 'frame', name: 'Neon', price: 250 }, { id: 'frame_gold', kind: 'frame', name: 'Zlat', price: 300 },
  { id: 'frame_wood', kind: 'frame', name: 'Lesen', price: 0, locked: 'Premagaj šefico Darinko (Marinča vas)' },
  { id: 'frame_ruleta', kind: 'frame', name: 'Ruleta', price: 800 }, { id: 'frame_fire', kind: 'frame', name: 'Ogenj', price: 900 }, { id: 'frame_volt', kind: 'frame', name: 'Elektrika', price: 1000 },
  { id: 'frame_wave', kind: 'frame', name: 'Val', price: 0, locked: 'Premagaj šefa Florjana (Krka)' },
  { id: 'frame_opal', kind: 'frame', name: 'Opal', price: 1000 }, { id: 'frame_aurora', kind: 'frame', name: 'Severni sij', price: 1000 }, { id: 'frame_sunset', kind: 'frame', name: 'Sončni zahod', price: 1000 },
  { id: 'fx_classic', kind: 'fx', name: 'Brez učinka', price: 0 }, { id: 'fx_sij', kind: 'fx', name: 'Sij', price: 300 }, { id: 'fx_odmev', kind: 'fx', name: 'Odmev', price: 400 }, { id: 'fx_as', kind: 'fx', name: 'As iz rokava', price: 400 },
  { id: 'snd_classic', kind: 'snd', name: 'Brez zvoka', price: 0 }, { id: 'snd_karta', kind: 'snd', name: 'Karta', price: 150 }, { id: 'snd_pop', kind: 'snd', name: 'Pop', price: 200 }, { id: 'snd_svist', kind: 'snd', name: 'Švist', price: 300 }, { id: 'snd_prdec', kind: 'snd', name: 'Prdec', price: 400 }, { id: 'snd_surprise', kind: 'snd', name: 'Surprise!', price: 400 },
];
const SHOP_KIND = { back: 'Hrbet kart', face: 'Karte', felt: 'Miza', frame: 'Okvir imena (vidijo ga vsi za mizo)', fx: 'Učinek, ko se odpreš (klikni sličico za predogled)', snd: 'Zvok, ko se odpreš (slišijo ga vsi za mizo, klikni sličico za poslušanje)' };
const FELTS = ['zelena', 'modra', 'bordo', 'kava', 'grafit', 'karo', 'les', 'zvezdna', 'casino', 'gracel', 'polz', 'klet', 'studenec', 'stiribarve', 'lipa'];
const DAILY_REW = [10, 15, 20, 25, 30, 40, 80];
/* okvir imena: obroč okrog krogca (frame = neon, gold, wood, ruleta, fire, volt, wave, opal, aurora, sunset) */
const FRAMES = ['neon', 'gold', 'wood', 'ruleta', 'fire', 'volt', 'wave', 'opal', 'aurora', 'sunset'];
function avHTML(name, color, frame, key) { const f = FRAMES.includes(frame) ? frame : ''; let x = '';
  if (f === 'volt') x = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="36"/><circle cx="50" cy="50" r="38"/></svg>';
  if (f === 'ruleta') x = '<i class="jr"></i><i class="jsw"></i>' + ['♠', '♥', '♣', '♦'].map((s, i) => `<i class="gem" style="--a:${45 + i * 90}deg;--d:${i * .6}s;color:${i % 2 ? '#c0283c' : '#1b1b1b'}">${s}</i>`).join('');
  if (f === 'wave') x = '<i class="rp"></i><i class="rp"></i>';
  if (f === 'opal' || f === 'aurora' || f === 'sunset') x = '<i class="hg"></i>';
  return `<span class="avw${f ? ' f-' + f : ''}"${f === 'fire' ? ` data-fire="${key}"` : ''}>${x}${f && f !== 'volt' ? '<i class="fr"></i>' : ''}<span class="av" style="background:${color};color:#0d2c2e">${ini(name)}</span></span>`; }
/* ogenj: delci na platnu; platno preživi ponovni izris mize, da plamen ne utripne */
const FIRE = {};
function fireAttach(root) { $$('.avw[data-fire]', root || document).forEach((av) => { const key = av.dataset.fire; const s = parseFloat(getComputedStyle(av).getPropertyValue('--s')) || 36; let F = FIRE[key];
    if (!F || F.s !== s) { F = FIRE[key] = { s, cv: document.createElement('canvas') }; F.cv.className = 'fc'; fireRun(F, key); }
    if (F.cv.parentNode !== av) av.insertBefore(F.cv, av.firstChild); }); }
function fireRun(F, key) { const cv = F.cv, s = F.s, SZ = s * 2.6, dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = cv.height = SZ * dpr; cv.style.width = cv.style.height = SZ + 'px';
  const c = cv.getContext('2d'); const k = s / 64, R = s * .5, cx = SZ / 2, cy = SZ / 2 + s * .06; let P = [], last = performance.now();
  const spawn = (spark) => { const a = Math.random() * 6.283; if (!spark && -Math.sin(a) > .35 && Math.random() < .55) return; const r = R * (spark ? 1 : .94 + Math.random() * .1);
    P.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, vx: (Math.cos(a) * 14 + (Math.random() - .5) * 16) * k, vy: -(spark ? 90 + Math.random() * 70 : 46 + Math.random() * 52) * k, l: 0, L: spark ? .5 + Math.random() * .5 : .5 + Math.random() * .45, z: (spark ? 1.6 : 9 + Math.random() * 7) * k, sp: spark, w: Math.random() * 6.28 }); };
  const step = (now) => { if (!cv.isConnected) { if (FIRE[key] === F) delete FIRE[key]; return; } const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!document.hidden) { for (let i = 0; i < Math.round(150 * dt) + 1; i++) spawn(false); if (Math.random() < dt * 9) spawn(true); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, SZ, SZ); c.globalCompositeOperation = 'lighter'; P = P.filter((p) => (p.l += dt) < p.L);
    for (const p of P) { const t = p.l / p.L; p.w += dt * 7; p.x += (p.vx * (1 - t) + Math.sin(p.w) * 10 * k) * dt; p.y += p.vy * dt; p.vy -= 30 * k * dt;
      if (p.sp) { c.fillStyle = `rgba(255,${200 - t * 90 | 0},90,${1 - t})`; c.beginPath(); c.arc(p.x, p.y, Math.max(.6, p.z * (1 - t * .5)), 0, 6.3); c.fill(); continue; }
      const z = p.z * (1 - t * .78) + .5, al = Math.pow(1 - t, 1.4) * .5; const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, z); const col = t < .22 ? [255, 236, 170] : t < .55 ? [255, 150, 36] : [214, 52, 12];
      g.addColorStop(0, `rgba(${col},${al})`); g.addColorStop(.55, `rgba(${col[0]},${col[1] * .7 | 0},${col[2] * .5 | 0},${al * .5})`); g.addColorStop(1, 'rgba(120,20,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, z, 0, 6.3); c.fill(); }
    requestAnimationFrame(step); };
  requestAnimationFrame(step); }
/* animacije okvirjev in hrbtov tečejo po skupni uri, da ob ponovnem izrisu ne skočijo na začetek */
function syncAnims() { if (!document.getAnimations) return; document.getAnimations().forEach((a) => { const t = a.effect && a.effect.target; if (!t || a.startTime === 0 || !t.closest || !t.closest('.avw,.card.back')) return; try { if (a.effect.getComputedTiming().iterations === Infinity) a.startTime = 0; } catch (_) {} }); }
/* učinek, ko se odpreš: kratek, ob krogcu igralca */
function playFx(kind, rect, s) { if (!['sij', 'odmev', 'as'].includes(kind) || !rect) return false; const e = document.createElement('div'); e.className = 'gfx x-' + kind; e.style.left = (rect.x + rect.w / 2) + 'px'; e.style.top = (rect.y + rect.h / 2) + 'px'; e.style.setProperty('--s', (s || rect.w) + 'px');
  e.innerHTML = kind === 'sij' ? '<i class="r"></i><i class="r"></i>' : kind === 'odmev' ? '<i class="r"></i><i class="r"></i><i class="r"></i>' : '<i class="c"><b>A</b><span>♠</span></i>'; document.body.appendChild(e); setTimeout(() => e.remove(), 2400); return true; }
/* okvirji drugih igralcev zunaj igre (lestvica, dnevnik, čakalnica): preberejo se v enem klicu in si jih zapomnimo za minuto */
S.looks = {}; S.looksAt = {};
const frameOf = (id) => (id && S.user && id === S.user.id ? (S.wallet ? S.wallet.frame : null) : S.looks[id]) || null;
async function ensureLooks(ids) { const now = Date.now(); const need = [...new Set(ids)].filter((id) => id && (!S.user || id !== S.user.id) && !(now - (S.looksAt[id] || 0) < 60000)); if (!need.length) return false;
  need.forEach((id) => (S.looksAt[id] = now)); let rows = [];
  if (MOCK) rows = [['b1', 'fire'], ['b2', 'ruleta'], ['b3', 'aurora'], ['jaka', 'fire'], ['nejc', 'opal']].filter(([id]) => need.includes(id)).map(([user_id, frame]) => ({ user_id, frame }));
  else { const U = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const q = need.filter((x) => U.test(String(x))); if (!q.length) return false; try { const { data } = await sb.rpc('romi_looks', { p_ids: q.slice(0, 60) }); rows = data || []; } catch (_) { return false; } }
  let ch = false; need.forEach((id) => { const r = rows.find((x) => x.user_id === id); const f = r ? r.frame : null; if ((S.looks[id] || null) !== f) { S.looks[id] = f; ch = true; } }); return ch; }
const lookOf = (v, seat) => { const p = v.players[seat]; const mine = seat === v.me.seat && S.wallet; const bk = mine ? S.wallet.back : p.back; return { frame: mine ? S.wallet.frame : p.frame, fx: mine ? S.wallet.fx : p.fx, snd: mine ? S.wallet.snd : p.snd, back: bk && bk !== 'classic' ? bk : null }; };
// hrbet kart: kup je vedno privzet, karte v roki (in na poti v roko) imajo hrbet igralca
const myBack = () => (S.wallet && S.wallet.back && S.wallet.back !== 'classic' ? S.wallet.back : null);
/* v141: v kampanji mizo izbere poglavje, igralčeva izbira velja povsod drugje. Miza, ki jo poglavje podari, je na vrsti
   v šestih od desetih iger (tudi prvič in pri šefu), vmes so mize iz trgovine. Ista miza kampanje ima vedno isto sukno. */
const CF_MIX = ['les', 'stiribarve', 'karo', 'lipa', 'bordo', 'zvezdna', 'stiribarve', 'kava', 'lipa', 'casino'], CF_OWN = [0, 2, 4, 5, 7, 9];
const campPrize = (c) => { const b = E.CAMPAIGN.levels[c.to - 1]; const f = [].concat((b && b.unlock) || CAMP_REW.boss[c.to] || []).find((x) => x.startsWith('felt_')); return f ? f.slice(5) : null; };
function campFeltOf(n) { const c = E.CAMPAIGN.chapters.find((x) => n >= x.from && n <= x.to); if (!c) return null; const k = n - c.from, pr = campPrize(c); return pr && CF_OWN.includes(k) ? pr : CF_MIX[(k + c.n * 3) % CF_MIX.length]; }
function campFelt() { if (document.body.dataset.screen !== 'game') return null; const n = S.view ? S.view.campaign : S.room && S.campRoom === S.room.id ? S.lastCamp : 0; return n ? campFeltOf(n) : null; }
function campLook() { const f = campFelt(); if (f !== (S.campF || null)) { S.campF = f; applyLook(S.wallet); } }
// ob začetku igre povemo, katera miza je to in kako jo dobiš (samo pri mizah, ki jih še nimaš)
function campTell(v) { const f = campFelt(); if (!f || v.round !== 1) return; const id = 'felt_' + f, it = SHOP.find((x) => x.id === id); if (!it || ((S.wallet && S.wallet.owned) || []).includes(id)) return;
  const own = it.price === 0; if (!own && f !== 'stiribarve' && f !== 'lipa') return; const c = E.CAMPAIGN.chapters.find((x) => campPrize(x) === f), b = c && E.CAMPAIGN.levels[c.to - 1].bots[0][0];
  toast(own ? `Igraš na mizi ${it.name}. Tvoja bo, ko je šef tega poglavja (${b}) premagan.` : `Igraš na mizi ${it.name}. Dobiš jo v trgovini.`, 'ok low', 5000); }
function applyLook(w) { const cf = campFelt(); if (cf) w = { ...(w || {}), felt: cf }; const b = document.body.classList; ['back-gold', 'back-night', 'back-wine', 'back-markec', 'back-jozi', 'back-ember', 'back-darinka', 'back-krka', 'face-big', ...FELTS.map((f) => 't-' + f)].forEach((c) => b.remove(c)); b.toggle('felt-def', !(w && FELTS.includes(w.felt))); if (!w) return; if (w.face === 'big') b.add('face-big'); if (FELTS.includes(w.felt)) b.add('t-' + w.felt); }
function setCoins(n, bump) { $('#coinN').textContent = n; $('#shopN').textContent = n; if (bump) { const c = $('#coinChip'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); } }
/* osebno darilo: vrstica v romi_coin_tx z razlogom "gift" (cekini so že v mošnji), igralec enkrat vidi zahvalo */
const GIFT_MOCK = { id: 'm1', amount: 200, meta: { title: 'Zdravo, Anžej', text: 'Hvala za pomoč pri posodobitvah.' } };
function giftSeen() { const uid = S.user ? S.user.id : 'x'; let s = []; try { s = JSON.parse(localStorage.getItem('romi-gifts-' + uid) || '[]'); } catch (_) {} const m = (S.user && S.user.user_metadata && S.user.user_metadata.romi_gifts) || []; return [...new Set([...s, ...m].map(String))]; }
async function giftCheck() { if (S.giftBusy || !S.user) return; let rows = [];
  if (MOCK) { if (!/[?&]gift=1/.test(location.search) || S.giftShown) return; rows = [GIFT_MOCK]; }
  else { try { const { data } = await sb.from('romi_coin_tx').select('id,amount,meta').eq('reason', 'gift').order('id', { ascending: false }).limit(5); rows = data || []; } catch (_) { return; } }
  const seen = giftSeen(); const g = rows.find((r) => !seen.includes(String(r.id))); if (!g) return; S.giftBusy = true; let tries = 0;
  const wait = () => { if (document.body.dataset.screen !== 'lobby' || ++tries > 60) { S.giftBusy = false; return; } if ($('.news-modal') || [...$$('.modal')].some((m) => !m.hidden)) { setTimeout(wait, 1200); return; } giftShow(g); }; setTimeout(wait, 900); }
function giftShow(g) { const m = g.meta || {}; const n = Math.max(0, +g.amount || 0); const e = document.createElement('div'); e.className = 'gift'; e.setAttribute('role', 'dialog'); e.setAttribute('aria-modal', 'true');
  e.innerHTML = `<div class="gift-in"><span class="gift-k">Darilo</span><div class="gift-cw"><div class="gift-coin">Q</div><div class="gift-spk">${Array.from({ length: 10 }, (_, k) => `<i style="--a:${k * 36}deg"></i>`).join('')}</div></div><h2>${esc(m.title || 'Zdravo')}</h2><p>${esc(m.text || '')}</p><div class="gift-amt"><b>+0</b><span>${n === 1 ? 'cekin' : n === 2 ? 'cekina' : n === 3 || n === 4 ? 'cekini' : 'cekinov'}</span></div><small class="gift-s">Cekini so že v tvoji mošnji.</small><div><button class="gift-b" type="button">Hvala</button></div></div>`;
  document.body.appendChild(e); const b = e.querySelector('.gift-amt b'); gsnd('coins', 700);
  if (RMOT) b.textContent = '+' + n; else { const t0 = performance.now() + 950, D = 900; const tick = (t) => { if (!e.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / D)); b.textContent = '+' + Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  const close = () => { const uid = S.user ? S.user.id : 'x'; const s = [...new Set([...giftSeen(), String(g.id)])].slice(-30); try { localStorage.setItem('romi-gifts-' + uid, JSON.stringify(s)); } catch (_) {}
    if (!MOCK && sb) { if (S.user && S.user.user_metadata) S.user.user_metadata.romi_gifts = s; sb.auth.updateUser({ data: { romi_gifts: s } }).catch(() => {}); }
    S.giftShown = true; S.giftBusy = false; e.classList.add('out'); setTimeout(() => e.remove(), 240); loadWallet(); };
  e.querySelector('.gift-b').onclick = close; e.addEventListener('click', (ev) => { if (ev.target === e) close(); }); setTimeout(() => { const bb = e.querySelector('.gift-b'); if (bb) bb.focus(); }, 1200); }
async function loadWallet() {
  const r = await call({ action: 'wallet' }, { quiet: true }); if (!r || !r.wallet) return;
  // niz dnevnih nagrad: če včeraj nisi pobral, se začne spet pri 1. dnevu (enako kot na strežniku)
  if (r.dailyAvail && r.today) { const y = new Date(r.today + 'T12:00:00Z'); y.setUTCDate(y.getUTCDate() - 1); const yd = y.toISOString().slice(0, 10); if (String(r.wallet.last_daily || '').slice(0, 10) !== yd) { r.nextDaily = { streak: 1, amount: DAILY_REW[0] }; r.wallet = { ...r.wallet, streak: 0 }; } }
  S.wallet = r.wallet; S.walletInfo = r; setCoins(r.wallet.coins); applyLook(r.wallet); renderToday(); if (document.body.dataset.screen === 'create' && !S.room) renderCrStake();
  if (r.dailyAvail && !S.dailyShown && document.body.dataset.screen === 'lobby') { S.dailyShown = true; showDailyReward(r.nextDaily); }
}
// ---------- dnevni avtomat (spin.html v iframe-u čez celo stran) ----------
const SPIN = { ready: false, day: 1, open: false, res: null };
function spinPost(m) { const f = $('#spinF'); if (f && f.contentWindow) f.contentWindow.postMessage(m, '*'); }
function spinOpenMsg() { const c = $('#coinChip'); const r = c ? c.getBoundingClientRect() : null; spinPost({ t: 'open', d: { day: SPIN.day, vol: S.vol, chip: r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null } }); }
function showDailyReward(nd) { SPIN.day = (nd && nd.streak) || 1; SPIN.open = true; SPIN.res = null; const f = $('#spinF'); $('#spinW').hidden = false; if (!f.getAttribute('src')) f.src = 'spin.html?v=1'; else if (SPIN.ready) spinOpenMsg(); }
window.addEventListener('message', async (e) => { const f = $('#spinF'); if (!f || e.source !== f.contentWindow) return; const m = e.data || {};
  if (m.t === 'ready') { SPIN.ready = true; if (SPIN.open) spinOpenMsg(); }
  else if (m.t === 'spin') { const r = await call({ action: 'spin_daily' }, { quiet: true }); if (!r || !r.spin) return spinPost({ t: 'fail' });
    S.wallet = r.wallet; if (S.walletInfo) { S.walletInfo.wallet = r.wallet; S.walletInfo.dailyAvail = false; } SPIN.res = r.spin; spinPost({ t: 'result', ...r.spin }); }
  else if (m.t === 'coins') { if (S.wallet) setCoins(S.wallet.coins, true); }
  else if (m.t === 'close') { SPIN.open = false; $('#spinW').hidden = true; if (S.wallet) setCoins(S.wallet.coins); renderToday(); const s = SPIN.res; SPIN.res = null;
    if (m.done && s && s.item) toast('Hrbet Krona je tvoj. Izbereš ga v trgovini.', 'ok'); else if (m.done && s && s.hints) toast((s.hints === 2 ? '2 brezplačna namiga te čakata' : s.hints + ' brezplačnih namigov te čaka') + ' v kampanji in dnevnem izzivu', 'ok'); } });
$('#dClaim').onclick = async () => { const b = $('#dClaim'); b.disabled = true; const r = await call({ action: 'claim_daily' }, { quiet: true }); if (!r) { b.disabled = false; return toast('Ni uspelo, poskusi znova', 'bad'); }
  const from = rectOf(b); $('#mDaily').hidden = true; S.wallet = r.wallet; S.walletInfo && (S.walletInfo.dailyAvail = false);
  coinFly(from, $('#coinChip'), r.claim && r.claim.ok ? 6 : 0, () => setCoins(r.wallet.coins, true)); if (r.claim && r.claim.ok) toast('+' + r.claim.amount + ' cekinov, ' + r.claim.streak + '. dan zapored. Super!', 'ok'); renderToday(); };
function coinFly(fromRect, toEl, n, done) {
  if (!n || !toEl) { done && done(); return; } const to = rectOf(toEl); let left = n; gsnd('coins', 450);
  for (let i = 0; i < n; i++) { const e = document.createElement('div'); e.className = 'coin-fly'; e.innerHTML = '<span class="coin">Q</span>'; const x0 = fromRect.x + fromRect.w / 2 + (Math.random() - 0.5) * 60, y0 = fromRect.y + fromRect.h / 2 + (Math.random() - 0.5) * 20; e.style.left = x0 + 'px'; e.style.top = y0 + 'px'; document.body.appendChild(e);
    e.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${(to.x + to.w / 2 - x0) * 0.5}px,${(to.y - y0) * 0.5 - 60}px) scale(1.2)`, opacity: 1, offset: 0.5 }, { transform: `translate(${to.x + 14 - x0}px,${to.y + to.h / 2 - 11 - y0}px) scale(.7)`, opacity: 0.9 }], { duration: 700, delay: i * 70, easing: EASE, fill: 'forwards' }).onfinish = () => { e.remove(); if (--left === 0) done && done(); }; }
}
function coinPop(n, label) {
  const h = $('#hand'); const r = h ? rectOf(h) : { x: innerWidth / 2, y: innerHeight / 2, w: 0, h: 0 };
  const e = document.createElement('div'); e.className = 'coin-pop'; e.innerHTML = `<span class="coin">Q</span>+${n} <small>${esc(label)}</small>`; e.style.left = r.x + r.w / 2 + 'px'; e.style.top = Math.max(80, r.y - 10) + 'px'; document.body.appendChild(e); setTimeout(() => e.remove(), 2000);
  const g = $('#gCoinWrap'); g.classList.remove('bump'); void g.offsetWidth; g.classList.add('bump');
}
/* ================= v113: potek igre na zaključnem zaslonu (računalnik) =================
   stopničke, graf točk po rundah (z zmagovalcem vsake runde), trije povzetki in cekini, ki se razprejo */
let finVizKey = '';
function finViz(v) { const box = $('#finViz'), card = $('#fin .fin-in'); if (!box) return;
  const R = (v.rounds || []).length, on = v.status === 'finished' && !v.abandoned && !v.daily && R >= 2 && v.players.length >= 2 && !document.body.classList.contains('mob') && innerWidth > 900;
  card.classList.toggle('viz', on); if (!on) { box.innerHTML = ''; finVizKey = ''; return; }
  const key = (S.room && S.room.id) + '|' + R + '|' + v.winner + '|' + ((v.me && v.me.award && v.me.award.credited) ?? '-'); if (key === finVizKey) return; finVizKey = key;
  const sgn = (x) => (x > 0 ? '+' : '') + x, goal = v.goal && v.goal < 9000 ? v.goal : null;
  const P = v.players.map((p, i) => { let s = 0; const d = v.rounds.map((r) => +(r[i] ?? 0)); return { ...p, i, col: COLORS[p.seat % 4], d, cum: [0, ...d.map((x) => (s += x))] }; });
  const BEST = v.rounds.map((r) => { const m = Math.max(...r); return r.filter((x) => x === m).length === 1 ? r.indexOf(m) : -1; });
  const nm = (p) => esc(p.name.replace(' (avtomatsko)', '')) + (v.me && p.seat === v.me.seat ? ' (ti)' : '');
  // stopničke: 2., 1., 3. (pri dveh igralcih samo 1. in 2.)
  const ord = [...P].sort((a, b) => b.score - a.score), lay = ord.length > 2 ? [ord[1], ord[0], ord[2]] : [ord[1], ord[0]], hh = { 0: 58, 1: 40, 2: 28 };
  const pod = lay.map((p) => { const pl = ord.indexOf(p); return `<div class="fv-pd ${pl ? '' : 'w'}" style="animation-delay:${[.15, 0, .3][lay.indexOf(p)]}s">${pl ? '' : '<span class="fv-crown">♛</span>'}${avHTML(p.name, p.col, p.bot ? null : p.frame, 'fv' + p.seat)}<b>${nm(p)}</b><span class="fv-sc" data-to="${p.score}">0</span><div class="fv-blk" style="height:${hh[pl]}px">${pl + 1}.</div></div>`; }).join('');
  // graf
  const W = 760, H = innerHeight < 820 ? 190 : 230, L = 38, T = 16, B = 26, Rr = 14, all = P.flatMap((p) => p.cum), mn = Math.min(0, ...all), mx = Math.max((goal || 0) + 30, ...all) + 10;
  const x = (i) => L + (W - L - Rr) * i / R, y = (val) => T + (H - T - B) * (1 - (val - mn) / (mx - mn));
  const stp = mx - mn > 900 ? 200 : 100; let s = '';
  for (let g0 = Math.ceil(mn / stp) * stp; g0 <= mx; g0 += stp) s += `<line class="fv-gl" x1="${L}" x2="${W - Rr}" y1="${y(g0)}" y2="${y(g0)}"/><text class="fv-gx" x="${L - 6}" y="${y(g0) + 3}" text-anchor="end">${g0}</text>`;
  const every = R > 16 ? Math.ceil(R / 12) : 1; for (let i = 1; i <= R; i++) if (i % every === 0 || i === R) s += `<text class="fv-gx" x="${x(i)}" y="${H - 6}" text-anchor="middle">${i}</text>`;
  if (goal) s += `<line class="fv-goal" x1="${L}" x2="${W - Rr}" y1="${y(goal)}" y2="${y(goal)}"/><text class="fv-goalt" x="${L + 6}" y="${y(goal) - 6}">CILJ ${goal}</text>`;
  s += '<defs>' + P.map((p) => `<linearGradient id="fvg${p.i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:${p.col}"/><stop offset="1" style="stop-color:${p.col};stop-opacity:0"/></linearGradient>`).join('') + '</defs>';
  const sm = (pts) => pts.map((q, i) => i ? `C${(pts[i - 1][0] + q[0]) / 2},${pts[i - 1][1]} ${(pts[i - 1][0] + q[0]) / 2},${q[1]} ${q[0]},${q[1]}` : `M${q[0]},${q[1]}`).join(' ');
  P.forEach((p) => { const pts = p.cum.map((c, i) => [x(i), y(c)]); s += `<path class="fv-area" fill="url(#fvg${p.i})" d="${sm(pts)} L${x(R)},${y(mn)} L${x(0)},${y(mn)}Z"/><path class="fv-path" data-k="${p.i}" style="stroke:${p.col}" d="${sm(pts)}"/>`; });
  BEST.forEach((k, r) => { if (k >= 0) s += `<circle class="fv-out" cx="${x(r + 1)}" cy="${y(P[k].cum[r + 1])}" r="4.5" style="transition-delay:${1.1 + r * Math.min(.08, 1 / R)}s"/>`; });
  P.forEach((p) => { s += `<circle class="fv-end" cx="${x(R)}" cy="${y(p.cum[R])}" r="6" style="fill:${p.col}"/>`; });
  s += `<line class="fv-scrub" id="fvSc" y1="${T}" y2="${H - B}" x1="-10" x2="-10"/><rect class="fv-hit" x="${L}" y="0" width="${W - L - Rr}" height="${H}"/>`;
  // povzetki
  let lead = null, lch = 0, takeR = 0; for (let i = 1; i <= R; i++) { const l = P.reduce((b, p) => (p.cum[i] > b.cum[i] ? p : b)); if (lead && l !== lead) { lch++; takeR = i; } lead = l; }
  let best = { val: -1e9 }; P.forEach((p) => p.d.forEach((val, r) => { if (val > best.val) best = { val, p, r: r + 1 }; }));
  const wins = P.map((p) => ({ p, n: BEST.filter((k) => k === p.i).length })).sort((a, b) => b.n - a.n)[0];
  const lead1 = ord[0];
  const mom = [['Vodstvo', lch ? lch + '× zamenjano' : 'Ves čas isti', takeR ? esc(lead1.name) + ' je na vrh prišel v ' + takeR + '. rundi in ostal tam.' : esc(lead1.name) + ' je vodil od začetka do konca.'], ['Najboljša runda', esc(best.p.name) + ' ' + sgn(best.val), best.r + '. runda'], ['Največ zmaganih rund', esc(wins.p.name) + ' · ' + wins.n + '×', 'od ' + R + ' rund']];
  // cekini (premaknjeni iz spodnje tabele v razprto vrstico)
  const a = v.me && v.me.award; const rc = a ? `<div class="fv-rc"><button class="fv-rc-h" type="button"><span>Ti si dobil</span><b><span class="coin">Q</span><span class="fv-cn">0</span><svg class="fv-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg></b></button><div class="fv-rc-l"><div>${a.parts.map((q) => `<div class="row"><span>${esc(q.label)}</span><b>+${q.n}</b></div>`).join('')}${a.limited ? '<p class="nt">Danes so bile že 3 igre brez prijateljev, zato za to ni cekinov.</p>' : a.solo ? '<p class="nt">Igra brez prijateljev: polovica cekinov.</p>' : ''}</div></div></div>` : '';
  box.innerHTML = `<div class="fv-pod">${pod}</div><div class="fv-chart"><div class="fv-ch"><span class="mono">Točke skozi igro</span><div class="fv-leg">${P.map((p) => `<span><i style="background:${p.col}"></i>${esc(p.name.replace(' (avtomatsko)', ''))}</span>`).join('')}<span><i class="o"></i>zmaga runde</span></div></div><svg class="fv-svg" viewBox="0 0 ${W} ${H}">${s}</svg><div class="fv-tip"></div></div><div class="fv-mom">${mom.map(([t, b, c], i) => `<div class="fv-mo" style="animation-delay:${.9 + i * .1}s"><small>${t}</small><b>${b}</b><span>${c}</span></div>`).join('')}</div>${rc}`;
  // animacije: točke na stopničkah, risanje črt, cekini
  const cnt = (el, to, ms) => { const t0 = performance.now(); const st = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e); if (k < 1) requestAnimationFrame(st); }; requestAnimationFrame(st); };
  $$('#finViz .fv-sc').forEach((e) => cnt(e, +e.dataset.to, 1100));
  const svg = box.querySelector('.fv-svg'); svg.querySelectorAll('.fv-path').forEach((e, k) => { const len = e.getTotalLength(); e.style.strokeDasharray = len; e.style.strokeDashoffset = len; e.getBoundingClientRect(); e.style.transition = `stroke-dashoffset 1.6s cubic-bezier(.4,0,.2,1) ${k * .12}s`; e.style.strokeDashoffset = 0; });
  requestAnimationFrame(() => svg.classList.add('in'));
  fireAttach(box); syncAnims();
  if (a) { setTimeout(() => cnt(box.querySelector('.fv-cn'), a.credited, 900), 900); const r = box.querySelector('.fv-rc'); r.querySelector('.fv-rc-h').onclick = () => r.classList.toggle('open'); }
  // drsnik po rundah
  const tip = box.querySelector('.fv-tip'), sc = svg.querySelector('#fvSc'), hit = svg.querySelector('.fv-hit');
  const show = (ev) => { const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * W / r.width; const i = Math.max(1, Math.min(R, Math.round((px - L) / ((W - L - Rr) / R)))); sc.setAttribute('x1', x(i)); sc.setAttribute('x2', x(i));
    tip.innerHTML = `<div class="t">RUNDA ${i}</div>` + [...P].sort((p1, p2) => p2.cum[i] - p1.cum[i]).map((p) => `<div class="r"><i style="background:${p.col}"></i><span>${esc(p.name.replace(' (avtomatsko)', ''))}${BEST[i - 1] === p.i ? ' ♛' : ''}</span><b>${p.cum[i]}</b><em class="${p.d[i - 1] >= 0 ? 'p' : 'n'}">${sgn(p.d[i - 1])}</em></div>`).join('');
    const tx = x(i) * r.width / W, ty = Math.min(...P.map((p) => y(p.cum[i]))) * r.height / H; tip.style.left = Math.max(100, Math.min(r.width - 90, tx)) + 14 + 'px'; tip.style.top = Math.max(120, ty + 14) + 'px'; tip.classList.add('on'); };
  hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', () => { tip.classList.remove('on'); sc.setAttribute('x1', -10); sc.setAttribute('x2', -10); });
}
function renderAward(v) {
  const a = v.me && v.me.award; const el = $('#finAw');
  if (!a) { el.innerHTML = ''; return; }
  el.innerHTML = a.parts.map((x) => `<div class="row"><span>${esc(x.label)}</span><b>+${x.n}</b></div>`).join('') +
    `<div class="row tot"><span>Skupaj</span><b><span class="coin">Q</span>+${a.credited}</b></div>` +
    (a.limited ? '<p class="nt">Danes so bile že 3 igre brez prijateljev, zato za to ni cekinov. Igre s prijatelji štejejo vedno.</p>' : a.solo ? '<p class="nt">Igra brez prijateljev: polovica cekinov (največ 3 take igre na dan).</p>' : '');
}
const WD = ['ned', 'pon', 'tor', 'sre', 'čet', 'pet', 'sob'];
async function renderToday() {
  const el = $('#today'); const info = S.walletInfo; if (!el || !info) return;
  const w = info.wallet || S.wallet; const nm = myName().split(' ')[0]; const dr = info.dailyResult; const day = info.today;
  // dnevne nagrade: niz 7 dni (Dan 1 do Dan 7); če niz prekineš, začneš spet pri Dan 1
  const avail = info.dailyAvail; const sToday = avail ? info.nextDaily.streak : (w.streak || 1);
  const base = new Date(day + 'T12:00:00');
  const cells = Array.from({ length: 7 }, (_, k) => { const st = k + 1; const done = st < sToday || (st === sToday && !avail); const now = st === sToday && avail;
    return `<div class="rd ${now ? 'now' : done ? 'got' : ''} ${st === 7 ? 'chest' : ''}"><small>Dan</small><b>${st}</b>${st === 7 ? '<em>zlati</em>' : ''}${done ? '<i class="ok">✓</i>' : ''}</div>`; }).join('');
  // dnevni izziv
  let top = [];
  if (MOCK) top = [{ name: 'Jaka', score: 85, user_id: 'b1' }, { name: 'Maja', score: 40, user_id: 'b3' }].concat(dr && dr.score != null ? [{ name: 'Gašper', score: dr.score, user_id: 'me' }] : []).sort((a, b) => b.score - a.score);
  else { const { data } = await sb.from('romi_daily_results').select('name,score,user_id').eq('day', day).not('score', 'is', null).order('score', { ascending: false }).limit(5); top = data || []; }
  const board = top.length ? '<div class="dl">' + top.map((t, i) => `<div class="${t.user_id === S.user.id ? 'you' : ''}"><em>${i + 1}.</em>${esc(t.name)} <b>${t.score}</b></div>`).join('') + '</div>' : '';
  const dDone = dr && dr.score != null; const myRank = dDone ? top.findIndex((t) => t.user_id === S.user.id) + 1 : 0;
  let chal;
  if (!dr) chal = `<div class="tc chal hot"><span class="badge">Še čaka nate</span><span class="mono">Dnevni izziv · ${WD[base.getDay()]} ${base.getDate()}. ${base.getMonth() + 1}.</span><h3>Ista mešanica kart za vse. Kdo jo odigra najbolje?</h3><p>Ena runda proti dvema nasprotnikoma, pribl. 5 minut. Danes imajo vsi iste karte, zato šteje samo, kako igraš.</p><div class="rw"><span>+20 odigran</span><span>+30 zmaga</span><span>+25 najboljši dneva</span></div><button class="btn pri big" id="bDaily">Sprejmem izziv</button>${board}</div>`;
  else if (!dDone) chal = `<div class="tc chal"><span class="badge off">Nedokončan</span><span class="mono">Dnevni izziv</span><h3>Danes ni šlo do konca</h3><p>Nič hudega, jutri te čaka nova mešanica kart.</p>${board}</div>`;
  else chal = `<div class="tc chal done"><span class="badge ok">Opravljeno ✓</span><span class="mono">Dnevni izziv</span><h3>Tvoj rezultat: ${dr.score} točk</h3><p>${top.length < 2 ? 'Zaenkrat še nihče drug. Povej prijateljem, naj te poskusijo premagati.' : myRank === 1 ? 'Trenutno vodiš. Če zdržiš do polnoči, dobiš še +25 cekinov.' : 'Na ' + myRank + '. mestu si. Vodi ' + esc(top[0].name) + ' s ' + top[0].score + ' točkami.'}</p>${board}</div>`;
  // dnevne naloge
  const tasks = info.tasks || []; const nDone = tasks.filter((t) => t.claimed).length; const allC = info.tasksBonus && info.tasksBonus.claimed;
  const trows = tasks.map((t) => `<div class="tk ${t.claimed ? 'claimed' : t.progress >= t.target ? 'can' : ''}"><div class="tk-t"><span>${esc(t.label)}</span><div class="bar"><i style="width:${Math.round(t.progress / t.target * 100)}%"></i></div><small>${t.progress}/${t.target}</small></div>${t.claimed ? '<span class="tk-ok">✓</span>' : t.progress >= t.target ? `<button class="btn pri" data-task="${t.key}">Poberi +${t.reward}</button>` : `<span class="tk-rw"><span class="coin">Q</span>${t.reward}</span>`}</div>`).join('');
  const tcard = `<div class="tc tasks ${allC ? 'done' : nDone < tasks.length ? 'hot2' : ''}"><span class="badge ${allC ? 'ok' : ''}">${allC ? 'Vse opravljeno ✓' : nDone + '/' + tasks.length + ' opravljeno'}</span><span class="mono">Dnevne naloge</span><p>Vsaka prinese +15, vse tri še bonus +${info.tasksBonus ? info.tasksBonus.amount : 20}. Šteje vsaka igra.</p>${trows}</div>`;
  // pozdrav
  const head = avail ? ['Ej ' + nm + ', lepo te je videt!', 'Dnevni avtomat te že čaka. Potegni ročico, potem pa pokaži kartam, kdo je šef.'] : !dr ? ['Ej ' + nm + ', a greš na današnji izziv?', 'Ista mešanica kart za vse. Danes je lahko tvoj dan.'] : !allC ? ['Dobro ti gre, ' + nm + '!', 'Še malo do vseh nalog. Vsaka igra šteje.'] : ['Šef, ' + nm + '!', 'Za danes je vse opravljeno. Jutri pridi spet na avtomat, da niz ne pade.'];
  // kampanja
  const C = S.camp || { stars: {}, total: 0 }; const NL = E.CAMPAIGN.levels.length; const won = E.CAMPAIGN.levels.filter((l) => (C.stars[l.n] || 0) > 0).length; const nextLv = campNextLv(C.stars) || NL; const nch = chOf(nextLv);
  const camp = `<div class="tc campc"><div><span class="mono">Kampanja · Poglavje ${E.chLabel(nch)} - ${esc(nch.place)} · ${esc(nch.venue)}</span><h3>${won >= NL ? 'Vsa poglavja premagana! Lovi še vse zvezdice.' : won ? 'Nivo ' + nextLv + ' te čaka: ' + esc(E.CAMPAIGN.levels[nextLv - 1].title) : 'Preizkusi se na popotovanju po krajih, od gostilne do gostilne'}</h3><p>${won}/${NL} nivojev · <b class="st">★ ${C.total}/${NL * 3}</b></p></div><button class="btn pri" id="bCamp">${won ? 'Nadaljuj kampanjo' : 'Začni kampanjo'}</button></div>`;
  el.innerHTML = `<div class="td-hi"><div><h2>${esc(head[0])}</h2><p>${head[1]}</p></div><div class="rew"><div class="rew-h"><span class="mono">Dnevni avtomat · ${w.streak || 0} ${(w.streak || 0) === 1 ? 'dan' : (w.streak || 0) === 2 ? 'dneva' : 'dni'} zapored</span>${avail ? `<button class="btn pri" id="bClaim">Zavrti avtomat</button>` : '<span class="small-note">Danes zavrteno, pridi jutri</span>'}</div><div class="rds">${cells}</div></div></div><div class="td-row">${chal}${tcard}</div>${camp}`;
  const b = $('#bDaily'); if (b) b.onclick = startDaily;
  const bc = $('#bClaim'); if (bc) bc.onclick = () => showDailyReward(info.nextDaily);
  $('#bCamp').onclick = openCampaign; hubData(); mhRender();
  $$('#today [data-task]').forEach((x) => (x.onclick = async () => { x.disabled = true; const r = await call({ action: 'claim_task', key: x.dataset.task }, { quiet: true }); if (!r) { x.disabled = false; return toast('Ni uspelo, poskusi znova', 'bad'); } coinFly(rectOf(x), $('#coinChip'), r.claim.bonus ? 8 : 4, () => setCoins(r.wallet.coins, true)); toast(r.claim.bonus ? '+15 in bonus +' + r.claim.bonus + '! Vse naloge opravljene.' : '+15 cekinov, naloga opravljena', 'ok'); loadWallet(); }));
}
/* ================= kampanja ================= */
const BOSS_BACK = { back_markec: 'Markčev hrbet', back_jozi: 'Jožin hrbet', back_darinka: 'Darinkin hrbet', back_krka: 'hrbet Krka', frame_wood: 'okvir Lesen', frame_wave: 'okvir Val', back_pivo: 'hrbet Pivo', back_lisjak: 'hrbet Lisjak', back_jama: 'hrbet Jama', back_med: 'hrbet Med', felt_gracel: 'Graclova miza', back_gracel: 'Graclov hrbet', felt_polz: 'miza Višnjanski trg', back_polz: 'hrbet Polž', felt_klet: 'miza Martinova klet', back_bic: 'hrbet Bič', felt_studenec: 'miza Studenec', back_polica: 'Romarski hrbet' };
// nagrade kampanje, ki niso zapisane pri nivoju: hrbet šefa Muljave in hrbti za vse zvezdice v vasi (enako na strežniku)
const CAMP_REW = { boss: { 50: 'back_pivo', 60: 'felt_gracel' }, boss3: { 60: 'back_gracel' }, perfect: { 2: 'back_lisjak', 4: 'back_jama', 5: 'back_med' } };
const unlList = (u) => [].concat(u || []); const unlText = (u) => unlList(u).map((x) => BOSS_BACK[x] || 'novo nagrado').join(' in ');
const ACC = { Markec: 'Markca', 'Joži': 'Joži', Darinka: 'Darinko', Florjan: 'Florjana', Gracel: 'Gracla', Gracl: 'Gracla' }; const acc = (n) => ACC[n] || n;
const chOf = (n) => E.CAMPAIGN.chapters.find((c) => n >= c.from && n <= c.to);
// po razcepu si igra zapomni, v kateri vasi si nazadnje igral, da te Nadaljuj pelje tja
const CAMP_PREF = 'romi-camp-ch';
function campNextLv(stars) { let pref = 0; try { pref = +localStorage.getItem(CAMP_PREF) || 0; } catch (_) {} return E.campNext(stars || {}, pref); }
const bossOf = (ch) => E.CAMPAIGN.levels.find((l) => l.n === ch.to);
async function loadCamp() { const r = await call({ action: 'campaign_info' }, { quiet: true }); if (r) S.camp = r; return r; }
const CAMP = { f: null, ready: false, just: 0 };
function campSend(m) { if (CAMP.f && CAMP.ready) try { CAMP.f.contentWindow.postMessage(m, '*'); } catch (_) {} }
function campData() { const C = S.camp || { stars: {} }; const nm = myName() || 'Ti'; const uid = S.user && S.user.id;
  const own = (S.wallet && S.wallet.owned) || [];
  const rwOf = (c) => { const b = E.CAMPAIGN.levels[c.to - 1]; const bi = [].concat(b.unlock || CAMP_REW.boss[b.n] || []); const out = [];
    const im = (id) => (id.startsWith('felt_') ? 'miza-' : '') + id.split('_')[1];
    if (bi.length > 1 && bi.every((x) => /^(back|felt)_/.test(x))) bi.forEach((x) => out.push({ k: 'boss', img: im(x), name: BOSS_BACK[x], got: own.includes(x) }));
    else if (bi.length) out.push({ k: 'boss', img: im(bi[0]), name: unlText(bi), got: bi.every((x) => own.includes(x)) });
    const b3 = CAMP_REW.boss3[b.n]; if (b3) out.push({ k: 'boss3', img: im(b3), name: BOSS_BACK[b3], got: own.includes(b3) });
    const pf = CAMP_REW.perfect[c.n]; if (pf) out.push({ k: 'full', img: pf.split('_')[1], name: BOSS_BACK[pf], got: own.includes(pf) }); return out; };
  const d = { ch: E.CAMPAIGN.chapters.map((c) => ({ ...c, rw: rwOf(c) })), soon: (E.CAMPAIGN.soon || {}).place || '', stars: C.stars || {}, coins: S.wallet ? S.wallet.coins : 0, me: nm, justWon: CAMP.just || 0, pref: (() => { try { return +localStorage.getItem(CAMP_PREF) || 0; } catch (_) { return 0; } })(),
    lv: E.CAMPAIGN.levels.map((l) => ({ n: l.n, ch: l.ch, t: l.title, b: l.bots, g: l.goal, c: l.coins, boss: l.boss || null, u: l.unlock || CAMP_REW.boss[l.n] ? unlText(l.unlock || CAMP_REW.boss[l.n]) : null })),
    top: (C.top || []).filter((t) => t.user_id !== uid && t.total > 0).map((t) => ({ name: t.name, stars: t.stars || {} })) };
  CAMP.just = 0; campSend({ t: 'data', d }); }
addEventListener('message', (e) => { if (!CAMP.f || e.source !== CAMP.f.contentWindow) return; const m = e.data || {};
  if (m.t === 'ready') { CAMP.ready = true; if (document.body.dataset.screen === 'camp') campData(); }
  if (m.t === 'play' && document.body.dataset.screen === 'camp') startCampaign(+m.n);
  if (m.t === 'tap') hbTop();
  if (m.t === 'back') enterLobby(); });
async function openCampaign() {
  unwake(); show('camp');
  if (!CAMP.f) { CAMP.f = $('#campF'); CAMP.f.src = 'camp.html?v=14' + (MOCK ? '&mock=1' : ''); }
  await Promise.all([loadCamp(), loadWallet()]);
  if (S.camp && S.camp.granted && S.camp.granted.length) { await loadWallet(); toast('Nova nagrada: ' + unlText(S.camp.granted) + '. Čaka te v trgovini.'); }
  if (document.body.dataset.screen === 'camp') campData();
}
async function startCampaign(n) {
  const r = await call({ action: 'campaign_start', level: n, noTimer: !(E.CAMPAIGN.levels[n - 1] || {}).boss }); if (!r || !r.room) return;
  try { const cc = chOf(n); if (cc) localStorage.setItem(CAMP_PREF, cc.n); } catch (_) {}
  unsubscribeRoom(); S.room = r.room; S.players = []; S.lastCamp = n; S.campRoom = r.room.id; S.dealtRound = 0; if (!MOCK) subscribeRoom(r.room.id, () => refreshRoom()); startGame();
}
// prvi klik namig samo pripravi (3 s), šele drugi ga porabi: tako ga mimogrede ne klikneš
function hintPrice() { const hp = $('#bHint .hp'); if (!hp) return; const n = (S.wallet && S.wallet.free_hints) || 0; const t = n > 0 ? 'zastonj ×' + n : '<span class="coin">Q</span>20'; if (hp.dataset.t !== t) { hp.dataset.t = t; hp.innerHTML = t; } }
let hintArmT; function hintArm(on) { const b = $('#bHint'); clearTimeout(hintArmT); b.classList.toggle('arm', on); const hl = b.querySelector('.hl'); if (hl) hl.textContent = on ? 'Potrdi namig' : 'Namig'; if (on) hintArmT = setTimeout(() => hintArm(false), 3000); }
$('#bHint').onclick = async () => { if (!$('#bHint').classList.contains('arm')) { hintArm(true); return; } hintArm(false); const r = await call({ action: 'hint' }); if (!r) return; if (r.free && S.wallet) { S.wallet.free_hints = r.freeLeft || 0; hintPrice(); } if (!r.hint) return toast('Ni očitne poteze. Izberi karto, ki jo vržeš.');
  S.sel = new Set(r.hint.ids); S.order = [...r.hint.ids]; render(); if (S.wallet) S.wallet.coins -= 20;
  if (r.hint.type === 'add') { const t = $(`.meld[data-mi="${r.hint.meld}"]`); if (t) t.animate([{ boxShadow: '0 0 0 0 rgba(240,195,90,.8)' }, { boxShadow: '0 0 0 16px rgba(240,195,90,0)' }], { duration: 900, iterations: 2 }); toast('Namig: dodaj izbrano karto k označeni kombinaciji', 'ok'); }
  else toast('Namig: označene karte gredo skupaj, klikni Položi', 'ok'); };
async function startDaily() {
  const r = await call({ action: 'daily_start' }); if (!r || !r.room) return;
  unsubscribeRoom(); S.room = r.room; S.players = []; if (!MOCK) subscribeRoom(r.room.id, () => refreshRoom()); startGame();
}
$('#coinChip').onclick = () => openShop();
$('#shopX').onclick = () => ($('#mShop').hidden = true);
$('#mShop').addEventListener('click', (e) => { if (e.target.id === 'mShop') $('#mShop').hidden = true; });
function openShop() { $('#shopGame').hidden = document.body.dataset.screen !== 'game'; GD.first = true; renderShop(); $('#mShop').hidden = false; }
$('#bShop').onclick = async () => { document.body.classList.remove('menu-open'); const r = await call({ action: 'wallet' }, { quiet: true }); if (r && r.wallet) S.wallet = r.wallet; openShop(); };
function shopPv(it) { return it.kind === 'felt' ? `<div class="felt-pv f-${it.id.split('_')[1]}">${cardEl('7♥').outerHTML}</div>` : it.kind === 'back' ? `<div class="card back pvc ${it.id === 'back_classic' ? '' : 'v-' + it.id.split('_')[1]}"><i class="q"></i></div>` : it.kind === 'frame' ? avHTML(myName(), COLORS[0], it.id.split('_')[1], 's' + it.id) : it.kind === 'fx' ? `<span class="fxi" data-fx="${it.id.split('_')[1]}" title="Predogled"><i class="${{ classic: 'd0', sij: 'd1', odmev: 'd2', as: 'd5' }[it.id.split('_')[1]]}">${it.id === 'fx_as' ? 'A' : ''}</i></span>` : it.kind === 'snd' ? `<span class="sndi${it.id === 'snd_classic' ? ' off' : ''}" data-osnd="${it.id.split('_')[1]}" title="Poslušaj">${[9, 20, 30, 16, 26, 12, 22].map((x) => `<i style="height:${x}px"></i>`).join('')}</span>` : `<div class="${it.id === 'face_big' ? 'fbig' : 'fcl'}">${cardEl('7♥').outerHTML}</div>`; }
function renderShop() {
  if (gdOn()) return renderGd();
  $('#mShop').classList.remove('gd-on');
  const w = S.wallet || { coins: 0, owned: ['back_classic', 'face_classic'], back: 'classic', face: 'classic', felt: 'classic' }; setCoins(w.coins);
  $('#shopList').innerHTML = SHOP.map((it, i) => { const own = w.owned.includes(it.id) || it.id.endsWith('_classic'); const eq = (w[it.kind] || 'classic') === it.id.split('_')[1];
    const head = !i || SHOP[i - 1].kind !== it.kind ? `<h3 class="sh-k">${SHOP_KIND[it.kind]}</h3>` : '';
    const pv = shopPv(it);
    const btn = eq ? '<button class="btn" disabled>Izbrano ✓</button>' : own ? `<button class="btn" data-eq="${it.id}">Izberi</button>` : it.locked ? `<button class="btn" disabled>${esc(it.locked)}</button>` : w.coins >= it.price ? `<button class="btn pri" data-buy="${it.id}">Kupi</button>` : `<button class="btn" disabled>Manjka še ${it.price - w.coins}</button>`;
    return head + `<div class="si ${eq ? 'eq' : ''}"><div class="pv">${pv}</div><b>${esc(it.name)}</b>${it.price && !own ? `<span class="pr"><span class="coin">Q</span>${it.price}</span>` : `<span class="pr" style="color:var(--pos)">${own ? 'v lasti' : ''}</span>`}${btn}</div>`; }).join('');
  fireAttach($('#shopList')); syncAnims();
  $$('#shopList [data-fx]').forEach((x) => (x.onclick = () => playFx(x.dataset.fx, rectOf(x), 44)));
  $$('#shopList [data-osnd]').forEach((x) => (x.onclick = () => { if (x.dataset.osnd === 'classic') return; if (!S.vol) return toast('Zvok imaš izklopljen. Vklopiš ga v nastavitvah.', 'bad'); audio(); playOsnd(x.dataset.osnd, true); x.classList.remove('go'); void x.offsetWidth; x.classList.add('go'); }));
  $$('#shopList [data-buy]').forEach((b) => (b.onclick = async () => { const it = SHOP.find((x) => x.id === b.dataset.buy); if (!confirm('Kupiš "' + it.name + '" za ' + it.price + ' cekinov?')) return; const r = await call({ action: 'buy', item: it.id }); if (!r) return; const r2 = await call({ action: 'equip', item: it.id }); S.wallet = (r2 || r).wallet; applyLook(S.wallet); renderShop(); if (document.body.dataset.screen === 'game' && S.view) render(); toast('Kupljeno in izbrano: ' + it.name, 'ok'); }));
  $$('#shopList [data-eq]').forEach((b) => (b.onclick = async () => { const r = await call({ action: 'equip', item: b.dataset.eq }); if (!r) return; S.wallet = r.wallet; applyLook(S.wallet); renderShop(); if (document.body.dataset.screen === 'game' && S.view) render(); }));
}

/* ================= dnevnik iger ================= */
const H_KIND = { room: 'S prijatelji', daily: 'Dnevni izziv', campaign: 'Popotovanje', live: 'V živo' };
function mockHist() { const now = Date.now(); const P = (n, s, seat) => ({ name: n, score: s, seat, id: n === 'Gašper' ? S.user.id : n.toLowerCase() });
  return [
    { id: 'h1', name: 'Petkov večer', kind: 'room', finished_at: new Date(now - 36e5 * 3).toISOString(), goal: 500, winner: 0, is_natural: true, players: [{ ...P('Gašper', 520, 0), coins: 95 }, P('Jaka', 410, 1), P('Nejc', 120, 2)], rounds: [[60, 35, -20], [45, 80, 15], [115, 40, -30], [80, 60, 45], [70, 75, 10], [90, 60, 55], [60, 60, 45]], outs: [0, 1, 0, 2, 1, 0, 0] },
    { id: 'h2', name: 'Dnevni izziv', kind: 'daily', finished_at: new Date(now - 864e5).toISOString(), goal: 9999, winner: 1, is_natural: true, players: [{ ...P('Gašper', 55, 0), coins: 20 }, P('Maja', 85, 1), P('Jaka', -40, 2), P('Nejc', 10, 3)], rounds: [[55, 85, -40, 10]], outs: [1] },
    { id: 'h3', name: 'Kampanja · 3. Pri šanku', kind: 'campaign', finished_at: new Date(now - 864e5 * 2).toISOString(), goal: 200, winner: 0, is_natural: true, players: [{ ...P('Gašper', 215, 0), coins: 40 }, P('Markec', 130, 1)], rounds: [[90, 30], [-15, 70], [140, 30]], outs: [0, 1, 0] },
    { id: 'h4', name: 'g', kind: 'room', finished_at: new Date(now - 864e5 * 4).toISOString(), goal: 500, winner: 1, is_natural: true, players: [P('Jaka', 530, 0), { ...P('Gašper', -35, 1), coins: 91 }].map((p, i) => ({ ...p, seat: i })), rounds: [[35, -15], [60, -40], [35, 40], [60, -10], [115, 65], [45, 55], [55, -10], [35, -70], [45, 10], [45, -60]], outs: null },
  ].map((x) => (x.id === 'h4' ? { ...x, winner: 0 } : x)); }
async function loadHist() {
  if (MOCK) { S.hist = mockHist(); return S.hist; }
  const { data, error } = await sb.from('romi_history').select('*').order('finished_at', { ascending: false }).limit(200);
  if (error) { S.hist = S.hist || []; return S.hist; } S.hist = data || []; return S.hist;
}
const fmtWhen = (iso) => { const d = new Date(iso); const t = new Date(); const y = new Date(Date.now() - 864e5); const hm = d.toLocaleTimeString('sl-SI', { hour: '2-digit', minute: '2-digit' }); if (d.toDateString() === t.toDateString()) return 'Danes, ' + hm; if (d.toDateString() === y.toDateString()) return 'Včeraj, ' + hm; return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear() + ', ' + hm; };
function myRes(g) { const me = g.players.find((p) => p.id === S.user.id); const order = [...g.players].sort((a, b) => b.score - a.score); return { me, place: me ? order.findIndex((p) => p === me) + 1 : 0, won: me && g.winner === me.seat, order }; }
function histMini() {
  const el = $('#hMiniBody'); if (!el) return; const L = (S.hist || []).slice(0, 3);
  if (!L.length) { el.innerHTML = '<span class="small-note">Tu se bodo pokazale tvoje odigrane igre.</span>'; return; }
  el.innerHTML = L.map((g) => { const r = myRes(g); return `<button class="hm" data-h="${g.id}"><span class="hm-p ${r.won ? 'w' : ''}">${r.place}.</span><span class="hm-n">${esc(g.name || H_KIND[g.kind])}<small>${fmtWhen(g.finished_at)} · ${g.players.length} igralci</small></span><b>${r.me ? r.me.score : ''}</b></button>`; }).join('');
  $$('#hMiniBody [data-h]').forEach((b) => (b.onclick = () => openHist(b.dataset.h)));
  hubData();
}
async function openHist(openId) {
  unwake(); document.body.classList.remove('menu-open'); show('hist'); S.histOpen = openId || null; if (openId) S.histKind = '';
  if (!S.hist) $('#hList').innerHTML = '<span class="small-note">Nalagam …</span>';
  await loadHist(); renderHist();
  if (openId) { const e = $(`#hList [data-h="${CSS.escape(openId)}"]`); if (e) e.scrollIntoView({ block: 'center' }); }
}
function renderHist() { renderHist0(); fireAttach($('#hList')); syncAnims(); const ids = (S.hist || []).filter((g) => g.id === S.histOpen).flatMap((g) => g.players.filter((p) => !p.bot).map((p) => p.id)); if (ids.length) ensureLooks(ids).then((ch) => { if (ch && document.body.dataset.screen === 'hist') renderHist(); }); }
function renderHist0() {
  const all = S.hist || []; const k = S.histKind || ''; const L = all.filter((g) => !k || g.kind === k);
  $$('#hFil button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  const mine = all.map(myRes).filter((r) => r.me); const wins = mine.filter((r) => r.won).length; const best = mine.length ? Math.max(...mine.map((r) => r.me.score)) : 0; const coins = mine.reduce((s, r) => s + (r.me.coins || 0), 0);
  $('#hSum').innerHTML = [['Odigrane igre', all.length], ['Zmage', wins], ['Najboljši rezultat', mine.length ? best : '-'], ['Prisluženi cekini', coins]].map(([l, v], i) => `<div class="hs"><small>${l}</small><b>${i === 3 ? '<span class="coin">Q</span>' : ''}${v}</b></div>`).join('');
  if (!L.length) { $('#hList').innerHTML = `<div class="hempty">${all.length ? 'V tej kategoriji še ni iger.' : 'Tu še ni nobene igre. Ko odigraš igro do konca, se pokaže tukaj z vsemi rezultati.'}</div>`; return; }
  $('#hList').innerHTML = L.map((g) => { const r = myRes(g); const open = S.histOpen === g.id; const n = g.players.length;
    const rows = (g.rounds || []).map((rd, i) => `<tr><td>${i + 1}</td>${g.players.map((p) => `<td class="${rd[p.seat] > 0 ? 'pos' : rd[p.seat] < 0 ? 'neg' : ''}">${g.outs && g.outs[i] === p.seat ? '<i class="out" title="šel ven"></i>' : ''}${rd[p.seat] > 0 ? '+' : ''}${rd[p.seat] ?? ''}</td>`).join('')}</tr>`).join('');
    const tbl = `<div class="hdet"><table class="htbl"><thead><tr><th>Runda</th>${g.players.map((p) => `<th>${avHTML(p.name, COLORS[p.seat], p.bot ? null : frameOf(p.id), 'h' + g.id + p.seat)}${esc(p.name)}${p.id === S.user.id ? ' (ti)' : ''}</th>`).join('')}</tr></thead><tbody>${rows}</tbody><tfoot><tr><td>Skupaj</td>${g.players.map((p) => `<td>${p.score}</td>`).join('')}</tr></tfoot></table>${g.outs ? '<small class="small-note"><i class="out"></i> ven v tej rundi</small>' : ''}${!g.is_natural ? '<small class="small-note">Igro je admin končal pred ciljem.</small>' : ''}</div>`;
    return `<article class="hg ${open ? 'open' : ''} ${r.won ? 'won' : ''}" data-h="${g.id}"><button class="hg-h"><span class="hg-pl"><b>${r.place || '-'}.</b><small>mesto</small></span><span class="hg-t"><b>${esc(g.name || H_KIND[g.kind])}</b><small>${fmtWhen(g.finished_at)} · <span class="kt k-${g.kind}">${H_KIND[g.kind] || ''}</span> ${g.dur_s ? ' · ' + (g.dur_s >= 3600 ? Math.floor(g.dur_s / 3600) + ' h ' + Math.round((g.dur_s % 3600) / 60) + ' min' : Math.max(1, Math.round(g.dur_s / 60)) + ' min') : ''} · ${(g.rounds || []).length} ${(g.rounds || []).length === 1 ? 'runda' : (g.rounds || []).length === 2 ? 'rundi' : (g.rounds || []).length < 5 ? 'runde' : 'rund'}</small></span><span class="hg-ps">${r.order.map((p) => `<span class="chip ${p.id === S.user.id ? 'you' : ''}"><i style="background:${COLORS[p.seat]}">${ini(p.name)}</i>${esc(p.name)} <em>${p.score}</em>${g.winner === p.seat ? ' <span class="crown">★</span>' : ''}</span>`).join('')}</span><span class="hg-c">${r.me && r.me.coins ? `<span class="coin">Q</span>+${r.me.coins}` : ''}</span><span class="hg-x">⌄</span></button>${open ? tbl : ''}</article>`; }).join('');
  $$('#hList .hg-h').forEach((b) => (b.onclick = () => { const id = b.parentElement.dataset.h; S.histOpen = S.histOpen === id ? null : id; renderHist(); }));
}
$('#btnHist').onclick = () => openHist();
$('#hMiniAll').onclick = () => openHist();
$('#histBack').onclick = () => enterLobby();
$$('#hFil button').forEach((b) => (b.onclick = () => { S.histKind = b.dataset.k; S.histOpen = null; renderHist(); }));

/* ================= lestvica ================= */
async function loadLeaderboard() {
  const el = $('#lbBody'); if (!el) return;
  let rows = [];
  if (MOCK) rows = [{ name: 'Gašper', points: 1240, games: 6, wins: 3, user_id: 'me' }, { name: 'Jaka', points: 980, games: 6, wins: 2, user_id: 'b1' }, { name: 'Nejc', points: 410, games: 3, wins: 1, user_id: 'b2' }];
  else { const { data } = await sb.from('romi_stats').select('*').order('points', { ascending: false }).limit(20); rows = data || []; }
  S.lbRows = rows; hubData(); mhRender();
  if (!rows.length) { el.innerHTML = '<span class="small-note">Še ni zaključenih iger. Štejejo samo igre, odigrane do 500 točk.</span>'; return; }
  el.innerHTML = '<ol class="lbl">' + rows.map((r, i) => `<li class="${r.user_id === S.user?.id ? 'you' : ''} ${i < 3 ? 'top' + (i + 1) : ''}"><span class="lb-rank">${i + 1}</span>${avHTML(r.name, COLORS[i % 4], frameOf(r.user_id), 'lb' + i)}<span class="lb-name">${esc(r.name)}<small>${r.games} ${r.games === 1 ? 'igra' : r.games === 2 ? 'igri' : r.games < 5 ? 'igre' : 'iger'} · ${r.wins} ${r.wins === 1 ? 'zmaga' : r.wins === 2 ? 'zmagi' : r.wins > 2 && r.wins < 5 ? 'zmage' : 'zmag'}</small></span><span class="lb-pts">${r.points}<small>točk</small></span></li>`).join('') + '</ol><p class="lb-note">Štejejo samo igre, odigrane do 500 točk.</p>';
  fireAttach(el); syncAnims(); if (!S.lbLooks) { S.lbLooks = true; ensureLooks(rows.map((r) => r.user_id)).then((ch) => { S.lbLooks = false; if (ch) loadLeaderboard(); }); }
}

window.__call = call; window.__doLay = doLay; window.__doDiscard = doDiscard; window.__render = render;

/* ================= v104: dnevnik predlogov in napak =================
   gumb v kotu (na telefonu med igro v meniju), posnetek zaslona se naredi ob kliku, obkrožiš težavo, pošlješ v bazo (romi_feedback) */
const FB = { kind: null, shot: null, raw: null, mark: null, busy: false };
function fbVis() { const b = $('#fbBtn'); if (!b) return; const sc = document.body.dataset.screen; b.hidden = !S.user || !sc || sc === 'login' || sc === 'boot'; b.classList.toggle('old', Date.now() > 1798066800000); } // NOVO 7 dni od 17. 12. 2026
function fbWarm() { if (FB.warm) return; FB.warm = true; fbLib(window).then((lib) => { if (lib.getFontEmbedCSS) return lib.getFontEmbedCSS(document.body).then((css) => { FB.font = css; }); }).catch(() => { FB.warm = false; }); }
setTimeout(() => { const go = () => S.user && fbWarm(); if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 8000 }); else go(); }, 6000);
$('#fbBtn').addEventListener('pointerenter', fbWarm); $('#fbBtn').addEventListener('focus', fbWarm);
function fbLib(win) { if (win.htmlToImage) return Promise.resolve(win.htmlToImage);
  return new Promise((ok, no) => { const s = win.document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js'; s.onload = () => (win.htmlToImage ? ok(win.htmlToImage) : no(new Error('lib'))); s.onerror = () => no(new Error('lib')); win.document.head.appendChild(s); }); }
const fbTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('čas')), ms))]);
// posnetek: kar je na zaslonu (pri kampanji vsebina okvirja s kampanjo), največ 1280 px širine
async function fbCapture() { const f = $('#campF'); const inCamp = document.body.dataset.screen === 'camp' && f && f.contentWindow;
  const win = inCamp ? f.contentWindow : window, doc = win.document, w = win.innerWidth, hgt = win.innerHeight;
  const lib = await fbLib(win);
  const k = Math.max(.5, Math.min(window.devicePixelRatio || 1, 2000 / w)); const opt = { quality: .86, pixelRatio: k, width: w, height: hgt, backgroundColor: '#0b0909',
    style: { transform: 'none' }, ...(!inCamp && FB.font ? { fontEmbedCSS: FB.font } : {}), filter: (n) => !(n.classList && (n.classList.contains('fb-btn') || n.classList.contains('fb-dr') || n.classList.contains('fb-big') || n.id === 'toast')) };
  let s; try { s = await fbTimeout(lib.toJpeg(doc.body, opt), 9000); } catch (_) { s = await fbTimeout(lib.toJpeg(doc.body, { ...opt, skipFonts: true }), 7000); }
  // strežnik sprejme do 2,5 MB; če je slika prevelika, jo zmanjšamo
  if (s && s.length > 2300000) s = await fbTimeout(lib.toJpeg(doc.body, { ...opt, quality: .72, pixelRatio: k * .75 }), 9000);
  return s; }
function fbCtx() { const v = S.view || {}; const sc = document.body.dataset.screen; const ver = ((document.querySelector('script[src*="app.js"]') || {}).src || '').match(/v=(\d+)/);
  const ua = navigator.userAgent; const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /Firefox\//.test(ua) ? 'Firefox' : 'brskalnik';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'drugo';
  return { screen: sc, room: S.room ? S.room.name : null, round: sc === 'game' ? v.round || null : null, phase: sc === 'game' ? v.phase || null : null, campaign: v.campaign || null, ver: ver ? 'v' + ver[1] : null, device: br + ' na ' + os, size: innerWidth + 'x' + innerHeight, mob: document.body.classList.contains('mob'),
    log: sc === 'game' && v.log ? v.log.slice(-12).map((x) => x.m) : null, net: netSum(), snw: SNW.on || SNW.err || SNW.stall ? { on: SNW.on, err: SNW.err || 0, stall: SNW.stall || 0, msg: SNW.errMsg || null } : null }; }
function fbCtxChips(c) { const L = { lobby: 'Sobe', hist: 'Zgodovina', camp: 'Kampanja', create: 'Soba', game: 'Igra', resume: 'Shranjene igre' };
  return [L[c.screen] || c.screen, c.room, c.round ? 'Runda ' + c.round : null, c.device, c.ver, c.log ? 'zadnjih ' + c.log.length + ' potez' : null].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join(''); }
function fbShotShow() { const s = $('#fbShot'); s.querySelectorAll('img').forEach((i) => i.remove()); const w = s.querySelector('.fb-wait');
  if (FB.shot) { const im = new Image(); im.src = FB.shot; s.prepend(im); w.hidden = true; } else { w.hidden = false; w.textContent = FB.busy ? 'Delam posnetek …' : 'Posnetka ni bilo mogoče narediti. Pošlješ lahko tudi brez njega.'; } }
async function fbOpen() { if ($('#fbDr').classList.contains('on')) return; document.body.classList.remove('menu-open'); FB.busy = true; FB.kind = null; FB.shot = null; FB.raw = null; FB.mark = null; FB.ctx = fbCtx();
  $$('.fb-kind').forEach((k) => k.classList.remove('on')); $('#fbTxt').value = ''; $('#fbTxt2').value = ''; $('#fbExp').hidden = true; $('#fbTog').classList.add('on'); $('#fbShot').classList.remove('off');
  $('#fbForm').hidden = false; $('#fbThx').classList.remove('on'); const sb = $('#fbSend'); sb.className = 'fb-send'; sb.textContent = 'Pošlji'; fbCheck(); $('#fbCtx').innerHTML = fbCtxChips(FB.ctx);
  // v111: okno se odpre takoj, posnetek nastaja v ozadju (okno in gumb na posnetku nista vidna)
  fbShotShow(); $('#fbDr').classList.add('on'); $('#fbDr').setAttribute('aria-hidden', 'false'); setTimeout(() => $('#fbTxt').focus({ preventScroll: true }), 350);
  const my = FB.cap = new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0))).then(fbCapture).then((x) => x, (e) => { console.warn('posnetek', e && e.message); return null; });
  const shot = await my; if (FB.cap !== my) return; FB.raw = shot; FB.shot = shot; FB.busy = false; FB.cap = null; fbShotShow();
  const s = $('#fbShot'); s.classList.remove('snap'); void s.offsetWidth; s.classList.add('snap'); }
function fbClose() { $('#fbDr').classList.remove('on'); $('#fbDr').setAttribute('aria-hidden', 'true'); $('#fbBig').hidden = true; }
function fbCheck() { $('#fbSend').disabled = !(FB.kind && $('#fbTxt').value.trim().length > 2); }
$('#fbBtn').onclick = fbOpen; $('#btnFbT').onclick = fbOpen; $('#bFb').onclick = fbOpen; $('#fbX').onclick = fbClose; $('#fbBack').onclick = fbClose; $('#fbTxt').oninput = fbCheck;
$('#fbKinds').onclick = (e) => { const b = e.target.closest('.fb-kind'); if (!b) return; FB.kind = b.dataset.k; $$('.fb-kind').forEach((k) => k.classList.toggle('on', k === b));
  $('#fbL1').textContent = FB.kind === 'napaka' ? 'Kaj se je zgodilo?' : FB.kind === 'predlog' ? 'Kaj bi dodal ali spremenil?' : 'Povej, kar ti leži na duši'; $('#fbExp').hidden = FB.kind !== 'napaka'; fbCheck(); $('#fbTxt').focus({ preventScroll: true }); };
$('#fbTog').onclick = () => { const t = $('#fbTog'); t.classList.toggle('on'); $('#fbShot').classList.toggle('off', !t.classList.contains('on')); };
// risanje: posnetek se pokaže cel (prilagodi se zaslonu), čez njega je platno v isti velikosti
$('#fbShot').onclick = () => { if (!FB.raw || !$('#fbTog').classList.contains('on')) return; const big = $('#fbBig'), bw = $('#fbBW'), im = $('#fbBI'), cv = $('#fbBC');
  im.onload = () => { const nw = im.naturalWidth, nh = im.naturalHeight; const mw = innerWidth - 32, mh = innerHeight - 160; const k = Math.min(mw / nw, mh / nh); bw.style.width = Math.round(nw * k) + 'px'; bw.style.height = Math.round(nh * k) + 'px';
    cv.width = nw; cv.height = nh; const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, nw, nh); if (FB.mark) { const m = new Image(); m.onload = () => ctx.drawImage(m, 0, 0); m.src = FB.mark; } };
  im.src = FB.raw; big.hidden = false; };
(() => { const cv = $('#fbBC'); let d = false, last = null; const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', (e) => { d = true; last = pos(e); cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!d) return; const p = pos(e), ctx = cv.getContext('2d'); ctx.strokeStyle = '#f0c35a'; ctx.lineWidth = Math.max(4, cv.width / 220); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = 'rgba(240,195,90,.8)'; ctx.shadowBlur = 6; ctx.beginPath(); ctx.moveTo(last[0], last[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); last = p; });
  ['pointerup', 'pointercancel'].forEach((t) => cv.addEventListener(t, () => (d = false))); })();
$('#fbClr').onclick = () => { const cv = $('#fbBC'); cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); };
$('#fbOk').onclick = () => { const cv = $('#fbBC'), im = $('#fbBI'); FB.mark = cv.toDataURL('image/png');
  const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const c = o.getContext('2d'); c.drawImage(im, 0, 0); c.drawImage(cv, 0, 0); FB.shot = o.toDataURL('image/jpeg', .8); $('#fbBig').hidden = true; fbShotShow(); };
$('#fbSend').onclick = async () => { const b = $('#fbSend'); if (b.disabled || b.classList.contains('ok')) return; b.disabled = true;
  if (FB.cap && $('#fbTog').classList.contains('on')) { b.textContent = 'Končujem posnetek …'; await Promise.race([FB.cap, new Promise((ok) => setTimeout(ok, 5000))]); b.textContent = 'Pošlji'; }
  const shot = $('#fbTog').classList.contains('on') ? FB.shot : null;
  let r = null; try { r = await api({ action: 'feedback', kind: FB.kind, text: $('#fbTxt').value.trim(), expected: $('#fbExp').hidden ? '' : $('#fbTxt2').value.trim(), ctx: FB.ctx, shot }); } catch (e) { toast(e.message, 'bad'); b.disabled = false; return; }
  if (!r || !r.ok) { toast('Pošiljanje ni uspelo. Poskusi še enkrat.', 'bad'); b.disabled = false; return; }
  b.disabled = false; b.classList.add('ok'); const br = b.getBoundingClientRect(), t = ($('#fbBtn').getClientRects().length ? $('#fbBtn') : $('#btnFbT')).getBoundingClientRect(); const p = document.createElement('div'); p.className = 'fb-plane'; p.innerHTML = '<svg viewBox="0 0 24 24"><path d="M2 11 22 3l-6 19-4-8z"/></svg>'; document.body.appendChild(p);
  const tx = t.width ? t.left + t.width / 2 : 40, ty = t.height ? t.top : innerHeight - 60;
  p.animate([{ left: br.left + br.width / 2 - 17 + 'px', top: br.top - 17 + 'px', transform: 'rotate(0) scale(1)', opacity: 1 }, { left: (br.left + tx) / 2 + 'px', top: Math.min(br.top, ty) - 140 + 'px', transform: 'rotate(-20deg) scale(1.3)', opacity: 1, offset: .5 }, { left: tx - 17 + 'px', top: ty + 'px', transform: 'rotate(-40deg) scale(.4)', opacity: 0 }], { duration: 1100, easing: 'cubic-bezier(.4,0,.2,1)' }).onfinish = () => p.remove();
  setTimeout(() => { $('#fbForm').hidden = true; $('#fbThx').classList.add('on'); }, 650); };
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!$('#fbBig').hidden) { $('#fbBig').hidden = true; return; } if ($('#fbDr').classList.contains('on')) fbClose(); });
fbVis();

/* ================= v108: garderoba (trgovina na računalniku) =================
   zgoraj pahljača sekcij, v sredini vrtiljak, desno nakup, spodaj kaj trenutno nosiš; na telefonu ostane stari seznam */
const GD = { cat: 'back', idx: 0, first: true, ac: null, busy: false };
const GD_CATS = [['back', 'Hrbti kart', '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="12" r="3"/>'], ['felt', 'Mize', '<rect x="2" y="6" width="20" height="12" rx="6"/><path d="M9 12h6"/>'], ['frame', 'Okvirji', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>'], ['fx', 'Učinki', '<path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>'], ['snd', 'Zvoki', '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/>'], ['face', 'Karte', '<rect x="3" y="5" width="11" height="15" rx="2"/><rect x="10" y="3" width="11" height="15" rx="2"/>']];
const GD_SLOT = { back: 'Hrbet', felt: 'Miza', frame: 'Okvir', fx: 'Učinek', snd: 'Zvok', face: 'Karte' };
const GD_DESC = { back: 'Hrbet tvojih kart. Vidijo ga vsi za mizo, ko držiš karte.', felt: 'Tvoja miza. Vidiš jo samo ti, vsak soigralec igra na svoji.', frame: 'Obroč okrog tvojega imena. Vidijo ga vsi za mizo.', fx: 'Kaj se zgodi, ko položiš prvo kombinacijo.', snd: 'Zvok, ko položiš prvo kombinacijo. Slišijo ga vsi za mizo.', face: 'Kako izgledajo tvoje karte. To vidiš samo ti.' };
const GD_NEW = ['snd_surprise'];
// garderoba je trgovina povsod; na telefonu dobi svojo postavitev (razred gd-m)
function gdOn() { return true; }
function gdM() { return innerWidth <= 900 || document.body.classList.contains('mob'); }
function gdW() { return S.wallet || { coins: 0, owned: ['back_classic', 'face_classic'], back: 'classic', face: 'classic', felt: 'classic' }; }
const gdOwn = (it) => gdW().owned.includes(it.id) || it.id.endsWith('_classic');
const gdEq = (it) => (gdW()[it.kind] || 'classic') === it.id.split('_')[1];
const gdLk = (it) => it.locked && !gdOwn(it);
const gdRar = (it) => it.locked ? ['Šefovski', '#ff8f6b'] : !it.price ? ['Osnovno', '#9aa3a4'] : it.price <= 300 ? ['Navaden', '#9aa3a4'] : it.price <= 500 ? ['Redek', '#46BEC5'] : it.price <= 900 ? ['Epski', '#b28cf0'] : ['Legendaren', '#f0c35a'];
const gdList = () => SHOP.filter((x) => x.kind === GD.cat);
function renderGd() { const m = $('#mShop'); m.classList.add('gd-on'); m.classList.toggle('gd-m', gdM()); setCoins(gdW().coins);
  if (!$('#gd')) $('#shopList').insertAdjacentHTML('afterend', '<div class="gd" id="gd"><div class="gd-fan" id="gdFan"></div><div class="gd-stage"><div class="gd-fw"><div class="gd-flow" id="gdFlow"></div><button class="gd-nav l" id="gdL" aria-label="Nazaj">‹</button><button class="gd-nav r" id="gdR" aria-label="Naprej">›</button></div><div class="gd-info" id="gdInfo"></div></div><div class="gd-load" id="gdLoad"></div></div>') || gdBind();
  gdFan(); gdFlow(GD.first); GD.first = false; gdLoad(); }
function gdFan() { const R = [-9, -5, -1, 3, 7, 11];
  $('#gdFan').innerHTML = GD_CATS.map(([k, n, ic], j) => { const all = SHOP.filter((x) => x.kind === k); return `<button class="gd-tab ${k === GD.cat ? 'on' : ''}" data-k="${k}" style="--r:${R[j]}deg"><svg viewBox="0 0 24 24">${ic}</svg><b>${n}</b><small>${all.filter(gdOwn).length}/${all.length}</small></button>`; }).join(''); }
function gdFlow(first) { const L = gdList(), fl = $('#gdFlow'); fl.querySelectorAll('.gd-cv').forEach((x) => x.remove());
  L.forEach((it, j) => { const d = document.createElement('div'); d.className = 'gd-cv k-' + it.kind + (gdLk(it) ? ' lk' : ''); d.dataset.j = j; d.innerHTML = `<div class="gd-card"><div class="gd-pv">${shopPv(it)}</div>${gdLk(it) ? '<span class="gd-lkb">ZAKLENJENO</span>' : ''}<span class="gd-stamp">V LASTI</span></div>`; fl.appendChild(d); });
  if (first) GD.idx = Math.max(0, L.findIndex(gdEq)); GD.idx = Math.min(GD.idx, L.length - 1);
  fireAttach(fl); syncAnims(); gdPlace(true); }
function gdPlace(quiet) { const L = gdList(), mm = gdM(), gs = mm ? (innerHeight >= 880 ? 1.38 : innerHeight >= 780 ? 1.24 : innerHeight >= 700 ? 1.06 : .86) : 1, sp = mm ? Math.min(innerWidth * .37, Math.max(96, innerWidth * .3) * gs) : Math.min(170, Math.max(120, innerWidth * .1)), far = mm ? 2 : 3;
  $('#gdFlow').style.setProperty('--gs', gs);
  $$('#gdFlow .gd-cv').forEach((d) => { const o = +d.dataset.j - GD.idx, a = Math.abs(o); d.classList.toggle('c', !o);
    d.style.transform = `translateX(${o * sp}px) translateZ(${-a * 120}px) rotateY(${!o ? 0 : o > 0 ? -38 : 38}deg) scale(${!o ? 1.06 : 1})`; d.style.opacity = a > far ? 0 : 1 - a * (mm ? .3 : .18); d.style.zIndex = 50 - a; d.style.pointerEvents = a > far ? 'none' : ''; d.style.setProperty('--rc', gdRar(L[+d.dataset.j])[1]); });
  $('#mShop .modal-in').style.setProperty('--rc', gdRar(L[GD.idx])[1]); gdInfo(); if (!quiet) gdTick(); }
function gdInfo() { const L = gdList(), it = L[GD.idx], w = gdW(), [rn, rc] = gdRar(it), lk = gdLk(it), own = gdOwn(it), e = gdEq(it);
  const desc = lk ? 'Tega ne kupiš. ' + it.locked + '.' : it.note || GD_DESC[it.kind];
  let b; if (lk) b = '<button class="gd-big no" disabled>Zaklenjeno</button>'; else if (e) b = '<button class="gd-big on" disabled>✓ Uporabljaš</button>'; else if (own) b = '<button class="gd-big use" id="gdAct">Uporabi</button>';
  else if (w.coins < it.price) b = `<button class="gd-big no" disabled>Manjka še ${it.price - w.coins} cekinov</button><div class="gd-prog"><i style="width:${w.coins / it.price * 100}%"></i></div>`;
  else b = `<button class="gd-big buy" id="gdAct"><span class="coin">Q</span>Kupi za ${it.price}</button>`;
  $('#gdInfo').innerHTML = `<div class="gd-tags"><span class="gd-rar" style="--rc:${rc}">${rn}</span>${GD_NEW.includes(it.id) ? '<span class="gd-rar" style="--rc:#46BEC5">Novo</span>' : ''}${own && !it.id.endsWith('_classic') ? '<span class="gd-own">✓ v lasti</span>' : ''}</div><h3>${esc(it.name)}</h3><p>${esc(desc)}</p>${b}<div class="gd-dots">${L.map((_, j) => `<i class="${j === GD.idx ? 'on' : ''}"></i>`).join('')}</div>${['snd', 'fx'].includes(it.kind) && it.id.indexOf('_classic') < 0 ? `<p class="gd-hint">${gdM() ? 'Tapni' : 'Klikni'} kartico v sredini za ${it.kind === 'snd' ? 'poslušanje' : 'predogled'}.</p>` : ''}`;
  const a = $('#gdAct'); if (a) a.onclick = () => gdAct(it, own); }
async function gdAct(it, own) { if (GD.busy) return; GD.busy = true; const cv = $(`#gdFlow .gd-cv[data-j="${GD.idx}"]`);
  try {
    if (!own) { const from = gdW().coins; const r = await call({ action: 'buy', item: it.id }); if (!r) return; const r2 = await call({ action: 'equip', item: it.id }); S.wallet = (r2 || r).wallet; applyLook(S.wallet);
      gdCoins(cv); gdRoll(from, S.wallet.coins); const s = cv && cv.querySelector('.gd-stamp'); if (s) { s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); }
      gdChime(); gdInfo(); await new Promise((ok) => setTimeout(ok, 1250)); if (s) s.classList.remove('go'); gdFan(); gdLoad(it.kind); toast('Kupljeno in že v uporabi: ' + it.name, 'ok'); }
    else { const r = await call({ action: 'equip', item: it.id }); if (!r) return; S.wallet = r.wallet; applyLook(S.wallet); if (it.kind === 'felt' && campFelt()) toast('Shranjeno. V kampanji mizo izbere poglavje.', 'ok'); gdInfo(); gdLoad(it.kind); gdTick(1200); }
    if (document.body.dataset.screen === 'game' && S.view) render();
  } finally { GD.busy = false; } }
function gdLoad(pulse) { const w = gdW();
  $('#gdLoad').innerHTML = '<span class="gd-lt">Trenutno nosiš</span>' + Object.keys(GD_SLOT).map((k) => { const it = SHOP.find((x) => x.kind === k && x.id.split('_')[1] === (w[k] || 'classic')) || SHOP.find((x) => x.id === k + '_classic');
    return `<button class="gd-ls k-${k} ${k === GD.cat ? 'cur' : ''} ${pulse === k ? 'pulse' : ''}" data-k="${k}"><span class="t">${GD_SLOT[k]}</span><span class="m">${shopPv(it).replace(/data-(fx|osnd)="/g, 'data-x$1="')}</span><b>${esc(it.name)}</b></button>`; }).join('');
  fireAttach($('#gdLoad')); syncAnims(); }
function gdGo(n) { const L = gdList(); const i = Math.max(0, Math.min(L.length - 1, n)); if (i === GD.idx) return; GD.idx = i; gdPlace(); }
function gdCat(k) { if (k === GD.cat) return; GD.cat = k; gdFan(); gdFlow(true); gdLoad(); if (gdM()) { const t = $('#gdFan .gd-tab.on'); if (t) t.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } }
function gdPreview(cv) { const f = cv.querySelector('[data-fx]'), s = cv.querySelector('[data-osnd]');
  if (f) playFx(f.dataset.fx, rectOf(f), 70);
  if (s && s.dataset.osnd !== 'classic') { if (!S.vol) return toast('Zvok imaš izklopljen. Vklopiš ga v nastavitvah.', 'bad'); audio(); playOsnd(s.dataset.osnd, true); s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); } }
function gdTick(f) { if (!S.vol) return; const c = audio(); if (!c) return; try { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f || 1800; g.gain.setValueAtTime(.022, c.currentTime); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + .045); o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + .05); } catch (_) {} }
function gdChime() { if (!S.vol) return; const c = audio(); if (!c) return; [1320, 1760, 2640].forEach((f, i) => { try { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * .07; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .35); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + .4); } catch (_) {} }); }
function gdRoll(from, to) { const n = $('#shopN'), t0 = performance.now(); const st = (t) => { const p = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - p, 3); n.textContent = Math.round(from + (to - from) * e); if (p < 1) requestAnimationFrame(st); else setCoins(to); }; requestAnimationFrame(st);
  const c = n.closest('.coinchip'); c.classList.remove('gd-hit'); void c.offsetWidth; c.classList.add('gd-hit'); }
function gdCoins(to) { const fr = $('#shopN').closest('.coinchip'); if (!fr || !to) return; const a = fr.getBoundingClientRect(), b = to.getBoundingClientRect();
  for (let k = 0; k < 8; k++) { const c = document.createElement('span'); c.className = 'coin gd-fly'; c.textContent = 'Q'; document.body.appendChild(c);
    const sx = a.left + a.width / 2, sy = a.top + a.height / 2, ex = b.left + b.width / 2 + (Math.random() - .5) * b.width * .5, ey = b.top + b.height / 2 + (Math.random() - .5) * b.height * .3, mx = (sx + ex) / 2 + (Math.random() - .5) * 140, my = Math.min(sy, ey) - 60 - Math.random() * 60;
    c.animate([{ left: sx + 'px', top: sy + 'px', transform: 'scale(.6)', opacity: 0 }, { offset: .15, opacity: 1 }, { left: mx + 'px', top: my + 'px', transform: 'scale(1.15)' }, { left: ex + 'px', top: ey + 'px', transform: 'scale(.5)', opacity: 0 }], { duration: 780, delay: k * 55, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'both' }).onfinish = () => c.remove(); } }
function gdBind() { const fl = $('#gdFlow'); let x0 = null, i0 = 0, moved = 0;
  $('#gdL').onclick = () => gdGo(GD.idx - 1); $('#gdR').onclick = () => gdGo(GD.idx + 1);
  $('#gdFan').onclick = (e) => { const b = e.target.closest('.gd-tab'); if (b) gdCat(b.dataset.k); };
  $('#gdLoad').onclick = (e) => { const b = e.target.closest('.gd-ls'); if (b) gdCat(b.dataset.k); };
  fl.addEventListener('pointerdown', (e) => { if (e.target.closest('.gd-nav') || e.button) return; x0 = e.clientX; i0 = GD.idx; moved = 0; });
  addEventListener('pointermove', (e) => { if (x0 === null) return; const dx = e.clientX - x0; moved = Math.max(moved, Math.abs(dx)); if (moved > 6) fl.classList.add('drag'); const n = i0 - Math.round(dx / (gdM() ? 72 : 120)); if (n !== GD.idx) gdGo(n); });
  addEventListener('pointerup', (e) => { if (x0 === null) return; fl.classList.remove('drag'); if (moved < 6) { const cv = e.target.closest && e.target.closest('.gd-cv'); if (cv) { const j = +cv.dataset.j; if (j === GD.idx) gdPreview(cv); else gdGo(j); } } x0 = null; });
  fl.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaX) + Math.abs(e.deltaY) < 8 || fl.lock) return; fl.lock = 1; gdGo(GD.idx + ((Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1)); setTimeout(() => (fl.lock = 0), 140); }, { passive: false });
  addEventListener('keydown', (e) => { if ($('#mShop').hidden || !$('#mShop').classList.contains('gd-on') || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); gdGo(GD.idx + (e.key === 'ArrowRight' ? 1 : -1)); }
    else if (e.key === 'Escape') { e.stopImmediatePropagation(); $('#mShop').hidden = true; } }, true);
  addEventListener('resize', () => { if ($('#mShop').hidden) return; $('#mShop').classList.toggle('gd-m', gdM()); gdPlace(true); }); }

/* ================= v118: Graclova miza, ki se odziva na igro (samo računalnik; slike se naložijo le igralcu s to mizo) ================= */
const GT = { el: null, drift: 0, hotT: 0 };
const GT_SP = [[150, 145, 1], [168, 127, 0], [65, 65, 0], [63, 64, 1], [135, 127, 1], [136, 133, 0], [144, 111, 1], [59, 57, 0], [127, 102, 0], [108, 85, 1], [63, 62, 1], [141, 137, 0], [61, 61, 0], [61, 62, 1]].map(([w, h, g], i) => ({ u: 'backs/gr/s' + i + '.webp', w, h, g }));
const gtR = (a, b) => a + Math.random() * (b - a), gtPick = (l) => l[Math.floor(Math.random() * l.length)];
const gtList = (gold, big) => GT_SP.filter((s) => !!s.g === !!gold && (big ? s.w < 150 : s.w < 100));
function gtOn() { const b = document.body.classList; return b.contains('t-gracel') && !b.contains('mob') && document.body.dataset.screen === 'game'; }
function gtEnsure() { const tb = $('.game .table'); if (!tb) return null; let el = tb.querySelector(':scope > .gtb');
  if (!gtOn()) { if (el) { el.remove(); const c = tb.querySelector('.center'); if (c) { c.style.removeProperty('--gcx'); c.style.removeProperty('--gcy'); c.style.transition = ''; } GT.key = ''; GT.cy = undefined; } clearInterval(GT.drift); GT.drift = 0; GT.el = null; return null; }
  if (!el) { el = document.createElement('div'); el.className = 'gtb'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<img class="gt-base" src="backs/gr/base.webp" alt=""><div class="gt-halo"><img src="backs/gr/halo.webp" alt=""></div><img class="gt-rim" src="backs/gr/rim.webp" alt=""><i class="gt-sweep"></i><div class="gt-fx"></div>'; tb.insertBefore(el, tb.firstChild); }
  GT.el = el; if (!GT.drift) GT.drift = setInterval(gtDrift, 2600); return el; }
// položaj elementa na mizi v odstotkih sloja (sloj sega malo čez mizo, zato premik)
function gtPos(el) { const tb = $('.game .table'); if (!el || !tb) return [50, 50]; let x = el.offsetWidth / 2, y = el.offsetHeight / 2, n = el, k = 0; while (n && n !== tb && k++ < 12) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; } if (n !== tb) return [50, 50];
  const W = tb.offsetWidth, H = tb.offsetHeight; return [(x + W * .02) / (W * 1.04) * 100, (y + H * .068) / (H * 1.136) * 100]; }
function gtSpark(list, x, y, k) { const fx = GT.el && GT.el.querySelector('.gt-fx'); if (!fx || !list.length) return null; const s = gtPick(list), im = document.createElement('img'); im.src = s.u; im.alt = ''; const q = (k || 1) * (GT.el.offsetWidth / 1060);
  im.style.cssText = `width:${s.w * .5 * q}px;left:${x}%;top:${y}%;margin:${-s.h * .25 * q}px 0 0 ${-s.w * .25 * q}px`; fx.appendChild(im); return im; }
function gtDrift() { if (document.hidden || !GT.el || !GT.el.isConnected || RM()) return; const im = gtSpark(gtList(Math.random() > .75), gtR(14, 86), gtR(18, 82), .55); if (!im) return;
  im.animate([{ opacity: 0, transform: 'translate(0,0) scale(.6)' }, { opacity: .5, offset: .35 }, { opacity: 0, transform: `translate(${gtR(-40, 40)}px,${gtR(-30, -60)}px) scale(1)` }], { duration: gtR(4000, 7000), easing: 'ease-in-out' }).onfinish = () => im.remove(); }
function gtBurst(x, y, n, gold, spread) { for (let i = 0; i < n; i++) { const im = gtSpark(gtList(gold), x, y, gtR(.45, .7)); if (!im) return; const an = gtR(0, 6.28), d = gtR(spread * .4, spread);
  im.animate([{ opacity: 0, transform: 'translate(0,0) scale(.3) rotate(0)' }, { opacity: 1, offset: .2 }, { opacity: 0, transform: `translate(${Math.cos(an) * d}px,${Math.sin(an) * d * .7}px) scale(1.1) rotate(${gtR(-60, 60)}deg)` }], { duration: gtR(900, 1500), delay: i * 25, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => im.remove(); } }
const gtCls = (el, c, ms) => { if (!el) return; el.classList.remove(c); void el.offsetWidth; el.classList.add(c); if (ms) setTimeout(() => el.classList.remove(c), ms); };
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// posamezni odzivi mize; o = { at: [x%, y%] } kjer je smiselno
function gtEv(name, o) { const el = GT.el; if (!el || !el.isConnected) return; o = o || {}; const at = o.at || [50, 50], halo = el.querySelector('.gt-halo'), fx = el.querySelector('.gt-fx');
  if (name === 'lay') gtBurst(at[0], at[1], 6, false, 70);
  else if (name === 'add') gtBurst(at[0], at[1], 3, false, 46);
  else if (name === 'joker') { gtBurst(at[0], at[1], 5, true, 56); gtCls(el, 'g-vio', 1500); }
  else if (name === 'pile') { gtCls(halo, 'g-pull', 1000); for (let i = 0; i < 6; i++) { const an = gtR(0, 6.28), d = gtR(110, 170), im = gtSpark(gtList(false), at[0], at[1], .6); if (!im) break; im.animate([{ opacity: 0, transform: `translate(${Math.cos(an) * d}px,${Math.sin(an) * d * .6}px) scale(1)` }, { opacity: 1, offset: .4 }, { opacity: 0, transform: 'translate(0,0) scale(.2)' }], { duration: 900, delay: i * 30, easing: 'cubic-bezier(.5,0,.8,.4)' }).onfinish = () => im.remove(); } }
  else if (name === 'discard') { const r = document.createElement('i'); r.className = 'gt-ring'; r.style.left = at[0] + '%'; r.style.top = at[1] + '%'; fx.appendChild(r); setTimeout(() => r.remove(), 1000); }
  else if (name === 'open') { gtCls(el, 'g-surge', 1200); gtBurst(at[0], at[1], 8, false, 90); }
  else if (name === 'deal') gtCls(el, 'g-sweep', 2300);
  else if (name === 'win') { gtCls(el, 'g-flash', 1900); gtCls(halo, 'g-flare', 1400); for (let i = 0; i < 9; i++) { const im = gtSpark(gtList(true), at[0] + gtR(-8, 8), at[1] - 4, gtR(.45, .65)); if (!im) break; im.animate([{ opacity: 0, transform: 'translateY(0)' }, { opacity: .9, offset: .25 }, { opacity: 0, transform: `translate(${gtR(-30, 30)}px,${gtR(-160, -240)}px)` }], { duration: gtR(1500, 2200), delay: i * 90, easing: 'cubic-bezier(.2,.6,.3,1)' }).onfinish = () => im.remove(); } }
  else if (name === 'gamewin') { gtCls(el, 'g-flash', 1900); gtCls(el, 'g-sweep', 2300); gtCls(halo, 'g-flare', 1400); [[22, 30], [78, 30], [50, 50], [26, 72], [74, 72]].forEach(([x, y], i) => setTimeout(() => gtBurst(x, y, 7, i % 2 === 0, 110), i * 260)); } }
// kupček in odložene stojijo pokonci, krog pa leži na nagnjeni mizi. Zato izmerimo, kje se krog vidi na zaslonu, in kupčka premaknemo točno v njegovo sredino (za vsako velikost zaslona posebej).
function gtCentre(n) { const tb = $('.game .table'), g = GT.el, c = tb && tb.querySelector('.center'); if (!g || !g.isConnected || !c || !T3D() || tb.classList.contains('top3')) return;
  const p = document.createElement('i'); p.style.cssText = 'position:absolute;width:0;height:0'; g.appendChild(p); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k < 36; k++) { const an = k / 36 * 6.2832; p.style.left = (792 + Math.cos(an) * 189) / 1586 * 100 + '%'; p.style.top = (499 + Math.sin(an) * 189) / 992 * 100 + '%'; const b = p.getBoundingClientRect(); x0 = Math.min(x0, b.left); x1 = Math.max(x1, b.left); y0 = Math.min(y0, b.top); y1 = Math.max(y1, b.top); } p.remove();
  const d = $('#pDeck'), s = $('#disStack') && $('#disStack').parentElement; if (!d || !s) return; const A = d.getBoundingClientRect(), B = s.getBoundingClientRect(); if (!A.width || !B.width) return;
  const dx = (x0 + x1) / 2 - (Math.min(A.left, B.left) + Math.max(A.right, B.right)) / 2, dy = (y0 + y1) / 2 - (Math.min(A.top, B.top) + Math.max(A.bottom, B.bottom)) / 2;
  if ((Math.abs(dx) < .5 && Math.abs(dy) < .5) || n > 5) { c.style.transition = ''; return; }
  const kx = (tb.getBoundingClientRect().width / tb.offsetWidth) || 1; GT.cx = (GT.cx || 0) + dx / kx; GT.cy = (GT.cy === undefined ? tb.offsetHeight * .018 : GT.cy) + dy / .66;
  c.style.transition = 'none'; c.style.setProperty('--gcx', GT.cx.toFixed(1) + 'px'); c.style.setProperty('--gcy', GT.cy.toFixed(1) + 'px'); requestAnimationFrame(() => gtCentre(n + 1)); }
function gtFit() { const tb = $('.game .table'); if (!tb || !GT.el) return; const key = tb.style.getPropertyValue('--tw') + '|' + tb.style.getPropertyValue('--th') + '|' + innerWidth + 'x' + innerHeight; if (key === GT.key && GT.cy !== undefined) return;
  if (tb.classList.contains('top3')) return; GT.key = key; GT.cx = 0; GT.cy = undefined; const c = tb.querySelector('.center'); if (c) { c.style.transition = 'none'; c.style.removeProperty('--gcx'); c.style.removeProperty('--gcy'); } clearTimeout(GT.ct); setTimeout(() => gtCentre(0), 80); GT.ct = setTimeout(() => gtCentre(0), 1700);
  if (!GT.te) { GT.te = 1; tb.addEventListener('transitionend', (e) => { if (e.target === tb && GT.el) { GT.key = ''; setTimeout(gtFit, 60); } }); } }
// stanje (kdo je na potezi, nevarnost) in dogodki iz razlike med prejšnjim in novim pogledom
function gtSync(v, prev) { const el = gtEnsure(); if (!el || !v) return; gtFit(); const live = v.status === 'playing' && v.phase !== 'roundEnd', tp = v.players[v.turn] || {}, mine = v.turn === v.me.seat;
  const boss = live && !mine && tp.bot && /^(Gracl|Gracel)/.test(tp.name || ''); const hot = live && v.players.some((p) => p.seat !== v.me.seat && !p.left && p.handCount > 0 && p.handCount <= 2) && v.turnsInRound >= v.playersCount;
  el.classList.toggle('g-me', live && mine); el.classList.toggle('g-gr', !!boss); el.classList.toggle('g-opp', live && !mine && !boss); el.classList.toggle('g-hot', hot && !boss);
  if (!prev || !prev.players) return; const zone = (s) => gtPos(($(`.game .zone[data-seat="${s}"] .zh`)) || null), mid = () => gtPos($('#disStack') || $('#pDis'));
  if (prev.round !== v.round && v.round >= 1) return gtEv('deal');
  if (v.status === 'finished' && prev.status !== 'finished' && !v.abandoned) return gtEv('gamewin');
  if (v.phase === 'roundEnd' && prev.phase !== 'roundEnd' && v.roundEnd) return gtEv('win', { at: zone(v.roundEnd.winner) });
  const fresh = (v.log || []).filter((l) => !(prev.log || []).some((q) => q.t === l.t && q.m === l.m));
  const meldAt = () => { const n = v.melds.length; let i = n - 1; for (let k = 0; k < n; k++) { const a = v.melds[k], b = prev.melds[k]; if (!b || a.cards.length !== b.cards.length || a.cards.some((c, j) => c.c !== b.cards[j].c)) { i = k; break; } } const m = $(`.game .table [data-mi="${i}"]`) || $$('.game .table .meld')[i]; return m ? gtPos(m) : [50, 50]; };
  fresh.forEach((l, j) => { const d = j * 220; const go = (n, o) => setTimeout(() => gtEv(n, o), d);
    if (/pobere cel kupček|vzel cel kupček/.test(l.m)) go('pile', { at: mid() });
    else if (/zamenja jokerja|zamenjal/.test(l.m)) go('joker', { at: meldAt() });
    else if (/ polož(i|il) /.test(l.m)) { const pn = v.players.find((p) => l.m.startsWith(p.name + ' ')); const first = pn && prev.players[pn.seat] && !prev.players[pn.seat].opened && pn.opened; go(first ? 'open' : 'lay', { at: meldAt() }); }
    else if (/ doda(l)? /.test(l.m)) go('add', { at: meldAt() });
    else if (/(vrže|zavrgel) karto\.$/.test(l.m)) go('discard', { at: mid() }); }); }
window.__gt = (n, o) => { if (n === 'state') { const el = gtEnsure(); if (el) ['me', 'gr', 'opp', 'hot'].forEach((c) => el.classList.toggle('g-' + c, c === o)); return; } gtEv(n, o); };

/* ================= v114: prva stran za telefon (štirje gumbi) in namestitev na domači zaslon ================= */
const MH_IC = { cards: '<rect x="3" y="5" width="11" height="15" rx="2"/><rect x="10" y="3" width="11" height="15" rx="2"/>', live: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 14.5c3 0 6 1.8 6 5.5"/>', map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>', medal: '<circle cx="12" cy="9" r="6"/><path d="M9 14.5 7.5 21l4.5-2.5 4.5 2.5-1.5-6.5"/>', slot: '<rect x="4" y="5" width="13" height="14" rx="2"/><path d="M8 5v14M13 5v14M20 8v6"/>', lb: '<path d="M4 20V10h5v10M9.5 20V4h5v16M15 20v-7h5v7"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M12 8v6M9.5 11.500 12 14l2.500-2.500"/>' };
const mhOn = () => document.body.classList.contains('mob');
const mhStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); MH.inst = e; mhRender(); });
addEventListener('appinstalled', () => { MH.inst = null; mhRender(); });
function mhGo(v) { MH.mv = v; MH.pop = true; MH.hk = null; mhRender(); window.scrollTo(0, 0); const l = $('section[data-view="lobby"]'); if (l) l.scrollTop = 0; }
async function mhInstall() { if (MH.inst) { MH.inst.prompt(); try { await MH.inst.userChoice; } catch (_) {} MH.inst = null; mhRender(); return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent); toast(ios ? 'V Safariju tapni Deli (kvadrat s puščico) in izberi "Dodaj na začetni zaslon".' : 'V meniju brskalnika (tri pike) izberi "Dodaj na začetni zaslon" ali "Namesti aplikacijo".'); }
function mhRender() { const sec = $('section[data-view="lobby"]'), body = $('#mhBody'), chip = $('#coinChip'); if (!sec || !body || !S.user) return;
  if (!mhOn()) { sec.removeAttribute('data-mv'); if (chip.parentNode.id === 'mhTop') $('.topbtns').insertBefore(chip, $('#meMenu')); return; }
  if (chip.parentNode.id !== 'mhTop') $('#mhTop').insertBefore(chip, $('#mhAv'));
  sec.dataset.mv = MH.mv; $('#mhAv').innerHTML = avHTML(myName(), COLORS[0], frameOf(S.user.id), 'mhav'); fireAttach($('#mhAv'));
  $$('#mnav button').forEach((b) => b.classList.toggle('on', b.dataset.n === (MH.mv === 'profile' ? 'profile' : 'home')));
  $('#msubT').textContent = { rooms: 'Sobe', daily: 'Dnevni izziv', tasks: 'Dnevne naloge', lb: 'Lestvica', profile: 'Profil' }[MH.mv] || '';
  const nm = esc(myName().split(' ')[0]), info = S.walletInfo, w = (info && info.wallet) || S.wallet || {};
  if (MH.mv === 'profile') { body.innerHTML = `<div class="mh-prof">${avHTML(myName(), COLORS[0], frameOf(S.user.id), 'mhpf')}<b>${esc(myName())}</b><span><span class="coin">Q</span>${w.coins ?? 0} cekinov</span></div>
      ${mhStandalone() ? '' : `<button class="mh-row" data-a="install"><span class="ri t"><svg viewBox="0 0 24 24">${MH_IC.phone}</svg></span><span><b>Dodaj Romi na domači zaslon</b><small>odpre se kot aplikacija, čez cel zaslon</small></span></button>`}
      <button class="mh-row" data-a="set"><span><b>Nastavitve</b><small>zvok, velikost kart, miza</small></span></button><a class="mh-row" href="https://foqs.si/hub"><span><b>foqs. Hub</b><small>ostale foqs. aplikacije</small></span></a><button class="mh-row" data-a="out"><span><b>Odjava</b></span></button>`; MH.hk = null; fireAttach(body); syncAnims(); return; }
  if (MH.mv !== 'home') { MH.hk = null; body.innerHTML = ''; return; }
  const rooms = (S.rooms || []).length, mineRoom = (S.saved || []).length;
  const C = S.camp || { stars: {}, total: 0 }, NL = E.CAMPAIGN.levels.length, won = E.CAMPAIGN.levels.filter((l) => (C.stars[l.n] || 0) > 0).length, nextLv = campNextLv(C.stars) || NL, nch = chOf(nextLv);
  const dr = info && info.dailyResult, dDone = dr && dr.score != null, avail = info && info.dailyAvail, st = info ? (avail ? info.nextDaily.streak : (w.streak || 1)) : 0;
  const tasks = (info && info.tasks) || [], nDone = tasks.filter((t) => t.claimed || t.progress >= t.target).length, canClaim = tasks.some((t) => !t.claimed && t.progress >= t.target);
  const lb = S.lbRows || [], top = lb.slice(0, 3), myPl = lb.findIndex((r) => r.user_id === S.user.id) + 1, pod = top.length === 3 ? [top[1], top[0], top[2]] : top;
  const pl = (n, a, b, c) => n === 1 ? a : n === 2 ? b : c;
  const H = `<h2 class="mh-hi">Ej ${nm}, kaj bo danes?</h2><div class="mh-tiles">
    <button class="mh-tile" data-a="rooms" style="--c:#46BEC5"><i class="gl"></i><span class="ti"><svg viewBox="0 0 24 24">${MH_IC.cards}</svg></span><b>Igraj</b><span>${mineRoom ? 'čaka te shranjena igra' : rooms ? rooms + ' ' + pl(rooms, 'soba odprta', 'sobi odprti', rooms < 5 ? 'sobe odprte' : 'sob odprtih') : 'odpri svojo sobo'}</span></button>
    <button class="mh-tile" data-a="live" style="--c:#ff7b6e"><i class="gl"></i>${lvBadge()}<span class="ti"><svg viewBox="0 0 24 24">${MH_IC.live}</svg></span><b>V živo</b><span>prave karte, točke tukaj</span></button>
    <button class="mh-tile" data-a="camp" style="--c:#f0c35a"><i class="gl"></i><span class="ti"><svg viewBox="0 0 24 24">${MH_IC.map}</svg></span><b>Kampanja</b><span>${won >= NL ? 'lovi še zvezdice' : esc(nch.place) + ' · miza ' + nextLv}</span><div class="pg"><i style="width:${Math.round(won / NL * 100)}%"></i></div></button>
    <button class="mh-tile" data-a="daily" style="--c:#b28cf0"><i class="gl"></i>${info ? `<span class="bd">${dDone ? 'OPRAVLJENO' : dr ? 'NEDOKONČAN' : 'ŠE ČAKA'}</span>` : ''}<span class="ti"><svg viewBox="0 0 24 24">${MH_IC.medal}</svg></span><b>Dnevni izziv</b><span>${dDone ? 'tvoj rezultat: ' + dr.score : 'ista mešanica za vse'}</span></button></div>
    ${IV.isOn() ? `<button class="mh-row iv-mh" data-iv="open"><span class="ri t"><svg viewBox="0 0 24 24">${MH_IC.live}</svg></span><span><b>Povabi na igro</b><small>prijatelji dobijo obvestilo</small></span></button>` : ''}
    <button class="mh-row ${avail ? 'hot' : ''}" data-a="spin"><span class="ri"><svg viewBox="0 0 24 24">${MH_IC.slot}</svg></span><span><b>${avail ? 'Potegni ročico' : 'Danes zavrteno'}</b><small>${info ? st + '. dan zapored' + (avail ? '' : ', pridi jutri') : 'dnevni avtomat'}</small></span><span class="d7">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<i class="${d < st || (d === st && !avail) ? 'on' : d === st ? 'now' : ''}"></i>`).join('')}</span></button>
    <button class="mh-row" data-a="lb"><span class="ri t"><svg viewBox="0 0 24 24">${MH_IC.lb}</svg></span><span><b>Lestvica</b><small>${myPl ? 'ti si ' + myPl + '.' : 'odigraj igro do 500'}</small></span><span class="pod">${pod.map((r) => `<span>${avHTML(r.name, COLORS[lb.indexOf(r) % 4], frameOf(r.user_id), 'mhl' + lb.indexOf(r))}<em>${r.points}</em></span>`).join('')}</span></button>
    <button class="mh-row ${canClaim ? 'hot' : ''}" data-a="tasks"><span class="ring" style="--p:${tasks.length ? nDone / tasks.length : 0}"><span>${nDone}/${tasks.length || 3}</span></span><span><b>Dnevne naloge</b><small>${canClaim ? 'poberi nagrado' : nDone >= tasks.length && tasks.length ? 'vse opravljeno' : 'vsaka +15 cekinov'}</small></span></button>
    ${mhStandalone() || localStorage.getItem('romi-inst-x') ? '' : `<div class="mh-row inst"><button data-a="install" class="in"><span class="ri t"><svg viewBox="0 0 24 24">${MH_IC.phone}</svg></span><span><b>Dodaj Romi na domači zaslon</b><small>odpre se kot aplikacija</small></span></button><button data-a="instx" class="x" aria-label="Skrij">×</button></div>`}`;
  if (MH.hk === H && body.firstChild) return; // podatki se niso spremenili: nič ne rišemo, da kartice ne utripajo
  const pop = MH.pop !== false; MH.pop = false; MH.hk = H; const lv = (r) => [...r.children].flatMap((c) => (c.classList.contains('mh-tiles') ? [...c.children] : [c]));
  if (!pop && body.firstChild && MH.parts) { const tmp = document.createElement('div'); tmp.innerHTML = H; const nl = lv(tmp), ol = lv(body); // zamenjamo samo tisto kartico ali vrstico, ki se je res spremenila
    if (nl.length === ol.length && nl.length === MH.parts.length) { nl.forEach((n, i) => { const s = n.outerHTML; if (s === MH.parts[i]) return; n.style.animation = 'none'; ol[i].replaceWith(n); MH.parts[i] = s; }); fireAttach(body); syncAnims(); return; } }
  body.innerHTML = H; MH.parts = lv(body).map((n) => n.outerHTML);
  fireAttach(body); syncAnims(); }
$('#mh').addEventListener('click', (e) => { if (e.target.closest('#msubB')) return mhGo('home'); if (e.target.closest('#mhAv')) return mhGo('profile'); const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, info = S.walletInfo;
  if (a === 'rooms' || a === 'daily' || a === 'tasks' || a === 'lb') return mhGo(a);
  if (a === 'live') return LV.open();
  if (a === 'camp') return openCampaign();
  if (a === 'spin') return info && info.dailyAvail ? showDailyReward(info.nextDaily) : toast('Danes si že zavrtel. Jutri te čaka nov poteg.');
  if (a === 'install') return mhInstall();
  if (a === 'instx') { try { localStorage.setItem('romi-inst-x', '1'); } catch (_) {} return mhRender(); }
  if (a === 'set') return $('#btnSize').click(); if (a === 'out') return $('#btnLogout').click(); });
$('#mnav').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const n = b.dataset.n; if (n === 'home') mhGo('home'); else if (n === 'profile') mhGo('profile'); else if (n === 'shop') openShop(); else if (n === 'hist') openHist(); };
addEventListener('resize', () => { if (document.body.dataset.screen === 'lobby') mhRender(); });

/* ---------- v120: sistemski "nazaj" na telefonu (poteg z roba ali tipka nazaj) ----------
   Telefon ob potegu nazaj stopi en korak po zgodovini strani. Ker je vsa aplikacija ena stran, je brez tega poteg aplikacijo zaprl.
   Ob vsakem dotiku zato dodamo v zgodovino prazen korak (največ HB_MAX). Ko telefon enega porabi, sami pogledamo, kaj je odprto,
   in zapremo najvišjo stvar. Nič se ne naloži na novo: naslov strani ostane isti, zamenja se samo prikaz. */
const HB = { d: 0, drain: false }, HB_MAX = 4;
try { HB.d = (history.state && history.state.rb) || 0; } catch (_) {}
const hbOn = () => document.body.classList.contains('mob');
function hbTop() { if (!hbOn() || HB.drain || HB.d >= HB_MAX) return; try { history.pushState({ rb: HB.d + 1 }, ''); HB.d++; } catch (_) {} }
addEventListener('pointerup', hbTop, true); addEventListener('keydown', hbTop, true);
function hbVis(el) { return !!el && !el.hidden && el.getClientRects().length > 0; }
/* zapre najvišjo odprto stvar ali stopi en zaslon nazaj. Vrne false, ko smo že čisto na začetku. */
function hbBack() { const scr = document.body.dataset.screen, q = (s) => $(s);
  if (hbVis(q('#fbBig'))) { q('#fbBig').hidden = true; return true; }
  if (q('#fbDr') && q('#fbDr').classList.contains('on')) { fbClose(); return true; }
  if (IV.close()) return true;
  if (hbVis(q('#spinW'))) { toast('Avtomat zapreš z gumbom na njem.'); return true; }
  for (const [m, x] of [['#mSize', '#sizeX'], ['#mShop', '#shopX'], ['#mDaily', null]]) { if (hbVis(q(m))) { if (x && q(x)) q(x).click(); else q(m).hidden = true; return true; } }
  const nw = q('#newsCard.news-modal'); if (nw) { const b = nw.querySelector('.nw-skip'); if (b) { b.click(); return true; } }
  if (LV.back()) return true;
  if (hbVis(q('#sortPop'))) { sortPop(false); return true; }
  if (document.body.classList.contains('menu-open')) { document.body.classList.remove('menu-open'); return true; }
  if (scr === 'game') { if (hbVis(q('#log')) && hbVis(q('#logClose'))) { q('#logClose').click(); return true; } if (hbVis(q('#fin'))) { q('#finBack').click(); return true; } q('#bQuit').click(); return true; }
  if (scr === 'camp') { try { const w = CAMP.f && CAMP.f.contentWindow, d = w && w.document; if (d && (d.querySelector('#sheet.on') || d.querySelector('#lbd.on') || d.querySelector('#vcs.on'))) { w.closeSheet(); return true; } } catch (_) {} enterLobby(); return true; }
  if (scr === 'hist') { enterLobby(); return true; }
  if (scr === 'resume') { q('#rsBack').click(); return true; }
  if (scr === 'create') { q('#btnBack').click(); return true; }
  if (scr === 'lobby' && MH.mv !== 'home') { mhGo('home'); return true; }
  return false; }
addEventListener('popstate', (e) => { const d = (e.state && e.state.rb) || 0; HB.d = d; if (HB.drain) { if (!d) HB.drain = false; return; } if (!hbOn()) return;
  if (hbBack()) return;
  // prva stran ali prijava: povemo, da naslednji poteg zapre aplikacijo, in izpraznimo svoje korake, da ga telefon res izvede
  toast('Še enkrat nazaj za izhod'); if (d > 0) { HB.drain = true; try { history.go(-d); } catch (_) { HB.drain = false; } setTimeout(() => { HB.drain = false; }, 1200); } });
window.__hb = HB;

/* ---------- v121: sneg v igri (od 1. decembra do 10. januarja, samo računalnik) ----------
   Sneg pada za mizo in se nabira na zgornjem zunanjem robu mize, na plošči z gumbi in na gumbih zgoraj.
   Rob mize ni izračunan na pamet: v mizo postavimo 4 sonde, iz njihovih položajev na zaslonu dobimo preslikavo
   (velja tudi za nagnjeno mizo), obliko zgornjega roba pa vzamemo iz CSS (zaobljen pravokotnik + zunanji obroč)
   oziroma iz izmerjenega obrisa slike pri mizah, ki so slika. */
const SNW_KEY = 'romi-snow'; S.snow = true; try { if (localStorage.getItem(SNW_KEY) === '0') S.snow = false; } catch (_) {}
const SNW_FORCE = /[?&]snow=1/.test(location.search), SNW_RM = matchMedia('(prefers-reduced-motion:reduce)').matches;
const snwSeason = () => { if (SNW_FORCE) return true; const d = new Date(), m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 10); };
const SNW = { on: false, fl: [], p: [], col: {}, t: 0, wind: 0, gust: 0, m: { x: -9999, y: -9999, vx: 0, vy: 0, on: false }, last: 0, lastCol: 0, hot: 0, W: 0, H: 0, D: 1, raf: 0 };
// zgornji obris miz, ki so slika: delež višine slike na 61 enakomernih točkah po širini (izmerjeno iz datotek)
const SNW_PROF = {"polz":[0.4657,0.344,0.2837,0.2376,0.1998,0.1643,0.1407,0.1217,0.1028,0.0887,0.078,0.0674,0.0556,0.0473,0.039,0.0343,0.0296,0.0248,0.0201,0.0154,0.013,0.0106,0.0083,0.0059,0.0035,0.0024,0.0012,0.0024,0.0024,0.0035,0.0035,0.0047,0.0047,0.0047,0.0059,0.0059,0.0071,0.0071,0.0083,0.0083,0.0118,0.0154,0.0189,0.0236,0.0284,0.0331,0.0402,0.0473,0.0567,0.0674,0.0792,0.0946,0.1099,0.1312,0.1525,0.1773,0.2069,0.2423,0.2896,0.3605,0.4693],"klet":[0.4776,0.355,0.283,0.2429,0.204,0.1722,0.1474,0.1274,0.1085,0.0943,0.0825,0.0696,0.0578,0.0472,0.0401,0.0354,0.0318,0.0271,0.0236,0.02,0.0165,0.0153,0.013,0.0118,0.0094,0.0083,0.0071,0.0047,0.0035,0.0024,0.0024,0.0035,0.0047,0.0059,0.0071,0.0094,0.0106,0.0118,0.013,0.0142,0.0165,0.0189,0.0224,0.0271,0.0307,0.0342,0.0389,0.046,0.0542,0.0684,0.0814,0.0955,0.1108,0.1297,0.1509,0.1757,0.2052,0.2406,0.2854,0.3809,0.4929],"gracel":[1.0,1.0,0.1906,0.1495,0.1199,0.0993,0.0845,0.0753,0.0685,0.0662,0.0651,0.0662,0.0651,0.0651,0.0662,0.0662,0.0662,0.0662,0.0662,0.0662,0.0662,0.0651,0.0662,0.0651,0.0651,0.0662,0.0662,0.0651,0.0662,0.0651,0.0651,0.0651,0.0662,0.0662,0.0662,0.0651,0.0651,0.0662,0.0651,0.0651,0.0662,0.0662,0.0651,0.0662,0.0651,0.0662,0.0651,0.0662,0.0651,0.0662,0.0651,0.0651,0.0674,0.0753,0.0845,0.1005,0.1221,0.1495,0.1941,1.0,1.0]};
const snwHub = () => document.body.dataset.screen === 'lobby' && document.body.classList.contains('hubon') && !!(HUB.f && HUB.ready);
const snwWant = () => S.snow && snwSeason() && !SNW_RM && !document.body.classList.contains('mob') && (document.body.dataset.screen === 'game' || snwHub());
const snwR = (a, b) => a + Math.random() * (b - a);
function snwMk(top) { const z = Math.random(), big = z > .92; return { x: snwR(-20, SNW.W + 20), y: top ? snwR(-40, -5) : snwR(0, SNW.H), z, r: big ? snwR(2.6, 4.2) : .7 + z * z * 2.4, vy: (.22 + z * .95) * (big ? 1.25 : 1), ph: snwR(0, 6.28), sw: snwR(.3, 1.2), vx: 0, vi: 0 }; }
function snwSize() { SNW.W = innerWidth; SNW.H = innerHeight; SNW.D = Math.min(2, devicePixelRatio || 1); for (const c of [SNW.cb, SNW.cf]) { c.width = Math.round(SNW.W * SNW.D); c.height = Math.round(SNW.H * SNW.D); }
  const n = Math.round(150 * Math.min(1.35, Math.max(.6, SNW.W / 1300))); SNW.fl = Array.from({ length: n }, () => snwMk(false)); SNW.lastCol = 0; }
// preslikava ravnine mize na zaslon iz 4 parov točk
function snwHom(s, d) { const A = [], B = []; for (let i = 0; i < 4; i++) { const [x, y] = s[i], [X, Y] = d[i]; A.push([x, y, 1, 0, 0, 0, -X * x, -X * y]); B.push(X); A.push([0, 0, 0, x, y, 1, -Y * x, -Y * y]); B.push(Y); }
  for (let i = 0; i < 8; i++) { let m = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; if (Math.abs(A[m][i]) < 1e-9) return null; [A[i], A[m]] = [A[m], A[i]]; [B[i], B[m]] = [B[m], B[i]];
    for (let r = 0; r < 8; r++) { if (r === i) continue; const f = A[r][i] / A[i][i]; if (!f) continue; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; B[r] -= f * B[i]; } }
  const h = B.map((v, i) => v / A[i][i]); return (x, y) => { const w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w]; }; }
// zunanji obroč iz box-shadow (senca brez zamika in brez zameglitve), v px
function snwSpread(el) { let s = 0; const bs = getComputedStyle(el).boxShadow; if (!bs || bs === 'none') return 0; for (const part of bs.split(/,(?![^(]*\))/)) { if (/inset/.test(part)) continue; const m = part.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g); if (m && m.length === 4 && !parseFloat(m[0]) && !parseFloat(m[1]) && !parseFloat(m[2])) s = Math.max(s, parseFloat(m[3])); } return s; }
/* v134: oblika vrha mize se prebere sama. Pri sliki s prosojnim ozadjem iz same slike (prva neprosojna točka v vsakem stolpcu),
   pri sliki brez prosojnosti iz zaobljenih vogalov njenega okvirja. Za novo mizo ni treba nič risati na roko. */
const SNW_AUTO = {};
function snwAuto(cs) { const N = 61, pv = (v, ref) => (/%/.test(v) ? parseFloat(v) / 100 * ref : parseFloat(v) || 0), bw = parseFloat(cs.width), bh = parseFloat(cs.height); if (!(bw > 0 && bh > 0)) return null;
  const u = (/url\(["']?([^"')]+)/.exec(cs.backgroundImage) || [])[1];
  if (u && SNW_AUTO[u] === undefined) { SNW_AUTO[u] = 0; const im = new Image(); im.onload = () => { try { const H = 200, c = document.createElement('canvas'); c.width = N; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, N, H); const d = x.getImageData(0, 0, N, H).data, pr = []; let any = 0;
      for (let i = 0; i < N; i++) { let j = 0; while (j < H && d[(j * N + i) * 4 + 3] < 96) j++; pr.push(j >= H ? 1 : j / H); if (j > 0) any = 1; } SNW_AUTO[u] = any ? pr : 0; if (any) SNW.col = {}; } catch (_) { SNW_AUTO[u] = 0; } }; im.onerror = () => { SNW_AUTO[u] = 0; }; im.src = u; }
  if (u && SNW_AUTO[u]) return SNW_AUTO[u];
  const rr = cs.borderTopLeftRadius.split(' '), q0 = pv(rr[0], bw), q1 = pv(rr[1] || rr[0], bh), kq = Math.min(1, bw / (2 * q0 || 1), bh / (2 * q1 || 1)), rx = q0 * kq, ry = q1 * kq, pr = [];
  for (let i = 0; i < N; i++) { const x = i / (N - 1) * bw, dd = Math.max(rx - x, x - (bw - rx)); pr.push(dd > 0 && rx > 0 ? (ry - ry * Math.sqrt(Math.max(0, 1 - (dd / rx) * (dd / rx)))) / bh : 0); } return pr; }
const snwTg = (i, n, m, k, f) => Math.max(0, m * .6 * (.55 + .3 * Math.sin(i * f + k) + .15 * Math.sin(i * f * 3.1 + k * 2))) * Math.min(1, i / 5, (n - 1 - i) / 5);
const SNW_GROW = 30000;
function snwCollect() { const out = {}, keep = SNW.col, sc = Math.min(1.25, Math.max(.75, SNW.W / 1440)), hub = snwHub(); SNW.hub = hub;
  const add = (key, pts, max, blocks, nFix) => { if (pts.length < 2) return; const x0 = pts[0][0], x1 = pts[pts.length - 1][0], w = x1 - x0; if (!(w >= 14)) return; const n = nFix || Math.max(4, Math.round(w / 3)), by = new Float32Array(n), ok = new Uint8Array(n); let j = 0;
    for (let i = 0; i < n; i++) { const x = x0 + i / (n - 1) * w; while (j < pts.length - 2 && pts[j + 1][0] < x) j++; const A = pts[j], B = pts[j + 1], t = (x - A[0]) / ((B[0] - A[0]) || 1); by[i] = A[1] + (B[1] - A[1]) * t; ok[i] = 1;
      if (blocks) for (const r of blocks) { if (x > r.left - 3 && x < r.right + 3 && by[i] > r.top - 3 && by[i] < r.bottom + 3) { ok[i] = 0; break; } } }
    const old = keep[key]; let h, gt, gk, gf; if (old && old.n === n) h = old.h; else if (old && old.n > 1) { h = new Float32Array(n); for (let i = 0; i < n; i++) { const q = i / (n - 1) * (old.n - 1), q0 = Math.floor(q), q1 = Math.min(old.n - 1, q0 + 1); h[i] = old.h[q0] + (old.h[q1] - old.h[q0]) * (q - q0); } } else { h = new Float32Array(n); const k = snwR(0, 6), f = snwR(.05, .11); gk = k; gf = f; if (hub) for (let i = 0; i < n; i++) h[i] = snwTg(i, n, max * sc, k, f); else gt = SNW.t; /* v133: v igri rob začne prazen in sneg zapade v prvih 30 s */ }
    if (old && old.gt !== undefined) { gt = old.gt; gk = old.gk; gf = old.gf; }
    out[key] = { x: x0, w, n, by, ok, h, max: max * sc, gt, gk, gf }; };
  const tb = hub ? null : $('.game .table');
  if (hub) snwHubCollect(add);
  if (tb && tb.offsetWidth) { const w = tb.offsetWidth, h = tb.offsetHeight; let P = [...tb.querySelectorAll(':scope > .snw-p')]; if (P.length < 4) { P.forEach((e) => e.remove()); P = [0, 1, 2, 3].map(() => { const e = document.createElement('i'); e.className = 'snw-p'; e.setAttribute('aria-hidden', 'true'); tb.appendChild(e); return e; }); }
    const src = [[0, 0], [w, 0], [0, h], [w, h]]; P.forEach((e, i) => { e.style.left = src[i][0] + 'px'; e.style.top = src[i][1] + 'px'; }); const dstP = P.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top]; }), F = snwHom(src, dstP); SNW.F = F; SNW.Fi = F && snwHom(dstP, src); SNW.tw = w; SNW.th = h;
    if (F) { const fc = FELTS.find((f) => document.body.classList.contains('t-' + f)), plane = []; let pr = SNW_PROF[fc]; if (!pr) { const cb0 = getComputedStyle(tb, '::before'); if (cb0.backgroundImage !== 'none' && cb0.content !== 'none') pr = snwAuto(cb0); }
      if (pr) { let bx, by0, bw = 0, bh = 0; if (fc === 'gracel') { const g = tb.querySelector(':scope > .gtb'); /* pri Graclovi mizi je viden rob svetleča turkizna črta, ne temen zunanji rob slike */ if (g) { bx = g.offsetLeft; by0 = g.offsetTop; bw = g.offsetWidth; bh = g.offsetHeight; } } else { const cs = getComputedStyle(tb, '::before'); if (cs.backgroundImage !== 'none') { bx = parseFloat(cs.left); by0 = parseFloat(cs.top); bw = parseFloat(cs.width); bh = parseFloat(cs.height); } }
        const clip = getComputedStyle(tb).overflowY !== 'visible'; // v pogledu od zgoraj miza odreže vse, kar gleda čez njen okvir, zato je viden vrh takrat rob okvirja
        let cr = null; if (clip) { const ct = getComputedStyle(tb), rr = ct.borderTopLeftRadius.split(' '), pv = (v, ref) => (/%/.test(v) ? parseFloat(v) / 100 * ref : parseFloat(v) || 0), q0 = pv(rr[0], w), q1 = pv(rr[1] || rr[0], h), kq = Math.min(1, w / (2 * q0 || 1), h / (2 * q1 || 1)), rx = q0 * kq, ry = q1 * kq; cr = (x) => { const dd = Math.max(rx - x, x - (w - rx)); return dd > 0 && rx > 0 ? ry - ry * Math.sqrt(Math.max(0, 1 - (dd / rx) * (dd / rx))) : 0; }; }
        if (bw > 0 && bh > 0) { const add1 = (x, y) => { if (clip && (x < 0 || x > w)) return; plane.push([x, clip ? Math.max(cr(x), y) : y]); }; const M = clip ? 4 : 1; /* v pogledu od zgoraj gostejše točke, da se sneg lepo ovije okoli vogala */ for (let i = 0; i < pr.length; i++) { add1(bx + i / (pr.length - 1) * bw, by0 + pr[i] * bh); if (i < pr.length - 1) for (let s = 1; s < M; s++) { const t = s / M; add1(bx + (i + t) / (pr.length - 1) * bw, by0 + (pr[i] + (pr[i + 1] - pr[i]) * t) * bh); } } } }
      if (!plane.length) { const cs = getComputedStyle(tb), s = snwSpread(tb), rr = cs.borderTopLeftRadius.split(' '), pv = (v, ref) => (/%/.test(v) ? parseFloat(v) / 100 * ref : parseFloat(v) || 0), q0 = pv(rr[0], w), q1 = pv(rr[1] || rr[0], h), kq = Math.min(1, w / (2 * q0 || 1), h / (2 * q1 || 1)), rx = q0 * kq, ry = q1 * kq, RX = rx + s, RY = ry + s, WW = w + 2 * s;
        for (let i = 0; i <= 96; i++) { const u = WW * i / 96, d = Math.max(RX - u, u - (WW - RX)); plane.push([u - s, d > 0 ? -s + RY - RY * Math.sqrt(Math.max(0, 1 - (d / RX) * (d / RX))) : -s]); } }
      const scr = plane.map(([x, y]) => { const q = F(x, y); if (pr) q[1] += .7; return q; }); let a = Math.floor(scr.length / 2), b = a; /* pri mizah iz slike sneg za las zasede rob, da nikoli ne lebdi nad njim */ const okS = (i, k) => { const dx = scr[k][0] - scr[i][0], dy = scr[k][1] - scr[i][1]; return dx > .4 && Math.abs(dy / dx) <= .5; };
      while (a > 0 && okS(a - 1, a)) a--; while (b < scr.length - 1 && okS(b, b + 1)) b++;
      const blocks = $$('.game .table .zone:not(.z-me) .zh, .game .table .zone:not(.z-me) .zh .fan .card, .game .table .zone:not(.z-me) .zh .cnt, .game .table .zone .tag').filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
      add('rim', scr.slice(a, b + 1), 7, blocks); } }
  const flat = (key, el, max) => { if (!el || !el.getClientRects().length) return; const r = el.getBoundingClientRect(), cs = getComputedStyle(el), rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2), y = r.top - snwSpread(el), ins = rad * .8 + 1; add(key, [[r.left + ins, y], [r.right - ins, y]], max); };
  if (!hub) { flat('acts', $('.game .acts'), 9); $$('.top .scores > .btn').forEach((b, i) => flat('b' + i, b, 4)); }
  SNW.col = out; }
// prva stran: miza in luč sta v okvirju (hub.html) in se z miško rahlo premikata, zato merimo vsako sličico
function snwProbes(par, n, key) { let P = [...par.querySelectorAll(':scope > i[data-snw="' + key + '"]')]; if (P.length !== n) { P.forEach((e) => e.remove()); P = Array.from({ length: n }, () => { const e = par.ownerDocument.createElement('i'); e.dataset.snw = key; e.setAttribute('aria-hidden', 'true'); e.style.cssText = 'position:absolute;width:0;height:0;margin:0;padding:0;border:0;pointer-events:none;visibility:hidden'; par.appendChild(e); return e; }); } return P; }
function snwHubCollect(add) { let d; try { d = HUB.f.contentDocument; } catch (_) { return; } if (!d) return; const fr = HUB.f.getBoundingClientRect(), rim = d.querySelector('#rims > .rim'); if (!rim) return;
  if (!SNW.hubPm) { SNW.hubPm = 1; try { HUB.f.contentWindow.addEventListener('pointermove', (e) => { if (!SNW.on) return; const M = SNW.m, x = e.clientX + fr.left, y = e.clientY + fr.top; if (M.on) { M.vx = x - M.x; M.vy = y - M.y; } M.x = x; M.y = y; M.on = true; if (Math.hypot(M.vx, M.vy) > 1.2) snwBrush(x, y, M.vx, M.vy); }, { passive: true }); } catch (_) {} }
  // rob mize je zložen iz več plasti (debelina). Vidna zgornja silhueta je unija vseh, zato preslikamo obris zgornje in spodnje plasti, vsako s svojimi sondami
  const layers = d.querySelectorAll('#rims > .rim'), pts = [], N = 40, segs = [];
  for (const L of [layers[0], layers[layers.length - 1]]) { const bw = L.offsetWidth, bh = L.offsetHeight, src = [[0, 0], [bw, 0], [0, bh], [bw, bh]], P = snwProbes(L, 4, 't'); P.forEach((e, i) => { e.style.left = src[i][0] + 'px'; e.style.top = src[i][1] + 'px'; });
    const F = snwHom(src, P.map((e) => { const r = e.getBoundingClientRect(); return [r.left + fr.left, r.top + fr.top]; })); if (!F) return; const rr = getComputedStyle(L).borderTopLeftRadius.split(' '), r0 = parseFloat(rr[0]) || 0, r1 = parseFloat(rr[1] || rr[0]) || 0, kf = Math.min(1, bw / (2 * r0 || 1), bh / (2 * r1 || 1)), rx = r0 * kf, ry = r1 * kf, o = []; /* brskalnik prevelik polmer zmanjša sorazmerno v obe smeri */
    const arc = (cx, cy, a0) => { for (let i = 0; i <= N; i++) { const an = a0 + i / N * Math.PI / 2; o.push(F(cx + Math.cos(an) * rx, cy + Math.sin(an) * ry)); } };
    arc(rx, ry, Math.PI); arc(bw - rx, ry, Math.PI * 1.5); arc(bw - rx, bh - ry, 0); arc(rx, bh - ry, Math.PI / 2); o.push(o[0]); for (let i = 0; i < o.length - 1; i++) segs.push([o[i], o[i + 1]]); pts.push(...o); }
  let x0 = 1e9, x1 = -1e9; for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); } const nb = Math.max(2, Math.ceil((x1 - x0) / 3)), env = new Float32Array(nb + 1).fill(1e9);
  for (const [A, B] of segs) { const a = Math.min(A[0], B[0]), b = Math.max(A[0], B[0]); for (let k = Math.ceil((a - x0) / 3); k <= Math.floor((b - x0) / 3); k++) { if (k < 0 || k > nb) continue; const x = x0 + k * 3, t = (x - A[0]) / ((B[0] - A[0]) || 1e-6), y = A[1] + (B[1] - A[1]) * t; if (y < env[k]) env[k] = y; } }
  let a = Math.round(nb / 2), b = a; const ok = (i, k) => env[i] < 1e8 && env[k] < 1e8 && Math.abs(env[k] - env[i]) / 3 <= .3; while (a > 0 && ok(a - 1, a)) a--; while (b < nb && ok(b, b + 1)) b++;
  const run = []; for (let k = a; k <= b; k++) run.push([x0 + k * 3, env[k]]);
  const blocks = [...d.querySelectorAll('.nmp, .avf, .lbl, .obj, .obj .bb, .medal, .iz, .cap, .shade')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { left: r.left + fr.left, right: r.right + fr.left, top: r.top + fr.top, bottom: r.bottom + fr.top }; });
  add('hrim', run, 6, blocks, 320); // stalno število točk: površina se z miško premika, sneg pa ostane na svojem mestu
  // vrh senčnika luči: zgornja stranica trapeza (24 % do 76 % širine)
  const lw = d.querySelector('#lampw'), sh = d.querySelector('.shade'); if (lw && sh && sh.getClientRects().length) { const L = snwProbes(lw, 2, 'l'), sw = sh.offsetWidth; L[0].style.left = (sh.offsetLeft + sw * .24 + 3) + 'px'; L[1].style.left = (sh.offsetLeft + sw * .76 - 3) + 'px'; L[0].style.top = L[1].style.top = sh.offsetTop + 'px';
    const q = L.map((e) => { const r = e.getBoundingClientRect(); return [r.left + fr.left, r.top + fr.top]; }); const cap = d.querySelector('.cap'), cb = cap && cap.getClientRects().length ? [cap.getBoundingClientRect()].map((r) => ({ left: r.left + fr.left, right: r.right + fr.left, top: r.top + fr.top - 20, bottom: r.bottom + fr.top + 6 })) : null; if (q[1][0] > q[0][0]) add('hlamp', q, 5, cb, 44); } }
function snwClump(x, y, vx, vy, n, r) { for (let i = 0; i < n; i++) SNW.p.push({ x: x + snwR(-4, 4), y: y + snwR(-3, 3), vx: vx + snwR(-1.4, 1.4), vy: vy + snwR(-1.6, .6), r: snwR(.8, r || 2.6), life: snwR(26, 50) }); if (SNW.p.length > 500) SNW.p.splice(0, SNW.p.length - 500); }
function snwDeposit(c, i, a) { const h = c.h; for (let k = -2; k <= 2; k++) { const j = i + k; if (j < 0 || j >= c.n || !c.ok[j]) continue; h[j] = Math.min(c.max + 1.5, h[j] + a * (k === 0 ? 1 : Math.abs(k) === 1 ? .6 : .25)); }
  if (h[i] > c.max) { for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < c.n) h[j] *= .35; } snwClump(c.x + i / (c.n - 1) * c.w, c.by[i] - 2, snwR(-.6, .6), .6, 5, 2.2); } }
function snwStep(dt) { const k = dt * .06, M = SNW.m; SNW.t += dt; SNW.gust *= Math.pow(.985, k); SNW.wind = Math.sin(SNW.t * .00021) * .35 + Math.sin(SNW.t * .00057 + 2) * .18 + SNW.gust; M.vx *= .86; M.vy *= .86; const cols = Object.values(SNW.col);
  for (const f of SNW.fl) { const py = f.y; f.ph += dt * .0013 * f.sw; f.vx *= Math.pow(.94, k); f.vi *= Math.pow(.94, k);
    if (M.on) { const dx = f.x - M.x, dy = f.y - M.y, d = Math.hypot(dx, dy); if (d < 120) { const p = (1 - d / 120) * (.4 + f.z * .6); f.vx += M.vx * p * .03; f.vi += M.vy * p * .03; } }
    f.x += (Math.sin(f.ph) * .36 * (.4 + f.z) + SNW.wind * (.35 + f.z * .9) + f.vx) * k; f.y += (f.vy + f.vi) * k;
    if (f.z > .28 && f.z < .92 && f.y > py) for (const c of cols) { if (f.x < c.x || f.x > c.x + c.w) continue; const i = Math.min(c.n - 1, Math.round((f.x - c.x) / c.w * (c.n - 1))); if (!c.ok[i]) continue; const top = c.by[i] - c.h[i]; if (py < top && f.y >= top) { snwDeposit(c, i, 1.1); Object.assign(f, snwMk(true)); break; } }
    if (f.y > SNW.H + 8) Object.assign(f, snwMk(true)); if (f.y < -60) f.y = -10; if (f.x < -30) f.x = SNW.W + 20; else if (f.x > SNW.W + 30) f.x = -20; }
  for (const c of cols) { if (c.gt === undefined) continue; if (SNW.t - c.gt > SNW_GROW + 2000) { c.gt = undefined; continue; } const q = dt / SNW_GROW; for (let i = 0; i < c.n; i++) { if (!c.ok[i]) continue; const tg = snwTg(i, c.n, c.max, c.gk, c.gf); if (c.h[i] < tg) c.h[i] = Math.min(tg, c.h[i] + tg * q * (.6 + .8 * Math.random())); } }
  for (let i = SNW.p.length - 1; i >= 0; i--) { const p = SNW.p[i]; p.vy += .16 * k; p.vx *= .985; p.x += p.vx * k; p.y += p.vy * k; p.life -= k; if (p.life <= 0 || p.y > SNW.H + 10) SNW.p.splice(i, 1); } }
function snwDraw() { const cb = SNW.xb, cf = SNW.xf, D = SNW.D; cb.setTransform(D, 0, 0, D, 0, 0); cf.setTransform(D, 0, 0, D, 0, 0); cb.clearRect(0, 0, SNW.W, SNW.H); cf.clearRect(0, 0, SNW.W, SNW.H);
  const cbk = SNW.hub ? cf : cb; for (const f of SNW.fl) { if (f.z > .92) { cf.fillStyle = 'rgba(234,244,246,.2)'; cf.beginPath(); cf.arc(f.x, f.y, f.r, 0, 6.3); cf.fill(); } else { cbk.fillStyle = 'rgba(234,244,246,' + (.22 + f.z * .68).toFixed(2) + ')'; cbk.beginPath(); cbk.arc(f.x, f.y, f.r, 0, 6.3); cbk.fill(); } }
  cf.fillStyle = 'rgba(234,244,246,.96)'; cf.shadowColor = 'rgba(70,190,197,.35)'; cf.shadowBlur = 6;
  for (const c of Object.values(SNW.col)) { const st = c.w / (c.n - 1); let i = 0; while (i < c.n) { while (i < c.n && (!c.ok[i] || c.h[i] <= .25)) i++; if (i >= c.n) break; let j = i; while (j + 1 < c.n && c.ok[j + 1] && c.h[j + 1] > .25) j++;
      if (j > i) { cf.beginPath(); cf.moveTo(c.x + i * st, c.by[i] + .5); for (let q = i; q <= j; q++) { const x = c.x + q * st, y = c.by[q] - c.h[q] * (q === i || q === j ? .2 : 1); if (q === i) cf.lineTo(x, y); else { const px = c.x + (q - 1) * st, py = c.by[q - 1] - c.h[q - 1] * (q - 1 === i ? .2 : 1); cf.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); } }
        cf.lineTo(c.x + j * st, c.by[j] + .5); for (let q = j; q >= i; q--) cf.lineTo(c.x + q * st, c.by[q] + .5); cf.closePath(); cf.fill(); } i = j + 1; } }
  cf.shadowBlur = 0; cf.fillStyle = 'rgba(234,244,246,.92)'; for (const p of SNW.p) { cf.globalAlpha = Math.min(1, p.life / 18); cf.beginPath(); cf.arc(p.x, p.y, p.r, 0, 6.3); cf.fill(); } cf.globalAlpha = 1; }
function snwBrush(x, y, vx, vy) { for (const c of Object.values(SNW.col)) { if (x < c.x - 6 || x > c.x + c.w + 6) continue; const i = Math.max(0, Math.min(c.n - 1, Math.round((x - c.x) / c.w * (c.n - 1)))); if (Math.abs(y - (c.by[i] - 3)) > 15) continue; let took = 0;
    for (let k = -4; k <= 4; k++) { const j = i + k; if (j < 0 || j >= c.n || c.h[j] < .3) continue; const t = c.h[j] * (1 - Math.abs(k) / 5) * .8; c.h[j] -= t; took += t; }
    if (took > .6) snwClump(x, c.by[i] - 3, vx * .25, Math.min(0, vy * .2) - .4, Math.min(9, Math.round(took * 1.2)), 2.4); } }
function snwLoop(t) { if (!SNW.on) return; const dt = Math.min(48, t - SNW.last || 16); SNW.last = t; if (t - SNW.lastCol > (SNW.hub || t < SNW.hot || KEP.fl.length || KEP.hits.length || KEP.held ? 0 : 400)) { SNW.lastCol = t; try { snwCollect(); } catch (e) { SNW.err = (SNW.err || 0) + 1; SNW.errMsg = String(e && e.stack || e).slice(0, 400); } } try { snwStep(dt); kepStep(dt); snwDraw(); kepDraw(SNW.xf); } catch (e) { /* v132: napaka v enem koraku ne sme za vedno ustaviti snega; zapišemo jo in počistimo stanje */ SNW.err = (SNW.err || 0) + 1; SNW.errMsg = String(e && e.stack || e).slice(0, 400); SNW.col = {}; KEP.fl = []; KEP.sp = []; KEP.hits = []; KEP.held = null; document.body.classList.remove('kep-hold'); } SNW.raf = requestAnimationFrame(snwLoop); }
// varovalka: če zanka snega vseeno obstane (več kot 2,5 s brez sličice na vidnem zavihku), jo zaženemo znova
setInterval(() => { if (!SNW.on || document.visibilityState !== 'visible') return; if (performance.now() - SNW.last > 2500) { SNW.stall = (SNW.stall || 0) + 1; cancelAnimationFrame(SNW.raf); SNW.last = 0; SNW.raf = requestAnimationFrame(snwLoop); } }, 1500);
function snwStart() { if (SNW.on) return; if (!SNW.cb) { const mk = (id, par) => { const c = document.createElement('canvas'); c.id = id; c.setAttribute('aria-hidden', 'true'); par.appendChild(c); return c; }; SNW.cb = mk('snwB', $('#bg')); SNW.cf = mk('snwF', document.body); SNW.xb = SNW.cb.getContext('2d'); SNW.xf = SNW.cf.getContext('2d');
    addEventListener('resize', () => { if (SNW.on) snwSize(); }); addEventListener('pointermove', (e) => { if (!SNW.on) return; const M = SNW.m; if (M.on) { M.vx = e.clientX - M.x; M.vy = e.clientY - M.y; } M.x = e.clientX; M.y = e.clientY; M.on = true; if (Math.hypot(M.vx, M.vy) > 1.2) snwBrush(M.x, M.y, M.vx, M.vy); }, { passive: true });
    document.addEventListener('pointerleave', () => { SNW.m.on = false; }); document.addEventListener('transitionrun', (e) => { if (SNW.on && e.target.classList && e.target.classList.contains('table')) SNW.hot = performance.now() + 1700; }); }
  SNW.on = true; SNW.col = {}; SNW.p = []; SNW.cb.hidden = false; SNW.cf.hidden = false; snwSize(); SNW.last = 0; SNW.raf = requestAnimationFrame(snwLoop); }
function snwStop() { if (!SNW.on) return; SNW.on = false; KEP.fl = []; KEP.sp = []; KEP.hits = []; KEP.held = null; document.body.classList.remove('kep-hold', 'kep-can'); cancelAnimationFrame(SNW.raf); SNW.cb.hidden = true; SNW.cf.hidden = true; SNW.fl = []; SNW.p = []; SNW.col = {}; $$('.snw-p').forEach((e) => e.remove()); }
function snwSync() { const sc = document.body.dataset.screen; if (SNW.on && SNW.scr !== sc) { SNW.col = {}; SNW.p = []; } SNW.scr = sc; if (snwWant()) snwStart(); else snwStop(); $$('#mSize .sz-snow').forEach((e) => { e.hidden = !snwSeason(); }); $$('.sz-snw [data-snw]').forEach((b) => b.classList.toggle('on', (b.dataset.snw === '1') === !!S.snow)); }
$$('.sz-snw [data-snw]').forEach((b) => (b.onclick = () => { S.snow = b.dataset.snw === '1'; try { localStorage.setItem(SNW_KEY, S.snow ? '1' : '0'); } catch (_) {} snwSync(); }));
setInterval(snwSync, 700); snwSync();
window.__snw = SNW; window.__snwAuto = SNW_AUTO; window.__snwProf = SNW_PROF;

/* ---------- v127: kepanje ----------
   Samo na 3D mizi, na računalniku in v sezoni snega (veže se na nastavitev Sneg). Sneg primeš z zadnjega roba mize, zamahneš in spustiš.
   Metati smeš, ko nisi na potezi, zadet pa je lahko vsak. Je samo okras: na karte, potezo in točke ne vpliva.
   Soigralci met vidijo prek sporočila po kanalu sobe (broadcast), v bazo se nič ne piše. Sedeži so pri vsakem na drugem mestu zaslona,
   zato se pošlje samo kdo je vrgel in koga je zadel (ali kam na mizo je padla, v deležih ravnine mize). */
const KEP = { fl: [], sp: [], hits: [], held: null, samp: [], lastThrow: 0, lastTip: 0, rx: {}, spr: null, hint: 0 };
const kepOn = () => SNW.on && document.body.dataset.screen === 'game' && T3D() && !!S.view && S.view.status === 'playing' && !!SNW.F && !!SNW.col.rim;
const kepMyTurn = () => { const v = S.view; return !!v && v.turn === v.me.seat && v.phase !== 'roundEnd'; };
// kepa je gosto modelirana krogla z neravno površino, enkrat izrisana v 12 zasukih (WebGL), potem jo rišemo kot sliko
function kepSprites() { if (KEP.spr) return KEP.spr; const out = [], SZ = 128;
  try { const c = document.createElement('canvas'); c.width = c.height = SZ; const gl = c.getContext('webgl', { alpha: true, antialias: true, preserveDrawingBuffer: true }); if (!gl) throw 0;
    const hs = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); }, L = (a, b, t) => a + (b - a) * t;
    const nz = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z); return L(L(L(hs(X, Y, Z), hs(X + 1, Y, Z), u), L(hs(X, Y + 1, Z), hs(X + 1, Y + 1, Z), u), v), L(L(hs(X, Y, Z + 1), hs(X + 1, Y, Z + 1), u), L(hs(X, Y + 1, Z + 1), hs(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1; };
    const pt = (th, ph) => { const d = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)], k = 1 + .07 * (nz(d[0] * 1.9 + 1.3, d[1] * 1.9, d[2] * 1.9) * .7 + nz(d[0] * 5 + 1.3, d[1] * 5, d[2] * 5) * .22 + nz(d[0] * 13, d[1] * 13 + 1.3, d[2] * 13) * .08); return [d[0] * k, d[1] * k, d[2] * k]; };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], P = [], N = [], I = [], SG = 64, RG = 40;
    for (let r = 0; r <= RG; r++) for (let s = 0; s <= SG; s++) { const th = s / SG * 6.28318, ph = Math.max(.0005, Math.min(3.1411, r / RG * 3.14159)), p = pt(th, ph); let n = cr(sub(pt(th, ph + .01), p), sub(pt(th + .01, ph), p)); const l = Math.hypot(n[0], n[1], n[2]) || 1, sg = (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) < 0 ? -1 : 1; P.push(...p); N.push(n[0] / l * sg, n[1] / l * sg, n[2] / l * sg); }
    for (let r = 0; r < RG; r++) for (let s = 0; s < SG; s++) { const a = r * (SG + 1) + s, b = a + SG + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw 0; return o; }, pg = gl.createProgram();
    gl.attachShader(pg, sh(gl.VERTEX_SHADER, 'attribute vec3 aP,aN;uniform mat3 uR;varying vec3 vN;void main(){vN=uR*aN;vec3 p=uR*aP;gl_Position=vec4(p.xy*.86,-p.z*.5,1.);}'));
    gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec3 vN;void main(){vec3 n=normalize(vN),L=normalize(vec3(-.3,.75,.6));float d=clamp((dot(n,L)+.55)/1.55,0.,1.);vec3 c=vec3(.93,.96,1.)*(mix(vec3(.3,.36,.46),vec3(.46,.54,.64),n.y*.5+.5)+vec3(.78,.74,.68)*d);c+=pow(1.-max(n.z,0.),3.)*.22*vec3(.55,.78,1.);gl_FragColor=vec4(pow(c,vec3(.4545)),1.);}'));
    gl.linkProgram(pg); gl.useProgram(pg); const buf = (d, loc) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); const a = gl.getAttribLocation(pg, loc); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0); };
    buf(P, 'aP'); buf(N, 'aN'); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.enable(gl.DEPTH_TEST); gl.viewport(0, 0, SZ, SZ);
    for (let k = 0; k < 12; k++) { const a = k / 12 * 6.28318, cs = Math.cos(a), sn = Math.sin(a); gl.uniformMatrix3fv(gl.getUniformLocation(pg, 'uR'), false, [1, 0, 0, 0, cs, sn, 0, -sn, cs]); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.drawElements(gl.TRIANGLES, I.length, gl.UNSIGNED_SHORT, 0);
      const o = document.createElement('canvas'); o.width = o.height = SZ; o.getContext('2d').drawImage(c, 0, 0); out.push(o); }
    const px = out[0].getContext('2d').getImageData(SZ / 2, SZ / 2, 1, 1).data; if (px[3] < 200) throw 0; // prazna slika: grafika ni na voljo
  } catch (_) { out.length = 0; const o = document.createElement('canvas'); o.width = o.height = SZ; const x = o.getContext('2d'), g = x.createRadialGradient(SZ * .4, SZ * .36, 4, SZ / 2, SZ / 2, SZ * .43); g.addColorStop(0, '#fff'); g.addColorStop(1, '#c4d8e2'); x.fillStyle = g; x.beginPath(); x.arc(SZ / 2, SZ / 2, SZ * .43, 0, 6.3); x.fill(); out.push(o); }
  KEP.spr = out; return out; }
// velikost na zaslonu za 1 px ravnine mize na tem mestu (dlje na mizi je manjše)
function kepScale(x, y) { if (!SNW.Fi) return 1; let [u, v] = SNW.Fi(x, y); u = Math.max(0, Math.min(SNW.tw - 10, u)); v = Math.max(0, Math.min(SNW.th, v)); const a = SNW.F(u, v), b = SNW.F(u + 10, v); return Math.max(.35, Math.min(1.6, Math.hypot(b[0] - a[0], b[1] - a[1]) / 10)); }
const kepR = (x, y, k) => Math.max(5, (SNW.tw || 900) * .0125 * kepScale(x, y) * (k || 1));
function kepOnTable(x, y) { if (!SNW.Fi) return false; const [u, v] = SNW.Fi(x, y); return u > 0 && u < SNW.tw && v > 0 && v < SNW.th; }
function kepSeatEl(seat) { const z = $('.zone[data-seat="' + seat + '"]'); return z && !z.hidden ? z.querySelector('.zh .avw') : null; }
function kepSeatPt(seat) { const e = kepSeatEl(seat); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2, r.width] : null; }
function kepRimAt(x, y) { const c = SNW.col.rim; if (!c || x < c.x || x > c.x + c.w) return -1; const i = Math.round((x - c.x) / c.w * (c.n - 1)); if (!c.ok[i]) return -1; return y > c.by[i] - c.h[i] - 14 && y < c.by[i] + 12 ? i : -1; }
function kepTake(i) { const c = SNW.col.rim; let s = 0; for (let k = -12; k <= 12; k++) { const j = i + k; if (j >= 0 && j < c.n && c.ok[j]) s += c.h[j]; } if (s < 14) return 0; for (let k = -12; k <= 12; k++) { const j = i + k; if (j >= 0 && j < c.n) c.h[j] *= .1 + .6 * (k / 12) * (k / 12); } return s; }
function kepTip(t) { const now = Date.now(); if (now - KEP.lastTip < 3500) return; KEP.lastTip = now; let e = $('#kepTip'); if (!e) { e = document.createElement('div'); e.id = 'kepTip'; document.body.appendChild(e); } e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function kepFly(a, b, k, seat, T) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); KEP.fl.push({ a, b, k, seat, t: 0, T: T || Math.max(.42, Math.min(.9, d / 1050)), H: Math.max(26, Math.min(170, d * .22)), ph: Math.random() * 12 }); kepSprites(); }
function kepHit(seat, k, mine) { const e = kepSeatEl(seat), p = kepSeatPt(seat); if (!e || !p) return; const v = S.view;
  KEP.hits.push({ seat, t: performance.now(), life: 4200, b: Array.from({ length: 6 }, () => ({ dx: snwR(-.42, .42), dy: snwR(-.4, .4), r: snwR(.16, .34) })) });
  try { e.animate([{ transform: 'none' }, { transform: 'translate(-6px,2px) rotate(-9deg)' }, { transform: 'translate(5px,-1px) rotate(7deg)' }, { transform: 'translate(-3px,1px) rotate(-4deg)' }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.3,.7,.3,1)', composite: 'add' }); } catch (_) {}
  snwClump(p[0], p[1], 0, -1.2, 14, 3);
  // v igri proti računalniškim soigralcem ti kdaj vrnejo (odloči tisti, ki je vrgel, in to sporoči vsem)
  if (mine && v && v.players[seat] && v.players[seat].bot && Math.random() < .55) setTimeout(() => { if (!kepOn()) return; const a = kepSeatPt(seat), t = kepSeatPt(v.me.seat); if (!a || !t) return; kepFly([a[0], a[1]], [t[0], t[1]], 1, v.me.seat); kepSend({ s: seat, t: v.me.seat, k: 1 }); }, 900 + Math.random() * 1300); }
function kepLand(f) { if (f.seat != null) return kepHit(f.seat, f.k, f.mine); if (kepOnTable(f.b[0], f.b[1])) { const [u, v] = SNW.Fi(f.b[0], f.b[1]); KEP.sp.push({ u, v, k: f.k, t: performance.now(), life: 1400, rot: Math.random() * 6 }); snwClump(f.b[0], f.b[1], 0, -1, 12, 2.6); } }
function kepIn(p) { if (!kepOn() || !p || typeof p !== 'object') return; const v = S.view, s = p.s | 0; if (!v.players[s] || s === v.me.seat && p.t !== v.me.seat) return; const now = Date.now(); if (now - (KEP.rx[s] || 0) < 600) return; KEP.rx[s] = now;
  const a = kepSeatPt(s); if (!a) return; const k = Math.max(.8, Math.min(1.3, +p.k || 1));
  if (p.t != null) { const t = kepSeatPt(p.t | 0); if (t) kepFly([a[0], a[1]], [t[0], t[1]], k, p.t | 0); return; }
  const u = Math.max(-.4, Math.min(1.4, +p.u)), w = Math.max(-.4, Math.min(1.4, +p.v)); if (!isFinite(u) || !isFinite(w)) return; kepFly([a[0], a[1]], SNW.F(u * SNW.tw, w * SNW.th), k, null); }
function kepStep(dt) { const s = dt / 1000; for (let i = KEP.fl.length - 1; i >= 0; i--) { const f = KEP.fl[i]; f.t += s / f.T; if (f.t >= 1) { KEP.fl.splice(i, 1); kepLand(f); } } const now = performance.now(); KEP.sp = KEP.sp.filter((x) => now - x.t < x.life); KEP.hits = KEP.hits.filter((x) => now - x.t < x.life);
  if (KEP.held && !kepOn()) { KEP.held = null; document.body.classList.remove('kep-hold'); } }
function kepBall(c, x, y, r, ph) { const S2 = kepSprites(), im = S2[Math.floor(ph) % S2.length], d = r * 2 / .86; c.drawImage(im, x - d / 2, y - d / 2, d, d); }
function kepDraw(c) { if (!KEP.fl.length && !KEP.sp.length && !KEP.hits.length && !KEP.held) return; const now = performance.now(); c.shadowBlur = 0;
  for (const x of KEP.sp) { if (!SNW.F) break; const p = SNW.F(x.u, x.v), k = 1 - (now - x.t) / x.life, r = kepR(p[0], p[1], x.k) * 1.5; c.fillStyle = 'rgba(238,246,250,' + (Math.min(1, k * 2) * .9).toFixed(2) + ')'; for (let i = 0; i < 7; i++) { const a = x.rot + i * .9, d = r * (.25 + (i % 3) * .28); c.beginPath(); c.ellipse(p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d * .5, r * .42, r * .22, 0, 0, 6.3); c.fill(); } }
  for (const h of KEP.hits) { const p = kepSeatPt(h.seat); if (!p) continue; const k = Math.min(1, (1 - (now - h.t) / h.life) * 2.2); c.fillStyle = 'rgba(240,247,251,.95)'; for (const b of h.b) { c.beginPath(); c.arc(p[0] + b.dx * p[2], p[1] + b.dy * p[2] + (1 - k) * 5, b.r * p[2] * k, 0, 6.3); c.fill(); } }
  for (const f of KEP.fl) { const t = f.t, x = f.a[0] + (f.b[0] - f.a[0]) * t, y = f.a[1] + (f.b[1] - f.a[1]) * t, z = 4 * f.H * t * (1 - t), r = kepR(x, y, f.k) * (1 + z / 520);
    if (kepOnTable(x, y)) { c.fillStyle = 'rgba(0,0,0,' + Math.max(.06, .3 - z / 600).toFixed(2) + ')'; c.beginPath(); c.ellipse(x + 2, y + r * .5, r * (1 + z / 300), r * .4 * (1 + z / 300), 0, 0, 6.3); c.fill(); }
    kepBall(c, x, y - z, r, f.ph + t * f.T * 16); }
  if (KEP.held) { const h = KEP.held, r = kepR(h.x, h.y, h.k) * 1.12; if (kepOnTable(h.x, h.y + r)) { c.fillStyle = 'rgba(0,0,0,.24)'; c.beginPath(); c.ellipse(h.x + 2, h.y + r * 1.5, r, r * .38, 0, 0, 6.3); c.fill(); } kepBall(c, h.x, h.y, r, 0); } }
document.addEventListener('pointerdown', (e) => { if (e.button || KEP.held || !kepOn()) return; const i = kepRimAt(e.clientX, e.clientY); if (i < 0) return; if (e.target.closest && e.target.closest('button, a, input, .card, .meld, .modal, .ov')) return;
  if (kepMyTurn()) return kepTip('Na potezi si. Kepaš se lahko, ko čakaš na druge.'); if (Date.now() - KEP.lastThrow < 800) return; const s = kepTake(i); if (!s) return kepTip('Tu je premalo snega. Počakaj, da se nabere.');
  e.preventDefault(); e.stopPropagation(); KEP.held = { x: e.clientX, y: e.clientY, k: Math.max(.85, Math.min(1.25, .8 + s / 110)) }; KEP.samp = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }]; document.body.classList.add('kep-hold'); kepSprites(); }, true);
addEventListener('pointermove', (e) => { if (KEP.held) { KEP.held.x = e.clientX; KEP.held.y = e.clientY; KEP.samp.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); if (KEP.samp.length > 10) KEP.samp.shift(); } else if (SNW.on) document.body.classList.toggle('kep-can', kepOn() && !kepMyTurn() && kepRimAt(e.clientX, e.clientY) >= 0); }, { passive: true });
function kepRelease(e) { const h = KEP.held; if (!h) return; KEP.held = null; document.body.classList.remove('kep-hold'); if (!kepOn()) return; const L = KEP.samp[KEP.samp.length - 1], s0 = KEP.samp.find((s) => L.t - s.t < 110) || L, dt = Math.max(.016, (L.t - s0.t) / 1000), live = e.timeStamp - L.t < 170 && s0 !== L, vx = live ? (L.x - s0.x) / dt : 0, vy = live ? (L.y - s0.y) / dt : 0, sp = Math.hypot(vx, vy), v = S.view, from = [h.x, h.y]; KEP.lastThrow = Date.now();
  if (sp < 420) { if (kepOnTable(h.x, h.y)) { const f = { b: [h.x, h.y + kepR(h.x, h.y, h.k)], k: h.k, seat: null }; kepLand(f); } return; }
  let best = null, ba = .4; for (const p of v.players) { if (p.seat === v.me.seat || p.left) continue; const q = kepSeatPt(p.seat); if (!q) continue; let a = Math.abs(Math.atan2(q[1] - h.y, q[0] - h.x) - Math.atan2(vy, vx)); if (a > Math.PI) a = 6.28318 - a; if (a < ba) { ba = a; best = p.seat; } }
  if (best != null) { const q = kepSeatPt(best); KEP.fl.push({ a: from, b: [q[0], q[1]], k: h.k, seat: best, mine: true, t: 0, T: Math.max(.36, Math.min(.85, Math.hypot(q[0] - h.x, q[1] - h.y) / Math.max(700, sp * .9))), H: Math.max(26, Math.min(170, Math.hypot(q[0] - h.x, q[1] - h.y) * .22)), ph: 0 }); kepSend({ s: v.me.seat, t: best, k: h.k }); return; }
  const d = Math.min(760, sp * .34), b = [h.x + vx / sp * d, h.y + vy / sp * d]; kepFly(from, b, h.k, null); if (SNW.Fi) { const [u, w] = SNW.Fi(b[0], b[1]); kepSend({ s: v.me.seat, t: null, u: u / SNW.tw, v: w / SNW.th, k: h.k }); } }
addEventListener('pointerup', kepRelease, true); addEventListener('pointercancel', kepRelease, true);
// v pogledu od zgoraj kepanja ni: enkrat na igro pokažemo namig s preklopom v 3D (največ trikrat na napravo)
const KEP_HINT = 'romi-kep-hint';
setInterval(() => { const want = SNW.on && document.body.dataset.screen === 'game' && !T3D() && !!S.view && S.view.status === 'playing' && !document.body.classList.contains('mob'); let e = $('#kepHint'); if (!want) { if (e) e.remove(); return; }
  const rid = S.room && S.room.id; if (e || KEP.hint === rid) return; let n = 0; try { n = +localStorage.getItem(KEP_HINT) || 0; } catch (_) {} if (n >= 3) return; KEP.hint = rid; try { localStorage.setItem(KEP_HINT, String(n + 1)); } catch (_) {}
  e = document.createElement('div'); e.id = 'kepHint'; e.innerHTML = '<span>Na 3D mizi se lahko kepaš s soigralci.</span><button type="button" class="kh-go">Preklopi v 3D</button><button type="button" class="kh-x" aria-label="Zapri">×</button>'; document.body.appendChild(e); { const ac = $('.game .acts'), r = ac && ac.getClientRects().length ? ac.getBoundingClientRect() : null; if (r) { e.style.right = Math.max(8, innerWidth - r.right) + 'px'; e.style.bottom = (innerHeight - r.top + 14) + 'px'; } }
  e.querySelector('.kh-x').onclick = () => e.remove(); e.querySelector('.kh-go').onclick = () => { e.remove(); const b = $('.sz-3d [data-3d="1"]'); if (b) b.click(); else { S.t3d = true; apply3d(); } }; setTimeout(() => { if (e.isConnected) e.remove(); }, 14000); }, 1500);
window.__kep = KEP; window.__kepIn = kepIn;

/* ---------- v131: miza Studenec (Polica) ----------
   Miza je slika kamnitega studenca, voda v njej pa prava simulacija valov (mreža 280 x 170, risanje z WebGL).
   Valovi nastanejo ob dogodkih v igri (položena kombinacija, vržena karta, konec runde), ob jokerju s kupa se iz dna dvigne sij.
   Samo na računalniku; na telefonu in pri izklopljenih animacijah ostane mirna slika. Vidi jo samo lastnik mize. */
const WL = { on: false, gw: 280, gh: 170, A: null, B: null, M: null, N: null, glow: -1e9, drip: 0, raf: 0, ready: 0, cv: null, gl: null, bad: false };
const wlWant = () => !WL.bad && !SNW_RM && !document.body.classList.contains('mob') && document.body.dataset.screen === 'game' && document.body.classList.contains('t-studenec') && document.visibilityState === 'visible' && !!$('.game .table');
function wlInit() { if (WL.cv) return true; const cv = document.createElement('canvas'); cv.className = 'wl-c'; cv.setAttribute('aria-hidden', 'true'); const gl = cv.getContext('webgl', { antialias: false, alpha: false }); if (!gl) { WL.bad = true; return false; }
  try { const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw 0; return o; }, pg = gl.createProgram();
    gl.attachShader(pg, sh(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;u.y=1.-u.y;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 u;uniform sampler2D I,N,M;uniform float t,g;void main(){float m=texture2D(M,u).r;vec2 n=(texture2D(N,u).xy*2.-1.)*m;' +
      'vec2 dr=vec2(sin(u.y*9.+t*.35)+sin(u.x*6.-t*.27),cos(u.x*8.+t*.31)+cos(u.y*5.+t*.22))*.0011*m;vec3 c=texture2D(I,u+n*.035+dr).rgb;' +
      'vec3 nv=normalize(vec3(n*5.,1.));float sp=pow(max(dot(nv,normalize(vec3(-.35,-.5,.8))),0.),48.);c+=vec3(.55,.75,.95)*sp*.55*m*smoothstep(.02,.2,length(n));c+=vec3(.10,.22,.30)*(n.x*.9-n.y*1.2)*m;c*=1.+.05*m*sin(u.x*14.+u.y*9.+t*.5);' +
      'vec2 q=(u-vec2(.5,.5)+n*.06)*vec2(1.655,1.);float d=length(q);float an=atan(q.y,q.x);float core=exp(-d*d*26.)*1.25+exp(-d*d*5.)*.4;float rays=.5+.5*sin(an*9.+t*.6+n.x*14.);rays=mix(1.,rays,smoothstep(.04,.3,d));' +
      'float ring=exp(-pow((d-(1.-g)*.62)*11.,2.))*.5;vec3 gc=mix(vec3(.25,.85,.9),vec3(1.,.95,.75),exp(-d*d*40.));c+=gc*(core*rays+ring)*g*m;' +
      'c+=vec3(.75,.88,1.)*exp(-pow((u.x*.8+u.y*.6-.5)*7.,2.))*.035;gl_FragColor=vec4(c,1.);}'));
    gl.linkProgram(pg); if (!gl.getProgramParameter(pg, gl.LINK_STATUS)) throw 0; gl.useProgram(pg);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); const a = gl.getAttribLocation(pg, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const mk = (unit, name) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.uniform1i(gl.getUniformLocation(pg, name), unit); return x; };
    const tI = mk(0, 'I'); WL.tN = mk(1, 'N'); const tM = mk(2, 'M'); WL.uT = gl.getUniformLocation(pg, 't'); WL.uG = gl.getUniformLocation(pg, 'g');
    const n = WL.gw * WL.gh; WL.A = new Float32Array(n); WL.B = new Float32Array(n); WL.M = new Float32Array(n).fill(1); WL.N = new Uint8Array(n * 4);
    const load = (src, unit, tex, cb) => { const im = new Image(); im.onload = () => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im); if (cb) cb(im); WL.ready++; }; im.onerror = () => { WL.bad = true; }; im.src = src; };
    load('backs/stol-studenec.jpg?v=1', 0, tI); load('backs/studenec-maska.png?v=1', 2, tM, (im) => { const c = document.createElement('canvas'); c.width = WL.gw; c.height = WL.gh; const x = c.getContext('2d'); x.drawImage(im, 0, 0, WL.gw, WL.gh); const d = x.getImageData(0, 0, WL.gw, WL.gh).data; for (let i = 0; i < n; i++) WL.M[i] = d[i * 4] / 255; });
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); WL.bad = true; wlStop(); });
  } catch (_) { WL.bad = true; return false; }
  WL.cv = cv; WL.gl = gl; return true; }
function wlDrop(x, y, r, s) { if (!WL.on || !WL.A) return; const W = WL.gw, H = WL.gh, cx = x * W, cy = y * H; for (let j = Math.max(1, Math.floor(cy - r)); j < Math.min(H - 1, cy + r); j++) for (let i = Math.max(1, Math.floor(cx - r)); i < Math.min(W - 1, cx + r); i++) { const d = Math.hypot(i - cx, j - cy); if (d < r) WL.A[j * W + i] -= s * (Math.cos(d / r * Math.PI) + 1) * .5 * WL.M[j * W + i]; } }
/* živi mizi Štiri barve in Stara lipa: vsaka se prižge sama, ko je izbrana */
const ziveMize = [createBarve, createLipa].map((f) => f({ S, $, RMOT, isJ })); if (MOCK) window.__mize = ziveMize;
function wlGlow() { if (!WL.on) return; WL.glow = performance.now(); wlDrop(.5, .5, 13, 2.2); setTimeout(() => wlDrop(.5, .5, 9, 1.4), 380); }
// kje na mizi je element (v deležih slike mize), da val nastane pod pravimi kartami
function wlUV(el) { const cv = WL.cv, tb = cv && cv.parentNode; if (!el || !tb || !cv.offsetWidth) return [.5, .5]; let x = 0, y = 0, e = el; while (e && e !== tb) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } if (e !== tb) return [.5, .5];
  return [Math.max(.06, Math.min(.94, (x + el.offsetWidth / 2 - cv.offsetLeft) / cv.offsetWidth)), Math.max(.08, Math.min(.92, (y + el.offsetHeight / 2 - cv.offsetTop) / cv.offsetHeight))]; }
function wlFrame(ts) { if (!WL.on) return; const gl = WL.gl, cv = WL.cv, W = WL.gw, H = WL.gh;
  if (WL.ready >= 2 && cv.offsetWidth) { const d = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.offsetWidth * d), h = Math.round(cv.offsetHeight * d); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    if (ts > WL.drip) { WL.drip = ts + 3200 + Math.random() * 3600; const a = Math.random() * 6.28; wlDrop(.5 + Math.cos(a) * .36, .5 + Math.sin(a) * .33, 4, .6); }
    let A = WL.A, B = WL.B; const M = WL.M; for (let j = 1; j < H - 1; j++) { const o = j * W; for (let i = 1; i < W - 1; i++) { const k = o + i, m = M[k]; if (m < .04) { B[k] = 0; continue; } B[k] = ((A[k - 1] + A[k + 1] + A[k - W] + A[k + W]) * .5 - B[k]) * .978 * (.6 + .4 * m); } } WL.A = B; WL.B = A; A = WL.A;
    const N = WL.N; for (let j = 1; j < H - 1; j++) { const o = j * W; for (let i = 1; i < W - 1; i++) { const k = o + i, q = k * 4; N[q] = Math.max(0, Math.min(255, 128 + (A[k - 1] - A[k + 1]) * 90)); N[q + 1] = Math.max(0, Math.min(255, 128 + (A[k - W] - A[k + W]) * 90)); N[q + 2] = 255; N[q + 3] = 255; } }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, WL.tN); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, N);
    const k = (ts - WL.glow) / 1000; gl.uniform1f(WL.uT, ts / 1000); gl.uniform1f(WL.uG, k < 0 || k > 3.4 ? 0 : k < .3 ? k / .3 : Math.pow(1 - (k - .3) / 3.1, 1.8)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); cv.classList.add('rdy'); }
  WL.raf = requestAnimationFrame(wlFrame); }
function wlStop() { if (!WL.on) return; WL.on = false; cancelAnimationFrame(WL.raf); if (WL.cv) WL.cv.remove(); }
function wlSync() { if (!wlWant()) return wlStop(); if (!wlInit()) return; const tb = $('.game .table'); if (WL.cv.parentNode !== tb) tb.prepend(WL.cv); if (!WL.on) { WL.on = true; WL.A.fill(0); WL.B.fill(0); WL.raf = requestAnimationFrame(wlFrame); } }
setInterval(wlSync, 600); document.addEventListener('visibilitychange', wlSync);
// dogodki v igri: primerjamo prejšnji in novi pogled
{ const av0 = applyView; applyView = function (v) { const p = S.view; av0(v); if (!WL.on || !p || !v || p.round !== v.round) return; try {
    const cnt = (m) => (m && m.cards ? m.cards.length : 0); const hit = [];
    v.melds.forEach((m, i) => { const before = cnt(p.melds[i]); if (cnt(m) > before) hit.push([i, before ? 1.0 : 1.5, before ? 5 : 7]); });
    if (hit.length) requestAnimationFrame(() => hit.forEach(([i, s, r]) => { const uv = wlUV($('.meld[data-mi="' + i + '"]')); wlDrop(uv[0], uv[1], r, s); }));
    if (v.discardCount > p.discardCount) { const uv = wlUV($('#pDis')); wlDrop(uv[0], uv[1], 5, 1.1); }
    if (v.roundEnd && !p.roundEnd) for (let i = 0; i < 3; i++) setTimeout(() => wlDrop(.5, .5, 16 - i * 3, 3.0 - i * .8), i * 260);
  } catch (_) {} }; }
window.__wl = WL; window.__wlGlow = wlGlow;

/* ---------- v124: nastavitve se shranijo v profil (baza), ne samo v brskalnik ----------
   Brskalnik si nastavitve zapomni samo zase in jih lahko pobriše (zasebno okno, čiščenje, nameščena aplikacija ima svoj spomin).
   Zato jih ob prijavi preberemo iz profila in ob vsaki spremembi shranimo nazaj. Velikosti kart so ločene za računalnik (sz_d) in telefon (sz_m),
   vse ostalo je skupno. Brskalnik ostane kot rezerva, če baza ni dosegljiva. */
const PF = { ready: false, srv: {}, busy: false, uid: null, t: 0 };
const pfSz = () => (document.body.classList.contains('mob') ? 'sz_m' : 'sz_d');
function pfSnap() { const o = { vol: S.vol, snd: S.turnSnd, snow: !!S.snow, sort: { mode: S.sort || 'rank', auto: !!S.sortAuto }, lay: S.layPref || 'set' }; o[pfSz()] = { hand: S.size.hand, pile: S.size.pile, meld: S.size.meld }; if (!document.body.classList.contains('mob')) o.t3d = !!S.t3d; return o; }
function pfApply(p) { const ls = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  if (typeof p.vol === 'number' && p.vol >= 0 && p.vol <= 100 && p.vol !== S.vol) setVol(p.vol);
  if (SND_IDS.includes(p.snd) && p.snd !== S.turnSnd) { S.turnSnd = p.snd; ls(SND_KEY, S.turnSnd); renderSnd(); }
  if (typeof p.snow === 'boolean' && p.snow !== !!S.snow) { S.snow = p.snow; ls(SNW_KEY, S.snow ? '1' : '0'); snwSync(); }
  if (p.sort && SORT_NAME[p.sort.mode] && (p.sort.mode !== S.sort || !!p.sort.auto !== !!S.sortAuto)) { S.sort = p.sort.mode; S.sortAuto = !!p.sort.auto; sortSave(); }
  if ((p.lay === 'set' || p.lay === 'run') && p.lay !== S.layPref) { S.layPref = p.lay; ls('romi-laypref', S.layPref); }
  const z = p[pfSz()]; if (z && ['hand', 'pile', 'meld'].every((k) => z[k] >= 70 && z[k] <= 140) && ['hand', 'pile', 'meld'].some((k) => z[k] !== S.size[k])) { Object.assign(S.size, { hand: z.hand, pile: z.pile, meld: z.meld }); ls(SZ_KEY, JSON.stringify(S.size)); renderSize(); applySizes(); }
  if (typeof p.t3d === 'boolean' && !document.body.classList.contains('mob') && p.t3d !== !!S.t3d) { S.t3d = p.t3d; ls(T3D_KEY, S.t3d ? '1' : '0'); apply3d(); } }
async function pfRpc(fn, args) { if (MOCK) { let M = {}; try { M = JSON.parse(sessionStorage.getItem('romi-mock-prefs') || '{}'); } catch (_) {} if (fn === 'romi_prefs_set') { Object.assign(M, JSON.parse(JSON.stringify(args.p))); try { sessionStorage.setItem('romi-mock-prefs', JSON.stringify(M)); } catch (_) {} } return M; } const { data, error } = await sb.rpc(fn, args || {}); if (error) throw error; return data || {}; }
async function pfLoad() { if (!S.user || PF.uid === S.user.id) return; PF.uid = S.user.id; PF.ready = false; try { PF.srv = (await pfRpc('romi_prefs_get')) || {}; pfApply(PF.srv); PF.ready = true; pfTick(); } catch (e) { console.warn('nastavitve', e && e.message); PF.uid = null; } }
// vsake pol sekunde primerjamo trenutne nastavitve s shranjenimi in pošljemo samo razliko
// baza (jsonb) vrne ključe v drugem vrstnem redu, zato primerjamo urejene; prej se je isto shranjevalo vsakih 1,5 s
const pfKey = (x) => JSON.stringify(x && typeof x === 'object' ? Object.keys(x).sort().map((k) => [k, x[k]]) : x);
async function pfTick() { if (!PF.ready || PF.busy || !S.user) return; const s = pfSnap(), d = {}; let n = 0; for (const k of Object.keys(s)) if (pfKey(s[k]) !== pfKey(PF.srv[k])) { d[k] = s[k]; n++; } if (!n) return;
  const now = Date.now(); if (!PF.t) { PF.t = now; return; } if (now - PF.t < 900) return; PF.t = 0; PF.busy = true; try { PF.srv = (await pfRpc('romi_prefs_set', { p: d })) || PF.srv; } catch (e) { console.warn('nastavitve', e && e.message); Object.assign(PF.srv, d); } finally { PF.busy = false; } }
setInterval(() => { if (S.user && !PF.uid) pfLoad(); pfTick(); }, 500);
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { PF.t = 1; pfTick(); } });
window.__pf = PF;
