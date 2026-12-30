import * as THREE from 'three';
import { Part, hex } from '../player/build.js';
import { gunMat } from './gear.js';
import { loadPack } from '../player/pack.js';
// What you can carry: a pistol, a main gun and a special one, each with parts you can swap. Muzzle towards minus z, the hand at the origin.
const RED = hex('#ff3a22');
export const SLOTS = ['pistol', 'main', 'special'], SLOTNAME = { pistol: 'Pistol', main: 'Main gun', special: 'Special gun' };
// dmg: a hit on the body, rpm: shots a minute, load: seconds to reload, hip and ads: spread in radians, kick: recoil in degrees, fall: metres where the damage starts to drop, ready: seconds to aim
export const GUNS = {
  ranger: { slot: 'pistol', name: 'Ranger 9', say: 'Quick and steady', dmg: 34, rpm: 420, mag: 15, load: 1.25, hip: .020, ads: .0025, kick: 1.1, fall: 45, ready: .13 },
  magnum: { slot: 'pistol', name: 'Silverton .44', say: 'Six slow, heavy shots', dmg: 88, rpm: 165, mag: 6, load: 2.0, hip: .026, ads: .0012, kick: 3.6, fall: 70, ready: .18 },
  tommyknocker: { slot: 'pistol', name: 'Tommyknocker', say: 'Fully automatic', auto: true, dmg: 22, rpm: 950, mag: 20, load: 1.4, hip: .032, ads: .007, kick: .8, fall: 26, ready: .14 },
  fourteener: { slot: 'main', name: 'Fourteener AR', say: 'Good at everything', auto: true, dmg: 31, rpm: 720, mag: 30, load: 1.8, hip: .024, ads: .0016, kick: .62, fall: 110, ready: .20 },
  switchback: { slot: 'main', name: 'Switchback SMG', say: 'Fast and best up close', auto: true, dmg: 23, rpm: 960, mag: 35, load: 1.5, hip: .020, ads: .004, kick: .46, fall: 42, ready: .15 },
  avalanche: { slot: 'main', name: 'Avalanche LMG', say: 'A long belt, slow to aim', auto: true, dmg: 36, rpm: 640, mag: 90, load: 3.4, hip: .038, ads: .0032, kick: .74, fall: 140, ready: .34 },
  powderkeg: { slot: 'main', name: 'Powder Keg 12', say: 'Shotgun, ten pellets a shot', dmg: 21, rpm: 130, mag: 8, load: 2.3, pellets: 10, hip: .050, ads: .034, kick: 3.2, fall: 16, ready: .20 },
  timberline: { slot: 'main', name: 'Timberline DMR', say: 'One careful shot at a time', dmg: 82, rpm: 260, mag: 12, load: 2.0, hip: .045, ads: .0004, kick: 1.9, fall: 400, ready: .25 },
  bigthompson: { slot: 'special', name: 'Big Thompson', say: 'Rocket launcher', dmg: 900, rpm: 60, mag: 2, load: 2.6, hip: .012, ads: .001, kick: 4, ready: .34, shell: 'rocket', v: 120, r: 6.5 },
  hailstorm: { slot: 'special', name: 'Hailstorm 40', say: 'Grenade launcher, six in the drum', dmg: 340, rpm: 170, mag: 6, load: 2.8, hip: .016, ads: .004, kick: 2.4, ready: .25, shell: 'orb', v: 62, r: 5 },
  alpenglow: { slot: 'special', name: 'Alpenglow', say: 'Rail gun that goes through a whole line', dmg: 460, rpm: 55, mag: 4, load: 2.4, hip: .010, ads: 0, kick: 4.4, fall: 900, ready: .30, rail: true },
  chinook: { slot: 'special', name: 'Chinook', say: 'Minigun, spins up first', auto: true, dmg: 27, rpm: 1700, mag: 220, load: 4.2, hip: .030, ads: .014, kick: .30, fall: 90, ready: .40, spin: .55 },
};
// Parts. fit: which guns take them, the rest are factors
export const MODS = {
  sight: { iron: { name: 'Iron sights', say: 'Clear view' }, dot: { name: 'Red dot', say: 'Quick to aim', ready: .9 }, scope: { name: '4x scope', say: 'For long shots', ready: 1.25, zoom: 1 } },
  muzzle: { none: { name: 'Bare barrel', say: 'Light', ready: .95 }, brake: { name: 'Muzzle brake', say: 'Less recoil', kick: .68 }, silencer: { name: 'Silencer', say: 'Quiet, aliens notice you later', dmg: .92, quiet: 1 }, long: { name: 'Long barrel', say: 'Reaches further', fall: 1.6, ads: .7, ready: 1.12 } },
  mag: { standard: { name: 'Standard', say: 'As it comes' }, big: { name: 'Extended', say: 'Half as many rounds again', mag: 1.5, load: 1.15 }, quick: { name: 'Quick pull', say: 'Reloads faster', load: .68 } },
  grip: { none: { name: 'No grip', say: 'Light', ready: .95 }, fore: { name: 'Foregrip', say: 'Steadier', kick: .8, hip: .85 }, laser: { name: 'Laser', say: 'Tighter from the hip', hip: .58 } },
};
// receiver, smaller parts, and everything that is held: grip, stock and handguard
export const FINISH = { field: ['Field', '#4a4e57', '#383b42', '#a98656'], carbon: ['Carbon', '#43464d', '#33353b', '#2e3034'], desert: ['Desert', '#b99c6c', '#7f6a48', '#8d7550'], pine: ['Pine', '#5a6b48', '#3b4635', '#39402f'], powder: ['Powder', '#dfe2e6', '#8f97a2', '#b9bfc7'], redrocks: ['Red Rocks', '#a8482f', '#4c3430', '#3a2f2d'], bluebird: ['Bluebird', '#3373b0', '#2b3e58', '#2b2f36'], aspen: ['Aspen gold', '#d9a432', '#4a3d28', '#33302b'], alien: ['Alien', '#58307e', '#35294a', '#3fae2a'] };
const FULL = { main: ['sight', 'muzzle', 'mag', 'grip'], pistol: ['sight', 'muzzle', 'mag', 'grip'], special: ['sight', 'mag', 'grip'] };
export const partsFor = (id) => FULL[GUNS[id].slot];
export const START = { pick: { pistol: 'ranger', main: 'fourteener', special: 'bigthompson' }, fit: {} };
export const kitOf = (kit, id) => ({ sight: GUNS[id].slot === 'main' && id !== 'powderkeg' ? 'dot' : 'iron', muzzle: 'none', mag: 'standard', grip: 'none', color: 'field', ...(kit.fit?.[id] || {}) });
export function spec(id, k) { // the gun with its parts on
  const g = { ...GUNS[id], id, zoom: 0, quiet: 0 }; for (const c of partsFor(id)) { const m = MODS[c][k[c]] || {}; for (const q of ['dmg', 'kick', 'hip', 'ads', 'fall', 'load', 'ready']) if (m[q] && g[q]) g[q] *= m[q]; if (m.mag) g.mag = Math.round(g.mag * m.mag); if (m.zoom) g.zoom = 1; if (m.quiet) g.quiet = 1; } return g;
}
// Where things sit on each gun. top: where a sight is fixed, eye: the line over its own sights, ry and front: the bore at the muzzle, left: the other hand, under: the bottom of the handguard
const RAIL = .0315, FIX = {
  ranger: { top: .052, eye: .0605, ry: .037, front: -.149, left: [-.012, -.045, .012], back: .50, port: [.018, .045, -.05], sz: -.004, pistol: true }, tommyknocker: { top: .052, eye: .0605, ry: .037, front: -.191, left: [-.012, -.045, .012], back: .50, port: [.018, .045, -.05], sz: -.004, pistol: true },
  magnum: { top: .058, eye: .0735, ry: .043, front: -.241, left: [-.012, -.050, .022], back: .52, drop: [-.05, -.02, 0], sz: -.045, pistol: true },
  fourteener: { top: .079, ry: .050, front: -.4665, left: [0, .022, -.245], back: .175, drop: [0, -.2, .02], post: -.30 }, timberline: { top: .079, ry: .050, front: -.572, left: [0, .022, -.285], back: .20, drop: [0, -.2, .02], post: -.36 }, switchback: { top: .077, ry: .040, front: -.297, left: [0, .016, -.200], back: .18, drop: [0, -.2, 0], post: -.13, peep: .03 },
  avalanche: { top: .097, ry: .045, front: -.600, left: [0, .002, -.243], own: true, back: .20, drop: [-.10, -.12, 0], post: -.15, peep: .02 }, powderkeg: { top: .066, eye: .0775, ry: .052, front: -.532, left: [0, -.002, -.265], back: .20, pump: true },
  bigthompson: { top: .124, eye: .152, ry: .070, front: -.42, left: [0, -.030, -.222], own: true, back: .22, drop: [0, 0, -.25], port: null }, hailstorm: { top: .121, ry: .076, front: -.355, left: [0, .010, -.240], back: .20, port: null, post: -.155, peep: -.025 }, alpenglow: { top: .093, ry: .050, front: -.562, left: [0, -.004, -.215], back: .20, port: null, post: -.085, peep: .045 },
  chinook: { top: .10, eye: .20, ry: -.030, front: -.50, left: [-.085, .028, -.022], hand: [.016, -.130, .088], own: true, back: .20, drop: [-.12, -.12, 0], spin: [0, -.030, 0], low: true },
};
// every gun is a file with its shapes and a picture with the shading and the rubbed edges of its surface, which loads when the gun is first drawn
const [EXTRA, ...PACKS] = await Promise.all(['extras', ...Object.keys(GUNS)].map((n) => loadPack(`models/guns/${n}.bin`))), PACK = {}, MATS = {}; Object.keys(GUNS).forEach((id, i) => { PACK[id] = PACKS[i]; }); const KEYS = ['#ff00ff', '#ff00fe', '#ff00fd'];
const look = (n) => (MATS[n] ||= gunMat(Object.assign(new THREE.TextureLoader().load(`models/guns/${n}.webp`), { flipY: false, anisotropy: 4 })));
// Puts the meshes together: { root, mag, slide, eye (where the eye goes), tip, left (left hand) }
export function build(id, k) {
  const own = PACK[id], fin = (FINISH[k.color] || FINISH.field).slice(1).map((c) => hex(c)), F = FIX[id], root = new THREE.Group(), o = { id, root, port: [.03, .05, -.06], drop: [0, -.16, 0], ...F, left: [...F.left] };
  const put = (n, to, x = 0, y = 0, z = 0) => { const from = own[n] ? own : EXTRA, g = from[n].clone(), C = from[n].userData.pal, a = g.attributes.color.array, K = from.pal.map((c) => KEYS.indexOf(c)); for (let i = 0; i < C.length; i++) { const c = fin[K[C[i]]]; if (c) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } } const m = new THREE.Mesh(g, look(own[n] ? id : 'extras')); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); to.add(m); return m; };
  o.main = put(id, root); o.mag = new THREE.Group(); root.add(o.mag); o.back += F.pistol ? -.06 : .035; put(id + '_mag', o.mag); if (own[id + '_slide']) { o.slide = put(id + '_slide', root); if (o.spin) o.slide.position.set(...o.spin); }
  const P = partsFor(id), S = P.includes('sight') ? k.sight : 'iron'; let front = F.front; const sz = F.sz ?? -.03;
  if (S === 'iron') { if (!F.eye) { o.eye = F.top + RAIL; put('peep', root, 0, F.top, F.peep ?? .035); put('post', root, 0, F.top - .0105, F.post); } }
  else if (S === 'dot') { put('dot', root, 0, F.top, sz); o.eye = F.top + RAIL; o.dot = [0, o.eye, sz - .018]; } else { put('scope', root, 0, F.top, sz); o.eye = F.top + .038; o.scope = true; o.back += .03; }
  if (P.includes('muzzle') && k.muzzle !== 'none') { put(k.muzzle, root, 0, F.ry, front); front -= { brake: .0525, silencer: .16, long: .108 }[k.muzzle]; }
  if (P.includes('mag')) { if (k.mag === 'big' && !o.spin && id !== 'magnum' && id !== 'hailstorm' && id !== 'bigthompson' && id !== 'powderkeg') { o.mag.children[0].scale.set(1.06, 1.22, 1.03); } else if (k.mag === 'quick') { const b = own[id + '_mag'].boundingBox, m = new THREE.Mesh(new Part().box(0, b.min.y + .006, (b.min.z + b.max.z) / 2 - (o.pistol ? -.008 : .012), .034, .010, .040, RED, { bev: .004 }).geo(), gunMat()); m.frustumCulled = false; o.mag.add(m); } }
  if (k.grip === 'fore' && !o.low && !o.own && P.includes('grip')) { const l = o.left; if (!o.pistol) { put('fore', root, 0, l[1] + .002, l[2]); o.left = [0, l[1] - .040, l[2]]; o.stub = true; } }
  if (k.grip === 'laser' && P.includes('grip')) { const z = o.pistol ? -.105 : (o.left[2] - .07), y = o.pistol ? -.010 : F.ry, x = o.pistol ? 0 : id === 'bigthompson' ? .068 : .034; put('laser', root, x, y, z); o.laser = [x, y, z - .03]; }
  { const b = own[id + '_mag'].boundingBox; o.held = o.pistol ? [-.012, b.min.y + .012, (b.min.z + b.max.z) / 2] : id === 'bigthompson' ? [-.03, .02, -.46] : [b.min.x - .006, Math.max(b.min.y + .05, (b.min.y + b.max.y) / 2), (b.min.z + b.max.z) / 2]; o.keep = id === 'magnum' || id === 'hailstorm' || id === 'powderkeg' || id === 'bigthompson'; } o.tip = [0, F.ry, front]; return o;
}
