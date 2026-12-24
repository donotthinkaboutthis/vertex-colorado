import * as THREE from 'three';
import { TILE, N, V, STEP, TX, TZ, WORLD_W, WORLD_D, C, BRIDGE, TUNNEL, roadWidth, fetchGz, decodeNode } from './format.js';
import { U, terrainMat, roadMat, buildingMat, waterMat, treeMaterial, treeUniforms } from './materials.js';
import { coniferGeo, broadleafGeo, coneGeo, blobGeo } from './plants.js';

const I = (() => { // one shared index: the 128 x 128 grid plus skirts
  const a = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * V + i; a.push(k, k + V, k + 1, k + 1, k + V, k + V + 1); }
  return a;
})();
const SK = (() => { const a = [], s = V * V; const e = [(i) => i, (i) => N * V + i, (i) => i * V, (i) => i * V + N], f = [1, 0, 0, 1]; for (let q = 0; q < 4; q++) for (let i = 0; i < N; i++) { const p = e[q](i), r = e[q](i + 1), b = s + q * V + i, d = b + 1; f[q] ? a.push(p, r, b, r, d, b) : a.push(p, b, r, r, b, d); } return a; })();

export class World {
  constructor(scene, base, quality) {
    this.scene = scene; this.base = base; this.q = quality; this.origin = new THREE.Vector3(0, 0, 0);
    this.nodes = new Map(); this.tiles = new Map(); this.pending = new Map(); this.id = 0; this.queue = []; this.upload = [];
    this.group = new THREE.Group(); scene.add(this.group);
    const n = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    this.workers = Array.from({ length: n }, () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = 0; w.postMessage({ type: 'init', base: new URL(base, location.href).href }); w.onmessage = (e) => this.done(w, e.data); return w; });
    this.index = new THREE.BufferAttribute(new Uint16Array([...I, ...SK]), 1); this.skirt = SK;
    this.levels = 6; this.drawn = [];
    this.treeLod = { near: new THREE.Vector4(0, 260, 0, 0), mid: new THREE.Vector4(260, 1500, 0, 0), far: new THREE.Vector4(1500, 1e6, 0, 0) };
    this.setQuality(quality);
    this.tm = [0, 1].map((s) => ({ near: treeMaterial(s, this.treeLod.near), mid: treeMaterial(s, this.treeLod.mid), far: treeMaterial(s, this.treeLod.far) }));
    this.geo = [{ near: coniferGeo(), mid: coneGeo(5, 2), far: coneGeo(3, 1) }, { near: broadleafGeo(), mid: blobGeo(0), far: blobGeo(0) }];
  }
  setQuality(q) {
    this.q = q; const L = this.treeLod; L.near.y = L.mid.x = [90, 160, 240][q]; L.mid.y = L.far.x = [650, 1050, 1500][q];
    this.split = [.85, 1.1, 1.35][q]; this.contentR = [2100, 3000, 3900][q]; this.farR = [3200, 4600, 6500][q];
  }
  async init() {
    this.meta = await (await fetch(this.base + 'world.json')).json();
    // coarse heights for mountain shadows, the map and far queries (level 4: one sample every 256 m)
    const lv = 4, [nx, nz] = this.meta.levels[lv], w = 641, h = 281; const jobs = []; this.coarse = { w, h, step: 256, H: new Float32Array(w * h), C: new Uint8Array(w * h) };
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) jobs.push(fetchGz(`${this.base}t/${lv}/${x}_${z}.bin.gz`).then((b) => { const d = decodeNode(b); for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) { const a = x * N + i, c = z * N + j; if (a < w && c < h) { this.coarse.H[c * w + a] = d.h[j * V + i]; this.coarse.C[c * w + a] = d.c[j * V + i]; } } }));
    await Promise.all(jobs);
    const W = 640, D = 280, half = new Uint16Array(W * D); for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) half[j * W + i] = THREE.DataUtils.toHalfFloat(this.coarse.H[j * w + i]);
    const t = new THREE.DataTexture(half, W, D, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uHeight.value = t;
  }
  worker(key) { let h = 7; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return this.workers[h % this.workers.length]; }
  ask(key, msg, home, pr) { if (this.pending.has(key)) { this.pending.get(key).pr = pr; return; } const q = { key, msg, home, pr }; this.pending.set(key, q); this.queue.push(q); }
  pump() {
    this.queue.sort((a, b) => a.pr - b.pr);
    for (let i = 0; i < this.queue.length; i++) { const q = this.queue[i]; if (q.pr > 1e8) { this.queue.splice(i--, 1); this.pending.delete(q.key); continue; } const w = this.worker(q.home); if (w.busy >= 2) continue; w.busy++; q.id = ++this.id; (this.flight ||= new Map()).set(q.id, q); w.postMessage({ ...q.msg, id: q.id }); this.queue.splice(i--, 1); }
  }
  done(w, m) { w.busy--; const q = this.flight.get(m.id); this.flight.delete(m.id); if (!m.ok) { console.warn(m.err); setTimeout(() => this.pending.delete(q.key), 2000); } else this.upload.push({ q, r: m.r }); this.pump(); }

  // ---- building GPU objects ----
  buildNode(q, r) {
    const { lv, x, z } = q.msg, size = TILE * 2 ** lv, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(r.col, 4, true));
    g.setIndex(r.index ? new THREE.BufferAttribute(new Uint16Array([...r.index, ...this.skirt]), 1) : this.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, (r.lo + r.hi) / 2, size / 2), Math.hypot(size * .7072, (r.hi - r.lo) / 2 + 20));
    const m = new THREE.Mesh(g, terrainMat); m.receiveShadow = true; m.castShadow = lv < 0; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 5;
    this.group.add(m); const n = { key: q.key, lv, x, z, size, wx: x * size, wz: z * size, mesh: m, h: r.h, lo: r.lo, hi: r.hi, used: this.frame };
    this.place(m, n.wx, n.wz); this.nodes.set(q.key, n);
  }
  mesh(d, mat, order) {
    if (!d.idx.length) return null; const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 4, true)); g.setAttribute('aA', new THREE.BufferAttribute(d.a, 3)); g.setAttribute('aB', new THREE.BufferAttribute(d.b, 4));
    g.setIndex(new THREE.BufferAttribute(d.pos.length / 3 < 65536 ? new Uint16Array(d.idx) : d.idx, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = order; return m;
  }
  buildTile(q, r) {
    const { x, z } = q.msg, t = { key: q.key, x, z, wx: x * TILE, wz: z * TILE, meshes: [], lines: r.lines, bld: r.bld, cover: r.cover, signals: r.signals, lamps: r.roads.lamps, trees: [] };
    const add = (m, r) => { if (m) { m.userData.r = r; this.place(m, t.wx, t.wz); this.group.add(m); t.meshes.push(m); } return m; };
    t.road = add(this.mesh(r.roads, roadMat, 4), 'road'); t.roadMajor = r.roads.major; t.roadAll = r.roads.idx.length;
    add(this.mesh(r.water, waterMat, 6), 'water');
    t.big = add(this.mesh(r.big, buildingMat, 2), 'big'); t.small = add(this.mesh(r.small, buildingMat, 3), 'small'); for (const m of [t.big, t.small]) if (m) m.castShadow = true;
    const inst = (base, d, n) => { const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k of ['position', 'normal', 'aK']) g.setAttribute(k, base.attributes[k]); g.setAttribute('aT', d.aT); g.setAttribute('aC', d.aC); g.instanceCount = n; return g; };
    const mk = (d, sp, lod, cx, cz, rad) => {
      d.aT ||= new THREE.InstancedBufferAttribute(d.p, 4); d.aC ||= new THREE.InstancedBufferAttribute(d.q, 4, true);
      const g = inst(this.geo[sp][lod], d, d.n); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (d.lo + d.hi) / 2, cz), Math.hypot(rad, (d.hi - d.lo) / 2) + 8);
      const [mat, dep] = this.tm[sp][lod], m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.castShadow = lod === 'near'; m.receiveShadow = lod === 'near'; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 3; this.place(m, t.wx, t.wz); this.group.add(m); return { m, d, sp, lod, cx, cz };
    };
    r.trees.cells.forEach((d, i) => { if (!d) return; const c = i >> 1, cx = (c % 8 + .5) * 256, cz = ((c >> 3) + .5) * 256, sp = i & 1; t.trees.push(mk(d, sp, 'near', cx, cz, 182), mk(d, sp, 'mid', cx, cz, 182)); });
    r.trees.far.forEach((d, sp) => { if (d) t.trees.push(mk(d, sp, 'far', 1024, 1024, 1449)); });
    this.tiles.set(q.key, t); this.indexTile(t); this.onTile?.(t);
  }
  indexTile(t) { // 32 x 32 lookup grid for roads and buildings
    const G = 32, s = TILE / G, R = Array.from({ length: G * G }, () => []), B = Array.from({ length: G * G }, () => []), L = t.lines, cl = (v) => Math.max(0, Math.min(G - 1, Math.floor(v / s)));
    for (let i = 0; i < L.kind.length; i++) { const w = roadWidth(L.kind[i], L.flags[i]) / 2 + 3; for (let k = L.off[i]; k + 1 < L.off[i + 1]; k++) { const a = k * 3, p = L.pts; for (let z = cl(Math.min(p[a + 2], p[a + 5]) - w); z <= cl(Math.max(p[a + 2], p[a + 5]) + w); z++) for (let x = cl(Math.min(p[a], p[a + 3]) - w); x <= cl(Math.max(p[a], p[a + 3]) + w); x++) R[z * G + x].push(i, k); } }
    const f = t.bld.feet; for (let i = 0; i < t.bld.base.length; i++) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = t.bld.off[i]; k < t.bld.off[i + 1]; k++) { x0 = Math.min(x0, f[k * 2]); x1 = Math.max(x1, f[k * 2]); z0 = Math.min(z0, f[k * 2 + 1]); z1 = Math.max(z1, f[k * 2 + 1]); } for (let z = cl(z0 - 4); z <= cl(z1 + 4); z++) for (let x = cl(x0 - 4); x <= cl(x1 + 4); x++) B[z * G + x].push(i); }
    t.gr = R; t.gb = B;
  }
  place(m, wx, wz) { m.userData.w = [wx, wz]; m.matrix.makeTranslation(wx - this.origin.x, -this.origin.y, wz - this.origin.z); m.matrixWorldNeedsUpdate = true; }
  setOrigin(x, y, z) { this.origin.set(x, y, z); U.uOrg.value.copy(this.origin); for (const m of this.group.children) if (m.userData.w) this.place(m, ...m.userData.w); }

  // ---- per frame ----
  update(cam, dt, budget = 2) { // cam: absolute world position
    this.frame = (this.frame || 0) + 1; this.cam = cam;
    let n = 0; this.upload.sort((a, b) => a.q.pr - b.q.pr); while (this.upload.length && n < budget) { const { q, r } = this.upload.shift(); this.pending.delete(q.key); q.msg.type === 'node' ? this.buildNode(q, r) : this.buildTile(q, r); n += q.msg.type === 'node' ? 1 : 2; }
    if (this.frame % 6 === 1 || n) this.select(cam);
  }
  select(cam) {
    for (const p of this.queue) p.pr = 1e9; const show = []; const lvTop = 5, S = TILE * 2 ** lvTop;
    const need = (lv, x, z, d) => { const k = `${lv}_${x}_${z}`, n = this.nodes.get(k); if (n) { n.used = this.frame; return n; } const f = 2 ** Math.max(0, -lv); this.ask(k, { type: 'node', lv, x, z }, Math.floor(x / f) + '_' + Math.floor(z / f), d / 1000 - lv * .5 + (lv >= 3 ? -10 : 0)); return null; };
    const dist = (lv, x, z) => { const s = TILE * 2 ** lv, dx = Math.max(x * s - cam.x, 0, cam.x - (x + 1) * s), dz = Math.max(z * s - cam.z, 0, cam.z - (z + 1) * s), g = this.coarseAt(Math.min(WORLD_W, Math.max(0, cam.x)), Math.min(WORLD_D, Math.max(0, cam.z))); return Math.hypot(dx, dz, Math.max(0, cam.y - g - 150)); };
    const visit = (lv, x, z) => {
      const s = TILE * 2 ** lv; if (x < 0 || z < 0 || x * s >= WORLD_W || z * s >= WORLD_D) return true;
      const d = dist(lv, x, z), n = need(lv, x, z, d), lim = lv === -1 ? 420 * this.split : lv === 0 ? 1000 * this.split : s * this.split;
      if (lv > -2 && d < lim) {
        const kids = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => [lv - 1, x * 2 + a, z * 2 + b]); let ok = true;
        for (const c of kids) { const cs = s / 2; if (c[1] * cs >= WORLD_W || c[2] * cs >= WORLD_D) continue; if (!need(...c, dist(...c))) ok = false; }
        if (ok) { for (const c of kids) visit(...c); return; }
      }
      if (n) show.push(n);
    };
    for (let x = 0; x * S < WORLD_W; x++) for (let z = 0; z * S < WORLD_D; z++) visit(lvTop, x, z);
    for (const n of this.drawn) n.mesh.visible = false; for (const n of show) n.mesh.visible = true; this.drawn = show;
    // tile content
    const tx = Math.floor(cam.x / TILE), tz = Math.floor(cam.z / TILE), R = Math.ceil(this.farR / TILE), agl = Math.max(0, cam.y - this.coarseAt(cam.x, cam.z)), out = agl > 7000;
    for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const x = tx + a, z = tz + b; if (x < 0 || z < 0 || x >= TX || z >= TZ || out) continue; const d = this.tileDist(x, z, cam); if (d > this.farR) continue; const k = 't' + x + '_' + z, t = this.tiles.get(k); if (t) t.used = this.frame; else this.ask(k, { type: 'tile', x, z }, x + '_' + z, d / 900 + .6); }
    for (const t of this.tiles.values()) {
      const d = Math.hypot(this.tileDist(t.x, t.z, cam), agl * .8), far = d > this.farR + 900;
      if (t.road) { t.road.visible = !far; t.road.geometry.setDrawRange(0, d < this.contentR * .75 ? t.roadAll : t.roadMajor); }
      for (const m of t.meshes) if (m.userData.r === 'water') m.visible = !far; if (t.big) t.big.visible = !far; if (t.small) t.small.visible = d < this.contentR;
      const L = this.treeLod;
      for (const e of t.trees) {
        if (e.lod === 'far') { e.m.visible = !far; continue; }
        const cx = t.wx + e.cx, cz = t.wz + e.cz, dh = Math.hypot(cx - cam.x, cz - cam.z), dn = Math.max(0, dh - 182);
        if (e.lod === 'near') e.m.visible = dn < L.near.y && agl < 500; else { e.m.visible = dn < L.mid.y && dh + 182 > L.mid.x && agl < 2500; if (e.m.visible) e.m.geometry.instanceCount = Math.ceil(e.d.n * (dn > L.mid.y * .55 ? .5 : 1) * [.6, .85, 1][this.q]); }
      }
      if (this.frame - t.used > 400 && d > this.farR + 2500) this.dropTile(t);
    }
    if (this.nodes.size > 240) { const old = [...this.nodes.values()].filter((n) => !n.mesh.visible && n.lv < 4 && this.frame - n.used > 300).sort((a, b) => a.used - b.used).slice(0, 30); for (const n of old) { this.group.remove(n.mesh); n.mesh.geometry.dispose(); this.nodes.delete(n.key); } }
    this.pump();
  }
  dropTile(t) { for (const m of t.meshes) { this.group.remove(m); m.geometry.dispose(); } for (const e of t.trees) { this.group.remove(e.m); e.m.geometry.index = null; e.m.geometry.dispose(); } this.onDrop?.(t); this.tiles.delete(t.key); }
  tileDist(x, z, c) { const wx = x * TILE, wz = z * TILE; return Math.hypot(Math.max(wx - c.x, 0, c.x - wx - TILE), Math.max(wz - c.z, 0, c.z - wz - TILE)); }

  // ---- queries (absolute coordinates) ----
  coarseAt(x, z) { const c = this.coarse, a = Math.min(c.w - 1.001, Math.max(0, x / c.step)), b = Math.min(c.h - 1.001, Math.max(0, z / c.step)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, k = j * c.w + i, H = c.H; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + c.w] * (1 - u) + H[k + c.w + 1] * u) * v; }
  heightAt(x, z) {
    for (let lv = -2; lv < 5; lv++) {
      const s = TILE * 2 ** lv, i = Math.floor(x / s), j = Math.floor(z / s), n = this.nodes.get(`${lv}_${i}_${j}`); if (!n) continue;
      const st = s / N, a = (x - i * s) / st, b = (z - j * s) / st, p = Math.min(N - 1, Math.floor(a)), q = Math.min(N - 1, Math.floor(b)), u = a - p, v = b - q, k = q * V + p, h = n.h;
      return u + v <= 1 ? h[k] + (h[k + 1] - h[k]) * u + (h[k + V] - h[k]) * v : h[k + V + 1] + (h[k + V] - h[k + V + 1]) * (1 - u) + (h[k + 1] - h[k + V + 1]) * (1 - v);
    }
    return this.coarseAt(x, z);
  }
  ready(x, z) { return this.nodes.has(`-1_${Math.floor(x / 1024)}_${Math.floor(z / 1024)}`) && this.tiles.has(`t${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`); }
  tileAt(x, z) { return this.tiles.get(`t${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`); }
  coverAt(x, z) { const t = this.tileAt(x, z); return t ? t.cover[Math.round((z - t.wz) / STEP) * V + Math.round((x - t.wx) / STEP)] : C.grass; }
  // Best road under a point. yRef picks the right deck where roads cross.
  roadAt(x, z, yRef, extra = 0) {
    let best = null, bs = 1e9; const seen = [];
    for (const [a, b] of [[0, 0], [-10, 0], [10, 0], [0, -10], [0, 10]]) { // roads can lie just over a tile border
      const t = this.tileAt(x + a, z + b); if (!t || seen.includes(t)) continue; seen.push(t);
      const lx = x - t.wx, lz = z - t.wz, ci = (v) => Math.max(0, Math.min(31, Math.floor(v / 64))), cell = t.gr[ci(lz) * 32 + ci(lx)], L = t.lines, p = L.pts;
      for (let c = 0; c < cell.length; c += 2) {
        const i = cell[c], kd = L.kind[i]; if (kd === 11 || kd === 14) continue; const k = cell[c + 1] * 3, ex = p[k + 3] - p[k], ez = p[k + 5] - p[k + 2], LL = ex * ex + ez * ez || 1e-6; let f = ((lx - p[k]) * ex + (lz - p[k + 2]) * ez) / LL; f = f < 0 ? 0 : f > 1 ? 1 : f;
        const dx = lx - p[k] - ex * f, dz = lz - p[k + 2] - ez * f, d = Math.hypot(dx, dz), hw = roadWidth(kd, L.flags[i]) / 2; if (d > hw + extra) continue;
        const y = p[k + 1] + (p[k + 4] - p[k + 1]) * f; if (y > yRef + 2.6) continue; const s = Math.abs(yRef - y) + Math.max(0, d - hw) * 2 + kd * .05; if (s >= bs) continue;
        bs = s; const l = Math.sqrt(LL); best = { y: y + .07 + .012 * (10 - Math.min(kd, 10)), kind: kd, flags: L.flags[i], name: L.names[L.name[i]], d, hw, dx: ex / l, dz: ez / l, cx: x - dx, cz: z - dz, i, t };
      }
    }
    return best;
  }
  // Ground for a body at height y: decks, tunnels, roads, then terrain
  surface(x, z, y, out = {}) {
    const g = this.heightAt(x, z), r = this.roadAt(x, z, y); out.road = r; out.terrain = g; out.y = g;
    if (r) { if (r.flags & (BRIDGE | TUNNEL)) out.y = r.flags & TUNNEL || r.y > g || y < g - 3 ? r.y : g; else if (Math.abs(r.y - g) < 3) out.y = Math.max(r.y, Math.min(g, r.y + .12)); }
    return out;
  }
  sunAt(p, L) { let v = 1, s = 420; const h = Math.hypot(L.x, L.z), t = L.y / Math.max(h, .001); for (let i = 0; i < 13; i++) { const over = (this.coarseAt(p.x + L.x / h * s, p.z + L.z / h * s) - (p.y + t * s + 25)) / (s * .03 + 22); v = Math.min(v, 1 - Math.max(0, Math.min(1, over))); s *= 1.36; } return v; }
  buildingAt(x, z, r, cb) { // cb(index, tile, pushX, pushZ, depth)
    const t = this.tileAt(x, z); if (!t) return; const lx = x - t.wx, lz = z - t.wz, list = t.gb[Math.min(31, Math.floor(lz / 64)) * 32 + Math.min(31, Math.floor(lx / 64))], f = t.bld.feet;
    for (const i of list) { const a = t.bld.off[i], b = t.bld.off[i + 1]; let inside = false, bd = 1e9, nx = 0, nz = 0; for (let k = a, q = b - 1; k < b; q = k++) { const ax = f[q * 2], az = f[q * 2 + 1], bx = f[k * 2], bz = f[k * 2 + 1]; if (az > lz !== bz > lz && lx < (bx - ax) * (lz - az) / (bz - az) + ax) inside = !inside; const ex = bx - ax, ez = bz - az, g = Math.max(0, Math.min(1, ((lx - ax) * ex + (lz - az) * ez) / (ex * ex + ez * ez || 1))), dx = lx - ax - ex * g, dz = lz - az - ez * g, d = Math.hypot(dx, dz); if (d < bd) { bd = d; nx = dx / (d || 1); nz = dz / (d || 1); } } if (inside) cb(i, t, -nx, -nz, bd + r); else if (bd < r) cb(i, t, nx, nz, r - bd); }
  }
}
