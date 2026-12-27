"""Мелкие помощники для сеток: numpy, координаты игры."""
import numpy as np
def tris(f): return np.array([(p[0], p[i], p[i + 1]) for p in f for i in range(1, len(p) - 1)], np.int64)
def vnormals(v, t):
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; k = np.cross(b - a, c - a); n = np.zeros((len(v), 3))
    for i in range(3): np.add.at(n, t[:, i], k)
    return n / np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
def take(v, f, m, *more, biggest=False):
    """Оставить вершины по маске m (и вместе с ними всё из more). biggest — только самый большой связный кусок."""
    f = np.asarray(f); f = f[m[f].all(1)]
    if biggest:
        from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
        e = np.r_[f[:, :2], f[:, 1:3]]; _, l = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2), False); k = np.bincount(l[f[:, 0]]).argmax(); f = f[l[f[:, 0]] == k]
    u = np.unique(f); r = np.full(len(v), -1); r[u] = np.arange(len(u)); return (v[u], r[f], *[x[u] for x in more])
