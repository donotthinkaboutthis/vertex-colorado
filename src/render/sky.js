import * as THREE from 'three';
import { U } from '../world/materials.js';
// Palette keyframes by sun height in degrees. Strong warm sun, cool blue sky light in the shade: about 5 to 1 at noon and 4 to 1 at golden hour, so shapes stand out and shadows never turn grey.
const c = (h) => new THREE.Color(h);
const KEYS = [
  { e: -14, zen: c('#0a1836'), hor: c('#1b3059'), sun: c('#2a3f6b'), key: c('#8fb4ee'), ki: .50, sky: c('#2f4f8e'), gnd: c('#182442'), ai: .52, ex: 1.18 },
  { e: -6, zen: c('#1b3a78'), hor: c('#6582b4'), sun: c('#e88a62'), key: c('#9fb2e6'), ki: .42, sky: c('#4a72bc'), gnd: c('#38405e'), ai: .92, ex: 1.16 }, // blue hour
  { e: -1, zen: c('#33589c'), hor: c('#d09a8c'), sun: c('#ff7f42'), key: c('#ff8a52'), ki: .5, sky: c('#6a8ed0'), gnd: c('#705a62'), ai: 1.06, ex: 1.10 },
  { e: 4, zen: c('#4478b8'), hor: c('#e6bd98'), sun: c('#ffa050'), key: c('#ff9446'), ki: 3.7, sky: c('#7598d4'), gnd: c('#94705a'), ai: .84, ex: 1.02 }, // golden hour
  { e: 11, zen: c('#3f80c6'), hor: c('#dfcbb0'), sun: c('#ffc074'), key: c('#ffb768'), ki: 4.4, sky: c('#7fa6e4'), gnd: c('#a08a66'), ai: .86, ex: .97 },
  { e: 26, zen: c('#2a74c6'), hor: c('#b4d6e4'), sun: c('#ffe2b2'), key: c('#ffdca6'), ki: 4.6, sky: c('#86b0f0'), gnd: c('#a0a27a'), ai: .90, ex: .92 },
  { e: 60, zen: c('#1c66c2'), hor: c('#a8d4ea'), sun: c('#fff0d2'), key: c('#fff0d6'), ki: 4.7, sky: c('#8cb8f4'), gnd: c('#9ea882'), ai: .94, ex: .90 },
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
