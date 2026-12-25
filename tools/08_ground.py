"""Paints the ground: satellite colours without the houses and roads the game draws itself, smoothed like brush strokes, and in towns a mask
of paved ground from the brightness of the laser survey. One file per tile in the out dir, plus WORK/far.npy for the distance.
Usage: python3 -I 08_ground.py <lidar dir> <roof dir> <out dir> [workers] [tile ...]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import pickle, time, shapely, io
import pyarrow.parquet as pq
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from multiprocessing import get_context
C = np.load(WORK + 'C.npy', mmap_mode='r'); H = np.load(WORK + 'H2.npy', mmap_mode='r'); S = np.load(WORK + 'sat.npy', mmap_mode='r')
WIDE = [14.5, 7.5, 13, 12, 11, 9.5, 8.5, 5, 4, 1.7, 3.4, 3, 45, 18, 11]  # road widths of the game
W8, H8 = TX * 256, TZ * 256  # colours: one pixel every 8 m; paved mask: every 4 m
SUN = np.array([math.sin(math.radians(148.5)) * math.cos(math.radians(52)), math.sin(math.radians(52)), -math.cos(math.radians(148.5)) * math.cos(math.radians(52))])  # when the satellite passed: x, up, z
# what each cover class should look like on average, and how strongly it is pulled there
#        grass            conifer          shrub            farm             urban            rock             snow             water            wet              tundra           ski              park             road             dirt             broadleaf        plaza
AIM = [[182, 158, 90], [78, 88, 54], [146, 138, 82], [202, 170, 98], [158, 154, 104], [172, 152, 130], [236, 238, 246], [104, 128, 112], [126, 142, 84], [160, 142, 98], [156, 160, 88], [126, 148, 78], [150, 142, 100], [178, 150, 108], [112, 122, 68], [190, 180, 168]]
PULL = [.75, .8, .7, .7, .85, .6, .8, .8, .7, .6, .7, .7, .8, .6, .8, .8]
AIM = np.array(AIM, np.float32); PULL = np.array(PULL, np.float32); MEAN = None
WATERY = np.array([92, 146, 152], np.float32)

def lines(D, ox, oz, px, x0, x1, extra, kinds):
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for r in ROADS.get((x0 + a, x1 + b), []):
                if r[0] not in kinds or r[1] & 2: continue
                w = max(1, int(round((WIDE[r[0]] + extra(r[0])) / px))); c = (r[3][:, :2] - [ox, oz]) / px
                if c[:, 0].max() < -9 or c[:, 1].max() < -9 or c[:, 0].min() > D.im.size[0] + 9 or c[:, 1].min() > D.im.size[1] + 9: continue
                D.line(c.ravel().tolist(), fill=255, width=w, joint='curve')

def houses(D, ox, oz, px, tx, tz, grow=0):
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            k = by.get((tx + a) * 100 + tz + b)
            if k is None: continue
            B = BOX[k]; X = ox + D.im.size[0] * px; Z = oz + D.im.size[1] * px; k = k[(B[:, 2] > ox) & (B[:, 0] < X) & (B[:, 3] > oz) & (B[:, 1] < Z)]
            for p in shapely.from_wkb(FOOT[k]): D.polygon(((shapely.get_coordinates(p.exterior) - [ox, oz]) / px).ravel().tolist(), fill=255, outline=255, width=1 + grow)

def fill(A, m, sig=(1.2, 2.5, 5, 10, 22, 44)):
    """replaces what the mask hides by what lies around it, from coarse to fine"""
    A = A if A.ndim == 3 else A[..., None]; R = (A * m[..., None]).sum((0, 1)) / max(1e-3, m.sum()) * np.ones_like(A)
    for s in sig[::-1]:
        q = max(1, int(s / 3)); g = lambda v: nd.gaussian_filter(v, s / q, mode='nearest')
        if q > 1: # far smoothing on a smaller picture
            h, w = m.shape; h2, w2 = h // q * q, w // q * q; box = lambda v: v[:h2, :w2].reshape(h2 // q, q, w2 // q, q).mean((1, 3)); w0 = g(box(m)); F = np.stack([g(box(A[..., c] * m)) for c in range(A.shape[2])], -1); up = lambda v: nd.zoom(v, (h / v.shape[0], w / v.shape[1]) + (1,) * (v.ndim - 2), order=1, mode='nearest', grid_mode=True); w0 = up(w0); F = up(F)
        else: w0 = g(m); F = np.stack([g(A[..., c] * m) for c in range(A.shape[2])], -1)
        k = np.clip(w0 * 4, 0, 1)[..., None]; R = R + (F / np.maximum(w0, 1e-4)[..., None] - R) * k
    return R + (A - R) * m[..., None]

def brush(A, r):
    """Kuwahara filter: every pixel takes the calmest of the patches around it, which leaves flat strokes with clear edges"""
    n = r + 1; L = A.mean(-1); u = lambda v: nd.uniform_filter(v, n, mode='nearest'); M = [u(A[..., c]) for c in range(3)]; l1, l2 = u(L), u(L * L); V = np.maximum(l2 - l1 * l1, 0); num = 0; den = 0; d = max(1, r // 2)
    for a, b in ((-1, -1), (-1, 1), (1, -1), (1, 1), (0, -1.4), (0, 1.4), (-1.4, 0), (1.4, 0)):
        o = (int(round(a * d)), int(round(b * d))); t = lambda v: np.roll(v, o, (0, 1)); w = 1 / (3 + t(V)) ** 2; num = num + np.stack([t(m) for m in M], -1) * w[..., None]; den = den + w
    return num / den[..., None]

def lit(ox, oz, n):
    """how bright the sun made each slope in the photo, 1 on flat ground"""
    x = np.clip((ox + (np.arange(n) + .5) * 8) / STEP, 0, GX - 1.01); z = np.clip((oz + (np.arange(n) + .5) * 8) / STEP, 0, GZ - 1.01); i0, i1, j0, j1 = max(0, int(x[0]) - 2), min(GX, int(x[-1]) + 4), max(0, int(z[0]) - 2), min(GZ, int(z[-1]) + 4)
    h = nd.gaussian_filter(np.asarray(H[j0:j1, i0:i1]).astype(np.float32), 1.); gz, gx = np.gradient(h, STEP); q = 1 / np.sqrt(1 + gx * gx + gz * gz); s = (-gx * SUN[0] + SUN[1] - gz * SUN[2]) * q; e = lambda v: nd.map_coordinates(v, np.meshgrid(z - j0, x - i0, indexing='ij'), order=1); return np.clip((e(s) + .32) / (SUN[1] + .32), .42, 1.5), e(q)

def tone(v): v = np.clip(v / 255, 0, 1) ** .62; m = (v * [.3, .55, .15]).sum(-1, keepdims=True); q = np.abs(v - m).max(-1, keepdims=True); return (np.clip(m + (v - m) * (1 + .55 / (1 + q * 5)), 0, 1) * 255).astype(np.float32)

def paved(key):
    """how paved the ground is, every 4 m: 0 lawn, 255 asphalt, from the laser brightness where the survey is dense, from the map elsewhere"""
    tx, tz = key // 100, key % 100; ox, oz = tx * TILE, tz * TILE; f = LD + f'{key}.npz'; n = 1024; seen = np.zeros((512, 512), np.uint8); P = np.zeros((512, 512), np.uint8); st = None
    d = np.load(f) if os.path.exists(f) else {}
    if 'ig' in d:
        ig = d['ig'].astype(np.float32); ng = d['ng']; sh = pickle.load(open(RD + f'{key}.pkl', 'rb'))[1]; im = Image.new('L', (n, n)); D = ImageDraw.Draw(im); lines(D, ox - sh[0], oz - sh[1], 2, tx, tz, lambda k: -4, (3, 4, 5, 6)); on = (np.asarray(im) > 0) & (ng > 0); ok = ng > 0
        if ok.mean() > .2:
            im = Image.new('L', (n, n)); D = ImageDraw.Draw(im); lines(D, ox - sh[0], oz - sh[1], 2, tx, tz, lambda k: 6, range(0, 9)); off = ok & (np.asarray(im) == 0); a = float(np.median(ig[on])) if on.sum() > 1500 else None; b = float(np.percentile(ig[off], 80)) if off.sum() > 4000 else None; st = (a, b)
            if a is None or b is None or b < a * 1.5: a, b = (a or REF[0]), max(b or REF[1], (a or REF[0]) * 2)
            t = a + .30 * (b - a); p = np.clip(.5 + (t - ig) / (b - a) * 1.7, 0, 1); hide = Image.new('L', (n, n)); D = ImageDraw.Draw(hide); lines(D, ox - sh[0], oz - sh[1], 2, tx, tz, lambda k: 5, range(0, 9)); m = (ok & (np.asarray(hide) == 0)).astype(np.float32); hi = nd.binary_dilation(np.where(d['hg'] > 0, (d['top'].astype(np.float32) - d['hg']) / 20, 0) > 1.6); m[hi] = 0  # leaves above weaken the beam
            q = lambda v: v.reshape(512, 2, 512, 2).mean((1, 3)); w = q(m); p = q(p * m) / np.maximum(w, 1e-3); p = fill(p, np.clip(w * 1.5, 0, 1), (1, 2.5, 6))[..., 0]; o = (int(round(sh[1] / 4)), int(round(sh[0] / 4))); P = np.roll(p, o, (0, 1)); P = (np.clip(P, 0, 1) * 255).astype(np.uint8); seen[:] = 1
    im = Image.new('L', (512, 512)); D = ImageDraw.Draw(im)
    for g in LOTS[TREE.query(shapely.box(ox - 40, oz - 40, ox + TILE + 40, oz + TILE + 40))]:
        D.polygon(((shapely.get_coordinates(g.exterior) - [ox, oz]) / 4).ravel().tolist(), fill=255)
        for r in g.interiors: D.polygon(((shapely.get_coordinates(r) - [ox, oz]) / 4).ravel().tolist(), fill=0)
    B = Image.new('L', (560, 560)); D = ImageDraw.Draw(B)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            k = by.get((tx + a) * 100 + tz + b)
            if k is None: continue
            q = BOX[k]; k = k[((q[:, 2] - q[:, 0]) * (q[:, 3] - q[:, 1]) > 600) & (q[:, 2] > ox - 96) & (q[:, 0] < ox + TILE + 96) & (q[:, 3] > oz - 96) & (q[:, 1] < oz + TILE + 96)]
            for p in shapely.from_wkb(FOOT[k]): D.polygon(((shapely.get_coordinates(p.exterior) - [ox - 96, oz - 96]) / 4).ravel().tolist(), fill=255)
    more = nd.gaussian_filter(np.asarray(B).astype(np.float32) / 255, 13)[24:-24, 24:-24]; P = np.clip(P + np.clip((more - .30) * 2.6, 0, 1) * 255, 0, 255)
    v = nd.uniform_filter(np.asarray(S[tz * 256:tz * 256 + 256, tx * 256:tx * 256 + 256]).astype(np.float32), (3, 3, 1)); hi = np.maximum(v.max(-1), 1); leaf = np.clip(((2 * v[..., 1] - v[..., 0] - v[..., 2]) / np.maximum(v.mean(-1), 1) - .15) / .15, 0, 1) + np.clip(((hi - v.min(-1)) / hi - .37) / .08, 0, 1)  # wet and shady ground is dark for the laser too, but the photo shows that it is green
    P = np.maximum((P * (1 - np.clip(nd.zoom(leaf, 2, order=1, mode='nearest', grid_mode=True), 0, 1))).astype(np.uint8), np.asarray(im)); return key, P, bool(seen.any()), st

def job(key):
    tx, tz = key // 100, key % 100; P = 40; n = 256 + 2 * P; ox, oz = tx * TILE - P * 8, tz * TILE - P * 8; jj = np.clip(np.arange(n) + tz * 256 - P, 0, H8 - 1); ii = np.clip(np.arange(n) + tx * 256 - P, 0, W8 - 1); raw = np.asarray(S[jj[0]:jj[-1] + 1, ii[0]:ii[-1] + 1])[jj - jj[0]][:, ii - ii[0]].astype(np.float32)
    L, up = lit(ox, oz, n); A = raw / L[..., None]; T = tone(A)
    # cover classes as soft weights
    cj = np.clip(np.rint((np.arange(n) + .5) / 2 + tz * N - P / 2).astype(int), 0, GZ - 1); ci = np.clip(np.rint((np.arange(n) + .5) / 2 + tx * N - P / 2).astype(int), 0, GX - 1); c = np.asarray(C[cj[0]:cj[-1] + 1, ci[0]:ci[-1] + 1])[cj - cj[0]][:, ci - ci[0]]
    # hidden: what the game draws itself, lakes, and roofs that shine over their edge
    im = Image.new('L', (n * 2, n * 2)); D = ImageDraw.Draw(im); lines(D, ox, oz, 4, tx, tz, lambda k: 16 if k < 3 else 11 if k < 6 else 8 if k < 9 else 5, range(0, 11)); houses(D, ox, oz, 4, tx, tz, 1); cov = np.asarray(im).reshape(n, 2, n, 2).mean((1, 3)) / 255; town = nd.gaussian_filter(np.isin(c, (4, 15)).astype(np.float32), 2.2)
    lum = T.mean(-1); m = np.clip(1.25 - cov * 1.6, 0, 1).astype(np.float32); lake = c == 7; m[nd.binary_dilation(lake)] = 0; built = np.clip(town * 1.5 + nd.gaussian_filter((cov > .3).astype(np.float32), 5) * 6, 0, 1); m *= 1 - np.clip((lum - 172) / 26, 0, 1) * built; m *= 1 - np.clip((52 - lum) / 14, 0, 1) * built
    far = brush(T, 2); G = fill(T, m) if m.min() < .99 else T; G = brush(G, 3)
    # pulled towards the colours of the game, class by class
    u = np.unique(c); W = np.stack([nd.gaussian_filter((c == k).astype(np.float32), 1.8) for k in u], -1); W /= W.sum(-1, keepdims=True); sh = (W[..., None] * ((AIM[u] - MEAN[u]) * PULL[u][:, None])).sum(2); G = G + sh
    # lawns in town: the satellite only says how green the block is
    g = nd.gaussian_filter(np.clip(((2 * G[..., 1] - G[..., 0] - G[..., 2]) - 8) / 46, 0, 1), 2.5)[..., None]; lawn = np.array([186, 170, 108], np.float32) * (1 - g) + np.array([124, 150, 78], np.float32) * g; k = (np.clip(town * 1.3, 0, 1) * .62)[..., None]; G = G + (lawn * (.86 + .14 * G.mean(-1, keepdims=True) / 140) - G) * k
    hi = (np.maximum(G.max(-1), 1) / 232)[..., None]; G = np.where(hi > 1, G / hi, G); G = np.clip(G, 26, 240)
    F = far + sh * (1 - np.clip(town, 0, 1))[..., None] * .8; F = np.clip(F, 22, 236); w = nd.gaussian_filter(lake.astype(np.float32), .8)[..., None]; F = F + (WATERY - F) * np.clip(w * 1.4 - .2, 0, 1)
    q = P - 2; K = G[q - 1:q + 260, q - 1:q + 260]; K = (K[1:, 1:] + K[:-1, 1:] + K[1:, :-1] + K[:-1, :-1]) / 4  # corners of the 8 m grid, from two before the tile to one after it
    out = dict(rgb=np.rint(K).clip(0, 255).astype(np.uint8), far=np.rint(F[P:-P, P:-P]).astype(np.uint8))
    # signed distance to the edge of paved ground, 4 m grid, corners again
    Q = 40; r0, r1, s0, s1 = tz * 512 - Q, (tz + 1) * 512 + Q, tx * 512 - Q, (tx + 1) * 512 + Q; a = np.clip(np.arange(r0, r1), 0, TZ * 512 - 1); b = np.clip(np.arange(s0, s1), 0, TX * 512 - 1); v = np.asarray(PV[a[0]:a[-1] + 1, b[0]:b[-1] + 1])[a - a[0]][:, b - b[0]].astype(np.float32) / 255
    if v.max() > .5:
        v = nd.gaussian_filter(v, .8) > .5; v &= nd.binary_dilation(nd.distance_transform_edt(v) > 1.7, iterations=3); lab, k = nd.label(v); z = nd.sum(v, lab, range(k + 1)); v = v & (z[lab] >= 30); lab, k = nd.label(~v); z = nd.sum(~v, lab, range(k + 1)); v = v | (~v & (z[lab] < 14)); sd = nd.distance_transform_edt(v) - nd.distance_transform_edt(~v); sd = np.where(sd > 0, sd - .5, sd + .5) * 4; sd = nd.gaussian_filter(sd, 1.); q = Q - 1; K = sd[q - 1:q + 515, q - 1:q + 515]; K = (K[1:, 1:] + K[:-1, 1:] + K[1:, :-1] + K[:-1, :-1]) / 4
        if K.max() > 0: out['pave'] = np.clip(np.rint(K * 8 + 128), 0, 255).astype(np.uint8) # 515 x 515, 128 is the edge, eight steps are a metre
    np.savez(OD + f'{key}.npz', **out); return key

if __name__ == '__main__':
    LD, RD, OD = sys.argv[1:4]; nw = int(sys.argv[4]) if len(sys.argv) > 4 else 4; only = list(map(int, sys.argv[5:])); os.makedirs(OD, exist_ok=True); t0 = time.time(); say = lambda *a: print('%4.0fs' % (time.time() - t0), *a, flush=True); ctx = get_context('fork')
    ROADS = pickle.load(open(WORK + 'roads.pkl', 'rb')); tl, FOOT, _ = pickle.load(open(RD + 'foot.pkl', 'rb')); BOX = shapely.bounds(shapely.from_wkb(FOOT)); o = np.argsort(tl, kind='stable'); k, s = np.unique(tl[o], return_index=True); by = dict(zip(k.tolist(), np.split(o, s[1:])))
    t = pq.read_table(RAW + 'infra.parquet', columns=['class', 'geometry']).to_pandas(); g = shapely.from_wkb(t.geometry[t['class'].isin(['parking', 'apron', 'pedestrian'])].values); g = shapely.get_parts(g[shapely.get_type_id(g) >= 3]); g = g[shapely.get_type_id(g) == 3]; LOTS = shapely.transform(g, lambda c: np.column_stack(to_xz(c[:, 0], c[:, 1]))); TREE = shapely.STRtree(LOTS); say('read', len(LOTS), 'lots')
    a = tone(np.asarray(S[4:-4:16, 4:-4:16]).astype(np.float32)); c = np.asarray(C[2:-3:8, 2:-3:8])[:a.shape[0], :a.shape[1]]; a = a[:c.shape[0], :c.shape[1]]; MEAN = np.stack([a[c == i].mean(0) if (c == i).sum() > 20 else AIM[i] for i in range(16)]).astype(np.float32)
    keys = only or [x * 100 + z for x in range(TX) for z in range(TZ)]; near = sorted({(k // 100 + a) * 100 + k % 100 + b for k in keys for a in (-1, 0, 1) for b in (-1, 0, 1) if 0 <= k // 100 + a < TX and 0 <= k % 100 + b < TZ}); f = WORK + 'paved.npy'; REF = (26., 90.)
    if not only or not os.path.exists(f): PV = np.lib.format.open_memmap(f, 'w+', np.uint8, (TZ * 512, TX * 512))
    else: PV = np.load(f, mmap_mode='r+')
    with ctx.Pool(nw) as p: st = []; [(PV.__setitem__(np.s_[k % 100 * 512:k % 100 * 512 + 512, k // 100 * 512:k // 100 * 512 + 512], P), st.append(q)) for k, P, seen, q in p.imap_unordered(paved, near, 4)]
    PV.flush(); q = np.array([v for v in st if v and v[0] and v[1]], float); say('paved', len(st), 'asphalt and lawn brightness', np.percentile(q, [10, 50, 90], 0).round(1).tolist() if len(q) else '')
    with ctx.Pool(nw) as p:
        for i, k in enumerate(p.imap_unordered(job, keys, 4)):
            if i % 400 == 399: say(i + 1, len(keys))
    if not only:
        F = np.zeros((H8, W8, 3), np.uint8)
        for k in keys: F[k % 100 * 256:k % 100 * 256 + 256, k // 100 * 256:k // 100 * 256 + 256] = np.load(OD + f'{k}.npz')['far']
        Image.fromarray(F).resize((4096, 1792), Image.BOX).save(WORK + 'far.png'); say('far picture')
    say('done')
