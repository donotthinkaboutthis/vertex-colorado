import { shardMesh, SHAPES, BLOCK, KIND } from './shards.js';
// The debris on screen: a fixed set of rigid bodies that is filled once and only ever reused. No objects are made while playing.
export const CAP = 150, LIFE = 4, SHRINK = .45, SLEEP = .35; // chunks at once, seconds before a chunk goes, how long it shrinks, m/s below which it sleeps
const R = Math.random, G = 17, r = new Float32Array(9), k = [0, 0, 0], hit = { y: 0, nx: 0, nz: 0, d: 0 };

export class Pool {
  constructor(scene, world) {
    const f = (n) => new Float32Array(CAP * n); this.w = world; this.p = new Float64Array(CAP * 3); this.v = f(3); this.q = f(4); this.o = f(3); this.s = f(3); this.h = f(3); this.c = f(3); this.at = new Float64Array(CAP * 2); this.floor = f(1); this.t = f(1).fill(-1); this.life = f(1); this.still = f(1); this.seed = f(1); this.shape = new Uint8Array(CAP); this.kind = new Uint8Array(CAP); this.sleep = new Uint8Array(CAP);
    this.n = 0; this.awake = 0; this.tick = 0; this.mesh = shardMesh(CAP); scene.add(this.mesh); this.walls = null; // set by the ruins: pushes a point out of standing blocks
  }
  get room() { return CAP - this.n; }
  // a free place, or the oldest chunk if it has been around for at least `age` seconds
  take(age) { let old = -1, best = age; for (let i = 0; i < CAP; i++) { if (this.t[i] < 0) { this.n++; return i; } if (this.t[i] > best) { best = this.t[i]; old = i; } } return old; }
  add(age, kind, shape, x, y, z, sx, sy, sz, cr, cg, cb, vx, vy, vz, spin, life = LIFE) {
    const i = this.take(age); if (i < 0) return -1; const a = i * 3, h = SHAPES[shape]; this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.v[a] = vx; this.v[a + 1] = vy; this.v[a + 2] = vz; this.s[a] = sx; this.s[a + 1] = sy; this.s[a + 2] = sz; this.h[a] = h.hx * sx; this.h[a + 1] = h.hy * sy; this.h[a + 2] = sz / 2; this.c[a] = cr; this.c[a + 1] = cg; this.c[a + 2] = cb;
    this.o[a] = (R() - .5) * spin; this.o[a + 1] = (R() - .5) * spin; this.o[a + 2] = (R() - .5) * spin; const b = i * 4; this.q[b] = this.q[b + 1] = this.q[b + 2] = 0; this.q[b + 3] = 1; this.t[i] = 0; this.life[i] = life; this.still[i] = 0; this.sleep[i] = 0; this.shape[i] = shape; this.kind[i] = kind; this.seed[i] = R(); this.at[i * 2] = 1e12; return i;
  }
  turn(i, x, y, z, w) { const b = i * 4; this.q[b] = x; this.q[b + 1] = y; this.q[b + 2] = z; this.q[b + 3] = w; }
  bit(x, y, z, size, r0, g0, b0, vx, vy, vz) { const i = this.add(1.2, KIND.bit, BLOCK, x, y, z, size, size * (.5 + R() * .4), size * (.4 + R() * .5), r0, g0, b0, vx, vy, vz, 16, 1.8 + R() * 1.8); if (i >= 0) { const a = R() * 3, b = Math.sin(a), c = R() * 6.28; this.turn(i, b * Math.cos(c), b * Math.sin(c), 0, Math.cos(a)); } return i; }
  free(i) { this.t[i] = -1; this.n--; }

  step(dt) {
    this.tick++; let awake = 0; const { p, v, q, o, h } = this; for (let i = 0; i < CAP; i++) {
      if (this.t[i] < 0) continue; if ((this.t[i] += dt) > this.life[i] + SHRINK) { this.free(i); continue; } if (this.sleep[i]) continue; awake++;
      const a = i * 3, b = i * 4; v[a + 1] -= G * dt; p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt;
      { const x = q[b], y = q[b + 1], z = q[b + 2], w = q[b + 3], e = dt / 2, X = o[a], Y = o[a + 1], Z = o[a + 2], nx = x + e * (X * w + Y * z - Z * y), ny = y + e * (Y * w + Z * x - X * z), nz = z + e * (Z * w + X * y - Y * x), nw = w - e * (X * x + Y * y + Z * z), l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw); q[b] = nx * l; q[b + 1] = ny * l; q[b + 2] = nz * l; q[b + 3] = nw * l; }
      if (Math.abs(p[a] - this.at[i * 2]) + Math.abs(p[a + 2] - this.at[i * 2 + 1]) > .7) { this.at[i * 2] = p[a]; this.at[i * 2 + 1] = p[a + 2]; this.floor[i] = this.w.surface(p[a], p[a + 2], p[a + 1], _s).y; }
      let y = this.floor[i]; if (this.walls && this.t[i] > .12 && this.walls(p[a], p[a + 1], p[a + 2], hit)) { if (hit.d) { p[a] += hit.nx * hit.d; p[a + 2] += hit.nz * hit.d; const u = v[a] * hit.nx + v[a + 2] * hit.nz; if (u < 0) { v[a] -= hit.nx * u * 1.25; v[a + 2] -= hit.nz * u * 1.25; } } if (hit.y > y) y = hit.y; }
      const far = h[a] + h[a + 1] + h[a + 2]; if (p[a + 1] - far > y) { this.still[i] = 0; continue; } if (this.land(i, a, b, y, dt)) { // asleep as soon as it lies there slowly
        const sp = Math.hypot(v[a], v[a + 1], v[a + 2]) + Math.hypot(o[a], o[a + 1], o[a + 2]) * Math.max(h[a], h[a + 1]) * .5; if (sp < SLEEP) { if ((this.still[i] += dt) > .05) { this.sleep[i] = 1; v[a] = v[a + 1] = v[a + 2] = o[a] = o[a + 1] = o[a + 2] = 0; } } else this.still[i] = 0; }
    } this.awake = awake;
  }
  land(i, a, b, y, dt) { // corners below the floor push back, so slabs tip over and come to lie flat
    const { p, v, q, o, h } = this, x = q[b], yq = q[b + 1], z = q[b + 2], w = q[b + 3]; r[0] = 1 - 2 * (yq * yq + z * z); r[1] = 2 * (x * yq - z * w); r[2] = 2 * (x * z + yq * w); r[3] = 2 * (x * yq + z * w); r[4] = 1 - 2 * (x * x + z * z); r[5] = 2 * (yq * z - x * w); r[6] = 2 * (x * z - yq * w); r[7] = 2 * (yq * z + x * w); r[8] = 1 - 2 * (x * x + yq * yq);
    const hx = h[a], hy = h[a + 1], hz = h[a + 2], ix = 3 / (hy * hy + hz * hz + .02), iy = 3 / (hx * hx + hz * hz + .02), iz = 3 / (hx * hx + hy * hy + .02); let deep = 0, n = 0;
    const kick = (rx, ry, rz, jx, jy, jz) => { v[a] += jx; v[a + 1] += jy; v[a + 2] += jz; const tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx, lx = (r[0] * tx + r[3] * ty + r[6] * tz) * ix, ly = (r[1] * tx + r[4] * ty + r[7] * tz) * iy, lz = (r[2] * tx + r[5] * ty + r[8] * tz) * iz; o[a] += r[0] * lx + r[1] * ly + r[2] * lz; o[a + 1] += r[3] * lx + r[4] * ly + r[5] * lz; o[a + 2] += r[6] * lx + r[7] * ly + r[8] * lz; };
    for (let u = 0; u < 2; u++) for (let c = 0; c < 8; c++) {
      const X = c & 1 ? hx : -hx, Y = c & 2 ? hy : -hy, Z = c & 4 ? hz : -hz, ry = r[3] * X + r[4] * Y + r[5] * Z, d = y - (p[a + 1] + ry); if (d < -.02) continue; n++; if (d > deep) deep = d; const rx = r[0] * X + r[1] * Y + r[2] * Z, rz = r[6] * X + r[7] * Y + r[8] * Z, vy = v[a + 1] + o[a + 2] * rx - o[a] * rz; if (vy >= 0) continue;
      const tx = -rz, tz = rx, lx = (r[0] * tx + r[6] * tz), ly = (r[1] * tx + r[7] * tz), lz = (r[2] * tx + r[8] * tz), j = -vy * (vy < -3 ? 1.22 : 1) / (1 + lx * lx * ix + ly * ly * iy + lz * lz * iz), vx = v[a] + o[a + 1] * rz - o[a + 2] * ry, vz = v[a + 2] + o[a] * ry - o[a + 1] * rx, l = Math.hypot(vx, vz), f = l > 1e-3 ? Math.min(.62 * j, l * .35) / l : 0; kick(rx, ry, rz, -vx * f, j, -vz * f);
    }
    if (!n) return false; p[a + 1] += Math.max(0, deep - .01) * .5; const e = Math.exp(-(n > 5 ? 9 : 3) * dt); // more grip once it lies on several corners
    o[a] *= e; o[a + 1] *= e; o[a + 2] *= e; v[a] *= e; v[a + 2] *= e; return true;
  }
  draw() {
    const d = this.mesh.data.array, O = this.w.origin; let n = 0; for (let i = 0; i < CAP; i++) { const t = this.t[i]; if (t < 0) continue; const a = i * 3, b = i * 4, m = n++ * 16, s = t > this.life[i] ? Math.max(.001, 1 - (t - this.life[i]) / SHRINK) : 1; d[m] = this.p[a] - O.x; d[m + 1] = this.p[a + 1] - O.y - (1 - s) * this.h[a + 2] * .5; d[m + 2] = this.p[a + 2] - O.z; d[m + 3] = this.shape[i]; d[m + 4] = this.q[b]; d[m + 5] = this.q[b + 1]; d[m + 6] = this.q[b + 2]; d[m + 7] = this.q[b + 3]; d[m + 8] = this.s[a] * s; d[m + 9] = this.s[a + 1] * s; d[m + 10] = this.s[a + 2] * s; d[m + 11] = this.seed[i]; d[m + 12] = this.c[a]; d[m + 13] = this.c[a + 1]; d[m + 14] = this.c[a + 2]; d[m + 15] = this.kind[i]; }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.mesh.data.clearUpdateRanges(); this.mesh.data.addUpdateRange(0, n * 16); this.mesh.data.needsUpdate = true; }
  }
  clear() { this.t.fill(-1); this.n = 0; this.awake = 0; }
}
const _s = {};
