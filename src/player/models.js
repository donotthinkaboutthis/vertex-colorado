import * as THREE from 'three';
import { Part, hex, PAINT, heroMaterial } from './build.js';
const W = hex('#f1ece2'), DK = hex('#26262b'), MID = hex('#55565e'), STEEL = hex('#8b8d95'), CHR = hex('#d9dbe0'), GLASS = hex('#1c2a36'), RUB = hex('#1d1c1f'), GRY = hex('#8d949c'), GR2 = hex('#767d86'), GR3 = hex('#a3a9af'), GOLD = hex('#b8893a'), RED = hex('#a01b16'), LAMP = hex('#fff2d0');
export const mat = heroMaterial();
export class Form {
  constructor() { this.root = new THREE.Group(); this.parts = []; this.joints = {}; }
  joint(name, parent, x, y, z) { const j = new THREE.Object3D(); j.position.set(x, y, z); (parent ? this.joints[parent] : this.root).add(j); this.joints[name] = j; j.userData.home = j.position.clone(); return j; }
  add(joint, build) { const p = new Part(); build(p); const m = new THREE.Mesh(p.geo(), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; (joint ? this.joints[joint] : this.root).add(m); m.userData.c = m.geometry.boundingBox.getCenter(new THREE.Vector3()); this.parts.push(m); return m; }
}

// ---- 1967 fastback ---------------------------------------------------------
export function mustang() {
  const f = new Form();
  const S = [[-2.27, .70, .80, .77, .38, .54, .76, .79], [-2.08, .80, .885, .82, .25, .56, .85, .885], [-1.42, .82, .905, .84, .23, .58, .90, .965], [-.74, .82, .90, .84, .21, .58, .925, .995], [.1, .82, .905, .83, .21, .58, .925, .94], [.75, .83, .915, .83, .21, .60, .955, .97], [1.32, .84, .925, .82, .23, .62, .985, 1.01], [2.1, .80, .875, .765, .30, .61, .955, .975], [2.38, .77, .82, .745, .42, .60, .93, .945]];
  const ring = ([z, wb, wm, wt, yb, ym, yt, yc]) => [[-wb, yb, z], [-wm, ym - .06, z], [-wm, ym + .07, z], [-wt, yt, z], [-wt * .5, yc, z], [wt * .5, yc, z], [wt, yt, z], [wm, ym + .07, z], [wm, ym - .06, z], [wb, yb, z]];
  const slab = (a, b) => (p) => p.loft(S.slice(a, b).map(ring), PAINT);
  f.add(null, (p) => { slab(0, 4)(p); }); // front clip
  f.add(null, (p) => { slab(3, 6)(p); p.mirror((s) => { p.box(s * .905, .62, -.62, .012, .56, .012, DK); p.box(s * .912, .62, .56, .012, .56, .012, DK); p.box(s * .925, .76, .42, .03, .03, .14, CHR); p.box(s * .9, .24, 0, .05, .07, 1.7, DK); }); });
  f.add(null, (p) => { slab(5, 9)(p); p.box(0, .985, 2.3, 1.5, .05, .22, PAINT, { tz: .5, sz: .06 }); });
  // greenhouse
  const G = [[-.74, .76, .93, .70, .955, .965], [-.13, .75, .925, .56, 1.255, 1.29], [.42, .75, .935, .555, 1.275, 1.315], [.95, .76, .96, .55, 1.22, 1.25], [1.98, .72, .965, .60, .985, 1.0]];
  f.add(null, (p) => p.loft(G.map(([z, a, y0, b, y1, y2]) => [[-a, y0, z], [-b, y1, z], [-.28, y2, z], [.28, y2, z], [b, y1, z], [a, y0, z]]), PAINT));
  f.add(null, (p) => { // glass sits a finger above the shell
    const two = (a, b, c, d) => { p.quad(a, b, c, d, GLASS); p.quad(d, c, b, a, GLASS); };
    two([-.665, .992, -.752], [.665, .992, -.752], [.525, 1.272, -.165], [-.525, 1.272, -.165]); two([.50, 1.236, 1.085], [.50, 1.056, 1.76], [-.50, 1.056, 1.76], [-.50, 1.236, 1.085]);
    p.mirror((s) => { const q = (a, b, c, d) => (s > 0 ? p.quad(a, d, c, b, GLASS) : p.quad(a, b, c, d, GLASS)); q([s * .765, .965, -.52], [s * .765, .965, .62], [s * .592, 1.235, .52], [s * .592, 1.22, -.09]); p.box(s * .70, 1.09, .28, .16, .3, .035, PAINT, { rz: s * .58 }); for (let i = 0; i < 4; i++) p.box(s * .705, 1.1, .80 + i * .055, .12, .16, .02, DK, { rz: s * .55 }); p.box(s * .93, 1.02, -.42, .12, .07, .05, CHR); });
  });
  f.add(null, (p) => { // racing stripes follow the centre line
    const L = [[-2.275, .70], [-2.27, .805], [-2.08, .90], [-1.42, .98], [-.76, 1.008], [-.13, 1.303], [.42, 1.328], [.95, 1.263], [1.98, 1.014], [2.38, 1.018], [2.40, .80]];
    p.mirror((s) => { for (let i = 0; i + 1 < L.length; i++) { if (i === 4 || i === 7) { if (i === 4) continue; } const a = s > 0 ? .09 : -.31, b = a + .22; const [z0, y0] = L[i], [z1, y1] = L[i + 1]; if (i === 7) { p.quad([b, y0 + .002, z0], [a, y0 + .002, z0], [a, 1.228, 1.07], [b, 1.228, 1.07], W); continue; } p.quad([b, y0, z0], [a, y0, z0], [a, y1, z1], [b, y1, z1], W); } });
  });
  f.add(null, (p) => { // face: deep grille, corral bars, round lamps, chrome
    p.box(0, .645, -2.275, 1.22, .235, .05, DK); p.box(0, .77, -2.29, 1.26, .025, .05, CHR); p.box(0, .52, -2.29, 1.26, .025, .05, CHR); p.box(0, .645, -2.315, .56, .02, .03, CHR); p.box(0, .645, -2.32, .26, .14, .03, CHR); p.box(0, .645, -2.337, .20, .09, .02, DK); p.box(0, .645, -2.35, .13, .05, .02, CHR, { tx: .6 });
    p.mirror((s) => { p.cyl(s * .725, .645, -2.27, .118, .10, 'z', CHR, { cap: CHR }); p.cyl(s * .725, .645, -2.315, .092, .05, 'z', LAMP, { glow: 1 }); p.box(s * .55, .36, -2.27, .16, .07, .05, hex('#e8a24a'), {}); });
    p.box(0, .44, -2.35, 1.66, .10, .09, CHR, { bev: .03 }); p.box(0, .30, -2.2, 1.45, .12, .12, DK);
    p.box(0, 1.0, -1.35, .52, .07, .75, PAINT, { tz: .7, tx: .8, sz: .06 }); p.box(0, 1.005, -1.735, .40, .045, .02, DK);
  });
  f.add(null, (p) => { // tail
    p.box(0, .73, 2.385, 1.46, .27, .03, PAINT); p.mirror((s) => { for (let i = 0; i < 3; i++) p.box(s * (.40 + i * .125), .735, 2.41, .075, .19, .035, RED, { glow: 2 }); });
    p.cyl(0, .735, 2.41, .085, .04, 'z', CHR); p.box(0, .50, 2.44, 1.62, .10, .09, CHR, { bev: .03 }); p.box(0, .36, 2.33, 1.4, .13, .1, DK); p.mirror((s) => p.cyl(s * .48, .27, 2.40, .045, .2, 'z', CHR, { cap: DK }));
  });
  f.add(null, (p) => p.mirror((s) => { p.poly(s > 0 ? [[.93, .70, .80], [.93, .84, 1.0], [.93, .60, 1.0]] : [[-.93, .70, .80], [-.93, .60, 1.0], [-.93, .84, 1.0]], DK); for (const z of [-1.42, 1.32]) { p.cyl(s * .885, .385, z, .38, .06, 'x', DK, { s: 20 }); } p.box(s * .915, .335, -.05, .012, .05, 1.75, W); }));
  f.wheels = [];
  for (const [n, z] of [['f', -1.42], ['r', 1.32]]) for (const s of [-1, 1]) {
    const j = f.joint('w' + n + (s > 0 ? 'R' : 'L'), null, s * .80, .335, z); j.userData.front = n === 'f'; f.wheels.push(j);
    f.add('w' + n + (s > 0 ? 'R' : 'L'), (p) => { p.cyl(0, 0, 0, .335, .25, 'x', RUB, { s: 20 }); p.cyl(s * .115, 0, 0, .215, .05, 'x', MID, { s: 16, cap: DK }); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; p.box(s * .145, Math.cos(a) * .10, Math.sin(a) * .10, .03, .20, .075, CHR, { rx: a }); } p.cyl(s * .155, 0, 0, .05, .04, 'x', CHR); });
  }
  f.size = [1.0, 1.3, 2.35]; return f;
}

// ---- F-35 ------------------------------------------------------------------
export function jet() {
  const f = new Form(); f.joint('b', null, 0, 1.62, 0);
  const sec = ([z, wc, yc, wt, yt, wb, yb]) => [[-wb, yb, z], [-wc, yc, z], [-wt, yt, z], [wt, yt, z], [wc, yc, z], [wb, yb, z]];
  const F = [[-6.55, .02, -.10, .01, -.08, .01, -.12], [-5.7, .34, -.06, .16, .18, .16, -.30], [-4.6, .62, -.02, .30, .42, .34, -.50], [-3.5, .86, .02, .42, .62, .52, -.64], [-2.5, 1.28, .10, .62, .78, .80, -.74], [-.8, 1.42, .14, .72, .86, .95, -.80], [1.6, 1.38, .14, .72, .80, .92, -.72], [3.6, 1.05, .10, .62, .62, .72, -.52], [4.9, .72, .04, .50, .46, .50, -.40]];
  f.add('b', (p) => p.loft(F.slice(0, 4).map(sec), (i, j) => (i < 1 ? GR2 : GRY)));
  f.add('b', (p) => p.loft(F.slice(3, 7).map(sec), (i, j) => (j === 2 ? GR3 : GRY)));
  f.add('b', (p) => p.loft(F.slice(6).map(sec), (i, j) => (j === 2 ? GR3 : GRY)));
  f.add('b', (p) => { // canopy with the F-35 gold tint
    const C = [[-4.75, .02, .40, .40], [-4.1, .30, .52, .78], [-3.3, .40, .62, 1.02], [-2.3, .40, .74, 1.02], [-1.5, .22, .82, .90]]; p.loft(C.map(([z, w, y0, y1]) => [[-w, y0 - .1, z], [-w * .82, (y0 + y1) / 2, z], [-w * .3, y1, z], [w * .3, y1, z], [w * .82, (y0 + y1) / 2, z], [w, y0 - .1, z]]), (i) => (i === 2 ? hex('#6d5a3a') : hex('#8a6d3c'))); p.box(0, .90, -3.22, .66, .06, .07, GR2); });
  f.add('b', (p) => p.mirror((s) => { p.loft([[[s * .84, .52, -3.0], [s * 1.36, .22, -2.75], [s * 1.34, -.42, -2.75], [s * .84, -.52, -3.0]], [[s * .84, .62, -.9], [s * 1.52, .26, -.9], [s * 1.46, -.56, -.9], [s * .84, -.66, -.9]]], (i, j) => (j === -1 ? DK : GRY)); }));
  const wing = (s) => (p) => { // main wing with leading edge flap and a painted band
    const r = [[s * 1.35, .16, -1.55], [s * 4.35, .10, 1.10], [s * 4.35, .10, 1.95], [s * 1.35, .16, 2.35]], t = (q, h) => q.map(([x, y, z]) => [x, y + h * (Math.abs(x) > 3 ? .35 : 1), z]); p.loft([t(r, .09), t(r, -.09)], (i, j) => (j === -1 ? GR3 : GRY));
    const band = [[s * 3.55, .155, .42], [s * 4.0, .14, .82], [s * 4.0, .14, 1.98], [s * 3.55, .155, 2.05]]; p.poly(s > 0 ? band.slice().reverse() : band, PAINT); p.box(s * 4.38, .10, 1.55, .06, .06, 1.1, GR2); };
  f.add('b', wing(-1)); f.add('b', wing(1));
  const tail = (s) => (p) => { const b = [[s * .92, .55, 2.75], [s * .92, .55, 4.75]], t = [[s * 1.75, 2.35, 4.55], [s * 1.75, 2.35, 5.35]], o = .055; p.loft([[[b[0][0] - o, b[0][1], b[0][2]], [b[0][0] + o, b[0][1], b[0][2]], [b[1][0] + o, b[1][1], b[1][2]], [b[1][0] - o, b[1][1], b[1][2]]], [[t[0][0] - o * .4, t[0][1], t[0][2]], [t[0][0] + o * .4, t[0][1], t[0][2]], [t[1][0] + o * .4, t[1][1], t[1][2]], [t[1][0] - o * .4, t[1][1], t[1][2]]]], GR3);
    const e = (k) => [s * (.92 + .83 * k), .55 + 1.8 * k]; const [x0, y0] = e(.72), [x1, y1] = e(.98); for (const d of [-1, 1]) { const q = [[x0 + d * .05, y0, 4.12], [x1 + d * .035, y1, 4.6], [x1 + d * .035, y1, 5.28], [x0 + d * .05, y0, 5.12]]; p.poly(d > 0 ? q : q.slice().reverse(), PAINT); } };
  f.add('b', tail(-1)); f.add('b', tail(1));
  const stab = (n, s) => { f.joint(n, 'b', s * .85, .05, 4.4); f.add(n, (p) => { const r = [[0, 0, -.6], [s * 1.95, -.02, .65], [s * 1.95, -.02, 1.35], [s * .1, 0, 1.45]]; p.loft([r.map(([x, y, z]) => [x, y + .05, z]), r.map(([x, y, z]) => [x, y - .05, z])], GR3); }); }; stab('sL', -1); stab('sR', 1);
  f.add('b', (p) => { p.cyl(0, .03, 5.15, .56, .7, 'z', MID, { r2: .47, s: 16, cap: DK }); p.cyl(0, .03, 5.50, .40, .06, 'z', hex('#3a2a22'), { glow: 3, s: 16 }); });
  f.add('b', (p) => { p.box(0, -.50, -4.75, .16, .13, .2, GOLD); p.mirror((s) => { p.box(s * .55, .70, -.2, .10, .02, 2.4, GR2); p.box(s * .5, -.76, .4, .7, .03, 2.3, GR2); }); p.poly([[-.30, .872, -1.4], [-.12, .872, -1.4], [-.12, .872, 1.5], [-.30, .872, 1.5]].reverse(), PAINT); p.poly([[.12, .872, -1.4], [.30, .872, -1.4], [.30, .872, 1.5], [.12, .872, 1.5]].reverse(), PAINT); });
  f.joint('gear', 'b', 0, 0, 0); f.add('gear', (p) => { p.box(0, -.95, -3.5, .09, .9, .1, STEEL); p.cyl(0, -1.40, -3.5, .22, .14, 'x', RUB); p.mirror((s) => { p.box(s * 1.05, -.95, 1.0, .12, .9, .14, STEEL, { rz: s * .12 }); p.cyl(s * 1.14, -1.33, 1.0, .29, .2, 'x', RUB); p.box(s * .8, -.8, 1.0, .04, .5, .9, GRY); }); });
  f.size = [4.4, 2.6, 6.2]; return f;
}

// ---- the mech: car kibble on the chest and legs, jet kibble on the back --------
export function mech() {
  const f = new Form(); const J = (...a) => f.joint(...a), A = (j, b) => f.add(j, b);
  J('hip', null, 0, 3.35, 0); J('torso', 'hip', 0, .45, 0); J('head', 'torso', 0, 2.02, -.10);
  A('hip', (p) => { p.box(0, .05, 0, 1.05, .5, .72, MID, { tx: .8, bev: .1 }); p.box(0, -.12, -.36, .42, .62, .2, PAINT, { tx: 1.4, bev: .05 }); p.box(0, -.14, -.475, .12, .4, .03, W); p.mirror((s) => p.box(s * .62, -.02, 0, .3, .55, .66, GRY, { tx: .7, bev: .06 })); });
  A('torso', (p) => { p.box(0, .18, .02, .82, .62, .62, DK, { tx: 1.15, bev: .1 }); for (let i = 0; i < 3; i++) p.box(0, .0 + i * .19, -.32, .52, .09, .08, STEEL); });
  A('torso', (p) => { // chest is the hood, grille and lamps of the Mustang
    p.box(0, 1.12, -.06, 2.15, 1.25, 1.15, PAINT, { tx: 1.04, tz: .78, sz: .1, bev: .18 }); p.box(0, .62, -.66, 1.25, .30, .12, DK); p.box(0, .79, -.70, 1.30, .04, .12, CHR); p.box(0, .455, -.70, 1.30, .04, .12, CHR); p.box(0, .62, -.74, .28, .15, .05, CHR);
    p.mirror((s) => { p.cyl(s * .82, .68, -.67, .17, .16, 'z', CHR); p.cyl(s * .82, .68, -.76, .125, .05, 'z', LAMP, { glow: 1 }); });
  });
  A('torso', (p) => { p.mirror((s) => { p.quad([s * .20 - .11, 1.0, -.665], [s * .20 - .11, 1.70, -.40], [s * .20 + .11, 1.70, -.40], [s * .20 + .11, 1.0, -.665], W); p.quad([s * .20 + .11, 1.0, -.665], [s * .20 + .11, 1.70, -.40], [s * .20 - .11, 1.70, -.40], [s * .20 - .11, 1.0, -.665], W); }); p.box(0, 1.25, -.60, .16, .5, .05, GLASS); });
  A('torso', (p) => { p.box(0, 1.84, .05, 1.1, .28, .7, MID, { tx: .7, bev: .1 }); p.mirror((s) => { p.box(s * .72, 1.86, -.05, .5, .24, .85, PAINT, { tz: .7, bev: .08 }); }); });
  A('torso', (p) => { // jet backpack, canopy and nozzles
    p.box(0, 1.15, .78, 1.25, 1.35, .65, GRY, { tx: .85, tz: .75, bev: .12 }); p.box(0, 1.72, .98, .46, .8, .4, hex('#8a6d3c'), { tz: .4, tx: .5, bev: .08 }); });
  A('torso', (p) => p.mirror((s) => { p.cyl(s * .44, .28, .92, .25, .55, 'y', MID, { r2: .30, cap: DK }); p.cyl(s * .44, .02, .92, .19, .06, 'y', hex('#3a2a22'), { glow: 3 }); }));
  for (const s of [-1, 1]) { const n = s > 0 ? 'R' : 'L'; J('wing' + n, 'torso', s * .55, 1.45, 1.05); A('wing' + n, (p) => { const r = [[0, -.25, 0], [s * .35, 1.75, .35], [s * .85, 1.55, .40], [s * 1.25, -.75, .12], [s * .2, -.95, 0]]; p.loft([r.map(([x, y, z]) => [x, y, z - .05]), r.map(([x, y, z]) => [x, y, z + .05])], GR3); p.poly([[s * .36, 1.35, .22], [s * .33, 1.68, .27], [s * .84, 1.49, .32], [s * .90, 1.15, .27]].map(([x, y, z]) => [x, y, z + .13]), PAINT); }); }
  A('head', (p) => { p.box(0, .10, 0, .42, .22, .42, MID); p.box(0, .42, -.02, .60, .50, .62, PAINT, { tx: .78, tz: .8, bev: .1 }); p.box(0, .28, -.31, .42, .24, .14, STEEL, { tx: 1.1, bev: .03 }); p.box(0, .46, -.335, .46, .10, .05, hex('#9ff4ff'), { glow: 4 }); p.box(0, .60, -.25, .56, .10, .22, PAINT, { tx: .8 }); p.mirror((s) => { p.box(s * .33, .50, .04, .09, .42, .26, GRY, { tz: .4, sz: .1 }); p.box(s * .355, .82, .16, .035, .42, .10, GR2, { tz: .4 }); }); p.box(0, .72, .02, .12, .16, .5, W, { tz: .6 }); });
  for (const s of [-1, 1]) {
    const n = s > 0 ? 'R' : 'L';
    J('arm' + n, 'torso', s * 1.32, 1.50, .02); J('fore' + n, 'arm' + n, s * .16, -1.08, 0); J('hand' + n, 'fore' + n, 0, -1.18, 0);
    A('arm' + n, (p) => { p.cyl(s * .05, 0, 0, .30, .5, 'x', DK); p.box(s * .28, .16, 0, .78, .62, .98, PAINT, { tx: .8, tz: .82, sx: s * -.05, bev: .12 }); p.box(s * .30, .485, 0, .16, .02, .78, W); });
    A('arm' + n, (p) => { p.cyl(s * .73, .06, 0, .33, .2, 'x', RUB, { s: 18 }); p.cyl(s * .84, .06, 0, .21, .04, 'x', CHR, { cap: MID }); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; p.box(s * .87, .06 + Math.cos(a) * .10, Math.sin(a) * .10, .03, .19, .07, CHR, { rx: a }); } });
    A('arm' + n, (p) => { p.box(s * .14, -.58, 0, .38, .78, .42, STEEL, { bev: .08 }); p.cyl(s * .15, -1.06, 0, .22, .46, 'x', DK); });
    A('fore' + n, (p) => { p.box(0, -.55, 0, .56, 1.0, .62, PAINT, { tx: .82, tz: .85, bev: .1 }); p.box(s * .30, -.52, .02, .08, .92, .50, GRY, { tz: .7 }); p.box(s * .355, -.50, -.03, .03, .38, .30, GLASS); p.box(0, -1.06, 0, .40, .14, .42, DK); });
    A('hand' + n, (p) => { p.box(0, -.14, 0, .20, .32, .38, MID, { bev: .04 }); for (let i = 0; i < 4; i++) p.box(s * -.02, -.42, -.15 + i * .10, .12, .34, .08, STEEL, { rz: s * -.18 }); p.box(s * -.08, -.22, -.24, .10, .26, .09, STEEL, { rx: .5 }); });
    J('thigh' + n, 'hip', s * .50, -.12, 0); J('shin' + n, 'thigh' + n, 0, -1.42, 0); J('foot' + n, 'shin' + n, 0, -1.46, 0);
    A('thigh' + n, (p) => { p.cyl(0, 0, 0, .27, .46, 'x', DK); p.box(0, -.72, 0, .52, 1.05, .60, STEEL, { tx: 1.12, tz: 1.1, bev: .1 }); p.box(s * .04, -.66, -.30, .46, .86, .14, GRY, { bev: .05 }); });
    A('shin' + n, (p) => { p.cyl(0, 0, 0, .25, .56, 'x', DK); p.box(0, .02, -.31, .42, .42, .18, PAINT, { tx: .7, bev: .06 }); p.box(0, -.78, -.02, .74, 1.24, .80, PAINT, { tx: .74, tz: .78, bev: .14 }); p.box(0, -.78, -.42, .20, 1.02, .04, W, { tx: .8, sz: .08 }); });
    A('shin' + n, (p) => { p.cyl(s * .43, -.88, .10, .31, .18, 'x', RUB, { s: 18 }); p.cyl(s * .53, -.88, .10, .19, .04, 'x', CHR, { cap: MID }); const r = [[0, .1, .42], [0, -.95, .42], [0, -.35, 1.02], [0, .45, .86]]; p.loft([r.map(([x, y, z]) => [-.04, y, z]), r.map(([x, y, z]) => [.04, y, z])], GR3); for (let i = 0; i < 3; i++) p.box(-.14 + i * .14, -1.02, .40, .09, .22, .05, RED, { glow: 2 }); });
    A('foot' + n, (p) => { p.box(0, -.12, -.02, .50, .3, .55, MID, { bev: .08 }); p.box(0, -.235, -.34, .74, .24, 1.0, PAINT, { tx: .8, tz: .62, sz: .16, bev: .10 }); p.box(0, -.30, .42, .56, .12, .42, DK); p.box(0, -.325, -.10, .78, .06, 1.35, DK); });
  }
  f.size = [1.9, 6.4, 1.2]; return f;
}
