"""Выходят ли ноги сквозь полы: python legs.py клип [запас,изгиб,доля,бок …]. Считает вершины ног выше подола, которые снаружи шинели дальше 4 мм."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler.hi import *; from kontroler import hi, build, clips; from mathutils.bvhtree import BVHTree; from mathutils import Vector
bl.reset(); R, D = hi.load(); d = pickle.load(open(build.CACHE, "rb")); build.reweigh(d, R, D); nm = [l[0] for l in d["lod"]]; V = d["V"].astype(float); J, W = d["jw"]; W = W / W.sum(1)[:, None]; part = lambda *k: d["FA"][np.isin(d["PID"], [nm.index(x) for x in k if x in nm])]
F = part("coat"); LEG = [k for k in nm if k in ("leg_l", "leg_r")]; print(nm, LEG); L = np.unique(part(*LEG)); u, r = np.unique(F, return_inverse=True); F = r.reshape(-1, 3)
for sk in [tuple(map(float, x.split(","))) for x in sys.argv[2:]] or [clips.SKIRT]:
    clips.SKIRT = sk[:6]; clips.FEET = sk[6] if len(sk) > 6 else clips.FEET; dur, fn, _, _ = clips.CLIPS[sys.argv[1]]; f = fn(R); O = []
    for k in range(12):
        G = R.fk(hi.delt(R, f(dur * k / 12))); A = np.zeros((len(R.names), 3, 4))
        for i, b in enumerate(R.names): a, t = G[b]; M = np.stack([qrot(a, e) for e in np.eye(3)], 1); A[i, :, :3] = M; A[i, :, 3] = t - M @ R.pos[b]
        P = lambda q: np.einsum("nk,nkij,nj->ni", W[q], A[J[q].astype(int)], np.c_[V[q], np.ones(len(q))]); c, l = P(u), P(L); T = BVHTree.FromPolygons(c.tolist(), F.tolist()); n = 0; w = 0.; at = None
        for x in l:
            loc, no, _, dist = T.find_nearest(x.tolist(), .3)
            if loc is None: continue
            s = (Vector(x.tolist()) - loc).normalized() @ no
            if s > .5 and dist > .004: n += 1; at = x if dist > w else at; w = max(w, dist)
        O.append(f"{n}/{w * 1000:.0f}" + ("" if at is None else "@" + ",".join(f"{q:.2f}" for q in at)))
    print(sys.argv[1], "запас", sk, "ног", len(L), "снаружи шт/мм по 12 фазам:", *O, "низ подола", c[:, 1].min().round(3), flush=True)
