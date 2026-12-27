"""Один лист на несколько файлов: python assets/models/src/props/sheets.py [wood cases crates]
Картинки лежат отдельно (sheet-<имя>-color/normal/orm.ktx2), в glb вещи только сетка с цветом в вершинах, в json — "sheet": "sheet-<имя>".
Дрова: кора и торцы лежат на листе крупно, брёвна берут их зеркальными повторами; затенение и мох в вершинах. Blender не нужен."""
import json, math, os, struct, sys, tempfile, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)) + "/.."); from PIL import Image
import repack; from kit import scans; from kit.sdf import noise, ridged
F = np.float32; OUT = "out/props"; S = 1024
def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t, F); t = t[..., None] if np.ndim(t) else t; return np.asarray(a, F) * (1 - t) + np.asarray(b, F) * t
def im(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
def glb(path, prims, name, maps=None):
    """prims: [(P, N, UV, C или None, idx)] одним узлом name."""
    B = bytearray(); g = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(name=name, mesh=0)], meshes=[dict(name=name, primitives=[])], materials=[dict(name="atlas", pbrMetallicRoughness={})], accessors=[], bufferViews=[], buffers=[])
    def put(a, kind, comp, **k):
        while len(B) % 4: B.append(0)
        b = a.tobytes(); g["bufferViews"].append(dict(buffer=0, byteOffset=len(B), byteLength=len(b))); B.extend(b); g["accessors"].append(dict(bufferView=len(g["bufferViews"]) - 1, componentType=comp, count=len(a) if a.ndim > 1 else a.size, type=kind, **k)); return len(g["accessors"]) - 1
    for P, N, U, C, ix in prims:
        P = np.asarray(P, F); at = dict(POSITION=put(P, "VEC3", 5126, min=P.min(0).tolist(), max=P.max(0).tolist()), NORMAL=put(np.asarray(N, F), "VEC3", 5126), TEXCOORD_0=put(np.asarray(U, F), "VEC2", 5126))
        if C is not None: at["COLOR_0"] = put(np.asarray(C, F), "VEC3", 5126)
        g["meshes"][0]["primitives"].append(dict(attributes=at, indices=put(np.asarray(ix, np.uint32).ravel(), "SCALAR", 5125), material=0))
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
def mesh(id, sheet, P, N, U, C, ix, **extra):
    src = f"out/raw/{id}.mesh.glb"; glb(src, [(P, N, U, C, ix)], id); d = f"{OUT}/{id}.glb"; import subprocess
    r = subprocess.run([repack.KIT + "/gltfpack", "-i", src, "-o", d, "-kn", "-km", "-ke", "-kv", "-cc", "-vtf", "-vn", "10", "-vc", "8"], capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stderr)
    n = len(np.ravel(ix)) // 3; j = dict(id=id, sheet=sheet, bytes=os.path.getsize(d), gpu_kb=0, items={id: dict(tris=n, nodes={id: n}, min=np.round(P.min(0), 3).tolist(), max=np.round(P.max(0), 3).tolist(), **extra)}); json.dump(j, open(f"{OUT}/{id}.json", "w"), ensure_ascii=False, indent=1); print(f"[сетка] {id}: {n} треуг., {j['bytes'] // 1024} КБ", flush=True)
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
    r = np.random.RandomState(seed); rot = np.eye(3) if rot is None else rot; th = np.linspace(0, 2 * np.pi, n + 1); jr = 1 + r.uniform(-rough, rough, n); jr = np.append(jr, jr[0]); u0 = r.randint(0, 8) / 4; v0 = r.randint(0, 2); ph = r.uniform(0, 6)
    ctr = lambda x: np.stack([x, bend * np.sin(x / L * 2.6 + ph), bend * np.cos(x / L * 2.1 + ph)], -1); rad = lambda x: R * (1 - taper * (x / L + .5)); w = 4 if 2 * math.pi * R > .95 and n % 4 == 0 else 2; fin = lambda p: p @ rot.T + np.array(at)
    for a, b in parts or [(-L / 2, L / 2)]:
        k = max(1, round((b - a) / seg)); du = max(.25, round((b - a) / k / lens * 4) / 4); X = np.linspace(a, b, k + 1); wob = 1 + r.uniform(-rough * .5, rough * .5, (k + 1, n)); wob = np.hstack([wob, wob[:, :1]]) if parts is None else np.ones((k + 1, n + 1)); q = rad(X)[:, None] * jr[None] * wob; P = ctr(X)[:, None] + np.stack([q * 0, q * np.sin(th)[None], q * np.cos(th)[None]], -1); N = np.broadcast_to(np.stack([th * 0, np.sin(th), np.cos(th)], -1), P.shape); U = uv(np.broadcast_to(np.arange(k + 1)[:, None] * du + u0, q.shape), np.broadcast_to(th[None] / (2 * np.pi) * w + v0, q.shape), BARK); P, N = fin(P.reshape(-1, 3)), N.reshape(-1, 3) @ rot.T; sh = P.shape[0]; g.grid(P.reshape(k + 1, n + 1, 3), N.reshape(k + 1, n + 1, 3), U, tint(P, N).reshape(k + 1, n + 1, 3))
        ends = [(X[0], -1, q[0]), (X[-1], 1, q[-1])]
        if parts is None: use = ends
        else: use = [ends[0]] if a <= -L / 2 + 1e-6 else []; use += [ends[1]] if b >= L / 2 - 1e-6 else []
        for x, sg, qq in use: t = th[:-1]; tw = r.uniform(0, 6.28); P = np.vstack([ctr(np.array([x])), ctr(np.full(n, x)) + np.stack([t * 0, qq[:-1] * np.sin(t), qq[:-1] * np.cos(t)], -1)]); P = fin(P); N = np.tile(np.array((sg, 0, 0.)) @ rot.T, (n + 1, 1)); kk = r.randint(4); U = np.vstack([disc(kk, 0, 0)[None], disc(kk, np.cos(t + tw), np.sin(t + tw))]); g.add(P, N, U, tint(P, N), [(0, i + 1, (i + 1) % n + 1) for i in range(n)])
def base(P): P[:, 1] -= P[:, 1].min(); P[:, 0] -= (P[:, 0].min() + P[:, 0].max()) / 2; P[:, 2] -= (P[:, 2].min() + P[:, 2].max()) / 2; return P
def wood():
    textures("sheet-wood", woodsheet(), 512, 256, 256); sh = "sheet-wood"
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
    top = max(i[3] for i in info)
    for i, (x, yy, R, row) in enumerate(info):
        L = .74 + r.uniform(-.05, .05); z = r.uniform(-.03, .03); open_ = row == top or abs(x) > W / 2 - .12; k = r.uniform(.62, 1.) * (.70 + .30 * min(1, row / .5)); hue = np.array((1, r.uniform(.92, 1.), r.uniform(.84, 1.)))
        def tint(P, N, k=k, hue=hue, L=L, z=z, open_=open_): d = np.clip((L / 2 - np.abs(P[:, 2] - z)) / .10, 0, 1); return (k * hue)[None] * (1 - (0 if open_ else .72) * d)[:, None] * (.6 + .4 * step(N[:, 1], -1, .2) if open_ else np.ones(len(P)))[:, None]
        stick(g, L, R, 100 + i, n=10 if open_ else 8, seg=.40, at=(x, yy, z), rot=Rz, parts=None if open_ else [(-L / 2, -L / 2 + .10), (L / 2 - .10, L / 2)], tint=tint)
    b = np.array([(sx * W * .46, sy, sz * .26) for sx in (-1, 1) for sy in (.02, y * .80) for sz in (-1, 1)], F)      # тёмная сердцевина вместо невидимых середин
    for ax in range(3):
        for sg in (-1, 1): q = b[np.sign(b[:, ax] - b[:, ax].mean()) == sg]; g.add(q, np.tile(np.eye(3)[ax] * sg, (4, 1)), uv(q[:, 0] * .6, q[:, 1] * .8, BARK), np.ones((4, 3)) * .10, [(0, 1, 3), (0, 3, 2)])
    P, N, U, C, I = g.out(); mesh("logpile", sh, base(P), N, U, C, I)
    # полено в руку: четвертина с корой дугой и двумя сколами
    g = Geo(); L = .43; R = .078; ap = np.array((-.03, -.012)); t = np.linspace(-1.05, 1., 9); arc = np.stack([ap[0] + R * np.cos(t), ap[1] + R * np.sin(t)], 1); s1 = arc[-1] + (ap - arc[-1]) * np.linspace(0, 1, 4)[:, None]; s2 = ap + (arc[0] - ap) * np.linspace(0, 1, 4)[:, None]; X = np.linspace(-L / 2, L / 2, 9); mid = np.vstack([arc, s1, s2]).mean(0)
    for part, (c, reg, v0, v1) in enumerate(((arc, BARK, 0., .62), (s1, SPLIT, 0., .5), (s2, SPLIT, .5, 1.))):
        d = np.gradient(c, axis=0); nr = np.stack([d[:, 1], -d[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1)[:, None]; nr *= np.sign(((c - mid) * nr).sum(1)).mean().round() or 1; P = np.stack([np.repeat(X, len(c)), np.tile(c[:, 0], len(X)), np.tile(c[:, 1], len(X))], 1); q = noise(P.astype(F) * np.array((6, 22, 22), F), 1., 3, 2) * .009; P[:, 1] += q + np.sin(P[:, 0] * 5 + 1) * .004; N = np.stack([P[:, 0] * 0, np.tile(nr[:, 0], len(X)), np.tile(nr[:, 1], len(X))], 1); vv = np.linspace(v0, v1, len(c)); U = uv(np.repeat((X + L / 2) / L * .98 + .01, len(c)), np.tile(vv, len(X)), reg); sh_ = (len(X), len(c)); C = np.ones((len(P), 3)) * (.92 if part else .88); g.grid(P.reshape(*sh_, 3), N.reshape(*sh_, 3), U.reshape(*sh_, 2), C.reshape(*sh_, 3))
    for x, sg in ((X[0], -1), (X[-1], 1)):
        c = np.vstack([arc, s1[1:], s2[1:-1]]); P = np.stack([np.full(len(c), x), c[:, 0], c[:, 1]], 1); q = noise(P.astype(F) * np.array((6, 22, 22), F), 1., 3, 2) * .009; P[:, 1] += q + np.sin(P[:, 0] * 5 + 1) * .004; rel = (c - ap) / R; k = len(arc) + 2; I = [(k, i, (i + 1) % len(c)) for i in range(len(c)) if i != k and (i + 1) % len(c) != k]; g.add(P, np.tile((sg, 0., 0.), (len(c), 1)), disc(1 + sg, rel[:, 0] * .99, rel[:, 1] * .99), np.ones((len(c), 3)) * .95, I)
    P, N, U, C, I = g.out(); P[:, 1] -= P[:, 1].min(); P[:, [0, 2]] *= -1; N[:, [0, 2]] *= -1; mesh("wood", sh, P, N, U, C, I)
# ---------- чемоданы ----------
def cases():
    P, N, U, ix, I = read("out/raw/suitcase.glb"); tone = np.array(((.17, .10, .055), (.085, .095, .075), (.16, .04, .035), (.075, .07, .07)), F); size = (1., .74, .86, .92); top = tone.max(0); col = I["color"]; metal = np.asarray(im(I["orm"]).resize(col.shape[1::-1], Image.BILINEAR), F)[..., 2] / 255; k = 1 - step(metal, .25, .6); col = col * (1 + (top / tone[0] - 1) * k[..., None]); textures("sheet-case", dict(color=im(col), normal=im(I["normal"]), orm=im(I["orm"])), 512, 256, 256)
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components; T = ix.reshape(-1, 3); key = np.unique(np.round(P * 5000).astype(int), axis=0, return_inverse=True)[1].ravel(); e = key[T]; m = key.max() + 1; lab = connected_components(coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 2]])), (m, m)), False)[1][e[:, 0]]; uc = U[T].mean(1); px = np.clip((uc * metal.shape[0]).astype(int), 0, metal.shape[0] - 1); mt = metal[px[:, 1], px[:, 0]]; w = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1); part = np.bincount(lab, mt * w) / np.maximum(1e-12, np.bincount(lab, w)); mv = np.zeros(len(P)); mv[T.ravel()] = np.repeat(part[lab] > .4, 3); print("[чемодан] кусков", len(part), "металл", int((part > .4).sum()))
    for i in range(4): c = 1 - (1 - (tone[i] / top) ** 2.2) * (1., .66, .84, .72)[i]; n = noise((P + i * 3.3).astype(F), 5., 7 + i, 3); d = np.clip(1 - .55 * step(n, .02, .4), 0, 1); C = np.where(mv[:, None] > .5, 1., c[None] * d[:, None]); mesh("suitcase" + (f"-{i}" if i else ""), "sheet-case", P * size[i], N, U, C, T)
# ---------- ящики ----------
def crates():
    A = [read(f"out/raw/{n}.glb") for n in ("crate", "crate-1")]; textures("sheet-crate", {k: im(np.hstack([a[4][k] if a[4][k].shape[0] == A[0][4][k].shape[0] else np.asarray(im(a[4][k]).resize(A[0][4][k].shape[1::-1], Image.LANCZOS), F) / 255 for a in A])) for k in ("color", "normal", "orm")}, 768, 384, 256)
    for i, (n, (P, N, U, ix, _)) in enumerate(zip(("crate", "crate-1"), A)): U = U.copy(); U[:, 0] = U[:, 0] / 2 + i * .5; mesh(n, "sheet-crate", P, N, U, None, ix.reshape(-1, 3))
if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for n in sys.argv[1:] or ("wood", "cases", "crates"): globals()[n]()
