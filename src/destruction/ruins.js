import * as THREE from 'three';
import { Part, PAINT } from '../player/build.js';
import { ruinMat, ruinDepth, maskTex } from '../world/materials.js';
import { Q as BQ, PAD } from '../world/buildings.js';
import { roofY } from '../world/format.js';
import { K } from '../player/fx.js';
import { Grid } from './grid.js';
import { Pool } from './pool.js';
import { CUTS, PER, BLOCK, KIND, SHAPES as INFO } from './shards.js';
// Buildings coming apart block by block. A block that takes enough damage is swapped for a ready set of 8 to 15 chunks, whatever
// it carried comes down as one rigid piece that breaks up from the bottom as it lands, and dust covers the swap.
const V3 = THREE.Vector3, R = Math.random, A = new V3(), B = new V3(), D = new V3(), W = new V3(), P = new V3(), M = new THREE.Matrix4(), N = new THREE.Matrix4(), Qa = new THREE.Quaternion(), Qb = new THREE.Quaternion(), ONE = new V3(1, 1, 1), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const RUINS = 40, ROOMS = 2600, FALL = 14, SETS = 9; // damaged buildings kept as meshes, inner walls and floors drawn, gravity for the big pieces, chunk sets swapped in per frame
const INNER = [[.36, .29, .20], [.17, .24, .25], [.33, .18, .13], [.30, .29, .23], [.20, .23, .15]];

class Ruin {
  constructor(o, t, b) { this.o = o; this.key = t.key + '_' + b; this.b = b; this.g = new Grid(t, b); this.soot = { value: 0 }; this.mask = maskTex(this.g); this.on = false; this.wait = 0; this.check = 0; this.rooms = null; this.fall = new Float32Array(this.g.C); this.heaps = []; this.heapT = 0; this.stamp = 0; this.lost = this.seen = 0; this.bind(t); this.paint(); }
  bind(t) { this.t = t; this.g.t = t; (t.ruins ||= new Map()).set(this.b, this); const I = t.bld.info, k = this.b * 6, c = t.bld.col; this.x = I[k] + t.wx; this.y = I[k + 1]; this.z = I[k + 2] + t.wz; this.H = this.g.H; this.A = I[k + 4]; this.col = [0, 1, 2].map((i) => (c[this.b * 3 + i] / 255) ** 2.2); }
  paint(g = this.g) { const d = this.mask.image.data; for (let n = 0; n < g.N; n++) d[n] = g.alive[g.near[n]] ? 255 : 0; this.mask.needsUpdate = true; this.rooms = null; }
  // ---- the drawn building, taken out of the block it was merged with ----
  ask() { if (this.mesh || this.asked) return; this.asked = true; this.o.w.one(this.t, this.b).then((r) => { this.asked = false; if (this.dead || !r?.mesh || this.o.w.tiles.get(this.t.key) !== this.t) return; this.base = r.mesh.base; this.geo = this.o.w.bldGeo(r.mesh); this.mesh = this.shape(this.mask); this.on = true; this.o.w.mark(this.t, this.b, 255); this.place(); if (this.g.left < this.g.count) this.check = Math.max(this.check, .02); }); }
  shape(mask) { const mat = ruinMat(this.g, this.base, mask, this.soot), m = new THREE.Mesh(this.geo, mat); m.customDepthMaterial = ruinDepth(mat.userData.u); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1; this.o.e.scene.add(m); return m; }
  local(m) { return m.makeScale(1 / BQ, 1 / BQ, 1 / BQ).setPosition(this.t.wx - PAD, this.base, this.t.wz - PAD); }
  place() { const O = this.o.w.origin, m = this.mesh; this.local(m.matrix); m.matrix.elements[12] -= O.x; m.matrix.elements[13] -= O.y; m.matrix.elements[14] -= O.z; m.matrixWorldNeedsUpdate = true; }
  drop() { if (this.mesh) { this.o.e.scene.remove(this.mesh); this.mesh.material.dispose(); this.mesh.customDepthMaterial.dispose(); this.geo.dispose(); this.mesh = null; } this.on = false; }
  mid(n, out) { const g = this.g, [i, , k] = g.split(n), q = g.xz(i, k); return out.set(q[0] + this.t.wx, g.y(n), q[1] + this.t.wz); }
  // ---- for everything that walks, drives, looks or shoots ----
  ray(o, d, out) { const t = this.g.ray(o.x - this.t.wx, o.y, o.z - this.t.wz, d, out.d, _h); if (t < 0 || t >= out.d) return; out.d = t; out.k = 'bld'; out.t = this.t; out.b = this.b; out.nx = _h.nx; out.ny = _h.ny; out.nz = _h.nz; }
  push(lx, lz, r, part, cb) { // standing walls near a point: one call per side and height, with the top and the bottom of what stands there
    const g = this.g, X = lx - g.cx, Z = lz - g.cz, u = X * g.ux + Z * g.uz, w = -X * g.uz + Z * g.ux, fu = u / g.du + g.nx / 2, fw = w / g.dw + g.nz / 2, ru = r / g.du, rw = r / g.dw; if (fu < -ru || fw < -rw || fu > g.nx + ru || fw > g.nz + rw) return; const i0 = Math.floor(fu), k0 = Math.floor(fw), out = _p; let n = 0;
    const add = (nu, nw, d, y1, y0) => { for (let i = 0; i < n; i++) { const q = out[i]; if (q[0] === nu && q[1] === nw && Math.abs(q[3] - y1) < .1 && Math.abs(q[4] - y0) < .1) { if (d > q[2]) q[2] = d; return; } } const q = out[n] ||= [0, 0, 0, 0, 0]; n++; q[0] = nu; q[1] = nw; q[2] = d; q[3] = y1; q[4] = y0; };
    const e = Math.max(1, Math.ceil(ru)), f = Math.max(1, Math.ceil(rw)); for (let k = Math.max(0, k0 - f); k <= Math.min(g.nz - 1, k0 + f); k++) for (let i = Math.max(0, i0 - e); i <= Math.min(g.nx - 1, i0 + e); i++) {
      const dx = (fu < i ? fu - i : fu > i + 1 ? fu - i - 1 : 0) * g.du, dz = (fw < k ? fw - k : fw > k + 1 ? fw - k - 1 : 0) * g.dw, dist = Math.hypot(dx, dz); if (dist >= r && dist > 0) continue; const c = i + k * g.nx;
      for (let j = 0; j < g.ny; j++) { const m = c + j * g.C; if (!g.alive[m]) continue; let h = j; while (h + 1 < g.ny && g.alive[c + (h + 1) * g.C]) h++; const y0 = j ? g.y0 + j * g.dh : g.y0 - 1, top = h === g.ny - 1 || !g.real[c + (h + 1) * g.C] ? this.roof(lx, lz, c) : g.y0 + (h + 1) * g.dh; 
        if (dist > 0) { if (Math.abs(dx) > Math.abs(dz)) add(Math.sign(dx), 0, r - dist, top, y0); else add(0, Math.sign(dz), r - dist, top, y0); }
        else { let bu = 0, bw = 0, bd = 1e9; const open = (di, dk) => { const a = i + di, b = k + dk; if (a < 0 || b < 0 || a >= g.nx || b >= g.nz) return true; for (let q = j; q <= h; q++) if (g.alive[a + b * g.nx + q * g.C]) return false; return true; }; for (const [a, b, q] of [[-1, 0, (fu - i) * g.du], [1, 0, (i + 1 - fu) * g.du], [0, -1, (fw - k) * g.dw], [0, 1, (k + 1 - fw) * g.dw]]) if (q < bd && open(a, b)) { bd = q; bu = a; bw = b; } if (bd > 1e8) { bd = 3; const a = fu - g.nx / 2, b = fw - g.nz / 2; if (Math.abs(a) > Math.abs(b)) bu = Math.sign(a) || 1; else bw = Math.sign(b) || 1; } add(bu, bw, bd + r, top, y0); }
        j = h; } }
    for (let i = 0; i < n; i++) { const [a, b, d, y1, y0] = out[i]; cb(part, this.t, a * g.ux - b * g.uz, a * g.uz + b * g.ux, d, y1, y0); }
  }
  roof(x, z, c) { let y = -1e9; const T = this.t.bld; for (const i of this.g.parts) if (within(T, i, x, z)) y = Math.max(y, roofY(T, i, x, z)); return y > -1e8 ? y : this.g.tops[c]; }
  // ---- damage ----
  // p: where it hit, r: radius of the blast or 0 for a bullet, dir: which way the shot was going, force: how hard it throws
  hit(p, r, dmg, dir, force = 1) {
    if (this.dead) return; const g = this.g, x = p.x - this.t.wx, z = p.z - this.t.wz, kill = _k; kill.length = 0;
    if (!r) { let n = dir ? g.at(x + dir.x * .5, p.y + dir.y * .5, z + dir.z * .5) : g.at(x, p.y, z); if (n < 0 || !g.alive[n]) n = this.close(p, g.du); if (n < 0) return; this.lost += Math.min(dmg, g.hp[n]); if ((g.hp[n] -= dmg) <= 0) kill.push(n); }
    else { const S = Math.max(g.du, g.dw, g.dh) * .5; for (let n = 0; n < g.N; n++) { if (!g.alive[n]) continue; this.mid(n, A); const d = Math.max(0, Math.hypot(A.x - p.x, A.y - p.y, A.z - p.z) - S); if (d > r * 1.1) continue; const h = dmg * .55 * (1 - d / (r * 1.12)) ** 1.5; this.lost += Math.min(h, g.hp[n]); if ((g.hp[n] -= h) <= 0) kill.push(n); } }
    if (r || this.lost - this.seen > g.hp0) { this.seen = this.lost; let s = 0; for (let n = 0; n < g.N; n++) if (g.alive[n]) s += 1 - g.hp[n] / g.hp0; this.soot.value = Math.min(.45, Math.max(this.soot.value, s / g.count * .6 + (1 - g.left / g.count) * .25)); } if (!this.on) this.o.w.mark(this.t, this.b, Math.max(1, Math.min(254, Math.round(this.soot.value * 254)))); if (kill.length || this.soot.value > .25 || r) this.ask(); if (!kill.length) return;
    kill.sort((a, b) => this.mid(a, A).distanceToSquared(p) - this.mid(b, A).distanceToSquared(p)); for (const n of kill) this.gone(n, 0); let k = 0; for (const n of kill) this.o.burst(this, n, p, dir, r ? 5 + Math.sqrt(r) * 2.1 * force : 5, null, k++); this.changed(.10 + R() * .08); if (!r) this.o.shake?.(p, .10, 14);
  }
  lean(cells) { // which way a piece tips: over the side where the storeys below it are missing
    const g = this.g; let low = 1e9, x = 0, z = 0, n = 0; for (const c of cells) low = Math.min(low, c / g.C | 0); for (let c = 0; c < g.C; c++) { let k = 0; for (let j = Math.max(0, low - 3); j < Math.max(1, low); j++) { const m = c + j * g.C; if (g.real[m] && !g.alive[m]) k++; else if (g.alive[m]) k -= .6; } const q = g.xz(c % g.nx, c / g.nx | 0); x += (q[0] - g.cx) * k; z += (q[1] - g.cz) * k; n += Math.abs(k); }
    const l = Math.hypot(x, z); if (!n || l < 1e-3) return null; const s = Math.min(1, l / n / (Math.min(g.nx * g.du, g.nz * g.dw) * .18)); return { x: x / l * s, z: z / l * s };
  }
  close(p, max) { const g = this.g; let b = -1, bd = max; for (let n = 0; n < g.N; n++) if (g.alive[n]) { const d = this.mid(n, A).distanceTo(p) - Math.min(g.du, g.dh) * .5; if (d < bd) { bd = d; b = n; } } return b; }
  gone(n) { const g = this.g; if (!g.alive[n]) return; g.alive[n] = 0; g.left--; if (n < g.C) this.rubble(n % g.C, .5); }
  changed(t) { this.paint(); this.check = this.check > 0 ? Math.min(this.check, t) : t; }
  rubble(c, k) { this.fall[c] += k; this.heapT = Math.max(this.heapT, .2); }
}
const within = (T, i, x, z) => { const f = T.feet, p = T.off[i], q = T.off[i + 1]; let c = false; for (let j = p, h = q - 1; j < q; h = j++) { const zi = f[j * 2 + 1], zj = f[h * 2 + 1]; if (zi > z !== zj > z && x < (f[h * 2] - f[j * 2]) * (z - zi) / (zj - zi) + f[j * 2]) c = !c; } return c; };
const _h = {}, _p = [], _k = [];

// What lost its support: one rigid body made of many blocks. Blocks that touch the ground or a standing block are crushed one by one.
class Slab {
  constructor(r, cells, push) {
    const g = r.g; this.r = r; this.cells = cells; this.n = cells.length; this.p = new V3(); for (const n of cells) this.p.add(r.mid(n, A)); this.p.divideScalar(this.n); this.c = this.p.clone(); this.v = new V3(); this.w = new V3(); this.q = new THREE.Quaternion(); this.t = 0; this.dust = 0; this.off = new Float32Array(this.n * 3); let I = 0; cells.forEach((n, i) => { r.mid(n, A).sub(this.c); this.off.set([A.x, A.y, A.z], i * 3); I += A.lengthSq(); });
    this.I = I / this.n * .75 + (g.du * g.du + g.dh * g.dh) / 8; this.H = 0; this.y1 = -1e9; for (const n of cells) { this.y1 = Math.max(this.y1, g.y(n)); } let y0 = 1e9; for (const n of cells) y0 = Math.min(y0, g.y(n)); this.H = this.y1 - y0 + g.dh; this.has = new Uint8Array(g.N); for (const n of cells) { this.has[n] = 1; g.alive[n] = 0; } g.left -= this.n; this.mask = maskTex(g); this.paint(); if (r.mesh) this.mesh = r.shape(this.mask);
    if (push) { const k = Math.min(.30, 4 / Math.max(8, this.H) + .05); this.w.set(push.z * k, 0, -push.x * k); this.v.set(push.x, 0, push.z).multiplyScalar(1.2); }
  }
  paint() { const g = this.r.g, d = this.mask.image.data; for (let n = 0; n < g.N; n++) d[n] = this.has[g.near[n]] ? 255 : 0; this.mask.needsUpdate = true; }
  step(dt, o) {
    const r = this.r, g = r.g, n0 = this.n, hu = g.du / 2, hh = g.dh / 2, hw = g.dw / 2; this.t += dt; this.v.y -= FALL * dt; this.p.addScaledVector(this.v, dt); const wl = this.w.length(); if (wl > 1e-4) this.q.premultiply(Qa.setFromAxisAngle(D.copy(this.w).divideScalar(wl), wl * dt)).normalize();
    const X = A.set(g.ux, 0, g.uz).applyQuaternion(this.q), eu = Math.abs(X.y) * hu, U = B.set(0, 1, 0).applyQuaternion(this.q), eh = Math.abs(U.y) * hh, Z = D.set(-g.uz, 0, g.ux).applyQuaternion(this.q), ew = Math.abs(Z.y) * hw, e = eu + eh + ew, q = this.q, wx = r.t.wx, wz = r.t.wz, roof = g.y0 + g.H; let hits = 0, k = 0, lx = 0, lz = 0, ly = 0;
    for (let i = 0; i < this.cells.length; i++) {
      const n = this.cells[i]; if (n < 0) continue; W.set(this.off[i * 3], this.off[i * 3 + 1], this.off[i * 3 + 2]).applyQuaternion(q); const x = this.p.x + W.x, y = this.p.y + W.y, z = this.p.z + W.z, low = y - e * .92; let m = -1; if (low < roof) m = g.at(x - wx, low, z - wz); const on = m >= 0 && g.alive[m]; if (!on && low > g.y0 + 14) continue; if (!on && low > o.w.heightAt(x, z)) continue;
      const vy = this.v.y + this.w.z * W.x - this.w.x * W.z; if (vy > -.4 && this.t < 7) { continue; } hits++; k++; lx += x; lz += z; ly = low;
      const j = Math.min(-vy, 6 - vy * .4) / (1 + (W.x * W.x + W.z * W.z) / this.I) / Math.max(1, this.n * .8); this.v.y += j; this.w.x -= W.z * j / this.I; this.w.z += W.x * j / this.I;
      if (on) { g.hp[m] -= Math.min(60, -vy * 2.6 * Math.min(4, this.n / 6 + .6)); if (g.hp[m] <= 0) { r.gone(m); o.burst(r, m, null, null, 3, this.v, 3); r.changed(.05); } }
      this.cells[i] = -1; this.has[n] = 0; this.n--; const c = g.at(x - wx, g.y0 + 1, z - wz); if (c >= 0) r.rubble(c % g.C, 1); else o.spill(r, x, z);
      P.set(x, y, z); o.burst(r, n, null, null, 3.4, this.v, hits, P, q); if (this.n <= 0) break;
    }
    if (k) { this.paint(); const s = this.w.length(); if (s > 1.1) this.w.multiplyScalar(1.1 / s); o.land(r, lx / k, ly, lz / k, k, this); } this.dust -= dt; if (this.dust < 0 && this.n) { this.dust = .07 + R() * .06; o.trail(r, this); }
    return this.n > 0 && this.t < 14 && n0 > 0;
  }
  place(O) { if (!this.mesh) return; const m = this.mesh.matrix; this.r.local(m); m.premultiply(N.makeTranslation(-this.c.x, -this.c.y, -this.c.z)).premultiply(N.makeRotationFromQuaternion(this.q)).premultiply(N.makeTranslation(this.p.x - O.x, this.p.y - O.y, this.p.z - O.z)); this.mesh.matrixWorldNeedsUpdate = true; }
  drop(o) { if (this.mesh) { o.e.scene.remove(this.mesh); this.mesh.material.dispose(); this.mesh.customDepthMaterial.dispose(); } this.mask.dispose(); }
}

export class Ruins {
  constructor(engine, wreck) {
    this.e = engine; this.w = engine.world; this.wreck = wreck; this.fx = wreck.fx; this.all = new Map(); this.slabs = []; this.pool = new Pool(engine.scene, this.w); this.near = []; this.sets = 0; this.puffN = 0; this.done = null; this.shake = null; this.under = null; this.cost = 0;
    const g = new Part().box(0, 0, 0, 1, 1, 1, PAINT).geo(), a = new THREE.InstancedBufferAttribute(new Float32Array(ROOMS * 3), 3).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aCol', a); this.rooms = new THREE.InstancedMesh(g, wreck.life.mat, ROOMS); this.rooms.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.rooms.count = 0; this.rooms.frustumCulled = false; this.rooms.castShadow = this.rooms.receiveShadow = true; engine.scene.add(this.rooms); this.dirty = true;
    this.pool.walls = (x, y, z, out) => { let any = false; out.d = 0; out.y = -1e9; for (const r of this.near) { const g = r.g, n = g.at(x - r.t.wx, y, z - r.t.wz); if (n < 0) continue; const m = g.alive[n] ? n : -1; if (m < 0) { for (let q = n - g.C; q >= 0; q -= g.C) if (g.alive[q]) { out.y = g.y0 + ((q / g.C | 0) + 1) * g.dh; any = true; break; } continue; }
      const X = x - r.t.wx - g.cx, Z = z - r.t.wz - g.cz, u = (X * g.ux + Z * g.uz) / g.du + g.nx / 2, w = (-X * g.uz + Z * g.ux) / g.dw + g.nz / 2, i = Math.floor(u), k = Math.floor(w), fu = u - i, fw = w - k, up = g.y0 + ((m / g.C | 0) + 1) * g.dh; if (up - y < .9 && !(m + g.C < g.N && g.alive[m + g.C])) { out.y = up; return true; }
      let best = 1e9, a = 0, b = 0; for (const [da, db, d] of [[-1, 0, fu * g.du], [1, 0, (1 - fu) * g.du], [0, -1, fw * g.dw], [0, 1, (1 - fw) * g.dw]]) { const c = i + da, e = k + db, free = c < 0 || e < 0 || c >= g.nx || e >= g.nz || !g.alive[m + da + db * g.nx]; if (free && d < best) { best = d; a = da; b = db; } } if (best < 1e8) { out.d = Math.min(best, .6); out.nx = a * g.ux - b * g.uz; out.nz = a * g.uz + b * g.ux; } return true; } return any; };
  }
  get(t, b) { return t.ruins?.get(b); }
  // ---- the one way in: something hit a building ----
  hit(t, b, p, r, dmg, dir, force) { let q = this.get(t, b); if (!q) { if (this.w.state(t, b) === 255) return; if (this.all.size >= RUINS) this.thin(); q = new Ruin(this, t, b); this.all.set(q.key, q); } q.used = performance.now(); q.hit(p, r, dmg, dir, force); return q; }
  thin() { // too many damaged buildings: scratched ones go back to normal, the furthest broken one collapses
    let far = null, fd = -1; for (const r of this.all.values()) { const d = this.e.abs.distanceTo(P.set(r.x, r.y, r.z)) + (r.g.left === r.g.count ? 1e6 : 0); if (d > fd) { fd = d; far = r; } } if (!far) return; if (far.g.left === far.g.count && !far.on) { this.forget(far); return; } this.finish(far, true);
  }
  forget(r) { r.dead = true; r.drop(); r.mask.dispose(); r.t.ruins?.delete(r.b); this.all.delete(r.key); this.slabs = this.slabs.filter((s) => { if (s.r !== r) return true; s.drop(this); return false; }); this.dirty = true; }
  finish(r, quiet) { // nothing of it stands any more
    if (r.dead) return; this.w.mark(r.t, r.b, 255); const L = this.wreck.piles.get(r.t.key); if (L) for (let i = L.length; i--;) if (L[i].r === r && !L[i].out) L.splice(i, 1); this.wreck.pile(r.t, r.b, performance.now() - (quiet ? 1e5 : 250)); if (quiet) this.wave(r, 8); this.forget(r); this.done?.(r.t, r.b, r); if (R() < .6 || r.H > 14) this.wreck.smokeAt(r.x, r.y + .5, r.z, Math.min(9, 1.6 + Math.sqrt(r.A) * .11), 14 + R() * 14, R() < .6);
  }
  // ---- swapping a block for its chunks ----
  // at, q: where and how the block is turned if it is part of a falling piece, vel: how fast that piece moves
  burst(r, n, p, dir, speed, vel, order = 0, at = null, q = null) {
    const g = r.g, pool = this.pool, c = at || r.mid(n, _c), near = this.e.abs.distanceTo(c), ox = c.x, oy = c.y, oz = c.z; if (near > 1400) return; this.puff(r, c, near, vel ? .8 : 1.1, dir); if (near > 520 || this.sets >= SETS || order > 11) return;
    const [i, j, k] = g.split(n), side = [], C = r.col, type = r.t.bld.info[r.b * 6 + 3] > 42 ? KIND.glass : KIND.wall, last = n + g.C >= g.N || !g.real[n + g.C]; if (!i || !g.real[n - 1]) side.push(0); if (i === g.nx - 1 || !g.real[n + 1]) side.push(1); if (!k || !g.real[n - g.nx]) side.push(2); if (k === g.nz - 1 || !g.real[n + g.nx]) side.push(3); while (side.length > 2) side.splice(R() * side.length | 0, 1);
    const want = (side.length || 1) * PER + PER + 2; if (pool.room < want && order > 2 && vel) return; this.sets++; const age = vel ? 1.1 : .5; const ux = g.ux, uz = g.uz;
    const throwIt = (id, x, y, z) => { // chunks go the way the shot went, slower the further they were from it, and fall from there. A falling block spills a little to the side
      if (id < 0) return; const a = id * 3; let vx, vy, vz; if (vel) { const dx = x - ox, dz = z - oz, l = Math.hypot(dx, dz) || 1, s = 1.6 + R() * speed * .7; vx = vel.x * .5 + dx / l * s; vz = vel.z * .5 + dz / l * s; vy = Math.min(0, vel.y * .22) + R() * 3.4; } else { const dx = x - p.x, dy = y - p.y, dz = z - p.z, l = Math.hypot(dx, dy, dz) || 1, f = speed / (1 + l * .16) * (.65 + R() * .6), d = dir || ZERO; vx = (d.x * .95 + dx / l * .32) * f; vy = (d.y * .5 + dy / l * .22) * f + R() * 1.6; vz = (d.z * .95 + dz / l * .32) * f; } pool.v[a] = vx; pool.v[a + 1] = vy; pool.v[a + 2] = vz; };
    const panel = (kind, w, h, thick, lx, ly, lz, bx, by, bz, col) => { // four shards of one wall or floor, laid out where it was
      N.makeBasis(bx, by, bz); Qb.setFromRotationMatrix(N); if (q) Qb.premultiply(q); const cut = (R() * CUTS | 0) * PER; for (let s = 0; s < PER; s++) { const h0 = INFO[cut + s]; P.set(lx, ly, lz).addScaledVector(bx, h0.cx * w).addScaledVector(by, h0.cy * h); if (q) P.applyQuaternion(q); const x = ox + P.x, y = oy + P.y, z = oz + P.z, id = pool.add(age, kind, cut + s, x, y, z, w * .97, h * .97, thick, ...col, 0, 0, 0, vel ? 5 : 7); if (id >= 0) pool.turn(id, Qb.x, Qb.y, Qb.z, Qb.w); throwIt(id, x, y, z); } };
    const bu = _x.set(ux, 0, uz), bw = _z.set(-uz, 0, ux), up = _y.set(0, 1, 0), nu = _nx.copy(bu).negate(), nw = _nz.copy(bw).negate(), T = .34, wall = (s, k2, col) => { const d = s < 2 ? g.du / 2 - T / 2 : g.dw / 2 - T / 2, nn = [nu, bu, nw, bw][s], al = [bw, nw, nu, bu][s]; panel(k2, s < 2 ? g.dw : g.du, g.dh, T, nn.x * d, 0, nn.z * d, al, up, nn, col); };
    if (side.length) for (const s of side) wall(s, type, C); else wall(R() * 4 | 0, KIND.slab, C); if (last) panel(KIND.roof, g.du, g.dw, .3, 0, g.dh * .42, 0, bu, nw, up, r.roofCol ||= [C[0] * .4 + .10, C[1] * .4 + .09, C[2] * .4 + .09]); else panel(KIND.slab, g.du, g.dw, .3, 0, -g.dh * .42, 0, bu, nw, up, C);
    for (let b = 0; b < 2; b++) { const x = ox + (R() - .5) * g.du * .6, y = oy + (R() - .5) * g.dh * .6, z = oz + (R() - .5) * g.dw * .6, id = pool.add(age, KIND.beam, BLOCK, x, y, z, Math.min(4.6, g.du * (.5 + R() * .35)), .24, .24, ...(r.H > 13 ? [.20, .13, .11] : [.34, .22, .13]), 0, 0, 0, 7); if (id >= 0) { const a = R() * 3; pool.turn(id, 0, Math.sin(a) * .9, Math.sin(a) * .436, Math.cos(a)); } throwIt(id, x, y, z); }
  }
  // ---- dust and shake that hide the swap ----
  puff(r, c, near, k, dir) { if (this.puffN > 14) return; const s = Math.min(9, Math.max(r.g.du, r.g.dh)) * k, m = near < 220 ? 3 : 1; for (let i = 0; i < m; i++) { this.puffN++; const v = .9 + R() * .2, f = dir ? 3 : 0; this.fx.emit(B.set(c.x + (R() - .5) * s * .7, c.y + (R() - .5) * s * .6, c.z + (R() - .5) * s * .7), D.set((R() - .5) * s + (dir ? dir.x * f : 0), (R() - .35) * s * .5, (R() - .5) * s + (dir ? dir.z * f : 0)), { l: .9 + R() * 1.1 + s * .05, s0: s * .42, s1: s * (.95 + R() * .5), c: [(.34 + r.col[0] * .3) * v, (.31 + r.col[1] * .3) * v, (.28 + r.col[2] * .3) * v], a: .92, k: K.puff, drag: 1.9, g: .4 }); } }
  trail(r, s) { const d = this.e.abs.distanceTo(s.p); if (d > 1500 || this.puffN > 16) return; const n = s.cells.length, z = Math.min(12, 2.5 + Math.sqrt(s.n) * .7); for (let i = 0; i < (s.n > 30 ? 3 : 1); i++) { const k = R() * n | 0; if (s.cells[k] < 0) continue; this.puffN++; W.set(s.off[k * 3], s.off[k * 3 + 1], s.off[k * 3 + 2]).applyQuaternion(s.q).add(s.p); this.fx.emit(W, D.set((R() - .5) * 5, s.v.y * .2, (R() - .5) * 5), { l: 1.4 + R(), s0: z * .4, s1: z, c: [.34 + r.col[0] * .3, .31 + r.col[1] * .3, .28 + r.col[2] * .3], a: .8, k: K.puff, drag: 1.6, g: .8 }); } }
  land(r, x, y, z, k, s) { // a falling piece hits: a ring of dust along the ground, a thump, trouble for whoever stands below
    const d = this.e.abs.distanceTo(P.set(x, y, z)), z0 = Math.min(22, 3 + Math.sqrt(k) * 1.5 + Math.sqrt(s.n) * .22), m = Math.min(12, 2 + k); if (d < 1600) for (let i = 0; i < m && this.puffN < 26; i++) { this.puffN++; const a = R() * 6.283, w = Math.sqrt(s.n + k) * r.g.du * .4; this.fx.emit(B.set(x + Math.cos(a) * w, y + R() * 2, z + Math.sin(a) * w), D.set(Math.cos(a) * z0 * (1 + R()), .5 + R() * 2.5, Math.sin(a) * z0 * (1 + R())), { l: 1.5 + R() * 1.5 + z0 * .07, s0: z0 * .4, s1: z0 * (1 + R() * .5), c: [.34 + r.col[0] * .3, .31 + r.col[1] * .3, .28 + r.col[2] * .3], a: .92, k: K.puff, drag: 1.7, g: -.2 }); }
    const f = Math.min(1, (k * -s.v.y * r.g.du ** 2) / 1800); this.shake?.(P, .06 + f * .5, 26 + r.H); this.under?.(P, r.g.du * .9 + Math.sqrt(k) * 1.4, f, r); }
  wave(r, n) { for (let i = 0; i < n; i++) { this.puffN = 0; this.puff(r, _c.set(r.x + (R() - .5) * 12, r.y + R() * r.H * .5, r.z + (R() - .5) * 12), 200, 1.6); } }
  spill(r, x, z) { for (const h of r.heaps) if (h.out && Math.hypot(h.x - x, h.z - z) < 4.5) { h.sy = Math.min(3.2, h.sy + .18); this.wreck.heapT = 0; return; } if (r.heaps.length > 60) return; const s = r.g.du * 1.1; this.heap(r, x, z, s, .7, s, true); }
  heap(r, x, z, sx, sy, sz, out) { const L = this.wreck.piles.get(r.t.key) || (this.wreck.piles.set(r.t.key, []), this.wreck.piles.get(r.t.key)), h = { x, z, y: this.w.heightAt(x, z) - .15, sx, sy, sz, ry: Math.atan2(-r.g.uz, r.g.ux) + (R() < .5 ? Math.PI : 0), g: R() * 2.99 | 0, c: r.col.map((v) => v * .8), born: performance.now(), r, out }; L.push(h); r.heaps.push(h); this.wreck.heapT = 0; return h; }
  heapUp(r) { const g = r.g; r.heap ||= new Map(); for (let c = 0; c < g.C; c++) { if (!r.fall[c] || g.alive[c]) continue; const sy = Math.min(g.dh * .8, .6 + r.fall[c] * .32), h = r.heap.get(c); if (h) { h.sy = sy; continue; } const [x, z] = g.xz(c % g.nx, c / g.nx | 0); r.heap.set(c, this.heap(r, x + r.t.wx, z + r.t.wz, g.du * 1.25, sy, g.dw * 1.25, false)); } this.wreck.heapT = 0; }

  // ---- floors and inner walls you see through a hole ----
  inner(r) {
    const g = r.g, L = [], T = .26; for (let n = 0; n < g.N; n++) { if (!g.alive[n]) continue; let open = 0, up = false; g.around(n, (m, s) => { if (g.alive[m] || !g.real[m]) return; if (s === 2) up = true; else if (s !== 3) open |= 1 << (s > 3 ? s - 2 : s); }); if (!open && !up) continue; r.mid(n, A); const full = g.dh, cap = n + g.C >= g.N || !g.real[n + g.C], h = cap ? clamp(g.top(n) - (g.y(n) - full / 2) - .5, .4, full) : full, c = INNER[(n * 7 + (n / g.C | 0) * 3 + r.b) % 5], E = this.span(r, n % g.C), put = (du, dy, dw, su, sy, sw, col) => { const a = Math.max(du - su / 2, E[0]), b = Math.min(du + su / 2, E[1]), e = Math.max(dw - sw / 2, E[2]), f = Math.min(dw + sw / 2, E[3]); if (b - a < .1 || f - e < .1) return; du = (a + b) / 2; dw = (e + f) / 2; L.push({ n, x: A.x + g.ux * du - g.uz * dw, y: A.y + (h - full) / 2 + dy, z: A.z + g.uz * du + g.ux * dw, su: b - a, sy, sw: f - e, c: col }); };
      const edge = (s) => (s < 2 ? (s ? n % g.nx === g.nx - 1 : n % g.nx === 0) : s === 3 ? (n % g.C) / g.nx >= g.nz - 1 : (n % g.C) < g.nx), iu = g.du * .985 - (edge(0) ? .3 : 0) - (edge(1) ? .3 : 0), iw = g.dw * .985 - (edge(2) ? .3 : 0) - (edge(3) ? .3 : 0); if (n >= g.C) put(0, -h / 2 + T / 2, 0, iu, T, iw, SLAB); if (up || open && cap) put(0, h / 2 - T / 2, 0, iu, T, iw, SLAB);
      for (let s = 0; s < 4; s++) if (open >> s & 1) { const q = s & 1 ? 1 : -1; if (s < 2) { put(q * g.du * -.28, 0, 0, .16, h * .98, iw, c); put(q * g.du * .1, 0, g.dw * .48 * ((n & 1) || -1), g.du * .76, h * .98, .16, c.map((v) => v * .8)); } else { put(0, 0, q * g.dw * -.28, iu, h * .98, .16, c); put(g.du * .48 * ((n & 1) || -1), 0, q * g.dw * .1, .16, h * .98, g.dw * .76, c.map((v) => v * .8)); } } } return L;
  }
  span(r, c) { // how much of a column the building really fills, so no inner wall sticks out of a slanted or stepped front
    const S = r.spans ||= []; if (S[c]) return S[c]; const g = r.g, i = c % g.nx, k = c / g.nx | 0, T = r.t.bld, m = 7, e = [9, -9, 9, -9]; for (let a = 0; a < m; a++) for (let b = 0; b < m; b++) { const u = (a + .5) / m - .5, w = (b + .5) / m - .5, [x, z] = g.xz(i + u, k + w); if (!g.parts.some((q) => within(T, q, x, z))) continue; e[0] = Math.min(e[0], u); e[1] = Math.max(e[1], u); e[2] = Math.min(e[2], w); e[3] = Math.max(e[3], w); }
    const o = .5 - .5 / m - .01, f = (v, d) => (Math.abs(v) >= o ? Math.sign(v) * .5 * d : v * d - Math.sign(v) * .1); return (S[c] = [f(e[0], g.du), f(e[1], g.du), f(e[2], g.dw), f(e[3], g.dw)]);
  }
  drawRooms() {
    const m = this.rooms, col = m.geometry.attributes.aCol, O = this.w.origin; let i = 0; const put = (b, rot) => { if (i >= ROOMS) return; M.compose(P, rot, W.set(b.su, b.sy, b.sw)); m.setMatrixAt(i, M); col.setXYZ(i++, ...b.c); };
    for (const r of this.near) { if (!r.on || r.g.left === r.g.count) continue; const L = r.rooms ||= this.inner(r); Qa.setFromAxisAngle(UP, Math.atan2(-r.g.uz, r.g.ux)); for (const b of L) { P.set(b.x - O.x, b.y - O.y, b.z - O.z); put(b, Qa); } }
    for (const s of this.slabs) { const g = s.r.g; Qa.setFromAxisAngle(UP, Math.atan2(-g.uz, g.ux)).premultiply(s.q); for (let k = 0; k < s.cells.length; k++) { const n = s.cells[k]; if (n < 0 || n >= g.C && s.has[n - g.C]) continue; P.set(s.off[k * 3], s.off[k * 3 + 1] - g.dh / 2 + .16, s.off[k * 3 + 2]).applyQuaternion(s.q).add(s.p).sub(O); put(_b.set(g.du * .96, .3, g.dw * .96), Qa); } }
    if (m.count || i) { m.instanceMatrix.needsUpdate = col.needsUpdate = true; } m.count = i;
  }

  // ---- every frame ----
  update(dt) {
    const t0 = performance.now(), c = this.e.abs, O = this.w.origin; this.sets = Math.max(0, this.sets - dt * 60 * SETS); this.puffN = Math.max(0, this.puffN - dt * 260); if (dt > 0) {
      for (const r of this.all.values()) {
        if (r.check > 0 && (r.check -= dt) <= 0) { if (!r.on && r.asked) r.check = .03; else this.settle(r); } if (r.heapT > 0 && (r.heapT -= dt) <= 0) this.heapUp(r); if (r.g.left === 0 && !this.slabs.some((s) => s.r === r)) this.finish(r); }
      for (let i = this.slabs.length; i--;) { const s = this.slabs[i]; if (!s.step(dt, this)) { s.drop(this); this.slabs.splice(i, 1); if (!s.r.dead && !(s.r.check > 0)) s.r.check = .05; } } this.pool.step(Math.min(dt, .034));
    }
    const near = this.near; near.length = 0; let moved = this.ox !== O.x || this.oy !== O.y || this.oz !== O.z; this.ox = O.x; this.oy = O.y; this.oz = O.z; for (const r of this.all.values()) { if (!r.mesh) continue; const d = Math.hypot(r.x - c.x, r.z - c.z); r.mesh.visible = d < 6000; r.mesh.castShadow = d < 500; if (moved) r.place(); if (d < 700) near.push(r); }
    for (const s of this.slabs) s.place(O); const busy = this.slabs.length > 0 || near.some((r) => !r.rooms && r.g.left < r.g.count); if (busy || moved || this.dirty || near.length !== this.nearN) { this.dirty = this.slabs.length > 0; this.nearN = near.length; this.drawRooms(); } this.pool.draw(); this.cost = performance.now() - t0;
  }
  settle(r) { // look for blocks nothing carries any more and let them go
    const L = r.g.falls(); if (!L.length) return; let k = 0, first = true; for (const g of L) { if (g.length < 3 && r.g.left > 6 || this.slabs.length > 22) { for (const n of g) { r.gone(n); this.burst(r, n, null, null, 2, STILL, k++); } continue; } const s = new Slab(r, g, r.lean(g)); this.slabs.push(s); if (first) { first = false; this.wreck.sound?.crumble(this.e.abs.distanceTo(s.p), s.H, Math.min(6, 1 + s.H * .035)); if (g.length > r.g.count * .3 && !r.told) { r.told = true; this.fell?.(r); } } } r.paint(); this.dirty = true;
  }
  // ---- map tiles come and go, the damage stays ----
  tile(t) { for (const r of this.all.values()) if (r.key.startsWith(t.key + '_') && !r.dead) { r.bind(t); r.heaps = []; r.heap = null; if (r.g.left < r.g.count) { r.ask(); this.heapUp(r); } } }
  leave(t) { for (const r of this.all.values()) if (r.t === t) { this.slabs = this.slabs.filter((s) => { if (s.r !== r) return true; s.drop(this); return false; }); r.drop(); r.asked = false; } }
  clear() { for (const r of [...this.all.values()]) this.forget(r); this.pool.clear(); this.slabs = []; this.dirty = true; }
}
const ZERO = new V3(), STILL = new V3(0, -2, 0), UP = new V3(0, 1, 0), SLAB = [.27, .245, .21], _c = new V3(), _x = new V3(), _y = new V3(), _z = new V3(), _nx = new V3(), _nz = new V3(), _b = { c: SLAB, set(a, b, c) { this.su = a; this.sy = b; this.sw = c; return this; } };
