"""Надписи на станциях: свой шрифт из мазков кистью, краска, сколы и ржавчина. Тексты — data/i18n/uk (ключи place.*).
Один атлас на все постройки главы: assets/world/places/signs.png (на диске KTX2). Прямоугольники — RECT, доли атласа, v сверху вниз."""
import json, os, math, random, numpy as np
from PIL import Image, ImageDraw, ImageFilter
S = 1024
# имя: (x, y, w, h) в пикселях
RECT = {"name": (0, 0, 1024, 232), "accepted": (0, 236, 640, 150), "timetable": (0, 392, 440, 600), "clock": (448, 392, 256, 256), "note": (708, 392, 150, 190), "book": (448, 652, 330, 230), "calendar": (782, 652, 170, 230), "warn": (644, 236, 376, 150), "door": (448, 886, 330, 134), "photo": (862, 392, 150, 190)}
def uv(n): x, y, w, h = RECT[n]; e = 1.5; return ((x + e) / S, (y + e) / S, (x + w - e) / S, (y + h - e) / S)
def A(cx, cy, rx, ry, a, b, n=14): return [(cx + rx * math.cos(math.radians(a + (b - a) * i / n)), cy + ry * math.sin(math.radians(a + (b - a) * i / n))) for i in range(n + 1)]
O = A(.32, .5, .32, .5, 0, 360, 28); BOWL = lambda y0, y1, w=.55: [(0, y0), (w * .5, y0)] + A(w * .5, (y0 + y1) / 2, w * .5, (y1 - y0) / 2, -90, 90) + [(0, y1)]
F = {  # ширина, мазки; y вниз, 0 верх, 1 низ
 "А": (.64, [[(0, 1), (.32, 0), (.64, 1)], [(.12, .66), (.52, .66)]]), "Б": (.56, [[(.5, 0), (0, 0), (0, 1)], BOWL(.45, 1)]), "В": (.56, [[(0, 0), (0, 1)], BOWL(0, .47, .5), BOWL(.47, 1)]),
 "Г": (.48, [[(0, 1), (0, 0), (.48, 0)]]), "Ґ": (.5, [[(0, 1), (0, 0), (.46, 0), (.46, -.14)]]), "Д": (.7, [[(0, 1.14), (0, .97), (.7, .97), (.7, 1.14)], [(.1, .97), (.24, 0), (.6, 0), (.6, .97)]]),
 "Е": (.48, [[(.48, 0), (0, 0), (0, 1), (.48, 1)], [(0, .48), (.4, .48)]]), "Є": (.58, [A(.32, .5, .32, .5, -40, -320, 24), [(0, .5), (.42, .5)]]), "Ж": (.8, [[(.4, 0), (.4, 1)], [(0, 0), (.37, .48), (0, 1)], [(.8, 0), (.43, .48), (.8, 1)]]),
 "З": (.52, [A(.26, .24, .25, .24, -150, 90) + A(.26, .74, .27, .26, -90, 150)]), "И": (.6, [[(0, 0), (0, 1), (.6, 0), (.6, 1)]]), "І": (.06, [[(.03, 0), (.03, 1)]]), "Ї": (.24, [[(.12, 0), (.12, 1)], [(0, -.17), (.01, -.17)], [(.23, -.17), (.24, -.17)]]),
 "Й": (.6, [[(0, 0), (0, 1), (.6, 0), (.6, 1)], A(.3, -.22, .14, .1, 170, 10)]), "К": (.56, [[(0, 0), (0, 1)], [(.54, 0), (.02, .52), (.56, 1)]]), "Л": (.6, [[(0, 1), (.1, .9), (.2, 0), (.6, 0), (.6, 1)]]), "М": (.74, [[(0, 1), (.04, 0), (.37, .7), (.7, 0), (.74, 1)]]),
 "Н": (.58, [[(0, 0), (0, 1)], [(.58, 0), (.58, 1)], [(0, .48), (.58, .48)]]), "О": (.64, [O]), "П": (.58, [[(0, 1), (0, 0), (.58, 0), (.58, 1)]]), "Р": (.52, [[(0, 0), (0, 1)], BOWL(0, .54, .52)]), "С": (.58, [A(.32, .5, .32, .5, -45, -315, 24)]),
 "Т": (.58, [[(0, 0), (.58, 0)], [(.29, 0), (.29, 1)]]), "У": (.58, [[(0, 0), (.3, .6)], [(.58, 0), (.22, .92), (.06, 1)]]), "Ф": (.76, [[(.38, -.05), (.38, 1.05)], A(.38, .47, .38, .3, 0, 360, 24)]), "Х": (.58, [[(0, 0), (.58, 1)], [(.58, 0), (0, 1)]]),
 "Ц": (.64, [[(0, 0), (0, .97), (.64, .97), (.64, 1.14)], [(.55, 0), (.55, .97)]]), "Ч": (.54, [[(0, 0), (0, .4), (.1, .55), (.54, .5)], [(.54, 0), (.54, 1)]]), "Ш": (.78, [[(0, 0), (0, 1), (.78, 1), (.78, 0)], [(.39, 0), (.39, 1)]]), "Щ": (.86, [[(0, 0), (0, .97), (.86, .97), (.86, 1.14)], [(.39, 0), (.39, .97)], [(.77, 0), (.77, .97)]]),
 "Ь": (.52, [[(0, 0), (0, 1)], BOWL(.46, 1, .52)]), "Ю": (.88, [[(0, 0), (0, 1)], [(0, .5), (.28, .5)], A(.58, .5, .3, .5, 0, 360, 28)]), "Я": (.54, [[(.54, 1), (.54, 0)], [(.54, .54), (.26, .54)] + A(.26, .27, .26, .27, 90, 270) + [(.54, 0)], [(.3, .54), (0, 1)]]),
 "0": (.52, [A(.26, .5, .26, .5, 0, 360, 24)]), "1": (.24, [[(0, .2), (.22, 0), (.22, 1)]]), "2": (.52, [A(.26, .27, .25, .27, -170, 30) + [(0, 1), (.52, 1)]]), "3": (.52, [A(.25, .24, .24, .24, -160, 90) + A(.25, .74, .27, .26, -90, 160)]), "4": (.56, [[(.42, 1), (.42, 0), (0, .7), (.56, .7)]]),
 "5": (.52, [[(.48, 0), (.08, 0), (.04, .45)] + A(.24, .68, .28, .32, -110, 150)]), "6": (.52, [[(.4, 0), (.05, .55)], A(.26, .69, .25, .31, 0, 360, 20)]), "7": (.5, [[(0, 0), (.5, 0), (.16, 1)]]), "8": (.52, [A(.26, .25, .22, .25, 0, 360, 20), A(.26, .75, .26, .25, 0, 360, 20)]), "9": (.52, [A(.26, .31, .25, .31, 0, 360, 20), [(.5, .4), (.14, 1)]]),
 ":": (.04, [[(.02, .3), (.03, .3)], [(.02, .75), (.03, .75)]]), ".": (.04, [[(.02, .98), (.03, .98)]]), ",": (.08, [[(.06, .95), (.0, 1.16)]]), "-": (.3, [[(0, .52), (.3, .52)]]), "–": (.5, [[(0, .52), (.5, .52)]]), "—": (.5, [[(0, .52), (.5, .52)]]), "'": (.04, [[(.03, -.03), (.0, .18)]]), "’": (.04, [[(.03, -.03), (.0, .18)]]), "!": (.04, [[(.02, 0), (.02, .7)], [(.02, .98), (.03, .98)]]), "?": (.48, [A(.24, .25, .23, .25, -170, 60) + [(.24, .74)], [(.24, .98), (.25, .98)]]), "«": (.34, [[(.16, .35), (0, .55), (.16, .75)], [(.34, .35), (.18, .55), (.34, .75)]]), "»": (.34, [[(0, .35), (.16, .55), (0, .75)], [(.18, .35), (.34, .55), (.18, .75)]]), "№": (.8, [[(0, 1), (0, 0), (.44, 1), (.44, 0)], A(.68, .4, .12, .17, 0, 360, 14), [(.56, .72), (.8, .72)]]), "/": (.4, [[(.4, 0), (0, 1)]]),
}
def width(t, h, gap=.2): return sum((F[c][0] + gap if c in F else .42) * h for c in t.upper()) - gap * h
def write(m, t, x, y, h, w, gap=.2, wob=.0, seed=1):
    """Текст мазками в маску m (4 крат. увеличение). w — толщина кисти, wob — дрожь руки."""
    d = ImageDraw.Draw(m); r = random.Random(seed)
    for c in t.upper():
        if c not in F: x += .42 * h; continue
        W, st = F[c]
        for s in st:
            j = (r.uniform(-1, 1) * wob * h, r.uniform(-1, 1) * wob * h); P = [((x + p[0] * h + j[0]) * 4, (y + p[1] * h + j[1]) * 4) for p in s]; k = w * 4 * (1 + r.uniform(-.08, .08)); d.line(P, fill=255, width=max(1, round(k)), joint="curve")
            for q in (P[0], P[-1]): d.ellipse([q[0] - k / 2, q[1] - k / 2, q[0] + k / 2, q[1] + k / 2], fill=255)
        x += (W + gap) * h
    return x
def noise(w, h, f, seed, o=5):
    r = np.random.RandomState(seed); a = np.zeros((h, w), np.float32); k = 1.; s = 0
    for i in range(o): n = max(2, int(w / f * 2 ** i)), max(2, int(h / f * 2 ** i)); a += k * np.asarray(Image.fromarray(r.rand(n[1], n[0]).astype(np.float32)).resize((w, h), Image.BICUBIC)); s += k; k *= .55
    a /= s; return (a - a.min()) / (a.max() - a.min())
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mask(w, h, fn): m = Image.new("L", (w * 4, h * 4), 0); fn(m); return np.asarray(m.resize((w, h), Image.LANCZOS), np.float32) / 255
def edge(w, h): y, x = np.mgrid[0:h, 0:w]; return np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)).astype(np.float32)
def center(t, w, y, h, b, **k): return lambda m: write(m, t, (w - width(t, h, k.get("gap", .2))) / 2, y, h, b, **k)
def plate(w, h, bg, ink, m, seed, rust=.5, bolts=True):
    """Крашеная жесть: фон, буквы, сколы до ржавчины у краёв и болтов, потёки вниз."""
    n, f, e = noise(w, h, 90, seed), noise(w, h, 14, seed + 1, 4), edge(w, h); c = np.array(bg, np.float32) * (.80 + .28 * noise(w, h, 200, seed + 2)[..., None]); c = c * (1 - m[..., None]) + np.array(ink, np.float32) * m[..., None] * (.8 + .3 * f[..., None])
    p = [(14, 14), (w - 14, 14), (14, h - 14), (w - 14, h - 14)] if bolts else []; near = np.exp(-e / 9); y, x = np.mgrid[0:h, 0:w]
    for q in p: near = near + 1.1 * np.exp(-(np.hypot(x - q[0], y - q[1]) / 17) ** 2)
    r = ss(1.02 - rust * .28, 1.10 - rust * .28, n * .62 + f * .3 + near * .42); drip = np.zeros_like(r); k = r.copy()
    for i in range(h): k[i] = np.maximum(r[i], k[i - 1] * .985 if i else 0)
    drip = ss(.2, 1, k) * (.25 + .5 * noise(w, h, 5, seed + 3, 2)) * ss(.3, .7, noise(w, h, 22, seed + 4, 2)); ru = np.stack([.27 + .22 * f, .125 + .11 * f, .06 + .05 * f], -1)
    c = c * (1 - drip[..., None] * .55) + ru * drip[..., None] * .55; c = c * (1 - r[..., None]) + ru * r[..., None]
    for q in p: d = np.hypot(x - q[0], y - q[1]); b = (d < 5.5)[..., None]; c = np.where(b, ru * (1.25 - .1 * (d[..., None])), c)
    return c * (.72 + .28 * ss(0, 26, e + 10 * n))[..., None]
def paper(w, h, m, seed, ink=(.07, .07, .10), tone=(.70, .62, .46), damp=.6):
    n, f, e = noise(w, h, 120, seed), noise(w, h, 9, seed + 1, 3), edge(w, h); s = ss(.45, .75, n); c = np.array(tone, np.float32) * (.88 + .16 * f[..., None]) * (1 - .42 * damp * s[..., None]); ring = np.exp(-((n - .6) / .018) ** 2); c *= 1 - .32 * ring[..., None]; i = m * (1 - .75 * ss(.5, .8, n) * damp) * (.65 + .5 * f)
    c = c * (1 - np.clip(i, 0, 1)[..., None]) + np.array(ink, np.float32) * np.clip(i, 0, 1)[..., None]; c *= (.62 + .38 * ss(0, 14, e + 6 * f))[..., None]; return c
def scrawl(m, x, y, w, h, lines, seed):
    """Почерк, который не прочесть: полный текст показывает интерфейс."""
    r = random.Random(seed); d = ImageDraw.Draw(m)
    for l in range(lines):
        cx, cy = x, y + h * l; end = x + w * (r.uniform(.55, 1) if l < lines - 1 else .4)
        while cx < end:
            L = r.uniform(12, 38); P = [((cx + i * 1.6) * 4, (cy + math.sin(i * 1.9 + r.random()) * h * .16 - (h * .3 if r.random() < .1 else 0)) * 4) for i in range(int(L / 1.6))]
            if len(P) > 1: d.line(P, fill=210, width=5, joint="curve")
            cx += L + 6
def text(root):
    t = {}
    for f in ("story.json",): p = f"{root}/data/i18n/uk/{f}"; t.update(json.load(open(p)) if os.path.exists(p) else {})
    return t
def build(root=".", out="assets/world/places/signs.png"):
    T = text(root); im = np.zeros((S, S, 3), np.float32) + .1
    def put(n, a): x, y, w, h = RECT[n]; im[y:y + h, x:x + w] = a
    w, h = RECT["name"][2:]; t = T.get("place.platform.name", "НА ВИМОГУ"); k = min(118, 118 * (w - 110) / width(t, 118)); m = mask(w, h, lambda m: (center(t, w, (h - k) / 2, k, k * .135, wob=.008)(m), ImageDraw.Draw(m).rectangle([26 * 4, 26 * 4, (w - 26) * 4, (h - 26) * 4], outline=255, width=16))); put("name", plate(w, h, (.70, .70, .64), (.035, .05, .085), m, 11, .62))
    w, h = RECT["accepted"][2:]; t = T.get("place.platform.sign", "ВИМОГУ ПРИЙНЯТО"); k = min(58, 58 * (w - 70) / width(t, 58)); put("accepted", plate(w, h, (.055, .10, .16), (.72, .70, .62), mask(w, h, center(t, w, (h - k) / 2, k, k * .15, wob=.006)), 23, .45))
    w, h = RECT["warn"][2:]; L = T.get("place.platform.warn", "ПО КОЛІЇ\nНЕ ХОДИТИ").split("\n"); put("warn", plate(w, h, (.62, .55, .20), (.04, .04, .04), mask(w, h, lambda m: [center(l, w, 26 + i * 54, 36, 5.6)(m) for i, l in enumerate(L)]), 31, .8))
    w, h = RECT["timetable"][2:]; K = "place.platform.timetable."; fit = lambda t, q, mx: min(q, q * mx / max(1, width(t, q)))
    def tt(m):
        d = ImageDraw.Draw(m); ti = T.get(K + "title", "РОЗКЛАД"); q = fit(ti, 42, w - 80); center(ti, w, 40 + (42 - q) / 2, q, q * .15)(m); d.line([(30 * 4, 104 * 4), ((w - 30) * 4, 104 * 4)], fill=230, width=10); col = (34, 128, 232)
        for i, l in enumerate([T.get(K + "head", "")] + [T.get(K + str(j), "") for j in range(1, 6)]):
            y = 122 + i * 66; C = l.split("\t")
            for c, x, x1 in zip(C, col, (122, 224, w - 30)): q = fit(c, 15 if i == 0 else 25, x1 - x); write(m, c, x, y + (25 - q) / 2 + 6, q, 2.2 if i == 0 else 3.4, seed=i, wob=.006)
            d.line([(30 * 4, (y + 48) * 4), ((w - 30) * 4, (y + 48) * 4)], fill=110, width=4)
        t = T.get(K + "foot", ""); q = fit(t, 24, w - 70); write(m, t, 40, 540, q, 2.6, seed=77, wob=.05)
    put("timetable", paper(w, h, mask(w, h, tt), 41, damp=.75))
    w, h = RECT["clock"][2:]
    def ck(m):
        d = ImageDraw.Draw(m); c = w / 2
        for i in range(60): a = i * math.tau / 60; r0 = 104 if i % 5 else 94; d.line([((c + r0 * math.sin(a)) * 4, (c - r0 * math.cos(a)) * 4), ((c + 112 * math.sin(a)) * 4, (c - 112 * math.cos(a)) * 4)], fill=255, width=20 if i % 5 == 0 else 7)
        for i in range(1, 13): a = i * math.tau / 12; s = str(i); q = 23; write(m, s, c + 75 * math.sin(a) - width(s, q) / 2, c - 75 * math.cos(a) - q / 2, q, 3.6)
    put("clock", paper(w, h, mask(w, h, ck), 53, ink=(.03, .03, .035), tone=(.74, .71, .60), damp=.35))
    w, h = RECT["door"][2:]; t = T.get("place.hut.door", "ВІДЧИНЯЮ ТІЛЬКИ ДВОМ").split(" "); L = [t[0], " ".join(t[1:])]; put("door", paper(w, h, mask(w, h, lambda m: [write(m, l, 22 + i * 26, 26 + i * 50, 32, 4.4, seed=5 + i, wob=.035) for i, l in enumerate(L)]), 57, tone=(.42, .32, .20), ink=(.03, .03, .03), damp=.5))
    w, h = RECT["note"][2:]; put("note", paper(w, h, mask(w, h, lambda m: scrawl(m, 14, 34, w - 28, 24, 5, 3)), 61, ink=(.07, .08, .22), tone=(.76, .72, .60)))
    w, h = RECT["book"][2:]
    def bk(m): scrawl(m, 16, 26, w / 2 - 34, 21, 9, 5); scrawl(m, w / 2 + 18, 26, w / 2 - 34, 21, 5, 9)
    b = paper(w, h, mask(w, h, bk), 71, ink=(.07, .08, .22), tone=(.74, .69, .55), damp=.4); y, x = np.mgrid[0:h, 0:w]; ln = ((y - 32) % 21 < 1) & (y > 26); b[ln] *= np.array([.86, .9, .97]); b *= (1 - .6 * np.exp(-np.abs(x - w / 2) / 9))[..., None]; put("book", b)
    w, h = RECT["calendar"][2:]; put("calendar", paper(w, h, mask(w, h, lambda m: (center(T.get("place.hut.calendar", "27"), w, 74, 84, 12)(m), center(T.get("place.hut.month", "ГРУДЕНЬ"), w, 28, 17, 2.6)(m))), 83, ink=(.30, .04, .03), damp=.5))
    # фото: двое, одно лицо стёрто
    w, h = RECT["photo"][2:]; y, x = np.mgrid[0:h, 0:w].astype(np.float32); g = .42 + .18 * (y / h) + .10 * noise(w, h, 40, 91); 
    for cx, r, k in ((52, 17, .62), (98, 16, .6)): g = np.where(np.hypot(x - cx, (y - 66) * .85) < r, k, g); g = np.where((np.abs(x - cx) < 24 - np.clip(98 - y, 0, 14)) & (y > 84), .16, g); g = np.where((np.hypot(x - cx, (y - 54) * 1.1) < r + 2) & (y < 58), .10, g)
    g = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)), np.float32) / 255; s = np.exp(-(np.hypot(x - 98, y - 66) / 19) ** 4) * (.65 + .5 * noise(w, h, 6, 92, 2)); g = g * (1 - np.clip(s, 0, 1)) + .74 * np.clip(s, 0, 1); p = g[..., None] * np.array([.92, .80, .62]); p[edge(w, h) < 9] = (.66, .60, .48); put("photo", p * (.7 + .3 * noise(w, h, 60, 93))[..., None])
    os.makedirs(os.path.dirname(out), exist_ok=True); Image.fromarray((np.clip(im, 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)).save(out); return out
if __name__ == "__main__": print(build(out="out/signs.png"))
