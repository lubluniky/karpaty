"""Ночь за окнами вагона и сырое стекло: две картинки numpy. Берёт их choose.py.
   fog()   туман с елями: верх почти ночь, над лавкой светлее, луна просвечивает в одном месте
   wet()   стекло в точках кадра: запотевшие углы, пятно от дыхания, капли и потёки. Цвет и плотность"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
st = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def fb(W, H, cell, seed, oct_=4):
    a = 0; q = .5
    for o in range(oct_): c = max(3, cell >> o); n = np.random.default_rng(seed + o).random((H // c + 2, W // c + 2)); a = a + q * np.asarray(Image.fromarray((n * 255).astype("u1")).resize((W, H), Image.BICUBIC), float) / 255; q /= 2
    return a
def fog(W=3000, H=900):
    """Плоскость 15 на 4,5 м в трёх метрах за бортом; в окна видно строки от .43 до .73."""
    v = np.linspace(0, 1, H)[:, None]; u = np.linspace(0, 1, W)[None]; n = fb(W, H, 420, 5); lo = fb(W, H, 150, 25)
    f = .020 + .125 * st(v + .10 * (n - .5), .46, .75) ** 1.25; f = f * (.45 + 1.10 * n) * (.72 + .55 * lo)
    f = f + .105 * np.exp(-((u - .583) / .032) ** 2 - ((v - .535) / .085) ** 2) * (.35 + 1.3 * lo) + .030 * np.exp(-((u - .583) / .085) ** 2 - ((v - .55) / .16) ** 2)      # луна за туманом, одна
    def spr(n_, h0, h1, dens, val, seed, img, sig):
        r = np.random.RandomState(seed); m = Image.new("L", (W, H), 0); d = ImageDraw.Draw(m)
        for i in range(n_):
            cx = r.uniform(-60, W + 60); h = r.uniform(h0, h1); g = H + 20; top = g - h; wd = h * r.uniform(.11, .17); lean = r.uniform(-.02, .02) * h; d.polygon([(cx - 5, g), (cx + 5, g), (cx + lean + 1, top), (cx + lean - 1, top)], fill=255)
            for j in range(int(h / 10)):
                t = j * 10 / h; y = top + h * t * .95; x = cx + lean * (1 - t); w = wd * t ** .85 * r.uniform(.45, 1.15)
                for sg in (-1, 1): e = w * r.uniform(.55, 1.15); d.polygon([(x, y - 3), (x + sg * e * .55, y + e * .16), (x + sg * e, y + e * r.uniform(.30, .46)), (x + sg * e * .5, y + e * .30 + 4), (x, y + 8)], fill=int(r.uniform(190, 255)))
        a = np.asarray(m.filter(ImageFilter.GaussianBlur(sig)), float) / 255 * dens; return img * (1 - a) + img * val * a
    f = spr(110, 330, 480, .45, .55, 1, f, 6); f = spr(40, 420, 600, .60, .40, 2, f, 3.5); f = spr(11, 560, 800, .80, .22, 3, f, 2.2)
    return np.stack([f * .72, f * .88, f], -1)
X0, X1, Y0, Y1 = -2.5, 2.5, .84, 1.68
def wet(breath=(), px=640):
    """breath: точки (x, y, радиус, сила), где кто-то дышит в стекло или привалился головой."""
    W, H = int((X1 - X0) * px), int((Y1 - Y0) * px); x = np.linspace(X0, X1, W)[None] * np.ones((H, 1)); y = np.linspace(Y1, Y0, H)[:, None] * np.ones((1, W)); n1, n2 = fb(W, H, 170, 61), fb(W, H, 36, 71); r = np.random.RandomState(9)
    side = .50 - np.abs((x / 1.24 + .5) % 1 - .5) * 1.24      # до боковой рамы
    bot, top = y - .885, 1.625 - y; c = .85 * st(-bot + .10 * (n1 - .5), -.17, -.01) + .60 * st(-side + .10 * (n1 - .5), -.13, -.02) + .40 * st(-top + .06 * (n1 - .5), -.09, .0) + .30 * st(n1, .42, .66)
    for bx, by, br, bs in breath: q = np.hypot((x - bx) / br, (y - by) / br / 1.15) + .55 * (n1 - .47); c = np.maximum(c, bs * st(-q, -1.05, -.45))
    c = np.clip(c, 0, 1) * (.72 + .55 * n2); lum = np.ones((H, W)); dark = np.zeros((H, W))
    def blob(cx, cy, a, b, k=1.):
        """Капля: внутри чисто, сверху тёмная, снизу собирает свет: она переворачивает картинку за стеклом."""
        i0, i1, j0, j1 = int(max(0, cy - b * 2 - 2)), int(min(H, cy + b * 2 + 3)), int(max(0, cx - a * 2 - 2)), int(min(W, cx + a * 2 + 3))
        if i1 <= i0 or j1 <= j0: return
        yy, xx = np.mgrid[i0:i1, j0:j1]; d = np.sqrt(((xx - cx) / a) ** 2 + ((yy - cy) / b) ** 2); m = np.clip((1.15 - d) * min(a, b) * .9 + .2, 0, 1); t = (yy - cy) / b; s = (slice(i0, i1), slice(j0, j1)); c[s] = c[s] * (1 - m) + m * (.35 + .50 * np.clip(d, 0, 1) ** 2) * k; lum[s] = lum[s] * (1 - m) + m * np.where(t > .15, 2.3, .12); dark[s] = np.maximum(dark[s], m)
    for i in range(24):      # потёки
        cx = r.uniform(0, W); y0 = r.uniform(.0, .55) * H; ln = r.uniform(.15, .75) * H; w = r.uniform(1.3, 3.0); t = np.arange(int(ln)); wob = np.cumsum(r.normal(0, .16, len(t))) * .8; wob = wob - np.linspace(0, wob[-1], len(t)) * .4
        for k in t[(t + y0).astype(int) < H]:
            j = cx + wob[k]; a, b = int(j - w * 2), int(j + w * 2 + 1); iy = int(y0 + k)
            if a < 0 or b >= W: continue
            q = (np.arange(a, b) - j) / w; m = np.clip(1.4 - np.abs(q), 0, 1); c[iy, a:b] *= 1 - .88 * m; e = np.exp(-((np.abs(q) - 1.35) / .35) ** 2); c[iy, a:b] = np.maximum(c[iy, a:b], .35 * e); lum[iy, a:b] = lum[iy, a:b] * (1 - e) + e * np.where(q > 0, 1.7, .35)
        blob(cx + wob[-1], y0 + ln, w * 1.25, w * 1.9)
        for k in range(r.randint(1, 5)): j = r.randint(0, len(t)); blob(cx + wob[j] + r.normal(0, 1), y0 + j, r.uniform(.8, 1.7), r.uniform(1., 2.2))
    for i in range(5200):
        cx, cy = r.randint(0, W), r.randint(0, H)
        if r.rand() < .12 + 1.1 * c[cy, cx]: a = min(4.2, .75 + r.exponential(.55)); blob(cx, cy, a, a * r.uniform(1., 1.35), .9)
    base = .022 + .060 * st(Y1 - y, .10, .75); base = base * (.75 + .5 * n1); L = base * lum; return np.stack([L * .76, L * .90, L], -1), np.clip(c * .80, 0, .95)
if __name__ == "__main__":
    import sys; a = fog(); w, k = wet([(.98, 1.27, .17, .9)]); s = lambda x: Image.fromarray((np.clip(x * 1.41, 0, 1) ** (1 / 2.2) * 255).astype("u1")); s(a).save(sys.argv[1] + "/fog.png"); H, W = k.shape; b = np.asarray(Image.fromarray((np.clip(a[390:655, 1000:2000], 0, 1) ** .4 * 255).astype("u1")).resize((W, H)), float) / 255; s(w * k[..., None] + b ** 2.5 * (1 - k[..., None])).save(sys.argv[1] + "/wet.png")
