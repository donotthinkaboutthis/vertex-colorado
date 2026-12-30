# Lays a mesh flat and paints into it, with Cycles, how much light every spot gets (red) and where an edge gets rubbed (green)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from PIL import Image, ImageFilter
def scene():
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 7; s.cycles.use_denoising = False; s.cycles.max_bounces = 0; s.render.bake.margin = 6; s.render.bake.margin_type = 'EXTEND'; s.render.bake.use_clear = True; return s
def material(img, near=.05, rub=.0032):
    m = bpy.data.materials.new('b'); m.use_nodes = True; T = m.node_tree; T.nodes.clear(); N = lambda k, **o: (lambda n: ([setattr(n, a, b) for a, b in o.items()], n)[1])(T.nodes.new(k)); L = T.links.new
    out, em, mix = N('ShaderNodeOutputMaterial'), N('ShaderNodeEmission'), N('ShaderNodeCombineColor'); L(em.outputs[0], out.inputs[0]); L(mix.outputs[0], em.inputs[0])
    a = N('ShaderNodeAmbientOcclusion', samples=6); a.inputs['Distance'].default_value = near; a2 = N('ShaderNodeAmbientOcclusion', samples=6); a2.inputs['Distance'].default_value = near * .16; mu = N('ShaderNodeMath', operation='MULTIPLY'); L(a.outputs['AO'], mu.inputs[0]); L(a2.outputs['AO'], mu.inputs[1]); sq = N('ShaderNodeMath', operation='POWER'); sq.inputs[1].default_value = .8; L(mu.outputs[0], sq.inputs[0]); L(sq.outputs[0], mix.inputs[0])
    e = N('ShaderNodeAmbientOcclusion', samples=9, inside=True); e.inputs['Distance'].default_value = rub; r = N('ShaderNodeMapRange'); r.inputs[1].default_value = .92; r.inputs[2].default_value = .55; L(e.outputs['AO'], r.inputs[0]); L(r.outputs[0], mix.inputs[1])
    mix.inputs[2].default_value = 0
    t = N('ShaderNodeTexImage', image=img); T.nodes.active = t; return m
def bake(parts, path, size=1024, near=.05, quality=74):
    """parts: [(name, P, N, C)] with triangle corners. Gives the same list with a place in the picture for every corner"""
    s = scene(); [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]; P = np.concatenate([p[1] for p in parts]); N = np.concatenate([p[2] for p in parts]); own = np.concatenate([np.full(len(p[1]), i) for i, p in enumerate(parts)]); v = P.reshape(-1, 3); key = np.concatenate([np.round(v * 20000).astype(np.int64), np.repeat(own, 3)[:, None]], 1); u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); F = inv.reshape(-1, 3)
    ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); me = bpy.data.meshes.new('g'); me.from_pydata([tuple(q) for q in v[first]], [], [tuple(map(int, f)) for f in F[ok]]); ob = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob; ob.select_set(True); me.shade_smooth(); me.normals_split_custom_set([tuple(n) for n in N[ok].reshape(-1, 3)])
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=3.0 / size, area_weight=.3, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); img = bpy.data.images.new('b', size, size, alpha=False, float_buffer=False); img.colorspace_settings.name = 'Non-Color'; me.materials.append(material(img, near)); bpy.ops.object.bake(type='EMIT')
    px = np.empty(size * size * 4, np.float32); img.pixels.foreach_get(px); a = (px.reshape(size, size, 4)[::-1, :, :3] * 255 + .5).clip(0, 255).astype(np.uint8); a = np.stack([np.asarray(Image.fromarray(a[..., k]).filter(ImageFilter.GaussianBlur(.6))) for k in range(3)], -1); Image.fromarray(a).save(path, quality=quality, method=6); U = np.zeros((len(P), 3, 2), np.float32); U[ok] = uv.reshape(-1, 3, 2); U[..., 1] = 1 - U[..., 1]; print(path, os.path.getsize(path) // 1024, 'KB', flush=True)
    bpy.data.images.remove(img); return [(n, p, q, c, U[own == i]) for i, (n, p, q, c) in enumerate(parts)]
