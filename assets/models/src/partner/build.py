"""Собрать человека по описанию who/<ключ>.py: python build.py КЛЮЧ [размер атласа]. Лёгкая сетка из тяжёлых частей, атлас, запечка (Cycles: точка поверхности, нормаль, затенение), цвет и мелкий рельеф по этим точкам, веса, экспорт.
Тяжёлые части лежат в кэше: cloth.py, things.py. Клипы — clips.py. Дальше paint.py и pack.py."""
import os, sys, numpy as np, bpy
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt
from scipy.spatial import cKDTree
from kit import bl; from kit.anim import *; from kit.model import _raster, normals, reduce; from kit.sdf import step, voro, F as F32; from kit._simplify import simplify
from partner import human, skin, hair, glb, src, who as people; from partner.cloth import D, noise, put, rim, dense, ARMS, G; from partner.mesh import tris, vnormals, take
WHO = sys.argv[1]; S = int(sys.argv[2]) if len(sys.argv) > 2 else 2048; bl.reset(); h = human.make(WHO); K = h.o["height"] / 1.75; P = h.rig.pos; hf = tris(h.faces); hn = vnormals(h.v, hf); male = h.o["male"]
O_ = h.o; TR = O_["tris"]; has = lambda n: O_["parts"].get(n) is not None; CLOTH = "jacket" if O_["legacy"] else "body"      # у шестерых куртка своего цвета и лежит в общем материале
class Part:
    def __init__(s, name, v, f, mat="body", dens=1., high=None, n=None, uv=None, W=None, grp=0): s.name, s.v, s.f, s.mat, s.dens, s.high, s.n, s.uv, s.W, s.grp = name, np.asarray(v, float), np.asarray(f), mat, dens, high, n, uv, W, grp
parts = []; Z = {}
def near(v, m, k=6):
    """Веса ближайших точек тела (только из маски m)."""
    ix = np.where(m)[0]; d, i = cKDTree(h.v[ix]).query(v, k=k, workers=8); w = 1 / (d + .004) ** 2; w /= w.sum(1)[:, None]; return {b: (a[ix][i] * w).sum(1) for b, a in h.W.items()}
def smooth(W, f, n=6, keep=.35, lock=None):
    from people import rig; W2 = rig.smooth(W, f, n, keep)
    if lock is not None: W2 = {b: np.where(lock, W[b], a) for b, a in W2.items()}
    return W2
def merge(W, a, b):
    W[b] = W.get(b, 0) + W.pop(a, 0); return W
def dec(v, f, n, prot=None, uv=None, fuv=None):
    """Упростить в Blender с защитой важных мест (prot 0..1). Возвращает (v, f) и углы развёртки, если просили."""
    o = put("tmp.dec", v, np.asarray(f)); me = o.data
    if uv is not None: l = me.uv_layers.new(name="u"); l.data.foreach_set("uv", uv[np.asarray(fuv)].ravel())
    m = o.modifiers.new("d", "DECIMATE"); m.ratio = n / len(f); m.use_collapse_triangulate = True
    if prot is not None:
        g = o.vertex_groups.new(name="p")
        for lv in range(1, 11): ix = np.where(np.round(prot * 10) == lv)[0]; g.add(ix.tolist(), lv / 10, "REPLACE") if len(ix) else None
        m.vertex_group = "p"; m.invert_vertex_group = True; m.vertex_group_factor = .5
    bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles(); w = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", w); w = w.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; q = np.empty(len(e.loop_triangles) * 3, np.int64); e.loop_triangles.foreach_get("vertices", q); u = None
    if uv is not None: lp = np.empty(len(q), np.int64); e.loop_triangles.foreach_get("loops", lp); a = np.empty(len(e.loops) * 2); e.uv_layers[0].data.foreach_get("uv", a); u = a.reshape(-1, 2)[lp].reshape(-1, 3, 2)
    bpy.data.objects.remove(o); return w, q.reshape(-1, 3), u
def lip(v, f, sel, dirn, depth, inset):
    """Загнуть край внутрь: толщина ткани. sel — какие краевые вершины."""
    e = [i for i in rim(f) if sel[i]]; r = {i: len(v) + k for k, i in enumerate(e)}; n = vnormals(v, f); w = np.array([v[i] - n[i] * inset + dirn(v[i]) * depth for i in e]); E = {}
    for t in f:
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): E[(a, b)] = E.get((a, b), 0) + 1
    q = [];
    for (a, b) in E:
        if (b, a) not in E and a in r and b in r: q += [(b, a, r[a]), (b, r[a], r[b])]
    return np.r_[v, w], np.array(q)
def snap(v, f, hv, hf, far=.03):
    """Край лёгкой сетки посадить на край тяжёлой: после упрощения манжеты, подол и ворот шли зубцами."""
    v = np.array(v, float); e = rim(np.asarray(f)); H_ = hv[rim(hf)]; d, i = cKDTree(H_).query(v[e]); k = d < far; v[e[k]] = H_[i[k]]; return v
def plug(f, most=9):
    """Заклеить мелкие дырки, которые оставляет упрощение: петли края не длиннее most рёбер."""
    E = {(a, b) for t in f for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}; nx = {a: b for a, b in E if (b, a) not in E}; new = []
    while nx:
        a = next(iter(nx)); L = [a]; b = nx.pop(a)
        while b != a and b in nx: L.append(b); b = nx.pop(b)
        if b == a and 3 <= len(L) <= most: new += [(L[0], L[i + 1], L[i]) for i in range(1, len(L) - 1)]
    if new: print("заклеено треугольников", len(new))
    return np.r_[np.asarray(f), np.array(new, np.asarray(f).dtype).reshape(-1, 3)]
load = lambda n: Z.setdefault(n, dict(np.load(f"{D}/{WHO}-{n}.npz")))
def high(n): q = load(n); return q["v"], q["f"]
# ---------- лёгкие сетки ----------
jk = load("jacket"); eyeC = (h.eye["l"][0] + h.eye["r"][0]) / 2; c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax)
isarm = sum(h.W[b] for b in ARMS)
# голова и шея: под шапкой и ниже ворота ничего нет
cut = O_["cut"]; Lb = (lambda p: np.full(len(p), -9.)) if cut is None else (lambda p: people.pick(cut)(h, p)) if isinstance(cut, str) else (lambda p: p[:, 1] - (eyeC[1] + cut[0] + (p[:, 2] - eyeC[2]) * cut[1])); face = np.array([(Lb(h.v[list(q)]).min() < .020) and (((h.v[list(q)] - c) @ ax).min() > (.026 if O_["legacy"] else .002) * K) and isarm[list(q)].max() < .3 for q in h.faces]); hv, hfq, hfu = h.v, [q for q, k in zip(h.faces, face) if k], [q for q, k in zip(h.fuv, face) if k]
o = put("tmp.h", hv, hfq); l = o.data.uv_layers.new(name="u"); l.data.foreach_set("uv", np.array([h.uv[i] for q in hfu for i in q]).ravel()); m = o.modifiers.new("s", "SUBSURF"); m.levels = 2; m.uv_smooth = "NONE" if hasattr(m, "uv_smooth") else m.uv_smooth; bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); HV = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", HV); HV = HV.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; e.calc_loop_triangles(); HF = np.empty(len(e.loop_triangles) * 3, np.int64); e.loop_triangles.foreach_get("vertices", HF); HL = np.empty(len(HF), np.int64); e.loop_triangles.foreach_get("loops", HL); a = np.empty(len(e.loops) * 2); e.uv_layers[0].data.foreach_get("uv", a); HU = a.reshape(-1, 2)[HL].reshape(-1, 3, 2); HF = HF.reshape(-1, 3); bpy.data.objects.remove(o)
mo = eyeC + [0, -.072 * K, .0]; g = lambda p, c, r: np.exp(-(((p - c) / r) ** 2).sum(1)); u = np.unique(np.concatenate([list(q) for q in hfq])); r = np.full(len(hv), -1); r[u] = np.arange(len(u)); vv = hv[u]; tf = np.array([(r[q[0]], r[q[i]], r[q[i + 1]]) for q in hfq for i in range(1, len(q) - 1)]); tu = np.array([(q[0], q[i], q[i + 1]) for q in hfu for i in range(1, len(q) - 1)])
from mathutils.bvhtree import BVHTree; bv = BVHTree.FromPolygons(h.v.tolist(), hf.tolist()); vn = hn[u]; ds = np.array([(0, 0, 1.), (.6, 0, .8), (-.6, 0, .8), (0, .6, .8), (0, -.6, .8), (.9, 0, .3), (-.9, 0, .3), (0, 0, -1.)]); vis = np.array([np.mean([bv.ray_cast((p + q * .0015).tolist(), d.tolist(), .12)[0] is None for d in ds if d @ q > .15] or [0]) for p, q in zip(vv, vn)]); vis = step(vis, .05, .35)
ear = sum(g(vv, np.array([sx * np.abs(h.v[h.W["head"] > .5][:, 0]).max() * .97, eyeC[1] - .012, eyeC[2] - .095 * K]), (.018, .040, .030)) for sx in (-1, 1)); prot = np.clip(1.0 * (g(vv, h.eye["l"][0], (.024, .016, .03)) + g(vv, h.eye["r"][0], (.024, .016, .03))) + .80 * g(vv, mo + [0, 0, .02], (.034, .022, .05)) + .65 * g(vv, eyeC + [0, -.036 * K, .03], (.022, .026, .05)) + .25 * (vv[:, 2] > eyeC[2] - .06) + .30 * ear, 0, 1) * vis; print("голова", len(tf), "треугольников до упрощения, видно", round(float(vis.mean()), 2)); lv, lf, lu = dec(vv, tf, TR["head"], prot, h.uv, tu)
W = near(lv, np.ones(len(h.v), bool), 4); parts.append(Part("head", lv, lf, dens=2.35, high="head", uv=lu, W=W, grp=2))
# кисти
for sd in "lr":
    hw = sum(h.W[f"{b}_{sd}"] for b in ("hand", "fingers", "grip", "thumb")); w0 = P[f"hand_{sd}"]; ud = w0 - P[f"forearm_{sd}"]; ud /= np.linalg.norm(ud); m = (hw > .5) | ((h.W[f"forearm_{sd}"] > .3) & ((h.v - w0) @ ud > -.040 * K)); q = [i for i, t in enumerate(h.faces) if m[list(t)].all()]; t = tris([h.faces[i] for i in q]); tu = tris([h.fuv[i] for i in q]); u = np.unique(t); r = np.full(len(h.v), -1); r[u] = np.arange(len(u)); lv, lf, lu = dec(h.v[u], r[t], TR["hand"], None, h.uv, tu); W = near(lv, m, 4); t_ = (lv - w0) @ ud; c_ = w0 + t_[:, None] * ud; lv = c_ + (lv - c_) * (.66 + .34 * step(t_, -.012, .008))[:, None]; parts.append(Part("hand_" + sd, lv, lf, dens=1.35, high="hands", W=W, grp=1))      # под рукавом рука тоньше: при согнутом запястье кожа лезла сквозь манжету
# куртка: сетка по тяжёлой, загнутые края
v, f = reduce(jk["v"].astype(F32), jk["f"], TR["jacket"], 7); v = snap(v, f, jk["v"], jk["f"]); j = cKDTree(jk["v"]).query(v, workers=8)[1]; k = jk["k"][j]; al = isarm; W1, W2 = near(v, al > .35), near(v, (al < .25) & (h.W["head"] < .2)); a = (jk["along"][j] > .0) & (np.isin(k, (1,)) | ((k == 6) & (v[:, 1] > 1.0 * K) | (np.abs(v[:, 0]) > .30 * K))); W = {b: np.where(a, W1[b], W2[b]) for b in h.W}; col = k == 2; tc = np.clip(((v - c) @ ax) / (.07 * K), 0, 1); 
for b in W: W[b] = np.where(col, 0, W[b])
W["chest"] = np.where(col, 1 - .45 * tc, W["chest"]); W["neck"] = np.where(col, .45 * tc, W["neck"]); W = smooth(W, f, 7)
q_ = .55 + .30 * (1 - step(v[:, 1], v[:, 1].min() + .02, v[:, 1].min() + .14))      # подол идёт за бедром сильнее, чем поясница
for s_ in "lr": W[f"hips"] = W["hips"] + (1 - q_) * W[f"thigh_{s_}"]; W[f"thigh_{s_}"] = W[f"thigh_{s_}"] * q_
v, f = np.asarray(v, float), np.asarray(f); e = rim(f); iu = {s_: (P[f"hand_{s_}"] - P[f"forearm_{s_}"]) / np.linalg.norm(P[f"hand_{s_}"] - P[f"forearm_{s_}"]) for s_ in "lr"}
into = lambda p: -ax if (p - c) @ ax > .03 and abs(p[0]) < .13 else np.array([0, 1., 0]) if abs(p[0]) < .24 * K and p[1] < jk["v"][:, 1].min() + .08 else -iu["l" if p[0] > 0 else "r"]
def inside(v2, v, f, lq, gap=.007):
    """Загиб подола держать под лёгкой сеткой куртки: где ткань над кромкой вогнута, прямой загиб вылезал наружу клиньями."""
    T = BVHTree.FromPolygons(v.tolist(), f.tolist()); e = v[rim(f)]; hem = e[:, 1].min(); e = e[(np.abs(e[:, 0]) < .24 * K) & (e[:, 1] < hem + .08 * K)]; zc = e[:, 2].mean(); v2 = v2.copy(); far = []
    for i in range(len(v), len(v2)):
        p = v2[i]
        if abs(p[0]) > .24 * K or p[1] > hem + .11 * K: continue
        c0 = np.array([0, p[1], zc]); d = p - c0; r = np.linalg.norm(d); hit = T.ray_cast(c0.tolist(), (d / r).tolist(), .4)[3]
        if hit is not None and r > hit - gap: v2[i] = c0 + d / r * (hit - gap); far.append(r - hit + gap)
    t = v[f]; t = t[(t[:, :, 1].max(1) < hem + .16 * K) & (np.abs(t[:, :, 0]).max(1) < .24 * K)]; n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; w = np.random.default_rng(2).dirichlet((1, 1, 1), 24); lq = np.asarray(lq)
    for go in range(24):      # между точками загиба ткань тоже бывает вогнута: дожать те треугольники, что ещё видны снаружи
        L = BVHTree.FromPolygons(v2.tolist(), lq.tolist()); push = {}
        for x, a in ((x, a) for q, a in zip(t, n) for x in w @ q):
            _, _, j, d = L.ray_cast((x + a * 2e-4).tolist(), a.tolist(), .03)
            if j is not None:
                for i in lq[j]:
                    if i >= len(v): push[i] = max(push.get(i, 0), d + .002)
        if not push: break
        for i, d in push.items(): c0 = np.array([0, v2[i, 1], zc]); q = v2[i] - c0; v2[i] -= q / np.linalg.norm(q) * min(d, .008)
    print("дожато за", go, "проходов;", end=" ")
    print("загиб подола под куртку: точек", len(far), "дальше всего мм", round(max(far, default=0) * 1e3, 1)); return v2
v2, lq = lip(v, f, np.ones(len(v), bool), into, .020, .010); v2 = v2 if O_["legacy"] else inside(v2, v, f, lq); parts.append(Part("jacket", v, f, CLOTH, 1., high="jacket", W=W, grp=0)); W_ = {b: np.r_[a, a[e]] for b, a in W.items()}; u = np.unique(lq); r = np.full(len(v2), -1); r[u] = np.arange(len(u)); parts.append(Part("lining", v2[u], r[lq], "body", .55, W={b: a[u] for b, a in W_.items()}))
def bones(spec, v, default):
    """Веса части: словарь {кость: вес}, "near" — как у тела под ней, "модуль:функция" f(h, v) -> {кость: веса}."""
    spec = spec or default; one = np.ones(len(v))
    return near(v, np.ones(len(h.v), bool)) if spec == "near" else people.pick(spec)(h, v) if isinstance(spec, str) else {b: w * one for b, w in spec.items()}
WT = O_.get("weights", {})
if has("hood"): q = load("hood"); v, f = reduce(q["v"].astype(F32), q["f"], TR["hood"], 6); parts.append(Part("hood", v, f, CLOTH, .95, high="hood", W=bones(WT.get("hood"), v, {"chest": .85, "neck": .15}), grp=O_.get("hoodgrp", 1)))
def under(v, W):
    """Штаны под курткой ходят вместе с ней: выше подола веса берём у куртки, иначе в шаге пояс вылезает сквозь ткань."""
    p = next(p for p in parts if p.name == "jacket"); hem = O_["jacket"].get("hem", .8); t = step(v[:, 1], (hem - .030) * K, (hem + .004) * K); d, j = cKDTree(p.v).query(v, k=4); w = 1 / (d + 1e-4); w /= w.sum(1)[:, None]; z = np.zeros(len(v)); zp = np.zeros(len(p.v)); return {b: W.get(b, z) * (1 - t) + (p.W.get(b, zp)[j] * w).sum(1) * t for b in {*W, *p.W}}
def poke(names=("jeans", "lining")):
    """Что торчит сквозь куртку у подола: доля её точек, перед которыми снаружи до 3 см лежит другая деталь. Норма 0."""
    p = next(p for p in parts if p.name == "jacket"); t = p.v[p.f]; lo = p.v[:, 1].min(); m = (t[:, :, 1].max(1) < lo + .16 * K) & (np.abs(t[:, :, 0]).max(1) < .24 * K); t = t[m]; n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; w = np.random.default_rng(1).dirichlet((1, 1, 1), 24); X = np.einsum("kj,tjd->tkd", w, t); r = {}
    for k in names:
        q = next(p for p in parts if p.name == k); T = BVHTree.FromPolygons(q.v.tolist(), q.f.tolist()); r[k] = round(100 * float(np.mean([T.ray_cast((x + a * 2e-4).tolist(), a.tolist(), .03)[0] is not None for X_, a in zip(X, n) for x in X_])), 2)
    print("торчит сквозь подол, % точек:", r)
q = load("jeans"); keep = q["v"][:, 1] < max(.955, O_["jacket"].get("hem", 0) + .045) * K; hv_, hf_ = take(q["v"], q["f"], keep); v, f = reduce(hv_.astype(F32), hf_, TR["jeans"], 6); v = snap(v, f, hv_, hf_); v = v if O_["legacy"] else v - vnormals(v, f) * (.009 * step(v[:, 1], (O_["jacket"].get("hem", .8) - .010) * K, (O_["jacket"].get("hem", .8) + .008) * K))[:, None]; W = smooth(near(v, (isarm < .05) & (h.v[:, 1] < 1.18 * K)), f, 5); W = W if O_["legacy"] else under(v, W); parts.append(Part("jeans", v, f, "body", .82, high="jeans", W=W, grp=1))
q = load("boots"); v, f = reduce(q["v"].astype(F32), q["f"], TR["boots"], 6); W = near(v, h.v[:, 1] < (O_["shaft"] + .128) * K); W = {b: (a if b.split("_")[0] in ("foot", "toe", "calf") else a * 0) for b, a in W.items()}; parts.append(Part("boots", v, f, "body", .72, high="boots", W=smooth(W, f, 2), grp=0))
if has("hat"): q = load("hat"); v, f = reduce(q["v"].astype(F32), q["f"], TR["hat"], 6); f = plug(np.asarray(f)); parts.append(Part("hat", v, f, "body", 1.15, high="hat", W={"head": np.ones(len(v))}, grp=0))
packc = np.array([0, P["neck"][1] - .30 * K, jk["v"][(np.abs(jk["v"][:, 0]) < .06) & (np.abs(jk["v"][:, 1] - P["neck"][1] + .30 * K) < .05), 2].min()])      # кость pack есть у всех: на неё смотрят клипы и Мавка
if has("pack"): q = load("pack"); v, f = reduce(q["v"].astype(F32), q["f"], TR["pack"], 6); parts.append(Part("pack", v, f, "body", .92, high="pack", W=bones(WT.get("pack"), v, {"pack": 1.}), grp=2)); packc = np.array([0, q["v"][:int(q["n0"][0])].mean(0)[1], q["v"][:int(q["n0"][0]), 2].max()])
for x in O_["extra"]:
    q = load(x["name"]); v, f = reduce(q["v"].astype(F32), q["f"], x["tris"], 6); parts.append(Part(x["name"], v, f, x.get("mat", "body"), x.get("dens", .9), high=x["name"], W=bones(x.get("weights"), v, "near"), grp=x.get("grp", 3)))
def badge():
    """Нашивка цвета места: узкая полоска поперёк левого рукава, видна спереди, сбоку и сзади. Свой материал badge, цвет множителем ставит клиент."""
    T = BVHTree.FromPolygons(jk["v"].tolist(), jk["f"].tolist()); jl = next(p for p in parts if p.name == "jacket"); T2 = BVHTree.FromPolygons(jl.v.tolist(), jl.f.tolist()); a, b = P["upperarm_l"], P["forearm_l"]; d = (b - a) / np.linalg.norm(b - a); o = np.array([1., 0, 0]); o -= (o @ d) * d; o /= np.linalg.norm(o); z = np.cross(d, o); z *= np.sign(z[2]); n, G_ = 10, []
    for t in (-.019, 0, .019):
        for i in range(n + 1):
            w = np.radians(-78 + 156 * i / n); r = o * np.cos(w) + z * np.sin(w); c_ = a + d * (.46 * np.linalg.norm(b - a) + t); hit = [(np.array(q) - c_) @ r for t_ in (T, T2) if (q := t_.ray_cast((c_ + r * .3).tolist(), (-r).tolist(), .3)[0]) is not None]; G_.append(c_ + r * (max(hit, default=.07) + .0042))      # над тяжёлой и над лёгкой сеткой сразу: в шаге рукав не должен её пробить
    v = np.array(G_); m = n + 1; r_ = np.linalg.norm(v - (a + ((v - a) @ d)[:, None] * d), axis=1); f = np.array([t for j in range(2) for i in range(n) for t in ((j * m + i, j * m + i + 1, j * m + m + i + 1), (j * m + i, j * m + m + i + 1, j * m + m + i))]); fn = np.cross(v[f[0][1]] - v[f[0][0]], v[f[0][2]] - v[f[0][0]])
    if fn @ (v[f[0][0]] - a - ((v[f[0][0]] - a) @ d) * d) < 0: f = f[:, ::-1]
    jp = next(p for p in parts if p.name == "jacket"); i = cKDTree(jp.v).query(v, k=3)[1]; return Part("badge", v, f, "badge", 1.2, W={k_: x[i].mean(1) for k_, x in jp.W.items()})
if not O_["legacy"]: parts.append(badge())
# глаза: полусфера с роговицей; ресницы MakeHuman; волосы
for s_ in "lr":
    C, R_ = h.eye[s_]; nr, na = 6, 12; V_, UV_ = [C + [0, 0, R_ + .0006]], [(0, 0)]
    for i in range(1, nr + 1): th = np.radians(78) * (i / nr) ** 1.15; rr = R_ + .0006 * np.exp(-(np.degrees(th) / 19) ** 4); [V_.append(C + rr * np.array([np.sin(th) * np.cos(p), np.sin(th) * np.sin(p), np.cos(th)])) or UV_.append((np.degrees(th) * np.cos(p), np.degrees(th) * np.sin(p))) for p in 2 * np.pi * np.arange(na) / na]
    # взгляд: радужка по раскрытию век — низ касается нижнего века, верх чуть прикрыт
    q = HV[(np.abs(HV[:, 0] - C[0]) < .0025) & (np.linalg.norm(HV - C, axis=1) < R_ * 1.4) & (HV[:, 2] > C[2] + .3 * R_)]; y = np.sort(q[:, 1]); i = int(np.argmax(np.diff(y))); y0, y1 = y[i], y[i + 1]; aim = min(y0 + .0057, (y0 + y1) / 2 + .0010); pt = float(np.degrees(np.arcsin(np.clip((aim - C[1]) / R_, -.4, .4)))); print("глаз", s_, "раскрытие мм", round((y1 - y0) * 1e3, 1), "наклон", round(pt, 1)); V_ = [C + qrot(qaxis((1, 0, 0), -pt), v - C) for v in V_]
    F_ = [(0, 1 + i, 1 + (i + 1) % na) for i in range(na)] + [t for r_ in range(nr - 1) for i in range(na) for t in ((1 + r_ * na + i, 1 + (r_ + 1) * na + i, 1 + (r_ + 1) * na + (i + 1) % na), (1 + r_ * na + i, 1 + (r_ + 1) * na + (i + 1) % na, 1 + r_ * na + (i + 1) % na))]; p = Part("eye_" + s_, V_, F_, uv=np.array(UV_), W={f"eye_{s_}": np.ones(len(V_))}); p.fix = "eye"; parts.append(p)
lvv, lff, lT, lFT, _ = human.mhclo(h, "mh/eyelashes/eyelashes02/eyelashes02.mhclo"); lt, ltu = tris(lff), tris(lFT); up = np.array([lvv[t][:, 1].mean() > h.eye["l" if lvv[t][0, 0] > 0 else "r"][0][1] - .004 for t in lt]); lt, ltu = lt[up], ltu[up]; ku = np.unique(np.stack([lt.ravel(), ltu.ravel()], 1), axis=0); ix = {tuple(a): i for i, a in enumerate(ku)}; F_ = np.array([[ix[(a, b)] for a, b in zip(t, q)] for t, q in zip(lt, ltu)]); V_ = lvv[ku[:, 0]]; m = h.v[:, 2] > eyeC[2] - .02; p = Part("lash", V_, F_, uv=lT[ku[:, 1]], W=near(V_, m & (h.v[:, 1] > eyeC[1] - .003), 2)); p.fix = "lash"; p.mat = "hair"; parts.append(p)
hv_, hf_, hu_, hn_, ht_ = people.pick(O_["hair"])(h); p = Part("hair", hv_, hf_, uv=hu_, n=hn_, W=ht_ if isinstance(ht_, dict) else hair.weights(h, hv_)); p.fix = "hair"; p.mat = "hair"; parts.append(p)
parts = [p for p in parts if p.name not in O_["hide"]]
poke()
print("треугольники", {p.name: len(p.f) for p in parts}, sum(len(p.f) for p in parts))
# ---------- атлас ----------
import xatlas
FIX = {"eye": (184 * S // 2048,) * 2}      # готовый квадрат глаза; волосы и ресницы лежат в своей картинке 512 (hair.sheet), чтобы тело осталось без альфы
def pack(d):
    A = xatlas.Atlas(); ps = [p for p in parts if not hasattr(p, "fix")]
    for p in ps:
        if p.uv is None: A.add_mesh((p.v * p.dens).astype(F32), p.f.astype(np.uint32), normals(p.v.astype(F32), p.f))
    c_, o_ = xatlas.ChartOptions(), xatlas.PackOptions(); c_.max_cost = 4.; c_.normal_deviation_weight = 1.; o_.texels_per_unit = d; o_.padding = 3; o_.create_image = False; A.generate(c_, o_); B = xatlas.Atlas(); out = []; i = 0; keepv = []
    for p in ps:
        if p.uv is None: m, ix, uv = A[i]; i += 1; uv = uv * [A.width, A.height]; out.append((p, m, ix, uv)); keepv.append((uv.astype(F32), ix.astype(np.uint32))); B.add_uv_mesh(*keepv[-1])
        else:
            t = p.v[p.f]; q = p.uv; w3 = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum(); w2 = np.abs(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])).sum(); s_ = (w3 / w2) ** .5 * p.dens * d; key = np.concatenate([p.f.reshape(-1, 1), np.round(q.reshape(-1, 2) * 1e5)], 1); uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); uv = q.reshape(-1, 2)[first] * s_; p.mu = q.reshape(-1, 2)[first]; out.append((p, p.f.ravel()[first], inv.reshape(-1, 3), uv)); keepv.append((uv.astype(F32), inv.reshape(-1, 3).astype(np.uint32))); B.add_uv_mesh(*keepv[-1])
    sq = {k: (np.array([(0, 0), (w, 0), (w, h_), (0, h_)], F32), np.array([(0, 1, 2), (0, 2, 3)], np.uint32)) for k, (w, h_) in FIX.items()}      # держим живыми: xatlas сравнивает адреса и одинаковые считает одной сеткой
    for v_, i_ in sq.values(): B.add_uv_mesh(v_, i_)
    o2 = xatlas.PackOptions(); o2.padding = 3; o2.resolution = S; o2.texels_per_unit = 1.; o2.bilinear = True; o2.rotate_charts = True; o2.create_image = False; B.generate(xatlas.ChartOptions(), o2); return A, B, out
lo, hi, best = 500., 1700., None
for _ in range(9):
    d = (lo * hi) ** .5; A, B, out = pack(d)
    if B.atlas_count == 1 and max(B.width, B.height) <= S: lo, best = d, (d, B, out)
    else: hi = d
    if best and hi / lo < 1.03: break
if best is None:      # не влезло и при самой редкой: назвать виновную часть
    A, B, out = pack(500.); print("атлас не влез:", B.width, B.height, "страниц", B.atlas_count, {p.name: (len(p.f), bool(np.isfinite(p.v).all()), np.round(np.ptp(uv, axis=0)).tolist()) for p, _, _, uv in out}); raise SystemExit(1)
d, B, out = best; print(f"атлас {S}: {d / 1000:.2f} пикс/мм на куртке, занято {B.utilization * 100:.0f}%", B.width, B.height)
Vs, Ns, Us, Fs, Pid, WW, o = [], [], [], [], [], [], 0; MU = []; names = h.rig.names + ["pack"]
def add(p, idx, ff, uv, n=None, mu=None):
    global o; MU.append(np.zeros((len(idx), 2)) - 1 if mu is None else mu)
    n = normals(p.v.astype(F32), p.f)[idx] if n is None else n; Vs.append(p.v[idx]); Ns.append(n); Us.append(uv / S); Fs.append(ff + o); Pid.append(np.full(len(ff), parts.index(p))); J_, w_ = glb.top4({b: np.asarray(a, float)[idx] for b, a in p.W.items() if b in names}, names); k4 = 4 - J_.shape[1]; WW.append((np.pad(J_, ((0, 0), (0, k4))), np.pad(w_, ((0, 0), (0, k4)))) if k4 > 0 else (J_, w_)); p.rng = (o, o + len(idx)); o += len(idx)
box = {}
for i, (p, m, ix, uv0) in enumerate(out): m2, ix2, uv = B[i]; add(p, np.asarray(m)[m2], np.asarray(ix2).astype(np.int64), uv * [B.width, B.height], mu=p.mu[m2] if p.uv is not None else None)
for i, k in enumerate(FIX): m2, ix2, uv = B[len(out) + i]; q = uv * [B.width, B.height]; c0 = np.array([q[list(m2).index(j)] for j in range(4)]); box[k] = c0
def inbox(k, uv): c0 = box[k]; e = 1.5; a, b = c0[1] - c0[0], c0[3] - c0[0]; la, lb = np.linalg.norm(a), np.linalg.norm(b); uu = np.clip(uv[:, 0], 0, 1) * (1 - 2 * e / la) + e / la; vv_ = np.clip(uv[:, 1], 0, 1) * (1 - 2 * e / lb) + e / lb; return c0[0] + uu[:, None] * a + vv_[:, None] * b
for p in parts:
    if not hasattr(p, "fix"): continue
    if p.fix == "eye": add(p, np.arange(len(p.v)), p.f.astype(np.int64), inbox("eye", p.uv / 78 * .5 + .5), p.n)
    else:
        q = np.asarray(p.uv, float)
        if p.fix == "lash": q = np.stack([q[:, 0], 1 - q[:, 1]], 1); lbox = np.r_[q.min(0) - .004, q.max(0) + .004]; q = (q - lbox[:2]) / (lbox[2:] - lbox[:2])
        add(p, np.arange(len(p.v)), p.f.astype(np.int64), hair.place(p.fix, q) * S, p.n)
V_, N_, U_, F_, PID = np.concatenate(Vs), np.concatenate(Ns).astype(float), np.concatenate(Us), np.concatenate(Fs), np.concatenate(Pid); J_ = np.concatenate([a for a, _ in WW]); W_ = np.concatenate([b for _, b in WW]); print("вершин", len(V_))
T = np.full((S, S), -1, np.int64); Bc = np.zeros((S, S, 3)); atl = np.array([p.mat != "hair" for p in parts])[PID]; Fr = np.where(atl[:, None], F_, F_[np.argmax(atl), 0]); _raster(U_, Fr, S, 0., T, Bc); _raster(U_, Fr, S, 1.5, T, Bc); m = T >= 0; tt = T[m]; bc = Bc[m][..., None]; f3 = F_[tt]; P0 = (V_[f3] * bc).sum(1); N0 = (N_[f3] * bc).sum(1); N0 /= np.linalg.norm(N0, axis=1)[:, None]; pid = PID[tt]
# ---------- запечка ----------
hw = sum(h.W[f"{b}_{s_}"] for b in ("hand", "fingers", "grip", "thumb", "forearm") for s_ in "lr") > .5; hq = [i for i, t in enumerate(h.faces) if hw[list(t)].all()]; ho = put("tmp.x", h.v, [h.faces[i] for i in hq]); ho.modifiers.new("s", "SUBSURF").levels = 1; bpy.context.view_layer.update(); from partner.cloth import read; Hh = read(ho); bpy.data.objects.remove(ho); Hh = (Hh[0], tris(Hh[1]))
high_of = {"head": (HV, HF), "hands": Hh, **{p.high: high(p.high) for p in parts if p.high and p.high not in ("head", "hands")}}; hobj = {}
def emat(nm, kind):
    mt = bpy.data.materials.new(nm); mt.use_nodes = True; Nn, L = mt.node_tree.nodes, mt.node_tree.links.new; em = Nn.new("ShaderNodeEmission"); ge = Nn.new("ShaderNodeNewGeometry"); ad = Nn.new("ShaderNodeVectorMath"); ad.operation = "ADD"; ad.inputs[1].default_value = (3, 3, 3); L(ge.outputs["Position"], ad.inputs[0]); L(ad.outputs[0], em.inputs[0]); L(em.outputs[0], Nn["Material Output"].inputs[0]); return mt
M0 = emat("hi", 0)
for n, (v, f) in high_of.items(): ob = put("hi." + n, v, f); ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons)); ob.data.materials.append(M0); hobj[n] = ob
s = bpy.context.scene; img = bpy.data.images.new("bake", S, S, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"; lm = bpy.data.materials.new("lo"); lm.use_nodes = True; tn = lm.node_tree.nodes.new("ShaderNodeTexImage"); tn.image = img; lm.node_tree.nodes.active = tn; s.render.bake.use_selected_to_active = True; s.render.bake.margin = 0; s.render.bake.use_clear = True; s.render.bake.normal_space = "OBJECT"; s.world.light_settings.distance = .14; s.cycles.use_denoising = False; s.view_settings.view_transform = "Standard"
def grab(): a = np.empty(S * S * 4, F32); img.pixels.foreach_get(a); return a.reshape(S, S, 4)[::-1, :, :3][m]
Pb, Nb, Ab = P0.copy(), N0.copy(), np.ones(len(P0)); hit = np.zeros(len(P0), bool)
for gr in sorted({p.grp for p in parts if p.high}):
    ps = [p for p in parts if p.high and p.grp == gr]; ids = [parts.index(p) for p in ps]; ff = F_[np.isin(PID, ids)]; u = np.unique(ff); r = np.full(len(V_), -1); r[u] = np.arange(len(u)); lo_ = put("lo", V_[u], r[ff]); lo_.data.polygons.foreach_set("use_smooth", [True] * len(ff)); lo_.data.materials.append(lm); l = lo_.data.uv_layers.new(name="UV"); q = U_[u][r[ff].ravel()].copy(); q[:, 1] = 1 - q[:, 1]; l.data.foreach_set("uv", q.ravel()); w = N_[u]; lo_.data.normals_split_custom_set_from_vertices(np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1).tolist()); bpy.ops.object.select_all(action="DESELECT")
    if "pack" in hobj: hobj["pack"].hide_render = gr == 0      # на лавке рюкзак снят: его тень на куртку не запекаем
    if "hood" in hobj and O_.get("hoodgrp"): hobj["hood"].hide_render = "head" in {p.high for p in ps}      # поднятый капюшон чернил бы всё лицо: его тень на лице считает свет игры
    for n in {p.high for p in ps}: hobj[n].select_set(True)
    lo_.select_set(True); bpy.context.view_layer.objects.active = lo_; mm = np.isin(pid, ids); cage = .012 if gr else .016; s.render.bake.cage_extrusion = cage; s.render.bake.max_ray_distance = cage * 2.6
    s.cycles.samples = 1; bpy.ops.object.bake(type="EMIT"); q = grab(); ok = (q.sum(1) > .5) & mm; hit |= ok; q = q - 3; Pb[ok] = np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1)[ok]; s.cycles.samples = 4; bpy.ops.object.bake(type="NORMAL"); q = grab() * 2 - 1; q = np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1); L_ = np.linalg.norm(q, axis=1); ok2 = ok & (L_ > .3); Nb[ok2] = (q / np.maximum(L_, 1e-6)[:, None])[ok2]; s.cycles.samples = 48; bpy.ops.object.bake(type="AO"); q = grab()[:, 0]; Ab[ok] = q[ok]; bpy.data.objects.remove(lo_); bl.log("запечена группа", gr, "попали", f"{ok[mm].mean() * 100:.1f}%" if mm.any() else "")
np.savez(f"{D}/{WHO}-bake.npz", V=V_, N=N_, U=U_, F=F_, PID=PID, J=J_, W=W_, Pb=Pb, Nb=Nb, Ab=Ab, hit=hit, MU=np.concatenate(MU), names=np.array([p.name for p in parts]), mats=np.array([p.mat for p in parts]), bones=np.array(names), packc=packc, lbox=lbox, d=d, S=S, **{"box_" + k: a for k, a in box.items()}); bl.log("сетка и запечка сохранены")
