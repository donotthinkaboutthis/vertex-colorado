import * as THREE from 'three';
// Trees with real foliage: clumps of painted leaves on small cards around a dark heart. The light treats the whole crown as one soft shape, like brush work.
const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }), lerp = (a, b, t) => a + (b - a) * t;
// left half: a clump of round leaves, right half: a spray of needles
export function leafTex() {
  const S = 512, c = document.createElement('canvas'); c.width = S * 2; c.height = S; const g = c.getContext('2d'), R = rnd(); g.lineCap = 'round';
  for (let k = 0; k < 3; k++) for (let i = 0; i < 95; i++) { const a = R() * 6.283, r = Math.sqrt(R()) * S * (.40 - k * .05), x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r * .92, l = S * (.040 + R() * .030), v = 105 + k * 45 + R() * 50 - y / S * 30; g.save(); g.translate(x, y); g.rotate(a + (R() - .5) * 1.7); g.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * .95, l * 1.15, 0); g.quadraticCurveTo(0, l * .95, -l, 0); g.fill(); g.restore(); }
  const nd = (x0, y0, x1, y1, w, v) => { g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = w; g.beginPath(); g.moveTo(S + x0, y0); g.lineTo(S + x1, y1); g.stroke(); };
  // the spray grows from the bottom middle to the top, wide at the foot
  for (let k = 0; k < 3; k++) for (let i = 0; i < 30; i++) { const t = i / 30, y = S * (.97 - t * .90), w = S * (.44 * (1 - t) ** .8 + .03); for (const s of [-1, 1]) { const e = w * (.55 + R() * .5), dy = S * (.05 + R() * .10) * (1 - t * .4), n = 9; for (let j = 0; j < n; j++) { const f = j / n, x = S / 2 + s * e * f, yy = y + (k - 1) * 5 - dy * f * .3 + e * f * .18, L = S * (.046 + R() * .024) * (1 - f * .35); if (R() < .16 + f * .22) continue; nd(x, yy, x + s * L * (.55 + R() * .4), yy + L * (.15 + R() * .8), 5.4 - f * 2, (85 + k * 45 + R() * 50) | 0); } } }
  const d = g.getImageData(0, 0, S * 2, S), p = d.data; for (let i = 0; i < p.length; i += 4) if (p[i + 3] < 8) { p[i] = p[i + 1] = p[i + 2] = 130; } const t = new THREE.DataTexture(new Uint8Array(p.buffer), S * 2, S, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.flipY = false; t.needsUpdate = true; return t;
}
export const LEAF = { uLeaf: { value: null } };
class Bush {
  constructor() { this.p = []; this.n = []; this.k = []; this.l = []; this.ix = []; }
  v(p, n, k, u = -1, w = -1) { this.p.push(...p); this.n.push(...n); this.k.push(k); this.l.push(u, w); return this.k.length - 1; }
  add(g, f) { const P = g.attributes.position, o = this.k.length; for (let i = 0; i < P.count; i++) this.v(...f(P.getX(i), P.getY(i), P.getZ(i))); if (g.index) for (const i of g.index.array) this.ix.push(i + o); else for (let i = 0; i < P.count; i++) this.ix.push(i + o); return this; }
  // a card: middle, half sides a and b, normals bend outward from n
  card(c, a, b, n, k, half, kf = 0) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => { const x = [0, 1, 2].map((m) => c[m] + a[m] * s + b[m] * t), l = [0, 1, 2].map((m) => n[m] + (a[m] * s + b[m] * t) * 1.1), h = Math.hypot(...l) || 1; return this.v(x, l.map((e) => e / h), k + t * kf, (s * .5 + .5) * .496 + half * .502 + .001, .5 - t * .496); }); this.ix.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  trunk(r, top, n = 6, bend = .012) { const o = this.k.length; for (let j = 0; j < 4; j++) for (let i = 0; i <= n; i++) { const a = i / n * 6.2832, y = lerp(-.04, top, j / 3), w = r * (j ? 1 - j * .16 : 1.7); this.v([Math.cos(a) * w + Math.sin(j * 1.7) * bend, y, Math.sin(a) * w + Math.cos(j * 2.1) * bend - bend], [Math.cos(a), 0, Math.sin(a)], -1); } for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) { const a = o + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; this.ix.push(a, c, b, b, c, d); } }
  geo() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('aK', f(this.k, 1)); g.setAttribute('aL', f(this.l, 2)); g.setIndex(this.ix); return g; }
}
const nz = (v) => { const l = Math.hypot(...v) || 1; return v.map((e) => e / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mul = (a, k) => a.map((e) => e * k);
// crown: gives for a direction the skin of the crown: place, shade, normal
export function leafyGeo(crown, cards = 230, size = .062, hull = 2) {
  const b = new Bush(), R = rnd(); b.trunk(.018, .46); b.add(new THREE.IcosahedronGeometry(1, hull), (x, y, z) => { const l = Math.hypot(x, y, z), [p, k, n] = crown(x / l, y / l, z / l), c = [0, .60, 0]; return [p.map((e, m) => c[m] + (e - c[m]) * .86), n, Math.max(.02, k * .55)]; });
  for (let i = 0; i < cards; i++) { const y = 1 - 2 * (i + .5) / cards, r = Math.sqrt(1 - y * y), a = i * 2.39996 + R() * .3, [p, k, n] = crown(Math.cos(a) * r, y, Math.sin(a) * r), s = size * (.75 + R() * .6), t = nz(cross(n, [R() - .5, R() - .5, R() - .5])), u = nz(cross(n, t)), tilt = (R() - .5) * 1.1, q = R() * 6.283, A = mul(nz(t.map((e, m) => e * Math.cos(q) + u[m] * Math.sin(q))), s), Bv = nz(u.map((e, m) => (e * Math.cos(q) - t[m] * Math.sin(q)) + n[m] * tilt)); b.card(p.map((e, m) => e + n[m] * (R() * .022 - .004)), A, mul(Bv, s), n, Math.min(1, k + (R() - .5) * .16), 0); }
  return b.geo();
}
// size and drop: branches of the near tree are many and small, further away fewer and larger ones carry the shape
export function pineGeo(tiers = 17, around = 10, size = .33, core = .075) {
  const b = new Bush(), R = rnd(); b.trunk(.016, .24); b.add(new THREE.ConeGeometry(core, .80, 7, 3, true), (x, y, z) => { const h = (y + .40) / .80; return [[x, .14 + h * .78, z], nz([x, .10, z]), .02 + h * .16]; });
  for (let t = 0; t < tiers; t++) { const f = t / (tiers - 1), y = .12 + f * .815, len = (.215 * (1 - f) ** .80 + .030) * (.84 + R() * .30), n = Math.max(4, Math.round(around * (1 - f * .5))); for (let i = 0; i < n; i++) { const a = (i + t * .5 + R() * .5) / n * 6.2832, c = Math.cos(a), s = Math.sin(a), L = len * (.74 + R() * .46), dy = -.22 - (1 - f) * .30 + R() * .22, dir = nz([c, dy, s]), sd = [-s, 0, c], rl = (R() - .5) * .9, sv = nz([sd[0] * Math.cos(rl), Math.sin(rl), sd[2] * Math.cos(rl)]), m = [c * L * .5, y + dy * L * .5 + .03, s * L * .5]; b.card(m, mul(sv, L * size + .010), mul(dir, L * .54), nz([c, .55, s]), .26 + f * .30 + (R() - .5) * .16, 1, .30); } }
  for (let i = 0; i < 3; i++) { const a = i / 3 * 3.1416, c = Math.cos(a), s = Math.sin(a); b.card([0, .955, 0], [c * .030, 0, s * .030], [0, .055, 0], [0, 1, 0], .8, 1, .1); } return b.geo();
}
export const bare = (g) => { g.setAttribute('aL', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2)); return g; };
