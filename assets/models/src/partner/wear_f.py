"""Своё у трёх попутчиц: Марта (ворот из овчины, сумка через плечо, хвост), Орися (косынка узлом сбоку, волосы у лба), Ярина (шарф, каре, концы уходят в шарф). Крой курток общий, cloth.jacket.
Детали — тяжёлые сетки, как в things.py: f(ключ) пишет cloth.save. k: 40 овчина, 41 холст сумки, 42 ремень, 43 пряжка, 44 белый рулон, 50 косынка, 51 узел и концы, 60 шарф, 61 бахрома."""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree
from scipy.interpolate import CubicSpline
from kit import bl; from kit.sdf import step, box as sbox, F as F32
from partner import human; from partner.mesh import tris, vnormals, take
from partner.cloth import D, G, noise, grid, cloud, at, mc, quads, dense, save, ARMS
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1), 1e-9)[..., None]
sm = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
def eyes(h): return (h.eye["l"][0] + h.eye["r"][0]) / 2
def headmask(h): return h.W["head"] + h.W["jaw"] + sum(h.W[f"lid_{q}"] for q in "lr") > .5
def tree(who, sleeves=False):
    """Куртка для лучей и опоры; рукава мешают ремню и концам шарфа."""
    from mathutils.bvhtree import BVHTree; q = np.load(f"{D}/{who}-jacket.npz"); f = q["f"]; f = f if sleeves else f[~(q["k"][f] == 1).all(1)]; return BVHTree.FromPolygons(q["v"].tolist(), f.tolist()), q
def smoothline(P, n): P = np.asarray(P, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; return CubicSpline(s / s[-1], P)(np.linspace(0, 1, n))
def onto(T, S, o, lift):
    """Точки линии S положить на куртку: луч снаружи к оси o(точка)."""
    out = []
    for p in S: c = np.array(o(p), float); d = unit(p - c); r = T.ray_cast((c + d * .55).tolist(), (-d).tolist(), .6)[0]; out.append((np.array(r) if r is not None else p) + d * lift)
    return np.array(out)
def ribbon(S, nn, wd, th, m=9, crown=.35):
    """Лента по линии S: nn — наружу, wd полуширина, th толщина (числа или по длине). -> v, треугольники, (поперёк, вдоль, верх)."""
    k = len(S); tg = unit(np.gradient(S, axis=0)); nn = unit(nn - (nn * tg).sum(1)[:, None] * tg); sd = np.cross(tg, nn); w = np.broadcast_to(np.asarray(wd, float), (k,)); t = np.broadcast_to(np.asarray(th, float), (k,)); a = np.linspace(-1, 1, m); up = 1 - crown * np.abs(a) ** 3; prof = np.r_[np.stack([a, up], 1), np.stack([a[::-1], 0 * a], 1)]; q = len(prof); V = S[:, None] + sd[:, None] * (prof[None, :, :1] * w[:, None, None]) + nn[:, None] * (prof[None, :, 1:] * t[:, None, None]); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))]
    F = [(i * q + j, i * q + (j + 1) % q, (i + 1) * q + (j + 1) % q, (i + 1) * q + j) for i in range(k - 1) for j in range(q)] + [tuple(range(q))[::-1], tuple((k - 1) * q + j for j in range(q))]; f = tris(F); v = V.reshape(-1, 3); c = np.repeat(S + nn * t[:, None] * .4, q, 0); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f if ((v[f].mean(1) - c[f[:, 0]]) * fn).sum() > 0 else f[:, ::-1]; return v, f, np.stack([np.tile(prof[:, 0], k) * np.repeat(w, q), np.repeat(L, q), np.tile(prof[:, 1], k)], 1)
def tubefield(P, S, a, b, up):
    """Поле вытянутой трубки вокруг ломаной S: a — вдоль up, b — поперёк. Знак правильный, длина приблизительная."""
    d, i = cKDTree(S).query(P, workers=4); tg = unit(np.gradient(S, axis=0)); u = np.broadcast_to(np.asarray(up, float), S.shape); u = unit(u - (u * tg).sum(1)[:, None] * tg); w = np.cross(tg, u); q = P - S[i]; e = np.sqrt(((q * u[i]).sum(1) / a[i]) ** 2 + ((q * w[i]).sum(1) / b[i]) ** 2 + ((q * tg[i]).sum(1) / np.minimum(a[i], b[i])) ** 2); return (e - 1) * np.minimum(a[i], b[i]), i
# ---------- Марта: ворот из овчины ----------
def fleece(who):
    """Отложной ворот светлой овчины: лежит на плечах вокруг шеи, спереди расходится углом. Крупный и неровный: по нему Марту узнают со спины."""
    h = human.make(who); K = h.o["height"] / 1.75; c = h.rig.pos["neck"]; T, _ = tree(who, True); a = np.radians(np.linspace(14, 346, 90)); t = np.abs(a / np.pi - 1); r = (.083 + .020 * t) * K; S = np.stack([np.sin(a) * r * 1.02, c[1] + (.030 - .062 * t ** 2.2) * K, c[2] + .004 + np.cos(a) * r * (.98 + .10 * (t > .6) * (t - .6))], 1)
    for i, p in enumerate(S):      # опереться на куртку сверху, чтобы ворот не висел над плечом
        q = T.ray_cast([p[0], p[1] + .20, p[2]], [0, -1, 0], .5)[0]
        if q is not None: S[i, 1] = max(min(S[i, 1], q[1] + .024 * K), q[1] + .010 * K) if np.hypot(p[0], p[2] - c[2]) > .078 * K else S[i, 1]
    S = gaussian_filter1d(S, 2.5, axis=0, mode="nearest"); end = np.clip(np.minimum(np.arange(90), np.arange(90)[::-1]) / 9, 0, 1) ** .5; wide = (.040 + .008 * t) * K * (.55 + .45 * end); thick = .0165 * K * (.45 + .55 * end); out = unit((S - c) * [1, 0, 1]); up = unit(out * .80 + np.array([0, -.62, 0])); lo, hi = S.min(0) - .07, S.max(0) + .07; s_ = .0034; g, sh = grid(lo, hi, s_); P = g.reshape(-1, 3); near = cKDTree(S).query(P, distance_upper_bound=.075, workers=4)[0] < .07; A = np.full(len(P), .03)
    d, i = cKDTree(S).query(P[near], workers=4); tg = unit(np.gradient(S, axis=0)); u = unit(up - (up * tg).sum(1)[:, None] * tg); w = np.cross(tg, u); q = P[near] - S[i]; x, y, z = (q * u[i]).sum(1), (q * w[i]).sum(1), (q * tg[i]).sum(1); A[near] = ((np.abs(x / wide[i]) ** 2.4 + np.abs(y / thick[i]) ** 2.2 + np.abs(z / thick[i]) ** 2) ** (1 / 2.3) - 1) * thick[i] - .0026 * noise(P[near], 75, 5, 2) - .0016 * noise(P[near], 210, 6, 2)
    v, f = mc(A.reshape(sh), lo, s_); v, f = take(v, f, np.ones(len(v), bool), biggest=True); save(who, "fleece", v=v, f=f, p0=v, s=np.full(len(v), .05), along=v[:, 1], k=np.full(len(v), 40), edge=np.ones(len(v)))
def fleece_w(h, v): t = .30 * step(v[:, 1], h.rig.pos["neck"][1] - .02, h.rig.pos["neck"][1] + .05); return {"chest": 1 - t, "neck": t}
# ---------- Марта: сумка ----------
def bag(who):
    """Санитарная сумка на левом боку, чуть сзади: мягкий холщовый корпус, клапан, под ним белый рулон, две пряжки. Ремень через правое плечо лежит на куртке."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; T, jq = tree(who); jv = jq["v"]; hy = .885 * K; a = np.radians(112); n = np.array([np.sin(a), 0, np.cos(a)]); sd = np.array([n[2], 0, -n[0]]); body = jv[(np.abs(jv[:, 1] - 1.0 * K) < .05) & (jq["k"] != 1) & (np.abs(jv[:, 0]) < .23 * K)]; base = np.array([0, 0, P["hips"][2]]); R = max(((body - base) @ n).max(), ((h.v[(np.abs(h.v[:, 1] - hy) < .09 * K) & (h.v[:, 0] > 0) & (h.v[:, 0] < .23 * K) & (sum(h.W[b] for b in ARMS) < .3)] - base) @ n).max() + .018); W, H, Dp = .118 * K, .092 * K, .040 * K; c = base + n * (R + Dp + .006) + [0, hy, 0]
    loc = lambda p: np.stack([(p - c) @ sd, p[:, 1] - c[1], (p - c) @ n], 1)
    def field(p):
        q = loc(p); y = q[:, 1] / H; s = q.copy(); s[:, 0] /= 1 + .05 * step(-y, -.2, .9); s[:, 2] = q[:, 2] / (1 + .22 * step(-y, -.4, .8)) + .010 * (q[:, 0] / W) ** 2; sag = .0040 * noise(p, (15, 22, 15), 7, 2) + .0016 * noise(p, 58, 8, 2); b = sbox(s.astype(F32), (0, 0, 0), (W, H, Dp), .024) - sag; fl = sbox(s.astype(F32), (0, .30 * H, .010), (W * 1.035, .76 * H, Dp + .002), .022) - sag; roll = np.hypot((q[:, 1] - .40 * H) / 1., q[:, 2] - Dp * .80) - .025 * K; roll = np.maximum(roll, np.abs(q[:, 0]) - W * .70); return b, fl, roll - .0008 * noise(p, 90, 9, 2)
    s_ = .0034; lo, hi = c - .20, c + .20; g, sh = grid(lo, hi, s_); b, fl, roll = field(g.reshape(-1, 3)); lump = sm(fl, roll - .0050, .022); A = np.minimum(b, lump); v, f = mc(A.reshape(sh), lo, s_); v, f = take(v, f, np.ones(len(v), bool), biggest=True); q = loc(v); nn = vnormals(v, f); flap = (at(lump.reshape(sh), lo, s_, v) < .0016) & (nn @ n > -.35); e = q[:, 1] + .46 * H; s = np.where(q[:, 2] > 0, np.abs(e), .05); s = np.minimum(s, np.abs(np.abs(q[:, 0]) - W * .94) + np.where(np.abs(q[:, 1]) < H, 0, .05)); v = v - nn * (.0020 * G(s / .0030))[:, None]; parts = [(v, f, q, s, np.where(flap, 41, 45), np.where(flap, 1., 0.))]
    # белый рулон выглядывает из-под клапана сбоку
    th = np.arange(26) * 2 * np.pi / 26; L = np.linspace(-1, 1, 15); rr = .0225 * K; cy, cz = -.42 * H, Dp + .012 * K; S = [c + sd * (l * W * .56) + [0, cy, 0] + n * cz for l in L]; prof = lambda l: rr * (1 - .10 * (abs(l) > .97)); V = np.array([S[i] + [0, np.sin(t) * prof(l), 0] + n * (np.cos(t) * prof(l)) for i, l in enumerate(L) for t in th]); F_ = [(i * 26 + j, i * 26 + (j + 1) % 26, (i + 1) * 26 + (j + 1) % 26, (i + 1) * 26 + j) for i in range(14) for j in range(26)] + [tuple(range(26))[::-1], tuple(14 * 26 + j for j in range(26))]; f_ = tris(F_); ct = np.repeat(np.array(S), 26, 0); fn = np.cross(V[f_[:, 1]] - V[f_[:, 0]], V[f_[:, 2]] - V[f_[:, 0]]); f_ = f_ if ((V[f_].mean(1) - c - n * cz - [0, cy, 0]) * fn).sum() > 0 else f_[:, ::-1]; parts.append((V, f_, np.stack([np.repeat(L * W * .56, 26), np.tile(th, 15), np.zeros(len(V))], 1), np.full(len(V), .05), np.full(len(V), 44), np.ones(len(V))))
    for sx in (-1, 1):      # два ремешка держат рулон и клапан
        S = np.array([c + sd * (sx * W * .40) + [0, y * H, 0] + n * (Dp * z + .004) for y, z in ((.86, .62), (.50, 1.20), (.05, 1.28), (-.20, 1.55), (-.42, 2.05), (-.66, 1.62), (-.84, 1.06))]); S = smoothline(S, 26); v_, f_, p_ = ribbon(S, np.broadcast_to(n, S.shape), .0085, .0032); parts.append((v_, f_, p_, np.abs(np.abs(p_[:, 0]) - .0066), np.where(np.abs(p_[:, 1] - p_[:, 1].max() * .30) < .009, 43, 42), np.ones(len(v_))))
    # ремень: от сумки вверх по спине через правое плечо и по груди обратно
    sh_ = P["upperarm_r"]; ax = lambda p: np.array([p[0] * .30, min(p[1], sh_[1] - .03 * K), P["chest"][2] + .01]); e0, e1 = c - sd * W * .96 + [0, H * .72, 0], c + sd * W * .96 + [0, H * .72, 0]; bk, fr = (e0, e1) if e0[2] < e1[2] else (e1, e0); mid = [(.105, 1.06, -.13), (.055, 1.18, -.16), (-.010, 1.30, -.16), (-.062, 1.42, -.11), (-.088, 1.50, -.01), (-.074, 1.42, .11), (-.025, 1.31, .17), (.040, 1.19, .18), (.105, 1.06, .14)]; M = onto(T, smoothline(np.array(mid) * K, 90), ax, .0040); M = gaussian_filter1d(M, 2.2, axis=0, mode="nearest"); S = smoothline(np.vstack([bk[None], M[4:-4:4], fr[None]]), 130); O = np.array([ax(p) for p in S]); nn = gaussian_filter1d(unit(S - O), 3, axis=0); nn[:9], nn[-9:] = unit(nn[:9] * .4 + n), unit(nn[-9:] * .4 + n); v_, f_, p_ = ribbon(S, nn, .0190, .0050); L = p_[:, 1].max(); parts.append((v_, f_, p_, np.abs(np.abs(p_[:, 0]) - .0155), np.where(np.abs(p_[:, 1] - L * .66) < .013, 43, 42), np.full(len(v_), 2.)))
    o = 0; vs, fs, ps, ss, ks, es = [], [], [], [], [], []
    for v, f, p, s, k, e in parts: vs.append(v); fs.append(np.asarray(f) + o); ps.append(p); ss.append(s); ks.append(k); es.append(e); o += len(v)
    save(who, "bag", v=np.concatenate(vs), f=np.concatenate(fs), p0=np.concatenate(ps), s=np.concatenate(ss), along=np.concatenate(ps)[:, 1], k=np.concatenate(ks), edge=np.concatenate(es), n0=np.array([len(x) for x in vs]), c=c, n=n)
def bag_w(h, v):
    """Корпус целиком на тазу, поэтому бедро его не тянет; ремень к верху переходит на куртку под ним."""
    K = h.o["height"] / 1.75; y = v[:, 1]; a, b = step(y, 1.00 * K, 1.14 * K).astype(float), step(y, 1.14 * K, 1.30 * K).astype(float); cl = .30 * step(y, 1.42 * K, 1.48 * K) * (v[:, 0] < 0); return {"hips": 1 - a, "spine": a * (1 - b), "chest": b * (1 - cl), "clavicle_r": b * cl}
# ---------- Орися: косынка ----------
def knotat(h): e = eyes(h); K = h.o["height"] / 1.75; return np.array([.066 * K, e[1] - .104 * K, e[2] - .052 * K])
def face_open(h, p):
    """Больше нуля — ткань. Надо лбом видна полоса волос, у щёк край уходит за скулу, под челюстью сходится к узлу."""
    e = eyes(h); K = h.o["height"] / 1.75; y = (p[..., 1] - e[1]) / K; z = (p[..., 2] - e[2]) / K; edge = np.interp(y, [-.16, -.115, -.090, -.050, .0, .040, .070, .100, .13], [.030, .020, -.022, -.046, -.050, -.040, -.022, -.030, -.07]); return (edge - z) * K
def covered(h, p):
    """Что спрятано под косынкой: затылок, шея сзади и уши целиком."""
    K, e, o = h.o["height"] / 1.75, eyes(h), face_open(h, p); ear = (np.abs(p[:, 0]) > .0665 * K) & (np.abs(p[:, 1] - e[1] + .010) < .060) & (p[:, 2] < e[2] - .050); return np.where(p[:, 1] > h.rig.pos["neck"][1] + .02, np.where(ear, o - .006, o - .040), -1.)
def lowline(h, p):
    """Нижний край косынки: под подбородком по шее, сзади угол платка лежит на спине поверх ворота."""
    K, c = h.o["height"] / 1.75, h.rig.pos["neck"]; f = np.arctan2(p[..., 0] - .010 * K, -(p[..., 2] - c[2] + .01)); return c[1] + .012 * K - .118 * K * np.exp(-(np.abs(f) / .78) ** 1.7)
def kerchief(who):
    """Вишнёвая косынка: облегает голову поверх убранных волос, складки сходятся к узлу слева под челюстью, два коротких конца, сзади угол на спине."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; e = eyes(h); f = tris(h.faces); n = vnormals(h.v, f); m = (headmask(h) | (h.W["neck"] > .4)) & (h.v[:, 1] > P["neck"][1] - .03); ear = np.abs(h.v[:, 0]) > .070 * K; m &= ~(ear & (np.abs(h.v[:, 1] - e[1]) < .06)); s_ = .0040; lo, hi = np.array([-.16, P["neck"][1] - .02, e[2] - .30]), np.array([.19, e[1] + .19, e[2] + .09]); g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]
    top = step(Y, e[1] + .0, e[1] + .06); back = step(-Z, -e[2] + .05, -e[2] + .14); d = gaussian_filter(cloud(h.v[m], n[m], g), 2.6) - (.0085 + .0085 * top + .0040 * back) * K; bun = np.sqrt((X / 1.05) ** 2 + ((Y - e[1] + .012 * K) / 1.0) ** 2 + ((Z - e[2] + .190 * K) / .85) ** 2) - .040 * K; d = sm(d, bun, .045); c = P["neck"]; t = step(-Y, -c[1] - .075 * K, -c[1] + .090 * K); cone = np.hypot(X, Z - c[2] - .012) - (.070 + .070 * t) * K; cone = np.maximum(np.maximum(cone, Y - c[1] - .070 * K), Z - c[2] - .004); A = gaussian_filter(sm(d, cone, .060), .8)
    v, t = mc(A, lo, s_); v, fq = quads(v, t, .0050); v = np.asarray(v); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); v, fq = take(v, fq, (face_open(h, v) > 0) & (v[:, 1] > lowline(h, v)), biggest=True); from partner.cloth import rim; ed = rim(fq); eo = face_open(h, v)[ed]; fr = eo < .010; v[ed[fr], 2] += eo[fr]; v[ed[~fr], 1] = lowline(h, v[ed[~fr]]); v = calm(v, fq, ed, 26); v = outside(who, h, v, fq); (v,), t2 = dense([v], fq.tolist(), 1); p0 = v.copy(); nn = vnormals(v, t2); o = face_open(h, p0); kn = knotat(h); q = p0 - kn; r = np.linalg.norm(q, axis=1); th = np.arctan2(q[:, 1], -q[:, 2] - .35 * q[:, 0]); wob = noise(p0, 14, 21, 2)
    amp = np.exp(-r / (.170 * K)) * .0115 + .0018; fold = np.abs(np.sin(th * 7.5 + 1.6 * wob)) ** .8 * 2 - 1.1; H = amp * fold + .0012 * noise(p0, (20, 34, 20), 22, 2) - .0060 * G(r / .030); lw = p0[:, 1] - lowline(h, p0); cape = step(-p0[:, 1], -c[1] - .06 * K, -c[1] + .03 * K) * step(-p0[:, 2], -c[2] - .01, -c[2] + .05); fi = np.arctan2(p0[:, 0], -(p0[:, 2] - c[2])); H = H + cape * (.0052 * np.abs(np.sin(fi * 6.5 + 1.2 * wob)) - .0015); o = np.minimum(o, lw + .001); hemm = .0016 * step(-o, -.011, -.008); v = v + nn * (H + hemm)[:, None]; parts = [(v, t2, p0, np.abs(o - .010), np.full(len(v), 50), np.maximum(o, 0))]
    # узел и два конца
    T, _ = tree(who, True); lo, hi = kn - .05, kn + .05; g, sh = grid(lo, hi, .0022); q = (g.reshape(-1, 3) - kn - [.010, 0, .004]) / K; a = np.radians(24); x, y, z = q[:, 0], q[:, 1] * np.cos(a) - q[:, 2] * np.sin(a), q[:, 1] * np.sin(a) + q[:, 2] * np.cos(a); A = (np.sqrt((x / .015) ** 2 + (y / .021) ** 2 + (z / .018) ** 2) - 1) * .015 + .0024 * np.sin(np.arctan2(y, z) * 3 + x * 260); v_, f_ = mc(A.reshape(sh), lo, .0022); parts.append((v_, f_, v_ - kn, np.full(len(v_), .05), np.full(len(v_), 51), np.ones(len(v_)) * .05))
    for (dx, dy, dz), wd, b in (((.050, -.112, .040), .031, .5), ((.034, -.088, -.036), .027, -.4)):
        q0 = kn + np.array([.012, -.004, .004]) * K; S = smoothline([q0, q0 + np.array([.020 + dx * .2, -.012, dz * .25]) * K, q0 + np.array([dx * .8, dy * .5, dz * .7]) * K, q0 + np.array([dx, dy, dz]) * K], 34)
        for i, p in enumerate(S):
            hit = T.ray_cast([p[0], p[1] + .10, p[2]], [0, -1, 0], .16)[0]
            if hit is not None and p[1] < hit[1] + .006: S[i] = p + unit(np.array([p[0], 0, p[2] - P["neck"][2]])) * .010; S[i, 1] = max(p[1], hit[1] + .006)
        S = gaussian_filter1d(S, 1.6, axis=0, mode="nearest"); u = np.linspace(0, 1, 34); w = wd * K * np.where(u < .62, .28 + .72 * (u / .62) ** .8, 1 - .93 * ((u - .62) / .38) ** 1.15); nr = unit(np.array([1., .25, b]) + 0 * S); v_, f_, p_ = ribbon(S, nr, w, .0030, m=13, crown=.1); wv = .0058 * np.sin(p_[:, 0] / (wd * K) * 4.2 + p_[:, 1] * 30) * np.clip(p_[:, 1] / .03, 0, 1); v_ = v_ + np.array(nr[0]) * wv[:, None]; ew = np.interp(p_[:, 1], np.linspace(0, p_[:, 1].max(), 34), w) - np.abs(p_[:, 0]); parts.append((v_, f_, p_, np.abs(ew - .005), np.full(len(v_), 51), np.maximum(ew, 0)))
    o = 0; out = [[] for _ in range(6)]
    for q in parts:
        for l, x in zip(out, (q[0], np.asarray(q[1]) + o, *q[2:])): l.append(x)
        o += len(q[0])
    v, f, p, s, k, ed = map(np.concatenate, out); save(who, "kerchief", v=v, f=f, p0=p, s=s, along=v[:, 1], k=k, edge=ed, n0=np.array([len(q[0]) for q in parts]))
def calm(v, fq, fixed, n):
    """Разгладить ткань: от сложенных вместе головы, узла волос и шеи оставались бугры. Край стоит на месте."""
    from scipy.sparse import coo_matrix; E = np.concatenate([fq[:, [i, (i + 1) % 4]] for i in range(4)]); E = E[E[:, 0] != E[:, 1]]; m = len(v); A = coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (m, m)).tocsr(); A.data[:] = 1; dg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)[:, None]; free = np.ones(m, bool); free[fixed] = False; v = v.copy()
    for i in range(n):
        for k in (.60, -.40): v[free] += k * (A @ v / dg - v)[free]      # второй шаг возвращает объём: косынка не проваливается в голову
    return v
def outside(who, h, v, fq):
    """Низ косынки поднять над воротом и спиной куртки и разгладить: ткань лежит сверху, а не проходит насквозь."""
    T, _ = tree(who, True); K, c = h.o["height"] / 1.75, h.rig.pos["neck"]; v = v.copy(); ix = np.where((v[:, 1] < c[1] + .085 * K) & (v[:, 2] < c[2] + .05))[0]; E = np.concatenate([fq[:, [0, 1]], fq[:, [1, 2]], fq[:, [2, 3]], fq[:, [3, 0]]]); E = E[E[:, 0] != E[:, 1]]; n = len(v); free = np.zeros(n, bool); free[ix] = True
    from scipy.sparse import coo_matrix; A = coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)).tocsr(); dg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    for it in range(5):
        for i in ix:
            o = np.array([0, v[i, 1], c[2]]); d = unit((v[i] - o) * [1, 0, 1]); q = T.ray_cast((o + d * .30).tolist(), (-d).tolist(), .30)[0]
            if q is not None and np.linalg.norm(np.array(q) - o) + .0045 > np.linalg.norm(v[i] - o): v[i] = np.array(q) + d * .0045
        if it < 4:
            for _ in range(4): v[free] = v[free] * .5 + .5 * (A @ v / dg[:, None])[free]
    return v
def kerchief_w(h, v):
    P, K = h.rig.pos, h.o["height"] / 1.75; t = step(v[:, 1], P["neck"][1] + .015 * K, P["head"][1] + .010 * K).astype(float); kn = knotat(h); tail = step(v[:, 0], kn[0] + .018 * K, kn[0] + .034 * K) * step(-v[:, 1], -kn[1], -kn[1] + .06 * K); t = t * (1 - .9 * tail); cape = step(-v[:, 1], -P["neck"][1] - .035 * K, -P["neck"][1] + .040 * K).astype(float); lo_ = np.maximum(.8 * tail, .9 * cape); return {"head": t * (1 - cape), "neck": (1 - t * (1 - cape)) * (1 - lo_), "chest": (1 - t * (1 - cape)) * lo_}
def tuck(h, v, y0, y1):
    """Пояс брюк и юбки под курткой прижать к телу: выше y1 ткань лежит вплотную, подол куртки она не пробивает."""
    from mathutils.bvhtree import BVHTree; arm = sum(h.W[b] for b in ARMS); f = tris(h.faces); T = BVHTree.FromPolygons(h.v.tolist(), f[(arm[f] < .3).all(1)].tolist()); w = step(v[:, 1], y0, y1); v = v.copy()
    for i in np.where(w > .01)[0]:
        q, n, _, d = T.find_nearest(v[i].tolist())
        if q is not None and d < .08: v[i] += w[i] * (np.array(q) + np.array(n) * .0035 - v[i])
    return v
def trousers(who):
    """Брюки общего кроя, пояс убран под куртку."""
    from partner import cloth; cloth.jeans(who); h = human.make(who); K = h.o["height"] / 1.75; hem = h.o["jacket"]["hem"] * K; q = dict(np.load(f"{D}/{who}-jeans.npz")); q["v"] = tuck(h, q["v"], hem - .035 * K, hem + .004); save(who, "jeans", **q)
def legs(who):
    """Орися: ноги под юбкой в плотных колготках, от сапога до бедра. Пишется как jeans: общая сборка берёт низ оттуда."""
    h = human.make(who); K = h.o["height"] / 1.75; f = tris(h.faces); n = vnormals(h.v, f); s_ = .0050; arm = sum(h.W[b] for b in ARMS); parts = []; y0 = (h.o["shaft"] - .045) * K
    for sx in (1, -1): m = (h.v[:, 0] * sx > 0) & (h.v[:, 1] < .74 * K) & (h.v[:, 1] > y0 - .06) & (arm < .3); lo, hi = h.v[m].min(0) - .03, h.v[m].max(0) + .03; lo[1], hi[1] = y0 - .02, .70 * K; g, sh = grid(lo, hi, s_); v, t = mc(gaussian_filter(cloud(h.v[m], n[m], g), 1.2) - .0030 + .0070 * step(g[..., 1], .43 * K, .50 * K), lo, s_); parts.append(take(v, t, (v[:, 1] > y0) & (v[:, 1] < .575 * K), biggest=True))
    v = np.concatenate([p[0] for p in parts]); save(who, "jeans", v=v, f=np.concatenate([parts[0][1], parts[1][1] + len(parts[0][0])]), p0=v, s=np.full(len(v), .05), along=v[:, 1], k=np.full(len(v), 70), edge=np.ones(len(v)))
def skirt(who):
    """Орися: прямая суконная юбка ниже колена. Ткань висит на бёдрах, четыре мягкие складки от бедра, симуляция на теле и сапогах."""
    h = human.make(who); K = h.o["height"] / 1.75; f = tris(h.faces); n = vnormals(h.v, f); P = h.rig.pos; arm = sum(h.W[b] for b in ARMS); m = (h.v[:, 1] > .60 * K) & (h.v[:, 1] < 1.02 * K) & (arm < .3); s_ = .0075; y0, y1 = .375 * K, .905 * K; lo, hi = np.array([-.30, .36, -.27]) * K, np.array([.30, .96, .27]) * K; g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]
    d = gaussian_filter(cloud(h.v[m], n[m], g), 1.6) - .010 * K; hv = h.v[m & (np.abs(h.v[:, 1] - .83 * K) < .02)]; rx, zc = np.abs(hv[:, 0]).max() + .012 * K, .5 * (hv[:, 2].max() + hv[:, 2].min()); rz = .5 * (hv[:, 2].max() - hv[:, 2].min()) + .012 * K; t = step(-Y, -.86 * K, -.40 * K); zl = zc * (1 - t) + .010 * t; an = np.arctan2(X, Z - zl); pl = .0085 * K * t * np.cos(an * 9 + .8 * np.sin(an * 2 + 1)); q = (np.abs(X) / (rx + .022 * K * t)) ** 2.3 + (np.abs(Z - zl) / (rz + .030 * K * t)) ** 2.3; tube = (q ** (1 / 2.3) - 1) * .13 * K - pl; A = np.where(Y > .84 * K, np.minimum(d, tube + (Y - .84 * K) * 1.2), np.minimum(tube, np.where(Y > .74 * K, d, .05))); A = gaussian_filter(A, .8)
    v, t0 = mc(A, lo, s_); v, fq = quads(v, t0, .0072); v = np.asarray(v); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); v, fq = take(v, fq, (v[:, 1] > y0) & (v[:, 1] < y1), biggest=True); from partner.cloth import rim, cloth; e = rim(fq); e = e[v[e, 1] < .5 * K]; v[e, 1] = y0; import os; os.path.exists(f"{D}/{who}-jeans.npz") or legs(who); B_ = np.load(f"{D}/{who}-boots.npz"); L = np.load(f"{D}/{who}-jeans.npz"); L = dict(v=np.r_[L["v"], B_["v"]], f=np.r_[L["f"], B_["f"] + len(L["v"])]); hb = (h.v[:, 1] > .55 * K) & (h.v[:, 1] < 1.1 * K) & (arm < .3); hv_, hf_ = take(h.v, f, hb)
    wv = cloth(v, fq.tolist(), step(v[:, 1], .80 * K, .86 * K), 40, grow=.035, mass=.35, bend=2.2, stiff=24., body=(np.r_[hv_, L["v"]], np.r_[hf_, L["f"] + len(hv_)].tolist()), gap=.004, quality=5); (wv, p0), t2 = dense([wv, v], fq.tolist(), 1); y = p0[:, 1]; side = np.where(np.abs(p0[:, 2] - zc) < .03, np.abs(p0[:, 2] - zc), .05); wv, t2, p0, side = under_hem(who, h, wv, t2, zc, p0, side); y = p0[:, 1]; save(who, "skirt", v=wv, f=t2, p0=p0, s=side, along=y, k=np.zeros(len(p0), int), edge=y - y0)
def under_hem(who, h, v, f, zc, *more):
    """Верх юбки заправить под пальто: круг подола по углам, юбка на 8 мм внутри него, лишнее выше подола срезано. Раньше точки садились на тело, сетка сминалась, и упроститель съедал низ юбки вместо этой полосы."""
    K = h.o["height"] / 1.75; hem = h.o["jacket"]["hem"] * K; j = np.load(f"{D}/{who}-jacket.npz")["v"]; j = j[(j[:, 1] > hem - .01) & (j[:, 1] < hem + .05) & (np.abs(j[:, 0]) < .26 * K)]; N = 72; q = lambda p: np.arctan2(p[:, 0], p[:, 2] - zc); r = lambda p: np.hypot(p[:, 0], p[:, 2] - zc); b = ((q(j) / (2 * np.pi) + .5) * N).astype(int) % N; R = np.full(N, np.inf); np.minimum.at(R, b, r(j)); ok = np.isfinite(R); at_ = (np.arange(N) + .5) / N * 2 * np.pi - np.pi; R = gaussian_filter1d(np.interp(at_, at_[ok], R[ok], period=2 * np.pi), 1.5, mode="wrap")
    a, r0 = q(v), r(v); most = np.interp(a, at_, R, period=2 * np.pi) - .008; w = step(v[:, 1], hem - .045 * K, hem + .002); r1 = r0 + w * (np.minimum(r0, most) - r0); print("юбка под подолом: ужато до мм", round(float((r0 - r1).max() * 1e3), 1)); v = v.copy(); m = r1 / np.maximum(r0, 1e-6); v[:, 0] *= m; v[:, 2] = zc + (v[:, 2] - zc) * m; return take(v, f, v[:, 1] < hem + .050 * K, *more)
def coat(who):
    """Орися: форменное пальто общего кроя, сукно на груди натянуто."""
    from partner import cloth; cloth.jacket(who); bridge(who)
def bridge(who):
    """Плотное сукно не проваливается между грудью: по каждой строке натянуть его мостом. Складка глубиной 17 мм давала от фонаря чёрный осколок тени."""
    from scipy.interpolate import RegularGridInterpolator, griddata; h = human.make(who); K = h.o["height"] / 1.75; q = dict(np.load(f"{D}/{who}-jacket.npz")); v = q["v"].astype(float); s_ = .004; X = np.arange(-.15 * K, .15 * K, s_); Y = np.arange(1.02 * K, 1.42 * K, s_); m = (v[:, 2] > .03) & (q["k"] != 1) & (q["k"] != 2) & (np.abs(v[:, 0]) < .16 * K) & (v[:, 1] > Y[0] - .01) & (v[:, 1] < Y[-1] + .01); i, j = np.meshgrid(Y, X, indexing="ij"); Z = griddata(v[m][:, [1, 0]], v[m][:, 2], (i, j), "linear"); Z = np.where(np.isfinite(Z), Z, griddata(v[m][:, [1, 0]], v[m][:, 2], (i, j), "nearest")); H = Z.copy()
    for n, z in enumerate(Z):      # верхняя выпуклая оболочка строки
        hull = []
        for x, y in zip(X, z):
            while len(hull) > 1 and (hull[-1][0] - hull[-2][0]) * (y - hull[-2][1]) - (hull[-1][1] - hull[-2][1]) * (x - hull[-2][0]) >= 0: hull.pop()
            hull.append((x, y))
        H[n] = np.interp(X, *np.array(hull).T)
    up = gaussian_filter(np.maximum(gaussian_filter(H, 2.) - Z, 0), .8) * (step(Y, 1.06 * K, 1.12 * K) * step(-Y, -1.38 * K, -1.30 * K))[:, None] * step(-np.abs(X), -.145 * K, -.115 * K)[None]; d = RegularGridInterpolator((Y, X), up, bounds_error=False, fill_value=0.)(v[:, [1, 0]]); print("грудь натянута, до мм", round(float(up.max() * 1e3), 1)); v[:, 2] += np.where(m, .85 * d, 0); q["v"] = v; save(who, "jacket", **q)
def petti(who):
    """Орися: нижний слой юбки. Верхний слой идёт за своей ногой, и на шаге половины расходились, как широкие брюки. Нижний держится середины между ногами и закрывает просвет тем же сукном."""
    import os; p = f"{D}/{who}-skirt.npz"; os.path.exists(p) or skirt(who); h = human.make(who); K = h.o["height"] / 1.75; q = dict(np.load(p)); v = q["v"].astype(float); c = .010; r = np.hypot(v[:, 0], v[:, 2] - c); m = 1 - .008 / np.maximum(r, .03); v[:, 0] *= m; v[:, 2] = c + (v[:, 2] - c) * m; v[:, 1] += .012 * step(-v[:, 1], -.46 * K, -.38 * K); q["v"] = v; save(who, "petti", **q)
def petti_w(h, v): return skirt_w(h, v, True)
def petti_c(p0, s, al, k, e, cav, h):
    c, r, hh = skirt_c(p0, s, al, k, e, cav, h); return c * .84, r, hh
def skirt_w(h, v, inner=False):
    """Юбка идёт за бёдрами: спереди и сзади плавно от одной ноги к другой, колено подол не ломает, а чуть уводит. Сзади середина шире: на бегу она висит между ногами, а не расходится штанинами. У подола пальто веса те же, что у него, иначе на бегу одна ткань лезет сквозь другую."""
    K = h.o["height"] / 1.75; y = v[:, 1]; wide = (.095 + .055 * step(-v[:, 2], .0, .06)) * K; l = step(v[:, 0] / wide, -1., 1.).astype(float); d = step(-y, -.90 * K, -.70 * K).astype(float); c = .16 * step(-y, -.50 * K, -.40 * K); l, c = (np.clip(.5 + v[:, 0] / (.8 * K), 0, 1), 0 * c) if inner else (l, c); t = .92 * d; A = {"hips": 1 - t, "thigh_l": t * l * (1 - c), "thigh_r": t * (1 - l) * (1 - c), "calf_l": t * l * c, "calf_r": t * (1 - l) * c}
    hem = h.o["jacket"]["hem"] * K; m = step(y, hem - .11 * K, hem - .005); ix = np.where((sum(h.W[b] for b in ARMS) < .25) & (h.W["head"] < .2))[0]; e, i = cKDTree(h.v[ix]).query(v, k=6); w = 1 / (e + .004) ** 2; w /= w.sum(1)[:, None]; B = {b: (a[ix][i] * w).sum(1) for b, a in h.W.items()}; q = .55 + .30 * (1 - step(y, hem + .02, hem + .14))
    for s in "lr": B["hips"] = B["hips"] + (1 - q) * B[f"thigh_{s}"]; B[f"thigh_{s}"] = B[f"thigh_{s}"] * q
    return {b: A.get(b, 0) * (1 - m) + B[b] * m for b in B}
# ---------- Ярина: шарф ----------
def scarf(who):
    """Толстый светлый шарф: два витка вокруг шеи внахлёст, длинный конец спереди справа, короткий на спине слева. Резинка вязки, бахрома."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; c = P["neck"]; T, _ = tree(who, True); a = np.linspace(0, 4 * np.pi, 220); t = a / a[-1]; r = (.079 + .012 * np.sin(a * .5 + .6)) * K; S = np.stack([np.sin(a) * r * 1.06, c[1] + (.012 + .036 * t + .013 * np.cos(a + .5) - .016 * np.cos(a)) * K, c[2] + .012 + np.cos(a) * r], 1); s_ = .0042; lo, hi = S.min(0) - .06, S.max(0) + .06; g, sh = grid(lo, hi, s_); p = g.reshape(-1, 3); wob = noise(p, 16, 31, 2)
    A = np.full(len(p), .05); m = cKDTree(S).query(p, distance_upper_bound=.07, workers=4)[0] < .06; out = unit((S - c) * [1, 0, 1])
    for q in (slice(0, 110), slice(110, 220)): d, i = tubefield(p[m], S[q], np.full(110, .036 * K), np.full(110, .023 * K), [0, 1., 0]); A[m] = np.minimum(A[m], d - .0050 * wob[m])
    v, f = mc(A.reshape(sh), lo, s_); v, f = take(v, f, np.ones(len(v), bool), biggest=True); (v,), f = dense([v], f.tolist(), 1) if len(f) < 60000 else ((v,), f); d, i = cKDTree(S).query(v, workers=4); nn = vnormals(v, f); an = np.arctan2(v[:, 1] - S[i, 1], ((v - S[i]) * out[i]).sum(1)); rib = np.cos(an * 11 + .8 * noise(v, 12, 32, 2)); fold = noise(np.stack([a[i] * .03, an * .05, 0 * an], 1), (24, 30, 1), 33, 2); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))][i]; v = v + nn * (.0016 * rib + .0050 * fold)[:, None]; parts = [(v, f, np.stack([an * .03, L, 0 * L], 1), np.abs(an * 11 / np.pi - np.round(an * 11 / np.pi)) * .01, np.full(len(v), 60), np.full(len(v), .2))]
    ax = lambda p: np.array([p[0] * .5, min(p[1], P["upperarm_l"][1] - .02 * K), P["chest"][2]])
    for way, wd, free in (([(-.030, 1.475, .100), (-.052, 1.42, .16), (-.062, 1.33, .18), (-.066, 1.22, .19), (-.070, 1.115, .19)], .048, 4), ([(.040, 1.500, -.066), (.064, 1.43, -.15), (.078, 1.33, -.18), (.080, 1.245, -.18)], .044, 7)):
        M = smoothline(np.array(way) * K, 70); M[free:] = onto(T, M[free:], ax, .0065); M = gaussian_filter1d(M, 2.4, axis=0, mode="nearest"); O = np.array([ax(q) for q in M]); nr = gaussian_filter1d(unit(M - O), 3, axis=0); w = wd * K * np.interp(np.linspace(0, 1, 70), [0, .15, .5, 1], [.55, .80, 1., 1.06]); v_, f_, p_ = ribbon(M, nr, w, .0100 * K, m=41, crown=.45); up = p_[:, 2] > .05; no = vnormals(v_, f_); rb = np.cos(p_[:, 0] * 2 * np.pi / .0085); v_ = v_ + no * (np.where(up, .0014 * rb + .0040 * noise(v_, (26, 9, 26), 34, 2), 0))[:, None]; L = p_[:, 1].max(); parts.append((v_, f_, p_, np.abs((p_[:, 0] / .0085) % 1 - .5) * .01, np.full(len(v_), 60), L - p_[:, 1]))
        for j in range(9):      # бахрома кистями
            u = (j - 4) / 4.4; b = M[-1]; tg = unit(M[-1] - M[-4]); sd = np.cross(tg, nr[-1]); q0 = b + sd * u * w[-1] + nr[-1] * .004; S2 = onto(T, smoothline([q0 - tg * .004, q0 + tg * .022 + sd * .002 * np.sin(j * 2.1), q0 + tg * .046 + sd * .005 * np.sin(j * 3.7)], 9), ax, .0045); v_, f_, p_ = ribbon(S2, np.broadcast_to(nr[-1], S2.shape), np.linspace(.0040, .0052, 9), .0050, m=5, crown=.8); parts.append((v_, f_, p_, np.full(len(v_), .05), np.full(len(v_), 61), .046 - p_[:, 1]))
    o = 0; out = [[] for _ in range(6)]
    for q in parts:
        for l, x in zip(out, (q[0], np.asarray(q[1]) + o, *q[2:])): l.append(x)
        o += len(q[0])
    v, f, p, s, k, ed = map(np.concatenate, out); save(who, "scarf", v=v, f=f, p0=p, s=s, along=p[:, 1], k=k, edge=ed)
def scarf_w(h, v):
    P, K = h.rig.pos, h.o["height"] / 1.75; t = .55 * step(v[:, 1], P["neck"][1] - .015 * K, P["neck"][1] + .075 * K); b = step(-v[:, 1], -1.27 * K, -1.10 * K) * .75; return {"chest": (1 - t) * (1 - b), "neck": t, "spine": (1 - t) * b}
# ---------- волосы ----------
def tint(col, grey, seed=3, size=512):
    """Лист прядей из vira/updo.py, перекрашенный: grey — сколько седых прядей."""
    from vira import updo; a = updo.picture(size, size, seed); lum = a[..., :3] @ np.array([.3, .59, .11]); l0 = np.median(lum); k = np.clip((lum / l0 - .72) / .9, 0, 1)[..., None] * grey; c = np.clip(np.array(col) * (lum / l0)[..., None] ** 1.15, 0, 1); return np.clip(c * (1 - k) + k * np.array([.66, .645, .62]) * np.clip(lum / l0, .5, 1.3)[..., None], 0, 1), a[..., 3]
def pic_medic(S, col): return tint(col, .06, 3, S)
def pic_attendant(S, col): return tint(col, .46, 5, S)
def pic_traveller(S, col): return tint(col, .14, 7, S)
def comb(h, V, F, C, seed=5, vol=.0085, lock=.0034):
    """Живой зачёс: крупные пряди от лба к узлу, объём на темени, у самой кромки волосы лежат плотно. Нормали по новой форме, шов развёртки не виден."""
    from vira import updo; b = unit(updo.NODE); d = unit(V - C); x = np.array([1., 0, 0]); y = np.cross(b, x); an = np.arctan2(d @ y, d @ x); om = np.arccos(np.clip(d @ b, -1, 1)); rs = np.random.RandomState(seed);
    g = sum(rs.normal(0, 1) * np.cos(k * an + rs.uniform(0, 6.3) + .9 * np.sin(2 * om + k)) for k in range(6, 15)) / 3.; g = np.sign(g) * np.abs(g) ** .8
    from partner.cloth import rim; key = np.unique(np.round(V, 5), axis=0, return_inverse=True)[1].ravel(); f = key[F]; n = key.max() + 1; W_ = np.zeros((n, 3)); W_[key] = V; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; hem = rim(f); hem = hem[(W_[hem] - C) @ b < .055] if len(hem) else hem; far = cKDTree(W_[hem]).query(V)[0]; t = step(far, .006, .050) * step(om, .05, .45); up = np.clip(d[:, 1], 0, 1)
    V = V + d * (t * (vol * (.35 + .65 * up) + lock * g))[:, None]; W_[key] = V; nn = vnormals(W_, f)[key]; return V, nn * np.sign((nn * (V - C)).sum(1).mean())
def strand(S, wd, th, m, u0, u1, v0=.10, v1=.94, side=(1., 0, 0)):
    """Прядь-жгут по линии S с сужением: точки, треугольники, развёртка в листе прядей, нормали."""
    from vira import updo; k = len(S); u = np.linspace(0, 1, k); tg = unit(np.gradient(S, axis=0)); x = np.broadcast_to(np.array(side, float), S.shape); x = unit(x - (x * tg).sum(1)[:, None] * tg); y = np.cross(tg, x); b = 2 * np.pi * np.arange(m + 1) / m; wd, th = np.broadcast_to(wd, (k,)), np.broadcast_to(th, (k,)); co, si = np.cos(b)[None, :, None], np.sin(b)[None, :, None]; V = S[:, None] + x[:, None] * co * wd[:, None, None] + y[:, None] * si * th[:, None, None]; nr = unit(x[:, None] * co * th[:, None, None] + y[:, None] * si * wd[:, None, None]); W = m + 1
    f = tris([(i * W + j, i * W + j + 1, (i + 1) * W + j + 1, (i + 1) * W + j) for i in range(k - 1) for j in range(m)]); v, nr = V.reshape(-1, 3), nr.reshape(-1, 3); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f if (fn * nr[f[:, 0]]).sum() > 0 else f[:, ::-1]; uv = np.stack([np.tile(u0 + (u1 - u0) * np.abs(np.arange(W) / m * 2 - 1), k), np.repeat(v0 + (v1 - v0) * u, W) * updo.CUT], 1); return v, f, uv, nr
def join(ps):
    o, F = 0, []
    for p in ps: F.append(np.asarray(p[1]) + o); o += len(p[0])
    return np.concatenate([p[0] for p in ps]), np.concatenate(F), np.concatenate([p[2] for p in ps]), np.concatenate([p[3] for p in ps])
def wisps(h, ways):
    """Выбившиеся пряди: (точки от середины глаз, полуширина). Висят от виска вдоль щеки, к концу сходят на нет."""
    e, K = eyes(h), h.o["height"] / 1.75; out = []; from mathutils.bvhtree import BVHTree; hd = h.W["head"] + h.W["neck"] + h.W["jaw"]; T = BVHTree.FromPolygons(h.v.tolist(), [tuple(map(int, f)) for f in h.faces if hd[list(f)].min() > .5])
    for i, (w, wd) in enumerate(ways):
        S = smoothline(e + np.array(w) * K, 7)
        for j, p in enumerate(S):      # прядь лежит на коже снаружи, а не тонет в виске
            o = np.array([0, p[1], e[2] - .075]); dr = unit(p - o); q = T.ray_cast((o + dr * .2).tolist(), (-dr).tolist(), .2)[0]
            if q is not None: S[j] = o + dr * max(np.linalg.norm(p - o), np.linalg.norm(np.array(q) - o) + .0022 + .0030 * j / 6)
        u = np.linspace(0, 1, 7); q = wd * K * np.interp(u, [0, .25, .7, 1], [.55, 1., .8, .10]); out.append(strand(S, q, q * .35, 4, .1 + .17 * i % .8, .25 + .17 * i % .8, side=(.45, 0, .9)))
    return out
def tail(h):
    """Марта: мягкий зачёс и коса до лопаток, перехвачена шнурком. Коса лежит поверх ворота, а не сквозь него."""
    import os
    from vira import updo; a, fa, ua, na, C, ring = updo.shell(h, 36); a, na = comb(h, a, tris(fa), C); K = h.o["height"] / 1.75; at_ = ring.mean(0); S = smoothline([at_ + np.array([0, .004, .004]), at_ + np.array([0, -.012, -.022]) * K, at_ + np.array([.003, -.055, -.040]) * K, at_ + np.array([.008, -.120, -.044]) * K, at_ + np.array([.014, -.190, -.046]) * K, at_ + np.array([.016, -.262, -.040]) * K], 25)
    for part in ("fleece", "jacket"):      # спина и ворот: коса висит снаружи
        p = f"{D}/{h.who}-{part}.npz"
        if os.path.exists(p):
            q = np.load(p)["v"]; q = q[(np.abs(q[:, 0]) < .05) & (q[:, 2] < 0)]
            for i, c in enumerate(S): m = np.abs(q[:, 1] - c[1]) < .012; S[i, 2] = min(c[2], q[m, 2].min() - .013 * K) if m.any() else c[2]
    S[:, 2] = -gaussian_filter1d(-S[:, 2], 1.6, mode="nearest"); u = np.linspace(0, 1, 25); fat = np.interp(u, [0, .08, .3, .8, 1], [.70, .95, 1., .74, .60]) * K; tg = unit(np.gradient(S, axis=0)); x = np.array([1., 0, 0]); x = unit(x - (tg @ x)[:, None] * tg); y = np.cross(tg, x); ps = [(a, tris(fa), ua, na)]; th = u * 2 * np.pi * 3.4
    for k in range(3): f_ = th + k * 2 * np.pi / 3; L = S + x * (np.sin(f_) * .0128 * fat)[:, None] + y * (np.sin(2 * f_) * .0066 * fat)[:, None]; ps.append(strand(L, .0112 * fat, .0088 * fat, 5, .05 + .3 * k, .32 + .3 * k))
    g = tg[-1]; end = S[-1]; ps.append(strand(smoothline([end - g * .008, end + g * .012 * K, end + g * .034 * K + [.003, 0, 0], end + g * .058 * K + [.006, 0, .002]], 6), K * np.array([.0105, .0085, .0125, .0110, .0070, .0015]), K * np.array([.0090, .0080, .0100, .0085, .0055, .0012]), 6, .2, .7, .45, .95)); nb = sum(len(p[0]) for p in ps); ps += wisps(h, [([(.012, .082, -.006), (.030, .064, .012), (.050, .034, .004), (.060, .004, -.012)], .0026), ([(-.034, .074, -.012), (-.050, .060, -.008), (-.060, .046, -.018), (-.064, .036, -.028)], .0018)])
    v, f, uv, n = join(ps); y1 = step(-v[:, 1], -(at_[1] - .05 * K), -(at_[1] - .20 * K)) * .80; y1[:len(a)] = 0; y1[nb:] = 0; return v, f, uv, n, {"head": 1 - y1, "neck": y1 * .35, "chest": y1 * .65}
def band(h):
    """Орися: из-под косынки видны волосы — валик надо лбом и у висков."""
    from vira import updo; v, F, uv, n, C, ring = updo.shell(h); f = tris(F); v0, n0 = v, n; v, n = comb(h, v, f, C, 9, .0085, .0030); t = step(face_open(h, v0), -.012, .004)[:, None]; v = v * (1 - t) + (v0 - .003 * unit(v0 - C)) * t; f = f[(face_open(h, v[f]) < .030).any(1) & (v[f][:, :, 2].mean(1) > eyes(h)[2] - .090)]; u = np.unique(f); r = np.full(len(v), -1); r[u] = np.arange(len(u)); ps = [(v[u], r[f], uv[u], n[u])]; v, f, uv, n = join(ps); return v, f, uv, n, {"head": np.ones(len(v))}
def bob(h):
    """Ярина: каре с пробором сбоку. Линии идут от пробора через висок и вниз, концы спрятаны в шарфе. Передний край завёрнут к коже, поэтому виден объём, а не лист."""
    from mathutils.bvhtree import BVHTree
    from vira import updo; e = eyes(h); K = h.o["height"] / 1.75; w = h.W["head"] + h.W["neck"] + h.W["jaw"]; tr = BVHTree.FromPolygons(h.v.tolist(), [tuple(map(int, f)) for f in h.faces if w[list(f)].min() > .5]); C = e + np.array([0, .030, -.075]); PART = unit(np.array([(.020, .066, .014), (.021, .088, -.030), (.017, .098, -.075), (.008, .088, -.125), (.001, .062, -.158)]) - [0, .030, -.075]); N_, R_ = 17, 15; V, UV, F, NN, locks = [], [], [], [], []; o = 0; rs = np.random.RandomState(4)
    for sx in (1, -1):
        q = np.linspace(0, 1, N_); st = unit(np.stack([np.interp(q, np.linspace(0, 1, 5), PART[:, i]) for i in range(3)], 1)); az = np.radians(np.interp(q, [0, .12, .45, 1], [57, 68, 112, 183])) * sx; side = unit(np.stack([np.sin(az), np.full(N_, -.16), np.cos(az)], 1)); grid_ = np.zeros((R_, N_, 3)); wob = .0036 * updo.wave(N_, 11 + sx, 5) + .0016 * updo.wave(N_, 23 + sx, 8); end = .010 * updo.wave(N_, 31 + sx, 6)
        for j in range(N_):
            om = np.arccos(np.clip(st[j] @ side[j], -1, 1)); hang = None
            for i in range(R_):
                t = i / (R_ - 1)
                if t <= .58:
                    k = t / .58; d = unit((np.sin((1 - k) * om) * st[j] + np.sin(k * om) * side[j]) / np.sin(om)); x = tr.ray_cast(C.tolist(), d.tolist())[3]; x = .09 if x is None else x; ln = (.0035 + .0095 * min(1, k * 2.2)) * K + wob[j] * k; grid_[i, j] = C + d * (x + ln); hang = grid_[i, j]
                else: k = (t - .58) / .42; ctr = np.array([0, 0, h.rig.pos["head"][2] - .012]); r = (hang - ctr) * [1, 0, 1]; rn = np.linalg.norm(r); r2 = rn * (1 + .055 * np.sin(k * np.pi * .8) - .24 * k ** 2) + wob[j] * k * 1.6; grid_[i, j] = ctr * [1, 0, 1] + r / rn * r2 + [0, hang[1] - k * (.118 * K + end[j]), 0]
        g = gaussian_filter(grid_, (1.1, .7, 0), mode="nearest"); g[0] = grid_[0]; fr = g[:, :1].copy(); cn = C + [0, -.03, 0]; inn = fr + unit((cn - fr) * [1, 0, 1]) * .013 * K + [0, 0, -.004]; g = np.concatenate([inn, g], 1); M = N_ + 1; u = np.r_[0, np.linspace(.05, 2., N_)]; vtx = g.reshape(-1, 3); fq = [(i * M + j, i * M + j + 1, (i + 1) * M + j + 1, (i + 1) * M + j) for i in range(R_ - 1) for j in range(M - 1)]; f = tris(fq); n = vnormals(vtx, f); 
        if (n * (vtx - cn)).sum() < 0: f = f[:, ::-1]; n = -n
        rows = np.repeat(np.linspace(0, 1, R_), M); uu = np.tile(np.abs((u + 1) % 2 - 1), R_); V.append(vtx); F.append(f + o); NN.append(n); UV.append(np.stack([uu, (.055 + .90 * rows) * updo.CUT], 1)); o += len(vtx)
        for q_, (j, i0, i1, wd_, lift) in enumerate(((1, 3, 14, .0075, .0016), (2, 1, 11, .0065, .0026), (4, 2, 14, .0085, .0030), (7, 1, 13, .0080, .0034), (10, 2, 14, .0090, .0030), (13, 1, 12, .0085, .0032), (15, 3, 14, .0080, .0028))):
            c_ = g[i0:i1 + 1, j + 1]; ou = unit(c_ - cn); L = smoothline(c_ + ou * lift * K + np.array([0, 0, .002 * K if j < 3 else 0]) * np.linspace(0, 1, len(c_))[:, None] ** 2, nk := 7 if q_ < 5 else 6); uu_ = np.linspace(0, 1, nk); w_ = wd_ * K * np.interp(uu_, [0, .15, .7, 1], [.12, .85, 1., .12]); locks.append(strand(L, w_, w_ * .34, 4, .08 + .12 * q_, .26 + .12 * q_, .06, .95, side=np.cross(unit(np.gradient(L, axis=0)), unit(L - cn))))
    v, f_, uv_, n_ = join([(np.concatenate(V), np.concatenate(F), np.concatenate(UV), np.concatenate(NN))] + locks); low = .55 * step(-v[:, 1], -(e[1] - .055 * K), -(e[1] - .125 * K)); return v, f_, uv_, n_, {"head": 1 - low, "neck": low}
# ---------- окрас ----------
def weave(p0, s, cav, col, h, fade=(.60, .52, .50), warp=700, seed=140):
    """Сукно: ворс, выгорание на сгибах, тень в швах, мокрый низ. Общая основа тканей."""
    a, b = noise(p0, 7, seed, 3), noise(p0, 40, seed + 1, 3); th = noise(p0, (warp, 170, warp), seed + 2, 2); tv = noise(p0, (170, warp, 170), seed + 3, 2); c = np.array(col) * (1 + .11 * a + .08 * b + .07 * th + .06 * tv)[:, None]; ridge = np.clip(-cav * 4.5, 0, .8)[:, None]; c = c * (1 - .26 * ridge) + .26 * ridge * (np.array(col) * .7 + .3 * np.array(fade)); pit = G(s / .0017); c = c * (1 - .36 * pit)[:, None]; return c, np.clip(.90 + .03 * b, .5, .97), .10 * th + .10 * tv - .30 * pit, a, b
def buttons(c, r, hh, p0, k, h, xs, col, step_=.092, rad=.0105, y0=0., lo=1.02, hi=1.42):
    K = h.o["height"] / 1.75
    for x0 in xs:
        yy = ((p0[:, 1] / K - y0) % step_ - step_ / 2) * K; rr = np.hypot(p0[:, 0] - x0, yy); on = (p0[:, 2] > 0) & np.isin(k, (0, 7)) & (rr < rad) & (p0[:, 1] > lo * K) & (p0[:, 1] < hi * K); dome = np.sqrt(np.clip(1 - (rr[on] / rad) ** 2, 0, 1)); c[on] = np.array(col) * (.62 + .55 * dome)[:, None]; r[on] = .34; hh[on] = 1.2 * dome
        ring = (p0[:, 2] > 0) & np.isin(k, (0, 7)) & (rr >= rad) & (rr < rad * 1.25) & (p0[:, 1] > lo * K) & (p0[:, 1] < hi * K); c[ring] *= .55
def scalp(p, c, h):
    """Кожа у кромки волос: корни просвечивают мягкой тенью на 9 мм от волос. Прозрачность в игре режется жёстко, и без этой тени край шёл светлыми зубцами. Расстояние — до поверхности зачёса, а не до его вершин: от редких вершин тень ложилась бусинами. Отдельные пряди тени не дают."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    v, f = people_hair(h)[:2]; v = np.asarray(v, float); f = np.asarray(f); u = np.unique(np.round(v, 6), axis=0, return_inverse=True)[1].ravel(); g = u[f]; n = u.max() + 1; lb = connected_components(coo_matrix((np.ones(2 * len(g)), (np.r_[g[:, 0], g[:, 1]], np.r_[g[:, 1], g[:, 2]])), (n, n)), directed=False)[1]; f = f[np.bincount(lb)[lb[g[:, 0]]] >= 150]
    q = v[f]; q = q[(q[:, :, 1] > eyes(h)[1] - .02).any(1)]; N = 16; ab = np.array([(a, b) for a in range(N + 1) for b in range(N + 1 - a)]) / N; s = (q[:, None, 0] + ab[None, :, :1] * (q[:, None, 1] - q[:, None, 0]) + ab[None, :, 1:] * (q[:, None, 2] - q[:, None, 0])).reshape(-1, 3)
    d = cKDTree(s).query(p, workers=4)[0]; t = np.exp(-(np.maximum(d - .0025, 0) / .0055) ** 2) * (.74 + .30 * noise(p, (420, 160, 420), 77, 2)); t = np.clip(t, 0, .82)[:, None] * step(p[:, 1], eyes(h)[1] + .012, eyes(h)[1] + .034)[:, None]; print("тень корней: точек зачёса", len(s), "затемнено", int((t > .1).sum())); return c * (1 - t) + t * np.array(h.o["look"]["hair"]) * .85
def people_hair(h):
    from partner import who; return who.pick(h.o["hair"])(h)
def wool_medic(p0, s, al, k, e, cav, h):
    """Бордовая куртка: плотное сукно, пришитый пояс и манжеты с двойной строчкой, крупные роговые пуговицы, потёртые петли."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["cloth"], h, (.62, .40, .38)); x, y = p0[:, 0], p0[:, 1]
    for d, w in ((.046, .0016), (.041, .0011)): st = G((e - d * K) / w) * np.isin(k, (0, 1, 7)); c = c * (1 - .42 * st)[:, None]; hh = hh - .35 * st
    pl = (p0[:, 2] > 0) & np.isin(k, (0, 7)); st = pl * (G((np.abs(x + .002) - .0235) / .0010) + .8 * G((x - .0265) / .0014)); c = c * (1 - .38 * np.clip(st, 0, 1))[:, None]; hh = hh - .30 * st; buttons(c, r, hh, p0, k, h, (-.001,), (.20, .125, .075), .083, .0118, .020, .955, 1.45); wet = np.clip(step(-e, -.10, 0) * (.3 + noise(p0, 20, 150, 3)), 0, 1)[:, None]; return c * (1 - .20 * wet), r, hh
def uniform(p0, s, al, k, e, cav, h):
    """Форма провідниці: тёмно-синее сукно, два ряда латунных пуговиц, вишнёвый кант по манжете и вороту."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["cloth"], h, (.36, .40, .52), 820); tw = np.sin((p0[:, 1] + np.arctan2(p0[:, 0], p0[:, 2]) * .15) * 2 * np.pi / .0036); c = c * (1 + .04 * tw)[:, None]; pipe = (((k == 1) & (np.abs(e - .072) < .0030)) | ((k == 2) & (e < .0050))); c[pipe] = np.array([.42, .075, .105]) * (1 + .12 * b[pipe])[:, None]; hh[pipe] += .3; gold = (k == 1) & (np.abs(e - .082) < .0018); c[gold] = (.60, .50, .28); r[gold] = .45; buttons(c, r, hh, p0, k, h, (-.050 * K, .050 * K), (.70, .57, .30), .090, .0105, .015, 1.10, 1.37); belt = k == 8; c[belt] = c[belt] * .78; bk = belt & (np.abs(p0[:, 0]) < .024) & (p0[:, 2] > 0); inner = bk & (np.abs(p0[:, 0]) < .016) & (np.abs(p0[:, 1] - h.o["jacket"]["belt"] * K) < .010); c[bk & ~inner] = (.62, .52, .29); r[bk & ~inner] = .36; return c, r, hh
def wadded(p0, s, al, k, e, cav, h):
    """Сизая ватная куртка: хлопок с матовым ворсом, строчка утоплена, вата по швам залоснилась, пуговицы обтянуты тёмной тканью."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["cloth"], h, (.66, .69, .70), 620, 160); sew = G(s / .0012) * (np.sin(p0[:, 1] * 2 * np.pi / .0065) > -.2); c = c * (1 - .16 * G(s / .007) - .18 * sew)[:, None]; hh = hh - .25 * sew; pl = (p0[:, 2] > 0) & np.isin(k, (0, 7)); st = pl * G((np.abs(p0[:, 0] + .002) - .0250) / .0011); c = c * (1 - .34 * st)[:, None]; buttons(c, r, hh, p0, k, h, (-.001,), (.17, .18, .20), .088, .0112, .010, .94, 1.42); dirt = np.clip(step(-e, -.09, 0) * (.3 + noise(p0, 22, 165, 3)), 0, 1)[:, None]; return c * (1 - dirt * np.array([.20, .24, .30])), r, hh
def slacks(p0, s, al, k, e, cav, h):
    """Брюки: ровная шерсть без рыжей строчки, стрелка, низ в грязи."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["look"]["denim"], h, (.42, .42, .46), 760, 170); cr = G((np.abs(p0[:, 0]) - .105 * K - .05 * (.9 * K - p0[:, 1])) / .0016) * (p0[:, 2] > 0) * step(-p0[:, 1], -.80 * K, -.70 * K); c = c * (1 + .22 * cr)[:, None]; mud = np.clip(step(-p0[:, 1], -.24 * K, -.05 * K) * (.25 + noise(p0, 26, 173, 3)), 0, 1)[:, None]; return c * (1 - .45 * mud) + .45 * mud * np.array([.30, .27, .23]), r, hh
def cord(p0, s, al, k, e, cav, h):
    """Вельветовые брюки: рубчик вдоль ноги, вытертые колени, низ в грязи."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["look"]["denim"], h, (.56, .47, .36), 500, 180); an = np.arctan2(p0[:, 0] - np.sign(p0[:, 0]) * .09, p0[:, 2]); w = np.cos(an * .075 * 2 * np.pi / .0052); c = c * (1 + .13 * w)[:, None]; hh = hh + .30 * w; kn = G((p0[:, 1] / K - .50) / .06) * step(p0[:, 2], -.01, .05); c = c * (1 + .22 * kn * (.6 + .6 * a))[:, None]; mud = np.clip(step(-p0[:, 1], -.24 * K, -.05 * K) * (.25 + noise(p0, 26, 173, 3)), 0, 1)[:, None]; return c * (1 - .45 * mud) + .45 * mud * np.array([.30, .27, .23]), r, hh
def skirt_c(p0, s, al, k, e, cav, h):
    """Юбка из того же сукна, что форма, чуть темнее, подшитый край, внизу следы снега и соли."""
    c, r, hh, a, b = weave(p0, s, cav, np.array(h.o["cloth"]) * .88, h, (.34, .38, .48), 820, 190); st = G((e - .030) / .0012); c = c * (1 - .30 * st)[:, None]; hh = hh - .3 * st; salt = np.clip(step(-e, -.11, -.01) * (noise(p0, 18, 191, 3) + .1), 0, 1)[:, None]; return c * (1 - .22 * salt) + .22 * salt * np.array([.46, .46, .47]), r, hh
def tights_c(p0, s, al, k, e, cav, h):
    """Плотные шерстяные колготки в рубчик."""
    a, b = noise(p0, 16, 201, 3), noise(p0, 90, 202, 2); rib = np.cos(np.arctan2(p0[:, 0] - np.sign(p0[:, 0]) * .09, p0[:, 2]) * 46); return np.array([.135, .115, .120]) * (1 + .12 * a + .07 * b + .10 * rib)[:, None], np.full(len(p0), .93), .12 * rib
def fleece_c(p0, s, al, k, e, cav, h):
    """Овчина: завитки, свалявшиеся впадины темнее и желтее."""
    a, b, d = noise(p0, 24, 181, 3), noise(p0, 230, 182, 3), noise(p0, 620, 183, 2); pit = np.clip(cav * 5 - .5 * b, 0, 1)[:, None]; c = np.array(h.o["look"]["knit"]) * (1 + .06 * a + .14 * b + .08 * d)[:, None]; return c * (1 - pit * np.array([.30, .37, .48])), np.full(len(p0), .97), .55 * b + .25 * d
def bag_c(p0, s, al, k, e, cav, h):
    """Холст в пропитке, кожаные ремни, латунь, белый рулон."""
    a, b = noise(p0, 18, 191, 3), noise(p0, 80, 192, 2); wx, wy = np.sin(p0[:, 0] * 2 * np.pi / .0030), np.sin(p0[:, 1] * 2 * np.pi / .0030); c = np.array(h.o["look"]["pack"]) * (1 + .13 * a + .08 * b + .04 * wx + .04 * wy)[:, None]; r = np.full(len(c), .90); hh = .07 * wx + .07 * wy + .08 * b; ridge = np.clip(-cav * 5, 0, 1)[:, None]; c = c * (1 - .34 * ridge) + .34 * ridge * np.array([.60, .53, .42]); c = c * (1 - .42 * G(s / .0020))[:, None]; c[k == 41] *= 1.10
    w = k == 42; c[w] = np.array([.215, .125, .075]) * (1 + .22 * a[w] + .12 * b[w])[:, None] * (1 - .30 * G(s[w] / .0011))[:, None]; r[w] = np.clip(.52 + .14 * a[w], .35, .8); hh[w] = .10 * b[w]; m = k == 43; c[m] = np.array([.56, .46, .27]) * (1 + .12 * b[m])[:, None]; r[m] = .36; hh[m] = 0; q = k == 44; sp = np.sin(p0[q][:, 0] * 2 * np.pi / .0105 + p0[q][:, 1]); c[q] = np.array([.80, .785, .74]) * (1 + .05 * a[q] + .06 * sp)[:, None]; r[q] = .95; hh[q] = .30 * sp; return c, r, hh
def kerchief_c(p0, s, al, k, e, cav, h):
    """Вишнёвый хлопок: тонкая светлая кайма у края, мелкий набивной горох, в складках гуще."""
    c, r, hh, a, b = weave(p0, s, cav * 1.3, h.o["look"]["knit"], h, (.72, .36, .40), 900, 200); ln = G((e - .016) / .0014) * .75; c = c * (1 - ln)[:, None] + ln[:, None] * np.array([.74, .62, .56]); q = k == 50; u = np.arctan2(p0[:, 0], p0[:, 2] - .02) * .10; gx, gy = (u / .017) % 1 - .5, ((p0[:, 1] + .0085 * (np.floor(u / .017) % 2)) / .017) % 1 - .5; dot = step(-np.hypot(gx, gy), -.115, -.085) * q * (e > .022); c = c * (1 - .72 * dot)[:, None] + (.72 * dot)[:, None] * np.array([.76, .66, .58]); return c, np.clip(r - .08, .3, .95), hh * .7
def scarf_c(p0, s, al, k, e, cav, h):
    """Крупная вязка: столбики резинки, катышки, в глубине теплее."""
    a, b, d = noise(p0, 20, 211, 3), noise(p0, 260, 212, 2), noise(p0, 620, 213, 2); col = np.clip(1 - s / .005, 0, 1); purl = np.sin(p0[:, 1] * 2 * np.pi / .0062 + 1.2 * np.sign(np.sin(p0[:, 0] * 740))); c = np.array(h.o["look"]["knit"]) * (1 + .06 * a + .09 * b + .06 * d + .05 * purl)[:, None]; pit = np.clip(.45 * (1 - col) + cav * 4, 0, 1)[:, None] * .55; c = c * (1 - pit * np.array([.34, .38, .46])); stripe = (k == 60) & (e > .018) & (e < .040) & (e < .19); c[stripe] = np.array([.30, .37, .44]) * (1 + .12 * b[stripe])[:, None]; return c, np.full(len(p0), .96), .30 * purl + .22 * b
