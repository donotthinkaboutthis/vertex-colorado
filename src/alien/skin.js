import * as THREE from 'three';
import { patch, U } from '../world/materials.js';
import { overMat } from '../player/fx.js';
import { VEIN, feeler } from './models.js';
// How the invaders are drawn: lit bodies that glow in places, tentacles bent in the shader, and everything that is made of light.
export const GREEN = [.50, 1.9, .20], HOT = [2.8, .5, 1.6]; // what glows on them, and the colour of everything they fire
// per body: how white it flashes after a hit, its own clock, how much it moves (for a base: how healthy it is), the charge of its weapon
const EMIT = `
  float pu=.62+.38*sin(uTime*3.1+vI.y*3.+vP.y*.22), gl=0.; vec3 gc=vec3(${GREEN.join(',')});
  if(vGl>.5&&vGl<1.5) gl=1.; else if(vGl>1.5&&vGl<2.5) gl=pu*.95; else if(vGl>2.5&&vGl<3.5){ float a=atan(vP.z,vP.x)*.95493+3., s=fract((a-uTime*7.)/6.); gl=.22+2.1*smoothstep(.45,1.,s); gc=mix(gc,vec3(1.9,1.1,2.4),.35); }
  else if(vGl>3.5&&vGl<4.5){ gl=.62+vI.w*2.4; } else if(vGl>16.2&&vGl<16.8) gl=1.3;
  if(vein>.5){ gl=(.35+1.1*smoothstep(.55,1.,sin(vP.y*.55-uTime*2.4+vI.y)*.5+.5)); bc=vec3(.02,.05,.02); }
  if(heart>.5) gl*=.25+.75*vI.z+(1.-vI.z)*.6*step(.55,fract(sin(floor(uTime*13.)*7.13)*43.7));
  emi=gc*gl; if(gl>0.){ float f=1.-abs(dot(normalize(vViewPosition),normalize(vNormal))); emi*=.65+.75*(1.-f); }`;
const look = (key, vPars, vBody, extra = {}) => patch(new THREE.MeshLambertMaterial({ vertexColors: true, ...(extra.mat || {}) }), {
  key: 'alien' + key, noCast: true, vNormal: extra.vNormal, vPars: `attribute float aGlow; attribute vec4 aI; varying float vGl; varying vec4 vI; varying vec3 vP; ${vPars}`, vBody: `vGl=aGlow; vI=aI; vP=position; ${vBody}`,
  fPars: 'varying float vGl; varying vec4 vI; varying vec3 vP; vec3 emi;',
  fColor: `vec3 bc=vColor.rgb; gRough=.36; gSpec=.05; gThru=.22; float vein=step(.99,bc.g)*step(bc.r,.01), heart=${extra.heart ? '1.' : '0.'}; ${EMIT} diffuseColor.rgb=mix(bc,vec3(.9),vI.x*.7);`,
  fLight: `{ float f=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.6); reflectedLight.indirectDiffuse+=f*mix(uSkyB,vec3(.62,.34,.95),.55)*${extra.sheen ?? '.42'}*(1.-uNight*.75)+emi+vI.x*vec3(1.1,1.2,.9); }`,
});
const LEGS = `
  if(aGlow>9.5&&aGlow<15.5){ float k=aGlow-10., sd=mod(k,2.)<.5?1.:-1., n=floor(k*.5), ph=aI.y+(mod(n+(sd>0.?0.:1.),2.))*3.14159, w=sin(ph)*.46*aI.z*sd, c=cos(w), s=sin(w); vec2 h=vec2(sd*.40,(n-1.)*.58), q=transformed.xz-h; transformed.xz=h+vec2(q.x*c-q.y*s,q.x*s+q.y*c); transformed.y+=max(0.,cos(ph))*.42*aI.z*smoothstep(.15,1.,abs(q.x)); }
  else { transformed.y+=sin(aI.y*2.)*.06*aI.z; if(aGlow>15.5&&aGlow<16.8){ float k=smoothstep(1.4,2.4,transformed.y+transformed.z*.3); transformed.x+=sin(uTime*3.+aI.y*.5)*.22*k; transformed.z-=aI.w*k*1.1; transformed.y-=aI.w*k*.25; } else if(aGlow>16.9){ float sd=aGlow<17.5?1.:-1., w=(.16+.16*sin(uTime*7.+aI.y)+aI.w*.5)*-sd, c=cos(w), s=sin(w); vec2 h=vec2(sd*.24,-1.42), q=transformed.xz-h; transformed.xz=h+vec2(q.x*c-q.y*s,q.x*s+q.y*c); } }`;
export const bodyMat = look('', '', ''), crawlMat = look('crawl', '', LEGS), hiveMat = look('hive', '', '', { heart: true, sheen: '.34' });

// ---- tentacles ----
const BEND = `attribute vec3 iA,iB,iC; attribute vec4 iR;
void feel(out vec3 P,out vec3 N){ float t=position.y; vec3 d=mix(iB-iA,iC-iB,t), T=normalize(d+vec3(0.,1e-4,0.)); vec3 r=abs(T.y)>.96?vec3(1.,0.,0.):vec3(0.,1.,0.); vec3 S=normalize(cross(T,r)), Q=cross(S,T); float l=length(iC-iA)*.06*iR.w, w=sin(t*8.-uTime*4.2+iR.z)*t*(1.-t*.75)*l, v=cos(t*6.5-uTime*3.3+iR.z*1.7)*t*(1.-t*.75)*l;
  P=mix(mix(iA,iB,t),mix(iB,iC,t),t)+S*w+Q*v; float R=mix(iR.x,iR.y,pow(t,.75))*(1.+.13*sin(t*84.)); N=S*position.x+Q*position.z; P+=N*R; }`;
export const feelMat = patch(new THREE.MeshLambertMaterial(), { key: 'feeler', noCast: true, vPars: `${BEND} varying vec2 vT; varying float vF;`, vNormal: 'vec3 fP,fN; feel(fP,fN); objectNormal=fN;', vBody: 'transformed=fP; vT=vec2(position.y,atan(position.z,position.x)); vF=iR.x;', fPars: 'varying vec2 vT; varying float vF;',
  fColor: `float ring=step(.5,fract(vT.x*13.5)), un=smoothstep(.2,.6,cos(vT.y)); vec3 bc=mix(vec3(.066,.028,.115),vec3(.16,.075,.27),ring*.7); bc=mix(bc,vec3(.34,.12,.24),un*.75); diffuseColor.rgb=bc;`,
  fLight: `{ float f=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.6); reflectedLight.indirectDiffuse+=f*mix(uSkyB,vec3(.62,.34,.95),.55)*.40*(1.-uNight*.75)+vec3(${GREEN.join(',')})*(1.4*smoothstep(.965,.985,vT.x)+.35*step(.86,fract(vT.x*13.5))*step(.92,cos(vT.y))*(.6+.4*sin(uTime*5.-vT.x*16.))); }` });
const feelDepth = new THREE.MeshDepthMaterial(); feelDepth.onBeforeCompile = (s) => { s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; ${BEND}`).replace('#include <begin_vertex>', 'vec3 transformed,fN; feel(transformed,fN);'); }; feelDepth.customProgramCacheKey = () => 'feelerdepth';
export class Feelers { // root, bend and tip of every tentacle, in map coordinates
  constructor(scene, max) { const { p, q, ix } = feeler(), g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3)); g.setIndex(ix); this.a = {}; for (const [k, n] of [['iA', 3], ['iB', 3], ['iC', 3], ['iR', 4]]) { this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.a[k]); } g.instanceCount = 1; this.max = max; const m = this.m = new THREE.Mesh(g, feelMat); m.customDepthMaterial = feelDepth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); this.n = 0; }
  begin(o) { this.o = o; this.n = 0; }
  add(a, b, c, r0, r1, ph, wave) { const i = this.n; if (i >= this.max) return; this.n++; const o = this.o, { iA, iB, iC, iR } = this.a; iA.setXYZ(i, a.x - o.x, a.y - o.y, a.z - o.z); iB.setXYZ(i, b.x - o.x, b.y - o.y, b.z - o.z); iC.setXYZ(i, c.x - o.x, c.y - o.y, c.z - o.z); iR.setXYZW(i, r0, r1, ph, wave); }
  end() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; if (this.n) for (const k in this.a) this.a[k].needsUpdate = true; }
}

// ---- lines and balls of light: heat rays, bolts, orbs and the beams that stand over the bases ----
export class Lights {
  constructor(engine, max) {
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = {}; for (const k of ['iA', 'iB', 'iC']) { this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.a[k]); } g.instanceCount = 0; this.max = max; this.n = 0;
    // iA: start and width, iB: end and how much of the width is solid, iC: colour and the least width as a part of the distance
    const m = this.m = new THREE.Mesh(g, overMat({}, engine.post.fxU, `attribute vec4 iA,iB,iC; varying vec2 vQ; flat varying vec4 vK; flat varying vec3 vC; varying float vHz; void main(){ vec3 a=(viewMatrix*vec4(iA.xyz,1.)).xyz,b=(viewMatrix*vec4(iB.xyz,1.)).xyz; if(b.z>-.7&&a.z<-.7){ b=mix(a,b,(-.7-a.z)/(b.z-a.z)); } else if(a.z>-.7&&b.z<-.7){ a=mix(b,a,(-.7-b.z)/(a.z-b.z)); }
      vec3 d=b-a; float L=length(d); d=L>.01?d/L:vec3(0.,1.,0.); vec3 c=position.y<0.?a:b, s=cross(d,normalize(c)); float l=length(s); s=l>.001?s/l:vec3(1.,0.,0.); vec3 e=L>.01?d:normalize(cross(normalize(c),s)); float w=max(iA.w,-c.z*iC.w); if(L<=.01) e=normalize(cross(s,normalize(c))); c+=s*position.x*w+e*position.y*w; vQ=vec2(position.x*w,position.y<0.?-w:L+w); vK=vec4(w,L,iB.w,0.); vC=iC.rgb; vec3 W=position.y<0.?iA.xyz:iB.xyz; vHz=haze(W-cameraPosition).a; vZ=-c.z; gl_Position=projectionMatrix*vec4(c,1.); }`,
      `varying vec2 vQ; flat varying vec4 vK; flat varying vec3 vC; varying float vHz; uniform float uTime; void main(){ float g=gap(); if(g<-.5) discard; float y=vQ.y-clamp(vQ.y,0.,vK.y), r=length(vec2(vQ.x,y))/vK.x; if(r>1.) discard; float c=smoothstep(vK.z,vK.z*.45,r), h=(1.-r)*(1.-r); gl_FragColor=vec4((mix(vC,vec3(1.2,1.25,1.1)*max(vC.g,vC.r),.55)*c*1.5+vC*h*.75)*(1.-vHz)*min(1.,(g+.5)*1.5),0.); }`));
    m.frustumCulled = false; m.renderOrder = 24; engine.over.add(m);
  }
  begin(o) { this.o = o; this.n = 0; }
  add(ax, ay, az, bx, by, bz, w, core, c, k = 1, least = .0016) { const i = this.n; if (i >= this.max) return; this.n++; const o = this.o, { iA, iB, iC } = this.a; iA.setXYZW(i, ax - o.x, ay - o.y, az - o.z, w); iB.setXYZW(i, bx - o.x, by - o.y, bz - o.z, core); iC.setXYZW(i, c[0] * k, c[1] * k, c[2] * k, least); }
  end() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; if (this.n) for (const k in this.a) this.a[k].needsUpdate = true; }
}

// ---- the cone of light under a saucer ----
export class Cones {
  constructor(engine, max) {
    const g = this.g = new THREE.InstancedBufferGeometry(), c = new THREE.CylinderGeometry(1, 1, 1, 28, 6, true); c.translate(0, -.5, 0); for (const k of ['position', 'normal']) g.setAttribute(k, c.attributes[k]); g.setIndex(c.index); this.a = {}; for (const [k, n] of [['iA', 4], ['iB', 4]]) { this.a[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, this.a[k]); } g.instanceCount = 0; this.max = max; this.n = 0;
    // iA: top and height, iB: radius at the top and the bottom, strength, clock
    const m = this.m = new THREE.Mesh(g, overMat({}, engine.post.fxU, `attribute vec4 iA,iB; varying vec3 vN,vE; varying float vH; flat varying vec4 vB; flat varying float vL,vHz; void main(){ float t=-position.y; vec3 p=iA.xyz+vec3(position.x*mix(iB.x,iB.y,t),-t*iA.w,position.z*mix(iB.x,iB.y,t)); vec4 q=viewMatrix*vec4(p,1.); vN=mat3(viewMatrix)*vec3(position.x,(iB.y-iB.x)/iA.w,position.z); vE=q.xyz; vH=t; vB=iB; vL=iA.w; vHz=haze(iA.xyz-cameraPosition).a; vZ=-q.z; gl_Position=projectionMatrix*q; }`,
      `varying vec3 vN,vE; varying float vH; flat varying vec4 vB; flat varying float vL,vHz; uniform float uTime; void main(){ float g=gap(); if(g<0.) discard; float f=abs(dot(normalize(vN),normalize(vE))), r=.55+.45*smoothstep(.35,.9,sin(vH*vL*.85+uTime*9.)); vec3 c=mix(vec3(.50,1.75,.34),vec3(1.5,2.1,1.0),smoothstep(.35,0.,vH)); float a=pow(f,1.6)*(1.-vH*.55)*r*min(1.,g*.35)*vB.z*(1.-vHz); gl_FragColor=vec4(c*a*.42,a*.05); }`));
    m.frustumCulled = false; m.renderOrder = 19; engine.over.add(m);
  }
  begin(o) { this.o = o; this.n = 0; }
  add(x, y, z, h, r0, r1, k) { const i = this.n; if (i >= this.max || k < .01) return; this.n++; const o = this.o; this.a.iA.setXYZW(i, x - o.x, y - o.y, z - o.z, h); this.a.iB.setXYZW(i, r0, r1, k, 0); }
  end() { this.g.instanceCount = this.n; this.m.visible = this.n > 0; if (this.n) for (const k in this.a) this.a[k].needsUpdate = true; }
}

// many copies of one shape, each with its own place and its own four numbers for the shader
export class Herd {
  constructor(scene, geo, mat, max, shadow = true) { this.max = max; this.n = 0; const m = this.m = new THREE.InstancedMesh(geo, mat, max); this.i = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aI', this.i); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; scene.add(m); }
  begin() { this.n = 0; }
  add(M, flash = 0, clock = 0, move = 0, charge = 0) { const i = this.n; if (i >= this.max) return; this.n++; this.m.setMatrixAt(i, M); this.i.setXYZW(i, flash, clock, move, charge); }
  end() { this.m.count = this.n; this.m.visible = this.n > 0; if (this.n) this.m.instanceMatrix.needsUpdate = this.i.needsUpdate = true; }
}
export { VEIN };
