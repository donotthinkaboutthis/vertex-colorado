# Packs what extract.py read into public/people: one gzip file with meshes and motion, plus picture atlases.
# python -I pack.py <dir with npz> <Rocketbox/Assets/Avatars> <public/people>
import sys, glob, json, gzip, numpy as np, meshoptimizer as mo
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter
SRC, TEX, OUT = sys.argv[1:4]
from ctypes import POINTER, c_uint, c_float, c_size_t, c_ubyte
from meshoptimizer import simplifier as _s
_s.lib.meshopt_simplifyWithAttributes.argtypes = [POINTER(c_uint), POINTER(c_uint), c_size_t, POINTER(c_float), c_size_t, c_size_t, POINTER(c_float), c_size_t, POINTER(c_float), c_size_t, POINTER(c_ubyte), c_size_t, c_float, c_uint, POINTER(c_float)]
_s.lib.meshopt_simplifyWithAttributes.restype = c_size_t
CAST = ['Police_Male_06', 'Sports_Male_01', 'Medical_Male_02', 'Medical_Female_03', 'Male_Adult_01', 'Male_Adult_02', 'Male_Adult_04', 'Male_Adult_06', 'Male_Adult_09', 'Male_Adult_12', 'Male_Adult_18', 'Business_Male_02', 'Wood_Male_01', 'Female_Adult_01', 'Female_Adult_03', 'Female_Adult_08', 'Female_Adult_14', 'Female_Adult_15', 'Female_Adult_17', 'Business_Female_01']
BOX = [(0, 0, 1, .59375), (0, .59375, .59375, .40625), (.59375, .59375, .40625, .40625)]  # where body, head and hair go in the atlas
PAR = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 3, 10, 11, 12, 0, 14, 15, 16, 0, 18, 19, 20]
for s in range(2):
    for f in range(5): b = 22 + s * 15 + f * 3; PAR += [9 if s == 0 else 13, b, b + 1]
blob = bytearray(); head = {'cast': [], 'clips': {}, 'par': PAR}
def add(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return [o, a.size]
qc = lambda q: q * np.array([-1, -1, -1, 1], q.dtype)
def qm(a, b):
    x1, y1, z1, w1 = np.moveaxis(a, -1, 0); x2, y2, z2, w2 = np.moveaxis(b, -1, 0)
    return np.stack([w1*x2 + x1*w2 + y1*z2 - z1*y2, w1*y2 - x1*z2 + y1*w2 + z1*x2, w1*z2 + x1*y2 - y1*x2 + z1*w2, w1*w2 - x1*x2 - y1*y2 - z1*z2], -1)
qv = lambda q, v: qm(qm(q, np.concatenate([v, np.zeros_like(v[..., :1])], -1)), qc(q))[..., :3]
def local(q): return np.stack([q[..., b, :] if p < 0 else qm(qc(q[..., p, :]), q[..., b, :]) for b, p in enumerate(PAR)], -2)
def smooth(q): # neighbours in time on the same half of the sphere
    for i in range(1, len(q)): s = np.sum(q[i] * q[i - 1], -1, keepdims=True) < 0; q[i] = np.where(s, -q[i], q[i])
    return q
def mesh(name, k):
    d = np.load(f'{SRC}/{name}.npz'); p, n, t, s, j, w = (d[x] for x in 'pntsjw'); t = t.copy(); t[:, 1] = 1 - t[:, 1]
    for i in range(3): m = s == i; b = BOX[i]; e = .002; t[m] = np.clip(t[m], e, 1 - e) * [b[2], b[3]] + [b[0], b[1]]
    full = k == 0; j = j if full else np.where(j > 21, np.where(j < 37, 9, 13), j)
    if k == 1: # the alien body: a long skull, thin waist, long arms and claws are made in the game
        pass
    W = np.round(w * 255).astype(int); W[:, 0] += 255 - W.sum(1)
    V = np.zeros(len(p), np.dtype([('p', 'i2', 4), ('n', 'i1', 4), ('t', 'u2', 2), ('j', 'u1', 4), ('w', 'u1', 4)]))
    V['p'][:, :3] = np.round(p * 16000); V['p'][:, 3] = s; V['n'][:, :3] = np.round(n * 127); V['t'] = np.round(t * 65535); V['j'] = j; V['w'] = np.clip(W, 0, 255)
    u, ix = np.unique(V, return_inverse=True); ix = ix.astype('u4'); P = (u['p'][:, :3] / 16000).astype('f4'); A = np.concatenate([u['n'][:, :3] / 127, u['t'] / 65535 * 2], 1).astype('f4'); lods = [ix]
    if not full:
        for tri in (3200, 1100, 330):
            o = np.zeros(len(ix), 'u4'); c = mo.simplify_with_attributes(o, ix, np.ascontiguousarray(P), np.ascontiguousarray(A), np.array([.25] * 3 + [.5] * 2, 'f4'), target_index_count=tri * 3, target_error=.3); o = o[:c].copy()
            if c > tri * 4.2: # give up the seams of the clothes: from this far nobody sees them
                o = np.zeros(len(ix), 'u4'); c = mo.simplify_sloppy(o, ix, np.ascontiguousarray(P), target_index_count=tri * 3, target_error=.5); o = o[:c].copy()
            lods.append(o)
    order = np.zeros(len(u), 'u4'); seen = np.full(len(u), -1); c = 0
    for l in lods[::-1]: # few used vertices first, so that far away people read little memory
        for v in l:
            if seen[v] < 0: seen[v] = c; order[c] = v; c += 1
    u = u[order[:c]]; lods = [seen[l].astype('u2') for l in lods]; R = d['rq']; Q = d['rp']
    head['cast'].append({'name': name, 'f': name.find('Female') >= 0, 'v': add(u), 'n': len(u), 'lod': [add(l) for l in lods], 'rq': add(R.astype('f4')), 'rp': add(Q.astype('f4'))}); print(name, len(u), [len(l) // 3 for l in lods])
def clip(f):
    name = f.split('/c_')[-1][:-4]; d = np.load(f); q = local(d['q'].astype('f8')); p = d['p'][:, 0].astype('f8'); W = d['p'].astype('f8'); n = len(q); dur = float(d['dur']); fps = (n - 1) / dur; q = smooth(q); sp = 0
    if any(name.lstrip('f').startswith(x) for x in ('walk', 'run', 'stroll', 'hurt')): # take the travel out, start with the left foot forward
        go = p[-1] - p[0]; sp = float(np.hypot(go[0], go[2]) / dur); p = p - np.outer(np.arange(n) / (n - 1), [go[0], 0, go[2]]); q = q[:-1]; p = p[:-1]; k = int(np.argmin((W[:, 16] - W[:, 0])[:-1, 2])); q = smooth(np.roll(q, -k, 0)); p = np.roll(p, -k, 0)
    elif not name.startswith('turn') and name not in ('crouchin', 'crouchout'):
        q = q[:-1]; p = p[:-1]; m = int(9 * fps); b = int(.6 * fps)
        if len(q) > m + b: # cut long ones short and fade the end into the start
            a = np.linspace(0, 1, b)[:, None, None]; s = np.sign(np.sum(q[:b] * q[m:m + b], -1, keepdims=True)); h = q[m:m + b] * s * (1 - a) + q[:b] * a; q = np.concatenate([h / np.linalg.norm(h, axis=-1, keepdims=True), q[b:m]]); p = np.concatenate([p[m:m + b] * (1 - a[:, 0]) + p[:b] * a[:, 0], p[b:m]]); q = smooth(q)
    head['clips'][name] = {'n': len(q), 'fps': round(fps, 3), 'v': round(sp, 3), 'q': add(np.round(q[:, :22] * 32767).astype('i2')), 'p': add(np.round(p * 8192).astype('i2'))}
    if name in ('idle',): head['fingers'] = add(q[0, 22:].astype('f4'))
def find(name, kind, i):
    part = ('body', 'head', 'opacity')[i]; g = [x for x in glob.glob(f'{TEX}/*/{name}/Textures/*_{part}_{kind}*.tga') if 'wrinkle' not in x]; return Image.open(sorted(g)[0]) if g else None
def johnny(i, im): # leather vest, cream shirt, blue jeans and dark green gloves
    a = np.asarray(im.convert('RGB')).astype('f4') / 255; H, W, _ = a.shape; y, x = np.mgrid[0:H, 0:W]; x = x / W; y = y / H; l = a.mean(-1, keepdims=True); sat = a.max(-1, keepdims=True) - a.min(-1, keepdims=True)
    if i == 0:
        def patch(x0, y0, x1, y1, sx, sy): X0, Y0, X1, Y1 = [int(v * W) for v in (x0, y0, x1, y1)]; SX, SY = int(sx * W), int(sy * H); a[Y0:Y1, X0:X1] = a[SY:SY + Y1 - Y0, SX:SX + X1 - X0]
        patch(.440, .315, .562, .358, .440, .398); patch(.440, .575, .562, .628, .440, .672); patch(.150, .0, .205, .062, .055, .0); l = a.mean(-1, keepdims=True); sat = a.max(-1, keepdims=True) - a.min(-1, keepdims=True)
        arm = ((y > .43) & (y < .612) & ((x < .30) | (x > .70)))[..., None]; mid = ((x > .29) & (x < .71))[..., None]; white = np.clip((l - .26) / .2, 0, 1) * np.clip((.2 - sat) / .08, 0, 1) * (arm | mid)
        a = a * (1 - white) + white * (l ** 1.15) * np.array([.97, .91, .78]); vest = mid * (1 - white); a = a * (1 - vest) + vest * (l * 1.9 + .17) * np.array([1.05, .72, .42])
        jean = ((y < .425) & ((x < .30) | (x > .73)))[..., None]; a = np.where(jean, a * np.array([1.15, 1.35, 1.6]) + .02, a)
        hand = np.clip((y - .815) / .012, 0, 1)[..., None] * (((x < .245) | (x > .755)))[..., None]; g = np.clip((l - .45) * .55 + .13, .03, .4); a = a * (1 - hand) + hand * (g * 1.5 + .07) * np.array([.62, .70, .58])
    if i == 1:
        r = np.random.RandomState(3).rand(H, W); n = np.asarray(Image.fromarray((r * 255).astype('u1')).filter(ImageFilter.GaussianBlur(H / 1400))).astype('f4') / 255; n = np.clip((n - n.mean()) / n.std() * .25 + .55, 0, 1); cx = np.abs(x - .5)
        jaw = np.clip((y - (.40 - .25 * np.clip(cx - .10, 0, .15))) / .05, 0, 1) * np.clip((.555 - .35 * cx - y) / .05, 0, 1) * np.clip((.235 - cx) / .03, 0, 1); lip = np.clip(1 - np.hypot((x - .5) / .055, (y - .408) / .022), 0, 1) > 0; st = (jaw * ~lip * (.25 + .55 * n))[..., None] * .22; a = a * (1 - st) + st * np.array([.16, .12, .10])
        skin = (sat[..., 0] > .12) & (y < .72); a = np.where(skin[..., None], np.clip(a * np.array([1.0, .95, .90]), 0, 1), a)
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1'))
def suit(im): # ski suits: the blue is dyed later, badges and letters go
    a = np.asarray(im.convert('RGB')).astype('f4') / 255; H, W, _ = a.shape; L = lambda v: int(v * W)
    for x0, y0, x1, y1, sx, sy in ((.39, .275, .60, .345, .39, .20), (.55, .475, .605, .555, .37, .475), (.84, .505, .89, .575, .775, .505)): a[L(y0):L(y1), L(x0):L(x1)] = a[L(sy):L(sy) + L(y1) - L(y0), L(sx):L(sx) + L(x1) - L(x0)]
    return Image.fromarray((a * 255).astype('u1'))
def paint(im, r, c, sat=1.22): # photo to brush: flat patches of colour with clean edges, a little richer
    import cv2; im = im.convert('RGBA'); a = np.asarray(im)[..., :3][..., ::-1].copy(); al = np.asarray(im)[..., 3]
    if al.min() < 128: a[al < 60] = a[al > 128].mean(0) # hair: no foreign colour around the strands
    a = cv2.pyrMeanShiftFiltering(a, r, c, maxLevel=1); a = cv2.medianBlur(a, 5); h = cv2.cvtColor(a.astype('f4') / 255, cv2.COLOR_BGR2HSV); h[..., 1] = np.clip(h[..., 1] * sat, 0, 1); h[..., 2] = np.clip(h[..., 2] * 1.10 + .02, 0, 1); a = cv2.cvtColor(h, cv2.COLOR_HSV2RGB); return Image.fromarray(np.dstack([(a * 255).astype('u1'), al]))
def atlas(k):
    name = CAST[k]; S = 2048 if k == 0 else 1024; o = Image.new('RGBA', (S, S), (0, 0, 0, 0)); N = Image.new('RGB', (S // 2, S // 2), (128, 128, 0))
    for i in range(3):
        c = find(name, 'color', i); b = BOX[i]
        if c is None: continue
        if k == 0: c = johnny(i, c)
        if k in (2, 3) and i == 0: c = suit(c)
        w, h = round(b[2] * S), round(b[3] * S); c = c.convert('RGBA').resize((w, h), Image.LANCZOS); e = 2 if k == 0 else 1; o.paste(paint(c, [9, 5, 7][i] * e, [26, 15, 26][i], [1.25, 1.12, 1.2][i]), (round(b[0] * S), round(b[1] * S))); n = find(name, 'normal', i); s = find(name, 'specular', i); z = (w // 2, h // 2); n = n and n.filter(ImageFilter.GaussianBlur(5)); n = (n or Image.new('RGB', (8, 8), (128, 128, 255))).convert('RGB').resize(z, Image.LANCZOS); s = (s or Image.new('RGB', (8, 8), (50, 50, 50))).convert('L').resize(z, Image.LANCZOS); r, g, _ = n.split(); N.paste(Image.merge('RGB', (r, g, s)), (round(b[0] * S) // 2, round(b[1] * S) // 2))
    o.save(f'{OUT}/{k}.webp', exact=True, quality=88 if k == 0 else 86, method=5, alpha_quality=60); N.save(f'{OUT}/{k}n.webp', quality=82 if k == 0 else 74, method=5)
if __name__ == '__main__':
    for k, n in enumerate(CAST): mesh(n, k)
    for f in sorted(glob.glob(f'{SRC}/c_*.npz')): clip(f)
    h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); raw = np.array([len(h)], 'u4').tobytes() + h + bytes(blob); z = gzip.compress(raw, 9); open(f'{OUT}/people.bin', 'wb').write(z); print('people.bin', len(raw), len(z))
    if 'nopic' not in sys.argv:
        with ThreadPoolExecutor(4) as e: list(e.map(atlas, [int(x) for x in sys.argv[4].split(',')] if len(sys.argv) > 4 else range(len(CAST))))
