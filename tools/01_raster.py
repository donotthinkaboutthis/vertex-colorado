"""Elevation (AWS Terrain Tiles, z13) and land cover (ESA WorldCover 2021) onto one 16 m grid."""
from common import *
from PIL import Image
import rasterio
from scipy.ndimage import map_coordinates, median_filter
Z = 13
xs = np.arange(GX) * STEP; zs = np.arange(GZ) * STEP
lon, _ = to_ll(xs, 0); _, lat = to_ll(0, zs)
n = 2 ** Z * 256
px = (lon + 180) / 360 * n
py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
tx0, tx1, ty0, ty1 = 1673, 1716, 3102, 3121
print('need', px[0]/256, px[-1]/256, py[0]/256, py[-1]/256)
M = np.zeros(((ty1-ty0+1)*256, (tx1-tx0+1)*256), np.float32)
for x in range(tx0, tx1+1):
    for y in range(ty0, ty1+1):
        a = np.asarray(Image.open(f'{RAW}dem13/{x}_{y}.png').convert('RGB')).astype(np.float32)
        M[(y-ty0)*256:(y-ty0+1)*256, (x-tx0)*256:(x-tx0+1)*256] = a[..., 0]*256 + a[..., 1] + a[..., 2]/256 - 32768
H = np.empty((GZ, GX), np.float32)
cx = px - tx0*256 - .5
for i in range(0, GZ, 256):
    cy = py[i:i+256] - ty0*256 - .5
    H[i:i+256] = map_coordinates(M, np.meshgrid(cy, cx, indexing='ij'), order=1, mode='nearest')
spike = np.abs(H - median_filter(H, 5)) > 60
print('range', H.min(), H.max(), 'spikes', spike.sum())
np.save(WORK+'H.npy', H)
C = np.zeros((GZ, GX), np.uint8)
for t in ('N39W108', 'N39W105'):
    with rasterio.open(f'{RAW}wc/ESA_WorldCover_10m_2021_v200_{t}_Map.tif') as d:
        b = d.bounds; m = (lon >= b.left) & (lon < b.right)
        r0 = int((b.top - lat[0]) / d.res[0]) - 2; r1 = int((b.top - lat[-1]) / d.res[0]) + 2
        a = d.read(1, window=((r0, r1), (0, d.width)))
        c = ((lon[m] - b.left) / d.res[0]).astype(int); r = ((b.top - lat) / d.res[0]).astype(int) - r0
        C[:, m] = a[np.ix_(r, c)]
print(np.unique(C, return_counts=True))
np.save(WORK+'WC.npy', C)
