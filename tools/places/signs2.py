"""Надписи «Лісової» (глава 2): вывески станции и столовой, белый номер, схема подъёмника, меню, часы, правила. Атлас assets/world/places/signs2.png."""
from signs import *
import signs as s1
RECT = {"name": (0, 0, 1024, 232), "canteen": (0, 236, 700, 190), "number": (704, 236, 320, 250), "scheme": (0, 430, 440, 590), "rule": (444, 490, 380, 150), "menu": (444, 644, 260, 376), "clock": (708, 644, 256, 256), "cloth": (828, 490, 192, 150), "tag": (708, 904, 312, 116)}
def uv(n): x, y, w, h = RECT[n]; e = 1.5; return ((x + e) / S, (y + e) / S, (x + w - e) / S, (y + h - e) / S)
def build(root=".", out="assets/world/places/signs2.png"):
    T = text(root); im = np.zeros((S, S, 3), np.float32) + .1; fit = lambda t, q, mx: min(q, q * mx / max(1, width(t, q)))
    def put(n, a): x, y, w, h = RECT[n]; im[y:y + h, x:x + w] = a
    w, h = RECT["name"][2:]; t = T.get("chapter.2", "ЛІСОВА"); k = fit(t, 126, w - 120); put("name", plate(w, h, (.70, .70, .64), (.035, .05, .085), mask(w, h, lambda m: (center(t, w, (h - k) / 2, k, k * .135, gap=.32, wob=.008)(m), ImageDraw.Draw(m).rectangle([26 * 4, 26 * 4, (w - 26) * 4, (h - 26) * 4], outline=255, width=16))), 111, .66))
    w, h = RECT["canteen"][2:]; t = T.get("place.canteen.name", "ЇДАЛЬНЯ"); k = fit(t, 92, w - 90); put("canteen", plate(w, h, (.30, .055, .04), (.78, .72, .56), mask(w, h, center(t, w, (h - k) / 2 + 8, k, k * .16, gap=.28, wob=.008)), 123, .5))
    w, h = RECT["number"][2:]; f = noise(w, h, 60, 131); g = noise(w, h, 7, 132, 3); m = mask(w, h, center(T.get("place.lisova.number", "17"), w, 24, 196, 40, gap=.3)); m = m * (1 - .8 * ss(.72, .9, g * .5 + f * .5)); y, x = np.mgrid[0:h, 0:w]; b = np.array([.060, .050, .042]) * (.7 + .5 * noise(w, h, 260, 133)[..., None]) * (.8 + .3 * ((x * .3 + 12 * f) % 9 < 1.5))[..., None]; put("number", b * (1 - m[..., None]) + np.array([.86, .86, .80]) * m[..., None])
    w, h = RECT["scheme"][2:]
    def sc(m):
        d = ImageDraw.Draw(m); L = lambda p, k=3: d.line([(a * 4, b * 4) for a, b in p], fill=235, width=int(k * 4), joint="curve"); C = lambda x, y, r, k=3: d.ellipse([(x - r) * 4, (y - r) * 4, (x + r) * 4, (y + r) * 4], outline=235, width=int(k * 4))
        t = T.get("place.lisova.scheme", "ПІДЙОМНИК"); q = fit(t, 34, w - 90); center(t, w, 34, q, q * .15)(m); L([(36, 84), (w - 36, 84)], 2)
        L([(70, 330), (70, 120), (330, 120), (330, 330)], 5); L([(70, 120), (120, 160)], 3); L([(330, 120), (280, 160)], 3); [L([(100, y), (300, y)], 2) for y in (230, 262, 294, 326)]; L([(100, 214), (300, 214), (300, 334), (100, 334), (100, 214)], 4); C(200, 128, 14, 4); L([(200, 142), (200, 214)], 2); L([(186, 128), (356, 128), (372, 300)], 2)   # ворота и цепь
        C(372, 322, 24, 4); C(372, 322, 6, 3); [L([(372 + 24 * math.cos(a), 322 + 24 * math.sin(a)), (372 + 31 * math.cos(a), 322 + 31 * math.sin(a))], 3) for a in np.linspace(0, math.tau, 13)[:-1]]
        L([(110, 420), (110, 400), (146, 400), (146, 420), (110, 420)], 4); L([(146, 410), (250, 410), (268, 428), (268, 510)], 9); L([(268, 500), (268, 540)], 18); L([(300, 380), (330, 350)], 2); d.arc([215 * 4, 380 * 4, 330 * 4, 495 * 4], -70, 20, fill=235, width=10)                                    # целая рукоять крупно
        for i, (x, y) in enumerate(((60, 104), (212, 96), (352, 358), (90, 440), (286, 520))): write(m, str(i + 1), x, y, 17, 2.6)
    put("scheme", paper(w, h, mask(w, h, sc), 141, ink=(.02, .035, .10), tone=(.30, .29, .23), damp=.8))
    w, h = RECT["rule"][2:]; L_ = T.get("place.lisova.rule", "СТІЙ!\nВОРОТА ЗАЧИНЕНО").split("\n"); put("rule", plate(w, h, (.62, .55, .20), (.04, .04, .04), mask(w, h, lambda m: [center(l, w, 24 + i * 58, fit(l, 40, w - 50), 5.6)(m) for i, l in enumerate(L_)]), 151, .85))
    w, h = RECT["menu"][2:]; M = T.get("place.canteen.menu", "МЕНЮ\nБОРЩ\nКАША\nХЛІБ\nУЗВАР").split("\n")
    def mn(m):
        center(M[0], w, 36, 34, 5)(m); ImageDraw.Draw(m).line([(26 * 4, 88 * 4), ((w - 26) * 4, 88 * 4)], fill=230, width=9)
        for i, l in enumerate(M[1:]): write(m, l, 34, 116 + i * 54, 25, 3.6, seed=i, wob=.05); write(m, "2" , w - 58, 116 + i * 54, 25, 3.6, seed=i + 9, wob=.05)
        d = ImageDraw.Draw(m); d.line([(30 * 4, 240 * 4), ((w - 26) * 4, 233 * 4)], fill=255, width=15)
    put("menu", paper(w, h, mask(w, h, mn), 161, damp=.7))
    w, h = RECT["clock"][2:]
    def ck(m):
        d = ImageDraw.Draw(m); c = w / 2
        for i in range(60): a = i * math.tau / 60; r0 = 106 if i % 5 else 92; d.line([((c + r0 * math.sin(a)) * 4, (c - r0 * math.cos(a)) * 4), ((c + 114 * math.sin(a)) * 4, (c - 114 * math.cos(a)) * 4)], fill=255, width=26 if i % 5 == 0 else 7)
        for a, r, k in ((3.555 * 30, 58, 34), (33.3 * 6, 92, 20)): a = math.radians(a); d.line([((c - 14 * math.sin(a)) * 4, (c + 14 * math.cos(a)) * 4), ((c + r * math.sin(a)) * 4, (c - r * math.cos(a)) * 4)], fill=255, width=k)
        d.ellipse([(c - 7) * 4, (c - 7) * 4, (c + 7) * 4, (c + 7) * 4], fill=255)
    put("clock", paper(w, h, mask(w, h, ck), 171, ink=(.03, .03, .035), tone=(.74, .71, .60), damp=.3))
    w, h = RECT["cloth"][2:]; y, x = np.mgrid[0:h, 0:w]; a = ((x // 12) % 2).astype(np.float32); b = ((y // 12) % 2).astype(np.float32); c = np.array([.70, .66, .56]) * (1 - .5 * (a + b)[..., None]) + np.array([.42, .07, .055]) * (.5 * (a + b))[..., None]; put("cloth", c * (.72 + .3 * noise(w, h, 70, 181))[..., None])                  # клеёнка в клетку
    w, h = RECT["tag"][2:]; t = T.get("place.lisova.shed", "ІНСТРУМЕНТ"); k = fit(t, 44, w - 50); put("tag", plate(w, h, (.10, .16, .14), (.70, .68, .58), mask(w, h, center(t, w, (h - k) / 2, k, k * .15, wob=.006)), 191, .7))
    os.makedirs(os.path.dirname(out), exist_ok=True); Image.fromarray((np.clip(im, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)).save(out); return out
if __name__ == "__main__": print(build(out="out/signs2.png"))
