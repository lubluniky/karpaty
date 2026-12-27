"""Двор лесопилки «Лісової» (глава 2): штабеля бруса, белый номер 17, глухие заборы, тупик с калиткой и куски забора у ворот.
Ноль — s=189.5, d=33, y=0 — земля двора; числа внизу записаны в координатах пути (x=d, z=s), сдвигает их P. NAME=depot-yard tools/places/gpu.sh yard day,draft night,draft bake"""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
import signs2
start("yard", "ground", signs2); OX, OZ = 33, 189.5; X, Z = lambda x: x - OX, lambda z: z - OZ; out = grime(-.1, .9, .55, .6); mossy = grime(-9, 1, 0, .8); W_ = lambda k, c=(1., .93, .84): tuple(np.array(c) * k)
def quad(name, layer, t, pts, var=.1, f=None): bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in pts]); o = bl.obj(name, bm, layer, smooth=0, tint=t); bl.paint(o, var=var, fn=f, seed=R.random()); return o
def pile(id, x0, z0, x1, z1, h, ends=(1, 1), faces=(1, 1), w=.17, th=.115, gap=.03):
    """Штабель бруса вдоль x, местные метры. Настоящие только торцы и крайние брусья, внутри темно."""
    L = x1 - x0; ny = int((h - .16) / (th + gap)); nz = round((z1 - z0) / (w + .012)); pz = (z1 - z0) / nz; bl.box(f"st.core{id}", (L - .5, h - .3, z1 - z0 - .5), ((x0 + x1) / 2, h / 2 + .02, (z0 + z1) / 2), "coal", 0, tint=(.25, .25, .25))
    for k in range(4): x = x0 + .35 + (L - .7) * k / 3; plank(f"st.sk{id}{k}", (.16, .16, z1 - z0 + .06), (x, .08, (z0 + z1) / 2), "planks", t=W_(.55), f=out, bevel=.006)
    for j in range(ny):
        y = .16 + (th + gap) * (j + .5)
        for s, on in ((-1, faces[0]), (1, faces[1])):                                      # продольные крайние
            if not on: continue
            zc = z0 + pz / 2 if s < 0 else z1 - pz / 2; o_ = u(-.035, .02) * s; plank(f"st.l{id}{j}{s}", (L + u(-.05, .05), th, w), ((x0 + x1) / 2 + u(-.03, .03), y, zc + o_), "planks", t=W_(u(.62, 1.05)), f=out, bevel=0, wear=.003)
        for s, on in ((-1, ends[0]), (1, ends[1])):                                        # торцы
            if not on: continue
            for i in range(1 if faces[0] else 0, nz - (1 if faces[1] else 0)):
                e = (x0 if s < 0 else x1) + u(-.05, .05); q = plank(f"st.e{id}{j}{i}{s}", (.34, th, w), (e - s * .17, y, z0 + pz * (i + .5)), "log" if R.random() < .75 else "planks", t=W_(u(.72, 1.1), (1., .95, .86)), f=out, bevel=0, wear=0); [hide(q, d) for d in ((-s, 0, 0), (0, -1, 0))]
        if j % 3 == 2:
            for k in range(4):                                                             # прокладки
                x = x0 + .35 + (L - .7) * k / 3
                for s, on in ((-1, faces[0]), (1, faces[1])):
                    if on: bl.box(f"st.p{id}{j}{k}{s}", (.09, gap + .004, .12), (x, y + (th + gap) / 2, (z0 + .05) if s < 0 else (z1 - .05)), "planks", 0, tint=W_(.8))
    for i in range(round((z1 - z0) / .3)): plank(f"st.t{id}{i}", (L + .2 + u(-.1, .1), .03, .29), ((x0 + x1) / 2, h - .0 + u(-.01, .015), z0 + .15 + i * .3), "planks", t=W_(u(.5, .8), (.8, .82, .84)), f=mossy)
    for i in range(int(L * .9)): moss(f"moss.{id}{i}", (u(x0, x1), h + .015, u(z0, z1)), u(.05, .14), .3, t=(.72, .8, .52))
    for a in (x0 + .5, x1 - .5):                                                           # стяжная проволока
        bl.pipe(f"st.w{id}{a:.1f}", [(a, .2, z0 - .03), (a, h + .03, z0 - .02), (a, h + .03, z1 + .02), (a, .2, z1 + .03)], .006, "rust", n=4, bend=.02)
def number(id, x, y, z, rot, w=1.02):
    """Щит с белым 17: читается сквозь спину Мавки, поэтому крупный и одинаковый."""
    a = math.radians(rot); nx, nz = math.sin(a), math.cos(a); h = w * 250 / 320
    for k in range(4): plank(f"nm{id}{k}", (w + .05, h / 4 - .008, .024), (x + nx * .014, y + (k - 1.5) * h / 4, z + nz * .014), "planks", rot=(0, rot, 0), t=W_(.5), bevel=.002, twist=0, wear=0)
    sign(f"text.{id}", "number", (w, h), (x + nx * .029, y, z + nz * .031), (0, rot, 0)); nails(f"nl{id}", [(x + nx * .03 + c * math.cos(a), y + d, z + nz * .03 - c * math.sin(a)) for c in (-w * .44, w * .44) for d in (-h * .42, h * .42)], (nx, 0, nz), .012)
pile("a1", X(26), Z(184), X(31), Z(187), 2.5); pile("a2", X(34), Z(184), X(39), Z(187), 2.5)
for i, (a, b) in enumerate(((26, 30.2), (30.4, 34.6), (34.8, 39))): pile(f"b{i}", X(a), Z(192), X(b), Z(195), 2.5, (i == 0, i == 2))
for q in ((26, 184, 31, 187), (34, 184, 39, 187), (26, 192, 39, 195)): wall(X(q[0]), Z(q[1]), X(q[2]), Z(q[3]), -.3, 2.5)
NW = .40 * 320 / 196   # цифры 40 см на высоте 1 м: ch2 смотрит на них сквозь дыру в спине Мавки
number("n1", X(26) - .06, 1., Z(185.5), -90, NW); number("n2", X(27.31), 1., Z(192) - .06, 180, NW); number("n3", X(50.5) - .035, 1.35, Z(189.5), -90)
# ---------- заборы: коробки те же, что у worldgen, ±0.12 от линии ----------
def f_(x0, z0, x1, z1, n, ends=(True, True), gone=()): fence(X(x0), Z(z0), X(x1), Z(z1), n=n, f=out, ends=ends, gone=gone, t=(.88, .86, .84)); T = .12; wall(X(min(x0, x1)) - T, Z(min(z0, z1)) - T, X(max(x0, x1)) + T, Z(max(z0, z1)) + T, -.3, 1.95)
f_(50.5, 186.5, 50.5, 192.5, -1); f_(39, 192.5, 50.5, 192.5, -1, (True, False)); f_(39, 186.5, 45, 186.5, 1); f_(47, 186.5, 50.5, 186.5, 1, (True, False)); f_(39.5, 195, 39.5, 200.5, -1, (True, False)); f_(9.5, 200.5, 39.5, 200.5, -1); f_(3.42, 200.5, 9.5, 200.5, -1, (True, False)); f_(-14, 200.5, -3.42, 200.5, -1)
# от забора до столба ворот (столб ±2.12, подкос до ±3.28): доски стоят за подкосом, иначе запертые ворота с виду можно обойти
for s in (-1, 1):                                                                      # коробка своя: ближе ±2.15 к рельсам ничего, герой протискивается мимо поезда
    a, b = sorted((s * 2.15, s * 3.46)); fence(X(a), Z(200.7), X(b), Z(200.7), n=-1, f=out, ends=(s < 0, s > 0), t=(.88, .86, .84)); wall(X(a), Z(200.58), X(b), Z(200.82), -.3, 1.95)
# калитка: распахнута наружу, петли у x=47
for i in range(6): plank(f"gt{i}", (.022, 1.70, .158), (X(47) + .03, .98, Z(186.5) - .15 - i * .164), "planks", t=W_(u(.6, .95), (.88, .86, .84)), f=out, grain="y", bevel=0)
for y in (.35, 1.55): plank(f"gt.b{y}", (.035, .10, 1.0), (X(47) + .06, y, Z(186.5) - .56), "planks", t=W_(.7, (.88, .86, .84)), f=out); bl.box(f"gt.h{y}", (.006, .04, .42), (X(47) + .016, y, Z(186.5) - .24), "rust", .002)
plank("gt.x", (.03, .09, 1.45), (X(47) + .062, .95, Z(186.5) - .56), "planks", rot=(-50, 0, 0), t=W_(.65, (.88, .86, .84)), f=out); wall(X(47) - .02, Z(186.5) - 1.1, X(47) + .1, Z(186.5) - .1, -.3, 1.85)
# ---------- мелочь по краям, ниже метра и вне троп ----------
for i in range(7): a = u(0, 360); log(f"lg{i}", (X(41.2) + (i % 4) * .34, .15 + .29 * (i // 4), Z(193.6)), (X(41.2) + (i % 4) * .34 + u(-.05, .05), .15 + .29 * (i // 4), Z(199.6) + u(-.3, .3)), .16, "bark", .14, n=9, seg=3, t=(.72, .72, .74), f=out)
for i in range(8): plank(f"sl{i}", (.17, 2.4 - .1 * i % .5, .03), (X(49.6) - i * .13, 1.15, Z(192.5) - .32 - .03 * (i % 3)), "planks", rot=(11 + u(-2, 2), 0, u(-4, 4)), t=W_(u(.7, 1.1)), f=out, grain="y")
wall(X(48.6), Z(192.5) - .6, X(49.75), Z(192.5), -.3, 1.0)
for i in range(60): s_ = R.choice(((26, 31, 183.75), (34, 39, 183.75), (26, 39, 191.7), (26, 39, 195.3), (26, 31, 187.3))); plank(f"ch{i}", (u(.05, .3), .012, u(.02, .07)), (X(u(s_[0], s_[1])), .012, Z(s_[2] + u(-.35, .35))), "planks", rot=(u(-4, 4), u(0, 360), 0), t=W_(u(.8, 1.2)), bevel=0)
for i in range(40): e = R.choice(((9.5, 39, 200.35), (-13.5, -5, 200.35), (39.2, 50, 192.35), (26, 39, 195.1), (26, 39, 191.9))); moss(f"moss.g{i}", (X(u(e[0], e[1])), .0, Z(e[2])), u(.05, .15), .4, t=(.65, .78, .48))
# ---------- свет: один фонарь на столбе у прохода меж штабелей, у грани b ----------
lx, lz = X(40.0), Z(195.0) - .35; log("lp", (lx, -.4, lz), (lx + .03, 3.7, lz), .085, "log", .065, n=9, seg=3, t=(.6, .64, .70), f=out); q = bracket("lb", (lx, 3.45, lz - .06), (0, -1), .18); lamp("yard", (q[0], q[1] - .03, q[2]), 60, 11.); wall(lx - .09, lz - .09, lx + .09, lz + .09, -.3, 3.5)
META["wet"] = .5; DENS.update({"st.": .55, "st.e": .5, "st.core": .05, "st.t": .25, "st.p": .2, "st.w": .1, "moss": .15, "fnb": .5, "fnp": .25, "fnr": .3, "nm": .6, "nl": .1, "text": 1.6, "gt": .5, "lg": .4, "sl": .4, "ch": .1, "lp": .5, "shade": .6})
for o in list(bpy.data.objects):
    if o.name.startswith(("fnb", "gt", "st.l", "ch")): hide(o, (0, -1, 0))
    elif o.name.startswith(("fnp", "lp")): hide(o, below=-.1)
bl.box("tmp.ground", (140, .2, 80), (0, -.10, 0), "gravel", 0, tint=(.5, .55, .45))
META["flat"] = [dict(x0=X(25), z0=Z(183), x1=X(51), z1=Z(201), y=0, soft=2.5)]; META["clear"] = [dict(x=X(a), z=Z(b), r=r) for a, b, r in ((29, 186, 5), (36, 186, 5), (33, 193, 7), (46, 189.5, 6), (38, 197, 4), (28, 199, 3), (20, 200, 3), (12, 200, 3), (-6, 200.5, 2.5), (-11, 200.5, 2.5))]
stand(X(32.5), Z(189.5), 180, "watch"); stand(X(43), Z(189.5), 90, "queue")
E_ = lambda x, z, y=1.62: (X(x), y, Z(z)); finish("yard", {"a": (E_(21.5, 189.5), E_(33, 189, 1.3)), "b": (E_(33, 182), E_(29, 192, 1.4)), "c": (E_(40, 189.3), E_(50.5, 189.6, 1.2)), "d": (E_(6, 195.8), E_(6.5, 200.5, 1.0))}, 1024, 192, pads=(1,))
