import * as THREE from 'three';
import { Part, hex, PAINT } from '../player/build.js';
import { U, fallingMat, fallingDepth, fallenTree } from '../world/materials.js';
import { overMat, K } from '../player/fx.js';
import { Q as BQ, PAD } from '../world/buildings.js';
import { C } from '../world/format.js';
// Everything that is left after something blew up: falling buildings, rubble, burnt cars, thrown people, toppled trees,
// flying bits, scorched ground and the smoke that hangs over it.
const V3 = THREE.Vector3, R = Math.random, M = new THREE.Matrix4(), N = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Qu = new THREE.Quaternion(), P = new V3(), S = new V3(), A = new V3(), Y = new V3(0, 1, 0), E = new THREE.Euler();
const rnd = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + 74.7) * 43758.5453; return v - Math.floor(v); };

function heap(seed) { // a pile of broken walls and beams, one metre across and one high
  const p = new Part(), g = hex('#8d8379'), d = hex('#4b4340'), l = hex('#a89d8f'), ring = (r, j, y0, y1, k) => Array.from({ length: 11 }, (_, i) => [Math.cos(i / 11 * 6.283) * (r + j * rnd(i, seed + k)), y0 + y1 * rnd(i, seed + k + 1), Math.sin(i / 11 * 6.283) * (r + j * rnd(i, seed + k))]); p.loft([ring(.40, .09, -.25, 0, 0), ring(.32, .10, .06, .10, 2), ring(.12, .12, .20, .14, 4)], g);
  for (let i = 0; i < 30; i++) { const a = rnd(i, seed + 6) * 6.283, r = .06 + .40 * Math.sqrt(rnd(i, seed + 7)), w = .05 + .13 * rnd(i, seed + 8), h = .05 + .15 * rnd(i, seed + 9), y = .34 * (1 - r * 1.9) + .05; p.box(Math.cos(a) * r, y, Math.sin(a) * r, w, h, w * (.35 + .6 * rnd(i, seed + 11)), [PAINT, g, PAINT, d, l][i % 5], { rx: rnd(i, seed + 12) * 1.8 - .9, ry: a * 2, rz: rnd(i, seed + 13) * 1.8 - .9, tx: .8 }); }
  for (let i = 0; i < 4; i++) { const a = rnd(i, seed + 21) * 6.283, r = .12 + .26 * rnd(i, seed + 22), h = .30 + .34 * rnd(i, seed + 23); p.box(Math.cos(a) * r, h * .38, Math.sin(a) * r, .14 + .20 * rnd(i, seed + 24), h, .035, PAINT, { ry: a + 1.57, rx: rnd(i, seed + 25) * .5 - .25, rz: rnd(i, seed + 26) * .5 - .25, tx: .5 + .4 * rnd(i, seed + 27), sx: .1 * rnd(i, seed + 28) }); } // corners of walls still standing
  for (let i = 0; i < 5; i++) { const a = rnd(i, seed + 31) * 6.283, r = .10 + .22 * rnd(i, seed + 32); p.box(Math.cos(a) * r, .26, Math.sin(a) * r, .022, .55 + .25 * rnd(i, seed + 33), .022, d, { ry: a, rx: 1.1 * rnd(i, seed + 34) - .2, rz: 1.6 * rnd(i, seed + 35) - .8 }); }
  return p.geo();
}
const share = (g) => { const n = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color', 'aGlow']) n.setAttribute(k, g.attributes[k]); return n; };

export class Wrecks {
  constructor(engine, fx, life, targets, sound) {
    this.e = engine; this.w = engine.world; this.fx = fx; this.life = life; this.T = targets; this.sound = sound; const s = engine.scene;
    const mk = (geo, n, mat = life.mat, col = 'aCol', shadow = true) => { const m = new THREE.InstancedMesh(geo, mat, n); if (col) geo.setAttribute(col, new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; s.add(m); return m; };
    this.falling = []; this.doomed = new Set(); this.wait = []; this.piles = new Map(); this.heaps = [0, 1, 2].map((i) => mk(heap(i * 20 + 3), 420)); this.heapT = 0;
    this.cars = []; this.carM = life.models.map(({ m }) => mk(share(m.geometry), 26)); this.folk = []; this.folkM = [life.pm, life.sm].map((m) => { const g = share(m.geometry), n = mk(g, 70, m.material); g.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(140).fill(2), 2)); return n; });
    this.bits = []; this.bitM = mk(new Part().box(0, 0, 0, 1, .7, .8, PAINT, { tx: .6, tz: .75, sx: .12 }).geo(), 420); this.logs = []; this.logM = [0, 1].map((sp) => mk(share2(this.w.geo[sp].near), 110, fallenTree(sp), 'aC'));
    this.fires = []; this.scars = []; this.scarI = 0; this.overlay(); this.light = new THREE.PointLight('#ffae5a', 0, 0, 1.5); s.add(this.light); this.lightE = 0;
    const ghost = new THREE.Mesh(this.w.bldGeo({ pos: new Uint16Array(12), nor: new Int8Array(12), a: new Uint16Array(12), b: new Uint8Array(12), c: new Uint8Array(12), idx: new Uint16Array([0, 1, 2]), sphere: [0, 0, 0, 1] }), fallingMat()); ghost.customDepthMaterial = fallingDepth(ghost.material.userData.u); ghost.castShadow = ghost.receiveShadow = true; ghost.visible = false; s.add(ghost); // only here so the shader is ready before the first building falls
    this.w.onTile = (t) => this.pileTile(t); const drop = this.w.onDrop; this.w.onDrop = (t) => { drop?.(t); this.piles.delete(t.key); this.heapT = 0; };
  }
  overlay() { // scorch marks and target rings are painted onto whatever the depth buffer shows
    const X = this.e.post.fxU, g = new THREE.InstancedBufferGeometry(), b = new THREE.BoxGeometry(2, 2, 2); g.index = b.index; g.setAttribute('position', b.attributes.position); const n = 140; this.sa = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.sb = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('iA', this.sa); g.setAttribute('iB', this.sb); g.instanceCount = 0;
    const c = this.e.post.comp.uniforms, m = overMat({ uInvV: c.uInvV, uProj: c.uProj }, X, 'attribute vec4 iA,iB; flat varying vec4 vA,vB; flat varying vec3 vO; varying vec3 vP; void main(){ vA=iA; vB=iB; vO=iA.xyz-cameraPosition; float ty=.25+iA.w*.10; vec3 p=iA.xyz+position*vec3(iA.w,iA.w*.5+1.,iA.w); vec4 q=viewMatrix*vec4(p,1.); vP=q.xyz; vZ=-q.z; vec4 hz=haze(vO); vB.w*=1.-hz.a; gl_Position=projectionMatrix*q; }',
      `flat varying vec4 vA,vB; flat varying vec3 vO; varying vec3 vP; uniform mat4 uInvV; float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
      void main(){ float z=gap()+vZ; if(z>1e6) discard; vec3 w=(uInvV*vec4(vP/vZ*z,0.)).xyz-vO; vec3 n=normalize(vec3(vB.x,sqrt(max(.05,1.-vB.x*vB.x-vB.y*vB.y)),vB.y)); float h=abs(dot(w,n)); vec3 q=w-n*dot(w,n); float r=length(q)/vA.w; if(r>1.||h>.35+vA.w*.07) discard;
        float a=atan(q.z,q.x), k=vn(vec2(a*2.6,vB.z*37.))*.5+vn(vec2(a*7.,vB.z*91.))*.3+vn(q.xz*1.4)*.2; float s=smoothstep(.50+k*.5,.16+k*.36,r)*vB.w*smoothstep(.35+vA.w*.07,.1,h); gl_FragColor=vec4(vec3(.018,.013,.012)*s,s); }`); m.side = THREE.BackSide;
    this.scarM = new THREE.Mesh(g, m); this.scarM.frustumCulled = false; this.scarM.renderOrder = 1; this.e.over.add(this.scarM);
    const sg = new THREE.SphereGeometry(1, 28, 16); this.domes = Array.from({ length: 10 }, () => { const d = new THREE.Mesh(sg, overMat({ uK: { value: 0 } }, X, 'varying vec3 vN,vE; void main(){ vN=normalize(mat3(modelViewMatrix)*position); vec4 q=modelViewMatrix*vec4(position,1.); vE=normalize(q.xyz); vZ=-q.z; gl_Position=projectionMatrix*q; }', 'varying vec3 vN,vE; uniform float uK; void main(){ float g=gap(); if(g<0.) discard; float f=pow(1.-abs(dot(normalize(vN),normalize(vE))),3.2); vec3 c=mix(vec3(1.,.93,.82),vec3(1.4,.9,.5),uK); gl_FragColor=vec4(c*f*uK*.55,f*uK*.16); }')); d.frustumCulled = false; d.visible = false; d.renderOrder = 5; d.t = 9; this.e.over.add(d); return d; }); this.domeI = 0;
  }
  ground(x, z, y = 1e5) { return y > 9e4 ? this.w.heightAt(x, z) : this.w.surface(x, z, y, _s).y; }
  soil(x, z) { const c = this.w.coverAt(x, z), h = this.w.heightAt(x, z); if (h > U.uSnow.value) return [.93, .95, 1]; if (this.w.roadAt(x, z, h + 1, 0)) return [.42, .40, .40]; return { [C.conifer]: [.36, .30, .22], [C.water]: [.75, .85, .88], [C.rock]: [.55, .50, .45], [C.urban]: [.52, .48, .42] }[c] || [.56, .45, .31]; }

  // ---- marks and light ----
  scar(x, z, r, y) { const g = y ?? this.w.heightAt(x, z), e = Math.max(1.5, r * .4), hx = this.w.heightAt(x - e, z) - this.w.heightAt(x + e, z), hz = this.w.heightAt(x, z - e) - this.w.heightAt(x, z + e), l = Math.hypot(hx, 2 * e, hz); this.scars[this.scarI++ % 140] = [x, g, z, r, hx / l, hz / l, R(), .82]; }
  dome(p, r) { const d = this.domes[this.domeI++ % 10]; d.t = 0; d.r = r; d.w = [p.x, p.y, p.z]; }
  flash(p, r) { const e = r < 1 ? 34 : Math.min(4200, r * r * 8 + 160); if (e > this.lightE * .7) { this.lightE = e; this.lightP = [p.x, p.y + r * .5, p.z]; } }

  // ---- flying bits ----
  debris(p, n, sp, col, size, vx = 0, vy = 0, vz = 0) { for (let i = 0; i < n; i++) { if (this.bits.length >= 420) this.bits.shift(); const a = R() * 6.283, e = .35 + R() * .9, s = sp * (.4 + R() * .8), k = .55 + R() * .6; this.bits.push({ x: p.x + (R() - .5) * size * 2, y: p.y + R() * size, z: p.z + (R() - .5) * size * 2, vx: Math.cos(a) * Math.cos(e) * s + vx, vy: Math.sin(e) * s + vy, vz: Math.sin(a) * Math.cos(e) * s + vz, s: size * (.35 + R() * .9), c: [col[0] * k, col[1] * k, col[2] * k], a: [R() * 6, R() * 6], w: [(R() - .5) * 16, (R() - .5) * 16], t: 0, l: 2.2 + R() * 2.4, gy: null }); } }
  smokeAt(x, y, z, s, t, hot) { if (this.fires.length > 46) this.fires.shift(); this.fires.push({ x, y, z, s, t, T: t, hot, n: 0 }); }

  // ---- buildings ----
  fell(t, b, from, force = 1) { // from: where the hit came from, the building leans away from it
    const key = t.key + '_' + b; if (this.doomed.has(key) || this.w.state(t, b) === 255) return; this.doomed.add(key); const I = t.bld.info, k = b * 6, c = { t, b, key, x: I[k] + t.wx, y: I[k + 1], z: I[k + 2] + t.wz, H: I[k + 3], A: I[k + 4], from: from ? [from.x, from.z] : null, force, col: [0, 1, 2].map((i) => (t.bld.col[b * 3 + i] / 255) ** 2.2) };
    if (this.falling.length + this.wait.length > 30) { this.gone(c); return; } this.wait.push(c); this.w.one(t, b).then((r) => { this.wait.splice(this.wait.indexOf(c), 1); if (this.w.tiles.get(t.key) !== t) { this.w.mark(t, b, 255); return; } if (r?.mesh) this.drop(c, r.mesh); else this.gone(c); });
  }
  gone(c) { this.w.mark(c.t, c.b, 255); this.pile(c.t, c.b, performance.now()); this.puffs(c, 6); this.debris(P.set(c.x, c.y + c.H * .4, c.z), 5, 10, c.col, .8); }
  drop(c, d) {
    this.w.mark(c.t, c.b, 255); const mat = fallingMat(), u = mat.userData.u, m = new THREE.Mesh(this.w.bldGeo(d), mat); m.customDepthMaterial = fallingDepth(u); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 1; this.e.scene.add(m);
    let lx = R() - .5, lz = R() - .5; if (c.from) { lx = c.x - c.from[0]; lz = c.z - c.from[1]; } const l = Math.hypot(lx, lz) || 1, k = Math.min(1, 9 / Math.max(6, c.H)) * .9 * c.force; u.uLean.value.set(lx / l * k, lz / l * k); u.uFall.value.set(0, c.y - d.base, c.H, .55);
    c.m = m; c.u = u; c.base = d.base; c.k = 0; c.T = Math.min(6.5, .95 + c.H * .036); c.n = 0; this.falling.push(c); this.puffs(c, 5); this.sound?.crumble(this.e.abs.distanceTo(P.set(c.x, c.y, c.z)), c.H, c.T); this.debris(P.set(c.x, c.y + c.H * .5, c.z), 6 + Math.min(16, c.A / 60 | 0), 9 + Math.min(16, c.H * .3), c.col, Math.min(2.4, .5 + Math.sqrt(c.A) * .035));
    const s = Math.min(9, 1.6 + Math.sqrt(c.A) * .11); if (R() < .65 || c.H > 12) this.smokeAt(c.x, c.y + .5, c.z, s, 14 + R() * 16, R() < .7);
  }
  edge(c) { const B = c.t.bld; if (c.parts === undefined) { c.parts = []; for (let i = 0; i < B.own.length; i++) if (B.own[i] === c.b) c.parts.push(i); } const i = c.parts[R() * c.parts.length | 0], a = B.off[i], n = B.off[i + 1] - a, j = R() * n | 0, k = (j + 1) % n, f = R(), F = B.feet; return [(F[(a + j) * 2] * (1 - f) + F[(a + k) * 2] * f) + c.t.wx, (F[(a + j) * 2 + 1] * (1 - f) + F[(a + k) * 2 + 1] * f) + c.t.wz]; }
  puffs(c, n) { // dust rolls out along the foot of the walls, tall ones shed it all the way up
    const near = this.e.abs.distanceTo(P.set(c.x, c.y, c.z)) < 260, s = Math.min(26, 2.4 + Math.sqrt(c.A) * .16 + c.H * .07) * (near ? .62 : 1), col = c.col.map((v) => .30 + v * .38), m = near ? Math.ceil(n * 2.2) : n;
    const one = (y, k, out, up, life, g) => { const [x, z] = this.edge(c), dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz) || 1, v = 1 + (R() - .5) * .16; this.fx.emit(P.set(x, y, z), A.set(dx / l * out, up, dz / l * out), { l: life, s0: k * .5, s1: k * (1.2 + R() * .8), c: [col[0] * v, col[1] * v, col[2] * v], a: .94, k: K.puff, drag: 1.7, g }); };
    for (let i = 0; i < m; i++) one(c.y + R() * s * .4, s * (.7 + R() * .6), s * (1 + R() * 1.3) * (near ? 1.4 : 1), s * (.15 + R() * .5), 1.3 + R() * 1.5 + s * .06, -.3);
    const top = c.H * (1 - (c.k || 0) ** 2); if (c.H > 22 && top > 8) for (let i = 0; i < Math.min(4, 1 + c.H / 45); i++) { const q = s * (.5 + R() * .4); one(c.y + top * (1 - R() * R() * .8), q, q * .9, -c.H * .05 - R() * 4, 1.6 + R() * 1.6, 1); }
  }
  // rubble stays behind, also after the tile has been unloaded and comes back
  pile(t, b, born = 0) {
    const B = t.bld, L = this.piles.get(t.key) || (this.piles.set(t.key, []), this.piles.get(t.key)); for (let i = 0; i < B.own.length; i++) { if (B.own[i] !== b) continue; const a = B.off[i], n = B.off[i + 1] - a, F = B.feet; if (B.base[i] > B.info[b * 6 + 1] + 6) continue; let ux = 1, uz = 0, best = 0; for (let j = 0; j < n; j++) { const k = (j + 1) % n, ex = F[(a + k) * 2] - F[(a + j) * 2], ez = F[(a + k) * 2 + 1] - F[(a + j) * 2 + 1], l = Math.hypot(ex, ez); if (l > best) { best = l; ux = ex / l; uz = ez / l; } }
      let s0 = 1e9, s1 = -1e9, w0 = 1e9, w1 = -1e9; for (let j = 0; j < n; j++) { const x = F[(a + j) * 2], z = F[(a + j) * 2 + 1], s = x * ux + z * uz, w = -x * uz + z * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
      const LX = s1 - s0, LZ = w1 - w0, H = B.top[i] - B.base[i], h = Math.min(15, 1.7 + H * .27), step = Math.max(9, Math.min(LX, LZ) * .8, Math.sqrt(LX * LZ / 14)), nx = Math.max(1, Math.round(LX / step)), nz = Math.max(1, Math.round(LZ / step)), ry = Math.atan2(-uz, ux), col = [0, 1, 2].map((q) => (B.col[b * 3 + q] / 255) ** 2.2 * .8);
      for (let q = 0; q < nx; q++) for (let r = 0; r < nz; r++) { const s = s0 + (q + .5) / nx * LX, w = w0 + (r + .5) / nz * LZ, x = s * ux - w * uz, z = s * uz + w * ux, v = rnd(b * 3 + q * 7 + r, i); if (nx * nz > 1 && !hit(F, a, n, x, z)) continue; L.push({ x: x + t.wx, z: z + t.wz, y: this.w.heightAt(x + t.wx, z + t.wz) - .15, sx: LX / nx * 1.05, sy: h * (.7 + v * .6), sz: LZ / nz * 1.05, ry: ry + (v > .5 ? Math.PI : 0), g: Math.floor(v * 2.99), c: col, born }); } } this.heapT = 0;
  }
  pileTile(t) { this.piles.delete(t.key); const g = this.w.gone.get(t.key); if (g) for (const [b, v] of g) if (v === 255) { this.doomed.add(t.key + '_' + b); this.pile(t, b); } }
  heapSync() { // the closest piles go into the instanced meshes
    const c = this.e.abs, o = this.w.origin, L = [], now = performance.now(); let grow = false; for (const l of this.piles.values()) for (const p of l) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 2600) L.push([d, p]); } if (L.length > 1100) { L.sort((a, b) => a[0] - b[0]); L.length = 1100; }
    const n = [0, 0, 0]; for (const [, p] of L) { const m = this.heaps[p.g], i = n[p.g]; if (i >= 420) continue; n[p.g]++; const k = Math.min(1, Math.max(0, (now - p.born) / 1000 / (.7 + p.sy * .25))); if (k < 1) grow = true; const e = k * (2 - k); M.compose(P.set(p.x - o.x, p.y - o.y, p.z - o.z), Qt.setFromAxisAngle(Y, p.ry), S.set(p.sx * (.8 + e * .2), Math.max(.01, p.sy * e), p.sz * (.8 + e * .2))); m.setMatrixAt(i, M); m.geometry.attributes.aCol.setXYZ(i, ...p.c); }
    this.heaps.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = m.geometry.attributes.aCol.needsUpdate = true; }); this.heapV = this.w.ver; this.heapT = grow ? 0 : 1.5;
  }

  // ---- cars ----
  car(c, from, power) { // hand a car over from the traffic to the scrap heap
    const L = this.life.cars, i = L.indexOf(c); if (i < 0) return; L.splice(i, 1); const { len, half: h } = this.life.models[c.m], dx = c.X - from.x, dz = c.Z - from.z, l = Math.hypot(dx, dz) || 1, k = (h > 1.5 ? .45 : 1) * (.7 + R() * .5); if (this.cars.length > 60) this.cars.shift();
    const v = c.v || 0, q = new THREE.Quaternion().setFromEuler(E.set(0, c.yaw || 0, 0)); this.cars.push({ m: c.m, x: c.X, y: c.Y + h, z: c.Z, h, len, vx: c.dx * v * .7 + dx / l * power * k * .6, vy: power * k * (.6 + R() * .3), vz: c.dz * v * .7 + dz / l * power * k * .6, q, w: new V3((R() - .5) * 5, (R() - .5) * 5, (R() - .5) * 8).multiplyScalar(k * Math.min(1.4, power / 14)), t: 0, rest: 0, col: [-(c.col.r + .01), c.col.g, c.col.b] });
    this.smokeAt(c.X, c.Y + 1, c.Z, 1.7, 10 + R() * 10, true); this.fires[this.fires.length - 1].on = this.cars[this.cars.length - 1];
  }
  carStep(dt) {
    const o = this.w.origin, n = this.carM.map(() => 0); this.cars = this.cars.filter((c) => {
      c.t += dt; if (c.t > 75) return false; const long = c.h > 1.5 ? .9 : 1.05; if (c.rest < 1.2) {
        c.vy -= 17 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const w = c.w.length(); if (w > .01) c.q.premultiply(Qt.setFromAxisAngle(A.copy(c.w).multiplyScalar(1 / w), w * dt)); const up = A.set(0, 1, 0).applyQuaternion(c.q), u = Math.abs(up.y), fz = Math.abs(P.set(0, 0, 1).applyQuaternion(c.q).y), need = u * c.h + (1 - u) * long * (1 - fz) + fz * c.len * .5, g = this.ground(c.x, c.z, c.y) + need * .96;
        if (c.y < g) { const v = c.vy; c.y = g; if (v < -3) { this.fx.sparks(P.set(c.x, g - need, c.z), 6); this.sound?.clank(this.e.abs.distanceTo(P), Math.min(1, -v / 14)); } c.vy = v < -2.5 ? -v * .28 : 0; const f = Math.exp(-(v < -2.5 ? 2 : 5) * dt * 3); c.vx *= f; c.vz *= f; c.w.multiplyScalar(Math.exp(-5 * dt)); const sg = up.y < 0 ? Math.PI : 0, fw = P.set(0, 0, -1).applyQuaternion(c.q), yaw = Math.atan2(-fw.x, -fw.z); c.q.slerp(Qu.setFromEuler(E.set(0, yaw, sg, 'YXZ')), 1 - Math.exp(-7 * dt)); if (Math.hypot(c.vx, c.vz) < 1 && u > .96) c.rest += dt; }
      }
      const i = n[c.m]; if (i < 26) { n[c.m]++; const sink = Math.max(0, c.t - 70) * .4; M.compose(P.set(c.x - o.x, c.y - o.y - sink, c.z - o.z), c.q, S.set(1, 1, 1)).multiply(N.makeTranslation(0, -c.h, 0)); const m = this.carM[c.m]; m.setMatrixAt(i, M); m.geometry.attributes.aCol.setXYZ(i, ...c.col); } return true; });
    this.carM.forEach((m, i) => { if (m.count || n[i]) m.instanceMatrix.needsUpdate = m.geometry.attributes.aCol.needsUpdate = true; m.count = n[i]; });
  }

  // ---- people fly off in an arc and vanish in a puff ----
  toss(c, from, power, ski = false) { const L = ski ? this.life.skiers : this.life.people, i = L.indexOf(c); if (i < 0) return; L.splice(i, 1); const dx = c.X - from.x, dz = c.Z - from.z, l = Math.hypot(dx, dz) || 1, k = .7 + R() * .6; if (this.folk.length > 90) { const q = this.folk.findIndex((f) => !f.held); if (q >= 0) this.folk.splice(q, 1); } this.folk.push({ ski, x: c.X, y: c.Y + .9, z: c.Z, vx: dx / l * power * k * .7 + (R() - .5) * 4, vy: power * (.55 + R() * .35) + 3, vz: dz / l * power * k * .7 + (R() - .5) * 4, a: [0, R() * 6.28, 0], w: [(R() - .5) * 13, (R() - .5) * 5, (R() - .5) * 13], h: c.h || 1, col: c.col, t: 0 }); }
  folkStep(dt) {
    const o = this.w.origin, n = [0, 0]; this.folk = this.folk.filter((c) => { // held: an alien carries this one, safe: let go again, it floats down to where it was walking
      if (c.safe) { const s = c.safe, k = Math.min(1, dt * 1.5); c.vy = Math.max(-7, c.vy - 9 * dt); c.y += c.vy * dt; c.x += (s.X - c.x) * k; c.z += (s.Z - c.z) * k; c.a[0] *= 1 - k; c.a[2] *= 1 - k; if (c.y < s.Y + 1) { s.fl = 3; this.life.people.push(s); return false; } }
      else if (!c.held) { c.t += dt; c.vy -= 15 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; for (let i = 0; i < 3; i++) c.a[i] += c.w[i] * dt; const g = this.ground(c.x, c.z, c.y); if (c.y < g + .5 && c.vy < 0 || c.t > 6) { this.poof(P.set(c.x, Math.max(c.y, g + .5), c.z), c.col); return false; } } const k = c.ski ? 1 : 0, i = n[k]; if (i < 70) { n[k]++; M.compose(P.set(c.x - o.x, c.y - o.y, c.z - o.z), Qt.setFromEuler(E.set(c.a[0], c.a[1], c.a[2])), S.set(c.h, c.h, c.h)).multiply(N.makeTranslation(0, -.95, 0)); this.folkM[k].setMatrixAt(i, M); this.folkM[k].geometry.attributes.aCol.setXYZ(i, c.col.r, c.col.g, c.col.b); } return true; });
    this.folkM.forEach((m, i) => { if (m.count || n[i]) m.instanceMatrix.needsUpdate = m.geometry.attributes.aCol.needsUpdate = true; m.count = n[i]; });
  }
  poof(p, col) { const q = p.clone(); for (let i = 0; i < 6; i++) { const a = R() * 6.283; this.fx.emit(q, A.set(Math.cos(a) * 3, 1 + R() * 2.4, Math.sin(a) * 3), { l: .5 + R() * .4, s0: .7, s1: 1.7, c: [.95, .93, .88], a: .95, k: K.puff, drag: 3 }); } for (let i = 0; i < 6; i++) { const a = R() * 6.283; this.fx.emit(q, A.set(Math.cos(a) * 5, 2 + R() * 5, Math.sin(a) * 5), { l: .5 + R() * .3, s0: .22, s1: .02, c: i % 2 ? [col.r * 3 + .4, col.g * 3 + .4, col.b * 3 + .4] : [3, 2.4, .8], a: 1, k: K.glow, drag: 2, g: 6 }); } }

  // ---- lamp posts and signals that were run over ----
  masts(props) { this.mastL = []; this.mastM = [props.lamp, props.sig].map((m) => { const g = new THREE.InstancedMesh(share(m.geometry), props.mat, 14); g.count = 0; g.frustumCulled = false; g.castShadow = true; this.e.scene.add(g); return g; }); }
  mast(q, vx, vz) { const l = Math.hypot(vx, vz) || 1; if (this.mastL.length > 12) this.mastL.shift(); this.mastL.push({ k: q.big ? 1 : 0, x: q.x, y: q.y, z: q.z, r: q.r, vx: vx * .75, vy: 1.5 + Math.min(5, l * .12), vz: vz * .75, ax: vz / l, az: -vx / l, a: 0, w: Math.min(5, .8 + l * .10), t: 0 }); }
  mastStep(dt) {
    const o = this.w.origin, n = [0, 0]; this.mastL = this.mastL.filter((c) => { c.t += dt; if (c.t > 24) return false; if (!c.down) { c.vy -= 16 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.w += Math.sin(c.a) * 1.6 * dt; c.a = Math.min(1.5, c.a + c.w * dt); const g = this.ground(c.x, c.z, c.y + 1); if (c.y < g) { if (c.vy < -3) { this.fx.sparks(P.set(c.x, g, c.z), 5); this.sound?.clank(this.e.abs.distanceTo(P), .7); } c.y = g; c.vy = c.vy < -3 ? -c.vy * .25 : 0; const f = Math.exp(-5 * dt); c.vx *= f; c.vz *= f; if (c.a >= 1.5 && Math.hypot(c.vx, c.vz) < .3) c.down = true; } } const i = n[c.k]++; M.compose(P.set(c.x - o.x, c.y - o.y + Math.sin(c.a) * .08, c.z - o.z), Qt.setFromAxisAngle(A.set(c.ax, 0, c.az), c.a).multiply(Qu.setFromAxisAngle(Y, c.r)), S.setScalar(Math.min(1, (24 - c.t) / 1.5))); this.mastM[c.k].setMatrixAt(i, M); return true; });
    this.mastM.forEach((m, i) => { if (m.count || n[i]) m.instanceMatrix.needsUpdate = true; m.count = n[i]; });
  }

  // ---- trees topple away from the blast ----
  tree(e, t, i, from, burn, vx = 0, vz = 0) { // vx vz: speed of a car that ran into it
    const a = e.d.aT, p = a.array, s = p[i * 4 + 3]; if (!s) return; e.d.was ||= p.slice(); p[i * 4 + 3] = 0; a.addUpdateRange(i * 4 + 3, 1); a.needsUpdate = true; if (this.logs.length >= 200) return; const c = e.d.aC.array, x = p[i * 4] + t.wx, z = p[i * 4 + 2] + t.wz, dx = x - from.x, dz = z - from.z, l = Math.hypot(dx, dz) || 1, k = burn ? .16 : 1; this.logs.push({ sp: e.sp, x, y: p[i * 4 + 1], z, s, yaw: c[i * 4 + 3] / 255 * 6.2832, ax: dz / l, az: -dx / l, a: .03, v: .5 + R() * .8 + Math.hypot(vx, vz) * .09, vx: vx * .7, vz: vz * .7, t: 0, col: [c[i * 4] / 255 * k, c[i * 4 + 1] / 255 * k, c[i * 4 + 2] / 255 * k] });
  }
  logStep(dt) {
    const o = this.w.origin, n = [0, 0]; this.logs = this.logs.filter((c) => { c.t += dt; if (c.t > 26) return false; if (!c.down) { c.v += Math.sin(c.a) * 13 / Math.max(4, c.s) * dt * 1.6; c.a += c.v * dt; if (c.vx || c.vz) { c.x += c.vx * dt; c.z += c.vz * dt; const f = Math.exp(-2.6 * dt); c.vx *= f; c.vz *= f; c.y = this.w.heightAt(c.x, c.z); } if (c.a > 1.46) { c.a = 1.46; if (c.v > .7) { c.v *= -.22; if (!c.hit) { c.hit = true; for (let i = 0; i < 3; i++) this.fx.emit(P.set(c.x - c.az * c.s * (.3 + i * .25), c.y + .5, c.z + c.ax * c.s * (.3 + i * .25)), A.set((R() - .5) * 3, 1.5, (R() - .5) * 3), { l: 1, s0: 1, s1: 3.2, c: this.soil(c.x, c.z), a: .5, drag: 1.5 }); } } else c.down = true; } } const i = n[c.sp]; if (i < 110) { n[c.sp]++; const k = c.s * Math.min(1, (26 - c.t) / 2.5); M.compose(P.set(c.x - o.x, c.y - o.y, c.z - o.z), Qt.setFromAxisAngle(A.set(c.ax, 0, c.az), c.a).multiply(Qu.setFromAxisAngle(Y, c.yaw)), S.set(k, k, k)); this.logM[c.sp].setMatrixAt(i, M); this.logM[c.sp].geometry.attributes.aC.setXYZ(i, ...c.col); } return true; });
    this.logM.forEach((m, i) => { if (m.count || n[i]) m.instanceMatrix.needsUpdate = m.geometry.attributes.aC.needsUpdate = true; m.count = n[i]; });
  }

  update(dt) {
    const o = this.w.origin, c = this.e.abs; for (let i = this.falling.length; i--;) {
      const f = this.falling[i]; f.k += dt / f.T; f.n += dt; const v = f.m.matrix; v.makeScale(1 / BQ, 1 / BQ, 1 / BQ); v.setPosition(f.t.wx - PAD - o.x, f.base - o.y, f.t.wz - PAD - o.z); f.m.matrixWorldNeedsUpdate = true; f.u.uFall.value.x = f.k; if (!f.piled && f.k > .42) { f.piled = true; this.pile(f.t, f.b, performance.now()); }
      const far = c.distanceTo(P.set(f.x, f.y, f.z)), every = (far > 900 ? .28 : .10); if (f.n > every && f.k < .95) { f.n = 0; this.puffs(f, f.A > 900 || f.H > 25 ? 3 : 2); } if (f.k > 1.02) { this.e.scene.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose(); f.m.customDepthMaterial.dispose(); this.falling.splice(i, 1); }
    }
    this.heapT -= dt; if (this.heapT < 0 || this.heapV !== this.w.ver) this.heapSync(); this.carStep(dt); this.folkStep(dt); this.logStep(dt); this.mastStep(dt);
    let n = 0; const B = this.bitM; for (let i = this.bits.length; i--;) { const b = this.bits[i]; b.t += dt; if (b.t > b.l) { this.bits.splice(i, 1); continue; } if (!b.rest) { b.vy -= 19 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a[0] += b.w[0] * dt; b.a[1] += b.w[1] * dt; const g = this.w.heightAt(b.x, b.z) + b.s * .25; if (b.y < g) { b.y = g; if (b.vy < -5) { b.vy *= -.32; b.vx *= .55; b.vz *= .55; b.w[0] *= .5; b.w[1] *= .5; } else b.rest = true; } } }
    for (const b of this.bits) { const k = b.s * Math.min(1, (b.l - b.t) * 2.5); M.compose(P.set(b.x - o.x, b.y - o.y, b.z - o.z), Qt.setFromEuler(E.set(b.a[0], b.a[1], 0)), S.set(k, k, k)); B.setMatrixAt(n, M); B.geometry.attributes.aCol.setXYZ(n, ...b.c); n++; } if (B.count || n) B.instanceMatrix.needsUpdate = B.geometry.attributes.aCol.needsUpdate = true; B.count = n;
    for (let i = this.fires.length; i--;) { const f = this.fires[i]; f.t -= dt; if (f.t <= 0) { this.fires.splice(i, 1); continue; } const d = Math.hypot(f.x - c.x, f.z - c.z); if (d > 1700) continue; f.n += dt * (d < 500 ? 5.5 : 3) * Math.min(1, f.t / 4); if (f.on) { f.x = f.on.x; f.y = f.on.y; f.z = f.on.z; } while (f.n > 1) { f.n--; this.fx.smoke(P.set(f.x + (R() - .5) * f.s, f.y, f.z + (R() - .5) * f.s), f.s, f.hot && R() < .55 && f.t > 3); } }
    const a = this.sa.array, b = this.sb.array; this.scars.forEach((s, i) => { a[i * 4] = s[0] - o.x; a[i * 4 + 1] = s[1] - o.y; a[i * 4 + 2] = s[2] - o.z; a[i * 4 + 3] = s[3]; b[i * 4] = s[4]; b[i * 4 + 1] = s[5]; b[i * 4 + 2] = s[6]; b[i * 4 + 3] = s[7]; }); const m = this.scars.length; this.scarM.geometry.instanceCount = m; this.scarM.visible = m > 0; if (m) this.sa.needsUpdate = this.sb.needsUpdate = true;
    for (const d of this.domes) { if (d.t > .5) { d.visible = false; continue; } d.t += dt; const k = d.t / .42; d.visible = k < 1; if (!d.visible) continue; d.position.set(d.w[0] - o.x, d.w[1] - o.y, d.w[2] - o.z); d.scale.setScalar(d.r * (.25 + 1.9 * Math.sqrt(k))); d.material.uniforms.uK.value = (1 - k) ** 1.6; }
    this.lightE *= Math.exp(-9 * dt); this.light.intensity = this.lightE > 1 ? this.lightE : 0; if (this.lightP) this.light.position.set(this.lightP[0] - o.x, this.lightP[1] - o.y, this.lightP[2] - o.z);
  }
  clear() { for (const f of this.falling) this.e.scene.remove(f.m); this.falling = []; this.doomed.clear(); this.piles.clear(); this.heapT = 0; this.cars = []; this.folk = []; this.logs = []; this.mastL = []; this.bits = []; this.fires = []; this.scars = []; this.scarI = 0; }
}
const share2 = (g) => { const n = new THREE.BufferGeometry(); n.index = g.index; for (const k of ['position', 'normal', 'aK']) n.setAttribute(k, g.attributes[k]); return n; };
const hit = (F, a, n, x, z) => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const zi = F[(a + i) * 2 + 1], zj = F[(a + j) * 2 + 1]; if (zi > z !== zj > z && x < (F[(a + j) * 2] - F[(a + i) * 2]) * (z - zi) / (zj - zi) + F[(a + i) * 2]) c = !c; } return c; };
const _s = {};
