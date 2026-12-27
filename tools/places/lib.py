"""Детали станций поверх набора для лепки (assets/models/src/kit/bl.py): доски, срубы, шифер, лампы, таблички, мох, вывод в игру.
Координаты игровые, метры, +Z вперёд, Y вверх. Сетка делится по массивам текстур: train, world и deep (слои сканов; deep — главы 3–5), text — атлас signs, glow — лампочки."""
import sys, os, math, json, random, subprocess; sys.path[:0] = ["assets/models/src", "tools/places"]
import numpy as np, bpy, bmesh
from mathutils import Vector, Matrix, noise
from kit import bl, scans
import signs
OUT = "assets/world/places"; T, W, D = (scans.SETS.get(k, ()) for k in ("train", "world", "deep"))
R = random.Random(333); META = {}; SHEET = signs
# Один материал на слой, оттенок хранит сам предмет: иначе у каждой доски свой материал, и сцена на две тысячи досок собирается минутами.
_mat, _obj, _paint = bl.mat, bl.obj, bl.paint
def _layer(layer, tint=(1, 1, 1), rough=1.): return _mat(layer, (1, 1, 1), rough)
def _made(name, bm, layer=None, *a, **k):
    t = k.pop("tint", (1, 1, 1)); m = _layer(layer, rough=k.get("rough", 1.)) if layer and not isinstance(layer, bpy.types.Material) else None
    if m: m["tint"] = list(t)
    o = _obj(name, bm, layer, *a, **k); o["t"] = list(t); return o
def _tinted(o, *a, **k):
    m = o.data.materials[0] if len(o.data.materials) else None
    if m and "t" in o: m["tint"] = list(o["t"])
    return _paint(o, *a, **k)
bl.mat, bl.obj, bl.paint = _layer, _made, _tinted
def start(name, anchor, sheet=signs):
    """sheet — модуль с атласом надписей главы: signs или signs2."""
    global R, SHEET; SHEET = sheet; bl.reset(); R = random.Random(name); META.clear(); META.update(id=name, anchor=anchor, signs=None if sheet is signs else sheet.__name__, flat=[], clear=[], floors=[], walls=[], doors=[], items=[], stands=[], rooms=[], lamps=[], glass=0)
    for o in bpy.context.scene.world.node_tree.nodes: 
        if o.type == "BACKGROUND": o.inputs[0].default_value = (1, 1, 1, 1); o.inputs[1].default_value = 1.
u = lambda a, b: R.uniform(a, b)
# ---------- дерево ----------
def grime(base=-.5, h=.5, dark=.45, moss=0.):
    """Сырость снизу вверх и зелень на верхних гранях."""
    def f(p, n):
        k = 1 - dark * np.clip(1 - (p[:, 1] - base) / h, 0, 1) ** 1.5; q = np.array([noise.noise(Vector(x * 2.3)) for x in p]); g = np.clip(moss * (n[:, 1] * .7 + .3) * (q * 1.6 + .5), 0, 1)[:, None]; return np.repeat(k[:, None], 3, 1) * (1 - g) + g * np.array([.42, .62, .26])
    return f
def tint(o, f, var=.10): bl.paint(o, var=var, fn=f, seed=R.random()); return o
def plank(name, size, at, layer="planks", rot=(0, 0, 0), t=(1, 1, 1), var=.16, bevel=.004, f=None, wear=.004, grain="auto", cut=0, twist=1.):
    """Доска: кромки не прямые, концы неровные, чуть скручена (twist: 0 — ровная)."""
    ax = max(range(3), key=lambda i: size[i]); L = size[ax]; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.); 
    for v in bm.verts: v.co = Vector([v.co[i] * size[i] for i in range(3)])
    if bevel: bl._bev(bm, min(bevel, min(size) * .3), 1)
    if cut and L > .8: 
        for k in range(1, cut): bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector([(-L / 2 + L * k / cut) if i == ax else 0 for i in range(3)]), plane_no=Vector([float(i == ax) for i in range(3)]))
    s = R.random() * 99; tw = u(-1, 1) * .006 * L * twist; b = u(-1, 1) * .003 * L * twist; o2 = [i for i in range(3) if i != ax]; th = min(o2, key=lambda i: size[i]); wd = [i for i in o2 if i != th][0]
    for v in bm.verts:
        q = v.co[ax] / L * 2; v.co[th] += tw * (v.co[wd] / size[wd]) * q * 2 + b * (1 - q * q); v.co[wd] += wear * noise.noise(Vector((q * L * 1.7 + s, v.co[wd] * 9, s))) * 1.8
        if abs(q) > .96: v.co[ax] += u(-1, 1) * .006
    o = bl.obj(name, bm, layer, at, rot, grain, tint=t, smooth=30); bl.paint(o, var=var, fn=f, seed=R.random()); return o
def broken(name, size, at, layer="planks", end=1, **k):
    """Обломанная доска: рваный конец с щепками."""
    o = plank(name, size, at, layer, cut=0, **k); ax = max(range(3), key=lambda i: size[i]); me = o.data; g = {0: 0, 1: 2, 2: 1}[ax]; sg = -1 if ax == 2 else 1; bm = bmesh.new(); bm.from_mesh(me); e = end * sg; ed = [x for x in bm.edges if abs(x.verts[0].co[g] - x.verts[1].co[g]) < .02]; bmesh.ops.subdivide_edges(bm, edges=ed, cuts=5); L = size[ax]
    for v in bm.verts:
        if v.co[g] * e > L * .45: v.co[g] -= e * (abs(noise.noise(Vector((v.co.x * 31, v.co.y * 31, v.co.z * 31 + 3)))) * .30 + u(0, .05))
    bm.to_mesh(me); bm.free(); return o
def log(name, a, b, r, layer="log", r2=None, n=12, t=(1, 1, 1), f=None, rough=.05, seg=6, ends="log"):
    """Бревно: неровное, с торцами."""
    a, b = Vector(a), Vector(b); d = b - a; r2 = r if r2 is None else r2; s = R.random() * 99; q = Vector((0, 0, 1)).rotation_difference(d.normalized()); bm = bmesh.new(); rings = []; uvl = bm.loops.layers.uv.new("UV0"); m = scans.L[layer]["m"]; g = scans.L[layer]["grain"]
    for i in range(seg + 1):
        t0 = i / seg; c = a + d * t0; rr = r + (r2 - r) * t0; rings.append([bm.verts.new(c + q @ Vector((math.cos(h) * rr * (1 + rough * 2 * noise.noise(Vector((math.cos(h) * 1.4, math.sin(h) * 1.4, t0 * d.length * 1.3 + s)))), math.sin(h) * rr * (1 + rough * 2 * noise.noise(Vector((math.cos(h) * 1.4 + 9, math.sin(h) * 1.4, t0 * d.length * 1.3 + s)))), 0))) for h in [math.tau * j / n for j in range(n)]])
    w = max(1, round(math.tau * r / m)) if math.tau * r > m * .6 else math.tau * r / m
    for i in range(seg):
        for j in range(n):
            f0 = bm.faces.new((rings[i][j], rings[i][(j + 1) % n], rings[i + 1][(j + 1) % n], rings[i + 1][j]))
            for l, (x, y) in zip(f0.loops, ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))): p, v = x / n * w + s, y / seg * d.length / m + s; l[uvl].uv = (v, p) if g == "u" else (p, v)
    caps = [bm.faces.new(rings[0][::-1]), bm.faces.new(rings[-1])]
    for c in caps:
        for l in c.loops: k = l.vert.co - (a if c is caps[0] else b); k = q.inverted() @ k; l[uvl].uv = (k.x / m * .6 + s, k.y / m * .6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = bl.obj(name, bm, layer, smooth=45, uv=False, tint=t); bl.paint(o, var=.12, fn=f, seed=R.random()); return o
# ---------- кровля ----------
def slate(name, at, w=1.12, l=1.75, slope=0., yaw=0, waves=8, h=.022, broke=None, t=(1, 1, 1), f=None, lift=0., thin=False, fine=5):
    """Лист волнового шифера: волны вдоль ската, ширина w по местной z, длина l по x вниз. slope — градусы вниз к +x. broke=(угол, размер) — отбитый угол."""
    nu, nv = waves * fine, 1; bm = bmesh.new(); s = R.random() * 9; V = [[None] * (nv + 1) for _ in range(nu + 1)]
    for i in range(nu + 1):
        for j in range(nv + 1): z = (i / nu - .5) * w; x = j / nv * l; V[i][j] = bm.verts.new((x, h * math.cos(i / fine * math.tau) + .004 * noise.noise(Vector((x * 2, z * 2, s))) + lift * (j / nv) * abs(z) / w, z))
    for i in range(nu):
        for j in range(nv): bm.faces.new((V[i][j], V[i][j + 1], V[i + 1][j + 1], V[i + 1][j]))
    if broke:
        c, r = broke; bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1); cx, cz = (l if c[0] > 0 else 0), (w / 2 if c[1] > 0 else -w / 2); bad = [q for q in bm.faces if abs(q.calc_center_median().x - cx) / r + abs(q.calc_center_median().z - cz) / (r * .8) + .35 * noise.noise(q.calc_center_median() * 9) < 1]; bmesh.ops.delete(bm, geom=bad, context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if thin:                                                                          # только лицо: под ним потолок, испод не увидеть
        if sum(q.normal.y for q in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    else: bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.007)
    o = bl.obj(name, bm, "slate", at, (0, yaw, -slope), smooth=50, tint=t, grain="x"); bl.paint(o, var=.14, fn=f, seed=R.random()); return o
def moss(name, at, r, h=.35, squash=(1, 1, 1), t=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2 if r > .085 else 1, radius=1.); s = R.random() * 99
    for v in bm.verts: k = 1 + .35 * noise.noise(v.co * 1.6 + Vector((s, 0, 0))) + .16 * noise.noise(v.co * 5 + Vector((s, 0, 0))); v.co = Vector((v.co.x * r * k * squash[0], max(v.co.y, -.15) * r * h * k * squash[1], v.co.z * r * k * squash[2]))
    o = bl.obj(name, bm, "moss", at, (u(-6, 6), u(0, 360), u(-6, 6)), tint=t, smooth=80); bl.paint(o, var=.2, seed=R.random()); return o
# ---------- постройки из коробок ----------
def holes_of(q, at): return sorted([h for h in q.get("holes", ()) if h[0] == at], key=lambda h: h[1])
def shell(q, t=.12, low=-.3, door=2.15):
    """Стены для мира по описанию дома {x0, z0, x1, z1, h, holes: [(сторона n|s|w|e, от, до[, низ, верх])]}. Те же коробки, что в tools/worldgen/ch2.ts."""
    for at in "nswe":
        al = at in "ns"; c = q[{"n": "z1", "s": "z0", "w": "x0", "e": "x1"}[at]]; end = q["x1"] if al else q["z1"]; a = q["x0"] if al else q["z0"]
        def put(a, e, y0, y1):
            if e - a > .01 and y1 - y0 > .01: wall(a, c - t, e, c + t, y0, y1) if al else wall(c - t, a, c + t, e, y0, y1)
        for h in holes_of(q, at):
            put(a, h[1], low, q["h"]); y0, y1 = (h[3], h[4]) if len(h) > 3 else (None, door)
            if y0: put(h[1], h[2], low, y0)
            put(h[1], h[2], y1, q["h"]); a = h[2]
        put(a, end, low, q["h"])
def skin(name, ax, at, n, a0, a1, y0, y1, holes, layer, t=(1, 1, 1), f=None, step=.55, var=.08, bow=0.):
    """Полотно стены с проёмами: ax — вдоль какой оси идёт, at — где стоит, n — куда смотрит (±1), holes — [(от, до, низ, верх)]. Сетка мелкая, чтобы грязь ложилась по вершинам."""
    def cuts(a, b, e): p = sorted({a, b, *[v for v in e if a < v < b]}); return [p[i] + (p[i + 1] - p[i]) * j / m for i in range(len(p) - 1) for m in [max(1, round((p[i + 1] - p[i]) / step))] for j in range(m)] + [b]
    A_, Y = cuts(a0, a1, [v for h in holes for v in h[:2]]), cuts(y0, y1, [v for h in holes for v in h[2:4]]); bm = bmesh.new(); s = R.random() * 99; P = lambda a, y: (a, y, at + bow * noise.noise(Vector((a * .5, y * .8, s)))) if ax == "x" else (at + bow * noise.noise(Vector((a * .5, y * .8, s))), y, a); g = [[bm.verts.new(P(a, y)) for y in Y] for a in A_]
    for i in range(len(A_) - 1):
        for j in range(len(Y) - 1):
            ca, cy = (A_[i] + A_[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2
            if any(h[0] < ca < h[1] and h[2] < cy < h[3] for h in holes): continue
            q = (g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]); bm.faces.new(q if (n > 0) == (ax == "x") else q[::-1])
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS"); o = bl.obj(name, bm, layer, smooth=60, tint=t); bl.paint(o, var=var, fn=f, seed=R.random()); return o
def casing(name, ax, at, x0, x1, y0, y1, d=.30, w=.07, layer="siding", t=(.78, .86, .92), f=None, sill=True, over=.0):
    """Коробка проёма насквозь: верх, бока, подоконник."""
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; Q = [("t", x1 - x0 + 2 * w, w, cx, y1 + w / 2 - over), ("l", w, y1 - y0, x0 - w / 2 + over, cy), ("r", w, y1 - y0, x1 + w / 2 - over, cy)] + ([("b", x1 - x0 + 2 * w, w * .7, cx, y0 - w * .35 + over)] if sill else [])
    for k, sx, sy, a, b in Q: e = d + (.10 if k == "b" else 0); plank(f"{name}{k}", (sx, sy, e) if ax == "x" else (e, sy, sx), (a, b, at) if ax == "x" else (at, b, a), layer, t=t, f=f, bevel=.006, grain="y" if k in "lr" else ax)
def sash(name, ax, at, x0, x1, y0, y1, cols=2, rows=2, layer="siding", t=(.8, .88, .92), pane=True, b=.035, n=1):
    """Переплёт и стекло, лицом к n: изнанка в Blender зеркалит, а в игре не видна."""
    P = lambda a, y: (a, y, at) if ax == "x" else (at, y, a); Z = lambda sa, sy, d: (sa, sy, d) if ax == "x" else (d, sy, sa)
    for i in range(cols + 1): a = x0 + (x1 - x0) * i / cols + (b / 2 if i == 0 else -b / 2 if i == cols else 0); bl.box(f"{name}v{i}", Z(b, y1 - y0, .045), P(a, (y0 + y1) / 2), layer, 0, tint=t)
    for j in range(rows + 1): y = y0 + (y1 - y0) * (j / rows if j in (0, rows) else .68 if rows == 2 else j / rows) + (b / 2 if j == 0 else -b / 2 if j == rows else 0); bl.box(f"{name}h{j}", Z(x1 - x0, b, .04), P((x0 + x1) / 2, y), layer, 0, tint=t)
    if pane: bm = bmesh.new(); bm.faces.new([bm.verts.new(P(a, y)) for a, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))[::1 if (n > 0) == (ax == "x") else -1]]); bl.obj(f"glass.{name}", bm, bl.glass(), smooth=0)
def boards(name, ax, at, n, a0, a1, y0, y1, holes=(), w=.16, th=.022, gap=.006, layer="planks", t=(.7, .68, .66), f=None, miss=0., var=.35, top=0., lean=.4):
    """Обшивка вертикальными досками с проёмами. miss — доля выпавших, top — неровный верх."""
    m = max(1, round((a1 - a0) / w)); w = (a1 - a0) / m
    for i in range(m):
        a = a0 + w * (i + .5); seg = [(y0, y1 + u(-top, top))]
        for h in holes:
            if h[0] - w * .45 < a < h[1] + w * .45: seg = [q for s0, s1 in seg for q in ((s0, min(s1, h[2])), (max(s0, h[3]), s1)) if q[1] - q[0] > .05]
        if R.random() < miss: continue
        for k, (s0, s1) in enumerate(seg):
            c = at + n * (th / 2 + (.006 if i % 2 else 0)); l = u(-lean, lean) if s1 - s0 > 1 else 0; plank(f"{name}{i}.{k}", (w - gap, s1 - s0, th) if ax == "x" else (th, s1 - s0, w - gap), (a, (s0 + s1) / 2, c) if ax == "x" else (c, (s0 + s1) / 2, a), layer, rot=(0, 0, l) if ax == "x" else (l, 0, 0), t=tuple(np.array(t) * u(1 - var, 1 + var * .5)), f=f, grain="y", bevel=0, wear=.003)
def fence(x0, z0, x1, z1, h=1.95, base=-.4, n=1, post=2.4, w=.15, t=(.66, .64, .62), f=None, gone=(), name="fn", ends=(True, True)):
    """Глухой забор вдоль оси: столбы, две слеги, доски лицом к n. Ставить на линии стены."""
    ax = "x" if abs(x1 - x0) > abs(z1 - z0) else "z"; at = z0 if ax == "x" else x0; a0, a1 = sorted((x0, x1) if ax == "x" else (z0, z1)); P = lambda a, y, o=0.: (a, y, at + o) if ax == "x" else (at + o, y, a); L = a1 - a0; k = max(1, round(L / post)); id = f"{name}{x0:.0f}.{z0:.0f}"
    for i in range(k + 1):
        if (i == 0 and not ends[0]) or (i == k and not ends[1]): continue
        a = a0 + L * i / k; log(f"fnp{id}{i}", P(a, base), P(a + u(-.03, .03), h - .05, -n * .06 + u(-.02, .02)), .075, "log", .06, n=7, seg=2, t=tuple(np.array((.60, .64, .70)) * u(.85, 1.05)), f=f)
    for y in (.38, h - .42):
        for i in range(k): plank(f"fnr{id}{y}{i}", (L / k, .09, .045) if ax == "x" else (.045, .09, L / k), P(a0 + L * (i + .5) / k, y + u(-.015, .015), -n * .035), "planks", t=tuple(np.array(t) * u(.75, 1)), f=f, bevel=0)
    boards(f"fnb{id}", ax, at - n * .012, n, a0, a1, base + .12, h, gone, w, .022, .008, "planks", t, f, 0, .35, .035, .9)
def gable(name, x0, x1, z0, z1, y, slope, ax="z", ov=.45, layer=(1.12, 1.75), t=(.74, .76, .74), f=None, broke=(), waves=8, thin=False, fine=5):
    """Двускатная шиферная крыша: конёк вдоль ax, y — верх стены. Возвращает высоту конька."""
    a0, a1, b0, b1 = (z0, z1, x0, x1) if ax == "z" else (x0, x1, z0, z1); m = (b0 + b1) / 2; run = (b1 - b0) / 2 + ov; tn = math.tan(math.radians(slope)); RH = y + (b1 - b0) / 2 * tn + .10; w, l = layer; n = math.ceil((a1 - a0 + 2 * ov - .06) / (w - .06)); w = (a1 - a0 + 2 * ov) / n + .06; k = math.ceil((run / math.cos(math.radians(slope))) / (l - .14)); step = run / k
    for s in (1, -1):
        for i in range(n):
            for j in range(k):
                a = a0 - ov + (i + .5) * (w - .06); r = .02 + j * step; yy = RH - r * tn + .03 + .022 * (k - 1 - j) / max(1, k - 1) + (i % 2) * .008; p = (m + s * r, yy, a) if ax == "z" else (a, yy, m + s * r); yaw = (0 if s > 0 else 180) if ax == "z" else -90 * s
                slate(f"{name}{s}{i}.{j}", p, w, step / math.cos(math.radians(slope)) + .13, slope + u(-.4, .4), yaw + u(-.5, .5), waves=waves, broke=((1, R.choice((-1, 1))), .4) if (s, i, j) in broke else None, t=tuple(np.array(t) * u(.85, 1.1)), f=f, thin=thin and j < k - 1, fine=fine)
    p = [(m, RH + .05, a0 - ov - .03), (m, RH + .045, a1 + ov + .03)] if ax == "z" else [(a0 - ov - .03, RH + .05, m), (a1 + ov + .03, RH + .045, m)]; bl.pipe(name + "ridge", p, .075, "rust", n=8, tint=(.7, .65, .6)); return RH
def bracket(name, at, d, r=.16, t=(.32, .42, .36)):
    """Плафон на гнутом кронштейне от стены. at — точка на стене, d — (dx, dz) наружу. Возвращает место лампочки."""
    x, y, z = at; dx, dz = d; bl.pipe(name + "arm", [(x, y, z), (x + dx * .22, y + .16, z + dz * .22), (x + dx * .42, y + .14, z + dz * .42), (x + dx * .44, y - .02, z + dz * .44)], .012, "iron", bend=.08, n=7, tint=(.6, .58, .55)); bl.box(name + "pl", (.09 if dz else .014, .13, .014 if dz else .09), (x + dx * .006, y, z + dz * .006), "iron", .003, tint=(.55, .53, .5)); q = (x + dx * .44, y - .17, z + dz * .44); lampshade(q, r, t=t); return q
# ---------- таблички ----------
def atlas():
    m = bpy.data.materials.get("text")
    if m: return m
    p = SHEET.build("."); m = bpy.data.materials.new("text"); m["layer"] = "text"; m.use_nodes = True; t = m.node_tree; n = t.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(os.path.abspath(p)); v = t.nodes.new("ShaderNodeUVMap"); v.uv_map = "UV0"; t.links.new(v.outputs[0], n.inputs[0]); t.links.new(n.outputs[0], t.nodes["Principled BSDF"].inputs["Base Color"]); t.nodes["Principled BSDF"].inputs["Roughness"].default_value = .55; return m
def sign(name, rect, size, at, rot=(0, 0, 0), curl=0., n=1, disc=False):
    """Прямоугольник (или круг) size=(ширина, высота) с картинкой из атласа, лицом к +Z до поворота."""
    a, b, c, d = SHEET.uv(rect); bm = bmesh.new(); l = bm.loops.layers.uv.new("UV0"); w, h = size
    if disc:
        v = [bm.verts.new((w / 2 * math.sin(i * math.tau / 32), h / 2 * math.cos(i * math.tau / 32), 0)) for i in range(32)]; f = bm.faces.new(v[::-1]); fs = [f]
    else:
        g = [[bm.verts.new(((i / n - .5) * w, (j / n - .5) * h, curl * ((i / n) ** 3 * (1 - j / n) + .4 * (1 - j / n) ** 2))) for j in range(n + 1)] for i in range(n + 1)]; fs = [bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1])) for i in range(n) for j in range(n)]
    for f in fs:
        for q in f.loops: x, y = q.vert.co.x / w + .5, q.vert.co.y / h + .5; q[l].uv = (a + (c - a) * x, 1 - (d + (b - d) * y))
    o = bl.obj(name, bm, atlas(), at, rot, smooth=0); bl.paint(o, var=0); return o
def lampshade(at, r=.17, up=(0, 1, 0), t=(.32, .42, .36)):
    """Жестяной плафон: снаружи облезлая эмаль, внутри белый; под ним лампочка."""
    x, y, z = at; P = [(.028, .15), (.032, .10), (.05, .092), (r * .55, .066), (r * .93, .008), (r, 0), (r * 1.02, .004), (r * 1.02, .010), (r * .95, .016), (r * .57, .076), (.054, .102), (.036, .11), (.034, .16), (0, .165)]
    bl.lathe("shade.in", P[:6], at, "enamel", n=28, tint=(1.1, 1.1, 1.0)); o = bl.lathe("shade.out", P[5:], at, "paint", n=28, tint=t); bl.lathe("socket", [(0, .02), (.014, .02), (.018, .035), (.02, .09), (0, .09)], at, "bakelite", n=12)
    g = bl.lathe("glow.bulb", [(0, -.052), (.016, -.047), (.027, -.03), (.028, -.012), (.016, .012), (.012, .026)], at, bl.emissive("glow"), n=12); g.visible_shadow = False; return o
def lamp(name, at, watts, range_=7., **k): bl.lamp("lamp." + name, at, watts, **k); META["lamps"].append(dict(id=name, at=[round(v, 3) for v in at], range=range_))
def nails(name, pts, n=(0, 1, 0), r=.006): return bl.rivets(name, pts, r, "rust", n, n=5, h=.35)
# ---------- точки ----------
def item(id, at, yaw=0): META["items"].append(dict(id=id, x=round(at[0], 3), y=round(at[1], 3), z=round(at[2], 3), yaw=round(math.radians(yaw), 3)))
def wall(x0, z0, x1, z1, y0, y1): META["walls"].append(dict(x=round((x0 + x1) / 2, 3), z=round((z0 + z1) / 2, 3), hx=round(abs(x1 - x0) / 2, 3), hz=round(abs(z1 - z0) / 2, 3), yaw=0, y0=y0, y1=y1))
def floor(x0, z0, x1, z1, y, y1=None, axis=None): META["floors"].append({k: v for k, v in dict(x0=x0, z0=z0, x1=x1, z1=z1, y=y, y1=y1, axis=axis).items() if v is not None})
def stand(x, z, yaw, kind): META["stands"].append(dict(x=x, z=z, yaw=round(math.radians(yaw), 3), kind=kind))
# ---------- вывод ----------
DENS = {}                                                                     # начало имени -> во сколько раз гуще карта света
def dens(o): return next((v for k, v in sorted(DENS.items(), key=lambda q: -len(q[0])) if o.name.startswith(k)), 1.)
def hide(o, n=None, below=None):
    """Срезать грани, которых не видно: смотрят вдоль n (игровые оси) или целиком ниже below."""
    bm = bmesh.new(); bm.from_mesh(o.data); d = bl.G(n) if n else None; z = o.location.z; bad = [f for f in bm.faces if (d and f.normal.dot(d) > .8) or (below is not None and max(v.co.z for v in f.verts) + z < below)]; bmesh.ops.delete(bm, geom=bad, context="FACES"); bm.to_mesh(o.data); bm.free(); return o
def export(name, lm=1024, samples=192, gain=(1., 1., 1.), light=True, pads=(2, 1)):
    """Имя.glb (узлы train, world, text, glow), имя-lm.png (R лампы, G улица, B огонь, все sqrt(свет/4); A затенение), имя.json."""
    from PIL import Image; os.makedirs(OUT, exist_ok=True); ms = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("tmp.")]; G = {}
    for o in ms:
        k = "glow" if o.name.startswith("glow") else None; ly = str(o.data.materials[0].get("layer", "")) if len(o.data.materials) else ""
        if not k: k = "text" if ly == "text" else "train" if ly in T else "world" if ly in W else "deep" if ly in D else "glass" if ly == "glass" else None
        if not k: raise SystemExit(f"{o.name}: слой {ly}?")
        if k != "glow" and not o.data.uv_layers.get("UV0"): bl.boxuv(o)
        if not o.data.color_attributes.get("tint"): bl.paint(o, var=0)
        for l in [l for l in o.data.uv_layers if l.name != "UV0"]: o.data.uv_layers.remove(l)
        o.data.transform(Matrix.Translation(o.location)); o.location = (0, 0, 0); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); G.setdefault(k, []).append(o)
    import re; top = {}
    for o in ms: q = re.match(r"[a-zA-Z.]+", o.name).group(); top[q] = top.get(q, 0) + len(o.data.polygons)
    bl.log("по деталям", *[f"{k}:{v}" for k, v in sorted(top.items(), key=lambda q: -q[1])[:14]]); pre = [o for k, v in G.items() if k not in ("glow", "glass") for o in v]; bl.log("деталей", len(pre), "граней", sum(len(o.data.polygons) for o in pre))
    for pad in pads:
        try: bl.uv1(pre, lm, pad=pad, density=dens, eyes=None); break                    # поиск невидимых граней дал бы местам 2–4 % карты за минуты счёта
        except (AttributeError, RuntimeError): bl.log("карта света: не влезло с отступом", pad)
    obs = []
    for k, v in G.items():
        obs.append(bl.join(k, v))
    lit = [o for o in obs if o.name not in ("glow", "glass")]; tris = {o.name: len(o.data.polygons) for o in obs}; bl.log("треугольников", sum(tris.values()), tris)
    if light:
        for o in lit: v = o.data.uv_layers["UV1"]; o.data.uv_layers.active = v; v.active_render = True       # иначе Blender печёт таблички по UV0
        E = bl.bake(lit, lm, samples); from scipy.ndimage import median_filter
        for o in lit: v = o.data.uv_layers["UV0"]; o.data.uv_layers.active = v; v.active_render = True
        for i in range(3): m = median_filter(E[..., i], 3); E[..., i] = np.where(E[..., i] > m * 1.6 + 1e-3, m, E[..., i])
        q = [max(1e-4, float(np.percentile(E[..., i], 99.7))) for i in range(3)]; META["scale"] = [round(q[i] * gain[i], 4) for i in range(3)]; bl.log("единица карты света", META["scale"]); I = np.dstack([np.sqrt(np.clip(E[..., i] / q[i], 0, 1)) for i in range(3)] + [np.clip(E[..., 3], 0, 1)]); Image.fromarray((I * 255 + .5).astype(np.uint8)).save(f"{OUT}/{name}-lm.png")
    K, env = scans.ktx(); J = [["--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "1", "--zstd", "18", f"{OUT}/{name}-lm.png", f"{OUT}/{name}-lm.ktx2"], ["--format", "R8G8B8_SRGB", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "1.5", "--zstd", "18", f"{OUT}/{SHEET.__name__}.png", f"{OUT}/{SHEET.__name__}.ktx2"]]
    P = [subprocess.Popen([K, "create", *j], env=env) for j in J if os.path.exists(j[-2])]; [q.wait() for q in P]
    one = {k: bpy.data.materials.new(k) for k in ("surf", "text", "glow", "glass")}
    for o in obs:
        me = o.data
        if o.name in ("train", "world", "deep"):
            ly = np.array([list(scans.SETS[o.name]).index(m["layer"]) for m in me.materials]); mi = np.empty(len(me.polygons), int); me.polygons.foreach_get("material_index", mi); al = np.repeat(ly[mi], 3) / 255.
        else: al = np.zeros(len(me.loops))
        c = np.empty(len(me.loops) * 4, np.float32); me.color_attributes["tint"].data.foreach_get("color", c); c = c.reshape(-1, 4); c[:, 3] = al; b = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); b.data.foreach_set("color", c.ravel()); me.color_attributes.remove(me.color_attributes["tint"]); me.color_attributes.active_color = me.color_attributes["Color"]; me.color_attributes.render_color_index = 0; me.materials.clear(); me.materials.append(one[o.name if o.name in one else "surf"])
    bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in obs]; t = f"{scans.TMP}/{name}-raw.glb"; os.makedirs(scans.TMP, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=t, use_selection=True, export_format="GLB", export_yup=True, export_apply=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False, export_materials="EXPORT", export_lights=False)
    r = subprocess.run([scans.KIT + "/gltfpack", "-i", t, "-o", f"{OUT}/{name}.glb", "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "15", "-vtf", "-vn", "8", "-vc", "8"], capture_output=True, text=True); print(r.stdout[-300:], r.stderr[-300:])
    META["tris"] = tris; json.dump({k: v for k, v in META.items() if v not in ([], 0, None)}, open(f"{OUT}/{name}.json", "w"), ensure_ascii=False, indent=1); bl.log("готово", {f: os.path.getsize(f"{OUT}/{name}{f}") for f in (".glb", "-lm.ktx2", ".json") if os.path.exists(f"{OUT}/{name}{f}")})
def shots(name, views, args):
    """Пробы: day — ровный свет для проверки форм, night — луна, лампа и фонарь из глаз."""
    dr = "draft" in args; q = dict(size=(640, 448) if dr else (1194, 834), samples=24 if dr else 96); bg = bpy.context.scene.world.node_tree.nodes["Background"]
    for m in ("day", "night"):
        if m not in args: continue
        bg.inputs[0].default_value = (.5, .68, 1, 1) if m == "night" else (.9, .95, 1, 1); bg.inputs[1].default_value = .05 if m == "night" else .9; s = bl.area("sky.sun", (-6, 9, 4), (3, 0, 0), (3, 3), 25 if m == "night" else 900, (.6, .75, 1) if m == "night" else (1, .95, .85))
        for k, (e, l) in views.items():
            if m == "day" and k in args: continue
            t = bl.lamp("sky.torch", e, 160, .02, (1, .95, .85), 60, l) if m == "night" else None; bl.shot(f"out/{name}-{m}-{k}.png", e, l, exposure=1.9 if m == "night" else .2, **q)
            if t: bpy.data.objects.remove(t)
        bpy.data.objects.remove(s)
    bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1.
def finish(name, views, lm=1024, samples=256, gain=(1., 1., 1.), pads=(2, 1)):
    a = sys.argv[1:]; shots(name, views, a)
    if "bake" in a: export(name, lm, samples, gain, pads=pads); import shutil; [shutil.copy(f"{OUT}/{f}", "out/") for f in os.listdir(OUT) if f.startswith(name) or f.startswith("signs")]
