# The F-35A, drawn in real metres: s runs from the nose (0) to the end of the tails (15.6), x is out, y is up. Exported at 0.82 with the middle at the origin.
from kit import *
colour('GR', '#7f8891'); colour('GRL', '#949ca4'); colour('GRD', '#6a727b'); colour('SEAM', '#565e68'); colour('EDGE', '#a3aab0'); colour('GOLDGL', '#7a5a26', .3); colour('GOLDHI', '#a67c35', .3); colour('BLACK', '#17181b'); colour('METAL', '#5b5852'); colour('METAL2', '#3c3a38'); colour('HOT', '#3a2a22', 3); colour('EOTS', '#c08a34'); colour('TYRE', '#1d1c1f'); colour('STEEL', '#b9bcc2'); colour('WHITE', '#e9ebec'); colour('LAMP', '#fff2d0', 1); colour('NAVR', '#c03028'); colour('NAVG', '#2f9a5a')
K, S0 = .82, 7.95
def body():
    # s, half width at the chine, height of the chine, top, bottom, how square the top and the bottom are
    T = [[0, .012, -.10, -.09, -.112, 2, 2], [.25, .13, -.095, .015, -.20, 1.9, 1.9], [.8, .33, -.08, .20, -.37, 1.8, 1.9], [1.6, .55, -.05, .41, -.55, 1.75, 2.0], [2.5, .74, -.02, .58, -.70, 1.75, 2.1], [3.6, .93, .02, .72, -.80, 1.8, 2.3], [4.8, 1.08, .08, .86, -.86, 1.8, 2.6], [6.0, 1.22, .14, 1.02, -.90, 1.75, 3.0], [7.2, 1.42, .18, 1.06, -.92, 1.8, 3.2], [8.6, 1.56, .20, 1.02, -.90, 1.9, 3.2], [10.2, 1.58, .20, .94, -.84, 2.0, 3.0], [11.6, 1.48, .19, .84, -.74, 2.0, 2.7], [12.8, 1.22, .16, .76, -.62, 2.0, 2.3], [13.6, .92, .12, .72, -.52, 2.0, 2.1]]
    X = np.concatenate([np.linspace(0, .8, 9)[:-1], np.linspace(.8, 13.6, 58)]); R = []
    for s, (w, yc, yt, yb, nt, nb) in zip(X, spline(T, X)):
        r = []
        for i in range(18): a = i / 18 * math.pi; c, n = math.cos(a), math.sin(a); r.append((math.copysign(abs(c) ** (2 / nt), c) * w, yc + (yt - yc) * n ** (2 / nt), s))
        for i in range(18): a = i / 18 * math.pi; c, n = -math.cos(a), math.sin(a); r.append((math.copysign(abs(c) ** (2 / nb), c) * w, yc - (yc - yb) * n ** (2 / nb), s))
        R.append(r)
    return solid(R, 'GR', True, 34)
def nacelle():  # the side intake: a rounded box with a raked lip and a dark throat
    def ring(s, xi, xo, yt, yb, ch, rake=0, r=.13):
        P = fillet([(xi, yt), (xo - .16, yt), (xo, yt - .32), (xo - ch, yb), (xi, yb)], [0, r, r * 1.4, r, 0], 4); return [(x, y, s + rake * (yt - y) * .62 + rake * (x - xi) * .30) for x, y in P]
    o = solid([ring(4.95, .74, 1.60, .44, -.72, .30, 1), ring(4.99, .74, 1.63, .465, -.745, .30, 1), ring(5.6, .74, 1.70, .50, -.78, .28, .85), ring(6.5, .74, 1.76, .52, -.82, .26, .5), ring(7.6, .74, 1.76, .50, -.84, .26, .2), ring(8.8, .74, 1.70, .44, -.82, .26, 0), ring(10.4, .74, 1.60, .36, -.74, .26, 0), ring(12.2, .60, 1.30, .28, -.58, .26, 0)], lambda i, j: 'EDGE' if i == 0 and j >= 0 else 'BLACK' if j == -1 else 'GR', True, 34)
    t = solid([ring(4.90, .80, 1.545, .385, -.665, .30, 1, .10), ring(6.1, .80, 1.50, .33, -.60, .30, .4, .10)], 'BLACK'); m = o.boolean(t); m.a = [34] * len(m.f)
    bump = Mesh()  # the bump in front of the intake that keeps slow air out
    R = [[(.80 + b * math.cos(a), -.10 + .46 * k * math.sin(a), s) for a in np.linspace(-math.pi / 2, math.pi / 2, 9)] + [(.6, -.10 + .46 * k, s), (.6, -.10 - .46 * k, s)] for s, b, k in [(4.2, .02, .2), (4.7, .16, .75), (5.3, .27, 1), (6.0, .28, 1)]]; bump = solid(R, 'GR', True, 50); return m.join(bump)
def wing(root, tip, y0, y1, th0, th1, c='GR', nose=.04, n=14, le='EDGE', cols=3):
    # root and tip: x, front, back. A thin section with sharp edges and a tape along the front
    R = []
    for t in np.linspace(0, 1, 9):
        x, f, b = (lerp(root[i], tip[i], t) for i in range(3)); y, h = lerp(y0, y1, t), lerp(th0, th1, t); u = [.0, nose, .12, .28, .5, .72, .9, 1.0]; k = [.03, .35, .72, 1, .95, .62, .25, .04]; up = [(x, y + h / 2 * q, lerp(f, b, p)) for p, q in zip(u, k)]; dn = [(x, y - h / 2 * q, lerp(f, b, p)) for p, q in zip(u, k)][::-1]; R.append(up + dn)
    e = {0, 14, 15}; return solid(R, lambda i, j: le if j in e or (i == 7 and cols > 2) else c, True, 30)
def build():
    P = Pack(); b = body(); nac = nacelle(); half = Mesh().join(nac)
    half.join(wing((1.45, 6.55, 12.15), (5.35, 9.30, 11.30), .17, .06, .36, .10)); half.join(wing((1.0, 5.55, 9.2), (1.95, 6.85, 9.4), .19, .17, .22, .16, le='GR', cols=0))
    boom = solid([[(x, y, s) for x, y in fillet([(a, t), (o, t - .10), (o - .10, bt), (a, bt)], .07, 3)] for s, a, o, t, bt in [(10.6, .8, 1.62, .40, -.62), (12.4, .82, 1.62, .34, -.42), (13.9, .92, 1.52, .26, -.18), (14.35, 1.02, 1.42, .20, -.02)]], 'GR', True, 34); half.join(boom)
    fin = wing((0, 10.75, 13.55), (2.42, 12.78, 13.95), 0, 0, .19, .07, le='EDGE'); a = math.radians(27)  # canted out
    def up(q): x, y, s = q; return (1.26 + x * math.sin(a) + y * math.cos(a), .30 + x * math.cos(a) - y * math.sin(a), s)
    ff = Mesh().join(fin, up).outward()
    def band(m, q, c):  # the player's colour near the tip
        return c if c != 'GR' else ('PAINT' if 1.95 < m[1] < 2.42 else c)
    ff.recolour(lambda m, c, q: 'PAINT' if c == 'GR' and 1.72 < m[1] < 2.30 else c); half.join(ff)
    half.join(solid([[(1.26 + dx * w - .02 * 0, .36 - .06, s) for dx in (-1, 1)] + [(1.33 + dx * w * .35, .62, s) for dx in (1, -1)] for s, w in [(10.2, .02), (11.2, .16), (13.2, .16), (14.0, .04)]], 'GR', True, 60))
    whole = Mesh().join(b).join(half).join(half.mirrored()); tr = whole.tree(); L = Mesh(); up1, dn = (0, -1, 0), (0, 1, 0)
    def line(pts, w=.022, c='SEAM', d=up1, side=True):
        for k in ((1, -1) if side else (1,)): L.join(strip(tr, [(x * k, 0, s) for x, s in pts], w, c, d, off=.006))
    saw = lambda x0, x1, s, n, h: [(lerp(x0, x1, i / n), s + (h if i % 2 else 0)) for i in range(n + 1)]
    line(saw(-.62, .62, 1.55, 4, .22), side=False); line([(0, .4), (0, 1.6)], side=False, w=.014); line([(.50, 1.65), (.72, 2.6), (.86, 3.6), (1.0, 4.8)]); line(saw(-.62, .62, 6.35, 4, .24), side=False); line([(.62, 6.35), (.74, 7.6), (.74, 9.9), (.55, 11.6)]); line(saw(-.74, .74, 7.7, 4, .28), side=False); line(saw(-.74, .74, 9.9, 4, .28), side=False); line(saw(-.60, .60, 11.6, 4, .24), side=False); line([(1.45, 5.7), (1.62, 7.0), (1.62, 11.9)]); line([(.74, 8.6), (1.62, 8.6)])
    # flaps, slats and panels on the wing
    le = lambda x: 6.55 + (x - 1.45) * (9.30 - 6.55) / 3.9; te = lambda x: 12.15 - (x - 1.45) * .85 / 3.9
    line([(1.75, le(1.75) + .72), (5.25, le(5.25) + .34)], .03); line([(1.75, te(1.75) - 1.15), (5.0, te(5.0) - .55)], .03); line([(3.45, te(3.45) - .82), (3.45, te(3.45))], .03); line([(5.0, te(5) - .55), (5.0, te(5))], .03); line([(1.75, te(1.75) - 1.15), (1.75, te(1.75))], .03); line([(2.6, le(2.6) + .62), (2.6, te(2.6) - 1.0)], .014); line([(3.9, le(3.9) + .5), (3.9, te(3.9) - .75)], .014)
    for x, s in [(2.0, 9.0), (2.9, 9.2)]: line([(x, s), (x + .42, s + .16), (x + .42, s + .7), (x, s + .54), (x, s)], .012)
    # under the belly: bay doors with saw teeth, gear doors
    for k in (1, -1): L.join(strip(tr, [(k * .10, 0, 6.0), (k * .10, 0, 10.6)], .022, 'SEAM', dn, off=.006)); L.join(strip(tr, [(k * .95, 0, 6.2), (k * 1.02, 0, 10.4)], .022, 'SEAM', dn, off=.006))
    for s in (6.0, 10.5): line(saw(-.98, .98, s, 8, .20), d=dn, side=False)
    line([(-.26, 2.6), (.26, 2.6), (.26, 4.6), (-.26, 4.6), (-.26, 2.6)], d=dn, side=False)
    # the player's stripe and low contrast marks on the wings
    for k in (1, -1):
        L.join(decal(tr, [(k * x, 0, s) for x, s in [(4.15, le(4.15) + .48), (4.55, le(4.55) + .45), (4.55, te(4.55) - .66), (4.15, te(4.15) - .72)]], 'PAINT', up1, .010, 8, fine=.12)); L.join(strip(tr, [(k * .42, 0, 6.8), (k * .42, 0, 11.2)], .16, 'PAINT', up1, .012))
        for i in range(3): L.join(decal(tr, [(k * (2.55 + q * .30 * r), 0, 9.95 + w * .30 * r) for q, w, r in [(math.cos(t), math.sin(t), 1) for t in np.arange(12) / 12 * math.tau]], 'GRL' if i == 0 else 'GRD' if i == 1 else 'GRL', up1, .006 + i * .002)) if i == 0 else None
    skin = Mesh().join(b).join(L)
    # canopy: one clear bubble with a frame around its foot and a bow inside
    C = [[2.55, .03, .50, .565], [2.9, .31, .56, .80], [3.4, .46, .60, 1.06], [4.0, .53, .65, 1.24], [4.7, .54, .72, 1.27], [5.4, .47, .82, 1.20], [6.0, .33, .94, 1.11], [6.4, .10, 1.0, 1.045]]; X = np.linspace(2.55, 6.4, 26); cs = spline(C, X); col = lambda i, j: 'GR' if X[i] > 5.35 else ('GRD' if j in (0, 1, 14, 15) or abs(X[i] - 5.25) < .12 else 'GOLDHI' if 9 <= j <= 11 and X[i] > 3.0 else 'GOLDGL')
    R = [[(math.cos(a) * w * (1 if .15 < a < 2.99 else 1.03), y0 - .16 + (y1 - y0 + .16) * math.sin(a) ** .86, s) for a in np.linspace(0, math.pi, 17)] for s, (w, y0, y1) in zip(X, cs)]; can = loft(R, col, False, False, 60)
    can = face_to2(can, (0, .6, 4.4)); skin.join(can)
    # the pilot's bow seen through the glass, and the saw tooth where the glass ends
    skin.join(strip(can.tree(), [(-.6, 0, 3.55), (0, 0, 3.42), (.6, 0, 3.55)], .05, 'GRD', up1, .006, .05))
    # sensors: the gold one under the nose, windows around the body
    e = solid([[(x * k, y, s) for x, y in [(-.19, -.60), (-.10, -.86 + (0 if k > .5 else .15)), (.10, -.86 + (0 if k > .5 else .15)), (.19, -.60)]] for s, k in [(1.95, .35), (2.25, 1), (2.75, 1), (3.05, .5)]], lambda i, j: 'EOTS' if j == 1 or i == 0 else 'GOLDGL', True, 10); skin.join(e); skin.join(box(0, .56, 2.38, .16, .05, .22, 'GOLDGL', .015))
    for k in (1, -1): skin.join(decal(tr, [(k * .55, .05, 1.8), (k * .55, .13, 1.98), (k * .55, .05, 2.16), (k * .55, -.03, 1.98)], 'BLACK', (-k, 0, 0), .006, 2))
    skin.join(cyl(-1.42, .60, 6.6, .10, 1.5, 'z', 'GR', 12, .07, .02)); skin.join(cyl(-1.42, .60, 5.83, .055, .05, 'z', 'BLACK', 10))  # the bulge of the gun
    P.split(skin, lambda x, y, z: 'jet1' if z < -2.6 else 'jet2' if z < 1.6 else 'jet3', K, (0, 0, -S0 * K)); P.put('jetL', half.mirrored(), K, (0, 0, -S0 * K)); P.put('jetR', half, K, (0, 0, -S0 * K))
    # the engine: petals with saw teeth
    n = 15; m = Mesh(); q = lambda a, r, z: (math.cos(a) * r, .10 + math.sin(a) * r, z)
    for i in range(n):
        a = [(i + k) / n * math.tau for k in (0, .06, .5, .94, 1)]; S = [(.80, 13.1), (.775, 13.6), (.70, 14.15), (.62, 14.52)]; v, f, c = [], [], []
        for r, z in S: v += [q(a[0], r * .975, z), q(a[1], r, z), q(a[2], r * 1.012, z), q(a[3], r, z), q(a[4], r * .975, z)]
        for j in range(3): f += [(j * 5 + k, j * 5 + k + 1, j * 5 + k + 6, j * 5 + k + 5) for k in range(4)]; c += ['METAL2', 'METAL', 'METAL', 'METAL2']
        v += [q(a[2], .565, 14.80), q(a[0], .57, 14.50), q(a[2], .575, 14.50), q(a[4], .57, 14.50), q(a[0], .53, 13.5), q(a[4], .53, 13.5)]; f += [(15, 16, 17, 20), (17, 18, 19, 20)]; c += ['METAL'] * 2; f += [(20, 22, 21), (20, 23, 22), (21, 22, 23, 25, 24)]; c += ['METAL2'] * 3
        g = Mesh().add(v, f, c, 24); o = []
        for w, c in enumerate(g.f): e = [Vector(g.v[k]) for k in c[:3]]; nn = (e[1] - e[0]).cross(e[2] - e[0]); mid = sum((Vector(g.v[k]) for k in c), Vector()) / len(c) - Vector((0, .10, 0)); mid.z = 0; o.append(c if (nn.dot(mid) > 0) == (w < 14) else tuple(reversed(c)))
        g.f = o; m.join(g)
    m.join(lathe([(13.05, .84), (13.2, .82), (13.2, .60)], 'GRD', 'z', 40, (0, .10, 0))); m.join(lathe([(13.62, .53), (13.64, .02)], 'HOT', 'z', 24, (0, .10, 0))); m.join(lathe([(13.55, .10), (13.95, .02)], 'METAL2', 'z', 12, (0, .10, 0))); P.put('jetN', m, K, (0, 0, -S0 * K))
    st = wing((0, 11.95, 14.95), (2.05, 13.55, 15.25), 0, 0, .15, .05); hinge = (1.42, .10, 13.45); g = Mesh().join(st, lambda q: (q[0] + .06, q[1], q[2] - hinge[2])).outward(); st2 = g.tree(); g.join(strip(st2, [(.35, 0, -1.0), (.35, 0, 1.45)], .02, 'SEAM')); g.join(cyl(.02, 0, 0, .13, .22, 'x', 'GRD', 14, None, .02)); P.put('stabR', g, K); P.put('stabL', g.mirrored(), K)
    # undercarriage, with the doors open. The origin is the middle of the aircraft
    G = Mesh(); yb = -1.62 / K; y = yb + .28
    G.join(cyl(0, -1.05, 3.55, .055, 1.0, 'y', 'STEEL', 12)).join(cyl(0, -.72, 3.55, .085, .5, 'y', 'WHITE', 12)).join(tube([(0, -.8, 3.6), (0, -.62, 4.4)], .035, 'WHITE')).join(box(0, -1.32, 3.55, .26, .07, .09, 'WHITE', .015)).join(cyl(0, -1.0, 3.42, .07, .05, 'z', 'LAMP', 12))
    wheel = lambda x, z, r, w: lathe([(-w / 2, r * .62), (-w / 2 + .01, r * .9), (-w / 4, r), (w / 4, r), (w / 2 - .01, r * .9), (w / 2, r * .62)], 'TYRE', 'x', 26, (x, yb + r, z)).join(lathe([(-w / 2 - .012, .02), (-w / 2 - .005, r * .6), (w / 2 + .005, r * .6), (w / 2 + .012, .02)], 'WHITE', 'x', 18, (x, yb + r, z)))
    for k in (1, -1):
        G.join(wheel(k * .14, 3.62, .27, .12)); G.join(wheel(k * 1.72, 8.75, .38, .26)); G.join(tube([(k * 1.18, -.62, 8.6), (k * 1.52, -1.30, 8.75), (k * 1.52, yb + .40, 8.75)], .075, 'WHITE')).join(tube([(k * .9, -.7, 9.3), (k * 1.5, -1.3, 8.8)], .035, 'STEEL')); G.join(box(k * 1.98, -.98, 8.7, .03, .72, 1.3, 'GR', .01).turned('z', k * .18, (k * 1.98, -.7, 8.7))); G.join(box(k * .32, -1.0, 3.9, .02, .42, 1.5, 'GR', .008))
    P.put('jetG', G, K, (0, 0, -S0 * K)); return P
def face_to2(m, c):
    c = Vector(c); o = []
    for q in m.f: a, b, d = (Vector(m.v[i]) for i in q[:3]); mid = sum((Vector(m.v[i]) for i in q), Vector()) / len(q) - c; o.append(q if (b - a).cross(d - a).dot(mid) > 0 else tuple(reversed(q)))
    m.f = o; return m
if __name__ == '__main__': build().write(sys.argv[1])
