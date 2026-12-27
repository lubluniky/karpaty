"""Низкая платформа станции «Лісова» (глава 2): настил, вывеска, скамья, часы 03:33 и два фонаря. Стен нет: здесь разбираются пятеро.
Ноль — ось пути у s=133, y=0 — верх рельса, платформа в +x (слева по ходу). NAME=depot-lisova tools/places/gpu.sh lisova day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("lisova", "rail", signs2); GY, TP = -.95, -.55; X0, X1, Z0, Z1 = 3.2, 5.3, -13., 13.; G3 = lambda k, c=(.96, .92, .86): tuple(np.array(c) * k); low = grime(GY, .5, .5, .6); mossy = grime(-9, 1, 0, .55)
n = 146; p = (Z1 - Z0) / n
for i in range(n):
    z = Z0 + p * (i + .5); k = u(.6, 1.05)
    if i in (31, 32, 97): broken(f"dk{i}", (1.2 + u(-.1, .2), .045, p - .012), (X0 + .62, TP - .024, z), "planks", 1, t=G3(k), f=mossy, bevel=.004); continue
    plank(f"dk{i}", (X1 - X0 + u(-.04, .04), .045, p - .010), ((X0 + X1) / 2 + u(-.02, .02), TP - .024 + u(-.004, .004), z), "planks", t=G3(k), f=mossy, bevel=.004)
for i in range(7):
    a, b = Z0 + 26 * i / 7, Z0 + 26 * (i + 1) / 7
    for x in (X0 + .10, X1 - .10, (X0 + X1) / 2): plank(f"bm{i}{x:.1f}", (.14, .18, b - a - .01), (x, TP - .14, (a + b) / 2), "planks", t=G3(u(.6, .8)), f=low, bevel=.008)
    for x in (X0 + .12, X1 - .12): log(f"pl{i}{x:.1f}", (x, GY - .5, a + .3), (x, TP - .2, a + .3), .10, "log", n=8, seg=1, t=(.55, .58, .62), f=low)
plank("edge", (.10, .06, 26), (X0 + .05, TP + .012, 0), "siding", t=(.95, .90, .62), bevel=.006, cut=14, f=grime(-9, 1, 0, .2))                # белёная кромка
for zc in (-9.2, 3.2):                                                                      # сходы во двор
    for k in range(2): plank(f"sp{zc}{k}", (.30, .045, 1.9), (X1 + .16 + k * .30, TP - .13 - k * .13, zc), "planks", t=G3(u(.7, .95)), f=mossy, bevel=.006)
    for s in (-.85, .85): plank(f"sps{zc}{s}", (.62, .22, .05), (X1 + .30, TP - .26, zc + s), "planks", rot=(0, 0, -23), t=G3(.65), f=low)
    floor(X1, zc - .95, X1 + .62, zc + .95, TP - .02, GY, "x")
floor(X0, Z0, X1, Z1, TP); wall(X0, Z0, X1, Z1, GY - .1, TP)
# ---------- вывеска ----------
SX = X1 - .16
for s in (-1.38, 1.38): log(f"sg{s}", (SX, GY - .3, -2.6 + s), (SX, 2.35, -2.6 + s), .07, "log", .06, n=8, seg=2, t=(.6, .64, .70), f=low); wall(SX - .08, -2.6 + s - .08, SX + .08, -2.6 + s + .08, TP, 2.3)
for k in range(3): plank(f"sgb{k}", (.026, .205, 2.86), (SX - .078, 1.62 + (k - 1) * .212, -2.6), "planks", t=G3(.55), bevel=.003, twist=0, wear=0)
sign("text.name", "name", (2.76, .625), (SX - .099, 1.62, -2.6), (0, -90, 0), .008, 3); plank("sgr", (.34, .025, 3.1), (SX - .02, 2.40, -2.6), "planks", rot=(0, 0, 9), t=G3(.7), f=mossy); META["items"].append(dict(id="lisova_sign", x=round(SX - .1, 3), y=1.62, z=-2.6, yaw=-1.571))
# ---------- скамья, урна, ящик с песком ----------
bz = 1.0 - .9; bx = X1 - .38
for k in range(3): plank(f"bn{k}", (.115, .035, 1.9), (bx - .13 + k * .13, TP + .46, bz), "siding", t=(.60, .74, .66), bevel=.006)
for k in range(2): plank(f"bk{k}", (.03, .13, 1.9), (bx + .20 + k * .03, TP + .68 + k * .17, bz), "siding", rot=(0, 0, -8), t=(.58, .72, .64), bevel=.006)
for s in (-.72, .72): bl.pipe(f"bnl{s}", [(bx - .17, TP, bz + s), (bx - .17, TP + .43, bz + s), (bx + .17, TP + .43, bz + s), (bx + .25, TP + .92, bz + s)], .016, "iron", bend=.03, n=6, tint=(.6, .58, .55)); bl.pipe(f"bnm{s}", [(bx + .16, TP + .43, bz + s), (bx + .20, TP, bz + s)], .016, "iron", n=6, tint=(.6, .58, .55))
wall(bx - .22, bz - .97, bx + .28, bz + .97, TP, TP + .5)
bl.lathe("urn", [(0, .02), (.12, .02), (.13, .0), (.16, .40), (.17, .41), (.15, .41), (.12, .04), (0, .04)], (X1 - .30, TP, -4.75), "paint", n=18, tint=(.42, .52, .46)); wall(X1 - .47, -4.92, X1 - .13, -4.58, TP, TP + .42)
bl.box("sand", (.55, .50, .95), (X1 - .34, TP + .25, 8.3), "paint", .008, tint=(.62, .20, .15)); bl.box("sand.t", (.60, .04, 1.0), (X1 - .34, TP + .52, 8.3), "paint", .008, (0, 0, 7), tint=(.58, .18, .14)); wall(X1 - .62, 7.82, X1 - .06, 8.78, TP, TP + .55)
# ---------- фонари, часы, провод ----------
for i, z in enumerate((-7.0, 5.6)):
    lx = X1 - .14; log(f"lp{i}", (lx, GY - .4, z), (lx + u(-.03, .03), 3.15, z), .085, "log", .065, n=9, seg=3, t=(.6, .64, .70), f=low); q = bracket(f"lb{i}", (lx - .06, 2.92, z), (-1, 0), .18); lamp(f"lisova{i + 1}", (q[0], q[1] - .03, q[2]), 80, 11.); wall(lx - .09, z - .09, lx + .09, z + .09, TP, 3)
cz = 5.6; bl.cyl("ck.b", (X1 - .235, 1.55, cz), (X1 - .30, 1.55, cz), .215, "paint", n=28, bevel=.008, tint=(.30, .38, .34)); sign("text.clock", "clock", (.38, .38), (X1 - .305, 1.55, cz), (0, -90, 0), disc=True); item("lisova_clock", (X1 - .31, 1.55, cz), -90)
for i in range(46): moss(f"moss.g{i}", R.choice(((X1 + u(0, .12), GY, u(Z0, Z1)), (X0 - .02, GY - .1, u(Z0, Z1)), (X1 - u(0, .1), TP + .005, u(Z0, Z1)))), u(.04, .13), .4, t=(.65, .78, .48))
META["wet"] = .85; DENS.update({"dk": .85, "bm": .25, "pl": .2, "moss": .15, "edge": .7, "sp": .5, "text": 1.8, "sg": .5, "bn": .9, "bk": .9, "lp": .5, "urn": .8, "sand": .7})
for o in list(bpy.data.objects):
    if o.name.startswith("dk"): hide(o, (0, -1, 0))
    elif o.name.startswith("pl"): hide(o, below=GY - .4)
bl.box("tmp.ground", (60, .2, 60), (0, GY - .10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=X0 + .9, z0=Z0 - .5, x1=X1 + 1.6, z1=Z1 + .5, y=GY, soft=1.4)]; META["clear"] = [dict(x=4.6, z=z, r=4.2) for z in (-12, -7, -2, 3, 8, 12)]
stand(4.3, -4.0, 0, "queue"); stand(4.2, 3.4, 180, "queue"); stand(4.0, 10.5, 180, "watch")
finish("lisova", {"a": ((1.9, .95, 8.5), (4.6, .6, -2)), "b": ((3.9, TP + 1.62, 1.8), (5.1, 1.5, -2.6)), "c": ((8.6, .67, 2.0), (4.4, .3, -2.5)), "d": ((3.7, TP + 1.62, 1.6), (5.0, 1.0, 5.4))}, 1024, 192, pads=(1,))
