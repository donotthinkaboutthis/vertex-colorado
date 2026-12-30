import * as THREE from 'three';
import { patch } from '../world/materials.js';
import { N, NF, PAR, setParents, Body, rot } from './bones.js';
// The people themselves: twenty scanned characters (Microsoft Rocketbox, MIT), their pictures, and the way they are drawn. Every body on screen is one row of bones in a picture that the graphics card reads.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), TEX = 8; // texels after the bones: place, look, four wounds, and two spare
const SKIN_V = `attribute vec4 aJ,aWt; attribute float aRow,aPart; uniform highp sampler2D uBn; uniform int uNb;
vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 skP,skN; void skin(){ int r=int(aRow+.5); skP=vec3(0.); skN=vec3(0.); for(int i=0;i<4;i++){ float w=aWt[i]; if(w<=0.) continue; int j=int(aJ[i]+.5)*2; vec4 D=texelFetch(uBn,ivec2(j,r),0); skP+=w*(qr(D,position)+texelFetch(uBn,ivec2(j+1,r),0).xyz); skN+=w*qr(D,normal); }
  vec4 at=texelFetch(uBn,ivec2(uNb,r),0); skP=skP*at.w+at.xyz; }`;
const folkMat = (u) => { const m = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
  key: 'folk', noCast: true, uniforms: u, vPars: `${SKIN_V} attribute vec2 aUv; varying vec2 vT; varying vec3 vB0; flat varying float vPart; flat varying vec4 vI,vS; flat varying vec4 vWd[4];`, vNormal: 'skin(); objectNormal=normalize(skN);', vBody: 'transformed=skP; vT=aUv; vB0=position; vPart=aPart; { int r=int(aRow+.5); vI=texelFetch(uBn,ivec2(uNb+1,r),0); vS=texelFetch(uBn,ivec2(uNb+6,r),0); for(int i=0;i<4;i++) vWd[i]=texelFetch(uBn,ivec2(uNb+2+i,r),0); }',
  fPars: `varying vec2 vT; varying vec3 vB0; flat varying float vPart; flat varying vec4 vI,vS; flat varying vec4 vWd[4]; uniform highp sampler2DArray uCol,uNrm; vec3 nT; float nK;`,
  fColor: `vec4 tx=texture(uCol,vec3(vT,vI.w)); if(vPart>1.5&&tx.a<.38) discard; if(vS.x>0.&&h21(gl_FragCoord.xy)<vS.x) discard; vec3 bc=tx.rgb; nT=texture(uNrm,vec3(vT,vI.w)).xyz; nK=smoothstep(45.,18.,length(vViewPosition));
  float mx=max(bc.r,max(bc.g,bc.b)), mn=min(bc.r,min(bc.g,bc.b)), sk=vPart>1.5?0.:smoothstep(.16,.30,(bc.r-bc.b)/max(mx,.02))*step(bc.b,bc.g*1.05)*step(bc.g,bc.r)*smoothstep(.03,.09,mx); if(vPart>.5&&vPart<1.5) sk=max(sk,.0);
  if(vS.y>.5){ float bl=smoothstep(.02,.10,bc.b-bc.r*1.35); float l=bc.b*1.15; bc=mix(bc,vI.rgb*l*1.9,bl); } else if(vPart<.5) bc=mix(bc*vI.rgb,bc,sk);
  gRough=vPart>1.5?.8:vPart>.5?mix(.72,.50,sk):mix(.88,.52,sk); gSpec=.02+nT.z*.09; gThru=sk*.10; if(vPart>.5&&vPart<1.5&&vT.y>.94&&vT.x<.24){ gRough=.09; gSpec=.05; gThru=0.; }
  for(int i=0;i<4;i++) if(vWd[i].w>0.){ float d=length(vB0-vWd[i].xyz)*(1.+.9*(vn(vB0.xy*31.+vB0.z*23.)-.5)+.5*(vn(vB0.zy*83.)-.5)), k=smoothstep(vWd[i].w,vWd[i].w*.62,d); bc=mix(bc,vec3(.085,.004,.004)*(1.-.5*smoothstep(vWd[i].w*.4,0.,d)),k*.93); gRough=mix(gRough,.22,k); }
  diffuseColor.rgb=bc;`,
  fNormal: `if(nK>0.){ vec2 b=(nT.xy-.5)*2.*nK*1.15; vec3 p=-vViewPosition, d1=dFdx(p), d2=dFdy(p); vec2 u1=dFdx(vT), u2=dFdy(vT); vec3 c1=cross(d2,normal), c2=cross(normal,d1), T=c1*u1.x+c2*u2.x, Bn=c1*u1.y+c2*u2.y; float k=inversesqrt(max(max(dot(T,T),dot(Bn,Bn)),1e-20)); normal=normalize(normal+(T*b.x-Bn*b.y)*k*faceDirection); }`,
}); m.shadowSide = THREE.FrontSide; return m; };
const folkDepth = (u) => { const d = new THREE.MeshDepthMaterial({ side: THREE.FrontSide }); d.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_V).replace('#include <begin_vertex>', 'skin(); vec3 transformed=skP;'); }; d.customProgramCacheKey = () => 'folkdepth'; return d; };

// One picture of bones, and the materials that read it
export class Stage {
  constructor(rows, bones, col, nrm) { this.rows = rows; this.nb = bones; this.w = bones * 2 + TEX; this.data = new Float32Array(this.w * rows * 4); const t = this.tex = new THREE.DataTexture(this.data, this.w, rows, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.free = []; for (let i = rows; i--;) this.free.push(i); const u = { uBn: { value: t }, uNb: { value: bones * 2 }, uCol: { value: col }, uNrm: { value: nrm } }; this.mat = folkMat(u); this.dep = folkDepth(u); }
  take() { const r = this.free.pop(); if (r === undefined) return -1; const o = (r * this.w + this.nb * 2) * 4; this.data.fill(0, o, o + TEX * 4); return r; }
  give(r) { if (r >= 0) this.free.push(r); }
  put(r, body, x, y, z, s) { const o = r * this.w * 4, e = o + this.nb * 8, d = this.data; if (body) body.write(d, o, this.nb); d[e] = x; d[e + 1] = y; d[e + 2] = z; d[e + 3] = s; }
  look(r, c, layer, suit = 0) { const e = (r * this.w + this.nb * 2 + 1) * 4, d = this.data; d[e] = c[0]; d[e + 1] = c[1]; d[e + 2] = c[2]; d[e + 3] = layer; d[e + 21] = suit; }
  fade(r, k) { this.data[(r * this.w + this.nb * 2 + 6) * 4] = k; }
  wound(r, i, x, y, z, s) { const e = (r * this.w + this.nb * 2 + 2 + (i & 3)) * 4, d = this.data; d[e] = x; d[e + 1] = y; d[e + 2] = z; d[e + 3] = s; }
}

export const CAST = { ready: false, who: [], clips: {} };
export async function loadCast(renderer, base = './people/') {
  const res = await fetch(base + 'people.bin'), buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), hl = new Uint32Array(buf, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), at = 4 + hl, F = ([o, n]) => new Float32Array(buf, at + o, n), I16 = ([o, n]) => new Int16Array(buf, at + o, n), U16 = ([o, n]) => new Uint16Array(buf, at + o, n); setParents(H.par);
  const fq = F(H.fingers); for (const c of H.cast) {
    const rq = F(c.rq), rp = F(c.rp), off = new Float32Array(NF * 3), q = new Float32Array(4); for (let b = 1; b < NF; b++) { const p = H.par[b]; q[0] = -rq[p * 4]; q[1] = -rq[p * 4 + 1]; q[2] = -rq[p * 4 + 2]; q[3] = rq[p * 4 + 3]; rot(off, b * 3, q, 0, rp[b * 3] - rp[p * 3], rp[b * 3 + 1] - rp[p * 3 + 1], rp[b * 3 + 2] - rp[p * 3 + 2]); }
    const n = c.n, V = new DataView(buf, at + c.v[0], n * 24), P = new Float32Array(n * 3), S = new Uint8Array(n), Nn = new Int8Array(n * 4), T = new Uint16Array(n * 2), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const o = i * 24; for (let m = 0; m < 3; m++) { P[i * 3 + m] = V.getInt16(o + m * 2, true) / 16000; Nn[i * 4 + m] = V.getInt8(o + 8 + m); } S[i] = V.getInt16(o + 6, true); T[i * 2] = V.getUint16(o + 12, true); T[i * 2 + 1] = V.getUint16(o + 14, true); for (let m = 0; m < 4; m++) { J[i * 4 + m] = V.getUint8(o + 16 + m); W[i * 4 + m] = V.getUint8(o + 20 + m); } }
    CAST.who.push({ name: c.name, f: c.f, i: CAST.who.length, rq, rp, off, fq, tall: rp[1], P, S, Nn, T, J, W, n, lod: c.lod.map(U16) });
  }
  const tall = [1, 1]; for (const [k, v] of Object.entries(H.clips)) { const c = CAST.clips[k] = { name: k, n: v.n, fps: v.fps, v: v.v, dur: v.n / v.fps, q: I16(v.q), p: I16(v.p), f: k[0] === 'f', once: k === 'crouchin' || k === 'crouchout' }; if (k === 'idle' || k === 'fidle') tall[+c.f] = c.p[1] / 8192; } for (const c of Object.values(CAST.clips)) c.tall = tall[+c.f];
  const arr = (s, d, srgb) => { const t = new THREE.DataArrayTexture(null, s, s, d); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.generateMipmaps = true; t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t); return t; }, z = new THREE.Vector3();
  const fill = async (t, list) => { t.generateMipmaps = false; let k = list.length; await Promise.all(list.map(async (f, i) => { const b = await createImageBitmap(await (await fetch(base + f + '.webp')).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), s = new THREE.Texture(b); s.colorSpace = t.colorSpace; s.flipY = false; s.generateMipmaps = false; s.minFilter = THREE.LinearFilter; if (--k === 0) t.generateMipmaps = true; renderer.copyTextureToTexture(s, t, null, z.set(0, 0, i)); b.close(); s.dispose(); })); };
  const n = CAST.who.length - 1, list = Array.from({ length: n }, (_, i) => i + 1); CAST.col = arr(1024, n, true); CAST.nrm = arr(512, n, false); CAST.col0 = arr(2048, 1, true); CAST.nrm0 = arr(1024, 1, false);
  await Promise.all([fill(CAST.col0, ['0']), fill(CAST.nrm0, ['0n']), fill(CAST.col, list), fill(CAST.nrm, list.map((i) => i + 'n'))]); CAST.ready = true; return CAST;
}
// the drawn shape of one of them. pick: only the triangles for which this says yes (by bone)
export function shapeOf(who, lod = 0, rows = 1, pick = null) {
  const g = new THREE.InstancedBufferGeometry(), at = who.at ||= { position: new THREE.BufferAttribute(who.P, 3), normal: new THREE.BufferAttribute(who.Nn, 4, true), aUv: new THREE.BufferAttribute(who.T, 2, true), aPart: new THREE.BufferAttribute(who.S, 1), aJ: new THREE.BufferAttribute(who.J, 4), aWt: new THREE.BufferAttribute(who.W, 4, true) }; for (const k in at) g.setAttribute(k, at[k]);
  let ix = who.lod[lod]; if (pick) { const o = [], ok = (v) => { let b = 0, w = -1; for (let i = 0; i < 4; i++) if (who.W[v * 4 + i] > w) { w = who.W[v * 4 + i]; b = who.J[v * 4 + i]; } return pick(b, v); }; for (let i = 0; i < ix.length; i += 3) if (ok(ix[i]) && ok(ix[i + 1]) && ok(ix[i + 2])) o.push(ix[i], ix[i + 1], ix[i + 2]); ix = new Uint16Array(o); }
  g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setAttribute('aRow', new THREE.InstancedBufferAttribute(new Float32Array(rows), 1).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; return g;
}
export function meshOf(stage, who, lod, rows, pick) { const m = new THREE.Mesh(shapeOf(who, lod, rows, pick), stage.mat); m.customDepthMaterial = stage.dep; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m; }

// ---- everyone in the street: up to 240 bodies, three levels of detail each ----
export class Crowd {
  constructor(scene) { this.scene = scene; this.s = new Stage(240, N, CAST.col, CAST.nrm); this.m = new Map(); this.used = new Set(); }
  begin() { for (const m of this.used) m.geometry.instanceCount = 0; this.used.clear(); }
  show(who, lod, row) { const k = who.i * 4 + lod; let m = this.m.get(k); if (!m) { m = meshOf(this.s, who, lod, 60); this.m.set(k, m); this.scene.add(m); } const g = m.geometry; if (g.instanceCount >= 60) return; g.attributes.aRow.array[g.instanceCount++] = row; this.used.add(m); }
  end() { for (const m of this.m.values()) { m.visible = m.geometry.instanceCount > 0; if (m.visible) m.geometry.attributes.aRow.needsUpdate = true; } this.s.tex.needsUpdate = true; }
}

// ---- where a shot lands on a body ----
const CAP = [[5, -1, .125, 'head'], [4, 5, .07, 'head'], [1, 3, .165, 'body'], [3, 4, .15, 'body'], [0, 1, .16, 'hips'], [7, 8, .062, 'armL'], [8, 9, .052, 'armL'], [11, 12, .062, 'armR'], [12, 13, .052, 'armR'], [14, 15, .09, 'legL'], [15, 16, .068, 'legL'], [18, 19, .09, 'legR'], [19, 20, .068, 'legR'], [16, 17, .06, 'legL'], [20, 21, .06, 'legR']];
// o: start seen from the feet of the body, d: direction. Returns { t, part, bone } or null
export function rayBody(body, s, ox, oy, oz, dx, dy, dz, max) {
  const X = body.X; let best = null; for (const [a, b, r0, part] of CAP) {
    const i = a * 3, r = r0 * s; let ax = X[i] * s, ay = X[i + 1] * s, az = X[i + 2] * s, bx, by, bz; if (b < 0) { const n = 12; bx = ax + (ax - X[n] * s) * .9; by = ay + (ay - X[n + 1] * s) * .9; bz = az + (az - X[n + 2] * s) * .9; } else { bx = X[b * 3] * s; by = X[b * 3 + 1] * s; bz = X[b * 3 + 2] * s; }
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = ox - ax, wy = oy - ay, wz = oz - az, uu = ux * ux + uy * uy + uz * uz || 1e-6, ud = ux * dx + uy * dy + uz * dz, uw = ux * wx + uy * wy + uz * wz, dw = dx * wx + dy * wy + dz * wz, den = uu - ud * ud; let k = den > 1e-6 ? clamp((uw - ud * dw) / den, 0, 1) : 0; const t = k * ud - dw; if (t < 0 || t > max) continue; const x = wx + dx * t - ux * k, y = wy + dy * t - uy * k, z = wz + dz * t - uz * k, d2 = x * x + y * y + z * z; if (d2 > r * r) continue; const T = t - Math.sqrt(r * r - d2); if (!best || T < best.t) best = { t: T, part, bone: a };
  } return best;
}
// the same spot on the body as it was drawn, for a stain that stays with it
export function onSkin(body, bone, x, y, z, s) { const q = body.D, j = bone * 4, X = body.X, k = bone * 3, rp = body.who.rp, o = [0, 0, 0]; rot(o, 0, [-q[j], -q[j + 1], -q[j + 2], q[j + 3]], 0, x / s - X[k], y / s - X[k + 1], z / s - X[k + 2]); return [o[0] + rp[k], o[1] + rp[k + 1], o[2] + rp[k + 2]]; }
export { Body, N, NF, PAR };
