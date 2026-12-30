import * as crawler from './crawler.js';
import * as trooper from './trooper.js';
import { C } from '../world/format.js';
// Marauders. Small gangs climb out of the ground wherever you are, roam from shop to shop, shoot at cars and people, and fight whoever gets close.
// They use the same soldiers and creatures as the bases, but answer to a leader who is a head and a half bigger, and killing them does not hurt a base.
const R = Math.random, T = Math.PI * 2, KINDS = [['Marauders', 4, 0, 1], ['A hunting pack', 1, 6, 0], ['Raiders', 3, 3, 1], ['A scout party', 3, 0, 0], ['A warband', 5, 2, 1]];
export class Gangs {
  constructor(inv) { this.inv = inv; this.list = []; this.wait = 24; this.beaten = 0; this.told = 0; }
  get on() { return this.list.length > 0; }
  reset() { this.list = []; this.wait = Math.max(this.wait, 20); }
  units(g) { const I = this.inv; return [...I.troop, ...I.crawl].filter((u) => u.gang === g && !u.dead); }
  dry(x, z, r = 1.6) { const w = this.inv.w; if (!w.tileAt(x, z) || w.coverAt(x, z) === C.water) return false; let k = true; w.buildingAt(x, z, r, () => { k = false; }); return k; }
  // somewhere ahead of you, better near a shop or a gas station than in an empty field
  place() {
    const I = this.inv, p = I.pl, o = p.pos, e = I.e.cam.matrixWorld.elements, sp = p.speed, lo = 62 + sp * 2.2, hi = 120 + sp * 3.4, ahead = (x, z) => (x - o.x) * -e[8] + (z - o.z) * -e[10] > 0; const L = (I.arms.town?.near || []).filter((q) => q.ok && (q.k === 'shop' || q.k === 'gas') && q.d > lo && q.d < hi && ahead(q.x, q.z));
    for (let i = 0; i < 24; i++) { let x, z; if (L.length && i < 8) { const q = L[Math.floor(R() * L.length)]; x = q.x + (q.nx || 0) * 9 + (R() - .5) * 8; z = q.z + (q.nz || 0) * 9 + (R() - .5) * 8; } else { const a = Math.atan2(-e[10], -e[8]) + (R() - .5) * (i < 14 ? 1.7 : T), r = lo + R() * (hi - lo); x = o.x + Math.cos(a) * r; z = o.z + Math.sin(a) * r; } if (this.dry(x, z, 3) && Math.abs(I.w.heightAt(x, z) - o.y) < 45 && !(I.hive && Math.hypot(I.hive.X - x, I.hive.Z - z) < 170)) return [x, z]; } return null;
  }
  spawn(kind = Math.floor(R() * KINDS.length), at = this.place()) {
    if (!at) return null; const I = this.inv, [name, n, m, boss] = KINDS[kind], g = { name, X: at[0], Z: at[1], y: I.ground(...at), t: 0, to: null, turn: 5, shoot: 3, n: 0 }, spot = (r) => { for (let i = 0; i < 8; i++) { const a = R() * T, d = 2 + R() * r, x = g.X + Math.cos(a) * d, z = g.Z + Math.sin(a) * d; if (this.dry(x, z, .8)) return [x, z]; } return at; };
    const add = (u, k) => { u.gang = g; u.worth = 0; I[k].push(u); g.n++; return u; }; for (let i = 0; i < n; i++) add(trooper.make(I, ...spot(8), 1 + i * .35), 'troop'); for (let i = 0; i < m; i++) add(crawler.make(I, ...spot(9), 1 + i * .2), 'crawl'); if (boss) add(trooper.lead(trooper.make(I, ...at, 1.6)), 'troop');
    this.list.push(g); for (let i = 0; i < 26; i++) { const q = spot(8); I.dirt(q[0], I.ground(...q), q[1], 2); } I.sound.alien('grab', I.far(g)); I.sound.alien('horn', Math.max(60, I.far(g))); I.pot = Math.max(I.pot, 1); return g;
  }
  // called once a frame while the aliens are switched on
  update(dt) {
    const I = this.inv, p = I.pl, o = p.pos, low = I.you.low && !p.pending && !p.inTunnel && I.down <= 0 && !I.end; if (low && I.calm <= 0 && p.agl < 90 && I.hp > 35 && (this.wait -= dt) < 0) { const max = I.town || !I.e.quality ? 1 : 2; this.wait = 8; if (this.list.length < max) { const g = this.spawn(); if (g) { this.wait = 48 + R() * 55; I.ui.gang?.(g.name, g.n, Math.hypot(g.X - o.x, g.Z - o.z)); } } }
    for (const g of this.list) {
      const L = this.units(g); g.t += dt; const d = Math.hypot(g.X - o.x, g.Z - o.z); if (!L.length) { g.gone = true; if (!g.lost) { this.beaten++; I.hp = Math.min(100, I.hp + 25); I.ui.gangDone?.(g.name, this.beaten); } this.wait = Math.min(this.wait, 40 + R() * 30); continue; }
      let far = 1e9; for (const u of L) far = Math.min(far, Math.hypot(u.X - o.x, u.Z - o.z)); if (far > 340 || g.t > 420 && far > 160) { for (const k of ['troop', 'crawl']) I[k] = I[k].filter((u) => u.gang !== g); g.gone = g.lost = true; this.wait = Math.min(this.wait, 25); continue; }
      if ((g.turn -= dt) < 0) { g.turn = 14 + R() * 14; g.to = this.goal(g); } if (g.to) { const x = g.to[0] - g.X, z = g.to[1] - g.Z, l = Math.hypot(x, z); if (l > 2) { g.X += x / l * 2 * dt; g.Z += z / l * 2 * dt; } else g.to = null; }
      if ((g.shoot -= dt) < 0) { g.shoot = 1.4 + R() * 2.4; this.maraud(L); const u = L[Math.floor(R() * L.length)]; if (!(u.rise > 0)) I.life.panic(u.X, u.Z, 24); }
    } if (this.list.some((g) => g.gone)) this.list = this.list.filter((g) => !g.gone);
  }
  goal(g) { const I = this.inv, L = (I.arms.town?.near || []).filter((q) => q.ok && (q.k === 'shop' || q.k === 'gas' || q.k === 'camp') && Math.hypot(q.x - g.X, q.z - g.Z) < 130); if (L.length) { const q = L[Math.floor(R() * L.length)]; return [q.x + (q.nx || 0) * 7, q.z + (q.nz || 0) * 7]; } const P = I.life.people.filter((c) => c.X !== undefined && Math.hypot(c.X - g.X, c.Z - g.Z) < 150); if (P.length) { const c = P[Math.floor(R() * P.length)]; return [c.X, c.Z]; } for (let i = 0; i < 6; i++) { const a = R() * T, x = g.X + Math.cos(a) * 45, z = g.Z + Math.sin(a) * 45; if (this.dry(x, z, 2)) return [x, z]; } return null; }
  maraud(L) { // those who are not fighting you take it out on a car or a gas pump
    const I = this.inv, u = L.filter((q) => q.kind === 'troop' && !q.off.gun && q.goal !== I.you && !(q.rise > 0) && !(q.burst > 0))[0]; if (!u) return; let t = null, b = 36; for (const c of I.life.cars) { if (c.X === undefined || c.dead) continue; const d = Math.hypot(c.X - u.X, c.Z - u.Z); if (d < b && d > 4) { b = d; t = { c, x: c.X, y: c.Y + .8, z: c.Z }; } }
    if (R() < .10) for (const q of I.arms.town?.near || []) if (q.k === 'gas' && q.ok) for (const c of q.p) if (!I.arms.town.dead.has(c.key) && Math.hypot(c.x - u.X, c.z - u.Z) < 30 && Math.hypot(c.x - u.X, c.z - u.Z) > 11) t = { p: c, x: c.x, y: c.y + 1, z: c.z }; if (!t) return; u.look = Math.atan2(-(t.x - u.X), -(t.z - u.Z)); trooper.aimed(I, u, t); const l = Math.hypot(t.x - u.X, t.z - u.Z); I.arms.at(l / 74, () => { if (t.c && I.life.cars.includes(t.c)) I.arms.carHit(t.c, 26, { x: u.X, y: u.Y, z: u.Z }, 4); if (t.p) I.arms.town.hit(t.p, 24, I.arms); });
  }
}
