"""Выворотень у дерева на путях: вырванный корень с землёй, ямка, обломанная крона и щепа на шпалах. Сам ствол — предмет fallen из леса, его пилят; это остаётся лежать.
Ноль — ось пути, y=0 — верх рельса. Ствол: середина (0.58, −0.04, 0.16), вдоль (0.976, 0, 0.218), комель на −8 м, радиус 0.32."""
import sys; sys.path[:0] = ["tools/places"]
from lib import *
start("windfall", "rail"); C = Vector((.58, -.04, .16)); D = Vector((.976, 0, .218)); S = Vector((-.218, 0, .976)); U = Vector((0, 1, 0)); at = lambda l, s=0., h=0.: C + D * l + S * s + U * h; BUTT = -7.95; EARTH = (.40, .31, .24); GY = -1.09
nz = lambda v, k=1., o=0.: noise.noise(Vector((v[0] * k + o, v[1] * k, v[2] * k)))
# ---------- ком земли ----------
def edge(a): return 1.24 + .16 * abs(math.cos(a)) + .55 * noise.noise(Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, 2.))) + .42 * noise.noise(Vector((math.cos(a) * 3.7, math.sin(a) * 3.7, 7.))) + .16 * noise.noise(Vector((math.cos(a) * 9, math.sin(a) * 9, 4.)))
def plate(back):
    def f(a, r):
        q = a * math.tau; R0 = (.0 if back else .24) + (edge(q) - (.0 if back else .24)) * r; s, h = R0 * math.cos(q), R0 * math.sin(q); th = (.34 if back else -.16) * (1 - r ** 2.2) + .22 * noise.noise(Vector((s * 3, h * 3, 1 + back * 9))) * (1 - r ** 6); lean = .22 * h; return tuple(at(BUTT - .12 - th + lean * .5 - .10 * r * r, s, h + .05))
    return f
for b in (0, 1):
    o = bl.sheet(f"soil{b}", plate(b), 44, 9, "gravel", tint=EARTH); bm = bmesh.new(); bm.from_mesh(o.data); want = bl.G(tuple(-D if b else D)); k = sum(f.normal.dot(want) * f.calc_area() for f in bm.faces)
    if k < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); bl.paint(o, var=.05, fn=lambda p, n: np.repeat((.72 + .5 * np.array([nz(x, 5) for x in p]))[:, None], 3, 1) * (1 + np.clip((p[:, 1:2] - .5) * 1.1, 0, 1) * np.array([[.1, .55, -.1]])), seed=3)
# ---------- корни ----------
def root(name, a, L, r, back, n=6, kink=.18):
    """Корень от комля по кому наружу, конец обломан."""
    P = []; q = a
    for i in range(7):
        t = i / 6; rr = .02 + (L + .14) * t; q += u(-kink, kink) * (.3 + t); P.append(tuple(at(BUTT - .10 - (.40 if back else -.02) * (1 - t * .8) - .25 * t * t + u(-.05, .05), rr * math.cos(q), rr * math.sin(q) + .05 - .10 * t * t)))
    return bl.pipe(name, P, r, "bark", raw=True, n=n, taper=.22, tint=tuple(np.array((.86, .78, .68)) * u(.75, 1.15)))
for i in range(21): root(f"rt{i}", i / 21 * math.tau + u(-.2, .2), u(1.2, 2.25) * (.62 if -.9 < math.sin(i / 21 * math.tau) * 1.0 < -.5 else 1), u(.055, .135), i % 4 > 0, 8, .26)
for i in range(44): root(f"rs{i}", u(0, math.tau), u(.9, 1.9), u(.014, .036), i % 4 > 0, 5, .5)
for i in range(40):                                                                  # мелкие корешки висят
    a = u(0, math.tau); r = u(.5, 1.35); b = at(BUTT - u(.25, .45), r * math.cos(a), r * math.sin(a)); l = u(.15, .55); bl.pipe(f"rh{i}", [tuple(b), tuple(b + Vector((u(-.05, .05), -l * .5, u(-.05, .05)))), tuple(b + Vector((u(-.1, .1), -l, u(-.1, .1))))], u(.004, .008), "bark", raw=True, n=3, tint=(.5, .4, .34))
for i in range(16):
    a = u(0, math.tau); r = u(.4, 1.15); b_ = bmesh.new(); bmesh.ops.create_icosphere(b_, subdivisions=1, radius=u(.04, .12))
    for v in b_.verts: v.co *= u(.75, 1.2)
    bl.obj(f"st{i}", b_, "concrete", tuple(at(BUTT - u(.28, .46), r * math.cos(a), r * math.sin(a))), (u(0, 90), u(0, 90), 0), tint=(.6, .58, .54), smooth=60)
for i in range(9): a = u(.5, math.pi - .5); r = edge(a) * u(.80, .93); moss(f"moss.t{i}", tuple(at(BUTT + u(-.10, .02), r * math.cos(a), r * math.sin(a) - .05)), u(.10, .17), .8, squash=(1.5, 1, 1.5), t=(.40, .46, .30))
# ---------- яма: вал земли полукругом ----------
def rim(a, b):
    q = math.pi * (.5 + a); r = 1.0 + 1.1 * b; h = .30 * math.sin(b * math.pi) ** 1.3 * (1 + .6 * noise.noise(Vector((q * 2, b * 3, 0)))); p = at(BUTT - .75 + .9 * math.cos(q) * r, r * math.sin(q)); return (p.x, GY - .06 + h + .06 * noise.noise(Vector((q * 5, b * 7, 3))), p.z)
o = bl.sheet("rim", rim, 26, 6, "gravel", tint=tuple(np.array(EARTH) * .9)); bm = bmesh.new(); bm.from_mesh(o.data)
if sum(f.normal.z * f.calc_area() for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
bm.to_mesh(o.data); bm.free()
bm = bmesh.new(); bm.faces.new([bm.verts.new(tuple(Vector((at(BUTT - .8, 0).x + 1.05 * math.cos(-k / 16 * math.tau), GY + .012, at(BUTT - .8, 0).z + 1.05 * math.sin(-k / 16 * math.tau))))) for k in range(16)]); bl.obj("pit", bm, "gravel", tint=(.16, .13, .11))
# ---------- обломанная крона и щепа ----------
def limb(name, a, b, r, k=9):
    a, b = Vector(a), Vector(b); d = b - a; P = [tuple(a + d * t + Vector((u(-.05, .05), .10 * math.sin(t * 3) + u(-.02, .03), u(-.05, .05))) * d.length * .5) for t in np.linspace(0, 1, 5)]; bl.pipe(name, P, r, "bark", raw=True, n=6, taper=.3, tint=(.9, .84, .76))
    for i in range(k): t = u(.25, .95); c = a + d * t; e = c + Vector((u(-.3, .3), u(.02, .30), u(-.3, .3))) + d * .22; bl.pipe(f"{name}t{i}", [tuple(c), tuple((c + e) / 2 + Vector((0, .04, 0))), tuple(e)], r * .3, "bark", raw=True, n=4, taper=.3, tint=(.85, .78, .7))
for i, (a, b, r) in enumerate((((-1.0, -.40, -1.5), (1.3, -.30, -1.05), .035), ((.2, -.36, 1.3), (1.9, -.55, 2.1), .03), ((-2.2, -.74, 1.4), (-.7, -.36, 1.9), .028), ((2.4, -.85, -1.2), (4.2, -.95, -.5), .04), ((3.4, -1.0, 2.2), (5.6, -.45, 2.9), .045), ((-3.6, -1.05, -2.4), (-2.3, -.85, -1.5), .03), ((6.4, -.25, .3), (8.6, .15, 3.6), .05), ((7.2, -.2, 2.8), (9.6, .35, 1.4), .045))): limb(f"lb{i}", a, b, r)
e0 = at(8.35, .25, -.06); log("top", tuple(e0), tuple(e0 + Vector((2.6, .06, 1.1))), .125, "bark", .06, n=9, seg=4, t=(.85, .8, .75))
for i in range(12): a = i / 12 * math.tau; r = u(.02, .10); p = at(8.0 + u(0, .05), r * math.cos(a), r * math.sin(a) - .02); bl.cyl(f"sl{i}", tuple(p), tuple(p + D * u(.10, .34) + Vector((0, u(-.02, .03), 0))), u(.010, .022), "log", .002, n=4, bevel=0, tint=(1, .9, .74))
for i in range(38): x, z = u(-1.4, 1.6), u(-1.6, 1.9); L = u(.05, .20); y = -.40 if abs(x) < 1.1 else -.60; bl.box(f"chip{i}", (L, .008, L * u(.2, .45)), (x, y + u(0, .02), z), "bark" if i % 3 else "log", 0, (u(-14, 14), u(0, 180), u(-14, 14)), tint=(.85, .74, .6))
# ---------- свет и мир ----------
META["wet"] = .5; DENS.update({"soil": 1., "rt": .7, "rs": .4, "rh": .15, "moss": .3, "st": .4, "rim": .8, "pit": .3, "lb": .4, "chip": .3, "sl": .3, "top": .6})
bl.box("tmp.ground", (40, .2, 40), (0, GY - .12, 0), "gravel", 0, tint=(.5, .55, .45)); bl.box("tmp.bed", (2.6, .6, 40), (0, -.76, 0), "gravel", 0, tint=(.6, .6, .6)); log("tmp.trunk", tuple(at(BUTT + .02)), tuple(at(8)), .32, "bark", .13, n=12, seg=6)
p = at(BUTT - .2); wall(p.x - .55, p.z - 1.25, p.x + .35, p.z + 1.25, GY, 1.2); META["clear"] = [dict(x=round(p.x, 2), z=round(p.z, 2), r=2.6)]; stand(round(p.x - 1.3, 2), round(p.z, 2), 90, "hide"); stand(-9.5, 2.5, 100, "watch")
finish("windfall", {"a": ((-3.6, .7, -6.2), (-7.0, -.3, -1.7)), "b": ((-11.5, .55, -3.6), (-7.6, -.2, -1.7)), "c": ((.3, 1.7, -7), (0, -.2, 0)), "d": ((4.5, 1.2, -3), (8, 0, 1.5))}, 512, 192, pads=(1,))
