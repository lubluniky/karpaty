"""Вещи дальних глав: python assets/models/src/props/far.py [cup5 handset handset_rest chair5 search5]
Ноль в середине низа, у настенных в середине спинки, лицом +Z. Трубку держат рукой: ноль в хвате, раковинами к −Z, шнур вниз."""
from lib import *; from car import floor; from items import pair; from PIL import ImageDraw
from saloon import tone
def slab(nm, fn, nu, nv, off, layer, smooth=30):
    """Гнутая доска: лицо fn(u, v), изнанка сдвинута на off. bl.sheet сам выбирает, куда растить толщину, и лёгкая доска расходилась с подробной."""
    bm = bmesh.new(); off = Vector(off); A, B = ([[bm.verts.new(Vector(fn(i / nu, j / nv)) + d) for j in range(nv + 1)] for i in range(nu + 1)] for d in (Vector(), off))
    for i in range(nu):
        for j in range(nv): bm.faces.new((A[i][j], A[i + 1][j], A[i + 1][j + 1], A[i][j + 1])); bm.faces.new((B[i][j + 1], B[i + 1][j + 1], B[i + 1][j], B[i][j]))
        for j in (0, nv): bm.faces.new((A[i][j], B[i][j], B[i + 1][j], A[i + 1][j]))
    for j in range(nv):
        for i in (0, nu): bm.faces.new((A[i][j], A[i][j + 1], B[i][j + 1], B[i][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bl.obj(nm, bm, layer, smooth=smooth)
def cup5():
    """Стакан в простом подстаканнике (на него смотрят в упор: 32 грани, сглажен), чай налит, ложечки нет. Узел socket_steam над чаем."""
    H = .106
    def mk(h):
        n = 64 if h else 32
        return [bl.lathe("cup", [(0, .002), (.027, .002), (.035, 0), (.037, .003), (.0355, .007), (.0338, .010), (.0345, .015), (.0345, .056), (.0362, .059), (.0345, .062), (.0332, .061), (.0330, .010), (0, .009)], (0, 0, 0), "steel", n=n),
                bl.pipe("ear", [(.034, .054, 0), (.052, .058, 0), (.066, .047, 0), (.062, .026, 0), (.048, .017, 0), (.034, .016, 0)], .0027, "steel", bend=.012, n=8 if h else 5),
                bl.lathe("liq", [(0, .088), (.0288, .088), (.0296, .0886), (.0290, .012), (0, .012)], (0, 0, 0), "leather", n=n)]
    def g(m):
        x, y, z = m.p.T; R = np.hypot(x, z); q = (R < .0300) & (y > .0105) & (y < .0890); m.color = np.where(q[:, None], np.array((.150, .083, .026), F) * (.70 + .5 * step(R, .01, .029))[:, None], sat(m.color, .3) * np.array((1.12, 1.06, .96), F)); band = ~q & (R > .0335) & (R < .0352) & (np.abs(np.abs(y - .0355) - .0165) < .0011); m.color[band] *= .55
        m.nt[q] = (.5, .5, 1); m.rough = np.where(q, .08, np.clip(m.rough * 1.15, .3, .7)); m.metal = np.where(q, 0, m.metal * .9); d = ~q * step(noise(m.p, 60, 4, 4) + (1 - m.ao) * .8, .1, .6); m.color = mix(m.color, m.color * np.array((.42, .37, .30), F), d * .8); m.rough = mix(m.rough, .7, d * .7); grime(m, .3 * (~q), f=60); m.nt[q] = (.5, .5, 1)
    it = pair("cup5", mk, .0012, g, sockets=dict(socket_steam=(0, .094, 0)), steam=[0, .094, 0]); it.density = 1.6
    it.add("glass.tea", bl.lathe("gt", [(0, .011), (.0298, .011), (.0318, .015), (.0330, H - .018), (.0322, H - .012), (.0326, H), (.0312, H), (.0308, .016)], (0, 0, 0), "steel", n=32)); return it
def handset():
    """Трубка путевого телефона: чёрный карболит, латунные кольца, витой шнур свисает вниз, его конец уходит в аппарат."""
    def mk(h):
        n = 36 if h else 14; nn = 40 if h else 12; o = []
        # рукоять: выпуклая дуга, середина в нуле, концы ушли к лицу (+Z до переворота)
        ps = [(0, .098 * math.sin(t * math.pi / 2), .022 * (1 - math.cos(t * math.pi / 2)) * 1.4) for t in np.linspace(-1, 1, nn)]
        gr = bl.pipe("gr", ps, .0135, "bakelite", raw=True, n=n); o.append(gr)
        for s, r, d in ((1, .031, .020), (-1, .029, .026)):
            y = s * .106; o.append(bl.lathe(f"c{s}", [(0, -.013), (.014, -.013), (.022, -.008), (r - .003, .004), (r, .010), (r, d), (r - .004, d + .004), (r - .009, d + .003), (.012, d - .002), (0, d - .002)], (0, y, .024), "bakelite", n=n, rot=(90, 0, 0)))
            o.append(bl.lathe(f"b{s}", [(r - .0005, .006), (r + .0014, .007), (r + .0014, .0105), (r - .0005, .0115)], (0, y, .024), "brass", n=n, rot=(90, 0, 0)))
        o.append(bl.lathe("bs", [(0, -.151), (.0050, -.151), (.0062, -.146), (.0075, -.130), (0, -.128)], (0, 0, .020), "bakelite", n=16 if h else 7))
        # витой шнур: от микрофона вниз, лёгкой дугой
        T = 30; k = 14 if h else 5; q = T * k; P = []
        for i in range(q + 1):
            u = i / q; c = Vector((.018 * math.sin(u * 2.4), -.152 - .30 * u, .020 - .05 * u * u)); a = 2 * math.pi * T * u; r = .0062 * min(1, u * 14, (1 - u) * 14); P.append((c.x + r * math.cos(a), c.y, c.z + r * math.sin(a)))
        o.append(bl.pipe("cd", P, .0021, "bakelite", raw=True, n=8 if h else 3)); return o
    def g(m):
        x, y, z = m.p.T; cord = y < -.1515; br = (m.metal > .5) & (m.color[:, 0] > m.color[:, 2] * 1.2); bk = ~br & ~cord; L = lum(m.color); m.color = np.where(bk[:, None], np.array((.075, .068, .062), F) * (.85 + .4 * np.clip(L / max(.02, float(L[bk].mean())), .5, 1.6))[:, None], m.color); m.rough = np.where(bk, .34, m.rough); m.metal = np.where(bk | cord, 0, m.metal); m.color[cord] = np.array((.085, .060, .045), F); m.rough[cord] = .85
        for s, r in ((1, .0155), (-1, .0145)):      # отверстия в раковинах
            dx, dy = x, y - s * .106; R = np.hypot(dx, dy); f = (m.n[:, 2] > .4) & (z > .030) & (R < r); hx = (dx / .0052 + 50) % 1 - .5; hy = (dy / .0052 + 50) % 1 - .5; hole = f & (np.hypot(hx, hy) < .27); m.color[hole] = .012; m.rough[hole] = .9
        e = step(m.edge + noise(m.p, 70, 3, 3) * .3, .15, .5) * bk; m.color = mix(m.color, np.array((.16, .125, .095), F), e * .6); m.rough = mix(m.rough, .6, e); hand(m, (0, 0, 0), .075, .5, (.10, .08, .06), .26); grime(m, .35 * (1 - .5 * bk), f=40)
    it = pair("handset", mk, .0016, g, radius=.0135, ear=[0, .106, .045], mic=[0, -.106, .050]); it.flip = True; it.density = 1.
    for k in ("ear", "mic"): it.extra[k] = [0, it.extra[k][1], -it.extra[k][2]]      # после переворота раковины смотрят в −Z
    return it
def handset_rest():
    """Та же трубка с теми же картами, но лежит раковинами вниз на рогатках: длинная ось по X, микрофон к +X, лицом +Z. Ноль посередине, на верху рогаток.
    Сетка берётся готовая из out/raw/handset.glb: корпус повёрнут и опущен до касания, витки шнура переложены на новую линию, развёртка прежняя."""
    b = bytearray(open("out/raw/handset.glb", "rb").read()); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); o = 28 + n; pr = g["meshes"][0]["primitives"][0]
    assert len(g["meshes"]) == 1 and not {"translation", "rotation", "scale", "matrix"} & set(g["nodes"][0])
    def arr(i, t, c): a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; return np.frombuffer(b, t, a["count"] * c, o + v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, c)
    P, N = (arr(pr["attributes"][k], "<f4", 3) for k in ("POSITION", "NORMAL")); I = arr(pr["indices"], {5123: "<u2", 5125: "<u4"}[g["accessors"][pr["indices"]]["componentType"]], 1).reshape(-1, 3).astype(int); cord = P[:, 1] < -.1515; p = P.astype(float); nn = N.astype(float)
    # корпус: лёг и опустился так, чтобы обе рогатки (±0,060–0,090 по X, ±0,035 по Z) касались его без зазора
    M = np.array(((0, -1, 0), (0, 0, 1), (-1, 0, 0)), float); body = I[~cord[I].any(1)]; X, Z = (a.ravel() for a in np.meshgrid(np.linspace(.060, .090, 31), np.linspace(-.035, .035, 36)))
    rot = lambda a: np.array(((math.cos(a), -math.sin(a), 0), (math.sin(a), math.cos(a), 0), (0, 0, 1))) @ M
    def low(q, s):      # самая низкая точка корпуса над рогаткой
        t = q[body]; x, z = s * X[:, None], Z[:, None]; A, B, C = t[None, :, 0], t[None, :, 1], t[None, :, 2]; d = (B[..., 2] - C[..., 2]) * (A[..., 0] - C[..., 0]) + (C[..., 0] - B[..., 0]) * (A[..., 2] - C[..., 2]); d = np.where(np.abs(d) < 1e-12, np.nan, d)
        u = ((B[..., 2] - C[..., 2]) * (x - C[..., 0]) + (C[..., 0] - B[..., 0]) * (z - C[..., 2])) / d; v = ((C[..., 2] - A[..., 2]) * (x - C[..., 0]) + (A[..., 0] - C[..., 0]) * (z - C[..., 2])) / d; w = 1 - u - v; y = u * A[..., 1] + v * B[..., 1] + w * C[..., 1]; return float(np.nanmin(np.where((u >= 0) & (v >= 0) & (w >= 0), y, np.nan)))
    a = 0.
    for _ in range(12): q = p @ rot(a).T; l, r = low(q, -1), low(q, 1); a -= (r - l) / .16
    R = rot(a); dy = -min(l, r); q = p @ R.T + (0, dy, 0); m = nn @ R.T; print("наклон", round(math.degrees(a), 2), "зазор на рогатках, мм", round((l + dy) * 1e3, 3), round((r + dy) * 1e3, 3))
    # шнур: старая винтовая линия из handset() после переворота, новая сбегает назад и на стол, конец уходит в заднюю стенку ящика
    T = 30; Q = 150; u = np.arange(Q + 1) / Q; f = 2 * math.pi * T * u; r = .0062 * np.minimum(1, np.minimum(u * 14, (1 - u) * 14)); c0 = np.stack([-.018 * np.sin(u * 2.4), -.152 - .30 * u, -.020 + .05 * u * u], 1); e0 = np.stack([-np.cos(f), 0 * f, -np.sin(f)], 1); old = c0 + e0 * r[:, None]
    s0 = R @ np.array((0, -.152, -.020)) + (0, dy, 0); K = np.array([s0, s0 + (.022, -.004, -.002), (.196, -.010, -.016), (.198, -.070, -.044), (.182, -.118, -.082), (.148, -.1338, -.112), (.106, -.1338, -.128), (.066, -.1338, -.126), (.046, -.130, -.112), (.044, -.128, -.099)])
    from scipy.interpolate import CubicSpline; k = np.r_[0, np.cumsum(np.linalg.norm(np.diff(K, axis=0), axis=1))]; S = CubicSpline(k, K); t = np.linspace(0, k[-1], 3000); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(S(t), axis=0), axis=1))]; w = np.interp(u * L[-1], L, t); c1 = S(w); tg = S(w, 1); tg /= np.linalg.norm(tg, axis=1)[:, None]; tg0 = np.gradient(c0, axis=0); tg0 /= np.linalg.norm(tg0, axis=1)[:, None]
    F0, F1 = [], []; h = R @ np.array((-1., 0, 0))
    for i in range(Q + 1):      # рамка без закрутки вдоль новой линии
        h = h - tg[i] * (h @ tg[i]); h /= np.linalg.norm(h); e = h * math.cos(f[i]) + np.cross(tg[i], h) * math.sin(f[i]); F1.append(np.stack([e, tg[i], np.cross(e, tg[i])], 1)); d = e0[i] - tg0[i] * (e0[i] @ tg0[i]); d /= np.linalg.norm(d); F0.append(np.stack([d, tg0[i], np.cross(d, tg0[i])], 1))
    F0, F1 = np.array(F0), np.array(F1); new = c1 + F1[:, :, 0] * r[:, None]; j = np.nonzero(cord)[0]; D = np.linalg.norm(p[j][:, None] - old[None], axis=2); i = D.argmin(1); assert D.min(1).max() < .0035, D.min(1).max(); G_ = F1[i] @ F0[i].transpose(0, 2, 1); q[j] = new[i] + (G_ @ (p[j] - old[i])[..., None])[..., 0]; m[j] = (G_ @ nn[j][..., None])[..., 0]
    box = (np.abs(q[:, 0]) < .12) & (np.abs(q[:, 2]) < .0995) & (q[:, 1] < -.0325); print("шнур, м", round(float(L[-1]), 3), "вершин в ящике", int(box.sum()), "ниже стола", int((q[:, 1] < -.1425).sum()), "зад", round(float(q[:, 2].min()), 3))
    for k_, v in (("POSITION", q), ("NORMAL", m)): a_ = g["accessors"][pr["attributes"][k_]]; st = o + g["bufferViews"][a_["bufferView"]].get("byteOffset", 0) + a_.get("byteOffset", 0); d = v.astype("<f4").tobytes(); b[st:st + len(d)] = d
    a_ = g["accessors"][pr["attributes"]["POSITION"]]; a_["min"], a_["max"] = ([float(x) for x in e(q.astype("<f4"), 0)] for e in (np.min, np.max)); js = json.dumps(g).encode(); js += b" " * (-len(js) % 4); B = b[o - 8:]; open("out/raw/handset_rest.glb", "wb").write(struct.pack("<III", 0x46546C67, 2, 20 + len(js) + len(B)) + struct.pack("<II", len(js), 0x4E4F534A) + js + B)
    json.dump({"id": "handset_rest", "atlas": 512, "px_mm": 1.07, "items": {"handset": {"tris": len(I), "nodes": {"handset": len(I)}, "min": [round(float(x), 3) for x in q.min(0)], "max": [round(float(x), 3) for x in q.max(0)]}}}, open(f"{OUT}/handset_rest.json", "w"), ensure_ascii=False, indent=1); import repack; return repack.final("handset_rest", "out/raw/handset_rest.glb", OUT)
def chair5():
    """Простой деревянный стул: сиденье вытерто до светлого, краска на перекладине сбита каблуками. Сиденьем к +Z, 0,42 x 0,87 x 0,45."""
    W, D, S, H = .42, .40, .450, .87
    def mk(h):
        b = lambda v: v if h else 0; o = []
        def seat(u, v): a, c = u * 2 - 1, v * 2 - 1; return a * (W / 2) * (1 - .10 * (c < 0) * c * c), S - .012 * max(0, 1 - a * a) * max(0, 1 - c * c * .8), c * D / 2 + .012
        nu, nv = (40, 40) if h else (7, 6); o.append(slab("st", seat, nu, nv, (0, -.022, 0), "veneer"))
        lean = lambda y: -D / 2 + .020 - .085 * max(0, (y - S) / (H - S)) ** 1.2 - .030 * max(0, 1 - y / S)
        for s in (-1, 1):
            o.append(bl.cyl(f"f{s}", (s * .176, 0, D / 2 - .014), (s * .168, S - .016, D / 2 - .030), .0145, "planks", r2=.0185, n=20 if h else 7, bevel=b(.003)))
            Y = np.linspace(0, H, 24 if h else 7); o.append(bl.pipe(f"b{s}", [(s * (.170 + .006 * abs(y / H - .5)), y, lean(y)) for y in Y], .0165, "planks", raw=True, n=20 if h else 7))
            o += [bl.cyl(f"r{s}{y}", (s * .173, y, D / 2 - .020), (s * .171, y + .01, -D / 2 + .000), .0095, "planks", n=14 if h else 5, bevel=0) for y in (.13, .26)]
        o.append(bl.cyl("rf", (-.173, .185, D / 2 - .020), (.173, .185, D / 2 - .020), .0115, "planks", n=14 if h else 5, bevel=0)); o.append(bl.cyl("rb", (-.170, .20, -D / 2 + .004), (.170, .20, -D / 2 + .004), .0095, "planks", n=14 if h else 5, bevel=0))
        for s in (-1, 1): o.append(bl.box(f"as{s}", (.018, .048, D - .07), (s * .162, S - .044, -.004), "planks", b(.002), grain="z"))
        o.append(bl.box("af", (.31, .048, .018), (0, S - .044, D / 2 - .030), "planks", b(.002), grain="x"))
        for i, (y, w) in enumerate(((.585, .050), (.690, .050), (.815, .085))):
            def sl(u, v, y=y, w=w): a = u * 2 - 1; yy = y + (v - .5) * w; return a * .168, yy + (.012 * (1 - a * a) * v if w > .06 else 0), lean(yy) + .009 - .022 * (1 - a * a)
            o.append(slab(f"sl{i}", sl, 30 if h else 6, 8 if h else 1, (0, 0, -.013), "veneer"))
        return o
    def g(m):
        x, y, z = m.p.T; tone(m, np.ones(len(x), bool), (.175, .098, .050), .35, 9); m.rough[:] = .58; m.metal[:] = 0; top = (m.n[:, 1] > .5) & (y > S - .03) & (y < S + .02)
        w = top * step(np.hypot(x * 1.05, (z - .02) * 1.0) + noise(m.p, 14, 3, 4) * .05, .185, .07); m.color = mix(m.color, np.array((.40, .275, .165), F) * (.8 + .5 * np.clip(noise(m.p * np.array((9, 1, 1), F), 22, 5, 3), -.5, .5))[:, None], w * .85); m.rough = mix(m.rough, .38, w); m.color = mix(m.color, np.array((.12, .075, .045), F), top * step(np.abs(np.hypot(x, z - .02) - .165), .03, .0) * .35)
        kick = step(np.hypot((y - .185) * 2.2, np.abs(x) * .55), .10, .02) * (z > D / 2 - .04); m.color = mix(m.color, np.array((.36, .25, .15), F), kick * .7); grip = step(y, .82, .86) * step(np.abs(x), .14, .04); m.color = mix(m.color, m.color * 1.5, grip * .6); m.rough = mix(m.rough, .36, grip); foot = step(y, .10, 0); m.color *= (1 - .45 * foot)[:, None]; worn(m, .5, (.34, .235, .14), .62); m.metal[:] = 0; grime(m, .5, f=12)
    it = pair("chair5", mk, .007, g, seat=[0, S, .01]); return floor(it)
# ---------- листок: почерк из ломаных, чтобы не тащить чужой шрифт ----------
def _o(cx, cy, rx, ry, a=0, b=360, n=14): return [(cx + rx * math.sin(math.radians(t)), cy - ry * math.cos(math.radians(t))) for t in np.linspace(a, b, n)]
PEN = {   # клетка: 0 — верх заглавной, .45 — верх строчной, 1 — строка; ширина и штрихи
    "Д": (.72, [[(.0, 1.16), (.02, 1), (.70, .99), (.72, 1.15)], [(.10, 1), (.26, .5), (.32, .02), (.56, 0), (.58, .5), (.60, 1)]]), "І": (.22, [[(.11, 0), (.10, 1)], [(0, .02), (.22, 0)], [(0, 1), (.22, .98)]]), "В": (.48, [[(.07, 1), (.06, .02), (.32, .04), (.36, .24), (.28, .42), (.08, .46), (.40, .56), (.46, .78), (.32, .98), (.06, 1)]]), "Ч": (.52, [[(.04, 0), (.06, .34), (.22, .5), (.50, .40)], [(.50, 0), (.49, 1)]]),
    "о": (.42, [_o(.21, .73, .19, .27, -20, 350)]), "с": (.36, [_o(.21, .73, .19, .27, 50, -210)]), "і": (.14, [[(.07, .46), (.07, .92), (.13, 1)], [(.07, .22), (.09, .27)]]), "а": (.46, [_o(.20, .74, .18, .26, 40, 400), [(.39, .47), (.38, .9), (.46, 1)]]), "й": (.44, [[(.05, .47), (.05, .92), (.12, .98), (.38, .50), (.38, .92), (.44, 1)], [(.10, .20), (.20, .29), (.33, .18)]]), "и": (.44, [[(.05, .47), (.05, .92), (.12, .98), (.38, .50), (.38, .92), (.44, 1)]]),
    "г": (.34, [[(.05, 1), (.05, .47), (.33, .45)]]), "р": (.42, [[(.05, .46), (.04, 1.42)], [(.05, .60), (.22, .45), (.39, .60), (.38, .86), (.22, 1), (.05, .90)]]), "я": (.42, [[(.38, 1), (.38, .46), (.16, .47), (.07, .60), (.16, .74), (.37, .75)], [(.22, .75), (.02, 1)]]), "ч": (.40, [[(.04, .46), (.05, .68), (.18, .78), (.37, .72)], [(.37, .46), (.36, 1)]]), "т": (.38, [[(.0, .48), (.38, .45)], [(.19, .47), (.18, 1)]]), "е": (.40, [[(.04, .74), (.36, .70), (.32, .50), (.18, .45), (.05, .62), (.06, .88), (.20, 1), (.38, .92)]]),
    "б": (.42, [[(.40, -.02), (.16, .14), (.05, .55), (.06, .85), (.20, 1), (.36, .88), (.36, .62), (.22, .50), (.07, .62)]]), "н": (.42, [[(.05, .46), (.04, 1)], [(.05, .73), (.37, .70)], [(.38, .45), (.37, 1)]]), "м": (.52, [[(.02, 1), (.08, .46), (.25, .86), (.43, .45), (.49, 1)]]), "д": (.46, [[(-.02, 1.16), (.0, 1), (.44, .99), (.46, 1.15)], [(.07, 1), (.17, .47), (.36, .46), (.38, 1)]]), "у": (.40, [[(.03, .46), (.19, .86)], [(.38, .45), (.16, 1.30), (.02, 1.38)]]), "ш": (.62, [[(.04, .46), (.05, .98), (.58, .98), (.58, .45)], [(.31, .46), (.31, .98)]]), "к": (.38, [[(.05, .46), (.04, 1)], [(.35, .45), (.06, .74), (.38, 1)]]),
    "0": (.46, [_o(.23, .5, .20, .49, -10, 360)]), "3": (.44, [[(.04, .12), (.20, 0), (.38, .14), (.32, .36), (.15, .46), (.40, .58), (.40, .86), (.20, 1), (.02, .88)]]), ":": (.14, [[(.06, .48), (.08, .52)], [(.06, .92), (.08, .97)]]), ".": (.14, [[(.05, .95), (.08, 1)]]), ",": (.14, [[(.07, .94), (.02, 1.14)]]), " ": (.34, [])}
def pencil(text, W, H, q, x0, y0, cap, gap, seed=7, pen=.00085):
    """Рукопись карандашом: строки text на листе W x H метров, q точек на метр. Возвращает силу следа 0–1, строки сверху вниз."""
    r = np.random.RandomState(seed); k = 3; im = Image.new("L", (int(W * q * k), int(H * q * k)), 0); d = ImageDraw.Draw(im); y = y0
    for ln in text:
        x = x0 + r.uniform(-.002, .003); sl = r.uniform(-.035, .01)
        for ch in ln:
            w, S_ = PEN[ch]; c = cap * r.uniform(.93, 1.07); dy = r.uniform(-.03, .03)
            for s in S_:
                p = np.array(s, float) + r.normal(0, .012, (len(s), 2)); n = max(2, len(p) * 6); t = np.linspace(0, len(p) - 1, n); i = np.clip(t.astype(int), 0, len(p) - 2); f = (t - i)[:, None]; P = lambda j: p[np.clip(j, 0, len(p) - 1)]; a, b, c_, e = P(i - 1), P(i), P(i + 1), P(i + 2); v = .5 * (2 * b + (c_ - a) * f + (2 * a - 5 * b + 4 * c_ - e) * f ** 2 + (3 * b - a - 3 * c_ + e) * f ** 3); X = x + (v[:, 0] - (v[:, 1] - 1) * .16) * c; Y = y + (v[:, 1] + dy) * c + (X - x0) * sl; d.line([(a_ * q * k, b_ * q * k) for a_, b_ in zip(X, Y)], fill=int(r.uniform(190, 255)), width=max(1, int(pen * q * k)), joint="curve")
            x += (w + .15) * c
        y += gap
    return np.asarray(im.resize((int(W * q), int(H * q)), Image.LANCZOS), F) / 255
def search5():
    """Листок на гвозде, 0,15 x 0,20: слова из data/i18n/uk/story.json, note.ch1.search, карандашом от руки."""
    W, H = .150, .200; q = 5000; T = pencil(("Досі 03:33.", "Чай гарячий,", "тебе нема.", "Іду шукати.", "В."), W, H, q, .011, .024, .0178, .0335, pen=.0017)
    def pg(u, v): x = (u - .5) * W; y = H / 2 - (1 - v) * H; k = 1 - v; return x + .002 * math.sin(k * 5), y, .0045 + .012 * k ** 2 * (.4 + .6 * u) + .0035 * math.sin(u * 5 + 1) * k + .010 * max(0, k - .8) * 5 * max(0, u - .6)
    def mk(h): return [bl.sheet("p", pg, 48 if h else 6, 64 if h else 9, "cloth", .0005, smooth=70), bl.cyl("nl", (.004, H / 2 - .014, -.004), (.0045, H / 2 - .011, .017), .0013, "iron", n=12 if h else 5, bevel=0), bl.cyl("nh", (.0045, H / 2 - .011, .0165), (.0046, H / 2 - .0108, .0182), .0036, "iron", n=16 if h else 7, bevel=0)]
    def g(m):
        x, y, z = m.p.T; k = np.clip((H / 2 - y) / H, 0, 1); nail = np.hypot(x - .0043, y - H / 2 + .0118) < .0042; nail &= z > .0062; pap = ~nail; fr = pap & (m.n[:, 2] > .2); i = np.clip((W / 2 + x - .002 * np.sin(k * 5)) * q, 0, T.shape[1] - 1).astype(int); j = np.clip((H / 2 - y) * q, 0, T.shape[0] - 1).astype(int)
        c = np.array((.60, .54, .40), F)[None] * (1 + .16 * noise(m.p, 16, 3, 4))[:, None]; ln = np.abs(((H / 2 - y) / .0100) % 1 - .5) < .035; c = np.where((fr & ln)[:, None], c * np.array((.80, .84, .92), F), c); s = step(noise(m.p, 9, 14, 4), .08, .3); c = mix(c, c * np.array((.76, .66, .50), F), s * .7); ed = step(np.minimum(W / 2 - np.abs(x), H / 2 - np.abs(y)), .012, .0) * (.6 + noise(m.p, 40, 6, 3)); c = mix(c, c * np.array((.62, .50, .36), F), np.clip(ed, 0, 1) * .7); fold = np.minimum(np.abs(y + .004), np.abs(x + .003)); c = mix(c, c * .72, step(fold, .0009, .0002) * .7)
        gr = np.clip(1.05 + noise(m.p, 420, 8, 2) * .6, .6, 1); c = mix(c, np.array((.022, .021, .026), F), T[j, i] * gr * fr); hole = pap & (np.hypot(x - .0043, y - H / 2 + .0125) < .0045); c = mix(c, np.array((.24, .13, .07), F), hole * .7)
        m.color = np.where(pap[:, None], c, m.color * .7); m.rough = np.where(pap, .92, m.rough); m.metal = np.where(pap, 0, m.metal); m.nt[pap] = m.nt[pap] * .35 + np.array((.325, .325, .65), F)
    it = pair("search5", mk, .0025, g); it.density = 1.; return it
# Комнату освещают очень тёплые лампы (0xffb066): красное горит, синее гаснет, и бумага выходит кирпичной. Поэтому цвет вещей холоднее и светлее, чем на снимках.
COOL = {"cup5": (1.45, 1.62, 1.85), "handset": (1.55, 1.75, 1.95), "chair5": (1.22, 1.42, 1.60), "search5": (1.32, 1.52, 1.85)}
def cool(f):
    def g():
        it = f(); old = it.grade
        def grade(m): old(m); m.color = np.clip(m.color * np.array(COOL[it.id], F), 0, 1)
        it.grade = grade; return it
    return g
ALL = {f.__name__: cool(f) if f.__name__ in COOL else f for f in (cup5, handset, handset_rest, chair5, search5)}
GLOW = {"search5": (.008, .027, .042)}
if __name__ == "__main__":
    run(__file__, list(ALL), ALL); import repack
    for n in [n for n in GLOW if n in (sys.argv[1:] or ALL)]: repack.glow(n, GLOW[n])
