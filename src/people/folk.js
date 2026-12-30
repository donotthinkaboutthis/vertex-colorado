import * as THREE from 'three';
import { B, Pose, Body, Doll, N, axis, mul } from './bones.js';
import { CAST, Crowd, rayBody, onSkin } from './cast.js';
// How the people in the street move: they walk, wait, look at their phones, run, cower, flinch when they are hit and fall when they are done.
const R = Math.random, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), pick = (a) => a[Math.floor(R() * a.length)];
const WALK = [['walk', 'walk2', 'walkcool', 'walkslow', 'walkfast', 'stroll'], ['fwalk', 'fwalk2', 'fwalkfast', 'fwalk']], STAND = [['idle', 'idle2', 'look', 'text', 'phone', 'wait', 'nervous'], ['fidle', 'fidle2', 'flook', 'ftext', 'fphone', 'fidle']], RUN = [['run', 'runfast', 'run'], ['frun', 'frunfast', 'frun']];
const ARMS = [B.clL, B.upL, B.foL, B.haL, B.clR, B.upR, B.foR, B.haR], UPPER = [B.sp1, B.sp2, B.neck, B.head, ...ARMS], rq = [0, 0, 0, 1], rq2 = [0, 0, 0, 1], rq3 = [0, 0, 0, 1], TINT = [[1, 1, 1], [1, .92, .86], [.88, .95, 1.06], [.95, 1.03, .90], [1.06, 1.0, .84], [.82, .84, .9], [1.08, .9, .9]], SUIT = [[.95, .28, .20], [.16, .52, .92], [.98, .74, .16], [.20, .70, .46], [.94, .50, .66], [.98, .55, .18], [.42, .34, .74], [.24, .74, .78]];

export class Folk {
  constructor(engine) { this.e = engine; this.w = engine.world; this.on = false; this.frame = 0; }
  start() { this.c = new Crowd(this.e.scene); this.on = true; }
  // gives somebody a body. ski: one of the two in ski clothes
  dress(c, ski) {
    if (c.fig || !this.on) return !!c.fig; const r = this.c.s.take(); if (r < 0) return false; const who = ski ? CAST.who[2 + (R() < .5 ? 0 : 1)] : CAST.who[4 + Math.floor(R() * (CAST.who.length - 4))], g = +who.f; c.fig = { r, who, body: new Body(who), pose: new Pose(), walk: CAST.clips[pick(WALK[g])], stand: CAST.clips[pick(STAND[g])], run: CAST.clips[pick(RUN[g])], ph: R(), t: R() * 20, v: 0, go: 1, cow: 0, nw: 0, fl: new Float32Array(6), hurt: 0, limp: 0, tick: Math.floor(R() * 4), s: (c.h || 1) * 1.0 };
    c.hp ??= 100; this.c.s.look(r, ski ? pick(SUIT) : pick(TINT), who.i - 1, ski ? 1 : 0); this.c.s.data[(r * this.c.s.w + this.c.s.nb * 2) * 4 + 3] = 1; return true;
  }
  strip(c) { if (c?.fig) { this.c.s.give(c.fig.r); c.fig = null; } }
  begin() { if (!this.on) return; this.frame++; this.c.begin(); }
  end() { if (this.on) this.c.end(); }
  put(c, X, Y, Z, d) { const f = c.fig, o = this.w.origin, s = this.c.s, lod = d < 16 ? 0 : d < 42 ? 1 : d < 110 ? 2 : 3; s.put(f.r, f.fresh ? f.body : null, X - o.x, Y - o.y, Z - o.z, f.s); f.fresh = false; this.c.show(f.who, lod, f.r); }
  // c: person at X Y Z looking along yaw, moving at speed v. mood: 0 calm, 1 cower, 2 wave, 3 cheer
  walk(c, dt, X, Y, Z, yaw, v, d, mood = 0) {
    if (!this.dress(c)) return; const f = c.fig, K = CAST.clips, fem = f.who.f; f.t += dt; f.acc = (f.acc || 0) + dt; f.cow = damp(f.cow, mood === 1 ? 1 : 0, 6, dt); f.hi = damp(f.hi || 0, mood === 2 || mood === 3 ? 1 : 0, 5, dt); f.v = damp(f.v, v, 7, dt); f.yaw = f.yaw === undefined ? yaw : f.yaw + wrap(yaw - f.yaw) * Math.min(1, dt * 7);
    if (d > 60 && (this.frame + f.tick) % (d > 130 ? 4 : 2)) return this.put(c, X, Y, Z, d); const h = f.acc; f.acc = 0; const P = f.pose, u = f.v, w = clamp(u / .7, 0, 1), rn = clamp((u - 1.9) / 1.1, 0, 1), W = f.limp > .3 ? K[fem ? 'fhurt' : 'hurt'] : f.walk, Q = f.limp > .3 ? K[fem ? 'frun' : 'runhurt'] : f.run, stride = W.v * W.dur * (1 - rn) + Q.v * Q.dur * rn; f.ph = (f.ph + u * h / stride / f.s) % 1;
    const st = c.clip ? fem && K['f' + c.clip] || K[c.clip] || f.stand : f.stand; if (f.cl !== st) { f.cp = f.cl; f.cl = st; f.cb = 0; } f.cb = Math.min(1, f.cb + h * 3); if (w < 1) { if (f.cp && f.cb < 1) { P.mix(f.cp, f.t); P.mix(st, f.t, f.cb); } else P.mix(st, f.t); } if (w > 0) { P.mix(W, f.ph * W.dur, w); if (rn > 0) P.mix(Q, f.ph * Q.dur, rn); } if (f.hi > .02) P.mix(K[mood === 3 ? 'cheer' : 'wave'], f.t, f.hi, ARMS); if (f.cow > .02) P.mix(K[fem ? 'fcrouch' : 'crouch'], f.t, f.cow);
    axis(rq, 0, 0, 1, 0, f.yaw); if (rn > 0) { axis(rq2, 0, 1, 0, 0, -.06 * rn); mul(rq3, 0, rq, 0, rq2, 0); f.body.solve(P, rq3); } else f.body.solve(P, rq); if (c.hook) c.hook(f, f.body, h); this.flinch(f, h); f.fresh = true; this.put(c, X, Y, Z, d);
  }
  // springs that throw the hit part back and bring it home again: x z of the chest, twist, and the same for the head
  flinch(f, dt) {
    const s = f.fl; if (f.hurt <= 0) return; f.hurt -= dt; const b = f.body, k = s[0], z = s[1], tw = s[2]; for (let i = 0; i < 3; i++) { s[i + 3] += (-s[i] * 120 - s[i + 3] * 11) * dt; s[i] = clamp(s[i] + s[i + 3] * dt, -.9, .9); }
    const l = Math.hypot(k, z); if (l > .004) { const ax = z / l, az = -k / l; b.about(B.sp0, ax, 0, az, l * .55); b.about(B.sp2, ax, 0, az, l * .6); b.about(B.head, ax, 0, az, -l * .5); } if (Math.abs(tw) > .004) b.about(B.sp1, 0, 1, 0, tw);
    if (f.grab && f.hurt > .15) { const g = f.grab, X = b.X, i = g.bone * 3, q = Math.min(1, f.hurt * 1.6); const left = g.left; b.reach(left ? B.upL : B.upR, left ? B.foL : B.foR, left ? B.haL : B.haR, X[i] + g.o[0], X[i + 1] + g.o[1], X[i + 2] + g.o[2], left ? -1 : 1, -1, .2, q); }
  }
  // o d: the line of the shot in the world. Returns where it goes in, or null
  ray(c, X, Y, Z, o, d, max) { const f = c.fig; if (!f) return null; const dx = o.x - X, dy = o.y - Y, dz = o.z - Z, t0 = -(dx * d.x + (dy - .9) * d.y + dz * d.z); if (t0 < -1.5 || t0 > max + 1.5) return null; const q = dx * dx + (dy - .9) ** 2 + dz * dz - t0 * t0; return q > 1.9 ? null : rayBody(f.body, f.s, dx, dy, dz, d.x, d.y, d.z, max); }
  stain(c, bone, x, y, z, X, Y, Z, size) { const f = c.fig; if (!f || bone === undefined) return; f.nw = (f.nw || 0) + 1; const p = onSkin(f.body, bone, x - X, y - Y, z - Z, f.s); this.c.s.wound(f.r, f.nw, p[0], p[1], p[2], size); }
  shake(c, part, dir, k, bone) { // a hit that does not kill
    const f = c.fig; if (!f) return; f.hurt = 1.6; f.fl[3] += dir.x * k * 5; f.fl[4] += dir.z * k * 5; f.fl[5] += (part === 'armL' ? 1 : part === 'armR' ? -1 : (R() - .5)) * k * 6; if (part.startsWith('leg')) f.limp = 1; else f.limp = Math.max(f.limp, .31); const left = part.endsWith('R') || !part.endsWith('L') && R() < .5; f.grab = part === 'head' ? null : { bone: bone ?? B.sp1, left, o: [0, 0, 0].map((_, i) => (i === 1 ? 0 : -[dir.x, 0, dir.z][i] * .13)) };
  }
  doll(c, X, Y, Z, vx, vy, vz) { const f = c.fig; if (!f) return null; const d = new Doll(f.body, X, Y, Z, vx, vy, vz); if (f.s !== 1) f.s = f.s; d.stiff = 1; return d; }
  fallen(c, D, dt, ground, dist) { // one frame of a body that fell
    const f = c.fig; f.hold ||= new Body(f.who).solve(f.pose, axisY(f.yaw || 0)); D.stiff = Math.max(0, D.stiff - dt * 1.9); if (D.step(dt, ground, D.stiff > 0 ? f.hold : null)) { D.pose(f.body); f.fresh = true; } this.put(c, D.o[0], D.o[1], D.o[2], dist);
  }
  // somebody in the grip of something: arms and legs flail. q: how the body is turned
  dangle(c, dt, X, Y, Z, q, dist) { if (!this.dress(c, c.ski)) return; const f = c.fig, K = CAST.clips; f.t += dt; f.pose.mix(K[f.who.f ? 'frunfast' : 'runfast'], f.t * .7); f.pose.mix(K.cheer, f.t * 1.4, .8, ARMS); f.body.solve(f.pose, [q.x, q.y, q.z, q.w]); f.fresh = true; this.put(c, X, Y, Z, dist); }
  ski(c, dt, X, Y, Z, yaw, lean, pitch, d) { // knees bent, hands forward, weight over the inside ski
    if (!this.dress(c, true)) return; const f = c.fig; f.t += dt; f.yaw = yaw; if (d > 60 && (this.frame + f.tick) % 2) return this.put(c, X, Y, Z, d); const P = f.pose, b = f.body; P.mix(CAST.clips[f.who.f ? 'fidle' : 'idle'], f.t); axis(rq, 0, 0, 1, 0, yaw); axis(rq2, 0, 1, 0, 0, pitch); mul(rq3, 0, rq, 0, rq2, 0); axis(rq2, 0, 0, 0, 1, lean); mul(rq, 0, rq3, 0, rq2, 0); b.solve(P, rq);
    const v = (x, y, z) => { T.set(x, y, z).applyQuaternion(Qt.set(rq[0], rq[1], rq[2], rq[3])); return T; }, L = Math.abs(lean), h = -.17 - L * .12; let p = v(0, h, .04); b.shift(p.x, p.y, p.z); p = v(1, 0, 0); b.about(B.sp0, p.x, p.y, p.z, -.42); b.about(B.head, p.x, p.y, p.z, .3); const kn = v(-lean * .5, .1, -1).clone();
    for (const [a, k, ft, s] of [[B.thL, B.caL, B.ftL, -1], [B.thR, B.caR, B.ftR, 1]]) { p = v(s * .13, .09, -s * lean * .16 - .03); b.reach(a, k, ft, p.x, p.y, p.z, kn.x, kn.y, kn.z); } for (const [a, k, ha, s] of [[B.upL, B.foL, B.haL, -1], [B.upR, B.foR, B.haR, 1]]) { p = v(s * .34, .98 + h * .5, -.36); const x = p.x, y = p.y, z = p.z; p = v(s, -.7, .5); b.reach(a, k, ha, x, y, z, p.x, p.y, p.z); } f.fresh = true; this.put(c, X, Y, Z, d); return b;
  }
}
const T = new THREE.Vector3(), Qt = new THREE.Quaternion(), axisY = (a) => { const q = [0, 0, 0, 1]; axis(q, 0, 0, 1, 0, a); return q; };
export { N };
