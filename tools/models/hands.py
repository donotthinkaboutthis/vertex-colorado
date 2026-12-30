# The arms you see in first person: a glove with separate fingers and a field jacket sleeve. Right hand, palm down (-y), fingers towards -z, thumb towards -x, wrist at the origin, forearm along +z.
# The joints match src/foot/hands.js. Writes public/models/hands.bin
import sys, os, json, gzip, struct; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from alien import cap, ball, blend, carve, plate_on, grow
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/models/hands.bin')
for n, h in (('LEATHER', '#9d8462'), ('SUEDE', '#7b664b'), ('KNIT', '#3c4038'), ('PAD', '#2a2c2e'), ('PADHI', '#4a4d50'), ('STRAP', '#33352f'), ('CLOTH', '#69704f'), ('CLOTH2', '#565d40'), ('THREAD', '#d3b083'), ('METAL', '#8f9298')): colour(n, h)
# ---- the skeleton ----
V = lambda *p: np.array(p, float)
def run(a, *seg):  # joints from a start, then (direction, length)
    P = [V(*a)]
    for d, l in seg: d = V(*d); P.append(P[-1] + d / np.linalg.norm(d) * l)
    return P
F = [run((-.021, -.010, -.016), ((-.60, -.30, -.74), .046), ((-.42, -.16, -.89), .035), ((-.34, -.10, -.93), .021)),
     run((-.0285, .001, -.092), ((-.10, -.05, -1), .043), ((-.09, -.10, -1), .027), ((-.08, -.14, -1), .014)),
     run((-.0060, .004, -.096), ((-.015, -.05, -1), .047), ((-.01, -.10, -1), .031), ((-.01, -.14, -1), .015)),
     run((.0155, .002, -.090), ((.07, -.05, -1), .043), ((.06, -.10, -1), .029), ((.05, -.14, -1), .015)),
     run((.0350, -.003, -.080), ((.16, -.05, -1), .034), ((.13, -.10, -1), .021), ((.12, -.14, -1), .013))]
RAD = [(.0150, .0125, .0113, .0098), (.0118, .0102, .0094, .0082), (.0120, .0105, .0097, .0084), (.0115, .0100, .0093, .0080), (.0104, .0090, .0083, .0072)]
ELBOW, SHOULDER = V(0, 0, .272), V(0, 0, .560)
JOINT = [SHOULDER, ELBOW, V(0, 0, 0)] + [p for f in F for p in f[:3]]
if __name__ == '__main__':
    # ---- fields ----
    fing = []
    for f, r in zip(F, RAD):
        L = [cap(f[i], f[i + 1], r[i], r[i + 1], 1.03, .97) for i in range(3)] + [ball(f[1], r[1] * 1.09), ball(f[2], r[2] * 1.07)]
        for i in range(2): m = (f[i] + f[i + 1]) / 2; L.append(ball(m + V(0, -r[i] * .30, 0), r[i] * .80, (1, .9, 1.35)))  # the soft pads inside
        fing.append(blend(L, .004))
    palm = blend([cap((-.0230, -.003, -.080), (-.012, -.002, -.012), .0150, .0175), cap((-.0050, .000, -.086), (-.002, .000, -.010), .0150, .0185), cap((.0150, -.001, -.080), (.008, -.001, -.010), .0145, .0180), cap((.0320, -.005, -.070), (.015, -.004, -.008), .0135, .0170), ball((-.022, -.016, -.036), .0170, (1.0, .85, 1.5)), ball((.024, -.015, -.032), .0150, (.95, .85, 1.7)), cap((-.030, -.010, -.062), (-.036, -.012, -.046), .0085, .009), cap((0, 0, .0), (0, 0, .065), .0290, .0310, 1.06, .90)], .014)
    glove = blend([palm] + fing, .0065)
    creases = [cap((-.034, -.022, -.050), (.004, -.024, -.028), .0022), cap((-.030, -.020, -.073), (.036, -.021, -.060), .0022)]
    glove = carve(glove, blend(creases, .002), .006)
    parts = []  # (mesh, field, name)
    def add(f, lo, hi, h, c, tris, ang=80): m = grow(f, lo, hi, h, c, tris, ang); parts.append((m, f)); return m
    g = add(glove, (-.09, -.045, -.215), (.075, .040, .066), .0021, 'LEATHER', 7600)
    # ---- armour on the back ----
    kn = blend([ball((x, y + .0085, z + .004), .0125, (.95, .72, 1.15)) for x, y, z in ((-.0275, .003, -.089), (-.0060, .006, -.092), (.0150, .004, -.087), (.0335, -.001, -.078))], .005)
    plate = carve(plate_on(glove, blend([kn, cap((-.012, .020, -.070), (.016, .018, -.064), .011, .010, 1, 1)], .008), .0040, .004), blend([cap((x, .03, -.105), (x + .002, .012, -.050), .0016) for x in (-.0165, .0050, .0250)], .001), .003)
    add(plate, (-.05, .0, -.112), (.056, .036, -.045), .0016, 'PAD', 1500, 45)
    for f, r in zip(F[1:], RAD[1:]):
        for i in (0, 1): a, b = f[i], f[i + 1]; m = (a + b) / 2 + V(0, r[i], 0); d = b - a; k = plate_on(glove, cap(m - d * (.20 if i else .16), m + d * .22, r[i] * .62, r[i] * .56, 1.05, 1), .0026, .003); add(k, m - .024, m + .024, .0016, 'PAD', 240, 45)
    m = (F[0][1] + F[0][2]) / 2 + V(-.004, .010, 0); d = F[0][2] - F[0][1]; add(plate_on(glove, cap(m - d * .25, m + d * .25, .0072), .0024, .003), m - .026, m + .026, .0016, 'PAD', 240, 45)
    # ---- the wrist: knit band, strap with a buckle ----
    band = lambda P, z, w, t: np.maximum(np.abs(P[..., 2] - z) - w, np.abs(glove(P) - t * .5) - t * .5)
    add(lambda P: band(P, .024, .0095, .0030) - .0008, (-.05, -.045, .004), (.05, .045, .045), .0019, 'STRAP', 900, 45)
    add(lambda P: np.max(np.abs(P - V(.006, .0305, .024)) - V(.0125, .0022, .0118), axis=-1) - .0012, (-.02, .02, .0), (.03, .04, .045), .0017, 'PADHI', 260, 40)
    # ---- the sleeve: cloth that hangs in folds, gathered in a cuff ----
    def fold(P):
        x, y, z = P[..., 0], P[..., 1], P[..., 2]; a = np.arctan2(y, x); w = np.clip((z - .075) / .05, 0, 1) * np.clip((.60 - z) / .05, 0, 1); el = np.exp(-((z - .272) / .060) ** 2)
        return w * (.0030 * np.sin(z * 105 + 1.8 * np.sin(a + 1) + a) + .0019 * np.sin(z * 190 - 2.2 * np.sin(a * 2 + .6)) + .0012 * np.sin(a * 5 + z * 40)) + el * .0032 * np.sin(z * 165 + 1.2 * np.cos(a))
    tube_ = blend([cap((0, 0, .060), (0, .0, .165), .0385, .0500, 1.03, .97), cap((0, 0, .165), (0, 0, .285), .0500, .0540, 1.02, .98), cap((0, 0, .285), (0, .004, .58), .0545, .0660)], .02)
    sleeve = lambda P: np.maximum(tube_(P) - fold(P) * 1.15, .052 - P[..., 2])
    def hollow(P): return carve(sleeve, cap((0, 0, .02), (0, 0, .085), .0335, .0350, 1.05, .93), .003)(P)
    add(hollow, (-.09, -.09, .045), (.09, .09, .565), .0050, 'CLOTH', 4200, 75)
    cuff = lambda P: np.maximum(np.maximum(np.abs(P[..., 2] - .0625) - .0135, tube_(P) - .0036 - .0006 * np.sin(P[..., 2] * 900)), .0345 - np.hypot(P[..., 0] / 1.05, P[..., 1] / .95)) - .0010
    add(cuff, (-.06, -.06, .040), (.06, .06, .085), .0021, 'CLOTH2', 1500, 45)
    add(lambda P: np.max(np.abs(P - V(-.004, .0425, .0630)) - V(.0150, .0022, .0080), axis=-1) - .0010, (-.03, .03, .045), (.02, .055, .08), .0018, 'CLOTH2', 200, 40)
    add(ball((-.013, .0465, .0630), .0044, (1, .55, 1)), (-.02, .04, .055), (-.006, .052, .071), .0012, 'METAL', 80, 40)
    # ---- weights: along every finger, and from the palm into it ----
    SEG = [(SHOULDER, ELBOW, 0), (ELBOW, V(0, 0, 0), 1), (V(0, 0, 0), V(0, 0, -.075), 2)] + [(f[i], f[i + 1], 3 + k * 3 + i) for k, f in enumerate(F) for i in range(3)]
    def skin(P):
        n = len(P); D = np.zeros((n, 18)); hand = np.clip(palm(P), 0, None); W = np.zeros((n, 18)); dfin = np.stack([f(P) for f in fing], 1); k = dfin.argmin(1); z = P[:, 2]
        up = np.clip((z - ELBOW[2]) / .07 + .5, 0, 1); up = up * up * (3 - 2 * up); fo = np.clip((z + .006) / .034, 0, 1); fo = fo * fo * (3 - 2 * fo); W[:, 0] = up; W[:, 1] = fo * (1 - up); W[:, 2] = 1 - fo
        for i in range(n):
            if z[i] > -.012: continue
            q = k[i]; f = F[q]; r = RAD[q]; ds = []
            t = [float((P[i] - f[j]) @ (f[j + 1] - f[j]) / ((f[j + 1] - f[j]) @ (f[j + 1] - f[j])) * np.linalg.norm(f[j + 1] - f[j])) for j in range(3)]; s = lambda x, w: (lambda u: u * u * (3 - 2 * u))(min(1, max(0, x / w + .5)))
            a = s(t[0] + (.004 if q else .0), .017 if q else .026); b = s(t[1], .0105); c = s(t[2], .0095)
            if not q: a *= s(.024 - dfin[i, 0] * 2.0, .030)
            w = np.zeros(18); w[2] = 1 - a; w[3 + q * 3] = a * (1 - b); w[4 + q * 3] = a * b * (1 - c); w[5 + q * 3] = a * b * c; W[i] = w
        return W
    # ---- write: shade and edge are read from the field itself ----
    dist_thumb = lambda p: np.clip(fing[0](p), 0, None) + np.where(p[:, 2] < -.05, 0, .02)
    rec = dict(p=[], n=[], c=[], j=[], w=[], i=[]); base = 0; rng = np.random.default_rng(4)
    allf = [f for _, f in parts]
    for mi, (m, f) in enumerate(parts):
        P, N, C = m.tris(1.0); P = P.reshape(-1, 3); N = N.reshape(-1, 3); C = np.repeat(np.array(C), 3)
        key = np.round(np.concatenate([P * 20000, N * 40], 1)).astype(int); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); p, nn, cc = P[first], N[first], C[first].copy(); inv = inv.ravel()
        ao = np.ones(len(p)); others = [glove] if f is not glove else [plate]
        for h in (.003, .007, .014, .026): d = f(p + nn * h); d = np.minimum(d, np.minimum.reduce([o(p + nn * h) for o in others])); ao -= np.clip(1 - d / h, 0, 1.2) * .24
        h = .0026 if f is not hollow else .008; cu = np.clip((-f(p - nn * h) ) / h, 0, 1); edge = np.clip((1 - cu) * 2.6, 0, 1)
        if f is glove:  # suede inside, knit between the fingers and on the wrist
            inn = (nn[:, 1] < -.42 + .10 * np.sin(p[:, 2] * 40)) & (p[:, 2] < .004) & (dist_thumb(p) > .013); cc[inn] = 'SUEDE'; cc[p[:, 2] > .006] = 'KNIT'
            for q, ff in enumerate(F): cc[np.linalg.norm(p - ff[3], axis=1) < .0135] = 'SUEDE'
        W = skin(p) if f not in (hollow, cuff) else skin(np.where(p[:, 2:3] < .02, p, p)); o = np.argsort(-W, 1)[:, :3]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True)
        col = np.array([[int(PAL[c][0][k:k + 2], 16) for k in (1, 3, 5)] for c in cc], np.uint8)
        rec['p'].append(p); rec['n'].append(nn); rec['c'].append(np.concatenate([col, np.zeros((len(p), 1), np.uint8)], 1)); rec['j'].append(o); rec['w'].append(np.concatenate([w, np.zeros((len(p), 1))], 1)); rec['i'].append(inv + base); base += len(p); rec.setdefault('s', []).append(np.stack([np.clip(ao, 0, 1), edge], 1))
    P, N, C, J, W, I, S = [np.concatenate(rec[k]) for k in 'pncjwis']
    n = len(P); lo, sz = P.min(0), P.max(0) - P.min(0); q = np.round((P - lo) / sz * 65535).astype('<u2'); C[:, 3] = 0
    blob = q.tobytes() + b'\0' * (-(n * 6) % 4) + np.concatenate([np.round(np.clip(N, -1, 1) * 127), np.zeros((n, 1))], 1).astype(np.int8).tobytes() + C.tobytes() + np.concatenate([J, np.zeros((n, 1), int)], 1).astype(np.uint8).tobytes() + np.round(W * 255).astype(np.uint8).tobytes() + np.concatenate([np.round(S * 255), np.zeros((n, 2))], 1).astype(np.uint8).tobytes() + I.astype('<u2').tobytes()
    head = json.dumps({'n': n, 'i': len(I), 'lo': lo.round(6).tolist(), 'sz': sz.round(6).tolist(), 'joint': [p.round(5).tolist() for p in JOINT], 'tip': [f[3].round(5).tolist() for f in F], 'rad': RAD}).encode(); head += b' ' * (-len(head) % 4); assert n < 65536
    out = gzip.compress(struct.pack('<I', len(head)) + head + blob, 9, mtime=0); open(OUT, 'wb').write(out); print(n, 'vertices', len(I) // 3, 'triangles', len(out) // 1024, 'KB')
