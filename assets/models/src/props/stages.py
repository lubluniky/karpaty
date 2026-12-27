"""Щит на окно по стадиям, без новой запечки: python assets/models/src/props/stages.py (нужен out/raw/shutter.glb от world.py shutter).
Из готовой сетки доски разъезжаются по узлам: lvl.33 одна доска, lvl.67 вторая, lvl.100 остальное с поперечинами. whole и broken остаются, как были. worn — побитый: две доски целые, две обломаны. Поперечины с крайними досками (второй lvl.100, вне whole) нужны всем троим.
setLevel(.33) — одна доска, .67 — две, 1 (так и по умолчанию) — готовый щит. Гвозди — маленькие сетки с того же листа: в запечённой картинке они терялись."""
import json, math, os, struct, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import repack
F = np.float32; RAW = "out/raw/shutter.glb"; b = open(RAW, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); B = bytearray(b[28 + n:])
def acc(i): a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; w = dict(SCALAR=1, VEC2=2, VEC3=3)[a["type"]]; return np.frombuffer(bytes(B), {5126: F, 5123: np.uint16, 5125: np.uint32}[a["componentType"]], a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w).copy()
def geo(name): p = next(m for m in g["meshes"] if m["name"] == name)["primitives"][0]; t = p["attributes"]; return acc(t["POSITION"]), acc(t["NORMAL"]), acc(t["TEXCOORD_0"]), acc(p["indices"]).reshape(-1, 3).astype(int)
def boards(P, I):
    """Куски по общим точкам: список наборов треугольников, слева направо."""
    k = np.unique(np.round(P * 20000).astype(int), axis=0, return_inverse=True)[1].ravel(); lab = np.arange(k.max() + 1)
    while True:
        t = lab[k[I]]; m = t.min(1); q = lab.copy(); [np.minimum.at(q, k[I[:, j]], m) for j in range(3)]
        if (q == lab).all(): break
        lab = q
    r = lab[k[I[:, 0]]]; return sorted((I[r == x] for x in np.unique(r)), key=lambda t: P[t.ravel()][:, 0].mean())
def cut(G, I): u, i = np.unique(I, return_inverse=True); return *(a[u] for a in G[:3]), i.reshape(-1, 3)
def join(*L): o = [np.concatenate([l[j] for l in L]) for j in range(3)]; c = np.cumsum([0] + [len(l[0]) for l in L]); return *o, np.concatenate([l[3] + k for l, k in zip(L, c)])
def spot(G, x, y):
    """Точка листа под шляпкой гвоздя на поперечине, что смотрит в салон."""
    P, N, U, I = G
    for t in I[N[I].mean(1)[:, 2] > .7]:
        a, c, d = P[t][:, :2]; w = np.linalg.solve(np.array([[*a, 1], [*c, 1], [*d, 1]]).T, (x, y, 1))
        if (w > -1e-4).all() and P[t][:, 2].mean() > .04: return w @ U[t]
    raise SystemExit("гвоздь не нашёлся")
def nail(x, y, z, uv, r=.0085, h=.0050, k=6):
    """Шляпка гвоздя: шесть граней куполом, нормали врозь, поэтому блестит как круглая."""
    a = np.arange(k) * 2 * np.pi / k + .3; P = np.concatenate([np.stack([x + r * np.cos(a), y + r * np.sin(a), np.full(k, z - .0005)], 1), [(x, y, z + h)]]); N = np.concatenate([np.stack([np.cos(a), np.sin(a), a * 0 + .6], 1), [(0, 0, 1)]]); N /= np.linalg.norm(N, axis=1)[:, None]
    return P.astype(F), N.astype(F), np.tile(np.asarray(uv, F), (k + 1, 1)), np.array([(i, (i + 1) % k, k) for i in range(k)])
base, whole, broken, chips = geo("shutter"), geo("whole"), geo("broken"), geo("worn"); mid = boards(whole[0], whole[3]); print("досок в середине", len(mid)); assert len(mid) == 4
one, two = cut(whole, mid[1]), cut(whole, mid[3]); rest = join(cut(whole, mid[0]), cut(whole, mid[2])); worn = join(cut(whole, mid[0]), cut(whole, mid[3]), chips)      # крайние уходят за штору, поэтому первыми встают средние
from PIL import Image; import io
im = g["images"][0]; v = g["bufferViews"][im["bufferView"]]; A = np.asarray(Image.open(io.BytesIO(bytes(B[v["byteOffset"]:v["byteOffset"] + v["byteLength"]]))).convert("L"), F); im = g["images"][2]; v = g["bufferViews"][im["bufferView"]]; M = np.asarray(Image.open(io.BytesIO(bytes(B[v["byteOffset"]:v["byteOffset"] + v["byteLength"]]))).convert("RGB"), F)[..., 2]
best = (-1, None)
for x in np.arange(-.43, .43, .004):
    for y in (.298, .242, -.252, -.308):
        try: w = spot(base, x, y)
        except SystemExit: continue
        s = M[int(w[1] * M.shape[0]) % M.shape[0], int(w[0] * M.shape[1]) % M.shape[1]]; best = max(best, (float(s), tuple(w)), key=lambda e: e[0])
uv = best[1]; print("металл под гвоздём", best[0], uv)
def nailed(G):
    """Гвозди в раму: по два у каждого конца доски, который на неё ложится. Обломок без конца на раме гвоздя там не получает."""
    out = [G]
    for t in boards(G[0], G[3]):
        P = G[0][np.unique(t)]; x = (P[:, 0].min() + P[:, 0].max()) / 2; hung = P[:, 2].max() > .060; z = P[:, 2].max()
        if hung: out.append(nail(.045, .275, z, uv, .0095)); continue      # отвисшая доска: один гвоздь в верхней поперечине
        out += [nail(x + k * .034, s * .425, z, uv) for s in (-1, 1) if s * P[:, 1].max() > .40 or s * P[:, 1].min() > .40 for k in (-1, 1)]
    return join(*out)
def barred(G):
    """Крайние доски в раму и все шесть досок к двум поперечинам."""
    side = [t for t in boards(G[0], G[3]) if np.ptp(G[0][np.unique(t)][:, 0]) < .3]; bars = [cut(G, t) for t in boards(G[0], G[3]) if np.ptp(G[0][np.unique(t)][:, 0]) > .3]; assert len(side) == 2 and len(bars) == 2, (len(side), len(bars)); r = np.random.RandomState(7)
    return join(*bars, *(nailed(cut(G, t)) for t in side), *(nail(x + r.uniform(-.014, .014) + k * .022, y + k * .024, .049, uv) for y in (.27, -.28) for x in (-.40, -.2425, -.0825, .075, .24, .40) for k in (-1, 1)))
def put(a, kind, comp, **k):
    while len(B) % 4: B.append(0)
    g["bufferViews"].append(dict(buffer=0, byteOffset=len(B), byteLength=a.nbytes)); B.extend(a.tobytes()); g["accessors"].append(dict(bufferView=len(g["bufferViews"]) - 1, componentType=comp, count=len(a), type=kind, **k)); return len(g["accessors"]) - 1
def mesh(name, G): P, N, U, I = G; g["meshes"].append(dict(name=name, primitives=[dict(attributes=dict(POSITION=put(P.astype(F), "VEC3", 5126, min=P.min(0).tolist(), max=P.max(0).tolist()), NORMAL=put(N.astype(F), "VEC3", 5126), TEXCOORD_0=put(U.astype(F), "VEC2", 5126)), indices=put(I.astype(np.uint32).ravel(), "SCALAR", 5125), material=0)])); tri[name] = tri.get(name, 0) + len(I); return len(g["meshes"]) - 1
g["meshes"] = []; tri = {}; m = [mesh("broken", nailed(broken)), mesh("lvl.33", nailed(one)), mesh("lvl.67", nailed(two)), mesh("lvl.100", nailed(rest)), mesh("lvl.100", barred(base)), mesh("worn", nailed(worn))]
g["nodes"] = [dict(name="broken", mesh=m[0]), dict(name="lvl.33", mesh=m[1]), dict(name="lvl.67", mesh=m[2]), dict(name="lvl.100", mesh=m[3]), dict(name="whole", children=[1, 2, 3]), dict(name="lvl.100", mesh=m[4]), dict(name="shutter", children=[0, 4, 5, 7]), dict(name="worn", mesh=m[5])]; g["scenes"] = [dict(nodes=[6])]; g["scene"] = 0
while len(B) % 4: B.append(0)
g["buffers"] = [dict(byteLength=len(B))]; j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); open("out/raw/shutter-stages.glb", "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B))
f = "out/props/shutter.json"; J = json.load(open(f)); J["items"]["shutter"] |= dict(tris=sum(tri.values()), nodes=tri, stages=[.33, .67, 1]); json.dump(J, open(f, "w"), ensure_ascii=False, indent=1); repack.final("shutter", "out/raw/shutter-stages.glb")
