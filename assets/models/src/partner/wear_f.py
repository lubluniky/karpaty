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
def covered(h, p): return np.where(p[:, 1] > h.rig.pos["neck"][1] + .02, face_open(h, p) - .040, -1.)
def kerchief(who):
    """Вишнёвая косынка: облегает голову поверх убранных волос, складки сходятся к узлу слева под челюстью, два коротких конца."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; e = eyes(h); f = tris(h.faces); n = vnormals(h.v, f); m = (headmask(h) | (h.W["neck"] > .4)) & (h.v[:, 1] > P["neck"][1] - .03); ear = np.abs(h.v[:, 0]) > .070 * K; m &= ~(ear & (np.abs(h.v[:, 1] - e[1]) < .06)); s_ = .0040; lo, hi = np.array([-.16, P["neck"][1] - .02, e[2] - .30]), np.array([.16, e[1] + .19, e[2] + .09]); g, sh = grid(lo, hi, s_); X, Y, Z = g[..., 0], g[..., 1], g[..., 2]
    top = step(Y, e[1] + .0, e[1] + .06); back = step(-Z, -e[2] + .05, -e[2] + .14); d = gaussian_filter(cloud(h.v[m], n[m], g), 2.6) - (.0085 + .0085 * top + .0040 * back) * K; bun = np.sqrt((X / 1.05) ** 2 + ((Y - e[1] + .012 * K) / 1.0) ** 2 + ((Z - e[2] + .190 * K) / .85) ** 2) - .040 * K; d = sm(d, bun, .045); A = d
    v, t = mc(A, lo, s_); v, fq = quads(v, t, .0050); v = np.asarray(v); fq = np.array([q if len(q) == 4 else (*q, q[-1]) for q in fq]); low = P["neck"][1] + .012 * K; v, fq = take(v, fq, (face_open(h, v) > 0) & (v[:, 1] > low), biggest=True); from partner.cloth import rim; ed = rim(fq); eo = face_open(h, v)[ed]; fr = eo < .010; v[ed[fr], 2] += eo[fr]; v[ed[~fr], 1] = low; (v,), t2 = dense([v], fq.tolist(), 1); p0 = v.copy(); nn = vnormals(v, t2); o = face_open(h, p0); kn = knotat(h); q = p0 - kn; r = np.linalg.norm(q, axis=1); th = np.arctan2(q[:, 1], -q[:, 2] - .35 * q[:, 0]); wob = noise(p0, 14, 21, 2)
    amp = np.exp(-r / (.120 * K)) * .0062 + .0010; fold = np.abs(np.sin(th * 7.5 + 1.6 * wob)) ** .8 * 2 - 1.1; H = amp * fold + .0022 * noise(p0, (20, 34, 20), 22, 2) - .0060 * G(r / .030); hemm = .0016 * step(-o, -.011, -.008); v = v + nn * (H + hemm)[:, None]; parts = [(v, t2, p0, np.abs(o - .010), np.full(len(v), 50), np.maximum(o, 0))]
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
def kerchief_w(h, v):
    P, K = h.rig.pos, h.o["height"] / 1.75; t = step(v[:, 1], P["neck"][1] + .015 * K, P["head"][1] + .010 * K).astype(float); kn = knotat(h); tail = step(v[:, 0], kn[0] + .018 * K, kn[0] + .034 * K) * step(-v[:, 1], -kn[1], -kn[1] + .06 * K); t = t * (1 - .9 * tail); return {"head": t, "neck": (1 - t) * (1 - .8 * tail), "chest": (1 - t) * .8 * tail}
# ---------- Ярина: шарф ----------
def scarf(who):
    """Толстый светлый шарф: два витка вокруг шеи внахлёст, длинный конец спереди справа, короткий на спине слева. Резинка вязки, бахрома."""
    h = human.make(who); K = h.o["height"] / 1.75; P = h.rig.pos; c = P["neck"]; T, _ = tree(who, True); a = np.linspace(0, 4 * np.pi, 220); t = a / a[-1]; r = (.079 + .012 * np.sin(a * .5 + .6)) * K; S = np.stack([np.sin(a) * r * 1.06, c[1] + (.012 + .036 * t + .013 * np.cos(a + .5) - .016 * np.cos(a)) * K, c[2] + .012 + np.cos(a) * r], 1); s_ = .0042; lo, hi = S.min(0) - .06, S.max(0) + .06; g, sh = grid(lo, hi, s_); p = g.reshape(-1, 3); wob = noise(p, 16, 31, 2)
    A = np.full(len(p), .05); m = cKDTree(S).query(p, distance_upper_bound=.07, workers=4)[0] < .06; out = unit((S - c) * [1, 0, 1])
    for q in (slice(0, 110), slice(110, 220)): d, i = tubefield(p[m], S[q], np.full(110, .036 * K), np.full(110, .023 * K), [0, 1., 0]); A[m] = np.minimum(A[m], d - .0050 * wob[m])
    v, f = mc(A.reshape(sh), lo, s_); v, f = take(v, f, np.ones(len(v), bool), biggest=True); (v,), f = dense([v], f.tolist(), 1) if len(f) < 60000 else ((v,), f); d, i = cKDTree(S).query(v, workers=4); nn = vnormals(v, f); an = np.arctan2(v[:, 1] - S[i, 1], ((v - S[i]) * out[i]).sum(1)); rib = np.cos(an * 11 + .8 * noise(v, 12, 32, 2)); fold = noise(np.stack([a[i] * .03, an * .05, 0 * an], 1), (24, 30, 1), 33, 2); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))][i]; v = v + nn * (.0016 * rib + .0050 * fold)[:, None]; parts = [(v, f, np.stack([an * .03, L, 0 * L], 1), np.abs(an * 11 / np.pi - np.round(an * 11 / np.pi)) * .01, np.full(len(v), 60), np.full(len(v), .2))]
    ax = lambda p: np.array([p[0] * .5, min(p[1], P["upperarm_l"][1] - .02 * K), P["chest"][2]])
    for way, wd in (([(-.030, 1.475, .100), (-.052, 1.42, .16), (-.062, 1.33, .18), (-.066, 1.22, .19), (-.070, 1.115, .19)], .048), ([(.050, 1.47, -.105), (.070, 1.41, -.16), (.078, 1.33, -.18), (.080, 1.245, -.18)], .044)):
        M = smoothline(np.array(way) * K, 70); M[8:] = onto(T, M[8:], ax, -.0010); M = gaussian_filter1d(M, 2.4, axis=0, mode="nearest"); O = np.array([ax(q) for q in M]); nr = gaussian_filter1d(unit(M - O), 3, axis=0); w = wd * K * np.interp(np.linspace(0, 1, 70), [0, .15, .5, 1], [.55, .80, 1., 1.06]); v_, f_, p_ = ribbon(M, nr, w, .0100 * K, m=41, crown=.45); up = p_[:, 2] > .05; no = vnormals(v_, f_); rb = np.cos(p_[:, 0] * 2 * np.pi / .0085); v_ = v_ + no * (np.where(up, .0014 * rb + .0040 * noise(v_, (26, 9, 26), 34, 2), 0))[:, None]; L = p_[:, 1].max(); parts.append((v_, f_, p_, np.abs((p_[:, 0] / .0085) % 1 - .5) * .01, np.full(len(v_), 60), L - p_[:, 1]))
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
def pic_attendant(S, col): return tint(col, .85, 5, S)
def pic_traveller(S, col): return tint(col, .14, 7, S)
def tail(h):
    """Марта: зачёс назад и низкий хвост до лопаток, перехвачен резинкой."""
    from vira import updo; a, fa, ua, na, C, ring = updo.shell(h); K = h.o["height"] / 1.75; z = unit(updo.NODE); at_ = ring.mean(0); P = h.rig.pos; S = smoothline([at_ - z * .012, at_ + z * .014 * K, at_ + np.array([0, -.030, -.034]) * K, at_ + np.array([.006, -.088, -.036]) * K, at_ + np.array([.012, -.150, -.034]) * K, at_ + np.array([.010, -.212, -.040]) * K], 15); u = np.linspace(0, 1, 15); wd = K * np.interp(u, [0, .10, .17, .35, .65, .88, 1], [.019, .0165, .0150, .0270, .0265, .0150, .0035]); th = wd * np.interp(u, [0, .2, .5, 1], [1., 1., .72, .6]); tg = unit(np.gradient(S, axis=0)); x = np.array([1., 0, 0]); x = unit(x - (tg @ x)[:, None] * tg); y = np.cross(tg, x); m = 9; b = 2 * np.pi * np.arange(m + 1) / m; lob = 1 + .07 * np.sin(3 * b)[None] * np.clip((u - .2) * 4, 0, 1)[:, None]; nr = x[:, None] * np.cos(b)[None, :, None] + y[:, None] * np.sin(b)[None, :, None]; V = S[:, None] + x[:, None] * (np.cos(b)[None] * wd[:, None] * lob)[..., None] + y[:, None] * (np.sin(b)[None] * th[:, None] * lob)[..., None]; W = m + 1; F = [(i * W + j, i * W + j + 1, (i + 1) * W + j + 1, (i + 1) * W + j) for i in range(14) for j in range(m)]; f = tris(F); v = V.reshape(-1, 3); nr = unit(nr.reshape(-1, 3)); fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); f = f if (fn * nr[f[:, 0]]).sum() > 0 else f[:, ::-1]
    uv = np.stack([np.tile(np.arange(W) / m, 15), np.repeat(.10 + .80 * u, W) * updo.CUT], 1); wt = {"head": np.ones(len(a) + len(v))}; low = np.r_[np.zeros(len(a)), np.repeat(.75 * step(u, .30, .95), W)]; return np.r_[a, v], np.r_[tris(fa), f + len(a)], np.r_[ua, uv], np.r_[na, nr], {"head": 1 - low, "neck": low * .35, "chest": low * .65}
def band(h):
    """Орися: под косынкой видна только полоса зачёса надо лбом и у висков."""
    from vira import updo; v, F, uv, n, C, ring = updo.shell(h); f = tris(F); f = f[(face_open(h, v[f]) < .026).any(1) & (v[f][:, :, 2].mean(1) > eyes(h)[2] - .085)]; u = np.unique(f); r = np.full(len(v), -1); r[u] = np.arange(len(u)); return v[u], r[f], uv[u], n[u], {"head": np.ones(len(u))}
def bob(h):
    """Ярина: каре с пробором сбоку. Линии идут от пробора через висок и вниз, концы спрятаны в шарфе. Передний край завёрнут к коже, поэтому виден объём, а не лист."""
    from mathutils.bvhtree import BVHTree
    from vira import updo; e = eyes(h); K = h.o["height"] / 1.75; w = h.W["head"] + h.W["neck"] + h.W["jaw"]; tr = BVHTree.FromPolygons(h.v.tolist(), [tuple(map(int, f)) for f in h.faces if w[list(f)].min() > .5]); C = e + np.array([0, .030, -.075]); PART = unit(np.array([(.020, .066, .014), (.021, .088, -.030), (.017, .098, -.075), (.008, .088, -.125), (.001, .062, -.158)]) - [0, .030, -.075]); N_, R_ = 17, 15; V, UV, F, NN = [], [], [], []; o = 0; rs = np.random.RandomState(4)
    for sx in (1, -1):
        q = np.linspace(0, 1, N_); st = unit(np.stack([np.interp(q, np.linspace(0, 1, 5), PART[:, i]) for i in range(3)], 1)); az = np.radians(np.interp(q, [0, .12, .45, 1], [57, 68, 112, 183])) * sx; side = unit(np.stack([np.sin(az), np.full(N_, -.16), np.cos(az)], 1)); grid_ = np.zeros((R_, N_, 3)); wob = .0026 * updo.wave(N_, 11 + sx, 5) + .0016 * updo.wave(N_, 23 + sx, 8); end = .010 * updo.wave(N_, 31 + sx, 6)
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
    v = np.concatenate(V); low = .55 * step(-v[:, 1], -(e[1] - .055 * K), -(e[1] - .125 * K)); return v, np.concatenate(F), np.concatenate(UV), np.concatenate(NN), {"head": 1 - low, "neck": low}
# ---------- окрас ----------
def weave(p0, s, cav, col, h, fade=(.60, .52, .50), warp=700, seed=140):
    """Сукно: ворс, выгорание на сгибах, тень в швах, мокрый низ. Общая основа тканей."""
    a, b = noise(p0, 7, seed, 3), noise(p0, 40, seed + 1, 3); th = noise(p0, (warp, 170, warp), seed + 2, 2); tv = noise(p0, (170, warp, 170), seed + 3, 2); c = np.array(col) * (1 + .11 * a + .08 * b + .07 * th + .06 * tv)[:, None]; ridge = np.clip(-cav * 4.5, 0, .8)[:, None]; c = c * (1 - .26 * ridge) + .26 * ridge * (np.array(col) * .7 + .3 * np.array(fade)); pit = G(s / .0017); c = c * (1 - .36 * pit)[:, None]; return c, np.clip(.90 + .03 * b, .5, .97), .10 * th + .10 * tv - .30 * pit, a, b
def buttons(c, r, hh, p0, k, h, xs, col, step_=.092, rad=.0105, y0=0., lo=1.02, hi=1.42):
    K = h.o["height"] / 1.75
    for x0 in xs:
        yy = ((p0[:, 1] / K - y0) % step_ - step_ / 2) * K; rr = np.hypot(p0[:, 0] - x0, yy); on = (p0[:, 2] > 0) & np.isin(k, (0, 7)) & (rr < rad) & (p0[:, 1] > lo * K) & (p0[:, 1] < hi * K); dome = np.sqrt(np.clip(1 - (rr[on] / rad) ** 2, 0, 1)); c[on] = np.array(col) * (.62 + .55 * dome)[:, None]; r[on] = .34; hh[on] = 1.2 * dome
        ring = (p0[:, 2] > 0) & np.isin(k, (0, 7)) & (rr >= rad) & (rr < rad * 1.25) & (p0[:, 1] > lo * K) & (p0[:, 1] < hi * K); c[ring] *= .55
def wool_medic(p0, s, al, k, e, cav, h):
    """Бордовая куртка: плотная шерсть, вязаные манжеты и подол темнее, молния латунная."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["cloth"], h, (.62, .40, .38)); x, y = p0[:, 0], p0[:, 1]; rib = k == 6; ph = np.where(np.abs(x) > .24 * K, al * 2 * np.pi / .006, np.arctan2(x, p0[:, 2]) * 95); c[rib] = np.array(h.o["cloth"]) * .62 * (1 + .22 * np.cos(ph[rib]) + .10 * b[rib])[:, None]; hh[rib] = .45 * np.cos(ph[rib]); z = step(np.abs(x), .0135, .0120) * (p0[:, 2] > .02) * np.isin(k, (0, 5)) > .5; th = np.sin(y * 2 * np.pi / .0045); tape = np.abs(x) > .0042; c[z] = np.where(tape[z][:, None], np.array([[.15, .07, .075]]), np.array([[.55, .45, .27]]) * (1 + .4 * th[z])[:, None]); r[z] = np.where(tape[z], .9, .36); hh[z] = np.where(tape[z], 0, .3 * th[z]); wet = np.clip(step(-e, -.10, 0) * (.3 + noise(p0, 20, 150, 3)), 0, 1)[:, None]; return c * (1 - .22 * wet), r, hh
def uniform(p0, s, al, k, e, cav, h):
    """Форма провідниці: тёмно-синее сукно, два ряда латунных пуговиц, вишнёвый кант по манжете и вороту."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["cloth"], h, (.36, .40, .52), 820); tw = np.sin((p0[:, 1] + np.arctan2(p0[:, 0], p0[:, 2]) * .15) * 2 * np.pi / .0036); c = c * (1 + .04 * tw)[:, None]; pipe = (((k == 1) & (np.abs(e - .072) < .0030)) | ((k == 2) & (e < .0050))); c[pipe] = np.array([.42, .075, .105]) * (1 + .12 * b[pipe])[:, None]; hh[pipe] += .3; gold = (k == 1) & (np.abs(e - .082) < .0018); c[gold] = (.60, .50, .28); r[gold] = .45; buttons(c, r, hh, p0, k, h, (-.050 * K, .050 * K), (.70, .57, .30), .090, .0105, .015, 1.10, 1.40); belt = k == 8; c[belt] = c[belt] * .78; bk = belt & (np.abs(p0[:, 0]) < .024) & (p0[:, 2] > 0); inner = bk & (np.abs(p0[:, 0]) < .016) & (np.abs(p0[:, 1] - h.o["jacket"]["belt"] * K) < .010); c[bk & ~inner] = (.62, .52, .29); r[bk & ~inner] = .36; return c, r, hh
def puffer(p0, s, al, k, e, cav, h):
    """Сизая стёганая куртка: матовый нейлон, мелкие пузыри, швы темнее, на локтях и у карманов затёрто."""
    K = h.o["height"] / 1.75; a, b, fine = noise(p0, 9, 161, 3), noise(p0, 60, 162, 2), noise(p0, (700, 260, 700), 163, 2); pit, wide = G(s / .0018), G(s / .008); c = np.array(h.o["cloth"]) * (1 + .06 * a + .03 * b + .03 * fine)[:, None]; c = c * (1 - .30 * pit - .10 * wide)[:, None]; worn = np.clip(-cav * 3.4, 0, 1) * (.5 + .8 * noise(p0, 28, 164, 2)); worn = np.clip(worn, 0, 1)[:, None]; c = c * (1 - .28 * worn) + .28 * worn * np.array([.66, .70, .72]); x, y = p0[:, 0], p0[:, 1]; z = (np.abs(x) < .0128) & (p0[:, 2] > .02) & (k != 1); th = np.sin(y * 2 * np.pi / .0042); tape = np.abs(x) > .0042; r = np.clip(.66 - .05 * a + .05 * b, .4, .9); hh = .05 * fine - .25 * pit; c[z] = np.where(tape[z][:, None], np.array([[.17, .19, .21]]), np.array([[.48, .49, .50]]) * (1 + .45 * th[z])[:, None]); r[z] = np.where(tape[z], .85, .38); hh[z] = np.where(tape[z], 0, .3 * th[z]); dirt = np.clip(step(-e, -.09, 0) * (.3 + noise(p0, 22, 165, 3)), 0, 1)[:, None]; return c * (1 - dirt * np.array([.20, .24, .30])), r, hh
def slacks(p0, s, al, k, e, cav, h):
    """Брюки: ровная шерсть без рыжей строчки, стрелка, низ в грязи."""
    K = h.o["height"] / 1.75; c, r, hh, a, b = weave(p0, s, cav, h.o["look"]["denim"], h, (.42, .42, .46), 760, 170); cr = G((np.abs(p0[:, 0]) - .105 * K - .05 * (.9 * K - p0[:, 1])) / .0016) * (p0[:, 2] > 0) * step(-p0[:, 1], -.80 * K, -.70 * K); c = c * (1 + .22 * cr)[:, None]; mud = np.clip(step(-p0[:, 1], -.24 * K, -.05 * K) * (.25 + noise(p0, 26, 173, 3)), 0, 1)[:, None]; return c * (1 - .45 * mud) + .45 * mud * np.array([.30, .27, .23]), r, hh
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
