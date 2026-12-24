import * as THREE from 'three';
// A tiny modelling kit: every part is a list of coloured flat faces.
export class Part {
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
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.g, 1)); g.computeBoundingBox(); return g; }
}
export const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const paintU = { uPaint: { value: new THREE.Color('#c22a22') }, uHead: { value: 1 }, uBrake: { value: 0 }, uJet: { value: 0 }, uSunK: { value: 1 }, uSkyA: { value: new THREE.Color() }, uSkyB: { value: new THREE.Color() } };
// PAINT marks panels that take the player's chosen colour. Glow codes: 1 headlight, 2 brake, 3 jet, 4 eye
export const PAINT = [1, 0, 1];
export function heroMaterial() {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: false, specular: 0x6a625c, shininess: 46 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, paintU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow; varying float vG; varying vec3 vWN; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=aGlow; vWN=normalize(mat3(modelMatrix)*normal); vWP=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG; varying vec3 vWN; varying vec3 vWP; uniform vec3 uPaint,uSkyA,uSkyB; uniform float uHead,uBrake,uJet,uSunK;')
      .replace('#include <color_fragment>', 'vec3 hc=vColor.rgb; float gloss=.10; if(hc.r>.99&&hc.g<.01&&hc.b>.99){ hc=uPaint; gloss=.30; } diffuseColor.rgb=hc;')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=uSunK;'))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec3 V=normalize(vWP-cameraPosition), RR=reflect(V,normalize(vWN)); float fr=pow(1.-max(dot(-V,normalize(vWN)),0.),3.); reflectedLight.indirectDiffuse+=mix(uSkyB,uSkyA,smoothstep(-.1,.6,RR.y))*smoothstep(-.25,.2,RR.y)*(gloss*.35+fr*gloss*1.5);
      vec3 em=vec3(0.); if(vG>3.5) em=vec3(.25,1.6,2.0); else if(vG>2.5) em=mix(vec3(.02),vec3(2.4,1.1,.5)*2.2,uJet); else if(vG>1.5) em=vec3(1.3,.04,.02)*(.12+uBrake); else if(vG>.5) em=vec3(1.5,1.3,.95)*(.25+uHead*1.6); reflectedLight.indirectDiffuse+=em;`);
  };
  return m;
}
