"""Что у напарника на спине: python look.py m|f"""
import sys, numpy as np
from mavka import read
for w in sys.argv[1:]:
    d = read.load(f"assets/models/partner-{w}.glb"); r = d["rig"]; print(w, {b: r.pos[b].round(3).tolist() for b in ("hips", "spine", "chest", "neck", "head", "pack", "upperarm_l", "socket_hand_r")})
    for l, ps in enumerate(d["lods"]):
        for p in ps:
            print(l, p["mat"], len(p["F"]), len(p["V"]), p["V"].min(0).round(3), p["V"].max(0).round(3), "uv", p["U"].min(0).round(3), p["U"].max(0).round(3)); pk = p["J"][np.arange(len(p["V"])), p["W"].argmax(1)] == r.names.index("pack")
            if pk.any(): print("   рюкзак", pk.sum(), int(pk[p["F"]].all(1).sum()), p["V"][pk].min(0).round(3), p["V"][pk].max(0).round(3))
    # связные куски
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    for p in d["lods"][0]:
        q = np.unique(np.round(p["V"], 4), axis=0, return_inverse=True)[1].ravel(); f = q[p["F"]]; n = q.max() + 1; k, lab = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n)), directed=False); lab = lab[q]
        for i in range(k):
            m = lab == i; b = np.bincount(p["J"][m, 0], p["W"][m, 0]).argmax(); print("  кусок", p["mat"], int((lab[p["F"][:, 0]] == i).sum()), r.names[b], p["V"][m].min(0).round(3), p["V"][m].max(0).round(3))
    fr = read.clip(d, "idle"); print("idle", len(fr), len(fr[0]), {k: v.round(3).tolist() for k, v in fr[0].move.items()}); W = r.fk(fr[0]); print({b: W[b][1].round(3).tolist() for b in ("head", "hand_l", "hand_r", "eye_l")})
