/* foqs.romi: občutek poteze (samo računalnik)
   - roka: vsaka karta ima svojo vzmet (nagib proti miški, prostor sosedam, odziv na pritisk). Stanje je vezano na id karte, ne na element,
     zato preživi vsak render, ki roko nariše na novo.
   - let: karta, zvok in odziv pristanejo v istem trenutku; cilj se bere sproti, ker se miza med letom lahko še prilagodi. */
export function createFeel({ S, $, $$, rectOf, hit, RMOT }) {
  const on = () => !document.body.classList.contains('mob');
  const KEYS = ['x', 'y', 'rx', 'ry', 's']; const st = new Map(); let ids = [], hov = null, down = null, raf = 0, last = 0, mx = 0, my = 0;
  const zero = () => ({ x: 0, y: 0, rx: 0, ry: 0, s: 1, v: { x: 0, y: 0, rx: 0, ry: 0, s: 0 } });
  const clamp = (a, lo, hi) => Math.max(lo, Math.min(hi, a));

  /* po vsakem renderju: izmeri mesta kart in premik od prejšnjega mesta prenesi v vzmet */
  function place(snap) {
    const live = on(); document.body.classList.toggle('feel', live); if (!live) { st.clear(); ids = []; return; }
    const cards = $$('#hand .card'); cards.forEach((e) => { e.style.transform = 'none'; }); const rs = cards.map((e) => e.getBoundingClientRect());
    ids = cards.map((e) => e.dataset.id); for (const k of [...st.keys()]) if (!ids.includes(k)) st.delete(k);
    cards.forEach((e, i) => { const r = rs[i]; let s = st.get(ids[i]); if (!s) { s = zero(); st.set(ids[i], s); } else if (!snap && s.w && r.width) { s.x += s.bx - r.left; s.y += s.by - r.top; }
      s.bx = r.left; s.by = r.top; s.w = r.width; s.h = r.height; s.e = e; write(s); });
    if (hov && !ids.includes(hov)) hov = null; kick(); }
  function write(s) { const still = Math.abs(s.x) < .05 && Math.abs(s.y) < .05 && Math.abs(s.rx) < .05 && Math.abs(s.ry) < .05 && Math.abs(s.s - 1) < .001;
    s.e.style.transform = still ? 'none' : `translate(${s.x.toFixed(2)}px,${s.y.toFixed(2)}px) perspective(800px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale(${s.s.toFixed(4)})`; }
  function goal(s, i, hi) { const id = ids[i], sel = S.sel.has(id), h = i === hi; const t = { x: 0, y: 0, rx: 0, ry: 0, s: 1 };
    if (hi >= 0 && !h) t.x = Math.sign(i - hi) * Math.max(0, 12 - 4 * (Math.abs(i - hi) - 1));
    if (sel) { t.y -= 24; t.s = 1.02; }
    if (h) { t.y -= sel ? 4 : 14; if (!RMOT) { t.ry = clamp((mx - s.bx) / s.w - .5, -.5, .5) * 20; t.rx = -clamp((my - s.by) / s.h - .5, -.5, .5) * 14; } }
    if (s.e.classList.contains('drop-over')) { t.y = -8; t.s = 1.04; }
    if (down === id) { t.s = .93; t.y += 6; } return t; }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  function loop(now) { let dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now; raf = 0; if (!on()) return;
    const hi = hov && !document.body.classList.contains('dragging') ? ids.indexOf(hov) : -1; let busy = false; const n = Math.ceil(dt / .006), h = dt / n;
    ids.forEach((id, i) => { const s = st.get(id); if (!s || !s.e) return; const t = goal(s, i, hi);
      // daljši premiki (razvrščanje, vračanje vlečene karte) so bolj dušeni, da karta ne odleti čez cilj
      const far = Math.hypot(t.x - s.x, t.y - s.y); const C = RMOT ? 42 : 21 + Math.min(18, Math.max(0, far - 30) / 6);
      for (let j = 0; j < n; j++) for (const k of KEYS) { s.v[k] += ((t[k] - s[k]) * 430 - s.v[k] * C) * h; s[k] += s.v[k] * h; }
      let mv = false; for (const k of KEYS) if (Math.abs(t[k] - s[k]) > (k === 's' ? .001 : .06) || Math.abs(s.v[k]) > (k === 's' ? .01 : .8)) mv = true;
      if (!mv) for (const k of KEYS) { s[k] = t[k]; s.v[k] = 0; } else busy = true; write(s); });
    if (busy) raf = requestAnimationFrame(loop); }

  /* miško zaznavamo po mestih kart, ne po premikajočih se elementih, zato ob robu nič ne utripa */
  function under(e) { if (!e.target.closest || !e.target.closest('#hand')) return null; let r = null; for (const id of ids) { const s = st.get(id); if (s && s.w && e.clientX >= s.bx && e.clientX <= s.bx + s.w) r = id; } return r; }
  addEventListener('pointermove', (e) => { if (!on() || !ids.length || e.pointerType === 'touch') return; const h = under(e); if (!h && !hov) { if (document.body.classList.contains('dragging')) kick(); return; } mx = e.clientX; my = e.clientY; hov = h; kick(); }, { passive: true });
  document.addEventListener('pointerleave', () => { if (hov) { hov = null; kick(); } });
  addEventListener('pointerdown', (e) => { if (!on() || e.button || !e.target.closest) return; const c = e.target.closest('#hand .card'); if (c) { down = c.dataset.id; kick(); } }, true);
  ['pointerup', 'pointercancel', 'blur'].forEach((n) => addEventListener(n, () => { if (down) { down = null; kick(); } }, true));
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if ($('#hand .card')) place(true); }, 80); });

  const slot = (id) => { const s = st.get(id); return s && s.w ? { x: s.bx, y: s.by, w: s.w, h: s.h } : null; };
  /* karta pristane v roki: sama se malo vda, sosede odrine */
  function landed(id) { const i = ids.indexOf(id); if (i < 0) return; ids.forEach((k, j) => { const s = st.get(k); if (j === i) s.v.s = -1.6; else { const d = Math.abs(j - i); s.v.x += Math.sign(j - i) * Math.max(0, 170 - 45 * (d - 1)); } }); kick(); }
  /* vlečena karta se v roko vrne od tam, kjer si jo spustil */
  function dropAt(id, r) { const s = st.get(id); if (s && s.w && on()) { s.x = r.x + r.w / 2 - s.bx - s.w / 2; s.y = r.y + r.h / 2 - s.by - s.h / 2; } }

  const eHit = (t) => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 1.7) / 2);
  /* let karte: to() vrača trenutni cilj; ready() pove, ali je karta že znana (do takrat let upočasni in počaka), face() vrne lice za obrat */
  function fly(node, from, to, { dur = 300, delay = 0, arc = 40, rot = 0, snd = null, ready = null, face = null, dead = null, z = 80 } = {}) {
    return new Promise((done) => { const w = document.createElement('div'); w.className = 'fl'; w.style.cssText = `left:0;top:0;width:${from.w}px;height:${from.h}px;--cw:${from.w}px;--ch:${from.h}px;z-index:${z}`;
      const put = (n) => { const g = n.cloneNode(true); g.classList.remove('sel'); g.style.cssText = ''; w.appendChild(g); return g; }; const a = put(node); let b = null;
      const draw = (x, y, sx, r, ry) => { w.style.transform = `translate(${(x - from.w / 2).toFixed(2)}px,${(y - from.h / 2).toFixed(2)}px) perspective(900px) rotateY(${ry.toFixed(1)}deg) rotate(${r.toFixed(2)}deg) scale(${sx.toFixed(4)})`; };
      const x0 = from.x + from.w / 2, y0 = from.y + from.h / 2; draw(x0, y0, 1, 0, 0); document.body.appendChild(w);
      let p = 0, wait = delay, lt = performance.now(), rung = !snd, goal = to() || from, seen = 0, wasOk = !ready;
      const step = (now) => { const dt = Math.min(100, now - lt); lt = now; if (dead && dead()) { w.animate([{ opacity: 1 }, { opacity: 0 }], 160).onfinish = () => { w.remove(); done(false); }; return; }
        if (wait > 0) { wait -= dt; if (wait > 0) return void requestAnimationFrame(step); }
        const ok = !ready || ready(); p = Math.min(1, p + (dt / dur) * (ok ? 1 : clamp((.5 - p) * 4, 0, 1))); const left = (1 - p) * dur; /* merjenje je drago: cilj osvežimo na 80 ms in ko je karta znana */ if (now - seen > 80 || ok !== wasOk) { seen = now; wasOk = ok; goal = to() || goal; }
        if (ok && !rung && left <= 95) { rung = true; hit(snd[0], snd[1], left, snd[2] || 1); }
        const k = eHit(p), a1 = Math.sin(Math.PI * k), gx = goal.x + goal.w / 2, gy = goal.y + goal.h / 2; let ry = 0;
        if (face && ok) { const u = clamp((p - .45) / .5, 0, 1), q = u * u * (3 - 2 * u); if (q >= .5 && !b) { b = put(face()); a.style.visibility = 'hidden'; } ry = q < .5 ? q * 180 : q * 180 - 180; }
        draw(x0 + (gx - x0) * k, y0 + (gy - y0) * k - arc * a1, 1 + (goal.w / from.w - 1) * k + .06 * a1, rot * a1, ry);
        if (p < 1) return void requestAnimationFrame(step); w.remove(); done(true); };
      requestAnimationFrame(step); }); }

  const live = (e) => e && !RMOT && e.animate;
  function punch(e, k = .88) { if (live(e)) e.animate([{ scale: k }, { scale: 1.05, offset: .45 }, { scale: 1 }], { duration: 260, easing: 'cubic-bezier(.3,.7,.3,1)' }); }
  function ring(r) { if (RMOT || !r || !r.w) return; const e = document.createElement('i'); e.className = 'fl-ring'; e.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`; document.body.appendChild(e); e.animate([{ transform: 'none', opacity: .85 }, { transform: 'scale(1.28)', opacity: 0 }], { duration: 340, easing: 'ease-out' }).onfinish = () => e.remove(); }
  function hop(els) { els.forEach((e, i) => { if (live(e)) e.animate([{ translate: '0 0' }, { translate: '0 -9px', offset: .4 }, { translate: '0 0' }], { duration: 300, delay: i * 35, easing: 'ease-out' }); }); }
  function points(r, n) { if (!r || !r.w || !n) return; const e = document.createElement('b'); e.className = 'fl-pts'; e.textContent = '+' + n; e.style.left = r.x + r.w / 2 + 'px'; e.style.top = Math.max(70, r.y - 14) + 'px'; document.body.appendChild(e);
    const T = (y, s) => `translate(-50%,-100%) translateY(${y}px) scale(${s})`; e.animate([{ transform: T(16, .4), opacity: 0 }, { transform: T(-6, 1.18), opacity: 1, offset: .18 }, { transform: T(-4, 1), opacity: 1, offset: .3 }, { transform: T(-8, 1), opacity: 1, offset: .75 }, { transform: T(-30, .95), opacity: 0 }], { duration: 1150, easing: 'ease-out' }).onfinish = () => e.remove(); }
  /* šel si ven: sunek mize, val čez tvoje kombinacije in barve kart s kupa */
  function finale(pile, cards) { hit('chips-handle-1', .6, 120); hop(cards); if (RMOT) return; const t = $('.game .table'); if (t) t.animate([{ translate: '0 0' }, { translate: '0 7px' }, { translate: '0 -3px' }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
    const x = pile.x + pile.w / 2, y = pile.y + pile.h / 2; for (let i = 0; i < 30; i++) { const e = document.createElement('i'); e.className = 'fl-bit'; e.textContent = '♠♥♣♦'[i % 4]; e.style.cssText = `left:${x}px;top:${y}px;color:${i % 2 ? '#e8788a' : i % 3 ? '#ffe08a' : '#7fe3e8'}`; document.body.appendChild(e);
      const a = Math.random() * 6.283, d = 140 + Math.random() * 360, dx = Math.cos(a) * d, dy = Math.sin(a) * d * .6; e.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 1 }, { transform: `translate(${dx}px,${dy - 60}px) scale(1.2) rotate(${a * 60}deg)`, opacity: 1, offset: .5 }, { transform: `translate(${dx * 1.2}px,${dy + 170}px) scale(.8) rotate(${a * 140}deg)`, opacity: 0 }], { duration: 1050 + Math.random() * 450, easing: 'cubic-bezier(.15,.7,.4,1)' }).onfinish = () => e.remove(); } }
  return { on, place, slot, landed, dropAt, fly, punch, ring, hop, points, finale, _st: st };
}
