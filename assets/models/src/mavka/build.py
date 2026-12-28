"""Мавка из готового напарника: python build.py КЛЮЧ (m, f или из partner/who)  ->  out/mavka-<кто>.glb и .json
Берёт assets/models/partner-<кто>.glb или who-<ключ>.glb, режет на спине рваный проём и загибает края. Карт и чужих клипов в файле нет: игра берёт их у напарника (json: like), поэтому второй раз видеопамять не тратится.
Вырезанное не выброшено, а помечено: пока на неё смотрят спереди и сбоку (до 100° от лица), крышка на месте и отличий от напарника нет совсем. Открывает её шейдер в client/src/art/mavka.ts, он же не рисует то своё, что видно сквозь проём.
Цвет вершин — служебный: r крышка (0 — не крышка, иначе насколько глубоко от края), g яркость ткани (изнанка темнеет), b насколько край загнут внутрь, когда проём открыт, a — исчезает ли деталь, если видна сквозь проём."""
import hashlib, json, os, subprocess, sys, tempfile, numpy as np
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
from kit.sdf import F as F32; from mavka import read, moves; from partner import glb, who as people
from partner.cloth import noise
WHO = sys.argv[1]; O_ = people.load(WHO); LEG = O_["legacy"]; SRC = f"assets/models/{people.file(WHO)}"; info = json.load(open(SRC + ".json")); d = read.load(SRC + ".glb"); r = d["rig"]; NB = len(r.names); ix = r.names.index
assert [sum(len(p["F"]) for p in l) for l in d["lods"]] == info["tris"], "glb и json напарника разошлись"
if "clips_from" in info: d["clips"] = read.load(f"assets/models/{info['clips_from']}.glb", mesh=False)      # у шестерых клипы общие
ARM = [i for i, b in enumerate(r.names) if any(k in b.lower() for k in ('arm', 'hand', 'elbow', 'wrist', 'finger', 'thumb')) and 'pack' not in b]; print('руки:', [r.names[i] for i in ARM])
class Part:
    """Кусок сетки с плотными весами: так просто резать рёбра пополам."""
    def __init__(s, p):
        s.mat, s.F = p["mat"], p["F"]; W = np.zeros((len(p["V"]), NB)); np.add.at(W, (np.arange(len(W))[:, None], p["J"]), p["W"]); s.A = np.hstack([p["V"], p["N"], p["U"], np.zeros((len(W), 1)), np.ones((len(W), 1)), np.zeros((len(W), 1)), np.ones((len(W), 1)), W])
    V = property(lambda s: s.A[:, :3]); N = property(lambda s: s.A[:, 3:6]); C = property(lambda s: s.A[:, 8:12]); W = property(lambda s: s.A[:, 12:])
def pieces(p):
    q = np.unique(np.round(p.V, 4), axis=0, return_inverse=True)[1].ravel(); f = q[p.F]; n = q.max() + 1; lab = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n)), directed=False)[1][q]; return lab, np.bincount(lab[p.F[:, 0]], minlength=lab.max() + 1)
# ---------- форма проёма: по телу, а не по числам одной фигуры ----------
p0 = Part(next(q for q in d["lods"][0] if q["mat"] == "body")); lab, cnt = pieces(p0); pk = [i for i in range(len(cnt)) if cnt[i] and p0.W[lab == i][:, ix("pack")].mean() > .5]; neck = r.pos["neck"][1]; ZB = float(r.pos["pack"][2]); K = O_["height"] / 1.75; PACK = bool(pk)
if PACK: big = max(pk, key=lambda i: cnt[i]); PV = p0.V[lab == big]; X = np.percentile(np.abs(PV[:, 0]), 99); Y0, Y1 = PV[:, 1].min(), PV[:, 1].max(); ZA = float(np.percentile(PV[:, 2], 2))
else: X, Y1, ZA = .150 * K, neck - .095 * K, ZB; Y0 = max(neck - .50 * K, O_["jacket"].get("hem", .895) * K + .005)      # без рюкзака проём прямо в спине куртки, от подола до ворота
box = lambda x, y, x0, x1, y0, y1, R: np.hypot(np.maximum(np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + R, 0), np.maximum(np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + R, 0)) + np.minimum(np.maximum(np.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + R, np.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + R), 0) - R
# рюкзак сверху уже, чем посередине: полуширина по высоте снята с самой сетки
_y = np.linspace(Y0 + .02, Y1 - .025, 14); _w = np.array([np.abs(PV[np.abs(PV[:, 1] - q) < .03, 0]).max() for q in _y]) if PACK else X * (1 - .10 * np.linspace(0, 1, 14) ** 2); _w = np.convolve(np.r_[_w[0], _w, _w[-1]], [.25, .5, .25], "valid"); HW = lambda y: np.interp(y, _y, _w)
def rag(x, y, seed, k=1., big=.030, slit=.026):
    """Рвётся по нити: глубокие узкие надрывы и мелкая бахрома."""
    q = np.stack([x, y, np.zeros_like(x) + seed * 3.1], 1); a = noise(q, 9, seed, 2); b = noise(q, (30, 20, 1), seed + 1, 1); return k * (big * a + slit * np.abs(b) - .3 * slit)
def flap(x, y, a, b, r0, bend=0.):
    """Лоскут: от края a к кончику b, сужается. Меньше нуля внутри."""
    a, b = np.array(a), np.array(b); d = b - a; L = np.linalg.norm(d); u = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / L ** 2, 0, 1); n = np.array([-d[1], d[0]]) / L; cx, cy = a[0] + d[0] * u + n[0] * bend * u * u, a[1] + d[1] * u + n[1] * bend * u * u; return np.hypot(x - cx, y - cy) - r0 * (1 - u) ** .8 - .002
H_ = Y1 - Y0
FLAPS = [((-.62, .0), (-.30, .30), .046, .020), ((.02, .0), (.12, .13), .034, -.006), ((.62, .0), (.50, .25), .040, -.016), ((1., .40), (.42, .52), .040, -.022), ((1., .74), (.62, .60), .030, .012), ((-1., .60), (-.66, .49), .034, .0), ((-.62, 1.), (-.50, .80), .034, .010), ((.55, 1.), (.40, .72), .030, -.012)]      # доли полуширины и высоты: низ и правая сторона рвутся сильнее всего
def fA(P, k=1.):
    """Рюкзак: почти вся задняя стенка, сверху между лямками насквозь. Обод по краю цел везде, поэтому ничего не висит в воздухе."""
    x, y = P[:, 0], P[:, 1]; w = HW(y); s = x * X / w; a = box(s, y, -X + .017, X - .015, Y0 + .020, Y1 - .030, .045); b = box(x, y, -.034, .038, Y1 - .10, Y1 + .20, .02); f = np.minimum(a, b) + rag(x, y, 3, k, .062, .010)
    if k > .9:
        for (ax, ay), (bx, by), r0, bn in FLAPS: f = np.maximum(f, -flap(s, y, (ax * X, Y0 + ay * H_), (bx * X, Y0 + by * H_), r0, bn))
    top = np.minimum(box(s, y, -X + .008, X - .008, Y0 + .010, Y1 - .012, .05), b); return np.maximum(f, top)
def fB(P, k=1.):
    """Куртка и капюшон: от пояса до воротника, лямки остаются висеть поперёк."""
    x, y = P[:, 0], P[:, 1]; w = HW(np.minimum(y, Y1 - .10)) * (1 - .42 * np.clip((y - Y1 + .07) / (neck - Y1 + .02), 0, 1)); return box(x * X / w, y, -X + .034, X - .034, Y0 + .05, neck - .032, .05) + rag(x, y, 8, k)
TOP = lambda y: (y - Y0) / (neck - Y0)
def split(p, L, mark, f):
    """Поделить рёбра длиннее L у треугольников, которые пересекает край."""
    for _ in range(7):
        t = p.F; v = p.V; g = f(v); m = mark(p); gt = g[t]; e = np.stack([np.linalg.norm(v[t[:, i]] - v[t[:, (i + 1) % 3]], axis=1) for i in range(3)], 1); near = m & ((gt.min(1) < .002) & (gt.max(1) > -.002) | (np.abs(gt).min(1) < .35 * e.max(1)) & (e.max(1) > 2.2 * L)); long = (e > L) & near[:, None]
        if not long.any(): break
        E = np.sort(np.stack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]], 1), axis=2); key = E[..., 0].astype(np.int64) * len(v) + E[..., 1]; bad = np.unique(key[long]); cut = np.isin(key, bad); K = {int(k): len(v) + i for i, k in enumerate(bad)}; mid = np.stack([bad // len(v), bad % len(v)], 1); A2 = (p.A[mid[:, 0]] + p.A[mid[:, 1]]) / 2; A2[:, 3:6] /= np.linalg.norm(A2[:, 3:6], axis=1)[:, None] + 1e-12; p.A = np.r_[p.A, A2]; out = [t[~cut.any(1)]]; add = []
        for i in np.where(cut.any(1))[0]:
            a = t[i]; q = [K.get(int(k)) if c else None for k, c in zip(key[i], cut[i])]; n = sum(c is not None for c in q)
            if n == 3: add += [(a[0], q[0], q[2]), (q[0], a[1], q[1]), (q[2], q[1], a[2]), (q[0], q[1], q[2])]
            elif n == 1: j = next(k for k in range(3) if q[k] is not None); add += [(a[j], q[j], a[(j + 2) % 3]), (q[j], a[(j + 1) % 3], a[(j + 2) % 3])]
            else: j = next(k for k in range(3) if q[k] is None); b0, b1, c = a[j], a[(j + 1) % 3], a[(j + 2) % 3]; m1, m2 = q[(j + 1) % 3], q[(j + 2) % 3]; add += [(m1, c, m2), (b0, b1, m1), (b0, m1, m2)]
        p.F = np.r_[out[0], np.array(add, np.int64)]
def snap(p, mark, f, k=.34):
    """Вершины у самого края подвинуть на край вдоль ребра: без этого он крошится на щепки. Вершины на стыках развёртки не трогаем."""
    g = f(p.V); t = p.F[mark(p)]; e = np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]; e = np.unique(np.sort(e, 1), axis=0); e = e[g[e[:, 0]] * g[e[:, 1]] < 0]; q = np.unique(np.round(p.V, 5), axis=0, return_inverse=True)[1].ravel(); one = np.bincount(q)[q] == 1; best = {}
    for a, b in np.r_[e, e[:, ::-1]]:
        w = g[a] / (g[a] - g[b])
        if w < k and one[a] and w < best.get(a, (1, 0))[0]: best[a] = (w, b)
    old = p.A.copy(); z = np.zeros(len(p.A), bool)
    for a, (w, b) in best.items():
        if z[b]: continue
        p.A[a] = old[a] * (1 - w) + old[b] * w; p.A[a, 3:6] /= np.linalg.norm(p.A[a, 3:6]) + 1e-12; z[a] = True
    return z
def cut(p, mark, f, deep):
    """Разрезать по f = 0. Внутри — крышка (r > 0). Возвращает отрезки края на оставшейся стороне. Вся крышка нужна: сбоку, в щель между рюкзаком и курткой, видна даже середина спины."""
    z = snap(p, mark, f); m = mark(p); g = f(p.V); g[z] = 0; g = np.where(~z & (np.abs(g) < 1e-5), 1e-5, g); keep, lid, new, memo, n0 = list(map(tuple, p.F[~m])), [], [], {}, len(p.A)
    def on(a, b):
        k = (min(a, b), max(a, b))
        if k not in memo: a, b = k; t = g[a] / (g[a] - g[b]); w = p.A[a] * (1 - t) + p.A[b] * t; w[3:6] /= np.linalg.norm(w[3:6]) + 1e-12; memo[k] = n0 + len(new); new.append(w)
        return memo[k]
    fan = lambda q: [(q[0], q[i], q[i + 1]) for i in range(1, len(q) - 1)]
    for t in p.F[m]:
        gt = g[t]
        if (gt >= 0).all(): keep.append(tuple(t)); continue
        if (gt <= 0).all(): lid.append(tuple(t)); continue
        ins, outs = [], []
        for i in range(3):
            a, b = t[i], t[(i + 1) % 3]
            if g[a] <= 0: ins.append(a)
            if g[a] >= 0: outs.append(a)
            if g[a] * g[b] < 0: c = on(a, b); ins.append(c); outs.append(c)
        lid += fan(ins); keep += fan(outs)
    # лоскуты, которые после разреза ни на чём не держатся, уходят вместе с крышкой
    P_ = np.r_[p.A, np.array(new).reshape(-1, p.A.shape[1])][:, :3]; K = np.array(keep, np.int64).reshape(-1, 3); q = np.unique(np.round(P_, 4), axis=0, return_inverse=True)[1].ravel(); k = q[K]; nq = q.max() + 1; lab = connected_components(coo_matrix((np.ones(len(k) * 2), (np.r_[k[:, 0], k[:, 1]], np.r_[k[:, 1], k[:, 2]])), (nq, nq)), directed=False)[1][k[:, 0]]; ar = np.linalg.norm(np.cross(P_[K[:, 1]] - P_[K[:, 0]], P_[K[:, 2]] - P_[K[:, 0]]), axis=1) / 2; area = np.bincount(lab, ar); hit = np.zeros(len(area), bool); zz = np.r_[z, np.ones(len(new), bool)]; hit[lab[zz[K].any(1)]] = True; loose = (hit & (area < .006))[lab]; keep = list(map(tuple, K[~loose])); lid += list(map(tuple, K[loose]))
    # дырочки меньше 12 см² — не прореха, а сор: они возвращаются в ткань
    if lid: K = np.array(lid, np.int64).reshape(-1, 3); k = q[K]; lab = connected_components(coo_matrix((np.ones(len(k) * 2), (np.r_[k[:, 0], k[:, 1]], np.r_[k[:, 1], k[:, 2]])), (nq, nq)), directed=False)[1][k[:, 0]]; area = np.bincount(lab, np.linalg.norm(np.cross(P_[K[:, 1]] - P_[K[:, 0]], P_[K[:, 2]] - P_[K[:, 0]]), axis=1) / 2); pin = (area < .0012)[lab]; keep += list(map(tuple, K[pin])); lid = list(map(tuple, K[~pin]))
    p.A = np.r_[p.A, np.array(new).reshape(-1, p.A.shape[1])]; zero = np.r_[z, np.ones(len(new), bool)]; ed = lambda T: {(min(a, b), max(a, b)) for t in T for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])) if zero[a] and zero[b]}; seg = sorted(ed(keep) & ed(lid)); L_ = np.array(lid, np.int64).reshape(-1, 3)
    u = np.unique(L_); rm = np.full(len(p.A), -1); rm[u] = len(p.A) + np.arange(len(u)); B = p.A[u].copy(); B[:, 8] = np.clip(.06 + .94 * -f(B[:, :3]) / deep, .06, 1); p.A = np.r_[p.A, B]; K = np.array(keep, np.int64).reshape(-1, 3); p.F = np.r_[K, rm[L_]] if len(L_) else K; return seg, len(L_)
def bend(p, m, f, flaps):
    """b: насколько вершина загнута внутрь, когда проём открыт. Край чуть, лоскуты сильно, к кончику больше."""
    P = p.V; g = f(P); deep = 0.; k = .30 * np.clip(1 - g / .022, 0, 1)
    if flaps:
        s = P[:, 0] * X / HW(P[:, 1]); wide = box(s, P[:, 1], -X + .017, X - .015, Y0 + .020, Y1 - .030, .045); k = np.maximum(k, np.clip(-wide / .055, 0, 1) ** 1.3); deep = np.clip(-wide / .020, 0, 1)
    k = np.where(m & (p.C[:, 0] == 0) & (p.N[:, 2] < .3), np.clip(k, 0, 1), 0); p.C[:, 2] = k; p.C[:, 1] = 1 - .97 * np.where(k > 0, np.maximum(np.clip((k - .06) / .40, 0, 1) ** .8, deep), 0)
def rim(p, seg, f, rings, own=0.):
    """Загнутый край и изнанка: кольца от края внутрь. rings: (вдоль стенки к середине, вглубь, яркость, сдвиг развёртки)."""
    if not seg or not rings: return 0
    s = np.array(seg); u, inv = np.unique(s, return_inverse=True); inv = inv.reshape(-1, 2); B = p.A[u]; P, N = B[:, :3], B[:, 3:6].copy(); h = 1e-3
    q = np.unique(np.round(P, 4), axis=0, return_inverse=True)[1].ravel(); acc = np.zeros((q.max() + 1, 3)); np.add.at(acc, q, N); N = acc[q]; N /= np.linalg.norm(N, axis=1)[:, None]
    G = -np.stack([f(P + [h, 0, 0]) - f(P - [h, 0, 0]), f(P + [0, h, 0]) - f(P - [0, h, 0]), np.zeros(len(P))], 1); G = G / (np.linalg.norm(G, axis=1)[:, None] + 1e-9); np.zeros(0); I = G - (G * N).sum(1)[:, None] * N; I /= np.linalg.norm(I, axis=1)[:, None] + 1e-9; wob = np.clip(1 + .9 * noise(P, 22, 21, 2), .55, 1.6)
    base = len(p.A); n = len(u); V = [P] + [P + I * (a * (wob if i else 1 + 0 * wob))[:, None] - N * b for i, (a, b, _, _) in enumerate(rings)]; rows = []
    # развёртка идёт дальше от края, как у настоящей ткани, но недалеко: рядом чужие куски листа
    for k, v in enumerate(V):
        R_ = B.copy(); R_[:, :3] = v; sh = 1. if k == 0 else rings[k - 1][2]; R_[:, 9] *= sh; R_[:, 8] = 0; R_[:, 11] = own; mix = min(1., k / 1.5); nn = N * (1 - mix) + I * mix; R_[:, 3:6] = nn / np.linalg.norm(nn, axis=1)[:, None]; rows.append(R_)
    p.A = np.r_[p.A, np.concatenate(rows)]; T = []
    for k in range(len(V) - 1):
        for a, b in inv: i, j, i2, j2 = (base + k * n + a, base + k * n + b, base + (k + 1) * n + a, base + (k + 1) * n + b); T += [(i, j, j2), (i, j2, i2)]
    if not T: return 0
    T = np.array(T); v = p.A[:, :3]; c = np.cross(v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]); w = p.A[T][:, :, 3:6].mean(1); flip = (c * w).sum(1) < 0; T[flip] = T[flip][:, ::-1]; T = T[np.linalg.norm(c, axis=1) > 1e-9]; p.F = np.r_[p.F, T]; return len(T)
LEVEL = [dict(L=.041 if WHO == "m" else .053 if LEG else .050, rings=[(.007, .007, .36, 0), (.017, .026, .015, 0)], k=1.), dict(L=.05, rings=[(.008, .010, .12, 0)], k=1.), dict(L=.10, rings=[], k=.5)]
lods, stat = [], []
for l, (src, o) in enumerate(zip(d["lods"], LEVEL)):
    out = []; st = {}
    for q in src:
        p = Part(q); tn = lambda p: p.N[p.F].mean(1); tc = lambda p: p.V[p.F].mean(1); a, b = (lambda P: fA(P, o["k"])), (lambda P: fB(P, o["k"]))
        if p.mat == "body" and PACK:      # только сам рюкзак: лямки и петля висят как висели
            lab, cnt = pieces(p); own = p.W[:, ix("pack")] > .5; c_ = np.array([abs(p.V[lab == i][:, 0].mean()) if (lab == i).any() else 9 for i in range(len(cnt))]); strap = c_ > .05; pack = own & ~strap[lab]; p.C[pack, 3] = 0; idp = pack.astype(float); idp_ = lambda p: p.A[:, -1] > .99; p.A = np.hstack([p.A, idp[:, None]]); mark = lambda p: (p.A[p.F][:, :, -1].min(1) > .99) & (tn(p)[:, 2] < .30); split(p, o["L"], mark, a); seg, n = cut(p, mark, a, X * .8); l < 2 and bend(p, idp_(p), a, True); st["рюкзак"] = (n, rim(p, seg, a, o["rings"])); p.A = p.A[:, :-1]
        if p.mat == "body" and not LEG:      # куртка шестерых лежит вместе со всем остальным: спина — это место, а не материал; рюкзак с лямками не трогаем
            arm = p.W[:, [i for i in ARM if any(k in r.names[i] for k in ("upperarm", "forearm"))]].sum(1); own = p.W[:, ix("pack")] > .5; p.C[~own, 3] = (1 - .5 * np.clip(arm * 2.2, 0, 1))[~own]; mark = lambda p: (tn(p)[:, 2] < .25) & (tc(p)[:, 2] < -.045) & (p.W[p.F][:, :, ix("pack")].max(1) < .5) & (tc(p)[:, 1] > Y0) & (tc(p)[:, 1] < neck + .03); split(p, o["L"] * 1.9, mark, b); seg, n = cut(p, mark, b, X * .8); st["спина"] = (n, rim(p, seg, b, o["rings"] if not PACK else o["rings"][-1:], .5))
        if p.mat == "jacket": arm = p.W[:, ARM].sum(1); p.C[:, 3] = 1 - .5 * np.clip(arm * 2.2, 0, 1); mark = lambda p: (tn(p)[:, 2] < .25) & (tc(p)[:, 2] < -.045); split(p, o["L"] * 1.9, mark, b); seg, n = cut(p, mark, b, X * .8); st["куртка"] = (n, rim(p, seg, b, o["rings"][-1:], .5))
        out.append(p)
    lods.append(out); stat.append(st); print("ступень", l, {p.mat: len(p.F) for p in out}, sum(len(p.F) for p in out), "крышка, край:", st)
# ---------- один набор вершин на все ступени, как у напарника ----------
Vs, Fs, o = [], [], 0
for l in lods:
    fs = []
    for p in l: u = np.unique(p.F); m = np.full(len(p.A), -1); m[u] = np.arange(len(u)) + o; Vs.append(p.A[u]); fs.append((p.mat, m[p.F])); o += len(u)
    Fs.append(fs)
A = np.concatenate(Vs); J, W = glb.top4({b: A[:, 12 + i] for i, b in enumerate(r.names) if A[:, 12 + i].any()}, r.names); mats = {k: dict(color=(1., 1., 1.), rough=1.) for k in ("jacket" if LEG else "badge", "body", "hair")}
cl = moves.all(d, WHO); raw = f"out/mavka-{WHO}-raw.glb"; path = f"out/mavka-{WHO}.glb"
hole = dict(w=[round(float(HW(np.linspace(Y0 + .02, Y0 + .6 * H_, 9)).min()), 4), round(float(HW(Y1 - .05)), 4)], za=round(ZA, 4), zb=round(ZB, 4), x=round(float(X), 4), y=[round(float(Y0), 4), round(float(Y1), 4), round(float(neck), 4)], bone="pack")
glb.write(raw, f"mavka-{WHO}", A[:, :3], A[:, 3:6], J, W, Fs, mats, r, cl, UV=A[:, 6:8], COL=np.clip(A[:, 8:12], 0, 1), extras={"like": people.file(WHO), **{k: info[k] for k in ("clips_from", "hips") if k in info}, "hole": hole, "height": info["height"], "of": info["bytes"], "mate": hashlib.sha256(open(SRC + ".glb", "rb").read()).hexdigest()[:16]}, raw=True)
q = subprocess.run([os.environ["KIT"] + "/gltfpack", "-i", raw, "-o", path, "-kn", "-km", "-ke", "-kv", "-cc", "-vpf", "-vtf", "-vn", "10", "-vc", "8", "-at", "16", "-ar", "12", "-af", "30"], capture_output=True, text=True); print((q.stdout + q.stderr)[-500:]); assert q.returncode == 0
glb.name_lods(path); j = json.load(open(raw[:-4] + ".json")); j["bytes"] = os.path.getsize(path); json.dump(j, open(path[:-4] + ".json", "w"), ensure_ascii=False, indent=1); os.remove(raw); os.remove(raw[:-4] + ".json"); print("готово", path, j["bytes"], j["tris"], "вершин", len(A), "геометрия на карте, МБ", round((len(A) * (12 + 8 + 4 + 4 + 8 + 4) + sum(j["tris"]) * 6) / 1e6, 2), hole)
