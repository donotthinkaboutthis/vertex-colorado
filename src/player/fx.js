import * as THREE from 'three';
import { U } from '../world/materials.js';
import { FXV, FXF } from '../render/post.js';
import { Tracks } from './tracks.js';
// One pool of small billboards for dust, smoke, fire, sparks and tracers, plus the exhaust flames.
// Living ones are packed at the front of the arrays and drawn back to front.
const MAX = 3600, W = 16, BINS = 512;
export const K = { soft: 0, glow: 1, puff: 2, fire: 3, streak: 4 };
const SMOKE = [.84, .83, .85], WHITE = [.93, .95, 1], EARTH = [.56, .45, .31];
const V3 = THREE.Vector3, R = Math.random, F64 = (n = 1) => new Float64Array(MAX * n), F32 = (n = 1) => new Float32Array(MAX * n);

const NOISE = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;
// See-through materials that live in the effects layer: colour is premultiplied, zero cover means it only adds light
export const overMat = (u, shared, vs, fs) => new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: Object.assign({}, shared, u), vertexShader: FXV + vs, fragmentShader: FXF + fs });
export class FX {
  constructor(engine) {
    this.e = engine; this.n = 0; this.p = F64(3); this.v = F32(3); this.t = F32(); this.l = F32(); this.s = F32(2); this.c = F32(4); this.o = F32(4); // o: gravity, drag, how cool a flame starts, stretch
    this.k = new Uint8Array(MAX); this.r = F32(); this.key = new Uint16Array(MAX); this.ord = new Uint16Array(MAX); this.bin = new Uint32Array(BINS + 1);
    const buf = this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * W), W); buf.setUsage(THREE.DynamicDrawUsage); const g = this.g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); 'ABCD'.split('').forEach((c, i) => g.setAttribute('i' + c, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.instanceCount = 0;
    this.m = overMat({ uL: { value: new THREE.Color() }, uK: { value: new THREE.Color() }, uD: { value: new V3() } }, engine.post.fxU,
      `attribute vec4 iA,iB,iC,iD; varying vec4 vC; varying vec2 vQ; flat varying vec4 vK, vF;
      void main(){ vec3 c=(viewMatrix*vec4(iA.xyz,1.)).xyz, o; float s=iA.w*.5; vec2 q=position.xy; vQ=q; vC=iB; if(iC.w<3.5&&iC.w>1.5){ float w=smoothstep(2.4,5.2,-c.z); vC.a*=w; if(w<=0.) s=0.; } vK=vec4(iC.w,iD.x,iD.y,s); vF=haze(iA.xyz-cameraPosition);
        if(iC.w>3.5){ vec3 d=(viewMatrix*vec4(iC.xyz,0.)).xyz; float L=length(d); d=L>.001?d/L:vec3(0.,1.,0.); vec3 sd=cross(d,normalize(c)); float sl=length(sd); sd=sl>.001?sd/sl:vec3(1.,0.,0.); float w=max(s,-c.z*.0011); o=d*q.y*iD.w*.5+sd*q.x*w; }
        else { o=vec3(q*s,0.); if(iC.w>1.5){ o.xy*=1.12; vQ*=1.12; } }
        vec3 p=c+o; vZ=-p.z; gl_Position=projectionMatrix*vec4(p,1.); }`,
      `varying vec4 vC; varying vec2 vQ; flat varying vec4 vK, vF; uniform vec3 uL,uK,uD; ${NOISE}
      void main(){ float r=length(vQ), k=vK.x, f=vK.z, g=gap(); if(g<0.) discard;
        if(k>3.5){ float a=smoothstep(1.,.15,abs(vQ.x))*smoothstep(-1.,.75,vQ.y)*smoothstep(1.,.85,vQ.y)*vC.a; gl_FragColor=vec4(vC.rgb*a*(1.-vF.a),0.); return; }
        float soft=min(1.,g/(vK.w*.45+.05)); if(k<.5){ float a=smoothstep(1.,.25,r)*vC.a*soft; if(a<.004) discard; gl_FragColor=vec4(mix(vC.rgb*(uL+uK*.35),vF.rgb,vF.a)*a,a); return; }
        if(k<1.5){ float a=smoothstep(1.,.0,r); gl_FragColor=vec4(vC.rgb*a*a*vC.a*soft*(1.-vF.a),0.); return; }
        // a lumpy ball of smoke, lit from the sun side in two or three flat tones
        vec2 q=vQ*1.9+vK.y*vec2(41.,73.)+vec2(0.,-f*.55); float n=1.-abs(vn(q)*2.-1.), n2=1.-abs(vn(q*2.3+7.)*2.-1.), h=n*.65+n2*.35; float e=r+(.5-h)*.42; float th=1.-.98*smoothstep(.45,1.,f); float a=smoothstep(th,th-.13,e); if(a<.01) discard;
        float nx=1.-abs(vn(q+vec2(.16,0.))*2.-1.), ny=1.-abs(vn(q+vec2(0.,.16))*2.-1.); vec3 N=normalize(vec3(vQ*.95-vec2(nx-n,ny-n)*1.5,sqrt(max(.04,1.-min(r*r,1.)))));
        float d=dot(N,uD)*.5+.5, t=smoothstep(.40,.50,d)*.55+smoothstep(.66,.74,d)*.45; vec3 c=vC.rgb*(uK*(.62+.38*N.y)+uL*t); a*=vC.a*soft;
        if(k>2.5){ float T=1.18-fract(k)*2.-f*1.75-r*.38+(h-.5)*1.05; vec3 hot=mix(vec3(1.5,.24,.04),mix(vec3(3.,1.05,.18),vec3(3.6,2.7,1.25),smoothstep(.62,.72,T)),smoothstep(.34,.42,T)); c=mix(c,hot,smoothstep(.12,.20,T)); a=max(a,smoothstep(1.,.8,e)*smoothstep(.12,.3,T)*vC.a*soft); }
        gl_FragColor=vec4(mix(c,vF.rgb,vF.a)*a,a); }`);
    this.pts = new THREE.Mesh(g, this.m); this.pts.frustumCulled = false; this.pts.renderOrder = 20; engine.over.add(this.pts);
    const flame = () => { const G = new THREE.ConeGeometry(1, 1, 14, 6, true); G.translate(0, -.5, 0); G.rotateX(-Math.PI / 2); const m = new THREE.Mesh(G, overMat({ uK: { value: 0 } }, engine.post.fxU, 'varying float vL; uniform float uTime; void main(){ vL=position.z; vec3 p=position; p.xy*=1.+.12*sin(uTime*60.+p.z*9.); vec4 q=modelViewMatrix*vec4(p,1.); vZ=-q.z; gl_Position=projectionMatrix*q; }', 'varying float vL; uniform float uK,uTime; void main(){ if(gap()<0.) discard; float z=clamp(vL,0.,1.); float r=.55+.45*sin(z*26.-uTime*30.); vec3 c=mix(vec3(.55,.75,1.6),vec3(2.2,.9,.35),smoothstep(0.,.5,z)); gl_FragColor=vec4(c*(1.-z)*(1.-z)*(.6+.4*r)*uK,0.); }')); m.frustumCulled = false; m.renderOrder = 21; engine.over.add(m); return m; };
    this.flames = [flame(), flame(), flame()]; this.fl = 0; this.tracks = new Tracks(engine);
  }
  // o: l life, s0 s1 size, cool 0 to .8 for flames that start orange, c colour, a opacity, g gravity, drag, k kind (or glow), len streak length
  emit(p, v, o) {
    let i = this.n; if (i === MAX) i = (R() * MAX) | 0; else this.n++; const a = i * 3, b = i * 4; this.p[a] = p.x; this.p[a + 1] = p.y; this.p[a + 2] = p.z; this.v[a] = v.x; this.v[a + 1] = v.y; this.v[a + 2] = v.z;
    this.t[i] = -(o.wait || 0); this.l[i] = o.l; this.s[i * 2] = o.s0; this.s[i * 2 + 1] = o.s1; this.c[b] = o.c[0]; this.c[b + 1] = o.c[1]; this.c[b + 2] = o.c[2]; this.c[b + 3] = o.a; this.o[b] = o.g || 0; this.o[b + 1] = o.drag ?? 1.5; this.o[b + 2] = o.cool || 0; this.o[b + 3] = o.len || 0; this.k[i] = o.k ?? (o.glow ? 1 : 0); this.r[i] = R();
  }
  // One glowing round from p to q: a hot core in a wide orange streak, a bright head, and a thin trail that hangs at the muzzle for a moment. w width, len longest streak, sp speed
  tracer(p, q, w, len, sp, c = [5, 1.5, .28]) {
    const d = _t.copy(q).sub(p), L = d.length(); if (L < 4) return; d.divideScalar(L); const n = Math.min(len, L * .5), l = (L - n) / sp, t = Math.min(len * 1.6, L);
    this.emit(_p.copy(p).addScaledVector(d, t * .5), _v.copy(d).multiplyScalar(-.05), { l: .12, s0: w * .42, s1: w * .2, c, a: 1, k: K.streak, len: t, drag: 0 });
    _p.copy(p).addScaledVector(d, n * .5); _v.copy(d).multiplyScalar(sp); this.emit(_p, _v, { l, s0: w * 3, s1: w * 5, c, a: .7, k: K.streak, len: n, drag: 0 }); this.emit(_p, _v, { l, s0: w, s1: w * 1.6, c: [6, 4.6, 2.6], a: 1, k: K.streak, len: n * .8, drag: 0 });
    this.emit(_p.copy(p).addScaledVector(d, n * .9), _v, { l, s0: w * 6, s1: w * 14, c: [6, 2.6, .7], a: 1, k: K.glow, drag: 0 });
  }
  dust(p, n, road) { const snow = p.y > U.uSnow.value, c = snow ? [.9, .93, 1] : road ? [.55, .52, .52] : [.62, .47, .33]; for (let i = 0; i < n; i++) { const a = R() * 6.28, r = 1 + R() * 4; this.emit(_p.set(p.x + Math.cos(a) * .8, p.y + .2, p.z + Math.sin(a) * .8), _v.set(Math.cos(a) * r, .6 + R() * 1.8, Math.sin(a) * r), { l: .8 + R() * .9, s0: .7, s1: 3.4, c, a: .34, g: -.2 }); } }
  tyres(pl, dt) { // smoke where rubber burns, dust on loose ground, and the lines the wheels leave behind
    const D = pl.drive, V = pl.vel, P = pl.pos, N = pl.up, sp = Math.hypot(V.x, V.z), T = this.tracks; if (!pl.grounded) { T.lift(); return; } const paved = pl.paved && pl.under.soft < .2, snow = !pl.paved && P.y > U.uSnow.value, fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw), hot = Math.min(1, Math.max(0, (D.scrub - 2.2) / 8)), lock = pl.pedals.brake > .8 && D.ax < -8 && sp > 6 ? .3 : 0, col = paved ? SMOKE : snow ? WHITE : pl.arms ? pl.arms.wreck.soil(P.x, P.z) : EARTH;
    const thin = D.burn || D.lock ? 1 : .45 + .55 * D.drift; // a hard start smokes less than a slide, so the car stays in sight
    this.hot = hot > (this.hot || 0) ? hot : (this.hot || 0) + (hot - (this.hot || 0)) * Math.min(1, dt * 7);
    for (let k = 0; k < 4; k++) {
      const rear = k > 1, a = rear ? -1.32 : 1.42, b = (k & 1 ? .80 : -.80), x = fx * a - fz * b, z = fz * a + fx * b, y = P.y - (N.x * x + N.z * z) / Math.max(.3, N.y); T.mark(k, P.x + x, y, P.z + z, N, paved ? (rear ? Math.min(.72, this.hot * 1.1) : lock) : sp > .6 ? .26 : 0, paved);
      const rate = paved ? (rear && hot > .06 ? (5 + 21 * hot) * (.4 + .6 * thin) : 0) : sp > 3 || hot > .1 ? (2 + sp * .42 + hot * 22) * (rear ? 1 : .35) : 0; let n = rate * dt + R() | 0; n = Math.min(n, 3);
      while (n--) { const q = R(), kick = paved ? 0 : hot * 4, back = Math.min(6, Math.max(0, D.spin) * .22) + kick; this.emit(_p.set(P.x + x - V.x * dt * q, y + .18, P.z + z - V.z * dt * q), _v.set(V.x * .16 - fx * back + (R() - .5) * 1.6, .5 + R() * (paved ? 1 : 1.6), V.z * .16 - fz * back + (R() - .5) * 1.6), { l: paved ? .40 + hot * .50 + R() * .45 : .6 + R() * .7, s0: .3 + hot * .25, s1: paved ? 1.05 + hot * 1.2 + R() * .6 : 1.5 + sp * .04 + R(), c: col, a: paved ? (.20 + hot * .30) * thin : .42, k: K.puff, drag: 1.6, g: -.25 }); }
    }
  }
  sparks(p, n, sp = 14, dy = .8) { for (let i = 0; i < n; i++) this.emit(_p.set(p.x, p.y + dy, p.z), _v.set((R() - .5) * sp, R() * sp * .6, (R() - .5) * sp), { l: .25 + R() * .4, s0: .10, s1: .04, c: [3, 1.6, .5], a: 1, g: 14, k: 4, len: .9, drag: .6 }); }
  burst(pl, n) { const b = pl.pos; for (let i = 0; i < n; i++) { const a = R() * 6.28, h = .4 + R() * 3.6; this.emit(_p.set(b.x + Math.cos(a) * 1.2, b.y + h, b.z + Math.sin(a) * 1.2), _v.set(pl.vel.x + Math.cos(a) * (3 + R() * 9), pl.vel.y + R() * 7, pl.vel.z + Math.sin(a) * (3 + R() * 9)), { l: .35 + R() * .5, s0: .20, s1: .02, c: i % 3 ? [2.6, 1.5, .6] : [.6, 2, 2.6], a: 1, g: 9, glow: 1, drag: .8 }); } if (pl.grounded) this.dust(b, 14, false); }
  wash(p, gy) { const a = R() * 6.28; this.emit(_p.set(p.x + Math.cos(a) * 2, gy + .3, p.z + Math.sin(a) * 2), _v.set(Math.cos(a) * 15, 1, Math.sin(a) * 15), { l: 1, s0: 1.2, s1: 6, c: [.7, .56, .42], a: .22, drag: 1.8 }); }

  // An explosion of radius r metres. gy is the ground under it, air means nothing below catches the blast.
  boom(p, r, gy, { snow = false, air = false, dust = [.62, .49, .36] } = {}) {
    const q = _p, v = _v, big = Math.min(1, r / 40), cr = Math.cbrt(r), far = Math.min(1, 700 / Math.max(700, this.e.abs.distanceTo(p))), N = (n) => Math.max(2, Math.round(n * (.35 + .65 * far))), dc = snow ? [.93, .95, 1] : dust;
    this.emit(p, v.set(0, 0, 0), { l: .10 + big * .08, s0: r * 2.2, s1: r * 3.4, c: [5, 3.1, 1.3], a: 1, k: 1, drag: 0 }); this.emit(p, v, { l: .34 + big * .3, s0: r * 3.2, s1: r * 1.6, c: [1.5, .5, .12], a: .8, k: 1, drag: 0 });
    for (let i = N(6 + cr * 3.4); i--;) { const a = R() * 6.28, e = (R() * 1.25 - (air ? .62 : .12)), h = Math.sqrt(Math.max(0, 1 - Math.min(1, e * e))), d = r * (.12 + R() * .32); this.emit(q.set(p.x + Math.cos(a) * h * d, p.y + e * d, p.z + Math.sin(a) * h * d), v.set(Math.cos(a) * h * r * 2.3, (e * 2.1 + .35) * r, Math.sin(a) * h * r * 2.3), { l: (.55 + R() * .55) * (1 + big * 1.1), s0: r * (.35 + R() * .2), s1: r * (.75 + R() * .45), c: [.20, .165, .15], a: 1, k: 3, drag: 4.2, g: -r * .28 }); }
    for (let i = N(4 + cr * 2.2); i--;) { const a = R() * 6.28, d = r * R() * .45, g = .20 + R() * .14; this.emit(q.set(p.x + Math.cos(a) * d, p.y + r * (.1 + R() * .4), p.z + Math.sin(a) * d), v.set(Math.cos(a) * r * .6, r * (.5 + R() * .7), Math.sin(a) * r * .6), { wait: .10 + R() * .2, l: (1.5 + R() * 1.5) * (1 + big), s0: r * .4, s1: r * (1 + R() * .6), c: [g, g * .92, g * .88], a: .95, k: 2, drag: 1.7, g: -r * .10 }); }
    if (!air) for (let i = N(9 + cr * 2); i--;) { const a = R() * 6.28, s = r * (2 + R() * 1.4); this.emit(q.set(p.x + Math.cos(a) * r * .25, gy + r * .06, p.z + Math.sin(a) * r * .25), v.set(Math.cos(a) * s, r * (.10 + R() * .25), Math.sin(a) * s), { l: (.8 + R() * .8) * (1 + big), s0: r * .16, s1: r * (.5 + R() * .3), c: dc, a: .8, k: 2, drag: 2.7 }); }
    for (let i = N(10 + cr * 3); i--;) { const a = R() * 6.28, e = air ? R() * 2 - 1 : R(), s = 12 + R() * 14 + r * (1 + R() * 1.4); this.emit(p, v.set(Math.cos(a) * s * (1 - Math.abs(e) * .5), s * e, Math.sin(a) * s * (1 - Math.abs(e) * .5)), { l: .4 + R() * .7 + big * .6, s0: .10 + r * .012, s1: .03, c: [3.4, 1.5, .4], a: 1, k: 4, len: .8 + r * .12, g: 16, drag: .7 }); }
  }
  smoke(p, s, hot) { // what rises from a wreck: tongues of flame at the bottom, smoke above
    const g = .13 + R() * .10; if (hot) for (let i = 0; i < 2; i++) this.emit(p, _v.set((R() - .5) * s * .5 + .3, s * (1.1 + R() * 1.1), (R() - .5) * s * .5 + .2), { l: .55 + R() * .45, s0: s * (.55 + R() * .25), s1: s * .22, c: [.16, .11, .09], a: 1, k: 3, cool: .34 + R() * .2, drag: .3, g: -s * .8 });
    this.emit(hot ? _w.set(p.x, p.y + s * .7, p.z) : p, _v.set((R() - .5) * s * .6 + .9, s * (1 + R() * .6), (R() - .5) * s * .6 + .5), { wait: hot ? .15 : 0, l: 2.2 + R() * 1.6, s0: s * .4, s1: s * (1.5 + R()), c: [g, g * .94, g * .92], a: .85, k: 2, drag: .35, g: -.4 }); }

  update(dt, pl) {
    this.tracks.update(dt);
    const e = this.e, o = e.world.origin, m = this.m.uniforms, { p, v, t, l, s, c, k, r } = this, O = this.o; m.uL.value.copy(U.uSunCol.value).multiplyScalar(.62); m.uK.value.copy(U.uSkyB.value).lerp(U.uSkyA.value, .4).multiplyScalar(.50); m.uD.value.copy(U.uSunDir.value).transformDirection(e.cam.matrixWorldInverse);
    for (let i = 0; i < this.n;) { // retire the dead by moving the last one into their place
      t[i] += dt; if (t[i] >= l[i]) { const j = --this.n; if (i !== j) { for (let q = 0; q < 3; q++) { p[i * 3 + q] = p[j * 3 + q]; v[i * 3 + q] = v[j * 3 + q]; } for (let q = 0; q < 4; q++) { c[i * 4 + q] = c[j * 4 + q]; O[i * 4 + q] = O[j * 4 + q]; } s[i * 2] = s[j * 2]; s[i * 2 + 1] = s[j * 2 + 1]; t[i] = t[j] - dt; l[i] = l[j]; k[i] = k[j]; r[i] = r[j]; } continue; }
      if (t[i] > 0) { const a = i * 3, d = Math.exp(-O[i * 4 + 1] * dt); v[a] *= d; v[a + 1] = (v[a + 1] - O[i * 4] * dt) * d; v[a + 2] *= d; p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt; } i++;
    }
    const n = this.n, D = this.buf.array, key = this.key, ord = this.ord, bin = this.bin, A = e.abs, M = e.cam.matrixWorld.elements, fx = -M[8], fy = -M[9], fz = -M[10]; bin.fill(0);
    for (let i = 0; i < n; i++) { const d = (p[i * 3] - A.x) * fx + (p[i * 3 + 1] - A.y) * fy + (p[i * 3 + 2] - A.z) * fz, b = BINS - 1 - Math.min(BINS - 1, d > 0 ? (Math.log2(1 + d) * 38) | 0 : 0); key[i] = b; bin[b + 1]++; } for (let b = 0; b < BINS; b++) bin[b + 1] += bin[b]; for (let i = 0; i < n; i++) ord[bin[key[i]]++] = i;
    let w = 0; for (let q = 0; q < n; q++) { const i = ord[q], f = t[i] / l[i]; if (f < 0) continue; const a = i * 3, b = i * 4, z = w++ * W, kd = k[i], z0 = s[i * 2], fade = kd > 1 && kd < 4 ? 1 : (1 - f) * Math.min(1, f * 10 + .2); D[z] = p[a] - o.x; D[z + 1] = p[a + 1] - o.y; D[z + 2] = p[a + 2] - o.z; D[z + 3] = z0 + (s[i * 2 + 1] - z0) * Math.sqrt(f); D[z + 4] = c[b]; D[z + 5] = c[b + 1]; D[z + 6] = c[b + 2]; D[z + 7] = c[b + 3] * (kd === 4 ? Math.min(1, (1 - f) * 3) : fade); D[z + 8] = v[a]; D[z + 9] = v[a + 1]; D[z + 10] = v[a + 2]; D[z + 11] = kd + O[b + 2] * .5; D[z + 12] = r[i]; D[z + 13] = f; D[z + 15] = O[b + 3]; }
    this.g.instanceCount = w; this.pts.visible = w > 0; if (w) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, w * W); this.buf.needsUpdate = true; }
    const [a, b, d] = this.flames, mech = pl.form === 'mech', jt = pl.form === 'jet', tf = Math.min(1, Math.max(0, (pl.tf - .6) * 2.5)); this.fl += ((mech ? pl.jetting ? 1 : 0 : jt ? .25 + pl.throttle * .45 + pl.boost * .9 : 0) * tf - this.fl) * Math.min(1, dt * 10); const K = this.fl;
    a.visible = jt && K > .02; b.visible = d.visible = mech && K > .02; if (jt) { pl.f.jet.joints.b.updateWorldMatrix(true, false); a.matrixAutoUpdate = false; a.matrix.copy(pl.f.jet.joints.b.matrixWorld).multiply(_m.makeTranslation(0, .03, 5.45)).multiply(_n.makeScale(.40 * (.8 + K * .3), .40 * (.8 + K * .3), 1.4 + K * 5)); a.material.uniforms.uK.value = K; }
    if (mech) for (const [f, sd] of [[b, -1], [d, 1]]) { pl.f.mech.joints.torso.updateWorldMatrix(true, false); f.matrixAutoUpdate = false; f.matrix.copy(pl.f.mech.joints.torso.matrixWorld).multiply(_m.makeTranslation(sd * .44, .0, .92)).multiply(_n.makeRotationX(Math.PI / 2)).multiply(_o.makeScale(.19, .19, 2.6 * K)); f.material.uniforms.uK.value = K * 1.4; }
    if (mech && pl.jetting && R() < .6) { this.emit(_p.set(pl.pos.x + (R() - .5), pl.pos.y + 1.5, pl.pos.z + (R() - .5)), _v.set((R() - .5) * 3, -9, (R() - .5) * 3), { l: .8, s0: .5, s1: 2.6, c: [.7, .68, .7], a: .16 }); }
    if (jt && pl.speed > 170 && pl.pos.y > 3600) for (const sd of [-1, 1]) { const cy = Math.cos(pl.yaw), sy = Math.sin(pl.yaw); this.emit(_p.set(pl.pos.x + cy * 4.3 * sd + sy * 2, pl.pos.y + 1.7 - Math.sin(pl.roll) * -4.3 * sd, pl.pos.z - sy * 4.3 * sd + cy * 2), _v.set(0, 0, 0), { l: 1.6, s0: .35, s1: 1.7, c: [1, 1, 1], a: .22 }); }
  }
}
const _p = new V3(), _t = new V3(), _v = new V3(), _w = new V3(), _f = new V3(), _m = new THREE.Matrix4(), _n = new THREE.Matrix4(), _o = new THREE.Matrix4();
