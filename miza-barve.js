/* foqs.romi: miza Štiri barve. Prižgana slika (barve-sij) se odkriva čez ugasnjeno samo tam, kjer je svetloba.
   Luč steče po medenini v obe smeri od mesta, kjer karta pristane, in prižge znak njene barve. */
import { createStage } from './miza-oder.js?v=1';
const W = 1520, H = 952, TAU = Math.PI * 2;
const OCT = [[272, 79], [1249, 79], [1440, 272], [1440, 672], [1244, 870], [279, 870], [81, 672], [81, 272]];
const DESK = { '♠': [238, 234], '♥': [1283, 234], '♦': [1283, 713], '♣': [238, 713] };
// telefon pokonci: znaki so skriti in se prižgejo v vrsti na sredini zaslona, da ne ležijo pod imeni
const PHONE = { '♠': [813, 739], '♥': [813, 565], '♦': [813, 390], '♣': [813, 215] };
// pogled od zgoraj: zgoraj so imena, zato sta pik in srce nižje
const TOP = { ...DESK, '♠': [238, 476], '♥': [1283, 476] };
const SUIT = { ...DESK };
export function createBarve({ S, $, RMOT, isJ }) {
  const st = createStage({ $, cls: 't-stiribarve', W, H, box: [90, 1430, 90, 860], def: [762, 420] });
  let on = false, raf = 0, cv, cx, mk, mc, dot, img, ready = false, snap = null, T0 = 0, flash = null, seen = 0;
  const pulses = [], lits = [], spots = [], motes = [];
  // točke po obodu
  const P = []; let LEN = 0; OCT.forEach((a, i) => { const b = OCT[(i + 1) % 8], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(d / 17); for (let k = 0; k < n; k++) P.push({ x: a[0] + (b[0] - a[0]) * k / n, y: a[1] + (b[1] - a[1]) * k / n, s: LEN + d * k / n, e: 0 }); LEN += d; });
  const near = (x, y) => P.reduce((m, p) => { const d = Math.hypot(p.x - x, p.y - y); return d < m[1] ? [p, d] : m; }, [P[0], 1e9])[0];
  const SP = {}; for (const k in SUIT) SP[k] = near(...SUIT[k]).s;
  const ring = (a, b) => { const d = Math.abs(a - b); return Math.min(d, LEN - d); };
  const SPEED = 2300;
  function pulse(s, amp, o = {}) { pulses.push({ s, amp, t: performance.now() + (o.wait || 0), v: o.v || SPEED, tail: o.tail || 330, reach: o.reach || 1700, dir: o.dir || 0, life: o.life || 1900 }); }
  function lit(k, amp, wait, dur = 1500, burst = 0) { lits.push({ k, amp, t: performance.now() + wait, dur }); if (burst && !RMOT) setTimeout(() => spark(k, burst), wait); }
  function spark(k, n) { if (!on) return; const [x, y] = SUIT[k], a0 = Math.atan2(476 - y, 762 - x); for (let i = 0; i < n; i++) { const a = a0 + (Math.random() - .5) * 2.3, v = 60 + Math.random() * 250; motes.push({ x: x + (Math.random() - .5) * 40, y: y + (Math.random() - .5) * 40, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: performance.now(), d: 700 + Math.random() * 1000, r: 1.6 + Math.random() * 2.6 }); } }
  /* karta pristane na (x, y): svetloba pod njo, luč po medenini in znak njene barve */
  function card(x, y, ids, k = 1) { const s = near(x, y).s, now = performance.now(); spots.push({ x, y, t: now, amp: k }); if (ids.some((c) => isJ(c))) return joker(x, y);
    pulse(s, k, { reach: 1500 }); [...new Set(ids.map((c) => c.slice(-1)))].forEach((c) => { if (SUIT[c]) lit(c, 1, RMOT ? 0 : ring(s, SP[c]) / SPEED * 1000, 1700, 6); }); }
  function joker(x, y) { if (x != null) spots.push({ x, y, t: performance.now(), amp: 1.6 }); Object.keys(SUIT).forEach((k, i) => { lit(k, 1, i * 70, 2600, 20); pulse(SP[k], 1, { wait: i * 70, reach: 900, tail: 420 }); }); flash = { t: performance.now(), a: .5, d: 1500 }; }
  function draw() { pulse(SP['♠'], .5, { reach: 420, tail: 200 }); }
  /* konec runde: luč dvakrat obkroži mizo; konec igre: še enkrat močneje in vse ostane prižgano dlje */
  function win(big) { const n = performance.now(); flash = { t: n, a: big ? 1 : .8, d: big ? 6500 : 3200, hold: true }; const L = big ? 3 : 2; for (let i = 0; i < L; i++) { pulse(SP['♦'], 1, { wait: i * 620, dir: 1, v: 3000, reach: 1e5, tail: 700, life: 2100 }); pulse(SP['♠'], 1, { wait: i * 620, dir: 1, v: 3000, reach: 1e5, tail: 700, life: 2100 }); }
    ['♠', '♥', '♦', '♣'].forEach((k, i) => { lit(k, 1, 160 * i, big ? 6400 : 3300, big ? 34 : 18); if (big) { setTimeout(() => spark(k, 26), 1500 + i * 180); setTimeout(() => spark(k, 26), 3000 + i * 180); } }); }

  function setImg() { const B = document.body.classList, topv = !B.contains('mob') && !B.contains('t3d'); const u = B.contains('por') ? 'backs/barve-sij-m.webp?v=1' : topv ? 'backs/barve-sij-t.webp?v=1' : 'backs/barve-sij.webp?v=1'; if (img && img._u === u) return; Object.assign(SUIT, B.contains('por') ? PHONE : topv ? TOP : DESK); ready = false; const im = img = new Image(); im._u = u; im.onload = () => { if (img === im) ready = true; }; im.src = u; }
  function build() { cv = st.cv; cx = cv.getContext('2d'); mk = document.createElement('canvas'); mk.width = W / 4; mk.height = H / 4; mc = mk.getContext('2d');
    dot = document.createElement('canvas'); dot.width = dot.height = 64; const d = dot.getContext('2d'), g = d.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.45, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); d.fillStyle = g; d.fillRect(0, 0, 64, 64);  }
  const env = (l, now) => { const u = now - l.t; if (u < 0) return 0; if (u < 90) return l.amp * u / 90; const q = (u - 90) / l.dur; return q >= 1 ? 0 : l.amp * Math.pow(1 - q, 1.6); };
  const flA = (now) => { if (!flash) return 0; const q = (now - flash.t) / flash.d; if (q >= 1) { flash = null; return 0; } const up = Math.min(1, (now - flash.t) / 160); return flash.a * up * (flash.hold ? (q < .55 ? 1 - .12 * Math.sin(q * 40) : Math.pow(1 - (q - .55) / .45, 1.5)) : Math.pow(1 - q, 1.6)); };
  function at(p, now) { let e = 0; for (const u of pulses) { const t = now - u.t; if (t < 0) continue; let D; if (u.dir) D = (((p.s - u.s) * u.dir) % LEN + LEN) % LEN; else D = ring(p.s, u.s); D += p.e; const F = t / 1000 * u.v; if (D > F) continue; const v = u.amp * Math.exp(-(F - D) / u.tail) * Math.exp(-D / u.reach) * Math.max(0, 1 - t / u.life); if (v > e) e = v; } return e; }
  function frame(now) { raf = 0; if (!on) return; raf = requestAnimationFrame(frame); watch(); if (!ready || !cv.offsetWidth) return;
    for (const [L, f] of [[pulses, (u) => now - u.t < u.life], [lits, (u) => now - u.t < u.dur + 100], [spots, (u) => now - u.t < 900], [motes, (u) => now - u.t < u.d]]) for (let i = L.length; i--;) if (!f(L[i])) L.splice(i, 1);
    const busy = pulses.length || lits.length || spots.length || motes.length || flash; if (!busy && now - seen < (RMOT ? 1000 : 66)) return; seen = now;
    const base = RMOT ? .1 : .1 + .05 * Math.sin((now - T0) / 1900), fa = flA(now), w = mk.width, h = mk.height; mc.clearRect(0, 0, w, h); mc.globalAlpha = Math.min(1, base + fa * .95); mc.fillStyle = '#fff'; mc.fillRect(0, 0, w, h);
    const blob = (x, y, r, a) => { if (a < .015) return; mc.globalAlpha = Math.min(1, a); mc.drawImage(dot, (x - r) / 4, (y - r) / 4, r / 2, r / 2); };
    if (pulses.length) for (const p of P) blob(p.x, p.y, 34, at(p, now));
    const E = {}; for (const k in SUIT) { let e = 0; for (const l of lits) if (l.k === k) e = Math.max(e, env(l, now)); E[k] = Math.max(e, fa); if (e) { blob(...SUIT[k], 112, e * 1.25); blob(...SUIT[k], 84, e); } }
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; cx.setTransform(st.k, 0, 0, st.k, 0, 0); cx.clearRect(0, 0, W, H); cx.drawImage(img, 0, 0, W, H); cx.globalCompositeOperation = 'destination-in'; cx.drawImage(mk, 0, 0, W, H); cx.globalCompositeOperation = 'destination-over';
    // odsev na usnju
    const spill = (x, y, r, a) => { if (a < .01) return; const g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,186,84,${a.toFixed(3)})`); g.addColorStop(.4, `rgba(240,150,50,${(a * .4).toFixed(3)})`); g.addColorStop(1, 'rgba(220,120,30,0)'); cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); };
    cx.save(); cx.beginPath(); [[264, 63], [1258, 63], [1455, 264], [1455, 680], [1252, 886], [270, 886], [65, 680], [65, 264]].forEach(([a, b], i) => cx[i ? 'lineTo' : 'moveTo'](a, b)); cx.clip();
    for (const k in SUIT) spill(...SUIT[k], 250, .3 * E[k]); for (const s of spots) { const q = (now - s.t) / 900; if (q >= 0) spill(s.x, s.y, 150 + 170 * q, .42 * s.amp * Math.pow(1 - q, 1.7)); }
    cx.restore(); cx.globalCompositeOperation = 'lighter';
    for (const m of motes) { const u = (now - m.t) / 1000, q = (now - m.t) / m.d, z = 1 - Math.exp(-u * 1.9); cx.globalAlpha = Math.pow(1 - q, 1.3); cx.fillStyle = '#ffd58a'; cx.beginPath(); cx.arc(m.x + m.vx * z, m.y + m.vy * z, m.r * (1 - q * .5), 0, TAU); cx.fill(); } cx.globalAlpha = 1; cv.classList.add('rdy'); }

  const pos = st.pos;
  /* spremembe beremo iz stanja igre, luč pa počaka, da karta res pristane */
  const wait = []; function watch() { const v = S.view; if (!v || document.body.dataset.screen !== 'game') { snap = null; return; }
    const cur = { r: v.round, d: v.discardCount, end: !!v.roundEnd, fin: v.status === 'finished', m: v.melds.map((m) => m.cards.map((c) => c.c)) };
    if (snap && snap.r === cur.r) { const t = performance.now(); cur.m.forEach((ids, i) => { const old = snap.m[i] || [], add = ids.filter((c) => !old.includes(c)); if (add.length) wait.push({ t, i, ids: add }); });
      if (cur.d > snap.d && v.discard && v.discard[0]) wait.push({ t, ids: [v.discard[0]] });
      if (cur.end && !snap.end) setTimeout(() => win(cur.fin), 420); else if (cur.fin && !snap.fin) win(true); }
    snap = cur; const now = performance.now(); for (let k = wait.length; k--;) { const w = wait[k], fly = w.ids.filter((c) => S.flying.has(c) || S.disHold === c); if (now - w.t < 60) continue; if (w.i == null) { if (!fly.length) { wait.splice(k, 1); card(...pos($('#pDis')), w.ids, .9); } }
      else { const done = w.ids.filter((c) => !fly.includes(c)); if (done.length) { const el = $('.meld[data-mi="' + w.i + '"]'); card(...pos(el), done, 1); w.ids = fly; } if (!w.ids.length) wait.splice(k, 1); } } }
  function sync() { const fresh = st.sync(); if (!st.on) { if (on) { on = false; cancelAnimationFrame(raf); } return; } if (!cx) build(); setImg(); if (fresh || !on) { on = true; snap = null; T0 = performance.now(); raf = requestAnimationFrame(frame); } }
  setInterval(sync, 400); document.addEventListener('visibilitychange', sync);
  return { card, joker: () => on && joker(), draw: () => on && draw(), win, pos, get on() { return on; }, _p: pulses, _l: lits };
}
