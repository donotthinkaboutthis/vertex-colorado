import earcut from 'earcut';
import { prep, bigMesh, chunkMesh, cellMesh, oneMesh, solids } from './buildings.js';
import { TILE, N, V, STEP, TX, TZ, K, BRIDGE, TUNNEL, ONEWAY, C, roadWidth, fetchGz, decodeNode, decodeTile, decodeRocks, hash2, vnoise } from './format.js';

let base = '/world/';
const cache = new Map();
function tile(tx, tz) {
  if (tx < 0 || tz < 0 || tx >= TX || tz >= TZ) return Promise.resolve(null);
  const k = tx + '_' + tz; let p = cache.get(k);
  if (p) { cache.delete(k); cache.set(k, p); return p; }
  p = fetchGz(`${base}t/0/${k}.bin.gz`).then(decodeTile).then((t) => { t.tx = tx; t.tz = tz; return t; });
  p.catch(() => cache.delete(k));
  cache.set(k, p);
  while (cache.size > 26) cache.delete(cache.keys().next().value);
  return p;
}

// ---- height sampling -------------------------------------------------------
const cr = (a, b, c, d, t) => b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function cubic(h, x, z) { // x, z in grid units, clamped at the tile edge
  let i = Math.floor(x), j = Math.floor(z); if (i < 0) i = 0; if (j < 0) j = 0; if (i > N - 1) i = N - 1; if (j > N - 1) j = N - 1;
  const u = x - i, v = z - j, i0 = i ? i - 1 : 0, i2 = i + 1, i3 = i + 2 > N ? N : i + 2;
  const row = (r) => { const o = (r < 0 ? 0 : r > N ? N : r) * V; return cr(h[o + i0], h[o + i], h[o + i2], h[o + i3], u); };
  return v === 0 ? row(j) : cr(row(j - 1), row(j), row(j + 1), row(j + 2), v);
}
const ROUGH = [.5, .7, .6, .15, .08, 1.5, .6, 0, .2, .8, .25, .12, 0, .5, .15, 0];
function rough(c, wx, wz) { const a = ROUGH[c]; return a ? (vnoise(wx / 19, wz / 19) + .45 * vnoise(wx / 7.3, wz / 7.3) - .72) * a * 1.6 : 0; }
const coverAt = (t, x, z) => t.c[Math.min(N, Math.max(0, Math.round(z / STEP))) * V + Math.min(N, Math.max(0, Math.round(x / STEP)))];
function ground(t, x, z) { return cubic(t.h, x / STEP, z / STEP) + rough(coverAt(t, x, z), t.tx * TILE + x, t.tz * TILE + z); }

// ---- carve roads and streams into a height grid ------------------------------
function carve(H, W, ox, oz, step, list) {
  // list: [{roads, dx, dz}], ox/oz: tile local position of grid cell 0
  const tgt = new Float32Array(W * W), wgt = new Float32Array(W * W), dst = new Float32Array(W * W), by = new Uint8Array(W * W), size = (W - 1) * step;
  for (const { roads, dx, dz } of list) for (const r of roads) {
    if (r.flags & (BRIDGE | TUNNEL)) continue;
    const st = r.kind === K.stream || r.kind === K.river, hw = roadWidth(r.kind, r.flags) / 2 + (r.kind >= 3 && r.kind <= 6 ? 2 : r.kind < 3 ? 1.5 : 0);
    const r0 = st ? hw * .6 : hw + step * .8, r1 = st ? hw + 3 + step : r0 + 5 + step * 1.2 + (r.kind < 3 ? 5 : 0), p = r.pts, drop = st ? (r.kind === K.river ? 1.6 : .9) : step < 6 ? .17 : .3;
    for (let k = 0; k + 3 < p.length; k += 3) {
      const ax = p[k] + dx - ox, az = p[k + 2] + dz - oz, bx = p[k + 3] + dx - ox, bz = p[k + 5] + dz - oz;
      const x0 = Math.min(ax, bx) - r1, x1 = Math.max(ax, bx) + r1, z0 = Math.min(az, bz) - r1, z1 = Math.max(az, bz) + r1;
      if (x1 < 0 || z1 < 0 || x0 > size || z0 > size) continue;
      const i0 = Math.max(0, Math.ceil(x0 / step)), i1 = Math.min(W - 1, Math.floor(x1 / step)), j0 = Math.max(0, Math.ceil(z0 / step)), j1 = Math.min(W - 1, Math.floor(z1 / step));
      const ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1e-6, ay = p[k + 1], ey = p[k + 4] - ay;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const qx = i * step - ax, qz = j * step - az, tu = (qx * ex + qz * ez) / L, t = tu < 0 ? 0 : tu > 1 ? 1 : tu;
        const d = Math.hypot(qx - ex * t, qz - ez * t); if (d > r1) continue;
        let w = 1 - (d - r0) / (r1 - r0); w = w > 1 ? 1 : w; const o = j * W + i, y = ay + ey * t - drop;
        if (st) { const h = H[o]; H[o] = Math.min(h, h + (y - h) * w); continue; }
        w = w * w * (3 - 2 * w);
        const on = step > 6 || (tu - t) * (tu - t) * L < .16 ? 1 : 0; // close up: this spot lies beside the piece, not beyond its end
        if (w > .98 && wgt[o] > .98) { if (on > by[o] || on === by[o] && (on ? y < tgt[o] : d < dst[o])) { if (w > wgt[o]) wgt[o] = w; tgt[o] = y; by[o] = on; dst[o] = d; } } // several cover it: the lowest one, so that none is buried, and close up only from those beside it, so that none floats
        else if (w > wgt[o] + .001) { wgt[o] = w; tgt[o] = y; by[o] = on; dst[o] = d; }
      }
    }
  }
  for (let o = 0; o < H.length; o++) if (wgt[o]) H[o] += (tgt[o] - H[o]) * wgt[o];
}

// ---- terrain nodes ---------------------------------------------------------
// how much the season can tint each kind of cover
const SEASON = [1, .12, .8, .9, .7, 0, 0, 0, .7, .7, .8, .6, .5, .2, .55, .3];

const SK = (() => { const a = [], s = V * V, e = [(i) => i, (i) => N * V + i, (i) => i * V, (i) => i * V + N], f = [1, 0, 0, 1]; for (let q = 0; q < 4; q++) for (let i = 0; i < N; i++) { const p = e[q](i), r = e[q](i + 1), b = s + q * V + i, d = b + 1; f[q] ? a.push(p, r, b, r, d, b) : a.push(p, b, r, r, b, d); } return a; })(); // the rim that hides cracks between tiles
const RRX = 108532, RRZ = 32706; // Red Rocks, where the hogback turns red
function nodeGeometry(lv, H, W, cov, step, wx, wz, holes) {
  // H is W*W with a one cell margin so normals match across neighbours
  const S = 4 * V, nv = V * V + S, pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), out = new Float32Array(V * V);
  let lo = 1e9, hi = -1e9; const red = wx < RRX + 1700 && wx + N * step > RRX - 1700 && wz < RRZ + 5300 && wz + N * step > RRZ - 5300;
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const o = (j + 1) * W + i + 1, k = j * V + i, h = H[o]; out[k] = h; if (h < lo) lo = h; if (h > hi) hi = h;
    pos[k * 3] = i * step; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * step;
    const nx = (H[o - 1] - H[o + 1]) / (2 * step), nz = (H[o - W] - H[o + W]) / (2 * step), l = 1 / Math.hypot(nx, 1, nz);
    nor[k * 4] = nx * l * 127; nor[k * 4 + 1] = l * 127; nor[k * 4 + 2] = nz * l * 127; col[k * 4 + 3] = cov(i, j) * 255;
    if (red) col[k * 4] = Math.min(1, Math.max(0, 1.25 - Math.hypot((wx + i * step - RRX) / 1300, (wz + j * step - RRZ) / 4200))) * 255;
  }
  const skirt = step * 1.6 + 3; let s = V * V;
  const put = (k) => { pos[s * 3] = pos[k * 3]; pos[s * 3 + 1] = pos[k * 3 + 1] - skirt; pos[s * 3 + 2] = pos[k * 3 + 2]; for (let q = 0; q < 4; q++) { nor[s * 4 + q] = nor[k * 4 + q]; col[s * 4 + q] = col[k * 4 + q]; } s++; };
  for (let i = 0; i < V; i++) put(i); for (let i = 0; i < V; i++) put(N * V + i); for (let j = 0; j < V; j++) put(j * V); for (let j = 0; j < V; j++) put(j * V + N);
  let index = null;
  if (holes.length) {
    const idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * V + i, cx = (i + .5) * step, cz = (j + .5) * step; let cut = false;
      const mn = Math.min(out[k], out[k + 1], out[k + V], out[k + V + 1]), mx = Math.max(out[k], out[k + 1], out[k + V], out[k + V + 1]);
      for (const q of holes) {
        const ex = q[3] - q[0], ez = q[5] - q[2], L = ex * ex + ez * ez || 1e-6; let t = ((cx - q[0]) * ex + (cz - q[2]) * ez) / L; if (t < -.02 || t > 1.02) continue; t = Math.max(0, Math.min(1, t));
        const d = Math.hypot(cx - q[0] - ex * t, cz - q[2] - ez * t), y = q[1] + (q[4] - q[1]) * t;
        if (d < q[6] + step * .4 && mn < y + 6.5 && mx > y - 1.5) { cut = true; break; }
      }
      if (!cut) idx.push(k, k + V, k + 1, k + 1, k + V, k + V + 1);
    }
    idx.push(...SK); index = new Uint16Array(idx);
  }
  return { pos, nor, col, h: out, lo, hi, index };
}

async function node(m) {
  const { lv, x, z } = m, W = V + 2;
  if (lv > 0) {
    const d = decodeNode(await fetchGz(`${base}t/${lv}/${x}_${z}.bin.gz`)), step = STEP * 2 ** lv, H = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const a = i - 1, b = j - 1, ca = Math.min(N, Math.max(0, a)), cb = Math.min(N, Math.max(0, b)); let h = d.h[cb * V + ca];
      if (a !== ca || b !== cb) { const ia = Math.min(N, Math.max(0, 2 * ca - a)), ib = Math.min(N, Math.max(0, 2 * cb - b)); h = 2 * h - d.h[ib * V + ia]; }
      H[j * W + i] = h;
    }
    const cov = (i, j) => SEASON[d.c[j * V + i]];
    return nodeGeometry(lv, H, W, cov, step, x * TILE * 2 ** lv, z * TILE * 2 ** lv, []);
  }
  const div = 2 ** -lv, tx = Math.floor(x / div), tz = Math.floor(z / div), t = await tile(tx, tz), step = STEP / div, size = TILE / div;
  const ox = (x - tx * div) * size, oz = (z - tz * div) * size, H = new Float32Array(W * W), wx = tx * TILE, wz = tz * TILE;
  const list = [{ roads: t.roads, dx: 0, dz: 0 }];
  const near = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (a || b) {
    if (a < 0 && ox > 0 || a > 0 && ox + size < TILE || b < 0 && oz > 0 || b > 0 && oz + size < TILE) continue;
    near.push(tile(tx + a, tz + b).catch(() => null).then((q) => [a, b, q]));
  }
  const nb = {}; for (const [a, b, q] of await Promise.all(near)) if (q) { nb[a + ',' + b] = q; if (lv < 0) list.push({ roads: q.roads, dx: a * TILE, dz: b * TILE }); }
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    let px = ox + (i - 1) * step, pz = oz + (j - 1) * step, q = t, a = 0, b = 0;
    if (px < 0) { a = -1; } else if (px > TILE) a = 1; if (pz < 0) b = -1; else if (pz > TILE) b = 1;
    if (a || b) { q = nb[a + ',' + b]; if (q) { px -= a * TILE; pz -= b * TILE; } else { q = t; px = Math.min(TILE, Math.max(0, px)); pz = Math.min(TILE, Math.max(0, pz)); } }
    H[j * W + i] = lv ? ground(q, px, pz) : q.h[Math.round(pz / STEP) * V + Math.round(px / STEP)];
  }
  carve(H, W, ox - step, oz - step, step, list);
  const holes = [];
  for (const r of t.roads) if (r.flags & TUNNEL) for (let k = 0; k + 3 < r.pts.length; k += 3) holes.push([r.pts[k] - ox, r.pts[k + 1], r.pts[k + 2] - oz, r.pts[k + 3] - ox, r.pts[k + 4], r.pts[k + 5] - oz, roadWidth(r.kind, r.flags) / 2 + 1]);
  const cov = (i, j) => {
    const a = Math.min(N - 1e-4, (ox + i * step) / STEP), b = Math.min(N - 1e-4, (oz + j * step) / STEP), q = Math.floor(a), r = Math.floor(b), u = a - q, v = b - r, k = r * V + q, S = SEASON, c = t.c;
    return (S[c[k]] * (1 - u) + S[c[k + 1]] * u) * (1 - v) + (S[c[k + V]] * (1 - u) + S[c[k + V + 1]] * u) * v;
  };
  return nodeGeometry(lv, H, W, cov, step, wx + ox, wz + oz, holes);
}

// ---- mesh builder ------------------------------------------------------------
class Mesh {
  constructor() { this.p = []; this.n = []; this.a = []; this.b = []; this.i = []; this.c = 0; }
  v(x, y, z, nx, ny, nz, a0, a1, a2, b0, b1, b2, b3) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.a.push(a0, a1, a2); this.b.push(b0, b1, b2, b3); return this.c++; }
  out() { if (!this.i.length) return null; const p = this.p, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; } const c = lo.map((v, i) => (v + hi[i]) / 2); return { pos: new Float32Array(p), nor: new Int8Array(this.n), a: new Float32Array(this.a), b: new Uint8Array(this.b), idx: this.c < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i), sphere: [...c, Math.hypot(hi[0] - c[0], hi[1] - c[1], hi[2] - c[2])] }; }
}

function roadMesh(t) {
  const M = new Mesh(), key = (p, k) => Math.round(p[k] * 16) + ',' + Math.round(p[k + 2] * 16), deg = new Map();
  for (const r of t.roads) if (r.kind <= 7) for (const k of [0, r.pts.length - 3]) { const q = key(r.pts, k); deg.set(q, (deg.get(q) || 0) + 1); }
  let major = 0; const order = t.roads.filter((r) => r.kind <= 5 || r.kind >= 10), rest = t.roads.filter((r) => r.kind > 5 && r.kind < 10);
  const lamps = [], guards = [];
  const ribbon = (p, hw, lift, kind, fl, dirs) => {
    const n = p.length / 3; let s = 0; const L = dirs.L; let pl = -1, pr = -1;
    for (let k = 0; k < n; k++) {
      const [mx, mz, sc] = dirs.m[k]; if (k) s += dirs.len[k - 1];
      const w = hw * sc, x = p[k * 3], y = p[k * 3 + 1] + lift, z = p[k * 3 + 2];
      const l = M.v(x + mz * w, y, z - mx * w, 0, 1, 0, -hw, s, L, kind, hw * 4, fl, 0), r = M.v(x - mz * w, y, z + mx * w, 0, 1, 0, hw, s, L, kind, hw * 4, fl, 0);
      if (k) M.i.push(pl, pr, l, l, pr, r); pl = l; pr = r;
    }
  };
  const cap = (x, y, z, dx, dz, hw, kind) => {
    const c = M.v(x, y, z, 0, 1, 0, 0, 0, -1, kind, hw * 4, 0, 0); let q = -1;
    for (let a = 0; a <= 6; a++) { const th = -Math.PI / 2 + a / 6 * Math.PI, co = Math.cos(th), si = Math.sin(th), nx = dx * co - dz * si, nz = dx * si + dz * co; const v = M.v(x + nx * hw, y, z + nz * hw, 0, 1, 0, si * hw, 0, -1, kind, hw * 4, 0, 0); if (a) M.i.push(c, v, q); q = v; }
  };
  const box = (x, y0, y1, z, dx, dz, hl, hw, kind) => { // upright box with length along dx,dz
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + dx * a * hl - dz * b * hw, z + dz * a * hl + dx * b * hw]);
    for (let e = 0; e < 4; e++) { const a = cs[e], b = cs[(e + 1) % 4], nx = b[1] - a[1], nz = a[0] - b[0], l = Math.hypot(nx, nz) || 1, v = [M.v(a[0], y0, a[1], nx / l, 0, nz / l, 0, y0, 0, kind, 0, 0, 0), M.v(b[0], y0, b[1], nx / l, 0, nz / l, 0, y0, 0, kind, 0, 0, 0), M.v(b[0], y1, b[1], nx / l, 0, nz / l, 0, y1, 0, kind, 0, 0, 0), M.v(a[0], y1, a[1], nx / l, 0, nz / l, 0, y1, 0, kind, 0, 0, 0)]; M.i.push(v[0], v[2], v[1], v[0], v[3], v[2]); }
    const v = cs.map((c) => M.v(c[0], y1, c[1], 0, 1, 0, 0, y1, 0, kind, 0, 0, 0)); M.i.push(v[0], v[2], v[1], v[0], v[3], v[2]);
  };
  const strip = (p, dirs, off, y0, y1, kind, flip, em) => { // vertical wall following the road
    let a0 = -1, b0 = -1, s = 0;
    for (let k = 0; k < p.length / 3; k++) {
      const [mx, mz, sc] = dirs.m[k], x = p[k * 3] + mz * off * sc, z = p[k * 3 + 2] - mx * off * sc, y = p[k * 3 + 1], f = flip ? -1 : 1; if (k) s += dirs.len[k - 1];
      const a = M.v(x, y + y0, z, mz * f, 0, -mx * f, 0, s, y0, kind, em | 0, 0, 0), b = M.v(x, y + y1, z, mz * f, 0, -mx * f, 0, s, y1, kind, em | 0, 0, 0);
      if (k) flip ? M.i.push(a0, b0, a, a, b0, b) : M.i.push(a0, a, b0, a, b, b0); a0 = a; b0 = b;
    }
  };
  for (const r of [...order, null, ...rest]) {
    if (!r) { major = M.i.length; continue; }
    const p = r.pts, n = p.length / 3, m = [], len = []; let L = 0;
    for (let k = 0; k + 1 < n; k++) { const d = Math.hypot(p[k * 3 + 3] - p[k * 3], p[k * 3 + 5] - p[k * 3 + 2]) || 1e-3; len.push(d); L += d; }
    for (let k = 0; k < n; k++) {
      let ax = 0, az = 0, bx = 0, bz = 0;
      if (k) { ax = (p[k * 3] - p[k * 3 - 3]) / len[k - 1]; az = (p[k * 3 + 2] - p[k * 3 - 1]) / len[k - 1]; }
      if (k < n - 1) { bx = (p[k * 3 + 3] - p[k * 3]) / len[k]; bz = (p[k * 3 + 5] - p[k * 3 + 2]) / len[k]; }
      if (!k) { ax = bx; az = bz; } if (k === n - 1) { bx = ax; bz = az; }
      let mx = ax + bx, mz = az + bz; const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l; m.push([mx, mz, Math.min(1.8, 1 / Math.max(.4, mx * bx + mz * bz))]);
    }
    const dirs = { m, len, L }, hw = roadWidth(r.kind, r.flags) / 2, mid = (n >> 1) * 3, cv = coverAt(t, p[mid], p[mid + 2]), k = r.kind;
    const city = cv === C.urban || cv === C.broadleaf || cv === C.park, e = p.length - 3;
    r.city = city;
    if (k === K.stream || k === K.river) { ribbon(p, hw, -.25, k, 0, dirs); continue; }
    const J0 = k <= 7 && deg.get(key(p, 0)) > 2 ? 4 : 0, J1 = k <= 7 && deg.get(key(p, e)) > 2 ? 8 : 0, lift = .07 + .012 * (10 - Math.min(k, 10));
    const walk = city && k >= 3 && k <= 6 && !(r.flags & TUNNEL);
    if (walk) ribbon(p, hw + 2, .03, K.walk, 0, dirs);
    ribbon(p, hw, lift, k, (r.flags & ONEWAY ? 2 : 0) | J0 | J1, dirs);
    if (k <= 8 || k === 13) { cap(p[e], p[e + 1] + lift - .006, p[e + 2], m[n - 1][0], m[n - 1][1], hw, k); cap(p[0], p[1] + lift - .006, p[2], -m[0][0], -m[0][1], hw, k); }
    if (r.flags & BRIDGE) {
      const o = hw + (walk ? 2 : .5);
      strip(p, dirs, o, -1.5, .95, K.deck, false); strip(p, dirs, -o, -1.5, .95, K.deck, true); strip(p, dirs, o - .3, -.1, .95, K.deck, true); strip(p, dirs, -o + .3, -.1, .95, K.deck, false);
      let s = 0, next = Math.min(20, L / 2);
      for (let q = 0; q + 1 < n; q++) { while (next < s + len[q]) { const f = (next - s) / len[q], x = p[q * 3] + (p[q * 3 + 3] - p[q * 3]) * f, z = p[q * 3 + 2] + (p[q * 3 + 5] - p[q * 3 + 2]) * f, y = p[q * 3 + 1] + (p[q * 3 + 4] - p[q * 3 + 1]) * f; if (x >= 0 && z >= 0 && x <= TILE && z <= TILE) { const g = ground(t, x, z); if (y - g > 3) box(x, g - 2, y - .9, z, m[q][0], m[q][1], .8, hw * .7, K.deck); } next += 32; } s += len[q]; }
    }
    if (r.flags & TUNNEL && k <= 7) {
      const o = hw + .8, T = 6.2; for (const fl of [true, false]) { strip(p, dirs, o, -.2, T, K.tunnel, fl, 1); strip(p, dirs, -o, -.2, T, K.tunnel, fl, 1); }
      let a0, b0, s = 0;
      for (let q = 0; q < n; q++) { if (q) s += len[q - 1]; const [mx, mz, sc] = m[q], w = o * sc, y = p[q * 3 + 1] + T, a = M.v(p[q * 3] + mz * w, y, p[q * 3 + 2] - mx * w, 0, -1, 0, -o, s, 99, K.tunnel, 2, 0, 0), b = M.v(p[q * 3] - mz * w, y, p[q * 3 + 2] + mx * w, 0, -1, 0, o, s, 99, K.tunnel, 2, 0, 0); if (q) M.i.push(a0, a, b0, a, b, b0); a0 = a; b0 = b; }
      // portal faces where the tube meets open road
      for (const [q, dir] of [[0, -1], [n - 1, 1]]) {
        const kk = key(p, q * 3); let open = false; for (const o2 of t.roads) if (o2 !== r && !(o2.flags & TUNNEL) && o2.kind <= 7 && (key(o2.pts, 0) === kk || key(o2.pts, o2.pts.length - 3) === kk)) open = true;
        if (!open || L < 40) continue;
        const mx = m[q][0], mz = m[q][1], x = p[q * 3], y = p[q * 3 + 1], z = p[q * 3 + 2], wide = o + 9, top = T + 5, nx = mx * dir, nz = mz * dir;
        const quad = (u0, u1, y0, y1) => { const P = [[u0, y0], [u1, y0], [u1, y1], [u0, y1]].map(([u, h]) => M.v(x + mz * u + nx * .4, y + h, z - mx * u + nz * .4, nx, 0, nz, u, h, 0, K.deck, 0, 0, 0)); dir > 0 ? M.i.push(P[0], P[1], P[2], P[0], P[2], P[3]) : M.i.push(P[0], P[2], P[1], P[0], P[3], P[2]); dir > 0 ? M.i.push(P[0], P[2], P[1], P[0], P[3], P[2]) : M.i.push(P[0], P[1], P[2], P[0], P[2], P[3]); };
        quad(-wide, -o, -3, top); quad(o, wide, -3, top); quad(-o, o, T, top);
      }
    }
    // guard rails on mountain highways, lamps in town
    if (!(r.flags & (BRIDGE | TUNNEL))) {
      if (k <= 3 && !city && p[1] > 1850) { strip(p, dirs, -hw - .5, .35, .8, K.rail_guard, true); strip(p, dirs, -hw - .5, .35, .8, K.rail_guard, false); }
      if (city && k <= 6 && k !== 1) { const gap = k < 3 ? 48 : 42; let s = 0, nx = 14; for (let q = 0; q + 1 < n; q++) { while (nx < s + len[q]) { const f = (nx - s) / len[q], sd = Math.round(nx / gap) % 2 || k < 3 ? 1 : -1, ox = m[q][1] * (hw + .9) * sd, oz = -m[q][0] * (hw + .9) * sd; lamps.push(p[q * 3] + (p[q * 3 + 3] - p[q * 3]) * f + ox, p[q * 3 + 1] + (p[q * 3 + 4] - p[q * 3 + 1]) * f, p[q * 3 + 2] + (p[q * 3 + 5] - p[q * 3 + 2]) * f + oz, Math.atan2(-ox, -oz)); nx += gap; } s += len[q]; } }
    }
  }
  return { mesh: M.out(), major, lamps: new Float32Array(lamps) };
}

function waterMesh(t) {
  const M = new Mesh();
  for (const w of t.water) { const id = earcut(w.xy, w.holes), o = M.c; for (let i = 0; i < w.ys.length; i++) M.v(w.xy[i * 2], w.ys[i], w.xy[i * 2 + 1], 0, 1, 0, 0, 0, 0, 0, 0, 0, 0); for (let i = 0; i < id.length; i += 3) M.i.push(o + id[i], o + id[i + 1], o + id[i + 2]); }
  // earcut follows ring direction, so make every triangle face up
  for (let i = 0; i < M.i.length; i += 3) { const a = M.i[i] * 3, b = M.i[i + 1] * 3, c = M.i[i + 2] * 3, p = M.p; if ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]) < 0) { const q = M.i[i + 1]; M.i[i + 1] = M.i[i + 2]; M.i[i + 2] = q; } }
  return M.out();
}

// What the building builder needs to know about the streets: the closest one, and any that run underneath
function streets(t) {
  if (t.near) return t.near; const cells = new Map(), put = (x, y, z, k) => { const c = (z >> 5) * 64 + (x >> 5); let l = cells.get(c); if (!l) cells.set(c, l = []); l.push(x, y, z, k); };
  for (const r of t.roads) if (r.kind <= 7) for (let k = 0; k + 3 < r.pts.length; k += 3) { const P = r.pts, d = Math.hypot(P[k + 3] - P[k], P[k + 5] - P[k + 2]), m = Math.max(1, Math.ceil(d / 5)); for (let i = 0; i < m; i++) { const f = i / m; put(P[k] + (P[k + 3] - P[k]) * f, P[k + 1] + (P[k + 4] - P[k + 1]) * f, P[k + 2] + (P[k + 5] - P[k + 2]) * f, r.kind); } }
  const over = (p) => { // the highest road under this outline, or a negative number
    const n = p.length / 2; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, best = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, p[i * 2]); x1 = Math.max(x1, p[i * 2]); z0 = Math.min(z0, p[i * 2 + 1]); z1 = Math.max(z1, p[i * 2 + 1]); }
    for (let a = z0 >> 5; a <= z1 >> 5; a++) for (let c = x0 >> 5; c <= x1 >> 5; c++) { const l = cells.get(a * 64 + c); if (l) for (let k = 0; k < l.length; k += 4) { if (l[k + 3] > 6) continue; const x = l[k], z = l[k + 2]; let q = false; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = p[i * 2 + 1], zj = p[j * 2 + 1]; if (zi > z !== zj > z && x < (p[j * 2] - p[i * 2]) * (z - zi) / (zj - zi) + p[i * 2]) q = !q; } if (q) best = Math.max(best, l[k + 1]); } } return best; };
  const road = (x, z) => { let b = null, bd = 1e9; for (let r = 0; r < 4; r++) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const l = cells.get(((z >> 5) + j) * 64 + (x >> 5) + i); if (l) for (let k = 0; k < l.length; k += 4) { const d = Math.hypot(l[k] - x, l[k + 2] - z) + (l[k + 3] === 7 ? 14 : 0); if (d < bd) { bd = d; b = [l[k], l[k + 2]]; } } } if (b && bd < r * 32) break; } return b; };
  const cap = (b) => Math.hypot(t.tx * TILE + b.cx - RRX, t.tz * TILE + b.cz - RRZ) < 1200;
  return (t.near = { over, road, cap });
}
const blocks = (t) => prep(t, ground, streets(t));

// ---- trees -------------------------------------------------------------------
function trees(t) {
  const G = 256, mask = new Uint8Array(G * G), g = TILE / G, seen = t.tall; // 8 m cells that must stay clear
  const mark = (x, z, r) => { const a = Math.max(0, Math.floor((x - r) / g)), b = Math.min(G - 1, Math.floor((x + r) / g)), c = Math.max(0, Math.floor((z - r) / g)), d = Math.min(G - 1, Math.floor((z + r) / g)); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) mask[j * G + i] = 1; };
  for (const r of t.roads) { if (r.flags & TUNNEL) continue; const p = r.pts, w = roadWidth(r.kind, r.flags) / 2 + (r.kind < 3 ? 8 : r.kind < 9 ? 3 : 0); for (let k = 0; k + 3 < p.length; k += 3) { const d = Math.hypot(p[k + 3] - p[k], p[k + 5] - p[k + 2]), n = Math.ceil(d / 6); for (let i = 0; i <= n; i++) mark(p[k] + (p[k + 3] - p[k]) * i / n, p[k + 2] + (p[k + 5] - p[k + 2]) * i / n, w); } }
  for (const b of t.buildings) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const p = b.pts; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } for (let j = Math.max(0, Math.floor(z0 / g)); j <= Math.min(G - 1, Math.floor(z1 / g)); j++) for (let i = Math.max(0, Math.floor(x0 / g)); i <= Math.min(G - 1, Math.floor(x1 / g)); i++) mask[j * G + i] = 1; }
  const wx = t.tx * TILE, wz = t.tz * TILE, CN = 8, cells = Array.from({ length: CN * CN * 2 }, () => []), far = [[], []];
  const add = (x, z, sp, sc, r, gr, b, farKeep) => {
    if (x < 0 || z < 0 || x >= TILE || z >= TILE) return; const y = ground(t, x, z), rot = hash2(x * 13 + wx, z * 17 + wz), rec = [x, y - .3, z, sc, r, gr, b, rot * 255 | 0];
    cells[(Math.floor(z / TILE * CN) * CN + Math.floor(x / TILE * CN)) * 2 + sp].push(rec); if (farKeep) far[sp].push(rec);
  };
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    if (mask[j * G + i]) continue; const h1 = hash2(wx + i * 3 + 7, wz + j * 5 + 3), h2 = hash2(wx + i * 11 + 1, wz + j * 7 + 9), h3 = hash2(wx - i * 5, wz + j * 13), x = (i + h1) * g, z = (j + h2) * g, c = coverAt(t, x, z), X = wx + x, Z = wz + z, alt = t.h[Math.round(z / STEP) * V + Math.round(x / STEP)], keep = h3 < .13;
    let dens = 0, sp = 0; const cl = vnoise(X / 60, Z / 60);
    if (c === C.conifer) dens = .62 + cl * .5; else if (c === C.broadleaf) { dens = .4; sp = 1; } else if (c === C.urban) { dens = alt > 2200 ? .1 : .05; sp = alt > 2200 ? 0 : 1; } else if (c === C.shrub) dens = .12; else if (c === C.grass && alt > 1900 && alt < 3400) dens = cl > .74 ? .2 : .012; else if (c === C.wet) { dens = .1; sp = 1; }
    if (seen && c !== C.conifer && c !== C.broadleaf) continue; // the survey knows every tree here
    if (h3 > dens) continue;
    if (c === C.conifer && alt > 2350 && alt < 3150 && vnoise(X / 330 + 9, Z / 330) > .66) sp = 1; // aspen groves
    const s = hash2(i * 31 + wx, j * 37 + wz), v = .82 + s * .36;
    if (sp === 0) { const stunt = Math.max(.35, Math.min(1, (3580 - alt) / 260)), pond = alt < 2350; add(x, z, 0, (pond ? 8 : 9.5) * (.62 + s * .75) * stunt, (pond ? 86 : 58) * v, (pond ? 104 : 88) * v, (pond ? 62 : 66) * v, keep); }
    else { const asp = alt > 2300; add(x, z, 1, (asp ? 9 : 8) * (.65 + s * .6), asp ? 0 : 104 * v, asp ? 100 * v : 130 * v, asp ? 0 : 58 * v, keep); }
  }
  if (seen) { // real trees with real heights; the few that stand in the road step aside
    const F = 1024, road = new Uint8Array(F * F), put = (x, z, r) => { const c = r / 2, a = x / 2, b = z / 2; for (let j = Math.max(0, Math.floor(b - c)); j <= Math.min(F - 1, b + c); j++) for (let i = Math.max(0, Math.floor(a - c)); i <= Math.min(F - 1, a + c); i++) if ((i + .5 - a) ** 2 + (j + .5 - b) ** 2 < c * c) road[j * F + i] = 1; };
    for (const r of t.roads) { if (r.flags & TUNNEL || r.kind === K.stream) continue; const p = r.pts, w = roadWidth(r.kind, r.flags) / 2 + 1.4; for (let k = 0; k + 3 < p.length; k += 3) { const d = Math.hypot(p[k + 3] - p[k], p[k + 5] - p[k + 2]), n = Math.ceil(d / 2.5); for (let i = 0; i <= n; i++) put(p[k] + (p[k + 3] - p[k]) * i / n, p[k + 2] + (p[k + 5] - p[k + 2]) * i / n, w); } }
    for (let i = 0; i < seen.n; i++) {
      let x = seen.x[i] / 16, z = seen.z[i] / 16; const a = Math.min(F - 1, x >> 1), b = Math.min(F - 1, z >> 1);
      if (road[b * F + a]) { let d = 1e9, X = 0, Z = 0; for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) { const q = u * u + v * v; if (q < d && a + u >= 0 && b + v >= 0 && a + u < F && b + v < F && !road[(b + v) * F + a + u]) { d = q; X = u; Z = v; } } if (d > 14) continue; x += X * 2; z += Z * 2; }
      const s = hash2(x * 9 + wx, z * 7 + wz), v = .8 + s * .4, high = t.h[Math.round(z / STEP) * V + Math.round(x / STEP)] > 2250, con = high ? s > .28 : s > .84, h = Math.min(26, Math.max(2.6, seen.h[i] / 5)); add(x, z, con ? 0 : 1, h, con ? 60 * v : high ? 0 : 104 * v, con ? 90 * v : high ? 100 * v : 132 * v, con ? 68 * v : high ? 0 : 58 * v, h > 8 ? i % 3 === 0 : i % 7 === 0);
    }
  } else { const tr = t.trees; for (let i = 0; i < tr.length; i += 2) { const s = hash2(tr[i] * 9 + wx, tr[i + 1] * 7 + wz), v = .8 + s * .4, con = s > .86; add(tr[i], tr[i + 1], con ? 0 : 1, (con ? 8 : 6.6) * (.7 + s * .6), con ? 62 * v : 104 * v, con ? 92 * v : 132 * v, con ? 68 * v : 58 * v, i % 6 === 0); } }
  const pack = (a) => { const p = new Float32Array(a.length * 4), q = new Uint8Array(a.length * 4); let lo = 1e9, hi = -1e9; a.forEach((r, i) => { p.set(r.slice(0, 4), i * 4); q.set(r.slice(4).map((v) => Math.min(255, v)), i * 4); lo = Math.min(lo, r[1]); hi = Math.max(hi, r[1] + 16); }); return { p, q, lo, hi, n: a.length }; };
  for (const c of cells) c.sort((a, b) => a[7] - b[7]);
  return { cells: cells.map((c) => c.length ? pack(c) : null), far: far.map((f) => f.length ? pack(f) : null) };
}

// 32 x 32 lookup grids so the game can find roads and buildings without searching
function grids(t, L, S) {
  const G = 32, s = TILE / G, cl = (v) => Math.max(0, Math.min(G - 1, Math.floor(v / s))), R = Array.from({ length: G * G }, () => []), B = Array.from({ length: G * G }, () => []);
  for (let i = 0; i < L.kind.length; i++) { const w = roadWidth(L.kind[i], L.flags[i]) / 2 + 3; for (let k = L.off[i]; k + 1 < L.off[i + 1]; k++) { const a = k * 3, p = L.pts; for (let z = cl(Math.min(p[a + 2], p[a + 5]) - w); z <= cl(Math.max(p[a + 2], p[a + 5]) + w); z++) for (let x = cl(Math.min(p[a], p[a + 3]) - w); x <= cl(Math.max(p[a], p[a + 3]) + w); x++) R[z * G + x].push(i, k); } }
  const f = S.feet; for (let i = 0; i < S.base.length; i++) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = S.off[i]; k < S.off[i + 1]; k++) { x0 = Math.min(x0, f[k * 2]); x1 = Math.max(x1, f[k * 2]); z0 = Math.min(z0, f[k * 2 + 1]); z1 = Math.max(z1, f[k * 2 + 1]); } for (let z = cl(z0 - 4); z <= cl(z1 + 4); z++) for (let x = cl(x0 - 4); x <= cl(x1 + 4); x++) B[z * G + x].push(i); }
  const flat = (a) => { const o = new Uint32Array(G * G + 1); let n = 0; a.forEach((l, i) => { o[i] = n; n += l.length; }); o[G * G] = n; const d = new Uint32Array(n); a.forEach((l, i) => d.set(l, o[i])); return { o, d }; };
  return { gr: flat(R), gb: flat(B) };
}
// Small pictures travel as WebP inside the tile
const boards = {};
async function picture(b, n, ch) {
  if (!b?.byteLength) return null; const im = await createImageBitmap(new Blob([b], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), g = boards[n] ||= new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); im.close();
  const d = g.getImageData(0, 0, n, n).data; if (ch === 4) return new Uint8Array(d.buffer); const o = new Uint8Array(n * n); for (let i = 0; i < o.length; i++) o[i] = d[i * 4]; return o;
}
function shrink(d, n, ch) { // the picture followed by its half, quarter, eighth and so on
  const all = [d]; let size = d.length; for (let s = n, q = d; s > 1; s >>= 1) {
    const m = s >> 1, o = new Uint8Array(m * m * ch), A = new Int32Array(m), F = new Float32Array(m); for (let i = 0; i < m; i++) { const c = (i + .5) * s / m - .5; A[i] = Math.floor(c); F[i] = c - A[i]; }
    for (let j = 0, k = 0; j < m; j++) { const a = A[j] * s, b = a + s, v = F[j]; for (let i = 0; i < m; i++) { const x = A[i], u = F[i]; for (let c = 0; c < ch; c++) { const e = (a + x) * ch + c, f = (b + x) * ch + c; o[k++] = (q[e] * (1 - u) + q[e + ch] * u) * (1 - v) + (q[f] * (1 - u) + q[f + ch] * u) * v + .5; } } }
    all.push(o); size += o.length; q = o; }
  const r = new Uint8Array(size); let p = 0; for (const o of all) { r.set(o, p); p += o.length; } return r;
}
const paint = async (t) => { const [rgb, pave] = await Promise.all([picture(t.pic, 260, 4), picture(t.pave, 515, 1)]); return rgb && { rgb: shrink(rgb, 260, 4), pave: pave && shrink(pave, 515, 1) }; };

async function content(m) {
  const t = await tile(m.x, m.z), B = blocks(t), pic = await paint(t).catch(() => null);
  const roads = roadMesh(t), water = waterMesh(t), big = bigMesh(t, B), tr = trees(t), bld = solids(B);
  // flat copies of the road lines for driving, traffic and people
  const n = t.roads.length, kind = new Uint8Array(n), flags = new Uint8Array(n), name = new Uint16Array(n), off = new Uint32Array(n + 1); let c = 0; t.roads.forEach((r, i) => { kind[i] = r.kind; flags[i] = r.flags | (r.city ? 8 : 0); name[i] = r.name; off[i] = c; c += r.pts.length / 3; }); off[n] = c;
  const pts = new Float32Array(c * 3); t.roads.forEach((r, i) => pts.set(r.pts, off[i] * 3));
  const sig = new Float32Array(t.signals.length / 2 * 3); for (let i = 0; i < sig.length / 3; i++) { sig[i * 3] = t.signals[i * 2]; sig[i * 3 + 1] = ground(t, t.signals[i * 2], t.signals[i * 2 + 1]); sig[i * 3 + 2] = t.signals[i * 2 + 1]; }
  const lines = { kind, flags, name, off, pts, names: t.names }, small = new Uint16Array(16); for (const b of B) if (!b.big) small[((b.cell & 7) >> 1) + (b.cell >> 4) * 4]++;
  const lakes = t.water.map((w) => { let a = 1e9, b = -1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < w.ys.length; i++) { a = Math.min(a, w.ys[i]); b = Math.max(b, w.ys[i]); const x = w.xy[i * 2], z = w.xy[i * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return [a, b, x0, z0, x1, z1]; }).filter((q) => q[1] - q[0] < .6 && Math.min(q[4] - q[2], q[5] - q[3]) > 25);
  return { lakes, roads, water, big, bld, small, trees: tr, lines, ...grids(t, lines, bld), cover: t.c.slice(), signals: sig, pic };
}
const part = async (m) => { const t = await tile(m.x, m.z), B = blocks(t); return { mesh: m.type === 'chunk' ? chunkMesh(t, B, m.c) : m.type === 'cell' ? cellMesh(t, B, m.c) : oneMesh(t, B, m.c) }; };
// every rock as a mesh: grid points nudged about so that no rows show, each square split along its flatter diagonal
async function rocks() {
  return decodeRocks(await fetchGz(base + 'rocks.bin.gz')).map((r) => {
    const { i, j, w, h, q } = r, id = new Int32Array(w * h).fill(-1), P = [], I = [], at = (a, b) => (a < 0 || b < 0 || a >= w || b >= h ? 0 : q[b * w + a]), y0 = 1400 + Math.min(...q.filter((v) => v)) / 16; let n = 0;
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { if (!at(a, b)) continue; const e = at(a - 1, b) && at(a + 1, b) && at(a, b - 1) && at(a, b + 1) ? 2.6 : 0; id[b * w + a] = n++; P.push((a + (hash2(a + i, b + j) - .5) * e / 4) * 4, 1400 + at(a, b) / 16 - y0, (b + (hash2(b + j, a + i + 77) - .5) * e / 4) * 4); }
    for (let b = 0; b + 1 < h; b++) for (let a = 0; a + 1 < w; a++) { const k = b * w + a, A = id[k], B = id[k + 1], C = id[k + w], D = id[k + w + 1]; if (Math.min(A, B, C, D) < 0) continue; Math.abs(q[k] - q[k + w + 1]) < Math.abs(q[k + 1] - q[k + w]) ? I.push(A, C, D, A, D, B) : I.push(A, C, B, B, C, D); }
    const N = new Float32Array(n * 3); for (let k = 0; k < I.length; k += 3) { const [a, b, c] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const o of [a, b, c]) { N[o] += x; N[o + 1] += y; N[o + 2] += z; } }
    const nor = new Int8Array(n * 4); for (let k = 0; k < n; k++) { const l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) || 1; for (let c = 0; c < 3; c++) nor[k * 4 + c] = N[k * 3 + c] / l * 127; } return { ...r, y: y0, pos: Float32Array.from(P), nor, idx: n < 65536 ? Uint16Array.from(I) : Uint32Array.from(I) };
  });
}
const JOBS = { rocks, node, tile: content, chunk: part, cell: part, one: part, repaint: async (m) => ({ pic: await paint(await tile(m.x, m.z)) }) };

function buffers(o, s = new Set()) { if (o && typeof o === 'object') { if (ArrayBuffer.isView(o)) { if (o.buffer.byteLength) s.add(o.buffer); } else for (const k in o) buffers(o[k], s); } return s; }
self.onmessage = async (e) => {
  const m = e.data; if (m.type === 'init') { base = m.base; return; }
  try { const r = await JOBS[m.type](m); self.postMessage({ id: m.id, ok: true, r }, [...buffers(r)]); } catch (err) { self.postMessage({ id: m.id, ok: false, err: String(err && err.stack || err) }); }
};
