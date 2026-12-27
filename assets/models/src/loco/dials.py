"""Циферблаты и таблички одним листом 1024: котёл, тормоз, магистраль, косая полоска водомера, шкала рации, две таблички."""
import glob, math, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np
S = 2                                                        # рисуем вдвое крупнее, потом сжимаем
BOX = {0: (0, 0, 512, 512), 1: (512, 0, 768, 256), 2: (768, 0, 1024, 256), 3: (0, 512, 154, 1024), 4: (512, 256, 1024, 416), 5: (512, 416, 1024, 608), 6: (512, 608, 1024, 692), 7: (512, 700, 1024, 978)}
FONTS = ("LiberationSansNarrow-Bold", "LiberationSans-Bold", "FreeSansBold", "DejaVuSans-Bold", "FreeSans", "DejaVuSans")
def font(z, C={}):
    """Системный шрифт с кириллицей: в игру уходит только картинка."""
    if "p" not in C:
        f = {os.path.basename(p).split(".")[0]: p for p in glob.glob("/usr/share/fonts/**/*.ttf", recursive=True)}; C["p"] = next((f[n] for n in FONTS if n in f), None) or exit("нет шрифта с кириллицей")
    return C.setdefault(z, ImageFont.truetype(C["p"], z * S))
def gauge(d, b, top, step, red, name, unit, sub):
    x0, y0, x1, y1 = (v * S for v in b); c = ((x0 + x1) / 2, (y0 + y1) / 2); R = (x1 - x0) / 2; k = R / (256 * S); d.rectangle((x0, y0, x1, y1), fill=(216, 205, 176)); P = lambda a, r: (c[0] + math.sin(a) * r * R, c[1] - math.cos(a) * r * R); A = lambda v: math.radians(-135 + 270 * v / top)
    n = top * sub
    for i in range(n + 1): v = i / sub; big = i % (step * sub) == 0; mid = i % sub == 0; d.line([P(A(v), .90), P(A(v), .76 if big else .81 if mid else .85)], fill=(22, 20, 18), width=int((7 if big else 4 if mid else 2.5) * S * k))
    for v in range(0, top + 1, step): d.text(P(A(v), .61), str(v), font=font(int(46 * k)), fill=(22, 20, 18), anchor="mm")
    if red: d.line([P(A(red), .93), P(A(red), .66)], fill=(168, 24, 14), width=int(10 * S * k))
    d.text((c[0], c[1] - .26 * R), name, font=font(int(27 * k)), fill=(30, 27, 24), anchor="mm"); d.text((c[0], c[1] + .34 * R), unit, font=font(int(24 * k)), fill=(30, 27, 24), anchor="mm"); d.text((c[0], c[1] + .70 * R), "1933", font=font(int(20 * k)), fill=(60, 54, 46), anchor="mm")
def sheet(out):
    im = Image.new("RGB", (1024 * S, 1024 * S), (20, 18, 16)); d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = (v * S for v in BOX[3]); d.rectangle((x0, y0, x1, y1), fill=(122, 116, 100)); w = 38 * S
    for i in range(-6, 24): d.polygon([(x0, y0 + i * w * 2), (x1, y0 + i * w * 2 - (x1 - x0)), (x1, y0 + i * w * 2 - (x1 - x0) + w), (x0, y0 + i * w * 2 + w)], fill=(18, 17, 16))
    d.rectangle((x1, y0 - 200 * S, x1 + 40 * S, y1), fill=(20, 18, 16))
    gauge(d, BOX[0], 16, 2, 13, "КОТЕЛ", "кгс/см²", 5); gauge(d, BOX[1], 6, 1, 0, "ГАЛЬМО", "кгс/см²", 5); gauge(d, BOX[2], 10, 2, 0, "МАГІСТРАЛЬ", "кгс/см²", 2)
    x0, y0, x1, y1 = (v * S for v in BOX[4]); d.rectangle((x0, y0, x1, y1), fill=(208, 172, 104))
    for i in range(61): x = x0 + (20 + i * 7.87) * S; h = 34 if i % 10 == 0 else 22 if i % 5 == 0 else 13; d.line([(x, y0 + 84 * S), (x, y0 + (84 - h) * S)], fill=(40, 22, 8), width=2 * S)
    for i in range(7): d.text((x0 + (20 + i * 78.7) * S if 0 < i < 6 else x0 + (30 if i == 0 else 482) * S, y0 + 30 * S), str(150 + i * 5), font=font(25), fill=(40, 22, 8), anchor="mm")
    d.text((x0 + 60 * S, y0 + 122 * S), "МГц", font=font(22), fill=(40, 22, 8), anchor="mm"); d.text((x0 + 300 * S, y0 + 122 * S), "ДИСПЕТЧЕР", font=font(26), fill=(120, 20, 8), anchor="mm")
    x0, y0, x1, y1 = (v * S for v in BOX[5]); d.rectangle((x0, y0, x1, y1), fill=(46, 32, 16)); g = (222, 176, 96); d.rectangle((x0 + 8 * S, y0 + 8 * S, x1 - 8 * S, y1 - 8 * S), outline=g, width=4 * S); m = (x0 + x1) / 2
    d.text((m, y0 + 44 * S), "ПАРОВОЗОБУДІВНИЙ ЗАВОД", font=font(29), fill=g, anchor="mm"); d.text((m, y0 + 100 * S), "№ 333", font=font(56), fill=g, anchor="mm"); d.text((m, y0 + 155 * S), "1933 · КОЛІЯ 760", font=font(27), fill=g, anchor="mm")
    x0, y0, x1, y1 = (v * S for v in BOX[6]); d.rectangle((x0, y0, x1, y1), fill=(206, 196, 168)); d.rectangle((x0 + 5 * S, y0 + 5 * S, x1 - 5 * S, y1 - 5 * S), outline=(150, 26, 14), width=4 * S); d.text(((x0 + x1) / 2, (y0 + y1) / 2), "СТЕЖ ЗА ВОДОЮ", font=font(46), fill=(150, 26, 14), anchor="mm")
    x0, y0, x1, y1 = (v * S for v in BOX[7]); d.rectangle((x0, y0, x1, y1), fill=(214, 206, 186)); d.rectangle((x0 + 10 * S, y0 + 10 * S, x1 - 10 * S, y1 - 10 * S), outline=(26, 28, 34), width=6 * S)
    for t, y in (("НЕ", 92), ("ВИСОВУВАТИСЬ", 188)): d.text(((x0 + x1) / 2, y0 + y * S), t, font=font(60), fill=(26, 28, 34), anchor="mm")
    im = im.resize((1024, 1024), Image.LANCZOS); a = np.asarray(im, np.float32) / 255; r = np.random.RandomState(3); n = np.zeros((1024, 1024), np.float32)
    # возраст: желтизна, пятна, мушиные точки, копоть к краям
    for z, w in ((8, .5), (32, .3), (128, .2)): n += w * np.asarray(Image.fromarray((r.rand(z, z) * 255).astype(np.uint8)).resize((1024, 1024), Image.BICUBIC), np.float32) / 255
    a = a * (1 - .42 * np.clip((n - .45) * 3, 0, 1)[..., None] * np.array([.7, .85, 1.])); sp = np.asarray(Image.fromarray(((r.rand(512, 512) > .9988) * 255).astype(np.uint8)).resize((1024, 1024), Image.BILINEAR).filter(ImageFilter.GaussianBlur(1)), np.float32) / 255; a *= 1 - .9 * sp[..., None]
    y, x = np.mgrid[0:1024, 0:1024]
    for i in (0, 1, 2): b = BOX[i]; R = (b[2] - b[0]) / 2; q = np.hypot(x - (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2) / R; m = (x >= b[0]) & (x < b[2]) & (y >= b[1]) & (y < b[3]); a[m] *= (1 - .55 * np.clip((q[m] - .72) / .28, 0, 1) ** 2)[:, None]
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True); Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(out); return out
def uv(face, x, y):
    """Точка циферблата -> место на листе. Смотрим вперёд, поэтому +x слева."""
    cx, cy, r, i = face[:4]; ry = face[4] if len(face) > 4 else r; b = BOX[int(i)]; u, v = .5 - (x - cx) / (2 * r), .5 - (y - cy) / (2 * ry); return (b[0] + u * (b[2] - b[0])) / 1024, 1 - (b[1] + v * (b[3] - b[1])) / 1024
