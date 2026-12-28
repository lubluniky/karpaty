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
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, "assets/models/src")
    import people6 as P; from people6 import bl, human, sit, mesh, fabric, flat, knit, flesh, card, noise, step, tris, vnormals, Pose, qrot; from kit import scans; from wagon import car, look, geo; from mathutils.bvhtree import BVHTree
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
        # ---- за стеклом: туман и ели, самое светлое место кадра
        W_, H_ = 3000, 900; rng = np.random.default_rng(3); v = np.linspace(0, 1, H_)[:, None]; u = np.linspace(0, 1, W_)[None]
        def fb(cell, seed):
            a = 0; q = .5
            for o in range(4): r = np.random.default_rng(seed + o); n = r.random((H_ // max(4, cell >> o) + 2, W_ // max(4, cell >> o) + 2)); a = a + q * np.asarray(Image.fromarray((n * 255).astype("u1")).resize((W_, H_), Image.BICUBIC), float) / 255; q /= 2
            return a
        fog = (.30 + .75 * np.exp(-((v - .56) / .26) ** 2)) * (.70 + .62 * fb(500, 5)) * (.80 + .35 * np.exp(-((u - .40) / .22) ** 2))
        def spr(n, h0, h1, dens, val, seed, img, sig):
            r = np.random.RandomState(seed); m = Image.new("L", (W_, H_), 0); d = ImageDraw.Draw(m)
            for i in range(n):
                cx = r.uniform(-60, W_ + 60); h = r.uniform(h0, h1); g = H_ + 20; top = g - h; wd = h * r.uniform(.12, .17); d.polygon([(cx - 5, g), (cx + 5, g), (cx + 1, top), (cx - 1, top)], fill=255)
                for j in range(int(h / 11)):
                    t = j * 11 / h; y = top + h * t * .95; w = wd * t ** .85 * r.uniform(.6, 1.1)
                    for sg in (-1, 1): e = w * r.uniform(.7, 1.1); d.polygon([(cx, y - 3), (cx + sg * e * .55, y + e * .14), (cx + sg * e, y + e * .36), (cx + sg * e * .5, y + e * .30 + 4), (cx, y + 8)], fill=255)
            a = np.asarray(m.filter(ImageFilter.GaussianBlur(sig)), float) / 255 * dens; return img * (1 - a) + val * a
        fog = spr(120, 330, 480, .22, .22, 1, fog, 5); fog = spr(44, 420, 600, .34, .14, 2, fog, 3.); fog = spr(12, 560, 820, .50, .07, 3, fog, 2.); fog = fog * (1 - .55 * np.clip((v - .86) / .14, 0, 1)); im = np.stack([fog * .60, fog * .80, fog * .96], -1); Image.fromarray((np.clip(im, 0, 1) ** (1 / 2.2) * 255).astype("u1")).save(P.TMP + "/night.png")
        m = bpy.data.materials.new("night"); m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links.new; N.clear(); e = N.new("ShaderNodeEmission"); t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(P.TMP + "/night.png"); t.image.pack(); o = N.new("ShaderNodeOutputMaterial"); K(t.outputs[0], e.inputs[0]); e.inputs[1].default_value = .42; K(e.outputs[0], o.inputs[0]); me = bpy.data.meshes.new("night"); me.from_pydata([(-7.5, 3, -.6), (7.5, 3, -.6), (7.5, 3, 3.9), (-7.5, 3, 3.9)], [], [(0, 1, 2, 3)]); l = me.uv_layers.new(); [setattr(l.data[i], "uv", c) for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)])]; me.materials.append(m); s.collection.objects.link(bpy.data.objects.new("night", me))
        [(c_.objects.unlink(q), W0.objects.link(q)) for W0 in [new("wagon")] for q in list(s.collection.objects) for c_ in [s.collection]]; return done()
    # ---- люди
    COL = {1: (.215, .135, .058), 2: (.085, .105, .055), 3: (.165, .020, .028), 4: (.095, .135, .185), 5: (.022, .034, .085), 6: (.120, .138, .170)}; LEG = {1: (.045, .042, .040), 2: (.060, .052, .036), 3: (.040, .045, .060), 4: (.055, .070, .100), 5: (.022, .030, .062), 6: (.075, .060, .055)}
    PLAIN = {1: .25, 2: .92, 3: .85, 4: .80, 5: .95, 6: .05}; FAT = {1: .016, 2: .006, 3: -.002, 4: .0, 5: .0, 6: .0}; SC = {1: 1.0, 2: 1.03, 3: 1.0, 4: .985, 5: .985, 6: 1.0}; pts = {}
    for i in [int(part)]:
        h = P.person(i); r = h.ref.rig; k = r.k; a, b, (kind, c) = P.poses(i, r); mats = {}; f = P.paint(h); png = P.skin.tex(h.cfg["skin"]); org = np.array([X[i], 0, HZ]); male = h.who == "m"; dh = r.pos["head"] - h.rig.pos["head"]; kn = r.pos["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax)
        fit = lambda v: (np.asarray(v) - [0, .42, 0]) * SC[i] + [0, .42, 0] + org
        M_ = {"jacket": fabric(f"jk{i}", COL[i], .9 if i != 6 else .55, .3, 900 if i != 2 else 500, .10 + .28 * PLAIN[i], .30), "legs": fabric(f"lg{i}", LEG[i], .92, .2, 1100, .22, .35), "boots": flat(f"bt{i}", (.035, .024, .016), .5, bump=.3), "face": flesh(f"sk{i}", f + ".png", f + "-r.png", f + "-h.png", (.5, .3, 1., .8)), "hand": flesh(f"hd{i}", png, tint=(.80, .70, .66)), "dark": flat("dark", (.012, .011, .010), .9)}
        coll = {3: (.62, .57, .48), 5: (.022, .034, .085)}.get(i); M_["collar"] = fabric(f"cl{i}", coll, .9, .4, 700, .2, .15) if coll else M_["jacket"]
        jk, jn, bt = P.wear(h, "jacket"), P.wear(h, "jeans"), P.wear(h, "boots"); hp = P.wear(h, "hood") if i in (4, 6) else None
        W = {q: x.copy() for q, x in h.W.items()}; W["head"] = W["head"] + W.pop("jaw") + W.pop("lid_l") + W.pop("lid_r"); arm = sum(h.W[q] for q in P.ARMS); lowc = (h.v - h.rig.pos["neck"]) @ ax; ff = [j for j, q in enumerate(h.faces) if lowc[list(q)].min() > -.050 and arm[list(q)].max() < .3]; hw = sum(h.W[f"{x}_{q}"] for x in ("hand", "fingers", "grip", "thumb") for q in "lr") > .55; hf = [j for j, q in enumerate(h.faces) if hw[list(q)].all()]
        G = {n: P.hat(h, n) for n in {1: ["fur"], 2: ["hood"], 3: [], 4: ["cap"], 5: ["kerchief"], 6: ["scarf"]}[i]}
        for st, pose in (("s", a), ("a", b)):
            col = new(f"{i}{st}"); cl = lambda n, v, fc, mt, **kw: mesh(col, f"{i}{st}.{n}", fit(v), fc, mt, **kw)
            hv = h.v.copy()
            if st == "s": hv = hv + h.dblink["l"] + h.dblink["r"]
            elif i in (2, 6): hv = hv + .12 * (h.dblink["l"] + h.dblink["r"])
            pv = P.lbs(r, pose, hv + dh, W); cl("face", pv, [h.faces[j] for j in ff], M_["face"], uv=h.uv, fuv=[h.fuv[j] for j in ff], sub=2); cl("hands", P.lbs(r, pose, h.ref.v, h.ref.W), [h.faces[j] for j in hf], M_["hand"], uv=h.uv, fuv=[h.fuv[j] for j in hf], sub=2)
            for n, pth, mt in (("eyes", "mh/eyes/high-poly/high-poly", card(f"ey{i}", f"{P.src.D}/mh/eyes/materials/{h.cfg['eye']}_eye.png", None, .06) if "eye" not in mats else mats["eye"]), ("lash", "mh/eyelashes/eyelashes02/eyelashes02", card(f"la{i}", P.skin.tex("mh/eyelashes/eyelashes02")))):
                if n == "lash" and st == "s": continue
                v, F, T, FT, w = P.mhclo(h, pth + ".mhclo"); cl(n, P.lbs(r, pose, v + dh, {"head": np.ones(len(v))}), F, mt, uv=T, fuv=FT)
            if h.cfg["hair"]: v, F, T, FT, w = P.mhclo(h, h.cfg["hair"] + "/" + h.cfg["hair"].split("/")[-1] + ".mhclo"); wd = step(v[:, 1], h.rig.pos["neck"][1] - .02, h.rig.pos["neck"][1] + .06); cl("hair", P.lbs(r, pose, v + dh, {"head": wd + 1e-6, "chest": 1 - wd}), F, card(f"hr{i}", P.skin.tex(h.cfg["hair"]), h.cfg["hcol"]), uv=T, fuv=FT)
            v = jk["v"] * (1 - PLAIN[i]) + jk["p0"] * PLAIN[i]; nn = vnormals(jk["v"], jk["f"]); v = v + nn * (FAT[i] + .0045 * PLAIN[i] * noise(jk["p0"], (11, 17, 11), 40 + i, 3))[:, None]; jv = P.lbs(r, pose, v, jk["W"]); jf = jk["f"]; isc = (jk["k"][jf] == 2).all(1); sm_ = jk["s"] if PLAIN[i] < .5 else np.where(jk["k"] == 5, .0, .05)
            o = cl("jacket", jv, jf, M_["jacket"], p0=jk["p0"], s=sm_); o.data.materials.append(M_["collar"]); o.data.polygons.foreach_set("material_index", isc.astype(np.int32)); o.modifiers.new("t", "SOLIDIFY").thickness = -.004
            cl("legs", P.lbs(r, pose, jn["v"], jn["W"]), jn["f"], M_["legs"], p0=jn["p0"], s=jn["s"]); cl("boots", P.lbs(r, pose, bt["v"], bt["W"]), bt["f"], M_["boots"])
            if hp is not None: cl("hood", P.lbs(r, pose, hp["v"], hp["W"]), hp["f"], M_["jacket"], p0=hp["p0"], s=hp["s"])
            for n, (v, fc, w) in G.items(): mt = {"fur": lambda: fabric("fur1", (.026, .019, .014), .97, .25, 260, .5, .5), "hood": lambda: M_["jacket"], "cap": lambda: fabric("cap4", (.060, .064, .070), .95, .5, 420, .2, .3), "kerchief": lambda: fabric("ker5", (.230, .018, .034), .75, .4, 900, .35, .25), "scarf": lambda: fabric("scf6", (.55, .50, .41), .95, .6, 300, .4, .2)}[n](); cl(n, P.lbs(r, pose, v + dh, {"head": w, "chest": 1 - w}), fc, mt, p0=v)
            bv = BVHTree.FromPolygons(fit(jv).tolist(), jf.tolist())
            def lie(q, lift=.005):      # точка на груди: луч спереди
                hit = bv.ray_cast((float(q[0]), float(q[1]), 2.), (0, 0, -1.)); return np.array(hit[0]) + np.array(hit[1]) * lift if hit[0] is not None else None
            sh = {q: fit(r.fk(pose)[f"upperarm_{q}"][1]) for q in "lr"}; hipc = fit(r.fk(pose)["hips"][1])
            if i in (3, 4):      # ремень сумки, провод у плеча
                A, B = (sh["l"] + [-.055, .06, 0], hipc + [-.15, .02, 0]) if i == 3 else (sh["r"] + [.02, .04, 0], sh["r"] + [.10, -.30, 0]); L = [q for q in (lie(A * (1 - t) + B * t + ([.02 * math.sin(t * 9), 0, 0] if i == 4 else 0), .006) for t in np.linspace(0, 1, 26)) if q is not None]
                if len(L) > 4:
                    L = np.array(L); L[1:-1] = (L[:-2] + 2 * L[1:-1] + L[2:]) / 4
                    if i == 4: q = bl.pipe(f"{i}{st}.wire", L.tolist(), .0035, M_["dark"], raw=True)
                    else: d = (B - A) / np.linalg.norm(B - A); sd = np.cross(d, [0, 0, 1.]); V_ = np.concatenate([np.stack([p - sd * .017, p + [0, 0, .003], p + sd * .017]) for p in L]); F__ = [(j * 3 + q, j * 3 + q + 1, j * 3 + q + 4, j * 3 + q + 3) for j in range(len(L) - 1) for q in (0, 1)]; q = mesh(col, f"{i}{st}.strap", V_, F__, flat("strap3", (.075, .040, .018), .55)); q.modifiers.new("t", "SOLIDIFY").thickness = .004; q = None
                    if q: [c_.objects.unlink(q) for c_ in q.users_collection]; col.objects.link(q)
            if i == 5:      # пуговицы формы в два ряда
                for q in (-1, 1):
                    for y in np.linspace(sh["l"][1] - .10, hipc[1] + .10, 4):
                        t = lie((org[0] + q * .052, y), .002)
                        if t is not None: u_ = bl.glow("btn", tuple(t), .0085); u_.data.materials.clear(); u_.data.materials.append(flat("btn", (.62, .42, .16), .3, 1.)); u_.scale = (1, .45, 1); [c_.objects.unlink(u_) for c_ in u_.users_collection]; col.objects.link(u_)
            if st == "a":
                ic = fit(np.array(c) * k); old = set(bpy.data.objects); item(bl, flat, kind, ic); [([c_.objects.unlink(q) for c_ in q.users_collection], col.objects.link(q)) for q in set(bpy.data.objects) - old]
                fc = fit(P.lbs(r, pose, ((h.eye["l"][0] + h.eye["r"][0]) / 2 + dh)[None] - [0, .030, 0], {"head": np.ones(1)}))[0]; pts[i] = dict(face=fc.tolist(), item=ic.tolist())
            bl.log("человек", i, st)
    json.dump(pts[i], open(f"{FR}/{i}.json", "w")); done()
def item(bl, flat, kind, c):
    x, y, z = c; br = flat("it.brass", (.60, .38, .13), .32, 1., bump=.15, scale=160); st = flat("it.steel", (.42, .42, .41), .35, 1.); T = lambda *p: (x + p[0], y + p[1], z + p[2])
    if kind == "warmer":
        bl.lathe("warmer", [(0, -.050), (.040, -.050), (.050, -.040), (.052, .018), (.046, .030), (0, .030)], c, br, 48); bl.lathe("lid", [(.047, .030), (.049, .036), (.030, .054), (.010, .060), (.010, .068), (0, .070)], c, br, 48); em = bl.emissive("ember", (1, .30, .05), 9.)
        for r in range(3):
            for j in range(14): a = (j + .5 * (r % 2)) / 14 * math.tau; bl.glow("hole", T(.0522 * math.sin(a), -.022 + r * .016, .0522 * math.cos(a)), .0032).data.materials[0] = em
        l = bl.lamp("fire.warmer", T(0, .03, .085), .55, .03, (1, .42, .12))
    if kind == "call": bl.lathe("call", [(0, -.045), (.008, -.045), (.0095, -.030), (.0085, -.012), (.0125, .004), (.0135, .024), (.010, .042), (.006, .046), (0, .044)], c, flat("it.pear", (.22, .10, .040), .38, coat=.3, scale=220), 28, rot=(20, 0, 28)); bl.pipe("cord", [T(.012, -.03, .0), T(.02, -.09, .01), T(-.02, -.13, .0), T(-.05, -.06, -.02)], .0018, flat("it.cord", (.10, .075, .05), .9), .02)
    if kind == "gauze":
        w = flat("it.gauze", (.80, .77, .70), .95, bump=.6, scale=260); bl.cyl("gauze", T(-.048, 0, 0), T(.048, 0, 0), .033, w, n=40, bevel=.006); bl.sheet("tail", lambda u, v: T(-.044 + .088 * v, -.012 - .115 * u, .033 + .010 * math.sin(u * 5)), 20, 6, w, thick=.0012)
    if kind == "dynamo":
        d = flat("it.dyn", (.085, .105, .090), .42, .3, bump=.2); bl.lathe("dyn", [(0, -.055), (.018, -.055), (.026, -.040), (.026, .020), (.031, .040), (.031, .056), (.027, .058)], c, d, 32, rot=(90, 0, 0)); bl.lathe("lens", [(0, .053), (.027, .056)], c, flat("it.lens", (.65, .68, .66), .08, .6), 32, rot=(90, 0, 0)); bl.box("lever", (.018, .010, .085), T(0, -.040, -.005), st, .004, rot=(-10, 0, 0))
    if kind == "key":
        bl.pipe("ring", [T(.028 * math.sin(a), .012 + .028 * math.cos(a), .012) for a in np.linspace(0, math.tau, 33)], .0028, st, raw=True); bl.cyl("shank", T(0, -.016, .012), T(.008, -.090, .016), .0065, st, n=20); bl.cyl("head", T(.008, -.086, .016), T(.011, -.112, .018), .0115, st, n=3, bevel=.001); bl.box("bow", (.030, .010, .008), T(0, -.018, .012), st, .003)
    if kind == "watch":
        bl.cyl("watch", T(0, 0, -.007), T(0, 0, .007), .029, st, n=48, bevel=.003); bl.cyl("dial", T(0, 0, .0068), T(0, 0, .0078), .0245, flat("it.dial", (.78, .75, .66), .5), n=48, bevel=0); bl.cyl("crown", T(0, .028, 0), T(0, .042, 0), .005, st, n=16); bl.box("hand", (.0012, .019, .0008), T(.003, .008, .0085), flat("it.blk", (.01, .01, .01), .5), 0, rot=(0, 0, -18)); [bl.box("tick", (.0011, .0035, .0006), T(.0215 * math.sin(a), .0215 * math.cos(a), .0082), flat("it.blk", (.01, .01, .01), .5), 0, rot=(0, 0, -math.degrees(a))) for a in np.arange(12) / 12 * math.tau]
        bl.pipe("cord", [T(0, .045, 0), T(-.02, .03, -.02), T(-.035, -.05, -.02), T(-.01, -.13, -.0), T(.02, -.06, -.03)], .002, flat("it.cord2", (.16, .02, .02), .9), .02)
# ================= кадры =================
def shot(k, K, spp, what):
    import bpy; from mathutils import Vector
    bpy.ops.wm.open_mainfile(filepath=FR + "/wagon.blend"); s = bpy.context.scene; pts = {}
    for i in range(1, 7):
        if not os.path.exists(f"{FR}/{i}.json"): continue
        pts[i] = json.load(open(f"{FR}/{i}.json"))
        with bpy.data.libraries.load(f"{FR}/{i}.blend") as (src_, dst): dst.collections = [c for c in src_.collections if c in (f"{i}s", f"{i}a")]
        [s.collection.children.link(c) for c in dst.collections]
    G = lambda p: Vector((p[0], -p[2], p[1]))
    def area(name, at, to, size, e, col): l = bpy.data.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size, l.size_y = size; l.energy = e; l.color = col; o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = G(at); o.rotation_euler = (G(to) - G(at)).to_track_quat("-Z", "Y").to_euler(); o.visible_camera = o.visible_glossy = False; return o
    E = lambda n, d: float(os.environ.get(n, d))
    area("fill", (-.5, 2.6, 4.2), (0, .8, .3), (4., 1.6), E("FILL", 15.), (.50, .68, 1.)); area("fogl", (0, 1.9, -.75), (0, .9, 1.2), (7., 1.0), E("BACK", 26.), (.58, .76, 1.)); area("stove", (-4.2, .9, 2.2), (-.5, .7, .3), (.5, .5), E("STOVE", 52.), (1, .40, .13))
    cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); s.collection.objects.link(cam); s.camera = cam; l, t, W, H = view(k); d = CAM[2] - PZ; cam.location = G(CAM); cam.rotation_euler = (math.pi / 2, 0, 0); cd.sensor_fit = "HORIZONTAL"; cd.sensor_width = 36; cd.lens = 36 * d / W; cd.shift_x = (l + W / 2 - CAM[0]) / W; cd.shift_y = (t - H / 2 - CAM[1]) / W; cd.clip_start = .05; cd.dof.use_dof = True; cd.dof.focus_distance = d; cd.dof.aperture_fstop = 2.8
    y = s.cycles; s.render.engine = "CYCLES"; y.device = "CPU"; y.samples = spp; y.use_adaptive_sampling = True; y.adaptive_threshold = .02; y.use_denoising = True; y.denoiser = "OPENIMAGEDENOISE"; y.max_bounces = 7; y.transparent_max_bounces = 24; y.sample_clamp_indirect = 3; y.caustics_reflective = y.caustics_refractive = False; s.render.use_persistent_data = True
    w, h = SIZE[k]; s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = round(w * K), round(h * K), 100; s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.view_settings.exposure = E("EXP", .5); s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_depth = "16"; os.makedirs("out/choose/raw", exist_ok=True)
    def torch(to, ang, e, blend=.75, at=(.75, .80, 3.7)): l = bpy.data.lights.new("torch", "SPOT"); l.energy = e; l.color = (1, .87, .70); l.spot_size = math.radians(ang); l.spot_blend = blend; l.shadow_soft_size = .022; o = bpy.data.objects.new("torch", l); s.collection.objects.link(o); o.location = G(at); o.rotation_euler = (G(to) - G(at)).to_track_quat("-Z", "Y").to_euler(); return o
    for n in what:
        for i in range(1, 7):
            for st in "sa": c = bpy.data.collections.get(f"{i}{st}"); c and setattr(c, "hide_render", (st == "a") != (n == str(i)))
        o = None
        if n == "lit": o = torch((0, .95, .3), 62, E("TORCH", 420) * 1.7, 1.)
        elif n != "dark": p = pts[int(n)]; f, q = np.array(p["face"]), np.array(p["item"]); at = (.55 * f[0] + (.62 if f[0] < 1.2 else -.62), .80, 3.55); o = torch(tuple(f * .62 + q * .38), 17.5, E("TORCH", 420), .8, at)
        t0 = time.time(); s.render.filepath = os.path.abspath(f"out/choose/raw/{k}-{n}.png"); bpy.ops.render.render(write_still=True); print("кадр", k, n, round(time.time() - t0), "с", flush=True)
        if o: bpy.data.objects.remove(o)
if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "build": build(a[1])
    elif a[0] == "shot": shot(a[1], float(a[2]), int(a[3]), (a[4] if len(a) > 4 else "dark,lit,1,2,3,4,5,6").split(","))
    elif a[0] == "pack": import choosepack; choosepack.pack(a[1:] or ["wide", "tall"])
