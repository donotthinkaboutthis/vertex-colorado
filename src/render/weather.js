import * as THREE from 'three';
import { S } from './sky.js';
import { U } from '../world/materials.js';
import { AIR } from './air.js';
import { overMat } from '../player/fx.js';
// Weather that rolls in and clears again. Each kind is a set of numbers, and the sky, the light, the land and the air all glide from one set to the next.
// cloud: how full the sky is, shade and dark: cloud shadows on the land, veil: grey sheet over everything, sun and amb: light, mist and haze: air, wet, rain, wind, ray: sun shafts
export const KINDS = {
  clear: { name: 'Clear', cloud: .28, shade: .28, dark: .50, veil: 0, sun: 1, amb: 1, mist: 1, haze: 1, wet: 0, rain: 0, wind: .55, ray: 1 },
  clouds: { name: 'Big clouds', cloud: .56, shade: .42, dark: .52, veil: .06, sun: 1, amb: 1, mist: 1.3, haze: 1.15, wet: 0, rain: 0, wind: .95, ray: 1.35 },
  mist: { name: 'Valley mist', cloud: .24, shade: .15, dark: .35, veil: .10, sun: .92, amb: 1.06, mist: 4, haze: 1.5, wet: .15, rain: 0, wind: .25, ray: 1.7 },
  storm: { name: 'Storm', cloud: .95, shade: .75, dark: .5, veil: .95, sun: .26, amb: .86, mist: 2.6, haze: 2.4, wet: 1, rain: 1, wind: 1.7, ray: .5 },
  after: { name: 'After the storm', cloud: .60, shade: .40, dark: .54, veil: .16, sun: 1.1, amb: 1.04, mist: 1.8, haze: 1.1, wet: .75, rain: 0, wind: .8, ray: 1.9 },
};
const NEXT = { clear: ['clouds', 200, 320], clouds: ['storm', 120, 200], storm: ['after', 110, 170], after: ['clear', 130, 200], mist: ['clear', 120, 180] }, DROPS = 1300, V3 = THREE.Vector3;
export class Weather {
  constructor(engine) {
    this.e = engine; this.mode = 'auto'; this.kind = 'clear'; this.now = { ...KINDS.clear }; this.left = 260; this.base = null; this.t = 0; this.flash = 0; this.bolt = 9;
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(DROPS * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = DROPS;
    this.u = { uAt: { value: new V3() }, uFall: { value: new V3() }, uV: { value: new V3() }, uK: { value: 0 }, uL: { value: new THREE.Color() } };
    this.m = new THREE.Mesh(g, overMat(this.u, engine.post.fxU, `attribute vec4 aR; uniform vec3 uAt,uFall,uV; uniform float uK; varying vec2 vQ; varying float vA;
      void main(){ const vec3 B=vec3(26.,18.,26.); vec3 c=mod(aR.xyz*B+uFall*(.85+.3*aR.w)-uAt,B)-B*.5, v=normalize(uV); float d=length(c.xz), len=.35+.45*aR.w; vec3 p=c-v*len*position.y, s=normalize(cross(v,normalize(c+1e-3))); p+=s*position.x*max(.0045,d*.0012); vQ=position.xy; vA=step(aR.w,uK)*smoothstep(13.,9.,d)*smoothstep(1.1,2.4,d); if(vA<=0.) p=vec3(0.); vec4 mv=viewMatrix*vec4(cameraPosition+p,1.); vZ=-mv.z; gl_Position=projectionMatrix*mv; }`,
    'varying vec2 vQ; varying float vA; uniform vec3 uL; void main(){ if(gap()<0.) discard; float a=(1.-vQ.x*vQ.x)*smoothstep(0.,.3,vQ.y)*smoothstep(1.,.5,vQ.y)*vA*.62; gl_FragColor=vec4(uL*a,a*.55); }'));
    this.m.frustumCulled = false; this.m.renderOrder = 19; engine.over.add(this.m);
  }
  set(mode, quick) { this.mode = mode; if (mode !== 'auto') { this.kind = KINDS[mode] ? mode : 'clear'; } else this.left = 200; if (quick) { const k = KINDS[this.kind]; for (const n in this.now) if (n !== 'name') this.now[n] = k[n]; this.e.post.clouds.amt = this.now.cloud; } }
  // called every frame after setTime: moves towards the current kind, then bends the light of the hour to it
  light(dt) {
    const n = this.now, k = KINDS[this.kind]; if (this.mode === 'auto' && (this.left -= dt) < 0) { const [to, a, b] = NEXT[this.kind]; this.kind = this.kind === 'after' && S.elev < 14 && S.elev > -4 ? 'mist' : to; this.left = a + Math.random() * (b - a); }
    for (const i in n) if (i !== 'name') n[i] += (k[i] - n[i]) * (1 - Math.exp(-dt / (i === 'wet' && k.wet < n.wet ? 45 : i === 'rain' ? 9 : 16)));
    const day = 1 - S.night, v = n.veil, low = Math.max(0, 1 - Math.abs(S.elev - 5) / 16); this.low = low; if ((this.bolt -= dt) < 0) { this.bolt = 9 + Math.random() * 14; if (n.rain > .6) { this.flash = 1; this.thunder(); } } this.flash = Math.max(0, this.flash - dt * 2.2);
    S.ki *= n.sun; S.ai *= n.amb; if (v > .01) { const g = (c, r, q, b, w) => { const l = c.r * .3 + c.g * .59 + c.b * .11; c.r += (l * r - c.r) * w; c.g += (l * q - c.g) * w; c.b += (l * b - c.b) * w; }; g(S.zen, .72, .86, 1.12, v * .75); g(S.hor, .60, .70, .80, v * .72); g(S.sun, .62, .66, .70, v * .70); g(S.key, .96, 1, 1.05, v * .6); g(S.sky, .92, 1, 1.14, v * .5); }
    if (this.flash > 0) { const f = this.flash * this.flash; S.ai *= 1 + f * .7; S.hor.multiplyScalar(1 + f * .5); }
    U.uSunCol.value.copy(S.key).multiplyScalar(S.ki * .5); U.uSkyA.value.copy(S.zen); U.uSkyB.value.copy(S.hor);
    AIR.uShade.value.x = n.dark * day; AIR.uShade.value.y = n.shade; AIR.uWet.value = n.wet;
    AIR.uMist.value.y = (1 / 11000) * n.mist * (1 + low * 2.2) * (1 - S.night * .35); this.haze = n.haze * (1 + low * .25); this.ray = n.ray * (.75 + low * .85);
  }
  update(dt, inside, sound) {
    const e = this.e, a = e.abs, n = this.now, G = AIR.uGust.value, c = .8, s = .6, sp = 2.5 + n.wind * 5.5; if ((this.t -= dt) < 0) { this.t = .7; let lo = 1e9; for (let i = 0; i < 12; i++) { const q = i * .5236, r = i % 2 ? 900 : 2600; lo = Math.min(lo, e.world.heightAt(a.x + Math.cos(q) * r, a.z + Math.sin(q) * r)); } this.floor = Math.min(lo, e.world.heightAt(a.x, a.z)); if (this.base === null || Math.abs(this.floor - this.base) > 700) this.base = this.floor; }
    this.base += (this.floor - this.base) * Math.min(1, dt * .25); AIR.uMist.value.x = this.base + 14; AIR.uMist.value.z = 70 + 22 * n.mist; AIR.uMist.value.w = (AIR.uMist.value.w + dt * (.4 + n.wind)) % 7700; G.x = (G.x + c * sp * dt) % 88000; G.y = (G.y + s * sp * dt) % 88000; G.z = n.wind; AIR.uShade.value.z += c * 13 * dt; AIR.uShade.value.w += s * 13 * dt;
    const cold = a.y > U.uSnow.value - 120, on = inside ? 0 : n.rain; this.snow = cold ? on : 0; const u = this.u; u.uK.value = cold ? 0 : on * (e.quality ? 1 : .5); this.m.visible = u.uK.value > .01; u.uV.value.set(c * n.wind * 3.2, -15, s * n.wind * 3.2); u.uFall.value.addScaledVector(u.uV.value, dt); for (const [k, B] of [['x', 26], ['y', 18], ['z', 26]]) u.uFall.value[k] %= B * 400; u.uAt.value.set(a.x % (26 * 400), a.y % (18 * 400), a.z % (26 * 400)); u.uL.value.r = S.hor.r * .9 + .05; u.uL.value.g = S.hor.g * .9 + .06; u.uL.value.b = S.hor.b * .9 + .08; this.noise(sound, cold ? 0 : on); this.snd = sound;
  }
  noise(s, k) { // rain, made of the same noise as the wind
    if (!s?.on || !s.c) return; if (!this.g) { if (k < .02) return; const c = s.c, n = c.createBufferSource(), h = c.createBiquadFilter(), l = c.createBiquadFilter(); this.g = c.createGain(); this.g.gain.value = 0; n.buffer = s.noise; n.loop = true; h.type = 'highpass'; h.frequency.value = 900; l.type = 'lowpass'; l.frequency.value = 6200; n.connect(h); h.connect(l); l.connect(this.g); this.g.connect(s.road); n.start(); } if (Math.abs((this.gk ?? -1) - k) > .01) { this.gk = k; this.g.gain.setTargetAtTime(k * .055, s.c.currentTime, .4); }
  }
  thunder() { const s = this.snd; if (!s?.on) return; const d = 1 + Math.random() * 2.5; s.burst(150, 3.4, .5, d, .5, 'lowpass'); s.burst(75, 4.5, .6, d + .35, .5, 'lowpass'); s.burst(300, 1.1, .16, d, .5, 'lowpass'); }
}
