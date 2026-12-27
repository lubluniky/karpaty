"""Образец для яркости: ночной ельник и постать, которую должно быть едва видно. python dark.py out.png"""
import sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
W, H = 1824, 1026; rng = np.random.default_rng(5); gy, gx = np.mgrid[0:H, 0:W].astype('f4'); u = gx / W; v = gy / H
def noise(c, s):
    a = np.random.default_rng(s).random((H // c + 2, W // c + 2)); return np.asarray(Image.fromarray((a * 255).astype('u1')).resize((W, H), Image.BICUBIC)).astype('f4') / 255
def fbm(c, s): return sum(.5 ** (i + 1) * noise(max(2, c >> i), s + i) for i in range(5))
g = lambda x, a, s: np.exp(-((x - a) / s) ** 2)
img = .0042 + .0185 * g(u, .52, .30) * g(v, .56, .34); img *= .55 + .9 * fbm(420, 2)
def lay(m, val, a, blur):
    global img; q = np.asarray(m.filter(ImageFilter.GaussianBlur(blur))).astype('f4') / 255 * a; img = img * (1 - q) + val * q
def trunks(n, wmin, wmax, foot, val, a, blur, seed, clear=0):
    r = random.Random(seed); m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    for i in range(n):
        x = (i + r.uniform(.1, .9)) * W / n; w = r.uniform(wmin, wmax); y = foot + r.uniform(-14, 22); l = r.uniform(-14, 14)
        if clear and abs(x - .52 * W) < clear: continue
        pts = [(x + l - w * .33, -5), (x + l + w * .33, -5)] + [(x + l * (1 - k / 14) + w * (.33 + .20 * (k / 14) + (.35 * (k / 14) ** 14)) + r.uniform(-.03, .03) * w, y * k / 14) for k in range(1, 15)] + [(x + l * (1 - k / 14) - w * (.33 + .20 * (k / 14) + (.35 * (k / 14) ** 14)) + r.uniform(-.03, .03) * w, y * k / 14) for k in range(14, 0, -1)]
        d.polygon(pts, fill=255)
        for _ in range(int(9 + w * .5)):
            yy = r.uniform(0, y * .74); s = r.choice((-1, 1)); L = r.uniform(1.2, 4.2) * w ** .8 + 12; px, py = x + l * (1 - yy / y), yy; q = [(px, py)]
            for k in range(5): px += s * L / 5; py += L / 5 * r.uniform(-.05, .55); q.append((px, py))
            d.line(q, fill=255, width=max(1, int(w * .07)))
            for k in range(1, 6):
                for z in range(2): cx, cy = q[k]; d.line([(cx, cy), (cx + s * L * r.uniform(.03, .16), cy + L * r.uniform(.03, .2))], fill=235, width=1)
    lay(m, val, a, blur)
trunks(34, 9, 17, 640, .0125, .45, 2.6, 1); trunks(22, 18, 34, 690, .0072, .72, 1.8, 2, 50)
# постать: стоит ровно, руки вдоль тела чуть длиннее, чем надо
m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m); cx, foot, h = .522 * W, 748, 268; hh = h / 7.6; top = foot - h; P = lambda p: d.polygon([(cx + a * hh, top + b * hh) for a, b in p], fill=255)
d.ellipse([cx - hh * .34, top, cx + hh * .34, top + hh], fill=255); P([(-.18, 1.16), (.18, 1.16), (.42, 1.34), (.74, 1.52), (.86, 1.85), (.95, 3.0), (1.0, 4.2), (.95, 5.0), (.78, 5.0), (.70, 4.0), (.60, 3.1), (.60, 4.5), (.56, 7.6), (.10, 7.6), (0, 5.4), (-.10, 7.6), (-.56, 7.6), (-.60, 4.5), (-.60, 3.1), (-.70, 4.0), (-.78, 5.0), (-.95, 5.0), (-1.0, 4.2), (-.95, 3.0), (-.86, 1.85), (-.74, 1.52), (-.42, 1.34)]); P([(-.17, .8), (.17, .8), (.2, 1.4), (-.2, 1.4)])
lay(m, .0042, .92, 2.4)
gm = np.clip((v - .66) / .16, 0, 1); img = img * (1 - gm * .8) + .0030 * gm * (.4 + 1.2 * fbm(60, 9)); img += .0050 * g(v, .70, .05) * (.3 + fbm(260, 40)) * g(u, .52, .4)
trunks(8, 60, 120, 930, .0012, .97, 1.4, 4, 330)
rgb = np.stack([img * .74, img * .92, img * 1.10], -1); s = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.clip(rgb, 1e-6, 1) ** (1 / 2.4) - .055) * 255
s += (rng.random((H, W, 1)) - .5) * 1.6 # дрожание вместо полос
Image.fromarray(np.clip(s, 0, 255).astype('u1')).save(sys.argv[1])
