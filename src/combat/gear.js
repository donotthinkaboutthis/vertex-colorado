import * as THREE from 'three';
import { Part, hex, PAINT } from '../player/build.js';
// The weapons you can see: what hangs on the mech and under the wings, and what flies.
const DK = hex('#26262b'), MID = hex('#55565e'), STEEL = hex('#8b8d95'), WH = hex('#ece7dc'), RED = hex('#c8402c'), OLV = hex('#5d6350'), YEL = hex('#e0a83a'), BLK = hex('#141417'), HOT = hex('#ff9a3c');

function fins(p, z, r, h, l, col, n = 4) { for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.PI / 4; p.box(Math.cos(a) * (r + h / 2), Math.sin(a) * (r + h / 2), z, h, .03, l, col, { rz: a, tz: .55 }); } return p; }
const round = (p, z0, z1, r, col, nose, tip, s = 10) => { const L = z1 - z0; p.cyl(0, 0, (z0 + z1) / 2, r, L, 'z', col, { s, cap: BLK }); const ring = (z, k) => Array.from({ length: s }, (_, i) => [Math.cos(i / s * 6.283) * r * k, Math.sin(i / s * 6.283) * r * k, z]); return p.loft([ring(z0, 1), ring(z0 - nose * .45, .82), ring(z0 - nose * .82, .42), ring(z0 - nose, .06)], tip); };
export function rockets(mat, scene) { // instanced, nose towards minus z
  const mk = (p, n) => { const m = new THREE.InstancedMesh(p.geo(), mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; };
  const rocket = fins(round(new Part(), -.45, .75, .11, OLV, .42, RED, 8), .62, .11, .16, .28, MID), missile = fins(fins(round(new Part(), -.7, 1.15, .13, WH, .5, DK), .95, .13, .24, .42, STEEL), -.15, .13, .13, .26, STEEL); missile.cyl(0, 0, -.45, .138, .10, 'z', RED, { s: 10 });
  const bomb = fins(round(new Part(), -.9, .7, .33, OLV, .75, OLV, 12), 1.05, .16, .34, .55, MID); bomb.cyl(0, 0, -.72, .34, .12, 'z', YEL, { s: 12 }); bomb.cyl(0, 0, .95, .22, .55, 'z', OLV, { r2: .12, s: 12 });
  const orb = new Part(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI, b = (i + 1) / 6 * Math.PI, ring = (q) => Array.from({ length: 10 }, (_, k) => [Math.cos(k / 10 * 6.283) * Math.sin(q) * .46 + 1e-3 * k, Math.cos(q) * .46, Math.sin(k / 10 * 6.283) * Math.sin(q) * .46]); orb.loft([ring(a + .001), ring(b - .001)], i === 2 || i === 3 ? HOT : DK, i === 2 || i === 3 ? 1 : 0, false); }
  return { rocket: mk(rocket, 48), missile: mk(missile, 40), bomb: mk(bomb, 24), orb: mk(orb, 8) };
}

// Hung on the player models. Each weapon lists the pieces that show while it is selected.
export function fit(forms, mat) {
  const add = (F, joint, w, build, at = [0, 0, 0], name) => { const p = new Part(); build(p); const m = new THREE.Mesh(p.geo(), mat), g = new THREE.Group(); g.position.set(...at); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); g.visible = false; g.scale.setScalar(.001); F.joints[joint].add(g); ((F.gear ||= {})[w] ||= []).push(g); if (name) g.name = name; return g; };
  const M = forms.mech, J = forms.jet; for (const s of [-1, 1]) {
    const n = s > 0 ? 'R' : 'L'; add(M, 'fore' + n, 'gun', (p) => { p.cyl(0, .28, 0, .24, .62, 'y', DK, { s: 12 }); p.cyl(0, .04, 0, .265, .10, 'y', PAINT, { s: 12 }); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; p.cyl(Math.cos(a) * .13, -.52, Math.sin(a) * .13, .052, 1.1, 'y', STEEL, { s: 6, cap: BLK }); } p.cyl(0, -.66, 0, .20, .07, 'y', MID, { s: 12 }); p.cyl(0, -1.0, 0, .20, .07, 'y', MID, { s: 12 }); }, [s * .32, -.72, -.1], 'spin');
    add(M, 'fore' + n, 'gun', (p) => { p.box(0, 0, 0, .34, .7, .5, MID, { bev: .06 }); p.box(s * .16, .02, 0, .05, .5, .34, PAINT); }, [s * .38, -.42, -.06]);
    add(M, 'torso', 'rocket', (p) => { p.box(0, 0, 0, .66, .60, 1.25, PAINT, { bev: .08, tx: .92 }); p.box(0, 0, -.64, .56, .50, .04, DK); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * .18, y = i < 3 ? .12 : -.12; p.cyl(x, y, -.655, .075, .06, 'z', BLK, { s: 8 }); p.cyl(x, y, -.67, .04, .07, 'z', RED, { s: 6 }); } p.box(0, -.38, .1, .22, .3, .5, MID); }, [s * 1.38, 2.52, -.05], 'pod');
    add(M, 'torso', 'missile', (p) => { p.box(0, 0, 0, .74, .95, .52, WH, { bev: .06 }); p.box(0, .49, 0, .64, .04, .42, DK); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * .21, z = i < 3 ? .11 : -.11; p.cyl(x, .58, z, .085, .2, 'y', RED, { r2: .02, s: 8 }); } p.box(0, -.1, .27, .5, .5, .04, PAINT); }, [s * .82, 2.35, .72], 'rack');
    add(J, 'b', 'rocket', (p) => { p.cyl(0, 0, 0, .27, 1.9, 'z', WH, { s: 12, cap: DK }); p.cyl(0, 0, -.62, .278, .1, 'z', PAINT, { s: 12 }); for (let i = 0; i < 7; i++) { const a = i / 6 * 6.283, r = i ? .16 : 0; p.cyl(Math.cos(a) * r, Math.sin(a) * r, -.96, .055, .04, 'z', BLK, { s: 6 }); } p.box(0, .32, .1, .08, .28, .9, MID); }, [s * 2.6, -.42, .35]);
    add(J, 'b', 'missile', (p) => { fins(fins(round(p, -.85, 1.15, .13, WH, .5, DK), .95, .13, .24, .42, STEEL), -.3, .13, .13, .26, STEEL); p.box(0, .2, .1, .07, .2, 1.2, MID); }, [s * 3.25, -.30, .45]); add(J, 'b', 'missile', (p) => { fins(round(p, -.85, 1.15, .13, WH, .5, DK), .95, .13, .24, .42, STEEL); p.box(0, .2, .1, .07, .2, 1.2, MID); }, [s * 1.95, -.38, .1]);
    add(J, 'b', 'bomb', (p) => { fins(round(p, -.9, .7, .3, OLV, .7, OLV, 12), 1.0, .16, .30, .5, MID); p.cyl(0, 0, -.72, .31, .12, 'z', YEL, { s: 12 }); p.box(0, .38, 0, .1, .3, .8, MID); }, [s * 2.1, -.62, .3]);
  }
  add(M, 'foreR', 'bomb', (p) => { p.cyl(0, 0, 0, .36, 1.5, 'y', MID, { s: 14, cap: BLK }); p.cyl(0, -.72, 0, .41, .16, 'y', PAINT, { s: 14, cap: BLK }); p.cyl(0, -.81, 0, .30, .02, 'y', BLK, { s: 14 }); p.cyl(0, .5, 0, .40, .2, 'y', DK, { s: 14 }); p.box(0, .1, -.38, .16, .7, .12, YEL); }, [.12, -1.05, -.05]);
  add(J, 'b', 'gun', (p) => { p.box(0, 0, 0, .34, .34, 2.3, hex('#8d949c'), { bev: .1, tx: .8 }); p.cyl(0, .02, -1.22, .10, .5, 'z', DK, { s: 8, cap: BLK }); }, [-1.05, .62, -1.9]); add(J, 'b', 'laser', (p) => { p.cyl(0, 0, 0, .24, .3, 'y', DK, { s: 10 }); p.cyl(0, -.12, -.16, .13, .16, 'z', RED, { s: 10, glow: 4 }); }, [0, -.62, -4.9]);
}
