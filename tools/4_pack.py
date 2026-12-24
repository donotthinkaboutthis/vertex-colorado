"""Pack everything into gzip tiles: t/<level>/<x>_<z>.bin.gz plus world.json."""
from common import *
import pyarrow.parquet as pq, shapely, pickle, gzip, json, struct, shutil
from multiprocessing import Pool
from collections import defaultdict
H = np.load(WORK + 'H2.npy'); C = np.load(WORK + 'C.npy')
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
BLD = TREES = SIG = None
BT = dict(house=0, detached=0, garage=2, shed=2, residential=0, apartments=3, commercial=4, roof=5, retail=4, industrial=6, terrace=0,
          semidetached_house=0, garages=2, shelter=5, static_caravan=2, carport=5, office=7, school=8, barn=2, warehouse=6, hotel=7,
          church=8, public=8, civic=8, hospital=8, university=8, hangar=6, parking=9, transportation=8, supermarket=4)

def buildings():
    t = pq.read_table(RAW + 'buildings.parquet', columns=['class', 'height', 'num_floors', 'roof_shape', 'names', 'geometry']).to_pandas()
    g = shapely.from_wkb(t.geometry.values)
    g = shapely.transform(g, lambda c: np.column_stack(to_xz(c[:, 0], c[:, 1])))
    mp = shapely.get_type_id(g) == 6
    g[mp] = [max(x.geoms, key=lambda q: q.area) for x in g[mp]]
    a = shapely.area(g); keep = a > 28; g = g[keep]; t = t[keep].reset_index(drop=True); a = a[keep]
    ob = shapely.oriented_envelope(g); rect = a / np.maximum(shapely.area(ob), 1)
    box = ((a < 420) & (rect > .55)) | (rect > .93)
    s = np.where(box, ob, shapely.simplify(g, 1.2))
    s = shapely.get_exterior_ring(shapely.orient_polygons(s))
    cen = shapely.get_coordinates(shapely.centroid(g))
    ty = t['class'].map(BT); ty = ty.where(ty.notna(), np.where(a < 60, 2, np.where(a < 420, 0, np.where(a < 1500, 4, 6)))).astype(int).values
    h = t.height.values.astype(float); fl = t.num_floors.values.astype(float)
    h = np.where(np.isnan(h), fl * 3.3, h)
    d = np.select([ty == 0, ty == 2, ty == 3, ty == 7], [5.5, 3.2, 11, 14], 6.5) + (np.arange(len(t)) * 7919 % 13) / 13 * 1.5
    h = np.clip(np.where(np.isnan(h) | (h < 2.2), d, h), 2.5, 250)
    cr, idx = shapely.get_coordinates(s, return_index=True)
    st = np.searchsorted(idx, np.arange(len(t) + 1))
    B = defaultdict(list)
    tx = (cen[:, 0] // TILE).astype(int); tz = (cen[:, 1] // TILE).astype(int)
    sky = []
    for i in range(len(t)):
        if not (0 <= tx[i] < TX and 0 <= tz[i] < TZ): continue
        p = cr[st[i]:st[i+1]-1]
        if len(p) < 3 or len(p) > 200: continue
        B[tx[i], tz[i]].append((ty[i] | (16 if box[i] else 0), h[i], p))
        if h[i] >= 32:
            o = shapely.get_coordinates(ob[i])[:4]; n = t.names[i]
            sky.append([*np.round(o.ravel(), 1).tolist(), round(float(h[i]), 1), n['primary'] if n is not None else ''])
    print('buildings', len(t), 'skyline', len(sky))
    return dict(B), sky

def points(f, cls, filt=None):
    t = pq.read_table(RAW + f + '.parquet').to_pandas(); t = t[t['class'].isin(cls)]
    c = shapely.get_coordinates(shapely.centroid(shapely.from_wkb(t.geometry.values)))
    return t, np.column_stack(to_xz(c[:, 0], c[:, 1]))
def bucket(P):
    d = defaultdict(list)
    for x, z in P: d[int(x // TILE), int(z // TILE)].append((x, z))
    return dict(d)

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
    B = BLD.get(k, [])
    bt = bytes(b[0] for b in B); bh = np.array([round(b[1] * 10) for b in B], '<u2').tobytes(); bn = bytes(len(b[2]) for b in B)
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
            wr, wn, wxy, wy, pt(TREES), pt(SIG)]
    return write(f'{OUT}/t/0/{tx}_{tz}.bin.gz', secs)

def clean(o): return o
if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
    BLD, sky = buildings()
    TREES = bucket(points('land', ['tree'])[1]); st, sp = points('infra', ['traffic_signals']); SIG = bucket(sp)
    keys = [(x, z) for x in range(TX) for z in range(TZ)]
    with Pool(4) as p: s = p.map(tile, keys, 16)
    print('L0 MB', sum(s)/1e6, 'max KB', max(s)/1e3)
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
    json.dump(dict(tile=TILE, n=N, tx=TX, tz=TZ, levels=levels, lon0=LON0, lat0=LAT0, kx=KX, kz=KZ, lifts=lifts, runs=runs, towns=towns, peaks=peaks, exits=ex, lakes=lakes, sky=sky),
              open(OUT + '/world.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print(len(lifts), 'lifts', len(runs), 'runs', len(towns), 'towns', len(peaks), 'peaks', len(ex), 'exits', len(lakes), 'lakes', os.path.getsize(OUT + '/world.json')/1e3, 'KB')
