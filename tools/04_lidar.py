"""Pulls lidar for every tile with buildings: roof points per footprint, plus ground and canopy rasters.
Usage: python3 -I 04_lidar.py <out dir> [workers] [tile ...]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import io, json, time, traceback, shapely, laspy, bld
from concurrent.futures import ThreadPoolExecutor, as_completed
from multiprocessing import get_context
from PIL import Image, ImageDraw
from numba import njit
from lidar_ept import EPT, B
OUTD = sys.argv[1]; R0 = 6378137.0
# dataset, usual depth, depth where it matters (city centres and mountain towns)
SETS = [('CO_DRCOG_2_2020', 9, 10), ('CO_DRCOG_3_2020', 10, 11), ('USGS_LPC_CO_Central_Western_2016_LAS_2018', 11, 12), ('CO_DRCOG_1_2020', 9, 9), ('CO_Eastern_B2_QL2_Central_2018', 10, 10),
        ('CO_Eastern_B3_2018', 10, 10), ('CO_NWCO_2_2020', 10, 11), ('ARRA-CO_GrandCo_2010', 10, 11), ('USGS_LPC_CO_SoPlatteRiver_Lot5_2013_LAS_2015', 10, 10)]
FINE = [(39.745, -104.99, 3300), (39.7185, -104.952, 900), (39.856, -104.674, 2500), (39.7555, -105.2211, 1200), (39.4817, -106.045, 2600), (39.5744, -106.0975, 1700), (39.6302, -106.0434, 1500), (39.6296, -106.0720, 2200), (39.6045, -105.955, 2600),
        (39.5022, -106.1508, 1400), (39.6433, -106.378, 3300), (39.6045, -106.516, 1500), (39.8868, -105.7625, 1600), (39.7425, -105.5135, 1800), (39.7061, -105.6975, 1200), (39.8009, -105.4925, 1300), (39.6654, -105.2057, 900), (39.6330, -105.3172, 900), (39.7439, -105.0201, 900), (39.7486, -105.0077, 700), (39.6654, -104.8995, 1500), (39.5933, -104.8897, 1800)]
yy = lambda la: R0 * np.log(np.tan(np.pi / 4 + np.radians(la) / 2))

@njit(cache=True)
def rast(x, z, y, it, cl, G, S, sh, si, n, top):
    for i in range(len(x)):
        a = int(x[i] / S); b = int(z[i] / S)
        if x[i] < 0 or z[i] < 0 or a >= G or b >= G: continue
        if cl[i] == 2: sh[b, a] += y[i]; si[b, a] += it[i]; n[b, a] += 1
        elif cl[i] != 7 and cl[i] != 18 and y[i] > top[b, a]: top[b, a] = y[i]

def tile_box(tx, tz, m=8):
    lo0, la1 = to_ll(tx * TILE - m, tz * TILE - m); lo1, la0 = to_ll((tx + 1) * TILE + m, (tz + 1) * TILE + m)
    return R0 * np.radians(lo0), yy(la0), R0 * np.radians(lo1), yy(la1)

def job(a):
    key, rows, polys, keys = a
    tx, tz = key // 100, key % 100; ox, oz = tx * TILE, tz * TILE; f = OUTD + f'{key}.npz'
    try:
        S = 4400; q = lambda p: [((x - ox + 64) * 2, (z - oz + 64) * 2) for x, z in p]
        lab = Image.new('I', (S, S), -1); d = ImageDraw.Draw(lab); gs = shapely.from_wkb(polys)
        for i, p in enumerate(shapely.buffer(gs, 2.6, join_style='mitre', quad_segs=1)): d.polygon(q(shapely.get_coordinates(p.exterior if p.geom_type == 'Polygon' else p.convex_hull.exterior)), fill=i)
        for i, p in enumerate(gs): d.polygon(q(shapely.get_coordinates(p)), fill=i + 100000)
        lab = np.asarray(lab); have = np.zeros(len(gs)); area = shapely.area(gs); P = []; G = 1024; sh = np.zeros((G, G), np.float64); si = np.zeros((G, G), np.float64); n = np.zeros((G, G), np.int32); top = np.full((G, G), -1e4, np.float32); used = []
        la0 = LAT0 - (oz + TILE / 2) / KZ; Y0 = yy(la0); kz = np.degrees(np.cos(np.radians(la0)) / R0) * KZ; kx = np.degrees(1 / R0) * KX; X0 = R0 * np.radians(LON0 + ox / KX)
        for name, ks, dense in keys:
            if used and (have > .45).mean() > .97: break
            miss = have <= .45; used.append(name)
            with ThreadPoolExecutor(16) as ex:
                for raw in ex.map(lambda k: get(name, k), ks):
                    if raw is None: continue
                    try: l = laspy.read(io.BytesIO(raw), laz_backend=laspy.LazBackend.Lazrs)
                    except Exception: continue
                    x = (np.asarray(l.x) - X0) * kx; z = TILE / 2 - (np.asarray(l.y) - Y0) * kz; m = (x > -60) & (z > -60) & (x < TILE + 60) & (z < TILE + 60)
                    if not m.any(): continue
                    x = x[m]; z = z[m]; y = np.asarray(l.z)[m].astype(np.float32); c = np.asarray(l.classification)[m]; it = np.minimum(np.asarray(l.intensity)[m] // (1 if name.startswith(('ARRA', 'USGS_LPC_CO_So')) else 20), 255)
                    la = np.asarray(l.return_number)[m] >= np.asarray(l.number_of_returns)[m]
                    if len(used) == 1: rast(x, z, y, it.astype(np.float32), c, G, 2.0, sh, si, n, top)
                    v = lab[((z + 64) * 2).astype(int), ((x + 64) * 2).astype(int)]; k = (v >= 0) & (c != 7) & (c != 18); v = v[k]; i = v % 100000; k2 = miss[i]
                    P.append(np.stack([i[k2].astype(np.uint16), ((x[k][k2] + 64) * 28).astype(np.uint16), ((z[k][k2] + 64) * 28).astype(np.uint16), np.clip((y[k][k2] - 1200) * 20, 0, 65535).astype(np.uint16), (it[k][k2].astype(np.uint16) << 8) | (v[k2] >= 100000) | (la[k][k2].astype(np.uint16) << 1) | ((c[k][k2] == 2).astype(np.uint16) << 2) | (np.uint16(len(used)) << 4)], 1))
            if P: q0 = np.concatenate(P); have = np.bincount(q0[(q0[:, 4] & 1) > 0, 0], minlength=len(gs)) / area
        P = np.concatenate(P) if P else np.zeros((0, 5), np.uint16); P = P[np.argsort(P[:, 0], kind='stable')]
        r = {}
        if dense: hg = np.where(n > 0, sh / np.maximum(n, 1), 0); r = dict(hg=np.clip((hg - 1200) * 20, 0, 65535).astype(np.uint16), ig=np.minimum(si / np.maximum(n, 1), 255).astype(np.uint8), ng=np.minimum(n, 255).astype(np.uint8), top=np.clip((top - 1200) * 20, 0, 65535).astype(np.uint16))
        tmp = f + '.tmp.npz'; np.savez(tmp, rows=rows, off=np.searchsorted(P[:, 0], np.arange(len(gs) + 1)), pts=P[:, 1:], **r); os.replace(tmp, f)
        return key, len(gs), len(P), float((have > .45).mean()), len(used)
    except Exception: return key, traceback.format_exc()
def get(name, k):
    import lidar_ept; return lidar_ept.get(B + name + '/ept-data/%d-%d-%d-%d.laz' % k)

if __name__ == '__main__':
    os.makedirs(OUTD, exist_ok=True); nw = int(sys.argv[2]) if len(sys.argv) > 2 else 3; only = set(map(int, sys.argv[3:])); t0 = time.time()
    t, g = bld.load(cols=('class',)); wkb = shapely.to_wkb(g); by = t.groupby('tile').indices; print('buildings', len(t), 'tiles', len(by), '%.0fs' % (time.time() - t0), flush=True)
    f = {q['properties']['name']: q['geometry'] for q in json.load(open(os.path.expanduser('~/gis/lidar/res.geojson')))['features']}
    cov = {n: shapely.make_valid(shapely.from_geojson(json.dumps(f[n]))) for n, *_ in SETS}; [shapely.prepare(c) for c in cov.values()]
    fine = [(*to_xz(lo, la), r) for la, lo, r in FINE]; E = {}; todo = []
    order = sorted(by, key=lambda k: -len(by[k])); order = [k for k in order if (not only or k in only) and not os.path.exists(OUTD + f'{k}.npz')]
    for k in order:
        tx, tz = k // 100, k % 100; rows = by[k]; c = np.array([(tx + .5) * TILE, (tz + .5) * TILE]); fi = any(max(abs(x - c[0]), abs(z - c[1])) < r + TILE / 2 for x, z, r in fine); dense = len(rows) >= 250 or fi; keys = []
        if dense: bx = [tile_box(tx, tz)]
        else: b = shapely.bounds(g[rows]); lo0, la1 = to_ll(b[:, 0] - 8, b[:, 1] - 8); lo1, la0 = to_ll(b[:, 2] + 8, b[:, 3] + 8); bx = np.stack([R0 * np.radians(lo0), yy(la0), R0 * np.radians(lo1), yy(la1)], 1)
        cen = shapely.points(np.stack(to_ll(t.cx.values[rows], t.cz.values[rows]), 1))
        for n, d0, d1 in SETS:
            if not shapely.contains(cov[n], cen).any(): continue
            if n not in E: E[n] = EPT(n, os.path.expanduser('~/gis/lz/'))
            keys.append((n, [q[0] for q in E[n].walk(bx, d1 if fi else d0)], dense))
        if keys: todo.append((k, rows, wkb[rows], keys))
        if len(todo) % 200 == 0: print('walk', len(todo), '%.0fs' % (time.time() - t0), flush=True)
    for e in E.values(): e.save()
    print('jobs', len(todo), 'nodes', sum(len(k[0][1]) for *_, k in todo if k), '%.0fs' % (time.time() - t0), flush=True)
    done = 0; pts = 0
    with get_context('fork').Pool(nw, maxtasksperchild=40) as pool:
        for r in pool.imap_unordered(job, todo):
            done += 1
            if len(r) == 2: print('FAIL', r[0], r[1], flush=True); continue
            pts += r[2]
            if done % 10 == 0 or only: print(done, len(todo), r, 'pts %.0fM' % (pts / 1e6), '%.0fs' % (time.time() - t0), flush=True)
    print('done', flush=True)
