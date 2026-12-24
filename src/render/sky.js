import * as THREE from 'three';
import { U } from '../world/materials.js';
// Palette keyframes by sun height in degrees. Warm, hazy, a little storybook.
const c = (h) => new THREE.Color(h);
const KEYS = [
  { e: -14, zen: c('#0b1738'), hor: c('#1c2f57'), sun: c('#2a3f6b'), key: c('#8fb0e8'), ki: .42, sky: c('#33508a'), gnd: c('#1b2440'), ai: .55, ex: 1.15 },
  { e: -5, zen: c('#2b3b74'), hor: c('#8a6a92'), sun: c('#e9825c'), key: c('#c79ad0'), ki: .4, sky: c('#6673b4'), gnd: c('#4b3a56'), ai: .75, ex: 1.12 },
  { e: 1, zen: c('#5a6da8'), hor: c('#c790a6'), sun: c('#ff9a5a'), key: c('#ff8a4a'), ki: 1.9, sky: c('#8f8fc6'), gnd: c('#7c5560'), ai: .95, ex: 1.05 },
  { e: 9, zen: c('#6f93c0'), hor: c('#d8b2b0'), sun: c('#ffc07a'), key: c('#ffb066'), ki: 3.1, sky: c('#a9aecb'), gnd: c('#a07c68'), ai: 1.05, ex: 1.0 },
  { e: 24, zen: c('#5d97cb'), hor: c('#c5cfd2'), sun: c('#ffe0b0'), key: c('#ffd9a2'), ki: 3.5, sky: c('#a9bfd9'), gnd: c('#a8947a'), ai: 1.1, ex: .95 },
  { e: 60, zen: c('#4a8fcf'), hor: c('#bcd3dc'), sun: c('#fff0d2'), key: c('#fff0d8'), ki: 3.7, sky: c('#aac6e2'), gnd: c('#a89c84'), ai: 1.15, ex: .92 },
];
export const S = { zen: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color(), key: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), ki: 1, ai: 1, ex: 1, elev: 10, dir: new THREE.Vector3(), light: new THREE.Vector3(), night: 0 };
export function setTime(hours, day = 264) { // solar position for Denver, day 264 is late September
  const lat = 39.65 * Math.PI / 180, dec = 23.44 * Math.PI / 180 * Math.sin((284 + day) / 365 * 2 * Math.PI), H = (hours - 13) * Math.PI / 12;
  const se = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), el = Math.asin(se), az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H));
  const e = el * 180 / Math.PI; S.elev = e; S.dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++; const a = KEYS[i], b = KEYS[i + 1], t = Math.max(0, Math.min(1, (e - a.e) / (b.e - a.e)));
  for (const k of ['zen', 'hor', 'sun', 'key', 'sky', 'gnd']) S[k].copy(a[k]).lerp(b[k], t); for (const k of ['ki', 'ai', 'ex']) S[k] = a[k] + (b[k] - a[k]) * t;
  S.night = Math.max(0, Math.min(1, (3 - e) / 7));
  if (e < -4) S.light.set(-.45, .62, .5).normalize(); else S.light.copy(S.dir); if (e >= -4 && S.light.y < .035) { S.light.y = .035; S.light.normalize(); }
  const dip = Math.min(1, Math.abs(e + 4) / 1.5); S.ki *= dip;
  U.uSunDir.value.copy(S.light); U.uNight.value = S.night; U.uSunCol.value.copy(S.key).multiplyScalar(S.ki * .5); U.uSkyA.value.copy(S.zen); U.uSkyB.value.copy(S.hor); U.uCast.value = e > -4 ? 1 : 0;
}
