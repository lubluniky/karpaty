"""Атлас леса из сканов Poly Haven (CC0). python atlas.py <папка с исходниками> <куда класть webp>
Каждый слой 1024²: <имя>_c.webp — цвет, <имя>_n.webp — R,G нормаль (gl), B высота у твёрдых слоёв и вырез у листвы.
Исходники: fir_tree_01, fern_02, moss_01, grass_medium_01, shrub_sorrel_01, periwinkle_plant, mossy_rock, moss_wood."""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
S, SRC, OUT = 1024, sys.argv[1] + '/', sys.argv[2] + '/'
L = lambda n, m='RGB': Image.open(SRC + n).convert(m)
def gray(n, size=None):
    a = np.asarray(Image.open(SRC + n)); a = a[..., 0] if a.ndim == 3 else a; a = a.astype(np.float32); a = a / (65535. if a.max() > 255 else 255.)
    return np.asarray(Image.fromarray(a).resize(size, Image.LANCZOS)) if size else a
def save(name, c, n, b):
    Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).save(OUT + name + '_c.webp', quality=88, method=6)
    Image.fromarray(np.dstack([np.clip(n[..., 0], 0, 255), np.clip(n[..., 1], 0, 255), np.clip(b * 255, 0, 255)]).astype(np.uint8)).save(OUT + name + '_n.webp', quality=88, method=6)
def norm01(h): lo, hi = np.percentile(h, 1), np.percentile(h, 99); return np.clip((h - lo) / (hi - lo), 0, 1)
def solid(name, diff, nor, disp, ao, gain=1.0):
    d = np.asarray(L(diff), np.float32); a = gray(ao)[..., None]; save(name, d * (0.35 + 0.65 * a) * gain, np.asarray(L(nor), np.float32), norm01(gray(disp)))

class Sprite:
    """Вырезка с альфой и нормалью, опорная точка внизу посередине."""
    def __init__(s, rgb, a, nor, box, foot=None):
        x0, y0, x1, y1 = box; s.c = rgb.crop(box); s.a = a.crop(box); s.n = nor.crop(box); s.w, s.h = x1 - x0, y1 - y0
        al = np.asarray(s.a); row = al[int(s.h * .93):].max(0); xs = np.nonzero(row > 90)[0]; s.foot = foot if foot is not None else (float(xs.mean()) if len(xs) else s.w / 2)
class Layer:
    def __init__(s, w, h): s.c = Image.new('RGB', (w, h)); s.a = Image.new('L', (w, h)); s.n = Image.new('RGB', (w, h), (128, 128, 255)); s.w, s.h = w, h; s.box = None
    def put(s, p, x, y, size, ang, light=1., flip=False, squash=1.):
        """ang: куда растёт кончик, 0 — вверх, по часовой; size — длина в точках."""
        k = size / p.h; ca, sa = math.cos(ang), math.sin(ang); kx = k * squash * (-1 if flip else 1)
        # холст → вырезка
        m = (ca / kx, sa / kx, p.foot - (x * ca + y * sa) / kx, -sa / k, ca / k, p.h - (-x * sa + y * ca) / k)
        t = lambda im: im.transform((s.w, s.h), Image.AFFINE, m, Image.BICUBIC)
        lod = max(1., 1 / k); f = (lambda im: im.filter(ImageFilter.GaussianBlur((lod - 1) * .38))) if lod > 1.4 else (lambda im: im)
        a = t(f(p.a)); a = a.point(lambda v: 255 if v > 150 else (v if v > 60 else 0)); c = t(f(p.c)); n = np.asarray(t(f(p.n)), np.float32) / 127.5 - 1
        if flip: n[..., 0] *= -1
        nx = n[..., 0] * ca + n[..., 1] * sa; ny = -n[..., 0] * sa + n[..., 1] * ca  # gl: y вверх, поворот по часовой
        n = Image.fromarray(np.clip(np.dstack([nx, ny, n[..., 2]]) * 127.5 + 127.5, 0, 255).astype(np.uint8))
        if s.box: m = Image.new('L', (s.w, s.h)); m.paste(a.crop(s.box), s.box); a = m
        s.c.paste(c.point(lambda v: int(min(255, v * light))), (0, 0), a); s.n.paste(n, (0, 0), a); s.a.paste(255, (0, 0), a)
    def stem(s, pts, w0, w1, col):
        for im, c in ((s.c, col), (s.a, 255), (s.n, (128, 128, 255))):
            d = ImageDraw.Draw(im)
            for i in range(1, len(pts)): d.line([pts[i - 1], pts[i]], fill=c, width=max(1, round(w0 + (w1 - w0) * i / len(pts))))
def bleed(c, a):
    """Цвет листвы затекает в пустоту, чтобы на мипах не было каймы."""
    m = a > 40; i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); return c[i[0], i[1]]
def leaf(name, lay): a = np.asarray(lay.a); save(name, bleed(np.asarray(lay.c), a), bleed(np.asarray(lay.n), a).astype(np.float32), a / 255.)
def cut(rgb, a, nor, lo=0, minarea=900, mask=None):
    al = np.asarray(a).copy(); al[:, :lo] = 0
    if mask is not None: al[~mask] = 0
    lab, n = nd.label(nd.binary_dilation(al > 90, iterations=2)); out = []
    for i, sl in enumerate(nd.find_objects(lab)):
        if (lab[sl] == i + 1).sum() < minarea: continue
        y, x = sl; aa = np.where(lab == i + 1, al, 0).astype(np.uint8); out.append((x.start, y.start, x.stop, y.stop, Image.fromarray(aa)))
    return out

random.seed(33); R = random.random
def spruce():
    rgb, a, nor = L('fir_tree_01_twig_diff_2k.png'), Image.fromarray((gray('fir_tree_01_twig_alpha_2k.png') * 255).astype(np.uint8)), L('fir_tree_01_twig_nor_gl_2k.png')
    mask = np.ones((2048, 2048), bool); mask[1650:] = False
    tw = [Sprite(rgb, m, nor, (x0, y0, x1, y1)) for x0, y0, x1, y1, m in cut(rgb, a, nor, 420, 4000, mask)]
    big = [t for t in tw if t.h > 480]; small = [t for t in tw if t.h <= 480]; tall = [t for t in small if t.h > 230] or small
    print('веточек', len(tw), [(t.w, t.h) for t in tw])
    long = [t for t in tw if t.h > 330] or big; W = Layer(S, S)
    # слева: лапа сверху, комель внизу (y=1023), кончик вверху. Веточки стоят врозь: между ними просветы, край рваный
    cx = lambda f: 256 + 20 * math.sin(f * 4.2)
    for deep in (1, 0):
        n = 8 if deep else 13
        for i in range(n):
            for sd in (-1, 1):
                f = .05 + .88 * (i + (.5 if sd > 0 else 0) + (R() - .5) * .5) / n; y = 1016 - f * 990; ln = min(252, (285 * math.sin(math.pi * min(1, .26 + f * .66)) ** .8 * (1 - f * .42) + 26) * (.62 + .55 * R())) * (.8 if deep else 1)
                an = sd * (1.12 - .52 * f + (R() - .5) * .5); W.put(random.choice(long if ln > 120 else tall), cx(f), y, ln / max(.72, abs(math.sin(an))) ** .4, an, (.42 if deep else .74 + .44 * R()), R() < .5, .86)
    W.stem([(cx(f / 40), 1022 - f / 40 * 975) for f in range(41)], 11, 3, (62, 47, 36))
    for i in range(9): f = .12 + .8 * i / 9; W.put(random.choice(tall), cx(f), 1016 - f * 975, 80 + 50 * R(), (R() - .5) * 1.1, .8 + .35 * R(), R() < .5, .75)
    W.put(long[0], cx(.93), 1016 - .88 * 990, 128, .06, 1.1)
    # справа: та же лапа сбоку, стебель по левому краю, плети свисают вправо (вниз в мире) гребёнкой, каждая своей длины
    H = Layer(S, S)
    for deep in (1, 0):
        n = 12 if deep else 19
        for i in range(n):
            f = .02 + .95 * (i + R() * .8) / n; y = 1016 - f * 990; full = (455 * math.sin(math.pi * min(1, .34 + f * .55)) ** .9 * (1 - f * .4) + 26) * (.28 + .72 * R() ** .8) * (.75 if deep else 1); x = 535.; an = 1.57 - .3 - .3 * f + (R() - .5) * .35; m = max(1, round(full / 95)); seg = full / m
            for k in range(m):
                q = 1 - .45 * k / m; H.put(random.choice(tall), x, y, min(180, seg * 1.5) * (.75 + .25 * q), an + (R() - .5) * .2, (.38 if deep else .7 + .44 * R()), R() < .5, .5 * q + .12)
                if k and R() < .4: H.put(random.choice(tall), x, y, seg * .8, an + (.7 if R() < .5 else -.7), .7, R() < .5, .5)
                x += math.sin(an) * seg; y -= math.cos(an) * seg; an += (1.62 - an) * .4 + (R() - .5) * .12
    H.stem([(534 + 3 * math.sin(f), 1022 - f / 20 * 985) for f in range(21)], 11, 3, (58, 44, 34))
    box = (512, 0, 1024, 1024); W.a.paste(0, box); W.c.paste(H.c.crop(box), box); W.a.paste(H.a.crop(box), box); W.n.paste(H.n.crop(box), box)
    leaf('bough', W)

def under():
    W = Layer(S, S)
    # папоротник: 4 вайи, 0..512 × 0..512
    rgb, a, nor = L('fern_02_diff_1k.png'), Image.fromarray((gray('fern_02_alpha_1k.png') * 255).astype(np.uint8)), L('fern_02_nor_gl_1k.png'); al = np.asarray(a).copy(); al[960:, 740:] = 0
    fr = sorted(cut(rgb, Image.fromarray(al), nor, 0, 6000), key=lambda q: q[0]); print('вай', len(fr), [q[:4] for q in fr])
    for i, q in enumerate(fr[:4]): W.put(Sprite(rgb, q[4], nor, q[:4]), 64 + i * 128, 508, 500, 0, 1., False, min(1., 118 / ((q[2] - q[0]) * 500 / (q[3] - q[1]))))
    W.box = (514, 2, 1022, 254)
    # трава: 5 пучков, 512..1024 × 0..256
    rgb, a, nor = L('grass_medium_01_diff_1k.png'), Image.fromarray((gray('grass_medium_01_alpha_1k.png') * 255).astype(np.uint8)), L('grass_medium_01_nor_gl_1k.png'); al = np.asarray(a).copy(); al[:752] = 0; al[:, 610:640] = 0
    gr = [q for q in cut(rgb, Image.fromarray(al), nor, 0, 1200) if q[3] - q[1] > 90]; gr.sort(key=lambda q: -(q[2] - q[0])); print('пучков', [q[:4] for q in gr])
    for i in range(2):
        for k in range(7):
            q = gr[(i + k) % len(gr)]; sp = Sprite(rgb, q[4], nor, q[:4], (q[2] - q[0]) / 2); W.put(sp, 640 + i * 256 + (R() - .5) * 90, 254, 150 + 85 * R(), (R() - .5) * .35, .6 + .5 * R(), R() < .5, .62)
    W.box = (514, 258, 766, 511)
    # мох веточками: 512..768 × 256..512
    rgb, a, nor = L('moss_01_diff_1k.png'), Image.fromarray((gray('moss_01_alpha_1k.png') * 255).astype(np.uint8)), L('moss_01_nor_gl_1k.png'); mo = [Sprite(rgb, q[4], nor, q[:4]) for q in cut(rgb, a, nor, 0, 1500)]
    for k in range(46): W.put(random.choice(mo), 530 + 220 * R(), 511, 95 + 120 * R() * (1 - k / 60), (R() - .5) * .7, .5 + .012 * k, R() < .5)
    W.box = (770, 258, 1022, 511)
    # чорничник: веточки с мелкими листьями, 768..1024 × 256..512
    rgb, a, nor = L('periwinkle_plant_diff_1k.png'), Image.fromarray((gray('periwinkle_plant_opacity_1k.png') * 255).astype(np.uint8)), L('periwinkle_plant_nor_gl_1k.png')
    lv = Sprite(rgb.rotate(-62, expand=True, resample=Image.BICUBIC), a.rotate(-62, expand=True, resample=Image.BICUBIC), nor.rotate(-62, expand=True, resample=Image.BICUBIC), (0, 0, 1, 1)) if False else None
    A = np.asarray(a); q = [q for q in cut(rgb, a, nor, 120, 5000) if q[1] > 780 and q[0] > 300]; print('листья', [z[:4] for z in q]); best = max(q, key=lambda z: z[2]); bx = best[:4]; ang = 57
    e = [im.crop(bx).rotate(ang, expand=True, resample=Image.BICUBIC) for im in (rgb, best[4], nor)]; bb = e[1].getbbox(); lf = Sprite(e[0], e[1], e[2], bb)
    for s in range(15):
        x, y, an = 896 + (R() - .5) * 60, 511., (R() - .5) * 1.1; pts = [(x, y)]; n = 9 + int(5 * R()); shade = .5 + .035 * s
        for k in range(n):
            x += math.sin(an) * 19; y -= math.cos(an) * 19; an += (R() - .5) * .5 - an * .05
            if not (782 < x < 1010 and y > 275): break
            pts.append((x, y))
        if len(pts) > 2: W.stem(pts, 3, 1.2, (70, 84, 44))
        for k, (px, py) in enumerate(pts[2:]):
            for sd in ((-1, 1) if R() < .6 else (1,)): W.put(lf, px, py, 17 + 9 * R(), an + sd * (.75 + .7 * R()), shade * (.55 + .45 * R()), R() < .5, 1.15)
    W.box = None
    # сухая ветка веером: 0..512 × 512..1024
    def dead(x, y, an, ln, w, d):
        pts = [(x, y)]; n = max(3, int(ln / 14))
        for k in range(n):
            x += math.sin(an) * ln / n; y -= math.cos(an) * ln / n; an += (R() - .5) * .26 + (.02 if d else 0); pts.append((x, y))
            if d < 3 and R() < (.62 if d == 0 else .42) and k > 0: dead(x, y, an + (1 if k % 2 else -1) * (.6 + .5 * R()), ln * (.5 - .22 * k / n) * (.6 + .6 * R()), w * .5, d + 1)
        g = .55 + .5 * R(); W.stem(pts, max(3.6, w), max(3., w * .3), (int(104 * g), int(92 * g), int(80 * g)))
    dead(256, 1022, 0, 470, 9, 0); 
    a = np.asarray(W.a).copy(); W.a = Image.fromarray(a)
    W.box = (514, 514, 766, 766)
    # кислица: 512..768 × 512..768, сверху
    rgb, a, nor = L('shrub_sorrel_01_diff_1k.png'), Image.fromarray((gray('shrub_sorrel_01_alpha_1k.png') * 255).astype(np.uint8)), L('shrub_sorrel_01_nor_gl_1k.png'); so = [q for q in cut(rgb, a, nor, 0, 9000) if (q[2] - q[0]) > 250 and (q[3] - q[1]) > 250]; print('кислица', len(so))
    for k in range(16): q = random.choice(so[:3]); sp = Sprite(rgb, q[4], nor, q[:4], (q[2] - q[0]) / 2); W.put(sp, 560 + 160 * R(), 590 + 150 * R(), 74 + 30 * R(), R() * 6.28, .5 + .04 * k)
    W.box = None
    # сухие веточки и хвоя на земле, сверху: 768..1024 × 512..768
    for k in range(12):
        x, y, an = 800 + 190 * R(), 545 + 190 * R(), R() * 6.28; pts = [(x, y)]
        for j in range(7): x = min(1016, max(776, x + math.sin(an) * 13)); y = min(760, max(520, y - math.cos(an) * 13)); an += (R() - .5) * .5; pts.append((x, y))
        g = .5 + .6 * R(); W.stem(pts, 5 * R() + 1.5, 1.3, (int(98 * g), int(80 * g), int(62 * g)))
    leaf('under', W)

if __name__ == '__main__':
    solid('bark', 'fir_tree_01_bark_diff_1k.png', 'fir_tree_01_bark_nor_gl_1k.png', 'fir_tree_01_bark_disp_1k.png', 'fir_tree_01_bark_ao_1k.png', 1.15)
    solid('rock', 'mossy_rock_diff_1k.jpg', 'mossy_rock_nor_gl_1k.jpg', 'mossy_rock_disp_1k.jpg', 'mossy_rock_ao_1k.jpg')
    solid('moss', 'moss_wood_diff_1k.jpg', 'moss_wood_nor_gl_1k.jpg', 'moss_wood_disp_1k.jpg', 'moss_wood_ao_1k.jpg')
    spruce(); under()
