"""Пассажирский вагон карпатской узкоколейки. build(M) собирает всё; y=0 внутри — пол вагона (1,05 над рельсом)."""
import numpy as np
from .geo import Mesh, R, rot
FL, X, Z, H0 = 1.05, 1.15, 4.30, 1.99; WZ = [-3.5, -2.1, -.7, .7, 2.1, 3.5]; PZ = [-4.2, -2.8, -1.4, 0, 1.4, 2.8, 4.2]; W2, WY0, WY1 = .425, .85, 1.65; LAMPS = []
MV = {"door_front": {"axis": "y", "from": 0, "to": -1.65}, "door_back": {"axis": "y", "from": 0, "to": -1.65}, "stove_door": {"axis": "y", "from": 0, "to": -1.9}, "hatch": {"axis": "z", "from": 0, "to": 1.75}}      # двери открываются на площадку
def ceil(x): return H0 + .36 * np.sqrt(np.maximum(1 - (np.asarray(x) / 1.2) ** 2, 0))
def side(M, s):
    """Борт. Лепится правый (x>0), левый — зеркало."""
    M.push(mir=s < 0)
    # подложка: низ, простенки, верх
    M.lm = .35; M.quad((X + .012, 0, -Z), (0, 0, 2 * Z), (0, WY0, 0), "veneer", 1, 1, C=.35); e = [-Z] + [w + k * W2 for w in WZ for k in (-1, 1)] + [Z]
    for a, b in zip(e[::2], e[1::2]): M.quad((X, WY0, a), (0, 0, b - a), (0, WY1 - WY0, 0), "veneer", 1, 1, v=.08)
    M.quad((X, WY1, -Z), (0, 0, 2 * Z), (0, .47, 0), "veneer", 6, 1, g="a", v=.03)
    M.lm = .8                                                   # рейка снизу, плинтус, подоконный пояс
    z = -Z
    i = 0
    while z < Z - .02:
        w = min(R.choice([.112, .118, .124]), Z - z); i += 1
        if not (s > 0 and i in (9, 10)) and not (s < 0 and i == 14): off = i == (11 if s > 0 else 15); M.box((X - .008 * off, .44, z + w / 2), (.018, .66, w - .0015), "veneer", "y", .005, r=(.012 * off, 0, .022 * off), skip="+x-y+y", v=.16, j=.001)
        z += w
    for i in range(6):
        c = -Z + (i + .5) * Z / 3; L = Z / 3 - .001; M.box((X - .012, .065, c), (.028, .13, L), "veneer", "z", .006, skip="+x-y", v=.06, C=.8); M.box((X - .016, .785, c), (.036, .055, L), "veneer", "z", .008, skip="+x", v=.06)
        M.box((X - .010, WY1 + .075, c), (.022, .045, L), "veneer", "z", .006, skip="+x", v=.06)
    M.lm = 1.                                                   # фриз под потолком: крашеные филёнки в рамке
    for i, w in enumerate(WZ):
        M.box((X - .004, 1.865, w), (.012, .185, 1.18), "enamel", "z", .003, skip="+x", v=.05)
    for p in PZ: M.box((X - .008, 1.865, np.clip(p, -Z + .06, Z - .06)), (.022, .215, .12), "veneer", "y", .005, skip="+x-y+y")
    M.mould([(X + .0, 1.965), (X - .022, 1.972), (X - .03, 1.99), (X - .045, 2.0), (X - .07, 2.035), (X - .085, 2.04), (X - .09, 2.075), (X - .105, 2.09), (X - .108, 2.17)], -Z, Z, "veneer", n=6, flip=True)
    for w in WZ: window(M, w, s)
    M.lm = 1.6
    for p in PZ[1:-1]:                                          # простенок: рамка, филёнка
        for k in (-1, 1): M.box((X - .008, 1.25, p + k * .185), (.018, WY1 - WY0 - .03, .055), "veneer", "y", .005, skip="+x-y+y")
        M.box((X - .006, 1.25, p), (.014, .66, .27), "veneer", "y", .011, skip="+x", v=.09)
    M.lm = 1.; M.pop()
def window(M, w, s):
    for k in (-1, 1): M.box((X + .012, 1.25, w + k * (W2 + .012)), (.075, WY1 - WY0 + .05, .034), "veneer", "y", .006, skip="+x-y+y")
    M.box((X + .012, WY1 + .012, w), (.075, .034, 2 * W2 + .06), "veneer", "z", .006, skip="+x-z+z"); M.lm = 1.7; M.box((X - .006, WY0 - .008, w), (.115, .032, 2 * W2 + .11), "veneer", "z", .009, skip="+x", C=1.1); M.lm = 1.2
    # рама, она опускается: у каждой свой перекос
    dz, a = R.normal(0, .002), R.normal(0, .0025); M.push((X + .038, 1.25 + dz, w), (a, 0, 0)); t, h, l = .052, WY1 - WY0 - .012, 2 * W2 - .014
    for k in (-1, 1): M.box((0, 0, k * (l / 2 - t / 2)), (.034, h, t), "veneer", "y", .006, skip="+x-y+y"); M.box((0, k * (h / 2 - t / 2), 0), (.034, t + (.02 if k < 0 else 0), l - 2 * t), "veneer", "z", .006, skip="+x-z+z", j=.0005)
    n = M.name; M.to("glass.windows"); M.quad((.004, -h / 2 + t, -l / 2 + t), (0, 0, l - 2 * t), (0, h - 2 * t, 0), "glass"); M.to(n)
    for k in (-1, 1): M.lathe([(.012, 0), (.006, .005), (.006, .017), (.011, .020), (0, .028)], "brass", (-.017, -h / 2 + .036, k * .24), 6, (0, 0, np.pi / 2))
    M.pop()
    # ремень: от рамы через подоконник вниз, с дырками под шпенёк
    zz = w + R.normal(0, .006); L = .30 + R.random() * .1; pt = [(X + .018, WY0 + .045), (X - .045, WY0 + .016), (X - .069, WY0 + .006), (X - .073, WY0 - .03), (X - .058, WY0 - .10), (X - .05, WY0 - .2), (X - .044, WY0 - L)]; tw = R.normal(0, .012)
    P = np.array([[(x, y, zz + k * .024 + tw * i / 6) for k in (-1, 1)] for i, (x, y) in enumerate(pt)]); l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.array(pt), axis=0), axis=1))]; UV = np.array([[(k * .024, a) for k in (-1, 1)] for a in l]); M.shade = .8; M.grid(P, UV, "leather", flip=False); q = P.copy(); q[..., 0] += .004; M.grid(q, UV, "leather", flip=True); M.shade = 1
    for i in range(4):
        y = WY0 - .07 - i * .05; x = np.interp(-y, -np.array([p[1] for p in pt]), [p[0] for p in pt]); M.lathe([(.0045, 0), (0, .0002)], "coal", (x - .0012, y, zz + tw * (3 + i * .6) / 6), 5, (0, 0, np.pi / 2), C=.3)
    M.lathe([(.012, 0), (.005, .005), (.005, .02), (.009, .024), (0, .031)], "brass", (X - .034, WY0 - .055, zz), 6, (0, 0, np.pi / 2))
    M.lm = .8; curtains(M, w, s)
def curtains(M, w, s):
    y = WY1 + .03; M.tube([(X - .05, y, w - .5), (X - .05, y, w + .5)], .006, "brass", 5, cap=False)
    for k in (-1, 1): M.lathe([(.006, 0), (.013, .008), (0, .02)], "brass", (X - .05, y, w + k * .5), 6, (k * np.pi / 2, 0, 0)); M.box((X - .02, y, w + k * .485), (.06, .014, .012), "brass", "x", .002)
    for k in (-1, 1):
        if s > 0 and w == -.7 and k < 0: continue               # одной занавески давно нет
        nu, nv = 13, 6; v = np.linspace(0, 1, nv); u = np.linspace(0, 1, nu); ph = R.random() * 6; tie = .56 + R.normal(0, .02); wid = np.interp(v, [0, .25, tie, tie + .12, 1], [.20, .17, .055, .085, .125]); inn = np.interp(v, [0, tie, 1], [0, .015, .005]); P = np.zeros((nu, nv, 3)); drop = .80 + R.normal(0, .012)
        for i in range(nu):
            f = np.sin(u[i] * np.pi * 7 + ph + np.sin(v * 3 + ph) * .5); P[i, :, 0] = X - .052 - f * np.interp(v, [0, tie, 1], [.012, .010, .022]) + R.normal(0, .0015, nv); P[i, :, 1] = y + .012 - v * drop; P[i, :, 2] = w + k * (.475 - inn - u[i] * wid)
        fade = np.outer(.8 + .3 * np.sin(u * np.pi * 7 + ph) , np.linspace(1.08, .78, nv)); UV = np.stack([np.repeat(u[:, None], nv, 1) * .42, np.repeat(v[None], nu, 0) * drop], -1); M.hue = (.62, .27, .20); M.grid(P, UV, "cloth", C=fade, flip=k < 0); M.tube([(X - .015, y - tie * drop + .02, w + k * .47), (X - .066, y - tie * drop + .004, w + k * .465), (X - .078, y - tie * drop, w + k * .43), (X - .06, y - tie * drop - .004, w + k * .398), (X - .03, y - tie * drop, w + k * .41)], .007, "cloth", 5, C=.7); M.hue = (1, 1, 1)
def stain(x, z):
    """Потолок пожил: копоть кругом над лампами и печкой, рыжие потёки у люка, пятна от протечек."""
    z = np.asarray(z, float); k = np.ones_like(z)
    for cx, cz, r0, d in ((0, 2.1, .75, .50), (0, -2.1, .75, .50), (.80, 3.80, .95, .75), (-.72, -3.95, 1.0, .60), (.60, .35, .52, .42), (-.85, 1.15, .45, .40), (.95, -2.5, .7, .42), (-.6, -.75, .38, .3)): q = np.hypot(x - cx, (z - cz) * .75) / r0 * (1 + .18 * np.sin(z * 9 + cx * 5) + .12 * np.sin(z * 23 + x * 17)); k = k - d * np.clip(1.25 - q, 0, 1) - .10 * np.exp(-((q - 1.2) / .10) ** 2)
    return np.clip(k + .05 * np.sin(z * 6.1 + x * 31), .18, 1.1)
def ceiling(M):
    xs = np.linspace(-1.165, 1.165, 26)
    for a, b in zip(xs[:-1], xs[1:]):
        if abs((a + b) / 2) < .13: continue
        g, d = .0035, .005; q = [(a, ceil(a) + d), (a + g, ceil(a + g)), (b - g, ceil(b - g)), (b, ceil(b) + d)]; c = 1 + R.normal(0, .05); M.mould([(float(x), float(y) + R.normal(0, .0008)) for x, y in q], -Z, Z, "enamel", n=14, C=lambda x, z, c=c: c * stain(x, z))
    M.box((0, ceil(0) - .004, 0), (.30, .02, 2 * Z), "veneer", "z", .008, skip="+y"); [M.box((k * .14, ceil(0) - .014, 0), (.028, .018, 2 * Z), "veneer", "z", .007, skip="+y") for k in (-1, 1)]
    for p in PZ:
        x = np.linspace(-1.1, 1.1, 15); z = np.clip(p, -Z + .03, Z - .03); lo = ceil(x) - .034
        for o, (dz0, dy0), (dz1, dy1) in ((0, (-.03, .04), (-.03, .008)), (0, (-.03, .008), (-.022, 0)), (0, (-.022, 0), (.022, 0)), (0, (.022, 0), (.03, .008)), (0, (.03, .008), (.03, .04))):
            P = np.array([[(a, l + dy0, z + dz0) for a, l in zip(x, lo)], [(a, l + dy1, z + dz1) for a, l in zip(x, lo)]]); M.grid(P, np.array([[(0, a) for a in x], [(np.hypot(dz1 - dz0, dy1 - dy0), a) for a in x]]), "veneer", C=np.full((2, 15), 1.), flip=True)
def floor(M):
    def c(P): x, z = P[..., 0], P[..., 2]; ail = np.exp(-(x / .24) ** 4); return (.62 + .55 * ail - .25 * (np.abs(x) > 1.0)) * (1 + R.normal(0, .06, x.shape))
    M.quad((-X - .02, 0, -Z), (0, 0, 2 * Z), (2 * X + .04, 0, 0), "floor", 28, 16, g="a", C=c)
def bench(M, s, z, fr=True, bk=True):
    """Двойная скамья со спинкой в плоскости z. fr — сиденье к +z, bk — к −z."""
    M.push((0, 0, z), (0, R.normal(0, .004), 0), mir=s < 0); x0, x1 = .30, X - .012; xm, w = (x0 + x1) / 2 + .015, x1 - x0 - .045
    hw = [(.0, .455), (.05, .465), (.40, .47), (.455, .468), (.50, .44), (.53, .435), (.585, .462), (.625, .455), (.65, .425), (.655, .37), (.64, .29), (.66, .215), (.72, .165), (.82, .125), (.95, .10), (1.06, .085), (1.115, .072), (1.145, .045), (1.155, 0)]; F = lambda k, y, v: v if k else min(v, .055 if y < 1.0 else v)
    poly = [(F(fr, y, v), y) for y, v in hw] + [(-F(bk, y, v), y) for y, v in hw[::-1][1:]]; M.prism(poly, .034, "veneer", .006, 1) if False else (M.push((x0, 0, 0)), M.prism(poly, .034, "veneer", .007, 1), M.pop())
    M.lm = .3; M.box((xm, .74, 0), (w, .80, .03), "veneer", "x", 0, skip="-y+y-x+x"); M.lm = 1.2; M.box((xm, 1.115, 0), (w + .01, .05, .10), "veneer", "x", .014, skip="-x+x"); M.lm = .3; M.box((xm, .20, 0), (w, .38, .025), "veneer", "x", 0, C=.4)
    M.tube([(x0 + .012, 1.14, 0), (x0 + .012, 1.185, 0), (x0 + .03, 1.205, 0), (x0 + .10, 1.205, 0), (x0 + .125, 1.19, 0), (x0 + .125, 1.13, 0)], .008, "brass", 6, smooth=1)
    for k, on in ((1, fr), (-1, bk)):
        if not on:
            M.lm = .9; [M.box((xm, y, k * .022), (w, h, .02), "veneer", "x", .006, skip=("-z" if k > 0 else "+z") + "-x+x") for y, h in ((1.03, .12), (.42, .14))]; [M.box((xm + q * (w / 2 - .04), .725, k * .022), (.08, .47, .02), "veneer", "y", .006, skip=("-z" if k > 0 else "+z") + "-y+y") for q in (-1, 1)]; M.box((xm, .725, k * .017), (w - .15, .46, .012), "veneer", "x", .010, skip="-z" if k > 0 else "+z"); M.lm = .3
            continue
        M.push(r=(0, 0 if k > 0 else np.pi, 0)); xx = xm * k
        M.box((xx, .375, .435), (w, .085, .026), "veneer", "x", .006, skip="-x+x"); M.box((xx, .34, .235), (w, .02, .40), "planks", "x", 0, C=.5, skip="-x+x"); M.box((xx, .055, .40), (w, .09, .02), "veneer", "x", .004, C=.7, skip="-x+x-y")
        askew = (s, z, k) in ((1, 1.4, 1), (-1, 0, -1)); M.lm = 1.1; sg = [(R.normal(-.1, .06), .03, .13, R.uniform(.012, .028)), (R.normal(.2, .05), .02, .13, R.uniform(.006, .02))]; M.pillow(w - .012, .43, .105, "leather", (xx + R.normal(0, .004), .365 + (.045 if askew else 0), .245 + abs(R.normal(0, .008)) + (.07 if askew else 0)), (-.035 - (.10 if askew else 0), R.normal(0, .010) + (.13 if askew else 0), .05 if askew else 0), 13, 8, .04, .012, sg, C=R.uniform(.72, 1.15))
        M.pillow(w - .012, .56, .06, "leather", (xx, .78, .018), (np.pi / 2 - .09, 0, 0), 15, 8, .03, .006, [(R.normal(0, .15), 0, .2, .008)], seams=[-w / 4, 0, w / 4], C=R.uniform(.72, 1.15))
        if (s, z, k) in ((-1, 2.8, -1), (1, 2.8, -1), (1, 0, -1), (-1, 1.4, -1)): patch(M, xx + k * R.uniform(-.2, .2), R.uniform(.62, .86), R.normal(0, .12))
        M.lm = .4; M.pop()
    M.lm = 1.; M.pop()
def patch(M, x, y, a):
    """Заплата на спинке: кусок другой кожи, прихваченный суровой ниткой."""
    w, h = R.uniform(.10, .15), R.uniform(.07, .11); t = -(np.pi / 2 - .09) + np.pi / 2; M.push((x, y, .0895 + (.78 - y) * .09), (-.09, 0, a)); u = np.linspace(-1, 1, 5); P = np.array([[(p * w / 2 * (1 + R.normal(0, .02)), q * h / 2 * (1 + R.normal(0, .03)), .0035 * (1 - .8 * max(abs(p), abs(q)) ** 6)) for q in u] for p in u]); M.hue = (.50, .44, .42); M.grid(P, P[..., :2], "leather", C=np.full((5, 5), 1.0)); M.hue = (1, 1, 1)
    M.hue = (.9, .8, .6)
    for p in np.linspace(-.85, .85, 6):
        for q in (-1, 1): M.box((p * w / 2, q * h / 2, .0035), (.0022, .013, .0022), "cloth", "y", 0, skip="-z", j=0)
    for q in np.linspace(-.7, .7, 4):
        for p in (-1, 1): M.box((p * w / 2, q * h / 2, .0035), (.013, .0022, .0022), "cloth", "x", 0, skip="-z", j=0)
    M.hue = (1, 1, 1); M.pop()
def net(M, s, z0, z1):
    """Сетка для багажа: кованые кронштейны, три прутка, провисшая сетка."""
    M.push(mir=s < 0); y = 1.80; a = X - .29; M.box((X - .012, y - .01, (z0 + z1) / 2), (.03, .06, z1 - z0), "veneer", "z", .006, skip="+x")
    for x, yy, r in ((a, y, .010), (a, y + .055, .007), (a + .13, y - .012, .006)): M.tube([(x, yy + R.normal(0, .002), z) for z in np.linspace(z0, z1, 5)], r, "brass" if r > .0065 else "iron", 6)
    for p in PZ:
        if not z0 - .1 <= p <= z1 + .1: continue
        p = np.clip(p, z0 + .02, z1 - .02); M.hue = (.5, .48, .46); M.tube([(X - .004, y - .012, p), (a + .01, y - .012, p), (a - .012, y - .008, p), (a - .016, y + .02, p), (a - .006, y + .06, p)], .008, "iron", 5, smooth=0)
        M.tube([(X - .006, y - .03, p), (X - .008, y - .15, p), (X - .03, y - .17, p), (X - .055, y - .15, p), (X - .05, y - .125, p), (X - .035, y - .13, p)], .0065, "iron", 5, smooth=0); M.tube([(X - .012, y - .145, p), (X - .10, y - .11, p), (X - .19, y - .06, p), (X - .235, y - .02, p)], .007, "iron", 5, smooth=0); M.box((X - .006, y - .085, p), (.008, .17, .03), "iron", "y", .002, skip="+x"); M.hue = (1, 1, 1)
    n = M.name; M.to("glass.net"); U, V = np.meshgrid(np.linspace(0, 1, int((z1 - z0) / .233) + 1), np.linspace(0, 1, 5), indexing="ij"); sag = np.sin(V * np.pi) * (.035 + .015 * np.sin(U * (z1 - z0) / 1.4 * 2 * np.pi)); P = np.stack([a + V * .275, y - .004 - sag, z0 + U * (z1 - z0)], -1); M.grid(P, np.stack([U * (z1 - z0), V * .30], -1), "net"); M.to(n); M.pop()
def sconce(M, s, z, on=True, y=1.44):
    M.push((0, 0, z), mir=s < 0); M.lathe([(.0, .0), (.045, 0), (.045, .005), (.036, .010), (.03, .018), (.014, .024), (.012, .032), (0, .033)], "brass", (X - .013, y - .05, 0), 12, (0, 0, np.pi / 2)); c = (X - .125, y, 0)
    M.tube([(X - .04, y - .05, 0), (X - .08, y - .075, 0), (X - .115, y - .075, 0), (X - .125, y - .05, 0), (X - .125, y - .02, 0)], .0065, "brass", 6, smooth=1); M.lathe([(.007, -.03), (.02, -.022), (.024, -.008), (.024, .006), (.02, .01)], "brass", c, 12)
    n = M.name; M.to("glow.lamps" if on else n); M.lathe([(.021, .004), (.034, .018), (.043, .042), (.045, .066), (.05, .088), (.062, .106), (.066, .112)], "milk" if on else "enamel", c, 14); M.lathe([(.064, .1125), (.060, .106), (.048, .088), (.042, .066), (.04, .042), (.03, .018)], "milk" if on else "enamel", c, 14); M.to(n); M.pop()
    LAMPS.append(((s * c[0], y + .075, z), 1. if on else 0., "sconce"))
def ceiling_lamp(M, z):
    y = ceil(0) - .014; M.lathe([(0, -.05), (.02, -.05), (.024, -.035), (.045, -.022), (.06, -.012), (.066, 0)], "brass", (0, y, z), 16)
    M.hue = (.95, .93, .85); M.lathe([(.165, -.118), (.17, -.121), (.168, -.112), (.11, -.070), (.05, -.046), (.02, -.04)], "enamel", (0, y, z), 24); M.lathe([(.022, -.05), (.05, -.052), (.108, -.077), (.164, -.118)], "enamel", (0, y, z), 24, C=1.3); M.hue = (1, 1, 1)
    M.lathe([(.016, -.075), (.016, -.05)], "brass", (0, y, z), 10); n = M.name; M.to("glow.lamps"); M.lathe([(0, -.165), (.018, -.160), (.029, -.145), (.031, -.130), (.026, -.112), (.016, -.092), (.0145, -.075)], "bulb", (0, y, z), 12); M.to(n); LAMPS.append(((0, y - .135, z), 1.7, "ceiling"))
def endwall(M, sz):
    """Торец с проёмом 0,70×1,95. Дверь отдельно."""
    M.push((0, 0, sz * Z), (0, np.pi if sz > 0 else 0, 0))       # местные: смотрим из вагона на торец, лицо к +z
    x = np.linspace(-X, X, 17); top = ceil(x) + .02
    for k in (-1, 1): M.quad((-X if k < 0 else .35, 0, 0), (X - .35, 0, 0), (0, 2.0, 0), "veneer", 1, 1)
    P = np.array([[(a, 1.95, 0) for a in x], [(a, t, 0) for a, t in zip(x, top)]]); M.grid(P, np.array([[(1.95, a) for a in x], [(t, a) for a, t in zip(x, top)]]), "veneer", flip=True)
    for k in (-1, 1):
        c = k * .75; M.box((k * .39, .99, .012), (.08, 2.0, .035), "veneer", "y", .007, skip="-z"); M.box((k * 1.11, .99, .008), (.08, 1.98, .018), "veneer", "y", .005, skip="-z")
        for y, h in ((.065, .13), (.80, .09), (1.93, .10)): M.box((c, y, .009), (.64, h, .02), "veneer", "x", .006, skip="-z-x+x")
        M.box((c, .44, .006), (.56, .56, .014), "veneer", "y", .012, skip="-z"); M.box((c, 1.36, .006), (.56, .94, .014), "veneer", "y", .012, skip="-z")
    M.box((0, 1.99, .014), (.90, .09, .04), "veneer", "x", .008, skip="-z"); M.box((0, 2.17, .008), (.62, .19, .014), "enamel", "x", .004, skip="-z")
    M.box((0, .008, 0), (.70, .02, .10), "iron", "x", .004)
    for k in (-1, 1): M.box((k * .345, .98, -.050), (.05, 1.96, .016), "veneer", "y", .003)
    M.box((0, 1.95, -.050), (.70, .05, .016), "veneer", "x", .003); M.box((0, .012, -.050), (.70, .024, .016), "veneer", "x", .003); M.pop()
def door(M, sz):
    """Дверь. Ручка лепится у петель — это старая ошибка: готовый glb после сборки обязательно прогнать через doors.mjs, он переносит ручку к свободному краю, делает её отдельной деталью mv.handle_* и ставит вторую снаружи."""
    n = M.name; dn = "mv.door_front" if sz > 0 else "mv.door_back"; h = -sz * .345; M.to("mv.door_front" if sz > 0 else "mv.door_back", (h, 0, sz * (Z + .02))); M.push((0, 0, sz * (Z + .02)), (0, np.pi if sz > 0 else 0, 0)); t = .038
    for k in (-1, 1): M.box((k * .295, .975, 0), (.10, 1.93, t), "veneer", "y", .006)
    for y, hh in ((.10, .19), (.80, .13), (1.885, .11)): M.box((0, y, 0), (.49, hh, t), "veneer", "x", .006, j=.0005)
    M.box((0, .465, 0), (.50, .56, .02), "veneer", "y", .01); M.to("glass" + dn[2:], (h, 0, sz * (Z + .02))); M.quad((-.25, .86, .0), (.5, 0, 0), (0, .98, 0), "glass"); M.to(dn)
    for k in (-1, 1): M.box((k * .238, 1.35, .012), (.014, .97, .014), "veneer", "y", .004); M.box((0, 1.35 + k * .478, .012), (.48, .014, .014), "veneer", "x", .004)
    M.box((0, .10, t / 2 + .001), (.56, .15, .002), "brass", "x", 0, C=.7); M.box((.295, .93, t / 2 + .003), (.045, .17, .006), "brass", "y", .002)
    M.lathe([(.012, 0), (.012, .02), (.008, .026), (.008, .05), (0, .052)], "brass", (.295, .96, t / 2 + .004), 10, (np.pi / 2, 0, 0)); M.tube([(.295, .96, t / 2 + .048), (.26, .963, t / 2 + .05), (.21, .955, t / 2 + .048), (.185, .945, t / 2 + .044)], [.0095, .009, .008, .010], "brass", 8, smooth=1); M.pop(); M.to(n)
def table(M, s, z):
    M.push((0, 0, z), (0, 0, 0), mir=s < 0); M.lm = 2.2; M.box((X - .17, .705, 0), (.33, .022, .36), "veneer", "z", .007, r=(0, 0, .012), C=1.1); M.lm = 1.; M.box((X - .015, .67, 0), (.03, .05, .34), "veneer", "z", .005)
    M.hue = (.5, .48, .46); [M.tube([(X - .02, .46, k * .12), (X - .10, .54, k * .12), (X - .27, .69, k * .12)], .007, "iron", 5, smooth=0) for k in (-1, 1)]; M.hue = (1, 1, 1); M.pop()
def stove(M, x, z):
    """Буржуйка: чугунное точёное тело, дверца, труба через потолок, жесть под ней."""
    M.hue = (.55, .52, .5); M.box((x, .004, z), (.62, .006, .66), "iron", "z", .002); M.quad((X - .02, .12, z - .36), (0, 0, .72), (0, 1.1, 0), "iron", C=.8); M.hue = (.62, .56, .52); c = (x, 0, z)
    M.lathe([(.12, .15), (.17, .155), (.175, .18), (.165, .20), (.185, .26), (.205, .34), (.21, .42), (.20, .50), (.18, .57), (.17, .60), (.185, .61), (.19, .63), (.175, .645), (.10, .66), (.07, .665)], "boiler", c, 24, C=2.2); M.lathe([(.062, .66), (.062, .70), (.055, .705), (.055, float(ceil(x)) + .05)], "boiler", c, 14, C=1.7); [M.lathe([(.056, y), (.06, y + .004), (.06, y + .03), (.056, y + .034)], "boiler", c, 14, C=1.5) for y in (1.05, 1.62)]; M.lathe([(.10, float(ceil(x)) - .05), (.105, float(ceil(x)) - .045), (.06, float(ceil(x)) - .03)], "iron", c, 16)
    for a in range(4): t = a * np.pi / 2 + .78; M.tube([(x + .13 * np.sin(t), .20, z + .13 * np.cos(t)), (x + .19 * np.sin(t), .10, z + .19 * np.cos(t)), (x + .185 * np.sin(t), .04, z + .185 * np.cos(t)), (x + .21 * np.sin(t), .008, z + .21 * np.cos(t))], [.022, .02, .014, .022], "boiler", 7, C=2, smooth=1)
    n = M.name; M.push((x, 0, z), (0, -2.2, 0)); M.to("mv.stove_door", tuple(rot(0, -2.2, 0) @ np.array([-.097, 0, .205]) + np.array([x, 0, z]))); M.box((0, .37, .205), (.19, .17, .022), "boiler", "x", .008, C=2.4); M.box((0, .37, .219), (.13, .11, .012), "boiler", "x", .006, C=2.2); M.tube([(.08, .37, .23), (.08, .37, .26), (.075, .33, .265)], .006, "iron", 6); M.to("glow.ember")
    for i in range(4): M.box((0, .335 + i * .023, .2262), (.085, .007, .001), "fire", "x", 0, j=0)
    M.to(n); M.box((0, .225, .175), (.15, .05, .05), "boiler", "x", .006, C=2.2); M.pop(); M.hue = (1, 1, 1)
def hooks(M, s, z):
    """Латунные крючки на простенке, под ними протёрло пальто."""
    M.push((0, 0, z), mir=s < 0); M.box((X - .022, 1.52, 0), (.016, .045, .24), "veneer", "z", .006, skip="+x")
    for k in (-1, 1): c = k * .07; M.lathe([(.016, 0), (.012, .004), (0, .005)], "brass", (X - .030, 1.52, c), 8, (0, 0, np.pi / 2)); M.tube([(X - .034, 1.522, c), (X - .066, 1.520, c), (X - .084, 1.545, c), (X - .082, 1.570, c)], [.006, .005, .005, .008], "brass", 6, smooth=1); M.tube([(X - .034, 1.512, c), (X - .052, 1.488, c), (X - .068, 1.492, c), (X - .070, 1.505, c)], [.005, .0045, .0045, .006], "brass", 5)
    M.pop()
def wiring(M):
    """Проводка в трубке под карнизом, к каждому бра спуск; снизу вдоль борта труба парового отопления."""
    for s in (-1, 1):
        M.push(mir=s < 0); M.hue = (.30, .25, .20); M.tube([(X - .034, 1.955 + R.normal(0, .002), z) for z in np.linspace(-Z + .05, Z - .05, 7)], .0075, "paint", 5, cap=False)
        for (p, e, kind) in LAMPS:
            if kind == "sconce" and p[0] * s > 0: z = p[2] + .062; M.tube([(X - .032, 1.95, z), (X - .026, 1.90, z), (X - .026, 1.66, z), (X - .024, 1.42, z - .012), (X - .022, 1.40, z - .045)], .005, "paint", 5, cap=False); M.lathe([(.022, 0), (.022, .016), (.016, .022), (0, .023)], "bakelite", (X - .022, 1.955, z), 8, (0, 0, np.pi / 2))
        M.hue = (.34, .29, .25); y = .145; M.tube([(X - .075, y + R.normal(0, .002), z) for z in np.linspace(-Z + .02, (2.9 if s > 0 else Z - .02), 6)], .021, "paint", 7, cap=False)
        for z in (-3.5, -1.4, 1.35): M.lathe([(.021, -.03), (.029, -.028), (.029, .028), (.021, .03)], "paint", (X - .075, y, z), 8, (np.pi / 2, 0, 0)); M.box((X - .04, y, z + .09), (.075, .012, .022), "iron", "x", 0, C=.7)
        M.hue = (1, 1, 1); M.pop()
def scheme(M):
    """Рамка схемы на торце у двери: стекло цело, самой схемы нет, только пустой лист. И стоп-кран с пломбой."""
    M.push((-.755, 1.42, Z - .016), (0, np.pi, .010)); M.hue = (.80, .76, .66); M.box((0, 0, .004), (.40, .30, .004), "enamel", "x", 0, skip="-z", j=0); M.hue = (1, 1, 1)
    for k in (-1, 1): M.box((k * .215, 0, .010), (.034, .37, .022), "veneer", "y", .006, skip="-z"); M.box((0, k * .168, .010), (.40, .034, .022), "veneer", "x", .006, skip="-z-x+x")
    for x in (-.215, .215):
        for y in (-.168, .168): M.lathe([(.006, 0), (.004, .003), (0, .0035)], "brass", (x, y, .021), 6, (np.pi / 2, 0, 0))
    M.pop(); M.push((-1.0, 1.72, Z - .03), (0, np.pi, 0)); M.hue = (.85, .16, .10); M.box((0, 0, .010), (.11, .15, .022), "paint", "y", .006, skip="-z"); M.hue = (.9, .85, .7); M.box((0, .115, .006), (.15, .045, .006), "enamel", "x", .002, skip="-z"); M.hue = (1, 1, 1); M.lathe([(.026, 0), (.026, .012), (.014, .018), (.014, .04), (0, .042)], "brass", (0, .02, .02), 10, (np.pi / 2, 0, 0)); M.hue = (.85, .16, .10); M.tube([(0, .02, .052), (0, -.03, .058), (0, -.10, .054), (0, -.115, .054)], [.008, .007, .009, .012], "paint", 7, smooth=1); M.hue = (1, 1, 1); M.tube([(.012, -.055, .058), (.03, -.075, .045), (.028, -.06, .02)], .0015, "iron", 3, cap=False); M.pop()
def hatch(M):
    """Люк на крышу слева у задней двери и лестница к нему."""
    x, z = -.72, -3.95; y = float(ceil(x)); a = float(np.arctan2(ceil(x + .1) - ceil(x - .1), .2)); M.push((x, y - .012, z), (0, 0, a))
    for k in (-1, 1): M.box((k * .29, -.018, 0), (.055, .06, .635), "veneer", "z", .007, skip="+y"); M.box((0, -.018, k * .29), (.525, .06, .055), "veneer", "x", .007, skip="+y-x+x")
    n = M.name; M.to("mv.hatch", (x - .26, y - .012, z)); [M.box((k * .1295, -.004, 0), (.1275, .022, .52), "planks", "z", .005, v=.15) for k in (-1.5, -.5, .5, 1.5)]; [M.box((0, -.020, k * .17), (.50, .014, .045), "iron", "x", .003, C=.6) for k in (-1, 1)]; M.tube([(.17, -.02, -.05), (.17, -.052, -.045), (.17, -.052, .045), (.17, -.02, .05)], .007, "iron", 6, C=.8); M.to(n); M.pop(); M.hue = (.6, .56, .52)
    for k in (-1, 1): M.tube([(x + k * .17, .01, -Z + .085), (x + k * .17, 1.98, -Z + .085), (x + k * .17, 2.06, -Z + .06), (x + k * .17, 2.07, -Z + .02)], .014, "iron", 7, smooth=1)
    for y in np.arange(.28, 2.0, .285): M.tube([(x - .17, y, -Z + .085), (x + .17, y, -Z + .085)], .0115, "iron", 6, cap=False, C=1.3)
    for k in (-1, 1):
        for y in (.18, 1.5): M.tube([(x + k * .17, y, -Z + .085), (x + k * .17, y, -Z + .01)], .009, "iron", 5, cap=False)
    M.hue = (1, 1, 1)
def runner(M):
    """Половик в проходе: вытерт посередине, край загнулся."""
    nz = 34; z = np.linspace(-3.3, 3.55, nz + 1); x = np.linspace(-.235, .235, 7); P = np.zeros((nz + 1, 7, 3)); C = np.zeros((nz + 1, 7))
    for i, a in enumerate(z):
        sh = .012 * np.sin(a * 1.3) + .006 * np.sin(a * 3.1 + 1); w = .004 * max(0, np.sin(a * 5.2 + 2) - .55)
        for j, b in enumerate(x): P[i, j] = (b + sh, .007 + w * 3 + (.012 * max(0, abs(b) / .235 - .8) * 5 * (a > 3.2)) + R.normal(0, .0007), a); C[i, j] = (.80 + .5 * np.exp(-(b / .11) ** 2)) * (1.45 if abs(abs(b) - .157) < .02 else 1) + R.normal(0, .04)
    L = np.r_[0, np.cumsum(np.diff(x))]; M.hue = (.95, .50, .38); M.lm = 1.3; M.grid(P, np.array([[(q, a) for q in L] for a in z]), "cloth", C=C); M.lm = 1.; M.hue = (1, 1, 1)
def plates(M):
    """Бляшки на торцах скамей. Белая эмаль двоилась в окне бледными «лепестками», поэтому doors.mjs делает из них латунные гвозди."""
    for s, zs in ((-1, (2.8, 1.4, 0, -1.4)), (1, (2.8, 1.4, 0, -1.4, -2.8))):
        for z in zs: M.hue = (.95, .92, .82); M.push((s * .2825, .98, z), (0, 0, s * np.pi / 2)); M.lathe([(.027, 0), (.024, .003), (0, .0042)], "enamel", n=12); M.pop(); M.hue = (1, 1, 1)
def shell(M, wz=WZ, door=None):
    """Глухой кузов на время рендера и запекания, в игру не идёт: иначе улица светит сквозь щели. door — (z0, z1, высота) проёма в бортах."""
    n = M.name; M.to("tmp.shell"); T = .11; D = [door[:2]] if door else []; W = [(w - W2 - .01, w + W2 + .01) for w in wz]; top = door[2] if door else 1.9
    for s in (-1, 1):
        for y0, y1, g in ((-.1, WY0 - .02, D), (WY0 - .05, WY1 + .05, W + D), (WY1 + .03, top, D), (top, 2.4, [])):
            e = [-Z - T, *(v for q in sorted(g) for v in q), Z + T]; [M.box((s * (X + T), (y0 + y1) / 2, (a + b) / 2), (.02, y1 - y0, b - a), "planks", b=0, j=0) for a, b in zip(e[::2], e[1::2])]
        for k in (-1, 1): M.box((k * .77, 1.15, s * (Z + .075)), (.80, 2.6, .02), "planks", b=0, j=0)
        M.box((0, 2.2, s * (Z + .075)), (.80, .48, .02), "planks", b=0, j=0)
    M.box((0, 2.44, 0), (2.6, .02, 2 * Z + .3), "planks", b=0, j=0); M.box((0, -.05, 0), (2.6, .02, 2 * Z + .3), "planks", b=0, j=0); M.to(n)
def build():
    M = Mesh(); LAMPS.clear(); M.push((0, FL, 0)); T = [0]; cnt = lambda n: (print("  ", n, M.tris() - T[0]), T.__setitem__(0, M.tris()))
    for s in (1, -1): side(M, s)
    cnt('борта'); ceiling(M); floor(M); cnt('потолок и пол')
    for sz in (1, -1): endwall(M, sz); door(M, sz)
    cnt('торцы')
    for z, f, b in ((4.2, 0, 1), (2.8, 1, 1), (1.4, 1, 1), (0, 1, 1), (-1.4, 0, 1)): bench(M, -1, z - (.03 if z > 4 else 0), f, b)
    for z, f, b in ((2.8, 0, 1), (1.4, 1, 1), (0, 1, 1), (-1.4, 1, 1), (-2.8, 1, 0)): bench(M, 1, z, f, b)
    cnt('скамьи'); net(M, -1, -1.4, 4.26); net(M, 1, -2.8, 2.8)
    cnt('полки')
    for s, z, on in ((-1, 2.8, 1), (1, 2.8, 1), (1, 0, 1), (-1, 0, 0), (-1, -2.8, 1)): sconce(M, s, z, on)
    for z in (2.1, -2.1): ceiling_lamp(M, z)
    cnt('лампы'); hooks(M, -1, 1.4); hooks(M, 1, 1.4); hooks(M, -1, -1.4); hooks(M, 1, -1.4); wiring(M); scheme(M); hatch(M); runner(M); plates(M); cnt('мелочь')
    for s, z in ((-1, 2.1), (1, 2.1), (-1, .7), (1, -.7)): table(M, s, z)
    stove(M, .80, 3.80); cnt('столики и печка'); shell(M); M.pop(); return M
