"""Нос паровоза для взгляда из кабины (loco-nose). Пока глаза внутри, снаружи паровоз никто не видит, и вместо loco-ext стоит эта лёгкая модель:
котёл ниже и короче, труба маленькая, поэтому машинисту видны рельсы, как в кадре K1. Баки, мостки и подножки на местах настоящего паровоза (locoext), чтобы при выходе менялся только котёл.
На карте: assets/models/src/kit/gpu loco 'python assets/models/src/loco/nose.py [export] [shot]'. Печатает, с какого метра видны рельсы и видна ли целиком фигура на путях."""
import sys, os, math, random; sys.path.insert(0, "assets/models/src")
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from kit import bl
from locoext import forge as F, ext
from locoext.forge import lath, plate, rivs, box, beam, pipe, V, BLACK
F.Q = 0; bl.reset()
from locoext import gear, scene
from loco import cab as C                                     # только числа окон: C.winpoly
B = lambda x, y, z: Vector((x, -z, y)); GRIP = ext.GRIP
def sm(a, b, x): t = min(1., max(0., (x - a) / (b - a))); return t * t * (3 - 2 * t)
R1, C1, Z1 = .42, 1.455, 2.38                                 # котёл: радиус, ось, передний край
def at(a, z, d=0.): t = 1 - min(1., max(0., (z + .94) / 1.29)); t = t * (.75 + .25 * t); r = R1 + (.565 - R1) * t + d; a = math.radians(a); return V(r * math.sin(a), C1 + (1.845 - C1) * t + r * math.cos(a), z)
def boiler():
    zs = (-.94, -.72, -.50, -.28, -.06, .16, .37, 1.1, 1.80); n = 18
    o = bl.sheet("nose.barrel", lambda u, v: tuple(at(112 - 224 * u, zs[round(v * (len(zs) - 1))])), n, len(zs) - 1, "boiler"); bl.paint(o, fn=ext.boilerskin)
    for i, z in enumerate((.42, 1.05, 1.55)): lath(f"nose.band{i}", [(R1 - .002, 0), (R1 + .009, .003), (R1 + .009, .045), (R1 - .002, .048)], (0, C1, z), (0, 0, 1), "boiler", 14, (-104, 104), base=(.55, .5, .46), var=.3)
    # дымовая коробка, труба, фонарь
    lath("nose.smoke", [(R1, 1.78), (R1 + .030, 1.785), (R1 + .030, 2.08), (R1 + .030, Z1), (R1 - .01, Z1 + .02)], (0, C1, 0), (0, 0, 1), "rust", 22, (-112, 112), fn=ext.burnt)
    for z in (1.83, 2.33): rivs(f"nose.riv{z}", [V((R1 + .03) * math.sin(math.radians(a)), C1 + (R1 + .03) * math.cos(math.radians(a)), z) for a in range(-84, 85, 12)], lambda c: V(c.x, c.y - C1, 0), "rust", .011, (.34, .28, .25), 5)
    y = C1 + R1; lath("nose.chimney", [(.170, y - .035), (.135, y + .035), (.098, y + .075), (.092, y + .215), (.112, y + .225), (.118, y + .262), (.094, y + .272), (.078, y + .268), (.074, y + .16)], (0, 0, 2.06), (0, 1, 0), "rust", 16, fn=ext.burnt)
    lath("nose.dome", [(.19, y - .05), (.150, y + .010), (.140, y + .060), (.110, y + .098), (.055, y + .116), (0, y + .120)], (0, 0, .92), (0, 1, 0), "boiler", 16, fn=ext.boilerskin); lath("nose.dome.b", [(.140, 0), (.150, .003), (.150, .020), (.139, .023)], (0, y + .030, .92), (0, 1, 0), "brass", 16, base=(.45, .42, .36), var=.2)
    c = V(.235, y + .075, 2.20); lath("nose.lamp", [(0, -.095), (.045, -.090), (.080, -.055), (.085, .06), (.096, .065), (.096, .085), (.080, .085)], c, (0, 0, 1), "paint", 14, fn=F.grime((.075, .075, .08), 0, 1.2)); lath("nose.lamp.v", [(.028, .078), (.028, .105), (.040, .108), (0, .128)], c, (0, 1, 0), "paint", 8, base=(.12, .11, .10)); beam("nose.lamp.leg", c + V(0, -.08, 0), at(30, 2.0, .03) + V(0, -.02, .20), .05, .014, "paint", BLACK, (0, 0, 1))
    # поручни вдоль котла и дуга над коробкой
    for s in (-1, 1):
        q = [at(s * 56, z, .065) for z in (-.92, -.50, -.06, .37)] + [at(s * 56, 2.20, .070)]; pipe(f"nose.rail{s}", [tuple(p) for p in q], .0125, "iron", GRIP, 6, .05, 2)
        for i, z in enumerate((-.40, .60, 1.70)): a = at(s * 56, z); w = (at(s * 56, z, .07) - a).normalized(); lath(f"nose.railp{s}{i}", [(.018, 0), (.008, .012), (.008, .050), (.019, .058), (0, .080)], a, w, "iron", 6, base=(.5, .46, .42))
    pipe("nose.arc", [((R1 + .085) * math.sin(math.radians(a)), C1 + (R1 + .085) * math.cos(math.radians(a)), 2.30) for a in range(-78, 79, 13)], .0085, "iron", (.55, .5, .46), 5, .05, 1)
    # питательные трубы с баков, лючки, паропровод: мелочь, без которой котёл голый
    for s in (-1, 1):
        q = at(s * 62, .28); pipe(f"nose.feed{s}", [(s * .84, ext.TT, .28), (s * .84, 1.93, .28), (s * .70, 1.94, .28), tuple(q)], .020, "brass", ext.COPPER, 7, .06, 2); w = (at(s * 62, .28, .1) - q).normalized(); lath(f"nose.clack{s}", [(.046, 0), (.046, .010), (.028, .014), (.028, .06), (.036, .065), (.036, .085), (0, .09)], q, w, "brass", 10, base=(.42, .38, .32))
        for z in (.62, 1.32): p = at(s * 40, z); w = (at(s * 40, z, .1) - p).normalized(); lath(f"nose.plug{s}{z}", [(.036, 0), (.036, .010), (.022, .012), (.018, .030), (0, .030)], p, w, "brass", 6, base=(.36, .33, .28))
    pipe("nose.sand", [(-.10, y + .02, .92), (-.25, 1.86, 1.02), tuple(at(-52, 1.10, .02)), tuple(at(-80, 1.12, .02))], .014, "paint", (.12, .10, .09), 6, .06, 2)
def opening(e, q):
    """Проходит ли луч глаз → точка через окно или дверь кабины. Всё в осях игры."""
    d = q - e; ok = True; hit = False
    def cross(ax, k):
        if (e[ax] - k) * (q[ax] - k) >= 0: return None
        return e + d * ((k - e[ax]) / d[ax])
    p = cross(2, -.96)
    if p and abs(p.x) < 1.13: x = abs(p.x); return .07 < x < 1.0 and 2.41 < p.y < C.top(x) - .09
    p = cross(2, -3.30)
    if p and abs(p.x) < 1.13: return (abs(p.x) < .375 and 1.05 < p.y < 3.02) or (.55 < abs(p.x) < .93 and 2.36 < p.y < 2.84)
    for s in (1, -1):
        p = cross(0, s * 1.13)
        if p: return (-2.32 < p.z < -1.68 and 1.05 < p.y < 2.98) or (-1.60 < p.z < -1.10 and 1.96 < p.y < 2.65)
    return True
def cull():
    """Остаётся только то, что видно хоть из одной точки кабины: стоя, пригнувшись, у окна, в дверях."""
    r = random.Random(7); u = r.uniform; E = [V(u(-1.0, 1.0), u(1.75, 2.78), u(-3.1, -1.22)) for _ in range(260)] + [V(s * u(.2, 1.02), u(2.45, 2.78), u(-1.4, -1.15)) for s in (1, -1) for _ in range(50)] + [V(s * u(1.0, 1.19), u(2.3, 2.75), u(-2.25, -1.75)) for s in (1, -1) for _ in range(25)]
    ob = [o for o in bpy.data.objects if o.type == "MESH"]; vs, fs = [], []
    for o in ob: M = o.matrix_world; k = len(vs); vs += [M @ v.co for v in o.data.vertices]; fs += [[i + k for i in p.vertices] for p in o.data.polygons if not o.name.startswith("cab.")]
    tree = BVHTree.FromPolygons(vs, fs); g = lambda b: V(b.x, b.z, -b.y); left = tot = 0
    for o in ob:
        M = o.matrix_world; dead = []
        for p in o.data.polygons:
            w = [M @ o.data.vertices[i].co for i in p.vertices]; c = M @ p.center; n = (M.to_3x3() @ p.normal).normalized(); Q = [c] + [c.lerp(x, .8) for x in w][:6]; L = max((x - c).length for x in w)
            if L > .25: Q += [c.lerp(a.lerp(b, k), j) for a, b in zip(w, w[1:] + w[:1]) for k in (0, .33, .66) for j in (.35, .65, .95)]
            ok = False
            for e in E:
                eb = B(*e)
                if n.dot(eb - c) < 1e-3 and L < .25: continue
                for q in Q:
                    d = eb - q
                    if n.dot(d) <= 1e-4 or not opening(e, g(q)): continue
                    if tree.ray_cast(q + n * .001 + d.normalized() * .001, d.normalized(), d.length)[0] is None: ok = True; break
                if ok: break
            tot += 1; left += ok
            if not ok: dead.append(p.index)
        if len(dead) == len(o.data.polygons): bpy.data.objects.remove(o)
        elif dead: b = bmesh.new(); b.from_mesh(o.data); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[i] for i in dead], context="FACES"); b.to_mesh(o.data); b.free()
    print(f"граней видно {left} из {tot}", flush=True); return tree
def rails(tree):
    e = V(.62, 2.67, -1.86); eb = B(*e); see = {"левый": [], "правый": []}; clear = lambda q: opening(e, q) and tree.ray_cast(eb, (B(*q) - eb).normalized(), (B(*q) - eb).length - .05)[0] is None
    for z in range(4, 121):
        for n, x in (("левый", .4055), ("правый", -.4055)):
            if clear(V(x, 0, z)): see[n].append(z)
    for n, z in see.items(): gap = [k for k in range(z[0], 121) if k not in z] if z else "нет"; print("РЕЛЬС", n, "виден с", z[0] if z else None, "м, разрывы:", gap, flush=True)
    for D in (12, 15, 20, 30, 40, 60): P = [(x, y) for x in (-.25, 0, .25) for y in (.02, .4, .8, 1.2, 1.6, 1.8)]; print(f"ФИГУРА {D} м:", sum(clear(V(x, y, D)) for x, y in P), "из", len(P), flush=True)
A = sys.argv[1:]
boiler(); ext.tanks()
for o in list(bpy.data.objects):                              # старые питательные трубы шли к высокому котлу
    if o.name.startswith(("feed", "clack")): bpy.data.objects.remove(o)
gear.steps(); gear.ends(); ext.cab()
for o in list(bpy.data.objects):                              # на будке снаружи отсюда видны только края крыши, стойки и козырьки
    if o.name.startswith(("mark", "tank.riv.b", "glow", "glass", "tmpg")) or (o.name.startswith("cab.") and not o.name.startswith(("cab.roof", "cab.rib", "cab.post", "cab.drip", "cab.gutter"))): bpy.data.objects.remove(o)
tree = cull(); rails(tree)
from collections import Counter; c = Counter()
for o in bpy.data.objects:
    if o.type == "MESH": o.data.calc_loop_triangles(); c[o.name.split(".")[0] + "." + (o.name.split(".") + [""])[1][:6]] += len(o.data.loop_triangles)
print("ТРЕУГОЛЬНИКИ", sum(c.values()), c.most_common(40), flush=True)
if "export" in A:
    keep = [o for o in bpy.data.objects if o.type == "MESH"]; old = {o.name for o in keep}; F.Q = 1; ext.cab()      # будка целиком: лампа и небо в запечке идут только через проёмы
    for o in bpy.data.objects:
        if o.type == "MESH" and o not in keep: o.name = "tmp." + o.name
    F.Q = 0; scene.bakelights(); os.makedirs("out", exist_ok=True); bl.export("out/loco-nose", lm=512, samples=int(next((a[2:] for a in A if a.startswith("s=")), 96)), eyes=None)
