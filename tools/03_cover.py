"""Land cover classes, water levels carved into the terrain, water polygons per tile."""
from common import *
import pyarrow.parquet as pq, shapely, pickle
from shapely.strtree import STRtree
from collections import defaultdict
from rasterio.features import rasterize
from rasterio.transform import Affine
from scipy.ndimage import uniform_filter, minimum_filter
G, CON, SHR, FARM, URB, ROCK, SNOW, WAT, WET, TUN, SKI, PARK, ROAD, DIRT, DEC, PLAZA = range(16)
H = np.load(WORK + 'H.npy'); WC = np.load(WORK + 'WC.npy')
T = Affine(STEP, 0, -STEP/2, 0, STEP, -STEP/2)
lut = np.zeros(256, np.uint8)
for a, b in {10: CON, 20: SHR, 30: G, 40: FARM, 50: URB, 60: ROCK, 70: SNOW, 80: WAT, 90: WET, 100: TUN}.items(): lut[a] = b
C = lut[WC]
urban = uniform_filter((WC == 50).astype(np.float32), 41)
C[(WC == 10) & ((H < 1800) | (urban > .3) & (H < 2300))] = DEC
C[(WC == 30) & (H > 3450)] = TUN
def poly(f, col='class'):
    t = pq.read_table(RAW + f + '.parquet').to_pandas(); g = shapely.from_wkb(t.geometry.values)
    x = shapely.transform(g, lambda c: np.column_stack(to_xz(c[:, 0], c[:, 1])))
    t['g'] = x; return t
lu = poly('landuse'); wa = poly('water'); ld = poly('land')
isp = lambda t: shapely.get_type_id(t.g.values) != 1
def burn(geoms, val, only=None):
    global C
    geoms = [g for g in geoms if g is not None and not g.is_empty]
    if not geoms: return
    m = rasterize(geoms, (GZ, GX), transform=T, dtype=np.uint8, default_value=1) > 0
    if only is not None: m &= only
    C[m] = val
area = shapely.area(lu.g.values); P = np.isin(shapely.get_type_id(lu.g.values), (3, 6))
notree = (C != CON) & (C != DEC)
def sel(*c, a=0): return lu.g.values[P & lu['class'].isin(c).values & (area > a)]
burn(sel('farmland', 'meadow'), FARM, C == G)
burn(sel('grass', 'park', 'pitch', 'golf_course', 'cemetery', 'recreation_ground', 'dog_park', 'school', 'garden', a=600), PARK, notree & (H < 3000) & (C != WAT))
burn(sel('fairway', 'green', 'pitch'), PARK)
burn(sel('quarry', 'brownfield', 'construction', a=2000), DIRT)
runs = lu[(lu['class'] == 'downhill')]
rg = [g if g.geom_type.endswith('Polygon') else shapely.buffer(g, 19) for g in runs.g.values]
burn(rg, SKI)
rk = ld[ld['class'].isin(['scree', 'bare_rock', 'shingle'])]; burn(rk.g.values[np.isin(shapely.get_type_id(rk.g.values), (3, 6))], ROCK, C != WAT)
# water
WC_KEEP = ['lake', 'pond', 'reservoir', 'water', 'river', 'oxbow', 'canal', 'stream', 'wastewater', 'dock']
w = wa[wa['class'].isin(WC_KEEP) & np.isin(shapely.get_type_id(wa.g.values), (3, 6))].copy()
w['a'] = shapely.area(w.g.values); w = w[w.a > 500]
extra = lu[lu['class'].isin(['water_hazard', 'lateral_water_hazard'])]
print('water polys', len(w), w.a.nlargest(5).tolist())
C[C == WAT] = G
Hmin = minimum_filter(H, 5)
def samp(A, x, z): return A[np.clip(np.rint(np.asarray(z)/STEP).astype(int), 0, GZ-1), np.clip(np.rint(np.asarray(x)/STEP).astype(int), 0, GX-1)]
out = defaultdict(list)
for r in w.itertuples():
    geom = shapely.make_valid(r.g).simplify(1.5)
    for g in (geom.geoms if hasattr(geom, 'geoms') else [geom]):
        if g.geom_type != 'Polygon' or g.area < 400: continue
        rs = np.asarray(g.exterior.coords); flow = r[4] in ('river', 'stream', 'canal') or (g.length ** 2 / g.area > 150 and g.area < 3e5 and np.ptp(samp(H, *rs.T)) > 6)
        x0, z0, x1, z1 = g.bounds
        i0, i1 = max(0, int(x0/STEP)-1), min(GX, int(x1/STEP)+3); j0, j1 = max(0, int(z0/STEP)-1), min(GZ, int(z1/STEP)+3)
        if i1 <= i0 or j1 <= j0: continue
        m = rasterize([g], (j1-j0, i1-i0), transform=T * Affine.translation(i0, j0), dtype=np.uint8, default_value=1) > 0
        sub = H[j0:j1, i0:i1]
        if flow: lev = None; bed = Hmin[j0:j1, i0:i1] - 1.6
        else:
            lev = float(np.percentile(sub[m], 30)) if m.sum() > 3 else float(np.percentile(samp(H, *rs.T), 20))
            bed = np.full(sub.shape, lev - 3.)
        sub[m] = np.minimum(sub[m], bed[m]); C[j0:j1, i0:i1][m] = WAT
        b = g.buffer(9 if lev is not None else 2, join_style=2).simplify(1.5)
        for tx in range(max(0, int(x0//TILE)), min(TX, int(x1//TILE)+1)):
            for tz in range(max(0, int(z0//TILE)), min(TZ, int(z1//TILE)+1)):
                c = b.intersection(shapely.box(tx*TILE, tz*TILE, (tx+1)*TILE, (tz+1)*TILE))
                for q in (c.geoms if hasattr(c, 'geoms') else [c]):
                    if q.geom_type != 'Polygon' or q.area < 20: continue
                    q = shapely.segmentize(q, 60) if lev is None else q
                    rings = []
                    for ring in [q.exterior, *q.interiors]:
                        a = np.asarray(ring.coords)[:-1]
                        rings.append(np.column_stack([a, np.full(len(a), lev) if lev is not None else samp(Hmin, *a.T) + .15]))
                    out[tx, tz].append(rings)
pickle.dump(dict(out), open(WORK + 'water.pkl', 'wb'))
np.save(WORK + 'H2.npy', H); np.save(WORK + 'C.npy', C)
print({n: int(c) for n, c in zip(*np.unique(C, return_counts=True))}, sum(map(len, out.values())))
from PIL import Image
pal = np.array([[180,170,100],[50,90,60],[140,150,90],[200,180,110],[170,160,150],[150,140,135],[240,240,250],[60,170,190],[110,150,110],[165,160,120],[240,240,255],[110,170,80],[60,60,60],[170,140,110],[90,130,60],[200,190,180]], np.uint8)
Image.fromarray(pal[C[::6, ::6]]).save('/tmp/cov.png')
