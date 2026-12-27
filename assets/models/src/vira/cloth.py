"""Одежда тяжёлой сеткой: python cloth.py ЧАСТЬ КТО   (jacket|jeans, m|f). Оболочка по телу -> ткань Blender -> кэш $KIT/partner/<кто>-<часть>.npz:
v, f — готовая сетка; p0 — те же точки до ткани (по ним рисуем); s — расстояние до ближайшего шва, м; k — к какому куску относится (0 перед и спина, 1 рукава, 2 ворот, 3 капюшон, 4 подкладка, 5 молния, 6 резинка)."""
import os, sys, numpy as np, bpy
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from kit import bl; from kit.sdf import noise as pn, step, F as F32
from vira import human; from vira.mesh import tris, vnormals, take
D = os.environ.get("KIT", "/root/kit") + "/vira"; os.makedirs(D, exist_ok=True)
noise = lambda p, f, seed=0, o=2: pn(np.asarray(p, F32), f, seed, o)
G = lambda a: np.exp(-a * a)
def grid(lo, hi, h): n = [int((b - a) / h) + 1 for a, b in zip(lo, hi)]; return np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing="ij"), -1), n
def cloud(v, n, g): d, i = cKDTree(v).query(g.reshape(-1, 3), workers=8); s = ((g.reshape(-1, 3) - v[i]) * n[i]).sum(1); return (np.sign(s) * d).reshape(g.shape[:3])
def at(A, lo, h, p): return map_coordinates(A, ((p - lo) / h).T, order=1, mode="nearest")
def mc(A, lo, h):
    A = A.copy()
    for i in range(3): q = [slice(None)] * 3; q[i] = [0, -1]; A[tuple(q)] = .02
    from skimage.measure import marching_cubes
    v, f, _, _ = marching_cubes(A, 0.); v = v * h + lo; q = (v[f[:, 0]] + v[f[:, 1]] + v[f[:, 2]]) / 3; e = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); e /= np.linalg.norm(e, axis=1)[:, None] + 1e-12; return (v, f[:, ::-1]) if (at(A, lo, h, q + e * h) < at(A, lo, h, q - e * h)).mean() > .5 else (v, f)
def put(name, v, f):
    me = bpy.data.meshes.new(name); w = np.asarray(v); me.from_pydata(np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1).tolist(), [], np.asarray(f).tolist() if not isinstance(f, list) else f); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def read(o, faces=True):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); w = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", w); w = w.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; return (w, [tuple(p.vertices) for p in e.polygons]) if faces else w
def quads(v, f, size):
    """Ровная сетка из квадратов: ткани нужны одинаковые клетки."""
    o = put("tmp.q", v, f); m = o.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = size; bpy.context.view_layer.update(); r = read(o); bpy.data.objects.remove(o); return r
def cloth(v, f, pin, frames=30, grow=.08, pressure=0., mass=.2, bend=.15, stiff=12., grav=1., body=None, gap=.004, selfc=False, quality=6, air=2., pinstiff=1.):
    s = bpy.context.scene; s.frame_start, s.frame_end = 1, frames; o = put("cloth", v, f); m = o.modifiers.new("cl", "CLOTH"); q = m.settings; q.quality = quality; q.mass = mass; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .5; q.bending_stiffness = bend; q.tension_damping = q.compression_damping = q.shear_damping = 8; q.air_damping = air; q.shrink_min = -grow; q.effector_weights.gravity = grav
    if pressure: q.use_pressure = True; q.uniform_pressure_force = pressure
    if pin is not None:
        g = o.vertex_groups.new(name="pin")
        for lvl in np.unique(np.round(pin, 1)):
            if lvl > .04: g.add([int(i) for i in np.where(np.abs(pin - lvl) < .0501)[0]], float(min(lvl, 1)), "REPLACE")
        q.vertex_group_mass = "pin"; q.pin_stiffness = pinstiff
    c = m.collision_settings; c.use_collision = body is not None; c.collision_quality = 3; c.distance_min = gap; c.use_self_collision = selfc; c.self_distance_min = gap; m.point_cache.frame_end = frames; B = None
    if body is not None: B = put("tmp.b", *body); B.modifiers.new("c", "COLLISION"); B.collision.thickness_outer = gap; B.collision.cloth_friction = 8
    for i in range(1, frames + 1):
        s.frame_set(i)
        if i % 10 == 0: bl.log("ткань, кадр", i)
    w = read(o, False); bpy.data.objects.remove(o); B and bpy.data.objects.remove(B); bl.log("сдвиг ткани, мм: средний", round(float(np.linalg.norm(w - v, axis=1).mean() * 1e3), 1), "наибольший", round(float(np.linalg.norm(w - v, axis=1).max() * 1e3), 1)); return w
def dense(vs, f, level=1):
    out = []
    for v in vs: o = put("tmp.d", v, f); m = o.modifiers.new("s", "SUBSURF"); m.levels = level; bpy.context.view_layer.update(); w, q = read(o); out.append(w); bpy.data.objects.remove(o)
    return out, tris(q)
def rim(f):
    """Вершины на краю сетки."""
    from collections import Counter
    c = Counter(tuple(sorted((q[i], q[(i + 1) % len(q)]))) for q in f for i in range(len(q)) if q[i] != q[(i + 1) % len(q)]); return np.array(sorted({i for e, n in c.items() if n == 1 for i in e}))
def save(who, part, **k): np.savez(f"{D}/{who}-{part}.npz", **k); bl.log("готово", who, part, len(k["v"]), "точек", len(k["f"]), "тр.")
CU = .014      # манжета заходит за запястье, м
ARMS = [f"{b}_{s}" for b in ("upperarm", "forearm", "hand", "fingers", "grip", "thumb") for s in "lr"]
HEM, VEE = .845, 1.285      # подол кофты и низ выреза, в долях роста 1,75
def neckline(v, K, c, ax):
    """Расстояние до края выреза, м: больше нуля — ткань, меньше — вырез. Спереди V, сзади по основанию шеи."""
    e = v - c; t = e @ ax; fr = step(v[:, 2] - c[2], -.02, .05); vee = (np.abs(v[:, 0]) - .009 * K - np.maximum(v[:, 1] - VEE * K, 0) * .335) * .94; vee = np.where(v[:, 1] < VEE * K, .05, vee); ring = .012 * K - t; return np.where(fr > .5, np.minimum(vee, .05), ring) * 1. if False else np.minimum(np.where(fr > .02, vee, .05), ring + .030 * fr)
def cardigan(who):
    """Вязаная кофта на пуговицах: мягкая оболочка по телу, вырез углом, резинка на подоле и манжетах, планка. k: 0 полотно, 1 рукава, 5 планка, 6 резинка."""
    h = human.make(who); K = h.o["height"] / 1.75; f = tris(h.faces); n = vnormals(h.v, f); P = h.rig.pos; arm = sum(h.W[b] for b in ARMS); s_ = .008; lo = np.array([-.56, .76, -.28]) * K; hi = np.array([.56, 1.60, .32]) * K; g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]
    head = h.W["head"] + h.W["jaw"] + sum(h.W[f"lid_{q}"] for q in "lr"); T = (arm < .5) & (head < .35); A = arm >= .45; dt = gaussian_filter(cloud(h.v[T], n[T], g), .024 / s_) - .0165; da = gaussian_filter(cloud(h.v[A], n[A], g), .009 / s_) - (.0125 + .004 * step(-Y, -1.15 * K, -.98 * K))
    # от груди вниз кофта висит, а не облегает: сечение снизу общее для обоих бёдер
    from scipy.ndimage import grey_opening
    dt = grey_opening(dt, size=(int(.13 * K / s_), 1, 3)); dt = gaussian_filter(dt, (1.6, .8, 1.2))      # между грудями и в лопатках вязка натянута прямо
    for j in range(int((1.27 * K - lo[1]) / s_), -1, -1): dt[:, j] = np.minimum(dt[:, j], dt[:, j + 1] + .10 * s_)      # ниже груди полотно висит отвесно
    low = step(-Y, -1.20 * K, -1.00 * K); q = (np.abs(X) / (.206 * K)) ** 2.4 + (np.abs(Z - .000) / (.170 * K)) ** 2.4; box = (q ** (1 / 2.4) - 1) * .13 * K; dt = np.where(low > 0, np.minimum(dt, box + .20 * (1 - low)), dt); da = np.maximum(da, .115 * K - np.abs(X)); d = np.minimum(dt, da) - np.maximum(.030 - np.abs(dt - da), 0) ** 2 / .12; d = gaussian_filter(d, .7); v, t0 = mc(d, lo, s_); v, fq = quads(v, t0, .0068); v = np.asarray(v)
    u = P["hand_l"] - P["forearm_l"]; L = np.linalg.norm(u); u = u / L; w = v * (np.where(v[:, :1] < 0, -1, 1) * [1, 0, 0] + [0, 1, 1]); ua = P["forearm_l"] - P["upperarm_l"]; L1 = np.linalg.norm(ua); ua = ua / L1; tf = (w - P["forearm_l"]) @ u; tu = (w - P["upperarm_l"]) @ ua; isarm = at(da, lo, s_, v) < at(dt, lo, s_, v) + .003; along = np.where(tf > 0, L1 + tf, np.minimum(tu, L1)); end = L1 + L + CU; hem = HEM * K; c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); far = isarm & (np.abs(v[:, 0]) > .20 * K); nk = neckline(v, K, c, ax)
    keep = (v[:, 1] > hem) & ~((along > end) & far) & (nk > 0); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); v, fq, isarm, along, far = take(v, fq, keep, isarm, along, far, biggest=True)
    # ровный край
    e = rim(fq); r_ = e[far[e]]; sg = np.where(v[r_, :1] < 0, -1, 1) * [1, 0, 0] + [0, 1, 1]; v[r_] += (end - along[r_])[:, None] * u * sg; along[r_] = end; r_ = e[~far[e] & (v[e, 1] < 1.0 * K)]; v[r_, 1] = hem
    r_ = e[~far[e] & (v[e, 1] > 1.0 * K)]
    for _ in range(3):      # край выреза: подвинуть на ноль поля по его уклону
        z = neckline(v[r_], K, c, ax); G_ = np.stack([(neckline(v[r_] + .002 * a, K, c, ax) - neckline(v[r_] - .002 * a, K, c, ax)) / .004 for a in np.eye(3)], 1); v[r_] -= (np.clip(z, -.008, .008) / np.maximum((G_ ** 2).sum(1), .3))[:, None] * G_
    nq = vnormals(v, np.concatenate([fq[:, [0, 1, 2]], fq[:, [0, 2, 3]]])); x, y, z = v.T; nk = neckline(v, K, c, ax); front = z > .02; cuff = end - along; hemd = y - hem; edge = np.minimum(np.where(far, cuff, hemd), np.where(far, 1., nk)); plank = front & ~far & ((np.abs(x) < .0145) & (y < VEE * K + .02) | (nk < .021)) | (~far & (nk < .018)); rib = np.where(far, cuff < .052 * K, hemd < .050 * K) & ~plank; hole = np.abs(np.abs(x) - (P["upperarm_l"][0] + .004)) ; hole = np.where((y > 1.17 * K), hole, .05); s = np.minimum(np.where(plank, np.abs(np.abs(x) - .0145), .05), hole); kind = np.where(isarm, 1, 0); kind[rib] = 6; kind[plank] = 5
    base = v - nq * np.where(rib, np.where(far, .0045, -.0010), 0)[:, None] + nq * np.where(plank, .0012, 0)[:, None]
    shoulder = step(y, 1.33 * K, 1.40 * K) * (np.abs(x) < .20 * K); pin = np.maximum(shoulder, np.where(rib, .70, 0)); pin = np.maximum(pin, np.where(isarm, .80 * step(-along, -.24, -.10), 0)); pin = np.maximum(pin, np.where(plank & ~far, .55, 0)); pin = np.maximum(pin, np.where(far, step(-cuff, -.010, -.002), 0)); pin = np.maximum(pin, np.where(far, 0, step(-nk, -.012, -.003)))
    fr = int(os.environ.get("FRAMES", 30)); wv = base if os.environ.get("NOSIM") else cloth(base, fq.tolist(), pin, fr, grow=float(os.environ.get("GROW", .026)), mass=.30, bend=1.6, stiff=12., grav=.12, body=(h.v, f.tolist()), gap=.003, quality=5)
    (wv, p0), t2 = dense([wv, v], fq.tolist(), 1); j = cKDTree(v).query(p0, workers=4)[1]; (sd, sn), _ = dense([np.stack([s, along, edge], 1), np.stack([nk, 0 * nk, 0 * nk], 1)], fq.tolist(), 1); save(who, "cardigan", v=wv, f=t2, p0=p0, s=sd[:, 0], along=sd[:, 1], k=kind[j], edge=sd[:, 2], nk=sn[:, 0])
ARM2 = [f"{b}_{s}" for b in ("forearm", "hand", "fingers", "grip", "thumb") for s in "lr"]
def settle(who, part="cardigan"):
    """Рукав сшит под опущенную руку: в покое руки разведены, и в стойке ткань на плече вставала буфом. Ставим в позу, разглаживаем плечи и низ спины по телу, возвращаем в покой."""
    from vira import poses; from kit.anim import qrot; from scipy.sparse import coo_matrix
    fn = f"{D}/{who}-{part}.npz"; Z = dict(np.load(fn)); Z.setdefault("raw", Z["v"]); v, f = Z["raw"], Z["f"]; h = human.make(who); K = h.o["height"] / 1.75; r = poses.face(h); T = r.fk(poses.stand(r)); names = [b for b in r.names if b in h.W]; W = np.stack([h.W[b] for b in names], 1); W = W / W.sum(1)[:, None]; R_ = {b: np.stack([qrot(T[b][0], e) for e in np.eye(3)], 1) for b in names}; MM = np.array([np.c_[R_[b], T[b][1] - R_[b] @ r.pos[b]] for b in names]); d, i = cKDTree(h.v).query(v, k=12, workers=4); w = 1 / (d + .012) ** 2; w /= w.sum(1)[:, None]; cw = np.einsum("nk,nkj->nj", w, W[i]); e = np.r_[f[:, :2], f[:, 1:], f[:, [2, 0]]]; n = len(v); L_ = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); L_.data[:] = 1; deg = np.asarray(L_.sum(1)).ravel()[:, None]
    for _ in range(90): cw = .4 * cw + .6 * (L_ @ cw) / deg      # веса ровные: иначе под мышкой ткань после возврата в покой рябит
    A = np.einsum("nj,jab->nab", cw, MM); one = lambda x: np.c_[x, np.ones(len(x))]
    p = np.einsum("nab,nb->na", A, one(v)); B = np.einsum("nj,jab,nb->na", W, MM, one(h.v)); bn = vnormals(B, tris(h.faces)); skip = np.stack([h.W[b] for b in ARM2], 1).sum(1) < .5; bt, bn = B[skip], bn[skip]; tree = cKDTree(bt); m = np.zeros(len(p))
    for s in "lr": q = T[f"upperarm_{s}"][1] + [0, -.012, 0]; m = np.maximum(m, step(-np.linalg.norm((p - q) / [1, 1.15, 1], axis=1), -.215 * K, -.120 * K))
    arm = sum(h.W[b] for b in ARMS)[i[:, 0]]; low = step(-v[:, 1], -1.16 * K, -1.04 * K) * step(-p[:, 2], -.045, .005) * (arm < .3); edge = np.zeros(n, bool); edge[rim(f.tolist())] = True; k = (np.maximum(m, low * .8) * ~edge)[:, None]; cap = .012 + .020 * step(v[:, 1], .90 * K, 1.08 * K); p0 = p.copy()
    for it in range(18):
        for _ in range(30): p = p + .6 * k * (L_ @ p / deg - p)
        dd, j = tree.query(p, k=4, workers=4); ww = 1 / (dd + .004); ww /= ww.sum(1)[:, None]; nn = (bn[j] * ww[..., None]).sum(1); nn /= np.linalg.norm(nn, axis=1)[:, None]; sd = ((p - (bt[j] * ww[..., None]).sum(1)) * nn).sum(1); push = np.maximum(.0085 - sd, 0) * np.maximum(m, low) - np.maximum(sd - cap, 0) * low * .5; p = p + nn * push[:, None]
    for _ in range(6): p = p + .5 * k * (L_ @ p / deg - p)
    Z["v"] = np.linalg.solve(A[:, :, :3], (p - A[:, :, 3])[..., None])[..., 0]
    for _ in range(10): Z["v"] = Z["v"] + .5 * k * (L_ @ Z["v"] / deg - Z["v"])
    bl.log("усадка в стойке, мм: плечи", round(float(np.linalg.norm(p - p0, axis=1)[m > .5].max() * 1e3), 1), "низ спины", round(float(np.linalg.norm(p - p0, axis=1)[low > .5].max() * 1e3), 1)); np.savez(fn, **Z)
def blouse(who):
    """Блузка: видна только в вырезе и над ним. Тонкая оболочка и отложной воротничок поверх кофты."""
    from vira.things import sweep
    h = human.make(who); K = h.o["height"] / 1.75; f = tris(h.faces); n = vnormals(h.v, f); P = h.rig.pos; c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); q = np.load(f"{D}/{who}-cardigan.npz"); from mathutils.bvhtree import BVHTree; B = BVHTree.FromPolygons(h.v.tolist(), f.tolist()); s_ = .005; lo = np.array([-.17 * K, 1.10 * K, -.14]); hi = np.array([.17 * K, 1.56 * K, .24]); g, sh = grid(lo, hi, s_); d = gaussian_filter(cloud(h.v, n, g), 2.2) - .0055; v, t = mc(d, lo, s_); t_ = (v - c) @ ax; top = .020 * K; slit = (np.abs(v[:, 0]) < .0035 + np.maximum(0, v[:, 1] - (c[1] - .045 * K)) * .30) & (v[:, 2] > c[2]) & (v[:, 1] > c[1] - .045 * K); v, t = take(v, t, (t_ < top) & ~slit & ((neckline(v, K, c, ax) < .024) | ((v[:, 1] < (VEE + .012) * K) & (np.abs(v[:, 0]) < .050 * K) & (v[:, 2] > c[2]))) & (v[:, 1] > (VEE - .060) * K), biggest=True); e = rim(t); m = e[((v[e] - c) @ ax) > top - .006]; v[m] += (top - (v[m] - c) @ ax)[:, None] * ax; out = [(v, t, np.where(np.abs(v[:, 0]) < .012, 5, 0))]
    # воротничок: стойка по шее, отворот наружу, уголки вниз
    V_ = np.concatenate([q["v"], v]); T_ = BVHTree.FromPolygons(V_.tolist(), np.r_[q["f"], t + len(q["v"])].tolist()); th = np.radians(np.linspace(-158, 158, 61)) ; side = np.array([1., 0, 0]); fw = np.cross(side, ax); rows = []
    for a in th:
        dr = side * np.sin(a) + fw * np.cos(a); hit = B.ray_cast((c + ax * .018 + dr * .16).tolist(), (-dr).tolist()); r0 = ((np.array(hit[0]) - c) @ dr if hit[0] is not None else .055) + .0045; k = np.clip((np.degrees(abs(a)) - 0), 0, 180); tip = np.exp(-((180 - 0 - k) / 1e9) ** 2); fr = np.clip(1 - k / 70, 0, 1); rows.append((a, dr, r0, fr))
    r0 = gaussian_filter(np.array([r[2] for r in rows]), 2.); G_ = []
    for (a, dr, _, fr), r in zip(rows, r0):
        gap = np.clip(.0 + (20 - np.degrees(abs(a))) / 20, 0, 1); line = []
        for dy, dr_, off in ((.004, .000, 0), (.020, .0010, 0), (.026, .0042, 0), (.022, .0085, 0), (.006, .0170, .0045), (-.012 - .012 * fr, .0270 + .006 * fr, .0045), (-.022 - .030 * fr ** .8, .0360 + .013 * fr, .0040)):
            p = c + ax * dy * K + dr * (r + dr_ * K); p = p - ax * gap * .020 * K + side * np.sign(a) * gap * .012
            if off:      # ложится на верхний слой: луч снаружи, иначе ближайшей оказывается блузка под кофтой
                o_ = dr * (.55 + .35 * fr) + ax * (.85 - .35 * fr); o_ = o_ / np.linalg.norm(o_); loc, nn, _, _ = T_.ray_cast((p + o_ * .09).tolist(), (-o_).tolist(), .13)
                if loc is not None: nn = np.array(nn); nn = nn if nn @ o_ > 0 else -nn; p = np.array(loc) + nn * off
            line.append(p)
        G_.append(line)
    G_ = [x for x, a in zip(G_, th) if abs(np.degrees(a)) < 999]; keep = [i for i, a in enumerate(th)]; G_ = np.array(G_); m, k = G_.shape[:2]; o_ = G_[:, 4] - c; o_ = o_ / np.linalg.norm(o_, axis=1)[:, None]; G_[:, 4] = (G_[:, 3] + G_[:, 5]) / 2 + o_ * .0025      # перегиб у края выреза: по соседям, иначе луч проваливается на блузку
    # спереди разрыв: начинаем от 14° с каждой стороны, сзади шов
    idx = np.degrees(th); L_ = np.where(idx < -13)[0][::-1]; R_ = np.where(idx > 13)[0]; order = np.r_[L_, R_[::-1]]; W_ = G_[order]; W_ = gaussian_filter(W_, (.8, 0, 0)); m = len(order); vv = W_.reshape(-1, 3); ff = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(m - 1) for j in range(k - 1)]; o = put("tmp.col", vv, ff); a_ = o.modifiers.new("s", "SOLIDIFY"); a_.thickness = .0016; a_.offset = 1; b_ = o.modifiers.new("d", "SUBSURF"); b_.levels = 2; bpy.context.view_layer.update(); vv, ff = read(o); bpy.data.objects.remove(o); ff = tris(ff); cc = vv[ff].mean(1); nn = np.cross(vv[ff[:, 1]] - vv[ff[:, 0]], vv[ff[:, 2]] - vv[ff[:, 0]]); vol = (nn * vv[ff[:, 0]]).sum(); ff = ff if vol > 0 else ff[:, ::-1]; out.append((vv, ff, np.full(len(vv), 2))); np.savez(f"{D}/{who}-collar.npz", grid=W_)
    vs = np.concatenate([a[0] for a in out]); fs = np.concatenate([out[0][1], out[1][1] + len(out[0][0])]); save(who, "blouse", v=vs, f=fs, p0=vs, s=np.full(len(vs), .05), along=vs[:, 1], k=np.concatenate([a[2] for a in out]), edge=np.ones(len(vs)), n0=np.array([len(out[0][0]), len(out[0][1])]))
def shoes(who):
    """Туфли MakeHuman (CC0) на низком ходу, без носка-гольфа выше щиколотки."""
    h = human.make(who); v, F, T, FT, _ = human.mhclo(h, "mh/clothes/shoes03/shoes03.mhclo"); o = put("tmp.s", v, F); m = o.modifiers.new("s", "SUBSURF"); m.levels = 1; bpy.context.view_layer.update(); w, q = read(o); bpy.data.objects.remove(o); t = tris(q); w = np.array(w); print("туфли: низ", w[:, 1].min().round(4), "верх", w[:, 1].max().round(3)); w[:, 1] = np.maximum(w[:, 1], 0.); save(who, "shoes", v=w, f=t, p0=w, s=np.full(len(w), .05), along=w[:, 1], k=np.where(w[:, 1] < .014, 15, 14), edge=np.ones(len(w)))
def trousers(who):
    """Шерстяные брюки прямого кроя, чуть длинны: ложатся на туфли."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; f = tris(h.faces); n = vnormals(h.v, f); s_ = .010; lo = np.array([-.36, .02, -.26]) * K; hi = np.array([.36, 1.06, .26]) * K; g, sh = grid(lo, hi, s_); Y = g[..., 1]; X = g[..., 0]; arm = sum(h.W[b] for b in ARMS); m = (h.v[:, 1] > .115 * K) & (h.v[:, 1] < 1.10 * K) & (arm < .3)
    d = cloud(h.v[m], n[m], g); j = int((.16 * K - lo[1]) / s_); d[:, :j] = d[:, j:j + 1]; loose = .004; d = gaussian_filter(d, 1.1) - (loose + .009 * step(-Y, -.90 * K, -.74 * K) + .018 * step(-Y, -.60 * K, -.16 * K) + .010 * step(-Y, -.16 * K, -.08 * K)) * K; v, t0 = mc(d, lo, s_); v, fq = quads(v, t0, .0085); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); keep = (v[:, 1] > .045 * K) & (v[:, 1] < .95 * K); v, fq = take(v, fq, keep, biggest=True); e = rim(fq); e = e[v[e, 1] < .2]; v[e, 1] = .045 * K; bt = np.load(f"{D}/{who}-shoes.npz"); wv = cloth(v, fq.tolist(), step(v[:, 1], .90 * K, .955 * K), int(os.environ.get("FRAMES", 34)), grow=.035, mass=.35, bend=2.2, stiff=24., body=(np.r_[h.v, bt["v"]], tris(h.faces).tolist() + (bt["f"] + len(h.v)).tolist()), gap=.003, quality=5)
    (wv, p0), t2 = dense([wv, v], fq.tolist(), 1); y = p0[:, 1]; sd = np.abs(p0[:, 2] - np.interp(y, [.1 * K, .5 * K, .9 * K], [P["foot_l"][2] + .02, P["calf_l"][2], P["thigh_l"][2]])); side = np.where(sd < .03, sd, .05); save(who, "trousers", v=wv, f=t2, p0=p0, s=side, along=y, k=np.zeros(len(p0), int), edge=y - .055 * K)
if __name__ == "__main__": bl.reset(); {"cardigan": cardigan, "blouse": blouse, "shoes": shoes, "trousers": trousers, "settle": settle}[sys.argv[1]](sys.argv[2])
