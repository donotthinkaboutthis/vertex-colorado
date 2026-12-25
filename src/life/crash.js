// Boxes that bump into each other: the Mustang, the mech and every car on the road. No Three.js in here.
// A box: middle x z, unit vector fx fz towards the nose, half length hl, half width hw, speed vx vz, r turning right, mass m, inertia I.
// The right hand side of a box is (-fz, fx), and a point (dx, dz) away from the middle moves with the speed plus r * (-dz, dx).
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), H = {};

export function touch(a, b) { // null, or the way out: n from a to b, how deep d, and where x z
  const dx = b.x - a.x, dz = b.z - a.z, far = a.hl + a.hw + b.hl + b.hw; if (dx * dx + dz * dz > far * far) return null; let d = 1e9;
  for (let i = 0; i < 4; i++) { const c = i < 2 ? a : b, ux = i & 1 ? -c.fz : c.fx, uz = i & 1 ? c.fx : c.fz, q = dx * ux + dz * uz, over = reach(a, ux, uz) + reach(b, ux, uz) - Math.abs(q); if (over <= 0) return null; if (over < d) { d = over; const s = q < 0 ? -1 : 1; H.nx = ux * s; H.nz = uz * s; } }
  let x = 0, z = 0, n = 0; for (let i = 0; i < 8; i++) { const p = i < 4 ? a : b, q = i < 4 ? b : a, l = i & 1 ? p.hl : -p.hl, w = i & 2 ? p.hw : -p.hw, X = p.x + p.fx * l - p.fz * w, Z = p.z + p.fz * l + p.fx * w, ex = X - q.x, ez = Z - q.z; if (Math.abs(ex * q.fx + ez * q.fz) > q.hl + .02 || Math.abs(ez * q.fx - ex * q.fz) > q.hw + .02) continue; x += X; z += Z; n++; }
  if (!n) { const k = a.hl / (a.hl + b.hl); x = a.x + dx * k; z = a.z + dz * k; n = 1; } H.x = x / n; H.z = z / n; H.d = d; return H;
}
const reach = (b, ux, uz) => b.hl * Math.abs(b.fx * ux + b.fz * uz) + b.hw * Math.abs(b.fx * uz - b.fz * ux);

export function bounce(a, b, h, back = .18, rub = .3) { // both get their share of the knock. Returns how fast they met
  const ax = h.x - a.x, az = h.z - a.z, bx = h.x - b.x, bz = h.z - b.z, vx = a.vx - a.r * az - b.vx + b.r * bz, vz = a.vz + a.r * ax - b.vz - b.r * bx, vn = vx * h.nx + vz * h.nz; if (vn <= 0) return 0;
  const ease = (nx, nz) => { const p = ax * nz - az * nx, q = bx * nz - bz * nx; return 1 / a.m + 1 / b.m + p * p / a.I + q * q / b.I; }, j = (vn > 2 ? 1 + back : 1) * vn / ease(h.nx, h.nz), tx = -h.nz, tz = h.nx, t = clamp((vx * tx + vz * tz) / ease(tx, tz), -rub * j, rub * j), X = h.nx * j + tx * t, Z = h.nz * j + tz * t;
  a.vx -= X / a.m; a.vz -= Z / a.m; a.r -= (ax * Z - az * X) / a.I; b.vx += X / b.m; b.vz += Z / b.m; b.r += (bx * Z - bz * X) / b.I; return vn;
}

export function slide(b, dt) { // nobody at the wheel: it rolls a little along its length and scrubs to a stop sideways
  for (const s of [.6, -.6]) { const px = b.fx * b.hl * s, pz = b.fz * b.hl * s, vx = b.vx - b.r * pz, vz = b.vz + b.r * px, u = vx * b.fx + vz * b.fz, v = vz * b.fx - vx * b.fz, l = Math.hypot(u, v); if (l < 1e-3) continue; const fu = -u / l * Math.min(3.4 * dt, l) * .5, fv = -v / l * Math.min(8.2 * dt, l) * .5, X = b.fx * fu - b.fz * fv, Z = b.fz * fu + b.fx * fv; b.vx += X; b.vz += Z; b.r += (px * Z - pz * X) * b.m / b.I; }
  b.x += b.vx * dt; b.z += b.vz * dt; return Math.hypot(b.vx, b.vz) + Math.abs(b.r) * b.hl * .5; // how lively it still is
}
