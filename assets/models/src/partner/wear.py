"""Своё у мужчин из шестерых: капюшон на голове, борода и усы, окрас тканей. Крой курток общий, cloth.jacket."""
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from kit import bl; from kit.sdf import step
from partner import human, hair; from partner.mesh import tris, vnormals, take
from partner.cloth import D, G, noise, grid, cloud, at, mc, quads, dense, cloth, rim, save
def headmask(h): return h.W["head"] + h.W["jaw"] + sum(h.W[f"lid_{q}"] for q in "lr") > .5
def eyes(h): return (h.eye["l"][0] + h.eye["r"][0]) / 2
# ---------- капюшон поднят ----------
def opening(h, p):
    """Проём капюшона: больше нуля — ткань, меньше — открытое лицо. Верх нависает над лбом, под подбородком капюшон застёгнут."""
    e = eyes(h); K = h.o["height"] / 1.75; y = p[:, 1] - e[1]; edge = e[2] + (.028 - .030 * step(-y, .0, .09) - .5 * np.maximum(y - .055, 0) + .13 * step(-y, .080, .160) - .5 * np.maximum(np.abs(p[:, 0]) - .055, 0)) * K; return edge - p[:, 2]
def hidden(h, p):
    """Кожа глубже 5 см за краем проёма не видна ниоткуда."""
    e = eyes(h); return np.where((p[:, 1] > h.rig.pos["head"][1] - .01), opening(h, p) - .062, -1.)
def hood_up(who):
    """Поднятый капюшон: по голове с запасом, мягкий затылок; ткани больше, чем нужно, поэтому она сама собирается складками на лбу и у плеч."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; f = tris(h.faces); n = vnormals(h.v, f); e = eyes(h); m = headmask(h); s_ = .006; lo, hi = np.array([-.24, P["neck"][1] - .12 * K, e[2] - .36]), np.array([.24, e[1] + .25, e[2] + .10]); g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]; c = P["neck"]
    d = gaussian_filter(cloud(h.v[m], n[m], g), 3.2) - (.023 + .004 * step(Y, e[1] + .02, e[1] + .10)) * K
    # затылок мешком, без острого колпака
    pk = np.array([0, e[1] + .045 * K, e[2] - .165 * K]); q = g - pk; a = np.radians(-62); yy, zz = q[..., 1] * np.cos(a) - q[..., 2] * np.sin(a), q[..., 1] * np.sin(a) + q[..., 2] * np.cos(a); cone = (np.sqrt((X / (.070 * K)) ** 2 + (yy / (.070 * K)) ** 2 + (zz / (.105 * K)) ** 2) - 1) * .070 * K
    sm = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k); d = sm(d, cone, .06)
    # юбка: от подбородка расходится на плечи
    t = np.clip((e[1] - .085 * K - Y) / (.150 * K), 0, 1); r = np.sqrt((X / (1.06 + .20 * t)) ** 2 + (Z - c[2] - (.016 - .006 * t) * K) ** 2); d = sm(d, np.maximum(r - (.106 + .024 * t ** 1.4) * K, np.maximum(Y - e[1] + .07 * K, P["neck"][1] - .085 * K - Y)), .05); d = gaussian_filter(d, 1.)
    v, t0 = mc(d, lo, s_); v, fq = quads(v, t0, .0062); v = np.asarray(v); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); low = P["neck"][1] - .062 * K; v, fq = take(v, fq, (opening(h, v) > 0) & (v[:, 1] > low), biggest=True); ed = rim(fq); eo = opening(h, v)[ed]; front = eo < .030; v[ed[front], 2] += np.clip(eo[front], -.005, .005); v[ed[~front], 1] = low; ef = ed[front]
    for _ in range(4): v[ef] = v[ef][cKDTree(v[ef]).query(v[ef], k=5)[1]].mean(1)      # кромка у лица без зубцов
    nq = vnormals(v, np.concatenate([fq[:, [0, 1, 2]], fq[:, [0, 2, 3]]])); o = opening(h, v); mid = np.abs(v[:, 0]); yb = v[:, 1] - low; hemline = np.abs(o - .024 * K); seam = np.where(o > .05, np.abs(mid - .052 * K * step(v[:, 1], e[1] - .06, e[1] + .02) - .016), .05); s = np.minimum(np.minimum(hemline, seam), np.abs(yb - .014)); pin = np.clip(np.maximum(.55 * step(-o, -.022, -.006), step(-yb, -.040, -.012)), 0, 1); base = v + nq * (.0035 * step(-o, -.026, -.022) - .0015 * G(s / .004) - .030 * step(-yb, -.034, -.004))[:, None]; q_ = np.load(f"{D}/{who}-jacket.npz"); from kit.model import reduce; ok = (q_["v"][:, 1] > low + .012) & (q_["v"][:, 1] < e[1]); jv, jf = take(q_["v"], q_["f"], ok); jv, jf = reduce(jv.astype(np.float32), jf, 5000, 7); B = np.r_[h.v, jv], np.r_[f, np.asarray(jf) + len(h.v)].tolist()
    wv = cloth(base, fq.tolist(), pin, 34, grow=.075, bend=3.5, mass=.45, grav=1., stiff=26., body=B, gap=.004, quality=6); (wv, p0), t2 = dense([wv, v], fq.tolist(), 1); (sd,), _ = dense([np.stack([s, yb, o], 1)], fq.tolist(), 1); save(who, "hood", v=wv, f=t2, p0=p0, s=sd[:, 0], along=sd[:, 1], k=np.full(len(p0), 3), edge=np.minimum(sd[:, 1], sd[:, 2]))
def hood_weights(h, v):
    """Верх капюшона ходит с головой, юбка лежит на груди."""
    y0, y1 = h.rig.pos["neck"][1] + .005, h.rig.pos["head"][1] + .035; t = step(v[:, 1], y0, y1).astype(float); return {"head": t ** 1.3, "neck": (1 - t ** 1.3) * .55 * t ** .5, "chest": (1 - t ** 1.3) * (1 - .55 * t ** .5)}
# ---------- борода и усы ----------
def beard(h, seed=8):
    """Короткие прядки от кожи: beard = {cards: сколько, length: м, face: "full" | "stache", …}. Держатся за челюсть и голову, как кожа под ними."""
    b = h.o["beard"]; rs = np.random.RandomState(seed); f = tris(h.faces); n = vnormals(h.v, f); e = eyes(h); K = h.o["height"] / 1.75; tip = h.v[np.argmax(h.v[:, 2] * (np.abs(h.v[:, 0]) < .02) * (h.v[:, 1] > e[1] - .07) * (h.v[:, 1] < e[1]))]; mo = np.array([tip[0] * .5, tip[1] - .034 * K, tip[2] - .016]); a = rs.dirichlet((1, 1, 1), len(f) * 3); t = np.repeat(np.arange(len(f)), 3); p = (h.v[f[t]] * a[:, :, None]).sum(1); q = p - mo; ax = np.abs(p[:, 0]); stache = (q[:, 1] > .004) & (q[:, 1] < .017) & (ax < .034) & (p[:, 2] > mo[2] - .025) & (q[:, 1] < .019 - .22 * ax)
    line = -.004 + 1.10 * np.maximum(ax - .032, 0); full = (q[:, 1] < line) & (q[:, 1] > -.062) & (p[:, 2] > e[2] - .078) & ~((ax < .027) & (q[:, 1] > -.013)) & (n[f[t]].mean(1)[:, 1] > -.93); keep = stache | full if b.get("face") == "full" else stache; ix = np.where(keep)[0]; V, F, UV, NN, R_ = [], [], [], [], []; o = 0; picked = []
    rs.shuffle(ix); gap = b.get("gap", .0052)
    for i in ix:      # ровно по лицу: не ближе gap друг к другу
        if len(picked) >= b["cards"]: break
        if picked and np.min(np.linalg.norm(p[picked] - p[i], axis=1)) < gap: continue
        picked.append(i)
    for i in picked:
        nn = n[f[t[i]]].T @ a[i]; nn /= np.linalg.norm(nn); st = stache[i]; sx = np.sign(p[i, 0]) or 1; d = np.array([sx * (.55 if st else .10), -1., .10 if st else .22]) + rs.normal(0, .10, 3); d -= nn * (d @ nn) * .82; d /= np.linalg.norm(d); L = b["length"] * (rs.uniform(.75, 1.15)) * (b.get("stache", .9) if st else 1.); sd = np.cross(d, nn); sd /= np.linalg.norm(sd); w = rs.uniform(.0085, .0125); r0 = p[i] - nn * .0012; mid = r0 + d * L * .5 + nn * (.0030 if st else .0038); end = r0 + d * L + nn * .0022; k = rs.randint(0, 3); u0, u1 = (k + .06) / 4, (k + .94) / 4; vt = .05
        V += [r0 - sd * w / 2, r0 + sd * w / 2, mid - sd * w / 2, mid + sd * w / 2, end - sd * w * .36, end + sd * w * .36]; UV += [(u0, vt), (u1, vt), (u0, .5), (u1, .5), (u0, .97), (u1, .97)]; NN += [nn] * 6; F += [(o, o + 1, o + 2), (o + 1, o + 3, o + 2), (o + 2, o + 3, o + 4), (o + 3, o + 5, o + 4)]; R_ += [p[i]] * 6; o += 6
    V, F, UV, NN = np.array(V), np.array(F), np.array(UV), np.array(NN); x = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); bad = (x * NN[F[:, 0]]).sum(1) < 0; F[bad] = F[bad][:, ::-1]; dd, j = cKDTree(h.v).query(np.array(R_), k=3); w = 1 / (dd + 1e-4); w /= w.sum(1)[:, None]; W = {k: (x[j] * w).sum(1) for k, x in h.W.items()}; print("борода, прядок", len(picked)); return V, F, UV, NN, {k: x for k, x in W.items() if x.max() > 0}
def both(h):
    """Волосы из-под шапки и усы или борода одной деталью."""
    v, f, u, n, _ = hair.cards(h); w = hair.weights(h, v); V, F, U, N, W = beard(h); ks = set(w) | set(W); z = lambda q, k, m: np.asarray(q.get(k, np.zeros(m)), float) * np.ones(m); return np.r_[v, V], np.r_[f, F + len(v)], np.r_[u, U], np.r_[n, N], {k: np.r_[z(w, k, len(v)), z(W, k, len(V))] for k in ks}
# ---------- окрас ----------
def canvas(p0, s, al, k, e, cav, h):
    """Брезент: редкое плотное плетение, швы вдвое, выцвел на плечах и сгибах, снизу мокрый и в глине."""
    col = np.array(h.o["cloth"]); K = h.o["height"] / 1.75; a, b = noise(p0, 7, 81, 3), noise(p0, 38, 82, 3); th = noise(p0, (900, 160, 900), 83, 2); tv = noise(p0, (160, 900, 160), 84, 2); g = 1 + .13 * a + .07 * b + .07 * th + .06 * tv; c = col * g[:, None]; ridge = np.clip(-cav * 5, 0, 1); top = step(p0[:, 1], 1.30 * K, 1.50 * K); fade = np.clip(.55 * ridge + .30 * top * (.6 + a), 0, 1)[:, None]; c = c * (1 - .42 * fade) + .42 * fade * (col * .55 + np.array([.62, .60, .50]) * .62)
    pit = G(s / .0016); st = G((s - .0045) / .0011) * (np.sin((p0[:, 1] + p0[:, 0]) * 2 * np.pi / .0065) > -.2); c = c * (1 - .38 * pit)[:, None]; c = c * (1 - .45 * st[:, None]) + .45 * st[:, None] * np.array([.56, .52, .38]); wet = np.clip(step(-p0[:, 1], -.98 * K, -.80 * K) * (.35 + .9 * noise(p0, 14, 85, 3)), 0, 1)[:, None]; c = c * (1 - .42 * wet * np.array([.85, .95, 1.1])); dirt = np.clip(noise(p0, 5, 86, 3) - .10, 0, 1)[:, None] * .5; c = c * (1 - dirt * np.array([.5, .6, .8])); hh = .10 * th + .10 * tv - .30 * pit + .16 * st; r = np.clip(.88 - .16 * wet[:, 0] + .04 * b, .3, .96)
    x, y = p0[:, 0], p0[:, 1]; bt = (p0[:, 2] > 0) & (np.isin(k, (0, 7, 8, 2)))
    if h.o["jacket"].get("close") == "buttons":
        yy = (y / K - .02) % .105 - .0525; rr = np.hypot(x + .002, yy * K); on = bt & (rr < .0125); c[on] = np.array(h.o["look"].get("button", (.16, .12, .08))) * (1.1 + .6 * step(rr[on], .009, .011) - .5 * (np.hypot(np.abs(x[on] + .002) - .0028, yy[on] * K) < .0014))[:, None]; r[on] = .42; hh[on] = .9 * step(-rr[on], -.0125, -.0105)
    q = k == 8; c[q] = c[q] * .80; return c, r, hh
def cotton(p0, s, al, k, e, cav, h):
    """Рабочая саржа: косая нитка, выгорела на плечах, на полах и карманах след машинного масла."""
    c, r, hh = canvas(p0, s, al, k, e, cav, h); K = h.o["height"] / 1.75; tw = np.sin((p0[:, 1] + np.arctan2(p0[:, 0], p0[:, 2]) * .14) * 2 * np.pi / .0042); oil = np.clip(noise(p0, 13, 91, 3) * 1.5 - .25, 0, 1) * step(-p0[:, 1], -1.30 * K, -1.10 * K) * (p0[:, 2] > 0); c = c * (1 + .045 * tw - .42 * oil)[:, None]; return c, np.clip(r - .22 * oil, .3, .96), hh + .05 * tw
def quilt(p0, s, al, k, e, cav, h):
    """Старая телогрейка: охра выгорела на горбах стёжки, в швах тёмная, спереди и на манжетах сажа, край засален."""
    col = np.array(h.o["cloth"]); K = h.o["height"] / 1.75; x, y, z = p0.T; a, b = noise(p0, 6, 101, 3), noise(p0, 34, 102, 3); th = noise(p0, (800, 180, 800), 103, 2); g = 1 + .11 * a + .08 * b + .06 * th; c = col * g[:, None]; pit = G(s / .0024); wide = G(s / .010); puff = np.clip(-cav * 4, 0, 1) * (.6 + .8 * a) + .30 * step(y, 1.32 * K, 1.50 * K) * (1 - wide); lift = np.clip(puff, 0, .7)[:, None]
    c = c * (1 - .55 * lift) + .55 * lift * np.array([.72, .635, .455]); c = c * (1 - .42 * pit - .16 * wide)[:, None]; st = G(s / .0010) * (np.sin(y * 2 * np.pi / .0085) > 0); c = c * (1 - .35 * st[:, None]) + .35 * st[:, None] * np.array([.50, .40, .24]); front = step(z, .02, .10)
    soot = np.clip(front * step(-y, -1.34 * K, -1.02 * K) * (.25 + 1.0 * noise(p0, 8, 104, 3)) + (k == 1) * step(-e, -.16, -.01) * (.55 + .8 * noise(p0, 20, 105, 2)) + step(-e, -.030, -.002) * .55 + .35 * np.clip(noise(p0, 5, 106, 2) - .15, 0, 1), 0, .86)[:, None]; c = c * (1 - soot) + soot * np.array([.115, .100, .085]); r = np.clip(.90 - .30 * soot[:, 0] * step(-e, -.05, 0) + .04 * b, .4, .96)
    # вытертое до ваты: редкие светлые прорехи на плечах и локтях
    tear = np.clip((noise(p0, 26, 107, 2) - .50) * 9, 0, 1) * (np.abs(x) > .10) * (1 - wide); c = c * (1 - .75 * tear[:, None]) + .75 * tear[:, None] * np.array([.66, .62, .53]); hh = .10 * th - .45 * pit + .20 * tear
    yy = (y / K - .02) % .105 - .0525; rr = np.hypot(x + .002, yy * K); on = (z > 0) & np.isin(k, (0, 7, 2)) & (rr < .0125); c[on] = np.array(h.o["look"]["button"]) * (1.2 - .5 * (rr[on] < .004))[:, None]; r[on] = .40; hh[on] = .8; return c, r, hh
def tweed(p0, s, al, k, e, cav, h):
    """Кепка: ёлочка в две нитки, козырёк по краю протёрт, у ленты темнее."""
    col = np.array(h.o["look"]["knit"]); w = .0095; u = (p0[:, 0] / w) % 2; v = np.where(u < 1, u, 2 - u); her = np.sin((p0[:, 2] + p0[:, 1] + v * w) * 2 * np.pi / .0036); a, b = noise(p0, 28, 111, 3), noise(p0, 420, 112, 2); c = col * (1 + .15 * her + .10 * a + .16 * b)[:, None]; ridge = np.clip(-cav * 5, 0, 1)[:, None]; c = c * (1 - .35 * ridge) + .35 * ridge * np.array([.44, .42, .37]); c = c * (1 - .40 * G(s / .0016) - .25 * step(-e, -.012, -.002) * (k != 9))[:, None]; return c, np.full(len(c), .94), .12 * her + .14 * b - .3 * G(s / .0016)
def wire_paint(p0, s, al, k, e, cav, h):
    """Провод в резине, жилы чуть разного цвета; две обмотки изолентой. p0 = (длина, угол, —)."""
    n = np.round((p0[:, 1] / (2 * np.pi) * 6) % 6).astype(int) % 6; pal = np.array([(.115, .110, .105), (.135, .120, .100), (.105, .110, .120), (.40, .185, .085), (.120, .112, .105), (.100, .098, .096)]); c = pal[n] * (1 + .16 * noise(p0, (30, 2, 1), 121, 2))[:, None] * (.45 + .55 * step(s, .0, .35))[:, None]; t = k == 21; c[t] = np.array([.215, .245, .275]) * (1 + .25 * np.sin(p0[t][:, 0] * 2 * np.pi / .006))[:, None]; m = k == 22; c[m] = (.62, .50, .27); r = np.where(t, .62, np.where(m, .35, .50)); return c, r, np.where(t, .15, 0.)
def mitt_paint(p0, s, al, k, e, cav, h):
    """Брезентовая рукавица: ладонь чёрная от угля, тыл светлее, край простёган."""
    a, b = noise(p0, 40, 131, 3), noise(p0, 260, 132, 2); c = np.array([.40, .335, .235]) * (1 + .12 * a + .10 * b)[:, None]; soot = np.clip(.62 + .55 * noise(p0, 24, 133, 3) - .30 * np.clip(-cav * 4, 0, 1) - .45 * step(-e, -.05, -.01), .12, .93)[:, None]; c = c * (1 - soot) + soot * np.array([.075, .068, .062]); c = c * (1 - .4 * G((e - .012) / .0014))[:, None]; return c, np.clip(.92 - .25 * soot[:, 0] * (.5 + a), .45, .95), .22 * b
# ---------- плоская кепка ----------
def flatcap(who):
    """Плоская кепка: низкий верх шире головы, сдвинут вперёд на короткий козырёк. hat k: 7 верх, 9 козырёк."""
    h = human.make(who); K = h.o["height"] / 1.75; f = tris(h.faces); n = vnormals(h.v, f); e = eyes(h); m = (h.W["head"] > .5) & (h.v[:, 1] > e[1] - .03); ear = np.abs(h.v[:, 0]) > .071 * K; m &= ~(ear & (h.v[:, 1] < e[1] + .05)); s_ = .0040; lo, hi = np.array([-.15, e[1] - .02, e[2] - .27]), np.array([.15, e[1] + .19, e[2] + .13]); g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]; cu = h.o["cut"]; line = lambda p: p[..., 1] - (e[1] + cu[0] + (p[..., 2] - e[2]) * cu[1]); top = h.v[h.W["head"] > .5][:, 1].max()
    d = gaussian_filter(cloud(h.v[m], n[m], g), 2.0) - .0060; fz = h.v[m & (np.abs(h.v[:, 0]) < .02) & (h.v[:, 1] > e[1] + .03) & (h.v[:, 1] < e[1] + .07)][:, 2].max(); a = np.radians(13); c = np.array([0, top - .012 * K, fz - .098 * K]); yy, zz = (Y - c[1]) * np.cos(a) + (Z - c[2]) * np.sin(a), -(Y - c[1]) * np.sin(a) + (Z - c[2]) * np.cos(a); q = ((np.abs(X) / (.104 * K)) ** 2.4 + (np.abs(zz) / (.134 * K)) ** 2.4 + (np.abs(yy) / (.036 * K)) ** 2.4) ** (1 / 2.4); crown = (q - 1) * .036 * K + .0030 * noise(g.reshape(-1, 3), (22, 40, 22), 12, 3).reshape(sh); sm = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k); d = sm(d, crown, .022)
    py = line(np.array([0, 0, 0.])) * 0 + e[1] + cu[0] + .012 * K - .34 * (Z - fz) - 2.3 * X * X; plan = (np.sqrt((X / (.079 * K)) ** 2 + ((Z - fz + .022 * K) / (.078 * K)) ** 2) - 1) * .078 * K; peak = np.maximum(np.abs(Y - py) - .0032, plan); d = np.where(Z > fz - .03, sm(d, peak, .006), d); v, t = mc(d, lo, s_); pk = at(peak, lo, s_, v) < .0035; pk &= v[:, 2] > fz - .004; v, t, pk = take(v, t, (line(v) > 0) | pk, pk, biggest=True); (v, w), t = dense([v, np.stack([pk, pk, pk], 1).astype(float)], t.tolist(), 1); pk = w[:, 0] > .5
    p0 = v.copy(); L = np.where(pk, .05, line(p0)); nn = vnormals(v, t); side = np.abs(np.abs(p0[:, 0]) - (.050 + .10 * np.maximum(fz - .05 - p0[:, 2], 0)) * K); s = np.where(pk, np.abs(np.sqrt((p0[:, 0] / (.079 * K)) ** 2 + ((p0[:, 2] - fz + .022 * K) / (.078 * K)) ** 2) * .078 * K - .073 * K), np.minimum(side, np.abs(L - .013))); H = .0016 * noise(p0, 30, 13, 3) - .0016 * G(s / .0024); save(who, "hat", v=v + nn * H[:, None], f=t, p0=p0, s=s, along=p0[:, 2], k=np.where(pk, 9, 7), edge=L)
# ---------- провод у плеча ----------
def wire(who):
    """Бухта полевого провода: овальное кольцо из шести жил висит на правом плече, перехвачено изолентой, конец с наконечником болтается. Лежит по куртке: точки ищем лучами."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; q = np.load(f"{D}/{who}-jacket.npz"); from mathutils.bvhtree import BVHTree; T = BVHTree.FromPolygons(q["v"].tolist(), q["f"].tolist()); sh = P["upperarm_r"]; cx, top = sh[0] * .70, sh[1] + .045 * K; R0 = .0118; o0 = np.array([cx, sh[1] - .075 * K, sh[2] - .005])
    def lay(x, t, lift):      # t — путь от верха плеча вниз по груди
        if t < .11 * K: w = (t / (.11 * K)) * np.pi / 2; dr = np.array([0, np.cos(w), np.sin(w)]); o = np.array([x, o0[1], o0[2]])
        else: dr = np.array([0, 0, 1.]); o = np.array([x, o0[1] - (t - .11 * K), o0[2]])
        r = T.ray_cast((o + dr * .4).tolist(), (-dr).tolist(), .5); p = np.array(r[0]) if r[0] is not None else o + dr * .11; return p + dr * lift
    n = 200; th = np.arange(n) * 2 * np.pi / n; tt = .115 * K - .125 * K * np.cos(th); xx = cx + .054 * K * np.sin(th) * (1 - .12 * np.cos(th)); S = np.array([lay(x, max(t, -.0) , R0 * .75) for x, t in zip(xx, tt)]); S = gaussian_filter(S, (5, 0), mode="wrap")
    def sweep(S, closed, rad, ph0, kind, m=42, strands=6):
        tg = np.gradient(S, axis=0) if not closed else np.roll(S, -1, 0) - np.roll(S, 1, 0); tg /= np.linalg.norm(tg, axis=1)[:, None]; c = S.mean(0); u = np.cross(tg, [0, .25, 1.]); u /= np.linalg.norm(u, axis=1)[:, None]; w = np.cross(tg, u); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))]; a = np.arange(m) * 2 * np.pi / m; tw = ph0 + L * 26; lob = np.abs(np.cos((a[None] - tw[:, None]) * strands / 2)); r = rad(L)[:, None] * (np.where(kind(L)[:, None] == 20, .80 + .26 * np.sqrt(lob), 1.06 + .02 * lob)) if strands > 1 else rad(L)[:, None] * np.ones(m); V = S[:, None] + u[:, None] * (np.cos(a)[None, :, None] * r[..., None]) + w[:, None] * (np.sin(a)[None, :, None] * r[..., None]); k = len(S); F = np.array([(i * m + j, i * m + (j + 1) % m, ((i + 1) % k) * m + (j + 1) % m, ((i + 1) % k) * m + j) for i in range(k if closed else k - 1) for j in range(m)]); f = tris(F); V = V.reshape(-1, 3); fn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]); ctr = np.repeat(S, m, 0)[f[:, 0]]; f = f if ((V[f].mean(1) - ctr) * fn).sum() > 0 else f[:, ::-1]; ang = (a[None] - tw[:, None]).ravel() % (2 * np.pi); return V, f, np.stack([np.repeat(L, m), ang, np.zeros(len(V))], 1), lob.ravel() if strands > 1 else np.ones(len(V)), np.repeat(kind(L), m)
    Ls = np.linalg.norm(np.roll(S, -1, 0) - S, axis=1).sum(); tape = lambda L: np.where((np.abs(L / Ls - .30) < .022) | (np.abs(L / Ls - .72) < .022), 21, 20); a = sweep(S, True, lambda L: np.full(len(L), R0), 0., tape); ti = np.linspace(0, 1, 40); base = S[int(n * .56)]; tail = np.array([lay(base[0] + .012 * np.sin(t * 5) - .010 * t, .24 * K + .085 * K * t, .0042) for t in ti]); tail[0] = base; tail = gaussian_filter(tail, (2, 0)); b = sweep(tail, False, lambda L: np.where(L > L[-1] - .016, .0052, .0036), 0., lambda L: np.where(L > L[-1] - .016, 22, 20), m=12, strands=1); o = len(a[0]); save(who, "wire", v=np.r_[a[0], b[0]], f=np.r_[a[1], b[1] + o], p0=np.r_[a[2], b[2]], s=np.r_[a[3], b[3]], along=np.r_[a[2][:, 0], b[2][:, 0]], k=np.r_[a[4], b[4]], edge=np.ones(o + len(b[0])))
def shoulder_weights(h, v):
    """Бухта держится за грудь, верх чуть идёт за ключицей."""
    y = h.rig.pos["upperarm_r"][1]; t = .5 * step(v[:, 1], y - .06, y + .04).astype(float); return {"chest": 1 - t, "clavicle_r": t}
# ---------- рукавица ----------
def mitt(who):
    """Рукавица на правой руке: пальцы вместе, большой отдельно, край уходит под рукав."""
    h = human.make(who); P = h.rig.pos; f = tris(h.faces); n = vnormals(h.v, f); u = P["hand_r"] - P["forearm_r"]; u /= np.linalg.norm(u); hw = sum(h.W[f"{b}_r"] for b in ("hand", "fingers", "grip", "thumb")); m = (hw > .5) | ((h.W["forearm_r"] > .3) & ((h.v - P["hand_r"]) @ u > -.050)); s_ = .0030; lo, hi = h.v[m].min(0) - .022, h.v[m].max(0) + .022; g, sh = grid(lo, hi, s_); d = cloud(h.v[m], n[m], g); th = h.W["thumb_r"] > .5; fin = m & ~th; d1 = gaussian_filter(cloud(h.v[fin], n[fin], g), 3.4) - .0072; d2 = gaussian_filter(d, 1.4) - .0058; d = np.minimum(d1, d2); d = d - .0016 * noise(g.reshape(-1, 3), 55, 14, 3).reshape(sh); v, t = mc(d, lo, s_); al = (v - P["hand_r"]) @ u; v, t, al = take(v, t, al > -.030, al, biggest=True); nn = vnormals(v, t); e = al + .030; v = v + nn * (.0012 * noise(v, (60, 160, 60), 15, 2) - .0010 * G((e - .044) / .002))[:, None]; save(who, "mitt", v=v, f=t, p0=v, s=np.full(len(v), .05), along=al, k=np.full(len(v), 23), edge=e)
def mitt_weights(h, v):
    m = sum(h.W[f"{b}_r"] for b in ("hand", "fingers", "grip", "thumb", "forearm")) > .4; ix = np.where(m)[0]; d, i = cKDTree(h.v[ix]).query(v, k=6); w = 1 / (d + .004) ** 2; w /= w.sum(1)[:, None]; W = {b: (h.W[b + "_r"][ix][i] * w).sum(1) for b in ("hand", "fingers", "grip", "thumb", "forearm")}; return {b + "_r": a for b, a in W.items()}
# ---------- штаны ----------
def trousers(p0, s, al, k, e, cav, h):
    """legs.style: canvas — брезентовые с наколенниками; wadded — ватные, в саже; uniform — форменные, со стрелкой и кантом."""
    st = h.o["legs"].get("style", "canvas"); K = h.o["height"] / 1.75; x, y, z = p0[:, 0], p0[:, 1] / K, p0[:, 2]; col = np.array(h.o["look"]["denim"]); a, b = noise(p0, 9, 141, 3), noise(p0, 60, 142, 2); th = noise(p0, (700, 160, 700), 143, 2); lx = np.abs(x) - np.interp(y, [.1, .5, .9], [np.abs(h.rig.pos[f"{q}_l"][0]) for q in ("foot", "calf", "thigh")]); c = col * (1 + .11 * a + .06 * b + .07 * th)[:, None]; ridge = np.clip(-cav * 5, 0, 1)[:, None]; pit = G(s / .0018); hh = .10 * th - .35 * pit; r = np.full(len(c), .93)
    if st == "canvas":
        kn = np.maximum(np.abs(lx) - .070, np.abs(y - .505) * K - .105); patch = (z > .0) & (kn < 0); edge = (z > 0) * G((kn + .006) / .0014); c[patch] *= np.array([.80, .82, .84]); c = c * (1 - .35 * ridge) + .35 * ridge * np.array([.50, .47, .37]); c = c * (1 - .30 * edge)[:, None]; hh = hh + .9 * step(-kn, -.001, .001) * (z > 0); wet = np.clip(step(-y, -.42, -.20) * (.4 + a), 0, 1)[:, None]; c = c * (1 - .45 * wet); r = r - .15 * wet[:, 0]
    elif st == "wadded":
        q = np.abs((np.arctan2(lx, z + .02) * .085 / .050) % 1 - .5) * .050; sq = G(q / .0022) * (y < .96); c = c * (1 - .34 * sq - .10 * G(q / .010))[:, None]; hh = hh - .5 * sq; soot = np.clip(.25 + .8 * noise(p0, 7, 144, 3) + .5 * (z > .02) * G((y - .52) / .10), 0, .85)[:, None]; c = c * (1 - soot) + soot * np.array([.085, .078, .072]); r = np.clip(r - .22 * soot[:, 0] * G((y - .52) / .12), .5, .95)
    else:
        cr = G(lx / .0035) * (np.abs(z) > .035); c = c * (1 + .16 * cr)[:, None]; hh = hh + .30 * cr; pipe = (s < .0040) & (x * np.sign(x) > np.abs(x) - 1) & (lx > .02); c[pipe] = np.array([.42, .135, .095]) * (1 + .15 * b[pipe])[:, None]; c = c * (1 - .18 * ridge) + .18 * ridge * np.array([.36, .37, .38]); shine = G((y - .52) / .07) * (z > .02); r = r - .16 * shine
    mud = np.clip(step(-y, -.24, -.05) * (.25 + 1.0 * noise(p0, 26, 145, 3)), 0, 1)[:, None]; c = c * (1 - .45 * mud) + .45 * mud * np.array([.27, .235, .19]); return c, np.clip(r, .3, .96), hh
