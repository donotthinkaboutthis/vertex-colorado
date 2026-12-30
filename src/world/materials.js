import * as THREE from 'three';
import { L, PARS, LIT } from '../render/light.js';
import { LEAF } from './leaves.js';
import { AIR, LAND } from '../render/air.js';
import { Q as BQ, PAD } from './buildings.js'; // the packed units and the overhang of building meshes
// Uniforms every world material shares.
export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(.5, .3, .5) }, uSnow: { value: 3650 }, uAutumn: { value: .5 }, uNight: { value: 0 },
  uOrg: { value: new THREE.Vector3() }, uHeight: { value: null }, uCast: { value: 1 }, uCam: { value: new THREE.Vector3() }, uSkyA: { value: new THREE.Color() }, uSkyB: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
  uFocus: { value: new THREE.Vector3() }, uGrass: { value: null }, uGrassO: { value: new THREE.Vector3() },
  ...L, ...AIR, uMir: { value: null }, uMirP: { value: new THREE.Vector3(1, 1, -1e5) }, // light.js, and the mirror picture for lakes
  uFar: { value: null }, uGnd: { value: null }, uPav: { value: null }, uLay: { value: null }, // the painted ground, see paint.js
};
const NOISE = `
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
vec3 lin(vec3 c){ return c*c*(c*.305306+.682171)+c*.012522; }
`;
// Long mountain shadows: march the coarse height map towards the sun.
const CAST = `
uniform sampler2D uHeight; uniform vec3 uSunDir; uniform float uCast;
float sunVis(vec3 w){ if(uCast<.5) return 1.; vec2 d=normalize(uSunDir.xz); float t=uSunDir.y/max(length(uSunDir.xz),.001), s=420., v=1.;
  for(int i=0;i<13;i++){ vec2 p=w.xz+d*s; float h=textureLod(uHeight,p/vec2(163840.,71680.),0.).r; float over=(h-(w.y+t*s+25.))/(s*.03+22.); v=min(v,1.-clamp(over,0.,1.)); s*=1.36; } return v; }
`;
// satellite colours become meadows: broad patches of blue green, fresh green and sunny yellow green. Stone, sand and pavement keep their own colour
const LUSH = `
vec3 lush(vec3 c,vec3 w,float dist){ float l=dot(c,vec3(.3,.6,.1)), mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), sat=(mx-mn)/max(mx,.01), veg=smoothstep(.10,.34,sat)*smoothstep(.62,.36,l)*smoothstep(.72,1.0,(c.g+.012)/(c.r+.01)*1.12); float a=vn(w.xz*.013), b=vn(w.xz*.0031+5.), k=clamp(sqrt(l)*1.55-.22+(a-.5)*.34+(b-.5)*.26,0.,1.);
  vec3 g=k<.5?mix(vec3(.022,.105,.050),vec3(.090,.265,.062),k*2.):mix(vec3(.090,.265,.062),vec3(.345,.500,.120),k*2.-1.); g=mix(g,mix(vec3(.17,.12,.035),vec3(.62,.40,.10),k),uAutumn*(.22+.45*smoothstep(.45,.75,b))); return mix(c,g,veg*.86); }`;
const COMMON = `uniform float uTime,uSnow,uAutumn,uNight; uniform vec3 uOrg,uCam,uSunCol,uSkyA,uSkyB,uFocus;
${LAND}`;

// Painted ground: rgb is the colour, a says how paved it is. Edges wobble a little, like brush strokes.
const GROUND = `
uniform sampler2D uFar, uLay; uniform highp sampler2DArray uGnd, uPav;
bool layer(vec2 q,out vec2 t,out float l,out vec4 L){ t=floor(q/2048.); ivec2 i=ivec2(t)&7; l=float(i.x+i.y*8); L=texelFetch(uLay,i,0); return abs(L.x-t.x)+abs(L.y-t.y)<.5; }`;
const GROUND_F = GROUND + LUSH + `
vec4 ground(vec2 q,float dist){
  vec2 gx=dFdx(q), gy=dFdy(q), p=q, t; float l, a=0.; vec4 L; if(dist<2600.) p+=(vec2(vn(q*.055),vn(q.yx*.055+31.))-.5)*9.; if(dist<420.) p+=(vec2(vn(q*.31+7.),vn(q.yx*.31))-.5)*2.4;
  vec3 c=lin(texture(uFar,p/vec2(163840.,71680.)).rgb); bool on=layer(q,t,l,L); float k=on?L.z*smoothstep(5400.,3200.,dist):0.;
  if(k>.003){ vec2 r=clamp(p-t*2048.,-14.,2062.); c=mix(c,lin(textureGrad(uGnd,vec3((r/8.+2.5)/260.,l),gx/2080.,gy/2080.).rgb),k);
    if(L.w>.5){ r=clamp(mix(q,p,.12)-t*2048.,-3.,2051.); float s=textureGrad(uPav,vec3((r/4.+1.5)/515.,l),gx/2060.,gy/2060.).r*31.875-16., e=max(.6*max(length(gx),length(gy)),.12); a=smoothstep(-e,e,s)*k; } }
  return vec4(c,a); }`;
const GROUND_V = GROUND + LUSH + `
vec3 ground(vec2 q){ vec2 t; float l; vec4 L; vec3 c=lin(textureLod(uFar,q/vec2(163840.,71680.),0.).rgb); if(layer(q,t,l,L)) c=mix(c,lin(textureLod(uGnd,vec3(((q-t*2048.)/8.+2.5)/260.,l),0.).rgb),L.z); return lush(c,vec3(q.x,0.,q.y),0.); }`;

// detail maps by world position. vR stays small because the origin moves with the player in steps that the maps divide evenly.
const DET = `
vec3 gN=vec3(0.); // slope the surface adds to its own normal, in world space
void bump(vec3 d){ gN+=d; }
vec3 vRr(){ return vW-uOrg; }
// k: which map, s: size of a tile in metres, h: how deep. Returns roughness and height
vec2 topMap(float k,float s,float h){ vec4 a=dt(vRr().xz/s,k); gN-=vec3(a.x,0.,a.y)*h; return a.zw; }
vec2 sideMap(vec3 n,float k,float s,float h){ vec3 r=vRr(); bool x=abs(n.x)>abs(n.z); vec4 a=dt((x?r.zy:r.xy)/s,k); gN-=(x?vec3(0.,a.y,a.x):vec3(a.x,a.y,0.))*h; return a.zw; }
`;
// no colour is ever flat on a painted picture: broad strokes that lean warm or cool, and a little lighter or darker
const BRUSH = `
vec3 brush(vec3 c){ vec3 w=vW; float d=length(vW-uCam), a=vn(w.xz*.23+w.y*.31), b=vn(vec2(w.x+w.z*.6,w.y*1.4-w.z*.5)*1.3), f=smoothstep(160.,20.,d); float k=(a-.5)*.16+(b-.5)*.12*f; c*=1.+k; return c*mix(vec3(1.05,1.01,.93),vec3(.95,1.,1.07),smoothstep(.3,.7,vn(w.zx*.11+w.y*.17))); }`;
export function patch(mat, o) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}${NOISE}${CAST}\nvarying float vSun; varying vec3 vW; ${o.vPars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vBody || ''}\n{
#ifdef USE_INSTANCING
 vW=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz+uOrg;
#else
 vW=(modelMatrix*vec4(transformed,1.)).xyz+uOrg;
#endif
 vSun=${o.noCast ? '1.' : (o.castAt ? `sunVis(${o.castAt})` : 'sunVis(vW)')}; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define SOFT_AT (vW-uOrg)\n${COMMON}${NOISE}${PARS}\nvarying float vSun; varying vec3 vW; ${DET}${BRUSH}${o.fPars || ''}`)
      .replace('#include <color_fragment>', (o.fColor || '#include <color_fragment>') + (o.still ? '' : '\n diffuseColor.rgb=mix(diffuseColor.rgb,brush(diffuseColor.rgb),'+(o.brushK||'1.')+');'))
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${o.fNormal || ''}\n if(uHQ>.5&&gN!=vec3(0.)) normal=normalize(normal+(viewMatrix*vec4(gN*.42,0.)).xyz);`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=${o.sunK || 'vSun'}*cloudSun(vW); gSun=directLight.color;`))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${LIT}\n${o.fLight || ''}`)
      .replace('#include <emissivemap_fragment>', o.fEmissive || '');
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}
const lambert = (p) => new THREE.MeshLambertMaterial(p);

export const terrainMat = patch(lambert({}), {
  key: 'terrain', brushK: '(1.-.75*pav)',
  vPars: 'attribute vec4 aS; varying vec4 vS; varying vec3 vNw;', vNormal: 'vNw=objectNormal; vS=aS;', fPars: `float pav=0.; varying vec4 vS; varying vec3 vNw; ${GROUND_F}`,
  fColor: `
  float dist=length(vW-uCam), sea=clamp(vS.a,0.,1.), up=normalize(vNw).y, n1=vn(vW.xz*.33), n2=vn(vW.xz*.021), near=smoothstep(700.,60.,dist); vec4 G=ground(vW.xz,dist); pav=G.a; vec3 tc=lush(G.rgb,vW,dist);
  // bare rock where it is steep, with the layers showing, redder around Red Rocks
  float rk=smoothstep(.80,.62,up+(n1-.5)*.12*near), rr=clamp(vS.r,0.,1.), st=vn(vec2(vW.y*.33+n2*6.,n2*9.)); vec3 rock=mix(tc,lin(mix(vec3(.62,.545,.49),vec3(.70,.40,.28),rr)),.55)*(.82+.36*st); tc=mix(tc,rock,rk*(1.-.5*smoothstep(1500.,6000.,dist))); tc=mix(tc,tc*vec3(1.25,.82,.62),rr*.45*(1.-rk));
  tc*=1.+(n1-.5)*.17*near+(n2-.5)*.14; float lum=dot(tc,vec3(.3,.6,.1)); sea*=1.-rk;
  tc=mix(tc,lum*vec3(1.75,1.13,.40),sea*uAutumn*(.12+.42*n2)); tc=mix(tc,lum*vec3(.80,1.16,.46),sea*(1.-uAutumn)*(.18+.34*n2));
  if(G.a>.003){ float b=vn(vW.xz*.037+3.), f=vn(vW.xz*1.4); vec3 as=mix(vec3(.135,.126,.137),vec3(.215,.203,.196),smoothstep(.10,1.,b)); as=mix(as,G.rgb*.8,.22)*(.93+.14*f*near+.06*n1); tc=mix(tc,as,G.a); }
  float sl=uSnow+(vn(vW.xz*.004)-.5)*420.+(n1-.5)*40.;
  float snow=smoothstep(-90.,170.,vW.y-sl)*smoothstep(.62,.86,up+(n1-.5)*.14);
  tc=mix(tc,vec3(.86,.89,.97),snow);
  if(uHQ>.5){ float f1=smoothstep(130.,25.,dist), f2=smoothstep(1500.,200.,dist); vec2 a=vec2(.93,.5); float gr=G.a, rk2=rk*(1.-snow);
    if(rk2>.02){ vec2 r1=sideMap(normalize(vNw),2.,8.,1.05*rk2*f1), r2=sideMap(normalize(vNw),2.,64.,.85*rk2*f2); a=mix(a,vec2(r1.x,mix(.5,r1.y,f1)*.6+mix(.5,r2.y,f2)*.4),rk2); }
    if(rk2<.98){ float w=1.-rk2; if(f1>0.){ float k=snow>.5?4.:gr>.5?0.:1.; vec2 t=topMap(k,k<.5?2.:4.,(k<.5?.42:k>3.?.34:.55)*w*f1); t.x=mix(t.x,.9,.75*gr); a=mix(a,mix(a,t,f1),w); } if(f2>0.){ vec2 t=topMap(snow>.5?4.:1.,64.,(gr>.5?.05:.30)*w*f2); a.y=mix(a.y,t.y,.35*w*f2); } }
    tc*=mix(1.,.62+.76*a.y,.75*(1.-snow*.75)); gRough=mix(a.x,.62,snow*.4); gSpec=mix(.03,.045,snow); gThru=snow*.30; if(snow>.3&&dist<60.){ float g=h21(floor(vRr().xz*26.)+floor(vRr().y*9.)); vec3 vd=normalize(vW-uCam); gRough=mix(gRough,.16,step(.985,g)*step(.5,fract(g*77.+dot(vd,vec3(3.1,5.7,4.3))*4.))*smoothstep(60.,8.,dist)); } }
  { float gr=(1.-G.a)*(1.-snow)*(1.-rk)*smoothstep(.98,1.25,tc.g/max(tc.r,.01)); if(gr>.01&&dist<1500.) tc*=1.+(gust(vW.xz)-.5)*.34*uGust.z*gr*smoothstep(1500.,300.,dist); }
  if(uWet>.01){ float w=uWet*(1.-snow); vec2 p=textureLod(uNz,vW.xz/23.,0.).rg; float pud=smoothstep(.62,.80,p.r*.75+p.g*.25)*G.a*smoothstep(.96,.995,up)*w; tc*=1.-w*mix(.24,.40,G.a)-pud*.2; gRough=mix(gRough,mix(.62,.30,G.a),w); gRough=mix(gRough,.06,pud); gSpec=mix(gSpec,.05,w*G.a); gN*=1.-pud*.95; }
  diffuseColor.rgb=tc;`,
});

export const roadMat = patch(lambert({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.FrontSide }), {
  key: 'road', brushK: '.3',
  vPars: 'attribute vec3 aA; attribute vec4 aB; varying vec3 vA; flat varying vec4 vB;', vBody: 'vA=aA; vB=aB;',
  fPars: `varying vec3 vA; flat varying vec4 vB; float glowT;
  float ln(float u,float c,float w){ float a=fwidth(u); return smoothstep(w*.5+a,w*.5-a*.2,abs(u-c)); }
  float dash(float v,float on,float per){ float a=fwidth(v)/per; float f=fract(v/per); return mix(smoothstep(0.,a+.001,f)*smoothstep(on/per+a+.001,on/per,f),on/per,clamp(a*2.,0.,1.)); }`,
  fColor: `
  float k=floor(vB.x+.5), hw=vB.y*.25, u=vA.x, v=vA.y, L=vA.z; int fl=int(vB.z+.5); glowT=0.;
  float grit=.94+.12*vn(vW.xz*1.7), dist=length(vW-uCam), fade=smoothstep(900.,250.,dist); vec3 c;
  bool one=(fl&2)!=0; float m=1.; if(L>0.){ if((fl&4)!=0) m*=step(11.,v); if((fl&8)!=0) m*=step(11.,L-v);} else m=0.;
  vec3 asphalt=lin(vec3(.36,.345,.36)), white=vec3(.78), yel=lin(vec3(.93,.70,.22));
  if(k<8.5){ c=asphalt*(k>5.5?1.18:1.)*grit; float side=hw-(k<2.5?1.5:.45);
    if(k<6.5){ float e=ln(abs(u),side,.16)*m; if(k<5.5||one) c=mix(c,(one&&u<0.)?yel:white,e*fade);
      if(k<.5){ c=mix(c,white,(ln(abs(u+.6),1.85,.15))*dash(v,3.,12.)*fade); }
      else if(k>.5&&k<1.5) {} 
      else if(one) c=mix(c,white,ln(u,0.,.14)*dash(v,3.,12.)*m*fade);
      else { c=mix(c,yel,(k<3.5?max(ln(u,.17,.13),ln(u,-.17,.13)):k<5.5?ln(u,0.,.15):ln(u,0.,.13)*dash(v,3.,9.)*.0)*m*fade); if(k<4.5) c=mix(c,white,ln(abs(u),3.3,.12)*dash(v,3.,12.)*m*fade); } }
    if(k>7.5) c=lin(vec3(.62,.49,.36))*grit*(1.-.18*ln(abs(u),.9,.5));
    c=mix(c,vec3(.86,.89,.97),(k>5.5?.5:.14)*smoothstep(0.,200.,vW.y-uSnow)); }
  else if(k<9.5) c=lin(vec3(.68,.55,.40))*grit;
  else if(k<10.5){ c=lin(vec3(.44,.39,.36))*grit; c=mix(c,vec3(.10,.07,.05),step(abs(u),1.25)*step(.55,fract(v*1.6))*fade); c=mix(c,vec3(.45,.4,.38),ln(abs(u),.72,.1)); }
  else if(k<11.5||(k>13.5&&k<14.5)){ float f=vn(vec2(u*.9,v*.35-uTime*1.4))*.6+vn(vec2(u*2.4,v*.9-uTime*2.3))*.4; c=mix(lin(vec3(.21,.50,.57)),lin(vec3(.42,.70,.72)),f); c=mix(c,vec3(.95),smoothstep(.70,.80,f)); float ice=smoothstep(2700.,2350.,uSnow)*smoothstep(-100.,200.,vW.y-uSnow); c=mix(c,mix(vec3(.62,.74,.84),vec3(.84,.88,.96),smoothstep(.35,.6,f)),ice*.95); }
  else if(k<13.5){ c=asphalt*.95*grit; if(k<12.5) c=mix(c,white,max(ln(u,0.,.9)*dash(v,36.,60.),ln(abs(u),hw-2.,.9))*smoothstep(4000.,900.,dist)); else c=mix(c,yel,ln(u,0.,.3)*fade); }
  else if(k<15.5) c=lin(vec3(.74,.69,.63))*(.96+.08*vn(vW.xz*.8))*(1.-.12*ln(fract(v/3.),.5,.02)*fade);
  else if(k<16.5) c=lin(vec3(.72,.67,.61))*grit;
  else if(k<17.5){ c=lin(vec3(.80,.74,.64)); if(vA.z>50.){ float l=smoothstep(.5,.35,abs(abs(u)-hw*0.-2.6)); glowT=l*step(.25,fract(v/9.)); } else { c*=vA.z<1.4?.55:1.; } glowT+=.16; }
  else c=lin(vec3(.62,.60,.58));
  if(uHQ>.5&&dist<200.&&k<18.){ float f1=smoothstep(200.,30.,dist); bool soft2=k>7.5&&k<10.5, wet=k>10.5&&k<11.5||k>13.5&&k<14.5; if(!wet){ vec2 a=topMap(soft2?1.:k>14.5?3.:0.,k>14.5?4.:2.,(soft2?.6:.42)*f1); float pt=smoothstep(.35,.6,max(c.g,c.r)); c*=mix(1.,.66+.68*a.y,.7*f1*(1.-.6*pt)); gRough=mix(.92,mix(mix(a.x,.9,.7),.62,pt),f1); gSpec=.04; } else { gRough=.18; gSpec=.03; } }
  if(uWet>.01&&k<17.){ vec2 p=textureLod(uNz,vW.xz/19.,0.).rg; float pud=smoothstep(.60,.78,p.r*.75+p.g*.25)*uWet; c*=1.-.40*uWet-.18*pud; gRough=mix(gRough,.28,uWet); gRough=mix(gRough,.05,pud); gSpec=mix(gSpec,.055,uWet); gN*=1.-pud*.95; }
  diffuseColor.rgb=c;`,
  fLight: 'reflectedLight.indirectDiffuse+=lin(vec3(1.,.82,.55))*glowT*1.6; ', sunK: '(vB.x>16.5&&vB.x<17.5?0.:vSun)',
});

// ---- buildings -----------------------------------------------------------------
// uBld holds one byte per building (soot, 255 is gone), uCells marks the blocks that show their detailed version.
export const bldState = new Uint8Array(1024 * 1024), cellState = new Uint8Array(64 * 64);
const byteTex = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
U.uBld = { value: byteTex(bldState, 1024, 1024) }; U.uCells = { value: byteTex(cellState, 64, 64) };
export const bldSlot = (tx, tz, i) => ((tx & 7) + (tz & 7) * 8) * 16384 + i;
const BLD_V = `attribute vec4 aP, aA, aB, aC; uniform sampler2D uBld, uCells;`;
const BLD_GONE = (far) => `
  ivec2 bT=ivec2(floor((modelMatrix[3].xz+uOrg.xz+${(PAD + 1).toFixed(1)})/2048.)); int bI=((bT.x&7)+(bT.y&7)*8)*16384+int(aP.w+.5); float bS=texelFetch(uBld,ivec2(bI&1023,bI>>10),0).r; bool gone=bS>.99;
  ${far ? 'int bC=int(aC.w+.5); if(texelFetch(uCells,ivec2((bT.x*8+(bC&7))&63,(bT.y*8+(bC>>3))&63),0).r>.5) gone=true;' : ''} if(gone) transformed=vec3(0.);`;
// a building that is being shot to pieces: uMask says which blocks of its grid are drawn, with a ragged edge where one is missing
const RUIN_V = 'uniform vec4 uBox, uAx; uniform vec3 uDim; varying vec3 vG;';
const RUIN_AT = `{ vec3 l=transformed/${BQ.toFixed(1)}; l.xz-=${PAD.toFixed(1)}+uBox.xy; vG=vec3(dot(l.xz,uAx.xy)/uAx.z+uDim.x*.5,(l.y-uBox.z)/uBox.w,dot(l.xz,vec2(-uAx.y,uAx.x))/uAx.w+uDim.z*.5); }`;
const RUIN_F = 'uniform sampler2D uMask; uniform vec3 uDim; varying vec3 vG; float blk(ivec3 i){ return texelFetch(uMask,ivec2(i.x+i.z*int(uDim.x),i.y),0).r; } vec3 rag(){ return clamp(vG+(vec3(vn(vG.yz*3.7),vn(vG.xz*3.7+7.),vn(vG.xy*3.7+3.))-.5)*.30+(vec3(vn(vG.zy*11.),vn(vG.zx*11.+5.),vn(vG.yx*11.+9.))-.5)*.10,vec3(0.),uDim-.001); }';
const buildingMaterial = (far, sink) => patch(lambert({}), {
  key: 'bld' + (far ? 'f' : 'n') + (sink ? 's' : ''), vBody: `${sink ? '' : BLD_GONE(far)}
  ${sink ? 'float bS=uSoot; ' + RUIN_AT : ''}
  int ty=int(aB.a+.5); vA=aA/32.; vB=aB; vC=vec4(aC.xyz,bS); float L=vA.z, H=vA.w;
  // spread whole windows and whole floors over the wall so nothing is cut off at a corner
  float pw=ty==1?3.3:ty==2?4.4:ty==3?1.6:ty==4?7.5:ty==5?7.5:ty==6?3.4:ty==7?3.7:ty==8?3.2:4.4, fh=ty==1?2.75:ty==2?3.5:ty==3?3.9:ty==4?60.:ty==5?3.1:ty==6?4.:ty==7?3.:ty==8?3.7:4.6, g0=ty==2?4.:ty==3?5.:ty==6?4.6:ty==8?4.6:fh;
  float n=max(1.,floor(L/pw+.5)), f=max(0.,floor((H-g0)/fh+.4)); vP=vec4(L/n,f>0.?(H-g0)/f:fh,g0,n);`,
  vPars: `${BLD_V} varying vec4 vA; flat varying vec4 vB, vC, vP; varying vec3 vNw; ${sink ? RUIN_V + ' uniform float uSoot;' : ''}`,
  vNormal: 'vNw=objectNormal;', uniforms: sink || {},
  fPars: `varying vec4 vA; flat varying vec4 vB, vC, vP; varying vec3 vNw; vec3 emi; ${sink ? RUIN_F : ''}
  float bx(vec2 p,vec4 r,vec2 w){ vec2 s=smoothstep(r.xy-w,r.xy+w,p)*smoothstep(r.zw+w,r.zw-w,p); return s.x*s.y; }
  vec3 trimc(int i){ return i==0?vec3(.955,.915,.82):i==1?vec3(.87,.79,.64):i==2?vec3(.12,.07,.05):i==3?vec3(.07,.085,.09):i==4?vec3(.76,.67,.51):i==5?vec3(.20,.045,.03):i==6?vec3(.055,.10,.085):vec3(.04,.04,.05); }`,
  fColor: `${sink ? 'vec3 gp=rag(); ivec3 gi=ivec3(gp); if(blk(gi)<.5) discard;' : ''}
  int ty=int(vB.a+.5); vec3 c=lin(vB.rgb/255.); { float cl=dot(c,vec3(.3,.6,.1)), cm=max(c.r,max(c.g,c.b)), cs=(cm-min(c.r,min(c.g,c.b)))/max(cm,.02); c=mix(c,vec3(cl)*vec3(1.06,1.,.94),.42*smoothstep(.55,.95,cs)); } float u=vA.x, h=vA.y, L=vA.z, H=vA.w, sd=vC.y/255., dist=length(vW-uCam); emi=vec3(0.); vec3 trim=trimc(int(vC.z+.5)&15);
  float up=normalize(vNw).y, snow=smoothstep(0.,160.,vW.y-uSnow)*smoothstep(.45,.7,up); vec3 view=normalize(vW-uCam);
  if(ty>0&&ty<10){
    vec2 w=vec2(fwidth(u),fwidth(h))*.8+1e-4; float pw=vP.x, fh=vP.y, g0=vP.z, col=clamp(floor(u/pw),0.,vP.w-1.), x=u-(col+.5)*pw, fl=h<g0?0.:1.+floor((h-g0)/fh), y=fl<.5?h:h-g0-(fl-1.)*fh, fH=fl<.5?g0:fh;
    float rn=h21(vec2(col+floor(sd*97.),fl*3.+7.)), rm=fract(rn*37.7), blank=0., near=smoothstep(170.,60.,dist), blur=clamp(max(w.x/pw,w.y/fh)*2.4-.35,0.,1.);
    bool door=abs(vC.x-col)<.5&&fl<.5, front=vC.x<254.5; vec4 r; float ft=.13, mx=0., my=0.; vec3 gl=mix(lin(vec3(.20,.30,.40)),lin(vec3(.42,.58,.66)),rm*.6);
    if(ty==1){ r=vec4(-.62,.95,.62,2.25); if(rm>.78) r.xz=vec2(-1.,1.); blank=step(rn,.16); if(H-h<.25) blank=1.; my=1.; mx=rm>.78?2.:1.; c*=1.-.07*near*smoothstep(.55,1.,fract(h/.24)); if(door){ r=vec4(-.55,.0,.55,2.2); blank=0.; } }
    else if(ty==2){ if(fl<.5&&front){ r=vec4(-pw*.5+.28,.45,pw*.5-.28,3.05); mx=2.; ft=.10; if(rm<.3) { r.y=.05; mx=1.; } } else { r=vec4(-1.05,.95,1.05,2.6); mx=2.; blank=fl<.5?step(rn,.55):step(rn,.06); } }
    else if(ty==3){ r=vec4(-pw*.5+.07,.85,pw*.5-.07,fH-.05); ft=0.; }
    else if(ty==4){ bool dock=rn>.62&&H>4.2; r=dock?vec4(-1.7,-.5,1.7,3.6):vec4(-2.4,H-1.55,2.4,H-.65); blank=dock?0.:step(rn,.25); if(H<3.4) blank=1.; c*=1.-.10*near*smoothstep(.35,.5,abs(fract(u/.55)-.5)); if(dock){ gl=lin(vec3(.86,.84,.80))*(.82+.18*smoothstep(.2,.6,fract(h/.6))); } mx=dock?0.:3.; }
    else if(ty==5){ r=vec4(-pw*.5+.35,1.05,pw*.5-.35,2.55); gl=vec3(.035,.03,.035); ft=0.; }
    else if(ty==6){ r=fl<.5&&front?vec4(-1.25,.4,1.25,3.5):vec4(-.95,.85,.95,3.25); mx=fl<.5?2.:1.; my=2.; float ar=(x*x)*.28; r.w-=ar; blank=fl<.5&&!front?step(rn,.5):step(rn,.03);
      vec2 bk=vec2(u/.62,h/.26); bk.x+=.5*mod(floor(bk.y),2.); float bh=h21(floor(bk)+sd*50.); c*=1.+near*(step(.86,bh)*.16-step(bh,.12)*.14); }
    else if(ty==7){ r=vec4(-1.1,.75,1.1,2.35); if(rm>.55) r=vec4(-1.15,.08,1.15,2.35); mx=2.; blank=step(rn,.05); }
    else if(ty==8){ if(sd<.5) { r=vec4(-pw*.5+.02,1.05,pw*.5-.02,fH-.55); ft=0.; mx=1.; } else { r=vec4(-1.,.95,1.,2.75); mx=1.; } if(fl<.5&&front) r=vec4(-pw*.5+.2,.3,pw*.5-.2,3.6); }
    else { r=vec4(-.75,1.05,.75,min(fH-.7,3.7)); r.w-=x*x*.5; mx=1.; my=3.; blank=step(rn,.08); c*=1.-.10*near*smoothstep(.03,.0,abs(abs(x)-pw*.5+.05)-.12); }
    if(r.w>fH-.15) r.w=fH-.15; if(fl<.5&&h<0.) blank=1.; if(h>H+.02&&ty!=5) blank=1.; if(ty==1&&h>H-.35&&!door) blank=1.;
    vec2 p=vec2(x,y); float on=1.-blank, area=on*max(0.,r.z-r.x)*max(0.,r.w-r.y)/(pw*fH), pane=bx(p,r,w)*on, frame=ft>0.?bx(p,r+vec4(-ft,-ft,ft,ft),w)*on:0.;
    // sill catches the light, reveal and lintel fall into shade
    float sill=ft>0.?bx(p,vec4(r.x-ft*1.8,r.y-ft*1.9,r.z+ft*1.8,r.y-ft*.9),w)*on:0., drop=ft>0.?bx(p,vec4(r.x-ft,r.y-ft*3.6,r.z+ft,r.y-ft*1.9),w)*on:0.;
    c*=1.-.30*drop*(1.-blur); c=mix(c,trim,max(frame,sill)*(1.-blur*.6)); vec3 fr=trim;
    if(ty==3){ float refl=.5+.5*vn(vec2(col*.37+fl*.21,fl*.33)+sd*40.); vec3 sk=mix(uSkyB,uSkyA,clamp(.25+reflect(view,normalize(vNw)).y*.9+refl*.35,0.,1.)); gl=mix(lin(vB.rgb/255.)*.55,sk*.75,.55+.25*refl); c*=.62; }
    else if(ty!=5&&!(ty==4&&r.w<4.&&rn>.62)){ float fz=pow(1.-abs(dot(view,normalize(vNw))),2.); vec3 sk=mix(uSkyB,uSkyA,.45); gl=mix(gl,sk*.8,.30+.35*fz); vec2 q=clamp((p-r.xy)/max(r.zw-r.xy,.1),-.2,1.2); gl*=.72+.42*q.y; float sl=smoothstep(.06,.0,abs(fract(q.x*.55-q.y*.42+rm)-.5)-.10); gl+=sk*.16*sl*near; gl*=1.-.42*near*smoothstep(.30,.0,r.w-p.y); if(rm<.42&&ty!=2) gl=mix(gl,lin(vec3(.93,.87,.74)),.55*near*smoothstep(.05,-.05,abs(q.x-.5)*-1.+.27+rm*.1)); }
    if(door&&ty==1){ vec3 dc=sd<.33?lin(vec3(.70,.22,.16)):sd<.66?lin(vec3(.16,.36,.42)):lin(vec3(.42,.27,.17)); float pn=bx(p,vec4(-.38,.25,.38,.95),w)+bx(p,vec4(-.38,1.2,.38,1.95),w); gl=dc*(1.-.22*pn); gl=mix(gl,vec3(.9,.7,.3),bx(p,vec4(.36,.98,.46,1.1),w)); }
    if(uHQ>.5){ float gk=ty==5||door||(ty==4&&r.w<4.&&rn>.62)?0.:pane*(1.-blur); if(dist<170.){ float f1=smoothstep(170.,30.,dist); vec4 d=ty==6?dt(vec2(u/5.,h/5.2),5.):dt(vec2(u,h)/4.,3.); vec3 nw=normalize(vNw), tg=normalize(vec3(-nw.z,0.,nw.x)+1e-5); float wk=(1.-pane)*(1.-frame)*f1; gN-=(tg*d.x+vec3(0.,1.,0.)*d.y)*(ty==6?.55:.30)*wk; c*=mix(1.,.64+.72*d.w,(ty==6?.85:.55)*wk); gRough=mix(.92,d.z,wk); }
      gRough=mix(gRough,ty==3?.05:.09,gk); gSpec=mix(gSpec,ty==3?.10:.07,gk); }
    c=mix(c,gl,pane); if(mx>0.&&!door){ float k=(r.z-r.x)/max(mx,1.), e=abs(fract((x-r.x)/k+.5)-.5)*k, m=smoothstep(.045+w.x,.045-w.x*.5,e); if(my>0.){ float j=(r.w-r.y)/(my+1.), e2=abs(fract((y-r.y)/j+.5)-.5)*j; m=max(m,smoothstep(.04+w.y,.04-w.y*.5,e2)); } c=mix(c,fr,m*pane*(1.-blur)*(ty==2||ty==8?.7:1.)); }
    c=mix(c,mix(lin(vB.rgb/255.)*(ty==3?.62:1.),gl,min(1.,area+(ty==3?.1:0.))),blur*.85);
    if(ty==2&&fl<.5&&front){ float sg=bx(vec2(u,h),vec4(.3,3.35,L-.3,3.95),w); vec3 ac=sd<.25?vec3(.55,.06,.035):sd<.5?vec3(.02,.17,.15):sd<.75?vec3(.72,.33,.045):vec3(.04,.10,.28); c=mix(c,ac,sg*.92); float tx=step(.42,h21(floor(vec2(u/.34,1.))+sd*31.))*bx(vec2(fract(u/.34)*.34,h),vec4(.05,3.52,.29,3.78),w)*smoothstep(L*.32,L*.28,abs(u-L*.5)); c=mix(c,vec3(.92,.88,.78),tx*sg*near); }
    if(ty==6||ty==9||ty==8&&sd>.5){ float bd=smoothstep(.16+w.y,.16-w.y,abs(h-g0+.1))+smoothstep(.13+w.y,.13-w.y,abs(H-h-.1)); c=mix(c,mix(lin(vec3(.86,.79,.66)),trim,.25),min(1.,bd)*.75); }
    c*=1.-.32*smoothstep(1.1,.0,h)*(1.-pane*.6); c*=1.-.24*smoothstep(1.1,.0,H-h)*step(h,H+.1); // soft shade where walls meet the ground and the eaves
    float lit=step(ty==3||ty==8?.52:.60,fract(rn*17.3+sd)); lit=mix(lit,.36,blur)*on*mix(1.,area*1.6,blur)*mix(pane,1.,blur); if(ty==4||ty==5) lit*=ty==5?.35:.15; if(door) lit=0.;
    emi=mix(vec3(1.,.58,.24),vec3(1.,.84,.58),rm)*lit*uNight*1.45*(.55+.45*rm); if(ty==2&&fl<.5&&front) emi+=vec3(1.,.72,.42)*pane*uNight*.7;
  }
  else if(ty==20){ float row=vA.y/.34, k=floor(row), near=smoothstep(110.,35.,dist); vec2 id=vec2(floor(u/.62+.5*mod(k,2.)),k); c*=1.+near*((h21(id+floor(vC.y))-.5)*.20-.20*smoothstep(.16,.0,fract(row))); c*=1.+.06*(vn(vW.xz*.5)-.5); }
  else if(ty==21){ float near=smoothstep(240.,60.,dist), f=abs(fract(u/.52)-.5); c*=1.+near*(.22*smoothstep(.42,.47,f)-.16*smoothstep(.34,.42,f)*step(f,.43)); c*=1.+.05*(vn(vW.xz*.4)-.5); }
  else if(ty==22){ c*=.94+.12*vn(vW.xz*.45)+.05*vn(vW.xz*2.1)*smoothstep(120.,30.,dist); }
  else if(ty==24){ float s=step(.5,fract(u/max(L,.1)*floor(L/.62+.5))); c=mix(c,vec3(.93,.89,.80),s*.92); c*=vA.y>1.01?.86:1.; }
  else if(ty==25){ float f=step(.09,min(min(u,1.-u),min(h,1.-h)))*step(.05,abs(u-.5)); c=mix(vec3(.93,.90,.82),mix(c,uSkyB,.35),f); emi=vec3(1.,.66,.32)*f*uNight*step(.4,fract(sd*13.)); }
  else if(ty==26){ float g=step(.5,fract(h/.22))*step(.15,h)*step(h,H-.2)*step(.12,u)*step(u,L-.12)*step(.01,H); c*=1.-.35*g*smoothstep(130.,40.,dist); }
  else if(ty==27){ float b=max(step(.72,fract(u/.24)),step(.90,h)); c=mix(vec3(.30,.27,.26),c,mix(b,.6,smoothstep(30.,90.,dist))); }
  else if(ty==28){ float f=smoothstep(.06,.02,abs(fract(h/.56)-.5)*.56-.23); vec2 q=vec2(fract(u/.8)*.8,fract(h/.56)*.56); c*=1.-.14*bx(q,vec4(.08,.08,.72,.48),vec2(fwidth(u)+.01)); c*=1.-.3*smoothstep(.4,0.,h); }
  // burnt patches grow with the damage, their edges glow
  float so=vC.w<.99?vC.w:0.; if(so>.01){ vec3 nw=normalize(vNw); vec2 q=abs(nw.y)>.7?vW.xz:vec2(dot(vW.xz,normalize(vec2(-nw.z,nw.x)+1e-5)),vW.y*.6); q+=floor(sd*31.)*7.; float fr2=smoothstep(420.,60.,dist), n=vn(q*.13)*.52+vn(q*.41+5.)*.31+mix(.085,vn(q*1.5)*.17,fr2), t=.86-so*.62, e=n-t; c=mix(c,vec3(.040,.031,.030)+c*.10,smoothstep(-.03,.05,e)*.93); c*=1.-.35*so*smoothstep(-.22,-.02,e);
    float px=max(max(fwidth(q.x),fwidth(q.y)),1e-3), de=e/max(fwidth(e)/px,.05), gw=smoothstep(-.08-px,.02,de)*smoothstep(.18+px,.04,de)*smoothstep(.12,.45,so)*(.25+.75*fr2); emi*=1.-so; emi+=vec3(1.25,.36,.06)*gw*(.65+.35*sin(uTime*5.+q.x*1.7+q.y)); }
  c=mix(c,vec3(.86,.89,.97),snow); ${sink ? `{ vec3 f=fract(gp), s=step(.5,f)*2.-1., m=.5-abs(f-.5); float e=1.; for(int a=0;a<3;a++){ ivec3 q=gi; q[a]+=int(s[a]); if(q[a]>=0&&q[a]<int(uDim[a])&&blk(q)<.5) e=min(e,m[a]); } c=mix(vec3(.42,.36,.30)*(.7+.6*vn(vG.xy*19.+vG.z*7.)),c,smoothstep(.02,.07,e)); emi*=smoothstep(.05,.2,e);
    if(!gl_FrontFacing){ c=lin(mix(vec3(.80,.72,.60),vec3(.62,.70,.70),step(.5,h21(vec2(gi.xz)+float(gi.y)*3.))))*(.50+.45*fract(vG.y)); emi=vec3(0.); } }` : ''} diffuseColor.rgb=c;`,
  fLight: 'reflectedLight.indirectDiffuse+=emi;',
});
export const buildingFar = buildingMaterial(true), buildingNear = buildingMaterial(false);
// g: a grid from destruction/grid.js, base: height the packed positions count from, mask: one byte per block
export const ruinMat = (g, base, mask, soot) => { const u = { uBox: { value: new THREE.Vector4(g.cx, g.cz, g.y0 - base, g.dh) }, uAx: { value: new THREE.Vector4(g.ux, g.uz, g.du, g.dw) }, uDim: { value: new THREE.Vector3(g.nx, g.ny, g.nz) }, uMask: { value: mask }, uSoot: soot }, m = buildingMaterial(false, u); m.side = THREE.DoubleSide; m.userData.u = u; return m; };
export const ruinDepth = (u) => { const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); d.onBeforeCompile = (s) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RUIN_V).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + RUIN_AT); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}${RUIN_F}`).replace('#include <map_fragment>', 'if(blk(ivec3(rag()))<.5) discard;'); }; d.customProgramCacheKey = () => 'ruindepth'; return d; };
export const maskTex = (g) => { const t = byteTex(new Uint8Array(g.C * g.ny), g.C, g.ny); return t; };
const bldDepth = (far) => { const d = new THREE.MeshDepthMaterial(); d.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uOrg; ${BLD_V}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + BLD_GONE(far)); }; d.customProgramCacheKey = () => 'blddepth' + far; return d; };
export const buildingFarDepth = bldDepth(true), buildingNearDepth = bldDepth(false);

export const waterMat = patch(lambert({}), {
  key: 'water',
  fColor: `
  vec3 V=normalize(vW-uCam); float dist=length(vW-uCam); vec2 p=vW.xz; float t=uTime;
  float a=vn(p*.22+vec2(t*.5,t*.3)), b=vn(p*.31-vec2(t*.4,-t*.35)), r=vn(p*.02+t*.02); float sp=smoothstep(.10,.0,abs(a-b))*smoothstep(.45,.7,r)*smoothstep(420.,40.,dist);
  vec3 N=normalize(vec3((a-b)*.16,1.,(vn(p*.27+9.-t*.4)-.5)*.16)*vec3(smoothstep(900.,60.,dist),1.,smoothstep(900.,60.,dist))); vec3 R=reflect(V,N); float fr=.06+.94*pow(1.-max(dot(-V,N),0.),4.);
  vec3 c=mix(lin(vec3(.17,.47,.56)),lin(vec3(.31,.63,.68)),r*.7); float ice=smoothstep(2600.,2300.,uSnow)*step(2600.,vW.y); c=mix(c,vec3(.72,.82,.9),ice*(.7+.3*r));
  diffuseColor.rgb=mix(c,vec3(.93,.98,.95),sp*.8*(1.-ice));
  vec3 rs=mix(uSkyB,uSkyA,clamp(R.y*1.6,0.,1.)); float gl=pow(max(dot(R,normalize(uSunD)),0.),260.)*3.;`,
  fPars: 'uniform vec3 uSunD,uMirP; uniform sampler2D uMir;', uniforms: { uSunD: U.uSunDir },
  fLight: 'gRough=1.; if(uMirP.z>-9e4&&abs(vW.y-uMirP.z)<1.2){ vec2 mu=gl_FragCoord.xy*uMirP.xy; mu.x=1.-mu.x; vec3 m=textureLod(uMir,clamp(mu+vec2(-N.x,N.z)*vec2(.10,.16)*smoothstep(1.,30.,dist),.002,.998),0.).rgb; rs=mix(rs,min(m,vec3(6.)),.96*(1.-ice*.8)); fr=mix(fr,1.,.10); } else if(uHQ>.5) rs=mix(rs,envAt(vec3(R.x,max(R.y,.02),R.z),1.),.8); reflectedLight.directDiffuse*=1.-fr*.8; reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*(1.-fr*.8)+rs*fr*.85+uSunCol*gl*vSun;',
});

// ---- vegetation --------------------------------------------------------------
const TREE_V = `attribute vec4 aT; attribute vec4 aC; attribute float aK; attribute vec2 aL; varying vec3 vTC; varying vec2 vL; varying float vK; uniform vec4 uLod; uniform vec3 uTreeO;`;
const treeBody = (far) => `
  float an=aC.a*6.2832, ca=cos(an), sa=sin(an); vec3 q=position*aT.w; q.xz=mat2(ca,-sa,sa,ca)*q.xz;
  vec3 tw=(modelMatrix*vec4(aT.xyz,1.)).xyz; float td=length((tw-uCamR).xz);
  float keep=step(uLod.x,td)*step(td,uLod.y); q*=keep;
  float gu0=uGust.z*(.35+1.3*gust((modelMatrix*vec4(aT.xyz,1.)).xz+uTreeO.xz)), sw=(sin(uTime*1.3+aT.x*.21+aT.z*.17)*.010+.008)*gu0*1.6*position.y*aT.w; q.x+=sw*position.y; transformed=aT.xyz+q; vK=aK; vTC=aC.rgb; vL=aL; if(aL.x>=0.) transformed+=vec3(sin(uTime*2.1+position.x*31.+aT.x),sin(uTime*1.7+position.z*37.),cos(uTime*1.9+position.y*29.+aT.z))*(.0018+.0038*gu0)*aT.w*(aL.x>.5?1.-aL.y:1.);`;
const TREE_F = (sp) => `
  float lf=1.; if(vL.x>=0.){ vec4 t=texture2D(uLeaf,vL); if(t.a<.42) discard; lf=.62+.70*t.r; }
  float id=fract(vTC.r*57.+vTC.g*131.), tw=vn(vW.xz*.9+vW.y*.7);
  // summer greens from blue shade to yellow light, one tree a little different from the next
  vec3 c; ${sp ? `vec3 dk=lin(mix(vec3(.13,.36,.19),vec3(.20,.42,.15),id)), lt=lin(mix(vec3(.47,.70,.20),vec3(.62,.76,.26),id)); c=mix(dk,lt,smoothstep(.10,.95,vK*.9+tw*.18));
  { float asp=step(vTC.r,.004); vec3 f1=lin(mix(vec3(.86,.42,.13),vec3(.98,.66,.12),id)), f2=lin(mix(vec3(.98,.74,.20),vec3(1.,.86,.34),id)); vec3 fall=mix(f1*.62,f2,smoothstep(.05,.95,vK+tw*.2-.08)); c=mix(c,fall,uAutumn*mix(.80*step(.35,fract(vTC.r*57.)),smoothstep(.1,.8,uAutumn),asp)); }` : `c=mix(lin(mix(vec3(.07,.22,.17),vec3(.09,.27,.15),id)),lin(mix(vec3(.30,.52,.24),vec3(.40,.60,.25),id)),smoothstep(.12,.95,vK*.95+tw*.15)); c=mix(c,dot(c,vec3(.3,.6,.1))*vec3(.62,1.02,.78),.22);`}
  c*=lf; if(vK<0.) c=lin(${sp ? 'vec3(.66,.58,.50)' : 'vec3(.40,.28,.21)'})*(.8+.4*vn(vec2(vW.y*3.,vW.x*9.+vW.z*9.)));
  float sn=smoothstep(-60.,260.,vW.y-uSnow); ${sp ? 'if(vK>=0.) c=mix(c,lin(vec3(.66,.59,.56))*(.62+.50*vK),sn*.88);' : ''} c=mix(c,vec3(.86,.89,.97),sn*${sp ? '.90*smoothstep(.36,.86,vK)' : '(.05+.80*smoothstep(.42,.75,vK))'});
  gThru=vK<0.?0.:${sp ? '.80' : '.45'}*(1.-sn*.6); gRough=.95; gSpec=.01; diffuseColor.rgb=c;`;
export const treeUniforms = { uCamR: { value: new THREE.Vector3() }, uTreeO: U.uOrg };
export function treeMaterial(sp, lod) {
  const opt = (rot) => ({
    key: 'tree' + sp + (rot ? 'd' : ''), vPars: TREE_V + 'uniform vec3 uCamR;', vBody: treeBody(), castAt: '(modelMatrix*vec4(aT.xyz,1.)).xyz+uOrg', uniforms: { uLod: { value: lod }, ...treeUniforms, ...LEAF },
    vNormal: 'float a0=aC.a*6.2832; objectNormal.xz=mat2(cos(a0),-sin(a0),sin(a0),cos(a0))*objectNormal.xz;',
    fPars: 'varying vec3 vTC; varying float vK; varying vec2 vL; uniform sampler2D uLeaf;', fNormal: 'if(vL.x>=0.) normal*=faceDirection;', fColor: TREE_F(sp),
  });
  const m = patch(lambert({ side: THREE.DoubleSide }), opt());
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  d.onBeforeCompile = (s) => { Object.assign(s.uniforms, U, { uLod: { value: lod } }, treeUniforms, LEAF); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vL; uniform sampler2D uLeaf;').replace('#include <map_fragment>', 'if(vL.x>=0.&&texture2D(uLeaf,vL).a<.42) discard;'); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;' + LAND + TREE_V + 'uniform vec3 uCamR;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + treeBody()); };
  d.customProgramCacheKey = () => 'treedepth';
  return [m, d];
}

export const fallenTree = (sp) => patch(lambert({ side: THREE.DoubleSide }), { key: 'log' + sp, uniforms: LEAF, vPars: 'attribute vec3 aC; attribute float aK; attribute vec2 aL; varying vec3 vTC; varying float vK; varying vec2 vL;', vBody: 'vK=aK; vTC=aC; vL=aL;', fPars: 'varying vec3 vTC; varying float vK; varying vec2 vL; uniform sampler2D uLeaf;', fNormal: 'if(vL.x>=0.) normal*=faceDirection;', fColor: TREE_F(sp) }); // the same tree, lying down

export const grassMat = patch(lambert({ side: THREE.DoubleSide }), {
  key: 'grass', noCast: true,
  vPars: `attribute vec4 aG; uniform sampler2D uGrass; uniform vec3 uGrassO; varying float vT,vGs; varying vec3 vGC, vGr; ${GROUND_V}`,
  vNormal: 'objectNormal=vec3(0.,1.,0.);',
  vBody: `
  const float SP=96.; vec2 c=uFocus.xz, w=aG.xy*SP; w+=floor((c-w)/SP+.5)*SP; // world position that wraps around the player
  vec2 gu=(w-uGrassO.xy)/128.; vec4 g=texture2D(uGrass,gu); if(gu.x<0.||gu.y<0.||gu.x>1.||gu.y>1.) g.g=0.; float d=length(w-c), k=g.g*smoothstep(46.,30.,d)*step(aG.w,g.g*1.2);
  float an=aG.z*6.2832; vec3 q=position*vec3(1.,.6+aG.w*.8,1.)*k; q.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*q.xz;
  float gs=gust(w), wv=(.25+gs*1.15)*(.45+.65*uGust.z)+sin(uTime*(2.+uGust.z)+w.x*.5+w.y*.3)*.10*uGust.z; q.xz+=vec2(.8,.6)*wv*position.y*position.y*.62*k; q.y*=1.-.22*min(wv,1.4)*position.y; vGs=gs*uGust.z;
  vec2 away=w-c; float pr=smoothstep(3.2,.6,length(away)); q.y*=1.-.75*pr; q.xz+=normalize(away+.001)*pr*position.y*.5;
  transformed=vec3(w.x-uOrg.x,g.r+(uGrassO.z-uOrg.y),w.y-uOrg.z)+q; vT=position.y; vGC=vec3(g.b,vn(w*.05),aG.w); vGr=ground(w);`,
  fPars: 'varying float vT,vGs; varying vec3 vGC, vGr;',
  fNormal: 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);',
  fColor: `float l=dot(vGr,vec3(.3,.6,.1)); vec3 b=mix(vGr*1.18,l*vec3(1.9,1.5,.42),(1.-vGC.x)*(.10+.35*uAutumn)*vGC.y); float fh=fract(vGC.z*917.3), fl=step(.90,fh)*step(.86,vT)*smoothstep(.45,.6,vGC.y+.12);
  b=mix(b,vec3(.8,.83,.9),.75*smoothstep(-60.,160.,vW.y-uSnow)); gThru=.25+.95*vT; gRough=.86; gSpec=.02; b*=(.62+.70*vT)*(.9+.2*vGC.z)*(1.+(vGs-.35)*.55*vT); gRough=.7; if(fl>0.){ float q=fract(fh*37.); b=mix(b,q<.4?vec3(.95,.93,.86):q<.65?vec3(.98,.76,.12):q<.85?vec3(.55,.38,.86):vec3(.95,.36,.42),1.-smoothstep(-60.,60.,vW.y-uSnow)); gThru=.3; } diffuseColor.rgb=b;`,
});
// Red sandstone: layers that dip towards the plains, faceted by the light, with dark streaks down the cliffs
export const rockMat = patch(lambert({}), {
  key: 'rock', vPars: 'varying vec3 vNw;', vNormal: 'vNw=objectNormal;', fPars: 'varying vec3 vNw; vec3 strat(float i){ float h=h21(vec2(i,7.3)), g=h21(vec2(i,3.1)); return mix(vec3(.61,.27,.18),vec3(.88,.50,.33),h)*(.93+.12*g); }',
  fNormal: 'vec3 fN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); normal=normalize(mix(normal,fN*(dot(fN,normal)<0.?-1.:1.),.62));',
  fColor: `
  float dist=length(vW-uCam), up=normalize(vNw).y, n1=vn(vW.xz*.33), n2=vn(vW.xz*.021), near=smoothstep(900.,80.,dist); float c=(vW.y+vW.x*.5+vn(vW.xz*.035)*7.+n1*1.1*near)/5.2, i=floor(c), k=c-i, w=clamp(fwidth(c)*1.5,.10,1.);
  vec3 tc=lin(mix(strat(i),strat(i+1.),smoothstep(1.-w,1.,k))); tc=mix(tc,lin(vec3(.76,.40,.27)),smoothstep(.5,2.,fwidth(c))*.8+.12);
  float cl=smoothstep(.72,.35,up); tc*=1.-.22*cl*smoothstep(.45,.85,vn(vec2(vW.x+vW.z,vW.z-vW.x)*.16+vec2(vW.y*.02)))*near; tc*=1.-.30*near*cl*smoothstep(.12,.0,abs(k-.5)*.6)*step(.45,h21(vec2(i,9.)));
  tc=mix(tc,lin(vec3(.62,.60,.36)),smoothstep(.86,.97,up)*smoothstep(.52,.70,vn(vW.xz*.09))*.75); tc*=1.+(n1-.5)*.12*near;
  float sl=uSnow+(vn(vW.xz*.004)-.5)*420.+(n1-.5)*40.; tc=mix(tc,vec3(.86,.89,.97),smoothstep(-90.,170.,vW.y-sl)*smoothstep(.62,.86,up+(n1-.5)*.14)); if(uHQ>.5){ float f1=smoothstep(170.,30.,dist); vec3 nw=normalize(vNw); vec2 a=sideMap(nw,2.,8.,.8*f1), b=sideMap(nw,2.,64.,.5); tc*=mix(1.,.60+.8*(a.y*.6*f1+.3*(1.-f1)+b.y*.4),.7); gRough=mix(.9,a.x,f1); } diffuseColor.rgb=tc;`,
});
export const propMat = patch(lambert({ vertexColors: true }), { key: 'prop', fColor: 'gRough=.62; gSpec=.04; diffuseColor.rgb=lin(vColor.rgb);' });
