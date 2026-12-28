"""Кадры Cycles -> слои экрана выбора: assets/ui/choose/*.webp, choose.json и пробные сборки в out/choose."""
import os, json, numpy as np, cv2
from PIL import Image
from choose import SIZE, ORDER, FR, X, proj, view, beam
OUT = os.environ.get("OUT", "assets/ui/choose"); Q = int(os.environ.get("Q", 80))
def load(k, n, like=None):
    """like — кадр той же мелкости: у черновиков тёмный кадр крупнее, и для разницы нужен свой, <вид>-dark-<ширина>.png, иначе она набегает по всему полю."""
    p = f"out/choose/raw/{k}-{n}.png"
    if like and os.path.exists(q := f"out/choose/raw/{k}-{n}-{cv2.imread(f'out/choose/raw/{k}-{like}.png').shape[1]}.png"): p = q
    if not os.path.exists(p): return None
    a = cv2.imread(p, cv2.IMREAD_UNCHANGED); a = a[..., 2::-1].astype(np.float32) / (65535 if a.dtype == np.uint16 else 255); w, h = SIZE[k]; return a if a.shape[1] == w else cv2.resize(a, (w, h), interpolation=cv2.INTER_CUBIC).clip(0, 1)
def soft(a, sig):
    """Широкое размытие на уменьшенной картинке: то же на глаз, в десятки раз быстрее."""
    h, w = a.shape[:2]; n = max(1, int(sig / 4)); q = cv2.GaussianBlur(cv2.resize(a, (w // n, h // n), interpolation=cv2.INTER_AREA), (0, 0), sig / n); return cv2.resize(q, (w, h), interpolation=cv2.INTER_LINEAR)
def film(im, k):
    """Плёнка: ореол у яркого, края темнее, зерно. Одинаково для всех слоёв, иначе по краю луча видно шов."""
    h, w = im.shape[:2]; hl = np.clip(im - .62, 0, 1) * np.array([1.25, .72, .42], np.float32); im = im + soft(hl, w * .010) * .8 + soft(hl, w * .035) * .5; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); r = np.hypot((xx / w - .5), (yy / h - .42) * .85); im = im * (1 - .55 * np.clip((r - .30) / .40, 0, 1) ** 1.6)[..., None]
    im = im * (1 - .36 * np.clip((yy / h - .62) / .30, 0, 1) ** 1.3)[..., None]      # низ под титры
    im = im * .97 + np.array([.031, .029, .030], np.float32)      # вуаль плёнки: чёрное не проваливается в дыру
    g = np.random.default_rng(11).normal(0, 1, (h, w)).astype(np.float32); g = cv2.GaussianBlur(g, (0, 0), .9); g /= g.std(); return np.clip(im + (g * .011)[..., None] * (1 - .4 * im.mean(-1, keepdims=True)), 0, 1)
CUT = {2: (None, 224), 5: (216, 411), 1: (383, 622), 3: (601, 790), 4: (779, 1001), 6: (987, None)}      # где слой обязан кончиться: край проснувшегося соседа, точки планшета 1194
def fence(k, i, h, w):
    """Двое могут выбрать соседей: слой одного не заходит на проснувшегося другого, иначе рядом с ним висит его же спящее лицо. Ступни Левка вытянуты под лавку к Ярине, внизу ему можно дальше."""
    f = lambda x: .5 + (x / 1194 - .5) * view("tall")[2] / view(k)[2]; xx = np.arange(w) / w; e = 8 / 1194; one = lambda lo, hi: (np.clip((xx - f(lo)) / e, 0, 1) if lo else 1.) * (np.clip((f(hi) - xx) / e, 0, 1) if hi else 1.) * np.ones(w); m = np.tile(one(*CUT[i]), (h, 1))
    if i == 4: y = proj(k, (0, .42, .5))[1]; q = np.clip((np.arange(h) / h - y) / .02, 0, 1)[:, None]; m = m * (1 - q) + one(CUT[4][0], 1064)[None] * q
    return m.astype(np.float32)
def layer(dark, lit, same, cx, fen):
    """Слой луча: где светлее или темнее тёмного кадра. Отсветы дальше пятой части ширины от лица (cx) гаснут: иначе слой занимает весь кадр и память телефона."""
    d = lit - same; s = dark.shape[1] / 1824; up = np.where(d > 0, d / np.maximum(1 - dark, .02), -d / np.maximum(dark, .02)).max(-1); body = cv2.GaussianBlur(np.abs(d).max(-1), (0, 0), 3.5 * s); a = np.maximum(np.clip(up, 0, 1), np.clip((body - .010) / .040, 0, 1) * np.clip((cv2.GaussianBlur(np.abs(d).max(-1), (0, 0), 1.3 * s) - .006) / .012, 0, 1))      # стекло рядом с головой не тронуто лучом: в слой его не берём, иначе второй луч красит окно
    a = np.clip(a, 0, 1)
    big = soft(np.abs(d).max(-1), 9 * s); keep = np.clip((big - .012) / .030, 0, 1); t = np.clip((np.abs(np.arange(a.shape[1]) / a.shape[1] - cx) - .125) / .080, 0, 1); a = np.clip(a * keep, 0, 1) * (1 - t * t * (3 - 2 * t))[None] * fen; ys, xs = np.where(a > .03); x0, x1, y0, y1 = np.percentile(xs, .02), np.percentile(xs, 99.98), np.percentile(ys, .02), np.percentile(ys, 99.98); m = int(40 * s); h, w = a.shape; x0, y0, x1, y1 = [int(v) for v in (max(0, x0 - m), max(0, y0 - m), min(w, x1 + m), min(h, y1 + m))]
    f = 36 * s; yy, xx = np.mgrid[0:h, 0:w]; e = np.minimum(np.minimum(xx - x0 if x0 > 0 else 1e9, x1 - 1 - xx if x1 < w else 1e9), np.minimum(yy - y0 if y0 > 0 else 1e9, y1 - 1 - yy if y1 < h else 1e9)); t = np.clip(e / f, 0, 1); a = a * t * t * (3 - 2 * t); c = np.where(a[..., None] > .004, (lit - (1 - a[..., None]) * dark) / np.maximum(a[..., None], .004), 0).clip(0, 1); return np.dstack([c, a])[y0:y1, x0:x1], (x0, y0, x1, y1)
u8 = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
COLD = np.array([.70, .92, 1.20], np.float32)
def spot(shape, k, p, rx, ry, dy=0.):
    """Мягкий овал вокруг точки p (метры в плоскости людей): лицо, веки, кисти."""
    h, w = shape[:2]; x, y = proj(k, np.add(p, (0, dy, 0))); W, H = view(k)[2:]; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); r = np.hypot((xx / w - x) * W / rx, (yy / h - y) * H / ry); return np.clip((1.25 - r) / .5, 0, 1)
def calm(im, k, p):
    """Покрасневшие веки: у глаз краснота приводится к тону щёк."""
    e = spot(im.shape, k, p, .062, .024)[..., None]; c = im[spot(im.shape, k, p, .05, .03, -.055) > .9]; m = np.median(c / np.maximum(c.sum(1, keepdims=True), .05), 0); q = im / np.maximum(im.sum(-1, keepdims=True), .05); hot = np.clip((q[..., :1] - m[0]) / .05, 0, 1); return im * (1 - e * hot * .75) + im.sum(-1, keepdims=True) * m * e * hot * .75
REST = {2: (-1.631, .646, .582), 4: (1.022, .617, .601), 6: (1.532, .536, .540)}      # кисть, что лежит на бедре: в холодном луче она живая, как лицо
def cold(dark, lit, skin):
    """Луч второго игрока: тот же свет поверх того же тёмного кадра, только холодный. Фильтром в браузере его не развести: он красит и стекло, и кожу одинаково. Стекло, которое открылось за поднятой головой, и так синее (красного меньше, чем синего): его не трогаем."""
    t = np.clip((lit[..., 0] / np.maximum(lit[..., 2], .02) - .82) / .22, 0, 1) * np.clip((np.abs(lit - dark).max(-1) - .015) / .06, 0, 1); t = cv2.GaussianBlur(t.astype(np.float32), (0, 0), 3)[..., None]; y = lit @ np.array([.30, .59, .11], np.float32); full = (lit * .45 + y[..., None] * .55) * COLD; live = (lit * .80 + y[..., None] * .20) * np.array([.90, .96, 1.12], np.float32); s = (skin * np.clip((lit[..., 0] / np.maximum(lit[..., 2], .02) - 1.25) / .4, 0, 1))[..., None]      # кожа остаётся живой: посиневшее лицо здесь у чужих
    return np.clip(lit * (1 - t) + (full * (1 - s) + live * s) * t, 0, 1)
def over(b, L, r):
    x0, y0, x1, y1 = r; b = b.copy(); c, a = L[..., :3], L[..., 3:]; b[y0:y1, x0:x1] = b[y0:y1, x0:x1] * (1 - a) + np.clip(c, 0, 1) * a; return b
def pack(kinds):
    os.makedirs(OUT, exist_ok=True); J = json.load(open(OUT + "/choose.json")) if os.path.exists(OUT + "/choose.json") else {}; rd = lambda v: [round(float(x), 4) for x in v]
    for k in kinds:
        w, h = SIZE[k]; dark = film(load(k, "dark"), k); u8(dark).save(f"{OUT}/{k}-dark.webp", quality=Q, method=4); L = load(k, "lit"); people = J.get(k, {}).get("people", {}); lay = {}; lay2 = {}; same = {}; real = {}
        if L is not None: u8(film(L, k)).resize((w // 2, h // 2), Image.LANCZOS).save(f"{OUT}/{k}-lit.webp", quality=Q - 6, method=4)
        ex = [0] + [(proj(k, (X[a], 1, .3))[0] + proj(k, (X[b], 1, .3))[0]) / 2 for a, b in zip(ORDER, ORDER[1:])] + [1]
        for j, i in enumerate(ORDER):
            a = load(k, str(i))
            if a is None: continue
            bj = f"out/choose/raw/{k}-{i}.json"; bx = json.load(open(bj)) if os.path.exists(bj) else None
            if bx: q = np.ones((h, w, 1), np.float32); q[int(bx[2] * h) + 3:int(bx[3] * h) - 3, int(bx[0] * w) + (3 if bx[0] else 0):int(bx[1] * w) - (3 if bx[1] < 1 else 0)] = 0; a = a * (1 - q) + load(k, "dark", str(i)) * q
            a = film(a, k); a = calm(a, k, json.load(open(f"{FR}/{i}.json"))["face"]) if i == 1 else a; real[i] = a; z = cv2.imread(f"out/choose/raw/{k}-{i}.png").shape; same.setdefault(z, None); same[z] = film(load(k, "dark", str(i)), k) if same[z] is None else same[z]; p = json.load(open(f"{FR}/{i}.json")); q, r = layer(dark, a, same[z], proj(k, p["face"])[0], fence(k, i, h, w)); lay[i] = (q, r); u8(q).save(f"{OUT}/{k}-{i}.webp", quality=Q, method=4, alpha_quality=80); s_ = np.s_[r[1]:r[3], r[0]:r[2]]; skin = np.maximum.reduce([spot(dark.shape, k, p["face"], .085, .125, -.02), spot(dark.shape, k, p["item"], .10, .10)] + [spot(dark.shape, k, REST[q_], .085, .085) for q_ in (i,) if q_ in REST]); al = q[..., 3:]; c2 = np.where(al > .004, (cold(dark[s_], over(dark, q, r)[s_], skin[s_]) - (1 - al) * dark[s_]) / np.maximum(al, .004), 0).clip(0, 1); lay2[i] = (np.dstack([c2, al]), r); u8(lay2[i][0]).save(f"{OUT}/{k}-{i}-cold.webp", quality=Q, method=4, alpha_quality=80); fx, fy = proj(k, p["face"]); ix, iy = proj(k, p["item"]); W, H = view(k)[2:]; b_ = beam(p); people[str(i)] = dict(rect=rd((r[0] / w, r[1] / h, (r[2] - r[0]) / w, (r[3] - r[1]) / h)), face=rd((fx - .13 / W, fy - .19 / H, .26 / W, .34 / H)), item=rd((ix, iy)), zone=rd((ex[j], .08, ex[j + 1] - ex[j], .72)), cold=True, beam=rd((*proj(k, b_[0]), *proj(k, b_[1]), np.tan(np.radians(b_[2] / 2)) * np.linalg.norm(np.subtract(*b_[:2])) / W)))      # beam: фонарь x, y (может быть за краем), центр пятна x, y, радиус пятна в долях ширины
        J[k] = dict(size=[w, h], people={str(i): people[str(i)] for i in ORDER if str(i) in people}); css = (912, 420) if k == "wide" else (1194, 834); u8(dark).resize(css, Image.LANCZOS).save(f"out/choose/{k}-dark.png")
        for i, (q, r) in lay.items(): u8(over(dark, q, r)).resize(css, Image.LANCZOS).save(f"out/choose/{k}-with-{i}.png"); print(k, i, "расхождение с настоящим кадром", round(float(np.abs(over(dark, q, r) - real[i]).mean()) * 255, 2), "из 255")
        if len(lay) > 1: a, b = (1, 6) if {1, 6} <= set(lay) else list(lay)[:2]; u8(over(over(dark, *lay[a]), *lay2[b])).resize(css, Image.LANCZOS).save(f"out/choose/{k}-two.png")
        print(k, "всего КБ", sum(os.path.getsize(f"{OUT}/{f}") for f in os.listdir(OUT) if f.startswith(k)) // 1024)
    json.dump(J, open(OUT + "/choose.json", "w"), indent=1)
