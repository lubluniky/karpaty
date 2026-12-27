"""Оправа, ресницы, туфли. Сама причёска в updo.py."""
import numpy as np
from scipy.spatial import cKDTree
from vira import human, src; from vira.mesh import tris, vnormals
def sweep(P, r, k=6, closed=False, flat=1., up=None):
    """Трубка по точкам P: k граней, flat — сплющенность вдоль up."""
    P = np.asarray(P, float); m = len(P); tg = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None]; u = np.broadcast_to(np.asarray((0, 0, 1.) if up is None else up, float), P.shape); u = u - (u * tg).sum(1)[:, None] * tg; u /= np.linalg.norm(u, axis=1)[:, None]; s = np.cross(tg, u); a = 2 * np.pi * (np.arange(k) + .5) / k; r = np.broadcast_to(np.asarray(r, float), (m,))
    v = (P[:, None] + (s[:, None] * np.cos(a)[None, :, None] + u[:, None] * np.sin(a)[None, :, None] * flat) * r[:, None, None]).reshape(-1, 3); f = [(i * k + j, i * k + (j + 1) % k, (i + 1) % m * k + (j + 1) % k, (i + 1) % m * k + j) for i in range(m if closed else m - 1) for j in range(k)]
    if not closed: f += [tuple(range(k))[::-1], tuple((m - 1) * k + j for j in range(k))]
    return v, f
def glasses(h, seg=22, k=6):
    """Простая пластмассовая оправа, чуть съехала по носу. Без стёкол: материал актёра непрозрачный. -> v, f"""
    K = h.o["height"] / 1.75; L, R_ = h.eye["l"][0], h.eye["r"][0]; mid = (L + R_) / 2; z0 = mid[2] + h.eye["l"][1] + .0155; y0 = mid[1] - .0035; hw, hh = .0245, .0190; vs, fs, o = [], [], 0
    wrap = lambda p: p - np.stack([0 * p[:, 0], 0 * p[:, 0], 2.6 * p[:, 0] ** 2 + .13 * (p[:, 1] - y0) * -1], 1)
    def add(v, f):
        nonlocal o; vs.append(v); fs.extend([tuple(i + o for i in q) for q in f]); o += len(v)
    cx = (L[0] - R_[0]) / 2 + .0015; from mathutils.bvhtree import BVHTree; bv = BVHTree.FromPolygons(h.v.tolist(), [tuple(f) for f in h.faces if h.W["head"][list(f)].min() > .5])
    for sx in (1, -1):
        a = 2 * np.pi * np.arange(seg) / seg; c, s = np.cos(a), np.sin(a); e = 2 / 2.9; x = np.sign(c) * np.abs(c) ** e * hw; y = np.sign(s) * np.abs(s) ** e * hh; y = y * (1 + .06 * (x / hw)) + .0012 * (x / hw); x = np.where((x < 0) & (y < 0), x * (1 - .30 * np.clip(-y / hh, 0, 1) ** 1.5), x); add(*sweep(wrap(np.stack([sx * (cx + x), y0 + y, 0 * x + z0], 1)), .00175 + .0005 * np.clip(s, 0, 1), k, True, 1.15))
        # дужка идёт по виску и заходит за ухо: ширину берём у черепа, а не у ушей
        def side(y, z, gap, out=False):
            q = bv.ray_cast((sx * .16, y, z), (-sx, 0, 0))[0] if out else bv.ray_cast((sx * .030, y, z), (sx, 0, 0))[0]; return sx * ((abs(q[0]) if q is not None else .070) + gap)
        hinge = wrap(np.array([[sx * (cx + hw + .001), y0 + hh * .45, z0]]))[0]; yl = y0 + hh * .44; zs = np.array([.014, .024, .034, .046, .058, .070]); far_ = abs(side(yl, z0 - .080, .0045)); x0 = abs(hinge[0]) + .0030; ln = lambda z: x0 + (far_ - x0) * (z - .004) / .076
        up_ = max(0, max(abs(side(yl, z0 - z, .0040, True)) - ln(z) for z in zs if z < .055)); T_ = np.array([hinge, hinge + [sx * (.0030 + up_), .0005, -.004], *[[sx * (ln(z) + up_ * (1 - z / .080)), yl, z0 - z] for z in (.030, .055, .080)], [side(y0 + hh * .15, z0 - .105, .0025), y0 + hh * .15, z0 - .105], [side(y0 - .012, z0 - .117, .0015), y0 - .012, z0 - .117]]); print("дужка: вынос, мм", round(up_ * 1000, 1), "у уха", round(far_ * 1000)); add(*sweep(T_, [.0022, .0022, .0018, .0017, .0017, .0019, .0016], 5, False, 1., (sx, 0, 0)))
    for sx in (1, -1):      # носоупоры: оправа стоит на носу, а не входит в него
        a = np.array([sx * (cx - hw * .80), y0 - .0045, z0 - .0005]); add(*sweep(wrap(np.array([a, a + [-sx * .0012, -.0035, -.0045], a + [-sx * .0004, -.0085, -.0050]])), [.0011, .0020, .0016], 5, False, 1., (sx, 0, 0)))
    t = np.linspace(-1, 1, 5); add(*sweep(wrap(np.stack([t * (cx - hw + .0012), y0 + .0062 - .0030 * t * t, 0 * t + z0 + .0012], 1)), .0017, 5)); return np.concatenate(vs), fs
def lashes(h):
    """Свои короткие ресницы: у образца они накладные."""
    v, F, T, FT, W = human.mhclo(h, "mh/eyelashes/eyelashes02/eyelashes02.mhclo"); v = v.copy()
    for s, sx in (("l", 1), ("r", -1)): m = v[:, 0] * sx > 0; c, R = h.eye[s]; q = v[m] - c; r = np.linalg.norm(q, axis=1); r0 = np.percentile(r, 12); up = q[:, 1] > 0; v[m] = c + q * ((r0 + np.maximum(r - r0, 0) * np.where(up, .42, .30) + np.minimum(r - r0, 0)) / r)[:, None]
    return v, F, T, FT, W