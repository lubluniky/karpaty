"""Одежда тяжёлой сеткой: python cloth.py ЧАСТЬ КТО   (jacket|jeans, m|f). Оболочка по телу -> ткань Blender -> кэш $KIT/partner/<кто>-<часть>.npz:
v, f — готовая сетка; p0 — те же точки до ткани (по ним рисуем); s — расстояние до ближайшего шва, м; k — к какому куску относится (0 перед и спина, 1 рукава, 2 ворот, 3 капюшон, 4 подкладка, 5 молния, 6 резинка)."""
import os, sys, numpy as np, bpy
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from kit import bl; from kit.sdf import noise as pn, step, F as F32
from partner import human; from partner.mesh import tris, vnormals, take
D = os.environ.get("KIT", "/root/kit") + "/partner"; os.makedirs(D, exist_ok=True)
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
JACKET = dict(style="puffer", hem=.895, ease=.034, sleeve=.021, depth=.128, collar=.070, collar_r=.081, close="zip", rib=True, pockets=(), row=.088, grow=.078, press=5., bend=.09, shoulder=-.006, belt=None, grav=.5)
def jacket(who):
    """Верхняя одежда по меркам из описания (jacket = {…}, общее в JACKET; доли роста 1,75 м).
    style: puffer — поперечные швы и пух; quilt — телогрейка, продольная стёжка; plain — гладкая плотная ткань, складки сами.
    hem подол, ease и sleeve свобода тела и рукава, depth полуглубина подола, collar и collar_r высота и радиус ворота, close: zip|buttons, rib резинки, pockets ((x, y, полуширина, полувысота), …), belt высота кулиски на поясе, grav вес ткани."""
    h = human.make(who); J = {**JACKET, **h.o["jacket"]}; CO = J["collar"]; QUILT, PLAIN = J["style"] == "quilt", J["style"] == "plain"; K = h.o["height"] / 1.75; f = tris(h.faces); n = vnormals(h.v, f); P = h.rig.pos; arm = sum(h.W[b] for b in ARMS); s_ = .009; lo = np.array([-.60, min(.80, J["hem"] - .07), -.36]) * K; hi = np.array([.60, 1.68, .38]) * K; g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]
    head = h.W["head"] + h.W["jaw"] + sum(h.W[f"lid_{q}"] for q in "lr"); T = (arm < .5) & (head < .35); A = arm >= .45
    dt = gaussian_filter(cloud(h.v[T], n[T], g), .022 / s_); da = gaussian_filter(cloud(h.v[A], n[A], g), .010 / s_); up = step(Y, 1.40 * K, 1.50 * K)
    dt = dt - J["ease"] * (1 - .35 * up); sw = np.abs(X) - (P['upperarm_l'][0] + J["shoulder"] * K); dt = np.maximum(dt, sw) + np.maximum(.05 - np.abs(dt - sw), 0) ** 2 / .2; hem = J["hem"] * K; zc = .5 * (P["hips"][2] + P["chest"][2]) * (1 if h.o["posture"] else 0) + (0 if h.o["posture"] else .012); q = (np.abs(X) / (h.o["waist"] * K)) ** 2.5 + (np.abs(Z - zc) / (J["depth"] * K)) ** 2.5; box = (q ** (1 / 2.5) - 1) * .125 * K; low = step(-Y, -1.32 * K, -1.12 * K); dt = np.where(low > 0, np.minimum(dt, box + .30 * (1 - low)), dt) if h.o["legacy"] else (lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k))(dt, box + .20 * (1 - step(-Y, -1.44 * K, -1.02 * K)), .06); da = da - J["sleeve"] * (1 - .24 * step(-Y, -1.15 * K, -.98 * K)); da = np.maximum(da, .115 * K - np.abs(X))
    # ворот: труба вокруг шеи, стоит до подбородка
    c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); r = g - c; t = r @ ax; e = r - t[..., None] * ax; col = np.sqrt((e[..., 0] / 1.) ** 2 + ((e - [0, 0, .004]) @ np.array([0, -.30, .955]) / 1.10) ** 2) - (J["collar_r"] + .010 * step(t, .0, .07)) * K; col = np.maximum(np.maximum(col, t - (CO + .012) * K), -t - .05 * K)
    k = .03; m = np.minimum; sm = lambda a, b, k: m(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k); A0 = sm(sm(dt, da, .035), col, .025); A0 = gaussian_filter(A0, .6); v, t0 = mc(A0, lo, s_); bl.log("оболочка", v.shape, v.min(0).round(2), v.max(0).round(2), "поля", [round(float(q.min()), 3) for q in (dt, da, col)]); v, fq = quads(v, t0, .0062); v = np.asarray(v); bl.log("квадраты", len(v), len(fq))
    u = P["hand_l"] - P["forearm_l"]; L = np.linalg.norm(u); u = u / L; mir = np.where(v[:, :1] < 0, -1, 1) * [1, 0, 0] + [0, 1, 1]; w = v * mir; ua = P["forearm_l"] - P["upperarm_l"]; L1 = np.linalg.norm(ua); ua = ua / L1; tf = (w - P["forearm_l"]) @ u; tu = (w - P["upperarm_l"]) @ ua; isarm = at(da, lo, s_, v) < at(dt, lo, s_, v) + .004; iscol = (at(col, lo, s_, v) < .012) & (((v - c) @ ax) > .004)
    bl.log("рукав", int(isarm.sum()), "ворот", int(iscol.sum()), "выше подола", int((v[:, 1] > hem).sum()), "ниже верха", int((((v - c) @ ax) < CO * K).sum()))
    along = np.where(tf > 0, L1 + tf, np.minimum(tu, L1)); keep = (v[:, 1] > hem) & ~((along > L1 + L + CU) & isarm & (v[:, 1] < 1.25 * K)) & (((v - c) @ ax) < CO * K); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); v, fq, isarm, iscol, along, tf = take(v, fq, keep, isarm, iscol, along, tf, biggest=True); nq = vnormals(v, np.concatenate([fq[:, [0, 1, 2]], fq[:, [0, 2, 3]]])); w = v * (np.where(v[:, :1] < 0, -1, 1) * [1, 0, 0] + [0, 1, 1])
    # ровный край: подол, манжеты, ворот
    e = rim(fq); a_ = np.where(iscol[e])[0]; v[e[a_]] += ((CO * K - (v[e[a_]] - c) @ ax)[:, None]) * ax; r_ = e[~iscol[e] & isarm[e] & (v[e, 1] < 1.25 * K)]; sg = np.where(v[r_, :1] < 0, -1, 1) * [1, 0, 0] + [0, 1, 1]; v[r_] += (L1 + L + CU - along[r_])[:, None] * u * sg; along[r_] = L1 + L + CU; r_ = e[~iscol[e] & ~isarm[e] & (v[e, 1] < 1.05 * K)]; v[r_, 1] = hem
    # швы
    x, y, z = v.T; b = J["row"] * K; ph = np.arctan2(x, z); row = (y - hem - .052 * K - .010 * np.cos(ph) * step(y, 1.0 * K, 1.3 * K)) / b; d_row = np.abs(row - np.round(row)) * b; d_row = np.where(row < -.3, .05, d_row); ba = .082 * K; ra = (L1 + L + CU - .050 * K - along) / ba; d_arm = np.abs(ra - np.round(ra)) * ba; d_arm = np.where(ra < -.3, .05, d_arm); 
    if QUILT or PLAIN:      # телогрейка простёгана вдоль, у гладкой ткани швов по полотну нет
        ql = b; axs = np.where((tf > 0)[:, None], u, ua); ar = w - np.where((tf > 0)[:, None], P["forearm_l"], P["upperarm_l"]); ar = ar - (ar * axs).sum(1)[:, None] * axs; pa = np.arctan2(ar[:, 2], ar @ np.array([1., 0, 0])) * .068 * K; pt = np.sign(x) * np.where(np.abs(ph) < np.pi / 2, np.minimum(np.abs(x), .20 * K), .40 * K - np.minimum(np.abs(x), .20 * K))
        cell = lambda q: np.abs((q / ql) % 1 - .5) * ql; d_row = cell(pt) if QUILT else np.full(len(v), .05); d_arm = cell(pa) if QUILT else np.full(len(v), .05)
    hole = np.abs(at(da, lo, s_, v) - at(dt, lo, s_, v) - .004) / 1.6; hole = np.where((y > 1.15 * K) & (np.abs(x) > .11 * K), hole, .05); tc = (v - c) @ ax; d_col = np.minimum(np.abs(tc - .006), np.abs(tc - .036 * K)); front = z > zc + .01; ZIP = J["close"] == "zip"; zipd = np.where(front, np.abs(np.abs(x) - .013) if ZIP else np.abs(x - .026), .05); side = np.where((np.abs(z - .008) < .03) & ~isarm & (y < 1.25 * K), np.abs(z - .008) * .9, .05)
    s = np.where(iscol, d_col, np.where(isarm, np.minimum(d_arm, hole), np.minimum(np.minimum(d_row, hole), side))); s = np.minimum(s, np.where(isarm, .05, zipd)); hemd = y - hem; cuff = L1 + L + CU - along; rib = (np.where(isarm, cuff < .045 * K, hemd < .045 * K) & ~iscol) if J["rib"] else np.zeros(len(v), bool); zipm = front & (np.abs(x) < .013) & ~isarm if ZIP else np.zeros(len(v), bool); kind = np.where(iscol, 2, np.where(isarm, 1, 0)); kind = np.where(rib, 6, kind); kind = np.where(zipm, 5, kind); edge = np.minimum(np.where(isarm, cuff, hemd), np.where(iscol, CO * K - tc, 1.)); pin = np.clip(step(-s, -.0050, -.0022), 0, 1); pin = np.maximum(pin, step(-edge, -.012, -.004)); pin[zipm] = 1; pin = np.maximum(pin, np.where(rib, .25, 0)); up_ = np.zeros(len(v)); deep = .0085 if not QUILT else .0050; wide = .011 if not QUILT else .0075
    for px, py, pw, ph_ in J["pockets"]:      # накладной карман: приподнят, по краю строчка
        for sx in (-1, 1): r2 = np.maximum(np.abs(x - sx * px * K) - pw * K, np.abs(y - py * K) - ph_ * K); r2 = np.where(front & ~isarm & ~iscol, r2, .05); up_ += .0045 * step(-r2, -.001, .003) + .003 * step(-r2, -.001, .002) * step(y - py * K, ph_ * K * .35, ph_ * K * .35 + .004); s = np.minimum(s, np.abs(r2 + .004)); s = np.minimum(s, np.where(r2 < 0, np.abs(y - py * K - ph_ * K * .35), .05)); kind = np.where((r2 < 0) & (kind == 0), 7, kind)
    if not ZIP: up_ += .0035 * np.where(front & ~isarm, step(-np.abs(x + .002), -.030, -.026), 0)      # планка с пуговицами
    if J["belt"]: bd = np.where(isarm | iscol, .05, np.abs(y - J["belt"] * K)); kind = np.where(bd < .010, 8, kind); an_ = np.arctan2(x, z); w_ = noise(np.stack([np.cos(an_) * 9, np.sin(an_) * 9, y * 3], 1), 1.6, 19, 3); up_ -= .019 * G(bd / .060) + .0030 * w_ * G(bd / .030); s = np.minimum(s, np.abs(bd - .010))
    if PLAIN: pin = np.clip(np.maximum(.55 * step(-edge, -.02, -.004), np.maximum(step(y, P["upperarm_l"][1] + .005, P["upperarm_l"][1] + .045), np.where(iscol, .8, 0))), 0, 1); pin = np.maximum(pin, np.where(kind == 8, .7, 0)); pin = np.maximum(pin, .35 * step(-zipd, -.03, -.01) * ~isarm)
    base = v + nq * up_[:, None] - nq * (deep * (0 if PLAIN else 1) * G(s / wide) + .0018 * PLAIN * G(s / .004) + np.where(rib, np.where(isarm, .006, .010), 0) + np.where(zipm, .004, 0))[:, None]
    bl.log("выкройка", len(v), "точек, закреплено", int((pin > .9).sum())); fr = int(os.environ.get("FRAMES", 34)); wv = base if os.environ.get("NOSIM") else cloth(base, fq.tolist(), pin, fr, grow=J["grow"], pressure=J["press"], bend=J["bend"], **(dict(mass=.30, grav=J["grav"], stiff=24., body=(h.v, f.tolist()), gap=.004, quality=5) if PLAIN else dict(mass=.12, grav=.5, stiff=10.)))
    (wv, p0), t2 = dense([wv, v], fq.tolist(), 1); j = cKDTree(v).query(p0, workers=8)[1]; (sd,), _ = dense([np.stack([s, along, np.zeros(len(s))], 1)], fq.tolist(), 1); save(who, "jacket", v=wv, f=t2, p0=p0, s=sd[:, 0], along=sd[:, 1], k=kind[j], edge=edge[j])
def hood(who):
    """Капюшон лежит на спине: мешок с раскрытым верхом, тот же стёганый крой."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; c = P["neck"] + np.array([0, -.052, -.128]) * K; s_ = .006; lo, hi = c - .21 * K, c + .21 * K; g, sh = grid(lo, hi, s_); q = (g - c) / K; a = np.radians(-24); y, z = q[..., 1] * np.cos(a) - q[..., 2] * np.sin(a), q[..., 1] * np.sin(a) + q[..., 2] * np.cos(a); x = q[..., 0]
    ell = lambda x, y, z, r: (np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2) - 1) * min(r); wide = 1 + .25 * step(y, -.10, .06); body = ell(x / wide, y - .000 + 1.1 * x * x, z + .9 * x * x * -1, (.112, .118, .052)); cav = ell(x / wide, y - .062 + 1.4 * x * x, z - .004, (.088, .070, .026)); neck = np.sqrt(q[..., 0] ** 2 + (q[..., 2] - .128) ** 2) - .088; A = np.maximum(np.maximum(body, -cav), -neck + .0); A = gaussian_filter(A, 1.) * K; v, t0 = mc(A, lo, s_); v, f = quads(v, t0, .0055); f = np.array([r if len(r) == 4 else (*r, r[-1]) for r in f]); nq = vnormals(v, np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])); w = (v - c) / K; y, z, x = w[:, 1] * np.cos(a) - w[:, 2] * np.sin(a), w[:, 1] * np.sin(a) + w[:, 2] * np.cos(a), w[:, 0]
    inner = (ell(x / (1 + .25 * step(y, -.10, .06)), y - .062 + 1.4 * x * x, z - .004, (.088, .070, .026)) < .006) & (y > -.02); near = np.sqrt(w[:, 0] ** 2 + (w[:, 2] - .128) ** 2) < .094; yy = y + 1.1 * x * x; row = (yy - .004) / .058; d = np.abs(row - np.round(row)) * .058; mid = np.abs(np.abs(x) - .034); s = np.minimum(d, mid) * K; s = np.where(inner | near, .05, s); rim = np.abs(ell(x / (1 + .25 * step(y, -.10, .06)), y - .062 + 1.4 * x * x, z - .004, (.088, .070, .026)) - .008); s = np.minimum(s, np.where(near, .05, np.where(rim < .012, rim, .05))); pin = np.clip(step(-s, -.0048, -.0020), 0, 1); pin[near] = 1; pin = np.maximum(pin, np.where(inner, .4, 0)); base = v - nq * (.007 * G(s / .010))[:, None]
    wv = cloth(base, f.tolist(), pin, 26, grow=.075, pressure=4.5, bend=.09, mass=.12, grav=.6, stiff=10.); (wv, p0), t2 = dense([wv, v], f.tolist(), 1); j = cKDTree(v).query(p0, workers=8)[1]; (sd,), _ = dense([np.stack([s, y, x], 1)], f.tolist(), 1); save(who, "hood", v=wv, f=t2, p0=p0, s=sd[:, 0], along=sd[:, 1], k=np.where(inner[j], 4, 3), edge=np.full(len(p0), 1.))
def jeans(who):
    """Джинсы: ткань длиннее ноги, поэтому сама собирается над ботинком и у колена."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; f = tris(h.faces); n = vnormals(h.v, f); s_ = .010; rise = max(1., h.o["jacket"].get("hem", 0) + .075); lo = np.array([-.36, .02, -.26]) * K; hi = np.array([.36, rise + .06, .26]) * K; g, sh = grid(lo, hi, s_); Y = g[..., 1]; X = g[..., 0]; arm = sum(h.W[b] for b in ARMS); m = (h.v[:, 1] > .115 * K) & (h.v[:, 1] < (rise + .10) * K) & (arm < .3)
    d = cloud(h.v[m], n[m], g); j = int((.16 * K - lo[1]) / s_); d[:, :j] = d[:, j:j + 1]; loose, L_ = h.o["loose"], h.o["legs"]; tuck = L_.get("tuck", False); low = L_.get("low", .045); d = gaussian_filter(d, 1.1) + (.034 * step(-Y, -(low + .055) * K, -(low + .012) * K) if tuck else 0) - (np.where(Y > (h.o["jacket"].get("hem", .895) - .03) * K, np.minimum(loose, .004), loose) + L_.get("wide", .020) * step(-Y, -.60 * K, -.16 * K) + .010 * step(-Y, -.16 * K, -.08 * K)) * K; v, t0 = mc(d, lo, s_); v, fq = quads(v, t0, .0085); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); keep = (v[:, 1] > low * K) & (v[:, 1] < rise * K); v, fq = take(v, fq, keep, biggest=True); e = rim(fq); e = e[v[e, 1] < (low + .12) * K]; v[e, 1] = low * K; bt = np.load(f"{D}/{who}-boots.npz"); wv = cloth(v, fq.tolist(), np.maximum(step(v[:, 1], .90 * K, .955 * K), step(-v[:, 1], -(low + .045) * K, -(low + .022) * K) if tuck else 0), int(os.environ.get("FRAMES", 34)), grow=L_.get("grow", .055), mass=.4, bend=L_.get("bend", 4.), stiff=26., body=(np.r_[h.v, bt["v"]], tris(h.faces).tolist() + (bt["f"] + len(h.v)).tolist()), gap=.003, quality=5)
    (wv, p0), t2 = dense([wv, v], fq.tolist(), 1); y = p0[:, 1]; sd = np.abs(p0[:, 2] - np.interp(y, [.1 * K, .5 * K, .9 * K], [P["foot_l"][2] + .02, P["calf_l"][2], P["thigh_l"][2]])); side = np.where(sd < .03, sd, .05); save(who, "jeans", v=wv, f=t2, p0=p0, s=side, along=y, k=np.zeros(len(p0), int), edge=y - .055 * K)
