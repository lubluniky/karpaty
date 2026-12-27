"""Дом у конца пути: коридор со стеной ячеек, комната с пультом под окном, выход к поезду. Размеры — HOUSE в tools/worldgen/ch5.ts, стены для ходьбы строит он же.
Ноль — ось пути на метре 153, y=0 — головка рельса, +X влево по ходу: x = d, z = s − 153. Пол FL. Отдельные предметы сюда не печём: чашка, стул, трубка, лампочки пульта, половинки.
python tools/places/office.py [day] [night] [draft] [bake]"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
start("office", "rail"); FL, H = -.95, 3.; TOP = FL + H; X0, X1, Z0, Z1 = 6.5, 15.5, -8.5, 8.5; AX, AZ = 10.5, -.5; T_ = .12                # середины стен; угол архива
IN, OUT_, EX, GL, SILL, LIN = (X0 + T_, X1 - T_, Z0 + T_, Z1 - T_), (X0 - T_, X1 + T_, Z0 - T_, Z1 + T_), (8, 10), (9.5, 14.5), FL + .9, FL + 2.2; PZ = (4, 6)
OIL, LIME, OCHRE = (.42, .60, .52), (.98, .98, .92), (.92, .80, .60); V3 = lambda *a: np.array(a, float)
damp = grime(FL, .8, .5, .0); low = grime(FL, .5, .55, .25)
def face(name, o, U, V, n, layer, step=.8, t=(1, 1, 1), f=None, var=.12, grain="auto"):
    """Плоскость от угла o по U и V, лицом к n; сетка нужна для пятен и сырости."""
    o, U, V = V3(*o), V3(*U), V3(*V); a, b = max(1, round(np.linalg.norm(U) / step)), max(1, round(np.linalg.norm(V) / step)); bm = bmesh.new(); g = [[bm.verts.new(o + U * i / a + V * j / b) for j in range(b + 1)] for i in range(a + 1)]; flip = np.dot(np.cross(U, V), n) < 0
    for i in range(a):
        for j in range(b): q = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]; bm.faces.new(q[::-1] if flip else q)
    r = bl.obj(name, bm, layer, smooth=0, tint=t, grain=grain)
    if layer in D: bl.boxuv(r, grain="y" if abs(n[1]) < .5 else "z", jitter=False)
    bl.paint(r, var=var, fn=f, seed=R.random()); return r
def pierced(name, ax, at, a, b, y0, y1, holes, n, layer, bands=(), **k):
    """Стена вдоль оси ax от a до b на отметке at с проёмами (от, до, низ, верх). bands — высоты, где меняется краска: [(верх, слой, тон)]."""
    for i, (lo, hi, ly, tn) in enumerate(bands or [(y0, y1, layer, k.pop("t", (1, 1, 1)))]):
        cut = sorted({a, b, *[v for h in holes for v in h[:2]]})
        for c0, c1 in zip(cut, cut[1:]):
            h = next((h for h in holes if h[0] <= c0 and c1 <= h[1]), None)
            for y, z in ([(lo, hi)] if not h else [(lo, min(hi, h[2])), (max(lo, h[3]), hi)]):
                if z - y > .01: face(f"{name}{i}{c0:.1f}{y:.1f}", (at, y, c0) if ax == "z" else (c0, y, at), (0, 0, c1 - c0) if ax == "z" else (c1 - c0, 0, 0), (0, z - y, 0), n, ly, t=tn, **k)
ENTRY, EXIT, GLASS = (*EX, FL, LIN), (*PZ, FL, LIN), (*GL, SILL, LIN); BANDS = [(FL, FL + 1.42, "enamel", OIL), (FL + 1.42, TOP, "stucco", LIME)]
# ---------- стены изнутри: масляная панель, выше побелка ----------
x0, x1, z0, z1 = IN; pierced("wi.x0", "z", x0, z0, z1, FL, TOP, [EXIT], (1, 0, 0), "", BANDS, f=damp); pierced("wi.z0", "x", z0, x0, AX, FL, TOP, [ENTRY], (0, 0, 1), "", BANDS, f=damp); pierced("wi.z1", "x", z1, x0, x1, FL, TOP, [GLASS], (0, 0, -1), "", BANDS, f=damp)
pierced("wi.x1", "z", x1, AZ, z1, FL, TOP, [], (-1, 0, 0), "", BANDS, f=damp); pierced("wi.ax", "z", AX, z0, AZ, FL, TOP, [], (-1, 0, 0), "", BANDS, f=damp); pierced("wi.az", "x", AZ, AX, x1, FL, TOP, [], (0, 0, 1), "", BANDS, f=damp)
for nm, a, b in (("x0a", (x0, z0), (x0, PZ[0])), ("x0b", (x0, PZ[1]), (x0, z1)), ("z1", (x0, z1), (x1, z1)), ("x1", (x1, AZ), (x1, z1)), ("ax", (AX, z0), (AX, AZ)), ("az", (AX, AZ), (x1, AZ))):                # линия краски и плинтус
    c, s = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), (abs(b[0] - a[0]) + .012, abs(b[1] - a[1]) + .012)
    if nm != "z1": bl.box(f"line{nm}", (s[0], .018, s[1]), (c[0], FL + 1.42, c[1]), "siding", 0, tint=(.30, .34, .32))
    bl.box(f"skirt{nm}", (s[0] + .03, .11, s[1] + .03), (c[0], FL + .055, c[1]), "planks", 0, tint=(.46, .36, .28))
# ---------- пол и потолок: дорожка от входа к пульту стёрта и мокрая ----------
def worn(p, n):
    way = [(9, -8.5), (8.7, -1.), (9.2, 3.), (12.4, 6.2)], [(9.2, 3.), (6.5, 5.)]; d = np.full(len(p), 9.)
    for w in way:
        for a, b in zip(w, w[1:]): a, b = V3(*a), V3(*b); q = p[:, [0, 2]] - a; k = np.clip(q @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]; d = np.minimum(d, np.linalg.norm(q - k * (b - a), axis=1))
    k = np.exp(-(d / .55) ** 2); door = np.exp(-(np.hypot(p[:, 0] - 9, p[:, 2] + 8.4) / 1.3) ** 2) + np.exp(-(np.hypot(p[:, 0] - 6.6, p[:, 2] - 5) / 1.2) ** 2); q = np.array([noise.noise(Vector((x[0] * .9, 5, x[2] * .9))) for x in p]); e = np.clip(.50 + .62 * k + .22 * q - .30 * np.clip(door, 0, 1), .22, 1.15); return np.stack([e, e * .94, e * .86], 1)
face("floor.a", (x0, FL, z0), (AX - x0, 0, 0), (0, 0, AZ - z0), (0, 1, 0), "tile", .62, (.80, .78, .72), worn); face("floor.b", (x0, FL, AZ), (x1 - x0, 0, 0), (0, 0, z1 - AZ), (0, 1, 0), "floor", .5, (.78, .88, .92), worn, grain="z")
stain = lambda p, n: np.repeat((1 - .5 * np.clip(np.array([noise.noise(Vector((q[0] * .55, 3, q[2] * .55))) for q in p]) * 2.4 - .25, 0, 1))[:, None], 3, 1) * np.array([1, .95, .84])
face("ceil.a", (x0, TOP, z0), (AX - x0, 0, 0), (0, 0, AZ - z0), (0, -1, 0), "stucco", .8, (.80, .79, .74), stain); face("ceil.b", (x0, TOP, AZ), (x1 - x0, 0, 0), (0, 0, z1 - AZ), (0, -1, 0), "stucco", .8, (.80, .79, .74), stain)
for z in (1.7, 4.4): bl.box(f"beam{z}", (x1 - x0, .20, .18), (11, TOP - .10, z), "planks", 0, tint=(.52, .47, .42))
bl.box("beam.a", (AX - x0, .24, .22), (8.56, TOP - .12, AZ), "planks", 0, tint=(.52, .47, .42))
# ---------- проёмы ----------
def casing(name, ax, at, a, b, y0, y1, sill):
    d = .30; m = (a + b) / 2; t = (.64, .70, .66)
    for nm, w, h, c, y in (("t", b - a + .24, .12, m, y1 + .03), ("l", .12, y1 - y0, a - .03, (y0 + y1) / 2), ("r", .12, y1 - y0, b + .03, (y0 + y1) / 2)) + ((("b", b - a + .34, .06, m, y0 - .01),) if sill else ()):
        dd = d + (.14 if nm == "b" else 0); bl.box(f"case{name}{nm}", (w, h, dd) if ax == "x" else (dd, h, w), (c, y, at) if ax == "x" else (at, y, c), "siding", .006, tint=tuple(np.array(t) * u(.9, 1.1)))
casing("en", "x", Z0, *EX, FL, LIN, False); casing("ex", "z", X0, *PZ, FL, LIN, False); casing("gl", "x", Z1, *GL, SILL, LIN, True)
bl.box("thr.en", (2, .03, .34), (9, FL + .002, Z0), "planks", 0, tint=(.6, .55, .5)); bl.box("thr.ex", (.34, .03, 2), (X0, FL + .002, 5), "planks", 0, tint=(.6, .55, .5))
for i in range(1, 5): bl.box(f"mul{i}", (.05, LIN - SILL, .07), (GL[0] + i, (LIN + SILL) / 2, Z1), "siding", 0, tint=(.62, .68, .64))
bl.box("mul.h", (5, .045, .06), (12, LIN - .36, Z1), "siding", 0, tint=(.62, .68, .64))
bm = bmesh.new(); bm.faces.new([bm.verts.new(q) for q in ((GL[0], SILL, Z1), (GL[1], SILL, Z1), (GL[1], LIN, Z1), (GL[0], LIN, Z1))]); bl.obj("glass.w", bm, bl.glass(), smooth=0)
for dz in (-.018, .018): bl.box(f"mark{dz}", (.004, .022, .013), (X0 + .152, FL + 1.24, PZ[1] + .035 + dz), "enamel", 0, (45, 0, 0), tint=(1.5, 1.4, 1.2))                                                    # на косяке два светлых уголка от билетов
# ---------- стена ячеек: решётка из реек, ячейки настоящие ----------
CZ0, CZ1, CY0, CY1, NZ, NY, DP = -7.42, -1.40, FL + .52, FL + 2.12, 43, 16, .052; pz, py = (CZ1 - CZ0) / NZ, (CY1 - CY0) / NY
face("cells.back", (AX - .006, CY0, CZ0), (0, 0, CZ1 - CZ0), (0, CY1 - CY0, 0), (-1, 0, 0), "planks", .5, (.62, .51, .42), var=.2, grain="z")
for i in range(NZ + 1): bl.box(f"cellv{i}", (DP, CY1 - CY0, .011), (AX - DP / 2 - .004, (CY0 + CY1) / 2, CZ0 + i * pz), "planks", 0, tint=tuple(V3(.74, .60, .47) * u(.8, 1.15)), grain="y")
for j in range(NY + 1): bl.box(f"cellh{j}", (DP + .006, .012, CZ1 - CZ0), (AX - DP / 2 - .007, CY0 + j * py, (CZ0 + CZ1) / 2), "planks", 0, tint=tuple(V3(.80, .65, .50) * u(.85, 1.12)), grain="z")
for s in (0, 1): bl.box(f"cellf{s}", (.085, CY1 - CY0 + .16, .07), (AX - .042, (CY0 + CY1) / 2, (CZ0 - .035, CZ1 + .035)[s]), "planks", .005, tint=(.62, .49, .38), grain="y"); bl.box(f"cellg{s}", (.085 + s * .05, .07, CZ1 - CZ0 + .14), (AX - .042 - s * .025, (CY0 - .035, CY1 + .035)[s], (CZ0 + CZ1) / 2), "planks", .005, tint=(.62, .49, .38), grain="z")
# ---------- пульт под окном ----------
DY = FL + .78; GREEN = (.40, .50, .44)
bl.box("desk.b", (3.9, .68, .52), (12, FL + .36, 7.46), "paint", .01, tint=GREEN); bl.box("desk.t", (4.04, .04, .82), (12, DY - .02, 7.35), "veneer", .008, tint=(.60, .68, .70))
for x in (10.03, 13.97): bl.box(f"desk.s{x}", (.05, .74, .78), (x, FL + .37, 7.35), "veneer", .006, tint=(.62, .52, .45), grain="y")
for i in range(5): bl.box(f"desk.d{i}", (.70, .52, .014), (10.46 + i * .77, FL + .37, 7.195), "paint", .004, tint=tuple(V3(*GREEN) * u(.85, 1.2))); bl.box(f"desk.h{i}", (.13, .022, .022), (10.46 + i * .77, FL + .52, 7.172), "brass", 0, tint=(.75, .66, .48)); bl.box(f"desk.l{i}", (.09, .045, .004), (10.46 + i * .77, FL + .455, 7.186), "enamel", 0, tint=(.95, .90, .76))                # ручка и бирка: иначе это плоский щит
sl = math.degrees(math.atan2(.20, .34)); bl.box("pan", (3.86, .018, .40), (12, DY + .115, 7.57), "paint", .004, (-sl, 0, 0), tint=(.52, .58, .52)); bl.box("pan.k", (3.86, .22, .02), (12, DY + .11, 7.745), "paint", 0, tint=GREEN)
for s in (-1, 1):                                                                    # щёки пульта: сбоку он был пустой внутри
    bm = bmesh.new(); v = [[bm.verts.new((12 + s * x, DY + y, z)) for y, z in ((-.002, 7.392), (.010, 7.392), (.222, 7.752), (-.002, 7.752))] for x in (1.918, 1.936)]
    [bm.faces.new(q) for q in (v[0], v[1][::-1], *[(v[0][i], v[0][(i + 1) % 4], v[1][(i + 1) % 4], v[1][i]) for i in range(4)])]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bl.obj(f"pan.s{s}", bm, "paint", smooth=0, tint=(.46, .53, .47))
def onpan(x, k, h=0.): c, s = math.cos(math.radians(sl)), math.sin(math.radians(sl)); return (x, DY + .115 + (k - .5) * .40 * s + (.009 + h) * c, 7.57 + (k - .5) * .40 * c - (.009 + h) * s)
for i in range(18):
    x = 10.3 + i * .2
    if 11.45 < x < 12.55: continue
    bl.box(f"tag{i}", (.075, .004, .024), onpan(x, .22), "enamel", 0, (-sl, 0, 0), tint=(1.1, 1.05, .9)); bl.cyl(f"tog{i}", onpan(x, .42), onpan(x + u(-.004, .004), .42 + R.choice((-.05, .05)), .042), .006, "steel", n=6, bevel=0); bl.box(f"togb{i}", (.034, .006, .044), onpan(x, .42), "bakelite", 0, (-sl, 0, 0)); bl.cyl(f"pil{i}", onpan(x, .74), onpan(x, .74, .012), .011, "brass", n=6, bevel=0, tint=(.5, .45, .35))
for n, x, c, v in (("m", 11.8, (1, .55, .08), (.122, .128, .0375)), ("b", 12.2, (.10, .26, 1), (.011, .0715, 1.))):                               # две лампочки, горчичная и синяя: на стойках, чтобы их было видно и с улицы
    bl.cyl(f"sigs{n}", (x, DY + .20, 7.715), (x, DY + .285, 7.715), .017, "brass", n=10, bevel=0); bl.lathe(f"sigc{n}", [(.017, 0), (.034, .004), (.036, .016), (.030, .020), (0, .020)], (x, DY + .280, 7.715), "brass", n=14)
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=.027); g = bl.obj(f"glow.sig{n}", bm, bl.emissive(f"glow.{n}", c, 9), (x, DY + .322, 7.715)); g.visible_shadow = False; bl.paint(g, var=0, fn=lambda p, q, v=v: np.array(v) * (.16 + .50 * np.clip(q @ np.array([0, .25, -.97]), 0, 1)[:, None] ** 1.6))          # шарик, а не кружок: к краю темнеет
    g = bl.lathe(f"glow.sigr{n}", [(.056, 0), (.044, 0), (.032, 0), (0, 0)], (x, DY + .322, 7.748), bl.emissive(f"glow.{n}r", c, 1), n=12, rot=(-90, 0, 0)); g.visible_shadow = False
    bl.paint(g, var=0, fn=lambda p, q, v=v, x=x: np.array(v) * (.16 * np.clip(1 - np.hypot(p[:, 0] - x, p[:, 1] - DY - .322) / .056, 0, 1)[:, None] ** 1.3))          # ореол: отсвет в чашке отражателя
bl.box("sel", (.24, .11, .20), (12.78, DY + .055, 7.24), "bakelite", .014, seg=2, tint=(1.1, 1, .9)); [bl.box(f"crad{s}", (.03, .035, .07), (12.78 + s * .075, DY + .125, 7.24), "bakelite", .004) for s in (-1, 1)]                    # аппарат, рогатка пустая: трубка у неё в руке
bl.pipe("sel.w", [(12.90, DY + .03, 7.28), (13.02, DY + .008, 7.27), (13.10, DY + .008, 7.32), (13.12, DY + .010, 7.40)], .005, "bakelite", bend=.03, n=5)                # уходит под скос пульта
bl.box("bk", (.40, .016, .28), (13.5, DY + .008, 7.13), "leather", .004, (0, 176, 0), tint=(.5, .42, .38)); bl.paint(sign("text.bk", "book", (.38, .26), (13.5, DY + .019, 7.13), (-90, 176, 0)), (.12, .115, .10), var=0); bl.cyl("pencil", (13.28, DY + .006, 7.02), (13.40, DY + .02, 7.10), .004, "siding", n=6, bevel=0, tint=(1.3, .8, .4))
# тумба слева: на ней стоит чашка
bl.box("cab", (.72, .73, .74), (9.62, FL + .375, 7.36), "veneer", .008, tint=(.60, .50, .43), grain="y"); bl.box("cab.t", (.78, .035, .80), (9.62, DY - .018, 7.36), "veneer", .008, tint=(1.05, .90, .78)); bl.box("cab.d", (.60, .58, .014), (9.62, FL + .38, 6.985), "veneer", .004, tint=(.68, .57, .48), grain="y"); bl.cyl("cab.k", (9.85, FL + .42, 6.98), (9.85, FL + .42, 6.955), .013, "brass", n=8, bevel=0)
bl.lathe("ring", [(.030, 0), (.031, .0012), (.036, .0012), (.037, 0)], (9.47, DY + .0003, 7.10), "leather", n=20, tint=(.5, .4, .3))                                # след от чашки: она стоит тут давно
# схема пути над окном
bl.box("sch", (4.3, .54, .03), (12, FL + 2.62, Z1 - T_ - .02), "enamel", .006, tint=(.72, .78, .72)); q = Z1 - T_ - .038
for a, b, y, r in ((10.05, 13.95, 2.60, 0), (11.0, 12.1, 2.74, 0), (12.7, 13.5, 2.47, 0)): bl.box(f"schl{a}", (b - a, .016, .005), ((a + b) / 2, FL + y, q), "bakelite", 0)
for x, y, a in ((10.93, 2.67, 45), (12.17, 2.67, -45), (12.63, 2.535, -45), (13.57, 2.535, 45)): bl.box(f"schd{x}", (.20, .016, .005), (x, FL + y, q), "bakelite", 0, (0, 0, -a if y > 2.6 else -a), tint=(1, 1, 1))
for i, x in enumerate((10.05, 10.6, 11.5, 12.4, 13.1, 13.95)): bl.cyl(f"schn{i}", (x, FL + (2.74 if i == 2 else 2.47 if i == 4 else 2.60), q + .006), (x, FL + (2.74 if i == 2 else 2.47 if i == 4 else 2.60), q - .010), .022, "brass", n=6, bevel=0, tint=(.8, .7, .5))
# ---------- стены комнаты ----------
bl.box("file", (3.3, 1.74, .44), (12.55, FL + .90, AZ + .225), "veneer", .008, tint=(.80, .68, .58)); bl.box("file.t", (3.38, .04, .50), (12.55, FL + 1.79, AZ + .25), "veneer", .006, tint=(.62, .52, .45))                              # картотека, один ящик выдвинут
for i in range(8):
    for j in range(6): o = .19 if (i, j) == (5, 3) else 0; x, y = 11.115 + i * .41, FL + .17 + j * .278; bl.box(f"dr{i}{j}", (.385, .254, .016 + o), (x, y, AZ + .452 + o / 2), "floor", 0, tint=tuple(V3(.95, .74, .56) * u(.78, 1.))); bl.box(f"drp{i}{j}", (.075, .032, .012), (x, y + .03, AZ + .466 + o), "brass", 0, tint=(.7, .6, .45))
bl.box("board", (.024, 1.16, 2.30), (x1 - .012, FL + 1.50, 1.62), "planks", 0, tint=(.78, .65, .53), grain="z"); [bl.box(f"board{k}", (.036, .05, 2.36) if k < 2 else (.036, 1.2, .05), (x1 - .018, FL + 1.50 + (.58, -.58, 0, 0)[k], 1.62 + (0, 0, 1.15, -1.15)[k]), "planks", 0, tint=(.62, .5, .4)) for k in range(4)]     # доска под фотографии, сами они отдельно
sign("text.tt", "timetable", (.62, .84), (x0 + .009, FL + 1.62, 2.6), (0, 90, -.8), .008, 3)
CK = (8.30, FL + 2.22, z1 - .05); bl.cyl("ck.b", (*CK[:2], z1), (*CK[:2], z1 - .07), .235, "iron", n=24, bevel=0, tint=(.5, .5, .5)); sign("text.ck", "clock", (.42, .42), (CK[0], CK[1], z1 - .0725), (0, 180, 0), disc=True)
for nm, a, l, w in (("m", 33 * 6, .15, .010), ("h", 3.55 * 30, .10, .015)): r = math.radians(a); bl.box(f"ck.{nm}", (w, l, .003), (CK[0] - math.sin(r) * l * .42, CK[1] + math.cos(r) * l * .42, z1 - .078), "bakelite", 0, (0, 0, a), tint=(.4, .4, .4))
plank("pegs", (.022, .09, 1.7), (x0 + .012, FL + 1.66, -5.6), "planks", t=(.95, .80, .64))
for i in range(7): bl.pipe(f"peg{i}", [(x0 + .02, FL + 1.67, -6.32 + i * .24), (x0 + .095, FL + 1.65, -6.32 + i * .24), (x0 + .115, FL + 1.71, -6.32 + i * .24)], .009, "brass", n=4, raw=True, tint=(.9, .8, .58))
# печка у стены
SX, SZ = 14.72, 5.15; bl.box("st.f", (1.0, .006, 1.0), (SX, FL + .004, SZ), "rust", 0, tint=(.7, .66, .62)); bl.lathe("st", [(0, .13), (.24, .13), (.262, .16), (.262, .36), (.275, .37), (.275, .40), (.262, .41), (.258, .74), (.285, .76), (.285, .79), (.26, .80), (0, .80)], (SX, FL, SZ), "iron", n=16, tint=(.55, .52, .5))
for a in (45, 135, 225, 315): r = math.radians(a); bl.cyl(f"st.l{a}", (SX + .22 * math.cos(r), FL, SZ + .22 * math.sin(r)), (SX + .19 * math.cos(r), FL + .15, SZ + .19 * math.sin(r)), .018, "iron", n=6, bevel=0)
sp = lambda d, w, y: (SX - .7071 * d + .7071 * w, FL + y, SZ - .7071 * d - .7071 * w)                       # печь глядит в комнату: d от оси вперёд, w вдоль дверцы
bl.box("st.o", (.03, .19, .23), sp(.256, 0, .57), "bakelite", 0, (0, -45, 0), tint=(.12, .11, .10)); bl.box("st.a", (.03, .06, .20), sp(.262, 0, .515), "enamel", 0, (0, -45, 0), tint=(.13, .13, .13))          # холодная: в топке зола
bl.box("st.d", (.016, .19, .23), sp(.27 + .108, .115 + .039, .57), "iron", .004, (0, 25, 0), tint=(.42, .40, .40)); ash = bl.lathe("st.ash", [(.13, 0), (.095, .022), (.05, .046), (0, .056)], sp(.36, -.02, .008), "enamel", n=16, tint=(.012, .0115, .0115))
for v in ash.data.vertices: k = 1 + .75 * noise.noise(Vector((v.co.x * 14, v.co.y * 14, 3))) + .3 * noise.noise(Vector((v.co.x * 40, v.co.y * 40, 7))); v.co.x *= k; v.co.y *= k                    # кучка, а не тарелка
bl.pipe("st.p", [(SX, FL + .79, SZ - .13), (SX, TOP + .02, SZ - .13)], .058, "rust", n=12, tint=(.5, .46, .44))
# ---------- лампы ----------
def shade(n, at, r=.20):
    """Плафон из lib попроще: их тут четыре, а сетка на счету."""
    bl.lathe("shade.in" + n, [(.03, .10), (r * .55, .066), (r * .93, .008), (r, 0)], at, "enamel", n=16, tint=(1.1, 1.1, 1.0)); bl.lathe("shade.out" + n, [(r, 0), (r * 1.02, .010), (r * .57, .076), (.040, .108), (.034, .16), (0, .165)], at, "paint", n=16, tint=(.32, .42, .36)); bl.lathe("socket" + n, [(.014, .02), (.02, .035), (.02, .09)], at, "bakelite", n=8)
wire = lambda n, p: bl.pipe(n, p, .007, "bakelite", bend=.02, n=5)
def bulb(n, at, w, rng): shade(n, at); g = bl.lathe("glow.bulb", [(0, -.052), (.016, -.047), (.028, -.022), (.016, .012), (.012, .026)], at, bl.emissive("glow"), n=10); g.visible_shadow = False; lamp(n, (at[0], at[1] - .035, at[2]), w, rng)
def pendant(n, x, y, z, w, rng): bulb(n, (x, y, z), w, rng); wire("w." + n, [(x, y + .16, z), (x, TOP, z)])
pendant("desk", 12., FL + 1.98, 6.95, 105, 8.); META["lamps"][-1]["power"] = 10
pendant("hall", 8.75, FL + 2.42, -4.3, 70, 5); META["lamps"][-1]["power"] = 6                                                    # слабая: стена ячеек читается без фонаря, углы коридора нет
BZ, BY = 1.62, FL + 2.40; bl.pipe("sc", [(x1, BY + .10, BZ), (x1 - .16, BY + .27, BZ), (x1 - .62, BY + .27, BZ), (x1 - .62, BY + .15, BZ)], .011, "iron", bend=.07, n=6); bl.cyl("sc.r", (x1, BY + .10, BZ), (x1 - .02, BY + .10, BZ), .05, "iron", n=10, bevel=0)
bulb("board", (x1 - .62, BY, BZ), 26, 3.6); META["lamps"][-1]["power"] = 4; wire("w.board", [(x1 - .012, BY + .13, BZ), (x1 - .012, TOP, BZ)])         # бра над доской со снимками
wire("run", [(8.75, TOP - .012, -4.3), (8.75, TOP - .012, AZ - .13)]); bl.box("swb", (.03, .26, .18), (x0 + .016, FL + 1.62, 3.45), "bakelite", .006); wire("swc", [(x0 + .02, FL + 1.75, 3.45), (x0 + .02, TOP - .01, 3.45), (12., TOP - .01, 3.45), (12., TOP - .01, 6.95)])
BX = OUT_[0]; bl.pipe("br", [(BX, FL + 2.62, 6.55), (BX - .42, FL + 2.82, 6.55), (BX - .55, FL + 2.72, 6.55), (BX - .55, FL + 2.62, 6.55)], .014, "iron", bend=.08, n=6); shade("d", (BX - .55, FL + 2.46, 6.55))
META["rooms"] = [dict(min=[X0 - .06, FL - .12, Z0 - .12], max=[X1 + .06, TOP + .12, Z1 + .12], power=.45)]               # одна коробка на дом: иначе из коридора в комнате виден туман
# ---------- для мира: земля под домом срезана, трава внутри не растёт. Стены ставит worldgen главы ----------
META["flat"] = [dict(x0=5.4, z0=-9.5, x1=16.2, z1=9.5, y=FL - .06, soft=1.2)]; META["clear"] = [dict(x=11, z=z, r=5.6) for z in (-5.6, 0, 5.6)]
floor(X0, Z0, X1, Z1, FL); wall(9.23, 6.95, 10, 7.76, FL, DY); wall(10.9, AZ, 14.2, -.03, FL, FL + 1.8); wall(SX - .3, SZ - .3, SX + .3, SZ + .3, FL, FL + 1.1)
# ---------- снаружи ----------
ox0, ox1, oz0, oz1 = OUT_; mossy = grime(FL, .9, .5, .35)
pierced("wo.x0", "z", ox0, oz0, oz1, FL - .1, TOP + .2, [(*PZ, FL - .1, LIN)], (-1, 0, 0), "stucco", t=OCHRE, f=mossy); pierced("wo.x1", "z", ox1, oz0, oz1, FL - .1, TOP + .2, [], (1, 0, 0), "stucco", t=OCHRE, f=mossy, step=1.4)
pierced("wo.z0", "x", oz0, ox0, ox1, FL - .1, TOP + .2, [(*EX, FL - .1, LIN)], (0, 0, -1), "stucco", t=OCHRE, f=mossy); pierced("wo.z1", "x", oz1, ox0, ox1, FL - .1, TOP + .2, [GLASS], (0, 0, 1), "stucco", t=OCHRE, f=mossy)
for nm, a, b, c, d in (("a", ox0, ox0, oz0, PZ[0]), ("b", ox0, ox0, PZ[1], oz1), ("c", ox1, ox1, oz0, oz1), ("d", ox0, EX[0], oz0, oz0), ("e", EX[1], ox1, oz0, oz0), ("f", ox0, ox1, oz1, oz1)): bl.box(f"pl{nm}", (b - a + .08, .62, d - c + .08), ((a + b) / 2, FL + .14, (c + d) / 2), "tunnel", 0, tint=(.95, .92, .88))
for nm, s, a in (("a", (.7, .12, 17.9), (ox0 - .37, FL - .055, 0)), ("b", (9.9, .12, .8), (11, FL - .055, oz0 - .42))): bl.box(f"apron{nm}", s, a, "tunnel", 0, tint=(.8, .8, .78))
EV, tn, RX = .62, math.tan(math.radians(24)), 11.; HW = ox1 - RX + EV; YE = TOP + .16; YR = YE + HW * tn; ZL = oz1 + .55
for s in (-1, 1):
    face(f"roof{s}", (RX, YR, -ZL), (0, 0, 2 * ZL), (s * HW, -HW * tn, 0), (s, 2, 0), "rust", 2.2, (.62, .60, .58), grime(-9, 1, 0, .55), .25); a = -s * 24; L = HW / math.cos(math.radians(24))
    for i in range(27): bl.box(f"seam{s}{i}", (L, .035, .016), (RX + s * HW / 2, YR - HW * tn / 2 + .016, -ZL + .05 + i * (2 * ZL - .1) / 26), "rust", 0, (0, 0, a), tint=(.60, .58, .56))
    face(f"soff{s}", (RX + s * HW, YE - .012, -ZL), (0, 0, 2 * ZL), (-s * (EV + .1), 0, 0), (0, -1, 0), "planks", 2.2, (.42, .39, .36)); bl.box(f"fas{s}", (.03, .17, 2 * ZL), (RX + s * HW, YE - .03, 0), "planks", 0, tint=(.52, .50, .46), grain="z")
    v = [(x, y, s * (oz1 + .01)) for x, y in ((ox0, TOP + .12), (ox1, TOP + .12), (ox1, YR - .04 - (ox1 - RX) * tn), (RX, YR - .04), (ox0, YR - .04 - (RX - ox0) * tn))]; bm = bmesh.new(); bm.faces.new([bm.verts.new(q) for q in (v if s > 0 else v[::-1])]); bl.obj(f"gable{s}", bm, "siding", smooth=0, tint=(.50, .54, .50), grain="y")
    for k in (-1, 1): face(f"under{s}{k}", (RX, YR - .03, s * (oz1 - .02)), (0, 0, s * .57), (k * HW, -HW * tn, 0), (-k * .4, -1, 0), "planks", 3., (.42, .39, .36))
    for k in (-1, 1): bl.box(f"barge{s}{k}", (L, .16, .03), (RX + k * HW / 2, YR - HW * tn / 2 - .06, s * ZL), "planks", 0, (0, 0, -k * 24), tint=(.52, .50, .46), grain="x")
bl.pipe("ridge", [(RX, YR + .02, -ZL), (RX, YR + .02, ZL)], .07, "rust", n=6, tint=(.55, .52, .5)); gx = RX - HW - .06; bl.pipe("gut", [(gx, YE - .05, -ZL), (gx, YE - .10, ZL - .1)], .06, "rust", n=7, tint=(.62, .60, .58)); bl.pipe("dwn", [(gx, YE - .12, ZL - .35), (gx + .10, YE - .32, ZL - .45), (ox0 - .08, YE - .62, oz1 - .3), (ox0 - .08, FL + .25, oz1 - .3), (ox0 - .28, FL + .12, oz1 - .3)], .045, "rust", bend=.07, n=5, tint=(.6, .58, .55))
bl.pipe("chim", [(SX, YE + .3, SZ - .13), (SX, YR + .55, SZ - .13)], .075, "rust", n=10, tint=(.45, .42, .4)); bl.lathe("chim.c", [(.15, 0), (0, .10)], (SX, YR + .62, SZ - .13), "rust", n=10, tint=(.45, .42, .4))
def letters(t, h, z, y, x, w):
    """Железные буквы на рейках, читаются от пути: слева направо — вдоль +Z."""
    n = 0
    for c in t:
        W, st = signs.F[c]
        for s in st:
            s = s[::3] + ([s[-1]] if (len(s) - 1) % 3 else []) if len(s) > 6 else s
            for a, b in zip(s, s[1:]):
                p, q = V3(z + a[0] * h, y - a[1] * h), V3(z + b[0] * h, y - b[1] * h); d = q - p; L = float(np.hypot(*d)); m = (p + q) / 2; n += 1; bl.box(f"let{n}", (.035, w, L + w * .7), (x, m[1], m[0]), "enamel", 0, (-math.degrees(math.atan2(d[1], d[0])), 0, 0), tint=(1., 1., .92))
        z += (W + .24) * h
    return z
WORD = "КІНЦЕВА"; LH = .46; WL = signs.width(WORD, LH, .24); LZ = 5 - WL / 2; LX = RX - HW - .10; letters(WORD, LH, LZ, YE + .66, LX, .062)
for y in (.17, .70): bl.box(f"rail{y}", (.03, .03, WL + .3), (LX + .035, YE + y, 5), "iron", 0, tint=(.6, .55, .5))
for k in (0, .5, 1): bl.box(f"post{k}", (.03, .72, .03), (LX + .06, YE + .32, LZ + WL * k), "iron", 0, tint=(.6, .55, .5))
sign("text.tt2", "timetable", (.70, .95), (ox0 - .012, FL + 1.55, 3.05), (0, -90, .6), .006, 2)
for o in list(bpy.data.objects):                                                    # задние грани, которых никто не увидит
    for k, d in (("dr", (0, 0, -1)), ("cell", (1, 0, 0)), ("seam", (0, -1, 0)), ("skirt", (0, -1, 0)), ("line", (0, -1, 0)), ("apron", (0, -1, 0)), ("tag", (0, -1, 0)), ("togb", (0, -1, 0)), ("sch", (0, 0, 1))):
        if o.type == "MESH" and o.name.startswith(k): hide(o, d)
def veil(n, o, U, V, k):
    m = bpy.data.materials.new("veil"); m.use_nodes = True; t = m.node_tree; q = t.nodes.new("ShaderNodeBsdfTransparent"); q.inputs[0].default_value = (k, k, k, 1); t.links.new(q.outputs[0], t.nodes["Material Output"].inputs[0]); a, b, c = V3(*o), V3(*U), V3(*V); bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in (a, a + b, a + b + c, a + c)]); bl.obj("tmp.veil" + n, bm, m, smooth=0)
veil("w", (GL[0], SILL, Z1 + .03), (5, 0, 0), (0, LIN - SILL, 0), .95); veil("e", (EX[0], FL, Z0), (2, 0, 0), (0, LIN - FL, 0), .95); veil("x", (X0, FL, PZ[0]), (0, 0, 2), (0, LIN - FL, 0), .95)
# улица внутри: луна сквозь переплёт ложится на пол, из проёмов тянет серым
MO = np.array([7.56, 5.84, 20.7]); bl.lamp("sky.moon", tuple(MO), 42000, .015, (1, 1, 1), 26, (12, .6, 8.5)); f_ = .15                  # у источника маска по форме окна: стена вокруг него остаётся ночной
ma, mb = (MO + f_ * (np.array(q) - MO) for q in ((GL[0] + .03, SILL + .03, OUT_[3]), (GL[1] - .03, LIN - .03, OUT_[3])))
for n, (xa, xb, ya, yb) in enumerate(((ma[0] - 2, ma[0], ma[1] - 2, mb[1] + 2), (mb[0], mb[0] + 2, ma[1] - 2, mb[1] + 2), (ma[0], mb[0], ma[1] - 2, ma[1]), (ma[0], mb[0], mb[1], mb[1] + 2))): bl.box(f"tmp.gobo{n}", (xb - xa, yb - ya, .004), ((xa + xb) / 2, (ya + yb) / 2, ma[2]), "coal", 0)
bl.area("sky.w", (12, FL + 1.55, Z1 + .02), (12, FL + .6, 0), (4.8, 1.2), 25, (1, 1, 1)); bl.area("sky.e", (9, FL + 1.1, Z0 - .02), (9, FL + .4, 0), (1.9, 2.1), 22, (1, 1, 1)); bl.area("sky.x", (X0 - .02, FL + 1.1, 5), (12, FL + .4, 5), (1.9, 2.1), 22, (1, 1, 1))
# ---------- только для проб: предметы, которые живут отдельно, и земля ----------
bl.box("tmp.g", (60, .2, 60), (6, FL - .14, 4), "gravel", 0, tint=(.45, .48, .42))
bl.lathe("tmp.cup", [(0, .004), (.034, .004), (.041, .004), (.044, .08), (.041, .08), (.037, .01), (0, .01)], (9.5, DY, 7.2), "enamel", n=20, tint=(1.1, 1.15, 1.2))
bl.box("tmp.seat", (.42, .035, .42), (13.4, FL + .46, 6.6), "planks", .008, tint=(.85, .72, .58)); bl.box("tmp.sb", (.40, .30, .025), (13.4, FL + .82, 6.40), "planks", .008, tint=(.85, .72, .58))
for a in (-.17, .17):
    for b in (-.17, .17): bl.cyl(f"tmp.l{a}{b}", (13.4 + a, FL, 6.6 + b), (13.4 + a, FL + (.96 if b < 0 else .45), 6.6 + b), .017, "planks", n=7, tint=(.7, .58, .47))
DENS.update({"wo": .45, "roof": .25, "seam": .12, "soff": .3, "under": .2, "fas": .2, "gable": .3, "barge": .15, "ridge": .1, "gut": .15, "dwn": .2, "chim": .15, "pl": .3, "apron": .4, "let": .35, "rail": .2, "post": .2, "ceil": .7, "floor": 1.1, "cellv": .7, "cellh": .8, "cells": .9, "file": .8, "dr": .7, "desk.b": .4, "skirt": .4, "line": .3, "beam": .6, "text": 1.6, "st": .8, "br": .3, "wi": 1.})
G_ = FL + 1.62
if "top" in sys.argv:                                                              # план: без крыши и потолка
    for o in bpy.data.objects: o.hide_render = o.name.startswith(("roof", "seam", "soff", "fas", "gable", "barge", "ridge", "gut", "dwn", "ceil", "beam", "chim", "let", "rail", "post", "w.", "run", "swc", "wo", "shade", "socket"))
    s_ = bl.area("sky.top", (11, 14, 0), (11, 0, 0), (12, 20), 1500, (1, 1, 1)); bl.shot("out/office-top.png", (11.01, 17.5, 0), (11, FL, 0), fov=62, size=(1194, 834), samples=64, exposure=.4); bpy.data.objects.remove(s_)
    for o in bpy.data.objects: o.hide_render = False
if "count" in sys.argv:
    from collections import Counter; import re; c = Counter()
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.name.startswith("tmp."): o.data.calc_loop_triangles(); c[re.match(r"[a-z]+(\.[a-z]+)?", o.name)[0]] += len(o.data.loop_triangles)
    bl.log("треугольников", sum(c.values()), c.most_common(40))
finish("office", {"a": ((-.4, G_, 15.5), (8.5, 1.1, 2.)), "b": ((8.7, G_, -8.0), (9.3, .35, 0)), "c": ((7.1, G_, -.3), (12.6, .05, 7.6)), "d": ((13.9, G_, 3.0), (6.6, .1, 4.6)), "e": ((8.9, G_, -4.0), (10.5, .35, -2.2)), "f": ((.6, G_, 1.2), (6.6, .9, 5.4)), "g": ((11.4, G_, 5.9), (11.6, -.2, 7.6))}, 512, 256)
