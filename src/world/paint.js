import * as THREE from 'three';
import { U } from './materials.js';
// The painted ground. One coarse picture covers the whole map. Every tile near the camera brings a sharper one and, in towns, the
// distance to the edge of paved ground. 64 tiles share two texture arrays; uLay says which tile sits where and how far it has faded in.
export const G = 260, P = 515;
const layers = (n, ch, format) => { const t = new THREE.DataArrayTexture(new Uint8Array(n * n * ch * 64), n, n, 64); t.format = format; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.mipmaps = Array(Math.floor(Math.log2(n)) + 1).fill(null); t.anisotropy = ch > 1 ? 1 : 2; t.needsUpdate = true; return t; };
const slot = (t) => (t.x & 7) + (t.z & 7) * 8;
export class Paint {
  constructor() {
    this.rgb = U.uGnd.value = layers(G, 4, THREE.RGBAFormat); this.pav = U.uPav.value = layers(P, 1, THREE.RedFormat); this.lay = new Float32Array(256).fill(-1); this.todo = []; this.own = []; this.fading = new Set();
    const t = this.tab = U.uLay.value = new THREE.DataTexture(this.lay, 8, 8, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  }
  async init(url) { const r = await fetch(url), b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2; t.needsUpdate = true; U.uFar.value = t; }
  // The smaller copies of a layer come ready made from the worker: letting the card make them would redo all 64 layers for every new tile.
  put(tex, i, n, ch, all) {
    tex.image.data.set(all.subarray(0, n * n * ch), i * n * n * ch); tex.addLayerUpdate(i); tex.needsUpdate = true; const r = this.r, gl = r.getContext(), A = gl.TEXTURE_2D_ARRAY; r.initTexture(tex); r.state.bindTexture(A, r.properties.get(tex).__webglTexture); r.state.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (let l = 1, s = n >> 1, p = n * n * ch; s; l++, s >>= 1) gl.texSubImage3D(A, l, 0, 0, i, s, s, 1, ch === 4 ? gl.RGBA : gl.RED, gl.UNSIGNED_BYTE, all.subarray(p, p += s * s * ch)); r.state.unbindTexture();
  }
  has(t) { return this.own[slot(t)] === t; }
  add(t, pic) { if (pic) { this.own[slot(t)] = t; this.todo.push([t, pic]); } }
  update(dt) { // at most one new tile per frame, then a short fade
    while (this.todo.length) {
      const [t, p] = this.todo.shift(); const i = slot(t), L = this.lay; if (this.own[i] !== t) continue; this.put(this.rgb, i, G, 4, p.rgb);
      if (p.pave) this.put(this.pav, i, P, 1, p.pave); L[i * 4] = t.x; L[i * 4 + 1] = t.z; L[i * 4 + 2] = 0; L[i * 4 + 3] = p.pave ? 1 : 0; this.fading.add(i); break;
    }
    if (this.fading.size) { for (const i of this.fading) if ((this.lay[i * 4 + 2] = Math.min(1, this.lay[i * 4 + 2] + dt * 2.5)) === 1) this.fading.delete(i); this.tab.needsUpdate = true; }
  }
  paved(x, z) { // metres inside paved ground, negative on grass
    const tx = Math.floor(x / 2048), tz = Math.floor(z / 2048), i = (tx & 7) + (tz & 7) * 8, L = this.lay; if (L[i * 4] !== tx || L[i * 4 + 1] !== tz || !L[i * 4 + 3]) return -16;
    const a = (x - tx * 2048) / 4 + 1, b = (z - tz * 2048) / 4 + 1, c = Math.floor(a), d = Math.floor(b), u = a - c, v = b - d, k = i * P * P + d * P + c, D = this.pav.image.data; return ((D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + P] * (1 - u) + D[k + P + 1] * u) * v - 128) / 8;
  }
}
