"""Водокачка у пути: чан из клёпок на бревенчатых ногах, поворотный рукав, лестница, поплавковая рейка. Ноль — ось пути, y=0 — верх рельса; стоит в +x, слева по ходу поезда, как платформа.
  NAME=depot-tank tools/places/gpu.sh tank day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
start("tank", "rail"); CX, CZ, RT = 3.55, 0., 1.16; GY = -1.0; DK = 2.95; GREY = (.92, .89, .84); low = grime(GY, 1.3, .55, .7); wetf = grime(DK - .2, 1.3, .5, .55); mossy = grime(-9, 1, 0, .75)
g3 = lambda k: tuple(np.array(GREY) * k); gl = lambda k: tuple(np.array((.60, .64, .70)) * k)
# ---------- ноги, подкосы, настил ----------
for sx in (-1, 1):
    for sz in (-1, 1):
        x, z = CX + sx * .92, CZ + sz * .92; bl.box(f"foot{sx}{sz}", (.52, .60, .52), (x, GY + .02, z), "concrete", .05, (u(-3, 3), u(-9, 9), 0), seg=2, tint=(.55, .58, .52)); log(f"leg{sx}{sz}", (x, GY + .28, z), (CX + sx * .78, DK - .12, CZ + sz * .78), .135, "log", .115, n=11, seg=4, t=gl(u(.9, 1.1)), f=low)
for s in (-1, 1):
    for a, b, y0, y1 in ((-1, 1, .0, 1.25), (1, -1, .0, 1.25), (-1, 1, 1.4, 2.65), (1, -1, 1.4, 2.65)):
        k0, k1 = (.90 - .035 * (y0 + 1)), (.90 - .035 * (y1 + 1)); d = .10 if a > 0 else .14
        log(f"brz{s}{a}{y0}", (CX + a * k0, y0, CZ + s * (k0 + d)), (CX + b * k1, y1, CZ + s * (k1 + d)), .045, "log", n=6, seg=2, t=gl(.85), f=low); log(f"brx{s}{a}{y0}", (CX + s * (k0 + d), y0, CZ + a * k0), (CX + s * (k1 + d), y1, CZ + b * k1), .045, "log", n=6, seg=2, t=gl(.85), f=low)
    log(f"girt{s}", (CX - 1.15, 1.33, CZ + s * .86), (CX + 1.15, 1.33, CZ + s * .86), .07, "log", n=8, seg=2, t=gl(.9)); plank(f"cap{s}", (2.75, .22, .20), (CX, DK - .02, CZ + s * .78), "planks", t=gl(.85), f=wetf, bevel=.012)
for i in range(6): plank(f"joist{i}", (.13, .16, 2.7), (CX - 1.12 + i * .448, DK + .17, CZ), "planks", t=g3(u(.75, .95)), f=wetf, bevel=.008)
for i in range(15): plank(f"deck{i}", (2.72, .04, .172), (CX + u(-.03, .03), DK + .27, CZ - 1.26 + i * .18), "planks", t=g3(u(.75, 1.05)), f=mossy)
# ---------- чан ----------
B, HT, N = DK + .29, 1.80, 26; w = 2 * math.pi * RT / N
for i in range(N):
    a = i / N * math.tau; c = u(.72, 1.05) * (.62 if i in (12, 13, 19) else 1)                    # тёмные клёпки — где подтекает
    plank(f"stave{i}", (w * .985, HT + u(-.02, .03), .045), (CX + RT * math.sin(a), B + HT / 2, CZ + RT * math.cos(a)), "planks", rot=(0, math.degrees(a), 0), t=g3(c), f=grime(B, .9, .5, .5), grain="y", bevel=.005, wear=.002)
for k, y in enumerate((.16, .52, 1.0, 1.55)):
    rr = RT + .032; pts = [(CX + rr * math.sin(a), B + y + .006 * math.sin(a * 3 + k), CZ + rr * math.cos(a)) for a in np.linspace(0, math.tau, 40)]; bl.pipe(f"hoop{k}", pts, .014, "rust", raw=True, n=5, tint=(.9, .85, .8)); a = 2.2 + k * .3; bl.box(f"lug{k}", (.10, .06, .05), (CX + (rr + .02) * math.sin(a), B + y, CZ + (rr + .02) * math.cos(a)), "rust", .006, (0, math.degrees(a), 0))
bl.lathe("lid", [(RT + .02, 0), (RT + .02, .03), (0, .03)], (CX, B + HT - .06, CZ), "planks", n=26, tint=g3(.5))
M = 14
for i in range(M):                                                                   # крыша: шатёр из досок внахлёст
    a = (i + .5) / M * math.tau; L = 1.72; sl = 33.
    for j, off in enumerate((-.14, .14)):
        bm = bmesh.new(); hw0, hw1 = .035, math.tan(math.pi / M) * 1.46; x0 = (0 if j else -hw0, hw0 if j else 0); x1 = (0 if j else -hw1, hw1 if j else 0); y = .014 * (i % 2) + .010 * j; V = [(x0[0], y, .06), (x0[1], y, .06), (x1[1], y - 1.40 * math.tan(math.radians(sl)), 1.46 + u(-.03, .04)), (x1[0], y - 1.40 * math.tan(math.radians(sl)), 1.46 + u(-.03, .04))]
        f_ = bm.faces.new([bm.verts.new(v) for v in V]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if f_.normal.y < 0: bmesh.ops.reverse_faces(bm, faces=[f_])
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.024); o = bl.obj(f"rf{i}{j}", bm, "planks", (CX, B + HT + .90, CZ), (0, math.degrees(a), 0), "z", tint=g3(u(.7, 1.05))); tint(o, mossy)
bl.lathe("fin", [(.10, 0), (.10, .05), (.03, .12), (.035, .20), (0, .24)], (CX, B + HT + .86, CZ), "rust", n=10, tint=(.8, .75, .7))
for i in range(22): a = u(0, math.tau); r = u(.4, 1.4); moss(f"moss.r{i}", (CX + r * math.sin(a), B + HT + .93 - r * math.tan(math.radians(33)) + .02, CZ + r * math.cos(a)), u(.05, .15), .35, t=(.72, .8, .52))
# ---------- рукав, цепь, противовес ----------
P0 = (CX - RT - .02, B + .22, 0); bl.pipe("sp.neck", [(CX - RT + .1, B + .22, 0), (CX - RT - .30, B + .22, 0), (CX - RT - .30, B - .10, 0)], .085, "iron", bend=.12, n=12, tint=(.6, .58, .55)); bl.cyl("sp.fl", (CX - RT - .06, B + .22, 0), (CX - RT - .02, B + .22, 0), .15, "rust", n=16)
J = (CX - RT - .30, B - .16, 0); bl.cyl("sp.jt", (J[0], J[1] - .10, 0), (J[0], J[1] + .08, 0), .115, "rust", n=14, tint=(.8, .75, .7)); E = (1.92, 2.45, 1.95)
bl.pipe("sp.arm", [(J[0], J[1] - .04, .02), (J[0] - .02, J[1] - .12, .35), E, (E[0], E[1] - .32, E[2] + .12)], .075, "iron", bend=.14, n=12, tint=(.62, .6, .57)); bl.pipe("sp.sock", [(E[0], E[1] - .28, E[2] + .10), (E[0] + .01, E[1] - .62, E[2] + .16)], .088, "cloth", n=10, tint=(.4, .36, .3))
for k in (.35, .7): q = [J[i] * (1 - k) + E[i] * k for i in range(3)]; bl.cyl(f"sp.b{k}", (q[0], q[1] - .06, q[2] - .02), (q[0], q[1] - .08, q[2] + .03), .092, "rust", n=12)
A_ = (CX - 1.36, B + 1.35, .55); plank("sp.lev", (.07, .09, 2.3), (A_[0] + .02, A_[1], .35), "planks", rot=(9, 0, 0), t=g3(.8), bevel=.008); plank("sp.brk", (.35, .10, .10), (CX - RT - .10, B + 1.33, .30), "planks", t=g3(.75))
ch = lambda n_, a, b, r=.006: bl.pipe(n_, [a, tuple((np.array(a) + np.array(b)) / 2 + np.array((.01, -.01, .012))), b], r, "rust", bend=.02, n=4)
ch("ch1", (A_[0] + .01, A_[1] - .17, 1.42), (E[0] + .01, E[1] + .08, E[2] - .15)); ch("ch2", (E[0], E[1] - .05, E[2] - .05), (E[0] - .06, .98, E[2] - .02)); bl.pipe("ch.ring", [(E[0] - .06 + .07 * math.cos(a), .91 + .07 * math.sin(a), E[2] - .02) for a in np.linspace(0, math.tau, 14)], .008, "iron", raw=True, n=5)
bl.cyl("sp.wt", (A_[0] + .02, A_[1] + .02, -.86), (A_[0] + .02, A_[1] - .20, -.86), .11, "iron", n=12, tint=(.5, .48, .46)); ch("ch3", (A_[0] + .02, A_[1] + .17, -.76), (A_[0] + .02, A_[1] + .02, -.86))
# ---------- утеплённая труба, вентиль, лестница, рейка ----------
for s, (dx, dz, ry) in enumerate(((0, .19, 0), (0, -.19, 0), (.19, 0, 90), (-.19, 0, 90))):
    for j in (-1, 0, 1): plank(f"duct{s}{j}", (.125, DK - GY + .1, .022), (CX + dx + (j * .127 if ry == 0 else 0), (DK + GY) / 2, CZ + dz + (j * .127 if ry else 0)), "planks", rot=(0, ry, u(-.3, .3)), t=g3(u(.6, .9)), f=low, grain="y", bevel=.002)
vx, vy = CX - .30, .32; bl.cyl("v.st", (CX - .18, vy, 0), (vx - .10, vy, 0), .018, "iron", n=8); bl.pipe("v.rim", [(vx - .09, vy + .15 * math.sin(a), .15 * math.cos(a)) for a in np.linspace(0, math.tau, 22)], .014, "rust", raw=True, n=6, tint=(1, .55, .45))
for k in range(4): a = k * math.pi / 2 + .4; bl.cyl(f"v.sp{k}", (vx - .09, vy, 0), (vx - .09, vy + .15 * math.sin(a), .15 * math.cos(a)), .008, "rust", n=5, bevel=0)
lz = CZ - 1.36
for x in (-.21, .21): log(f"ld{x}", (CX + .35 + x, GY - .1, lz - .55), (CX + .35 + x, B + HT + .05, lz + .10), .034, "log", n=7, seg=3, t=gl(.95), f=low)
for i in range(15):
    if i == 9: continue
    k = (i + .8) / 16; bl.cyl(f"rung{i}", (CX + .10, GY + (B + HT - GY) * k, lz - .55 + .65 * k), (CX + .60, GY + (B + HT - GY) * k + u(-.01, .01), lz - .55 + .65 * k), .018, "planks", n=6, bevel=0, tint=g3(.95))
plank("gauge", (.13, 1.75, .02), (CX - .62, B + .95, CZ + 1.10), "siding", rot=(0, -30, 0), t=(1.1, 1.05, .95), f=grime(B, .8, .3, .2), grain="y")
for i in range(8): bl.box(f"gm{i}", (.07 if i % 2 else .11, .012, .004), (CX - .626, B + .22 + i * .21, CZ + 1.113), "coal", 0, (0, -30, 0), tint=(.4, .4, .4))
bl.box("gptr", (.18, .03, .012), (CX - .63, B + .48, CZ + 1.125), "rust", .002, (0, -30, 4), tint=(1, .5, .4)); ch("gch", (CX - .57, B + 1.84, CZ + 1.115), (CX - .63, B + .50, CZ + 1.13), .004)
for i in range(26): a = u(0, math.tau); r = u(.2, 1.7); moss(f"moss.g{i}", (CX + r * math.sin(a), GY + .0, CZ + r * math.cos(a)), u(.06, .17), .4, t=(.62, .76, .45))
# ---------- свет и мир ----------
META["wet"] = .7; DENS.update({"leg": .7, "br": .4, "foot": .5, "joist": .4, "deck": .4, "stave": .9, "hoop": .3, "rf": .6, "moss": .25, "duct": .5, "rung": .4, "ld": .4, "ch": .2, "lid": .1, "sp": .8, "gauge": 1.2, "v.": .8, "cap": .5, "girt": .4})
for o in list(bpy.data.objects):
    if o.name.startswith("deck"): hide(o, (0, 1, 0)) if abs(o.location.y) < .7 else None
    elif o.name.startswith("foot"): hide(o, below=GY - .02)
bl.box("tmp.ground", (40, .2, 40), (0, GY - .10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=2.2, z0=-1.9, x1=5.3, z1=1.9, y=GY, soft=1.6)]; META["clear"] = [dict(x=CX, z=0, r=4.2)]
for sx in (-1, 1):
    for sz in (-1, 1): wall(CX + sx * .9 - .2, sz * .9 - .2, CX + sx * .9 + .2, sz * .9 + .2, GY, DK)
wall(CX - .23, -.23, CX + .23, .23, GY, DK); wall(CX + .05, lz - .62, CX + .65, lz - .2, GY, 1.2)
item("water_valve", (vx - .09, vy, 0), -90); item("water_chain", (E[0] - .06, .92, E[2] - .02), -90); stand(CX + 1.9, .4, -90, "watch"); stand(CX, -.55, -90, "hide")
finish("tank", {"a": ((-2.6, 1.7, 7.0), (3.0, 2.4, 0)), "b": ((1.2, .9, -4.6), (3.6, 2.7, 0)), "c": ((1.0, .62, 3.4), (3.4, 2.4, .4))}, 512, 192, pads=(1,))
