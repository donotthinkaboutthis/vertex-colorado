import * as THREE from 'three';
import { traffic, person, skier } from './shapes.js';
import { Part } from '../player/build.js';
import { bitMat } from '../world/props.js';
import { U } from '../world/materials.js';
import { TILE, BRIDGE, TUNNEL, ONEWAY, roadWidth } from '../world/format.js';
import { touch, bounce, slide } from './crash.js';
const COLS = ['#b8b9bd', '#e8e6e1', '#2f3238', '#7c2a24', '#2d4b73', '#4a5a4a', '#8a8378', '#c7a15a', '#5f6d78', '#d9d5cc', '#a8482f'].map((c) => new THREE.Color(c));
const SPD = [31, 17, 24, 17, 15, 12, 9, 6], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), O = new THREE.Vector3(1, 1, 1), E = new THREE.Euler();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), WALL = { vx: 0, vz: 0, r: 0, m: 1e9, I: 1e9 }, _s = {};
const pt = (t, k, o) => { const p = t.lines.pts; o.x = p[k * 3] + t.wx; o.y = p[k * 3 + 1]; o.z = p[k * 3 + 2] + t.wz; return o; };

// Something that follows a mapped line: a car on a road, a person on a pavement, a skier on a run
class Walker { constructor() { this.a = { x: 0, y: 0, z: 0 }; this.b = { x: 0, y: 0, z: 0 }; }
  put(t, i, dir, f = 0) { const L = t.lines; this.t = t; this.i = i; this.dir = dir; this.k = dir > 0 ? L.off[i] : L.off[i + 1] - 1; const n = L.off[i + 1] - L.off[i] - 1; this.k += dir * Math.min(n - 1, Math.floor(f * n)); this.s = 0; this.seg(); this.s = this.len * ((f * n) % 1); }
  seg() { pt(this.t, this.k, this.a); pt(this.t, this.k + this.dir, this.b); const dx = this.b.x - this.a.x, dz = this.b.z - this.a.z; this.len = Math.hypot(dx, dz) || .01; this.dx = dx / this.len; this.dz = dz / this.len; this.gy = (this.b.y - this.a.y) / this.len; }
  end() { const L = this.t.lines; return this.dir > 0 ? this.k + 1 >= L.off[this.i + 1] - 1 : this.k - 1 <= L.off[this.i]; }
  adv(d) { this.s += d; while (this.s > this.len) { this.s -= this.len; if (this.end()) return false; this.k += this.dir; this.seg(); } return true; } }

const plain = (f) => { Part.low = true; const r = f(); Part.low = false; return r; }, near = (e, x, y, z, r) => (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2 < r * r;

export class Life {
  constructor(engine) {
    this.e = engine; this.w = engine.world; this.cars = []; this.people = []; this.skiers = []; this.density = 1; const s = engine.scene;
    const cm = bitMat({ key: 'car', vPars: 'attribute vec3 aCol; varying vec3 vCol;', vBody: 'vCol=aCol;', fColor: 'float lum=max(bc.r,max(bc.g,bc.b)); gRough=lum<.05?.10:.55; gSpec=lum<.05?.05:.04; if(bc.r>.99&&bc.g<.01&&bc.b>.99){ bc=abs(vCol); gRough=.17; gSpec=.05; } if(vCol.r<0.){ gRough=.95; gSpec=.02; } if(vCol.r<0.) bc=mix(bc*.16,vec3(.030,.024,.022),.55);' }); this.mat = cm; cm.onBeforeCompile = wrapFrag(cm.onBeforeCompile, 'varying vec3 vCol;');
    const mk = (p) => { const m = new THREE.InstancedMesh(p.geo(), cm, 70); m.geometry.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(210), 3)); m.count = 0; m.frustumCulled = false; m.castShadow = true; s.add(m); return m; }, lo = plain(traffic);
    this.lead = []; this.models = traffic().map(([p, len, half, hp, wide, mass], i) => ({ m: mk(p), lo: mk(lo[i][0]), len, half, hp, wide, mass })); // lo: the plain version for cars that are far away
    this.people3d(s); this.w.onDrop = (t) => { this.cars = this.cars.filter((c) => c.t !== t); this.people = this.people.filter((c) => c.t !== t); };
  }
  lane(c) { const k = c.t.lines.kind[c.i], f = c.t.lines.flags[c.i], w = roadWidth(k, f); if (k === 0) return [-3.1, .6, 4.1][c.ln % 3]; if (f & ONEWAY) return k === 1 ? 0 : [-w / 4, w / 4][c.ln % 2]; return k <= 4 ? [w * .15, w * .34][c.ln % 2] : w * .21; }
  spawn(p, first) { // choose a mapped road near the player, busier roads first
    const T = [...this.w.tiles.values()].filter((t) => this.w.tileDist(t.x, t.z, p) < 900); if (!T.length) return; for (let n = 0; n < 24; n++) { const t = T[Math.floor(Math.random() * T.length)], L = t.lines; if (!L.kind.length) continue; const i = Math.floor(Math.random() ** 2.2 * L.kind.length), k = L.kind[i]; if (k > 6 || k === 6 && Math.random() < .55 || k === 1 && Math.random() < .5) continue; const c = new Walker(); c.put(t, i, L.flags[i] & ONEWAY || Math.random() < .5 ? 1 : -1, Math.random()); const d = Math.hypot(c.a.x - p.x, c.a.z - p.z); if (d > 1000 || d < (first ? 60 : 280)) continue;
      c.ln = Math.floor(Math.random() * 6); const r = Math.random(); c.m = k <= 2 && r < .2 ? 3 : r < .26 ? 4 : r < .43 ? 2 : r < .62 ? 1 : r < .74 ? 5 : r < .81 ? 6 : r < .84 && k > 1 && k < 6 ? 7 : 0; c.col = COLS[Math.floor(Math.random() * COLS.length)]; c.f = .85 + Math.random() * .3; c.v = SPD[k] * .8; c.off = this.lane(c); c.yaw = null; c.hit = 0; this.cars.push(c); return; }
  }
  turn(c) { // carry on along the straightest road, or the one with the same name
    let best = null, bs = -1e9; const n = c.t.lines.names[c.t.lines.name[c.i]]; this.w.joins(c.b.x, c.b.z, (t, i, dir) => { if (t === c.t && i === c.i) return; const L = t.lines; if (dir < 0 && L.flags[i] & ONEWAY) return; const a = dir > 0 ? L.off[i] : L.off[i + 1] - 1, p = L.pts, b = a + dir, dx = p[b * 3] - p[a * 3], dz = p[b * 3 + 2] - p[a * 3 + 2], h = Math.hypot(dx, dz) || 1, dot = (dx * c.dx + dz * c.dz) / h; if (dot < -.35) return; const s = dot + (L.names[L.name[i]] === n ? .7 : 0) + Math.random() * .9 - L.kind[i] * .05; if (s > bs) { bs = s; best = [t, i, dir]; } }); if (!best) return false; const r = c.s; c.put(...best); c.s = Math.min(r, c.len); return true; }
  traffic(dt, pl) {
    const p = pl.pos, want = Math.round((pl.form === 'jet' && pl.agl > 900 ? 40 : 110) * this.density), o = this.w.origin, L = this.lead; if (this.cars.length < want) for (let i = 0; i < (this.fresh ? 40 : 3); i++) this.spawn(p, this.fresh); if (this.cars.length > 30) this.fresh = false; for (const m of this.models) m.n = m.k = 0;
    const me = pl.form !== 'jet' && pl.box ? pl.box : null; this.still = me && pl.speed < 1.5 ? (this.still || 0) + dt : 0;
    this.cars = this.cars.filter((c) => {
      const x = c.X ?? c.a.x, z = c.Z ?? c.a.z, far = Math.hypot(x - p.x, z - p.z); if (far > 1150) return false; if (c.free && !this.skid(c, dt)) return true;
      const k = c.t.lines.kind[c.i], md = this.models[c.m], hl = md.len / 2, lane = this.lane(c), slip = c.off - lane; let v = SPD[k] * c.f * (c.m === 3 ? .85 : 1), gap = 1e9, go = lane, tight = false; L.length = 0;
      // look ahead: slow down behind others, steer around whatever stands still in the way
      const see = (dx, dz, hw, hl2, fixed) => { const al = dx * c.dx + dz * c.dz; if (al < -hl - 6 || al > 60) return; const w = dz * c.dx - dx * c.dz, half = hw + md.wide, d = al - hl - hl2; if (al > 0 && Math.abs(w) < half + (fixed ? .15 : .1)) gap = Math.min(gap, d); if (fixed && al > -hl - hl2 - 1.5 && al < 34 && Math.abs(w + slip) < half + .3) L.push(w + slip, half + .75); };
      for (const q of this.cars) { if (q === c || q.X === undefined) continue; const dx = q.X - x, dz = q.Z - z; if (dx * dx + dz * dz > 3600) continue; if (q.free) { const b = q.box, u = Math.abs(b.fx * c.dx + b.fz * c.dz), s = Math.sqrt(Math.max(0, 1 - u * u)); see(dx, dz, b.hl * s + b.hw * u, b.hl * u + b.hw * s, q.rest > 0); } else { const s = q.dx * c.dx + q.dz * c.dz; if (s > .2) see(dx, dz, .9, this.models[q.m].len / 2, false); else if (s < -.3) { const al = dx * c.dx + dz * c.dz; if (al > 0 && al < 55 && dz * c.dx - dx * c.dz < 0) tight = true; } } }
      const low = me && Math.abs(p.y - (c.Y ?? c.a.y)) < 4; if (low && far < 60) { const u = Math.abs(me.fx * c.dx + me.fz * c.dz), s = Math.sqrt(Math.max(0, 1 - u * u)), al = (p.x - x) * c.dx + (p.z - z) * c.dz; see(p.x - x, p.z - z, me.hl * s + me.hw * u + .4, me.hl * u + me.hw * s + 1, this.still > 1.5); if (al > 0 && gap < 6 && pl.speed < 3) { c.wait = (c.wait || 0) + dt; if (c.wait > 3) { c.wait = -5 - Math.random() * 6; pl.audio?.honk(far); } } }
      if (L.length) { let a = 0, b = 0; for (let i = 0; i < L.length; i += 2) { a = Math.max(a, L[i] + L[i + 1]); b = Math.min(b, L[i] - L[i + 1]); } const s = a < -b ? a : b; if (s > 0 || !tight) { go = lane + s; v = Math.min(v, 7); gap += 1.7; } }
      if (c.rush > 0) { c.rush -= dt; v *= 1.55; } if (gap < 50) v = Math.min(v, Math.max(0, (gap - 2.5) * .75)); if (c.hit > 0) { c.hit -= dt; v = 0; }
      c.v += Math.max(-9 * dt, Math.min(3.2 * dt, v - c.v)); if (!c.adv(c.v * dt) && !this.turn(c)) return false; const m = .5 * Math.min(6, c.v) * dt, side = clamp((go - c.off) * Math.min(1, dt * (go === lane ? .9 : 1.6)), -m, m); c.off += side;
      c.X = c.a.x + c.dx * c.s - c.dz * c.off; c.Z = c.a.z + c.dz * c.s + c.dx * c.off; const y = c.a.y + c.gy * c.s + .14; c.Y = c.lift ? y + (c.lift *= Math.exp(-3 * dt)) : y; if (c.lift && Math.abs(c.lift) < .01) c.lift = 0;
      const ty = Math.atan2(-c.dx, -c.dz) - (dt ? Math.atan2(side, Math.max(1, c.v) * dt) * .9 : 0); c.yaw = c.yaw === null ? ty : c.yaw + Math.atan2(Math.sin(ty - c.yaw), Math.cos(ty - c.yaw)) * Math.min(1, dt * Math.min(5, .3 + c.v)); return true;
    });
    if (dt > 0) this.bumps(dt, pl, me);
    for (const c of this.cars) { const md = this.models[c.m], fine = near(this.e.abs, c.X, c.Y, c.Z, 80), im = fine ? md.m : md.lo, n = fine ? md.n++ : md.k++; if (n >= 70) continue; const t = c.tip; M.compose(P.set(c.X - o.x, c.Y - o.y, c.Z - o.z), Q.setFromEuler(E.set(Math.atan(c.free ? c.gy2 : c.gy) + (t ? t[0] : 0), c.yaw, t ? t[1] : 0, 'YXZ')), O); im.setMatrixAt(n, M); im.geometry.attributes.aCol.setXYZ(n, c.col.r, c.col.g, c.col.b); }
    for (const { m, lo, n, k } of this.models) for (const [q, c] of [[m, n], [lo, k]]) { q.count = Math.min(70, c); q.instanceMatrix.needsUpdate = q.geometry.attributes.aCol.needsUpdate = true; }
  }

  // ---- crashes: a car that was hit slides and spins on its own until it comes to rest
  outline(c) {
    const m = this.models[c.m], b = c.box ||= { hl: m.len / 2, hw: m.wide, m: m.mass, I: m.mass * (m.len ** 2 + 4 * m.wide ** 2) / 12, x: 0, z: 0, vx: 0, vz: 0, r: 0 };
    if (!c.free) { b.x = c.X; b.z = c.Z; b.vx = c.dx * c.v; b.vz = c.dz * c.v; b.r = 0; b.fx = -Math.sin(c.yaw); b.fz = -Math.cos(c.yaw); } return b;
  }
  loosen(c, h, v) { // takes a car off its lane. v: how hard it was hit, h: from which side
    if (!c.free) { c.free = true; c.v = c.vy = 0; c.gy2 = c.gy; c.tip = [0, 0, 0, 0]; } c.rest = 0; const b = c.box, k = Math.min(1, v / 16) * (b.m > 3 ? .3 : 1), u = h.nx * b.fx + h.nz * b.fz, w = h.nz * b.fx - h.nx * b.fz; c.tip[2] += u * k * 1.6; c.tip[3] += w * k * 2.6; if (v > 11) c.vy = Math.max(c.vy, Math.min(4.6, (v - 9) * .26) / Math.sqrt(b.m));
  }
  skid(c, dt) { // true once it is back in its lane
    const b = c.box, w = this.w, t = c.tip; if (c.rest > 1.2) c.rest += dt; else {
      const lively = slide(b, dt); c.yaw -= b.r * dt; b.fx = -Math.sin(c.yaw); b.fz = -Math.cos(c.yaw); if (lively < .12) { b.vx = b.vz = b.r = 0; c.rest += dt; } else c.rest = 0;
      if (lively > .5) for (const s of [b.hl - 1, 1 - b.hl]) w.buildingAt(b.x + b.fx * s, b.z + b.fz * s, 1, (i, q, nx, nz, d, y1, y0) => { if (c.Y > y1 - 1 || c.Y + 1.4 < y0) return; b.x += nx * d; b.z += nz * d; WALL.x = b.x + b.fx * s - nx; WALL.z = b.z + b.fz * s - nz; WALL.nx = -nx; WALL.nz = -nz; const v = bounce(b, WALL, WALL); if (v > 4) this.noise(c, v); });
      const at = (s) => w.surface(b.x + b.fx * s, b.z + b.fz * s, c.Y + .8, _s).y, f = at(b.hl * .62), r = at(-b.hl * .62), g = (f + r) / 2; c.vy -= 15 * dt; c.Y += c.vy * dt; if (c.Y < g) { if (c.vy < -2.5) this.noise(c, -c.vy); c.Y = Math.max(g, c.Y); c.vy = 0; } c.gy2 += ((f - r) / (b.hl * 1.24) - c.gy2) * Math.min(1, dt * 9);
      for (const i of [0, 1]) { t[i + 2] += (-t[i] * 90 - t[i + 2] * 5) * dt; t[i] = clamp(t[i] + t[i + 2] * dt, -.24, .24); } c.X = b.x; c.Z = b.z; b.y = c.Y + 1;
    }
    if (c.stay || c.rest < c.f * 2.6) return false; // the driver takes a breath, then carries on if the car still points down the road
    let al = (c.X - c.a.x) * c.dx + (c.Z - c.a.z) * c.dz - c.s; if (al > 0 ? !c.adv(al) : (c.s + al < 0)) { c.stay = true; return false; } if (al < 0) c.s += al; const off = (c.Z - c.a.z) * c.dx - (c.X - c.a.x) * c.dz, turn = c.yaw - Math.atan2(-c.dx, -c.dz);
    if (Math.abs(off - this.lane(c)) > 4 || Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 1 || (c.hp ?? 99) < 12) { c.stay = true; return false; } c.off = off; c.lift = c.Y - (c.a.y + c.gy * c.s + .14); c.free = false; c.tip = null; c.v = 0; return true;
  }
  noise(c, v) { const d = Math.hypot(c.X - this.e.abs.x, c.Z - this.e.abs.z); this.fxp?.audio?.crash(v * .7, d); }
  bumps(dt, pl, me) {
    this.fxp = pl; const p = pl.pos, hot = []; let hit = null, best = 0;
    if (me && pl.form !== 'foot') for (const c of this.cars) { // the player against everything close by
      if (Math.abs(c.X - p.x) > 13 || Math.abs(c.Z - p.z) > 13 || p.y > c.Y + this.models[c.m].half * 2 + .3 || p.y < c.Y - 2.5) continue; const b = this.outline(c), h = touch(me, b); if (!h) continue;
      const v = bounce(me, b, h, .16, pl.form === 'car' ? .22 : .5), k = me.m / (me.m + b.m); me.x -= h.nx * h.d * (1 - k); me.z -= h.nz * h.d * (1 - k); this.loosen(c, h, v); b.x += h.nx * h.d * k; b.z += h.nz * h.d * k; if (v > best) { best = v; hit = { c, x: h.x, z: h.z, nx: h.nx, nz: h.nz }; }
    }
    if (hit || best > 0) pl.box = me; if (best > 1.2) this.crunch(hit, best, pl);
    for (const c of this.cars) if (c.free && c.rest === 0) hot.push(c); // then those still sliding against the rest
    for (const c of hot) for (const q of this.cars) { if (q === c || Math.abs(q.X - c.X) > 14 || Math.abs(q.Z - c.Z) > 14 || Math.abs(q.Y - c.Y) > 2.4) continue; const a = c.box, b = this.outline(q), h = touch(a, b); if (!h) continue; const v = bounce(a, b, h), k = a.m / (a.m + b.m); a.x -= h.nx * h.d * (1 - k); a.z -= h.nz * h.d * (1 - k); this.loosen(q, h, v); b.x += h.nx * h.d * k; b.z += h.nz * h.d * k; if (v > 3) { this.noise(q, v); pl.arms?.dent(q, v * .8, h.x, h.z); } }
  }
  crunch(h, v, pl) { // sparks, noise and a dent
    const now = performance.now(), c = h.c; pl.cam.shake = Math.max(pl.cam.shake, Math.min(.8, v * .03)); if (v > 3) pl.fx.sparks(P.set(h.x, pl.pos.y, h.z), Math.min(26, 5 + (v | 0)), 8 + v * .55, .55); if (!(c.cd > now - 160)) pl.audio?.crash(v); c.cd = now; if (!(c.toot > now) && c.m !== undefined) { c.toot = now + 2500; if (Math.random() < .7) pl.audio?.honk(6, .35); } pl.arms?.dent(c, v * (pl.form === 'car' ? 1 : .8), h.x, h.z);
  }
  people3d(s) {
    const N = 160, mk = (geo, key, ski) => { const m = new THREE.InstancedMesh(geo, null, N); geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2)); const mt = bitMat({ key, vPars: 'attribute vec3 aCol; attribute vec2 aW; varying vec3 vCol;', vBody: `vCol=aCol; if(aGlow>9.){ float arm=step(11.5,aGlow), sg=(aGlow<10.5||aGlow>11.5&&aGlow<12.5)?1.:-1.; float py=arm>.5?1.42:.82; float an=sin(aW.x)*sg*.62*min(aW.y,1.); ${ski ? 'an=arm>.5?-.7:.25;' : 'if(arm>.5&&aW.y>1.5) an=2.7+sin(uTime*9.+aW.x)*.3;'} float ca=cos(an),sa=sin(an); vec3 q=transformed; q.y-=py; transformed.yz=vec2(q.y*ca-q.z*sa+py,q.y*sa+q.z*ca); }`, fColor: `if(max(bc.r,max(bc.g,bc.b))>.99&&min(bc.r,min(bc.g,bc.b))<.01){ float h=fract(dot(vCol,vec3(127.1,311.7,74.7))), h2=fract(h*17.3); gRough=.88; gSpec=.03; if(bc.b>.5&&bc.g>.5){ gRough=.48; gThru=.7; } // every person gets a different mix of clothes, skin and hair
      if(bc.r>.99) bc=vCol; else if(bc.g<.01) bc=h<.3?vec3(.030,.052,.10):h<.5?vec3(.05,.05,.058):h<.7?vec3(.26,.20,.13):h<.85?vec3(.10,.12,.09):vec3(.18,.19,.22); else if(bc.b>.5) bc=h2<.4?vec3(.68,.38,.25):h2<.65?vec3(.50,.26,.15):h2<.85?vec3(.27,.13,.075):vec3(.12,.058,.035); else bc=h2<.3?vec3(.035,.022,.016):h2<.55?vec3(.11,.055,.028):h2<.75?vec3(.42,.26,.10):h2<.9?vec3(.012):vec3(.34,.33,.32); }` }); mt.onBeforeCompile = wrapFrag(mt.onBeforeCompile, 'varying vec3 vCol;'); m.material = mt; m.count = 0; m.frustumCulled = false; m.castShadow = true; s.add(m); return m; };
    this.pm = mk(person().geo(), 'person', false); this.sm = mk(skier().geo(), 'skier', true); this.pl = mk(plain(person).geo(), 'person', false); this.sl = mk(plain(skier).geo(), 'skier', true);
  }
  crowd(dt, pl) {
    const p = pl.pos, o = this.w.origin, T = [...this.w.tiles.values()].filter((t) => this.w.tileDist(t.x, t.z, p) < 260), want = pl.agl > 400 ? 0 : Math.round(120 * this.density); this.alarm = Math.max(0, (this.alarm || 0) - dt); for (let n = 0; n < (this.alarm ? 2 : 10) && (!this.alarm || this.brave) && this.people.length < want && T.length; n++) { const t = T[Math.floor(Math.random() * T.length)], L = t.lines; if (!L.kind.length) continue; const cx = Math.max(0, Math.min(31, Math.floor((p.x - t.wx + (Math.random() - .5) * 460) / 64))), cz = Math.max(0, Math.min(31, Math.floor((p.z - t.wz + (Math.random() - .5) * 460) / 64))), q0 = cz * 32 + cx, c0 = t.gr.o[q0], cn = (t.gr.o[q0 + 1] - c0) / 2, b = t.gb.o[q0 + 1] - t.gb.o[q0]; if (!cn || b < 2 && Math.random() < .97 || b < 5 && Math.random() < .6) continue; const i = t.gr.d[c0 + Math.floor(Math.random() * cn) * 2], k = L.kind[i]; if (k < 3 || k > 9 || k === 8 || L.flags[i] & 3) continue; const c = new Walker(); c.put(t, i, Math.random() < .5 ? 1 : -1, Math.random()); const d = Math.hypot(c.a.x - p.x, c.a.z - p.z); if (d > 260 || d < 25) continue; c.off = (k === 9 ? 0 : roadWidth(k, L.flags[i]) / 2 + .5 + Math.random() * 1.1) * (Math.random() < .5 ? 1 : -1); c.sp = 1.1 + Math.random() * .6; c.ph = Math.random() * 6; c.col = COLS[Math.floor(Math.random() * COLS.length)].clone().offsetHSL(Math.random() * .3, .2, 0); c.h = .92 + Math.random() * .16; this.people.push(c); }
    let n = 0, k = 0; this.people = this.people.filter((c) => { const X = c.X = c.a.x + c.dx * c.s - c.dz * c.off, Z = c.Z = c.a.z + c.dz * c.s + c.dx * c.off, d = Math.hypot(X - p.x, Z - p.z); if (d > 330 || pl.agl > 500) return false; const wow = !(c.fl > 0) && (pl.form === 'mech' || pl.form === 'jet') && d < 26 && Math.abs(p.y - c.a.y) < 40, run = d < 7 && pl.speed > 3 && pl.form !== 'foot' || d < 14 && pl.form === 'foot' && pl.gun.hot > 1.2; let yaw = Math.atan2(-c.dx, -c.dz), w = 1; if (run) { c.fl = 1; } if (wow && !run) { yaw = Math.atan2(X - p.x, Z - p.z); w = c.sp > 1.35 ? 2 : 0; } else { const v = c.sp * (c.fl > 0 ? 3 : 1); if (c.fl > 0) c.fl -= dt * .4; c.ph += v * dt * 4.2; if (!c.adv(v * dt)) { c.dir *= -1; c.k = c.dir > 0 ? c.t.lines.off[c.i] : c.t.lines.off[c.i + 1] - 1; c.s = 0; c.seg(); c.off *= -1; } } const Y = c.Y = Math.max(c.a.y + c.gy * c.s + .05, this.w.heightAt(X, Z)); const fine = near(this.e.abs, X, Y, Z, 34), I = fine ? this.pm : this.pl, G = I.geometry.attributes, i = fine ? n++ : k++; if (i < 160) { M.compose(P.set(X - o.x, Y - o.y, Z - o.z), Q.setFromEuler(E.set(0, yaw, 0)), O.setScalar(c.h)); O.setScalar(1); I.setMatrixAt(i, M); G.aCol.setXYZ(i, c.col.r, c.col.g, c.col.b); G.aW.setXY(i, c.ph, w); } return true; });
    for (const [I, c] of [[this.pm, n], [this.pl, k]]) { const G = I.geometry.attributes; I.count = Math.min(160, c); I.instanceMatrix.needsUpdate = G.aCol.needsUpdate = G.aW.needsUpdate = true; }
  }
  ski(dt, pl) { // skiers follow the real named runs once there is snow on them
    const p = pl.pos, o = this.w.origin, R = this.w.meta.runs, on = U.uSnow.value < 3000; let n = 0, k = 0; if (on) { this.rt = (this.rt || 0) - dt; if (this.rt < 0) { this.rt = 2; this.close = R.filter((r) => { for (let i = 0; i < r.p.length; i += 2) if (Math.hypot(r.p[i] - p.x, r.p[i + 1] - p.z) < 700) return true; return false; }); } if (this.close?.length && this.skiers.length < 90 && pl.agl < 1200) { const r = this.close[Math.floor(Math.random() * this.close.length)], i = Math.floor(Math.random() * (r.p.length / 2 - 1)); this.skiers.push({ r, i, s: Math.random(), v: 6 + Math.random() * 8, ph: Math.random() * 6, a: 5 + Math.random() * 8, col: COLS[Math.floor(Math.random() * COLS.length)].clone().offsetHSL(Math.random(), .5, .05) }); } }
    this.skiers = this.skiers.filter((c) => { const q = c.r.p, x0 = q[c.i * 2], z0 = q[c.i * 2 + 1], dx = q[c.i * 2 + 2] - x0, dz = q[c.i * 2 + 3] - z0, L = Math.hypot(dx, dz) || 1; c.s += c.v * dt / L; c.ph += dt * .9; if (c.s > 1) { c.i++; c.s = 0; if (c.i * 2 + 3 >= q.length) return false; return on; } const w = Math.sin(c.ph) * c.a, X = c.X = x0 + dx * c.s - dz / L * w, Z = c.Z = z0 + dz * c.s + dx / L * w; c.Y = this.w.heightAt(X, Z); if (!on || Math.hypot(X - p.x, Z - p.z) > 1000) return false; const cw = Math.cos(c.ph) * c.a * .9 / c.v, vx = dx / L - dz / L * cw, vz = dz / L + dx / L * cw; const fine = near(this.e.abs, X, c.Y, Z, 34), I = fine ? this.sm : this.sl, i = fine ? n++ : k++; if (i < 160) { M.compose(P.set(X - o.x, c.Y - o.y, Z - o.z), Q.setFromEuler(E.set(-.2, Math.atan2(-vx, -vz), Math.sin(c.ph) * .4, 'YXZ')), O); I.setMatrixAt(i, M); I.geometry.attributes.aCol.setXYZ(i, c.col.r, c.col.g, c.col.b); } return true; }); for (const [I, c] of [[this.sm, n], [this.sl, k]]) { I.count = Math.min(160, c); I.instanceMatrix.needsUpdate = I.geometry.attributes.aCol.needsUpdate = true; }
  }
  scare(x, z, r) { // people run away from a blast, drivers step on it
    this.alarm = 9; this.panic(x, z, r); for (const c of this.cars) if (c.X !== undefined && Math.hypot(c.X - x, c.Z - z) < r * 1.4) { c.rush = 7; c.hit = 0; }
  }
  panic(x, z, r) { // people run away from this spot
    for (const c of this.people) { if (c.X === undefined) continue; const dx = c.X - x, dz = c.Z - z; if (Math.hypot(dx, dz) > r) continue; if (!(c.fl > .5) && dx * c.dx + dz * c.dz < 0) { c.k += c.dir; c.dir *= -1; c.s = c.len - c.s; c.off *= -1; c.seg(); } c.fl = 3 + Math.random() * 2; }
  }
  update(dt, pl) { this.traffic(dt, pl); this.crowd(dt, pl); this.ski(dt, pl); }
  reset() { this.cars = []; this.people = []; this.skiers = []; this.fresh = true; }
}
function wrapFrag(f, decl) { return (s) => { f(s); s.fragmentShader = s.fragmentShader.replace('varying float vGl;', 'varying float vGl; ' + decl); }; }
