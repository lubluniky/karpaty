"""Столовая «Лісової» (глава 2): проходная, свет горит, никого, на столах накрыто на двоих. Мавку видно сквозь окна, поэтому стёкла чистые, занавески только по краям.
Ноль — s=159, d=14, y=0 — земля двора. Столы сервер ставит сам (things: table) или их лепим мы: TABLES. NAME=depot-canteen tools/places/gpu.sh canteen day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("canteen", "ground", signs2); HX, HZ, H = 3.5, 8.5, 3.0; FL = .04; TABLES = [(-1.5, -5.5), (1.5, -1.5), (-1.5, 2.5)]; TH = .75; WY0, WY1 = .95, 2.05; mossy = grime(-9, 1, 0, .8); out = grime(-.1, 1.1, .55, .45); ins = grime(FL, .5, .35, 0); G3 = lambda k, c=(.92, .86, .78): tuple(np.array(c) * k); FR = (.80, .88, .92)
WZ = [(-7., -5.), (-3.6, -1.6), (-.2, 1.8), (3.2, 5.2)]; WN = [(-3., -1.6), (1.6, 3.)]; DR = (-1., 1.)
shell(dict(x0=-HX, z0=-HZ, x1=HX, z1=HZ, h=H, holes=[("s", *DR), ("n", *DR), *[("n", a, b, WY0, WY1) for a, b in WN], *[(k, a, b, WY0, WY1) for k in "we" for a, b in WZ]]))
HO = {("z", 1): [(a, b, WY0, WY1) for a, b in WZ], ("z", -1): [(a, b, WY0, WY1) for a, b in WZ], ("x", 1): [(*DR, -.4, 2.15), *[(a, b, WY0, WY1) for a, b in WN]], ("x", -1): [(*DR, -.4, 2.15)]}
# ---------- стены: снаружи облезлая штукатурка на кирпичном цоколе, внутри панель масляной краской и побелка ----------
for (ax, s), ho in HO.items():
    at, E, e = (HX, HZ, .12) if ax == "z" else (HZ, HX, .12)
    skin(f"wo{ax}{s}", ax, s * (at + e), s, -E - e, E + e, .34, H + .05, ho, "peeled", (.76, .86, .84), out, .7, .06, .02)
    ho2 = [h for h in ho if h[2] < 0]; skin(f"wb{ax}{s}", ax, s * (at + e + .03), s, -E - e - .03, E + e + .03, -.12, .36, ho2, "brick", (.85, .74, .70), out, .7); skin(f"wi{ax}{s}", ax, s * (at - e), -s, -E + e, E - e, 1.32, H, ho, "peeled", (.74, .92, 1.), None, .8, .04); skin(f"wp{ax}{s}", ax, s * (at - e - .004), -s, -E + e, E - e, FL, 1.32, ho, "paint", (.42, .62, .54), ins, .7, .05)
    seg = [(-E + e, E - e)]
    for h in [q for q in ho if q[2] < 1.32 < q[3]]: seg = [q for a, b in seg for q in ((a, min(b, h[0] - .07)), (max(a, h[1] + .07), b)) if q[1] - q[0] > .05]
    for k, (a, b) in enumerate(seg): plank(f"ln{ax}{s}{k}", (b - a, .035, .014) if ax == "x" else (.014, .035, b - a), ((a + b) / 2, 1.325, s * (at - e - .008)) if ax == "x" else (s * (at - e - .008), 1.325, (a + b) / 2), "siding", t=(.55, .30, .26), bevel=0)
    seg = [(-E + e, E - e)] if not ho2 else [(-E + e, DR[0] - .08), (DR[1] + .08, E - e)]
    for k, (a, b) in enumerate(seg): plank(f"sk{ax}{s}{k}", (b - a, .11, .022) if ax == "x" else (.022, .11, b - a), ((a + b) / 2, FL + .055, s * (at - e - .012)) if ax == "x" else (s * (at - e - .012), FL + .055, (a + b) / 2), "siding", t=(.50, .36, .30), bevel=.004)
    for k, h in enumerate(ho):
        d = h[2] < 0; casing(f"cs{ax}{s}{k}", ax, s * at, h[0], h[1], 0 if d else h[2], h[3], .31, .07, t=FR, f=out if not d else None, sill=not d)
        if d: continue
        sash(f"ss{ax}{s}{k}", ax, s * (at + .03), h[0], h[1], h[2], h[3], 2 if h[1] - h[0] < 1.8 else 3, 2, t=FR, n=s)
        for j, (a, b) in enumerate(((h[0] - .10, h[0] + .20), (h[1] - .20, h[1] + .10))):                # занавески стянуты к краям
            ph = u(0, 6); f = lambda i, q, a=a, b=b, ph=ph, j=j: (((a + (b - a) * i - (a + .05 if j == 0 else b - .05)) * (.45 + .55 * abs(q - .42) ** .6 * 1.3 if q < .99 else 1) + (a + .05 if j == 0 else b - .05)), WY1 + .10 - (WY1 - WY0 + .16) * (1 - q), s * (at - .17) + .022 * math.sin(i * 22 + ph)); fn = f if ax == "x" else (lambda i, q, f=f: (f(i, q)[2], f(i, q)[1], f(i, q)[0])); o = bl.sheet(f"cu{ax}{s}{k}{j}", fn, 9, 4, "cloth", .004, tint=(1., .95, .82)); bl.paint(o, var=.05, seed=1)
        p = [(h[0] - .16, WY1 + .12), (h[1] + .16, WY1 + .115)]; bl.pipe(f"cr{ax}{s}{k}", [(a, y, s * (at - .17)) if ax == "x" else (s * (at - .17), y, a) for a, y in p], .007, "brass", n=5)
for s in (1, -1): plank(f"thr{s}", (2.0, .07, .34), (0, .01, s * HZ), "planks", t=G3(.75), f=ins, bevel=.012)
# створки распахнуты внутрь, к стене
for s in (1, -1):
    for k in (-1, 1):
        x = k * 1.03; zc = s * (HZ - .14 - .50); plank(f"dl{s}{k}", (.036, 2.08, .96), (x + k * .02, FL + 1.05, zc), "siding", rot=(0, -s * k * 3, 0), t=(.62, .76, .72), f=ins, grain="y", bevel=.005)
        for y, h in ((.45, .62), (1.45, .95)): plank(f"dp{s}{k}{y}", (.012, h, .68), (x - k * .004, FL + y, zc), "siding", rot=(0, -s * k * 3, 0), t=(.54, .68, .64), f=ins, grain="y", bevel=.004)
        bl.pipe(f"dh{s}{k}", [(x - k * .01, FL + .95, zc - s * .38), (x - k * .06, FL + .97, zc - s * .38), (x - k * .06, FL + 1.13, zc - s * .38), (x - k * .01, FL + 1.15, zc - s * .38)], .009, "brass", bend=.02, n=6)
# ---------- пол, потолок, крыша ----------
for i in range(28):                                                                       # половицы по три куска вразбежку
    x = -HX + .125 + i * .25; e = [-HZ, -HZ + (3.6, 5.4, 4.5)[i % 3], (2.2, 3.6, 1.2)[i % 3], HZ]
    for k in range(3): plank(f"fl{i}.{k}", (.247, .04, e[k + 1] - e[k] - .004), (x, FL - .02 + u(-.002, .002), (e[k] + e[k + 1]) / 2), "floor", t=tuple(np.array((1., .80, .66)) * (u(.8, 1.) * (.82 if abs(x) < .9 else 1))), bevel=.002, wear=.001, twist=.15)
for i in range(18): plank(f"ce{i}", (2 * HX, .02, .95), (0, H - .0, -HZ + .47 + i * .945), "paint", t=tuple(np.array((.93, .93, .86)) * u(.88, 1.02)), bevel=.004)
for z in (-5.6, -1.9, 1.9, 5.6): plank(f"cb{z}", (2 * HX - .2, .12, .16), (0, H - .07, z), "paint", t=(.86, .90, .88), bevel=.008)
bl.box("sub", (2 * HX, .02, 2 * HZ), (0, -.03, 0), "coal", 0, tint=(.3, .3, .3)); SL = 24.; tn = math.tan(math.radians(SL)); RH = gable("rf", -HX, HX, -HZ, HZ, H, SL, "z", .5, waves=6, thin=True, fine=3, broke=((1, 3, 2), (-1, 9, 2), (-1, 2, 0)), f=mossy)
for s in (1, -1):
    for i in range(38): x = -HX - .1 + (2 * HX + .2) * (i + .5) / 38; h = (HX + .1 - abs(x)) * tn + .06; plank(f"gab{s}{i}", (.182, h, .022), (x, H + .03 + h / 2, s * (HZ + .10 + .006 * (i % 2))), "planks", t=G3(u(.65, 1.05)), f=mossy, grain="y", bevel=0)
    plank(f"gbt{s}", (2 * HX + .4, .15, .05), (0, H + .04, s * (HZ + .15)), "siding", t=FR, f=mossy); plank(f"fas{s}", (.03, .16, 2 * HZ + 1), (s * (HX + .47), H - .10, 0), "siding", t=(.7, .78, .80), f=mossy)
for i in range(18): s = R.choice((1, -1)); x = u(.2, 3.7); moss(f"moss.r{i}", (s * x, RH - x * tn + .07, u(-8.7, 8.7)), u(.06, .19), .3, t=(.72, .8, .52))
bl.box("chim", (.50, 1.3, .50), (2.45, RH - 2.45 * tn + .45, 7.1), "brick", .012, tint=(.8, .74, .72)); bl.pipe("chim.p", [(2.45, RH - 2.45 * tn + 1.05, 7.1), (2.45, RH - 2.45 * tn + 1.55, 7.1)], .10, "rust", n=10)
for i in range(9): moss(f"moss.g{i}", (R.choice((-1, 1)) * (HX + .18), 0, u(-8, 8)), u(.05, .14), .4, t=(.65, .78, .48))
# ---------- посуда ----------
def plate_(name, at, wet=0, n=16): bl.lathe(name, [(0, .004), (.062, .004), (.075, .009), (.112, .020), (.115, .023), (.111, .024), (.073, .013), (.060, .008), (0, .008)], at, "enamel", n=n, tint=(1, 1, .96) if not wet else (.80, .86, .88))
def bowl(name, at, t=(.95, .98, 1)): bl.lathe(name, [(0, .003), (.040, .003), (.044, 0), (.070, .030), (.078, .052), (.075, .052), (.066, .030), (.038, .010), (0, .010)], at, "enamel", n=14, tint=t)
def mug(name, at, a=0, t=(.62, .80, .86)): bl.lathe(name, [(0, .004), (.034, .004), (.036, 0), (.040, .003), (.041, .080), (.038, .080), (.035, .008), (0, .008)], at, "enamel", n=12, tint=t); bl.pipe(name + "h", [(at[0] + r * math.sin(a), at[1] + y, at[2] + r * math.cos(a)) for r, y in ((.038, .066), (.066, .058), (.064, .026), (.038, .020))], .0045, "enamel", n=5, bend=.012, tint=t)
def spoon(name, at, a, t=(.95, .95, 1)): x, y, z = at; s, c = math.sin(math.radians(a)), math.cos(math.radians(a)); bl.box(name, (.007, .0025, .115), (x, y + .003, z), "iron", 0, (0, a, 0), tint=t); bl.lathe(name + "b", [(0, .001), (.012, .002), (.0165, .006), (.015, .006), (0, .003)], (x + s * .070, y, z + c * .070), "iron", n=10, tint=t)
def stool(id, x, z, a): bl.box(f"sl{id}", (.34, .032, .32), (x, FL + .44, z), "planks", .008, (0, a, 0), tint=(.95, .80, .66)); [bl.cyl(f"sll{id}{i}{j}", (x + i * .15, FL, z + j * .14), (x + i * .125, FL + .43, z + j * .115), .015, "planks", n=5, bevel=0, tint=(.8, .66, .54)) for i in (-1, 1) for j in (-1, 1)]
OWN = "table" in sys.argv or True
for i, (x, z) in enumerate(TABLES):
    if OWN:
        bl.box(f"tb{i}", (.86, .028, .86), (x, TH - .018, z), "planks", .005, tint=(.95, .82, .68)); s_ = sign(f"text.cloth{i}", "cloth", (.90, .90), (x, TH - .002, z), (-90, 0, 0)); [plank(f"tbs{i}{a}", (.90, .07, .004) if a in (0, 1) else (.004, .07, .90), (x + (0, 0, .45, -.45)[a], TH - .038, z + (.45, -.45, 0, 0)[a]), "cloth", t=(.85, .30, .24), bevel=0) for a in range(4)]
        for a in (-1, 1):
            for b in (-1, 1): plank(f"tl{i}{a}{b}", (.052, TH - .03, .052), (x + a * .37, (TH + FL) / 2 - .02, z + b * .37), "planks", t=(.85, .70, .57), grain="y", bevel=.004)
        wall(x - .45, z - .45, x + .45, z + .45, FL, TH)
    TY = TH + .001
    for k, s in enumerate((-1, 1)):                                                    # две тарелки, ложка только у одной
        plate_(f"pl{i}{k}", (x + .02 * s, TY, z + s * .24)); bowl(f"bo{i}{k}", (x + .02 * s, TY + .010, z + s * .24)) if i != 1 else None; mug(f"mg{i}{k}", (x + s * .20, TY, z + s * .10 + .02), u(0, 6))
        if k == (0 if i != 1 else 1): spoon(f"sp{i}{k}", (x - s * .165, TY, z + s * .24), 0 if s < 0 else 180)
    bl.lathe(f"salt{i}", [(0, 0), (.022, 0), (.024, .03), (.017, .045), (.012, .055), (0, .058)], (x - .10 + .05 * i, TY, z + .02), "enamel", n=10); stool(f"{i}a", x + .02, z - .52, u(-8, 8)); stool(f"{i}b", x - .03, z + (.52 if i != 1 else .74), u(-8, 8) + (18 if i == 1 else 0))
bl.box("bread", (.15, .085, .095), (TABLES[1][0] + .26, TH + .044, TABLES[1][1] - .02), "bark", .03, (0, 20, 0), seg=2, tint=(.95, .70, .45)); bl.lathe("vase", [(0, 0), (.03, 0), (.036, .05), (.018, .10), (.022, .125), (.018, .125), (.0, .09)], (TABLES[2][0] + .02, TH, TABLES[2][1] - .02), "enamel", n=14, tint=(.55, .72, .85)); [bl.pipe(f"twig{i}", [(TABLES[2][0] + .02, TH + .09, TABLES[2][1] - .02), (TABLES[2][0] + .02 + .06 * math.sin(i * 2.1), TH + .26, TABLES[2][1] - .02 + .06 * math.cos(i * 2.1))], .0025, "bark", n=4) for i in range(3)]
# ---------- мойка: одна мокрая тарелка сушится ----------
sx, sz = -2.72, 6.55; bl.box("snk.c", (.66, .82, 1.15), (sx, FL + .41, sz), "paint", .008, tint=(.72, .84, .80)); bl.box("snk.t", (.72, .035, 1.24), (sx, FL + .84, sz), "steel", .006, tint=(.8, .82, .84))
for a, b, c, d in ((-.25, .25, -.42, -.40), (-.25, .25, .02, .04), (-.27, -.25, -.42, .04), (.25, .27, -.42, .04)): bl.box(f"snk{a}{c}", (b - a, .055, d - c), (sx + (a + b) / 2, FL + .872, sz + (c + d) / 2), "enamel", .006, tint=(.96, .98, 1))
bl.box("snk.b", (.50, .004, .44), (sx, FL + .860, sz - .19), "enamel", 0, tint=(.45, .52, .55)); bl.pipe("tap", [(-HX + .13, FL + 1.18, sz - .19), (sx - .18, FL + 1.18, sz - .19), (sx - .10, FL + 1.18, sz - .19), (sx - .10, FL + 1.08, sz - .19)], .012, "brass", bend=.03, n=7); bl.cyl("tap.k", (sx - .20, FL + 1.18, sz - .19), (sx - .20, FL + 1.235, sz - .19), .022, "brass", n=8)
for k in range(2): bl.pipe(f"rack{k}", [(sx + .22, FL + .875, sz + .16 + k * .30), (sx - .22, FL + .875, sz + .16 + k * .30), (sx - .22, FL + 1.02, sz + .16 + k * .30), (sx + .22, FL + 1.02, sz + .16 + k * .30)], .005, "steel", bend=.03, n=5)
for k in range(5): bl.pipe(f"rk{k}", [(sx - .16 + k * .08, FL + .875, sz + .16), (sx - .16 + k * .08, FL + .875, sz + .46)], .004, "steel", n=4)
bl.lathe("washed", [(0, .004), (.062, .004), (.075, .009), (.112, .020), (.115, .023), (.111, .024), (.073, .013), (.060, .008), (0, .008)], (sx + .035, FL + .995, sz + .31), "enamel", n=24, rot=(0, 0, 78), tint=(1, 1, 1))
for i, (x, z) in enumerate(TABLES): item(f"canteen_plate{i + 1}", (x, TH + .03, z))   # между двумя тарелками; третья — подпись «місце на двох»
bl.sheet("towel", lambda i, j: (-HX + .14 + .012 * math.sin(i * 11), FL + 1.52 - .42 * (1 - j), sz + .42 + (i - .5) * .30 + .01 * math.sin(j * 9)), 8, 4, "cloth", .005, tint=(1, .97, .9)); bl.cyl("hook", (-HX + .12, FL + 1.53, sz + .42), (-HX + .18, FL + 1.55, sz + .42), .006, "iron", n=5); wall(-HX, sz - .62, sx + .36, sz + .62, FL, FL + .86); item("canteen_sink", (sx, FL + .9, sz), -90)
# ---------- раздача с котлом, меню, часы ----------
cx, cz = 2.55, 6.3; bl.box("ct.b", (.62, .90, 2.6), (cx, FL + .45, cz), "paint", .008, tint=(.72, .84, .80)); plank("ct.t", (.76, .04, 2.74), (cx - .02, FL + .92, cz), "planks", t=(1, .86, .70), bevel=.008); wall(cx - .38, cz - 1.36, HX, cz + 1.36, FL, FL + .95)
for k in range(3): plank(f"ct.p{k}", (.016, .62, .70), (cx - .315, FL + .47, cz - .86 + k * .86), "siding", t=(.62, .75, .71), grain="y", bevel=.004)
bl.lathe("pot", [(0, 0), (.17, 0), (.18, .015), (.18, .24), (.19, .25), (.19, .262), (.175, .27), (.06, .30), (.02, .305), (.022, .325), (0, .33)], (cx + .05, FL + .94, cz + .55), "enamel", n=24, tint=(.55, .72, .62)); [bl.pipe(f"poth{s}", [(cx + .05, FL + 1.12, cz + .55 + s * .178), (cx + .05, FL + 1.14, cz + .55 + s * .225), (cx + .12, FL + 1.14, cz + .55 + s * .225), (cx + .12, FL + 1.12, cz + .55 + s * .165)], .008, "iron", n=5, bend=.015) for s in (-1, 1)]
for k in range(7): plate_(f"stk{k}", (cx - .02 + u(-.006, .006), FL + .94 + k * .0135, cz - .35 + u(-.006, .006)), n=16 if k == 6 else 11)
for k in range(5): mug(f"cm{k}", (cx + .14 - .10 * (k % 2), FL + .94, cz - .75 - .11 * (k // 2) - .02 * k), 1.2 * k, ((.62, .80, .86), (.95, .93, .85), (.80, .42, .34))[k % 3])
bl.lathe("smv", [(0, .06), (.08, .06), (.07, .10), (.085, .13), (.135, .20), (.14, .36), (.11, .44), (.05, .47), (.055, .50), (.05, .56), (0, .57)], (cx + .03, FL + .94, cz + 1.05), "brass", n=22, tint=(.95, .90, .80)); bl.lathe("smf", [(.085, 0), (.09, .012), (.06, .03), (.05, .07), (0, .07)], (cx + .03, FL + .94, cz + 1.05), "brass", n=16, tint=(.8, .75, .65)); bl.pipe("smt", [(cx - .10, FL + 1.12, cz + 1.05), (cx - .18, FL + 1.12, cz + 1.05), (cx - .185, FL + 1.09, cz + 1.05)], .011, "brass", n=6, bend=.02)
sign("text.menu", "menu", (.36, .52), (HX - .14, 1.86, 7.05), (0, -90, 1.0), .012, 3); bl.cyl("ck.b", (-1.45, 2.36, HZ - .13), (-1.45, 2.36, HZ - .18), .205, "paint", n=24, bevel=.008, tint=(.30, .38, .34)); sign("text.clock", "clock", (.36, .36), (-1.45, 2.36, HZ - .185), (0, 180, 0), disc=True); item("canteen_menu", (HX - .15, 1.86, 7.05), -90)
# вешалка у входа: крючки пусты, один шарф
plank("pg", (1.5, .09, .024), (2.3, 1.72, -HZ + .14), "planks", t=(.95, .8, .66)); [bl.pipe(f"pgk{i}", [(1.72 + i * .29, 1.73, -HZ + .15), (1.72 + i * .29, 1.72, -HZ + .22), (1.72 + i * .29, 1.77, -HZ + .23)], .006, "iron", n=5, bend=.01) for i in range(5)]; bl.sheet("scarf", lambda i, j: (1.99 + (i - .5) * .11 + .02 * math.sin(j * 5), 1.74 - .75 * (1 - j), -HZ + .20 + .025 * math.sin(i * 7)), 6, 8, "cloth", .012, tint=(.80, .28, .22))
rx = -HX + .22                                                                         # печка-буржуйка в глухом простенке у входа
bl.lathe("stv", [(0, .16), (.19, .16), (.21, .19), (.21, .78), (.22, .79), (.22, .82), (.08, .84), (.07, .86), (0, .86)], (2.85, FL, -4.3), "iron", n=22, tint=(.55, .53, .52)); [bl.cyl(f"stvl{i}", (2.85 + .14 * math.cos(i * 2.09), FL, -4.3 + .14 * math.sin(i * 2.09)), (2.85 + .14 * math.cos(i * 2.09), FL + .18, -4.3 + .14 * math.sin(i * 2.09)), .014, "iron", n=6) for i in range(3)]; bl.pipe("stvp", [(2.85, FL + .84, -4.3), (2.85, H - .01, -4.3)], .06, "iron", n=12, tint=(.6, .57, .55)); bl.box("stvd", (.02, .18, .20), (2.64, FL + .42, -4.3), "iron", .006, tint=(.45, .44, .43)); wall(2.6, -4.55, HX, -4.05, FL, FL + 1.2); bl.box("stvf", (.70, .004, .75), (2.85, FL + .003, -4.3), "rust", 0, tint=(.8, .75, .7))
# ---------- снаружи: вывеска, схема, фонари ----------
plank("sg.b", (2.62, .76, .03), (0, 2.66, -HZ - .145), "planks", t=G3(.5), bevel=.004, twist=0, wear=0); sign("text.sign", "canteen", (2.5, .679), (0, 2.66, -HZ - .165), (0, 180, 0), .006, 3)
sign("text.scheme", "scheme", (.42, .563), (-1.30, 1.52, HZ + .135), (0, 0, .8), .010, 4); q = bracket("lbs", (1.62, 2.62, -HZ - .12), (0, -1)); lamp("canteen_s", (q[0], q[1] - .03, q[2]), 80, 9.); q = bracket("lbn", (1.30, 2.62, HZ + .12), (0, 1)); lamp("canteen_n", (q[0], q[1] - .03, q[2]), 60, 9.)
for i, z in enumerate((-4.9, .0, 4.9)): lampshade((0, 2.34, z), .20, t=(.80, .84, .80)); bl.cyl(f"cord{i}", (0, 2.49, z), (0, H, z), .006, "bakelite", n=5); lamp(f"canteen{i + 1}", (0, 2.305, z), 330, 8.)
META["rooms"] = [dict(min=[-HX + .12, -.05, -HZ + .12], max=[HX - .12, H, HZ - .12], power=.4)]; META["wet"] = .06
DENS.update({"wo": .55, "wb": .5, "wi": .9, "wp": 1., "ln": .5, "sk": .5, "cs": .7, "ss": .7, "cu": .9, "cr": .3, "fl": 1.05, "ce": .55, "cb": .5, "sub": .05, "rf": .14, "moss": .15, "gab": .25, "gbt": .3, "fas": .2, "chim": .3, "text": 1.7, "tb": 1.3, "tl": .7, "sl": .8, "pl": 1.3, "bo": 1.2, "mg": 1., "sp": .8, "sll": .4, "dl": .7, "dp": .7, "st": .8, "rk": .3, "rack": .4, "twig": .2})
for o in list(bpy.data.objects):
    if o.name.startswith("fl"): hide(o, (0, -1, 0))
    elif o.name.startswith("ce"): hide(o, (0, 1, 0))
bl.box("tmp.ground", (60, .2, 60), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=-4.4, z0=-9.4, x1=4.4, z1=9.4, y=0, soft=2)]; META["clear"] = [dict(x=0, z=z, r=6.2) for z in (-7, -2.5, 2.5, 7)]; floor(-HX, -HZ, HX, HZ, FL)
stand(0, -10, 0, "queue"); stand(.2, 4.6, 180, "inside"); stand(5.2, 1, -90, "watch"); stand(-5.0, -2.6, 90, "watch")
finish("canteen", {"a": ((-7.5, 1.62, -13.5), (0, 1.7, -7)), "b": ((.2, 1.62, -7.6), (-.4, 1.1, 0)), "c": ((-.4, 1.62, 3.4), (-1.9, 1.0, 7.5)), "d": ((7.8, 1.62, 3.0), (2, 1.5, -2)), "e": ((.4, 1.62, 1.0), (1.7, .8, -1.7)), "f": ((-2.4, 1.62, 11.8), (-.8, 1.6, 8))}, 1024, 256, pads=(1,))
