"""Кожа в развёртке MakeHuman: скан цвета + свои слои по точкам лица. Живое лицо: синяки под глазами, холод на носу и щеках, поры, щетина, обветренные губы, брови волосками.
    c, r, height = skin.paint(h)      карты S×S: цвет sRGB 0..1, шероховатость, рельеф в миллиметрах"""
import glob, os, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from kit.model import _raster; from kit.sdf import noise, voro, step, V as _v
from vira import human, src
Image.MAX_IMAGE_PIXELS = None; F = np.float32
def tex(d): return max([x for x in glob.glob(f"{src.D}/{d}/*") if x.lower().endswith((".png", ".jpg"))], key=os.path.getsize)
def sample(im, uv):
    H, W = im.shape[:2]; c = np.array([(1 - uv[:, 1]) * H - .5, uv[:, 0] * W - .5]); return np.stack([map_coordinates(im[..., k], c, order=1, mode="nearest") for k in range(im.shape[2])], 1)
def tri(faces, fuv): return np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)]), np.array([(f[0], f[i], f[i + 1]) for f in fuv for i in range(1, len(f) - 1)])
def field(h, S, box):
    """Точки и нормали тела в каждом пикселе развёртки. box = (u0, v0, u1, v1) — часть развёртки на картинке."""
    t, tu = tri(h.faces, h.fuv); u = (h.uv - [box[0], box[1]]) / [box[2] - box[0], box[3] - box[1]]; u = np.stack([u[:, 0], 1 - u[:, 1]], 1); k = ((u[tu] > -.02).all(2) & (u[tu] < 1.02).all(2)).all(1); t, tu = t[k], tu[k]; T = np.full((S, S), -1, np.int64); B = np.zeros((S, S, 3)); _raster(u, tu, S, 0., T, B); _raster(u, tu, S, 2.5, T, B); m = T >= 0; f = t[T[m]]; b = B[m][..., None]; from vira.mesh import vnormals; n = vnormals(h.v, tri(h.faces, h.fuv)[0]); P = (h.v[f] * b).sum(1); N = (n[f] * b).sum(1); N /= np.linalg.norm(N, axis=1)[:, None]; uv = (h.uv[tu[T[m]]] * b).sum(1); return m, P, N, uv
def age(h, P, p, c, H, L, Rr, tip, mo):
    """Возраст: морщины мягкими бороздами (глубина в мм) и тёплая тень в них. Точки линий — в метрах от глаза, рта и носа; рисунок свой, лицо несимметрично."""
    k = h.o["height"] / 1.75; q = P[:, :2]; front = step(P[:, 2], L[2] - .062, L[2] - .030); wob = .0007 * noise(p, 90, 71, 2); D_ = np.zeros(len(P)); S_ = np.zeros(len(P))
    def line(pts, w, deep, shade=1.):
        nonlocal D_, S_
        A = np.asarray(pts, float); A = np.array([(1 - t) ** 2 * A[0] + 2 * t * (1 - t) * A[1] + t * t * A[2] for t in np.linspace(0, 1, 13)]) if len(A) == 3 else A; d = np.full(len(P), 9.); T_ = np.zeros(len(P))
        near = np.linalg.norm(q - A.mean(0), axis=1) < np.linalg.norm(A - A.mean(0), axis=1).max() + .012; ix = np.where(near & (front > 0))[0]
        if not len(ix): return
        for i in range(len(A) - 1): a, b = A[i], A[i + 1]; ab = b - a; t = np.clip((q[ix] - a) @ ab / (ab @ ab), 0, 1); e = np.linalg.norm(q[ix] - a - t[:, None] * ab, axis=1) + wob[ix]; m = e < d[ix]; d[ix[m]] = e[m]; T_[ix[m]] = (i + t[m]) / (len(A) - 1)
        g = np.exp(-(d / w) ** 2) * np.sin(np.clip(T_, .02, .98) * np.pi) ** .5 * front; D_ += deep * g; S_ += shade * g
    for e, s, kk in ((L, 1, 1.), (Rr, -1, 1.15)):
        o = np.array([e[0] + s * .0185, e[1] - .001]); XY = lambda dx, dy, o=o: (o[0] + s * dx, o[1] + dy)
        for a, b, z in ((.0145, .0075, .8), (.0170, .0005, 1.), (.0150, -.0065, .9), (.0110, -.0115, .6)): line([XY(.0008, b * .18), XY(a * .5, b * .42), XY(a, b)], .00075, .16 * z * kk, .55 * z)      # лучики у глаз
        ey = lambda dx, dy: (e[0] + s * dx, e[1] + dy); line([ey(-.0125, -.0105), ey(-.001, -.0205), ey(.0150, -.0120)], .0010, .20 * kk, .55); line([ey(-.0105, -.0145), ey(.002, -.0275), ey(.0170, -.0180)], .0014, .14, .30)      # мешки
        w0 = np.array([s * .0165 + tip[0] * .5, tip[1] + .004]); line([w0, (s * .0285, tip[1] - .016), (s * (.0310 + .001 * kk), mo[1] - .006)], .0015, .30 * kk, .75); line([(s * .0268, mo[1] - .004), (s * .0295, mo[1] - .013), (s * .0275, mo[1] - .024)], .0014, .20 * kk, .45)      # от носа к углам рта и ниже
    for i, (dy, w, z) in enumerate(((.0430, .030, .45), (.0535, .036, .7))): y = L[1] + dy * k; line([(-w, y - .004), (.004 - .003 * i, y + .0045), (w * .92, y - .003)], .0011, .13 * z, .38 * z)      # лоб
    line([(-.0035, L[1] + .014), (-.0045, L[1] + .021), (-.0028, L[1] + .029)], .0009, .16, .5); line([(.0040, L[1] + .015), (.0046, L[1] + .020), (.0032, L[1] + .026)], .0009, .12, .4)
    for i in range(9): x = -.020 + .0050 * i; line([(x, mo[1] + .0075), (x * 1.04, mo[1] + .0105), (x * 1.08, mo[1] + .0140)], .0005, .07, .22)      # над губой
    for dy in (.060, .078): y = mo[1] - dy; D_ = D_ + .22 * np.exp(-((P[:, 1] - y - .25 * (P[:, 0] ** 2) / .05 + 2 * wob) / .0016) ** 2) * (P[:, 2] > h.rig.pos["neck"][2]); S_ = S_ + .35 * np.exp(-((P[:, 1] - y - .25 * (P[:, 0] ** 2) / .05 + 2 * wob) / .0018) ** 2) * (P[:, 2] > h.rig.pos["neck"][2])
    S_ = np.clip(S_ * .62, 0, 1)[:, None]; D_ = D_ * .66; blot = np.clip(noise(p, 75, 72, 3) - .18, 0, 1)[:, None]; return c * (1 - S_ * np.array([.20, .30, .30])) * (1 - blot * np.array([.10, .16, .19])), H - D_
def paint(h, S=2048, box=(.5, .3, 1., .8), at=None):
    """at=(точки, нормали, развёртка MakeHuman) — посчитать только в них и вернуть цвет, шероховатость и рельеф в мм без картинки."""
    m, P, N, uv = at if at else field(h, S, box); g = lambda c, s, w=1.: w * np.exp(-(((P - c) / s) ** 2).sum(1)); p = P.astype(F); male = h.who == "m"; L, Rr = h.eye["l"][0], h.eye["r"][0]; tip = h.v[np.argmax(h.v[:, 2] * (np.abs(h.v[:, 0]) < .02) * (h.v[:, 1] > L[1] - .07) * (h.v[:, 1] < L[1]))]; mo = np.array([tip[0] * .5, tip[1] - .034 * (h.o["height"] / 1.75), tip[2] - .016]); h.tip, h.mo = tip, mo
    im = np.asarray(Image.open(tex("mh/skins/" + h.o["skin"])).convert("RGB"), F) / 255; c = sample(im, uv); lum = c @ np.array([.3, .59, .11]); red = c[:, 0] - (c[:, 1] + c[:, 2]) / 2
    # губы: там, где в скане красное рядом со ртом
    base = np.median(c[(np.linalg.norm(P - (tip + [0, .10, -.03]), axis=1) < .03)], 0); lip = step(red - (base[0] - (base[1] + base[2]) / 2), .035, .11) * step(-np.linalg.norm((P - mo) / [.034, .017, .03], axis=1), -1.15, -.75); low = gaussian_noise = noise(p, 28, 3, 2)
    c = c * (1 - .72 * lip[:, None]) + (.72 * lip[:, None]) * (base * [.86, .64, .62])      # помада долой, остаётся тёплый тон кожи
    lum0 = np.median((c @ np.array([.3, .59, .11]))[P[:, 2] > L[2] - .03]); c = c / lum0 * (.70 if male else .735); gray = (c @ np.array([.3, .59, .11]))[:, None]; c = gray + (c - gray) * (.80 if male else .86)      # яркость лица общая для обоих, красноты меньше: в тёплом свете вагона её и так много
    # пятнистость: кровь под кожей не лежит ровно
    a, b = noise(p, 45, 11, 3), noise(p, 110, 12, 2); c = c * (1 + np.stack([.035 * a, .055 * a + .03 * b, .05 * a + .04 * b], 1))
    under = 0
    for e, s_ in ((L, 1), (Rr, -1)): under = under + g(e + [-s_ * .004, -.0155, .012], (.0135, .0062, .03)) * 1. + .55 * g(e + [-s_ * .0135, -.006, .012], (.006, .008, .03)) + .30 * g(e + [s_ * .002, .011, .014], (.015, .005, .03))
    under = np.clip(under, 0, 1.1)[:, None] * (.40 if male else .36); c = c * (1 - under * np.array([.30, .37, .27]))
    cold = np.clip(g(tip, (.014, .013, .016), 1.) + .55 * g(tip + [0, .012, -.006], (.011, .016, .02)) + .75 * (g(np.array([L[0] + .012, tip[1] + .004, L[2] - .006]), (.021, .017, .03)) + g(np.array([Rr[0] - .010, tip[1] + .002, Rr[2] - .006]), (.021, .017, .03))) + .4 * g(mo + [0, -.030, 0], (.012, .008, .02)), 0, 1.15); ear = step(np.abs(P[:, 0]), .070, .078) * step(-np.abs(P[:, 1] - L[1] + .012), -.045, -.03); cold = np.clip(cold * (1 + .5 * a + .4 * b) + .7 * ear, 0, 1.2)[:, None]; c = c * (1 - cold * np.array([.0, .085, .08]))
    lipk = lip * (1 + .0 * a); vert = noise(p, (900, 90, 200), 21, 2); c = c * (1 - lipk[:, None] * np.array([.05, .13, .11])) * (1 + (lipk * vert)[:, None] * np.array([.10, .14, .13])) + (lipk * step(noise(p, (260, 160, 200), 22, 2), .18, .36))[:, None] * np.array([.022, .018, .016])
    crease = g(mo + [0, .0012, .004], (.021, .0011, .02)); c = c * (1 - .45 * crease[:, None])
    # поры: ячейки около 0,8 мм, на носу и щеках крупнее
    d1, d2, rid = voro(p, 1050., 31); d3, _, _ = voro(p, 620., 32); zone = np.clip(.45 + .8 * g(tip + [0, .004, -.01], (.03, .02, .04)) + .35 * step(-(P[:, 1] - L[1]), .0, .02), .3, 1.2) * (1 - lip); pore = np.clip(1 - d1 * 2.3, 0, 1) * zone; big = np.clip(1 - d3 * 3.2, 0, 1) * zone; H = -.030 * pore - .035 * big + .012 * noise(p, 900, 33, 2) + .02 * noise(p, 380, 34, 2) - lipk * .02 * np.abs(vert); c = c * (1 - (.10 * pore + .09 * big))[:, None]
    c, H = age(h, P, p, c, H, L, Rr, tip, mo)
    # родинки и редкие веснушки
    rs = np.random.RandomState(5 if male else 9); fr = P[:, 2] > L[2] - .035; spots = 0; idx = np.where(fr)[0]
    for q in P[idx[rs.randint(0, len(idx), 3)]]: spots = spots + g(q, rs.uniform(.0008, .0016), rs.uniform(.35, .8))
    if not male: f1, _, f3 = voro(p, 210., 41); spots = spots + np.clip(1 - f1 * 3.4, 0, 1) * (f3 > .55) * .30 * np.clip(g(tip + [0, .016, -.02], (.04, .016, .04)), 0, 1)
    c = c * (1 - np.clip(spots, 0, 1)[:, None] * np.array([.38, .52, .58])); rough = .68 - .05 * np.clip(g(tip + [0, .02, -.005], (.012, .03, .02)) + g(tip + [0, .085, -.02], (.03, .02, .03)), 0, 1) + .16 * lip + .05 * a + .06 * pore
    if male:      # щетина трёх дней: подбородок, челюсть, усы, немного шеи
        jaw = step(-(P[:, 1] - (tip[1] - .010)), -.004, .012) * step(P[:, 2], L[2] - .095, L[2] - .060) * step(P[:, 1], mo[1] - .085, mo[1] - .045) * (1 - lip) * (1 - .75 * (g(mo + [.030, .014, .0], (.014, .017, .03)) + g(mo + [-.030, .014, .0], (.014, .017, .03)))); jaw = np.clip(jaw * (.72 + .5 * noise(p, 60, 51, 2)), 0, 1); s1, _, s3 = voro(p, (760, 520, 760), 52); hair = np.clip(1 - s1 * 2.9, 0, 1) * (s3 > .25) * jaw; c = c * (1 - .10 * jaw[:, None] * np.array([1., .92, .80])) * (1 - .38 * hair[:, None]); H = H + .05 * hair; rough = rough + .05 * jaw
        # короткие волосы на висках и затылке: видны между шапкой и ухом
        cap = step(P[:, 1], L[1] - .012, L[1] + .010) * step(np.abs(P[:, 0]), .058, .068) * step(-P[:, 2], -(L[2] - .030), -(L[2] - .044)) * (1 - ear) + step(-P[:, 2], -(L[2] - .105), -(L[2] - .125)) * step(P[:, 1], tip[1] - .050, tip[1] - .020); cap = np.clip(cap, 0, 1) * np.clip(.75 + .6 * noise(p, 70, 53, 2), 0, 1); q1 = noise(p, (900, 260, 900), 54, 2); hr_ = np.clip(cap * (.70 + .9 * q1), 0, .92)[:, None]; c = c * (1 - hr_) + hr_ * np.array([.200, .145, .105]) * (1 + .5 * q1)[:, None]; H = H + .10 * hr_[:, 0]; rough = rough + .12 * hr_[:, 0]
    # брови: форма с карточек MakeHuman, волоски свои; у парня прямее, хвост ниже
    # Своя дуга: начало над углом глаза, вершина за зрачком, хвост редеет. Волоски идут вдоль дуги, у начала вверх; одна бровь чуть выше.
    for e, s_, hi_ in ((L, 1, .0008), (Rr, -1, -.0004)):
        x = s_ * (P[:, 0] - e[0]); y = P[:, 1] - e[1]; t = (x + .0185) / .0440; u = np.clip(t, 0, 1); mid_ = .0195 + hi_ + .0062 * np.sin(np.pi * u ** 1.25 * .80) - .0030 * np.clip(u - .62, 0, 1) ** 1.2 / .38; wd = .0033 * (1 - .10 * (1 - u)) * (1 - .80 * np.clip((u - .45) / .55, 0, 1) ** 1.4); on = (np.abs(x) < .034) & (np.abs(y - .022) < .014) & (P[:, 2] > e[2] - .02); ix = np.where(on)[0]; ac_ = ((y - mid_) / wd)[ix]; al_ = t[ix] * .044; lean = al_ + ac_ * .0012 * (1 - 1.5 * u[ix]); z0 = 0 * al_
        fl = noise(np.stack([lean, y[ix] - .35 * al_, z0], 1).astype(F), (150, 1500, 1), 61, 2); fl2 = noise(np.stack([al_, ac_ * .003, z0], 1).astype(F), (150, 300, 1), 63, 2); hr = np.clip((1.10 - ac_ ** 2 * (.85 + .5 * fl2)) * (.80 + .62 * fl), 0, 1) * step(t[ix], -.02, .10) * step(-t[ix], -1.04, -.80) * .86; gr_ = np.clip(noise(np.stack([lean, y[ix] - .35 * al_, z0], 1).astype(F), (110, 1300, 1), 64, 2) - .12, 0, 1)[:, None]; col = np.array([.205, .155, .120]) * (1 - gr_) + gr_ * np.array([.52, .48, .44]); c[ix] = c[ix] * (1 - hr[:, None]) + hr[:, None] * col; H[ix] = H[ix] + .10 * hr; rough[ix] = rough[ix] + .12 * hr
    # подводка со скана долой: у век кожа не темнее соседней
    lm = c @ np.array([.3, .59, .11], F); md = float(np.median(lm[P[:, 2] > L[2] - .03]))
    for e, s_ in ((L, "l"), (Rr, "r")): w_ = step(-np.linalg.norm((P - e) / [1.25, 1., 1.], axis=1), -.0240, -.0170) * step(md * .80 - lm, 0, .10) * step(P[:, 1], e[1] + .013, e[1] + .010); c = c * (1 - .72 * w_[:, None]) + .72 * w_[:, None] * (c / np.maximum(lm, .02)[:, None]) * md * .74
    # кромка волос: корни и пушок на лбу и висках, край не как у шапки
    from vira import things; hv_, hq_, *_ = things.hairdo(h); from vira.mesh import tris as T3; from mathutils.bvhtree import BVHTree; tq = T3(hq_); w3_ = np.array([(i, j, 1 - i - j) for i in np.linspace(0, 1, 13) for j in np.linspace(0, 1, 13) if i + j <= 1.0001]); cl_ = (hv_[tq][:, None] * w3_[None, :, :, None]).sum(2).reshape(-1, 3); cl_ = cl_[(cl_[:, 2] > L[2] - .13)]; dh = cKDTree(cl_).query(P + [0, .004, .002], workers=4)[0]; sc_ = np.maximum(step(P[:, 1], L[1] + .008, L[1] + .034), step(-P[:, 2], -(L[2] - .050), -(L[2] - .066)) * step(P[:, 1], L[1] - .060, L[1] - .040)); fz = noise(p, (700, 130, 260), 81, 2); soft_ = noise(p, 130, 83, 2); fine_ = noise(p, (1500, 60, 500), 82, 1); root_ = np.clip(step(-dh, -.0075 - .0022 * soft_, -.0012) ** 1.25 * (.92 + .20 * fine_), 0, 1) * sc_; root_ = np.maximum(root_, sc_ * step(P[:, 1] - L[1], .075, .085) * 1.) * (1 - step(np.abs(P[:, 0]), .070, .078) * step(-np.abs(P[:, 1] - L[1] + .012), -.045, -.03)); rc = np.array([.235, .180, .140]) * (1 + .20 * fz)[:, None]; c = c * (1 - .96 * root_[:, None]) + .96 * root_[:, None] * rc; rough = rough + .1 * root_
    # край век: тёмная линия ресниц и влажный красноватый край
    from vira.mesh import vnormals
    for e, s_ in ((L, "l"), (Rr, "r")): q = P - e; rr = np.linalg.norm(q, axis=1); on = step(-(rr - h.eye[s_][1]), -.0022, -.0004) * (P[:, 2] > e[2]); c = c * (1 - .07 * on[:, None] * np.array([.8, 1., 1.]))
    if at: return np.clip(c, .01, 1), np.clip(rough, .3, .9), H
    out = np.zeros((S, S, 3), F) + c.mean(0); R_, H_ = np.full((S, S), .62, F), np.zeros((S, S), F); out[m] = np.clip(c, .01, 1); R_[m] = np.clip(rough, .3, .9); H_[m] = H; from scipy.ndimage import distance_transform_edt; ii = distance_transform_edt(~m, return_distances=False, return_indices=True); return out[ii[0], ii[1]], R_[ii[0], ii[1]], H_[ii[0], ii[1]]
def save(h, S=2048, box=(.5, .3, 1., .8)):
    c, r, H = paint(h, S, box); d = f"{src.KIT}/vira"; os.makedirs(d, exist_ok=True); Image.fromarray((c * 255 + .5).astype(np.uint8)).save(f"{d}/skin-{h.who}.png"); Image.fromarray((r * 255).astype(np.uint8)).save(f"{d}/skin-{h.who}-r.png"); np.save(f"{d}/skin-{h.who}-h.npy", H); Image.fromarray((np.clip(H / .3 + .5, 0, 1) * 65535).astype(np.uint16)).save(f"{d}/skin-{h.who}-h.png"); return d
