"""Вагон Порожняка: тот же пассажирский, простоявший полвека. Крыша просела, листы задрало, обшивка отстала, бортовая дверь висит на петле, половины стёкол нет.
Лепим от дальней ступени к ближней: издалека его узнают по тому, что торчит за контур паровоза, поэтому крупные поломки есть на всех трёх (q = 0, 1, 2) и идут мимо отсева мелочи в cars/ext.py.
Узлы: static — кузов, mv.trucks — тележки (стоят на рельсах, пока кузов качается), mv.wheel_1…4, mv.door — ось вдоль y, 0 закрыта. Целые стёкла и чёрное нутро ставит client/src/art/empty.ts, список окон там тот же."""
import numpy as np
from wagon.geo import Mesh, R
from cars import ext
from cars.ext import K, Far, FL, X, WZ, W2, WY0, WY1, XO, ZO, ZE, roof_y
OUT = {1: (.7, 3.5), -1: (-3.5, -.7, 2.1)}                    # выбитые окна; левый борт (x > 0) — 1
DZ0, DZ1, DH = -2.52, -1.66, 1.93                             # проём бортовой двери слева, петли на переднем краю
HOLES = {1: ((1.15, 3.05, FL - .02, FL + .72), (3.98, 4.40, FL + .1, 3.4)), -1: ((-1.75, -.15, FL + .12, FL + .70), (-4.40, -3.98, FL - .2, 3.0), (2.95, 3.95, FL - .2, FL + .45))}
ROOF = ((.85, 2.35, .22, 1.43), (-3.70, -2.75, -1.25, -.35), (4.45, 5.25, -1.43, -.30))      # дыры в крыше: z0, z1, x0, x1
WOOD, TRIM, IRON, TIN = (.40, .37, .34), (.33, .30, .27), (.62, .50, .42), (.40, .31, .26)
wob = lambda a, k=0.: np.sin(a * 12.9 + k * 7.1) * .5 + np.sin(a * 31.7 + k * 3.3) * .5
def big(M, c, d, mat, g, hue=WOOD, r=(0, 0, 0), b=.005, **k):
    """Брусок, который виден издалека: отсев дальних ступеней его не трогает."""
    M.hue = hue; Mesh.box(M, c, d, mat, g, 0 if K.q else b, r, **k); M.hue = (1, 1, 1)
def warp(P):
    """Конёк просел чуть позади середины, стены выше окон ушли за ним; угол передней площадки повис."""
    x, y, z = P.T; w = np.clip((y - 2.78) / .55, 0, 1); w = w * w * (3 - 2 * w); d = np.exp(-((z + .7) / 2.3) ** 2) + .28 * np.exp(-((z - 2.6) / .8) ** 2)
    y = y - w * d * (.24 + .16 * (1 - np.minimum(np.abs(x) / 1.42, 1) ** 2)); f = np.clip((z - 4.42) / .8, 0, 1) * np.clip(-x / 1.27, 0, 1.1)
    P[:, 1] = y - .24 * f * (P[:, 1] > FL - .12); P[:, 0] += .05 * w * np.clip(d, 0, 1)
def column(M, s, z, w, y0, y1):
    """Одна доска борта: дыры её рвут, концы рваные."""
    cut = [(y0, y1)]
    for a, b, lo, hi in HOLES[s]:
        if a < z < b: lo, hi = lo + .13 * wob(z, 1), hi + .15 * wob(z, 2); cut = [q for u, v in cut for q in ((u, min(v, lo)), (max(u, hi), v)) if q[1] - q[0] > .06]
    for u, v in cut: M.box((XO + .006 * wob(z, 5), (u + v) / 2, z), (.024, v - u, w - .004), "siding", "y", 0, skip="-x", j=.003, v=.2) if not K.q else Mesh.box(M, (XO, (u + v) / 2, z), (.024, v - u, w - .002), "siding", "y", 0, skip="-x", j=0, v=.2)
def side(M, s):
    M.push(mir=s < 0); b = FL - .16; top = float(roof_y(XO)) - .01; st = (.118, .235, .47)[K.q]; op = [(w - W2 - .05, w + W2 + .05, FL + WY0 - .055, FL + WY1 + .05) for w in WZ if not (s > 0 and w == -2.1)] + ([(DZ0, DZ1, FL, FL + DH)] if s > 0 else [])
    e = sorted({-ZO, ZO, *(v for q in op for v in q[:2])})
    for a, c in zip(e, e[1:]):
        o = [q for q in op if q[0] < (a + c) / 2 < q[1]]; n = max(1, round((c - a) / st)); w = (c - a) / n; M.hue = WOOD
        for i in range(n):
            z = a + (i + .5) * w
            for y0, y1 in ([(b, o[0][2]), (o[0][3], top)] if o else [(b, top)]): column(M, s, z, w, y0, y1)
    M.hue = TRIM
    for i, z in enumerate(np.arange(-4.2, 4.3, .70)):           # стойки каркаса: видны там, где доски сорвало
        if any(a - .1 < z < c + .1 for a, c, *_ in HOLES[s]) and not any(q[0] < z < q[1] and q[2] < FL + .3 for q in op): big(M, (XO - .045, FL + .36, z), (.055, 1.05, .07), "planks", "y", (.24, .22, .20))
    for w in WZ:
        if s > 0 and w == -2.1: continue
        for k in (-1, 1):
            if not (w in OUT[s] and k > 0): big(M, (XO + .012, FL + 1.25, w + k * (W2 + .03)), (.034, WY1 - WY0 + .08, .06), "siding", "y", TRIM, skip="-x")
        big(M, (XO + .014, FL + WY1 + .03, w), (.036, .06, 2 * W2 + .12), "siding", "z", TRIM, skip="-x", r=(.05 if w in OUT[s] else 0, 0, 0)); big(M, (XO + .02, FL + WY0 - .03, w), (.07, .035, 2 * W2 + .14), "siding", "z", TRIM)
        if w in OUT[s] and K.q < 2: big(M, (XO - .03, FL + 1.22, w + .08 * wob(w)), (.03, WY1 - WY0, .045), "planks", "y", TRIM, r=(.32 * np.sign(wob(w, 3)), 0, 0)); big(M, (XO - .03, FL + WY0 + .05, w), (.03, .05, 2 * W2), "planks", "z", TRIM)      # переплёт выломан
    # отставшие доски: место, верх или низ держится, длина, насколько отошла, наклон вдоль борта
    for z, y, up, L, a, t in {1: ((1.35, FL + .74, 1, .95, .62, .10), (2.75, FL + .02, -1, 1.05, .46, -.22), (4.20, FL + 1.98, 1, 1.35, .40, .16), (-3.05, 3.15, 1, 1.15, .30, -.10)), -1: ((-.55, FL + .72, 1, .90, .55, -.12), (-1.45, FL + .10, -1, 1.15, .50, .20), (-4.15, 2.95, 1, 1.55, .36, -.14), (3.3, FL + .47, 1, .80, .70, .08))}[s]:
        w = (.115, .20, .30)[K.q]; big(M, (XO + .03 + L / 2 * np.sin(a), y - up * L / 2 * np.cos(a), z + up * L / 2 * np.sin(t)), (.024, L, w), "siding", "y", (.46, .42, .38), r=(-t * up * 1., 0, a * up), j=0)
    M.hue = IRON; y = FL - .28; M.box((XO - .11, y, 0), (.016, .24, 2 * ZE - .16), "rust", "z", .003); [M.box((XO - .08, y + k * .112, 0), (.075, .016, 2 * ZE - .16), "rust", "z", .003) for k in (-1, 1)]
    if K.q == 2: big(M, (XO - .11, y, 0), (.03, .24, 2 * ZE - .16), "rust", "z", IRON)
    M.hue = IRON; M.tube([(XO - .16, y - .10, -2.45), (XO - .16, y - .36, -1.05), (XO - .16, y - .38, 1.05), (XO - .16, y - .10, 2.45)], .018, "rust", 6)
    M.hue = (1, 1, 1); M.pop()
def door(M):
    """Бортовая дверь: петли на переднем крае, верхняя вырвана, поэтому полотно просело свободным углом. 0 — закрыта, ходит наружу."""
    n = M.name; x, w, h = XO + .035, DZ1 - DZ0 - .02, DH - .03; M.to("mv.door", (x, 0, DZ1)); M.push((x, FL + .01, DZ1), (.075, 0, 0)); k = (8, 4, 2)[K.q]
    for i in range(k): u = (i + .5) * w / k; big(M, (0, h / 2 + .03 * wob(i, 4), -u), (.03, h - (.34 if i == k - 2 and K.q < 2 else 0), w / k - .003), "siding", "y", (.44, .38, .33), v=.2, j=0)
    for y in (.22, h - .24): big(M, (.026, y, -w / 2), (.026, .12, w), "siding", "z", TRIM, j=0); big(M, (-.026, y, -w / 2), (.026, .12, w), "planks", "z", TRIM, j=0)
    big(M, (-.03, h / 2, -w / 2), (.024, .10, float(np.hypot(w, h - .5))), "planks", "z", TRIM, r=(-np.arctan2(h - .5, w), 0, 0), j=0); M.hue = IRON
    for y in (.22, h - .24): M.box((.045, y, -.16), (.010, .05, .34), "rust", "z", .002)
    M.tube([(.045, .92, -w + .07), (.09, .94, -w + .07), (.09, 1.10, -w + .07), (.045, 1.12, -w + .07)], .010, "iron", 5); M.pop(); M.to(n); M.hue = (1, 1, 1)
def sheet(M, at, ax, wide, L, bend, a0, mat="rust", n=7):
    """Лист, который ветер отогнул от крыши. at — точка корня, ax — ('x', знак) или ('z', знак): куда лист лежал. wide — (от, до) вдоль другой оси. Угол у одного края закручен круче."""
    n = (n, 5, 4)[K.q]; m = (4, 3, 2)[K.q]; u = np.linspace(0, 1, n); v = np.linspace(0, 1, m); P = np.zeros((n, m, 3)); t, sg = ax
    for j, q in enumerate(v):
        b = bend * (.72 + .56 * q); a = a0 + b * u; l = L * (1 + .16 * wob(q * 5 + L, 3)); dx = np.r_[0, np.cumsum((np.cos(a[1:]) + np.cos(a[:-1])) / 2)] * l / (n - 1); dy = np.r_[0, np.cumsum((np.sin(a[1:]) + np.sin(a[:-1])) / 2)] * l / (n - 1); c = wide[0] + q * (wide[1] - wide[0]); dy = dy + .05 * wob(q * 3 + L, 9) * u
        for i in range(n): P[i, j] = (at[0] + sg * dx[i], at[1] + dy[i], c) if t == "x" else (c, float(roof_y(c)) + at[1] + dy[i], at[2] + sg * dx[i])
    UV = np.stack(np.meshgrid(u * L, v * (wide[1] - wide[0]), indexing="ij"), -1); C = 1 - .25 * np.outer(u, np.ones(m)); up = sg * (wide[1] - wide[0]) * (-1 if t == "x" else 1) > 0; M.hue = TIN; M.grid(P, UV, mat, C=C, flip=not up); Q = P + (0, -.006, 0); M.grid(Q, UV, mat, C=C * .7, flip=up); M.hue = (1, 1, 1)
def roof(M):
    zs = sorted({-ZE - .02, ZE + .02, *(min(q, ZE + .02) for h in ROOF for q in h[:2]), *(q for q in (np.arange(-4.6, 5, .8) if K.q < 2 else (-2.0, -.7, .4)) if all(abs(q - v) > .3 for h in ROOF for v in h[:2]))}); nx = (15, 9, 7)[K.q]
    for z0, z1 in zip(zs, zs[1:]):
        h = [q for q in ROOF if q[0] - .01 <= z0 and z1 <= min(q[1], ZE + .02) + .01]; e = [-1.42, *(v for q in h for v in q[2:]), 1.42]
        for a, b in zip(e[::2], e[1::2]):
            if b - a < .05: continue
            x = np.linspace(a, b, max(2, round(nx * (b - a) / 2.84) + 1)); z = np.array([z0, z1]); L = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(roof_y(x))))] + a; P = np.array([[(q, float(roof_y(q)) + .012 * wob(q * 3 + c, 6), c) for q in x] for c in z]); UV = np.array([[(l, c) for l in L] for c in z])
            M.hue = TIN; M.grid(P, UV, "rust", C=np.array([[1 - .3 * (abs(q) > 1.2) + .12 * wob(q + c, 8) for q in x] for c in z])); M.hue = (.22, .20, .18); M.grid(P - (0, .03, 0), UV, "planks", C=np.ones(P.shape[:2]), flip=True)
        for q in h:                                              # обрешётка в дыре
            if K.q == 2: continue
            for c in np.arange(z0 + .12, z1, .42): x = np.linspace(q[2] - .05, min(q[3], 1.36) + .05, 6).clip(-1.36, 1.36); M.hue = (.30, .27, .24); M.tube([(v, float(roof_y(v)) - .035, c) for v in x], .024, "planks", 5)
    for s in (-1, 1):                                           # свес: по куску, чтобы шёл за провисом; местами его нет
        for i, c in enumerate(np.arange(-4.65, 5., 1.03)):
            if (s, i) not in ((1, 5), (1, 6), (-1, 9), (-1, 2)): big(M, (s * 1.42, float(roof_y(1.42)) - .02, c), (.032, .06, 1.03), "rust", "z", TIN, j=0)
    big(M, (1.52, float(roof_y(1.42)) - .24, .55), (.03, .055, 1.15), "rust", "z", TIN, r=(.42, .16, 0), j=0)                       # оторванный кусок свеса висит
    t = float(roof_y(0))
    for i, c in enumerate(np.arange(-4.4, 4.6, .98)):            # мостки: половины досок нет
        for k in (-1, 0, 1):
            if (i * 3 + k) % 5 not in (1, 3) and K.q < 2: big(M, (k * .17, t + .05 + .015 * wob(i + k), c), (.15, .028, .97), "planks", "z", (.42, .39, .36), r=(.02 * wob(i, k), .03 * wob(k, i), 0))
    sheet(M, (.24, float(roof_y(.24)) + .01, 0), ("x", 1), (.95, 2.22), 1.08, .62, .16); sheet(M, (0, .01, 4.45), ("z", 1), (-.34, -1.30), 1.0, .78, .24); sheet(M, (-.36, float(roof_y(.36)) + .01, 0), ("x", -1), (-3.66, -2.80), .80, .55, .02)
    M.hue = (.5, .42, .36); y = float(roof_y(.8)); Mesh.tube(M, [(.80, y - .05, 3.8), (.80, y + .30, 3.8), (.90, y + .44, 3.72), (1.20, y + .50, 3.52)], .062, "rust", (10, 6, 4)[K.q]); M.hue = (1, 1, 1)
def ends(M):
    for s in (1, -1): ext.end(M, s)
    n = M.name; big(M, (.10, FL + .93, ZO + .10), (.68, 1.90, .04), "siding", "y", (.40, .34, .30), r=(-.09, .10, .17), j=0)                                # торцевая дверь сошла с петель и стоит поперёк проёма
    M.to(n)
def lean(f):
    """Ближе шести метров до вагонов никто не подходит: торцы, низ и тележки всегда берём не подробнее второй ступени."""
    q = K.q; K.q = max(q, 1); f(); K.q = q
def build(q=0):
    K.q, K.shop, K.win, K.paint, K.trim = q, False, WZ, WOOD, TRIM; ext.MV.clear(); R.bit_generator.state = type(R.bit_generator)(1933).state; M = Far(); M.to("ext")
    T = [0]; cnt = lambda n: (print("  ", n, M.tris() - T[0]), T.__setitem__(0, M.tris()))
    for s in (1, -1): side(M, s)
    cnt("борта"); lean(lambda: ends(M)); cnt("торцы"); roof(M); cnt("крыша"); lean(lambda: ext.under(M)); door(M); cnt("низ и дверь")
    for name, ms in M.o.items():
        if name == "ext": [warp(k[0]) for ks in ms.values() for k in ks]
    M.to("mv.trucks"); lean(lambda: [ext.bogie(M, z, k) for k, z in enumerate((ext.BOG, -ext.BOG))]); M.to("ext"); cnt("тележки"); return M, {**ext.MV, "door": {"axis": "y", "from": 0, "to": -1.95}}
def tint(P, N, C): c = ext.tint(P, N, C); n = np.sin(P @ np.array([1.7, .6, 2.3])) * np.sin(P @ np.array([-2.1, 1.1, 1.3])); return c * (.86 + .22 * n)[:, None]
