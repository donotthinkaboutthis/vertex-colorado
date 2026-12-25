"""One clear late summer picture of the whole map from Sentinel-2, 8 m per pixel, saved as WORK/sat.npy.
Contains modified Copernicus Sentinel data 2023. Usage: python3 -I 07_satellite.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
CA = os.path.expanduser('~/.ccr/ca-bundle.crt')
if os.path.exists(CA): os.environ['GDAL_CURL_CA_BUNDLE'] = CA  # behind a proxy with its own certificate
import rasterio, time; from rasterio.warp import reproject, Resampling; from rasterio.transform import Affine; from multiprocessing import Pool
B = '/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/13/'
SCENES = ['S/ED/2023/8/S2B_13SED_20230831_0_L2A', 'T/EE/2023/8/S2B_13TEE_20230831_0_L2A', 'S/CD/2023/9/S2A_13SCD_20230908_0_L2A', 'S/DD/2023/9/S2A_13SDD_20230908_0_L2A', 'T/CE/2023/9/S2A_13TCE_20230908_0_L2A', 'T/DE/2023/9/S2A_13TDE_20230908_0_L2A',
          'S/CD/2023/9/S2B_13SCD_20230923_0_L2A', 'S/DD/2023/9/S2B_13SDD_20230923_0_L2A', 'T/CE/2023/9/S2B_13TCE_20230923_0_L2A', 'T/DE/2023/9/S2B_13TDE_20230923_0_L2A']  # a second day for the mountains, to see behind small clouds
PX = 8; W, HH = TX * TILE // PX, TZ * TILE // PX; T = Affine(PX / KX, 0, LON0, 0, -PX / KZ, LAT0)
def one(a):
    s, b = a; t0 = time.time(); out = np.zeros((HH, W), np.uint8)
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MULTIPLEX='YES', GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES', GDAL_CACHEMAX=600, GDAL_HTTP_MAX_RETRY=5, GDAL_HTTP_RETRY_DELAY=1):
        with rasterio.open(B + s + '/TCI.tif') as d: reproject(rasterio.band(d, b), out, dst_transform=T, dst_crs='EPSG:4326', resampling=Resampling.cubic, src_nodata=0, dst_nodata=0, num_threads=1)
    np.save(WORK + f's2_{SCENES.index(s)}_{b}.npy', out); return s, b, round((out > 0).mean(), 3), round(time.time() - t0)
if __name__ == '__main__':
    todo = [(s, b) for i, s in enumerate(SCENES) for b in (1, 2, 3) if not os.path.exists(WORK + f's2_{i}_{b}.npy')]
    with Pool(3) as p:
        for r in p.imap_unordered(one, todo): print(r, flush=True)
    # both days brought to the same tone where they overlap, then blended over a wide seam; in strips, the whole map does not fit in memory
    from scipy.ndimage import distance_transform_edt, zoom, gaussian_filter, binary_dilation, binary_opening
    M = [[np.load(WORK + f's2_{i}_{b}.npy', mmap_mode='r') for b in (1, 2, 3)] for i in range(len(SCENES))]; EAST, WEST, DAY2 = (0, 1), (2, 3, 4, 5), (6, 7, 8, 9)
    def pick(ids, sl):
        o = None
        for i in ids:
            q = np.stack([M[i][b][sl] for b in range(3)], -1)
            if o is None: o = q
            else: m = ~o.any(-1); o[m] = q[m]
        return o
    f = 8; thin = np.s_[::f, ::f]; e, w, v = (pick(i, thin) for i in (EAST, WEST, DAY2))
    both = w.all(-1) & v.all(-1); t = np.median(w[both].max(-1)) / np.median(v[both].max(-1)); both = e.all(-1) & w.all(-1); k = np.array([np.median(w[both][:, c].astype(float) + 1) / np.median(e[both][:, c].astype(float) + 1) for c in range(3)]); print('tone', t, k, flush=True)
    d = lambda m: np.minimum(distance_transform_edt(np.pad(m, 1, 'edge'))[1:-1, 1:-1], 400); de, dw = d(e.all(-1)), d(w.all(-1)); A = np.where(both, dw / np.maximum(de + dw, 1e-3), w.all(-1)).astype(np.float32)
    out = np.lib.format.open_memmap(WORK + 'sat_new.npy', 'w+', np.uint8, (HH, W, 3)); n = 0; B2 = 640; pad = 64
    for j in range(0, HH, B2):
        a, b = max(0, j - pad), min(HH, j + B2 + pad); sl = np.s_[a:b, :]; west, day2 = pick(WEST, sl), pick(DAY2, sl); g = lambda q: gaussian_filter(q.max(-1).astype(np.float32), 2); p, q = g(west), g(day2) * t
        cloud = binary_dilation(binary_opening((p > q * 1.35 + 34) | (p < q * .55 - 6), iterations=2), iterations=9) & day2.any(-1); m = gaussian_filter(cloud.astype(np.float32), 3)[..., None]; c = np.s_[j - a:min(HH, j + B2) - a]; n += cloud[c].sum()
        west = np.clip(west[c] * (1 - m[c]) + day2[c] * t * m[c], 0, 255); east = pick(EAST, np.s_[j:min(HH, j + B2), :]); rows = (np.arange(j, min(HH, j + B2)) / f).clip(0, A.shape[0] - 1.001); r0 = rows.astype(int); s0 = A[r0] + (A[r0 + 1] - A[r0]) * (rows - r0)[:, None]; cols = (np.arange(W) / f).clip(0, A.shape[1] - 1.001); c0 = cols.astype(int); al = (s0[:, c0] + (s0[:, c0 + 1] - s0[:, c0]) * (cols - c0))
        me, mw = east.any(-1), west.any(-1); al = np.where(me & mw, al, mw)[..., None]; out[j:j + B2] = np.clip(west * al + east * k * (1 - al), 0, 255)
    out.flush(); os.replace(WORK + 'sat_new.npy', WORK + 'sat.npy'); print('clouds', n / HH / W, 'covered', np.load(WORK + 'sat.npy', mmap_mode='r')[thin].any(-1).mean())
