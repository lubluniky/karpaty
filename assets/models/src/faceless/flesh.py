"""Голова со стёртым лицом, кисти и ботинки безбилетника (вызывает heavy.py)."""
import numpy as np, bpy
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter
from people import rig
CEN = np.array([0, 1.625, .035])
def polar(v): d = v - CEN; r = np.linalg.norm(d, axis=1); return np.arctan2(d[:, 0], d[:, 2]), np.arcsin(np.clip(d[:, 1] / np.maximum(r, 1e-9), -1, 1)), r
NP, NE = 1080, 540
def look(M, ph, el): return map_coordinates(M, [(ph / (2 * np.pi) + .5) * NP % NP, (el / np.pi + .5) * NE - .5], order=1, mode="grid-wrap")
def smear(M, span, n=25, ends=.35):
    """Длинная выдержка: голова повернулась на span градусов, пока открыт затвор. ends — вес начала и конца, там голова задержалась."""
    w = np.ones(n) * (1 - 2 * ends) / n; w[0] += ends * 1.25; w[-1] += ends * .75; return sum(q * np.roll(M, int(round(s * span / 360 * NP)), 0) for s, q in zip(np.linspace(0, 1, n), w))
def head(kind):
    from faceless.heavy import body, tris, vnormals, save, noise, step, mix, put
    from mathutils.bvhtree import BVHTree; from kit import bl
    v, f = body("male", 3); y = v[:, 1]; m = (y > 1.40) & (np.abs(v[:, 0]) < .15); f = [p for p in f if all(m[i] for i in p)]; t = tris(f); bv = BVHTree.FromPolygons(v.tolist(), t.tolist())
    ph = (np.arange(NP) / NP - .5) * 2 * np.pi; el = ((np.arange(NE) + .5) / NE - .5) * np.pi; D = np.stack([np.sin(ph)[:, None] * np.cos(el), np.broadcast_to(np.sin(el), (NP, NE)), np.cos(ph)[:, None] * np.cos(el)], -1); M = np.full((NP, NE), .1)
    for i in range(NP):
        for j in range(NE):
            if el[j] < -1.2: continue
            h = bv.ray_cast((CEN + D[i, j] * .30).tolist(), (-D[i, j]).tolist(), .30); M[i, j] = .30 - h[3] if h[0] else .1
    bl.log("карта головы"); M = gaussian_filter(M, (1.2, 1.2), mode="nearest"); soft = gaussian_filter(M, (26, 20), mode="nearest"); S = smear(M, 26.); S = gaussian_filter(S, (6, 3.2), mode="nearest"); S = soft + (S - soft) * .55; P, E = np.meshgrid(ph, el, indexing="ij")
    face = step(-np.abs(P - .10), -1.28, -.80) * step(E, -.66, -.44) * step(-E, -.62, -.36); R = M * (1 - face) + S * face
    # волосы: зачёсаны назад, мокрые; линия роста
    X, Y, Z = (CEN[i] + D[..., i] * R for i in range(3)); line = 1.705 - .055 * step(-Z, -.10, .02) - .075 * step(-Z, -.045, .055) - .05 * step(-Z, .0, .06) + .004 * noise(np.stack([X, Y, Z], -1).reshape(-1, 3), (60, 20, 60), 8).reshape(X.shape); hair = step(Y - line, -.004, .007); ear = np.exp(-((np.abs(P) - 1.50) / .20) ** 2 - ((E + .02) / .26) ** 2); hair = hair * (1 - ear)
    a = np.arctan2(X + .035, .10 + 0 * X) * 60; strand = noise(np.stack([a.ravel(), (Z * 6).ravel(), (Y * 6).ravel()], 1), 1., 9, 3).reshape(X.shape); part = np.exp(-((X - .042) / .0035) ** 2) * (Z > -.02) * (Y > 1.66); R = R + hair * (.0075 + .0022 * strand - .006 * part)
    # цвет: снимок на старой бумаге, черты смазаны той же выдержкой
    x, yy = X, Y; blob = lambda cx, cy, sx, sy, k: k * np.exp(-((x - cx) / sx) ** 2 - ((yy - cy) / sy) ** 2) * (Z > .06); dark = sum(blob(q * .033, 1.638, .017, .0095, .95) + blob(q * .036, 1.655, .019, .0045, .55) + blob(q * .010, 1.590, .006, .004, .7) + blob(q * .034, 1.622, .016, .010, .25) for q in (-1, 1)) + blob(0, 1.557, .024, .0028, .75) + blob(0, 1.548, .016, .004, .25); dark = smear(np.clip(dark, 0, 1), 26., ends=.30); dark = 1 - np.exp(-3.4 * gaussian_filter(dark, (4, 2.2))); rnd = noise(np.stack([P.ravel() * 2, E.ravel() * 70, 0 * E.ravel()], 1), 1., 11, 3).reshape(P.shape); streak = noise(np.stack([P.ravel() * 5, E.ravel() * 220, 0 * E.ravel() + 3], 1), 1., 12, 2).reshape(P.shape)
    L = .50 * (1 - .93 * np.clip(dark, 0, 1)) * (1 + face * (.10 * rnd + .05 * streak)); C = L[..., None] * np.array([1., .965, .90]); C = C * (1 - hair[..., None]) + np.array([.030, .029, .028]) * (1 + .6 * strand[..., None]) * hair[..., None]; Rg = .50 * (1 - hair) + .34 * hair + .06 * rnd * (1 - hair)
    # сетка: шар направлений до подбородка, шея из тела
    pv = CEN + D * R[..., None]; j0 = int(np.searchsorted(el, -.95)); idx = np.arange(NP * NE).reshape(NP, NE); q = []; ii = np.arange(NP); i2 = (ii + 1) % NP
    for j in range(j0, NE - 1): q.append(np.stack([idx[ii, j], idx[i2, j], idx[i2, j + 1], idx[ii, j + 1]], 1))
    q = np.concatenate(q); T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); HV, HC, HR = pv.reshape(-1, 3), C.reshape(-1, 3), Rg.reshape(-1); n = vnormals(HV, T)
    PL = lambda v: (v[:, 1] - 1.5375) * .952 + (v[:, 2] - .015) * .306; T = T[(PL(HV) > -.018)[T].all(1) & (np.abs(HV[:, 0]) < .12)[T].all(1)]; T = T[np.max([np.linalg.norm(HV[T[:, i]] - HV[T[:, (i + 1) % 3]], axis=1) for i in range(3)], 0) < .005]
    if ((HV[T].mean(1) - CEN) * np.cross(HV[T[:, 1]] - HV[T[:, 0]], HV[T[:, 2]] - HV[T[:, 0]])).sum() < 0: T = T[:, ::-1]
    NV = v; nm = ((PL(NV) < .006) | ((PL(NV) < .035) & (NV[:, 2] < .10) & (np.abs(NV[:, 0]) < .066))) & (NV[:, 1] > 1.41) & (np.abs(NV[:, 0]) < .14); nt = t[nm[t].all(1)]; NC = np.full((len(NV), 3), .40) * [1., .965, .90]; NR = np.full(len(NV), .55); V = np.r_[HV, NV]; TT = np.r_[T, nt + len(HV)]; u = np.unique(TT); r = np.full(len(V), -1); r[u] = np.arange(len(u)); save(kind, "head", v=V[u], f=r[TT], p0=V[u], c=np.r_[HC, NC][u], r=np.r_[HR, NR][u])
def limbs(kind):
    from faceless.heavy import body, tris, vnormals, save, noise, step, sdf, mc, R_
    v, f = body("male", 3); W = rig.skin(v, R_); t = tris(f); h = np.zeros(len(v), bool)
    for s, sx in (("l", 1), ("r", -1)): u = R_.pos[f"hand_{s}"] - R_.pos[f"forearm_{s}"]; h |= (v[:, 0] * sx > .24) & (v[:, 1] > .5) & ((v - R_.pos[f"hand_{s}"]) @ (u / np.linalg.norm(u)) > -.055)
    # пальцы на восьмую длиннее, чем надо
    for s in "lr": a = R_.pos[f"fingers_{s}"]; d = R_.tip[f"fingers_{s}"] - a; L = np.linalg.norm(d); d = d / L; k = (v - a) @ d; v = v + np.where((k > -.01) & h & (v[:, 0] * (1 if s == "l" else -1) > 0), np.maximum(k + .01, 0) * .14, 0)[:, None] * d
    ft = t[h[t].all(1)]; u = np.unique(ft); r = np.full(len(v), -1); r[u] = np.arange(len(u)); hv = v[u]; tip = np.maximum(*[step((hv - R_.pos[f"fingers_{s}"]) @ ((R_.tip[f"fingers_{s}"] - R_.pos[f"fingers_{s}"]) / np.linalg.norm(R_.tip[f"fingers_{s}"] - R_.pos[f"fingers_{s}"])), .02, .11) for s in "lr"]); L = .40 * (1 - .45 * tip) * (1 + .10 * noise(hv, 45, 2) + .05 * noise(hv, 160, 6)); save(kind, "hands", v=hv, f=r[ft], p0=hv, c=L[:, None] * np.array([1., .955, .89]), r=np.full(len(hv), .5))
    # ботинки: стопа без пальцев, подошва и каблук
    n = vnormals(v, t); m = (v[:, 1] < .20) & (v[:, 0] > 0); g = .0035; lo = np.array([.10, -.012, -.15]); sh = (62, 52, 106); d, G = sdf(v[m], n[m], lo, sh, g); d = d.reshape(sh); X, Y, Z = (G[:, i].reshape(sh) for i in range(3)); low = np.repeat(d.min(1, keepdims=True), sh[1], 1); d = gaussian_filter(d, (3.2, 2.2, 3.2)) - .0075; up = np.maximum(d, .024 - Y); out = gaussian_filter(low, (4, 0, 3)); waist = .003 * np.exp(-((Z + .02) / .03) ** 2); sole = np.maximum(out - .0115 + waist, np.maximum(Y - .026, .012 - Y)); heel = np.maximum(np.maximum(out - .010, Z + .045), np.maximum(Y - .024, -Y + .0005)); S = np.minimum(np.minimum(up, sole), heel); S = np.maximum(S, Y - .125); bv, bf = mc(gaussian_filter(S, .7), lo, g); bv[:, 1] = np.maximum(bv[:, 1], 0)
    c = np.array([.045, .040, .037]) * (1 + .5 * noise(bv, 40, 7))[:, None]; mud = step(-bv[:, 1], -.055, -.012) * (.6 + .4 * noise(bv, 60, 8)); c = c * (1 - mud[:, None]) + np.array([.085, .072, .056]) * mud[:, None]; c[bv[:, 1] < .024] = [.030, .027, .025]; rr = .32 + .4 * mud; V = np.r_[bv, bv * [-1, 1, 1]]; F = np.r_[bf, bf[:, ::-1] + len(bv)]; save(kind, "shoes", v=V, f=F, p0=V, c=np.r_[c, c], r=np.r_[rr, rr])
