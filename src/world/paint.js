import * as THREE from 'three';
import { U } from './materials.js';
// The painted ground. One coarse picture covers the whole map. Every tile near the camera brings a sharper one and, in towns, the
// distance to the edge of paved ground. 64 tiles share two texture arrays; uLay says which tile sits where and how far it has faded in.
export const G = 260, P = 515;
const layers = (n, ch, format) => { const t = new THREE.DataArrayTexture(new Uint8Array(n * n * ch * 64), n, n, 64); t.format = format; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
const slot = (t) => (t.x & 7) + (t.z & 7) * 8;
export class Paint {
  constructor() {
    this.rgb = U.uGnd.value = layers(G, 4, THREE.RGBAFormat); this.pav = U.uPav.value = layers(P, 1, THREE.RedFormat); this.lay = new Float32Array(256).fill(-1); this.todo = []; this.own = []; this.fading = new Set();
    const t = this.tab = U.uLay.value = new THREE.DataTexture(this.lay, 8, 8, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  }
  async init(url) { const r = await fetch(url), b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; U.uFar.value = t; }
  has(t) { return this.own[slot(t)] === t; }
  add(t, pic) { if (pic) { this.own[slot(t)] = t; this.todo.push([t, pic]); } }
  update(dt) { // at most one new tile per frame, then a short fade
    while (this.todo.length) {
      const [t, p] = this.todo.shift(); const i = slot(t), L = this.lay; if (this.own[i] !== t) continue; this.rgb.image.data.set(p.rgb, i * G * G * 4); this.rgb.addLayerUpdate(i); this.rgb.needsUpdate = true;
      if (p.pave) { this.pav.image.data.set(p.pave, i * P * P); this.pav.addLayerUpdate(i); this.pav.needsUpdate = true; } L[i * 4] = t.x; L[i * 4 + 1] = t.z; L[i * 4 + 2] = 0; L[i * 4 + 3] = p.pave ? 1 : 0; this.fading.add(i); break;
    }
    if (this.fading.size) { for (const i of this.fading) if ((this.lay[i * 4 + 2] = Math.min(1, this.lay[i * 4 + 2] + dt * 2.5)) === 1) this.fading.delete(i); this.tab.needsUpdate = true; }
  }
  paved(x, z) { // metres inside paved ground, negative on grass
    const tx = Math.floor(x / 2048), tz = Math.floor(z / 2048), i = (tx & 7) + (tz & 7) * 8, L = this.lay; if (L[i * 4] !== tx || L[i * 4 + 1] !== tz || !L[i * 4 + 3]) return -16;
    const a = (x - tx * 2048) / 4 + 1, b = (z - tz * 2048) / 4 + 1, c = Math.floor(a), d = Math.floor(b), u = a - c, v = b - d, k = i * P * P + d * P + c, D = this.pav.image.data; return ((D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + P] * (1 - u) + D[k + P + 1] * u) * v - 128) / 8;
  }
}
