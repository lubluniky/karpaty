"""Мелочь вагона и цеха в общих атласах. python assets/models/src/props/car.py [id …]"""
from lib import *
from PIL import ImageDraw, ImageFont
def floor(it):      # ноль в середине низа
    p = pts(it.lo); it.place(((p[:, 0].min() + p[:, 0].max()) / 2, p[:, 1].min(), (p[:, 2].min() + p[:, 2].max()) / 2)); return it
def suitcase(id, scale, tone, k):
    p = {a: o for a, o in parts("vintage_suitcase", scale=scale).items() }; k2 = [o for a, o in p.items() if not a.startswith("01")]; p = {a: o for a, o in p.items() if a.startswith("01")}; [bpy.data.objects.remove(o) for o in k2]; it = Item(id); it.hi = list(p.values()); it.low(1250, drop=.012); floor(it)
    def g(m):
        c = m.color; gr = (1 - step(m.metal, .25, .6)) * (1 - step(lum(c), .42, .55)); L = np.clip(lum(c) / max(.05, float(np.median(lum(c)))), .35, 1.9)[:, None]; m.color = mix(sat(c, .7), np.array(tone, F)[None] * L, gr * k); worn(m, .55 * gr, (.42, .33, .23), .8, .06, .3); m.metal *= 1 - gr; grime(m, .5, f=14)
    it.grade = g; return it
def hat():
    def f(u, v):      # фетровая шляпа: поля, тулья со складкой и защипами спереди
        a = u * 2 * math.pi; s, c = math.sin(a), math.cos(a); ex, ez = 1., 1.17
        if v < .30: t = v / .30; r = .150 - .056 * t; y = .010 + .012 * abs(s) ** 2 * (1 - t) - .010 * max(0, c) * (1 - t) + .004 * t * 0
        elif v < .72: t = (v - .30) / .42; r = .094 - .010 * t - .003 * math.sin(t * math.pi); y = .010 + .098 * t; r *= 1 - .20 * t ** 2 * math.exp(-((abs(a if a < math.pi else a - 2 * math.pi) - .62) / .34) ** 2)
        else: t = (v - .72) / .28; r = .084 * (1 - t) ** .8 if t < 1 else 0; y = .108 + .012 * math.sin(min(t * 2, 1) * math.pi / 2); r *= 1 - .20 * (1 - t) * math.exp(-((abs(a if a < math.pi else a - 2 * math.pi) - .62) / .34) ** 2)
        x, z = r * s * ex, r * c * ez
        if v >= .55: k = min(1, (v - .55) / .25); y -= k * .030 * math.exp(-(x / .020) ** 2) * (1 - .45 * (z + .1) / .2)
        return (x, y, z)
    hi = bl.sheet("hat.hi", f, 96, 60, "cloth", .0022, smooth=80); lo = bl.sheet("hat.lo", f, 26, 15, "cloth", .0022, smooth=80); it = Item("hat"); it.hi = [hi]; it.lo = lo; it.ext = .008; it.sharp = 75
    def g(m):
        L = lum(m.color); L = np.clip(L / L.mean(), .6, 1.4); R = np.hypot(m.p[:, 0], m.p[:, 2] / 1.17); band = (m.p[:, 1] > .012) & (m.p[:, 1] < .040) & (R < .099) & (R > .080); m.color = np.array((.15, .135, .115), F)[None] * (.85 + .15 * L + .5 * noise(m.p, 14, 3, 4))[:, None]; m.color[band] = np.array((.045, .04, .042), F) * (.7 + .5 * L[band])[:, None]; m.rough[:] = np.where(band, .6, .95); m.metal[:] = 0; grime(m, .3, (.25, .23, .2), 20)
    it.grade = g; return floor(it)
def press(w=640, h=900):
    """Газетная полоса без единой буквы: строки-штрихи, заголовки-плашки, фото."""
    k = 2; r = np.random.RandomState(4); im = Image.new("L", (w * k, h * k), 0); d = ImageDraw.Draw(im); R = lambda x0, y0, x1, y1, f: d.rectangle([x0 * k, y0 * k, x1 * k, y1 * k], fill=f)
    def words(x0, x1, y, hh, f, mean):
        x = x0
        while x < x1 - 4: q = min(x1, x + r.randint(int(mean * .4), int(mean * 1.7))); xx = x; 
        
    def line(x0, x1, y, hh, f, mean):
        x = x0
        while x < x1 - 3:
            q = min(x1, x + max(3, r.randint(int(mean * .4), int(mean * 1.7)))); t = x
            while t < q: a = max(1., hh * r.uniform(.28, .5)); R(t, y + (0 if r.rand() < .25 else hh * .28), min(q, t + a), y + hh, f); t += a + hh * .16
            x = q + hh * .55
    line(40, w - 40, 26, 46, 235, 210); R(28, 84, w - 28, 86, 220); R(28, 89, w - 28, 90, 200); line(60, w - 60, 100, 22, 215, 90)
    X = [28, 176, 324, 472]
    for i, x in enumerate(X):
        y = 140
        while y < h - 40:
            if i in (1, 2) and 200 < y < 430: y = 432; continue
            if r.rand() < .05 and y > 160: line(x, x + 136, y + 6, 13, 230, 44); y += 28; continue
            line(x, x + (136 if r.rand() > .12 else r.randint(40, 120)), y, 5.2, 175, 20); y += 8.6
    yy, xx = np.mgrid[0:228 * k, 0:284 * k] / k; n = noise(np.stack([xx.ravel() * .02, yy.ravel() * .02, xx.ravel() * 0], 1).astype(F), 1., 5, 4).reshape(xx.shape); hill = yy > 120 + 26 * np.sin(xx * .021) + n * 40; tr = (yy > 165) & (np.abs(xx - 142) < (yy - 160) * .55); ph = np.clip(.38 + hill * .38 - tr * .42 + n * .3, 0, 1); im.paste(Image.fromarray((ph * 235).astype(np.uint8)), (176 * k, 200 * k)); return np.asarray(im.resize((w, h), Image.LANCZOS), F) / 255
def newspaper():
    A = press(); W, D = .205, .29
    def f(y0, ph, sh): return lambda u, v: ((u - .5) * W + sh * (v - .5), y0 + .0025 * math.sin(v * 5 + ph) + .0018 * math.sin(u * 7 + ph) + .010 * max(0, u - .78) ** 1.5 * 6 * (1 + .4 * math.sin(v * 3 + ph)), (v - .5) * D)
    H = [bl.sheet(f"n{i}", f(.0015 + i * .0022, i * .8, .006 * (i % 2) - .003), 14, 14, "cloth", .0008) for i in range(4)]; H.append(bl.pipe("fold", [(-W / 2 + .001, .0052, z) for z in np.linspace(-D / 2, D / 2, 6)], .0046, "cloth", raw=True, n=8)); it = Item("newspaper"); it.hi = H; it.low(900); it.ext = .001; it.density = 1.5
    def g(m):
        up = m.n[:, 1] > .5; h, w = A.shape; i = np.clip(((m.p[:, 0] / W + .5)) * w, 0, w - 1).astype(int); j = np.clip((m.p[:, 2] / D + .5) * h, 0, h - 1).astype(int); ink = A[j, i] * up; pap = np.array((.50, .44, .32), F)[None] * (.92 + .35 * noise(m.p, 25, 3, 4) + .15 * noise(m.p, 260, 4, 2))[:, None]; fold = np.exp(-(m.p[:, 2] / .0016) ** 2) * up; pap = pap * (1 - fold * .25)[:, None]; m.color = pap * (1 - ink * .78)[:, None]; m.rough[:] = .95; m.metal[:] = 0; st = np.hypot(m.p[:, 0] - .035, m.p[:, 2] - .08); ring = np.exp(-((st - .034) / .0016) ** 2) * (noise(m.p, 40, 9, 2) > -.15) * up; m.color *= 1 - ring[:, None] * np.array((.3, .42, .55), F)
    it.grade = g; return floor(it)
def thermos():
    it = Item("thermos"); it.hi = list(parts("modified_thermos").values()); it.low(1500, drop=.004)
    def g(m): m.color = sat(m.color, .55) * .85; grime(m, .45); worn(m, .5)
    it.grade = g; return floor(it)
def tea():
    it = Item("tea"); H = [bl.lathe("cup", [(0, .002), (.026, .002), (.034, 0), (.036, .003), (.034, .007), (.0325, .010), (.0335, .016), (.0335, .066), (.0350, .069), (.0335, .071), (.0322, .070), (.0320, .010), (0, .009)], (0, 0, 0), "brass", n=40), bl.pipe("ear", [(.033, .058, 0), (.050, .064, 0), (.064, .052, 0), (.062, .030, 0), (.048, .018, 0), (.033, .016, 0)], .0026, "brass", bend=.012, n=7), bl.lathe("liq", [(0, .086), (.0285, .086), (.0292, .0865), (.0292, .012), (0, .012)], (0, 0, 0), "leather", n=28), bl.pipe("spoon", [(.012, .080, .010), (-.030, .128, -.016), (-.036, .134, -.019)], .0014, "steel", n=6)]; it.hi = H; it.low(1500); it.ext = .001; it.density = 1.6
    def g(m):
        R = np.hypot(m.p[:, 0], m.p[:, 2]); y = m.p[:, 1]; a = np.arctan2(m.p[:, 0], m.p[:, 2]); liq = (R < .0296) & (y > .0105) & (y < .0868) & (m.color[:, 0] < 9) & ~((y < .0875) & (y > .0873)); side = (R > .0325) & (R < .0342) & (y > .014) & (y < .066); w = np.sin(a * 12) * np.cos((y - .04) * 230) + .4 * np.sin(a * 24 + y * 420); hole = side & (w > .55) & (np.abs(y - .04) < .021); m.color = sat(m.color, .35) * 1.5; m.metal *= .8; m.color[hole] = np.array((.085, .035, .012), F); m.rough[hole] = .35; m.metal[hole] = 0; rel = side & (w > .3) & ~hole; m.color[rel] *= 1.25; m.nt[liq] = (.5, .5, 1); m.color[liq] = np.array((.27, .12, .032), F) * (.75 + .5 * step(R[liq], .01, .029))[:, None]; m.rough[liq] = .08; m.metal[liq] = 0; grime(m, .3 * (~liq), f=60)
    it.grade = g; it.add("glass.tea", bl.lathe("gt", [(0, .011), (.0300, .011), (.0308, .014), (.0312, .108), (.0305, .108), (.0300, .016)], (0, 0, 0), "steel", n=24)); it.extra = dict(steam=[0, .09, 0], pivot={}); return it
def clock():
    it = Item("clock"); r = .155; H = [bl.lathe("case", [(0, 0), (r + .008, 0), (r + .012, .006), (r + .012, .030), (r + .008, .044), (r - .002, .050), (r - .010, .047), (r - .012, .036), (r - .012, .030), (0, .030)], (0, 0, 0), "boiler", n=56, rot=(90, 0, 0))]
    H.append(bl.box("hook", (.03, .02, .008), (0, r + .018, .006), "iron", .002)); it.hi = H; it.low(1100); k = 1400; im = Image.new("L", (k, k), 0); d = ImageDraw.Draw(im); c = k / 2; q = c / .145
    for i in range(60): a = i * math.pi / 30; L, w = (.018, .0034) if i % 5 == 0 else (.009, .0012); d.line([c + math.sin(a) * .134 * q, c - math.cos(a) * .134 * q, c + math.sin(a) * (.134 - L) * q, c - math.cos(a) * (.134 - L) * q], fill=255, width=int(w * q))
    ft = ImageFont.load_default(int(.029 * q)); [d.text((c + math.sin(i * math.pi / 6) * .098 * q, c - math.cos(i * math.pi / 6) * .098 * q), str(i), fill=255, font=ft, anchor="mm") for i in range(1, 13)]; d.ellipse([c - .1385 * q, c - .1385 * q, c + .1385 * q, c + .1385 * q], outline=255, width=int(.0011 * q)); A = np.asarray(im, F) / 255
    def g(m):
        R = np.hypot(m.p[:, 0], m.p[:, 1]); dial = (m.p[:, 2] < .0315) & (m.p[:, 2] > .028) & (R < r - .0115) & (m.n[:, 2] > .5) & (m.part == "lo" or True); i = np.clip(c + m.p[:, 0] * q, 0, k - 1).astype(int); j = np.clip(c - m.p[:, 1] * q, 0, k - 1).astype(int)
        if m.part.startswith("mv"): m.color[:] = (.03, .03, .032); m.rough[:] = .45; m.metal[:] = 0; return
        base = np.array((.62, .57, .44), F)[None] * (.95 + .22 * noise(m.p, 14, 2, 4) - .25 * step(R, .10, .15))[:, None]; m.color = np.where(dial[:, None], base * (1 - A[j, i] * .9)[:, None], m.color * .7); m.rough = np.where(dial, .35, m.rough); m.metal = np.where(dial, 0, m.metal); rusty(m, .6, 30, only=1. - dial * .85); grime(m, .4, only=None) if False else grime(m, .4)
    def arrow(n, L, w, deg, z):
        O = [bl.box("s", (w * 1.1, L * .95, .0012), (0, L * .255, 0), "boiler", 0), bl.box("t", (w * 2.4, w * 2.4, .0012), (0, L * .74, 0), "boiler", 0, rot=(0, 0, 45)), bl.cyl("h", (0, 0, -.0008), (0, 0, .0016), w * 1.7, "boiler", n=12, bevel=0)]; o = bl.join(n + "@hi", O); move(o, (0, 0, 0)); o.data.transform(Matrix.Rotation(math.radians(deg), 4, "Y")); move(o, (0, 0, z)); it.hi.append(o); it.add(n, dup(o, n), "atlas")
    arrow("mv.hour", .078, .0052, 3.55 * 30, .034); arrow("mv.minute", .120, .0036, 33 * 6, .0375); it.add("glass.clock", bl.lathe("gc", [(0, .0445), (.075, .0435), (r - .010, .040)], (0, 0, 0), "steel", n=28, rot=(90, 0, 0))); it.grade = g; it.S = 1024; it.extra = dict(time="03:33", pivot={"mv.hour": (0, 0, .034), "mv.minute": (0, 0, .0375)}); return it
def oil_lamp():
    p = parts("vintage_oil_lamp", scale=.60); it = Item("oil_lamp"); it.hi = [p["main"]]; it.low(1500, drop=.004); g_ = p["glass"]; m = g_.modifiers.new("d", "DECIMATE"); m.ratio = .25; bl.apply(g_); it.add("glass.oil", g_); it.add("glow.oil", bl.lathe("fl", [(0, 0), (.005, .005), (.0065, .012), (.003, .024), (0, .036)], (0, .279, 0), bl.emissive("glow.oil"), n=8))
    def g(m): m.color = sat(m.color, .6) * .8; grime(m, .5)
    it.grade = g; it.extra = dict(light=[0, .30, 0], glow={"glow.oil": (1, .50, .16)}); return floor(it) if False else it
# ---------- цех ----------
def simple(id, slug, tris, tone=.7, lum_=.85, rot=(0, 0, 0), scale=1., pick=None, drop=.004, gr=.5, rust=.0, wear=0., zero=True, dens=1., trim=None):
    p = parts(slug, rot, scale); keep = {k: o for k, o in p.items() if pick is None or pick(k)}; [bpy.data.objects.remove(o) for k, o in p.items() if k not in keep]; it = Item(id); it.hi = list(keep.values()); it.density = dens
    for h in list(it.hi):
        if any("glass" in m.name for m in h.data.materials if m): split_mat(h, "glass")[1].hide_render = True
    [trim(o) for o in it.hi if trim]; it.low(tris, drop=drop)
    def g(m):
        m.color = sat(m.color, tone) * lum_
        if wear: worn(m, wear)
        if rust: rusty(m, rust)
        grime(m, gr)
    it.grade = g; return floor(it) if zero else it
def sack():
    def f(u, v):
        a = u * 2 * math.pi; s, c = math.sin(a), math.cos(a); t = v; q = lambda x, e: math.copysign(abs(x) ** e, x); y = .60 * t; k = min(1, max(0, (t - .52) / .32)); k = k * k * (3 - 2 * k); f_ = max(0, (t - .86) / .14); w = .205 * (1 + .14 * math.sin(min(1, t / .6) * math.pi)) * (1 - .80 * k) + .040 * f_; d = .150 * (1 + .24 * math.sin(min(1, t / .6) * math.pi)) * (1 - .78 * k) + .036 * f_; e = .80 + .2 * k
        if t < .07: j = 1 - t / .07; w *= 1 - .16 * j * j; d *= 1 - .2 * j * j
        n = float(noise(np.array([[s, t * 2.4, c]], F), 2.1, 6, 3)[0]) * .10 + float(ridged(np.array([[s * 1.4, t * 1.2, c * 1.4]], F), 3.2, 8, 2)[0]) * .035 + math.sin(a * 9 + t * 5) * (.10 * k + .05 * f_); return (w * q(s, e) * (1 + n), max(0, y + f_ * .012 * math.sin(a * 3)) , d * q(c, e) * (1 + n))
    hi = [bl.sheet("sack", f, 120, 90, "cloth", 0, smooth=80), bl.pipe("rope", [(.047 * math.sin(a), .513 + .004 * math.sin(a * 3), .039 * math.cos(a)) for a in np.linspace(0, 6.5, 24)], .0065, "cloth", raw=True, n=7)]; it = Item("sack"); it.hi = hi; it.low(900, src=hi); it.ext = .008; it.density = .8
    def g(m): L = lum(m.color); L = np.clip(L / L.mean(), .5, 1.5); w = np.sin(m.p[:, 1] * 2 * np.pi / .0045) * .10; m.color = np.array((.33, .25, .155), F)[None] * (L * (.85 + w) + .5 * noise(m.p, 9, 3, 4))[:, None]; m.rough[:] = .95; m.metal[:] = 0; grime(m, .55, f=8)
    it.grade = g; return floor(it)
def stove():
    """Буржуйка: 0,42 x 0,50, верх 0,72, дверца mv.stove_door на петле, труба уходит вверх (кусок 1 м отдельным узлом stove_pipe)."""
    it = Item("stove"); q = "iron"; y0 = .20; H = [bl.box("body", (.40, .46, .50), (0, y0 + .23, 0), q, .012, seg=2), bl.box("top", (.45, .022, .55), (0, y0 + .471, 0), q, .006, seg=2), bl.box("bot", (.43, .018, .53), (0, y0 - .002, 0), q, .005), bl.lathe("ring", [(.075, 0), (.085, .004), (.085, .008), (0, .010)], (0, y0 + .480, .10), q, n=28), bl.lathe("lid", [(.082, .006), (.078, .012), (.02, .013), (.012, .022), (0, .024)], (0, y0 + .482, .10), q, n=24), bl.lathe("collar", [(.066, 0), (.066, .05), (.060, .055), (.054, .055), (.054, 0)], (0, y0 + .478, -.15), q, n=24)]
    for x in (-1, 1):
        for z in (-1, 1): H.append(bl.box("leg", (.035, .21, .035), (x * .17, .10, z * .215), q, .006, rot=(z * 4, 0, x * -4)))
        H += [bl.box("rib", (.012, .40, .022), (x * .203, y0 + .23, z * .15), q, .004) for z in (-1, 0, 1)]
    zf = .252; H += [bl.box("frame", (.27, .25, .012), (0, y0 + .285, zf), q, .004), bl.box("ash", (.25, .085, .014), (0, y0 + .085, zf + .002), q, .004), bl.pipe("ashk", [(-.03, y0 + .085, zf + .008), (-.03, y0 + .085, zf + .03), (.03, y0 + .085, zf + .03), (.03, y0 + .085, zf + .008)], .005, q, bend=.01, n=7), bl.rivets("rv", [(x * .125, y0 + .285 + y * .115, zf + .006) for x in (-1, 1) for y in (-1, 0, 1)], .006, q)]
    D = [bl.box("mv.stove_door@a", (.215, .195, .012), (0, y0 + .285, zf + .013), q, .005, seg=2), bl.box("mv.stove_door@b", (.17, .150, .006), (0, y0 + .285, zf + .021), q, .003), bl.pipe("mv.stove_door@c", [(-.085, y0 + .285, zf + .02), (-.085, y0 + .285, zf + .048), (-.085, y0 + .235, zf + .052)], .0065, "steel", bend=.012, n=8), bl.cyl("mv.stove_door@d", (.112, y0 + .215, zf + .014), (.112, y0 + .355, zf + .014), .008, q, n=10)] + [bl.box(f"mv.stove_door@s{i}", (.10, .008, .004), (.0, y0 + .325 - i * .02, zf + .0245), "boiler", .001) for i in range(3)]
    it.hi = list(H); it.low(1700, src=H); lo = bl.join("mv.stove_door", [dup(o, "t") for o in D]); it.hi += D; it.add("mv.stove_door", lo, "atlas"); it.add("glow.fire", bl.box("gf", (.20, .18, .004), (0, y0 + .285, zf + .0068), bl.emissive("glow.fire"), 0)); it.ext = .006
    def g(m): m.color = m.color * np.array((.62, .60, .60), F) * (.75 + .5 * noise(m.p, 7, 2, 4) + .2)[:, None]; m.metal *= .7; heat = step(m.p[:, 1], y0 + .30, y0 + .48) * step(noise(m.p, 6, 5, 3), -.25, .3); m.color = mix(m.color, np.array((.20, .115, .075), F), heat * .5); rusty(m, .75, 13, .0, .4); grime(m, .5, (.03, .028, .027)); soot = step(np.hypot(m.p[:, 0], m.p[:, 1] - y0 - .42), .13, .02) * (m.p[:, 2] > .2); m.color *= (1 - .7 * soot)[:, None]
    it.grade = g; it.extra = dict(light=[0, y0 + .285, .30], pipe=[0, y0 + .53, -.15], glow={"glow.fire": (1, .32, .07)}, pivot={"mv.stove_door": (.112, y0 + .285, zf + .014)}); P = Item("stove_pipe"); P.hi = [bl.lathe("p", [(.055, 0), (.055, .46), (.0575, .465), (.0575, .50), (.055, .505), (.055, 1.0)], (0, 0, 0), q, n=24)]; P.low(400); P.grade = lambda m: (g_pipe(m)); P.density = .7
    def g_pipe(m): m.color *= .5; rusty(m, .8, 12, -.1, .3); grime(m, .4)
    build("stove", [it, P])
ALL = {"suitcase": lambda: suitcase("suitcase", 1., (.17, .10, .055), .9), "suitcase_small": lambda: suitcase("suitcase_small", .74, (.085, .095, .075), .6), "hat": hat, "newspaper": newspaper, "thermos": thermos, "tea": tea, "clock": clock, "oil_lamp": oil_lamp, "sack": sack, "stove": stove,
  "crate": lambda: simple("crate", "wooden_crate_01", 1300, .7, .8, (0, 90, 0), dens=.7),
  "toolbox": lambda: simple("toolbox", "metal_toolbox", 1500, .5, .8, wear=.5, rust=.4),
  "hammer": lambda: simple("hammer", "cross_pein_hammer", 500, .7, .8, zero=False),
  "wrench": lambda: simple("wrench", "adjustable_wrench", 700, .6, .8, rust=.4),
  "oilcan": lambda: simple("oilcan", "small_oil_can_01", 1300, .5, .7, rust=.5),
  "bucket": lambda: simple("bucket", "wooden_bucket_01", 1500, .7, .8),
  "crowbar": lambda: simple("crowbar", "crowbar_01", 600, .5, .8, zero=False),
  "vice": lambda: simple("vice", "bench_vice_01", 1500, .6, .85),
  "jerrycan": lambda: simple("jerrycan", "metal_jerrycan_green", 1100, .5, .75, wear=.6, rust=.5)}
if __name__ == "__main__": run(__file__, list(ALL), ALL)
