"""Карпатский лесной танк-паровоз 0-8-0, 760 мм, снаружи. Образцы: CFF 763/764 (Вишеу), Кп-4. +X левый борт, вперёд +Z, y=0 головка рельса.
Верх (котёл, труба, прожектор, баки, будка) здесь, ходовая в gear.py."""
import math, random, numpy as np
from mathutils import Vector
from . import forge as F
from .forge import lath, plate, rivs, hexes, box, beam, cyl, pipe, flange, rrect, circ, side, front, line, mix, fbm, noise, grime, V, BLACK, RUSTY, RED, SOOT, LIME
from kit import bl
RC, RB, RS = 1.95, .59, .625                 # ось котла, обшивка, дымовая коробка
ZF, ZB, WX = -.940, -3.320, 1.150            # будка снаружи: перед, зад, борт
T0, T1, TX0, TX1, TT = -.94, 2.05, .56, 1.10, 1.85   # баки: по длине, по ширине, верх
GRIP = (.75, .72, .68); PIPE = (.10, .10, .105); COPPER = (.62, .36, .24)
def on(a, z, r=RB): a = math.radians(a); return V(r * math.sin(a), RC + r * math.cos(a), z)      # точка на котле: угол от верха, + к левому борту
def boilerskin(p, n):
    st = np.stack([p[:, 0] * .3, p[:, 1] * .15, p[:, 2]], 1); a = fbm(st, 6., 3); c = mix((.95, .95, .97), (.42, .36, .32), (a - .42) * 2.6); return c * (.62 + .6 * fbm(p, 2.3, 8))[:, None] * (1 - .4 * np.clip(n[:, 1], 0, 1) * fbm(p, 4, 2))[:, None]
def burnt(p, n):
    """Дымовая коробка и труба: краска выгорела, сажа и ржавчина."""
    a = fbm(p * np.array([1, .35, 1.]), 4.5, 11); b = fbm(p, 2., 4); return mix((.20, .21, .23), (.85, .72, .62), (a - .50) * 2.4 + (b - .6) * .8) * (.55 + .7 * b)[:, None]
def drip(name, a, z, L, w, layer="rust", base=(.27, .24, .21)):
    """Накипь или мазут потёком по котлу: рваный узкий язык вниз от точки (угол, z)."""
    if F.Q: return
    import bmesh; rnd = random.Random(name); bm = bmesh.new(); s = 1 if a > 0 else -1; q = []; n = 5
    for i in range(n + 1): t = i / n; ww = w * (.35 + .65 * (1 - t) ** 1.5) * (1 if i < n else .1) * (.8 + .4 * rnd.random()) / 2.6; zz = z + rnd.uniform(-.2, .2) * w; b = a + s * math.degrees(L * t / RB); q.append((bm.verts.new(on(b, zz - ww - .0008, RB + .0016)), bm.verts.new(on(b, zz + ww + .0008, RB + .0016))))
    for (c, d), (e, f) in zip(q, q[1:]): bm.faces.new((c, d, f, e) if s > 0 else (c, e, f, d))
    o = bl.obj(name, bm, layer); bl.paint(o, base, .2, fn=lambda p, n: .55 + .6 * noise(p, 30.))
def bulb(name, at, r, color, power):
    """Нить лампы: восьмигранник вместо шара."""
    o = lath(name, [(0, -r), (r, 0), (0, r)], at, (0, 0, 1), "steel", 6, exact=True); o.data.materials.clear(); o.data.materials.append(bl.emissive("glow", color, power)); return o
def boiler():
    N = {0: 8, 1: 4, 2: 1}[F.Q]; lath("barrel", [(RB - .19, .006), (RB - .012, .006)] + [(RB, .006 + i * 2.994 / N) for i in range(N + 1)], (0, RC, ZF), (0, 0, 1), "boiler", 26, (-106, 106), fn=boilerskin); lath("barrel2", [(RB, 0), (RB, .20), (RB, .40)][::2], (0, RC, T1), (0, 0, 1), "boiler", 34, fn=boilerskin)
    if F.Q < 2:
        for i, z in enumerate((-.90, -.20, .42, 1.12, 1.80)): lath(f"band{i}", [(RB - .002, 0), (RB + .010, .003), (RB + .010, .050)], (0, RC, z), (0, 0, 1), "boiler", 14, (-104, 104), base=(.55, .5, .46), var=.3)
    # лючки промывки и накипь под ними
    for i, (a, z) in enumerate(((52, -.55), (-52, -.55), (58, .15), (-58, .15), (50, 1.45), (-50, 1.45))):
        p = on(a, z); w = p - V(0, RC, z); 
        if not F.Q: lath(f"plug{i}", [(.042, 0), (.042, .010), (.026, .012), (.022, .034), (0, .034)], p, w, "brass", 6, base=(.36, .33, .28)); drip(f"lime{i}", a + (5 if a > 0 else -5), z, .24 + .08 * (i % 3), .05 + .02 * (i % 2)); drip(f"limeb{i}", a + (6 if a > 0 else -6), z + .03, .16, .02, base=(.55, .47, .38))
    # сухопарник, песочница, наливная горловина
    dome = lambda n, z, r, y1, layer="boiler", fn=boilerskin: lath(n, [(r + .075, 2.45), (r + .030, 2.555), (r, 2.60), (r, y1 - .11), (r * .93, y1 - .055), (r * .70, y1 - .015), (r * .35, y1), (0, y1 + .003)], (0, 0, z), (0, 1, 0), layer, 18, fn=fn)
    dome("steamdome", .72, .265, 3.00); lath("steamdome.band", [(.262, 0), (.274, .003), (.274, .03), (.262, .033)], (0, 2.80, .72), (0, 1, 0), "brass", 18, base=(.45, .42, .36), var=.2)
    dome("sanddome", 2.13, .215, 2.90); cyl("sand.lid", (0, 2.885, 2.13), (0, 2.925, 2.13), .13, "boiler", (.6, .55, .5), 14); box("sand.grip", (.12, .018, .02), (0, 2.945, 2.13), "iron", GRIP)
    if F.Q < 2:
        lath("filler", [(.26, 2.46), (.205, 2.57), (.205, 2.74), (.222, 2.745), (.222, 2.768)], (0, 0, 1.50), (0, 1, 0), "paint", 16, fn=grime(BLACK, 2.6))
        lath("filler.lid", [(.225, 2.768), (.225, 2.786), (.20, 2.80), (0, 2.815)], (0, 0, 1.50), (0, 1, 0), "paint", 16, fn=grime((.09, .08, .075), 0, 1.4)); beam("filler.bar", (-.25, 2.825, 1.50), (.25, 2.825, 1.50), .045, .016, "iron", (.55, .5, .46)); cyl("filler.screw", (0, 2.81, 1.50), (0, 2.875, 1.50), .016, "iron", GRIP, 6); beam("filler.t", (-.07, 2.875, 1.50), (.07, 2.875, 1.50), .02, .016, "iron", GRIP)
        for s in (-1, 1): box(f"filler.lug{s}", (.03, .10, .06), (s * .235, 2.785, 1.50)); pipe(f"filler.pipe{s}", [(s * .20, 2.62, 1.50), (s * .36, 2.50, 1.50), (s * .50, 2.36, 1.50), (s * .63, 2.17, 1.50), (s * .77, 2.05, 1.50), (s * .78, TT, 1.50)], .042, "paint", BLACK, 6, .16, 2); flange(f"filler.fl{s}", (s * .78, TT, 1.50), (0, 1, 0), .085, .012, 0, n=9)
    # предохранительные клапаны, свисток, турбодинамо, колонка
    if not F.Q:
        box("valves", (.36, .07, .16), (0, 2.565, .05), "boiler", (.8, .75, .7), .012)
        for s in (-1, 1): lath(f"valve{s}", [(.05, 0), (.034, .025), (.034, .11), (.046, .12), (.046, .165), (.030, .175), (0, .205)], (s * .10, 2.60, .05), (0, 1, 0), "brass", 8, base=(.36, .33, .28), var=.2)
        beam("valve.lever", (.10, 2.77, .05), (.10, 2.80, -.30), .012, .022, "iron", GRIP); lath("whistle", [(.018, 0), (.018, .08), (.034, .09), (.022, .11), (.034, .125), (.034, .27), (0, .32)], (.20, 2.50, -.32), (0, 1, 0), "brass", 8, base=(.46, .42, .36)); beam("whistle.arm", (.20, 2.60, -.32), (.20, 2.63, -.92), .008, .014, "iron", GRIP)
        lath("dynamo", [(0, -.21), (.06, -.21), (.075, -.19), (.075, -.05), (.13, -.02), (.13, .06), (.05, .09), (.05, .12), (0, .12)], (-.16, 2.68, -.50), (0, 0, 1), "paint", 10, fn=grime((.075, .07, .068), 0, 1.4)); box("dynamo.foot", (.16, .10, .20), (-.16, 2.57, -.53)); pipe("dynamo.exh", [(-.16, 2.78, -.46), (-.16, 2.98, -.46), (-.16, 3.02, -.40)], .022, "rust", (.6, .55, .5), 5, .04, 2)
        pipe("dynamo.steam", [(-.16, 2.68, -.37), (-.16, 2.68, -.22), (-.32, 2.50, -.22), (-.40, 2.40, -.40), (-.40, 2.40, -.93)], .014, "brass", COPPER, 4, .06, 2)
def smokebox():
    z0, z1 = 2.43, 3.27; lath("smokebox", [(RS - .035, z0)] + [(RS, z0 + .004 + i * (z1 - z0 - .004) / (3 if not F.Q else 1)) for i in range((3 if not F.Q else 1) + 1)] + [(RS - .012, z1 + .012), (.525, z1 + .012), (.525, z1 + .030), (.500, z1 + .036), (.36, z1 + .066), (.18, z1 + .086), (0, z1 + .092)][::1 if F.Q < 2 else 2], (0, RC, 0), (0, 0, 1), "rust", 30, fn=burnt)
    if F.Q == 2: return
    for z in (2.475, 3.225): rivs(f"smoke.riv{z}", [on(a, z, RS) for a in np.arange(-117, 118, 13)], lambda c: V(c.x, c.y - RC, 0), "rust", .013, (.34, .28, .25))
    rivs("smoke.riv", [on(a, z1 + .012, .578) for a in np.arange(0, 360, 18)], (0, 0, 1), "rust", .011, (.34, .28, .25))
    # дверь: задрайки, петли, штурвал
    for i in range(10): a = 18 + i * 36; q = on(a, z1 + .024, .545); d = (q - V(0, RC, q.z)).normalized(); beam(f"dog{i}", q + d * .035, q - d * .055 + V(0, 0, .018), .030, .016, "iron", (.42, .36, .32)); rivs(f"dogn{i}", [q + d * .008 + V(0, 0, .012)], (0, 0, 1), "iron", .018, (.7, .6, .5), h=.9)
    for y in (RC + .19, RC - .19): beam(f"hinge{y}", (.60, y, z1 + .050), (.10, y, z1 + .098), .012, .052, "iron", (.40, .33, .28)); cyl(f"hinge.k{y}", (.60, y - .04, z1 + .045), (.60, y + .04, z1 + .045), .022, "iron", (.45, .38, .33), 8); hexes(f"hinge.b{y}", [(x, y, z1 + .108 - (x - .1) * .096) for x in (.22, .40)], (0, 0, 1), .012, .010, "iron", (.5, .42, .36))
    cyl("hinge.pin", (.60, RC - .27, z1 + .045), (.60, RC + .27, z1 + .045), .010, "iron", GRIP, 6); cyl("dart", (0, RC, z1 + .08), (0, RC, z1 + .165), .024, "iron", GRIP, 8)
    if not F.Q:
        for z, r, a0 in ((z1 + .125, .13, 40), (z1 + .155, .10, 100)):
            for k in (0, 180): t = math.radians(a0 + k); beam(f"dart{z}{k}", (0, RC, z), (r * math.sin(t), RC + r * math.cos(t), z + .012), .018, .014, "iron", GRIP)
        o = plate("number", rrect(-.17, RC + .27, .17, RC + .37, .02), [], front(z1 + .082), 0, "brass", base=(.30, .27, .22), back=False); plate("number.in", rrect(-.158, RC + .282, .158, RC + .358, .012), [], front(z1 + .0835), 0, "paint", base=(.20, .035, .026)); digits("number.d", "333", lambda u, v: (u, RC + .32 + v, z1 + .0842), .058)
def chimney():
    z = 2.92; P = [(.33, 2.46), (.285, 2.57), (.205, 2.625), (.163, 2.71), (.158, 2.94), (.174, 2.955), (.170, 2.99), (.285, 3.16), (.412, 3.33), (.418, 3.385), (.33, 3.475), (.255, 3.55), (.255, 3.585), (.228, 3.585), (.222, 3.48), (0, 3.44)]
    if F.Q == 2: P = [P[i] for i in (0, 3, 6, 8, 9, 12, 15)]
    def fn(p, n): c = burnt(p, n); hot = np.clip((p[:, 1] - 3.30) * 3, 0, 1); r = np.hypot(p[:, 0], p[:, 2] - z); return c * (1 - .45 * hot)[:, None] * np.where((r < .235) & (p[:, 1] > 3.4), .08, 1.)[:, None]
    lath("chimney", P, (0, 0, z), (0, 1, 0), "rust", 22, fn=fn)
    if F.Q: return
    q = [2 * math.pi * i / 24 for i in range(24)]; rivs("chimney.riv", [(.419 * math.sin(a), 3.36, z + .419 * math.cos(a)) for a in q], lambda c: V(c.x, 0, c.z - z), "rust", .010, (.34, .28, .25)); rivs("chimney.b", [(.262 * math.sin(a), 2.0 + math.sqrt(max(0, (RS + .012) ** 2 - (.262 * math.sin(a)) ** 2)) - .012, z + .262 * math.cos(a)) for a in q[::4]], (0, 1, 0), "rust", .021, (.45, .38, .34), h=.9)
    pipe("blower", [(-.10, 2.52, 2.52), (-.10, 2.62, 2.60), (-.12, 2.70, 2.78)], .018, "brass", COPPER, 6)
def headlight():
    c = V(0, 2.75, 3.40); n = 22
    lath("lamp.drum", [(0, -.06), (.10, -.045), (.17, .01), (.185, .05), (.185, .165), (.200, .170), (.200, .218), (.172, .218), (.172, .195)], c, (0, 0, 1), "paint", n, fn=grime((.075, .075, .08), 0, 1.2))
    lath("lamp.reflector", [(.172, .195), (.150, .130), (.095, .065), (0, .025)], c, (0, 0, 1), "steel", 16, base=(1, .97, .9))
    o = lath("glass.headlight", [(.174, .198), (.10, .208), (0, .213)], c, (0, 0, 1), "steel", 16); o.data.materials.clear(); o.data.materials.append(bl.glass("glass", .25)); bulb("glow.headlight", c + V(0, 0, .085), .026, (1, .74, .42), 260)
    if F.Q == 2: return
    # козырёк, вытяжка, хомут, кронштейн, кабель
    lath("lamp.hood", [(.204, .160), (.206, .30)], c, (0, 0, 1), "paint", 10, (-72, 72), fn=grime((.075, .075, .08), 0)); lath("lamp.hood2", [(.200, .30), (.200, .160)], c, (0, 0, 1), "paint", 10, (-72, 72), base=(.10, .10, .10))
    lath("lamp.vent", [(.05, .17), (.05, .215), (.075, .22), (.07, .245), (0, .265)], c + V(0, 0, .08), (0, 1, 0), "paint", 12, base=(.12, .11, .10), var=.2)
    for s in (-1, 1): beam(f"lamp.leg{s}", c + V(s * .15, -.11, .08), (s * .20, 2.545, 3.20), .035, .010, "paint", BLACK, (0, 0, 1)); beam(f"lamp.leg2{s}", c + V(s * .13, -.13, .13), (s * .26, 2.47, 3.262), .030, .010, "paint", BLACK, (0, 0, 1))
    beam("lamp.shelf", (-.17, 2.585, 3.45), (.17, 2.585, 3.45), .17, .012); hexes("lamp.nut", [(s * .11, 2.592, z) for s in (-1, 1) for z in (3.40, 3.51)], (0, 1, 0), .013, .012)
    if not F.Q: pipe("lamp.wire", [(.06, 2.70, 3.38), (.10, 2.58, 3.24), (.26, 2.535, 3.10), (.34, 2.49, 2.40)], .008, "bakelite", (.6, .6, .6), 5, .05)
def digits(name, text, at, h, base=(.62, .58, .50)):
    """Литые цифры на табличке. at(u, v) -> точка, u вправо для читающего; h — высота."""
    if F.Q: return
    import bmesh; G3 = [(0, 1), (.62, 1), (.62, .60), (.50, .50), (.62, .40), (.62, 0), (0, 0)]; t = .15; W = .82; bm = bmesh.new(); u0 = -(len(text) * W - (W - .62)) / 2
    for i in range(len(text)):
        for a, b in [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6)] + [("m", 3)]:
            p = V(.16, .5, 0) if a == "m" else V(*G3[a], 0); q = V(*G3[b], 0); d = (q - p).normalized(); w = V(-d.y, d.x, 0) * t / 2; p, q = p - d * t * .3, q + d * t * .3; f = [bm.verts.new(at((u0 + i * W + c.x) * h, (c.y - .5) * h)) for c in (p - w, q - w, q + w, p + w)]; bm.faces.new(f)
    o = bl.obj(name, bm, "enamel"); bl.paint(o, base, .1, fn=lambda p, n: .45 + .8 * noise(p, 40.))
def tanks():
    W = [(T0, 1.10), (1.40, 1.10), (1.74, 1.44), (T1, 1.44), (T1, TT), (T0, TT)]
    for s in (-1, 1):
        e = "l" if s > 0 else "r"; fn = grime(BLACK, 1.35, 1., s + 3)
        plate(f"tank.side.{e}", W, [], side(s, TX1), 0, "paint", .29, fn)
        def tread(p, n): w = np.exp(-((np.abs(p[:, 0]) - .86) / .13) ** 2); return mix((.30, .26, .22), (.85, .82, .78), w * (.3 + .9 * fbm(p, 5., 6))) * (.55 + .7 * fbm(p, 3., 2))[:, None]
        plate(f"tank.top.{e}", [(TX0, T0), (TX1, T0), (TX1, T1), (TX0, T1)], [], lambda u, v, d, s=s: (s * u, TT - d, v), 0, "iron", .29, tread)
        plate(f"tank.front.{e}", [(TX0 - .12, 1.44), (TX1, 1.44), (TX1, TT), (TX0, TT)], [], lambda u, v, d, s=s: (s * u, v, T1 - d), 0, "paint", .2, fn)
        for n, a, b in (("slope", (1.40, 1.10), (1.74, 1.44)), ("belly", (1.74, 1.44), (T1, 1.44))): plate(f"tank.{n}.{e}", [(.42, 0), (TX1, 0), (TX1, 1), (.42, 1)], [], lambda u, v, d, a=a, b=b, s=s: (s * u, a[1] + (b[1] - a[1]) * v + d, a[0] + (b[0] - a[0]) * v), 0, "paint", 0, fn)
        plate(f"tank.under.{e}", [(.42, T0), (TX1, T0), (TX1, 1.40), (.42, 1.40)], [], lambda u, v, d, s=s: (s * u, 1.10 + d, v), 0, "paint", 0, base=(.07, .07, .07))
        if F.Q == 2: continue
        beam(f"tank.lip.{e}", (s * (TX1 + .002), TT + .004, T0), (s * (TX1 + .002), TT + .004, T1 + .01), .034, .034, "paint", (.085, .072, .066)); beam(f"tank.lipf.{e}", (s * TX0, TT + .004, T1), (s * TX1, TT + .004, T1), .034, .034, "paint", (.085, .072, .066))
        R = lambda n, a, b, w, st=.125: rivs(f"tank.riv.{n}.{e}", line(a, b, st), w, "paint", .0125, (.085, .068, .060))
        x = s * TX1; R("t", (x, TT - .055, T0 + .06), (x, TT - .055, T1 - .05), (s, 0, 0)); R("b", (x, 1.145, T0 + .06), (x, 1.145, 1.37), (s, 0, 0)); R("s", (x, 1.18, 1.43), (x, 1.475, 1.725), (s, 0, 0)); R("s2", (x, 1.485, 1.80), (x, 1.485, T1 - .05), (s, 0, 0)); R("m", (x, 1.20, .42), (x, 1.76, .42), (s, 0, 0)); R("f", (x, 1.56, T1 - .045), (x, 1.74, T1 - .045), (s, 0, 0)); R("ff", (s * .66, TT - .055, T1), (s * 1.05, TT - .055, T1), (0, 0, 1)); R("ff2", (s * .56, 1.485, T1), (s * 1.05, 1.485, T1), (0, 0, 1))
        plate(f"tank.lid.{e}", circ(.86, 1.78, .13, 14), [], lambda u, v, d, s=s: (s * u, TT + .045 - d, v), .045, "paint", 0, base=(.08, .072, .068)); beam(f"tank.lidh.{e}", (s * .80, TT + .055, 1.78), (s * .92, TT + .055, 1.78), .02, .018, "iron", GRIP)
        # выцветшая белая линейка, как у лесных паровозов
        if not F.Q:
            q = [(T0 + .10, 1.215), (1.352, 1.215), (1.692, 1.555), (T1 - .115, 1.555), (T1 - .115, TT - .125), (T0 + .10, TT - .125)]; c = V(.5, 1.5, 0)
            def ins(P, d):
                r = []
                for a, b, k in zip(P[-1:] + P[:-1], P, P[1:] + P[:1]): u = Vector((b[0] - a[0], b[1] - a[1])).normalized(); w = Vector((k[0] - b[0], k[1] - b[1])).normalized(); n1, n2 = Vector((-u.y, u.x)), Vector((-w.y, w.x)); m = (n1 + n2) / (1 + n1.dot(n2)); r.append((b[0] + m.x * d, b[1] + m.y * d))
                return r
            plate(f"tank.lining.{e}", q, [ins(q, .012)], side(s, TX1 + .0012), 0, "enamel", fn=lambda p, n: (.10 + .42 * np.clip(fbm(p, 9., 7) * 1.8 - .45, 0, 1))[:, None] * np.array([1, .97, .9]))
            pipe(f"feed.{e}", [(s * .90, TT, -.80), (s * .90, 2.02, -.80), (s * .80, 2.14, -.70), (s * .66, 2.14, .60), (s * .60, 2.12, 1.05), (s * .50, 2.13, 1.05)], .024, "brass", (.42, .30, .22), 5, .10, 2); lath(f"clack.{e}", [(.05, 0), (.032, .025), (.032, .10), (.045, .11), (.045, .14), (0, .15)], on(s * 66, 1.05), on(s * 66, 1.05) - V(0, RC, 1.05), "brass", 7, base=(.34, .30, .25)); drip(f"limec{s}", s * 74, 1.05, .15, .10); drip(f"limed{s}", s * 72, 1.10, .20, .04, base=(.55, .47, .38))
def rails():
    """Поручни вдоль котла: по баку идёт человек, держится за них."""
    if F.Q == 2: return
    for s in (-1, 1):
        q = on(s * 46, 0, RB + .075); f = on(s * 46, 0, RS + .075); pipe(f"rail{s}", [(q.x, q.y, ZF - .005), (q.x, q.y, 2.30), (f.x, f.y, 2.50), (f.x, f.y, 3.24), (f.x * .97, f.y - .02, 3.345), (s * .30, 2.36, 3.36), (0, 2.42, 3.36)], .0155, "iron", GRIP, 5, .07, 2)
        for i, (z, r) in enumerate(((-.40, RB), (.65, RB), (1.75, RB), (2.65, RS), (3.15, RS))): a = on(s * 46, z, r); w = a - V(0, RC, z); w.normalize(); lath(f"rail.p{s}{i}", [(.022, 0), (.010, .014), (.010, .055), (.024, .070), (0, .096)], a, w, "iron", 5, base=(.5, .46, .42))
    # песочные трубы от песочницы вниз
    if not F.Q:
        for s in (-1, 1):
            for k, z in ((0, 2.02),): pipe(f"sand{s}{k}", [(s * .19, 2.62, z), (s * .34, 2.50, z), tuple(on(s * 45, z, RB + .02)), tuple(on(s * 72, z, RB + .022)), tuple(on(s * 100, z + .06, RB + .022)), (s * .56, 1.45, 2.16 + k * .06), (s * .47, .80, 2.05), (s * .40, .22, 1.93)][: 8 if k == 0 else 6], .018, "paint", (.12, .10, .09), 4, .08, 1)
        pipe("steamline", [(-.56, 2.20, ZF), (-.56, 2.20, 2.30), (-.60, 2.18, 2.5), (-.70, 2.10, 2.62)], .021, "rust", (.42, .38, .36), 5, .1, 2)
def cab():
    top = lambda x: 3.41 - .25 * abs(x / 1.25) ** 2.2; H = top(WX) - .018; fn = grime(BLACK, 1.5, 1., 2); arch = lambda: [(WX - i / 8 * 2 * WX, top(WX - i / 8 * 2 * WX) - .018) for i in range(9)]; Y = 1.0
    win = lambda c, w, y0, y1, r=.05: rrect(c - w / 2 - .005, y0 - .005, c + w / 2 + .005, y1 + .005, r)
    def wide(s, e=0.):
        """Переднее окно машиниста: x 0,07…1,00, низ 2,41, верх дугой вдоль крыши (размеры montage-loco). e — насколько шире."""
        a, b, y, r = .07 - e, 1.0 + e, 2.41 - e, .02; n = (6, 4, 2)[F.Q]; f = lambda x: 3.16 - .17 * (x / 1.13) ** 2 + e; q = [(a + r, y), (b - r, y), (b, y + r), (b, f(b) - r)] + [(b - r + (a - b + 2 * r) * i / n, f(b - r + (a - b + 2 * r) * i / n)) for i in range(n + 1)] + [(a, f(a) - r), (a, y + r)]
        return q if s > 0 else [(-x, v) for x, v in q[::-1]]
    plate("cab.front", [(-WX, 1.0), (WX, 1.0)] + arch(), [wide(s, .01) for s in (-1, 1)], front(ZF), .008, "paint", .34, fn)
    plate("cab.back", [(-WX, Y), (-.38, Y), (-.38, 3.025), (.38, 3.025), (.38, Y), (WX, Y)] + arch(), [win(s * .74, .38, 2.36, 2.84, .04) for s in (-1, 1)], front(ZB, -1), .008, "paint", .34, fn)
    for s in (-1, 1):
        e = "l" if s > 0 else "r"; plate(f"cab.side.{e}", [(ZB, Y), (-2.325, Y), (-2.325, 2.985), (-1.675, 2.985), (-1.675, Y), (ZF, Y), (ZF, H), (ZB, H)], [win(-1.35, .50, 1.96, 2.65)], side(s, WX), .008, "paint", .30, fn)
        if F.Q == 2: continue
        # рамки, уголки, заклёпки
        plate(f"cab.frame.{e}", rrect(-1.64, 1.92, -1.06, 2.69, .07), [rrect(-1.60, 1.96, -1.10, 2.65, .05)], side(s, WX + .008), 0, "paint", base=(.085, .068, .060)); beam(f"cab.drip.{e}", (s * (WX + .012), 2.73, -1.68), (s * (WX + .012), 2.73, -1.02), .035, .010); beam(f"cab.gutter.{e}", (s * (WX + .035), 3.06, -2.42), (s * (WX + .035), 3.06, -1.58), .07, .012, "paint", (.085, .068, .060))
        for z in (-2.35, -1.65): beam(f"cab.post.{z}.{e}", (s * (WX + .008), Y, z), (s * (WX + .008), 3.02, z), .040, .012, "paint", BLACK, (1, 0, 0))
        R = lambda n, a, b, st=.17: rivs(f"cab.riv.{n}.{e}", line(a, b, st), (s, 0, 0), "paint", .012, (.085, .068, .060)); x = s * WX
        R("a", (x, 1.10, ZF - .04), (x, H - .05, ZF - .04)); R("b", (x, 1.10, ZB + .04), (x, H - .05, ZB + .04)); R("c", (x, H - .045, ZF - .16), (x, H - .045, ZB + .16)); R("d", (x, 1.06, ZB + .16), (x, 1.06, -2.42)); R("e", (x, 1.06, -1.56), (x, 1.06, ZF - .16)); R("f", (x, 1.80, -1.58), (x, 1.80, ZF - .15))
        rivs(f"cab.riv.fr.{e}", line((s * 1.11, 1.98, ZF), (s * 1.11, 3.08, ZF), .13) , (0, 0, 1), "paint", .012, (.085, .068, .060))
        plate(f"cab.framef.{e}", wide(s, .045), [wide(s, .01)], front(ZF + .010), 0, "paint", base=(.085, .068, .060))
        plate(f"cab.frameb.{e}", rrect(s * .74 - .225, 2.325, s * .74 + .225, 2.875, .06), [rrect(s * .74 - .19, 2.36, s * .74 + .19, 2.84, .04)], front(ZB - .010, -1), 0, "paint", base=(.085, .068, .060))
        plate(f"cab.plate.{e}", rrect(-3.05, 1.42, -2.57, 1.66, .03), [], side(s, WX + .006), 0, "brass", base=(.32, .28, .22)); plate(f"cab.plate2.{e}", rrect(-3.035, 1.435, -2.585, 1.645, .02), [], side(s, WX + .0075), 0, "paint", base=(.20, .035, .026)); digits(f"cab.num.{e}", "333", lambda u, v, s=s: (s * (WX + .0085), 1.54 + v, -2.81 - s * u), .15)
    # крыша: лист дугой со свесом, рёбра, вытяжной фонарь
    N = (10, 6, 4)[F.Q]; roofn = lambda p, n: mix((.16, .15, .15), (.62, .46, .36), (fbm(p, 3.2, 21) - .46) * 2.6) * (.5 + .8 * fbm(p, 1.7, 5))[:, None]
    o = bl.sheet("cab.roof", lambda u, v: (1.25 * (2 * u - 1), top(1.25 * (2 * u - 1)), -3.48 + 2.70 * v), N, (6, 3, 1)[F.Q], "rust", -.012 if False else .012); bl.paint(o, (1, 1, 1), 0, fn=roofn)
    if F.Q < 2:
        for i, z in enumerate((-3.47, -2.62, -1.62, -.80)):
            o = bl.sheet(f"cab.rib{i}", lambda u, v, z=z: (1.252 * (2 * u - 1), top(1.25 * (2 * u - 1)) + .010, z + .04 * (v - .5)), N, 1, "rust", .010); bl.paint(o, (.30, .25, .22), .2)
        box("cab.vent", (.66, .055, .56), (0, 3.43, -2.10), "rust", (.32, .28, .26)); box("cab.vent.lid", (.74, .014, .64), (0, 3.475, -2.10), "rust", (.42, .33, .27), .005)
        for s in (-1, 1): pipe(f"roof.grip{s}", [(s * .95, 3.26, -3.30), (s * .95, 3.34, -3.30), (s * .95, 3.34, -2.70), (s * .95, 3.26, -2.70)], .011, "iron", GRIP, 5, .03, 1)
def top(): boiler(); smokebox(); chimney(); headlight(); tanks(); rails(); cab()
