"""Turns the lidar points of every footprint into clean parts: pitched boxes for houses, stacked outlines for flat buildings.
Usage: python3 -I 8_roofs.py <lidar dir> <out dir> [workers] [tile ...]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import shapely, time, traceback, roofit as rf
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import Delaunay
from scipy.interpolate import LinearNDInterpolator
from rasterio.features import shapes, rasterize
from rasterio.transform import Affine
from multiprocessing import get_context
SHIFT = (-.9, -.6)  # lidar (NAD83) to map (WGS84)
M = 76

def angle(c):
    d = np.diff(c, axis=0); L = np.hypot(*d.T); a = np.arctan2(d[:, 1], d[:, 0]); return np.angle((L * np.exp(4j * a)).sum()) / 4

def labels(rings):
    S = (TILE + 2 * M) * 2; lab = Image.new('I', (S, S), 0); d = ImageDraw.Draw(lab)
    for i in np.argsort([-len(r) for r in rings], kind='stable'): d.polygon(((rings[i] + M) * 2).ravel().tolist(), fill=int(i) + 1)
    return np.asarray(lab)

def shift(lab, x, z, high):
    """how far the survey sits from the drawn footprints in this tile"""
    k = np.flatnonzero(high); k = k[::max(1, len(k) // 150000)]; x = x[k]; z = z[k]; S = lab.shape[0]; best = (-1, 0, 0)
    if len(k) < 20000: return SHIFT
    for dz in np.arange(-1.8, 1.3, .3):
        for dx in np.arange(-2.1, 1.3, .3):
            n = np.count_nonzero(lab[np.clip((z + dz + M) * 2, 0, S - 1).astype(int), np.clip((x + dx + M) * 2, 0, S - 1).astype(int)]) - 40 * np.hypot(dx - SHIFT[0], dz - SHIFT[1])
            if n > best[0]: best = (n, dx, dz)
    return (best[1] + SHIFT[0]) / 2, (best[2] + SHIFT[1]) / 2

# ---- flat roofs: one outline per height -----------------------------------------
def rectify(ring, tol):
    """squares up an outline that was traced around grid cells"""
    c = shapely.get_coordinates(shapely.simplify(shapely.linearrings(ring), tol))[:-1]; n = len(c)
    if n < 4: return None
    d = np.roll(c, -1, 0) - c; k = np.where(np.abs(d[:, 0]) > 2.2 * np.abs(d[:, 1]), 0, np.where(np.abs(d[:, 1]) > 2.2 * np.abs(d[:, 0]), 1, 2)); E = []
    for i in range(n):
        L = np.hypot(*d[i]); m = (c[i] + d[i] / 2)
        if k[i] == 2: E.append([2, L, c[i], c[i] + d[i]]); continue
        v = m[1 - k[i]]
        if E and E[-1][0] == k[i]: E[-1][2] = (E[-1][2] * E[-1][1] + v * L) / (E[-1][1] + L); E[-1][1] += L
        else: E.append([k[i], L, v, None])
    if len(E) > 2 and E[0][0] == E[-1][0] != 2: a = E.pop(); E[0][2] = (E[0][2] * E[0][1] + a[2] * a[1]) / (E[0][1] + a[1]); E[0][1] += a[1]
    n = len(E); out = []
    if n < 4: return None
    line = lambda e: (np.array([0, e[2]]), np.array([1., 0])) if e[0] == 0 else (np.array([e[2], 0]), np.array([0, 1.])) if e[0] == 1 else (e[2], e[3] - e[2])
    for i in range(n):
        (p, u), (q, v) = line(E[i - 1]), line(E[i]); D = u[0] * v[1] - u[1] * v[0]
        if abs(D) < .15 * np.hypot(*u) * np.hypot(*v): out.append(E[i][2] if E[i][0] == 2 else E[i - 1][3] if E[i - 1][0] == 2 else None); continue
        w = q - p; out.append(p + u * (w[0] * v[1] - w[1] * v[0]) / D)
    out = [o for o in out if o is not None]
    if len(out) < 4: return None
    g = shapely.polygons(np.array(out)); return g if g.is_valid and g.area > 4 else None

def levels(H, C, W, own, s, ring, A):
    """[(outline, height, underside)] from the lowest roof to the highest"""
    foot = shapely.polygons(ring); core = (C == 2) & (W > .99)
    if core.sum() < 5: core = C == 2
    fill = H[tuple(nd.distance_transform_edt(~core, return_distances=False, return_indices=True))]; v = nd.median_filter(fill, 3); q = np.sort(v[core]); top = q[int(len(q) * .9)]; gap = max(1.7, .055 * top); need = max(22 / (s * s), .04 * len(q)); L = []
    while len(q) >= need and len(L) < 6:
        n = np.searchsorted(q, q + gap, 'right') - np.arange(len(q)); i = int(n.argmax())
        if n[i] < need * .8 and L: break
        l = float(np.median(q[i:i + n[i]])); L.append(l); q = q[np.abs(q - l) > gap]
    L = sorted(L) or [float(np.median(v[core]))]; base = shapely.simplify(foot, .8); base = base if base.is_valid and base.geom_type == 'Polygon' else foot
    if len(L) == 1: return [(base, L[0], 0.)]
    lab = np.abs(v[..., None] - np.array(L)).argmin(-1); inner = nd.distance_transform_edt(own == 2) * s > 1.3
    if inner.sum() > 8: lab = lab[tuple(nd.distance_transform_edt(~inner, return_distances=False, return_indices=True))]
    for _ in range(2): lab = np.stack([nd.uniform_filter((lab == k).astype(np.float32), 3, mode='nearest') for k in range(len(L))]).argmax(0)
    inn = own == 2; small = max(18 / (s * s), .02 * inn.sum()); out = [(base, L[0], 0.)]; edge = foot.exterior; T = Affine(s, 0, 0, 0, s, 0)
    for k in range(1, len(L)):
        m = lab >= k; c, n = nd.label(m); a = nd.sum(inn, c, range(1, n + 1))
        for j in range(n):
            if a[j] < small: lab[c == j + 1] = k - 1
        m = lab >= k; c, n = nd.label(~m); a = nd.sum(inn, c, range(1, n + 1))
        for j in range(n):
            if 0 < a[j] < small: lab[c == j + 1] = k
        m = lab >= k
        if not (m & inn).any(): continue
        if k == 1 and (~m & inn).sum() < small: out[0] = (base, L[1], 0.); continue
        for g, val in shapes(m.astype(np.uint8), mask=m, transform=T):
            p = rectify(np.array(g['coordinates'][0]), s * 1.3)
            if p is None: continue
            p = shapely.intersection(p, foot.buffer(.02, join_style='mitre')).buffer(-.8, join_style='mitre').buffer(.8, join_style='mitre')
            for o in (p.geoms if p.geom_type == 'MultiPolygon' else [p]):
                if o.is_empty or o.area < 14: continue
                o = shapely.simplify(shapely.polygons(o.exterior), .5)
                if not o.is_valid or o.geom_type != 'Polygon' or o.area < 14: continue
                rim = o.exterior.intersection(edge.buffer(.25)).length / o.exterior.length; lo = 0. if rim > .12 else L[k - 1]
                if lo == 0: o = o.buffer(.07, join_style='mitre', mitre_limit=2)
                out.append((o, L[k], lo))
    return out

# ---- domes, bowls and odd shapes: a mesh pinned to the outline ----------------------
def mesh(H, C, W, own, s, ring, A, bowl):
    '''outline with heights, inner points and triangles, or None when the survey is too rough for it'''
    foot = shapely.polygons(ring); inn = own == 2; core = inn & (W > .99) & (H > -5); G = H[tuple(nd.distance_transform_edt(~core, return_distances=False, return_indices=True))]
    rough = np.abs(G - nd.median_filter(G, 5))[inn].mean(); G = nd.gaussian_filter(nd.median_filter(G, 5), .7); base = shapely.simplify(foot, 3. if bowl else 1.); base = base if base.is_valid and base.geom_type == 'Polygon' else foot; r = A ** .5
    gy, gx = np.gradient(G, s); slope = np.hypot(gx, gy)[nd.binary_erosion(inn, iterations=2)]; soft = ((slope > .06) & (slope < 1.6)).mean() if len(slope) else 0
    rim = shapely.get_coordinates(shapely.segmentize(base, r / 7).exterior)[:-1]; deep = nd.distance_transform_edt(inn) * s > 1.2 * s; near = nd.distance_transform_edt(~deep, return_distances=False, return_indices=True); at = lambda c, g: (np.clip(c[:, 1] / s, 0, H.shape[0] - 1).astype(int), np.clip(c[:, 0] / s, 0, H.shape[1] - 1).astype(int))
    j, i = at(rim, G); hr = G[near[0][j, i], near[1][j, i]]; P = rim; h = hr; jj, ii = np.nonzero(deep); X = np.stack([(ii + .5) * s, (jj + .5) * s], 1); g = G[jj, ii]
    if len(rim) > 110 or len(X) < 30: return None
    for _ in range(18):
        D = Delaunay(P); z = LinearNDInterpolator(D, h)(X); e = np.abs(np.where(np.isfinite(z), z, g) - g); left = 230 - len(P)
        if e.max() < .7 or left < 4: break
        new = []; o = np.argsort(-e)[:4000]
        for k in o:
            if e[k] < .7 or len(new) >= min(12, left): break
            if all(np.hypot(*(X[k] - X[m])) > r / 9 for m in new): new.append(k)
        if not new: break
        P = np.concatenate([P, X[new]]); h = np.concatenate([h, g[new]])
    D = Delaunay(P); z = LinearNDInterpolator(D, h)(X); err = float(np.nanmean(np.abs(z - g))); T = D.simplices; c = P[T].mean(1); T = T[shapely.contains_xy(base, c[:, 0], c[:, 1])]
    return rim, np.maximum(hr, 1.), P[len(rim):], np.maximum(h[len(rim):], .3), T, err, rough, soft

# ---- pitched roofs ----------------------------------------------------------------
def tidy(P, ring, own, s):
    """snaps the boxes to the drawn outline, squares up heights and slopes and marks the sides that touch a neighbour"""
    ny, nx = own.shape; e0 = ring[:-1]; e1 = ring[1:]; d = e1 - e0; vert = (np.abs(d[:, 0]) < .3 * np.abs(d[:, 1])) & (np.abs(d[:, 1]) > 1.4); hor = (np.abs(d[:, 1]) < .3 * np.abs(d[:, 0])) & (np.abs(d[:, 0]) > 1.4); mid = (e0 + e1) / 2; Q = []
    for p in P:
        k, x0, x1, y0, y1, e, r, q, o = p; k = int(k); o = int(o); w = (x1 - x0) if o & 1 else (y1 - y0)
        if k == rf.SHED and (r / w < .09 or w > 9 and r / w < .16) or k in (rf.GABLE, rf.HIP, rf.DECK) and r < .5: k = 0; e += r / 2; r = 0.
        b = [x0, x1, y0, y1]
        for t in range(4):
            sel, ax = (vert, 0) if t < 2 else (hor, 1); lo, hi = (y0, y1) if t < 2 else (x0, x1); a = np.minimum(e0[:, 1 - ax], e1[:, 1 - ax]); z = np.maximum(e0[:, 1 - ax], e1[:, 1 - ax]); ov = np.minimum(z, hi) - np.maximum(a, lo); c = np.flatnonzero(sel & (ov > 1.))
            if len(c): g = np.abs(mid[c, ax] - b[t]); j = g.argmin(); b[t] = mid[c[j], ax] if g[j] < 1.2 else b[t]
        if b[1] - b[0] < 2 or b[3] - b[2] < 2: b = [x0, x1, y0, y1]
        touch = 0
        for t in range(4):
            lo, hi = (b[2], b[3]) if t < 2 else (b[0], b[1]); u = np.arange(lo + .4, hi - .3, .5); v = b[t] + (-.8 if t % 2 == 0 else .8); i, j = (np.full(len(u), v), u) if t < 2 else (u, np.full(len(u), v)); i = np.clip(i / s, 0, nx - 1).astype(int); j = np.clip(j / s, 0, ny - 1).astype(int)
            if len(u) and (own[j, i] == -2).mean() > .45: touch |= 1 << t
        Q.append([k, *b, e, r, q, o, touch])
    # the same eaves and the same pitch where they nearly match
    a = np.array([(q[2] - q[1]) * (q[4] - q[3]) for q in Q]); used = np.zeros(len(Q), bool)
    for i in np.argsort(-a):
        if used[i]: continue
        m = np.array([not used[j] and abs(Q[j][5] - Q[i][5]) < .55 and (Q[j][0] == 0) == (Q[i][0] == 0) for j in range(len(Q))]); e = (a * m * [q[5] for q in Q]).sum() / (a * m).sum()
        for j in np.flatnonzero(m): Q[j][5] = e; used[j] = True
    half = [((q[2] - q[1]) if q[8] & 1 else (q[4] - q[3])) / 2 for q in Q]; sl = np.array([q[6] / h if q[0] in (1, 2) else 0 for q, h in zip(Q, half)]); used = sl == 0
    for i in np.argsort(-a):
        if used[i]: continue
        m = ~used & (np.abs(sl - sl[i]) < .3 * sl[i] + .06); v = np.clip((a * m * sl).sum() / (a * m).sum(), .16, 1.4)
        for j in np.flatnonzero(m): Q[j][6] = v * half[j]; used[j] = True
    return [Q[i] for i in np.argsort(-a)]

def walls(q):
    """roof outline to wall outline: the eaves hang over by about half a metre"""
    k, x0, x1, y0, y1, e, r, h, o, t = q
    if k == 0: return q
    b = [x0, x1, y0, y1]; w = (x1 - x0) if o & 1 else (y1 - y0); sl = r / w if k == rf.SHED else r / h if k == rf.DECK else r / (w / 2); g = [0 if t >> i & 1 else min(.45, .07 * ((x1 - x0) if i < 2 else (y1 - y0))) for i in range(4)]
    b = [x0 + g[0], x1 - g[1], y0 + g[2], y1 - g[3]]; side = g[:2] if o & 1 else g[2:]; cut = sum(side) / 2
    if k == rf.SHED: return [k, *b, e + sl * cut, r - 2 * sl * cut, h, o, t]
    return [k, *b, e + sl * cut, r - sl * cut, h, o, t]

def fit(x, z, y, f, ring, lab, i, sh, hg, bowl=False):
    """parts of one building: ('B', kind, cx, cz, turn, a, b, eave, rise, q, touch) or ('P', outline, height, underside) or ('M', outline, heights, inner points, heights, triangles)"""
    c = ring; m = c.mean(0); th = angle(c); R = np.array([[np.cos(th), np.sin(th)], [-np.sin(th), np.cos(th)]]); A = abs((c[:-1, 0] * c[1:, 1] - c[1:, 0] * c[:-1, 1]).sum()) / 2
    gr = (f >> 2 & 1) > 0; n = np.count_nonzero((f & 3) == 3)
    if n < 6 or n < .12 * A: return None
    if gr.sum() > 5: base = (np.percentile(y[gr], 4) + np.percentile(y[gr], 96)) / 2
    elif hg is not None: g = hg[np.clip(c[:, 1] / 2, 0, 1023).astype(int), np.clip(c[:, 0] / 2, 0, 1023).astype(int)]; base = (g.min() + g.max()) / 2
    else: base = np.percentile(y, 1)
    s = .5 if A < 200 else .6 if A < 420 else .8 if A < 1000 else 1.2 if A < 2500 else 1.6 if A < 9000 else 2.4 if A < 40000 else 4; s = max(s, min(1.05, .75 / (n / A) ** .5))
    e = (c - m) @ R.T; lo = e.min(0) - 1.6; nx, ny = np.ceil((e.max(0) + 1.6 - lo) / s).astype(int); q = (np.stack([x + sh[0], z + sh[1]], 1) - m) @ R.T - lo; e = e - lo
    gx, gy = np.meshgrid((np.arange(nx) + .5) * s, (np.arange(ny) + .5) * s); w = (np.stack([gx, gy], -1) + lo) @ R + m; S = lab.shape[0]; l = lab[np.clip((w[..., 1] + M) * 2, 0, S - 1).astype(int), np.clip((w[..., 0] + M) * 2, 0, S - 1).astype(int)]
    own = np.where(l == i + 1, 2, np.where(l > 0, -2, 0)).astype(np.int8); near = rf.solid((own == 2).astype(np.uint8), 1); own[(own == 0) & (near > 0)] = 1
    H, C, W, known = rf.grid(q[:, 0], q[:, 1], y - base, (f >> 1 & 1) > 0 if A < 1000 else f >= 0, own, s, .5 if A < 1000 else .7); inn = own == 2; hi = (C == 2).sum()
    if hi < .3 * inn.sum() or hi < 8: return None
    P, E0, E1 = rf.roof(H, C, W, s, 6 if A < 1500 else 9, 9 / (s * s) * .5) if A < 12000 else (np.zeros((0, 9)), 1, 1)
    back = lambda p: (np.asarray(p) + lo) @ R + m
    Q = tidy(P, e, own, s) if len(P) else []
    ar = [(q[2] - q[1]) * (q[4] - q[3]) for q in Q]; flat = sum(a for a, q in zip(ar, Q) if q[0] == 0) / max(1e-6, sum(ar)); hole = ((C == -1) & inn).sum() / inn.sum()
    def odd(err): # a mesh when the simple shapes miss the mark
        if not bowl and (A < 1400 or err < .9): return None
        m2 = mesh(H, C, W, own, s, e, A, bowl)
        if m2 is None or not bowl and (m2[5] > .42 * err or m2[6] > .45 * err or m2[7] < .5): return None
        return th, [('M', back(m2[0]), m2[1], back(m2[2]) if len(m2[2]) else np.zeros((0, 2)), m2[3], m2[4])], E1, m2[5]
    if not Q or flat > .72 and A > 110 and hole < .12 or E1 > .72 and A > 420:
        L = levels(H, C, W, own, s, e, A); Z = np.zeros_like(H)
        for p, h, u in L: Z = np.maximum(Z, h * rasterize([p], H.shape, transform=Affine(s, 0, 0, 0, s, 0), dtype=np.uint8))
        k = (C == 2) & (W > .99); err = float(np.minimum(np.abs(H - Z)[k], 12).mean()) if k.any() else 0.
        return odd(err) or (th, [('P', back(shapely.get_coordinates(p.exterior)[:-1]), h, u) for p, h, u in L], E1, err)
    if E1 > .74: return None
    out = []; Z = np.zeros_like(H); [rf.paint(np.array(q[:9], float), Z, s) for q in Q]; k = (C == 2) & (W > .99); err = float(np.minimum(np.abs(H - Z)[k], 12).mean()) if k.any() else 0.
    for q in Q:
        k, x0, x1, y0, y1, ev, r, h, o, t = walls(q); a, b = (x1 - x0) / 2, (y1 - y0) / 2; cx, cz = back([[(x0 + x1) / 2, (y0 + y1) / 2]])[0]; turn = 0; tb = t
        if k == rf.SHED: turn = (0, -1, 2, 1)[o]
        elif k and o & 1: turn = 1
        # sides seen from the turned box: bit 0 is -a, 1 is +a, 2 is -b, 3 is +b
        for _ in range(turn % 4): tb = (tb >> 2 & 1) | (tb >> 3 & 1) << 1 | (tb >> 1 & 1) << 2 | (tb & 1) << 3
        if turn & 1: a, b = b, a
        out.append(('B', k, cx, cz, th + turn * np.pi / 2, a, b, ev, r, h, tb))
    return odd(err) or (th, out, E1, err)

def job(a):
    key, rows, wkb, bowl, src, dst = a
    try:
        d = np.load(src); assert (d['rows'] == rows).all(); P = d['pts']; off = d['off']; ox, oz = key // 100 * TILE, key % 100 * TILE; rings = [shapely.get_coordinates(p.exterior) - [ox, oz] for p in shapely.from_wkb(wkb)]
        x = P[:, 0] / 28 - 64; z = P[:, 1] / 28 - 64; y = P[:, 2] / 20 + 1200; f = P[:, 3]; hg = None
        if 'hg' in d: hg = d['hg'] / 20 + 1200.; bad = d['hg'] == 0; hg = hg[tuple(nd.distance_transform_edt(bad, return_distances=False, return_indices=True))] if not bad.all() else None
        lab = labels(rings); own = np.repeat(np.arange(len(rows)), np.diff(off)); sh = SHIFT
        if hg is not None: high = (y - hg[np.clip(z / 2, 0, 1023).astype(int), np.clip(x / 2, 0, 1023).astype(int)] > 2.4) & ((f >> 1 & 1) > 0); sh = shift(lab, x, z, high)
        out = []; stat = [0, 0, 0]
        for i in range(len(rows)):
            u, v = off[i], off[i + 1]; r = fit(x[u:v], z[u:v], y[u:v], f[u:v], rings[i], lab, i, sh, hg, bowl[i]) if v - u > 8 else None; tone = 0
            if r is not None: k = (f[u:v] & 3) == 3; tone = int(np.median(f[u:v][k] >> 8)) if k.any() else 0; stat[0 if r[1][0][0] == 'B' else 1] += 1
            else: stat[2] += 1
            out.append((r, tone))
        import pickle; tmp = dst + '.tmp'; pickle.dump((rows, sh, out), open(tmp, 'wb'), 4); os.replace(tmp, dst); return key, len(rows), sh, stat, np.mean([r[0][2] for r in out if r[0]] or [0])
    except Exception: return key, traceback.format_exc()

if __name__ == '__main__':
    import bld, pickle
    LD, OD = sys.argv[1:3]; nw = int(sys.argv[3]) if len(sys.argv) > 3 else 4; only = list(map(int, sys.argv[4:])); os.makedirs(OD, exist_ok=True); t0 = time.time(); cache = OD + 'foot.pkl'
    if not os.path.exists(cache): t, g = bld.load(cols=('class', 'names')); nm = t.names.map(lambda v: v['primary'] if v is not None else '').astype(str); bowl = (t['class'].eq('stadium') | nm.str.contains(r'(?:Field|Field at .*|Arena|Coliseum|Stadium)$')) & (t.area > 6000); pickle.dump((t.tile.values, shapely.to_wkb(g), bowl.values), open(cache, 'wb'), 4); print(nm[bowl].tolist())
    tl, W, BW = pickle.load(open(cache, 'rb')); o = np.argsort(tl, kind='stable'); k, s = np.unique(tl[o], return_index=True); by = dict(zip(k.tolist(), np.split(o, s[1:]))); todo = []
    for k in sorted(only or by, key=lambda k: -len(by[k])):
        if os.path.exists(LD + f'{k}.npz') and (only or not os.path.exists(OD + f'{k}.pkl')): todo.append((k, by[k], W[by[k]], BW[by[k]], LD + f'{k}.npz', OD + f'{k}.pkl'))
    print('tiles', len(todo), '%.0fs' % (time.time() - t0), flush=True); done = 0; S = np.zeros(3, int)
    with get_context('fork').Pool(nw, maxtasksperchild=60) as pool:
        for r in pool.imap_unordered(job, todo):
            done += 1
            if len(r) == 2: print('FAIL', *r, flush=True); continue
            S += r[3]
            if done % 25 == 0 or only: print(done, len(todo), r, 'boxes, outlines, none', S, '%.0fs' % (time.time() - t0), flush=True)
    print('done', S, '%.0fs' % (time.time() - t0), flush=True)
