import { TILE, roofY } from '../world/format.js';
// Finding out what a shot or a blast touches. Everything works in absolute map metres.
const CELL = 64, cut = {};
const PEOPLE = 1.75;

// Entry distance of a ray into a turned box, or -1. (ux, uz) is the direction of the long side.
function box(o, d, cx, cy, cz, ux, uz, hl, hh, hw) {
  const x = o.x - cx, y = o.y - cy, z = o.z - cz, a = [x * ux + z * uz, y, -x * uz + z * ux], b = [d.x * ux + d.z * uz, d.y, -d.x * uz + d.z * ux], h = [hl, hh, hw]; let t0 = 0, t1 = 1e9;
  for (let i = 0; i < 3; i++) { if (Math.abs(b[i]) < 1e-7) { if (Math.abs(a[i]) > h[i]) return -1; continue; } let p = (-h[i] - a[i]) / b[i], q = (h[i] - a[i]) / b[i]; if (p > q) [p, q] = [q, p]; if (p > t0) t0 = p; if (q < t1) t1 = q; if (t0 > t1) return -1; } return t0;
}
function ball(o, d, x, y, z, r) { const a = x - o.x, b = y - o.y, c = z - o.z, t = a * d.x + b * d.y + c * d.z; if (t < 0) return -1; const m = a * a + b * b + c * c - t * t; return m < r * r ? Math.max(0, t - Math.sqrt(r * r - m)) : -1; }

export class Targets {
  constructor(world, life, props) { this.w = world; this.life = life; this.props = props; }

  // First thing along a ray: { d, k, x, y, z, nx, ny, nz, t, b, o }. k is ground, bld, car, man, ski, tree, mark, alien or none
  ray(o, d, max, { trees = 0, pad = 0, only = false } = {}, out = {}) {
    out.k = 'none'; out.d = max; out.o = out.t = null; out.b = -1; out.nx = -d.x; out.ny = -d.y; out.nz = -d.z; if (!only) { this.solid(o, d, out); if (trees) this.trees(o, d, Math.min(out.d, trees), out); }
    for (const c of this.life.cars) { if (c.X === undefined) continue; const m = this.life.models[c.m], h = m.half + .1, t = box(o, d, c.X, c.Y + h, c.Z, c.dx, c.dz, m.len / 2 + pad, h + pad, 1.05 + pad); if (t >= 0 && t < out.d) { out.d = t; out.k = 'car'; out.o = c; } }
    for (const [L, k] of [[this.life.people, 'man'], [this.life.skiers, 'ski']]) for (const c of L) { if (c.X === undefined) continue; if (c.fig && pad < .2) { const q = this.life.folk.ray(c, c.X, c.Y, c.Z, o, d, out.d); if (q && q.t < out.d) { out.d = q.t; out.k = k; out.o = c; out.part = q.part; out.bone = q.bone; } continue; } const t = ball(o, d, c.X, c.Y + 1, c.Z, .95 + pad); if (t >= 0 && t < out.d) { out.d = t; out.k = k; out.o = c; out.part = null; out.bone = undefined; } }
    if (pad < .2 && this.fallen) for (const c of this.fallen()) if (c.D) { const D = c.D, q = this.life.folk.ray(c.who, D.o[0], D.o[1], D.o[2], o, d, out.d); if (q && q.t < out.d) { out.d = q.t; out.k = 'fallen'; out.o = c; out.part = q.part; out.bone = q.bone; } }
    if (!only) for (const m of this.props.marks) { const u = m.userData; if (!m.visible || u.dead || u.rock || !u.w) continue; const t = ball(o, d, u.w[0], u.w[1] + u.high, u.w[2], u.wide); if (t >= 0 && t < out.d) { out.d = t; out.k = 'mark'; out.o = m; } } this.town?.ray(o, d, out); this.wild?.ray(o, d, out, pad); this.inv?.ray(o, d, out, pad);
    out.x = o.x + d.x * out.d; out.y = o.y + d.y * out.d; out.z = o.z + d.z * out.d; return out;
  }
  // ground and buildings, one 64 m map cell after the other
  solid(o, d, out) {
    const w = this.w, H = Math.hypot(d.x, d.z), sx = d.x > 0 ? 1 : -1, sz = d.z > 0 ? 1 : -1, dx = Math.abs(d.x) > 1e-6 ? CELL / Math.abs(d.x) : 1e12, dz = Math.abs(d.z) > 1e-6 ? CELL / Math.abs(d.z) : 1e12;
    let cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL), tx = Math.abs(d.x) > 1e-6 ? ((cx + (d.x > 0 ? 1 : 0)) * CELL - o.x) / d.x : 1e12, tz = Math.abs(d.z) > 1e-6 ? ((cz + (d.z > 0 ? 1 : 0)) * CELL - o.z) / d.z : 1e12, a = 0, pa = 0, gone = o.y - w.heightAt(o.x, o.z);
    for (let n = 0; n < 400 && a < out.d; n++) {
      const b = Math.min(tx, tz, out.d); this.cell(o, d, cx, cz, a, b, out);
      // the ground: finer steps close to the start, coarser far out
      const st = Math.max(7, a * .02), m = Math.max(1, Math.ceil((Math.min(b, out.d) - a) * Math.max(H, .3) / st)); let hit = false; for (let i = 1; i <= m; i++) { const t = a + (Math.min(b, out.d) - a) * i / m, g = o.y + d.y * t - w.heightAt(o.x + d.x * t, o.z + d.z * t); if (g < 0 && gone >= 0) { let p = pa, q = t; for (let k = 0; k < 9; k++) { const r = (p + q) / 2; if (o.y + d.y * r < w.heightAt(o.x + d.x * r, o.z + d.z * r)) q = r; else p = r; } if (q < out.d) { out.d = q; out.k = 'ground'; const x = o.x + d.x * q, z = o.z + d.z * q, e = 2, u = w.heightAt(x - e, z) - w.heightAt(x + e, z), v = w.heightAt(x, z - e) - w.heightAt(x, z + e), l = Math.hypot(u, 2 * e, v); out.nx = u / l; out.ny = 2 * e / l; out.nz = v / l; } hit = true; break; } gone = g; pa = t; } if (hit) return;
      if (tx < tz) { cx += sx; a = tx; tx += dx; } else { cz += sz; a = tz; tz += dz; } if (a > 1e11) return;
    }
  }
  cell(o, d, cx, cz, a, b, out) {
    const w = this.w, t = w.tiles.get(`t${cx >> 5}_${cz >> 5}`); if (!t) return; const B = t.bld, f = B.feet, k = (cx & 31) + (cz & 31) * 32, D = t.gb.d, ox = o.x - t.wx, oz = o.z - t.wz, lo = Math.min(o.y + d.y * a, o.y + d.y * Math.min(b, 1e5));
    for (let c = t.gb.o[k], e = t.gb.o[k + 1]; c < e; c++) {
      const i = D[c], top = B.top[i], bot = B.base[i] - 1; if (lo > top) continue; if (w.state(t, B.own[i]) === 255) { const q = t.ruins?.get(B.own[i]); if (q && q.on) q.ray(o, d, out); continue; } const p = B.off[i], q = B.off[i + 1]; if (B.roof[i]) { this.roof(B, i, ox, o.y, oz, d, p, q, bot, t, out); continue; } let best = out.d, nx = 0, ny = 1, nz = 0, got = false;
      if (d.y < 0 && o.y > top) { const s = (top - o.y) / d.y; if (s < best && inside(f, p, q, ox + d.x * s, oz + d.z * s)) { best = s; got = true; } }
      for (let j = p, h = q - 1; j < q; h = j++) { const ax = f[h * 2], az = f[h * 2 + 1], ex = f[j * 2] - ax, ez = f[j * 2 + 1] - az, m = d.x * ez - d.z * ex; if (Math.abs(m) < 1e-9) continue; const u = ((ax - ox) * d.z - (az - oz) * d.x) / m; if (u < 0 || u > 1) continue; const s = ((ax - ox) * ez - (az - oz) * ex) / m; if (s < 0 || s >= best) continue; const y = o.y + d.y * s; if (y > top || y < bot) continue; best = s; got = true; const l = Math.hypot(ex, ez), g = m > 0 ? -1 : 1; nx = ez / l * g; ny = 0; nz = -ex / l * g; }
      if (got) { out.d = best; out.k = 'bld'; out.t = t; out.b = B.own[i]; out.nx = nx; out.ny = ny; out.nz = nz; }
    }
  }
  // a part with a pitched or a measured roof: the walls up to the eaves above that spot, then the roof itself
  roof(B, i, ox, oy, oz, d, p, q, bot, t, out) {
    const f = B.feet, D = B.rd, r = B.roof[i], Y = (s, e = 0) => roofY(B, i, ox + d.x * (s + e), oz + d.z * (s + e)); let best = out.d, nx = 0, ny = 1, nz = 0, got = false, s0 = 1e9, s1 = -1e9; const inn = inside(f, p, q, ox, oz);
    for (let j = p, h = q - 1; j < q; h = j++) { const ax = f[h * 2], az = f[h * 2 + 1], ex = f[j * 2] - ax, ez = f[j * 2 + 1] - az, m = d.x * ez - d.z * ex; if (Math.abs(m) < 1e-9) continue; const u = ((ax - ox) * d.z - (az - oz) * d.x) / m; if (u < 0 || u > 1) continue; const s = ((ax - ox) * ez - (az - oz) * ex) / m; if (s < 0) continue; s0 = Math.min(s0, s); s1 = Math.max(s1, s); if (s >= best) continue; const y = oy + d.y * s, l = Math.hypot(ex, ez), g = m > 0 ? -1 : 1, X = ez / l * g, Z = -ex / l * g; if (y < bot || y > roofY(B, i, ox + d.x * s - X * .1, oz + d.z * s - Z * .1)) continue; best = s; got = true; nx = X; ny = 0; nz = Z; }
    if (s1 < 0 && !inn) return; if (inn) { s0 = 0; if (s1 < 0) s1 = best; }
    if (D[r] === 5) { // every triangle of the survey
      const V = r + 4, T = V + D[r + 2] * 3, e = T + D[r + 3] * 3; for (let k = T; k < e; k += 3) {
        const a = V + D[k] * 3, b = V + D[k + 1] * 3, c = V + D[k + 2] * 3, ax = D[a], ay = D[a + 1], az = D[a + 2], ux = D[b] - ax, uy = D[b + 1] - ay, uz = D[b + 2] - az, vx = D[c] - ax, vy = D[c + 1] - ay, vz = D[c + 2] - az, X = uy * vz - uz * vy, Y = uz * vx - ux * vz, Z = ux * vy - uy * vx, m = X * d.x + Y * d.y + Z * d.z; if (Math.abs(m) < 1e-9) continue;
        const s = (X * (ax - ox) + Y * (ay - oy) + Z * (az - oz)) / m; if (s < 0 || s >= best) continue; const px = ox + d.x * s - ax, pz = oz + d.z * s - az, w = ux * vz - uz * vx; if (Math.abs(w) < 1e-9) continue; const g = (px * vz - pz * vx) / w, h = (ux * pz - uz * px) / w; if (g < 0 || h < 0 || g + h > 1) continue; best = s; got = true; const l = Math.hypot(X, Y, Z) * (Y < 0 ? -1 : 1); nx = X / l; ny = Y / l; nz = Z / l;
      }
    } else { const a = s0 + .02, b = Math.min(s1, best); if (oy + d.y * a > Y(a)) { let u = a; for (let k = 1; k <= 10; k++) { const v = a + (b - a) * k / 10; if (oy + d.y * v > Y(v)) { u = v; continue; } let w = v; for (let n = 0; n < 9; n++) { const c = (u + w) / 2; if (oy + d.y * c > Y(c)) u = c; else w = c; } if (w < best) { best = w; got = true; const x = ox + d.x * w, z = oz + d.z * w, X = roofY(B, i, x - .2, z) - roofY(B, i, x + .2, z), Z = roofY(B, i, x, z - .2) - roofY(B, i, x, z + .2), l = Math.hypot(X, .4, Z); nx = X / l; ny = .4 / l; nz = Z / l; } break; } } }
    if (got) { out.d = best; out.k = 'bld'; out.t = t; out.b = B.own[i]; out.nx = nx; out.ny = ny; out.nz = nz; }
  }
  groves(x, z, r, cb) { // every group of trees that reaches into a circle, each once
    for (const t of this.w.tiles.values()) { if (this.w.tileDist(t.x, t.z, cut.set(x, z)) > r + 8) continue; for (const e of t.trees) { if (e.lod === 'mid') continue; if (e.lod === 'near' && (Math.abs(t.wx + e.cx - x) > r + 136 || Math.abs(t.wz + e.cz - z) > r + 136)) continue; cb(e, t); } }
  }
  trees(o, d, max, out) {
    const H = Math.hypot(d.x, d.z) || 1e-6, L = max * H; this.groves(o.x + d.x * max / 2, o.z + d.z * max / 2, L / 2, (e, t) => { if (e.lod === 'far') return; const cx = t.wx + e.cx - o.x, cz = t.wz + e.cz - o.z; if (Math.abs(cx * d.z - cz * d.x) / H > 190) return; const p = e.d.aT.array; for (let i = 0; i < e.d.n; i++) { const s = p[i * 4 + 3]; if (!s) continue; const x = p[i * 4] + t.wx - o.x, z = p[i * 4 + 2] + t.wz - o.z, u = (x * d.x + z * d.z) / (H * H); if (u < 0 || u > out.d || u > max) continue; const v = Math.abs(x * d.z - z * d.x) / H, y = o.y + d.y * u - p[i * 4 + 1]; if (y < 0 || y > s * .95 || v > s * .05 + (1 - y / s) * s * .11) continue; out.d = u; out.k = 'tree'; out.o = e; out.t = t; out.b = i; } });
  }

  // cb(tile, building, distance to its wall, lowest ground, highest top) for every standing building within r
  around(x, z, r, cb) {
    const w = this.w, seen = new Map(), x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) { const t = w.tiles.get(`t${cx >> 5}_${cz >> 5}`); if (!t) continue; const B = t.bld, f = B.feet, k = (cx & 31) + (cz & 31) * 32, D = t.gb.d, lx = x - t.wx, lz = z - t.wz, ts = (t.x * 64 + t.z) * 65536; for (let c = t.gb.o[k], e = t.gb.o[k + 1]; c < e; c++) { const i = D[c], b = B.own[i]; if (w.state(t, b) === 255 && !t.ruins?.get(b)?.on) continue; const dd = near(f, B.off[i], B.off[i + 1], lx, lz); if (dd > r) continue; const s = seen.get(ts + b); if (s) { s[2] = Math.min(s[2], dd); s[3] = Math.min(s[3], B.base[i]); s[4] = Math.max(s[4], B.top[i]); } else seen.set(ts + b, [t, b, dd, B.base[i], B.top[i]]); } }
    for (const s of seen.values()) cb(...s);
  }
}
const inside = (f, p, q, x, z) => { let c = false; for (let j = p, h = q - 1; j < q; h = j++) { const zi = f[j * 2 + 1], zj = f[h * 2 + 1]; if (zi > z !== zj > z && x < (f[h * 2] - f[j * 2]) * (z - zi) / (zj - zi) + f[j * 2]) c = !c; } return c; };
const near = (f, p, q, x, z) => { if (inside(f, p, q, x, z)) return 0; let d = 1e9; for (let j = p, h = q - 1; j < q; h = j++) { const ax = f[h * 2], az = f[h * 2 + 1], ex = f[j * 2] - ax, ez = f[j * 2 + 1] - az, g = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(x - ax - ex * g, z - az - ez * g)); } return d; };
cut.set = (x, z) => { cut.x = x; cut.z = z; return cut; };
export { TILE, PEOPLE };
