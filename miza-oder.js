/* foqs.romi: skupni oder za žive mize (Štiri barve, Stara lipa).
   Računalnik: platno leži na mizi. Telefon: miza je ozadje cele igre, pokonci zasukana za 90°. */
export function createStage({ $, cls, W, H, box, def }) {
  let cv = null, bgd = null, on = false, mob = false, k = 1;
  const B = document.body.classList;
  const want = () => B.contains(cls) && document.body.dataset.screen === 'game' && !document.hidden;
  const st = { get on() { return on; }, get k() { return k; }, get cv() { return cv; },
    // vrne true samo takrat, ko se miza na novo prižge
    sync() {
      if (!want()) { if (on) { on = false; cv.remove(); if (bgd && !document.hidden) bgd.remove(); } return false; }
      if (!cv) { cv = document.createElement('canvas'); cv.className = 'bv-c'; cv.width = W; cv.height = H; }
      const m = B.contains('mob'); if (m !== mob) { mob = m; k = m ? .6 : 1; cv.width = Math.round(W * k); cv.height = Math.round(H * k); if (!m && bgd) bgd.remove(); }
      if (m && !bgd) { bgd = document.createElement('div'); bgd.className = 'bv-m ' + cls + '-m'; bgd.setAttribute('aria-hidden', 'true'); }
      if (m && !bgd.isConnected) $('#bg').append(bgd);
      const host = m ? bgd : $('.game .table'); if (!host) return false; if (cv.parentNode !== host) host.prepend(cv);
      if (on) return false; on = true; return true; },
    // sredina elementa v koordinatah slike mize
    pos(el) { if (!el || !cv || !cv.parentNode) return def; let u, v;
      if (mob) { const r = el.getBoundingClientRect(), b = cv.getBoundingClientRect(); if (!r.width || !b.width) return def; const fx = (r.left + r.width / 2 - b.left) / b.width, fy = (r.top + r.height / 2 - b.top) / b.height; [u, v] = B.contains('por') ? [fy, 1 - fx] : [fx, fy]; }
      else { const tb = cv.parentNode; let x = el.offsetWidth / 2, y = el.offsetHeight / 2, e = el; while (e && e !== tb) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } if (e !== tb) return def; u = (x - cv.offsetLeft) / cv.offsetWidth; v = (y - cv.offsetTop) / cv.offsetHeight; }
      return [Math.max(box[0], Math.min(box[1], u * W)), Math.max(box[2], Math.min(box[3], v * H))]; } };
  return st;
}
