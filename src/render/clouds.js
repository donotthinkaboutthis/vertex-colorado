import * as THREE from 'three';
import { S } from './sky.js';
import { U } from '../world/materials.js';
import { NOISE } from './post.js';
// Big painted summer clouds. They are worked out slowly, a strip per frame, onto a dome picture that fades from one version to the next.
const W = 2048, H = 640, STRIPS = 128;
export const DOME = { uDomeA: { value: null }, uDomeB: { value: null }, uDomeK: { value: 0 }, uDomeR: { value: 0 } };
// rd to a place on the dome. More of the picture goes to the band above the horizon, where the big towers stand
export const DOME_AT = `uniform sampler2D uDomeA,uDomeB; uniform float uDomeK,uDomeR; vec4 dome(vec3 rd){ if(rd.y<-.02) return vec4(0.); vec2 e=vec2(atan(rd.z,rd.x)*.15915494+.5+uDomeR,sqrt(clamp((rd.y+.02)/1.02,0.,1.))); vec4 a=textureLod(uDomeA,e,0.), b=textureLod(uDomeB,e,0.); return mix(a,b,uDomeK); }`;
export class Clouds {
  constructor(r, cu) {
    this.r = r; const mk = () => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: false }); this.t = [mk(), mk(), mk()]; this.amt = .30; this.ka = 0; this.k = 1e9; this.i = 0; this.fade = 1; this.first = true;
    this.m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', uniforms: { uSunD: { value: new THREE.Vector3() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uNight: { value: 0 }, uSeed: { value: Math.random() * 40 }, uT: { value: 0 }, uAmt: { value: .30 } },
      fragmentShader: `varying vec2 vUv; uniform vec3 uSunD,uZen,uHor,uSunC; uniform float uNight,uSeed,uT,uAmt; ${NOISE}
      float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
      float v3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 o=vec2(0,1); return mix(mix(mix(h31(i),h31(i+o.yxx),f.x),mix(h31(i+o.xyx),h31(i+o.yyx),f.x),f.y),mix(mix(h31(i+o.xxy),h31(i+o.yxy),f.x),mix(h31(i+o.xyy),h31(i+o.yyy),f.x),f.y),f.z); }
      // round puffs: distance to the nearest of a set of scattered balls
      float puff(vec3 p){ vec3 i=floor(p),f=fract(p); float d=1.; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) for(int z=-1;z<2;z++){ vec3 g=vec3(x,y,z), c=i+g; vec3 o=vec3(h31(c),h31(c+17.3),h31(c+41.7)); vec3 v=g+o*.8+.1-f; d=min(d,dot(v,v)); } return 1.-sqrt(d); }
      // kilometres. Each cloud is a heap of its own with a flat base at 1.9: x how far inside its outline, y how wide it is
      vec2 heap(vec2 p){ vec2 i=floor(p/8.5), o=vec2(-1.,1.); float far=smoothstep(16.,34.,length(p)); p+=(vec2(vn(p*.55+uSeed),vn(p.yx*.55+9.))-.5)*1.7; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++){ vec2 g=i+vec2(x,y); float h=h21(g+uSeed), k=h21(g+uSeed+31.7); if(h>uAmt+far*.34||length((g+.5)*8.5)<9.) continue; float r=mix(1.3,4.1,k*k)+far*(1.2+1.6*k); vec2 c=(g+.5+(vec2(h21(g+3.1),h21(g+7.7))-.5)*.75)*8.5; float e=1.-length((p-c)*vec2(1.,1.25))/r; if(e>o.x) o=vec2(e,r); } return o; }
      float dens(vec3 p,vec2 q,bool fine){ float h=(p.y-1.9)/(q.y*1.18); if(h<-.06||h>1.35) return -1.; float d=q.x-(1.-sqrt(max(0.,1.-h*h*.72)))*1.25-smoothstep(.05,-.05,h)*.8, f=1./sqrt(q.y); d+=(puff(p*.80*f+uSeed)-.45)*(.34+.55*min(h,1.)); d+=(puff(p*2.1*f+3.)-.45)*(.10+.26*min(h,1.)); if(fine) d+=(puff(p*5.2*f+8.)-.45)*.10+(v3(p*7.)-.5)*.035; return d; }
      void main(){ float a=(vUv.x-.5)*6.2831853, y=vUv.y*vUv.y*1.02-.02; vec3 rd=vec3(cos(a),0.,sin(a))*sqrt(max(0.,1.-y*y)); rd.y=max(y,.012); vec3 o=vec3(0.); float t0=1.85/rd.y, t1=min(8.8/rd.y,95.); t0=min(t0,95.);
        float T=1., L=0., W=0., hit=0., dz=0.; float n=90., st=(t1-t0)/n,t=t0; vec3 sd=normalize(vec3(uSunD.x,max(uSunD.y,.25),uSunD.z));
        for(int i=0;i<90;i++){ if(T<.03||t>t1) break; vec3 p=rd*t; p.xz+=uT; vec2 c=heap(p.xz); if(c.x>-.25){ float d=dens(p,c,true); if(d>0.&&hit<.5){ hit=1.; float a0=max(t-st,t0), b0=t; for(int j=0;j<5;j++){ float m=(a0+b0)*.5; vec3 e=rd*m; e.xz+=uT; if(dens(e,heap(e.xz),true)>0.) b0=m; else a0=m; } t=b0; p=rd*t; p.xz+=uT; c=heap(p.xz); d=max(dens(p,c,true),.02); } if(d>0.){ float s=min(1.,d*9.)*min(1.,st*3.+.35); float l0=dens(p+sd*.16,c,false), l1=dens(p+sd*.45,c,false), l2=dens(p+sd*1.0,heap(p.xz+sd.xz*1.0),false), l3=dens(p+sd*2.1,heap(p.xz+sd.xz*2.1),false); float tau=max(l0,0.)*.9+max(l1,0.)*1.5+max(l2,0.)*1.9+max(l3,0.)*1.5; float hh=clamp((p.y-1.9)/(c.y*1.1),0.,1.); float l=exp(-tau*2.1)*.80+smoothstep(-.05,.8,hh)*.20; float k=T*s; L+=l*k; W+=k; dz+=t*k; T*=1.-s; } } t+=st; }
        float al=1.-T; if(W<.004){ gl_FragColor=vec4(0.); return; } L/=W; dz/=W; al=smoothstep(.06,.80,al);
        // three tones of paint that melt into each other: blue belly, warm grey middle, sunlit crown. Paint strokes push the borders around a little
        float pt=(vn(vec2(a*90.,y*260.))-.5)*.10+(vn(vec2(a*34.,y*70.)+9.)-.5)*.10; L+=pt; float k1=smoothstep(.08,.44,L), k2=smoothstep(.40,.86,L); vec3 dark=(uZen*.62+uHor*.34)*.92, mid=mix(uHor*.98,uSunC,.34)*.96, hi=mix(uSunC,vec3(1.),.48)*1.55; vec3 c=mix(dark,mid,k1); c=mix(c,hi,k2); float s=max(dot(rd,uSunD),0.); c+=uSunC*pow(s,10.)*.9*(1.-al*.8);
        c=mix(c,uHor*.42,uNight*.72); float hz=1.-exp(-dz/120.); c=mix(c,mix(uHor,uSunC,.2)*1.04,hz*.80); al*=smoothstep(-.02,.045,y)*mix(1.,.82,hz); gl_FragColor=vec4(c*al,al); }` });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); DOME.uDomeA.value = DOME.uDomeB.value = this.t[0].texture;
  }
  strip(i, n) { const t = this.t[2], r = this.r; t.scissorTest = true; t.scissor.set(Math.floor(i * W / n), 0, Math.ceil(W / n) + 1, H); r.setRenderTarget(t); const ac = r.autoClear; r.autoClear = false; r.render(this.s, this.c); r.autoClear = ac; r.setRenderTarget(null); }
  update(dt) {
    DOME.uDomeR.value = U.uTime.value * .00016; if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / 2.5); DOME.uDomeK.value = this.fade; return; }
    if (this.i === 0) { const m = this.m.uniforms, e = S.elev; this.age = (this.age || 0) + dt; if (!this.first && Math.abs(e - this.k) < .7 && Math.abs(this.amt - this.ka) < .035 && this.age < 45) return; const jump = this.first || Math.abs(e - this.k) > 9; this.k = e; this.ka = this.amt; m.uAmt.value = this.amt; this.age = 0; const rot = DOME.uDomeR.value * 6.2831853, d = S.dir, co = Math.cos(rot), si = Math.sin(rot); m.uSunD.value.set(d.x * co - d.z * si, d.y, d.x * si + d.z * co); m.uZen.value.copy(S.zen); m.uHor.value.copy(S.hor); m.uSunC.value.copy(S.sun); m.uNight.value = S.night; m.uT.value += .05; if (jump) { this.strip(0, 1); this.swap(); this.fade = 1; DOME.uDomeK.value = 1; DOME.uDomeA.value = DOME.uDomeB.value; this.first = false; return; } }
    this.strip(this.i, STRIPS); if (++this.i >= STRIPS) { this.i = 0; this.swap(); this.fade = 0; DOME.uDomeK.value = 0; }
  }
  swap() { const t = this.t; [t[0], t[1], t[2]] = [t[1], t[2], t[0]]; DOME.uDomeA.value = t[0].texture; DOME.uDomeB.value = t[1].texture; }
}
