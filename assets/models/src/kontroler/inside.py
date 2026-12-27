"""Где прятать темя под фуражкой: по всем клипам меряет, насколько глубоко оно внутри шинели. python inside.py [шаг кадров]. Меньше нуля — торчит."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler.hi import *; from kontroler import hi, build, clips, poses; from mathutils.bvhtree import BVHTree; from mathutils import Vector
bl.reset(); R, D = hi.load(); d = pickle.load(open(build.CACHE, "rb")); build.reweigh(d, R, D); nm = [l[0] for l in d["lod"]]; V = d["V"].astype(float); J, W = d["jw"]; W = W / W.sum(1)[:, None]; ids = [nm.index(k) for k in ("coat", "collar") if k in nm]; F_ = d["FA"][np.isin(d["PID"], ids)]; u, r = np.unique(F_, return_inverse=True); F_ = r.reshape(-1, 3); s = V[np.unique(d["FA"][d["PID"] == nm.index("scalp")])]; c0 = (s.min(0) + s.max(0)) / 2; q = R_(0, 90, 0); S0 = np.array([qrot(q, x) for x in s - c0])
ST = int(sys.argv[1]) if len(sys.argv) > 1 else 6; C = [("chest", y, z) for y in (1.50, 1.58, 1.66, 1.74, 1.82) for z in (.0, .02, .04)] + [("hips", y, z) for y in (1.05, 1.15, 1.25, 1.35, 1.45) for z in (.0, .03)]; worst = {c: (9, "") for c in C}
for n, (dur, fn, _, _) in clips.CLIPS.items():
    if n in ("bare", "aside", "aside_walk"): continue
    f = fn(R)
    for k in range(0, int(dur * 30) + 1, ST):
        p = f(k / 30); G = R.fk(hi.delt(R, p)); A = np.zeros((len(R.names), 3, 4))
        for i, b in enumerate(R.names): a, t = G[b]; M = np.stack([qrot(a, e) for e in np.eye(3)], 1); A[i, :, :3] = M; A[i, :, 3] = t - M @ R.pos[b]
        v = np.einsum("nk,nkij,nj->ni", W[u], A[J[u].astype(int)], np.c_[V[u], np.ones(len(u))]); T = BVHTree.FromPolygons(v.tolist(), F_.tolist())
        for c in C:
            if "scalp" in p: continue
            a, t = G[c[0]]; P = np.array([qrot(a, x) for x in S0 + [0, c[1], c[2]] - R.pos[c[0]]]) + t; m = 9
            for x in P: loc, no, _, dist = T.find_nearest(x.tolist()); m = min(m, dist if (loc - Vector(x.tolist())) @ no > 0 else -dist)
            if m < worst[c][0]: worst[c] = (m, f"{n}:{k / 30:.2f}")
for c, (m, w) in sorted(worst.items(), key=lambda x: -x[1][0]): print(c, round(m * 1000, 1), "мм", w)
