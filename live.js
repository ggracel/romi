// foqs.romi - igre v živo: prave karte na mizi, točke v aplikaciji. Vse gre prek funkcij romi_live_* v bazi.
import { qrSVG } from './qr.js?v=1';
let D = null, root = null, G = null, T = null, ac = null, skew = 0, shown = {};
const L = { ent: null, out: null, cur: 0, sg: 1, idx: 0, how: 'round', nm: 'Ambrus', goal: 500, mine: {}, on: false };
const COL = ['#46BEC5', '#f0c35a', '#b28cf0', '#7be0a0', '#f2a39c', '#7fb8f0'];
const NAMES = ['Ambrus', 'Zagradec', 'Krka', 'Muljava', 'Ivančna', 'Višnja Gora', 'Bič'];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];
const uid = () => (D.user() || {}).id;
const sgn = (v) => (v > 0 ? '+' : '') + v, sum = (a) => a.reduce((x, y) => x + y, 0);
const first = (n) => String(n || '?').trim().slice(0, 1).toUpperCase();
function tick(f = 1500, g = .03) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), q = ac.createGain(); o.frequency.value = f; q.gain.setValueAtTime(g, ac.currentTime); q.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .06); o.connect(q); q.connect(ac.destination); o.start(); o.stop(ac.currentTime + .07); } catch (_) {} }
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };
function chime() { [880, 1320, 1760].forEach((f, i) => setTimeout(() => tick(f, .04), i * 80)); }
function cnt(el, from, to, ms = 700) { const t0 = performance.now(); const st = (t) => { const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1 && el.isConnected) requestAnimationFrame(st); }; requestAnimationFrame(st); }
const av = (i, s, pl) => { const p = (pl || G.players)[i] || {}; return `<span class="lv-av" style="background:${COL[i % COL.length]}${s ? ';width:' + s + 'px;height:' + s + 'px;font-size:' + Math.round(s * .36) + 'px' : ''}">${esc(first(p.name))}</span>`; };
const totals = (g) => g.players.map((_, i) => (g.rounds || []).reduce((a, r) => a + (+r[i] || 0), 0));
const nameOf = (g, id) => ((g.players.find((p) => p.id === id) || {}).name || 'Igralec');
const fair = '<div class="lv-fair"><i>♥</i>Bodi pošten. Lestvica je za vse nas.</div>';
let tt; function say(m) { const t = root.querySelector('#lvToast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); }
const stop = () => { clearInterval(T); T = null; };
function take(g) { if (g && g.now) skew = Date.now() - Date.parse(g.now); return g; }

/* ---------- strežnik ---------- */
async function rpc(fn, args) {
  if (D.MOCK) return mock(fn, args || {});
  const { data, error } = await D.sb().rpc(fn, args || {});
  if (error) { const m = String(error.message || ''); throw new Error(/^[A-ZČŠŽ]/.test(m) && m.length < 120 && !/function|column|relation|JSON|permission|schema/i.test(m) ? m : 'Nekaj je šlo narobe. Poskusi še enkrat.'); }
  return data;
}
async function run(fn, args, btn) { try { if (btn) btn.disabled = true; const r = await rpc(fn, args); return r === undefined ? null : r; } catch (e) { say(e.message); return undefined; } finally { if (btn && btn.isConnected) btn.disabled = false; } }
const key = (g) => (g ? [g.status, g.players.length, (g.rounds || []).length, Object.keys(g.confirms || {}).length, g.updated_at].join('|') : '');
function poll(ms) { stop(); T = setInterval(async () => { if (!G || !L.on || document.hidden) return; let g; try { g = await rpc('romi_live_get', { p_id: G.id }); } catch (_) { return; } if (!L.on || !G) return; if (!g) { G = null; stop(); say('Miza je zaprta.'); return home(); } if (key(g) !== key(G)) { const joined = g.players.length > G.players.length; G = take(g); if (joined) { tick(1300); buzz(12); } route(); } }, ms); }

/* ---------- okvir ---------- */
function scr(h, cta) { stop(); root.innerHTML = `<div class="lv-col"><div class="lv-scr">${h}</div>${cta ? `<div class="lv-cta">${cta}</div>` : ''}<div class="lv-toast" id="lvToast"></div></div>`; const s = root.querySelector('.lv-scr'); const c = root.querySelector('.lv-cta'); if (c) s.style.paddingBottom = (c.offsetHeight + 24) + 'px'; return s; }
const head = (r) => `<div class="lv-top"><span class="lv-mono">foqs.romi · v živo</span><span class="lv-sp"></span>${r || ''}<button class="lv-x" data-x aria-label="Zapri">×</button></div>`;
const liveTag = () => `<span class="lv-live"><i></i>${esc((G.name || 'MIZA').toUpperCase())}</span>`;
function route() { if (!G) return home(); const me = uid(), adm = G.admin === me;
  if (G.status === 'waiting') return lobby();
  if (G.status === 'playing') return adm ? play() : watch();
  if (G.status === 'void') { G = null; return home(); }
  return finish(); }

/* 1 · začetek: koda, odprte mize, obvestila o vpisanih igrah */
const rank = (g) => g.players.map((_, i) => i).sort((a, b) => (g.totals[b] || 0) - (g.totals[a] || 0));
const board = (g, me) => rank(g).map((i, k) => `<div class="lv-join"><b class="lv-pl ${k ? '' : 'g'}">${k + 1}.</b>${av(i, 0, g.players)}<b class="lv-nm">${esc(g.players[i].name)}${g.players[i].id === me ? ' (ti)' : ''}</b><span class="lv-sp"></span><b class="lv-pts">${g.totals[i]}</b></div>`).join('');
const pendCard = (g) => { const me = uid(), i = g.players.findIndex((p) => p.id === me), k = rank(g).indexOf(i), won = g.winner === i;
  return `<div class="lv-card lv-pend" data-g="${g.id}"><div class="lv-row"><span class="lv-live"><i></i>IGRA V ŽIVO</span><span class="lv-sp"></span><span class="lv-s">${esc(ago(g.ended_at))}</span></div>
  <p class="lv-p"><b>${esc(nameOf(g, g.admin))}</b> je vpisal igro <b>${esc(g.name)}</b>. ${i < 0 ? '' : `Ti: <b>${g.totals[i]} točk</b>, ${won ? 'zmaga' : (k + 1) + '. mesto'}.`} Igra že šteje na lestvico.</p>${board(g, me)}<button class="lv-btn" data-yes>V redu</button></div>`; };
function ago(t) { const m = Math.max(0, Math.round((Date.now() - skew - Date.parse(t)) / 6e4)); return m < 1 ? 'pravkar' : m < 60 ? 'pred ' + m + ' min' : m < 1440 ? 'pred ' + Math.round(m / 60) + ' h' : 'pred ' + Math.round(m / 1440) + ' dnevi'; }
const ST = { done: 'šteje na lestvico', disputed: 'šteje na lestvico', confirmed: 'šteje na lestvico' };
function home(focusCode) { VW = 'home'; const m = L.mine || {}, pend = m.pending || [], open = m.open || [], last = m.last;
  const s = scr(`${head()}<h1>V živo</h1><p class="lv-s">Igrate s pravimi kartami, točke pa vpišete tukaj. Ko je konec vpisan, gre igra takoj na lestvico.</p>${pend.map(pendCard).join('')}
    <div class="lv-card"><span class="lv-mono">Imaš kodo mize?</span><div class="lv-codein"><input id="lvCode" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" placeholder="KODA" aria-label="Koda mize"><button class="lv-btn sm" id="lvJoin" disabled>Pridruži se</button></div></div>
    ${open.length ? '<div class="lv-mono lv-h">Mize, ki čakajo</div>' + open.map((o) => `<div class="lv-room"><div class="lv-grow"><div class="lv-live"><i></i>V ŽIVO</div><b>${esc(o.name)}</b><div class="lv-s">${esc((o.names || []).join(', '))}</div></div><button class="lv-jb" data-focus>Vpiši kodo</button></div>`).join('') : ''}
    ${last ? `<div class="lv-mono lv-h">Tvoja zadnja miza</div><button class="lv-room" data-last><div class="lv-grow"><b>${esc(last.name)}</b><div class="lv-s">${ST[last.status] || ''}</div></div><span class="lv-jb">Poglej</span></button>` : ''}${fair}`, '<button class="lv-btn" id="lvNew">+ Nova miza</button>');
  const inp = $('#lvCode'), jb = $('#lvJoin'); inp.oninput = () => { inp.value = inp.value.toUpperCase().replace(/[^A-ZČŠŽ0-9]/g, ''); jb.disabled = inp.value.length < 4; };
  const join = async () => { const g = await run('romi_live_join', { p_code: inp.value }, jb); if (g) { G = take(g); chime(); buzz(20); route(); } };
  jb.onclick = join; inp.onkeydown = (e) => { if (e.key === 'Enter' && !jb.disabled) join(); };
  if (focusCode) { inp.value = String(focusCode).toUpperCase().slice(0, 4); inp.oninput(); }
  s.onclick = async (e) => { if (e.target.closest('[data-focus]')) { inp.focus(); inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    if (e.target.closest('[data-last]')) { G = take(last); return finish(); }
    const y = e.target.closest('[data-yes]'); if (!y) return; const c = e.target.closest('[data-g]'); const g = await run('romi_live_confirm', { p_id: c.dataset.g, p_ok: true }, y); if (!g) return;
    tick(900); buzz(12); L.mine.pending = (L.mine.pending || []).filter((x) => x.id !== g.id); D.onChange && D.onChange(); home(); };
  $('#lvNew').onclick = () => { tick(900); create(); }; }

/* 2 · nova miza */
function create() { VW = 'create'; const s = scr(`${head()}<h1>Nova miza</h1><p class="lv-s">Kdor naredi mizo, vpisuje točke za vse. Ostali se pridružijo s kodo.</p>
    <div class="lv-card"><span class="lv-mono">Ime mize</span><div class="lv-chips" id="lvNm">${NAMES.map((v) => `<button class="lv-pill ${v === L.nm ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</div></div>
    <div class="lv-card"><span class="lv-mono">Vpis točk</span><div class="lv-seg" id="lvHow"><button data-h="round">Sproti<small>po vsaki rundi</small></button><button data-h="end">Na koncu<small>samo končni rezultat</small></button></div><p class="lv-s lv-mt" id="lvHw"></p></div>
    <div class="lv-card" id="lvGoalC"><span class="lv-mono">Igra do</span><div class="lv-seg three" id="lvGoal">${[300, 500, 1000].map((g) => `<button data-g="${g}">${g}<small>točk</small></button>`).join('')}</div></div>${fair}`, '<button class="lv-btn" id="lvGo">Ustvari mizo</button><button class="lv-btn ghost sm2" id="lvBk">Nazaj</button>');
  const paint = () => { $$('#lvHow button').forEach((b) => b.classList.toggle('on', b.dataset.h === L.how)); $$('#lvGoal button').forEach((b) => b.classList.toggle('on', +b.dataset.g === L.goal)); $$('#lvNm button').forEach((b) => b.classList.toggle('on', b.dataset.v === L.nm));
    $('#lvHw').textContent = L.how === 'round' ? 'Na koncu dobite tudi graf, kako je šla igra.' : 'Najhitreje: igrate v miru in na koncu vpišeš, koliko ima kdo.'; $('#lvGoalC').hidden = L.how !== 'round'; }; paint();
  s.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.h) L.how = b.dataset.h; else if (b.dataset.g) L.goal = +b.dataset.g; else if (b.dataset.v) L.nm = b.dataset.v; else return; tick(800); paint(); };
  $('#lvBk').onclick = () => home();
  $('#lvGo').onclick = async (e) => { const g = await run('romi_live_create', { p_name: 'Miza ' + L.nm, p_mode: L.how, p_goal: L.goal }, e.currentTarget); if (g) { G = take(g); tick(900); route(); } }; }

/* 3 · koda mize in kdo sedi */
function lobby() { VW = 'lobby'; const me = uid(), adm = G.admin === me, n = G.players.length, url = 'https://foqs.si/romi/?live=' + G.code;
  scr(`${head(liveTag())}<h1>${esc(G.name)}</h1><p class="lv-s">${adm ? 'Pokaži kodo ostalim. Pridružijo se s svojim foqs. profilom.' : 'Sediš za mizo. Točke bo vpisoval ' + esc(nameOf(G, G.admin)) + '.'}</p>
    <div class="lv-card lv-c"><span class="lv-mono">Koda mize</span><div class="lv-code">${G.code.split('').map((c, i) => `<b style="animation-delay:${i * .07}s">${esc(c)}</b>`).join('')}</div>${adm ? `<div class="lv-qr">${qrSVG(url)}</div><p class="lv-s">Skeniraj ali odpri Romi, V živo, in vpiši kodo.</p>` : ''}</div>
    <div class="lv-card"><span class="lv-mono">Za mizo · ${n}</span>${G.players.map((p, i) => `<div class="lv-join">${av(i)}<b class="lv-nm">${esc(p.name)}${p.id === me ? ' (ti)' : ''}</b><span class="lv-sp"></span><span class="lv-s ${p.id === G.admin ? '' : 'ok'}">${p.id === G.admin ? 'vpisuje' : 'za mizo'}</span></div>`).join('')}
      <p class="lv-s lv-mt">${n < 2 ? 'Čakam ostale<span class="lv-dots"><i></i><i></i><i></i></span>' : adm ? 'Ko začneš, se miza zaklene.' : 'Čakaš, da ' + esc(nameOf(G, G.admin)) + ' začne igro<span class="lv-dots"><i></i><i></i><i></i></span>'}</p></div>${fair}`,
  adm ? `<button class="lv-btn" id="lvGo" ${n < 2 ? 'disabled' : ''}>Začni igro</button><button class="lv-btn ghost sm2" id="lvLv">Zapri mizo</button>` : '<button class="lv-btn ghost" id="lvLv">Zapusti mizo</button>');
  const go = $('#lvGo'); if (go) go.onclick = async () => { const g = await run('romi_live_start', { p_id: G.id }, go); if (g) { G = take(g); tick(900); buzz(20); route(); } };
  $('#lvLv').onclick = async (e) => { const r = await run('romi_live_leave', { p_id: G.id }, e.currentTarget); if (r === undefined) return; G = null; await refresh(); home(); };
  poll(2500); }

/* 4 · igra teče */
let ck = 0; function clock() { clearInterval(ck); const up = () => { const e = root.querySelector('#lvCk'); if (!e || !G) return clearInterval(ck); const t = Math.max(0, Math.floor((Date.now() - skew - Date.parse(G.started_at || G.created_at)) / 1000)); e.textContent = (t >= 3600 ? Math.floor(t / 3600) + ':' : '') + String(Math.floor(t / 60) % 60).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); }; up(); ck = setInterval(up, 1000); }
const scoreList = (sc, show) => `<div class="lv-card">${G.players.map((p, i) => `<div class="lv-join">${av(i)}<b class="lv-nm">${esc(p.name)}</b><span class="lv-sp"></span><b class="lv-pts">${show ? sc[i] : ''}</b></div>`).join('')}</div>`;
function play() { VW = 'play'; const rd = G.rounds.length, R = G.mode === 'round', sc = totals(G);
  scr(`${head(liveTag())}<div class="lv-c"><span class="lv-mono">${R ? 'Runda ' + (rd + 1) + ' · do ' + G.goal : 'Igra teče'}</span><div class="lv-clock" id="lvCk">00:00</div><p class="lv-s">Telefon lahko odložiš. Igrate s pravimi kartami.</p></div>${scoreList(sc, R)}${fair}`,
  `<button class="lv-btn" id="lvGo">${R ? 'Vpiši rundo ' + (rd + 1) : 'Vpiši končni rezultat'}</button><div class="lv-two2">${R && rd ? '<button class="lv-btn ghost sm2" id="lvEnd">Končaj igro</button>' : ''}<button class="lv-btn ghost sm2" id="lvVoid">Prekliči igro</button></div>`);
  clock(); $('#lvGo').onclick = () => { tick(900); entry(rd); };
  const twice = (b, txt, fn) => { if (!b) return; b.onclick = () => { if (b.dataset.arm) return fn(b); b.dataset.arm = 1; b.textContent = txt; tick(600); setTimeout(() => { if (b.isConnected) { delete b.dataset.arm; b.textContent = b.id === 'lvEnd' ? 'Končaj igro' : 'Prekliči igro'; } }, 3000); }; };
  twice($('#lvEnd'), 'Res končam?', async (b) => { const g = await run('romi_live_finish', { p_id: G.id }, b); if (g) { G = take(g); chime(); D.onChange && D.onChange(); finish(); } });
  twice($('#lvVoid'), 'Res prekličem?', async (b) => { const r = await run('romi_live_leave', { p_id: G.id }, b); if (r === undefined) return; G = null; await refresh(); home(); say('Igra je preklicana, nič se ne šteje.'); }); }
/* soigralci: dirka do cilja. Ob novi vpisani rundi se žetoni premaknejo s prejšnjega mesta, spodaj se doda stolpec v mreži rund. */
let WP = null;
const rndW = (k) => (k <= 1 ? 'naslednjo rundo' : 'čez ' + k + (k === 2 ? ' rundi' : k < 5 ? ' runde' : ' rund'));
function lvCount(el, from, to, ms) { const t0 = performance.now(); (function f(t) { if (!el.isConnected) return; const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(from + (to - from) * e); if (k < 1) requestAnimationFrame(f); })(t0); }
function watch() { VW = 'watch'; const R = G.mode === 'round', sc = totals(G);
  if (!R) { scr(`${head(liveTag())}<div class="lv-c"><span class="lv-mono">Igra teče</span><div class="lv-clock" id="lvCk">00:00</div><p class="lv-s">Točke vpisuje ${esc(nameOf(G, G.admin))}. Ko konča, gre igra takoj na lestvico.</p></div>${scoreList(sc, false)}${fair}`, '<button class="lv-btn ghost" data-x>Zapri, igra teče naprej</button>'); clock(); return poll(4000); }
  const P = G.players, n = G.rounds.length, goal = G.goal || 500, me = uid(), mi = P.findIndex((p) => p.id === me), outs = G.outs || [], adm = esc(nameOf(G, G.admin));
  const known = WP && WP.id === G.id, isNew = known && n > WP.n, from = known ? WP.tot : sc.map(() => 0);
  const prev = P.map((_, i) => G.rounds.slice(0, Math.max(0, n - 1)).reduce((x, r) => x + (+r[i] || 0), 0));
  const rk = (t) => P.map((_, i) => i).sort((x, y) => t[y] - t[x] || x - y), ord = rk(sc), po = rk(prev), lead = ord[0];
  const pc = (v) => (Math.max(0, Math.min(1, v / goal)) * 100).toFixed(2) + '%';
  let tk = !n ? `Točke vpisuje ${adm}. Prva runda teče.` : `Točke vpisuje ${adm}. Vodi ${esc(P[lead].name)} z ${sc[lead]}.`;
  if (isNew && n > 1) { const ev = []; P.forEach((p, i) => { if (ord.indexOf(i) < po.indexOf(i)) ev.push(esc(p.name) + ' se povzpne na ' + (ord.indexOf(i) + 1) + '. mesto'); }); const o = outs[n - 1]; if (o != null && P[o]) ev.push('ven: ' + esc(P[o].name)); if (ev.length) tk = ev.slice(0, 2).join(' · ') + '.'; }
  const lanes = P.map((p, i) => `<div class="lv-rln${i === mi ? ' lv-rme' : ''}"><span class="lv-rlb">${esc(p.name)}${i === mi ? ' · ti' : ''}</span><b class="lv-rpt" data-i="${i}">${from[i]}</b><div class="lv-rtk"><i class="lv-rtr"></i><i class="lv-rfl" data-i="${i}" style="background:${COL[i % COL.length]};width:${pc(from[i])}"></i>${n ? `<i class="lv-rgh" style="left:${pc(prev[i])}"></i>` : ''}<span class="lv-rup${n && G.rounds[n - 1][i] < 0 ? ' neg' : ''}" data-i="${i}" style="left:${pc(sc[i])}">${n ? sgn(+G.rounds[n - 1][i] || 0) : ''}</span><span class="lv-rpk" data-i="${i}" style="left:${pc(from[i])}">${av(i, 34)}</span></div></div>`).join('');
  const axis = [0, 1, 2, 3, 4, 5].map((k) => `<span>${Math.round(goal * k / 5)}</span>`).join('');
  let need = '';
  if (mi >= 0) { const k = ord.indexOf(mi), left = Math.max(0, goal - sc[mi]), avg = n ? sc[mi] / n : 0, eta = left && avg > 0 ? Math.ceil(left / avg) : 0, oth = k === 0 ? ord[1] : lead;
    need = `<div class="lv-rnd"><div class="lv-hot"><span>Ti, ${k + 1}. mesto</span><b>še ${left}</b><span>${!n ? 'do cilja ' + goal : eta ? 'pri tem tempu ' + rndW(eta) : 'do cilja ' + goal}</span></div>${oth != null && n ? `<div><span>${k === 0 ? 'Najbližji zasledovalec' : 'Vodi'}</span><b>${esc(P[oth].name)}</b><span>${sc[oth] === sc[mi] ? 'ima enako kot ti' : k === 0 ? 'zaostaja ' + (sc[mi] - sc[oth]) : 'ima ' + (sc[oth] - sc[mi]) + ' več kot ti'}</span></div>` : ''}</div>`; }
  const mx = Math.max(60, ...G.rounds.flat().map((v) => Math.abs(+v || 0))), bg = (v) => `rgba(${v < 0 ? '242,140,130' : '70,190,197'},${Math.min(1, .3 + Math.abs(v) / mx * .7).toFixed(2)})`;
  const grid = n ? `<div class="lv-card"><span class="lv-mono">Runde</span><div class="lv-rgr" id="lvRg"><table><tr><th></th>${G.rounds.map((_, k) => `<th>${k + 1}</th>`).join('')}</tr>${ord.map((i) => `<tr><td class="lv-gn">${esc(P[i].name)}</td>${G.rounds.map((r, k) => `<td class="${outs[k] === i ? 'lv-go ' : ''}${isNew && k === n - 1 ? 'lv-gw' : ''}" style="background:${bg(+r[i] || 0)}">${+r[i] || 0}</td>`).join('')}</tr>`).join('')}</table></div><div class="lv-rlg"><span><i style="background:#46BEC5"></i>plus</span><span><i style="background:#f28c82"></i>minus</span><span>● šel ven</span></div></div>` : '';
  scr(`${head(liveTag())}<div class="lv-rtop"><h1>Runda ${n + 1}</h1><span class="lv-sp"></span><span class="lv-rch" id="lvCk">00:00</span><span class="lv-rch">do ${goal}</span></div><p class="lv-s lv-rtx">${tk}</p>
    <div class="lv-card lv-race"><i class="lv-rfin"></i>${lanes}<div class="lv-rax">${axis}</div></div>${need}${grid}${fair}`, '<button class="lv-btn ghost" data-x>Zapri, igra teče naprej</button>');
  const g = root.querySelector('#lvRg'); if (g) g.scrollLeft = g.scrollWidth;
  const moved = sc.some((v, i) => v !== from[i]);
  if (moved) { root.querySelector('.lv-race').getBoundingClientRect(); requestAnimationFrame(() => { $$('.lv-rpk').forEach((e) => { e.style.left = pc(sc[+e.dataset.i]); }); $$('.lv-rfl').forEach((e) => { e.style.width = pc(sc[+e.dataset.i]); }); $$('.lv-rpt').forEach((e) => lvCount(e, from[+e.dataset.i], sc[+e.dataset.i], 1100)); if (isNew) $$('.lv-rup').forEach((e) => e.classList.add('go')); }); }
  if (isNew) { tick(1200); buzz(15); const o = outs[n - 1]; say('Runda ' + n + ' vpisana' + (o != null && P[o] ? ' · ven: ' + P[o].name : '')); }
  WP = { id: G.id, n, tot: sc };
  clock(); poll(4000); }

/* 5 · vpis točk */
function entry(idx) { VW = 'entry'; const fin = G.mode === 'end', P = G.players; L.idx = idx; L.ent = P.map(() => []); L.out = null; L.cur = 0; L.sg = 1;
  const s = scr(`${head(liveTag())}<h1 class="lv-h1s">${fin ? 'Končni rezultat' : 'Runda ' + (idx + 1)}</h1><p class="lv-s">${fin ? 'Izberi igralca in natipkaj, koliko ima na koncu.' : 'Izberi igralca, plus ali minus, in tapkaj.'}</p>
    <div class="lv-who">${P.map((p, i) => `<button class="lv-wb" data-i="${i}"><em>♛</em>${av(i)}<span>${esc(p.name)}</span><b data-v="0">0</b></button>`).join('')}</div>
    <div class="lv-sgn"><button data-s="1" class="p">+ Plus</button><button data-s="-1" class="m">− Minus</button></div>
    <div class="lv-disp"><b id="lvDv" data-v="0">0</b></div><div class="lv-tape" id="lvTp"></div>
    ${fin ? '<div class="lv-pad wide"><button data-n="50">50</button><button data-n="100">100</button><button data-n="200">200</button></div>' : ''}
    <div class="lv-pad">${[[5, '3 do 9'], [10, '10 J Q K'], [15, 'as'], [25, 'dvojka v roki']].map(([n, l]) => `<button data-n="${n}">${n}<small>${l}</small></button>`).join('')}</div>
    <div class="lv-mini"><button id="lvUn">⌫ Nazaj</button>${fin ? '' : '<button id="lvVen">♛ Šel je ven</button>'}<button id="lvCl">Počisti</button></div>`, '<button class="lv-btn" id="lvGo"></button><button class="lv-btn ghost sm2" id="lvBk">Nazaj k mizi</button>');
  const paint = () => { const a = L.ent[L.cur], v = sum(a);
    $$('.lv-wb').forEach((w) => { const i = +w.dataset.i, x = sum(L.ent[i]), b = w.querySelector('b'); w.classList.toggle('on', i === L.cur); w.classList.toggle('went', L.out === i); if (+b.dataset.v !== x) { cnt(b, +b.dataset.v, x, 220); b.dataset.v = x; } b.className = x > 0 ? 'p' : x < 0 ? 'n' : ''; });
    $$('.lv-sgn button').forEach((b) => b.classList.toggle('on', +b.dataset.s === L.sg)); $$('.lv-pad').forEach((p) => { p.classList.toggle('p', L.sg > 0); p.classList.toggle('m', L.sg < 0); });
    const d = $('#lvDv'); cnt(d, +d.dataset.v, v, 220); d.dataset.v = v; d.className = v > 0 ? 'p' : v < 0 ? 'n' : '';
    $('#lvTp').innerHTML = a.slice(-9).map((x) => `<span class="${x > 0 ? 'p' : 'm'}" style="animation:none">${sgn(x)}</span>`).join('') || '<span class="lv-none">še nič</span>';
    const vb = $('#lvVen'); if (vb) vb.classList.toggle('on', L.out === L.cur);
    const last = L.cur === P.length - 1, g = $('#lvGo'); g.textContent = last ? (fin ? 'Shrani rezultat' : 'Shrani rundo') : 'Naprej: ' + P[L.cur + 1].name; g.className = 'lv-btn' + (last ? ' gold' : ''); };
  $('.lv-who').onclick = (e) => { const b = e.target.closest('.lv-wb'); if (b) { L.cur = +b.dataset.i; L.sg = 1; tick(800); paint(); } };
  $('.lv-sgn').onclick = (e) => { const b = e.target.closest('button'); if (b) { L.sg = +b.dataset.s; tick(L.sg > 0 ? 1300 : 700); buzz(10); paint(); } };
  const add = (e) => { const b = e.target.closest('button'); if (!b) return; const n = +b.dataset.n; L.ent[L.cur].push(L.sg * n); tick(L.sg > 0 ? 1500 + n * 8 : 900 - n * 3); buzz(18); paint(); const c = root.querySelector('#lvTp span:last-child'); if (c) c.style.animation = ''; };
  $$('.lv-pad').forEach((p) => (p.onclick = add));
  $('#lvUn').onclick = () => { if (L.ent[L.cur].pop() !== undefined) { tick(600); buzz(8); paint(); } };
  $('#lvCl').onclick = () => { L.ent[L.cur] = []; tick(500); paint(); };
  const vb = $('#lvVen'); if (vb) vb.onclick = () => { L.out = L.out === L.cur ? null : L.cur; tick(1900); buzz(25); paint(); };
  $('#lvBk').onclick = () => route();
  $('#lvGo').onclick = async (e) => { if (L.cur < P.length - 1) { L.cur++; L.sg = 1; tick(900); paint(); return; }
    const vals = L.ent.map(sum), prev = totals(G); if (!fin && L.idx < G.rounds.length) G.rounds[L.idx].forEach((v, i) => { prev[i] -= v; });
    const g = fin ? await run('romi_live_finish', { p_id: G.id, p_totals: vals }, e.currentTarget) : await run('romi_live_round', { p_id: G.id, p_idx: L.idx, p_vals: vals, p_out: L.out }, e.currentTarget);
    if (!g) return; G = take(g); chime(); buzz([20, 40, 20]); if (fin) { D.onChange && D.onChange(); finish(); } else result(prev, vals, L.out); };
  paint(); }

/* 6 · stanje po rundi */
function result(prev, d, outSeat) { VW = 'result'; const sc = totals(G), P = G.players, idx = L.idx, out = outSeat !== null && outSeat !== undefined ? outSeat : d.indexOf(Math.max(...d)), end = Math.max(...sc) >= G.goal;
  const ord = P.map((_, i) => i).sort((a, b) => sc[b] - sc[a]);
  scr(`${head(liveTag())}<span class="lv-mono">Runda ${idx + 1} je vpisana</span><h1>${outSeat !== null && outSeat !== undefined ? esc(P[out].name) + ' je šel ven' : 'Stanje po rundi'}</h1>
    ${ord.map((i, k) => `<div class="lv-rr" style="animation-delay:${k * .1}s">${av(i)}<div class="lv-grow"><div class="lv-nm">${esc(P[i].name)}${i === outSeat ? ' <span class="lv-gold">♛</span>' : ''}</div><div class="lv-bar"><i style="width:${Math.min(100, Math.max(0, prev[i]) / G.goal * 100)}%;background:${COL[i % COL.length]}" data-w="${Math.min(100, Math.max(0, sc[i]) / G.goal * 100)}"></i></div></div><div><div class="lv-sc" data-f="${prev[i]}" data-t="${sc[i]}">${prev[i]}</div><div class="lv-dl ${d[i] >= 0 ? 'p' : 'n'}">${sgn(d[i])}</div></div></div>`).join('')}
    ${end ? '' : `<div class="lv-note">${av(out, 30)}<span>Naslednjo rundo začne <b>${esc(P[out].name)}</b>.</span></div>`}`,
  `<button class="lv-btn ${end ? 'gold' : ''}" id="lvNx">${end ? 'Konec igre' : 'Nazaj k mizi'}</button><button class="lv-btn ghost sm2" id="lvFx">Popravi to rundo</button>`);
  setTimeout(() => { $$('.lv-bar i').forEach((b) => { b.style.width = b.dataset.w + '%'; }); $$('.lv-sc').forEach((e) => cnt(e, +e.dataset.f, +e.dataset.t, 900)); }, 350);
  $('#lvNx').onclick = async (e) => { tick(900); if (!end) return play(); const g = await run('romi_live_finish', { p_id: G.id }, e.currentTarget); if (g) { G = take(g); chime(); D.onChange && D.onChange(); finish(); } };
  $('#lvFx').onclick = () => entry(idx); }

/* 7 · konec */
function chartHTML(g) { const R = g.rounds.length, P = g.players; if (R < 2) return ''; const cum = P.map((_, i) => { let a = 0; return [0, ...g.rounds.map((r) => (a += +r[i] || 0))]; });
  const goal = g.mode === 'round' ? g.goal : 0, mx = Math.max(goal, ...cum.flat()) + 20, mn = Math.min(0, ...cum.flat()), X = (i) => 10 + 300 * i / R, Y = (v) => 10 + 110 * (1 - (v - mn) / (mx - mn));
  return `<div class="lv-card"><span class="lv-mono">Točke skozi igro</span><svg viewBox="0 0 320 130" class="lv-chart">${goal ? `<line x1="10" x2="310" y1="${Y(goal)}" y2="${Y(goal)}" stroke="rgba(240,195,90,.5)" stroke-dasharray="4 4"/>` : ''}${P.map((p, i) => `<polyline class="lv-pln" fill="none" stroke="${COL[i % COL.length]}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${cum[i].map((v, k) => X(k).toFixed(1) + ',' + Y(v).toFixed(1)).join(' ')}"/><circle cx="${X(R)}" cy="${Y(cum[i][R]).toFixed(1)}" r="4" fill="${COL[i % COL.length]}"/>`).join('')}</svg></div>`; }
function finish() { VW = 'finish'; const me = uid(), adm = G.admin === me, P = G.players, ord = rank(G), w = G.winner, R = G.mode === 'round' ? G.rounds.length : 0, cf = G.confirms || {};
  const line = (cls, ic, h) => `<div class="lv-st"><i class="${cls}">${ic}</i><span>${h}</span></div>`;
  const rows = '', fin = line('', '✓', '<b>Šteje na lestvico</b> vsem za mizo, z oznako V živo.');
  scr(`${head(liveTag())}<div class="lv-c"><span class="lv-mono">Konec igre${R ? ' · ' + R + ' rund' : ''}</span><h1>${P[w].id === me ? 'Zmaga je tvoja!' : esc(P[w].name) + ' zmaga!'}</h1></div>
    ${ord.map((i, k) => `<div class="lv-rr" style="animation-delay:${k * .1}s"><b class="lv-pl ${k ? '' : 'g'}">${k + 1}.</b>${av(i)}<div class="lv-nm lv-grow">${esc(P[i].name)}</div><div class="lv-sc">${G.totals[i]}</div></div>`).join('')}${chartHTML(G)}
    <div class="lv-card"><div class="lv-row"><span class="lv-mono">Lestvica</span><span class="lv-sp"></span><span class="lv-tag">V ŽIVO</span></div>${line('', '✓', 'Rezultat je vpisal <b>' + esc(nameOf(G, G.admin)) + '</b>, ki je naredil mizo.')}${rows}${fin}</div>${fair}`,
  (adm ? '<button class="lv-btn" id="lvAg">Nova miza</button>' : '') + '<button class="lv-btn ghost ' + (adm ? 'sm2' : '') + '" data-x>Zapri</button>');
  $$('.lv-pln').forEach((e, k) => { const l = e.getTotalLength(); e.style.strokeDasharray = l; e.style.strokeDashoffset = l; e.getBoundingClientRect(); e.style.transition = `stroke-dashoffset 1.4s ease ${k * .12}s`; e.style.strokeDashoffset = 0; });
  const ag = $('#lvAg'); if (ag) ag.onclick = () => { G = null; create(); };
  /* kdor konec vidi na tem zaslonu, obvestila ne dobi še enkrat */ if (!adm && !(G.confirms || {})[me]) { const id = G.id; G.confirms = { ...(G.confirms || {}), [me]: { ok: true, seen: true } }; L.mine.pending = (L.mine.pending || []).filter((x) => x.id !== id); shown[id] = 1; rpc('romi_live_confirm', { p_id: id, p_ok: true }).then(() => D.onChange && D.onChange()).catch(() => {}); } }

/* ---------- javno ---------- */
async function refresh() { try { L.mine = (await rpc('romi_live_mine')) || {}; [L.mine.active, L.mine.last, ...(L.mine.pending || [])].forEach(take); } catch (_) { L.mine = L.mine || {}; } return L.mine; }
export function init(deps) { D = deps; if (root) return; root = document.createElement('div'); root.id = 'live'; root.hidden = true; document.body.appendChild(root);
  root.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) close(); }); }
export function state() { const m = L.mine || {}; return { active: m.active || null, pending: (m.pending || []).length, open: m.open || [], last: m.last || null }; }
/* ob prihodu v sobe: prebere stanje; če je kdo vpisal igro, v kateri si bil, pokaže obvestilo (enkrat na igro) */
export async function check() { if (!D || !uid()) return state(); await refresh(); const p = (L.mine.pending || []).find((g) => !shown[g.id]); if (p && !L.on) { (L.mine.pending || []).forEach((g) => { shown[g.id] = 1; }); open(); } return state(); }
export async function open(o) { if (!D || !uid()) return; o = o || {}; L.on = true; root.hidden = false; document.body.classList.add('live-on');
  if (!o.keep) await refresh(); G = L.mine.active || null;
  if (o.code && !G) { home(o.code); const g = await run('romi_live_join', { p_code: o.code }); if (g) { G = take(g); chime(); route(); } return; }
  route(); }
let VW = '';
/* sistemski nazaj: iz vpisa ali nove mize stopi korak nazaj, sicer zapre okno. Vrne true, če je kaj naredil. */
export function back() { if (!L.on) return false; if (VW === 'entry' || VW === 'result' || VW === 'create') route(); else close(); return true; }
export function close() { stop(); clearInterval(ck); L.on = false; if (root) { root.hidden = true; root.innerHTML = ''; } document.body.classList.remove('live-on'); refresh().then(() => D.onChange && D.onChange()); }

/* ---------- testni način (?mock=1): miza v pomnilniku, soigralca prideta sama ---------- */
const MK = { g: null, pend: null, last: null };
function mock(fn, a) { const me = uid() || 'me', nm = D.name() || 'Gašper', now = () => new Date().toISOString();
  const pub = (g) => (g ? JSON.parse(JSON.stringify({ ...g, now: now(), updated_at: g.u })) : null); const touch = (g) => { g.u = now() + Math.random(); };
  const fin = (g) => { const n = g.players.length; g.totals = g.players.map((_, i) => g.rounds.reduce((x, r) => x + r[i], 0)); g.winner = g.totals.indexOf(Math.max(...g.totals)); g.status = 'confirmed'; g.ended_at = now(); touch(g); void n; };
  if (MK.pend === null) { MK.pend = []; if (new URLSearchParams(location.search).has('livepend')) MK.pend.push({ id: 'p1', code: 'KRKA', name: 'Miza Krka', admin: 'b1', mode: 'round', goal: 500, status: 'confirmed', players: [{ id: 'b1', name: 'Jaka' }, { id: me, name: nm }, { id: 'b2', name: 'Anžej' }], rounds: [[60, 35, -20], [150, 90, 25], [120, 85, 60], [180, 110, 45]], outs: [0, 1, 0, 0], totals: [510, 320, 110], winner: 0, confirms: { b2: { ok: true } }, created_at: now(), started_at: new Date(Date.now() - 41 * 6e4).toISOString(), ended_at: new Date(Date.now() - 2 * 6e4).toISOString(), u: 'x' }); }
  const g = MK.g; const R = (v) => new Promise((ok) => setTimeout(() => ok(v), 160)); const E = (m) => new Promise((_, no) => setTimeout(() => no(new Error(m)), 160));
  if (fn === 'romi_live_mine') return R({ active: g && ['waiting', 'playing'].includes(g.status) ? pub(g) : undefined, last: MK.last ? pub(MK.last) : undefined, pending: MK.pend.filter((x) => !x.confirms[me]).map(pub), open: [{ id: 'o1', name: 'Miza Krka', n: 2, names: ['Jaka', 'Maks'] }] });
  if (fn === 'romi_live_create') { const x = MK.g = { id: 'g' + Date.now(), code: 'AMBR', name: a.p_name, admin: me, mode: a.p_mode, goal: a.p_goal, status: 'waiting', players: [{ id: me, name: nm }], rounds: [], outs: [], totals: null, winner: null, confirms: {}, created_at: now() }; touch(x);
    [['b1', 'Jaka'], ['b2', 'Anžej']].forEach(([id, n], k) => setTimeout(() => { if (x.status === 'waiting') { x.players.push({ id, name: n }); touch(x); } }, 1300 + k * 1300)); return R(pub(x)); }
  if (fn === 'romi_live_join') { if (!/^(KRKA|AMBR)$/.test(a.p_code)) return E('Mize s to kodo ni. Preveri kodo.'); const x = MK.g = { id: 'j' + Date.now(), code: a.p_code, name: 'Miza Krka', admin: 'b1', mode: 'round', goal: 500, status: 'waiting', players: [{ id: 'b1', name: 'Jaka' }, { id: 'b3', name: 'Maks' }, { id: me, name: nm }], rounds: [], outs: [], totals: null, winner: null, confirms: {}, created_at: now() }; touch(x);
    setTimeout(() => { if (x.status !== 'waiting') return; x.status = 'playing'; x.started_at = now(); touch(x); }, 3000); setTimeout(() => { if (x.status !== 'playing') return; x.rounds.push([80, 45, -15]); x.outs.push(0); touch(x); }, 7500); setTimeout(() => { if (x.status !== 'playing') return; x.rounds.push([120, 60, 95]); x.outs.push(2); touch(x); }, 12000); setTimeout(() => { if (x.status !== 'playing') return; x.rounds.push([150, -10, 140]); x.outs.push(0); touch(x); }, 17000); setTimeout(() => { if (x.status !== 'playing') return; x.rounds.push([160, 85, 40]); x.outs.push(0); fin(x); MK.pend.push(x); }, 22000); return R(pub(x)); }
  if (fn === 'romi_live_get') { const x = g && g.id === a.p_id ? g : MK.pend.find((q) => q.id === a.p_id) || (MK.last && MK.last.id === a.p_id ? MK.last : null); return R(x && x.status !== 'void' ? pub(x) : null); }
  if (fn === 'romi_live_leave') { if (g) { g.status = 'void'; MK.g = null; } return R(null); }
  if (fn === 'romi_live_start') { if (g.players.length < 2) return E('Za igro rabiš vsaj 2 igralca.'); g.status = 'playing'; g.started_at = now(); touch(g); return R(pub(g)); }
  if (fn === 'romi_live_round') { if (a.p_idx === g.rounds.length) { g.rounds.push(a.p_vals); g.outs.push(a.p_out); } else { g.rounds[a.p_idx] = a.p_vals; g.outs[a.p_idx] = a.p_out; } touch(g); return R(pub(g)); }
  if (fn === 'romi_live_finish') { if (g.mode === 'end') g.rounds = [a.p_totals]; fin(g); MK.last = g; return R(pub(g)); }
  if (fn === 'romi_live_confirm') { const x = (g && g.id === a.p_id ? g : null) || MK.pend.find((q) => q.id === a.p_id); x.confirms[me] = { ok: true, seen: true }; touch(x); if (MK.g === x) MK.g = null; return R(pub(x)); }
  return E('Neznano.'); }
