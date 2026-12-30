import * as THREE from 'three';
import { S } from './sky.js';
import { U } from '../world/materials.js';
import { SKY, NOISE } from './post.js';
import { DOME, DOME_AT } from './clouds.js';
// The sky as a round HDR picture, painted again as the day moves on. Everything shiny mirrors it, blurrier copies stand in for rough surfaces.
export class Env {
  constructor(r, comp) {
    this.r = r; this.rt = new THREE.WebGLRenderTarget(512, 256, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping }); this.t = 1e9; const c = comp.uniforms;
    this.m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', uniforms: { uSunD: c.uSunD, uZen: c.uZen, uHor: c.uHor, uSunC: c.uSunC, uNight: c.uNight, uCloud: c.uCloud, uCam: c.uCam, uVeil: c.uVeil, uTime: U.uTime, uGndC: { value: S.gnd }, uK: { value: 1 }, ...DOME },
      fragmentShader: `varying vec2 vUv; uniform vec3 uSunD,uZen,uHor,uSunC,uCam,uGndC; uniform float uNight,uCloud,uTime,uK,uVeil; ${NOISE} ${SKY} ${DOME_AT}
      void main(){ float a=(vUv.x-.5)*6.2831853, b=(vUv.y-.5)*3.14159265; vec3 rd=vec3(cos(a)*cos(b),sin(b),sin(a)*cos(b)), c=skyCol(rd); float s=max(dot(rd,uSunD),0.); c+=uSunC*pow(s,220.)*7.*(1.-uNight*.9);
        { vec4 k=dome(rd); c=c*(1.-k.a)+k.rgb; c=mix(c,mix(uZen*.4+uHor*.25,uHor*.75,.5),uVeil*.8); } vec3 g=uGndC*uK*.34; c=mix(c,g,smoothstep(.02,-.10,rd.y)); gl_FragColor=vec4(min(c,vec3(30.)),1.); }` });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); this.q.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.q); this.c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); U.uEnv.value = this.rt.texture;
  }
  update(dt) { this.t += dt; const k = S.elev; if (this.t < 2 && Math.abs(k - this.k) < .25) return; this.t = 0; this.k = k; this.m.uniforms.uK.value = S.ki * Math.max(.15, S.light.y) * .5 + S.ai * .5; this.r.setRenderTarget(this.rt); this.r.render(this.s, this.c); this.r.setRenderTarget(null); }
}
