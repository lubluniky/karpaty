"""Пилорама во дворе «Лісової» (глава 2): рельсовая тележка с начатым бревном, стол с диском, движок с ремнём, гора опилок. Всё ниже 1,2 м: взгляды через двор проходят поверх.
Ноль — s=173, d=29, y=0 — земля двора, рельсы вдоль X. NAME=depot-sawmill tools/places/gpu.sh sawmill day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("sawmill", "ground", signs2); out = grime(-.05, .6, .5, .5); G3 = lambda k, c=(.95, .90, .82): tuple(np.array(c) * k); LG = (.60, .64, .70)
# ---------- путь тележки ----------
for i in range(15): plank(f"slp{i}", (.17, .12, 1.15 + u(-.1, .1)), (-6.3 + i * .9, .04, .45 + u(-.04, .04)), "planks", rot=(0, u(-3, 3), 0), t=G3(u(.55, .8)), f=out, bevel=.008)
for z in (.05, .85): bl.box(f"rl{z}", (12.9, .055, .022), (0, .155, z), "rust", .003); bl.box(f"rlb{z}", (12.9, .012, .07), (0, .112, z), "rust", 0)
cx = -2.6                                                                            # тележка с бревном
for z in (.12, .78): plank(f"cr{z}", (3.4, .13, .11), (cx, .36, z), "planks", t=G3(.75), f=out, bevel=.008)
for x in (-1.5, -.5, .5, 1.5): plank(f"crx{x}", (.12, .11, 1.02), (cx + x, .47, .45), "planks", t=G3(.7), f=out, bevel=.006); bl.box(f"crk{x}", (.05, .30, .035), (cx + x, .66, .93), "rust", .004, (-12, 0, 0)); bl.box(f"crh{x}", (.04, .04, .22), (cx + x, .80, .86), "rust", .004, (14, 0, 0))
for x in (-1.3, 1.3):
    for z in (.05, .85): bl.lathe(f"whl{x}{z}", [(0, -.03), (.10, -.03), (.10, .02), (.125, .02), (.125, .034), (0, .034)], (cx + x, .28, z), "iron", n=16, rot=(90, 0, 0), tint=(.7, .66, .62))
log("lg.main", (cx - 2.3, .80, .50), (cx + 2.2, .78, .50), .27, "bark", .25, n=16, seg=6, t=(.80, .78, .76), rough=.03)
bl.box("lg.cut", (3.0, .44, .012), (cx + .72, .79, .225), "planks", 0, tint=(1, .88, .66)); bl.box("lg.void", (3.0, .60, .20), (cx + .74, .79, .125), "coal", 0, tint=(0, 0, 0)).name = "tmp.void"
o = bpy.data.objects["lg.main"]; bm = bmesh.new(); bm.from_mesh(o.data)                 # плоскость пропила: всё, что за ней, прижато к ней
for v in bm.verts:
    g = v.co + o.location
    if g.x > cx - .75 and -g.y < .232: v.co.y = -.232 - o.location.y
bm.to_mesh(o.data); bm.free()
# ---------- стол с диском ----------
tx = .55
for z in (-.95, -.12): plank(f"tb{z}", (1.9, .14, .12), (tx, .62, z), "planks", t=G3(.8), f=out, bevel=.008)
for x in (-.82, .82):
    for z in (-.95, -.12): plank(f"tl{x}{z}", (.13, .62, .12), (tx + x, .30, z), "planks", t=G3(.72), f=out, grain="y", bevel=.008)
    plank(f"tx{x}", (.10, .10, .95), (tx + x, .22, -.53), "planks", t=G3(.65), f=out)
for i in range(4): plank(f"tt{i}", (1.96, .04, .185), (tx, .71, -.94 + i * .20), "planks", t=G3(u(.75, 1.)), f=out, bevel=.004)
bm = bmesh.new(); P = []; r = .46; n = 40
for i in range(n): a = i * math.tau / n; P += [(r * math.sin(a), r * math.cos(a)), (r * .92 * math.sin(a + .02), r * .92 * math.cos(a + .02))]
f_ = bm.faces.new([bm.verts.new((p[0], p[1], 0)) for p in P]); bmesh.ops.solidify(bm, geom=[f_], thickness=.006); bl.obj("blade", bm, "steel", (tx + .10, .70, .10), (0, 0, 7), tint=(.85, .74, .66)); bl.cyl("arb", (tx + .10, .66, -1.25), (tx + .10, .66, .16), .026, "iron", n=10); bl.cyl("arbn", (tx + .10, .70, .08), (tx + .10, .70, .13), .075, "iron", n=14, tint=(.6, .58, .55)); bl.lathe("pul", [(0, -.05), (.13, -.05), (.125, 0), (.13, .05), (0, .05)], (tx + .10, .66, -1.20), "iron", n=20, rot=(90, 0, 0), tint=(.65, .62, .6))
bl.sheet("grd", lambda i, j: (tx + .10 - .52 * math.cos(math.pi * (.12 + .5 * i)), .70 + .52 * math.sin(math.pi * (.12 + .5 * i)) * .93, .10 + (j - .5) * .10), 10, 1, "paint", .005, tint=(.62, .22, .16))
# ---------- движок и ремень ----------
ex, ez = 2.55, -2.05
for z in (-.32, .32): plank(f"es{z}", (1.7, .16, .16), (ex, .06, ez + z), "planks", t=G3(.6), f=out, bevel=.01)
bl.box("eb", (.95, .42, .52), (ex, .36, ez), "paint", .03, seg=2, tint=(.34, .44, .38)); bl.box("ec", (.36, .34, .36), (ex - .12, .74, ez), "iron", .02, tint=(.55, .53, .5)); [bl.box(f"ef{i}", (.44, .012, .44), (ex - .12, .62 + i * .045, ez), "iron", 0, tint=(.6, .57, .54)) for i in range(6)]
bl.lathe("fly", [(.03, -.035), (.24, -.02), (.25, -.045), (.32, -.045), (.32, .045), (.25, .045), (.24, .02), (.03, .035)], (ex - .30, .44, ez + .40), "iron", n=26, rot=(90, 0, 0), tint=(.7, .4, .33)); bl.cyl("flh", (ex - .30, .44, ez + .22), (ex - .30, .44, ez + .50), .035, "iron", n=10); bl.pipe("exh", [(ex + .05, .80, ez - .1), (ex + .42, .82, ez - .1), (ex + .42, 1.14, ez - .1)], .035, "rust", bend=.08, n=9); bl.cyl("tank", (ex + .15, .74, ez + .02), (ex + .46, .74, ez + .02), .13, "paint", n=16, bevel=.01, tint=(.34, .44, .38))
A, B = Vector((ex - .30, .44)), Vector((tx + .10, .66)); d = (B - A).normalized(); q = Vector((-d.y, d.x)); r1, r2 = .325, .135                        # ремень: две ветви, нижняя провисла
for s in (1, -1): bl.sheet(f"belt{s}", lambda i, j, s=s: (A.x + q.x * r1 * s + ((B.x + q.x * r2 * s) - (A.x + q.x * r1 * s)) * i, A.y + q.y * r1 * s + ((B.y + q.y * r2 * s) - (A.y + q.y * r1 * s)) * i - (.07 if s * q.y < 0 else .015) * math.sin(math.pi * i), ez + .40 + (-1.20 - ez - .40) * i + (j - .5) * .09), 10, 1, "leather", .006, tint=(.45, .4, .36))
def end(n, x, y, z, r, s, t=(.95, .82, .62)): o = bl.cyl(n, (x, y, z), (x + s * .012, y, z), r, "log", n=16, bevel=0, tint=t); return o
end("en0", cx - 2.31, .80, .50, .262, -1); end("en1", cx + 2.21, .78, .50, .20, 1)
# ---------- опилки, горбыль, брёвна ----------
def heap(name, x, z, r, h, t):
    s = R.random() * 9; bm = bmesh.new(); N, K = 20, 6; g = []
    for k in range(K + 1): rr = r * k / K; g.append([bm.verts.new((x + rr * math.cos(a) * (1 + .12 * noise.noise(Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, s)))), h * (1 - k / K) ** 1.25 * (1 + .25 * noise.noise(Vector((rr * 3 * math.cos(a), rr * 3 * math.sin(a), s)))) - .03 * (k == K), z + rr * math.sin(a))) for a in [math.tau * i / N for i in range(N)]] if k else [bm.verts.new((x, h, z))])
    for i in range(N): bm.faces.new((g[0][0], g[1][(i + 1) % N], g[1][i])); [bm.faces.new((g[k][i], g[k][(i + 1) % N], g[k + 1][(i + 1) % N], g[k + 1][i])) for k in range(1, K)]
    o = bl.obj(name, bm, "cloth", smooth=80, tint=t); bl.paint(o, var=.1, seed=1); return o
heap("dust", 1.5, 1.95, 1.25, .72, (1., .80, .50)); heap("dust2", -.4, -1.7, .8, .30, (.98, .76, .48)); wall(.9, 1.35, 2.1, 2.55, -.2, .5)
for i in range(11): plank(f"sl{i}", (2.9 + u(-.4, .3), .05, .17), (-4.4 + u(-.15, .15), .05 + .055 * (i // 4), -1.75 + (i % 4) * .2 + u(-.03, .03)), "bark" if i % 3 else "planks", rot=(u(-3, 3), u(-5, 5), 0), t=G3(u(.7, 1.05)), f=out, bevel=0)
for i in range(5): z = -1.1 + (i % 3) * .46 + (i // 3) * .23; log(f"lg{i}", (4.1, .18 + .36 * (i // 3), z + 1.4), (6.7 + u(-.2, .2), .18 + .36 * (i // 3), z + 1.4 + u(-.05, .05)), .20 + u(-.02, .02), "bark", .19, n=11, seg=3, t=(.72, .72, .74), f=out); end(f"en{i}a", 4.09, .18 + .36 * (i // 3), z + 1.4, .185, -1, (.8, .7, .55))
for i in range(60): plank(f"ch{i}", (u(.04, .2), .010, u(.015, .05)), (u(-3, 3.4), .012, u(-2.6, 2.7)), "planks", rot=(0, u(0, 360), u(-4, 4)), t=(1, .88, .64), bevel=0)
for i in range(12): moss(f"moss.g{i}", (u(-6.4, 6.6), 0, R.choice((-.15, 1.1)) + u(-.1, .1)), u(.05, .12), .4, t=(.65, .78, .48))
bl.pipe("hook", [(-1.2, .06, -1.0), (-2.4, .05, -1.15)], .02, "planks", n=6); bl.pipe("hookh", [(-2.4, .05, -1.15), (-2.56, .06, -1.17), (-2.54, .05, -1.02)], .012, "iron", n=5, bend=.03)
META["wet"] = .55; DENS.update({"slp": .4, "rl": .35, "lg": .7, "lg.": 1., "dust": .8, "ch": .15, "moss": .2, "sl": .6, "blade": 1.3, "ef": .5}); bl.box("tmp.ground", (40, .2, 40), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45)); bpy.data.objects.remove(bpy.data.objects["tmp.void"])
META["flat"] = [dict(x0=-7, z0=-3, x1=7, z1=3, y=0, soft=2)]; META["clear"] = [dict(x=x, z=0, r=4.2) for x in (-5, 0, 5)]
wall(cx - 2.3, .0, cx + 2.25, .95, -.2, 1.05); wall(tx - .98, -1.02, tx + .98, .15, -.2, .95); wall(ex - .85, ez - .42, ex + .85, ez + .50, -.2, 1.0); wall(4.1, .08, 6.7, 1.45, -.2, .72)
finish("sawmill", {"a": ((-1.5, 1.62, -5), (0, .5, 0)), "b": ((3.6, 1.62, 3.4), (.4, .6, -.4)), "c": ((-6.2, 1.62, 2.4), (-1.5, .7, .3)), "d": ((1.6, 1.4, -.4), (.5, .8, .1))}, 512, 256, pads=(1,))
