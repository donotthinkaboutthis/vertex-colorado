// How the Mustang moves: rear wheel drive, two axles and tyres that let go little by little. No Three.js in here,
// so it can be tried out on its own. Car frame: u forwards, v to the right, r turning right. Everything per kilogram.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ease = (k, dt) => 1 - Math.exp(-k * dt);
const A = 1.30, B = 1.44, L = A + B, H = .46, SPIN = 2.1, G = 9.8, LOCK = .66; // axles from the middle, height of the weight, how hard it is to turn, full lock
const GEARS = [0, 12.5, 21, 31, 44, 200];
// Grip against slip: rises to 1 at the best slip, then falls off gently to s
const hold = (q, s) => (q < 1 ? q * (1.5 - .5 * q * q) : s + (1 - s) / (1 + ((q - 1) * .8) ** 2));

export class Drive {
  constructor() { this.reset(); }
  reset(u = 0) { this.u = u; this.v = this.r = 0; this.w = u; this.steer = 0; this.wheel = 0; this.drift = 0; this.gear = 1; this.cut = this.wait = 0; this.rev = .15; this.ax = this.ay = 0; this.slip = 0; this.spin = 0; this.scrub = 0; this.beta = 0; this.lock = false; this.burn = false; this.pull = 0; }

  // k: gas, brake (0 to 1), hand, steer (-1 to 1), boost (0 to 1). e: grip, soft (loose ground 0 to 1), gx and gy pull of the slope,
  // sport: 1 for the Mustang with its firmer springs and stronger engine, 0 for any other car
  step(dt, k, e) {
    if (!(dt > 0)) return 0; const { u, v, r } = this, X = e.sport || 0, sp = Math.hypot(u, v), way = u < -.6 ? -1 : 1, back = k.brake > .05 && k.gas < .05 && u < .8; // the brake turns into reverse once the car stands
    const gas = back ? k.brake : k.gas, brake = back ? 0 : k.brake, burn = this.burn = k.gas > .3 && sp < 4.5 && (k.hand || k.brake > .3), hand = k.hand && !burn;
    // ---- weight moves to the back under power, to the front under braking
    const ff = clamp(G * B / L - this.ax * H / L, 2.2, 8.4), fr = G - ff, mf = (1.52 + .13 * X) * e.grip, mr = (1.56 + .16 * X) * e.grip;
    // ---- steering: full stick asks for the tightest turn the front tyres can hold at this speed
    const vr = v - B * r, vf = v + A * r, bR = u > 1 ? Math.atan2(vr, u) : 0, slide = Math.abs(bR), into = k.steer * bR < 0, D = this.drift; this.beta = sp > 2 ? Math.atan2(v, Math.abs(u)) : 0;
    const keen = mix(1, .62, step(26, 62, sp)), lim = Math.min(LOCK, Math.atan(L * (15 + 1.6 * X) * e.grip * keen / Math.max(9, u * u)) + .19 * keen);
    this.steer += (k.steer - this.steer) * ease(Math.abs(k.steer) < Math.abs(this.steer) || k.steer * this.steer < 0 ? 11 + 3 * X : mix(9 + 3 * X, 5.5 + 2 * X, step(10, 45, sp)), dt);
    const b0 = mix(.26, .15, step(14, 38, sp)), b1 = mix(.80, .50, step(14, 38, sp)), less = hand ? 1 : into ? mix(1 - step(b0, b1, slide), .9, D) : mix(1, .55, step(.1, .4, slide)); // the deeper the slide, the less the stick adds to it
    const help = u > 1 ? step(1, 5, u) * (hand ? .25 : 1) : 0, want = clamp(this.steer * lim * less + bR * help, -LOCK - .1, LOCK + .1); this.wheel += (want - this.wheel) * ease(22 + 6 * X, dt); const d = this.wheel;
    // ---- front tyres
    const cs = Math.cos(d), sn = Math.sin(d), lo = u * cs + vf * sn, la = vf * cs - u * sn, Nf = mf * ff; let fx, fy;
    if (burn) { const q = Math.max(.5, Math.hypot(lo, la)); fx = -lo / q * Nf; fy = -la / q * Nf; } else { const s = -la / Math.max(3, Math.abs(lo)) / .19, q = Math.abs(s); fx = -Math.sign(lo) * Math.min(Math.abs(lo) / dt, brake * (11.5 + 1.6 * X) * Math.min(1, e.grip * 1.1), Nf * .92); fy = q > 1e-6 ? s / q * Nf * hold(q, .88) * Math.sqrt(1 - .6 * (fx / Nf) ** 2) : 0; }
    const Fxf = fx * cs - fy * sn, Fyf = fx * sn + fy * cs;
    // ---- engine and gears
    if (this.cut > 0) this.cut -= dt; this.wait -= dt; const W = Math.abs(this.w), S = mix(W, Math.abs(u), .7); if (back || u < -1) this.gear = 1; else if (this.wait < 0) { if (this.gear < 5 && S > GEARS[this.gear]) { this.gear++; this.cut = .13 - .05 * X; this.wait = .5; } else if (this.gear > 1 && S < GEARS[this.gear - 1] * .74) { this.gear--; this.wait = .35; } }
    const low = GEARS[this.gear - 1] * .4, top = Math.min(GEARS[this.gear], 66); this.rev = clamp((W - low) / (top - low), 0, 1.12); const P = (262 + 46 * X) * (1 + D * .55 + k.boost * .3), pull = back ? -Math.min(7, 60 / Math.max(1, W)) * step(14, 11, W) : Math.min(12.6 + 1.8 * X, P / Math.max(1, W)) * step(106, 82, W) * (this.cut > 0 ? .1 : 1) * (1 + D * .1);
    let T = gas > .02 ? gas * pull : -Math.sign(this.w) * Math.min(1.1, W * .5);
    // ---- rear tyres: what goes into pulling is missing sideways, that is how the tail comes round
    const Nr = mr * fr, den = Math.max(3, Math.abs(u)), sy = -vr / den / mix(.165, .30, D), room = Nr * Math.sqrt(Math.max(.12, 1 - Math.min(1, sy * sy))) * 1.02, tc = (1 - D) * step(11, 21, sp) * (1 - e.soft * .6); if (T > room) T = mix(T, room, tc);
    let Fxr, Fyr; if (hand) this.w *= Math.exp(-30 * dt); else if (brake > .02 && !burn) { this.w += (u * (1 - .07 * brake) - this.w) * ease(40, dt); T = 0; }
    const sx = (this.w - u) / Math.max(den, W * .4) / .12, q = Math.hypot(sx, sy), F = Nr * hold(q, mix(.86, .78, D)), f = q > 1e-6 ? F / q : 0; Fxr = f * sx; Fyr = f * sy;
    if (!hand && !(brake > .02 && !burn)) { const K = f / (Math.max(den, W * .4) * .12), m = .075, dw = dt / m * (T - Fxr) / (1 + dt * K / m); this.w += dw; Fxr += K * dw; const cap = u * (1 + .42 * gas) + mix(9, 1.5, step(3, 9, sp)); if (this.w > cap && D > .2 && !back && !burn) { const e = (cap - this.w) * ease(30, dt) * D; this.w += e; Fxr = Math.max(-Nr, Fxr + K * e); } } else if (!hand) { Fxr = -Math.sign(u) * Math.min(Math.abs(u) / dt, brake * (6 + X) * Math.min(1, e.grip * 1.1), Nr * .8); Fyr *= Math.sqrt(1 - .5 * (Fxr / Nr) ** 2); }
    // ---- everything together
    const drag = (.12 + e.soft * .9) * Math.min(1, sp) + sp * sp * .00085 + sp * e.soft * .045, dr = sp > .01 ? drag / sp : 0, jet = k.boost * 9.5 * clamp(1.32 - u / 94, 0, 1); let ax = Fxf + Fxr + jet - u * dr + e.gx, ay = Fyf + Fyr - v * dr + e.gy;
    if (D > .05 && !hand && u > 4) { const p = this.steer * D * gas * 2.6 * e.grip * step(4, 9, sp) * step(1.3, .9, slide); ax -= v / sp * p; ay += u / sp * p; const h = 2.6 * D * gas * step(.2, .5, slide) * step(11, 18, sp); ax -= u / sp * h; ay -= v / sp * h; } // a drift bites into the bend a little harder than real tyres would, and does not run away
    this.ax += (Fxf + Fxr + jet - this.ax) * ease(9, dt); this.ay += (Fyf + Fyr - this.ay) * ease(9, dt);
    // In a drift the stick sets the angle of the slide and the car is held there. A long pull on the handbrake lets it spin round.
    this.pull = hand ? this.pull + dt : 0; let turn = (A * Fyf - B * Fyr) / SPIN; const hang = D * (hand ? step(.60, .30, this.pull) : 1) * step(1.45, 1.05, slide) * step(3, 7, u);
    if (hang > 0) { const go = (ay * u - ax * v) / Math.max(9, sp * sp), aim = -this.steer * mix(.66, .42, step(16, 40, sp)), pd = clamp(17 * (bR - aim) - 7.5 * (r - go), -9, 9); turn = mix(turn, pd, hang * .88); }
    let R = r + turn * dt; R *= Math.exp(-(hand ? .25 : .55) * (1 - hang) * dt); const t = (r + R) / 2 * dt, c = Math.cos(t), s = Math.sin(t), nu = u + ax * dt, nv = v + ay * dt; this.r = R; this.u = nu * c + nv * s; this.v = nv * c - nu * s;
    if (k.gas < .02 && k.brake < .02 && Math.abs(this.u) < .35 && Math.abs(this.v) < .35) { this.u = this.v = this.w = 0; this.r *= Math.exp(-20 * dt); }
    // ---- is this a drift? the handbrake or a sliding tail under power says yes
    const on = hand && sp > 5 || slide > .21 && k.gas > .15 && u > 4; this.drift = clamp(D + (on ? (hand ? 7 : 4) : slide < .09 || k.gas < .1 ? -2.6 : 0) * dt, 0, 1);
    this.lock = hand; this.slip = Math.abs(vr); this.spin = this.w - u; this.scrub = hand ? sp : Math.hypot(this.spin, vr) * (q > 1 ? 1 : q * q); return t; // how far the nose turned to the right
  }
  air(dt, steer) { this.steer += (steer - this.steer) * ease(6, dt); this.r += (steer * 1.1 - this.r) * ease(.7, dt); this.wheel += (this.steer * .4 - this.wheel) * ease(8, dt); this.w += ((this.w > 0 ? this.w : 0) - this.w) * ease(1, dt); this.slip = this.spin = this.scrub = 0; this.ax *= Math.exp(-6 * dt); this.ay *= Math.exp(-6 * dt); return this.r * dt; }
}
