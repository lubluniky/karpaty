"""Собрать Віру: python build.py v [размер атласа]. Лёгкая сетка из тяжёлых частей (cloth.py, things.py, gear.py), атлас, запечка точки поверхности, нормали и затенения, веса. Дальше paint.py и pack.py."""
import os, sys, numpy as np, bpy
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt
from scipy.spatial import cKDTree
from kit import bl; from kit.anim import *; from kit.model import _raster, normals, reduce; from kit.sdf import step, voro, F as F32; from kit._simplify import simplify
from vira import human, skin, hair, glb, src, things, gear, poses; from vira.cloth import D, noise, put, rim, dense, ARMS, G; from vira.mesh import tris, vnormals, take
WHO = sys.argv[1]; S = int(sys.argv[2]) if len(sys.argv) > 2 else 2048; bl.reset(); h = human.make(WHO); K = h.o["height"] / 1.75; P = h.rig.pos; hf = tris(h.faces); hn = vnormals(h.v, hf); male = WHO == "m"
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
def load(n):
    if n not in Z: Z[n] = dict(np.load(f"{D}/{WHO}-{n}.npz"))
    return Z[n]
def high(n): q = load(n); return q["v"], q["f"]
# ---------- лёгкие сетки ----------
poses.face(h); eyeC = (h.eye["l"][0] + h.eye["r"][0]) / 2; c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); isarm = sum(h.W[b] for b in ARMS)
# голова и шея до воротничка; темя под волосами грубое
face = np.array([(((h.v[list(q)] - c) @ ax).min() > (-.070 if h.v[list(q), 2].min() > c[2] + .02 and np.abs(h.v[list(q), 0]).max() < .045 else -.012) * K) and isarm[list(q)].max() < .3 for q in h.faces]); hv, hfq, hfu = h.v, [q for q, k in zip(h.faces, face) if k], [q for q, k in zip(h.fuv, face) if k]
o = put("tmp.h", hv, hfq); l = o.data.uv_layers.new(name="u"); l.data.foreach_set("uv", np.array([h.uv[i] for q in hfu for i in q]).ravel()); m = o.modifiers.new("s", "SUBSURF"); m.levels = 2; m.uv_smooth = "NONE" if hasattr(m, "uv_smooth") else m.uv_smooth; bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); HV = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", HV); HV = HV.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; e.calc_loop_triangles(); HF = np.empty(len(e.loop_triangles) * 3, np.int64); e.loop_triangles.foreach_get("vertices", HF); HL = np.empty(len(HF), np.int64); e.loop_triangles.foreach_get("loops", HL); a = np.empty(len(e.loops) * 2); e.uv_layers[0].data.foreach_get("uv", a); HU = a.reshape(-1, 2)[HL].reshape(-1, 3, 2); HF = HF.reshape(-1, 3); bpy.data.objects.remove(o)
mo = eyeC + [0, -.072 * K, .0]; g = lambda p, c, r: np.exp(-(((p - c) / r) ** 2).sum(1)); u = np.unique(np.concatenate([list(q) for q in hfq])); r = np.full(len(hv), -1); r[u] = np.arange(len(u)); vv = hv[u]; tf = np.array([(r[q[0]], r[q[i]], r[q[i + 1]]) for q in hfq for i in range(1, len(q) - 1)]); tu = np.array([(q[0], q[i], q[i + 1]) for q in hfu for i in range(1, len(q) - 1)])
from mathutils.bvhtree import BVHTree; bv = BVHTree.FromPolygons(h.v.tolist(), hf.tolist()); vn = hn[u]; ds = np.array([(0, 0, 1.), (.6, 0, .8), (-.6, 0, .8), (0, .6, .8), (0, -.6, .8), (.9, 0, .3), (-.9, 0, .3), (0, 0, -1.)]); vis = np.array([np.mean([bv.ray_cast((p + q * .0015).tolist(), d.tolist(), .12)[0] is None for d in ds if d @ q > .15] or [0]) for p, q in zip(vv, vn)]); vis = step(vis, .05, .35)
ear = sum(g(vv, np.array([sx * np.abs(h.v[h.W["head"] > .5][:, 0]).max() * .97, eyeC[1] - .012, eyeC[2] - .095 * K]), (.018, .040, .030)) for sx in (-1, 1)); prot = np.clip(1.0 * (g(vv, h.eye["l"][0], (.024, .016, .03)) + g(vv, h.eye["r"][0], (.024, .016, .03))) + .80 * g(vv, mo + [0, 0, .02], (.034, .022, .05)) + .65 * g(vv, eyeC + [0, -.036 * K, .03], (.022, .026, .05)) + .28 * (vv[:, 2] > eyeC[2] - .06) * (vv[:, 1] < eyeC[1] + .06) + .30 * ear, 0, 1) * vis; prot[(vv[:, 2] < eyeC[2] - .11) | (vv[:, 1] > eyeC[1] + .085)] = 0; print("голова", len(tf), "треугольников до упрощения, видно", round(float(vis.mean()), 2)); lv, lf, lu = dec(vv, tf, 2650, prot, h.uv, tu)
W = near(lv, np.ones(len(h.v), bool), 4); parts.append(Part("head", lv, lf, dens=2.35, high="head", uv=lu, W=W, grp=2))
# кисти
for sd in "lr":
    hw = sum(h.W[f"{b}_{sd}"] for b in ("hand", "fingers", "grip", "thumb")); w0 = P[f"hand_{sd}"]; ud = w0 - P[f"forearm_{sd}"]; ud /= np.linalg.norm(ud); m = (hw > .5) | ((h.W[f"forearm_{sd}"] > .3) & ((h.v - w0) @ ud > -.040 * K)); q = [i for i, t in enumerate(h.faces) if m[list(t)].all()]; t = tris([h.faces[i] for i in q]); tu = tris([h.fuv[i] for i in q]); u = np.unique(t); r = np.full(len(h.v), -1); r[u] = np.arange(len(u)); lv, lf, lu = dec(h.v[u], r[t], 760, None, h.uv, tu); parts.append(Part("hand_" + sd, lv, lf, dens=1.5, high="hands", W=near(lv, m, 4), grp=1))
# кофта: сетка по тяжёлой, загнутые края
jk = load("cardigan"); v, f = reduce(jk["v"].astype(F32), jk["f"], 14000, 7); v, f = np.asarray(v, float), np.asarray(f); ed_ = np.exp(-(cKDTree(v[rim(f)]).query(v)[0] / .012) ** 2); v, f, _ = dec(v, f, 2350, .85 * ed_); v = snap(v, f, jk["v"], jk["f"], .02); f = plug(np.asarray(f)); j = cKDTree(jk["v"]).query(v, workers=4)[1]; k = jk["k"][j]; W1, W2 = near(v, isarm > .35), near(v, (isarm < .25) & (h.W["head"] < .2)); a = step(jk["along"][j], -.010, .045) * ((k == 1) | ((k == 6) & (np.abs(v[:, 0]) > .23 * K))); W = {b: W1[b] * a + W2[b] * (1 - a) for b in h.W}
for s_ in "lr": W["hips"] = W["hips"] + .50 * W[f"thigh_{s_}"]; W[f"thigh_{s_}"] = W[f"thigh_{s_}"] * .50
W = smooth(W, f, 7); v, f = np.asarray(v, float), np.asarray(f); e = rim(f); iu = {s_: (P[f"hand_{s_}"] - P[f"forearm_{s_}"]) / np.linalg.norm(P[f"hand_{s_}"] - P[f"forearm_{s_}"]) for s_ in "lr"}
into = lambda p: (np.array([np.sign(p[0]) * .75, -.30, -.25]) if p[2] > c[2] - .01 else -ax) if p[1] > 1.05 * K and abs(p[0]) < .2 else np.array([0, 1., 0]) if abs(p[0]) < .235 * K else -iu["l" if p[0] > 0 else "r"]
v2, lq = lip(v, f, np.ones(len(v), bool), into, .016, .006); parts.append(Part("cardigan", v, f, "body", 1., high="cardigan", W=W, grp=0)); W_ = {b: np.r_[a, a[e]] for b, a in W.items()}; u = np.unique(lq); r = np.full(len(v2), -1); r[u] = np.arange(len(u)); parts.append(Part("lining", v2[u], r[lq], "body", .5, W={b: a[u] for b, a in W_.items()}))
# блузка в вырезе и воротничок
q = load("blouse"); n0, m0 = (int(x) for x in q["n0"]); v, f = reduce(q["v"][:n0].astype(F32), q["f"][:m0], 230, 6); one = lambda v: np.ones(len(v)); W = smooth(near(v, (isarm < .1) & (h.W["head"] < .3)), f, 3); parts.append(Part("blouse", v, f, "body", 1.05, high="blouse", W=W, grp=1))
v, f = reduce(q["v"][n0:].astype(F32), q["f"][m0:] - n0, 360, 7); t = np.clip(((v - c) @ ax) / (.03 * K), 0, 1); v = np.asarray(v, float); kf = parts[[p.name for p in parts].index("cardigan")]; kt = BVHTree.FromPolygons(kf.v.tolist(), kf.f.tolist()); hit = [kt.find_nearest(q_.tolist()) for q_ in v]; ki = np.array([q_[2] for q_ in hit]); tri_ = kf.v[kf.f[ki]]
e0, e1, e2 = tri_[:, 1] - tri_[:, 0], tri_[:, 2] - tri_[:, 0], np.array([list(q_[0]) for q_ in hit]) - tri_[:, 0]; d0, d1, d2, d3, d4 = ((x_ * y_).sum(1) for x_, y_ in ((e0, e0), (e0, e1), (e1, e1), (e2, e0), (e2, e1))); dn = d0 * d2 - d1 * d1 + 1e-18; kb = np.stack([(d2 * d3 - d1 * d4) / dn, (d0 * d4 - d1 * d3) / dn], 1); kb = np.clip(np.c_[1 - kb.sum(1), kb], 0, 1); kb /= kb.sum(1)[:, None]      # веса грани кофты под каждой точкой, а не ближайшей вершины
# упрощённая кофта под воротником уходит внутрь на 4 мм, а он двигается вместе с ней: иначе плечо протыкает край
kn = vnormals(kf.v, kf.f); kn = kn * np.sign((kn * (kf.v - c - [0, -.12 * K, 0]))[kf.v[:, 1] > 1.2 * K].sum()); kv = kf.v.copy(); print("нормали кофты наружу", float((kn * (kf.v - c)).sum()) > 0)
for p_ in parts:
    if p_.name in ("cardigan", "lining"): a_ = np.clip(1 - cKDTree(v).query(p_.v)[0] / .030, 0, 1); p_.v = p_.v - kn[cKDTree(kv).query(p_.v)[1]] * (.004 * a_ * a_ * (3 - 2 * a_) * (p_.v[:, 1] > 1.2 * K))[:, None]
cw = np.clip(1 - t, 0, 1); W = {b: (kf.W[b][kf.f[ki]] * kb).sum(1) * cw for b in kf.W}; W["chest"] = W["chest"] + (1 - cw) * (1 - .35 * t); W["neck"] = W["neck"] + (1 - cw) * .35 * t
parts.append(Part("collar", v, f, "body", 1.35, high="blouse", W=W, grp=2))
q = load("trousers"); hv_, hf_ = take(q["v"], q["f"], q["v"][:, 1] < .895 * K); v, f = reduce(hv_.astype(F32), hf_, 800, 6); v = snap(v, f, hv_, hf_); W = smooth(near(v, (isarm < .05) & (h.v[:, 1] < 1.12 * K)), f, 5); parts.append(Part("trousers", v, f, "body", .72, high="trousers", W=W, grp=1))
q = load("shoes"); hv_, hf_ = take(q["v"], q["f"], q["v"][:, 1] < .100 * K); v, f = reduce(hv_.astype(F32), hf_, 460, 6); W = near(v, h.v[:, 1] < .3 * K); W = {b: (a if b.split("_")[0] in ("foot", "toe", "calf") else a * 0) for b, a in W.items()}; parts.append(Part("shoes", v, f, "body", .75, high="shoes", W=smooth(W, f, 2), grp=0))
# оправа, трубка со шнуром (швы её развёртки сварены, иначе чашки рассыпаются на лепестки), половина билета
v, F_ = things.glasses(h, 18, 5); parts.append(Part("specs", v, tris(F_), "body", 1.3, W={"head": np.ones(len(v))}))
hr, fr_ = P["hand_r"], P["fingers_r"]; f0 = (fr_ - hr) / np.linalg.norm(fr_ - hr); n0_ = np.array([.82, -.35, .10]); n0_ = n0_ - (n0_ @ f0) * f0; n0_ /= np.linalg.norm(n0_); up_ = np.cross(f0, n0_); gp = hr + (fr_ - hr) * .92 + n0_ * .030; RH = np.stack([f0, up_, -n0_], 1)      # оси трубки в кулаке: +X по пальцам, +Y к большому, -Z в ладонь
gv, gf, gu, gi = gear.load("assets/models/props/handset.glb"); k = gv[:, 1] > -.150; hv_, hf_, hu_ = take(gv, gf, k, gu); Z["handset"] = dict(v=hv_ @ RH.T + gp, f=hf_, uv=hu_, img=np.asarray(gi)); _, i0, inv = np.unique(np.round(Z["handset"]["v"], 5), axis=0, return_index=True, return_inverse=True); v, f = Z["handset"]["v"][i0], inv.ravel()[hf_]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; v, f, _ = dec(v, f, 480); parts.append(Part("handset", v, f, "body", .95, high="handset", W={"handset": np.ones(len(v))}, grp=1))
v, f, t = gear.cord(); v = v @ RH.T + gp + RH @ np.array([0, -.148, 0]); parts.append(Part("cord", v, f, "body", .5, W={"handset": 1 - t, "cord": t}))
tv, tf, tu_, ti = gear.load("assets/models/props/ticket_left.glb"); tc = (tv.min(0) + tv.max(0)) / 2; tip = fr_ + (h.rig.pos["grip_r"] - fr_) * 1.75 if "grip_r" in P else fr_; RT = np.stack([up_, f0, -n0_], 1); tp = hr + (fr_ - hr) * 1.62 + n0_ * .030 + up_ * .012; Z["ticket"] = dict(v=(tv - tc) @ RT.T + tp + f0 * .022, f=tf, uv=tu_, img=np.asarray(ti)); v, f = reduce(Z["ticket"]["v"].astype(F32), tf, 70, 5); parts.append(Part("ticket", v, f, "body", 2.1, high="ticket", W={"ticket": np.ones(len(v))}, grp=2)); gearp = dict(handset=gp, cord=gp + RH @ np.array([0, -.148, 0]), ticket=tp)
# глаза: полусфера с роговицей; ресницы MakeHuman; волосы
for s_ in "lr":
    C, R_ = h.eye[s_]; nr, na = 6, 12; V_, UV_ = [C + [0, 0, R_ + .0006]], [(0, 0)]
    for i in range(1, nr + 1): th = np.radians(78) * (i / nr) ** 1.15; rr = R_ + .0006 * np.exp(-(np.degrees(th) / 19) ** 4); [V_.append(C + rr * np.array([np.sin(th) * np.cos(p), np.sin(th) * np.sin(p), np.cos(th)])) or UV_.append((np.degrees(th) * np.cos(p), np.degrees(th) * np.sin(p))) for p in 2 * np.pi * np.arange(na) / na]
    # взгляд: радужка по раскрытию век — низ касается нижнего века, верх чуть прикрыт
    q = HV[(np.abs(HV[:, 0] - C[0]) < .0025) & (np.linalg.norm(HV - C, axis=1) < R_ * 1.4) & (HV[:, 2] > C[2] + .3 * R_)]; y = np.sort(q[:, 1]); i = int(np.argmax(np.diff(y))); y0, y1 = y[i], y[i + 1]; aim = min(y0 + .0057, (y0 + y1) / 2 + .0010); pt = float(np.degrees(np.arcsin(np.clip((aim - C[1]) / R_, -.4, .4)))); print("глаз", s_, "раскрытие мм", round((y1 - y0) * 1e3, 1), "наклон", round(pt, 1)); V_ = [C + qrot(qaxis((1, 0, 0), -pt), v - C) for v in V_]
    F_ = [(0, 1 + i, 1 + (i + 1) % na) for i in range(na)] + [t for r_ in range(nr - 1) for i in range(na) for t in ((1 + r_ * na + i, 1 + (r_ + 1) * na + i, 1 + (r_ + 1) * na + (i + 1) % na), (1 + r_ * na + i, 1 + (r_ + 1) * na + (i + 1) % na, 1 + r_ * na + (i + 1) % na))]; p = Part("eye_" + s_, V_, F_, uv=np.array(UV_), W={f"eye_{s_}": np.ones(len(V_))}); p.fix = "eye"; parts.append(p)
lvv, lff, lT, lFT, _ = things.lashes(h); lt, ltu = tris(lff), tris(lFT); up = np.array([lvv[t][:, 1].mean() > h.eye["l" if lvv[t][0, 0] > 0 else "r"][0][1] - .004 for t in lt]); lt, ltu = lt[up], ltu[up]; ku = np.unique(np.stack([lt.ravel(), ltu.ravel()], 1), axis=0); ix = {tuple(a): i for i, a in enumerate(ku)}; F_ = np.array([[ix[(a, b)] for a, b in zip(t, q)] for t, q in zip(lt, ltu)]); V_ = lvv[ku[:, 0]]; m = h.v[:, 2] > eyeC[2] - .02; p = Part("lash", V_, F_, uv=lT[ku[:, 1]], W=near(V_, m & (h.v[:, 1] > eyeC[1] - .003), 2)); p.fix = "lash"; p.mat = "hair"; parts.append(p)
hv_, hq, hu_, hfu_, _ = things.hairdo(h); hv_, hq, hu_, hfu_ = things.finer(hv_, hq, hu_, hfu_); t_ = tris(hq); tu_ = tris(hfu_); kk = things.parts(hq, len(hv_)); d0 = cKDTree(h.bunv).query(hv_[t_[:, 0]])[0]; bun = np.isin(kk[t_[:, 0]], [i for i in np.unique(kk) if np.median(d0[kk[t_[:, 0]] == i]) < .004]); vs, fs, us, ns, o_ = [], [], [], [], 0
for m_, n_ in ((bun, 360), (~bun, 1200)):
    u = np.unique(t_[m_]); r = np.full(len(hv_), -1); r[u] = np.arange(len(u)); a, b, d = dec(hv_[u], r[t_[m_]], n_, None, hu_, tu_[m_]); key = np.concatenate([b.reshape(-1, 1), np.round(d.reshape(-1, 2) * 1e5)], 1); _, i0, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vs.append(a[b.ravel()[i0]]); us.append(d.reshape(-1, 2)[i0]); ns.append(vnormals(a, b)[b.ravel()[i0]]); fs.append(inv.reshape(-1, 3) + o_); o_ += len(i0)
wv, wf, wn = things.wisps(h); top = us[1][np.argmax(vs[1][:, 1])]; vs.append(wv); fs.append(wf + o_); ns.append(wn); us.append(top + np.c_[0 * wv[:, 0], (wv[:, 1] - wv[:, 1].min()) * .1]); V_, U_ = np.concatenate(vs), np.concatenate(us); U_ = np.stack([U_[:, 0], 1 - U_[:, 1]], 1); p = Part("hair", V_, np.concatenate(fs), uv=U_, n=np.concatenate(ns), W={"head": np.ones(len(V_))}); p.fix = "hair"; p.mat = "hair"; parts.append(p)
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
d, B, out = best; print(f"атлас {S}: {d / 1000:.2f} пикс/мм на куртке, занято {B.utilization * 100:.0f}%", B.width, B.height)
Vs, Ns, Us, Fs, Pid, WW, o = [], [], [], [], [], [], 0; MU = []; names = h.rig.names + ["handset", "cord", "ticket"]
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
hw = sum(h.W[f"{b}_{s_}"] for b in ("hand", "fingers", "grip", "thumb", "forearm") for s_ in "lr") > .5; hq = [i for i, t in enumerate(h.faces) if hw[list(t)].all()]; ho = put("tmp.x", h.v, [h.faces[i] for i in hq]); ho.modifiers.new("s", "SUBSURF").levels = 1; bpy.context.view_layer.update(); from vira.cloth import read; Hh = read(ho); bpy.data.objects.remove(ho); Hh = (Hh[0], tris(Hh[1]))
high_of = {"head": (HV, HF), "hands": Hh, **{n: high(n) for n in ("cardigan", "blouse", "trousers", "shoes", "handset", "ticket")}}; hobj = {}
def emat(nm, kind):
    mt = bpy.data.materials.new(nm); mt.use_nodes = True; Nn, L = mt.node_tree.nodes, mt.node_tree.links.new; em = Nn.new("ShaderNodeEmission"); ge = Nn.new("ShaderNodeNewGeometry"); ad = Nn.new("ShaderNodeVectorMath"); ad.operation = "ADD"; ad.inputs[1].default_value = (3, 3, 3); L(ge.outputs["Position"], ad.inputs[0]); L(ad.outputs[0], em.inputs[0]); L(em.outputs[0], Nn["Material Output"].inputs[0]); return mt
M0 = emat("hi", 0)
for n, (v, f) in high_of.items(): ob = put("hi." + n, v, f); ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons)); ob.data.materials.append(M0); hobj[n] = ob
s = bpy.context.scene; img = bpy.data.images.new("bake", S, S, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"; lm = bpy.data.materials.new("lo"); lm.use_nodes = True; tn = lm.node_tree.nodes.new("ShaderNodeTexImage"); tn.image = img; lm.node_tree.nodes.active = tn; s.render.bake.use_selected_to_active = True; s.render.bake.margin = 0; s.render.bake.use_clear = True; s.render.bake.normal_space = "OBJECT"; s.world.light_settings.distance = .14; s.cycles.use_denoising = False; s.view_settings.view_transform = "Standard"
def grab(): a = np.empty(S * S * 4, F32); img.pixels.foreach_get(a); return a.reshape(S, S, 4)[::-1, :, :3][m]
Pb, Nb, Ab = P0.copy(), N0.copy(), np.ones(len(P0)); hit = np.zeros(len(P0), bool)
for gr in range(3):
    ps = [p for p in parts if p.high and p.grp == gr]; ids = [parts.index(p) for p in ps]; ff = F_[np.isin(PID, ids)]; u = np.unique(ff); r = np.full(len(V_), -1); r[u] = np.arange(len(u)); lo_ = put("lo", V_[u], r[ff]); lo_.data.polygons.foreach_set("use_smooth", [True] * len(ff)); lo_.data.materials.append(lm); l = lo_.data.uv_layers.new(name="UV"); q = U_[u][r[ff].ravel()].copy(); q[:, 1] = 1 - q[:, 1]; l.data.foreach_set("uv", q.ravel()); w = N_[u]; lo_.data.normals_split_custom_set_from_vertices(np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1).tolist()); bpy.ops.object.select_all(action="DESELECT")
    hobj["handset"].hide_render = hobj["ticket"].hide_render = True      # вещи в руке бывают не всегда: их тень на одежду не запекаем
    for n in {p.high for p in ps}: hobj[n].hide_render = False; hobj[n].select_set(True)
    lo_.select_set(True); bpy.context.view_layer.objects.active = lo_; mm = np.isin(pid, ids); cage = .012 if gr else .016; s.render.bake.cage_extrusion = cage; s.render.bake.max_ray_distance = cage * 2.6
    s.cycles.samples = 1; bpy.ops.object.bake(type="EMIT"); q = grab(); ok = (q.sum(1) > .5) & mm; hit |= ok; q = q - 3; Pb[ok] = np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1)[ok]; s.cycles.samples = 4; bpy.ops.object.bake(type="NORMAL"); q = grab() * 2 - 1; q = np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1); L_ = np.linalg.norm(q, axis=1); ok2 = ok & (L_ > .3); Nb[ok2] = (q / np.maximum(L_, 1e-6)[:, None])[ok2]; s.cycles.samples = 48; bpy.ops.object.bake(type="AO"); q = grab()[:, 0]; Ab[ok] = q[ok]; bpy.data.objects.remove(lo_); bl.log("запечена группа", gr, "попали", f"{ok[mm].mean() * 100:.1f}%" if mm.any() else "")
np.savez(f"{D}/{WHO}-bake.npz", V=V_, N=N_, U=U_, F=F_, PID=PID, J=J_, W=W_, Pb=Pb, Nb=Nb, Ab=Ab, hit=hit, MU=np.concatenate(MU), names=np.array([p.name for p in parts]), mats=np.array([p.mat for p in parts]), bones=np.array(names), gear=np.stack([gearp[x] for x in ("handset", "cord", "ticket")]), **{f"{x}_{y}": Z[x][y] for x in ("handset", "ticket") for y in ("v", "f", "uv", "img")}, lbox=lbox, d=d, S=S, **{"box_" + k: a for k, a in box.items()}); bl.log("сетка и запечка сохранены")
