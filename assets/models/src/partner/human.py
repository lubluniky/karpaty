"""Живой человек из MakeHuman (CC0): базовая сетка + цели (пол, возраст, сложение, черты лица с асимметрией), приведён к позе покоя общего скелета.
    from partner import human; h = human.make("m")
    h.v (N,3) метры, игровые оси, h.faces, h.uv/h.fuv, h.W {кость: веса}, h.rig, h.eye {l, r: (центр, радиус)}, h.fit("mh/hair/short02/short02.mhclo") -> вещь по телу"""
import gzip, json, os, numpy as np
from functools import lru_cache
from kit.anim import *; from people import rig as prig
from partner import src
BODY = 13380
SOLE = .0205
@lru_cache(None)
def base():
    V, T, F, FT, G, g = [], [], [], [], {}, None
    for l in open(src.mpfb() + "/3dobjs/base.obj"):
        s = l.split()
        if not s: continue
        if s[0] == "v": V.append([float(x) for x in s[1:4]])
        elif s[0] == "vt": T.append([float(x) for x in s[1:3]])
        elif s[0] == "g": g = s[1]
        elif s[0] == "f": q = [[int(y) - 1 for y in x.split("/")[:2]] for x in s[1:]]; G.setdefault(g, []).append(len(F)); F.append([a for a, _ in q]); FT.append([b for _, b in q])
    return np.array(V), np.array(T), F, FT, G
def target(name, folder=None):
    p = f"{folder}/{name}.target" if folder else f"{src.mpfb()}/targets/{name}.target.gz"; o = gzip.open if p.endswith(".gz") else open; d = np.zeros((len(base()[0]), 3))
    for l in o(p, "rt"):
        s = l.split()
        if len(s) == 4 and s[0].isdigit(): d[int(s[0])] = [float(x) for x in s[1:]]
    return d
def unit(name): return target(name, src.path("faceunits01") + "/targets/faceunits")
# Черты: имя цели -> сила. Парные l-/r- задаются разной силой: живое лицо несимметрично.
WHO = {
 "m": dict(sex="male", height=1.79, weight=-.15, muscle=0., skin="young_caucasian_male2", units={"browInnerUp": .42, "browDownLeft": -.08, "eyeWideLeft": .07, "eyeWideRight": .02, "mouthSmileLeft": .13, "mouthSmileRight": .19, "cheekSquintRight": .06}, face={
   "head/head-oval": .45, "head/head-rectangular": .10, "head/head-fat-decr": .12, "forehead/forehead-temple-decr": .1, "forehead/forehead-nubian-decr": .30, "eyebrows/eyebrows-trans-backward": .45, "eyebrows/eyebrows-angle-down": .20,
   "nose/nose-hump-incr": .26, "nose/nose-scale-depth-incr": .15, "nose/nose-width1-decr": .2, "nose/nose-width2-decr": .1, "nose/nose-scale-vert-incr": .12, "nose/nose-volume-decr": .15, "nose/nose-point-width-incr": .15,
   "eyes/l-eye-scale-incr": .05, "eyes/r-eye-height2-decr": .02, "eyes/l-eye-bag-incr": .5, "eyes/r-eye-bag-incr": .6, "eyes/l-eye-corner2-down": .3, "eyes/r-eye-corner2-down": .22, "eyes/l-eye-eyefold-down": .25, "eyes/r-eye-eyefold-down": .42,
   "mouth/mouth-scale-horiz-decr": .05, "mouth/mouth-upperlip-volume-decr": .25, "mouth/mouth-lowerlip-volume-decr": .05, "mouth/mouth-cupidsbow-incr": .2, "mouth/mouth-philtrum-volume-incr": .3, "mouth/mouth-laugh-lines-in": .2,
   "chin/chin-width-decr": .30, "chin/chin-bones-decr": .25, "chin/chin-jaw-drop-decr": .15, "chin/chin-height-decr": .1, "cheek/l-cheek-bones-decr": .10, "cheek/r-cheek-bones-decr": .05, "cheek/l-cheek-volume-decr": .18, "cheek/r-cheek-volume-decr": .28,
   "ears/l-ear-wing-incr": .35, "ears/r-ear-wing-incr": .15, "neck/neck-scale-horiz-decr": .25,
   "asym/asym-nose-1-l": .35, "asym/asym-nose-3-r": .3, "asym/asym-mouth-1-r": .35, "asym/asym-jaw-1-l": .4, "asym/asym-brown-1-r": .5, "asym/asym-eye-4-l": .35, "asym/asym-eye-7-r": .3, "asym/asym-cheek-1-l": .45, "asym/asym-top-1-r": .3, "asym/asym-temple-1-l": .3}),
 "f": dict(sex="female", height=1.67, weight=-.10, muscle=0., skin="young_caucasian_female", units={"browInnerUp": .66, "browDownLeft": -.18, "browDownRight": -.26, "eyeBlinkLeft": .02, "eyeWideLeft": .06, "eyeWideRight": .08, "mouthSmileLeft": .25, "mouthSmileRight": .18, "cheekSquintLeft": .10}, face={
   "head/head-oval": .4, "head/head-round": .15, "forehead/forehead-nubian-decr": .1, "eyebrows/eyebrows-angle-up": .15, "eyebrows/eyebrows-trans-backward": .25,
   "nose/nose-scale-horiz-incr": .05, "nose/nose-point-up": .1, "nose/nose-point-width-incr": .2, "nose/nose-hump-incr": .16, "nose/nose-width1-decr": .1, "nose/nose-scale-vert-incr": .08,
   "eyes/l-eye-height2-decr": .05, "eyes/r-eye-height2-decr": .12, "eyes/l-eye-bag-incr": .45, "eyes/r-eye-bag-incr": .5, "eyes/l-eye-corner2-down": .22, "eyes/r-eye-corner2-down": .30, "eyes/l-eye-eyefold-down": .30, "eyes/r-eye-eyefold-down": .18,
   "mouth/mouth-upperlip-volume-decr": .15, "mouth/mouth-lowerlip-volume-decr": .05, "mouth/mouth-cupidsbow-incr": .2, "mouth/mouth-philtrum-volume-incr": .25, "mouth/mouth-scale-horiz-decr": .05,
   "chin/chin-width-incr": .12, "chin/chin-jaw-drop-decr": .1, "cheek/l-cheek-bones-incr": .05, "cheek/l-cheek-volume-incr": .15, "cheek/r-cheek-volume-incr": .08, "ears/l-ear-scale-decr": .15, "ears/r-ear-scale-decr": .2,
   "asym/asym-nose-2-r": .35, "asym/asym-mouth-2-l": .35, "asym/asym-jaw-2-r": .4, "asym/asym-brown-2-l": .45, "asym/asym-eye-2-r": .3, "asym/asym-eye-6-l": .3, "asym/asym-cheek-2-r": .4, "asym/asym-top-2-l": .3})}
MAP = {"Root": "hips", "pelvis": "hips", "spine_01": "spine", "spine_02": "chest", "spine_03": "chest", "neck_01": "neck", "head": "head", **{f"{a}_{s}": f"{b}_{s}" for s in "lr" for a, b in {"clavicle": "clavicle", "upperarm": "upperarm", "lowerarm": "forearm", "hand": "hand", "thigh": "thigh", "calf": "calf", "foot": "foot", "ball": "toe", "thumb_01": "thumb", "thumb_02": "thumb", "thumb_03": "thumb", **{f"{f}_0{i}": ("fingers" if i == 1 else "grip") for f in ("index", "middle", "ring", "pinky") for i in (1, 2, 3)}}.items()}}
class Human: pass
def make(who, over=None):
    o = {**WHO[who], **(over or {})}; V0, T, F, FT, G = base(); V = V0.copy(); g = o["sex"]; w, mu = o["weight"], o["muscle"]
    V += target(f"macrodetails/caucasian-{g}-young"); V += target(f"macrodetails/universal-{g}-young-averagemuscle-averageweight") * (1 - abs(w) - abs(mu))
    if w: V += target(f"macrodetails/universal-{g}-young-averagemuscle-{'max' if w > 0 else 'min'}weight") * abs(w)
    if mu: V += target(f"macrodetails/universal-{g}-young-{'max' if mu > 0 else 'min'}muscle-averageweight") * abs(mu)
    V += target(f"macrodetails/proportions/{g}-young-averagemuscle-averageweight-idealproportions") * .35
    for n, k in o["face"].items(): V += target(n) * k
    for n, k in o.get("units", {}).items(): V += unit(n) * k
    h = Human(); h.who, h.o = who, o; blink = [unit("eyeBlinkLeft"), unit("eyeBlinkRight")]; jaw = unit("jawOpen"); y0 = V[:BODY, 1].min(); s = o["height"] / (V[:BODY, 1].max() - y0); V = (V - [0, y0, 0]) * s; blink = [b * s for b in blink]; jaw = jaw * s
    J = lambda n: V[sorted({v for f in G["joint-" + n] for v in F[f]})].mean(0)
    # пальцы у MakeHuman растопырены: сводим к среднему вокруг нормали ладони, большой прижимаем
    ws = json.load(open(src.mpfb() + "/rigs/standard/weights.game_engine.json"))["weights"]; un = lambda a: a / np.linalg.norm(a)
    for sd in "lr":
        jt = lambda i, n: J(f"{sd}-finger-{i}-{n}"); mid = un(jt(3, 3) - jt(3, 1)); mv = []
        for i, f, kf in ((1, "thumb", .42), (2, "index", .97), (4, "ring", .97), (5, "pinky", .97)):
            p = jt(i, 1); d = un(jt(i, 3) - p); q = slerp(ID, qfrom(d, mid), kf); w_ = np.zeros(len(V))
            for n in (1, 2, 3):
                for a, x in ws[f"{f}_0{n}_{sd}"]: w_[a] += x
            for n in (2, 3, 4):
                for a in {v for r_ in G.get(f"joint-{sd}-finger-{i}-{n}", []) for v in F[r_]}: w_[a] = 1
            mv.append((p, q, np.clip(w_, 0, 1)))
        for p, q, w_ in mv: ix = np.where(w_ > 1e-4)[0]; V[ix] += w_[ix, None] * (np.array([qrot(q, e) for e in V[ix] - p]) + p - V[ix])
    # суставы в позе MakeHuman; _l у них тоже +X
    k = o["height"] / prig.H; R0 = prig.human(o["height"]); P = {"hips": J("pelvis"), "spine": (J("spine-4") + J("spine-3")) / 2, "chest": J("spine-2") * .45 + J("spine-1") * .55, "neck": J("neck"), "head": J("head")}
    for sd in "lr":
        q = lambda n: J(f"{sd}-{n}"); P |= {f"clavicle_{sd}": q("clavicle"), f"upperarm_{sd}": q("shoulder"), f"forearm_{sd}": q("elbow"), f"hand_{sd}": q("hand"), f"fingers_{sd}": np.mean([q(f"finger-{i}-1") for i in (2, 3, 4, 5)], 0), f"grip_{sd}": np.mean([q(f"finger-{i}-2") for i in (2, 3, 4, 5)], 0), f"thumb_{sd}": q("finger-1-1"), f"thigh_{sd}": q("upper-leg"), f"calf_{sd}": q("knee"), f"foot_{sd}": q("ankle"), f"toe_{sd}": np.mean([q(f"toe-{i}-1") for i in (1, 2, 3, 4, 5)], 0)}
    h.raw = P; h.G = G; h.F0 = F; h.mouth = J("mouth") if "joint-mouth" in G else None
    # веса из набора MakeHuman (сделаны руками), сведены к нашим костям
    W = {}
    for b, l in ws.items():
        a = W.setdefault(MAP[b], np.zeros(len(V)))
        for i, x in l: a[i] += x
    tot = np.maximum(sum(W.values()), 1e-9); W = {b: a / tot for b, a in W.items()}; h.lost = int((tot[:BODY] < .5).sum())
    # распрямить в позу покоя: направления костей как у общего скелета, ладонь тоже
    par = {**{n: R0.par[n] for n in R0.names}, "grip_l": "fingers_l", "grip_r": "fingers_r"}; Q = {b: ID for b in P}; N = {}; order = [n for n in R0.names if n in P] + ["grip_l", "grip_r"]
    u = lambda a: a / np.linalg.norm(a)
    for sd, x in (("l", 1), ("r", -1)):
        for a, b in (("upperarm", "forearm"), ("forearm", "hand"), ("thigh", "calf"), ("calf", "foot")): Q[f"{a}_{sd}"] = qfrom(P[f"{b}_{sd}"] - P[f"{a}_{sd}"], R0.pos[f"{b}_{sd}"] - R0.pos[f"{a}_{sd}"])
        a0, a1 = P[f"toe_{sd}"] - P[f"foot_{sd}"], R0.pos[f"toe_{sd}"] - R0.pos[f"foot_{sd}"]; Q[f"foot_{sd}"] = R(0, np.degrees(np.arctan2(a1[0], a1[2]) - np.arctan2(a0[0], a0[2])), 0)      # стопа плоская: только разворот носка
        hd, fi = f"hand_{sd}", f"fingers_{sd}"; d0 = u(P[fi] - P[hd]); across = J(f"{sd}-finger-2-1") - J(f"{sd}-finger-5-1"); n0 = u(np.cross(d0, across) * x); d1 = u(R0.pos[fi] - R0.pos[hd]); n1 = np.array([-x * .82, -.35, .10]); n1 = u(n1 - (n1 @ d1) * d1)
        n0 = u(n0 - (n0 @ d0) * d0); Q[hd] = mat2q(np.stack([d1, n1, np.cross(d1, n1)], 1) @ np.stack([d0, n0, np.cross(d0, n0)], 1).T); Q[fi] = Q[f"grip_{sd}"] = Q[f"thumb_{sd}"] = Q[hd]; Q[f"toe_{sd}"] = Q[f"foot_{sd}"]
    for n in order: p = par[n]; N[n] = P[n].copy() if p not in N else N[p] + qrot(Q[p], P[n] - P[p])
    M = {b: np.stack([qrot(Q[b], e) for e in np.eye(3)], 1) for b in P}; out = np.zeros_like(V); D = {b: np.zeros_like(V) for b in ()}
    # скручивание предплечья: доля поворота кисти растёт к запястью, иначе «фантик» у запястья
    for b, w_ in W.items():
        i = np.where(w_ > 1e-5)[0]
        if b.startswith("forearm"):
            sd = b[-1]; a, c = P[b], P[f"hand_{sd}"]; t = np.clip((V[i] - a) @ (c - a) / ((c - a) @ (c - a)), 0, 1) ** 1.3; ax = u(R0.pos[f"hand_{sd}"] - R0.pos[b]); dq = qmul(Q[f"hand_{sd}"], qinv(Q[b])); tw = 2 * np.degrees(np.arctan2(dq[:3] @ ax, dq[3])); tw = (tw + 180) % 360 - 180; e = (M[b] @ (V[i] - a).T).T; an = np.radians(tw * t * .85)[:, None]; e = e * np.cos(an) + np.cross(ax, e) * np.sin(an) + ax * (e @ ax)[:, None] * (1 - np.cos(an)); out[i] += w_[i, None] * (e + N[b])
        else: out[i] += w_[i, None] * ((M[b] @ (V[i] - P[b]).T).T + N[b])
    free = tot < .5; out[free] = V[free]; y = out[:BODY, 1].min() - SOLE; out[:, 1] -= y      # под стопой подошва ботинка, её низ стоит на нуле
    for b in N: N[b] = N[b] - [0, y, 0]
    h.all = out; h.v = out[:BODY]; h.faces = [F[i] for i in G["body"]]; h.fuv = [FT[i] for i in G["body"]]; h.uv = T; h.W = {b: a[:BODY] for b, a in W.items()}; h.Wall = W
    ex = [(f"grip_{s_}", f"fingers_{s_}", N[f"grip_{s_}"] / k) for s_ in "lr"]; h.eye = {}
    for s_ in "lr": c = J(f"{s_}-eye") - [0, y, 0]; b = out[sorted({v for f in G[f"helper-{s_}-eye"] for v in F[f]})]; h.eye[s_] = (c, float(np.linalg.norm(b - b.mean(0), axis=1).max())); h.eye[s_] = (b.mean(0), h.eye[s_][1]); ex += [(f"eye_{s_}", "head", h.eye[s_][0] / k), (f"lid_{s_}", "head", h.eye[s_][0] / k)]
    jp = np.array([0, h.eye["l"][0][1] - .036 * k, h.eye["l"][0][2] - .072 * k]); ex.append(("jaw", "head", jp / k)); r = prig.human(o["height"], extra=ex)
    for b in N: r.pos[b] = N[b]
    h.rig = r
    # веко и челюсть: вес кости = насколько её поворот похож на цель моргания / открытого рта
    def bone(d, c, deg):
        e = h.v - c; a = np.radians(deg); rot = np.stack([e[:, 0], e[:, 1] * np.cos(a) - e[:, 2] * np.sin(a), e[:, 1] * np.sin(a) + e[:, 2] * np.cos(a)], 1) - e; return np.clip((d[:BODY] * rot).sum(1) / np.maximum((rot ** 2).sum(1), 1e-10), 0, 1) * (np.linalg.norm(d[:BODY], axis=1) > 2e-5)
    h.blink = 34.; h.dblink = {"l": blink[0][:BODY], "r": blink[1][:BODY]}
    for s_ in "lr": m = bone(h.dblink[s_], h.eye[s_][0], h.blink); h.W[f"lid_{s_}"] = m; h.W["head"] = h.W["head"] * (1 - m)
    jw = bone(jaw, jp, 16.); h.W["jaw"] = jw * (1 - h.W["neck"]) * (h.W["head"] > .2); h.W["head"] = h.W["head"] * (1 - h.W["jaw"]); t = sum(h.W.values()); h.W = {b: a / np.maximum(t, 1e-9) for b, a in h.W.items()}; return h
def mhclo(h, path):
    """Вещь MakeHuman, посаженная на это тело: (v, faces, uv, fuv, веса)."""
    full = f"{src.D}/{path}"; idx, off, sc, obj, on = [], [], {}, None, False
    for l in open(full, errors="replace"):
        s = l.split()
        if not s or s[0] == "#": continue
        if s[0] == "obj_file": obj = s[1]
        elif s[0] in ("x_scale", "y_scale", "z_scale"): sc[s[0][0]] = (int(s[1]), int(s[2]), float(s[3]))
        elif s[0] == "verts": on = True
        elif on and s[0].lstrip("-").isdigit():
            if len(s) == 1: idx.append([int(s[0])] * 3); off.append([1, 0, 0, 0, 0, 0])
            elif len(s) >= 9: idx.append([int(x) for x in s[:3]]); off.append([float(x) for x in s[3:9]])
            else: on = False
        elif on: on = False
    A = h.all; k = np.array([abs(A[sc[a][0]][i] - A[sc[a][1]][i]) / sc[a][2] if a in sc else .1 for i, a in enumerate("xyz")]); idx = np.array(idx); off = np.array(off); v = (A[idx] * off[:, :3, None]).sum(1) + off[:, 3:] * k; T, F, FT = [], [], []; nv = 0
    for l in open(os.path.join(os.path.dirname(full), obj), errors="replace"):
        s = l.split()
        if not s: continue
        if s[0] == "v": nv += 1
        elif s[0] == "vt": T.append([float(x) for x in s[1:3]])
        elif s[0] == "f": q = [x.split("/") for x in s[1:]]; F.append([int(x[0]) - 1 for x in q]); FT.append([int(x[1]) - 1 for x in q] if len(q[0]) > 1 and q[0][1] else [0] * len(q))
    assert nv == len(v), (path, nv, len(v)); W = {b: (w[idx] * off[:, :3]).sum(1) for b, w in h.Wall.items()}; return v, F, np.array(T), FT, W
if __name__ == "__main__":
    for w in "mf":
        h = make(w); print(w, "без веса", h.lost, "рост", h.v[:, 1].max().round(3), "глаз", {s: (np.round(c, 3).tolist(), round(r, 4)) for s, (c, r) in h.eye.items()})
        R0 = prig.human(h.o["height"])
        for b in prig.BASE[1:]:
            if not b.endswith("_r"): print(f"  {b:12s} {np.round(h.rig.pos[b], 3)}  общий {np.round(R0.pos[b], 3)}")
