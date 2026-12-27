"""Вещи у насыпи, которые обобрали: python assets/models/src/props/strewn.py [cases crates tag coal]
Сначала sheets.py cases crates (листы sheet-case, sheet-crate). Blender не нужен. Ноль — середина низа закрытой вещи.
suitcase*-open: корпус разрезан по своим же кускам на дно и крышку, внутри подкладка, тряпьё и ямка от взятого. crate*-open: крышка на три доски, солома, гвозди.
coal: рассыпная куча угля по порциям (узлы lvl.*), без своих картинок: слои surf-train."""
import json, math, os, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from PIL import Image, ImageDraw, ImageFilter
import sheets as s; from sheets import F, Geo, step, mix, im, noise, ridged, turn
def wet(P, h=.12, k=.55):
    """Низ мокрый и тёмный: множитель цвета по высоте над землёй."""
    P = np.asarray(P, F); d = step(P[:, 1] + noise(P, 6., 77, 3) * .06, h, .01); return 1 - k * d[:, None] * np.array((1., .97, .90))
def pieces(P, I):
    """Номер связного куска для каждого треугольника."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    k = np.unique(np.round(P * 5000).astype(int), axis=0, return_inverse=True)[1].ravel(); e = k[I]; m = k.max() + 1; return connected_components(coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 2]])), (m, m)), False)[1][e[:, 0]]
def pick(G, m): P, N, U, C, I = G; u, i = np.unique(I[m], return_inverse=True); return P[u], N[u], U[u], C[u], i.reshape(-1, 3)
# ---------- треть листа sheet-case: ткань, подкладка, бирка (точки листа 768 x 512, полоса 256 x 512) ----------
CLOTH, LINE, TAG, CORD = (2, 2, 254, 188), (2, 196, 254, 380), (3, 387, 163, 487), (180, 396, 246, 480)
def reg(r, u, v): return np.stack([(512 + r[0] + s.pong(u) * (r[2] - r[0])) / 768, (r[1] + s.pong(v) * (r[3] - r[1])) / 512], -1)
def strip(col, I):
    """Лист чемоданов: слева прежний квадрат, справа новая полоса. Считаем вдвое крупнее, сжатие уменьшит."""
    q = 2; W, H = 256 * q, 512 * q; Y, X = np.mgrid[0:H, 0:W].astype(F) / q; p = np.stack([X, Y, X * 0], -1).reshape(-1, 3); n = lambda f, sd, o=4: noise(p, f, sd, o).reshape(H, W)
    C = np.ones((H, W, 3), F) * .3; O = np.ones((H, W, 3), F) * np.array((1, .8, 0), F); h = np.zeros((H, W), F); sc = lambda k: np.asarray(Image.open(f"{s.scans.get('cloth')}/{k}.jpg").convert("RGB").resize((W, W), Image.LANCZOS), F) / 255; L = sc("color"); L = L / L.mean((0, 1))
    a = slice(0, 192 * q)      # ткань: полотно, заломы и подтёки; цвет дают вершины
    fold = ridged(np.stack([X * .013 + n(.02, 5) * .5, Y * .021, X * 0], -1).reshape(-1, 3), 1., 3, 4).reshape(H, W); C[a] = (np.array((.66, .64, .60), F) * L[a] * (.72 + .5 * fold[a])[..., None] * (1 - .35 * step(n(.02, 9), .05, .3))[a][..., None]); h[a] = fold[a] * 7 + n(.12, 6)[a] * 1.2; O[a, :, 1] = .86; O[a, :, 0] = .6 + .4 * step(fold[a], .1, .6)
    a = slice(192 * q, 384 * q)      # подкладка: бумага в клетку, пожелтела, снизу размокла
    c = np.ones((H, W, 3), F) * np.array((.47, .40, .29), F); g = (np.abs((X % 16) - 8) < 1.1) | (np.abs((Y % 16) - 8) < 1.1); g2 = (np.abs((X % 16) - 12) < .6) | (np.abs((Y % 16) - 12) < .6); c = mix(c, np.array((.27, .15, .12), F), g * .55); c = mix(c, np.array((.20, .25, .26), F), g2 * .5); st = step(n(.018, 21), -.02, .06); ed = step(np.abs(n(.018, 21) - .01), .035, .0); c = c * .82 * (1 - .24 * st - .22 * ed)[..., None] * (1 + n(.2, 22) * .25)[..., None]; tear = step(n(.03, 23), .27, .30); c = mix(c, np.array((.20, .145, .095), F), tear); C[a] = c[a]; h[a] = (n(.05, 24) * 3 - tear * 1.5)[a]; O[a, :, 1] = (.82 - .30 * st)[a]
    # бирка: картон, дырка с ободком, две строки чернил, которые смыло. Букв тут нет: ведём петли и размываем
    k = 8; tw, th = 160, 100; J = Image.new("L", (tw * k, th * k), 0); d = ImageDraw.Draw(J); r = np.random.RandomState(4)
    for y0, x0, x1 in ((49, 18, 128), (76, 26, 142)):
        x = np.linspace(0, 1, 420); m = r.uniform(.5, 1.4, 40); amp = np.interp(x, np.linspace(0, 1, 40), m); gap = np.interp(x, np.linspace(0, 1, 14), r.uniform(0, 1, 14)); f = np.cumsum(np.interp(x, np.linspace(0, 1, 30), r.uniform(.75, 1.3, 30))) * .32; px = x0 + (x1 - x0) * x + 2.6 * np.sin(f + 1.1); py = y0 - 5.2 * amp * np.sin(f) - (amp > 1.15) * 5
        for i in range(len(x) - 1):
            if gap[i] > .12: d.line([(px[i] * k, py[i] * k), (px[i + 1] * k, py[i + 1] * k)], fill=255, width=int(k * (1.3 + .8 * abs(math.sin(f[i])))))
    ink = np.asarray(J.resize((tw * q, th * q), Image.LANCZOS), F) / 255; blur = lambda A, sx: np.asarray(im(A).filter(ImageFilter.GaussianBlur(sx)), F)[..., 0] / 255 if A.ndim == 3 else np.asarray(Image.fromarray((np.clip(A, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(sx)), F) / 255
    run = ink.copy(); t = np.zeros_like(ink)
    for y in range(1, th * q): t[y] = np.maximum(t[y - 1] * .955, ink[y]); 
    yy, xx = np.mgrid[0:th * q, 0:tw * q].astype(F) / q; pp = np.stack([xx, yy, xx * 0], -1).reshape(-1, 3); nn = lambda f, sd: noise(pp, f, sd, 4).reshape(yy.shape); streak = step(noise(np.stack([xx * .22, yy * .012, xx * 0], -1).reshape(-1, 3), 1., 31, 3).reshape(yy.shape), -.05, .25); wash = step(nn(.035, 33), -.16, .10)
    I2 = np.clip(ink * (1 - .92 * wash) * .55 + blur(ink, 2.6 * q) * .80 + blur(t * streak, 1.2 * q) * .50, 0, 1)
    pap = np.array((.60, .53, .39), F) * (1 + nn(.25, 34) * .18)[..., None]; e = np.minimum.reduce([xx, yy, tw - xx, th - yy]); pap = pap * (1 - .5 * step(e + nn(.12, 35) * 9, 9, 1))[..., None]; ring = step(np.abs(nn(.022, 36) - .04), .022, 0); pap = pap * (1 - .22 * ring - .16 * step(nn(.022, 36), .04, .10))[..., None]; pap = mix(pap, np.array((.10, .085, .17), F), I2 * .92)
    rr = np.hypot(xx - 80, yy - 14); pap = mix(pap, np.array((.30, .17, .08), F), step(rr, 9.2, 8.2)); pap = pap * (1 - .93 * step(rr, 4.6, 3.8))[..., None]; y0, x0 = (TAG[1] - 0) * q, TAG[0] * q; C[y0 - 3 * q:y0 + th * q + 3 * q, 0:x0 + tw * q + 3 * q] = (.36, .31, .23); C[y0:y0 + th * q, x0:x0 + tw * q] = pap; O[y0:y0 + th * q, x0:x0 + tw * q, 1] = .62
    y, x = slice(388 * q, 492 * q), slice(172 * q, 254 * q); C[y, x] = np.array((.42, .34, .22), F) * (.75 + .35 * np.sin((X + Y)[y, x] * 1.1))[..., None]
    d0, d1 = np.gradient(h); N = np.dstack([-d1, d0, np.ones_like(h) * 1.6]); N = N / np.linalg.norm(N, axis=2)[..., None]; N[:192 * q, :, :2] += (sc("normal")[:192 * q, :, :2] * 2 - 1) * .5; N = N / np.linalg.norm(N, axis=2)[..., None] * .5 + .5; O[..., 0] = np.clip(O[..., 0], 0, 1); up = lambda A: np.asarray(im(A).resize((512 * q, 512 * q), Image.LANCZOS), F) / 255
    return {k: im(np.hstack([up(a), b])) for k, a, b in (("color", col, C), ("normal", I["normal"], N), ("orm", I["orm"], O))}
# ---------- открытый чемодан ----------
def rrect(x, y0, y1, r, n=5):
    o = []
    for cx, cy, a in ((x - r, y1 - r, 0), (-x + r, y1 - r, 90), (-x + r, y0 + r, 180), (x - r, y0 + r, 270)): t = np.radians(a + np.linspace(0, 90, n)); o.append(np.stack([cx + r * np.cos(t), cy + r * np.sin(t)], 1))
    o = np.concatenate(o); return np.vstack([o, o[:1]])
def lining(g, z, zf, back, T):
    """Внутренность половины: ободок, стенки, дно. z — плоскость разъёма, zf — дно, back — куда смотрит нутро (+1/-1 по z)."""
    a, b, c = rrect(.341, .021, .531, .035), rrect(.331, .031, .521, .030), rrect(.326, .036, .516, .030); m = len(a); up = np.array((0, 0, back), F); cen = np.array((0, .276)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(b, axis=0), axis=1))]; at = lambda q, zz: np.hstack([q, np.full((len(q), 1), zz)]); inn = lambda q: at((cen - q) / np.linalg.norm(cen - q, axis=1)[:, None], 0)
    along = lambda q: (q.sum(1) + .31) / 1.18      # без сгиба зеркала посреди стенки
    def put(P, N, U, C, I): g.add(P @ T[0].T + T[1], N @ T[0].T, U, C, I)
    I = np.array([t for i in range(m - 1) for t in ((i, i + 1, m + i + 1), (i, m + i + 1, m + i))]); put(np.vstack([at(a, z), at(b, z)]), np.tile(up, (2 * m, 1)), np.vstack([reg(LINE, L * 2, L * 0 + .95), reg(LINE, L * 2, L * 0 + 1.)]), np.ones((2 * m, 3)) * .42, I)
    put(np.vstack([at(b, z), at(c, zf)]), np.vstack([inn(b), inn(c)]), np.vstack([reg(LINE, along(b), L * 0 + .02), reg(LINE, along(b), L * 0 + abs(z - zf) / .5)]), np.vstack([np.ones((m, 3)) * .95, np.ones((m, 3)) * .45]), I)
    q = np.vstack([c[:-1], cen + (c[:-1] - cen) * .82, cen[None]]); k = m - 1; I = [t for i in range(k) for j in [(i + 1) % k] for t in ((i, j, k + j), (i, k + j, k + i), (k + i, k + j, 2 * k))]; put(at(q, zf), np.tile(up, (len(q), 1)), reg(LINE, (q[:, 0] + .33) / .66, (q[:, 1] - .03) / .5), np.r_[np.full(k, .45), np.full(k + 1, .92)][:, None] * np.ones(3), I)
RAG = dict(linen=(.50, .46, .38), wool=(.27, .30, .29), blue=(.17, .21, .29), red=(.36, .13, .10), brown=(.33, .25, .18))
LOOK = (dict(open=106, hole=(.13, -.03, .115, .085, 8), rags=("linen", "blue", "wool"), seed=1), dict(open=121, hole=(-.12, .02, .10, .12, -14), rags=("wool", "linen", "red"), seed=2), dict(open=183.4, hole=(.02, -.06, .15, .075, 5), rags=("blue", "brown", "linen"), seed=3), dict(open=101, hole=(-.15, -.04, .09, .10, 20), rags=("brown", "wool", "linen"), seed=4))
def opened(i):
    id = "suitcase" + (f"-{i}" if i else ""); G = s.raw(f"out/raw/{id}.dry.glb"); k = np.array((1., .74, .86, .92))[i]; o = LOOK[i]; P, N, U, C, I = (*G[:4], G[4]); P = P / k; lab = pieces(P * k, I); lid = np.zeros(len(I), bool)
    for l in np.unique(lab): q = P[I[lab == l].ravel()][:, 2]; lid[lab == l] = q.min() > 0 and (q.min() + q.max()) / 2 > .016
    A = np.array(((-1, 0, 0), (0, 0, 1), (0, 1, 0)), float); a0 = np.array((0, .1175, -.276)); hinge = np.array((0, .1325, -.262)); R = turn(x=-o["open"]); g = Geo(); base = (A, a0); top = (R @ A, R @ (a0 - hinge) + hinge)
    for m, (M, t) in ((~lid, base), (lid, top)): p, n, u, c, ix = pick((P, N, U, C, I), m); g.add(p @ M.T + t, n @ M.T, u, c, ix)
    lining(g, .0140, -.0975, 1, base); lining(g, .0180, .0900, -1, top)
    r = np.random.RandomState(o["seed"]); hx, hz, ha, hb, hr = o["hole"]; ca, sa = math.cos(math.radians(hr)), math.sin(math.radians(hr)); FLO = .0205
    def pile(x, z, sd=0):
        """Высота тряпья над дном: заломы, у стенок ниже, на месте взятого — до дна."""
        q = np.stack([x, x * 0 + sd * 1.7 + o["seed"], z], -1).astype(F).reshape(-1, 3); w = noise(q, 5., 3, 2).reshape(x.shape); f = ridged(np.stack([q[:, 0] * 5 + w.ravel() * 1.3, q[:, 1], q[:, 2] * 7 + w.ravel()], -1).astype(F), 1., 8 + sd, 3).reshape(x.shape); h = .040 + .030 * noise(q, 4., 11, 2).reshape(x.shape) + .052 * f
        dx, dz = (x - hx) * ca + (z - hz) * sa, -(x - hx) * sa + (z - hz) * ca; d = np.hypot(np.maximum(np.abs(dx) - ha + .02, 0), np.maximum(np.abs(dz) - hb + .02, 0)) - .02 + noise(q, 14., 5, 2).reshape(x.shape) * .02; e = step(d, .0, .045); return h * e - .012 * (1 - e)
    def cloth(X, Z, Y, c, uvs, shade=1.):
        Q = np.stack([X, Y, Z], -1); du, dv = np.gradient(Q, axis=0), np.gradient(Q, axis=1); n = np.cross(du, dv); n /= np.linalg.norm(n, axis=2)[..., None] + 1e-9; n *= np.sign(n[..., 1:2].mean()) or 1; pad = np.pad(Y, 1, mode="edge"); mean = (pad[:-2, 1:-1] + pad[2:, 1:-1] + pad[1:-1, :-2] + pad[1:-1, 2:]) / 4; ao = np.clip(1 + (Y - mean) * 38, .38, 1.) * (.45 + .55 * step(Y, .015, .09)); K = np.array(c)[None, None] * (ao * shade)[..., None] * np.array((.93, .97, 1.)); g.grid(Q, n, reg(CLOTH, uvs[0], uvs[1]), np.clip(K, 0, 1))
    z, x = np.meshgrid(np.linspace(-.238, .238, 13), np.linspace(-.324, .324, 18), indexing="ij"); cloth(x, z, FLO + pile(x, z), np.array(RAG[o["rags"][0]]) * .8, ((x + .33) / .66, (z + .245) / .49))
    side = -1 if hx > 0 else 1; lay = [(side * .17, -.06, .30, .30, r.uniform(-25, 25)), (side * .205, .19, .17, .34, r.uniform(-14, 14)), (-side * .20, .13 if hz < .05 else -.15, .20, .20, r.uniform(20, 60))]
    for j, ((x0, z0, w, d, a), nm) in enumerate(zip(lay, (o["rags"][1], o["rags"][2], o["rags"][1]))):
        v, u = np.meshgrid(np.linspace(-.5, .5, 12), np.linspace(-.5, .5, 10), indexing="ij"); wob = noise(np.stack([u, v, u * 0 + j], -1).astype(F).reshape(-1, 3), 2.2, 40 + o["seed"] + j, 2).reshape(u.shape); a = math.radians(a); lx, lz = u * w * (1 + wob * .25), v * d * (1 + wob * .2); X = np.clip(x0 + lx * math.cos(a) + lz * math.sin(a), -.322, .322); Z = np.maximum(z0 - lx * math.sin(a) + lz * math.cos(a), -.236); ed = step(np.maximum(np.abs(u), np.abs(v)), .36, .5); Y = FLO + np.maximum(pile(X, Z, j + 1), pile(X, Z)) + .013 + .007 * j - .018 * ed
        ov = np.clip(Z - .262, 0, 9); rim = step(Z, .215, .245); Y = np.where(Z > .262, .1415 - ov * .985 + wob * .006, Y * (1 - rim) + (np.maximum(Y, .1400 + .006 * np.abs(wob))) * rim); Z = np.where(Z > .262, .268 + ov * .10 + .012 * np.sin(u * 13 + j) * step(ov, 0, .06), Z); Y = np.maximum(Y, .004); cloth(X, Z, Y, RAG[nm], (u * w / .5 + .5, v * d / .37 + .5))
    P, N, U, C, I = g.out(); P = P * k; s.mesh(id + "-open", "sheet-case", P, N, U, C * wet(P, .07, .5), I)
def cases(): [opened(i) for i in range(4)]
def tube(g, pts, r, uvr, c, n=4):
    pts = np.asarray(pts, float); t = np.gradient(pts, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; a = np.cross(t, (.3, .2, 1.)); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(t, a); th = np.linspace(0, 2 * np.pi, n + 1); nn = a[:, None] * np.cos(th)[None, :, None] + b[:, None] * np.sin(th)[None, :, None]; g.grid(pts[:, None] + nn * r, nn, reg(uvr, np.tile(th / 6.3, (len(pts), 1)), np.tile(np.linspace(0, 1, len(pts))[:, None], (1, n + 1))), np.ones((len(pts), n + 1, 3)) * c)
def tag():
    """Целый чемодан с биркой на ручке. Повёрнут стороной с ручкой к +Z, чтобы бирка висела на лицевой стенке."""
    P, N, U, C, I = s.raw("out/raw/suitcase.dry.glb"); f = np.array((-1, 1, -1)); g = Geo(); g.add(P * f, N * f, U, C, I); w, h = .118, .074; a = math.radians(-5); top = np.array((.012, .512, .1235)); v, u = np.meshgrid(np.linspace(0, 1, 5), np.linspace(-.5, .5, 9), indexing="ij"); z = .010 * (2 * u) ** 2 + .006 * v ** 2 + .003 * np.sin(u * 7 + v * 3); x, y = u * w, -(v - .14) * h; Q = np.stack([top[0] + x * math.cos(a) - y * math.sin(a), top[1] + x * math.sin(a) + y * math.cos(a), top[2] + z], -1); n = np.cross(np.gradient(Q, axis=1), np.gradient(Q, axis=0)); n /= np.linalg.norm(n, axis=2)[..., None]; n *= np.sign(n[..., 2:].mean())
    g.grid(Q, n, reg(TAG, u + .5, v), np.ones_like(Q)); g.grid(Q - n * .0012, -n, reg(TAG, u * .1 + .1, v * .1 + .05), np.ones_like(Q) * .5)
    for dx in (-.007, .008): tube(g, [top + (0, 0, .002), (top[0] + dx * .6, .531, .1215), (top[0] + dx, .550, .108), (top[0] + dx * 1.2, .565, .088), (top[0] + dx, .562, .070), (top[0] + dx, .548, .066)], .0016, CORD, .8)
    P, N, U, C, I = g.out(); s.mesh("suitcase-tag", "sheet-case", P, N, U, C * np.where(np.arange(len(P))[:, None] < len(s.raw("out/raw/suitcase.dry.glb")[0]), wet(P), 1), I)
# ---------- вскрытый ящик ----------
def crates():
    for n, i in (("crate", 0), ("crate-1", 1)): crate(n, i)
def crate(n, i):
    P, N, U, ix, M = s.read(f"out/raw/{n}.glb"); I = ix.reshape(-1, 3); U = U.copy(); U[:, 0] = U[:, 0] / 2 + i * .5; lab = pieces(P, I); r = np.random.RandomState(5 + i); g = Geo(); fn = N[I].mean(1); ytop = .336 if i == 0 else .251
    lidt = (lab == 0 if i == 0 else lab == 5) & (fn[:, 1] > .9) & (P[I][..., 1].mean(1) > ytop - .012); q = np.unique(I[lidt]); K, *_ = np.linalg.lstsq(np.c_[P[q][:, [0, 2]], np.ones(len(q))], U[q], rcond=None); err = np.abs(np.c_[P[q][:, [0, 2]], np.ones(len(q))] @ K - U[q]).max(); print(n, "крышка", int(lidt.sum()), "развёртка мимо на", round(float(err), 4))
    lo, hi = P[I[lab == (0 if i == 0 else 5)].ravel()].min(0), P[I[lab == (0 if i == 0 else 5)].ravel()].max(0); drop = np.isin(lab, (0, 10, 11, 13)) if i == 0 else lidt; keep = pick((P, N, U, np.ones_like(P), I), ~drop); g.add(*keep); y1 = .3055 if i == 0 else .2505; t = .026 if i == 0 else .020; lo = lo + (.001, 0, .001); hi = hi - (.001, 0, .001); long = 2 if i == 0 else 0; wid = 2 - long; mid = (lo + hi) / 2
    def uvl(x, z): return np.c_[np.clip(x, lo[0] + .02, hi[0] - .02), np.clip(z, lo[2] + .02, hi[2] - .02), np.ones(len(x))] @ K
    rect = lambda u0, v0, u1, v1: lambda x, z: np.c_[u0 + (u1 - u0) * np.clip((z - lo[2]) / (hi[2] - lo[2]), .03, .97), v0 + (v1 - v0) * np.clip((x - lo[0]) / (hi[0] - lo[0]), .02, .98)]; uvw = uvl      # uvw — голое дерево для нутра и соломы
    if i: uvl = uvw = rect(.628, .635, .712, .945)      # на верхе военного ящика впечатаны ручки, крашеная стенка блестит железом: доскам идёт голое дерево
    a, b = np.array((lo[0], lo[2])), np.array((hi[0], hi[2])); out = np.array(((a[0], a[1]), (b[0], a[1]), (b[0], b[1]), (a[0], b[1]))); inn = out + np.sign((a + b) / 2 - out) * t; yb = .045
    for j in range(4):
        e = (j + 1) % 4; nr = np.array(((0, 0, 1), (-1, 0, 0), (0, 0, -1), (1, 0, 0)), float)[j]; q = np.array([(*o[[0]], y, *o[[1]]) for o, y in ((out[j], y1), (out[e], y1), (inn[e], y1), (inn[j], y1))]); g.add(q, np.tile((0, 1, 0), (4, 1)), uvl(q[:, 0], q[:, 2]), np.ones((4, 3)) * .8, [(0, 1, 2), (0, 2, 3)])
        q = np.array([(o[0], y, o[1]) for o, y in ((inn[j], y1), (inn[e], y1), (inn[e], yb), (inn[j], yb))]); L = np.linalg.norm(inn[e] - inn[j]); uu = np.array((-.5, .5, .5, -.5)) * L * .95; vv = np.array((.5, .5, -.5, -.5)) * .22; Q = np.zeros((4, 2)); Q[:, 0 if long == 0 else 1] = uu; Q[:, 1 if long == 0 else 0] = vv; g.add(q, np.tile(nr, (4, 1)), uvw(mid[0] + Q[:, 0], mid[2] + Q[:, 1]), np.array((.62, .62, .25, .25))[:, None] * np.ones(3), [(0, 1, 2), (0, 2, 3)])
    # солома: постель с ямкой и стебли поверх
    STRAW = np.array((1., .90, .52)); mx, mz = (inn[1][0] - inn[0][0]) / 2 - .001, (inn[2][1] - inn[1][1]) / 2 - .001; depth = y1 - .075
    def bed(x, z): q = np.stack([x, x * 0 + i, z], -1).astype(F).reshape(-1, 3); w = noise(q, 6., 3 + i, 3).reshape(x.shape); d = np.hypot((x - mid[0]) / mx * 1.5, (z - mid[2]) / mz * 1.5 - .15); return depth + w * .06 - .105 * step(d, 1.05, .25) + .02 * step(np.maximum(np.abs(x - mid[0]) / mx, np.abs(z - mid[2]) / mz), .7, 1.)
    zz, xx = np.meshgrid(np.linspace(-mz, mz, 15 if long == 2 else 10) + mid[2], np.linspace(-mx, mx, 10 if long == 2 else 16) + mid[0], indexing="ij"); Y = bed(xx, zz); Q = np.stack([xx, Y, zz], -1); nn = np.cross(np.gradient(Q, axis=0), np.gradient(Q, axis=1)); nn /= np.linalg.norm(nn, axis=2)[..., None]; g.grid(Q, nn, uvw(xx.ravel(), zz.ravel()).reshape(*xx.shape, 2), STRAW * (.38 + .32 * r.rand(*xx.shape))[..., None])
    def blade(c, a, tilt, L, w, k, arc):
        t_ = np.linspace(-.5, .5, 2); d = np.array((math.cos(a) * math.cos(tilt), math.sin(tilt), math.sin(a) * math.cos(tilt))); sd = np.array((-math.sin(a), 0, math.cos(a))); p = np.array(c) + t_[:, None] * L * d + np.array((0, arc * .2, 0)); Q = np.stack([p - sd * w / 2, p + sd * w / 2], 1); n_ = np.tile(np.array((0, 1, 0)) + sd * r.uniform(-.5, .5), (2, 2, 1)); u0 = mid[[0, 2]] + r.uniform(-.25, .25, 2) * (hi - lo)[[0, 2]]; uvq = np.zeros((4, 2)); uvq[:, 0 if long == 0 else 1] = np.repeat(t_, 2) * L; uvq[:, 1 if long == 0 else 0] = np.tile((-.5, .5), 2) * w; g.grid(Q, n_ / np.linalg.norm(n_, axis=2)[..., None], uvw(u0[0] + uvq[:, 0], u0[1] + uvq[:, 1]).reshape(2, 2, 2), np.ones((2, 2, 3)) * STRAW * k)
    for j in range(170): x, z = r.uniform(-.93, .93) * mx + mid[0], r.uniform(-.93, .93) * mz + mid[2]; L = r.uniform(.07, .17); x = np.clip(x, mid[0] - mx + .02, mid[0] + mx - .02); blade((x, float(bed(np.array([x]), np.array([z]))[0]) + r.uniform(.003, .020), z), r.uniform(0, 6.28), r.normal(0, .16), L, r.uniform(.0035, .006), r.uniform(.62, 1.), r.uniform(-.02, .05))
    # крышка: три доски вдоль ящика; первая держится, вторая прислонена, третья лежит гвоздями вверх
    orm = M["orm"]; T = U[I].mean(1) * (2, 1) - (i, 0); px = (np.clip(T, 0, .999) * orm.shape[0]).astype(int); mt = orm[px[:, 1], px[:, 0], 2]; iron = U[I[mt.argmax()]].mean(0); print(n, "металл", round(float(mt.max()), 2))
    Lh = (hi[long] - lo[long]) / 2; Wd = (hi[wid] - lo[wid]); bw = Wd / 3 - .004; th = .018
    def board(j, M3, at, nails, jag):
        """Доска j крышки. Свои оси: x поперёк, y вверх, z вдоль."""
        k = 7; e = np.linspace(-.5, .5, k) * bw; z1 = Lh - (r.uniform(0, .055, k) if jag else r.uniform(0, .004, k)); z0 = -Lh + r.uniform(0, .004, k); cx = lo[wid] + (j + .5) * Wd / 3
        def uvb(x, z): return uvl(cx + x, mid[2] + z) if long == 2 else uvl(mid[0] + z, cx + x)
        def ad(p, n_, I_, c=1.): p = np.asarray(p, float); g.add(p @ M3.T + at, np.tile(np.array(n_, float) @ M3.T, (len(p), 1)), uvb(p[:, 0], p[:, 2]), np.ones((len(p), 3)) * c, I_)
        A, B = np.stack([e, e * 0, z0], 1), np.stack([e, e * 0, z1], 1); I_ = [t for q in range(k - 1) for t in ((q, q + 1, k + q + 1), (q, k + q + 1, k + q))]; o = np.array((0, th, 0)); ad(np.vstack([A, B]) + o, (0, 1, 0), I_); ad(np.vstack([A, B]), (0, -1, 0), I_, .8); ad(np.vstack([A, A + o]), (0, 0, -1), I_, .7); ad(np.vstack([B, B + o]), (0, 0, 1), I_, 1.)
        for q, sg in ((0, -1), (k - 1, 1)): ad(np.array([A[q], B[q], B[q] + o, A[q] + o]), (sg, 0, 0), [(0, 1, 2), (0, 2, 3)], .7)
        for x, z in nails:
            t_ = np.linspace(0, 1, 4); Ln = r.uniform(.034, .046); bx, bz = r.uniform(-.014, .014, 2); c = np.stack([x + bx * t_ ** 2, .002 - Ln * t_, z + bz * t_ ** 2], 1); a_ = np.linspace(0, 2 * np.pi, 5); nn_ = np.stack([np.cos(a_), a_ * 0, np.sin(a_)], 1); Q = c[:, None] + nn_[None] * (np.array((.0022, .0021, .0018, .0003))[:, None, None]); g.grid(Q @ M3.T + at, np.broadcast_to(nn_[None], Q.shape) @ M3.T, np.broadcast_to(iron, (4, 5, 2)), np.ones((4, 5, 3)) * .9)
            hd = np.array([(x + .005 * math.cos(q), th + .0015, z + .005 * math.sin(q)) for q in np.arange(6) * math.pi / 3] ); g.add(hd @ M3.T + at, np.tile(np.array((0, 1, 0)) @ M3.T, (6, 1)), np.broadcast_to(iron, (6, 2)), np.ones((6, 3)) * .6, [(0, q, q + 1) for q in range(1, 5)])
    ends = [(sx * bw * .28, sz * (Lh - .03)) for sx in (-1, 1) for sz in (-1, 1)]; D = np.eye(3) if long == 2 else turn(y=90); W_ = np.array((1, 0, 0)) if long == 2 else np.array((0, 0, 1)); sg = 1 if long == 2 else -1; q0 = D @ np.array((1., 0, 0)); sg = 1 if q0 @ W_ > 0 else -1; ctr = np.array((mid[0], 0, mid[2]))
    if i:      # у исходного военного ящика верха нет: закрытому прибиваем три доски
        full, g = g, Geo(); g.add(P, N, U, np.ones_like(P), I); [board(j, D, ctr + W_ * sg * (j - 1) * Wd / 3 + (0, y1 + .001, 0), [], False) for j in range(3)]; p_, n_, u_, c_, i_ = g.out(); s.mesh(n, "sheet-crate", p_, n_, u_, c_ * wet(p_), i_); g = full
    board(0, turn(y=1.6) @ D, ctr + W_ * (-Wd / 2 + bw / 2 + .004) + (0, y1 + .002, 0), ends[:2], False)
    ln = math.degrees(math.atan2(y1 * .92, .075)); X = D @ turn(z=-sg * (180 - ln) if False else sg * -ln); half = bw / 2; ang = math.radians(ln)      # прислонена длинной кромкой к боку
    reach = Wd / 2 + .010 + th; board(1, turn(y=-4) @ D @ turn(z=-sg * 62), ctr + W_ * (reach + .030) + np.array((0, half * math.sin(math.radians(62)) + .002, 0)), ends[1:3], True)
    board(2, turn(y=19) @ D @ turn(z=180), ctr + W_ * (reach + .235) + np.array((0, th + .002, 0)) + (D @ np.array((0, 0, 1.))) * .05, ends, True)
    for j in range(26): p = ctr + W_ * r.uniform(Wd / 2 + .03, Wd / 2 + .34) + (D @ np.array((0, 0, 1.))) * r.uniform(-.75, .75) * Lh; blade((p[0], r.uniform(.004, .012), p[2]), r.uniform(0, 6.28), r.normal(0, .03), r.uniform(.07, .16), r.uniform(.004, .006), r.uniform(.45, .75), .008)
    for j in range(9): p = ctr + W_ * (Wd / 2 - t / 2) + (D @ np.array((0, 0, 1.))) * r.uniform(-.8, .8) * Lh; blade((p[0], y1 + .006, p[2]), math.atan2(W_[2], W_[0]) + r.normal(0, .5), -.25, r.uniform(.09, .15), .005, r.uniform(.7, 1.), .03)
    P, N, U, C, I = g.out(); s.mesh(n + "-open", "sheet-crate", P, N, U, C * wet(P), I)
# ---------- уголь по порциям ----------
COAL, SOOT, GLOSS, TILE = 12, 5, 15, .45      # слои surf-train: уголь (в surface.ts он нарочно без блеска), закопчённая краска — скол чуть светлее, чёрный бакелит — редкая блестящая грань; TILE — метров на плитку
FACES = np.array(((0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)))
def chunk(r, size):
    """Откатившийся кусок целиком: брус с косыми гранями, 12 треугольников."""
    c = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float); c *= 1 + r.uniform(-.38, .10, (8, 3)); c *= np.array((r.uniform(.9, 1.25), r.uniform(.60, .85), r.uniform(.70, 1.))) * size / 2; R = turn(r.uniform(-28, 28), r.uniform(0, 360), r.uniform(-28, 28)); c = c @ R.T; c[:, 1] -= c[:, 1].min(); return c[FACES]
def coal():
    """Рассыпная куча: три осыпи бок о бок, каждый удар уносит одну; полная — до 600 треугольников. Своих картинок нет: слои surf-train, уголь тот же, что в рубке и тендере."""
    r = np.random.RandomState(21); nodes = []; ND = 3; C0 = ((-.30, -.16), (.36, -.10), (.02, .28)); H = (.25, .20, .30); RX = (.50, .46, .50); RZ = (.44, .42, .42)
    def flat(g, T, k, L):
        """Плоские грани: у каждого треугольника свои вершины, развёртка — по главной оси грани."""
        T = np.asarray(T, float); n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-12; P = T.reshape(-1, 3); ax = np.abs(n).argmax(1).repeat(3); uv = np.where((ax == 0)[:, None], P[:, [2, 1]], np.where((ax == 1)[:, None], P[:, [0, 2]], P[:, [0, 1]])) / TILE + r.uniform(0, 1, 2); put(g, P, n.repeat(3, 0), uv, np.repeat(k, 3), np.repeat(L, 3))
    def put(g, P, N, U, k, L): C = np.ones((len(P), 4)) * k[:, None]; C[:, 3] = L / 255; g.P.append(P); g.N.append(N); g.U.append(U); g.C.append(C); g.I.append(np.arange(len(P)).reshape(-1, 3) + g.n); g.n += len(P)
    def lump(g, c, size, sink):
        T = chunk(r, size) + c - (0, sink * size, 0); f = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); bad = (f * (T.mean(1) - T.mean((0, 1)))).sum(1) < 0; T[bad] = T[bad][:, ::-1]; f[bad] *= -1; T = T[np.argsort(f[:, 1] / np.linalg.norm(f, axis=1))[2 if sink > .12 else 0:]]; q = r.uniform(0, 1, len(T)); q[(q < .06) & (np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) > .0045)] = 1.; flat(g, T, np.where(q < .06, .8, np.where(q < .30, r.uniform(.10, .24, len(q)), r.uniform(.6, 1., len(q)))), np.where(q < .06, GLOSS, np.where(q < .30, SOOT, COAL)))
    from scipy.spatial import Delaunay
    for k in range(ND):
        # насыпь: редкая сетка с мягкой нормалью, мелочь на ней рисует щебень; край рваный и уходит в землю
        g = Geo(); c0 = np.array((C0[k][0], 0, C0[k][1])); d = .20; gx, gz = np.meshgrid(np.arange(-4, 5), np.arange(-4, 5)); q = np.stack([(gx + .5 * (gz % 2)) * d, gz * d * .866], -1).reshape(-1, 2) + r.uniform(-.05, .05, (81, 2)); t = np.arctan2(q[:, 1], q[:, 0]); edge = 1 + .14 * np.sin(2 * t + k * 2) + .12 * np.sin(5 * t + k); e = np.hypot(q[:, 0] / (RX[k] + .1), q[:, 1] / (RZ[k] + .1)) / edge; m = e < 1.; q, e = q[m], e[m]; tri = Delaunay(q).simplices
        top = lambda e: H[k] * np.clip(1 - e ** 1.4, 0, 1); y = top(e) + r.uniform(-.03, .03, len(q)); y[e > .72] = r.uniform(-.075, -.03, (e > .72).sum()); V = np.stack([q[:, 0], y, q[:, 1]], 1) + c0; T = V[tri]; f = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); bad = f[:, 1] < 0; tri[bad] = tri[bad][:, ::-1]; f[bad] *= -1; vn = np.zeros_like(V); [np.add.at(vn, tri[:, j], f) for j in range(3)]; vn /= np.linalg.norm(vn, axis=1)[:, None]; f /= np.linalg.norm(f, axis=1)[:, None]; n = vn[tri] * .6 + f[:, None] * .4; n /= np.linalg.norm(n, axis=2)[..., None]; P = V[tri].reshape(-1, 3); D_ = P[:, [0, 2]] - c0[[0, 2]]; D_ /= np.linalg.norm(D_, axis=1)[:, None] + .05; put(g, P, n.reshape(-1, 3), (P[:, [0, 2]] + D_ * (H[k] - P[:, [1]]) * .85) / TILE, r.uniform(.45, .75, len(V))[tri].ravel(), np.full(len(P), COAL))
        def at(t, f): return np.array((c0[0] + math.cos(t) * RX[k] * f, float(top(np.array(min(f, 1.) * .84))) if f < 1 else -.005, c0[2] + math.sin(t) * RZ[k] * f))
        for j in range(12): lump(g, at(j * 2.4 + k, (.95, .55, .80, .25, .98, .68)[j % 6] + r.uniform(-.08, .08)), r.uniform(.09, .14), r.uniform(.13, .38))
        out = math.atan2(c0[2], c0[0])
        for j in range(3 if k < 2 else 2): lump(g, at(out + (j - 1) * .75 + r.uniform(-.2, .2), r.uniform(1.15, 1.6)), r.uniform(.05, .10), .12)
        P, N, U, C, I = g.out(); C[:, :3] *= wet(P, .06, .30); nodes.append((f"lvl.{int((k + 1) / ND * 100 + 1e-6)}", (P, N, U, C, I)))
    P = np.concatenate([q[0] for _, q in nodes]); tri = {a: len(q[4]) for a, q in nodes}; src = "out/raw/coalheap-lvl.glb"; d = f"{s.OUT}/coalheap.glb"; s.glb(src, [], "coalheap", nodes=nodes); import subprocess; e = subprocess.run([s.repack.KIT + "/gltfpack", "-i", src, "-o", d, "-kn", "-km", "-ke", "-kv", "-cc", "-vtf", "-vn", "8", "-vc", "8"], capture_output=True, text=True); assert not e.returncode, e.stderr
    json.dump(dict(id="coalheap", layers="train", tris=tri, items=dict(coalheap=dict(tris=sum(tri.values()), nodes=tri, min=np.round(P.min(0), 3).tolist(), max=np.round(P.max(0), 3).tolist())), lights=[], mv={}, bytes={".glb": os.path.getsize(d)}), open(f"{s.OUT}/coalheap.json", "w"), ensure_ascii=False, indent=1); print("уголь", tri, sum(tri.values()), "треуг.", os.path.getsize(d) // 1024, "КБ", P.min(0).round(2), P.max(0).round(2))
if __name__ == "__main__":
    for n in sys.argv[1:] or ("cases", "crates", "tag", "coal"): globals()[n]()
