"""Помощники Blender для людей: крой от тела, ткань, материалы из сканов, запекание в атлас. Снаружи всё в осях игры (Y вверх, +Z вперёд), внутри Blender — Z вверх, вперёд −Y."""
import os, sys, time, tempfile, pickle, numpy as np, bpy, bmesh
from mathutils import Vector
from scipy.spatial import cKDTree
from human import *
from kit.model import Model, normals, DRAFT, F
from PIL import Image; from kit import bl
T0 = time.time(); log = lambda *a: print(f"[{time.time() - T0:5.1f}s]", *a, flush=True)
B = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); G = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
TEX = SRC + "/tex/"
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.device = "CPU"; bl.gpu(s); s.world = bpy.data.worlds.new("w"); return s
def mesh(name, v, f, uv=None, smooth=True):
    m = bpy.data.meshes.new(name); m.from_pydata(B(np.asarray(v, float)).tolist(), [], [list(map(int, q)) for q in f]); m.update()
    if uv is not None: l = m.uv_layers.new(name="UV0"); l.data.foreach_set("uv", np.concatenate(uv).astype(np.float32).ravel())
    if smooth: m.polygons.foreach_set("use_smooth", [True] * len(m.polygons))
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o
def act(o): bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
def verts(o, ev=False):
    if ev: o = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    m = o.data; a = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get("co", a); return G(a.reshape(-1, 3).astype(float))
def tris(o): m = o.data; m.calc_loop_triangles(); a = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get("vertices", a); return a.reshape(-1, 3)
def setv(o, v): o.data.vertices.foreach_set("co", B(v).astype(np.float32).ravel()); o.data.update()
def apply(o):
    act(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
def mod(o, kind, **k): m = o.modifiers.new(kind.lower(), kind); [setattr(m, a, b) for a, b in k.items()]; return m
def cut(o, co, no, fill=False, outer=True):
    """Отрезать всё, что по направлению no от точки co."""
    b = bmesh.new(); b.from_mesh(o.data); r = bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=B(np.array([co], float))[0], plane_no=B(np.array([no], float))[0], clear_outer=outer)
    if fill: bmesh.ops.holes_fill(b, edges=[e for e in b.edges if e.is_boundary], sides=0)
    b.to_mesh(o.data); b.free(); o.data.update()
def keep(o, mask):
    """Оставить вершины по маске."""
    b = bmesh.new(); b.from_mesh(o.data); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.verts[i] for i in np.where(~mask)[0]], context="VERTS"); b.to_mesh(o.data); b.free(); o.data.update()
def largest(o):
    """Оставить самый большой связный кусок."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    e = np.empty(len(o.data.edges) * 2, np.int32); o.data.edges.foreach_get("vertices", e); e = e.reshape(-1, 2); n = len(o.data.vertices); k, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False)
    if k > 1: keep(o, l == np.bincount(l).argmax())
def join(name, *obs):
    act(obs[0]); [o.select_set(True) for o in obs]; bpy.ops.object.join(); obs[0].name = name; return obs[0]
def voxel(o, size, smooth=0): act(o); o.data.remesh_voxel_size = size; o.data.remesh_voxel_adaptivity = 0; bpy.ops.object.voxel_remesh(); smooth and (mod(o, "SMOOTH", iterations=smooth, factor=.5), apply(o)); o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); return o
def rings(name, R, cap=True, closed=True):
    """Оболочка из колец точек (одинаковое число в каждом)."""
    R = [np.asarray(r, float) for r in R]; n = len(R[0]); v = np.concatenate(R); f = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(len(R) - 1) for j in range(n if closed else n - 1)]
    if cap: f += [list(range(n))[::-1], [(len(R) - 1) * n + j for j in range(n)]]
    o = mesh(name, v, f); fixn(o); return o
def fixn(o): b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces[:]); b.to_mesh(o.data); b.free(); o.data.update()
def oval(cx, y, cz, rx, rz, n=64, p=2., tilt=0.):
    a = np.arange(n) / n * 2 * np.pi; c, s = np.cos(a), np.sin(a); x = np.sign(s) * np.abs(s) ** (2 / p) * rx; z = np.sign(c) * np.abs(c) ** (2 / p) * rz; return np.stack([cx + x, y + tilt * z, cz + z], 1)
# ---- одежда ----
def inflate(h, ease, groups=("body",), name="shell"):
    """Тело, раздутое по нормалям. ease(v, w) -> метры."""
    u, f, _ = h.part(*groups); v = h.v[u]; t = np.array([[q[0], q[i], q[i + 1]] for q in f for i in range(1, len(q) - 1)]); n = normals(v.astype(F), t); return mesh(name, v + n * np.asarray(ease(v, h.w[u]))[:, None], f), u
def cloth(g, body, path, settle=30, grow=.03, stiff=15., bend=1., mass=.35, quality=6, pin=None, gap=.004, selfc=False, push=None, wind=None, friction=8., damp=5.):
    """Симуляция. body — (вершины по кадрам-позам [V0, V1…], грани); path — кадры прихода в каждую позу; grow — насколько ткани больше, чем места. Возвращает вершины."""
    s = bpy.context.scene; Vs, f = body; c = mesh("body_col", Vs[0], f); end = path[-1] + settle
    if len(Vs) > 1:
        for i, v in enumerate(Vs): k = c.shape_key_add(name=str(i), from_mix=False); k.data.foreach_set("co", B(v).astype(np.float32).ravel())
        for i, t in enumerate(path):
            for j in range(1, len(Vs)): k = c.data.shape_keys.key_blocks[str(j)]; k.value = float(i == j); k.keyframe_insert("value", frame=t)
    m = mod(c, "COLLISION"); c.collision.thickness_outer = gap; c.collision.thickness_inner = .02; c.collision.cloth_friction = friction
    if push:                 # закреплённые вершины едут в новые места: push = (вершины, кадр)
        g.shape_key_add(name="b", from_mix=False); k = g.shape_key_add(name="push", from_mix=False); k.data.foreach_set("co", B(push[0]).astype(np.float32).ravel()); k.value = 0; k.keyframe_insert("value", frame=1); k.value = 1; k.keyframe_insert("value", frame=push[1])
    m = mod(g, "CLOTH"); q = m.settings; q.quality = quality; q.mass = mass; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .4; q.bending_stiffness = bend; q.air_damping = 1.; q.tension_damping = q.compression_damping = q.shear_damping = damp; q.shrink_min = q.shrink_max = -grow; k = m.collision_settings; k.collision_quality = 3; k.distance_min = gap; k.use_self_collision = selfc; k.self_distance_min = gap
    if pin is not None: vg = g.vertex_groups.new(name="pin"); [vg.add([int(i)], float(w), "REPLACE") for i, w in enumerate(pin) if w > 0]; q.vertex_group_mass = "pin"
    if wind: e = bpy.data.objects.new("wind", None); e.field.type if e.field else None; bpy.context.collection.objects.link(e); act(e); bpy.ops.object.forcefield_toggle(); e.field.type = "WIND"; e.field.strength = wind[0]; e.field.noise = wind[1]; e.rotation_euler = wind[2]
    m.point_cache.frame_start = 1; m.point_cache.frame_end = end; s.frame_end = end
    for i in range(1, end + 1): s.frame_set(i)
    v = verts(g, True); g.modifiers.clear(); g.vertex_groups.clear(); push and g.shape_key_clear(); setv(g, v); bpy.data.objects.remove(c); wind and bpy.data.objects.remove(e); s.frame_set(1); log(f"ткань: {len(v)} вершин, {end} кадров"); return v
def transfer(h, v, k=10, smooth=0, f=None, only=None, drop=()):
    """Веса с ближайшего тела на точки одежды; only/drop — какие кости можно брать."""
    u = np.unique(np.concatenate([h.gv["body"]])); W = h.w[u].copy()
    for i, n in enumerate(h.rig.names[:W.shape[1]]):
        if (only and n not in only) or n in drop: W[:, i] = 0
    ok = W.sum(1) > .5; d, ix = cKDTree(h.v[u][ok]).query(v, k); a = 1 / (d + .004) ** 2; w = (W[ok][ix] * a[..., None]).sum(1); w /= w.sum(1, keepdims=True)
    if smooth and f is not None:
        from scipy.sparse import coo_matrix, diags; t = np.asarray(f); e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); A = ((A + A.T) > 0).astype(float); A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
        for _ in range(smooth): w = .5 * w + .5 * (A @ w)
    return w
# ---- материалы ----
def attr(o, name, val):
    """Число или цвет на вершину."""
    val = np.asarray(val, np.float32); val = np.repeat(val[:, None], 3, 1) if val.ndim == 1 else val; a = o.data.attributes.get(name) or o.data.attributes.new(name, "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.hstack([val, np.ones((len(val), 1), np.float32)]).ravel())
def mat(name, scan=None, size=.5, tint=(1, 1, 1), sat=1., rough=None, rmul=1., metal=0., bump=1., image=None, attrs=(), glow=None, noise=None, gain=1., pores=None):
    """scan — скан Poly Haven, size — метров на плитку, tint — множитель (линейный), image — картинка по UV0, attrs: 'tint' умножает цвет, 'wet' 0..1 темнит и гладит, 'relief' — рельеф в метрах, 'glow' — свечение."""
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes; L = m.node_tree.links; N.clear(); nd = lambda t, **k: (lambda n: ([setattr(n, a, b) for a, b in k.items()], n)[1])(N.new(t)); val = lambda x: (lambda n: (setattr(n.outputs[0], "default_value", x), n.outputs[0])[1])(nd("ShaderNodeValue"))
    def math(op, a, b): n = nd("ShaderNodeMath", operation=op); [L.new(x, n.inputs[i]) if hasattr(x, "links") else setattr(n.inputs[i], "default_value", x) for i, x in enumerate((a, b))]; return n.outputs[0]
    def mul(a, b): n = nd("ShaderNodeVectorMath", operation="MULTIPLY"); [L.new(x, n.inputs[i]) if hasattr(x, "links") else setattr(n.inputs[i], "default_value", x) for i, x in enumerate((a, b))]; return n.outputs[0]
    tc = nd("ShaderNodeTexCoord"); mp = nd("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1 / size,) * 3; L.new(tc.outputs["Object"], mp.inputs[0]); col = None; h = None; rg = val(rough if rough is not None else .8)
    def tex(p, box=True, data=False): i = nd("ShaderNodeTexImage", image=bpy.data.images.load(p, check_existing=True)); data and setattr(i.image.colorspace_settings, "name", "Non-Color"); box and (setattr(i, "projection", "BOX"), setattr(i, "projection_blend", .25), L.new(mp.outputs[0], i.inputs[0])); return i.outputs[0]
    if scan:
        hs = nd("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = sat; hs.inputs["Value"].default_value = gain; L.new(tex(f"{TEX}{scan}-color.jpg"), hs.inputs["Color"]); col = hs.outputs[0]; h = math("MULTIPLY", tex(f"{TEX}{scan}-disp.jpg", data=True), .0025 * bump)
        if rough is None: rg = math("MULTIPLY", tex(f"{TEX}{scan}-rough.jpg", data=True), rmul)
    if image: uv = nd("ShaderNodeUVMap", uv_map="UV0"); i = nd("ShaderNodeTexImage", image=bpy.data.images.load(image, check_existing=True)); L.new(uv.outputs[0], i.inputs[0]); col = i.outputs[0]
    col = mul(col, tint) if col is not None else mul(tint, (1, 1, 1)); at = lambda k: nd("ShaderNodeAttribute", attribute_name=k)
    if "tint" in attrs: col = mul(col, at("tint").outputs["Vector"])
    if "wet" in attrs: w = at("wet").outputs["Fac"]; k = math("SUBTRACT", 1., math("MULTIPLY", w, .5)); c = nd("ShaderNodeCombineXYZ"); [L.new(k, c.inputs[i]) for i in range(3)]; col = mul(col, c.outputs[0]); rg = math("MULTIPLY", rg, math("SUBTRACT", 1., math("MULTIPLY", w, .55)))
    if "rgh" in attrs: rg = at("rgh").outputs["Fac"]
    if pores: z = nd("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE"); z.inputs["Scale"].default_value = pores[0]; L.new(tc.outputs["Object"], z.inputs["Vector"]); r = math("MULTIPLY", math("MINIMUM", z.outputs["Distance"], .22), pores[1] / .22); h = math("ADD", h, r) if h is not None else r
    if "relief" in attrs: r = at("relief").outputs["Fac"]; h = math("ADD", h, r) if h is not None else r
    if noise: z = nd("ShaderNodeTexNoise"); z.inputs["Scale"].default_value = noise[0]; z.inputs["Detail"].default_value = 6; L.new(tc.outputs["Object"], z.inputs["Vector"]); r = math("MULTIPLY", z.outputs[0], noise[1]); h = math("ADD", h, r) if h is not None else r
    bs = nd("ShaderNodeBsdfPrincipled"); L.new(col, bs.inputs["Base Color"]); L.new(rg, bs.inputs["Roughness"]); bs.inputs["Metallic"].default_value = metal
    if h is not None: b = nd("ShaderNodeBump"); b.inputs["Strength"].default_value = 1; b.inputs["Distance"].default_value = 1; L.new(h, b.inputs["Height"]); L.new(b.outputs[0], bs.inputs["Normal"])
    rm = nd("ShaderNodeCombineXYZ"); L.new(rg, rm.inputs[1]); rm.inputs[2].default_value = metal; gl = (mul(at("glow").outputs["Vector"], glow or (1, 1, 1)) if "glow" in attrs else mul(glow or (0, 0, 0), (1, 1, 1))); em = nd("ShaderNodeEmission"); out = nd("ShaderNodeOutputMaterial"); L.new(bs.outputs[0], out.inputs[0]); m["n"] = 1; PASS[name] = (m, dict(color=col, orm=rm.outputs[0], emit=gl), em, bs, out); return m
PASS = {}
def use(p):
    for m, src, em, bs, out in PASS.values():
        L = m.node_tree.links
        if p in src: L.new(src[p], em.inputs[0]); L.new(em.outputs[0], out.inputs[0])
        else: L.new(bs.outputs[0], out.inputs[0])
# ---- запекание ----
class P:
    """Часть: hi — подробные объекты, tris — сколько оставить, W — веса (N, кости) для простой сетки или функция(v, f), dens — гуще пиксели."""
    def __init__(s, name, hi, tris, W, dens=1., lod=(0, 1, 2), low=None, ext=.012, agg=6): s.name, s.hi, s.tris, s.W, s.density, s.lod, s.low, s.ext, s.agg = name, hi if isinstance(hi, list) else [hi], tris, W, dens, lod, low, ext, agg
class Man(Model):
    def build(s, S, ao_dist=.12, ao=.8, emit=False):
        sc = bpy.context.scene; S0 = S // 2 if DRAFT else S
        for p in s.parts:
            if p.low is None:
                o = p.hi[0].copy(); o.data = o.data.copy(); bpy.context.collection.objects.link(o); n = len(tris(o)); p.tris < n and mod(o, "DECIMATE", ratio=p.tris / n); apply(o); mod(o, "TRIANGULATE"); apply(o); p.low = o
            p.v = verts(p.low).astype(F); p.fa = tris(p.low).astype(np.int64); bad = np.linalg.norm(np.cross(p.v[p.fa[:, 1]] - p.v[p.fa[:, 0]], p.v[p.fa[:, 2]] - p.v[p.fa[:, 0]]), axis=1) < 1e-10; p.fa = p.fa[~bad]; bpy.data.objects.remove(p.low)
        s.log("треугольников", {p.name: len(p.fa) for p in s.parts}, sum(len(p.fa) for p in s.parts)); s.atlas(S); s.jw = Man.weights(s); im = {}
        for k, bg in (("color", (.2, .2, .2)), ("normal", (.5, .5, 1)), ("orm", (0, .8, 0)), ("ao", (1, 1, 1)), *((("emit", (0, 0, 0)),) if emit else ())): i = bpy.data.images.new("bake_" + k, S0, S0, float_buffer=True); i.colorspace_settings.name = "Non-Color"; i.pixels.foreach_set(np.tile(np.array([*bg, 0], np.float32), S0 * S0)); im[k] = i
        # части разъезжаются на 3 м и пекутся одним вызовом на проход (по группам припуска): соседи не попадают под чужие лучи. Затенение — на своих местах.
        lows = []; tm = bpy.data.materials.new("bake_target"); tm.use_nodes = True; tn = tm.node_tree.nodes.new("ShaderNodeTexImage"); tm.node_tree.nodes.active = tn; EX = sorted({p.ext for p in s.parts}); OFF = np.array([[3. * (i + 1), 0, 0] for i in range(len(s.parts))])
        def low(ix, off):
            pid = s.PID; f = s.FA[np.isin(pid, ix)]; u, r = np.unique(f, return_inverse=True); f = r.reshape(-1, 3); pv = np.zeros(len(s.V), int); [pv.__setitem__(slice(*s.parts[i].vr), i) for i in range(len(s.parts))]; o = mesh("low", s.V[u] + (OFF[pv[u]] if off else 0), f, [np.stack([s.UV[u][t][:, 0], 1 - s.UV[u][t][:, 1]], 1) for t in f]); o.data.normals_split_custom_set_from_vertices(B(s.N[u].astype(float)).tolist()); o.data.materials.append(tm); o.hide_render = True; lows.append(o); return o
        def high(ix, off):       # один подробный объект на группу: Blender пускает лучи в один поток и отдельно по каждому объекту
            c = []
            for i in ix:
                for q in s.parts[i].hi: o = q.copy(); o.data = q.data.copy(); bpy.context.collection.objects.link(o); off and setv(o, verts(o) + OFF[i]); c.append(o)
            o = join("high", *c) if len(c) > 1 else c[0]; o.hide_render = True; lows.append(o); return o
        hid = {o: o.hide_render for o in bpy.data.objects if o.type == "MESH"}; grp = [(e, [i for i, p in enumerate(s.parts) if p.ext == e]) for e in EX]; far = [(e, low(ix, True), high(ix, True)) for e, ix in grp]; near = [(e, low(ix, False), high(ix, False)) for e, ix in grp]; [setattr(o, "hide_render", True) for o in hid]
        sc.world.light_settings.distance = ao_dist; bk = sc.render.bake; bk.use_selected_to_active = True; bk.use_clear = False; bk.margin = 4; bk.margin_type = "EXTEND"; s.log("к запеканию готово")
        for k, kind, n in (("color", "EMIT", 4), ("orm", "EMIT", 4), *((("emit", "EMIT", 4),) if emit else ()), ("normal", "NORMAL", 8), ("ao", "AO", 16 if DRAFT else 64)):
            use(k); tn.image = im[k]; sc.cycles.samples = n; sc.cycles.device = "GPU" if k == "ao" else os.environ.get("BAKE", "CPU")
            if k == "ao": [setattr(g, "hide_render", False) for _, _, g in near]
            for e, o, g in (near if k == "ao" else far):
                bk.cage_extrusion = e; bk.max_ray_distance = e * 2.2; bpy.ops.object.select_all(action="DESELECT"); g.select_set(True); g.hide_render = False; o.hide_render = False; o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type=kind, use_clear=False); o.hide_render = True; g.hide_render = k != "ao"
            s.log("запечено", k)
        [setattr(o, "hide_render", h) for o, h in hid.items()]
        use(""); px = {}
        for k, i in im.items(): a = np.empty(S0 * S0 * 4, np.float32); i.pixels.foreach_get(a); px[k] = a.reshape(S0, S0, 4)[::-1, :, :3]
        A = px["ao"].mean(2, keepdims=True); o = px["orm"].copy(); o[..., :1] = np.clip(1 - ao * (1 - A), 0, 1); c = np.clip(px["color"] * (1 - .35 * (1 - A)), 0, 1); srgb = np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055); I = lambda x: Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)); s.tex = dict(color=I(srgb), normal=I(px["normal"]), orm=I(o))
        if emit: e = np.clip(px["emit"], 0, 1); s.tex["emit"] = I(np.where(e < .0031308, e * 12.92, 1.055 * np.maximum(e, 1e-9) ** (1 / 2.4) - .055))
        for o in lows: bpy.data.objects.remove(o)
        pickle.dump({k: getattr(s, k) for k in ('V', 'N', 'UV', 'FA', 'PID', 'S', 'tex', 'jw')} | {'lod': [(p.name, p.lod) for p in s.parts]}, open(f'/tmp/stage-people/{s.name}-bake.pkl', 'wb'))
    def load(s):
        """Взять запечённое из файла: править клипы и экспорт без запекания."""
        d = pickle.load(open(f'/tmp/stage-people/{s.name}-bake.pkl', 'rb')); s.parts = [type('L', (), dict(name=n, lod=l))() for n, l in d.pop('lod')]; s.__dict__.update(d)
    def weights(s):
        if getattr(s, 'jw', None): return s.jw
        n = len(s.V); J = np.zeros((n, 4), np.uint8); O = np.zeros((n, 4), F)
        for p in s.parts:
            a, b = p.vr; v = s.V[a:b].astype(float); W = p.W(v, s.FA[s.PID == s.parts.index(p)] - a) if callable(p.W) else np.eye(len(s.rig.names))[[s.rig.names.index(p.W)] * (b - a)] if isinstance(p.W, str) else p.W[cKDTree(p.v).query(v)[1]]
            o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); J[a:b] = o; O[a:b] = w
        J[O == 0] = 0; return J, O
# ---- быстрый просмотр ----
def view(path, obs=None, views=("34",), light="lamp", size=(420, 640), spp=24, at=None, dist=None, lens=70, fog=0.):
    """Снимок подробной сцены: lamp — тёплая лампа сбоку, torch — фонарь от камеры, sil — против светлого тумана, day — ровный."""
    s = bpy.context.scene; use(""); obs = obs or [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render]; V = np.concatenate([verts(o) for o in obs]); lo, hi = V.min(0), V.max(0); at = np.array(at if at is not None else (lo + hi) / 2, float); dist = dist or max((hi - lo)[1], (hi - lo)[0] * size[1] / size[0]) * lens / 24 * .78 * (size[0] / size[1] if size[1] < size[0] else 1); T = []; s.render.resolution_x, s.render.resolution_y = size; s.cycles.samples = spp; s.cycles.use_denoising = True; s.cycles.max_bounces = 3; s.view_settings.view_transform = "AgX"; s.world.use_nodes = True; bg = s.world.node_tree.nodes.get("Background") or s.world.node_tree.nodes.new("ShaderNodeBackground"); c, k = {"lamp": ((.05, .07, .10), .35), "torch": ((.03, .04, .06), .15), "sil": ((.35, .42, .5), .6), "day": ((.8, .85, .9), .25)}[light]; bg.inputs[0].default_value = (*c, 1); bg.inputs[1].default_value = k; tmp = []
    def lamp(kind, pos, e, col, r=.05, aim=None):
        l = bpy.data.lights.new("v", kind); l.energy = e; l.color = col; o = bpy.data.objects.new("v", l); bpy.context.collection.objects.link(o); o.location = B(np.array([pos], float))[0]; tmp.append(o)
        if kind in ("POINT", "SPOT"): l.shadow_soft_size = r
        if aim is not None: o.rotation_euler = (Vector(B(np.array([aim], float))[0]) - o.location).to_track_quat("-Z", "Y").to_euler()
        if kind == "SPOT": l.spot_size = .9; l.spot_blend = .6
        return o
    cm = bpy.data.cameras.new("v"); cm.lens = lens; cm.sensor_width = 36 * (size[0] / max(size)); cm.sensor_fit = "HORIZONTAL"; cm.clip_start = .01; co = bpy.data.objects.new("v", cm); bpy.context.collection.objects.link(co); tmp.append(co); s.camera = co; Q = dist / 3.4
    if light == "lamp": lamp("POINT", at + np.array([1.1, .9, .9]) * Q, 60 * Q * Q, (1, .62, .30)); lamp("POINT", at + np.array([-1.6, .6, -1.2]) * Q, 14 * Q * Q, (.45, .62, 1), .3)
    if light == "day": lamp("SUN", at + np.array([2, 1.2, .3]), 3.2, (1, .96, .9), aim=at)
    for n in views:
        az, el = {"front": (0, 3), "34": (35, 6), "34l": (-35, 6), "side": (90, 3), "back": (180, 6), "low": (15, -18), "top": (0, 60)}.get(n) or map(float, n.split(":")); a, e = np.radians([az, el]); p = at + dist * np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]); co.location = B(p[None])[0]; co.rotation_euler = (Vector(B(at[None])[0]) - co.location).to_track_quat("-Z", "Y").to_euler(); t = lamp("SPOT", p + np.array([.12, -.12, 0]), 90 * Q * Q, (1, .95, .85), .02, at) if light == "torch" else None; f = tempfile.mktemp(suffix=".png"); s.render.filepath = f; s.render.film_transparent = False; bpy.ops.render.render(write_still=True); T.append(Image.open(f).convert("RGB")); t and (tmp.remove(t), bpy.data.objects.remove(t))
    for o in tmp: bpy.data.objects.remove(o)
    W = Image.new("RGB", (size[0] * len(T), size[1])); [W.paste(i, (j * size[0], 0)) for j, i in enumerate(T)]; os.makedirs(os.path.dirname(path) or ".", exist_ok=True); W.save(path); log("снимок", path)
def stage(name, fn, force=False):
    """Готовая стадия лежит в файле .blend: симуляцию не повторяем."""
    p = f"/tmp/stage-people/{name}.blend"; os.makedirs("/tmp/stage-people", exist_ok=True)
    if os.path.exists(p) and not force and not os.environ.get("FRESH"):
        with bpy.data.libraries.load(p) as (a, b): b.objects = a.objects
        for o in b.objects: bpy.context.collection.objects.link(o)
        log("стадия", name, "из файла"); return list(b.objects)
    r = fn(); r = r if isinstance(r, list) else [r]; bpy.data.libraries.write(p, set(r)); return r
