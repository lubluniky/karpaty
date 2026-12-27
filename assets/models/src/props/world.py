"""Вещи мира и постройки: python assets/models/src/props/world.py [id …]"""
from lib import *; from car import floor, simple, suitcase
def logbm(L, R, seed, split=0., n=60, w=48, a0=0.):
    """Полено или бревно вдоль X: кора дугой, скол (split — доля окружности без коры). Возвращает объект со слоями bark/log и поперечник."""
    rk = np.random.RandomState(seed); t = np.linspace(0, 2 * np.pi, w, endpoint=False); half = np.pi * (1 - split); d = np.abs((t + np.pi) % (2 * np.pi) - np.pi); rr = np.where(d > half, R * np.cos(half) / np.minimum(-1e-3, np.cos(d)) if split and np.cos(half) < 0 else R * (1 if not split else .35 + .65 * np.abs(np.cos((d - half) / max(np.pi - half, 1e-3) * np.pi / 2))), R); rr = np.minimum(rr, R)
    X = np.linspace(-L / 2, L / 2, n); P = np.stack([np.repeat(X, w), np.tile(rr * np.cos(t + a0), n), np.tile(rr * np.sin(t + a0), n)], 1).astype(F); s = seed * 3.1; bark = np.tile(d <= half, n); h = np.where(bark, ridged(P + F(s), (9, 38, 38), 1, 4) * .09 * R - .04 * R, noise(P + F(s), (3, 50, 50), 2, 3) * .10 * R); N = P * np.array((0, 1, 1), F); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-6)[:, None]; P += N * h[:, None]; P[:, 1] += np.sin(P[:, 0] * 3 / max(L, .5) + s) * .02 * L * .3; e = np.abs(P[:, 0]) > L / 2 - 1e-4; P[e, 0] += noise(P[e] * np.array((0, 1, 1), F) + F(s), 30, 7, 3) * .012
    bm = bmesh.new(); V = [bm.verts.new(p) for p in P]; mi = []
    for i in range(n - 1):
        for j in range(w): k = (j + 1) % w; bm.faces.new((V[i * w + j], V[(i + 1) * w + j], V[(i + 1) * w + k], V[i * w + k])); mi.append(0 if bark[j] and bark[k] else 1)
    for r, sg in ((0, 1), (n - 1, -1)): c = bm.verts.new((P[r * w][0], P[r * w:(r + 1) * w, 1].mean(), P[r * w:(r + 1) * w, 2].mean())); [(bm.faces.new((c, V[r * w + (j + 1) % w], V[r * w + j])[::-sg]), mi.append(1)) for j in range(w)]
    bm.faces.ensure_lookup_table(); [setattr(f, "material_index", k) for f, k in zip(bm.faces, mi)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = bl.obj("lg", bm, None, smooth=60); o.data.materials.append(bl.mat("bark")); o.data.materials.append(bl.mat("log")); ix = np.array(mi, np.int32); o.data.polygons.foreach_set("material_index", ix); o.data.update(); bl.boxuv(o, "x", seed=seed); bl.paint(o, var=.25, seed=seed); return o
def place(o, at, rx=0., ry=0., rz=0.):
    o.data.transform(Matrix.Rotation(math.radians(ry), 4, "Z") @ Matrix.Rotation(math.radians(-rz), 4, "Y") @ Matrix.Rotation(math.radians(rx), 4, "X")); return move(o, at)
def ends(m, k=.95):
    """Годовые кольца на спилах: центр каждого полена не знаем, берём кольца по шуму вокруг светлых торцов."""
    e = np.abs(m.n[:, 0]) > .8; r = noise(m.p * np.array((.02, 1, 1), F), 9, 3, 2) * 14; ring = np.sin(r * 9); c = mix(np.array((.47, .35, .22), F)[None], np.array((.30, .20, .12), F)[None], step(ring, -.4, .9)) * (.8 + .5 * noise(m.p, 40, 8, 3))[:, None]; m.color = np.where(e[:, None], mix(m.color, c, .75), m.color); m.rough = np.where(e, .9, m.rough); return e
def logpile():
    """Поленница 2,4 x 1,0 x 0,8, поленья вдоль Z (торцами к смотрящему)."""
    r = np.random.RandomState(3); H = []; lows = []; info = []; y = 0.; row = 0; W = 2.3
    while y < .92:
        x = -W / 2 + r.uniform(0, .08); hh = 0
        while x < W / 2 - .06:
            R = r.uniform(.060, .092); o = logbm(.74 + r.uniform(-.05, .05), R, len(H) + 1, r.choice([0, .38, .5]), n=14, w=22, a0=r.uniform(0, 6.28)); sag = .92 - .12 * (abs(x) / (W / 2)) ** 3; place(o, (x + R, y + R * .95 + r.uniform(-.008, .008), r.uniform(-.03, .03)), ry=90 + r.uniform(-2.5, 2.5)); H.append(o); ys = pts(o); c_ = ys.mean(0); ez = (ys[:, 2].min(), ys[:, 2].max()); info.append((c_[0], c_[1], ez, R, y)); x += R * 1.93; hh = max(hh, R)
        y += .128; row += 1
    core = bl.box("core", (W * .90, y * .80, .52), (0, y * .42, 0), "bark", .01)
    top = max(i[4] for i in info); cy = lambda x, y, a, b, R: lows.append(bl.cyl("lo", (x, y, a), (x, y, b), R * .97, "bark", n=8, bevel=0, uv=False, smooth=60))
    for x, yy, ez, R, y_ in info:      # внутри штабеля видны только торцы: середину даёт тёмная сердцевина
        if y_ == top or abs(x) > W / 2 - .12: cy(x, yy, ez[0], ez[1], R)
        else: cy(x, yy, ez[0], ez[0] + .10, R); cy(x, yy, ez[1] - .10, ez[1], R)
    it = Item("logpile"); it.hi = [bl.join("hiall", H), core]; it.lo = bl.join("lo", lows + [dup(core, "c")]); it.P = 2; it.ext = .03; it.S = 1024; it.density = .8
    def g(m): q = m.p.copy(); e = np.abs(m.n[:, 2]) > .8; ring = np.sin(noise(m.p * np.array((1, 1, .02), F), 11, 3, 2) * 110); c = mix(np.array((.46, .34, .21), F)[None], np.array((.29, .195, .12), F)[None], step(ring, -.4, .9)) * (.8 + .5 * noise(m.p, 40, 8, 3))[:, None]; m.color = np.where(e[:, None], mix(m.color, c, .7), m.color); wet = step(m.p[:, 1], .55, 1.0); m.color *= (1 - .3 * wet)[:, None]; m.rough = mix(m.rough, .45, wet * .5); grime(m, .55, f=9)
    it.grade = g; return floor(it)
def log(id="log", L=2.6, R=.17, seed=11):
    it = Item(id); o = logbm(L, R, seed, 0, n=150, w=72); H = [o]; r = np.random.RandomState(seed)
    for i in range(4): x = r.uniform(-L * .4, L * .4); a = r.uniform(.3, 2.8); H.append(bl.cyl(f"k{i}", (x, math.sin(a) * R * .8, math.cos(a) * R * .8), (x + .03, math.sin(a) * R * 1.35, math.cos(a) * R * 1.35), .028, "log", r2=.020, n=10))
    it.hi = H; it.low(700); it.ext = .03
    def g(m): ends(m); up = step(m.n[:, 1] + noise(m.p, 7, 4, 4) * .9, .45, 1.); mo = np.array((.085, .115, .045), F)[None] * (.8 + .8 * noise(m.p, 60, 6, 3))[:, None]; m.color = mix(m.color, mo, up * .8 * (np.abs(m.n[:, 0]) < .7)); m.rough = mix(m.rough, .95, up); grime(m, .4, f=8)
    it.grade = g; return floor(it)
def lump(o_s, seed, sub=2):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); r = np.random.RandomState(seed); d = r.normal(size=(12, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; h = r.uniform(.6, .95, 12); s = np.array(o_s)
    for v in bm.verts: q = d @ np.array(v.co); k = min(1.05, min(np.where(q > .05, h / np.maximum(q, .05), 9))); v.co = Vector(np.array(v.co) * k * s)
    return bm
def coalheap():
    """Куча угля 1,5 x 0,62 x 1,2: горка с рельефом и куски поверху и по краю."""
    r = np.random.RandomState(7); hf = lambda x, z: max(0, .60 * (1 - (x / .78) ** 2 - (z / .62) ** 2)) ** .85 * .92
    def f(k):
        def q(v, u):
            a, b = u * 2 - 1, v * 2 - 1; x, z = a * math.sqrt(1 - b * b / 2), b * math.sqrt(1 - a * a / 2); e = min(1, math.hypot(x, z)); t = math.atan2(z, x); j = 1 + e * (.05 * math.sin(3 * t + 1) + .035 * math.sin(7 * t) + .02 * math.sin(13 * t + 2)); x, z = x * .86 * j, z * .70 * j; h = hf(x, z)
            return x, h + k * (float(ridged(np.array([[x, 0, z]], F), 7, 3, 3)[0]) * .10 - .04) * (1 if h > .02 else .25) - .07 * max(0, (e - .86) / .14) ** 2, z
        return q
    H = [bl.sheet("heap", f(1.), 110, 90, "coal", 0)]; low = [bl.sheet("heaplo", f(1.), 13, 11, "coal", 0)]
    for i in range(420): a, q = r.uniform(0, 6.28), r.uniform(0, 1.08) ** .6; x, z = math.cos(a) * .76 * q, math.sin(a) * .60 * q; s = r.uniform(.022, .062); o = bl.obj(f"c{i}", lump((s, s * .75, s * .85), i, 2), "coal", (0, 0, 0), (r.uniform(0, 90), r.uniform(0, 360), 0), smooth=25, tint=(.9, .9, .9)); move(o, (x, hf(x, z) + s * .22, z)); H.append(o); (low.append(dup(o, "l")) if s > .043 and len(low) < 56 else None)
    it = Item("coalheap"); it.hi = [bl.join("coalall", H)]; ls = Item("t"); ls.hi = low[1:]; k = ls.low(1500); it.lo = bl.join("lo", [low[0], k]); it.ext = .05; it.S = 1024
    def g(m): L = lum(m.color); m.color = np.array((.062, .062, .068), F)[None] * (.45 + L / L.mean() * .6)[:, None]; m.metal[:] = 0; m.rough = .72 - .36 * step(noise(m.p, 24, 3, 3), .0, .2); du = step(noise(m.p, 5, 5, 4), .05, .5); m.color = mix(m.color, np.array((.13, .115, .10), F), du * .3); m.rough = mix(m.rough, .92, du * .7)
    it.grade = g; floor(it); return it.place((0, .05, 0))      # край ниже земли на 5 см, на неровном месте не висит
def script(m, seed=0):
    """Листок, исписанный от руки: строки штрихами, без настоящих слов (текст показывает игра)."""
    up = m.n[:, 1] > .6; x, z = m.p[:, 0], m.p[:, 2]; ln = (z + .085) / .0095; i = np.floor(ln); f = ln - i; on = (np.abs(x + .004) < .055 - .02 * (np.sin(i * 7.3 + seed) > .6)) & (i >= 0) & (i < 17) & up; w = np.abs(f - .5 - .22 * np.sin(x * 900 + np.sin(x * 210 + i) * 3) * (np.sin(x * 260 + i * 5) > -.5)) < .10; gap = np.sin(x * 190 + i * 11.7 + seed) > .82; pap = np.array((.60, .55, .42), F)[None] * (.94 + .3 * noise(m.p, 18, 3, 4))[:, None]; m.color = np.where((on & w & ~gap)[:, None], np.array((.09, .10, .20), F), pap); m.rough[:] = .95; m.metal[:] = 0; m.nt = m.nt * .5 + np.array((.25, .25, .5), F); grime(m, .25, f=20)
def notes():
    """Стопка записок: пять листков внахлёст, рукопись штрихами, скрепка. Текст показывает игра."""
    r = np.random.RandomState(2); H = [bl.sheet(f"p{i}", (lambda i, a, dx, dz: lambda u, v: (lambda x, z: (x * math.cos(a) - z * math.sin(a) + dx, .0012 * i + .004 * max(0, u - .7) ** 2 * 11 * (i % 2 + .4) + .0010 * math.sin(v * 6 + i), x * math.sin(a) + z * math.cos(a) + dz))((u - .5) * .148, (v - .5) * .21))(i, r.uniform(-.16, .16), r.uniform(-.012, .012), r.uniform(-.012, .012)), 10, 8, "cloth", .0004) for i in range(5)]; H.append(bl.pipe("clip", [(-.045, .0085, -.112), (-.045, .0085, -.085), (-.038, .0085, -.085), (-.038, .0085, -.108), (-.0425, .0085, -.108), (-.0425, .0085, -.09)], .0006, "steel", bend=.003, n=5)); it = Item("notes"); it.hi = H; it.low(900); it.ext = .0008
    it.grade = script; return floor(it)
def kettle():
    """Чайник без электрических клемм: их куски торчат внизу за край донышка."""
    def trim(o):
        lab = islands(o); p = pts(o); n = lab.max() + 1; r = np.zeros(n); y = np.zeros(n); np.maximum.at(r, lab, np.hypot(p[:, 0], p[:, 2])); np.maximum.at(y, lab, p[:, 1]); x = np.full(n, -9.); np.maximum.at(x, lab, p[:, 0]); bad = (y < .085) & (r > .127) & (x > .05); print("[клеммы] кусков", int(bad.sum()), "из", n); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if bad[lab[v.index]]], context="VERTS"); bm.to_mesh(o.data); bm.free()
    return simple("kettle", "vintage_electric_kettle", 1500, .4, .75, gr=.6, rust=.25, trim=trim)
def plaid():
    """Клетчатый плед, сложенный вчетверо, край свесился вперёд. 0,52 x 0,11 x 0,40."""
    fl = lambda u, v: ((u - .5) * .40 + .02, (.108 if v < .3 else .108 - (v - .3) * .125) + .003 * math.sin(u * 12 + v * 4), .10 + min(v, .3) * .37 + (.012 * math.sin((v - .3) * 3) if v > .3 else 0) + .005 * math.sin(u * 14) * v)
    mk = lambda t, nx, nt, a, b: [pil(f"{t}{i}", .52, .392 - .008 * (i % 2), .0135 + i * .0255, .025, i * 1.3, nx, nt) for i in range(4)] + [bl.sheet(t + "f", fl, a, b, "cloth", .008, smooth=70)]
    it = Item("plaid"); it.hi = mk("h", 60, 72, 48, 30); it.lo = bl.join("lo", mk("l", 9, 14, 10, 9)); it.ext = .008
    def g(m): L = lum(m.color); L = np.clip(L / L.mean(), .5, 1.5); a, b = m.p[:, 0], np.where(np.abs(m.n[:, 1]) > .5, m.p[:, 2], m.p[:, 1] + .3); st = lambda x, p, w: ((x / p) % 1 < w); base = np.tile(np.array((.23, .045, .035), F), (len(a), 1)); dk = st(a, .13, .38).astype(F) + st(b, .13, .38); base = base * (1 - .38 * dk)[:, None] + np.array((.0, .018, .02), F) * dk[:, None]; y = st(a + .045, .13, .04) | st(b + .045, .13, .04); base[y] = (.42, .33, .16); m.color = base * L[:, None]; m.rough[:] = .97; m.metal[:] = 0; grime(m, .3, f=8)
    it.grade = g; return floor(it)
def scheme():
    """Схема линии в рамке 0,62 x 0,42: одна ветка, пять остановок, имена поверх пишет игра. Ноль в середине спинки, лицом в +Z."""
    W, H_ = .62, .42; k = 3; w, h = int(W * 1700), int(H_ * 1700); im = Image.new("L", (w * k // 2, h * k // 2), 0); d = ImageDraw = __import__("PIL.ImageDraw", fromlist=["x"]).Draw(im); q = 1700 * k / 2; P = [(.07, .30), (.16, .27), (.22, .20), (.33, .19), (.40, .25), (.50, .21), (.56, .11)]; Pq = [(x * q, y * q) for x, y in P]; d.line(Pq, fill=255, width=int(.006 * q), joint="curve"); [d.ellipse([x - .006 * q, y - .006 * q, x + .006 * q, y + .006 * q], fill=255) for x, y in Pq]
    im2 = Image.new("L", im.size, 0); e = __import__("PIL.ImageDraw", fromlist=["x"]).Draw(im2); st = [P[0], P[2], P[3], P[5]]; [e.ellipse([(x - .012) * q, (y - .012) * q, (x + .012) * q, (y + .012) * q], fill=255) for x, y in st]; im3 = Image.new("L", im.size, 0); e3 = __import__("PIL.ImageDraw", fromlist=["x"]).Draw(im3); e3.rectangle([.022 * q, .022 * q, (W - .022) * q, (H_ - .022) * q], outline=255, width=int(.0022 * q)); e3.rectangle([.10 * q, .040 * q, .52 * q, .075 * q], outline=200, width=int(.0012 * q)); [e3.line([(x * q, .0 * q), ((x - .10) * q, H_ * q)], fill=26, width=int(.001 * q)) for x in np.arange(0, .8, .035)]
    A = [np.asarray(i.resize((w, h), Image.LANCZOS), F) / 255 for i in (im, im2, im3)]; H = [bl.box("bd", (W, H_, .008), (0, 0, .006), "enamel", 0)] + [bl.box(f"f{i}", s, p, "veneer", .003) for i, (s, p) in enumerate((((W + .05, .028, .022), (0, H_ / 2 + .010, .011)), ((W + .05, .028, .022), (0, -H_ / 2 - .010, .011)), ((.028, H_ + .02, .020), (-W / 2 - .010, 0, .011)), ((.028, H_ + .02, .020), (W / 2 + .010, 0, .011))))]; it = Item("scheme"); it.hi = H; it.low(600); it.S = 1024
    def g(m):
        face = (np.abs(m.p[:, 0]) < W / 2 - .004) & (np.abs(m.p[:, 1]) < H_ / 2 - .004) & (m.p[:, 2] < .0115) & (m.n[:, 2] > .5); i = np.clip((m.p[:, 0] + W / 2) * 1700, 0, w - 1).astype(int); j = np.clip((H_ / 2 - m.p[:, 1]) * 1700, 0, h - 1).astype(int); c = np.array((.58, .53, .40), F)[None] * (.92 + .3 * noise(m.p, 5, 3, 5))[:, None]; hills = noise(m.p * np.array((1, 1, 0), F), 9, 8, 4); c = mix(c, np.array((.36, .41, .29), F), step(hills, -.05, .25) * .55); wear = np.clip(.95 + noise(m.p, 60, 4, 4) * .8, 0, 1)
        for a, col in ((A[2], (.12, .11, .10)), (A[0], (.36, .06, .04)), (A[1], (.08, .08, .08))): c = mix(c, np.array(col, F), a[j, i] * wear)
        m.color = np.where(face[:, None], c, m.color); m.rough = np.where(face, .55, m.rough); m.metal[:] = 0; m.nt[face] = m.nt[face] * .3 + np.array((.35, .35, .7), F); grime(m, .35, f=6)
    it.grade = g; it.extra = dict(stops=[[round(x - W / 2, 3), round(H_ / 2 - y, 3), .012] for x, y in st], title=[0, round(H_ / 2 - .0575, 3), .012]); return it
def board(name, w, h, t, at, rz=0., top=0., bot=0., seed=0, nx=4, layer="planks"):
    """Доска стоймя с центром в at; top и bot — насколько рваный край сверху и снизу, м."""
    r = np.random.RandomState(seed); kn = np.linspace(-.5, .5, 5); a, b = r.uniform(-1, 1, 5), r.uniform(-1, 1, 5); bm = bmesh.new(); X = np.linspace(-.5, .5, nx + 1); g = []
    for z in (-t / 2, t / 2):
        q = .82 + .18 * (z > 0); g.append(([bm.verts.new((x * w, h / 2 + top * np.interp(x, kn, a) * q, z)) for x in X], [bm.verts.new((x * w, -h / 2 + bot * np.interp(x, kn, b) * q, z)) for x in X]))
    (bt, bb), (ft, fb) = g; n = nx
    for i in range(n): bm.faces.new((fb[i], fb[i + 1], ft[i + 1], ft[i])); bm.faces.new((bb[i + 1], bb[i], bt[i], bt[i + 1])); bm.faces.new((ft[i], ft[i + 1], bt[i + 1], bt[i])); bm.faces.new((bb[i], bb[i + 1], fb[i + 1], fb[i]))
    bm.faces.new((bb[0], fb[0], ft[0], bt[0])); bm.faces.new((fb[n], bb[n], bt[n], ft[n])); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bl.obj(name, bm, layer, at, (0, 0, rz), "x" if abs(rz) > 45 else "y", smooth=30)
def shutter():
    """Щит на окно 0,95 x 0,90: две поперечины и крайние доски целы всегда, середина — узел whole или broken; worn — только две обломанные доски побитого щита, остальное к ним добавит stages.py. Ноль в середине, наружу +Z.
    Ничего не парит: каждый обломок заходит на поперечину (y 0,27 и −0,28, ширина 0,11) и другим концом лежит на раме окна, там и там гвозди."""
    BROKEN, WORN = ((.27, .42), (.33, .25), (.27, .0), (.30, .36)), {2: (.40, .29), 3: (.80, .0)}      # сколько осталось сверху и снизу
    def make(p, n):      # p — приставка имён, n — сколько колонок у доски
        r = np.random.RandomState(4); W = (.150, .165, .155, .160, .170, .150); x = -.475; o = {"": [], "whole": [], "broken": [], "worn": []}; nm = lambda k, i: f"{p}{i}" if not k else f"{k}@{p}{i}" if p == "h" else f"{p}{k}{i}"
        def nails(k, i, q):      # гвозди в раму, по два на конец; в игру идут рисунком, поэтому лепим их только у подробной сетки
            if p == "h": o[k].append(bl.rivets(nm(k, i), q, .0075, "iron", n=8))
        for i, w in enumerate(W):
            c = (x + w / 2, r.uniform(-.004, .004), .011 + r.uniform(0, .002)); x += w; h = .905 + r.uniform(-.010, .010); a = r.uniform(-.3, .3); b = dict(nx=n, seed=i); z = c[2] + .0115; end = lambda s: [(c[0] + k * .034, c[1] + s * (h / 2 - .030), z) for k in (-1, 1)]
            if i in (0, 5): o[""].append(board(nm("", i), w - .003, h, .022, c, a, .003, .003, **b)); nails("", f"q{i}", end(1) + end(-1)); continue
            o["whole"].append(board(nm("whole", i), w - .003, h, .022, c, a, .003, .003, **b)); nails("whole", f"q{i}", end(1) + end(-1))
            for k, (T, B) in (("broken", BROKEN[i - 1]), ("worn", WORN.get(i, (0, 0)))):
                if T: o[k].append(board(nm(k, f"t{i}"), w - .003, T, .022, (c[0], c[1] + h / 2 - T / 2, c[2]), a, .003, .045, **b)); nails(k, f"u{i}", end(1))
                if B: o[k].append(board(nm(k, f"b{i}"), w - .003, B, .022, (c[0], c[1] - h / 2 + B / 2, c[2]), a, .045, .003, **b)); nails(k, f"d{i}", end(-1))
        # нижняя часть третьей доски держится на одном гвозде в верхней поперечине и отвисла вбок
        t = math.radians(17); o["broken"].append(board(nm("broken", "x"), .15, .50, .022, (.045 + math.sin(t) * .20, .275 - math.cos(t) * .20, .0605), 17, .035, .04, nx=n, seed=9)); nails("broken", "y", [(.045, .275, .0720)])
        for j, (y, a) in enumerate(((.27, 90.6), (-.28, 89.5))): o[""].append(board(nm("", f"c{j}"), .11, .985, .026, (0, y, .036), a, .003, .003, nx=n, seed=20 + j))
        return o, r
    H, r = make("h", 4); L, _ = make("l", 4); it = Item("shutter")
    for y in (.27, -.28): H[""].append(bl.rivets(f"n{y}", [(x + r.uniform(-.02, .02), y + s * .028, .049) for x in (-.40, -.24, -.08, .08, .24, .40) for s in (-1, 1)], .0075, "iron", n=8))
    it.hi = sum(H.values(), []); it.lo = bl.join("lo", L[""]); [it.add(k, bl.join(k, L[k]), "atlas") for k in ("whole", "broken", "worn")]; it.ext = .006; it.S = 1024
    def g(m):
        m.color *= .95; rusty(m, .3, 30, .15, .45, only=1 - step(m.metal, .3, .1)); fr = step(np.abs(m.n[:, 1]), .5, .8); m.color = mix(m.color, np.array((.46, .33, .19), F) * (.8 + .7 * noise(m.p * np.array((1, .1, 1), F), 160, 4, 3))[:, None], fr * ((m.part == "broken") | (m.part == "worn")) * .85); grime(m, .45, f=9)      # свежий излом светлый
    it.grade = g; return it
ALL = {"suitcase": lambda: suitcase("suitcase", 1., (.17, .10, .055), .9), "suitcase-1": lambda: suitcase("suitcase-1", .74, (.085, .095, .075), .6), "suitcase-2": lambda: suitcase("suitcase-2", .86, (.16, .04, .035), .9), "suitcase-3": lambda: suitcase("suitcase-3", .92, (.075, .07, .07), .9), "crate-1": lambda: simple("crate-1", "old_military_crate", 1400, .5, .7, pick=lambda k: k == "a", wear=.4, rust=.3), "logpile": logpile, "log": log, "log-1": lambda: log("log-1", 3.1, .14, 23), "coalheap": coalheap, "notes": notes, "kettle": kettle, "plaid": plaid, "scheme": scheme, "shutter": shutter}
if __name__ == "__main__": run(__file__, list(ALL), ALL)
