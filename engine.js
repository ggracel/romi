// foqs.romi - pravila igre (teče na strežniku v edge funkciji "romi"; kopija validate/arrange je tudi v app.js za predogled)
export const SUITS = ['♠', '♥', '♦', '♣'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const parse = (id) => ({ r: id.slice(0, -1), s: id.slice(-1), id });
export const RV = (c) => RANKS.indexOf(typeof c === 'string' ? c : c.r) + 1;
export const isJ = (c) => (typeof c === 'string' ? c : c.r).startsWith('2');
export const RVH = (c) => (RV(c) === 1 ? 14 : RV(c)); // as je vedno najvišji
export const val = (c) => { if (isJ(c)) return 25; const v = RV(c); if (v === 1) return 15; if (v >= 10) return 10; return 5; };

export function newDeck(rng = Math.random) {
  const d = []; for (const s of SUITS) for (const r of RANKS) d.push(r + s);
  for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

/* veljavnost kombinacije: niz se začne pri 3 in konča pri asu, mesta 2 v nizu ni */
export function validate(cards) {
  if (cards.length < 3) return null;
  const jok = cards.filter(isJ), nat = cards.filter((c) => !isJ(c));
  if (!nat.length) return { type: 'set', label: 'Set jokerjev', mode: 'jokers' };
  if (nat.every((c) => c.r === nat[0].r) && new Set(nat.map((c) => c.s)).size === nat.length && cards.length <= 4) return { type: 'set', label: 'Set ' + nat[0].r, mode: 'set' };
  if (nat.every((c) => c.s === nat[0].s) && new Set(nat.map((c) => c.r)).size === nat.length) {
    // as je samo zgoraj (Q-K-A), niz gre od 3 do asa, največ 12 kart
    const tryRun = (vals) => { vals.sort((a, b) => a - b); const span = vals[vals.length - 1] - vals[0] + 1; const need = span - vals.length; return need <= jok.length && span + (jok.length - need) <= 12; };
    if (tryRun(nat.map(RVH))) return { type: 'run', label: 'Niz ' + nat[0].s, mode: nat.some((c) => RV(c) === 1) ? 'aceHigh' : 'normal' };
  }
  return null;
}

/* razporeditev: naravne karte po vrsti, joker na mesto, kjer je bil kliknjen; vrne [{c, as}] */
export function arrange(cards, v) {
  if (!v) return null;
  const jok = cards.filter(isJ), nat = cards.filter((c) => !isJ(c));
  if (v.type === 'set') { const rk = nat.length ? nat[0].r : '?'; return cards.map((c) => ({ c, as: isJ(c) ? { r: rk, s: '?' } : null })); }
  const suit = nat[0].s;
  const vv = RVH;
  const show = (x) => RANKS[(x === 14 ? 1 : x) - 1];
  // as je samo zgoraj: najnižje mesto je 3, najvišje as (14); čez rob (K-A-2) ne
  const lo = 3, hi = 14;
  const slots = new Map(); nat.forEach((c) => slots.set(vv(c), { c, as: null }));
  let min = Math.min(...slots.keys()), max = Math.max(...slots.keys());
  const put = (j, x) => slots.set(x, { c: j, as: { r: show(x), s: suit } });
  // 1) luknje v nizu so obvezne: zapolni jih najprej, vsako z jokerjem, ki je bil kliknjen najbliže tej luknji
  const gaps = []; for (let x = min + 1; x < max; x++) if (!slots.has(x)) gaps.push(x);
  const left = [...jok];
  const posOf = (c) => cards.indexOf(c);
  for (const g of gaps) {
    if (!left.length) break;
    const below = nat.filter((c) => vv(c) < g).sort((a, b) => vv(b) - vv(a))[0];
    const above = nat.filter((c) => vv(c) > g).sort((a, b) => vv(a) - vv(b))[0];
    const between = left.filter((j) => posOf(j) > posOf(below) && posOf(j) < posOf(above));
    const pick = between[0] || left.sort((a, b) => Math.abs(posOf(a) - posOf(above)) - Math.abs(posOf(b) - posOf(above)))[0];
    left.splice(left.indexOf(pick), 1); put(pick, g);
  }
  // 2) preostali jokerji: pred prvo naravno karto = navzdol, sicer navzgor; če ni prostora, na drugo stran
  const firstNat = Math.min(...nat.map(posOf));
  for (const j of left) {
    const wantLo = posOf(j) < firstNat;
    if (wantLo && min - 1 >= lo) { min--; put(j, min); }
    else if (!wantLo && max + 1 <= hi) { max++; put(j, max); }
    else if (max + 1 <= hi) { max++; put(j, max); }
    else { min--; put(j, min); }
  }
  return [...slots.keys()].sort((a, b) => a - b).map((k) => slots.get(k));
}

/* ena navadna karta + jokerji je lahko set ali niz: kaj je, povedo oznake jokerjev (as.s === '?' pomeni set) */
export function meldKind(meld) {
  const base = meld.cards.map((x) => x.c); const v = validate(base);
  const nat = base.filter((c) => !isJ(c));
  if (nat.length === 1 && meld.cards.some((x) => isJ(x.c) && x.as && x.as.s && x.as.s !== '?')) return { type: 'run', label: 'Niz ' + nat[0].s, mode: RV(nat[0]) === 1 ? 'aceHigh' : 'normal' };
  return v;
}
/* vse možnosti polaganja izbranih kart: [{ key, v, arr, def? }]; več kot ena, kadar lahko jokerji v kombinaciji stojijo na različnih mestih.
   def = možnost, ki velja, če igralec ne izbere nič (pri več navadnih kartah tista, ki jo da vrstni red klikov). */
export function layOptions(cards) {
  const v = validate(cards); if (!v) return [];
  const jok = cards.filter(isJ), nat = cards.filter((c) => !isJ(c)); const n = cards.length;
  const auto = [{ key: 'auto', v, arr: arrange(cards, v) }];
  if (!nat.length || !jok.length) return auto;
  const out = []; const show = (x) => RANKS[(x === 14 ? 1 : x) - 1]; const seq = (arr) => arr.map((x) => (x.as ? x.as.r : x.c.r)).join('-');
  if (n <= 4 && nat.every((c) => c.r === nat[0].r) && new Set(nat.map((c) => c.s)).size === nat.length) { const sv = { type: 'set', label: 'Set ' + nat[0].r, mode: 'set' }; out.push({ key: 'set', v: sv, arr: arrange(cards, sv) }); }
  if (nat.every((c) => c.s === nat[0].s) && new Set(nat.map((c) => c.r)).size === nat.length) {
    const suit = nat[0].s; const at = new Map(nat.map((c) => [RVH(c), c])); const mn = Math.min(...at.keys()), mx = Math.max(...at.keys());
    const rv = { type: 'run', label: 'Niz ' + suit, mode: 'normal' }; const base = nat.length > 1 ? arrange(cards, rv) : null; const bs = base ? seq(base) : null;
    for (let lo = Math.max(3, mx - n + 1); lo <= mn && lo + n - 1 <= 14; lo++) {
      const jq = [...jok]; let arr = []; for (let x = lo; x < lo + n; x++) arr.push(at.has(x) ? { c: at.get(x), as: null } : { c: jq.shift(), as: { r: show(x), s: suit } });
      const o = { key: 'run' + lo, v: { type: 'run', label: 'Niz ' + suit, mode: lo + n - 1 === 14 ? 'aceHigh' : 'normal' }, arr };
      if (bs && seq(arr) === bs) { o.arr = base; o.def = true; }
      out.push(o);
    }
  }
  return out.length > 1 ? out : auto;
}

/* možnosti dodajanja karte v kombinacijo na mizi */
export function swapIndex(meld, card) {
  if (isJ(card)) return -1;
  return meld.cards.findIndex((x) => isJ(x.c) && x.as && x.as.r === card.r && (x.as.s === card.s || (x.as.s === '?' && !meld.cards.some((y) => !isJ(y.c) && y.c.s === card.s))));
}
export function addOptions(meld, card) {
  const si = swapIndex(meld, card); if (si >= 0) return { swap: si };
  const base = meld.cards.map((x) => x.c); const bt = meldKind(meld);
  // set samih jokerjev: dodaš lahko samo še en joker (do 4)
  if (bt && bt.mode === 'jokers') { if (!isJ(card) || base.length >= 4) return null; const test = validate([...base, card]); return test ? { test, lo: null, hi: null, auto: arrange([...base, card], test) } : null; }
  // set: dovolj je, da je kombinacija še veljavna (največ 4 karte)
  // stari nizi z asom spodaj (A-2-3, položeni pred spremembo pravil) ostanejo nizi, da jih lahko še podaljšaš navzgor
  const natB = base.filter((c) => !isJ(c)); const oldRun = !bt && natB.length > 1 && natB.every((c) => c.s === natB[0].s) && new Set(natB.map((c) => c.r)).size === natB.length;
  if (!oldRun && (!bt || bt.type === 'set')) { const test = validate([...base, card]); if (!test || test.type !== 'set') return null; return { test, lo: null, hi: null, auto: arrange([...base, card], test) }; }
  // niz: obstoječe karte (in jokerji) ostanejo na svojih mestih, nova karta gre lahko samo na začetek ali konec
  if (meld.cards.length >= 12) return null;
  const suit = meld.cards.find((x) => !isJ(x.c)).c.s;
  const vOf = (x, atEnd) => { const r = isJ(x.c) ? x.as && x.as.r : x.c.r; if (!r || r === '?') return null; const v = RANKS.indexOf(r) + 1; return v === 1 && atEnd ? 14 : v; };
  const lo = vOf(meld.cards[0], false), hi = vOf(meld.cards[meld.cards.length - 1], true);
  if (lo == null || hi == null) return null;
  const fits = (v) => (isJ(card) ? true : card.s === suit && (RANKS.indexOf(card.r) + 1 === v || (v === 14 && card.r === 'A')));
  const show = (v) => RANKS[(v === 14 ? 1 : v) - 1];
  const cur = meld.cards.map((x) => ({ c: x.c, as: x.as }));
  const mk = (v, side) => { const item = { c: card, as: isJ(card) ? { r: show(v), s: suit } : null }; return { arr: side === 'lo' ? [item, ...cur] : [...cur, item], as: item.as || { r: show(v), s: suit } }; };
  const loV = lo - 1, hiV = hi + 1;
  const L = loV >= 3 && fits(loV) ? mk(loV, 'lo') : null;
  const H = hiV <= 14 && fits(hiV) ? mk(hiV, 'hi') : null;
  if (!L && !H) return null;
  const test = { type: 'run', label: bt ? bt.label : 'Niz ' + suit, mode: H && hiV === 14 ? 'aceHigh' : 'normal' };
  if (!isJ(card)) return { test, lo: null, hi: null, auto: (H || L).arr };
  return { test, lo: L, hi: H, auto: (H || L).arr };
}

/* več kart naenkrat v isto kombinacijo: poišče vrstni red, v katerem gredo vse (npr. 8 in 7 k nizu 9-10-J); vrne končne karte ali null */
export function addPlan(meld, cards) {
  if (!cards.length || cards.length > 8) return null;
  const go = (cur, rest) => {
    if (!rest.length) return cur;
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i]; const o = addOptions({ cards: cur }, c); if (!o || o.swap !== undefined) continue;
      const tries = isJ(c) && o.lo && o.hi ? [o.hi.arr, o.lo.arr] : [o.auto];
      for (const arr of tries) { const r = go(arr.map((x) => ({ c: x.c, as: x.as })), rest.filter((_, k) => k !== i)); if (r) return r; }
    }
    return null;
  };
  return go(meld.cards.map((x) => ({ c: x.c, as: x.as })), cards);
}

/* vrednost karte na mizi (joker = karta, ki jo nadomešča; set jokerjev = 25) */
export function tableVal(x) {
  if (!isJ(x.c)) return val(x.c);
  if (!x.as || x.as.r === '?') return 25;
  return val({ r: x.as.r, s: x.as.s === '?' ? '♠' : x.as.s });
}

/* ================= cekini ================= */
// dobre poteze med igro (štejejo samo ljudem, izplačajo se ob koncu igre)
export const COIN_EV = { out: { n: 10, label: 'Ven v rundi' }, handOut: { n: 25, label: 'Ven v eni potezi' }, swap: { n: 3, label: 'Zamenjava jokerja' }, set4: { n: 5, label: 'Štiri enake' } };
function ev(p, k) { if (!p || p.bot) return; p.ev = p.ev || {}; p.ev[k] = (p.ev[k] || 0) + 1; }
export function evCoins(p) { return Object.entries(p.ev || {}).reduce((a, [k, n]) => a + (COIN_EV[k] ? COIN_EV[k].n * n : 0), 0); }
// nagrade ob koncu igre (izračun je enak na strežniku in v testnem načinu; strežnik doda še dnevno omejitev za igre z boti)
export function computeAwards(g) {
  if (g.status !== 'finished' || g.abandoned || g.campaign || !(g.finishedNaturally || g.daily)) return null;
  const humans = g.players.filter((p) => !p.bot && !p.left);
  const solo = !g.daily && humans.length === 1;
  const order = [...g.players].sort((a, b) => b.score - a.score);
  const out = {};
  for (const p of humans) {
    const place = order.findIndex((x) => x.seat === p.seat);
    const parts = [];
    if (g.daily) { parts.push({ label: 'Dnevni izziv odigran', n: 20 }); if (place === 0) parts.push({ label: 'Zmaga v izzivu', n: 30 }); }
    else { parts.push({ label: 'Odigrana igra', n: 20 }); const pb = [60, 30, 15][place]; if (pb) parts.push({ label: (place + 1) + '. mesto', n: pb }); }
    for (const [k, n] of Object.entries(p.ev || {})) if (COIN_EV[k] && n) parts.push({ label: COIN_EV[k].label + (n > 1 ? ' ×' + n : ''), n: COIN_EV[k].n * n });
    let total = parts.reduce((a, x) => a + x.n, 0);
    if (solo) total = Math.floor(total / 2);
    out[p.seat] = { total, parts, solo, place };
  }
  return out;
}
/* ================= kampanja ================= */
export const CAMPAIGN = {
  // poglavja: zgoraj kraj, spodaj gostilna; šef poglavja ob prvi zmagi odklene svoj hrbet kart
  chapters: [
    { n: 1, place: 'Ambrus', venue: 'Gostilna pri Markcu', from: 1, to: 10 },
    { n: 2, place: 'Zagradec', venue: 'Gostilna pri Joži', from: 11, to: 20 },
    { n: 3, place: 'Marinča vas', venue: 'Gostišče na vasi', from: 21, to: 30 },
    { n: 4, place: 'Krka', venue: 'Pri starem mlinu', from: 31, to: 40 },
    { n: 5, place: 'Muljava', venue: 'Bar pri Lili', from: 41, to: 50 },
    { n: 6, place: 'Ivančna Gorica', venue: 'Rezidenca na Partizanski', from: 51, to: 60 },
    // razcep: obe vasi se odpreta po Graclu (after: 6) in se igrata v poljubnem vrstnem redu
    { n: 7, label: '7A', after: 6, place: 'Višnja Gora', venue: 'Zlati polž', from: 61, to: 70 },
    { n: 8, label: '7B', after: 6, place: 'Bič', venue: "Gostilna pr' Mimi", from: 71, to: 80 },
    // Polica nadaljuje pot proti Ljubljani: odpre se po Polžarju (after: 7)
    { n: 9, label: '8A', after: 7, place: 'Polica', venue: 'Pri studencu sv. Lucije', from: 81, to: 90 },
  ],
  // naslednja postaja, ki še nima miz (na zemljevidu piše Kmalu)
  soon: null,
  levels: [
    { n: 1, ch: 1, title: 'Prvi obisk', bots: [['Micka', 1]], goal: 150, coins: 25 },
    { n: 2, ch: 1, title: 'Kavica s Francijem', bots: [['Franci', 1]], goal: 150, coins: 30 },
    { n: 3, ch: 1, title: 'Babice na obisku', bots: [['Micka', 1], ['Pepca', 1]], goal: 150, coins: 35 },
    { n: 4, ch: 1, title: 'Upokojeni učitelj', bots: [['Učitelj Rudi', 2]], goal: 150, coins: 40 },
    { n: 5, ch: 1, title: 'Kvartopirca', bots: [['Rudi', 2], ['Stanka', 2]], goal: 150, coins: 45 },
    { n: 6, ch: 1, title: 'Nedeljska partija', bots: [['Stanka', 2], ['Tone', 2]], goal: 150, coins: 50 },
    { n: 7, ch: 1, title: 'Stari maček', bots: [['Maček Ivo', 3]], goal: 150, coins: 55 },
    { n: 8, ch: 1, title: 'Gostilniška mojstra', bots: [['Ivo', 3], ['Vida', 3]], goal: 150, coins: 60 },
    { n: 9, ch: 1, title: 'Polna miza', bots: [['Ivo', 3], ['Vida', 3], ['Tone', 2]], goal: 150, coins: 70 },
    { n: 10, ch: 1, title: 'Šef: Markec', bots: [['Markec', 4], ['Ivo', 3]], goal: 200, coins: 150, boss: 'šef', unlock: 'back_markec' },
    { n: 11, ch: 2, title: 'Prvi krog v Zagradcu', bots: [['Slavko', 2], ['Ančka', 2]], goal: 150, coins: 50 },
    { n: 12, ch: 2, title: 'Ribič s Krke', bots: [['Ribič Tine', 3]], goal: 150, coins: 55 },
    { n: 13, ch: 2, title: 'Kvartopirca ob reki', bots: [['Tine', 3], ['Slavko', 2]], goal: 150, coins: 60 },
    { n: 14, ch: 2, title: 'Gasilska veselica', bots: [['Gasilec Jure', 3], ['Ančka', 2]], goal: 150, coins: 65 },
    { n: 15, ch: 2, title: 'Stara garda', bots: [['Polde', 3], ['Minka', 3]], goal: 150, coins: 70 },
    { n: 16, ch: 2, title: 'Nedeljsko kosilo', bots: [['Polde', 3], ['Minka', 3], ['Jure', 3]], goal: 150, coins: 75 },
    { n: 17, ch: 2, title: 'Lisjak Lojze', bots: [['Lisjak Lojze', 4]], goal: 150, coins: 80 },
    { n: 18, ch: 2, title: 'Dvojni zalogaj', bots: [['Lojze', 4], ['Minka', 3]], goal: 150, coins: 85 },
    { n: 19, ch: 2, title: 'Polna gostilna', bots: [['Lojze', 4], ['Polde', 3], ['Tine', 3]], goal: 150, coins: 90 },
    { n: 20, ch: 2, title: 'Šefica: Joži', bots: [['Joži', 4], ['Lojze', 4]], goal: 200, coins: 200, boss: 'šefica', unlock: 'back_jozi' },
    { n: 21, ch: 3, title: 'Prvič v Marinči vasi', bots: [['Franca', 2], ['Jernej', 2]], goal: 150, coins: 60 },
    { n: 22, ch: 3, title: 'Sosed čez cesto', bots: [['Sosed Miha', 3]], goal: 150, coins: 65 },
    { n: 23, ch: 3, title: 'Vaška furmana', bots: [['Miha', 3], ['Jernej', 2]], goal: 150, coins: 70 },
    { n: 24, ch: 3, title: 'Po nedeljski maši', bots: [['Urša', 3]], goal: 150, coins: 75 },
    { n: 25, ch: 3, title: 'Trije za šankom', bots: [['Urša', 3], ['Franca', 2], ['Jernej', 2]], goal: 150, coins: 80 },
    { n: 26, ch: 3, title: 'Lovska družina', bots: [['Lovec Drago', 3]], goal: 150, coins: 85 },
    { n: 27, ch: 3, title: 'Vaški prvak', bots: [['Nace', 4]], goal: 150, coins: 90 },
    { n: 28, ch: 3, title: 'Večer na vasi', bots: [['Nace', 4], ['Drago', 3]], goal: 150, coins: 95 },
    { n: 29, ch: 3, title: 'Polno gostišče', bots: [['Drago', 3], ['Urša', 3], ['Miha', 3]], goal: 150, coins: 100 },
    { n: 30, ch: 3, title: 'Šefica: Darinka', bots: [['Darinka', 4], ['Nace', 4]], goal: 200, coins: 250, boss: 'šefica', unlock: ['back_darinka', 'frame_wood'] },
    { n: 31, ch: 4, title: 'Ob izviru', bots: [['Zofka', 3], ['Vencelj', 2]], goal: 150, coins: 70 },
    { n: 32, ch: 4, title: 'Žagar', bots: [['Žagar Stane', 3]], goal: 150, coins: 75 },
    { n: 33, ch: 4, title: 'Perica ob Krki', bots: [['Zofka', 4]], goal: 150, coins: 80 },
    { n: 34, ch: 4, title: 'Splavarja', bots: [['Stane', 3], ['Vencelj', 3]], goal: 150, coins: 85 },
    { n: 35, ch: 4, title: 'Čolnar', bots: [['Čolnar Bine', 4]], goal: 150, coins: 90 },
    { n: 36, ch: 4, title: 'Sejem pri mostu', bots: [['Bine', 4], ['Zofka', 3], ['Vencelj', 3]], goal: 150, coins: 95 },
    { n: 37, ch: 4, title: 'Jamar', bots: [['Jamar Vinko', 4]], goal: 150, coins: 100 },
    { n: 38, ch: 4, title: 'Stara mlinarja', bots: [['Vinko', 4], ['Stane', 3]], goal: 150, coins: 105 },
    { n: 39, ch: 4, title: 'Poln mlin', bots: [['Vinko', 4], ['Bine', 4], ['Zofka', 3]], goal: 150, coins: 110 },
    { n: 40, ch: 4, title: 'Šef: mlinar Florjan', bots: [['Florjan', 4], ['Vinko', 4]], goal: 200, coins: 300, boss: 'šef', unlock: ['back_krka', 'frame_wave'] },
    { n: 41, ch: 5, title: 'Prvič pri Lili', bots: [['Mojca', 4], ['Brane', 4]], goal: 150, coins: 80 },
    { n: 42, ch: 5, title: 'Čebelar', bots: [['Čebelar Lado', 5]], goal: 150, coins: 85 },
    { n: 43, ch: 5, title: 'Po vaji v gledališču', bots: [['Igralka Meta', 5], ['Brane', 4]], goal: 150, coins: 90 },
    { n: 44, ch: 5, title: 'Krjavelj', bots: [['Krjavelj', 5]], goal: 150, coins: 95 },
    { n: 45, ch: 5, title: 'Kavica pod kozolcem', bots: [['Mojca', 4], ['Lado', 5]], goal: 150, coins: 100 },
    { n: 46, ch: 5, title: 'Deseti brat', bots: [['Martinek', 5]], goal: 150, coins: 105 },
    { n: 47, ch: 5, title: 'Sobotni večer', bots: [['Meta', 5], ['Lado', 5], ['Brane', 5]], goal: 150, coins: 110 },
    { n: 48, ch: 5, title: 'Kvartopirca iz Jurčičeve', bots: [['Krjavelj', 5], ['Martinek', 5]], goal: 150, coins: 115 },
    { n: 49, ch: 5, title: 'Poln bar', bots: [['Martinek', 5], ['Meta', 5], ['Mojca', 5]], goal: 150, coins: 120 },
    { n: 50, ch: 5, title: 'Šef: Downey', bots: [['Downey', 5], ['Lili', 5]], goal: 200, coins: 350, boss: 'šef' },
    { n: 51, ch: 6, title: 'Prihod v Ivančno', bots: [['Tadej', 5], ['Nika', 4]], goal: 150, coins: 90 },
    { n: 52, ch: 6, title: 'Postaja ob progi', bots: [['Sprevodnik Boris', 5]], goal: 150, coins: 95 },
    { n: 53, ch: 6, title: 'Brat iz Stične', bots: [['Brat Anzelm', 5]], goal: 150, coins: 100 },
    { n: 54, ch: 6, title: 'Kava pri Glorii', bots: [['Gloria iz kafiča', 5], ['Nika', 5]], goal: 150, coins: 105 },
    { n: 55, ch: 6, title: 'Orodje in stroji', bots: [['Žan iz Tekavčiča', 5], ['Tadej', 5]], goal: 150, coins: 110 },
    { n: 56, ch: 6, title: 'Soseda iz bloka', bots: [['Soseda Ksenja', 5]], goal: 150, coins: 115 },
    { n: 57, ch: 6, title: 'Petek zvečer', bots: [['Boris', 5], ['Anzelm', 5], ['Gloria', 5]], goal: 150, coins: 120 },
    { n: 58, ch: 6, title: 'Stari znanci', bots: [['Downey', 5], ['Florjan', 5]], goal: 150, coins: 125 },
    { n: 59, ch: 6, title: 'Polna miza na Partizanski', bots: [['Žan', 5], ['Gloria', 5], ['Ksenja', 5]], goal: 150, coins: 130 },
    { n: 60, ch: 6, title: 'Šef: Gracl', bots: [['Gracl', 5], ['Downey', 5]], goal: 200, coins: 400, boss: 'šef' },
    { n: 61, ch: 7, title: 'Prihod v Višnjo Goro', bots: [['Furman Tone', 5], ['Perica Micka', 5]], goal: 150, coins: 100 },
    { n: 62, ch: 7, title: 'Pri mestnem vodnjaku', bots: [['Vodnjakar Lojz', 5]], goal: 150, coins: 105 },
    { n: 63, ch: 7, title: 'Mestna pisarna', bots: [['Pisar Jakob', 5], ['Tone', 5]], goal: 150, coins: 110 },
    { n: 64, ch: 7, title: 'Čebelarjev panj', bots: [['Čebelar Emil', 6]], goal: 150, coins: 115 },
    { n: 65, ch: 7, title: 'Kozlovska sodba', bots: [['Drnulja', 6], ['Slamorezec', 5]], goal: 150, coins: 120 },
    { n: 66, ch: 7, title: 'Na kopališču', bots: [['Kopalka Nuša', 6], ['Reševalec Bine', 5]], goal: 150, coins: 125 },
    { n: 67, ch: 7, title: 'Stari grad', bots: [['Grof Višnjegorski', 6]], goal: 150, coins: 130 },
    { n: 68, ch: 7, title: 'Straža pri mestnih vratih', bots: [['Stražar Jernej', 6], ['Jakob', 6]], goal: 150, coins: 135 },
    { n: 69, ch: 7, title: 'Poln mestni trg', bots: [['Drnulja', 6], ['Slamorezec', 6], ['Emil', 6]], goal: 150, coins: 140 },
    { n: 70, ch: 7, title: 'Šef: Polžar', bots: [['Polžar', 6], ['Grof', 6]], goal: 200, coins: 450, boss: 'šef', unlock: ['felt_polz', 'back_polz'] },
    { n: 71, ch: 8, title: 'Prihod na Bič', bots: [['Kolesar Miha', 5], ['Štefka', 5]], goal: 150, coins: 100 },
    { n: 72, ch: 8, title: 'Mimo pelje vlak', bots: [['Železničar Franc', 5]], goal: 150, coins: 105 },
    { n: 73, ch: 8, title: 'Gasilski dom', bots: [['Poveljnik Lojze', 5], ['Angelca', 5]], goal: 150, coins: 110 },
    { n: 74, ch: 8, title: 'Harmonika pod lipo', bots: [['Harmonikar Peter', 6]], goal: 150, coins: 115 },
    { n: 75, ch: 8, title: 'Pica po službi', bots: [['Picopek Marko', 6], ['Monter Rok', 5]], goal: 150, coins: 120 },
    { n: 76, ch: 8, title: 'Lovska koča', bots: [['Lovec Tine', 6], ['Gonjač Rudi', 5]], goal: 150, coins: 125 },
    { n: 77, ch: 8, title: 'Kovačija', bots: [['Kovač Drago', 6]], goal: 150, coins: 130 },
    { n: 78, ch: 8, title: 'Martinovanje', bots: [['Vinogradnik Polde', 6], ['Kletar Vinko', 6]], goal: 150, coins: 135 },
    { n: 79, ch: 8, title: 'Polna gostilna', bots: [['Peter', 6], ['Konjar Jani', 6], ['Folklornica Ana', 6]], goal: 150, coins: 140 },
    { n: 80, ch: 8, title: 'Šefica: Mimi', bots: [['Mimi', 6], ['Vinko', 6]], goal: 200, coins: 450, boss: 'šefica', unlock: ['felt_klet', 'back_bic'] },
    { n: 81, ch: 9, title: 'Prihod na Polico', bots: [['Terasar Lojze', 6], ['Žabar Tinče', 6]], goal: 150, coins: 110 },
    { n: 82, ch: 9, title: 'Stara šola', bots: [['Učitelj Henrik', 6]], goal: 150, coins: 115 },
    { n: 83, ch: 9, title: 'Žabja vas', bots: [['Tinče', 6], ['Mlinarica Rezka', 6]], goal: 150, coins: 120 },
    { n: 84, ch: 9, title: 'Pohodnik s Kuclja', bots: [['Pohodnik Aljaž', 6]], goal: 150, coins: 125 },
    { n: 85, ch: 9, title: 'Na terasah', bots: [['Lojze', 6], ['Sadjarka Marta', 6]], goal: 150, coins: 130 },
    { n: 86, ch: 9, title: 'Harmonikar iz Clevelanda', bots: [['Harmonikar Lojz', 6], ['Henrik', 6]], goal: 150, coins: 135 },
    { n: 87, ch: 9, title: 'Romarka iz Dol', bots: [['Romarka Lucija', 6]], goal: 150, coins: 140 },
    { n: 88, ch: 9, title: 'Večer na Hribu', bots: [['Lucija', 6], ['Aljaž', 6]], goal: 150, coins: 145 },
    { n: 89, ch: 9, title: 'Polna miza pri studencu', bots: [['Marta', 6], ['Rezka', 6], ['Lojz', 6]], goal: 150, coins: 150 },
    { n: 90, ch: 9, title: 'Šef: Jakob s Hriba', bots: [['Jakob s Hriba', 6], ['Lucija', 6]], goal: 200, coins: 500, boss: 'šef', unlock: ['felt_studenec', 'back_polica'] },
  ],
};
// težavnost raste čez kampanjo: 1. poglavje stopnji 1-2 (šef 3), 2. poglavje 2-3, 3. poglavje 3-4, 4. poglavje 4
const CH_LVL = { 1: [1, 2], 2: [2, 3], 3: [3, 4], 4: [4, 4], 5: [4, 5], 6: [4, 5], 7: [5, 6], 8: [5, 6], 9: [6, 6] };
// od 5. poglavja naprej igra tudi stopnja 5; nova poglavja (6, 7, ...) samodejno dobijo razpon zadnjega
for (const l of CAMPAIGN.levels) { const [lo, hi] = CH_LVL[Math.min(l.ch, 9)]; const top = l.boss ? Math.min(l.ch >= 7 ? 6 : l.ch >= 5 ? 5 : 4, hi + 1) : hi; l.bots = l.bots.map(([n, v]) => [n, Math.max(lo, Math.min(top, v))]); }
export const BOT_LEVELS = { 1: 'začetnik', 2: 'rekreativec', 3: 'gostilniški mojster', 4: 'profesionalec', 5: 'legenda', 6: 'velemojster' };
// vrstni red kampanje: prva miza vasi se odpre, ko pade šef vasi pred njo (after), ostale po vrsti
const chByN = (n) => CAMPAIGN.chapters.find((c) => c.n === n);
export const chLabel = (c) => (c ? c.label || String(c.n) : '');
export function campPrev(n) { const l = CAMPAIGN.levels[n - 1]; if (!l) return 0; const c = chByN(l.ch); if (n !== c.from) return n - 1; const pc = chByN(c.after !== undefined ? c.after : c.n - 1); return pc ? pc.to : 0; }
export const campOpen = (stars, n) => { const p = campPrev(n); return !p || ((stars || {})[p] || 0) > 0; };
// naslednja miza: najprej v želeni vasi (pref), sicer tam, kjer je igralec že začel, sicer prva odprta
export function campNext(stars, pref) { const a = CAMPAIGN.levels.filter((l) => !(((stars || {})[l.n] || 0) > 0) && campOpen(stars, l.n)); if (!a.length) return null;
  const ip = pref && a.find((l) => l.ch === pref); if (ip) return ip.n; const st = a.filter((l) => l.n !== chByN(l.ch).from); return (st.length ? st[st.length - 1] : a[0]).n; }
// rezultat nivoja: zmaga = 1 zvezdica, zmaga za 50+ = 2, za 100+ = 3
export function campaignResult(g) {
  if (!g.campaign || g.status !== 'finished' || g.abandoned || !g.finishedNaturally) return null;
  const me = g.players.find((p) => !p.bot && !p.left); if (!me) return null;
  const best = Math.max(...g.players.filter((p) => p.seat !== me.seat).map((p) => p.score));
  const won = g.winner === me.seat; const margin = me.score - best;
  return { seat: me.seat, won, margin, stars: won ? (margin >= 100 ? 3 : margin >= 50 ? 2 : 1) : 0, level: g.campaign };
}
// namig: veljavna kombinacija v roki ali karta, ki jo lahko dodaš
export function findHint(g, seat) {
  const p = g.players[seat]; if (!p) return null;
  const keep = g.turnsInRound < g.players.length ? 2 : 1;
  let L = findLay(p.hand, true, p.hand.length - keep); if (L && jokerLeft(p.hand, L.map((c) => c.id))) L = findLay(p.hand, false, p.hand.length - keep); if (L && !jokerLeft(p.hand, L.map((c) => c.id))) return { type: 'lay', ids: L.map((c) => c.id) };
  if (p.opened && p.hand.length - 1 >= keep) for (const id of p.hand) for (let mi = 0; mi < g.melds.length; mi++) { const o = addOptions(meldOf(g.melds[mi]), parse(id)); if (o && (o.swap !== undefined || !jokerLeft(p.hand, [id]))) return { type: 'add', ids: [id], meld: mi }; }
  return null;
}
const meldOf = (m) => ({ cards: m.cards.map((x) => ({ c: parse(x.c), by: x.by, as: x.as })) });
// najde veljavno kombinacijo (najprej trojko, nato jo razširi), največ maxTake kart
function findLay(hand, allowJ, maxTake) {
  if (maxTake < 3) return null;
  const h = hand.map(parse); const n = h.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) {
    const cs = [h[a], h[b], h[c]]; if (!allowJ && cs.some(isJ)) continue; if (!validate(cs)) continue;
    let cur = cs; for (const x of h) { if (cur.length >= maxTake) break; if (cur.includes(x) || (!allowJ && isJ(x))) continue; const t = [...cur, x]; if (validate(t)) cur = t; }
    return cur;
  }
  return null;
}
// koliko ji pomagajo ostale karte v roki (za izbiro, kaj zavreči)
function useful(id, hand) {
  if (isJ(id)) return 99; const c = parse(id); let u = 0;
  for (const o of hand) { if (o === id) continue; if (isJ(o)) { u += 0.5; continue; } const q = parse(o);
    if (q.r === c.r && q.s !== c.s) u += 2;
    else if (q.s === c.s) { const hi = (x) => (RV(x) === 1 ? 14 : RV(x)); const d = Math.abs(hi(q) - hi(c)); if (d === 1) u += 2; else if (d === 2) u += 1; } }
  return u;
}
function rngFrom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function seedOf(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/* ================= stanje igre ================= */
export function newGame(players, turnTime, goal) {
  return {
    round: 0, deck: [], discard: [], melds: [], rounds: [],
    players: players.map((p, i) => ({ id: p.user_id, name: p.name, seat: i, hand: [], opened: false, score: 0, ready: false, bot: !!p.is_bot, lvl: p.lvl || (p.is_bot ? 2 : undefined) })),
    turn: 0, phase: 'lobby', turnStarted: 0, paused: false, pausedAt: 0, turnTime, goal,
    turnsInRound: 0, starter: 0, drawnTop: null, log: [], status: 'playing', winner: null, roundEnd: null, roundStartedAt: 0,
  };
}
export function startRound(g, now) {
  if (!g.startedAt) g.startedAt = now;
  g.round++; g.deck = newDeck(g.seed ? rngFrom(g.seed + g.round) : Math.random); g.melds = []; g.roundEnd = null; g.turnsInRound = 0; g.drawnTop = null;
  g.players.forEach((p) => { p.hand = []; p.opened = false; p.ready = false; });
  for (let i = 0; i < 7; i++) g.players.forEach((p) => p.hand.push(g.deck.pop()));
  // prva karta na kupčku ne sme biti joker: dvojko vrnemo v kup (na naključno mesto, ne na vrh) in obrnemo drugo
  const rr = g.seed ? rngFrom(g.seed + g.round * 7 + 1) : Math.random;
  let top = g.deck.pop(); while (isJ(top)) { g.deck.splice(Math.floor(rr() * g.deck.length), 0, top); top = g.deck.pop(); }
  g.discard = [top];
  g.turn = g.starter; g.phase = 'draw'; g.turnStarted = now; g.paused = false; g.roundStartedAt = now; skipAway(g); g.turnOpened = g.players[g.turn].opened;
  g.log.push({ t: now, m: 'Runda ' + g.round + ' · začne ' + g.players[g.turn].name + '.' });
}
function reshuffleIfEmpty(g) {
  if (g.deck.length) return false;
  const top = g.discard.pop(); g.deck = g.discard; g.discard = top ? [top] : [];
  for (let i = g.deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g.deck[i], g.deck[j]] = [g.deck[j], g.deck[i]]; }
  g.log.push({ t: Date.now(), m: 'Kup je prazen. Odložene karte gredo nazaj v kup, premešane.' });
  return true;
}
export function cur(g) { return g.players[g.turn]; }
const err = (m) => { const e = new Error(m); e.user = true; throw e; };
// z dvojko (jokerjem) ne moreš zaključiti: zadnja karta v roki ne sme ostati samo joker
const JEND = 'Z dvojko ne moreš zaključiti. Obdrži karto, ki jo lahko vržeš.';
const jokerLeft = (hand, used) => { const rest = hand.filter((x) => !used.includes(x)); return rest.length === 1 && isJ(rest[0]); };
// zamenjava dvojke: v roki same dvojke, ali dvojka in ena karta, ko dvojke ne moreš dodati na mizo; enkrat na potezo dvojka gre v kup (kup se premeša), vlečeš novo karto
export function canJSwap(g, seat) {
  const p = g.players[seat]; if (!p || g.status !== 'playing' || g.phase !== 'play' || g.turn !== seat || g.paused) return false;
  if (g.jSwapKey === g.round + ':' + g.turnsInRound) return false;
  const jk = p.hand.filter(isJ), nat = p.hand.filter((c) => !isJ(c));
  if (!jk.length || nat.length > 1 || !(g.deck.length + Math.max(0, g.discard.length - 1))) return false;
  if (!nat.length) return true;
  // dvojka in ena karta: zamenjava samo, če dvojke ne more dodati na mizo (ni odprt, prvi krog ali ni prostora)
  const keep = g.turnsInRound < g.players.length ? 2 : 1;
  const canPlace = p.opened && p.hand.length - 1 >= keep && g.melds.some((m) => { const o = addOptions(meldOf(m), parse(jk[0])); return o && o.swap === undefined; });
  return !canPlace;
}

// zapis potez za analizo igranja: stanje pred potezo (roka, kupček) in kaj je igralec naredil; shrani se samo uspela poteza
function recSnap(g, seat, a) {
  const p = g.players[seat]; if (!p || g.status !== 'playing' || a.type === 'ready') return null;
  const e = { r: g.round, n: g.turnsInRound, s: seat, t: a.type, h: [...p.hand], d: g.discard[g.discard.length - 1] || null, dc: g.discard.length, k: g.deck.length, o: g.players.map((x) => x.hand.length) };
  if (a.from) e.f = a.from; if (a.id) e.c = [a.id]; if (Array.isArray(a.ids)) e.c = [...a.ids]; if (a.pick) e.p = a.pick; if (a.side) e.sd = a.side;
  if (a.type === 'add' && g.melds[a.meld]) { e.m = a.meld; e.mc = g.melds[a.meld].cards.map((x) => x.c); }
  if (a.type === 'draw' && a.from === 'all') e.all = [...g.discard];
  return e;
}
export function act(g, seat, a, now) {
  const e = recSnap(g, seat, a); const out = act0(g, seat, a, now);
  if (e) { const got = g.players[seat].hand.filter((c) => !e.h.includes(c)); if (got.length) e.g = got; g.rec = g.rec || []; if (g.rec.length < 2500) g.rec.push(e); }
  return out;
}
function act0(g, seat, a, now) {
  if (g.status !== 'playing') err('Igra je že končana.');
  if (a.type === 'ready') return ready(g, seat, now);
  if (g.phase === 'roundEnd') err('Runda je končana, klikni Ready za naslednjo.');
  if (g.paused) err('Igra je na pavzi.');
  if (seat !== g.turn) err('Še nisi na vrsti.');
  const p = cur(g); p.idle = 0;
  const hand = (id) => { const c = p.hand.find((x) => x === id); if (!c) err('Te karte nimaš v roki.'); return parse(c); };
  const remove = (id) => { p.hand.splice(p.hand.indexOf(id), 1); };
  switch (a.type) {
    case 'draw': {
      if (g.phase !== 'draw') err('Vlečeš lahko samo enkrat na potezo.');
      if (a.from === 'deck') { reshuffleIfEmpty(g); const c = g.deck.pop(); if (!c) err('Kup je prazen.'); p.hand.push(c); g.log.push({ t: now, m: p.name + ' vleče s kupa.' }); }
      else if (a.from === 'top') { const c = g.discard.pop(); if (!c) err('Na odloženih ni nobene karte.'); p.hand.push(c); g.drawnTop = c; g.took = g.took || {}; g.took[seat] = [...(g.took[seat] || []), c].slice(-6); g.tookAll = g.tookAll || {}; g.tookAll[seat] = [...(g.tookAll[seat] || []), c].slice(-30); g.log.push({ t: now, m: p.name + ' vzame ' + c + ' z odloženih.' }); }
      else if (a.from === 'all') { if (!g.discard.length) err('Na odloženih ni nobene karte.'); const n = g.discard.length; g.tookAll = g.tookAll || {}; g.tookAll[seat] = [...(g.tookAll[seat] || []), ...g.discard].slice(-30); p.hand.push(...g.discard); g.discard = []; g.log.push({ t: now, m: p.name + ' pobere cel kupček (' + n + ').' }); }
      else err('Neznan vir.');
      g.phase = 'play'; return;
    }
    case 'lay': {
      if (g.phase !== 'play') err('Najprej vleci karto.');
      const ids = a.ids || []; if (new Set(ids).size !== ids.length) err('Ista karta je izbrana dvakrat.');
      const cs = ids.map(hand); const ops = layOptions(cs); if (!ops.length) err('Te karte ne gredo skupaj.');
      const op = (a.pick && ops.find((o) => o.key === a.pick)) || ops.find((o) => o.def) || ops[0]; const v = op.v;
      const keep = g.turnsInRound < g.players.length ? 2 : 1;
      if (p.hand.length - cs.length < keep) err(keep === 2 ? 'V prvem krogu še ne moreš ven, obdrži vsaj 2 karti.' : 'Eno karto obdrži, da jo na koncu vržeš.');
      if (jokerLeft(p.hand, ids)) err(JEND);
      g.melds.push({ owner: seat, cards: op.arr.map((x) => ({ c: x.c.id, by: seat, as: x.as })) });
      ids.forEach(remove); p.opened = true; ev(p, 'lay'); if (v.type === 'run' && cs.length >= 5) ev(p, 'run5'); if (v.mode === 'set' && cs.length === 4) ev(p, 'set4'); g.log.push({ t: now, m: p.name + ' položi ' + v.label.charAt(0).toLowerCase() + v.label.slice(1) + '.' }); return;
    }
    case 'add': {
      if (g.phase !== 'play') err('Najprej vleci karto.');
      if (!p.opened) err('Najprej se odpri: položi svojo kombinacijo.');
      const m = g.melds[a.meld]; if (!m) err('Te kombinacije ni več na mizi.');
      if (Array.isArray(a.ids) && a.ids.length > 1) {
        if (new Set(a.ids).size !== a.ids.length) err('Ista karta je izbrana dvakrat.');
        const cs = a.ids.map(hand);
        const plan = addPlan({ cards: m.cards.map((x) => ({ c: parse(x.c), by: x.by, as: x.as })) }, cs); if (!plan) err('Te karte ne pašejo sem.');
        const keepM = g.turnsInRound < g.players.length ? 2 : 1;
        if (p.hand.length - cs.length < keepM) err(keepM === 2 ? 'V prvem krogu še ne moreš ven, obdrži vsaj 2 karti.' : 'Eno karto obdrži, da jo na koncu vržeš.');
        if (jokerLeft(p.hand, a.ids)) err(JEND);
        m.cards = plan.map((x) => { const o = m.cards.find((y) => y.c === x.c.id); return { c: x.c.id, by: o ? o.by : seat, as: x.as }; });
        a.ids.forEach(remove); if (m.owner !== seat) cs.forEach(() => ev(p, 'add'));
        const vv = meldKind({ cards: m.cards.map((x) => ({ c: parse(x.c), as: x.as })) }); if (vv && vv.mode === 'set' && m.cards.length === 4) ev(p, 'set4');
        g.log.push({ t: now, m: p.name + ' doda ' + a.ids.join(', ') + ' na mizo.' }); return;
      }
      const card = hand(a.id || (a.ids && a.ids[0]));
      const mm = { cards: m.cards.map((x) => ({ c: parse(x.c), by: x.by, as: x.as })) };
      const opt = addOptions(mm, card); if (!opt) err('Ta karta ne paše sem.');
      if (opt.swap !== undefined) {
        const old = m.cards[opt.swap]; const joker = old.c;
        m.cards[opt.swap] = { c: card.id, by: old.by, as: null }; remove(card.id); p.hand.push(joker); ev(p, 'swap');
        g.log.push({ t: now, m: p.name + ' zamenja jokerja za ' + card.id + '.' }); return;
      }
      const keepA = g.turnsInRound < g.players.length ? 2 : 1;
      if (p.hand.length - 1 < keepA) err(keepA === 2 ? 'V prvem krogu še ne moreš ven, obdrži vsaj 2 karti.' : 'Eno karto obdrži, da jo na koncu vržeš.');
      if (jokerLeft(p.hand, [card.id])) err(JEND);
      const arr = a.side === 'lo' && opt.lo ? opt.lo.arr : a.side === 'hi' && opt.hi ? opt.hi.arr : opt.auto;
      m.cards = arr.map((x) => { const o = m.cards.find((y) => y.c === x.c.id); return { c: x.c.id, by: o ? o.by : seat, as: x.as }; });
      remove(card.id); if (m.owner !== seat) ev(p, 'add'); if (opt.test && opt.test.mode === 'set' && m.cards.length === 4) ev(p, 'set4'); g.log.push({ t: now, m: p.name + ' doda ' + card.id + ' na mizo.' }); return;
    }
    case 'discard': {
      if (g.phase !== 'play') err('Najprej vleci karto.');
      const card = hand(a.id);
      const onlyJokers = p.hand.every((c) => isJ(c));
      if (isJ(card) && !onlyJokers) err('Jokerja (dvojke) ne smeš vreči.');
      if (p.hand.length === 1 && g.turnsInRound < g.players.length) err('V prvem krogu še ne moreš ven.');
      if (isJ(card) && p.hand.length === 1) err(JEND);
      remove(card.id); g.discard.push(card.id); g.dis = g.dis || {}; g.dis[seat] = [...(g.dis[seat] || []), card.id].slice(-8); g.log.push({ t: now, m: p.name + ' vrže karto.' });
      if (!p.hand.length) return endRound(g, seat, now);
      return nextTurn(g, now);
    }
    case 'swapJ': {
      if (!canJSwap(g, seat)) err('Dvojko lahko zamenjaš, ko imaš v roki samo dvojke ali dvojko in še eno karto, enkrat na potezo.');
      const id = a.id && isJ(a.id) && p.hand.includes(a.id) ? a.id : p.hand.find(isJ);
      remove(id); reshuffleIfEmpty(g); g.deck.push(id);
      for (let i = g.deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g.deck[i], g.deck[j]] = [g.deck[j], g.deck[i]]; }
      const c = g.deck.pop(); p.hand.push(c); g.jSwapKey = g.round + ':' + g.turnsInRound; g.jSwapped = (g.jSwapped || 0) + 1;
      g.log.push({ t: now, m: p.name + ' zamenja dvojko in premeša kup.' }); return;
    }
    default: err('Neznana akcija.');
  }
}
function nextTurn(g, now) {
  g.turnsInRound++; g.turn = (g.turn + 1) % g.players.length; g.phase = 'draw'; g.turnStarted = now; g.drawnTop = null;
  skipAway(g); g.turnOpened = g.players[g.turn].opened;
}
/* igralec, ki se po shranjeni igri še ni vrnil (away): njegove poteze se preskočijo, karte ostanejo nedotaknjene */
function skipAway(g) {
  if (!g.players.some((p) => !p.away)) return;
  for (let k = 0; k < g.players.length && g.players[g.turn].away; k++) { g.turnsInRound++; g.turn = (g.turn + 1) % g.players.length; }
}
export function resumeSaved(g, presentIds, now) {
  g.players.forEach((p) => { if (!p.bot && !p.left) p.away = !presentIds.includes(p.id); });
  if (g.paused && g.pausedAt) g.pausedMs = (g.pausedMs || 0) + Math.max(0, now - g.pausedAt);
  g.paused = false; g.turnStarted = now; delete g.saved;
  if (g.phase !== 'roundEnd' && g.players[g.turn].away) { g.phase = 'draw'; g.drawnTop = null; skipAway(g); g.turnStarted = now; g.turnOpened = g.players[g.turn].opened; }
  if (g.phase === 'roundEnd') { g.players.forEach((p) => { if (p.away) p.ready = true; }); if (g.players.every((p) => p.ready)) startRound(g, now); }
  const away = g.players.filter((p) => p.away).map((p) => p.name);
  g.log.push({ t: now, m: 'Gremo naprej!' + (away.length ? ' Manjka še: ' + away.join(', ') + '.' : '') });
}
export function autoMove(g, now) {
  const p = cur(g); if (!p.bot) p.idle = (p.idle || 0) + 1;
  if (g.phase === 'draw') { reshuffleIfEmpty(g); const c = g.deck.pop(); if (c) p.hand.push(c); g.phase = 'play'; }
  const nonJ = p.hand.filter((c) => !isJ(c));
  const pool = nonJ.length ? nonJ : p.hand;
  const cantFinish = p.hand.length === 1 && g.turnsInRound < g.players.length;
  const d = pool[Math.floor(Math.random() * pool.length)];
  if (cantFinish || (p.hand.length === 1 && isJ(d))) { g.log.push({ t: now, m: 'Čas je potekel: ' + p.name + ' preskoči potezo.' }); return nextTurn(g, now); }
  p.hand.splice(p.hand.indexOf(d), 1); g.discard.push(d);
  g.log.push({ t: now, m: 'Čas je potekel: ' + p.name + ' avtomatsko vrže karto.' });
  if (!p.hand.length) return endRound(g, g.turn, now);
  nextTurn(g, now);
}
export function checkTimeout(g, now) {
  if (g.status !== 'playing' || g.phase === 'roundEnd' || g.phase === 'lobby' || g.paused) return false;
  if (now - g.turnStarted >= g.turnTime * 1000) { autoMove(g, now); checkAbandon(g, now); return true; }
  return false;
}
/* igralec, ki 3 poteze zapored ne odigra, velja za odsotnega; ko ni več nobenega prisotnega človeka, se igra konča (ne šteje v lestvico) */
export function checkAbandon(g, now) {
  if (g.status !== 'playing') return false;
  const humans = g.players.filter((p) => !p.bot && !p.left && !p.away);
  if (humans.length && humans.some((p) => (p.idle || 0) < 3)) return false;
  g.status = 'finished'; g.abandoned = true; g.log.push({ t: now, m: 'Konec igre, ker nihče več ne igra.' });
  return true;
}
/* igralec zapusti igro: namesto njega igra bot; če ne ostane noben človek, se igra konča */
export function quit(g, seat, now) {
  const p = g.players[seat]; if (!p || p.left) return;
  p.left = true; p.bot = true; p.ready = true; p.name = p.name + ' (avtomatsko)';
  g.log.push({ t: now, m: p.name.replace(' (avtomatsko)', '') + ' zapusti igro, naprej igra računalnik.' });
  if (g.phase === 'roundEnd' && g.players.every((x) => x.ready)) startRound(g, now);
  checkAbandon(g, now);
}
function endRound(g, winnerSeat, now) {
  const wp = g.players[winnerSeat]; ev(wp, 'out'); if (g.turnOpened === false && g.turn === winnerSeat) ev(wp, 'handOut');
  const rows = g.players.map((p) => {
    const tc = g.melds.flatMap((m) => m.cards).filter((x) => x.by === p.seat);
    const table = tc.reduce((a, x) => a + tableVal({ c: parse(x.c), as: x.as }), 0);
    const hand = p.hand.reduce((a, c) => a + val(parse(c)), 0);
    // po kombinacijah: svoje kombinacije (samo karte tega igralca) in karte, dodane drugim
    const melds = g.melds.filter((m) => m.owner === p.seat).map((m) => { const v = meldKind({ cards: m.cards.map((x) => ({ c: parse(x.c), as: x.as })) }); return { t: v ? v.label : 'Kombinacija', cards: m.cards.filter((x) => x.by === p.seat).map((x) => ({ c: x.c, as: x.as })) }; }).filter((x) => x.cards.length);
    const give = g.melds.filter((m) => m.owner !== p.seat).map((m) => ({ to: m.owner, cards: m.cards.filter((x) => x.by === p.seat).map((x) => ({ c: x.c, as: x.as })) })).filter((x) => x.cards.length);
    return { seat: p.seat, table, hand, sum: table - hand, tableCards: tc.map((x) => x.c), handCards: [...p.hand], melds, give };
  });
  rows.forEach((r) => { g.players[r.seat].score += r.sum; });
  g.rounds.push(rows.map((r) => r.sum));
  g.roundEnd = { round: g.round, winner: winnerSeat, rows, at: now }; g.outs = [...(g.outs || []), winnerSeat];
  g.phase = 'roundEnd'; g.starter = winnerSeat; g.players.forEach((p) => (p.ready = !!p.bot || !!p.away));
  g.log.push({ t: now, m: g.players[winnerSeat].name + ' gre ven. Konec runde ' + g.round + '.' });
  const over = g.players.filter((p) => p.score >= g.goal);
  if (over.length) { const w = over.sort((a, b) => b.score - a.score)[0]; g.status = 'finished'; g.endedAt = now; g.winner = w.seat; g.finishedNaturally = true; g.log.push({ t: now, m: w.name + ' zmaga igro s ' + w.score + ' točkami!' }); }
  else if (g.maxRounds && g.rounds.length >= g.maxRounds) { const w = [...g.players].sort((a, b) => b.score - a.score)[0]; g.status = 'finished'; g.endedAt = now; g.winner = w.seat; g.log.push({ t: now, m: 'Dnevni izziv je končan. Največ točk ima ' + w.name + ' (' + w.score + ').' }); }
}
function ready(g, seat, now) {
  if (g.phase !== 'roundEnd') err('Runda še teče.');
  g.players[seat].ready = true;
  if (g.players.every((p) => p.ready)) startRound(g, now);
}

/* čas igranja v ms: od začetka igre, brez pavz in shranjevanja */
export function playMs(g, now) {
  const start = g.startedAt || (g.log && g.log[0] && g.log[0].t) || g.roundStartedAt || now;
  const end = g.endedAt || (g.paused && g.pausedAt ? g.pausedAt : now);
  return Math.max(0, end - start - (g.pausedMs || 0));
}
/* pogled za enega igralca (brez tujih kart) */
export function view(g, seat, now) {
  const me = g.players.find((p) => p.seat === seat);
  return {
    round: g.round, phase: g.phase, status: g.status, winner: g.winner, turn: g.turn, turnStarted: g.turnStarted, turnTime: g.turnTime, goal: g.goal,
    stake: g.stake || 0, pot: g.pot || 0, stakes: g.stakes || null, potWin: g.potWin || null, potBack: g.potBack || null,
    paused: g.paused, now, deckCount: g.deck.length, discard: g.discard.slice(-1), disUnder: g.discard.length > 1 ? g.discard[g.discard.length - 2] : null, discardCount: g.discard.length, drawnTop: g.drawnTop,
    melds: g.melds, rounds: g.rounds, roundEnd: g.roundEnd, roundStartedAt: g.roundStartedAt, log: g.log.slice(-12),
    turnsInRound: g.turnsInRound, playersCount: g.players.length,
    players: g.players.map((p) => ({ seat: p.seat, id: p.id, name: p.name, handCount: p.hand.length, opened: p.opened, score: p.score, ready: p.ready, bot: !!p.bot, lvl: p.bot ? p.lvl || 2 : null, left: !!p.left, away: !!p.away, idle: p.idle || 0, frame: p.frame || null, fx: p.fx || null, snd: p.snd || null, back: p.back || null })),
    playMs: playMs(g, now), playRun: g.status === 'playing' && !g.paused && !g.endedAt,
    abandoned: !!g.abandoned, daily: g.daily || null, campaign: g.campaign || null, noTimer: !!g.noTimer, hint: g.hint || null,
    me: me ? { seat: me.seat, hand: me.hand, opened: me.opened, canJSwap: canJSwap(g, me.seat), ev: me.ev || {}, coins: evCoins(me), award: (g.awards && g.awards[me.seat]) || null } : null,
  };
}

/* ===== bot: stopnje 1 (začetnik) do 4 (profesionalec); odigra eno potezo, če je minilo vsaj 1,2 s =====
   1: skoraj naključno · 2: vzame odloženo, ki mu paše, dodaja na mizo, zamenja jokerja
   3: + pobere cel kupček, ko mu to da kombinacije; ne vrže kart, ki jih pobiraš ti ali pašejo na mizo; jokerje hrani za konec
   4: + šteje videne karte (miza, odložene, tvoji meti) in vrže karte, ki tebi ne koristijo, sam pa hrani tiste, ki imajo še možnosti */
// koliko kart lahko položi iz te roke (zaporedno iskanje kombinacij)
function layCount(ids, allowJ, keep) { let h = [...ids], n = 0; for (let k = 0; k < 6; k++) { const L = findLay(h, allowJ, h.length - keep); if (!L) break; n += L.length; const used = L.map((c) => c.id); h = h.filter((x) => !used.includes(x)); } return n; }
// partnerji karte: ista vrednost druge barve, ista barva +-1 in +-2
function partners(id) { const c = parse(id); if (isJ(id)) return []; const out = []; for (const s of SUITS) if (s !== c.s) out.push(c.r + s); const v = RVH(c); for (const d of [-2, -1, 1, 2]) { const x = v + d; if (x < 3 || x > 14) continue; out.push(RANKS[(x === 14 ? 1 : x) - 1] + c.s); } return out; }
// časi bota v ms [od, do]: premislek pred vlečenjem, ogled kart po vlečenju, vsaka naslednja poteza
export const BOT_T = { draw: [2200, 3800], look: [1000, 1800], move: [1100, 1900] };
export function botStep(g, now) {
  if (g.status !== 'playing' || g.phase === 'roundEnd' || g.paused) return false;
  const p = cur(g); if (!p.bot) return false;
  // bot razmišlja kot človek: najprej premisli, potem vleče, vsako kombinacijo položi posebej, na koncu vrže
  const key = g.round + ':' + g.turnsInRound;
  if (g.botKey !== key) { g.botKey = key; g.botNext = g.turnStarted + BOT_T.draw[0] + Math.random() * (BOT_T.draw[1] - BOT_T.draw[0]); }
  if (now < g.botNext) return false;
  const wait = (t) => { g.botNext = now + t[0] + Math.random() * (t[1] - t[0]); return true; };
  const lvl = p.lvl || 2; const seat = g.turn;
  const keep = () => (g.turnsInRound < g.players.length ? 2 : 1);
  const fitsTable = (id) => !isJ(id) && g.melds.some((m) => { const o = addOptions(meldOf(m), parse(id)); return o && o.swap === undefined; });
  const humans = g.players.filter((x) => x.seat !== seat && !x.bot);
  const took = humans.flatMap((x) => (g.took || {})[x.seat] || []).map(parse);
  const helpsHuman = (id) => { const c = parse(id); return took.some((t) => t.r === c.r || (t.s === c.s && Math.abs(RVH(t) - RVH(c)) <= 2)); };
  // stopnja 5 (legenda): pomni vse karte, ki so jih nasprotniki javno pobrali z odloženih in jih še niso odigrali
  const others = g.players.filter((x) => x.seat !== seat && !x.left);
  const gone = lvl >= 5 ? new Set([...g.melds.flatMap((m) => m.cards.map((x) => x.c)), ...g.discard]) : null;
  const held = lvl >= 5 ? others.flatMap((x) => (g.tookAll || {})[x.seat] || []).filter((c) => !gone.has(c) && !isJ(c)).map(parse) : [];
  // stopnja 6 (velemojster): bere nevarnost. Ko ima kdo 3 karte ali manj, neha čakati in se znebi točk v roki
  const danger6 = lvl >= 6 && others.some((x) => x.hand.length <= 3);
  const feeds = (id) => { const c = parse(id); return held.some((t) => t.r === c.r || (t.s === c.s && Math.abs(RVH(t) - RVH(c)) <= 2)); };
  try {
    if (g.phase === 'draw') {
      const top = g.discard[g.discard.length - 1]; let from = 'deck';
      if (lvl >= 2 && top && !isJ(top)) { const L = findLay([...p.hand, top], lvl < 3, p.hand.length + 1 - keep()); if (L && L.some((c) => c.id === top)) from = 'top'; }
      if (lvl >= 3 && from === 'deck' && top && !isJ(top) && p.opened && fitsTable(top)) from = 'top';
      // stopnja 6: vrhnjo karto vzame tudi, ko mu z dvema kartama iz roke sestavi kombinacijo, čeprav je še ne more položiti
      if (lvl >= 6 && from === 'deck' && top && !isJ(top)) { const t = parse(top), nat = p.hand.filter((c) => !isJ(c)).map(parse); for (let a = 0; a < nat.length && from === 'deck'; a++) for (let b = a + 1; b < nat.length; b++) if (validate([nat[a], nat[b], t])) { from = 'top'; break; } }
      // cel kupček: samo če iz njega položi vsaj 3 karte več, kot bi jih sicer, in mu ne ostane preveč kart v roki
      if (lvl >= 3 && g.discard.length >= 2) {
        const aj = lvl < 3; const base = layCount(p.hand, aj, keep()); const all = layCount([...p.hand, ...g.discard], aj, keep());
        const gain = all - base, stuck = g.discard.length - gain; const danger = g.players.some((x) => x.seat !== seat && !x.left && x.hand.length <= 2);
        if (gain >= 3 && stuck <= 2 && !(danger && stuck > 1)) from = 'all';
      }
      if (from === 'deck' && !g.deck.length && g.discard.length <= 1 && top) from = 'top';
      act(g, seat, { type: 'draw', from }, now);
      return wait(BOT_T.look);
    }
    if (lvl >= 2 && canJSwap(g, seat)) { act(g, seat, { type: 'swapJ' }, now); return wait(BOT_T.move); }
    for (let guard = 0; guard < 1; guard++) {
      let did = false;
      // 1) zamenjaj jokerja na mizi (od stopnje 2 naprej): joker gre v roko in pomaga pri polaganju
      if (p.opened && lvl >= 2) { for (const id of p.hand.filter((c) => !isJ(c))) { for (let mi = 0; mi < g.melds.length && !did; mi++) { const o = addOptions(meldOf(g.melds[mi]), parse(id)); if (o && o.swap !== undefined) { try { act(g, seat, { type: 'add', meld: mi, id }, now); did = true; } catch (_e) { /* ni šlo */ } } } if (did) break; } }
      if (did) return wait(BOT_T.move);
      // stopnja 5: dokler ni odprt in ni nevarnosti, kombinacije drži v roki in gre ven v eni potezi
      if (lvl >= 5 && !p.opened) {
        const canOut = g.turnsInRound >= g.players.length && p.hand.length - layCount(p.hand, true, keep()) <= 1;
        const danger = others.some((x) => x.opened || x.hand.length <= 5) || g.turnsInRound >= g.players.length * 5;
        const near = p.hand.length - layCount(p.hand, true, keep()) <= 3;
        if (!canOut && !danger && near) break;
      }
      // 2) položi kombinacije (od stopnje 3 jokerje varčuje za konec)
      let L = findLay(p.hand, lvl < 3 || danger6, p.hand.length - keep());
      if (!L && lvl >= 3 && p.hand.length <= 5) L = findLay(p.hand, true, p.hand.length - keep());
      if (L && jokerLeft(p.hand, L.map((c) => c.id))) L = findLay(p.hand, false, p.hand.length - keep());
      if (L && !jokerLeft(p.hand, L.map((c) => c.id))) { act(g, seat, { type: 'lay', ids: L.map((c) => c.id) }, now); return wait(BOT_T.move); }
      if (!p.opened) break;
      // 3) dodaj karte k obstoječim kombinacijam
      if (p.hand.length - 1 >= keep()) { const order = [...p.hand].sort((a, b) => (isJ(a) ? 1 : 0) - (isJ(b) ? 1 : 0));
        for (const id of order) { if (isJ(id) && lvl >= 3 && p.hand.length > 3 && !danger6) continue; for (let mi = 0; mi < g.melds.length && !did; mi++) { const o = addOptions(meldOf(g.melds[mi]), parse(id)); if (o && o.swap === undefined) { try { act(g, seat, { type: 'add', meld: mi, id }, now); did = true; } catch (_e) { /* ni šlo */ } } } if (did) break; } }
      if (did) return wait(BOT_T.move);
    }
    const cantFinish = p.hand.length === 1 && (g.turnsInRound < g.players.length || isJ(p.hand[0]));
    if (cantFinish) { g.log.push({ t: now, m: p.name + ' preskoči potezo.' }); nextTurn(g, now); return true; }
    // 4) zavrzi
    const nonJ = p.hand.filter((c) => !isJ(c)); let pool = nonJ.length ? nonJ : [...p.hand];
    let pick;
    if (lvl <= 1) pick = pool[Math.floor(Math.random() * pool.length)];
    else if (lvl <= 3) {
      if (lvl >= 3) { const safe = pool.filter((id) => !fitsTable(id) && !helpsHuman(id)); if (safe.length) pool = safe; }
      pick = [...pool].sort((a, b) => useful(a, p.hand) - useful(b, p.hand) || val(parse(b)) - val(parse(a)))[0];
    } else {
      // profesionalec: videne karte (miza, odložene, lastna roka) niso več na voljo; tvoji meti povedo, česa ne zbiraš
      const seen = new Set([...g.melds.flatMap((m) => m.cards.map((x) => x.c)), ...g.discard, ...p.hand]);
      const hDis = humans.flatMap((x) => (g.dis || {})[x.seat] || []).map(parse);
      const score = (id) => { const ps = partners(id); const inHand = ps.filter((x) => p.hand.includes(x)).length; const live = ps.filter((x) => !seen.has(x)).length;
        const c = parse(id); const coldForHuman = hDis.some((t) => t.r === c.r || (t.s === c.s && Math.abs(RVH(t) - RVH(c)) <= 1));
        return inHand * 3 + live * .35 + (fitsTable(id) ? (danger6 ? 12 : 6) : 0) + (helpsHuman(id) ? 5 : 0) + (lvl >= 5 && feeds(id) ? 7 : 0) - (coldForHuman ? 2 : 0) - val(c) * (danger6 ? .9 : .25); };
      pick = [...pool].sort((a, b) => score(a) - score(b))[0];
    }
    act(g, seat, { type: 'discard', id: pick }, now);
  } catch (e) { g.log.push({ t: now, m: p.name + ' odigra samodejno.' }); autoMove(g, now); }
  return true;
}

/* ================= krog stav pred igro (poker: check, call, raise, fold) ================= */
export const BET_MS = 15000, BET_STEPS = [25, 50, 100], BET_MAX = 500, BET_RAISES = 3;
export function betNew(ps, base, now) {
  const b = { v: 1, base, top: base, order: ps.map((p) => p.id), names: {}, cur: {}, left: {}, fold: {}, allin: {}, raises: {}, bub: {}, log: [], need: [], turn: null, dl: 0, done: false, at: now, ts: now, last: null };
  ps.forEach((p) => { b.names[p.id] = p.name; b.cur[p.id] = base; b.left[p.id] = Math.max(0, Math.floor(p.coins || 0)); b.raises[p.id] = 0; });
  b.need = [...b.order]; b.turn = b.order[0]; b.dl = now + BET_MS;
  b.log.push({ m: 'Vsi so dali osnovo ' + base + '. Začne ' + b.names[b.turn] + '.' });
  return b;
}
const betCap = (b, id) => Math.min(BET_MAX, b.cur[id] + b.left[id]);
export function betOpts(b, id) {
  const c = b.cur[id], toCall = b.top - c, cp = betCap(b, id);
  return { check: toCall === 0, toCall, call: toCall > 0 ? Math.min(b.top, cp) : 0, allin: toCall > 0 && cp < b.top, fold: toCall > 0, raise: b.raises[id] < BET_RAISES ? BET_STEPS.map((x) => b.top + x).filter((v) => v <= cp) : [] };
}
export function betAct(b, id, type, to, now, late) {
  if (b.done) throw new Error('Krog stav je že končan.');
  if (b.turn !== id) throw new Error('Nisi na vrsti.');
  const o = betOpts(b, id), nm = b.names[id], from = b.cur[id];
  if (type === 'check') { if (!o.check) throw new Error('Za check moraš najprej ujeti ' + b.top + '.'); b.bub[id] = { t: 'Check', c: '' }; b.log.push({ m: nm + ' check.' }); }
  else if (type === 'call') { if (!o.call) throw new Error('Nihče ni dvignil, daj check.'); b.cur[id] = o.call;
    if (o.allin) { b.allin[id] = 1; b.bub[id] = { t: 'All-in ' + o.call, c: 'call' }; b.log.push({ m: nm + ' gre all-in z ' + o.call + '.' }); } else { b.bub[id] = { t: 'Call ' + o.call, c: 'call' }; b.log.push({ m: nm + ' call ' + o.call + '.' }); } }
  else if (type === 'raise') { to = Math.floor(+to); if (!o.raise.includes(to)) throw new Error('Tega dviga ni mogoče narediti.'); b.cur[id] = to; b.top = to; b.raises[id]++; b.bub[id] = { t: 'Raise ' + to, c: 'raise' }; b.log.push({ m: nm + ' raise na ' + to + '.' });
    b.need = b.order.filter((x) => x !== id && !b.fold[x] && !b.allin[x]); }
  else if (type === 'fold') { if (!o.fold) throw new Error('Nihče ni dvignil, daj check.'); b.fold[id] = 1; b.bub[id] = { t: 'Fold · ' + from, c: 'fold' }; b.log.push({ m: nm + ' fold, igra za ' + from + '.' }); }
  else throw new Error('Neznana poteza.');
  if (late) { const L = b.log[b.log.length - 1]; L.m = L.m.replace(/\.$/, '') + ' (čas je potekel).'; }
  const delta = b.cur[id] - from; b.left[id] -= delta;
  b.need = b.need.filter((x) => x !== id); b.v++; b.ts = now; b.last = { id, type, at: now };
  b.need = b.need.filter((x) => !b.fold[x] && !b.allin[x]);
  if (!b.need.length) { b.done = true; b.turn = null; b.dl = 0; b.log.push({ m: 'Krog stav je končan. V kasi je ' + betPot(b) + '.' }); }
  else { let i = b.order.indexOf(id); for (let s = 0; s < b.order.length; s++) { i = (i + 1) % b.order.length; if (b.need.includes(b.order[i])) break; } b.turn = b.order[i]; b.dl = now + BET_MS; }
  if (b.log.length > 14) b.log = b.log.slice(-14);
  return delta;
}
export const betPot = (b) => b.order.reduce((a, id) => a + (b.cur[id] || 0), 0);
// čas je potekel: check, če lahko, sicer fold (igra za to, kar je že dal)
export function betTimeout(b, now, grace = 0) {
  if (b.done || !b.turn || now < b.dl + grace) return false;
  const id = b.turn; const o = betOpts(b, id);
  betAct(b, id, o.check ? 'check' : 'fold', null, now, true);
  return true;
}
// odprte stave (v125): koliko igralec res vloži. Njegova izbira, najmanj osnova, največ toliko, kot ima. Kdor ima manj od osnove, da vse.
export function effStake(base, bid, coins) { coins = Math.max(0, Math.floor(+coins || 0)); if (!(base > 0) || coins <= 0) return 0; const want = bid != null && Number.isFinite(+bid) ? Math.floor(+bid) : base; return Math.min(Math.max(want, Math.min(base, coins)), Math.min(BET_MAX, coins)); }
// kdo koliko dobi, če zmaga w: od vsakega največ toliko, kolikor je dal zmagovalec; ostanek gre nazaj lastniku
export function potSplit(st, w) { const out = {}; let win = 0; for (const k of Object.keys(st)) { if (k === w) continue; const t = Math.min(st[k], st[w] || 0); out[k] = st[k] - t; win += t; } out[w] = win + (st[w] || 0); return out; }
