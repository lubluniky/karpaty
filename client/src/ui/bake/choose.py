"""Экран выбора: шестеро спят на лавке старого вагона, луч фонаря будит одного. Слои: темно, свет всюду, шесть проснувшихся.
   python choose.py build wagon|1…6                         собрать часть сцены в $KIT/frame/<часть>.blend: части независимы, одного человека можно пересобрать отдельно
   python choose.py shot wide|tall ДОЛЯ ЛУЧИ dark,lit,1,…   посчитать кадры в out/choose/raw
   python choose.py pack [wide tall]                        слои webp, choose.json и пробные кадры"""
import os, sys, json, math, time, numpy as np
KIT = os.environ.get("KIT", "/tmp/kit"); FR = os.environ.get("FRAME", KIT + "/frame"); os.makedirs(FR, exist_ok=True)
ORDER = [2, 5, 1, 3, 4, 6]; X = dict(zip(ORDER, (-1.56, -.94, -.30, .33, .93, 1.55))); HZ = .245      # место на лавке; таз от стены
SIZE = {"wide": (1824, 840), "tall": (2388, 1668)}; SPAN = {"wide": 4.05, "tall": 3.92}; CAM = (0., 1.20, 4.55); PZ = .32; FACE_Y = {"wide": .305, "tall": .315}; HEAD = 1.22
def view(k):
    """Кадр в плоскости людей: левый край, верх, ширина, высота в метрах."""
    w, h = SIZE[k]; W = SPAN[k]; H = W * h / w; top = HEAD + FACE_Y[k] * H; return -W / 2, top, W, H
def proj(k, p):
    l, t, W, H = view(k); d = CAM[2] - PZ; s = d / (CAM[2] - p[2]); x = CAM[0] + (p[0] - CAM[0]) * s; y = CAM[1] + (p[1] - CAM[1]) * s; return (x - l) / W, (t - y) / H
# ================= сборка =================
def build(part):
    import bpy; from PIL import Image, ImageDraw, ImageFilter
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, "assets/models/src"); LK = os.environ.get("LOOKS", FR + "/looks"); os.path.isdir(LK) and sys.path.insert(0, LK)      # чистые облики, пока их ветка не в main
    import people6 as P; from people6 import bl, flat; from wagon import car, look, geo
    s = bl.reset(); C = bpy.data.collections; new = lambda n: (lambda c: (s.collection.children.link(c), c)[1])(C.new(n))
    done = lambda: (bpy.ops.file.pack_all(), bpy.ops.wm.save_as_mainfile(filepath=f"{FR}/{part}.blend", compress=False), bl.log("готово", part, round(os.path.getsize(f"{FR}/{part}.blend") / 1e6), "МБ"))
    if part == "wagon":
        # ---- вагон: борт с шестью окнами, пояс, сетка, пол, длинная лавка
        car.WZ[:] = [-3.72, -2.48, -1.24, 0, 1.24, 2.48, 3.72]; ps = [-3.1, -1.86, -.62, .62, 1.86, 3.1]; car.PZ[:] = [-4.5, 4.5]; car.W2 = .53; car.Z = 4.6; car.curtains = lambda *a_: None; M = geo.Mesh(); M.push((0, 0, 1.15), (0, np.pi / 2, 0)); car.side(M, 1); car.PZ[:] = ps; car.net(M, 1, -4.4, 4.4); [car.sconce(M, 1, z, False) for z in (-1.86, 1.86)]
        for z in ps: M.box((1.144, 1.25, z), (.022, .84, .150), "veneer", "y", .006); M.box((1.130, 1.25, z), (.014, .70, .080), "veneer", "y", .010, v=.09); M.box((1.142, 1.865, z), (.022, .215, .12), "veneer", "y", .005)
        for y0, y1, hole in ((-.1, .87, 0), (.80, 1.70, 1), (1.638, 2.6, 0)):      # глухая обшивка снаружи: иначе туман светит в щели
            for z in car.WZ: [M.box((1.225, (y0 + y1) / 2, z + q * .585), (.02, y1 - y0, .150), "planks", b=0, j=0) for q in (-1, 1)] if hole else M.box((1.225, (y0 + y1) / 2, z), (.02, y1 - y0, 1.30), "planks", b=0, j=0)
        M.pop()
        M.quad((-5, 0, 0), (0, 0, 6), (10, 0, 0), "floor", 20, 30, g="a"); R = np.random.default_rng(4)
        for i in range(8):      # лавка секциями под каждое окно
            x = (i - 3.5) * 1.24; M.pillow(1.225, .47, .11, "leather", (x, .335, .275), (-.03, 0, 0), 25, 12, .04, .010, [(-.31, .03, .15, .030), (.31, .03, .15, .030)], C=R.uniform(.8, 1.1)); M.pillow(1.225, .44, .07, "leather", (x, .625, .020), (np.pi / 2 - .10, 0, 0), 25, 9, .03, .006, [], seams=[-.31, 0, .31], C=R.uniform(.8, 1.1)); M.box((x, .375 - .035, .515), (1.236, .085, .026), "veneer", "x", .006); M.box((x, .06, .47), (1.236, .10, .02), "veneer", "x", .004, C=.7)
            for q in (-.61, .61): M.prism([(.05, .30), (.05, .06), (.0, .0), (.10, .0)], .03, "veneer") if False else M.box((x + q * .99, .19, .46), (.045, .30, .05), "veneer", "y", .006)
        ob = M.build(lambda n: bl.glass() if n == "glass" else look.mat(n), lambda P_, N, C_: C_ * np.interp(P_[:, 1], [0, .06, .35, 1.7, 1.76, 2.2], [1.7, 2.0, 2.6, 2.4, 1.1, .8])[:, None]); [car.LAMPS.clear()]
        for m in bpy.data.materials:      # лак и кожа из сканов ночью почти чёрные: здесь светлее, чтобы лавка читалась без фонаря
            g = {"veneer": 2.3, "leather": 2.6, "floor": 2.2}.get(m.name.split("|")[0]); q = g and m.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
            if q and q.links: a_ = q.links[0].from_socket; x = m.node_tree.nodes.new("ShaderNodeVectorMath"); x.operation = "SCALE"; x.inputs["Scale"].default_value = g; m.node_tree.links.new(a_, x.inputs[0]); m.node_tree.links.new(x.outputs[0], q)
        # чемоданы и узлы в сетке
        for j, (x, w, h, d, c, r) in enumerate(((-1.75, .62, .20, .26, (.13, .055, .025), 3), (-.55, .46, .24, .24, (.055, .06, .045), -4), (.62, .70, .18, .27, (.09, .035, .02), 2), (1.72, .44, .26, .25, (.10, .085, .06), -3))): bl.box(f"case{j}", (w, h, d), (x, 1.80 + h / 2 - .028, .16), flat(f"case{j}", c, .5, bump=.4, scale=90), .022, rot=(0, r, 0), seg=4); [bl.box(f"strap{j}{q}", (.028, h + .008, d + .008), (x + q * w * .28, 1.80 + h / 2 - .028, .16), flat("strap", (.05, .025, .012), .6), .004, rot=(0, r, 0)) for q in (-1, 1)]; bl.pipe(f"grip{j}", [(x - .06, 1.80 + h * .55, .30), (x - .05, 1.80 + h * .55, .335), (x + .05, 1.80 + h * .55, .335), (x + .06, 1.80 + h * .55, .30)], .009, flat("strap", (.05, .025, .012), .6), .02)
        # у ног: чемодан под лавкой, заплечный мешок, узел; лужа натекла с сапог
        lea = flat("case.f", (.105, .050, .024), .45, bump=.5, scale=70); bl.box("case.f", (.50, .33, .17), (.60, .175, .30), lea, .022, rot=(0, 5, 0), seg=4); [bl.box("case.c", (.050, .050, .176), (.60 + q * .228, .175 + w * .143, .30 - q * .020), flat("brass.f", (.26, .17, .07), .4, 1.), .006, rot=(0, 5, 0), seg=2) for q in (-1, 1) for w in (-1, 1)]; bl.pipe("case.g", [(.53, .34, .305), (.54, .385, .305), (.66, .385, .295), (.67, .34, .295)], .010, lea, .02)
        def sack(n, at, r, mt, seed, tie):
            u = np.linspace(0, 1, 34); a = np.linspace(0, 2 * np.pi, 56, endpoint=False); R_ = np.interp(u, [0, .04, .30, .62, .80, .86, .93, 1], [.0, .80, 1., .80, .34, .20, .34, .30]); U, A = np.meshgrid(u, a, indexing="ij"); rr = R_[:, None] * (1 + .10 * np.sin(A * 3 + seed + U * 4) * (1 - U) + .16 * np.sin(A * 11 + seed) * np.clip((U - .55) / .3, 0, 1) * R_[:, None]); V = np.stack([at[0] + r[0] * rr * np.sin(A), at[1] + r[1] * U - .03 * np.sin(A * 2 + seed) * U, at[2] + r[2] * rr * np.cos(A)], -1).reshape(-1, 3); m_ = len(a); F = [(i * m_ + j, i * m_ + (j + 1) % m_, (i + 1) * m_ + (j + 1) % m_, (i + 1) * m_ + j) for i in range(len(u) - 1) for j in range(m_)]; P.mesh(s.collection, n, V, F, mt); q = r[1] * .86 + at[1]; bl.pipe(n + ".tie", [(at[0] + r[0] * .24 * math.sin(t), q, at[2] + r[2] * .24 * math.cos(t)) for t in np.linspace(0, math.tau, 25)], .007, tie, raw=True)
        rope = flat("rope", (.20, .15, .09), .9, bump=.6, scale=300); sack("sack", (-1.245, .0, .50), (.155, .40, .130), flat("sack", (.085, .078, .050), .92, bump=.5, scale=130), 1., rope); sack("bundle", (1.250, .0, .47), (.150, .29, .125), flat("bundle", (.100, .085, .075), .95, bump=.5, scale=150), 2.6, rope)
        rp = np.random.default_rng(8); an = np.linspace(0, 2 * np.pi, 90, endpoint=False); wet = flat("puddle", (.012, .010, .009), .05); wet.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = .6
        for cx, cz, rx, rz, sd in ((-.36, .98, .26, .13, 1.), (.02, 1.16, .07, .035, 2.), (-.62, 1.12, .05, .03, 4.)): q = 1 + .22 * np.sin(an * 2 + sd) + .13 * np.sin(an * 5 + sd * 2) + .07 * np.sin(an * 9 + sd * 5); P.mesh(s.collection, f"puddle{sd}", np.stack([cx + rx * q * np.sin(an), np.full(90, .0025), cz + rz * q * np.cos(an)], 1), [tuple(range(90))], wet)
        # ---- за стеклом: ночь, туман и ели; на стекле сырость. См. night.py
        import night as NT; f16 = lambda n, a: (lambda im: (im.colorspace_settings.__setattr__("name", "Non-Color"), im.pixels.foreach_set(np.dstack([a, np.ones(a.shape[:2])])[::-1].astype(np.float32).ravel()), im.pack(), im)[-1])(bpy.data.images.new(n, a.shape[1], a.shape[0], alpha=False, float_buffer=True))
        def pane(n, im, q, glow, al=None):
            m = bpy.data.materials.new(n); m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links.new; N.clear(); e = N.new("ShaderNodeEmission"); t = N.new("ShaderNodeTexImage"); t.image = im; o = N.new("ShaderNodeOutputMaterial"); K(t.outputs[0], e.inputs[0]); e.inputs[1].default_value = glow; sh = e
            if al: ta = N.new("ShaderNodeTexImage"); ta.image = al; d = N.new("ShaderNodeBsdfDiffuse"); d.inputs[0].default_value = (.10, .11, .12, 1); ad = N.new("ShaderNodeAddShader"); K(e.outputs[0], ad.inputs[0]); K(d.outputs[0], ad.inputs[1]); tr = N.new("ShaderNodeBsdfTransparent"); sh = N.new("ShaderNodeMixShader"); K(ta.outputs[0], sh.inputs[0]); K(tr.outputs[0], sh.inputs[1]); K(ad.outputs[0], sh.inputs[2])
            K(sh.outputs[0], o.inputs[0]); me = bpy.data.meshes.new(n); me.from_pydata([(q[0], q[4], q[2]), (q[1], q[4], q[2]), (q[1], q[4], q[3]), (q[0], q[4], q[3])], [], [(0, 1, 2, 3)]); l = me.uv_layers.new(); [setattr(l.data[i], "uv", c) for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)])]; me.materials.append(m); ob = bpy.data.objects.new(n, me); s.collection.objects.link(ob); return ob
        pane("night", f16("night", NT.fog()), (-7.5, 7.5, -.6, 3.9, 3), 1.); c, al = NT.wet([(X[4] + .03, 1.30, .19, .95), (X[6] - .16, 1.24, .13, .7)]); g = pane("wet", f16("wet", c), (NT.X0, NT.X1, NT.Y0, NT.Y1, .052), 1., f16("wet.a", np.dstack([al] * 3))); g.visible_shadow = False
        [(c_.objects.unlink(q), W0.objects.link(q)) for W0 in [new("wagon")] for q in list(s.collection.objects) for c_ in [s.collection]]; return done()
    # ---- люди: пока у looks нет всех вещей человека, его прежняя часть остаётся
    i = int(part); no = P.missing(i)
    if no: return print("нет вещей", P.KEY[i], no, flush=True)
    pts = P.build(i, (X[i], 0, HZ), new, item); json.dump(pts, open(f"{FR}/{i}.json", "w")); done()
def item(bl, flat, kind, c):
    x, y, z = c; br = flat("it.brass", (.60, .38, .13), .32, 1., bump=.15, scale=160); st = flat("it.steel", (.42, .42, .41), .35, 1.); T = lambda *p: (x + p[0], y + p[1], z + p[2])
    if kind == "warmer":
        bl.lathe("warmer", [(0, -.050), (.040, -.050), (.050, -.040), (.052, .018), (.046, .030), (0, .030)], c, br, 48); bl.lathe("lid", [(.047, .030), (.049, .036), (.030, .054), (.010, .060), (.010, .068), (0, .070)], c, br, 48); em = bl.emissive("ember", (1, .30, .05), 9.)
        for r in range(3):
            for j in range(14): a = (j + .5 * (r % 2)) / 14 * math.tau; bl.glow("hole", T(.0522 * math.sin(a), -.022 + r * .016, .0522 * math.cos(a)), .0032).data.materials[0] = em
        l = bl.lamp("fire.warmer", T(0, .03, .085), .55, .03, (1, .42, .12))
    if kind == "call": bl.lathe("call", [(0, -.045), (.008, -.045), (.0095, -.030), (.0085, -.012), (.0125, .004), (.0135, .024), (.010, .042), (.006, .046), (0, .044)], c, flat("it.pear", (.22, .10, .040), .38, coat=.3, scale=220), 28, rot=(20, 0, 28)); bl.pipe("cord", [T(.012, -.03, .0), T(.02, -.09, .01), T(-.02, -.13, .0), T(-.05, -.06, -.02)], .0018, flat("it.cord", (.10, .075, .05), .9), .02)
    if kind == "gauze":
        w = flat("it.gauze", (.36, .31, .245), .95, bump=.6, scale=260); bl.cyl("gauze", T(-.048, 0, 0), T(.048, 0, 0), .033, w, n=40, bevel=.006); bl.sheet("tail", lambda u, v: T((-.044 + .088 * v) * (1 - .10 * u) + .010 * u * u, -.012 - .078 * u + .006 * v * u, .033 + .013 * math.sin(u * 7) + .004 * math.sin(v * 6)), 24, 10, w, thick=.0012)
    if kind == "dynamo":
        d = flat("it.dyn", (.085, .105, .090), .42, .3, bump=.2); bl.lathe("dyn", [(0, -.055), (.018, -.055), (.026, -.040), (.026, .020), (.031, .040), (.031, .056), (.027, .058)], c, d, 32, rot=(90, 0, 0)); bl.lathe("lens", [(0, .053), (.027, .056)], c, flat("it.lens", (.65, .68, .66), .08, .6), 32, rot=(90, 0, 0)); bl.box("lever", (.018, .010, .085), T(0, -.040, -.005), st, .004, rot=(-10, 0, 0))
    if kind == "key":
        bl.pipe("ring", [T(.028 * math.sin(a), .012 + .028 * math.cos(a), .012) for a in np.linspace(0, math.tau, 33)], .0028, st, raw=True); bl.cyl("shank", T(0, -.016, .012), T(.008, -.090, .016), .0065, st, n=20); bl.cyl("head", T(.008, -.086, .016), T(.011, -.112, .018), .0115, st, n=3, bevel=.001); bl.box("bow", (.030, .010, .008), T(0, -.018, .012), st, .003)
    if kind == "watch":
        bl.cyl("watch", T(0, 0, -.007), T(0, 0, .007), .029, st, n=48, bevel=.003); bl.cyl("dial", T(0, 0, .0068), T(0, 0, .0078), .0245, flat("it.dial", (.78, .75, .66), .5), n=48, bevel=0); bl.cyl("crown", T(0, .028, 0), T(0, .042, 0), .005, st, n=16); bl.box("hand", (.0012, .019, .0008), T(.003, .008, .0085), flat("it.blk", (.01, .01, .01), .5), 0, rot=(0, 0, -18)); [bl.box("tick", (.0011, .0035, .0006), T(.0215 * math.sin(a), .0215 * math.cos(a), .0082), flat("it.blk", (.01, .01, .01), .5), 0, rot=(0, 0, -math.degrees(a))) for a in np.arange(12) / 12 * math.tau]
        bl.pipe("cord", [T(0, .045, 0), T(-.02, .03, -.02), T(-.035, -.05, -.02), T(-.01, -.13, -.0), T(.02, -.06, -.03)], .002, flat("it.cord2", (.085, .092, .11), .92), .02)
# ================= кадры =================
def beam(p, E=lambda n, d: float(os.environ.get(n, d))):
    """Откуда бьёт фонарь, куда и какой раствор: по этим же числам экран рисует конус с пылью."""
    f, q = np.array(p["face"]), np.array(p["item"]); a = E("AIM", .42); return (f[0] + (1 if f[0] < .2 else -1) * E("SIDE", 2.15), E("TOP", 1.95), 3.15), tuple(f * a + q * (1 - a)), E("CONE", 16.)
def shot(k, K, spp, what):
    import bpy; from mathutils import Vector
    bpy.ops.wm.open_mainfile(filepath=FR + "/wagon.blend"); s = bpy.context.scene; pts = {}
    for i in range(1, 7):
        if not os.path.exists(f"{FR}/{i}.json"): continue
        pts[i] = json.load(open(f"{FR}/{i}.json"))
        with bpy.data.libraries.load(f"{FR}/{i}.blend") as (src_, dst): dst.collections = [c for c in src_.collections if c in (f"{i}s", f"{i}a")]
        [s.collection.children.link(c) for c in dst.collections]
    E = lambda n, d: float(os.environ.get(n, d))
    for m in bpy.data.materials:      # ворс тише и цвет глуше: в холодном свете сукно иначе синее и велюровое
        if not m.use_nodes: continue
        for n_ in m.node_tree.nodes:
            if n_.type == "HUE_SAT": who = m.name.split(".")[0][-1]; n_.inputs["Saturation"].default_value *= {"1": 1.12, "3": 1.05, "4": .85, "5": .85}.get(who, 1.); n_.inputs["Hue"].default_value = {"3": .503}.get(who, .5)      # герой узнаётся по цвету: охра и бордо не должны сереть
            if n_.type == "BSDF_PRINCIPLED": n_.inputs["Sheen Weight"].default_value *= E("SHEEN", .3)
            if n_.type == "BSDF_PRINCIPLED" and m.name.startswith("puddle"): n_.inputs["Alpha"].default_value = .5
    G = lambda p: Vector((p[0], -p[2], p[1]))
    def area(name, at, to, size, e, col, spread=180): l = bpy.data.lights.new(name, "AREA"); l.spread = math.radians(spread); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.energy = e; l.color = col; o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = G(at); o.rotation_euler = (G(to) - G(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = o.visible_glossy = False; return o
    area("fill", (-.5, 2.6, 4.2), (0, .8, .3), (4., 1.6), E("FILL", 4.), (.55, .70, 1.)); area("fogl", (0, 1.9, -.75), (0, .9, 1.2), (7., 1.0), E("BACK", 170.), (.66, .82, 1.)); area("stove", (-4.2, .9, 2.2), (-.5, .7, .3), (.5, .5), E("STOVE", 28.), (1, .40, .13))
    area("rim", (0, 1.74, .10), (0, 1.05, .34), (7., .06), E("RIM", 14.), (.68, .84, 1.), 120); area("low", (0, 1.05, 2.9), (0, .22, .45), (6.4, .3), E("LOW", 8.), (.80, .87, 1.), 48)      # край по плечам от окон; слабый низ, чтобы ноги и пол не проваливались
    for n_ in ("night", "wet"): next(x for x in bpy.data.materials[n_].node_tree.nodes if x.type == "EMISSION").inputs[1].default_value = E("FOG", 1.5)
    cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); s.collection.objects.link(cam); s.camera = cam; l, t, W, H = view(k); d = CAM[2] - PZ; cam.location = G(CAM); cam.rotation_euler = (math.pi / 2, 0, 0); cd.sensor_fit = "HORIZONTAL"; cd.sensor_width = 36; cd.lens = 36 * d / W; cd.shift_x = (l + W / 2 - CAM[0]) / W; cd.shift_y = (t - H / 2 - CAM[1]) / W; cd.clip_start = .05; cd.dof.use_dof = True; cd.dof.focus_distance = d; cd.dof.aperture_fstop = 2.8
    y = s.cycles; s.render.engine = "CYCLES"; y.device = "CPU"; y.samples = spp; y.use_adaptive_sampling = True; y.adaptive_threshold = .02; y.use_denoising = True; y.denoiser = "OPENIMAGEDENOISE"; y.max_bounces = 7; y.transparent_max_bounces = 24; y.sample_clamp_indirect = 3; y.caustics_reflective = y.caustics_refractive = False; s.render.use_persistent_data = True
    w, h = SIZE[k]; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = round(w * K), round(h * K), 100; s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.view_settings.exposure = E("EXP", .5); s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_depth = "16"; os.makedirs("out/choose/raw", exist_ok=True)
    def torch(to, ang, e, blend=.75, at=(.75, .80, 3.7)): l = bpy.data.lights.new("torch", "SPOT"); l.energy = e; l.color = (1, .80, .55); l.spot_size = math.radians(ang); l.spot_blend = blend; l.shadow_soft_size = .06; o = bpy.data.objects.new("torch", l); s.collection.objects.link(o); o.location = G(at); o.rotation_euler = (G(to) - G(at)).to_track_quat("-Z", "Y").to_euler(); return o
    for n in what:
        for i in range(1, 7):
            for st in "sa": c = bpy.data.collections.get(f"{i}{st}"); c and setattr(c, "hide_render", (st == "a") != (n == str(i)))
        o = None
        if n == "lit": o = torch((0, .95, .3), 62, E("TORCH", 420), 1.)
        elif n != "dark":
            p = pts[int(n)]; f, q = np.array(p["face"]), np.array(p["item"]); at, to, ang = beam(p, E); o = torch(to, ang, E("TORCH", 370), .55, at)
            pool = bpy.data.collections.get("pool") or bpy.data.collections.new("pool"); [pool.objects.unlink(q) for q in list(pool.objects)]; mates = {q.name for j in range(1, 7) if j != int(n) for st in "sa" for q in (bpy.data.collections.get(f"{j}{st}").objects if bpy.data.collections.get(f"{j}{st}") else ())}; [pool.objects.link(q) for q in s.objects if q.type != "LIGHT" and q.name not in mates]; o.light_linking.receiver_collection = pool      # луч находит одного: соседи остаются в темноте
        box = None      # одному человеку хватает своего куска кадра: остальное упаковка берёт из тёмного
        if n not in ("dark", "lit") and not os.environ.get("FULL"): cx = proj(k, pts[int(n)]["face"])[0]; box = [max(0, cx - .215), min(1, cx + .215), .03, .84]
        r_ = s.render; r_.use_border = box is not None; r_.use_crop_to_border = False
        if box: r_.border_min_x, r_.border_max_x, r_.border_min_y, r_.border_max_y = box[0], box[1], 1 - box[3], 1 - box[2]
        json.dump(box, open(f"out/choose/raw/{k}-{n}.json", "w"))
        t0 = time.time(); s.render.filepath = os.path.abspath(f"out/choose/raw/{k}-{n}.png"); bpy.ops.render.render(write_still=True); print("кадр", k, n, round(time.time() - t0), "с", flush=True)
        if o: bpy.data.objects.remove(o)
if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "build": build(a[1])
    elif a[0] == "shot": shot(a[1], float(a[2]), int(a[3]), (a[4] if len(a) > 4 else "dark,lit,1,2,3,4,5,6").split(","))
    elif a[0] == "pack": import choosepack; choosepack.pack(a[1:] or ["wide", "tall"])
