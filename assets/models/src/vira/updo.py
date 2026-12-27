"""Причёска Віри: волосы зачёсаны назад и собраны в узел на затылке. Всё своё: сетка из линий от кромки волос к узлу, узел скручен жгутом, пряди и седину рисует picture().
Линии идут так, как лежат волосы, поэтому рисунок прядей не ломается нигде, а кромку на лбу рвёт прозрачность корней."""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from vira.mesh import tris, vnormals
MID = np.array([0, .030, -.075])         # середина черепа от точки между глаз: лучи отсюда не задевают ушей
NODE = np.array([0, -.10, -1.])          # куда смотрит узел
# кромка справа от лба до шеи, м от точки между глаз; левая чуть другая
EDGE = np.array([(0, .0660, .014), (.017, .0672, .012), (.033, .0650, .006), (.047, .0565, -.004), (.057, .0435, -.015), (.0625, .0310, -.026), (.069, .0110, -.040), (.077, .0090, -.060), (.080, .0040, -.083), (.074, -.0120, -.099), (.064, -.0240, -.106), (.050, -.0440, -.110), (.026, -.0540, -.114), (0, -.0510, -.117)])
LIFT = np.array([0, 0, 0, .02, .07, .14, .20, .17, .10, .04, 0, 0, 0, 0])      # насколько прядь поднята над прямой дорогой к узлу: обходит ухо сверху
ROWS = np.array([0, .022, .055, .10, .16, .235, .315, .395, .475, .56, .645, .735, .83, .92, 1.]); CUT = 296 / 416         # часть листа под зачёс, ниже — узел
unit = lambda a: a / np.linalg.norm(a, axis=-1)[..., None]
def wave(n, seed, f):
    """Плавный шум по кругу из n точек, f горбов."""
    rs = np.random.RandomState(seed); a = 2 * np.pi * np.arange(n) / n; return sum(rs.normal(0, 1) * np.cos(k * a + rs.uniform(0, 6.3)) for k in range(max(1, f // 2), f + 1)) / np.sqrt(f / 2 + 1)
def shell(h, M=42, rows=ROWS, folds=6):
    from mathutils.bvhtree import BVHTree
    e = (h.eye["l"][0] + h.eye["r"][0]) / 2; w = h.W["head"] + h.W["neck"] + h.W["jaw"]; tr = BVHTree.FromPolygons(h.v.tolist(), [tuple(f) for f in h.faces if w[list(f)].min() > .5]); C = e + MID
    # кромка кольцом: справа и слева, шаг ровный по длине
    P = np.concatenate([EDGE, EDGE[-2:0:-1] * [-1, 1, 1] + [0, .0012, -.0008]]); L = np.r_[LIFT, LIFT[-2:0:-1]]; Q = np.vstack([P, P[:1]]); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]; g = np.linspace(0, s[-1], 512, endpoint=False); q = np.stack([gaussian_filter1d(np.interp(g, s, Q[:, i]), 9, mode="wrap") for i in range(3)], 1); l = gaussian_filter1d(np.interp(g, s, np.r_[L, L[:1]]), 12, mode="wrap"); i = np.round((np.arange(M) + .5) * 512 / M - 512 / M / 2).astype(int) % 512; q, l = q[i], l[i]; q[:, 1] += .0009 * wave(M, 5, 9)
    a = unit(q - MID); b = unit(NODE); om = np.arccos(np.clip(a @ b, -1, 1)); R = len(rows); D = np.zeros((R, M, 3))
    for r, t in enumerate(rows): k = t * .93; D[r] = (np.sin((1 - k) * om)[:, None] * a + np.sin(k * om)[:, None] * b) / np.sin(om)[:, None]; D[r, :, 1] += l * np.sin(np.pi * k) ; D[r] = unit(D[r])
    skin = np.array([[(lambda x: x[3] if x[0] is not None else np.nan)(tr.ray_cast(C.tolist(), d.tolist())) for d in row] for row in D]); bad = ~np.isfinite(skin); skin[bad] = np.nanmedian(skin)
    lay = gaussian_filter(skin, (1.0, M / 48), mode=("nearest", "wrap")); up = np.clip(D[..., 1], 0, 1); full = .0048 + .0070 * up + .0020 * np.clip(-D[..., 2], 0, 1); t = rows[:, None]; k = np.clip(t / .24, 0, 1); k = k * k * (3 - 2 * k); lock = .0011 * wave(M, 7, 13)[None] * k * (1 - .4 * t) + .0007 * wave(M, 9, 21)[None] * k
    rad = np.maximum(lay + full * k + lock, skin + .0016 + .0016 * k); rad[0] = skin[0] - .0012; rad[1] = skin[1] + .0007 + .0003 * wave(M, 3, 17); rad[2] = np.minimum(rad[2], skin[2] + .0030); V = C + D * rad[..., None]
    fs = [(r * M + j, r * M + (j + 1) % M, (r + 1) * M + (j + 1) % M, (r + 1) * M + j) for r in range(R - 1) for j in range(M)]; n = vnormals(V.reshape(-1, 3), tris(fs)); flip = np.sign(((V.reshape(-1, 3) - C) * n).sum(1).mean()); n = (n * flip).reshape(R, M, 3)
    if flip < 0: fs = [f[::-1] for f in fs]
    # лист повторяется folds раз по кругу: на стыке точка двоится
    c = M // folds; js = np.array([f * c + j for f in range(folds) for j in range(c + 1)]); u = np.array([j / c for f in range(folds) for j in range(c + 1)]); W = len(js); v = V[:, js % M].reshape(-1, 3); nn = n[:, js % M].reshape(-1, 3); uv = np.stack([np.tile(u, R), np.repeat(rows, W) * CUT], 1); F = []
    for r in range(R - 1):
        for f in range(folds):
            for j in range(c): x = r * W + f * (c + 1) + j; y = (x, x + 1, x + W + 1, x + W); F.append(y if flip > 0 else y[::-1])
    return v, F, uv, nn, C, V[-1]
def knot(h, C, ring, seg=29, k=6):
    """Узел: жгут, свёрнутый улиткой. Лежит на затылке, середина выступает, форма чуть неровная."""
    K = h.o["height"] / 1.75; z = unit(NODE); x = np.array([1., 0, 0]); y = np.cross(z, x); at = ring.mean(0); a = np.linspace(0, 2 * np.pi * 1.9, seg) + 2.2; t = np.linspace(0, 1, seg); r = (.0335 * (1 - t) ** .8 + .0012) * (1 + .05 * np.sin(a * 1.3 + 1)); thick = (.0205 - .0045 * t) * np.where(t < .1, .55 + 4.5 * t, 1) * (1 + .06 * np.sin(a * 2.1)); out = -.0165 + .0375 * t ** .55
    P = at + K * (np.cos(a) * r)[:, None] * x + K * (np.sin(a) * r * .92)[:, None] * y + K * out[:, None] * z; tg = unit(np.gradient(P, axis=0)); o = unit(np.cross(np.broadcast_to(z, tg.shape), tg)); o *= np.sign(((P - at) * o).sum(1))[:, None]; up = unit(np.cross(tg, o)); up *= np.sign(up @ z)[:, None]; b = 2 * np.pi * np.arange(k + 1) / k; nr = (o[:, None] * np.cos(b)[None, :, None] + up[:, None] * np.sin(b)[None, :, None] * 1.0); v = P[:, None] + nr * (K * thick)[:, None, None] * np.array([1, 1, 1.]); v = v.reshape(-1, 3); W = k + 1
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; uv = np.stack([np.repeat(s / .19, W), np.tile(np.arange(W) / k, seg)], 1); F = []; vs, ns, us = [], [], []; c = 0
    nr = unit(nr).reshape(-1, 3)
    for i in range(seg - 1):      # по длине рисунок повторяется: каждое звено со своими точками, если перешло край листа
        q = np.r_[np.arange(i * W, i * W + W), np.arange((i + 1) * W, (i + 1) * W + W)]; uu = uv[q].copy(); uu[:, 0] -= np.floor((uu[0, 0] + uu[W, 0]) / 2); uu[:, 0] = np.clip(uu[:, 0], 0, 1); vs.append(v[q]); ns.append(nr[q]); us.append(uu); F += [(c + j, c + j + 1, c + W + j + 1, c + W + j) for j in range(k)]; c += 2 * W
    v, n, uv = np.concatenate(vs), np.concatenate(ns), np.concatenate(us); key = np.round(np.c_[v * 1e5, uv * 1e4]).astype(int); _, i0, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); F = [tuple(inv[list(f)]) for f in F]; v, n, uv = v[i0], n[i0], uv[i0]; tip = len(v); end = P[-1] + z * K * .009; last = [inv[c - W + j] for j in range(k)]; v = np.vstack([v, end]); n = np.vstack([n, z]); uv = np.vstack([uv, [uv[last[0], 0], .25]]); F += [(last[j], last[(j + 1) % k], tip) for j in range(k)]
    T = tris(F); fn = np.cross(v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]); turn = (fn * n[T].mean(1)).sum(1).mean() < 0; F = [f[::-1] for f in F] if turn else F; uv[:, 1] = CUT + (.012 + .976 * uv[:, 1]) * (1 - CUT); return v, F, uv, n
def mesh(h, M=42, rows=ROWS):
    """-> точки, треугольники, развёртка 0..1 (верх листа — корни), нормали, сколько точек у зачёса."""
    a, fa, ua, na, C, ring = shell(h, M, rows); b, fb, ub, nb = knot(h, C, ring); f = np.concatenate([tris(fa), tris(fb) + len(a)]); return np.concatenate([a, b]), f, np.concatenate([ua, ub]), np.concatenate([na, nb]), len(a)
def picture(W=512, H=416, seed=3):
    """Лист волос RGBA: сверху зачёс (корни сверху, пряди вниз), снизу жгут узла (пряди вдоль листа). По ширине сходится сам с собой."""
    rs = np.random.RandomState(seed); O = 2; w, hh = W * O, H * O; h0 = int(round(CUT * hh))
    def streak(n, m, along, across, tilt=0):
        a = gaussian_filter(rs.normal(0, 1, (n, m)), (along * O, across * O), mode=("reflect", "wrap")); a /= a.std()
        return np.stack([np.roll(r, int(round(tilt * i))) for i, r in enumerate(a)]) if tilt else a
    def body(n, m, tilt=0): fine, thin, mid, big = (streak(n, m, *x, tilt) for x in ((70, .55), (90, 1.3), (110, 4.), (90, 15.))); return .50 * fine + .55 * thin, .75 * mid, big
    def paint(f, m, b):
        l = np.exp(.115 * f + .075 * m + .05 * b); z = .75 * f + .50 * m + .20 * b; k = np.clip(.18 + .125 * z, .03, .62)[..., None]; dark = 1 - .24 * np.clip(-(m + .4 * f) - .9, 0, 1); return ((np.array([.245, .185, .145]) * (1 - k) + k * np.array([.56, .545, .525]) * .95) * (l * dark)[..., None])
    c = np.zeros((hh, w, 3)); A = np.ones((hh, w)); y = np.arange(h0)[:, None] / h0; f, m, b = body(h0, w); c[:h0] = paint(f, m, b) * (.86 + .14 * np.clip(y / .10, 0, 1))[..., None] * (1 - .42 * np.clip((y - .80) / .20, 0, 1) ** 1.3)[..., None]
    g = lambda s: (lambda a: a / a.std())(gaussian_filter1d(rs.normal(0, 1, w), s * O, mode="wrap")); st = .026 + .012 * g(1.1) + .010 * g(5) + .006 * g(22); A[:h0] = np.clip((y - st[None]) / .012 + .5, 0, 1); A[h0 - 3:h0 + 3] = 1
    n = hh - h0; f, m, b = (x.T[:n] for x in body(w, w, 0)); q = (np.arange(n) + .5) / n * 2 * np.pi; f, m, b = (np.stack([np.roll(r, int(26 * O * np.sin(a / 2))) for r, a in zip(x, q)]) for x in (f, m, b)); top = np.clip(.5 + .5 * np.sin(q - .25), 0, 1); c[h0:] = paint(f, m, b) * (.56 + .50 * top ** .7)[:, None, None]
    o = np.dstack([np.clip(c, 0, 1), A]); return o.reshape(H, O, W, O, 4).mean((1, 3)).astype(np.float32)
def hairdo(h, dense=False):
    """Вид, который ждут кожа и пробы: точки, грани, развёртка, грани развёртки, веса."""
    v, f, uv, n, k = mesh(h, 96, np.interp(np.linspace(0, 1, 37), np.linspace(0, 1, len(ROWS)), ROWS)) if dense else mesh(h); f = [tuple(x) for x in f.tolist()]; return v, f, uv, f, None
