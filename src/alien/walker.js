import * as THREE from 'three';
import { LEG } from './models.js';
import { K } from '../player/fx.js';
// The three legged war machine. It strides over the houses, picks people up with its tentacles and fires a heat ray.
const V3 = THREE.Vector3, R = Math.random, T = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ROOT = [[1.7, -.8, -3], [-1.7, -.8, -3], [1.5, -.8, 2.6], [-1.5, -.8, 2.6]], TALL = 17, REST = 10, A = new V3(), B = new V3(), C = new V3(), D = new V3(), E = new V3(), h = {};
export const RAY = [3.0, .42, 1.25];
const out = (u, x, y, z, v) => { const c = Math.cos(u.yaw), s = Math.sin(u.yaw); return v.set(u.X + x * c + z * s, u.Y + y, u.Z - x * s + z * c); };
const rest = (u, i, k = 1) => { const a = -T / 4 + i / 3 * T, x = Math.cos(a) * REST * k, z = Math.sin(a) * REST * k, c = Math.cos(u.yaw), s = Math.sin(u.yaw); return [u.X + x * c + z * s, u.Z - x * s + z * c]; };
export function make(inv, x, z, rise = 0) {
  const u = { foe: true, kind: 'walk', mid: 0, X: x, Z: z, Y: inv.top(x, z) + TALL, yaw: R() * 6.28, vx: 0, vz: 0, r: 5, hp: 2300, max: 2300, worth: .08, flash: 0, think: R(), heat: 2 + R() * 3, whip: 1, charge: 0, ray: null, rise, mad: 0, sway: R() < .5 ? -1 : 1, ph: R() * 6, rx: 0, rz: 0, to: [x, z] };
  u.feet = [0, 1, 2].map((i) => { const [a, b] = rest(u, i); return { x: a, y: inv.top(a, b), z: b, t: 1 }; }); u.arms = ROOT.map((r, i) => ({ r, i, st: 'idle', T: 0, wait: R() * 3, tip: out(u, r[0] * 1.6, -9, r[2] * 1.4, new V3()), v: new V3(), who: null })); return u;
}
function legs(inv, u, dt) { // one foot at a time swings to where it will be needed
  const busy = u.feet.some((f) => f.t < .7); u.feet.forEach((f, i) => {
    if (f.t < 1) { f.t = Math.min(1, f.t + dt / .62); const t = f.t, e = t * t * (3 - 2 * t); f.x = f.ax + (f.bx - f.ax) * e; f.z = f.az + (f.bz - f.az) * e; f.y = f.ay + (f.by - f.ay) * e + Math.sin(t * Math.PI) * 5.2; if (t >= 1) land(inv, u, f); return; }
    if (busy || u.stepped) return; const [x, z] = rest(u, i), X = x + u.vx * .75, Z = z + u.vz * .75; if (Math.hypot(X - f.x, Z - f.z) < 4.4) return; Object.assign(f, { t: 0, ax: f.x, ay: f.y, az: f.z, bx: X, by: inv.top(X, Z), bz: Z }); u.stepped = true;
  }); u.stepped = false;
}
function land(inv, u, f) {
  const p = A.set(f.x, f.y, f.z), d = inv.far(p); inv.fx.dust(p, 7, false); inv.sound.alien('stomp', d); if (d < 70) inv.arms.kick(.26 * (1 - d / 80)); inv.life.panic(f.x, f.z, 26);
  if (inv.off(f.x, f.y + 1, f.z) < 1.7) { inv.hurt(12, f.x, f.y + 2, f.z); inv.throw(f.x, f.z, 10, 6); } for (const c of [...inv.life.people]) if (c.X !== undefined && Math.hypot(c.X - f.x, c.Z - f.z) < 2.3) inv.arms.wreck.toss(c, { x: f.x, z: f.z }, 7);
  for (const c of [...inv.life.cars]) if (c.X !== undefined && Math.hypot(c.X - f.x, c.Z - f.z) < 2.7 && Math.abs(c.Y - f.y) < 3) inv.arms.carHit(c, 90, { x: f.x + 1, y: f.y, z: f.z }, 8);
}
export function step(inv, u, dt) {
  const you = inv.you, w = inv.w; u.flash = Math.max(0, u.flash - dt * 6); u.ph += dt; if (u.dead) return collapse(inv, u, dt);
  if (u.rise > 0) { u.rise = Math.max(0, u.rise - dt / 3.2); if (R() < dt * 40) { const f = u.feet[R() * 3 | 0]; inv.dirt(f.x + (R() - .5) * 3, f.y, f.z + (R() - .5) * 3, 3); } }
  const dx = you.x - u.X, dz = you.z - u.Z, d = Math.hypot(dx, dz), e = Math.hypot(d, you.y - u.Y), see = !you.gone && d < (you.low ? 340 : 950); u.mad -= dt; u.whip -= dt; u.heat -= dt;
  if ((u.think -= dt) < 0) {
    u.think = .5 + R() * .4; const c = inv.life.people, b = inv.hive; let to = null; if (see && (you.low || d < 260)) { const a = Math.atan2(u.Z - you.z, u.X - you.x) + u.sway * .4; to = [you.x + Math.cos(a) * 54, you.z + Math.sin(a) * 54]; if (R() < .12) u.sway *= -1; }
    else { let q = 150, m = null; for (const p of c) { if (p.X === undefined || p.taken) continue; const l = Math.hypot(p.X - u.X, p.Z - u.Z); if (l < q) { q = l; m = p; } } if (m) to = [m.X + Math.sin(u.yaw) * 5, m.Z + Math.cos(u.yaw) * 5]; else if (!u.to || Math.hypot(u.to[0] - u.X, u.to[1] - u.Z) < 8) to = inv.ring(50, 170); }
    if (to) { const l = Math.hypot(to[0] - b.X, to[1] - b.Z); if (l > 330) to = [b.X + (to[0] - b.X) / l * 330, b.Z + (to[1] - b.Z) / l * 330]; if (l < 30) to = [b.X + (to[0] - b.X) / (l || 1) * 30, b.Z + (to[1] - b.Z) / (l || 1) * 30]; u.to = to; }
  }
  const tx = u.to[0] - u.X, tz = u.to[1] - u.Z, L = Math.hypot(tx, tz) || 1, sp = u.rise > 0 ? 0 : Math.min(7.2, L * .5) * (u.ray ? .35 : 1), k = 1 - Math.exp(-1.5 * dt); u.vx += (tx / L * sp - u.vx) * k; u.vz += (tz / L * sp - u.vz) * k; u.X += u.vx * dt; u.Z += u.vz * dt;
  w.buildingAt(u.X, u.Z, 6, (i, t, nx, nz, q, y1) => { if (y1 < u.Y - 4) return; const m = Math.min(q, 9 * dt); u.X += nx * m; u.Z += nz * m; }); // steps over houses, walks around towers
  const b = inv.hive, bx = u.X - b.X, bz = u.Z - b.Z, br = Math.hypot(bx, bz) || 1; if (br < 25) { u.X += bx / br * (25 - br) * Math.min(1, dt * 2); u.Z += bz / br * (25 - br) * Math.min(1, dt * 2); }
  for (const q of inv.walk) if (q !== u && !q.dead) { const ex = u.X - q.X, ez = u.Z - q.Z, m = Math.hypot(ex, ez) || 1; if (m < 26) { u.X += ex / m * 5 * dt; u.Z += ez / m * 5 * dt; } }
  const face = see ? Math.atan2(-dx, -dz) : sp > .8 ? Math.atan2(-u.vx, -u.vz) : u.yaw; u.yaw += clamp(wrap(face - u.yaw), -.95 * dt, .95 * dt); legs(inv, u, dt);
  const f = u.feet, high = (f[0].y + f[1].y + f[2].y) / 3, want = Math.max(high, inv.top(u.X, u.Z) - 9) + TALL + Math.sin(u.ph * 1.3) * .35 - (f.some((q) => q.t < 1) ? .8 : 0); u.Y += (want - u.Y) * (1 - Math.exp(-2.4 * dt)); u.rx += (clamp((u.vx * -Math.sin(u.yaw) + u.vz * -Math.cos(u.yaw)) * -.012, -.12, .12) - u.rx) * k; u.rz = Math.sin(u.ph * .9) * .03;
  ray(inv, u, dt, d, e, see); for (const a of u.arms) feel(inv, u, a, dt, d); if (R() < dt * .055 && inv.far(u) < 500) inv.sound.alien('horn', inv.far(u)); return true;
}

// ---- heat ray: gathers for a moment, then sweeps after you. Moving sideways gets you away from it
function ray(inv, u, dt, d, e, see) {
  const you = inv.you, S = u.ray; if (!S) { u.charge = Math.max(0, u.charge - dt * 2); if (u.heat < 0 && see && !(u.rise > 0) && e > 16 && e < (you.low ? 300 : 900)) { u.heat = 1; if (inv.pay(4)) { out(u, 0, .2, -6.6, A); if (inv.sees(A.x, A.y, A.z)) { u.ray = { t: -1.15, p: new V3(you.x, you.y, you.z), tr: null }; inv.sound.alien('charge', inv.far(u)); } else inv.pot += 4; } } return; }
  S.t += dt; const fast = Math.hypot(you.vx, you.vz), m = out(u, 0, .2, -6.6, A); if (you.gone) S.t = 9;
  if (S.t < 0) { u.charge = 1 + S.t / 1.15; if (S.t < -.3) { const l = d || 1, side = u.sway * (you.low ? 7 : 26); S.p.set(you.x + (u.X - you.x) / l * 9 + (you.z - u.Z) / l * side, you.y - (you.low ? 1.5 : 0), you.z + (u.Z - you.z) / l * 9 - (you.x - u.X) / l * side); } if (R() < dt * 40) inv.fx.emit(B.set(m.x + (R() - .5) * 5, m.y + (R() - .5) * 5, m.z + (R() - .5) * 5), C.set(0, 0, 0).addScaledVector(D.copy(m).sub(B), 3), { l: .3, s0: .25, s1: .05, c: RAY, a: 1, k: K.glow, drag: 0 }); return; }
  if (S.t > 1.75) { u.ray = null; u.heat = 4.5 + R() * 3.5; return; }
  u.charge = 1; const q = S.p, c = D.set(you.x, you.y - (you.low ? .6 : 0), you.z).sub(q), l = c.length(), v = (you.low ? 13 + inv.town.lv * 1.6 : fast * .92 + 34) * dt; if (l > .1) q.addScaledVector(c, Math.min(1, v / l)); if (!you.low) q.set(q.x + you.vx * dt * .55, q.y + you.vy * dt * .55, q.z + you.vz * dt * .55);
  const n = B.copy(q).sub(m), len = n.length(); n.divideScalar(len || 1); const reach = you.low ? len + 60 : len + 500; inv.T.solid(m, n, Object.assign(h, { k: 'none', d: reach, b: -1, t: null })); S.k = Math.min(1, S.t * 12, (1.75 - S.t) * 8);
  const t = clamp((you.x - m.x) * n.x + (you.y - m.y) * n.y + (you.z - m.z) * n.z, 0, h.d); if (!you.gone && inv.off(m.x + n.x * t, m.y + n.y * t, m.z + n.z * t) < 1.1) { inv.hurt(24 * dt, m.x, m.y, m.z, true); h.d = Math.max(1, t - .6); h.k = 'you'; h.nx = -n.x; h.nz = -n.z; } const z = E.copy(m).addScaledVector(n, h.d); (S.end ||= new V3()).copy(z); // it stops at whatever it hits, you included
  inv.sound.alien('ray', inv.far(z)); if (h.k === 'none') return; const fx = inv.fx; inv.arms.wreck.flash(z, 3.4); fx.emit(z, C.set(0, 0, 0), { l: .05, s0: 3.6, s1: 2.4, c: RAY, a: 1, k: K.glow, drag: 0 }); if (R() < dt * 70) fx.emit(z, C.set(h.nx * 8 + (R() - .5) * 16, 3 + R() * 11, h.nz * 8 + (R() - .5) * 16), { l: .3 + R() * .5, s0: .1, s1: .03, c: [3.8, 1.6, 1], a: 1, k: K.streak, len: .8, g: 16, drag: .8 }); if (R() < dt * 24) fx.emit(z, C.set((R() - .5) * 2, 3 + R() * 3, (R() - .5) * 2), { l: .9 + R() * .5, s0: .9, s1: 3, c: [.22, .19, .18], a: .85, k: K.fire, drag: 1.6 });
  if (h.k === 'you') return; if (h.k === 'bld') inv.arms.damage(h.t, h.b, 30 * dt, m); else if (!S.tr || Math.hypot(S.tr[0] - z.x, S.tr[1] - z.z) > 1.8) { S.tr = [z.x, z.z]; inv.arms.wreck.scar(z.x, z.z, 1.8 + R() * .6, z.y); }
  for (const p of [...inv.life.people]) if (p.X !== undefined && Math.hypot(p.X - z.x, p.Z - z.z) < 2.4) inv.arms.wreck.toss(p, z, 9); for (const p of [...inv.life.cars]) if (p.X !== undefined && Math.hypot(p.X - z.x, p.Z - z.z) < 3) inv.arms.carHit(p, 160 * dt, z, 11);
}

// ---- tentacles
function feel(inv, u, a, dt, d) {
  const you = inv.you, r = out(u, a.r[0], a.r[1], a.r[2], a.root ||= new V3()), t = a.tip, go = (x, y, z, sp) => { D.set(x, y, z).sub(t); const l = D.length(), s = Math.min(l, sp * dt); if (l > 1e-3) t.addScaledVector(D, s / l); return l - s; }, side = Math.sign(a.r[0]), fwd = Math.sign(a.r[2]); a.T += dt; a.wait -= dt;
  if (a.st === 'idle') {
    const s = Math.sin(u.ph * 1.1 + a.i * 1.7), q = out(u, a.r[0] + side * (2.2 + s), a.r[1] - 8.5 - Math.sin(u.ph * .8 + a.i) * 1.3, a.r[2] + fwd * 1.6 + Math.cos(u.ph + a.i) * 1.2, B), l = D.copy(q).sub(t).length(); go(q.x, q.y, q.z, 4 + l * 2.4); if (a.wait > 0 || u.rise > 0) return;
    if (!you.gone && u.whip < 0 && d < 27 && you.y < u.Y + 7 && Math.hypot(d, u.Y - you.y) < 31) { u.whip = .5; if (inv.pay(2)) { a.st = 'wind'; a.T = 0; inv.sound.alien('whip', inv.far(u)); return; } }
    a.wait = .3 + R() * .3; let b = 21, m = null; for (const c of inv.life.people) { if (c.X === undefined || c.taken || c.Y > u.Y - 4) continue; const q = Math.hypot(c.X - r.x, c.Z - r.z); if (q < b) { b = q; m = c; } } if (m) { m.taken = u; a.who = m; a.st = 'reach'; a.T = 0; }
  } else if (a.st === 'reach') { const c = a.who; if (!inv.life.people.includes(c) || a.T > 3) { c.taken = null; a.st = 'idle'; a.wait = .5; return; } if (go(c.X, c.Y + 1.2, c.Z, 25) < .9) { a.hold = inv.grab(c); a.st = 'lift'; a.T = 0; inv.sound.alien('grab', inv.far(t)); inv.life.panic(t.x, t.z, 40); } }
  else if (a.st === 'lift') { const q = out(u, 0, -3.1, .2, B), l = go(q.x + side * Math.max(0, 5 - a.T * 2), q.y, q.z, 5 + a.T * 2.4), p = a.hold; if (p) { p.x = t.x; p.y = t.y - 1; p.z = t.z; p.a[1] += dt * 1.6; p.a[2] = Math.sin(a.T * 7) * .3; } if (l < .8 || a.T > 6) { if (p) { inv.gulp(p); a.hold = null; } a.who = null; a.st = 'idle'; a.wait = 2 + R() * 3; } }
  else if (a.st === 'wind') { const l = d || 1, q = B.set(r.x - (you.x - u.X) / l * 5 + side * 2, r.y + 1.5, r.z - (you.z - u.Z) / l * 5); go(q.x, q.y, q.z, 34); if (a.T > .5) { a.st = 'whip'; a.T = 0; (a.to ||= new V3()).set(you.x + you.vx * .22, Math.max(inv.ground(you.x, you.z, you.y) + .6, you.y + you.vy * .22 - .4), you.z + you.vz * .22); } }
  else if (a.st === 'whip') { const l = go(a.to.x, a.to.y, a.to.z, 82); if (!you.gone && inv.off(t.x, t.y, t.z) < 2.1) { inv.hurt(14, t.x, t.y, t.z); inv.throw(u.X, u.Z, 13, 9); inv.sound.alien('smack', inv.far(t)); inv.sparks(t.x, t.y, t.z, 12); a.st = 'idle'; a.wait = 1; u.whip = 2.2 + R() * 1.6; } else if (l < .5 || a.T > .55) { if (l < .5) { inv.dirt(t.x, t.y, t.z, 2); inv.sound.alien('smack', inv.far(t)); } a.st = 'idle'; a.wait = 1; u.whip = 1.8 + R() * 1.6; } }
}
export function die(inv, u) { u.t = 0; u.vy = 0; u.ray = null; u.fall = R() * 6.28; inv.sound.alien('horndown', inv.far(u)); for (const a of u.arms) { if (a.hold) { inv.drop(a.hold); a.hold = null; } if (a.who) a.who.taken = null; a.st = 'dead'; } inv.fx.boom(A.set(u.X, u.Y, u.Z), 6, u.Y - 10, { air: true }); inv.sound.boom(inv.far(u), 9); }
function collapse(inv, u, dt) { // the legs give way, the hood comes down
  u.t += dt; const g = inv.ground(u.X, u.Z, u.Y) + 2.4; if (!u.down) {
    u.vy -= (4 + u.t * 12) * dt; u.Y += u.vy * dt; u.rz += Math.cos(u.fall) * .28 * dt; u.rx += Math.sin(u.fall) * .28 * dt; if (R() < dt * 26) inv.fx.emit(A.set(u.X + (R() - .5) * 5, u.Y, u.Z + (R() - .5) * 5), B.set(0, 4, 0), { l: 1 + R(), s0: 1.4, s1: 4.5, c: [.20, .17, .2], a: .9, k: R() < .5 ? K.fire : K.puff, drag: 1 });
    for (const f of u.feet) { const x = f.x - u.X, z = f.z - u.Z, l = Math.hypot(x, z) || 1; if (l < 17) { f.x += x / l * 5 * dt; f.z += z / l * 5 * dt; } }
    if (u.Y < g) { u.Y = g; u.down = u.t; const p = A.set(u.X, g, u.Z).clone(); inv.fx.boom(p, 11, g - 2, {}); inv.arms.wreck.flash(p, 11); inv.arms.wreck.dome(p, 11); inv.arms.wreck.scar(p.x, p.z, 9, g - 2.4); inv.arms.wreck.debris(p, 16, 14, [.12, .09, .16], .55); inv.arms.wreck.smokeAt(p.x, p.y, p.z, 2.6, 8, true); inv.goo(p.x, p.y, p.z, 2.4); inv.sound.boom(inv.far(p), 14); inv.arms.kick(Math.min(.8, 14 / (inv.far(p) + 12))); inv.life.panic(p.x, p.z, 70); }
  } else if (u.t - u.down > 5) { u.Y -= 1.6 * dt; for (const f of u.feet) f.y -= 1.6 * dt; } for (const a of u.arms) { const r = out(u, a.r[0], a.r[1], a.r[2], a.root ||= new V3()), y = inv.ground(a.tip.x, a.tip.z, a.tip.y + 1) + .15 - (u.down && u.t - u.down > 5 ? (u.t - u.down - 5) * 1.6 : 0); a.tip.y = Math.max(y, a.tip.y - 14 * dt); if (Math.hypot(a.tip.x - r.x, a.tip.z - r.z) < 7) { a.tip.x += Math.sign(a.r[0]) * Math.cos(u.yaw) * 3 * dt; a.tip.z -= Math.sign(a.r[0]) * Math.sin(u.yaw) * 3 * dt; } }
  return !u.down || u.t - u.down < 8.5;
}

// ---- drawing: two bones per leg, the knee points up and out
const UP = new V3(0, 1, 0), Q = new THREE.Quaternion(), ONE = new V3(1, 1, 1), M = new THREE.Matrix4();
export function draw(inv, u) {
  const H = inv.herd, o = inv.w.origin, sink = u.rise > 0 ? -24 * u.rise * u.rise : 0; H.hood.add(inv.mat(u.X, u.Y + sink, u.Z, u.yaw, 1, u.rx, u.rz), u.flash, u.ph, 0, u.dead ? 0 : u.charge);
  for (let i = 0; i < 3; i++) {
    const a = -T / 4 + i / 3 * T, hip = out(u, Math.cos(a) * LEG.hip, -.7 + sink, Math.sin(a) * LEG.hip, A), f = u.feet[i], n = B.set(hip.x - u.X, 0, hip.z - u.Z).normalize().multiplyScalar(.75); n.y = .95; const d = C.set(f.x, f.y + .5 + sink, f.z).sub(hip), full = d.length(), l = clamp(full, 12.3, LEG.thigh + LEG.shin - .3), q = clamp((LEG.thigh ** 2 - LEG.shin ** 2 + l * l) / (2 * l), -LEG.thigh, LEG.thigh), k = Math.sqrt(Math.max(0, LEG.thigh ** 2 - q * q)); d.divideScalar(full || 1); n.addScaledVector(d, -n.dot(d)).normalize();
    const knee = D.copy(hip).addScaledVector(d, q).addScaledVector(n, k); Q.setFromUnitVectors(UP, E.copy(knee).sub(hip).normalize()); H.thigh.add(M.compose(E.copy(hip).sub(o), Q, ONE), u.flash, u.ph, 0, 0); E.set(f.x, f.y + .5 + sink, f.z).sub(knee); const s = Math.min(1.25, E.length() / LEG.shin); Q.setFromUnitVectors(UP, E.normalize()); H.shin.add(M.compose(E.copy(knee).sub(o), Q, C.set(1, s, 1)), u.flash, u.ph, 0, 0); H.foot.add(inv.mat(f.x, f.y + sink, f.z, u.yaw), u.flash, u.ph, 0, 0);
  }
  for (const a of u.arms) { const r = a.root; if (!r) continue; const t = a.tip, l = D.copy(t).sub(r).length(), b = B.copy(r).lerp(t, .5), c = Math.cos(u.yaw), s = Math.sin(u.yaw), k = Math.max(1.5, 7 - l * .22) * Math.sign(a.r[0]); b.x += c * k; b.z -= s * k; b.y += a.st === 'whip' ? 4 : 1.5 + sink; C.copy(r); C.y += sink; E.copy(t); E.y += sink; inv.feelers.add(C, b, E, .46, .09, u.ph + a.i * 2, a.st === 'whip' ? .15 : .9); }
  if (u.ray && u.ray.t >= 0 && u.ray.end) { const m = out(u, 0, .2, -6.6, A), e = u.ray.end, k = u.ray.k * (.85 + R() * .15); inv.lights.add(m.x, m.y, m.z, e.x, e.y, e.z, 1.25, .34, RAY, k, .004); }
}
