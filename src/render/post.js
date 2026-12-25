import * as THREE from 'three';
import { S } from './sky.js';
import { U } from '../world/materials.js';
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const mat = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
const N = `float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=p*2.03+17.; a*=.5; } return s; }`;
// Shared by everything in the effects layer: haze by distance, and how far the scene behind a pixel is
export const FXV = `uniform vec3 uCam,uZen,uHor,uSunC,uSunD; uniform float uFog,uNight,uTun; varying float vZ;
vec4 haze(vec3 w){ float t=max(length(w),.01); vec3 rd=w/t; float H=2300., a=exp(-max(uCam.y-1500.,0.)/H), dy=rd.y, od=abs(dy)>1e-4?a*H*(1.-exp(-dy*t/H))/dy:a*t; return vec4(mix(mix(uHor,uZen,.28),uSunC,pow(max(dot(rd,uSunD),0.),4.)*.8)*mix(1.,.8,uNight),clamp((1.-exp(-max(od,0.)*uFog))*(1.-uTun),0.,1.)); }`;
export const FXF = `uniform sampler2D tD; uniform vec3 uRev; uniform vec2 uPx; varying float vZ;
float gap(){ float d=texture2D(tD,gl_FragCoord.xy*uPx).r; bool sky=uRev.x>.5?d<=0.:d>=1.; float n=uRev.x>.5?d:d*2.-1.; return (sky?1e7:uRev.z/(n+uRev.y))-vZ; }`;
export class Post {
  constructor(renderer) {
    this.r = renderer; const v = (x) => ({ value: x });
    const sky = `
    vec3 skyCol(vec3 rd){ float h=max(rd.y,0.); float s=max(dot(rd,uSunD),0.); vec3 hz=mix(uHor,uSunC,pow(s,3.)*.85); vec3 c=mix(hz,uZen,1.-exp(-h*3.6)); c+=uSunC*pow(s,24.)*.35*(1.-uNight); return c; }`;
    this.comp = mat(`varying vec2 vUv; uniform sampler2D tC,tD; uniform mat4 uInvV; uniform vec4 uProj; uniform vec3 uRev; uniform vec3 uCam,uSunD,uMoon,uZen,uHor,uSunC,uKey; uniform float uTime,uNight,uFog,uCloud,uTun; ${N} ${sky}
    void main(){
      vec4 tc=texture2D(tC,vUv); float cov=clamp(tc.a,0.,1.); vec3 col=clamp(tc.rgb,0.,40.); if(!(col.r+col.g+col.b<200.)) col=vec3(0.); float d=texture2D(tD,vUv).r; vec2 nd=vUv*2.-1.; vec3 vr=vec3((nd.x+uProj.z)/uProj.x,(nd.y+uProj.w)/uProj.y,-1.); float vl=length(vr); vec3 rd=normalize((uInvV*vec4(vr,0.)).xyz);
      bool sky=uRev.x>.5?d<=0.:d>=1.; float ndc=uRev.x>.5?d:d*2.-1.; float t=sky?4e5:uRev.z/(ndc+uRev.y)*vl;
      vec3 sc=skyCol(rd), front=col; // smoke and flames in front of open sky keep their own cover
      if(!sky) col+=sc*(1.-cov); else { col=sc; float s=dot(rd,uSunD); float disc=smoothstep(.99955,.99972,s); col+=uSunC*(disc*14.+pow(max(s,0.),900.)*2.2)*(1.-uNight*.9);
        if(uNight>.01){ float m=dot(rd,uMoon); col+=vec3(.75,.85,1.)*(smoothstep(.99985,.9999,m)*3.+pow(max(m,0.),700.)*.25)*uNight; vec2 sp=rd.xz/(abs(rd.y)+.35)*210.; vec2 id=floor(sp); float st=h21(id); vec2 f=fract(sp)-.5; float mw=fbm(rd.xz/(abs(rd.y)+.3)*3.+4.); col+=vec3(.9,.95,1.)*step(.985-.02*mw,st)*smoothstep(.28,.0,length(f))*(.4+1.6*fract(st*913.))*uNight*smoothstep(.0,.2,rd.y); col+=vec3(.12,.14,.24)*pow(mw,3.)*uNight*smoothstep(.05,.5,rd.y); } }
      float open=sky?1.-cov:1.;
      // aerial haze, thicker low down
      float H=2300., k=uFog; float y0=max(uCam.y-1500.,0.), dy=rd.y; float a=exp(-y0/H); float od=abs(dy)>1e-4?a*H*(1.-exp(-dy*min(t,3e5)/H))/dy:a*min(t,3e5);
      float f=1.-exp(-max(od,0.)*k); if(sky) f*=.35; float ss=max(dot(rd,uSunD),0.); vec3 fc=mix(mix(uHor,uZen,.28),uSunC,pow(ss,4.)*.8)*mix(1.,.8,uNight); f*=1.-uTun; col=mix(col,fc,clamp(f,0.,1.));
      // cloud sheet at 5400 m
      float CY=5400.; float ct=(CY-uCam.y)/rd.y; if(ct>0.&&ct<t&&ct<1.6e5&&uCloud>0.){ vec2 p=(uCam.xz+rd.xz*ct); vec2 q=p/5200.+uTime*.0016; float n=fbm(q+fbm(q*.6)*.7); float dn=smoothstep(1.-uCloud,1.-uCloud+.34,n); float n2=fbm(q+uSunD.xz*.10); float lit=clamp(.55+(n-n2)*3.2,0.,1.2); vec3 cc=mix(mix(uHor,uZen,.45),mix(uSunC,vec3(1.),.35)*1.12,lit); cc=mix(cc,uHor*.5,uNight*.6); float fade=exp(-ct/52000.); col=mix(col,mix(fc,cc,fade),dn*.82*smoothstep(0.,.35,fade+.12)); }
      if(sky) col=col*open+front;
      gl_FragColor=vec4(col,1.); }`,
      { tC: v(null), tD: v(null), uInvV: v(new THREE.Matrix4()), uProj: v(new THREE.Vector4()), uRev: v(new THREE.Vector3()), uCam: v(new THREE.Vector3()), uSunD: v(S.dir), uMoon: v(new THREE.Vector3(-.45, .62, .5).normalize()), uZen: v(S.zen), uHor: v(S.hor), uSunC: v(S.sun), uKey: v(S.key), uTime: U.uTime, uNight: U.uNight, uFog: v(1 / 17000), uCloud: v(.47), uTun: v(0) });
    this.down = mat(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uT; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*uPx; vec3 s=min(texture2D(tC,vUv+o).rgb,vec3(12.)); c+=s; } c*=.25; if(uT>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(uT,uT+1.1,l); } gl_FragColor=vec4(c,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()), uT: v(0) });
    this.up = mat(`varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; void main(){ vec3 c=texture2D(tC,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.)*uPx; c+=texture2D(tC,vUv+o).rgb*2.; } c+=texture2D(tC,vUv+vec2(uPx.x*1.5,0.)).rgb+texture2D(tC,vUv-vec2(uPx.x*1.5,0.)).rgb+texture2D(tC,vUv+vec2(0.,uPx.y*1.5)).rgb+texture2D(tC,vUv-vec2(0.,uPx.y*1.5)).rgb; gl_FragColor=vec4(c/16.,1.); }`, { tC: v(null), uPx: v(new THREE.Vector2()) }); this.up.blending = THREE.AdditiveBlending;
    this.fin = mat(`varying vec2 vUv; uniform sampler2D tC,tB; uniform vec2 uPx; uniform float uEx,uTime,uBoost,uNight,uAA,uHurt; ${N}
    vec3 tone(vec3 x){ x*=uEx*1.62; x=max(x,0.); vec3 a=x*(1.+x/9.)/(1.+x*.82); return pow(clamp(a,0.,1.),vec3(1./2.2)); }
    vec3 smp(vec2 u){ return tone(texture2D(tC,u).rgb+texture2D(tB,u).rgb*.11); }
    void main(){ vec2 u=vUv; vec3 c;
      if(uBoost>.01){ vec2 d=(u-.5)*uBoost*.030; vec3 b=vec3(0.); for(int i=0;i<6;i++) b+=texture2D(tC,u-d*float(i)*dot(u-.5,u-.5)*3.).rgb; c=tone(b/6.+texture2D(tB,u).rgb*.11); }
      else if(uAA>.5){ vec3 m=smp(u),a=smp(u+uPx*vec2(-1,-1)),b=smp(u+uPx*vec2(1,-1)),e=smp(u+uPx*vec2(-1,1)),g=smp(u+uPx); vec3 L=vec3(.3,.59,.11); float la=dot(a,L),lb=dot(b,L),le=dot(e,L),lg=dot(g,L),lm=dot(m,L); float mn=min(lm,min(min(la,lb),min(le,lg))),mx=max(lm,max(max(la,lb),max(le,lg))); vec2 dr=vec2(-((la+lb)-(le+lg)),(la+le)-(lb+lg)); float r=1./(min(abs(dr.x),abs(dr.y))+max((la+lb+le+lg)*.03,.008)); dr=clamp(dr*r,-8.,8.)*uPx; vec3 A=.5*(smp(u+dr*(1./3.-.5))+smp(u+dr*(2./3.-.5))); vec3 B=A*.5+.25*(smp(u-dr*.5)+smp(u+dr*.5)); float lB=dot(B,L); c=(lB<mn||lB>mx)?A:B; }
      else c=smp(u);
      float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.16); c=mix(c,c*c*(3.-2.*c),.22); c+=(1.-l)*vec3(.018,.004,.030)*(1.-uNight); // plum shadows
      vec2 q=vUv-.5; c*=1.-dot(q,q)*.42; if(uHurt>.004) c=mix(c,vec3(.62,.03,.05),min(.8,uHurt*smoothstep(.05,.42,dot(q,q)))); c+=(h21(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.012; gl_FragColor=vec4(c,1.); }`, { tC: v(null), tB: v(null), uPx: v(new THREE.Vector2()), uEx: v(1), uTime: U.uTime, uBoost: v(0), uNight: U.uNight, uAA: v(1), uHurt: v(0) });
    // what the effects layer needs: scene depth for soft edges and the same haze as the picture
    const c = this.comp.uniforms; this.fxU = { tD: v(null), uRev: c.uRev, uPx: v(new THREE.Vector2()), uCam: c.uCam, uSunD: c.uSunD, uZen: c.uZen, uHor: c.uHor, uSunC: c.uSunC, uFog: c.uFog, uNight: c.uNight, uTun: c.uTun, uTime: U.uTime };
  }
  size(w, h, samples) {
    for (const t of [this.a, this.b, ...(this.m || [])]) t?.dispose();
    const hf = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false }; this.w = w; this.h = h;
    this.a = new THREE.WebGLRenderTarget(w, h, { ...hf, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.FloatType) });
    this.b = new THREE.WebGLRenderTarget(w, h, { ...hf, depthBuffer: false }); this.m = []; let x = w, y = h; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.m.push(new THREE.WebGLRenderTarget(x, y, { ...hf, depthBuffer: false })); }
    this.fin.uniforms.uAA.value = samples ? 0 : 1;
  }
  pass(m, to, clear = true) { quad.material = m; this.r.setRenderTarget(to); this.r.autoClear = clear; this.r.render(qs, qc); this.r.autoClear = true; }
  render(scene, cam, camAbs, over) {
    const r = this.r; r.setRenderTarget(this.a); r.clear(); r.render(scene, cam);
    const u = this.comp.uniforms, P = cam.projectionMatrix.elements; u.tC.value = this.a.texture; u.tD.value = this.a.depthTexture; u.uInvV.value.copy(cam.matrixWorld); u.uProj.value.set(P[0], P[5], P[8], P[9]); u.uRev.value.set(cam.reversedDepth ? 1 : 0, P[10], P[14]); u.uCam.value.copy(camAbs);
    this.pass(this.comp, this.b);
    if (over) { const X = this.fxU; X.tD.value = this.a.depthTexture; X.uPx.value.set(1 / this.w, 1 / this.h); r.setRenderTarget(this.b); r.autoClear = false; r.render(over, cam); r.autoClear = true; }
    const D = this.down.uniforms; let src = this.b; this.m.forEach((t, i) => { D.tC.value = src.texture; D.uPx.value.set(.5 / src.width, .5 / src.height); D.uT.value = i ? 0 : .95; this.pass(this.down, t); src = t; });
    const Q = this.up.uniforms; for (let i = this.m.length - 1; i > 0; i--) { Q.tC.value = this.m[i].texture; Q.uPx.value.set(1 / this.m[i].width, 1 / this.m[i].height); this.pass(this.up, this.m[i - 1], false); }
    const F = this.fin.uniforms; F.tC.value = this.b.texture; F.tB.value = this.m[0].texture; F.uPx.value.set(1 / this.w, 1 / this.h); F.uEx.value = S.ex; this.pass(this.fin, null);
  }
}
