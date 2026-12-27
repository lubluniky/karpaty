"""Дом посёлка «Лісова» (глава 2): один на шесть мест, закрыт, за занавесками свет. Модель и карта света общие (поле model), у каждого дома свой id, поэтому окна гаснут по одному.
Ноль — середина дома, y=0 — земля, лицо с двумя окнами на +X (к пути). NAME=depot-house tools/places/gpu.sh house day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("house", "ground", signs2); HX, HZ, H = 4., 3., 3.0; WY0, WY1 = 1.0, 2.05; out = grime(-.2, 1.2, .55, .5); mossy = grime(-9, 1, 0, .85); G3 = lambda k, c=(.92, .88, .82): tuple(np.array(c) * k); FR = (.86, .92, .95); PT = (.50, .66, .78)
WIN = {("z", 1): [(-2.0, -1.0), (.9, 1.9)], ("x", 1): [(-.6, .5)], ("x", -1): [(1.4, 2.4)], ("z", -1): []}; DOOR = (-2.6, -1.7)
wall(-HX, -HZ, HX, HZ, -.3, H)
for (ax, s), ho in WIN.items():
    at, E = (HX, HZ) if ax == "z" else (HZ, HX); h = [(a, b, WY0, WY1) for a, b in ho] + ([(*DOOR, .2, 2.2)] if (ax, s) == ("x", -1) else [])
    skin(f"wl{ax}{s}", ax, s * at, s, -E, E, .40, H + .05, h, "siding", PT, out, .8, .06, .015); skin(f"ws{ax}{s}", ax, s * (at + .06), s, -E - .06, E + .06, -.5, .42, [], "concrete", (.72, .74, .70), out, .8)
    bl.box(f"wt{ax}{s}", (2 * E + .16, .03, .12) if ax == "x" else (.12, .03, 2 * E + .16), (0, .425, s * (at + .03)) if ax == "x" else (s * (at + .03), .425, 0), "siding", 0, tint=FR)
    for k, (a, b) in enumerate(ho):
        c = (a + b) / 2; P = lambda q, y, o: (q, y, s * (at + o)) if ax == "x" else (s * (at + o), y, q); Z = lambda sa, sy, d: (sa, sy, d) if ax == "x" else (d, sy, sa)
        casing(f"cs{ax}{s}{k}", ax, s * (at - .03), a, b, WY0, WY1, .16, .10, t=FR, f=out); sash(f"ss{ax}{s}{k}", ax, s * (at - .03), a, b, WY0, WY1, 2, 2, t=FR, n=s)
        bl.box(f"nl{ax}{s}{k}", Z(b - a + .44, .10, .10), P(c, WY1 + .15, .06), "siding", .008, tint=FR); [bl.box(f"nk{ax}{s}{k}{j}", Z(.16, .16, .03), P(c + j * (b - a) * .32, WY1 + .25, .03), "siding", 0, (0, 0, 45) if ax == "x" else (45, 0, 0), tint=FR) for j in (-1, 0, 1)]   # резной наличник
        for j in (-1, 1): plank(f"sh{ax}{s}{k}{j}", Z(.44, WY1 - WY0 + .1, .03), P(c + j * ((b - a) / 2 + .34), (WY0 + WY1) / 2, .035), "siding", t=(.62, .40, .32), f=out, grain="y", bevel=.004)                                                       # ставни открыты
        if (ax, s) == ("x", -1): plank(f"bd{k}", Z(b - a + .3, .18, .03), P(c, 1.4, .06), "planks", rot=(0, 0, 14), t=G3(.8)); plank(f"bd2{k}", Z(b - a + .3, .18, .03), P(c, 1.75, .065), "planks", rot=(0, 0, -9), t=G3(.7)); bl.box(f"dk{k}", Z(b - a, WY1 - WY0, .01), P(c, (WY0 + WY1) / 2, -.12), "coal", 0, tint=(.2, .2, .2)); continue
        ph = u(0, 6); m = (a + b) / 2
        for g, (x0, x1) in enumerate(((a - .04, m - .015), (m + .015, b + .04))):
            f = lambda i, j, x0=x0, x1=x1: (x0 + (x1 - x0) * i, WY1 + .04 - (WY1 - WY0 + .08) * (1 - j), s * (at - .20) + .025 * math.sin(i * 19 + ph + g)); fn = f if ax == "x" else (lambda i, j, f=f: (f(i, j)[2], f(i, j)[1], f(i, j)[0])); bl.sheet(f"cu{ax}{s}{k}{g}", fn, 12, 3, "cloth", .004, tint=(1, .90, .66))
        bl.area(f"lamp.w{ax}{s}{k}", P(c, (WY0 + WY1) / 2 + .1, -.055), P(c, (WY0 + WY1) / 2, -1), ((b - a) * .9, .9), 34, (1, .58, .27)); bl.box(f"dk{ax}{s}{k}", Z(b - a + .3, WY1 - WY0 + .3, .01), P(c, (WY0 + WY1) / 2, -.34), "coal", 0, tint=(.2, .2, .2))
for x in (-1, 1):
    for z in (-1, 1): plank(f"cn{x}{z}", (.16, H - .35, .16), (x * (HX - .04), H / 2 + .2, z * (HZ - .04)), "siding", t=FR, f=out, grain="y", bevel=.006)
dc = sum(DOOR) / 2; plank("door", (.88, 1.95, .05), (dc, 1.21, -HZ - .0), "siding", t=(.52, .38, .32), f=out, grain="y", bevel=.006); casing("dcs", "x", -HZ, *DOOR, .24, 2.2, .16, .10, t=FR, f=out, sill=False); [plank(f"db{i}", (1.35, .15, .03), (dc, y, -HZ - .06), "planks", rot=(0, 0, r), t=G3(.75)) for i, (y, r) in enumerate(((.8, 9), (1.45, -12)))]
for i in range(2): bl.box(f"step{i}", (1.3, .18, .34), (dc, .06 + .0 * i - .1 * i + .04, -HZ - .22 - i * .30), "concrete", .015, tint=(.66, .68, .64))
SL = 38.; tn = math.tan(math.radians(SL)); RH = gable("rf", -HX, HX, -HZ, HZ, H, SL, "x", .5, waves=6, thin=True, fine=3, broke=((1, 4, 2), (-1, 1, 2)), f=mossy)
for s in (1, -1):
    n = 30
    for i in range(n): z = -HZ + 2 * HZ * (i + .5) / n; h = (HZ - abs(z)) * tn + .02; plank(f"gb{s}{i}", (.022, h, .20), (s * (HX + .012 + .006 * (i % 2)), H + h / 2, z), "planks", t=G3(u(.65, 1.)), f=out, grain="y", bevel=0)
    plank(f"gt{s}", (.05, .15, 2 * HZ + .1), (s * (HX + .04), H + .03, 0), "siding", t=FR, f=out); L = (HZ + .5) / math.cos(math.radians(SL))
    for q in (1, -1): plank(f"gv{s}{q}", (.035, .16, L), (s * (HX + .49), RH - (HZ + .5) / 2 * tn - .06, q * (HZ + .5) / 2), "siding", rot=(q * SL, 0, 0), t=FR, f=mossy)
    bl.box(f"gw{s}", (.03, .50, .50), (s * (HX + .035), H + 1.05, 0), "coal", 0, tint=(.3, .3, .3)); casing(f"gwc{s}", "z", s * (HX + .03), -.25, .25, H + .80, H + 1.30, .06, .06, t=FR)
bl.box("chim", (.56, 1.5, .56), (1.2, RH + .15, -.55), "brick", .012, tint=(.8, .74, .72)); bl.box("chim.t", (.68, .10, .68), (1.2, RH + .92, -.55), "brick", .012, tint=(.7, .66, .64))
for i in range(20): s = R.choice((1, -1)); z = u(.2, 3.2); moss(f"moss.r{i}", (u(-4.2, 4.2), RH - z * tn + .07, s * z), u(.07, .20), .3, t=(.72, .8, .52))
for i in range(12): moss(f"moss.g{i}", R.choice(((u(-4, 4), 0, R.choice((-1, 1)) * (HZ + .1)), (R.choice((-1, 1)) * (HX + .1), 0, u(-3, 3)))), u(.06, .15), .4, t=(.65, .78, .48))
plank("bn", (.30, .05, 1.8), (HX + .42, .46, -.05), "planks", t=G3(.9), bevel=.006); [log(f"bnl{z}", (HX + .42, -.2, z), (HX + .42, .44, z), .08, "log", n=8, seg=1, t=(.6, .64, .7)) for z in (-.75, .65)]; wall(HX + .1, -.95, HX + .58, .85, -.2, .5)
for i in range(11): a = (-HX - .32 - (i % 3) * .01, .10 + (i // 4) * .17, -1.2 + (i % 4) * .19 + (i // 4) * .09); log(f"wd{i}", a, (a[0] + .30, a[1], a[2]), .08, "bark", n=6, seg=1, rough=.12, t=(.9, .84, .78))
META["wet"] = .5; DENS.update({"wl": .8, "ws": .4, "wt": .3, "cu": 1.5, "rf": .18, "moss": .2, "gb": .3, "gt": .3, "gv": .3, "chim": .4, "sh": .6, "ss": .9, "bd": .5, "step": .5, "wd": .4, "bn": .6})
bl.box("tmp.ground", (50, .2, 50), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=-4.7, z0=-3.8, x1=4.9, z1=3.6, y=0, soft=3)]; META["clear"] = [dict(x=-1.5, z=0, r=5), dict(x=2.5, z=0, r=5)]
finish("house", {"a": ((11, 1.62, 6), (0, 1.6, 0)), "b": ((-6.5, 1.62, -8), (-1, 1.4, 0)), "c": ((6.6, 1.62, 1.4), (4, 1.5, -.4)), "d": ((-5, 1.62, 8.5), (0, 1.7, 0))}, 512, 256, pads=(1,))
if "bake" in sys.argv:
    J = json.load(open("out/house.json"))
    for i in range(1, 7): json.dump({**J, "id": f"house{i}", "model": "house", **({"power": 0} if i in (2, 5) else {})}, open(f"out/house{i}.json", "w"), ensure_ascii=False, indent=1)
