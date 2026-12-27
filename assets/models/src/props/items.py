"""Вещи из data/items.json, которых не хватало игре: python assets/models/src/props/items.py [id …]
Лежат на земле и бывают в руке: ноль в середине низа. Лом, цвяхомёт, ведро и ключ держат рукой: ноль в хвате, рабочая часть к −Z."""
from lib import *; from car import floor, simple; import ticket
def small(it): it.S = 512; it.flip = False; return it
def pair(id, make, ext=.003, grade=None, **k):
    """make(подробно) строит одно и то же дважды: исходник и лёгкую сетку."""
    it = Item(id); it.hi = make(True); it.lo = bl.join("lo", make(False)); it.ext = ext; it.grade = grade; it.extra = k; return small(it)
def plank():
    from world import board
    def mk(h):
        o = []
        for i, (w, L, y, z, a) in enumerate(((.135, .92, .012, 0, 0), (.120, .88, .036, .012, 5.))): b = board(f"{'h' if h else 'l'}{i}", w, L, .023, (0, 0, 0), 0, .006, .012, seed=i + 3, nx=4); b.data.transform(Matrix.Rotation(math.pi / 2, 4, "Z") if False else Matrix.Identity(4)); b.rotation_euler = (math.pi / 2, 0, math.radians(90 + a)); bl.apply(b) if False else None; bpy.context.view_layer.update(); b.data.transform(b.matrix_world); b.matrix_world = Matrix(); move(b, (.01 * i, y, z)); o.append(b)
        if h: o.append(bl.rivets("n", [(-.36, .048, .02), (.35, .048, .045), (.33, .048, -.01)], .0045, "iron", (0, 1, 0)))
        return o
    def g(m): m.color = sat(m.color, .9) * 1.12; e = step(np.abs(m.n[:, 0]), .6, .85); m.color = mix(m.color, np.array((.42, .30, .17), F) * (.85 + .6 * noise(m.p * np.array((.1, 1, 1), F), 190, 4, 3))[:, None], e * .8); rusty(m, .3, 60, .1, .4, only=1 - step(m.metal, .3, .1)); grime(m, .35, f=14)
    return floor(pair("plank", mk, .005, g))
def nails():
    r = np.random.RandomState(3); P = []
    for i in range(10): x = -.040 + .0088 * i; P.append(((x, .006, r.uniform(-.012, .012)), (x + r.uniform(-.016, .016), .070 + r.uniform(-.012, .012), r.uniform(-.022, .022))))
    for a, b in (((.074, .0030, .030), (.108, .0030, -.042)), ((.070, .0030, -.030), (.066, .0030, .050)), ((-.082, .0030, .020), (-.066, .0030, -.056))): P.append((a, b))
    def mk(h):
        t = .0016; w, d, y = .098, .052, .044; o = [bl.box(n, s, p, "cloth", .0004) for n, s, p in (("b", (w, t, d), (0, t / 2, 0)), ("f", (w, y, t), (0, y / 2, d / 2)), ("k", (w, y, t), (0, y / 2, -d / 2)), ("l", (t, y, d), (-w / 2, y / 2, 0)), ("r", (t, y, d), (w / 2, y / 2, 0)), ("lid", (w, t, .040), (0, .050, -.046)))]; o[-1].rotation_euler = (math.radians(24), 0, 0); bpy.context.view_layer.update()
        for q in o: q.data.transform(q.matrix_world); q.matrix_world = Matrix()
        for i, (a, b) in enumerate(P): A, B = np.array(a), np.array(b); u = (B - A) / np.linalg.norm(B - A); n = 8 if h else 3; o += [bl.cyl(f"s{i}", A, B, .0019 if h else .0022, "steel", n=n, bevel=0, caps=False), bl.cyl(f"t{i}", B, B + u * .0016, .0044, "steel", n=n * 1 if h else 5, bevel=0), bl.cyl(f"p{i}", A - u * .005, A, .0004, "steel", r2=.0019 if h else .0022, n=n, bevel=0, caps=False)]
        return o
    def g(m):
        pap = m.metal < .5; L = lum(m.color); c = np.array((.40, .29, .17), F)[None] * (np.clip(L / max(.01, float(L[pap].mean() if pap.any() else 1)), .7, 1.3) * (1 + .3 * noise(m.p, 40, 3, 4)))[:, None]; band = (np.abs(m.p[:, 1] - .022) < .009) & (m.n[:, 2] > .6); c = np.where(band[:, None], np.array((.17, .06, .045), F), c); m.color = np.where(pap[:, None], c, m.color * .9); m.rough = np.where(pap, .92, m.rough); rusty(m, .55, 60, .0, .35, only=(~pap).astype(F)); grime(m, .4, f=45)
    return floor(pair("nails", mk, .0012, g))
def iron():
    def mk(h):
        k = 24 if h else 6; o = [bl.box("fish", (.30, .016, .072), (0, .008, .010), "iron", .003, seg=2 if h else 1), bl.sheet("bent", lambda u, v: ((u - .5) * .24 + .015, .024 + .045 * max(0, u - .55) ** 1.5 * 3.2 + .010 * math.sin(v * 3 + u * 5) * u, (v - .5) * .095 * (1 - .15 * math.sin(u * 5) ** 2) - .012 + u * .03), k, k // 2, "rust", .0035), bl.cyl("spike", (-.13, .029, .055), (.03, .026, -.045), .0075, "iron", n=12 if h else 5, bevel=.001), bl.cyl("sh", (-.142, .0295, .0625), (-.13, .029, .055), .014, "iron", n=12 if h else 6, bevel=.001), bl.cyl("nut", (.115, .016, -.004), (.115, .036, -.002), .020, "iron", n=6, bevel=.001)]
        if h: o.append(bl.rivets("rv", [(x, .0165, .010) for x in (-.115, -.045)], .010, "iron", (0, 1, 0), 12, .7))
        return o
    def g(m): hole = np.zeros(len(m.p), bool); [hole.__ior__((np.hypot(m.p[:, 0] - x, m.p[:, 2] - z) < R) & (m.n[:, 1] > .6) & (np.abs(m.p[:, 1] - y) < .006)) for x, z, R, y in ((.115 + 0, -.004, .0105, .036), (.052, .010, .0095, .016))]; rusty(m, .95, 26, -.25, .25); worn(m, .5, (.30, .28, .26)); grime(m, .5, f=20); m.color[hole] = (.012, .010, .009); m.metal[hole] = 0; m.rough[hole] = .95
    return floor(pair("iron", mk, .004, g))
def cloth():
    def mk(h): a = (44, 56) if h else (6, 12); return [pil(f"{h}{i}", w, d, .008 + i * .0135, .014, i * 1.7 + .4, *a, wave=1.6) for i, (w, d) in enumerate(((.235, .175), (.228, .168), (.215, .172)))]
    def g(m): L = lum(m.color); L = np.clip(L / L.mean(), .55, 1.45); x, z = m.p[:, 0], np.where(np.abs(m.n[:, 1]) > .5, m.p[:, 2], m.p[:, 1] + .2); c = np.tile(np.array((.20, .245, .29), F), (len(x), 1)); s = (((x + z * .06) / .0155) % 1 < .30); c[s] = (.50, .48, .42); fl = (np.sin(x * 260) * np.sin(z * 250) > .86) & ~s; c[fl] = (.38, .12, .10); st = step(noise(m.p, 14, 6, 4), .12, .4); m.color = mix(c * L[:, None], np.array((.16, .10, .06), F), st * .45); m.rough[:] = .97; m.metal[:] = 0; grime(m, .3, f=16)
    return floor(pair("cloth", mk, .004, g))
def torn(id, W, H, edge, art, thick, bend, rows, cols):
    """Плоский листок с рваным правым краем: лежит на земле лицом вверх, верх листа к −Z."""
    def mk(h): nu, nv = (cols * 4, rows * 5) if h else (cols, rows); return [bl.sheet(f"s{h}", lambda u, v: (lambda x, z: (x, .0012 + bend(x, z), z))(u * (W + edge(v)) - W / 2, (v - .5) * H), nu, nv, "cloth", thick)]
    it = pair(id, mk, .0012, art); return floor(it)
def half():
    W, H = .058, .070; ink, red = ticket.art(); E = lambda v: float(np.interp(v, np.linspace(0, 1, 30), np.random.RandomState(8).uniform(-1, 1, 30))) * .0022 + .004 * math.sin(v * 5 + 1) + .002 * math.sin(v * 13)
    def g(m):
        x, z = m.p[:, 0], m.p[:, 2]; e = np.array([E(v) for v in np.linspace(0, 1, 80)], F); r = np.interp((z + H / 2) / H, np.linspace(0, 1, 80), e) + W / 2; up = m.n[:, 1] > 0; i = np.clip((x + W / 2) * 1000 * ticket.PX, 0, ink.shape[1] - 1).astype(int); j = np.clip((z + H / 2) * 1000 * ticket.PX, 0, ink.shape[0] - 1).astype(int); wet = step(noise(m.p, 20, 3, 4) + (z / H) * .35, -.12, .16); c = np.array((.50, .42, .28), F)[None] * (1 + noise(m.p, 90, 4, 4) * .35)[:, None]; k = np.clip(.9 + noise(m.p, 60, 6, 4) * 1.6 - wet * .35, .1, 1) * up; c *= (1 - (1 - np.array((.13, .15, .17), F)) * (ink[j, i] * k * .85)[:, None]); c *= (1 - (1 - np.array((.50, .18, .13), F)) * (red[j, i] * k * .8)[:, None]); raw = step(r - x, .0038, .0012) * up; c = mix(c, np.array((.58, .52, .42), F), raw); m.color = c * (1 - .48 * wet)[:, None]; m.rough = .88 - .62 * wet; m.metal[:] = 0; bl_ = step(noise(m.p, 34, 11, 3), .16, .3) * wet; m.color = mix(m.color, np.array((.085, .10, .14), F), bl_ * .45); grime(m, .45, (.07, .055, .035), 40, rough=.6)
    return torn("half", W, H, E, g, .0011, lambda x, z: .0035 * (z / H * 2) ** 2 + .003 * max(0, x / W + .3) ** 2, 12, 5)
def note():
    from world import script
    return torn("note", .148, .21, lambda v: .0012 * math.sin(v * 40) + .001 * math.sin(v * 17), lambda m: script(m, 21), .0005, lambda x, z: .010 * abs(z / .21 * 2) ** 1.6 + .0035 * abs(math.sin(x * 21)) + .004 * math.exp(-(abs(z) / .02)), 10, 6)
def hammer():
    """Молоток в руку: хват внизу рукояти, боёк к −Z, узкий конец назад."""
    it = simple("hammer", "cross_pein_hammer", 1300, .7, .85, rot=(0, 90, 0), zero=False); c = it.center(y=-.055); it.place((c[0], -.055, c[2])); it.extra = dict(radius=.013); it.flip = True; g0 = it.grade
    def g(m): g0(m); f = step(m.p[:, 2], .036, .043) * step(m.p[:, 1], .19, .20); m.color = mix(m.color, np.array((.52, .51, .49), F), f * .8); m.rough = mix(m.rough, .3, f); hand(m, (0, 0, 0), .10, .6)
    it.grade = g; return it
def crowbar():
    it = simple("crowbar", "crowbar_01", 600, .5, .8, zero=False); p = pts(it.lo); y0, y1 = p[:, 1].min(), p[:, 1].max(); c = it.center(y=y0 + (y1 - y0) * .30); it.place((c[0], y0 + (y1 - y0) * .30, c[2])); it.extra = dict(grip2=[0, round((y1 - y0) * .32, 3), 0]); it.flip = True; return it
def bucket():
    it = simple("bucket", "wooden_bucket_01", 1500, .7, .8); it.place((0, float(pts(it.lo)[:, 1].max()) - .008, 0)); it.flip = True; return it      # висит на дужке
def gear():
    def one(n, R, T, t, hole, k, name):
        bm = bmesh.new(); A = np.linspace(0, 2 * np.pi, T * 4, endpoint=False); q = [R if i % 4 in (1, 2) else R * .86 for i in range(T * 4)]; f = [bm.verts.new((a_ * math.cos(a), t / 2, a_ * math.sin(a))) for a, a_ in zip(A, q)]; b = [bm.verts.new((v.co.x, -t / 2, v.co.z)) for v in f]; hf = [bm.verts.new((hole * math.cos(a), t / 2, hole * math.sin(a))) for a in A]; hb = [bm.verts.new((v.co.x, -t / 2, v.co.z)) for v in hf]; N = len(A)
        for i in range(N): j = (i + 1) % N; bm.faces.new((f[i], f[j], hf[j], hf[i])); bm.faces.new((b[j], b[i], hb[i], hb[j])); bm.faces.new((f[j], f[i], b[i], b[j])); bm.faces.new((hf[i], hf[j], hb[j], hb[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bl.obj(name, bm, "steel", smooth=30)
    def mk(h):
        a = one(0, .058, 14, .016, .014, 0, f"a{h}"); move(a, (0, .008, 0)); b = one(0, .038, 10, .014, .010, 0, f"b{h}"); b.rotation_euler = (math.radians(24), 0, .3); bpy.context.view_layer.update(); b.data.transform(b.matrix_world); b.matrix_world = Matrix(); move(b, (.045, .030, .020)); o = [a, b]
        if h: o += [bl.lathe("hub", [(.0145, .016), (.024, .016), (.024, .0185), (.022, .020), (.0145, .020)], (0, 0, 0), "steel", n=32)]
        return o
    def g(m): m.color = m.color * 1.25 + .05; m.metal *= .75; rusty(m, .75, 34, -.05, .3); worn(m, .9, (.50, .47, .42)); m.color = mix(m.color, np.array((.05, .038, .026), F), step(noise(m.p, 30, 4, 4), .12, .4) * .6); grime(m, .45, (.03, .024, .018), 40, rough=.4)
    return floor(pair("gear", mk, .005, g))
def bulb():
    gp = [(0, .108), (.012, .1065), (.022, .100), (.0285, .088), (.030, .076), (.0275, .062), (.020, .046), (.0145, .036), (.0135, .030)]
    def mk(h): n = 28 if h else 10; o = [bl.lathe("base", [(0, 0), (.005, .0005), (.0055, .003), (.010, .0045)] + ([(.0128 + .0009 * (i % 2), .006 + i * .0014) for i in range(14)] if h else [(.0132, .006), (.0132, .024)]) + [(.0138, .026), (.0142, .032), (.0125, .033)], (0, 0, 0), "brass", n=n), bl.pipe("stem", [(0, .030, 0), (0, .058, 0)], .0036, "enamel", n=8 if h else 4)] + [bl.pipe(f"w{i}", p, .0005 if h else .0007, "steel", raw=True, n=5 if h else 3) for i, p in enumerate(([(-.002, .056, 0), (-.012, .076, 0)], [(.002, .056, 0), (.012, .076, 0)], [(-.012, .076, 0), (-.006, .079, .003), (0, .076, 0), (.006, .079, -.003), (.012, .076, 0)]))]; return o
    def g(m): rusty(m, .25, 60, .1, .4); grime(m, .45, f=70)
    it = pair("bulb", mk, .0015, g); it.add("glass.bulb", bl.lathe("gb", gp, (0, 0, 0), "steel", n=16)); R = Matrix.Rotation(math.radians(74), 4, "Y"); [o.data.transform(R) for o in it.all()]; return floor(it)      # лежит на боку
def fuse():
    def mk(h): n = 32 if h else 14; return [bl.lathe("por", [(0, .024), (.0125, .024), (.0175, .025), (.0185, .028), (.0185, .040), (.0170, .043), (.0125, .0445), (.0120, .0425), (.0085, .0425), (.0080, .0455), (0, .0460)], (0, 0, 0), "enamel", n=n), bl.lathe("thr", [(0, 0), (.0045, 0), (.0048, .003), (.0095, .0042)] + ([(.0126 + .0009 * (i % 2), .0055 + i * .0014) for i in range(13)] if h else [(.0131, .0055), (.0131, .0235)]) + [(.0125, .0242)], (0, 0, 0), "brass", n=n)]
    def g(m):      # красим в осях стоячей пробки: сама она уже лежит на боку
        q = m.p @ rot.T + shift; R = np.hypot(q[:, 0], q[:, 2]); y = q[:, 1]; p = y > .0243; c = np.array((.62, .59, .52), F)[None] * (1 + .15 * noise(m.p, 60, 3, 3))[:, None]; m.color = np.where(p[:, None], c, m.color); m.rough = np.where(p, .22, m.rough); m.metal = np.where(p, 0, m.metal); b = p & (R < .0083) & (y > .042); m.color[b] = (.30, .045, .03); so = step(noise(m.p, 45, 8, 4), .05, .3) * p * (~b); m.color = mix(m.color, np.array((.07, .055, .04), F), so * .55); grime(m, .55, f=70)
    it = pair("fuse", mk, .001, g); a = pts(it.lo).copy(); R = Matrix.Rotation(math.radians(68), 4, "Y"); [o.data.transform(R) for o in it.all()]; floor(it); b = pts(it.lo); ca, cb = a.mean(0), b.mean(0); U, _, Vt = np.linalg.svd((b - cb).T @ (a - ca)); rot = (U @ Vt).T.astype(F); shift = (ca - rot @ cb).astype(F); return it
def key():
    def mk(h): n = 14 if h else 6; o = [bl.pipe("bow", [(.0155 * math.sin(a), 0, -.018 + .0125 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 25 if h else 11)], .0030, "iron", raw=True, n=n if h else 5), bl.cyl("sh", (0, 0, -.006), (0, 0, .082), .0036, "iron", n=n, bevel=0), bl.cyl("c1", (0, 0, .002), (0, 0, .0065), .0058, "iron", n=n, bevel=.0006 if h else 0), bl.cyl("c2", (0, 0, .055), (0, 0, .058), .0050, "iron", n=n, bevel=0)] + [bl.box(f"b{i}", s, p, "iron", .0004) for i, (s, p) in enumerate((((.0032, .021, .0055), (0, -.0130, .0655)), ((.0032, .015, .0060), (0, -.0100, .0712)), ((.0032, .021, .0050), (0, -.0130, .0768))))]; return o
    def g(m): rusty(m, .7, 60, -.1, .3); worn(m, .6, (.42, .36, .27)); hand(m, (0, 0, -.018), .03, .5, (.20, .14, .08), .35); grime(m, .5, f=80)
    it = pair("key", mk, .001, g); it.flip = True; return it
def coat():
    def mk(h):
        a = (64, 80) if h else (8, 14); o = [pil(f"{h}{i}", w, d, .022 + i * .036, .038, i * 1.9 + .3, *a, layer="leather", wave=1.3) for i, (w, d) in enumerate(((.46, .36), (.45, .35), (.43, .355)))]; n = 14 if h else 6
        o.append(bl.pipe("col", [(-.17, .124, .13), (-.09, .134, .155), (0, .137, .160), (.09, .134, .155), (.17, .124, .13)], .030, "cloth", bend=.04, n=n * 2 if h else 7, )); o.append(bl.sheet("sl", lambda u, v: (-.06 + (u - .5) * .30, .124 + .016 * math.sin(v * math.pi) + .003 * math.sin(u * 14), -.045 + (v - .5) * .125 + .03 * u), 30 if h else 6, 20 if h else 4, "leather", .004)); return o
    def g(m):
        fl = np.maximum(1 - step(np.abs(m.n[:, 1]) + noise(m.p, 40, 3, 3) * .3, .35, .6), ((m.p[:, 1] > .100) & (m.p[:, 2] > .095)).astype(F)); L = lum(m.color); c = np.array((.27, .165, .085), F)[None] * (np.clip(L / L.mean(), .6, 1.4) * (1 + .5 * noise(m.p, 9, 4, 4)))[:, None]; w = np.array((.50, .44, .33), F)[None] * (.75 + ridged(m.p, 55, 5, 3) * .55 + noise(m.p, 14, 6, 3) * .3)[:, None]; st = step(noise(m.p, 7, 12, 4), .1, .35); c = mix(c, c * .5, st * .7); m.color = mix(c, w, fl); m.rough = mix(.72, 1., fl); m.metal[:] = 0; m.nt[:, :2] += ((np.stack([noise(m.p, 150, 7, 2), noise(m.p, 150, 8, 2)], 1) * .35) * fl[:, None]); grime(m, .45, f=8)
    it = floor(pair("coat", mk, .008, g)); return it
def nailgun():
    """Цвяхомёт: труба со стволом, барабан с гвоздями, бакелитовая рукоять, шланг. Ноль в хвате рукояти."""
    def mk(h):
        n = 40 if h else 14; s = 2 if h else 1; Y = .098; ax = lambda nm, prof, l: bl.lathe(nm, prof, (0, Y, 0), l, n=n, rot=(90, 0, 0)); o = [ax("cyl", [(0, -.075), (.030, -.075), (.038, -.068), (.0385, -.050), (.0345, -.046), (.0345, .070), (.0385, .074), (.0385, .092), (.026, .104), (.018, .108), (.0165, .180), (.0130, .184), (.0075, .184), (.0070, .170), (0, .170)], "boiler"), bl.box("gr", (.032, .125, .046), (0, 0, -.004), "bakelite", .010, rot=(-12, 0, 0), seg=s + 1), bl.box("nk", (.026, .035, .070), (0, .060, .010), "iron", .004), bl.cyl("drum", (-.021, .036, .112), (.021, .036, .112), .050, "boiler", n=n, bevel=.004), bl.cyl("dc", (.021, .036, .112), (.026, .036, .112), .016, "brass", n=n // 2, bevel=.001), bl.box("feed", (.024, .040, .034), (0, .074, .128), "iron", .003), bl.pipe("gd", [(0, .044, .034), (0, .010, .056), (0, -.022, .046), (0, -.034, .020)], .0034, "iron", bend=.012, n=8 if h else 4), bl.box("tr", (.008, .030, .008), (0, .026, .030), "steel", .002, rot=(14, 0, 0)), bl.pipe("hose", [(0, -.060, -.016), (0, -.095, -.026), (.012, -.125, -.075), (.03, -.13, -.15)], .0085, "bakelite", bend=.03, n=12 if h else 6), bl.cyl("nip", (0, -.056, -.016), (0, -.078, -.021), .0125, "brass", n=6, bevel=.001)]
        if h: o += [bl.rivets("b1", [(.030 * math.cos(a), Y + .030 * math.sin(a), .0925) for a in np.arange(6) * 1.047 + .5], .0042, "steel", n=8), bl.rivets("b2", [(.023 * math.cos(a), Y + .023 * math.sin(a), -.0752) for a in np.arange(6) * 1.047], .0045, "steel", (0, 0, -1), n=8), bl.rivets("b3", [(.0212, .036 + .038 * math.sin(a), .112 + .038 * math.cos(a)) for a in np.arange(8) * .785], .003, "steel", (1, 0, 0), n=8)] + [bl.cyl(f"rb{i}", (0, Y, z), (0, Y, z + .004), .0365, "boiler", n=n, bevel=.001) for i, z in enumerate((-.030, -.014, .002, .018, .034, .050))]
        return o
    def g(m):
        L = lum(m.color); y, z = m.p[:, 1], m.p[:, 2]; body = (np.hypot(m.p[:, 0], y - .098) > .0335) & (y > .055) | (np.hypot(y - .036, z - .112) < .052) & (np.abs(m.p[:, 0]) < .0216) & (y < .088) & (z > .058); c = np.array((.30, .16, .045), F)[None] * (np.clip(L / L.mean(), .6, 1.5))[:, None]; m.color = np.where(body[:, None], c, m.color); m.rough = np.where(body, .55, m.rough); m.metal = np.where(body, 0, m.metal); worn(m, .85); rusty(m, .45, 34, .05, .4); hand(m, (0, 0, 0), .07, .5); grime(m, .6, f=36)
    it = pair("nailgun", mk, .004, g, muzzle=[0, .098, .184]); it.flip = True; return it
ALL = {f.__name__: f for f in (plank, nails, iron, cloth, half, note, hammer, crowbar, bucket, gear, bulb, fuse, key, coat, nailgun)}
if __name__ == "__main__": run(__file__, list(ALL), ALL)
