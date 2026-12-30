import * as THREE from 'three';
import { TILE, N, V, STEP, TX, TZ, WORLD_W, WORLD_D, C, BRIDGE, TUNNEL, roadWidth, fetchGz, decodeNode, roofY } from './format.js';
import { U, terrainMat, roadMat, waterMat, treeMaterial, buildingFar, buildingNear, buildingFarDepth, buildingNearDepth, bldState, cellState, bldSlot } from './materials.js';
import { coneGeo, blobGeo, crown } from './plants.js';
import { leafTex, LEAF, leafyGeo, pineGeo, bare } from './leaves.js';
import { Q as BQ, PAD } from './buildings.js';
import { Paint } from './paint.js';

const I = (() => { // one shared index: the 128 x 128 grid plus skirts
  const a = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * V + i; a.push(k, k + V, k + 1, k + 1, k + V, k + V + 1); }
  const s = V * V, e = [(i) => i, (i) => N * V + i, (i) => i * V, (i) => i * V + N], f = [1, 0, 0, 1]; for (let q = 0; q < 4; q++) for (let i = 0; i < N; i++) { const p = e[q](i), r = e[q](i + 1), b = s + q * V + i, d = b + 1; f[q] ? a.push(p, r, b, r, d, b) : a.push(p, b, r, r, b, d); } return new Uint16Array(a);
})();
const free = function () { this.array = null; }; // the graphics card has its copy now
const attr = (a, n, norm) => new THREE.BufferAttribute(a, n, norm).onUpload(free);

// Streams the map in around the camera. Workers build the geometry; this thread only wraps it, a few milliseconds
// per frame, and hands it to the graphics card in small portions so that nothing ever stalls a frame.
export class World {
  constructor(scene, base, quality) {
    this.scene = scene; this.base = base; this.q = quality; this.origin = new THREE.Vector3(0, 0, 0); this.ver = 0; this.frame = 0;
    this.nodes = new Map(); this.tiles = new Map(); this.pending = new Map(); this.flight = new Map(); this.id = 0; this.queue = []; this.upload = []; this.job = null; this.fresh = []; this.primed = []; this.shown = []; this.gone = new Map(); this.turn = 0; this.owner = new Map(); this.dying = [];
    const g = this.group = new THREE.Group(); g.matrixAutoUpdate = false; g.updateMatrixWorld = () => {}; scene.add(g); // these meshes have no children and place themselves
    const n = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    this.workers = Array.from({ length: n }, () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = 0; w.postMessage({ type: 'init', base: new URL(base, location.href).href }); w.onmessage = (e) => this.done(w, e.data); return w; });
    this.index = new THREE.BufferAttribute(I, 1); this.drawn = []; this.paint = new Paint();
    this.treeLod = { near: new THREE.Vector4(0, 260, 0, 0), mid: new THREE.Vector4(260, 1500, 0, 0), far: new THREE.Vector4(1500, 1e6, 0, 0) };
    this.setQuality(quality);
    this.tm = [0, 1].map((s) => ({ near: treeMaterial(s, this.treeLod.near), mid: treeMaterial(s, this.treeLod.mid), far: treeMaterial(s, this.treeLod.far) }));
    LEAF.uLeaf.value ||= leafTex(); this.geo = [{ near: pineGeo(), mid: pineGeo(7, 5, .46, .11), far: bare(coneGeo(4, 1)) }, { near: leafyGeo(crown), mid: leafyGeo(crown, 34, .125, 1), far: bare(blobGeo()) }];
  }
  setQuality(q) {
    this.q = q; const L = this.treeLod; L.near.y = L.mid.x = [90, 160, 240][q]; L.mid.y = L.far.x = [650, 1050, 1500][q];
    this.split = [.85, 1.1, 1.35][q]; this.contentR = [2100, 3000, 3900][q]; this.farR = [3200, 4600, 6500][q]; this.nearR = [200, 330, 460][q];
  }
  async init() {
    const far = this.paint.init(this.base + 'ground.webp'); this.meta = await (await fetch(this.base + 'world.json')).json();
    // coarse heights for mountain shadows, the map and far queries (level 4: one sample every 256 m)
    const lv = 4, [nx, nz] = this.meta.levels[lv], w = 641, h = 281; const jobs = []; this.coarse = { w, h, step: 256, H: new Float32Array(w * h), C: new Uint8Array(w * h) };
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) jobs.push(fetchGz(`${this.base}t/${lv}/${x}_${z}.bin.gz`).then((b) => { const d = decodeNode(b); for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const a = x * N + i, c = z * N + j; if (a < w && c < h) { this.coarse.H[c * w + a] = d.h[j * V + i]; this.coarse.C[c * w + a] = d.c[j * V + i]; } } }));
    await Promise.all(jobs); await far;
    const W = 640, D = 280, half = new Uint16Array(W * D); for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) half[j * W + i] = THREE.DataUtils.toHalfFloat(this.coarse.H[j * w + i]);
    const t = new THREE.DataTexture(half, W, D, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uHeight.value = t;
  }

  // ---- asking the workers ----
  worker(key) { let h = 7; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return this.workers[h % this.workers.length]; }
  ask(key, msg, home, pr) { const p = this.pending.get(key); if (p) { p.pr = pr; return; } const q = { key, msg, home, pr }; this.pending.set(key, q); this.queue.push(q); }
  pump() {
    this.queue.sort((a, b) => a.pr - b.pr); let n = 0;
    for (const q of this.queue) { if (q.pr > 1e8) { this.pending.delete(q.key); continue; } const w = this.worker(q.home); if (w.busy >= 2) { this.queue[n++] = q; continue; } w.busy++; q.id = ++this.id; this.flight.set(q.id, q); w.postMessage({ ...q.msg, id: q.id }); } this.queue.length = n;
  }
  done(w, m) { w.busy--; const q = this.flight.get(m.id); this.flight.delete(m.id); if (!m.ok) { console.warn(m.err); setTimeout(() => this.pending.delete(q.key), 2000); if (q.cb) q.cb(null); } else if (q.cb) { this.pending.delete(q.key); q.cb(m.r); } else this.upload.push({ q, r: m.r }); this.pump(); }
  one(t, i) { return new Promise((ok) => { const key = `o${t.key}_${i}`, q = { key, msg: { type: 'one', x: t.x, z: t.z, c: i }, home: t.x + '_' + t.z, pr: -50, cb: ok }; this.pending.set(key, q); this.queue.push(q); this.pump(); }); } // a single building, for when it falls down

  // ---- wrapping results into meshes ----
  add(m, wx, wz, wy, s, bytes) { const u = m.userData; u.w = [wx, wz, wy, s]; u.bytes = bytes; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; this.place(m); this.fresh.push(m); return m; }
  place(m) { const [x, z, y, s] = m.userData.w, o = this.origin, e = m.matrix.elements; e[0] = e[5] = e[10] = s; e[12] = x - o.x; e[13] = y - o.y; e[14] = z - o.z; m.matrixWorld.copy(m.matrix); m.userData.v = this.ver; }
  mesh(d, mat, order) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', attr(d.pos, 3)); g.setAttribute('normal', attr(d.nor, 4, true)); g.setAttribute('aA', attr(d.a, 3)); g.setAttribute('aB', attr(d.b, 4)); g.setIndex(attr(d.idx, 1));
    const [x, y, z, r] = d.sphere; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.renderOrder = order; return m;
  }
  bldGeo(d) { const g = new THREE.BufferGeometry(), p = attr(d.pos, 4), [x, y, z, r] = d.sphere; g.setAttribute('position', p); g.setAttribute('aP', p); g.setAttribute('normal', attr(d.nor, 4, true)); g.setAttribute('aA', attr(d.a, 4)); g.setAttribute('aB', attr(d.b, 4)); g.setAttribute('aC', attr(d.c, 4)); g.setIndex(attr(d.idx, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r); return g; }
  buildings(d, t, near) { const m = new THREE.Mesh(this.bldGeo(d), near ? buildingNear : buildingFar); m.customDepthMaterial = near ? buildingNearDepth : buildingFarDepth; m.castShadow = m.receiveShadow = true; m.renderOrder = near ? 1 : 2; return this.add(m, t.wx - PAD, t.wz - PAD, d.base, 1 / BQ, d.pos.length * 3.5 + d.idx.byteLength); }
  *node(q, r) {
    const { lv, x, z } = q.msg, size = TILE * 2 ** lv, g = new THREE.BufferGeometry();
    g.setAttribute('position', attr(r.pos, 3)); g.setAttribute('normal', attr(r.nor, 4, true)); g.setAttribute('aS', attr(r.col, 4, true)); g.setIndex(r.index ? attr(r.index, 1) : this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, (r.lo + r.hi) / 2, size / 2), Math.hypot(size * .7072, (r.hi - r.lo) / 2 + 20));
    const m = new THREE.Mesh(g, terrainMat); m.receiveShadow = true; m.castShadow = lv < 0; m.renderOrder = 5; this.add(m, x * size, z * size, 0, 1, r.pos.length * 7);
    this.nodes.set(q.key, { key: q.key, lv, x, z, size, wx: x * size, wz: z * size, mesh: m, h: r.h, lo: r.lo, hi: r.hi, used: this.frame });
  }
  *tile(q, r) {
    const { x, z } = q.msg, t = { key: q.key, x, z, wx: x * TILE, wz: z * TILE, meshes: [], lakes: r.lakes, lines: r.lines, bld: r.bld, gr: r.gr, gb: r.gb, cover: r.cover, signals: r.signals, lamps: r.roads.lamps, small: r.small, trees: [], chunks: new Map(), cells: new Map(), cellN: new Uint16Array(64), used: this.frame };
    for (const c of r.bld.cell) t.cellN[c]++; this.tiles.set(q.key, t); this.claim(t, r.pic); this.onTile?.(t); yield;
    const put = (d, mat, o, k) => { if (!d) return null; const m = this.add(this.mesh(d, mat, o), t.wx, t.wz, 0, 1, d.pos.length * 10); m.userData.r = k; t.meshes.push(m); return m; };
    t.roadMajor = r.roads.major; t.roadAll = r.roads.mesh?.idx.length || 0; t.road = put(r.roads.mesh, roadMat, 4, 'road'); yield; put(r.water, waterMat, 6, 'water'); if (r.big) { t.big = this.buildings(r.big, t, false); t.meshes.push(t.big); } yield;
    const mk = (d, sp, lod, cx, cz, rad) => {
      d.aT ||= new THREE.InstancedBufferAttribute(d.p, 4); d.aC ||= new THREE.InstancedBufferAttribute(d.q, 4, true); const b = this.geo[sp][lod], g = new THREE.InstancedBufferGeometry(); g.index = b.index; for (const k of ['position', 'normal', 'aK', 'aL']) g.setAttribute(k, b.attributes[k]); g.setAttribute('aT', d.aT); g.setAttribute('aC', d.aC); g.instanceCount = d.n;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (d.lo + d.hi) / 2, cz), Math.hypot(rad, (d.hi - d.lo) / 2) + 8);
      const [mat, dep] = this.tm[sp][lod], m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.castShadow = m.receiveShadow = lod === 'near'; m.renderOrder = 3; this.add(m, t.wx, t.wz, 0, 1, lod === 'mid' ? 0 : d.n * 20); t.trees.push({ m, d, sp, lod, cx, cz });
    };
    for (let i = 0; i < 128; i++) { const d = r.trees.cells[i]; if (!d) continue; const c = i >> 1, cx = (c % 8 + .5) * 256, cz = ((c >> 3) + .5) * 256; mk(d, i & 1, 'near', cx, cz, 182); mk(d, i & 1, 'mid', cx, cz, 182); if (i % 12 === 11) yield; }
    for (let s = 0; s < 2; s++) if (r.trees.far[s]) mk(r.trees.far[s], s, 'far', 1024, 1024, 1449); t.built = true;
  }
  *repaint(q, r) { const t = this.tiles.get('t' + q.msg.x + '_' + q.msg.z); if (t && this.owns(t)) this.paint.add(t, r.pic); }
  *chunk(q, r) { const t = this.tiles.get('t' + q.msg.x + '_' + q.msg.z); if (!t || t.chunks.has(q.msg.c)) return; t.chunks.set(q.msg.c, r.mesh ? this.buildings(r.mesh, t, false) : null); }
  *cell(q, r) { const { x, z, c } = q.msg, t = this.tiles.get('t' + x + '_' + z); if (!t || t.cells.has(c)) return; const m = r.mesh ? this.buildings(r.mesh, t, true) : null; t.cells.set(c, m); if (m) m.userData.then = () => this.swap(t, c, 255); }
  // The damage and cell tables repeat every eight tiles. After a jump across the map an old tile can still hang around
  // (or arrive late) with the same place in the tables, so the one closer to the camera owns it.
  claim(t, pic) {
    const i = (t.x & 7) + (t.z & 7) * 8, o = this.owner.get(i), c = this.at; if (o && o !== t && this.tiles.get(o.key) === o && c && this.tileDist(o.x, o.z, c) <= this.tileDist(t.x, t.z, c)) return; this.owner.set(i, t);
    this.paint.add(t, pic);
    bldState.fill(0, i * 16384, (i + 1) * 16384); const g = this.gone.get(t.key); if (g) for (const [b, v] of g) bldState[i * 16384 + b] = v; for (let k = 0; k < 16; k++) this.touch(i * 16384 + k * 1024, 1024);
    for (let k = 0; k < 64; k++) { const m = t.cells.get(k); this.swap(t, k, m && m.userData.ready ? 255 : 0); }
  }
  owns(t) { return this.owner.get((t.x & 7) + (t.z & 7) * 8) === t; }
  swap(t, c, v) { if (!this.owns(t)) return; cellState[((t.x * 8 + (c & 7)) & 63) + ((t.z * 8 + (c >> 3)) & 63) * 64] = v; U.uCells.value.needsUpdate = true; }

  // ---- damage. Zero is untouched, 255 is gone. Remembered when the tile is unloaded.
  mark(t, i, v) { const k = bldSlot(t.x, t.z, i); if (this.state(t, i) >= v) return; if (this.owns(t)) { bldState[k] = v; this.touch(k, 1); } let g = this.gone.get(t.key); if (!g) this.gone.set(t.key, g = new Map()); g.set(i, v); }
  // three.js counts four numbers per pixel in these ranges, this texture has one. After too many changes the whole texture goes up once
  touch(k, n) { const u = U.uBld.value; if (!this.full) { u.addUpdateRange(k * 4, n * 4); if (u.updateRanges.length > 220) { this.full = true; u.clearUpdateRanges(); } } u.onUpdate = this.sent ||= () => { this.full = false; }; u.needsUpdate = true; }
  state(t, i) { return this.owns(t) ? bldState[bldSlot(t.x, t.z, i)] : this.gone.get(t.key)?.get(i) || 0; }
  restore() { this.gone.clear(); bldState.fill(0); this.full = true; U.uBld.value.clearUpdateRanges(); U.uBld.value.needsUpdate = true; for (const t of this.tiles.values()) for (const e of t.trees) if (e.d.was) { e.d.aT.array.set(e.d.was); e.d.was = null; e.d.aT.needsUpdate = true; } }
  setOrigin(x, y, z) { this.origin.set(x, y, z); U.uOrg.value.copy(this.origin); this.ver++; for (const m of this.group.children) this.place(m); }

  // ---- per frame ----
  update(cam, dt, loading = false) { // cam: absolute world position
    this.frame++; this.at = cam; const t0 = performance.now(), lim = loading ? 16 : 2; let ch = false;
    for (const m of this.primed) { if (m.userData.dead) continue; m.geometry.setDrawRange(0, m.userData.max ?? Infinity); if (m.geometry.isInstancedBufferGeometry) m.geometry.instanceCount = m.userData.count; m.frustumCulled = true; m.userData.ready = true; m.userData.then?.(); ch = true; } this.primed.length = 0;
    if (this.upload.length > 1) this.upload.sort((a, b) => a.q.pr - b.q.pr);
    do { if (!this.job) { const u = this.upload.shift(); if (!u) break; this.pending.delete(u.q.key); this.job = this[u.q.msg.type](u.q, u.r); } if (this.job.next().done) this.job = null; } while (performance.now() - t0 < lim);
    let left = loading ? 3e7 : 1.6e6; while (this.fresh.length && left > 0) { const m = this.fresh.shift(), g = m.geometry; if (m.userData.dead) continue; left -= m.userData.bytes + 2e4; g.setDrawRange(0, 0); if (g.isInstancedBufferGeometry) { m.userData.count = g.instanceCount; g.instanceCount = 0; } m.frustumCulled = false; this.primed.push(m); } // sent to the card this frame, drawn from the next
    this.paint.update(loading ? 1 : dt); if (this.frame % 6 === 1 || ch && this.frame % 2) this.select(cam); const k = this.group.children; k.length = 0; for (const m of this.shown) { if (m.userData.v !== this.ver) this.place(m); k.push(m); } for (const m of this.primed) { if (m.userData.v !== this.ver) this.place(m); k.push(m); }
    for (let i = 0; i < Math.min(this.dying.length, 1 + (this.dying.length >> 6)); i++) this.dying.pop().geometry.dispose(); // a few per frame, freeing memory costs time too
  }
  select(cam) {
    for (const p of this.queue) if (!p.cb) p.pr = 1e9; const show = this.shown = []; const lvTop = 5, S = TILE * 2 ** lvTop, ground = this.coarseAt(Math.min(WORLD_W, Math.max(0, cam.x)), Math.min(WORLD_D, Math.max(0, cam.z))), rise = Math.max(0, cam.y - ground - 150);
    const need = (lv, x, z, d) => { const k = `${lv}_${x}_${z}`, n = this.nodes.get(k); if (n) { n.used = this.frame; return n.mesh.userData.ready ? n : null; } const f = 2 ** Math.max(0, -lv); this.ask(k, { type: 'node', lv, x, z }, Math.floor(x / f) + '_' + Math.floor(z / f), d / 1000 - lv * .5 + (lv >= 3 ? -10 : 0)); return null; };
    const dist = (lv, x, z) => { const s = TILE * 2 ** lv, dx = Math.max(x * s - cam.x, 0, cam.x - (x + 1) * s), dz = Math.max(z * s - cam.z, 0, cam.z - (z + 1) * s); return Math.hypot(dx, dz, rise); };
    const visit = (lv, x, z) => {
      const s = TILE * 2 ** lv; if (x < 0 || z < 0 || x * s >= WORLD_W || z * s >= WORLD_D) return;
      const d = dist(lv, x, z), n = need(lv, x, z, d), lim = lv === -1 ? 420 * this.split : lv === 0 ? 1000 * this.split : s * this.split;
      if (lv > -2 && d < lim) {
        const kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => [lv - 1, x * 2 + a, z * 2 + b]); let ok = true;
        for (const c of kids) { const cs = s / 2; if (c[1] * cs >= WORLD_W || c[2] * cs >= WORLD_D) continue; if (!need(...c, dist(...c))) ok = false; }
        if (ok) { for (const c of kids) visit(...c); return; }
      }
      if (n) show.push(n.mesh);
    };
    for (let x = 0; x * S < WORLD_W; x++) for (let z = 0; z * S < WORLD_D; z++) visit(lvTop, x, z);
    // what stands on the ground
    const agl = Math.max(0, cam.y - ground), tx = Math.floor(cam.x / TILE), tz = Math.floor(cam.z / TILE), R = Math.ceil(this.farR / TILE), out = agl > 7000, L = this.treeLod, nearR = agl > 420 ? 0 : this.nearR; let drop = 1;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const x = tx + a, z = tz + b; if (x < 0 || z < 0 || x >= TX || z >= TZ || out) continue; const d = this.tileDist(x, z, cam); if (d > this.farR) continue; const k = 't' + x + '_' + z, t = this.tiles.get(k); if (t) { t.used = this.frame; if (!this.owns(t)) this.claim(t); else if (!this.paint.has(t)) this.ask('p' + x + '_' + z, { type: 'repaint', x, z }, x + '_' + z, 1); } else this.ask(k, { type: 'tile', x, z }, x + '_' + z, d / 900 + .6); }
    const put = (m) => { if (m && m.userData.ready) show.push(m); };
    for (const t of this.tiles.values()) {
      const flatD = this.tileDist(t.x, t.z, cam), d = Math.hypot(flatD, agl * .8), far = d > this.farR + 900, h = t.x + '_' + t.z;
      if (!far) {
        for (const m of t.meshes) if (m.userData.ready) { if (m === t.road) m.geometry.setDrawRange(0, d < this.contentR * .75 ? t.roadAll : t.roadMajor); show.push(m); }
        if (d < this.contentR + 1200) for (let c = 0; c < 16; c++) { if (!t.small[c]) continue; const e = Math.hypot(this.boxDist(t.wx + (c & 3) * 512, t.wz + (c >> 2) * 512, 512, cam), agl * .8); if (t.chunks.has(c)) { if (e < this.contentR + 200) put(t.chunks.get(c)); else if (e > this.contentR + 1100) { this.kill(t.chunks.get(c)); t.chunks.delete(c); } } else if (e < this.contentR) this.ask(`c${h}_${c}`, { type: 'chunk', x: t.x, z: t.z, c }, h, e / 900 + .7); }
        if (flatD < nearR || t.cells.size) for (let c = 0; c < 64; c++) { if (!t.cellN[c]) continue; const e = this.boxDist(t.wx + (c & 7) * 256, t.wz + (c >> 3) * 256, 256, cam); if (t.cells.has(c)) { if (e < nearR + 160) put(t.cells.get(c)); else { this.kill(t.cells.get(c)); t.cells.delete(c); this.swap(t, c, 0); } } else if (e < nearR) this.ask(`n${h}_${c}`, { type: 'cell', x: t.x, z: t.z, c }, h, e / 700 + .5); }
        for (const e of t.trees) {
          if (!e.m.userData.ready) continue; if (e.lod === 'far') { show.push(e.m); continue; }
          const cx = t.wx + e.cx, cz = t.wz + e.cz, dh = Math.hypot(cx - cam.x, cz - cam.z), dn = Math.max(0, dh - 182);
          if (e.lod === 'near') { if (dn < L.near.y && agl < 500) show.push(e.m); } else if (dn < L.mid.y && dh + 182 > L.mid.x && agl < 2500) { e.m.geometry.instanceCount = Math.ceil(e.d.n * (dn > L.mid.y * .55 ? .5 : 1) * [.6, .85, 1][this.q]); show.push(e.m); }
        }
      }
      if (drop && t.built && this.frame - t.used > 400 && d > this.farR + 2500) { drop--; this.dropTile(t); }
    }
    if (this.nodes.size > 240) { const old = [...this.nodes.values()].filter((n) => n.lv < 4 && this.frame - n.used > 300).sort((a, b) => a.used - b.used).slice(0, 12); for (const n of old) { this.kill(n.mesh); this.nodes.delete(n.key); } }
    this.pump();
  }
  kill(m) { if (!m) return; m.userData.dead = true; const g = m.geometry; if (g.index === this.index) g.index = null; if (g.isInstancedBufferGeometry) { g.index = null; for (const k of ['position', 'normal', 'aK']) delete g.attributes[k]; } this.dying.push(m); }
  lake(p, dx, dz, far) { // the level of the lake that fills most of the view, or null
    let best = null, bs = .02; for (const t of this.tiles.values()) for (const [y, , x0, z0, x1, z1] of t.lakes || []) { const X = Math.max(t.wx + x0, Math.min(t.wx + x1, p.x)) - p.x, Z = Math.max(t.wz + z0, Math.min(t.wz + z1, p.z)) - p.z, d = Math.hypot(X, Z), cx = t.wx + (x0 + x1) / 2 - p.x, cz = t.wz + (z0 + z1) / 2 - p.z, r = Math.hypot(x1 - x0, z1 - z0) / 2; if (d > far || p.y < y + .1 || p.y - y > 900 || (d > 5 && cx * dx + cz * dz < -r * .8)) continue; const s = Math.min(r, 900) / (d + 60 + (p.y - y)) + (y === this.lk ? .05 : 0); if (s > bs) { bs = s; best = y; } } this.lk = best; return best;
  }
  dropTile(t) { for (const m of t.meshes) this.kill(m); for (const m of t.chunks.values()) this.kill(m); for (const [c, m] of t.cells) { this.kill(m); this.swap(t, c, 0); } for (const e of t.trees) this.kill(e.m); this.onDrop?.(t); this.tiles.delete(t.key); if (this.owns(t)) { const i = (t.x & 7) + (t.z & 7) * 8; this.owner.delete(i); for (const o of this.tiles.values()) if ((o.x & 7) + (o.z & 7) * 8 === i) this.claim(o); } }
  boxDist(x, z, s, c) { return Math.hypot(Math.max(x - c.x, 0, c.x - x - s), Math.max(z - c.z, 0, c.z - z - s)); }
  tileDist(x, z, c) { return this.boxDist(x * TILE, z * TILE, TILE, c); }

  // ---- queries (absolute coordinates) ----
  coarseAt(x, z) { const c = this.coarse, a = Math.min(c.w - 1.001, Math.max(0, x / c.step)), b = Math.min(c.h - 1.001, Math.max(0, z / c.step)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * c.w + i, H = c.H; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + c.w] * (1 - u) + H[k + c.w + 1] * u) * v; }
  async stones() { // the red rocks of the foothills, with height maps of their own
    const L = await new Promise((cb) => { const q = { key: 'rocks', msg: { type: 'rocks' }, home: '51_15', pr: 1, cb }; this.pending.set(q.key, q); this.queue.push(q); }); if (!L) return []; const M = new Map(); this.box = [1e9, -1e9, 1e9, -1e9];
    for (const r of L) { const a = r.i * 4, b = r.j * 4, c = a + r.w * 4, d = b + r.h * 4, B = this.box; B[0] = Math.min(B[0], a); B[1] = Math.max(B[1], c); B[2] = Math.min(B[2], b); B[3] = Math.max(B[3], d); for (let x = a >> 8; x <= c >> 8; x++) for (let z = b >> 8; z <= d >> 8; z++) { const k = x + z * 1024; M.has(k) ? M.get(k).push(r) : M.set(k, [r]); } } this.rock = M; return L;
  }
  heightAt(x, z) {
    const g = this.landAt(x, z), B = this.box; if (!this.rock || x < B[0] || x > B[1] || z < B[2] || z > B[3]) return g; const L = this.rock.get((x >> 8) + (z >> 8) * 1024); if (!L) return g; let top = g;
    for (const r of L) { const a = x / 4 - r.i, b = z / 4 - r.j, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i > r.w - 2 || j > r.h - 2) continue; const k = j * r.w + i, q = r.q, u = a - i, v = b - j, A = q[k], C = q[k + 1], D = q[k + r.w], E = q[k + r.w + 1]; if (A && C && D && E) top = Math.max(top, 1400 + ((A * (1 - u) + C * u) * (1 - v) + (D * (1 - u) + E * u) * v) / 16); } return top;
  }
  landAt(x, z) {
    for (let lv = -2; lv < 5; lv++) {
      const s = TILE * 2 ** lv, i = Math.floor(x / s), j = Math.floor(z / s), n = this.nodes.get(`${lv}_${i}_${j}`); if (!n) continue;
      const st = s / N, a = (x - i * s) / st, b = (z - j * s) / st, p = Math.min(N - 1, Math.floor(a)), q = Math.min(N - 1, Math.floor(b)), u = a - p, v = b - q, k = q * V + p, h = n.h;
      return u + v <= 1 ? h[k] + (h[k + 1] - h[k]) * u + (h[k + V] - h[k]) * v : h[k + V + 1] + (h[k + V] - h[k + V + 1]) * (1 - u) + (h[k + 1] - h[k + V + 1]) * (1 - v);
    }
    return this.coarseAt(x, z);
  }
  ready(x, z) { // the ground is there and everything close by has reached the screen
    const t = this.tileAt(x, z); if (!t || !t.built || !this.nodes.has(`-1_${Math.floor(x / 1024)}_${Math.floor(z / 1024)}`)) return false; if (this.job || this.upload.length || this.fresh.length > 40) return false;
    for (const q of this.pending.values()) { const m = q.msg; if (m.type === 'cell' || m.type === 'node' && m.lv < 0) return false; if (m.type === 'tile' && this.tileDist(m.x, m.z, { x, z }) < 700) return false; if (m.type === 'chunk' && this.boxDist(m.x * TILE + (m.c & 3) * 512, m.z * TILE + (m.c >> 2) * 512, 512, { x, z }) < 700) return false; } return true;
  }
  tileAt(x, z) { return this.tiles.get(`t${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`); }
  coverAt(x, z) { const t = this.tileAt(x, z); return t ? t.cover[Math.round((z - t.wz) / STEP) * V + Math.round((x - t.wx) / STEP)] : C.grass; }
  // Best road under a point. yRef picks the right deck where roads cross.
  roadAt(x, z, yRef, extra = 0) {
    let n = 0, nt = 0, b = null;
    for (const [a, e] of AROUND) { // roads can lie just over a tile border
      const t = this.tileAt(x + a, z + e); if (!t || t === _ts[0] && nt > 0 || t === _ts[1] && nt > 1 || t === _ts[2] && nt > 2 || t === _ts[3] && nt > 3) continue; _ts[nt++] = t;
      const lx = x - t.wx, lz = z - t.wz, k0 = cellOf(lx, lz), D = t.gr.d, L = t.lines, p = L.pts;
      for (let c = t.gr.o[k0], e = t.gr.o[k0 + 1]; c < e; c += 2) {
        const i = D[c], kd = L.kind[i]; if (kd === 11 || kd === 14) continue; const q = D[c + 1], k = q * 3, ex = p[k + 3] - p[k], ez = p[k + 5] - p[k + 2], LL = ex * ex + ez * ez || 1e-6; let f = ((lx - p[k]) * ex + (lz - p[k + 2]) * ez) / LL; f = f < 0 ? 0 : f > 1 ? 1 : f;
        const dx = lx - p[k] - ex * f, dz = lz - p[k + 2] - ez * f, d = Math.hypot(dx, dz), hw = roadWidth(kd, L.flags[i]) / 2; if (d > hw + extra) continue;
        const y = p[k + 1] + (p[k + 4] - p[k + 1]) * f; if (y > yRef + 2.6) continue; const s = d + (yRef - y > 3.4 ? 9 : 0); // of each road line only the nearest piece counts, not the one ahead that is already higher up
        let r = null; for (let m = 0; m < n; m++) if (_rs[m].i === i && _rs[m].t === t) { r = _rs[m]; break; } if (!r) { if (n === _rs.length) _rs.push({}); r = _rs[n++]; r.t = t; r.i = i; r.s = 1e9; } if (s >= r.s) continue;
        r.s = s; r.q = q; r.d = d; r.hw = hw; r.y = y; r.kd = kd; r.dx = dx; r.dz = dz; r.ex = ex; r.ez = ez; r.lx = lx; r.lz = lz;
      }
    }
    if (!n) return null; let bs = 1e9;
    for (let m = 0; m < n; m++) { const r = _rs[m]; level(r); const s = Math.abs(yRef - r.y) + r.d * .12 + Math.max(0, r.d - r.hw) * 2 + r.over + r.kd * .05 + (r.kd > 7 && r.kd < 11 ? 1.5 : 0); if (s < bs) { bs = s; b = r; } }
    // where roads join or run into one another the surface goes from one to the other without a step
    let y = b.y; if (n > 1) { const c = b.kd > 7 && b.kd < 11; let Y = 0, W = 0; for (let m = 0; m < n; m++) { const r = _rs[m]; if (c !== (r.kd > 7 && r.kd < 11)) continue; const u = (r.hw + .3 - r.d) / 1.5, v = 1 - r.over, h = (1.5 - Math.abs(r.y - b.y)) * 2; if (h <= 0) continue; const w = 1e-4 + (u < 0 ? 0 : u > 1 ? 1 : u) * (v < 0 ? 0 : v) * (h > 1 ? 1 : h); Y += r.y * w; W += w; } y = Y / W; }
    const L = b.t.lines, l = Math.hypot(b.ex, b.ez) || 1; return { y, kind: b.kd, flags: L.flags[b.i], name: L.names[L.name[b.i]], d: b.d, hw: b.hw, dx: b.ex / l, dz: b.ez / l, cx: x - b.dx, cz: z - b.dz, i: b.i, t: b.t };
  }
  joins(x, z, cb) { // every street that starts or ends at this point: cb(tile, line, direction to travel along it)
    const seen = []; for (const [a, b] of AROUND) { const t = this.tileAt(x + a, z + b); if (!t || seen.includes(t)) continue; seen.push(t); const lx = x - t.wx, lz = z - t.wz, k0 = cellOf(lx, lz), D = t.gr.d, L = t.lines, p = L.pts; for (let c = t.gr.o[k0], e = t.gr.o[k0 + 1]; c < e; c += 2) { const i = D[c], k = D[c + 1]; if (L.kind[i] > 6) continue; if (k === L.off[i] && Math.abs(p[k * 3] - lx) + Math.abs(p[k * 3 + 2] - lz) < .4) cb(t, i, 1); if (k + 2 === L.off[i + 1] && Math.abs(p[k * 3 + 3] - lx) + Math.abs(p[k * 3 + 5] - lz) < .4) cb(t, i, -1); } }
  }
  // Ground for a body at height y: decks, tunnels, roads, then terrain
  waterAt(x, z, g) { // the level of the lake here, or 0
    const t = this.tileAt(x, z), L = t?.lakes; if (!L || !L.length) return 0; const a = x - t.wx, b = z - t.wz; let y = 0, s = 1e9; for (const q of L) { if (a < q[2] || a > q[4] || b < q[3] || b > q[5] || g > q[0] - .2 || g < q[0] - 9) continue; const k = (q[4] - q[2]) * (q[5] - q[3]); if (k < s) { s = k; y = q[0]; } } if (!y) return 0; if (this.coverAt(x, z) === C.water || this.coverAt(x + 10, z) === C.water || this.coverAt(x - 10, z) === C.water || this.coverAt(x, z + 10) === C.water || this.coverAt(x, z - 10) === C.water) return y; return 0;
  }
  surface(x, z, y, out = {}) {
    const g = this.heightAt(x, z), r = this.roadAt(x, z, y, 1.3), on = r && r.d <= r.hw; out.road = on ? r : null; out.terrain = g; out.y = g; out.water = 0; if (!on && !r) { const l = this.waterAt(x, z, g); if (l) { out.y = Math.max(g, l - .45); out.water = l; } return out; }
    if (r.flags & (BRIDGE | TUNNEL)) { if (on) out.y = r.flags & TUNNEL || r.y > g || y < g - 3 ? r.y : g; } else if (r.y >= g) out.y = on ? r.y : Math.max(g, r.y - (r.d - r.hw) * .6); else if (on && g - r.y < 3) out.y = Math.min(g, r.y + .12); // beside the road a short shoulder leads down to the ground
    return out;
  }
  sunAt(p, L) { let v = 1, s = 420; const h = Math.hypot(L.x, L.z), t = L.y / Math.max(h, .001); for (let i = 0; i < 13; i++) { const over = (this.coarseAt(p.x + L.x / h * s, p.z + L.z / h * s) - (p.y + t * s + 25)) / (s * .03 + 22); v = Math.min(v, 1 - Math.max(0, Math.min(1, over))); s *= 1.36; } return v; }
  buildingAt(x, z, r, cb) { // cb(index, tile, pushX, pushZ, depth, roof height there, height of its underside) for every standing part within r
    const t = this.tileAt(x, z); if (!t) return; const lx = x - t.wx, lz = z - t.wz, k0 = cellOf(lx, lz), D = t.gb.d, B = t.bld, f = B.feet, turn = ++this.turn;
    for (let c = t.gb.o[k0], e = t.gb.o[k0 + 1]; c < e; c++) { const i = D[c]; if (this.state(t, B.own[i]) === 255) { const q = t.ruins?.get(B.own[i]); if (q && q.on && q.stamp !== turn) { q.stamp = turn; q.push(lx, lz, r, i, cb); } continue; } const a = B.off[i], b = B.off[i + 1]; let inside = false, bd = 1e9, nx = 0, nz = 0; for (let k = a, q = b - 1; k < b; q = k++) { const ax = f[q * 2], az = f[q * 2 + 1], bx = f[k * 2], bz = f[k * 2 + 1]; if (az > lz !== bz > lz && lx < (bx - ax) * (lz - az) / (bz - az) + ax) inside = !inside; const ex = bx - ax, ez = bz - az, g = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1))), dx = lx - ax - ex * g, dz = lz - az - ez * g, d = Math.hypot(dx, dz); if (d < bd) { bd = d; nx = dx / (d || 1); nz = dz / (d || 1); } } if (inside) cb(i, t, -nx, -nz, bd + r, roofY(B, i, lx, lz), B.base[i]); else if (bd < r) cb(i, t, nx, nz, r - bd, roofY(B, i, lx - nx * (bd + .15), lz - nz * (bd + .15)), B.base[i]); }
  }
}
const AROUND = [[0, 0], [-10, 0], [10, 0], [0, -10], [0, 10]], cl = (v) => (v < 0 ? 0 : v > 1983 ? 31 : v >> 6), cellOf = (x, z) => cl(z) * 32 + cl(x);
const _ts = [], _rs = []; // tiles and roads under the point roadAt() looks at
// Height of a road's surface as it is drawn: between the two cross sections around this point, which in a bend are not square to the
// road. Also says how far beyond the end of its line the point lies.
function level(r) {
  const L = r.t.lines, p = L.pts, a = L.off[r.i], z = L.off[r.i + 1] - 1, { lx, lz } = r; let q = r.q, f = 0, back = false; r.over = 0;
  for (let m = 0; m < 6; m++) {
    const k = q * 3; let ex = p[k + 3] - p[k], ez = p[k + 5] - p[k + 2]; const l = Math.hypot(ex, ez) || 1e-3; ex /= l; ez /= l; let nx = ex, nz = ez, c = 1;
    if (q > a) { const x = p[k] - p[k - 3], y = p[k + 2] - p[k - 1], h = Math.hypot(x, y) || 1e-3, u = 1 + (x * ex + y * ez) / h; if (u > .5) { nx = ex + x / h; nz = ez + y / h; c = u; } } const A = ((lx - p[k]) * nx + (lz - p[k + 2]) * nz) / c; nx = ex; nz = ez; c = 1;
    if (q + 1 < z) { const x = p[k + 6] - p[k + 3], y = p[k + 8] - p[k + 5], h = Math.hypot(x, y) || 1e-3, u = 1 + (x * ex + y * ez) / h; if (u > .5) { nx = ex + x / h; nz = ez + y / h; c = u; } } const B = ((p[k + 3] - lx) * nx + (p[k + 5] - lz) * nz) / c;
    if (A < 0) { if (q > a) { if (m && !back) { f = 0; break; } back = true; q--; continue; } r.over = -A; f = 0; break; }
    if (B < 0) { if (q + 1 < z) { if (back) { f = 1; break; } q++; continue; } r.over = -B; f = 1; break; }
    f = A / (A + B || 1); break;
  }
  const k = q * 3; r.y = p[k + 1] + (p[k + 4] - p[k + 1]) * f + .07 + .012 * (10 - Math.min(r.kd, 10));
}
