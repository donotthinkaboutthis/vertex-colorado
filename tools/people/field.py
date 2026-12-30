# Dresses Johnny like his arms in first person (tools/models/hands.py): an olive field shirt with long sleeves and tan gloves. Run once after pack.py: field.py in.webp out.webp
import sys, numpy as np
from PIL import Image, ImageFilter
im = Image.open(sys.argv[1]).convert('RGBA'); a = np.asarray(im).astype('f4') / 255; al = a[..., 3:]; a = a[..., :3].copy(); H, W, _ = a.shape; y, x = np.mgrid[0:H, 0:W]; x = x / W; y = y / H; l = a.mean(-1); sat = a.max(-1) - a.min(-1)
low = np.asarray(Image.fromarray((l * 255).astype('u1')).filter(ImageFilter.GaussianBlur(26))).astype('f4') / 255; ink = l > .10
side = ((x < .2925) | (x > .7075)) & (y > .245) & (y < .594); OL, TAN = np.array([.412, .439, .310]), np.array([.616, .518, .384]); OUT = a.copy()
def dye(m, c, k): m = m[..., None]; global OUT; s = np.clip(1 + (l - low) * k, .6, 1.3)[..., None]; OUT = np.where(m, np.clip(c * s, 0, 1), OUT)
fold = 1 + .10 * np.sin(y * 420 + 2.2 * np.sin(x * 40)) * np.sin(x * 55 + 1); dye(side & ink & (y < .474), OL * .98, 1.6); OUT = np.where((side & ink & (y < .474))[..., None], OUT * fold[..., None], OUT); dye(side & ink & (y >= .474) & (y < .490), OL * .74, .6); dye(side & ink & (y >= .490) & (y < .503), np.array([.21, .22, .19]), .4); dye(side & ink & (y >= .503), TAN, 2.2)
dye((x > .29) & (x < .71) & (y < .594) & (l > .42) & (sat < .24), OL, 1.4)
Image.fromarray((np.dstack([OUT, al]) * 255 + .5).astype('u1'), 'RGBA').save(sys.argv[2], quality=86, method=6)
