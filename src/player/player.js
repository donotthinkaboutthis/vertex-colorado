import * as THREE from 'three';
import { mustang, jet, mech, mat } from './models.js';
import { fit } from '../combat/gear.js';
import { paintU } from './build.js';
import { WORLD_W, WORLD_D, TUNNEL } from '../world/format.js';
const V3 = THREE.Vector3, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = (t) => t * t * (3 - 2 * t);
const back = (t) => { const c = 1.4; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
export const AIM = { car: 0, mech: 0, jet: .2 }; // how far above the middle the target sits, 1 is the top edge of the screen
export const FORMS = ['mech', 'car', 'jet'], NAMES = { mech: 'Mech', car: "'67 Mustang", jet: 'F-35' };
const _a = new V3(), _b = new V3(), _c = new V3(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class Player {
  constructor(engine, fx, audio) {
    this.e = engine; this.w = engine.world; this.fx = fx; this.audio = audio;
    this.f = { mech: mech(), car: mustang(), jet: jet() }; for (const k of FORMS) { engine.scene.add(this.f[k].root); this.f[k].root.visible = false; }
    fit(this.f, mat); this.aim = { on: 0, zoom: 0, w: null, dir: new V3(0, 0, -1), at: new V3(), spin: false, beam: false, drop: null }; this.ak = 0; this.zk = 0; // what the weapons ask of the body
    this.pos = new V3(); this.vel = new V3(); this.yaw = 0; this.pitch = 0; this.roll = 0; this.form = 'car'; this.prev = null; this.tf = 1; this.spin = 0; this.steer = 0; this.throttle = 0; this.phase = 0; this.grounded = true; this.up = new V3(0, 1, 0); this.surf = {}; this.squash = 0; this.air = 0; this.hover = 1; this.boost = 0; this.rideY = 0; this.odo = 0; this.stride = 0;
    this.cam = { yaw: 0, pitch: -.12, dist: 1, idle: 9, mode: 0, y: 0, pos: new V3(), look: new V3(), shake: 0, fov: 50, first: true };
    this.spot = new THREE.SpotLight('#ffe6bd', 0, 120, .52, .6, 1.1); engine.scene.add(this.spot, this.spot.target);
    for (const k of FORMS) for (const p of this.f[k].parts) { p.userData.r = [Math.random() - .5, Math.random() - .5, Math.random() - .5]; }
  }
  get speed() { return this.vel.length(); }
  forward(out = new V3()) { return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); }
  teleport(x, z, yaw, form) { this.pos.set(x, this.w.heightAt(x, z) + 1, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = this.roll = 0; if (form) { this.form = form; this.tf = 1; } this.cam.yaw = yaw; this.cam.pitch = -.1; this.cam.first = true; this.lift = 0; this.throttle = 0; this.hover = 1; this.pending = true; }
  settle() { this.w.surface(this.pos.x, this.pos.z, this.w.heightAt(this.pos.x, this.pos.z) + 1, this.surf); this.pos.y = this.surf.y + (this.form === 'jet' ? .1 : 0); this.vel.set(0, 0, 0); this.pending = false; this.cam.first = true; }
  transform(to) {
    if (to === this.form || this.tf < .55) return false; this.prev = this.form; this.form = to; this.tf = 0;
    const sp = Math.hypot(this.vel.x, this.vel.z), F = this.forward(_a);
    if (to === 'jet') { this.throttle = clamp(sp / 260, this.grounded ? .0 : .3, 1); this.hover = sp > 75 ? 0 : 1; this.vel.y = Math.max(this.vel.y, this.surf.road && this.surf.road.flags & TUNNEL ? 0 : 16); this.pitch = Math.max(this.pitch, .12); }
    if (this.prev === 'jet') { this.pitch = to === 'car' ? clamp(this.pitch, -.3, .2) : 0; this.roll = 0; if (sp > 95) { this.vel.x *= .8; this.vel.z *= .8; } }
    if (to === 'mech' && this.grounded) this.vel.y = 4.5; if (to === 'car') { const v = this.vel.x * F.x + this.vel.z * F.z; if (v < 0) this.vel.multiplyScalar(.2); }
    this.pairs = this.match(this.f[this.prev], this.f[to]); this.cam.shake = .5; this.fx.burst(this, 46); this.audio?.transform(to); return true;
  }
  match(A, B) { // each panel of the old shape flies to the nearest free slot of the new one
    A.root.updateMatrixWorld(true); B.root.updateMatrixWorld(true); const c = (F) => F.parts.map((p) => { _m.copy(F.root.matrixWorld).invert(); return p.userData.c.clone().applyMatrix4(p.matrixWorld).applyMatrix4(_m); }), a = c(A), b = c(B), na = a.map((v) => _norm(v, A.size)), nb = b.map((v) => _norm(v, B.size));
    const used = new Set(), a2b = na.map((v) => { let q = 0, d = 1e9; nb.forEach((u, i) => { const e = u.distanceTo(v) + (used.has(i) ? .8 : 0); if (e < d) { d = e; q = i; } }); used.add(q); return q; }), b2a = nb.map((v) => { let q = 0, d = 1e9; na.forEach((u, i) => { const e = u.distanceTo(v); if (e < d) { d = e; q = i; } }); return q; });
    return { a, b, a2b, b2a };
  }
  update(dt, k) { // k: input state
    if (this.pending) return; this.dt = dt; if (this.tf < 1) this.tf = Math.min(1, this.tf + dt / .95);
    this.boost = damp(this.boost, k.boost && this.speed > 8 ? 1 : 0, 4, dt); this.airborne = this.air > .12;
    const n = this.form === 'jet' ? clamp(Math.ceil(this.speed * dt / 14), 1, 5) : clamp(Math.ceil(this.speed * dt / 1.2), 1, 6); for (let i = 0; i < n; i++) this[this.form](dt / n, k);
    this.pos.x = clamp(this.pos.x, 80, WORLD_W - 80); this.pos.z = clamp(this.pos.z, 80, WORLD_D - 80); this.odo += this.speed * dt;
    this.animate(dt, k); this.camera(dt, k);
  }
  tunnelWalls() { // keep bodies inside the tube
    const r = this.surf.road; if (r && r.flags & TUNNEL) this.tun = r; else if (this.tun) { const t = this.tun; if (this.pos.y < this.w.heightAt(this.pos.x, this.pos.z) - 4) { const q = this.w.roadAt(this.pos.x, this.pos.z, this.pos.y + 1, 12); if (q) { const dx = this.pos.x - q.cx, dz = this.pos.z - q.cz, l = Math.hypot(dx, dz) || 1, m = q.hw - 1; this.pos.x = q.cx + dx / l * m; this.pos.z = q.cz + dz / l * m; const vn = (this.vel.x * dx + this.vel.z * dz) / l; if (vn > 0) { this.vel.x -= dx / l * vn * 1.2; this.vel.z -= dz / l * vn * 1.2; } this.surf.road = q; this.surf.y = q.y; if (vn > 3) { this.cam.shake = .3; this.fx.sparks(this.pos, 8); } } else this.pos.y = this.w.heightAt(this.pos.x, this.pos.z) + .5; } else this.tun = null; }
  }
  walls(r, h, bounce, roof) { // returns a roof height if we are above one
    let top = -1e9; this.w.buildingAt(this.pos.x, this.pos.z, r, (i, t, nx, nz, d, y1) => { if (this.pos.y > y1 - 1.2) { if (d >= r) top = Math.max(top, y1); return; } if (this.pos.y + h < t.bld.base[i]) return; this.pos.x += nx * d; this.pos.z += nz * d; const v = this.vel.x * nx + this.vel.z * nz; if (v < 0) { this.vel.x -= nx * v * (1 + bounce); this.vel.z -= nz * v * (1 + bounce); if (v < -7) { this.cam.shake = Math.min(.7, -v * .03); this.fx.sparks(this.pos, 10); this.audio?.thud(-v); } } }); this.cliff(r + .8, bounce); return top;
  }
  cliff(d, bounce) { // the red rocks stand up like walls: no walking straight up them
    const P = this.pos, V = this.vel, w = this.w, B = w.box, l = Math.hypot(V.x, V.z); if (!w.rock || l < .1 || P.x < B[0] || P.x > B[1] || P.z < B[2] || P.z > B[3]) return; const h = (x, z) => w.heightAt(x, z), x = P.x + V.x / l * d, z = P.z + V.z / l * d; if (h(x, z) - Math.max(P.y, h(P.x, P.z)) < d * 1.9) return;
    let nx = h(x - 2, z) - h(x + 2, z), nz = h(x, z - 2) - h(x, z + 2); const m = Math.hypot(nx, nz) || 1; nx /= m; nz /= m; const v = V.x * nx + V.z * nz; if (v >= 0) return; V.x -= nx * v * (1 + bounce); V.z -= nz * v * (1 + bounce); if (v < -9) { this.cam.shake = Math.min(.7, -v * .03); this.fx.sparks(P, 10); this.audio?.thud(-v); }
  }
  normal(r = 1.6) { const p = this.pos, w = this.w, rd = this.surf.road, h = (x, z) => (rd && (rd.flags & 3) ? (w.roadAt(x, z, p.y + .6, 1) || { y: this.surf.y }).y : w.surface(x, z, p.y + .6, _s).y); return _c.set(h(p.x - r, p.z) - h(p.x + r, p.z), 2 * r, h(p.x, p.z - r) - h(p.x, p.z + r)).normalize(); }

  // ---- driving -------------------------------------------------------------
  car(dt, k) {
    const s = this.w.surface(this.pos.x, this.pos.z, this.pos.y + .4, this.surf), roof = this.walls(1.15, 1.3, .25), gy = Math.max(s.y, roof), on = this.pos.y <= gy + (this.grounded && this.vel.y < 9 ? .28 : .09), rd = s.road && s.road.kind <= 8;
    this.grounded = on; const F = _a.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), R = _b.set(-F.z, 0, F.x); let v = this.vel.x * F.x + this.vel.z * F.z, l = this.vel.x * R.x + this.vel.z * R.z;
    this.steer = damp(this.steer, k.x, 5.5, dt);
    if (on) {
      const top = k.boost ? 92 : 64, grip = rd ? (k.brake ? 1.7 : 6.8) : (k.brake ? 1.2 : 3.2), eng = k.y > 0 ? k.y * (k.boost ? 21 : 12.5) * Math.max(0, 1 - Math.max(0, v) / top) * (rd ? 1 : .8) : 0;
      v += eng * dt; if (k.y < 0) v += (v > .5 ? -24 : v > -13 ? -9 : 0) * -k.y * dt; if (k.brake) v -= Math.sign(v) * Math.min(Math.abs(v), 13 * dt);
      const drag = (rd ? .25 : 1.1) + Math.abs(v) * (rd ? .012 : .045) + (k.y === 0 ? .9 : 0); v -= Math.sign(v) * Math.min(Math.abs(v), drag * dt);
      const N = this.normal(); this.up.lerp(N, 1 - Math.exp(-14 * dt)).normalize(); v += (N.x * F.x + N.z * F.z) * 9.8 * dt * .75;
      const turn = this.steer * clamp(v / 9, -1, 1) * (1.55 / (1 + Math.abs(v) * .030)) * (k.brake && Math.abs(v) > 8 ? 1.55 : 1); this.yaw -= turn * dt; l += turn * v * dt * .55; l *= Math.exp(-grip * dt); // the tail slides a little, then catches
      F.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); R.set(-F.z, 0, F.x); this.vel.x = F.x * v + R.x * l; this.vel.z = F.z * v + R.z * l;
      this.slip = Math.abs(l); const climb = -(N.x * this.vel.x + N.z * this.vel.z) / Math.max(.3, N.y); if (this.vel.y < -7) { this.squash = Math.min(.22, -this.vel.y * .012); this.cam.shake = Math.min(.5, -this.vel.y * .02); this.audio?.thud(-this.vel.y); this.fx.dust(this.pos, 10, rd); } this.vel.y = clamp(climb, -30, 18); this.pos.y = gy; this.air = 0;
      if (this.slip > 2.2 && Math.random() < .5) this.fx.tyre(this, rd); else if (!rd && Math.abs(v) > 7 && Math.random() < .5) this.fx.tyre(this, false);
    } else { this.vel.y -= 13 * dt; this.air += dt; this.slip = 0; this.yaw -= this.steer * dt * .7; this.up.lerp(_c.set(0, 1, 0), dt * .8).normalize(); }
    this.spin += v * dt / .335; this.vf = v; this.pos.addScaledVector(this.vel, dt); this.tunnelWalls();
    if (this.pos.y < gy - .02 && this.vel.y < 14) this.pos.y = Math.max(this.pos.y, Math.min(gy, this.pos.y + 3));
  }
  // ---- walking -------------------------------------------------------------
  mech(dt, k) {
    const s = this.w.surface(this.pos.x, this.pos.z, this.pos.y + .6, this.surf), roof = this.walls(1.5, 6, 0), gy = Math.max(s.y, roof), on = this.pos.y <= gy + .12 && this.vel.y < 3; this.grounded = on;
    const mag = Math.min(1, Math.hypot(k.x, k.y)), top = k.boost ? 34 : 14, dir = this.cam.yaw - Math.atan2(k.x, k.y); let tx = 0, tz = 0; const arm = this.aim.on, off = wrap(this.cam.yaw - this.yaw); if (mag <= .05 && arm && Math.abs(off) > .55) this.yaw += clamp(off, -1, 1) * (1 - Math.exp(-6 * dt)); // turn to face the target
    if (mag > .05) { const face = arm && Math.abs(wrap(dir - this.cam.yaw)) > 1.75 ? dir + Math.PI : dir; this.yaw += clamp(wrap(face - this.yaw), -1, 1) * (1 - Math.exp(-8 * dt)); tx = -Math.sin(dir) * top * mag; tz = -Math.cos(dir) * top * mag; }
    const acc = on ? 5.5 : this.vel.length() > 45 ? .5 : 2.2; this.vel.x = damp(this.vel.x, tx, acc, dt); this.vel.z = damp(this.vel.z, tz, acc, dt);
    this.jetting = !!k.up; if (k.up) { this.vel.y += (on ? 300 : 30) * dt; this.vel.y = Math.min(this.vel.y, 24); this.squash = Math.min(this.squash, .05); }
    if (on && !k.up) { if (this.vel.y < -6) { this.squash = Math.min(.9, -this.vel.y * .035); this.cam.shake = Math.min(.8, -this.vel.y * .025); this.fx.dust(this.pos, 26, false); this.audio?.thud(-this.vel.y * 1.6); } this.vel.y = 0; this.pos.y = damp(this.pos.y, gy, 16, dt); if (this.pos.y < gy) this.pos.y = Math.max(this.pos.y, gy - .5); this.air = 0; } else { this.vel.y -= (this.vel.y < 0 && k.up ? 8 : 15) * dt; this.air += dt; this.vel.y = Math.max(this.vel.y, -75); }
    this.pos.addScaledVector(this.vel, dt); if (this.pos.y < gy) { this.pos.y = Math.max(this.pos.y, gy - 1.2); } this.tunnelWalls(); this.up.set(0, 1, 0); this.vf = Math.hypot(this.vel.x, this.vel.z);
  }
  // ---- flying --------------------------------------------------------------
  jet(dt, k) {
    const s = this.w.surface(this.pos.x, this.pos.z, this.pos.y + 1, this.surf), roof = this.walls(4, 2, .6), gy = Math.max(s.y, roof), agl = this.pos.y - gy;
    this.throttle = clamp(this.throttle + k.y * dt * (k.y < 0 ? .75 : .5), 0, 1); const top = k.boost ? 520 : 265, want = this.throttle * (k.boost ? Math.max(top * .9, 0) : top), sp0 = this.vel.length(); let sp = damp(sp0, want, k.boost ? .55 : want < sp0 ? .8 : .7, dt);
    this.hover = damp(this.hover, clamp((95 - sp) / 45, 0, 1), 3, dt); const h = this.hover, vert = clamp((k.up ? 1 : 0) - (k.down ? 1 : 0) + k.p, -1, 1);
    const bank = -k.x * lerp(1.18, .38, h); this.roll = damp(this.roll, bank, 2.6, dt); this.yaw += Math.sin(this.roll) * lerp(clamp(150 / Math.max(sp, 90), .28, 1.1), 1.7, h) * dt;
    const pt = lerp(vert * .95, 0, h) + (h > .5 ? .04 + this.throttle * -.05 : 0); this.pitch = damp(this.pitch, pt, vert ? 1.7 : 1.1, dt);
    const F = this.forward(_a), tvy = lerp(F.y * sp, vert * 26, h); this.vel.x = damp(this.vel.x, F.x * sp, lerp(5, 1.6, h), dt); this.vel.z = damp(this.vel.z, F.z * sp, lerp(5, 1.6, h), dt); this.vel.y = damp(this.vel.y, tvy, lerp(5, 2, h), dt);
    this.pos.addScaledVector(this.vel, dt); this.grounded = false; this.air = agl > .4 ? this.air + dt : 0;
    if (this.pos.y < gy + .02) { if (sp > 80 && this.vel.y < -14) { this.cam.shake = 1; this.fx.dust(this.pos, 40, false); this.audio?.thud(30); this.vel.y = 8; this.vel.x *= .6; this.vel.z *= .6; this.pos.y = gy + 1.2; this.transform('mech'); return; } this.pos.y = gy + .02; if (this.vel.y < 0) this.vel.y = 0; this.pitch = Math.max(this.pitch, 0); this.roll = damp(this.roll, 0, 8, dt); this.grounded = true; if (this.throttle < .02) { this.vel.x *= Math.exp(-2 * dt); this.vel.z *= Math.exp(-2 * dt); } }
    if (this.pos.y > 14000) this.vel.y = Math.min(this.vel.y, 0); this.up.set(0, 1, 0); this.vf = sp; this.agl = agl; this.tunnelWalls(); if (agl < 26 && h > .4 && Math.random() < .5) this.fx.wash(this.pos, gy);
  }

  // ---- posing --------------------------------------------------------------
  animate(dt, k) {
    const o = this.w.origin, car = this.f.car, m = this.f.mech, j = this.f.jet, P = this.pos; this.squash = damp(this.squash, 0, 7, dt);
    // car
    const r = car.root; r.position.set(P.x - o.x, P.y - o.y, P.z - o.z); _q.setFromUnitVectors(_a.set(0, 1, 0), this.up); r.quaternion.setFromAxisAngle(_a.set(0, 1, 0), this.yaw).premultiply(_q); this.lean = damp(this.lean || 0, clamp(this.steer * (this.vf || 0) * .0022, -.07, .07), 7, dt); this.dive = damp(this.dive || 0, this.form === 'car' && this.grounded ? (k.y > 0 ? .022 * (1 - clamp(this.vf / 60, 0, 1)) : k.y < 0 && this.vf > 3 ? -.03 : 0) : clamp(-this.vel.y * .008, -.3, .12) * (this.form === 'car' ? -1 : 0), 6, dt);
    r.quaternion.multiply(_q.setFromEuler(_e.set(this.dive, 0, this.lean))); r.position.y -= this.squash * .4;
    for (const w of car.wheels) w.rotation.set(-this.spin, w.userData.front ? -this.steer * .5 / (1 + Math.abs(this.vf || 0) * .03) : 0, 0, 'YXZ');
    // jet
    const b = j.root; b.position.set(P.x - o.x, P.y - o.y, P.z - o.z); b.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ'); const hv = this.hover; j.joints.gear.scale.setScalar(clamp((hv - .55) * 3, .001, 1)); j.joints.gear.visible = hv > .56; j.joints.sL.rotation.x = -this.roll * .25 - this.pitch * .3; j.joints.sR.rotation.x = this.roll * .25 - this.pitch * .3; if (this.form === 'jet' && hv > .5) b.position.y += Math.sin(performance.now() * .0017) * .12 * hv * (this.air > 0 ? 1 : 0);
    // mech
    const v = Math.hypot(this.vel.x, this.vel.z), J = m.joints, run = clamp((v - 9) / 18, 0, 1), go = clamp(v / 5, 0, 1), air = this.form === 'mech' && this.air > .1 ? 1 : 0; this.pose = damp(this.pose || 0, air, 8, dt); const a = this.pose, pg = this.phase, back = this.aim.on && this.vel.x * -Math.sin(this.yaw) + this.vel.z * -Math.cos(this.yaw) < -1 ? -1 : 1; this.phase += v * dt / lerp(.95, 2.1, run) * back; const ph = this.phase, S = Math.sin(ph), C = Math.cos(ph);
    if (this.form === 'mech' && !air && go > .4 && Math.floor(pg / Math.PI) !== Math.floor(ph / Math.PI)) { this.cam.shake = Math.max(this.cam.shake, .06 + run * .12); this.fx.dust(P, 4, false); this.audio?.step(run); }
    m.root.position.set(P.x - o.x, P.y - o.y, P.z - o.z); const fw = (this.vel.x * -Math.sin(this.yaw) + this.vel.z * -Math.cos(this.yaw)); m.root.rotation.set(0, this.yaw, 0); const br = Math.sin(performance.now() * .0016) * (1 - go);
    const crouch = this.squash * .9 + go * run * .10; J.hip.position.y = 3.35 - crouch * 1.1 - Math.abs(C) * go * lerp(.10, .22, run) + br * .02 + a * .1; J.hip.rotation.set(-go * run * .20 - a * clamp(fw * .018, -.3, .65), S * go * .10, S * go * .03);
    const ak = this.ak = damp(this.ak, this.form === 'mech' ? this.aim.on : 0, 9, dt), twist = clamp(wrap(this.cam.yaw - this.yaw), -1.7, 1.7) * ak; J.torso.rotation.set((-go * lerp(.05, .16, run) - this.squash * .3) * (1 - ak * .7) + br * .012, -S * go * lerp(.10, .22, run) * (1 - ak * .8) + twist - J.hip.rotation.y * ak, 0); J.head.rotation.set(go * run * .22 + a * clamp(fw * .012, -.2, .45) + this.squash * .3, S * go * .08 * (1 - ak) + clamp(wrap(this.cam.yaw - this.yaw), -.9, .9) * (1 - run) * .6 * (1 - ak), 0);
    for (const [n, s] of [['L', 1], ['R', -1]]) { const w = S * s, c = C * s, amp = lerp(.5, .95, run) * go, lift = Math.max(0, c); J['thigh' + n].rotation.set(lerp(w * amp + crouch * .75 + go * run * .25, .35 - s * .18, a), 0, -s * -.05); J['shin' + n].rotation.x = lerp(-(lift * lerp(.7, 1.45, run) * go + crouch * 1.5 + go * .12), -.75 + s * .2, a); J['foot' + n].rotation.x = lerp(-w * amp * .35 + crouch * .75 + lift * go * .25, -.4, a);
      J['arm' + n].rotation.set(lerp(-w * lerp(.45, .85, run) * go + br * .03, -.25, a), 0, s * -(.10 + a * .35 + br * .015)); J['fore' + n].rotation.x = lerp(.18 + go * lerp(.25, 1.15, run), .5, a); J['hand' + n].rotation.x = .1; if (ak > .01) { const w = this.aim.w, at = this.aim.at, up = clamp(Math.atan2(at.y - P.y - 5.2, Math.max(3, Math.hypot(at.x - P.x, at.z - P.z))), -1.1, 1.25) - J.torso.rotation.x - J.hip.rotation.x, both = w === 'gun', point = both || w === 'bomb' && n === 'R', k = ak * (point ? 1 : .8), ar = J['arm' + n].rotation, fr = J['fore' + n].rotation; if (point) { ar.set(lerp(ar.x, Math.PI / 2 + up - .10, k), 0, lerp(ar.z, s * .05, k)); fr.x = lerp(fr.x, .10, k); } else { ar.set(lerp(ar.x, .42, k), 0, lerp(ar.z, s * -.30, k)); fr.x = lerp(fr.x, 1.25, k); } }
      const wg = J['wing' + n]; wg.rotation.set(0, s * (.18 + a * .15), s * -(-.10 - a * .55 - run * .12)); }
    // the chosen weapon folds out of the body, the others fold away
    const fk = this.tf >= 1 ? 1 : 0; for (const F of [m, j]) { const mine = F === m === (this.form === 'mech') && (F === m || this.form === 'jet'); for (const w in F.gear) for (const g of F.gear[w]) { const want = mine && fk && this.aim.w === w ? 1 : 0, q = g.scale.x + (want - g.scale.x) * Math.min(1, dt * (want ? 9 : 14)); g.visible = q > .03; g.scale.setScalar(Math.max(.001, q)); if (!g.visible) continue; if (g.name === 'spin') { g.userData.v = damp(g.userData.v || 0, this.aim.spin ? 38 : 0, 5, dt); g.rotation.y += g.userData.v * dt; } else if (g.name === 'pod') g.rotation.x = clamp(Math.asin(clamp(this.aim.dir.y, -1, 1)), -.6, 1) * ak; else if (g.name === 'rack') g.rotation.x = -.5 + .25 * ak; } }
    // which shapes are on screen, plus the flying panels
    for (const f of FORMS) this.f[f].root.visible = f === this.form || (this.tf < 1 && f === this.prev); if (this.tf < 1) this.morph(); else if (this.wasTf) { for (const f of FORMS) this.rest(this.f[f]); this.prev = null; } this.wasTf = this.tf < 1;
    paintU.uBrake.value = this.form === 'car' && (k.y < 0 || k.brake) ? 1.6 : 0; const jt = this.form === 'jet' ? .35 + this.throttle * .5 + this.boost * .8 : this.jetting ? 1 : 0; paintU.uJet.value = damp(paintU.uJet.value, jt, 8, dt);
  }
  rest(F) { for (const p of F.parts) { p.matrixAutoUpdate = true; p.visible = true; p.position.set(0, 0, 0); p.quaternion.identity(); p.scale.setScalar(1); } }
  morph() {
    const A = this.f[this.prev], B = this.f[this.form], { a, b, a2b, b2a } = this.pairs, T = this.tf; for (const F of [A, B]) F.root.updateMatrixWorld(true);
    const go = (F, i, from, to, t, grow) => { const p = F.parts[i], u = p.userData; p.visible = t > .002 && t < .999 || grow && t >= .999; if (!p.visible) return; _m.copy(p.parent.matrixWorld).premultiply(_n.copy(F.root.matrixWorld).invert()); const home = _a.copy(u.c).applyMatrix4(_m), e = grow ? back(clamp(t, 0, 1)) : smooth(t), arc = Math.sin(t * Math.PI);
      const tx = lerp(from.x, to.x, e) + u.r[0] * arc * 1.1, ty = lerp(from.y, to.y, e) + arc * .55 + u.r[1] * arc * .5, tz = lerp(from.z, to.z, e) + u.r[2] * arc * 1.1, sc = grow ? lerp(.18, 1, smooth(clamp(t * 1.25, 0, 1))) : lerp(1, .12, smooth(clamp((t - .3) / .7, 0, 1))), k = grow ? 1 - t : t;
      const M = new THREE.Matrix4().makeTranslation(tx, ty, tz).multiply(_n.makeRotationFromEuler(_e.set(u.r[0] * k * 7, u.r[1] * k * 9, u.r[2] * k * 7))).multiply(_n.makeScale(sc, sc, sc)).multiply(_n.makeTranslation(-home.x, -home.y, -home.z)).multiply(_m); p.matrixAutoUpdate = false; p.matrix.copy(_n.copy(_m).invert().multiply(M)); p.matrixWorldNeedsUpdate = true; };
    A.parts.forEach((p, i) => { const s = clamp((a[i].y / A.size[1]) * .25 + p.userData.r[0] * .12 + .05, 0, .35); go(A, i, a[i], b[a2b[i]], clamp((T - s) / .5, 0, 1), false); });
    B.parts.forEach((p, i) => { const s = clamp((b[i].y / B.size[1]) * .28 + p.userData.r[1] * .12 + .16, .1, .48); go(B, i, a[b2a[i]], b[i], clamp((T - s) / .5, 0, 1), true); });
  }

  // ---- camera --------------------------------------------------------------
  camera(dt, k) {
    const c = this.cam, f = this.form, sp = this.speed; c.idle += dt; const zk = this.zk = damp(this.zk, this.aim.zoom, 10, dt), slow = 1 - .55 * zk; if (k.mx || k.my) { c.idle = 0; c.yaw -= k.mx * .0024 * slow; c.pitch = clamp(c.pitch - k.my * .0021 * slow, -1.25, f === 'mech' ? 1.05 : .75); }
    c.dist = clamp(c.dist * (1 + k.wheel * .0009), .55, 2.6); const hi = c.mode === 1;
    const vyaw = f === 'jet' ? this.yaw : sp > 4 && f === 'car' ? Math.atan2(-this.vel.x, -this.vel.z) * (this.vf < -1 ? 0 : 1) + (this.vf < -1 ? this.yaw : 0) : this.yaw;
    if (f !== 'mech' && c.idle > (f === 'jet' ? .5 : 1.1) && (sp > 2 || f === 'jet')) { c.yaw += wrap(vyaw - c.yaw) * (1 - Math.exp(-(f === 'jet' ? 3.2 : 2.8) * dt)); const dr = f === 'jet' && this.aim.w === 'bomb' ? this.aim.drop : null, up = Math.atan(AIM[f] * Math.tan(this.e.cam.fov * Math.PI / 360)); c.pitch = damp(c.pitch, dr ? clamp(Math.atan2(dr.y - c.pos.y, Math.hypot(dr.x - c.pos.x, dr.z - c.pos.z)) - up, -1.2, .1) : f === 'jet' ? this.pitch * .85 - .07 - up : -.10 + clamp(Math.asin(clamp(this.vel.y / Math.max(sp, 6), -1, 1)), -.3, .3) * .7, 1.8, dt); }
    const D = { car: 7.6, mech: 15.5, jet: 19 }[f] * c.dist * (1 + clamp(sp / 400, 0, .35)) * (f === 'mech' ? 1 - .42 * zk : 1), H = { car: 1.55, mech: 5.5, jet: .9 }[f]; c.low = damp(c.low || 0, f === 'jet' ? .2 / Math.min(1, c.dist) ** .7 + .16 * zk : 0, 3.2, dt); c.d = damp(c.d || D, D, 3.2, dt); c.h = damp(c.h || H, H, 3.2, dt);
    const L = _a.set(this.pos.x, this.pos.y + c.h, this.pos.z); let yaw = c.yaw, pt = c.pitch, d = c.d;
    let side = f === 'mech' && !hi ? 2.9 - .5 * zk : 0; if (side) for (let i = 0; i < 3; i++) { let bad = false; this.w.buildingAt(L.x + Math.cos(yaw) * side, L.z - Math.sin(yaw) * side, .8, (n, t, nx, nz, d, y1) => { if (L.y < y1 + .5 && L.y > t.bld.base[n]) bad = true; }); if (!bad) break; side = i > 1 ? 0 : side * .55; }
    c.side = damp(c.side || 0, side, side < (c.side || 0) ? 12 : 4, dt); L.x += Math.cos(yaw) * c.side; L.z -= Math.sin(yaw) * c.side; // the mech stands left of the middle so the cross stays clear
    if (hi) { pt = -.72; d *= 3.1; } const tun = this.surf.road && this.surf.road.flags & TUNNEL && this.pos.y < this.surf.terrain - 3; if (tun) { pt = clamp(pt, -.14, .1); d = Math.min(d, 9); }
    if (f === 'mech' && !tun && !hi && pt > .04) d = Math.min(d, Math.max(4.2, (L.y - this.w.heightAt(this.pos.x, this.pos.z) - 1.3) / Math.sin(pt))); // looking up brings the camera in instead of into the ground
    if (c.low > .004) { const u = c.low * d * Math.tan(this.e.cam.fov * Math.PI / 360), s = Math.sin(pt) * u; L.x += Math.sin(yaw) * s; L.y += Math.cos(pt) * u; L.z += Math.cos(yaw) * s; } // the jet flies low in the picture, with the target well clear above it
    const dir = _b.set(-Math.sin(yaw) * Math.cos(pt), Math.sin(pt), -Math.cos(yaw) * Math.cos(pt)), T = _c.copy(L).addScaledVector(dir, -d); T.y += f === 'car' ? .55 : .6;
    if (!tun && f !== 'jet') { let u = 1; for (let i = 1; i <= 10 && u === 1; i++) { const q = i / 10, x = lerp(L.x, T.x, q), y = lerp(L.y, T.y, q), z = lerp(L.z, T.z, q); this.w.buildingAt(x, z, .7, (n, t, nx, nz, d, y1) => { if (y < y1 + .6 && y > t.bld.base[n]) u = Math.min(u, q - .1); }); } c.sq = u < (c.sq ?? 1) ? u : damp(c.sq ?? 1, u, 3, dt); if (c.sq < .999) { const q = Math.max(.22, c.sq); T.set(lerp(L.x, T.x, q), lerp(L.y, T.y, q) + (1 - q) * 1.2, lerp(L.z, T.z, q)); } }
    if (!tun) { const s = this.w.surface(T.x, T.z, Math.max(T.y, this.pos.y) + 1, _s), g = Math.max(_s.terrain, s.y) + (f === 'car' ? .8 : 1.2); if (T.y < g) T.y = g; for (let i = 1; i < 4; i++) { const u = i / 4, x = lerp(L.x, T.x, u), z = lerp(L.z, T.z, u), y = lerp(L.y, T.y, u), h = this.w.heightAt(x, z) + .5; if (y < h) T.y += (h - y) / u; } } else { const q = this.w.roadAt(T.x, T.z, this.pos.y + 3, 4); if (q) T.y = clamp(T.y, q.y + .8, q.y + 4.8); }
    if (c.first) { c.pos.copy(T); c.look.copy(L); c.first = false; } c.pos.x = T.x; c.pos.z = T.z; c.pos.y = Math.abs(T.y - c.pos.y) > 60 ? T.y : damp(c.pos.y, T.y, 14 + 900 * c.low, dt); c.look.set(L.x, damp(c.look.y, L.y, 18 + 900 * c.low, dt), L.z); if (Math.abs(c.look.y - L.y) > 3) c.look.y = L.y + Math.sign(c.look.y - L.y) * 3;
    c.shake = damp(c.shake, 0, 5.5, dt); const t = performance.now() * .001, sh = c.shake * .35 + this.boost * (f === 'mech' ? .01 : .035) * clamp(sp / 80, 0, 1); const E = this.e; E.abs.copy(c.pos).add(_b.set(Math.sin(t * 47) * sh, Math.cos(t * 53) * sh, Math.sin(t * 41) * sh));
    const cam = E.cam; cam.position.copy(E.abs); cam.up.set(0, 1, 0); const lk = _c.copy(c.look); if (f === 'mech' && !hi && !tun) lk.set(E.abs.x - Math.sin(yaw) * Math.cos(pt), E.abs.y + Math.sin(pt), E.abs.z - Math.cos(yaw) * Math.cos(pt)); else lk.y += f === 'car' ? .25 : .5; _m.lookAt(E.abs, lk, cam.up); cam.quaternion.setFromRotationMatrix(_m); if (f === 'jet') cam.rotateZ(this.roll * .22 * (1 - this.hover)); else if (f === 'car') cam.rotateZ(-(this.lean || 0) * .35);
    const fov = { car: 52, mech: 50, jet: 54 }[f] + clamp(sp / { car: 90, mech: 40, jet: 500 }[f], 0, 1) * 12 + this.boost * 7; c.fov = damp(c.fov, hi ? 36 : fov * (1 - (f === 'jet' ? .5 : .36) * zk), 3 + 7 * (this.aim.zoom || zk > .05 ? 1 : 0), dt); if (Math.abs(cam.fov - c.fov) > .02) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
    this.inTunnel = tun;
  }
  lights(night, sunK) { const F = this.forward(_a), o = this.w.origin, f = this.form, h = { car: .7, mech: 4.4, jet: 1.4 }[f], on = Math.max(night, this.inTunnel ? .8 : 0); this.spot.intensity = on * (f === 'jet' ? 50 : 34); this.spot.position.set(this.pos.x - o.x + F.x * 1.9, this.pos.y - o.y + h, this.pos.z - o.z + F.z * 1.9); this.spot.target.position.copy(this.spot.position).addScaledVector(F, 30); this.spot.target.position.y -= 3.2; this.spot.target.updateMatrixWorld(); paintU.uHead.value = on; paintU.uSunK.value = damp(paintU.uSunK.value, this.inTunnel ? 0 : sunK, 6, this.dt || .016); }
}
const _s = {};
function _norm(v, s) { return new V3(v.x / s[0], v.y / s[1], v.z / s[2]); }
