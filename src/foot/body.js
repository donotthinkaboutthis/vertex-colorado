import * as THREE from 'three';
import { mat } from '../player/models.js';
import { Part, hex } from '../player/build.js';
const STRAP = hex('#3b3a34');
// A square parachute in the colours of the Colorado flag
export function canopy() {
  const p = new Part(), BL = hex('#1d4f9a'), WH = hex('#f3efe6'), RD = hex('#c2302b'), GO = hex('#f0b428'), n = 14, R = 5.4, span = 1.25, at = (i, z, t) => { const a = (i / n - .5) * span * 1.6, r = R + t; return [Math.sin(a) * r, Math.cos(a) * r - .2, z]; };
  for (let i = 0; i < n; i++) { const c = i < 4 || i > 9 ? BL : WH, mid = i === 6 || i === 7; const prof = [[-1.35, .16], [-.9, .46], [-.1, .42], [.75, .18], [1.25, .02]], up = (j) => prof.map(([z, t]) => at(j, z, t + (j === i ? 0 : 0))), dn = (j) => prof.map(([z]) => at(j, z, 0)); const a = up(i), b = up(i + 1), m = prof.map(([z, t]) => at(i + .5, z, t + .13)), c0 = dn(i), c1 = dn(i + 1);
    for (let k = 0; k + 1 < prof.length; k++) { const q = mid ? (k === 1 || k === 2 ? GO : RD) : i === 5 || i === 8 ? RD : c; p.quad(a[k], m[k], m[k + 1], a[k + 1], q); p.quad(m[k], b[k], b[k + 1], m[k + 1], q); p.quad(a[k + 1], m[k + 1], m[k], a[k], q); p.quad(b[k + 1], b[k], m[k], m[k + 1], q); p.quad(c0[k + 1], c1[k + 1], c1[k], c0[k], q.map((v) => v * .7)); } p.quad(c0[0], c1[0], b[0], a[0], hex('#20222a')); }
  const line = (a, b, w = .008) => { for (const [x, z] of [[w, 0], [0, w]]) { p.quad([a[0] - x, a[1], a[2] - z], [a[0] + x, a[1], a[2] + z], [b[0] + x, b[1], b[2] + z], [b[0] - x, b[1], b[2] - z], STRAP); p.quad([b[0] - x, b[1], b[2] - z], [b[0] + x, b[1], b[2] + z], [a[0] + x, a[1], a[2] + z], [a[0] - x, a[1], a[2] - z], STRAP); } };
  for (let i = 0; i <= n; i += 2) for (const z of [-1.1, .9]) { const s = i < n / 2 ? -1 : 1; line([s * .22, 1.35, z * .08], at(i, z, 0)); } const m = new THREE.Mesh(p.geo(), mat); m.castShadow = true; m.frustumCulled = false; return m;
}
const V3 = THREE.Vector3, ARM = .30, FORE = .29;
const _d = new V3(), _e = new V3(), _u = new V3(), _q = new THREE.Quaternion(), DOWN = new V3(0, -1, 0);
// Bends an arm so that the hand reaches a point. All in the space of the chest
export function reach(arm, fore, to, s, out = .55) {
  _d.copy(to).sub(arm.position); const L = Math.min(ARM + FORE - .006, Math.max(.12, _d.length())); _d.normalize(); const c = (ARM * ARM + L * L - FORE * FORE) / (2 * ARM * L), a = Math.acos(Math.max(-1, Math.min(1, c))); _u.set(s * out, -1, .25).addScaledVector(_d, -(_d.x * s * out - _d.y + _d.z * .25)).normalize(); _e.copy(_d).multiplyScalar(Math.cos(a)).addScaledVector(_u, Math.sin(a)); arm.quaternion.setFromUnitVectors(DOWN, _e); _u.copy(_d).multiplyScalar(L).addScaledVector(_e, -ARM).normalize(); fore.quaternion.copy(arm.quaternion).invert().multiply(_q.setFromUnitVectors(DOWN, _u));
}
