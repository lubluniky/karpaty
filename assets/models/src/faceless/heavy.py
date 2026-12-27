"""Тяжёлые части безбилетника: python heavy.py coat|pants|head|limbs [вид]. Каждая считается сама по себе и ложится в кэш TMP/<вид>-<часть>.npz:
v, f — сетка; p0 — те же точки до симуляции (по ним красим и кроим); c — цвет (N,3), r — шероховатость."""
import os, sys, numpy as np, bpy
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from kit import bl; from kit.anim import Pose; from people import rig; from people.check import body, put
TMP = os.environ.get("KIT", "/root/kit") + "/faceless"; os.makedirs(TMP, exist_ok=True)
step = rig.step; mix = lambda a, b, t: np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]
def noise(p, s, seed=0, octs=3):
    """Гладкий шум по точкам, примерно -1..1. s — частота (число или по осям)."""
    rs = np.random.RandomState(seed); o = 0; a = 1.; q = p * np.asarray(s, float)
    for k in range(octs): G = rs.rand(32, 32, 32) * 2 - 1; o = o + a * map_coordinates(G, (q % 32).T, order=1, mode="grid-wrap"); q = q * 2.03 + 7.1; a *= .5
    return o
def tris(f): return np.array([(p[0], p[i], p[i + 1]) for p in f for i in range(1, len(p) - 1)])
def sdf(v, n, lo, shape, h):
    """Знаковое расстояние до облака точек с нормалями на сетке."""
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(shape[i]) * h for i in range(3)], indexing="ij"), -1).reshape(-1, 3); d, i = cKDTree(v).query(g, workers=-1); s = ((g - v[i]) * n[i]).sum(1); return (np.sign(s) * d).reshape(shape), g
def vnormals(v, t):
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; k = np.cross(b - a, c - a); n = np.zeros_like(v)
    for i in range(3): np.add.at(n, t[:, i], k)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
def mc(F, lo, h):
    from skimage.measure import marching_cubes
    v, f, _, _ = marching_cubes(F, 0.); v = v * h + lo; a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if (((a + b + c) / 3 - v.mean(0)) * np.cross(b - a, c - a)).sum() < 0: f = f[:, ::-1]
    return v, f
def keep(v, f, m):
    f = f[m[f].all(1)]; u = np.unique(f); r = np.full(len(v), -1); r[u] = np.arange(len(u)); f = r[f]; v = v[u]
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    _, l = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (len(v),) * 2), False); k = l == np.bincount(l).argmax(); return (v, f) if k.all() else keep(v, f, k)
def drape(v, f, bv, bf, pin=None, frames=36, grow=.05, mass=.5, bend=.4, stiff=20., gap=.005, selfc=True):
    """Уронить ткань на тело. grow — насколько ткань больше выкройки."""
    s = bpy.context.scene; s.frame_start, s.frame_end = 1, frames; B = put("tmp.body", bv, bf); B.modifiers.new("c", "COLLISION"); B.collision.thickness_outer = gap; B.collision.cloth_friction = 12; o = put("cloth", v, [tuple(x) for x in f.tolist()]); m = o.modifiers.new("cl", "CLOTH"); q = m.settings; q.quality = 5; q.mass = mass; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .4; q.bending_stiffness = bend; q.tension_damping = q.compression_damping = 12; q.air_damping = 3; q.shrink_min = -grow
    if pin is not None: g = o.vertex_groups.new(name="pin"); [g.add([int(i)], float(w), "REPLACE") for i, w in enumerate(pin) if w > .01]; q.vertex_group_mass = "pin"; q.pin_stiffness = 2.
    c = m.collision_settings; c.collision_quality = 2; c.distance_min = gap; c.use_self_collision = selfc; c.self_distance_min = .004; m.point_cache.frame_end = frames
    for i in range(1, frames + 1):
        s.frame_set(i)
        if i % 6 == 0: bl.log('кадр ткани', i)
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); w = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", w); w = w.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; bl.log("ткань", len(v), "точек, сдвиг", np.abs(w - v).max().round(3)); bpy.data.objects.remove(o); bpy.data.objects.remove(B); return w
def dense(vs, f, level=2):
    """Подразбить одинаково несколько наборов точек одной сетки."""
    out = []
    for v in vs: o = put("tmp.d", v, [tuple(x) for x in f.tolist()]); m = o.modifiers.new("s", "SUBSURF"); m.levels = level; bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); w = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", w); q = np.array([tuple(p.vertices) for p in e.polygons]); out.append(w.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]); bpy.data.objects.remove(o)
    return out, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
def save(kind, name, **k): np.savez(f"{TMP}/{kind}-{name}.npz", **k); bl.log("готово", kind, name, {a: b.shape for a, b in k.items()})
def poly(x, y, P, soft=.0015):
    """Мягкая маска многоугольника P в плоскости (x, y): 1 внутри."""
    P = np.asarray(P, float); d = np.full(len(x), 9.); ins = np.zeros(len(x), bool)
    for a, b in zip(P, np.roll(P, -1, 0)):
        e = b - a; w = np.stack([x, y], 1) - a; h = np.clip(w @ e / (e @ e), 0, 1); d = np.minimum(d, np.linalg.norm(w - h[:, None] * e, axis=1)); c = ((a[1] > y) != (b[1] > y)); ins ^= c & (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] + 1e-12) + a[0])
    return step(np.where(ins, d, -d), -soft, soft)
R_ = rig.human(); ARM = lambda W: sum(W[f"{n}_{s}"] for n in ("upperarm", "forearm", "hand", "fingers", "thumb") for s in "lr")
def shell(kind, h=.0135):
    """Поле пальто: туловище, рукава, расширенный подол."""
    v, f = body("male", 2); t = tris(f); n = vnormals(v, t); W = rig.skin(v, R_); a = ARM(W); lo = np.array([-.52, .40, -.28]); sh = tuple(int(x / h) + 1 for x in (1.05, 1.18, .58)); T = (a < .5) & (v[:, 1] < 1.60); A = (a >= .5)
    dt, g = sdf(v[T], n[T], lo, sh, h); da, _ = sdf(v[A], n[A], lo, sh, h); dt = gaussian_filter(dt, .024 / h); da = gaussian_filter(da, .012 / h); y = g[:, 1].reshape(sh); x = g[:, 0].reshape(sh); z = g[:, 2].reshape(sh); up = step(y, 1.36, 1.46)
    dt = dt - (.026 - .030 * up); da = da - (.019 + .006 * step(-y, -1.2, -.95)); k = np.clip((1.02 - y) / .5, 0, 1.2); ax, bz = .196 + .072 * k, .158 + .055 * k; q = np.sqrt((np.abs(x) / ax) ** 2.3 + (np.abs(z - .004) / bz) ** 2.3) ** (2 / 2.3); dt = np.maximum(dt, np.abs(x) - .200); da = np.maximum(da, .150 - np.abs(x)); sk = (q - 1) * np.minimum(ax, bz) * .8; sk = np.where(y < 1.06, sk, sk + (y - 1.06) * 1.2); dt = np.minimum(dt, sk) - .02 * np.exp(-((dt - sk) / .03) ** 2) * (y < 1.12); F = np.minimum(dt, da) - .010 * np.exp(-((dt - da) / .014) ** 2); return mc(F, lo, h), (v, f)
def coat(kind):
    (v, f), (bv, bf) = shell(kind); hem = .47; fore = R_.pos["hand_l"] - R_.pos["forearm_l"]; L = np.linalg.norm(fore); u = fore / L; along = np.maximum(((v * [1, 1, 1] - R_.pos["forearm_l"]) @ u), ((v * [-1, 1, 1] - R_.pos["forearm_l"]) @ u)); arm = (np.abs(v[:, 0]) > .300) & (v[:, 1] > .72)
    v, f = keep(v, f, (v[:, 1] > hem) & ~(arm & (along > L + .022)) & (v[:, 1] + .30 * v[:, 2] < 1.515)); bl.log("выкройка", len(v), len(f)); sm = np.asarray(v)
    lv, lf = body("male", 0); pin = np.clip(step(v[:, 1], 1.41, 1.47), 0, 1); w = sm if os.environ.get('NOSIM') else drape(sm, f, lv, lf, pin, grow=float(os.environ.get('GROW', .008)), bend=float(os.environ.get('BEND', 12)), mass=.7)
    (w, p0), t = dense([w, v], f); n = vnormals(w, t); x, y, z = p0.T; ax = np.abs(x); fr = step(z, -.01, .03); H = np.zeros(len(w))
    lap = poly(ax, y, [(.050, 1.47), (.100, 1.400), (.150, 1.392), (.142, 1.330), (.028, 1.150), (.0, 1.145), (.0, 1.17)], .0022) * fr; rho = np.hypot(x, z + .0); col = step(-rho, -.150, -.146) * step(y, 1.36, 1.40) * (1 - fr) + poly(ax, y, [(.0, 1.56), (.150, 1.56), (.152, 1.445), (.128, 1.402), (.104, 1.408), (.052, 1.478)], .0022) * fr; col = np.clip(col, 0, 1)
    over = step(x, -.0565, -.0535) * np.exp(-np.maximum(x + .055, 0) / .06) * fr * step(-y, -1.165, -1.150); flap = sum(poly(ax * np.cos(.12) - (y - .955) * np.sin(.12) * -1, y - (ax - .125) * -.16, [(.062, .985), (.205, .985), (.200, .925), (.067, .925)], .0022) for _ in (0,)) * fr * (ax < .24)
    groove = lambda d, wd=.0022: np.exp(-(d / wd) ** 2); seam = groove(ax - .172 - (1.4 - y) * .02) * (np.abs(z) < .2) * 0 + groove(x) * (z < -.05) * (y < 1.36) + groove(np.hypot(ax - .186, (y - 1.40) * .55) - .055) * (y > 1.25) * (ax > .15) * .8
    H = .0075 * lap + .0095 * col + .0055 * over + .0045 * flap - .0016 * seam - .0012 * (groove(-.047 - x, .0016) * fr * (y < 1.15)) + .0011 * noise(p0, 38, 3) + .0005 * noise(p0, 160, 4); w = w + n * H[:, None]
    B = []      # пуговицы: два ряда
    for yy in (1.10, .985, .87):
        for xx in (-.020, .085): i = np.argmin((p0[:, 0] - xx) ** 2 + (p0[:, 1] - yy) ** 2 + (p0[:, 2] < .05) * 9); B.append((w[i], n[i]))
    vee = (np.abs(x) < .052 * np.clip((y - 1.165) / .30, 0, 1.1) - .001) & (y > 1.165) & (z > .0); t = t[~vee[t].any(1)]; u = np.unique(t); r = np.full(len(w), -1); r[u] = np.arange(len(u)); w, p0, H, t = w[u], p0[u], H[u], r[t]; lap, col = lap[u], col[u]
    save(kind, "coat", v=w, f=t, p0=p0, H=H, lap=np.maximum(lap, col), btn=np.array(B))
def shirt(kind):
    """Рубашка и галстук в вырезе пальто."""
    v, f = body("male", 2); t = tris(f); n = vnormals(v, t); m = (np.abs(v[:, 0]) < .16) & (v[:, 1] > 1.02) & (v[:, 1] < 1.58); h = .0055; lo = np.array([-.115, 1.09, -.13]); sh = (43, 82, 56); d, g = sdf(v[m], n[m], lo, sh, h); d = gaussian_filter(d, 1.6) - .007; V, F = mc(d, lo, h); y, z = V[:, 1], V[:, 2]; V, F = keep(V, F, (y + .30 * z < 1.530) & (y > 1.11) & (np.abs(V[:, 0]) < .105) & ((z > -.0) | (y > 1.44)) & (z > -.115))
    (w,), t = dense([V], F, 2); p0 = w.copy(); n = vnormals(w, t); x, y, z = w.T; ax = np.abs(x); fr = step(z, .0, .03); band = step(y + .30 * z, 1.470, 1.474); leaf = poly(ax, y, [(.006, 1.482), (.090, 1.545), (.095, 1.47), (.050, 1.408)], .0012) * fr; half = np.where(y > 1.428, .0125 + .006 * step(y, 1.43, 1.47), .012 + .026 * np.clip((1.428 - y) / .28, 0, 1)); tie = step(half - ax, -.0012, .0012) * fr * (y < 1.478); knot = tie * step(y, 1.426, 1.432); H = .003 * band + .0055 * leaf * (1 - tie) + .0045 * tie * np.sqrt(np.clip(1 - (ax / np.maximum(half, 1e-3)) ** 2 * .6, 0, 1)) + .004 * knot + .0014 * noise(p0, 30, 41) * (1 - tie); w = w + n * H[:, None]
    c = np.array([.30, .29, .265]) * (1 + .12 * noise(p0, 22, 42))[:, None]; c = mix(c, np.array([.035, .033, .036]) * (1 + .5 * (np.sin((y + x) * 420) > .75))[:, None], tie); save(kind, "shirt", v=w, f=t, p0=p0, c=c, r=.8 - .35 * tie)
def pants(kind):
    v, f = body("male", 2); t = tris(f); n = vnormals(v, t); h = .012; lo = np.array([-.34, .02, -.24]); sh = (58, 82, 41); m = (v[:, 1] < 1.02) & (v[:, 1] > .125); d, g = sdf(v[m], n[m], lo, sh, h); y = g[:, 1].reshape(sh); j = int((.15 - lo[1]) / h); d[:, :j] = d[:, j:j + 1]; d = gaussian_filter(d, 1.1) - (.016 + .020 * step(-y, -.55, -.12)); V, F = mc(d, lo, h); V, F = keep(V, F, (V[:, 1] > .050) & (V[:, 1] < .93)); lv, lf = body("male", 0); q = np.load(f"{TMP}/{kind}-shoes.npz") if os.path.exists(f"{TMP}/{kind}-shoes.npz") else None; w = drape(V, F, lv, lf, step(V[:, 1], .84, .90), grow=.075, bend=.25, mass=.35, selfc=False)
    (w, p0), t = dense([w, V], F, 2); k = w[:, 1] < .74; f2 = t[k[t].all(1)]; u = np.unique(f2); r = np.full(len(w), -1); r[u] = np.arange(len(u)); w, p0, t = w[u], p0[u], r[f2]; w = w + vnormals(w, t) * (.0006 * noise(p0, 60, 5))[:, None]; save(kind, "pants", v=w, f=t, p0=p0)
if __name__ == "__main__":
    a = sys.argv; bl.reset(); kind = a[2] if len(a) > 2 else "man"; from faceless import flesh; {"coat": coat, "pants": pants, "shirt": shirt, "head": flesh.head, "limbs": flesh.limbs}[a[1]](kind)
