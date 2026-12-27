"""Живое движение Mesh2Motion (CC0) на нашем скелете. take(r, "walk-relaxed") -> [Pose…] по 30 кадров в секунду.
Кость следует повороту источника от его покоя, а разницу поз покоя (у них Т, у нас А) снимает поворот A. Стопы ставим по щиколоткам источника (Rig.ik), поэтому не скользят."""
import ctypes, json, os, struct, numpy as np
from kit.anim import *; from partner import src
SIDE = dict(clavicle="clavicle", upperarm="upperarm", forearm="lowerarm", hand="hand", fingers="middle_01", grip="middle_02", thumb="thumb_02", thigh="thigh", calf="calf", foot="foot", toe="ball")
MAP = {"hips": "pelvis", "spine": "spine_01", "chest": "spine_03", "neck": "neck_01", "head": "head", **{f"{a}_{s}": f"{b}_{s}" for a, b in SIDE.items() for s in "lr"}}
NEXT = {"upperarm": "lowerarm", "forearm": "hand", "hand": "middle_01", "fingers": "middle_02", "grip": "middle_03", "thumb": "thumb_03", "thigh": "calf", "calf": "foot"}
OURS = {"upperarm": "forearm", "forearm": "hand", "hand": "fingers", "thigh": "calf", "calf": "foot"}
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def mulv(a, b): x1, y1, z1, w1 = np.moveaxis(a, -1, 0); x2, y2, z2, w2 = np.moveaxis(b, -1, 0); return np.stack([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2], -1)
def rotv(q, v): u = q[..., :3]; t = 2 * np.cross(u, v); return v + q[..., 3:] * t + np.cross(u, t)
def unpack(g, bb):
    """Развернуть EXT_meshopt_compression: по bytes на каждый bufferView."""
    from kit import _simplify as m; lib = ctypes.CDLL(os.path.join(os.path.dirname(m.__file__), "libmeshopt.so")); z = ctypes.c_size_t; out = []
    for v in g["bufferViews"]:
        e = v.get("extensions", {}).get("EXT_meshopt_compression")
        if not e: o = v.get("byteOffset", 0); out.append(bb[o:o + v["byteLength"]]); continue
        n, st, o = e["count"], e["byteStride"], e.get("byteOffset", 0); d = ctypes.create_string_buffer(n * st); assert e["mode"] == "ATTRIBUTES" and lib.meshopt_decodeVertexBuffer(d, z(n), z(st), bb[o:o + e["byteLength"]], z(e["byteLength"])) == 0; f = {"QUATERNION": "Quat", "EXPONENTIAL": "Exp", "OCTAHEDRAL": "Oct"}.get(e.get("filter"))
        if f: getattr(lib, "meshopt_decodeFilter" + f)(d, z(n), z(st))
        out.append(d.raw)
    return out
def load(name, fps=30):
    b = open(f"{src.m2m()}/animations/{name}.glb", "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); bv = unpack(g, b[28 + n:]); nd = g["nodes"]; par = {c: i for i, q in enumerate(nd) for c in q.get("children", [])}
    def acc(i): a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]; T_ = np.dtype(CT[a["componentType"]]); st = v.get("byteStride") or v.get("extensions", {}).get("EXT_meshopt_compression", {}).get("byteStride") or T_.itemsize * k; o = a.get("byteOffset", 0); raw = bv[a["bufferView"]]; x = np.stack([np.frombuffer(raw, T_, k, o + i * st) for i in range(a["count"])]).astype(float); return x / np.iinfo(CT[a["componentType"]]).max if a.get("normalized") else x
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
CURL = {"rest": (24, 34, 12), "soft": (32, 44, 5), "hold": (16, 26, 2), "fist": (62, 88, 38), "open": (8, 12, 0)}      # сгиб пальцев: основание, фаланги, градусы; большой: 0 покой .. 38 лёг поперёк черенка. Фаланги — одна жёсткая кость, поэтому кулак чуть плотнее черенка
THUMB = np.array([.80, .535, -.267]), np.array([.74, .58, .34])      # куда смотрит большой в осях кисти (пальцы, ладонь, к мизинцу): покой и обхват
def hands(r, p, l="rest", rr=None):
    """Пальцы кисти: сгиб в сторону ладони."""
    for s, x, c in (("l", 1, l), ("r", -1, rr or l)):
        a, b, t = CURL[c] if isinstance(c, str) else c; P = r.pos; f0 = P[f"fingers_{s}"] - P[f"hand_{s}"]; f0 = f0 / np.linalg.norm(f0); n0 = np.array([-x * .82, -.35, .10]); n0 = n0 - (n0 @ f0) * f0; n0 /= np.linalg.norm(n0); ax = np.cross(f0, n0); p[f"fingers_{s}"] = qaxis(ax, a); p[f"grip_{s}"] = qaxis(ax, b); M = np.stack([f0, n0, np.cross(f0, n0) * x], 1); a0, a1 = (M @ (v / np.linalg.norm(v)) for v in THUMB); p[f"thumb_{s}"] = qaxis(np.cross(a0, a1), np.degrees(np.arccos(a0 @ a1)) * t / 38)
    return p
def take(r, name, out=7., feet=True, a=0., b=None, speed=1., head=1., fing="rest", lift=0.):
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
    Ls = {s: np.linalg.norm(P[f"calf_{s}"] - P[f"thigh_{s}"]) + np.linalg.norm(P[f"foot_{s}"] - P[f"calf_{s}"]) for s in "lr"}; L0 = {s: np.linalg.norm(R0[f"calf_{s}"][1] - R0[f"thigh_{s}"][1]) + np.linalg.norm(R0[f"foot_{s}"][1] - R0[f"calf_{s}"][1]) for s in "lr"}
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
        hands(r, p, *(fing if isinstance(fing, tuple) else (fing,)))
        if head != 1:
            for bn in ("neck", "head"): p[bn] = slerp(ID, p[bn], head)
        if feet:
            tg = {s: S(f"foot_{s}")[1] * k + [0, P[f"foot_{s}"][1] - R0[f"foot_{s}"][1][1] * k, P["hips"][2] - R0["pelvis"][1][2] * k] for s in "lr"}; up = []
            for s in "lr":      # насколько поднять таз, чтобы нога была согнута как у источника
                h0 = r.fk(p)[f"thigh_{s}"][1]; want = np.linalg.norm(S(f"foot_{s}")[1] - S(f"thigh_{s}")[1]) / L0[s] * Ls[s]; e = h0 - tg[s]; up.append(np.sqrt(max(0, min(want, Ls[s] * .998) ** 2 - e[0] ** 2 - e[2] ** 2)) - e[1])
            p.move["hips"] = p.move["hips"] + [0, float(np.clip(min(up), -.05, .05)) + lift, 0]
            for s in "lr": an, kn, hi = S(f"foot_{s}")[1], S(f"calf_{s}")[1], S(f"thigh_{s}")[1]; pole = kn - (an + hi) / 2; pole = pole if np.linalg.norm(pole) > .02 else np.array([0, 0, 1.]); r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", tg[s], pole, end=wq[f"foot_{s}"])
        fr.append(p)
    from scipy.ndimage import gaussian_filter1d
    y = np.array([p.move["hips"][1] for p in fr]); y2 = gaussian_filter1d(y, 1.2, mode="nearest")
    for p, v in zip(fr, y2): p.move["hips"] = np.array([p.move["hips"][0], v, p.move["hips"][2]])
    return fr
def tool(r, fr, lo=.14, hi=.40, along=None):
    """Двуручная вещь висит на socket_hand_r: левую руку сажаем на её черенок (ось +Y). Место хвата берём у мокапа, но не ближе lo и не дальше hi; along — задать самому."""
    f_ = {s: (lambda a: a / np.linalg.norm(a))(r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]) for s in "lr"}; o = {s: r.pos[f"socket_hand_{s}"] - r.pos[f"hand_{s}"] for s in "lr"}; ax = {s: qrot(r.rot[f"socket_hand_{s}"], (0, 1, 0)) for s in "lr"}; M0 = np.stack([f_["l"], ax["l"], np.cross(f_["l"], ax["l"])], 1); at = []
    for p in fr: W = r.fk(p); q, h = W["hand_r"]; Y = qrot(q, ax["r"]); g = h + qrot(q, o["r"]); lq, lh = W["hand_l"]; at.append((g, Y, float((lh + qrot(lq, o["l"]) - g) @ Y), qrot(lq, f_["l"]), W["forearm_l"][1]))
    from scipy.ndimage import gaussian_filter1d
    t = np.array([a[2] for a in at]); print("хват левой по черенку, м", t.min().round(2), t.max().round(2)); t = gaussian_filter1d(np.clip(t, lo, hi), 2, mode="nearest") if along is None else np.full(len(t), along)
    bend = []
    for p, (g, Y, _, f, el), k in zip(fr, at, t):
        a = g + Y * k - el; a = a / np.linalg.norm(a); f = .3 * f + a      # кисть вокруг черенка идёт за предплечьем, иначе запястье ломается под прямым углом; в ладони он лежит наискось, до 30°
        c = float(np.clip(a @ Y, -.5, .5)); f = f - (f @ Y) * Y; f = f / np.linalg.norm(f) * np.sqrt(1 - c * c) + Y * c; Z = Y - (Y @ f) * f; Z /= np.linalg.norm(Z); q = mat2q(np.stack([f, Z, np.cross(f, Z)], 1) @ M0.T); w = g + Y * k - qrot(q, o["l"]); W = r.fk(p); sh = W["upperarm_l"][1]; r.ik(p, "upperarm_l", "forearm_l", "hand_l", w, el - (sh + w) / 2 + np.array([.15, -.10, 0]), end=q); W = r.fk(p); a = W["hand_l"][1] - W["forearm_l"][1]; bend.append(np.degrees(np.arccos(np.clip(a / np.linalg.norm(a) @ qrot(W["hand_l"][0], f_["l"]), -1, 1))))
    print("запястье левой, градусы: в среднем", round(np.mean(bend)), "до", round(max(bend))); return fr
def soften(fr, k=.4):
    """Смягчить самые резкие кадры петли: каждый чуть к середине соседей."""
    f = fr[:-1]; L = len(f); out = [blend(f[i], blend(f[i - 1], f[(i + 1) % L], .5), k) for i in range(L)]; return out + [out[0].copy()]
def close(fr, n=6):
    """Свести конец с началом, чтобы петля не дёргалась. Невязку подмешиваем поправкой, а не тянем к первому кадру: иначе движение у шва замирало и потом прыгало."""
    d = max(np.degrees(2 * np.arccos(min(1, abs(fr[0].get(b, ID) @ fr[-1].get(b, ID))))) for b in fr[0]); out = list(fr)
    if d > .5:
        a, b = fr[-1], fr[0]
        for i in range(n):
            e = ease((i + 1) / n); p = fr[-n + i].copy()
            for k in {*a, *b}: p[k] = qmul(p.get(k, ID), slerp(ID, qmul(qinv(a.get(k, ID)), b.get(k, ID)), e))
            for k in {*a.move, *b.move}: p.move[k] = np.asarray(p.move.get(k, (0, 0, 0)), float) + (np.asarray(b.move.get(k, (0, 0, 0)), float) - np.asarray(a.move.get(k, (0, 0, 0)), float)) * e
            out[-n + i] = p
    out[-1] = fr[0].copy(); return out, d
def pace(r, fr, fps=30):
    """Скорость шага, м/с: как быстро едет назад стопа, пока стоит на полу."""
    z = {s: np.array([r.fk(p)[f"foot_{s}"][1] for p in fr]) for s in "lr"}; v = []
    for s in "lr": q = z[s]; dz = np.diff(q[:, 2]) * fps; lo = (q[:-1, 1] < q[:, 1].min() + .02) & (dz < 0); v += list(-dz[lo])
    return float(np.median(v)) if v else 0.
def warp(fr, keys, fps=30):
    """Переложить движение по времени: keys = [(секунда клипа, секунда источника)…]. Источник закольцован, секунды могут идти за его конец."""
    from scipy.interpolate import PchipInterpolator
    a, b = np.array(keys, float).T; f = PchipInterpolator(a, b); n = int(round(a[-1] * fps)); L = len(fr) - 1; out = []
    for i in range(n + 1): x = float(f(min(i / fps, a[-1]))) * 30; x = x if x <= L else x % L; j = int(x); out.append(blend(fr[j], fr[min(j + 1, L)], x - j))
    return out
def frame(f, n): f = np.asarray(f, float); f = f / np.linalg.norm(f); n = np.asarray(n, float); n = n - (n @ f) * f; n = n / np.linalg.norm(n); return np.stack([f, n, np.cross(f, n)], 1)
def hand0(r, s): f = r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]; return frame(f, (-(1 if s == "l" else -1) * .82, -.35, .10))      # покой кисти: куда пальцы, куда ладонь
TIPS = ("hand", "fingers", "grip", "thumb")
def width(r, p): W = r.fk(p); return max(abs(W[f"{b}_{s}"][1][0]) for b in TIPS for s in "lr"), max(abs(W[f"forearm_{s}"][1][0]) for s in "lr")
def tuck(r, fr, most=.225, elbow=.235, loop=True, front=0.):
    """Прижать руки: проход в вагоне узкий, кисть уходила в спинку лавки. Плечо, потом предплечье поворачиваем внутрь целиком, пока сустав не войдёт в предел (м от оси тела); запястье не трогаем. front — насколько теснее кисти, вынесенной вперёд: вполоборота она уходит вбок."""
    from scipy.ndimage import gaussian_filter1d
    f = fr[:-1] if loop else fr; Z = (0, 0, 1)
    for s, x in (("l", 1), ("r", -1)):
        for bone, par, ends, lim in ((f"upperarm_{s}", r.par[f"upperarm_{s}"], ("forearm",), elbow), (f"forearm_{s}", f"upperarm_{s}", TIPS, most)):
            th = []
            for p in f:
                W = r.fk(p); o = W[bone][1]; V = [W[f"{b}_{s}"][1] - o for b in ends]; t = 0.; l_ = lim - front * float(np.clip((W[f"{ends[0]}_{s}"][1][2] - .06) / .16, 0, 1)) * (ends is TIPS)
                while t < 60 and max(x * (o + qrot(qaxis(Z, -x * t), v))[0] for v in V) > l_: t += .5
                th.append(t)
            th = np.maximum(th, gaussian_filter1d(np.array(th), 1.5, mode="wrap" if loop else "nearest"))
            for p, t in zip(f, gaussian_filter1d(th, .8, mode="wrap" if loop else "nearest")): W = r.fk(p); p[bone] = qmul(qinv(W[par][0]), qmul(qaxis(Z, -x * float(t)), W[bone][0]))
    return f + [f[0].copy()] if loop else f
def ease_hands(r, fr, k=.8, bend=.25, turn=-.35):
    """Спокойная кисть: продолжает предплечье, ладонь к бедру и чуть назад. k — насколько слушаться, bend — сколько оставить от сгиба запястья источника."""
    for p in fr:
        W = r.fk(p)
        for s, x in (("l", 1), ("r", -1)):
            a = W[f"hand_{s}"][1] - W[f"forearm_{s}"][1]; a = a / np.linalg.norm(a); qh, qf = W[f"hand_{s}"][0], W[f"forearm_{s}"][0]; M0 = hand0(r, s); q = mat2q(frame(a * (1 - bend) + qrot(qh, M0[:, 0]) * bend, (-x, 0, turn)) @ M0.T); q = slerp(qh, q, k); d = qmul(q, qinv(qh)); t = np.degrees(2 * np.arctan2(d[:3] @ a, d[3])); t = (t + 180) % 360 - 180; q2 = qmul(qaxis(a, t * .5), qf); p[f"forearm_{s}"] = qmul(qinv(W[f"upperarm_{s}"][0]), q2); p[f"hand_{s}"] = qmul(qinv(q2), q)
    return fr
def belt(r, fr, y, x=(.15, .085), z=.30, swing=.38, out=.10):
    """Руки трусцы у пояса: кисть на высоте y, в x от оси (левая, правая) и в z перед телом, от маха остаётся доля swing. Раньше обе кисти сходились перед пахом, и вещь в правой казалась взятой двумя руками."""
    f = fr[:-1]; W = [r.fk(p) for p in f]
    for s, sg, x_ in (("l", 1, x[0]), ("r", -1, x[1])):
        H = np.array([w[f"fingers_{s}"][1] for w in W]); m = H.mean(0); a = r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]
        for p, w, h in zip(f, W, H):
            to = np.array([sg * x_, y, z]) + (h - m) * [.25, .5, swing]; el = w[f"forearm_{s}"][1]; d = to - el; d /= np.linalg.norm(d); r.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", to - d * np.linalg.norm(a) * .97, (sg * out, -.55, -1))
    ease_hands(r, f, .95, .1, -.12); return f + [f[0].copy()]
def hang(r, fr, tilt=28., out=.10, k=.88, fwd=0., side=0.):
    """Вещь в опущенной правой руке: топорище вперёд-вниз вдоль бедра и чуть наружу, а не перед животом. fwd, side — вынести руку вперёд и вбок, градусы, если кисть за бедром или в нём."""
    t_ = np.radians(tilt); to = np.array([-out, -np.sin(t_), np.cos(t_)]); to /= np.linalg.norm(to)
    for p in fr:
        if fwd or side: r.set_world(p, "upperarm_r", qmul(qmul(qaxis((0, 0, 1), -side), qaxis((1, 0, 0), -fwd)), r.fk(p)["upperarm_r"][0]))
        W = r.fk(p); qh, qf = W["hand_r"][0], W["forearm_r"][0]; y = qrot(qmul(W["socket_hand_r"][0], r.rot["socket_hand_r"]), np.array([0., 1, 0])); ax = np.cross(y, to); s = np.linalg.norm(ax)
        if s < 1e-4: continue
        d = qaxis(ax / s, k * np.degrees(np.arctan2(s, y @ to))); a = W["hand_r"][1] - W["forearm_r"][1]; a = a / np.linalg.norm(a); t = (np.degrees(2 * np.arctan2(d[:3] @ a, d[3])) + 180) % 360 - 180
        q2 = qmul(qaxis(a, t * .5), qf); p["forearm_r"] = qmul(qinv(W["upperarm_r"][0]), q2); p["hand_r"] = qmul(qinv(q2), qmul(d, qh))
    return fr
def reach(r, p, s, at, dirn, normal, pole=None):
    """Ладонь в точку мира at (середина ладони, не запястье): dirn — куда пальцы, normal — куда ладонь."""
    x = 1 if s == "l" else -1; M0 = hand0(r, s); q = mat2q(frame(dirn, normal) @ M0.T); w = np.asarray(at, float) - qrot(q, (r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]) * .85 + M0[:, 1] * .02); return r.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", w, (x * .55, -1, -.35) if pole is None else pole, end=q)
def sway(r, fr, breath=1., turn=1., n=3):
    """Жизнь поверх стойки: дыхание и медленные повороты головы. n — вдохов на клип."""
    L = len(fr) - 1
    for i, p in enumerate(fr):
        u = 2 * np.pi * i / L; b = np.sin(n * u) * breath; y = (np.sin(u + .6) * 7 + np.sin(2 * u + 2.1) * 4) * turn; p.add("spine", -.5 * b, 0, .5 * np.sin(u) * turn).add("chest", -1.1 * b, y * .12, 0).add("neck", .6 * b, y * .35, 0).add("head", .5 * b + 1.6 * np.sin(2 * u + .4) * turn, y * .55, 1.4 * np.sin(u + 1.9) * turn)
        for s, x in (("l", 1), ("r", -1)): p.add(f"clavicle_{s}", 0, 0, x * .9 * b)
    return fr
def gait(r, a, b, u=.5):
    """Смешать два шага по фазе (вынос левой стопы): из ходьбы и бега выходит быстрая трусца. u — доля b."""
    ph = [int(np.argmax([(lambda W: W["foot_l"][1][2] - W["hips"][1][2])(r.fk(p)) for p in f[:-1]])) for f in (a, b)]; n = [len(f) - 1 for f in (a, b)]; N = int(round(n[0] ** (1 - u) * n[1] ** u)); out = []
    def at(f, L, x): x %= L; i = int(x); return blend(f[i], f[min(i + 1, L)], x - i)
    for i in range(N): out.append(blend(at(a, n[0], ph[0] + n[0] * i / N), at(b, n[1], ph[1] + n[1] * i / N), u))
    low = np.array([min(W[f"{b}_{s}"][1][1] - r.pos[f"{b}_{s}"][1] for b in ("foot", "toe") for s in "lr") for W in map(r.fk, out)]); from scipy.ndimage import gaussian_filter1d, minimum_filter1d; up = gaussian_filter1d(np.maximum(0, -minimum_filter1d(low, 3, mode="wrap")), 1., mode="wrap")
    for p, u_ in zip(out, up): p.move["hips"] = p.move["hips"] + [0, float(u_), 0]      # смешение опускает стопу в пол: приподнять таз ровно на столько
    return soften(out + [out[0].copy()])
def cut(fr, least):
    """Кусок не короче least секунд, у которого конец ближе всего к началу: готовая петля из длинного движения."""
    B = sorted({b for p in fr for b in p}); Q = np.array([[p.get(b, ID) for b in B] for p in fr]); n = len(fr); best = (999., 0, n - 1)
    for i in range(0, n, 2):
        for j in range(i + int(least * 30), n, 2): best = min(best, (float(np.degrees(2 * np.arccos(np.clip(np.abs((Q[i] * Q[j]).sum(1)), 0, 1))).max()), i, j))
    print("петля из куска", best); return fr[best[1]:best[2] + 1]
