"""Roads, rails, rivers and runways (Overture / OpenStreetMap) to 3D polylines cut at junctions and tile edges."""
from common import *
import pyarrow.parquet as pq, shapely, pickle, sys
from multiprocessing import Pool
from collections import defaultdict
KIND = dict(motorway=0, link=1, trunk=2, primary=3, secondary=4, tertiary=5, residential=6, service=7, track=8, path=9,
            rail=10, stream=11, runway=12, taxiway=13, river=14)
CLS = dict(motorway=0, trunk=2, primary=3, secondary=4, tertiary=5, residential=6, unclassified=6, living_street=6, unknown=7,
           service=7, pedestrian=9, track=8, path=9, bridleway=9, cycleway=9)
BR, TU, ONE = 1, 2, 4
H = np.load(WORK + 'H.npy', mmap_mode='r')

def dem(x, z):
    gx = np.clip(np.asarray(x) / STEP, 0, GX - 1.001); gz = np.clip(np.asarray(z) / STEP, 0, GZ - 1.001)
    i = gx.astype(int); j = gz.astype(int); a = gx - i; b = gz - j
    return (H[j, i]*(1-a) + H[j, i+1]*a)*(1-b) + (H[j+1, i]*(1-a) + H[j+1, i+1]*a)*b

def ref(routes):
    if routes is None: return ''
    out = []
    for r in routes:
        n, f = r['network'], r['ref']
        if not f: continue
        p = {'US:I': 'I-', 'US:US': 'US ', 'US:CO': 'CO ', 'US:CO:E470': '', 'US:US:Business': 'US ', 'US:I:Business:Loop': 'BL '}.get(n)
        if p is not None and p + f not in out: out.append(p + f)
    out.sort(key=lambda s: (not s.startswith('I-'), not s.startswith('US')))
    return '/'.join(out[:2])

def load():
    t = pq.read_table(RAW + 'segments.parquet').to_pandas()
    out = []
    for r in t.itertuples():
        if r.subtype == 'rail':
            if r[4] not in ('standard_gauge', 'narrow_gauge', 'light_rail', 'unknown'): continue
            k = 10
        elif r.subtype == 'road':
            c = r[4]
            if c not in CLS or c == 'service' and r.subclass in ('driveway', 'parking_aisle'): continue
            k = CLS[c]
        else: continue
        fl = []
        skip = False
        for f in (r.road_flags if r.road_flags is not None else []):
            b = f['between']; b = (0., 1.) if b is None else tuple(b)
            if 'is_link' in f['values'] and k in (0, 2, 3, 4): k = 1
            if 'is_abandoned' in f['values'] or 'is_under_construction' in f['values'] or 'is_indoor' in f['values']: skip = True
            if 'is_bridge' in f['values']: fl.append((BR, *b))
            if 'is_tunnel' in f['values']: fl.append((TU, *b))
        if skip: continue
        one = 0
        for a in (r.access_restrictions if r.access_restrictions is not None else []):
            w = a['when']
            if a['access_type'] == 'denied' and w and w.get('heading') == 'backward' and w.get('mode') is None: one = ONE
        nm = r.names['primary'] if r.names is not None else ''
        rf = ref(r.routes)
        label = rf if k in (0,) and rf else (f'{nm} ({rf})' if nm and rf and k in (2, 3, 4) else nm or rf)
        cn = [(c['connector_id'], c['at']) for c in r.connectors] if r.connectors is not None else []
        out.append((k, one, label or '', fl, cn, r.geometry))
    w = pq.read_table(RAW + 'water.parquet').to_pandas()
    for r in w[w['class'].isin(['stream', 'river', 'canal'])].itertuples():
        g = shapely.from_wkb(r.geometry)
        if g.geom_type != 'LineString': continue
        out.append((14 if r[4] == 'river' else 11, ONE, r.names['primary'] if r.names is not None else '', [], [], r.geometry))
    i = pq.read_table(RAW + 'infra.parquet').to_pandas()
    for r in i[i['class'].isin(['runway', 'taxiway'])].itertuples():
        g = shapely.from_wkb(r.geometry)
        if g.geom_type != 'LineString' or (r.names is not None and 'istoric' in str(r.names['primary'])): continue
        out.append((KIND[r[4]], 0, '', [], [], r.geometry))
    return out

def interp(s, S, V): return np.stack([np.interp(s, S, V[:, i]) for i in range(V.shape[1])], 1)

def dp(P, tol):
    keep = np.zeros(len(P), bool); keep[0] = keep[-1] = True; st = [(0, len(P) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = P[b] - P[a]; L = d @ d; q = P[a+1:b] - P[a]
        t = np.clip(q @ d / L, 0, 1) if L > 0 else np.zeros(len(q))
        e = ((q - t[:, None] * d) ** 2).sum(1); m = e.argmax()
        if e[m] > tol * tol: keep[a+1+m] = True; st += [(a, a+1+m), (a+1+m, b)]
    return keep

def shape(rec):
    """First pass: positions plus a smoothed height profile."""
    k, one, label, fl, cn, wkb = rec
    g = shapely.from_wkb(wkb); c = shapely.get_coordinates(g); x, z = to_xz(c[:, 0], c[:, 1])
    P = np.stack([x, z], 1); d = np.r_[True, (np.diff(P, axis=0) ** 2).sum(1) > .01]; P = P[d]
    if len(P) < 2: return None
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; L = s[-1]
    ds = 24. if k != 12 else 60.
    stops = [0, L] + [v * L for f in fl for v in f[1:]] + [a * L for _, a in cn]
    S = np.unique(np.round(np.r_[s, np.arange(0, L, ds), stops], 2)); S = S[np.r_[True, np.diff(S) > .05]]; S[-1] = L
    Q = interp(S, s, P)
    y0 = dem(Q[:, 0], Q[:, 1])
    f = np.zeros(len(S), int)
    ok = []
    for b, a0, a1 in fl:
        a0 *= L; a1 *= L
        if b == TU:
            m = (S >= a0) & (S <= a1)
            if a1 - a0 < 45 or m.sum() < 2: continue
            ya, yb = np.interp([a0, a1], S, y0); cover = y0[m] - np.interp(S[m], [a0, a1], [ya, yb])
            if cover.max() < 6 and k > 1: continue
        ok.append((b, a0, a1))
    if k in (11, 14):
        y = np.minimum.accumulate(y0) if y0[0] > y0[-1] else np.minimum.accumulate(y0[::-1])[::-1]
        y = np.maximum(y, y0 - 6)
    else:
        def lin(y):
            for b, a0, a1 in ok:
                pad = 6 if b == BR else 0
                m = (S > a0 - pad) & (S < a1 + pad)
                y = np.where(m, np.interp(S, [a0 - pad, a1 + pad], np.interp([a0 - pad, a1 + pad], S, y)), y)
            return y
        y = lin(y0)
        w = {0: 45, 1: 25, 2: 40, 3: 32, 10: 60, 12: 300, 13: 80}.get(k, 18)
        if len(S) > 2:
            T = np.arange(0, L + 6, 6.) if L > 12 else S
            Y = np.interp(T, S, y); r = max(1, int(w / 6))
            if len(T) > 3:
                kern = np.hanning(2*r + 3)[1:-1]; kern /= kern.sum()
                pad = np.r_[2*Y[0] - Y[1:r+1][::-1] if len(Y) > r else np.full(r, Y[0]), Y, 2*Y[-1] - Y[-r-1:-1][::-1] if len(Y) > r else np.full(r, Y[-1])]
                Y = np.convolve(pad, kern, 'valid')[:len(T)]
            y = lin(np.interp(S, T, Y))
        if k <= 5:   # give flyovers real clearance, with ramps no steeper than 6 percent
            for b, a0, a1 in ok:
                if b != BR or a1 - a0 > 400: continue
                m = (S >= a0) & (S <= a1)
                if m.sum() < 1: continue
                mid = np.interp((a0+a1)/2, S, y) - dem(*[np.array([np.interp((a0+a1)/2, S, Q[:, i])]) for i in (0, 1)])[0]
                need = 6.2 - mid
                if need > .4:
                    need = min(need, 6.2); dist = np.maximum(0, np.maximum(a0 - S, S - a1))
                    e = np.minimum(1, np.minimum(S, L - S) / 60)
                    y = y + np.maximum(0, need - .06 * dist) * e
    for b, a0, a1 in ok:
        mid = (S[:-1] + S[1:]) / 2
        f[:-1] |= np.where((mid > a0) & (mid < a1), b, 0)
    return S, Q, y, f, [(i, a * L) for i, a in cn]

def pieces(a):
    (k, one, label, _, _, _), shp, nodes, cuts = a
    S, Q, y, f, _ = shp
    if nodes:   # pull this road onto the heights its junctions agreed on
        ns = np.array([n[0] for n in nodes]); nz = np.array([n[1] for n in nodes])
        o = np.argsort(ns); dz = nz[o] - np.interp(ns[o], S, y); ns = ns[o]
        fade = np.interp(S, ns, dz)
        fade = np.where(S < ns[0], dz[0] * np.clip(1 - (ns[0] - S) / 80, 0, 1), np.where(S > ns[-1], dz[-1] * np.clip(1 - (S - ns[-1]) / 80, 0, 1), fade))
        y = y + fade
    P = np.column_stack([Q, y])
    cut = {0, len(S) - 1} | {int(np.abs(S - c).argmin()) for c in cuts} | set((np.nonzero(np.diff(f))[0] + 1).tolist())
    cut = sorted(cut); out = []
    for a, b in zip(cut[:-1], cut[1:]):
        if b <= a: continue
        p = P[a:b+1]; fl = int(f[a])
        q = p.copy(); q[:, 2] *= 1.5
        p = p[dp(q, .35)]
        # cut at tile edges
        pts = [p[0]]
        for u, v in zip(p[:-1], p[1:]):
            ts = []
            for i in (0, 1):
                lo, hi = sorted((u[i], v[i])); m = math.floor(lo / TILE) + 1
                while m * TILE < hi:
                    if m * TILE > lo: ts.append((m * TILE - u[i]) / (v[i] - u[i]))
                    m += 1
            for t in sorted(ts): pts.append(np.r_[u + (v - u) * t, 1])
            pts.append(v)
        cur = [pts[0][:3]]
        for q in pts[1:]:
            cur.append(q[:3])
            if len(q) == 4: out.append((k, one | fl, label, np.array(cur))); cur = [q[:3]]
        if len(cur) > 1: out.append((k, one | fl, label, np.array(cur)))
    res = []
    for r in out:
        m = r[3][:, :2].mean(0) if len(r[3]) > 2 else (r[3][0, :2] + r[3][-1, :2]) / 2
        tx, tz = int(m[0] // TILE), int(m[1] // TILE)
        if 0 <= tx < TX and 0 <= tz < TZ: res.append((tx, tz) + r)
    return res

if __name__ == '__main__':
    recs = load(); print('features', len(recs), flush=True)
    with Pool(4) as pool:
        shp = pool.map(shape, recs, 2000)
        ok = [(r, s) for r, s in zip(recs, shp) if s is not None]
        node = {}; use = defaultdict(int)
        for r, s in ok:
            if r[0] > 9: continue
            for cid, at in s[4]:
                yy = float(np.interp(at, s[0], s[2])); use[cid] += 1
                pr = (r[0] if r[0] != 1 else 1.5)
                if cid not in node or pr < node[cid][0]: node[cid] = (pr, yy)
        jobs = []
        for r, s in ok:
            nodes = [(at, node[c][1]) for c, at in s[4] if c in node and use[c] > 1] if r[0] <= 9 else []
            cuts = [at for c, at in s[4] if use[c] > 1] if r[0] <= 7 else []
            jobs.append((r, s, nodes, cuts))
        res = pool.map(pieces, jobs, 2000)
    T = defaultdict(list); n = p = 0
    for l in res:
        for q in l: T[q[:2]].append(q[2:]); n += 1; p += len(q[5])
    print('pieces', n, 'points', p, 'tiles', len(T), 'max per tile', max(len(v) for v in T.values()))
    pickle.dump(dict(T), open(WORK + 'roads.pkl', 'wb'))
