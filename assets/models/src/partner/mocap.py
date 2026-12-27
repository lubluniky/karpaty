"""Живое движение Mesh2Motion (CC0) на нашем скелете. take(r, "walk-relaxed") -> [Pose…] по 30 кадров в секунду.
Кость следует повороту источника от его покоя, а разницу поз покоя (у них Т, у нас А) снимает поворот A. Стопы ставим по щиколоткам источника (Rig.ik), поэтому не скользят."""
import json, os, struct, numpy as np
from kit.anim import *; from partner import src
SIDE = dict(clavicle="clavicle", upperarm="upperarm", forearm="lowerarm", hand="hand", fingers="middle_01", grip="middle_02", thumb="thumb_02", thigh="thigh", calf="calf", foot="foot", toe="ball")
MAP = {"hips": "pelvis", "spine": "spine_01", "chest": "spine_03", "neck": "neck_01", "head": "head", **{f"{a}_{s}": f"{b}_{s}" for a, b in SIDE.items() for s in "lr"}}
NEXT = {"upperarm": "lowerarm", "forearm": "hand", "hand": "middle_01", "fingers": "middle_02", "grip": "middle_03", "thumb": "thumb_03", "thigh": "calf", "calf": "foot"}
OURS = {"upperarm": "forearm", "forearm": "hand", "hand": "fingers", "thigh": "calf", "calf": "foot"}
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def mulv(a, b): x1, y1, z1, w1 = np.moveaxis(a, -1, 0); x2, y2, z2, w2 = np.moveaxis(b, -1, 0); return np.stack([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2], -1)
def rotv(q, v): u = q[..., :3]; t = 2 * np.cross(u, v); return v + q[..., 3:] * t + np.cross(u, t)
def load(name, fps=30):
    b = open(f"{src.m2m()}/animations/{name}.glb", "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); bb = b[28 + n:]; nd = g["nodes"]; par = {c: i for i, q in enumerate(nd) for c in q.get("children", [])}
    def acc(i): a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]; o = v.get("byteOffset", 0) + a.get("byteOffset", 0); x = np.frombuffer(bb, CT[a["componentType"]], a["count"] * k, o).reshape(-1, k).astype(float); return x / np.iinfo(CT[a["componentType"]]).max if a.get("normalized") else x
    an = g["animations"][0]; tr = {}
    for c in an["channels"]: s = an["samplers"][c["sampler"]]; tr[(c["target"]["node"], c["target"]["path"])] = (acc(s["input"])[:, 0], acc(s["output"]))
    dur = max(t[-1] for t, _ in tr.values()); N = max(2, int(round(dur * fps)) + 1); T = np.minimum(np.arange(N) / fps, dur)
    def chan(i, path, d):
        if (i, path) not in tr: return np.tile(np.asarray(d, float), (N, 1))
        t, v = tr[(i, path)]; j = np.clip(np.searchsorted(t, T, "right") - 1, 0, max(0, len(t) - 2)); u = np.clip((T - t[j]) / np.maximum(t[np.minimum(j + 1, len(t) - 1)] - t[j], 1e-9), 0, 1)[:, None]; a, e = v[j], v[np.minimum(j + 1, len(t) - 1)]
        if path == "rotation": e = np.where((a * e).sum(1)[:, None] < 0, -e, e); q = a * (1 - u) + e * u; return q / np.linalg.norm(q, axis=1)[:, None]
        return a * (1 - u) + e * u
    W0, W = {}, {}
    def go(i):
        if i in W: return
        q = nd[i]; t0, r0 = np.array(q.get("translation", (0, 0, 0)), float), np.array(q.get("rotation", (0, 0, 0, 1)), float); t, r = chan(i, "translation", t0), chan(i, "rotation", r0); p = par.get(i)
        if p is None: W0[i], W[i] = (r0, t0), (r, t); return
        go(p); a, o = W0[p]; W0[i] = (qmul(a, r0), o + qrot(a, t0)); a, o = W[p]; W[i] = (mulv(a, r), o + rotv(a, t))
    for i in range(len(nd)): go(i)
    nm = {q["name"]: i for i, q in enumerate(nd) if "name" in q}; return {k: W0[i] for k, i in nm.items()}, {k: W[i] for k, i in nm.items()}, N
def take(r, name, out=7., feet=True, a=0., b=None, speed=1., head=1., mirror=False):
    """out — отвести руки от тела на столько градусов (куртка толстая); a, b — кусок в секундах; speed — ускорить; head — доля поворотов головы."""
    R0, W, N = load(name); P = r.pos; A = {}; dr = lambda x: x / np.linalg.norm(x); L = lambda d, x, y, z: np.linalg.norm(d[x][1] - d[y][1]) + np.linalg.norm(d[y][1] - d[z][1]); k = np.mean([(np.linalg.norm(P[f"calf_{s}"] - P[f"thigh_{s}"]) + np.linalg.norm(P[f"foot_{s}"] - P[f"calf_{s}"])) / L(R0, f"thigh_{s}", f"calf_{s}", f"foot_{s}") for s in "lr"])
    for s in "lr":
        for ch in (("clavicle", "upperarm", "forearm", "hand"), ("thigh", "calf")):
            q = ID
            for b_ in ch:
                if b_ in OURS: q = qmul(qfrom(qrot(q, P[f"{OURS[b_]}_{s}"] - P[f"{b_}_{s}"]), R0[f"{NEXT[b_]}_{s}"][1] - R0[f"{SIDE[b_]}_{s}"][1]), q)
                A[f"{b_}_{s}"] = q
        # пальцы: у нас ось кисти к середине кулака, дальше фаланга; покой почти прямой в обоих
        for b_, d in (("fingers", P.get(f"grip_{s}", P[f"fingers_{s}"] * 0) - P[f"fingers_{s}"] if f"grip_{s}" in P else None), ("grip", None), ("thumb", None)): q = A[f"hand_{s}"]; A[f"{b_}_{s}"] = q if d is None else qmul(qfrom(qrot(q, d), R0[f"middle_02_{s}"][1] - R0[f"middle_01_{s}"][1]), q)
        d0, d1 = P[f"toe_{s}"] - P[f"foot_{s}"], R0[f"ball_{s}"][1] - R0[f"foot_{s}"][1]; A[f"foot_{s}"] = A[f"toe_{s}"] = R(0, np.degrees(np.arctan2(d1[0], d1[2]) - np.arctan2(d0[0], d0[2])), 0)
    fr = []; b = (N - 1) / 30 if b is None else b; M = max(2, int(round((b - a) / speed * 30)) + 1)
    for i in range(M):
        x = min((a + (b - a) * i / (M - 1)) * 30, N - 1.); i0 = int(x); i1 = min(i0 + 1, N - 1); u = x - i0; S = lambda n: (slerp(W[n][0][i0], W[n][0][i1], u), W[n][1][i0] * (1 - u) + W[n][1][i1] * u); p = Pose(); wq = {}; hp = S("pelvis")[1] * k; p.move["hips"] = hp - P["hips"] + [0, P["hips"][1] - R0["pelvis"][1][1] * k, P["hips"][2] - R0["pelvis"][1][2] * k]
        for bn in r.names:
            if bn not in MAP: continue
            s = MAP[bn]; q = qmul(qmul(S(s)[0], qinv(R0[s][0])), A.get(bn, ID)); sd = bn[-2:]
            if out and bn.split("_")[0] in ("upperarm", "forearm", "hand", "fingers", "grip", "thumb"): q = qmul(qaxis(qrot(wq["chest"], (0, 0, 1)), out * (1 if sd == "_l" else -1)), q)
            wq[bn] = q; pr = r.par[bn]
            while pr not in wq and pr != "root": pr = r.par[pr]
            p[bn] = qmul(qinv(wq[pr]), q) if pr in wq else q
        if head != 1:
            for bn in ("neck", "head"): p[bn] = slerp(ID, p[bn], head)
        if feet:
            for s in "lr": an, kn, hi = S(f"foot_{s}")[1], S(f"calf_{s}")[1], S(f"thigh_{s}")[1]; tg = an * k + [0, P[f"foot_{s}"][1] - R0[f"foot_{s}"][1][1] * k, P["hips"][2] - R0["pelvis"][1][2] * k]; pole = kn - (an + hi) / 2; pole = pole if np.linalg.norm(pole) > .02 else np.array([0, 0, 1.]); r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", tg, pole, end=wq[f"foot_{s}"])
        fr.append(p)
    return fr
def close(fr, n=6):
    """Свести конец с началом, чтобы петля не дёргалась."""
    d = max(np.degrees(2 * np.arccos(min(1, abs(fr[0].get(b, ID) @ fr[-1].get(b, ID))))) for b in fr[0]); out = list(fr)
    if d > .5:
        for i in range(n): out[-n + i] = blend(fr[-n + i], fr[0], ease((i + 1) / n))
    out[-1] = fr[0].copy(); return out, d
def pace(r, fr, fps=30):
    """Скорость шага, м/с: как быстро едет назад стопа, пока стоит на полу."""
    z = {s: np.array([r.fk(p)[f"foot_{s}"][1] for p in fr]) for s in "lr"}; v = []
    for s in "lr": q = z[s]; dz = np.diff(q[:, 2]) * fps; lo = (q[:-1, 1] < q[:, 1].min() + .02) & (dz < 0); v += list(-dz[lo])
    return float(np.median(v)) if v else 0.
