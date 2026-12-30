// foqs.romi - povabila na igro: izbira prijateljev, odgovori, povabilo v igri in obvestila na telefon.
// Omejitve (kdo, kako pogosto, dolžina sporočila) preveri strežnik (edge funkcija "romi-invite").
const MSGS = ['Gremo eno rajžo?', 'Eno nahitr?', 'Ale ena runda'];
const FRESH = 30 * 60e3; // povabilo za zdaj velja pol ure
let D = null, on = false, uid = null, ch = null, pres = null, online = new Set(), sent = [], sheet = null, incoming = null, bannerT = 0, started = false;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) {} return null; };
const first = (n) => String(n || '').split(' ')[0];
const hhmm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
const later = (v) => !!v.at && Date.parse(v.at) - Date.now() > 10 * 60e3;
const valid = (v) => (v.at ? Date.parse(v.at) + FRESH : Date.parse(v.created_at) + FRESH) > Date.now();
const fullMsg = (v) => (v.when_txt ? v.msg + (/[.!?]$/.test(v.msg) ? ' ' : '. ') + v.when_txt : v.msg);
export const isOn = () => on;

export function init(d) {
  D = d;
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-iv]'); if (b) act(b.dataset.iv, b); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.iv-m')) close(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && on) pending(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.t === 'inv' && e.data.id) openInvite(e.data.id); });
}

/* ================= vklop ob prihodu na prvo stran ================= */
export async function enter() {
  const u = D.user(); if (!u) return; if (started && uid === u.id) return; started = true; uid = u.id;
  let link = null; try { const p = new URLSearchParams(location.search); link = { inv: p.get('povabilo'), room: p.get('soba') }; if (link.inv || link.room) { p.delete('povabilo'); p.delete('soba'); const q = p.toString(); history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '')); } } catch (_) {}
  try { on = D.MOCK ? true : !!(await D.sb().rpc('romi_invite_on')).data; } catch (_) { on = false; }
  if (link && link.room) joinLink(link.room);
  if (!on) return; D.redraw();
  if (!D.MOCK) {
    ch = D.sb().channel('romi-inv-' + uid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'romi_invites', filter: 'to_id=eq.' + uid }, (m) => { const v = m.new; if (v && v.id && !v.reply && valid(v)) banner(v); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'romi_invites', filter: 'from_id=eq.' + uid }, (m) => { const v = m.new, o = sent.find((x) => x.id === v.id); if (!o || o.reply === v.reply) return; o.reply = v.reply; if (v.reply !== 'y') D.toast(first(v.to_name) + (v.reply === 'l' ? ' pride čez 10 minut' : ' danes ne more'), v.reply === 'l' ? 'ok' : undefined); D.room() && D.renderRoom(); })
      .subscribe();
    pres = D.sb().channel('romi-online', { config: { presence: { key: uid } } });
    pres.on('presence', { event: 'sync' }, () => { online = new Set(Object.keys(pres.presenceState())); stamp(); }).subscribe((s) => { if (s === 'SUBSCRIBED') pres.track({ t: 1 }); });
  } else mockStart();
  pushKeep();
  if (link && link.inv) openInvite(link.inv); else { pending(); setTimeout(ask, 3500); }
}
async function pending() {
  if (D.MOCK) return;
  try { const { data } = await D.sb().from('romi_invites').select('*').eq('to_id', uid).is('reply', null).gt('created_at', new Date(Date.now() - 12 * 3600e3).toISOString()).order('created_at', { ascending: false }).limit(5);
    const v = (data || []).find(valid); if (v && !(incoming && incoming.id === v.id) && ls('romi-inv-x') !== v.id) { const r = await roomOf(v.room_id); if (r.room && r.room.status === 'waiting' && r.players.length < 4 && !r.players.some((p) => p.user_id === uid)) banner(v); } } catch (_) {}
}
async function roomOf(id) {
  if (D.MOCK) { const m = window.__mockRooms(); return { room: m.rooms[0], players: m.players.filter((p) => p.user_id !== 'me').slice(0, 1) }; }
  const [{ data: room }, { data: players }] = await Promise.all([D.sb().from('romi_rooms').select('*').eq('id', id).maybeSingle(), D.sb().from('romi_players').select('user_id,name').eq('room_id', id)]);
  return { room, players: players || [] };
}
async function fn(body) { return D.MOCK ? mockFn(body) : D.fn(body); }

/* ================= koga povabim ================= */
const inOwnRoom = () => { const r = D.room(); return document.body.dataset.screen === 'create' && r && r.status === 'waiting' && r.admin === uid ? r : null; };
function whenOpts() {
  const now = new Date(), e = new Date(now); e.setHours(20, 0, 0, 0); const df = (e - now) / 60e3;
  if (df < 30 || df > 690) { e.setTime(now.getTime() + 30 * 60e3); if (e.getMinutes() || e.getSeconds()) e.setHours(e.getHours() + 1, 0, 0, 0); }
  return [['Zdaj', {}], ['Čez 15 minut', { mins: 15 }], ['Ob ' + hhmm(e), { at: e.toISOString() }]];
}
export async function open() {
  if (!on || $('.iv-m')) return;
  sheet = { more: false, sel: new Set(), msg: MSGS[0], when: 0, whens: whenOpts(), stake: 0, room: inOwnRoom(), people: null, busy: false };
  draw(); const my = sheet;
  try { const r = await fn({ action: 'list' }); if (sheet !== my) return; const inRoom = new Set(my.room ? D.players().map((p) => p.user_id) : []); my.people = (r.people || []).filter((p) => !inRoom.has(p.id)); D.looks(my.people.map((p) => p.id)).then(() => sheet === my && draw()); draw(); }
  catch (e) { if (sheet === my) { close(); D.toast(e.message, 'bad'); } }
}
export function close() { const m = $('.iv-m'); if (!m) return false; m.remove(); sheet = null; document.body.classList.remove('iv-on'); return true; }
function modal(html, cls = '') { $('.iv-m')?.remove(); const m = document.createElement('div'); m.className = 'modal iv-m ' + cls; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.innerHTML = html; m.addEventListener('click', (e) => { if (e.target === m) close(); }); document.body.appendChild(m); document.body.classList.add('iv-on'); D.fire(m); return m; }
const isLive = (p) => online.has(p.id);
const stTxt = (p) => (isLive(p) ? 'v Romiju' : p.push ? 'dobi obvestilo' : 'brez obvestil');
const face = (p, i, k) => `<span class="iv-av${isLive(p) ? ' on' : ''}" data-dot="${p.id}">${D.av(p.name, i, p.id, k + i)}</span>`;
function draw() {
  const s = sheet; if (!s) return; const E = D.esc, L = s.people; const top = $('.iv-list')?.scrollTop || 0;
  const btn = `<button class="btn pri iv-go" data-iv="send"></button>`;
  const msgs = `<div class="iv-msgs">${MSGS.map((m, i) => `<button class="iv-ch" data-iv="msg" data-i="${i}">${E(m)}</button>`).join('')}</div>`;
  const empty = L && !L.length ? '<p class="iv-none">Tukaj bodo igralci, ko z njimi odigraš prvo igro. Do takrat jim pošlji povezavo do sobe.</p>' : !L ? '<p class="iv-none">Nalagam igralce …</p>' : '';
  const crew = (L || []).filter((p) => p.crew);
  const head = `<div class="iv-h"><div><h2>Povabi na igro</h2><p>${s.room ? 'Izbrani dobijo obvestilo in pridejo v tvojo sobo.' : 'Izbrani dobijo obvestilo, tebi se odpre soba.'}</p></div><button class="x-close" data-iv="close" aria-label="Zapri">×</button></div>`;
  let body;
  if (!s.more) body = `<div class="iv-l">Koga povabiš?<button data-iv="all"></button></div>${empty || `<div class="iv-list iv-ppl">${L.map((p, i) => `<button class="iv-pc${p.push || isLive(p) ? '' : ' no'}" data-iv="p" data-id="${p.id}"><span class="iv-t">✓</span>${face(p, i, 'iva')}<b>${E(first(p.name))}</b><small data-st="${p.id}">${stTxt(p)}</small></button>`).join('')}</div>`}<div class="iv-l">Kaj jim napišeš?<button data-iv="more">Prilagodi</button></div>${msgs}${btn}`;
  else {
    const coins = D.coins(), stakes = [0, 10, 50, 100];
    body = `<div class="iv-two"><div><div class="iv-l">Koga povabiš?</div>${empty || `<div class="iv-seg">${crew.length ? '<button class="iv-ch" data-iv="crew">Zadnja ekipa</button>' : ''}<button class="iv-ch" data-iv="all"></button></div><div class="iv-list">${L.map((p, i) => `<button class="iv-row" data-iv="p" data-id="${p.id}">${face(p, i, 'ivb')}<span class="iv-n"><b>${E(p.name)}</b><small data-st="${p.id}">${stTxt(p)}</small></span><span class="iv-t">✓</span></button>`).join('')}</div>`}</div>
      <div><div class="iv-l">Tvoje sporočilo<span id="ivC"></span></div><input class="inp" id="ivMsg" maxlength="60" autocomplete="off" aria-label="Tvoje sporočilo" value="${E(s.msg)}">${msgs}<div class="iv-l">Kdaj?</div><div class="iv-seg">${s.whens.map((w, i) => `<button class="iv-ch" data-iv="when" data-i="${i}">${w[0]}</button>`).join('')}</div>${s.room ? '' : `<div class="iv-l">Vložek</div><div class="iv-seg">${stakes.map((n) => `<button class="iv-ch" data-iv="stake" data-i="${n}"${n > coins ? ' disabled' : ''}>${n || 'Brez'}</button>`).join('')}</div>`}<button class="iv-lnk iv-less" data-iv="more">Manj možnosti</button></div></div>${btn}`;
  }
  let m = $('.iv-m'); const html = `<div class="modal-in iv-in${s.more ? ' b' : ''}">${head}${body}</div>`;
  if (m && m.dataset.k === 's') { m.innerHTML = html; D.fire(m); } else { m = modal(html); m.dataset.k = 's'; }
  const li = $('.iv-list'); if (li) li.scrollTop = top;
  const inp = $('#ivMsg'); if (inp) inp.oninput = () => { s.msg = inp.value; mark(); };
  mark();
}
// samo označi izbrano, brez ponovnega izrisa (vnos in drsnik ostaneta, kjer sta)
function mark() {
  const s = sheet; if (!s || !$('.iv-m')) return; const L = s.people || [], set = (b, v) => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); };
  $$('.iv-m [data-iv="p"]').forEach((b) => set(b, s.sel.has(b.dataset.id))); $$('.iv-m [data-iv="msg"]').forEach((b) => set(b, MSGS[b.dataset.i] === s.msg));
  $$('.iv-m [data-iv="when"]').forEach((b) => set(b, +b.dataset.i === s.when)); $$('.iv-m [data-iv="stake"]').forEach((b) => set(b, +b.dataset.i === s.stake));
  const all = L.slice(0, 12), isAll = all.length > 0 && all.every((p) => s.sel.has(p.id)), a = $('.iv-m [data-iv="all"]'); if (a) { a.hidden = !L.length; if (s.more) { a.textContent = 'Vsi'; set(a, isAll); } else a.textContent = isAll ? 'Počisti' : 'Izberi vse'; }
  const cr = L.filter((p) => p.crew), cb = $('.iv-m [data-iv="crew"]'); if (cb) set(cb, cr.length === s.sel.size && cr.every((p) => s.sel.has(p.id)));
  const c = $('#ivC'); if (c) c.textContent = s.msg.length + '/60';
  const g = $('.iv-go'); g.disabled = s.busy || !s.sel.size || !s.msg.trim(); g.textContent = s.busy ? 'Pošiljam …' : !s.sel.size ? 'Izberi, koga povabiš' : !s.msg.trim() ? 'Napiši sporočilo' : s.room ? 'Pošlji povabilo' : 'Povabi in odpri sobo';
}
function stamp() { if (!sheet || !sheet.people) return; sheet.people.forEach((p) => { $$(`.iv-m [data-st="${p.id}"]`).forEach((e) => { e.textContent = stTxt(p); }); $$(`.iv-m [data-dot="${p.id}"]`).forEach((e) => e.classList.toggle('on', isLive(p))); $$(`.iv-pc[data-id="${p.id}"]`).forEach((e) => e.classList.toggle('no', !p.push && !isLive(p))); }); }
async function send() {
  const s = sheet; if (!s || s.busy || !s.sel.size || !s.msg.trim()) return; s.busy = true; mark();
  try {
    let room = s.room; if (!room) { room = await D.create(s.stake); if (!room) { s.busy = false; return mark(); } }
    let r = null, err = null; try { r = await fn({ action: 'send', room_id: room.id, ids: [...s.sel], msg: s.msg.trim(), ...s.whens[s.when][1] }); } catch (e) { err = e; }
    close(); await loadSent(room.id); if (!s.room) await D.enterRoom(room); else D.renderRoom();
    if (err) D.toast(err.message, 'bad'); else if (r.sent.length) D.toast(r.sent.length === 1 ? 'Povabilo je poslano' : 'Povabila so poslana', 'ok');
    if (r && r.wait.length) setTimeout(() => D.toast('Povabilo že ima: ' + r.wait.map(first).join(', ') + '. Znova lahko čez 10 minut.'), r.sent.length ? 2600 : 0);
    else if (r && r.limit) D.toast('Za to uro je povabil dovolj. Poskusi kasneje.', 'bad');
  } catch (e) { s.busy = false; if (sheet === s) mark(); D.toast(e.message, 'bad'); }
}

/* ================= v sobi ================= */
let sentRoom = null;
async function loadSent(id) { if (D.MOCK) { sent = mockSent; sentRoom = id; return; } try { const { data } = await D.sb().from('romi_invites').select('id,room_id,to_id,to_name,reply,at,created_at').eq('from_id', uid).eq('room_id', id).order('created_at'); const by = new Map(); (data || []).forEach((v) => by.set(v.to_id, v)); sent = [...by.values()]; sentRoom = id; } catch (_) {} }
const ST = (v) => (v.reply === 'y' ? ['pride', 'y'] : v.reply === 'l' ? ['pride čez 10 minut', 'l'] : v.reply === 'n' ? ['danes ne', ''] : ['povabilo poslano', '']);
export function seat(admin) { return on && admin ? '<button type="button" class="rpl empty iv-seat" data-iv="open"><span class="av empty">+</span><span class="nm">Povabi igralca</span></button>' : '<div class="rpl empty"><div class="av empty">+</div><div class="nm">Prosto mesto</div></div>'; }
export function roomDraw(el, room, players) {
  if (!on || room.admin !== uid) return;
  if (sentRoom !== room.id) { sentRoom = room.id; sent = []; loadSent(room.id).then(() => sent.length && D.renderRoom()); }
  const L = sent.filter((v) => !players.some((p) => p.user_id === v.to_id)), free = 4 - players.length;
  const d = document.createElement('div'); d.className = 'iv-sent';
  d.innerHTML = (L.length ? `<div class="iv-l">Povabljeni${L.length > free && free > 0 ? `<span>${free === 1 ? 'prvi dobi mesto' : free === 2 ? 'prva dva dobita mesto' : 'prvi trije dobijo mesto'}</span>` : ''}</div><div class="iv-ss">${L.map((v) => { const [t, c] = ST(v); return `<div class="iv-s"><b>${D.esc(first(v.to_name))}</b><span class="${c}">${t}</span></div>`; }).join('')}</div>` : '') + (free > 0 ? '<button type="button" class="iv-lnk" data-iv="copy">Kopiraj povezavo do sobe</button>' : '');
  el.appendChild(d);
}
async function copy(b) {
  const r = D.room(); if (!r) return; const t = 'https://foqs.si/romi/?soba=' + r.id; let ok = true;
  try { await navigator.clipboard.writeText(t); } catch (_) { const x = document.createElement('textarea'); x.value = t; document.body.append(x); x.select(); ok = document.execCommand('copy'); x.remove(); }
  if (!ok) return D.toast('Povezave ni bilo mogoče kopirati', 'bad'); b.textContent = 'Povezava je kopirana'; setTimeout(() => { b.textContent = 'Kopiraj povezavo do sobe'; }, 1800);
}
async function joinLink(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await new Promise((r) => setTimeout(r, 600)); const cur = D.room(); if (cur) { if (cur.id !== id) D.toast('Najprej zapusti to sobo, potem odpri povezavo še enkrat.'); return; }
  await go(id);
}
// vstop v sobo; vrne true, ko sediš v njej
async function go(id) {
  const { room, players } = await roomOf(id);
  if (!room || room.private || room.status === 'finished') { D.toast('Te sobe ni več'); return false; }
  const cur = D.room();
  if (cur && cur.id === room.id) return true;
  if (!players.some((p) => p.user_id === uid)) {
    if (room.status !== 'waiting') { D.toast('Igra v tej sobi že teče'); return false; }
    if (players.length >= 4) { D.toast('Soba je že polna'); return false; }
    if (cur) { if (D.players().filter((p) => !p.is_bot).length > 1 && !confirm('Zapustiš sobo, v kateri si zdaj?')) return false; await D.leave(); }
    if (!(await D.join(room.id))) return false;
  }
  await D.enterRoom(room); return true;
}

/* ================= povabilo, ki ga dobim ================= */
const playing = () => document.body.dataset.screen === 'game';
function banner(v) {
  if (ls('romi-inv-x') === v.id || $('.iv-ans')) return; incoming = v; $('.iv-b')?.remove(); const b = document.createElement('div'); b.className = 'iv-b'; b.setAttribute('role', 'alert'); const g = playing(), lt = later(v);
  b.innerHTML = `<img src="icon-192.png" alt=""><div><b>${D.esc(v.from_name)} te vabi na Rome</b><p>${D.esc(fullMsg(v))}</p><div class="iv-bb"><button class="btn pri" data-iv="${g ? 'rl' : 'ry'}">${g ? 'Čez 10 minut' : lt ? 'Pridem' : 'Pridruži se'}</button><button class="btn" data-iv="rn">Danes ne</button></div></div><button class="iv-bx" data-iv="hide" aria-label="Skrij">×</button>`;
  document.body.appendChild(b); D.snd(); clearTimeout(bannerT); bannerT = setTimeout(hide, g ? 25000 : 120000);
}
function hide() { clearTimeout(bannerT); $('.iv-b')?.remove(); }
async function openInvite(id) {
  let v = incoming && incoming.id === id ? incoming : null;
  if (!v) { if (D.MOCK) v = mockInv(); else { try { v = (await D.sb().from('romi_invites').select('*').eq('id', id).maybeSingle()).data; } catch (_) {} } }
  if (!v || v.to_id !== uid) return D.toast('Tega povabila ni več'); hide(); incoming = v; close();
  const { room, players } = await roomOf(v.room_id); const gone = !room || room.status !== 'waiting', full = !gone && players.length >= 4 && !players.some((p) => p.user_id === uid);
  const info = gone ? 'Te sobe ni več. Odpri svojo in povabi nazaj.' : full ? 'Soba je že polna.' : 'Igra do ' + (room.goal || 500) + ' · ' + (room.stake > 0 ? 'vložek ' + room.stake : 'brez vložka');
  const can = !gone && !full, g = playing();
  const m = modal(`<div class="modal-in iv-in iv-an"><button class="x-close" data-iv="close" aria-label="Zapri">×</button><span class="iv-big">${D.av(v.from_name, 0, v.from_id, 'ivf')}</span><h2>${D.esc(v.from_name)} te vabi</h2><p class="iv-say">${D.esc(fullMsg(v))}</p><p class="iv-inf">${info}</p>${can && !g ? '<button class="btn pri iv-go" data-iv="ry">Pridem</button>' : ''}${can ? '<div class="iv-half"><button class="btn" data-iv="rl">Čez 10 minut</button><button class="btn" data-iv="rn">Danes ne</button></div>' : ''}${v.from_id === uid ? '' : '<button class="iv-lnk mu" data-iv="mute">Utišaj povabila tega igralca</button>'}</div>`, 'iv-ans'); m.dataset.k = 'a';
}
async function reply(k) {
  const v = incoming; if (!v || v.busy) return; v.busy = true; $$('.iv-b .btn,.iv-ans .btn').forEach((b) => (b.disabled = true)); const n = first(v.from_name);
  try {
    if (k === 'y' && !later(v)) { if (!(await go(v.room_id))) { hide(); close(); return; } }
    hide(); close(); ls('romi-inv-x', v.id); await fn({ action: 'reply', id: v.id, reply: k });
    if (k !== 'y' || later(v)) D.toast(k === 'l' ? n + ' vidi, da prideš čez 10 minut' : k === 'n' ? n + ' vidi, da danes ne igraš' : n + ' vidi, da prideš', 'ok');
  } catch (e) { D.toast(e.message, 'bad'); $$('.iv-b .btn,.iv-ans .btn').forEach((b) => (b.disabled = false)); } finally { v.busy = false; }
}

/* ================= obvestila na telefon ================= */
const iosDev = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
let mockPush = false;
export function pushState() { if (D.MOCK) return mockPush ? 'on' : 'off'; if (!canPush()) return iosDev() ? 'ios' : 'none'; if (Notification.permission === 'denied') return 'denied'; return Notification.permission === 'granted' && ls('romi-push') === uid ? 'on' : 'off'; }
const b64 = (s) => { const t = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(t, (c) => c.charCodeAt(0)); };
async function subscribe() {
  await navigator.serviceWorker.register('sw.js'); const reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription();
  if (!s) { const { key } = await fn({ action: 'key' }); s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }); }
  await fn({ action: 'sub', sub: s.toJSON() }); ls('romi-push', uid); ls('romi-push-t', String(Date.now())); return s;
}
async function pushOn() {
  if (D.MOCK) { mockPush = true; return true; }
  const p = await Notification.requestPermission(); if (p !== 'granted') { D.toast(p === 'denied' ? 'Obvestila so blokirana. Dovoliš jih v nastavitvah telefona ali brskalnika.' : 'Obvestila niso vklopljena'); return false; }
  try { await subscribe(); return true; } catch (e) { console.warn('obvestila', e); D.toast('Obvestil na tej napravi ni bilo mogoče vklopiti', 'bad'); return false; }
}
export async function pushOff() {
  if (D.MOCK) { mockPush = false; return; } if (ls('romi-push') !== uid) return; ls('romi-push', null);
  try { const reg = await navigator.serviceWorker.getRegistration(); const s = reg && (await reg.pushManager.getSubscription()); if (s) { await fn({ action: 'unsub', endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe(); } } catch (_) {}
}
// naslov naprave se lahko zamenja, zato ga enkrat na dan potrdimo
async function pushKeep() { if (D.MOCK || !canPush() || pushState() !== 'on' || Date.now() - (+ls('romi-push-t') || 0) < 864e5) return; try { await subscribe(); } catch (_) {} }
async function pushTest() { if (D.MOCK) return true; const reg = await navigator.serviceWorker.getRegistration(), s = reg && (await reg.pushManager.getSubscription()); return !!s && (await fn({ action: 'test', endpoint: s.endpoint })).ok; }
export const wantAsk = () => on && pushState() === 'off';
// vprašanje se na telefonu pokaže samo, ko ni odprto nič drugega; "Ne zdaj" velja dva tedna
function ask() {
  if (!wantAsk() || !document.body.classList.contains('mob') || document.body.dataset.screen !== 'lobby' || Date.now() - (+ls('romi-push-no') || 0) < 14 * 864e5) return;
  if (D.modalOpen() || $('.iv-b')) return void setTimeout(ask, 6000); askNow();
}
function askNow() { const m = modal(`<div class="modal-in iv-in iv-an"><img class="iv-ic" src="icon-192.png" alt=""><h2>Ti javimo, ko te kdo povabi?</h2><p class="iv-inf">Obvestilo dobiš samo, ko te kdo povabi na igro. Izklopiš ga lahko kadarkoli v nastavitvah.</p><button class="btn pri iv-go" data-iv="pon">Vklopi obvestila</button><button class="iv-lnk mu" data-iv="pno">Ne zdaj</button></div>`); m.dataset.k = 'q'; }
export function settings(el) {
  if (!el) return; el.hidden = !on; if (!on) return; const s = pushState(), P = (h) => `<p class="sz-hint">${h}</p>`;
  el.innerHTML = `<div class="sz-sec sz-sec2">Obvestila o povabilih</div>${s === 'ios' ? P('Na iPhonu najprej dodaj Romi na domači zaslon in ga odpri od tam. Potem jih vklopiš tukaj.') : s === 'none' ? P('Ta brskalnik ne podpira obvestil.') : s === 'denied' ? P('Obvestila so blokirana. Dovoli jih v nastavitvah telefona ali brskalnika, potem jih vklopiš tukaj.') : `<div class="sz-pre"><button data-iv="son" class="${s === 'on' ? 'on' : ''}">Vklopljena</button><button data-iv="sof" class="${s === 'on' ? '' : 'on'}">Izklopljena</button></div>${P(s === 'on' ? 'Ko te kdo povabi na igro, ti pride obvestilo na to napravo. <button class="iv-lnk" data-iv="ptest">Pošlji poskusno</button>' : 'Vklopiš jih za vsako napravo posebej.')}`}<div class="iv-mut"></div>`;
  if (!D.MOCK) fn({ action: 'muted' }).then((r) => { const m = $('.iv-mut', el); if (m && r.muted.length) m.innerHTML = r.muted.map((x) => `<div class="iv-s"><b>${D.esc(x.name)}</b><button class="iv-lnk" data-iv="unmute" data-id="${x.id}">Spet dovoli povabila</button></div>`).join(''); }).catch(() => {});
}

/* ================= kliki ================= */
async function act(k, b) {
  const s = sheet;
  if (k === 'open') return open(); if (k === 'close') return close(); if (k === 'send') return send(); if (k === 'copy') return copy(b);
  if (k === 'hide') { if (incoming) ls('romi-inv-x', incoming.id); return hide(); }
  if (k === 'ry' || k === 'rl' || k === 'rn') return reply(k[1]);
  if (k === 'askp') return askNow();
  if (k === 'pno') { ls('romi-push-no', String(Date.now())); return close(); }
  if (k === 'pon') { b.disabled = true; const ok = await pushOn(); b.disabled = false; if (ok) { close(); D.toast('Obvestila so vklopljena', 'ok'); D.redraw(); } return; }
  if (k === 'son' || k === 'sof') { if (b.classList.contains('on')) return; if (k === 'son') await pushOn(); else await pushOff(); settings($('#ivSet')); return D.redraw(); }
  if (k === 'ptest') { b.disabled = true; try { D.toast((await pushTest()) ? 'Poslano. Obvestilo pride v nekaj sekundah.' : 'Obvestila ni bilo mogoče poslati. Izklopi in znova vklopi obvestila.', 'ok'); } catch (e) { D.toast(e.message, 'bad'); } b.disabled = false; return; }
  if (k === 'mute') { try { await fn({ action: 'mute', user_id: incoming.from_id }); b.textContent = 'Povabila so utišana'; b.disabled = true; } catch (e) { D.toast(e.message, 'bad'); } return; }
  if (k === 'unmute') { try { await fn({ action: 'mute', user_id: b.dataset.id, on: false }); b.closest('.iv-s').remove(); } catch (e) { D.toast(e.message, 'bad'); } return; }
  if (!s || s.busy) return;
  if (k === 'more') { s.more = !s.more; if (!s.more && !MSGS.includes(s.msg)) s.msg = MSGS[0]; if (!s.more) { s.when = 0; s.stake = 0; } return draw(); }
  if (k === 'p') { const id = b.dataset.id; if (s.sel.has(id)) s.sel.delete(id); else if (s.sel.size >= 12) D.toast('Naenkrat lahko povabiš 12 igralcev'); else s.sel.add(id); }
  if (k === 'all') { const a = (s.people || []).slice(0, 12), full = a.every((p) => s.sel.has(p.id)); s.sel = new Set(full ? [] : a.map((p) => p.id)); }
  if (k === 'crew') s.sel = new Set(s.people.filter((p) => p.crew).map((p) => p.id));
  if (k === 'msg') { s.msg = MSGS[b.dataset.i]; const i = $('#ivMsg'); if (i) i.value = s.msg; }
  if (k === 'when') s.when = +b.dataset.i; if (k === 'stake') s.stake = +b.dataset.i;
  mark();
}

/* ================= testni način (?mock=1): nič ne gre na strežnik ================= */
let mockSent = [];
const mockInv = () => ({ id: 'm1', room_id: 'r1', from_id: 'b1', to_id: uid, from_name: 'Jaka', msg: MSGS[0], when_txt: '', at: null, created_at: new Date().toISOString() });
function mockStart() { online = new Set(['b1', 'q4']); if (/[?&]inv=1/.test(location.search)) setTimeout(() => banner(mockInv()), 1200); window.__iv = { banner: () => banner(mockInv()), ask: askNow, answer: () => openInvite('m1') }; }
async function mockFn(b) {
  await new Promise((r) => setTimeout(r, 120));
  if (b.action === 'list') return { people: [['q1', 'Maja', 1, 1], ['q2', 'Nejc', 1, 1], ['b1', 'Jaka', 1, 1], ['q3', 'Luka', 1], ['q4', 'Tina', 0], ['q5', 'Anja', 0]].map(([id, name, push, crew]) => ({ id, name, push: !!push, crew: !!crew })) };
  if (b.action === 'send') { window.__ivSent = b; const nm = { q1: 'Maja', q2: 'Nejc', b1: 'Jaka', q3: 'Luka', q4: 'Tina', q5: 'Anja' }, dup = b.ids.filter((i) => mockSent.some((v) => v.to_id === i)), nw = b.ids.filter((i) => !dup.includes(i)); mockSent = mockSent.concat(nw.map((i) => ({ id: 's' + i, to_id: i, to_name: nm[i], reply: null }))); sent = mockSent;
    nw.forEach((i, n) => setTimeout(() => { const v = mockSent.find((x) => x.to_id === i); v.reply = ['l', 'n', 'y'][n % 3]; if (D.room()) D.renderRoom(); }, 2500 + n * 1200)); return { sent: nw.map((i) => nm[i]), wait: dup.map((i) => nm[i]), limit: false }; }
  window.__ivLast = b; return { ok: true, muted: [] };
}
