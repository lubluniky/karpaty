"""Будка сторожа у ворот «Лісової» (глава 2): проём без двери к лебёдке, смотровое окно без стекла. Внутри пусто: здесь спиной к стене стоит Мавка.
Ноль — s=195.5, d=11.5, y=0 — земля двора. NAME=depot-booth tools/places/gpu.sh booth day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("booth", "ground", signs2); HX, HZ, H = 2., 2., 2.6; FL = .04; G3 = lambda k, c=(.90, .86, .80): tuple(np.array(c) * k); PT = (.62, .80, .74); out = grime(-.1, 1., .55, .5); ins = grime(FL, .6, .4, .05); mossy = grime(-9, 1, 0, .8)
D0, D1, W0, W1, WY0, WY1 = -.5, 1.5, -1.4, -.1, .95, 2.05; shell(dict(x0=-HX, z0=-HZ, x1=HX, z1=HZ, h=H, holes=[("w", D0, D1), ("e", W0, W1, WY0, WY1)]))
HO = {(-1, "z"): [(D0, D1, -.3, 2.15)], (1, "z"): [(W0, W1, WY0, WY1)]}
for ax, E in (("z", HX), ("x", HZ)):
    for s in (1, -1):
        ho = HO.get((s, ax), []); y = .05; i = 0
        while y < H + (.30 if (ax, s) != ("z", 1) else .05):                                 # вагонка внахлёст снаружи
            seg = [(-E - .06 if ax == "z" else -E, E + .06 if ax == "z" else E)]
            for a, b, y0, y1 in ho:
                if y0 < y + .07 < y1: seg = [q for p0, p1 in seg for q in ((p0, min(p1, a)), (max(p0, b), p1)) if q[1] - q[0] > .04]
            for k, (a, b) in enumerate(seg): L = b - a; c = (a + b) / 2; at = s * (E + .055 + .004 * (i % 2)); plank(f"sd{ax}{s}{i}.{k}", (.022, .152, L) if ax == "z" else (L, .152, .022), (at, y + .075, c) if ax == "z" else (c, y + .075, at), "siding", rot=(0, 0, 0), t=tuple(np.array(PT) * u(.78, 1.05)), f=out, bevel=0, wear=.002)
            y += .15; i += 1
        boards(f"in{ax}{s}", ax, s * (E - .05), -s, -E + .05, E - .05, FL, H, ho, .19, .018, .004, "planks", G3(.85), ins, var=.2, lean=.1)
for x in (-1, 1):
    for z in (-1, 1): plank(f"cp{x}{z}", (.10, H + .15, .10), (x * (HX + .05), H / 2, z * (HZ + .05)), "siding", t=(.75, .84, .80), f=out, grain="y", bevel=.006)
casing("dc", "z", -HX, D0, D1, 0, 2.15, .27, .08, t=(.82, .88, .84), f=out, sill=False); casing("wc", "z", HX, W0, W1, WY0, WY1, .27, .07, t=(.82, .88, .84), f=out)
plank("thr", (.32, .06, 2.0), (-HX, .02, .5), "planks", t=G3(.8), f=ins, bevel=.012); plank("cnt", (.34, .035, 1.5), (HX - .22, WY0 - .10, (W0 + W1) / 2), "planks", t=G3(1), bevel=.006)       # полочка под окном
for i in range(16): plank(f"fl{i}", (.246, .04, 2 * HZ), (-HX + .125 + i * .25, FL - .02 + u(-.003, .003), 0), "planks", t=G3(u(.6, .9)), bevel=.003)
for i in range(16): plank(f"ce{i}", (.25, .02, 2 * HZ), (-HX + .125 + i * .25, H - .005, 0), "planks", t=G3(u(.7, .95)), bevel=.002)
bl.box("sub", (2 * HX, .02, 2 * HZ), (0, -.03, 0), "coal", 0, tint=(.3, .3, .3))
for i in range(5):
    for j in range(3): slate(f"rf{i}.{j}", (-2.55 + j * 1.68, H + .42 - j * 1.68 * math.tan(math.radians(4.6)) + .02 * (2 - j), -2.12 + i * 1.06), 1.13, 1.85, 4.6 + u(-.3, .3), u(-.5, .5), broke=((1, 1), .4) if (i, j) == (3, 2) else None, t=tuple(np.array((.74, .76, .74)) * u(.85, 1.1)), f=mossy)
for z in (-1.9, 0, 1.9): plank(f"raf{z}", (4.9, .13, .07), (-.05, H + .19, z), "planks", rot=(0, 0, -4.6), t=G3(.75))
for i in range(12): x = u(-2.4, 2.3); moss(f"moss.r{i}", (x, H + .42 - (x + 2.55) * .08 + .06, u(-2.4, 2.4)), u(.05, .16), .3, t=(.72, .8, .52))
for i in range(10): moss(f"moss.g{i}", R.choice(((u(-2, 2), 0, R.choice((-1, 1)) * 2.12), (2.13, 0, u(-2, 2)))), u(.05, .13), .4, t=(.65, .78, .48))
# пустые крючки, щиток с рубильником: всё на стене, пол свободен
plank("pegs", (1.1, .08, .022), (-.6, 1.66, -HZ + .085), "planks", t=G3(1)); [bl.pipe(f"peg{i}", [(-1.03 + i * .28, 1.67, -HZ + .09), (-1.03 + i * .28, 1.66, -HZ + .16), (-1.03 + i * .28, 1.71, -HZ + .17)], .006, "iron", n=5, bend=.01) for i in range(4)]
bl.box("sw", (.30, .40, .09), (-.9, 1.55, HZ - .11), "paint", .008, tint=(.42, .50, .46)); bl.box("sw.l", (.03, .20, .03), (-.9, 1.62, HZ - .19), "bakelite", .006, (24, 0, 0)); bl.pipe("sw.p", [(-.9, 1.75, HZ - .10), (-.9, 2.58, HZ - .10)], .011, "iron", n=6); bl.lathe("cup", [(0, 0), (.034, 0), (.040, .078), (.037, .078), (.032, .008), (0, .008)], (HX - .24, WY0 - .082, -1.15), "enamel", n=16, tint=(1, .95, .9))
sign("text.rule", "rule", (.80, .316), (-HX - .085, 1.62, -1.25), (0, -90, 1.0), .006, 2)
lampshade((0, 2.30, .1), .15); bl.cyl("cord", (0, 2.44, .1), (0, H, .1), .006, "bakelite", n=5); lamp("booth", (0, 2.265, .1), 46, 6.); q = bracket("lb", (-HX - .08, 2.42, -.95), (-1, 0)); lamp("booth_door", (q[0], q[1] - .03, q[2]), 46, 10.)
META["rooms"] = [dict(min=[-HX + .08, -.05, -HZ + .08], max=[HX - .08, H, HZ - .08], power=.35)]; META["wet"] = .06
DENS.update({"sd": .7, "in": 1.0, "cp": .5, "rf": .25, "raf": .2, "moss": .2, "sub": .1, "ce": .7, "fl": 1.1, "text": 2, "peg": .5})
for o in list(bpy.data.objects):
    if o.name.startswith("fl"): hide(o, (0, -1, 0))
    elif o.name.startswith("ce"): hide(o, (0, 1, 0))
bl.box("tmp.ground", (40, .2, 40), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=-2.8, z0=-2.6, x1=2.8, z1=2.6, y=0, soft=1.6)]; META["clear"] = [dict(x=0, z=0, r=4.2), dict(x=-4, z=1, r=3)]; floor(-HX, -HZ, HX, HZ, FL)
stand(-4, .5, 90, "queue"); stand(3.4, -1.2, -90, "watch")
finish("booth", {"a": ((-6.5, 1.62, 3.2), (-1, 1.35, 0)), "b": ((-1.6, 1.62, 1.2), (1.6, 1.4, -1.0)), "c": ((4.6, 1.62, -2.4), (1.5, 1.4, -.6)), "d": ((1.4, 1.62, -1.2), (-1.8, 1.5, .8))}, 512, 256, pads=(1,))
