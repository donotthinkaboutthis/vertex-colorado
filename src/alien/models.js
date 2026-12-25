import { Part, hex } from '../player/build.js';
// Shapes of the invaders. Everything looks along -z, y is up, units are metres.
// Glow codes: 1 steady, 2 slow pulse, 3 lights that run around a rim, 4 brightens with the charge of a weapon.
// From 10 up they mark moving parts of a crawler: 10 to 15 legs, 16 tail, 17 and 18 jaws. The colour VEIN glows by itself.
const PLUM = hex('#4a2866'), MAUVE = hex('#7a4f9e'), DARK = hex('#24142f'), BONE = hex('#e9dcc8'), FLESH = hex('#a05a86'), HULL = hex('#6a6180'), HULL2 = hex('#4a4260'), EDGE = hex('#a79cc0'), LAMP = hex('#1c3a10');
export const VEIN = [0, 1, 0];
const T = Math.PI * 2;

// a bent pipe in any direction: a list of [x, y, z, radius], rib(j, n) makes the outline bumpy
function pipe(p, P, col, { n = 7, glow = 0, rib = null, flat = 1, up = [0, 1, 0] } = {}) {
  const m = P.length, R = []; let s = null;
  for (let i = 0; i < m; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; for (let k = 0; k < 3; k++) d[k] /= l;
    let r = s || (Math.abs(d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) > .95 ? [1, 0, 0] : up); const q = r[0] * d[0] + r[1] * d[1] + r[2] * d[2]; r = [r[0] - d[0] * q, r[1] - d[1] * q, r[2] - d[2] * q]; const w = Math.hypot(...r) || 1; s = r = r.map((v) => v / w); // carried along, so the pipe does not twist
    const e = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]], c = P[i];
    R.push(Array.from({ length: n }, (_, j) => { const t = j / n * T, k = c[3] * (rib ? rib(j, n, i) : 1), u = Math.cos(t) * k * flat, v = Math.sin(t) * k; return [c[0] + r[0] * u + e[0] * v, c[1] + r[1] * u + e[1] * v, c[2] + r[2] * u + e[2] * v]; }));
  }
  return p.skin(R, col, { glow });
}
const spin = (a, r, y, k = 0) => [Math.cos(a) * r, y, Math.sin(a) * r, k];
const lathe = (p, P, n, col, o = {}) => p.skin(P.map(([r, y], i) => Array.from({ length: n }, (_, j) => { const a = (j + .5) / n * T, k = Math.max(.001, r) * (o.rib ? o.rib(j, i) : 1); return [Math.cos(a) * k, y, Math.sin(a) * k]; })), col, o);

// ---- a crawler: six legs, a glowing row of spots along the back and a stinger held over it ----
export function crawler() {
  const p = new Part(), two = (a, b) => (i) => (i < 2 ? a : b);
  p.ball(0, 1.02, .78, .66, .54, .92, two(FLESH, PLUM), { n: 10, m: 6 }).ball(0, 1.06, -.30, .54, .48, .66, two(FLESH, PLUM), { n: 10, m: 6 }).ball(0, 1.12, -1.12, .47, .37, .55, two(FLESH, MAUVE), { n: 10, m: 6 });
  for (const s of [1, -1]) {
    p.ball(s * .21, 1.32, -1.44, .15, .15, .13, LAMP, { n: 7, m: 4, glow: 1 }).ball(s * .40, 1.17, -1.27, .09, .10, .09, LAMP, { n: 6, m: 4, glow: 1 });
    pipe(p, [[s * .24, .98, -1.42, .10], [s * .44, .90, -1.78, .085], [s * .34, .82, -2.10, .055], [s * .10, .80, -2.26, .012]], BONE, { n: 5, glow: s > 0 ? 17 : 18 });
    pipe(p, [[s * .34, 1.42, -.92, .10], [s * .52, 1.70, -.62, .065], [s * .56, 1.92, -.20, .012]], BONE, { n: 5 });
    for (let k = 0; k < 3; k++) { const z = (k - 1) * .58, g = 10 + k * 2 + (s > 0 ? 0 : 1); pipe(p, [[s * .40, 1.02, z, .17], [s * .86, 1.46, z * 1.25, .13], [s * 1.12, 1.52, z * 1.45, .14], [s * 1.36, .80, z * 1.75, .085], [s * 1.58, .0, z * 2.0, .018]], (i) => (i > 1 ? DARK : PLUM), { n: 5, glow: g }); }
  }
  for (const [y, z, r] of [[1.50, .25, .11], [1.56, .62, .15], [1.55, 1.00, .15], [1.42, 1.36, .11]]) p.ball(0, y, z, r, r * .55, r * 1.35, LAMP, { n: 7, m: 4, glow: 2 });
  for (const s of [1, -1]) for (const [y, z] of [[1.34, .42], [1.38, .84]]) p.ball(s * .42, y, z, .08, .07, .12, LAMP, { n: 6, m: 4, glow: 2 });
  pipe(p, [[0, 1.05, 1.52, .26], [0, 1.30, 2.05, .19], [0, 1.88, 2.36, .15], [0, 2.44, 2.12, .13], [0, 2.66, 1.66, .15]], (i) => (i % 2 ? DARK : PLUM), { n: 6, glow: 16 });
  p.ball(0, 2.64, 1.44, .22, .20, .26, LAMP, { n: 7, m: 4, glow: 16.5 }); pipe(p, [[0, 2.60, 1.24, .09], [0, 2.44, .98, .012]], BONE, { n: 5, glow: 16 });
  return p.geo();
}

// ---- the flying saucer ----
export function saucer() {
  const p = new Part(), n = 28, pan = (i, j) => (j % 7 === 0 ? HULL2 : i > 4 ? HULL : i > 2 ? HULL2 : DARK);
  lathe(p, [[1.9, -1.75], [2.8, -1.62], [5.3, -.95], [7.6, -.22], [8.35, .10], [8.45, .34], [7.8, .66], [5.6, 1.22], [3.7, 1.62], [3.4, 1.78]], n, pan);
  lathe(p, [[8.38, .02], [8.72, .16], [8.72, .30], [8.38, .44]], n, EDGE, { caps: false });
  lathe(p, [[.01, -1.70], [1.25, -1.86], [1.95, -1.70]], 16, LAMP, { glow: 1, caps: false }); lathe(p, [[2.35, -1.80], [2.75, -1.92], [3.05, -1.62]], 20, EDGE, { caps: false });
  p.ball(0, 1.55, 0, 3.25, 2.5, 3.25, (i) => (i > 3 ? hex('#3f8a2a') : LAMP), { n: 16, m: 6, a0: 0, glow: 2 }); // the dome
  for (let i = 0; i < 14; i++) { const a = (i + .5) / 14 * T; p.ball(Math.cos(a) * 7.55, .82, Math.sin(a) * 7.55, .34, .24, .34, LAMP, { n: 7, m: 4, glow: 3 }); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * T + .52; pipe(p, [spin(a, 5.2, -.9, .42), spin(a, 5.0, -2.1, .30), spin(a, 4.1, -3.0, .20), spin(a, 3.0, -3.5, .03)], EDGE, { n: 6 }); pipe(p, [spin(a, 3.4, 1.7, .40), spin(a, 4.3, 2.9, .30), spin(a, 5.6, 3.7, .18), spin(a, 7.0, 4.0, .03)], HULL2, { n: 6 }); }
  return p.geo();
}

// ---- the three legged war machine: hood, thigh, shin and foot are separate, tentacles are drawn elsewhere ----
export const LEG = { thigh: 11, shin: 23, hip: 2.7 };
export function hood() {
  const p = new Part(), n = 18, body = [[0, .5, 7.0, .3], [0, .8, 5.6, 1.35], [0, 1.0, 3.4, 2.05], [0, 1.15, .6, 2.45], [0, 1.0, -2.2, 2.30], [0, .6, -4.4, 1.75], [0, .15, -5.9, 1.05], [0, -.1, -6.7, .4]];
  const wide = [.8, 1.55, 1.85, 1.95, 1.85, 1.65, 1.5, 1.2], R = body.map(([x, y, z, r], i) => Array.from({ length: n }, (_, j) => { const a = j / n * T, s = Math.sin(a), low = s < 0 ? .72 : 1; return [x + Math.cos(a) * r * wide[i], y + s * r * low, z]; }));
  p.skin(R, (i, j) => (j >= n / 2 ? (i % 2 ? HULL2 : DARK) : j === 4 ? EDGE : (i + (j < 4 ? 1 : 0)) % 3 === 2 ? HULL2 : HULL));
  p.ball(0, .30, -6.35, .95, .72, .62, LAMP, { n: 12, m: 6, glow: 4 }); for (const s of [1, -1]) { p.ball(s * 2.15, .85, -5.0, .62, .42, .55, LAMP, { n: 9, m: 5, glow: 1 }); pipe(p, [[s * .5, 1.75, -5.9, .22], [s * 1.7, 1.85, -5.5, .34], [s * 3.2, 1.35, -4.0, .30], [s * 4.3, 1.1, -1.8, .10]], EDGE, { n: 6 }); pipe(p, [[s * 4.0, 1.3, .8, .55], [s * 5.4, 1.9, 2.6, .36], [s * 6.1, 3.0, 4.6, .06]], HULL2, { n: 6 }); for (let k = 0; k < 4; k++) p.box(s * (4.62 - Math.abs(k - 1.2) * .22), .95, -1.6 + k * 1.15, .30, .22, .72, LAMP, { glow: 2 }); }
  for (const [z, h, l] of [[-2.6, 1.0, 1.4], [-.4, 1.7, 2.1], [2.2, 1.5, 2.0], [4.4, .9, 1.4]]) { const y = 3.1 - Math.abs(z) * .20; p.loft([[[-.16, y - .5, z - l / 2], [.16, y - .5, z - l / 2], [.16, y - .5, z + l / 2], [-.16, y - .5, z + l / 2]], [[-.03, y + h, z + l * .55], [.03, y + h, z + l * .55], [.03, y + h, z + l * .85], [-.03, y + h, z + l * .85]]], HULL2); }
  p.cyl(0, -.85, 0, 2.5, 1.3, 'y', DARK, { s: 14, r2: 2.9 }).cyl(0, -1.62, 0, 1.7, .5, 'y', LAMP, { s: 14, r2: 2.2, glow: 2 }); for (let i = 0; i < 3; i++) { const a = -T / 4 + i / 3 * T; p.ball(Math.cos(a) * LEG.hip, -.7, Math.sin(a) * LEG.hip, .95, .85, .95, HULL2, { n: 9, m: 6 }); }
  for (const [x, z] of [[1.7, -3], [-1.7, -3], [1.5, 2.6], [-1.5, 2.6]]) p.ball(x, -.75, z, .62, .55, .62, FLESH, { n: 8, m: 5 });
  return p.geo();
}
export function thigh() { const p = new Part(); p.limb([[0, 0, 0, .74, .74], [0, 2.5, 0, .62, .66], [0, 6, 0, .46, .52], [0, 9, 0, .50, .58], [0, 11, 0, .66, .66]], (i) => (i % 3 === 1 ? HULL2 : HULL), { n: 9 }); p.box(0, 5.2, .52, .5, 6.4, .34, EDGE, { tx: .5, bev: .1 }); p.ball(0, 11, 0, .92, .92, .92, DARK, { n: 10, m: 6 }); for (const s of [1, -1]) p.ball(s * .72, 11, 0, .32, .55, .55, LAMP, { n: 8, m: 4, glow: 1 }); return p.geo(); }
export function shin() { const p = new Part(); p.limb([[0, 0, 0, .62, .66], [0, 2, 0, .52, .66], [0, 8, 0, .40, .50], [0, 15, 0, .32, .38], [0, 20.5, 0, .26, .28], [0, 23, 0, .30, .30]], (i) => (i > 4 ? DARK : i % 2 ? HULL : HULL2), { n: 8 }); pipe(p, [[0, .4, .3, .42], [0, -1.6, 1.0, .28], [0, -3.4, 1.3, .03]], EDGE, { n: 6 }); for (let k = 0; k < 3; k++) p.box(0, 5 + k * 3.6, .44 - k * .05, .18, 1.5, .16, LAMP, { glow: 2 }); return p.geo(); }
export function foot() { const p = new Part(); p.ball(0, .75, 0, .52, .62, .52, DARK, { n: 8, m: 5 }); for (let i = 0; i < 4; i++) { const a = i / 4 * T + .785; pipe(p, [spin(a, .2, .8, .30), spin(a, 1.05, .72, .24), spin(a, 1.75, .28, .16), spin(a, 2.15, -.1, .02)], i % 2 ? HULL2 : HULL, { n: 6 }); } return p.geo(); }

// ---- the base: a ribbed trunk that carries a glowing heart between six horns ----
export const HIVE = { heart: 25, r: 6.4, foot: 11.5, top: 47 };
export function hive() {
  const p = new Part(), n = 48, rib = (j) => { const k = j % 8; return k === 3 || k === 4 ? .86 : k === 2 || k === 5 ? .93 : 1.04; };
  lathe(p, [[17, -4], [14.2, -.6], [11.6, 1.2], [8.6, 3.4], [6.6, 6.4], [5.5, 10], [5.2, 13.5], [5.9, 16.6], [7.4, 18.8], [7.2, 19.8], [4, 19.2]], n, (i, j) => { const k = j % 8; return k === 3 ? VEIN : k === 2 || k === 4 ? DARK : i % 2 ? PLUM : MAUVE; }, { rib });
  p.ball(0, HIVE.heart, 0, HIVE.r, HIVE.r, HIVE.r, LAMP, { n: 20, m: 12, glow: 4 });
  for (let i = 0; i < 6; i++) { const a = (i + .5) / 6 * T, b = a + .22, big = i % 2 ? 1 : .86; pipe(p, [spin(a, 9.5, -2, 2.3), spin(a, 12.4, 5, 2.05), spin(a + .03, 13.6, 13, 1.85), spin(a + .07, 12.8, 22 * big, 1.65), spin(a + .12, 10.2, 31 * big, 1.35), spin(a + .18, 6.6, 39 * big, .90), spin(b, 3.4, 47 * big, .06)], (k, j) => (k > 3 ? (k > 4 ? BONE : FLESH) : j % 3 === 1 ? DARK : PLUM), { n: 9 }); for (const [r, y] of [[13.9, 8], [14.7, 14], [13.7, 20]]) { const c = a + .03 + (y - 8) * .003; p.ball(Math.cos(c) * r * .985, y * (y > 18 ? big : 1), Math.sin(c) * r * .985, 1.0, 1.35, 1.0, LAMP, { n: 7, m: 5, glow: 2 }); } }
  for (let i = 0; i < 9; i++) { const a = i / 9 * T + .2, w = .16 * (i % 2 ? 1 : -1), l = 1 + (i * 7 % 4) * .12; pipe(p, [spin(a, 8, 1.6, 1.7), spin(a + w * .5, 13 * l, 1.1, 1.25), spin(a + w, 17 * l, .5, .85), spin(a + w * .6, 20.5 * l, -.7, .3)], (k) => (k % 2 ? PLUM : DARK), { n: 7 }); }
  for (let i = 0; i < 14; i++) { const a = i / 14 * T + .1, r = 9.4 + (i * 5 % 3) * 1.6, h = 1.8 + (i * 3 % 4) * .7; pipe(p, [spin(a, r, 1.4, .42), spin(a, r + .5, 1.4 + h * .6, .28), spin(a + .03, r + 1.5, 1.4 + h, .02)], BONE, { n: 5 }); }
  return p.geo();
}
// eggs that stand around the base
export function pod() { const p = new Part(); p.ball(0, 1.75, 0, 1.25, 1.75, 1.25, LAMP, { n: 12, m: 8, glow: 2 }); for (let i = 0; i < 5; i++) { const a = i / 5 * T; pipe(p, [spin(a, 1.9, -.3, .34), spin(a, 1.62, .9, .30), spin(a + .1, 1.42, 2.1, .20), spin(a + .2, .85, 3.3, .03)], i % 2 ? PLUM : MAUVE, { n: 6 }); } return p.geo(); }

// a straight tube, one metre long and one metre wide, that the shader bends along three points
export function feeler(n = 26, s = 7) {
  const p = [], q = [], ix = []; for (let i = 0; i <= n; i++) for (let j = 0; j < s; j++) { const a = j / s * T; p.push(Math.cos(a), i / n, Math.sin(a)); q.push(Math.cos(a), 0, Math.sin(a)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) { const a = i * s + j, b = i * s + (j + 1) % s, c = a + s, d = b + s; ix.push(a, c, b, b, c, d); } return { p, q, ix };
}
