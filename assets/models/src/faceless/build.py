"""Безбилетник: тяжёлые части (heavy.py) -> лёгкая сетка -> запекание Cycles -> веса, клипы, glb.
    python build.py [man] [--size 2048]     -> out/faceless.glb, out/tex-*.png"""
import sys, os, numpy as np, bpy
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt, gaussian_filter
from kit import bl; from kit.model import Model, Part, reduce, normals, _raster, DRAFT; from people import rig, moves
from faceless.heavy import TMP, noise, step, vnormals, mix; from people.check import body
KIND = next((a for a in sys.argv[1:] if not a.startswith("-") and not a.isdigit()), "man"); NAME = {"man": "faceless"}.get(KIND, "faceless-" + KIND); S = int(sys.argv[sys.argv.index("--size") + 1]) if "--size" in sys.argv else 2048
# часть: (треугольников, густота текстуры, вылет клетки запекания)
PARTS = {"coat": (3300, 1., .014), "pants": (620, .8, .012), "head": (1500, 2.7, .008), "hands": (1300, 1.7, .006), "shoes": (560, 1.1, .008)}
R = rig.human(extra=rig.COAT); m = Model(NAME, R)
def bpymesh(name, v, f, n=None, uv=None, attrs=None):
    me = bpy.data.meshes.new(name); w = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).astype(np.float32); me.vertices.add(len(v)); me.vertices.foreach_set("co", w.ravel()); me.loops.add(len(f) * 3); me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel()); me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(len(f), dtype=np.int32) * 3); me.polygons.foreach_set("use_smooth", np.ones(len(f), bool)); me.update()
    if uv is not None: l = me.uv_layers.new(name="UV"); q = uv[f.ravel()].copy(); q[:, 1] = 1 - q[:, 1]; l.data.foreach_set("uv", q.astype(np.float32).ravel())
    if n is not None: me.normals_split_custom_set_from_vertices(np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1).tolist())
    for k, a in (attrs or {}).items(): c = me.color_attributes.new(k, "FLOAT_COLOR", "POINT"); c.data.foreach_set("color", np.c_[a, np.ones(len(a))].astype(np.float32).ravel())
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def rim(v, f, sel, inward, up, rows=2):
    """Подогнуть открытый край внутрь: полоса изнанки. sel — маска вершин края."""
    e = np.sort(np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]], 1); q, k = np.unique(e, axis=0, return_counts=True); D = {tuple(x) for x in q[k == 1] if sel[x].all()}; dirs = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]; E = [tuple(x) for x in dirs.tolist() if tuple(sorted(x)) in D]; ids = sorted({a for x in E for a in x}); ix = {a: i for i, a in enumerate(ids)}; P = v[ids]; n = len(ids); L = [P] + [P + inward(P) * (1 + r * .5) + np.outer(np.full(n, (r + 1) / rows), up) for r in range(rows)]; F = []
    for r in range(rows):
        for a, b in E: i, j = ix[a] + r * n, ix[b] + r * n; F += [(j, i, i + n), (j, i + n, j + n)]
    return np.concatenate(L), np.array(F)
bl.reset(); H = {n: dict(np.load(f"{TMP}/{KIND}-{n}.npz")) for n in PARTS}; dark = []
for n, (tr, dens, cage) in PARTS.items():
    z = H[n]; v, f = z["v"].astype(np.float32), z["f"]
    if n == "hands": out = [reduce(v[u], r[f[k]], tr // 2, 4) for s in (1, -1) for k in [(v[f][:, :, 0] * s > 0).all(1)] for u in [np.unique(f[k])] for r in [np.cumsum(np.isin(np.arange(len(v)), u)) - 1]]; v, f = np.r_[out[0][0], out[1][0]], np.r_[out[0][1], out[1][1] + len(out[0][0])]
    else: v, f = reduce(v, f, tr, 5)
    p = Part(n, None, v.min(0), v.max(0), tris=len(f), density=dens); p.v, p.fa, p.cage = v.astype(np.float32), f, cage; m.add(p); m.log(n, len(z["f"]), "->", len(f))
    if n == "coat":
        for sel, inw, up in ((v[:, 1] < .53, lambda P: -.016 * P * [1, 0, 1] / np.maximum(np.hypot(P[:, 0], P[:, 2]), .01)[:, None], (0, .16, 0)),): a, b = rim(v, f, sel, inw, up); dark.append((a, b))
        for s, sx in (("l", 1), ("r", -1)): c = R.pos[f"hand_{s}"]; q = R.pos[f"forearm_{s}"] - c; q = q / np.linalg.norm(q); a, b = rim(v, f, (v[:, 0] * sx > .30) & (np.abs((v - c) @ q) < .05), lambda P: ((c + np.outer((P - c) @ q, q)) - P) * .22, q * .035, 1); dark.append((a, b))
v = np.concatenate([a for a, _ in dark]); o = np.cumsum([0] + [len(a) for a, _ in dark]); f = np.concatenate([b + k for (_, b), k in zip(dark, o)]); p = Part("lining", None, v.min(0), v.max(0), tris=len(f), density=.35); p.v, p.fa, p.cage = v.astype(np.float32), f, 0; m.add(p); m.total = sum(len(p.fa) for p in m.parts); m.log("всего", m.total); m.atlas(S); S = m.S
# ---- запекание: положение на выкройке, нормаль, затенение, цвет ----
sc = bpy.context.scene; sc.render.bake.use_selected_to_active = True; sc.render.bake.margin = 0; sc.render.bake.normal_space = "OBJECT"; sc.cycles.use_denoising = False
def material(o, attr=None):
    k = bpy.data.materials.new(o.name); k.use_nodes = True; N = k.node_tree.nodes; o.data.materials.clear(); o.data.materials.append(k)
    if attr: e = N.new("ShaderNodeEmission"); a = N.new("ShaderNodeAttribute"); a.attribute_name = attr; k.node_tree.links.new(a.outputs["Color"], e.inputs[0]); k.node_tree.links.new(e.outputs[0], N["Material Output"].inputs[0])
    return k
hi = {n: bpymesh("hi." + n, z["v"], z["f"], attrs={"p0": z["p0"] + 1., **({"c": z["c"]} if "c" in z else {}), "x": np.stack([z["r"] if "r" in z else np.zeros(len(z["v"])), z["lap"] if "lap" in z else np.zeros(len(z["v"])), np.ones(len(z["v"]))], 1)}) for n, z in H.items()}; out = {}
def bake(kind, attr=None, samples=1):
    img = bpy.data.images.new(kind + str(attr), S, S, float_buffer=True, alpha=True); img.colorspace_settings.name = "Non-Color"; img.generated_color = (0, 0, 0, 0); sc.cycles.samples = samples
    for p in m.parts:
        if p.name == "lining": continue
        material(hi[p.name], attr); a, b = p.vr; F = m.FA[m.PID == m.parts.index(p)] - a; lo = bpymesh("lo", m.V[a:b], F, m.N[a:b], m.UV[a:b]); k = material(lo); t = k.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img; k.node_tree.nodes.active = t; bpy.ops.object.select_all(action="DESELECT"); hi[p.name].select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo; sc.render.bake.cage_extrusion = p.cage; sc.render.bake.max_ray_distance = p.cage * 3; bpy.ops.object.bake(type=kind, use_clear=False); bpy.data.objects.remove(lo)
    a = np.empty(S * S * 4, np.float32); img.pixels.foreach_get(a); m.log("запечено", kind, attr); return a.reshape(S, S, 4)[::-1]
P0 = bake("EMIT", "p0")[..., :3]; NO = bake("NORMAL")[..., :3] * 2 - 1; NO = np.stack([NO[..., 0], NO[..., 2], -NO[..., 1]], -1); CC = bake("EMIT", "c")[..., :3]; XX = bake("EMIT", "x")[..., :3]; AO = bake("AO", None, 64)[..., 0]
# ---- карты ----
tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(m.UV.astype(float), m.FA, S, 0., tri, bar); M = tri >= 0; T = tri[M]; B = bar[M].astype(np.float32); f3 = m.FA[T]; pid = m.PID[T]; names = [p.name for p in m.parts]; N0 = (m.N[f3] * B[..., None]).sum(1); N0 /= np.linalg.norm(N0, axis=1)[:, None]; Pw = (m.V[f3] * B[..., None]).sum(1); hit = XX[M][:, 2] > .5; p0 = np.where(hit[:, None], P0[M] - 1, Pw); n = np.where(hit[:, None], NO[M], N0); n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; ao = np.where(hit, AO[M], .35); c0, x0 = CC[M], XX[M]; col = np.zeros_like(p0); rg = np.full(len(p0), .8, np.float32); m.log("промахов луча", f"{(~hit & (pid != names.index('lining'))).mean() * 100:.2f}%")
def bump(k, h, e=.0008): g = np.stack([h(p0[k] + d) - h(p0[k] - d) for d in np.eye(3) * e], 1) / (2 * e); g -= (g * n[k]).sum(1)[:, None] * n[k]; L = np.linalg.norm(g, axis=1)[:, None]; g *= np.minimum(1, 1.1 / np.maximum(L, 1e-9)); q = n[k] - g; n[k] = q / np.linalg.norm(q, axis=1)[:, None]
for i, nm in enumerate(names):
    k = np.where(pid == i)[0]; q = p0[k]; y = q[:, 1]
    if nm in ("coat", "pants"):
        base = np.array([.100, .100, .104]) if nm == "coat" else np.array([.062, .061, .064]); wool = noise(q, 420, 21, 2); big = noise(q, 7, 22, 3); salt = step(noise(q, 700, 23, 1), .45, .8); drip = noise(q, (34, 2.6, 34), 24, 3); wet = np.clip(step(n[k][:, 1], .05, .6) * .9 + step(-y, -.78, -.50) * .8 + step(drip, .15, .75) * .7 + .25 * big, 0, 1) if nm == "coat" else np.clip(step(-y, -.45, -.10) + .3 * big, 0, 1); worn = np.clip(1 - ao[k], 0, 1)
        c = base * (1 + .26 * wool + .16 * big)[:, None] + salt[:, None] * .045; c = c * (1 - .50 * wet)[:, None] * (1 - .25 * worn)[:, None]; mud = step(-y + .03 * big, -.20, -.06) * .7 if nm == "pants" else step(-y + .04 * big, -.56, -.46) * .35; c = mix(c, [.082, .070, .055], mud); col[k] = c; rg[k] = np.clip(.88 - .42 * wet + .05 * wool, .3, .95); bump(k, lambda x: .00032 * noise(x, 420, 21, 2) + .0005 * noise(x, 130, 25, 2))
    elif nm == "lining": col[k] = [.030, .029, .030]; rg[k] = .8
    else: col[k] = np.where(hit[k][:, None], c0[k], .1); rg[k] = np.where(hit[k], x0[k][:, 0], .6); amp = {"head": .00010, "hands": .00018, "shoes": .00014}[nm]; bump(k, lambda x: amp * noise(x, 320, 26, 2))
z = H["coat"]["btn"]; kc = np.where(pid == 0)[0]
for at, nn in z:      # пуговицы рисуем прямо в карты: диск с бортиком и четырьмя дырками
    d = Pw[kc] - at; h = d @ nn; e1 = np.cross(nn, [0, 1, 0]); e1 /= np.linalg.norm(e1); e2 = np.cross(nn, e1); a, b = d @ e1, d @ e2; r = np.hypot(a, b); on = (r < .0135) & (np.abs(h) < .02); k = kc[on]; r, a, b = r[on], a[on], b[on]; hole = np.minimum.reduce([np.hypot(a - s * .003, b - t * .003) for s in (-1, 1) for t in (-1, 1)]); col[k] = np.array([.040, .034, .030]) * np.where(hole < .0013, .2, 1)[:, None]; rg[k] = .28; tl = np.where(r > .0112, .9, np.where(r > .0088, -.6, 0))[:, None]; q = nn + tl * (np.outer(a, e1) + np.outer(b, e2)) / np.maximum(r, 1e-6)[:, None]; n[k] = q / np.linalg.norm(q, axis=1)[:, None]; ring = kc[(np.hypot((Pw[kc] - at) @ e1, (Pw[kc] - at) @ e2) < .0165) & ~on & (np.abs(h) < .02)]; col[ring] *= .55
a, b, c = (m.V[f3[:, i]] for i in range(3)); ua, ub, uc = (m.UV[f3[:, i]] for i in range(3)); e1, e2, d1, d2 = b - a, c - a, ub - ua, uc - ua; qp, rp = np.cross(e2, N0), np.cross(N0, e1); tg = qp * d1[:, :1] + rp * d2[:, :1]; bt = -(qp * d1[:, 1:] + rp * d2[:, 1:]); sc_ = 1 / np.sqrt(np.maximum(np.maximum((tg ** 2).sum(1), (bt ** 2).sum(1)), 1e-20))[:, None]; Q = np.stack([tg * sc_, bt * sc_, N0], 2).astype(np.float64) + np.eye(3) * 1e-9; nt = np.linalg.solve(Q, n[..., None].astype(np.float64))[..., 0]; nt[:, 2] = np.maximum(nt[:, 2], .08); nt /= np.linalg.norm(nt, axis=1)[:, None]
# порядок рассыпания: клочьями, края и подол уходят первыми
dis = noise(Pw, 16, 31, 4) * .5 + .5 + .10 * noise(Pw, 120, 32, 1); o = np.argsort(np.argsort(dis)); dis = .02 + .96 * o / len(o); srgb = lambda x: np.where(x < .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-6) ** (1 / 2.4) - .055); idx = distance_transform_edt(~M, return_distances=False, return_indices=True)
def img(x): o = np.zeros((S, S, x.shape[1]), np.float32); o[M] = x; o = o[idx[0], idx[1]]; return Image.fromarray((np.clip(o, 0, 1) * 255 + .5).astype(np.uint8))
ao = np.clip(ao, .05, 1); m.tex = dict(color=img(np.c_[srgb(col * (.55 + .45 * ao)[:, None]), dis]), normal=img(nt * .5 + .5), orm=img(np.stack([ao, np.clip(rg, .05, 1), np.zeros(len(ao))], 1)))
os.makedirs("out", exist_ok=True); [t.convert("RGB").resize((1024, 1024)).save(f"out/tex-{k}.png") for k, t in m.tex.items()]
# ---- веса: с ближайших точек тела ----
bv, bf = body("male", 1); BW = rig.smooth(rig.skin(bv, R), bf); K = list(BW); BM = np.stack([BW[k] for k in K], 1); tree = cKDTree(bv)
def skin(name):
    def f(v, _):
        if name in ("head", "hands", "shoes"): W = rig.skin(v, R) if name != "head" else None
        if name == "head": he = step((v[:, 1] - 1.5375) * .952 + (v[:, 2] - .015) * .306, -.024, .008); ne = step(v[:, 1], 1.43, 1.49); return {"head": he, "neck": (1 - he) * ne, "chest": (1 - he) * (1 - ne)}
        if name in ("hands", "shoes"): return W
        d, i = tree.query(v, 16); w = 1 / (d + .004) ** 2; w /= w.sum(1)[:, None]; W = {k: (BM[i, j] * w).sum(1) for j, k in enumerate(K)}
        if name != "pants": W = rig.coat(v, R, W, top=.93)
        return W
    return f
for p in m.parts: p.skin = skin(p.name)
moves.faceless(m, only=os.environ.get("CLIPS", "").split(",") if os.environ.get("CLIPS") else None); m.extras |= {"look": KIND, "dissolve": "color.a: пиксель исчезает, когда a < uDissolve"}; m.save(f"out/{NAME}.glb", lods=(.34, .10))
