import * as THREE from 'three';
import { overMat } from './fx.js';
// Black lines on the asphalt and ruts in dirt and snow: one ribbon per wheel in a ring of quads, painted onto the ground through the effects layer.
const MAX = 2400, STEP = .55, HALF = .125, V3 = THREE.Vector3;

export class Tracks {
  constructor(engine) {
    this.e = engine; this.i = 0; this.n = 0; this.t = 0; this.base = new V3(); const g = this.g = new THREE.BufferGeometry(), ix = new Uint16Array(MAX * 6); for (let i = 0; i < MAX; i++) { const a = i * 4; ix.set([a, a + 1, a + 3, a, a + 3, a + 2], i * 6); }
    g.setIndex(new THREE.BufferAttribute(ix, 1)); this.p = new THREE.BufferAttribute(new Float32Array(MAX * 12), 3).setUsage(THREE.DynamicDrawUsage); this.q = new THREE.BufferAttribute(new Float32Array(MAX * 16), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p); g.setAttribute('aT', this.q); g.setDrawRange(0, 0); // aT: side, strength, when, rubber or not
    this.m = overMat({ uO: { value: new V3() }, uNow: { value: 0 } }, engine.post.fxU, 'attribute vec4 aT; uniform vec3 uO; uniform float uNow; varying vec3 vT; void main(){ vec3 w=position+uO; vec4 q=viewMatrix*vec4(w,1.); vZ=-q.z; vT=vec3(aT.x,aT.y*(1.-smoothstep(36.,50.,uNow-aT.z))*(1.-haze(w-cameraPosition).a),aT.w); gl_Position=projectionMatrix*q; }',
      'varying vec3 vT; void main(){ float g=gap(); if(g<-.10-vZ*.012||g>.35+vZ*.035) discard; float a=vT.y*smoothstep(1.,.72,abs(vT.x)); if(vT.z>.5) a*=.72+.28*smoothstep(.25,.45,abs(fract(vT.x*2.)-.5)); gl_FragColor=vec4(vec3(.010,.009,.010)*a*vT.z,a); }');
    const m = this.mesh = new THREE.Mesh(g, this.m); m.frustumCulled = false; m.renderOrder = 0; engine.over.add(m); this.w = [0, 1, 2, 3].map(() => ({ on: false, x: 0, y: 0, z: 0, l: [0, 0, 0], r: [0, 0, 0], a: 0 }));
  }
  clear() { this.i = this.n = 0; this.on = false; for (const w of this.w) { w.on = false; w.wait = undefined; } }
  lift() { for (const w of this.w) w.on = false; } // the wheels have left the ground
  // wheel k is at x y z on ground with normal N, a: how strong the mark is, rubber: black line or a rut
  mark(k, x, y, z, N, a, rubber) {
    const w = this.w[k], b = this.base; if (a < .02) { w.on = false; return; } if (!this.on || Math.hypot(x - b.x, z - b.z) > 3000) { this.clear(); b.set(x, y, z); this.on = true; }
    const X = x - b.x, Y = y - b.y, Z = z - b.z; if (!w.on || (X - w.x) ** 2 + (Z - w.z) ** 2 > 36) { w.on = false; if (w.wait === undefined || (X - w.wait[0]) ** 2 + (Z - w.wait[1]) ** 2 > .04) { if (w.wait) { const [dx, dz] = [X - w.wait[0], Z - w.wait[1]], l = Math.hypot(dx, dz); if (l < 3) { this.edge(w.l, X, Y, Z, dx / l, dz / l, N, -1); this.edge(w.r, X, Y, Z, dx / l, dz / l, N, 1); w.on = true; w.x = X; w.y = Y; w.z = Z; w.a = 0; w.q = -1; w.wait = undefined; return; } } w.wait = [X, Z]; } return; }
    const dx = X - w.x, dz = Z - w.z, l = Math.hypot(dx, dz); if (l < .05) return; if (w.q < 0) { w.q = this.i; this.i = (this.i + 1) % MAX; this.n = Math.min(MAX, this.n + 1); }
    this.edge(A, X, Y, Z, dx / l, dz / l, N, -1); this.edge(B, X, Y, Z, dx / l, dz / l, N, 1); const P = this.p.array, Q = this.q.array, i = w.q * 12, j = w.q * 16, r = rubber ? 1 : 0; P.set(w.l, i); P.set(w.r, i + 3); P.set(A, i + 6); P.set(B, i + 9); Q[j] = -1; Q[j + 1] = w.a; Q[j + 4] = 1; Q[j + 5] = w.a; Q[j + 8] = -1; Q[j + 9] = a; Q[j + 12] = 1; Q[j + 13] = a; for (let v = 0; v < 4; v++) { Q[j + v * 4 + 2] = this.t; Q[j + v * 4 + 3] = r; }
    this.p.addUpdateRange(i, 12); this.q.addUpdateRange(j, 16); this.p.needsUpdate = this.q.needsUpdate = true; if (l > STEP) { w.x = X; w.y = Y; w.z = Z; w.l = A.slice(); w.r = B.slice(); w.a = a; w.q = -1; }
  }
  edge(o, x, y, z, dx, dz, N, s) { const u = -dz * HALF * s, v = dx * HALF * s; o[0] = x + u; o[1] = y + .03 - (N.x * u + N.z * v) / Math.max(.3, N.y); o[2] = z + v; }
  update(dt) { this.t += dt; const u = this.m.uniforms; u.uNow.value = this.t; u.uO.value.copy(this.base).sub(this.e.world.origin); this.g.setDrawRange(0, this.n * 6); this.mesh.visible = this.n > 0; }
}
const A = [0, 0, 0], B = [0, 0, 0];
