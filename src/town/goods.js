import * as THREE from 'three';
import { Part, hex, PAINT } from '../player/build.js';
import { cart, townMat } from './shapes.js';
// The things people carry and use. Held things have their grip at the middle, long ones run along y, everything looks towards -z.
const WOOD = hex('#8a5d38'), DWOOD = hex('#4a3226'), CREAM = hex('#efe4cc'), PAPER = hex('#b58a58'), STEEL = hex('#9aa0a8'), DK = hex('#2b2c31'), WHITE = hex('#f1ede4'), LEAF = hex('#5a8a3c'), RED = hex('#b5392c'), SKIN = hex('#c98f62'), BLACK = hex('#17181b');
const ring = (p, y, z, r, t, col, n = 14) => { for (let i = 0; i < n; i++) { const a = (i + .5) / n * 6.2832; p.box(0, y + Math.sin(a) * r, z + Math.cos(a) * r, t, t, r * 6.2832 / n * 1.06, col, { rx: -a - Math.PI / 2 }); } return p; };
const stick = (p, a, b, r, col) => p.tube([[...a, r, r], [...b, r, r]], col, { n: 5 });
export const GOODS = {
  bag: () => { const p = new Part(); p.box(0, -.26, 0, .15, .30, .26, PAPER).box(0, -.17, 0, .155, .08, .265, PAINT); for (const s of [-.05, .05]) stick(p, [s, -.11, -.06], [s * .3, 0, 0], .006, WOOD), stick(p, [s, -.11, .06], [s * .3, 0, 0], .006, WOOD); p.ball(0, -.1, -.05, .05, .07, .05, LEAF, { n: 6, m: 4 }); return p; },
  cup: () => new Part().cyl(0, .02, 0, .036, .12, 'y', WHITE, { s: 9, r2: .044 }).cyl(0, .02, 0, .042, .045, 'y', PAINT, { s: 9 }).cyl(0, .085, 0, .047, .015, 'y', DK, { s: 9 }),
  broom: () => { const p = new Part(); stick(p, [0, .35, 0], [0, -1.05, 0], .014, WOOD); p.box(0, -1.08, 0, .30, .07, .06, PAINT).box(0, -1.17, 0, .31, .13, .05, hex('#c9a24a')); return p; },
  shovel: () => { const p = new Part(); stick(p, [0, .35, 0], [0, -.75, 0], .016, WOOD); p.box(0, -.95, -.02, .42, .42, .02, PAINT).box(-.2, -.95, -.05, .02, .42, .07, PAINT).box(.2, -.95, -.05, .02, .42, .07, PAINT).box(0, .37, 0, .14, .03, .03, DK); return p; },
  cloth: () => new Part().box(0, 0, 0, .16, .13, .03, PAINT),
  box: () => new Part().box(0, 0, 0, .44, .32, .34, PAPER).box(0, .161, 0, .06, .004, .345, CREAM).box(0, .05, -.172, .14, .09, .004, PAINT),
  pack: () => new Part().box(0, 0, 0, .30, .46, .17, PAINT, { bev: .06 }).box(0, -.08, .10, .22, .22, .07, PAINT, { bev: .03 }).cyl(0, .29, .01, .075, .36, 'x', LEAF, { s: 9 }).box(-.17, -.1, .02, .05, .2, .07, STEEL),
  rod: () => { const p = new Part(); stick(p, [0, -.28, 0], [0, .18, 0], .016, DWOOD); stick(p, [0, .18, 0], [0, 1.2, 0], .009, DK); stick(p, [0, 1.2, 0], [0, 2.4, 0], .005, DK); p.cyl(0, .12, .05, .035, .05, 'x', STEEL, { s: 8 }); return p; },
  stick: () => { const p = new Part(); stick(p, [0, -.1, 0], [0, 1.0, 0], .008, WOOD); return p.cyl(0, 1.02, 0, .022, .06, 'y', CREAM, { s: 7 }); },
  rope: () => new Part().box(0, 0, -.5, 1, 1, 1, DK),
  skis: () => { const p = new Part(); for (const s of [-.05, .05]) p.box(s, 0, 0, .075, .025, 1.6, PAINT).box(s, .03, -.86, .075, .02, .16, PAINT, { rx: .5 }).box(s, .04, .05, .06, .06, .26, DK); return p; },
  guitar: () => { const p = new Part(); p.ball(0, 0, 0, .19, .17, .05, hex('#c07a3a'), { n: 12, m: 6 }).ball(.24, 0, 0, .15, .13, .048, hex('#c07a3a'), { n: 12, m: 6 }).cyl(.12, 0, -.045, .05, .012, 'z', DK, { s: 10 }); p.box(.62, .0, -.03, .56, .05, .03, DWOOD).box(.95, .0, -.02, .15, .07, .03, DWOOD).box(-.06, 0, -.055, .03, .10, .02, DWOOD).box(.4, 0, -.05, .9, .02, .004, CREAM); return p; },
  camera: () => new Part().box(0, 0, 0, .14, .09, .06, BLACK).cyl(0, 0, -.06, .035, .08, 'z', BLACK, { s: 9 }).box(0, .055, 0, .05, .03, .05, BLACK),
  umbrella: () => { const p = new Part(), n = 10, r = .62, T = [0, .98, 0]; stick(p, [0, -.08, 0], [0, .98, 0], .009, DK); for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, q = (t, k, y) => [Math.cos(t) * r * k, y, Math.sin(t) * r * k], A = q(a, .6, .90), B = q(b, .6, .90), C = q(a, 1, .72), D = q(b, 1, .72), c = i % 2 ? PAINT : CREAM; p.tri(T, B, A, c).tri(T, A, B, c).quad(A, B, D, C, c).quad(A, C, D, B, c); } return p; },
  disc: () => new Part().cyl(0, 0, 0, .13, .025, 'y', PAINT, { s: 14, r2: .11 }),
  ball: () => new Part().ball(0, 0, 0, .05, .05, .05, hex('#c8d83a'), { n: 9, m: 6 }),
  nozzle: () => new Part().box(0, 0, 0, .05, .06, .16, PAINT).box(0, -.05, .05, .04, .12, .04, DK).cyl(0, .01, -.13, .012, .14, 'z', STEEL, { s: 6 }),
  helmet: () => new Part().ball(0, .03, .01, .125, .13, .155, PAINT, { n: 12, m: 6, a0: -8 }).box(0, .10, .01, .03, .06, .24, DK),
  hat: () => new Part().cyl(0, .06, 0, .2, .02, 'y', PAINT, { s: 14 }).cyl(0, .13, 0, .11, .14, 'y', PAINT, { s: 12, r2: .095 }).cyl(0, .08, 0, .113, .03, 'y', DK, { s: 12 }),
  bike: () => { const p = new Part(), B = [0, .30, .02], S = [0, .84, .20], H = [0, .82, -.38], F = [0, .34, -.54], R = [0, .34, .50]; for (const [a, b, r] of [[B, S, .017], [B, H, .02], [[0, .78, .18], H, .017], [H, [0, 1.0, -.34], .015]]) stick(p, a, b, r, PAINT); for (const s of [-.05, .05]) { const o = (q) => [s, q[1], q[2]]; stick(p, o(B), o(R), .010, PAINT); stick(p, o(S), o(R), .010, PAINT); stick(p, o(H), o(F), .013, PAINT); } p.box(0, .93, .21, .14, .05, .26, BLACK, { bev: .03 }); stick(p, S, [0, .92, .21], .012, STEEL); stick(p, [-.26, 1.0, -.34], [.26, 1.0, -.34], .012, DK); for (const s of [-.26, .26]) stick(p, [s, 1.0, -.34], [s, .99, -.24], .016, BLACK); p.cyl(.06, .30, .02, .085, .012, 'x', STEEL, { s: 14 }); return p; },
  wheel: () => { const p = ring(ring(new Part(), 0, 0, .325, .032, BLACK, 18), 0, 0, .295, .018, STEEL, 18); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6; p.box(0, 0, 0, .006, .60, .006, STEEL, { rx: a }); } return p.cyl(0, 0, 0, .025, .09, 'x', STEEL, { s: 7 }); },
  crank: () => new Part().box(.09, .085, 0, .02, .18, .025, STEEL).box(-.09, -.085, 0, .02, .18, .025, STEEL).box(.14, .17, 0, .10, .02, .07, DK).box(-.14, -.17, 0, .10, .02, .07, DK),
  grill: () => { const p = new Part(); for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; stick(p, [Math.cos(a) * .15, .5, Math.sin(a) * .15], [Math.cos(a) * .32, 0, Math.sin(a) * .32], .014, STEEL); } p.ball(0, .72, 0, .29, .22, .29, PAINT, { n: 14, m: 5, a1: 0 }).cyl(0, .73, 0, .27, .02, 'y', DK, { s: 14 }); for (const [x, z] of [[-.1, -.06], [.08, -.1], [.02, .1], [-.12, .1]]) p.cyl(x, .755, z, .05, .03, 'y', hex('#6a3a22'), { s: 8 }); return p.box(.5, .7, 0, .4, .03, .34, WOOD).box(.66, .35, 0, .03, .7, .03, STEEL).box(.5, .74, .02, .2, .05, .14, WHITE); },
  tongs: () => { const p = new Part(); for (const s of [-1, 1]) stick(p, [s * .012, 0, 0], [s * .03, -.02, -.3], .006, STEEL); return p; },
  chair: () => { const p = new Part(); p.box(0, .42, .02, .5, .03, .44, PAINT).box(0, .68, .27, .5, .46, .03, PAINT, { rx: .2 }); for (const s of [-1, 1]) { stick(p, [s * .25, 0, -.2], [s * .25, .6, .22], .012, STEEL); stick(p, [s * .25, 0, .25], [s * .25, .44, -.2], .012, STEEL); p.box(s * .27, .6, .02, .06, .025, .42, DK); } return p; },
  case: () => new Part().box(0, .05, 0, 1.15, .1, .42, BLACK, { bev: .04 }).box(0, .10, 0, 1.0, .02, .32, RED).box(.1, .115, .03, .10, .01, .05, LEAF).box(-.15, .115, -.05, .10, .01, .05, LEAF, { ry: .6 }).cyl(.25, .115, -.06, .02, .01, 'y', hex('#d8b04a'), { s: 8 }).box(0, .24, .30, 1.15, .38, .06, BLACK, { rx: .25 }),
  cooler: () => new Part().box(0, .17, 0, .5, .34, .32, PAINT, { bev: .03 }).box(0, .36, 0, .52, .06, .34, WHITE, { bev: .02 }),
  blanket: () => { const p = new Part(); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) p.box(-.75 + i * .3, .015, -.75 + j * .3, .3, .02, .3, (i + j) % 2 ? CREAM : PAINT); return p; },
  basket: () => new Part().box(0, .13, 0, .4, .24, .28, hex('#a9773c')).box(0, .26, 0, .42, .03, .3, hex('#8f6230')).box(0, .38, 0, .03, .03, .28, DWOOD).box(0, .32, .13, .03, .14, .03, DWOOD).box(0, .32, -.13, .03, .14, .03, DWOOD),
  saddle: () => { const p = new Part(); p.box(0, .0, .02, .56, .04, .62, PAINT, { bev: .1 }).box(0, .05, .02, .34, .1, .46, hex('#6b4226'), { bev: .06 }).box(0, .13, .22, .3, .12, .06, hex('#6b4226'), { bev: .04 }).cyl(0, .15, -.2, .03, .14, 'y', DWOOD, { s: 7 }); for (const s of [-1, 1]) p.box(s * .29, -.18, -.02, .03, .4, .22, hex('#6b4226')).box(s * .31, -.5, -.02, .05, .03, .12, STEEL); return p; },
  cart: () => cart(new Part(), 0, 0),
  load: () => { const p = new Part(); for (const [x, y, z, c] of [[-.1, .92, -.2, PAPER], [.12, .90, -.05, CREAM], [-.08, .88, .15, PAINT], [.1, .96, .22, PAPER]]) p.box(x, y, z, .2, .3, .2, c); return p.ball(.12, 1.08, -.05, .07, .08, .07, LEAF, { n: 6, m: 4 }); },
};
const MAX = { rope: 40, bag: 40, cup: 40, wheel: 24, bike: 12, crank: 12, helmet: 16, umbrella: 60, chair: 24, pack: 24, skis: 24 };
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), A = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FW = new THREE.Vector3(0, 0, -1), E = new THREE.Euler(0, 0, 0, 'YXZ');
export class Goods {
  constructor(engine, Batch) { this.w = engine.world; this.b = {}; for (const k in GOODS) this.b[k] = new Batch(engine.scene, GOODS[k]().geo(), townMat, MAX[k] || 16, true); }
  begin() { for (const k in this.b) this.b[k].n = 0; }
  end() { for (const k in this.b) this.b[k].end(); }
  q(n, x, y, z, q, col, sx = 1, sy = sx, sz = sx) { const o = this.w.origin; this.b[n].add(M.compose(P.set(x - o.x, y - o.y, z - o.z), q, S.set(sx, sy, sz)), col, 0); }
  at(n, x, y, z, yaw, col, pitch = 0, roll = 0, s = 1) { this.q(n, x, y, z, Q.setFromEuler(E.set(pitch, yaw, roll)), col, s); }
  pole(n, x, y, z, dx, dy, dz, col, yaw = 0) { Q.setFromUnitVectors(UP, A.set(dx, dy, dz).normalize()); if (yaw) Q.multiply(Q2.setFromAxisAngle(UP, yaw)); this.q(n, x, y, z, Q, col); } // its y axis points along d
  line(x, y, z, X, Y, Z, col, r = .008) { A.set(X - x, Y - y, Z - z); const l = A.length(); if (l < .01) return; Q.setFromUnitVectors(FW, A.divideScalar(l)); this.q('rope', x, y, z, Q, col, r, r, l); }
  sag(x, y, z, X, Y, Z, k, col, r) { const mx = (x + X) / 2, my = (y + Y) / 2 - k, mz = (z + Z) / 2; this.line(x, y, z, mx, my, mz, col, r); this.line(mx, my, mz, X, Y, Z, col, r); }
}
