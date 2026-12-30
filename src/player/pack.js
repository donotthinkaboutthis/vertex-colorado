import * as THREE from 'three';
// Models made in tools/models: every file holds named parts with places, shading and a colour from a small palette
export async function loadPack(url) {
  let r; for (let i = 0; ; i++) { try { r = await fetch(url); if (r.ok) break; throw new Error(r.status); } catch (e) { if (i > 3) throw e; await new Promise((f) => setTimeout(f, 400 * 2 ** i)); } }
  let b = await r.arrayBuffer(); const h = new Uint8Array(b); if (h[0] === 31 && h[1] === 139) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(b).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), pal = head.pal.map(([c, g]) => { const k = new THREE.Color(c); return c === '#ff00ff' ? [1, 0, 1, g] : [k.r, k.g, k.b, g]; }), out = {}; let o = 4 + n;
  for (const p of head.parts) {
    const v = p.v, q = new Uint16Array(b, o, v * 3), N = new Int8Array(b, o + v * 6, v * 3), C = new Uint8Array(b, o + v * 9, v); o += v * 10; o += (4 - v * 10 % 4) % 4; let T = null; if (p.t) { const t = new Uint16Array(b, o, v * 2); o += v * 4; T = new Uint16Array(v * 2); for (let i = 0; i < v; i++) { T[i * 2] = t[i]; T[i * 2 + 1] = t[v + i]; } } const ib = p.w === 2 ? new Uint16Array(b, o, p.i) : new Uint32Array(b.slice(o, o + p.i * 4)); o += p.i * p.w; o += (4 - p.i * p.w % 4) % 4;
    const P = new Float32Array(v * 3), M = new Float32Array(v * 3), K = new Float32Array(v * 3), G = new Float32Array(v); for (let i = 0; i < v; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = p.lo[k] + q[k * v + i] / 65535 * p.sz[k]; M[i * 3 + k] = N[k * v + i] / 127; } const c = pal[C[i]]; K[i * 3] = c[0]; K[i * 3 + 1] = c[1]; K[i * 3 + 2] = c[2]; G[i] = c[3]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(M, 3)); g.setAttribute('color', new THREE.BufferAttribute(K, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(G, 1)); g.userData.pal = C; if (T) g.setAttribute('aT', new THREE.BufferAttribute(T, 2, true)); g.setIndex(new THREE.BufferAttribute(ib, 1)); g.computeBoundingBox(); out[p.n] = g;
  }
  Object.defineProperty(out, 'pal', { value: head.pal.map((p) => p[0]) }); return out;
}
