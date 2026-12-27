"""Предметы у пути: python assets/models/src/cars/track.py export|shot semaphore [switch …]
Ноль — на земле, у подножия. Рельсы идут вдоль z, поезд едет к +z, значит, лицо предмета смотрит к −z. Подвижное — mv.*, углы в json."""
import sys, os, numpy as np, bpy
from kit import bl
from wagon import look
from wagon.geo import Mesh, R, rot
from cars.ext import rivets
MV = {}
WOOD, IRON, RUSTY, BLACK, RED, WHITE = (.62, .54, .46), (.62, .54, .48), (.8, .7, .62), (.13, .125, .12), (.50, .055, .035), (.86, .84, .76)
def bolt(M, p, n=(0, 0, -1), r=.014): rivets(M, [p], n, r, "iron")
def semaphore(M):
    """Семафор узкоколейки: деревянная мачта в стальном башмаке, крыло на оси, два стекла, фонарь за ними, лесенка, тяга к рычагу у земли."""
    H = 5.35; Y = 4.72; M.to("static")
    M.hue = (.55, .53, .5); M.box((0, .02, 0), (.62, .30, .62), "planks", "x", .02, C=.55)                                     # шпальная клетка
    M.hue = IRON
    for s in (-1, 1): M.box((s * .108, .52, 0), (.014, .86, .13), "rust", "y", .003); [bolt(M, (s * .116, y, 0), (s, 0, 0), .017) for y in (.25, .5, .85)]
    M.hue = WOOD; n = 7; ys = np.linspace(.12, H, n + 1)
    a = np.linspace(0, 2 * np.pi, 9)[:-1] + np.pi / 8; P = np.array([[(np.interp(y, [0, H], [.104, .070]) * np.sign(np.cos(q)) * min(1, abs(np.cos(q)) * 1.25), y, np.interp(y, [0, H], [.104, .070]) * np.sign(np.sin(q)) * min(1, abs(np.sin(q)) * 1.25)) for y in ys] for q in np.r_[a, a[0]]])
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, 0], axis=0), axis=1))]; M.grid(P, np.array([[(v, y) for y in ys] for v in u]), "planks", C=np.array([[.75 + .3 * min(1, y / 1.5) for y in ys]] * 9), flip=False)
    M.hue = BLACK; M.lathe([(.10, 0), (.10, .02), (.075, .05), (.03, .09), (.022, .12), (.04, .15), (.043, .175), (.028, .205), (0, .215)], "paint", (0, H - .01, 0), 12)
    M.hue = IRON
    for y in (1.6, 3.1, 4.2): w = float(np.interp(y, [0, H], [.104, .070])) * 2 + .012; M.box((0, y, 0), (w, .05, w), "rust", "x", .004)
    # лесенка сзади
    for s in (-1, 1): M.tube([(s * .15, .1, .30), (s * .15, 3.0, .22), (s * .13, 4.35, .17)], .011, "iron", 5)
    for y in np.arange(.45, 4.3, .30): z = float(np.interp(y, [.1, 3, 4.35], [.30, .22, .17])); M.tube([(-.15, y, z), (.15, y, z)], .008, "iron", 5, cap=False)
    for y in (1.6, 3.1, 4.2): z = float(np.interp(y, [.1, 3, 4.35], [.30, .22, .17])); [M.tube([(s * .15, y, z), (s * .06, y, .06)], .008, "iron", 4, cap=False) for s in (-1, 1)]
    # ось крыла и подшипник
    zf = -.088; M.push((0, Y, 0), (-np.pi / 2, 0, 0)); M.hue = BLACK; M.lathe([(.060, .066), (.060, .085), (.040, .095), (.018, .10), (.018, .185), (0, .187)], "iron", n=12, C=1.6); M.pop()
    # фонарь: жестяная коробка с трубой, стоит на кронштейне за красным стеклом
    lx = -.255; M.hue = IRON; M.box((lx / 2 - .02, Y - .115, -.03), (abs(lx) + .06, .02, .05), "iron", "x", .003); M.tube([(-.05, Y - .36, -.05), (lx + .02, Y - .125, -.03)], .010, "iron", 5)
    M.hue = BLACK; M.box((lx, Y, -.02), (.15, .20, .15), "paint", "y", .008); M.lathe([(.10, 0), (.10, .008), (.045, .045), (.040, .085), (.055, .09), (.052, .10), (0, .115)], "paint", (lx, Y + .10, -.02), 12)
    M.push((lx, Y, -.095), (-np.pi / 2, 0, 0)); M.lathe([(.066, 0), (.066, .026), (.058, .026), (.056, .004), (0, .004)], "iron", n=16, C=.8); M.pop()
    # крыло: отбортованная жесть, белая полоса у конца, круг на конце; слева оправа с двумя стёклами
    MV["arm"] = {"axis": "z", "from": 0, "to": .785}; M.to("mv.arm", (0, Y, zf - .06)); M.push((0, Y, zf - .06)); z0 = 0.
    for x0, x1, h in ((.05, .72, RED), (.72, .86, WHITE), (.86, .98, RED)): M.hue = h; M.box(((x0 + x1) / 2, 0, z0), (x1 - x0, .19, .006), "paint", "x", 0, skip="-x+x", j=0)
    for x0, x1, h in ((.05, .72, RED), (.72, .86, WHITE), (.86, 1.0, RED)): M.hue = h; [M.box(((x0 + x1) / 2, s * .092, z0), (x1 - x0, .010, .024), "paint", "x", .002, skip="-x+x", j=0) for s in (-1, 1)]
    M.push((1.09, 0, z0), (-np.pi / 2, 0, 0)); M.hue = RED; M.lathe([(0, -.003), (.150, -.003), (.152, -.012), (.160, -.012), (.160, .012), (.152, .012), (.150, .003), (0, .003)], "paint", n=22); M.hue = WHITE; M.lathe([(.086, .0042), (0, .0044)], "paint", n=18); M.pop()
    M.hue = BLACK; M.push((0, 0, z0), (-np.pi / 2, 0, 0)); M.lathe([(0, -.016), (.055, -.016), (.055, .016), (.03, .022), (0, .024)], "iron", n=12, C=1.5); M.pop(); M.box((.12, 0, z0 - .010), (.20, .055, .012), "iron", "x", .003, C=1.4)
    for i, t in enumerate((np.pi, np.pi * .75)):
        c = np.array([.255 * np.cos(t), .255 * np.sin(t), z0]); M.hue = BLACK; M.push(tuple(c), (-np.pi / 2, 0, 0)); M.lathe([(.062, -.010), (.076, -.010), (.076, .010), (.062, .010), (.062, -.010)], "iron", n=18, C=1.4, sharp=.9); M.pop(); d = c / .255; M.tube([tuple(d * .045), tuple(d * .185)], .012, "iron", 5, C=1.4)
        M.hue = (.16, .012, .008) if not i else (.008, .10, .05); M.push(tuple(c), (-np.pi / 2, 0, 0)); M.lathe([(.063, -.002), (.05, .004), (0, .008)], "enamel", n=16); M.lathe([(0, -.006), (.063, -.004)], "enamel", n=16); M.pop()
    M.pop()
    # свет в стекле: игра показывает один из двух; если показаны оба, впереди красный
    for i, g in enumerate(("green", "red")): M.to("glow." + g); M.push((lx, Y, zf - .06 - .009 - .003 * i), (-np.pi / 2, 0, 0)); M.lathe([(.056, 0), (.04, .005), (0, .008)], "bulb", n=16); M.pop()
    # тяга вниз и рычаг с противовесом
    M.to("static"); M.hue = IRON; M.tube([(.055, Y - .03, -.112), (.085, 2.9, -.13), (.115, 1.02, -.125)], .0065, "iron", 5); [M.tube([(.0, y, -.07), (x, y, -.135)], .009, "iron", 4) for y, x in ((3.4, .078), (2.0, .10))]
    M.box((.115, .92, -.115), (.030, .30, .022), "iron", "y", .004); M.push((0, .84, -.125), (0, 0, -.14)); M.box((.16, 0, 0), (.62, .035, .016), "iron", "x", .003); M.push((.40, 0, 0), (-np.pi / 2, 0, 0)); M.lathe([(0, -.035), (.085, -.035), (.095, -.026), (.095, .026), (.085, .035), (0, .035)], "boiler", n=16, C=1.8); M.pop(); M.pop(); M.push((0, .84, 0), (-np.pi / 2, 0, 0)); M.lathe([(.03, .09), (.03, .145), (0, .148)], "iron", n=8); M.pop()
    M.hue = (.80, .77, .66); M.box((0, 1.98, -.108), (.17, .23, .006), "enamel", "y", .001); M.hue = (.06, .06, .06); [M.box((x, 1.98, -.1125), (.022, .13, .002), "enamel", "y", 0, j=0) for x in (-.03, .035)]; M.hue = IRON; [bolt(M, (s * .07, 1.98 + k * .10, -.111), r=.006) for s in (-1, 1) for k in (-1, 1)]; M.hue = (1, 1, 1)
def wheel(M, r, mat="iron", spokes=4, t=.011):
    """Штурвал в плоскости xz вокруг нуля."""
    M.tube([(r * np.sin(q), 0, r * np.cos(q)) for q in np.linspace(0, 2 * np.pi, 19)], t, mat, 6, cap=False); M.lathe([(0, -.02), (.028, -.02), (.028, .02), (0, .02)], mat, n=8)
    for q in range(spokes): a = q * 2 * np.pi / spokes + .3; M.tube([(.02 * np.sin(a), 0, .02 * np.cos(a)), (r * np.sin(a), 0, r * np.cos(a))], t * .7, mat, 4, cap=False)
def switch(M):
    """Стрелочный станок: чугунная тумба на двух брусьях, рычаг с противовесом, фонарь на вертушке. Путь со стороны −x."""
    M.to("static"); M.hue = (.55, .53, .5)
    for z in (-.24, .24): M.box((-.35, .03, z), (1.75, .16, .20), "planks", "x", .012, C=.6)
    M.hue = RUSTY; M.box((0, .125, 0), (.46, .03, .62), "rust", "z", .006); [bolt(M, (x, .14, z), (0, 1, 0), .02) for x in (-.18, .18) for z in (-.25, .25)]
    M.hue = BLACK
    for z in (-.085, .085): M.box((0, .27, z), (.20, .27, .035), "boiler", "y", .010, C=1.7)
    M.push((0, .33, 0), (np.pi / 2, 0, 0)); M.lathe([(0, -.13), (.042, -.13), (.042, .13), (0, .13)], "iron", n=12, C=1.5); M.pop()
    M.hue = IRON; M.box((-.62, .16, 0), (1.10, .022, .05), "iron", "x", .004); M.box((-.03, .22, 0), (.04, .16, .03), "iron", "y", .004); M.lathe([(0, 0), (.03, 0), (.03, .03), (0, .034)], "iron", (-1.12, .165, 0), 8)
    # стойка фонаря
    M.tube([(.13, .14, .20), (.13, 1.02, .20)], .017, "iron", 7); M.lathe([(.05, 0), (.05, .012), (.026, .03), (.022, .10)], "iron", (.13, .14, .20), 10); M.tube([(0, .30, .13), (.13, .36, .20)], .010, "iron", 5)
    MV["lever"] = {"axis": "z", "from": .95, "to": -.95}; M.to("mv.lever", (0, .33, 0)); M.push((0, .33, 0)); M.hue = IRON; M.tube([(0, 0, 0), (0, .62, 0), (.0, .98, 0)], [.019, .015, .013], "iron", 8); M.tube([(0, .80, 0), (0, .99, 0)], .019, "steel", 8); M.lathe([(0, -.05), (.05, -.05), (.05, .05), (0, .05)], "iron", (0, .0, 0), 10, (np.pi / 2, 0, 0))
    M.push((0, .50, 0), (np.pi / 2, 0, 0)); M.hue = RED; M.lathe([(0, -.05), (.125, -.05), (.138, -.036), (.138, 0)], "paint", n=20); M.hue = WHITE; M.lathe([(.138, 0), (.138, .036), (.125, .05), (0, .05)], "paint", n=20); M.pop(); M.pop()
    MV["lamp"] = {"axis": "y", "from": 0, "to": 1.571}; M.to("mv.lamp", (.13, 1.02, .20)); M.push((.13, 1.02, .20)); M.hue = BLACK; M.box((0, .13, 0), (.19, .24, .19), "paint", "y", .008); M.lathe([(.135, .25), (.135, .26), (.06, .31), (.05, .35), (.068, .355), (.065, .37), (0, .39)], "paint", n=12); M.lathe([(0, -.005), (.03, -.005), (.03, .012), (0, .012)], "iron", n=8)
    for q in range(4): a = q * np.pi / 2; M.push((0, .13, 0), (0, a, 0)); M.push((0, 0, .096), (np.pi / 2, 0, 0)); M.lathe([(.072, 0), (.072, .014), (.062, .014), (.060, .002)], "iron", n=14, C=1.4); M.pop(); M.pop()
    M.to("glow.lamp")
    for q in range(4): a = q * np.pi / 2; M.push((0, .13, 0), (0, a, 0)); M.push((0, 0, .098), (np.pi / 2, 0, 0)); M.lathe([(.060, 0), (.04, .004), (0, .006)], "bulb", n=12); M.pop(); M.pop()
    M.pop(); M.hue = (1, 1, 1)
def watertower(M):
    """Гідроколонка: чугунная колонна с каннелюрами, поворотный хобот с кожаным рукавом, вентиль, решётка стока."""
    M.to("static"); M.hue = (.62, .6, .56); M.box((0, .04, 0), (1.15, .18, 1.15), "enamel", "x", .02, C=.55); M.hue = (.20, .22, .19)
    M.lathe([(.30, .13), (.30, .18), (.27, .20), (.24, .24), (.235, .62), (.26, .65), (.26, .69), (.20, .73), (.155, .80)], "paint", n=20)
    a = np.linspace(0, 2 * np.pi, 33); yy = [.80, 1.4, 2.2, 2.9]; q = lambda t, i: (.152 - .010 * i / 3) * (1 - .10 * (i % 2)); P = np.array([[((.152 - .026 * (y - .8) / 2.1) * (1 - .11 * (k % 2)) * np.sin(t), y, (.152 - .026 * (y - .8) / 2.1) * (1 - .11 * (k % 2)) * np.cos(t)) for y in yy] for k, t in enumerate(a)]); M.grid(P, np.array([[(t * .15, y) for y in yy] for t in a]), "paint", closeu=False)
    M.lathe([(.125, 2.88), (.165, 2.92), (.17, 2.96), (.135, 3.0), (.13, 3.06), (.19, 3.075), (.19, 3.115), (.13, 3.12)], "paint", n=20); [bolt(M, (.162 * np.sin(t), 3.115, .162 * np.cos(t)), (0, 1, 0), .017) for t in np.arange(8) * np.pi / 4]; [bolt(M, (.286 * np.sin(t), .191, .286 * np.cos(t)), (0, 1, 0), .026) for t in np.arange(8) * np.pi / 4]
    # вентиль на боку
    M.hue = BLACK; M.push((.0, 1.12, -.15), (-np.pi / 2, 0, 0)); M.lathe([(.075, -.03), (.075, .05), (.09, .055), (.09, .075), (.045, .085), (.03, .16), (.014, .165), (.014, .25), (0, .25)], "boiler", n=12, C=1.7); M.hue = RED; M.push((0, .235, 0)); wheel(M, .16, "paint", 5, .012); M.pop(); M.pop()
    M.hue = IRON; [M.box((-.75 + .0, .02, z), (.55, .03, .025), "rust", "x", .003) for z in np.linspace(-.25, .25, 9)]; [M.box((-.75 + k * .27, .015, 0), (.03, .05, .56), "rust", "z", .003) for k in (-1, 1)]
    MV["spout"] = {"axis": "y", "from": 0, "to": 1.571}; M.to("mv.spout", (0, 3.12, 0)); M.push((0, 3.12, 0)); M.hue = (.20, .22, .19); M.lathe([(.185, 0), (.185, .035), (.13, .04), (.125, .16), (.11, .24), (.06, .30), (.02, .32), (.03, .35), (.03, .38), (0, .40)], "paint", n=20)
    M.tube([(0, .14, .05), (0, .16, .5), (0, .18, 1.6), (0, .17, 1.95), (0, .08, 2.12), (0, -.08, 2.16)], [.092, .085, .078, .076, .078, .082], "paint", 14, smooth=2)
    for z in (.22, 1.15): M.push((0, .15 + z * .018, z), (np.pi / 2, 0, 0)); M.lathe([(.08, -.022), (.125, -.022), (.125, .022), (.08, .022)], "paint", n=14); M.pop()
    M.hue = IRON; M.tube([(0, .36, 0), (0, .24, 1.62)], .009, "iron", 5); M.box((0, .245, 1.62), (.03, .06, .05), "iron", "y", .004); M.lathe([(.088, -.10), (.098, -.095), (.098, -.05), (.088, -.045)], "iron", (0, 0, 2.16), 14)
    M.hue = (.42, .36, .32); L = np.linspace(0, 1, 7); t = np.linspace(0, 2 * np.pi, 15); P = np.array([[((.088 + .012 * v + .010 * np.sin(k * 2.4 + v * 5) * v) * np.sin(b), -.07 - .75 * v, 2.16 + (.088 + .012 * v + .010 * np.sin(k * 2.4 + v * 5) * v) * np.cos(b) - .05 * v * v) for v in L] for k, b in enumerate(t)]); P[-1] = P[0]; M.grid(P, np.array([[(b * .09, v * .75) for v in L] for b in t]), "leather", flip=True); Q = P.copy(); Q[..., 0] *= .96; Q[..., 2] = 2.16 + (Q[..., 2] - 2.16) * .96; M.grid(Q, np.array([[(b * .09, v * .75) for v in L] for b in t]), "leather", C=np.full(P.shape[:2], .4))
    M.pop(); M.to("static"); M.hue = (1, 1, 1)
GW, GH, GUP, GP = 3.50, 2.75, 4.35, 1.98
def gate(M):
    """Подъёмные ворота лесопилки: портал из бруса, полотно ходит вверх по швеллерам, трос петлёй через блоки. Ноль — на оси пути, на головке рельса."""
    M.to("static"); M.hue = WOOD; top = 7.55
    for s in (-1, 1):
        M.box((s * GP, top / 2 - .25, 0), (.27, top + .5, .27), "planks", "y", .014, C=.95); M.box((s * (GP + .02), -.1, 0), (.62, .5, .62), "enamel", "y", .03, C=.45); M.push((s * (GP + .62), 1.75, 0), (0, 0, s * .30)); M.box((0, 0, 0), (.17, 4.1, .17), "planks", "y", .010, C=.85); M.pop()
        M.push((s * (GP - .55), top - .52, 0), (0, 0, s * .80)); M.box((0, 0, 0), (.12, 1.35, .14), "planks", "y", .008, C=.9); M.pop()
        M.hue = RUSTY; M.box((s * (GP - .150), top / 2 - .1, 0), (.022, top - .3, .16), "rust", "y", .003); [M.box((s * (GP - .185), top / 2 - .1, z), (.07, top - .3, .014), "rust", "y", .002) for z in (-.075, .075)]
        for y in (.5, 2.4, 4.4, 6.3): M.box((s * GP, y, 0), (.292, .06, .292), "rust", "x", .004); bolt(M, (s * GP, y, -.146), (0, 0, -1), .022)
        # блок и трос петлёй
        M.hue = BLACK; c = (s * (GP - .42), top - .32, -.17); M.push(c, (np.pi / 2, 0, 0)); M.lathe([(0, -.03), (.16, -.03), (.165, -.022), (.135, -.006), (.135, .006), (.165, .022), (.16, .03), (0, .03)], "iron", n=18, C=1.5); M.pop(); M.hue = IRON; [M.box((c[0], c[1] + .10, c[2] + k * .045), (.05, .42, .012), "iron", "y", .003) for k in (-1, 1)]
        M.hue = (.40, .36, .33); M.tube([(c[0] - s * .135, c[1], c[2]), (c[0] - s * .135, .2, c[2])], .010, "iron", 5); M.tube([(c[0] + s * .135, c[1], c[2]), (s * (GP - .10), 1.3, -.20), (s * (GP - .10), .3, -.20)], .010, "iron", 5); M.hue = WOOD
    M.box((0, top, 0), (2 * GP + .9, .30, .29), "planks", "x", .014); M.box((0, top - .47, .0), (2 * GP - .2, .18, .15), "planks", "x", .010, C=.9); M.hue = (.2, .19, .18); M.box((0, top + .20, 0), (2 * GP + 1.2, .035, .72), "paint", "x", .004, r=(.10, 0, 0))
    # красный фонарь над путём
    M.hue = BLACK; y = top - .82; M.tube([(0, top - .55, -.05), (0, y + .16, -.05)], .010, "iron", 5); M.box((0, y, -.05), (.17, .22, .15), "paint", "y", .008); M.lathe([(.11, 0), (.11, .01), (.05, .05), (0, .06)], "paint", (0, y + .11, -.05), 12); M.push((0, y, -.125), (-np.pi / 2, 0, 0)); M.lathe([(.075, 0), (.075, .03), (.064, .03), (.062, .004)], "iron", n=16, C=1.3); M.pop(); M.to("glow.red"); M.push((0, y, -.130), (-np.pi / 2, 0, 0)); M.lathe([(.063, 0), (.04, .007), (0, .010)], "bulb", n=16); M.pop()
    MV["gate"] = {"slide": [0, GUP, 0]}; M.to("mv.gate", (0, .06, 0)); n = 16; w = GW / n
    for i in range(n): M.hue = (.70, .62, .52); h = GH + R.normal(0, .012); M.box((-GW / 2 + (i + .5) * w, .06 + h / 2, -.012), (w - .006, h, .032), "planks", "y", .005, v=.17)
    M.hue = (.56, .48, .40)
    for y in (.28, 1.45, 2.55): M.box((0, y, .032), (GW - .06, .17, .052), "planks", "x", .008)
    for y0, y1, s in ((.36, 1.37, 1), (1.53, 2.47, -1)):
        for k in (-1, 1): L = float(np.hypot(y1 - y0, GW / 2 - .15)); M.box((k * GW / 4, (y0 + y1) / 2, .030), (L, .13, .044), "planks", "x", .006, r=(0, 0, k * s * np.arctan2(y1 - y0, GW / 2 - .15)))
    M.hue = RUSTY
    for y in (.28, 1.45, 2.55):
        for s in (-1, 1): M.box((s * (GW / 2 - .36), y, -.033), (.72, .06, .009), "rust", "x", .002); [bolt(M, (s * (GW / 2 - x), y, -.037), r=.015) for x in (.08, .32, .60)]
    for s in (-1, 1): M.box((s * (GP - .555), 2.72, -.09), (.07, .16, .16), "iron", "y", .006); M.box((s * (GP - .555), 2.80, -.17), (.05, .09, .05), "iron", "y", .006, C=1.2)
    M.push((0, 1.86, -.036), (-np.pi / 2, 0, 0)); M.hue = WHITE; M.lathe([(.34, 0), (.34, .006), (.27, .0065)], "paint", n=28); M.hue = RED; M.lathe([(.27, .0065), (0, .0067)], "paint", n=28); M.pop(); M.hue = WHITE; M.box((0, 1.86, -.045), (.46, .10, .003), "paint", "x", 0, j=0); M.to("static"); M.hue = (1, 1, 1)
def winch(M):
    """Лебёдка ворот: две щеки, барабан с тросом, зубчатая пара, храповик. Рукоять отдельно, mv.crank: до ремонта её прячет игра."""
    M.to("static"); M.hue = (.55, .53, .5); [M.box((0, .03, z), (1.0, .16, .20), "planks", "x", .012, C=.6) for z in (-.30, .30)]; M.hue = BLACK
    for s in (-1, 1):
        M.push((0, 0, s * .30)); [M.box((k * .17, .47, 0), (.055, .78, .03), "boiler", "y", .006, r=(0, 0, k * .28), C=1.8) for k in (-1, 1)]; M.box((0, .84, 0), (.17, .15, .036), "boiler", "x", .010, C=1.8); M.box((0, .30, 0), (.42, .05, .028), "boiler", "x", .005, C=1.7); M.box((0, .125, 0), (.70, .025, .12), "boiler", "x", .005, C=1.6); [bolt(M, (k * .29, .14, 0), (0, 1, 0), .018) for k in (-1, 1)]; M.pop()
    M.push((0, .55, 0), (np.pi / 2, 0, 0)); M.hue = IRON; M.lathe([(0, -.36), (.028, -.36), (.028, .36), (0, .36)], "steel", n=10); M.lathe([(.03, -.255), (.19, -.25), (.19, -.235), (.11, -.23), (.11, .19), (.19, .195), (.19, .21), (.03, .215)], "iron", n=20, C=1.1); M.pop(); M.hue = (.40, .36, .33); a = np.linspace(0, 2 * np.pi * 9, 118); M.tube([(.121 * np.cos(t), .55 + .121 * np.sin(t), -.20 + .30 * t / a[-1]) for t in a], .0105, "iron", 4, cap=False); M.tube([(-.121, .55, -.20), (-.60, .60, -.20), (-1.6, .72, -.20)], .010, "iron", 5)
    def gear(c, r, n, t=.032):
        M.push(c, (np.pi / 2, 0, 0)); M.lathe([(0, -t / 2), (r, -t / 2), (r, t / 2), (0, t / 2)], "iron", n=max(14, n // 2), C=1.2); M.pop(); [M.box((c[0] + (r + .010) * np.cos(q), c[1] + (r + .010) * np.sin(q), c[2]), (.026, .017, t), "iron", "z", 0, r=(0, 0, q), C=1.1, j=0) for q in np.arange(n) * 2 * np.pi / n]
    M.hue = IRON; gear((0, .55, .255), .215, 30); M.hue = BLACK; gear((.0, .84, .255), .058, 9, .036); M.push((0, .84, 0), (np.pi / 2, 0, 0)); M.lathe([(0, -.40), (.022, -.40), (.022, .36), (0, .36)], "steel", n=8, C=1.2); M.pop(); M.box((0, .84, -.385), (.034, .034, .07), "steel", "z", .002); M.hue = RUSTY; M.box((.13, .80, .285), (.20, .028, .014), "iron", "x", .003, r=(0, 0, -.5))
    MV["crank"] = {"axis": "z", "from": 0, "to": -12.566}; M.to("mv.crank", (0, .84, -.40)); M.push((0, .84, -.40)); handle(M); M.pop(); M.to("static"); M.hue = (1, 1, 1)
def handle(M, whole=True):
    """Рукоять лебёдки: ступица, плечо вниз, палец с деревянной ручкой. Ноль — в ступице. Обломок: плечо лопнуло на середине, ручки нет."""
    M.hue = IRON; M.lathe([(0, -.03), (.040, -.03), (.040, .03), (0, .03)], "iron", n=10, r=(np.pi / 2, 0, 0))
    if whole: M.box((0, -.17, -.005), (.040, .36, .020), "steel", "y", .005); M.tube([(0, -.335, -.01), (0, -.335, -.21)], .010, "steel", 7); M.hue = (.85, .70, .52); M.lathe([(.013, .0), (.019, .02), (.021, .08), (.018, .13), (.012, .15)], "log", (0, -.335, -.045), 9, (-np.pi / 2, 0, 0)); return
    M.box((0, -.095, -.005), (.040, .19, .020), "steel", "y", .005); M.hue = (.95, .93, .9)                       # свежий излом светлее и рваный
    for x, h in ((-.0155, .016), (-.0052, .031), (.0052, .022), (.0155, .008)): M.box((x, -.185 - h / 2, -.005), (.0106, h + .01, .0185), "steel", "y", .0012, r=(0, 0, R.normal(0, .02)), j=0)
def held(M, whole):
    """В руке: ноль в хвате, плечо смотрит вперёд (−z) и чуть вверх."""
    M.to("static"); M.push((0, 0, 0), (-np.pi / 2 + .2, 0, 0)); M.push((0, .10 if not whole else .26, 0)); handle(M, whole); M.pop(); M.pop(); M.hue = (1, 1, 1)
def lever(M):
    """Рычаг-лебёдка стрелки (глава 4): станина на брусьях, зубчатый сектор, рукоять ходит в плоскости x–y, путь со стороны −x. Защёлка: whole — поднята, broken — упала в вырез и держит рукоять."""
    Y = .36; M.to("static"); M.hue = (.55, .53, .5)
    for z in (-.30, .30): M.box((-.30, .03, z), (1.9, .17, .22), "planks", "x", .012, C=.6)
    M.hue = RUSTY; M.box((0, .13, 0), (.86, .03, .74), "rust", "z", .006); [bolt(M, (x, .147, z), (0, 1, 0), .022) for x in (-.36, .36) for z in (-.30, .30)]
    M.hue = BLACK
    for z in (-.095, .095): M.box((0, .29, z), (.26, .30, .035), "boiler", "y", .010, C=1.7)
    M.push((0, Y, 0), (np.pi / 2, 0, 0)); M.lathe([(0, -.15), (.048, -.15), (.048, .15), (0, .15)], "iron", n=12, C=1.5); M.pop(); M.hue = IRON
    a = np.linspace(-1.02, 1.02, 14)                                                                      # сектор с зубьями по обе стороны рукояти
    for z in (-.06, .06):
        for q in (a[1:] + a[:-1]) / 2: M.box((np.sin(q) * .56, Y + np.cos(q) * .56, z), (.094, .055, .014), "iron", "x", .003, r=(0, 0, -q), C=1.2)
        for q in a: M.box((np.sin(q) * .594, Y + np.cos(q) * .594, z), (.030, .022, .014), "steel", "x", .002, r=(0, 0, -q))
        for q in (-.95, .95): M.tube([(np.sin(q) * .56, Y + np.cos(q) * .56, z), (np.sign(q) * .33, .14, z)], .013, "iron", 6)
    M.box((-.72, .175, 0), (1.25, .024, .06), "iron", "x", .004); M.lathe([(0, 0), (.034, 0), (.034, .034), (0, .038)], "iron", (-1.28, .18, 0), 8)
    MV["lever"] = {"axis": "z", "from": .86, "to": -.86}; M.to("mv.lever", (0, Y, 0)); M.push((0, Y, 0)); M.hue = IRON; M.box((0, .34, 0), (.055, .72, .026), "iron", "y", .006); M.tube([(0, .62, 0), (0, 1.34, 0)], .018, "iron", 8); M.tube([(0, 1.06, 0), (0, 1.35, 0)], .023, "steel", 9); M.lathe([(0, -.05), (.07, -.05), (.07, .05), (0, .05)], "iron", (0, 0, 0), 12, (np.pi / 2, 0, 0)); M.box((0, -.13, 0), (.05, .20, .03), "iron", "y", .004)
    M.push((0, .30, 0), (np.pi / 2, 0, 0)); 
    for z in (-1, 1):                                                                                     # старая краска: грязь пятнами, к кромке темнее и рыжее
        t = np.linspace(0, 2 * np.pi, 25); rr = (.0, .035, .062, .086, .104); P = np.array([[(np.cos(q) * r, z * (.045 if r < .1 else .040), np.sin(q) * r) for q in t] for r in rr]); C = np.array([[(.92, .90, .84, .66, .42)[k] * (1 + .22 * np.sin(np.cos(q) * r * 70 + 1) * np.sin(np.sin(q) * r * 55 + 2)) - .25 * max(0, np.sin(q * 3 + 1)) * (k == 3) for q in t] for k, r in enumerate(rr)]); M.hue = (.74, .64, .48); M.grid(P, P[..., [0, 2]], "paint", C=C, flip=z > 0)
    M.hue = (.70, .58, .50); M.lathe([(.104, -.040), (.112, -.03), (.112, .03), (.104, .040)], "rust", n=24); M.pop(); M.pop()
    q = .86; P = np.array([np.sin(q) * .56, Y + np.cos(q) * .56, 0]); H = P + [.13, .10, 0]                # защёлка у конца хода
    M.to("static"); M.hue = IRON; [M.tube([(H[0] - .02, H[1] - .16, z), tuple(H + [0, 0, z])], .012, "iron", 6) for z in (-.075, .075)]; M.tube([tuple(H + [0, 0, -.095]), tuple(H + [0, 0, .095])], .012, "steel", 7)
    for part, t in (("whole", -.35), ("broken", 1.93)):
        M.to(part); M.push(tuple(H), (0, 0, t)); M.hue = RED; M.box((0, .13, 0), (.050, .30, .085), "paint", "y", .006); M.box((-.045, .262, 0), (.07, .040, .085), "paint", "x", .005); M.hue = WHITE; M.box((0, .13, 0), (.052, .05, .087), "paint", "y", .004); M.hue = IRON; M.lathe([(0, -.05), (.032, -.05), (.032, .05), (0, .05)], "iron", (0, 0, 0), 9, (np.pi / 2, 0, 0)); M.pop()
    M.to("static"); M.hue = (1, 1, 1)
def arrow(M, w, L, z, mat="enamel", s=1):
    """Белая полоса с остриём вверх, лицом к −z (s=1) или к +z (s=−1)."""
    p = np.array([(-w / 2, -L / 2), (w / 2, -L / 2), (w / 2, L / 2 - w * .75), (0, L / 2), (-w / 2, L / 2 - w * .75)]); P = np.c_[p, np.full(5, z)]; F = [(0, 4, 3, 2, 1)] if s > 0 else [(0, 1, 2, 3, 4)]; M.add(mat, P, np.tile([0, 0, -float(s)], (5, 1)), F, p)
def disc(M, r, z, mat, s=1, n=28):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); P = np.c_[np.cos(a) * r, np.sin(a) * r, np.full(n, z)]; M.add(mat, P, np.tile([0, 0, -float(s)], (n, 1)), [tuple(range(n))[::-1] if s > 0 else tuple(range(n))], P[:, :2])
def pointer(M):
    """Указатель стрелки: белая стрела на столбе, на ней шесть огней, тоже стрелой. 0 — вверх, путь прямой, 1 — на 45° влево по ходу, тупик. Лицом к −z, навстречу поезду.
    Щита за стрелой нет нарочно: с 40 м туман в луче прожектора съедает белое на чёрном, остаются силуэт и огни."""
    C = 2.42; M.to("static"); M.hue = (.55, .53, .5); M.box((0, .03, 0), (.55, .16, .55), "planks", "x", .012, C=.6); M.hue = WOOD; M.box((0, 1.27, .09), (.12, 2.46, .12), "planks", "y", .010, C=.9); M.hue = IRON
    for y in (.30, 1.45, 2.36): M.box((0, y, .09), (.135, .05, .135), "rust", "x", .004); bolt(M, (0, y, .02), (0, 0, -1), .015)
    M.push((0, C, .0), (np.pi / 2, 0, 0)); M.lathe([(0, -.03), (.03, -.03), (.03, .10), (0, .10)], "iron", n=10); M.pop()
    MV["arm"] = {"axis": "z", "from": 0, "to": -.785}; M.to("mv.arm", (0, C, -.05)); M.push((0, C, -.05))
    p = [(-.13, -.68), (.13, -.68), (.13, .22), (.33, .22), (0, .70), (-.33, .22), (-.13, .22)]; up = lambda q: [(x * 1.6, y * 1.6 + .188) for x, y in q]; p = up(p); M.hue = (1, 1, .97)            # в 1,6 раза: на телефоне с 38 м видна сторона; поднята, чтобы низ был не ниже 1,5 м
    for z, k in ((-.018, 1), (.018, -1)): P = np.array([(x, y, z) for x, y in p]); F = [(0, 6, 2, 1), (3, 5, 4)]; F = F if k > 0 else [f[::-1] for f in F]; M.add("enamel", P, np.tile([0, 0, -float(k)], (7, 1)), F, P[:, :2], np.full(7, 1. if k > 0 else .5))
    for a, b in zip(p, p[1:] + p[:1]): M.quad((*b, -.018), (a[0] - b[0], a[1] - b[1], 0), (0, 0, .036), "enamel")
    L = up([(0, -.56), (0, -.24), (0, .08), (0, .50), (-.17, .29), (.17, .29)]); M.hue = BLACK
    for x, y in L: M.push((x, y, -.018), (-np.pi / 2, 0, 0)); M.lathe([(.129, 0), (.129, .06), (.113, .06), (.109, .012)], "paint", n=14); M.pop()
    M.pop(); M.to("glow.headlight", (0, C, -.05)); M.hue = (1, 1, 1); M.push((0, C, -.05))
    for x, y in L: M.push((x, y, -.026), (-np.pi / 2, 0, 0)); M.lathe([(.109, 0), (.081, .018), (0, .030)], "bulb", n=12); M.pop()
    M.pop(); M.to("static")
def repeater(M):
    """Повторитель в кабине, 0,18×0,15: лицом к +z (в данных yaw 3,14), спиной к стенке. Ноль — середина спинки. Стрелка как у указателя: 1 — влево для машиниста."""
    M.to("static"); M.hue = (.75, .70, .62); M.box((0, 0, .022), (.18, .15, .044), "boiler", "x", .007, C=1.3); M.push((0, 0, .046)); M.hue = (.30, .30, .30); disc(M, .062, 0, "bakelite", -1, 40); M.pop()
    M.hue = (1, 1, 1); M.push((0, 0, .044), (np.pi / 2, 0, 0)); M.lathe([(.070, 0), (.070, .010), (.064, .014), (.060, .010), (.060, .002)], "brass", n=40); M.pop()
    M.hue = IRON; [bolt(M, (x, y, .044), (0, 0, 1), .006) for x in (-.080, .080) for y in (-.065, .065)]; M.tube([(0, -.07, .02), (0, -.10, .016), (0, -.125, .004)], .007, "brass", 6)
    MV["arm"] = {"axis": "z", "from": 0, "to": .785}; M.to("mv.arm", (0, 0, .05)); M.hue = (1, 1, .97); arrow(M, .022, .104, .052, "enamel", -1); M.hue = (1, 1, 1); M.lathe([(.008, 0), (.007, .005), (0, .006)], "brass", (0, 0, .052), 9, (np.pi / 2, 0, 0)); M.to("static")
def cog(M, r, t, n, mat="iron", hub=.3):
    """Шестерня в плоскости xz вокруг нуля."""
    M.lathe([(r * hub * .5, -t * .7), (r * hub, -t * .7), (r * hub, -t * .3), (r * .78, -t * .3), (r * .78, -t / 2), (r, -t / 2), (r, t / 2), (r * .78, t / 2), (r * .78, t * .3), (r * hub, t * .3), (r * hub, t * .7), (r * hub * .5, t * .7), (r * hub * .5, -t * .7)], mat, n=max(16, n), sharp=.9)
    for q in np.arange(n) * 2 * np.pi / n: M.box((np.sin(q) * (r + .008), 0, np.cos(q) * (r + .008)), (r * 3 / n, t, .022), mat, "y", 0, r=(0, q, 0), j=0)
def scrap(M):
    """Куча лома по колено, радиус 0,45: whole — целая, broken — на полу остались два негодных обломка и ржавая крошка."""
    q = np.random.default_rng(41); a = np.linspace(0, 2 * np.pi, 27); rr = (0, .06, .12, .18, .24, .30, .35, .39); hh = (.22, .205, .175, .14, .10, .06, .03, -.01); j = q.uniform(-1, 1, (8, 26)); j = np.c_[j, j[:, :1]]
    M.to("whole"); M.hue = (.52, .42, .36); P = np.array([[(np.cos(t) * r * (1 + .09 * j[k, i]), hh[k] + .030 * j[k, i] * (0 < k < 7), np.sin(t) * r * (1 + .09 * j[k, i])) for i, t in enumerate(a)] for k, r in enumerate(rr)]); M.hue = (.29, .19, .14); M.grid(P, P[..., [0, 2]] * 2., "bark", C=np.array([[.55 + .45 * abs(v) for v in w] for w in j]), flat=True, flip=True)
    M.hue = RUSTY; M.push((.13, .27, .12), (.55, .3, -.35)); cog(M, .135, .045, 14); M.pop(); M.hue = IRON; M.push((-.24, .16, .20), (1.05, 0, .5)); cog(M, .095, .035, 11, "rust"); M.pop()
    for c, z, r, m, h in (((-.10, .27, -.05), (.34, .012, .22), (.35, .5, .42), "rust", RUSTY), ((.24, .17, -.17), (.30, .010, .26), (-.45, 1.1, -.30), "boiler", (.5, .46, .42)), ((-.27, .12, -.16), (.26, .014, .20), (.1, -.4, .62), "rust", RUSTY), ((.03, .16, .33), (.24, .010, .17), (.70, .2, .05), "rust", (.50, .46, .42)), ((.32, .10, .12), (.20, .016, .13), (.2, .8, -.6), "iron", IRON)): M.hue = h; M.box(c, z, m, "x", .003, r=r)
    for c, L, r in (((-.02, .33, .0), .62, (.15, .7, .38)), ((.10, .22, -.22), .50, (.05, -.5, -.22)), ((-.16, .18, .26), .44, (-.1, .25, .30))):        # уголок: две полки
        M.hue = RUSTY; M.push(c, r); M.box((0, 0, 0), (L, .006, .046), "rust", "x", .001); M.box((0, .021, -.020), (L, .042, .006), "rust", "x", .001); M.pop()
    M.hue = IRON; M.tube([(-.40, .04, .05), (-.20, .27, .10), (.02, .36, .14), (.22, .33, .20)], .019, "rust", 8); M.tube([(.38, .03, -.10), (.20, .26, -.06), (-.02, .38, -.12), (-.10, .43, -.10)], .013, "iron", 7)
    t = np.linspace(0, 5 * 2 * np.pi, 56); M.hue = (.50, .44, .40); M.push((.02, .20, -.32), (.25, .4, 1.25)); M.tube([(np.cos(k) * .042, k * .0066 - .10, np.sin(k) * .042) for k in t], .0085, "iron", 5); M.pop()                       # пружина
    def crumbs(n, R0, R1, y=0.):
        for _ in range(n): k, r = q.uniform(0, 6.283), q.uniform(R0, R1); M.hue = RUSTY; M.box((np.cos(k) * r, y + .008, np.sin(k) * r), tuple(q.uniform((.02, .008, .012), (.055, .016, .03))), "rust", "x", 0, r=(q.uniform(-.2, .2), q.uniform(0, 3), q.uniform(-.2, .2)), j=0)
    crumbs(12, .36, .46); [crumbs(7, R0, R0 + .06, y) for R0, y in ((.10, .185), (.18, .14), (.26, .085))]; M.to("broken"); crumbs(16, .05, .40); M.hue = RUSTY; M.tube([(-.30, .018, -.10), (-.12, .020, .02), (-.05, .045, .10), (.0, .11, .13)], .018, "rust", 8)
    M.push((.17, .022, -.08), (.10, .7, .06)); M.box((0, 0, 0), (.26, .010, .17), "rust", "x", .002); M.box((.115, .030, 0), (.05, .008, .168), "rust", "z", .001, r=(0, 0, .95)); M.pop(); M.hue = (1, 1, 1)
def locker(M):
    """Железный шкафчик 0,76×0,48×0,90, лицом к +z, верх плоский. whole — заперт; broken — дверца отогнута ломом и открыта, внутри пустые полки."""
    W, D, H, T = .76, .48, .90, .014; G = (.60, .64, .56); F = D / 2; M.to("static"); M.hue = G
    for x in (-1, 1): M.box((x * (W - T) / 2, H / 2 + .02, -.008), (T, H - .04, D - .016), "paint", "y", .003)
    M.box((0, H - T / 2, 0), (W + .012, T, D + .006), "paint", "x", .004); M.hue = (.42, .45, .40); M.box((0, H / 2, -D / 2 + .008), (W - T, H - .02, .010), "paint", "y", 0); M.box((0, .075, -.01), (W - 2 * T, T, D - .05), "paint", "x", 0)
    for y in (.345, .61): M.box((0, y, -.02), (W - 2 * T, .010, D - .08), "paint", "x", 0); M.box((0, y - .012, F - .062), (W - 2 * T, .030, .006), "paint", "x", 0)
    M.hue = G; M.box((0, .045, F - .012), (W - 2 * T, .05, T), "paint", "x", .003); M.box((0, H - .037, F - .012), (W - 2 * T, .046, T), "paint", "x", .003); [M.box((x * (W / 2 - .027), H / 2, F - .012), (.030, H - .12, T), "paint", "y", .003) for x in (-1, 1)]
    M.hue = BLACK; [M.box((x * (W / 2 - .035), .012, z), (.05, .024, .05), "iron", "x", .003) for x in (-1, 1) for z in (-F + .035, F - .035)]; M.hue = IRON; [M.tube([(-W / 2 + .034, y - .035, F + .004), (-W / 2 + .034, y + .035, F + .004)], .008, "iron", 7) for y in (.20, .72)]
    w, y0, y1 = .682, .078, .858; us, vs = np.linspace(0, 1, 8), np.linspace(0, 1, 11); th = .007
    def door(bend):
        """Начало у петель, полотно вдоль +x, лицо к +z. bend — на сколько лом вывернул край у замка."""
        off = lambda u, v: bend * u ** 2.2 * np.exp(-((v - .56) / .27) ** 2) - bend * .22 * u * np.sin(v * 7); P, U, C = [], [], []
        for v in np.r_[vs[0], vs, vs[-1]]:
            k = len(P); d = 0 if k in (0, len(vs) + 1) else th; row = [(u * w, y0 + v * (y1 - y0), off(u, v) + d) for u in us] + [(u * w, y0 + v * (y1 - y0), off(u, v) - d) for u in us[::-1]]; row.append(row[0]); P.append(row); U.append([(x + (.9 if i > 7 else 0), y) for i, (x, y, z) in enumerate(row)]); C.append([1. - .25 * (abs(v - .5) > .46) for _ in row])
        M.grid(np.array(P), np.array(U), "paint", C=np.array(C), flip=False)
        for v in (.80, .84, .88, .92): M.box((w / 2, y0 + v * (y1 - y0), th + .003 + off(.5, v)), (.24, .010, .010), "paint", "x", .002, r=(-.5, 0, 0), C=.75)                                    # жалюзи
        return off
    hx = -W / 2 + .039; M.to("whole"); M.hue = G; M.push((hx, 0, F + .003)); door(0.); M.hue = (.70, .66, .52); M.box((w * .5, .66, th + .001), (.15, .055, .003), "enamel", "x", 0); M.hue = IRON; M.box((w - .035, .50, th + .004), (.085, .032, .006), "iron", "x", .001); M.tube([(w - .12, .43, th), (w - .12, .43, th + .032), (w - .12, .57, th + .032), (w - .12, .57, th)], .007, "steel", 7)
    M.hue = (.50, .44, .36); M.box((w - .012, .462, th + .020), (.046, .044, .020), "brass", "y", .005); M.tube([(w - .026, .480, th + .020), (w - .026, .508, th + .020), (w + .002, .508, th + .020), (w + .002, .480, th + .020)], .0042, "steel", 6); M.pop()          # навесной замок
    M.to("broken"); M.hue = G; M.push((hx, 0, F + .003), (0, -1.92, .012)); f = door(.17); M.hue = (.70, .66, .52); M.box((w * .5, .66, th + .003 + f(.5, .74)), (.15, .055, .003), "enamel", "x", 0, r=(0, -.10, .12)); M.hue = IRON; M.tube([(w - .12, .43, f(.82, .45) + th), (w - .12, .43, f(.82, .45) + .04), (w - .12, .57, f(.82, .63) + .04), (w - .12, .57, f(.82, .63) + th)], .007, "steel", 7); M.pop()
    M.hue = IRON; M.box((W / 2 - .035, .50, F + .012), (.060, .032, .005), "iron", "x", .001, r=(0, -.9, .25)); M.hue = (.50, .44, .36); M.box((.20, .012, F + .17), (.046, .020, .044), "brass", "x", .005, r=(0, .7, 0)); M.hue = (1, 1, 1)
THINGS = {"scrap": (scrap, "train"), "locker": (locker, "train"), "lever": (lever, "train"), "pointer": (pointer, "train"), "repeater": (repeater, "train"), "semaphore": (semaphore, "train"), "switch": (switch, "train"), "watertower": (watertower, "train"), "gate": (gate, "train"), "winch": (winch, "train"), "crank": (lambda M: held(M, True), "train"), "crank_broken": (lambda M: held(M, False), "train")}
CAMS = {"scrap": [((.75, 1.0, 1.15), (0, .16, 0), 48)], "locker": [((.95, 1.35, 1.75), (0, .45, .1), 50)], "lever": [((1.6, 1.5, -2.0), (0, .75, 0), 52), ((1.35, 1.05, -.75), (.5, .75, 0), 45)], "pointer": [((.9, 1.8, -4.4), (0, 1.6, 0), 48)], "repeater": [((.10, .06, .42), (0, 0, .02), 40)],"semaphore": [((1.9, 1.7, -5.6), (.1, 2.9, 0), 58), ((1.1, 4.3, -1.7), (.15, 4.75, 0), 50), ((-1.6, 1.3, -1.5), (0, 1.1, 0), 55)],
        "switch": [((1.5, 1.35, -1.7), (-.15, .6, .05), 50)], "watertower": [((3.6, 1.7, -3.4), (.2, 1.9, .6), 58), ((1.5, 1.5, -1.6), (0, 1.0, 0), 50)], "gate": [((2.2, 1.7, -8.6), (0, 3.6, 0), 60), ((1.6, 1.9, -2.7), (.5, 1.7, 0), 55)], "winch": [((1.3, 1.45, -1.5), (0, .5, 0), 48)], "crank": [((.45, .35, .35), (0, .03, -.1), 40)], "crank_broken": [((.32, .28, .28), (0, .03, -.05), 40)]}
def clean(P, N, C): return C * (1 + .16 * np.sin(P @ np.array([31., 47, 39])) * np.sin(P @ np.array([-53., 21, 29])))[:, None]
def tint(P, N, C):
    """Земля брызжет снизу, сверху выцвело, подтёки пятнами."""
    n = np.sin(P @ np.array([5.1, 3.7, 4.3]) * 2) * np.sin(P @ np.array([-3.3, 6.1, 2.9]) * 2 + 1) * .5 + np.sin(P @ np.array([13., 9, 11])) * .25; return C * (np.interp(P[:, 1], [0, .15, .6, 1.5], [.45, .60, .86, 1]) * (1 + n * .16))[:, None]
def occlude(obs):
    """Затенение в цвет вершин: своей карты света у этих вещей нет."""
    s = bpy.context.scene; s.cycles.samples = 64; s.render.bake.target = "VERTEX_COLORS"; s.world.light_settings.distance = .6
    for o in obs:
        me = o.data; a = me.color_attributes.new("ao", "FLOAT_COLOR", "CORNER"); me.color_attributes.active_color = a; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type="AO")
        n = len(me.loops); v = np.empty(n * 4, np.float32); me.color_attributes["ao"].data.foreach_get("color", v); t = np.empty(n * 4, np.float32); me.color_attributes["tint"].data.foreach_get("color", t); t = t.reshape(-1, 4); t[:, :3] *= (.30 + .70 * np.clip(v.reshape(-1, 4)[:, :1], 0, 1)); me.color_attributes["tint"].data.foreach_set("color", t.ravel()); me.color_attributes.remove(me.color_attributes["ao"]); me.color_attributes.active_color = me.color_attributes["tint"]
def make(n):
    bl.reset(); look.MADE.clear(); MV.clear(); M = Mesh(); THINGS[n][0](M); print("треугольники:", n, M.tris(), {k: M.tris([k]) for k in M.o}); obs = M.build(look.mat, clean if n.startswith("crank") else tint)
    if n == "pointer": g, m = obs["glow.headlight"], obs["mv.arm"]; g.parent = m; g.location = (0, 0, 0)      # огоньки ходят вместе со стрелой
    return M, obs
def main(do, *names):
    if "set" in names: os.environ["SET"] = "1"; names = [n for n in names if n != "set"]
    for n in names or THINGS:
        M, obs = make(n)
        if do == "shot":
            from cars import scene
            for k, v in obs.items():
                if k in ("glow.red", "glow.green"): v.data.materials.clear(); v.data.materials.append(bl.emissive(k, (1, .05, .02) if "red" in k else (.1, .9, .4), 14))
            t = float(os.environ.get("SET", 0))
            for k, m in MV.items():
                if "axis" in m: ax = {"x": (0, 1), "y": (2, 1), "z": (1, -1)}[m["axis"]]; obs["mv." + k].rotation_euler[ax[0]] = ax[1] * (m["from"] + (m["to"] - m["from"]) * t)
            if t >= 1 and "broken" in obs: obs["whole"].hide_render = True
            w = bpy.context.scene.world.node_tree.nodes["Background"]; bl.box("tmp.ground", (40, .1, 40), (0, -.45 if n.startswith("crank") or n == "repeater" else -.05, 0), "gravel", 0); w.inputs[0].default_value = (.55, .62, .72, 1); w.inputs[1].default_value = .9; bl.area("sky.key", (5, 8, -7), (0, 2, 0), (4, 4), 2600, (1, .95, .88))
            if "broken" in obs and t < 1: obs["broken"].hide_render = True
            for i, (e, l, f) in enumerate(CAMS[n]): bl.shot(f"out/{n}-{i}{'-set' if t else ''}.png", e, l, f, (760, 900), 48)
        else:
            os.makedirs("out/props", exist_ok=True); n.startswith("crank") or bl.box("tmp.ground", (8, .1, 8), (0, -.05, 0), "gravel", 0); two = [k for k in ("whole", "broken") if k in obs]; [setattr(obs[k], "hide_render", True) for k in two]; occlude([o for k, o in obs.items() if k[:4] != "glow" and k not in two])
            for k in two: obs[k].hide_render = False; occlude([obs[k]]); obs[k].hide_render = True
            for k in two: obs[k].hide_render = False
            bl.uv1 = lambda *a, **k: None
            for o in obs.values(): o.data.uv_layers.remove(o.data.uv_layers["UV1"])
            bl.export("out/props/" + n, bake_light=False, keep=("whole", "broken"), extras={"mv": dict(MV), "lights": []}, layers=THINGS[n][1])
if __name__ == "__main__": main(*sys.argv[1:])
