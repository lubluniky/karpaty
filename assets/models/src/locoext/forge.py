"""Кузница паровоза снаружи: обечайки, листы с вырезами, заклёпки, грязь. Поверх kit/bl, координаты игровые.
Q — подробность: 0 вблизи, 1 издали, 2 силуэт."""
import math, bmesh, bpy, numpy as np
from mathutils import Vector, Matrix
from mathutils.geometry import delaunay_2d_cdt
from kit import bl, scans
Q = 0
def seg(n): return max(6, int(round(n * (1, .55, .32)[Q])))
def V(*a): return Vector(a)
# ---------- шум и грязь ----------
def noise(p, f=1., s=0):
    """Гладкий шум 0..1 в точках p (n, 3)."""
    q = np.asarray(p, float) * f + s * 17.31; i = np.floor(q); u = q - i; u = u * u * (3 - 2 * u); r = 0
    def h(a): x = np.sin(a @ np.array([127.1, 311.7, 74.7])) * 43758.5453; return x - np.floor(x)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + h(i + np.array([a, b, c])) * np.abs(1 - a - u[:, 0]) * np.abs(1 - b - u[:, 1]) * np.abs(1 - c - u[:, 2])
    return r
def fbm(p, f=1., s=0): return (noise(p, f, s) + .5 * noise(p, f * 2.1, s + 1) + .25 * noise(p, f * 4.3, s + 2)) / 1.75
def mix(a, b, t): t = np.clip(t, 0, 1)[:, None]; return np.asarray(a) * (1 - t) + np.asarray(b) * t
# Чёрная краска поверх ржавого скана: оттенок множится на слой paint
BLACK = (.040, .040, .044); RUSTY = (.34, .17, .085); RED = (.42, .075, .05); SOOT = (.045, .045, .05); LIME = (.62, .60, .55)
def grime(base=BLACK, low=1.05, rust=1., s=0):
    """Краска: снизу и по пятнам ржавчина, вертикальные потёки, сверху копоть."""
    def fn(p, n):
        st = p * np.array([1., .12, 1.]); a = fbm(st, 5., s); b = fbm(p, 2.2, s + 5); k = np.clip((a - .46) * 4., 0, 1) * np.clip((b - .35) * 2.5, 0, 1) + np.clip((low - p[:, 1]) * 1.6, 0, .55) * a
        c = mix(base, RUSTY, k * 1.1 * rust); up = np.clip(n[:, 1], 0, 1) * fbm(p, 3., s + 9); return c * (1 - .45 * up)[:, None] * (.75 + .5 * b)[:, None]
    return fn
# ---------- тела вращения ----------
def lath(name, prof, at, axis, layer, n=24, arc=(0, 360), up=None, fn=None, smooth=35, base=(1, 1, 1), var=.0, exact=False):
    """Тело вращения вокруг axis: prof = [(радиус, высота вдоль оси)…]. Лицо наружу, если идти вдоль оси. Развёртка по дуге, без швов коробки. arc — градусы от up."""
    n = n if exact else seg(n); w = Vector(axis).normalized(); u = Vector(up) if up else (Vector((0, 1, 0)) if abs(w.y) < .9 else Vector((0, 0, 1))); u = (u - w * u.dot(w)).normalized(); v = w.cross(u); at = Vector(at); full = abs(arc[1] - arc[0]) >= 359.9; m = scans.L[layer]["m"]
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UV0"); A = [math.radians(arc[0] + (arc[1] - arc[0]) * i / n) for i in range(n + 1)]; rows = []; L = [0.]
    for (r0, h0), (r1, h1) in zip(prof, prof[1:]): L.append(L[-1] + math.hypot(r1 - r0, h1 - h0))
    R = max(r for r, _ in prof); off = (hash_(name) % 97) / 97
    for r, h in prof:
        if r < 1e-6: q = bm.verts.new(at + w * h); rows.append([q] * (n + 1))
        else: q = [bm.verts.new(at + w * h + (u * math.cos(a) + v * math.sin(a)) * r) for a in (A[:-1] if full else A)]; rows.append(q + q[:1] if full else q)
    for j in range(len(prof) - 1):
        for i in range(n):
            q = [(rows[j][i], i, j), (rows[j][i + 1], i + 1, j), (rows[j + 1][i + 1], i + 1, j + 1), (rows[j + 1][i], i, j + 1)]; seen = []; q = [x for x in q if not (x[0] in seen or seen.append(x[0]))]
            if len(q) < 3: continue
            f = bm.faces.new([x[0] for x in q])
            flat = abs(prof[j + 1][0] - prof[j][0]) > abs(prof[j + 1][1] - prof[j][1]) * 1.2
            for l, x in zip(f.loops, q): c = x[0].co - at; l[uv].uv = (c.dot(v) / m + off, c.dot(u) / m + off * .7) if flat else (A[x[1]] * R / m + off, L[x[2]] / m + off * .7)
    o = bl.obj(name, bm, layer, smooth=max(smooth, round_(n)), uv=False); bl.paint(o, base, var, fn=fn); return o
def round_(n): return min(86, 360 / n + 7)      # грани круглого сглажены, торцы остаются острыми
def hash_(s):
    h = 7
    for c in s: h = (h * 31 + ord(c)) % 1000003
    return h
# ---------- листы ----------
def rrect(x0, y0, x1, y1, r=.04, n=3):
    p = []
    n = min(n, 2) if Q == 0 else 1
    for cx, cy, a in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)): p += [(cx + r * math.cos(math.radians(a + 90 * i / n)), cy + r * math.sin(math.radians(a + 90 * i / n))) for i in range(n + 1)]
    return p
def circ(x, y, r, n=12): n = seg(n); return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
def inside(P, x, y):
    c = False
    for (a, b), (d, e) in zip(P, P[1:] + P[:1]):
        if (b > y) != (e > y) and x < (d - a) * (y - b) / (e - b) + a: c = not c
    return c
def edge_dist(P, x, y): 
    m = 9.
    for (a, b), (d, e) in zip(P, P[1:] + P[:1]):
        l = (d - a) ** 2 + (e - b) ** 2 or 1e-9; t = max(0, min(1, ((x - a) * (d - a) + (y - b) * (e - b)) / l)); m = min(m, math.hypot(x - a - t * (d - a), y - b - t * (e - b)))
    return m
def plate(name, out, holes, at, thick, layer, grid=0., fn=None, base=(1, 1, 1), back=False, smooth=35):
    """Лист с вырезами: контур в (u, v), at(u, v, d) -> точка игры, d — глубина от лица внутрь. grid — шаг точек внутри, чтобы легла грязь. back — нужна ли изнанка."""
    out = [tuple(p) for p in out]; holes = [[tuple(p) for p in h] for h in holes]; P = list(out); E = [(i, (i + 1) % len(out)) for i in range(len(out))]
    for h in holes: k = len(P); P += h; E += [(k + i, k + (i + 1) % len(h)) for i in range(len(h))]
    g = grid * (1, 2.5, 99)[Q]
    if g and Q < 2:
        xs, ys = [p[0] for p in out], [p[1] for p in out]; nx, ny = int((max(xs) - min(xs)) / g), int((max(ys) - min(ys)) / g)
        for i in range(1, nx + 1):
            for j in range(1, ny + 1):
                x, y = min(xs) + (max(xs) - min(xs)) * (i - (.25 if j % 2 else .75)) / nx if nx else xs[0], min(ys) + (max(ys) - min(ys)) * j / (ny + 1)
                if inside(out, x, y) and not any(inside(h, x, y) for h in holes) and all(edge_dist(h, x, y) > g * .42 for h in [out] + holes): P.append((x, y))
    v, _, f, _, _, _ = delaunay_2d_cdt([Vector(p) for p in P], E, [], 0, 1e-6); bm = bmesh.new(); F = [bm.verts.new(at(p.x, p.y, 0)) for p in v]; B = {}
    def bk(i):
        if i not in B: B[i] = bm.verts.new(at(v[i].x, v[i].y, thick))
        return B[i]
    keep = []
    for t in f:
        c = sum((v[i] for i in t), Vector((0, 0))) / len(t)
        if inside(out, c.x, c.y) and not any(inside(h, c.x, c.y) for h in holes): keep.append(list(t))
    p0 = Vector(at(v[0].x, v[0].y, 0)); nrm = p0 - Vector(at(v[0].x, v[0].y, 1.)); cnt = {}
    for t in keep:
        a, b, c = (F[i].co for i in t[:3])
        if (b - a).cross(c - a).dot(nrm) < 0: t.reverse()
        bm.faces.new([F[i] for i in t])
        if back: bm.faces.new([bk(i) for i in t[::-1]])
        for x, y in zip(t, t[1:] + t[:1]): cnt[(x, y)] = 1
    if thick:
        for x, y in cnt:
            if (y, x) not in cnt: bm.faces.new([F[y], F[x], bk(x), bk(y)])
    bm.verts.ensure_lookup_table()
    for w in [w for w in bm.verts if not w.link_faces]: bm.verts.remove(w)
    o = bl.obj(name, bm, layer, smooth=smooth); bl.paint(o, base, 0, fn=fn); return o
def side(s, x): return lambda u, v, d: (s * (x - d), v, u)          # лист борта: u вдоль z, v вверх, лицо наружу
def front(z, s=1): return lambda u, v, d: (u, v, z - s * d)          # лист поперёк: лицо вперёд (s=1) или назад (s=-1)
# ---------- крепёж ----------
def line(a, b, step): a, b = Vector(a), Vector(b); n = max(1, round((b - a).length / step)); return [a.lerp(b, i / n) for i in range(n + 1)]
def rivs(name, pts, normal, layer="paint", r=.012, base=BLACK, n=6, h=.55, cap=False):
    """Заклёпки одной группой; normal — вектор или функция точки. Издали не нужны."""
    if Q or not len(pts): return None
    bm = bmesh.new()
    for p in pts:
        c = Vector(p); w = Vector(normal(c) if callable(normal) else normal).normalized(); u = w.orthogonal().normalized(); k = w.cross(u); a = [2 * math.pi * i / n for i in range(n)]
        lo = [bm.verts.new(c + (u * math.cos(t) + k * math.sin(t)) * r) for t in a]
        if not cap:
            t = bm.verts.new(c + w * r * h)
            for i in range(n): bm.faces.new((lo[i], lo[(i + 1) % n], t))
            continue
        hi = [bm.verts.new(c + (u * math.cos(t) + k * math.sin(t)) * r * .62 + w * r * h) for t in a]
        for i in range(n): j = (i + 1) % n; bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
        bm.faces.new(hi)
    o = bl.obj(name, bm, layer, smooth=60); bl.paint(o, base, .35); return o
def hexes(name, pts, normal, r=.016, h=.014, layer="iron", base=(.5, .47, .45)):
    """Гайки."""
    if Q: return None
    return rivs(name, pts, normal, layer, r, base, 6, h / r, True)
def box(name, size, at, layer="paint", base=BLACK, bevel=0, fn=None, var=.15, **k):
    if Q: bevel = 0
    o = bl.box(name, size, at, layer, bevel, **k); bl.paint(o, base, var, fn=fn); return o
def beam(name, a, b, w, h, layer="paint", base=BLACK, up=(0, 1, 0), bevel=0, var=.15):
    """Брусок от a до b: w поперёк, h вдоль up."""
    a, b = Vector(a), Vector(b); d = (b - a); z = d.normalized(); u = Vector(up); u = (u - z * u.dot(z)).normalized(); x = u.cross(z); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.); c = (a + b) / 2
    for v in bm.verts: q = v.co.copy(); v.co = c + x * q.x * w + u * q.y * h + z * q.z * d.length
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel and not Q: bl._bev(bm, min(bevel, min(w, h) * .4), 1)
    o = bl.obj(name, bm, layer); bl.paint(o, base, var); return o
def cyl(name, a, b, r, layer="iron", base=(.6, .58, .55), n=12, r2=None, bevel=.0, var=.15):
    o = bl.cyl(name, a, b, r, layer, r2, seg(n), 0 if Q else bevel); o.data.set_sharp_from_angle(angle=math.radians(round_(seg(n)))); bl.paint(o, base, var); return o
def pipe(name, pts, r, layer="paint", base=BLACK, n=7, bend=.08, k=3, var=.1, fn=None, min_q=2):
    """Труба; тоньше 12 мм издали пропадает."""
    if Q >= min_q or (Q and r < .012): return None
    P = bl.fillet(pts, bend, k if not Q else 1); o = bl.pipe(name, P, r, layer, n=n if not Q else 4, raw=True); o.data.set_sharp_from_angle(angle=math.radians(round_(n if not Q else 4))); bl.paint(o, base, var, fn=fn); return o
def flange(name, at, axis, r, h=.014, bolts=6, layer="paint", base=BLACK, n=16):
    at, w = Vector(at), Vector(axis).normalized(); o = lath(name, [(r, 0), (r, h), (0, h)], at, w, layer, n, base=base, var=.2); u = w.orthogonal().normalized(); v = w.cross(u)
    hexes(name + ".b", [at + w * h + (u * math.cos(t) + v * math.sin(t)) * r * .80 for t in [2 * math.pi * i / bolts for i in range(bolts)]], w, r * .13, r * .10); return o
