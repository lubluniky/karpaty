"""Полустанок «на вимогу»: дощатая платформа, навес с шифером, лампа, часы, расписание, громкоговоритель. Ноль — ось пути, y=0 — верх рельса.
  python tools/places/platform.py [draft] [bake]"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
start("platform", "rail"); Y = .55; X0, X1, Z0, Z1 = 1.35, 4.42, -4.5, 4.5; WET = (.62, .60, .58)
low = grime(-.6, 1.0, .5, .5); deck = grime(-9, 1, 0, .35); wallg = grime(Y, .7, .45, .25)
# ---------- опоры и настил ----------
for x in (1.55, 2.92, 4.28):
    for z in (-4.25, -1.45, 1.5, 4.2): log(f"post{x}{z}", (x + u(-.03, .03), -1.7, z), (x, .33, z), u(.095, .115), "log", n=10, seg=3, t=(.62, .58, .55), f=low)
    plank(f"bear{x}", (.15, .17, Z1 - Z0 + .1), (x, .415, 0), "planks", t=(.6, .56, .53), f=low, bevel=.008)
n = 58; P = (Z1 - Z0) / n
for i in range(n):
    z = Z0 + P * (i + .5); y = Y - .0225 + u(-.004, .004)
    if i in (17,): continue                                                       # дыра: доски нет
    k = (.13 if i % 7 else .145, .045); a = dict(t=tuple(np.array(WET) * u(.82, 1.22)), f=deck, var=.10, wear=.005)
    if i == 40: broken(f"deck{i}", (2.0, k[1], k[0]), (X0 + 1.0, y - .012, z), "planks", 1, rot=(0, u(-1, 1), -1.1), **a); continue
    if i == 18: plank(f"deck{i}", (3.05, k[1], k[0]), ((X0 + X1) / 2 + .02, y + .012, z + .012), "planks", rot=(3, 1.6, .5), **a); continue
    plank(f"deck{i}", (X1 - X0 + u(-.05, .03), k[1], k[0]), ((X0 + X1) / 2 + u(-.02, .02), y, z), "planks", rot=(u(-.7, .7), u(-.35, .35), 0), **a)
    if i % 2 == 0: nails(f"nail{i}", [(x + u(-.02, .02), y + .023, z + s) for x in (1.55, 2.92, 4.28) for s in (-.035, .035)], r=.007)
plank("edge", (.05, .16, Z1 - Z0), (X0 - .03, .44, 0), "planks", t=(.58, .55, .5), f=low); plank("line", (.10, .012, Z1 - Z0 - .3), (X0 + .16, Y + .009, 0), "siding", t=(1.5, 1.45, 1.35), f=deck, bevel=.002)
for z in (Z0 - .03, Z1 + .03): plank(f"end{z}", (X1 - X0, .16, .04), ((X0 + X1) / 2, .43, z), "planks", t=(.58, .55, .5), f=low)
for a, b in ((-4.25, -1.45), (1.5, 4.2)): log(f"brace{a}", (1.48, -.55, a + .1), (1.5, .30, b - .1), .05, "log", n=7, seg=2, t=(.55, .5, .48), f=low)
# ступени с торца, по ходу
for i, (z, y) in enumerate(((4.72, .28), (5.02, .02), (5.32, -.24))): plank(f"step{i}", (1.25, .045, .27), (2.9, y, z), "planks", rot=(u(-1, 1), 0, u(-1.5, 1.5)), t=tuple(np.array(WET) * .95), f=deck, bevel=.007)
for x in (2.32, 3.48): plank(f"str{x}", (.05, .20, 1.25), (x, -.06, 5.03), "planks", rot=(41, 0, 0), t=(.55, .52, .5), f=low)
# ---------- навес ----------
ZS = (-2.35, -.25, 1.85); SL = 15.5; SX, SY = 1.72, 3.16; tan = math.tan(math.radians(SL)); roof = lambda x: SY - (x - SX) * tan
for z in ZS:
    for x in (2.62, 4.24):
        h = roof(x) - .20; plank(f"col{x}{z}", (.13, h - Y + .02, .13), (x, (h + Y) / 2, z), "siding", t=(.62, .82, .74), f=wallg, bevel=.008, grain="y", cut=3)
        if x < 3:
            for s in (-1, 1):
                if (z, s) in ((ZS[0], -1), (ZS[2], 1)): continue
                L = .62; o = bl.box(f"kb{z}{s}", (.07, L, .07), (x, h - .22, z + s * .23), "siding", .005, (s * 45, 0, 0), "y", tint=(.6, .8, .72)); tint(o, wallg)
for x in (2.62, 4.24): plank(f"plate{x}", (.12, .15, 5.0), (x, roof(x) - .135, -.25), "planks", t=(.62, .57, .52), bevel=.007)
for z in (-2.62, -1.42, -.25, .92, 2.12): plank(f"raft{z}", (3.15, .11, .06), ((SX + 4.75) / 2, roof((SX + 4.75) / 2) - .055 + .02, z), "planks", rot=(0, 0, -SL), t=(.66, .6, .55), bevel=.005, grain="x")
for x in (1.82, 2.5, 3.2, 3.9, 4.62): plank(f"bat{x}", (.09, .025, 5.25), (x, roof(x) + .028, -.25), "planks", rot=(0, 0, -SL), t=(.7, .64, .58), bevel=.003)
mossy = grime(-9, 1, 0, .55)
for i in range(5):
    z = -2.33 + i * 1.04; dy = (i % 2) * .007
    slate(f"rl{i}", (3.05 + u(-.02, .02), roof(3.05) + .068 + dy, z), 1.13, 1.9, SL + u(-.3, .3), u(-.6, .6), broke=((1, 1), .5) if i == 4 else ((1, -1), .28) if i == 1 else None, t=(.78, .8, .78), f=mossy)
    slate(f"ru{i}", (1.62 + u(-.02, .02), roof(1.62) + .088 + dy, z + u(-.01, .01)), 1.13, 1.62, SL + .5, u(-.8, .8) if i != 3 else 3.2, broke=((-1, -1), .42) if i == 0 else None, t=(.8, .82, .8), f=mossy)
for i in range(16): x = u(3.4, 4.85); z = u(-2.8, 2.2); moss(f"moss.r{i}", (x, roof(x) + .085, z), u(.04, .13), .3, t=(.8, .85, .6))
# задняя стена: вагонка стоймя, одной доски нет, одна висит на гвозде
WX = 4.20; i = 0; z = ZS[0] + .07
while z < ZS[2] - .05:
    w = .122; top = roof(WX) - .22; c = tuple(np.array((.62, .84, .76)) * u(.82, 1.15))
    if i == 21: pass
    elif i == 22: plank(f"bw{i}", (.022, top - Y - .1, w), (WX - .015, (top + Y) / 2 - .02, z - .10), "siding", rot=(5.5, 0, 0), t=c, f=wallg, grain="y", bevel=.003)
    else: plank(f"bw{i}", (.022, top - Y - .04 + u(-.02, .02), w), (WX, (top + Y) / 2 + .01, z), "siding", t=c, f=wallg, grain="y", bevel=.003, cut=3)
    z += .1275; i += 1
for y in (.95, 1.75, 2.12): plank(f"girt{y}", (.05, .08, 4.2), (WX + .04, y, -.25), "planks", t=(.6, .56, .5), f=wallg)
for s, z in enumerate((ZS[0], ZS[2])):                                             # боковые щиты
    for j in range(13 if s == 0 else 6):
        if s == 0 and j == 9: broken(f"sw{s}{j}", (.55, .125, .022), (3.90, Y + .1 + j * .131, z), "siding", -1, t=(.56, .76, .69), f=wallg, bevel=.003); continue
        plank(f"sw{s}{j}", (1.02, .125, .022), (3.68, Y + .1 + j * .131, z + u(-.003, .003)), "siding", rot=(0, 0, u(-.4, .4)), t=tuple(np.array((.62, .84, .76)) * u(.85, 1.12)), f=wallg, bevel=.003, cut=3)
    plank(f"sp{s}", (.08, (13 if s == 0 else 6) * .131 + .1, .08), (3.15, Y + ((13 if s == 0 else 6) * .131 + .1) / 2, z), "siding", t=(.6, .8, .72), f=wallg, grain="y", bevel=.006)
plank("rail1", (1.1, .05, .11), (3.68, Y + .93, ZS[2]), "planks", t=(.8, .74, .66), bevel=.008)
# скамья
for j, x in enumerate((3.70, 3.83, 3.96)): plank(f"seat{j}", (.115, .038, 2.7), (x, 1.0, -.95), "planks", rot=(0, 0, 0), t=(1.02, .92, .80) if j < 2 else (.85, .76, .66), bevel=.009, wear=.003)
for j, y in enumerate((1.24, 1.42)): plank(f"back{j}", (.03, .12, 2.7), (4.09 - .0 * j, y, -.95), "planks", rot=(0, 0, -8), t=(.95, .86, .75), bevel=.008)
for z in (-2.05, -.95, .15): plank(f"leg{z}", (.36, .40, .06), (3.83, .775, z), "planks", t=(.7, .64, .56), f=wallg, bevel=.006, grain="y"); plank(f"arm{z}", (.05, .60, .05), (4.10, 1.25, z), "planks", rot=(0, 0, -8), t=(.7, .64, .56), grain="y")
nails("sn", [(x, 1.02, z + s) for x in (3.70, 3.83, 3.96) for z in (-2.05, -.95, .15) for s in (-.012, .012)], r=.006)
# ---------- расписание, часы, лампа ----------
tz, ty = .98, 1.78; bl.box("tt.b", (.02, .84, .64), (4.17, ty, tz), "planks", .003, tint=(.5, .46, .42)); sign("text.tt", "timetable", (.54, .737), (4.155, ty, tz), (0, -90, 0), .03, 6)
for a, s in ((-.31, (.035, .86, .045)), (.31, (.035, .86, .045))): plank(f"tf{a}", s, (4.15, ty, tz + a), "veneer", t=(.55, .5, .45), grain="y", bevel=.006)
for a, s in ((-.41, (.035, .045, .66)), (.41, (.05, .045, .70))): plank(f"tg{a}", s, (4.15, ty + a, tz), "veneer", t=(.55, .5, .45), bevel=.006)
cx, cy, cz = 2.62, 2.40, -1.32; hang = roof(2.62) - .2
bl.pipe("clk.arm", [(cx, hang, cz), (cx, cy + .2, cz)], .014, "iron", tint=(.5, .5, .5)); bl.lathe("clk.body", [(0, -.06), (.17, -.06), (.205, -.05), (.215, -.062), (.222, -.05), (.215, -.03), (.21, 0), (.215, .03), (.222, .05), (.215, .062), (.205, .05), (.17, .06), (0, .06)], (cx, cy, cz), "paint", n=36, rot=(90, 0, 0), tint=(.42, .5, .46))
def hands(s):
    for a, L, w in ((3.555 * 30, .105, .013), (33.3 * 6, .155, .009)):
        r = math.radians(a); d = Vector((math.sin(r) * s, math.cos(r), 0)); bl.box(f"clk.h{a}{s}", (w, L + .03, .003), (cx + d.x * (L / 2 - .01), cy + d.y * (L / 2 - .01), cz + s * (.071 if w > .01 else .076)), "boiler", .001, rot=(0, 0, -a * s), grain="y")
for s in (1, -1): sign(f"text.c{s}", "clock", (.41, .41), (cx, cy, cz + s * .066), (0, 0 if s > 0 else 180, 0), disc=True); hands(s); bl.cyl(f"clk.p{s}", (cx, cy, cz + s * .062), (cx, cy, cz + s * .082), .012, "brass", n=10)
lx, ly, lz = 2.02, 2.60, .34; bl.pipe("lamp.arm", [(2.62, 2.64, lz), (2.40, 2.90, lz), (lx, 2.90, lz), (lx, ly + .16, lz)], .011, "iron", bend=.10, tint=(.55, .5, .46)); bl.box("lamp.b", (.02, .16, .09), (2.55, 2.68, lz), "iron", .003); plank("lamp.c", (.10, .10, .70), (2.62, 2.66, .12), "planks", t=(.6, .55, .5)); lampshade((lx, ly, lz), .175); lamp("bulb", (lx, ly - .02, lz), 38, 8., r=.028)
bl.pipe("wire", [(2.55, 2.72, lz + .02), (2.58, 2.82, .8), (2.60, 2.80, 1.6), (4.1, 2.45, 1.80), (4.75, 3.2, -1.5), (4.86, 4.55, -3.62)], .0045, "bakelite", bend=.2, n=5)
# ---------- табличка с названием ----------
for z in (2.42, 4.22): plank(f"np{z}", (.09, 2.55, .09), (4.28, -.2 + 2.0, z), "siding", rot=(0, 0, .8), t=(1.0, 1.0, .95), f=wallg, grain="y", bevel=.007)
for j in range(3): plank(f"nb{j}", (.028, .15, 2.1), (4.235, 1.96 + j * .152, 3.32), "planks", t=(.7, .66, .6), bevel=.004)
sign("text.name", "name", (2.02, .458), (4.212, 2.112, 3.32), (0, -90, -.0), .012, 6); sign("text.acc", "accepted", (1.0, .234), (4.215, 1.70, 3.22), (0, -90, 0), .02, 5); plank("nb4", (.02, .245, 1.02), (4.232, 1.70, 3.22), "planks", t=(.6, .56, .5), rot=(1.2, 0, 0))
# перила сзади слева
for z in (-4.35, -3.4): plank(f"rp{z}", (.08, 1.05, .08), (4.30, Y + .50, z), "planks", t=(.7, .66, .6), f=wallg, grain="y", bevel=.007)
for y in (1.02, 1.50): plank(f"rr{y}", (.04, .10, 2.05), (4.26, y, -3.38), "planks", t=(.72, .68, .62), rot=(u(-1, 1), 0, 0), bevel=.006)
plank("rr2", (2.4, .10, .04), (3.1, 1.50, -4.42), "planks", t=(.72, .68, .62), bevel=.006); plank("rp2", (.08, 1.05, .08), (1.98, Y + .5, -4.42), "planks", t=(.7, .66, .6), f=wallg, grain="y"); sign("text.warn", "warn", (.60, .24), (2.75, 1.42, -4.375), (0, 0, -3.5), .02, 4)
# ---------- столб с громкоговорителем ----------
sx, sz = 4.86, -3.62; log("pole", (sx, -1.7, sz), (sx + .06, 5.7, sz), .125, "log", .085, n=12, seg=9, t=(.62, .58, .54), f=grime(-.6, 1.6, .5, .6)); plank("cross", (.09, .10, 1.1), (sx + .02, 5.25, sz), "planks", rot=(2, 0, 0), t=(.6, .56, .52), bevel=.008)
for z in (-.45, -.18, .18, .45): bl.lathe(f"ins{z}", [(.01, -.02), (.012, .03), (.036, .035), (.04, .075), (.026, .085), (.034, .12), (.02, .145), (0, .15)], (sx + .02, 5.30, sz + z), "enamel", n=12, tint=(1.2, 1.2, 1.15))
for z, q in ((-.45, [(-.05, -.25, -.1), (-.18, -1.3, -.25), (-.30, -1.95, -.2)]), (.45, [(-.1, -.12, .15), (-.28, -.75, .35), (-.26, -1.35, .42)]), (.18, [(-.02, -.3, .03), (-.10, -.62, .02)])): bl.pipe(f"cut{z}", [(sx + .02, 5.37, sz + z)] + [(sx + a, 5.37 + b, sz + z + c) for a, b, c in q], .0045, "bakelite", bend=.3, n=5)
HR = (12, -58, 0); H = (sx - .30, 3.45, sz + .20); prof = [(0, -.26), (.055, -.25), (.075, -.20), (.075, -.10), (.045, -.08), (.05, 0), (.075, .10), (.125, .20), (.20, .28), (.222, .295), (.228, .29), (.20, .268), (.12, .18), (.065, .08), (.035, 0), (0, -.02)]
def horn():
    o = bl.lathe("horn", prof, (0, 0, 0), "paint", n=28, rot=(90, 0, 0), tint=(.62, .66, .62)); o.data.transform(Matrix.Rotation(math.radians(HR[1]), 4, "Z") @ Matrix.Rotation(math.radians(HR[0]), 4, "X")); o.location = bl.G(H); return o
horn(); bl.pipe("horn.a", [(sx - .02, 3.52, sz + .02), (H[0] + .12, 3.60, H[2] - .06), (H[0] + .02, 3.50, H[2])], .016, "iron", tint=(.5, .46, .42)); bl.cyl("horn.c", (sx, 3.46, sz), (sx + .003, 3.58, sz), .135, "iron", n=14, caps=False, tint=(.5, .46, .42)); bl.pipe("horn.w", [(H[0] + .16, 3.50, H[2] - .10), (sx - .10, 3.25, sz + .02), (sx - .13, 2.9, sz + .05), (sx - .20, 2.62, sz + .02)], .005, "bakelite", bend=.08, n=5)
# ---------- мелочь ----------
bl.lathe("bucket", [(0, .012), (.105, .012), (.108, 0), (.114, .0), (.148, .27), (.154, .275), (.154, .285), (.143, .28), (.108, .02), (0, .02)], (3.05, Y, -2.72), "rust", n=20, rot=(0, 0, 0), tint=(.8, .8, .8)); bl.pipe("bucket.h", [(3.05 + .15 * math.cos(a), Y + .275 - .11 * math.sin(a) * .3, -2.72 + .15 * math.sin(a)) for a in np.linspace(0, math.pi, 9)], .004, "iron", raw=True, n=5)
plank("lean", (.022, 1.9, .14), (4.02, Y + .92, 1.55), "planks", rot=(0, 0, 9), t=(.8, .75, .68), grain="y"); bl.box("stone", (.10, .045, .075), (3.86, 1.045, -.35), "concrete", .02, (4, 25, 0), seg=2, tint=(.6, .6, .58)); sign("text.note", "note", (.14, .177), (3.83, 1.0225, -.36), (-90, 0, 62), .02, 4)
for i in range(22): e = R.choice(((X1 - .06, u(Z0, Z1), .5), (u(2, X1), Z0 + .05, .5), (u(X0, X1), u(-4.4, 4.4), .35))); moss(f"moss{i}", (e[0], Y - .005, e[1]), u(.03, .10) * (1 if e[2] > .4 else .5), .32, t=(.75, .8, .55))
# земля и вагон рядом — только для света
bl.box("tmp.ground", (40, .2, 40), (0, -.62, 0), "gravel", 0, tint=(.55, .55, .5)); bl.box("tmp.bed", (2.6, .4, 40), (0, -.34, 0), "gravel", 0, tint=(.7, .7, .7))
# ---------- для мира ----------
META["flat"] = [dict(x0=1.2, z0=-5, x1=5.3, z1=6.2, y=-.52, soft=2.5)]; META["clear"] = [dict(x=3, z=0, r=6.5)]
floor(X0, Z0, X1, Z1, Y); floor(2.3, 4.5, 3.5, 5.5, Y, -.45, "z")
wall(4.12, -2.42, 4.32, 1.95, Y, 2.6); wall(3.11, -2.42, 4.2, -2.29, Y, 2.3); wall(3.11, 1.80, 4.2, 1.92, Y, 1.5); wall(3.62, -2.3, 4.14, .4, Y, 1.02)
for z in ZS: wall(2.55, z - .07, 2.69, z + .07, Y, 3)
wall(4.2, 2.3, 4.34, 4.3, Y, 2.4); wall(4.2, -4.48, 4.36, -2.42, Y, 1.55); wall(1.92, -4.48, 4.3, -4.36, Y, 1.55); wall(sx - .14, sz - .14, sx + .14, sz + .14, -1, 5.7); wall(X0, Z0, X1, Z1, -1, Y)
item("note1", (3.83, 1.03, -.36), -90); item("speaker", H, -58); item("sign", (4.21, 1.70, 3.22), -90); item("timetable", (4.15, ty, tz), -90); item("clock", (cx, cy, cz)); item("bench", (3.8, 1.0, -.95), -90); item("crate1", (3.55, Y, -3.6), 15); item("crate2", (3.75, Y, -2.95), 40); item("crate3", (3.6, Y, 2.5), -8)
stand(3.75, -1.6, -90, "sit"); stand(4.9, 1.2, -90, "watch"); stand(2.2, -4.0, 0, "queue"); stand(6.8, -1.0, -90, "watch")
if __name__ == "__main__":
    dr = "draft" in sys.argv; q = dict(size=(640, 448) if dr else (1194, 834), samples=24 if dr else 96)
    bpy.data.worlds[-1].node_tree.nodes["Background"].inputs[1].default_value = .035; bpy.data.worlds[-1].node_tree.nodes["Background"].inputs[0].default_value = (.5, .68, 1, 1)
    V = {"a": ((-1.6, 1.9, 6.6), (3.4, 1.6, -.6)), "b": ((2.0, Y + 1.62, 3.9), (3.9, 1.6, -1.5)), "c": ((1.8, Y + 1.62, -3.9), (3.9, 1.7, 1.8)), "d": ((2.3, Y + 1.62, .6), (4.2, 1.6, .5))}
    if "noshot" not in sys.argv:
        for k, (e, l) in V.items():
            t = bl.lamp("sky.torch", e, 60, .02, (1, .95, .85), 46, l); bl.shot(f"out/platform-{k}.png", e, l, exposure=1.6, **q); bpy.data.objects.remove(t)
    if "bake" in sys.argv: bpy.data.worlds[-1].node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); bpy.data.worlds[-1].node_tree.nodes["Background"].inputs[1].default_value = 1; export("platform", 1024, 256, gain=(1, 1, 1)); import shutil; shutil.copytree(OUT, "out/places", dirs_exist_ok=True)
