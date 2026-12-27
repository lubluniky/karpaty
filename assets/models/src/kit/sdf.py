"""Лепка полями расстояний. Точки p: (N,3) float32, метры, Y вверх, лицо на +Z. Каждая функция возвращает (N,) расстояний."""
import numpy as np
from numba import njit
F = np.float32
def V(a): return np.asarray(a, F)
def hexc(h): h = h.lstrip("#"); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], F)      # цвет как на экране (sRGB)
# ---------- шум ----------
@njit(nogil=True, fastmath=True, cache=True)
def _h(i, j, k, s):
    n = np.uint32(i * 374761393 + j * 668265263 + k * 1440662683 + s * 1274126177); n = np.uint32((n ^ (n >> np.uint32(13))) * np.uint32(1274126177)); return np.uint32(n ^ (n >> np.uint32(16)))
@njit(nogil=True, fastmath=True, cache=True)
def _g(h, x, y, z):
    h = h & 15; u = x if h < 8 else y; v = y if h < 4 else (x if h == 12 or h == 14 else z); return (u if h & 1 == 0 else -u) + (v if h & 2 == 0 else -v)
@njit(nogil=True, fastmath=True, cache=True)
def _perlin(p, f, seed, octv, gain, ridge, out):
    for n in range(p.shape[0]):
        a = 1.; t = 0.; r = 0.; fx, fy, fz = f[0], f[1], f[2]
        for o in range(octv):
            x, y, z = p[n, 0] * fx + o * 17.3, p[n, 1] * fy + o * 9.1, p[n, 2] * fz + o * 5.7; i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); x -= i; y -= j; z -= k
            u, v, w = x * x * x * (x * (x * 6 - 15) + 10), y * y * y * (y * (y * 6 - 15) + 10), z * z * z * (z * (z * 6 - 15) + 10); s = seed + o; c = 0.
            for dx in range(2):
                for dy in range(2):
                    for dz in range(2): c += (u if dx else 1 - u) * (v if dy else 1 - v) * (w if dz else 1 - w) * _g(_h(i + dx, j + dy, k + dz, s), x - dx, y - dy, z - dz)
            r += a * ((1 - 2 * abs(c)) if ridge else c); t += a; a *= gain; fx *= 2.03; fy *= 2.03; fz *= 2.03
        out[n] = r / t
def _f3(f): return np.asarray([f] * 3 if np.isscalar(f) else f, np.float64)
def noise(p, f=1., seed=0, oct=1, gain=.5): o = np.empty(len(p), F); _perlin(p, _f3(f), seed, oct, gain, False, o); return o      # примерно -0.7..0.7; f можно задать по осям: (60, 4, 60) — волокна вдоль Y
def ridged(p, f=1., seed=0, oct=1, gain=.5): o = np.empty(len(p), F); _perlin(p, _f3(f), seed, oct, gain, True, o); return o      # гребни, складки, кора
@njit(nogil=True, fastmath=True, cache=True)
def _voro(p, f, seed, a, b, c):
    for n in range(p.shape[0]):
        x, y, z = p[n, 0] * f[0], p[n, 1] * f[1], p[n, 2] * f[2]; i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z)); d1 = 9.; d2 = 9.; h1 = np.uint32(0)
        for dx in range(-1, 2):
            for dy in range(-1, 2):
                for dz in range(-1, 2):
                    h = _h(i + dx, j + dy, k + dz, seed); qx = i + dx + (h & 1023) / 1023. - x; qy = j + dy + ((h >> 10) & 1023) / 1023. - y; qz = k + dz + ((h >> 20) & 1023) / 1023. - z; d = np.sqrt(qx * qx + qy * qy + qz * qz)
                    if d < d1: d2 = d1; d1 = d; h1 = h
                    elif d < d2: d2 = d
        a[n] = d1; b[n] = d2; c[n] = (h1 & 65535) / 65535.
def voro(p, f=1., seed=0): a, b, c = (np.empty(len(p), F) for _ in range(3)); _voro(p, _f3(f), seed, a, b, c); return a, b, c      # до центра, до второго, случайное число ячейки; край = b-a
# ---------- операции ----------
def smax(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.maximum(a, b) + h * h * k * .25
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def union(k, *ds):
    r = ds[0]
    for d in ds[1:]: r = smin(r, d, k)
    return r
def cut(a, b, k=.004): return smax(a, -b, k)      # из a вырезать b
def shell(d, t): return np.abs(d) - t
def step(x, a, b): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)      # плавная ступенька, a может быть больше b
def mix(a, b, t):
    a, b, t = np.asarray(a, F), np.asarray(b, F), np.asarray(t, F)
    if t.ndim == 1 and (a.ndim == 2 or b.ndim == 2 or a.shape == (3,)): t = t[:, None]
    return a + (b - a) * t
# ---------- положение ----------
def euler(x=0, y=0, z=0):
    """Матрица поворота, градусы, порядок Z·Y·X (сначала X)."""
    x, y, z = np.radians([x, y, z]); cx, sx, cy, sy, cz, sz = np.cos(x), np.sin(x), np.cos(y), np.sin(y), np.cos(z), np.sin(z)
    return np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
def loc(p, c=(0, 0, 0), r=(0, 0, 0)): """Точки в осях предмета, который стоит в c и повёрнут на r градусов."""; q = p - V(c); return q if not any(r) else (q @ euler(*r).astype(F))
def mx(p): q = p.copy(); q[:, 0] = np.abs(q[:, 0]); return q      # зеркало: лепим только правую (x>0) половину
# ---------- формы ----------
def ell(p, c, r, rot=(0, 0, 0)): q = loc(p, c, rot) / V(r); k0 = np.sqrt((q * q).sum(1)); k1 = np.sqrt(((q / V(r)) ** 2).sum(1)); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def sph(p, c, r): return np.sqrt(((p - V(c)) ** 2).sum(1)) - r
def box(p, c, h, r=.0, rot=(0, 0, 0)): q = np.abs(loc(p, c, rot)) - V(h) + r; return np.sqrt((np.maximum(q, 0) ** 2).sum(1)) + np.minimum(q.max(1), 0) - r
def cap(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb; a, b = V(a), V(b); ab = b - a; h = np.clip((p - a) @ ab / (ab @ ab), 0, 1); return np.sqrt(((p - a - h[:, None] * ab) ** 2).sum(1)) - (ra + (rb - ra) * h)
def cyl(p, a, b, ra, rb=None, r=.0):
    """Цилиндр или усечённый конус от a до b с плоскими торцами, r — скругление кромки."""
    rb = ra if rb is None else rb; a, b = V(a), V(b); ab = b - a; L = float(np.sqrt(ab @ ab)); u = ab / L; t = (p - a) @ u; d = np.sqrt(np.maximum(((p - a) ** 2).sum(1) - t * t, 0)); w = np.clip(t / L, 0, 1); x = d - (ra + (rb - ra) * w) + r; y = np.abs(t - L / 2) - L / 2 + r
    return np.sqrt(np.maximum(x, 0) ** 2 + np.maximum(y, 0) ** 2) + np.minimum(np.maximum(x, y), 0) - r
def torus(p, c, R, r, rot=(0, 0, 0), sq=1.): q = loc(p, c, rot); return np.sqrt((np.hypot(q[:, 0], q[:, 2]) - R) ** 2 + (q[:, 1] / sq) ** 2) - r      # ось Y; sq>1 вытягивает сечение вдоль оси
def spline(pts, n=24):
    """Гладкая кривая через точки (Катмулл-Ром), строки могут нести любые числа: xyz, радиус…"""
    P = np.asarray(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); t = np.linspace(0, len(P) - 3 - 1e-9, n); i = t.astype(int); u = (t - i)[:, None]; a, b, c, d = P[i], P[i + 1], P[i + 2], P[i + 3]
    return .5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u ** 2 + (3 * b - a - 3 * c + d) * u ** 3)
@njit(nogil=True, fastmath=True, cache=True)
def _tube(p, c, r, sq, up, k, D, T, S):
    m = c.shape[0] - 1
    for n in range(p.shape[0]):
        best = 1e9; bt = 0.; bs = 0.; acc = 1e9
        for i in range(m):
            ax, ay, az = c[i]; bx, by, bz = c[i + 1, 0] - ax, c[i + 1, 1] - ay, c[i + 1, 2] - az; qx, qy, qz = p[n, 0] - ax, p[n, 1] - ay, p[n, 2] - az; L = bx * bx + by * by + bz * bz + 1e-12; h = min(max((qx * bx + qy * by + qz * bz) / L, 0.), 1.)
            dx, dy, dz = qx - h * bx, qy - h * by, qz - h * bz; rr = r[i] + (r[i + 1] - r[i]) * h; ux, uy, uz = up[i, 0] + (up[i + 1, 0] - up[i, 0]) * h, up[i, 1] + (up[i + 1, 1] - up[i, 1]) * h, up[i, 2] + (up[i + 1, 2] - up[i, 2]) * h
            s = dx * ux + dy * uy + dz * uz
            if sq < 1.: e = s / sq - s; d = np.sqrt((dx + e * ux) ** 2 + (dy + e * uy) ** 2 + (dz + e * uz) ** 2) - rr; d = d * (sq + (1 - sq) * min(1., np.sqrt(dx * dx + dy * dy + dz * dz) / (rr + 1e-6)) * .6) if d > 0 else d * sq
            else: d = np.sqrt(dx * dx + dy * dy + dz * dz) - rr
            if d < best: best = d; bt = (i + h) / m; sx, sy, sz = by * uz - bz * uy, bz * ux - bx * uz, bx * uy - by * ux; bs = (dx * sx + dy * sy + dz * sz) / (np.sqrt(L) * (rr + 1e-6))
        D[n] = best; T[n] = bt; S[n] = bs
def tube(p, pts, r, flat=1., up=(0, 0, 1), n=0, full=False):
    """Трубка по кривой. r — число или список радиусов в опорных точках. flat<1 сплющивает поперёк up: лента, прядь, лист.
    up — нормаль ленты, одна или по точкам. full=True вернёт (d, t вдоль 0..1, s поперёк -1..1) — удобно для узоров."""
    pts = np.asarray(pts, float); r = np.broadcast_to(np.asarray(r, float), (len(pts),)); up = np.broadcast_to(np.asarray(up, float), (len(pts), 3)); A = np.hstack([pts, r[:, None], up]); A = spline(A, n or max(8, len(pts) * 6)) if len(pts) > 2 or n else A
    u = A[:, 4:7]; tg = np.gradient(A[:, :3], axis=0); tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-9; u = u - (u * tg).sum(1)[:, None] * tg; u /= np.linalg.norm(u, axis=1)[:, None] + 1e-9; D, T, S = (np.empty(len(p), F) for _ in range(3)); _tube(p, A[:, :3], np.maximum(A[:, 3], 1e-4), float(flat), u, 0., D, T, S)
    return (D, T, S) if full else D
def lathe(p, prof, c=(0, 0, 0), rot=(0, 0, 0)):
    """Тело вращения вокруг Y. prof — точки (высота, радиус) снизу вверх, между ними сглажено."""
    q = loc(p, c, rot); P = spline(prof, 48); y = q[:, 1]; r = np.interp(y, P[:, 0], P[:, 1]); d = np.hypot(q[:, 0], q[:, 2]) - r; g = np.gradient(P[:, 1], P[:, 0]); k = 1 / np.sqrt(1 + np.minimum(np.interp(y, P[:, 0], g) ** 2, 9)); return np.maximum(d * k, np.maximum(P[0, 0] - y, y - P[-1, 0]))
