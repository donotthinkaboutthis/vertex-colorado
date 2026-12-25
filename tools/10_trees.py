"""Finds single trees with their heights in the lidar canopy of towns. Forests stay procedural. Saves WORK/trees.pkl.
Usage: python3 -I 10_trees.py <lidar dir> <roof dir> [workers] [tile ...]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import pickle, time, shapely
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from multiprocessing import get_context
C = np.load(WORK + 'C.npy', mmap_mode='r')
WOODS = (1, 14)  # cover classes the game plants by itself
def job(a):
    key, wkb, src, rf = a; d = np.load(src)
    if 'hg' not in d: return key, None
    tx, tz = key // 100, key % 100; sh = pickle.load(open(rf, 'rb'))[1] if os.path.exists(rf) else (-.9, -.6); n = 1024; g = d['hg']; t = d['top']; ok = g > 0
    if ok.mean() < .15: return key, None
    G = g[tuple(nd.distance_transform_edt(~ok, return_distances=False, return_indices=True))] / 20.; h = np.where(t > 0, t / 20. - G, 0); im = Image.new('L', (n, n)); D = ImageDraw.Draw(im)
    for p in shapely.from_wkb(wkb): D.polygon(((shapely.get_coordinates(p.exterior) - [tx * TILE + sh[0], tz * TILE + sh[1]]) / 2).ravel().tolist(), fill=1, outline=1)
    house = nd.binary_dilation(np.asarray(im) > 0, iterations=1); h[house | (h > 34) | (h < 2.2)] = 0; around = nd.uniform_filter((h > 0).astype(np.float32), 3); h[around < .3] = 0
    s = nd.gaussian_filter(h, .7); r = nd.maximum_filter(s, 3); r2 = nd.maximum_filter(s, 5); peak = (s > 1.6) & np.where(s > 7, s == r2, s == r); j, i = np.nonzero(peak); x = (i + .5) * 2 + sh[0]; z = (j + .5) * 2 + sh[1]; y = nd.maximum_filter(h, 3)[j, i]
    x += (np.modf(x * 7.31)[0] - .5) * .8; z += (np.modf(z * 5.17 + x)[0] - .5) * .8; k = (x > 0) & (z > 0) & (x < TILE) & (z < TILE); x, z, y = x[k], z[k], y[k]
    c = C[np.clip(np.rint(z / STEP).astype(int) + tz * N, 0, GZ - 1), np.clip(np.rint(x / STEP).astype(int) + tx * N, 0, GX - 1)]; k = ~np.isin(c, WOODS); x, z, y = x[k], z[k], y[k]
    if len(x) > 9000: k = np.argsort(-y)[:9000]; x, z, y = x[k], z[k], y[k]
    o = np.argsort((z // 128) * 16 + x // 128, kind='stable'); return key, (np.rint(x[o] * 16).astype(np.uint16), np.rint(z[o] * 16).astype(np.uint16), np.clip(np.rint(y[o] * 5), 0, 255).astype(np.uint8))
if __name__ == '__main__':
    LD, RD = sys.argv[1:3]; nw = int(sys.argv[3]) if len(sys.argv) > 3 else 4; only = list(map(int, sys.argv[4:])); t0 = time.time()
    tl, W, _ = pickle.load(open(RD + 'foot.pkl', 'rb')); o = np.argsort(tl, kind='stable'); k, s = np.unique(tl[o], return_index=True); by = dict(zip(k.tolist(), np.split(o, s[1:]))); todo = [(k, W[by[k]], LD + f'{k}.npz', RD + f'{k}.pkl') for k in (only or by) if os.path.exists(LD + f'{k}.npz')]; R = {}
    with get_context('fork').Pool(nw) as p:
        for k, r in p.imap_unordered(job, todo, 4):
            if r is not None: R[k] = r
    c = np.array([len(r[0]) for r in R.values()]); print('tiles', len(R), 'trees', c.sum(), 'per tile', np.percentile(c, [10, 50, 90, 100]), '%.0fs' % (time.time() - t0))
    if not only: pickle.dump(R, open(WORK + 'trees.pkl', 'wb'), 4)
    else: print({k: (len(r[0]), np.percentile(r[2] / 5, [5, 50, 95])) for k, r in R.items()})
