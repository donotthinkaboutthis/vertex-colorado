import * as THREE from 'three';
import { Form, mat } from '../player/models.js';
import { Part, hex, PAINT } from '../player/build.js';
// The person you play: a jointed body for the view from behind, a pair of gloved arms for first person, and the parachute.
const V3 = THREE.Vector3, JEAN = hex('#2f3d55'), JEAN2 = hex('#26324a'), BOOT = hex('#4a3020'), SOLE = hex('#1c1a1b'), GLOVE = hex('#2a2a2e'), PAD = hex('#8a7a58'), SKIN = hex('#d79c78'), HAIR = hex('#3a2418'), STRAP = hex('#3b3a34'), BAG = hex('#5d6244'), CAP = hex('#e8e0cf'), LENS = hex('#1a2430');
export const ARM = .30, FORE = .29, LEG = .44, SHIN = .45, HIP = .95;

export function hero() {
  const f = new Form(), J = (...a) => f.joint(...a), A = (j, b) => f.add(j, b);
  J('hip', null, 0, HIP, 0); J('torso', 'hip', 0, .06, 0); J('head', 'torso', 0, .53, -.01); J('mount', 'torso', .12, .33, -.26);
  A('hip', (p) => { p.limb([[0, .10, 0, .160, .112], [0, 0, 0, .172, .118], [0, -.10, 0, .150, .108]], JEAN, { n: 12 }); p.limb([[0, .10, 0, .166, .118], [0, .055, 0, .168, .120]], BOOT, { n: 12 }); p.box(0, .078, -.119, .05, .04, .015, hex('#c9b06a')); p.mirror((s) => p.soft(s * .172, .01, .01, .06, .12, .12, .02, STRAP)); });
  A('torso', (p) => {
    p.limb([[0, .0, 0, .158, .108], [0, .12, 0, .168, .115], [0, .26, -.004, .192, .126], [0, .37, 0, .200, .116], [0, .44, 0, .135, .088]], PAINT, { n: 14 }); p.limb([[0, .42, 0, .092, .082], [0, .475, -.004, .080, .076]], CAP, { n: 10 }); p.limb([[0, .45, 0, .054, .056], [0, .55, -.01, .050, .052]], SKIN, { n: 8 });
    p.mirror((s) => { p.tube([[s * .095, .435, .03, .024, .008], [s * .10, .40, -.095, .024, .008], [s * .105, .25, -.128, .024, .008], [s * .115, .06, -.112, .024, .008]], STRAP, { n: 6 }); p.soft(s * .085, .13, -.128, .10, .11, .05, .015, BAG); }); p.box(0, .28, -.130, .20, .022, .014, STRAP);
    p.soft(0, .24, .185, .32, .42, .17, .05, BAG, { tb: .9 }); p.soft(0, .16, .285, .22, .20, .06, .02, STRAP); p.limb([[0, .02, .20, .15, .05], [0, .035, .20, .15, .05]], hex('#c86a2a'), { n: 8 }); });
  A('head', (p) => {
    p.ball(0, .115, -.012, .088, .122, .104, SKIN, { n: 14, m: 9 }).ball(0, .138, .012, .096, .108, .108, HAIR, { n: 14, m: 5, a0: -30, a1: 90 }).ball(0, .10, .034, .091, .10, .084, HAIR, { n: 12, m: 5 }).ball(0, .098, -.114, .014, .018, .022, SKIN, { n: 6, m: 4 });
    p.ball(0, .155, .004, .104, .098, .118, CAP, { n: 14, m: 5, a0: 0 }); p.box(0, .162, -.150, .15, .012, .10, CAP, { tx: .8, bev: .02, rx: .14 }); p.soft(0, .128, -.092, .172, .042, .05, .016, LENS); p.mirror((s) => p.ball(s * .092, .105, .004, .014, .026, .02, SKIN, { n: 6, m: 4 })); });
  for (const s of [-1, 1]) {
    const n = s > 0 ? 'R' : 'L'; J('arm' + n, 'torso', s * .205, .375, 0); J('fore' + n, 'arm' + n, 0, -ARM, 0);
    A('arm' + n, (p) => { p.limb([[0, .02, 0, .062, .064], [0, -.10, 0, .056, .060], [0, -.22, 0, .050, .054], [0, -ARM, 0, .047, .050]], PAINT, { n: 9 }); });
    A('fore' + n, (p) => { p.limb([[0, .01, 0, .048, .050], [0, -.10, 0, .046, .048], [0, -.20, 0, .040, .042]], PAINT, { n: 9 }); p.soft(0, -.01, .034, .07, .10, .03, .012, STRAP); p.limb([[0, -.18, 0, .044, .046], [0, -.235, 0, .038, .040]], GLOVE, { n: 9 }); p.soft(0, -FORE, -.006, .046, .10, .085, .018, GLOVE); p.tube([[-s * .03, -FORE + .02, -.02, .012, .012], [-s * .036, -FORE - .02, -.045, .012, .012]], GLOVE, { n: 6 }); });
    J('thigh' + n, 'hip', s * .092, -.05, 0); J('shin' + n, 'thigh' + n, 0, -LEG, 0); J('foot' + n, 'shin' + n, 0, -SHIN + .02, 0);
    A('thigh' + n, (p) => { p.limb([[0, .02, 0, .090, .100], [0, -.14, 0, .084, .092], [0, -.32, 0, .068, .074], [0, -LEG, 0, .062, .066]], JEAN, { n: 10 }); if (s > 0) { p.soft(.085, -.16, 0, .035, .17, .085, .012, STRAP); p.box(.092, -.08, -.005, .03, .05, .04, SOLE); } });
    A('shin' + n, (p) => { p.limb([[0, 0, 0, .062, .066], [0, -.12, .008, .064, .070], [0, -.28, 0, .056, .060], [0, -.34, 0, .060, .064]], JEAN2, { n: 10 }); p.soft(0, -.01, -.052, .10, .13, .04, .018, SOLE); p.limb([[0, -.31, 0, .058, .062], [0, -.42, 0, .054, .060]], BOOT, { n: 9 }); });
    A('foot' + n, (p) => { p.soft(0, -.015, -.045, .094, .075, .27, .035, BOOT, { tf: .82 }); p.soft(0, -.052, -.045, .102, .03, .285, .012, SOLE); });
  }
  f.size = [.6, 1.8, .4]; return f;
}
// Two arms that hold the gun in first person. Each one ends in a hand at the origin and runs back to the elbow
export function gloves() {
  const mk = (s) => { const p = new Part(); // s: 1 right hand on the grip, -1 left hand under the barrel
    const E = s > 0 ? [.085, -.20, .30] : [-.135, -.185, .25], at = (k, a, b) => [E[0] * k, E[1] * k - .01, E[2] * k + .03, a, b]; p.tube([at(.16, .030, .032), at(.42, .040, .043), at(.75, .048, .052), at(1.1, .055, .060)], PAINT, { n: 14 }); p.tube([at(.10, .034, .036), at(.24, .037, .040)], GLOVE, { n: 14 }); p.tube([at(.255, .0385, .041), at(.275, .0390, .042)], PAD, { n: 14 });
    if (s > 0) { p.soft(.006, -.012, .022, .050, .085, .066, .022, GLOVE); for (let i = 0; i < 3; i++) p.tube([[.024, -.008 - i * .023, .010, .011, .0115], [.022, -.010 - i * .023, -.022, .011, .0115], [-.004, -.011 - i * .023, -.034, .0105, .011], [-.024, -.011 - i * .023, -.020, .010, .0105]], GLOVE, { n: 8 }); p.tube([[.024, .020, .012, .010, .010], [.024, .022, -.028, .010, .010], [.012, .020, -.052, .009, .009]], GLOVE, { n: 8 }); p.tube([[-.018, .020, .030, .012, .012], [-.027, .024, -.004, .011, .011], [-.026, .024, -.030, .010, .010]], GLOVE, { n: 8 }); p.soft(.030, .0, .02, .010, .05, .045, .005, PAD); }
    else { p.soft(-.004, -.030, .006, .066, .032, .088, .015, GLOVE); for (let i = 0; i < 4; i++) p.tube([[-.012, -.030, -.030 + i * .023, .0105, .011], [.026, -.024, -.032 + i * .023, .0105, .011], [.036, .002, -.032 + i * .022, .0100, .0105], [.028, .020, -.030 + i * .022, .009, .0095]], GLOVE, { n: 8 }); p.tube([[-.030, -.020, .020, .012, .012], [-.037, .006, -.004, .011, .011], [-.033, .024, -.022, .010, .010]], GLOVE, { n: 8 }); p.soft(-.006, -.049, .006, .046, .008, .05, .004, PAD); }
    const m = new THREE.Mesh(p.geo(), mat); m.frustumCulled = false; return m; };
  return [mk(-1), mk(1)];
}
// A square parachute in the colours of the Colorado flag
export function canopy() {
  const p = new Part(), BL = hex('#1d4f9a'), WH = hex('#f3efe6'), RD = hex('#c2302b'), GO = hex('#f0b428'), n = 14, R = 5.4, span = 1.25, at = (i, z, t) => { const a = (i / n - .5) * span * 1.6, r = R + t; return [Math.sin(a) * r, Math.cos(a) * r - .2, z]; };
  for (let i = 0; i < n; i++) { const c = i < 4 || i > 9 ? BL : WH, mid = i === 6 || i === 7; const prof = [[-1.35, .16], [-.9, .46], [-.1, .42], [.75, .18], [1.25, .02]], up = (j) => prof.map(([z, t]) => at(j, z, t + (j === i ? 0 : 0))), dn = (j) => prof.map(([z]) => at(j, z, 0)); const a = up(i), b = up(i + 1), m = prof.map(([z, t]) => at(i + .5, z, t + .13)), c0 = dn(i), c1 = dn(i + 1);
    for (let k = 0; k + 1 < prof.length; k++) { const q = mid ? (k === 1 || k === 2 ? GO : RD) : i === 5 || i === 8 ? RD : c; p.quad(a[k], m[k], m[k + 1], a[k + 1], q); p.quad(m[k], b[k], b[k + 1], m[k + 1], q); p.quad(a[k + 1], m[k + 1], m[k], a[k], q); p.quad(b[k + 1], b[k], m[k], m[k + 1], q); p.quad(c0[k + 1], c1[k + 1], c1[k], c0[k], q.map((v) => v * .7)); } p.quad(c0[0], c1[0], b[0], a[0], hex('#20222a')); }
  const line = (a, b, w = .008) => { for (const [x, z] of [[w, 0], [0, w]]) { p.quad([a[0] - x, a[1], a[2] - z], [a[0] + x, a[1], a[2] + z], [b[0] + x, b[1], b[2] + z], [b[0] - x, b[1], b[2] - z], STRAP); p.quad([b[0] - x, b[1], b[2] - z], [b[0] + x, b[1], b[2] + z], [a[0] + x, a[1], a[2] + z], [a[0] - x, a[1], a[2] - z], STRAP); } };
  for (let i = 0; i <= n; i += 2) for (const z of [-1.1, .9]) { const s = i < n / 2 ? -1 : 1; line([s * .22, 1.35, z * .08], at(i, z, 0)); } const m = new THREE.Mesh(p.geo(), mat); m.castShadow = true; m.frustumCulled = false; return m;
}
const _d = new V3(), _e = new V3(), _u = new V3(), _q = new THREE.Quaternion(), DOWN = new V3(0, -1, 0);
// Bends an arm so that the hand reaches a point. All in the space of the chest
export function reach(arm, fore, to, s, out = .55) {
  _d.copy(to).sub(arm.position); const L = Math.min(ARM + FORE - .006, Math.max(.12, _d.length())); _d.normalize(); const c = (ARM * ARM + L * L - FORE * FORE) / (2 * ARM * L), a = Math.acos(Math.max(-1, Math.min(1, c))); _u.set(s * out, -1, .25).addScaledVector(_d, -(_d.x * s * out - _d.y + _d.z * .25)).normalize(); _e.copy(_d).multiplyScalar(Math.cos(a)).addScaledVector(_u, Math.sin(a)); arm.quaternion.setFromUnitVectors(DOWN, _e); _u.copy(_d).multiplyScalar(L).addScaledVector(_e, -ARM).normalize(); fore.quaternion.copy(arm.quaternion).invert().multiply(_q.setFromUnitVectors(DOWN, _u));
}
