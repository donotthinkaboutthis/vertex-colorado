"""Shaded relief picture of the whole map (64 m per pixel), used by the full map and the minimap."""
from common import *
from PIL import Image
H = np.load(WORK + 'H2.npy').astype(np.float32); C = np.load(WORK + 'C.npy')
P = np.array([[196, 178, 112], [84, 116, 84], [170, 164, 108], [212, 186, 122], [186, 174, 160], [158, 146, 142], [240, 242, 248], [84, 172, 182], [140, 160, 110], [178, 166, 124], [212, 210, 170], [142, 170, 98], [120, 104, 104], [186, 156, 120], [124, 146, 92], [200, 190, 176]], np.float32)
h, w = TZ * N, TX * N; H = H[:h + 1, :w + 1]; c = P[C[:h, :w]]
gx = H[:h, 1:] - H[:h, :w]; gz = H[1:, :w] - H[:h, :w]; s = np.clip(.98 + (gx + gz) / STEP * .95, .5, 1.3)
snow = np.clip((H[:h, :w] - 3650) / 350, 0, 1)[..., None]; c = (c + (np.array([244, 246, 252], np.float32) - c) * snow)
f = lambda a: a.reshape(h // 4, 4, w // 4, 4, -1).mean((1, 3))
im = np.clip(f(c) * f(s[..., None]), 0, 255).astype(np.uint8); Image.fromarray(im).save(OUT + '/relief.webp', quality=86, method=6); print(im.shape, os.path.getsize(OUT + '/relief.webp'))
