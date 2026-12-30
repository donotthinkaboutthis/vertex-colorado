# The 1967 fastback in real metres: nose at z -2.33, x to the side, y up from the road. Wheels, bumpers, glass and lamps are parts of their own so that they can break.
from kit import *
colour('CHR', '#d9dbe0'); colour('CHR2', '#a9adb5'); colour('BLACK', '#17181b'); colour('DARK', '#26262b'); colour('SEAM', '#2a1512'); colour('GLASS', '#22384a', .3); colour('GLASSHI', '#3d5f78', .3); colour('STRIPE', '#f1ece2'); colour('LAMP', '#fff2d0', 1); colour('TAIL', '#a01b16', 2); colour('AMBER', '#e8a24a'); colour('TYRE', '#1d1c1f'); colour('TYRE2', '#2b2a2d'); colour('MAG', '#7f838b'); colour('REDLINE', '#a8332a'); colour('STEEL', '#55565e'); colour('PLATE', '#3c6b4a')
WF, WR, WY, RW = -1.37, 1.37, .335, .335
T = [[-2.30, .815, .43, .765, .80], [-2.2, .845, .36, .80, .845], [-2.0, .87, .30, .835, .885], [-1.7, .89, .25, .86, .92], [-1.37, .90, .23, .872, .942], [-.75, .905, .215, .88, .96], [0, .90, .21, .882, .925], [.55, .905, .21, .892, .93], [1.0, .918, .215, .93, .955], [1.37, .92, .23, .945, .975], [1.8, .905, .29, .94, .978], [2.1, .885, .35, .925, .968], [2.28, .865, .41, .91, .96]]
SEC = [(0, .80), (.05, .90), (.13, .955), (.26, .982), (.42, .978), (.60, .968), (.655, .985), (.675, 1.0), (.72, .998), (.84, .985), (.93, .962), (.98, .935), (1.0, .90)]
TOP = [.80, .66, .50, .36, .30, .18, 0]
def lean(x, y, z): # the front leans forward at the top, the tail leans back, both faces are a little pointed in the middle
    k = smooth((-z - 1.95) / .3); r = smooth((z - 1.95) / .3); return (x, y, z - k * ((y - .60) * .22 - x * x * .06 + .02) + r * ((y - .62) * .20 - x * x * .05))
def shell():
    X = np.unique(np.concatenate([np.linspace(-2.30, 2.28, 64), [-2.29, -2.27, 2.27, 2.25]])); R = []
    for z, (w, yb, ys, yc) in zip(X, spline(T, X)):
        h = [(w * kx, yb + (ys - yb) * ky) for ky, kx in SEC]; bulge = .022 * smooth((-.80 - z) / .2) * smooth((z + 2.1) / .5)
        for t in TOP: h.append((w * t, ys + (yc - ys) * (1 - (t / .9) ** 2.4) + (bulge if t <= .30 else 0)))
        e = smooth((-2.24 - z) / .06) * .02 + smooth((z - 2.235) / .045) * .012; h = [(x - math.copysign(e, x) if x else 0, y - e * (1 if y > .6 else -1)) for x, y in h]; R.append([(x, y, z) for x, y in h] + [(-x, y, z) for x, y in h[::-1][1:]])
    return loft(R, lambda i, j: 'PAINT').warp(lean).outward()
H = [[-.86, .93], [-.80, .957], [-.28, 1.262], [-.12, 1.295], [.25, 1.322], [.6, 1.312], [.95, 1.262], [1.3, 1.178], [1.65, 1.072], [1.98, .972], [2.08, .945]]
side = lambda y, z: lerp(.80, .735, smooth((z - .9) / 1.1)) - (y - .90) * .56  # the side of the cabin leans in
def cabin():
    X = np.unique(np.concatenate([np.linspace(-.86, 2.08, 44), [-.84, -.82]])); R = []
    for z, (h,) in zip(X, spline(H, X)):
        yb = .80; P = [(side(yb, z), yb)] + [(side(y, z), y) for y in (lerp(yb, h - .055, t) for t in (.35, .7, 1))]; x1, y1 = P[-1]; P += [(x1 - .012, y1 + .022), (x1 - .038, h - .012), (x1 - .085, h)] + [(x1 * t, h + .012 * (1 - t * t)) for t in (.72, .45, .2, 0)]; R.append([(x, y, z + .10 * x * x * (1 if z < .2 else -1.2 if z > 1 else 0) * 1.0) for x, y in P] + [(-x, y, z + .10 * x * x * (1 if z < .2 else -1.2 if z > 1 else 0)) for x, y in P[::-1][1:]])
    return loft(R, 'PAINT', True, True, 32).outward()
def wheel():
    m = lathe([(-.108, .215), (-.112, .24), (-.108, .30), (-.090, .325), (-.055, .335), (.055, .335), (.090, .325), (.108, .30), (.112, .24), (.108, .215)], lambda i, j: 'REDLINE' if i == 8 and j >= 0 and False else 'TYRE', 'x', 40, ang=30, caps=False); m.join(lathe([(.1105, .262), (.1135, .268), (.1135, .275), (.110, .280)], 'REDLINE', 'x', 40, caps=False)); m.join(lathe([(-.10, .22), (.104, .22), (.112, .208), (.108, .196), (.05, .188), (.02, .05), (-.10, .05)], lambda i, j: 'CHR' if i in (1, 2, 3) else 'DARK', 'x', 36, ang=30))
    for i in range(12): a = i / 12 * math.tau; m.join(box(0, .3265, 0, .17, .02, .010, 'TYRE2', 0).turned('x', a))
    for i in range(5): # spokes that swell towards the rim
        s = plate(fillet([(-.026, .03), (-.020, .11), (-.034, .192), (.034, .192), (.020, .11), (.026, .03)], [.01, .03, .01, .01, .03, .01]), .035, 'MAG', .007).warp(lambda x, y, z: (x + .070 + .022 * smooth((.19 - y) / .16), y, z)); m.join(s.turned('x', i / 5 * math.tau))
    m.join(cyl(.092, 0, 0, .042, .05, 'x', 'CHR', 18, .034, .006))
    for i in range(5): a = (i + .5) / 5 * math.tau; m.join(cyl(.093, math.cos(a) * .053, math.sin(a) * .053, .008, .02, 'x', 'CHR2', 6))
    return m
def build():
    P = Pack(); b = shell(); drop = (0, -1, 0)
    for z in (WF, WR): # arches with a dark well behind
        k = cyl(0, WY + .02, z, .392, 3, 'x', 'BLACK', 40); inner = box(0, .5, z, 1.16, 2, 1.2, 'BLACK'); b = b.boolean(k.boolean(inner))
    mouth = plate(fillet([(-.63, .50), (-.63, .745), (.63, .745), (.63, .50)], .05), .34, 'BLACK', 0, -2.36, axis='z'); b = b.boolean(mouth)
    tail = plate(fillet([(-.74, .60), (-.74, .855), (.74, .855), (.74, .60)], .03), .10, 'PAINT', 0, 2.32, axis='z'); b = b.boolean(tail); b.a = [32] * len(b.f)
    tr = b.tree(); L = Mesh(); C = cabin(); ct = C.tree(); both = (1, -1)
    # grooves between the panels
    for k in both:
        for P0, w in [([(-.62, .885), (-.635, .60), (-.60, .27)], .012), ([(.56, .895), (.575, .62), (.50, .27)], .012), ([(-.62, .27), (.50, .27)], .010)]: L.join(strip(tr, [(k * 2, y, z) for z, y in P0], w, 'SEAM', (-k, 0, 0), .003, .06))
        L.join(strip(tr, [(k * .795, 0, -2.12), (k * .80, 0, -.80)], .012, 'SEAM', drop, .003)); L.join(strip(tr, [(k * .70, 0, 1.97), (k * .74, 0, 2.27)], .012, 'SEAM', drop, .003))
        for z in (WF, WR): # rolled lips of the arches
            A = [(k * (np.interp(z + math.cos(a) * .40, [q[0] for q in T], [q[1] for q in T]) * .985), WY + .02 + math.sin(a) * .40, z + math.cos(a) * .40) for a in np.linspace(-.12, math.pi + .12, 26)]; pts = []
            for q in A: h = tr.ray_cast(Vector((k * 2, q[1], q[2])), Vector((-k, 0, 0)), 3); pts.append((h[0].x + k * .001, q[1], q[2]) if h[0] else q)
            b.join(tube(pts, .012, 'PAINT', 6))
        sc = solid([[(k * x, y, z) for x, y in fillet([(.84, .46), (.84, .72), (o, .70), (o, .50)], [0, 0, .03, .03], 3)] for z, o in [(.74, .905), (.735, .945), (.76, .950), (.98, .925), (1.02, .90)]], lambda i, j: 'BLACK' if j == -1 else 'PAINT', True, 35); L.join(sc)  # scoop ahead of the rear wheel
        L.join(box(k * .915, .72, .43, .022, .024, .15, 'CHR', .006)); L.join(box(k * .905, .715, .50, .02, .034, .034, 'CHR', .008))
        L.join(decal(tr, [(k * 2, .37, -.93), (k * 2, .37, .92), (k * 2, .335, .92), (k * 2, .335, -.93)], 'STRIPE', (-k, 0, 0), .004, 2))
    L.join(strip(tr, [(-.79, 0, -2.12), (.79, 0, -2.12)], .012, 'SEAM', drop, .003)); L.join(strip(tr, [(-.80, 0, -.885), (.80, 0, -.885)], .014, 'BLACK', drop, .003)); L.join(strip(tr, [(-.70, 0, 2.06), (.70, 0, 2.06)], .012, 'SEAM', drop, .003))
    for k in both:  # stripes over the hood, the roof and the tail, vents in the hood
        for tree, z0, z1 in [(tr, -2.31, -.90), (ct, -.27, .93), (ct, 1.69, 2.02), (tr, 2.06, 2.275)]: L.join(strip(tree, [(k * .17, 0, z0), (k * .17, 0, z1)], .19, 'STRIPE', drop, .006, .05, maxgap=.12))
        v = Mesh().join(plate(fillet([(-.055, -1.42), (-.055, -1.08), (.055, -1.05), (.055, -1.45)], .02), .05, 'PAINT', .008, 0, axis='y')); v = v.moved(k * .17, 0, 0); h = tr.ray_cast(Vector((k * .17, 3, -1.2)), Vector((0, -1, 0)), 5)[0].y; L.join(v.moved(0, h + .004, 0)); L.join(plate(fillet([(k * .17 - .036, -1.40), (k * .17 - .036, -1.11), (k * .17 + .036, -1.09), (k * .17 + .036, -1.42)], .012), .01, 'BLACK', 0, h + .031, axis='y'))
        L.join(tube([(k * .06 + .12, .985, -.86), (k * .30 + .12, 1.02, -.735)], .006, 'BLACK', 5))
    sp = solid([[(x, y, z) for z, y in q] for x, q in [(x, [(2.10, .975 - x * x * .05), (2.29 - x * x * .05, 1.005 - x * x * .05), (2.335 - x * x * .05, 1.00 - x * x * .05), (2.29 - x * x * .05, .95 - x * x * .05)]) for x in np.linspace(-.80, .80, 11)]], 'PAINT', True, 30); L.join(sp)
    whole = Mesh().join(b).join(L); P.split(whole, lambda x, y, z: 'car1' if z < -.75 else 'car2' if z < .95 else 'car3')
    # the cabin with its glass and bright trims
    G = Mesh(); W = Mesh(); ws = [(.665, -.78), (.545, -.265), (-.545, -.265), (-.665, -.78)]; W.join(decal(ct, [(x, 0, z + .10 * x * x) for x, z in fillet(ws, .05, 3)], 'GLASS', drop, .004, 10)); G.join(strip(ct, [(x, 0, z + .10 * x * x) for x, z in fillet(ws, .05, 3)], .022, 'CHR', drop, .008, .06, closed=True)); W.join(decal(ct, [(-.34, 0, -.70), (-.14, 0, -.32), (-.02, 0, -.32), (-.20, 0, -.70)], 'GLASSHI', drop, .007, 6))
    rw = [(.53, 1.02), (.565, 1.66), (-.565, 1.66), (-.53, 1.02)]; W.join(decal(ct, [(x, 0, z - .10 * x * x) for x, z in fillet(rw, .06, 3)], 'GLASS', drop, .004, 10)); G.join(strip(ct, [(x, 0, z - .10 * x * x) for x, z in fillet(rw, .06, 3)], .020, 'CHR', drop, .008, .06, closed=True)); W.join(decal(ct, [(.10, 0, 1.10), (.22, 0, 1.10), (.30, 0, 1.58), (.16, 0, 1.58)], 'GLASSHI', drop, .007, 6))
    for k in both:
        q = [(-.545, .955), (-.08, 1.215), (.50, 1.225), (.60, 1.11), (.60, .955)]; o = [(k * 2, y, z) for z, y in fillet(q, [.02, .10, .05, .05, .03], 4)]; W.join(decal(ct, o, 'GLASS', (-k, 0, 0), .004, 8)); G.join(strip(ct, o, .020, 'CHR', (-k, 0, 0), .008, .05, closed=True)); G.join(strip(ct, [(k * 2, .955, -.26), (k * 2, 1.13, -.235)], .016, 'CHR', (-k, 0, 0), .007, .05)); W.join(decal(ct, [(k * 2, .98, .0), (k * 2, 1.19, .12), (k * 2, 1.19, .20), (k * 2, .98, .08)], 'GLASSHI', (-k, 0, 0), .007, 4))
        for i in range(5): z = .74 + i * .062; yt = 1.19 - i * .028; G.join(strip(ct, [(k * 2, .985, z + .035), (k * 2, yt, z)], .034, 'BLACK', (-k, 0, 0), .004, .05)); G.join(strip(ct, [(k * 2, .985, z + .053), (k * 2, yt, z + .018)], .008, 'PAINT', (-k, 0, 0), .014, .05))
    P.put('cab', Mesh().join(C).join(G)); P.put('glass', W)
    for n, k in (('mirL', -1), ('mirR', 1)): m = lathe([(-.045, .012), (-.02, .045), (.012, .056), (.022, .054)], 'CHR', 'z', 18, (k * .955, .985, -.40)); m.join(lathe([(.0225, .048), (.024, .02)], 'GLASSHI', 'z', 16, (k * .955, .985, -.40))); m.join(tube([(k * .87, .90, -.42), (k * .945, .955, -.41)], .011, 'CHR', 6)); P.put(n, m)
    # the face: fine horizontal bars, a frame in the middle, round lamps deep in their corners
    F = Mesh(); F.join(box(0, .622, -2.225, 1.26, .26, .02, 'BLACK'))
    for i in range(7): F.join(box(0, .525 + i * .034, -2.245, 1.24, .006, .02, 'STEEL'))
    for i in range(17): F.join(box(-.60 + i * .075, .622, -2.24, .005, .24, .016, 'STEEL'))
    fr = plate(fillet([(-.155, .545), (-.18, .70), (.18, .70), (.155, .545)], .03), .035, 'CHR', .004, -2.285, axis='z', holes=[fillet([(-.135, .562), (-.158, .683), (.158, .683), (.135, .562)], .025)]); F.join(fr); F.join(box(0, .622, -2.29, .13, .045, .02, 'CHR', .012)); F.join(box(-.40, .622, -2.275, .44, .018, .02, 'CHR', .004)); F.join(box(.40, .622, -2.275, .44, .018, .02, 'CHR', .004))
    mo = fillet([(-.63, .50), (-.63, .745), (.63, .745), (.63, .50)], .05); F.join(tube([(x, y, lean(x, y, -2.30)[2] - .004) for x, y in mo + mo[:1]], .010, 'CHR', 6)); P.put('face', F)
    for n, k in (('lampL', -1), ('lampR', 1)): m = lathe([(-.028, .075), (-.036, .092), (-.03, .104), (.03, .108)], 'CHR', 'z', 26, (k * .725, .625, -2.285)); m.join(lathe([(-.034, .02), (-.030, .06), (-.018, .084), (.01, .086)], 'LAMP', 'z', 22, (k * .725, .625, -2.285), 50)); P.put(n, m)
    def bar(z, y, zc, hw, r, s):  # a slim blade that wraps around the corners
        pts = [(s2 * x, y, z + s * (x * x * .06)) for s2, x in [(-1, hw * t) for t in (1, .8, .5, .2)] + [(1, hw * t) for t in (.2, .5, .8, 1)]]; e = z + s * .30; pts = [(-hw - .045, y, e)] + [(-hw - .035, y, z + s * .10)] + pts[0:] + [(hw + .035, y, z + s * .10), (hw + .045, y, e)]; R = []
        for i, p in enumerate(pts):
            a, c = np.array(pts[max(0, i - 1)]), np.array(pts[min(len(pts) - 1, i + 1)]); t = (c - a) / np.linalg.norm(c - a); o = np.array([t[2], 0, -t[0]]); R.append([tuple(np.array(p) + o * u * r + np.array([0, v * r * 1.35, 0])) for u, v in fillet([(-.35, -1), (.8, -.75), (1, 0), (.8, .75), (-.35, 1)], .25, 2)])
        return solid(R, 'CHR', True, 35)
    m = bar(-2.375, .435, 0, .80, .042, 1); [m.join(box(k * .30, .44, -2.41, .035, .13, .05, 'CHR', .012)) for k in both]; P.put('bumpF', m); m = bar(2.36, .50, 0, .83, .042, -1); [m.join(box(k * .32, .505, 2.395, .035, .13, .05, 'CHR', .012)) for k in both]; P.put('bumpR', m.outward())
    U = Mesh().join(box(0, .355, -2.24, 1.42, .11, .12, 'PAINT', .03)); U.join(box(0, .30, -2.18, 1.5, .05, .2, 'DARK', .01)); [U.join(cyl(k * .55, .365, -2.305, .036, .03, 'z', 'AMBER', 14)) for k in both]; U.join(box(0, .24, 0, 1.40, .10, 3.6, 'BLACK')); U.join(box(0, .27, 1.95, .9, .14, .5, 'BLACK', .03))
    U.join(box(0, .385, 2.24, 1.4, .10, .10, 'PAINT', .03)); U.join(box(0, .385, 2.30, .32, .15, .012, 'PLATE', .003)); U.join(box(0, .385, 2.307, .24, .05, .004, 'STRIPE')); [U.join(lathe([(-.2, .034), (.05, .036), (.062, .040), (.062, .030), (-.05, .028)], lambda i, j: 'BLACK' if i >= 3 else 'CHR', 'z', 16, (k * .47, .265, 2.30))) for k in both]; P.put('under', U)
    A = Mesh().join(box(0, .728, 2.272, 1.47, .235, .012, 'PAINT')); A.join(cyl(0, .728, 2.30, .082, .035, 'z', 'CHR', 28, .074, .006)); A.join(cyl(0, .728, 2.32, .05, .012, 'z', 'DARK', 20)); P.put('rear', A)
    for n, k in (('tailL', -1), ('tailR', 1)):
        m = Mesh()
        for i in range(3): x = k * (.365 + i * .125); m.join(box(x, .728, 2.285, .092, .195, .03, 'CHR', .012)); m.join(box(x, .728, 2.298, .066, .165, .03, 'TAIL', .012))
        P.put(n, m)
    w = wheel(); P.put('wheelR', w); P.put('wheelL', w.mirrored()); return P
if __name__ == '__main__': build().write(sys.argv[1])
