"""Модель: части из полей -> сетка -> атлас -> запечённые текстуры -> скелет и клипы -> glb (meshopt + KTX2).
Высокополигональной сетки нет: нормали, затенение и цвет считаются прямо из поля в каждом пикселе текстуры."""
import os, io, json, struct, subprocess, tempfile, time, numpy as np
from concurrent.futures import ThreadPoolExecutor
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from .sdf import F, V, noise, step
from .anim import Rig, Pose, ID
DRAFT = bool(os.environ.get("DRAFT")); CPU = max(1, len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count()); POOL = ThreadPoolExecutor(CPU)
def ev(f, P, n=65536):
    """Посчитать f(P) кусками на всех ядрах."""
    if len(P) <= n: return np.asarray(f(P), F)
    return np.concatenate(list(POOL.map(lambda i: np.asarray(f(P[i:i + n]), F), range(0, len(P), n))))
def grad(f, P, e): k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F); g = sum(k[i] * ev(f, P + k[i] * F(e))[:, None] for i in range(4)); return g / np.maximum(np.linalg.norm(g, axis=1), 1e-12)[:, None]
def surface(f, lo, hi, vox, coarse=4, crumbs=60):
    """Сетка поверхности f=0. Мелко считаем только рядом с поверхностью."""
    from skimage.measure import marching_cubes, label
    lo, hi = np.asarray(lo, float) - vox * 2, np.asarray(hi, float) + vox * 2; h = vox * coarse; n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing="ij"), -1).reshape(-1, 3).astype(F); c = ev(f, g).reshape(n)
    N = (n - 1) * coarse + 1; big = np.repeat(np.repeat(np.repeat(c[:-1, :-1, :-1], coarse, 0), coarse, 1), coarse, 2); D = np.full(N, 9., F); D[:-1, :-1, :-1] = np.where(big > 0, vox * 4, -vox * 4); near = np.abs(c) < h * 2.2; cell = np.zeros(n - 1, bool)
    for a in (0, 1):
        for b in (0, 1):
            for d in (0, 1): cell |= near[a:n[0] - 1 + a, b:n[1] - 1 + b, d:n[2] - 1 + d]
    m = np.zeros(N, bool); m[:-1, :-1, :-1] = np.repeat(np.repeat(np.repeat(cell, coarse, 0), coarse, 1), coarse, 2); ix = np.argwhere(m); D[m] = ev(f, (lo + ix * vox).astype(F)); D[-1], D[:, -1], D[:, :, -1] = 9, 9, 9
    if D.min() >= 0: raise ValueError("поле нигде не отрицательно: форма не попала в lo..hi или меньше vox")
    v, fa, _, _ = marching_cubes(D, 0.); v = (v * vox + lo).astype(F); fa = fa.astype(np.int64)
    # крошки прочь
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    k, lab = connected_components(coo_matrix((np.ones(len(fa) * 2), (np.r_[fa[:, 0], fa[:, 1]], np.r_[fa[:, 1], fa[:, 2]])), (len(v), len(v))), False); cnt = np.bincount(lab); ok = cnt[lab] >= crumbs
    if not ok.all(): r = np.cumsum(ok) - 1; fa = r[fa[ok[fa].all(1)]]; v = v[ok]
    a, b, c_ = v[fa[:, 0]], v[fa[:, 1]], v[fa[:, 2]]; nn = np.cross(b - a, c_ - a); s = slice(None, None, max(1, len(fa) // 400)); ctr = ((a + b + c_) / 3)[s]; q = nn[s] / np.maximum(np.linalg.norm(nn[s], axis=1), 1e-12)[:, None]
    if (ev(f, (ctr + q * vox * .5).astype(F)) < ev(f, (ctr - q * vox * .5).astype(F))).mean() > .5: fa = fa[:, ::-1]
    return v, fa
def reduce(v, fa, tris, agg=6):
    import fast_simplification as fs
    if len(fa) <= tris: return v, fa
    v, fa = fs.simplify(v.astype(F), fa.astype(np.int32), target_count=int(tris), agg=agg); return clean(v, fa)
def clean(v, fa):
    fa = fa[(fa[:, 0] != fa[:, 1]) & (fa[:, 1] != fa[:, 2]) & (fa[:, 0] != fa[:, 2])]; u = np.unique(fa); r = np.full(len(v), -1); r[u] = np.arange(len(u)); return v[u], r[fa]
def normals(v, fa):
    a, b, c = v[fa[:, 0]], v[fa[:, 1]], v[fa[:, 2]]; n = np.cross(b - a, c - a); L = np.linalg.norm(n, axis=1)[:, None]; n = n / np.maximum(L, 1e-14); out = np.zeros_like(v)
    for i, (p, q, r) in enumerate(((a, b, c), (b, c, a), (c, a, b))): e, g = q - p, r - p; an = np.arccos(np.clip((e * g).sum(1) / np.maximum(np.linalg.norm(e, axis=1) * np.linalg.norm(g, axis=1), 1e-14), -1, 1)); np.add.at(out, fa[:, i], n * an[:, None])
    return (out / np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]).astype(F)
@njit(cache=True)
def _raster(uv, fa, S, pad, tri, bar):
    for t in range(fa.shape[0]):
        ax, ay = uv[fa[t, 0], 0] * S - .5, uv[fa[t, 0], 1] * S - .5; bx, by = uv[fa[t, 1], 0] * S - .5, uv[fa[t, 1], 1] * S - .5; cx, cy = uv[fa[t, 2], 0] * S - .5, uv[fa[t, 2], 1] * S - .5; A = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(A) < 1e-9: continue
        la, lb, lc = np.hypot(cx - bx, cy - by) / abs(A), np.hypot(ax - cx, ay - cy) / abs(A), np.hypot(bx - ax, by - ay) / abs(A)
        for y in range(max(0, int(np.floor(min(ay, by, cy) - pad))), min(S - 1, int(np.ceil(max(ay, by, cy) + pad))) + 1):
            for x in range(max(0, int(np.floor(min(ax, bx, cx) - pad))), min(S - 1, int(np.ceil(max(ax, bx, cx) + pad))) + 1):
                w0 = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / A; w1 = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / A; w2 = 1 - w0 - w1
                if pad == 0:
                    if w0 >= 0 and w1 >= 0 and w2 >= 0: tri[y, x] = t; bar[y, x, 0] = w0; bar[y, x, 1] = w1; bar[y, x, 2] = w2
                elif tri[y, x] < 0 and w0 > -pad * la and w1 > -pad * lb and w2 > -pad * lc: tri[y, x] = t; bar[y, x, 0] = w0; bar[y, x, 1] = w1; bar[y, x, 2] = w2
class Part:
    """Одна часть. f(p) — поле; lo, hi — коробка; vox — шаг сетки; tris — сколько треугольников оставить.
    color(p, n) -> (N,3) цвет как на экране; rough, metal — число или f(p, n); emit(p, n) -> (N,3) свечение.
    detail(p) — мелкий рельеф в метрах (ткань, поры, волокна), только в карту нормалей и щели. density — во сколько раз гуще пиксели текстуры (лицо 2–3).
    skin — имя кости; или список костей (вес по расстоянию); или chain(...)/f(v, rig) -> {кость: веса}.
    ao=False — часть не затеняет остальных. lod — на каких уровнях есть (мелочь вдали выбрасывают: lod=(0,))."""
    def __init__(s, name, f, lo, hi, vox=.006, tris=1000, color=(.5, .5, .5), rough=.8, metal=0., emit=None, detail=None, density=1., skin=None, ao=True, lod=(0, 1, 2), reach=.03, crumbs=60, agg=6):
        s.__dict__.update(name=name, f=f, lo=np.asarray(lo, F), hi=np.asarray(hi, F), vox=vox, tris=tris, color=color, rough=rough, metal=metal, emit=emit, detail=detail, density=density, skin=skin, ao=ao, lod=lod, reach=reach, crumbs=crumbs, agg=agg)
def mirror(part, name=None, skin=None):
    """Та же часть с другой стороны (x -> -x). Кости *_r становятся *_l."""
    m = np.array([-1, 1, 1], F); fl = lambda g: g if not callable(g) else (lambda p, n: g(p * m, n * m)); sw = lambda b: b[:-2] + "_l" if b.endswith("_r") else b
    if skin is None:
        sk = part.skin; skin = sw(sk) if isinstance(sk, str) else [sw(b) for b in sk] if isinstance(sk, (list, tuple)) else (lambda v, rig: {sw(b): w for b, w in sk(v * m, _Mir(rig)).items()}) if callable(sk) else None
    lo, hi = part.lo.copy(), part.hi.copy(); lo[0], hi[0] = -part.hi[0], -part.lo[0]; q = Part(**{**part.__dict__}); q.__dict__.update(name=name or part.name + "_l", f=lambda p: part.f(p * m), lo=lo, hi=hi, color=fl(part.color), rough=fl(part.rough), metal=fl(part.metal), emit=fl(part.emit), detail=(lambda p: part.detail(p * m)) if part.detail else None, skin=skin); return q
class _Mir:      # скелет, отражённый для mirror(): кость *_r лежит там же, где *_l
    def __init__(s, r): s.pos = r.pos; s.par = r.par; s.names = r.names; s.rest = r.rest
def chain(bones, blend=.05, tip=None):
    """Веса вдоль цепочки костей с плавным переходом шириной blend метров у каждого сустава. tip — точка конца последней кости."""
    def f(v, rig):
        P = np.array([rig.pos[b] for b in bones], float); W = np.zeros((len(v), len(bones))); W[:, 0] = 1
        for i in range(1, len(bones)):
            a = P[i] - P[i - 1]; b = (P[i + 1] - P[i]) if i + 1 < len(bones) else (np.asarray(tip, float) - P[i] if tip is not None else a); d = a / (np.linalg.norm(a) + 1e-9) + b / (np.linalg.norm(b) + 1e-9); d /= np.linalg.norm(d) + 1e-9; k = step((v - P[i]) @ d, -blend, blend); W[:, i] = W[:, i - 1] * k; W[:, i - 1] *= 1 - k
        return {b: W[:, i] for i, b in enumerate(bones)}
    return f
def _dist_skin(bones, power=4.):
    def f(v, rig):
        W = {}
        for b in bones:
            a = rig.pos[b]; kids = [rig.pos[c] for c in rig.names if rig.par[c] == b and c in bones]; e = np.mean(kids, 0) if kids else a + 1e-3; ab = e - a; h = np.clip((v - a) @ ab / (ab @ ab + 1e-12), 0, 1); W[b] = 1 / (np.linalg.norm(v - a - h[:, None] * ab, axis=1) + .01) ** power
        return W
    return f
class Model:
    def __init__(s, name, rig=None): s.name, s.rig, s.parts, s.clips, s.extras, s.lods, s.t0 = name, rig, [], {}, {}, [1.], time.time()
    def log(s, *a): print(f"[{s.name} {time.time() - s.t0:5.1f}s]", *a, flush=True)
    def add(s, *parts): s.parts += [p for p in parts if p]; return parts[0] if parts else None
    def clip(s, name, dur, fn, fps=30, loop=True, post=None, events=None):
        """fn(t) -> Pose. post(frames, fps) — правка всех кадров сразу (rig.swing). events: {"hit": 0.32, "step": [0.1, 0.5]} в секундах."""
        n = max(2, int(round(dur * fps)) + 1); fr = [fn(min(i / fps, dur)) for i in range(n)]
        if post: post(fr, fps)
        if loop: fr[-1] = fr[0].copy()
        s.clips[name] = dict(dur=(n - 1) / fps, fps=fps, frames=fr, loop=loop, events=events or {})
    # ---- сетка ----
    def mesh(s):
        import xatlas
        def one(p): v, fa = surface(p.f, p.lo, p.hi, p.vox, crumbs=p.crumbs); k = len(fa); v, fa = reduce(v, fa, p.tris, p.agg); return v, fa, k
        for p in s.parts: p.v, p.fa, k = one(p); s.log(f"{p.name}: {k} -> {len(p.fa)} тр.")
        s.total = sum(len(p.fa) for p in s.parts); s.log("всего", s.total, "треугольников")
    def atlas(s, S, pad=3):
        S = S // 2 if DRAFT else S
        import xatlas; ar = sum(float(np.linalg.norm(np.cross(p.v[p.fa[:, 1]] - p.v[p.fa[:, 0]], p.v[p.fa[:, 2]] - p.v[p.fa[:, 0]]), axis=1).sum()) / 2 * p.density ** 2 for p in s.parts); g = S * (.62 / ar) ** .5; lo, hi, best = g * .55, g * 1.35, None
        def pack(d):
            A = xatlas.Atlas()
            for p in s.parts: A.add_mesh((p.v * p.density).astype(F), p.fa.astype(np.uint32), normals(p.v, p.fa))
            c, o = xatlas.ChartOptions(), xatlas.PackOptions(); c.max_cost = 3.; c.normal_deviation_weight = 1.2; o.padding = pad; o.resolution = S; o.texels_per_unit = d; o.bilinear = True; o.create_image = False; A.generate(c, o); return A
        for _ in range(9):
            d = (lo * hi) ** .5; A = pack(d)
            if A.atlas_count == 1 and max(A.width, A.height) <= S: lo, best = d, (A, d)
            else: hi = d; lo = lo if best else lo * .8
            if best and hi / lo < 1.09: break
        A, d = best; s.log(f"атлас {S}: {d / 1000:.2f} пикс/мм, занято {A.utilization * 100:.0f}%"); vs, ns, us, fs, pid = [], [], [], [], []; o = 0
        for i, p in enumerate(s.parts):
            m, ix, uv = A[i]; uv = uv * np.array([A.width, A.height]) / S; n = normals(p.v, p.fa); vs.append(p.v[m]); ns.append(n[m]); us.append(uv); fs.append(ix.astype(np.int64) + o); pid.append(np.full(len(ix), i)); p.vr = (o, o + len(m)); o += len(m)
        s.V, s.N, s.UV, s.FA, s.PID = np.concatenate(vs).astype(F), np.concatenate(ns).astype(F), np.concatenate(us).astype(F), np.concatenate(fs), np.concatenate(pid); s.S = S
    # ---- текстуры ----
    def field(s, P, skip=None):
        """Общее поле всей модели: для затенения."""
        d = np.full(len(P), .3, F)
        for p in s.parts:
            if not p.ao: continue
            o = np.maximum(np.maximum(p.lo - P, P - p.hi), 0); b = np.sqrt((o * o).sum(1)); m = b < np.minimum(d, .12)
            if m.any(): d[m] = np.minimum(d[m], np.asarray(p.f(P[m]), F))
        return d
    def bake(s, ao=.9, ao_albedo=.55, ao_r=.10):
        S = s.S; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(s.UV.astype(float), s.FA, S, 0., tri, bar); _raster(s.UV.astype(float), s.FA, S, 1.5, tri, bar); m = tri >= 0; T = tri[m]; B = bar[m].astype(F); f3 = s.FA[T]
        P0 = (s.V[f3] * B[..., None]).sum(1); N0 = (s.N[f3] * B[..., None]).sum(1); N0 /= np.maximum(np.linalg.norm(N0, axis=1), 1e-9)[:, None]; pid = s.PID[T]; P1 = P0.copy(); NH = N0.copy(); col = np.zeros_like(P0); rg = np.zeros(len(T), F); mt = np.zeros(len(T), F); em = np.zeros_like(P0)
        for i, p in enumerate(s.parts):
            k = np.where(pid == i)[0]
            if not len(k): continue
            q, n0 = P0[k], N0[k]; t = np.zeros(len(k), F)
            for _ in range(5): t = np.clip(t - ev(p.f, q + n0 * t[:, None]) * .9, -p.reach, p.reach)
            q = q + n0 * t[:, None]; q = np.where((np.abs(t) < p.reach * .98)[:, None], q, P0[k]); px = max(.0006, p.vox * .35); base = grad(p.f, q, px); base = np.where(((base * n0).sum(1) > .05)[:, None], base, n0)
            if p.detail: e = .0007; h = lambda x: -ev(p.detail, x); dg = np.stack([h(q + np.array(a, F) * e) - h(q - np.array(a, F) * e) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], 1) / (2 * e); dg -= (dg * base).sum(1)[:, None] * base; L = np.linalg.norm(dg, axis=1)[:, None]; dg *= np.minimum(1, 1.6 / np.maximum(L, 1e-9)); n = base + dg; n /= np.linalg.norm(n, axis=1)[:, None]
            else: n = base
            P1[k], NH[k] = q, n; call = lambda g, sh: np.broadcast_to(np.asarray(g(q, base) if callable(g) else g, F), sh); col[k] = call(p.color, (len(k), 3)); rg[k] = call(p.rough, (len(k),)); mt[k] = call(p.metal, (len(k),))
            if p.emit is not None: em[k] = call(p.emit, (len(k), 3))
        # затенение: лучи по полусфере через общее поле
        dirs = np.array([(np.cos(a) * r, np.sqrt(1 - r * r), np.sin(a) * r) for a, r in ((0, .0), (.3, .75), (1.55, .75), (2.8, .75), (4.1, .75), (5.3, .75))], F); up = np.where(np.abs(NH[:, 1:2]) < .9, np.array([[0, 1, 0]], F), np.array([[1, 0, 0]], F)); tx = np.cross(up, NH); tx /= np.linalg.norm(tx, axis=1)[:, None]; tz = np.cross(NH, tx); occ = np.zeros(len(T), F); W = 0
        for d in dirs:
            D = tx * d[0] + NH * d[1] + tz * d[2]
            for h, w in ((.012, .5), (.035, 1.), (.08, 1.)): h_ = h * ao_r / .10; occ += w * np.clip(1 - ev(s.field, P1 + D * F(h_) + NH * F(.0015)) / (h_ * (.35 + .65 * d[1])), 0, 1); W += w
        A = np.clip(1 - ao * 1.25 * occ / W, .04, 1); s.log("запечено", f"{m.mean() * 100:.0f}% площади")
        # касательная база ровно как в three.js без tangents
        a, b, c = (s.V[f3[:, i]] for i in range(3)); ua, ub, uc = (s.UV[f3[:, i]] for i in range(3)); e1, e2, d1, d2 = b - a, c - a, ub - ua, uc - ua; qp, rp = np.cross(e2, N0), np.cross(N0, e1); tg = qp * d1[:, :1] + rp * d2[:, :1]; bt = -(qp * d1[:, 1:] + rp * d2[:, 1:]); sc = 1 / np.sqrt(np.maximum(np.maximum((tg ** 2).sum(1), (bt ** 2).sum(1)), 1e-20))[:, None]; M = np.stack([tg * sc, bt * sc, N0], 2).astype(np.float64); M += np.eye(3) * 1e-9
        nt = np.linalg.solve(M, NH[..., None].astype(np.float64))[..., 0]; nt[:, 2] = np.maximum(nt[:, 2], .08); nt /= np.linalg.norm(nt, axis=1)[:, None]; col = np.clip(col, 0, 1) * (1 - ao_albedo * (1 - A[:, None]))
        idx = distance_transform_edt(~m, return_distances=False, return_indices=True)
        def img(x, bg): o = np.zeros((S, S, x.shape[1]), F) + np.asarray(bg, F); o[m] = x; o = o[idx[0], idx[1]]; return Image.fromarray((np.clip(o, 0, 1) * 255 + .5).astype(np.uint8))
        s.tex = dict(color=img(col, (.2,) * 3), normal=img(nt * .5 + .5, (.5, .5, 1)), orm=img(np.stack([A, np.clip(rg, .05, 1), mt], 1), (1, .8, 0)))
        if em.max() > 0: s.tex["emit"] = img(em, (0, 0, 0))
        s.pts = P1
    # ---- скелет ----
    def weights(s):
        n = len(s.V); J = np.zeros((n, 4), np.uint8); W = np.zeros((n, 4), F); W[:, 0] = 1
        if s.rig is None: return J, W
        ix = {b: i for i, b in enumerate(s.rig.names)}
        for p in s.parts:
            a, b = p.vr; v = s.V[a:b].astype(float); sk = p.skin or s.rig.names[0]; d = {sk: np.ones(len(v))} if isinstance(sk, str) else (sk if callable(sk) else _dist_skin(sk))(v, s.rig); K = list(d); M = np.stack([np.broadcast_to(d[k], (len(v),)) for k in K], 1); o = np.argsort(-M, 1)[:, :4]; w = np.take_along_axis(M, o, 1); w[w < w[:, :1] * .02] = 0; w /= w.sum(1)[:, None]; c = o.shape[1]
            J[a:b, :c] = np.array([ix[k] for k in K], np.uint8)[o]; W[a:b, :] = 0; W[a:b, :c] = w
        J[W == 0] = 0; return J, W
    # ---- glb ----
    def save(s, path, lods=(.4, .14), etc1s="", quality=9, raw=False, tex_scale=1.):
        raw = raw or DRAFT
        J, W = s.weights(); B = bytearray(); views, acc = [], []
        def view(b, target=None):
            while len(B) % 4: B.append(0)
            views.append({"buffer": 0, "byteOffset": len(B), "byteLength": len(b), **({"target": target} if target else {})}); B.extend(b); return len(views) - 1
        def ac(a, typ, ct, target=None, mm=False): a = np.ascontiguousarray(a); acc.append({"bufferView": view(a.tobytes(), target), "componentType": ct, "count": len(a), "type": typ, **({"min": np.atleast_1d(a.min(0)).tolist(), "max": np.atleast_1d(a.max(0)).tolist()} if mm else {})}); return len(acc) - 1
        at = {"POSITION": ac(s.V, "VEC3", 5126, 34962, True), "NORMAL": ac(s.N, "VEC3", 5126, 34962), "TEXCOORD_0": ac(s.UV.astype(F), "VEC2", 5126, 34962)}
        if s.rig: at |= {"JOINTS_0": ac(J, "VEC4", 5121, 34962), "WEIGHTS_0": ac(W, "VEC4", 5126, 34962)}
        nodes, meshes, tl = [], [], []; R0 = s.rig; roots = []
        if R0:
            for b in R0.names: nodes.append({"name": b, "translation": R0.rest(b).tolist(), "children": []})
            for i, b in enumerate(R0.names): (nodes[R0.names.index(R0.par[b])]["children"] if R0.par[b] else roots).append(i)
            for n in nodes[:]: n["children"] or n.pop("children")
            ib = np.tile(np.eye(4, dtype=F), (len(R0.names), 1, 1)); ib[:, 3, :3] = [-R0.pos[b] for b in R0.names]; skin = {"inverseBindMatrices": ac(ib.reshape(-1, 16), "MAT4", 5126), "joints": list(range(len(R0.names)))}
        for l, r in enumerate((1., *lods)):
            keep = np.array([l in p.lod or (l > 2 and 2 in p.lod) for p in s.parts]); f = s.FA[keep[s.PID]]; f = f if r == 1 else _lod(s, f, r); meshes.append({"name": f"lod{l}", "primitives": [{"attributes": at, "indices": ac(f.astype(np.uint32).ravel(), "SCALAR", 5125, 34963), "material": 0}]}); nodes.append({"name": f"lod{l}", "mesh": l, **({"skin": 0} if R0 else {})}); roots.append(len(nodes) - 1); tl.append(len(f))
        s.log("уровни", tl); imgs, tex = [], []
        for k in s.tex: b = io.BytesIO(); im = s.tex[k]; im = im.resize((int(im.width * tex_scale),) * 2, Image.LANCZOS) if tex_scale != 1 else im; im.save(b, "PNG"); imgs.append({"bufferView": view(b.getvalue()), "mimeType": "image/png", "name": k}); tex.append({"source": len(imgs) - 1, "sampler": 0})
        T = {k: {"index": i} for i, k in enumerate(s.tex)}; mat = {"name": s.name, "pbrMetallicRoughness": {"baseColorTexture": T["color"], "metallicRoughnessTexture": T["orm"]}, "normalTexture": T["normal"], "occlusionTexture": T["orm"]}
        if "emit" in T: mat |= {"emissiveTexture": T["emit"], "emissiveFactor": [1, 1, 1]}
        anims = []
        for name, c in s.clips.items():
            tm = ac(np.arange(len(c["frames"]), dtype=F) / c["fps"], "SCALAR", 5126, None, True); sm, ch = [], []
            for i, b in enumerate(R0.names):
                q = np.array([f.get(b, ID) for f in c["frames"]]); 
                if np.abs(q - ID).max() > 1e-5:
                    for j in range(1, len(q)):
                        if q[j] @ q[j - 1] < 0: q[j] = -q[j]
                    q /= np.linalg.norm(q, axis=1)[:, None]; sm.append({"input": tm, "output": ac(q.astype(F), "VEC4", 5126), "interpolation": "LINEAR"}); ch.append({"sampler": len(sm) - 1, "target": {"node": i, "path": "rotation"}})
                mv = np.array([f.move.get(b, (0, 0, 0)) for f in c["frames"]], float)
                if np.abs(mv).max() > 1e-6: sm.append({"input": tm, "output": ac((mv + R0.rest(b)).astype(F), "VEC3", 5126), "interpolation": "LINEAR"}); ch.append({"sampler": len(sm) - 1, "target": {"node": i, "path": "translation"}})
            anims.append({"name": name, "samplers": sm, "channels": ch})
        g = {"asset": {"version": "2.0", "generator": "karpaty kit"}, "scene": 0, "scenes": [{"nodes": roots, "extras": {"karpaty": {**s.extras, "clips": {k: {"dur": round(c["dur"], 3), "loop": c["loop"], **c["events"]} for k, c in s.clips.items()}}}}], "nodes": nodes, "meshes": meshes, "materials": [mat], "textures": tex, "images": imgs, "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}], "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": 0}], **({"skins": [skin]} if R0 else {}), **({"animations": anims} if anims else {})}
        while len(B) % 4: B.append(0)
        g["buffers"][0]["byteLength"] = len(B); j = json.dumps(g, ensure_ascii=True).encode(); j += b" " * (-len(j) % 4); raw_b = struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B); os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        if raw: open(path, "wb").write(raw_b)
        else:
            d = tempfile.mkdtemp(); open(d + "/a.glb", "wb").write(raw_b); cmd = [os.environ.get("KIT", "/cache/kit") + "/gltfpack", "-i", d + "/a.glb", "-o", path, "-kn", "-km", "-ke", "-cc", "-vt", "14", "-vn", "10", "-tc", "-tq", str(quality), "-tj", str(CPU)] + (["-tu", ",".join(x for x in ("color", "normal", "attrib") if x not in etc1s)] if etc1s != "all" else []); r = subprocess.run(cmd, capture_output=True, text=True); print(r.stdout[-400:], r.stderr[-800:])
            if r.returncode: raise SystemExit("gltfpack не справился")
        s.log("готово:", path, f"{os.path.getsize(path) / 1e6:.2f} МБ"); json.dump({"id": s.name, "tris": tl, "clips": g["scenes"][0]["extras"]["karpaty"]["clips"]}, open(path[:-4] + ".json", "w"), ensure_ascii=False, indent=1)
def _lod(s, f, r):
    """Упростить готовую сетку, не трогая вершин: общие буферы для всех уровней."""
    from ._simplify import simplify; return simplify(s.V, s.N, s.UV, f, r)
