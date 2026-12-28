"""Раскрасить и собрать: python paint.py КЛЮЧ  Берёт запечку build.py ($KIT/partner/<кто>-bake.npz), красит по точкам поверхности, считает карту нормалей под three.js и уровни вдали.
У прежних m и f куртка серая, цвет — множитель материала jacket. У шестерых цвет куртки свой (cloth в описании), клиент красит только нашивку badge."""
import os, sys, pickle, numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree
from kit import bl; from kit.model import _raster; from kit.sdf import step, voro, F as F32; from kit._simplify import simplify
from partner import human, skin, hair, glb, src, who as people; from partner.cloth import D, noise, G
WHO = sys.argv[1]; Z = np.load(f"{D}/{WHO}-bake.npz"); S = int(Z["S"]); h = human.make(WHO); male = h.o["male"]; K = h.o["height"] / 1.75; P_ = h.rig.pos
V, N, U, FA, PID, J, W, MU = (Z[k] for k in ("V", "N", "U", "F", "PID", "J", "W", "MU")); names = [str(x) for x in Z["names"]]; ID_ = {n: i for i, n in enumerate(names)}
LOOK = h.o["look"]
mats = [str(x) for x in Z["mats"]]; atl = np.array([x != "hair" for x in mats])[PID]; Fr = np.where(atl[:, None], FA, FA[np.argmax(atl), 0]); T = np.full((S, S), -1, np.int64); B = np.zeros((S, S, 3)); _raster(U, Fr, S, 0., T, B); _raster(U, Fr, S, 1.5, T, B); m = T >= 0; tt = T[m]; bc = B[m][..., None]; f3 = FA[tt]; N0 = (N[f3] * bc).sum(1); n0 = np.linalg.norm(N0, axis=1); N0 /= np.maximum(n0, 1e-9)[:, None]; pid = PID[tt]; Pb, Nb, Ab = Z["Pb"].astype(float), Z["Nb"].astype(float), Z["Ab"].astype(float); n = len(tt); C = np.zeros((n, 3), F32) + .5; R = np.full(n, .8, F32); H = np.zeros(n, F32); bl.log("точек", n)
dull = ~np.isfinite(Nb).all(1) | (np.linalg.norm(Nb, axis=1) < .5); Nb[dull] = np.where((n0[dull] > 1e-6)[:, None], N0[dull], (0, 1, 0)); print("пустых нормалей в запечке", int(dull.sum()), {k: int((pid[dull] == i).sum()) for k, i in ID_.items() if (pid[dull] == i).any()})      # иначе NaN уходит в цвет и шероховатость чёрными точками
def attr(part, mask, keys=("p0", "s", "along", "k", "edge")):
    q = np.load(f"{D}/{WHO}-{part}.npz"); d, i = cKDTree(q["v"]).query(Pb[mask], k=3, workers=8); w = 1 / (d + 2e-4); w /= w.sum(1)[:, None]; return [q[k][i[:, 0]] if k == "k" else (q[k][i] * (w[..., None] if q[k].ndim > 1 else w)).sum(1) for k in keys]
def on(*ns): return np.isin(pid, [ID_[x] for x in ns if x in ID_])
def blur(x, sig):
    """Размыть по атласу внутри занятого места."""
    a = np.zeros((S, S), F32); a[m] = x; w = gaussian_filter(m.astype(F32), sig); return (gaussian_filter(a, sig) / np.maximum(w, 1e-4))[m]
Ab = np.clip(blur(Ab, .9), 0, 1)      # капюшон снят при упаковке (pack.py): его запечённую тень с куртки убираем, иначе у ворота тёмный провал
for x in h.o["extra"]:      # порог затенения из описания: нижний слой под верхним запекается почти чёрным, а на шаге его видно
    if x.get("ao"): q = on(x["name"]); Ab[q] = np.maximum(Ab[q], x["ao"])
if h.o["legacy"]: q = np.where(on("jacket"))[0]; d_ = cKDTree(np.load(f"{D}/{WHO}-hood.npz")["v"][::3]).query(Pb[q], workers=8)[0]; Ab[q] += np.maximum(0, .88 - Ab[q]) * step(-d_, -.060, -.020)
mul = lambda c, x: c * np.asarray(x)[:, None]
# вогнутость формы: размытая разница нормалей не нужна — берём затенение на двух масштабах
Aw = blur(Ab, 7.); cav = np.clip(Aw - Ab, -.4, .4)
# ---- куртка и капюшон: матовый плотный нейлон, швы, потёртости, молния ----
def mine(part):
    """Свой окрас части из описания: paint = {часть: "модуль:функция"}. True — общий не нужен."""
    q = on(part) if part in ID_ else np.zeros(len(pid), bool)
    if not q.any(): return True
    if part not in h.o["paint"]: return False
    c, r, hh = people.pick(h.o["paint"][part])(*attr(part, q), cav[q], h); C[q], R[q], H[q] = c, r, hh; return True
for part in ("jacket", "hood"):
    if mine(part): continue
    q = on(part); p0, s, al, k, e = attr(part, q); a, b = noise(p0, 9, 1, 3), noise(p0, 60, 2, 2); fine = noise(p0, (700, 260, 700), 3, 2); g = .815 + .030 * a + .018 * b + .022 * fine; pit = G(s / .0016); g = g * (1 - .20 * pit) * (1 - .10 * G((s - .0035) / .0014) * (noise(p0, 420, 4, 1) > 0)); worn = np.clip(-cav[q] * 3.2, 0, 1) * (.5 + .8 * noise(p0, 30, 5, 2)); g = g + .055 * np.clip(worn, 0, 1); c = np.stack([g, g * .995, g * .985], 1); r = .70 - .05 * a + .05 * b; hh = .05 * fine + .10 * noise(p0, 130, 6, 2) - .25 * pit
    if part == "jacket":
        dirt = np.clip(step(-e, -.10, -.0) * (.35 + .9 * noise(p0, 22, 7, 3)), 0, 1); c = c * (1 - .20 * dirt[:, None] * np.array([.8, 1., 1.25])); x, y = p0[:, 0], p0[:, 1]; zw = step(np.abs(x), .0142, .0128) * (p0[:, 2] > .02) * (k != 1); z = zw > .01; teeth = np.sin(y * 2 * np.pi / .0042); tape = np.abs(x) > .0042; c[z] = c[z] * (1 - zw[z][:, None]) + zw[z][:, None] * np.where(tape[z][:, None], np.array([[.33, .33, .33]]), np.array([[.50, .50, .50]]) * (1 + .5 * teeth[z])[:, None]); r[z] = np.where(tape[z], .85, .38); hh[z] = np.where(tape[z], 0, .35 * teeth[z]); rw = np.where(k == 2, 0, step(e, .0465 * K, .0445 * K)) * (1 - zw); rb = rw > .01; ph = np.where(e < .05, np.arctan2(p0[:, 0] - np.sign(p0[:, 0]) * np.where(p0[:, 1] < 1.0 * K, P_["hand_l"][0] * (np.abs(p0[:, 0]) > .24), 0), p0[:, 2]), 0); wv = np.sin(al * 2 * np.pi / .0055); c[rb] *= (1 - .38 * rw[rb])[:, None]; r[rb] = .9; hh[rb] = .10 * noise(p0[rb], (500, 90, 500), 8, 2)
    c = c / .815 * np.array(h.o["cloth"]) if h.o["cloth"] else c
    lin = k == 4; c[lin] = np.array(LOOK["line"]) * (1 + .3 * fine[lin])[:, None] * 1.5; C[q], R[q], H[q] = c, r, hh
q = on("lining"); C[q] = np.array(LOOK["line"]) * .7; R[q] = .9; Ab[q] = .35
# ---- джинсы ----
if not mine("jeans"): q = on("jeans"); p0, s, al, k, e = attr("jeans", q); a, b = noise(p0, 14, 11, 3), noise(p0, (260, 40, 260), 12, 2); tw = np.sin((p0[:, 1] * 1.0 + np.arctan2(p0[:, 0] - np.sign(p0[:, 0]) * .09, p0[:, 2]) * .07) * 2 * np.pi / .0036); front = step(p0[:, 2], -.01, .06); fade = front * (G((p0[:, 1] / K - .70) / .11) * .9 + G((p0[:, 1] / K - .49) / .06) * .8) + (1 - front) * G((p0[:, 1] / K - .84) / .09) * .7; ridge = np.clip(-cav[q] * 5, 0, 1); lift = np.clip(.45 * fade * (.7 + .8 * a) + .55 * ridge + .5 * step(-e, -.012, -.004), 0, 1); c = np.array(LOOK["denim"]) * (1 + .10 * a + .10 * b + .05 * tw)[:, None]; c = c * (1 - lift[:, None] * .34) + lift[:, None] * .34 * np.array([.66, .69, .71]); seam = G(s / .0018); st = G((s - .004) / .0012) * (np.sin(p0[:, 1] * 2 * np.pi / .006) > -.3); c = mul(c, 1 - .35 * seam); c = c * (1 - .5 * st[:, None]) + .5 * st[:, None] * np.array([.60, .45, .27]); mud = np.clip(step(-p0[:, 1], -.26 * K, -.05 * K) * (.25 + 1.0 * noise(p0, 26, 13, 3)), 0, 1)[:, None]; c = c * (1 - .45 * mud) + .45 * mud * np.array([.30, .27, .23]); C[q], R[q], H[q] = c, .92, .05 * tw + .12 * b - .35 * seam
# ---- ботинки ----
if not mine("boots"): q = on("boots"); p0, s, al, k, e = attr("boots", q); a, b = noise(p0, 40, 21, 3), noise(p0, 300, 22, 2); c = np.array(LOOK["boot"]) * (1 + .16 * a + .07 * b)[:, None]; toe = step(p0[:, 0], .10, .16); wear = np.clip((-cav[q] * 5 + .5 * toe) * (.5 + 1.2 * noise(p0, 90, 23, 2)), 0, 1)[:, None]; c = c * (1 - .4 * wear) + .4 * wear * np.array([.55, .44, .33]); lace = (s < .0024) & (np.abs(p0[:, 2]) < .0175) & (k == 14); c[lace] = np.array([.46, .40, .30]) * (1 + .25 * np.sin(p0[lace][:, 2] * 2600))[:, None]; sole = k == 15; c[sole] = np.array([.17, .165, .155]) * (1 + .3 * a[sole])[:, None]; mud = np.clip(step(-p0[:, 1], -.05, .01) * (.35 + noise(p0, 60, 24, 3)), 0, 1)[:, None]; c = c * (1 - .5 * mud) + .5 * mud * np.array([.34, .31, .27]); C[q], H[q] = c, .10 * b; R[q] = np.where(sole, .9, np.where(lace, .9, .58 + .12 * a + .2 * mud[:, 0]))
# ---- шапка ----
if not mine("hat"): q = on("hat"); p0, s, al, k, e = attr("hat", q); a, b = noise(p0, 35, 31, 3), noise(p0, 520, 32, 2); fl, _, vr = voro(p0.astype(F32), 330., 33); c = np.array(LOOK["knit"]) * (1 + .06 * a + .13 * b)[:, None]; c = mul(c, 1 - 1.3 * np.clip(cav[q], 0, .4)); c = c * (1 + np.where((vr > .82) & (fl < .4), .16, 0) - np.where((vr < .14) & (fl < .4), .14, 0))[:, None]; pm = k == 17; c[pm] = c[pm] * (1 + .22 * noise(p0[pm], (240, 240, 240), 34, 2))[:, None]; C[q], R[q], H[q] = c, .96, .22 * b
# ---- рюкзак, нашивка, полоска ----
def patch(X=512):
    """Нашивка: луна над елями, вышито. Придуманный знак, без надписей."""
    im = Image.new("RGB", (X, X), (196, 176, 132)); d = ImageDraw.Draw(im); c = X / 2; r = X * .43; d.ellipse([c - r, c - r, c + r, c + r], fill=(26, 44, 52)); d.ellipse([c + X * .02, X * .16, c + X * .24, X * .38], fill=(238, 226, 188)); rs = np.random.RandomState(2)
    for x, y, w, hh_, col in ((.30, .84, .30, .46, (38, 74, 62)), (.72, .86, .32, .42, (34, 66, 58)), (.50, .90, .40, .64, (62, 108, 84))):
        for i in range(4): t = i / 4; yy = y - hh_ + hh_ * t * .86; ww = w * (.28 + .72 * (i + 1) / 4) / 2; d.polygon([(x * X, (yy - .02) * X), ((x - ww) * X, (yy + hh_ * .30) * X), ((x + ww) * X, (yy + hh_ * .30) * X)], fill=col)
    a = np.asarray(im, F32) / 255; yy, xx = np.mgrid[0:X, 0:X]; rr = np.hypot(xx - c, yy - c); a = np.where((rr > r)[..., None], np.array([.77, .69, .52]), a); a *= (1 + .16 * np.sin((xx + yy * .35) * 2 * np.pi / 9.))[..., None] * (1 - .25 * np.exp(-((rr - r) / 5) ** 2))[..., None]; return a
if not mine("pack"):
    q = on("pack"); p0, s, al, k, e = attr("pack", q); a, b = noise(p0, 20, 41, 3), noise(p0, 90, 42, 2); wx, wy = np.sin(p0[:, 0] * 2 * np.pi / .0032), np.sin(p0[:, 1] * 2 * np.pi / .0032); c = np.array(LOOK["pack"]) * (1 + .09 * a + .06 * b + .035 * wx + .035 * wy)[:, None]; ridge = np.clip(-cav[q] * 4, 0, 1)[:, None]; c = c + .10 * ridge; c = mul(c, 1 - .35 * G(s / .0022)); r = np.full(len(c), .86); hh = .06 * wx + .06 * wy + .08 * b
    bandw = step(np.abs(p0[:, 1] + .073 * K - .004), .0092, .0080) * step(np.abs(p0[:, 0]), .113, .111) * (k != 11) * (p0[:, 2] > .03); w = k == 11; c[w] = np.array([.165, .165, .160]) * (1 + .10 * a[w] - .18 * G((np.abs(p0[w][:, 0]) - .020) / .0016))[:, None]; zz = step(s, .0050, .0036) * (k != 11) * (k != 12) * (1 - bandw); z = zz > .3; c[z] = np.array([.14, .14, .14]) * (1 + .7 * np.sin((p0[z][:, 0] + p0[z][:, 1]) * 2 * np.pi / .004))[:, None]; r[z] = .5; g = bandw > .5; c[g] = np.array([.80, .82, .80]) * (1 - .10 * (np.abs(np.sin(p0[g][:, 0] * 700) + np.sin((p0[g][:, 1]) * 700)) < .25))[:, None]; r[g] = .30; hh[g] = 0
    t = (np.hypot(p0[:, 0], p0[:, 1]) < .0355) & (k != 11) & (p0[:, 2] > .03); X = 512; pt = patch(X); uv = np.stack([.5 - p0[t][:, 0] / .072, .5 - p0[t][:, 1] / .072], 1) * X; c[t] = np.stack([map_coordinates(pt[..., i], [uv[:, 1], uv[:, 0]], order=1, mode="nearest") for i in range(3)], 1); r[t] = .75; hh[t] = .12 * np.sin((uv[:, 0] + uv[:, 1] * .35) * 2 * np.pi / 9.); C[q], R[q], H[q] = c, r, hh
for x in h.o["extra"]: assert mine(x["name"]), f"нет окраса для {x['name']}: допиши paint в описание"
if "badge" in ID_:      # сукно с простроченным краем, почти белое: цвет места множителем
    q = on("badge"); a, b = noise(Pb[q], 60, 71, 2), noise(Pb[q], 700, 72, 2); d = P_["forearm_l"] - P_["upperarm_l"]; L_ = np.linalg.norm(d); t = np.abs((Pb[q] - P_["upperarm_l"]) @ d / L_ - .46 * L_); c = np.repeat((.90 + .05 * a + .06 * b - .22 * G((t - .0150) / .0012))[:, None], 3, 1); C[q], R[q], H[q] = c, .88, .14 * b
# ---- кожа ----
q = on("head", "hand_l", "hand_r"); mu = (MU[f3[q]] * bc[q]).sum(1); hd = on("head")[q]; c = np.zeros((len(mu), 3), F32); r = np.full(len(mu), .62, F32); hh = np.zeros(len(mu), F32); Pq, Nq = Pb[q], Nb[q]
c[hd], r[hd], hh[hd] = skin.paint(h, at=(None, Pq[hd], Nq[hd], mu[hd])); im = np.asarray(Image.open(skin.tex("mh/skins/" + h.o["skin"])).convert("RGB"), F32) / 255; ch = skin.sample(im, mu[~hd]); hp = Pq[~hd]; kn = np.zeros(len(hp))
for s_ in "lr":
    for b_ in ("fingers", "grip"): kn = np.maximum(kn, np.exp(-(np.linalg.norm(hp - P_[f"{b_}_{s_}"] - [0, .004, .0], axis=1) / .022) ** 2))
face = np.median(c[hd][np.linalg.norm(Pq[hd] - (h.tip + [0, .09, -.03]), axis=1) < .03], 0); ch = ch * (face * [1.0, .95, .93] / np.median(ch, 0)) ** .8; ch = ch * (1 - kn[:, None] * np.array([.02, .15, .13])) * (1 + .05 * noise(hp, 120, 61, 2))[:, None]; c[~hd] = ch; hh[~hd] = .03 * noise(hp, 700, 62, 2); C[q], R[q], H[q] = c, r + .05, hh
# ---- затенение в цвет, края ----
# глазницы и переносица: лампа над головой и так кладёт туда тень, запечённая сверху делала лицо хмурым
soc = np.zeros(len(Pb), F32)
for s_ in "lr": soc = np.maximum(soc, np.exp(-(((Pb - h.eye[s_][0] - [0, .009, .012]) / [.021, .013, .03]) ** 2).sum(1)))
soc = (np.maximum(soc, np.exp(-(((Pb - (h.eye["l"][0] + h.eye["r"][0]) / 2 - [0, .012, .02]) / [.012, .016, .03]) ** 2).sum(1))) * on('head'))[:, None]
skn = on('head', 'hand_l', 'hand_r')[:, None]; C = np.clip(C, 0, 1) * (1 - (1 - Ab[:, None]) * np.where(skn, np.array([[.24, .27, .28]]) * (1 - .85 * soc), .45)); C = np.clip(C * (1 + (.17 if male else .08) * soc), 0, 1); C = C if h.o["legacy"] else C * np.where(on('hand_l', 'hand_r')[:, None], np.array(h.o["tan"]) * [.90, .88, .86], np.where(skn, np.array(h.o["tan"]), 1.))
if h.o.get("scalp"): q = on("head"); C[q] = people.pick(h.o["scalp"])(Pb[q], C[q], h)      # тень корней у кромки волос
lips = np.exp(-(((Pb - h.mo) / [.030, .012, .03]) ** 2).sum(1)); deep = (np.maximum(step(-Ab, -.42, -.16), step(-Ab, -.74, -.40) * np.clip(lips * 1.6, 0, 1)) * on('head'))[:, None]; C = C * (1 - .93 * deep); R = np.maximum(R, .92 * deep[:, 0]); face_ = on('head') & (Pb[:, 2] > h.eye['l'][0][2] - .02)
# верх нижней губы и край нижнего века смотрят в потолок: лампа сверху рисовала там светлую нитку
rim_ = np.exp(-(((Pb - h.mo) / [.030, .008, .03]) ** 2).sum(1)) * 1.3 * step(h.mo[1] + .003 - Pb[:, 1], 0, .002)
for s_ in "lr": rim_ = np.maximum(rim_, step(.021 - np.linalg.norm(Pb - h.eye[s_][0], axis=1), 0, .003) * step(h.eye[s_][0][1] - Pb[:, 1], 0, .002))
rim_ = (np.clip(rim_, 0, 1) * step(Nb[:, 1], .25, .70) * on('head'))[:, None]; C = C * (1 - .62 * rim_); R = np.maximum(R, .88 * rim_[:, 0]); print('цвет лица, медиана sRGB', np.median(C[face_], 0).round(3), 'в глубине рта и ноздрей', int((deep[:, 0] > .5).sum())); idx = distance_transform_edt(~m, return_distances=False, return_indices=True)
def img(x, chn): o = np.zeros((S, S, chn), F32); o[m] = x.reshape(-1, chn); return o[idx[0], idx[1]]
Hi = img(H * 1e-3, 1)[..., 0]; gy, gx = np.gradient(Hi); a, b, c = (V[f3[:, i]] for i in range(3)); ua, ub, uc = (U[f3[:, i]] * S for i in range(3)); e1, e2, d1, d2 = b - a, c - a, ub - ua, uc - ua; det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; det = np.where(np.abs(det) < 1e-6, 1e-6, det)[:, None]; Tu, Tv = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det, (e2 * d1[:, :1] - e1 * d2[:, :1]) / det; lu, lv = (Tu ** 2).sum(1) + 1e-12, (Tv ** 2).sum(1) + 1e-12; sl = np.stack([gx[m], gy[m]], 1); lim = np.maximum(1, np.hypot(sl[:, 0] / lu ** .5, sl[:, 1] / lv ** .5) / .55); NH = Nb - Tu * (sl[:, 0] / lu / lim)[:, None] - Tv * (sl[:, 1] / lv / lim)[:, None]; NH /= np.linalg.norm(NH, axis=1)[:, None]
ua, ub, uc = ua / S, ub / S, uc / S; d1, d2 = ub - ua, uc - ua; qp, rp = np.cross(e2, N0), np.cross(N0, e1); tg = qp * d1[:, :1] + rp * d2[:, :1]; bt = -(qp * d1[:, 1:] + rp * d2[:, 1:]); sc = 1 / np.sqrt(np.maximum(np.maximum((tg ** 2).sum(1), (bt ** 2).sum(1)), 1e-20))[:, None]; M = np.stack([tg * sc, bt * sc, N0], 2) + np.eye(3) * 1e-9; nt = np.linalg.solve(M, NH[..., None])[..., 0]; nt[:, 2] = np.maximum(nt[:, 2], .08); nt /= np.linalg.norm(nt, axis=1)[:, None]; bad = ~np.isfinite(nt).all(1) | (n0 < 1e-6); nt[bad] = (0, 0, 1); print("пустых нормалей", int(bad.sum()))      # вершинные нормали сложились в ноль: один такой пиксель размытие ниже разносило чёрным пятном
q = on("jacket", *(["hood"] if not h.o["legacy"] and "hood" in ID_ else [])); t_ = np.linalg.norm(nt[q, :2], axis=1); nt[q, :2] *= (.30 * np.tanh(.62 * t_ / .30) / np.maximum(t_, 1e-6))[:, None]; w_ = np.zeros((S, S), F32); w_[m] = q; Pi = np.full((S, S, 3), 9., F32); Pi[m] = Pb; e_ = w_ > 0      # складки положе и мягче: под низким светом топки крутые и частые давали рваные чёрные пятна
for ax in (0, 1): e_ &= np.abs(Pi - np.roll(Pi, 1, ax)).max(2) < .006
k_ = (.8 * np.clip(distance_transform_edt(e_) / 14, 0, 1))[m][q]; gw = np.maximum(gaussian_filter(w_, 9.), 1e-4)      # у края выкройки не мешаем: там соседом лежит чужой кусок
for c_ in (0, 1): a = np.zeros((S, S), F32); a[m] = nt[:, c_] * q; nt[q, c_] = nt[q, c_] * (1 - k_) + (gaussian_filter(a, 9.) / gw)[m][q] * k_
nt[q, 2] = np.sqrt(1 - (nt[q, :2] ** 2).sum(1))
cI, nI = img(C, 3), img(nt, 3); oI = img(np.stack([Ab, np.clip(R, .05, 1), np.zeros(n)], 1), 3); bl.log("нормали")
# ---- готовый квадрат: глаз; картинка волос и ресниц ----
def square(name, col, alp=None, nrm=None, rough=.7, ao=1.):
    c0 = Z["box_" + name]; a, b = c0[1] - c0[0], c0[3] - c0[0]; la, lb = np.linalg.norm(a), np.linalg.norm(b); lo, hi = np.floor(c0.min(0) - 2).astype(int).clip(0, S), np.ceil(c0.max(0) + 2).astype(int).clip(0, S); yy, xx = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]; p = np.stack([xx + .5, yy + .5], -1) - c0[0]; u, v = (p @ a / la - 1.5) / (la - 3), (p @ b / lb - 1.5) / (lb - 3); hh, ww = col.shape[:2]; q = [np.clip(v, 0, 1) * hh - .5, np.clip(u, 0, 1) * ww - .5]; g = lambda x: map_coordinates(x, q, order=1, mode="nearest"); sl = (slice(lo[1], hi[1]), slice(lo[0], hi[0])); cI[sl] = np.stack([g(col[..., i]) for i in range(3)], -1); oI[sl] = np.stack([np.full(xx.shape, ao), g(rough) if np.ndim(rough) else np.full(xx.shape, rough), np.zeros(xx.shape)], -1)
    x, y = (g(nrm[..., i]) for i in (0, 1)) if nrm is not None else (np.zeros(xx.shape),) * 2; ah, bh = a / la, b / lb; nn = np.stack([x * ah[0] + y * bh[0], -(x * ah[1] + y * bh[1]), np.sqrt(np.clip(1 - x * x - y * y, .01, 1))], -1); nI[sl] = nn
def eye(X=512):      # с нарисованным бликом лампы, чтобы взгляд не гас в тени
    yy, xx = np.mgrid[0:X, 0:X]; p = (np.stack([xx, yy], -1) + .5) / X * 2 - 1; th = np.hypot(p[..., 0], p[..., 1]) * 78; an = np.arctan2(p[..., 1], p[..., 0]); q = np.stack([np.cos(an) * 3, np.sin(an) * 3, th / 40], -1).reshape(-1, 3); nz = lambda f, s, o=2: noise(q, f, s, o).reshape(X, X); Re = h.eye["l"][1]; ir, pu = np.degrees(np.arcsin(.0060 / Re)), np.degrees(np.arcsin(.0021 / Re)); t = (th - pu) / (ir - pu); fib = nz((9, 9, 1.2), 1, 3); f2 = nz((22, 22, 1.), 2, 2); col = np.array(LOOK["eye"]); iris = col * (1.30 + .55 * fib + .35 * f2)[..., None]; warm = np.exp(-((t - .18) / .16) ** 2)[..., None]; iris = iris * (1 - .5 * warm) + .5 * warm * np.array([.50, .37, .22]) * (1 + .4 * fib)[..., None]; iris *= (1 - .62 * step(t, .80, 1.0))[..., None] * (.80 + .30 * step(-p[..., 1], -.2, .2))[..., None]; pup = step(-t, -.06, .02)[..., None]; iris = iris * (1 - pup) + pup * .015
    v1, _, _ = voro(np.stack([np.cos(an) * 2.4, np.sin(an) * 2.4, th / 30 + .3 * nz(3, 5)], -1).reshape(-1, 3).astype(F32), 2.2, 9); vein = np.clip(nz((5, 5, .8), 7, 3) - .22, 0, 1) * step(th, 34, 62); scl = np.array([.80, .775, .75]) * (1 - .10 * step(th, 40, 74))[..., None] * (1 + .02 * nz(4, 8))[..., None]; scl = scl - vein[..., None] * np.array([.05, .42, .40]) - step(th, 46, 74)[..., None] * np.array([.03, .10, .10]); k = step(th, ir - 1.3, ir + 1.5)[..., None]; out = iris * (1 - k) + scl * k; gl = np.exp(-(((p[..., 0] - .115) / .050) ** 2 + ((p[..., 1] - .150) / .050) ** 2) ** 2)[..., None] * .85 + np.exp(-(((p[..., 0] + .14) / .030) ** 2 + ((p[..., 1] + .13) / .030) ** 2) ** 2)[..., None] * .22; out = out * (1 - gl) + gl; return np.clip(out, .01, 1), np.where(th < ir + 2, .07, .16).astype(F32)
ec, er = eye(); square("eye", ec, rough=er, ao=1.)
li = np.asarray(Image.open(skin.tex("mh/eyelashes/eyelashes02")).convert("RGBA"), F32) / 255; lb = Z["lbox"] * [li.shape[1], li.shape[0], li.shape[1], li.shape[0]]; hc, ha, *_ = people.pick(h.o["picture"])(512, np.array(LOOK["hair"]) * 1.25); u8 = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); hI = Image.new("RGBA", (512, 512), (*[int(255 * x) for x in LOOK["hair"]], 0)); x0, y0, x1, y1 = hair.PLACE["hair"]; hI.paste(u8(np.dstack([hc, ha])).resize((x1 - x0, y1 - y0), Image.LANCZOS), (x0, y0)); x0, y0, x1, y1 = hair.PLACE["lash"]; la = u8(gaussian_filter(li[..., 3], .6)).crop([int(v) for v in np.round(lb)]).resize((x1 - x0, y1 - y0), Image.LANCZOS); la = np.asarray(la, F32) / 255; h_, w_ = la.shape; X_, Y_ = np.meshgrid(np.arange(w_) / w_, np.arange(h_) / h_); la = la * np.where(Y_ < .58, 1 - np.clip((X_ - .53) / .12, 0, 1), 1);      # без стрелки у внешнего угла: это ресницы, не подводка
hI.paste(u8(np.dstack([np.zeros((*la.shape, 3)) + [.13, .095, .075], np.clip(la * (.95 if male else 1.15), 0, 1)])), (x0, y0)); bl.log("квадраты")
half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4; nh = half(nI); nh /= np.maximum(np.linalg.norm(nh, axis=2)[..., None], 1e-6); color = u8(cI); normal = u8(nh * .5 + .5); orm = u8(half(half(oI)))
# ---- уровни вдали ----
split = lambda f, k: [(x, f[np.array([y == x for y in mats])[k]]) for x in ("jacket", "body", "badge", "hair")]
def level(total, drop=(), w={}):
    fs, ks = [], []; have = {i: (PID == i).sum() for i in range(len(names)) if names[i] not in drop}; tot = sum(have.values())
    for i, c_ in have.items(): f = FA[PID == i]; r_ = min(1., total / tot * w.get(names[i], 1.)); g_ = simplify(V.astype(F32), N.astype(F32), U.astype(F32), f.astype(np.uint32), r_, .25) if r_ < .98 else f; fs.append(np.asarray(g_).reshape(-1, 3)); ks.append(np.full(len(fs[-1]), i))
    return split(np.concatenate(fs), np.concatenate(ks))
def far(want, most=1035):
    """Самая дальняя ступень. Мелкие куски упрощаются хуже, чем просят, поэтому у шестерых просим меньше, пока не уложимся в прежнего напарника (1 039)."""
    for _ in range(6):
        l = level(want, ("lash", "lining", "eye_l", "eye_r"), {"hair": 1.3, "head": .75, "hand_l": .5, "hand_r": .5}); n = sum(len(f) for _, f in l)
        if h.o["legacy"] or n <= most: break
        want -= (n - most) * 1.3 + 5
    return l
big = {"hair": 1.6 if male else 1.0, "head": .8}; lods = [split(FA, PID), level(3700 if h.o["legacy"] else 3300, ("lash", "lining"), big), far(1080 if h.o["legacy"] else 860)]; print("уровни", [sum(len(f) for _, f in l) for l in lods])
rg = h.rig; rg.bone("pack", "chest", Z["packc"]); assert rg.names == [str(x) for x in Z["bones"]]
common = dict(color=color, normal=normal, orm=orm); mt = {**({"jacket": dict(common)} if h.o["legacy"] else {"badge": dict(common)}), "body": dict(common), "hair": dict(color=hI, tag="hair-", rough=.55, alpha=.42, double=True)}; hI.save(f"out/map-{WHO}-hair.png"); color.save(f"out/map-{WHO}-color.png", compress_level=1); normal.save(f"out/map-{WHO}-normal.png", compress_level=1); orm.save(f"out/map-{WHO}-orm.png", compress_level=1)
with open(f"{D}/{WHO}-ready.pkl", "wb") as f: pickle.dump(dict(V=V, N=N, J=J, W=W, U=U, lods=lods, mats=mt, rig=rg, face=dict(blink=float(np.round(np.radians(h.blink), 3)), yaw=30, pitch=20), height=h.o["height"]), f)
bl.log("готово к экспорту")
