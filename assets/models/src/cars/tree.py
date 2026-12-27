"""Ель поперёк пути: python assets/models/src/cars/tree.py export|shot
Части whole и broken: пока пилят, видна целая, потом две половины за габаритом поезда и чурки у насыпи. Ствол лежит ровно там, где его ждёт выворотень tools/places/windfall.py: точка C, вдоль D, комель на −7,95 м.
Правила ставят предмет в точку tree, там же выворотень и ствол леса; клиент кладёт вещь на землю, на 0,45 ниже рельса, поэтому всё поднято на OFF. Лапы и кора — атлас леса forge (assets/textures/flora), тон хвои из client/src/world/flora/material.ts."""
import sys, os, subprocess, numpy as np, bpy
from PIL import Image
from kit import bl, scans
from wagon import look
from wagon.geo import Mesh, norm
from cars import track
C, D, S, U = np.array([.58, -.04, .16]), norm(np.array([.976, 0, .218])), norm(np.array([-.218, 0, .976])), np.array([0., 1, 0]); OFF = np.array([0, .45, 0.])
R = np.random.default_rng(1505); u = R.uniform; BUTT, TIP = -7.95, 8.; NAME = "fallen_tree"
rad = lambda l: np.interp(l, [BUTT, -7.2, -4, 2, TIP], [.37, .325, .29, .215, .125])
line = lambda l: C + D * l + S * .06 * np.sin(l * .55 + 1) + U * .03 * np.sin(l * .8)
GX = [-8.2, -5.3, -3.3, -2.35, -1.86, -1.37, -.9, .6, 1.56, 2.04, 2.53, 3.3, 4.5, 5.5, 6.4, 8.4]; GY = [-1.14, -1.0, -1.16, -.95, -.76, -.61, -.5, -.45, -.66, -.83, -1.02, -1.17, -.9, -.49, -.3, -.14]
ground = lambda x: np.interp(x, GX, GY)                                                              # снято с карты главы 1 вдоль ствола
CUT = (-2.55, 1.50)                                                                                   # где пропил: между ними |x| < 1,8
def lay(kind):
    """Куда уехала точка ствола на длине l: распиленные концы осели на откос, крону ещё и отвалило в сторону."""
    if kind == "butt": return lambda P, l: P - U * .44 * np.clip((l - BUTT) / (CUT[0] - BUTT), 0, 1)
    if kind == "crown": return lambda P, l: P + (S * .55 - U * .52) * np.clip((TIP - l) / (TIP - CUT[1]), 0, 1.1)
    return lambda P, l: P
def trunk(M, l0, l1, f, ends=(1, 1), n=14):
    m = max(3, int((l1 - l0) / .75)); L = np.linspace(l0, l1, m + 1); a = np.linspace(0, 2 * np.pi, n + 1); P, UV, K = [], [], []
    for q in a:
        row = []
        for l in L: r = rad(l) * (1 + .035 * np.sin(q * 3 + l * 1.3) + .03 * np.sin(q * 5 - l * 2.1)); row.append(f(line(l) + (S * np.cos(q) + U * np.sin(q)) * r, l)); UV.append((q * rad((l0 + l1) / 2), l)); K.append(.93 + .10 * np.sin(q) + .06 * np.sin(l * 3 + q))
        P.append(row)
    P = np.array(P); M.hue = (.80, .97, 1.); M.grid(P, np.array(UV).reshape(n + 1, m + 1, 2), "bark", C=np.array(K).reshape(n + 1, m + 1), flip=True)
    for e, i, s in ((ends[0], 0, -1), (ends[1], -1, 1)):
        if e: face(M, P[:-1, i], D * s, l0 if s < 0 else l1)
def face(M, ring, n, l):
    """Свежий спил: светлая середина, тёмная заболонь у коры."""
    c = ring.mean(0); k = len(ring); w = np.vstack([c[None], c + (ring - c) * .55, c + (ring - c) * .93, ring]) + n * .002; F = [(0, 1 + i, 1 + (i + 1) % k) for i in range(k)] + [q for b in (1, 1 + k) for i in range(k) for q in [(b + i, b + k + i, b + k + (i + 1) % k, b + (i + 1) % k)]]
    g = np.cross(w[F[0][1]] - w[0], w[F[0][2]] - w[0]) @ n; F = F if g > 0 else [q[::-1] for q in F]; M.hue = (1., .86, .62); M.add("log", w, np.repeat(n[None], len(w), 0), F, np.c_[(w - c) @ S, (w - c) @ U], np.r_[.80, np.full(k, 1.), np.full(k, .88), np.full(k, .28)])
def stubs(M, l0, l1, n, f, seed):
    """Сухие обломанные сучья; снизу их вдавило в землю."""
    q = np.random.default_rng(seed); M.hue = (.66, .76, .78)
    for i in range(n):
        l = l0 + (l1 - l0) * (i + q.random()) / n; a = q.uniform(-.5, np.pi + .5); d = S * np.cos(a) + U * np.sin(a); z = q.uniform(.12, .30) + .75 * q.random() ** 3; b = line(l) + d * rad(l) * .85; e = d + D * q.uniform(.0, .45); P = [f(b, l), f(b + e * z * .5 + U * .02, l), f(b + e * z - U * .06 * z + S * q.normal(0, .03), l)]
        tube(M, P, [.021, .015, .006], "bark", 4)
def tube(M, P, r, mat, n):
    P = np.array(P); t = norm(np.gradient(P, axis=0)); x = norm(np.cross(t, D + .01)); y = np.cross(t, x); a = np.linspace(0, 2 * np.pi, n + 1); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    G = np.array([[P[i] + (x[i] * np.cos(q) + y[i] * np.sin(q)) * r[i] for i in range(len(P))] for q in a]); M.grid(G, np.array([[(q * .02, l) for l in L] for q in a]), mat, C=np.array([[.6, .85, 1.]] * (n + 1)), flip=False)
class Fir:
    """Лапы: карта сверху с перегибом по стеблю и занавеска под ней, как в plants.ts bough()."""
    def __init__(s): s.P, s.N, s.F, s.UV = [], [], [], []
    def strip(s, A, B, ua, ub, V, n):
        k = len(s.P); m = len(A)
        for i in range(m): s.P += [A[i], B[i]]; s.N += [n(A[i]), n(B[i])]; s.UV += [(ua, 1 - V[i]), (ub, 1 - V[i])]
        for i in range(m - 1):
            q = [k + 2 * i, k + 2 * i + 1, k + 2 * i + 3, k + 2 * i + 2]; g = np.cross(s.P[q[1]] - s.P[q[0]], s.P[q[2]] - s.P[q[0]]) @ (s.N[q[0]] + s.N[q[2]]); s.F.append(q if g > 0 else q[::-1])
    def bough(s, b, d, L, w, clear=0., seg=3):
        """b — откуда, d — куда; концы ложатся на землю. clear — ближе к оси пути нельзя."""
        t = np.linspace(0, 1, seg + 1); X = np.array([b + d * L * q - U * L * .22 * q * q for q in t]); X[:, 1] = np.maximum(X[:, 1], ground(X[:, 0]) + .05 + .10 * (1 - t)); side = norm(np.cross(d, U) + 1e-6) * w / 2; dr = -U * w * .16
        A, B = X + side + dr, X - side + dr
        for Q in (A, B): Q[:, 1] = np.maximum(Q[:, 1], ground(Q[:, 0]) + .03)
        H = X - U * w * .42 + side * u(-.3, .3); H[:, 1] = np.maximum(H[:, 1], ground(H[:, 0]) - .06)
        if clear and min(abs(Q[:, 0]).min() for Q in (A, B, X, H)) < clear: return False
        V = .996 + (.006 - .996) * t; up = lambda p: norm((p - b) * .3 / L + d * .15 + U * .85); s.strip(X, A, .25, .004, V, up); s.strip(X, B, .25, .496, V, up); s.strip(X, H, .506, .998, V, lambda p: norm((p - b) / L + U * .4)); return True
    def build(s, name):
        P = np.array(s.P) + OFF; N = np.array(s.N); me = bpy.data.meshes.new(name); me.from_pydata(np.c_[P[:, 0], -P[:, 2], P[:, 1]].tolist(), [], s.F); li = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", li); me.uv_layers.new(name="UV0").data.foreach_set("uv", np.array(s.UV, np.float32)[li].ravel()); me.color_attributes.new("tint", "FLOAT_COLOR", "CORNER").data.foreach_set("color", np.ones(len(li) * 4, np.float32)); me.polygons.foreach_set("use_smooth", [True] * len(s.F)); me.normals_split_custom_set_from_vertices(np.c_[N[:, 0], -N[:, 2], N[:, 1]].tolist()); me.materials.append(firmat()); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def crown(F, l0, f, n, seed, clear=0.):
    q = np.random.default_rng(seed); k = 0
    for i in range(n):
        t = (i + q.random()) / n; l = l0 + (TIP - .15 - l0) * t; a = i * 2.4 + q.uniform(-.4, .4); a = a if np.sin(a) > -.45 else -a; rd = S * np.cos(a) + U * np.sin(a) * .8; d = norm(rd + D * q.uniform(.25, .75)); L = (2.15 - 1.25 * t) * q.uniform(.7, 1.15); k += F.bough(f(line(l) + rd * rad(l) * .7, l), d, L, L * .62, clear)
    return k
def firpng(p="out/props/fallen_tree-fir.png"):
    """Тон лап как в лесу: 72% цвета, оттенок uNeedle, у стебля темнее."""
    os.makedirs("out/props", exist_ok=True); a = np.asarray(Image.open("assets/textures/flora/bough_c.webp").convert("RGB")).astype(float) / 255; cut = np.asarray(Image.open("assets/textures/flora/bough_n.webp").convert("RGB"))[..., 2] / 255.; c = a ** 2.2; g = (c @ [.3, .55, .15])[..., None]; h = len(c); y = np.linspace(1, 0, h)[:, None, None]; c = (g + (c - g) * .72) * [.475, .5035, .532] * (.36 + .64 * y ** .7); c[:, h // 2:] *= .8
    Image.fromarray((np.clip(np.dstack([c ** (1 / 2.2), np.clip(cut * 1.15, 0, 1)]), 0, 1) * 255 + .5).astype(np.uint8)).save(p); return p
def firmat():
    m = bpy.data.materials.get("fir")
    if m: return m
    m = bpy.data.materials.new("fir"); m.use_nodes = True; m["layer"] = "net"; t = m.node_tree; b = t.nodes["Principled BSDF"]; i = t.nodes.new("ShaderNodeTexImage"); i.image = bpy.data.images.load(os.path.abspath(firpng())); w = t.nodes.new("ShaderNodeUVMap"); w.uv_map = "UV0"; t.links.new(w.outputs[0], i.inputs[0]); t.links.new(i.outputs[0], b.inputs["Base Color"]); g = t.nodes.new("ShaderNodeMath"); g.operation = "GREATER_THAN"; g.inputs[1].default_value = .45; t.links.new(i.outputs[1], g.inputs[0]); t.links.new(g.outputs[0], b.inputs["Alpha"]); b.inputs["Roughness"].default_value = .9; return m
def moss(P, N, C):
    C = C.copy(); k = np.clip((N[:, 1] - .35) * 1.4, 0, 1) * np.clip(.5 + .5 * np.sin(P[:, 0] * 2.3 + 1) + .3 * np.sin(P[:, 0] * 7), 0, 1) * (C[:, 0] < C[:, 2]); return C * (1 - k[:, None] * np.array([.42, .22, .60]))      # мох сверху пятнами; спилы (рыжие) не трогаем
def build():
    bl.reset(); look.MADE.clear(); M = Mesh(); W, B = Fir(), Fir(); M.T = (np.eye(3), OFF)
    M.to("whole"); f = lay("whole"); trunk(M, BUTT, TIP, f); stubs(M, -7.2, 1.5, 26, f, 1); stubs(M, 1.5, 7.8, 8, f, 2); print("лап у целой", crown(W, .9, f, 74, 3))
    M.to("broken"); f = lay("butt"); trunk(M, BUTT, CUT[0], f); stubs(M, -7.2, CUT[0] - .2, 16, f, 1); f = lay("crown"); trunk(M, CUT[1], TIP, f); stubs(M, CUT[1] + .2, 7.8, 9, f, 2); print("лап у кроны", crown(B, CUT[1] + .3, f, 72, 3, 1.72))
    for (x, z), yaw, L, r in (((-2.75, -1.75), .5, .62, .255), ((-3.15, 2.0), 1.9, .48, .245), ((2.75, -1.35), 1.2, .55, .225)):        # чурки скатились по откосу
        lm = -1. if x < 0 else 1.; q = np.array([np.cos(yaw), 0, np.sin(yaw)]); s = np.array([-q[2], 0, q[0]]); c = np.array([x, ground(x) + r * .93, z]); a = np.linspace(0, 2 * np.pi, 13); G = np.array([[c + q * e * L / 2 + (s * np.cos(t) + U * np.sin(t)) * r * (1 + .03 * np.sin(3 * t)) for e in (-1, 1)] for t in a]); M.hue = (.80, .97, 1.); M.grid(G, np.array([[(t * r, e * L / 2) for e in (-1, 1)] for t in a]), "bark", C=np.array([[.9 + .1 * np.sin(t)] * 2 for t in a]), flip=True)
        for i, e in ((0, -1), (1, 1)): face(M, G[:-1, i], q * e, 0)
    print("вывернуто", M.wrong() if hasattr(M, "wrong") else "?"); obs = M.build(look.mat, moss); fw, fb = W.build("glass.fir_1"), B.build("glass.fir_2"); obs["fw"], obs["fb"] = fw, fb
    fw.parent, fb.parent = obs["whole"], obs["broken"]; v = np.array(B.P); near = abs(v[:, 0]).min(); print("ближе всего к оси: лапы", round(near, 2), "| треугольники", {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in obs.items()}); P = np.array([o[:] for o in (obs["broken"].matrix_world @ q.co for q in obs["broken"].data.vertices)]); print("ближе всего к оси: стволы", round(abs(P[:, 0]).min(), 2)); return obs
def scene():
    me = bpy.data.meshes.new("tmp.ground"); X = [-20] + GX + [20]; Y = [GY[0]] + GY + [GY[-1]]; n = len(X); me.from_pydata([(x, y, h + OFF[1]) for y in (-14, 18) for x, h in zip(X, Y)], [], [(k, k + 1, n + k + 1, n + k) for k in range(n - 1)]); o = bpy.data.objects.new("tmp.ground", me); bpy.context.scene.collection.objects.link(o); m = bpy.data.materials.new("tmp"); m.diffuse_color = (.05, .05, .04, 1); m.use_nodes = True; m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.06, .06, .045, 1); me.materials.append(m)
    for x in (-.38, .38): bl.box(f"tmp.rail{x}", (.05, .11, 30), (x, OFF[1] - .055, 0), "steel", 0)
def main(do):
    obs = build(); scene()
    if do == "shot":
        w = bpy.context.scene.world.node_tree.nodes["Background"]; w.inputs[0].default_value = (.55, .62, .72, 1); w.inputs[1].default_value = .8; bl.area("sky.key", (5, 9, -11), (0, 0, -2), (4, 4), 3200, (1, .95, .88))
        for part in ("whole", "broken"):
            for k, o in obs.items(): o.hide_render = k not in (part, "f" + part[0])
            for i, (e, l, f) in enumerate((((-1.2, 2., -9.5), (.8, .2, -2), 62), ((4.6, 2., -6.2), (3.6, .2, -1.4), 60), ((-3.4, 1.9, -5.2), (-1.7, .1, -2), 55))): bl.shot(f"out/tree-{part}-{i}.png", e, l, f, (900, 620), 40)
        return
    os.makedirs("out/props", exist_ok=True)
    for part in ("whole", "broken"):
        for k, o in obs.items(): o.hide_render = k != part
        track.occlude([obs[part]])
    for o in obs.values(): o.hide_render = False
    bl.uv1 = lambda *a, **k: None; obs["fw"].parent, obs["fb"].parent = obs["whole"], obs["broken"]
    for k in ("whole", "broken"): obs[k].data.uv_layers.remove(obs[k].data.uv_layers["UV1"])
    bl.export("out/props/" + NAME, bake_light=False, keep=("whole", "broken"), extras={"mv": {}, "lights": [], "cut": {"glass.fir": {"map": "props/fallen_tree-fir", "rough": .95, "leaf": True}}}, layers="train"); K, env = scans.ktx(); subprocess.run([K, "create", "--format", "R8G8B8A8_SRGB", "--generate-mipmap", "--encode", "basis-lz", "--clevel", "3", "--qlevel", "220", firpng(), "out/props/fallen_tree-fir.ktx2"], env=env, check=True); print("ktx2", os.path.getsize("out/props/fallen_tree-fir.ktx2"))
if __name__ == "__main__": main(sys.argv[1])
