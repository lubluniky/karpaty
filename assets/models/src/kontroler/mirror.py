"""Картины в стекле главы 3 (атлас 3×2): python mirror.py shot <1-6> [лучи] | build — рама со стеклом out/mirror.glb. Сцена: настоящий вагон, одна лампа, двое — безликие тени в куртках, третий — Контролер."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips, poses; from kontroler.hi import *
FL, Z0, N = 1.05, -1.4, 512
def shadow(name, x, z, pose, r, v, f, W, col):
    """Одна тень: тело в позе, без лица (рельеф головы сглажен заранее)."""
    from people.check import pose_mesh
    o = mesh(name, pose_mesh(v, W, r, pose) + [x, FL, z], f); o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); o.data.materials.append(col); return o
def cast():
    from people import rig; from people.check import body
    v, f = body("male", 2); t = np.array([(p[0], p[i], p[i + 1]) for p in f for i in range(1, len(p) - 1)]); r = rig.human(); W = rig.smooth(rig.skin(v, r), f); n = normals(v.astype(F), t); k = rig.step; g = lambda *b: sum(W[x] for x in b); arm = g(*(f"{x}_{s}" for x in ("upperarm", "forearm", "clavicle") for s in "lr")); hand = g(*(f"{x}_{s}" for x in ("hand", "fingers", "thumb") for s in "lr")); y = v[:, 1]
    coat = np.maximum(k(y, .80, .84) * (1 - k(y, 1.50, 1.53)) * (1 - hand), (arm > .5) * 1. * (1 - hand)); leg = (1 - coat) * (y < .95) * (1 - hand); hd = 1. * (y > 1.49) * (1 - coat)
    from scipy.sparse import coo_matrix; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2).tocsr(); A.data[:] = 1; A = A.multiply(1 / np.maximum(np.asarray(A.sum(1)), 1)).tocsr()
    face = hd * (v[:, 2] > np.median(v[hd > 0, 2])) ; sm = np.clip(np.maximum(coat * .9, np.maximum(leg * .5, face)), 0, 1)[:, None]
    for _ in range(420): v = v * (1 - sm) + (A @ v) * sm
    n = normals(v.astype(F), t); q = v.astype(np.float32); fold = noise(q, (7, 26, 7), 3, 3) * .016 + noise(q, (30, 12, 30), 5, 2) * .006; v = v + n * (coat * (.058 + fold) + leg * (.024 + fold * .6) + hd * .010)[:, None]
    out = []
    for j in range(2):              # один в шапке, второй в капюшоне и пониже ростом
        w = v.copy(); n = normals(w.astype(F), t); cap_ = hd * ((y > 1.655) | ((y > 1.585) & (v[:, 2] < -.0))); hood = hd * ((y > 1.665) | (v[:, 2] < .035)); m = (cap_, hood)[j]; w += n * (m * (.014, .034)[j])[:, None]; c = np.where(coat[:, None] > .5, ((.060, .044, .030), (.034, .042, .052))[j], np.where(m[:, None] > .5, ((.05, .05, .052), (.034, .042, .052))[j], np.where((leg[:, None] > .5), (.022, .024, .030), (.050, .044, .040)))); out.append((w, c))
    return r, out, t, W
def shot(i, spp):
    from partner import sit; from people import moves; from wagon import car, look
    bl.reset(); M = car.build(); M.build(look.mat, look.tint); look.outside(); r, VC, f, W = cast(); cloth_ = mat("sh", None, tint=(1, 1, 1), rough=.9, noise=(240, .0009), attrs=("tint",))
    use("")
    for o in list(bpy.data.objects):
        if o.name.startswith("glow.lamps"): o.hide_render = True
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:      # скамьи между стеклом и двоими убраны: в стекле видно только их
        q = verts(o); b = bmesh.new(); b.from_mesh(o.data); b.faces.ensure_lookup_table(); g = [f_ for f_ in b.faces if (c_ := q[[w.index for w in f_.verts]].mean(0))[1] > FL + .02 and c_[1] < FL + 1.26 and .27 < c_[0] < 1.115 and -.55 < c_[2] < 2.4]; g and bmesh.ops.delete(b, geom=g, context="FACES"); b.to_mesh(o.data); b.free()
    down = lambda q, a, x=0.: (moves.look(r, q, (x, a, 1), neck=.45, up=(.06, 1, 0)), q)[1]
    def seat(lift=0., a=-.95, x=0., lean=.1):
        q = sit.seated(r, .7, lean, 0.); q.move["hips"] = q.move["hips"] + np.array([0, lift, lift * .9]); lift and q.add("hips", 26).add("spine", 8); sit.feet(r, q); sit.lap(r, q); return down(q, a, x)
    P_ = {1: (seat(0., -.35, .10), seat(.24, -.55, -.1)), 2: (seat(), seat(0., -1.05, 0., -.1)), 3: (seat(), seat(0., -1.05, 0., -.1)), 4: (seat(), seat(0., .30, -.85, -.1)), 5: (seat(), seat(0., -.80, -.25, -.1)), 6: (seat(), seat(0., -1.0, 0., -.1))}[i]
    for j, (x, q) in enumerate(zip((.98, .56), P_)): attr(shadow(f"shadow{j}", x, Z0 + .30, q, r, VC[j][0], f, W, cloth_), "tint", VC[j][1])
    if i >= 2:                      # половинки билетов на коленях
        pap = mat("half", None, tint=(.62, .55, .42), rough=.9)
        for j, x in enumerate((.98, .56)):
            c = np.array([x + .02, FL + .672, Z0 + .30 + .40]); a = np.radians(14 - 30 * j); X_ = np.array([np.cos(a), 0, np.sin(a)]) * .050; Y_ = np.array([-np.sin(a), .25, np.cos(a)]) * .034; T_ = np.linspace(-1, 1, 9); zig = np.random.default_rng(j).uniform(-.12, .12, 9); s = 1 if j else -1; pts = [c - X_ * s - Y_, *[c + X_ * s * (1 + zig[m]) + Y_ * T_[m] for m in range(9)], c - X_ * s + Y_]; o = mesh(f"half{j}", np.array(pts), [list(range(len(pts)))]); o.data.materials.append(pap)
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
    G, FR, D_, CY = .55, .085, .035, 1.50         # половина стекла, ширина рамы, толщина, высота середины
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
    V = np.array(V, np.float32) + np.float32([0, CY, 0]); Nn = np.array(Nn, np.float32); U0 = np.array(U0, np.float32); Fc = np.array(Fc, np.uint16); assert U0[:fr, 1].max() < .87, U0[:fr, 1].max(); B = bytearray(); views, acc = [], []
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
else: build()
