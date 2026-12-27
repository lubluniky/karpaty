"""Касание земли: самая низкая точка кистей и стоп по кадрам клипа, см. python floor.py ИМЯ клип … (меньше нуля — утонул)."""
import sys, pickle, numpy as np
from kit.model import Model; from people import moves, rig; from people.check import qmat
name = sys.argv[1]; d = pickle.load(open(f"/tmp/stage-people/{name}-bake.pkl", "rb")); at, tip = pickle.load(open(f"/tmp/stage-people/{name}-rig.pkl", "rb")); r = rig.human(extra=rig.COAT, at=at, tip=tip); V, (J, W) = d["V"].astype(float), d["jw"]; dom = J[np.arange(len(J)), W.argmax(1)]
G = {k: np.isin(dom, [r.names.index(n) for n in ns]) for k, ns in {"кисть л": ("hand_l", "fingers_l", "thumb_l"), "кисть п": ("hand_r", "fingers_r", "thumb_r"), "стопа л": ("foot_l", "toe_l"), "стопа п": ("foot_r", "toe_r")}.items()}
for c in sys.argv[2:]:
    m = Model(name, r); moves.faceless(m, only=[c]); print(c)
    out = {k: [] for k in G}
    for p in m.clips[c]["frames"]:
        M = r.fk(p); A = np.array([qmat(M[n][0]) for n in r.names]); T = np.array([M[n][1] - A[i] @ r.pos[n] for i, n in enumerate(r.names)]); q = sum(W[:, k] * (np.einsum("ij,ij->i", A[J[:, k], 1], V) + T[J[:, k], 1]) for k in range(4)); [out[k].append(q[g].min()) for k, g in G.items()]
    for k, y in out.items(): print("  ", k, "мин %.3f" % min(y), " ".join("%3d" % round(v * 100) for v in y))
