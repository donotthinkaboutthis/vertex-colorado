// The skeleton that every person shares: recorded human motion (Microsoft Rocketbox, MIT) is mixed here, limbs reach for things, and a body that gives out falls by physics.
export const N = 22, NF = 52; // body bones, and body bones plus fingers
export const B = { hip: 0, sp0: 1, sp1: 2, sp2: 3, neck: 4, head: 5, clL: 6, upL: 7, foL: 8, haL: 9, clR: 10, upR: 11, foR: 12, haR: 13, thL: 14, caL: 15, ftL: 16, toL: 17, thR: 18, caR: 19, ftR: 20, toR: 21 };
export let PAR = null;
export const setParents = (p) => { PAR = p; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// ---- quaternions in flat arrays ----
export const mul = (o, i, a, j, b, k) => { const x = a[j], y = a[j + 1], z = a[j + 2], w = a[j + 3], X = b[k], Y = b[k + 1], Z = b[k + 2], W = b[k + 3]; o[i] = w * X + x * W + y * Z - z * Y; o[i + 1] = w * Y - x * Z + y * W + z * X; o[i + 2] = w * Z + x * Y - y * X + z * W; o[i + 3] = w * W - x * X - y * Y - z * Z; };
export const mulC = (o, i, a, j, b, k) => { const x = a[j], y = a[j + 1], z = a[j + 2], w = a[j + 3], X = -b[k], Y = -b[k + 1], Z = -b[k + 2], W = b[k + 3]; o[i] = w * X + x * W + y * Z - z * Y; o[i + 1] = w * Y - x * Z + y * W + z * X; o[i + 2] = w * Z + x * Y - y * X + z * W; o[i + 3] = w * W - x * X - y * Y - z * Z; }; // a times b backwards
export const rot = (o, i, q, j, x, y, z) => { const a = q[j], b = q[j + 1], c = q[j + 2], w = q[j + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[i] = x + w * tx + b * tz - c * ty; o[i + 1] = y + w * ty + c * tx - a * tz; o[i + 2] = z + w * tz + a * ty - b * tx; };
const T1 = new Float64Array(4), T2 = new Float64Array(4), V1 = new Float64Array(3), V2 = new Float64Array(3), V3 = new Float64Array(3), ID = [0, 0, 0, 1];
export const axis = (o, i, x, y, z, a) => { const s = Math.sin(a / 2); o[i] = x * s; o[i + 1] = y * s; o[i + 2] = z * s; o[i + 3] = Math.cos(a / 2); };
// the shortest turn from direction a to direction b, both of length one
export const arc = (o, i, ax, ay, az, bx, by, bz) => { let w = 1 + ax * bx + ay * by + az * bz, x, y, z; if (w < 1e-4) { if (Math.abs(ax) > .6) { x = -az; y = 0; z = ax; } else { x = 0; y = az; z = -ay; } w = 0; } else { x = ay * bz - az * by; y = az * bx - ax * bz; z = ax * by - ay * bx; } const l = Math.hypot(x, y, z, w) || 1; o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; o[i + 3] = w / l; };
export const nlerp = (o, i, a, j, b, k, t) => { const s = a[j] * b[k] + a[j + 1] * b[k + 1] + a[j + 2] * b[k + 2] + a[j + 3] * b[k + 3] < 0 ? -t : t, r = 1 - t, x = a[j] * r + b[k] * s, y = a[j + 1] * r + b[k + 1] * s, z = a[j + 2] * r + b[k + 2] * s, w = a[j + 3] * r + b[k + 3] * s, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w || 1); o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l; };
const spinv = (o, i, q, j, x, y, z, a) => { axis(T2, 0, x, y, z, a); mul(o, i, T2, 0, q, j); }; // turn q about a world axis

// ---- a pose: how each bone sits in its parent, and where the hips are ----
export class Pose {
  constructor() { this.q = new Float32Array(N * 4); this.p = new Float32Array(3); for (let i = 3; i < N * 4; i += 4) this.q[i] = 1; this.w = 0; }
  copy(o) { this.q.set(o.q); this.p.set(o.p); return this; }
  // c: clip, t: seconds into it, w: how much of it to mix in, from: only from this bone on, bend: list of bones it may touch
  mix(c, t, w = 1, bones = null) {
    if (w <= 0) return this; let f = t * c.fps, n = c.n; f = c.once ? clamp(f, 0, n - 1.001) : ((f % n) + n) % n; const a = Math.floor(f), b = (a + 1) % n, k = f - a, A = a * N * 4, Bq = b * N * 4, q = this.q, C = c.q, s = 1 / 32767, L = bones ? bones.length : N;
    for (let e = 0; e < L; e++) { const i = bones ? bones[e] : e, j = i * 4, u = A + j, v = Bq + j; for (let m = 0; m < 4; m++) T1[m] = (C[u + m] * (1 - k) + C[v + m] * k) * s; if (w >= 1) { const l = 1 / Math.hypot(T1[0], T1[1], T1[2], T1[3]); for (let m = 0; m < 4; m++) q[j + m] = T1[m] * l; } else nlerp(q, j, q, j, T1, 0, w); }
    if (!bones || bones[0] === 0) { const P = c.p, g = 1 / 8192 / c.tall; for (let m = 0; m < 3; m++) { const v = (P[a * 3 + m] * (1 - k) + P[b * 3 + m] * k) * g; this.p[m] = w >= 1 ? v : this.p[m] + (v - this.p[m]) * w; } } return this;
  }
  to(o, w) { for (let i = 0; i < N * 4; i += 4) nlerp(this.q, i, this.q, i, o.q, i, w); for (let i = 0; i < 3; i++) this.p[i] += (o.p[i] - this.p[i]) * w; return this; }
}

// ---- the body: how far each bone has turned away from how the model was drawn (D) and where its joint is (X) ----
export class Body {
  constructor(who) { this.D = new Float32Array(NF * 4); this.X = new Float32Array(NF * 3); this.R = new Float32Array(NF * 4); this.be(who); }
  be(who) { this.who = who; return this; } // who: { rq, rp, off, tall }
  // root: quaternion that turns the whole body
  solve(pose, root = ID, n = N) {
    const { rq, off, tall } = this.who, { D, X, R } = this, q = pose.q, P = PAR; mul(R, 0, root, 0, q, 0); rot(X, 0, root, 0, pose.p[0] * tall, pose.p[1] * tall, pose.p[2] * tall); mulC(D, 0, R, 0, rq, 0);
    for (let b = 1; b < n; b++) { const p = P[b], j = b * 4, k = b * 3, u = p * 4; if (b < N) mul(R, j, R, u, q, j); else mul(R, j, R, u, this.who.fq, (b - N) * 4); rot(X, k, R, u, off[k], off[k + 1], off[k + 2]); X[k] += X[p * 3]; X[k + 1] += X[p * 3 + 1]; X[k + 2] += X[p * 3 + 2]; mulC(D, j, R, j, rq, j); } return this;
  }
  // after bone b was turned to q: everything that hangs on it comes along
  turn(b, q, n = N) { const { D, X } = this; mulC(T1, 0, q, 0, D, b * 4); const x = X[b * 3], y = X[b * 3 + 1], z = X[b * 3 + 2], P = PAR; const t = [T1[0], T1[1], T1[2], T1[3]]; for (let c = b; c < n; c++) { let p = c; while (p > b) p = P[p]; if (p !== b) continue; mul(D, c * 4, t, 0, D, c * 4); if (c > b) { const k = c * 3; rot(X, k, t, 0, X[k] - x, X[k + 1] - y, X[k + 2] - z); X[k] += x; X[k + 1] += y; X[k + 2] += z; } } return this; }
  about(b, x, y, z, a, n = N) { spinv(V4, 0, this.D, b * 4, x, y, z, a); return this.turn(b, V4, n); }
  shift(x, y, z, n = N) { const X = this.X; for (let i = 0; i < n * 3; i += 3) { X[i] += x; X[i + 1] += y; X[i + 2] += z; } return this; }
  // bends the limb a, b so that its end c lands on a point. px py pz: where the elbow or knee points. h: how far to go there, 0 to 1
  reach(a, b, c, tx, ty, tz, px, py, pz, h = 1, n = N) {
    const { X, D } = this, rp = this.who.rp, A = a * 3, E = b * 3, C = c * 3; if (h < 1) { tx = X[C] + (tx - X[C]) * h; ty = X[C + 1] + (ty - X[C + 1]) * h; tz = X[C + 2] + (tz - X[C + 2]) * h; }
    const l1 = Math.hypot(rp[E] - rp[A], rp[E + 1] - rp[A + 1], rp[E + 2] - rp[A + 2]), l2 = Math.hypot(rp[C] - rp[E], rp[C + 1] - rp[E + 1], rp[C + 2] - rp[E + 2]); let dx = tx - X[A], dy = ty - X[A + 1], dz = tz - X[A + 2], L = Math.hypot(dx, dy, dz) || 1e-4; dx /= L; dy /= L; dz /= L; L = clamp(L, Math.abs(l1 - l2) + .02, l1 + l2 - .004);
    const co = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), si = Math.sqrt(1 - co * co), d = px * dx + py * dy + pz * dz; px -= dx * d; py -= dy * d; pz -= dz * d; const m = Math.hypot(px, py, pz) || 1; px /= m; py /= m; pz /= m; const ux = dx * co + px * si, uy = dy * co + py * si, uz = dz * co + pz * si;
    this.aim(a, b, ux, uy, uz, n); const ex = X[A] + ux * l1, ey = X[A + 1] + uy * l1, ez = X[A + 2] + uz * l1, vx = X[A] + dx * L - ex, vy = X[A + 1] + dy * L - ey, vz = X[A + 2] + dz * L - ez, k = 1 / (Math.hypot(vx, vy, vz) || 1); this.aim(b, c, vx * k, vy * k, vz * k, n); return this;
  }
  aim(a, b, x, y, z, n = N) { const X = this.X, i = a * 3, j = b * 3; let ux = X[j] - X[i], uy = X[j + 1] - X[i + 1], uz = X[j + 2] - X[i + 2]; const l = 1 / (Math.hypot(ux, uy, uz) || 1); arc(T2, 0, ux * l, uy * l, uz * l, x, y, z); mul(V4, 0, T2, 0, this.D, a * 4); return this.turn(a, V4, n); } // points the bone a at a direction
  // writes the row that the graphics card reads: a turn and a move per bone
  write(out, o, n = N) { const { D, X } = this, rp = this.who.rp; for (let b = 0; b < n; b++) { const j = b * 4, k = b * 3, u = o + b * 8; rot(V1, 0, D, j, rp[k], rp[k + 1], rp[k + 2]); out[u] = D[j]; out[u + 1] = D[j + 1]; out[u + 2] = D[j + 2]; out[u + 3] = D[j + 3]; out[u + 4] = X[k] - V1[0]; out[u + 5] = X[k + 1] - V1[1]; out[u + 6] = X[k + 2] - V1[2]; } }
}
const V4 = new Float64Array(4);

// ---- a body that falls: fifteen points held together by sticks ----
const PT = [B.hip, B.neck, B.head, B.upL, B.foL, B.haL, B.upR, B.foR, B.haR, B.thL, B.caL, B.ftL, B.thR, B.caR, B.ftR], RAD = [.12, .10, .11, .07, .05, .04, .07, .05, .04, .10, .07, .06, .10, .07, .06], MASS = [1, 1, 1.6, 1.3, 2, 3, 1.3, 2, 3, 1.1, 1.5, 2, 1.1, 1.5, 2]; // MASS is how easily a point gives way
const STICK = [[0, 1], [1, 2], [1, 3], [1, 6], [3, 6], [3, 4], [4, 5], [6, 7], [7, 8], [0, 9], [0, 12], [9, 12], [9, 10], [10, 11], [12, 13], [13, 14], [3, 9], [6, 12], [3, 12], [6, 9], [0, 3], [0, 6], [1, 9], [1, 12]], KEEP = [[2, 0, .92], [2, 3, .86], [2, 6, .86], [3, 5, .38], [6, 8, .38], [9, 11, .42], [12, 14, .42], [10, 13, .5], [11, 14, .4], [10, 1, .62], [13, 1, .62], [5, 0, .5], [8, 0, .5], [4, 9, .5], [7, 12, .5]]; // KEEP: not closer than this part of how far apart they stand at rest
export class Doll {
  constructor(body, X, Y, Z, vx, vy, vz, dt = 1 / 60) {
    const rp = body.who.rp, n = PT.length; this.who = body.who; this.o = [X, Y, Z]; this.p = new Float64Array(n * 3); this.q = new Float64Array(n * 3); this.goal = new Float64Array(n * 3); this.stiff = 0; this.t = 0; this.acc = 0; this.still = 0; this.touch = 0; this.b0 = new Float32Array(body.D); this.gy = Y; this.nx = this.nz = 0;
    for (let i = 0; i < n; i++) for (let m = 0; m < 3; m++) { const v = [vx, vy, vz][m]; this.p[i * 3 + m] = this.goal[i * 3 + m] = body.X[PT[i] * 3 + m]; this.q[i * 3 + m] = this.p[i * 3 + m] - v / 60; }
    const d = (a, b) => Math.hypot(rp[PT[a] * 3] - rp[PT[b] * 3], rp[PT[a] * 3 + 1] - rp[PT[b] * 3 + 1], rp[PT[a] * 3 + 2] - rp[PT[b] * 3 + 2]); this.len = STICK.map(([a, b]) => d(a, b)); this.min = KEEP.map(([a, b, k]) => d(a, b) * k);
  }
  // a push at a point of the body, in metres per second. Falls off with distance
  hit(x, y, z, vx, vy, vz, r = .45) { const p = this.p, q = this.q; for (let i = 0; i < 15; i++) { const k = i * 3, d = Math.hypot(p[k] + this.o[0] - x, p[k + 1] + this.o[1] - y, p[k + 2] + this.o[2] - z), w = Math.max(.06, 1 - d / r) * Math.min(1.5, MASS[i]) / 60; q[k] -= vx * w; q[k + 1] -= vy * w; q[k + 2] -= vz * w; } this.still = 0; }
  all(vx, vy, vz, spin = 0) { const q = this.q, p = this.p; for (let i = 0; i < 15; i++) { const k = i * 3; q[k] -= (vx + (p[k + 1] - p[1]) * spin * vx * .3 - (p[k + 2] - p[2]) * spin) / 60; q[k + 1] -= vy / 60; q[k + 2] -= (vz + (p[k + 1] - p[1]) * spin * vz * .3 + (p[k] - p[0]) * spin) / 60; } this.still = 0; }
  // ground(x, z, y) gives the height of what is underneath. hold: a pose the muscles still try to keep (Body), stiff: how much
  step(dt, ground, hold = null, g = 11.5) {
    this.t += dt; if (this.still > .8) return false; this.acc = Math.min(.05, this.acc + dt); const { p, q, o } = this, h = 1 / 60;
    while (this.acc >= h) {
      this.acc -= h; const gx = p[0] + o[0], gz = p[2] + o[2], y0 = ground(gx, gz, p[1] + o[1] + .6), sx = (ground(gx + .5, gz, y0 + .8) - y0) * 2, sz = (ground(gx, gz + .5, y0 + .8) - y0) * 2, ax = clamp(sx, -1.2, 1.2), az = clamp(sz, -1.2, 1.2); let move = 0; this.touch *= .9;
      for (let i = 0; i < 45; i += 3) { const vx = (p[i] - q[i]) * .995, vy = (p[i + 1] - q[i + 1]) * .995, vz = (p[i + 2] - q[i + 2]) * .995; q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2]; p[i] += vx; p[i + 1] += vy - g * h * h; p[i + 2] += vz; move = Math.max(move, Math.abs(vx) + Math.abs(vy) + Math.abs(vz)); }
      if (hold && this.stiff > .01) { const X = hold.X, k = this.stiff * .16; for (let i = 0; i < 15; i++) for (let m = 0; m < 3; m++) p[i * 3 + m] += (X[PT[i] * 3 + m] + (m === 1 ? 0 : p[m] - X[m]) - p[i * 3 + m]) * k; }
      for (let n = 0; n < 7; n++) {
        for (let s = 0; s < STICK.length; s++) { const a = STICK[s][0], b = STICK[s][1], i = a * 3, j = b * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, f = (l - this.len[s]) / l, wa = MASS[a] / (MASS[a] + MASS[b]); p[i] += dx * f * wa; p[i + 1] += dy * f * wa; p[i + 2] += dz * f * wa; p[j] -= dx * f * (1 - wa); p[j + 1] -= dy * f * (1 - wa); p[j + 2] -= dz * f * (1 - wa); }
        for (let s = 0; s < KEEP.length; s++) { const i = KEEP[s][0] * 3, j = KEEP[s][1] * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5; if (l >= this.min[s]) continue; const f = (l - this.min[s]) / l * .4; p[i] += dx * f; p[i + 1] += dy * f; p[i + 2] += dz * f; p[j] -= dx * f; p[j + 1] -= dy * f; p[j + 2] -= dz * f; }
        this.knees(9, 10, 11, 1); this.knees(12, 13, 14, 1); this.knees(3, 4, 5, -1); this.knees(6, 7, 8, -1);
        for (let i = 0; i < 15; i++) { const k = i * 3, f = y0 - o[1] + (p[k] - p[0]) * ax + (p[k + 2] - p[2]) * az + RAD[i]; if (p[k + 1] < f) { p[k + 1] = f; const u = n ? .12 : .42; p[k] += (q[k] - p[k]) * u; p[k + 2] += (q[k + 2] - p[k + 2]) * u; if (!n && f - q[k + 1] < -.02) this.touch = Math.max(this.touch, (q[k + 1] - f) * 60); } }
      }
      this.still = move < .0035 ? this.still + h : 0;
    } return true;
  }
  knees(a, b, c, s) { // knees only bend forward and elbows only backward
    const p = this.p, A = a * 3, E = b * 3, C = c * 3, f = this.front(s > 0 ? 9 : 3, s > 0 ? 12 : 6, s > 0), mx = (p[A] + p[C]) / 2, my = (p[A + 1] + p[C + 1]) / 2, mz = (p[A + 2] + p[C + 2]) / 2, d = ((p[E] - mx) * f[0] + (p[E + 1] - my) * f[1] + (p[E + 2] - mz) * f[2]) * s; if (d > .004) return; const k = (.004 - d) * s * .35; p[E] += f[0] * k; p[E + 1] += f[1] * k; p[E + 2] += f[2] * k; p[A] -= f[0] * k * .3; p[A + 1] -= f[1] * k * .3; p[A + 2] -= f[2] * k * .3; p[C] -= f[0] * k * .4; p[C + 1] -= f[1] * k * .4; p[C + 2] -= f[2] * k * .4;
  }
  front(l, r, low) { // where the hips or the chest look: across, times up
    const p = this.p, L = l * 3, R = r * 3; let ax = p[R] - p[L], ay = p[R + 1] - p[L + 1], az = p[R + 2] - p[L + 2], ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2]; const x = uy * az - uz * ay, y = uz * ax - ux * az, z = ux * ay - uy * ax, k = 1 / (Math.hypot(x, y, z) || 1); FR[0] = x * k; FR[1] = y * k; FR[2] = z * k; return FR;
  }
  // turns the points back into bones
  pose(body) {
    const { p } = this, { D, X } = body, rp = this.who.rp, P = (i, m) => p[i * 3 + m], rest = (a, b) => { const i = a * 3, j = b * 3, x = rp[j] - rp[i], y = rp[j + 1] - rp[i + 1], z = rp[j + 2] - rp[i + 2], l = 1 / Math.hypot(x, y, z); return [x * l, y * l, z * l]; }, frame = (o, l, r, a, b) => { // turn that takes the drawn body to these hips or shoulders
      const ax = P(r, 0) - P(l, 0), ay = P(r, 1) - P(l, 1), az = P(r, 2) - P(l, 2), k = 1 / (Math.hypot(ax, ay, az) || 1); arc(T1, 0, 1, 0, 0, ax * k, ay * k, az * k); rot(V1, 0, T1, 0, 0, 1, 0); let ux = P(b, 0) - P(a, 0), uy = P(b, 1) - P(a, 1), uz = P(b, 2) - P(a, 2); const d = (ux * ax + uy * ay + uz * az) * k * k; ux -= ax * d; uy -= ay * d; uz -= az * d; const m = 1 / (Math.hypot(ux, uy, uz) || 1); ux *= m; uy *= m; uz *= m;
      const co = clamp(V1[0] * ux + V1[1] * uy + V1[2] * uz, -1, 1), cx = V1[1] * uz - V1[2] * uy, cy = V1[2] * ux - V1[0] * uz, cz = V1[0] * uy - V1[1] * ux, sg = Math.sign(cx * ax + cy * ay + cz * az) || 1; axis(T2, 0, ax * k, ay * k, az * k, Math.acos(co) * sg); mul(o, 0, T2, 0, T1, 0); };
    frame(F1, 9, 12, 0, 1); frame(F2, 3, 6, 0, 1); const put = (b, i) => { X[b * 3] = P(i, 0); X[b * 3 + 1] = P(i, 1); X[b * 3 + 2] = P(i, 2); }, set = (b, q) => { D[b * 4] = q[0]; D[b * 4 + 1] = q[1]; D[b * 4 + 2] = q[2]; D[b * 4 + 3] = q[3]; }, hang = (b, a) => { rot(X, b * 3, D, a * 4, rp[b * 3] - rp[a * 3], rp[b * 3 + 1] - rp[a * 3 + 1], rp[b * 3 + 2] - rp[a * 3 + 2]); X[b * 3] += X[a * 3]; X[b * 3 + 1] += X[a * 3 + 1]; X[b * 3 + 2] += X[a * 3 + 2]; };
    put(0, 0); set(0, F1); for (const [b, k] of [[1, .3], [2, .65], [3, 1]]) { nlerp(T1, 0, F1, 0, F2, 0, k); set(b, T1); hang(b, b - 1); } put(B.neck, 1); const limb = (a, i, b, j, par) => { const r = rest(a, b); rot(V2, 0, par, 0, r[0], r[1], r[2]); const x = P(j, 0) - P(i, 0), y = P(j, 1) - P(i, 1), z = P(j, 2) - P(i, 2), l = 1 / (Math.hypot(x, y, z) || 1); arc(T2, 0, V2[0], V2[1], V2[2], x * l, y * l, z * l); const q = [0, 0, 0, 0]; mul(q, 0, T2, 0, par, 0); set(a, q); put(a, i); return q; };
    const hd = limb(B.neck, 1, B.head, 2, F2); put(B.head, 2); set(B.head, hd); set(B.clL, F2); hang(B.clL, 3); set(B.clR, F2); hang(B.clR, 3);
    for (const [u, f, h, i] of [[B.upL, B.foL, B.haL, 3], [B.upR, B.foR, B.haR, 6]]) { const a = limb(u, i, f, i + 1, F2), b = limb(f, i + 1, h, i + 2, a); put(h, i + 2); set(h, b); }
    for (const [u, f, h, t, i] of [[B.thL, B.caL, B.ftL, B.toL, 9], [B.thR, B.caR, B.ftR, B.toR, 12]]) { const a = limb(u, i, f, i + 1, F1), b = limb(f, i + 1, h, i + 2, a); put(h, i + 2); set(h, b); set(t, b); hang(t, h); }
    // the first moments: leave the pose it was shot in without a jump
    if (this.t < .25) { const k = this.t / .25; for (let b = 0; b < N; b++) nlerp(D, b * 4, this.b0, b * 4, D, b * 4, k); } return body;
  }
}
const FR = [0, 0, 0], F1 = [0, 0, 0, 1], F2 = [0, 0, 0, 1];
