// foqs.romi - pravila, namigi in vodena prva igra. Samo prikaz: ne kliče strežnika in ne vpliva na igre.
let D = null, root = null, inv = null, T = null, SH = null, SW = false, back = null;
const SEEN = 'romi-learn';
const NAME = { '♠': 'pik', '♥': 'srce', '♦': 'karo', '♣': 'križ' };
const mob = () => document.body.classList.contains('mob');
const tx = (t) => t.replace('%K', mob() ? 'Tapni' : 'Klikni').replace('%k', mob() ? 'tapni' : 'klikni');
const suit = (id) => id.slice(-1), rank = (id) => id.slice(0, -1);
// karta kot HTML; as = kaj joker nadomešča ('7♠' ali 'A?' v setu)
const ch = (id, as = '') => D.cardEl(id, '', as ? { r: rank(as), s: suit(as) } : null).outerHTML;
const meld = (cs, cls = '') => `<span class="ln-m ${cls}">${cs.map((c) => (Array.isArray(c) ? ch(c[0], c[1]) : ch(c))).join('')}</span>`;
let gone = false; // zaprto v tem obisku
const mark = () => { gone = true; try { localStorage.setItem(SEEN, '1'); } catch (_) {} D.seen(true); };
const seen = () => { if (D.seen()) return true; try { return !!localStorage.getItem(SEEN); } catch (_) { return false; } };

const STEPS = [
  { b: 'Vleci karto', p: 'Vsako potezo začneš z vlečenjem. %K kup.', want: 'deck' },
  { b: 'Položi tri kralje', p: 'Tri enake karte različnih barv so set. Izberi vse tri in %k Položi.', want: 'lay', cards: ['K♥', 'K♣', 'K♠'], out: ['K♥', 'K♣', 'K♠'] },
  { b: 'Dvojka je joker', p: 'Velja namesto katerekoli karte. Položi jo skupaj s 5♠ in 6♠, pa bo štela kot 7♠.', tip: 'Tu je vredna 5 točk. Pri asih bi bila 15.', want: 'lay', cards: ['5♠', '6♠', '2♦'], out: ['5♠', '6♠', ['2♦', '7♠']] },
  { b: 'Dodaj karto Jaki', p: 'Ko imaš na mizi nekaj svojega, lahko dodajaš tudi drugim. Izberi 9♥ in %k Jakov niz.', want: 'add', cards: ['9♥'] },
  { b: 'Vrzi zadnjo karto', p: 'Na koncu poteze vedno vržeš eno karto. Ta je tvoja zadnja, zato dobiš rundo.', want: 'throw', cards: ['4♦'] },
];

const rules = () => `
  ${document.body.dataset.screen === 'game' ? '' : '<button class="btn pri ln-w" data-l="tut">Pokaži mi na mizi</button>'}
  <div class="ln-r"><h3>Tvoja poteza</h3><p>1. Vleci s kupa ali z odloženih.<br>2. Položi kombinacije, če jih imaš.<br>3. Vrzi eno karto.</p></div>
  <div class="ln-r"><h3>Kaj lahko položiš</h3><div class="ln-x">${meld(['7♠', '8♠', '9♠'])}<p>Niz: zaporedne karte iste barve, od 3 do asa</p></div><div class="ln-x">${meld(['K♥', 'K♣', 'K♠'])}<p>Set: enake karte različnih barv</p></div><p>Ko imaš na mizi nekaj svojega, lahko dodajaš tudi drugim.</p></div>
  <div class="ln-r"><h3>Dvojka je joker</h3><div class="ln-x">${meld(['5♠', '6♠', ['2♦', '7♠']])}<p>Velja namesto katerekoli karte</p></div><p>Če imaš v roki karto, ki jo joker nadomešča, jo položiš na njegovo mesto in vzameš jokerja.</p></div>
  <div class="ln-r"><h3>Kdaj greš ven</h3><p>Ko vržeš zadnjo karto. V prvem krogu to še ne gre.</p></div>
  <div class="ln-r"><h3>Točke</h3><div class="ln-pts"><div><b>5</b>3 do 9</div><div><b>10</b>10, J, Q, K</div><div><b>15</b>as</div><div><b>25</b>joker v roki</div></div><p>Karte na mizi ti prinesejo točke, karte v roki ti jih vzamejo. Joker na mizi šteje toliko kot karta, ki jo nadomešča.</p></div>`;
const tips = () => `
  <div class="ln-r"><h3>Dvojko daj k visokim kartam</h3><p>Dvojka je vredna toliko kot karta, ki jo nadomešča.</p><div class="ln-c"><div>${meld(['5♠', '6♠', ['2♦', '7♠']])}<b>15 <small>točk</small></b></div><div>${meld(['Q♠', 'K♠', ['2♦', 'A♠']])}<b>35 <small>točk</small></b></div><div class="best">${meld(['A♥', 'A♣', ['2♦', 'A?']])}<b>45 <small>točk</small></b></div></div></div>
  <div class="ln-r"><h3>Dvojk ne čakaj predolgo</h3><p>Če kdo konča, ko imaš dvojko še v roki, izgubiš 25 točk. Če zbereš tri, jih lahko položiš skupaj za 75.</p></div>
  <div class="ln-r"><h3>Visoke karte vrzi prej</h3><p>As v roki te stane 15 točk, trojka pa samo 5. Če as ne paše nikamor, ga ne drži do konca.</p></div>
  <div class="ln-r"><h3>Poberi jokerja z mize</h3><p>Ko imaš nekaj svojega na mizi, preglej še kombinacije ostalih. Če imaš karto, ki jo dvojka nadomešča, ju zamenjaj in dvojko porabi drugje.</p></div>
  <div class="ln-r"><h3>Zadnja karta ne sme biti dvojka</h3><p>Dvojke ne moreš vreči za konec runde. Pusti si eno navadno karto.</p></div>`;

const sheetHTML = () => `<div class="ln-sh ${SW ? 'ln-sw' : ''}" data-l="shade"><div class="ln-in" role="dialog" aria-modal="true" aria-label="Pravila in namigi"><div class="ln-h"><h2>${SH === 'tips' ? 'Namigi' : 'Pravila'}</h2><button class="ln-xb" data-l="close" aria-label="Zapri">✕</button></div><div class="ln-tabs"><button data-l="rules" aria-pressed="${SH === 'rules'}">Pravila</button><button data-l="tips" aria-pressed="${SH === 'tips'}">Namigi</button></div>${SH === 'tips' ? tips() : rules()}</div></div>`;

function tutHTML() {
  const st = STEPS[T.step], ready = !T.done && st.cards && st.cards.length === T.sel.length, ph = st.want === 'deck' ? 0 : st.want === 'throw' ? 2 : 1;
  const waiting = document.body.dataset.screen === 'create';
  return `<div class="ln-t"><div class="ln-top"><span class="brand-t sm">foqs.<b>romi</b><i>.</i></span><span><button class="btn" data-l="rules">Pravila in namigi</button><button class="btn" data-l="end">Zapri</button></span></div>
  <div class="ln-st"><div class="ln-tbl"></div>
    <div class="ln-j"><div class="ln-pill"><span class="ln-av" style="background:var(--warn)">J</span>Jaka <small>4 karte</small></div><button data-l="jaka" aria-label="Jakov niz" class="ln-m ${st.want === 'add' && ready ? 'glow' : ''}">${T.jaka.map((c) => ch(c)).join('')}</button></div>
    <div class="ln-p"><div><button class="ln-k ${st.want === 'deck' ? 'glow' : ''}" data-l="deck" aria-label="Kup">${D.backEl().outerHTML}</button>Kup</div><div>${ch(T.top)}Odložene</div></div>
    <div class="ln-me">${T.mine.map((m, i) => meld(m, T.laid && i === T.mine.length - 1 ? 'in' : '')).join('')}</div>
    <div class="ln-g"><div class="ln-pill on"><span class="ln-av" style="background:var(--teal)">${D.esc((D.name() || 'T')[0].toUpperCase())}</span>${D.esc(D.name() || 'Ti')} <small>(ti)</small></div></div></div>
  <div class="ln-lo"><div class="ln-l"><div class="ln-co" aria-live="polite"><span class="n">${T.step + 1}/${STEPS.length}</span><div><b>${st.b}</b><p>${tx(st.p)}</p>${st.tip ? `<p class="tip">Namig: ${st.tip}</p>` : ''}</div></div>
    <div class="ln-hand">${T.hand.map((c) => `<button class="ln-k ${T.sel.includes(c) ? 'sel' : st.cards && st.cards.includes(c) ? 'glow' : ''} ${T.fresh === c ? 'in' : ''}" data-c="${c}" aria-label="${rank(c)} ${NAME[suit(c)]}" aria-pressed="${T.sel.includes(c)}">${ch(c)}</button>`).join('')}</div></div>
    <div class="ln-pan"><div class="ln-ph">${['Vleci', 'Igraj', 'Vrzi'].map((x, i) => (i === ph ? `<b>${x}</b>` : `<span>${x}</span>`)).join('')}</div><button class="btn pri" data-l="lay" ${st.want === 'lay' && ready ? '' : 'disabled'}>Položi <kbd>Enter</kbd></button><button class="btn warn" data-l="throw" ${st.want === 'throw' && ready ? '' : 'disabled'}>Vrzi karto <kbd>D</kbd></button></div></div>
  ${T.done ? `<div class="ln-dn"><div class="ln-in" role="dialog" aria-label="Konec vaje"><span class="mono">Runda je tvoja</span><div class="ln-sc">+50</div><p>Toliko so vredne karte, ki jih imaš na mizi. Jaka dobi minus za tiste, ki so mu ostale v roki. Igra se do 500 točk.</p><button class="btn pri" data-l="${waiting ? 'end' : 'play'}">${waiting ? 'Nazaj v sobo' : 'Ustvari sobo'}</button><button class="btn" data-l="tips">Kako dobiš več točk</button><button class="ln-a" data-l="tut">Še enkrat</button></div></div>` : ''}</div>`;
}
function draw() {
  const f = root.contains(document.activeElement) ? document.activeElement : null, k = f && (f.dataset.c ? `[data-c="${f.dataset.c}"]` : f.dataset.l ? `[data-l="${f.dataset.l}"]` : '');
  root.innerHTML = (T ? tutHTML() : '') + (SH ? sheetHTML() : ''); root.hidden = !T && !SH; document.body.classList.toggle('ln-on', !root.hidden);
  const t = (k && root.querySelector(k + ':not(:disabled)')) || (SH && root.querySelector('[data-l="close"]')); if (t) t.focus({ preventScroll: true });
}
const open = () => { if (root.hidden) back = document.activeElement; document.body.classList.remove('menu-open'); invite(false); };
export function sheet(tab = 'rules') { open(); SW = !!SH; SH = tab; draw(); }
export function tutorial() { open(); mark(); SH = null; T = { step: 0, hand: ['5♠', '6♠', '2♦', 'K♥', 'K♣', '4♦', '9♥'], sel: [], jaka: ['6♥', '7♥', '8♥'], mine: [], top: '8♦', fresh: '', laid: false, done: false }; draw(); }
function close() { if (SH) SH = null; else T = null; draw(); if (root.hidden && back && back.isConnected) back.focus({ preventScroll: true }); }
// ko se začne prava igra, se vaja in pravila umaknejo, da nihče ne zamudi poteze
export function screen(name) { if (!root) return; if (name === 'game' && (T || SH)) { T = null; SH = null; draw(); } if (name !== 'lobby') invite(false); }
// povabilo: nov igralec (prve 3 dni) ga vidi ob vsakem obisku, ostali samo dokler ga enkrat ne zaprejo (to si zapomni profil)
export function invite(on) { if (!inv) return; inv.hidden = !(on && !gone && (D.fresh() || !seen()) && root.hidden && document.body.dataset.screen === 'lobby'); }

const next = () => { T.sel = []; if (T.step < STEPS.length - 1) T.step++; else T.done = true; };
function act(a) {
  const st = STEPS[T.step], ready = st.cards && st.cards.length === T.sel.length; T.laid = false; T.fresh = ''; if (T.done) return;
  const drop = () => { T.hand = T.hand.filter((c) => !st.cards.includes(c)); };
  if (a === 'deck') { if (st.want !== 'deck') return D.toast('Vlečeš lahko samo enkrat na potezo.'); T.hand.push('K♠'); T.fresh = 'K♠'; D.snd('draw'); next(); }
  else if (a === 'lay') { if (st.want !== 'lay' || !ready) return; T.mine.push(st.out); drop(); T.laid = true; D.snd('lay'); next(); }
  else if (a === 'jaka') { if (st.want !== 'add') return D.toast('To pride čez nekaj korakov.'); if (!ready) return D.toast('Najprej izberi 9♥.'); T.jaka.push('9♥'); drop(); D.snd('lay'); next(); }
  else if (a === 'throw') { if (st.want !== 'throw' || !ready) return; T.top = '4♦'; drop(); D.snd('discard'); next(); }
  draw();
}
function pick(c, el) {
  const st = STEPS[T.step]; if (T.done) return;
  if (!st.cards || !st.cards.includes(c)) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); return D.toast(st.want === 'deck' ? 'Najprej vleci karto s kupa.' : 'Zdaj izberi osvetljene karte.'); }
  T.fresh = ''; T.laid = false; T.sel = T.sel.includes(c) ? T.sel.filter((x) => x !== c) : [...T.sel, c]; draw();
}

export function init(d) {
  D = d; root = document.createElement('div'); root.id = 'learn'; root.hidden = true; document.body.appendChild(root);
  inv = document.createElement('div'); inv.className = 'ln-inv'; inv.hidden = true;
  inv.innerHTML = `<button data-i="go"><span class="ln-m">${ch('5♠')}${ch('6♠')}${ch('2♦')}</span><span><b>Prvič tukaj?</b>Nauči se igrati v eni minuti.</span></button><button data-i="x" aria-label="Skrij">✕</button>`; document.body.appendChild(inv);
  inv.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; if (b.dataset.i === 'go') tutorial(); else { mark(); inv.hidden = true; } };
  root.onclick = (e) => {
    const c = e.target.closest('[data-c]'); if (c) return pick(c.dataset.c, c);
    const b = e.target.closest('[data-l]'); if (!b) return; const a = b.dataset.l;
    if (a === 'shade') { if (e.target === b) close(); return; }
    if (a === 'close') return close(); if (a === 'end') { SH = null; return close(); }
    if (a === 'rules' || a === 'tips') return sheet(a); if (a === 'tut') return tutorial();
    if (a === 'play') { T = null; SH = null; draw(); return D.play(); }
    act(a);
  };
  // bližnjice veljajo za vajo, prava igra pod njo jih takrat ne dobi
  addEventListener('keydown', (e) => {
    if (root.hidden || e.metaKey || e.ctrlKey || e.altKey) return; e.stopImmediatePropagation();
    if (e.key === 'Escape') return close(); if (SH || !T) return;
    const on = document.activeElement && document.activeElement.closest('#learn button:not([data-c])');
    if (e.key === 'Enter' && !on) { const st = STEPS[T.step]; if (st.want === 'lay' && st.cards.length === T.sel.length) { e.preventDefault(); act('lay'); } }
    if (e.key === 'd' || e.key === 'D') act('throw');
  }, true);
}
