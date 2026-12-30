import * as THREE from 'three';
import { S } from './sky.js';
import { U } from '../world/materials.js';
import { Env } from './env.js';
import { Clouds, DOME, DOME_AT } from './clouds.js';
import { AIR, HAZE } from './air.js';
const _s = new THREE.Vector4(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _p = new THREE.Plane();
// Looks for the color grade: saturation, contrast, tint of the shadows, tint of the highlights, gain. vib: how much colours that are already strong are held back
export const GRADES = [
  { name: 'Painted frontier', sat: 1.26, vib: .34, con: .40, shade: [-.002, .010, .034], light: [.026, .012, -.010], gain: [1.02, 1.01, .99] },
  { name: 'Hand painted', sat: 1.20, con: .16, shade: [.022, .018, .050], light: [.020, .014, -.004], gain: [1.02, 1.02, 1] },
  { name: 'Golden hour', sat: 1.14, con: .30, shade: [.022, .004, .024], light: [.055, .018, -.045], gain: [1.05, 1, .92] },
  { name: 'Blockbuster', sat: 1.12, con: .52, shade: [-.020, .012, .038], light: [.050, .010, -.040], gain: [1.02, 1, .99] },
  { name: 'Alpine crisp', sat: 1.24, con: .42, shade: [-.004, .004, .022], light: [-.006, .004, .014], gain: [.98, 1, 1.04] },
  { name: 'Old film', sat: .72, con: .14, shade: [.058, .040, .046], light: [.030, .012, -.030], gain: [.97, .94, .86], grain: .045 },
];
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
export const NOISE = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }`;
const N = NOISE;
// What the sky looks like in one direction, and the cloud sheet at 5400 m (colour and cover)
export const SKY = `
    vec3 skyCol(vec3 rd){ float h=max(rd.y,0.); float s=max(dot(rd,uSunD),0.); vec3 hz=mix(uHor,uSunC,pow(s,3.)*.85); vec3 c=mix(hz,uZen,1.-exp(-h*3.6)); c+=uSunC*pow(s,24.)*.35*(1.-uNight); return c; }
    vec4 cloud(vec3 rd,float dy){ float ct=(5400.-uCam.y)/dy; vec2 q=(uCam.xz+rd.xz*ct)/5200.+uTime*.0016; float n=fbm(q+fbm(q*.6)*.7), dn=smoothstep(1.-uCloud,1.-uCloud+.34,n), n2=fbm(q+uSunD.xz*.10), lit=clamp(.55+(n-n2)*3.2,0.,1.2); vec3 cc=mix(mix(uHor,uZen,.45),mix(uSunC,vec3(1.),.35)*1.12,lit); cc=mix(cc,uHor*.5,uNight*.6); return vec4(cc,dn); }`;
// Shared by everything in the effects layer: haze by distance, and how far the scene behind a pixel is
export const FXV = `uniform vec3 uCam,uZen,uHor,uSunC,uSunD; uniform float uFog,uNight,uTun; varying float vZ; ${HAZE}
vec4 haze(vec3 w){ float t=max(length(w),.01); return airTo(w/t,t,1.); }`;
export const FXF = `uniform sampler2D tD; uniform vec3 uRev; uniform vec2 uPx; varying float vZ;
float gap(){ float d=texture2D(tD,gl_FragCoord.xy*uPx).r; bool sky=uRev.x>.5?d<=0.:d>=1.; float n=uRev.x>.5?d:d*2.-1.; return (sky?1e7:uRev.z/(n+uRev.y))-vZ; }`;
export class Post {
  constructor(renderer) {
    this.r = renderer; const v = (x) => ({ value: x });
    this.comp = mat(`varying vec2 vUv; uniform sampler2D tC,tD; uniform mat4 uInvV; uniform vec4 uProj; uniform vec3 uRev; uniform vec3 uCam,uSunD,uMoon,uZen,uHor,uSunC,uKey; uniform float uTime,uNight,uFog,uCloud,uTun; uniform sampler2D tX; uniform vec4 uObl; uniform vec2 uPx; uniform vec3 uFx,uCamR; uniform mat4 uBox; uniform float uNear; uniform float uVeil; ${N} ${SKY} ${DOME_AT} ${HAZE}
    // ambient occlusion and light shafts were worked out at half size, spread them without crossing edges
    vec2 aux(float z){ vec2 p=vUv/uPx-.5, i=floor(p), f=p-i; vec2 s=vec2(0.); float w=1e-5; for(int k=0;k<4;k++){ vec2 o=vec2(k&1,k>>1); vec3 x=texture2D(tX,(i+o+.5)*uPx).rgb; float q=(o.x>.5?f.x:1.-f.x)*(o.y>.5?f.y:1.-f.y)+.01; q/=.001+abs(x.b-z)/z; s+=x.rg*q; w+=q; } return s/w; }
    void main(){
      vec4 tc=texture2D(tC,vUv); float cov=clamp(tc.a,0.,1.); vec3 col=clamp(tc.rgb,0.,40.); if(!(col.r+col.g+col.b<200.)) col=vec3(0.); float d=texture2D(tD,vUv).r; vec2 nd=vUv*2.-1.; vec3 vr=vec3((nd.x+uProj.z)/uProj.x,(nd.y+uProj.w)/uProj.y,-1.); float vl=length(vr); vec3 rd=normalize((uInvV*vec4(vr,0.)).xyz);
      bool sky=uRev.x>.5?d<=0.:d>=1.; float ndc=uRev.x>.5?d:d*2.-1.; float vz=sky?6e4:uObl.w!=0.?uObl.w/(1.-d-dot(uObl.xyz,vr)):uRev.z/(ndc+uRev.y), t=sky?4e5:vz*vl; vec2 ax=uFx.z>.5?aux(min(vz,6e4)):vec2(1.,0.);
      vec3 sc=skyCol(rd), front=col; // smoke and flames in front of open sky keep their own cover
      if(!sky){ float lm=dot(col,vec3(.3,.6,.1)); float oc=mix(1.,ax.x,uFx.x*mix(1.,.55,smoothstep(.35,1.1,lm))); col*=mix(vec3(oc),pow(vec3(oc),vec3(1.12,1.02,.84)),.8); col+=sc*(1.-cov); } else { col=sc; float s=dot(rd,uSunD); float disc=smoothstep(.99955,.99972,s); col+=uSunC*(disc*14.+pow(max(s,0.),900.)*2.2)*(1.-uNight*.9);
        if(uNight>.01){ float m=dot(rd,uMoon); col+=vec3(.75,.85,1.)*(smoothstep(.99985,.9999,m)*3.+pow(max(m,0.),700.)*.25)*uNight; vec2 sp=rd.xz/(abs(rd.y)+.35)*210.; vec2 id=floor(sp); float st=h21(id); vec2 f=fract(sp)-.5; float mw=fbm(rd.xz/(abs(rd.y)+.3)*3.+4.); col+=vec3(.9,.95,1.)*step(.985-.02*mw,st)*smoothstep(.28,.0,length(f))*(.4+1.6*fract(st*913.))*uNight*smoothstep(.0,.2,rd.y); col+=vec3(.12,.14,.24)*pow(mw,3.)*uNight*smoothstep(.05,.5,rd.y); } }
      float open=sky?1.-cov:1.;
      // clouds first, then the air in front of them
      if(sky){ if(rd.y>.01){ vec2 q=(uCam.xz+rd.xz*(7000./(rd.y+.06)))/vec2(52000.,17000.)+uTime*.00012; float w=textureLod(uNz,q,0.).r*.6+textureLod(uNz,q*2.7+.4,0.).g*.4; col+=mix(uHor,uSunC,.45)*smoothstep(.56,.98,w)*.20*smoothstep(.02,.22,rd.y)*(1.-uNight*.85); } // high feathery ice clouds
        if(uCloud>0.){ vec4 k=dome(rd); col=col*(1.-k.a)+k.rgb*mix(vec3(1.),vec3(.40,.46,.56),uVeil); } if(uVeil>.004){ float h=max(rd.y,0.); vec2 q=(uCam.xz+rd.xz*(1500./(h+.09)))/15000.+uTime*.0011; float w=textureLod(uNz,q,0.).r*.62+textureLod(uNz,q*3.3+.1,0.).g*.38; col=mix(col,mix(uZen*.26+uHor*.12,uHor*.70,w*w*.75+.22*(1.-h)*(1.-h)),uVeil*(.72+.28*smoothstep(.2,.6,w))); } }
      vec4 fc=airTo(rd,t,sky?.35:1.); col=mix(col,fc.rgb,fc.a);
      if(uFx.z>.5&&uFx.y>0.){ float s=max(dot(rd,uSunD),0.); float s2=s*s, s8=s2*s2*s2*s2; col+=uSunC*ax.y*uFx.y*(s8*1.15+s2*.26+.03); }
      if(sky) col=col*open+front;
      float mk=1.; if(!sky){ if(t<uNear) mk=0.; vec3 q=(uBox*vec4(uCamR+rd*t,1.)).xyz; if(max(abs(q.x),max(abs(q.y),abs(q.z)))<1.) mk=0.; } gl_FragColor=vec4(col,mk); }`,
      { tC: v(null), tD: v(null), uInvV: v(new THREE.Matrix4()), uProj: v(new THREE.Vector4()), uRev: v(new THREE.Vector3()), uCam: v(new THREE.Vector3()), uSunD: v(S.dir), uMoon: v(new THREE.Vector3(-.45, .62, .5).normalize()), uZen: v(S.zen), uHor: v(S.hor), uSunC: v(S.sun), uKey: v(S.key), uTime: U.uTime, uNight: U.uNight, uFog: v(1 / 17000), uCloud: v(.47), uTun: v(0), tX: v(null), uObl: v(new THREE.Vector4(0, 0, 0, 0)), uPx: v(new THREE.Vector2()), uFx: v(new THREE.Vector3(1, .5, 0)), uCamR: v(new THREE.Vector3()), uBox: v(new THREE.Matrix4().makeScale(0, 0, 0)), uNear: v(0), uVeil: v(0), uNz: AIR.uNz, uMist: AIR.uMist, ...DOME }); this.comp.uniforms.uBox.value.elements[12] = 9;
    const cu = this.comp.uniforms;
    // half size: how much of the sky each spot can see, and how much sun hangs in the air in front of it
    this.aux = mat(`varying vec2 vUv; uniform sampler2D tD,uShB; uniform mat4 uInvV,uShM; uniform vec4 uProj,uShS; uniform vec3 uRev,uCamR; uniform vec2 uPx; uniform float uVol;
    float dz(vec2 u){ float d=texture2D(tD,u).r; if(uRev.x>.5?d<=0.:d>=1.) return 6e4; return uRev.z/((uRev.x>.5?d:d*2.-1.)+uRev.y); } vec3 vp(vec2 u){ u=(floor(u/uPx)+.5)*uPx; return vec3((u*2.-1.+uProj.zw)/uProj.xy,-1.)*dz(u); }
    void main(){ vec2 u0=(floor(gl_FragCoord.xy)*2.+.5)*uPx; vec3 P=vp(u0); float z=-P.z, ao=1., ph=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(z<900.){ vec3 a=vp(u0+vec2(uPx.x,0.))-P, b=P-vp(u0-vec2(uPx.x,0.)), c=vp(u0+vec2(0.,uPx.y))-P, e=P-vp(u0-vec2(0.,uPx.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e)); float r=clamp(.45+z*.022,.45,6.); vec2 sr=min(r*uProj.xy*.5/z,vec2(.16)); float o=0.;
        for(int i=0;i<10;i++){ float k=(float(i)+.5)/10., t=float(i)*2.3999632+ph*6.2831853; vec3 q=vp(u0+vec2(cos(t),sin(t))*sr*mix(k,sqrt(k),.5))-P; float d2=dot(q,q), l=max(0.,1.-d2/(r*r)); o+=max(0.,dot(q,n)-.004*z-.02*r)/sqrt(d2+1e-5)*l; }
        ao=mix(pow(clamp(1.-o*.36,0.,1.),1.35),1.,smoothstep(500.,900.,z)); }
      float vo=0.; if(uVol>0.&&uShS.z>.5){ vec3 vr=vec3((u0*2.-1.+uProj.zw)/uProj.xy,-1.); float vl=length(vr), T=min(z*vl,150.); vec3 rd=(uInvV*vec4(vr/vl,0.)).xyz; float st=T/14.; for(int i=0;i<14;i++){ float s=(float(i)+ph)*st; vec3 q=(uShM*vec4(uCamR+rd*s,1.)).xyz; float v=1.; if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.) v=step(textureLod(uShB,q.xy,0.).r-q.z,.0004); vo+=v*exp(-s*.012); } vo*=st*.0105; }
      gl_FragColor=vec4(ao,vo,min(z,6e4),1.); }`, { tD: v(null), uShB: U.uShB, uShM: U.uShM, uShS: U.uShS, uInvV: cu.uInvV, uProj: cu.uProj, uRev: cu.uRev, uCamR: cu.uCamR, uPx: v(new THREE.Vector2()), uVol: v(1) });
    this.soft = mat(`varying vec2 vUv; uniform sampler2D tX; uniform vec2 uD; void main(){ vec3 c=texture2D(tX,vUv).rgb; vec2 s=c.rg; float w=1.; for(int i=-3;i<4;i++){ if(i==0) continue; vec3 x=texture2D(tX,vUv+uD*float(i)).rgb; float k=(1.-abs(float(i))*.2)*step(abs(x.b-c.b),.04*c.b+.04); s+=x.rg*k; w+=k; } gl_FragColor=vec4(s/w,c.b,1.); }`, { tX: v(null), uD: v(new THREE.Vector2()) });
    this.lift = mat(`uniform sampler2D tS; void main(){ ivec2 p=ivec2(gl_FragCoord.xy)*SHK; float d=0.; for(int y=0;y<SHK;y+=1) for(int x=0;x<SHK;x+=1) d=max(d,texelFetch(tS,p+ivec2(x,y),0).r); gl_FragColor=vec4(d,0.,0.,1.); }`, { tS: v(null) }); this.lift.defines = { SHK: 4 }; this.sh = new THREE.WebGLRenderTarget(512, 512, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }); U.uShB.value = this.sh.texture; this.hq = true; this.blur = true; this.pv = new THREE.Matrix4(); this.pc = new THREE.Vector3(1e9, 0, 0); this.grade(0);
    this.down = mat(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uT; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*uPx; vec3 s=min(texture2D(tC,vUv+o).rgb,vec3(12.)); c+=s; } c*=.25; if(uT>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uT,uT+1.1,l); } gl_FragColor=vec4(c,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()), uT: v(0) });
    this.up = mat(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec3 c=texture2D(tC,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*uPx; c+=texture2D(tC,vUv+o).rgb*2.; } c+=texture2D(tC,vUv+vec2(uPx.x*1.5,0.)).rgb+texture2D(tC,vUv-vec2(uPx.x*1.5,0.)).rgb+texture2D(tC,vUv+vec2(0.,uPx.y*1.5)).rgb+texture2D(tC,vUv-vec2(0.,uPx.y*1.5)).rgb; gl_FragColor=vec4(c/16.,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()) }); this.up.blending = THREE.AdditiveBlending;
    this.fin = mat(`varying vec2 vUv; uniform sampler2D tC,tB; uniform vec2 uPx; uniform float uEx,uTime,uBoost,uNight,uAA,uHurt,uMB,uCon,uSat,uVib,uGrain; uniform sampler2D tD; uniform mat4 uInvV,uPV; uniform vec4 uProj; uniform vec3 uRev,uMove,uShade,uLight,uGain; ${N}
    vec3 tone(vec3 x){ x*=uEx*1.62; x=max(x,0.); vec3 a=x*(1.+x/9.)/(1.+x*.82); return pow(clamp(a,0.,1.),vec3(1./2.2)); }
    vec3 smp(vec2 u){ vec4 x=texture2D(tC,u); return tone(x.rgb+texture2D(tB,u).rgb*mix(.03,.11,clamp(x.a,0.,1.))); }
    void main(){ vec2 u=vUv; vec3 c; vec2 vel=vec2(0.);
      if(uMB>0.&&texture2D(tC,u).a>.5){ float d=texture2D(tD,u).r; bool sky=uRev.x>.5?d<=0.:d>=1.; float z=sky?6e4:uRev.z/((uRev.x>.5?d:d*2.-1.)+uRev.y); vec3 w=(uInvV*vec4(vec3((u*2.-1.+uProj.zw)/uProj.xy,-1.)*z,0.)).xyz+uMove; vec4 q=uPV*vec4(w,1.); if(q.w>.01){ vel=(u-(q.xy/q.w*.5+.5))*uMB; float l=length(vel); vel*=min(1.,.035/max(l,1e-5)); if(l<1.2*uPx.x) vel=vec2(0.); } }
      if(vel!=vec2(0.)){ vec4 b=vec4(0.); float j=h21(gl_FragCoord.xy+fract(uTime)*37.)-.5; for(int i=0;i<9;i++){ vec4 x=texture2D(tC,u+vel*((float(i)+j)/8.-.5)); b+=vec4(min(x.rgb,vec3(30.)),1.)*smoothstep(.2,.9,x.a); } vec2 d=(u-.5)*uBoost*.02; c=tone((b.w>.5?b.rgb/b.w:texture2D(tC,u).rgb)+texture2D(tB,u-d).rgb*.11); }
      else if(uBoost>.01){ vec2 d=(u-.5)*uBoost*.030; vec3 b=vec3(0.); for(int i=0;i<6;i++) b+=texture2D(tC,u-d*float(i)*dot(u-.5,u-.5)*3.).rgb; c=tone(b/6.+texture2D(tB,u).rgb*.11); }
      else if(uAA>.5){ vec3 m=smp(u),a=smp(u+uPx*vec2(-1,-1)),b=smp(u+uPx*vec2(1,-1)),e=smp(u+uPx*vec2(-1,1)),g=smp(u+uPx); vec3 L=vec3(.3,.59,.11); float la=dot(a,L),lb=dot(b,L),le=dot(e,L),lg=dot(g,L),lm=dot(m,L); float mn=min(lm,min(min(la,lb),min(le,lg))),mx=max(lm,max(max(la,lb),max(le,lg))); vec2 dr=vec2(-((la+lb)-(le+lg)),(la+le)-(lb+lg)); float r=1./(min(abs(dr.x),abs(dr.y))+max((la+lb+le+lg)*.03,.008)); dr=clamp(dr*r,-8.,8.)*uPx; vec3 A=.5*(smp(u+dr*(1./3.-.5))+smp(u+dr*(2./3.-.5))); vec3 B=A*.5+.25*(smp(u-dr*.5)+smp(u+dr*.5)); float lB=dot(B,L); c=(lB<mn||lB>mx)?A:B; }
      else c=smp(u);
      float l=dot(c,vec3(.3,.59,.11)), mx=max(c.r,max(c.g,c.b)), st=(mx-min(c.r,min(c.g,c.b)))/max(mx,.02); c=max(mix(vec3(l),c,uSat-uVib*st*st),0.); c=mix(c,c*c*(3.-2.*c),uCon); c=max(c*uGain,0.); l=dot(c,vec3(.3,.59,.11)); float dk=1.-l; c+=dk*dk*mix(.35,1.,smoothstep(0.,.18,l))*uShade*(1.-uNight*.6)+l*(1.-l)*2.*uLight; // tinted shadows and highlights
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.42; if(uHurt>.004) c=mix(c,vec3(.62,.03,.05),min(.8,uHurt*smoothstep(.05,.42,dot(q,q)))); c+=(h21(gl_FragCoord.xy+fract(uTime)*91.)-.5)*uGrain; gl_FragColor=vec4(c,1.); }`, { tC: v(null), tB: v(null), uPx: v(new THREE.Vector2()), uEx: v(1), uTime: U.uTime, uBoost: v(0), uNight: U.uNight, uAA: v(1), uHurt: v(0), uMB: v(0), uCon: v(.22), uSat: v(1.16), uVib: v(0), uGrain: v(.012), uShade: v(new THREE.Vector3()), uLight: v(new THREE.Vector3()), uGain: v(new THREE.Vector3(1, 1, 1)), tD: v(null), uInvV: cu.uInvV, uPV: v(new THREE.Matrix4()), uProj: cu.uProj, uRev: cu.uRev, uMove: v(new THREE.Vector3()) });
    // brush: an anisotropic Kuwahara filter. Every spot takes the calmest patch of colour next to it, the patch is stretched along the edges like a brush stroke, and strokes get broader with distance. The first metres stay untouched, so hands and guns are always crisp. Then a faint line where shapes stand in front of something
    this.ink = mat(`varying vec2 vUv; uniform sampler2D tC,tD; uniform vec2 uPx; uniform vec3 uRev; uniform float uR,uInk;
    float iz(vec2 u){ float d=texture2D(tD,u).r; return ((uRev.x>.5?d:d*2.-1.)+uRev.y)/uRev.z; } // one over the distance: straight across anything flat
    vec3 sm(vec2 u){ vec3 c=texture2D(tC,u).rgb; return c/(1.+max(c.r,max(c.g,c.b))); }
    void main(){ vec4 m0=texture2D(tC,vUv); float c=iz(vUv), z=1./max(c,1e-6); if(z<1.0){ gl_FragColor=m0; return; }
      vec3 L=vec3(.3,.59,.11); vec2 e1=uPx*1.5; float a=dot(sm(vUv+vec2(-e1.x,-e1.y)),L), b=dot(sm(vUv+vec2(e1.x,-e1.y)),L), d1=dot(sm(vUv+vec2(-e1.x,e1.y)),L), f=dot(sm(vUv+e1),L); vec2 g=vec2(b+f-a-d1,d1+f-a-b); float gl=length(g); vec2 T=gl>.004?vec2(-g.y,g.x)/gl:vec2(1.,0.); float an=smoothstep(.01,.12,gl);
      float r=uR*mix(.55,1.,smoothstep(3.,60.,z)); vec2 X=T*uPx*r*mix(1.,1.55,an), Y=vec2(-T.y,T.x)*uPx*r*mix(1.,.62,an);
      vec3 s[4], q[4]; for(int i=0;i<4;i++){ s[i]=vec3(0.); q[i]=vec3(0.); }
      for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec3 c=sm(vUv+X*float(x)+Y*float(y)), cc=c*c; if(x<=0&&y<=0){ s[0]+=c; q[0]+=cc; } if(x>=0&&y<=0){ s[1]+=c; q[1]+=cc; } if(x<=0&&y>=0){ s[2]+=c; q[2]+=cc; } if(x>=0&&y>=0){ s[3]+=c; q[3]+=cc; } }
      vec3 o=vec3(0.); float w=0.; for(int i=0;i<4;i++){ vec3 a=s[i]/9., v=abs(q[i]/9.-a*a); float k=(v.r+v.g+v.b)*900.; k*=k; k=1./(1.+k*k)+1e-5; o+=a*k; w+=k; } o/=w; o=o/max(1.-max(o.r,max(o.g,o.b)),.02); o=mix(m0.rgb,o,smoothstep(1.,2.2,z)*.92);
      if(uInk>0.&&z<90.){ vec2 e=uPx*uInk; float l=iz(vUv-vec2(e.x,0.)), r=iz(vUv+vec2(e.x,0.)), u=iz(vUv+vec2(0.,e.y)), d=iz(vUv-vec2(0.,e.y)); float k=max(max(2.*c-l-r,2.*c-u-d),0.)/c; o=mix(o,o*vec3(.42,.36,.44),smoothstep(.035,.14,k)*smoothstep(90.,20.,z)*smoothstep(1.,2.,z)*.34); }
      gl_FragColor=vec4(o,m0.a); }`, { tC: v(null), tD: v(null), uPx: v(new THREE.Vector2()), uRev: cu.uRev, uR: v(1), uInk: v(1) }); this.brush = 1;
    // long sun shafts: light from the open sky is pulled away from the sun across the picture, so ridges, trees and clouds cut dark lanes into it. Quarter size, two passes
    const RAY = (n, first) => `varying vec2 vUv; uniform sampler2D tC,tX; uniform vec2 uSun; uniform float uK; float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
    void main(){ vec2 d=(uSun-vUv)*${first ? '.80' : '.16'}; float l=length(d); d*=min(1.,${first ? '.55' : '.12'}/max(l,1e-4)); vec3 o=vec3(0.); float j=${first ? 'ign(gl_FragCoord.xy)' : '.5'}, w=0.; for(int i=0;i<${n};i++){ float t=(float(i)+j)/${n}.; vec2 u=vUv+d*t; vec2 in2=step(vec2(0.),u)*step(u,vec2(1.)); float k=1.-t*.7; ${first ? 'vec3 c=min(textureLod(tC,u,0.).rgb,vec3(5.)); float s=step(5.9e4,textureLod(tX,u,0.).b)*in2.x*in2.y; float b=max(c.r,max(c.g,c.b)); vec2 q=(u-uSun)*vec2(1.6,1.); o+=c*s*smoothstep(.55,1.5,b)*exp(-dot(q,q)*5.)*k;' : 'o+=textureLod(tC,u,0.).rgb*k;'} w+=k; } gl_FragColor=vec4(o/w*uK,1.); }`;
    const ru = () => ({ tC: v(null), tX: v(null), uSun: v(new THREE.Vector2()), uK: v(1) }); this.ray1 = mat(RAY(16, true), ru()); this.ray2 = mat(RAY(8, false), ru()); this.ray2.blending = THREE.AdditiveBlending; this.rayK = 1;
    this.clouds = new Clouds(renderer, cu); this.env = new Env(renderer, this.comp);
    // what the effects layer needs: scene depth for soft edges and the same haze as the picture
    const c = this.comp.uniforms; this.fxU = { tD: v(null), uRev: c.uRev, uPx: v(new THREE.Vector2()), uCam: c.uCam, uSunD: c.uSunD, uZen: c.uZen, uHor: c.uHor, uSunC: c.uSunC, uFog: c.uFog, uNight: c.uNight, uTun: c.uTun, uTime: U.uTime, uNz: AIR.uNz, uMist: AIR.uMist };
  }
  grade(i) { const g = GRADES[i] || GRADES[0], F = this.fin?.uniforms; this.gi = i; if (!F) return; F.uSat.value = g.sat; F.uVib.value = g.vib || 0; F.uCon.value = g.con; F.uShade.value.set(...g.shade); F.uLight.value.set(...g.light); F.uGain.value.set(...g.gain); F.uGrain.value = g.grain || .012; }
  size(w, h, samples) {
    for (const t of [this.a, this.b, this.b2, this.x, this.y, this.q, this.ma, this.mb, ...(this.m || [])]) t?.dispose();
    const hf = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false }; this.w = w; this.h = h;
    this.a = new THREE.WebGLRenderTarget(w, h, { ...hf, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) });
    this.b = new THREE.WebGLRenderTarget(w, h, { ...hf, depthBuffer: false }); this.b2 = new THREE.WebGLRenderTarget(w, h, { ...hf, depthBuffer: false }); this.m = []; let x = w, y = h; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.m.push(new THREE.WebGLRenderTarget(x, y, { ...hf, depthBuffer: false })); }
    this.fin.uniforms.uAA.value = samples ? 0 : 1; const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1), nf = { ...hf, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }; this.x = new THREE.WebGLRenderTarget(hw, hh, nf); this.y = new THREE.WebGLRenderTarget(hw, hh, nf); this.q = new THREE.WebGLRenderTarget(Math.max(2, w >> 2), Math.max(2, h >> 2), { ...hf, depthBuffer: false });
    const mw = Math.max(2, Math.round(w / 2.5)), mh = Math.max(2, Math.round(h / 2.5)); this.ma = new THREE.WebGLRenderTarget(mw, mh, { ...hf, depthTexture: new THREE.DepthTexture(mw, mh, THREE.FloatType) }); this.mb = new THREE.WebGLRenderTarget(mw, mh, { ...hf, depthBuffer: false }); U.uMir.value = this.mb.texture; U.uMirP.value.set(1 / w, 1 / h); this.pc.x = 1e9;
  }
  pass(m, to, clear = true) { quad.material = m; this.r.setRenderTarget(to); this.r.autoClear = clear; this.r.render(qs, qc); this.r.autoClear = true; }
  // a small copy of the shadow map that can be read as plain depth, for the soft edges and the light shafts
  shade(sun, org) {
    const t = sun.shadow.map?.depthTexture, p = t && this.r.properties.get(t); if (!p?.__webglTexture) return false; const gl = this.r.getContext(), st = this.r.state, n = sun.shadow.mapSize.x, k = n / 512; if (this.lift.defines.SHK !== k) { this.lift.defines.SHK = k; this.lift.needsUpdate = true; }
    const set = (cmp, f) => { st.bindTexture(gl.TEXTURE_2D, p.__webglTexture); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, cmp); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); };
    this.lift.uniforms.tS.value = t; st.activeTexture(gl.TEXTURE0); set(gl.NONE, gl.NEAREST); this.pass(this.lift, this.sh); st.activeTexture(gl.TEXTURE0); set(gl.COMPARE_REF_TO_TEXTURE, gl.LINEAR);
    const c = sun.shadow.camera; U.uShM.value.copy(sun.shadow.matrix); this.shO = (this.shO || new THREE.Vector3()).copy(org); this.shM = (this.shM || new THREE.Matrix4()).copy(sun.shadow.matrix); U.uShS.value.set(1 / (c.right - c.left), c.far - c.near, 1, 0); return true;
  }
  // the world upside down below a lake, seen by a camera under its surface
  mirror(scene, cam, camAbs, lake, org, hide) {
    const r = this.r, C = this.mc ||= new THREE.PerspectiveCamera(), y = lake - org.y, m = cam.matrixWorld.elements, e = C.matrixWorld.elements; C.matrixAutoUpdate = C.matrixWorldAutoUpdate = false; for (let i = 0; i < 16; i++) e[i] = m[i]; e[0] = -m[0]; e[2] = -m[2]; e[5] = -m[5]; e[9] = -m[9]; e[13] = 2 * y - m[13]; C.matrixWorldInverse.copy(C.matrixWorld).invert(); C.matrix.copy(C.matrixWorld); C.position.setFromMatrixPosition(C.matrixWorld);
    C.projectionMatrix.copy(cam.projectionMatrix); C._reversedDepth = cam._reversedDepth; C.coordinateSystem = cam.coordinateSystem; C.near = cam.near; C.far = cam.far; const P = C.projectionMatrix.elements, pl = _p.setComponents(0, 1, 0, -(y - .05)).applyMatrix4(C.matrixWorldInverse), n = pl.normal, w = pl.constant, a = 1 / (Math.abs(n.x) / P[0] + Math.abs(n.y) / P[5] - n.z + w / cam.far); P[2] = -a * n.x; P[6] = -a * n.y; P[10] = -1 - a * n.z; P[14] = -a * w; C.projectionMatrixInverse.copy(C.projectionMatrix).invert(); // everything under the water is cut away
    const was = hide.map((o) => o.visible), au = r.shadowMap.autoUpdate; hide.forEach((o) => { o.visible = false; }); r.shadowMap.autoUpdate = false; r.setRenderTarget(this.ma); r.clear(); r.render(scene, C); r.shadowMap.autoUpdate = au; hide.forEach((o, i) => { o.visible = was[i]; });
    const u = this.comp.uniforms, cy = camAbs.y; u.tC.value = this.ma.texture; u.tD.value = this.ma.depthTexture; u.uInvV.value.copy(C.matrixWorld); u.uProj.value.set(P[0], P[5], 0, 0); u.uRev.value.set(1, 0, 0); u.uObl.value.set(a * n.x, a * n.y, a * n.z, a * w); u.uCam.value.copy(camAbs); u.uCam.value.y = 2 * lake - cy; const z = u.uFx.value.z; u.uFx.value.z = 0; this.pass(this.comp, this.mb); u.uFx.value.z = z; u.uObl.value.set(0, 0, 0, 0);
  }
  render(scene, cam, camAbs, over, o) {
    const r = this.r, hq = this.hq, { dt, sun, org, lake, hide, mask } = o; if (hq) this.env.update(dt); this.clouds.update(Math.min(.05, dt || .016)); U.uHQ.value = hq ? 1 : 0; if (this.shM) U.uShM.value.copy(this.shM).multiply(_m.makeTranslation(org.x - this.shO.x, org.y - this.shO.y, org.z - this.shO.z)); else U.uShS.value.z = 0; if (!hq) U.uShS.value.z = 0;
    const mir = hq && lake !== null && cam._reversedDepth && camAbs.y > lake + .08; U.uMirP.value.z = mir ? lake : -1e5; if (mir) this.mirror(scene, cam, camAbs, lake, org, hide);
    r.setRenderTarget(this.a); r.clear(); r.render(scene, cam); const sh = hq && this.shade(sun, org);
    const u = this.comp.uniforms, P = cam.projectionMatrix.elements; u.tC.value = this.a.texture; u.tD.value = this.a.depthTexture; u.uInvV.value.copy(cam.matrixWorld); u.uProj.value.set(P[0], P[5], P[8], P[9]); u.uRev.value.set(cam.reversedDepth ? 1 : 0, P[10], P[14]); u.uCam.value.copy(camAbs); u.uCamR.value.copy(cam.position); u.uFx.value.z = hq ? 1 : 0; u.uFx.value.y = .62 * this.rayK * (1 - S.night) * (1 - u.uTun.value);
    if (mask?.m) u.uBox.value.copy(mask.m); else { u.uBox.value.makeScale(0, 0, 0); u.uBox.value.elements[12] = 9; } u.uNear.value = mask?.near || 0;
    if (hq) { const X = this.aux.uniforms; X.tD.value = this.a.depthTexture; X.uPx.value.set(1 / this.w, 1 / this.h); X.uVol.value = sh ? 1 : 0; this.pass(this.aux, this.x); const B = this.soft.uniforms; B.tX.value = this.x.texture; B.uD.value.set(1 / this.x.width, 0); this.pass(this.soft, this.y); B.tX.value = this.y.texture; B.uD.value.set(0, 1 / this.x.height); this.pass(this.soft, this.x); u.tX.value = this.x.texture; u.uPx.value.set(1 / this.x.width, 1 / this.x.height); }
    this.pass(this.comp, this.b);
    if (over) { const X = this.fxU; X.tD.value = this.a.depthTexture; X.uPx.value.set(1 / this.w, 1 / this.h); r.setRenderTarget(this.b); r.autoClear = false; r.render(over, cam); r.autoClear = true; }
    let pic = this.b; if (this.brush) { const I = this.ink.uniforms; I.tC.value = this.b.texture; I.tD.value = this.a.depthTexture; I.uPx.value.set(1 / this.w, 1 / this.h); I.uR.value = this.brush * Math.min(1.7, Math.max(.8, this.h / 900)); I.uInk.value = Math.max(1, this.h / 1000); this.pass(this.ink, this.b2); pic = this.b2; }
    const D = this.down.uniforms; let src = pic; this.m.forEach((t, i) => { D.tC.value = src.texture; D.uPx.value.set(.5 / src.width, .5 / src.height); D.uT.value = i ? 0 : .95; this.pass(this.down, t); src = t; });
    const Q = this.up.uniforms; for (let i = this.m.length - 1; i > 0; i--) { Q.tC.value = this.m[i].texture; Q.uPx.value.set(1 / this.m[i].width, 1 / this.m[i].height); this.pass(this.up, this.m[i - 1], false); }
    const sd = hq && this.rayK > .01 && S.night < .95 && !u.uTun.value ? _s.set(S.dir.x, S.dir.y, S.dir.z, 0).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix) : null;
    if (sd && sd.w > .05) { const x = sd.x / sd.w * .5 + .5, y = sd.y / sd.w * .5 + .5, off = Math.max(Math.abs(x - .5), Math.abs(y - .5)) - .5, k = this.rayK * (1 - S.night) * Math.max(0, 1 - Math.max(0, off) / .6); if (k > .01) { const A = this.ray1.uniforms, B = this.ray2.uniforms; A.tC.value = pic.texture; A.tX.value = this.x.texture; A.uSun.value.set(x, y); this.pass(this.ray1, this.q); B.tC.value = this.q.texture; B.uSun.value.set(x, y); B.uK.value = k * 2.2; this.pass(this.ray2, this.m[0], false); } }
    const F = this.fin.uniforms, mv = _v.copy(camAbs).sub(this.pc), l = mv.length(), was = this.mt; F.tC.value = pic.texture; F.tB.value = this.m[0].texture; F.tD.value = this.a.depthTexture; F.uPx.value.set(1 / this.w, 1 / this.h); F.uEx.value = S.ex;
    F.uMB.value = this.blur && hq && dt > .002 && l < 12 + 700 * dt && was === (mask?.id || '') ? Math.min(1, .0085 / dt) : 0; F.uMove.value.copy(mv); F.uPV.value.copy(this.pv); this.pass(this.fin, null); // half a frame of open shutter at 60 a second, the same at any speed
    this.pc.copy(camAbs); this.mt = mask?.id || ''; this.pv.copy(cam.matrixWorld).setPosition(0, 0, 0).invert().premultiply(cam.projectionMatrix);
  }
}
