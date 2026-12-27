"""Контролер: запечь один раз, клипы и экспорт отдельно.
    python build.py bake [размер]    подробная модель -> лёгкая сетка, карты, порог рассыпания в альфе (кэш kontroler-bake.pkl)
    python build.py save             клипы + out/kontroler.glb из кэша, секунды"""
import os, sys, shutil, subprocess, struct, json; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips; from kontroler.hi import *; from kit.model import _raster; from scipy.ndimage import distance_transform_edt
CACHE = "/tmp/stage-people/kontroler-bake.pkl"
# часть: (треугольников, густота текстуры, вылет луча, уровни)
TR = {"coat": (3010, 1., .012), "lining": (190, .5, .010), "collar": (220, 1., .010), "buttons": (420, 1.4, .006, (0,)), "tabs": (28, 1.5, .005, (0, 1)), "badge": (150, 2.2, .004, (0,)), "head": (560, 1.9, .007), "band": (90, 1.2, .006), "scalp": (110, 1.3, .007), "crown": (400, 1.2, .010), "visor": (110, 1.3, .004), "hand_l": (620, 1.6, .005), "hand_r": (620, 1.6, .005), "cuffs": (180, 1., .008), "strap": (180, 1.2, .005), "bag": (240, 1.3, .010), "clasp": (12, 1.4, .005, (0, 1)), "leg_l": (50, .7, .010), "leg_r": (50, .7, .010), "shoes": (280, 1., .007), "punch": (230, 1.6, .004), "lever": (190, 1.6, .004)}
def near(o, W):
    t = cKDTree(verts(o)); return lambda v, f: W[t.query(v, 3)[1]].mean(1)
def reweigh(d, R, D):
    """Скелет и веса из подробной модели поверх старой запечки: сетка и карты те же."""
    d["rig"] = (R.names, R.par, R.pos, R.tail); J, O = (np.array(x) for x in d["jw"]); vp = np.zeros(len(d["V"]), int); vp[d["FA"].ravel()] = np.repeat(d["PID"], 3)
    for i, (n, _) in enumerate(d["lod"]):
        m = vp == i; o, W = D[n]; W = near(o, W)(d["V"][m].astype(float), None); q = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, q, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); q[w == 0] = 0; J[m], O[m] = q, w
    d["jw"] = (J, O)
def dissolve(M):
    """Альфа цвета: порог, при котором точка исчезает. Клочьями, края и подол раньше."""
    S = M.tex["color"].width; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(M.UV.astype(float), M.FA, S, 0., tri, bar); m = tri >= 0; f = M.FA[tri[m]]; q = (M.V[f] * bar[m][..., None]).sum(1).astype(np.float32); d = noise(q, 14, 4, 31) * .5 + .10 * noise(q, 110, 2, 32) + .06 * np.clip(q[:, 1], 0, 2); o = np.argsort(np.argsort(d)); a = np.zeros((S, S), np.float32); a[m] = .02 + .96 * o / len(o); i = distance_transform_edt(~m, return_distances=False, return_indices=True); M.tex["color"].putalpha(Image.fromarray((a[i[0], i[1]] * 255 + .5).astype(np.uint8)))
def shade(M):
    """Лицо под козырьком: затенение почти до нуля. В three оно гасит рассеянный свет вагона, но не луч фонаря: под лампой чернота, в упор — гладкая кожа."""
    S = M.tex["orm"].width; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(M.UV.astype(float), M.FA, S, 2., tri, bar); m = tri >= 0; t = tri[m]; q = (M.V[M.FA[t]] * bar[m][..., None]).sum(1); on = M.PID[t] == [p.name for p in M.parts].index("head"); c = q[on]; z0, z1 = c[:, 2].min(), c[:, 2].max(); k = np.clip((c[:, 2] - z0) / (z1 - z0) * 2.2 - .5, 0, 1); a = np.asarray(M.tex["orm"]).copy(); r = a[m]; r[on, 0] = (r[on, 0] * (1 - .92 * k)).astype(np.uint8); a[m] = r; M.tex["orm"] = Image.fromarray(a)
def dusk(M, lo=.45):
    """Кожа лица темнее: под лампой вагона уходит в черноту, а фонарь игрока в десятки раз ярче и вытягивает её обратно в гладкую кожу."""
    S = M.tex["color"].width; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(M.UV.astype(float), M.FA, S, 3., tri, bar); on = (tri >= 0) & np.isin(M.PID[np.maximum(tri, 0)], [i for i, p in enumerate(M.parts) if p.name in ("head", "scalp")]); a = np.asarray(M.tex["color"]).copy(); c = (a[on][:, :3] / 255.) ** 2.2; k = np.clip((c.mean(1) - .05) / .08, 0, 1)[:, None]; c *= 1 - k * (1 - lo); q = a[on]; q[:, :3] = (c ** (1 / 2.2) * 255 + .5).astype(np.uint8); a[on] = q; M.tex["color"] = Image.fromarray(a)
    for t in ("orm", "normal"):     # кожа и шарф без блика, рельеф лица почти гладкий
        T = M.tex[t].width; tri = np.full((T, T), -1, np.int64); bar = np.zeros((T, T, 3)); _raster(M.UV.astype(float), M.FA, T, 0., tri, bar); on = (tri >= 0) & np.isin(M.PID[np.maximum(tri, 0)], [i for i, p in enumerate(M.parts) if p.name in ("head", "scalp")]); a = np.asarray(M.tex[t].convert("RGB")).copy()
        if t == "orm": a[on, 1] = 250; a[on, 2] = 0
        else: a[on] = (a[on] * .35 + np.array([128, 128, 255]) * .65).astype(np.uint8)
        M.tex[t] = Image.fromarray(a)
def hem(M, top=1.55):
    """Пыль на подоле в запечке вышла почти белой под фонарём: низ в среднем светлее сукна в top раз, не больше."""
    S = M.tex["color"].width; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(M.UV.astype(float), M.FA, S, 3., tri, bar); on = (tri >= 0) & np.isin(M.PID[np.maximum(tri, 0)], [i for i, p in enumerate(M.parts) if p.name in ("coat", "lining")]); y = (M.V[M.FA[tri[on]], 1] * bar[on]).sum(1); a = np.asarray(M.tex["color"]).copy(); q = a[on]; c = (q[:, :3] / 255.) ** 2.2; m0, m1 = c[(y > .9) & (y < 1.5)].mean(0), c[y < .30].mean(0); k = m1 / (m0 * top * np.array([1.06, 1., .90])); print("подол: сукно", m0.round(4), "пыль", m1.round(4), "темнее в", k.round(2), flush=True); t = np.clip((.74 - y) / .40, 0, 1)[:, None]; q[:, :3] = np.clip(c / (1 + (k - 1) * t), 0, 1) ** (1 / 2.2) * 255 + .5; a[on] = q; M.tex["color"] = Image.fromarray(a)
def plug(M):
    """Заглушка в рукаве: при согнутой кисти сквозь манжету было видно вагон."""
    i = [p.name for p in M.parts].index("cuffs"); vi = np.unique(M.FA[M.PID == i]); ln = np.unique(M.FA[M.PID == [p.name for p in M.parts].index("coat")]); C = np.asarray(M.tex["color"]).astype(float)[..., :3].sum(2); S = C.shape[0]; px = np.clip((M.UV[ln] * S).astype(int), 0, S - 1); uv = M.UV[ln[np.argmin(C[px[:, 1], px[:, 0]])]]; J, W = M.jw
    for sd in "lr":
        b = M.rig.pos[f"hand_{sd}"]; d = b - M.rig.pos[f"forearm_{sd}"]; d = d / np.linalg.norm(d); e1 = np.cross(d, (0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); t = np.arange(10) / 10 * 2 * np.pi; v = b - d * .026 + (np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * e2) * .055; n0 = len(M.V); near_ = vi[np.argmin(np.linalg.norm(M.V[vi] - b, axis=1))]
        fa = np.array([(0, k, k + 1) for k in range(1, 9)]); fa = fa if np.cross(v[1] - v[0], v[2] - v[0]) @ d > 0 else fa[:, ::-1]
        M.V = np.concatenate([M.V, v.astype(M.V.dtype)]); M.N = np.concatenate([M.N, np.repeat(d[None], 10, 0).astype(M.N.dtype)]); M.UV = np.concatenate([M.UV, np.repeat(uv[None], 10, 0)]); J = np.concatenate([J, np.repeat(J[near_][None], 10, 0)]); W = np.concatenate([W, np.repeat(W[near_][None], 10, 0)]); M.FA = np.concatenate([M.FA, fa + n0]); M.PID = np.concatenate([M.PID, np.full(8, i)])
    M.jw = (J, W)
def bake(S):
    reset(); R, D = hi.make(); hi.save(R, D); M = Man("kontroler", R)
    for k, (n, dens, ext, *lod) in TR.items(): o, W = D[k]; M.add(P(k, o, n, near(o, W), dens, lod=lod[0] if lod else (0, 1, 2), ext=ext))
    M.build(S); dissolve(M); shade(M); d = pickle.load(open(CACHE, "rb")); d["tex"] = M.tex; d["rig"] = (R.names, R.par, R.pos, R.tail); pickle.dump(d, open(CACHE, "wb"))
def pack(M, path, lods, args="-tq color 8 -tq normal 10 -tq attrib 7", glow=0, dark=None):
    """Свой вызов gltfpack: у каждой карты своё качество, иначе файл не влезает в 2 МБ."""
    raw = f"/tmp/ks-{M.name}.glb"; M.save(raw, lods=lods, raw=True); K = os.environ.get("KIT", "/cache/kit") + "/gltfpack"; os.makedirs("out", exist_ok=True); j = json.load(open(raw[:-4] + ".json")); json.dump({**{k: v for k, v in j.items() if k != "clips"}, **M.extras, "clips": j["clips"]}, open(path[:-4] + ".json", "w"), ensure_ascii=False, indent=1)      # движок читает pace и light из json, а не из glb
    if dark is not None:            # тень в вершинах: альфа COLOR_0, 0 — лампы не достают. В карте затенения на швах были светлые полосы
        b = open(raw, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); B_ = bytearray(b[28 + n:]); c = np.full((len(M.V), 4), 255, np.uint8); c[:, 3] = np.clip((1 - dark) * 255, 0, 255); g["bufferViews"].append({"buffer": 0, "byteOffset": len(B_), "byteLength": c.nbytes, "target": 34962}); B_ += c.tobytes(); g["accessors"].append({"bufferView": len(g["bufferViews"]) - 1, "componentType": 5121, "normalized": True, "count": len(c), "type": "VEC4"}); [q["attributes"].__setitem__("COLOR_0", len(g["accessors"]) - 1) for m in g["meshes"] for q in m["primitives"]]; g["buffers"][0]["byteLength"] = len(B_); j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); open(raw, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B_)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B_), 0x4E4942) + bytes(B_))
    if glow:                        # самосвечение ярче единицы: огонь фонаря виден издалека
        b = open(raw, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); g["materials"][0].setdefault("extensions", {})["KHR_materials_emissive_strength"] = {"emissiveStrength": glow}; g["extensionsUsed"] = sorted({*g.get("extensionsUsed", []), "KHR_materials_emissive_strength"}); j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); r = b[20 + n:]; open(raw, "wb").write(struct.pack("<III", 0x46546C67, 2, 20 + len(j) + len(r)) + struct.pack("<II", len(j), 0x4E4F534A) + j + r)
    for n, a in [(path, args)] + [(f"out/try-{i}.glb", a) for i, a in enumerate(filter(None, os.environ.get("TRY", "").split(";")))]:
        r = subprocess.run([K, "-i", raw, "-o", n, *"-kn -km -ke -cc -vt 14 -vn 10 -tc -tj 8".split(), *a.split()], capture_output=True, text=True); print(n, a, os.path.getsize(n) if r.returncode == 0 else r.stderr[-400:], flush=True)
def save():
    d = pickle.load(open(CACHE, "rb")); reset(); reweigh(d, *hi.load()); nm, par, pos, tail = d.pop("rig"); R = Rig(); [R.bone(n, par[n], pos[n]) for n in nm]; R.tail = tail; M = Man("kontroler", R); M.parts = [type("L", (), dict(name=n, lod=l))() for n, l in d.pop("lod")]; M.__dict__.update(d); dusk(M, float(os.environ.get("DUSK", .45))); hem(M); plug(M); clips.add(M)
    M.extras = {"pace": {k: round(clips.PACE, 3) for k in ("walk", "leave", "pass", "pass_r")}, "stride": clips.STRIDE, "height": 2.5, "shade": 1, "dissolve": "color.a: пиксель исчезает, когда a < uDissolve"}; M.tex["normal"] = M.tex["normal"].resize((1024, 1024), Image.LANCZOS); M.tex["orm"] = M.tex["orm"].resize((512, 512), Image.LANCZOS); vp = np.zeros(len(M.V), int); vp[M.FA.ravel()] = np.repeat(M.PID, 3); hd = vp == [p.name for p in M.parts].index("head"); y = M.V[hd, 1]; dark = np.zeros(len(M.V)); dark[hd] = np.clip(((y - y.min()) / np.ptp(y) - .20) * 6, 0, 1); hd = vp == [p.name for p in M.parts].index("scalp"); y = M.V[hd, 1]; z = M.V[hd, 2]; dark[hd] = np.clip(1.1 - (y - y.min()) / .035, 0, 1) * (z > z.mean()); pack(M, "out/kontroler.glb", (.38, .12), dark=dark)
if __name__ == "__main__": bake(int(sys.argv[2]) if len(sys.argv) > 2 else 2048) if sys.argv[1] == "bake" else save()
