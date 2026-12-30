import * as THREE from 'three';
import { patch } from '../world/materials.js';
// Pre-fractured pieces. A panel (one square metre, one thick) is cut into four shards once at load, in five patterns, so breaking
// a wall or a floor later is only picking ready shapes. All shapes sit in one small texture and every chunk is one instance.
const rnd = (a) => { const v = Math.sin(a * 127.1 + 74.7) * 43758.5453; return v - Math.floor(v); };
export const CUTS = 5, PER = 4, BLOCK = CUTS * PER; // BLOCK is a plain box, for beams and small bits
const MAXV = 96;

function cell(sites, i) { // Voronoi cell of site i inside the unit square, by clipping
  let p = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]; const [ax, ay] = sites[i];
  sites.forEach(([bx, by], j) => { if (j === i) return; const nx = bx - ax, ny = by - ay, d = (bx * bx + by * by - ax * ax - ay * ay) / 2, o = []; p.forEach((a, k) => { const b = p[(k + 1) % p.length], u = a[0] * nx + a[1] * ny - d, v = b[0] * nx + b[1] * ny - d; if (u <= 0) o.push(a); if (u < 0 !== v < 0 && u !== 0 && v !== 0) { const t = u / (u - v); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); p = o; }); return p;
}
function build() {
  const pos = new Float32Array(MAXV * (BLOCK + 1) * 4), nor = new Float32Array(MAXV * (BLOCK + 1) * 4), info = []; let max = 0;
  const put = (row, poly) => { // extrude to one thick. The fourth value: 1 front, 2 back, 0 broken edge
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let n = 0; const v = (x, y, z, nx, ny, nz, f) => { const k = (row * MAXV + n++) * 4; pos.set([x - cx, y - cy, z, f], k); nor.set([nx, ny, nz, 0], k); };
    for (let i = 1; i + 1 < poly.length; i++) { const [a, b, c] = [poly[0], poly[i], poly[i + 1]]; for (const q of [a, b, c]) v(q[0], q[1], .5, 0, 0, 1, 1); for (const q of [a, c, b]) v(q[0], q[1], -.5, 0, 0, -1, 2); }
    poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; for (const [q, z] of [[a, -.5], [b, -.5], [b, .5], [a, -.5], [b, .5], [a, .5]]) v(q[0], q[1], z, nx, ny, 0, 0); });
    max = Math.max(max, n); info[row] = { cx, cy, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2 };
  };
  for (let c = 0; c < CUTS; c++) { const s = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y], i) => [x * .25 + (rnd(c * 31 + i * 7) - .5) * .34, y * .25 + (rnd(c * 17 + i * 5 + 3) - .5) * .34]); for (let i = 0; i < PER; i++) put(c * PER + i, cell(s, i)); }
  put(BLOCK, [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]); if (max > MAXV) throw new Error('shard too detailed');
  const tex = (d) => { const t = new THREE.DataTexture(d, MAXV, BLOCK + 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }; return { info, max, uPos: { value: tex(pos) }, uNor: { value: tex(nor) } };
}
const LIB = build();
export const SHAPES = LIB.info;
// what a chunk is made of
export const KIND = { wall: 0, glass: 1, slab: 2, roof: 3, beam: 4, bit: 5 };

const HEAD = 'attribute vec4 iA, iB, iC, iD; uniform sampler2D uPos, uNor; varying vec3 vL; flat varying vec4 vI; flat varying vec3 vK; vec3 turn(vec3 v){ return v+2.*cross(iB.xyz,cross(iB.xyz,v)+iB.w*v); }';
const MOVE = 'vec4 sp=texelFetch(uPos,ivec2(gl_VertexID,int(iA.w+.5)),0); transformed=iA.xyz+turn(sp.xyz*iC.xyz);';
const uniforms = { uPos: LIB.uPos, uNor: LIB.uNor };
const mat = patch(new THREE.MeshLambertMaterial({}), {
  key: 'shard', uniforms, vPars: HEAD, noCast: true, vNormal: 'objectNormal=turn(normalize(texelFetch(uNor,ivec2(gl_VertexID,int(iA.w+.5)),0).xyz/max(iC.xyz,.001)));', vBody: `${MOVE} vL=vec3(sp.xy*iC.xy,sp.w); vI=iD; vK=vec3(iC.xy,iC.w);`,
  fPars: 'varying vec3 vL; flat varying vec4 vI; flat varying vec3 vK;',
  fColor: `
  int k=int(vI.w+.5); vec3 c=vI.rgb, core=vec3(.36,.32,.28); float sd=vK.z, n=vn(vL.xy*2.3+sd*50.);
  if(k<2){ // a piece of the outer wall still shows its windows, the inside is plaster and the edge is broken brick
    if(vL.z>.5&&vL.z<1.5){ vec2 q=vL.xy+fract(vec2(sd*7.,sd*13.))*3.; vec2 f=abs(fract(q/vec2(3.3,3.4))-.5); float w=k==1?step(f.x,.46)*step(f.y,.42):step(f.x,.20)*step(f.y,.24), fr=k==1?0.:step(f.x,.235)*step(f.y,.28)-w; c=mix(c,vec3(.80,.75,.66),fr); c=mix(c,mix(vec3(.05,.08,.11),uSkyB*.6,.3+.3*n),w*(k==1?.85:step(.25,n))); c*=.86+.2*n; }
    else if(vL.z>1.5) c=vec3(.62,.55,.45)*(.8+.3*n); else c=mix(core,vI.rgb*.6,.4)*(.75+.5*n); }
  else if(k==2) c=vec3(.36,.33,.29)*(.75+.45*n)*(vL.z>.5?1.:.72);
  else if(k==4) c=vI.rgb*(.8+.3*n);
  else c*=.8+.4*n;
  diffuseColor.rgb=c;`,
});
const depth = new THREE.MeshDepthMaterial(); depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + MOVE); }; depth.customProgramCacheKey = () => 'sharddepth';

// one draw call for all chunks: place and shape, turn, size and seed, colour and kind
export function shardMesh(cap) {
  const g = new THREE.InstancedBufferGeometry(), b = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LIB.max * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(LIB.max * 3), 3));
  ['iA', 'iB', 'iC', 'iD'].forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.customDepthMaterial = depth; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.data = b; return m;
}
