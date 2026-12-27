"""Упрощение сетки из meshoptimizer: индексы меняются, вершины и развёртка остаются."""
import ctypes, os, numpy as np
L = None
def simplify(V, N, UV, fa, ratio, err=.06, lock=False, more=None):      # lock — край куска не трогать: рядом та же сетка без упрощения; more — ещё признаки вершин, например веса костей: где они меняются, точки остаются
    global L
    if L is None: L = ctypes.CDLL(os.path.join(os.path.dirname(__file__), "libmeshopt.so")); L.meshopt_simplifyWithAttributes.restype = ctypes.c_size_t; L.meshopt_simplifyScale.restype = ctypes.c_float
    ix = np.ascontiguousarray(fa, np.uint32).ravel(); A = np.ascontiguousarray(np.hstack([N * .5, UV * 1.] + ([more] if more is not None else [])), np.float32); q = A.shape[1]; w = np.ones(q, np.float32); V = np.ascontiguousarray(V, np.float32); P = lambda a: a.ctypes.data_as(ctypes.c_void_p); z = ctypes.c_size_t; k = int(len(ix) * ratio) // 3 * 3
    for opt, e in ((0, err), (4, err * 2)):      # 4 = Prune: выкинуть мелкие островки
        out = np.empty(len(ix), np.uint32); r = ctypes.c_float(); n = L.meshopt_simplifyWithAttributes(P(out), P(ix), z(len(ix)), P(V), z(len(V)), z(12), P(A), z(4 * q), P(w), z(q), None, z(k), ctypes.c_float(e), ctypes.c_uint(opt | lock), ctypes.byref(r))
        if n <= k * 1.25: break
    if n > k * 1.25: L.meshopt_simplifySloppy.restype = z; m = L.meshopt_simplifySloppy(P(out), P(ix), z(len(ix)), P(V), z(len(V)), z(12), None, z(k), ctypes.c_float(1.), ctypes.byref(r)) if False else n; n = m
    return out[:n].reshape(-1, 3).astype(np.int64)
