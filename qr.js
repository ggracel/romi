// QR koda: različica 3 (29x29), raven L, bajtni način, maska 0. Dovolj za naslov do 53 znakov.
export function qrMatrix(text) {
  const N = 29, DATA = 55, ECC = 15; const bytes = [...new TextEncoder().encode(text)]; if (bytes.length > 53) return null;
  const bits = []; const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, 8); bytes.forEach((b) => put(b, 8)); put(0, Math.min(4, DATA * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0xEC; cw.length < DATA; p ^= 0xEC ^ 0x11) cw.push(p);
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  const gen = Array(ECC).fill(0); gen[ECC - 1] = 1; let root = 1;
  for (let i = 0; i < ECC; i++) { for (let j = 0; j < ECC; j++) { gen[j] = mul(gen[j], root); if (j + 1 < ECC) gen[j] ^= gen[j + 1]; } root = mul(root, 2); }
  const rem = Array(ECC).fill(0); for (const b of cw) { const f = b ^ rem.shift(); rem.push(0); gen.forEach((g, i) => { rem[i] ^= mul(g, f); }); }
  const all = [...cw, ...rem];
  const M = Array.from({ length: N }, () => Array(N).fill(false)), F = Array.from({ length: N }, () => Array(N).fill(false));
  const set = (x, y, v) => { if (x < 0 || y < 0 || x >= N || y >= N) return; M[y][x] = !!v; F[y][x] = true; };
  for (const [cx, cy] of [[3, 3], [N - 4, 3], [3, N - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(22 + dx, 22 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  for (let i = 0; i < N; i++) { if (!F[6][i]) set(i, 6, i % 2 === 0); if (!F[i][6]) set(6, i, i % 2 === 0); }
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0, (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];
  // surovi podatki brez maske
  const raw = Array.from({ length: N }, () => Array(N).fill(false)); let k = 0;
  for (let right = N - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - v : v;
    if (!F[y][x] && !(x === 8 && (y < 9 || y >= N - 8)) && !(y === 8 && (x < 9 || x >= N - 8))) { raw[y][x] = k < all.length * 8 ? ((all[k >>> 3] >>> (7 - (k & 7))) & 1) !== 0 : false; k++; } } }
  const isFn = (x, y) => F[y][x] || (x === 8 && (y < 9 || y >= N - 8)) || (y === 8 && (x < 9 || x >= N - 8));
  const build = (mask) => { const Q = M.map((r) => [...r]); const put2 = (x, y, v) => { Q[y][x] = !!v; };
    const d5 = (1 << 3) | mask; let r = d5; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const fb = ((d5 << 10) | r) ^ 0x5412; const bit = (i) => ((fb >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) put2(8, i, bit(i)); put2(8, 7, bit(6)); put2(8, 8, bit(7)); put2(7, 8, bit(8)); for (let i = 9; i < 15; i++) put2(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) put2(N - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) put2(8, N - 15 + i, bit(i)); put2(8, N - 8, true);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!isFn(x, y)) Q[y][x] = raw[y][x] !== MASKS[mask](x, y);
    return Q; };
  // kazen: dolge vrste iste barve, kvadrati 2x2 in neravnovesje temnih polj; izbere se najboljša maska
  const score = (Q) => { let s = 0, dark = 0; for (let y = 0; y < N; y++) { let rx = 1, ry = 1; for (let x = 0; x < N; x++) { if (Q[y][x]) dark++;
      if (x) { if (Q[y][x] === Q[y][x - 1]) { rx++; if (rx === 5) s += 3; else if (rx > 5) s++; } else rx = 1; if (Q[x][y] === Q[x - 1][y]) { ry++; if (ry === 5) s += 3; else if (ry > 5) s++; } else ry = 1; }
      if (x && y && Q[y][x] === Q[y][x - 1] && Q[y][x] === Q[y - 1][x] && Q[y][x] === Q[y - 1][x - 1]) s += 3; } }
    return s + Math.floor(Math.abs(dark * 20 / (N * N) - 10)) * 10; };
  let best = null, bs = Infinity; for (let m = 0; m < 8; m++) { const Q = build(m), sc = score(Q); if (sc < bs) { bs = sc; best = Q; } }
  return best;
}
export function qrSVG(text, fg = '#151112') { const M = qrMatrix(text); if (!M) return ''; const N = M.length; let d = ''; M.forEach((row, y) => row.forEach((v, x) => { if (v) d += `M${x},${y}h1v1h-1z`; })); return `<svg viewBox="-2 -2 ${N + 4} ${N + 4}" shape-rendering="crispEdges"><path d="${d}" fill="${fg}"/></svg>`; }
