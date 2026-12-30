# A small modelling kit on top of numpy and Blender: everything is a list of polygons with a colour, shading comes from the angle between faces.
import bpy, bmesh, gzip, json, math, struct, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PAL = {}  # name: (r, g, b, glow) in sRGB hex, PAINT is the marker for the colour the player picks
def colour(name, h, glow=0): PAL[name] = (h, glow); return name
colour('PAINT', '#ff00ff')
lerp = lambda a, b, t: a + (b - a) * t
def smooth(t): t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)

class Mesh:
    def __init__(s): s.v = []; s.f = []; s.c = []; s.a = []  # a: crease angle of every face
    def add(s, v, f, c, ang=40):
        o = len(s.v); s.v += [tuple(map(float, q)) for q in v]; s.f += [tuple(i + o for i in q) for q in f]; s.c += (c if isinstance(c, list) else [c] * len(f)); s.a += [ang] * len(f); return s
    def join(s, m, M=None, flip=False):
        o = len(s.v); s.v += [tuple(M(q)) for q in m.v] if M else m.v; s.f += [tuple(i + o for i in (reversed(q) if flip else q)) for q in m.f]; s.c += m.c; s.a += m.a; return s
    def mirrored(s): m = Mesh(); m.join(s, lambda q: (-q[0], q[1], q[2]), True); return m
    def both(s): m = Mesh(); m.join(s); m.join(s, lambda q: (-q[0], q[1], q[2]), True); return m
    def moved(s, x=0, y=0, z=0, k=1): m = Mesh(); m.join(s, lambda q: (q[0] * k + x, q[1] * k + y, q[2] * k + z)); return m
    def turned(s, ax, a, at=(0, 0, 0)):
        c, n = math.cos(a), math.sin(a); i, j = {'x': (1, 2), 'y': (2, 0), 'z': (0, 1)}[ax]
        def T(q): q = [q[0] - at[0], q[1] - at[1], q[2] - at[2]]; u, v = q[i], q[j]; q[i] = u * c - v * n; q[j] = u * n + v * c; return (q[0] + at[0], q[1] + at[1], q[2] + at[2])
        m = Mesh(); m.join(s, T); return m
    def recolour(s, f): s.c = [f(np.mean([s.v[i] for i in q], 0), c, q) for q, c in zip(s.f, s.c)]; return s
    def warp(s, f): s.v = [tuple(f(*q)) for q in s.v]; return s
    # ---- Blender in the middle ----
    def bm(s):
        b = bmesh.new(); vs = [b.verts.new(q) for q in s.v]; names = sorted(set(s.c)); lay = b.faces.layers.int.new('c'); la = b.faces.layers.float.new('a')
        for q, c, a in zip(s.f, s.c, s.a):
            try: f = b.faces.new([vs[i] for i in q]); f[lay] = names.index(c); f[la] = a
            except ValueError: pass
        s._n = names; return b
    @staticmethod
    def of(b, names):
        m = Mesh(); b.verts.index_update(); lay = b.faces.layers.int.get('c'); la = b.faces.layers.float.get('a'); m.v = [tuple(v.co) for v in b.verts]; m.f = [tuple(v.index for v in f.verts) for f in b.faces]; m.c = [names[f[lay]] for f in b.faces]; m.a = [f[la] or 40 for f in b.faces]; b.free(); return m
    def weld(s, d=1e-4): b = s.bm(); bmesh.ops.remove_doubles(b, verts=b.verts, dist=d); return Mesh.of(b, s._n)
    def outward(s): b = s.bm(); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.recalc_face_normals(b, faces=b.faces); return Mesh.of(b, s._n)
    def bevel(s, w, seg=2, ang=35):
        b = s.bm(); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.recalc_face_normals(b, faces=b.faces); e = [q for q in b.edges if len(q.link_faces) == 2 and q.calc_face_angle(0) > math.radians(ang)]
        if e: bmesh.ops.bevel(b, geom=e, offset=w, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True, material=-1)
        return Mesh.of(b, s._n)
    def subdiv(s, n=1, crease=None):
        b = s.bm(); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); me = bpy.data.meshes.new('t'); lay = b.faces.layers.int.get('c')
        for f in b.faces: f.material_index = f[lay]; f.smooth = True
        if crease is not None:
            cl = b.edges.layers.float.new('crease_edge')
            for q in b.edges:
                if len(q.link_faces) != 2 or q.calc_face_angle(0) > math.radians(crease): q[cl] = 1.
        b.to_mesh(me); b.free(); ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob); [me.materials.append(None) for _ in s._n]; md = ob.modifiers.new('s', 'SUBSURF'); md.levels = md.render_levels = n; dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); m2 = ev.to_mesh(); m = Mesh(); m.v = [tuple(v.co) for v in m2.vertices]; m.f = [tuple(p.vertices) for p in m2.polygons]; m.c = [s._n[p.material_index] for p in m2.polygons]; m.a = [40] * len(m.f); ev.to_mesh_clear(); bpy.data.objects.remove(ob); return m
    def boolean(s, o, op='DIFFERENCE'):
        obs = []; names = sorted(set(s.c) | set(o.c))
        for q in (s, o):
            b = q.bm(); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.recalc_face_normals(b, faces=b.faces); lay = b.faces.layers.int.get('c')
            for f in b.faces: f.material_index = names.index(q._n[f[lay]])
            me = bpy.data.meshes.new('b'); b.to_mesh(me); b.free(); ob = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(ob); [me.materials.append(bpy.data.materials.get(n) or bpy.data.materials.new(n)) for n in names]; obs.append(ob)
        md = obs[0].modifiers.new('b', 'BOOLEAN'); md.object = obs[1]; md.operation = op; md.solver = 'EXACT'; dg = bpy.context.evaluated_depsgraph_get(); ev = obs[0].evaluated_get(dg); m2 = ev.to_mesh(); m = Mesh(); m.v = [tuple(v.co) for v in m2.vertices]; m.f = [tuple(p.vertices) for p in m2.polygons]; ms = [k.name if k else names[0] for k in m2.materials]; m.c = [ms[p.material_index] for p in m2.polygons]; m.a = [s.a[0] if s.a else 40] * len(m.f); ev.to_mesh_clear(); [bpy.data.objects.remove(q) for q in obs]; return m
    def tree(s): return BVHTree.FromPolygons([Vector(q) for q in s.v], s.f)
    # triangles with shading, ready to be packed
    def tris(s, scale=1.0):
        v = np.array(s.v, float); T, C, A, Fi = [], [], [], []
        for k, (q, c, a) in enumerate(zip(s.f, s.c, s.a)):
            if len(q) == 4:
                p = v[list(q)]; o = ((0, 1, 2), (0, 2, 3)) if np.sum((p[0] - p[2]) ** 2) <= np.sum((p[1] - p[3]) ** 2) else ((0, 1, 3), (1, 2, 3)); t = [(q[i], q[j], q[l]) for i, j, l in o]
            elif len(q) == 3: t = [q]
            else:
                from mathutils.geometry import tessellate_polygon
                t = [(q[i], q[j], q[l]) for i, j, l in tessellate_polygon([[Vector(v[i]) for i in q]])]; n0 = np.zeros(3)
                for i in range(len(q)): n0 += np.cross(v[q[i]], v[q[(i + 1) % len(q)]])
                t = [(x if np.dot(np.cross(v[x[1]] - v[x[0]], v[x[2]] - v[x[0]]), n0) > 0 else x[::-1]) for x in t]
            T += t; C += [c] * len(t); A += [a] * len(t)
        T = np.array(T); n = np.cross(v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]); ar = np.linalg.norm(n, axis=1); ok = ar > 1e-10; T, n, ar = T[ok], n[ok], ar[ok]; C = [c for c, o in zip(C, ok) if o]; A = np.cos(np.radians(np.array(A)[ok])); u = n / ar[:, None]
        key = np.round(v * 5000).astype(np.int64); _, vid = np.unique(key, axis=0, return_inverse=True); vid = vid.ravel(); by = {}
        for i, t in enumerate(T):
            for q in t: by.setdefault(vid[q], []).append(i)
        N = np.zeros((len(T), 3, 3))
        for i, t in enumerate(T):
            for j in range(3):
                l = np.array(by[vid[t[j]]]); m = u[l] @ u[i] > A[i]; w = n[l[m]].sum(0); N[i, j] = w / (np.linalg.norm(w) or 1)
        return v[T] * scale, N, C

# ---- shapes ----
def loft(R, c, caps=True, closed=True, ang=40):  # rings of equal length
    m = Mesh(); n = len(R[0]); v = [q for r in R for q in r]; f = []; col = []
    for i in range(len(R) - 1):
        for j in range(n if closed else n - 1): k = (j + 1) % n; f.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j)); col.append(c(i, j) if callable(c) else c)
    if caps: f += [tuple(range(n))[::-1], tuple((len(R) - 1) * n + j for j in range(n))]; col += [c(0, -1), c(len(R) - 2, -2)] if callable(c) else [c, c]
    m.add(v, f, col, ang); return m
def solid(R, c, caps=True, ang=40): return loft(R, c, caps, True, ang).outward()
def spline(K, x):  # smooth curves through the rows of K, first column is x
    K = np.array(K, float); t = K[:, 0]; Y = K[:, 1:]; n = len(t); d = np.diff(Y, axis=0) / np.diff(t)[:, None]; M = np.zeros_like(Y); M[0] = d[0]; M[-1] = d[-1]
    for i in range(1, n - 1): h0, h1 = t[i] - t[i - 1], t[i + 1] - t[i]; a, b = d[i - 1], d[i]; same = a * b > 0; w1, w2 = 2 * h1 + h0, h1 + 2 * h0; M[i] = np.where(same, (w1 + w2) / np.where(same, w1 / np.where(a == 0, 1, a) + w2 / np.where(b == 0, 1, b), 1), 0)
    x = np.atleast_1d(np.asarray(x, float)); i = np.clip(np.searchsorted(t, x) - 1, 0, n - 2); h = (t[i + 1] - t[i])[:, None]; u = ((x - t[i]) / (t[i + 1] - t[i]))[:, None]; return (2 * u ** 3 - 3 * u ** 2 + 1) * Y[i] + (u ** 3 - 2 * u ** 2 + u) * h * M[i] + (-2 * u ** 3 + 3 * u ** 2) * Y[i + 1] + (u ** 3 - u ** 2) * h * M[i + 1]
def box(x, y, z, w, h, d, c, bev=0, seg=2, ang=40):
    a, b, e = w / 2, h / 2, d / 2; m = Mesh().add([(x + i * a, y + j * b, z + k * e) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], c, ang); return m.bevel(bev, seg) if bev else m
def lathe(P, c, axis='z', n=24, at=(0, 0, 0), ang=40, a0=0, caps=True):  # P: list of (along, radius)
    R = [];
    for o, r in P:
        g = []
        for i in range(n): a = a0 + i / n * math.tau; u, v = math.cos(a) * r, math.sin(a) * r; q = {'x': (o, u, v), 'y': (v, o, u), 'z': (u, v, o)}[axis]; g.append((q[0] + at[0], q[1] + at[1], q[2] + at[2]))
        R.append(g)
    return loft(R, c, caps, True, ang).weld(1e-5).outward()
def cyl(x, y, z, r, l, axis, c, n=20, r2=None, bev=0, ang=40):
    r2 = r if r2 is None else r2; return lathe([(-l / 2, r - bev), (-l / 2 + bev, r), (l / 2 - bev, r2), (l / 2, r2 - bev)] if bev else [(-l / 2, r), (l / 2, r2)], c, axis, n, (x, y, z), ang)
def tube(P, r, c, n=8, ang=60):  # a pipe along points
    P = [np.array(p, float) for p in P]; R = []; up = np.array([0, 1, 0.])
    for i, p in enumerate(P):
        t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; t /= np.linalg.norm(t); s = np.cross(t, up if abs(t[1]) < .9 else np.array([1, 0, 0.])); s /= np.linalg.norm(s); w = np.cross(s, t); rr = r[i] if hasattr(r, '__len__') else r; R.append([tuple(p + s * math.cos(a) * rr + w * math.sin(a) * rr) for a in np.arange(n) / n * math.tau])
    return solid(R, c, True, ang)
def fillet(P, r, seg=4):  # rounds the corners of an outline, r: one number or one for each corner
    n = len(P); o = []
    for i in range(n):
        p, a, b = np.array(P[i], float), np.array(P[i - 1], float), np.array(P[(i + 1) % n], float); q = r[i] if hasattr(r, '__len__') else r; u, v = a - p, b - p; lu, lv = np.linalg.norm(u), np.linalg.norm(v); u /= lu; v /= lv; q = min(q, lu * .48, lv * .48)
        if q < 1e-5: o.append(tuple(p)); continue
        for k in range(seg + 1): t = k / seg; o.append(tuple((1 - t) ** 2 * (p + u * q) + 2 * t * (1 - t) * p + t * t * (p + v * q)))
    return o
def plate(P, w, c, bev=0, x=0, seg=2, ang=40, axis='x', holes=()):  # a side view (z, y) cut out of a sheet of width w
    n = len(P); mk = {'x': lambda a, b, t: (x + t, b, a), 'y': lambda a, b, t: (a, x + t, b), 'z': lambda a, b, t: (a, b, x + t)}[axis]; m = Mesh().add([mk(a, b, -w / 2) for a, b in P] + [mk(a, b, w / 2) for a, b in P], [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)], c, ang).outward()
    for h in holes: m = m.boolean(plate(h, w * 3, c, 0, x, seg, ang, axis))
    return m.bevel(bev, seg, 50) if bev else m
def strip(tree, P, w, c, d=(0, -1, 0), off=.004, step=.12, far=30, closed=False, maxgap=.35):  # a painted line laid over a surface. P: points before the throw, d: the way they are thrown
    m = Mesh(); d = Vector(d).normalized(); P = [Vector(p) for p in P]; P = P + [P[0]] if closed else P; run = []; Q = []
    for a, b in zip(P, P[1:]):
        k = max(1, int(math.ceil((b - a).length / step))); Q += [(a.lerp(b, i / k), (b - a).normalized()) for i in range(k)]
    Q.append((P[-1], (P[-1] - P[-2]).normalized()))
    def flush():
        if len(run) > 1: m.add([q for r in run for q in r], [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(run) - 1)], c, 180)
        run.clear()
    last = None
    for p, t in Q:
        s = t.cross(d).normalized() * (w / 2); h = [tree.ray_cast(p + e - d * far * .5, d, far) for e in (s, -s)]
        if h[0][0] is None or h[1][0] is None or h[0][1].dot(d) > -.05: flush(); last = None; continue
        q = [tuple(k[0] + k[1] * off) for k in h]; mid = (h[0][0] + h[1][0]) / 2
        if last is not None and (mid - last).length > maxgap: flush()
        run.append(q); last = mid
    flush(); return face_to(m, -d)
def face_to(m, d):
    o = []
    for q in m.f: a, b, c = (Vector(m.v[i]) for i in q[:3]); o.append(q if (b - a).cross(c - a).dot(d) > 0 else tuple(reversed(q)))
    m.f = o; return m
def decal(tree, P, c, d=(0, -1, 0), off=.005, n=6, far=30, fine=.06):  # a filled patch (convex outline) laid over a surface
    d = Vector(d).normalized(); mid = sum((Vector(p) for p in P), Vector()) / len(P); m = Mesh(); R = []; Q = []
    for a, b in zip(P, P[1:] + P[:1]): a, b = Vector(a), Vector(b); k = max(1, int(math.ceil((b - a).length / fine))); Q += [a.lerp(b, i / k) for i in range(k)]
    P = Q
    for k in range(n + 1):
        r = []
        for p in P:
            q = mid.lerp(Vector(p), k / n if k else .0); h = tree.ray_cast(q - d * far * .5, d, far); r.append(tuple(h[0] + h[1] * off) if h[0] is not None else tuple(q))
        R.append(r)
    return face_to(loft(R, c, False, True, 60).weld(1e-5), -d)

# ---- writing ----
class Pack:
    def __init__(s): s.parts = []
    def put(s, name, mesh, scale=1.0, move=(0, 0, 0)):
        P, N, C = mesh.tris(scale); s.parts.append((name, P + np.array(move), N, C)); print(f'{name:14s} {len(P):6d} triangles', flush=True)
    def split(s, mesh, pick, scale=1.0, move=(0, 0, 0)):  # one shape in several parts without a seam in the shading
        P, N, C = mesh.tris(scale); P = P + np.array(move); k = np.array([pick(*q) for q in P.mean(1)])
        for n in sorted(set(k)): m = k == n; s.parts.append((str(n), P[m], N[m], [c for c, o in zip(C, m) if o])); print(f'{n:14s} {m.sum():6d} triangles', flush=True)
    def write(s, path):
        names = sorted({c for p in s.parts for c in p[3]}); head = {'pal': [[*PAL[n]] for n in names], 'parts': []}; blob = b''
        for name, P, N, C, *T in s.parts:
            lo, hi = P.reshape(-1, 3).min(0), P.reshape(-1, 3).max(0); size = np.maximum(hi - lo, 1e-6); q = np.round((P - lo) / size * 65535).astype(np.uint16); n = np.round(np.clip(N, -1, 1) * 127).astype(np.int8); c = np.repeat(np.array([names.index(x) for x in C], np.uint8)[:, None], 3, 1); rec = np.zeros(len(P) * 3, dtype=[('p', '<u2', 3), ('n', 'i1', 3), ('c', 'u1')] + ([('t', '<u2', 2)] if T else [])); rec['p'] = q.reshape(-1, 3); rec['n'] = n.reshape(-1, 3); rec['c'] = c.ravel()
            if T: rec['t'] = np.round(np.clip(T[0].reshape(-1, 2), 0, 1) * 65535)
            u, inv = np.unique(rec, return_inverse=True); first = np.full(len(u), 1 << 30); np.minimum.at(first, inv.ravel(), np.arange(len(inv.ravel()))); o = np.argsort(first); rank = np.empty_like(o); rank[o] = np.arange(len(o)); u = u[o]; ix = rank[inv.ravel()].astype(np.uint32)
            head['parts'].append({'n': name, 'v': len(u), 'i': len(ix), 'lo': [round(float(x), 5) for x in lo], 'sz': [round(float(x), 6) for x in size], 'w': 2 if len(u) < 65536 else 4, **({'t': 1} if T else {})}); blob += u['p'].T.astype('<u2').tobytes() + u['n'].T.tobytes() + u['c'].tobytes(); blob += b'\0' * (-len(blob) % 4); blob += u['t'].T.astype('<u2').tobytes() if T else b''; blob += (ix.astype('<u2') if len(u) < 65536 else ix.astype('<u4')).tobytes(); blob += b'\0' * (-len(blob) % 4)
        h = json.dumps(head, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); out = gzip.compress(struct.pack('<I', len(h)) + h + blob, 9, mtime=0); open(path, 'wb').write(out); print(path, len(out) // 1024, 'KB')
