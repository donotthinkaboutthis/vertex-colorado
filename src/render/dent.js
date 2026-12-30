import * as THREE from 'three';
// Bent metal. A vehicle keeps up to four dents: x y z in its own space and how deep. The shader pushes the body in there, scrapes the paint, cracks the glass and puts out the lamps.
export const DENTS = 4;
const BEND = `vec3 dentOff(vec3 p,vec4 d,inout vec3 n,inout float dm){ if(d.w<=.001) return vec3(0.); vec3 q=p-d.xyz; float R=.30+d.w*1.5, r=length(q*vec3(1.,.8,1.)); if(r>=R) return vec3(0.); float k=1.-r/R; k=k*k*(3.-2.*k); vec2 s=vec2(d.x*2.4,d.z); s=s*abs(s)*abs(s)/dot(s,s); s=normalize(s+1e-4); vec3 into=vec3(-s.x,-.22,-s.y); vec3 g=vec3(sin(p.y*19.+p.z*13.),sin(p.x*17.+p.z*21.),sin(p.x*15.-p.y*23.)); float w=.62+.38*sin(p.x*9.+p.y*14.)*sin(p.z*8.-p.y*5.); dm=max(dm,k*min(1.,d.w*4.)); n=normalize(n+g*k*min(.75,d.w*3.)); return into*d.w*k*w+g*k*d.w*.10; }`;
export const DENT_V = (list) => `{ dOff=vec3(0.); float dm=0.; vec3 dn=objectNormal; ${list.map((d) => `dOff+=dentOff(position,${d},dn,dm);`).join(' ')} objectNormal=dn; vDm=dm; vLP=position; }`;
export const DENT_VP = `varying float vDm; varying vec3 vLP; vec3 dOff; ${BEND}`;
// glass carries the mark .3 in its glow. g: that mark, c: the colour, returns 0 where a lamp is broken
export const DENT_F = `varying float vDm; varying vec3 vLP; float dLit=1.;
  vec2 dh(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
  void broken(inout vec3 c,float g){ if(vDm<.02) return; vec2 q=vec2(vLP.x+vLP.z*.93,vLP.y*1.1+vLP.z*.25-vLP.x*.2); if(g>.2&&g<.45){ vec2 u=q*mix(5.,13.,vDm), i=floor(u), f=u-i; float a=9., b=9.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 o=vec2(x,y), r=o+dh(i+o)-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else if(d<b) b=d; } float e=sqrt(b)-sqrt(a), hole=step(.52+.4*dh(floor(u*.6)).x,vDm); c=mix(mix(c,vec3(.80,.90,.94),smoothstep(.10,.02,e)*smoothstep(.02,.12,vDm)*.9),vec3(.012,.014,.018),hole); }
    else if(g>.5){ if(vDm>.10){ dLit=0.; c=mix(c*.35,vec3(.05),step(.5,dh(floor(q*22.)).x)); } }
    else { float s=dh(floor(vec2(q.x*16.+q.y*3.,q.y*95.))).x; c=mix(c,vec3(.13,.13,.14),step(1.-vDm*.42,s)*step(.10,vDm)); c*=1.-.45*vDm; } }`;
export function wear(s, list, decl) { // hooks the dents into a finished shader. list: where the four dents come from
  s.vertexShader = s.vertexShader.replace('void main() {', `${decl} ${DENT_VP}\nvoid main() {`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + DENT_V(list)).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed+=dOff;');
}
export const AD = [0, 1, 2, 3].map((i) => 'aD' + i);
export function dentAttr(g, n) { const b = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 16), 16); b.setUsage(THREE.DynamicDrawUsage); AD.forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(b, 4, i * 4))); g.userData.dents = b; return b; }
export function setDents(g, i, D) { const a = g.userData.dents.array, o = i * 16; if (D) a.set(D, o); else for (let k = 3; k < 16; k += 4) a[o + k] = 0; }
export function addDent(D, x, y, z, w) { // the nearest dent grows, otherwise the smallest one makes room
  D ||= new Float32Array(16); let b = 0, bd = .5, s = 0; b = -1; for (let i = 0; i < 4; i++) { const o = i * 4; if (D[o + 3] > 0) { const d = Math.hypot(D[o] - x, D[o + 1] - y, D[o + 2] - z); if (d < bd) { bd = d; b = i; } } if (D[o + 3] < D[s * 4 + 3]) s = i; }
  if (b >= 0) { const o = b * 4; D[o + 3] = Math.min(.55, Math.hypot(D[o + 3], w)); return D; } if (w < D[s * 4 + 3]) return D; const o = s * 4; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = Math.min(.55, w); return D;
}
export const worth = (D) => (D ? D[3] + D[7] + D[11] + D[15] : 0);
// a point in the world, seen from a vehicle at X Y Z that looks along yaw
export function local(x, y, z, X, Y, Z, yaw) { const dx = x - X, dz = z - Z, c = Math.cos(yaw), s = Math.sin(yaw); return [dx * c - dz * s, y - Y, dx * s + dz * c]; }
