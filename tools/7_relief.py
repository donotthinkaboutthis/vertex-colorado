"""The painted map with shaded relief (64 m per pixel), used by the full map and the minimap."""
from common import *
from PIL import Image
H = np.load(WORK + 'H2.npy').astype(np.float32); h, w = TZ * N, TX * N; H = H[:h + 1, :w + 1]; f = lambda a: a.reshape(h // 4, 4, w // 4, 4, -1).mean((1, 3))
c = np.asarray(Image.open(WORK + 'far.png').resize((w // 4, h // 4), Image.LANCZOS)).astype(np.float32); m = c.mean(-1, keepdims=True); c = (m + (c - m) * .9) * .80 + 58  # lighter, so that names and lines stay easy to read
gx = H[:h, 1:] - H[:h, :w]; gz = H[1:, :w] - H[:h, :w]; s = f(np.clip(.98 + (gx + gz) / STEP * .95, .5, 1.3)[..., None])
snow = f(np.clip((H[:h, :w] - 3750) / 350, 0, 1)[..., None]); c = c + (np.array([244, 246, 252], np.float32) - c) * snow * .8
im = np.clip(c * s, 0, 255).astype(np.uint8); Image.fromarray(im).save(OUT + '/relief.webp', quality=86, method=6); print(im.shape, os.path.getsize(OUT + '/relief.webp'))
