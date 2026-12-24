// Reads the packed map tiles made by tools/4_pack.py. Shared by the workers and the main thread.
export const TILE = 2048, N = 128, V = N + 1, STEP = TILE / N, TX = 80, TZ = 35;
export const WORLD_W = TX * TILE, WORLD_D = TZ * TILE;
// Road kinds
export const K = { motorway: 0, link: 1, trunk: 2, primary: 3, secondary: 4, tertiary: 5, residential: 6, service: 7, track: 8, path: 9, rail: 10, stream: 11, runway: 12, taxiway: 13, river: 14, walk: 15, deck: 16, tunnel: 17, rail_guard: 18 };
const WIDTH = [14.5, 7.5, 13, 12, 11, 9.5, 8.5, 5, 4, 1.7, 3.4, 3, 45, 18, 11];
export const BRIDGE = 1, TUNNEL = 2, ONEWAY = 4;
export function roadWidth(kind, flags) { return (kind === 2 || kind === 3) && flags & ONEWAY ? 10.5 : WIDTH[kind]; }
// Land cover classes
export const C = { grass: 0, conifer: 1, shrub: 2, farm: 3, urban: 4, rock: 5, snow: 6, water: 7, wet: 8, tundra: 9, ski: 10, park: 11, road: 12, dirt: 13, broadleaf: 14, plaza: 15 };

export async function fetchGz(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const buf = await r.arrayBuffer();
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return buf; // the host already unpacked it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function sections(buf) {
  const dv = new DataView(buf), n = dv.getUint32(0, true), out = [];
  let o = 4 + n * 4;
  for (let i = 0; i < n; i++) { const l = dv.getUint32(4 + i * 4, true); out.push(buf.slice(o, o + l)); o += l; }
  return out;
}

function grid(ab) {
  const b = new Uint8Array(ab), n = V * V, q = new Int32Array(n), h = new Float32Array(n);
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = j * V + i, z = b[k] | (b[n + k] << 8), d = (z >>> 1) ^ -(z & 1);
    let p = 32000;
    if (j && i) p = q[k - 1] + q[k - V] - q[k - V - 1]; else if (i) p = q[k - 1]; else if (j) p = q[k - V];
    q[k] = p + d; h[k] = 1400 + q[k] / 16;
  }
  return h;
}

export function decodeNode(buf) { const s = sections(buf); return { h: grid(s[0]), c: new Uint8Array(s[1]) }; }

export function decodeTile(buf) {
  const s = sections(buf), t = { h: grid(s[0]), c: new Uint8Array(s[1]), names: JSON.parse(new TextDecoder().decode(s[2])) };
  const kind = new Uint8Array(s[3]), flags = new Uint8Array(s[4]), name = new Uint16Array(s[5]), count = new Uint16Array(s[6]);
  const dx = new Int16Array(s[7]), dz = new Int16Array(s[8]), y0 = new Uint16Array(s[9]), dy = new Int16Array(s[10]);
  t.roads = [];
  let p = 0, q = 0;
  for (let i = 0; i < kind.length; i++) {
    const n = count[i], pts = new Float32Array(n * 3);
    let x = 0, z = 0, y = y0[i];
    for (let k = 0; k < n; k++) {
      x += dx[p]; z += dz[p]; p++; if (k) y += dy[q++];
      pts[k * 3] = x / 16; pts[k * 3 + 1] = 1400 + y / 16; pts[k * 3 + 2] = z / 16;
    }
    t.roads.push({ kind: kind[i], flags: flags[i], name: name[i], pts });
  }
  const bt = new Uint8Array(s[11]), bh = new Uint16Array(s[12]), bn = new Uint8Array(s[13]), bx = new Int16Array(s[14]), bz = new Int16Array(s[15]);
  t.buildings = []; p = 0;
  for (let i = 0; i < bt.length; i++) {
    const n = bn[i], pts = new Float32Array(n * 2); let x = 0, z = 0;
    for (let k = 0; k < n; k++) { x += bx[p]; z += bz[p]; p++; pts[k * 2] = x / 10; pts[k * 2 + 1] = z / 10; }
    t.buildings.push({ type: bt[i] & 15, box: !!(bt[i] & 16), h: bh[i] / 10, pts });
  }
  const wr = new Uint8Array(s[16]), wn = new Uint16Array(s[17]), wxy = new Uint16Array(s[18]), wy = new Uint16Array(s[19]);
  t.water = []; p = 0; let r = 0;
  for (let i = 0; i < wr.length; i++) {
    const xy = [], ys = [], holes = [];
    for (let k = 0; k < wr[i]; k++) {
      if (k) holes.push(ys.length);
      for (let m = 0; m < wn[r]; m++, p++) { xy.push(wxy[p * 2] / 8, wxy[p * 2 + 1] / 8); ys.push(1400 + wy[p] / 16); }
      r++;
    }
    t.water.push({ xy, ys, holes });
  }
  const pt = (a) => { const u = new Uint16Array(a), n = u.length / 2, o = new Float32Array(n * 2); for (let i = 0; i < n; i++) { o[i * 2] = u[i] / 16; o[i * 2 + 1] = u[n + i] / 16; } return o; };
  t.trees = pt(s[20]); t.signals = pt(s[21]);
  return t;
}

// Small deterministic noise helpers
export function hash2(x, z) { let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z); let a = x - i, b = z - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  return (hash2(i, j) * (1 - a) + hash2(i + 1, j) * a) * (1 - b) + (hash2(i, j + 1) * (1 - a) + hash2(i + 1, j + 1) * a) * b;
}
