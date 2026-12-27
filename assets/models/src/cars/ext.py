"""Оба вагона снаружи (K.shop — мастерская) и их дальние ступени (K.q = 1, 2): облезлая вагонка, рама с заклёпками, площадки, тележки, крыша, по которой ходят. Координаты вагона: y=0 — верх рельса."""
import numpy as np
from wagon.geo import Mesh, R, rot
from wagon.car import FL, X, Z, WZ, W2, WY0, WY1, ceil
class K: q = 0; shop = False; win = WZ; paint = (.72, .80, .62); trim = (.62, .70, .54)
DZ, DW, DH, XD = -2.2, 1.40, 1.95, 1.318                      # сдвижная дверь мастерской: само полотно в wagon-shop
class Far(Mesh):
    """Издалека: та же лепка без фасок, мелочь выброшена, трубы гранёные."""
    def box(s, c, d, *a, **k):
        if K.q and max(d) < (.24, .60)[K.q - 1]: return
        if K.q: a = a[:2]; k["b"] = 0; k["j"] = 0
        Mesh.box(s, c, d, *a, **k)
    def tube(s, pts, r, mat, n=8, C=1., cap=True, smooth=0):
        if K.q and np.max(r) < (.0074, .014)[K.q - 1]: return
        Mesh.tube(s, pts, r, mat, *((n, C, cap, smooth) if not K.q else ((4, 3)[K.q - 1], C, False, 0)))
    def lathe(s, prof, mat, c=(0, 0, 0), n=16, r=(0, 0, 0), C=1., **k):
        if K.q and max(q[0] for q in prof) < (.05, .12)[K.q - 1]: return
        if K.q and len(prof) > 8: k_ = K.q + 1; prof = prof[:-1:k_] + prof[-1:]
        Mesh.lathe(s, prof, mat, c, (n, 9, 7)[K.q], r, C, **k)
def spans(y0, y1):
    """Куски борта вдоль z, где на высоте y0…y1 нет ни окна, ни двери."""
    h = [(w - W2 - .05, w + W2 + .05) for w in K.win if y0 < FL + WY1 and y1 > FL + WY0]
    if K.shop and y0 < FL + DH - .01 and y1 > FL + .01: h.append((DZ - DW / 2 - .02, DZ + DW / 2 + .02))
    e = [-ZO, *[v for q in sorted(h) for v in q], ZO]; return list(zip(e[::2], e[1::2]))
XO, ZO, ZE, RW = 1.27, 4.38, 5.20, .30; MV = {}
BOG, AX = 3.3, .55
def roof_y(x): return FL + 2.10 + .40 * np.sqrt(np.maximum(1 - (np.asarray(x) / 1.42) ** 2, 0))
def rivets(M, pts, n=(1, 0, 0), r=.011, mat="rust"):
    if K.q: return
    n = np.array(n, float); u = np.cross(n, [0, 1, 0] if abs(n[1]) < .9 else [1, 0, 0]); w = np.cross(n, u)
    for p in pts:
        p = np.array(p, float); q = [p + (u * np.cos(a) + w * np.sin(a)) * r for a in np.arange(5) * 2 * np.pi / 5]; P = np.array(q + [p + n * r * .7]); N = np.array([(k - p) / r * .6 + n * .8 for k in q] + [n]); F = [[i, (i + 1) % 5, 5] for i in range(5)]
        if np.dot(np.cross(P[1] - P[0], P[5] - P[0]), n) < 0: F = [f[::-1] for f in F]
        M.add(mat, P, N, F, np.stack([(P - p) @ u, (P - p) @ w], 1))
def planks(M, y0, y1, z0, z1, step=.118):
    """Вагонка: доски стоят, у каждой свой тон, низ гниёт."""
    n = max(1, round((z1 - z0) / (step, .5, 9.)[K.q])); w = (z1 - z0) / n
    for i in range(n):
        M.box((XO + R.normal(0, .0012), (y0 + y1) / 2, z0 + (i + .5) * w), (.024, y1 - y0, w - .003), "siding", "y", .006, skip="-x-y+y", j=.0012, v=.16)
def side(M, s):
    M.push(mir=s < 0); b = FL - .16; t = FL + WY1 + .10; ys = [b, FL + WY0 - .055, FL + WY1 + .05]; top = float(roof_y(XO)) - .01; lo = FL + DH + .005
    if K.shop: ys[1:1] = [FL]
    for y0, y1 in zip(ys, ys[1:]):
        for a, c in spans(y0, y1): M.hue = K.paint; planks(M, y0, y1, a, c)
    M.hue = (.3, .3, .26); M.lm = .3; xb = XO - .012                                   # глухая подложка: иначе лампы светят в щели между досками
    bk = sorted({b, FL + WY0, FL + WY1, top, *((FL, FL + DH) if K.shop else ())})
    for y0, y1 in zip(bk, bk[1:]):
        for a, c in spans(y0 + .002, y1 - .002): M.quad((xb, y0, c), (0, 0, a - c), (0, y1 - y0, 0), "planks")
    M.lm = 1.; M.hue = K.trim                                   # фриз до крыши
    for a, c in spans(t - .05, top): n = max(1, round((c - a) / 1.46)); [M.box((XO + .002, (t - .06 + top) / 2, a + (i + .5) * (c - a) / n), (.03, top - t + .06, (c - a) / n - .002), "siding", "z", .006, skip="-x+y", v=.1) for i in range(n)]; M.box((XO + .02, t - .03, (a + c) / 2), (.02, .045, c - a), "siding", "z", .006, skip="-x", C=.8)
    if K.shop: M.box((XO + .002, (lo + top) / 2, DZ), (.03, top - lo, DW + .04), "siding", "z", .006, skip="-x+y", v=.1)
    for w in K.win if K.q < 2 else ():                          # наличники и слив под окном
        for k in (-1, 1): M.box((XO + .012, FL + 1.25, w + k * (W2 + .028)), (.03, WY1 - WY0 + .06, .056), "siding", "y", .007, skip="-x"); M.box((X + .085, FL + 1.25, w + k * (W2 + .004)), (.12, WY1 - WY0, .02), "planks", "y", 0, C=.6)
        M.box((XO + .014, FL + WY1 + .03, w), (.034, .06, 2 * W2 + .11), "siding", "z", .007, skip="-x"); M.box((XO + .02, FL + WY0 - .028, w), (.07, .03, 2 * W2 + .14), "siding", "z", .008, r=(0, 0, -.12)); M.box((X + .085, FL + WY1 + .004, w), (.12, .02, 2 * W2), "planks", "z", 0, C=.6); M.box((X + .085, FL + WY0 - .012, w), (.12, .02, 2 * W2), "planks", "z", 0, C=.6)
    M.hue = (.26, .25, .20); y = FL + WY0 - .09
    for a, c in spans(y - .02, y + .02): M.box((XO + .018, y, (a + c) / 2), (.012, .05, c - a), "paint", "z", .003, skip="-x"); rivets(M, [(XO + .024, y, z) for z in np.arange(a + .18, c - .05, .35)], r=.009)
    zp = 2.1 if K.shop else 0.; M.hue = (.50, .46, .36); M.box((XO + .02, FL + .42, zp), (.012, .22, .62), "paint", "z", .004, skip="-x"); rivets(M, [(XO + .026, FL + .42 + a * .09, zp + b_ * .28) for a in (-1, 1) for b_ in (-1, 1)], r=.008)      # пустая табличка
    # рама: швеллер, заклёпки, шпренгель
    M.hue = (.9, .85, .8); y = FL - .28; M.box((XO - .11, y, 0), (.016, .24, 2 * ZE - .16), "rust", "z", .003); [M.box((XO - .08, y + k * .112, 0), (.075, .016, 2 * ZE - .16), "rust", "z", .003) for k in (-1, 1)]
    rivets(M, [(XO - .10, y + k * .06, z) for z in (*np.arange(-4.9, -2.4, .28), *np.arange(2.45, 5., .28)) for k in (-1, 1)], r=.012)
    M.tube([(XO - .16, y - .10, -2.45), (XO - .16, y - .36, -1.05), (XO - .16, y - .36, 1.05), (XO - .16, y - .10, 2.45)], .016, "rust", 6); [M.box((XO - .16, y - .22, k * 1.05), (.05, .27, .06), "rust", "y", .005) for k in (-1, 1)]
    if K.shop:                                                  # рельс сдвижной двери, упоры, нижний уголок, подножка
        z0, z1 = DZ - DW / 2 - .10, DZ + DW / 2 + 1.50; M.hue = (.62, .54, .48); M.box((XD + .016, FL + DH + .05, (z0 + z1) / 2), (.010, .04, z1 - z0), "iron", "z", .002); M.box((XO + .035, FL - .045, (z0 + z1) / 2), (.05, .010, z1 - z0), "rust", "z", .002)
        for z in np.linspace(z0 + .08, z1 - .08, 6): M.box((XO + .04, FL + DH + .05, z), (.05, .035, .04), "iron", "x", .003)
        for z in (z0, z1): M.box((XD + .02, FL + DH + .075, z), (.05, .10, .02), "iron", "y", .003)
        M.hue = (.9, .85, .8)
        for y in (.66, .34): M.box((1.285, y, DZ), (.24, .035, .80), "planks", "z", .005, C=.85); M.box((1.40, y - .005, DZ), (.012, .05, .80), "rust", "z", .003)
        for z in (DZ - .36, DZ + .36): M.box((1.18, .59, z), (.012, .56, .05), "rust", "y", .002); [M.box((1.285, y, z), (.23, .012, .05), "rust", "x", .002) for y in (.315, .635)]
    M.hue = (1, 1, 1); M.pop()
def chains(M):
    """Запасные цепи по бокам буфера: звенья через одно повёрнуты, висят дугой."""
    if K.q == 2: return
    M.hue = (.62, .5, .42)
    for k in (-1, 1):
        M.box((k * .33, .70, ZE + .02), (.05, .09, .05), "iron", "y", .006); f = lambda t: np.array([k * (.33 - .10 * t), .66 - .30 * np.sin(np.pi * t * .62), ZE + .045 + .05 * t])
        for j in range(5):
            u, w = f(j / 5), f((j + 1) / 5); d = w - u; m = d * .18; a = np.arctan2(-d[0], -d[1]); M.box((u + w) / 2, (.036 if j % 2 else .013, float(np.linalg.norm(d + 2 * m)), .013 if j % 2 else .036), "iron", "y", .004, r=(np.arctan2(d[2], -d[1]) * -1, 0, a * -1), j=0)
    M.hue = (.9, .85, .8)
def end(M, sz):
    """Торец, площадка, перила, ступени, буфер."""
    M.push((0, 0, 0), (0, 0 if sz > 0 else np.pi, 0)); M.hue = K.paint; shut = K.shop and sz < 0
    M.hue = (.3, .3, .26); M.lm = .3
    for q in (-1, 1): x = np.linspace(q * .36, q * XO, 6); x = x[::q]; P = np.array([[(v, FL - .05, ZO - .012) for v in x], [(v, float(roof_y(v)) - (.06 if K.q else .01), ZO - .012) for v in x]]); M.grid(P, P[..., :2], "planks", flip=True)
    M.quad((-.37, FL + 1.97, ZO - .012), (.74, 0, 0), (0, .45, 0), "planks"); M.lm = 1.; M.hue = K.paint
    for k in (-1, 1):
        n = (8, 2, 1)[K.q]; w = (XO - .36) / n
        for i in range(n): xx = k * (.36 + (i + .5) * w); h = float(roof_y(xx)) - (.09 if K.q else .05); M.box((xx, (FL + h) / 2, ZO), (w - .003, h - FL, .024), "siding", "y", .0015, skip="-x+x-z-y+y", v=.16)                      # без боков: фаска ловила свет фонаря площадки и светилась ниткой
        M.box((k * .375, FL + .99, ZO + .012), (.06, 2.0, .04), "siding", "y", .006, skip="-z"); M.box((k * (XO - .02), FL + 1.02, ZO + .006), (.06, 2.2, .05), "siding", "y", .008)
    M.box((0, FL + 2.02, ZO + .012), (.82, .08, .04), "siding", "x", .006, skip="-z"); M.box((0, FL + 2.2, ZO), (.74, .30, .024), "siding", "x", .004, skip="-z"); M.hue = (1, 1, 1)
    nb = (6, 1, 1)[K.q]
    for i in range(nb): M.box((0, FL - .02, ZO + .02 + (i + .5) * .786 / nb), (2.30, .036, .786 / nb - .005), "planks", "x", .005, C=.9, v=.14)
    M.hue = (.9, .85, .8); M.box((0, .745, ZE - .02), (2.20, .48, .05), "rust", "x", .006); rivets(M, [(x, .745 + a * .19, ZE + .005) for x in np.linspace(-1.1, 1.1, 9) if abs(x) > .2 for a in (-1, 1)], (0, 0, 1), .013)
    # центральный буфер и сцепка узкоколейки
    M.push((0, .67, ZE), (np.pi / 2, 0, 0)); M.lathe([(.13, 0), (.13, .02), (.075, .03), (.07, .13), (.06, .13), (.06, .165), (.16, .175), (.17, .19), (.15, .205), (0, .215)], "iron", n=16, C=.7); M.pop(); chains(M)
    # перила: стойки, поручень, прутья; посередине проход с цепочкой, по бокам — ступени
    M.hue = (.20, .19, .17); zr = ZE - .06; T = FL + .98
    for k in (-1, 1):
        M.tube([(k * 1.16, FL, zr), (k * 1.16, float(roof_y(1.16)) - .02, zr)], .019, "paint", 7, cap=False); M.tube([(k * .40, FL, zr), (k * .40, T + .02, zr)], .016, "paint", 6); M.tube([(k * 1.16, T, zr), (k * .40, T, zr)], .015, "paint", 6); M.tube([(k * 1.16, FL + .16, zr), (k * .40, FL + .16, zr)], .010, "paint", 5); [M.tube([(k * x, FL + .16, zr), (k * x, T, zr)], .0075, "paint", 5, cap=False) for x in np.linspace(.52, 1.04, 5)]
        M.tube([(k * 1.21, FL + .35, ZO + .05), (k * 1.25, FL + .40, ZO + .05), (k * 1.25, FL + 1.25, ZO + .05), (k * 1.21, FL + 1.30, ZO + .05)], .012, "iron", 6, C=.55)
        for y in (.72, .40): M.box((k * 1.20, y, 4.75), (.26, .035, .56), "planks", "z", .005, C=.85); M.box((k * 1.32, y - .005, 4.75), (.012, .05, .56), "rust", "z", .003)
        for z in (4.49, 5.01): M.box((k * 1.09, .66, z), (.012, .62, .05), "rust", "y", .002); M.box((k * 1.20, .375, z), (.25, .012, .05), "rust", "x", .002); M.box((k * 1.20, .695, z), (.25, .012, .05), "rust", "x", .002)
    if shut: M.tube([(-.40, T, zr), (.40, T, zr)], .015, "paint", 6); M.tube([(-.40, FL + .16, zr), (.40, FL + .16, zr)], .010, "paint", 5); [M.tube([(x, FL + .16, zr), (x, T, zr)], .0075, "paint", 5, cap=False) for x in np.linspace(-.27, .27, 5)]
    else: M.tube([(-.40, T - .08, zr), (-.2, T - .20, zr), (0, T - .24, zr), (.2, T - .20, zr), (.40, T - .08, zr)], .006, "iron", 5, smooth=1)
    M.hue = (1, 1, 1); M.pop()
def ladder(M, x, sz):
    """Лестница на крышу: места те же, что в data/train.json."""
    M.hue = (.42, .36, .32); y = float(roof_y(x)); z = lambda d: sz * (ZE + d)
    for k in (-1, 1): M.tube([(x + k * .17, FL - .1, z(.035)), (x + k * .17, y + .05, z(.035)), (x + k * .17, y + .16, z(-.12)), (x + k * .17, y - .02, z(-.30))], .014, "iron", 6)
    [M.tube([(x - .17, q, z(.035)), (x + .17, q, z(.035))], .010, "iron", 5, cap=False) for q in np.arange(FL + .15, 3.4, .28)]; M.hue = (1, 1, 1)
def handbrake(M):
    """Ручной тормоз на задней площадке: колонка, винт, штурвал. Крутится mv.handbrake вокруг y."""
    x, y, z = .8, 1.95, -4.9; M.hue = (.62, .54, .48); M.lathe([(.085, 0), (.085, .014), (.045, .03), (.032, .06), (.028, .70), (.040, .72), (.040, .76), (.020, .775)], "iron", (x, FL, z), 12); M.tube([(x, FL - .5, z), (x, FL, z)], .016, "iron", 6)
    n = M.name; M.to("mv.handbrake", (x, y, z)); MV["handbrake"] = {"axis": "y", "from": 0, "to": 9.4}; M.push((x, y, z)); a = np.linspace(0, 2 * np.pi, 19); M.hue = (.70, .62, .56); M.tube([(.165 * np.sin(q), 0, .165 * np.cos(q)) for q in a], .013, "steel", 7, cap=False)
    M.lathe([(.016, -.14), (.016, -.03), (.034, -.022), (.034, .018), (.014, .026), (.014, .04), (0, .042)], "steel", n=10)
    for q in range(4): t = q * np.pi / 2 + .4; M.tube([(.03 * np.sin(t), 0, .03 * np.cos(t)), (.158 * np.sin(t), 0, .158 * np.cos(t))], .008, "iron", 5, cap=False)
    M.tube([(.165, .0, 0), (.165, .09, 0)], .012, "log", 7); M.pop(); M.to(n); M.hue = (1, 1, 1)
def roof(M):
    M.hue = (.23, .21, .20); x = np.array([-1.42, -1.27, -.9, -.45, 0, .45, .9, 1.27, 1.42]) if K.q else np.linspace(-1.42, 1.42, 17); nz = (12, 4, 1)[K.q]; z = np.linspace(-ZE - .02, ZE + .02, nz + 1); y = roof_y(x); L = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]
    P = np.array([[(b, yy + R.normal(0, .004), a) for b, yy in zip(x, y)] for a in z]); C = np.array([[1 - .35 * (abs(b) > 1.25) + R.normal(0, .07) for b in x] for _ in z]); M.grid(P, np.array([[(b, a) for b in L] for a in z]), "paint", C=C)
    P2 = P.copy(); P2[..., 1] -= .035; M.hue = (.5, .46, .42); M.lm = .5; M.grid(P2, np.array([[(b, a) for b in L] for a in z]), "planks", C=C, flip=True); M.lm = 1.; M.hue = (.23, .21, .20)
    for s in (-1, 1): M.box((s * 1.42, float(y[0]) - .02, 0), (.03, .055, 2 * ZE + .04), "paint", "z", .006); M.tube([(s * 1.445, float(y[0]) - .03, k) for k in (-ZE, ZE)], .022, "rust", 6)
    for e in (-1, 1):                                           # обрез крыши над площадкой
        q = [(b, yy) for b, yy in zip(x, y)]; P3 = np.array([[(b, yy + .008, e * (ZE + .025)) for b, yy in q], [(b, yy - .075, e * (ZE + .025)) for b, yy in q]]); M.grid(P3, np.array([[(b, .1) for b in L], [(b, 0) for b in L]]), "paint", flip=e > 0)
    for a in np.linspace(-4.55, 4.55, 0 if K.q else 8):                       # стоячие фальцы кровли
        for i in range(16): p, q = np.array([x[i], y[i]]), np.array([x[i + 1], y[i + 1]]); d = q - p; M.box(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + .016, a), (np.hypot(*d) + .01, .03, .012), "paint", "x", 0, r=(0, 0, np.arctan2(d[1], d[0])), skip="-y-x+x", j=0)
    M.hue = (1, 1, 1); t = float(roof_y(0))
    for k in (-1, 0, 1): M.box((k * .17, t + .05, 0), (.155, .028, 2 * ZE - .5), "planks", "z", .005, v=.12)
    for z_ in () if K.q else np.linspace(-4.6, 4.6, 9): M.box((0, t + .018, z_), (.56, .035, .06), "planks", "x", 0, C=.7)
    for z_ in (-3.0, -.9, 1.2, 3.1):                            # дефлекторы
        s = 1 if z_ in (-3.0, 1.2) else -1; c = (s * .62, float(roof_y(.62)) - .01, z_); M.hue = (.30, .27, .25); M.lathe([(.085, 0), (.06, .012), (.055, .10)], "paint", c, 10); M.push((c[0], c[1] + .16, c[2]), (np.pi / 2, 0, 0)); M.lathe([(.05, -.19), (.055, -.185), (.095, -.07), (.095, .07), (.055, .185), (.05, .19)], "paint", n=12); M.pop(); M.hue = (1, 1, 1)
    if K.shop: M.hue = (1, 1, 1); return
    c = (.80, float(roof_y(.80)) - .03, 3.80); M.lathe([(.12, 0), (.09, .03), (.062, .05), (.062, .55)], "boiler", c, 12, C=1.6); M.lathe([(.10, .60), (.10, .605), (.02, .67), (0, .675)], "rust", c, 12); [M.box((c[0] + .06 * np.sin(a), c[1] + .57, c[2] + .06 * np.cos(a)), (.012, .09, .012), "rust", "y", 0) for a in (0, 2.1, 4.2)]
    M.hue = (.26, .24, .22); M.box((-.72, float(roof_y(.72)) + .03, -3.95), (.62, .10, .62), "paint", "z", .012, r=(0, 0, .20)); M.hue = (1, 1, 1)
def bogie(M, zc, k):
    M.hue = (.80, .74, .70)
    for s in (-1, 1):
        x = s * .60; poly = [(-.80, .24), (-.80, .36), (-.62, .40), (-.40, .50), (.40, .50), (.62, .40), (.80, .36), (.80, .24), (.68, .22), (.42, .22), (.30, .36), (-.30, .36), (-.42, .22), (-.68, .22)]; M.push((x, 0, zc)); M.prism(poly[::1], .03, "rust", .005, 0)
        for a in (-AX, AX): M.box((s * .045, .30, a), (.10, .15, .15), "iron", "y", .012, C=1.); M.box((s * .10, .30, a), (.02, .09, .09), "iron", "y", .008, C=.8)
        for i in range(5): M.box((s * .05, .40 + i * .016, 0), (.055, .013, .52 - i * .09), "steel", "z", .002, C=.62 + .1 * (i % 2))      # рессора
        M.tube([(s * .05, .30, -.24), (s * .05, .42, -.24)], .012, "iron", 5, C=.5); M.tube([(s * .05, .30, .24), (s * .05, .42, .24)], .012, "iron", 5, C=.5); rivets(M, [(s * .017, .44, a) for a in (-.34, -.26, .26, .34)], (s, 0, 0), .013); M.pop()
    M.box((0, .50, zc), (1.22, .10, .26), "rust", "x", .008); M.box((0, .62, zc), (.42, .14, .34), "rust", "x", .01); [M.box((0, .34, zc + a), (1.18, .07, .05), "rust", "x", .005) for a in (-.80, .80)]
    n = M.name
    for i, a in enumerate((-AX, AX)):
        w = f"wheel_{2 * k + i + 1}"; MV[w] = {"wheel": RW}; M.to("mv." + w, (0, RW, zc + a)); M.push((0, RW, zc + a), (0, 0, np.pi / 2)); M.hue = (.8, .76, .72); M.lathe([(.042, -.60), (.042, .60)], "iron", n=8, C=.6)
        for s in (-1, 1): pr = [(.04, .335), (.085, .34), (.10, .365), (.225, .372), (.245, .335), (.335, .335), (.332, .352), (.302, .362), (.296, .46), (.25, .46), (.238, .392), (.10, .402), (.085, .46), (.04, .46)]; pr = pr if s > 0 else [(r, -y) for r, y in pr[::-1]]; q_ = pr if s > 0 else pr[::-1]; [(setattr(M, "hue", (1, 1, 1) if m == "steel" else (.8, .76, .72)), M.lathe((lambda g: g if s > 0 else g[::-1])(q_[a0:b0 + 1]), m, n=20, C=c)) for a0, b0, m, c in ((0, 5, "iron", .8), (5, 9, "iron", .8), (9, 13, "iron", .52))]      # обод не steel: плоская кромка зеркалом возвращала игроку его фонарь, белое кольцо в темноте
        for q in range(0 if K.q else 8): t = q * np.pi / 4; [M.lathe([(.034, s * .4035), (0, s * .4038)][::1 if s > 0 else 1], "coal", (.165 * np.sin(t), 0, .165 * np.cos(t)), 7, C=.25) for s in (1,)]
        M.pop()
    M.to(n); M.hue = (1, 1, 1)
def under(M):
    M.hue = (.8, .75, .7); M.box((.45, .52, -.55), (.55, .34, .90), "rust", "z", .012); M.box((.735, .52, -.55), (.02, .28, .80), "paint", "z", .006)
    M.push((-.45, .52, .3), (np.pi / 2, 0, 0)); M.lathe([(0, -.55), (.10, -.53), (.17, -.47), (.17, .47), (.10, .53), (0, .55)], "rust", n=14); M.pop(); [M.box((-.45, .62, .3 + a), (.38, .22, .04), "rust", "y", .003) for a in (-.3, .3)]
    for x in (-.35, .35): M.box((x, FL - .24, 0), (.08, .16, 2 * ZE - .3), "rust", "z", 0, C=.6)
    for z in () if K.q else np.arange(-4.2, 4.3, 1.4): M.box((0, FL - .23, z), (2.2, .14, .07), "rust", "x", 0, C=.55)
    M.quad((-1.2, FL - .14, -ZE), (2.4, 0, 0), (0, 0, 2 * ZE), "planks", 1, 6, C=.5); M.tube([(.12, .50, -4.9), (.12, .50, 4.9)], .022, "rust", 6); M.hue = (1, 1, 1)
def build(shop=False, q=0):
    K.q, K.shop = q, shop; K.win = [.7, 2.1, 3.5] if shop else WZ; K.paint, K.trim = ((.80, .52, .42), (.66, .44, .35)) if shop else ((.72, .80, .62), (.62, .70, .54)); MV.clear()
    M = Far(); T = [0]; cnt = lambda n: (print("  ", n, M.tris() - T[0]), T.__setitem__(0, M.tris())); M.to("ext")
    for s in (1, -1): side(M, s)
    cnt("борта"); [end(M, s) for s in (1, -1)]; ladder(M, *((-.85, 1) if shop else (.85, -1)))
    if shop and q < 2: handbrake(M)
    cnt("площадки"); roof(M); cnt("крыша"); [bogie(M, z, k) for k, z in enumerate((BOG, -BOG))]; cnt("тележки"); under(M); cnt("низ"); return M
def tint(P, N, C):
    """Погода: грязь от колёс снизу, потёки под окнами, копоть у крыши и на ней."""
    x, y, z = P.T; h = y - FL; n = np.sin(P @ np.array([5.1, 3.7, 4.3])) * np.sin(P @ np.array([-3.3, 6.1, 2.9]) + 1) * .5 + np.sin(P @ np.array([13., 9, 11])) * .25; g = np.interp(h, [-.8, -.3, -.12, .25, .8, 1.7, 2.1, 2.3], [.60, .72, .62, .88, 1, 1, .80, .72]) * (1 + n * .16); wall = (np.abs(x) > XO - .05) & (h > -.2) & (h < .84); w = np.min(np.abs(z[:, None] - np.array(K.win)), 1); g *= np.where(wall, 1 - .22 * np.exp(-((w - W2) / .10) ** 2), 1); mud = np.clip(-h * 1.3 + n * .3, 0, 1)[:, None] * .35; clean = (h < -.45) & (C.min(1) > .97); g = np.where(clean, 1, g); mud[clean] = 0; return C * g[:, None] * (1 - mud * np.array([.05, .22, .45]))
