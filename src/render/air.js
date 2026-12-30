import * as THREE from 'three';
// The air between you and the mountains: haze that thins with height, mist that lies in the valleys, cloud shadows that wander over the land, and the wind. Every shader reads the same numbers, so they always agree.
const N = 256;
// A noise picture that tiles. Its values are spread evenly from 0 to 1, so "35 percent of the land lies in cloud shadow" is simply a threshold
function noise(seed, oct) {
  const h = (x, y, s) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }, v = new Float32Array(N * N);
  for (let o = 0, f = 4, a = 1; o < oct; o++, f *= 2, a *= .5) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = x / N * f, Y = y / N * f, i = X | 0, j = Y | 0; let u = X - i, w = Y - j; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const k = (i + 1) % f, l = (j + 1) % f; v[y * N + x] += a * ((h(i, j, o) * (1 - u) + h(k, j, o) * u) * (1 - w) + (h(i, l, o) * (1 - u) + h(k, l, o) * u) * w); }
  const ix = Uint32Array.from(v, (_, i) => i).sort((a, b) => v[a] - v[b]), r = new Uint8Array(N * N); for (let i = 0; i < ix.length; i++) r[ix[i]] = i / ix.length * 256; return r;
}
const A = noise(3, 5), B = noise(71, 6), px = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { px[i * 4] = A[i]; px[i * 4 + 1] = B[i]; px[i * 4 + 3] = 255; }
const tex = new THREE.DataTexture(px, N, N); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
// uMist: height of the valley floor, density there per metre, metres until it thins to a third, how patchy. uShade: how dark cloud shadows are, how much land they cover. uGust: how far the wind has blown, its strength. uWet: 0 dry to 1 soaked
export const AIR = { uNz: { value: tex }, uMist: { value: new THREE.Vector4(1600, 1 / 9000, 90, .7) }, uShade: { value: new THREE.Vector4(.5, .34, 0, 0) }, uGust: { value: new THREE.Vector3(0, 0, .6) }, uWet: { value: 0 } };
// for surfaces
export const LAND = `uniform sampler2D uNz; uniform vec4 uShade; uniform vec3 uGust; uniform float uWet;
float gust(vec2 p){ return textureLod(uNz,(p-uGust.xy)/88.,0.).r*.65+textureLod(uNz,(p-uGust.xy*1.3)/31.,0.).g*.35; }
float cloudSun(vec3 w){ vec2 p=(w.xz-uShade.zw)/6400.; float n=textureLod(uNz,p,0.).r*.84+textureLod(uNz,p*4.3+.37,0.).g*.16; return 1.-uShade.x*smoothstep(.90-uShade.y,1.12-uShade.y,n); }`;
// the same on the processor, for vehicles that take their sun as one number
export function cloudSun(x, z) { const s = AIR.uShade.value, g = (d, u, v) => { u = (u - Math.floor(u)) * N; v = (v - Math.floor(v)) * N; const i = u | 0, j = v | 0, a = u - i, b = v - j, q = (m, n) => d[(n % N) * N + m % N] / 255; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; }, p = (x - s.z) / 6400, r = (z - s.w) / 6400, n = g(A, p, r) * .84 + g(B, p * 4.3 + .37, r * 4.3 + .37) * .16, t = Math.max(0, Math.min(1, (n - .9 + s.y) / .22)); return 1 - s.x * t * t * (3 - 2 * t); }
// for the picture: colour of the air and how much of it stands in front of something t metres away. Needs uCam uZen uHor uSunC uSunD uFog uNight uTun
export const HAZE = `uniform sampler2D uNz; uniform vec4 uMist;
float below(float y){ float h=y-uMist.x, H=uMist.z; return h>0.?H*(1.-exp(-h/H)):-3.*H*(1.-exp(h/(3.*H))); }
vec4 airTo(vec3 rd,float t,float open){ float y0=uCam.y, dy=abs(rd.y)<1e-4?1e-4:rd.y, H=2300., a=exp(-max(y0-1500.,0.)/H); float od=max(a*H*(1.-exp(-dy*min(t,3e5)/H))/dy,0.)*uFog; od*=open;
  float s=min(t,2600.); vec2 q=(uCam.xz+rd.xz*s)/2100.+uMist.w*vec2(.013,.009); float n=textureLod(uNz,q,0.).r*.7+textureLod(uNz,q*3.1+.2,0.).g*.3; float m=uMist.y*abs(below(y0+dy*min(t,6e4))-below(y0))/abs(dy)*mix(.45,1.55,n);
  float f=(1.-exp(-od-m))*(1.-uTun), c=max(dot(rd,uSunD),0.), c2=c*c, c8=c2*c2*c2*c2; vec3 cool=mix(uHor,uZen,.30), col=mix(cool,uSunC,(c2*.20+c8*.26)*(1.-uNight*.7)); col=mix(col,mix(uHor*.94+uZen*.10,uSunC,.10+.24*c2+.22*c8),clamp(m/(od+m+.02),0.,1.)*.75); return vec4(col*mix(1.,.8,uNight),clamp(f,0.,1.)); }`;
