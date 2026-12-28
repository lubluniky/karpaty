"""Волосы прядями: карточки растут из-под шапки и падают по голове, вороту и куртке. cards(h) -> (v, f, uv 0..1 внутри квадрата волос, n, корень..кончик t). picture(size, цвет) -> RGBA и нормали квадрата: четыре пряди рядом."""
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from kit.sdf import step; from partner.mesh import tris, vnormals
from partner.cloth import D, noise
PLACE = {"hair": (0, 0, 512, 416), "lash": (0, 424, 512, 512)}      # x0, y0, x1, y1 на картинке 512
def place(name, uv, e=1.):
    """Развёртка 0..1 детали -> 0..1 общей картинки волос, с отступом e пикселей."""
    a, b, c, d = PLACE[name]; uv = np.clip(uv, 0, 1); return np.stack([a + e + uv[:, 0] * (c - a - 2 * e), b + e + uv[:, 1] * (d - b - 2 * e)], 1) / 512
def picture(S, col, seed=4, short=False):
    rs = np.random.RandomState(seed); O = 3; H, W = S * O, S * O; a = np.zeros((H, W)); c = np.zeros((H, W, 3)); hgt = np.zeros((H, W)); lane = W / 4; yy = np.arange(H) / H
    for k in range(4):
        n = (70, 54, 40, 26)[k]
        for i in range(n):
            r = (i + .5) / n * 2 - 1 + rs.normal(0, .06); x0 = r * .43; end = rs.uniform(.80, 1.) - .18 * abs(r) ** 2 - (rs.uniform(0, .35) if rs.rand() < .25 else 0); bend = rs.normal(0, .06); wv = rs.uniform(.008, .03); ph = rs.uniform(0, 6.3); conv = 1 - .45 * yy ** 1.5 * (.6 + .4 * abs(r)); x = (k + .5 + x0 * conv + bend * yy ** 2 + wv * np.sin(yy * rs.uniform(5, 11) + ph)) * lane; wd = np.clip(rs.uniform(.9, 2.1) * O * (1 - np.clip((yy - end + .25) / .25, 0, 1)) + .15, .15, None) * (yy < end); lum = np.exp(rs.normal(0, .12)); tint = np.array(col) * lum * (1 + rs.normal(0, .04, 3)); z = rs.rand()
            for y in np.where(yy < end)[0]:
                lo, hi = int(x[y] - wd[y] - 1), int(x[y] + wd[y] + 2); q = np.arange(max(lo, int(k * lane)), min(hi, int((k + 1) * lane)))
                if len(q): u = np.abs(q - x[y]) / max(wd[y], .3); al = np.clip(1.25 - u, 0, 1); on = al * (z + .3) > hgt[y, q] * a[y, q] * .999; sh = np.sqrt(np.clip(1 - np.minimum(u, 1) ** 2, 0, 1)); j = q[on]; c[y, j] = tint * (.62 + .38 * sh[on])[:, None] * (.72 + .28 * min(1, yy[y] / .12)); hgt[y, j] = z + .3 + .25 * sh[on]; a[y, q] = np.maximum(a[y, q], al)
    f = lambda m: m.reshape(S, O, S, O, -1).mean((1, 3)); A = f(a)[..., 0]; C = f(c * a[..., None]) / np.maximum(A, 1e-3)[..., None]; hh = gaussian_filter(f(hgt)[..., 0], .7); gx = np.gradient(hh, axis=1); m = A < .05
    from scipy.ndimage import distance_transform_edt; ii = distance_transform_edt(A < .35, return_distances=False, return_indices=True); C = C[ii[0], ii[1]]; nt = np.stack([-gx * 2.2, np.zeros_like(gx), np.ones_like(gx)], -1); nt /= np.linalg.norm(nt, axis=2)[..., None]; return np.clip(C, 0, 1), np.clip(A * 1.25, 0, 1), nt
def weights(h, v):
    """Волосы держит голова, концы ложатся на грудь и спину."""
    P, K = h.rig.pos, h.o["height"] / 1.75; low = step(-v[:, 1], -(P["head"][1] - .02), -(P["neck"][1] - .10 * K)).astype(float) * .80; return {"head": 1 - low, "chest": low * .85, "neck": low * .15}
def cards(h, seed=None):
    who = h.who; K = h.o["height"] / 1.75; rs = np.random.RandomState(seed or (6 if h.o["male"] else 74)); e = (h.eye["l"][0] + h.eye["r"][0]) / 2; q = {n: np.load(f"{D}/{who}-{n}.npz") for n in ("hat", "jacket")}; f = tris(h.faces); n = vnormals(h.v, f); m = (h.W["head"] + h.W["neck"] + h.W["jaw"]) > .5; P = [h.v[m]]; N = [n[m]]
    for a in ("jacket",): P.append(q[a]["v"]); N.append(vnormals(q[a]["v"], q[a]["f"]))
    P, N = np.concatenate(P), np.concatenate(N); T = cKDTree(P); bn = q["hat"]; L = bn["edge"]; rim = bn["p0"][(L > .004) & (L < .012)]; ctr = np.array([0, 0, e[2] - .085]); ph = np.degrees(np.arctan2(rim[:, 0], rim[:, 2] - ctr[2])); V, F, UV, NN, TT = [], [], [], [], []; o = 0
    def push(p, off):
        d, i = T.query(p, k=6); w = 1 / (d + 1e-3); w /= w.sum(); s = ((p - P[i]) * N[i]).sum(1) @ w; nn = (N[i] * w[:, None]).sum(0); nn /= np.linalg.norm(nn); return (p + nn * max(0, off - s) if d.min() < .06 else p), nn
    def strand(a, length, wd, off, seg, lane, fall=1., out=0., side=0., back=0.):
        nonlocal o
        j = np.argmin(np.abs((ph - a + 180) % 360 - 180)); p = rim[j] + [0, .016, 0]; rd = (p - ctr) * [1, 0, 1]; p = p - rd / np.linalg.norm(rd) * (.0065 + .006 * (back > 0)); p, nn = push(p, -.004); ds = length / seg; pts, ns = [], []; dr = np.array([side, -1., -back])
        for i in range(seg + 1):
            p, nn = push(p, (off * min(1, i / 2) + .0015) if i else -.004); pts.append(p.copy()); ns.append(nn); t = dr - nn * (dr @ nn) * .8 + nn * out * (i == 0); t = t / np.linalg.norm(t); dr = dr * .6 + t * .4 + np.array([rs.normal(0, .05), -.25 * fall, rs.normal(0, .05)]); dr /= np.linalg.norm(dr); p = p + dr * ds
        pts, ns = np.array(pts), np.array(ns); pts = np.vstack([pts[:1], (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4, pts[-1:]]); tg = np.gradient(pts, axis=0); sd = np.cross(tg, ns); sd /= np.linalg.norm(sd, axis=1)[:, None]; t = np.linspace(0, 1, seg + 1); w = wd * (1 - .35 * t ** 2) * (np.clip(.5 + t * 2, 0, 1) if back else 1); lift = np.cross(sd, tg); lift /= np.linalg.norm(lift, axis=1)[:, None]; lift *= np.sign((lift * ns).sum(1))[:, None]; mid = pts + lift * (wd * .12)[None, None] if np.ndim(wd) else pts + lift * wd * (.05 if back else .12)
        V.append(np.stack([pts - sd * w[:, None] / 2, mid, pts + sd * w[:, None] / 2], 1).reshape(-1, 3)); nb = lift + ns * .4; nb /= np.linalg.norm(nb, axis=1)[:, None]; NN.append(np.stack([nb - sd * .45, nb, nb + sd * .45], 1).reshape(-1, 3)); u0, u1 = (lane + .02) / 4, (lane + .98) / 4; UV.append(np.stack([np.tile([u0, (u0 + u1) / 2, u1], seg + 1), np.repeat(t, 3)], 1)); TT.append(np.repeat(t, 3))
        for i in range(seg):
            for k in (0, 1): b = o + i * 3 + k; F.extend([(b, b + 1, b + 3), (b + 1, b + 4, b + 3)])
        o += 3 * (seg + 1)
    if not h.o["male"]:      # волосы убраны назад: от виска над ухом за плечо и по спине, у щёк по три плотные пряди: редкие и узкие читались расчёской
        for sg in (-1, 1):
            for lay, (cnt, off, wd) in enumerate(((9, .004, .040), (5, .010, .040), (3, .016, .026))):
                for i in range(cnt):
                    a = 66 + (180 - 66) * (i + .5 * (lay % 2) + rs.uniform(-.2, .2)) / cnt; fr = np.clip((112 - a) / 46, 0, 1); ln = rs.uniform(.27, .33) * K * (1 - .10 * lay); strand(sg * a, ln, wd * rs.uniform(.85, 1.15) * (1 - .3 * fr), off, 7, rs.randint(0, 3) if lay < 2 else 3, side=-sg * .10 * (1 - fr), back=1.35 * fr)
            for a in (104, 126, 148, 170): strand(sg * a, .20 * K, .062, .0015, 4, 0, side=-sg * .06)      # подшёрсток: закрывает шею до ворота, чтобы сзади не было щели
            for a, ln, wd, bk in ((46, .240, .024, 1.25), (53, .255, .030, 1.15), (60, .270, .032, 1.05), (67, .280, .030, .95)): strand(sg * (a + rs.uniform(-3, 3)), ln * rs.uniform(.85, 1.1), wd, .004, 10, 1, back=bk, fall=.30)
            for a, ln, wd, off, ln_ in ((49, .215, .030, .004, 0), (55, .245, .034, .007, 1), (44, .175, .022, .008, 1)): strand(sg * (a + rs.uniform(-2, 2)), ln * rs.uniform(.92, 1.06), wd, off, 8, ln_, back=.22, fall=.8, side=sg * .05)
    else:
        for sg in (-1, 1):
            for i in range(17): a = 62 + 118 * (i + rs.uniform(-.3, .3)) / 17; strand(sg * a, h.o["hairlen"] * (rs.uniform(.026, .044) if a > 105 else rs.uniform(.020, .034)), rs.uniform(.017, .024), .0015 + .002 * (i % 2), 2, rs.randint(0, 3), side=-sg * .12)
        for a in (-38, -27, -14, 4, 15, 29, 41): strand(a + rs.uniform(-4, 4), rs.uniform(.018, .034), rs.uniform(.011, .017), .002, 2, 3, side=rs.uniform(-.5, .5), out=.15)
    v = np.concatenate(V); i = np.abs((ph[None] - np.degrees(np.arctan2(v[:, 0], v[:, 2] - ctr[2]))[:, None] + 180) % 360 - 180).argmin(1); rd = (v - ctr) * [1, 0, 1]; r_ = np.linalg.norm(rd, axis=1); lim = np.linalg.norm((rim[i] - ctr) * [1, 0, 1], axis=1) - .009
    if not h.o["male"]: k = step(v[:, 1], rim[i, 1] - .010, rim[i, 1] - .002) * np.maximum(0, r_ - lim); v = v - rd / r_[:, None] * k[:, None]      # выше кромки шапки прядь только под шапкой
    return v, np.array(F), np.concatenate(UV), np.concatenate(NN), np.concatenate(TT)
