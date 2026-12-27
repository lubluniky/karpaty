"""Кузница: плиты с вырезами, гнутые трубы, заклёпки, маховики, тела вращения.
Координаты везде игровые: x влево, y вверх, z вперёд. В Blender уходит (x, -z, y), glTF возвращает обратно."""
import math, random
import bpy, bmesh, zlib
import numpy as np
from mathutils import Vector, Matrix, Quaternion
R = random.Random(333)
NODE = None          # имя подвижного узла, куда идут следующие детали; None — неподвижное
OBJ = []             # все детали
def B(p): return Vector((p[0], -p[2], p[1]))
class node:
    """with node('door', (x,y,z)): ... — детали внутри станут узлом door с осью в этой точке."""
    ALL = {}
    def __init__(s, name, pivot): s.n = name; node.ALL[name] = tuple(pivot)
    def __enter__(s):
        global NODE
        s.o, NODE = NODE, s.n; return s
    def __exit__(s, *a):
        global NODE
        NODE = s.o
def add(name, v, f, m, bevel=0., seg=1, smooth=True, angle=35):
    me = bpy.data.meshes.new(name); me.from_pydata([B(p) for p in v], [], f); me.validate(); return obj(name, me, m, bevel, seg, smooth, angle, fix=True)
def obj(name, me, m, bevel=0., seg=1, smooth=True, angle=35, fix=False):
    if fix:
        b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.clear(); me.materials.append(mat(m)); o["m"] = m; o["node"] = NODE or ""
    if bevel: k = o.modifiers.new("b", "BEVEL"); k.width = bevel; k.segments = seg; k.limit_method = "ANGLE"; k.angle_limit = math.radians(38); k.harden_normals = True; k.use_clamp_overlap = True
    if smooth: me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle)) if not bevel else None
    OBJ.append(o); return o
GREEN, CREAM = (.30, .40, .34), (1.0, .93, .76)
# деталь -> слой библиотеки, оттенок (умножается на скан), множитель шероховатости
MAP = {"boiler": ("boiler", (1, 1, 1), .85), "boiler:hot": ("rust", (.52, .45, .41), .8), "boiler:back": ("boiler", (.80, .72, .66), .8), "boiler:lag": ("cloth", (.20, .18, .16), 1.2), "paint": ("paint", GREEN, 1), "paint:red": ("paint", (.62, .055, .035), .75), "paint:radio": ("paint", (.34, .40, .40), .9),
       "enamel": ("enamel", CREAM, 1), "enamel:front": ("enamel", (.105, .080, .062), 1.05), "enamel:rib": ("enamel", (.72, .64, .50), 1), "enamel:dark": ("enamel", (.30, .26, .20), 1), "enamel:water": ("enamel", (.50, .62, .58), .5), "enamel:kettle": ("paint", (.20, .30, .42), .5), "brass": ("brass", (1, 1, 1), 1), "brass:copper": ("brass", (1.0, .76, .54), 1.05), "brass:dark": ("brass", (.62, .56, .46), 1.2), "brass:band": ("brass", (.8, .75, .65), 1),
       "steel": ("steel", (.82, .80, .76), 1), "iron": ("iron", (.85, .83, .80), 1), "iron:dark": ("iron", (.22, .21, .20), 1.1), "iron:floor": ("iron", (.42, .38, .34), 1.1), "iron:step": ("steel", (.8, .77, .72), 1), "iron:cast": ("iron", (.26, .24, .23), 1.1), "iron:hot": ("rust", (.42, .36, .33), .9), "iron:pipe": ("iron", (.45, .42, .39), 1), "iron:grip": ("steel", (1, .97, .92), .9), "iron:worn": ("steel", (.75, .72, .68), 1.1), "iron:face": ("iron", (.55, .56, .54), 1),
       "veneer": ("veneer", (1, 1, 1), 1), "planks": ("planks", (.40, .42, .43), 1.1), "floor": ("floor", (.75, .70, .64), 1), "coal": ("coal", (.50, .49, .48), 1.55), "bark": ("bark", (1, 1, 1), 1), "bark:split": ("log", (1, 1, 1), 1), "leather": ("leather", (1, 1, 1), 1), "cloth": ("cloth", (.8, .7, .6), 1), "cloth:rag": ("cloth", (.62, .20, .14), 1), "cloth:rope": ("cloth", (.8, .66, .46), 1), "rust:frame": ("rust", (.80, .44, .34), .9), "rust:pipe": ("rust", (.46, .34, .29), .8), "brass:rim": ("brass", (1.25, 1.10, .78), .85), "planks:grip": ("planks", (.26, .10, .052), .8), "rust": ("rust", (.8, .8, .8), 1), "black": ("bakelite", (1, 1, 1), 1)}
def mat(m):
    from kit import bl
    if m in ("glass", "water"): return bl.glass()
    if m == "bulb" or m.startswith("lampglass"): return bl.emissive("glow.bulb" if m == "bulb" else "glow.pilot", (1, .60, .26), 30 if m == "bulb" else 3)
    if m.split(":")[0] == "dial" or m.startswith("fire."): return bpy.data.materials.get(m) or bpy.data.materials.new(m)
    return bl.mat(*(MAP.get(m) or MAP[m.split(":")[0]]))
def basis(a):
    a = Vector(a).normalized(); u = a.cross(Vector((0, 1, 0)) if abs(a.y) < .9 else Vector((1, 0, 0))).normalized(); return u, a.cross(u).normalized(), a
def box(c, s, m, bevel=.004, rot=None, seg=1, name="box", taper=None):
    x, y, z = (k / 2 for k in s); v = [Vector((i * x, j * y, k * z)) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    if taper: v = [Vector((p.x * (taper if p.y > 0 else 1), p.y, p.z * (taper if p.y > 0 else 1))) for p in v]
    if rot is not None: M = rot if isinstance(rot, Matrix) else euler(*rot); v = [M @ p for p in v]
    c = Vector(c); return add(name, [p + c for p in v], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, bevel, seg)
def euler(x=0, y=0, z=0): return Matrix.Rotation(y, 3, "Y") @ Matrix.Rotation(x, 3, "X") @ Matrix.Rotation(z, 3, "Z")
def beam(a, b, w, h, m, bevel=.003, up=(0, 1, 0), name="beam"):
    """Брусок от a до b, w поперёк, h вдоль up."""
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = Vector(up); s = d.cross(u).normalized(); u = s.cross(d).normalized(); v = [q + s * (i * w / 2) + u * (j * h / 2) for q in (a, b) for i in (-1, 1) for j in (-1, 1)]
    return add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, bevel)
def lathe(prof, c, axis, m, seg=20, bevel=0., name="lathe", angle=35, wob=None, cap=True, end=True):
    """prof: [(радиус, высота)] вдоль axis от точки c."""
    u, w, a = basis(axis); c = Vector(c); v, f, rows = [], [], []
    for r, h in prof:
        if r < 1e-6: rows.append([len(v)]); v.append(c + a * h)
        else: rows.append(list(range(len(v), len(v) + seg))); v += [c + a * h + (u * math.cos(t) + w * math.sin(t)) * r * (wob(t, h) if wob else 1) for t in (i / seg * math.tau for i in range(seg))]
    for p, q in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(p) == 1 and len(q) == 1: continue
            if len(p) == 1: f.append((p[0], q[j], q[i]))
            elif len(q) == 1: f.append((p[i], p[j], q[0]))
            else: f.append((p[i], p[j], q[j], q[i]))
    if len(rows[0]) > 1 and cap: f.append(tuple(reversed(rows[0])))
    if len(rows[-1]) > 1 and end: f.append(tuple(rows[-1]))
    return add(name, v, f, m, bevel, 2, True, angle)
def cyl(a, b, r, m, seg=12, ch=.0025, r2=None, name="cyl"):
    a, b = Vector(a), Vector(b); L = (b - a).length; r2 = r if r2 is None else r2; ch = min(ch, r * .5, L * .4); return lathe([(r, 0), (r2, L - ch), (r2 - ch, L)] if ch and r > .012 else [(r, 0), (r2, L)], a, b - a, m, seg, name=name)
def ball(c, r, m, seg=14, s=(1, 1, 1), name="ball"):
    n = max(5, seg // 2); pr = [(r * math.sin(i / n * math.pi), -r * math.cos(i / n * math.pi)) for i in range(n + 1)]; o = lathe(pr, (0, 0, 0), (0, 1, 0), m, seg, name=name, angle=80)
    for v in o.data.vertices: v.co = Vector((v.co.x * s[0], v.co.y * s[2], v.co.z * s[1])) + B(c)
    return o
def fillet(P, rad, n=3):
    P = [Vector(p) for p in P]; out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]; d1, d2 = (a - b), (c - b); L = min(d1.length, d2.length) * .48; d1.normalize(); d2.normalize(); an = d1.angle(d2, math.pi)
        if an > 3.05: out.append(b); continue
        t = min(L, rad / math.tan(an / 2)); r = t * math.tan(an / 2); ctr = b + (d1 + d2).normalized() * (r / math.sin(an / 2)); p0, p1 = b + d1 * t - ctr, b + d2 * t - ctr; ax = p0.cross(p1); al = p0.angle(p1)
        if ax.length < 1e-9: out.append(b); continue
        out += [ctr + Quaternion(ax, al * k / n) @ p0 for k in range(n + 1)]
    return out + [P[-1]]
def pipe(P, r, m, rad=.05, seg=8, n=3, name="pipe", caps=True, wrap=0.):
    """Труба по ломаной с гибами радиуса rad. wrap — бугристость обмотки (асбестовый шнур)."""
    P = fillet(P, rad, n)
    if wrap:
        Q = [P[0]]
        for a, b in zip(P, P[1:]): k = max(1, int((b - a).length / .016)); Q += [a.lerp(b, i / k) for i in range(1, k + 1)]
        P = Q
    v, f = [], []; t0 = (P[1] - P[0]).normalized(); u = basis(t0)[0]
    for i, p in enumerate(P):
        t = ((P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])).normalized(); u = (u - t * u.dot(t)).normalized(); w = t.cross(u); q = r * (1 + (wrap * (1 if i % 2 else -1) if wrap else 0)); v += [p + (u * math.cos(k / seg * math.tau) + w * math.sin(k / seg * math.tau)) * q for k in range(seg)]
    for i in range(len(P) - 1): f += [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for k in range(seg)]
    if caps: f += [tuple(range(seg))[::-1], tuple(range((len(P) - 1) * seg, len(P) * seg))]
    return add(name, v, f, m, 0, 2, True, 50)
def hexa(p, n, r, h, m="steel", name="nut"):
    """Гайка со шпилькой."""
    lathe([(r, 0), (r, h * .8), (r * .84, h), (0, h * 1.12)], p, n, m, 6, name=name, angle=20)
def union(p, axis, r, m="brass", L=.03):
    """Накидная гайка на трубе."""
    a = Vector(axis).normalized(); lathe([(r * 1.3, -L * .75), (r * 1.75, -L * .45), (r * 1.75, L * .45), (r * 1.3, L * .75)], p, a, m, 6, name="union", angle=20)
def flange(p, axis, r, t, m, bolts=6, br=.008, seg=22, bm="steel"):
    a = Vector(axis).normalized(); lathe([(0, 0), (r - .002, 0), (r, .002), (r, t - .003), (r - .003, t), (0, t)], p, a, m, seg, name="flange"); u, w, _ = basis(a)
    for i in range(bolts): q = i / bolts * math.tau + .3; hexa(Vector(p) + a * t + (u * math.cos(q) + w * math.sin(q)) * (r - br * 1.7), a, br, br * 1.1, bm)
def wheel(c, axis, rad, m="red", rim=.008, spokes=5, hub="steel", wav=0.):
    """Маховичок вентиля."""
    u, w, a = basis(axis); c = Vector(c); n = 24 if rad > .07 else 18; k = 6; v, f = [], []
    for i in range(n):
        t = i / n * math.tau; d = u * math.cos(t) + w * math.sin(t); q = rad * (1 + wav * math.cos(t * spokes)); v += [c + d * (q + rim * math.cos(j / k * math.tau)) + a * rim * math.sin(j / k * math.tau) for j in range(k)]; f += [(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for j in range(k)]
    add("rim", v, f, m, 0, 2, True, 80)
    for i in range(spokes): t = i / spokes * math.tau; d = u * math.cos(t) + w * math.sin(t); cyl(c - a * rim * .8 + d * rad * .12, c + d * rad * .97, rim * .62, m, 5, 0)
    lathe([(rad * .2, -.012), (rad * .23, .006), (rad * .18, .012), (0, .012)], c, a, m, 8, name="hub"); hexa(c + a * .010, a, max(.005, rad * .09), .008, hub)
def dome(p, n, r, m, seg=5, k=.66):
    """Головка заклёпки."""
    u, w, a = basis(n); p = Vector(p); big = r > .0125; seg = 7 if big else 6; R2 = ((r, 0), (r * .70, r * k * .74)) if big else ((r, 0),)
    v = [p + (u * math.cos(t) + w * math.sin(t)) * q + a * h for q, h in R2 for t in (i / seg * math.tau for i in range(seg))] + [p + a * r * k]; o = (len(R2) - 1) * seg
    return add("rivet", v, ([(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)] if big else []) + [(o + i, o + (i + 1) % seg, len(v) - 1) for i in range(seg)], m, 0, 1, True, 80)
def rivets(a, b, n, m, r=.0095, pitch=.115, ends=True):
    a, b = Vector(a), Vector(b); L = (b - a).length; k = max(1, round(L / pitch))
    for i in range(k + 1):
        if not ends and i in (0, k): continue
        dome(a.lerp(b, i / k) + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1))) * .0012, n, r, m, 5)
def rrect(x0, y0, x1, y1, r, n=6):
    P = []
    for cx, cy, a in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 1), (x0 + r, y0 + r, 2), (x1 - r, y0 + r, 3)): P += [(cx + r * math.cos((a + i / n) * math.pi / 2), cy + r * math.sin((a + i / n) * math.pi / 2)) for i in range(n + 1)]
    return P
def plate(outer, holes, at, t, m, bevel=.0012, name="plate", grid=0.):
    """Лист толщиной t с вырезами. outer, holes — точки (u, v); at(u, v, d) -> точка мира, d — по толщине 0..t."""
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "2D"; cu.fill_mode = "BOTH"; cu.extrude = t / 2; cu.bevel_depth = bevel; cu.bevel_resolution = 0; cu.offset = -bevel
    for P in [outer] + list(holes):
        s = cu.splines.new("POLY"); s.points.add(len(P) - 1); s.use_cyclic_u = True
        for q, p in zip(s.points, P): q.co = (p[0], p[1], 0, 1)
    if bevel == 0: cu.bevel_depth = 0
    o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); bpy.data.curves.remove(cu)
    b = bmesh.new(); b.from_mesh(me)
    if grid:
        for k in (0, 1):
            lo, hi = min(p[k] for p in outer), max(p[k] for p in outer); c = lo + grid
            while c < hi - grid * .3: nn = Vector((1 - k, k, 0)); bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=nn * c, plane_no=nn, dist=1e-5); c += grid
    for v in b.verts: v.co = B(at(v.co.x, v.co.y, v.co.z + t / 2))
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); b.to_mesh(me); b.free(); return obj(name, me, m, 0, 2, True, 30, fix=True)
def angle_iron(a, b, d1, d2, m, w=.045, t=.006, riv=True):
    """Уголок от a до b, полки вдоль d1 и d2, заклёпки на обеих."""
    a, b, d1, d2 = map(Vector, (a, b, d1, d2)); beam(a + d1 * w / 2 + d2 * t / 2, b + d1 * w / 2 + d2 * t / 2, w, t, m, .0015, d2, "angle"); beam(a + d2 * w / 2 + d1 * t / 2, b + d2 * w / 2 + d1 * t / 2, w, t, m, .0015, d1, "angle")
    if riv: k = (b - a).normalized() * .03; rivets(a + k + d1 * w * .62 + d2 * t, b - k + d1 * w * .62 + d2 * t, d2, m, .0085); rivets(a + k * 2.2 + d2 * w * .62 + d1 * t, b - k * 2.2 + d2 * w * .62 + d1 * t, d1, m, .0085)
def text(s, at, size, m, depth=.0015, font=None, name="text"):
    """Литые буквы. at(u, v, d) -> точка."""
    cu = bpy.data.curves.new(name, "FONT"); cu.body = s; cu.size = size; cu.extrude = depth; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.resolution_u = 2; o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    for v in me.vertices: v.co = B(at(v.co.x, v.co.y, v.co.z))
    return obj(name, me, m, 0, 2, False, fix=True)
def rough(o, amp, scale, sub=1, seed=0):
    """Неровность: удары, литьё, сколы."""
    from mathutils import noise
    b = bmesh.new(); b.from_mesh(o.data)
    if sub: bmesh.ops.subdivide_edges(b, edges=b.edges, cuts=sub, use_grid_fill=True)
    b.normal_update(); mv = [(v, v.normal.copy()) for v in b.verts]
    for v, n in mv: v.co += n * noise.noise(v.co * scale + Vector((seed * 3.1, seed, 0))) * amp
    b.to_mesh(o.data); b.free(); return o
