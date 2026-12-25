"""Pack everything into gzip tiles: t/<level>/<x>_<z>.bin.gz plus world.json."""
from common import *
import pyarrow.parquet as pq, shapely, pickle, gzip, json, struct, shutil, sys
from multiprocessing import Pool
from PIL import Image; import io
from collections import defaultdict
H = np.load(WORK + 'H2.npy'); C = np.load(WORK + 'C.npy'); ROCK = None
if os.path.exists(WORK + 'rocks.npz'): # the red rocks are models of their own: level ground below them, no trees or phantom houses on them
    _r = np.load(WORK + 'rocks.npz'); H.ravel()[_r['idx']] = _r['val']; C.ravel()[_r['idx']] = 5; ROCK = shapely.from_wkb(bytes(_r['area'].item())); shapely.prepare(ROCK)
Q16 = lambda h: np.clip(np.rint((h - 1400) * 16), 0, 65535).astype(np.int64)

def grid(h):
    q = Q16(h); p = np.zeros_like(q)
    p[0, 0] = 32000; p[0, 1:] = q[0, :-1]; p[1:, 0] = q[:-1, 0]
    p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    d = q - p; z = ((d << 1) ^ (d >> 63)).astype(np.uint32) & 0x1ffff
    assert z.max() < 65536
    return (z & 255).astype(np.uint8).tobytes() + (np.minimum(z >> 8, 255)).astype(np.uint8).tobytes()

def write(path, secs):
    raw = struct.pack('<I', len(secs)) + b''.join(struct.pack('<I', len(s)) for s in secs) + b''.join(secs)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    b = gzip.compress(raw, 9, mtime=0); open(path, 'wb').write(b); return len(b)

ROADS = pickle.load(open(WORK + 'roads.pkl', 'rb')); WATER = pickle.load(open(WORK + 'water.pkl', 'rb'))
BLD = TREES = SIG = None; TALL = pickle.load(open(WORK + 'trees.pkl', 'rb')) if os.path.exists(WORK + 'trees.pkl') else {}
BT = dict(house=0, detached=0, garage=2, shed=2, residential=0, apartments=3, commercial=4, roof=5, retail=4, industrial=6, terrace=0,
          semidetached_house=0, garages=2, shelter=5, static_caravan=2, carport=5, office=7, school=8, barn=2, warehouse=6, hotel=7,
          church=8, public=8, civic=8, hospital=8, university=8, hangar=6, parking=9, transportation=8, supermarket=4)

def buildings():
    """per tile: one record for every part of every building, in the order of bld.load"""
    import bld
    t, g = bld.load(('class', 'height', 'num_floors', 'names', 'facade_color')); a = t.area.values; ob = shapely.oriented_envelope(g); rect = a / np.maximum(shapely.area(ob), 1); box = ((a < 420) & (rect > .55)) | (rect > .93)
    simple = shapely.get_exterior_ring(shapely.orient_polygons(np.where(box, ob, shapely.simplify(g, 1.2))))
    ty = t['class'].map(BT); ty = ty.where(ty.notna(), np.where(a < 60, 2, np.where(a < 420, 0, np.where(a < 1500, 4, 6)))).astype(int).values
    h = t.height.values.astype(float); fl = t.num_floors.values.astype(float); h = np.where(np.isnan(h), fl * 3.3, h); told = h.copy()
    d = np.select([ty == 0, ty == 2, ty == 3, ty == 7], [5.5, 3.2, 11, 14], 6.5) + (np.arange(len(t)) * 7919 % 13) / 13 * 1.5
    h = np.clip(np.where(np.isnan(h) | (h < 2.2), d, h), 2.5, 250); name = t.names.map(lambda v: v['primary'] if v is not None else '').values
    sat = np.load(WORK + 'sat.npy', mmap_mode='r') if os.path.exists(WORK + 'sat.npy') else None
    return dict(t=t, ob=ob, box=box, ring=simple, ty=ty, h=h, told=told, name=name, paint=t.facade_color.values, sat=sat, rows=t.groupby('tile').indices, near=shapely.STRtree(simple), ghost=set(np.where(shapely.contains_xy(ROCK, t.cx.values, t.cz.values) & (name == '') & t['class'].isna().values)[0].tolist()) if ROCK is not None else set())

PITCH = [(1, 0, 38), (2, 38, 62), (3, 62, 84), (4, 84, 106), (5, 106, 130), (6, 130, 160), (7, 160, 256)]  # roof tones by how bright the laser saw them, as a rank in the tile
DECKS = np.array([[232, 230, 224], [200, 198, 192], [196, 182, 158], [160, 158, 156], [112, 110, 112], [168, 120, 98], [112, 140, 120], [120, 146, 170]], float)
def tone(D, r, k, rank, flat, area):
    """index into the roof colours of the game: 1 to 7 for shingles, 9 to 16 for flat roofs"""
    if not flat: return next(c for c, a, b in PITCH if a <= rank < b)
    if area < 700 or D['sat'] is None: return (13, 12, 12, 11, 10, 10, 9)[min(6, int(rank // 37))]
    x, z = D['t'].cx.values[r] / 8, D['t'].cz.values[r] / 8; R = max(1, int(area ** .5 / 8 * .3)); S = D['sat'][max(0, int(z) - R):int(z) + R + 1, max(0, int(x) - R):int(x) + R + 1].reshape(-1, 3).astype(float); q = np.median(S, 0); v = np.clip((q / 255) ** .62 * 255 * 1.06, 0, 255); m = v.mean(); w = m + (v - m) * 1.5
    return 9 + int(np.argmin(((DECKS - w) ** 2).sum(1)))

def parts(D, k):
    """[type byte, eave, outline, shape, base angle, a, b, rise, q, touch, underside, colour, mesh]"""
    rows = D['rows'].get(k[0] * 100 + k[1], []); o = np.array(k) * TILE; f = os.path.expanduser(f'~/gis/roof/{k[0] * 100 + k[1]}.pkl'); R = {}; B = []; sky = []; looks = []; nb = 0
    if os.path.exists(f): r, _, out = pickle.load(open(f, 'rb')); assert (r == rows).all(); R = dict(zip(r.tolist(), out)); tn = np.array([q[1] for q in out]); order = np.argsort(np.argsort(tn + np.arange(len(tn)) * 1e-6)) * 255 // max(1, len(tn)); rank = dict(zip(r.tolist(), order.tolist()))
    bowls = [(r, shapely.polygons(p[1] + o)) for r, (q, *_) in R.items() if q is not None for p in q[1] if p[0] not in 'BP' and len(p) > 6 and np.any(p[6])]; X, Z = D['t'].cx.values, D['t'].cz.values
    for r in rows:
        if r in D['ghost'] or any(r != w and shapely.contains_xy(g, X[r], Z[r]) for w, g in bowls): continue  # phantom houses on a rock, sheds in the seats of a stadium
        ty = int(D['ty'][r]); q = R.get(r, (None, 0))[0]; A = float(D['t'].area.values[r]); told = D['told'][r]
        if q is not None and D['name'][r] == 'Jeppesen Terminal': q = (q[0], [p for p in q[1] if p[0] != 'P' or p[3] < 17 and p[2] < 19], *q[2:])  # the game has its own tents
        if q is not None and D['name'][r] == 'Daniels And Fisher Tower': q = (q[0], [p for p in q[1] if p[0] != 'P' or p[3] < 60], *q[2:])  # so has the top of the clock tower
        if D['name'][r] == 'Casa Bonita': told = 0  # the map gives the height of its bell tower
        if q is not None:
            P = q[1]; top = max(p[7] + p[8] if p[0] == 'B' else p[2] if p[0] == 'P' else float(p[2].max()) for p in P)
            if told > 26 and told > top * 1.5: # finished after the survey flight: trust the map for the tallest part
                if len(P) > 1 and P[-1][0] == 'P': P = [*P[:-1], (P[-1][0], P[-1][1], told, P[-1][3])]; top = told
                elif A < 2600: q = None
        if q is None:
            c = shapely.get_coordinates(D['ring'][r])[:-1]
            if not 3 <= len(c) <= 200: continue
            B.append([ty | (16 if D['box'][r] else 0) | 128, D['h'][r], c, 0, 0, 0, 0, 0, 0, 0, 0, 0, None]); top = D['h'][r]
        else:
            if ty == 4 and top > 24: ty = 8 if top < 60 else 7  # shop fronts do not go up twenty floors
            n = 0
            for p in P:
                fl = ty | (32 if n else 0)
                if p[0] == 'B':
                    _, kd, cx, cz, th, a, b, e, rs, h, tb = p; col = tone(D, r, k, rank[r], kd == 0, A); g = n * .1; a -= g; b -= g; e -= n * .08 * (kd > 0); turn = int(np.floor(th / (np.pi / 2) + 1e-9)); base = int(round((th - turn * np.pi / 2) / (np.pi / 2) * 256))
                    if base == 256: base = 0; turn += 1
                    B.append([fl | 16, max(1.8, e), np.array([[cx + o[0], cz + o[1]]]), kd | (turn % 4) << 3, base, max(.8, a), max(.8, b), rs, h, tb, 0, col, None])
                elif p[0] == 'P':
                    if not 3 <= len(p[1]) <= 200: continue
                    B.append([fl, p[2], p[1] + o, 0, 0, 0, 0, 0, 0, 0, p[3], tone(D, r, k, rank[r], True, A), None])
                else: B.append([fl | 64, float(np.median(p[2])), p[1] + o, 0, 0, 0, 0, 0, 0, 0, 0, tone(D, r, k, rank[r], True, A), (p[2], p[3] + o, p[4], np.asarray(p[5]) + (np.outer(p[6], [1024, 0, 0]) if len(p) > 6 else 0))])
                n += 1
            if not n: continue
        q = look(D['name'][r], D['paint'][r], ty, top); nb += 1
        if q: looks.append(struct.pack('<H4B', nb - 1, *q))
        if top >= 32: sky.append([*np.round(shapely.get_coordinates(D['ob'][r])[:4].ravel(), 1).tolist(), round(float(top), 1), D['name'][r]])
    return B, sky, b''.join(looks)

# Well known buildings: wall style of the game (0 plain, 3 glass, 6 brick, 7 flats, 8 office, 9 stone with arched windows) and wall colour
LOOK = {'Republic Plaza Building': (8, 226, 222, 214), '1801 California Street Building': (3, 88, 100, 118), 'Wells Fargo Center': (8, 172, 122, 106), '1144 Fifteenth': (3, 104, 136, 160), 'Four Seasons Hotel Denver & Private Residences': (8, 214, 200, 176),
        'Spire': (3, 150, 178, 198), '1670 Broadway': (3, 112, 150, 176), 'Granite Tower': (8, 150, 142, 146), 'Denver Place Building': (8, 196, 170, 146), 'Brooks Tower': (7, 214, 196, 168), 'Lincoln Center': (8, 120, 96, 84), 'Hyatt Regency Denver at Colorado Convention Center': (8, 222, 208, 184),
        'Union Station': (9, 236, 224, 202), 'State Capitol Building': (9, 224, 220, 212), 'Denver City and County Building': (9, 222, 214, 198), 'Daniels And Fisher Tower': (9, 226, 196, 148), 'Denver Mint': (9, 220, 206, 182), 'Byron White Federal Courthouse': (9, 228, 218, 198),
        'The Brown Palace Hotel and Spa, Autograph Collection': (9, 164, 92, 72), 'Cathedral Basilica of the Immaculate Conception': (9, 226, 214, 190), 'Coors Field': (6, 166, 84, 62), 'Empower Field at Mile High': (3, 166, 178, 190), 'Ball Arena': (8, 206, 194, 172), "Dick's Sporting Goods Park": (6, 176, 108, 86),
        'Colorado Convention Center': (3, 142, 166, 184), 'Denver Art Museum Frederick C. Hamilton Building': (0, 176, 180, 188), 'Denver Art Museum': (8, 178, 182, 186), 'Tivoli Student Union': (6, 176, 92, 70), 'Casa Bonita': (9, 236, 158, 164), 'Denver Museum of Nature and Science': (8, 206, 176, 142),
        'The Westin Denver International Airport': (3, 150, 178, 200), 'Jeppesen Terminal': (3, 226, 230, 232), 'Coors Brewing Company': (8, 186, 178, 164), 'Coors Brewing Materials': (8, 186, 178, 164), 'Downtown Aquarium': (0, 124, 164, 186), 'Convergence Station - Meow Wolf': (0, 236, 232, 226), 'IKEA': (0, 34, 92, 168)}

def look(name, paint, ty, top):
    """[style or 255, r, g, b] when somebody has written down what the walls look like"""
    if name in LOOK: return LOOK[name]
    if not isinstance(paint, str) or len(paint) != 7: return None
    c = np.array([int(paint[i:i + 2], 16) for i in (1, 3, 5)], float); m = c.mean(); c = np.clip(m + (c - m) * .85, 0, 255); c = np.maximum(c * min(1, 236 / max(c.max(), 1)), 46); r, g, b = c; cool = b > r + 5; st = 255
    if ty not in (0, 2, 9):
        if cool and top > 16: st = 3
        elif r > b * 1.6 and m < 135: st = 6 if top < 34 else 8
        elif top > 42 and ty != 3: st = 8
    return (st, *np.rint(c).astype(int).tolist())

SPOTS = [(39.83413, -104.67626, 16), (39.7436, -104.99529, 10), (39.74304, -104.99926, 14), (39.74171, -105.07071, 9)]  # statues that the laser took for trees
ROOM = [14.5, 7.5, 13, 12, 11, 9.5, 8.5]  # road widths of the game
def shape_of(b):
    if not b[0] & 16 or b[0] & 128: return shapely.make_valid(shapely.polygons(b[2]))
    th = (b[4] / 256 + (b[3] >> 3 & 3)) * np.pi / 2; u = np.array([np.cos(th), np.sin(th)]); v = np.array([-u[1], u[0]]); return shapely.polygons([b[2][0] + u * p * b[5] + v * q * b[6] for p, q in ((-1, -1), (-1, 1), (1, 1), (1, -1))])
def portals(B, roads):
    """where a street passes through a building the walls stop beside it and only the floors above carry on"""
    L = [r for r in roads if r[0] <= 6 and not r[1] & 2 and len(r[3]) > 1]; hit = 0
    if not L or not B: return B, hit
    G = np.array([shapely.LineString(r[3][:, :2]) for r in L]); tree = shapely.STRtree(G); out = []; i = 0
    while i < len(B):
        j = i + 1
        while j < len(B) and B[j][0] & 32: j += 1
        g = B[i:j]; i = j; out += g; ground = [shape_of(b) for b in g if not b[10]]; U = shapely.unary_union(ground); q = tree.query(U, 'intersects')
        if not len(q) or any(b[0] & 64 for b in g): continue
        way = shapely.line_merge(shapely.unary_union(shapely.intersection(G[q], U))); K = []; edge = shapely.boundary(U); wide = max(ROOM[L[k][0]] for k in q)
        for w in shapely.get_parts(way):
            if w.geom_type != 'LineString' or w.length < 9: continue
            e = shapely.get_coordinates(w)[[0, -1]]
            if shapely.distance(edge, shapely.points(e)).max() > .7 or shapely.distance(edge, shapely.line_interpolate_point(w, np.linspace(.2, .8, 7), normalized=True)).max() < 2.5: continue
            K.append(shapely.buffer(w, wide / 2 + 1.1, cap_style='square', join_style='mitre'))
        if not K: continue
        K = shapely.unary_union(K); new = []; over = []
        for b in g:
            if b[10] > 5: over.append(b); continue
            P = shape_of(b)
            if shapely.area(shapely.intersection(P, K)) < 4: new.append(b); continue
            h = b[1] + b[7] * .5; keep = lambda S: [shapely.get_coordinates(p.exterior)[:-1] for p in shapely.get_parts(shapely.simplify(S, .2)) if p.geom_type == 'Polygon' and p.area > 9 and not shapely.is_empty(shapely.buffer(p, -.7))]; ty = b[0] & 15
            new += [[ty, h, c, 0, 0, 0, 0, 0, 0, 0, 0, b[11] or 12, None] for c in keep(shapely.difference(P, K)) if len(c) <= 200]
            if h > 8.4: over += [[ty, h, c, 0, 0, 0, 0, 0, 0, 0, 5.6, b[11] or 12, None] for c in keep(shapely.intersection(P, K)) if len(c) <= 200]
        if not new: continue
        new.sort(key=lambda b: -shapely.area(shape_of(b)) * (1 if b[0] & 16 else 1.01)); new += over; del out[-len(g):]; hit += 1
        for n, b in enumerate(new): out.append([b[0] & ~32 | (32 if n else 0), *b[1:]])
    return out, hit

def grove(k, B):
    """the surveyed trees of a tile that do not stand in a house, and none wider than the room beside the wall"""
    key = k[0] * 100 + k[1]
    if key not in TALL: return b''
    x, z, h = TALL[key]; X, Z = x / 16. + k[0] * TILE, z / 16. + k[1] * TILE; P = shapely.points(X, Z) if len(x) else np.zeros(0, object); keep = np.ones(len(x), bool); G = [shape_of(b) for b in B if not b[10]]; h = h.copy()
    q = BLD['near'].query(shapely.box(k[0] * TILE - 8, k[1] * TILE - 8, (k[0] + 1) * TILE + 8, (k[1] + 1) * TILE + 8)); G += [shapely.make_valid(shapely.polygons(BLD['ring'][i])) for i in q[BLD['t'].tile.values[q] != key]]  # houses that reach over from next door
    if G and len(x):
        t = shapely.STRtree(G); i, d = t.query_nearest(P, max_distance=7, return_distance=True, all_matches=False); room = np.full(len(x), 99.); room[i[0]] = d; keep = room > 1.1; tall = h / 5.; h = np.where(tall * .17 > room, np.maximum(room / .17, np.minimum(tall, 4.)) * 5, h).astype(np.uint8)
    for la, lo, r in SPOTS: a, b = to_xz(lo, la); keep &= np.hypot(X - a, Z - b) > r
    if ROCK is not None and len(x): keep &= ~shapely.contains_xy(ROCK, X, Z)
    return x[keep].tobytes() + z[keep].tobytes() + h[keep].tobytes()

def points(f, cls, filt=None):
    t = pq.read_table(RAW + f + '.parquet').to_pandas(); t = t[t['class'].isin(cls)]
    c = shapely.get_coordinates(shapely.centroid(shapely.from_wkb(t.geometry.values)))
    return t, np.column_stack(to_xz(c[:, 0], c[:, 1]))
def bucket(P):
    d = defaultdict(list)
    for x, z in P: d[int(x // TILE), int(z // TILE)].append((x, z))
    return dict(d)

def pictures(key):
    """the painted ground and the distance to the edge of paved ground, as WebP"""
    f = os.path.expanduser(f'~/gis/ground/{key}.npz')
    if not os.path.exists(f): return b'', b''
    d = np.load(f); w = lambda a, q: (lambda b: (Image.fromarray(a).save(b, 'WEBP', quality=q, method=6), b.getvalue())[1])(io.BytesIO()); return w(d['rgb'], 88), w(d['pave'], 62) if 'pave' in d else b''

def tile(k):
    tx, tz = k; ox, oz = tx * TILE, tz * TILE
    sl = np.s_[tz*N:(tz+1)*N+1, tx*N:(tx+1)*N+1]
    R = ROADS.get(k, []); R.sort(key=lambda r: (r[0], r[2]))
    names = []; ni = {}
    for r in R:
        if r[2] not in ni: ni[r[2]] = len(names); names.append(r[2])
    def xy(P, s=16):
        q = np.rint((P - [ox, oz]) * s).astype(int); q = np.clip(q, -32768, 32767)
        return np.vstack([q[:1], np.diff(q, axis=0)])
    rk = bytes(r[0] for r in R); rf = bytes(r[1] for r in R)
    rn = np.array([ni[r[2]] for r in R], '<u2').tobytes(); rc = np.array([len(r[3]) for r in R], '<u2').tobytes()
    D = [xy(r[3][:, :2]) for r in R]; Y = [np.diff(np.r_[0, Q16(r[3][:, 2])]) for r in R]
    f = lambda l: np.clip(np.concatenate(l), -32768, 32767).astype('<i2').tobytes() if l else b''
    Y0 = np.array([Q16(r[3][0, 2]) for r in R], '<u2').tobytes()
    Yd = f([np.diff(Q16(r[3][:, 2])) for r in R])
    B, sky, looks = parts(BLD, k); B, through = portals(B, R); u8 = lambda i, s=1.: np.clip(np.rint([b[i] * s for b in B]), 0, 255).astype(np.uint8).tobytes(); u16 = lambda i, s: np.clip(np.rint([b[i] * s for b in B]), 0, 65535).astype('<u2').tobytes()
    bt = u8(0); bh = u16(1, 10); bn = bytes(0 if b[0] & 16 and not b[0] & 128 else len(b[2]) for b in B)
    ms = [b[12] for b in B if b[12]]; ms = b''.join(np.clip(np.rint(np.r_[len(m[1]), len(m[3]), np.asarray(m[0]) * 10, ((np.asarray(m[1]).reshape(-1, 2) - [ox, oz]) * 10).ravel(), np.asarray(m[2]) * 10, np.asarray(m[3]).ravel()]), -32768, 32767).astype('<i2').tobytes() for m in ms)
    BD = [xy(b[2], 10) for b in B]
    W = WATER.get(k, []); wr = bytes(len(r) for r in W)
    rings = [q for r in W for q in r]
    wn = np.array([len(q) for q in rings], '<u2').tobytes()
    wxy = np.clip(np.rint((np.concatenate(rings)[:, :2] - [ox, oz]) * 8), 0, 65535).astype('<u2').tobytes() if rings else b''
    wy = Q16(np.concatenate(rings)[:, 2]).astype('<u2').tobytes() if rings else b''
    pt = lambda d: np.clip(np.rint((np.array(sorted(d[k])) - [ox, oz]) * 16), 0, 32767).astype('<u2').T.tobytes() if k in d else b''
    secs = [grid(H[sl]), C[sl].tobytes(), json.dumps(names, ensure_ascii=False).encode(), rk, rf, rn, rc,
            f([d[:, 0] for d in D]), f([d[:, 1] for d in D]), Y0, Yd,
            bt, bh, bn, f([d[:, 0] for d in BD]), f([d[:, 1] for d in BD]),
            wr, wn, wxy, wy, pt(TREES) if k[0] * 100 + k[1] not in TALL else b'', pt(SIG), u8(3), u8(4), u16(5, 20), u16(6, 20), u8(7, 10), u8(8, 40), u8(9), u16(10, 10), u8(11), ms, grove(k, B), *pictures(k[0] * 100 + k[1]), looks]
    return write(f'{OUT}/t/0/{tx}_{tz}.bin.gz', secs), len(B), sky, through, len(looks) // 6

if __name__ == '__main__':
    if len(sys.argv) < 2: shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
    BLD = buildings(); print('buildings', len(BLD['t']))
    TREES = bucket(points('land', ['tree'])[1]); st, sp = points('infra', ['traffic_signals']); SIG = bucket(sp)
    keys = [(x, z) for x in range(TX) for z in range(TZ)]
    only = [tuple(map(int, a.split('_'))) for a in sys.argv[1:]]  # a few tiles for a test
    with Pool(4) as p: r = p.map(tile, only or keys, 4)
    s = [q[0] for q in r]; sky = [v for q in r for v in q[2]]; print('L0 MB', sum(s)/1e6, 'max KB', max(s)/1e3, 'parts', sum(q[1] for q in r), 'skyline', len(sky), 'streets through buildings', sum(q[3] for q in r), 'known walls', sum(q[4] for q in r))
    if only: sys.exit()
    # coarser levels
    from scipy.ndimage import gaussian_filter
    PW = 2 ** 7; h = H; tot = 0; levels = {}
    rd = []
    for k, L in ROADS.items():
        for r in L:
            if r[0] in (0, 2) or r[0] == 3: rd.append((r[0], shapely.linestrings(r[3][:, :2])))
    from rasterio.features import rasterize; from rasterio.transform import Affine
    for lv in range(1, 6):
        st = 2 ** lv; size = TILE * st; nx, nz = -(-TX // st), -(-TZ // st)
        hb = gaussian_filter(H, st * .35)[::st, ::st]; c = C[::st, ::st].copy()
        S = STEP * st
        g = [q for k, q in rd if k == 0 or lv <= 2 and k == 2 or lv == 1]
        if lv <= 3:
            m = rasterize(g, c.shape, transform=Affine(S, 0, -S/2, 0, S, -S/2), dtype=np.uint8, default_value=1) > 0
            c[m] = 12
        hp = np.pad(hb, ((0, nz*N+1-hb.shape[0]), (0, nx*N+1-hb.shape[1])), 'edge'); cp = np.pad(c, ((0, nz*N+1-c.shape[0]), (0, nx*N+1-c.shape[1])), 'edge')
        for x in range(nx):
            for z in range(nz):
                sl = np.s_[z*N:(z+1)*N+1, x*N:(x+1)*N+1]
                tot += write(f'{OUT}/t/{lv}/{x}_{z}.bin.gz', [grid(hp[sl]), cp[sl].tobytes()])
        levels[lv] = [nx, nz]
    print('upper MB', tot/1e6)
    if os.path.exists(WORK + 'rocks.pkl'): # one height map per rock: first column, first row, columns, rows, then metres above 1400 times 16, 0 where there is no rock
        L = pickle.load(open(WORK + 'rocks.pkl', 'rb')); print('rocks KB', write(OUT + '/rocks.bin.gz', [np.array([[a, b, m.shape[1], m.shape[0]] for a, b, m in L], '<i4').tobytes(), b''.join(m.astype('<u2').tobytes() for _, _, m in L)]) / 1e3)
    # global features
    inf = pq.read_table(RAW + 'infra.parquet').to_pandas(); W = {}
    xz = lambda g: np.column_stack(to_xz(*shapely.get_coordinates(g).T))
    hat = lambda P: H[np.clip(np.rint(P[:, 1]/STEP).astype(int), 0, GZ-1), np.clip(np.rint(P[:, 0]/STEP).astype(int), 0, GX-1)]
    pyl = xz(shapely.from_wkb(inf[inf['class'] == 'pylon'].geometry.values))
    lifts = []
    for r in inf[inf['class'].isin(['chair_lift', 'gondola', 'mixed_lift', 't-bar', 'platter'])].itertuples():
        g = shapely.from_wkb(r.geometry)
        if g.geom_type != 'LineString': continue
        P = xz(g)
        if hat(P[:1])[0] > hat(P[-1:])[0]: P = P[::-1]
        ln = shapely.LineString(P); d = shapely.distance(ln, shapely.points(pyl)); s = sorted(shapely.line_locate_point(ln, shapely.points(pyl[d < 12])).tolist())
        cum = [0]; 
        for q in s + [ln.length]:
            if q - cum[-1] > 25: cum.append(q)
        if len(cum) < 4 and ln.length > 250: cum = np.linspace(0, ln.length, int(ln.length // 110) + 2).tolist()
        Q = np.array([ln.interpolate(q).coords[0] for q in cum]); y = hat(Q)
        lifts.append(dict(n=(r.names or {}).get('primary') or '', k={'chair_lift': 0, 'gondola': 1, 'mixed_lift': 1}.get(r[4], 2), p=np.round(np.column_stack([Q, y]), 1).ravel().tolist()))
    lu = pq.read_table(RAW + 'landuse.parquet').to_pandas(); runs = []
    for r in lu[lu['class'] == 'downhill'].itertuples():
        g = shapely.from_wkb(r.geometry)
        if g.geom_type != 'LineString': continue
        P = xz(shapely.simplify(g, 3e-5)); y = hat(P)
        if y[0] < y[-1]: P = P[::-1]
        runs.append(dict(n=(r.names or {}).get('primary') or '', p=np.round(P).astype(int).ravel().tolist()))
    dv = pq.read_table(RAW + 'divisions.parquet').to_pandas(); towns = []
    for r in dv[(dv.subtype == 'locality') & dv['class'].isin(['city', 'town', 'village', 'hamlet'])].itertuples():
        p = xz(shapely.from_wkb(r.geometry))[0]; towns.append([r.names['primary'].replace('Sedaila', 'Sedalia'), ['city', 'town', 'village', 'hamlet'].index(r[4]), *np.round(p).astype(int).tolist()])
    ld = pq.read_table(RAW + 'land.parquet').to_pandas(); peaks = []
    for r in ld[(ld['class'] == 'peak') & ld.names.notna()].itertuples():
        p = xz(shapely.from_wkb(r.geometry))[0]
        if 64 < p[0] < TX*TILE - 64 and 64 < p[1] < TZ*TILE - 64: peaks.append([r.names['primary'], *np.round(p).astype(int).tolist(), round(float(H[int(p[1]/16)-2:int(p[1]/16)+3, int(p[0]/16)-2:int(p[0]/16)+3].max()))])
    ex = []
    for r in inf[inf['class'] == 'motorway_junction'].itertuples():
        tg = dict(r.source_tags); p = xz(shapely.from_wkb(r.geometry))[0]
        ex.append([tg.get('ref', ''), (r.names or {}).get('primary') or tg.get('exit_to', '') or '', *np.round(p, 1).tolist()])
    lakes = []; wa = pq.read_table(RAW + 'water.parquet').to_pandas()
    for r in wa[wa.names.notna() & wa['class'].isin(['lake', 'reservoir', 'water', 'pond'])].itertuples():
        g = shapely.from_wkb(r.geometry); a = g.area * KX * KZ
        if a > 25000: p = xz(shapely.point_on_surface(g))[0]; lakes.append([r.names['primary'], *np.round(p).astype(int).tolist(), round(a)])
    Image.open(WORK + 'far.png').save(OUT + '/ground.webp', quality=84, method=6)  # the whole map in one picture, for the distance
    json.dump(dict(tile=TILE, n=N, tx=TX, tz=TZ, levels=levels, lon0=LON0, lat0=LAT0, kx=KX, kz=KZ, lifts=lifts, runs=runs, towns=towns, peaks=peaks, exits=ex, lakes=lakes, sky=sky),
              open(OUT + '/world.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print(len(lifts), 'lifts', len(runs), 'runs', len(towns), 'towns', len(peaks), 'peaks', len(ex), 'exits', len(lakes), 'lakes', os.path.getsize(OUT + '/world.json')/1e3, 'KB')
