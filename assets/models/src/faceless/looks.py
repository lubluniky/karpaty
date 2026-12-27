"""Варианты безбилетника на том же листе: двигаем вершины готовой модели, добавляем платок, кепку, чемодан, красим по вершинам. Карт и клипов в файле нет: json "share": "faceless".
    python looks.py [1 2 3]    после man.py (берёт его запечённое). -> out/faceless-1.glb женщина в платке, -2 старик с чемоданом, -3 высокий"""
import os, sys, json, pickle, struct, subprocess, numpy as np
from PIL import Image; from scipy.spatial import cKDTree; from scipy.ndimage import distance_transform_cdt
from kit.model import Model, _raster; from kit.anim import qrot, qinv, qmul; from people import rig as RG, moves
B = pickle.load(open("/tmp/stage-people/faceless-bake.pkl", "rb")); at, tip = pickle.load(open("/tmp/stage-people/faceless-rig.pkl", "rb")); R = RG.human(extra=RG.COAT, at=at, tip=tip); I = R.names.index; step = RG.step
from faceless import near; q = near.finer(*(B[k] for k in ("V", "N", "UV", "FA", "PID")), *B["jw"], [n for n, _ in B["lod"]], R.names); [B.__setitem__(k, x.astype(np.asarray(B[k]).dtype)) for k, x in zip(("V", "N", "UV", "FA", "PID"), q)]; B["jw"] = tuple(x.astype(y.dtype) for x, y in zip(q[5:], B["jw"]))
NM = [n for n, _ in B["lod"]]; V0, UV0, FA0, PID0 = B["V"].astype(float), B["UV"].astype(float), B["FA"], np.asarray(B["PID"]); J0, W0 = B["jw"]; pv = np.zeros(len(V0), int)
for i in range(len(NM)): pv[np.unique(FA0[PID0 == i])] = i
part = lambda *n: np.isin(pv, [NM.index(k) for k in n]); D = np.zeros((len(V0), len(R.names))); [np.add.at(D, (np.arange(len(V0)), J0[:, k]), W0[:, k]) for k in range(4)]
def patch(S=512):
    """Самый большой чистый квадрат сукна на листе: туда кладём развёртку новых вещей."""
    tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(UV0, FA0, S, 0., tri, bar); y = V0[FA0][..., 1].mean(1); ok = (tri >= 0) & (PID0[tri] == NM.index("coat")) & (y[tri] > .70); d = distance_transform_cdt(np.pad(ok, 1), "chessboard")[1:-1, 1:-1]; j, i = np.unravel_index(d.argmax(), d.shape); r = (d.max() - 2) / S; print("сукно на листе", round(i / S, 3), round(j / S, 3), "±%.3f" % r); return np.array([i / S, j / S]), r
PC, PR = patch(); lay = lambda st: PC + (np.clip(np.asarray(st, float), 0, 1) * 2 - 1) * PR
def grid(P, closed=False):
    """Сетка (n, m, 3) -> точки, треугольники, развёртка."""
    n, m = P.shape[:2]; i, j = np.meshgrid(np.arange(n - 1), np.arange(m - (not closed)), indexing="ij"); a = i * m + j; b = i * m + (j + 1) % m; c = a + m; d = b + m; f = np.concatenate([np.stack([a, b, d], -1).reshape(-1, 3), np.stack([a, d, c], -1).reshape(-1, 3)]); s, t = np.meshgrid(np.linspace(0, 1, n), 1 - np.abs(np.linspace(-1, 1, m)) if closed else np.linspace(0, 1, m), indexing="ij"); return P.reshape(-1, 3), f, lay(np.stack([t, s], -1).reshape(-1, 2))
def normals(v, f):
    u, i = np.unique(np.round(v, 5), axis=0, return_inverse=True); i = i.reshape(-1); g = i[f]; c = np.cross(u[g[:, 1]] - u[g[:, 0]], u[g[:, 2]] - u[g[:, 0]]); n = np.zeros_like(u); [np.add.at(n, g[:, k], c) for k in range(3)]; n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; return n[i]
hd = V0[part("head")]; top = hd[:, 1].max(); eye = np.array([0, top - .118, 0]); C = np.array([0, top - .105, hd[hd[:, 1] > top - .2][:, 2].mean()]); face = hd[(np.abs(hd[:, 1] - eye[1]) < .02)][:, 2].max(); hu = hd - C; hr = np.linalg.norm(hu, axis=1); ht = cKDTree(hu / hr[:, None])
def rad(d, k=14): q, j = ht.query(d / np.linalg.norm(d, axis=-1, keepdims=True), k); return np.maximum(hr[j].mean(-1), hr[j].max(-1) - .004)
def shawl():
    """Платок: от края вокруг лица к затылку, концы завязаны под подбородком."""
    nb, na = 40, 11; b = np.arange(nb) / nb * 2 * np.pi; ax = np.array([0, -.10, 1.]); ax /= np.linalg.norm(ax); up = np.cross(ax, [1, 0, 0]); up = up * np.sign(up[1]); c, s = np.cos(b), np.sin(b); a0 = np.radians(np.where(c > 0, 60 - 14 * c ** 2, 60 + 12 * c ** 2)); P = []
    for i in range(na):
        k = max(0, i - 1) / (na - 2); a = a0 + (np.pi - a0) * k ** .9; d = np.cos(a)[:, None] * ax + np.sin(a)[:, None] * (c[:, None] * up + s[:, None] * np.array([1., 0, 0])); low = np.clip(-d[:, 1] - .25, 0, 1); r = np.minimum(rad(d), .150) + (.002 if i == 0 else .011 + .006 * np.sin(np.pi * k)) + .020 * low * np.sin(np.pi * min(1, k * 1.4)) + .0035 * np.sin(b * 9 + 3 * k) * np.sin(np.pi * k) * (.3 + low); P.append(C + d * r[:, None])
    P = np.array(P); chin = P[1][np.argmin(P[1][:, 1])] + [0, -.004, .006]; o = [grid(P, True)]
    for x in (-1, 1): t = np.linspace(0, 1, 6); q = np.arange(8) / 8 * 2 * np.pi; o.append(grid(np.array([chin + [x * (.006 + .034 * k), -.012 - .085 * k, .010 - .012 * k] + np.stack([np.cos(q) * (.010 + .018 * np.sin(np.pi * min(k * 1.15, 1))), 0 * q, np.sin(q) * .006 * (1.3 - k)], 1) for k in t]), True))
    q = np.arange(8) / 8 * 2 * np.pi; o.append(grid(np.array([chin + [0, y, .008] + np.stack([np.cos(q) * r, 0 * q, np.sin(q) * r * .8], 1) for y, r in ((.012, .002), (.009, .013), (-.002, .017), (-.013, .013), (-.017, .002))]), True)); return o
def kepka():
    """Кепка: мягкий блин с козырьком, сдвинута на лоб."""
    n = 32; q = np.arange(n) / n * 2 * np.pi; y0 = eye[1] + .040; s = hd[np.abs(hd[:, 1] - y0) < .02]; c = (s.min(0) + s.max(0)) / 2; r = (s.max(0) - s.min(0)) / 2; fr = np.cos(q); tilt = lambda p: p + np.stack([0 * p[:, 0], (p[:, 2] - c[2]) * -.16, 0 * p[:, 0]], 1)
    P = np.array([tilt(np.stack([c[0] + np.sin(q) * (r[0] + a), np.full(n, y0 + y) + yf * fr, c[2] + np.cos(q) * (r[2] + a) + zf], 1)) for y, a, yf, zf in ((.004, .001, 0, 0), (0, .006, 0, 0), (.024, .008, 0, 0), (.034, .026, -.006, .004), (.048, .034, -.010, .008), (.062, .022, -.014, .008), (.071, -.018, -.012, .004), (.074, -.060, -.004, 0), (.074, -.088, 0, 0))])
    t = np.linspace(-1.05, 1.05, 13); L = .050 * np.cos(t / 1.05 * np.pi / 2) ** .6; vz = lambda k, dy: tilt(np.stack([c[0] + np.sin(t) * (r[0] + .006), y0 + .008 - k * L * .30 + dy, c[2] + np.cos(t) * (r[2] + .005) + k * L], 1)); return [grid(P, True), grid(np.array([vz(0, 0), vz(.5, .002), vz(1, 0), vz(1, -.004), vz(.5, -.003), vz(0, -.005)]))]
def case(hand="hand_r"):
    """Фибровый чемодан: ставим его ровно в руке стоящего и возвращаем в позу покоя кисти."""
    p = moves.idle(R)(0); G = R.fk(p); q, o = G[hand]; g = G["fingers_r"][1]; w, h, d, e = .43, .30, .135, .018; m = np.array([g[0] - .02, g[1] - .058 - h / 2, g[2] + .0]); O = []
    sec = np.array([(-d / 2 + e, -h / 2), (d / 2 - e, -h / 2), (d / 2, -h / 2 + e), (d / 2, h / 2 - e), (d / 2 - e, h / 2), (-d / 2 + e, h / 2), (-d / 2, h / 2 - e), (-d / 2, -h / 2 + e)]); L = [(-w / 2, .0), (-w / 2, .86), (-w / 2 + e, 1), (-w / 2 + .055, 1), (-w / 2 + .056, 1), (w / 2 - .056, 1), (w / 2 - .055, 1), (w / 2 - e, 1), (w / 2, .86), (w / 2, .0)]
    P = np.array([np.stack([sec[:, 0] * k, sec[:, 1] * k, np.full(8, z)], 1) for z, k in L]); col = np.array([.62 if abs(z) > w / 2 - .0555 else 1. for z, _ in L]); O.append((*grid(P, True), np.repeat(col, 8)))
    a = np.linspace(0, np.pi, 7); c = np.arange(5) / 5 * 2 * np.pi; H = np.array([np.stack([np.cos(c) * .009, h / 2 + .052 * np.sin(k) ** .6 + np.sin(c) * .007, np.full(5, -np.cos(k) * .058)], 1) for k in a]); O.append((*grid(H, True), np.full(35, .45)))
    return [(np.array([qrot(qinv(q), x + m - o) for x in v]) + R.pos[hand], f, uv, t) for v, f, uv, t in O]
def waist(v, sx, sz, dz=0.):
    """Обхват туловища по высоте; рукава едут вместе с плечом, но не толстеют."""
    y = v[:, 1]; k = np.interp(y, *zip(*sx)); kz = np.interp(y, *zip(*sz)); arm = D[:, [I(f"{a}_{s}") for a in ("upperarm", "forearm", "hand", "fingers", "thumb") for s in "lr"]].sum(1); body = part("coat", "buttons", "legs") if "legs" in NM else part("coat", "buttons"); m = body * (1 - np.clip(arm * 1.6, 0, 1)); o = v.copy(); o[:, 0] += v[:, 0] * (k - 1) * m; o[:, 2] += ((v[:, 2] - .0) * (kz - 1) + dz * np.exp(-((y - 1.10) / .16) ** 2) * (v[:, 2] > 0) * step(v[:, 2], .02, .10)) * m; return o
def limb(v, names, a, b, k):
    """Утоньшить часть вокруг оси кости."""
    m = part(*names); p, q = R.pos[a], R.pos.get(b, tip.get(b)); e = q - p; t = ((v - p) @ e) / (e @ e); c = p + t[:, None] * e; o = v.copy(); o[m] = (c + (v - c) * k)[m]; return o
def hem(v, y1, top=.93):
    m = part("coat") & (v[:, 1] < top) & (D[:, [I(n) for n in R.names if n.startswith("coat")]].sum(1) > .25); y0 = v[part("coat")][:, 1].min(); assert y0 > .3, f"низ пальто на {y0:.3f} м: в сетке лишние точки"; o = v.copy(); t = (top - v[m, 1]) / (top - y0); o[m, 1] = top - t * (top - y1); return o
CLOTH = ("coat", "collar"); T = lambda **k: k
def look(n):
    v = V0.copy(); c = RG.shade([q for q, _ in B["lod"]], FA0, PID0, len(v), V0).astype(float); add = []; tint = lambda names, rgb: c.__setitem__(part(*names), c[part(*names)] * rgb)
    if n == 1:      # женщина в платке: уже в плечах, пальто длиннее, ноги тонкие
        v = waist(v, ((.3, 1.14), (.85, 1.07), (.98, 1.03), (1.14, .84), (1.30, .92), (1.45, .92)), ((.3, 1.12), (.95, 1.05), (1.14, .84), (1.32, 1.04), (1.45, .95))); v = hem(v, .36)
        for s in "lr": v = limb(v, (f"leg_{s}",), f"calf_{s}", f"foot_{s}", .74); v = limb(v, (f"hand_{s}",), f"forearm_{s}", f"hand_{s}", .88)
        sh = part("shoes"); [v.__setitem__((sh & (np.sign(V0[:, 0]) == x)), (V0[sh & (np.sign(V0[:, 0]) == x)] - R.pos[f"foot_{s}"] * [1, 0, 1]) * [.84, .92, .90] + R.pos[f"foot_{s}"] * [1, 0, 1]) for s, x in (("l", 1), ("r", -1))]
        tint(CLOTH, (.80, .62, .60)); tint(("scarf",), (.5, .45, .45)); add = [("shawl", g, "head", (1., .93, .80)) for g in shawl()]; u = V0 - C; u /= np.linalg.norm(u, axis=1)[:, None]; back = part("head") & (u @ np.array([0, -.0995, .995]) < np.cos(np.radians(84))) & (V0[:, 1] > C[1] - .085); return v, c, add, T(scale=.925, look="женщина в платке", hide=back)      # затылок под платком не виден
    if n == 2:      # старик: живот, кепка, чемодан
        v = waist(v, ((.4, 1.06), (.95, 1.10), (1.12, 1.13), (1.32, 1.04), (1.45, 1.)), ((.4, 1.04), (.95, 1.10), (1.12, 1.14), (1.35, 1.02), (1.45, 1.)), dz=.045); tint(CLOTH, (.62, .55, .48)); add = [("kepka", g, "head", (.62, .60, .60)) for g in kepka()] + [("case", g[:3], "hand_r", np.array([1., .72, .46])[None] * g[3][:, None]) for g in case()]; return v, c, add, T(scale=.955, look="старик с чемоданом")
    v = waist(v, ((.4, .95), (.95, .93), (1.14, .86), (1.35, .92), (1.45, .97)), ((.4, .97), (.95, .95), (1.14, .86), (1.35, .92), (1.45, .97))); v = hem(v, .43); tint(CLOTH, (1., 1., 1.)); tint(("leg_l", "leg_r"), .8)
    for s in "lr": v = limb(v, (f"leg_{s}",), f"thigh_{s}", f"foot_{s}", .80)
    return v, c, [], T(scale=1.095, look="высокий без шапки")
def build(n):
    name = f"faceless-{n}"; M = Model(name, R); v, c, add, ex = look(n); parts = list(B["lod"]); V, UV, FA, PID, J, W, Cc = [v], [UV0], [FA0], [PID0], [J0], [W0], [c]; k = len(v)
    for nm, (p, f, uv), bone, col in add:
        if nm not in [q for q, _ in parts]: parts.append((nm, () if nm == "case" else (0, 1, 2)))
        i = [q for q, _ in parts].index(nm); o = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); f = f[:, ::-1] if ((p[f].mean(1) - p.mean(0)) * o).sum() < 0 else f; j = np.zeros((len(p), 4), J0.dtype); j[:, 0] = I(bone); w = np.zeros((len(p), 4), W0.dtype); w[:, 0] = 1; V.append(p); UV.append(uv); FA.append(f + k); PID.append(np.full(len(f), i)); J.append(j); W.append(w); Cc.append(np.broadcast_to(col, (len(p), 3))); k += len(p)
    M.V, M.UV, M.FA, M.PID = np.concatenate(V).astype(np.float32), np.concatenate(UV).astype(np.float32), np.concatenate(FA).astype(FA0.dtype), np.concatenate(PID).astype(PID0.dtype); M.S = B["S"]; same = np.zeros(len(M.V), bool); same[:len(v)] = np.abs(v - V0).max(1) < 1e-6; M.N = normals(M.V.astype(float), M.FA).astype(np.float32); d0 = normals(V0, FA0); q = np.concatenate([B["N"], M.N[len(v):]]); q[:len(v)] += (M.N[:len(v)] - d0) * ~same[:len(v), None]; M.N = (q / (np.linalg.norm(q, axis=1, keepdims=True) + 1e-9)).astype(np.float32)
    M.jw = (np.concatenate(J), np.concatenate(W)); M.weights = lambda: M.jw; M.parts = [type("L", (), dict(name=a, lod=l))() for a, l in parts]; g = Image.new("RGB", (4, 4), (128,) * 3); M.tex = dict(color=g, normal=g, orm=g); s = ex["scale"]; base = json.load(open("out/faceless.json")); M.extras = {"look": ex["look"], "height": round(1.77 * s, 2), "share": "faceless", "size": s, "pace": {a: round(x * s, 3) for a, x in base.get("pace", {}).items()}}
    hide = ex.pop("hide", None)
    if hide is not None: q = ~np.r_[hide, np.zeros(len(M.V) - len(hide), bool)][M.FA].all(1); print("под платком", int((~q).sum())); M.FA, M.PID = M.FA[q], M.PID[q]
    out = f"out/{name}.glb"; raw = out + ".raw"; M.save(raw + ".glb", lods=(.36, .10), raw=True); b = open(raw + ".glb", "rb").read(); L = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + L]); D_ = bytearray(b[28 + L:]); [D_.append(0) for _ in range(-len(D_) % 4)]; col = np.concatenate(Cc).astype(np.float32); o = len(D_); D_ += np.c_[col, RG.order([p.name for p in M.parts], M.FA, M.PID, len(col))].astype(np.float32).tobytes()
    j["bufferViews"].append({"buffer": 0, "byteOffset": o, "byteLength": len(D_) - o, "target": 34962}); j["accessors"].append({"bufferView": len(j["bufferViews"]) - 1, "componentType": 5126, "count": len(col), "type": "VEC4"}); [p["attributes"].__setitem__("COLOR_0", len(j["accessors"]) - 1) for m in j["meshes"] for p in m["primitives"]]; j["materials"] = [{"name": "faceless", "doubleSided": True}]
    if any(a == "case" for a, _ in parts):      # чемодан отдельной деталью: на четвереньках actor.ts его прячет
        ci = M.FA[M.PID == [a for a, _ in parts].index("case")].astype(np.uint32); o = len(D_); D_ += ci.tobytes(); j["bufferViews"].append({"buffer": 0, "byteOffset": o, "byteLength": ci.nbytes, "target": 34963}); j["accessors"].append({"bufferView": len(j["bufferViews"]) - 1, "componentType": 5125, "count": ci.size, "type": "SCALAR"}); j["meshes"].append({"name": "case", "primitives": [{"attributes": dict(j["meshes"][0]["primitives"][0]["attributes"]), "indices": len(j["accessors"]) - 1, "material": 0}]}); j["nodes"].append({"name": "case", "mesh": len(j["meshes"]) - 1, "skin": 0}); j["scenes"][0]["nodes"].append(len(j["nodes"]) - 1)
    [j.pop(a, None) for a in ("textures", "images", "samplers", "animations")]; j["buffers"] = [{"byteLength": len(D_)}]
    t = json.dumps(j).encode(); t += b" " * (-len(t) % 4); open(raw + ".glb", "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(t) + len(D_)) + struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(D_), 0x4E4942) + bytes(D_))
    q = subprocess.run([os.environ["KIT"] + "/gltfpack", "-i", raw + ".glb", "-o", out, "-kn", "-km", "-ke", "-kv", "-cc", "-vtf", "-vn", "8", "-vp", "13"], capture_output=True, text=True); print(q.stdout[-300:], q.stderr[-500:]); q.returncode and sys.exit("gltfpack"); info = json.load(open(raw + ".json")); info.update(M.extras); json.dump(info, open(out[:-4] + ".json", "w"), ensure_ascii=False, indent=1); os.remove(raw + ".glb"); os.remove(raw + ".json"); print(out, "%.0f КБ" % (os.path.getsize(out) / 1e3), info.get("tris"), ex)
    pickle.dump({"V": M.V, "FA": M.FA, "UV": M.UV, "jw": M.jw, "tex": B["tex"], "C": col, "lod": parts, "PID": M.PID, "scale": s}, open(f"/tmp/stage-people/{name}-bake.pkl", "wb")); pickle.dump((at, tip), open(f"/tmp/stage-people/{name}-rig.pkl", "wb"))
for n in [int(a) for a in sys.argv[1:]] or [1, 2, 3]: build(n)
