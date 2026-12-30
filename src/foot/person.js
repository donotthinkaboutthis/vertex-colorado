import * as THREE from 'three';
import { hero, gloves, canopy, reach, LEG, SHIN, HIP } from './body.js';
import { C } from '../world/format.js';
import { touch } from '../life/crash.js';
// Being a person: running, jumping, climbing, swimming, falling out of the sky, the parachute, and the eyes that see it all.
const V3 = THREE.Vector3, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (t) => t * t * (3 - 2 * t);
const UP = new V3(0, 1, 0), A = new V3(), B = new V3(), T = new V3(), L = new V3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), _s = {}, G = 15, R = .42, TALL = 1.78;
export const WALK = 4.8, RUN = 8.6;

export class Person {
  constructor(pl, engine) {
    this.p = pl; this.e = engine; this.w = engine.world; this.f = hero(); engine.scene.add(this.f.root); this.f.root.visible = false; this.hands = gloves(); this.view = new THREE.Group(); this.gunAt = new THREE.Group(); this.view.add(this.gunAt); engine.scene.add(this.view); this.view.visible = false; for (const h of this.hands) this.gunAt.add(h);
    this.dome = canopy(); this.dome.visible = false; engine.scene.add(this.dome); this.third = false; this.ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); this.mats = this.f.parts.map((m) => m.material); this.reset(); engine.hold = (cam) => this.hold(cam);
  }
  shape(on) { if (this.solid === on) return; this.solid = on; this.f.parts.forEach((m, i) => { m.material = on ? this.mats[i] : this.ghost; }); } // in first person only the shadow of the body is left
  die() { const V = this.p.vel; this.shape(true); this.dead = 0; this.f.root.visible = true; this.view.visible = false; this.sky = 0; this.spinD = (Math.random() - .5) * 2; if (this.top) this.top = null; this.dome.visible = false; V.x *= .5; V.z *= .5; }
  dying(dt) { const p = this.p, P = p.pos, V = p.vel, r = this.f.root, o = this.w.origin, g = this.w.surface(P.x, P.z, P.y + .5, p.surf).y; this.dead += dt; V.y -= G * dt; P.addScaledVector(V, dt); if (P.y < g) { P.y = g; V.y = 0; V.x *= Math.exp(-5 * dt); V.z *= Math.exp(-5 * dt); } const k = smooth(clamp(this.dead / .7, 0, 1)); r.visible = true; r.position.set(P.x - o.x, P.y - o.y - .78 * k + .0, P.z - o.z); r.rotation.set(1.48 * k, (this.legs ?? p.yaw) + this.spinD * k, .1 * k, 'YXZ'); r.position.y += .92 * k; const J = this.f.joints; J.mount.visible = false; for (const [n, s] of [['L', -1], ['R', 1]]) { J['arm' + n].rotation.set(.3 * k, 0, s * 1.1 * k); J['fore' + n].rotation.set(.5 * k, 0, 0); J['thigh' + n].rotation.set((.25 + s * .2) * k, 0, s * .16 * k); J['shin' + n].rotation.x = -(.4 - s * .3) * k; } }
  reset() { this.dead = 0; this.sky = 0; this.crouch = 0; this.low = false; this.slide = 0; this.eye = 1.64; this.wet = 0; this.phase = 0; this.bob = 0; this.land = 0; this.lean = 0; this.open = 0; this.was = {}; this.turn = 0; this.peak = -1e9; this.top = null; this.sprint = false; this.flat = 0; }
  // ---- moving ----
  step(dt, k) {
    const p = this.p, P = p.pos, V = p.vel, w = this.w, jump = k.up && !this.was.up, duck = k.down && !this.was.down; this.was.up = k.up; this.was.down = k.down; const yaw = p.cam.yaw; p.yaw = yaw; p.up.set(0, 1, 0); p.pitch = p.roll = 0;
    const s = w.surface(P.x, P.z, P.y + .55, p.surf); let gy = Math.max(s.y, this.walls(k)); gy = Math.max(gy, this.cars(dt), s.water && s.water - s.terrain > .75 ? s.water : 0); const high = P.y - gy; p.agl = high; const water = !s.road && (s.water ? s.water - s.terrain > .75 && gy <= s.water : w.coverAt(P.x, P.z) === C.water && s.y >= gy - .01); this.gy = gy;
    if (this.sky) this.fly(dt, k, jump, duck, gy, high); else {
      const on = P.y <= gy + (p.grounded && V.y <= 0 ? .42 : .03) && V.y < 2.5; const swim = water && on; this.wet = damp(this.wet, swim ? 1 : 0, 6, dt); const mag = Math.min(1, Math.hypot(k.x, k.y)), a = yaw - Math.atan2(k.x, k.y), fwd = k.y > .35 && Math.abs(k.x) < k.y * 1.5, gun = p.gun;
      if (duck && on && !swim) { if (Math.hypot(V.x, V.z) > 6.6 && this.slide <= 0) { this.slide = .85; const l = Math.hypot(V.x, V.z); V.x *= 11.5 / l; V.z *= 11.5 / l; this.low = true; p.audio?.foot(3); } else this.low = !this.low; } if (jump && this.low) this.low = false; if (this.slide > 0) this.slide -= dt;
      this.sprint = k.boost && fwd && on && !swim && !(gun && (gun.z > .3 || gun.busy > 0)) && this.slide <= 0; if (this.sprint) this.low = false; this.crouch = damp(this.crouch, this.low || this.slide > 0 ? 1 : 0, 11, dt);
      const top = (swim ? 2.4 : this.sprint ? RUN : this.low ? 2.3 : WALK) * (gun ? lerp(1, .58, gun.z) : 1) * (k.y < -.2 ? .8 : 1) * (this.slow > 0 ? .5 : 1), tx = -Math.sin(a) * top * mag, tz = -Math.cos(a) * top * mag; if (this.slow > 0) this.slow -= dt; const acc = this.slide > 0 ? .7 : on ? 11 : 1.6;
      if (on || mag > .05) { V.x = damp(V.x, tx, acc, dt); V.z = damp(V.z, tz, acc, dt); }
      if (on) {
        if (V.y < -3.5) { this.land = Math.min(1, -V.y * .06); p.audio?.foot(2); p.cam.shake = Math.min(.5, -V.y * .014); if (V.y < -14) p.inv?.harm((-V.y - 13) * 6, P.x, P.y, P.z); if (V.y < -8) { p.fx.dust(P, 8, !!s.road); this.slow = .35; } } V.y = 0; p.air = 0; p.grounded = true; const d = gy - P.y; P.y = Math.abs(d) < .9 ? damp(P.y, gy, 18, dt) : gy;
        if (jump && !swim) { V.y = 5.7; p.grounded = false; P.y += .05; this.slide = 0; p.audio?.foot(1); }
        const rise = w.heightAt(P.x + V.x * .12, P.z + V.z * .12) - (s.water ? s.terrain + .3 : gy), run = Math.hypot(V.x, V.z) * .12; if (run > .02 && rise / run > 1.35 && !s.road) { const q = clamp(1 - (rise / run - 1.35) * 1.3, .05, 1); V.x *= q; V.z *= q; } // too steep to run up
      } else { V.y -= G * dt; p.air += dt; p.grounded = false; if (V.y < -11 && high > 14) this.sky = 1; }
      P.addScaledVector(V, dt); if (P.y < gy) { P.y = Math.max(P.y, gy - .3); if (P.y < gy - .29) P.y = gy; }
    }
    p.tunnelWalls(); p.vf = Math.hypot(V.x, V.z); this.steps(dt); return this;
  }
  steps(dt) { const p = this.p, v = p.vf; if (!p.grounded || this.slide > 0 || v < .8) { this.bob = damp(this.bob, 0, 8, dt); return; } const was = this.phase; this.phase += dt * (2.6 + v * 1.12); this.bob = damp(this.bob, Math.min(1, v / RUN + .12), 8, dt); if (Math.floor(was / Math.PI) !== Math.floor(this.phase / Math.PI)) { p.audio?.foot(this.wet > .5 ? 4 : 0, p.surf.road ? 1 : p.pos.y > this.snow ? 2 : 0, Math.min(1, v / RUN)); if (this.sprint && !p.surf.road && this.third) p.fx.dust(p.pos, 1, false); } }
  walls(k) { // pushed out of houses. Stands on low roofs, and jumping at a wall that is not too high pulls you up
    const P = this.p.pos, V = this.p.vel; let top = -1e9; this.w.buildingAt(P.x, P.z, R, (i, t, nx, nz, d, y1, y0) => { if (P.y > y1 - .55) { if (d >= R - .12) top = Math.max(top, y1); return; } if (P.y + TALL < y0) return; P.x += nx * d; P.z += nz * d; const v = V.x * nx + V.z * nz; if (v < 0) { if (k.up && y1 - P.y < 2.4 && v < -1) { V.y = Math.max(V.y, Math.sqrt(2 * G * (y1 - P.y + .2))); this.p.grounded = false; } V.x -= nx * v; V.z -= nz * v; } }); this.p.cliff(R + .5, 0); return top;
  }
  cars(dt) { // everything on wheels is solid: walk around it or climb on it, but do not stand in front of it
    const p = this.p, P = p.pos, V = p.vel, me = p.box; let top = -1e9; const one = (b, y, h, vx, vz, c) => { const dx = P.x - b.x, dz = P.z - b.z; if (Math.abs(dx) > b.hl + 3 || Math.abs(dz) > b.hl + 3 || P.y > y + h + 3 || P.y < y - 2) return; if (P.y > y + h - .5) { if (Math.abs(dx * b.fx + dz * b.fz) < b.hl && Math.abs(dz * b.fx - dx * b.fz) < b.hw) { top = Math.max(top, y + h); if (p.grounded) { P.x += vx * dt; P.z += vz * dt; } } return; }
      me.x = P.x; me.z = P.z; const q = touch(me, b); if (!q) return; P.x -= q.nx * q.d; P.z -= q.nz * q.d; const v = (V.x - vx) * q.nx + (V.z - vz) * q.nz, own = V.x * q.nx + V.z * q.nz; if (v <= 0) return; V.x -= q.nx * v; V.z -= q.nz * v; const hit = v - Math.max(0, own); if (hit > 4.5 && !(this.bump > performance.now())) { this.bump = performance.now() + 700; p.inv?.harm((hit - 3) * 4.2, b.x, P.y, b.z); V.x -= q.nx * hit * .35; V.z -= q.nz * hit * .35; V.y = Math.min(8, 2.5 + hit * .22); P.y += .1; p.grounded = false; p.cam.shake = .6; p.audio?.thud(hit); if (c) c.hit = 1.5; } };
    for (const c of p.life.cars) { if (c.X === undefined || Math.abs(c.X - P.x) > 14 || Math.abs(c.Z - P.z) > 14) continue; const b = p.life.outline(c), h = p.life.models[c.m].half * 2; one(b, c.Y, h, b.vx, b.vz, c); }
    const o = p.rides.block(); if (o) one(o, o.y, o.h, 0, 0); return top;
  }
  fly(dt, k, jump, duck, gy, high) { // falling free, then under the parachute
    const p = this.p, P = p.pos, V = p.vel, y = p.cam.yaw; p.air += dt; p.grounded = false; this.low = false; this.slide = 0; this.crouch = damp(this.crouch, 0, 6, dt); this.wet = 0;
    if (this.sky === 1) {
      const dive = clamp(k.y, -1, 1), fall = dive > 0 ? lerp(54, 82, dive) : lerp(54, 44, -dive), fw = dive > 0 ? 20 * dive : 6 * dive, sx = -Math.sin(y) * fw + Math.cos(y) * k.x * 16, sz = -Math.cos(y) * fw - Math.sin(y) * k.x * 16; V.y = V.y > -8 ? V.y - G * dt : damp(V.y, -fall, .55, dt); V.x = damp(V.x, sx, .8, dt); V.z = damp(V.z, sz, .8, dt); this.flat = damp(this.flat, 1, 2.2, dt); this.lean = damp(this.lean, -k.x * .5, 4, dt); this.dive = damp(this.dive || 0, dive, 3, dt);
      if (jump && p.air > .35 || V.y < -10 && high < 34 - V.y * 1.0) this.pull();
    } else {
      this.open = Math.min(1, this.open + dt / 1.1); const go = this.open, flare = k.y < -.3; this.turn = damp(this.turn, k.x, 2.4, dt); this.head = (this.head ?? y) - this.turn * 1.15 * dt; const fw = lerp(9.5, k.y > 0 ? 15 : 3.4, Math.abs(k.y)), sink = lerp(5, k.y > 0 ? 8.6 : 2.6, Math.abs(k.y)) + Math.abs(this.turn) * 1.6; V.x = damp(V.x, -Math.sin(this.head) * fw, 1.4 * go + .2, dt); V.z = damp(V.z, -Math.cos(this.head) * fw, 1.4 * go + .2, dt); V.y = damp(V.y, -sink, 3.4 * smooth(go) + .5, dt); this.lean = damp(this.lean, -this.turn * .42, 3, dt); this.flat = damp(this.flat, 0, 4, dt); if (duck && high > 25) { this.sky = 1; this.drop(); }
    }
    P.addScaledVector(V, dt); if (P.y <= gy + .02) { P.y = gy; const v = -V.y, was = this.sky; this.sky = 0; this.flat = 0; this.lean = 0; this.turn = 0; p.grounded = true; p.air = 0; V.y = 0; if (was === 2) this.drop(); if (v > 13) p.inv?.harm((v - 12) * 7, P.x, P.y - 1, P.z); this.land = Math.min(1, v * .09); p.audio?.foot(2); p.fx.dust(P, 10, !!p.surf.road); }
  }
  pull() { if (this.sky !== 1) return; this.sky = 2; this.open = 0; this.head = this.p.cam.yaw; this.top = null; this.p.audio?.chute(); this.p.cam.shake = .45; }
  drop() { this.top = { p: this.p.pos.clone(), y: this.head || 0, t: 0 }; this.head = undefined; this.open = 0; } // the canopy drifts off on its own

  // ---- the body, seen from behind ----
  pose(dt) {
    const p = this.p, o = this.w.origin, P = p.pos, V = p.vel, f = this.f, J = f.joints, gun = p.gun, first = !this.third; this.land = damp(this.land, 0, 6, dt); f.root.visible = !p.gone; this.shape(!first); this.view.visible = first && !p.gone;
    const D = this.dome, t = this.top; D.visible = this.sky === 2 || !!t; if (this.sky === 2) { const q = smooth(this.open), s = lerp(.12, 1, q); D.position.set(P.x - o.x, P.y - o.y + .35, P.z - o.z); D.rotation.set(-.06 * V.y * .1, this.head, this.lean * .9, 'YXZ'); D.scale.set(s, lerp(.55, 1, q) * (1 + Math.sin(this.open * 9) * .06 * (1 - q)), s); } else if (t) { t.t += dt; D.position.set(t.p.x - o.x + t.t * 1.4, t.p.y - o.y + .35 + t.t * 1.2, t.p.z - o.z); D.scale.set(1 - t.t * .3, Math.max(.05, 1 - t.t * .75), 1); if (t.t > 1.5) this.top = null; }
    const v = Math.hypot(V.x, V.z), fwd = V.x * -Math.sin(p.yaw) + V.z * -Math.cos(p.yaw), sd = V.x * Math.cos(p.yaw) - V.z * Math.sin(p.yaw), aim = gun && gun.hot > 0 || gun?.z > .1 || this.sky ? 1 : 0; this.aimK = damp(this.aimK || 0, aim, 9, dt);
    const go = clamp(v / 2.2, 0, 1) * (p.grounded ? 1 : .25) * (this.slide > 0 ? 0 : 1), run = clamp((v - 4) / 4.6, 0, 1), air = damp(this.airK || 0, !p.grounded && !this.sky ? 1 : 0, 9, dt); this.airK = air; const move = v > .6 ? Math.atan2(-V.x, -V.z) : p.yaw; let want = p.yaw; if (v > .6 && !this.sky) { let d = wrap(move - p.yaw); if (Math.abs(d) > 1.9) d = wrap(d + Math.PI); want = p.yaw + d * (this.aimK > .5 ? .6 : 1); } this.legs = (this.legs ?? want) + wrap(want - (this.legs ?? want)) * (1 - Math.exp(-10 * dt)); if (this.sky === 2) this.legs = this.head;
    const back = fwd < -.6 && Math.abs(wrap(move - p.yaw)) > 1.9 ? -1 : 1, ph = this.phase * back, S = Math.sin(ph), C = Math.cos(ph), cr = this.crouch, sl = this.slide > 0 ? 1 : 0; this.slK = damp(this.slK || 0, sl, 12, dt); const flat = this.flat, sw = this.wet;
    f.root.position.set(P.x - o.x, P.y - o.y - sw * 1.18 + flat * .9, P.z - o.z); f.root.rotation.set(-flat * (1.15 + (this.dive || 0) * .5), this.legs, this.lean * (this.sky ? 1 : 0), 'YXZ'); const drop = cr * .34 + this.land * .22 + this.slK * .22 + Math.abs(C) * go * lerp(.02, .055, run);
    J.hip.position.y = HIP - drop; J.hip.rotation.set(-go * run * .16 + this.slK * .55, S * go * .10, 0); const tw = clamp(wrap(p.yaw - this.legs), -1.2, 1.2); J.torso.rotation.set(-go * lerp(.05, .18, run) - cr * .28 + this.slK * .1 - this.land * .3, tw - S * go * .12 * (1 - this.aimK), 0); J.head.rotation.set(clamp(p.cam.pitch, -.9, .9) * .7 + go * run * .22 + cr * .25 + flat * .7, 0, 0);
    for (const [n, s] of [['L', 1], ['R', -1]]) { const a = S * s, c = C * s, amp = lerp(.42, .86, run) * go, lift = Math.max(0, c), bend = drop * 2.1; let th = a * amp + bend * 1.05 + go * run * .22, sh = -(lift * lerp(.6, 1.6, run) * go + bend * 1.9 + go * .10); if (air > .01) { th = lerp(th, .55 - s * .3, air); sh = lerp(sh, -.9 + s * .3, air); } if (this.slK > .01) { th = lerp(th, s > 0 ? 1.35 : .7, this.slK); sh = lerp(sh, s > 0 ? -.25 : -1.5, this.slK); } if (flat > .01) { th = lerp(th, -.25 + Math.sin(performance.now() * .004 + s) * .06, flat); sh = lerp(sh, -.75, flat); } if (this.sky === 2) { th = .22 + s * .05 + this.open * .1; sh = -.35; } J['thigh' + n].rotation.set(th, 0, s * -.03 - flat * s * .28); J['shin' + n].rotation.x = Math.min(0, sh); J['foot' + n].rotation.x = -th * .3 - sh * .35; }
    this.arms(dt, S, go, run);
  }
  arms(dt, S, go, run) { // the gun sits in front of the chest and both hands reach for it
    const p = this.p, J = this.f.joints, gun = p.gun, g = gun?.m, k = this.aimK, m = J.mount, up = clamp(p.cam.pitch, -1.2, 1.2), tilt = J.torso.rotation.x + J.hip.rotation.x, rl = gun ? gun.dip : 0, sw = this.sprint ? 1 : 0, armed = g && !this.sky && this.wet < .4; m.visible = !!armed && this.third;
    m.position.set(lerp(.10, .09, k), lerp(.20, .335 + Math.sin(up) * .12, k) - rl * .06, lerp(-.24, g?.pistol ? -.46 : -.27, k)); m.rotation.set(lerp(-.35 + sw * .2, up - tilt, k) - rl * .5, lerp(.75, 0, k), lerp(-.25, 0, k) - rl * .5, 'YXZ'); if (gun) m.position.z += gun.push * .06; J.torso.updateMatrix(); m.updateMatrix();
    if (armed) { A.set(0, -.03, .02).applyMatrix4(m.matrix); reach(J.armR, J.foreR, A, 1, .7); B.set(...g.left).applyMatrix4(m.matrix); if (rl > .05) B.lerp(T.set(-.14, .02, -.16), rl * (.5 + .5 * Math.sin(gun.load * 7))); reach(J.armL, J.foreL, B, -1, .35); return; }
    for (const [n, s] of [['L', -1], ['R', 1]]) { const w = S * s; if (this.sky === 1) A.set(s * .52, .52, -.12); else if (this.sky === 2) A.set(s * .24, .88, -.04); else if (this.wet > .4) A.set(s * (.2 + .25 * Math.abs(Math.cos(this.phase * .7))), .25, -.42 + .2 * Math.sin(this.phase * .7)); else A.set(s * (.26 - run * .06), -.16 + run * .26 * Math.max(0, -w), -.05 + w * go * lerp(.22, .34, run)); reach(J['arm' + n], J['fore' + n], A, s); }
  }
  // ---- eyes ----
  camera(dt, k) {
    const p = this.p, c = p.cam, P = p.pos, E = this.e, cam = E.cam, gun = p.gun, z = gun && !p.gone ? gun.z : 0, third = this.third || p.gone, slow = cam.fov / 58 * (gun?.slow || 1); if (k.mx || k.my) { c.yaw -= k.mx * .0021 * slow; c.pitch = clamp(c.pitch - k.my * .0019 * slow, -1.5, 1.5); } c.shake = damp(c.shake, 0, 5.5, dt); if (k.wheel) this.wheel = (this.wheel || 0) + k.wheel;
    const ph = this.phase, b = this.bob * (1 - z * .85), eye = lerp(1.64, 1.02, this.crouch) - this.land * .28 - this.wet * 1.28 - (this.slide > 0 ? .25 : 0); this.eye = damp(this.eye, eye, 14, dt); const sp = p.speed, sh = c.shake * .06 + (this.sky === 1 ? Math.min(.012, sp * .00018) : 0), t = performance.now() * .001, yaw = c.yaw + (gun?.ry || 0), pt = clamp(c.pitch + (gun?.rx || 0), -1.55, 1.55); this.y = this.y === undefined || Math.abs(P.y - this.y) > 1.2 || !p.grounded ? P.y : damp(this.y, P.y, 16, dt);
    const dir = B.set(-Math.sin(yaw) * Math.cos(pt), Math.sin(pt), -Math.cos(yaw) * Math.cos(pt)); let fov = 58 + (this.sprint ? 4 : 0) + (this.sky === 1 ? clamp((sp - 30) * .35, 0, 16) : 0), near = .045, roll = 0;
    if (!third) {
      A.set(P.x, this.y + this.eye + Math.sin(ph * 2) * .022 * b, P.z); const side = Math.cos(ph) * .016 * b; A.x += Math.cos(yaw) * side; A.z -= Math.sin(yaw) * side; if (this.sky === 1) A.y += .15; this.tiltK = damp(this.tiltK || 0, (this.sky ? this.lean * .5 : -k.x * .012 * (1 - z)) + (this.slide > 0 ? .07 : 0), 7, dt); roll = this.tiltK + Math.cos(ph) * .003 * b;
    } else {
      near = .12; const far = p.gone ? 4.4 : this.sky ? (this.sky === 2 ? 8.5 : 4.6) : lerp(2.9, 1.35, z), sx = this.sky ? 0 : lerp(.58, .46, z); L.set(P.x, this.y + lerp(1.56, 1.1, this.crouch) - this.wet * .9 + (this.sky === 2 ? 1.6 : 0), P.z); L.x += Math.cos(yaw) * sx; L.z -= Math.sin(yaw) * sx; const T0 = this.w, o = p.arms.T.solid; let d = far; const H = Object.assign(_s, { k: 'none', d: far + .3, b: -1 }); T.copy(dir).negate(); if (!p.inTunnel) { o.call(p.arms.T, L, T, H); if (H.k !== 'none') d = Math.max(.35, H.d - .3); } this.dist = d < (this.dist ?? far) ? d : damp(this.dist ?? far, d, 6, dt); A.copy(L).addScaledVector(T, this.dist); const g = T0.heightAt(A.x, A.z) + .25; if (!p.inTunnel && A.y < g) A.y = g; fov = 56 + (this.sprint ? 3 : 0) + (this.sky === 1 ? 10 : 0);
    }
    const s = gun?.m, aim = z > 0 ? smooth(z) : 0; if (s) fov = lerp(fov, s.scope ? 15 : s.pistol ? 46 : 41, aim); c.fov = z > 0 && z < 1 || z === 1 ? fov : damp(c.fov, fov, 9, dt); E.abs.copy(A).add(T.set(Math.sin(t * 47) * sh, Math.cos(t * 53) * sh, Math.sin(t * 41) * sh)); c.pos.copy(E.abs); c.look.copy(P);
    M.lookAt(A.set(0, 0, 0), dir, UP); cam.quaternion.setFromRotationMatrix(M); if (roll) cam.rotateZ(roll); lens(cam, c.fov, near); p.inTunnel = !!(p.surf.road && p.surf.road.flags & 2 && P.y < p.surf.terrain - 3); c.first = false;
  }
  // called right before the picture is drawn, when the camera has its final place
  hold(cam) { const g0 = this.p.gun; if (g0?.shown) this.view.visible = true; else if (this.p.form !== 'foot') this.view.visible = false; if (!this.view.visible) return; this.view.position.copy(cam.position); this.view.quaternion.copy(cam.quaternion); const g = this.p.gun; if (g) g.carry(this.gunAt, this.hands, this); this.view.updateMatrixWorld(true); }
  get steady() { return this.p.grounded && this.p.vf < 1; }
}
export function lens(cam, fov, near) { if (Math.abs(cam.fov - fov) > .02 || cam.near !== near) { cam.fov = fov; cam.near = near; cam.updateProjectionMatrix(); } }
export { LEG, SHIN };
