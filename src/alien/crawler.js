// Creatures on the ground. They hunt people, leap at the player and spit at whatever is out of reach.
const FAR = { X: 1e9, Z: 1e9 }, R = Math.random, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function make(inv, x, z, rise = 0) {
  const s = .95 + R() * .45, y = inv.ground(x, z); return { foe: true, kind: 'crawl', mid: 0, X: x, Y: y + 1.1 * s, Z: z, y, s, r: 1.25 * s, yaw: R() * 6.28, v: 0, vx: 0, vy: 0, vz: 0, hp: 62 * s * s, max: 62 * s * s, worth: .015, ph: R() * 6, amp: 0, think: R() * .3, cd: .5 + R(), spit: 2 + R() * 4, flash: 0, rear: 0, rise, px: 0, rx: 0, rz: 0, mad: 0, side: 0, wait: 0, to: [x, z] };
}
export function step(inv, u, dt) {
  const w = inv.w, you = inv.you; u.flash = Math.max(0, u.flash - dt * 6); u.rear = Math.max(0, u.rear - dt * 2.6);
  if (u.dead) { // tumbles away and bursts
    u.t += dt; u.vy -= 20 * dt; u.X += u.vx * dt; u.y += u.vy * dt; u.Z += u.vz * dt; u.rx += u.wx * dt; u.rz += u.wz * dt; const g = inv.ground(u.X, u.Z, u.y + 1); if (u.y < g && u.vy < 0) { u.y = g; u.vy = u.vy < -5 ? -u.vy * .3 : 0; for (const k of ['vx', 'vz', 'wx', 'wz']) u[k] *= .5; } u.Y = u.y + u.s; if (u.t < u.life) return true; inv.goo(u.X, u.Y, u.Z, .9); return false;
  }
  if (u.rise > 0) { u.rise = Math.max(0, u.rise - dt / 1.1); u.amp = 1; u.ph += dt * 16; if (R() < dt * 30) inv.dirt(u.X, u.y, u.Z, 1.2); if (u.rise > 0) return true; }
  const dx = you.x - u.X, dz = you.z - u.Z, d = Math.hypot(dx, dz); u.mad -= dt; u.cd -= dt; u.spit -= dt; u.wait -= dt;
  if (u.air) { // in the middle of a leap
    u.vy -= 20 * dt; u.X += u.vx * dt; u.y += u.vy * dt; u.Z += u.vz * dt; u.Y = u.y + 1.1 * u.s; u.rx = clamp(u.vy * .05, -.6, .6); u.amp = .3; const g = inv.ground(u.X, u.Z, u.y + 1);
    if (!u.bit && !you.gone && inv.off(u.X, u.Y, u.Z) < 1.15 * u.s) { u.bit = true; inv.hurt(7, u.X, u.Y, u.Z); inv.sound.alien('bite', inv.far(u)); inv.sparks(u.X, u.Y, u.Z, 6); u.vx *= -.35; u.vz *= -.35; u.vy = 3.5; }
    if (u.y <= g && u.vy < 0) { u.y = g; u.air = false; u.cd = 1.1 + R() * 1.2; u.v = 3; u.rx = 0; } return true;
  }
  if ((u.think -= dt) < 0) {
    u.think = .25 + R() * .2; u.goal = null; if (!you.gone && you.low && d < (u.mad > 0 ? 190 : 100)) u.goal = you; else { let b = 70; for (const c of inv.life.people) { if (c.X === undefined || c.taken) continue; const q = Math.hypot(c.X - u.X, c.Z - u.Z); if (q < b) { b = q; u.goal = c; } } }
    if (u.goal && u.goal !== you && R() < .5 && Math.hypot(u.goal.X - u.X, u.goal.Z - u.Z) < 22) inv.life.panic(u.X, u.Z, 26); // people run from it
    if (!u.goal && (!u.to || Math.hypot(u.to[0] - u.X, u.to[1] - u.Z) < 4 || R() < .02)) u.to = inv.ring(22, 180, u);
  }
  const g = u.goal, hunt = g === you, tx = (hunt ? you.x + you.vx * .3 : g ? g.X : u.to[0]) - u.X, tz = (hunt ? you.z + you.vz * .3 : g ? g.Z : u.to[1]) - u.Z, L = Math.hypot(tx, tz);
  if (g && !hunt && L < 1.9 && u.wait < 0) { if (inv.life.people.includes(g)) { inv.arms.wreck.toss(g, { x: u.X, z: u.Z }, 8); inv.sound.poof(inv.far(u)); inv.sound.alien('bite', inv.far(u)); inv.life.panic(u.X, u.Z, 34); } u.goal = null; u.wait = .7; u.rear = .6; }
  if (hunt && d < 10 && u.cd < 0 && Math.abs(wrap(Math.atan2(-dx, -dz) - u.yaw)) < .8) { const T = .34 + d * .036, v = Math.min(19, L / T); u.air = true; u.bit = false; u.vx = tx / (L || 1) * v; u.vz = tz / (L || 1) * v; u.vy = 10 * T + clamp(you.y - u.y - 1.5, -2, 5) / T; inv.sound.alien('chitter', inv.far(u)); return true; }
  const want = u.wait > 0 ? 0 : hunt ? (d < 5 ? 5 : 12.5) : g ? 8.5 : 3.4, a = Math.atan2(-tx, -tz) + u.side; u.side *= Math.exp(-1.6 * dt); u.yaw += clamp(wrap(a - u.yaw), -5.5 * dt, 5.5 * dt); u.v += clamp(want - u.v, -30 * dt, 18 * dt);
  const ox = u.X, oz = u.Z; u.X -= Math.sin(u.yaw) * u.v * dt; u.Z -= Math.cos(u.yaw) * u.v * dt;
  w.buildingAt(u.X, u.Z, 1.2, (i, t, nx, nz, q, y1, y0) => { if (u.y > y1 - .7 || u.y + 1.5 < y0) return; u.X += nx * q; u.Z += nz * q; if (Math.abs(u.side) < .3) u.side = (Math.sin(u.yaw) * nz - Math.cos(u.yaw) * nx > 0 ? 1 : -1) * 1.5; }); // walls turn it aside
  const b = inv.hive || FAR, bx = u.X - b.X, bz = u.Z - b.Z, br = Math.hypot(bx, bz); if (br < 14.5) { u.X += bx / br * (14.5 - br); u.Z += bz / br * (14.5 - br); if (Math.abs(u.side) < .3) u.side = 1.3; }
  for (const q of inv.crawl) { if (q === u || q.dead) continue; const ex = u.X - q.X, ez = u.Z - q.Z, m = ex * ex + ez * ez; if (m < 6 && m > 1e-4) { const l = Math.sqrt(m), k = (2.45 - l) * .5; u.X += ex / l * k * .5; u.Z += ez / l * k * .5; } }
  const go = Math.hypot(u.X - ox, u.Z - oz), h = inv.ground(u.X, u.Z, u.y + 1.3), dy = h - u.y; u.y = dy < -2.5 ? Math.max(h, u.y - 14 * dt) : u.y + dy * Math.min(1, dt * 14); if (go > .001) u.rx += (clamp(Math.atan2(dy, go + .1) * .5, -.6, .6) - u.rx) * Math.min(1, dt * 6); u.Y = u.y + 1.1 * u.s; u.amp += (Math.min(1, .15 + u.v / 6) - u.amp) * Math.min(1, dt * 8); u.ph += Math.max(u.v, .6) * dt * 2.7;
  if (u.spit < 0) { const e = Math.hypot(d, you.y - u.Y); u.spit = .5 + R() * .7; if (!you.gone && e > 12 && e < (you.low ? 95 : 330) && inv.pay(1)) { if (inv.sees(u.X, u.y + 2.6 * u.s, u.Z)) { u.spit = 3.5 + R() * 4; u.rear = 1; inv.arms.at(.16, () => { if (!u.dead) spit(inv, u); }); } else inv.pot += 1; } }
  return true;
}
function spit(inv, u) { // a glob that drops short of a fast target
  const you = inv.you, y = u.y + 2.6 * u.s, dx = you.x - u.X, dy = you.y - y, dz = you.z - u.Z, D = Math.hypot(dx, dy, dz), sp = you.low ? 34 + D * .16 : 150, T = D / sp, g = you.low ? 13 : 4, e = you.low ? 1.2 : 4; inv.sound.alien('spit', inv.far(u));
  inv.fire({ k: 'glob', x: u.X, y, z: u.Z, vx: (dx + you.vx * T * .8 + (R() - .5) * e) / T, vy: (dy + you.vy * T * .8) / T + g * T / 2, vz: (dz + you.vz * T * .8 + (R() - .5) * e) / T, g, l: 5, dmg: 6, r: .9 });
}
export function die(inv, u, p, power) { const dx = u.X - p.x, dz = u.Z - p.z, l = Math.hypot(dx, dz) || 1, k = .7 + R() * .5; u.t = 0; u.life = .55 + R() * .6; u.vx = dx / l * power * k; u.vz = dz / l * power * k; u.vy = 4 + power * .35 * k; u.wx = (R() - .5) * 14; u.wz = (R() - .5) * 14; inv.goo(u.X, u.Y, u.Z, .55); inv.sound.alien('splat', inv.far(u)); }
export function draw(inv, u) { const s = u.s, up = u.rise > 0 ? -2.9 * s * u.rise : 0; inv.herd.crawl.add(inv.mat(u.X, u.y + up, u.Z, u.yaw, s, u.rx + u.rear * .22, u.rz), u.flash, u.ph, u.amp, u.rear); }
