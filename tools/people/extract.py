# Reads Microsoft Rocketbox FBX files (MIT) with Blender's Python module and writes plain arrays for pack.mjs.
# python -I extract.py mesh  out.npz file.fbx        python -I extract.py clip out.npz fps file.fbx [first last]
import bpy, sys, numpy as np
from mathutils import Matrix
B = ['Pelvis','Spine','Spine1','Spine2','Neck','Head','L Clavicle','L UpperArm','L Forearm','L Hand','R Clavicle','R UpperArm','R Forearm','R Hand','L Thigh','L Calf','L Foot','L Toe0','R Thigh','R Calf','R Foot','R Toe0']
F = [f'{s} Finger{f}{j}' for s in 'LR' for f in range(5) for j in ('','1','2')]
B += F
C = Matrix(((-1,0,0,0),(0,0,1,0),(0,1,0,0),(0,0,0,1)))   # Blender z up, facing -y  to  y up, facing -z
def load(f):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f, use_anim=True, ignore_leaf_bones=False)
    return next(o for o in bpy.data.objects if o.type == 'ARMATURE')
def rows(arm, get):
    q = []; p = []
    for n in B:
        m = C @ arm.matrix_world @ get('Bip01 ' + n); l, r, s = m.decompose(); q.append((r.x, r.y, r.z, r.w)); p.append(l[:])
    return q, p
mode, out = sys.argv[1:3]
if mode == 'mesh':
    arm = load(sys.argv[3]); me = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
    q, p = rows(arm, lambda n: arm.data.bones[n].matrix_local)
    up = {}
    for g in me.vertex_groups:
        b = arm.data.bones.get(g.name)
        while b and b.name.replace('Bip01 ', '') not in B: b = b.parent
        up[g.index] = B.index(b.name.replace('Bip01 ', '')) if b else 0
    M = C @ me.matrix_world; R = M.to_3x3().inverted().transposed(); d = me.data; d.calc_loop_triangles(); uv = d.uv_layers.active.data
    P = np.array([(M @ v.co)[:] for v in d.vertices], 'f4'); J = np.zeros((len(P), 4), 'u1'); W = np.zeros((len(P), 4), 'f4')
    for v in d.vertices:
        w = {}
        for g in v.groups: w[up[g.group]] = w.get(up[g.group], 0) + g.weight
        t = sorted(w.items(), key=lambda x: -x[1])[:4]; s = sum(x[1] for x in t) or 1
        for i, (b, x) in enumerate(t): J[v.index, i] = b; W[v.index, i] = x / s
    V = []; N = []; T = []; S = []
    for t in d.loop_triangles:
        for l in t.loops: V.append(d.loops[l].vertex_index); n = (R @ d.corner_normals[l].vector).normalized(); N.append(n[:]); T.append(uv[l].uv[:]); S.append(t.material_index)
    V = np.array(V); np.savez(out, p=P[V], n=np.array(N, 'f4'), t=np.array(T, 'f4'), s=np.array(S, 'u1'), j=J[V], w=W[V], rq=np.array(q, 'f4'), rp=np.array(p, 'f4'), mats=np.array([m.name for m in d.materials]))
    print(out, len(V) // 3, 'tris', [m.name for m in d.materials], P.min(0), P.max(0), 'nose z', P[P[:, 1] > P[:, 1].max() - .2][:, 2].min(), P[P[:, 1] > P[:, 1].max() - .2][:, 2].max())
else:
    fps = float(sys.argv[3]); arm = load(sys.argv[4]); s = bpy.context.scene; a = [x for x in bpy.data.actions if x.name.startswith('Bip01|')][0]; f0, f1 = a.frame_range
    if len(sys.argv) > 6: f0, f1 = float(sys.argv[5]), float(sys.argv[6])
    n = max(2, round((f1 - f0) / 30 * fps) + 1); Q = []; O = []
    for i in range(n):
        f = f0 + (f1 - f0) * i / (n - 1); s.frame_set(int(f), subframe=f % 1); q, p = rows(arm, lambda k: arm.pose.bones[k].matrix); Q.append(q); O.append(p)
    np.savez(out, q=np.array(Q, 'f4'), p=np.array(O, 'f4'), dur=(f1 - f0) / 30); P = np.array(O)
    print(out, n, 'frames', round((f1 - f0) / 30, 2), 's pelvis', P[0, 0].round(3), P[-1, 0].round(3), 'loop err', round(float(np.abs(P[0] - P[-1]).max()), 3))
