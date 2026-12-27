"""Шляпа на готовом листе салона, без новой запечки: python felt.py папка
Фетр был почти чёрным (0,012 линейного), с теневой стороны тулья казалась дырой. Перекрашиваем её клетку листа sheet-saloon по точкам самой шляпы (hat.mesh.json из dump.mjs): тёплый бурый фетр с ворсом, атласная лента, вытертые до светлого кромка полей и складка тульи, пыль сверху, кожаный кант внутри.
Вход: saloon-color.png, saloon-orm.png, hat.mesh.json; выход: new-color.png, new-orm.png."""
import json, os, sys, numpy as np
from PIL import Image
from kit.model import _raster
from kit.sdf import noise
F = np.float32; os.chdir(sys.argv[1]); o = json.load(open("hat.mesh.json"))[0]; P, N, U = (np.array(o[k], F) for k in "PNU"); I = np.array(o["I"], np.int64).reshape(-1, 3); step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); srgb = lambda c: np.where(c < .0031308, c * 12.92, 1.055 * np.maximum(c, 0) ** (1 / 2.4) - .055)
def cell(S):
    """Точка и нормаль шляпы под каждым пикселем её клетки, S пикселей в стороне."""
    t = np.full((S, S), -1, np.int64); b = np.zeros((S, S, 3)); [_raster(U.astype(float), I, S, pad, t, b) for pad in (0., 2.5)]; m = t >= 0; f = I[t[m]]; w = b[m].astype(F)[..., None]; n = (N[f] * w).sum(1); return m, (P[f] * w).sum(1), n / np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]
C = np.asarray(Image.open("saloon-color.png").convert("RGB"), F) / 255; O = np.asarray(Image.open("saloon-orm.png").convert("RGB"), F) / 255
q = C.shape[0] // 4; m, p, n = cell(q); R = np.hypot(p[:, 0], p[:, 2] / 1.17); y = p[:, 1]; fine = noise(p, 420, 2, 3); big = noise(p, 16, 3, 4)
c = np.array((.115, .076, .048), F) * (1 + .75 * big + .55 * fine)[:, None]                                            # бурый фетр, пятнами и ворсом
band = step(y, .012, .015) * step(y, .043, .040) * step(R, .101, .098) * step(R, .078, .081); c = c * (1 - band)[:, None] + np.array((.040, .030, .030), F) * (.8 + .5 * noise(p * np.array((1, 6, 1), F), 90, 2, 5))[:, None] * band[:, None]      # лента
rub = np.maximum(step(R, .141, .149), step(y, .094, .112) * step(np.abs(p[:, 0]), .046, .020) * .8) * (.55 + .6 * noise(p, 60, 2, 7)); dust = step(n[:, 1], .3, .9) * (.25 + .5 * noise(p, 26, 3, 8)); k = np.clip(np.maximum(rub, dust * .55), 0, .85); c = c * (1 - k)[:, None] + np.array((.27, .20, .135), F) * k[:, None]      # вытерто и пыль
D = C[2 * q:3 * q, 2 * q:3 * q]; was = np.where(D < .04045, D / 12.92, ((D + .055) / 1.055) ** 2.4)[m].mean(); D[m] = srgb(np.clip(c, 0, 1)); D[~m] = srgb(np.array((.10, .067, .043), F)); print("фетр, линейно: было", round(float(was), 4), "стало", round(float(c.mean()), 4))
q = O.shape[0] // 4; m, p, n = cell(q); D = O[2 * q:3 * q, 2 * q:3 * q]; D[..., 0] = .45 + .55 * D[..., 0]; D[..., 1][m] = np.where((p[:, 1] > .012) & (p[:, 1] < .043) & (np.hypot(p[:, 0], p[:, 2] / 1.17) < .1), .55, .92); D[..., 2] = 0      # щели вполсилы: тень и так даёт лампа
for k, a in (("color", C), ("orm", O)): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f"new-{k}.png")
