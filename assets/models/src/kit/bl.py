"""Набор для Blender: предметы с фасками и материалами из сканов, развёртка в метрах, запечённый свет, экспорт в игру.
Координаты в вызовах — ИГРОВЫЕ: метры, Y вверх, вперёд +Z, вправо… x как в игре. В Blender всё переводится само (G: (x, y, z) -> (x, -z, y)).

    from kit import bl
    bl.reset(); b = bl.box("wall", (2.3, 2.2, .04), (0, 2.1, -4.3), "veneer", grain="y"); bl.pipe("steam", [(…), …], .02, "brass")
    bl.lamp("lamp.ceil1", (0, 3.2, 1.0), watts=25); bl.glow("glow.bulb1", (0, 3.2, 1.0), .03)
    bl.shot("out/a.png", eye=(.6, 2.25, 0), look=(-.8, 2.1, .4))         # проба Cycles
    bl.export("assets/models/wagon", lm=1024)                            # glb + карта света + json"""
import bpy, bmesh, math, os, sys, json, subprocess, time, random, numpy as np
from mathutils import Vector, Matrix
from . import scans
C = bpy.context; DATA = bpy.data; T0 = time.time(); os.makedirs(scans.TMP, exist_ok=True)
def log(*a): print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)
def G(p): return Vector((p[0], -p[2], p[1]))
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = "CYCLES"; s.unit_settings.system = "METRIC"; w = DATA.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[1].default_value = 0; threads(s); gpu(s); return s
def threads(s):
    """Потоков столько, сколько дал kit/gpu: Blender видит 256 ядер, а наших 27."""
    n = int(os.environ.get("THREADS", 0)); s.render.threads_mode = "FIXED" if n else "AUTO"; s.render.threads = n or s.render.threads
def gpu(s):
    p = bpy.context.preferences.addons["cycles"].preferences
    try:
        p.compute_device_type = "OPTIX"; p.get_devices(); on = [d for d in p.devices if d.type == "OPTIX"]
        for d in p.devices: d.use = d.type == "OPTIX"
        if on: s.cycles.device = "GPU"; log("OptiX:", *[d.name for d in on]); return True
    except Exception as e: pass
    s.cycles.device = "CPU"; return False
# ---------- материалы ----------
def mat(layer, tint=(1, 1, 1), rough=1.):
    """Материал со сканом. tint — множитель цвета (краска другого тона)."""
    key = f"{layer}|{tint}|{rough}"
    if key in DATA.materials: return DATA.materials[key]
    d = scans.get(layer); m = DATA.materials.new(key); m["layer"] = layer; m["tint"] = list(tint); m["rough"] = rough; m.use_nodes = True; t = m.node_tree; N = t.nodes; K = t.links.new; b = N["Principled BSDF"]; uv = N.new("ShaderNodeUVMap"); uv.uv_map = "UV0"; im = {}
    for k in ("color", "normal", "rough", "metal"): n = N.new("ShaderNodeTexImage"); n.image = DATA.images.load(f"{d}/{k}.jpg", check_existing=True); n.image.colorspace_settings.name = "sRGB" if k == "color" else "Non-Color"; K(uv.outputs[0], n.inputs[0]); im[k] = n
    vc = N.new("ShaderNodeVertexColor"); vc.layer_name = "tint"; x = N.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = 1; K(im["color"].outputs[0], x.inputs[6]); K(vc.outputs[0], x.inputs[7]); K(x.outputs[2], b.inputs["Base Color"])
    nm = N.new("ShaderNodeNormalMap"); nm.uv_map = "UV0"; K(im["normal"].outputs[0], nm.inputs["Color"]); K(nm.outputs[0], b.inputs["Normal"]); K(im["metal"].outputs[0], b.inputs["Metallic"])
    if rough != 1: q = N.new("ShaderNodeMath"); q.operation = "MULTIPLY"; q.inputs[1].default_value = rough; K(im["rough"].outputs[0], q.inputs[0]); K(q.outputs[0], b.inputs["Roughness"])
    else: K(im["rough"].outputs[0], b.inputs["Roughness"])
    return m
def glass(name="glass", dirt=.15):
    if name in DATA.materials: return DATA.materials[name]
    m = DATA.materials.new(name); m.use_nodes = True; t = m.node_tree; N, K = t.nodes, t.links.new; g = N.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = .03; tr = N.new("ShaderNodeBsdfTransparent"); tr.inputs[0].default_value = (.85, .9, .88, 1); f = N.new("ShaderNodeFresnel"); f.inputs[0].default_value = 1.5; a = N.new("ShaderNodeMixShader"); K(f.outputs[0], a.inputs[0]); K(tr.outputs[0], a.inputs[1]); K(g.outputs[0], a.inputs[2]); K(a.outputs[0], N["Material Output"].inputs[0]); m["layer"] = "glass"; return m
def emissive(name, color=(1, .62, .28), power=20.):
    m = DATA.materials.get(name) or DATA.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.02, .02, .02, 1); b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = power; m["layer"] = "glow"; return m
# ---------- предметы ----------
def obj(name, bm_or_mesh, layer=None, at=(0, 0, 0), rot=(0, 0, 0), grain="auto", tint=(1, 1, 1), rough=1., smooth=35, scale=1., uv=True):
    """Готовый bmesh в координатах игры -> объект. rot — градусы вокруг игровых осей x, y, z."""
    if isinstance(bm_or_mesh, bmesh.types.BMesh): me = DATA.meshes.new(name); bm_or_mesh.to_mesh(me); bm_or_mesh.free()
    else: me = bm_or_mesh
    o = DATA.objects.new(name, me); C.scene.collection.objects.link(o); M = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4(); R = Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[0]), 4, "X"); me.transform(M @ R @ M.inverted() @ M); o.location = G(at)
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(smooth))
    if layer: me.materials.clear(); me.materials.append(layer if isinstance(layer, bpy.types.Material) else mat(layer, tint, rough))
    if uv and layer and not isinstance(layer, bpy.types.Material): boxuv(o, grain); paint(o)
    return o
def _bev(bm, w, seg=2):
    if w > 0: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .5], offset=w, segments=seg, profile=.6, affect="EDGES", clamp_overlap=True)
def box(name, size, at, layer, bevel=.003, rot=(0, 0, 0), grain="auto", seg=1, taper=None, **k):
    """Брусок size (x, y, z) с центром в at. taper=(tx, tz) — сужение верха."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.)
    for v in bm.verts:
        s = (1 + (taper[0] - 1) * (v.co.y > 0), 1 + (taper[1] - 1) * (v.co.y > 0)) if taper else (1, 1); v.co = Vector((v.co.x * size[0] * s[0], v.co.y * size[1], v.co.z * size[2] * s[1]))
    _bev(bm, min(bevel, min(size) * .45), seg); return obj(name, bm, layer, at, rot, grain, **k)
def cyl(name, a, b, r, layer, r2=None, n=16, bevel=.002, grain="auto", caps=True, **k):
    """Цилиндр или конус между точками a и b."""
    a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=caps, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length); _bev(bm, min(bevel, r * .4)); q = Vector((0, 0, 1)).rotation_difference(d.normalized()); bm.transform(q.to_matrix().to_4x4()); return obj(name, bm, layer, (a + b) / 2, grain=grain, **k)
def lathe(name, prof, at, layer, n=24, rot=(0, 0, 0), smooth=40, **k):
    """Тело вращения вокруг Y: prof = [(радиус, высота)…] снизу вверх, при радиусе 0 закрыто."""
    bm = bmesh.new(); rings = []
    for r, y in prof: rings.append([bm.verts.new((0, y, 0))] if r < 1e-6 else [bm.verts.new((r * math.sin(2 * math.pi * i / n), y, r * math.cos(2 * math.pi * i / n))) for i in range(n)])
    for p, q in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n; f = [p[0], q[j], q[i]] if len(p) == 1 else [p[i], p[j], q[0]] if len(q) == 1 else [p[i], p[j], q[j], q[i]]
            if len(p) + len(q) > 2: bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj(name, bm, layer, at, rot, smooth=smooth, **k)
def fillet(pts, r=.05, n=5):
    """Ломаная со скруглёнными углами: так гнут трубы."""
    P = [Vector(p) for p in pts]; o = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        u, v = (a - b), (c - b); k = min(r, u.length * .48, v.length * .48); s, e = b + u.normalized() * k, b + v.normalized() * k; o += [s * (1 - t) ** 2 + b * 2 * t * (1 - t) + e * t * t for t in [i / n for i in range(n + 1)]]
    return o + [P[-1]]
def pipe(name, pts, r, layer, bend=.06, n=10, flanges=False, raw=False, taper=None, grain="auto", **k):
    """Труба, прут, провод, верёвка по точкам. bend — радиус гиба, raw=True — точки уже гладкие. flanges — муфты на концах."""
    P = [Vector(p) for p in pts] if raw else fillet(pts, bend); bm = bmesh.new(); up = None; rings = []; L = 0.; vs = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); up = (up - t * up.dot(t)).normalized() if up is not None and (up - t * up.dot(t)).length > 1e-4 else t.orthogonal().normalized(); s = t.cross(up); rr = r if taper is None else r * (1 + (taper - 1) * i / (len(P) - 1)); rings.append([bm.verts.new(p + (up * math.cos(a) + s * math.sin(a)) * rr) for a in [2 * math.pi * j / n for j in range(n)]]); L += (p - P[i - 1]).length if i else 0; vs.append(L)
    uvl = bm.loops.layers.uv.new("UV0"); m = scans.L[layer]["m"] if isinstance(layer, str) else 1.; g = scans.L[layer]["grain"] if isinstance(layer, str) else ""; W = 2 * math.pi * r / m
    for i in range(len(P) - 1):
        for j in range(n):
            f = bm.faces.new((rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j]))
            for l, (a, b) in zip(f.loops, ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))): u, v = a / n * W, vs[b] / m; l[uvl].uv = (v, u) if g == "u" else (u, v)
    for c in (rings[0][::-1], rings[-1]): bm.faces.new(c)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = obj(name, bm, layer, smooth=50, uv=False, **k); paint(o); out = [o]
    if flanges:
        for p, q in ((P[0], P[1]), (P[-1], P[-2])): d = (q - p).normalized(); out.append(cyl(name + ".fl", p, p + d * r * 1.6, r * 1.75, layer, n=6, bevel=r * .15))
    return join(name, out) if flanges else o
def rivets(name, pts, r, layer, normal=(0, 0, 1), n=8, h=.5):
    """Заклёпки: полусферы r в точках pts, шляпкой вдоль normal."""
    bm = bmesh.new(); q = Vector((0, 1, 0)).rotation_difference(Vector(normal).normalized())
    for p in pts:
        c = Vector(p); rg = [[bm.verts.new(c + q @ Vector((rr * r * math.sin(2 * math.pi * i / n), y * r * h * 2, rr * r * math.cos(2 * math.pi * i / n)))) for i in range(n)] for rr, y in ((1, 0), (.75, .33))]; t = bm.verts.new(c + q @ Vector((0, r * h, 0)))
        for i in range(n): j = (i + 1) % n; bm.faces.new((rg[0][i], rg[0][j], rg[1][j], rg[1][i])); bm.faces.new((rg[1][i], rg[1][j], t))
    return obj(name, bm, layer, smooth=60)
def sheet(name, fn, nu, nv, layer, thick=.0, at=(0, 0, 0), **k):
    """Поверхность из функции fn(u, v) -> (x, y, z), u и v от 0 до 1: гнутый потолок, подушка, штора, крыша."""
    bm = bmesh.new(); g = [[bm.verts.new(fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv): bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
    if thick: bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    return obj(name, bm, layer, at, smooth=k.pop("smooth", 60), **k)
def asset(name, slug, at=(0, 0, 0), rot=(0, 0, 0), scale=1., res="1k", tris=None):
    """Модель Poly Haven (CC0) со своими текстурами. tris — упростить до стольких треугольников. Перед экспортом уйдёт в общий атлас предметов."""
    fin = d = f"{scans.KIT}/models/{slug}-{res}"
    if not os.path.exists(fin):
        import tempfile, shutil; os.makedirs(scans.KIT + "/models", exist_ok=True); d = tempfile.mkdtemp(dir=scans.KIT + "/models")
        j = json.loads(scans.http(f"https://api.polyhaven.com/files/{slug}"))["gltf"][res]["gltf"]; os.makedirs(d, exist_ok=True); open(d + "/a.gltf", "wb").write(scans.http(j["url"]))
        for p, q in j["include"].items(): os.makedirs(os.path.dirname(f"{d}/{p}"), exist_ok=True); open(f"{d}/{p}", "wb").write(scans.http(q["url"]))
        os.chmod(d, 0o755)
        try: os.rename(d, fin)
        except OSError: shutil.rmtree(d)
        d = fin
    old = set(DATA.objects); bpy.ops.import_scene.gltf(filepath=d + "/a.gltf"); new = [o for o in DATA.objects if o not in old]; ms = [o for o in new if o.type == "MESH"]
    for o in ms: o.data.transform(o.matrix_world); o.parent = None; o.matrix_world = Matrix()
    for o in new:
        if o.type != "MESH": DATA.objects.remove(o)
    o = join(name, ms)
    if tris and len(o.data.loop_triangles) == 0: o.data.calc_loop_triangles()
    if tris and len(o.data.loop_triangles) > tris: m = o.modifiers.new("d", "DECIMATE"); m.ratio = tris / len(o.data.loop_triangles); apply(o)
    M = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4(); R = Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[0]), 4, "X"); o.data.transform(M @ R @ M.inverted() @ Matrix.Scale(scale, 4)); o.location = G(at)
    for m in o.data.materials: m["layer"] = "asset:" + slug
    return o
# ---------- правки ----------
def apply(o):
    me = DATA.meshes.new_from_object(o.evaluated_get(C.evaluated_depsgraph_get())); old = o.data; o.modifiers.clear(); o.data = me; return o
def join(name, obs):
    obs = [o for o in obs if o]; bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    C.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = C.view_layer.objects.active; o.name = name; return o
def origin(o, at):
    """Перенести начало координат (ось вращения) в точку игры, не двигая предмет."""
    d = G(at) - o.location; o.data.transform(Matrix.Translation(-d)); o.location = G(at); return o
def copy(o, at=None, move=(0, 0, 0), rot_y=0, mirror=False, name=None):
    q = o.copy(); q.data = o.data.copy(); C.scene.collection.objects.link(q); q.name = name or o.name
    if mirror: q.data.transform(Matrix.Scale(-1, 4, (1, 0, 0))); q.data.flip_normals(); q.location.x *= -1
    if rot_y: R = Matrix.Rotation(math.radians(rot_y), 4, "Z"); q.data.transform(R); q.location = R @ q.location
    q.location += G(move)
    if at is not None: q.location = G(at)
    return q
def boxuv(o, grain="auto", jitter=True, seed=None):
    """Развёртка коробкой в метрах. grain: ось игры, вдоль которой идут волокна (x/y/z), auto — вдоль длинной стороны каждого куска. Каждый кусок берёт своё место скана."""
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.get("UV0") or bm.loops.layers.uv.new("UV0"); bm.faces.ensure_lookup_table(); seen = set(); rnd = random.Random(seed if seed is not None else o.name)
    for f0 in bm.faces:
        if f0.index in seen: continue
        st, isl = [f0], []; seen.add(f0.index)
        while st:
            f = st.pop(); isl.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen: seen.add(g.index); st.append(g)
        vs = [v.co for f in isl for v in f.verts]; ext = [max(v[i] for v in vs) - min(v[i] for v in vs) for i in range(3)]; ax = {"x": 0, "z": 1, "y": 2}.get(grain, ext.index(max(ext))); off = (rnd.random() * 3, rnd.random() * 3) if jitter else (0, 0)
        for f in isl:
            mt = me.materials[f.material_index] if len(me.materials) else None; ly = mt.get("layer") if mt else None; q = scans.L.get(ly, dict(m=1., grain="v")); n = f.normal; k = max(range(3), key=lambda i: abs(n[i])); ab = [i for i in range(3) if i != k]
            if ax in ab: g, s = ax, [i for i in ab if i != ax][0]
            else: s, g = ab
            for l in f.loops: c = l.vert.co; a, b = c[s] / q["m"] + off[0], c[g] / q["m"] + off[1]; l[uv].uv = (b, a) if q["grain"] == "u" else (a, b)
    bm.to_mesh(me); bm.free(); return o
def paint(o, base=(1, 1, 1), var=.10, seed=None, fn=None):
    """Цвет вершин tint (умножается на скан): каждый отдельный кусок чуть темнее или светлее. fn((x, y, z), n) -> множитель: грязь снизу, потёртость у ручки."""
    me = o.data; a = me.color_attributes.get("tint") or me.color_attributes.new("tint", "BYTE_COLOR", "CORNER"); n = len(me.vertices); lab = np.arange(n); e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get("vertices", e); e = e.reshape(-1, 2)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False); r = np.random.RandomState(abs(hash(o.name if seed is None else seed)) % 2 ** 31); k = 1 - var * r.rand(lab.max() + 1)[lab]; li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li); t = np.array(me.materials[0].get("tint", (1, 1, 1))) if len(me.materials) and me.materials[0] else np.ones(3); c = np.ones((len(li), 4), np.float32); c[:, :3] = np.array(base) * t * k[li][:, None]
    if fn: co = np.empty(n * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3) + np.array(o.location); no = np.empty(n * 3); me.vertices.foreach_get("normal", no); no = no.reshape(-1, 3); f = np.asarray(fn(np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1), np.stack([no[:, 0], no[:, 2], -no[:, 1]], 1))); c[:, :3] *= (f if f.ndim == 2 else f[:, None])[li]
    a.data.foreach_set("color", np.clip(c, 0, 1).ravel()); me.color_attributes.active_color = a; return o
# ---------- свет ----------
def lamp(name, at, watts=20., r=.03, color=(1, .58, .27), spot=None, look=None):
    """Свет. Имя решает канал запекания: lamp.* лампы, sky.* улица, fire.* огонь. spot — угол конуса в градусах, look — куда светит."""
    l = DATA.lights.new(name, "SPOT" if spot else "POINT"); l.energy = watts; l.color = color; l.shadow_soft_size = r; o = DATA.objects.new(name, l); C.scene.collection.objects.link(o); o.location = G(at)
    if spot: l.spot_size = math.radians(spot); l.spot_blend = .5; o.rotation_euler = (G(look) - G(at)).to_track_quat("-Z", "Y").to_euler()
    return o
def area(name, at, look, size, watts, color=(.42, .58, .75)):
    l = DATA.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.energy = watts; l.color = color; o = DATA.objects.new(name, l); C.scene.collection.objects.link(o); o.location = G(at); o.rotation_euler = (G(look) - G(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = False; return o
def glow(name, at, r, color=(1, .62, .28), power=40.): bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=r); return obj(name, bm, emissive("glow", color, power), at)
def shot(out, eye, look, fov=70, size=(960, 540), samples=48, exposure=0., view="AgX"):
    """Проба кадра. fov — по вертикали, как в игре."""
    s = C.scene; c = DATA.cameras.new("cam"); o = DATA.objects.new("cam", c); s.collection.objects.link(o); o.location = G(eye); o.rotation_euler = (G(look) - G(eye)).to_track_quat("-Z", "Y").to_euler(); c.sensor_fit = "VERTICAL"; c.angle = math.radians(fov); c.clip_start = .02; s.camera = o; r = s.render; r.resolution_x, r.resolution_y = size; r.filepath = os.path.abspath(out); s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.use_adaptive_sampling = True; s.cycles.max_bounces = 6; s.view_settings.view_transform = view; s.view_settings.look = "AgX - Medium High Contrast" if view == "AgX" else "None"; s.view_settings.exposure = exposure; os.makedirs(os.path.dirname(r.filepath), exist_ok=True); bpy.ops.render.render(write_still=True); DATA.objects.remove(o); log("кадр", out)
# ---------- карта света и экспорт ----------
CH = ("lamp", "sky", "fire")
_DIRS14 = [Vector(d).normalized() for d in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1),(1,1,1),(1,1,-1),(1,-1,1),(1,-1,-1),(-1,1,1),(-1,1,-1),(-1,-1,1),(-1,-1,-1))]
def _bvh(obs):
    from mathutils.bvhtree import BVHTree
    V, F, off = [], [], 0
    for o in obs:
        if o.name.split(".")[0] in ("glass", "glow", "mv"): continue
        me, M = o.data, o.matrix_world
        V.extend(M @ v.co for v in me.vertices); F.extend([i + off for i in p.vertices] for p in me.polygons); off += len(me.vertices)
    return BVHTree.FromPolygons(V, F) if F else None
def _eye_points(obs, bvh, eyes):
    if not eyes or bvh is None: return None
    if not isinstance(eyes, str): return np.array([tuple(G(p)) for p in eyes], np.float32)
    ws = np.vstack([np.array([tuple(o.matrix_world @ v.co) for v in o.data.vertices], np.float32) for o in obs if len(o.data.vertices)])
    lo, hi = ws.min(0), ws.max(0); pts = []
    if eyes in ("auto", "inside"):
        a, b = lo + .08, hi - .08
        if (b > a).all():
            st = np.clip((b - a) / np.array([7., 14., 6.]), .22, .45)
            xs, ys, zs = [np.linspace(a[i], b[i], max(2, int(round((b[i] - a[i]) / st[i])) + 1)) for i in range(3)]
            for x in xs:
                for y in ys:
                    for z in zs:
                        p = Vector((float(x), float(y), float(z))); _, _, _, d = bvh.find_nearest(p)
                        if d is None or d < .06: continue
                        fr = bk = 0
                        for dr in _DIRS14:
                            loc, nm, _, _ = bvh.ray_cast(p, dr)
                            if loc is not None:
                                dp = dr.dot(nm)
                                if dp > .01: bk += 1
                                elif dp < -.01: fr += 1
                        if bk <= fr and bk < 8: pts.append((float(x), float(y), float(z)))
    if eyes in ("auto", "outside"):
        z0 = float(lo[2]) + .15 if lo[2] < .1 else max(.25, float(lo[2]) - .15)
        for off in (.45, 2.2):
            xs = np.linspace(lo[0] - off, hi[0] + off, max(3, min(8, int((hi[0] - lo[0] + 2 * off) / .9) + 1)))
            ys = np.linspace(lo[1] - off, hi[1] + off, max(3, min(14, int((hi[1] - lo[1] + 2 * off) / .9) + 1)))
            zs = np.linspace(z0, float(hi[2]) + min(off, .8), max(3, min(6, int((hi[2] - z0 + min(off, .8)) / .7) + 1)))
            cand = [(float(x), float(y), float(z)) for x in (xs[0], xs[-1]) for y in ys for z in zs] + [(float(x), float(y), float(z)) for y in (ys[0], ys[-1]) for x in xs[1:-1] for z in zs] + [(float(x), float(y), float(hi[2] + off)) for x in xs[1:-1] for y in ys[1:-1]]
            for c in cand:
                _, _, _, d = bvh.find_nearest(Vector(c))
                if d is None or d >= .06: pts.append(c)
    return np.array(pts, np.float32) if pts else None
def _vis_mask(o, bvh, E):
    me = o.data; nl = len(me.loops); nf = nl // 3
    if o.name.split(".")[0] == "mv" or bvh is None or E is None or nf == 0: return np.ones(nf, bool)
    lv = np.empty(nl, np.int64); me.loops.foreach_get("vertex_index", lv); f = lv.reshape(nf, 3)
    M = o.matrix_world; W = np.array([tuple(M @ v.co) for v in me.vertices], np.float32)
    p0, p1, p2 = W[f[:, 0]], W[f[:, 1]], W[f[:, 2]]; C = (p0 + p1 + p2) / 3.
    cr = np.cross(p1 - p0, p2 - p0); L = np.linalg.norm(cr, axis=1); A = L * .5; N = cr / np.maximum(L, 1e-12)[:, None]
    D = E @ N.T - (C * N).sum(1)[None, :]; vis = np.zeros(nf, bool); rc = bvh.ray_cast
    for t in range(nf):
        if A[t] < 1e-10: continue
        ix = np.where(D[:, t] > .005)[0]
        if not len(ix): continue
        nt = N[t]; ct = C[t]; dv = E[ix] - ct; ds = np.linalg.norm(dv, axis=1)
        order = ix[np.argsort(-(D[ix, t] / np.maximum(ds, 1e-6)))]
        pts = [ct] if A[t] < .004 else ([ct, .85 * p0[t] + .15 * ct, .85 * p1[t] + .15 * ct, .85 * p2[t] + .15 * ct] if A[t] < .15 else [ct, .85 * p0[t] + .15 * ct, .85 * p1[t] + .15 * ct, .85 * p2[t] + .15 * ct, .5 * (p0[t] + p1[t]), .5 * (p1[t] + p2[t]), .5 * (p2[t] + p0[t])])
        nv = nt * .002; ok = False
        for e in E[order]:
            ev = Vector((float(e[0]), float(e[1]), float(e[2])))
            for pt in pts:
                ov = Vector((float(pt[0] + nv[0]), float(pt[1] + nv[1]), float(pt[2] + nv[2])))
                ray = ev - ov; ln = ray.length
                if ln <= .005: ok = True; break
                loc, _, _, _ = rc(ov, ray / ln, ln - .004)
                if loc is None: ok = True; break
            if ok: break
        vis[t] = ok
    # 1-шаговое расширение по гладким рёбрам (угол < 45°), чтобы не терять край изогнутых поверхностей
    edges = {}
    for t in range(nf):
        a, b, c = int(f[t, 0]), int(f[t, 1]), int(f[t, 2])
        for u, v in ((a, b), (b, c), (c, a)): edges.setdefault((u, v) if u < v else (v, u), []).append(t)
    add = vis.copy()
    for ts in edges.values():
        if len(ts) == 2 and vis[ts[0]] != vis[ts[1]] and float(np.dot(N[ts[0]], N[ts[1]])) > .7: add[ts[0]] = add[ts[1]] = True
    return add
def uv1(obs, S, pad=3, density=None, eyes="auto", occ=None):
    """Вторая развёртка всех предметов в один атлас: плоские куски целиком, масштаб настоящий. density(o) — во сколько раз гуще (видимое крупно) или реже (изнанка). eyes — отсечение невидимых граней ("auto"|"inside"|"outside"|список точек|None)."""
    import xatlas; from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; P = []; tot = 0.; tot_all = 0.; nt_all = 0; nt_vis = 0; bpy.ops.object.select_all(action="DESELECT")
    bvh = _bvh(occ if occ is not None else obs) if eyes else None; E = _eye_points(occ if occ is not None else obs, bvh, eyes) if eyes else None
    for o in obs:
        # Убираем лишние UV-слои (например UVMap от 2D-кривых) через bmesh, иначе UV1 уезжает в TEXCOORD_2
        extra = [u.name for u in o.data.uv_layers if u.name not in ("UV0", "UV1")]
        if extra:
            bm = bmesh.new(); bm.from_mesh(o.data)
            for k in extra:
                ul = bm.loops.layers.uv.get(k)
                if ul is not None: bm.loops.layers.uv.remove(ul)
            bm.to_mesh(o.data); bm.free()
        l = o.data.uv_layers.get("UV1") or o.data.uv_layers.new(name="UV1"); o.data.uv_layers.active = l; o.select_set(True)
    C.view_layer.objects.active = obs[0]; bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=math.radians(66), margin_method="FRACTION", rotate_method="AXIS_ALIGNED", island_margin=.0005, area_weight=0., correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode="OBJECT")
    for o in obs:
        me = o.data; nl = len(me.loops); nf = nl // 3; lv = np.empty(nl, np.int64); me.loops.foreach_get("vertex_index", lv); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3); uv = np.empty(nl * 2); l = me.uv_layers["UV1"]; l.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2); f = np.arange(nl).reshape(-1, 3)      # export уже триангулировал
        vis = _vis_mask(o, bvh, E) if E is not None else np.ones(nf, bool)
        a3 = np.linalg.norm(np.cross(co[lv[f[:, 1]]] - co[lv[f[:, 0]]], co[lv[f[:, 2]]] - co[lv[f[:, 0]]]), axis=1) / 2
        dn = density(o) if density else 1.; tot_all += float(a3.sum()) * dn ** 2; nt_all += nf; nt_vis += int(vis.sum())
        if not vis.any(): P.append((o, vis, None, None)); continue
        key = np.unique(np.hstack([lv[:, None], np.round(uv * 1e5).astype(np.int64)]), axis=0, return_inverse=True)[1].ravel(); n = key.max() + 1; F_ = key[f]; e = np.vstack([F_[:, :2], F_[:, 1:]]); _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False); isl = lab[F_[:, 0]]
        d1, d2 = uv[f[:, 1]] - uv[f[:, 0]], uv[f[:, 2]] - uv[f[:, 0]]; a2 = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) / 2; m = lab.max() + 1; ia3 = np.bincount(isl, a3, m); tiny = np.where(ia3 < 1e-3, .55, 1.) if eyes else 1.; k = np.sqrt(ia3 / np.maximum(np.bincount(isl, a2, m), 1e-14)) * dn * tiny; u = np.zeros((n, 2)); u[key] = uv; u *= k[lab][:, None]
        Fv = F_[vis]; uniq, inv = np.unique(Fv, return_inverse=True); tot += float((a3[vis] * (tiny[isl[vis]] ** 2 if eyes else 1.)).sum()) * dn ** 2; P.append((o, vis, u[uniq].astype(np.float32), inv.reshape(-1, 3).astype(np.uint32)))
    if S == "auto" or (isinstance(S, (int, float)) and S <= 0):
        need = (max(tot, 1e-6) / .70) ** .5 * 14.0                                                       # целевые ~0.14 пикс/см видимой площади
        S = 256 if need <= 256 else 512 if need <= 512 else 1024
    S = int(S); S_pack = S - 2 if E is not None else S; d = S_pack * (.72 / max(tot, 1e-6)) ** .5; best = None; best_d = d
    def _pack(dd, pd):
        A = xatlas.Atlas()
        for o, vis, u, F_ in P:
            if F_ is not None: A.add_uv_mesh(u, F_)
        c, p = xatlas.ChartOptions(), xatlas.PackOptions(); p.padding = pd; p.resolution = S_pack; p.texels_per_unit = dd; p.bilinear = True; p.rotate_charts = True; A.generate(c, p)
        return A if A.atlas_count == 1 and max(A.width, A.height) <= S_pack else None
    use_pad = pad if S >= 1024 else min(pad, 2)
    hi = None
    for _ in range(18):
        A = _pack(d, use_pad)
        if A is not None: best, best_d = A, d; break
        hi = d; d *= .82
    if best is None and use_pad > 1:
        use_pad = 1; d = S_pack * (.55 / max(tot, 1e-6)) ** .5
        for _ in range(12):
            A = _pack(d, use_pad)
            if A is not None: best, best_d = A, d; break
            hi = d; d *= .80
    if best is not None and hi is not None:
        lo = best_d
        for _ in range(4):
            mid = (lo * hi) ** .5; A = _pack(mid, use_pad)
            if A is not None: best, best_d, lo = A, mid, mid
            else: hi = mid
    if best is None: raise RuntimeError(f"uv1: не влезло в {S}x{S}")
    A, d = best, best_d; drop_a = (1. - tot / max(tot_all, 1e-9)) * 100.; drop_f = (1. - nt_vis / max(nt_all, 1)) * 100.
    log(f"карта света {S}: {d / 100:.2f} пикс/см, занято {A.utilization * 100:.0f}%, pad={use_pad}, отброшено {drop_f:.0f}% граней / {drop_a:.0f}% площади ({len(E) if E is not None else 0} точек глаза)")
    mi = 0; off_px = 2. if E is not None else 0.; dead = .5 / S
    for o, vis, u, F_ in P:
        nf = len(vis); out_uv = np.full((nf, 3, 2), (dead, dead), np.float32)
        if F_ is not None:
            m, ix, uv = A[mi]; mi += 1; a = (np.asarray(uv)[np.asarray(ix).reshape(-1)] * np.array([A.width, A.height]) + off_px) / S; a[:, 1] = 1 - a[:, 1]; out_uv[vis] = a.reshape(-1, 3, 2)
        o.data.uv_layers["UV1"].data.foreach_set("uv", out_uv.ravel())
    return {"size": S, "pad": use_pad, "px_per_cm": round(d / 100., 3), "util": round(float(A.utilization), 3), "vis_faces": round(nt_vis / max(nt_all, 1), 3), "vis_area": round(tot / max(tot_all, 1e-9), 3)}
def bake(obs, S, samples=256, margin=6, bounces=6):
    """R лампы, G улица, B огонь, A затенение. Возвращает (S, S, 4) в линейных единицах освещённости (ровно под белую ламбертову поверхность)."""
    s = C.scene; img = DATA.images.new("bake", S, S, float_buffer=True, alpha=False); mats = {m for o in obs for m in o.data.materials if m}; tn, nl = [], []
    for m in mats:
        N = m.node_tree.nodes; K = m.node_tree.links; n = N.new("ShaderNodeTexImage"); n.image = img; u = N.new("ShaderNodeUVMap"); u.uv_map = "UV1"; K.new(u.outputs[0], n.inputs[0]); N.active = n; tn += [(m, n), (m, u)]; b = N.get("Principled BSDF")
        if b and b.inputs["Normal"].links: k = b.inputs["Normal"].links[0]; nl.append((m, k.from_node.name, k.from_socket.name)); K.remove(k)      # рельеф добавит игра, в карте света он лишний
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs: o.select_set(True)
    C.view_layer.objects.active = obs[0]; s.cycles.samples = samples; s.cycles.max_bounces = bounces; s.render.bake.margin = min(margin, 4 if S <= 512 else margin); s.cycles.use_denoising = False; out = np.zeros((S, S, 4), np.float32); ls = [o for o in DATA.objects if o.type == "LIGHT" or o.name.startswith("glow.")]; hid = {o: o.hide_render for o in ls}; w = s.world.node_tree.nodes["Background"].inputs[1]; w0 = w.default_value
    def grab(): a = np.empty(S * S * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(S, S, 4)[::-1, :, :3] @ np.array([.3, .55, .15], np.float32)
    for i, c in enumerate(CH):
        on = [o for o in ls if o.name.startswith(c + ".")]
        for o in ls: o.hide_render = o not in on or hid[o]
        w.default_value = w0 if c == "sky" else 0
        if not on and not (c == "sky" and w0 > 0): continue
        # белый свет: цвет канала задаёт игра
        col = {o: tuple(o.data.color) for o in on if o.type == "LIGHT"}
        for o in col: k = float(np.dot(col[o], (.3, .55, .15))); o.data.color = (1, 1, 1); o.data.energy *= k
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True); out[..., i] = grab()
        for o in col: k = float(np.dot(col[o], (.3, .55, .15))); o.data.color = col[o]; o.data.energy /= k
        log("запечён", c)
    for o in ls: o.hide_render = hid[o]
    w.default_value = w0; s.cycles.samples = max(32, samples // 4); bpy.ops.object.bake(type="AO", use_clear=True); out[..., 3] = grab()
    for m, n in tn: m.node_tree.nodes.remove(n)
    for m, a, k in nl: m.node_tree.links.new(m.node_tree.nodes[a].outputs[k], m.node_tree.nodes["Principled BSDF"].inputs["Normal"])
    return out
def soften(E, m=None):
    """Убрать зерно запекания, не размывая границ островов: шумоподавитель Cycles на запекание не действует."""
    import cv2; return np.dstack([cv2.bilateralFilter(cv2.medianBlur(E[..., i].astype(np.float32), 3), 5, float(max(1e-4, np.percentile(E[..., i], 95))) * .12, 1.6) for i in range(E.shape[2])])
def export(path, lm=1024, samples=256, density=None, bake_light=True, keep=(), extras=None, layers="train", eyes="auto", rdo=1.):
    """Собрать всё, что есть в сцене: неподвижное -> один объект static, mv.* и glass.* и glow.* отдельно. Пишет path.glb, path-lm.ktx2, path.json. layers — какой набор слоёв читает сетка: train или world (scans.SETS). eyes — отсечение невидимых граней в карте света."""
    from PIL import Image; name = os.path.basename(path); ms = [o for o in DATA.objects if o.type == "MESH" and not o.name.startswith("tmp.")]; sp = [o for o in ms if o.name.split(".")[0] in ("mv", "glass", "glow") or o.name in keep]; st = [o for o in ms if o not in sp]
    for o in ms:
        if o.name.split(".")[0] == "glow": continue
        for m in o.data.materials:
            if m and str(m.get("layer", "")).startswith("asset:"): raise SystemExit(f"{o.name}: предмет со своей текстурой; сначала bl.atlas_assets()")
        if not o.data.uv_layers.get("UV0"): boxuv(o)
        if not o.data.color_attributes.get("tint"): paint(o)
    for o in st: o.data.transform(Matrix.Translation(o.location)); o.location = (0, 0, 0)
    groups = {}
    for o in st: groups.setdefault(o.name.split(":")[0] if ":" in o.name else "static", []).append(o)      # имя "roof:доска" -> отдельная сетка roof (крышу прячем изнутри)
    stat = [join(k, v) for k, v in groups.items()]; obs = stat + [o for o in sp if o.name.split(".")[0] != "glow"]
    for o in obs: bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    info = {"id": name, "layers": layers, "tris": {o.name: len(o.data.polygons) for o in obs}, "lights": [{"name": o.name, "pos": [round(o.location.x, 3), round(o.location.z, 3), round(-o.location.y, 3)], "w": round(o.data.energy, 1)} for o in DATA.objects if o.type == "LIGHT"], **(extras or {})}; log("треугольников", sum(info["tris"].values()), info["tris"])
    lit = [o for o in obs if o.name.split(".")[0] != "glass"]; lm_info = uv1(lit, lm, density=density, eyes=eyes, occ=obs)
    if lm_info: info["lm"] = lm_info
    lm_sz = lm_info["size"] if isinstance(lm_info, dict) and "size" in lm_info else int(lm); solid = [o for o in lit]
    if bake_light:
        E = soften(bake(solid, lm_sz, samples))
        if eyes and lm_info: E[-2:, :2, :] = 0.                                                          # гарантированный ноль в угле, куда сложены невидимые грани
        q = [max(1e-4, float(np.percentile(E[..., i], 99.7))) for i in range(3)]; info["scale"] = [round(x, 4) for x in q]; I = np.dstack([np.sqrt(np.clip(E[..., i] / q[i], 0, 1)) for i in range(3)] + [np.clip(E[..., 3], 0, 1)]); np.save(f"{scans.TMP}/{name}-lm.npy", E.astype(np.float16)); Image.fromarray((I * 255 + .5).astype(np.uint8)).save(path + "-lm.png"); K, env = scans.ktx(); th = os.environ.get("KTX_THREADS", "6"); r = subprocess.run([K, "create", "--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", str(rdo), "--zstd", "18", "--threads", th, path + "-lm.png", path + "-lm.ktx2"], env=env, capture_output=True, text=True); print(r.stdout, r.stderr[-400:])
    # слой в альфу цвета вершин, лишние материалы прочь
    ids = {n: i for i, n in enumerate(scans.SETS[layers])}; one = {k: DATA.materials.new(k) for k in ("surf", "glass", "glow")}
    for o in obs + [o for o in sp if o not in obs]:
        me = o.data; k = o.name.split(".")[0]; k = k if k in ("glass", "glow") else "surf"
        if k == "surf":
            bad = {m.get("layer") for m in me.materials if m} - set(ids)
            if bad: log("ВНИМАНИЕ", o.name, "слоёв нет в наборе", layers, bad)
            ly = np.array([ids.get(m.get("layer"), 0) if m else 0 for m in me.materials] or [0]); mi = np.empty(len(me.polygons), int); me.polygons.foreach_get("material_index", mi); n = np.empty(len(me.polygons), int); me.polygons.foreach_get("loop_total", n); a = me.color_attributes["tint"]; c = np.empty(len(me.loops) * 4, np.float32); a.data.foreach_get("color", c); c = c.reshape(-1, 4); c[:, 3] = np.repeat(ly[mi], n) / 255.; b = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); b.data.foreach_set("color", c.ravel()); me.color_attributes.remove(me.color_attributes["tint"]); me.color_attributes.active_color = me.color_attributes["Color"]; me.color_attributes.render_color_index = 0
        me.materials.clear(); me.materials.append(one[k])
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs + sp: o.select_set(True)
    t = f"{scans.TMP}/{name}-raw.glb"; bpy.ops.export_scene.gltf(filepath=t, use_selection=True, export_format="GLB", export_yup=True, export_apply=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False, export_materials="EXPORT", export_lights=False)
    r = subprocess.run([scans.KIT + "/gltfpack", "-i", t, "-o", path + ".glb", "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "16", "-vtf", "-vn", "8", "-vc", "8"], capture_output=True, text=True); print(r.stdout[-300:], r.stderr[-300:]); info["bytes"] = {f: os.path.getsize(path + f) for f in (".glb", "-lm.ktx2") if os.path.exists(path + f)}; json.dump(info, open(path + ".json", "w"), ensure_ascii=False, indent=1); log("готово", info["bytes"]); return info
