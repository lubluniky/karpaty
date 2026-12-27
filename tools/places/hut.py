"""Хижина путевого обходчика: сруб 4,4×3,6, печь тёплая, постель откинута с одной стороны, лампа горит, никого. Рядом дровник, колодец и забор.
Ноль — середина сруба, y=0 — земля у порога, дверь на +Z. python tools/places/hut.py [day] [night] [draft] [bake]"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
start("hut", "ground"); FL = .32; HX, HZ = 2.2, 1.8; H = 2.35; TOP = FL + H; ri = .105; out = grime(0, .9, .5, .6); ins = grime(FL, .5, .35, 0); GREY = (.72, .69, .66); mossy0 = grime(-.1, .5, .5, .7)
# ---------- сруб ----------
n = 12; P = H / n; DX0, DX1 = -1.55, -.70; WY0, WY1 = FL + .85, FL + 1.62                      # дверь в +Z слева; окна: +Z справа и −X
def run(name, a, b, y, cuts, axis):
    """Венец от a до b с вырезами под дверь и окна."""
    seg = [(a, b)]
    for c0, c1, y0, y1 in cuts:
        if y0 < y < y1: seg = [q for s0, s1 in seg for q in ((s0, min(s1, c0)), (max(s0, c1), s1)) if q[1] - q[0] > .06]
    return seg
CUT = {("z", 1): [(DX0, DX1, FL - .1, FL + 1.93), (.45, 1.35, WY0, WY1)], ("z", -1): [], ("x", -1): [(-.45, .40, WY0, WY1)], ("x", 1): []}
for i in range(n):
    y = FL + P * (i + .5) - .02
    for (ax, s), cuts in CUT.items():
        L = (HX if ax == "z" else HZ) + .24; yy = y + (P / 2 if ax == "x" else 0)
        for k, (a, b) in enumerate(run("", -L, L, yy, cuts, ax)):
            r = ri * u(.96, 1.05); A, B = ((a, yy, s * HZ), (b, yy, s * HZ)) if ax == "z" else ((s * HX, yy, a), (s * HX, yy, b)); log(f"log{ax}{s}{i}{k}", A, B, r, "log", r * u(.94, 1.03), n=9, seg=3, t=tuple(np.array(GREY) * u(.8, 1.12)), f=lambda p, q: grime(0, .9, .5, .5)(p, q), rough=.035)
# мох в пазах: тонкие валики между венцами
for i in range(0, n, 1):
    y = FL + P * i - .015
    for s in (1, -1): 
        for a, b in run("", -HX, HX, y + .03, CUT[("z", s)], "z"): log(f"caulk{i}{s}{a:.1f}", (a, y + .02, s * (HZ + .055)), (b, y + .02, s * (HZ + .055)), .02, "moss", n=5, seg=5, t=(.7, .7, .5), rough=.35)
for x in (-1.9, 0, 1.9):
    for z in (-1.6, 1.6): bl.box(f"stone{x}{z}", (.5, .42, .5), (x, .08, z), "concrete", .06, (u(-5, 5), u(0, 40), 0), seg=2, tint=(.6, .62, .58))
for x in (1, -1): log(f"sill{x}", (x * HX, FL - .045, -HZ - .2), (x * HX, FL - .045, HZ + .2), .115, "log", n=9, seg=2, t=GREY, f=out)
# пол и потолок
for i in range(17): plank(f"fl{i}", (.235, .04, 3.6), (-2.0 + i * .25, FL - .02 + u(-.003, .003), 0), "floor", t=tuple(np.array((1, .95, .9)) * u(.85, 1.1)), f=None, bevel=.004)
for z in (-1.1, 0, 1.1): plank(f"beam{z}", (4.5, .16, .14), (0, TOP - .10, z), "planks", t=(.55, .47, .40), bevel=.012)
for i in range(16): plank(f"ce{i}", (.27, .025, 3.7), (-2.05 + i * .273, TOP - .005, 0), "planks", t=tuple(np.array((.62, .54, .46)) * u(.8, 1.15)))
bl.box("sub", (2 * HX, .02, 2 * HZ), (0, FL - .06, 0), "planks", 0, tint=(.25, .22, .2))
for s_ in (1, -1):
    for y in (.02, .15): plank(f"skz{s_}{y}", (2 * HX + .1, .15, .03), (0, y, s_ * (HZ + .02)), "planks", t=tuple(np.array(GREY) * u(.6, .85)), f=mossy0); plank(f"skx{s_}{y}", (.03, .15, 2 * HZ + .1), (s_ * (HX + .02), y, 0), "planks", t=tuple(np.array(GREY) * u(.6, .85)), f=mossy0)
# ---------- крыша: два ската, дранка заменена шифером и ржавой жестью ----------
RH, EV, SLP = TOP + 1.45, 2.45, 34.; tn = math.tan(math.radians(SLP)); mossy = grime(-9, 1, 0, .8)
for s in (1, -1):
    for i in range(5):
        x = -2.25 + i * 1.10
        for j in range(2):
            z0 = .03 + j * 1.30; yy = RH - z0 * tn + .03 + (.022 if j == 0 else 0) + (i % 2) * .008
            if s == 1 and i == 3 and j == 1:
                bl.sheet("tin", lambda a, b: ((b - .5) * 1.3 + x, .02 * math.sin(b * 40) * 0 + .006 * math.sin(a * 9 + b * 5), 0), 2, 2, "rust") if False else None
                o = plank("tin", (1.24, .006, 1.6), (x, RH - 2.05 * tn + .075, s * 2.05), "rust", rot=(s * SLP, 2.5, 0), t=(.9, .8, .75), f=mossy, bevel=0); continue
            slate(f"r{s}{i}{j}", (x, yy, s * z0), 1.17, 1.62, SLP + u(-.4, .4), -90 * s + u(-.6, .6), waves=8, broke=((1, 1), .4) if (s, i, j) in ((1, 0, 1), (-1, 4, 1)) else None, t=tuple(np.array((.74, .76, .74)) * u(.88, 1.1)), f=mossy)
for x in (-2.55, -1.3, 0, 1.3, 2.55):
    for s in (1, -1): plank(f"raf{x}{s}", (.07, .12, 3.0), (x, RH - 1.22 * tn - .09, s * 1.22), "planks", rot=(s * SLP, 0, 0), t=(.6, .56, .52))
for i in range(26): s = R.choice((1, -1)); z = u(.2, 2.55); moss(f"moss.r{i}", (u(-2.7, 2.7), RH - z * tn + .06, s * z), u(.05, .17), .3, t=(.75, .8, .55))
o = bl.pipe("ridge", [(-2.85, RH + .055, 0), (2.85, RH + .045, 0)], .085, "rust", n=8, tint=(.7, .65, .6))
for s in (1, -1):                                                                  # фронтоны
    i = 0; y = TOP + .06
    while y < RH - .12: w = (RH - y - .06) / tn; plank(f"gab{s}{i}", (.025, .165, 2 * w), (s * (HX + .02), y + .08, 0), "planks", t=tuple(np.array(GREY) * u(.75, 1.1)), f=mossy, bevel=.003); y += .168; i += 1
# ---------- дверь приоткрыта, окна ----------
def frame(x0, x1, y0, y1, at, ax, t=(.62, .56, .50), sill=True):
    d = .24; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    for nm, w, h, a, b in (("t", x1 - x0 + .16, .07, cx, y1 + .02), ("l", .07, y1 - y0, x0 - .02, cy), ("r", .07, y1 - y0, x1 + .02, cy)) + ((("b", x1 - x0 + .16, .05, cx, y0 - .015),) if sill else ()):
        sz, p = ((w, h, d), (a, b, at)) if ax == "z" else ((d, h, w), (at, b, a)); plank(f"fr{ax}{at}{nm}", sz, p, "siding", t=(.78, .86, .92), f=out, bevel=.006, grain="y" if nm in "lr" else ax.replace("z", "x") if ax == "z" else "z")
frame(DX0 + .04, DX1 - .04, FL, FL + 1.90, HZ, "z", sill=False); plank("thresh", (.85, .06, .30), ((DX0 + DX1) / 2, FL + .0, HZ), "planks", t=(.8, .72, .62), bevel=.012)
A = 32.; hx, hz = DX0 + .07, HZ + .06; ca, sa = math.cos(math.radians(A)), math.sin(math.radians(A))
def dr(l, z=0.): return (hx + l * ca - z * sa * -1, 0, hz + l * sa + z * ca * -1 * -1)
for i in range(5): l = .07 + i * .142; p = dr(l); plank(f"door{i}", (.138, 1.84, .034), (p[0], FL + .95, p[2]), "siding", rot=(0, -A, 0), t=tuple(np.array((.62, .80, .74)) * u(.85, 1.1)), f=out, grain="y")
for y in (FL + .35, FL + 1.55): p = dr(.355, -.03); plank(f"doorb{y}", (.68, .10, .03), (p[0] + sa * .03, y, p[2] - ca * .03), "planks", rot=(0, -A, 0), t=(.7, .64, .58)); p = dr(.2, 0); bl.box(f"hinge{y}", (.36, .035, .006), (p[0] - sa * .021, y, p[2] + ca * .021), "rust", .002, (0, -A, 0))
p = dr(.62); bl.pipe("handle", [(p[0] - sa * .02, FL + .88, p[2] + ca * .02), (p[0] - sa * .07, FL + .90, p[2] + ca * .07), (p[0] - sa * .07, FL + 1.04, p[2] + ca * .07), (p[0] - sa * .02, FL + 1.06, p[2] + ca * .02)], .008, "iron", bend=.02, n=6); p = dr(.355); sign("text.door", "door", (.40, .162), (p[0] - sa * .026, FL + 1.36, p[2] + ca * .026), (0, -A, -3), .006, 3)
WIN = []
def window(x0, x1, at, ax, side):
    frame(x0, x1, WY0, WY1, at, ax); cx, cy = (x0 + x1) / 2, (WY0 + WY1) / 2
    for a in (0, 1): sz = (.035, WY1 - WY0, .04) if a else (x1 - x0, .035, .04); sz = sz if ax == "z" else (sz[2], sz[1], sz[0]); bl.box(f"mul{ax}{a}", sz, (cx, cy, at) if ax == "z" else (at, cy, cx), "siding", .004, tint=(.8, .88, .92))
    v = [(x0, WY0, at), (x1, WY0, at), (x1, WY1, at), (x0, WY1, at)] if ax == "z" else [(at, WY0, x0), (at, WY0, x1), (at, WY1, x1), (at, WY1, x0)]; bm = bmesh.new(); bm.faces.new([bm.verts.new(q) for q in v]); bl.obj(f"glass.{ax}", bm, bl.glass(), smooth=0)
window(.45, 1.35, HZ, "z", 1); window(-.45, .40, -HX, "x", -1)
def curtain(name, x0, x1, at, ax, gap):
    """Занавеска: две половины, между ними щель света."""
    m = (x0 + x1) / 2
    for a, b, g in ((x0 - .10, m - gap / 2, 0), (m + gap / 2, x1 + .10, 1)):
        ph = u(0, 6); f = lambda i, j, a=a, b=b, ph=ph: ((a + (b - a) * i) + .02 * math.sin(i * 9 + ph) * (1 - j), WY1 + .10 - (WY1 - WY0 + .20) * (1 - j), at + (.028 * math.sin(i * 26 + ph) + .01 * math.sin(i * 61)) * (1.25 - .7 * j)); fn = f if ax == "z" else (lambda i, j, f=f: (f(i, j)[2], f(i, j)[1], f(i, j)[0]))
        o = bl.sheet(f"{name}{g}", fn, 26, 5, "cloth", .004, tint=(.92, .78, .58)); bl.paint(o, var=.05, seed=1)
    p = [(x0 - .16, WY1 + .12, at), (x1 + .16, WY1 + .115, at)]; bl.pipe(name + "rod", p if ax == "z" else [(q[2], q[1], q[0]) for q in p], .008, "brass", n=6)
curtain("cur", .45, 1.35, HZ - .17, "z", .07); curtain("cux", -.45, .40, -HX + .17, "x", .02)
# ---------- печь: кирпичная, побеленная, с плитой ----------
sx, sz = 1.52, -1.10; bl.box("st.body", (1.10, .86, 1.10), (sx, FL + .43, sz), "peeled", .025, seg=2, tint=(.92, 1.10, 1.10)); bl.box("st.base", (1.18, .12, 1.18), (sx, FL + .06, sz), "brick", .015, tint=(.85, .8, .8)); bl.box("st.col", (.56, H - .86, .60), (sx + .25, FL + .86 + (H - .86) / 2, sz - .24), "peeled", .02, seg=2, tint=(.88, 1.05, 1.05)); bl.box("st.top", (.62, .02, .92), (sx - .24, FL + .87, sz), "iron", .005, tint=(.5, .5, .5))
for z in (-.2, .2): bl.lathe(f"st.ring{z}", [(0, .014), (.05, .014), (.052, .008), (.095, .008), (.097, .014), (.13, .014), (.135, 0)], (sx - .24, FL + .88, sz + z), "iron", n=20, tint=(.45, .45, .45))
fx = sx - .555; bl.box("st.fr", (.02, .30, .34), (fx, FL + .52, sz + .12), "iron", .004, tint=(.55, .5, .48)); bl.box("st.door", (.018, .22, .25), (fx - .055, FL + .52, sz - .02), "iron", .006, (0, 38, 0), tint=(.5, .47, .45)); bl.box("st.hole", (.005, .20, .23), (fx - .012, FL + .52, sz + .12), "coal", 0, tint=(.3, .3, .3)); bl.box("st.ash", (.02, .12, .24), (fx, FL + .24, sz + .12), "iron", .004, tint=(.5, .48, .45))
for i in range(26):
    q = R.random(); b_ = bmesh.new(); bmesh.ops.create_icosphere(b_, subdivisions=1, radius=u(.007, .017))
    for v in b_.verts: v.co *= u(.7, 1.25)
    o = bl.obj(f"glow.ember{i}", b_, bl.emissive("glow"), (fx - .012 - u(0, .02), FL + .428 + u(0, .035) * (1 - q * .5), sz + .12 + u(-.10, .10))); bl.paint(o, var=0, fn=lambda p, n, q=q: np.tile(np.array((.12 + .30 * q, .008 + .05 * q * q, .002)), (len(p), 1)))
bl.lathe("kettle", [(0, 0), (.10, 0), (.118, .02), (.125, .07), (.105, .13), (.06, .16), (.055, .17), (.02, .18), (.018, .195), (.026, .21), (0, .222)], (sx - .26, FL + .89, sz - .2), "iron", n=22, tint=(.7, .72, .75)); bl.pipe("kettle.s", [(sx - .37, FL + .94, sz - .17), (sx - .44, FL + 1.0, sz - .15), (sx - .47, FL + 1.06, sz - .14)], .014, "iron", taper=.6, n=7); bl.pipe("kettle.h", [(sx - .26 + .11 * math.cos(a), FL + 1.02 + .13 * math.sin(a), sz - .2) for a in np.linspace(.1, 3.04, 9)], .006, "iron", raw=True, n=5)
bl.box("tinfl", (.62, .004, .55), (fx - .36, FL + .003, sz + .10), "rust", 0, tint=(.8, .75, .7))
for i in range(7): a = (fx - .30 + u(-.03, .03), FL + .05 + (i // 4) * .085, sz + .62 + (i % 4) * .095 + (i // 4) * .045); log(f"split{i}", a, (a[0] + .36, a[1] + u(-.01, .01), a[2] + u(-.02, .02)), .044, "bark" if i % 3 else "log", n=6, seg=1, rough=.12, t=(.95, .9, .85))
bl.pipe("poker", [(fx - .05, FL + .01, sz + .52), (fx - .03, FL + .72, sz + .56)], .006, "iron", n=5)
# труба на крыше
bl.box("chim", (.52, 1.9, .52), (sx + .25, TOP + .95, sz - .24), "brick", .012, tint=(.8, .75, .75)); bl.box("chim.t", (.64, .10, .64), (sx + .25, TOP + 1.92, sz - .24), "brick", .015, tint=(.7, .66, .66)); bl.pipe("chim.p", [(sx + .25, TOP + 1.95, sz - .24), (sx + .25, TOP + 2.35, sz - .24)], .10, "rust", n=12)
# ---------- койка: одеяло откинуто с одной стороны ----------
bx, bz = -1.62, -1.02; BY = FL + .46
for x in (-2.02, -1.18): plank(f"bd.s{x}", (.03, .16, 1.42 + .0), (x, BY - .10, -.98), "planks", t=(.75, .62, .50), bevel=.006)
for z in (-1.68, -.27):
    plank(f"bd.e{z}", (.88, .30 if z > -1 else .52, .035), (-1.60, BY + (.0 if z > -1 else .10), z), "planks", t=(.75, .62, .50), bevel=.008)
    for x in (-2.02, -1.18): plank(f"bd.l{x}{z}", (.06, BY - FL + (.18 if z > -1 else .38), .06), (x, FL + (BY - FL + (.18 if z > -1 else .38)) / 2, z), "planks", t=(.7, .58, .47), grain="y", bevel=.008)
def up(o):
    """Мягкий лист лежит лицом вверх, как бы его ни построили."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    if sum(f.normal.z * f.calc_area() for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); return o
def soft(name, x0, x1, z0, z1, y, h, layer, t, bump=.02, nx=16, nz=22, over=0.):
    s = R.random() * 50
    def f(a, b):
        x, z = x0 + (x1 - x0) * a, z0 + (z1 - z0) * b; e = min(1, min(a, 1 - a) * 7) ** .5 * min(1, min(b, 1 - b) * 9) ** .5; fall = over * max(0, (a - .82) / .18) ** 1.3; return (x - fall * .25 * (x1 - x0) * .4, y + h * e + bump * noise.noise(Vector((x * 7, z * 7, s))) + bump * .5 * noise.noise(Vector((x * 19, z * 15, s))) - fall, z)
    return up(bl.sheet(name, f, nx, nz, layer, tint=t))
soft("mattr", -2.0, -1.2, -1.65, -.30, BY - .02, .12, "cloth", (1.35, 1.3, 1.15)); soft("pillow", -1.95, -1.28, -1.64, -1.30, BY + .08, .11, "cloth", (1.6, 1.55, 1.42), .012, 12, 9)
soft("blank", -2.02, -1.60, -1.22, -.28, BY + .10, .035, "leather" if False else "cloth", (.36, .24, .19), .022, 14, 24)     # лежит у стены
def flap(a, b):                                                                    # откинутый край, валиком через середину койки
    z = -1.24 + .96 * b; t = a * math.pi * 1.25; r = .075 + .015 * math.sin(b * 7); return (-1.62 - r * math.cos(t) * 1.7 + .03 * math.sin(b * 5), BY + .165 + r * math.sin(t) * .9 + .008 * noise.noise(Vector((a * 9, b * 14, 3))), z + .015 * math.sin(a * 6))
bl.sheet("blank2", flap, 14, 22, "cloth", .012, tint=(.42, .28, .22))
# ---------- стол у окна: тетрадь, лампа, очки, кружка ----------
tx, tz = .86, 1.10; TY = FL + .76
for i in range(5): plank(f"tb{i}", (1.05, .032, .125), (tx, TY - .016, tz - .26 + i * .128), "floor", t=(.95, .82, .68), bevel=.006, wear=.002)
for x in (-.46, .46):
    for z in (-.25, .25): plank(f"tl{x}{z}", (.055, .73, .055), (tx + x, FL + .365, tz + z), "planks", t=(.7, .58, .47), grain="y", bevel=.006)
plank("tb.r", (.95, .09, .025), (tx, TY - .08, tz - .27), "planks", t=(.7, .58, .47))
bl.box("bk.c", (.35, .010, .245), (tx - .02, TY + .006, tz - .05), "leather", .003, (0, 8, 0), tint=(.6, .5, .45)); bl.box("bk.p", (.33, .012, .228), (tx - .02, TY + .015, tz - .05), "enamel", .003, (0, 8, 0), tint=(.9, .85, .75)); sign("text.book", "book", (.325, .224), (tx - .02, TY + .0225, tz - .05), (-90, 0, 172 + 180 + 0), .0, 1)
bl.cyl("pencil", (tx + .10, TY + .028, tz + .02), (tx + .22, TY + .006, tz - .06), .0038, "siding", n=6, bevel=0)
L_ = (tx + .36, TY, tz + .06); bl.lathe("lp.b", [(0, 0), (.062, 0), (.066, .012), (.058, .03), (.066, .055), (.062, .085), (.03, .102), (.026, .118), (.034, .122), (.034, .136), (.02, .14)], L_, "brass", n=24, tint=(.75, .7, .6)); bl.lathe("glass.lp", [(.026, .138), (.043, .175), (.045, .20), (.027, .25), (.022, .31)], L_, bl.glass(), n=20); g = bl.lathe("glow.flame", [(0, .142), (.009, .155), (.0105, .168), (.006, .186), (0, .204)], L_, bl.emissive("glow"), n=8); g.visible_shadow = False
bl.lathe("cup", [(0, .004), (.034, .004), (.036, 0), (.041, .004), (.044, .08), (.045, .083), (.041, .08), (.037, .01), (0, .01)], (tx - .33, TY, tz + .14), "enamel", n=20, tint=(1.1, 1.15, 1.2)); bl.pipe("cup.h", [(tx - .33 - .042, TY + .065, tz + .14), (tx - .33 - .07, TY + .055, tz + .14), (tx - .33 - .068, TY + .03, tz + .14), (tx - .33 - .04, TY + .02, tz + .14)], .0045, "enamel", bend=.015, n=5, tint=(1.1, 1.15, 1.2))
cx, cz = tx - .10, tz - .58                                                          # табурет один, отодвинут
bl.box("stool", (.34, .035, .30), (cx, FL + .45, cz), "planks", .008, (0, 14, 0), tint=(.85, .72, .58))
for a in (-.12, .12):
    for b in (-.10, .10): bl.cyl(f"stl{a}{b}", (cx + a * 1.25, FL, cz + b * 1.25), (cx + a, FL + .44, cz + b), .017, "planks", n=7, tint=(.7, .58, .47))
# ---------- стены: полка, пальто нет — пустой крючок, календарь, фото, инструмент ----------
plank("shelf", (1.3, .028, .20), (.05, FL + 1.62, -HZ + .21), "planks", t=(.8, .68, .55)); [bl.box(f"brk{x}", (.03, .16, .16), (.05 + x, FL + 1.53, -HZ + .18), "planks", .004, tint=(.7, .58, .47)) for x in (-.5, .5)]
for i, (x, r, h, l, t) in enumerate(((-.42, .055, .13, "enamel", (.9, .95, 1)), (-.27, .045, .16, "rust", (1.1, 1, .9)), (-.10, .05, .10, "iron", (.9, .9, .9)), (.18, .06, .19, "bakelite", (1.6, 1.5, 1.4)), (.36, .04, .22, "bakelite", (1, 1.6, 1.2)))): bl.lathe(f"jar{i}", [(0, 0), (r * .95, 0), (r, .008), (r, h * .78), (r * .7, h * .9), (r * .7, h), (0, h)], (.05 + x, FL + 1.635, -HZ + .20), l, n=16, tint=t)
for i in range(6): bl.box(f"bks{i}", (.028 + (i % 3) * .008, .17 + (i % 2) * .02, .12), (.05 + .50 + i * .034, FL + 1.725, -HZ + .20), "cloth", .002, (0, 0, 9 if i == 5 else 0), tint=((.9, .4, .3), (.4, .5, .6), (.6, .55, .4))[i % 3])
wz = -HZ + ri + .012; sign("text.cal", "calendar", (.17, .23), (-.62, FL + 1.50, wz), (0, 0, 1.5), .012, 4); sign("text.photo", "photo", (.105, .133), (-1.62, FL + 1.42, wz + .004), (0, 0, -2), .004, 2)
plank("pegs", (.70, .07, .022), (-1.9 + .06, FL + 1.62, 1.0), "planks", rot=(0, 90, 0), t=(.8, .68, .55))
for i in range(4): bl.pipe(f"peg{i}", [(-2.06 + .22 + .0, FL + 1.63, .76 + i * .16), (-1.78, FL + 1.62, .76 + i * .16), (-1.76, FL + 1.66, .76 + i * .16)], .006, "iron", n=5, bend=.01)
bl.pipe("rope", [(-1.79 + .03 * math.cos(a * 3), FL + 1.40 + .17 * math.sin(a), .92 + .09 * math.cos(a)) for a in np.linspace(0, math.tau * 2.7, 44)], .008, "cloth", raw=True, n=5, tint=(1.3, 1.1, .8))
bk = (-.42, FL, 1.35); bl.lathe("bucket", [(0, .012), (.105, .012), (.108, 0), (.114, 0), (.148, .27), (.154, .275), (.154, .285), (.143, .28), (.108, .02), (0, .02)], bk, "iron", n=22, tint=(.85, .88, .92)); bl.pipe("bucket.h", [(bk[0] + .15 * math.cos(a), FL + .28 - .035 * math.sin(a), bk[2] + .15 * math.sin(a)) for a in np.linspace(0, math.pi, 9)], .004, "iron", raw=True, n=5)
for i, (x, z) in enumerate(((-1.85, .62), (-1.78, .80))): bl.lathe(f"boot{i}", [(0, 0), (.05, 0), (.052, .25), (.058, .30), (.054, .305), (.045, .05)], (x, FL, z), "leather", n=14, tint=(.4, .38, .36)); bl.box(f"boott{i}", (.19, .075, .092), (x + .07, FL + .04, z), "leather", .03, seg=2, tint=(.4, .38, .36))
soft("rug", -.75, .35, -.75, .55, FL + .002, .010, "cloth", (.42, .20, .16), .004, 6, 8)
# ---------- снаружи: крыльцо, дровник, колодец, забор ----------
pz = HZ + .52
for i in range(4): plank(f"por{i}", (1.5, .04, .17), (-1.1, FL - .13, HZ + .28 + i * .18), "planks", t=(.7, .67, .63), f=out)
for x in (-1.75, -.45): log(f"porl{x}", (x, .05, HZ + .15), (x, .05, HZ + .95), .09, "log", n=8, seg=1, t=(.6, .57, .54))
WX0, WX1, WZ = 2.75, 4.55, -.2                                                     # дровник у стены +X
for x in (WX0 + .05, WX1):
    for z in (-1.35, .95): h = 2.0 if x < 3.5 else 1.55; log(f"wsp{x}{z}", (x, -.4, z), (x, h, z), .06, "log", n=8, seg=2, t=GREY, f=out)
for z in (-1.35, .95): plank(f"wsb{z}", (2.15, .10, .07), ((WX0 + WX1) / 2, 1.80, z), "planks", rot=(0, 0, -14), t=GREY)
for i in range(3): slate(f"wsr{i}", (WX0 - .22, 2.12, -1.15 + i * 1.0), 1.12, 2.35, 14.2, u(-.8, .8), broke=((1, 1), .45) if i == 2 else None, t=(.72, .76, .72), f=mossy)
for r_ in range(8):
    for c in range(13):
        z = -1.22 + c * .165 + (r_ % 2) * .08; y = .10 + r_ * .142
        if r_ > 5 and c > 6 or r_ > 3 and c > 10: continue
        a = u(.052, .075); xx = 3.55 + u(-.05, .05); log(f"wd{r_}_{c}", (xx - .24, y, z), (xx + .24, y + u(-.01, .01), z + u(-.02, .02)), a, "bark" if R.random() < .6 else "log", n=6, seg=1, rough=.12, t=tuple(np.array((.9, .84, .78)) * u(.7, 1.1)))
bx_, bz_ = 4.9, 1.75; log("block", (bx_, -.1, bz_), (bx_ + .02, .42, bz_), .23, "bark", n=14, seg=2, t=(.8, .75, .7), rough=.04); META.setdefault("x", None)
wx, wz_ = -4.6, 1.3                                                                 # колодец: сруб, ворот, крышка сдвинута
for i in range(6):
    for s in (1, -1): log(f"wlx{i}{s}", (wx - .62, .06 + i * .14, wz_ + s * .48), (wx + .62, .06 + i * .14, wz_ + s * .48), .072, "log", n=7, seg=1, t=GREY, f=out); log(f"wlz{i}{s}", (wx + s * .48, .13 + i * .14, wz_ - .62), (wx + s * .48, .13 + i * .14, wz_ + .62), .072, "log", n=7, seg=1, t=GREY, f=out)
for s in (1, -1): plank(f"wlp{s}", (.10, 1.95, .12), (wx + s * .66, .95, wz_), "planks", t=GREY, f=out, grain="y", bevel=.008)
log("wlr", (wx - .74, 1.42, wz_), (wx + .74, 1.42, wz_), .085, "log", n=10, seg=2, t=(.8, .74, .68)); bl.pipe("wlc", [(wx + .74, 1.42, wz_), (wx + .90, 1.42, wz_), (wx + .90, 1.12, wz_ + .06), (wx + 1.08, 1.12, wz_ + .06)], .013, "iron", bend=.03, n=6)
bl.pipe("wlch", [(wx + .08, 1.34, wz_ + .06), (wx + .09, .95, wz_ + .07), (wx + .06, .2, wz_ + .05)], .007, "rust", n=5)
for s in (1, -1): plank(f"wlrf{s}", (1.75, .025, .75), (wx, 2.02, wz_ + s * .31), "planks", rot=(s * 33, 0, 0), t=GREY, f=mossy)
for i in range(5): plank(f"wlid{i}", (1.05, .03, .155), (wx + .18, .92 + .012 * i, wz_ - .42 + i * .16), "planks", rot=(1, 14, 2), t=(.75, .7, .65), f=mossy)
def fence(x0, z0, x1, z1, gone=()):
    L = math.hypot(x1 - x0, z1 - z0); a = -math.degrees(math.atan2(z1 - z0, x1 - x0)); m = int(L / .165)
    for k in range(int(L / 1.9) + 1): t = k * 1.9 / L; log(f"fp{x0}{k}{z0}", (x0 + (x1 - x0) * t, -.4, z0 + (z1 - z0) * t), (x0 + (x1 - x0) * t + u(-.05, .05), 1.22, z0 + (z1 - z0) * t + u(-.05, .05)), .055, "log", n=7, seg=1, t=GREY, f=out)
    for y in (.35, .92): plank(f"fr{x0}{y}{z0}", (L, .07, .035), ((x0 + x1) / 2, y, (z0 + z1) / 2), "planks", rot=(0, a, u(-.5, .5)), t=GREY, f=out)
    for k in range(m):
        if k in gone or R.random() < .07: continue
        t = (k + .5) / m; h = 1.12 + u(-.06, .05); plank(f"pk{x0}{k}{z0}", (.085, h, .018), (x0 + (x1 - x0) * t, h / 2 + .04, z0 + (z1 - z0) * t + .03), "planks", rot=(u(-2, 2), a, u(-2.5, 2.5) + (18 if k == 9 else 0)), t=tuple(np.array(GREY) * u(.7, 1.15)), f=out, grain="y", bevel=0)
fence(-6.2, 4.4, -2.3, 4.6, (14, 15)); fence(-.7, 4.6, 5.6, 4.3, (22,)); fence(-6.2, -1.6, -6.2, 4.3)
for i in range(18): moss(f"moss.g{i}", R.choice(((u(-2.4, 2.4), u(.0, .06), -HZ - .14), (-HX - .15, u(0, .06), u(-1.8, 1.8)), (u(1.4, 5), .0, u(1.9, 2.4)))), u(.05, .13), .45, t=(.7, .78, .5))
# ---------- свет ----------
lamp("oil", (L_[0], L_[1] + .175, L_[2]), 44, 5.5, r=.02); META["lamps"][-1]["kind"] = "oil"; lamp("beckon", (.9, 1.362, 2.8), 9, 9., r=.12); META["lamps"][-1].update(kind="oil", power=12); bl.lamp("fire.stove", (fx - .12, FL + .50, sz + .12), 22, .05); bl.lamp("fire.top", (sx - .24, FL + .97, sz + .2), 3, .03)
for nm, at, lk, w in (("z", (.9, (WY0 + WY1) / 2, HZ - .03), (.9, (WY0 + WY1) / 2, 0), 5), ("x", (-HX + .03, (WY0 + WY1) / 2, 0), (0, (WY0 + WY1) / 2, 0), 1.5)): bl.area(f"lamp.cur{nm}", at, lk, (.85, .75), w, (1, .58, .27)); META["rooms"] = [dict(min=[-HX + .1, FL - .05, -HZ + .1], max=[HX - .1, TOP, HZ - .1], power=.35)]; META["wet"] = .25
DENS.update({"log": .75, "caulk": .15, "stone": .25, "r1": .3, "r-1": .3, "raf": .25, "moss": .2, "ridge": .2, "gab": .3, "chim": .3, "tin": .5, "por": .4, "wd": .3, "ws": .3, "wl": .35, "fp": .15, "fr": .6, "pk": .2, "block": .4, "text": 2.2, "fl": 1.2, "ce": .8, "tb": 1.6, "st.": 1.2, "bk": 1.5, "mattr": 1.1, "pillow": 1.4, "blank": 1.4, "cur": 1.4, "cux": 1.2, "sk": .3, "sub": .1, "peg": .4, "jar": .8, "kettle": .8, "lp": .9})
for o in list(bpy.data.objects):
    if o.name.startswith("fl"): hide(o, (0, -1, 0))
    elif o.name.startswith("ce"): hide(o, (0, 1, 0))
    elif o.name.startswith(("fp", "wsp", "block")): hide(o, below=-.05)
bl.box("tmp.ground", (40, .2, 40), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45))
# ---------- для мира ----------
W2 = ri + .02; META["flat"] = [dict(x0=-3, z0=-2.6, x1=4.9, z1=4.2, y=0, soft=3.5)]; META["clear"] = [dict(x=0, z=0, r=5.5), dict(x=-4.6, z=1.3, r=2.2), dict(x=0, z=3.5, r=4)]
floor(-HX, -HZ, HX, HZ, FL); floor(-1.85, HZ, -.35, HZ + .95, FL - .11)
wall(-HX - W2, -HZ - W2, HX + W2, -HZ + W2, 0, TOP); wall(HX - W2, -HZ, HX + W2, HZ, 0, TOP); wall(-HX - W2, -HZ, -HX + W2, HZ, 0, TOP); wall(-HX, HZ - W2, DX0 + .02, HZ + W2, 0, TOP); wall(DX1 - .02, HZ - W2, HX, HZ + W2, 0, TOP)
wall(sx - .58, sz - .58, HX, sz + .58, FL, FL + 2); wall(-HX, -1.7, -1.14, -.22, FL, BY + .15); wall(tx - .54, tz - .33, tx + .54, HZ, FL, TY); wall(cx - .16, cz - .15, cx + .16, cz + .15, FL, FL + .45)
wall(WX0, -1.4, WX1 + .05, 1.0, 0, 1.9); wall(wx - .6, wz_ - .6, wx + .6, wz_ + .6, 0, .95); wall(-6.25, 4.35, -2.3, 4.65, 0, 1.15); wall(-.7, 4.25, 5.6, 4.65, 0, 1.15); wall(-6.28, -1.6, -6.12, 4.4, 0, 1.15); wall(bx_ - .22, bz_ - .22, bx_ + .22, bz_ + .22, 0, .42)
META["doors"].append(dict(id="hut_door", x=round((DX0 + DX1) / 2, 3), y=FL, z=HZ, yaw=0, w=.85, h=1.9, hinge="left", open=A))
item("guard_book", (tx - .02, TY + .02, tz - .05), 180); item("hut_stove", (fx, FL + .52, sz + .12), -90); item("hut_bed", (-1.6, BY + .1, -.9), 90); item("hut_bucket", (bk[0], FL + .15, bk[2])); item("lantern", (tx + .36, TY, tz + .06)); item("crate1", (-1.0, FL, -1.35), 6); item("well", (wx, .9, wz_)); item("logpile1", (3.2, 0, 2.6), 90); item("hut_window", (.9, FL + 1.2, HZ + .3))
stand(.9, HZ + .9, 180, "watch"); stand(-4.4, 3.2, 120, "watch"); stand(-.2, -.2, 0, "inside"); stand(-1.1, 5.6, 180, "queue")
G_ = FL + 1.62
finish("hut", {"a": ((-2.2, 1.62, 7.2), (.4, 1.4, 0)), "b": ((-1.1, G_, 1.35), (.9, 1.1, -1.2)), "c": ((-.2, G_, -1.3), (.7, 1.15, 1.4)), "d": ((.3, G_, .2), (-1.9, .95, -1.0)), "e": ((-7.6, 1.62, 3.2), (-2, 1.2, .6)), "f": ((5.8, 1.62, 4.0), (3, 1, -.4))}, 1024, 256, pads=(1,))
