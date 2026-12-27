"""Сарай с ломом у ворот «Лісової» (глава 2): дощатый, проходной, ворота-купе с двух торцов. Середина и места под лом у стен пустые: лом, шкафчик ставит worldgen.
Ноль — середина сарая (s=186, d=15), y=0 — земля двора, x и z как у пути. NAME=depot-shed tools/places/gpu.sh shed day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("shed", "ground", signs2); HX, HZ, H = 4.5, 3.5, 3.2; FL = .04; SL = 25.; tn = math.tan(math.radians(SL)); G3 = lambda k, c=(.92, .90, .88): tuple(np.array(c) * k); out = grime(-.1, 1.1, .55, .5); ins = grime(FL, .8, .4, .05); mossy = grime(-9, 1, 0, .8)
Q = dict(x0=-HX, z0=-HZ, x1=HX, z1=HZ, h=H, holes=[("w", -1, 1), ("e", -1, 1)]); shell(Q); DOOR = [(-1.0, 1.0, -.3, 2.15)]
# ---------- обшивка и каркас ----------
for s in (1, -1):
    boards(f"wz{s}", "x", s * HZ, s, -HX - .03, HX + .03, .02, H + .06, (), .17, .024, .009, "planks", G3(1), out, .0)
    boards(f"wx{s}", "z", s * HX, s, -HZ, HZ, .02, H + .02, DOOR, .17, .024, .009, "planks", G3(1), out, .0)
    n = 41
    for i in range(n):                                                                       # фронтон
        z = -HZ + 2 * HZ * (i + .5) / n; h = (HZ - abs(z)) * tn + .02
        if h > .08: plank(f"gab{s}{i}", (.022, h, .162), (s * (HX + .013 + .006 * (i % 2)), H + .0 + h / 2, z), "planks", t=G3(u(.65, 1.1)), f=out, grain="y", bevel=0)
    plank(f"gabt{s}", (.05, .16, 2 * HZ + .1), (s * (HX + .045), H + .02, 0), "planks", t=G3(.72), f=out)
    for x in (-HX + .09, -1.5, 1.5, HX - .09): plank(f"pz{s}{x}", (.13, H, .13), (x, H / 2, s * (HZ - .075)), "planks", t=G3(u(.75, .95), (.95, .85, .75)), f=ins, grain="y", bevel=.01)
    for y in (.75, 1.75, 2.8): plank(f"rz{s}{y}", (2 * HX - .1, .10, .05), (0, y, s * (HZ - .03)), "planks", t=G3(u(.7, .9), (.95, .85, .75)), f=ins)
    for z in (-1.07, 1.07): plank(f"px{s}{z}", (.14, H, .14), (s * (HX - .07), H / 2, z), "planks", t=G3(u(.75, .95), (.95, .85, .75)), f=ins, grain="y", bevel=.01)
    for a, b in ((-HZ, -1.12), (1.12, HZ)):
        for y in (.75, 1.75): plank(f"rx{s}{a}{y}", (.05, .10, b - a), (s * (HX - .03), y, (a + b) / 2), "planks", t=G3(u(.7, .9), (.95, .85, .75)), f=ins)
        c = (a + b) / 2; L = math.hypot(b - a, 1.0); plank(f"bx{s}{a}", (.045, .11, L * .92), (s * (HX - .075), 1.25, c), "planks", rot=(math.degrees(math.atan2(1.0, b - a)) * (1 if a < 0 else -1), 0, 0), t=G3(.75, (.95, .85, .75)), f=ins)
    plank(f"hdr{s}", (.16, .18, 2.5), (s * (HX - .06), 2.24, 0), "planks", t=G3(.8, (.95, .85, .75)), bevel=.01); plank(f"topz{s}", (2 * HX + .3, .15, .14), (0, H - .04, s * (HZ - .08)), "planks", t=G3(.8, (.95, .85, .75)), bevel=.01)
    # ворота-купе: створка отодвинута и висит на рельсе снаружи
    dz = -s * 2.12; fx = s * (HX + .11); bl.box(f"dr.rail{s}", (.05, .055, 4.5), (s * (HX + .085), 2.36, -s * 1.05), "rust", .004, tint=(.7, .66, .62))
    for i in range(12): plank(f"dr{s}{i}", (.03, 2.16, .168), (fx, 1.14, dz + (i - 5.5) * .172), "siding", t=tuple(np.array((.50, .62, .56)) * u(.75, 1.05)), f=out, grain="y", bevel=0)
    for y in (.32, 1.14, 1.96): plank(f"dr.b{s}{y}", (.03, .13, 2.04), (fx + s * .028, y, dz), "siding", t=(.44, .54, .49), f=out)
    for k in (0, 1): plank(f"dr.x{s}{k}", (.026, .12, 2.12), (fx + s * .026, .73 + .82 * k, dz), "siding", rot=((1 if k else -1) * 18.5, 0, 0), t=(.42, .52, .47), f=out)
    for z in (-.72, .72): bl.cyl(f"dr.w{s}{z}", (fx + s * .01, 2.36, dz + z), (fx + s * .05, 2.36, dz + z), .062, "rust", n=14); bl.box(f"dr.h{s}{z}", (.008, .30, .05), (fx + s * .052, 2.24, dz + z), "rust", .002, tint=(.8, .75, .7))
    bl.pipe(f"dr.g{s}", [(fx + s * .03, 1.0, dz + s * .86), (fx + s * .09, 1.02, dz + s * .86), (fx + s * .09, 1.26, dz + s * .86), (fx + s * .03, 1.28, dz + s * .86)], .010, "iron", bend=.025, n=6)
    plank(f"thr{s}", (.36, .07, 2.05), (s * (HX - .02), .015, 0), "planks", t=G3(.7), f=ins, bevel=.012)
    wall(fx - .05, dz - 1.03, fx + .06, dz + 1.03, -.3, 2.25)
# ---------- фермы и крыша ----------
RH = gable("rf", -HX, HX, -HZ, HZ, H, SL, "x", .5, waves=7, broke=((1, 2, 2), (-1, 6, 2)), f=mossy)
for x in (-2.9, 0, 2.9):
    plank(f"tie{x}", (.10, .15, 2 * HZ), (x, H + .03, 0), "planks", t=G3(u(.7, .85), (.95, .85, .75)), bevel=.01); plank(f"king{x}", (.10, 1.45, .10), (x, H + .80, 0), "planks", t=G3(.75, (.95, .85, .75)), grain="y")
for x in (-HX + .05, -2.9, -1.45, 0, 1.45, 2.9, HX - .05):
    for s in (1, -1): plank(f"raf{x}{s}", (.07, .13, 4.35), (x, RH - 2.0 * tn - .10, s * 2.0), "planks", rot=(s * SL, 0, 0), t=G3(u(.65, .85), (.95, .85, .75)))
for s in (1, -1):
    for i in range(5): plank(f"lat{s}{i}", (2 * HX + .8, .035, .09), (0, RH - (.35 + i * .82) * tn - .02, s * (.35 + i * .82)), "planks", rot=(s * SL, 0, 0), t=G3(u(.65, .9), (.95, .85, .75)))
for i in range(24): s = R.choice((1, -1)); z = u(.2, 3.7); moss(f"moss.r{i}", (u(-4.8, 4.8), RH - z * tn + .07, s * z), u(.06, .18), .3, t=(.72, .8, .52))
# ---------- пол ----------
for i in range(36): plank(f"fl{i}", (.246, .04, 2 * HZ), (-HX + .125 + i * .25, FL - .02 + u(-.004, .004), 0), "planks", t=G3(u(.75, 1.05), (.95, .86, .75)), bevel=.003, wear=.006)
bl.box("sub", (2 * HX, .02, 2 * HZ), (0, -.03, 0), "coal", 0, tint=(.3, .3, .3))
# ---------- что висит и стоит: стены выше метра и углы ----------
def blade(name, at, r, n=36, t=(.8, .78, .76)):
    """Пильный диск на стене, лицом внутрь (−z·at)."""
    x, y, z = at; s = -1 if z > 0 else 1; bm = bmesh.new(); P = []
    for i in range(n): a = i * math.tau / n; P += [(r * math.sin(a), r * math.cos(a)), (r * .90 * math.sin(a + .02), r * .90 * math.cos(a + .02))]
    f = bm.faces.new([bm.verts.new((p[0], p[1], 0)) for p in P]); bmesh.ops.solidify(bm, geom=[f], thickness=.005); bl.obj(name, bm, "rust", (x, y, z), (0, 0 if s > 0 else 180, u(0, 90)), tint=t); bl.cyl(name + "h", (x, y, z + s * .002), (x, y, z + s * .014), .035, "coal", n=12, tint=(.3, .3, .3)); bl.cyl(name + "n", (x, y + .028, z - s * .04), (x, y + .028, z + s * .05), .008, "iron", n=6)
zi = HZ - .06; blade("bl1", (-1.35 + .6, 1.95, -zi + .03), .36); blade("bl2", (-1.35 + 1.30, 2.12, -zi + .03), .26, 28, (.95, .85, .8)); blade("bl3", (3.1, 2.05, zi - .03), .33)
plank("shelf", (1.6, .03, .22), (-3.2, 1.72, zi - .12), "planks", t=G3(.8, (.78, .68, .58))); [bl.box(f"shb{x}", (.03, .18, .18), (-3.2 + x, 1.62, zi - .10), "planks", .003, tint=(.6, .54, .48)) for x in (-.62, .62)]
for i, (x, r, h, l, t) in enumerate(((-.62, .07, .17, "rust", (1, .9, .85)), (-.42, .05, .11, "enamel", (.8, .5, .4)), (-.2, .085, .20, "paint", (.4, .5, .45)), (.12, .06, .14, "rust", (.9, .9, .9)), (.32, .05, .22, "bakelite", (1.4, 1.5, 1.3)), (.58, .075, .13, "iron", (.8, .8, .8)))): bl.lathe(f"jar{i}", [(0, 0), (r, 0), (r, h * .94), (r * .94, h), (r * .88, h * .9), (0, h * .9)], (-3.2 + x, 1.735, zi - .13 + u(-.02, .02)), l, n=14, tint=t)
def hang(name, pts, r, l="iron", **k): bl.pipe(name, pts, r, l, raw=True, n=5, **k)
hang("ch1", [(1.05 + .10 * math.sin(a), 1.72 - .42 * abs(math.sin(a * .5)) - .02 * a, -zi + .06 + .01 * math.sin(a * 5)) for a in np.linspace(.0, math.tau * 1.5, 40)], .011, "rust"); hang("rope", [(1.75 + .15 * math.sin(a), 1.55 + .22 * math.cos(a), -zi + .06 + .02 * math.cos(a * 3.1)) for a in np.linspace(0, math.tau * 3.2, 60)], .011, "cloth", tint=(1.25, 1.1, .8))
for x in (1.05, 1.75): bl.pipe(f"hk{x}", [(x, 1.80, -zi), (x, 1.78, -zi + .10), (x, 1.83, -zi + .11)], .007, "iron", n=5, bend=.015)
plank("saw", (1.35, .17, .003), (.45 + .9, 2.35, zi - .05), "rust", rot=(0, 0, 3), t=(1, .95, .9), bevel=0); [bl.pipe(f"sawh{s}", [(1.35 + s * .66, 2.28 + s * .035, zi - .05), (1.35 + s * .72, 2.52 + s * .035, zi - .05)], .018, "planks", n=7) for s in (1, -1)]
dx, dz = -HX + .45, -HZ + .45; bl.lathe("drum", [(0, .87), (.27, .87), (.275, .885), (.29, .885), (.29, .60), (.302, .59), (.302, .575), (.29, .565), (.29, .32), (.302, .31), (.302, .295), (.29, .285), (.29, .0), (0, 0)], (dx, FL, dz), "paint", n=22, tint=(.55, .30, .22)); wall(dx - .29, dz - .29, dx + .29, dz + .29, 0, .92)
for i in range(9): x = HX - .18 - (i % 3) * .10; plank(f"lean{i}", (.16, 2.75 - .12 * (i % 4), .035), (x, 1.36 - .05 * (i % 4), HZ - .28 - i * .042), "planks", rot=(9 - i * .4, u(-8, 8), u(-3, 3)), t=G3(u(.85, 1.25), (.78, .70, .58)), f=ins, grain="y")
wall(HX - .55, HZ - .62, HX, HZ, 0, 2.6)
for i in range(6): r_ = .055; bl.pipe(f"pp{i}", [(-HX + .16 + .02 * i, FL + .01, HZ - .75 - i * .09), (-HX + .12, FL + 2.35 - .15 * i, HZ - .28 - i * .13)], .024 + .004 * (i % 3), "rust" if i % 2 else "iron", n=8, tint=(.8, .76, .72))
wall(-HX, HZ - 1.3, -HX + .32, HZ, 0, 2.2)
for i in range(60): x, z = u(-4.2, 4.2), u(-3.2, 3.2); plank(f"chip{i}", (u(.03, .13), .004, u(.012, .03)), (x, FL + .006, z), "planks", rot=(0, u(0, 360), u(-6, 6)), t=(1, .9, .72), bevel=0)
# ---------- надписи и лампы ----------
sign("text.tag", "tag", (.95, .353), (-HX - .078, 2.78, 0), (0, -90, 1.2), .006, 2); sign("text.rule", "rule", (.62, .245), (HX + .055, 1.72, 1.75), (0, 90, -1.5), .006, 2)
B = (0, 2.62, 0); lampshade((B[0], B[1], B[2]), .19); bl.cyl("cord", (0, 2.77, 0), (0, H + .0, 0), .006, "bakelite", n=5); lamp("shed", (0, 2.585, 0), 330, 8.)
q = bracket("lb", (-HX - .05, 2.98, -1.25), (-1, 0)); lamp("shed_door", (q[0], q[1] - .03, q[2]), 60, 8.)
META["rooms"] = [dict(min=[-HX + .06, -.05, -HZ + .06], max=[HX - .06, H + 1.2, HZ - .06], power=.3)]; META["wet"] = .06
DENS.update({"w": .8, "gab": .4, "rf": .22, "moss": .2, "raf": .45, "lat": .25, "tie": .6, "king": .5, "p": .6, "r": .5, "fl": 1.15, "sub": .1, "dr": .7, "dr.": .4, "chip": .5, "text": 2.0, "bl": 1.2, "jar": .7, "shelf": .8, "lean": .5, "pp": .5, "ch": .3, "rope": .3, "drum": 1., "top": .5, "hdr": .6, "shade": .8, "bx": .5})
for o in list(bpy.data.objects):
    if o.name.startswith("fl"): hide(o, (0, -1, 0))
bl.box("tmp.ground", (60, .2, 60), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=-5.6, z0=-4.2, x1=5.6, z1=4.2, y=0, soft=2)]; META["clear"] = [dict(x=-3, z=0, r=5.2), dict(x=3, z=0, r=5.2)]; floor(-HX, -HZ, HX, HZ, FL)
stand(-6.4, 0, 90, "queue"); stand(0, 0, 90, "inside"); stand(HX + 1.6, 1.4, -90, "watch")
finish("shed", {"a": ((-9.5, 1.62, 4.6), (-3, 1.7, 0)), "b": ((-4.0, 1.62, 1.8), (2.5, 1.4, -1.6)), "c": ((3.9, 1.62, -.6), (-2.5, 1.5, 2.2)), "d": ((9.0, 1.62, -5.5), (3, 1.7, 0))}, 1024, 256, pads=(1,))
