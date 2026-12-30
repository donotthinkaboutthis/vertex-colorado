import * as THREE from 'three';
import { Hands, soup } from './hands.js';
// The gun and both arms in front of the eyes: where they rest, how they swing with every step, kick, aim, and change magazines. They are seen through their own narrower lens, so nothing close to the eye looks stretched.
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => t * t * (3 - 2 * t), bump = (t, a, b, c, d) => smooth(clamp((t - a) / (b - a), 0, 1)) * (1 - smooth(clamp((t - c) / (d - c), 0, 1)));
const P = new V3(), Q = new Q4(), S0 = new V3(), PO = new V3(), A = new V3(), B = new V3(), F = new V3(), N = new V3(), QA = new Q4(), QB = new Q4(), M = new THREE.Matrix4(), tmp = { p: new V3(), q: new Q4(), pose: new Float32Array(20) };
export const LENS = 43; // height of the picture in degrees for everything held in the hands
// where the gun hangs when you do not aim: right, up, back
const HIP = { ranger: [.066, -.098, -.31], tommyknocker: [.066, -.098, -.31], magnum: [.070, -.104, -.31], fourteener: [.098, -.128, -.33], timberline: [.098, -.128, -.34], switchback: [.092, -.120, -.32], avalanche: [.108, -.150, -.34], powderkeg: [.098, -.126, -.34], bigthompson: [.150, -.176, -.36], hailstorm: [.112, -.152, -.36], alpenglow: [.110, -.148, -.36], chinook: [.135, -.170, -.44] };
// where the left hand works the action after a new magazine: a slap on the side or a pull on the handle
const ACT = { switchback: { p: [-.034, .060, -.112], f: [.50, .20, -.84], n: [.70, -.62, .30], pull: 1 }, avalanche: { p: [-.024, .040, -.020], f: [0, .05, -1], n: [1, 0, 0] }, fourteener: { p: [-.016, .022, -.050], f: [0, .05, -1], n: [1, 0, 0] } }; ACT.timberline = ACT.alpenglow = ACT.fourteener;
const FEED = { powderkeg: [[-.004, -.010, -.070], 4, [.30, -.10, -.95], [.25, .96, 0]], magnum: [[-.050, .028, -.012], 2, [.10, -.05, -1], [1, -.05, .1]], hailstorm: [[-.050, .050, -.028], 3, [.10, .05, -1], [1, 0, .1]] }; // guns that are filled by hand: where, how many trips, how the hand lies

// ---- once for every gun: where the hands go and how the fingers lie ----
export function hold(hands, id, m) {
  const list = (r) => { const a = []; r.traverse((o) => { if (o.isMesh && o.geometry.index && o.geometry.attributes.aT) a.push(o); }); return a; }, all = list(m.root), tris = soup(all, m.root), h = m.hands = {}, l = m.left, k = m.hand, both = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  h.R = hands.grasp(1, tris, { p: k ? [k[0] - .016, k[1], k[2] + .014] : [0, -.050, .050], f: [.48, -.30, -.70], n: [-.80, 0, -.60], open: -.1, thumb: [.45, -.2], trig: k ? null : [.005, m.trigger ?? -.016, m.trigger ? -.070 : -.040] });
  if (m.pistol) h.L = hands.grasp(0, both(tris, hands.arm[1].skin(h.R.p, h.R.q, h.R.pose)), { p: [-.01, -.058, .012], f: [.42, -.36, -.80], n: [.88, .08, .46], open: -.1, thumb: [-.25, -.25] });
  else if (m.own || m.stub) h.L = hands.grasp(0, tris, { p: l, f: [.46, -.12, -.88], n: [.86, .02, .50], open: -.1, thumb: [.45, -.2] });
  else h.L = hands.grasp(0, tris, { p: l, f: [.62, -.16, -.74], n: [.52, .84, .22], open: -.1, thumb: [.1, -.1] });
  const mg = soup(list(m.mag), m.root), at = m.held; if (!m.keep || id === 'bigthompson') h.M = m.pistol ? hands.grasp(0, mg, { p: [0, at[1] - .006, at[2]], f: [.50, .10, -.86], n: [.12, .98, .10], thumb: [.2, -.1] }) : hands.grasp(0, mg, { p: at, f: [.50, .24, -.82], n: [.84, .06, .52], open: -.1, thumb: [.4, -.2] });
  if (ACT[id]) h.T = hands.grasp(0, tris, { ...ACT[id], open: -.05, thumb: [.2, -.1] }); const fist = new Float32Array(20).map((_, i) => (i < 4 ? [.7, .3, .5, .5][i] : [0, 1.25, 1.45, .8][i % 4])); h.F = { p: new V3(), q: Hands.turn(F.set(.20, .22, -.95), N.set(.75, -.62, .1)), pose: fist };
  if (FEED[id]) { const [p, , f, n] = FEED[id]; h.I = { p: new V3(...p), q: Hands.turn(F.set(...f), N.set(...n)), pose: new Float32Array(20).map((_, i) => (i < 4 ? [.55, .25, .3, .3][i] : [0, .55, .75, .45][i % 4])) }; h.I.p.sub(A.set(.004, -.046, -.120).applyQuaternion(h.I.q)); }
}
// the empty magazine goes out along its shaft and away, the new one comes back the same way
const go = (m, out, t = 1) => { const d = m.drop, l = Math.hypot(...d) || 1; out.set(d[0], d[1], d[2]).multiplyScalar(.075 / l); return out.multiplyScalar(t); }, away = (m, out) => go(m, out).add(A.set(-.10, -.25, m.keep ? -.02 : .07));
export function magAt(m, t, out) { if (t < .17 || t > .565) return out.set(0, 0, 0); go(m, B); const near = B.clone(); away(m, B); const a = smooth(clamp((t - .17) / .06, 0, 1)), b = smooth(clamp((t - .22) / .11, 0, 1)), c = smooth(clamp((t - .40) / .105, 0, 1)), d = smooth(clamp((t - .50) / .065, 0, 1)); if (t < .4) return out.copy(near).multiplyScalar(a).lerp(B, b); return out.copy(B).lerp(near, c).multiplyScalar(1 - d); }
function mix(a, b, u, out) { out.p.lerpVectors(a.p, b.p, u); out.q.copy(a.q).slerp(b.q, u); for (let i = 0; i < 20; i++) out.pose[i] = a.pose[i] + (b.pose[i] - a.pose[i]) * u; return out; }
const slot = () => ({ p: new V3(), q: new Q4(), pose: new Float32Array(20) }), K = [slot(), slot(), slot()];
const put = (k, w, x = 0, y = 0, z = 0) => { k.p.copy(w.p); k.p.x += x; k.p.y += y; k.p.z += z; k.q.copy(w.q); k.pose.set(w.pose); return k; };
// where the left hand is while it changes the magazine. slide: how far the action is back
function work(id, m, t, slide, out) {
  const h = m.hands, L = put(K[0], h.L, 0, 0, m.pump ? slide : 0), seg = (a, b) => smooth(clamp((t - a) / (b - a), 0, 1));
  if (FEED[id]) { const n = FEED[id][1], a = .08, b = .74, u = clamp((t - a) / (b - a), 0, 1) * n, i = u % 1, near = u >= n ? 0 : Math.sin(Math.PI * clamp((i - .30) / .62, 0, 1)) ** .7, I = put(K[1], h.I, -.10 * (1 - near), -.21 * (1 - near), .05 * (1 - near)); return mix(L, I, t < .5 ? seg(.03, .13) : 1 - seg(.70, .79), out); }
  if (!h.M) return put(out, L); magAt(m, t, P); const G = put(K[1], h.M, P.x, P.y, P.z), on = seg(.05, .15); if (t < .62) return mix(L, G, on, out);
  if (!h.T) return mix(G, L, seg(.63, .80), out); const act = ACT[id], back = 1 - seg(.72, .80), T = put(K[2], h.T, act.pull ? 0 : -.075 * back, act.pull ? .025 * back : .02 * back, act.pull ? slide : .03 * back); if (t < .87) return mix(G, T, seg(.62, .75), out); return mix(T, L, seg(.89, .985), out);
}

// ---- the springs behind every shot ----
export function kick(g, S) { const k = g.k ||= { z: 0, p: 0, y: 0, r: 0, vz: 0, vp: 0, vy: 0, vr: 0 }, f = clamp(S.kick * .32, .22, 1.2), a = g.z > .5 ? .55 : 1; k.vz += f * 1.5 * a; k.vp += f * 1.9 * a; k.vy += (Math.random() - .5) * f * 1.5 * a; k.vr += (Math.random() - .5) * f * 5 * a; }
export function spring(g, dt) { const k = g.k; if (!k) return; const n = Math.max(1, Math.ceil(dt / .008)), h = Math.min(dt, .1) / n; for (let i = 0; i < n; i++) for (const [x, v, w, d] of [['z', 'vz', 520, 30], ['p', 'vp', 330, 21], ['y', 'vy', 300, 22], ['r', 'vr', 240, 17]]) { k[v] += (-w * k[x] - d * k[v]) * h; k[x] += k[v] * h; } }

// ---- once a frame ----
const REST = { z: 0, p: 0, y: 0, r: 0 };
export function frame(g, at, marks, person, hands) {
  const n = g.now, m = n.m, S = n.s, id = n.id, z = smooth(g.z), h = 1 - z, t = performance.now() * .001, load = g.load > 0 ? 1 - g.load : 0, bob = person.bob * (1 - z * .88), ph = person.phase, run = smooth(clamp(g.run, 0, 1)) * h, k = g.k || REST, pis = m.pistol, big = m.low || id === 'bigthompson', H = HIP[id], armed = person.sky === 0 && person.wet < .45; m.root.visible = armed; if (!armed) return free(at, marks, person, hands, t); if (!m.hands && hands) hold(hands, id, m);
  const dip = load ? bump(load, 0, .14, .86, 1) : 0, drop = 1 - smooth(g.up), land = person.land, hit = g.hit > 0 ? 1 - g.hit / .42 : 0, jab = hit ? Math.sin(Math.PI * hit ** .6) : 0, th = g.thrown > 0 ? 1 - g.thrown / .5 : 0, arm = th ? Math.sin(Math.PI * th) : 0, mid = Math.sin(Math.PI * z), s1 = Math.sin(ph), c1 = Math.cos(ph), up2 = Math.abs(s1), step = .5 - .5 * Math.cos(ph * 2), slap = load ? bump(load, .795, .81, .82, .89) : 0, seat = load ? bump(load, .55, .57, .58, .64) : 0;
  // at rest it breathes, when he walks it swings in a flat eight, when he runs it hangs across the chest and pumps with the legs
  const br = (1 - z * .8), by = Math.sin(t * 1.55) * .0020 * br, bx = Math.sin(t * .83 + 1) * .0013 * br, w = bob * (1 - run * .3), rx = pis ? -.020 : -.045, ry = pis ? -.004 : -.006;
  at.position.set(lerp(H[0], 0, z) + bx + c1 * .0085 * w - g.sx * .16 * h + run * (rx + c1 * .026) - dip * (pis ? .020 : big ? .0 : .030) + jab * .05 + arm * .035 + k.y * .05,
    lerp(H[1], -m.eye, z) + by - up2 * .0085 * w - mid * .010 - g.sy * .14 * h + run * (ry - step * .022) + dip * (pis ? .062 : big ? .0 : .030) - drop * .26 - land * .045 - jab * .05 - arm * .055 - person.crouch * .004 * h - slap * .006 + seat * .010,
    lerp(H[2], -m.back, z) + k.z * (z > .5 ? .62 : 1) + run * .045 + dip * .010 + jab * .04 + drop * .05);
  at.rotation.set(lerp(.012, 0, z) + k.p * lerp(1, .22, z) + Math.sin(ph * 2 + .6) * .0065 * w + g.sy * .7 * h + run * ((pis ? .42 : -.16) + step * .07) + dip * (pis ? .30 : .20) - drop * .62 - land * .10 + seat * .05 - slap * .03 - arm * .14,
    lerp(pis ? .040 : .070, 0, z) + c1 * .0075 * w + g.sx * .75 * h + k.y * lerp(1, .3, z) + run * ((pis ? .22 : .72) + c1 * .055) + dip * (pis ? .20 : .16) - jab * .55 - arm * .10,
    lerp(-.035, 0, z) + c1 * .012 * w + g.sx * .9 * h + k.r * lerp(1, .35, z) + mid * .07 + run * ((pis ? .10 : .26) + c1 * .05) - dip * (pis ? .30 : big ? .10 : .34) + slap * .06 - jab * .35 - arm * .16 + drop * .25, 'YXZ'); at.updateMatrix();
  g.parts(m, S, load); const scoped = m.scope && g.z > .86; at.visible = !scoped; if (!hands || !m.hands) return; hands.group.visible = !scoped; const sl = m.slide && !m.spin ? m.slide.position.z : 0, L = load ? work(id, m, load, sl, tmp) : put(tmp, m.hands.L, 0, 0, m.pump ? sl : 0);
  if (hit || th) { // the left hand lets go: a jab, or a throw over the shoulder
    M.copy(at.matrix).invert(); const e = hit ? smooth(clamp(hit / .16, 0, 1)) * (1 - smooth(clamp((hit - .62) / .38, 0, 1))) : smooth(clamp(th / .14, 0, 1)) * (1 - smooth(clamp((th - .62) / .38, 0, 1))), f = hit ? smooth(clamp((hit - .10) / .16, 0, 1)) * (1 - .6 * smooth(clamp((hit - .34) / .3, 0, 1))) : smooth(clamp((th - .30) / .24, 0, 1)), to = put(K[2], m.hands.F); if (hit) to.p.set(lerp(-.17, .005, f), lerp(-.15, -.050, f), lerp(-.20, -.50, f)); else to.p.set(lerp(-.21, -.075, f), lerp(.02, .035, f), lerp(-.16, -.46, f)); Q.setFromRotationMatrix(M); to.p.applyMatrix4(M); to.q.premultiply(Q); if (th && f > .3) for (let i = 4; i < 20; i++) if (i % 4) to.pose[i] *= 1 - f * .8; put(K[1], L); mix(K[1], to, e, L); }
  const V = marks[0].position; V.set(.002, -.018, -.058).applyQuaternion(L.q).add(L.p); set(hands, 0, at, L); set(hands, 1, at, m.hands.R);
}
function set(hands, i, at, w) { const s = i ? 1 : -1; P.copy(w.p).applyMatrix4(at.matrix); Q.copy(at.quaternion).multiply(w.q); hands.arm[i].set(P, Q, w.pose, S0.set(s * .19, -.31, i ? .16 : .10), PO.set(s * (i ? .75 : .55), -.9, .15)); }
const EASY = new Float32Array(20).map((_, i) => (i < 4 ? [.35, .15, .2, .2][i] : [0, .25, .35, .25][i % 4])), GRAB = new Float32Array(20).map((_, i) => (i < 4 ? [.8, .3, .5, .5][i] : [0, 1.1, 1.4, .8][i % 4]));
function free(at, marks, person, hands, t) { // falling, under the parachute, swimming
  const s = person.sky, ph = person.phase, sw = Math.sin(ph * .7), w = Math.sin(t * 11) * .006, [L, R] = marks; at.position.set(0, 0, 0); at.rotation.set(0, 0, 0); at.updateMatrix(); at.visible = true; L.rotation.set(0, 0, 0); if (s === 1) { L.position.set(-.34 + w, -.02, -.52); R.position.set(.34 - w, -.03, -.52); L.rotation.set(.35, .35, .5); R.rotation.set(.35, -.35, -.5); } else if (s === 2) { L.position.set(-.215, .040 - Math.max(0, -person.turn) * .07, -.36); R.position.set(.215, .040 - Math.max(0, person.turn) * .07, -.36); L.rotation.set(1.1, 0, .25); R.rotation.set(1.1, 0, -.25); } else { L.position.set(-.20 - sw * .10, -.17, -.44 + sw * .09); R.position.set(.20 + sw * .10, -.17, -.44 + sw * .09); L.rotation.set(0, .3, 0); R.rotation.set(0, -.3, 0); }
  if (!hands) return; hands.group.visible = true; for (const [i, e] of [[0, L], [1, R]]) { const d = i ? 1 : -1; Hands.turn(F.set(-d * .15, .15, -1).applyQuaternion(e.quaternion), N.set(-d * .35, -1, 0).applyQuaternion(e.quaternion), Q); P.copy(e.position).sub(A.set(-.002 * d, -.018, -.058).applyQuaternion(Q)); hands.arm[i].set(P, Q, s === 2 ? GRAB : EASY, S0.set(d * .22, -.28, .10), PO.set(d * .8, -.8, .1)); }
}
