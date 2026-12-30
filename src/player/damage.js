import * as THREE from 'three';
import { K } from './fx.js';
import { addDent, worth, local } from '../render/dent.js';
// What a crash does to your own Mustang and F-35, and the parts that come off cars. Changing shape puts everything back in place.
const V3 = THREE.Vector3, R = Math.random, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), A = new V3(), B = new V3(), NONE = new THREE.BufferGeometry(), _s = {};
// part, where it is fixed, and how deep the metal around it has to be bent before it lets go
const FIXED = [['bumpF', 0, .43, -2.4, .30], ['bumpR', 0, .5, 2.4, .30], ['mirL', -.96, .98, -.4, .14], ['mirR', .96, .98, -.4, .14], ['lampL', -.73, .62, -2.3, .26], ['lampR', .73, .62, -2.3, .26], ['tailL', -.5, .73, 2.3, .34], ['tailR', .5, .73, 2.3, .34]];
export class Damage {
  constructor(pl, engine, mat) {
    this.p = pl; this.e = engine; this.mat = mat; const C = pl.f.car; this.D = { car: new Float32Array(16), jet: new Float32Array(16) }; C.dent = this.D.car; pl.f.jet.dent = this.D.jet; for (const f of ['car', 'jet']) pl.f[f].bent.uDent.value = this.D[f]; this.part = Object.fromEntries(C.parts.filter((m) => m.name).map((m) => [m.name, m])); this.geo = Object.fromEntries(FIXED.map(([n]) => [n, this.part[n].geometry])); this.off = new Set(); this.cold = 0; this.t = 0;
    this.pool = Array.from({ length: 18 }, () => { const m = new THREE.Mesh(NONE, mat); m.visible = false; m.castShadow = true; m.frustumCulled = false; engine.scene.add(m); return { m, p: new V3(), v: new V3(), w: new V3(), q: new THREE.Quaternion(), t: 99 }; }); this.i = 0;
  }
  // x y z in the world, v how hard in metres a second
  crash(v, x, y, z, k = 1) {
    const p = this.p, f = p.form; if (v < 3.5 || p.tf < 1 || f !== 'car' && f !== 'jet') return; const w = clamp((v - 2) * .026, .03, .40) * k, h = p.rides?.hull; let [a, b, c] = local(x, y, z, p.pos.x, p.pos.y, p.pos.z, p.yaw); if (h) { h.c.dents = addDent(h.c.dents, clamp(a, -h.wide, h.wide), clamp(b, .4, h.h * .7), clamp(c, -h.len / 2, h.len / 2), w); if (v > 9) this.bits(x, y, z, h.c.col, 1 + (v / 9 | 0)); return; }
    if (f === 'car') { a = clamp(a, -.92, .92); b = clamp(b, .45, .95); c = clamp(c, -2.35, 2.33); if (Math.abs(c) > 1.9 && v > 6) for (const e of [-.42, .42]) addDent(this.D.car, clamp(a * .6 + e, -.92, .92), b, c, w * (.75 + R() * .45)); else addDent(this.D.car, a, b, c, w); this.check(v, x, y, z); if (v > 7) p.arms?.wreck.debris(A.set(x, y, z), Math.min(9, v / 3 | 0), 4 + v * .2, [.62, .70, .74], .07); } else { const J = p.f.jet.joints.b.position.y; addDent(this.D.jet, clamp(a, -4.2, 4.2), clamp(b - J, -.4, .5), clamp(c, -6.3, 5.6), w * 1.2); } this.cold = 0;
  }
  bent(x, y, z) { let s = 0; const D = this.D.car; for (let i = 0; i < 16; i += 4) if (D[i + 3] > 0) { const d = Math.hypot(D[i] - x, D[i + 1] - y, D[i + 2] - z); s += D[i + 3] * Math.max(0, 1 - d / (.55 + D[i + 3] * 2.2)); } return s; }
  check(v, x, y, z) { for (const [n, a, b, c, lim] of FIXED) { if (this.off.has(n) || this.bent(a, b, c) < lim) continue; this.off.add(n); const m = this.part[n], s = this.take(this.geo[n]); m.updateWorldMatrix(true, false); m.matrixWorld.decompose(s.p, s.q, A); s.p.add(this.e.world.origin); const g = this.geo[n].boundingBox.getCenter(B).clone(); s.c = g; s.p.add(A.copy(g).applyQuaternion(s.q)); this.fling(s, v); m.geometry = NONE; } }
  take(g) { const s = this.pool[this.i = (this.i + 1) % this.pool.length]; s.m.geometry = g; s.m.visible = true; s.t = 0; s.still = false; s.c = null; s.m.scale.setScalar(1); s.r = Math.max(.03, Math.min(...g.boundingBox.getSize(A).toArray()) / 2); return s; }
  fling(s, v) { const V = this.p.vel; s.v.set(V.x * .5 + (R() - .5) * v * .45, 2 + R() * v * .22, V.z * .5 + (R() - .5) * v * .45); s.w.set((R() - .5) * 14, (R() - .5) * 14, (R() - .5) * 14); }
  bits(x, y, z, col, n) { for (const k of ['mirL', 'bumpR', 'mirR'].slice(0, Math.min(3, n))) { const s = this.take(this.geo[k]); s.c = this.geo[k].boundingBox.getCenter(new V3()); s.p.set(x, y + .2, z); s.q.set(R(), R(), R(), R()).normalize(); s.m.scale.setScalar(k === 'bumpR' ? .55 : 1); this.fling(s, 12); } } // pieces of somebody else's car
  repair(f) { this.D[f].fill(0); if (f !== 'car') return; for (const n of this.off) this.part[n].geometry = this.geo[n]; this.off.clear(); }
  update(dt) {
    const o = this.e.world.origin, p = this.p; if (dt > 0) for (const s of this.pool) {
      if (!s.m.visible) continue; s.t += dt; if (s.t > 26) { s.m.visible = false; continue; } if (!s.still) { s.v.y -= 15 * dt; s.p.addScaledVector(s.v, dt); const w = s.w.length(); if (w > .01) s.q.premultiply(Q.setFromAxisAngle(A.copy(s.w).divideScalar(w), w * dt)); const g = this.e.world.surface(s.p.x, s.p.z, s.p.y + .5, _s).y + s.r; if (s.p.y < g) { const v = s.v.y; s.p.y = g; if (v < -2) { s.v.y = -v * .32; p.audio?.clank?.(this.e.abs.distanceTo(s.p), .25); } else s.v.y = 0; s.v.x *= .72; s.v.z *= .72; s.w.multiplyScalar(.6); if (Math.hypot(s.v.x, s.v.z) < .3 && v > -2) s.still = true; } }
    }
    for (const s of this.pool) if (s.m.visible) { s.m.position.copy(s.p).sub(o); s.m.quaternion.copy(s.q); if (s.c) s.m.position.sub(A.copy(s.c).multiply(s.m.scale).applyQuaternion(s.q)); }
    const f = p.form; if (dt <= 0 || f !== 'car' || p.gone || p.tf < 1) return; const D = p.rides?.hull ? p.rides.hull.c.dents : this.D.car; if (!D) return; let hood = 0; for (let i = 0; i < 16; i += 4) if (D[i + 2] < -1) hood += D[i + 3]; // steam from a hood that is pushed in
    if (hood > .26 && (this.t -= dt) <= 0) { const k = clamp((hood - .26) * 1.6, 0, 1); this.t = .11 - k * .05; const L = p.rides?.hull ? p.rides.hull.len / 2 : 2.33, c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = (R() - .5) * .9, z = -L + .55 + R() * .5; this.p.fx.emit(A.set(p.pos.x + x * c + z * s, p.pos.y + .95, p.pos.z - x * s + z * c), B.set(p.vel.x * .75 + (R() - .5) * .6, 1.5 + R(), p.vel.z * .75 + (R() - .5) * .6), { l: 1.1 + R() * .9, s0: .22, s1: 1.3 + k, c: k > .6 ? [.16, .15, .15] : [.86, .87, .88], a: .30 + k * .2, k: K.puff, drag: 1.2 }); }
  }
  get hurt() { return worth(this.D.car); }
}
const Q = new THREE.Quaternion();
