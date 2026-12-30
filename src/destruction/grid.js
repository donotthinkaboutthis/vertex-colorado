import { roofY } from '../world/format.js';
// One building as a grid of blocks: which blocks exist, how much each can take, and what still carries what.
const inside = (f, p, q, x, z) => { let c = false; for (let j = p, h = q - 1; j < q; h = j++) { const zi = f[j * 2 + 1], zj = f[h * 2 + 1]; if (zi > z !== zj > z && x < (f[h * 2] - f[j * 2]) * (z - zi) / (zj - zi) + f[j * 2]) c = !c; } return c; };
export const SPAN = 2, WEAK = .42, RUIN = .2; // blocks a floor may reach out over nothing, share of a storey that must stand to carry the rest, share at which the last bit gives way
const Q = new Int32Array(16384), COST = new Uint16Array(8192);

export class Grid {
  constructor(t, b) {
    const B = t.bld, I = B.info, f = B.feet; this.t = t; this.b = b; this.parts = []; for (let i = 0; i < B.own.length; i++) if (B.own[i] === b) this.parts.push(i);
    // axes along the longest wall
    let best = 0, ux = 1, uz = 0; for (const i of this.parts) for (let a = B.off[i], n = B.off[i + 1], j = a; j < n; j++) { const k = j + 1 < n ? j + 1 : a, x = f[k * 2] - f[j * 2], z = f[k * 2 + 1] - f[j * 2 + 1], l = Math.hypot(x, z); if (l > best) { best = l; ux = x / l; uz = z / l; } } this.ux = ux; this.uz = uz;
    let s0 = 1e9, s1 = -1e9, w0 = 1e9, w1 = -1e9, top = -1e9; for (const i of this.parts) { top = Math.max(top, B.top[i]); for (let j = B.off[i]; j < B.off[i + 1]; j++) { const x = f[j * 2], z = f[j * 2 + 1], s = x * ux + z * uz, w = -x * uz + z * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); w0 = Math.min(w0, w); w1 = Math.max(w1, w); } }
    const LX = Math.max(1, s1 - s0), LZ = Math.max(1, w1 - w0), y0 = this.y0 = I[b * 6 + 1], H = Math.max(2.2, top - y0), step = Math.max(4.3, Math.sqrt(LX * LZ / 130)); const nx = this.nx = Math.max(1, Math.round(LX / step)), nz = this.nz = Math.max(1, Math.round(LZ / step)), ny = this.ny = Math.max(H < 3.4 ? 1 : 2, Math.min(28, Math.floor(1900 / (nx * nz)) || 1, Math.round(H / 3.9)));
    this.H = H; this.du = LX / nx; this.dw = LZ / nz; this.dh = H / ny; const s = (s0 + s1) / 2, w = (w0 + w1) / 2; this.cx = s * ux - w * uz; this.cz = s * uz + w * ux; const N = this.N = nx * ny * nz, C = nx * nz; this.C = C; this.real = new Uint8Array(N); this.alive = new Uint8Array(N); this.hp = new Float32Array(N); this.tops = new Float32Array(C).fill(-1e9);
    let any = 0; for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const c = i + k * nx, need = new Uint8Array(ny); for (let q = 0; q < 9; q++) { const [x, z] = this.xz(i + (q % 3 - 1) * .36, k + ((q / 3 | 0) - 1) * .36); for (const e of this.parts) { if (!inside(f, B.off[e], B.off[e + 1], x, z)) continue; const y1 = roofY(B, e, x, z), y = B.base[e]; if (y1 > this.tops[c]) this.tops[c] = y1; for (let j = 0; j < ny; j++) { const a = y0 + j * this.dh; if (y1 > a + this.dh * .22 && y < a + this.dh * .7) need[j]++; } } } for (let j = 0; j < ny; j++) if (need[j] > 1) { this.real[c + j * C] = 1; any++; } }
    if (!any) { this.real.fill(1); this.tops.fill(top); any = N; } this.count = this.left = any; this.alive.set(this.real); this.hp0 = 34 * (this.du * this.dw * this.dh / 78) ** .4 * (H > 40 ? 1.35 : 1); this.hp.fill(this.hp0); this.floor = new Uint16Array(ny); for (let n = 0; n < N; n++) if (this.real[n]) this.floor[n / C | 0]++;
    // parts of the drawn building that stick out of every block belong to the nearest one
    this.near = new Uint16Array(N); let a = 0, e = 0; this.near.fill(65535); for (let n = 0; n < N; n++) if (this.real[n]) { this.near[n] = n; Q[e++] = n; } while (a < e) { const n = Q[a++]; this.around(n, (m) => { if (this.near[m] === 65535) { this.near[m] = this.near[n]; Q[e++] = m; } }); }
    this.reach(); this.first = COST.slice(0, N);
  }
  xz(i, k) { const u = (i + .5 - this.nx / 2) * this.du, w = (k + .5 - this.nz / 2) * this.dw; return [this.cx + u * this.ux - w * this.uz, this.cz + u * this.uz + w * this.ux]; } // middle of a column, in metres on its tile
  split(n) { const c = n % this.C; return [c % this.nx, n / this.C | 0, c / this.nx | 0]; }
  y(n) { return this.y0 + ((n / this.C | 0) + .5) * this.dh; }
  top(n) { const j = n / this.C | 0, y = this.y0 + (j + 1) * this.dh; return n + this.C < this.N && this.real[n + this.C] ? y : Math.min(y + this.dh, this.tops[n % this.C]); }
  around(n, cb) { const { nx, nz, C, N } = this, c = n % C, i = c % nx, k = c / nx | 0; if (n >= C) cb(n - C, 3); if (n + C < N) cb(n + C, 2); if (i) cb(n - 1, 0); if (i < nx - 1) cb(n + 1, 1); if (k) cb(n - nx, 4); if (k < nz - 1) cb(n + nx, 5); }
  at(x, y, z) { // block at a point on the tile, or -1
    const dx = x - this.cx, dz = z - this.cz, i = Math.floor((dx * this.ux + dz * this.uz) / this.du + this.nx / 2), k = Math.floor((-dx * this.uz + dz * this.ux) / this.dw + this.nz / 2), j = Math.floor((y - this.y0) / this.dh); return i < 0 || k < 0 || j < 0 || i >= this.nx || k >= this.nz || j >= this.ny ? -1 : i + k * this.nx + j * this.C;
  }
  reach() { // how far sideways each standing block is from something that goes straight down to the foundation
    const { N, C, alive } = this; COST.fill(65535, 0, N); let head = 4096, tail = 4096; // Q as a queue that can also be fed at the front
    for (let n = 0; n < C; n++) if (alive[n]) { COST[n] = 0; Q[tail++] = n; } if (tail === head) for (let n = 0; n < N; n++) if (alive[n] && !this.real[n - C]) { COST[n] = 0; Q[tail++] = n; }
    while (head < tail) { const n = Q[head++], c = COST[n]; this.around(n, (m, s) => { if (!alive[m]) return; const d = c + (s === 2 ? 0 : 1); if (d >= COST[m]) return; COST[m] = d; if (s === 2 && head > 0) Q[--head] = m; else if (tail < Q.length) Q[tail++] = m; }); }
  }
  falls() { // blocks that nothing carries any more, as connected groups
    if (!this.left) return []; const { N, C, ny, alive } = this, hang = new Uint8Array(N); let n = 0; if (this.left < this.count * RUIN) { hang.set(alive); n = this.left; } else {
      this.reach(); for (let m = 0; m < N; m++) if (alive[m] && COST[m] > this.first[m] + SPAN) { hang[m] = 1; n++; }
      for (let j = 0; j < ny - 1; j++) { let s = 0; for (let c = 0; c < C; c++) { const m = c + j * C; if (alive[m] && !hang[m]) s += .35 + .65 * this.hp[m] / this.hp0; } if (this.floor[j] && s < this.floor[j] * WEAK) { for (let m = (j + 1) * C; m < N; m++) if (alive[m] && !hang[m]) { hang[m] = 1; n++; } break; } } }
    if (!n) return []; const out = []; for (let m = 0; m < N; m++) { if (!hang[m]) continue; const g = [m]; hang[m] = 0; for (let i = 0; i < g.length; i++) this.around(g[i], (q) => { if (hang[q]) { hang[q] = 0; g.push(q); } }); out.push(g); } return out.sort((a, b) => b.length - a.length);
  }
  // nearest standing block a ray enters: distance or -1, with the side in `out`
  ray(ox, oy, oz, d, max, out) {
    const { ux, uz, du, dw, dh, nx, ny, nz } = this, X = ox - this.cx, Z = oz - this.cz, o = [(X * ux + Z * uz) / du + nx / 2, (oy - this.y0) / dh, (-X * uz + Z * ux) / dw + nz / 2], v = [(d.x * ux + d.z * uz) / du, d.y / dh, (-d.x * uz + d.z * ux) / dw], n = [nx, ny, nz]; let t0 = 0, t1 = max, ax = -1;
    for (let i = 0; i < 3; i++) { if (Math.abs(v[i]) < 1e-9) { if (o[i] < 0 || o[i] > n[i]) return -1; continue; } let a = -o[i] / v[i], b = (n[i] - o[i]) / v[i]; if (a > b) [a, b] = [b, a]; if (a > t0) { t0 = a; ax = i; } if (b < t1) t1 = b; if (t0 >= t1) return -1; }
    const c = [0, 0, 0], nt = [0, 0, 0], st = [0, 0, 0]; for (let i = 0; i < 3; i++) { const p = o[i] + v[i] * (t0 + 1e-5); c[i] = Math.min(n[i] - 1, Math.max(0, Math.floor(p))); st[i] = v[i] > 0 ? 1 : -1; nt[i] = Math.abs(v[i]) < 1e-9 ? 1e12 : (c[i] + (v[i] > 0 ? 1 : 0) - o[i]) / v[i]; }
    for (let g = 0; g < 200; g++) { const m = c[0] + c[2] * nx + c[1] * this.C; if (this.alive[m]) { let t = t0, a = ax; const top = this.top(m), last = m + this.C >= this.N || !this.real[m + this.C]; if (last && oy + d.y * t > top) { const s = d.y < 0 ? (top - oy) / d.y : 1e12, e = Math.min(nt[0], nt[2]); if (s < e) { t = s; a = 1; } else t = -1; } if (t >= 0) { if (t > max) return -1; out.nx = out.ny = out.nz = 0; const s = a < 0 ? 0 : -st[a]; if (a === 0) { out.nx = ux * s; out.nz = uz * s; } else if (a === 2) { out.nx = -uz * s; out.nz = ux * s; } else out.ny = s || 1; out.cell = m; return t; } }
      ax = nt[0] < nt[1] ? (nt[0] < nt[2] ? 0 : 2) : nt[1] < nt[2] ? 1 : 2; t0 = nt[ax]; if (t0 > t1) return -1; c[ax] += st[ax]; if (c[ax] < 0 || c[ax] >= n[ax]) return -1; nt[ax] += 1 / Math.abs(v[ax]); } return -1;
  }
}
