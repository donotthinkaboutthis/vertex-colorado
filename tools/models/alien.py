# The invaders on the ground: muscle and shell grown from soft fields, one mesh for every joint. Places and joints match src/alien/trooper.js and the leg codes in src/alien/skin.js.
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
for n, h, g in (('SKIN', '#6f5488', 0), ('SKIN2', '#a8749c', 0), ('DEEP', '#4b3166', 0), ('SHELL', '#352d45', 0), ('SHELL2', '#544a6b', 0), ('EDGE', '#9d94b8', 0), ('BONE', '#e6dac4', 0), ('CLAW', '#2a2036', 0), ('EYE', '#1c3a10', 1), ('CORE', '#1c3a10', 1), ('SPOT', '#1c3a10', 2), ('RAW', '#2f6a1c', 2), ('MUZ', '#1c3a10', 4), ('GUN', '#2b2438', 0), ('VEIN', '#00ff00', 0)): colour(n, h, g)
# ---- fields ----
def cap(a, b, ra, rb=None, sx=1, sz=1):  # a rod with two radii, wider or flatter if asked
    a, b, k = np.array(a, float), np.array(b, float), np.array([1 / sx, 1, 1 / sz]); rb = ra if rb is None else rb
    def f(P): A, B, Q = a * k, b * k, P * k; d = B - A; t = np.clip(((Q - A) @ d) / max(d @ d, 1e-12), 0, 1); return (np.linalg.norm(Q - A - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)) * min(1, sx, sz)
    return f
def ball(c, r, s=(1, 1, 1)): c, s = np.array(c, float), np.array(s, float); return lambda P: (np.linalg.norm((P - c) / s, axis=-1) - r) * s.min()
def chain(P, k=.03, **o): return blend([cap(p[:3], q[:3], p[3], q[3], **o) for p, q in zip(P, P[1:])], k)
def blend(L, k):
    def f(P):
        d = L[0](P)
        for q in L[1:]: e = q(P); h = np.maximum(k - np.abs(d - e), 0) / k; d = np.minimum(d, e) - h * h * k * .25
        return d
    return f
def carve(a, b, k=.02):  # b taken out of a
    def f(P): d, e = a(P), -b(P); h = np.maximum(k - np.abs(d - e), 0) / k; return np.maximum(d, e) + h * h * k * .25
    return f
def plate_on(a, b, off, k=.012): return carve(lambda P: a(P) - off, lambda P: -b(P), k)  # a shell that follows a body, as far as b reaches
two = lambda *L: list(L) + [(lambda g: (lambda P: g(P * np.array([-1, 1, 1]))))(q) for q in L]
# ---- from a field to polygons ----
def grow(f, lo, hi, h, c, tris=None, ang=70):
    lo, hi = np.array(lo, float), np.array(hi, float); n = np.ceil((hi - lo) / h).astype(int) + 1; G = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), -1); D = f(G); I = D < 0; S = np.zeros(tuple(n - 1) + (3,)); W = np.zeros(tuple(n - 1)); E = np.eye(3, dtype=int); Q = []
    for ax in range(3):
        o = [slice(None)] * 3; o2 = list(o); o[ax] = slice(0, -1); o2[ax] = slice(1, None); a, b = D[tuple(o)], D[tuple(o2)]; x = np.argwhere((a < 0) != (b < 0)); u, v = (ax + 1) % 3, (ax + 2) % 3; x = x[(x[:, u] > 0) & (x[:, v] > 0) & (x[:, u] < n[u] - 1) & (x[:, v] < n[v] - 1)]; va, vb = a[tuple(x.T)], b[tuple(x.T)]; p = x + E[ax] * (va / (va - vb))[:, None]; cells = [x, x - E[u], x - E[u] - E[v], x - E[v]]
        for q in cells: np.add.at(S, tuple(q.T), p); np.add.at(W, tuple(q.T), 1)
        Q.append((cells, va < 0))
    id = np.full(W.shape, -1); m = W > 0; id[m] = np.arange(m.sum()); V = lo + S[m] / W[m][:, None] * h; F = []
    for cells, s in Q: k = np.stack([id[tuple(q.T)] for q in cells], 1); k[~s] = k[~s][:, ::-1]; F += k.tolist()
    e = h * .5; g = np.stack([f(V + E[i] * e) - f(V - E[i] * e) for i in range(3)], -1) / (2 * e); d = f(V); V = V - g * (d / np.maximum((g * g).sum(-1), .2))[:, None]
    r = Mesh().add(V, F, c, ang)
    if tris and len(F) * 2 > tris:
        me = bpy.data.meshes.new('x'); me.from_pydata([tuple(q) for q in r.v], [], r.f); ob = bpy.data.objects.new('x', me); bpy.context.scene.collection.objects.link(ob); md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = tris / (len(F) * 2); me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); r = Mesh().add([tuple(v.co) for v in me.vertices], [tuple(p.vertices) for p in me.polygons], c, ang); bpy.data.objects.remove(ob)
    return r
def horn(P, c, n=6):  # a bent rod with a radius at every point
    P = np.array(P, float); R = []; d = P[1, :3] - P[0, :3]; up = np.eye(3)[np.argmin(np.abs(d))]
    for i in range(len(P)):
        d = P[min(i + 1, len(P) - 1), :3] - P[max(i - 1, 0), :3]; d /= np.linalg.norm(d); a = up - d * (up @ d); a /= np.linalg.norm(a); b = np.cross(d, a); up = a; R.append([tuple(P[i, :3] + (a * math.cos(t) + b * math.sin(t)) * P[i, 3]) for t in np.arange(n) / n * math.tau])
    return solid(R, c, True, 75)
def trooper(P):
    # ---- body ----
    core = [cap((0, -.17, 0), (0, -.06, .0), .105, .108, 1.18, .86), cap((0, -.06, 0), (0, .14, .0), .094, .088, 1.04, .80), cap((0, .17, .010), (0, .36, .012), .135, .150, 1.18, .80), cap((0, .40, .02), (0, .50, .005), .085, .056)]
    core += two(ball((.080, .325, -.062), .080, (1.1, .78, .62)), ball((.100, .20, .055), .085, (.8, 1.3, .7)), cap((.06, .455, .03), (.205, .395, .012), .050, .064), ball((.088, -.13, .012), .085, (1, 1, 1)), cap((.035, -.02, -.080), (.036, .15, -.090), .026, .030), cap((.105, .02, -.03), (.118, .20, -.03), .030, .040), cap((.045, .05, .082), (.055, .38, .100), .028, .040))
    body = blend(core, .045); groove = [cap((0, .0, -.125), (0, .36, -.150), .010, .012)] + [cap((-.07, y, -.115), (.07, y, -.115), .007) for y in (.035, .085, .135)] + two(*[cap((.05, y + .03, -.115), (.150, y - .012, -.02), .008) for y in (.185, .225)])
    body = carve(body, blend(groove, .01), .018); m = grow(body, (-.34, -.30, -.24), (.34, .59, .24), .0125, 'SKIN', 1900)
    chest = plate_on(body, blend([ball((0, .345, -.10), .13, (1.45, .80, 1.2)), cap((0, .30, -.12), (0, .17, -.12), .060, .015)], .03), .017); m.join(grow(chest, (-.24, .10, -.24), (.24, .50, .02), .010, 'SHELL', 620, 50)); m.join(grow(ball((0, .325, -.158), .040, (.85, 1.15, .62)), (-.06, .26, -.2), (.06, .39, -.12), .009, 'CORE', 130))
    m.join(grow(plate_on(body, lambda Q: np.abs(Q[..., 1] + .105 - np.abs(Q[..., 0]) * .22) - .024, .011), (-.24, -.17, -.20), (.24, -.04, .20), .010, 'SHELL', 420, 45)); back = [plate_on(body, ball((0, y, .15), .062, (1.25, .72, 1.3)), .020) for y in (.05, .15, .25, .35)]
    for f in back: m.join(grow(f, (-.12, -.02, .02), (.12, .44, .24), .010, 'SHELL2', 130, 50))
    for y, l in ((.06, .055), (.16, .075), (.26, .085), (.36, .080)): m.join(horn([(0, y - .01, .110, .020), (0, y + .025, .150, .014), (0, y + .025 + l * .8, .150 + l * .55, .002)], 'BONE', 6))
    sh = [ball((.228, .392, .004), .080, (1.0, .84, 1.12)), ball((.256, .345, .004), .071, (.9, 1.1, 1.15))]; pad = carve(blend(sh, .03), ball((.205, .29, .0), .095, (1, 1, 1.3)), .02); m.join(Mesh().join(grow(pad, (.11, .22, -.14), (.37, .50, .14), .011, 'SHELL', 330, 55)).both())
    m.join(horn([(.235, .455, .02, .024), (.262, .520, .055, .017), (.262, .590, .120, .002)], 'BONE', 7).both()); m.join(horn([(.300, .40, .02, .017), (.335, .435, .05, .012), (.350, .475, .095, .002)], 'BONE', 6).both()); m.join(grow(ball((0, .50, 0), .062, (1, .7, 1)), (-.09, .43, -.09), (.09, .57, .09), .014, 'RAW', 60))
    for s in (1, -1): m.join(grow(ball((s * .092, -.165, 0), .070), (s * .092 - .09, -.25, -.09), (s * .092 + .09, -.08, .09), .016, 'RAW', 60)); m.join(grow(ball((s * .205, .375, 0), .054), (s * .205 - .08, .30, -.08), (s * .205 + .08, .45, .08), .016, 'RAW', 60))
    P.put('torso', m)
    # ---- head: a long smooth skull, a brow over slanted eyes, open cheeks and a jaw ----
    sk = [cap((0, -.04, .01), (0, .07, .01), .046, .050), ball((0, .140, .010), .098, (.90, .98, 1.10)), cap((0, .175, .08), (0, .215, .27), .078, .046, .92, 1), ball((0, .110, -.068), .060, (.86, .80, 1)), cap((0, .062, -.050), (0, .038, -.112), .036, .020, 1.2, 1)]
    sk += two(cap((.052, .158, -.086), (.086, .172, -.006), .020, .024), cap((.074, .100, -.036), (.040, .062, -.085), .020, .014), cap((.030, -.03, .02), (.055, .07, .035), .016, .020)); head = blend(sk, .030)
    head = carve(head, blend(two(ball((.052, .122, -.102), .030, (1.25, .62, .9))), .004), .012); head = carve(head, blend([cap((-.05, .078, -.100), (.05, .078, -.100), .008), cap((0, .078, -.12), (0, .074, -.09), .014, .012, 2.2, 1)], .01), .010); head = carve(head, blend(two(cap((.030, .215, .02), (.022, .250, .24), .010, .007)), .004), .02); h = grow(head, (-.15, -.10, -.17), (.15, .30, .35), .0098, 'SKIN', 1500)
    crest = plate_on(head, blend([cap((0, .235, -.045), (0, .275, .30), .050, .040, 1.1, 1)], .02), .011); h.join(grow(crest, (-.09, .14, -.13), (.09, .32, .36), .0095, 'SHELL', 420, 50)); h.join(Mesh().join(grow(lambda Q: ball((0, 0, 0), .0275, (1.35, .66, .85))(rot(Q, (.050, .122, -.092), .42)), (.0, .08, -.14), (.10, .17, -.05), .0065, 'EYE', 120)).both())
    for i in range(6): x = (i - 2.5) * .0135; h.join(horn([(x, .088, -.128 + abs(x) * .5, .0052), (x, .066 - (i in (1, 4)) * .008, -.130 + abs(x) * .5, .0008)], 'BONE', 5))
    for i in range(5): x = (i - 2) * .0135; h.join(horn([(x, .054, -.118 + abs(x) * .5, .0046), (x, .073, -.121 + abs(x) * .5, .0008)], 'BONE', 5))
    h.join(horn([(.085, .185, .03, .016), (.122, .215, .08, .012), (.128, .262, .165, .0015)], 'BONE', 6).both()); h.join(horn([(.070, .070, .0, .010), (.098, .058, .02, .007), (.110, .035, .055, .001)], 'BONE', 5).both()); P.put('head', h)
    # ---- arms ----
    raw = lambda y, r: grow(ball((0, y, 0), r, (1, .85, 1)), (-.1, y - .1, -.1), (.1, y + .1, .1), r * .30, 'RAW', 48)
    arm = blend([cap((0, .02, 0), (0, -.10, 0), .056, .052), cap((0, -.08, 0), (0, -.30, 0), .048, .036), ball((0, -.13, -.030), .045, (.9, 1.5, .8)), ball((0, -.15, .032), .044, (.9, 1.6, .75)), ball((0, -.295, .012), .038)], .03); a = grow(arm, (-.1, -.36, -.12), (.1, .10, .12), .011, 'SKIN', 520); a.join(grow(plate_on(arm, lambda Q: np.abs(Q[..., 1] + .185 + Q[..., 2] * .25) - .024, .009), (-.1, -.26, -.12), (.1, -.10, .12), .010, 'SHELL2', 170, 45)); a.join(raw(-.315, .034)).join(raw(.03, .045)); P.put('arm', a)
    pal = [cap((0, .01, 0), (0, -.08, .004), .038, .050), cap((0, -.08, .004), (0, -.235, 0), .048, .026), ball((.018, -.085, -.016), .034, (.9, 1.7, .9)), cap((0, -.235, 0), (0, -.285, -.008), .028, .030, .75, 1.15)]; fore = blend(pal, .025); f = grow(fore, (-.1, -.33, -.1), (.1, .08, .1), .0095, 'SKIN', 480); f.join(grow(plate_on(fore, blend([ball((0, -.105, .050), .085, (.80, 1.25, .72))], .01), .012), (-.1, -.24, -.06), (.1, .04, .12), .0095, 'SHELL', 220, 50)); f.join(horn([(0, -.06, .055, .018), (0, .02, .100, .012), (0, .10, .135, .0015)], 'BONE', 6)); f.join(horn([(0, -.13, .055, .012), (0, -.075, .085, .008), (0, -.02, .105, .001)], 'BONE', 5))
    for i in range(3): x = (i - 1) * .021; f.join(horn([(x, -.272, -.012, .0125), (x * 1.3, -.312, -.030, .0115), (x * 1.3, -.338, -.052, .0095)], 'SKIN', 6)).join(horn([(x * 1.3, -.334, -.050, .0085), (x * 1.2, -.352, -.072, .0055), (x * 1.1, -.352, -.096, .0008)], 'BONE', 5))
    f.join(horn([(.014, -.250, -.026, .012), (.012, -.275, -.055, .0105), (.006, -.300, -.074, .008)], 'SKIN', 6)).join(horn([(.006, -.298, -.073, .007), (.0, -.318, -.092, .0008)], 'BONE', 5)); f.join(raw(.015, .034)); P.put('fore', f)
    # ---- legs ----
    th = blend([cap((0, .02, .005), (0, -.16, .0), .078, .078), cap((0, -.14, 0), (0, -.43, 0), .074, .046), ball((.020, -.15, -.042), .058, (.9, 2.0, .8)), ball((-.022, -.20, -.036), .050, (.9, 1.9, .8)), ball((0, -.19, .046), .056, (1, 2.1, .8)), ball((0, -.425, -.020), .042)], .035); t = grow(th, (-.13, -.50, -.13), (.13, .12, .13), .0125, 'SKIN', 620); t.join(grow(plate_on(th, blend([ball((0, -.175, -.085), .10, (.92, 1.45, .75))], .01), .013), (-.13, -.36, -.14), (.13, .02, 0), .0115, 'SHELL', 260, 50)); t.join(grow(plate_on(th, ball((0, -.425, -.05), .052, (1, 1.1, 1)), .015), (-.1, -.5, -.12), (.1, -.35, .02), .010, 'SHELL2', 110, 50)); t.join(raw(-.45, .044)).join(raw(.025, .060)); P.put('thigh', t)
    sn = blend([cap((0, .0, 0), (0, -.13, .006), .048, .056), cap((0, -.13, .006), (0, -.375, .008), .052, .032), ball((.014, -.12, .036), .046, (.8, 1.9, .85)), ball((-.014, -.13, .036), .044, (.8, 1.9, .85)), cap((0, -.02, -.038), (0, -.36, -.018), .018, .016), ball((0, -.385, .010), .036), cap((0, -.40, .025), (0, -.418, -.10), .036, .030, 1.15, 1), cap((0, -.40, .02), (0, -.425, .055), .030, .024)], .028); sn2 = carve(sn, lambda Q: Q[..., 1] + .446, .008); s = grow(sn2, (-.1, -.47, -.17), (.1, .08, .12), .0115, 'SKIN', 640); s.join(grow(plate_on(sn, ball((0, -.165, -.075), .095, (.72, 1.70, .72)), .013), (-.1, -.36, -.13), (.1, .02, .0), .010, 'SHELL', 260, 50)); s.join(horn([(0, -.03, -.055, .016), (0, .015, -.085, .011), (0, .062, -.098, .0015)], 'BONE', 6)); s.join(horn([(0, -.415, .070, .015), (0, -.425, .105, .010), (0, -.440, .135, .001)], 'BONE', 5))
    for i in (-1, 0, 1): s.join(horn([(i * .028, -.418, -.10, .020), (i * .044, -.416, -.155, .018), (i * .050, -.427, -.190, .014)], 'SKIN', 6)).join(horn([(i * .050, -.424, -.186, .012), (i * .053, -.428, -.220, .008), (i * .053, -.443, -.250, .001)], 'BONE', 5))
    s.join(raw(.0, .042)); P.put('shin', s)
    # ---- the gun: grown, not built ----
    g0 = blend([cap((0, .02, .08), (0, .035, -.16), .036, .040, .72, 1), cap((0, .035, -.16), (0, .038, -.36), .034, .022, .72, 1), cap((0, .015, .06), (0, -.005, .20), .026, .030, .6, 1), cap((0, .0, .02), (0, -.095, .050), .021, .018, .7, 1), cap((0, .01, -.16), (0, -.035, -.20), .022, .014, .8, 1), cap((0, .075, -.10), (0, .080, .05), .014, .018, .8, 1)], .03); gc = carve(g0, blend(two(cap((.034, .035, -.02), (.034, .040, -.20), .012, .008)), .005), .01); g = grow(gc, (-.07, -.14, -.42), (.07, .13, .26), .0088, 'GUN', 900, 60)
    for i in range(4): z = -.235 - i * .042; g.join(lathe([(z, .0235 - i * .002), (z - .004, .034 - i * .0025), (z - .014, .034 - i * .0025), (z - .020, .0225 - i * .002)], 'SHELL2', 'z', 16, (0, .037, 0), 45, caps=False))
    g.join(horn([(0, .037, -.35, .018), (0, .038, -.46, .0145), (0, .038, -.525, .0165)], 'EDGE', 12)); g.join(cyl(0, .038, -.532, .0125, .016, 'z', 'MUZ', 12)); [g.join(horn([(.012 * k, .058, -.36, .009), (.024 * k, .066, -.46, .007), (.012 * k, .056, -.555, .001)], 'BONE', 5)) for k in (1, -1)]; g.join(horn([(0, .020, -.36, .009), (0, .004, -.45, .007), (0, .016, -.545, .001)], 'BONE', 5)); [g.join(horn([(k * .0262, .036, -.02, .0065), (k * .0268, .038, -.11, .0085), (k * .0235, .040, -.20, .005)], 'SPOT', 7)) for k in (1, -1)]; g.join(grow(ball((0, .094, -.03), .016, (.9, .9, 2.4)), (-.03, .07, -.08), (.03, .12, .02), .006, 'SPOT', 90)); P.put('gun', g)
def rot(Q, c, a):  # into the slanted frame of an eye
    q = Q - np.array(c); ca, sa = math.cos(a), math.sin(a); return np.stack([q[..., 0] * ca + q[..., 1] * sa, -q[..., 0] * sa + q[..., 1] * ca, q[..., 2]], -1)
def crawler(P):  # six legs, a glowing row along the back and a stinger held over it. Glow 10 to 18 marks the moving parts
    for k in range(6): colour(f'L{k}', '#4b3166', 10 + k); colour(f'S{k}', '#39304c', 10 + k); colour(f'C{k}', '#e6dac4', 10 + k)
    colour('TA', '#4b3166', 16); colour('TB', '#39304c', 16); colour('TC', '#e6dac4', 16); colour('TG', '#1c3a10', 16.5); colour('J0', '#e6dac4', 17); colour('J1', '#e6dac4', 18)
    b = [ball((0, 1.02, .80), .56, (1.06, .82, 1.45)), ball((0, 1.02, -.26), .48, (1.05, .92, 1.25)), ball((0, 1.08, -1.02), .40, (1.05, .80, 1.18)), cap((0, 1.02, -1.25), (0, .92, -1.56), .24, .15, 1.2, 1), cap((0, 1.05, 1.3), (0, 1.12, 1.62), .30, .22)] + two(*[cap((.22, .98, z), (.46, 1.08, z * 1.02), .20, .16) for z in (-.58, 0, .58)]) + two(cap((.16, 1.32, -1.32), (.33, 1.30, -1.02), .10, .13), cap((.24, .92, -1.15), (.22, .86, -1.46), .13, .09)); body = blend(b, .18); cut = blend(two(ball((.215, 1.20, -1.40), .125, (1, .75, .9))), .01); body = carve(body, cut, .05); m = grow(body, (-.9, .3, -1.9), (.9, 1.8, 2.1), .062, 'SKIN', 1500)
    for z0, z1, w in ((-1.00, -.62, .62), (-.56, -.14, .70), (-.08, .36, .78), (.42, .88, .80), (.94, 1.40, .66)): m.join(grow(plate_on(body, (lambda z0, z1, w: lambda Q: np.maximum(np.maximum(np.abs(Q[..., 2] - (z0 + z1) / 2 + (Q[..., 1] - 1.4) * .25) - (z1 - z0) / 2, np.abs(Q[..., 0]) - w), 1.08 - Q[..., 1] + np.abs(Q[..., 0]) * .1))(z0, z1, w), .055, .03), (-.9, .95, z0 - .25), (.9, 1.75, z1 + .25), .050, 'SHELL', 260, 48))
    for z, r in ((-.35, .085), (.14, .115), (.65, .13), (1.17, .10)):
        zz = np.linspace(1.0, 1.9, 200); y = zz[np.argmax(body(np.stack([zz * 0, zz, zz * 0 + z], -1)) > .055)]; m.join(grow(ball((0, y, z), r, (1, .55, 1.3)), (-.2, y - .1, z - .2), (.2, y + .1, z + .2), .035, 'SPOT', 90))
        for s in (1, -1): m.join(horn([(s * .30, y - .07, z, .06), (s * .38, y + .06, z + .06, .045), (s * .42, y + .20, z + .20, .004)], 'BONE', 6))
    m.join(Mesh().join(grow(ball((.205, 1.205, -1.375), .112, (1, .78, .9)), (.05, 1.05, -1.55), (.36, 1.36, -1.2), .032, 'EYE', 130)).both()); m.join(Mesh().join(grow(ball((.375, 1.13, -1.22), .062), (.28, 1.03, -1.32), (.47, 1.23, -1.12), .022, 'EYE', 70)).both())
    for k, s in ((0, 1), (1, -1)): m.join(horn([(s * .22, .92, -1.42, .10), (s * .42, .87, -1.72, .088), (s * .38, .82, -2.00, .062), (s * .20, .80, -2.20, .034), (s * .08, .80, -2.28, .004)], f'J{k}', 8))
    for x in (-.09, -.03, .03, .09): m.join(horn([(x, .90, -1.66, .026), (x, .76, -1.70, .003)], 'BONE', 5))
    m.join(horn([(.32, 1.40, -.96, .085), (.48, 1.62, -.74, .062), (.55, 1.82, -.40, .035), (.54, 1.92, -.10, .004)], 'BONE', 7).both())
    for k in range(3):
        for s in (1, -1):
            z, g = (k - 1) * .58, k * 2 + (0 if s > 0 else 1); fl = blend([cap((.38, 1.04, z), (.84, 1.44, z * 1.25), .13, .105), ball((.60, 1.26, z * 1.12), .15, (1.2, 1, .9)), cap((.84, 1.44, z * 1.25), (1.10, 1.50, z * 1.45), .105, .11)], .08); M = (lambda q: q) if s > 0 else (lambda q: (-q[0], q[1], q[2])); lo, hi = (.15, .8, min(z, z * 1.5) - .3), (1.4, 1.75, max(z, z * 1.5) + .3)
            m.join(grow(fl, lo, hi, .050, f'L{g}', 200), M, s < 0); m.join(grow(plate_on(fl, ball((.72, 1.50, z * 1.18), .24, (1.35, .7, .9)), .035, .02), lo, hi, .048, f'S{g}', 90, 50), M, s < 0); m.join(horn([(1.06, 1.52, z * 1.42, .125), (1.18, 1.30, z * 1.55, .130), (1.34, .86, z * 1.75, .085), (1.44, .52, z * 1.86, .062), (1.52, .22, z * 1.95, .045)], f'S{g}', 8), M, s < 0); m.join(horn([(1.51, .26, z * 1.94, .044), (1.55, .10, z * 1.98, .032), (1.58, 0, z * 2.0, .008)], f'C{g}', 6), M, s < 0); m.join(horn([(1.16, 1.50, z * 1.5, .05), (1.30, 1.66, z * 1.6, .03), (1.38, 1.84, z * 1.7, .003)], f'C{g}', 5), M, s < 0)
    T = [(0, 1.08, 1.50, .27), (0, 1.16, 1.84, .235), (0, 1.40, 2.14, .200), (0, 1.76, 2.32, .175), (0, 2.14, 2.30, .155), (0, 2.46, 2.10, .140), (0, 2.64, 1.80, .135)]
    for i, (a, b) in enumerate(zip(T, T[1:])): q = [lerp(np.array(a), np.array(b), t) for t in (-.12, .12, .5, .88, 1.0)]; q[0][3] *= .72; q[1][3] *= 1.04; q[2][3] *= 1.10; q[3][3] *= .98; q[4][3] *= .74; m.join(horn(q, 'TA' if i % 2 else 'TB', 10))
    m.join(grow(ball((0, 2.66, 1.52), .20, (1, .95, 1.25)), (-.3, 2.4, 1.2), (.3, 2.95, 1.85), .055, 'TG', 130)); m.join(horn([(0, 2.66, 1.34, .10), (0, 2.60, 1.14, .062), (0, 2.46, .96, .004)], 'TC', 7)); P.put('crawl', m)
if __name__ == '__main__': P = Pack(); trooper(P); crawler(P); P.write(sys.argv[1])
