"""The red sandstone of the foothills. OpenStreetMap knows where each rock stands, the finest AWS terrain tiles
(3.7 m) know its shape. Every rock becomes a small height map of its own on a 4 m grid, and the ground below it
is levelled so that the walls stand up straight instead of melting into a hill."""
from common import *
import io, urllib.request, concurrent.futures as cf
import pyarrow.parquet as pq, shapely
from PIL import Image
from scipy.ndimage import binary_dilation, binary_erosion, map_coordinates, label, gaussian_filter
from rasterio.features import rasterize; from rasterio.transform import Affine
Z, G = 15, 4; W2 = 2 ** Z * 256; DEM = RAW + f'dem{Z}/'; os.makedirs(DEM, exist_ok=True); cache = {}

def get(k):
    p = f'{DEM}{k[0]}_{k[1]}.png'
    if not os.path.exists(p):
        b = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png', timeout=40).read(); open(p, 'wb').write(b)
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

def heights(x, z):
    lon, lat = to_ll(x, z); px = (lon + 180) / 360 * W2 - .5; py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * W2 - .5
    a0, a1, b0, b1 = int(px.min() // 256), int((px.max() + 1) // 256), int(py.min() // 256), int((py.max() + 1) // 256); T = [(a, b) for a in range(a0, a1 + 1) for b in range(b0, b1 + 1)]; new = [t for t in T if t not in cache]
    with cf.ThreadPoolExecutor(12) as e: cache.update(zip(new, e.map(get, new)))
    M = np.vstack([np.hstack([cache[a, b] for a in range(a0, a1 + 1)]) for b in range(b0, b1 + 1)]); return map_coordinates(M, [py - b0 * 256, px - a0 * 256], order=1, mode='nearest')

def fill(h, hole):
    """what the ground would be without the rock: carry the rim across the hole, coarse to fine"""
    if min(h.shape) < 6: g = h.copy(); g[hole] = h[~hole].mean() if (~hole).any() else h.min(); return g
    w = (~hole).astype(np.float32); H, W = h.shape; P = lambda a: np.pad(a, ((0, H % 2), (0, W % 2)), 'edge').reshape((H + 1) // 2, 2, (W + 1) // 2, 2)
    s = P(w).sum((1, 3)); c = P(h * w).sum((1, 3)) / np.maximum(s, 1e-6); up = fill(c, s < .5); yy, xx = np.mgrid[:H, :W]; g = np.where(hole, map_coordinates(up, [(yy - .5) / 2, (xx - .5) / 2], order=1, mode='nearest'), h).astype(np.float32)
    for _ in range(30): b = np.pad(g, 1, 'edge'); g = np.where(hole, (b[:-2, 1:-1] + b[2:, 1:-1] + b[1:-1, :-2] + b[1:-1, 2:]) / 4, h)
    return g

t = pq.read_table(RAW + 'land.parquet').to_pandas(); t = t[t['class'].isin(['bare_rock', 'rock'])]; g = shapely.from_wkb(t.geometry.values); g = shapely.transform(g, lambda c: np.column_stack(to_xz(c[:, 0], c[:, 1]))); c = shapely.get_coordinates(shapely.centroid(g))
x0, z0 = to_xz(-105.225, 39.72); x1, z1 = to_xz(-105.0, 39.40); g = shapely.make_valid(g[(shapely.area(g) > 300) & (c[:, 0] > x0) & (c[:, 0] < x1) & (c[:, 1] > z0) & (c[:, 1] < z1)])
import pickle; roads = pickle.load(open(WORK + 'roads.pkl', 'rb'))
ways = [shapely.buffer(shapely.LineString(r[3][:, :2]), 8.5 if r[0] < 7 else 6.5) for k in roads for r in roads[k] if r[0] <= 8 and not r[1] & 2 and len(r[3]) > 1 and x0 < r[3][0, 0] < x1 and z0 < r[3][0, 1] < z1]; ways = shapely.STRtree(np.array(ways, object))
H = np.load(WORK + 'H2.npy', mmap_mode='r'); out = []; idx = []; val = []; tot = 0
for blob in shapely.get_parts(shapely.unary_union(shapely.buffer(g, 26))):
    a, b, p, q = shapely.bounds(blob); i0, j0, i1, j1 = int(a // 16) * 4 - 8, int(b // 16) * 4 - 8, int(p // 16) * 4 + 12, int(q // 16) * 4 + 12; xs, zs = np.meshgrid(np.arange(i0, i1 + 1) * G, np.arange(j0, j1 + 1) * G); h = heights(xs.astype(float), zs.astype(float)).astype(np.float32); T = Affine(G, 0, i0 * G - G / 2, 0, G, j0 * G - G / 2)
    ras = lambda S: rasterize(S, h.shape, transform=T, dtype=np.uint8, default_value=1) > 0 if len(S) else np.zeros(h.shape, bool)
    inn = [r for r in g if shapely.intersects(r, blob)]; m = ras([shapely.buffer(r, 7) for r in inn]); w = ras([ways.geometries[k] for k in ways.query(blob, 'intersects')]); hole = binary_dilation(m, iterations=2) & ~w; base = fill(h, hole)
    m &= ~w & (h - base > 2.2); m = binary_dilation(binary_erosion(m), iterations=1) & m; lab, n = label(m, np.ones((3, 3)))
    size = np.bincount(lab.ravel()); high = np.array([0] + [float((h - base)[lab == k].max()) for k in range(1, n + 1)]); m = (lab > 0) & (size[lab] > 12) & (high[lab] > 5)
    if not m.any(): continue
    rim = binary_dilation(m, np.ones((3, 3))) & ~m; r = np.where(m, h, np.where(rim, np.minimum(h, base) - 4, 0)); q16 = np.where(m | rim, np.clip(np.rint((r - 1400) * 16), 1, 65535), 0).astype('<u2'); ys, xs2 = np.where(q16 > 0); s = np.s_[ys.min():ys.max() + 1, xs2.min():xs2.max() + 1]
    out.append((i0 + xs2.min(), j0 + ys.min(), q16[s])); tot += int(m.sum())
    near = binary_dilation(m, iterations=3)[::4, ::4] & ~binary_dilation(w, iterations=2)[::4, ::4]; jj, ii = np.where(near); I = (j0 // 4 + jj) * GX + i0 // 4 + ii; old = H.ravel()[I]; new = np.minimum(old, base[::4, ::4][jj, ii] - .5 * m[::4, ::4][jj, ii]); idx.append(I); val.append(new)
    print(f'{a:.0f} {b:.0f} cells {int(m.sum())} high {float((h - base)[m].max()):.0f} m, ground down by up to {float((old - new).max()) if len(I) else 0:.0f} m', flush=True)
np.savez(WORK + 'rocks.npz', idx=np.concatenate(idx), val=np.concatenate(val).astype(np.float32), area=np.void(shapely.to_wkb(shapely.unary_union(g))))
pickle.dump(out, open(WORK + 'rocks.pkl', 'wb')); print('rocks', len(out), 'cells', tot)
