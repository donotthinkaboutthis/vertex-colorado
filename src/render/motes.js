import * as THREE from 'three';
import { U } from '../world/materials.js';
import { S } from './sky.js';
import { overMat } from '../player/fx.js';
// Small things that drift in the air around you: aspen leaves in autumn, snow up high, dust that lights up in the sun, fireflies on warm evenings. The graphics card moves them all, in a box that follows the camera.
const N = 900, V3 = THREE.Vector3;
export class Motes {
  constructor(engine) {
    this.e = engine; const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4), R = Math.random; for (let i = 0; i < a.length; i++) a[i] = R(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    this.u = { uAt: { value: new V3() }, uMix: { value: new THREE.Vector4() }, uL: { value: new THREE.Color() }, uA: { value: new THREE.Color() }, uGy: { value: 0 } }; // uMix: how many leaves, snowflakes, specks of dust, fireflies
    this.m = new THREE.Mesh(g, overMat(this.u, engine.post.fxU, `attribute vec4 aR; uniform vec3 uAt; uniform vec4 uMix; uniform float uTime,uGy; varying vec2 vQ; flat varying vec4 vK; flat varying float vS;
      void main(){ float i=float(gl_InstanceID)/${N}., k=i<.25?0.:i<.62?1.:i<.92?2.:3., on=k<.5?step(aR.w,uMix.x):k<1.5?step(aR.w,uMix.y):k<2.5?step(aR.w,uMix.z):step(aR.w,uMix.w); float B=k<.5?34.:k<1.5?26.:k<2.5?16.:44., t=uTime; vec3 v=k<.5?vec3(.9,-1.05,.5):k<1.5?vec3(1.5,-1.7,.9):k<2.5?vec3(.18,-.03,.1):vec3(0.);
        vec3 q=aR.xyz*B+v*t*(.7+.6*aR.w); float ph=aR.w*41.+aR.x*17.; if(k<.5) q+=vec3(sin(t*1.6+ph),sin(t*2.3+ph)*.25,cos(t*1.3+ph))*.8; else if(k<1.5) q+=vec3(sin(t*.9+ph),0.,cos(t*.8+ph))*.5; else if(k<2.5) q+=vec3(sin(t*.31+ph),sin(t*.23+ph),cos(t*.27+ph))*.7; else q+=vec3(sin(t*.41+ph),sin(t*.7+ph)*.4,cos(t*.37+ph))*2.2;
        vec3 c=mod(q-uAt,B)-B*.5; if(k>2.5) c.y=uGy-uAt.y+.4+2.2*aR.y+sin(t*.8+ph)*.4; float d=length(c), s=(k<.5?.050:k<1.5?.021:k<2.5?.0075:.035)*(.7+.6*aR.y); s=max(s,d*(k<.5?.0011:.0008)); float a=on*smoothstep(B*.5,B*.36,d)*smoothstep(.5,1.4,d);
        vec4 mv=viewMatrix*vec4(cameraPosition+c,1.); vec2 p=position.xy; vQ=p; float an=t*(1.5+3.*aR.x)+ph; if(k<.5){ p.x*=.25+.75*abs(sin(an)); p=mat2(cos(an*.6),-sin(an*.6),sin(an*.6),cos(an*.6))*p; } mv.xy+=p*s*step(.001,a); vZ=-mv.z; vK=vec4(k,a,aR.x,abs(sin(an))); vS=pow(max(dot(normalize(c),uSunD),0.),5.); gl_Position=projectionMatrix*mv; }`,
    `varying vec2 vQ; flat varying vec4 vK; flat varying float vS; uniform vec3 uL,uA; uniform float uTime;
      void main(){ if(gap()<0.||vK.y<=0.) discard; float r=length(vQ), a=vK.y; if(vK.x<.5){ vec2 q=vQ; float e=abs(q.x)-(1.-q.y*q.y)*.85; if(e>0.) discard; vec3 c=mix(vec3(.93,.50,.06),vec3(.95,.75,.12),vK.z); c*=uA*.55+uL*(.35+.55*vK.w)+uL*vS*1.2; gl_FragColor=vec4(c*a,a); }
        else if(vK.x<1.5){ float s=smoothstep(1.,.3,r)*a*.85; gl_FragColor=vec4((uA*.7+uL*.35)*s,s); } else if(vK.x<2.5){ float s=smoothstep(1.,.1,r)*a; gl_FragColor=vec4(uL*s*(.10+2.2*vS),0.); }
        else { float b=pow(max(sin(uTime*(1.1+vK.z)+vK.z*40.),0.),3.); gl_FragColor=vec4(vec3(1.1,1.7,.35)*pow(max(1.-r,0.),2.)*b*a*2.2,0.); } }`)); this.m.frustumCulled = false; this.m.renderOrder = 18; engine.over.add(this.m); this.t = 0; this.to = new THREE.Vector4();
  }
  update(dt, agl, inside) {
    const a = this.e.abs, w = this.e.world, x = this.u.uMix.value; this.m.visible = this.e.quality > 0; if (!this.m.visible) return;
    if ((this.t -= dt) < 0) { this.t = .5; const g = w.heightAt(a.x, a.z), hi = a.y - g, snow = a.y > U.uSnow.value - 120, low = hi < 45 && !inside; let tree = 0; for (let i = 0; i < 6; i++) { const q = i * 1.05, c = w.coverAt?.(a.x + Math.cos(q) * 22, a.z + Math.sin(q) * 22); if (c === 14 || c === 1 || c === 11) tree++; } this.u.uGy.value = g; const warm = U.uSnow.value > 3000 && a.y < 2950;
      this.to.set(low && !snow ? U.uAutumn.value * Math.min(.75, .10 + tree * .12) : 0, hi < 600 && !inside ? Math.max(snow ? .5 : 0, this.e.weather.snow || 0) : 0, low && !snow ? .8 * (1 - S.night) : 0, low && warm && tree ? S.night * .55 : 0); }
    x.lerp(this.to, Math.min(1, dt * .8)); const B = 34 * 26 * 16 * 11; this.u.uAt.value.set(a.x % B, a.y, a.z % B); // the pattern repeats, so keep the numbers small
    this.u.uGy.value = this.u.uGy.value; this.u.uL.value.copy(S.key).multiplyScalar(S.ki * .34); this.u.uA.value.copy(S.sky).multiplyScalar(S.ai * .8);
  }
}
