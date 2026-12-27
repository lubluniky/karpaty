"""Ходовая 0-8-0: рама, колёса, цилиндры, дышла, кулиса, рессоры, тормоза, буферный брус, скотоотбойник, подножки, сцепка.
Подвижное — mv.*, оси и формулы в MOTION.md (числа берутся отсюда же)."""
import math, bmesh, numpy as np
from mathutils import Vector
from . import forge as F
from .forge import lath, plate, rivs, hexes, box, beam, cyl, pipe, flange, rrect, circ, side, front, line, mix, fbm, grime, V, BLACK, RUSTY, RED, SOOT
from .ext import GRIP, COPPER, burnt, bulb
from kit import bl
R, YA, CR = .35, .35, .18                                   # радиус по кругу катания, высота оси, вынос кривошипа
AX = (1.55, .50, -.55, -1.60)                               # оси колёс 1–4; ведущая вторая
XR, XM, XC, XE = .528, .610, .620, .700                     # спарник, шатун, цилиндр, кулиса
LM, ZX = 1.40, 1.90                                         # длина шатуна, середина хода крейцкопфа
EC, YL, ZL, LF, RV = .075, .76, 1.20, .41, .14              # эксцентрик, качание кулисы, плечо вниз, плечо золотника; пятка на высоте оси, тогда train.ts точен
LE = math.hypot(ZL - AX[1], YA - (YL - LF))                 # длина эксцентриковой тяги
REDW = (.24, .050, .036); OILY = (.86, .80, .74)
def cd(s, d=0.): t = math.radians((0 if s > 0 else 90) + d); return V(0, math.cos(t), math.sin(t))      # куда смотрит кривошип в покое; правая сторона на 90° вперёд
def wheelfn(p, n):
    c = mix(REDW, (.10, .075, .055), (fbm(p, 6., 4) - .32) * 2.2); r = np.hypot(p[:, 1] - YA, 0 * p[:, 0]); return c * (.5 + .8 * fbm(p, 9., 1))[:, None]
def mv(name, parts, at, rx=0.):
    o = bl.origin(bl.join("mv." + name, parts), at); o.rotation_euler.x = rx; return o
def wheelset(i, z):
    p = [cyl(f"ax{i}", (-.36, YA, z), (.36, YA, z), .05, "iron", (.3, .27, .25), 10)]
    for s in (-1, 1):
        c, w, k = V(0, YA, z), (s, 0, 0), f"{i}{s}"; d = cd(s); pin = c + d * CR
        p.append(lath("tyre" + k, [(.378, .362), (.352, .378), (.349, .458), (.304, .462), (.298, .425)] if F.Q == 0 else [(.376, .345), (.350, .46), (.300, .462)] if F.Q < 2 else [(.36, .345), (.35, .46), (0, .46)], c, w, "iron" if F.Q < 2 else "paint", 22, base=(1, .96, .92) if F.Q < 2 else (.12, .09, .08), var=.2))
        if F.Q == 2: continue
        p.append(lath("hub" + k, [(.078, .44), (.076, .470), (.052, .478), (0, .497)][::1 if not F.Q else 3], c, w, "paint", 8, fn=wheelfn)); m = 10 if not F.Q else 6
        bm = bmesh.new()
        for j in range(m):
            t = 2 * math.pi * (j + .5) / m; a = V(0, math.cos(t), math.sin(t)); b = V(0, -a.z, a.y); q = []
            for r, h, x0, x1 in ((.06, .030, .395, .452), (.306, .021, .405, .446)): q.append([bm.verts.new(c + a * r + b * y * h + V(s * x, 0, 0)) for x, y in ((x0, -1), (x1, -.55), (x1, .55), (x0, 1))])
            for u in range(3): bm.faces.new((q[0][u], q[0][u + 1], q[1][u + 1], q[1][u]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = bl.obj("sp" + k, bm, "paint", smooth=40); bl.paint(o, (1, 1, 1), 0, fn=wheelfn); p.append(o)
        # противовес напротив кривошипа и щека пальца
        a0 = math.atan2(d.z, d.y) + math.pi; big = .95 if i == 2 else .62; A = [a0 - big + 2 * big * j / 5 for j in range(6)]; pts = [(z + .302 * math.sin(t), YA + .302 * math.cos(t)) for t in A] + [(z + .302 * math.cos(big) * .92 * math.sin(a0) + e * .16 * math.cos(a0), YA + .302 * math.cos(big) * .92 * math.cos(a0) - e * .16 * math.sin(a0)) for e in (1, -1)]
        if F.Q: continue
        p.append(plate("cw" + k, pts, [], side(s, .464), .04, "paint", fn=wheelfn)); p.append(lath("boss" + k, [(.060, .44), (.058, .475), (.030, .478), (.030, .555 if i != 2 else .665)] + ([(.042, .556), (0, .570)] if i != 2 else [(0, .665)]), pin, w, "iron", 7, base=(.7, .65, .6)))
        if i == 2 and not F.Q:
            e = c + cd(s, -90) * EC; p.append(beam("rc" + k, pin + V(s * .672, 0, 0), e + V(s * .672, 0, 0), .022, .05, "steel", OILY, (0, 1, .01))); p.append(cyl("rcp" + k, e + V(s * .66, 0, 0), e + V(s * .725, 0, 0), .018, "steel", OILY, 8))
    return mv(f"wheel{i}", p, (0, YA, z))
def tilt(o, at, a):
    """Повернуть сетку вокруг поперечной оси через точку at: наклон покоя остаётся в сетке, у узла поворота нет, как ждёт train.ts."""
    bl.origin(o, at); o.data.transform(bl.Matrix.Rotation(a, 4, "X"))
def moves():
    """Слова для client/src/art/train.ts: кто как ходит. Фаза 0 — кривошип вверху; правая сторона на 90° впереди."""
    m = {f"wheel{i}": {"wheel": R} for i in range(1, 5)}; h = math.pi / 2
    for e, p in (("l", 0.), ("r", h)): m.update({"rod_" + e: {"crank": [CR, p]}, "main_" + e: {"rod": [CR, LM, p]}, "piston_" + e: {"piston": [CR, LM, p]}, "ecc_" + e: {"rod": [EC, LE, p - h]}, "link_" + e: {"swing": [EC, LE, p - h, LF]}, "valve_" + e: {"piston": [EC * RV / LF, 9., p - h]}})
    return {k: {a: [round(x, 5) for x in b] if isinstance(b, list) else b for a, b in v.items()} for k, v in m.items()}
def rods():
    for s in (-1, 1):
        e = "l" if s > 0 else "r"; d = cd(s) * CR; o = V(s * XR, YA, AX[1]) + d; p = []; x = V(s, 0, 0)
        # спарник: три звена, головки с маслёнками, выборка по лицу
        for j, (a, b) in enumerate(zip(AX, AX[1:])): p.append(beam(f"cr{e}{j}", V(s * XR, o.y, a + d.z), V(s * XR, o.y, b + d.z), .028, .066, "steel", OILY)); p += [plate(f"crf{e}{j}", rrect(b + d.z + .09, o.y - .017, a + d.z - .09, o.y + .017, .015), [], side(s, XR + .0146), 0, "steel", base=(.20, .17, .14))] if not F.Q else []
        for j, a in enumerate(AX): p.append(lath(f"crb{e}{j}", [(.054, -.016), (.054, .024), (0, .028)], V(s * XR, o.y, a + d.z), x, "steel", 10, base=OILY)); p += [cyl(f"cro{e}{j}", (s * XR, o.y + .05, a + d.z), (s * XR, o.y + .083, a + d.z), .013, "brass", (.6, .5, .4), 6)] if not F.Q else []
        mv(f"rod_{e}", p, o)
        # шатун: из пальца к крейцкопфу, в покое наклонён
        q = V(s * XM, YA, AX[1]) + d; t = beam(f"mr{e}", q, q + V(0, 0, LM), .026, .058, "steel", OILY, bevel=.004); p = [t, box(f"mrb{e}", (.046, .118, .14), q, "steel", OILY, .010), lath(f"mre{e}", [(.044, -.020), (.044, .020), (0, .022)], q + V(0, 0, LM), x, "steel", 12, base=OILY)]
        if not F.Q: p += [plate(f"mrf{e}", rrect(q.z + .12, q.y - .014, q.z + LM - .08, q.y + .014, .012), [], side(s, XM + .0136), 0, "steel", base=(.20, .17, .14)), cyl(f"mro{e}", q + V(0, .055, 0), q + V(0, .10, 0), .016, "brass", (.6, .5, .4), 7), box(f"mrk{e}", (.052, .13, .016), q + V(0, 0, .05), "iron", GRIP, .003)]
        bl.join("mv.main_" + e, p); tilt(bl.DATA.objects["mv.main_" + e], q, math.asin(d.y / LM)); zc = q.z + math.sqrt(LM ** 2 - d.y ** 2); c = V(s * XC, YA, zc); bl.origin(bl.DATA.objects["mv.main_" + e], V(s * XM, YA, zc))
        # крейцкопф со скалкой
        p = [box(f"xh{e}", (.030, .135, .15), c + V(s * .040, 0, 0), "steel", OILY, .008)] + [box(f"xs{e}{u}", (.080, .022, .19), c + V(0, u * .070, 0), "steel", (.5, .46, .42)) for u in (-1, 1)] + [cyl(f"xr{e}", c + V(0, 0, .05), c + V(0, 0, .50), .023, "steel", (1, .97, .92), 10), lath(f"xp{e}", [(.032, .052), (.032, .068), (0, .070)], c, x, "steel", 10, base=OILY)]
        mv(f"piston_{e}", p, c)
        if F.Q: continue
        # кулиса, тяга эксцентрика, золотниковая тяга
        E = V(s * XE, YA, AX[1]) + cd(s, -90) * EC; fy = YL - LF; fz = E.z + math.sqrt(LE ** 2 - (fy - E.y) ** 2); dz = fz - ZL; phi = math.asin(dz / LF)
        mv(f"ecc_{e}", [beam(f"er{e}", E, E + V(0, 0, LE), .018, .036, "steel", OILY)] + [lath(f"erb{e}{j}", [(.032, -.016), (.032, .016), (0, .017)], E + V(0, 0, j * LE), x, "steel", 8, base=OILY) for j in (0, 1)], E); tilt(bl.DATA.objects["mv.ecc_" + e], E, math.asin((E.y - fy) / LE)); bl.origin(bl.DATA.objects["mv.ecc_" + e], V(s * XE, fy, fz))
        L = V(s * XE, YL, ZL); arc = [(ZL + .02 + .035 * ((h / .17) ** 2) + b, YL + h) for b, hs in ((-.030, (-.19, -.10, 0, .10, .19)), (.030, (.19, .10, 0, -.10, -.19))) for h in hs]; slot = [(a - (.018 if j < 5 else -.018) * -1, b * 1.) for j, (a, b) in enumerate(arc)]; slot = [(ZL + .02 + .035 * ((h / .17) ** 2) + b, YL + h) for b, hs in ((-.012, (-.15, 0, .15)), (.012, (.15, 0, -.15))) for h in hs]
        mv(f"link_{e}", [plate(f"lk{e}", arc, [slot], side(s, XE + .016), .032, "steel", base=OILY, back=True), beam(f"lkf{e}", (s * XE, YL - .17, ZL + .03), (s * XE, fy, ZL), .020, .044, "steel", OILY, (0, 0, 1)), lath(f"lkt{e}", [(.034, .018), (.034, .040), (0, .042)], L, x, "steel", 8, base=OILY), lath(f"lkp{e}", [(.026, -.03), (.026, .03), (0, .032)], V(s * XE, fy, ZL), x, "steel", 8, base=OILY)], L); tilt(bl.DATA.objects["mv.link_" + e], L, -phi)
        yv = YL - RV; mv(f"valve_{e}", [beam(f"vr{e}", (s * (XE - .028), yv, ZL + .02), (s * (XE - .028), yv, 2.06), .016, .034, "steel", OILY), cyl(f"vs{e}", (s * (XE - .028), yv, 2.03), (s * (XE - .028), yv, 2.36), .014, "steel", (1, .97, .92), 8), box(f"vx{e}", (.045, .06, .07), (s * (XE - .028), yv, 2.05), "steel", OILY)], (s * (XE - .028), yv, ZL)); bl.DATA.objects["mv.valve_" + e].data.transform(bl.Matrix.Translation(bl.G((0, 0, dz * RV / LF))))
def frame():
    fr = [(-3.52, .56), (-1.95, .56), (-1.80, .44), (1.75, .44), (1.90, .52), (3.44, .52), (3.44, .98), (-3.52, .98)]
    for s in (-1, 1):
        e = "l" if s > 0 else "r"; plate("frame" + e, fr, [circ(z, .70, .10, 9) for z in (-1.07, -.02, 1.02)] if not F.Q else [], side(s, .315), .028, "paint", 0, base=(.15, .040, .032))
        if F.Q == 2: continue
        for i, z in enumerate(AX):
            # рессора и хомут, букса
            for j, l in enumerate((.60, .34)[::1 if not F.Q else 3]): box(f"leaf{e}{i}{j}", (.055, .013, l), (s * .365, .905 - j * .0145, z), "iron", (.50, .40, .34), 0)
            if not F.Q:
                box(f"buckle{e}{i}", (.070, .085, .055), (s * .365, .885, z), "iron", (.40, .33, .29))
                for u in (-1, 1): beam(f"hang{e}{i}{u}", (s * .365, .915, z + u * .285), (s * .365, .74, z + u * .285), .016, .026, "iron", (.35, .3, .27), (0, 0, 1), 0)
            # колодка и подвеска, сзади по ходу
            b = z - .02; A = [math.radians(a) for a in (-118, -103, -88, -73, -62)]; g = [(z + r * math.sin(a), YA + r * math.cos(a)) for r, q in ((.358, A[::2]), (.408, A[::-2])) for a in q]
            if not F.Q: plate(f"shoe{e}{i}", g, [], side(s, .452), .07, "iron", base=(.42, .30, .24)); beam(f"shoeh{e}{i}", (s * .418, YA + .02, z - .395), (s * .418, .86, z - .36), .018, .038, "iron", (.35, .3, .27), (0, 0, 1), 0)
        if not F.Q: pipe("brakerod" + e, [(s * .43, .215, 1.10), (s * .43, .215, -2.05)], .014, "iron", (.45, .38, .33), 5)
        # подвес кулисы, реверсивный вал, скоба параллелей
        if not F.Q: box("linkb" + e, (.022, .36, .13), (s * (XE + .040), .925, ZL), "paint", (.09, .08, .08)); box("linkb2" + e, (.40, .05, .10), (s * .53, 1.07, ZL), "paint", BLACK); cyl("linkpin" + e, (s * (XE - .03), YL, ZL), (s * (XE + .075), YL, ZL), .020, "iron", GRIP, 8); beam("rev" + e, (s * .82, .98, ZL - .10), (s * .82, 1.02, ZF_CAB), .016, .045, "iron", (.45, .4, .36)); 
        for u in (-1, 1): beam(f"guide{e}{u}", (s * XC, YA + u * .094, 1.60), (s * XC, YA + u * .094, 2.24), .050, .024, "steel", (.8, .76, .7))
        box("guideb" + e, (.075, .30, .035), (s * (XC + .010), YA + .02, 1.60), "iron", (.38, .33, .3)); box("guideb2" + e, (.36, .36, .035), (s * .475, .79, 1.60), "iron", (.32, .28, .25))
    # поперечины рамы, зольник с жаром, буксы не видны
    for z in (-1.9, 2.0): box(f"cross{z}", (.60, .30, .03), (0, .72, z), "paint", BLACK, 0)
    box("ashpan", (.50, .46, 1.02), (0, .70, -.42), "rust", (.30, .27, .25), .01, taper=(1., .8)); 
    if F.Q < 2: g = bl.box("glow.ember", (.34, .022, .010), (0, .60, .108), bl.emissive("glow", (1, .32, .06), 14), 0); beam("ashdoor", (-.24, .66, .115), (.24, .66, .115), .012, .09, "rust", (.42, .33, .28))
    box("bellyplate", (.62, .03, 2.7), (0, 1.03, .9), "paint", (.05, .05, .05), 0)
ZF_CAB = -.94
def cylinders():
    for s in (-1, 1):
        e = "l" if s > 0 else "r"; c = V(s * XC, YA, 2.55); fn = grime(BLACK, .55, 1.2, s + 11); lath("cyl" + e, [(.045, -.36), (.06, -.325), (.182, -.305), (.182, -.28), (.202, -.278), (.202, 0), (.202, .278), (.182, .28), (.180, .302), (.11, .318), (.08, .342), (0, .345)] if not F.Q else [(.05, -.33), (.19, -.29), (.20, .29), (.12, .32), (0, .33)], c, (0, 0, 1), "paint", 20, fn=fn)
        lath("chest" + e, [(.03, -.33), (.04, -.27), (.105, -.25), (.105, .25), (.085, .265), (0, .28)] if not F.Q else [(.10, -.26), (.10, .26), (0, .27)], (s * (XC + .015), YL - RV + .01, 2.55), (0, 0, 1), "paint", 13, fn=fn); box("chestweb" + e, (.17, .22, .46), (s * XC, .58, 2.55), "paint", (.07, .068, .068), .01); box("cylweb" + e, (.36, .46, .42), (s * .45, .60, 2.55), "paint", (.06, .058, .058), .01)
        if F.Q == 2: continue
        for z in (.235,): lath(f"cband{e}{z}", [(.200, z), (.2105, z + .003), (.2105, z + .030)], c, (0, 0, 1), "iron", 20, base=(.42, .36, .32))
        for zz, r, n in ((.300, .152, 10),): rivs(f"cnut{e}{zz}", [c + V(r * math.sin(2 * math.pi * (i + .5) / n), r * math.cos(2 * math.pi * (i + .5) / n), zz + .003) for i in range(n)], (0, 0, 1), "rust", .017, (.75, .66, .60), h=.9)
        rivs(f"vnut{e}", [V(s * (XC + .015) + .085 * math.sin(2 * math.pi * i / 6), YL - RV + .01 + .085 * math.cos(2 * math.pi * i / 6), 2.55 + .264) for i in range(6)], (0, 0, 1), "rust", .014, (.75, .66, .60), h=.9)
        pipe("steam" + e, [(s * .42, 1.62, 2.62), (s * .62, 1.42, 2.62), (s * .635, .72, 2.60)], .058, "rust", (1, 1, 1), 9, .22, 3, fn=burnt); flange("steamf" + e, (s * .635, .775, 2.60), (0, 1, 0), .095, .018, 0, "rust", (.34, .28, .25), 9)
        if not F.Q:
            for z in (2.32, 2.78): pipe(f"cock{e}{z}", [(s * (XC + .05), .16, z), (s * (XC + .05), .115, z), (s * (XC + .07), .10, 3.02 if z > 2.5 else 2.90)], .012, "brass", (.42, .28, .20), 4, .03, 1)
            lath("lubri" + e, [(.03, 0), (.045, .02), (.045, .07), (.02, .085), (0, .105)], (s * (XC + .015), .765, 2.40), (0, 1, 0), "brass", 7, base=(.5, .45, .38))
def ends():
    red = lambda s0: (lambda p, n: mix((.25, .040, .028), (.10, .062, .042), (fbm(p * np.array([1, .35, 1.]), 5., s0) - .36) * 2.6 + np.clip(.72 - p[:, 1], 0, 1) * 1.0) * (.55 + .7 * fbm(p, 3., s0 + 3))[:, None])
    # передний мостик, буферный брус, стойка дымовой коробки
    tread = lambda p, n: mix((.24, .20, .17), (.72, .68, .63), (fbm(p, 4., 12) - .42) * 2.4) * .8
    plate("deck", [(-1.02, 2.06), (1.02, 2.06), (1.02, 3.50), (-1.02, 3.50)], [], lambda u, v, d: (u, 1.0 - d, v), .02, "iron", .27, tread)
    o = box("saddle", (.70, .42, .72), (0, 1.19, 2.86), "rust", (.30, .27, .25), .01, taper=(1.25, 1.)); bl.paint(o, fn=burnt)
    for zf, k, q in ((3.50, 1, "f"), (-3.62, -1, "b")):
        plate("beam" + q, rrect(-1.04, .50, 1.04, .985, .03), [], front(zf + k * .02, k), .04, "paint", .24, red(3 if k > 0 else 9))
        if F.Q == 2: continue
        z = zf + k * .02; box("beamt" + q, (2.08, .030, .10), (0, .985, zf - k * .03), "paint", BLACK)
        rivs("beamr" + q, [(x, y, z) for y in (.55, .935) for x in np.arange(-.98, .99, .196)] + [(sx * x, y, z) for sx in (-1, 1) for x in (.27, .33) for y in (.65, .75, .84)], (0, 0, k), "paint", .015, (.17, .045, .034))
        # центральный буфер с проушиной и цепями
        zb = 3.80 if k > 0 else -4.02; plate("bpad" + q, rrect(-.17, .50, .17, .84, .04), [], front(z + k * .022, k), .022, "iron", base=(.42, .32, .27)); cyl("bstem" + q, (0, .67, z), (0, .67, zb - k * .06), .055, "iron", (.55, .46, .40), 12); lath("bhead" + q, [(.055, -.10), (.185, -.030), (.188, -.004), (.11, .008), (0, .010)], (0, .67, zb - k * .010), (0, 0, k), "iron", 16, base=(.72, .62, .54), var=.1); box("bslot" + q, (.15, .055, .012), (0, .67, zb - k * .002), "iron", (.06, .05, .05), 0); cyl("bpin" + q, (0, .60, zb - k * .055), (0, .90, zb - k * .055), .017, "steel", OILY, 8); cyl("bpinh" + q, (0, .895, zb - k * .055), (0, .92, zb - k * .055), .032, "steel", OILY, 8)
        if not F.Q:
            for s in (-1, 1):
                a, n = V(s * .33, .70, z + k * .02), 4; box(f"eye{q}{s}", (.05, .09, .05), a, "iron", (.45, .36, .31))
                for j in range(n):
                    t0, t1 = j / n, (j + 1) / n; f = lambda t: V(s * (.33 - .10 * t), .66 - .30 * math.sin(math.pi * t * .62), z + k * (.045 + .05 * t)); u, w = f(t0), f(t1); m = (w - u) * .18; beam(f"ch{q}{s}{j}", u - m, w + m, .012 if j % 2 else .036, .036 if j % 2 else .012, "iron", (.45, .34, .28), (0, 0, 1), 0)
            pipe("hose" + q, [(-.52, .95, z), (-.52, .95, z + k * .09), (-.52, .70, z + k * .11), (-.44, .52, z + k * .10), (-.36, .62, z + k * .08)], .021, "bakelite", (.5, .5, .5), 5, .07, 1)
    # фонари на мостике
    for s in (-1, 1):
        c = V(s * .82, 1.20, 3.38); lath(f"mark{s}", [(0, -.10), (.055, -.10), (.074, -.085), (.074, .035), (.084, .040), (.084, .062), (.066, .062)], c, (0, 0, 1), "paint", 11, fn=grime((.07, .066, .062), 0, 1.3))
        if F.Q == 2: continue
        lath(f"markv{s}", [(.04, .07), (.055, .105), (0, .137)], c + V(0, 0, -.02), (0, 1, 0), "paint", 8, base=(.07, .062, .055)); beam(f"marki{s}", c + V(0, -.07, -.03), V(s * .82, 1.0, 3.35), .035, .014, "iron", (.4, .34, .3), (0, 0, 1)); box(f"markf{s}", (.10, .012, .12), (s * .82, 1.006, 3.35), "iron", (.4, .34, .3))
        o = lath(f"tmpg{s}", [(.066, .046), (.04, .058), (0, .062)], c, (0, 0, 1), "steel", 12); o.data.materials.clear(); o.data.materials.append(bl.glass("glass", .25)); GL.append(o); bl.join("glow.lamp.mark", [bl.DATA.objects.get("glow.lamp.mark"), bulb("glow.m", c + V(0, 0, .012), .016, (1, .55, .22), 30)])
    # скотоотбойник: решётка клином
    if F.Q < 2:
        tip = lambda x: V(x, .115, 3.80 - .24 * (abs(x) / .74) ** 1.15); N = 6 if not F.Q else 3
        for i in range(-N, N + 1): x = .74 * i / N; beam(f"cow{i}", (x * .92, .50, 3.515), tip(x) + V(0, .01, 0), .026, .040, "paint", (.075, .058, .050), (0, 0, 1), 0)
        for s in (-1, 1):
            q = [tip(s * .74 * j / 3) for j in range(4)]
            for j in range(3): beam(f"cowb{s}{j}", q[j], q[j + 1], .045, .050, "iron", (.42, .32, .27))
            beam(f"cows{s}", (s * .62, .50, 3.40), tip(s * .74), .03, .05, "paint", (.075, .058, .050), (0, 0, 1), 0)
def pump():
    """Паровоздушный насос на мостике справа от дымовой коробки."""
    if F.Q == 2: return
    c = V(-.86, 1.0, 2.74); lath("pump", [(.115, .02), (.115, .05), (.095, .055), (.095, .29), (.115, .295), (.115, .33), (.045, .335), (.045, .445), (.10, .45), (.10, .475), (.085, .48), (.085, .72), (.10, .725), (.10, .755), (0, .85)], c, (0, 1, 0), "paint", 10, fn=grime((.05, .048, .048), 1.3, 1., 7)); box("pump.f", (.22, .03, .22), c + V(0, .012, 0), "paint", BLACK)
    if not F.Q: lath("pump.fins", [(.095, .11), (.113, .135), (.095, .16), (.113, .185), (.095, .21)], c, (0, 1, 0), "paint", 11, base=(.09, .085, .08)); pipe("pump.p", [c + V(.07, .80, 0), (-.70, 1.96, 2.74), (-.62, 2.10, 2.74)], .018, "brass", COPPER, 6, .06, 2); pipe("pump.q", [c + V(-.05, .20, -.08), (-.96, 1.20, 2.40), (-.98, 1.04, 2.30), (-.98, 1.04, -.94)], .016, "paint", (.10, .08, .07), 5, .08, 2)
def steps():
    for s in (-1, 1):
        e = "l" if s > 0 else "r"
        box("sill" + e, (.07, .10, 2.38), (s * 1.105, .955, -2.13), "paint", (.075, .07, .07), .004)
        if F.Q == 2: continue
        for y, w in ((.36, .24), (.70, .20)):
            x = s * (1.15 + (.06 if y < .5 else .02)); box(f"step{e}{y}", (w, .028, .50), (x, y, -2.0), "iron", (.72, .64, .57), .005, fn=lambda p, n: .55 + .7 * fbm(p, 7., 4)); 
            if not F.Q: beam(f"stept{e}{y}", (x - s * w / 2, y + .05, -2.25), (x - s * w / 2, y + .05, -1.75), .008, .10, "paint", BLACK, (0, 1, 0), 0)
        for z in (-2.255, -1.745): plate(f"steph{e}{z}", [(s * 1.06, .33), (s * 1.12, .33), (s * 1.15, .95), (s * 1.06, .95)] if s > 0 else [(s * 1.12, .33), (s * 1.06, .33), (s * 1.06, .95), (s * 1.15, .95)], [], front(z + .006), .012, "paint", base=(.065, .055, .048), back=True)
        # лесенка на бак спереди, чтобы подняться на обход
        for y in (1.18, 1.42, 1.66): pipe(f"rung{e}{y}", [(s * .74, y, 2.05), (s * .74, y, 2.13), (s * 1.0, y, 2.13), (s * 1.0, y, 2.05)] if y > 1.44 else [(s * .74, y, 1.95 if y < 1.3 else 2.04), (s * .74, y, 2.13), (s * 1.0, y, 2.13), (s * 1.0, y, 1.95 if y < 1.3 else 2.04)], .013, "iron", GRIP, 5, .02, 1) if y > 1.44 else None
        pipe("grab" + e, [(s * 1.04, TT_, 1.98), (s * 1.04, TT_ + .55, 1.98), (s * 1.04, TT_ + .55, 1.62), (s * 1.04, TT_, 1.62)], .014, "iron", GRIP, 5, .06, 1)
    plate("reardeck", [(-1.04, -3.66), (1.04, -3.66), (1.04, -3.32), (-1.04, -3.32)], [], lambda u, v, d: (u, 1.05 - d, v), .02, "iron", .3, lambda p, n: mix((.24, .20, .17), (.72, .68, .63), (fbm(p, 4., 12) - .42) * 2.4)); box("cabfloor", (2.2, .05, 2.38), (0, .99, -2.13), "paint", (.05, .05, .05), 0)
TT_ = 1.85; GL = []
def build():
    GL.clear(); frame(); cylinders(); ends(); pump(); steps()
    g = bl.DATA.objects.get("glass.headlight")
    if g: bl.join("glass.lamps", [g] + GL)
    for i, z in enumerate(AX): wheelset(i + 1, z)
    if F.Q < 2: rods()
