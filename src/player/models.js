import * as THREE from 'three';
import { Part, heroMaterial } from './build.js';
import { loadPack } from './pack.js';
// The three machines. Their shapes are made in tools/models, here they are hung on the joints that move them.
export const mat = heroMaterial();
const [CAR, JET, MECH, TRAFFIC] = await Promise.all(['mustang', 'jet', 'mech', 'traffic'].map((n) => loadPack(`models/${n}.bin`))); export { TRAFFIC };
export class Form {
  constructor(pack, skin = mat) { this.pack = pack; this.skin = skin; this.bent = skin.bent; this.root = new THREE.Group(); this.parts = []; this.joints = {}; }
  joint(name, parent, x, y, z) { const j = new THREE.Object3D(); j.position.set(x, y, z); (parent ? this.joints[parent] : this.root).add(j); this.joints[name] = j; j.userData.home = j.position.clone(); return j; }
  add(joint, build) { let g; if (typeof build === 'string') g = this.pack[build]; else { const p = new Part(); build(p); g = p.geo(); } const m = new THREE.Mesh(g, joint && joint !== 'b' ? mat : this.skin); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (typeof build === 'string') m.name = build; (joint ? this.joints[joint] : this.root).add(m); m.userData.c = g.boundingBox.getCenter(new THREE.Vector3()); this.parts.push(m); return m; }
}
export function mustang() {
  const f = new Form(CAR, heroMaterial()); for (const n of ['car1', 'car2', 'car3', 'cab', 'glass', 'face', 'lampL', 'lampR', 'mirL', 'mirR', 'bumpF', 'bumpR', 'under', 'rear', 'tailL', 'tailR']) f.add(null, n);
  f.wheels = []; for (const [n, z] of [['f', -1.37], ['r', 1.37]]) for (const s of [-1, 1]) { const k = 'w' + n + (s > 0 ? 'R' : 'L'), j = f.joint(k, null, s * .785, .335, z); j.userData.front = n === 'f'; f.wheels.push(j); f.add(k, s > 0 ? 'wheelR' : 'wheelL'); }
  f.size = [1.0, 1.3, 2.35]; return f;
}
export function jet() {
  const f = new Form(JET, heroMaterial()); f.joint('b', null, 0, 1.62, 0); for (const n of ['jet1', 'jet2', 'jet3', 'jetL', 'jetR', 'jetN']) f.add('b', n);
  for (const s of [-1, 1]) { const n = s > 0 ? 'R' : 'L'; f.joint('s' + n, 'b', s * 1.164, .082, 4.51); f.add('s' + n, 'stab' + n); } f.joint('gear', 'b', 0, 0, 0); f.add('gear', 'jetG'); f.size = [4.4, 2.6, 6.2]; return f;
}
export function mech() {
  const f = new Form(MECH), J = (...a) => f.joint(...a), A = (j, ...n) => n.forEach((k) => f.add(j, k)); J('hip', null, 0, 3.35, 0); J('torso', 'hip', 0, .45, 0); J('head', 'torso', 0, 2.02, -.10); A('hip', 'hip'); A('torso', 'waist', 'chest', 'grille', 'collar', 'back', 'nozzle'); A('head', 'head');
  for (const s of [-1, 1]) {
    const n = s > 0 ? 'R' : 'L'; J('wing' + n, 'torso', s * .55, 1.45, 1.05); A('wing' + n, 'wing' + n); J('arm' + n, 'torso', s * 1.32, 1.50, .02); J('fore' + n, 'arm' + n, s * .16, -1.08, 0); J('hand' + n, 'fore' + n, 0, -1.18, 0); A('arm' + n, 'sh' + n, 'shw' + n, 'up' + n); A('fore' + n, 'fo' + n); A('hand' + n, 'ha' + n);
    J('thigh' + n, 'hip', s * .50, -.12, 0); J('shin' + n, 'thigh' + n, 0, -1.42, 0); J('foot' + n, 'shin' + n, 0, -1.46, 0); A('thigh' + n, 'th' + n); A('shin' + n, 'sn' + n, 'fin' + n, 'snw' + n); A('foot' + n, 'ft' + n);
  }
  f.size = [1.9, 6.4, 1.2]; return f;
}
