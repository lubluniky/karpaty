"""Дыры в пальто: контуры края сшитой сетки (законных четыре: подол, ворот, две манжеты), тёмные пятна на карте цвета. python holes.py ИМЯ"""
import sys, pickle, numpy as np
from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
d = pickle.load(open(f"/tmp/stage-people/{sys.argv[1]}-bake.pkl", "rb")); names = [n for n, _ in d["lod"]]; V, FA, UV, P = d["V"].astype(float), d["FA"], d["UV"], np.asarray(d["PID"]); print(names, V.shape, FA.shape, P.shape)
c = names.index("coat"); f = FA[P == c] if len(P) == len(FA) else FA[(P[FA] == c).all(1)]; u, i = np.unique(np.round(V, 5), axis=0, return_inverse=True); g = i.reshape(-1)[f]
e = np.sort(np.concatenate([g[:, [0, 1]], g[:, [1, 2]], g[:, [2, 0]]]), 1); q, n = np.unique(e, axis=0, return_counts=True); b = q[n == 1]; print("рёбер", len(q), "краевых", len(b), "тройных", int((n > 2).sum()))
_, l = connected_components(coo_matrix((np.ones(len(b)), (b[:, 0], b[:, 1])), (len(u),) * 2), directed=False)
for k in np.unique(l[b[:, 0]]): p = u[np.unique(b[l[b[:, 0]] == k])]; print("контур", len(p), "центр", np.round(p.mean(0), 3), "размах", np.round(np.ptp(p, 0), 3))
im = np.asarray(d["tex"]["color"].convert("RGB")).astype(float) / 255; S = len(im); lin = np.where(im < .04045, im / 12.92, ((im + .055) / 1.055) ** 2.4)
w = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]]) / np.array([[3], [6], [6], [6]]); t = np.einsum("kj,njd->nkd", w, UV[f]); a = np.linalg.norm(np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]), axis=1) * 5e3; at = lambda x: x[np.clip((t[..., 1] * len(x)).astype(int), 0, len(x) - 1), np.clip((t[..., 0] * len(x)).astype(int), 0, len(x) - 1)]
m = at(lin).mean((1, 2)); print("альбедо среднее %.3f" % np.average(m, weights=a), "5%% %.3f 95%% %.3f" % tuple(np.percentile(m, (5, 95))))
z = at(np.asarray(d["tex"]["normal"].convert("RGB")).astype(float))[..., 2].mean(1) / 127.5 - 1; bad = z < .45; print("граней с заваленной нормалью", int(bad.sum()), "площадь см2 %.1f" % a[bad].sum()); [print("  ", np.round(V[f[j]].mean(0), 3), "z %.2f" % z[j], "%.1f см2" % a[j]) for j in np.argsort(-a * bad)[:min(12, int(bad.sum()))]]
