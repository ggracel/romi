/* foqs.romi: miza Stara lipa. Rezina stare lipe na začetku runde spi in se prebuja z igro.
   - karta: val soka steče skozi letnice od mesta, kjer pristane
   - kombinacija: skorja na tisti strani mize ozeleni in zacveti ter tako ostane do konca runde
   - prazen kup: bolj ko se kup prazni, močneje sveti sok ob skorji
   - joker: kresnice; konec runde: vsa lipa zacveti in cvetovi se osujejo; nova runda: miza spet zaspi */
import { createStage } from './miza-oder.js?v=1';
const W = 1520, H = 1012, CX = 757, CY = 505, RX = 712, RY = 462, N = 84, TAU = Math.PI * 2;
export function createLipa({ S, $, RMOT, isJ }) {
  const st = createStage({ $, cls: 't-lipa', W, H, box: [110, 1410, 90, 920], def: [CX, CY] });
  let on = false, raf = 0, cv, cx, mk, mc, dot, img, ready = false, snap = null, T0 = 0, last = 0, seen = 0, deck0 = 0, sap = 0, sapT = 0, lift = 0;
  const life = new Float32Array(N), goal = new Float32Array(N), at = new Float64Array(N), waves = [], flies = [], petals = [];
  const thr = Array.from({ length: N }, (_, i) => .5 + .5 * Math.sin(i * 12.9898) * Math.cos(i * 4.1414));
  const ang = (x, y) => Math.atan2((y - CY) / RY, (x - CX) / RX), near = (x, y) => (Math.round(ang(x, y) / TAU * N) + N) % N;
  function wave(x, y, amp, reach, w = 0) { waves.push({ x, y, amp, reach, t: performance.now() + w }); }
  function wake(i0, amt, spread) { const now = performance.now(); for (let i = 0; i < N; i++) { let d = Math.abs(i - i0); d = Math.min(d, N - d); const g = amt * Math.exp(-(d * d) / (2 * spread * spread)); if (g > .01) { goal[i] = Math.min(1, goal[i] + g); at[i] = Math.max(at[i], now + d * 55); } } }
  function card(x, y, ids, k = 1) { if (ids.some((c) => isJ(c))) joker(x, y); if (k < 1) { wave(x, y, .75, 430); wake(near(x, y), .1, 3); } else { wave(x, y, 1, 640); wake(near(x, y), .3 + .14 * ids.length, 4.5); } }
  function joker(x = CX, y = CY) { wave(x, y, 1, 900); wave(x, y, .7, 900, 260); wake(near(x, y), .35, 7); if (RMOT) return; const n = performance.now(); for (let i = 0; i < 16; i++) flies.push({ x: x + (Math.random() - .5) * 60, y: y + (Math.random() - .5) * 60, a: Math.random() * TAU, v: 90 + Math.random() * 90, p: Math.random() * TAU, t: n + i * 45, d: 4200 + Math.random() * 3200, r: 7 + Math.random() * 5 }); }
  function draw() { wave(620, 420, .5, 260); }
  function win(big) { const now = performance.now(); const s = near(CX, 960); for (let i = 0; i < N; i++) { let d = Math.abs(i - s); d = Math.min(d, N - d); goal[i] = 1; at[i] = now + d * 26; } for (let i = 0; i < (big ? 4 : 2); i++) wave(CX, CY, 1, 1100, i * 520); lift = now + (big ? 6500 : 3200); if (RMOT) return;
    for (let i = 0; i < (big ? 90 : 46); i++) { const a = Math.random() * TAU; petals.push({ x: CX + Math.cos(a) * RX * .96, y: CY + Math.sin(a) * RY * .96, vx: -Math.cos(a) * (40 + Math.random() * 150), vy: -Math.sin(a) * (30 + Math.random() * 100), p: Math.random() * TAU, w: 1 + Math.random() * 2.4, r: 5 + Math.random() * 6, g: Math.random() < .22, t: now + 500 + Math.random() * (big ? 3600 : 1400), d: 2600 + Math.random() * 2200 }); }
    if (big) { joker(CX - 330, CY); joker(CX + 330, CY); } }
  function sleep() { const now = performance.now(); goal.fill(0); for (let i = 0; i < N; i++) at[i] = now + thr[i] * 700; lift = 0; }

  function setImg() { const u = document.body.classList.contains('mob') ? 'backs/lipa-cvet.webp?v=1' : 'backs/lipa-cvet.webp?v=1'; if (img && img._u === u) return; ready = false; const im = img = new Image(); im._u = u; im.onload = () => { if (img === im) ready = true; }; im.src = u; }
  function build() { cv = st.cv; cx = cv.getContext('2d'); mk = document.createElement('canvas'); mk.width = W / 4; mk.height = H / 4; mc = mk.getContext('2d');
    dot = document.createElement('canvas'); dot.width = dot.height = 64; const d = dot.getContext('2d'), g = d.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.5, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); d.fillStyle = g; d.fillRect(0, 0, 64, 64);  }
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function frame(now) { raf = 0; if (!on) return; raf = requestAnimationFrame(frame); watch(); if (!ready || !cv.offsetWidth) return; const dt = Math.min(.05, (now - last) / 1000); last = now;
    let grow = false; for (let i = 0; i < N; i++) if (now > at[i] && Math.abs(goal[i] - life[i]) > .002) { life[i] += Math.sign(goal[i] - life[i]) * Math.min(Math.abs(goal[i] - life[i]), dt * (goal[i] > life[i] ? .75 : .5)); grow = true; }
    if (Math.abs(sapT - sap) > .003) { sap += (sapT - sap) * Math.min(1, dt * 1.2); grow = true; }
    for (const [L, f] of [[waves, (u) => now - u.t < 1700], [flies, (u) => now - u.t < u.d], [petals, (u) => now - u.t < u.d]]) for (let i = L.length; i--;) if (!f(L[i])) L.splice(i, 1);
    const shine = lift > now ? ss(0, 900, lift - now) : 0; if (!grow && !waves.length && !flies.length && !petals.length && !shine && now - seen < (RMOT ? 1000 : 60)) return; seen = now;
    const br = RMOT ? 0 : Math.sin((now - T0) / 2100) * .5 + .5, w = mk.width, h = mk.height; mc.setTransform(1, 0, 0, 1, 0, 0); mc.globalAlpha = 1; mc.clearRect(0, 0, w, h);
    const blob = (x, y, r, a) => { if (a < .012) return; mc.globalAlpha = Math.min(1, a); mc.drawImage(dot, (x - r) / 4, (y - r) / 4, r / 2, r / 2); };
    // sok ob skorji diha in se krepi, ko se kup prazni; cvetje se odpira po sektorjih, vsak ob svojem času
    const glow = .05 + .05 * br + sap * (.34 + .1 * br); for (let i = 0; i < N; i++) { const a = i / N * TAU, c = Math.cos(a), s = Math.sin(a), l = life[i], b = ss(thr[i] * .42, thr[i] * .42 + .5, l); blob(CX + c * RX * .78, CY + s * RY * .76, 120, glow * .55 + l * .4 + shine * .3); blob(CX + c * RX, CY + s * RY * .985, 96, b); if (b > .5) blob(CX + c * RX, CY + s * RY * .985, 84, (b - .5) * 2); }
    if (shine) { mc.globalAlpha = shine * .55; mc.fillStyle = '#fff'; mc.fillRect(0, 0, w, h); }
    let E = 0; mc.strokeStyle = '#fff'; for (const u of waves) { const t = now - u.t; if (t < 0) continue; const q = t / 1700, r = u.reach * (1 - Math.pow(1 - q, 2.1)), a = u.amp * Math.pow(1 - q, 1.5); E = Math.max(E, a); for (const [lw, k] of [[150, .22], [92, .32], [44, .5]]) { mc.globalAlpha = Math.min(1, a * k); mc.lineWidth = lw / 4; mc.beginPath(); mc.arc(u.x / 4, u.y / 4, Math.max(1, r / 4), 0, TAU); mc.stroke(); } blob(u.x, u.y, 190, a * .8 * (1 - q)); }
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; cx.setTransform(st.k, 0, 0, st.k, 0, 0); cx.clearRect(0, 0, W, H); cx.drawImage(img, 0, 0, W, H); cx.globalCompositeOperation = 'destination-in'; cx.drawImage(mk, 0, 0, W, H);
    cx.globalCompositeOperation = 'lighter';
    for (const u of waves) { const t = now - u.t; if (t < 0) continue; const q = t / 1700, a = u.amp * .2 * Math.pow(1 - q, 2), r = 150 + 260 * q; const g = cx.createRadialGradient(u.x, u.y, 0, u.x, u.y, r); g.addColorStop(0, `rgba(255,170,70,${a.toFixed(3)})`); g.addColorStop(1, 'rgba(200,90,20,0)'); cx.fillStyle = g; cx.fillRect(u.x - r, u.y - r, r * 2, r * 2); }
    for (const f of flies) { const t = now - f.t; if (t < 0) continue; f.a += (Math.sin(now / 420 + f.p) * 2.4) * dt; const ex = (f.x - CX) / RX, ey = (f.y - CY) / RY; if (ex * ex + ey * ey > .8) { const b = Math.atan2(CY - f.y, CX - f.x); f.a += Math.sin(b - f.a) * 5 * dt; } const v = f.v * (.35 + Math.exp(-t / 700) * 2.6); f.x += Math.cos(f.a) * v * dt; f.y += Math.sin(f.a) * v * dt; const q = t / f.d, a = Math.min(1, t / 250) * Math.min(1, (1 - q) * 4) * (.45 + .55 * Math.pow(.5 + .5 * Math.sin(now / 260 + f.p * 3), 2));
      const g = cx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 2.2); g.addColorStop(0, `rgba(255,250,190,${a.toFixed(3)})`); g.addColorStop(.14, `rgba(250,250,170,${a.toFixed(3)})`); g.addColorStop(.24, `rgba(235,240,110,${(a * .38).toFixed(3)})`); g.addColorStop(1, 'rgba(150,200,40,0)'); cx.fillStyle = g; cx.fillRect(f.x - f.r * 2.2, f.y - f.r * 2.2, f.r * 4.4, f.r * 4.4); }
    cx.globalCompositeOperation = 'source-over';
    for (const p of petals) { const t = now - p.t; if (t < 0) continue; const q = t / p.d, z = 1 - Math.exp(-t / 1100), x = p.x + p.vx * z * 1.6 + Math.sin(t / 420 + p.p) * 16, y = p.y + p.vy * z * 1.6; cx.save(); cx.globalAlpha = Math.min(1, t / 200) * Math.min(1, (1 - q) * 3) * .95; cx.translate(x, y); cx.rotate(p.p + t / 1000 * p.w); cx.scale(1, .45 + .4 * Math.abs(Math.sin(t / 500 + p.p))); cx.fillStyle = p.g ? '#9cc24a' : '#f3dc8e'; cx.beginPath(); cx.moveTo(-p.r, 0); cx.quadraticCurveTo(0, -p.r * .9, p.r, 0); cx.quadraticCurveTo(0, p.r * .9, -p.r, 0); cx.fill(); cx.restore(); }
    cx.globalAlpha = 1; cv.classList.add('rdy'); }

  const pos = st.pos;
  /* spremembe beremo iz stanja igre, odziv pa počaka, da karta res pristane */
  // vstop v igro ali osvežena stran: cveti toliko, kolikor je na mizi že položenega
  function prime(v) { goal.fill(0); life.fill(0); at.fill(0); waves.length = flies.length = petals.length = wait.length = 0; lift = sap = 0; deck0 = Math.max(v.deckCount || 0, 51 - 7 * v.players.length); v.melds.forEach((m, i) => wake(near(...pos($('.meld[data-mi="' + i + '"]'))), .3 + .14 * m.cards.length, 4.5)); }
  const wait = []; function watch() { const v = S.view; if (!v || document.body.dataset.screen !== 'game') { snap = null; return; }
    const cur = { r: v.round, d: v.discardCount, end: !!v.roundEnd, fin: v.status === 'finished', m: v.melds.map((m) => m.cards.map((c) => c.c)) };
    if (!snap) prime(v); else if (snap.r !== cur.r) { deck0 = v.deckCount || 0; sleep(); } if (deck0) sapT = Math.max(0, Math.min(1, 1 - (v.deckCount || 0) / deck0));
    if (snap && snap.r === cur.r) { const t = performance.now(); cur.m.forEach((ids, i) => { const old = snap.m[i] || [], add = ids.filter((c) => !old.includes(c)); if (add.length) wait.push({ t, i, ids: add }); });
      if (cur.d > snap.d && v.discard && v.discard[0]) wait.push({ t, ids: [v.discard[0]] });
      if (cur.end && !snap.end) setTimeout(() => win(cur.fin), 420); else if (cur.fin && !snap.fin) win(true); }
    snap = cur; const now = performance.now(); for (let k = wait.length; k--;) { const w = wait[k], fly = w.ids.filter((c) => S.flying.has(c) || S.disHold === c); if (now - w.t < 60) continue; if (w.i == null) { if (!fly.length) { wait.splice(k, 1); card(...pos($('#pDis')), w.ids, .5); } }
      else { const done = w.ids.filter((c) => !fly.includes(c)); if (done.length) { const el = $('.meld[data-mi="' + w.i + '"]'); card(...pos(el), done, 1); w.ids = fly; } if (!w.ids.length) wait.splice(k, 1); } } }
  function sync() { const fresh = st.sync(); if (!st.on) { if (on) { on = false; cancelAnimationFrame(raf); } return; } if (!cx) build(); setImg(); if (fresh || !on) { on = true; T0 = last = performance.now(); raf = requestAnimationFrame(frame); } }
  setInterval(sync, 400); document.addEventListener('visibilitychange', sync);
  return { card, joker: () => on && joker(), draw: () => on && draw(), win, sleep, pos, get on() { return on; }, life, goal, _w: waves };
}
