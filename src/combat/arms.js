import * as THREE from 'three';
import { U } from '../world/materials.js';
import { C } from '../world/format.js';
import { K, overMat } from '../player/fx.js';
import { AIM } from '../player/player.js';
import { Targets } from './targets.js';
import { Wrecks } from './wreck.js';
import { rockets } from './gear.js';
// Weapons of the mech and the F-35: aiming, firing, everything in flight and what a hit does.
const V3 = THREE.Vector3, R = Math.random, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), A = new V3(), B = new V3(), D = new V3(), P = new V3(), F = new V3(), H = {}, H2 = {}, H3 = {}, D2 = new V3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new V3(1, 1, 1), FW = new V3(0, 0, -1), ZERO = new V3();
export const WEAPONS = ['gun', 'rocket', 'missile', 'bomb', 'laser'], LABEL = { gun: 'Guns', rocket: 'Rockets', missile: 'Missiles', bomb: 'Bombs', laser: 'Laser' };
// every: seconds between shots, mag: shots before a reload, load: reload time, dmg: damage, r: blast radius in metres, v: speed
const SPEC = {
  mech: { gun: { every: .065, dmg: 8, reach: 900, spread: .0045 }, rocket: { every: .13, mag: 8, load: .9, dmg: 150, r: 8, v: 190 }, missile: { every: .4, mag: 1, load: 1.5, salvo: 6, dmg: 170, r: 9, v: 130, reach: 800 }, bomb: { every: .3, mag: 2, load: 1, dmg: 620, r: 20 }, laser: { dps: 520, reach: 1200 } },
  jet: { gun: { every: .042, dmg: 18, reach: 2600, spread: .0035 }, rocket: { every: .09, mag: 14, load: 1.1, dmg: 170, r: 9, v: 460 }, missile: { every: .4, mag: 1, load: .9, salvo: 2, dmg: 520, r: 14, v: 330, reach: 2200 }, bomb: { every: .26, mag: 6, load: 1.9, dmg: 2600, r: 38 }, laser: { dps: 1100, reach: 3400 } },
};

export class Arms {
  constructor(engine, fx, life, props, sound, player, hud) {
    this.e = engine; this.w = engine.world; this.fx = fx; this.life = life; this.props = props; this.sound = sound; this.pl = player; player.arms = this; this.hud = hud; this.T = new Targets(this.w, life, props); this.wreck = new Wrecks(engine, fx, life, this.T, sound); this.wreck.masts(props);
    const N = this.wreck.ruins; N.done = (t, b, r) => { this.count.bld++; this.life.scare(r.x, r.z, 60 + r.H); }; N.fell = (r) => { this.signs(r); this.life.scare(r.x, r.z, 60 + r.H); }; N.shake = (p, k, reach) => { const d = this.pl.pos.distanceTo(p); if (d < reach * 4) this.kick(k * reach / (d + reach)); };
    N.under = (p, r, k) => { for (const c of [...this.life.cars]) if (c.X !== undefined && Math.hypot(c.X - p.x, c.Z - p.z) < r && c.Y < p.y + 4) this.carHit(c, 30 + 90 * k, p, 7); for (const L of [this.life.people, this.life.skiers]) for (const c of [...L]) if (c.X !== undefined && Math.hypot(c.X - p.x, c.Z - p.z) < r && c.Y < p.y + 4) this.man(c, p, 6, L === this.life.skiers); };
    this.pick = { mech: 'gun', jet: 'rocket' }; this.cd = {}; this.shots = {}; this.air = []; this.later = []; this.locks = []; this.lockT = 0; this.side = 1; this.dir = new V3(0, 0, -1); this.way = new V3(); this.old = new V3(); this.clock = 0; this.hot = 0; this.aim = {}; this.count = { bld: 0, car: 0, man: 0 };
    this.mesh = rockets(props.mat, engine.scene); const X = engine.post.fxU;
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), overMat({ uA: { value: new V3() }, uB: { value: new V3() }, uC: { value: new THREE.Color() }, uK: { value: 0 } }, X, 'uniform vec3 uA,uB; varying vec2 vQ; varying float vL; void main(){ vec3 a=(viewMatrix*vec4(uA,1.)).xyz,b=(viewMatrix*vec4(uB,1.)).xyz; if(b.z>-.7&&a.z<-.7){ b=mix(a,b,(-.7-a.z)/(b.z-a.z)); } else if(a.z>-.7&&b.z<-.7){ a=mix(b,a,(-.7-b.z)/(a.z-b.z)); } vec3 d=normalize(b-a); vec3 c=mix(a,b,position.y+.5); vec3 s=cross(d,normalize(c)); float l=length(s); s=l>.001?s/l:vec3(1.,0.,0.); float w=max(.62,-c.z*.006); c+=s*position.x*w; vQ=vec2(position.x,position.y+.5); vL=distance(a,b); vZ=-c.z; gl_Position=projectionMatrix*vec4(c,1.); }',
      'varying vec2 vQ; varying float vL; uniform vec3 uC; uniform float uK,uTime; void main(){ if(gap()<-.4) discard; float x=abs(vQ.x), n=.85+.15*sin(vQ.y*vL*1.7-uTime*70.); vec3 c=vec3(1.,.98,.95)*4.*smoothstep(.20,.05,x)+uC*(3.2*smoothstep(.42,.08,x)+.55*pow(1.-min(x,1.),2.5))*n; gl_FragColor=vec4(c*uK,0.); }')); this.beam.frustumCulled = false; this.beam.visible = false; this.beam.renderOrder = 22; engine.over.add(this.beam);
    const c = engine.post.comp.uniforms; this.sight = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), overMat({ uInvV: c.uInvV, uR: { value: 10 }, uO: { value: new V3() }, uK: { value: 1 } }, X, 'uniform vec3 uO; uniform float uR; varying vec3 vP; flat varying vec3 vO; void main(){ vO=uO-cameraPosition; vec4 q=viewMatrix*vec4(uO+position*vec3(uR*1.15,uR*.8+30.,uR*1.15),1.); vP=q.xyz; vZ=-q.z; gl_Position=projectionMatrix*q; }',
      'varying vec3 vP; flat varying vec3 vO; uniform mat4 uInvV; uniform float uR,uK,uTime; void main(){ float z=gap()+vZ; if(z>1e6) discard; vec3 w=(uInvV*vec4(vP/vZ*z,0.)).xyz-vO; float r=length(w.xz), a=atan(w.z,w.x), e=max(uR*.02,z*.0022); float k=smoothstep(e,e*.35,abs(r-uR))*step(.35,fract(a*2.5465+uTime*.25))+smoothstep(e,e*.3,abs(r-uR*.34))+smoothstep(e*.8,e*.2,min(abs(w.x),abs(w.z)))*step(uR*.34,r)*step(r,uR*.62)+.10*step(r,uR); gl_FragColor=vec4(vec3(2.4,.75,.2)*k*uK,k*uK*.35); }')); this.sight.material.side = THREE.BackSide; this.sight.frustumCulled = false; this.sight.visible = false; this.sight.renderOrder = 23; engine.over.add(this.sight);
  }
  get form() { return this.pl.form === 'car' ? null : this.pl.form; }
  get now() { return this.pick[this.pl.form] || null; }
  choose(k) { if (!this.form) return; this.pick[this.form] = typeof k === 'number' ? WEAPONS[(WEAPONS.indexOf(this.now) + k + 5) % 5] : k; this.locks = []; this.sound.click(); this.hud.show(this.form, this.now, true); this.changed?.(); }
  world(v) { return v.add(this.w.origin); }
  muzzle(i = this.side) { // where the shot leaves the machine, in map coordinates
    const p = this.pl, w = this.now, f = p.f[p.form]; if (p.form === 'jet') { const b = f.joints.b; b.updateWorldMatrix(true, false); const l = { gun: [-1.05, .55, -3.2], rocket: [i * 2.6, -.42, -1.1], missile: [i * 3.25, -.30, -.6], bomb: [i * .5, -1, .4], laser: [0, -.55, -5.1] }[w]; return this.world(A.set(...l).applyMatrix4(b.matrixWorld)); }
    const j = f.joints, s = i > 0 ? 'R' : 'L'; if (w === 'gun') { j['fore' + s].updateWorldMatrix(true, false); return this.world(A.set(i * .32, -1.75, -.1).applyMatrix4(j['fore' + s].matrixWorld)); } if (w === 'laser') { j.head.updateWorldMatrix(true, false); return this.world(A.set(0, .46, -.42).applyMatrix4(j.head.matrixWorld)); } if (w === 'bomb') { j.foreR.updateWorldMatrix(true, false); return this.world(A.set(0, -1.9, 0).applyMatrix4(j.foreR.matrixWorld)); } j.torso.updateWorldMatrix(true, false); return this.world((w === 'rocket' ? A.set(i * 1.38, 2.42, -.9) : A.set(i * .78, 2.75, .75)).applyMatrix4(j.torso.matrixWorld));
  }

  // ---- once a frame ----
  update(dt, input, on) {
    this.clock += dt; const p = this.pl, form = this.form, live = on && form && p.tf >= 1, w = this.now, S = live && SPEC[form][w]; this.hot = Math.max(0, this.hot - dt);
    if (on && p.form === 'car' && !p.airborne && p.speed > .5) this.ram(); for (const k in this.cd) this.cd[k] -= dt; this.runLater(); let beam = false; this.sight.visible = false;
    if (live) {
      const cam = this.e.cam, o = this.e.abs; this.dir.set(0, AIM[form] * Math.tan(cam.fov * Math.PI / 360), -1).normalize().applyQuaternion(cam.quaternion); const skip = p.form === 'mech' ? Math.max(3, F.copy(p.pos).sub(o).dot(this.dir)) : 24; this.T.ray(P.copy(o).addScaledVector(this.dir, skip), this.dir, (S.reach || (form === 'jet' ? 3200 : 1200)), { trees: w === 'gun' || w === 'laser' ? 260 : 0 }, H); H.d += skip; this.assist(S, H, o, skip); p.aim.dir.copy(this.dir); p.aim.at.set(H.x, H.y, H.z);
      const fire = input.fire, press = fire && !this.held; this.held = fire; if (fire) this.hot = 5; if (w === 'missile') this.seek(dt, S, H, o); else this.locks.length = 0;
      if (w === 'bomb') this.predict(form, S, H, fire); if (w === 'laser') { if (fire) { beam = true; this.laser(dt, S, H, o, skip); } } else if (fire) this.trigger(form, w, S, H, press);
      if (w === 'gun') p.aim.spin = fire;
    } else { this.held = false; this.locks.length = 0; }
    p.aim.on = this.hot > 0 || live && input.aim ? 1 : 0; p.aim.zoom = live && input.aim ? 1 : 0; p.aim.w = w; p.aim.beam = beam; this.beam.visible = beam || this.fade > .02; this.fade = beam ? 1 : (this.fade || 0) * Math.exp(-16 * dt); this.beam.material.uniforms.uK.value = beam ? .85 + R() * .15 : this.fade; this.sound.beam(beam); if (!beam) this.old.set(0, 0, 0);
    this.fly(dt); this.wreck.update(dt); this.sinking(dt); this.hud.update(dt, this, live, H, input);
  }
  assist(S, h, o, skip) { // a little pull towards aliens, cars and people close to the cross
    if (h.k === 'car' || h.k === 'man' || h.k === 'ski' || h.k === 'alien') return; const lim = this.steady ? .035 : .014; let best = null, bs = 1; const test = (c, k, y, r) => { if (c.X === undefined || c.dead) return; const x = c.X - o.x, yy = c.Y + y - o.y, z = c.Z - o.z, t = x * this.dir.x + yy * this.dir.y + z * this.dir.z; if (t < skip || t > h.d + 4 || t > (S.reach || 900)) return; const m = Math.sqrt(Math.max(0, x * x + yy * yy + z * z - t * t)), q = Math.max(0, m - r) / (t * lim + .3); if (q < bs) { bs = q; best = [c, k, t, y]; } };
    for (const c of this.inv.crawl) test(c, 'alien', 0, 1); for (const c of this.inv.disc) test(c, 'alien', 0, 6); if (!best) for (const c of this.life.cars) test(c, 'car', .8, 1.2); if (!best) for (const c of this.life.people) test(c, 'man', 1, .5); if (!best) for (const c of this.life.skiers) test(c, 'ski', 1, .5); if (best) { const [c, k, t, y] = best; h.o = c; h.k = k; h.d = t; h.x = c.X; h.y = c.Y + y; h.z = c.Z; }
  }

  // ---- pulling the trigger ----
  trigger(form, w, S, h, press) {
    const k = form + w; if (this.cd[k] > 0) return; const n = (this.shots[k] || 0); if (w === 'missile' && !press && !this.hold) return; this.side = -this.side; const m = this.muzzle(), vel = this.pl.vel; this.cd[k] = S.every; if (S.mag) { this.shots[k] = n + 1; if (n + 1 >= S.mag) { this.shots[k] = 0; this.cd[k] = S.load; this.full = S.load; } }
    if (w === 'gun') return this.bullet(form, S, m, h);
    if (w === 'rocket') { const at = B.set(h.x, h.y, h.z), d = at.sub(m); if (d.dot(this.dir) < 6) d.copy(this.dir); d.normalize(); d.x += (R() - .5) * .012; d.y += (R() - .5) * .012; d.z += (R() - .5) * .012; this.launch({ k: 'rocket', p: m.clone(), v: d.normalize().clone().multiplyScalar(S.v * .45).addScaledVector(vel, form === 'jet' ? .9 : .2), a: S.v, S, t: 0, l: 7, at: h.k === 'none' ? null : [h.x, h.y, h.z] }); this.sound.launch(.8); this.kick(.10); return; }
    if (w === 'missile') { const L = this.locks.length ? this.locks : [{ x: h.x, y: h.y, z: h.z }]; for (let i = 0; i < S.salvo; i++) { this.at(i * (form === 'jet' ? .13 : .07), () => { this.side = -this.side; const q = this.muzzleOf('missile').clone(), g = L[i % L.length]; const v = form === 'jet' ? this.pl.forward(new V3()).multiplyScalar(this.pl.speed + 40).add(P.set(0, -9, 0)) : new V3((R() - .5) * 6, 25 + R() * 7, (R() - .5) * 6).addScaledVector(this.dir, 13).add(vel); this.launch({ k: 'missile', p: q, v, S, t: 0, l: 9, g, wob: form === 'jet' ? .09 : .42, wait: form === 'jet' ? .22 : .30 + R() * .12, ph: R() * 6.28, spin: (R() < .5 ? -1 : 1) * (4 + R() * 4), off: i < L.length ? 0 : 1.6 + R() * 4, oa: R() * 6.28 }); this.sound.launch(.65); }); } this.kick(.22); return; }
    if (w === 'bomb') { if (form === 'jet') this.launch({ k: 'bomb', p: m.clone(), v: vel.clone().add(P.set(0, -6, 0)), S, t: 0, l: 40, g0: 24, drag: .02 }); else { const v = this.lob(m, B.set(h.x, h.y, h.z)); this.launch({ k: 'orb', p: m.clone(), v: v.clone(), S, t: 0, l: 12, g0: 34, drag: 0 }); this.kick(.22); } this.sound.release(form === 'jet'); }
  }
  muzzleOf(w) { const f = this.pl.form, k = this.pick[f]; this.pick[f] = w; const m = this.muzzle(); this.pick[f] = k; return m; }
  lob(from, to) { const g = 34, max = 120, dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y; let d = Math.hypot(dx, dz) || .1; const th = clamp(.40 + dy / Math.max(20, d) * .7, .12, 1.25); let den = d * Math.tan(th) - dy, v = den > 0 ? Math.sqrt(g * d * d / (2 * Math.cos(th) ** 2 * den)) : max; v = Math.min(max, v); return D.set(dx / d * Math.cos(th) * v, Math.sin(th) * v, dz / d * Math.cos(th) * v); }
  kick(k) { const c = this.pl.cam; c.shake = Math.max(c.shake, k); }
  at(s, f) { this.later.push([this.clock + s, f]); }
  runLater() { let n = 0; for (let i = 0; i < this.later.length; i++) { const l = this.later[i]; if (l[0] > this.clock || n > 14) continue; l[0] = -1; n++; l[1](); } this.later = this.later.filter((l) => l[0] >= 0); }

  bullet(form, S, m, h) {
    const d = P.set(h.x, h.y, h.z).sub(this.e.abs), n = d.length(), s = S.spread * n; let x = h.x, y = h.y, z = h.z, hit = h; if (h.k === 'none' || h.k === 'ground' || h.k === 'bld') { d.x += (R() - .5) * s; d.y += (R() - .5) * s; d.z += (R() - .5) * s; d.normalize(); const sk = Math.max(0, n - 40); this.T.ray(F.copy(this.e.abs).addScaledVector(d, sk), d, S.reach + 60 - sk, { trees: 90 }, H2); hit = H2; x = hit.x; y = hit.y; z = hit.z; }
    const v = B.set(x, y, z).sub(m), L = v.length(), sp = 1300; this.fx.emit(m, v.multiplyScalar(sp / L), { l: Math.min(.9, Math.max(.03, L / sp)), s0: form === 'jet' ? .5 : .26, s1: .2, c: form === 'jet' ? [4.2, 1.7, .5] : [4.2, 2.6, .9], a: 1, k: K.streak, len: Math.min(form === 'jet' ? 46 : 24, L * .6), drag: 0 }); this.fx.emit(m, ZERO, { l: .05, s0: .9 + R() * .7, s1: .5, c: [4, 2.6, 1], a: 1, k: K.glow, drag: 0 });
    this.sound.shot(form === 'jet'); const c = this.pl.cam; c.shake = Math.max(c.shake, .045); this.buzz = .08; if (R() < .5) this.wreck.flash(m, .4); const hk = { ...hit }; this.at(L / sp, () => this.strike(hk, S.dmg, x, y, z));
  }
  strike(h, dmg, x, y, z) { // one bullet lands
    const q = P.set(x, y, z), fx = this.fx; if (h.k === 'none') return; if (h.k === 'alien') { for (let i = 0; i < 4; i++) fx.emit(q, A.set((R() - .5) * 15 - this.dir.x * 6, R() * 9, (R() - .5) * 15 - this.dir.z * 6), { l: .25 + R() * .3, s0: .20, s1: .03, c: i % 2 ? [.9, 3.2, .4] : [3.4, 2.2, .8], a: 1, k: K.glow, g: 14, drag: 1 }); } else if (h.k === 'ground') { const water = this.w.coverAt(x, z) === C.water, c = water ? [.8, .9, .93] : this.wreck.soil(x, z); for (let i = 0; i < 2; i++) fx.emit(q, A.set((R() - .5) * 3, 3 + R() * (water ? 9 : 5), (R() - .5) * 3), { l: .35 + R() * .4, s0: .4, s1: 1.6, c, a: .7, k: K.puff, drag: 3 }); }
    else { for (let i = 0; i < 3; i++) fx.emit(q, A.set(h.nx * 8 + (R() - .5) * 14, h.ny * 8 + R() * 8, h.nz * 8 + (R() - .5) * 14), { l: .2 + R() * .25, s0: .08, s1: .03, c: [3.4, 1.9, .6], a: 1, k: K.streak, len: .7, g: 14, drag: 1 }); if (h.k === 'bld') { fx.emit(q, A.set(h.nx * 3, 1, h.nz * 3), { l: .5, s0: .5, s1: 1.7, c: [.62, .57, .5], a: .75, k: K.puff, drag: 3 }); if (R() < .3) this.wreck.debris(q, 1, 7, this.tint(h.t, h.b), .28); } }
    this.harm(h, dmg, q, 9);
  }
  tint(t, b) { const c = t.bld.col; return [(c[b * 3] / 255) ** 2.2, (c[b * 3 + 1] / 255) ** 2.2, (c[b * 3 + 2] / 255) ** 2.2]; }
  // a direct hit on one thing
  harm(h, dmg, from, power, dir) {
    if (h.k === 'alien') this.inv.hit(h.o, dmg, this.pl.pos, power); else if (h.k === 'bld') this.damage(h.t, h.b, dmg, from, 0, dir || this.way.copy(from).sub(this.pl.pos).normalize()); else if (h.k === 'car') this.carHit(h.o, dmg, this.pl.pos, power); else if (h.k === 'man' || h.k === 'ski') this.man(h.o, this.pl.pos, power, h.k === 'ski'); else if (h.k === 'tree') { const k = h.o.d.aT.array[h.b * 4 + 3]; if (k && R() < dmg / 30) this.wreck.tree(h.o, h.t, h.b, this.pl.pos, false); } else if (h.k === 'mark') this.mark(h.o, dmg);
  }
  man(c, from, power, ski) { if ((ski ? this.life.skiers : this.life.people).includes(c)) { this.count.man++; this.wreck.toss(c, from, power, ski); this.sound.poof(this.e.abs.distanceTo(P.set(c.X, c.Y, c.Z))); this.life.scare(c.X, c.Z, 45); } }
  carHit(c, dmg, from, power = 10) { c.hp = (c.hp ?? this.life.models[c.m].hp) - dmg; if (c.hp <= 0 && !c.dead) { c.dead = true; const x = c.X, y = c.Y + .8, z = c.Z; this.count.car++; this.wreck.car(c, from, Math.max(11, power)); this.blast(new V3(x, y, z), c.m === 3 ? 11 : 6.5, 70, { vis: .8, small: true }); } else if (c.hp < 20 && !c.lit) { c.lit = true; this.wreck.smokeAt(c.X, c.Y + 1.2, c.Z, .8, c.free ? 16 : 3, false); if (c.free) this.wreck.fires[this.wreck.fires.length - 1].on = c.box; } }
  dent(c, v, x, z) { // a crash costs a car some of its strength, bits of it stay on the road
    if (v < 6 || c.dead) return; const p = P.set(x, c.Y + .5, z), n = Math.min(8, v / 4 | 0); this.wreck.debris(p, n, 3 + v * .22, [c.col.r, c.col.g, c.col.b], .20); this.wreck.debris(p, n, 4 + v * .25, [.55, .62, .66], .09); if (v > 9) this.at(0, () => { if (this.life.cars.includes(c)) this.carHit(c, (v - 9) * .8, this.pl.pos, 9 + v * .25); });
  }
  // The Mustang against what stands along the road: lamp posts, signals and trees give way when it is fast enough, people fly off
  ram() {
    const p = this.pl, o = p.pos, V = p.vel, sp = Math.hypot(V.x, V.z), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), W = this.wreck, slow = (d) => { const k = Math.max(.35, 1 - d / Math.max(sp, 1)); V.x *= k; V.z *= k; };
    const post = (x, z, r, need) => { // true if it breaks, otherwise it stops the car
      const dx = x - o.x, dz = z - o.z, a = dx * fx + dz * fz, b = dz * fx - dx * fz, da = 2.35 + r - Math.abs(a), db = .95 + r - Math.abs(b); if (da < 0 || db < 0) return false; const s = Math.sign(da < db ? a : b) || 1, nx = da < db ? -fx * s : fz * s, nz = da < db ? -fz * s : -fx * s; if (-(V.x * nx + V.z * nz) > need) return true;
      const d = Math.min(da, db); o.x += nx * d; o.z += nz * d; p.scrape(nx, nz, dx, dz); return false;
    };
    for (const q of this.props.posts) { const { t, i, x, y, z, big } = q; if (t.dark?.has(i) || Math.abs(x - o.x) > 4 || Math.abs(z - o.z) > 4 || Math.abs(y - o.y) > 3 || !post(x, z, .1, 5)) continue; (t.dark ||= new Set()).add(i); this.props.next = 0; W.mast(q, V.x, V.z); slow(1.8); this.kick(.28); this.fx.sparks(P.set(x, y, z), 14, 13, .5); this.sound.crash(7 + sp * .2); }
    for (const [, g] of this.props.signs) { const w = g.userData.w; if (Math.hypot(w[0] - o.x, w[2] - o.z) < 3.4 && sp > 6) { this.props.blast(D.set(o.x, o.y, o.z), 3.6, this); slow(2.5); this.kick(.35); this.sound.crash(12); break; } }
    this.T.groves(o.x, o.z, 3, (e, t) => { if (e.lod === 'far') return; const a = e.d.aT.array, lx = o.x - t.wx, lz = o.z - t.wz; for (let i = 0, n = e.d.n * 4; i < n; i += 4) { const s = a[i + 3]; if (!s || Math.abs(a[i] - lx) > 3.4 || Math.abs(a[i + 2] - lz) > 3.4 || Math.abs(a[i + 1] - o.y) > 4 || !post(a[i] + t.wx, a[i + 2] + t.wz, .1 + s * .012, 3 + s * .32)) continue; W.tree(e, t, i / 4, D.set(o.x - V.x * .2, 0, o.z - V.z * .2), false, V.x, V.z); slow(1 + s * .14); this.kick(.2 + s * .01); this.sound.thud(9 + s * .5); const c = W.soil(o.x, o.z); for (let j = 0; j < 4; j++) this.fx.emit(P.set(a[i] + t.wx, o.y + .4 + R(), a[i + 2] + t.wz), A.set(V.x * .3 + (R() - .5) * 6, 1 + R() * 3, V.z * .3 + (R() - .5) * 6), { l: .6 + R() * .5, s0: .6, s1: 2, c, a: .8, k: K.puff, drag: 2.5 }); } });
    if (sp > 4) for (const L of [this.life.people, this.life.skiers]) for (const c of [...L]) { if (c.X === undefined) continue; const dx = c.X - o.x, dz = c.Z - o.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4 || Math.abs(c.Y - o.y) > 2 || Math.abs(dx * fx + dz * fz) > 2.6 || Math.abs(dz * fx - dx * fz) > 1.2) continue; this.man(c, D.set(o.x - V.x * .3, o.y, o.z - V.z * .3), 4 + Math.min(16, sp * .5), L === this.life.skiers); this.kick(.12); this.sound.thud(6); }
  }
  // p: where it hit, r: radius of the blast, 0 for a bullet, dir: which way the shot was flying
  damage(t, b, dmg, p, r = 0, dir = null, force = 1) { this.wreck.ruins.hit(t, b, p, r, dmg, dir, force); }
  signs(r) { const { t, b, x, z } = r; for (const m of this.props.marks) { const u = m.userData, q = u.w; if (!q || u.rock || u.dead) continue; let on = Math.hypot(q[0] - x, q[2] - z) < 30; if (!on && Math.hypot(q[0] - x, q[2] - z) < 400) this.w.buildingAt(q[0], q[2], 3, (i, k) => { if (k === t && t.bld.own[i] === b) on = true; }); if (on) this.mark(m, 1e9); } } // whatever stood on its roof
  mark(m, dmg) { const u = m.userData; if (u.rock || u.dead) return; u.hp = (u.hp ?? u.tough) - dmg; if (u.hp <= 0) { u.dead = true; u.sink = 0; u.tilt = [(R() - .5) * .5, (R() - .5) * .5]; const p = new V3(u.w[0], u.w[1] + u.high, u.w[2]); this.fx.boom(p, u.wide * .7, p.y, { air: true }); this.sound.boom(this.e.abs.distanceTo(p), 20); } }
  sinking(dt) { for (const m of this.props.marks) { const u = m.userData; if (u.sink === undefined || u.sink > 1) continue; u.sink += dt / 1.8; const k = u.sink; m.position.y -= k * k * (u.high * 2.2 + 10); m.rotation.x = u.tilt[0] * k * k; m.rotation.z = u.tilt[1] * k * k; if (R() < .5) this.fx.emit(P.set(u.w[0] + (R() - .5) * u.wide * 2, u.w[1] + R() * u.high * (1 - k), u.w[2] + (R() - .5) * u.wide * 2), A.set((R() - .5) * 9, 3, (R() - .5) * 9), { l: 1.8, s0: u.wide * .3, s1: u.wide * .9, c: [.62, .56, .5], a: .9, k: K.puff, drag: 1.5 }); } }

  // ---- area damage ----
  blast(p, r, dmg, { vis = .85, small = false, on = null, dir = null } = {}) {
    const w = this.w, g = w.surface(p.x, p.z, p.y + 2, _s).y, air = p.y - g > r * .75, wet = w.coverAt(p.x, p.z) === C.water && !_s.road, soil = this.wreck.soil(p.x, p.z), snow = g > U.uSnow.value, dist = this.e.abs.distanceTo(p), pl = this.pl; p = p.clone();
    this.fx.boom(p, r * vis, g, { air, snow, dust: wet ? [.8, .9, .94] : soil }); this.wreck.flash(p, r); if (r > 7) this.wreck.dome(p, r * .9); if (!air && !wet) this.wreck.scar(p.x, p.z, r * (small ? .7 : .85), g); this.wreck.debris(p, Math.round((small ? 5 : 7) + r * .35), 8 + Math.sqrt(r) * 3.6, small ? [.10, .09, .09] : soil.map((v) => v * .6), small ? .30 : .32 + r * .018);
    if (r > 12 && !wet) this.wreck.smokeAt(p.x, g + 1, p.z, r * .22, 7 + r * .25, true); this.sound.boom(dist, r); const pd = pl.pos.distanceTo(p); this.kick(Math.min(1.1, r * .9 / (pd + r * .6))); this.life.scare(p.x, p.z, 40 + r * 5);
    if (pd < r && pl.form === 'mech') { const k = (1 - pd / r) * Math.min(14, r); pl.vel.x += (pl.pos.x - p.x) / (pd + 1) * k; pl.vel.z += (pl.pos.z - p.z) / (pd + 1) * k; }
    // the shock wave takes a moment to reach things further out
    const T = this.T; T.around(p.x, p.z, r * 1.1, (t, b, d, lo, hi) => { const dy = p.y > hi ? p.y - hi : p.y < lo ? lo - p.y : 0, q = Math.hypot(d, dy); if (q > r * 1.1) return; const go = () => { if (w.tiles.get(t.key) === t) this.damage(t, b, dmg, p, r, dir, Math.min(1.6, .7 + r * .02)); }; q < 1 ? go() : this.at(q * .012 + R() * .05, go); });
    for (const c of [...this.life.cars]) { if (c.X === undefined) continue; const d = Math.hypot(c.X - p.x, c.Y - p.y, c.Z - p.z) - this.life.models[c.m].len * .25; if (d > r * 1.15) continue; const f = Math.max(.15, 1 - d / (r * 1.3)); this.at(Math.max(0, d) * .010 + (small ? .08 + R() * .22 : R() * .06), () => { if (this.life.cars.includes(c)) this.carHit(c, dmg * f, p, 9 + Math.min(20, r * .7) * f); }); }
    for (const L of [this.life.people, this.life.skiers]) for (const c of [...L]) { if (c.X === undefined) continue; const d = Math.hypot(c.X - p.x, c.Y - p.y, c.Z - p.z); if (d < r * 1.05) this.man(c, p, 8 + Math.min(20, r) * (1 - d / (r * 1.2)), L === this.life.skiers); }
    let cut = 0; T.groves(p.x, p.z, r, (e, t) => { const a = e.d.aT.array; for (let i = 0; i < e.d.n; i++) { if (!a[i * 4 + 3]) continue; const dx = a[i * 4] + t.wx - p.x, dz = a[i * 4 + 2] + t.wz - p.z, q = dx * dx + dz * dz; if (q < r * r * .72 && Math.abs(a[i * 4 + 1] + 3 - p.y) < r + 6 && cut++ < 160) this.wreck.tree(e, t, i, p, q < r * r * .2); } });
    this.inv?.blast(p, r, dmg); this.props.blast(p, r, this); for (const m of this.props.marks) { const u = m.userData; if (!m.visible || u.dead || u.rock || !u.w) continue; const d = Math.hypot(u.w[0] - p.x, u.w[1] + u.high - p.y, u.w[2] - p.z) - u.wide; if (d < r) this.mark(m, dmg * (d < 0 ? 1 : 1 - d / r)); }
  }

  // ---- in flight ----
  launch(o) { if (this.air.length > 90) this.air.shift(); this.air.push(o); }
  fly(dt) {
    const n = { rocket: 0, missile: 0, bomb: 0, orb: 0 }, o = this.w.origin, fx = this.fx; this.air = this.air.filter((s) => {
      s.t += dt; const S = s.S; let sp = s.v.length();
      if (s.k === 'rocket') { sp += (S.v - sp) * Math.min(1, dt * 5); if (s.at && s.t < 1.2) { const d = D.set(...s.at).sub(s.p), L = d.length(); if (L > 25) s.v.lerp(d.multiplyScalar(sp / L), Math.min(1, dt * 9)); } s.v.setLength(sp); s.v.y -= 2.5 * dt; }
      // missiles swirl while there is room, squeeze past houses and climb over what is in the way
      else if (s.k === 'missile') { if (s.t < s.wait) { s.v.y -= 12 * dt; } else { const g = s.g, c = g.o; if (c) { if (c.X !== undefined && !c.dead) { g.x = c.X; g.y = c.Y + (c.mid ?? .8); g.z = c.Z; } } const k = s.t - s.wait, d = D.set(g.x, g.y, g.z), L = d.sub(s.p).length() || 1; if (s.off && L > 8) { d.x += Math.cos(s.oa) * s.off; d.z += Math.sin(s.oa) * s.off; } d.divideScalar(L); if (s.free !== false) { const side = F.crossVectors(d, UP).normalize(), a = s.ph + s.spin * k, wob = Math.min(s.wob, L * .004) * Math.max(0, 1 - k * .45); D2.copy(d).addScaledVector(side, Math.cos(a) * wob).addScaledVector(UP, Math.sin(a) * wob + Math.min(s.wob * .8, L * .0009)).normalize(); if (this.clear(s, D2, L)) d.copy(D2); else if (!this.clear(s, d, L)) { d.addScaledVector(UP, 1.6).normalize(); } } sp = Math.max(sp, 40) + (S.v - sp) * Math.min(1, dt * 2.6); const cur = F.copy(s.v).normalize(), turn = (4.5 + k * 9 + 90 / Math.max(15, L)) * dt; cur.lerp(d, Math.min(1, turn)).normalize(); s.v.copy(cur).multiplyScalar(sp); if (L < sp * dt + 2.5) return this.end(s, D.set(g.x, g.y, g.z)); } }
      else { s.v.y -= s.g0 * dt; if (s.drag) { const k = Math.exp(-s.drag * dt * 10); s.v.x *= k; s.v.z *= k; } sp = s.v.length(); }
      const step = sp * dt, d = F.copy(s.v).divideScalar(sp || 1), h = this.T.ray(s.p, d, step + .6, {}, H2); if (h.k !== 'none' && s.t > .02) return this.end(s, D.set(h.x, h.y, h.z), h); if (s.t > s.l) { if (s.k === 'rocket' || s.k === 'missile') return this.end(s, s.p.clone()); return false; }
      if (s.k === 'rocket' || s.k === 'missile') { const lit = s.k === 'rocket' || s.t > s.wait; s.tr = (s.tr || 0) + step; const gap = 1.7 + this.e.abs.distanceTo(s.p) * .012; let m = 0; while (s.tr > gap && m++ < 9) { s.tr -= gap; const f = R() * step; fx.emit(P.copy(s.p).addScaledVector(d, -f - .6), A.copy(d).multiplyScalar(-6).add(B.set((R() - .5) * 2, (R() - .5) * 2, (R() - .5) * 2)), { l: lit ? .7 + R() * .6 : .3, s0: .35, s1: 1.5, c: [.80, .77, .73], a: .8, k: K.puff, drag: 2.5 }); } if (lit) fx.emit(P.copy(s.p).addScaledVector(d, -.9), ZERO, { l: .045, s0: 1.7, s1: 1.1, c: [4.2, 1.9, .6], a: 1, k: K.glow, drag: 0 }); }
      else if (s.k === 'orb') fx.emit(s.p, ZERO, { l: .12, s0: 1.5, s1: .4, c: [2.6, .9, .25], a: .9, k: K.glow, drag: 0 });
      s.p.addScaledVector(s.v, dt); const im = this.mesh[s.k], i = n[s.k]; if (i < im.instanceMatrix.count) { n[s.k]++; Q.setFromUnitVectors(FW, d); M.compose(P.copy(s.p).sub(o), Q, ONE); im.setMatrixAt(i, M); } return true; });
    for (const k in n) { const m = this.mesh[k]; if (m.count || n[k]) m.instanceMatrix.needsUpdate = true; m.count = n[k]; }
  }
  clear(s, d, L) { const n = Math.min(L - 6, s.v.length() * .55); if (n < 4) return true; this.T.solid(s.p, d, Object.assign(H3, { k: 'none', d: n, b: -1 })); return H3.k !== 'bld'; }
  end(s, p, h) { const S = s.S, dir = s.v.clone().normalize(); this.blast(p, S.r, S.dmg, { dir }); if (h && h.k !== 'ground') this.harm(h, S.dmg * .6, p, 16, dir); return false; }
  predict(form, S, h) { // where a bomb dropped now would land
    const m = this.muzzle(), v = form === 'jet' ? B.copy(this.pl.vel).add(P.set(0, -6, 0)) : B.copy(this.lob(m, P.set(h.x, h.y, h.z))), g = form === 'jet' ? 24 : 34, k = form === 'jet' ? Math.exp(-.2 * .05) : 1; let x = m.x, y = m.y, z = m.z, t = 0; for (; t < 26; t += .05) { v.y -= g * .05; v.x *= k; v.z *= k; x += v.x * .05; y += v.y * .05; z += v.z * .05; if (y < this.w.heightAt(x, z)) break; } y = this.w.heightAt(x, z); this.drop = { x, y, z, t }; const u = this.sight.material.uniforms, o = this.w.origin; u.uO.value.set(x - o.x, y - o.y, z - o.z); u.uR.value = S.r; u.uK.value = this.cd[form + 'bomb'] > .3 ? .35 : 1; this.sight.visible = true; this.pl.aim.drop = form === 'jet' ? this.drop : null;
  }
  // ---- lock on ----
  seek(dt, S, h, o) {
    const p = this.pl; this.locks = this.locks.filter((l) => !l.o || !l.o.dead && (l.o.foe || this.life.cars.includes(l.o))); for (const l of this.locks) if (l.o) { l.x = l.o.X; l.y = l.o.Y + (l.o.mid ?? .8); l.z = l.o.Z; } if ((this.lockT -= dt) > 0) return; this.lockT = .12; const c = [], see = (q, up, first) => { if (q.X === undefined || q.dead) return; const x = q.X - o.x, y = q.Y + up - o.y, z = q.Z - o.z, l = Math.hypot(x, y, z); if (l > S.reach) return; const a = (x * this.dir.x + y * this.dir.y + z * this.dir.z) / l; if (a > .972) c.push([a + first, q, x / l, y / l, z / l, l]); }; for (const q of this.inv.all()) see(q, 0, q.kind === 'hive' ? .5 : 1); if (!c.length) for (const q of this.life.cars) see(q, 1, 0); c.sort((a, b) => b[0] - a[0]); // aliens come before cars
    const L = [], had = new Set(this.locks.map((l) => l.o || l.key)); if (h.k === 'bld') { const I = h.t.bld.info, b = h.b * 6, key = h.t.key + h.b; L.push({ key, x: h.x, y: h.y, z: h.z, cx: I[b] + h.t.wx, cy: I[b + 1] + I[b + 3] * .5, cz: I[b + 2] + h.t.wz }); } else if (h.k === 'mark' && !h.o.userData.rock) L.push({ key: 'm' + h.o.id, x: h.x, y: h.y, z: h.z });
    for (const [, q, x, y, z, l] of c.slice(0, 10)) { if (L.length >= S.salvo) break; if (!had.has(q)) { this.T.solid(o, P.set(x, y, z), Object.assign(H2, { k: 'none', d: l - (q.foe ? q.r + 2 : 2), b: -1 })); if (H2.k !== 'none') continue; } L.push({ o: q, x: q.X, y: q.Y + (q.mid ?? .8), z: q.Z }); } if (L.some((l) => !had.has(l.o || l.key))) this.sound.lock(); this.locks = L;
  }
  // ---- laser ----
  laser(dt, S, h, o, skip) {
    const form = this.pl.form, m = this.muzzle().clone(), or = this.w.origin, u = this.beam.material.uniforms, dir = this.dir; this.beamAt(m, h.x, h.y, h.z); u.uC.value.set(form === 'jet' ? '#ff3a18' : '#25c8ff'); this.kick(.05); this.buzz = .12;
    // sweep: a fast turn must not jump over anything in between
    const had = this.old.lengthSq() > 0, n = had ? Math.min(6, 1 + Math.floor(this.old.angleTo(dir) / .012)) : 1; for (let i = 1; i <= n; i++) { let q = h; if (i < n) { const d = B.copy(this.old).lerp(dir, i / n).normalize(); q = this.T.ray(P.copy(o).addScaledVector(d, skip), d.clone(), S.reach, { trees: 260 }, {}); } this.burn(q, S.dps * dt / Math.sqrt(n), i === n, dt); } this.old.copy(dir);
  }
  beamAt(m, x, y, z) { const u = this.beam.material.uniforms, o = this.w.origin; u.uA.value.copy(m).sub(o); u.uB.value.set(x - o.x, y - o.y, z - o.z); }
  burn(h, dmg, last, dt) {
    const p = P.set(h.x, h.y, h.z).clone(), fx = this.fx; if (h.k === 'none') return; if (h.k === 'tree') { this.wreck.tree(h.o, h.t, h.b, this.pl.pos, false); } else if (h.k === 'man' || h.k === 'ski') this.man(h.o, this.pl.pos, 7, h.k === 'ski'); else this.harm(h, dmg, p, 13);
    if (h.k === 'ground' && this.w.coverAt(p.x, p.z) !== C.water) { const s = this.trail; if (!s || Math.hypot(s.x - p.x, s.z - p.z) > 1.7) { this.trail = { x: p.x, z: p.z }; this.wreck.scar(p.x, p.z, 1.9 + R() * .6, p.y); if (R() < .25) this.wreck.smokeAt(p.x, p.y, p.z, .7, 3 + R() * 3, true); } }
    if (!last) return; this.wreck.flash(p, 3.2); fx.emit(p, ZERO, { l: .05, s0: 3.4, s1: 2.4, c: this.pl.form === 'jet' ? [4, 1, .4] : [1.6, 3, 4], a: 1, k: K.glow, drag: 0 }); for (let i = 0; i < 2; i++) fx.emit(p, A.set(h.nx * 9 + (R() - .5) * 18, h.ny * 9 + R() * 12, h.nz * 9 + (R() - .5) * 18), { l: .3 + R() * .5, s0: .09, s1: .03, c: [3.8, 2, .6], a: 1, k: K.streak, len: .8, g: 16, drag: .8 }); if (R() < dt * 26) fx.emit(p, A.set(h.nx * 3 + (R() - .5) * 2, 3 + R() * 3, h.nz * 3 + (R() - .5) * 2), { l: .9 + R() * .5, s0: .9, s1: 3, c: [.22, .19, .18], a: .85, k: K.fire, drag: 1.6 });
  }
  // everything back the way it was
  rebuild() { this.wreck.clear(); this.w.restore(); this.air = []; this.later = []; this.props.restore(); this.count = { bld: 0, car: 0, man: 0 }; }
}
const UP = new V3(0, 1, 0), _s = {};
