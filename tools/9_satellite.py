"""One clear late summer picture of the whole map from Sentinel-2, 8 m per pixel, saved as WORK/sat.npy.
Contains modified Copernicus Sentinel data 2023. Usage: python3 -I 9_satellite.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
CA = os.path.expanduser('~/.ccr/ca-bundle.crt')
if os.path.exists(CA): os.environ['GDAL_CURL_CA_BUNDLE'] = CA  # behind a proxy with its own certificate
import rasterio, time; from rasterio.warp import reproject, Resampling; from rasterio.transform import Affine; from multiprocessing import Pool
B = '/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/13/'
SCENES = ['S/ED/2023/8/S2B_13SED_20230831_0_L2A', 'T/EE/2023/8/S2B_13TEE_20230831_0_L2A', 'S/CD/2023/9/S2A_13SCD_20230908_0_L2A', 'S/DD/2023/9/S2A_13SDD_20230908_0_L2A', 'T/CE/2023/9/S2A_13TCE_20230908_0_L2A', 'T/DE/2023/9/S2A_13TDE_20230908_0_L2A']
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
    # both days brought to the same tone where they overlap, then blended over a wide seam
    from scipy.ndimage import distance_transform_edt, zoom
    L = [np.stack([np.load(WORK + f's2_{i}_{b}.npy') for b in (1, 2, 3)], -1) for i in range(len(SCENES))]
    east = np.where(L[0].any(-1, keepdims=True), L[0], L[1]); west = np.zeros_like(east)
    for q in L[2:]: west = np.where(west.any(-1, keepdims=True), west, q)
    me, mw = east.all(-1), west.all(-1); both = me & mw; k = [np.median(west[both][::50, c].astype(float) + 1) / np.median(east[both][::50, c].astype(float) + 1) for c in range(3)]; print('tone', k)
    f = 8; d = lambda m: zoom(np.minimum(distance_transform_edt(np.pad(m[::f, ::f], 1, 'edge'))[1:-1, 1:-1], 400).astype(np.float32), f, order=1)[:HH, :W]
    de, dw = d(me), d(mw); a = np.where(both, dw / np.maximum(de + dw, 1e-3), mw)[..., None]; out = np.zeros_like(east)
    for j in range(0, HH, 1024): sl = np.s_[j:j + 1024]; out[sl] = np.clip(west[sl] * a[sl] + east[sl] * np.array(k) * (1 - a[sl]), 0, 255)
    np.save(WORK + 'sat.npy', out); print('covered', out.any(-1).mean())
