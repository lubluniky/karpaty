"""Один лист на несколько файлов: python assets/models/src/props/sheets.py [wood cases crates lamp_box saloon]; открытые чемоданы и ящики — strewn.py
Картинки лежат отдельно (sheet-<имя>-color/normal/orm.ktx2), в glb вещи только сетка с цветом в вершинах, в json — "sheet": "sheet-<имя>".
Дрова: кора и торцы лежат на листе крупно, брёвна берут их зеркальными повторами; затенение и мох в вершинах. Blender не нужен."""
import json, math, os, struct, sys, tempfile, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + "/.."); from PIL import Image
import repack; from kit import scans; from kit.sdf import noise, ridged
F = np.float32; OUT = "out/props"; S = 1024
def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t, F); t = t[..., None] if np.ndim(t) else t; return np.asarray(a, F) * (1 - t) + np.asarray(b, F) * t
def im(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
def glb(path, prims, name, maps=None, glow=(), nodes=()):
    """prims: [(P, N, UV, C или None, idx)] одним узлом name. nodes: [(имя, prim)] — куски того же листа отдельными узлами (lvl.*)."""
    B = bytearray(); g = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(name=name, mesh=0)], meshes=[dict(name=name, primitives=[])], materials=[dict(name="atlas", pbrMetallicRoughness={})], accessors=[], bufferViews=[], buffers=[])
    def put(a, kind, comp, **k):
        while len(B) % 4: B.append(0)
        b = a.tobytes(); g["bufferViews"].append(dict(buffer=0, byteOffset=len(B), byteLength=len(b))); B.extend(b); g["accessors"].append(dict(bufferView=len(g["bufferViews"]) - 1, componentType=comp, count=len(a) if a.ndim > 1 else a.size, type=kind, **k)); return len(g["accessors"]) - 1
    if nodes: g["nodes"][0] = dict(name=name); g["meshes"] = []; prims = [q for _, q in nodes]
    for e, (P, N, U, C, ix) in enumerate(prims):
        if nodes: g["meshes"].append(dict(name=nodes[e][0], primitives=[])); g["nodes"].append(dict(name=nodes[e][0], mesh=e)); g["nodes"][0].setdefault("children", []).append(e + 1)
        P = np.asarray(P, F); at = dict(POSITION=put(P, "VEC3", 5126, min=P.min(0).tolist(), max=P.max(0).tolist()), NORMAL=put(np.asarray(N, F), "VEC3", 5126), TEXCOORD_0=put(np.asarray(U, F), "VEC2", 5126))
        if C is not None: at["COLOR_0"] = put(np.asarray(C, F), f"VEC{np.shape(C)[1]}", 5126)
        g["meshes"][-1]["primitives"].append(dict(attributes=at, indices=put(np.asarray(ix, np.uint32).ravel(), "SCALAR", 5125), material=0))
    for nm, P, N, ix, c, k in glow:      # светящиеся куски отдельными узлами: (glow.имя, точки, нормали, треугольники, цвет, сила)
        P = np.asarray(P, F); g["materials"].append(dict(name=nm, pbrMetallicRoughness=dict(baseColorFactor=[*c, 1], metallicFactor=0, roughnessFactor=.6), emissiveFactor=list(c), extensions=dict(KHR_materials_emissive_strength=dict(emissiveStrength=k)))); g["extensionsUsed"] = ["KHR_materials_emissive_strength"]
        g["meshes"].append(dict(name=nm, primitives=[dict(attributes=dict(POSITION=put(P, "VEC3", 5126, min=P.min(0).tolist(), max=P.max(0).tolist()), NORMAL=put(np.asarray(N, F), "VEC3", 5126)), indices=put(np.asarray(ix, np.uint32).ravel(), "SCALAR", 5125), material=len(g["materials"]) - 1)])); g["nodes"].append(dict(name=nm, mesh=len(g["meshes"]) - 1)); g["nodes"][0].setdefault("children", []).append(len(g["nodes"]) - 1)
    if maps:
        g["images"] = []; g["textures"] = []; m = g["materials"][0]
        for k in ("color", "normal", "orm"):
            import io; f = io.BytesIO(); maps[k].save(f, "PNG"); b = f.getvalue()
            while len(B) % 4: B.append(0)
            g["bufferViews"].append(dict(buffer=0, byteOffset=len(B), byteLength=len(b))); B.extend(b); g["images"].append(dict(bufferView=len(g["bufferViews"]) - 1, mimeType="image/png", name=k)); g["textures"].append(dict(source=len(g["images"]) - 1))
        m.update(pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2)), normalTexture=dict(index=1), occlusionTexture=dict(index=2))
    while len(B) % 4: B.append(0)
    g["buffers"] = [dict(byteLength=len(B))]; j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B))
def read(path):
    """Сетка из несжатого glb: первый узел с картами."""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); D = b[28 + n:]
    def acc(i): a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; t = {5126: F, 5123: np.uint16, 5125: np.uint32}[a["componentType"]]; w = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[a["type"]]; o = v.get("byteOffset", 0) + a.get("byteOffset", 0); return np.frombuffer(D, t, a["count"] * w, o).reshape(-1, w)
    p = g["meshes"][g["nodes"][g["scenes"][0]["nodes"][0]]["mesh"]]["primitives"][0]; at = p["attributes"]; I = {}
    import io
    for q in g["images"]: v = g["bufferViews"][q["bufferView"]]; I[q["name"]] = np.asarray(Image.open(io.BytesIO(D[v["byteOffset"]:v["byteOffset"] + v["byteLength"]])).convert("RGB"), F) / 255
    return acc(at["POSITION"]).copy(), acc(at["NORMAL"]).copy(), acc(at["TEXCOORD_0"]).copy(), acc(p["indices"]).ravel().astype(int), I
def textures(name, maps, c, r, o, metal=False):
    """Сжать три карты и разложить по файлам."""
    t = tempfile.mkdtemp(); q = [(np.array([[0, 0, 0], [1, 0, 0], [0, 1, 0]]), np.array([[0, 0, 1]] * 3), np.array([[0, 0], [1, 0], [0, 1]]), None, [0, 1, 2])]; glb(t + "/a.glb", q, "q", maps)
    [m.save(f"out/raw/{name}-{k}.png") for k, m in maps.items()]
    repack.pack(t + "/a.glb", t + "/b.glb", [str(x) for x in ("-tq", "color", 10, "-tl", "color", c, "-tl", "normal", r, "-tl", "attrib", o, "-tu", "normal", "-tq", "normal", 8, *(("-tu", "attrib", "-tq", "attrib", 8) if metal else ("-tc", "attrib", "-tq", "attrib", 10)))])
    b = open(t + "/b.glb", "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); D = b[28 + n:]; tot = 0
    for i, k in zip(g["images"], ("color", "normal", "orm")): v = g["bufferViews"][i["bufferView"]]; a = v.get("byteOffset", 0); x = D[a:a + v["byteLength"]]; assert x[1:4] == b"KTX"; open(f"{OUT}/{name}-{k}.ktx2", "wb").write(x); tot += len(x)
    w = repack.dims(t + "/b.glb"); j = dict(id=name, maps=[list(x) for x in w], bytes=tot, gpu_kb=round(sum(a * b_ * (.5 if k == "etc1s" else 1) * 4 / 3 for a, b_, k in w) / 1024), items={}); json.dump(j, open(f"{OUT}/{name}.json", "w"), ensure_ascii=False, indent=1); print(f"[лист] {name}: {tot // 1024} КБ, видео {j['gpu_kb']} КБ", w, flush=True)
FLAT = lambda id: dict(shadow=False) if id.startswith(("saloon-", "cab-")) else {}      # тень салону не нужна: каждый файл стоил бы ещё одного вызова
def mesh(id, sheet, P, N, U, C, ix, glow=(), nodes=(), **extra):
    src = f"out/raw/{id}.mesh.glb"; lean = id.startswith(("suitcase", "crate", "logpile"))
    if lean:      # у насыпи каждый байт на счету: развёртка uint16, нормали int8. Угол листа (0,0)-(1,1) держит крошечный треугольник под вещью, иначе сжатие растянет развёртку и попросит texture_transform, а карт в файле нет
        def pin(P, N, U, C, I): b = np.array((P[:, 0].mean(), P[:, 1].min(), P[:, 2].mean())); return np.vstack([P, b + ((0, 0, 0), (.002, 0, 0), (0, 0, .002))]), np.vstack([N, ((0, 1, 0),) * 3]), np.vstack([U, ((0, 0), (1, 1), (0, 1))]), np.vstack([C if C is not None else np.ones_like(P), np.zeros((3, 3))]), np.vstack([np.reshape(ix if I is None else I, (-1, 3)), len(P) + np.arange(3)[None]])
        if nodes: nodes = [(nodes[0][0], pin(*nodes[0][1])), *nodes[1:]]; ix = np.concatenate([np.reshape(q[4], (-1, 3)) for _, q in nodes])
        else: P, N, U, C, ix = pin(P, N, U, C, ix)
    glb(src, [(P, N, U, C, ix)], id, glow=glow, nodes=nodes); d = f"{OUT}/{id}.glb"; import subprocess
    r = subprocess.run([repack.KIT + "/gltfpack", "-i", src, "-o", d, "-kn", "-km", "-ke", "-kv", "-cc", *(("-vt", "16", "-vn", "8") if lean else ("-vtf", "-vn", "10")), "-vc", "8"], capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stderr)
    n = len(np.ravel(ix)) // 3; j = dict(id=id, sheet=sheet, **FLAT(id), bytes=os.path.getsize(d), gpu_kb=0, items={id: dict(tris=n, nodes={k: len(np.ravel(q[4])) // 3 for k, q in nodes} if nodes else {id: n}, min=np.round(P.min(0), 3).tolist(), max=np.round(P.max(0), 3).tolist(), **extra)}); json.dump(j, open(f"{OUT}/{id}.json", "w"), ensure_ascii=False, indent=1); print(f"[сетка] {id}: {n} треуг., {j['bytes'] // 1024} КБ", flush=True)
class Geo:
    def __init__(s): s.P = []; s.N = []; s.U = []; s.C = []; s.I = []; s.n = 0
    def grid(s, P, N, U, C, wrap=False):
        """Сетка точек [ряд][столбец]."""
        r, c = P.shape[:2]; i = np.arange(r * c).reshape(r, c) + s.n; a, b, d, e = i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]; s.add(P.reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), C.reshape(-1, 3), np.stack([a, b, d, a, d, e], -1).reshape(-1, 3), True)
    def add(s, P, N, U, C, I, off=False):
        P = np.asarray(P, F); N = np.asarray(N, F); I = np.asarray(I) + (0 if off else s.n); q = I - s.n; f = np.cross(P[q[:, 1]] - P[q[:, 0]], P[q[:, 2]] - P[q[:, 0]]); bad = (f * N[q].sum(1)).sum(1) < 0; I[bad] = I[bad][:, ::-1]      # обход по нормали
        s.P.append(P); s.N.append(N); s.U.append(np.asarray(U, F)); s.C.append(np.asarray(C, F)); s.I.append(I); s.n += len(P)
    def out(s): return np.concatenate(s.P), np.concatenate(s.N), np.concatenate(s.U), np.concatenate(s.C), np.concatenate(s.I)
# ---------- дрова ----------
BARK, SPLIT = (8, 472), (504, 744); pong = lambda x: 1 - np.abs((np.asarray(x) % 2) - 1)      # зеркальный повтор: шва нет
def uv(u, v, r): return np.stack([(8 + pong(u) * (S - 16)) / S, (r[0] + pong(v) * (r[1] - r[0])) / S], -1)
def disc(k, x, y): return np.stack([(128 + 256 * (k % 4) + x * 119) / S, (896 + y * 119) / S], -1)
def woodsheet():
    Y, X = np.mgrid[0:S, 0:S].astype(F); C = np.zeros((S, S, 3), F); N = np.zeros((S, S, 3), F); N[:] = (.5, .5, 1); O = np.ones((S, S, 3), F) * np.array((1, .9, 0), F); L = lambda n, k: np.asarray(Image.open(f"{scans.get(n)}/{k}.jpg").convert("RGB"), F) / 255
    for n, (y0, y1), k in (("bark", (0, 488), 1.25), ("log", (488, 760), 1.15)):      # волокно вдоль u: скан кладём на бок
        c, m, r = (np.rot90(L(n, q))[:y1 - y0] for q in ("color", "normal", "rough")); C[y0:y1] = c * k; m = m * 2 - 1; N[y0:y1] = np.stack([-m[..., 1], m[..., 0], m[..., 2]], -1) * .5 + .5; O[y0:y1, :, 1] = r[..., 0]
    sp = slice(488, 760); g = noise(np.stack([X[sp] * .004, Y[sp] * .09, X[sp] * 0], -1).reshape(-1, 3), 1., 5, 4).reshape(272, S); C[sp] = mix(C[sp], np.array((.52, .36, .20), F) * (1 + g * 1.1)[..., None], .62)
    h = np.zeros((256, S), F)
    for k in range(4):
        y, x = np.mgrid[0:256, 0:256].astype(F); x = (x - 127.5) / 119; y = (y - 127.5) / 119; r = np.hypot(x, y); a = np.arctan2(y, x); p = np.stack([x, y, x * 0 + k * 3.7], -1).reshape(-1, 3); q = lambda f, s, o=3: noise(p, f, s + k, o).reshape(256, 256); ox, oy = ((.12, .05), (-.10, .12), (.04, -.16), (-.15, -.06))[k]; rr = np.hypot(x - ox * (1 - r), y - oy * (1 - r)) + q(2.2, 3) * .06
        ring = np.sin(rr * (62 + 9 * k) + q(3, 9) * 1.5); c = mix(np.array((.60, .43, .25), F) * np.ones((256, 256, 1), F), np.array((.36, .225, .115), F), step(ring, -.2, .95) * .75); c = mix(c, c * np.array((.80, .66, .55), F), step(rr, .52, .34)); c *= (1 + q(5, 20, 4) * .55)[..., None]; saw = np.sin((x * math.cos(k + .4) + y * math.sin(k + .4)) * 95 + q(4, 30) * 2) * .5 + .5; c *= (1 - .13 * saw)[..., None]; crack = np.zeros_like(r)
        for i in range(3 + k % 2): b = i * 2.1 + k * 1.3; d = np.abs((a - b - q(3, 40 + i) * .35 + np.pi) % (2 * np.pi) - np.pi) * r; e = (.55, .85, .7, .95)[(i + k) % 4]; crack = np.maximum(crack, step(d, .020 * (.35 + r), .004) * step(r, .05, .14) * step(r, e, e * .75))
        c = c * (1 - .86 * crack)[..., None]; rim = step(r + q(9, 50) * .05, .90, .945); c = mix(c, np.array((.17, .115, .075), F) * (1 + q(14, 60) * 1.2)[..., None], rim); gr = step(q(1.7, 70, 4), .08, .42); c = c * (1 - .42 * gr)[..., None]; C[768:, k * 256:k * 256 + 256] = c; O[768:, k * 256:k * 256 + 256, 1] = .88 - .1 * gr; h[:, k * 256:k * 256 + 256] = ring * .5 - crack * 9 + saw * .5 + rim * (3 + q(14, 61) * 5) + q(12, 62) * 1.5
    d0, d1 = np.gradient(h); n = np.dstack([-d1, d0, np.ones_like(h) * 1.4]); N[768:] = n / np.linalg.norm(n, axis=2)[..., None] * .5 + .5; C[752:768] = C[768:784]
    return dict(color=im(C), normal=im(N), orm=im(O))
def stick(g, L, R, seed, n=12, seg=.40, bend=.0, at=(0, 0, 0), rot=None, parts=None, tint=lambda P, N: np.ones((len(P), 3)), lens=.8, taper=.06, rough=.07):
    """Бревно вдоль X. parts — какие куски боковины нужны [(x0, x1)], по умолчанию вся. rot — матрица 3x3."""
    r = np.random.RandomState(seed); rot = np.eye(3) if rot is None else rot; th = np.linspace(0, 2 * np.pi, n + 1); jr = 1 + r.uniform(-rough, rough, n); jr = np.append(jr, jr[0]); u0 = r.randint(0, 8); v0 = r.randint(0, 2); ph = r.uniform(0, 6)
    ctr = lambda x: np.stack([x, bend * np.sin(x / L * 2.6 + ph), bend * np.cos(x / L * 2.1 + ph)], -1); rad = lambda x: R * (1 - taper * (x / L + .5)); w = 4 if 2 * math.pi * R > .95 and n % 4 == 0 else 2; fin = lambda p: p @ rot.T + np.array(at)
    for a, b in parts or [(-L / 2, L / 2)]:      # сгиб зеркала только на вершине, иначе кора тянется полосами
        k = max(1, round((b - a) / seg)); du = max((.25, .5, 1.), key=lambda q: -abs(q - (b - a) / k / lens)); X = np.linspace(a, b, k + 1); wob = 1 + r.uniform(-rough * .5, rough * .5, (k + 1, n)); wob = np.hstack([wob, wob[:, :1]]) if parts is None else np.ones((k + 1, n + 1)); q = rad(X)[:, None] * jr[None] * wob; P = ctr(X)[:, None] + np.stack([q * 0, q * np.sin(th)[None], q * np.cos(th)[None]], -1); N = np.broadcast_to(np.stack([th * 0, np.sin(th), np.cos(th)], -1), P.shape); U = uv(np.broadcast_to((np.arange(k + 1)[:, None] + u0) * du, q.shape), np.broadcast_to(th[None] / (2 * np.pi) * w + v0, q.shape), BARK); P, N = fin(P.reshape(-1, 3)), N.reshape(-1, 3) @ rot.T; sh = P.shape[0]; g.grid(P.reshape(k + 1, n + 1, 3), N.reshape(k + 1, n + 1, 3), U, tint(P, N).reshape(k + 1, n + 1, 3))
        ends = [(X[0], -1, q[0]), (X[-1], 1, q[-1])]
        if parts is None: use = ends
        else: use = [ends[0]] if a <= -L / 2 + 1e-6 else []; use += [ends[1]] if b >= L / 2 - 1e-6 else []
        for x, sg, qq in use: t = th[:-1]; tw = r.uniform(0, 6.28); P = np.vstack([ctr(np.array([x])), ctr(np.full(n, x)) + np.stack([t * 0, qq[:-1] * np.sin(t), qq[:-1] * np.cos(t)], -1)]); P = fin(P); N = np.tile(np.array((sg, 0, 0.)) @ rot.T, (n + 1, 1)); kk = r.randint(4); U = np.vstack([disc(kk, 0, 0)[None], disc(kk, np.cos(t + tw), np.sin(t + tw))]); g.add(P, N, U, tint(P, N), [(0, i + 1, (i + 1) % n + 1) for i in range(n)])
def base(P): P[:, 1] -= P[:, 1].min(); P[:, 0] -= (P[:, 0].min() + P[:, 0].max()) / 2; P[:, 2] -= (P[:, 2].min() + P[:, 2].max()) / 2; return P
def wood():
    textures("sheet-wood", woodsheet(), 512, 256, 128); sh = "sheet-wood"
    for id, L, R, seed in (("log", 2.6, .17, 11), ("log-1", 3.1, .14, 23)):
        g = Geo()
        def tint(P, N): up = step(N[:, 1] + noise(np.asarray(P, F), 3., 4, 3) * .9, .35, .95); c = mix(np.ones((len(P), 3)) * .82, np.array((.42, .60, .24)), up * .85); return c * (.45 + .55 * step(N[:, 1], -1., -.1))[:, None]
        stick(g, L, R, seed, n=16, seg=.20, bend=.025, tint=tint); r = np.random.RandomState(seed)
        for i in range(4): x = r.uniform(-L * .4, L * .4); a = r.uniform(.3, 2.8); y = np.array((.15, math.sin(a), math.cos(a))); y /= np.linalg.norm(y); z = np.cross(y, (1, 0, 0)); z /= np.linalg.norm(z); stick(g, .07, .026, seed + i + 1, n=6, seg=1, at=np.array((x, 0, 0)) + y * (R + .008), rot=np.stack([y, z, np.cross(y, z)], 1), tint=lambda P, N: np.ones((len(P), 3)) * .7, lens=.5)
        P, N, U, C, I = g.out(); mesh(id, sh, base(P), N, U, C, I)
    r = np.random.RandomState(3); g = Geo(); y = 0.; W = 2.3; info = []; Rz = np.array(((0, 0, 1), (0, 1, 0), (-1, 0, 0)), float)
    while y < .92:
        x = -W / 2 + r.uniform(0, .08)
        while x < W / 2 - .06: R = r.uniform(.060, .092); info.append((x + R, y + R * .95 + r.uniform(-.008, .008), R, y)); x += R * 1.93
        y += .128
    # четыре порции, по числу ударов (hp из data/objects.json): берут сверху и с одного края, нижнее бревно всегда уходит позже верхнего
    import strewn; ND = 4; rows = sorted({i[3] for i in info}); key = [rows.index(i[3]) + (i[0] / W + .5) * .95 for i in info]; order = np.argsort(key); part = np.empty(len(info), int); part[order] = np.arange(len(info)) * ND // len(info); lv = [Geo() for _ in range(ND)]
    for i, (x, yy, R, row) in enumerate(info):
        L = .74 + r.uniform(-.05, .05); z = r.uniform(-.03, .03); over = [o for j, o in enumerate(info) if part[j] <= part[i] and 0 < o[3] - row < .14 and abs(o[0] - x) < R * 1.15]; open_ = not over or abs(x) > W / 2 - .12; k = r.uniform(.62, 1.) * (.70 + .30 * min(1, row / .5)); hue = np.array((1, r.uniform(.92, 1.), r.uniform(.84, 1.)))
        def tint(P, N, k=k, hue=hue, L=L, z=z, open_=open_): d = np.clip((L / 2 - np.abs(P[:, 2] - z)) / .10, 0, 1); return (k * hue)[None] * strewn.wet(P, .16) * (.6 + .4 * step(N[:, 1], -1, .2) if open_ else np.where(np.abs(N[:, 2]) > .5, 1., .5))[:, None]
        if not open_: R2 = R * 1.12; [lv[part[i]].add([(x + a * R2, yy + b * R2, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 0, sg)] * 4, uv(np.zeros(4), np.zeros(4), BARK), np.ones((4, 3)) * .06, [(0, 1, 2), (0, 2, 3)]) for sg in (-1, 1)]      # заслонка в глубине: насквозь между поленьями не видно
        stick(lv[part[i]], L, R, 100 + i, n=10 if open_ else 8, seg=.40 if open_ else .80, at=(x, yy, z), rot=Rz, tint=tint)
    Q = [q.out() for q in lv]; A = np.concatenate([q[0] for q in Q]); lo, hi = A.min(0), A.max(0); off = np.array(((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2)); nodes = [(f"lvl.{(k + 1) * 100 // ND}", (P - off, N, U, C, I)) for k, (P, N, U, C, I) in enumerate(Q)]; mesh("logpile", sh, A - off, A, A, None, np.concatenate([q[4] for q in Q]), nodes=nodes)
    # полено в руку: четвертина с корой дугой и двумя сколами
    g = Geo(); L = .43; R = .078; ap = np.array((-.03, -.012)); t = np.linspace(-1.05, 1., 9); arc = np.stack([ap[0] + R * np.cos(t), ap[1] + R * np.sin(t)], 1); s1 = arc[-1] + (ap - arc[-1]) * np.linspace(0, 1, 4)[:, None]; s2 = ap + (arc[0] - ap) * np.linspace(0, 1, 4)[:, None]; X = np.linspace(-L / 2, L / 2, 9); mid = np.vstack([arc, s1, s2]).mean(0)
    for part, (c, reg, v0, v1) in enumerate(((arc, BARK, 0., .62), (s1, SPLIT, 0., .5), (s2, SPLIT, .5, 1.))):
        d = np.gradient(c, axis=0); nr = np.stack([d[:, 1], -d[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1)[:, None]; nr *= np.sign(((c - mid) * nr).sum(1)).mean().round() or 1; P = np.stack([np.repeat(X, len(c)), np.tile(c[:, 0], len(X)), np.tile(c[:, 1], len(X))], 1); q = noise(P.astype(F) * np.array((6, 22, 22), F), 1., 3, 2) * .009; P[:, 1] += q + np.sin(P[:, 0] * 5 + 1) * .004; N = np.stack([P[:, 0] * 0, np.tile(nr[:, 0], len(X)), np.tile(nr[:, 1], len(X))], 1); vv = np.linspace(v0, v1, len(c)); U = uv(np.repeat((X + L / 2) / L * .98 + .01, len(c)), np.tile(vv, len(X)), reg); sh_ = (len(X), len(c)); C = np.ones((len(P), 3)) * (.92 if part else .88); g.grid(P.reshape(*sh_, 3), N.reshape(*sh_, 3), U.reshape(*sh_, 2), C.reshape(*sh_, 3))
    for x, sg in ((X[0], -1), (X[-1], 1)):
        c = np.vstack([arc, s1[1:], s2[1:-1]]); P = np.stack([np.full(len(c), x), c[:, 0], c[:, 1]], 1); q = noise(P.astype(F) * np.array((6, 22, 22), F), 1., 3, 2) * .009; P[:, 1] += q + np.sin(P[:, 0] * 5 + 1) * .004; rel = (c - ap) / R; k = len(arc) + 2; I = [(k, i, (i + 1) % len(c)) for i in range(len(c)) if i != k and (i + 1) % len(c) != k]; g.add(P, np.tile((sg, 0., 0.), (len(c), 1)), disc(1 + sg, rel[:, 0] * .99, rel[:, 1] * .99), np.ones((len(c), 3)) * .95, I)
    P, N, U, C, I = g.out(); P[:, 1] -= P[:, 1].min(); P[:, [0, 2]] *= -1; N[:, [0, 2]] *= -1; mesh("wood", sh, P, N, U, C, I)
# ---------- чемоданы ----------
def cases():
    P, N, U, ix, I = read("out/raw/suitcase.glb"); tone = np.array(((.17, .10, .055), (.085, .095, .075), (.16, .04, .035), (.075, .07, .07)), F); size = (1., .74, .86, .92); top = tone.max(0); col = I["color"]; metal = np.asarray(im(I["orm"]).resize(col.shape[1::-1], Image.BILINEAR), F)[..., 2] / 255; k = 1 - step(metal, .25, .6); col = col * (1 + (top / tone[0] - 1) * k[..., None]); import strewn; textures("sheet-case", strewn.strip(col, I), 704, 256, 192)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; T = ix.reshape(-1, 3); key = np.unique(np.round(P * 5000).astype(int), axis=0, return_inverse=True)[1].ravel(); e = key[T]; m = key.max() + 1; lab = connected_components(coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 2]])), (m, m)), False)[1][e[:, 0]]; uc = U[T].mean(1); px = np.clip((uc * metal.shape[0]).astype(int), 0, metal.shape[0] - 1); mt = metal[px[:, 1], px[:, 0]]; w = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1); part = np.bincount(lab, mt * w) / np.maximum(1e-12, np.bincount(lab, w)); mv = np.zeros(len(P)); mv[T.ravel()] = np.repeat(part[lab] > .4, 3); print("[чемодан] кусков", len(part), "металл", int((part > .4).sum()))
    for i in range(4): c = 1 - (1 - (tone[i] / top) ** 2.2) * (1., .66, .84, .72)[i]; n = noise((P + i * 3.3).astype(F), 5., 7 + i, 3); d = np.clip(1 - .55 * step(n, .02, .4), 0, 1); C = np.where(mv[:, None] > .5, 1., c[None] * d[:, None]); V = U * (2 / 3, 1); id = "suitcase" + (f"-{i}" if i else ""); glb(f"out/raw/{id}.dry.glb", [(P * size[i], N, V, C, T)], id); mesh(id, "sheet-case", P * size[i], N, V, C * strewn.wet(P * size[i]), T)
# ---------- ящики ----------
def crates():
    A = [read(f"out/raw/{n}.glb") for n in ("crate", "crate-1")]; textures("sheet-crate", {k: im(np.hstack([a[4][k] if a[4][k].shape[0] == A[0][4][k].shape[0] else np.asarray(im(a[4][k]).resize(A[0][4][k].shape[1::-1], Image.LANCZOS), F) / 255 for a in A])) for k in ("color", "normal", "orm")}, 768, 384, 256)
    for i, (n, (P, N, U, ix, _)) in enumerate(zip(("crate", "crate-1"), A)): U = U.copy(); U[:, 0] = U[:, 0] / 2 + i * .5; import strewn; mesh(n, "sheet-crate", P, N, U, strewn.wet(P) * np.ones_like(P), ix.reshape(-1, 3))
def spin(prof, at, n=10):
    """Тело вращения для светящихся мелочей: [(радиус, высота)] снизу вверх."""
    p = np.array(prof, float); t = np.linspace(0, 2 * np.pi, n + 1); d = np.gradient(p, axis=0); nr = np.stack([d[:, 1], -d[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1)[:, None] + 1e-9; P = np.stack([p[:, :1] * np.sin(t), np.repeat(p[:, 1:], n + 1, 1), p[:, :1] * np.cos(t)], -1).reshape(-1, 3) + np.array(at); N = np.stack([nr[:, :1] * np.sin(t), np.repeat(nr[:, 1:], n + 1, 1), nr[:, :1] * np.cos(t)], -1).reshape(-1, 3); w = n + 1; return P, N, [q for i in range(len(p) - 1) for j in range(n) for q in ((i * w + j, i * w + j + 1, (i + 1) * w + j + 1), (i * w + j, (i + 1) * w + j + 1, (i + 1) * w + j))]
def laid(id):
    """Сетка готовой вещи из игры: развёртка лежит под нынешний лист. Из out/raw её не взять: новая запечка раскладывает часть граней иначе, а карты прежние."""
    import subprocess; t = tempfile.mkdtemp() + "/a.glb"; subprocess.run([repack.KIT + "/gltfpack", "-i", f"assets/models/props/{id}.glb", "-o", t, "-kn", "-km", "-ke", "-kv", "-noq"], check=True, capture_output=True); b = open(t, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); D = b[28 + n:]; q = next(x for x in g["nodes"] if "mesh" in x); p = g["meshes"][q["mesh"]]["primitives"][0]; at = p["attributes"]
    def acc(i): a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; w = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[a["type"]]; e = {5121: np.dtype("u1"), 5123: np.dtype("<u2"), 5125: np.dtype("<u4"), 5126: np.dtype("<f4")}[a["componentType"]]; st = v.get("byteStride", e.itemsize * w); o = v.get("byteOffset", 0) + a.get("byteOffset", 0); return np.stack([np.frombuffer(D, e, w, o + st * j) for j in range(a["count"])])
    P = (acc(at["POSITION"]) * q.get("scale", [1] * 3) + q.get("translation", [0] * 3)).astype(F); I = acc(p["indices"]).reshape(-1, 3).astype(int); I = I[acc(at["COLOR_0"])[I][..., :3].max((1, 2)) > 0]; used, I = np.unique(I, return_inverse=True); N = acc(at["NORMAL"])[used]; return P[used], N / np.linalg.norm(N, axis=1)[:, None], acc(at["TEXCOORD_0"])[used], I.reshape(-1, 3)      # чёрный треугольник-метка угла листа (pin) не нужен
def lamp_box():
    """Два ящика друг на друге, верх ровно 0,80; на углу догорает огарок (glow.wax, glow.flame). Место под лампу — середина верха."""
    P, N, U, ix = laid("crate"); P = P - np.array(((P[:, 0].min() + P[:, 0].max()) / 2, P[:, 1].min(), (P[:, 2].min() + P[:, 2].max()) / 2)); k = .40 / P[:, 1].max(); g = Geo(); Q = turn(y=90)
    # Огарок светит без тени, сквозь доски. Всё, что смотрит вверх ниже верхней крышки, темним и отворачиваем нормалью наружу: огарок у таких граней за спиной, иначе крышка нижнего ящика и полки под ручками горят щелями.
    up = step(N[:, 1], .3, .6); lid = step(P[:, 1] * k, .34, .37); B = (P * k) @ Q.T; end = np.abs(B[:, 0]) / .41 > np.abs(B[:, 2]) / .22; out = np.stack([np.sign(B[:, 0]) * end, B[:, 0] * 0, np.sign(B[:, 2]) * ~end], 1); bent = []
    for y, a, c, dx in ((0, 0, .80, 0), (.40, 1.5, 1., .004)): R = turn(y=a) @ Q; q = up * np.where(lid > .5, y == 0, 1.); dark = q * np.where(lid > .5, .97, .7); n = (N @ Q.T) * (1 - q[:, None]) + out * q[:, None]; bent.append(n / (np.linalg.norm(n, axis=1)[:, None] + 1e-9) @ turn(y=a).T); g.add(B @ turn(y=a).T + np.array((dx, y, 0)), N @ R.T, U, np.ones_like(P) * c * ((1 - .4 * step(P[:, 1], .06, 0)) * (1 - dark))[:, None], ix)
    at = (.30, .7985, .10); w = spin([(.034, 0), (.030, .004), (.019, .007), (.0175, .026), (.0150, .0285), (.006, .0265), (0, .026)], at); f = spin([(0, .029), (.0032, .032), (.0045, .037), (.0028, .046), (0, .056)], at, 8); P, N, U, C, I = g.out(); N = np.concatenate(bent); mesh("lamp_box", "sheet-crate", P, N, U, C, I, glow=(("glow.wax", *w, (.62, .24, .08), .12), ("glow.flame", *f, (1., .52, .17), 7.)), light=[at[0], .85, at[2]], top=.8)
    json.dump(dict(id="spare_lamp", same="props/lantern", bytes=0, gpu_kb=0, items={}), open(f"{OUT}/spare_lamp.json", "w"), ensure_ascii=False, indent=1)
# ---------- салон: следы людей ----------
FL, WX = 1.05, 1.15      # пол вагона над рельсом и внутренняя грань борта
def raw(path):
    """Наша же сетка из out/raw/<id>.mesh.glb вместе с цветом вершин."""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); D = b[28 + n:]; a = g["meshes"][0]["primitives"][0]
    def acc(i): q = g["accessors"][i]; v = g["bufferViews"][q["bufferView"]]; w = dict(SCALAR=1, VEC2=2, VEC3=3)[q["type"]]; return np.frombuffer(D, {5126: F, 5125: np.uint32}[q["componentType"]], q["count"] * w, v["byteOffset"]).reshape(-1, w)
    t = a["attributes"]; P = acc(t["POSITION"]); return P, acc(t["NORMAL"]), acc(t["TEXCOORD_0"]), acc(t["COLOR_0"]) if "COLOR_0" in t else np.ones_like(P), acc(a["indices"]).ravel().astype(int).reshape(-1, 3)
def turn(x=0., y=0., z=0.):
    """Повороты в градусах: сначала z, потом x, потом y."""
    a, b, c = np.radians((x, y, z)); X = np.array(((1, 0, 0), (0, math.cos(a), -math.sin(a)), (0, math.sin(a), math.cos(a)))); Y = np.array(((math.cos(b), 0, math.sin(b)), (0, 1, 0), (-math.sin(b), 0, math.cos(b)))); Z = np.array(((math.cos(c), -math.sin(c), 0), (math.sin(c), math.cos(c), 0), (0, 0, 1))); return Y @ X @ Z
LIE = np.array(((0, -1, 0), (0, 0, -1), (1, 0, 0)), float)      # чемодан плашмя: ширина вдоль вагона, ручка к проходу (для борта +X)
def saloon():
    side = lambda s: np.eye(3) if s > 0 else turn(y=180)
    # чемоданы: лежат на сетке, передний край на верхнем прутке, поэтому завалены к стене
    g = Geo()
    for i, s, z, k, yaw in ((0, -1, 2.92, .86, 2), (2, -1, .92, .92, -3), (3, 1, 2.30, .86, -2), (1, 1, 1.62, .95, 4), (2, 1, -1.02, .84, 1), (1, -1, 3.72, .90, -5)):
        P, N, U, C, I = raw(f"out/raw/suitcase{f'-{i}' if i else ''}.dry.glb"); P = (P * k) @ LIE.T; P[:, 1] -= P[:, 1].min(); R = side(s) @ turn(z=-15.0) @ turn(y=yaw); g.add(P @ R.T + np.array((s * 1.115, FL + 1.797, z)), N @ (R @ LIE).T, U, C * np.array((1, .97, .94)), I)
    P, N, U, C, I = g.out(); mesh("saloon-bags", "sheet-case", P, N, U, C, I)
    # вещи: девять исходников на одном листе 4 x 4 клетки, крупные занимают по четыре
    cell = dict(hangcoat=(0, 0, 2), hamper=(2, 0, 2), snack=(0, 2, 2), hat=(2, 2, 1), newspaper=(3, 2, 1), sack=(2, 3, 1), thermos=(3, 3, 1)); A = {n: read(f"out/raw/{n}.glb") for n in cell}; T = {k: np.zeros((2048, 2048, 3), F) for k in ("color", "normal", "orm")}; q = 512
    for n, (cx, cy, w) in cell.items():
        for k in T: T[k][cy * q:(cy + w) * q, cx * q:(cx + w) * q] = np.asarray(im(A[n][4][k]).resize((w * q, w * q), Image.LANCZOS), F) / 255
    textures("sheet-saloon", {k: im(v) for k, v in T.items()}, 768, 384, 256); g = Geo()
    def put(n, at, R=np.eye(3), k=1., x=None, c=1.):
        P, N, U, ix, _ = A[n]; I = ix.reshape(-1, 3); cx, cy, w = cell[n]; U = (U * w + np.array((cx, cy))) / 4
        if x: m = P[I].mean(1)[:, 0]; I = I[(m > x[0]) & (m < x[1])]; u, I = np.unique(I, return_inverse=True); I = I.reshape(-1, 3); P, N, U = P[u].copy(), N[u], U[u]; P[:, 0] -= x[2]
        d = step(P[:, 1], P[:, 1].min() + .05, P[:, 1].min()) * (n not in ("hangcoat",)); g.add((P * k) @ R.T + np.array(at), N @ R.T, U, np.ones_like(P) * c * (1 - .45 * d)[:, None], I)
    bask, box, roll = (-9, -.33, -.60), (-.33, .33, 0), (.33, 9, .62); food, book, mug = (-9, .010, -.17), (.115, 9, .255), (.010, .115, .060); rack = lambda s, z, x=.995, y=1.782: (s * x, FL + y, z); top = lambda s, z, x=.975: (s * x, FL + .7175, z)
    put("hamper", rack(-1, -.62), turn(y=93), .92, bask); put("hamper", rack(1, -1.78), turn(y=-86), .95, box); put("hamper", rack(1, .28), turn(y=88), 1., roll); put("hamper", rack(-1, .02), turn(y=-91), .84, box, .85); put("hamper", rack(-1, 1.62), turn(y=90), .94, roll, .9); put("hamper", rack(1, -2.42), turn(y=91), .9, bask, .9)
    put("hat", rack(1, .86, y=1.790), turn(y=70), .95); put("hat", (-1.050, FL + 1.555, -1.33), turn(y=90) @ turn(x=68), .95, c=.8)
    put("hangcoat", (1.128, FL + 1.560, 1.47), turn(y=-90)); put("snack", top(1, -.72), turn(y=-82), 1., food); put("snack", top(-1, .66), turn(y=97), 1., book); put("snack", top(-1, .80, .88), turn(y=20), 1., mug, .95)
    put("newspaper", top(1, 2.06), turn(y=-74)); put("thermos", top(1, 2.21, 1.03), turn(y=160), .92); put("sack", (-.90, FL, -3.36), turn(y=35), .85)
    P, N, U, C, I = g.out(); mesh("saloon-things", "sheet-saloon", P, N, U, C, I)
    # кабина: пальто и шляпа на стене над углём (холоднее серого: лампа и топка рыжие, иначе сукно кирпичное), термос и кружка на подоконниках
    g = Geo(); put("hangcoat", (1.122, FL + 1.86, -2.98), turn(y=-90) @ turn(z=2), .94, c=np.array((.30, .56, 1.))); put("hat", (1.040, FL + 1.70, -2.56), turn(y=-90) @ turn(x=70), .92, c=np.array((.25, .40, .64))); put("thermos", (-1.078, FL + .912, -1.50), turn(y=70), .95); put("snack", (1.080, FL + .912, -1.22), turn(y=165), 1., mug)
    P, N, U, C, I = g.out(); mesh("cab-things", "sheet-saloon", P, N, U, C, I); prints(); prints(True); memo()
def prints(line=False):
    """Таблички, схема и крашеные виды на пустых филёнках. Только цвет, 1024 x 512. line — отдельный кусок схемы с ещё одной остановкой, ложится поверх (saloon-line)."""
    from PIL import ImageDraw, ImageFont, ImageFilter
    D = "/usr/share/fonts/truetype/liberation/"; k = 3; W, H = 1024, 512; I = Image.new("RGB", (W * k, H * k), (0, 0, 0)); d = ImageDraw.Draw(I); f = lambda n, s: ImageFont.truetype(D + n + ".ttf", int(s * k)); B, SE = "LiberationSans-Bold", "LiberationSerif-Bold"; rc = lambda x0, y0, x1, y1, **q: d.rectangle([x0 * k, y0 * k, x1 * k, y1 * k], **q); t = lambda x, y, s, fn, c, a="mm": d.text((x * k, y * k), s, fill=c, font=fn, anchor=a)
    INK, PAP, BLUE = (52, 44, 36), (168, 150, 112), (38, 54, 74)
    # схема линии 0,40 x 0,30: 480 x 360
    rc(0, 0, 480, 360, fill=PAP); rc(12, 12, 468, 348, outline=INK, width=2 * k); t(240, 42, "КАРПАТСЬКА ВУЗЬКОКОЛІЙНА", f(SE, 23), INK); t(240, 68, "ЛІНІЯ", f(SE, 20), INK); rc(170, 86, 310, 87.5, fill=INK)
    st = [(62, 292, "Зупинка", "на вимогу", 1), (142, 236, "Лісова", "", -1), (232, 252, "Тунель", "", 1), (318, 186, "Перевал", "", -1), (396, 206, "Кінцева", "", 1)]; pt = [(20, 318), (62, 292), (100, 272), (142, 236), (188, 240), (232, 252), (276, 228), (318, 186), (356, 188), (396, 206)]
    for j in range(5): d.line([(x * k, (150 + j * 34 + 13 * math.sin(x * .021 + j * 1.7) + 7 * math.sin(x * .05 + j)) * k) for x in range(16, 466, 4)], fill=(146, 134, 100), width=k)
    d.line([(150 * k, 345 * k), (178 * k, 300 * k), (196 * k, 262 * k), (260 * k, 206 * k), (276 * k, 150 * k), (250 * k, 100 * k)], fill=(104, 122, 122), width=4 * k, joint="curve"); d.line([(x * k, y * k) for x, y in pt], fill=(122, 34, 26), width=6 * k, joint="curve")
    for x, y, a, b, s in st: d.ellipse([(x - 8) * k, (y - 8) * k, (x + 8) * k, (y + 8) * k], fill=PAP, outline=INK, width=3 * k); t(x + (18 if x < 80 else 0), y + 25 * s, a, f(SE, 19), INK); b and t(x + 18, y + 25 * s + 18, b, f(SE, 16), INK)
    if line: d.line([(x * k, y * k) for x, y in ((396, 206), (430, 214), (449, 234), (450, 262), (434, 284), (396, 292))], fill=(122, 34, 26), width=6 * k, joint="curve"); [d.ellipse([(396 - 8) * k, (y - 8) * k, (396 + 8) * k, (y + 8) * k], fill=PAP, outline=INK, width=3 * k) for y in (206, 292)]; t(390, 317, "Світанок", f(SE, 19), INK)
    # над дверью 0,60 x 0,165: 540 x 148
    for y0, a in ((0, None), (152, "ТРИМАЙТЕСЯ ЗА ПОРУЧЕНЬ")):
        rc(484, y0, 1024, y0 + 148, fill=(170, 160, 132)); rc(492, y0 + 8, 1016, y0 + 140, outline=BLUE, width=4 * k)
        if a: t(754, y0 + 50, "ТАМБУР", f(B, 46), BLUE); t(754, y0 + 104, a, f(B, 30), BLUE)
        else: t(549, y0 + 74, "МІСЦ.", f(B, 32), BLUE); t(968, y0 + 74, "ЧАС", f(B, 32), BLUE)
    rc(484, 304, 1024, 360, fill=(170, 160, 132)); rc(489, 309, 1019, 355, outline=(110, 34, 26), width=3 * k); t(754, 332, "НЕ ВИСОВУВАТИСЯ З ВІКОН", f(B, 31), (110, 34, 26))
    # вид вдоль линии 1024 x 152: гряды, смереки, виадук и поезд
    r = np.random.RandomState(4); y0 = 360; X = np.arange(W * k); a = np.asarray(I, F).copy(); Yk = np.arange(152 * k)[:, None] / k; sky = mix(np.array((176, 160, 122), F), np.array((196, 176, 132), F), np.repeat(Yk / 152, W * k, 1)); band = sky.copy()
    for j, (h, amp, c) in enumerate(((66, 26, (150, 142, 112)), (84, 20, (122, 122, 98)), (104, 15, (90, 98, 80)))): e = h + amp * (np.sin(X / k * .0123 * (1 + j * .3) * 2 + j * 2) * .6 + np.sin(X / k * .037 + j) * .3 + np.sin(X / k * .009 + j * 4) * .5); band[Yk[:, 0][:, None] > e[None]] = c
    a[y0 * k:, :] = band; I = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(I); G_ = (62, 56, 44); rc(560, y0 + 88, 900, y0 + 93, fill=G_)
    for x in range(570, 900, 40): rc(x, y0 + 92, x + 7, y0 + 140, fill=G_); d.arc([(x + 3) * k, (y0 + 92) * k, (x + 45) * k, (y0 + 134) * k], 180, 360, fill=G_, width=4 * k)
    rc(640, y0 + 74, 668, y0 + 86, fill=(48, 42, 36)); rc(634, y0 + 68, 642, y0 + 86, fill=(48, 42, 36)); rc(662, y0 + 66, 666, y0 + 76, fill=(48, 42, 36))
    for x in (598, 562): rc(x, y0 + 72, x + 32, y0 + 86, fill=(96, 40, 30)); [rc(x + 4 + q * 9, y0 + 75, x + 9 + q * 9, y0 + 80, fill=(190, 160, 96)) for q in range(3)]
    for q in range(7): u = 6 + q * 1.4; d.ellipse([(668 + q * 13 - u) * k, (y0 + 58 - q * 4 - u) * k, (668 + q * 13 + u) * k, (y0 + 58 - q * 4 + u) * k], fill=(190 - q, 176 - q, 140))
    for x in list(r.uniform(0, 540, 60)) + list(r.uniform(910, 1024, 14)): h = r.uniform(26, 58); b = y0 + 150; c = tuple(int(v * q) for q in (r.uniform(.8, 1.1),) for v in (56, 64, 50)); d.polygon([((x - h * .2) * k, b * k), (x * k, (b - h) * k), ((x + h * .2) * k, b * k)], fill=c)
    rc(3, y0 + 3, 1021, y0 + 149, outline=(84, 62, 40), width=2 * k); a = np.asarray(I.resize((W, H), Image.LANCZOS), F) / 255
    Y, X = np.mgrid[0:H, 0:W].astype(F); p = np.stack([X * .01, Y * .01, X * 0], -1).reshape(-1, 3); n = lambda f_, s, o=4: noise(p, f_, s, o).reshape(H, W); a = a * (1 + .22 * n(.9, 3) + .10 * n(9., 5, 2))[..., None]; a = mix(a.reshape(-1, 3), (a * np.array((.70, .58, .42), F)).reshape(-1, 3), step(n(.55, 8), .06, .32).ravel() * .8).reshape(H, W, 3)
    fly = step(n(14., 12, 2), .46, .52); a = a * (1 - .7 * fly)[..., None]; g = Geo()
    def quad(o, ex, ey, uv_, c=1.):      # o — середина, ex и ey — полуоси (вправо и вверх, если смотреть на лист)
        o, ex, ey = (np.array(v, float) for v in (o, ex, ey)); nn = np.cross(ex, ey); nn /= np.linalg.norm(nn); x0, y0_, x1, y1 = uv_; g.add([o - ex - ey, o + ex - ey, o + ex + ey, o - ex + ey], np.tile(nn, (4, 1)), np.array(((x0, y1), (x1, y1), (x1, y0_), (x0, y0_))) / (W, H), np.ones((4, 3)) * c, [(0, 1, 2), (0, 2, 3)])
    if line:      # точки 336–464 x 196–348 того же листа, на 0,8 мм перед ним
        x0, y0, x1, y1 = 336, 196, 464, 348; e = .010; ux, uy = np.array((-math.cos(e), -math.sin(e), 0)), np.array((-math.sin(e), math.cos(e), 0)); c = np.array((-.755, FL + 1.42, 4.2757)); at = lambda x, y: c + ux * ((x - 1) / 478 * 2 - 1) * .198 + uy * (1 - (y - 1) / 358 * 2) * .148
        P = np.array([at(x, y) for x, y in ((x0, y1), (x1, y1), (x1, y0), (x0, y0))]); nn = np.cross(ux, uy); return glb1("saloon-line", P.astype(F), np.tile(nn, (4, 1)), np.array(((0, 1), (1, 1), (1, 0), (0, 0)), F), np.ones((4, 3)) * .92, [(0, 1, 2), (0, 2, 3)], im(a[y0:y1, x0:x1]))
    for s in (1, -1):
        for j, z in enumerate((-3.5, -2.1, -.7, .7, 2.1, 3.5)): m = (j + (s > 0)) % 2; quad((s * 1.1380, FL + 1.865, z), (0, 0, s * .572), (0, .083, 0), (1022, 361, 2, 511) if m else (2, 361, 1022, 511), (.80, .88, .74, .84, .78, .86)[(j * 2 + (s > 0)) % 6])
        for z in ((2.1, -.7) if s > 0 else (.7, -2.1)): quad((s * 1.1210, FL + 1.725, z), (0, 0, s * .185), (0, .0192, 0), (485, 305, 1023, 359), .9)
    quad((0, FL + 2.17, 4.2830), (-.300, 0, 0), (0, .082, 0), (485, 1, 1023, 147), .9); quad((0, FL + 2.17, -4.2830), (.300, 0, 0), (0, .082, 0), (485, 153, 1023, 299), .9); e = .010; quad((-.755, FL + 1.42, 4.2765), (-.198 * math.cos(e), -.198 * math.sin(e), 0), (-.148 * math.sin(e), .148 * math.cos(e), 0), (1, 1, 479, 359), .92)
    P, N, U, C, ix = g.out(); im(a).save("out/raw/saloon-print.png"); glb1("saloon-print", P, N, U, C, ix, im(a))
def memo():
    """Пам'ятка кочегару, 0,27 x 0,36, на глухой стене кабины. Слова из data/i18n/uk/story.json, note.ch1.stoker."""
    from PIL import ImageDraw, ImageFont
    j = json.load(open("data/i18n/uk/story.json")) if os.path.exists("data/i18n/uk/story.json") else {}; title = j.get("note.ch1.stoker.title", "Пам'ятка кочегару"); body = j.get("note.ch1.stoker", "Дров не жаліти.\nВоду берегти.\nГудок уночі не чіпати.\nЛюдей рахувати на кожній зупинці.").split("\n")
    k = 3; W, H = 384, 512; I = Image.new("RGB", (W * k, H * k), (164, 146, 108)); d = ImageDraw.Draw(I); f = lambda n, s: ImageFont.truetype(f"/usr/share/fonts/truetype/liberation/{n}.ttf", int(s * k)); INK, RED = (50, 42, 34), (118, 34, 26); d.rectangle([14 * k, 14 * k, (W - 14) * k, (H - 14) * k], outline=RED, width=4 * k); d.rectangle([22 * k, 22 * k, (W - 22) * k, (H - 22) * k], outline=RED, width=k)
    a, b = title.upper().split(" ", 1); d.text((W / 2 * k, 66 * k), a, fill=RED, font=f("LiberationSans-Bold", 40), anchor="mm"); d.text((W / 2 * k, 108 * k), b, fill=RED, font=f("LiberationSans-Bold", 40), anchor="mm"); d.rectangle([90 * k, 138 * k, (W - 90) * k, 141 * k], fill=RED); y = 178; fb = f("LiberationSerif-Bold", 27)
    for i, t in enumerate(body):
        ln = [""]
        for w in t.split(): q = (ln[-1] + " " + w).strip(); ln = ln + [w] if d.textlength(q, font=fb) > 268 * k else ln[:-1] + [q]
        d.text((46 * k, y * k), f"{i + 1}.", fill=RED, font=fb, anchor="lm"); [d.text((78 * k, (y + 32 * n) * k), q, fill=INK, font=fb, anchor="lm") for n, q in enumerate(ln)]; y += 32 * len(ln) + 24
    a = np.asarray(I.resize((W, H), Image.LANCZOS), F) / 255; Y, X = np.mgrid[0:H, 0:W].astype(F); p = np.stack([X * .012, Y * .012, X * 0], -1).reshape(-1, 3); n = lambda q, s, o=4: noise(p, q, s, o).reshape(H, W); a = a * (1 + .25 * n(1.1, 31) + .1 * n(9., 5, 2))[..., None]; so = step(n(.8, 14), .02, .30) * .75 + step(Y / H + .15 * n(2., 9), .80, 1.05) * .5; a = a * (1 - np.clip(so, 0, 1)[..., None] * np.array((.38, .50, .64), F))
    P = np.array([(-1.1280, FL + 1.50 + v * .18 + u * .004, -2.80 + u * .135) for u, v in ((1, -1), (-1, -1), (-1, 1), (1, 1))], F); glb1("cab-print", P, np.tile((1., 0, 0), (4, 1)), np.array(((0, 1), (1, 1), (1, 0), (0, 0)), F), np.ones((4, 3)), [(0, 1, 2), (0, 2, 3)], im(np.clip(a, 0, 1)))
def glb1(id, P, N, U, C, ix, col):
    """Вещь с одной картинкой цвета внутри файла."""
    src = f"out/raw/{id}.mesh.glb"; flat = im(np.ones((4, 4, 3)) * np.array((.5, .5, 1))); orm = im(np.ones((4, 4, 3)) * np.array((1, .62, 0))); glb(src, [(P, N, U, C, ix)], id, dict(color=col, normal=flat, orm=orm))
    d = f"{OUT}/{id}.glb"; repack.pack(src, d, ["-tq", "color", "10", "-tl", "color", "1024"]); w = repack.dims(d); n = len(ix); json.dump(dict(id=id, **FLAT(id), maps=[list(x) for x in w], bytes=os.path.getsize(d), gpu_kb=round(sum(a * b * (.5 if k == "etc1s" else 1) * 4 / 3 for a, b, k in w) / 1024), items={id: dict(tris=n, nodes={id: n}, min=np.round(P.min(0), 3).tolist(), max=np.round(P.max(0), 3).tolist())}), open(f"{OUT}/{id}.json", "w"), ensure_ascii=False, indent=1); print(f"[сетка] {id}: {n} треуг., {os.path.getsize(d) // 1024} КБ", w, flush=True)
if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for n in sys.argv[1:] or ("wood", "cases", "crates", "lamp_box", "saloon"): globals()[n]()
