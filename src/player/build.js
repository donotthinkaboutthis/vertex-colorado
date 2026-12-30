import * as THREE from 'three';
import { L, PARS } from '../render/light.js';
import { DENT_V, DENT_VP, DENT_F } from '../render/dent.js';
// A tiny modelling kit: every part is a list of coloured flat faces.
export class Part {
  static low = false; // while this is on, rounded shapes come out plain: for cars and people that are far away
  constructor() { this.p = []; this.n = []; this.c = []; this.g = []; }
  tri(a, b, c, col, glow = 0) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z); if (l < 1e-9) return this; x /= l; y /= l; z /= l; this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.n.push(x, y, z); this.c.push(...col); this.g.push(glow); } return this; }
  quad(a, b, c, d, col, glow) { this.tri(a, b, c, col, glow); return this.tri(a, c, d, col, glow); }
  poly(pts, col, glow) { for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0], pts[i], pts[i + 1], col, glow); return this; }
  // box centred at x,y,z; tx/tz shrink the top, bev chamfers the vertical edges
  box(x, y, z, w, h, d, col, { tx = 1, tz = 1, sx = 0, sz = 0, bev = 0, glow = 0, rx = 0, ry = 0, rz = 0 } = {}) {
    const ring = (yy, kx, kz, ox, oz) => { const a = w / 2 * kx, b = d / 2 * kz, e = Math.min(bev, a * .9, b * .9); const q = e ? [[-a + e, -b], [a - e, -b], [a, -b + e], [a, b - e], [a - e, b], [-a + e, b], [-a, b - e], [-a, -b + e]] : [[-a, -b], [a, -b], [a, b], [-a, b]]; return q.map(([u, v]) => [u + ox, yy, v + oz]); };
    const m = rx || ry || rz ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)) : null, v = new THREE.Vector3();
    const T = (q) => { if (m) { v.set(...q).applyMatrix4(m); q = [v.x, v.y, v.z]; } return [q[0] + x, q[1] + y, q[2] + z]; };
    return this.loft([ring(-h / 2, 1, 1, 0, 0).map(T), ring(h / 2, tx, tz, sx, sz).map(T)], col, glow);
  }
  // rings of equal length, joined into a skin; colours can be a function (segment, side)
  loft(R, col, glow = 0, caps = true) {
    const C = typeof col === 'function' ? col : () => col; let cx = 0, cy = 0, cz = 0, k = 0; for (const r of R) for (const q of r) { cx += q[0]; cy += q[1]; cz += q[2]; k++; } cx /= k; cy /= k; cz /= k;
    const face = (pts, cc, ref) => { // turn outward, away from the local centre
      const a = pts[0], b = pts[1], c = pts[2]; const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const m = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length, s[2] + q[2] / pts.length], [0, 0, 0]); if (x * (m[0] - ref[0]) + y * (m[1] - ref[1]) + z * (m[2] - ref[2]) < 0) pts = pts.slice().reverse(); this.poly(pts, cc, glow); };
    const mid = (r) => r.reduce((s, q) => [s[0] + q[0] / r.length, s[1] + q[1] / r.length, s[2] + q[2] / r.length], [0, 0, 0]);
    for (let i = 0; i + 1 < R.length; i++) { const A = R[i], B = R[i + 1], a = mid(A), b = mid(B), ref = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; for (let j = 0; j < A.length; j++) { const n = (j + 1) % A.length; face([A[j], A[n], B[n], B[j]], C(i, j), ref); } }
    if (caps) { face(R[0], C(0, -1), mid(R[1])); face(R[R.length - 1], C(R.length - 2, -2), mid(R[R.length - 2])); } return this;
  }
  cyl(x, y, z, r, len, axis, col, { s = 14, r2 = r, glow = 0, cap = col } = {}) {
    const ring = (o, rr) => Array.from({ length: s }, (_, i) => { const a = i / s * Math.PI * 2, u = Math.cos(a) * rr, v = Math.sin(a) * rr; return axis === 'x' ? [x + o, y + u, z + v] : axis === 'y' ? [x + u, y + o, z + v] : [x + u, y + v, z + o]; });
    return this.loft([ring(-len / 2, r), ring(len / 2, r2)], (i, j) => (j < 0 ? cap : col), glow);
  }
  mirror(f) { f(1); f(-1); return this; }
  // softens the shading where faces meet at a shallow angle and keeps the hard edges
  crease(deg = 38) {
    const { p, n } = this, K = new Map(), m = p.length / 3, c = Math.cos(deg * Math.PI / 180), w = new Float32Array(m), o = new Array(n.length);
    for (let i = 0; i < m; i += 3) { const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2]; w[i] = w[i + 1] = w[i + 2] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); }
    for (let i = 0; i < m; i++) { const k = `${Math.round(p[i * 3] * 400)},${Math.round(p[i * 3 + 1] * 400)},${Math.round(p[i * 3 + 2] * 400)}`, l = K.get(k); l ? l.push(i) : K.set(k, [i]); }
    for (const l of K.values()) for (const a of l) { let x = 0, y = 0, z = 0; for (const b of l) if (n[a * 3] * n[b * 3] + n[a * 3 + 1] * n[b * 3 + 1] + n[a * 3 + 2] * n[b * 3 + 2] > c) { x += n[b * 3] * w[b]; y += n[b * 3 + 1] * w[b]; z += n[b * 3 + 2] * w[b]; } const q = Math.hypot(x, y, z) || 1; o[a * 3] = x / q; o[a * 3 + 1] = y / q; o[a * 3 + 2] = z / q; }
    this.n = o; return this;
  }
  // rings of equal length joined into a rounded skin: shading runs smoothly over every edge, the ends are flat faces
  skin(R, col, { glow = 0, caps = true } = {}) {
    const C = typeof col === 'function' ? col : () => col, m = R.length, n = R[0].length, N = R.map((r) => r.map(() => [0, 0, 0])), at = (i, j) => R[i][j % n], cross = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
    let way = 0; for (let i = 0; i + 1 < m; i++) { const mid = [0, 0, 0]; for (const r of [R[i], R[i + 1]]) for (const q of r) for (let k = 0; k < 3; k++) mid[k] += q[k] / n / 2; for (let j = 0; j < n; j++) { const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j), f = cross(a, c, b), g = cross(a, d, c), h = [f[0] + g[0], f[1] + g[1], f[2] + g[2]]; way += h[0] * (a[0] + c[0] - 2 * mid[0]) + h[1] * (a[1] + c[1] - 2 * mid[1]) + h[2] * (a[2] + c[2] - 2 * mid[2]); for (const [u, v] of [[i, j], [i, (j + 1) % n], [i + 1, (j + 1) % n], [i + 1, j]]) for (let k = 0; k < 3; k++) N[u][v][k] += h[k]; } }
    const s = way < 0 ? -1 : 1; for (const r of N) for (const v of r) { const l = Math.hypot(...v) || 1; v[0] *= s / l; v[1] *= s / l; v[2] *= s / l; }
    const put = (q, c) => { for (const [i, j] of q) { this.p.push(...at(i, j)); this.n.push(...N[i][j % n]); this.c.push(...c); this.g.push(glow); } }, same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;
    for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) { const c = C(i, j), A = [i, j], B = [i, j + 1], D = [i + 1, j + 1], E = [i + 1, j]; if (!same(at(i, j), at(i, j + 1))) put(s > 0 ? [A, D, B] : [A, B, D], c); if (!same(at(i + 1, j), at(i + 1, j + 1))) put(s > 0 ? [A, E, D] : [A, D, E], c); }
    if (caps) for (const [r, i, o] of [[R[0], -1, R[1]], [R[m - 1], -2, R[m - 2]]]) { const f = cross(r[0], r[Math.floor(n / 3)], r[Math.floor(n * 2 / 3)]); if (Math.hypot(...f) < 1e-9) continue; let d = 0; for (let k = 0; k < 3; k++) { let a = 0, b = 0; for (let j = 0; j < n; j++) { a += r[j][k]; b += o[j][k]; } d += f[k] * (a - b); } this.poly(d > 0 ? r : r.slice().reverse(), C(i, -1), glow); }
    return this;
  }
  // an egg: a0 to a1 is how far it goes from the south to the north pole, in degrees
  ball(x, y, z, rx, ry, rz, col, { n = 10, m = 6, a0 = -90, a1 = 90, glow = 0 } = {}) { if (Part.low) { if (Math.max(rx, ry, rz) < .03) return this; n = Math.min(n, 6); m = a0 > -90 ? 2 : 3; } const R = []; for (let i = 0; i <= m; i++) { const a = (a0 + (a1 - a0) * i / m) * Math.PI / 180, c = Math.max(0, Math.cos(a)), h = Math.sin(a); R.push(Array.from({ length: n }, (_, j) => { const t = j / n * Math.PI * 2; return [x + Math.cos(t) * rx * c, y + h * ry, z + Math.sin(t) * rz * c]; })); } return this.skin(R, col, { glow, caps: a0 > -90 }); }
  // a limb with round ends: a list of [x, y, z, radius across, radius along], from one end to the other
  limb(P, col, { n = 8, glow = 0 } = {}) { if (Part.low) { const o = n > 8 ? 6 : 4, c = P.length < 4 ? P : [P[0], P[P.length >> 1], P[P.length - 1]]; return this.skin(c.map(([x, y, z, a, b]) => Array.from({ length: o }, (_, j) => { const t = (j + .5) / o * Math.PI * 2; return [x + Math.cos(t) * a * 1.15, y, z + Math.sin(t) * b * 1.15]; })), col, { glow }); } const ring = ([x, y, z, a, b], k = 1, o = 0) => Array.from({ length: n }, (_, j) => { const t = (j + .5) / n * Math.PI * 2; return [x + Math.cos(t) * a * k, y + o, z + Math.sin(t) * b * k]; }), F = P[0], L = P[P.length - 1], d = Math.sign(L[1] - F[1]) || 1; return this.skin([ring(F, 0, -d * F[3] * .7), ring(F, .7, -d * F[3] * .5), ...P.map((q) => ring(q)), ring(L, .7, d * L[3] * .5), ring(L, 0, d * L[3] * .7)], col, { glow, caps: false }); }
  // a bent pipe with round ends that runs up and down or forwards: a list of [x, y, z, half width, half height]
  tube(P, col, { n = 8, glow = 0, tip = .8 } = {}) {
    const m = P.length, R = [], ring = ([x, y, z, a, b], t, k, o) => Array.from({ length: n }, (_, j) => { const q = j / n * Math.PI * 2, u = Math.cos(q) * a * k, v = Math.sin(q) * b * k, l = Math.hypot(t[1], t[2]) || 1; return [x + u + t[0] * o, y + v * t[2] / l + t[1] * o, z - v * t[1] / l + t[2] * o]; }), dir = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return d.map((v) => v / l); };
    const e = (i, s) => { const p = P[i], t = dir(i), r = (p[3] + p[4]) / 2 * tip; return [ring(p, t, 0, s * r), ring(p, t, .72, s * r * .68)]; }; const a = e(0, -1), b = e(m - 1, 1); R.push(a[0], a[1]); P.forEach((p, i) => R.push(ring(p, dir(i), 1, 0))); R.push(b[1], b[0]); return this.skin(R, col, { glow, caps: false });
  }
  // a box with rounded edges, stretched along z; tf and tb shrink the front and the back
  soft(x, y, z, w, h, d, r, col, { glow = 0, tf = 1, tb = 1, low = 1 } = {}) { if (Part.low) { const q = (zz, k) => { const u = w / 2 * k; return [[x - u, y - h / 2, z + zz], [x + u, y - h / 2, z + zz], [x + u, y - h / 2 + h * k, z + zz], [x - u, y - h / 2 + h * k, z + zz]]; }; return this.loft([q(-d / 2, tf), q(d / 2, tb)], col, glow); } const ring = (zz, a, b, q, oy = 0) => { const o = []; for (const [sx, sy, t0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k < 3; k++) { const t = (t0 + k / 2) * Math.PI / 2, e = sy < 0 ? q * low : q; o.push([x + sx * (a - e) + Math.cos(t) * e, y + oy + sy * (b - e) + Math.sin(t) * e, z + zz]); } return o; }, a = w / 2, b = h / 2, c = d / 2; r = Math.min(r, a * .6, b * .6, c * .9); const S = [[-c, r, tf], [-c + r * .3, r * .3, 1 - (1 - tf) * .7], [-c + r, 0, 1 - (1 - tf) * .35], [c - r, 0, 1 - (1 - tb) * .35], [c - r * .3, r * .3, 1 - (1 - tb) * .7], [c, r, tb]]; return this.skin(S.map(([zz, i, k]) => ring(zz, (a - i) * k, b * (1 + k) / 2 - i, Math.max(.002, Math.min(r, (a - i) * k * .95, (b * (1 + k) / 2 - i) * .95)), -b * (1 - k) / 2)), col, { glow }); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1)); g.computeBoundingBox(); return g; }
}
export const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const paintU = { uPaint: { value: new THREE.Color('#c22a22') }, uHead: { value: 1 }, uBrake: { value: 0 }, uJet: { value: 0 }, uSunK: { value: 1 }, uSkyA: { value: new THREE.Color() }, uSkyB: { value: new THREE.Color() } };
// PAINT marks panels that take the player's chosen colour. Glow codes: 1 headlight, 2 brake, 3 jet, 4 eye
export const PAINT = [1, 0, 1];
export function heroMaterial(bent = { uDent: { value: new Float32Array(16) } }) { // bent: the dents, for machines that can be damaged
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: false, specular: 0x4a4440, shininess: 46 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, L, paintU, bent);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vG; varying vec3 vWN; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=aGlow; transformed+=dOff; vWN=normalize(mat3(modelMatrix)*objectNormal); vWP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.vertexShader = s.vertexShader.replace('void main() {', `uniform vec4 uDent[4]; ${DENT_VP}\nvoid main() {`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + DENT_V([0, 1, 2, 3].map((i) => `uDent[${i}]`)));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#define SOFT_AT vWP\n' + PARS + 'varying float vG; varying vec3 vWN; varying vec3 vWP; uniform vec3 uPaint,uSkyA,uSkyB; uniform float uHead,uBrake,uJet,uSunK;' + DENT_F)
      .replace('#include <color_fragment>', 'vec3 hc=vColor.rgb; float gloss=.10, coat=0.; if(hc.r>.99&&hc.g<.01&&hc.b>.99){ hc=uPaint; gloss=.16; coat=1.; } broken(hc,vG); diffuseColor.rgb=hc;')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=uSunK;'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 V=normalize(vWP-cameraPosition), RR=reflect(V,normalize(vWN)); float fr=pow(1.-max(dot(-V,normalize(vWN)),0.),3.); if(uHQ>.5){ float br=max(hc.r,max(hc.g,hc.b)), rg=coat>.5?.5:br<.04?2.6:3.4; reflectedLight.indirectDiffuse+=envAt(RR,rg)*(coat>.5?.045+.60*fr*fr:.030+.20*fr); } else reflectedLight.indirectDiffuse+=mix(uSkyB,uSkyA,smoothstep(-.1,.6,RR.y))*smoothstep(-.25,.2,RR.y)*(gloss*.35+fr*gloss*1.5);
      vec3 em=vec3(0.); if(vG>3.5) em=vec3(.25,1.6,2.0); else if(vG>2.5) em=mix(vec3(.02),vec3(1.5,.62,.25),uJet); else if(vG>1.5) em=vec3(1.3,.04,.02)*(.12+uBrake); else if(vG>.5) em=vec3(1.5,1.3,.95)*(.25+uHead*1.6); reflectedLight.indirectDiffuse+=em*dLit;`);
  };
  m.bent = bent; return m;
}
