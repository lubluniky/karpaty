"""Станция, крыша и караулка: python assets/models/src/props/station.py [signboard searchlight curtain guard_log guard_keys guard_table place3]
Ноль в середине низа, у настенных в середине спинки, лицом +Z."""
from lib import *; from car import floor; from items import pair; from PIL import ImageDraw, ImageFont
FONT = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
def plate(w, h, q, fn):
    """Рисунок таблички: q точек на метр, fn(draw, mm) рисует белым по чёрному. Возвращает выборку по координатам (x вправо, y вверх от середины)."""
    k = 3; im = Image.new("L", (int(w * q * k), int(h * q * k)), 0); fn(ImageDraw.Draw(im), q * k); a = np.asarray(im.resize((int(w * q), int(h * q)), Image.LANCZOS), F) / 255; return lambda x, y: a[np.clip((h / 2 - y) * q, 0, a.shape[0] - 1).astype(int), np.clip((x + w / 2) * q, 0, a.shape[1] - 1).astype(int)]
def signboard():
    """Вывеска станции: дощатый щит с железным листом, краска облезла. Название пишет игра."""
    W, H = 2.2, .46
    def mk(h):
        from world import board
        o = [board(f"b{y}{h}", .150, W, .026, (0, y, .013), 90, .004, .004, seed=int(y * 100) + 60, nx=4 if h else 2) for y in (-.155, 0., .155)] + [bl.box(n, s, p, "planks", .004, grain=gr) for n, s, p, gr in (("t", (W + .05, .034, .046), (0, H / 2 + .014, .023), "x"), ("u", (W + .05, .034, .046), (0, -H / 2 - .014, .023), "x"), ("l", (.034, H, .044), (-W / 2 - .008, 0, .022), "y"), ("r", (.034, H, .044), (W / 2 + .008, 0, .022), "y"))]
        for s in (-1, 1): o.append(bl.pipe(f"k{s}", [(s * .85, H / 2 + .02, .02), (s * .85, H / 2 + .16, .02)], .008, "iron", n=8 if h else 4))
        return o
    def g(m):
        f = (np.abs(m.p[:, 1]) < H / 2 - .002) & (np.abs(m.p[:, 0]) < W / 2 - .010) & (m.n[:, 2] > .5); wear = step(noise(m.p * np.array((.35, 1.6, 1), F), 9, 4, 5) + noise(m.p, 70, 6, 3) * .3 + m.edge * .4, .22, .30); c = np.array((.50, .47, .38), F)[None] * (1 + .3 * noise(m.p, 5, 3, 4))[:, None]; b = np.abs(np.maximum(np.abs(m.p[:, 0]) - (W / 2 - .055), np.abs(m.p[:, 1]) - (H / 2 - .045))) < .0055; c = np.where(b[:, None], np.array((.07, .085, .10), F), c); m.color = np.where(f[:, None], mix(c, m.color * .8, wear), m.color * .7); m.rough = np.where(f, mix(.6, .95, wear), m.rough); grime(m, .55, f=5)
    return pair("signboard", mk, .01, g, text=[[-W / 2 + .09, -H / 2 + .075], [W / 2 - .09, H / 2 - .075], .028])
def searchlight():
    """Прожектор на крышу. mv.head крутится вокруг стойки, glow.lamp светит, стекло спереди. Лучом +Z."""
    Y = .34
    def mk(h, part):
        n = 48 if h else 18; pre = "mv.head@" if h and part else ""; ax = lambda nm, prof, l: bl.lathe(pre + nm, prof, (0, Y, 0), l, n=n, rot=(90, 0, 0))
        if not part: return [bl.lathe("ft", [(0, 0), (.150, 0), (.155, .006), (.150, .014), (.060, .022), (.045, .040), (.038, .110), (0, .110)], (0, 0, 0), "iron", n=n), bl.pipe("yk", [(-.215, Y, 0), (-.215, .125, 0), (.215, .125, 0), (.215, Y, 0)], .014, "iron", bend=.07, n=10 if h else 5)] + [bl.cyl(f"bt{s}", (s * .195, Y, 0), (s * .240, Y, 0), .026, "brass", n=12 if h else 7, bevel=.003) for s in (-1, 1)] + ([bl.rivets("fb", [(.125 * math.cos(a), .012, .125 * math.sin(a)) for a in np.arange(6) * 1.047], .010, "iron", (0, 1, 0), n=6)] if h else [])
        o = [ax("dr", [(0, -.175), (.06, -.170), (.120, -.140), (.160, -.085), (.176, -.02), (.178, .095), (.190, .098), (.190, .128), (.172, .130), (.168, .100), (.150, .02), (.095, -.06), (0, -.095)], "boiler"), ax("vt", [(.0, -.215), (.05, -.213), (.055, -.200), (.030, -.190), (.030, -.165)], "iron")]
        if h: o += [ax(f"r{i}", [(.177, z), (.183, z + .002), (.183, z + .008), (.177, z + .010)], "boiler") for i, z in enumerate((-.01, .02, .05))]
        o += [bl.box(pre + f"g{i}", (.004, .335, .004), (x, Y, .127), "iron", .0008) for i, x in enumerate((-.085, 0, .085))]; o.append(bl.box(pre + "hd", (.022, .022, .11), (0, Y + .200, -.02), "iron", .006)); o += [bl.box(pre + f"hl{i}", (.016, .034, .014), (0, Y + .186, z), "iron", .003) for i, z in enumerate((-.055, .015))]; return o
    def g(m):
        if m.part != "mv.head": m.color *= .8; rusty(m, .5, 26, 0, .35); grime(m, .5, f=20); return
        z = m.p[:, 2]; r = np.hypot(m.p[:, 0], m.p[:, 1] - Y); ins = (r < .1705) & (z > -.10) & (z < .125) & (m.n[:, 2] > -.2) & (np.abs(z - .127) > .004); L = lum(m.color); c = np.array((.13, .155, .13), F)[None] * np.clip(L / max(.02, float(L.mean())), .7, 1.3)[:, None]; pt = ~ins & (r > .055); m.color = np.where(pt[:, None], c, m.color); m.metal = np.where(pt, 0, m.metal); m.rough = np.where(pt, .45, m.rough); worn(m, .35); rusty(m, .35, 24, .1, .45); grime(m, .45, f=18); m.color[ins] = (.62, .60, .55); m.rough[ins] = .14; m.metal[ins] = 1
    it = Item("searchlight"); it.hi = mk(True, 0) + mk(True, 1); it.lo = bl.join("lo", mk(False, 0)); it.add("mv.head", bl.join("head", mk(False, 1)), "atlas"); it.add("glass.lens", bl.lathe("gl", [(.171, .118), (.12, .126), (0, .132)], (0, Y, 0), "steel", n=24, rot=(90, 0, 0))); it.add("glow.lamp", bl.lathe("bu", [(0, -.03), (.020, -.02), (.026, .0), (.018, .022), (0, .030)], (0, Y, 0), bl.emissive("glow.lamp"), n=10, rot=(90, 0, 0))); it.ext = .006; it.grade = g; it.extra = dict(glow={"glow.lamp": (1., .86, .62)}, pivot={"mv.head": (0, Y, 0)}, light=[0, Y, .05], beam=[0, 0, 1]); it.S = 512; it.flip = False; return it
def curtain():
    """Занавеска из чужих тряпок на окно 0,85 x 0,80: две половины на проволоке, между ними щель. Ноль в середине окна, в вагон +Z."""
    W, H = .98, .92
    def half(s, h):
        r = np.random.RandomState(5 + s); ph = r.uniform(0, 6)
        def f(u, v):
            v = 1 - v; w = W / 2 + .012 - .030 * math.sin(v * 2.6) ** 2 * (1 if s > 0 else .5); x = s * (u * w + (.006 if v < .1 else .010 + .016 * v)); a = .010 + .022 * min(1, v * 1.8); y = H / 2 - v * (H + .012 * math.sin(u * 7 + ph)) - .012 * abs(math.sin(u * math.pi * 6)) * max(0, 1 - v * 12); return x, y, .035 + a * math.sin(u * 2 * math.pi * 5.0 + ph + .5 * math.sin(v * 3)) + .008 * math.sin(v * 5 + s)
        return bl.sheet(f"c{s}{h}", f, 90 if h else 30, 60 if h else 9, "cloth", .003, smooth=80)
    def mk(h): return [half(-1, h), half(1, h), bl.pipe("wr", [(-W / 2 - .03, H / 2 - .004, .035), (0, H / 2 - .010, .035), (W / 2 + .03, H / 2 - .004, .035)], .003, "steel", raw=True, n=6 if h else 4)] + [bl.cyl(f"e{s}", (s * (W / 2 + .03), H / 2 - .004, 0), (s * (W / 2 + .03), H / 2 - .004, .045), .006, "iron", n=8 if h else 5) for s in (-1, 1)]
    def g(m):
        cl = m.metal < .4; x, y = m.p[:, 0], m.p[:, 1]; L = lum(m.color); L = np.clip(L / max(.02, float(L[cl].mean())), .6, 1.4); A = np.tile(np.array((.20, .245, .29), F), (len(x), 1)); A = mix(A, np.array((.47, .45, .39), F), step(np.abs((x / .046) % 1 - .5), .20, .13)); A = mix(A, np.array((.10, .12, .16), F), step(np.abs((x / .046 + .5) % 1 - .5), .085, .035) * .7); B = np.tile(np.array((.30, .085, .075), F), (len(x), 1)); B = mix(B, np.array((.52, .47, .37), F), step(np.sin(x * 120) * np.sin(y * 120), .35, .65)); D = np.tile(np.array((.33, .30, .20), F), (len(x), 1)); q = np.where((x > .10) & (y < -.05 + .01 * np.sin(x * 30)), 1, np.where((x < -.16) & (y > .10 + .012 * np.sin(x * 24)), 2, 0)); c = np.where((q == 1)[:, None], B, np.where((q == 2)[:, None], D, A)); s1 = (np.abs(y + .05 - .01 * np.sin(x * 30)) < .006) & (x > .10) | (np.abs(x - .10) < .005) & (y < -.05) | (np.abs(y - .10 - .012 * np.sin(x * 24)) < .006) & (x < -.16) | (np.abs(x + .16) < .005) & (y > .10); st = s1 & (np.sin((x + y) * 420) > 0); c[s1] *= .75; c[st] = (.55, .50, .40); m.color = np.where(cl[:, None], c * L[:, None], m.color); m.rough = np.where(cl, .97, m.rough); m.metal = np.where(cl, 0, m.metal); w = step(y, -.20, -.46) * step(noise(m.p, 6, 4, 4), -.3, .3); m.color = mix(m.color, m.color * np.array((.62, .55, .45), F), w * cl); grime(m, .4, f=8)
    return pair("curtain", mk, .010, g)
def guard_log():
    """Журнал караулки: раскрытая конторская книга, графы и строки от руки без слов, карандаш в сгибе."""
    W, D = .40, .285
    def pg(s, h):
        nu, nv = (41, 26) if h else (9, 6)
        def f(u, v):
            i, j = round(u * nu), round(v * nv); dn = i == nu or j in (0, nv); u = min(1, i / (nu - 1)); v = min(1, max(0, (j - 1) / (nv - 2))); y = .010 + (.013 + .004 * (s > 0)) * (1 - (1 - min(1, u * 3.2)) ** 2.2) * (1 - .32 * u ** 2) + .004 * math.sin(v * 3 + 1) * u ** 4; return s * u * (W / 2 - .006), .0055 if dn else y, (v - .5) * (D - .014)
        return bl.sheet(f"p{s}{h}", f, nu, nv, "cloth", .0006, smooth=40)
    def mk(h): return [bl.box("cv", (W, .005, D), (0, .0025, 0), "leather", .001), pg(-1, h), pg(1, h), bl.cyl("pc", (.030, .0305, .085), (.115, .0320, -.055), .0038, "veneer", n=10 if h else 6, bevel=0), bl.cyl("pt", (.115, .0320, -.055), (.1225, .0321, -.0675), .0038, "log", r2=.0006, n=10 if h else 6, bevel=0)]
    def g(m):
        x, y, z = m.p.T; pc = (np.abs((x - .030) * .140 + (z - .085) * .085) / math.hypot(.14, .085) < .0055) & (y > .0268) & (x > .026) & (x < .1235); up = (m.n[:, 1] > .5) & (y > .0095) & ~pc; pap = (y > .0052) & ~pc; ax = np.abs(x); c = np.array((.55, .49, .36), F)[None] * (1 + .22 * noise(m.p, 14, 3, 4))[:, None]; edge = ~up & pap; c = np.where(edge[:, None], c * (.72 + .28 * np.sin(y * 9000))[:, None], c); ln = (z + .118) / .0098; i = np.floor(ln); f = ln - i; row = (np.abs(f) < .06) & (i >= 0) & (i < 25); col = np.zeros(len(x), bool)
        for q in (.030, .052, .118, .150): col |= np.abs(ax - q) < .0004
        hd = (np.abs(z + .1185) < .0008); c = np.where((up & (row | col | hd) & (ax > .014) & (ax < .188))[:, None], c * np.array((.62, .66, .74), F), c); last = np.where(x > 0, 11, 25); sd = i * 7.31 + np.sign(x) * 3.1; inn = ((ax > .056) & (ax < .056 + .058 * (.55 + .45 * np.abs(np.sin(sd)))) | (ax > .122) & (ax < .146) & (np.sin(sd * 1.7) > -.6) | (ax > .154) & (ax < .182) & (np.sin(sd * 2.3) > -.2) | (ax > .032) & (ax < .049)) & (i >= 1) & (i < last); wv = f - .55 - .24 * np.sin(ax * 1500 + np.sin(ax * 310 + sd) * 3) * (np.sin(ax * 420 + sd) > -.6); ink = up & inn & (np.abs(wv) < .11) & (np.sin(ax * 260 + sd * 1.9) < .86); c = np.where(ink[:, None], np.array((.075, .085, .16), F), c); th = up & (np.hypot(ax - .165, (z - .118) * 1.3) < .035 + .01 * noise(m.p, 30, 5, 2)); c = mix(c, c * np.array((.74, .64, .50), F), th * .6); r = np.hypot(x + .115, z - .055); ring = step(np.abs(r - .036), .0035, .0012) * step(noise(m.p, 40, 9, 2), -.35, 0) * up; c = mix(c, np.array((.27, .18, .09), F), ring * .55)
        m.color = np.where(pap[:, None], c, m.color); m.rough = np.where(pap, .93, m.rough); m.metal[:] = 0; m.nt[up] = m.nt[up] * .4 + np.array((.3, .3, .6), F); tip = pc & (x > .1185); m.color[pc] = np.array((.30, .10, .05), F) * (.8 + .4 * lum(m.color[pc]) / .3)[:, None]; m.color[pc & (x > .1150)] = (.50, .36, .20); m.color[tip] = (.05, .05, .055); grime(m, .35, f=12)
    it = pair("guard_log", mk, .004, g); it.S = 1024; return floor(it)
def guard_keys():
    """Доска с крючками: десять мест, все пустые, кроме одного: там два ключа на одном кольце. Стоит на козлах: стена за ней неровная, пол на 1,45 м ниже нуля."""
    W, H = .52, .30; X = [-.200 + i * .100 for i in range(5)]; Yh = (.075, -.050); K = (X[3], Yh[0])
    def key(nm, a, L, h, bit):
        n = 12 if h else 6; o = [bl.pipe(f"{nm}b", [(.0135 * math.sin(t), -.0135 + .0135 * math.cos(t), 0) for t in np.linspace(0, 2 * np.pi, 21 if h else 9)], .0024, "iron", raw=True, n=n if h else 4), bl.cyl(f"{nm}s", (0, -.026, 0), (0, -L, 0), .0030, "iron", n=n if h else 5, bevel=0), bl.cyl(f"{nm}c", (0, -.029, 0), (0, -.0325, 0), .0048, "iron", n=n if h else 5, bevel=0)] + [bl.box(f"{nm}t{i}", (.013 - .004 * (i == 1) * bit, .0045, .0026), (.0075, -L + .004 + i * .0065, 0), "iron", .0003) for i in range(3)]; q = bl.join(nm + str(h), o); q.data.transform(Matrix.Rotation(math.radians(a), 4, "Y")); return move(q, (K[0] + .001 * bit, K[1] - .052, .026 + .005 * bit))
    def mk(h):
        o = [bl.box("bd", (W, H, .018), (0, 0, .009), "veneer", .004, grain="x")]; b = .003 if h else 0
        for s in (-1, 1): o += [bl.box(f"st{s}", (.045, 1.64, .040), (s * .185, -.685, -.022), "veneer", b, grain="y"), bl.box(f"ft{s}", (.050, .045, .40), (s * .185, -1.445, -.020), "veneer", b, grain="z"), bl.box(f"br{s}", (.022, .40, .030), (s * .185, -1.27, .075), "veneer", b, grain="y", rot=(-28, 0, 0))]
        o.append(bl.box("cr", (.40, .060, .020), (0, -.98, -.052), "veneer", b, grain="x"))
        for x in X:
            for y in Yh: o.append(bl.pipe(f"h{x}{y}", [(x, y + .004, .016), (x, y + .002, .034), (x, y - .012, .040), (x, y - .016, .050), (x, y - .006, .054)], .0024, "brass", bend=.006, n=8 if h else 3))
        o.append(bl.pipe("rg", [(K[0] + .021 * math.sin(t), K[1] - .035 + .021 * math.cos(t), .044 - .012 * (1 - math.cos(t)) * .5) for t in np.linspace(0, 2 * np.pi, 33 if h else 13)], .0014, "steel", raw=True, n=8 if h else 3)); o += [key("ka", 13, .088, h, 0), key("kb", -11, .074, h, 1)]
        if h: o.append(bl.rivets("sc", [(x, y, .018) for x in (-W / 2 + .02, W / 2 - .02) for y in (-H / 2 + .02, H / 2 - .02)], .005, "iron", n=8))
        return o
    dg = plate(W, H, 2200, lambda d, q: [(d.ellipse([(x + W / 2 - .0135) * q, (H / 2 - y - .036 - .0135) * q, (x + W / 2 + .0135) * q, (H / 2 - y - .036 + .0135) * q], outline=110, width=int(.0012 * q)), d.text(((x + W / 2) * q, (H / 2 - y - .036) * q), str(j * 5 + i + 1), fill=255, font=ImageFont.truetype(FONT, int(.017 * q)), anchor="mm")) for j, y in enumerate(Yh) for i, x in enumerate(X)])
    def g(m):
        bd = (m.p[:, 2] < .0186) & (m.metal < .5); fr = bd & (m.n[:, 2] > .5); L = lum(m.color); c = np.array((.20, .135, .085), F)[None] * np.clip(L / max(.02, float(L[bd].mean())), .5, 1.5)[:, None]; m.color = np.where(bd[:, None], c, m.color); m.rough = np.where(bd, .6, m.rough); t = dg(m.p[:, 0], m.p[:, 1]) * fr * np.clip(1 + noise(m.p, 50, 4, 3) * 1.2, .3, 1); m.color = mix(m.color, np.array((.62, .57, .44), F), t)
        for x in X:      # тени от ключей, что висели годами: краска под ними темнее
            for y in Yh: s_ = step(np.abs(m.p[:, 0] - x - .002), .013, .006) * step(np.abs(m.p[:, 1] - y + .055), .040, .030) * fr; m.color = mix(m.color, m.color * .62, s_ * .8)
        rusty(m, .55, 60, .0, .35, only=(~bd).astype(F)); worn(m, .35, (.36, .27, .17), .6); grime(m, .4, f=16); m.color *= (1 - .55 * step(-m.p[:, 1], .95, 1.45))[:, None]
    def fix(p): q = p.copy(); k = (p[:, 2] < -5e-4) | (p[:, 1] < -.16); q[k] *= (.45, .14, .45); return q      # стойкам хватит малой доли точек, доска с номерами остаётся резкой
    it = pair("guard_keys", mk, .003, g, keys=[round(K[0], 3), round(K[1] - .06, 3), .035]); it.S = 1024; it.density = 1.; it.uvfix = fix; return it
def guard_table():
    """Стол караулки 1,10 x 0,66, верх на 0,765: доски, ящик, круги от кружек. Лицом (ящиком) +Z."""
    from saloon import tone
    W, D, H = 1.10, .66, .765
    def mk(h):
        o = [bl.box(f"t{i}", (W + (i - 1) * .006, .032, .217), (0, H - .016, (i - 1) * .2205), "planks", .004 if h else 0, grain="x") for i in range(3)] if h else [bl.box("t", (W, .032, D), (0, H - .016, 0), "planks", 0, grain="x")]
        o += [bl.box(f"l{x}{z}", (.062, H - .032, .062), (x * (W / 2 - .075), (H - .032) / 2, z * (D / 2 - .070)), "planks", .005 if h else 0, grain="y") for x in (-1, 1) for z in (-1, 1)]
        o += [bl.box(f"a{s}", (W - .21, .105, .022), (0, H - .085, s * (D / 2 - .062)), "planks", .002 if h else 0, grain="x") for s in (-1, 1)] + [bl.box(f"b{s}", (.022, .105, D - .20), (s * (W / 2 - .068), H - .085, 0), "planks", .002 if h else 0, grain="z") for s in (-1, 1)] + [bl.box(f"c{s}", (.026, .045, D - .20), (s * (W / 2 - .075), .155, 0), "planks", .003 if h else 0, grain="z") for s in (-1, 1)] + [bl.box("d", (W - .17, .040, .026), (0, .158, 0), "planks", .003 if h else 0, grain="x")]
        o += [bl.box("dr", (.40, .082, .016), (.12, H - .086, D / 2 - .046), "planks", .003 if h else 0, grain="x"), bl.lathe("kn", [(.006, 0), (.006, .010), (.014, .016), (.013, .024), (0, .027)], (.12, H - .086, D / 2 - .038), "iron", n=16 if h else 6, rot=(90, 0, 0))]
        if h: o.append(bl.rivets("nl", [(x * (W / 2 - .075), H, z * .22 + q * .05) for x in (-1, 1) for z in (-1, 0, 1) for q in (-1, 1)], .0035, "iron", (0, 1, 0), n=8, h=.15))
        return o
    def g(m):
        x, y, z = m.p.T; w = m.metal < .5; top = w & (m.n[:, 1] > .6) & (y > H - .01); tone(m, w, (.150, .092, .050), .35, 7); m.rough[w] = .78; use = top * step(np.hypot(x * .8, (z - .12) * 1.3), .42, .10); m.color = mix(m.color, np.array((.27, .20, .135), F) * (.75 + .6 * np.clip(lum(m.color) / .11, .5, 1.5))[:, None] * .75, use * .6); m.rough = mix(m.rough, .5, use)
        for cx, cz, r in ((-.33, -.10, .041), (-.29, -.06, .041), (.36, .14, .038), (.05, -.22, .062)): m.color = mix(m.color, m.color * .42, step(np.abs(np.hypot(x - cx, z - cz) - r), .0048, .0015) * step(noise(m.p, 40, 9, 2), -.3, .1) * top * .85)
        bl_ = step(np.hypot(x - .24, (z + .15) * 1.2) + noise(m.p, 60, 3, 3) * .02, .030, .022) * top; m.color = mix(m.color, np.array((.018, .020, .035), F), bl_ * .9); burn = step(np.hypot((x + .12) * .3, z - .27), .012, .004) * top; m.color = mix(m.color, np.array((.03, .02, .015), F), burn * .8); foot = w * step(y, .16, .0); m.color *= (1 - .5 * foot)[:, None]; worn(m, .5, (.30, .21, .12), .7); grime(m, .55, f=9)
    it = pair("guard_table", mk, .008, g, top=round(H, 3)); it.S = 1024; return floor(it)
def place3():
    """Камера хранения: 3 x 4 дверцы, средняя в третьем ряду приоткрыта, внутри пусто. Ноль в середине низа, лицом +Z, ячейка на высоте 1,20."""
    from saloon import tone
    CW, CH, D, B = .44, .42, .46, .15; W = CW * 3 + .04; H = B + CH * 4 + .03; T = plate(W, H, 1400, lambda d, q: [d.text(((W / 2 + (i - 1) * CW) * q, (H - (B + CH * (j + .5) + .112)) * q), str(41 + (3 - j) * 3 + i), fill=255, font=ImageFont.truetype(FONT, int(.062 * q)), anchor="mm") for i in range(3) for j in range(4)])
    cells = [((i - 1) * CW, B + CH * (j + .5), (i, j) == (1, 2)) for i in range(3) for j in range(4)]
    def mk(h):
        bv = .003 if h else 0; z = D / 2; y0 = B + CH * 2; o = [bl.box("sl", (CW + .02, H - .0, D - .02), (-CW, H / 2, -.01), "boiler", bv), bl.box("sr", (CW + .02, H, D - .02), (CW, H / 2, -.01), "boiler", bv), bl.box("lo", (CW - .02, y0, D - .02), (0, y0 / 2, -.01), "boiler", bv), bl.box("hi", (CW - .02, H - y0 - CH, D - .02), (0, (H + y0 + CH) / 2, -.01), "boiler", bv), bl.box("bk", (CW - .02, CH, .01), (0, y0 + CH / 2, -D / 2 + .006), "boiler", 0), bl.box("cp", (W + .03, .022, D + .03), (0, H + .011, 0), "boiler", bv), bl.box("pl", (W + .012, .09, D - .005), (0, .045, .004), "iron", bv)]
        for k, (x, y, op) in enumerate(cells):
            q = [bl.box(f"d{k}", (CW - .030, CH - .030, .020), (0, 0, .010), "boiler", .004 if h else 0), bl.lathe(f"n{k}", [(.007, .018), (.007, .032), (.017, .038), (.017, .046), (0, .050)], (.150, -.015, 0), "brass", n=18 if h else 6, rot=(90, 0, 0))]
            if h: q += [bl.box(f"e{k}", (CW - .10, CH - .10, .004), (0, 0, .0205), "boiler", .002), bl.box(f"p{k}", (.120, .076, .003), (0, .112, .0235), "enamel", .001), bl.cyl(f"r{k}", (.150, -.070, .018), (.150, -.070, .0235), .013, "brass", n=18, bevel=.001), bl.box(f"kh{k}", (.0035, .013, .001), (.150, -.071, .0242), "bakelite", 0)] + [bl.cyl(f"hg{k}{s}", (-CW / 2 + .012, s * .12 - .025, .014), (-CW / 2 + .012, s * .12 + .025, .014), .007, "iron", n=10) for s in (-1, 1)]
            jn = bl.join(f"dr{k}{h}", q)
            if op: jn.data.transform(Matrix.Translation(G((CW / 2 - .015, 0, 0)))); jn.data.transform(Matrix.Rotation(math.radians(-52), 4, "Z")); o.append(move(jn, (x - CW / 2 + .015, y, z - .012)))
            else: o.append(move(jn, (x, y, z - .012)))
        return o
    def g(m):
        x, y, z = m.p.T; brs = (m.metal > .5) & (m.color[:, 0] > m.color[:, 2] * 1.5) & (z > D / 2 - .01); L = lum(m.color); pnt = ~brs & (y > .088); inn = (np.abs(x) < CW / 2 - .008) & (np.abs(y - 1.20) < CH / 2 - .001) & (z < D / 2 - .021); tone(m, pnt & ~inn, (.135, .175, .150), .3, 5); tone(m, inn, (.10, .105, .095), .4, 9); m.rough[pnt] = .52; m.rough[inn] = .8
        fr = (z > D / 2 + .004) & (z < D / 2 + .018) & (m.n[:, 2] > .5)
        for cx, cy, op in cells:
            if not op: pl = fr & (np.abs(x - cx) < .060) & (np.abs(y - cy - .112) < .038); m.color[pl] = np.array((.50, .47, .38), F); m.rough[pl] = .3; m.metal[pl] = 0
        t = T(x, y - H / 2) * fr * ~(np.abs(x) < CW / 2) + T(x, y - H / 2) * fr * (np.abs(y - 1.20) > CH / 2) * (np.abs(x) < CW / 2); m.color = mix(m.color, np.array((.05, .05, .055), F), np.clip(t, 0, 1)); n = noise(m.p, 19, 4, 5) + noise(m.p, 70, 8, 3) * .25 + step(m.edge, .08, .3) * .3 + step(y, .45, .12) * .12; a = step(n, .47, .50) * (pnt & ~inn); b = step(n, .51, .56) * (pnt & ~inn); m.color = mix(m.color, np.array((.05, .048, .045), F), a); m.color = mix(m.color, np.array((.165, .100, .062), F), b); m.rough = mix(m.rough, .9, b); run = step(noise(m.p * np.array((1, .1, 1), F), 30, 6, 3), .16, .42) * pnt; m.color = mix(m.color, m.color * np.array((.72, .56, .42), F), run * .45); grip = step(np.minimum.reduce([np.hypot(x - cx - .150, y - cy + .02) for cx, cy, _ in cells]), .075, .02) * pnt * (z > D / 2 - .01); m.color = mix(m.color, m.color * .55, grip * .7); grime(m, .55, f=6)
    it = pair("place3", mk, .010, g, cell=[0, 1.2, 0]); it.S = 1024; it.density = 1.; return it
ALL = {f.__name__: f for f in (signboard, searchlight, curtain, guard_log, guard_keys, guard_table, place3)}
if __name__ == "__main__": run(__file__, list(ALL), ALL)
