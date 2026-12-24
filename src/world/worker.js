import earcut from 'earcut';
import { TILE, N, V, STEP, TX, TZ, K, BRIDGE, TUNNEL, ONEWAY, C, roadWidth, fetchGz, decodeNode, decodeTile, hash2, vnoise } from './format.js';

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
  const tgt = new Float32Array(W * W), wgt = new Float32Array(W * W), size = (W - 1) * step;
  for (const { roads, dx, dz } of list) for (const r of roads) {
    if (r.flags & (BRIDGE | TUNNEL)) continue;
    const st = r.kind === K.stream || r.kind === K.river, hw = roadWidth(r.kind, r.flags) / 2 + (r.kind >= 3 && r.kind <= 6 ? 2 : r.kind < 3 ? 1.5 : 0);
    const r0 = st ? hw * .6 : hw + step * .8, r1 = st ? hw + 3 + step : r0 + 5 + step * 1.2 + (r.kind < 3 ? 5 : 0), p = r.pts, drop = st ? (r.kind === K.river ? 1.6 : .9) : .3;
    for (let k = 0; k + 3 < p.length; k += 3) {
      const ax = p[k] + dx - ox, az = p[k + 2] + dz - oz, bx = p[k + 3] + dx - ox, bz = p[k + 5] + dz - oz;
      const x0 = Math.min(ax, bx) - r1, x1 = Math.max(ax, bx) + r1, z0 = Math.min(az, bz) - r1, z1 = Math.max(az, bz) + r1;
      if (x1 < 0 || z1 < 0 || x0 > size || z0 > size) continue;
      const i0 = Math.max(0, Math.ceil(x0 / step)), i1 = Math.min(W - 1, Math.floor(x1 / step)), j0 = Math.max(0, Math.ceil(z0 / step)), j1 = Math.min(W - 1, Math.floor(z1 / step));
      const ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1e-6, ay = p[k + 1], ey = p[k + 4] - ay;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const qx = i * step - ax, qz = j * step - az; let t = (qx * ex + qz * ez) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(qx - ex * t, qz - ez * t); if (d > r1) continue;
        let w = 1 - (d - r0) / (r1 - r0); w = w > 1 ? 1 : w; const o = j * W + i, y = ay + ey * t - drop;
        if (st) { const h = H[o]; H[o] = Math.min(h, h + (y - h) * w); continue; }
        w = w * w * (3 - 2 * w);
        if (w > wgt[o] + .001) { wgt[o] = w; tgt[o] = y; } else if (w > .98 && wgt[o] > .98 && y < tgt[o]) tgt[o] = y;
      }
    }
  }
  for (let o = 0; o < H.length; o++) if (wgt[o]) H[o] += (tgt[o] - H[o]) * wgt[o];
}

// ---- terrain nodes ---------------------------------------------------------
// r, g, b, how much the season can tint it
const COL = [[186, 160, 88, 1], [86, 92, 58, .35], [140, 134, 78, .8], [205, 172, 96, .9], [168, 160, 122, .3], [156, 138, 126, 0], [236, 238, 246, 0], [96, 122, 112, 0],
  [126, 142, 84, .7], [158, 142, 98, .7], [158, 164, 88, .8], [122, 150, 74, .6], [84, 80, 84, 0], [170, 138, 104, .2], [118, 134, 76, .6], [190, 180, 168, 0]];
const FAR = COL.map((c) => c.slice()); FAR[1] = [50, 72, 56, .1]; FAR[14] = [98, 116, 66, .5]; FAR[4] = [160, 148, 134, .2];

const RRX = 108532, RRZ = 32706; // Red Rocks, where the hogback turns red
function nodeGeometry(lv, H, W, cov, step, wx, wz, holes) {
  // H is W*W with a one cell margin so normals match across neighbours
  const S = 4 * V, nv = V * V + S, pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint8Array(nv * 4), out = new Float32Array(V * V);
  let lo = 1e9, hi = -1e9; const pal = lv >= 0 ? FAR : COL, tmp = [0, 0, 0, 0];
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const o = (j + 1) * W + i + 1, k = j * V + i, h = H[o]; out[k] = h; if (h < lo) lo = h; if (h > hi) hi = h;
    pos[k * 3] = i * step; pos[k * 3 + 1] = h; pos[k * 3 + 2] = j * step;
    const nx = (H[o - 1] - H[o + 1]) / (2 * step), nz = (H[o - W] - H[o + W]) / (2 * step), l = 1 / Math.hypot(nx, 1, nz);
    nor[k * 4] = nx * l * 127; nor[k * 4 + 1] = l * 127; nor[k * 4 + 2] = nz * l * 127;
    cov(i, j, tmp, pal);
    const slope = 1 - l, x = wx + i * step, z = wz + j * step;
    let rk = (slope - .24) / .16; rk = rk < 0 ? 0 : rk > 1 ? 1 : rk; let R = pal[5]; const rr = Math.min(1, Math.max(0, 1.25 - Math.hypot((x - RRX) / 1300, (z - RRZ) / 4200))); if (rr > 0) { R = [R[0] + (176 - R[0]) * rr, R[1] + (100 - R[1]) * rr, R[2] + (72 - R[2]) * rr]; rk = Math.min(1, rk * (1 + rr) + rr * .35 * vnoise(x / 60, z / 90)); }
    const g = .9 + .2 * vnoise(x / 31, z / 31) + (lv < 2 ? .1 * (hash2(x, z) - .5) : 0) + .14 * (vnoise(x / 240, z / 240) - .5);
    for (let q = 0; q < 3; q++) col[k * 4 + q] = Math.min(255, (tmp[q] + (R[q] - tmp[q]) * rk) * g);
    col[k * 4 + 3] = tmp[3] * (1 - rk) * 255;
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
    index = new Uint16Array(idx);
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
    const cov = (i, j, o, pal) => { const c = pal[d.c[j * V + i]]; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = c[3]; };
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
  const cov = (i, j, o, pal) => {
    const gx = (ox + i * step) / STEP, gz = (oz + j * step) / STEP;
    if (lv === 0) { const c = pal[t.c[gz * V + gx]]; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = c[3]; return; }
    const jx = (hash2(wx + ox + i * step, wz + oz + j * step) - .5) * .5, a = Math.min(N - 1e-4, Math.max(0, gx + jx)), b = Math.min(N - 1e-4, Math.max(0, gz + jx)), q = Math.floor(a), r = Math.floor(b), u = a - q, v = b - r, k = r * V + q;
    const c0 = pal[t.c[k]], c1 = pal[t.c[k + 1]], c2 = pal[t.c[k + V]], c3 = pal[t.c[k + V + 1]];
    for (let n = 0; n < 4; n++) o[n] = (c0[n] * (1 - u) + c1[n] * u) * (1 - v) + (c2[n] * (1 - u) + c3[n] * u) * v;
  };
  return nodeGeometry(lv, H, W, cov, step, wx + ox, wz + oz, holes);
}

// ---- mesh builder ------------------------------------------------------------
class Mesh {
  constructor() { this.p = []; this.n = []; this.a = []; this.b = []; this.i = []; this.c = 0; }
  v(x, y, z, nx, ny, nz, a0, a1, a2, b0, b1, b2, b3) { this.p.push(x, y, z); this.n.push(nx * 127, ny * 127, nz * 127, 0); this.a.push(a0, a1, a2); this.b.push(b0, b1, b2, b3); return this.c++; }
  out() { return { pos: new Float32Array(this.p), nor: new Int8Array(this.n), a: new Float32Array(this.a), b: new Uint8Array(this.b), idx: new Uint32Array(this.i) }; }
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
  const o = M.out(); o.major = major; o.lamps = new Float32Array(lamps); return o;
}

function waterMesh(t) {
  const M = new Mesh();
  for (const w of t.water) { const id = earcut(w.xy, w.holes), o = M.c; for (let i = 0; i < w.ys.length; i++) M.v(w.xy[i * 2], w.ys[i], w.xy[i * 2 + 1], 0, 1, 0, 0, 0, 0, 0, 0, 0, 0); for (let i = 0; i < id.length; i += 3) M.i.push(o + id[i], o + id[i + 1], o + id[i + 2]); }
  // earcut follows ring direction, so make every triangle face up
  for (let i = 0; i < M.i.length; i += 3) { const a = M.i[i] * 3, b = M.i[i + 1] * 3, c = M.i[i + 2] * 3, p = M.p; if ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]) < 0) { const q = M.i[i + 1]; M.i[i + 1] = M.i[i + 2]; M.i[i + 2] = q; } }
  return M.out();
}

const HOUSE = [[214, 196, 170], [188, 160, 130], [168, 96, 74], [198, 184, 160], [150, 138, 126], [226, 214, 196], [138, 150, 150], [176, 128, 96]];
const CHALET = [[124, 82, 56], [148, 100, 66], [104, 74, 56], [166, 122, 82], [92, 88, 84], [134, 96, 72]];
const VICT = [[196, 108, 92], [116, 156, 168], [226, 196, 122], [146, 168, 130], [212, 164, 150], [240, 228, 206], [112, 122, 160]];
const ROOFS = [[110, 92, 84], [92, 84, 86], [128, 100, 84], [86, 92, 98], [142, 122, 106]];
const BIG = [[190, 178, 162], [204, 190, 170], [170, 116, 92], [178, 176, 172], [216, 206, 190], [150, 134, 122]];
const GLASS = [[112, 140, 158], [92, 118, 138], [140, 156, 160], [120, 110, 112], [156, 170, 172], [84, 100, 120]];
function buildingMeshes(t) {
  const big = new Mesh(), small = new Mesh(), feet = [], base = [], top = [], off = [0];
  const wall = (M, ax, az, bx, bz, y0, y1, col, ty, seed) => {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < .2) return; const nx = -dz / L, nz = dx / L, H = y1 - y0;
    const v = [M.v(ax, y0, az, nx, 0, nz, 0, 0, seed, ...col, ty), M.v(bx, y0, bz, nx, 0, nz, L, 0, seed, ...col, ty), M.v(bx, y1, bz, nx, 0, nz, L, H, seed, ...col, ty), M.v(ax, y1, az, nx, 0, nz, 0, H, seed, ...col, ty)];
    M.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
  };
  // buildings that real roads pass through (portals, skyways) are lifted clear of the traffic
  const cellsR = new Map(); for (const r of t.roads) if (r.kind <= 6) for (let k = 0; k + 3 < r.pts.length; k += 3) { const P = r.pts, d = Math.hypot(P[k + 3] - P[k], P[k + 5] - P[k + 2]), m = Math.max(1, Math.ceil(d / 5)); for (let i = 0; i < m; i++) { const f = i / m, x = P[k] + (P[k + 3] - P[k]) * f, z = P[k + 2] + (P[k + 5] - P[k + 2]) * f, c = (z >> 5) * 64 + (x >> 5); let l = cellsR.get(c); if (!l) cellsR.set(c, l = []); l.push(x, P[k + 1] + (P[k + 4] - P[k + 1]) * f, z); } }
  const under = (p, n) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, best = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, p[i * 2]); x1 = Math.max(x1, p[i * 2]); z0 = Math.min(z0, p[i * 2 + 1]); z1 = Math.max(z1, p[i * 2 + 1]); } for (let a = z0 >> 5; a <= z1 >> 5; a++) for (let b = x0 >> 5; b <= x1 >> 5; b++) { const l = cellsR.get(a * 64 + b); if (l) for (let k = 0; k < l.length; k += 3) { const x = l[k], z = l[k + 2]; let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = p[i * 2 + 1], zj = p[j * 2 + 1]; if (zi > z !== zj > z && x < (p[j * 2] - p[i * 2]) * (z - zi) / (zj - zi) + p[i * 2]) c = !c; } if (c) best = Math.max(best, l[k + 1]); } } return best; };
  for (let q = 0; q < t.buildings.length; q++) {
    const b = t.buildings[q]; let p = b.pts; const n = p.length / 2; let A = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
    if (A > 0) { const r = new Float32Array(p.length); for (let i = 0; i < n; i++) { r[i * 2] = p[(n - 1 - i) * 2]; r[i * 2 + 1] = p[(n - 1 - i) * 2 + 1]; } p = b.pts = r; } A = Math.abs(A) / 2;
    let lo = 1e9, hi = -1e9; const cl = (v) => Math.min(TILE, Math.max(0, v));
    for (let i = 0; i < n; i++) { const g = ground(t, cl(p[i * 2]), cl(p[i * 2 + 1])); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    const s = hash2(t.tx * 977 + q, t.tz * 631 + q * 3), s2 = hash2(q * 5 + 1, t.tx * 7 + t.tz), alt = lo > 2150, over = under(p, n); if (over > 0) lo = Math.max(lo, over + 6.8);
    const H = Math.hypot(t.tx * TILE + p[0] - RRX, t.tz * TILE + p[1] - RRZ) < 1200 ? Math.min(b.h, 5) : b.h, y0 = over > 0 ? lo : lo - .6, y1 = H < b.h || hi - lo > 14 ? lo + H + 1 : Math.max((lo + hi) / 2 + H, hi + 2);
    feet.push(...p); off.push(feet.length / 2); base.push(lo); top.push(y1);
    const isBig = H > 11 || A > 700, M = isBig ? big : small; let col, ty = 1;
    const pick = (a, r) => a[Math.floor(r * a.length)];
    if (b.type === 0) col = pick(alt ? (A < 260 && s2 > .72 ? VICT : CHALET) : HOUSE, s);
    else if (b.type === 2) { col = pick(alt ? CHALET : HOUSE, s); ty = 0; }
    else if (H > 45 && s > .3) { col = pick(GLASS, s2); ty = 3; }
    else if (b.type === 6 || b.type === 5) { col = [196, 188, 178]; ty = 4; }
    else { col = alt && s < .7 ? pick(s2 > .5 ? CHALET : VICT, s) : pick(BIG, s); ty = 2; }
    if (b.type === 9) ty = 5;
    const j = .92 + s2 * .16; col = col.map((c) => Math.min(255, c * j));
    const gable = b.box && n === 4 && (b.type === 0 || b.type === 2 || alt && A < 900) && H < 13;
    if (gable) {
      const l0 = Math.hypot(p[2] - p[0], p[3] - p[1]), l1 = Math.hypot(p[4] - p[2], p[5] - p[3]), o = l0 >= l1 ? 0 : 1, P = (i) => { const k = ((i + o) % 4) * 2; return [p[k], p[k + 1]]; };
      const [a, b2, c, d] = [P(0), P(1), P(2), P(3)], w = Math.min(l0, l1), rise = Math.min(w * (alt ? .42 : .28), H * .8), ye = y1 - rise * .75, yr = ye + rise, rc = pick(ROOFS, s2), seed = s * 97;
      wall(M, ...a, ...b2, y0, ye, col, ty, seed); wall(M, ...b2, ...c, y0, ye, col, ty, seed); wall(M, ...c, ...d, y0, ye, col, ty, seed); wall(M, ...d, ...a, y0, ye, col, ty, seed);
      const r0 = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], r1 = [(b2[0] + c[0]) / 2, (b2[1] + c[1]) / 2], L = Math.max(l0, l1), ux = (b2[0] - a[0]) / L, uz = (b2[1] - a[1]) / L, vx = (d[0] - a[0]) / w, vz = (d[1] - a[1]) / w, ov = .5, dr = ov * rise / (w / 2);
      const tri = (x, y, z, nx, nz) => { const v = [M.v(x[0], ye, x[1], nx, 0, nz, 0, 0, seed, ...col, 0), M.v(y[0], ye, y[1], nx, 0, nz, 0, 0, seed, ...col, 0), M.v(z[0], yr, z[1], nx, 0, nz, 0, 0, seed, ...col, 0)]; M.i.push(...v); };
      tri(d, a, r0, -ux, -uz); tri(b2, c, r1, ux, uz);
      const nl = Math.hypot(rise, w / 2), ny = w / 2 / nl, nh = rise / nl;
      const slope = (e0, e1, sx, sz) => { const E = (e, s3) => [e[0] + sx * ov + ux * ov * s3, ye - dr, e[1] + sz * ov + uz * ov * s3], R = (e, s3) => [e[0] + ux * ov * s3, yr, e[1] + uz * ov * s3]; const q4 = sx * vx + sz * vz < 0 ? [E(e0, -1), E(e1, 1), R(r1, 1), R(r0, -1)] : [E(e0, 1), E(e1, -1), R(r0, -1), R(r1, 1)]; const v = q4.map((k) => M.v(...k, sx * nh, ny, sz * nh, 0, 0, seed, ...rc, 0)); M.i.push(v[0], v[1], v[2], v[0], v[2], v[3]); };
      slope(a, b2, -vx, -vz); slope(c, d, vx, vz);
    } else {
      const seed = s * 97, par = isBig && ty !== 5 ? .9 : .4;
      for (let i = 0; i < n; i++) { const k = (i + 1) % n; wall(M, p[i * 2], p[i * 2 + 1], p[k * 2], p[k * 2 + 1], y0, y1 + par, col, ty, seed); }
      const id = earcut(p), o = M.c, rc = ty === 3 ? [120, 116, 116] : [168, 158, 150].map((c) => c * (.85 + s2 * .25));
      for (let i = 0; i < n; i++) M.v(p[i * 2], y1, p[i * 2 + 1], 0, 1, 0, 0, 0, 0, ...rc, 0);
      for (let i = 0; i < id.length; i += 3) { const a = id[i], b3 = id[i + 1], c = id[i + 2], cr2 = (p[b3 * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]) - (p[b3 * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]); cr2 > 0 ? M.i.push(o + a, o + b3, o + c) : M.i.push(o + a, o + c, o + b3); }
      if (H > 60) { // plant room and a setback cap for towers
        let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += p[i * 2] / n; cz += p[i * 2 + 1] / n; } const f = .55, y2 = y1 + 5 + s * 8, q5 = []; for (let i = 0; i < n; i++) q5.push(cx + (p[i * 2] - cx) * f, cz + (p[i * 2 + 1] - cz) * f);
        for (let i = 0; i < n; i++) { const k = (i + 1) % n; wall(M, q5[i * 2], q5[i * 2 + 1], q5[k * 2], q5[k * 2 + 1], y1, y2, col, 0, seed); }
        const o2 = M.c; for (let i = 0; i < n; i++) M.v(q5[i * 2], y2, q5[i * 2 + 1], 0, 1, 0, 0, 0, 0, ...rc, 0); for (let i = 0; i < id.length; i += 3) M.i.push(o2 + id[i], o2 + id[i + 2], o2 + id[i + 1], o2 + id[i], o2 + id[i + 1], o2 + id[i + 2]);
      }
    }
  }
  return { big: big.out(), small: small.out(), feet: new Float32Array(feet), off: new Uint32Array(off), base: new Float32Array(base), top: new Float32Array(top) };
}

// ---- trees -------------------------------------------------------------------
function trees(t) {
  const G = 256, mask = new Uint8Array(G * G), g = TILE / G; // 8 m cells that must stay clear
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
    if (h3 * 1.0 > dens) continue;
    if (c === C.conifer && alt > 2350 && alt < 3150 && vnoise(X / 330 + 9, Z / 330) > .66) sp = 1; // aspen groves
    const s = hash2(i * 31 + wx, j * 37 + wz), v = .82 + s * .36;
    if (sp === 0) { const stunt = Math.max(.35, Math.min(1, (3580 - alt) / 260)), pond = alt < 2350; add(x, z, 0, (pond ? 8 : 9.5) * (.62 + s * .75) * stunt, (pond ? 86 : 58) * v, (pond ? 104 : 88) * v, (pond ? 62 : 66) * v, keep); }
    else { const asp = alt > 2300; add(x, z, 1, (asp ? 9 : 8) * (.65 + s * .6), asp ? 0 : 104 * v, asp ? 100 * v : 130 * v, asp ? 0 : 58 * v, keep); }
  }
  const tr = t.trees; for (let i = 0; i < tr.length; i += 2) { const s = hash2(tr[i] * 9 + wx, tr[i + 1] * 7 + wz), v = .8 + s * .4, con = s > .86; add(tr[i], tr[i + 1], con ? 0 : 1, (con ? 8 : 6.6) * (.7 + s * .6), con ? 62 * v : 104 * v, con ? 92 * v : 132 * v, con ? 68 * v : 58 * v, i % 6 === 0); }
  const pack = (a) => { const p = new Float32Array(a.length * 4), q = new Uint8Array(a.length * 4); let lo = 1e9, hi = -1e9; a.forEach((r, i) => { p.set(r.slice(0, 4), i * 4); q.set(r.slice(4).map((v) => Math.min(255, v)), i * 4); lo = Math.min(lo, r[1]); hi = Math.max(hi, r[1] + 16); }); return { p, q, lo, hi, n: a.length }; };
  for (const c of cells) c.sort((a, b) => a[7] - b[7]);
  return { cells: cells.map((c) => c.length ? pack(c) : null), far: far.map((f) => f.length ? pack(f) : null) };
}

async function content(m) {
  const t = await tile(m.x, m.z);
  const roads = roadMesh(t), water = waterMesh(t), b = buildingMeshes(t), tr = trees(t);
  // flat copies of the road lines for driving, traffic and people
  const n = t.roads.length, kind = new Uint8Array(n), flags = new Uint8Array(n), name = new Uint16Array(n), off = new Uint32Array(n + 1); let c = 0; t.roads.forEach((r, i) => { kind[i] = r.kind; flags[i] = r.flags | (r.city ? 8 : 0); name[i] = r.name; off[i] = c; c += r.pts.length / 3; }); off[n] = c;
  const pts = new Float32Array(c * 3); t.roads.forEach((r, i) => pts.set(r.pts, off[i] * 3));
  const sig = new Float32Array(t.signals.length / 2 * 3); for (let i = 0; i < sig.length / 3; i++) { sig[i * 3] = t.signals[i * 2]; sig[i * 3 + 1] = ground(t, t.signals[i * 2], t.signals[i * 2 + 1]); sig[i * 3 + 2] = t.signals[i * 2 + 1]; }
  return { roads, water, big: b.big, small: b.small, bld: { feet: b.feet, off: b.off, base: b.base, top: b.top }, trees: tr, lines: { kind, flags, name, off, pts, names: t.names }, cover: t.c.slice(), signals: sig };
}

function buffers(o, s = new Set()) { if (o && typeof o === 'object') { if (ArrayBuffer.isView(o)) { if (o.buffer.byteLength) s.add(o.buffer); } else for (const k in o) buffers(o[k], s); } return s; }
self.onmessage = async (e) => {
  const m = e.data; if (m.type === 'init') { base = m.base; return; }
  try { const r = await (m.type === 'node' ? node(m) : content(m)); self.postMessage({ id: m.id, ok: true, r }, [...buffers(r)]); } catch (err) { self.postMessage({ id: m.id, ok: false, err: String(err && err.stack || err) }); }
};
