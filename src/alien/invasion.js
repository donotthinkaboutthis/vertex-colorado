import { loadPack } from '../player/pack.js';
import * as THREE from 'three';
import { K } from '../player/fx.js';
import { C } from '../world/format.js';
import { TOWNS, LEVELS } from './towns.js';
import * as shape from './models.js';
import { Herd, Feelers, Lights, Cones, bodyMat, crawlMat, hiveMat, GREEN, HOT } from './skin.js';
import * as crawler from './crawler.js';
import * as walker from './walker.js';
import * as saucer from './saucer.js';
import * as trooper from './trooper.js';
import { Hud } from './hud.js';
import { Gangs } from './gangs.js';
// The invasion: which towns are taken, the base in each of them, everything that defends it, and the health of the player.
// All places are absolute map metres. Only the town you are close to is alive, the others are just a tower with a beam above it.
const V3 = THREE.Vector3, R = Math.random, T = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), KIND = { crawl: crawler, walk: walker, disc: saucer, troop: trooper }, FIX = { crawl: 4, troop: 7, pod: 6, disc: 12, walk: 20 };
const A = new V3(), B = new V3(), D = new V3(), Z0 = new V3(), P = new V3(), S = new V3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), M = new THREE.Matrix4(), _s = {}, _h = {};
const PACK = await loadPack('./models/alien.bin'); // soldiers and creatures, made in tools/models/alien.py
const BODY = { mech: [1.3, 1.6, .2, 7.2], car: [2.36, .94, 0, 1.35], jet: [6.6, 4.4, -.6, 1.9], foot: [.28, .28, 0, 1.78] }, MID = { mech: 4.2, car: .7, jet: .7, foot: 1.15 }; // the player: half length, half width, bottom, top, and the height others aim at
const PODS = 5, WAKE = { low: 2300, jet: 4300 }, SLEEP = 6000;

export class Invasion {
  constructor(engine, fx, life, sound, player, arms, ui, saved) {
    Object.assign(this, { e: engine, w: engine.world, fx, life, sound, pl: player, arms, T: arms.T, ui }); arms.inv = arms.T.inv = this; const s = engine.scene, H = (geo, mat, n) => new Herd(s, geo, mat, n);
    this.herd = { crawl: H(PACK.crawl, crawlMat, 26), hood: H(shape.hood(), bodyMat, 6), thigh: H(shape.thigh(), bodyMat, 18), shin: H(shape.shin(), bodyMat, 18), foot: H(shape.foot(), bodyMat, 18), disc: H(shape.saucer(), bodyMat, 10), hive: H(shape.hive(), hiveMat, 4), pod: H(shape.pod(), bodyMat, 8) }; const { crawl: _, ...parts } = PACK; for (const k in parts) this.herd['t_' + k] = H(parts[k], bodyMat, k === 'torso' || k === 'head' || k === 'gun' ? 34 : 60); this.gibs = [];
    this.feelers = new Feelers(s, 40); this.lights = new Lights(engine, 90); this.cones = new Cones(engine, 10); this.hud = new Hud();
    const k = this.w.meta, at = (la, lo) => [(lo - k.lon0) * k.kx, (k.lat0 - la) * k.kz]; this.on = saved.on !== false; const free = new Set(saved.free || []);
    this.towns = TOWNS.map(([name, la, lo, ga, go, lv]) => { const [x, z] = at(la, lo), max = LEVELS[lv].hp, t = { name, x, z, gate: at(ga, go), lv, free: free.has(name), hive: null }; t.hive = { foe: true, kind: 'hive', mid: 0, town: t, X: x, Z: z, y: 0, Y: 0, r: 9, hp: max * clamp(saved.hp?.[name] ?? 1, .05, 1), max, flash: 0, charge: 0, orb: 3, whip: 2, ph: lv * 2.1, seen: 0, arms: [] }; return t; });
    this.you = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, form: 'car', low: true, gone: true }; this.hp = 100; this.since = 9; this.red = 0; this.down = 0; this.calm = 6; this.pot = 2; this.gangs = new Gangs(this); this.clear(); this.far2 = 0;
  }
  get live() { return !!this.town || this.gangs.on; }
  clear() { this.gangs.reset(); for (const k of ['walk', 'disc', 'crawl']) for (const u of this[k] || []) { for (const h of [u.hold, ...(u.arms || []).map((a) => a.hold)]) if (h) this.drop(h); } this.crawl = []; this.troop = []; this.gibs = []; this.walk = []; this.disc = []; this.pods = []; this.shot = []; this.town = this.hive = null; this.end = null; this.timer = { crawl: 4, walk: 30, disc: 16, troop: 8 }; this.life.brave = false; }
  get left() { return this.towns.filter((t) => !t.free); }
  save() { const hp = {}; for (const t of this.towns) if (!t.free && t.hive.hp < t.hive.max) hp[t.name] = +(t.hive.hp / t.hive.max).toFixed(3); this.ui.save({ on: this.on, free: this.towns.filter((t) => t.free).map((t) => t.name), hp }); }
  set(on) { this.on = on; if (!on) { this.clear(); this.hp = 100; if (this.down > 0) { this.down = 0; this.ui.back(null); } } this.calm = 4; this.save(); }
  again() { this.clear(); for (const t of this.towns) { t.free = false; t.hive.hp = t.hive.max; t.hive.seen = 0; t.met = false; } this.calm = 5; this.save(); }

  // ---- small helpers the creatures share ----
  ground(x, z, y) { return this.w.surface(x, z, y ?? this.w.heightAt(x, z) + 1.5, _s).y; }
  top(x, z) { let h = this.w.heightAt(x, z); this.w.buildingAt(x, z, .6, (i, t, nx, nz, d, y1) => { if (y1 > h) h = y1; }); return h; }
  far(p) { const c = this.e.abs; return Math.hypot((p.X ?? p.x) - c.x, (p.Y ?? p.y) - c.y, (p.Z ?? p.z) - c.z); }
  ring(a, b, u) { const g = u?.gang; if (g) { a = 2; b = 17; } const h = g || this.hive; let x = h.X, z = h.Z; for (let i = 0; i < 9; i++) { const t = R() * T, r = a + (b - a) * Math.sqrt(R()); x = h.X + Math.cos(t) * r; z = h.Z + Math.sin(t) * r; let bad = this.w.coverAt(x, z) === C.water; if (!bad) this.w.buildingAt(x, z, 2, () => { bad = true; }); if (!bad) break; } return [x, z]; }
  sees(x, y, z) { const u = this.you, d = A.set(u.x - x, u.y - y, u.z - z), l = d.length(); if (l < 3) return true; d.divideScalar(l); this.T.solid(B.set(x, y, z), d, Object.assign(_h, { k: 'none', d: l - 1.5, b: -1 })); return _h.k === 'none'; }
  pay(c) { if (this.calm > 0 || this.pot < c) return false; this.pot -= c; return true; }
  first(u) { const n = Math.ceil(this.disc.length * (this.you.low ? .5 : .75)); let k = 0; for (const q of this.disc) { if (q === u) return k < n; if (!q.dead) k++; } return false; }
  off(x, y, z) { const p = this.pl, o = p.pos, b = BODY[p.form], dx = x - o.x, dz = z - o.z, s = Math.sin(p.yaw), c = Math.cos(p.yaw), u = Math.max(0, Math.abs(dx * s + dz * c) - b[0]), v = Math.max(0, Math.abs(dx * c - dz * s) - b[1]), h = y - o.y; return Math.hypot(u, v, h < b[2] ? b[2] - h : h > b[3] ? h - b[3] : 0); } // how far a point is from the player's body
  mat(x, y, z, yaw = 0, s = 1, rx = 0, rz = 0) { const o = this.w.origin; return M.compose(P.set(x - o.x, y - o.y, z - o.z), Q.setFromEuler(E.set(rx, yaw, rz, 'YXZ')), S.set(s, s, s)); }
  tip(x, y, z, spin, tx, tz) { const o = this.w.origin; return M.compose(P.set(x - o.x, y - o.y, z - o.z), Q.setFromEuler(E.set(tx, 0, tz, 'XYZ')).multiply(Q2.setFromAxisAngle(S.set(0, 1, 0), spin)), S.set(1, 1, 1)); }
  goo(x, y, z, s) { const n = Math.round(9 + s * 7); for (let i = 0; i < n; i++) { const a = R() * T, e = R(); this.fx.emit(A.set(x, y, z), B.set(Math.cos(a) * (3 + 6 * s) * (1 - e * .5), 2 + e * 8 * Math.sqrt(s), Math.sin(a) * (3 + 6 * s) * (1 - e * .5)), i % 3 ? { l: .5 + R() * .5, s0: .28 * s + .12, s1: .04, c: GREEN, a: 1, k: K.glow, g: 15, drag: .8 } : { l: .6 + R() * .5, s0: .7 * s, s1: 2 * s, c: [.32, .62, .16], a: .9, k: K.puff, drag: 2.4 }); } this.arms.wreck.debris(A.set(x, y, z), Math.min(8, Math.round(3 + s * 2)), 5 + s * 3, [.12, .05, .20], .16 + s * .1); }
  dirt(x, y, z, s) { const c = this.arms.wreck.soil(x, z); this.fx.emit(A.set(x + (R() - .5) * s, y + .2, z + (R() - .5) * s), B.set((R() - .5) * 4, 2 + R() * 4, (R() - .5) * 4), { l: .7 + R() * .5, s0: .5 * s, s1: 1.7 * s, c, a: .8, k: K.puff, drag: 2.2, g: 3 }); }
  sparks(x, y, z, n) { this.fx.sparks(A.set(x, y, z), n, 12, 0); }

  // ---- people in the air: carried by a tentacle or a beam. Drawn with the ones that fly after a blast ----
  grab(c) { const L = this.life.people, i = L.indexOf(c); if (i >= 0) L.splice(i, 1); const h = { ski: false, held: true, who: c, x: c.X, y: c.Y + .9, z: c.Z, vx: 0, vy: 0, vz: 0, a: [0, R() * 6, 0], w: [0, 0, 0], h: c.h || 1, col: c.col, t: 0 }; this.arms.wreck.folk.push(h); return h; }
  gulp(h) { const L = this.arms.wreck.folk, i = L.indexOf(h); if (i >= 0) L.splice(i, 1); this.life.folk.strip(h.who); for (let k = 0; k < 7; k++) this.fx.emit(A.set(h.x, h.y, h.z), B.set((R() - .5) * 7, (R() - .5) * 7, (R() - .5) * 7), { l: .4, s0: .35, s1: .05, c: GREEN, a: 1, k: K.glow, drag: 2 }); this.sound.alien('gulp', this.far(h)); }
  drop(h) { h.held = false; h.safe = h.who; h.who.taken = null; h.vy = 0; h.t = 0; } // floats back down and walks on, see combat/wreck.js

  // ---- the player ----
  hurt(n, x, y, z, soft = false) { // soft: a steady burn instead of a knock
    if (this.you.gone || this.down > 0) return; n *= (this.town ? LEVELS[this.town.lv].bite : .6) * (this.pl.tf < 1 ? .5 : 1) * (this.pl.form === 'foot' ? .8 : 1); this.wound(n, x, y, z, soft); }
  harm(n, x, y, z) { if (this.down > 0 || this.pl.gone || this.pl.pending || !(n > .5)) return; this.wound(n, x, y, z, false); } // falls, cars and your own blasts. Also counts while no aliens are around
  wound(n, x, y, z, soft) {
    this.hp -= n; this.since = 0; this.red = Math.min(1, this.red + (soft ? n * .09 : .25 + n * .03)); const c = this.pl.cam; c.shake = Math.max(c.shake, soft ? .12 : Math.min(.7, .18 + n * .025)); if (!soft) this.sound.alien('hurt', 0, n); else this.sound.alien('burn', 0);
    this.hud.from(Math.atan2(-(x - this.pl.pos.x), -(z - this.pl.pos.z)) - c.yaw, soft); if (this.hp <= 0) this.lose();
  }
  throw(x, z, h, v) { const p = this.pl, dx = p.pos.x - x, dz = p.pos.z - z, l = Math.hypot(dx, dz) || 1, m = p.form === 'mech' ? .7 : p.form === 'car' ? 1 : p.form === 'foot' ? .8 : .6; p.vel.x += dx / l * h * m; p.vel.z += dz / l * h * m; if (p.form === 'jet') return; p.pos.y += .35; p.grounded = false; p.vel.y = Math.max(p.vel.y, v * m); if (p.form === 'car') p.drive.r = (R() - .5) * 5; }
  pull(u, dt) { const p = this.pl; this.hurt(6 * dt, u.X, u.Y, u.Z, true); if (p.grounded) { p.pos.y += .35; p.grounded = false; p.vel.y = Math.max(p.vel.y, 3); } p.vel.y += (clamp((u.Y - 11 - p.pos.y) * 1.2, -3, 8.5) - p.vel.y) * Math.min(1, dt * 4) + 14 * dt; const k = Math.min(1, dt * 2.2); p.vel.x += (u.vx + (u.X - p.pos.x) - p.vel.x) * k; p.vel.z += (u.vz + (u.Z - p.pos.z) - p.vel.z) * k; }
  lose() {
    const p = this.pl, o = p.pos, y = o.y + MID[p.form], q = D.set(o.x, y, o.z).clone(); this.hp = 0; this.down = 2.6; p.gone = true; p.hide(); if (p.form === 'foot') { p.fall(); this.sound.alien('down', 0); this.ui.lost(this.town); return; } p.vel.set(0, 0, 0); this.fx.boom(q, p.form === 'mech' ? 8 : 5, this.ground(o.x, o.z, o.y + 1), { air: p.form === 'jet' }); this.arms.wreck.flash(q, 10); this.arms.wreck.dome(q, 11); this.arms.wreck.debris(q, 22, 15, [.45, .05, .04], .4); this.arms.wreck.debris(q, 14, 12, [.2, .2, .22], .35); this.arms.wreck.smokeAt(o.x, o.y + .5, o.z, 1.8, 6, true); this.arms.kick(1); this.sound.boom(0, 16); this.sound.alien('lost', 0); this.ui.lost(this.town);
  }
  arrived() { this.hp = 100; this.since = 9; this.red = 0; this.down = 0; this.calm = 5.5; this.pl.gone = false; this.shot = []; for (const u of [...this.crawl, ...this.troop]) if (!u.dead && this.off(u.X, u.Y, u.Z) < 90) { [u.X, u.Z] = this.ring(24, 90, u); u.y = this.ground(u.X, u.Z); u.air = false; } }
  near() { let b = null, d = 1e9; for (const t of this.towns) { if (t.free) continue; const q = Math.hypot(t.x - this.pl.pos.x, t.z - this.pl.pos.z); if (q < d) { d = q; b = t; } } return [b, d]; }
  gate(x, z, form) { // a place to arrive that is not right under a base: [x, z, yaw] or null
    if (!this.on) return null; const m = form === 'jet' ? 1300 : 300; for (const t of this.towns) { if (t.free || Math.hypot(t.x - x, t.z - z) > m) continue; let [a, b] = t.gate; const l = Math.hypot(a - t.x, b - t.z), k = form === 'jet' ? 1700 / l : 1; a = t.x + (a - t.x) * k; b = t.z + (b - t.z) * k; return [a, b, Math.atan2(a - t.x, b - t.z)]; } return null;
  }

  // ---- hits on the invaders ----
  *foes() { for (const k of ['troop', 'crawl', 'walk', 'disc', 'pods']) for (const u of this[k]) if (!u.dead && !(u.rise > .5)) yield u; } // what a controller helps you aim at
  heard(x, z, r) { if (!this.live || this.calm > 0) return; for (const k of ['troop', 'crawl']) for (const u of this[k]) if (Math.hypot(u.X - x, u.Z - z) < r) u.mad = Math.max(u.mad || 0, 6); } // a shot nearby
  sees2(o, u) { const d = D.set(u.X - o.x, u.Y - o.y, u.Z - o.z), l = d.length(); if (l < 3) return true; d.divideScalar(l); this.T.solid(o, d, Object.assign(_h, { k: 'none', d: l - 1.2 - (u.r || 0), b: -1 })); return _h.k === 'none'; }
  *all() { for (const k of ['troop', 'crawl', 'walk', 'disc', 'pods']) for (const u of this[k]) if (!u.dead) yield u; if (this.hive && !this.end) yield this.hive; }
  ray(o, d, out, pad = 0) { // the first one along a shot
    out.part = null; const try1 = (t, u, part = null) => { if (t >= 0 && t < out.d) { out.d = t; out.k = 'alien'; out.o = u; out.t = null; out.b = -1; out.part = part; } }; if (!this.live) return;
    for (const u of this.crawl) if (!u.dead && u.rise < .5) try1(egg(o, d, u.X, u.Y, u.Z, u.r + pad, u.r * .9 + pad), u);
    for (const u of this.troop) if (!u.dead) trooper.ray(u, o, d, pad, rod, (t, part) => try1(t, u, part));
    for (const u of this.disc) if (!u.dead) try1(egg(o, d, u.X, u.Y + .3, u.Z, 8.5 + pad, 2.7 + pad), u);
    for (const u of this.walk) { if (u.dead) continue; try1(egg(o, d, u.X, u.Y + .5, u.Z, 5.8 + pad, 2.7 + pad), u); for (const f of u.feet) { const a = Math.atan2(f.z - u.Z, f.x - u.X), kx = u.X + Math.cos(a) * 7.6, kz = u.Z + Math.sin(a) * 7.6, ky = u.Y + 6.6; try1(rod(o, d, kx, ky, kz, f.x, f.y, f.z, .75 + pad), u); try1(rod(o, d, u.X, u.Y, u.Z, kx, ky, kz, .8 + pad), u); } }
    for (const u of this.pods) if (!u.dead) try1(egg(o, d, u.X, u.Y, u.Z, 1.6 + pad, 2 + pad), u);
    const h = this.hive; if (this.end || !h) return; const t = (h.X - o.x) * d.x + (h.Y - o.y) * d.y + (h.Z - o.z) * d.z; if (t < -30 || Math.hypot(o.x + d.x * Math.max(0, t) - h.X, o.y + d.y * Math.max(0, t) - h.Y, o.z + d.z * Math.max(0, t) - h.Z) > 31) return;
    try1(egg(o, d, h.X, h.Y, h.Z, 6.6, 6.6), h); try1(rod(o, d, h.X, h.y, h.Z, h.X, h.y + 19, h.Z, 6.4), h); try1(egg(o, d, h.X, h.y, h.Z, 13.5, 3.6), h); for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * T, k = i % 2 ? 1 : .86, c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + .12), s2 = Math.sin(a + .12); try1(rod(o, d, h.X + c * 12, h.y, h.Z + s * 12, h.X + c * 13.3, h.y + 18, h.Z + s * 13.3, 1.9), h); try1(rod(o, d, h.X + c * 13.3, h.y + 18, h.Z + s * 13.3, h.X + c2 * 7, h.y + 40 * k, h.Z + s2 * 7, 1.3), h); }
  }
  gap(u, p) { // from a blast to the skin of an alien
    const x = p.x - u.X, y = p.y - u.Y, z = p.z - u.Z, h = Math.hypot(x, z); if (u.kind === 'disc') return Math.hypot(Math.max(0, h - 7.5), Math.max(0, Math.abs(y) - 1.6)); if (u.kind === 'hive') return Math.hypot(Math.max(0, h - 11), Math.max(0, p.y - u.y - 44)); if (u.kind === 'walk') { let g = Math.hypot(Math.max(0, h - 4.6), Math.max(0, Math.abs(y) - 1.8)); for (const f of u.feet) g = Math.min(g, Math.hypot(p.x - f.x, p.y - f.y, p.z - f.z) + 2); return g; } return Math.max(0, Math.hypot(x, y, z) - (u.r || 1));
  }
  blast(p, r, dmg) { if (!this.live) return; for (const u of [...this.all()]) { const g = this.gap(u, p); if (g < r * 1.15) this.hit(u, dmg * Math.max(.2, 1 - g / (r * 1.25)), p, 8 + Math.min(14, r * .6)); } }
  hit(u, dmg, p, power = 9, part = null, h = null) {
    if (u.dead) return; u.mad = 9; if (u.kind === 'troop') { for (const q of this.troop) if (Math.abs(q.X - u.X) < 45 && Math.abs(q.Z - u.Z) < 45) q.mad = 8; if (trooper.wound(this, u, dmg, p, power, part, h)) this.slay(u, p, power); return; } for (const q of this.crawl) if (Math.abs(q.X - u.X) < 60 && Math.abs(q.Z - u.Z) < 60) q.mad = 9; if (u.kind === 'hive') { if (this.end) return; if (dmg > 350) dmg = 350 + (dmg - 350) * .14; if (this.pl.form === 'jet') dmg *= .5; /* the F-35 carries far more than the mech */ u.flash = Math.max(u.flash, Math.min(.55, dmg / 500 + .06)); this.drain(dmg); return; }
    u.hp -= dmg; u.flash = Math.max(u.flash, Math.min(1, dmg / u.max * 5 + .22)); if (u.hp <= 0) this.slay(u, p, power);
  }
  slay(u, p, power) { u.dead = true; if (u.kind === 'pod') { this.goo(u.X, u.Y, u.Z, 1.7); this.fx.boom(A.set(u.X, u.Y, u.Z), 3.6, u.y, {}); this.sound.boom(this.far(u), 5); this.sound.alien('splat', this.far(u)); this.pods.splice(this.pods.indexOf(u), 1); } else KIND[u.kind].die(this, u, p, power); if (!this.end) { if (this.down <= 0) this.hp = Math.min(100, this.hp + FIX[u.kind]); if (this.hive && u.worth) this.drain(u.worth * this.hive.max); } } // whatever dies weakens the base and repairs you a little
  drain(n) { const h = this.hive, was = h.hp / h.max; h.hp -= n; const now = h.hp / h.max; for (const q of [.66, .33]) if (was > q && now <= q) this.crack(h, q); if (h.hp <= 0) this.fall(); }
  crack(h, q) { const a = R() * T, p = D.set(h.X + Math.cos(a) * 9, h.y + 18 + R() * 10, h.Z + Math.sin(a) * 9).clone(); this.fx.boom(p, 9, h.y, { air: true }); this.arms.wreck.dome(p, 10); this.arms.wreck.debris(p, 14, 14, [.12, .05, .2], .7); this.goo(p.x, p.y, p.z, 2.5); this.sound.boom(this.far(p), 14); this.sound.alien('horndown', this.far(p)); this.arms.kick(.4); this.timer.crawl = Math.min(this.timer.crawl, .5); this.timer.disc = Math.min(this.timer.disc, 3); this.save(); }

  // ---- contact: running creatures over, eggs, legs and the wall of the base ----
  bump(dt) {
    const p = this.pl, o = p.pos, V = p.vel, h = this.hive, sp = Math.hypot(V.x, V.z), car = p.form === 'car', mech = p.form === 'mech', foot = p.form === 'foot'; this.knock = (this.knock || 0) - dt; if (this.end || !this.live) return; const wall = (x, z, r, u, k) => { // a round obstacle. Returns how hard it was hit
      const dx = o.x - x, dz = o.z - z, l = Math.hypot(dx, dz) || 1, q = r + (car ? 1.6 : mech ? 1.4 : foot ? .5 : 4); if (l > q) return 0; const nx = dx / l, nz = dz / l, v = -(V.x * nx + V.z * nz); o.x += nx * (q - l); o.z += nz * (q - l); if (v <= 0) return 0; if (car) p.scrape(nx, nz, -nx * 1.6, -nz * 1.6); else { V.x += nx * v * (mech ? 1 : 1.5); V.z += nz * v * (mech ? 1 : 1.5); } if (v > 8 && this.knock < 0 && !foot) { this.knock = .6; this.hit(u, v * k, o, 9); if (p.form === 'jet') { this.hurt(16, x, o.y, z); this.arms.kick(.8); this.sound.thud(24); } } return v; };
    if (h && o.y < h.y + 40) wall(h.X, h.Z, o.y > h.y + 22 ? 9 : 12.4, h, 26); if (p.form === 'jet') { for (const u of [...this.disc, ...this.walk]) if (!u.dead && this.knock < 0 && this.off(u.X, u.Y, u.Z) < 5) { this.knock = 1; this.hit(u, 500, o, 9); this.hurt(15, u.X, u.Y, u.Z); this.arms.kick(.9); this.sound.thud(26); V.y += 14; } return; }
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), slow = (d) => { const k = Math.max(.4, 1 - d / Math.max(sp, 1)); V.x *= k; V.z *= k; };
    for (const u of [...this.crawl, ...this.troop]) { if (u.dead || u.rise > .4) continue; const dx = u.X - o.x, dz = u.Z - o.z, dy = u.y - o.y; if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || dy > (car ? 1.8 : 5) || dy < -2.5) continue; const a = dx * fx + dz * fz, b = dz * fx - dx * fz;
      if (car) { if (Math.abs(a) > 2.5 + u.r * .7 || Math.abs(b) > 1.1 + u.r * .7) continue; if (sp > 6) { this.hit(u, 1e4, D.set(o.x - V.x * .4, o.y, o.z - V.z * .4), 5 + Math.min(20, sp * .55)); slow(1.2); this.arms.kick(.22); this.sound.thud(12); } else { const s = Math.sign(b) || 1; u.X += -fz * s * dt * 5; u.Z += fx * s * dt * 5; } } else if (foot) { const l = Math.hypot(dx, dz) || 1, q = u.r * .7 + .3; if (l < q && !u.air) { o.x -= dx / l * (q - l) * .5; o.z -= dz / l * (q - l) * .5; } } else if (Math.hypot(dx, dz) < u.r + 1.1 && !u.air && (sp > 5 || p.squash > .1)) { this.hit(u, 1e4, o, 7); this.arms.kick(.16); this.sound.thud(9); } } // the mech stamps on them
    if (mech && p.squash > .12 && !this.stamp) for (const u of [...this.crawl, ...this.troop]) if (!u.dead && Math.hypot(u.X - o.x, u.Z - o.z) < 6.5 && Math.abs(u.y - o.y) < 3) this.hit(u, 90, o, 11); this.stamp = p.squash > .12;
    for (const u of [...this.pods]) if (Math.hypot(u.X - o.x, u.Z - o.z) < 3.4 && Math.abs(u.y - o.y) < 4) { if (sp > 6 && !foot) { this.hit(u, 1e4, o, 9); slow(2.4); this.arms.kick(.35); this.sound.crash?.(12); } else wall(u.X, u.Z, 1.4, u, 0); }
    if (car) for (const u of this.walk) if (!u.dead) for (const f of u.feet) if (f.t >= 1 && Math.abs(f.y - o.y) < 3 && Math.hypot(f.x - o.x, f.z - o.z) < 2.9) wall(f.x, f.z, .9, u, 16);
  }

  // ---- what they fire ----
  fire(s) { if (this.shot.length > 44) this.shot.shift(); s.p = new V3(s.x, s.y, s.z); s.v = new V3(s.vx, s.vy, s.vz); s.t = 0; this.shot.push(s); }
  shots(dt) {
    const you = this.you, fx = this.fx; this.shot = this.shot.filter((s) => {
      s.t += dt; const p = s.p, v = s.v; if (s.k === 'orb') { // follows you, but turns slowly
        const f = Math.max(0, s.t - .45), sp = Math.min(s.top, 16 + f * (you.low ? 34 : 260)); if (f > 0) { const d = D.set(you.x, you.y, you.z).sub(p).normalize(), n = A.copy(v).normalize(); n.lerp(d, Math.min(1, (you.gone ? 0 : you.low ? 1.7 : 1.5) * dt * Math.min(2, .4 + f))).normalize(); v.copy(n).multiplyScalar(sp); } else v.multiplyScalar(Math.exp(-1.2 * dt)); if (R() < dt * 34) fx.emit(A.copy(p), Z0, { l: .45, s0: 1.1, s1: .2, c: [1.6, .3, 1], a: .8, k: K.glow, drag: 0 });
      } else if (s.g) { v.y -= s.g * dt; if (R() < dt * 40) fx.emit(A.copy(p), B.set((R() - .5), -1, (R() - .5)), { l: .4, s0: .3, s1: .05, c: GREEN, a: .9, k: K.glow, g: 5, drag: 0 }); }
      const sp = v.length() || 1, st = sp * dt, n = Math.min(8, Math.ceil((st + this.pl.speed * dt) / 2)); this.T.solid(p, A.copy(v).divideScalar(sp), Object.assign(_h, { k: 'none', d: st + .2, b: -1 })); const end = _h.k === 'none' ? 1 : Math.min(1, _h.d / (st || 1));
      for (let i = 1; i <= n; i++) { const k = i / n; if (k > end + .001 && i > 1) break; B.copy(p).addScaledVector(v, dt * k); if (!you.gone && this.off(B.x + you.vx * dt * (1 - k), B.y + you.vy * dt * (1 - k), B.z + you.vz * dt * (1 - k)) < s.r) { this.hurt(s.dmg, p.x - v.x * .2, p.y, p.z - v.z * .2); this.pop(s, B); return false; } }
      if (_h.k !== 'none') { this.pop(s, B.copy(p).addScaledVector(v, dt * end)); if (_h.k === 'bld') this.arms.damage(_h.t, _h.b, s.dmg * 1.5, p); return false; } p.addScaledVector(v, dt); if (s.t > s.l) { this.pop(s, p); return false; } return true;
    });
  }
  pop(s, p) {
    const q = D.copy(p), d = this.far(q); if (s.k === 'orb') { this.fx.emit(q, Z0, { l: .16, s0: 9, s1: 5, c: HOT, a: 1, k: K.glow, drag: 0 }); for (let i = 0; i < 9; i++) { const a = R() * T; this.fx.emit(q, A.set(Math.cos(a) * 9, (R() - .3) * 9, Math.sin(a) * 9), { l: .6 + R() * .4, s0: 1, s1: 2.8, c: [.42, .16, .34], a: .9, k: K.puff, drag: 2.6 }); } this.sound.alien('pop', d); if (this.off(q.x, q.y, q.z) < 4.5 && this.off(q.x, q.y, q.z) > s.r) this.hurt(s.dmg * .5, q.x, q.y, q.z); return; }
    const c = s.k === 'glob' ? GREEN : HOT; this.fx.emit(q, Z0, { l: .08, s0: s.w ? .8 : 1.9, s1: s.w ? .3 : .6, c, a: 1, k: K.glow, drag: 0 }); for (let i = 0; i < 5; i++) this.fx.emit(q, A.set((R() - .5) * 9, R() * 6, (R() - .5) * 9), { l: .3 + R() * .3, s0: .18, s1: .03, c, a: 1, k: K.glow, g: 12, drag: 1 }); if (s.k === 'glob') this.sound.alien('splat', d + 20); else this.sound.alien('zap', d);
  }

  // ---- the base ----
  tower(h, dt) {
    const you = this.you; h.flash = Math.max(0, h.flash - dt * 5); h.ph += dt; const d = Math.hypot(you.x - h.X, you.z - h.Z), e = Math.hypot(d, you.y - h.Y), k = h.hp / h.max; h.orb -= dt; h.whip -= dt;
    if (h.volley > 0) { h.charge = Math.min(1, h.charge + dt * 1.6); if (h.charge >= 1) { h.volley--; h.charge = h.volley ? .55 : 0; const a = R() * T; this.fire({ k: 'orb', x: h.X + Math.cos(a) * 3, y: h.y + 44, z: h.Z + Math.sin(a) * 3, vx: Math.cos(a) * 13, vy: 21, vz: Math.sin(a) * 13, top: you.low ? 40 + this.town.lv * 3 : 235, l: you.low ? 8 : 9, dmg: 11, r: 1.1 }); this.sound.alien('orb', this.far(h)); } } else { h.charge *= Math.exp(-3 * dt); if (h.orb < 0) { h.orb = 1.2 + R(); if (!you.gone && e < (you.low ? 520 : 1800) && this.pay(2.5)) { h.volley = k < .5 || this.town.lv > 2 ? 2 : 1; h.orb = 4.5 + R() * 3.5; } } }
    if (k < .7 && R() < dt * (1 - k) * 9) { const a = R() * T, r = 5 + R() * 7; this.fx.emit(A.set(h.X + Math.cos(a) * r, h.y + 8 + R() * 26, h.Z + Math.sin(a) * r), B.set(.8, 5 + R() * 3, .4), { l: 2 + R() * 1.5, s0: 2, s1: 7, c: [.17, .14, .18], a: .85, k: R() < .3 ? K.fire : K.puff, drag: .4, g: -.4 }); }
    if (!h.arms.length) for (let i = 0; i < 7; i++) { const a = i / 7 * T + .3; h.arms.push({ i, a, st: 'idle', T: 0, root: new V3(), tip: new V3(h.X + Math.cos(a) * 20, h.y + 12, h.Z + Math.sin(a) * 20), to: new V3() }); }
    for (const a of h.arms) { // seven thick tentacles around the trunk
      const c = Math.cos(a.a), s = Math.sin(a.a), t = a.tip, go = (x, y, z, sp) => { D.set(x, y, z).sub(t); const l = D.length(), m = Math.min(l, sp * dt); if (l > 1e-3) t.addScaledVector(D, m / l); return l - m; }; a.root.set(h.X + c * 5.6, h.y + 18.2, h.Z + s * 5.6); a.T += dt;
      if (a.st === 'idle') { const w = h.ph * .7 + a.i * 2.1, r = 21 + Math.sin(w) * 5, b = a.a + Math.sin(w * .8) * .35; go(h.X + Math.cos(b) * r, h.y + 13 + Math.cos(w * 1.3 + a.i) * 9, h.Z + Math.sin(b) * r, 11); if (!you.gone && h.whip < 0 && d < 37 && you.y < h.y + 42 && Math.cos(Math.atan2(you.z - h.Z, you.x - h.X) - a.a) > .72 && this.pay(1.5)) { h.whip = 1.5 + R(); a.st = 'wind'; a.T = 0; this.sound.alien('whip', this.far(h)); } }
      else if (a.st === 'wind') { go(h.X + c * 12, h.y + 36, h.Z + s * 12, 42); if (a.T > .6) { a.st = 'whip'; a.T = 0; a.to.set(you.x + you.vx * .25, Math.max(this.ground(you.x, you.z, you.y) + .8, you.y + you.vy * .25 - .4), you.z + you.vz * .25); const x = a.to.x - h.X, z = a.to.z - h.Z, l = Math.hypot(x, z); if (l > 38) { a.to.x = h.X + x / l * 38; a.to.z = h.Z + z / l * 38; } } }
      else { const l = go(a.to.x, a.to.y, a.to.z, 100); if (a.st === 'whip' && !you.gone && this.off(t.x, t.y, t.z) < 2.4) { this.hurt(15, t.x, t.y, t.z); this.throw(h.X, h.Z, 17, 10); this.sound.alien('smack', this.far(t)); a.st = 'rest'; a.T = 0; } else if (a.st === 'whip' && l < .5) { this.dirt(t.x, t.y, t.z, 3); this.arms.kick(.2); this.sound.alien('smack', this.far(t)); a.st = 'rest'; a.T = 0; } if (a.T > .7) a.st = 'idle'; }
    }
  }
  fall() { // the base goes down, and everything it kept alive with it
    const h = this.hive, t = this.town; h.hp = 0; t.free = true; this.end = { t: 0, n: 0, h }; h.volley = 0; this.shot = []; this.since = 9; this.save(); this.sound.alien('horndown', this.far(h)); for (const k of ['crawl', 'troop', 'disc', 'walk', 'pods']) for (const u of [...this[k]]) if (!u.dead) this.arms.at(.5 + R() * 2.6, () => { if (!u.dead) this.slay(u, { x: u.X + R() - .5, z: u.Z + R() - .5 }, 6); });
  }
  ending(dt) {
    const E = this.end, h = E.h, W = this.arms.wreck; E.t += dt; h.flash = Math.max(0, h.flash - dt * 5); h.ph += dt * 3; const n = E.t < 2.8 ? Math.floor(E.t * 4.5) : 12; while (E.n < n) { E.n++; const a = R() * T, p = D.set(h.X + Math.cos(a) * (6 + R() * 8), h.y + 3 + R() * 34, h.Z + Math.sin(a) * (6 + R() * 8)).clone(); this.fx.boom(p, 5 + R() * 4, h.y, { air: p.y > h.y + 8 }); W.flash(p, 8); h.flash = .6; this.goo(p.x, p.y, p.z, 1.6); this.sound.boom(this.far(p), 9); this.arms.kick(Math.min(.35, 30 / (this.far(p) + 40))); }
    if (E.t > 2.8 && !E.big) { E.big = true; const p = D.set(h.X, h.y + 16, h.Z).clone(); this.fx.boom(p, 34, h.y, {}); this.fx.emit(p, Z0, { l: .5, s0: 150, s1: 40, c: [1.6, 4.2, .9], a: 1, k: K.glow, drag: 0 }); W.flash(p, 34); W.dome(p, 36); W.dome(p, 60); W.scar(h.X, h.Z, 26, h.y); W.debris(p, 60, 30, [.13, .06, .21], 1.3); W.debris(p, 30, 26, [.35, .8, .15], .5); this.goo(p.x, p.y, p.z, 5); W.smokeAt(h.X, h.y + 1, h.Z, 7, 18, true); for (let i = 0; i < 4; i++) W.smokeAt(h.X + (R() - .5) * 18, h.y, h.Z + (R() - .5) * 18, 3, 12 + R() * 10, true); this.sound.boom(this.far(p) * .5, 40); this.arms.kick(Math.min(1.1, 90 / (this.far(p) + 60))); this.life.panic(h.X, h.Z, 90); }
    if (E.t > 3.8 && !E.told) { E.told = true; this.hp = 100; const n = this.towns.length, k = this.towns.filter((t) => t.free).length, [q] = this.near(); this.sound.alien('free', 0); this.ui.freed(h.town, k, n, q); }
    if (E.t > 4 && E.t < 12 && R() < dt * 3.2) this.rocket(h); if (E.t > 13 || E.told && Math.hypot(h.X - this.pl.pos.x, h.Z - this.pl.pos.z) > 2500) { const s = this.timer; this.clear(); this.timer = s; }
  }
  rocket(h) { // fireworks over the free town
    const a = R() * T, r = R() * 70, p = new V3(h.X + Math.cos(a) * r, h.y + 45 + R() * 45, h.Z + Math.sin(a) * r), c = [[4, .9, .4], [4, 2.6, .5], [.5, 2.2, 4], [3.6, .6, 2.6], [.8, 3.8, 1]][R() * 5 | 0], soft = c.map((v) => .12 + v * .2); for (let i = 0; i < 6; i++) this.fx.emit(A.set(p.x, h.y + (p.y - h.y) * (i / 6), p.z), Z0, { wait: i * .08, l: .3, s0: .6, s1: .1, c: [3, 2, 1], a: 1, k: K.glow, drag: 0 });
    this.arms.at(.55, () => { this.fx.emit(p, Z0, { l: .2, s0: 30, s1: 12, c: c.map((v) => v * .6), a: 1, k: K.glow, drag: 0 }); for (let i = 0; i < 60; i++) { const u = R() * 2 - 1, b = R() * T, q = Math.sqrt(1 - u * u), s = i % 4 ? 38 + R() * 7 : 22 + R() * 10; this.fx.emit(p, A.set(Math.cos(b) * q * s, u * s, Math.sin(b) * q * s), i % 4 ? { l: 1.2 + R() * .7, s0: 1.9, s1: .3, c, a: 1, k: K.glow, g: 6, drag: 1.4 } : { l: 1.5 + R() * .6, s0: 1.6, s1: 5, c: soft, a: .85, k: K.puff, g: 3, drag: 1.5 }); } this.sound.alien('firework', this.far(p)); });
  }

  // ---- a town wakes up when you come near ----
  enter(t) {
    const G = this.gangs.list, W = this.gangs.wait, gt = this.troop.filter((u) => u.gang), gc = this.crawl.filter((u) => u.gang); this.clear(); this.gangs.list = G; this.gangs.wait = W; this.troop.push(...gt); this.crawl.push(...gc); this.town = t; const h = this.hive = t.hive, L = LEVELS[t.lv]; this.life.brave = true; h.arms = []; h.y = this.w.heightAt(h.X, h.Z); h.Y = h.y + shape.HIVE.heart; h.volley = 0; h.orb = 4; this.calm = Math.max(this.calm, 2.5); this.pot = 1; let a = t.lv * 1.7;
    for (let i = 0, n = 0; n < PODS && i < 70; i++) { a += 1.257 + R() * .5; const r = 27 + R() * 38, x = h.X + Math.cos(a) * r, z = h.Z + Math.sin(a) * r, y = this.w.heightAt(x, z); if (this.w.coverAt(x, z) === C.water || Math.abs(y - h.y) > 9) continue; const q = this.w.roadAt(x, z, y + 1.5, 1.5); if (q && q.kind < 7) continue; let bad = false; this.w.buildingAt(x, z, 2.4, () => { bad = true; }); if (bad || this.pods.some((p) => Math.hypot(p.X - x, p.Z - z) < 12)) continue; n++; this.pods.push({ foe: true, kind: 'pod', mid: 0, X: x, y, Y: y + 1.75, Z: z, r: 1.6, hp: 240, max: 240, worth: .06, flash: 0, ph: R() * 6, yaw: R() * 6 }); }
    for (let i = 0; i < L.n[0]; i++) this.crawl.push(crawler.make(this, ...this.ring(26, 200))); for (let i = 0; i < L.n[3]; i++) this.troop.push(trooper.make(this, ...this.ring(24, 150))); for (let i = 0; i < L.n[1]; i++) this.walk.push(walker.make(this, ...this.ring(55, 130))); for (let i = 0; i < L.n[2]; i++) this.disc.push(saucer.make(this, ...this.ring(60, 240), 40 + R() * 30));
  }
  reinforce(dt) { // the base sends out replacements
    const L = LEVELS[this.town.lv], h = this.hive, t = this.timer, live = (k) => this[k].filter((u) => !u.dead && !u.gang).length; for (const [k, n, wait] of [['crawl', L.n[0], 5.5 - this.town.lv * .7], ['walk', L.n[1], 48 - this.town.lv * 4], ['disc', L.n[2], 24 - this.town.lv * 2], ['troop', L.n[3], 7.5 - this.town.lv * .8]]) { if (live(k) >= n) { t[k] = Math.max(t[k], wait * .6); continue; } if ((t[k] -= dt) > 0) continue; t[k] = wait * (.8 + R() * .4);
      if (k === 'crawl') { const a = R() * T, r = 17 + R() * 10; this.crawl.push(crawler.make(this, h.X + Math.cos(a) * r, h.Z + Math.sin(a) * r, 1)); } else if (k === 'troop') { const [x, z] = this.ring(18, 70); this.troop.push(trooper.make(this, x, z, 1)); this.sound.alien('grab', this.far({ X: x, Y: h.y, Z: z })); } else if (k === 'walk') { const [x, z] = this.ring(45, 90); this.walk.push(walker.make(this, x, z, 1)); this.sound.alien('horn', this.far(h)); } else { const u = saucer.make(this, h.X, h.Z); u.Y = h.y + 60; u.vy = 10; this.disc.push(u); } }
  }

  // ---- once a frame. dt is 0 while the game is paused ----
  update(dt) {
    const p = this.pl, you = this.you, V = p.vel; if (this.down > 0 && (this.down -= dt) <= 0) this.ui.back(this.town); this.calm = Math.max(0, this.calm - dt); this.since += dt; if (this.since > 5 && this.down <= 0) this.hp = Math.min(100, this.hp + 14 * dt); this.red = Math.max(0, this.red - dt * 1.5); if (dt > 0 && this.hp < 31 && this.down <= 0) this.sound.alien('low'); if (!this.on) { this.show(0); return; }
    you.x = p.pos.x; you.y = p.pos.y + MID[p.form]; you.z = p.pos.z; you.vx = V.x; you.vy = V.y; you.vz = V.z; you.form = p.form; you.low = p.form !== 'jet' && !(p.person.sky && p.agl > 60) || p.agl < 28 && p.speed < 45; you.gone = this.down > 0 || this.calm > 0 || !!p.pending || !!p.inTunnel || !!this.end;
    if (dt > 0) {
      const [t, d] = this.near(), wake = p.form === 'jet' ? WAKE.jet : WAKE.low; if (!this.end) { if (t && t !== this.town && d < wake && this.w.tileAt(t.x, t.z) && !p.pending) this.enter(t); else if (this.town && Math.hypot(this.town.x - you.x, this.town.z - you.z) > SLEEP) { this.save(); this.clear(); } } if (t && t === this.town && d < (p.form === 'jet' ? 1900 : 800) && !t.met && !p.pending && this.down <= 0) { t.met = true; this.ui.met(t); this.sound.alien('horn', 60); }
      if (this.town) { if ((this.keep = (this.keep ?? 10) - dt) < 0) { this.keep = 10; const h = this.hive.hp; if (h !== this.kept && !this.end) { this.kept = h; this.save(); } } const L = LEVELS[this.town.lv]; this.pot = Math.min(5, this.pot + L.rate * (p.form === 'car' ? .85 : 1) * dt); if (this.end) this.ending(dt); else { this.tower(this.hive, dt); this.reinforce(dt); this.bump(dt); } if (this.town) { for (const k in KIND) this[k] = this[k].filter((u) => KIND[k].step(this, u, dt)); for (const u of this.pods) u.flash = Math.max(0, u.flash - dt * 6); trooper.pieces(this, dt); this.shots(dt); } }
      else if (this.gangs.on || this.shot.length || this.gibs.length || this.troop.length || this.crawl.length) { this.pot = Math.min(4, this.pot + .8 * dt); this.bump(dt); for (const k of ['troop', 'crawl']) this[k] = this[k].filter((u) => KIND[k].step(this, u, dt)); trooper.pieces(this, dt); this.shots(dt); }
      this.gangs.update(dt);
    } this.show(dt);
  }
  show(dt) { // hand everything to the graphics card
    const o = this.w.origin, H = this.herd; for (const k in H) H[k].begin(); this.feelers.begin(o); this.lights.begin(o); this.cones.begin(o); const c = this.e.abs, fresh = (this.far2 -= dt || .016) < 0; if (fresh) this.far2 = 1.5;
    if (this.on) for (const t of this.towns) {
      const h = t.hive, d = Math.hypot(t.x - c.x, t.z - c.z), E = this.end && this.end.h === h ? this.end : null; if (t.free && !E || d > 7e4) continue; if (fresh || !h.y) { h.y = this.w.heightAt(h.X, h.Z); h.Y = h.y + shape.HIVE.heart; } const live = h.hp / h.max, k = E ? Math.max(0, 1 - E.t / 2.2) : 1, up = E && E.t > 2.8 ? Math.max(0, 1 - (E.t - 2.8) / .5) : 1, w = .85 + .15 * Math.sin(this.beat = (this.beat || 0) + dt * .5);
      if (d < 15000 && up > .02) { const s = h === this.hive ? h.charge : .35; H.hive.add(this.mat(h.X, h.y - (1 - up) * 12, h.Z, 0, 1).scale(S.set(1 + (1 - up) * .5, up, 1 + (1 - up) * .5)), h.flash, h.ph, E ? 0 : live, .25 + s * .9); }
      if (k > .01) { this.lights.add(h.X, h.y + 24, h.Z, h.X, h.y + 2700, h.Z, 4.6, .34, [.42, 1.5, .24], (.62 + .38 * live) * w * k, .0021); }
    }
    if (this.town || this.troop.length || this.crawl.length || this.gibs.length || this.shot.length) {
      for (const k in KIND) for (const u of this[k]) KIND[k].draw(this, u); trooper.drawPieces(this); for (const u of this.pods) H.pod.add(this.mat(u.X, u.y, u.Z, u.yaw, 1), u.flash, u.ph, 0, 0); const h = this.hive; if (h && (!this.end || this.end.t < 2.8)) for (const a of h.arms) { const t = a.tip, r = a.root, b = D.copy(r).lerp(t, .45), l = r.distanceTo(t); b.x += Math.cos(a.a) * 5; b.z += Math.sin(a.a) * 5; b.y += Math.min(12, 4 + l * .3); this.feelers.add(r, b, t, 1.15, .14, h.ph + a.i * 2, a.st === 'whip' ? .2 : .8); }
      for (const s of this.shot) { const q = s.p, v = s.v, l = v.length() || 1; if (s.k === 'bolt') { const n = Math.min(7, l * .03) / l; this.lights.add(q.x - v.x * n, q.y - v.y * n, q.z - v.z * n, q.x, q.y, q.z, s.w || .72, .36, HOT, 1.1, s.w ? .0022 : .0032); } else if (s.k === 'orb') this.lights.add(q.x, q.y, q.z, q.x, q.y, q.z, 2.1 + Math.sin(s.t * 22) * .25, .40, HOT, 1, .0045); else this.lights.add(q.x, q.y, q.z, q.x, q.y, q.z, .85, .45, GREEN, 1.2, .003); }
    }
    for (const k in H) H[k].end(); this.feelers.end(); this.lights.end(); this.cones.end();
  }
  screen(dt) { this.hud.update(dt, this); }
}

// ---- where a ray meets a round body or a rod. Distance along the ray or -1 ----
function egg(o, d, x, y, z, r, ry) { const k = r / ry, a = o.x - x, b = (o.y - y) * k, c = o.z - z, v = d.y * k, A = d.x * d.x + v * v + d.z * d.z, B = a * d.x + b * v + c * d.z, q = B * B - A * (a * a + b * b + c * c - r * r); if (q < 0) return -1; const s = Math.sqrt(q), t = (-B - s) / A; return t >= 0 ? t : (-B + s) / A >= 0 ? 0 : -1; }
function rod(o, d, ax, ay, az, bx, by, bz, r) { const ux = bx - ax, uy = by - ay, uz = bz - az, wx = o.x - ax, wy = o.y - ay, wz = o.z - az, b = d.x * ux + d.y * uy + d.z * uz, c = ux * ux + uy * uy + uz * uz, e = d.x * wx + d.y * wy + d.z * wz, f = ux * wx + uy * wy + uz * wz, m = c - b * b; let s = m > 1e-6 ? (f - e * b) / m : 0; s = s < 0 ? 0 : s > 1 ? 1 : s; const t = b * s - e; if (t < 0) return -1; const x = wx + d.x * t - ux * s, y = wy + d.y * t - uy * s, z = wz + d.z * t - uz * s, q = x * x + y * y + z * z; return q < r * r ? Math.max(0, t - Math.sqrt(r * r - q)) : -1; }
