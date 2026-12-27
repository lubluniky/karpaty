"""Картины в стекле главы 3 (атлас 3×2): python mirror.py shot <1-6> [лучи] | freeze — взять напарников | build — рама со стеклом out/mirror.glb. Сцена: настоящий вагон, одна лампа, двое — напарники без цвета, лица в тени, третий — Контролер."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips, poses; from kontroler.hi import *
FL, Z0, N = 1.05, -1.4, 512
TINT = {"m": (.046, .048, .054), "f": (.064, .057, .050)}      # куртки тёмные, без цвета: кто в какой, выбирают игроки
def freeze():
    """Снимок готовых напарников (partner/build.py, paint.py) в /tmp/stage-people/mir-*: сетка, кости, карты и какая вершина чья."""
    import pickle, shutil
    K = os.environ.get("KIT", "/root/kit") + "/partner"
    for w in "mf":
        q = pickle.load(open(f"{K}/{w}-ready.pkl", "rb")); b = np.load(f"{K}/{w}-bake.npz", allow_pickle=True); P, F_ = b["PID"], b["F"]; assert len(b["V"]) == len(q["V"]); q["part"] = np.empty(len(q["V"]), object)
        for i, n in enumerate(b["names"]): q["part"][np.unique(F_[P == i])] = str(n)
        pickle.dump(q, open(f"/tmp/stage-people/mir-{w}.pkl", "wb")); [shutil.copy(f"/root/w/partner/out/map-{w}-{k}.png", f"/tmp/stage-people/mir-{w}-{k}.png") for k in ("color", "hair")]
def pic(who, k, tint):
    m = bpy.data.materials.new(f"{who}.{k}"); m.use_nodes = True; N_, L = m.node_tree.nodes, m.node_tree.links.new; b = N_["Principled BSDF"]; t = N_.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"/tmp/stage-people/mir-{who}-{'hair' if k == 'hair' else 'color'}.png"); b.inputs["Roughness"].default_value = .85; c = t.outputs[0]
    at = N_.new("ShaderNodeAttribute"); at.attribute_name = "dim"
    for col in (None, tint):
        x = N_.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = 1; L(c, x.inputs[6]); c = x.outputs[2]
        if col is None: L(at.outputs[0], x.inputs[7])
        else: x.inputs[7].default_value = (*col, 1)
    L(c, b.inputs["Base Color"]); k == "hair" and L(t.outputs[1], b.inputs["Alpha"]); return m
def player(who, q, x, z, p):
    """Напарник в позе: своя шапка, волосы, куртка и плечи; лицо притушено, рюкзак снят."""
    r = q["rig"]; T = r.fk(p); V1 = np.c_[q["V"], np.ones(len(q["V"]))]; MM = np.zeros((len(r.names), 3, 4))
    for j, n in enumerate(r.names): a, o = T[n]; M = np.stack([qrot(a, e) for e in np.eye(3)], 1); MM[j, :, :3] = M; MM[j, :, 3] = o - M @ r.pos[n]
    v = np.einsum("nk,nkij,nj->ni", q["W"], MM[q["J"]], V1) + [x, FL, z]; part = q["part"].astype(str)
    for k, f in q["lods"][0]:
        f = np.asarray(f); f = f[~np.isin(part[f[:, 0]], ("pack",))]; o = mesh(f"{who}.{k}", v, f); o.data.polygons.foreach_set("use_smooth", [True] * len(f)); l = o.data.uv_layers.new(name="u"); u = q["U"][f.ravel()].copy(); u[:, 1] = 1 - u[:, 1]; l.data.foreach_set("uv", u.astype(np.float32).ravel()); d = np.where(np.isin(part, ("head", "eye_l", "eye_r", "lash")), .12, 1.); attr(o, "dim", np.repeat(d[:, None], 3, 1)); o.data.materials.append(pic(who, k, TINT[who] if k == "jacket" else (1, 1, 1)))
    a, b = T["hand_l"][1], T["hand_r"][1]; return (a + b) / 2 + [x, FL, z]
def shot(i, spp):
    from partner import sit; from people import moves; from wagon import car, look
    bl.reset(); M = car.build(); M.build(look.mat, look.tint); look.outside(); import pickle; Q = {w: pickle.load(open(f"/tmp/stage-people/mir-{w}.pkl", "rb")) for w in "mf"}; r = None
    use("")
    for o in list(bpy.data.objects):
        if o.name.startswith("glow.lamps"): o.hide_render = True
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:      # скамьи между стеклом и двоими убраны: в стекле видно только их
        q = verts(o); b = bmesh.new(); b.from_mesh(o.data); b.faces.ensure_lookup_table(); g = [f_ for f_ in b.faces if (c_ := q[[w.index for w in f_.verts]].mean(0))[1] > FL + .02 and c_[1] < FL + 1.26 and .27 < c_[0] < 1.115 and -.55 < c_[2] < 2.4]; g and bmesh.ops.delete(b, geom=g, context="FACES"); b.to_mesh(o.data); b.free()
    paper = bpy.data.materials.new("half"); paper.use_nodes = True; b = paper.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (.74, .62, .42, 1); b.inputs["Emission Color"].default_value = (.80, .64, .40, 1); b.inputs["Emission Strength"].default_value = .30
    down = lambda q, a, x=0.: (moves.look(r, q, (x, a, 1), neck=.45, up=(.06, 1, 0)), q)[1]
    def seat(lift=0., a=-.95, x=0., lean=.1):
        q = sit.seated(r, .7, lean, 0.); q.move["hips"] = q.move["hips"] + np.array([0, lift, lift * .9]); lift and q.add("hips", 26).add("spine", 8); sit.feet(r, q); sit.lap(r, q); return down(q, a, x)
    P_ = {1: ((0., -.35, .10), (.24, -.55, -.1)), 2: ((), (0., -1.05, 0., -.1)), 3: ((), (0., -1.05, 0., -.1)), 4: ((), (0., .30, -.85, -.1)), 5: ((), (0., -.80, -.25, -.1)), 6: ((), (0., -1.0, 0., -.1))}[i]
    for j, (w, x, a) in enumerate(zip("mf", (.98, .56), P_)):
        r = Q[w]["rig"]; h = player(w, Q[w], x, Z0 + .30, seat(*a))
        if i >= 2:                  # половинки билетов: два светлых пятна в руках, развёрнуты к стеклу, читаются с 8 м
            c = h + [0, .075, .075]; a = np.radians(12 - 24 * j); X_ = np.array([np.cos(a), np.sin(a), 0]) * .062; Y_ = np.array([-np.sin(a), np.cos(a), -.45]) * .046; T_ = np.linspace(-1, 1, 9); zig = np.random.default_rng(j).uniform(-.14, .14, 9); s = 1 if j else -1; pts = [c - X_ * s - Y_, *[c + X_ * s * (1 + zig[m]) + Y_ * T_[m] for m in range(9)], c - X_ * s + Y_]; o = mesh(f"half{j}", np.array(pts), [list(range(len(pts)))]); o.data.materials.append(paper)
    if i >= 3:
        R, D = hi.load(); C = {n: c[1](R) for n, c in clips.CLIPS.items()}; nm, t, at, yaw = {3: ("special", .70, (-.10, FL, Z0 - .30), 26), 4: ("stare", 0., (-.10, FL, Z0 - .30), 26), 5: ("stare", 0., (-.10, FL, Z0 - .30), 26), 6: ("pass", .55, (-.12, FL, Z0 + .30), 0)}[i]; p = C[nm](t)
        if i in (4, 5):             # фуражка повёрнута к поднявшей голову тени, рука с компостером занесена; на пятой опускается
            poses.face(R, p, ((.42, -.55, 1), (.12, -.40, 1))[i - 4], (4, 12)[i - 4]); poses.hand(R, p, "r", ((.10, 1.86, .62), (-.18, 1.42, .58))[i - 4], ((.35, .25, 1), (.2, -.1, 1))[i - 4], (1, -.2, 0), (-.7, -.8, -.2)); poses.hold_punch(R, p)
        o = D["head"][0]; o.data.materials.clear(); o.data.materials.append(mat("void", None, tint=(.010, .009, .009), rough=1.)); hi.pose(R, D, p, at, yaw)
    bl.lamp("lamp.one", (.42, FL + 1.98, Z0 - .55), 60, .05, (1, .58, .28)); bl.lamp("lamp.fill", (1.0, FL + 1.75, Z0 + 2.3), 34, .2, (.72, .80, 1.))
    bl.shot(f"out/mir-{i}.png", (.36, FL + 1.30, Z0 + 3.10), (.36, FL + 1.20, Z0), 49, (N, N), spp, 1.0)
def build():
    """out/mirror.glb: узлы st.0…st.6, в каждом рама и стекло, виден один — один вызов. Картина светится сама (emissive, вторая развёртка), рама и чернота стекла в цвете 256²."""
    import io, json, struct, subprocess
    G, FR, D_ = .55, .085, .035         # половина стекла, ширина рамы, толщина; ноль в центре рамы, как в data/chapters/ch3.json
    A = np.zeros((N * 2, N * 3, 3)); yy, xx = np.mgrid[:N, :N] / (N - 1) * 2 - 1; e = np.maximum(abs(xx), abs(yy)); P2 = np.stack([xx.ravel(), yy.ravel(), 0 * xx.ravel()], 1).astype(np.float32)
    old = np.clip(1 - np.clip((e + .16 * noise(P2, 3, 4, 5).reshape(N, N) - .80) / .20, 0, 1) * .85, 0, 1) * (1 - .55 * np.clip(noise(P2, 16, 4, 8).reshape(N, N) * 3 - 1.1, 0, 1) * np.clip(e * 1.6 - .5, 0, 1))     # края серебра потемнели
    for k in range(6):
        c = (np.asarray(Image.open(f"out/mir-{k + 1}.png").convert("RGB")) / 255.) ** 2.2 * old[..., None] * np.array([.86, .95, .92]); c[-6:, :6] = 0; c = 1 - np.exp(-1.9 * c ** .86); A[k // 3 * N:k // 3 * N + N, k % 3 * N:k % 3 * N + N] = c ** (1 / 2.2)
    T = 256; ty, tx = np.mgrid[:T, :T] / T; q = np.stack([tx.ravel() * 1.2, ty.ravel() * 9, 0 * tx.ravel()], 1).astype(np.float32); w = noise(q, 5, 5, 2).reshape(T, T); w2 = noise(q * [1, 4, 1], 7, 3, 9).reshape(T, T).astype(float); C = np.array([.040, .020, .011]) * np.clip(1 + 1.1 * w + .5 * w2, .25, 2.2)[..., None]; O = np.stack([np.ones((T, T)), np.clip(.55 + .3 * w2, .3, .9), np.zeros((T, T))], 2); b = slice(T - 32, T); C[b] = (.004, .006, .006); O[b] = (1, .03, 0)      # нижняя полоса — стекло
    V, Nn, U0, U1, Fc = [], [], [], [], []
    def quad(p, u0, u1):
        p = np.array(p, float); n = np.cross(p[1] - p[0], p[2] - p[0]); n /= np.linalg.norm(n); o = len(V); V.extend(p); Nn.extend([n] * 4); U0.extend(u0); U1.extend(u1); Fc.extend([(o, o + 1, o + 2), (o, o + 2, o + 3)])
    black = [(2.5 / (N * 3), (N - 2.5) / (N * 2))] * 4; H = G + FR; prof = [(H, -D_), (H, D_ * .45), (H - .012, D_ * .75), (H - .040, D_), (G + .014, D_ * .70), (G + .010, D_ * .20), (G - .006, .002)]; R4 = lambda a: np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    for k in range(4):
        M_ = R4(k * np.pi / 2); at = lambda x, y, z: (*(M_ @ (x, y)), z); t = 0.
        for (a, za), (c, zc) in zip(prof, prof[1:]): d = np.hypot(a - c, za - zc) * 3.2; quad([at(-a, a, za), at(-c, c, zc), at(c, c, zc), at(a, a, za)], [(.02 + k * .06, t), (.02 + k * .06, t + d), (.98 - k * .05, t + d), (.98 - k * .05, t)], black); t += d
    quad([(H, -H, -D_), (-H, -H, -D_), (-H, H, -D_), (H, H, -D_)], [(.1, .1), (.9, .1), (.9, .7), (.1, .7)], black); fr = len(V); gl = [(.1, .94), (.9, .94), (.9, .98), (.1, .98)]; quad([(-G, -G, 0), (G, -G, 0), (G, G, 0), (-G, G, 0)], gl, black)
    V = np.array(V, np.float32); Nn = np.array(Nn, np.float32); U0 = np.array(U0, np.float32); Fc = np.array(Fc, np.uint16); assert U0[:fr, 1].max() < .87, U0[:fr, 1].max(); B = bytearray(); views, acc = [], []
    def ac(a, typ, ct, tg, mm=False):
        while len(B) % 4: B.append(0)
        views.append({"buffer": 0, "byteOffset": len(B), "byteLength": a.nbytes, "target": tg}); B.extend(a.tobytes()); acc.append({"bufferView": len(views) - 1, "componentType": ct, "count": a.size if typ == "SCALAR" else len(a), "type": typ, **({"min": a.min(0).tolist(), "max": a.max(0).tolist()} if mm else {})}); return len(acc) - 1
    base = {"POSITION": ac(V, "VEC3", 5126, 34962, True), "NORMAL": ac(Nn, "VEC3", 5126, 34962), "TEXCOORD_0": ac(U0, "VEC2", 5126, 34962)}; ix = ac(Fc.ravel(), "SCALAR", 5123, 34963); nodes, meshes = [], []
    for k in range(7):
        u = np.array(U1, np.float32); m = 1.5 / N
        if k: x0, y0 = (k - 1) % 3, (k - 1) // 3; u[fr:] = [((x0 + a) / 3, (y0 + c) / 2) for a, c in ((m, 1 - m), (1 - m, 1 - m), (1 - m, m), (m, m))]
        meshes.append({"name": f"st.{k}", "primitives": [{"attributes": {**base, "TEXCOORD_1": ac(u, "VEC2", 5126, 34962)}, "indices": ix, "material": 0}]}); nodes.append({"name": f"st.{k}", "mesh": k})
    im = []
    for a in (np.clip(C, 0, 1) ** (1 / 2.2), O, A): h = io.BytesIO(); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(h, "PNG"); im.append(h.getvalue())
    imgs = []
    for h in im:
        while len(B) % 4: B.append(0)
        views.append({"buffer": 0, "byteOffset": len(B), "byteLength": len(h)}); B.extend(h); imgs.append({"bufferView": len(views) - 1, "mimeType": "image/png"})
    while len(B) % 4: B.append(0)
    g = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(7))}], "nodes": nodes, "meshes": meshes, "materials": [{"name": "mirror", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 1}, "metallicFactor": 1}, "emissiveTexture": {"index": 2, "texCoord": 1}, "emissiveFactor": [1, 1, 1]}], "textures": [{"source": i, "sampler": 0} for i in range(3)], "images": imgs, "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}], "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(B)}]}
    j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); raw = "/tmp/ks-mirror.glb"; open(raw, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B))
    r = subprocess.run([os.environ["KIT"] + "/gltfpack", "-i", raw, "-o", "out/mirror.glb", *"-kn -km -cc -vp 14 -vt 14 -tc -tj 6 -tq color 9 -tq emissive 10 -tq attrib 6".split()], capture_output=True, text=True); assert r.returncode == 0, r.stderr
    json.dump({"id": "mirror", "items": {"mirror": {"tris": len(Fc), "nodes": {f"st.{k}": len(Fc) for k in range(7)}, "min": V.min(0).round(3).tolist(), "max": V.max(0).round(3).tolist()}}, "bytes": os.path.getsize("out/mirror.glb"), "maps": [[256, 256, "etc1s"], [256, 256, "etc1s"], [N * 3, N * 2, "etc1s"]]}, open("out/mirror.json", "w"), indent=1); print("mirror", len(Fc), "тр.", os.path.getsize("out/mirror.glb"), "байт")
if sys.argv[1] == "shot": shot(int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 64)
elif sys.argv[1] == "freeze": freeze()
else: build()
