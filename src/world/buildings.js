// Building meshes for the workers: a light version for the distance and a detailed one for the blocks around the player.
import earcut from 'earcut';
import { TILE, hash2 } from './format.js';

// Positions are 16 bit steps of 1/26 m, shifted so that long buildings can hang over the tile edge. The fourth value is the building number.
export const Q = 26, PAD = 210;
// Wall styles the shader knows, then roof and trim surfaces
export const F = { plain: 0, house: 1, shop: 2, glass: 3, shed: 4, parking: 5, loft: 6, flats: 7, office: 8, civic: 9, shingle: 20, seam: 21, deck: 22, trim: 23, awning: 24, pane: 25, unit: 26, rail: 27, garage: 28, door: 29 };

export class BMesh {
  constructor(base, cap = 3000) { this.base = base; this.cap = cap; this.n = 0; this.P = new Uint16Array(cap * 4); this.N = new Int8Array(cap * 4); this.A = new Uint16Array(cap * 4); this.B = new Uint8Array(cap * 4); this.C = new Uint8Array(cap * 4); this.ic = cap * 2; this.I = new Uint32Array(this.ic); this.k = 0; this.id = 0; this.col = [200, 200, 200]; this.ty = 0; this.s = [255, 0, 0, 0]; this.lo = [1e9, 1e9, 1e9]; this.hi = [-1e9, -1e9, -1e9]; }
  grow() { this.cap *= 2; for (const [k, T] of [['P', Uint16Array], ['N', Int8Array], ['A', Uint16Array], ['B', Uint8Array], ['C', Uint8Array]]) { const a = new T(this.cap * 4); a.set(this[k]); this[k] = a; } }
  v(x, y, z, nx, ny, nz, u = 0, h = 0, L = 0, H = 0) {
    if (this.n === this.cap) this.grow(); const k = this.n * 4, { P, N, A, B, C, col, s, lo, hi } = this;
    if (x < lo[0]) lo[0] = x; if (y < lo[1]) lo[1] = y; if (z < lo[2]) lo[2] = z; if (x > hi[0]) hi[0] = x; if (y > hi[1]) hi[1] = y; if (z > hi[2]) hi[2] = z;
    P[k] = (x + PAD) * Q + .5; P[k + 1] = Math.max(0, (y - this.base) * Q + .5); P[k + 2] = (z + PAD) * Q + .5; P[k + 3] = this.id;
    N[k] = nx * 127; N[k + 1] = ny * 127; N[k + 2] = nz * 127; A[k] = Math.max(0, u * 32); A[k + 1] = Math.max(0, h * 32); A[k + 2] = L * 32; A[k + 3] = H * 32;
    B[k] = col[0]; B[k + 1] = col[1]; B[k + 2] = col[2]; B[k + 3] = this.ty; C[k] = s[0]; C[k + 1] = s[1]; C[k + 2] = s[2]; C[k + 3] = s[3]; return this.n++;
  }
  tri(a, b, c) { if (this.k + 3 > this.ic) { this.ic *= 2; const a2 = new Uint32Array(this.ic); a2.set(this.I); this.I = a2; } this.I[this.k++] = a; this.I[this.k++] = b; this.I[this.k++] = c; }
  // a flat convex face seen from the side the normal points to; uv is a function of the point
  face(pts, nx, ny, nz, uv) {
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2], flip = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
    const f = this.n; for (const p of pts) { const q = uv ? uv(p) : ZERO; this.v(p[0], p[1], p[2], nx, ny, nz, q[0], q[1], q[2], q[3]); } for (let i = 1; i + 1 < pts.length; i++) flip ? this.tri(f, f + i + 1, f + i) : this.tri(f, f + i, f + i + 1);
  }
  out() {
    const n = this.n, cut = (a) => a.slice(0, n * 4), c = this.lo.map((v, i) => (v + this.hi[i]) / 2); if (!this.k) return null;
    return { pos: cut(this.P), nor: cut(this.N), a: cut(this.A), b: cut(this.B), c: cut(this.C), idx: n < 65536 ? new Uint16Array(this.I.subarray(0, this.k)) : this.I.slice(0, this.k), base: this.base, sphere: [(c[0] + PAD) * Q, (c[1] - this.base) * Q, (c[2] + PAD) * Q, Math.hypot(this.hi[0] - c[0], this.hi[1] - c[1], this.hi[2] - c[2]) * Q + 30] };
  }
}
const ZERO = [0, 0, 0, 0];

// ---- colours -------------------------------------------------------------------
const HOUSE = [[226, 208, 178], [198, 172, 140], [190, 112, 84], [212, 198, 170], [164, 154, 140], [240, 230, 212], [150, 168, 172], [196, 146, 108], [174, 96, 76], [206, 182, 128], [138, 154, 134], [222, 190, 160]];
const CHALET = [[140, 90, 58], [164, 110, 70], [118, 82, 60], [184, 134, 88], [104, 98, 92], [150, 106, 76], [96, 104, 92]];
const VICT = [[214, 112, 94], [118, 168, 184], [240, 206, 122], [150, 180, 134], [226, 172, 152], [250, 238, 214], [116, 130, 178], [198, 96, 112]];
const SH = [[122, 100, 90], [98, 88, 90], [140, 108, 88], [92, 98, 106], [152, 130, 110], [84, 80, 84], [118, 78, 66]]; // shingles
const METAL = [[82, 104, 92], [92, 92, 98], [138, 72, 54], [108, 118, 128], [74, 70, 72]];
const BRICK = [[182, 98, 76], [168, 88, 70], [198, 122, 92], [150, 84, 72], [206, 150, 112]];
const STONE = [[222, 208, 184], [206, 190, 164], [232, 222, 204], [196, 184, 168], [214, 186, 150]];
const PLASTER = [[232, 218, 194], [214, 196, 168], [196, 148, 118], [170, 178, 172], [240, 232, 218], [186, 166, 142]];
const GLASS = [[118, 160, 184], [92, 132, 160], [146, 176, 186], [128, 116, 118], [164, 188, 194], [86, 112, 140], [112, 146, 150]];
const STEEL = [[214, 206, 194], [198, 200, 200], [222, 214, 196], [184, 190, 194], [206, 186, 160]];
const TRIM = [[250, 244, 232], [240, 230, 210], [96, 74, 62], [74, 82, 84], [226, 214, 190], [122, 58, 48], [66, 90, 82], [56, 56, 62]];
const ACC = [[206, 70, 54], [40, 122, 116], [232, 164, 60], [58, 92, 150], [120, 150, 70], [170, 70, 100]];
const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];
const shade = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

// Tiles without surveyed roofs: small rectangles get a gable or a hip that suits their size
function guess(t, e, i) {
  e.lo = 0; e.rise = 0; e.shape = 0; e.dir = 0; e.touch = 0; const p = e.pts; if (!e.box || p.length !== 8 || e.h >= 13) return; const alt = t.h[Math.round(Math.min(TILE, Math.max(0, e.cz)) / 16) * 129 + Math.round(Math.min(TILE, Math.max(0, e.cx)) / 16)] > 2150; if (!(e.type === 0 || e.type === 2 || alt && e.A < 900)) return;
  const l0 = Math.hypot(p[2] - p[0], p[3] - p[1]), l1 = Math.hypot(p[4] - p[2], p[5] - p[3]), w = Math.min(l0, l1), r = Math.min(w * (alt ? .42 : .30), e.h * .8), H = e.h; e.dir = l0 >= l1 ? 0 : 1; e.shape = !alt && e.type === 0 && hash2(i * 3 + t.tx, t.tz * 7) < .4 ? 2 : 1; e.rise = r; e.h = Math.max(e.type === 2 ? 2.1 : 2.6, H - r * .75);
}

// ---- once per tile: heights, fronts, colours and which block each building is in ----
export function prep(t, ground, near) {
  if (t.B) return t.B; const E = t.buildings, B = [], cl = (v) => Math.min(TILE, Math.max(0, v));
  let min = 1e9; for (let i = 0; i < t.h.length; i++) if (t.h[i] < min) min = t.h[i]; t.ybase = min - 40;
  for (let i = 0; i < E.length; i++) {
    const e = E[i], p = e.pts, n = p.length / 2; let A = 0, cx = 0, cz = 0; for (let k = 0, j = n - 1; k < n; j = k++) { A += p[j * 2] * p[k * 2 + 1] - p[k * 2] * p[j * 2 + 1]; cx += p[k * 2] / n; cz += p[k * 2 + 1] / n; }
    if (A > 0) { for (let a = 0, b = n - 1; a < b; a++, b--) { const x = p[a * 2], z = p[a * 2 + 1]; p[a * 2] = p[b * 2]; p[a * 2 + 1] = p[b * 2 + 1]; p[b * 2] = x; p[b * 2 + 1] = z; if (e.ys) { const y = e.ys[a]; e.ys[a] = e.ys[b]; e.ys[b] = y; } } if (e.tri) e.tri = e.tri.map((v) => (v < n ? n - 1 - v : v)); } e.A = Math.abs(A) / 2; e.cx = cx; e.cz = cz; if (e.shape === undefined) guess(t, e, i);
    if (e.more && B.length) { const b = B[B.length - 1]; b.e.push(e); b.A += e.lo || !e.box ? 0 : e.A * .75; b.H = Math.max(b.H, e.h + e.rise); continue; }
    B.push({ i: B.length, e: [e], type: e.type, A: e.A, H: e.h + e.rise, cx, cz });
  }
  for (const b of B) {
    let lo = 1e9, hi = -1e9; for (const e of b.e) if (!e.lo) { const p = e.pts; for (let k = 0; k < p.length; k += 2) { const g = ground(t, cl(p[k]), cl(p[k + 1])); if (g < lo) lo = g; if (g > hi) hi = g; } }
    const s = b.s = hash2(t.tx * 977 + b.i, t.tz * 631 + b.i * 3), s2 = b.s2 = hash2(b.i * 5 + 1, t.tx * 7 + t.tz), s3 = b.s3 = hash2(b.i * 11 + 5, t.tx * 3 - t.tz * 5);
    b.gl = lo; b.gh = hi; if (near.cap(b)) for (const e of b.e) { e.h = Math.min(e.h, 5); e.rise = 0; } b.lo = lo; b.zero = hi - lo > 14 ? lo + 1 : Math.max((lo + hi) / 2, hi + 2 - b.e[0].h); b.y0 = lo - .8; for (const e of b.e) if (e.lo > 5 && e.lo < 6.5) { const y = near.over(e.pts); if (y > 0) { e.lo = Math.max(4.6, y + 5.4 - b.zero); e.h = Math.max(e.h, e.lo + 1); e.open = true; } } b.top = b.zero + Math.max(...b.e.map((e) => e.h + (e.shape ? e.rise * .6 : 0)));
    b.cell = Math.min(7, Math.max(0, b.cx >> 8)) + 8 * Math.min(7, Math.max(0, b.cz >> 8)); b.big = b.H > 11 || b.A > 700; b.alt = lo > 2150;
    // what it is made of
    const H = b.H, A = b.A, ty = b.type; let w = F.house, c, r = pick(SH, s2), rt = F.shingle, tr = pick([0, 0, 1, 4], s3);
    if (ty === 0) { const vict = b.alt && A < 260 && s2 > .66; c = b.alt ? pick(vict ? VICT : CHALET, s) : pick(HOUSE, s); if (b.alt) { tr = vict ? 0 : pick([2, 5, 6, 1], s3); if (s3 > .5) { rt = F.seam; r = pick(METAL, s2); } } }
    else if (ty === 2) { c = b.alt ? pick(CHALET, s) : pick(HOUSE, s); w = F.plain; }
    else if (ty === 9) { w = F.parking; c = pick(STONE, s); }
    else if ((ty === 6 || ty === 5) && H < 18) { w = F.shed; c = pick(STEEL, s); rt = F.seam; r = pick(STEEL, s2); tr = pick([3, 7, 5, 6], s3); }
    else if (H > 42) { if (s > .42) { w = F.glass; c = pick(GLASS, s2); tr = 3; } else { w = F.office; c = pick(s > .2 ? STONE : BRICK, s2); tr = 7; } }
    else if (ty === 3) { w = F.flats; c = s < .4 ? pick(BRICK, s2) : pick(b.alt ? CHALET : PLASTER, s2); tr = pick([0, 1, 3, 7], s3); }
    else if (ty === 8) { w = F.civic; c = s < .5 ? pick(BRICK, s2) : pick(STONE, s2); tr = 0; if (H > 9) rt = F.seam; }
    else if (ty === 7 || H > 16) { w = s < .35 ? F.loft : F.office; c = w === F.loft ? pick(BRICK, s2) : pick(STONE, s2); tr = pick([0, 7, 3], s3); }
    else { w = b.alt ? (A < 900 ? F.house : F.shop) : F.shop; c = b.alt ? pick(s2 > .55 ? VICT : CHALET, s) : s < .45 ? pick(BRICK, s2) : pick(PLASTER, s2); if (b.alt) { rt = F.seam; r = pick(METAL, s2); } }
    if (rt === F.shingle && b.e[0].col < 8) r = ROOF[b.e[0].col] || r;
    const L = t.looks?.get(b.i); if (L) { c = L.slice(1); if (L[0] < 255) { w = L[0]; if (w === F.civic) tr = 0; } else if (w === F.glass) w = F.office; }
    b.wall = w; b.c = L ? c : shade(c, .94 + s3 * .12); b.r = r; b.rt = rt; b.tr = tr; b.acc = pick(ACC, s3 * 7 % 1);
    // the wall that faces the street gets the door or the shop window
    const e = b.e[0], p = e.pts, n = p.length / 2, R = near.road(b.cx, b.cz); b.front = 0; let best = -1e9; for (let k = 0; k < n; k++) { const j = (k + 1) % n, dx = p[j * 2] - p[k * 2], dz = p[j * 2 + 1] - p[k * 2 + 1], L = Math.hypot(dx, dz); if (L < 2.4) continue; const nx = -dz / L, nz = dx / L, mx = (p[k * 2] + p[j * 2]) / 2, mz = (p[k * 2 + 1] + p[j * 2 + 1]) / 2, d = R ? Math.hypot(R[0] - mx, R[1] - mz) || 1 : 1, q = R ? (nx * (R[0] - mx) + nz * (R[1] - mz)) / d * 10 + Math.min(L, 9) * .35 - d * .05 : L; if (q > best) { best = q; b.front = k; } } b.road = R ? Math.hypot(R[0] - b.cx, R[1] - b.cz) : 999;
  }
  return (t.B = B);
}
// roof colours by what the survey saw: 1 to 7 shingles from dark to light, 9 to 16 flat roofs
const ROOF = [null, [82, 78, 86], [98, 102, 114], [118, 90, 80], [136, 106, 90], [150, 134, 124], [174, 146, 118], [186, 178, 168], null, [234, 230, 222], [204, 200, 192], [202, 184, 156], [166, 160, 156], [118, 112, 114], [176, 122, 98], [116, 146, 124], [122, 150, 176]];

// ---- shapes ----------------------------------------------------------------------
const wallUV = (ax, az, dx, dz, y0, L, H) => (p) => [(p[0] - ax) * dx + (p[2] - az) * dz, p[1] - y0, L, H];
function wall(m, ax, az, bx, bz, y0, y1, zero, H) { // zero: floor level the windows count from
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < .15) return; const nx = -dz / L, nz = dx / L, i = m.n, a = y0 - zero, b = y1 - zero;
  m.v(ax, y0, az, nx, 0, nz, 0, a, L, H); m.v(bx, y0, bz, nx, 0, nz, L, a, L, H); m.v(bx, y1, bz, nx, 0, nz, L, b, L, H); m.v(ax, y1, az, nx, 0, nz, 0, b, L, H); m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 3);
}
function lid(m, p, y, id, flip) { const o = m.n, n = p.length / 2; for (let i = 0; i < n; i++) m.v(p[i * 2], y, p[i * 2 + 1], 0, flip ? -1 : 1, 0, p[i * 2] % 64 + 64, p[i * 2 + 1] % 64 + 64, 0, 0); for (let i = 0; i < id.length; i += 3) { const a = id[i], b = id[i + 1], c = id[i + 2], w = (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]) - (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) > 0; w !== !!flip ? m.tri(o + a, o + b, o + c) : m.tri(o + a, o + c, o + b); } }
function inset(p, d) { // move every corner inwards; p winds so that the outside is on the left
  const n = p.length / 2, o = new Float32Array(p.length); for (let i = 0; i < n; i++) { const h = (i + n - 1) % n, j = (i + 1) % n; let ax = p[i * 2] - p[h * 2], az = p[i * 2 + 1] - p[h * 2 + 1], bx = p[j * 2] - p[i * 2], bz = p[j * 2 + 1] - p[i * 2 + 1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb; const nx = az + bz, nz = -ax - bx, k = d / Math.max(.45, (nx * az - nz * ax)), l = Math.min(la, lb) * .45; let sx = nx * k, sz = nz * k; const s = Math.hypot(sx, sz); if (s > l) { sx *= l / s; sz *= l / s; } o[i * 2] = p[i * 2] + sx; o[i * 2 + 1] = p[i * 2 + 1] + sz; } return o;
}
const inside = (p, x, z) => { let c = false; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = p[i * 2 + 1], zj = p[j * 2 + 1]; if (zi > z !== zj > z && x < (p[j * 2] - p[i * 2]) * (z - zi) / (zj - zi) + p[i * 2]) c = !c; } return c; };
const edge = (p, x, z) => { let d = 1e9; const n = p.length / 2; for (let i = 0, j = n - 1; i < n; j = i++) { const ex = p[i * 2] - p[j * 2], ez = p[i * 2 + 1] - p[j * 2 + 1], g = Math.max(0, Math.min(1, ((x - p[j * 2]) * ex + (z - p[j * 2 + 1]) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(x - p[j * 2] - ex * g, z - p[j * 2 + 1] - ez * g)); } return d; };
class Frame { // local axes of a rectangle: s along u, w along v
  constructor(cx, cz, ux, uz) { this.cx = cx; this.cz = cz; this.ux = ux; this.uz = uz; }
  at(s, w, y) { return [this.cx + this.ux * s - this.uz * w, y, this.cz + this.uz * s + this.ux * w]; }
  n(s, w) { return [this.ux * s - this.uz * w, this.uz * s + this.ux * w]; }
  box(m, s0, s1, w0, w1, y0, y1, bottom = false) {
    const c = [[s0, w0], [s1, w0], [s1, w1], [s0, w1]], N = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], [nx, nz] = this.n(...N[i]), L = Math.hypot(a[0] - b[0], a[1] - b[1]), H = y1 - y0, P = [this.at(...a, y0), this.at(...b, y0), this.at(...b, y1), this.at(...a, y1)]; let q = 0; m.face(P, nx, 0, nz, () => [[0, 0, L, H], [L, 0, L, H], [L, H, L, H], [0, H, L, H]][q++]); }
    m.face(c.map((k) => this.at(...k, y1)), 0, 1, 0, (p) => [Math.abs(p[0]) % 64, Math.abs(p[2]) % 64, 0, 0]); if (bottom) m.face(c.map((k) => this.at(...k, y0)), 0, -1, 0);
  }
}
function rectOf(p) { const l0 = Math.hypot(p[2] - p[0], p[3] - p[1]), l1 = Math.hypot(p[4] - p[2], p[5] - p[3]); return { l0, l1, cx: (p[0] + p[4]) / 2, cz: (p[1] + p[5]) / 2, ux: (p[2] - p[0]) / (l0 || 1), uz: (p[3] - p[1]) / (l0 || 1) }; }

// Pitched roof over a rectangle. shape 1 gable, 2 hip, 3 shed (rises to +w), 4 a sloped rim around a flat top.
// touch marks the sides that lean on a neighbour (-a, +a, -w, +w): no eaves there.
function frame(e) { if (e.fr) return [new Frame(e.fr.cx, e.fr.cz, e.fr.ux, e.fr.uz), e.fr.a, e.fr.w]; const R = rectOf(e.pts); return e.dir ? [new Frame(R.cx, R.cz, -R.uz, R.ux), R.l1 / 2, R.l0 / 2] : [new Frame(R.cx, R.cz, R.ux, R.uz), R.l0 / 2, R.l1 / 2]; }
function pitched(m, b, e, zero, near) {
  const [f, a, w] = frame(e), ye = zero + e.h, yr = ye + e.rise, y0 = e.lo ? zero + e.lo - 1.5 : b.y0, H = e.h, main = e === b.e[0], T = near ? .2 : 0, up = (y) => y - zero, on = [0, 1, 2, 3].map((i) => (e.touch >> i & 1 ? 0 : 1));
  const small = main ? 1 : .7, ov = (near && b.alt ? .75 : .5) * small, rk = (near ? .42 : .35) * small, o2 = on[2] * ov, o3 = on[3] * ov, r0 = on[0] * rk, r1 = on[1] * rk, k = e.rise / w, len = Math.hypot(w, e.rise), ny = w / len, nw = e.rise / len;
  // walls, with the gable triangles built in
  const wallCol = () => { m.col = b.c; m.ty = b.wall; }; wallCol(); const corner = [[-a, -w], [a, -w], [a, w], [-a, w]], side = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 4; i++) {
    const p = corner[i], q = corner[(i + 1) % 4], n = f.n(...side[i]), L = Math.hypot(p[0] - q[0], p[1] - q[1]), A = f.at(...p, y0), B = f.at(...q, y0), end = i % 2 === 1; m.s[0] = main && facing(b, n) ? doorCol(b, L) : 255; const uv = wallUV(A[0], A[2], (B[0] - A[0]) / L, (B[2] - A[2]) / L, zero, L, H);
    if (e.shape === 1 && end) m.face([A, B, f.at(...q, ye), f.at(p[0], 0, yr), f.at(...p, ye)], n[0], 0, n[1], uv); else if (e.shape === 3) { const Y = (c) => ye + e.rise * (c[1] + w) / (2 * w); m.face([A, B, f.at(...q, Y(q)), f.at(...p, Y(p))], n[0], 0, n[1], uv); } else m.face([A, B, f.at(...q, ye), f.at(...p, ye)], n[0], 0, n[1], uv);
  }
  m.s[0] = 255; const tr = TRIM[b.tr], slope = (pts, n, uvf) => { m.col = b.r; m.ty = b.rt; m.face(pts, ...n, uvf); if (near) { m.col = shade(tr, .8); m.ty = F.trim; m.face(pts.map((p) => [p[0], p[1] - T, p[2]]), -n[0], -n[1], -n[2]); } }, board = (p, q, n) => { if (!near) return; m.col = tr; m.ty = F.trim; m.face([p, q, [q[0], q[1] - T, q[2]], [p[0], p[1] - T, p[2]]], n[0], 0, n[1]); };
  const uvs = (l) => { let q = 0; return () => l[q++].concat(0, 0); };
  if (e.shape === 3) {
    const s = e.rise / (2 * w), l = Math.hypot(1, s), n = f.n(0, -s / l), P = [f.at(-a - r0, -w - o2, ye - o2 * s + .05), f.at(a + r1, -w - o2, ye - o2 * s + .05), f.at(a + r1, w + o3, yr + o3 * s + .05), f.at(-a - r0, w + o3, yr + o3 * s + .05)]; slope(P, [n[0], 1 / l, n[1]], uvs([[0, 2 * w], [2 * a, 2 * w], [2 * a, 0], [0, 0]])); board(P[0], P[1], f.n(0, -1)); board(P[2], P[3], f.n(0, 1)); board(P[1], P[2], f.n(1, 0)); board(P[3], P[0], f.n(-1, 0));
  } else if (e.shape === 1) {
    for (const s of [-1, 1]) { const o = s < 0 ? o2 : o3, n = f.n(0, s * nw), y = ye - o * k + .04, P = [f.at(-a - r0, s * (w + o), y), f.at(a + r1, s * (w + o), y), f.at(a + r1, 0, yr + .04), f.at(-a - r0, 0, yr + .04)], l = len * (1 + o / w); slope(P, [n[0], ny, n[1]], uvs([[0, l], [2 * a, l], [2 * a, 0], [0, 0]])); if (o) board(P[0], P[1], f.n(0, s)); if (r1) board(P[1], P[2], f.n(1, 0)); if (r0) board(P[3], P[0], f.n(-1, 0)); }
  } else { // hips and rims share the lower ring; the top is a ridge or a smaller rectangle
    const deck = e.shape === 4, d = deck ? Math.min(e.hip, w * .8, a * .8) : 0, h = deck ? a - d : Math.max(0, a - w * (e.hip || 1)), v = deck ? w - d : 0, kw = e.rise / (w - v), ka = e.rise / Math.max(.5, a - h), Y = yr + .04;
    const x0 = -a - on[0] * ov * kw / ka, x1 = a + on[1] * ov * kw / ka, z0 = -w - o2, z1 = w + o3, lift = (x, z) => ye + .04 - Math.max(0, -w - z, z - w) * kw; const ey = ye + .04 - ov * kw, C = [f.at(x0, z0, ey), f.at(x1, z0, ey), f.at(x1, z1, ey), f.at(x0, z1, ey)], K = deck ? [f.at(-h, -v, Y), f.at(h, -v, Y), f.at(h, v, Y), f.at(-h, v, Y)] : [f.at(-h, 0, Y), f.at(h, 0, Y), f.at(h, 0, Y), f.at(-h, 0, Y)];
    const lw = Math.hypot(1, kw), la = Math.hypot(1, ka), l = (w - v + ov) * lw, g = (a - h) + ov;
    for (const s of [-1, 1]) { const n = f.n(0, s * kw / lw), P = s < 0 ? [C[0], C[1], K[1], K[0]] : [C[2], C[3], K[3], K[2]]; slope(P, [n[0], 1 / lw, n[1]], uvs([[0, l], [2 * a + 2 * ov, l], [2 * a + 2 * ov - g, 0], [g, 0]])); }
    for (const s of [-1, 1]) { const n = f.n(s * ka / la, 0), P = s < 0 ? [C[3], C[0], K[0], K[3]] : [C[1], C[2], K[2], K[1]]; if (!deck) P.pop(); slope(P, [n[0], 1 / la, n[1]], uvs(deck ? [[0, l], [2 * w, l], [2 * w - d, 0], [d, 0]] : [[0, l], [2 * w, l], [w, 0]])); }
    if (deck) { m.col = shade(ROOF[10], .9); m.ty = F.deck; m.face(K, 0, 1, 0, (p) => [Math.abs(p[0]) % 64, Math.abs(p[2]) % 64, 0, 0]); }
    if (near) for (let i = 0; i < 4; i++) board(C[i], C[(i + 1) % 4], f.n(...side[i]));
  }
  if (near && main && b.type === 0 && b.A > 60) dress(m, b, e, f, a, w, ye, yr, zero);
}
const facing = (b, n) => { const p = b.e[0].pts, k = b.front, j = (k + 1) % (p.length / 2), dx = p[j * 2] - p[k * 2], dz = p[j * 2 + 1] - p[k * 2 + 1], L = Math.hypot(dx, dz) || 1; return n[0] * -dz / L + n[1] * dx / L > .9; };
const doorCol = (b, L) => (b.wall === F.house ? Math.min(15, Math.floor(Math.max(1, Math.round(L / 3.3)) * (.2 + b.s2 * .6))) : 254);

// chimney, porch and dormers that make a house a home
function dress(m, b, e, f, a, w, ye, yr, zero) {
  const tr = TRIM[b.tr], S = b.s * 7 % 1, brick = b.alt ? [150, 140, 128] : pick(BRICK, b.s3);
  if (S < .72 && e.rise > .8) { const s = (b.s3 - .5) * a * 1.1, c = w * (b.s2 > .5 ? .34 : -.34), y = yr + .75; m.col = brick; m.ty = F.trim; f.box(m, s - .42, s + .42, c - .34, c + .34, ye, y); m.col = shade(brick, .72); f.box(m, s - .52, s + .52, c - .44, c + .44, y, y + .16, true); m.col = [70, 62, 62]; f.box(m, s - .2, s + .2, c - .16, c + .16, y + .16, y + .42); }
  // porch over the front door
  const p = b.e[0].pts, n = p.length / 2, k = b.front, j = (k + 1) % n, ax = p[k * 2], az = p[k * 2 + 1], L = Math.hypot(p[j * 2] - ax, p[j * 2 + 1] - az); if (L < 4 || b.gh - b.gl > 3) return; const ux = (p[j * 2] - ax) / L, uz = (p[j * 2 + 1] - az) / L, cols = Math.max(1, Math.round(L / 3.3)), d = doorCol(b, L), full = S > .55 && L < 15, cs = (Math.min(d, cols - 1) + .5) * L / cols, g = new Frame(ax + ux * cs, az + uz * cs, ux, uz), hw = full ? Math.min(cs, L - cs, 5) : 1.35, D = full ? 2.1 : 1.5, y = Math.min(ye - .1, zero + 2.75), fl = zero + .12, dn = b.gl - zero - .3;
  m.col = b.alt ? [128, 96, 72] : [196, 184, 170]; m.ty = F.trim; g.box(m, -hw, hw, 0, D, zero + dn, fl); g.box(m, -.8, .8, D, D + .45, zero + dn, fl - .16);
  m.col = tr; for (const s of full ? [-hw + .15, hw - .15, 0].slice(0, hw > 3 ? 3 : 2) : [-hw + .12, hw - .12]) if (Math.abs(s) > .9 || full && hw > 4) g.box(m, s - .1, s + .1, D - .3, D - .1, fl, y);
  const o = .3, r = .62, P = [g.at(-hw - o, D + o, y), g.at(hw + o, D + o, y), g.at(hw + o, 0, y + r), g.at(-hw - o, 0, y + r)], l = Math.hypot(D + o, r), N = g.n(0, r / l); let q = 0; m.col = b.r; m.ty = b.rt; m.face(P, N[0], (D + o) / l, N[1], () => [[0, l], [2 * hw, l], [2 * hw, 0], [0, 0]][q++].concat(0, 0)); m.col = tr; m.ty = F.trim; const dn2 = (v) => [v[0], v[1] - .2, v[2]], fc = g.n(0, 1), sd = g.n(1, 0); m.face([P[0], P[1], dn2(P[1]), dn2(P[0])], fc[0], 0, fc[1]); m.face([P[1], P[2], dn2(P[2]), dn2(P[1])], sd[0], 0, sd[1]); m.face([P[3], P[0], dn2(P[0]), dn2(P[3])], -sd[0], 0, -sd[1]); m.face(P.map(dn2), -N[0], -(D + o) / l, -N[1]);
  if (b.alt && e.rise > 2.2 && e.shape === 1 && b.s3 > .35) dormer(m, b, f, a, w, ye, e.rise);
}
function dormer(m, b, f, a, w, ye, rise) { const n = a > 6 ? 2 : 1; for (let i = 0; i < n; i++) for (const sd of [-1, 1]) { const s = n > 1 ? (i ? 1 : -1) * a * .45 : 0, c0 = w * .72, hw = 1.05, y = ye + rise * .28, top = ye + rise * .28 + 1.25, back = Math.max(.1, w * (1 - (top - ye) / rise)), rr = .6, br = Math.max(0, w * (1 - (top + rr - ye) / rise)); m.col = b.c; m.ty = F.plain; const A = (q, d, h) => f.at(s + q, sd * d, h), N = f.n(0, sd); m.face([A(-hw, c0, y - .3), A(hw, c0, y - .3), A(hw, c0, top), A(0, c0, top + rr), A(-hw, c0, top)], N[0], 0, N[1]); for (const q of [-1, 1]) { const K = f.n(q, 0); m.face([A(q * hw, c0, y - .3), A(q * hw, c0, top), A(q * hw, back, top)], K[0], 0, K[1]); } m.col = [58, 74, 90]; m.ty = F.pane; m.face([A(-.55, c0 + .03, y + .15), A(.55, c0 + .03, y + .15), A(.55, c0 + .03, y + 1.05), A(-.55, c0 + .03, y + 1.05)], N[0], 0, N[1], (p) => [0, 0, 1, 1]); m.col = b.r; m.ty = b.rt; const l = Math.hypot(hw, rr); for (const q of [-1, 1]) { const K = f.n(q * rr / l, 0), P = [A(q * (hw + .25), c0 + .3, top - .14), A(0, c0 + .3, top + rr), A(0, br, top + rr), A(q * (hw + .25), back, top - .14)]; let z = 0; m.face(P, K[0], hw / l, K[1], () => [[0, l], [0, 0], [2, 0], [2, l]][z++].concat(0, 0)); m.col = TRIM[b.tr]; m.ty = F.trim; m.face([P[0], P[1], [P[1][0], P[1][1] - .18, P[1][2]], [P[0][0], P[0][1] - .18, P[0][2]]], N[0], 0, N[1]); m.col = b.r; m.ty = b.rt; } } }

// Flat roofs: walls, parapet, rooftop kit, shop awnings and balconies
function flat(m, b, e, zero, near, last) {
  const p = e.pts, n = p.length / 2, y0 = e.lo ? zero + e.lo - .1 : b.y0, y1 = zero + e.h, small = !b.big && (e.A < 45 || b.wall === F.house || b.wall === F.plain), par = small ? .12 : b.wall === F.parking ? .2 : b.big ? .95 : .6, H = e.h, id = earcut(p), tr = TRIM[b.tr]; m.col = b.c; m.ty = b.wall;
  for (let i = 0; i < n; i++) { const k = (i + 1) % n, L = Math.hypot(p[k * 2] - p[i * 2], p[k * 2 + 1] - p[i * 2 + 1]), nx = -(p[k * 2 + 1] - p[i * 2 + 1]) / (L || 1), nz = (p[k * 2] - p[i * 2]) / (L || 1); m.s[0] = !e.lo && facing(b, [nx, nz]) ? doorCol(b, L) : 255; wall(m, p[i * 2], p[i * 2 + 1], p[k * 2], p[k * 2 + 1], y0, y1 + par, zero, H); } m.s[0] = 255; if (e.open) { m.col = shade(b.c, .7); m.ty = F.trim; lid(m, p, y0, id, true); }
  const seen = e.col > 8 && ROOF[e.col], deck = seen || (b.wall === F.shed ? b.r : [b.r[0] * .35 + 128, b.r[1] * .35 + 122, b.r[2] * .35 + 116]); m.col = shade(deck, seen ? .94 + b.s2 * .1 : .86 + b.s2 * .3); m.ty = F.deck;
  if (!near) { lid(m, p, y1 + (b.big ? 0 : par - .02), id); if (e === last && e.A > 260 && !small) kit(m, b, p, y1, e.A, false); return; }
  const q = inset(p, small ? .18 : .38); lid(m, q, y1, id); m.col = shade(b.c, .82); m.ty = F.trim; for (let i = 0; i < n; i++) { const k = (i + 1) % n, L = Math.hypot(q[k * 2] - q[i * 2], q[k * 2 + 1] - q[i * 2 + 1]); if (L < .1) continue; wall(m, q[k * 2], q[k * 2 + 1], q[i * 2], q[i * 2 + 1], y1 - .05, y1 + par, zero, H); }
  const o = inset(p, -.14), c0 = y1 + par, c1 = c0 + .16; m.col = tr; for (let i = 0; i < n; i++) { // coping stone that sits proud of the wall
    const k = (i + 1) % n, P = (a, j, y) => [a[j * 2], y, a[j * 2 + 1]], dx = p[k * 2] - p[i * 2], dz = p[k * 2 + 1] - p[i * 2 + 1], L = Math.hypot(dx, dz); if (L < .15) continue; m.face([P(o, i, c1), P(o, k, c1), P(q, k, c1), P(q, i, c1)], 0, 1, 0); m.face([P(o, i, c0), P(o, k, c0), P(o, k, c1), P(o, i, c1)], -dz / L, 0, dx / L); m.face([P(p, i, c0), P(p, k, c0), P(o, k, c0), P(o, i, c0)], 0, -1, 0); }
  if (e === last || e.A > 500) kit(m, b, p, y1, e.A, true);
  if (!e.lo) for (let i = 0; i < n; i++) { const k = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], L = Math.hypot(p[k * 2] - ax, p[k * 2 + 1] - az); if (L < 4) continue; const g = new Frame(ax, az, (p[k * 2] - ax) / L, (p[k * 2 + 1] - az) / L), nr = g.n(0, 1); if ((b.wall === F.shop || b.wall === F.loft) && facing(b, nr)) awnings(m, b, g, L, zero); if (b.wall === F.flats && L > 7) balconies(m, b, g, L, H, zero); }
}
function awnings(m, b, g, L, zero) { const n = Math.max(1, Math.round(L / 4.4)), pw = L / n, y = zero + 3.25; for (let i = 0; i < Math.min(n, 40); i++) { const r = hash2(b.i * 7 + i, 91); if (r < .28) continue; const s0 = i * pw + .25, s1 = (i + 1) * pw - .25, D = 1.25, P = [g.at(s0, D, y - .55), g.at(s1, D, y - .55), g.at(s1, .03, y), g.at(s0, .03, y)], l = Math.hypot(D, .55), N = g.n(0, .55 / l), F0 = g.n(0, 1), w = s1 - s0; let q = 0; m.col = r > .8 ? [240, 232, 214] : b.acc; m.ty = F.awning; m.face(P, N[0], D / l, N[1], () => [[0, 1], [w, 1], [w, 0], [0, 0]][q++].concat(w, 1)); q = 0; m.face([P[0], P[1], [P[1][0], P[1][1] - .28, P[1][2]], [P[0][0], P[0][1] - .28, P[0][2]]], F0[0], 0, F0[1], () => [[0, 1], [w, 1], [w, 1.3], [0, 1.3]][q++].concat(w, 1)); m.col = shade(b.acc, .6); m.ty = F.trim; m.face(P.map((v) => [v[0], v[1] - .03, v[2]]), -N[0], -D / l, -N[1]); } }
function balconies(m, b, g, L, H, zero) { const n = Math.max(1, Math.floor(L / 3.7 + .5)), pw = L / n, fl = Math.max(1, Math.floor(H / 3 + .35)), fh = H / fl; if (n * fl > 160) return; for (let f = 1; f < fl; f++) for (let i = 0; i < n; i++) { if (hash2(b.i + i * 3, 17) < .45) continue; const s0 = i * pw + .35, s1 = (i + 1) * pw - .35, y = zero + f * fh, D = 1.25; m.col = TRIM[b.tr]; m.ty = F.trim; g.box(m, s0, s1, 0, D, y - .16, y, true); m.col = [70, 70, 76]; m.ty = F.rail; const w = s1 - s0; for (const [A, B, N, l] of [[[s0, D - .04], [s1, D - .04], [0, 1], w], [[s0 + .03, 0], [s0 + .03, D], [-1, 0], D], [[s1 - .03, 0], [s1 - .03, D], [1, 0], D]]) for (const sg of [1, -1]) { const nn = g.n(N[0] * sg, N[1] * sg), e = sg * .02; let q = 0; m.face([g.at(A[0] + N[0] * e, A[1] + N[1] * e, y), g.at(B[0] + N[0] * e, B[1] + N[1] * e, y), g.at(B[0] + N[0] * e, B[1] + N[1] * e, y + 1), g.at(A[0] + N[0] * e, A[1] + N[1] * e, y + 1)], nn[0], 0, nn[1], () => [[0, 0], [l, 0], [l, 1], [0, 1]][q++].concat(l, 1)); } } }
function kit(m, b, p, y, A, near) { // air handlers, stair heads and the odd water tank
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const n = p.length / 2; for (let i = 0; i < n; i++) { x0 = Math.min(x0, p[i * 2]); x1 = Math.max(x1, p[i * 2]); z0 = Math.min(z0, p[i * 2 + 1]); z1 = Math.max(z1, p[i * 2 + 1]); }
  const dx = p[2] - p[0], dz = p[3] - p[1], l = Math.hypot(dx, dz) || 1, want = Math.min(near ? 14 : 5, Math.floor(A / 170)); let got = 0; for (let i = 0; i < want * 4 && got < want; i++) { const h = hash2(b.i * 13 + i, 7), g = hash2(i * 5 + 3, b.i), x = x0 + (x1 - x0) * h, z = z0 + (z1 - z0) * g; if (!inside(p, x, z) || edge(p, x, z) < 2.6) continue; got++; const f = new Frame(x, z, dx / l, dz / l), q = hash2(i, b.i * 3), a = .9 + q * 1.1, w = .7 + h * .8, t = .9 + g * .9; if (got === 1 && A > 300) { m.col = shade(b.c, .92); m.ty = F.trim; f.box(m, -1.9, 1.9, -1.4, 1.4, y, y + 2.7); if (near) { m.col = TRIM[b.tr]; f.box(m, -2.05, 2.05, -1.55, 1.55, y + 2.7, y + 2.85, true); } } else if (near && b.wall === F.loft && got === 2) tank(m, f, y); else { m.col = q > .5 ? [206, 204, 198] : [178, 182, 186]; m.ty = F.unit; f.box(m, -a, a, -w, w, y + .15, y + t + .3); } }
}
function tank(m, f, y) { const s = 10, r = 1.7, h = 3; m.col = [92, 72, 58]; m.ty = F.trim; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) f.box(m, a * 1.1 - .1, a * 1.1 + .1, c * 1.1 - .1, c * 1.1 + .1, y, y + 2.2); m.col = [158, 110, 76]; const at = (i, k, q) => f.at(Math.cos(i / s * 6.2832) * r * k, Math.sin(i / s * 6.2832) * r * k, q); for (let i = 0; i < s; i++) { const c = f.n(Math.cos((i + .5) / s * 6.2832), Math.sin((i + .5) / s * 6.2832)); m.col = i % 2 ? [158, 110, 76] : [146, 100, 70]; m.face([at(i, 1, y + 2.2), at(i + 1, 1, y + 2.2), at(i + 1, 1, y + 2.2 + h), at(i, 1, y + 2.2 + h)], c[0], 0, c[1]); m.col = [96, 84, 80]; m.face([at(i, 1.12, y + 2.1 + h), at(i + 1, 1.12, y + 2.1 + h), f.at(0, 0, y + 3.5 + h)], c[0] * .6, .8, c[1] * .6); } }

const SEATS = [[[44, 62, 104], [226, 112, 44], [186, 190, 196]], [[52, 98, 74], [104, 74, 140], [178, 172, 164]], [[122, 44, 62], [124, 170, 206], [190, 188, 184]]]; // lower and upper deck, the band between them, the outer ring
// A roof measured point by point: triangles straight from the survey, walls down from their rim
function meshed(m, b, e, zero) { const p = e.pts, n = p.length / 2, X = e.ix, k = n + X.length / 3, at = (i) => (i < n ? [p[i * 2], zero + e.ys[i], p[i * 2 + 1]] : [X[(i - n) * 3], zero + X[(i - n) * 3 + 1], X[(i - n) * 3 + 2]]); m.col = b.c; m.ty = b.wall; for (let i = 0; i < n; i++) { const j = (i + 1) % n, A = at(i), B = at(j), L = Math.hypot(B[0] - A[0], B[2] - A[2]); if (L < .15) continue; const nx = -(B[2] - A[2]) / L, nz = (B[0] - A[0]) / L; m.face([[A[0], b.y0, A[2]], [B[0], b.y0, B[2]], B, A], nx, 0, nz, wallUV(A[0], A[2], (B[0] - A[0]) / L, (B[2] - A[2]) / L, zero, L, Math.min(e.ys[i], e.ys[j]))); } m.col = e.col > 8 ? ROOF[e.col] : b.r; m.ty = F.deck; const lawn = [112, 142, 70], base = m.col, S = SEATS[b.wall === F.glass ? 0 : b.wall === F.loft && e.pts.length > 100 && b.A > 30000 ? 1 : 2]; for (let i = 0; i < e.tri.length; i += 3) { const A = at(e.tri[i]), B = at(e.tri[i + 1]), C = at(e.tri[i + 2]), ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-6) continue; if (y < 0) { x = -x; y = -y; z = -z; } const q = e.seat ? e.seat[i / 3] : 0; m.col = q === 1 ? lawn : q > 1 ? S[q - 2] : base; m.face([A, B, C], x / l, y / l, z / l, (q) => [Math.abs(q[0]) % 64, Math.abs(q[2]) % 64, 0, 0]); } }

export function building(m, b, near) {
  m.id = b.i; m.s = [255, b.s * 255 | 0, b.tr, b.cell]; const flats = b.e.filter((e) => !e.shape), last = flats[flats.length - 1];
  for (const e of b.e) { if (e.tri) meshed(m, b, e, b.zero); else if (e.shape && e.pts.length === 8) pitched(m, b, e, b.zero, near); else flat(m, b, e, b.zero, near, last); }
  if (near && b.type === 2 && b.A > 28 && b.road < 90) garageDoor(m, b);
}
function garageDoor(m, b) { const p = b.e[0].pts, n = p.length / 2, k = b.front, j = (k + 1) % n, ax = p[k * 2], az = p[k * 2 + 1], L = Math.hypot(p[j * 2] - ax, p[j * 2 + 1] - az); if (L < 3.2 || b.e[0].h < 2.2) return; const g = new Frame(ax, az, (p[j * 2] - ax) / L, (p[j * 2 + 1] - az) / L), w = L > 5.6 ? 4.8 : 2.6, s = L / 2, N = g.n(0, 1), y = b.zero - .1; let q = 0; m.col = [238, 230, 214]; m.ty = F.garage; m.face([g.at(s - w / 2, .05, y), g.at(s + w / 2, .05, y), g.at(s + w / 2, .05, y + 2.25), g.at(s - w / 2, .05, y + 2.25)], N[0], 0, N[1], () => [[0, 0], [w, 0], [w, 2.25], [0, 2.25]][q++].concat(w, 2.25)); }

// ---- what the game asks for ---------------------------------------------------------
export function bigMesh(t, B) { const m = new BMesh(t.ybase); for (const b of B) if (b.big) building(m, b, false); return m.out(); }
export function chunkMesh(t, B, c) { const m = new BMesh(t.ybase), x = c % 4, z = c >> 2; for (const b of B) if (!b.big && (b.cell & 7) >> 1 === x && b.cell >> 4 === z) building(m, b, false); return m.out(); }
export function cellMesh(t, B, c) { const m = new BMesh(t.ybase); for (const b of B) if (b.cell === c) building(m, b, true); return m.out(); }
export function oneMesh(t, B, i) { const m = new BMesh(t.ybase, 600); if (B[i]) building(m, B[i], true); return m.out(); }
export function solids(B) { // outlines for walking into, landing on and shooting at: one per stacked part
  let n = 0, c = 0; for (const b of B) for (const e of b.e) { n++; c += e.pts.length; } const feet = new Float32Array(c), off = new Uint32Array(n + 1), base = new Float32Array(n), top = new Float32Array(n), own = new Uint16Array(n), roof = new Uint32Array(n), rd = [0]; n = c = 0;
  for (const b of B) for (const e of b.e) {
    feet.set(e.pts, c); off[n] = c / 2; base[n] = e.lo ? b.zero + e.lo : b.lo - .5; top[n] = b.zero + e.h + (e.shape || e.tri ? e.rise : 0); own[n] = b.i;
    if (e.tri) { roof[n] = rd.length; const k = e.pts.length / 2; rd.push(5, b.zero + e.h, k + e.ix.length / 3, e.tri.length / 3); for (let i = 0; i < k; i++) rd.push(e.pts[i * 2], b.zero + e.ys[i], e.pts[i * 2 + 1]); for (let i = 0; i < e.ix.length; i += 3) rd.push(e.ix[i], b.zero + e.ix[i + 1], e.ix[i + 2]); for (const v of e.tri) rd.push(v); }
    else if (e.shape && e.rise > .4 && e.pts.length === 8) { roof[n] = rd.length; const [f, a, w] = frame(e); rd.push(e.shape, b.zero + e.h, f.cx, f.cz, f.ux, f.uz, a, w, e.rise, e.hip || 0); }
    c += e.pts.length; n++;
  } off[n] = c / 2;
  const info = new Float32Array(B.length * 6), cell = new Uint8Array(B.length); B.forEach((b, i) => { info.set([b.cx, b.gl, b.cz, b.H, b.A, b.big ? 1 : 0], i * 6); cell[i] = b.cell; }); return { feet, off, base, top, own, roof, rd: Float32Array.from(rd), info, cell, col: Uint8Array.from(B.flatMap((b) => b.c.map((v) => v | 0))) };
}
