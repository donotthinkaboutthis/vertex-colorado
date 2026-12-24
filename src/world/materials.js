import * as THREE from 'three';
// Uniforms every world material shares.
export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(.5, .3, .5) }, uSnow: { value: 3650 }, uAutumn: { value: .5 }, uNight: { value: 0 },
  uOrg: { value: new THREE.Vector3() }, uHeight: { value: null }, uCast: { value: 1 }, uCam: { value: new THREE.Vector3() }, uSkyA: { value: new THREE.Color() }, uSkyB: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
  uFocus: { value: new THREE.Vector3() }, uGrass: { value: null }, uGrassO: { value: new THREE.Vector3() },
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
const COMMON = `uniform float uTime,uSnow,uAutumn,uNight; uniform vec3 uOrg,uCam,uSunCol,uSkyA,uSkyB,uFocus;`;

export function patch(mat, o) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}${NOISE}${CAST}\nvarying float vSun; varying vec3 vW; ${o.vPars || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.vNormal || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vBody || ''}\n{ vW=(modelMatrix*vec4(transformed,1.)).xyz+uOrg; vSun=${o.noCast ? '1.' : (o.castAt ? `sunVis(${o.castAt})` : 'sunVis(vW)')}; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}${NOISE}\nvarying float vSun; varying vec3 vW; ${o.fPars || ''}`)
      .replace('#include <color_fragment>', o.fColor || '#include <color_fragment>')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n${o.fNormal || ''}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=${o.sunK || 'vSun'};`))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${o.fLight || ''}`)
      .replace('#include <emissivemap_fragment>', o.fEmissive || '');
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}
const lambert = (p) => new THREE.MeshLambertMaterial(p);

export const terrainMat = patch(lambert({ vertexColors: true }), {
  key: 'terrain',
  fColor: `
  vec4 vc=vColor; if(any(lessThan(vc,vec4(-.01)))||any(greaterThan(vc,vec4(.95,.95,.95,1.01)))) vc=vec4(.52,.48,.36,.4); // slivers in the distance can overshoot
  vec3 tc=lin(vc.rgb); float sea=vc.a, dist=length(vW-uCam);
  float n1=vn(vW.xz*.33), n2=vn(vW.xz*.021);
  tc*=1.+(n1-.5)*.16*smoothstep(700.,60.,dist)+(n2-.5)*.18;
  vec3 gold=vec3(dot(tc,vec3(.3,.6,.1)))*vec3(1.9,1.12,.36); tc=mix(tc,gold,sea*uAutumn*(.55+.45*n2));
  float up=normalize(vNw).y;
  float sl=uSnow+(vn(vW.xz*.004)-.5)*420.+(n1-.5)*40.;
  float snow=smoothstep(-90.,170.,vW.y-sl)*smoothstep(.62,.86,up+(n1-.5)*.14);
  tc=mix(tc,vec3(.86,.89,.97),snow);
  diffuseColor.rgb=tc;`,
  vPars: 'varying vec3 vNw;', vNormal: 'vNw=objectNormal;', fPars: 'varying vec3 vNw;',
});

export const roadMat = patch(lambert({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.FrontSide }), {
  key: 'road',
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
  else if(k<11.5||(k>13.5&&k<14.5)){ float f=vn(vec2(u*.9,v*.35-uTime*1.4))*.6+vn(vec2(u*2.4,v*.9-uTime*2.3))*.4; c=mix(lin(vec3(.16,.62,.66)),lin(vec3(.42,.86,.82)),f); c=mix(c,vec3(.95),smoothstep(.70,.80,f)); float ice=smoothstep(2700.,2350.,uSnow)*smoothstep(-100.,200.,vW.y-uSnow); c=mix(c,mix(vec3(.62,.74,.84),vec3(.84,.88,.96),smoothstep(.35,.6,f)),ice*.95); }
  else if(k<13.5){ c=asphalt*.95*grit; if(k<12.5) c=mix(c,white,max(ln(u,0.,.9)*dash(v,36.,60.),ln(abs(u),hw-2.,.9))*smoothstep(4000.,900.,dist)); else c=mix(c,yel,ln(u,0.,.3)*fade); }
  else if(k<15.5) c=lin(vec3(.74,.69,.63))*(.96+.08*vn(vW.xz*.8))*(1.-.12*ln(fract(v/3.),.5,.02)*fade);
  else if(k<16.5) c=lin(vec3(.72,.67,.61))*grit;
  else if(k<17.5){ c=lin(vec3(.80,.74,.64)); if(vA.z>50.){ float l=smoothstep(.5,.35,abs(abs(u)-hw*0.-2.6)); glowT=l*step(.25,fract(v/9.)); } else { c*=vA.z<1.4?.55:1.; } glowT+=.16; }
  else c=lin(vec3(.62,.60,.58));
  diffuseColor.rgb=c;`,
  fLight: 'reflectedLight.indirectDiffuse+=lin(vec3(1.,.82,.55))*glowT*1.6; ', sunK: '(vB.x>16.5&&vB.x<17.5?0.:vSun)',
});

export const buildingMat = patch(lambert({}), {
  key: 'building',
  vPars: 'attribute vec3 aA; attribute vec4 aB; varying vec3 vA; flat varying vec4 vB; varying vec3 vNw;', vBody: 'vA=aA; vB=aB;',
  vNormal: 'vNw=objectNormal;', fPars: 'varying vec3 vA; flat varying vec4 vB; varying vec3 vNw; vec3 emi;',
  fColor: `
  vec3 c=lin(vB.rgb/255.); float ty=floor(vB.a+.5), u=vA.x, h=vA.y, sd=vA.z; emi=vec3(0.);
  float snow=smoothstep(0.,160.,vW.y-uSnow)*smoothstep(.5,.75,vNw.y);
  if(ty>.5&&ty<5.5){
    float fw=ty<1.5?3.1:ty<2.5?3.4:ty<3.5?1.9:ty<4.5?9.:7., fh=ty<1.5?2.9:ty<2.5?3.5:ty<3.5?3.7:ty<4.5?6.:3.; vec2 g=vec2(u/fw+sd*.37,(h-(ty<1.5?.9:.4))/fh), id=floor(g), f=fract(g);
    vec4 r=ty<1.5?vec4(.32,.68,.30,.74):ty<2.5?vec4(.2,.8,.24,.78):ty<3.5?vec4(.06,.94,.10,.90):ty<4.5?vec4(.35,.65,.62,.8):vec4(0.,1.,.35,.8);
    vec2 a=fwidth(g)+1e-4; float w=smoothstep(r.x-a.x,r.x+a.x,f.x)*smoothstep(r.y+a.x,r.y-a.x,f.x)*smoothstep(r.z-a.y,r.z+a.y,f.y)*smoothstep(r.w+a.y,r.w-a.y,f.y);
    float area=(r.y-r.x)*(r.w-r.z), far=clamp(max(a.x,a.y)*1.3-.3,0.,1.); w=mix(w,area,far); if(id.y<0.) w=0.;
    float rn=h21(id+floor(sd*7.)), lit=step(.62,rn)*(.5+.5*fract(rn*17.)); lit=mix(lit,.2,far);
    vec3 glass=ty>2.5&&ty<3.5?mix(uSkyB,uSkyA,.5)*.55+c*.25:lin(vec3(.20,.26,.32))+uSkyB*.12;
    if(ty>2.5&&ty<3.5) c*=.8; if(ty<1.5||ty>1.5&&ty<2.5) c*=1.-.1*step(h,.8);
    c=mix(c,glass,w*(ty>4.5?.6:.92)); emi=mix(vec3(1.,.62,.28),vec3(1.,.85,.6),fract(rn*31.))*w*lit*uNight*1.5;
    if(ty>1.5&&ty<2.5&&h<3.8&&h>.5) emi+=vec3(1.,.7,.4)*w*uNight*.5;
  }
  c=mix(c,vec3(.86,.89,.97),snow); diffuseColor.rgb=c;`,
  fLight: 'reflectedLight.indirectDiffuse+=emi;',
});

export const waterMat = patch(lambert({}), {
  key: 'water',
  fColor: `
  vec3 V=normalize(vW-uCam); float dist=length(vW-uCam); vec2 p=vW.xz; float t=uTime;
  float a=vn(p*.22+vec2(t*.5,t*.3)), b=vn(p*.31-vec2(t*.4,-t*.35)), r=vn(p*.02+t*.02); float sp=smoothstep(.10,.0,abs(a-b))*smoothstep(.45,.7,r)*smoothstep(420.,40.,dist);
  vec3 N=normalize(vec3((a-b)*.16,1.,(vn(p*.27+9.-t*.4)-.5)*.16)*vec3(smoothstep(900.,60.,dist),1.,smoothstep(900.,60.,dist))); vec3 R=reflect(V,N); float fr=.06+.94*pow(1.-max(dot(-V,N),0.),4.);
  vec3 c=mix(lin(vec3(.12,.60,.64)),lin(vec3(.30,.82,.80)),r*.7); float ice=smoothstep(2600.,2300.,uSnow)*step(2600.,vW.y); c=mix(c,vec3(.72,.82,.9),ice*(.7+.3*r));
  diffuseColor.rgb=mix(c,vec3(.93,.98,.95),sp*.8*(1.-ice));
  vec3 rs=mix(uSkyB,uSkyA,clamp(R.y*1.6,0.,1.)); float gl=pow(max(dot(R,normalize(uSunD)),0.),260.)*3.;`,
  fPars: 'uniform vec3 uSunD;', uniforms: { uSunD: U.uSunDir },
  fLight: 'reflectedLight.directDiffuse*=1.-fr*.8; reflectedLight.indirectDiffuse=reflectedLight.indirectDiffuse*(1.-fr*.8)+rs*fr*.85+uSunCol*gl*vSun;',
});

// ---- vegetation --------------------------------------------------------------
const TREE_V = `attribute vec4 aT; attribute vec4 aC; attribute float aK; varying vec3 vTC; varying float vK; uniform vec4 uLod;`;
const treeBody = (far) => `
  float an=aC.a*6.2832, ca=cos(an), sa=sin(an); vec3 q=position*aT.w; q.xz=mat2(ca,-sa,sa,ca)*q.xz;
  vec3 tw=(modelMatrix*vec4(aT.xyz,1.)).xyz; float td=length((tw-uCamR).xz);
  float keep=step(uLod.x,td)*step(td,uLod.y); q*=keep;
  float sw=sin(uTime*1.3+aT.x*.21+aT.z*.17)*.012*position.y*aT.w; q.x+=sw*position.y; transformed=aT.xyz+q; vK=aK; vTC=aC.rgb;`;
const TREE_F = (sp) => `
  vec3 c=lin(vTC*(.86+.62*vK))*vec3(1.12,1.,.9); ${sp ? `if(vTC.r<.004){ float g=.75+.5*vTC.g; vec3 grn=lin(vec3(.52,.62,.27)*g), gld=lin(vec3(.98,.70,.16)*g); c=mix(grn,gld,smoothstep(.1,.8,uAutumn))*(.7+.45*vK); }
  else { vec3 fall=mix(lin(vec3(.86,.48,.18)),lin(vec3(.90,.68,.24)),fract(vTC.g*41.)); c=mix(c,fall*(.7+.5*vK),uAutumn*.75*step(.35,fract(vTC.r*57.))); }` : ''}
  if(vK<0.) c=lin(${sp ? 'vec3(.78,.74,.66)' : 'vec3(.36,.26,.20)'});
  float sn=smoothstep(-60.,260.,vW.y-uSnow); c=mix(c,vec3(.86,.89,.97),sn*${sp ? '.55' : '(.25+.6*smoothstep(.25,.9,vK))'});
  diffuseColor.rgb=c;`;
export const treeUniforms = { uCamR: { value: new THREE.Vector3() } };
export function treeMaterial(sp, lod) {
  const opt = (rot) => ({
    key: 'tree' + sp + (rot ? 'd' : ''), vPars: TREE_V + 'uniform vec3 uCamR;', vBody: treeBody(), castAt: '(modelMatrix*vec4(aT.xyz,1.)).xyz+uOrg', uniforms: { uLod: { value: lod }, ...treeUniforms },
    vNormal: 'float a0=aC.a*6.2832; objectNormal.xz=mat2(cos(a0),-sin(a0),sin(a0),cos(a0))*objectNormal.xz;',
    fPars: 'varying vec3 vTC; varying float vK;', fColor: TREE_F(sp),
  });
  const m = patch(lambert({ side: sp ? THREE.FrontSide : THREE.DoubleSide }), opt());
  const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  d.onBeforeCompile = (s) => { Object.assign(s.uniforms, U, { uLod: { value: lod } }, treeUniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;' + TREE_V + 'uniform vec3 uCamR;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + treeBody()); };
  d.customProgramCacheKey = () => 'treedepth';
  return [m, d];
}

export const grassMat = patch(lambert({ side: THREE.DoubleSide }), {
  key: 'grass', noCast: true,
  vPars: `attribute vec4 aG; uniform sampler2D uGrass; uniform vec3 uGrassO; varying float vT; varying vec3 vGC;`,
  vNormal: 'objectNormal=vec3(0.,1.,0.);',
  vBody: `
  const float SP=96.; vec2 c=uFocus.xz, w=aG.xy*SP; w+=floor((c-w)/SP+.5)*SP; // world position that wraps around the player
  vec2 gu=(w-uGrassO.xy)/128.; vec4 g=texture2D(uGrass,gu); if(gu.x<0.||gu.y<0.||gu.x>1.||gu.y>1.) g.g=0.; float d=length(w-c), k=g.g*smoothstep(46.,30.,d)*step(aG.w,g.g*1.2);
  float an=aG.z*6.2832; vec3 q=position*vec3(1.,.6+aG.w*.8,1.)*k; q.xz=mat2(cos(an),-sin(an),sin(an),cos(an))*q.xz;
  float wv=vn(w*.07+uTime*.55)*.8+sin(uTime*2.+w.x*.5)*.12; q.xz+=vec2(.8,.45)*wv*position.y*position.y*.5*k;
  vec2 away=w-c; float pr=smoothstep(3.2,.6,length(away)); q.y*=1.-.75*pr; q.xz+=normalize(away+.001)*pr*position.y*.5;
  transformed=vec3(w.x-uOrg.x,g.r+(uGrassO.z-uOrg.y),w.y-uOrg.z)+q; vT=position.y; vGC=vec3(g.b,vn(w*.05),aG.w);`,
  fPars: 'varying float vT; varying vec3 vGC;',
  fNormal: 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);',
  fColor: `vec3 a=mix(lin(vec3(.52,.52,.24)),lin(vec3(.80,.66,.30)),vGC.y), b=mix(a,lin(vec3(.92,.62,.24)),uAutumn*.8); b=mix(b,lin(vec3(.44,.58,.24)),vGC.x);
  b=mix(b,vec3(.8,.83,.9),.75*smoothstep(-60.,160.,vW.y-uSnow)); diffuseColor.rgb=b*(.42+.85*vT)*(.85+.3*vGC.z);`,
});
export const propMat = patch(lambert({ vertexColors: true }), { key: 'prop', fColor: 'diffuseColor.rgb=lin(vColor.rgb);' });
