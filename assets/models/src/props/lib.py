"""Вещи: подробный исходник (модель Poly Haven или своя лепка из kit/bl) печётся на лёгкую сетку, старится и уходит в glb со своим атласом.
  it = Item("axe"); it.hi = [...]; it.low(2000); it.place((0, -.15, .02)); it.grade = fn; build("axe", [it], 1024)
Координаты игровые: метры, Y вверх, +Z вперёд, ноль в точке хвата. Отдельные узлы: glow.* светится, glass.* стекло, mv.* подвижное."""
import bpy, bmesh, io, json, math, os, struct, subprocess, sys, tempfile, numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.ndimage import distance_transform_edt
from kit import bl, scans
from kit.bl import G, log
from kit.sdf import noise, ridged
from kit.model import _raster
F = np.float32; OUT = os.environ.get("OUT", "out/props"); os.makedirs(OUT, exist_ok=True); DRAFT = bool(os.environ.get("DRAFT")); RES = "2k"
def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t, F); t = t[:, None] if t.ndim and ( np.ndim(a) == 2 or np.ndim(b) == 2 or np.size(b) == 3) else t; return np.asarray(a, F) * (1 - t) + np.asarray(b, F) * t
def hexc(h): h = h.lstrip("#"); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)
def lum(c): return c @ np.array([.3, .59, .11], F)
def sat(c, k): g = lum(c)[:, None]; return g + (c - g) * k
def pts(o): a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get("co", a); a = a.reshape(-1, 3) + np.array(o.location); return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)      # вершины в координатах игры
def move(o, d): o.data.transform(Matrix.Translation(o.location + G(d))); o.location = (0, 0, 0); return o
def dup(o, name): q = o.copy(); q.data = o.data.copy(); bpy.context.scene.collection.objects.link(q); q.name = name; return q
def parts(slug, rot=(0, 0, 0), scale=1., res=None):
    """Модель Poly Haven отдельными частями: {имя: объект}, уже в координатах игры, повёрнутая."""
    bl.asset("tmp", slug, res=res or RES); bpy.data.objects.remove(bpy.data.objects["tmp"]); old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{scans.KIT}/models/{slug}-{res or RES}/a.gltf"); new = [o for o in bpy.data.objects if o not in old]; d = {}; bpy.context.view_layer.update()      # без этого у дочерних частей (крышка, защёлки) положение ещё не посчитано
    A = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4(); R = Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[0]), 4, "X"); T = A @ R @ A.inverted() @ Matrix.Scale(scale, 4)
    for o in new:
        if o.type == "MESH": o.data.transform(T @ o.matrix_world); d[o.name.replace(slug, "").strip("_") or "main"] = o
    for o in d.values(): o.parent = None; o.matrix_world = Matrix()
    for o in new:
        if o.type != "MESH": bpy.data.objects.remove(o)
    return d
def split_mat(o, key):
    """Отделить грани с материалом, в имени которого есть key (стекло). Возвращает (остальное, отделённое)."""
    ix = [i for i, m in enumerate(o.data.materials) if m and key in m.name]; q = dup(o, o.name + "." + key)
    for ob, keep in ((o, False), (q, True)):
        bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.material_index in ix) != keep], context="FACES"); bm.to_mesh(ob.data); bm.free()
    return o, q
def cut(o, fn):
    """Удалить грани, у которых fn(центры в координатах игры) истинно."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); c = np.array([f.calc_center_median() for f in bm.faces]); k = np.asarray(fn(np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1))); bmesh.ops.delete(bm, geom=[f for f, x in zip(bm.faces, k) if x], context="FACES"); bm.to_mesh(o.data); bm.free(); return o
def islands(o):
    """Номер куска для каждой вершины (по связности)."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    me = o.data; n = len(me.vertices); e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get("vertices", e); e = e.reshape(-1, 2); return connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False)[1]
class Item:
    def __init__(s, id): s.id = id; s.hi = []; s.lo = None; s.sub = []; s.density = 1.; s.ext = .004; s.grade = None; s.extra = {}; s.uvfix = None; s.sharp = 42; s.flip = sys.argv[0].endswith("hand.py")      # вещи для рук отдаём в осях камеры: вперёд −Z
    def low(s, tris, src=None, weld=2e-4, drop=0):
        """Лёгкая сетка из подробной. drop — выкинуть куски мельче стольких метров (их нарисует карта нормалей)."""
        o = bl.join("lo", [dup(q, "t") for q in (src or s.hi)]); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld); bm.to_mesh(o.data); bm.free()
        if drop:
            lab = islands(o); p = pts(o); lo = np.full((lab.max() + 1, 3), 9.); hi = -lo; np.minimum.at(lo, lab, p); np.maximum.at(hi, lab, p); bad = np.linalg.norm(hi - lo, axis=1) < drop; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if bad[lab[v.index]]], context="VERTS"); bm.to_mesh(o.data); bm.free()
        o.data.calc_loop_triangles(); n = len(o.data.loop_triangles)
        if n > tris: m = o.modifiers.new("d", "DECIMATE"); m.ratio = tris / n; bl.apply(o)
        s.lo = o; return o
    def add(s, name, o, mat=None): o.name = name; s.sub.append((name, o, mat or name.split(".")[0])); return o      # отдельный узел; mat: "atlas" — печётся вместе с предметом, glass, glow
    def all(s): return s.hi + ([s.lo] if s.lo else []) + [o for _, o, _ in s.sub]
    def place(s, at):
        """Сделать точку at нулём."""
        for o in s.all(): move(o, (-at[0], -at[1], -at[2]))
        return s
    def center(s, y=None, z=None, w=.02):
        """Середина рукояти на высоте y (или на глубине z)."""
        p = np.concatenate([pts(o) for o in s.hi]); k = np.abs(p[:, 1] - y) < w if y is not None else np.abs(p[:, 2] - z) < w; q = p[k]; return (q.min(0) + q.max(0)) / 2
def _prep(o, sharp):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); me = o.data; me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(sharp))
    for n in [l.name for l in me.uv_layers if not l.name.startswith('.')]: me.uv_layers.remove(me.uv_layers[n])
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    me.uv_layers.new(name="UV"); me.materials.clear()
def _arr(o):
    me = o.data; n = len(me.loops); v = np.empty(n, np.int64); me.loops.foreach_get("vertex_index", v); N = np.empty(n * 3, F); me.corner_normals.foreach_get("vector", N); return v, N.reshape(-1, 3)
def unwrap(lows, S, pad):
    """Один атлас на все сетки. Острые рёбра режут развёртку, чтобы карта нормалей не текла через край."""
    import xatlas; P = []; area = 0
    for o, d, fix in lows:
        v, N = _arr(o); co = (fix(pts(o).astype(F)) if fix else pts(o).astype(F)) * d; key = np.unique(np.hstack([v[:, None], np.round(N * 50).astype(int)]), axis=0, return_inverse=True); u, ix = key[0], key[1].ravel(); first = np.zeros(len(u), int); first[ix] = np.arange(len(ix)); P.append((o, co[u[:, 0]], ix, N[first])); t = co[v].reshape(-1, 3, 3); area += np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum() / 2
    d = S * (.72 / area) ** .5
    for _ in range(45):
        A = xatlas.Atlas(); c, p = xatlas.ChartOptions(), xatlas.PackOptions(); c.max_cost = 3.; c.normal_seam_weight = 1200.; c.normal_deviation_weight = 1.5; p.padding = pad; p.resolution = S; p.texels_per_unit = d; p.bilinear = True; p.bruteForce = False
        for o, co, ix, N in P: A.add_mesh(co, ix.reshape(-1, 3).astype(np.uint32), N)
        A.generate(c, p)
        if A.atlas_count == 1 and max(A.width, A.height) <= S: break
        d *= .955
    else: raise SystemExit("атлас не сошёлся")
    log(f"атлас {S}: {d / 1000:.2f} пикс/мм, занято {A.utilization * 100:.0f}%")
    for i, (o, co, ix, N) in enumerate(P): _, f, uv = A[i]; a = (uv * np.array([A.width, A.height]) / S)[np.asarray(f).ravel()].astype(F); o.data.uv_layers["UV"].data.foreach_set("uv", a.ravel())
    return d
def _emit(mats, what):
    """Переключить материалы исходника на показ одного канала. Возвращает функцию отката."""
    undo = []
    for m in mats:
        t = m.node_tree; N = t.nodes; out = next(n for n in N if n.type == "OUTPUT_MATERIAL"); b = next((n for n in N if n.type == "BSDF_PRINCIPLED"), None); l0 = out.inputs[0].links[0].from_socket; e = N.new("ShaderNodeEmission"); new = [e]; g = lambda s: (s.links[0].from_socket if s.links else None, s.default_value)
        if what == "color": s, v = g(b.inputs["Base Color"]); (t.links.new(s, e.inputs[0]) if s else setattr(e.inputs[0], "default_value", v))
        else:
            c = N.new("ShaderNodeCombineColor"); new.append(c)
            for i, k in enumerate(("Roughness", "Metallic")): s, v = g(b.inputs[k]); (t.links.new(s, c.inputs[i]) if s else setattr(c.inputs[i], "default_value", v))
            q = N.new("ShaderNodeNewGeometry"); new.append(q); t.links.new(q.outputs["Pointiness"], c.inputs[2]); t.links.new(c.outputs[0], e.inputs[0])
        t.links.new(e.outputs[0], out.inputs[0]); undo.append((t, out, l0, new))
    def back():
        for t, out, l0, new in undo:
            t.links.new(l0, out.inputs[0])
            for n in new: t.nodes.remove(n)
    return back
def _bake(o, hi, S, kind, samples, ext, others):
    s = bpy.context.scene; img = bpy.data.images.new("b", S, S, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"; m = bpy.data.materials.new("bk"); m.use_nodes = True; n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = img; m.node_tree.nodes.active = n; o.data.materials.clear(); o.data.materials.append(m)
    for q in others: q.hide_render = True
    for q in hi: q.hide_render = False
    o.hide_render = False; bpy.ops.object.select_all(action="DESELECT")
    for q in hi: q.select_set(True)
    o.select_set(True); bpy.context.view_layer.objects.active = o; s.cycles.samples = samples; s.cycles.use_denoising = False; b = s.render.bake; b.margin = 2; b.normal_space = "TANGENT"
    if kind == "AO": bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); [setattr(q, "hide_render", True) for q in hi]
    bpy.ops.object.bake(type=kind, use_clear=True, use_selected_to_active=kind != "AO", cage_extrusion=ext, max_ray_distance=ext * 2.5) if kind != "AO" else bpy.ops.object.bake(type="AO", use_clear=True)
    a = np.empty(S * S * 4, F); img.pixels.foreach_get(a); bpy.data.images.remove(img); o.data.materials.clear(); bpy.data.materials.remove(m); return a.reshape(S, S, 4)[..., :3]      # строки снизу вверх, как uv
class Maps: pass
def pil(name, w, d, y, h, k, nx=60, nt=72, layer="cloth", wave=1.):
    """Сложенный слой ткани: сплюснутое кольцо вдоль X (ширина w, глубина d, толщина h, середина на высоте y), сгибы спереди и сзади. k — зерно волны."""
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False); q = lambda a, e: np.sign(a) * np.abs(a) ** e; bm = bmesh.new(); R = []; a = min(w, d) / .4 * wave
    for i in range(nx):
        u = i / (nx - 1); x = (u - .5) * w; e = 1 - .10 * abs(u * 2 - 1) ** 8; z = q(np.cos(th), .30) * d / 2 * e; R.append([bm.verts.new((x + a * .004 * math.sin(k * 2 + c / d * 4), y + s * h / 2 * e * (1 + .12 * math.sin(u * 8 + k)) + a * (.004 * math.sin(u * 5 + k) + .003 * math.sin(c / d * 6 + k * 2)), c + a * .004 * math.sin(u * 7 + k * 3))) for c, s in zip(z, q(np.sin(th), .55))])
    [bm.faces.new((R[i][j], R[i + 1][j], R[i + 1][(j + 1) % nt], R[i][(j + 1) % nt])) for i in range(nx - 1) for j in range(nt)]; [bm.faces.new(r) for r in (R[0], R[-1])]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bl.obj(name, bm, layer, smooth=70)
def each(items, S=512, **k):
    for it in items: build(it.id, [it], getattr(it, 'S', S), **k)
def build(name, items, S=1024, pad=4, nrm=1024, orm=512, q=8):
    """Развёртка, запечка, старение, glb. items с одним атласом."""
    if DRAFT: S //= 2; pad = 2
    s = bpy.context.scene; s.world.light_settings.distance = .12; lows = []
    for it in items:
        for o in [it.lo] + [o for _, o, k in it.sub if k == "atlas"]:
            if o is None: continue
            _prep(o, it.sharp); lows.append((o, it.density, it.uvfix)); o["it"] = it.id
    d = unwrap(lows, S, pad); tex = dict(color=np.zeros((S, S, 3), F), normal=np.zeros((S, S, 3), F), orm=np.zeros((S, S, 3), F)); tex["normal"][:] = (.5, .5, 1); own = np.zeros((S, S), bool); every = [o for o in bpy.data.objects if o.type == "MESH"]; tri = {}
    for it in items:
        ls = [o for o in [it.lo] + [o for _, o, k in it.sub if k == "atlas"] if o]; mats = {m for h in it.hi for m in h.data.materials if m}
        for h in it.hi:
            if not h.data.materials: raise SystemExit(f"{h.name}: нет материала")
        for lo in ls:
            hi = it.hi if lo is it.lo else [h for h in it.hi if h.name.startswith(lo.name + "@")] or it.hi      # исходник подвижной части: имя «часть@…»
            if lo is it.lo: hi = [h for h in it.hi if "@" not in h.name]
            u = _emit(mats, "color"); C = _bake(lo, hi, S, "EMIT", 16, it.ext, every); u(); u = _emit(mats, "rme"); R = _bake(lo, hi, S, "EMIT", 16, it.ext, every); u(); N = _bake(lo, hi, S, "NORMAL", 16, it.ext, every); A = _bake(lo, hi, S, "AO", 192, it.ext, every)[..., 0]
            v, _ = _arr(lo); co = pts(lo).astype(F)[v]; nl = _arr(lo)[1]; nl = np.stack([nl[:, 0], nl[:, 2], -nl[:, 1]], 1); uv = np.empty(len(v) * 2, F); lo.data.uv_layers["UV"].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2); fa = np.arange(len(v)).reshape(-1, 3); T = np.full((S, S), -1, np.int64); B = np.zeros((S, S, 3)); _raster(uv.astype(float), fa, S, 0., T, B); _raster(uv.astype(float), fa, S, 1.5, T, B); k = (T >= 0) & ~own; own |= k; f = fa[T[k]]; w = B[k].astype(F)[..., None]
            m = Maps(); m.p = (co[f] * w).sum(1); m.n = (nl[f] * w).sum(1); m.color = np.clip(C[k], 0, 1) ** (1 / 2.2); m.rough = R[k][:, 0]; m.metal = R[k][:, 1]; m.edge = np.clip((R[k][:, 2] - .5) * 2, -1, 1); m.ao = A[k]; m.nt = N[k]; m.part = lo.name; m.uv = np.stack(np.nonzero(k)[::-1], 1) / S
            if it.grade: it.grade(m)
            cv = 1 - .45 * (1 - m.ao); tex["color"][k] = np.clip(m.color, 0, 1) * cv[:, None]; tex["normal"][k] = m.nt; tex["orm"][k] = np.stack([m.ao, np.clip(m.rough, .05, 1), np.clip(m.metal, 0, 1)], 1)
        log("запечён", it.id)
    ix = distance_transform_edt(~own, return_distances=False, return_indices=True); img = {}
    for k, a in tex.items(): a = a[ix[0], ix[1]][::-1]; img[k] = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    img["orm"] = img["orm"].resize((min(S, orm),) * 2, Image.LANCZOS); img["normal"] = img["normal"].resize((min(S, nrm),) * 2, Image.LANCZOS)
    for o in every: o.hide_render = False
    return export(name, items, img, S, d, q)
MATS = {"glass": {"pbrMetallicRoughness": {"baseColorFactor": [.55, .58, .52, .16], "metallicFactor": 0, "roughnessFactor": .06}, "alphaMode": "BLEND"}}
def export(name, items, img, S, dens, q=8):
    M = {k: bpy.data.materials.get(k) or bpy.data.materials.new(k) for k in ("atlas",)}; sel = []; info = {"id": name, "atlas": S, "px_mm": round(dens / 1000, 2), "items": {}}
    for it in items:
        for o in [it.lo] + [o for _, o, _ in it.sub]: move(o, (0, 0, 0))      # сдвиг внутрь сетки: узел стоит ровно в точке хвата
        if it.flip:
            for o in [it.lo] + [o for _, o, _ in it.sub]: move(o, (0, 0, 0)); o.data.transform(Matrix.Rotation(math.pi, 4, "Z"))
            tn = lambda v: [round(-float(v[0]), 4) + 0., v[1], round(-float(v[2]), 4) + 0.]
            for k in ("grip2", "light", "beam", "join", "muzzle"): it.extra.update({k: tn(it.extra[k])} if k in it.extra else {})
            it.extra["pivot"] = {k: tn(v) for k, v in it.extra.get("pivot", {}).items()}
        root = it.lo; q_ = bpy.data.objects.get(it.id)
        if q_ and q_ is not root: q_.name = "_" + it.id      # иначе Blender допишет .001
        root.name = it.id; root.data.name = it.id; root.data.materials.clear(); root.data.materials.append(M["atlas"]); sel.append(root); tr = {it.id: len(root.data.polygons)}
        for n, o, k in it.sub:
            if k != "atlas": _prep(o, 60)
            mk = "atlas" if k == "atlas" else "glass" if k == "glass" else n; M.setdefault(mk, bpy.data.materials.get(mk) or bpy.data.materials.new(mk)); o.data.materials.clear(); o.data.materials.append(M[mk]); o.name = n; o.data.name = n; piv = it.extra.get("pivot", {}).get(n)
            if piv is not None: bl.origin(o, piv)
            o.parent = root; sel.append(o); tr[n] = len(o.data.polygons)
        for n, q in it.extra.pop("under", {}).items():      # деталь ездит вместе с подвижной: свет в дырочках крышки
            a, b = bpy.data.objects[n], bpy.data.objects[q]; bl.origin(a, [b.location.x, b.location.z, -b.location.y]); a.parent = b; a.location = (0, 0, 0)
        for n, at in it.extra.pop("sockets", {}).items(): e = bpy.data.objects.new(n, None); bpy.context.scene.collection.objects.link(e); e.location = G(at); e.parent = root; sel.append(e)      # пустой узел: точка пара, искр, руки
        p = pts(root); info["items"][it.id] = {"tris": sum(tr.values()), "nodes": tr, "min": [round(float(x), 3) for x in p.min(0)], "max": [round(float(x), 3) for x in p.max(0)], **{k: v for k, v in it.extra.items() if k != "pivot"}}
    bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in sel]; t = f"{tempfile.mkdtemp()}/a.glb"; bpy.ops.export_scene.gltf(filepath=t, use_selection=True, export_format="GLB", export_yup=True, export_apply=False, export_animations=False, export_materials="EXPORT", export_lights=False, export_vertex_color="NONE")
    b = open(t, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); B = bytearray(b[28 + n:]); g["images"] = []; g["textures"] = []; g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    for k in ("color", "normal", "orm"):
        f = io.BytesIO(); img[k].save(f, "PNG"); img[k].save(f"{OUT}/{name}-{k}.png")
        while len(B) % 4: B.append(0)
        g["bufferViews"].append({"buffer": 0, "byteOffset": len(B), "byteLength": len(f.getvalue())}); B += f.getvalue(); g["images"].append({"bufferView": len(g["bufferViews"]) - 1, "mimeType": "image/png", "name": k}); g["textures"].append({"source": len(g["images"]) - 1, "sampler": 0})
    for i, m in enumerate(g["materials"]):
        k = m["name"]; m.clear(); m["name"] = k
        if k == "atlas": m |= {"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}}, "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}
        elif k == "glass": m |= json.loads(json.dumps(MATS["glass"]))
        else: c = next((it.extra["glow"][k] for it in items if k in it.extra.get("glow", {})), (1, .62, .28)); m |= {"pbrMetallicRoughness": {"baseColorFactor": [*[x * .25 for x in c], 1], "metallicFactor": 0, "roughnessFactor": .25}, "emissiveFactor": list(c)}
    while len(B) % 4: B.append(0)
    g["buffers"][0]["byteLength"] = len(B); j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); raw = struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B); os.makedirs("out/raw", exist_ok=True); src = f"out/raw/{name}.glb"; open(src, "wb").write(raw); json.dump(info, open(f"{OUT}/{name}.json", "w"), ensure_ascii=False, indent=1)
    import repack; r = repack.final(name, src, OUT); log("ГОТОВО", name, {k: v["tris"] for k, v in info["items"].items()}, f"{r['bytes'] // 1024} КБ, видеопамять {r['gpu_kb']} КБ"); return r
def run(file, sets, g):
    """Общий запуск: python файл.py [набор …] — каждый набор своим процессом на четырёх ядрах."""
    from concurrent.futures import ThreadPoolExecutor, as_completed; ids = sys.argv[1:] or sets
    if len(ids) == 1: bl.reset(); bpy.context.scene.render.threads_mode = "FIXED"; bpy.context.scene.render.threads = 4; f = g[ids[0]]; it = f(); return build(it.id, [it], getattr(it, "S", 512), nrm=getattr(it, "N", 512), orm=256, pad=getattr(it, "P", 4)) if isinstance(it, Item) else it
    def one(n): N = os.cpu_count(); c = (N // 2 + n * 4) % (N - 3); r = subprocess.run(["taskset", "-c", f"{c}-{c + 3}", sys.executable, file, ids[n]], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); return ids[n], r.returncode, r.stdout
    with ThreadPoolExecutor(6) as ex:
        for f in as_completed([ex.submit(one, n) for n in range(len(ids))]): i, c, o = f.result(); print(f"== {i} код {c}\n" + ("\n".join(l for l in o.splitlines() if l.startswith("[") and "OptiX" not in l) if not c else o[-1500:]), flush=True)
# ---------- старение ----------
def worn(m, k=1., color=(.36, .34, .32), rough=.42, lo=.10, hi=.34, seed=3):
    """Краска стёрта на рёбрах до голого металла."""
    t = step(m.edge + noise(m.p, 90, seed, 3) * .35 + noise(m.p, 18, seed + 1, 2) * .2, lo, hi) * k; m.color = mix(m.color, np.array(color, F), t); m.rough = mix(m.rough, rough, t); m.metal = mix(m.metal, 1., t); return t
def rusty(m, k=.6, f=22, lo=-.05, hi=.35, seed=9, only=None):
    """Рыжие пятна, гуще в углублениях."""
    t = step(noise(m.p, f, seed, 4) + (1 - m.ao) * .5 - .1, lo, hi) * k * (1 if only is None else only); c = mix(np.array((.16, .075, .035), F)[None], np.array((.34, .16, .07), F)[None], step(noise(m.p, f * 6, seed + 2, 3), -.4, .4)); m.color = mix(m.color, c, t); m.rough = mix(m.rough, .88, t); m.metal = m.metal * (1 - t * .9); return t
def grime(m, k=.6, color=(.055, .045, .035), f=30, seed=5, rough=.8):
    """Чёрная грязь в щелях и пятнами."""
    t = np.clip(step(1 - m.ao, .12, .75) + step(noise(m.p, f, seed, 4), .05, .5) * .35, 0, 1) * k; m.color = mix(m.color, np.array(color, F), t); m.rough = mix(m.rough, rough, t); m.metal = m.metal * (1 - t * .7); return t
def hand(m, c, r, k=.5, color=(.17, .10, .06), rough=.42):
    """Засаленное место, где держат рукой: темнее и глаже вокруг точки c радиусом r."""
    d = np.linalg.norm(m.p - np.array(c, F), axis=1); t = (1 - step(d, r * .5, r)) * k * (.75 + noise(m.p, 40, 7, 3) * .5); m.color = mix(m.color, m.color * .55 + np.array(color, F) * .25, t); m.rough = mix(m.rough, rough, t); return t
