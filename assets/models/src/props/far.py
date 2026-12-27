"""Вещи дальних глав: python assets/models/src/props/far.py [cup5 handset chair5 search5 pendant plates1 plates2]
Ноль в середине низа, у настенных в середине спинки, лицом +Z. Трубку держат рукой: ноль в хвате, раковинами к −Z, шнур вниз."""
from lib import *; from car import floor; from items import pair; from PIL import ImageDraw
from saloon import tone
def hard(o):
    """Грани не сглаживать: гранёное стекло должно ломать блик."""
    m = o.modifiers.new("e", "EDGE_SPLIT"); m.split_angle = math.radians(20); bl.apply(o); return o
def cup5():
    """Гранёный стакан в простом подстаканнике, чай налит, ложечки нет. Узел socket_steam над чаем."""
    N = 12; H = .106
    def mk(h):
        n = 48 if h else 20
        return [bl.lathe("cup", [(0, .002), (.027, .002), (.035, 0), (.037, .003), (.0355, .007), (.0338, .010), (.0345, .015), (.0345, .056), (.0362, .059), (.0345, .062), (.0332, .061), (.0330, .010), (0, .009)], (0, 0, 0), "steel", n=n),
                bl.pipe("ear", [(.034, .054, 0), (.052, .058, 0), (.066, .047, 0), (.062, .026, 0), (.048, .017, 0), (.034, .016, 0)], .0027, "steel", bend=.012, n=8 if h else 5),
                bl.lathe("liq", [(0, .088), (.0288, .088), (.0296, .0886), (.0290, .012), (0, .012)], (0, 0, 0), "leather", n=n)]
    def g(m):
        x, y, z = m.p.T; R = np.hypot(x, z); q = (R < .0300) & (y > .0105) & (y < .0890); m.color = np.where(q[:, None], np.array((.205, .118, .040), F) * (.70 + .5 * step(R, .01, .029))[:, None], sat(m.color, .3) * np.array((1.12, 1.06, .96), F)); band = ~q & (R > .0335) & (R < .0352) & (np.abs(np.abs(y - .0355) - .0165) < .0011); m.color[band] *= .55
        m.nt[q] = (.5, .5, 1); m.rough = np.where(q, .08, np.clip(m.rough * 1.15, .3, .7)); m.metal = np.where(q, 0, m.metal * .9); d = ~q * step(noise(m.p, 60, 4, 4) + (1 - m.ao) * .8, .1, .6); m.color = mix(m.color, m.color * np.array((.42, .37, .30), F), d * .8); m.rough = mix(m.rough, .7, d * .7); grime(m, .3 * (~q), f=60); m.nt[q] = (.5, .5, 1)
    it = pair("cup5", mk, .0012, g, sockets=dict(socket_steam=(0, .094, 0)), steam=[0, .094, 0]); it.density = 1.6
    it.add("glass.tea", hard(bl.lathe("gt", [(0, .011), (.0298, .011), (.0318, .015), (.0330, H - .018), (.0322, H - .012), (.0326, H), (.0312, H), (.0308, .016)], (0, 0, 0), "steel", n=N))); return it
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
def chair5():
    """Простой деревянный стул: сиденье вытерто до светлого, краска на перекладине сбита каблуками. Сиденьем к +Z, 0,42 x 0,87 x 0,45."""
    W, D, S, H = .42, .40, .450, .87
    def mk(h):
        b = lambda v: v if h else 0; o = []
        def seat(u, v): a, c = u * 2 - 1, v * 2 - 1; return a * (W / 2) * (1 - .10 * (c < 0) * c * c), S - .012 * max(0, 1 - a * a) * max(0, 1 - c * c * .8), c * D / 2 + .012
        nu, nv = (40, 40) if h else (7, 6); o.append(bl.sheet("st", seat, nu, nv, "veneer", .022, smooth=30))
        lean = lambda y: -D / 2 + .020 - .085 * max(0, (y - S) / (H - S)) ** 1.2 - .030 * max(0, 1 - y / S)
        for s in (-1, 1):
            o.append(bl.cyl(f"f{s}", (s * .176, 0, D / 2 - .014), (s * .168, S - .016, D / 2 - .030), .0145, "planks", r2=.0185, n=20 if h else 7, bevel=b(.003)))
            Y = np.linspace(0, H, 24 if h else 7); o.append(bl.pipe(f"b{s}", [(s * (.170 + .006 * abs(y / H - .5)), y, lean(y)) for y in Y], .0165, "planks", raw=True, n=20 if h else 7))
            o += [bl.cyl(f"r{s}{y}", (s * .173, y, D / 2 - .020), (s * .171, y + .01, -D / 2 + .000), .0095, "planks", n=14 if h else 5, bevel=0) for y in (.13, .26)]
        o.append(bl.cyl("rf", (-.173, .185, D / 2 - .020), (.173, .185, D / 2 - .020), .0115, "planks", n=14 if h else 5, bevel=0)); o.append(bl.cyl("rb", (-.170, .20, -D / 2 + .004), (.170, .20, -D / 2 + .004), .0095, "planks", n=14 if h else 5, bevel=0))
        for s in (-1, 1): o.append(bl.box(f"as{s}", (.018, .048, D - .07), (s * .162, S - .044, -.004), "planks", b(.002), grain="z"))
        o.append(bl.box("af", (.31, .048, .018), (0, S - .044, D / 2 - .030), "planks", b(.002), grain="x"))
        for i, (y, w) in enumerate(((.585, .050), (.690, .050), (.815, .085))):
            def sl(u, v, y=y, w=w): a = u * 2 - 1; yy = y + (v - .5) * w; return a * .168, yy + (.012 * (1 - a * a) * v if w > .06 else 0), lean(yy) + .002 - .022 * (1 - a * a)
            o.append(bl.sheet(f"sl{i}", sl, 30 if h else 6, 8 if h else 1, "planks", .013, smooth=30))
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
def pencil(text, W, H, q, x0, y0, cap, gap, seed=7):
    """Рукопись карандашом: строки text на листе W x H метров, q точек на метр. Возвращает силу следа 0–1, строки сверху вниз."""
    r = np.random.RandomState(seed); k = 3; im = Image.new("L", (int(W * q * k), int(H * q * k)), 0); d = ImageDraw.Draw(im); y = y0
    for ln in text:
        x = x0 + r.uniform(-.002, .003); sl = r.uniform(-.035, .01)
        for ch in ln:
            w, S_ = PEN[ch]; c = cap * r.uniform(.93, 1.07); dy = r.uniform(-.03, .03)
            for s in S_:
                p = np.array(s, float) + r.normal(0, .012, (len(s), 2)); n = max(2, len(p) * 6); t = np.linspace(0, len(p) - 1, n); i = np.clip(t.astype(int), 0, len(p) - 2); f = (t - i)[:, None]; P = lambda j: p[np.clip(j, 0, len(p) - 1)]; a, b, c_, e = P(i - 1), P(i), P(i + 1), P(i + 2); v = .5 * (2 * b + (c_ - a) * f + (2 * a - 5 * b + 4 * c_ - e) * f ** 2 + (3 * b - a - 3 * c_ + e) * f ** 3); X = x + (v[:, 0] - (v[:, 1] - 1) * .16) * c; Y = y + (v[:, 1] + dy) * c + (X - x0) * sl; d.line([(a_ * q * k, b_ * q * k) for a_, b_ in zip(X, Y)], fill=int(r.uniform(190, 255)), width=max(1, int(.00085 * q * k)), joint="curve")
            x += (w + .15) * c
        y += gap
    return np.asarray(im.resize((int(W * q), int(H * q)), Image.LANCZOS), F) / 255
def search5():
    """Листок на гвозде, 0,15 x 0,20: слова из data/i18n/uk/story.json, note.ch1.search, карандашом от руки."""
    W, H = .150, .200; q = 5000; T = pencil(("Досі 03:33.", "Чай гарячий,", "тебе нема.", "Іду шукати.", "В."), W, H, q, .016, .030, .0140, .0300)
    def pg(u, v): x = (u - .5) * W; y = H / 2 - (1 - v) * H; k = 1 - v; return x + .002 * math.sin(k * 5), y, .0045 + .012 * k ** 2 * (.4 + .6 * u) + .0035 * math.sin(u * 5 + 1) * k + .010 * max(0, k - .8) * 5 * max(0, u - .6)
    def mk(h): return [bl.sheet("p", pg, 48 if h else 6, 64 if h else 9, "cloth", .0005, smooth=70), bl.cyl("nl", (.004, H / 2 - .014, -.004), (.0045, H / 2 - .011, .017), .0013, "iron", n=12 if h else 5, bevel=0), bl.cyl("nh", (.0045, H / 2 - .011, .0165), (.0046, H / 2 - .0108, .0182), .0036, "iron", n=16 if h else 7, bevel=0)]
    def g(m):
        x, y, z = m.p.T; k = np.clip((H / 2 - y) / H, 0, 1); nail = np.hypot(x - .0043, y - H / 2 + .0118) < .0042; nail &= z > .0062; pap = ~nail; fr = pap & (m.n[:, 2] > .2); i = np.clip((W / 2 + x - .002 * np.sin(k * 5)) * q, 0, T.shape[1] - 1).astype(int); j = np.clip((H / 2 - y) * q, 0, T.shape[0] - 1).astype(int)
        c = np.array((.60, .54, .40), F)[None] * (1 + .16 * noise(m.p, 16, 3, 4))[:, None]; ln = np.abs(((H / 2 - y) / .0100) % 1 - .5) < .035; c = np.where((fr & ln)[:, None], c * np.array((.80, .84, .92), F), c); s = step(noise(m.p, 9, 14, 4), .08, .3); c = mix(c, c * np.array((.76, .66, .50), F), s * .7); ed = step(np.minimum(W / 2 - np.abs(x), H / 2 - np.abs(y)), .012, .0) * (.6 + noise(m.p, 40, 6, 3)); c = mix(c, c * np.array((.62, .50, .36), F), np.clip(ed, 0, 1) * .7); fold = np.minimum(np.abs(y + .004), np.abs(x + .003)); c = mix(c, c * .72, step(fold, .0009, .0002) * .7)
        gr = np.clip(.95 + noise(m.p, 420, 8, 2) * .9, .35, 1); c = mix(c, np.array((.085, .080, .085), F), T[j, i] * gr * fr); hole = pap & (np.hypot(x - .0043, y - H / 2 + .0125) < .0045); c = mix(c, np.array((.24, .13, .07), F), hole * .7)
        m.color = np.where(pap[:, None], c, m.color * .7); m.rough = np.where(pap, .92, m.rough); m.metal = np.where(pap, 0, m.metal); m.nt[pap] = m.nt[pap] * .35 + np.array((.325, .325, .65), F)
    it = pair("search5", mk, .0025, g); it.density = 1.; return it
def pendant():
    """Лампа над столом: эмалевая тарелка на шнуре, glow.lamp горит и гаснет. Ноль у потолка, лампочка на 0,62 м ниже."""
    Y = -.62
    def mk(h):
        n = 56 if h else 20; return [bl.lathe("rs", [(0, 0), (.046, 0), (.046, -.008), (.030, -.022), (.007, -.026), (0, -.026)][::-1], (0, 0, 0), "bakelite", n=n // 2), bl.pipe("cd", [(0, -.02, 0), (.002, -.25, .001), (0, Y + .10, 0)], .0032, "cloth", raw=True, n=8 if h else 4), bl.lathe("sk", [(0, Y + .045), (.019, Y + .045), (.021, Y + .055), (.021, Y + .085), (.012, Y + .100), (0, Y + .102)], (0, 0, 0), "bakelite", n=n // 2), bl.lathe("sh", [(.0215, Y + .078), (.034, Y + .074), (.060, Y + .060), (.120, Y + .030), (.168, Y + .004), (.174, Y + .000), (.172, Y - .003), (.165, Y + .001), (.118, Y + .026), (.058, Y + .055), (.030, Y + .066), (.0195, Y + .066)], (0, 0, 0), "enamel", n=n)]
    def g(m):
        x, y, z = m.p.T; R = np.hypot(x, z); s = (R > .0225) & (y < Y + .085); inn = s & (m.n[:, 1] < -.05); out = s & ~inn; m.color = np.where(inn[:, None], np.array((.72, .69, .60), F), np.where(out[:, None], np.array((.085, .155, .125), F), m.color * .6)); m.rough = np.where(s, .22, m.rough); m.metal = np.where(s, 0, m.metal); m.nt[s] = m.nt[s] * .3 + np.array((.35, .35, .7), F); n = noise(m.p, 26, 5, 4) + step(R, .155, .173) * .28; ch = step(n, .34, .38) * s; m.color = mix(m.color, np.array((.045, .035, .03), F), ch); m.color = mix(m.color, np.array((.24, .11, .05), F), step(n, .40, .46) * s); m.rough = mix(m.rough, .85, ch); soot = inn * step(R, .11, .03); m.color = mix(m.color, m.color * np.array((.62, .52, .40), F), soot * .6); dust = out * step(m.n[:, 1], .5, .9) * .5; m.color = mix(m.color, np.array((.30, .27, .22), F), dust * (.6 + noise(m.p, 20, 3, 3))); grime(m, .35, f=18)
    it = pair("pendant", mk, .006, g, glow={"glow.lamp": (1., .74, .42)}, light=[0, Y + .012, 0]); it.add("glow.lamp", bl.lathe("bu", [(0, Y - .022), (.014, Y - .018), (.0235, Y - .002), (.0240, Y + .010), (.018, Y + .028), (.0125, Y + .046)], (0, 0, 0), bl.emissive("glow.lamp"), n=14)); return it
# ---------- посуда: эмаль с синим кантом, алюминиевые ложки ----------
RIM = .112
def bowl(nm, x, z, h): n = 56 if h else 18; return bl.lathe(nm, [(0, .004), (.052, .004), (.056, 0), (.060, .003), (.082, .018), (.100, .034), (RIM - .001, .0375), (RIM, .0392), (RIM - .001, .0408), (.099, .0372), (.080, .0215), (.058, .0068), (0, .0062)], (x, 0, z), "enamel", n=n)
def mug(nm, x, z, h, a=0.):
    n = 40 if h else 14; e = bl.pipe(nm + "e", [(.036, .066, 0), (.054, .068, 0), (.063, .056, 0), (.060, .034, 0), (.046, .020, 0), (.036, .019, 0)], .0036, "enamel", bend=.012, n=8 if h else 4); q = bl.join(nm, [bl.lathe(nm + "b", [(0, .003), (.036, .003), (.038, 0), (.0395, .003), (.0395, .078), (.0410, .080), (.0395, .082), (.0375, .080), (.0375, .006), (0, .0055)], (0, 0, 0), "enamel", n=n), e]); q.data.transform(Matrix.Rotation(math.radians(a), 4, "Z")); return move(q, (x, 0, z))
def spoon(nm, at, yaw, tilt, h, L=.185):
    """Ложка от черпала к концу ручки: at — середина черпала, yaw вокруг вертикали, tilt — подъём ручки в градусах."""
    def f(u, v):
        s = u * L; c = v * 2 - 1
        if s < .058: t = s / .058 * 2 - 1; w = .0195 * max(.02, 1 - t * t) ** .5; w = max(w, .0042 * (t > .5)); y = -.0065 * max(0, 1 - t * t) * (1 - c * c) + .0012 * t
        else: k = (s - .058) / (L - .058); w = .0042 + .0050 * k ** 3; y = .0012 + .010 * math.sin(k * 2.6) * .6 - .0012 * c * c
        return c * w, y, -(s - .029)
    o = bl.sheet(nm, f, 70 if h else 14, 12 if h else 3, "steel", .0012, smooth=70); o.data.transform(Matrix.Rotation(math.radians(yaw), 4, "Z") @ Matrix.Rotation(math.radians(tilt), 4, "X")); return move(o, at)
def dishes(m, used):
    """Белёсая эмаль, синий кант, сколы до чёрного; used — (x, z) тарелки, из которой ели."""
    x, y, z = m.p.T; en = m.metal < .5; m.color[en] = np.array((.60, .575, .50), F) * (1 + .1 * noise(m.p[en], 30, 3, 3))[:, None]; m.rough[en] = .20; m.nt[en] = m.nt[en] * .4 + np.array((.3, .3, .6), F)
    rim = en & ((np.abs(y - .0392) < .0021) & (np.minimum.reduce([np.abs(np.hypot(x - a, z - b) - RIM) for a, b in used[1]]) < .0022) | (y > .0795)); m.color[rim] = (.055, .085, .17); n = noise(m.p, 70, 6, 4) + rim * .16 + step(m.edge, .1, .4) * .2; ch = step(n, .42, .46) * en; m.color = mix(m.color, np.array((.035, .03, .03), F), ch); m.color = mix(m.color, np.array((.20, .10, .055), F), step(n, .40, .44) * en * (1 - ch) * .5); m.rough = mix(m.rough, .85, ch)
    for a, b in used[0]:
        R = np.hypot(x - a, z - b); d = en & (R < .100) & (y > .0055) & (y < .036); q = d * step(noise(m.p, 38, 11, 4) + .55 * step(y, .026, .006), .22, .46); m.color = mix(m.color, np.array((.25, .165, .085), F) * (.8 + .5 * np.clip(noise(m.p, 160, 5, 3), -.6, .6))[:, None], q * .9); m.rough = mix(m.rough, .75, q); ln = d * step(np.abs(y - .0245 - .0015 * np.sin(np.arctan2(x - a, z - b) * 5)), .0016, .0004); m.color = mix(m.color, np.array((.30, .20, .11), F), ln * .6)
    al = ~en; m.color[al] = sat(m.color[al], .3) * 1.05; m.rough[al] = np.clip(m.rough[al], .32, .6); grime(m, .32, f=26)
def plates1():
    """Две эмалированные тарелки, ложка только в одной. Из неё ели."""
    A, B = (-.135, .015), (.130, -.020)
    return floor(pair("plates1", lambda h: [bowl("a", *A, h), bowl("b", *B, h), spoon("s", (A[0] + .030, .0205, A[1] + .020), -52, 14, h)], .0016, lambda m: dishes(m, ([A], [A, B]))))
def plates2():
    """Стол накрыт на двоих: у левого прибора еда засохла, правый чистый и нетронутый."""
    A, B = (-.215, .02), (.215, .02)
    return floor(pair("plates2", lambda h: [bowl("a", *A, h), bowl("b", *B, h), mug("ma", A[0] + .075, -.135, h, 35), mug("mb", B[0] + .075, -.135, h, 20), spoon("sa", (A[0] + .034, .0205, A[1] + .024), -46, 14, h), spoon("sb", (B[0] + .150, .0075, .045), 4, 0, h)], .0016, lambda m: dishes(m, ([A], [A, B]))))
ALL = {f.__name__: f for f in (cup5, handset, chair5, search5, pendant, plates1, plates2)}
if __name__ == "__main__": run(__file__, list(ALL), ALL)
