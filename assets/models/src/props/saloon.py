"""Следы людей в салоне: python assets/models/src/props/saloon.py [hangcoat hamper snack]
Печёт пальто на крючке, поклажу и еду со столика. На места их ставит sheets.py saloon: всё в координатах вагона, один файл — один вызов."""
from lib import *; from items import pair
from world import script
def tone(m, sel, c, k=.35, f=9, s=4):
    L = lum(m.color); L = np.clip(L / max(.02, float(L[sel].mean()) if sel.any() else 1), .55, 1.5); m.color = np.where(sel[:, None], np.array(c, F)[None] * (L * (1 + k * noise(m.p, f, s, 4)))[:, None], m.color); m.metal = np.where(sel, 0, m.metal)
rev = lambda f: lambda u, v: f(1 - u, v)      # вывернуть лицом наружу
def hangcoat():
    """Суконное пальто на крючке за вешалку: ворот собран, плечи покатые, полы внахлёст, рукава висят отдельно. Ноль на крючке, спиной к стене (−Z)."""
    H = .80; sm = lambda x: x * x * (3 - 2 * x); cl = lambda x: min(1., max(0., x)); ridge = lambda x: 1 - 2 * abs(math.sin(math.pi * x)) ** .7
    def key(v, *q): return sum(float(np.interp(v + o, q[::2], q[1::2])) for o in (-.05, -.025, 0, .025, .05)) / 5
    def cloth(s, v, h, up=0.):
        """s от −1 до 1 поперёк, v вниз. Складки сходятся к вороту вместе с шириной."""
        w = key(v, 0, .044, .07, .080, .15, .146, .24, .176, .55, .186, 1, .218); d = key(v, 0, .020, .10, .046, .25, .062, .6, .078, 1, .094); e = max(0., 1 - abs(s) ** 2.4) ** .6
        q = s + .13 * math.sin(s * 3.3 + .8) + .05 * math.sin(v * 5 + s * 2); f = (.002 + .036 * sm(cl((v - .12) / .88)) * (.62 + .38 * math.sin(s * 2.7 + 2))) * (.75 * ridge(q * 1.75 + .30 + .16 * v) + .25 * ridge(q * 3.1 + .60 - .30 * v)) + .010 * math.exp(-((abs(s) - .25 - 1.5 * v) / .16) ** 2) * cl(v * 8) * cl(2.2 - v * 5)
        if h: f += .0035 * v ** .5 * math.sin(s * 23 + 5 * v + 2 * math.sin(v * 7)) + .0028 * math.sin(v * 31 + s * 9) * math.exp(-((v - .20) / .10) ** 2) + .0045 * cl((.012 - abs(v - .615)) * 90 + .4 * (.590 < v < .660)) * (.30 < abs(s) < .74)
        return (w + .010 * v * math.sin(s * 5 + 1)) * abs(s) ** .94 * (1 if s > 0 else -1) + .006 * v, -v * H - .016 * s * cl(v * 4) - .012 * v * math.sin(s * 8 + 1), max(.004, .008 + d * e + f * min(1., e * 1.6) + up)
    def under(h): return lambda u, v: cloth(-1 + 1.24 * u, v ** 1.4, h, -.020 * sm(cl((1.24 * u - 1.04) / .10)) * cl(v * 6))
    def over(h):
        def q(u, v): v = v ** 1.4; a = .02 + .13 * v * v; k = cl(u / .1); return cloth(a + (1 - a) * max(0., u - .07) / .93, v, h, (.004 + .012 * sm(k) + .010 * v * sm(k)) * (1 - sm(cl((u - .3) / .6))))
        return q
    def slv(i, h):
        P = np.array((((-.074, -.046, .034), (-.150, -.145, .052), (-.186, -.330, .070), (-.172, -.510, .094), (-.146, -.665, .122)), ((.072, -.044, .034), (.148, -.140, .052), (.188, -.340, .066), (.194, -.530, .076), (.186, -.700, .088)))[i])
        def q(u, v):
            a = u * 2 * math.pi; c = [float(np.interp(v * 4, range(5), P[:, k])) for k in range(3)]; r = key(v, 0, .010, .10, .036, .24, .058, .5, .054, .9, .045, 1, .048); r = r * (1 + .10 * math.sin(a * 2 + 1 + v * 3)) + (0 if h else .005 * cl(v * 5))
            if h: r += .0050 * math.sin(v * 34 + 2.2 * math.sin(a + i)) * math.exp(-((v - .52) / .17) ** 2) + .0030 * math.sin(v * 19 + a * 2) + .0035 * (v > .90)
            return c[0] + r * math.sin(a) * .92, c[1] - r * .55 * math.sin(a) * (1 if i else -1) * (1 - v) + .012 * v * math.cos(a), max(.005, c[2] + r * math.cos(a) * .86)
        return q
    def collar(h):
        def q(u, v):
            t = u * 2 - 1; g = 1 if t > 0 else -1; k = abs(t); o = math.sin(v * math.pi * .62); x = (.010 + .050 * k ** .8) * (k > 0) + o * (.016 + .044 * k); y = -.002 - .165 * k ** 1.5 - .040 * o * (1 - .45 * k); j = cl(-y / H); w = key(j, 0, .044, .07, .080, .15, .146, .24, .176, .55, .186, 1, .218)
            return g * x, y + (.003 * math.sin(k * 14) if h else 0), max(.020 + .034 * k ** .6, cloth(g * min(.93, x / w), j, False, .010)[2]) + .003 + .013 * math.sin(v * math.pi) + .005 * (g > 0)
        return q
    BT = [over(False)(.20, v ** (1 / 1.4)) for v in (.24, .41, .58, .75)]
    def mk(h):
        S = lambda n, f, a, b: bl.sheet(f"{n}{h}", rev(f), *((a * 10, b * 14) if h else (a, b)), "cloth", .0, smooth=80); o = [S("un", under(h), 9, 6), S("ov", over(h), 10, 6), S("s0", slv(0, h), 6, 5), S("s1", slv(1, h), 6, 5), S("cl", collar(h), 8, 2)]
        o.append(bl.pipe("hk", [(0, .012, .000), (0, -.012, .024), (0, .020, .044)], .0045, "iron", raw=True, n=8 if h else 3))
        if h: o += [bl.cyl(f"bt{i}", (x, y, z - .004), (x, y, z + .0055), .0125, "bakelite", n=16, bevel=.002) for i, (x, y, z) in enumerate(BT)]
        return o
    def g(m):
        x, y, z = m.p.T; bt = np.zeros(len(x), bool); hk = (np.abs(x) < .006) & (y > -.016) & (m.metal > .3)
        for a, b, c in BT: bt |= (np.hypot(x - a, y - b) < .0132) & (z > c + .001)
        tone(m, ~(bt | hk), (.185, .178, .165), .3, 12); m.rough[:] = np.where(hk, .5, np.where(bt, .45, .96)); m.color[bt] = np.array((.050, .038, .030), F); wet = step(y + .06 * noise(m.p, 9, 3, 3), -.60, -.74); m.color *= (1 - .38 * wet)[:, None]; m.rough -= .22 * wet
        rub = step(m.n[:, 2], .35, .95) * (.5 + .5 * noise(m.p, 16, 5, 3)); m.color *= (.80 + .34 * rub)[:, None]; n = noise(m.p, 260, 5, 2); m.nt[:, 0] += n * .22; m.nt[:, 1] += np.roll(n, 7) * .22
    it = pair("hangcoat", mk, .013, g); it.S = 1024; return it
def hamper():
    """Поклажа: слева корзина под полотенцем, посередине коробка в бечёвке, справа скатка в ремнях. Разрезает sheets.py по x."""
    def rnd(a, e=.55): c, s = math.cos(a), math.sin(a); return abs(c) ** e * (1 if c > 0 else -1), abs(s) ** e * (1 if s > 0 else -1)
    def mk(h):
        def bas(u, v):
            k = round(u * 88) if h else 0; r = round(v * 40) if h else 0; x, z = rnd(u * 2 * math.pi); w = 1 + .16 * v; q = (.0035 if (k // 2 + r // 2) % 2 else -.0015) * h; return -.60 + x * (.175 * w + q), .004 + v * .150, z * (.110 * w + q)
        def cov(u, v): a = u * 2 * math.pi; x, z = rnd(a, .6); r = v; e = max(0, r - .86) / .14; return -.60 + x * .212 * min(1, r / .9 + .06), .182 + .030 * math.cos(min(1, r) * 1.5) - .050 * e + .006 * math.sin(a * 7 + r * 5) * r + .005 * math.sin(a * 3 + 4 * r), z * .138 * min(1, r / .9 + .06)
        o = [bl.sheet(f"bk{h}", rev(bas), 88 if h else 16, 40 if h else 2, "veneer", .0, smooth=70), bl.sheet(f"cv{h}", cov, 72 if h else 14, 30 if h else 4, "cloth", .0, smooth=80), bl.pipe("hn", [(-.60, .12, -.128), (-.60, .27, -.105), (-.60, .315, 0), (-.60, .27, .105), (-.60, .12, .128)], .008, "veneer", bend=.07, n=10 if h else 4), bl.box("bf", (.32, .006, .20), (-.60, .004, 0), "veneer", .001)]
        o += [bl.box("bx", (.36, .190, .235), (0, .096, 0), "leather", .004, rot=(0, 0, 0)), bl.box("fl", (.364, .003, .118), (0, .1925, .060), "leather", .001)]
        for i, p in enumerate(([(-.183, .098, .02), (-.183, .1955, .02), (.183, .1955, .02), (.183, .0, .02)], [(.03, .0, .1205), (.03, .1960, .1205), (.03, .1960, -.1205), (.03, .0, -.1205)])): o.append(bl.pipe(f"st{i}", p, .0021, "cloth", raw=True, n=6 if h else 3))
        if h: o += [bl.pipe("kn", [(.030, .199, .02), (.055, .205, .040), (.075, .200, .028), (.045, .199, .02), (.0, .206, .0), (-.022, .200, -.012), (.022, .199, .018)], .0021, "cloth", bend=.01, n=6)]
        def roll(u, v): a = u * 2 * math.pi; x = (v - .5) * .50; r = .092 + .003 * math.sin(a * 2 + v * 7) + .0025 * math.sin(v * 40 + a * 2); r *= 1 - .13 * (math.exp(-((x - .14) / .014) ** 2) + math.exp(-((x + .14) / .014) ** 2)); return .62 + x, .090 + r * math.cos(a), r * math.sin(a)
        o.append(bl.sheet(f"rl{h}", roll, 60 if h else 12, 120 if h else 7, "cloth", .0, smooth=80)); o += [bl.cyl(f"re{s}", (.62 + s * .236, .090, 0), (.62 + s * .2505, .090, 0), .0915, "cloth", n=40 if h else 12, bevel=.004 if h else 0) for s in (-1, 1)]
        o += [bl.lathe(f"sp{s}", [(.0835, -.012), (.0870, -.012), (.0870, .012), (.0835, .012)], (.62 + s * .14, .090, 0), "leather", n=40 if h else 12, rot=(0, 0, 90)) for s in (-1, 1)]
        if h: o += [bl.box(f"bu{s}", (.030, .003, .024), (.62 + s * .14, .1785, .004), "brass", .001) for s in (-1, 1)]
        return o
    def g(m):
        x, y, z = m.p.T; hn = (np.abs(x + .60) < .009) & ((y > .22) | (np.abs(z) > .131)); A = x < -.33; cv = A & ~hn & (y > .128) & ((m.n[:, 1] > .25) | (y > .158)); wk = A & ~cv; B = np.abs(x) < .20; C = x > .33
        tone(m, wk, (.27, .165, .080), .5, 30); m.rough[wk] = .75; tone(m, cv, (.44, .42, .36), .18, 7); chk = ((((x * 1000) % 46) < 7) | (((z * 1000) % 46) < 7)) & cv; m.color[chk] *= np.array((.66, .26, .22), F); m.rough[cv] = .97
        st = B & ((np.abs(z - .02) < .0024) & (np.maximum(np.abs(x) - .1815, y - .1942) > 0) | (np.abs(x - .03) < .0024) & (np.maximum(np.abs(z) - .119, y - .1942) > 0) | (y > .1975)); tone(m, B & ~st, (.29, .195, .110), .16, 5); m.rough[B] = .92; m.nt[B] = m.nt[B] * .5 + np.array((.25, .25, .5), F); seam = B & ~st & (np.abs(z - .001) < .0014) & (y > .188); m.color[seam] *= .3; tone(m, st, (.50, .42, .28)); stn = step(noise(m.p, 7, 21, 4), .12, .3) * (B & ~st); m.color = mix(m.color, m.color * np.array((.62, .55, .46), F), stn * .7)
        q = np.abs(np.abs(x - .62) - .14) < .0135; r = np.hypot(y - .090, z); sp = C & q & (r > .080); en = C & (np.abs(x - .62) > .2495); bu = sp & (m.metal > .4); tone(m, C & ~sp, (.155, .165, .120), .3, 10); a = np.arctan2(z, y - .09); swirl = step(np.abs(((r / .0135 + a / (2 * np.pi)) % 1) - .5), .20, .08); m.color = np.where((en & (r < .088))[:, None], m.color * (1 - .72 * swirl)[:, None], m.color); band = C & ~sp & ~en & (np.abs(np.abs(x - .62) - .215) < .012); m.color[band] = m.color[band] * np.array((2.1, 1.75, 1.7), F); m.rough[C] = .97; tone(m, sp & ~bu, (.13, .070, .035)); m.rough[sp & ~bu] = .6; m.color[bu] = (.45, .33, .15); m.metal[bu] = 1; m.rough[bu] = .4; grime(m, .45, f=9)
    it = pair("hamper", mk, .010, g); it.S = 1024; return it
def snack():
    """Столик: слева еда на газете и кружка, справа книга корешком вверх, очки и вторая кружка. Разрезает sheets.py по x."""
    def mug(nm, x, z, h, a):
        n = 32 if h else 12; hx, hz = math.cos(a), math.sin(a); o = [bl.lathe(nm, [(0, .002), (.036, .002), (.039, .006), (.040, .074), (.0418, .076), (.0400, .0775), (.0375, .074), (.0365, .056), (0, .056)], (x, 0, z), "enamel", n=n, smooth=50), bl.pipe(nm + "h", [(x + hx * r, y, z + hz * r) for r, y in ((.038, .062), (.060, .060), (.063, .040), (.052, .024), (.038, .020))], .0042, "enamel", bend=.012, n=8 if h else 4)]; return o
    def mk(h):
        def pap(u, v): x, z = (u - .5) * .27, (v - .5) * .21; e = max(abs(u - .5), abs(v - .5)) * 2; return -.20 + x + z * .10, .0012 + .004 * max(0, math.sin(u * 7 + 1) * math.sin(v * 5)) + .012 * max(0, e - .82) * abs(math.sin(u * 9 + v * 13)) / .18, z - x * .08
        o = [bl.sheet(f"pp{h}", pap, 48 if h else 8, 40 if h else 6, "cloth", .0006, smooth=60)]
        def br(u, v): a = u * 2 * math.pi; x = (v - .5) * .105; c = 1 - (.0 if v < .5 else .55 * ((v - .5) * 2) ** 3); return -.255 + x, .036 + (.033 + .003 * math.sin(a * 2 + 1)) * c * math.sin(a) * (1 if math.sin(a) > 0 else .92), -.030 + .046 * c * math.cos(a)
        o += [bl.sheet(f"br{h}", rev(br), 48 if h else 12, 30 if h else 5, "leather", .0, smooth=75), bl.cyl(f"bf{h}", (-.3085, .036, -.030), (-.3065, .036, -.030), .034, "leather", n=40 if h else 12, bevel=0)]; o[-1].scale = (1, 1, 1)
        for i, (x, z, r) in enumerate(((-.150, -.045, 0), (-.128, .010, 1))): o.append(bl.lathe(f"eg{i}", [(.0215 * math.sin(t) * (1 + .12 * math.cos(t)), -.029 * math.cos(t)) for t in np.linspace(0, math.pi, 15 if h else 7)], (x, .0215, z), "enamel", n=28 if h else 9, rot=(0, 40 + r * 70, 90), smooth=80))
        o += [bl.box("mb", (.052, .015, .036), (-.205, .010, .060), "leather", .001, rot=(0, 24, 0))]
        o += mug("m1", -.045, .062, h, .6)
        def bk(s): return lambda u, v: (.240 + s * (.004 + u * .108), .052 - .046 * u ** 1.15 + .004 * math.sin(u * 3), (v - .5) * .172)
        o += [bl.sheet(f"ck{s}{h}", bk(s), 20 if h else 5, 12 if h else 1, "leather", .0022, smooth=60) for s in (-1, 1)] + [bl.pipe("sp", [(.240, .050, -.086), (.240, .050, .086)], .0062, "leather", raw=True, n=12 if h else 6)]
        o += [bl.sheet(f"cp{s}{h}", lambda u, v, s=s: (.240 + s * (.003 + u * .100), .0465 - .042 * u ** 1.1, (v - .5) * .160), 16 if h else 4, 8 if h else 1, "cloth", .005, smooth=50) for s in (-1, 1)]
        for s in (-1, 1): o.append(bl.pipe(f"gl{s}", [(.310 + s * .032 + .023 * math.cos(t), .022 + .019 * math.sin(t), .118) for t in np.linspace(0, 2 * math.pi, 25 if h else 9)], .0013, "brass", raw=True, n=6 if h else 3)); o.append(bl.pipe(f"ga{s}", [(.310 + s * .056, .026, .118), (.310 + s * .055, .024, .040), (.310 + s * .052, .004, .010)], .0012, "brass", bend=.02, n=6 if h else 3))
        o.append(bl.pipe("gb", [(.301, .026, .118), (.310, .030, .118), (.319, .026, .118)], .0012, "brass", raw=True, n=6 if h else 3)); o += mug("m2", .060, -.050, h, 2.4); return o
    def g(m):
        x, y, z = m.p.T; mu = (np.hypot(x + .045, z - .062) < .0655) & (x > -.112) | (np.hypot(x - .060, z + .050) < .0655) & (x < .112); r = np.minimum(np.hypot(x + .045, z - .062), np.hypot(x - .060, z + .050)); tea = mu & (r < .0368) & (y < .058) & (y > .050) & (m.n[:, 1] > .6); L = x < -.05
        br = L & ~mu & (np.abs(x + .255) < .056) & (np.abs(z + .030) < .050) & (y > .0045); cutf = br & (x < -.3055); eg = L & ~mu & ~br & (np.minimum(np.hypot(x + .150, z + .045), np.hypot(x + .128, z - .010)) < .034) & (y > .004); mb = L & ~mu & (np.hypot(x + .205, z - .060) < .034) & (y > .0045); pp = L & ~(mu | br | eg | mb)
        c = np.array((.40, .37, .29), F)[None] * (1 + .16 * noise(m.p, 14, 3, 4))[:, None]; row = (z * 1000) % 4.4; col = ((x * 1000 + 400) % 42); txt = pp & (row < 1.9) & (col > 4) & (noise(m.p * np.array((1, .0, .12), F), 420, 6, 2) > -.12); hd = pp & (np.abs(z + .078) < .008) & (np.abs(x + .20) < .09) & (noise(m.p * np.array((1, 0, .05), F), 150, 9, 2) > -.1); c[txt] *= .52; c[hd] = (.07, .065, .06); gr = step(noise(m.p, 16, 33, 3), .1, .28) * pp; c = mix(c, c * np.array((.70, .62, .46), F), gr); m.color = np.where(pp[:, None], c, m.color); m.metal[pp] = 0; m.rough[pp] = .9 - .25 * gr[pp]
        tone(m, br & ~cutf, (.150, .072, .030), .4, 26); tone(m, cutf, (.36, .25, .135), .5, 70); m.rough[br] = .9; tone(m, eg, (.60, .52, .43), .08); m.rough[eg] = .5; tone(m, mb, (.36, .27, .13)); top = mb & (m.n[:, 1] > .6); m.color[top] = np.where((np.hypot(x[top] + .205, z[top] - .06) < .012)[:, None], np.array((.09, .08, .07), F), np.array((.34, .085, .05), F))
        tone(m, mu & ~tea, (.52, .53, .50), .06); rim = mu & (y > .0735); chip = mu & (step(noise(m.p, 60, 14, 3) + step(m.edge, .1, .35) * .2, .30, .33) > .5); m.color[rim] = (.05, .065, .11); m.color[chip & ~tea] = (.06, .045, .035); m.rough[mu] = .25; m.color[tea] = (.055, .022, .008); m.rough[tea] = .08; m.metal[mu] = 0
        R = (x > .118) & ~mu; gl = R & (m.metal > .4); pg = R & ~gl & (y < .0445 - .042 * np.clip((np.abs(x - .240) - .003) / .1, 0, 1) ** 1.1 + .0006) & (np.abs(z) < .0815) & (np.abs(x - .24) < .1045); cv = R & ~gl & ~pg; tone(m, pg, (.50, .45, .34), .1); m.color[pg] *= (.8 + .2 * np.sin(z[pg] * 0 + y[pg] * 6000))[:, None]; tone(m, cv, (.060, .105, .085), .25, 20); bd = cv & (np.abs(np.abs(z) - .072) < .0014) & (np.abs(x - .24) > .012); m.color[bd] = (.34, .25, .10); m.rough[cv] = .75; m.color[gl] = (.42, .32, .17); m.metal[gl] = 1; m.rough[gl] = .3; worn(m, .3, (.26, .20, .13), .8); grime(m, .3, f=22)
    it = pair("snack", mk, .006, g); it.S = 1024; return it
ALL = {f.__name__: f for f in (hangcoat, hamper, snack)}
if __name__ == "__main__": run(__file__, list(ALL), ALL)
