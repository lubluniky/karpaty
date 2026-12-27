"""Клипы рук. Позы в осях камеры: at — середина хвата, thumb — вдоль рукояти к большому пальцу, wrist — от костяшек к запястью, elbow — от запястья к локтю (формат общий с forge). Запястье не гнётся дальше BEND."""
import pickle, os, numpy as np; from hand import *; from kit.anim import ease, slerp, mat2q, qinv
BEND = 24.; unit = lambda v: np.asarray(v, float) / np.linalg.norm(v); V3 = lambda *a: np.array(a, float); MX = V3(-1, 1, 1); MQ = np.array([1., -1, -1, 1])
def grip(h, r, along=False, **k):
    p = f"/tmp/stage-people/grip-{r}-{along}-{'-'.join(f'{a}{b}' for a, b in k.items())}.pkl"
    if not os.path.exists(p) or os.environ.get("REGRIP"): pickle.dump(h.grasp(r, along, **k), open(p, "wb"))
    return pickle.load(open(p, "rb"))
def legal(wrist, elbow, lim=BEND):
    """Повернуть предплечье так, чтобы сгиб не превышал предела."""
    w, e = unit(wrist), unit(elbow); a = np.degrees(np.arccos(np.clip(w @ e, -1, 1)))
    if a <= lim: return e
    return unit(w * np.sin(np.radians(a - lim)) / np.sin(np.radians(a)) + e * np.sin(np.radians(lim)) / np.sin(np.radians(a)))
def key(at, thumb, wrist, elbow, up=None, **k):
    t = unit(thumb); w = np.asarray(wrist, float); w = unit(w - (w @ t) * t); u = np.asarray(up if up is not None else (0, 1, 0), float); return dict(at=V3(*at), thumb=t, wrist=w, elbow=legal(w, elbow), up=unit(u - (u @ t) * t), **k)
def lerp(a, b, t):
    o = {k: a[k] * (1 - t) + b[k] * t for k in ("at",)}; F_ = lambda q: mat2q(np.stack([q["thumb"], q["wrist"], np.cross(q["thumb"], q["wrist"])], 1)); q = slerp(F_(a), F_(b), t); o["thumb"], o["wrist"] = qrot(q, (1, 0, 0)), qrot(q, (0, 1, 0)); e = unit(a["elbow"] * (1 - t) + b["elbow"] * t); o["elbow"] = legal(o["wrist"], e); u = a["up"] * (1 - t) + b["up"] * t; o["up"] = unit(u - (u @ o["thumb"]) * o["thumb"]); return o
def track(ks, t):
    """ks: [(секунда, поза key(), плавность)]."""
    if t <= ks[0][0]: return ks[0][1]
    for a, b in zip(ks, ks[1:]):
        if t <= b[0]: return lerp(a[1], b[1], ease((t - a[0]) / (b[0] - a[0]), b[2] if len(b) > 2 else "io"))
    return ks[-1][1]
def sway(k, t, dur, a=.0022, seed=0.):
    """Дыхание: целое число периодов в клипе."""
    w = 2 * np.pi * t / dur; k = dict(k); k["at"] = k["at"] + a * V3(np.sin(w + seed) * .6, np.sin(2 * w + seed), .5 * np.cos(w + seed)); return k
def item(k, along="y"):
    """Поворот вещи: along — какая её ось идёт вдоль большого пальца. y: рукоять вверх, up — куда смотрит лезвие (−Z вещи). z: ручка вдоль +Z, up — верх вещи."""
    t, u = k["thumb"], k["up"]
    if along == "y": z = -u; return mat2q(np.stack([np.cross(t, z), t, z], 1))
    if along == "z": return mat2q(np.stack([np.cross(u, t), u, t], 1))
    if along == "-x": return mat2q(np.stack([-t, u, np.cross(-t, u)], 1))
class Two:
    def __init__(s, h): s.h, s.worst = h, 0.
    def hand(s, k, g, side): p, b, a = s.h.place(*g, k["at"], k["thumb"], k["wrist"], k["elbow"], side); s.worst = max(s.worst, b); return p
    def pose(s, r=None, l=None, sr=None, sl=None):
        P = Pose()
        for sd, p in (("r", r), ("l", l)):
            if p is None: p = Pose(); p.move["forearm_r"] = V3(.1, -1.2, .3)
            for n, q in p.items(): P[n[:-1] + sd] = q * (MQ if sd == "l" else 1)
            for n, m in p.move.items(): P.move[n[:-1] + sd] = m * (MX if sd == "l" else 1)
        for n, x in (("socket_r", sr), ("socket_l", sl)):
            if x: P[n], P.move[n] = x[1], x[0]
        return P
def clips(M, h):
    T = Two(h); ax = grip(h, .0165); fl = grip(h, .0125, True); rg = grip(h, .0170); G_ = {}
    # поза фонарика и топора согласована с forge-2-forest
    L0 = key((-.185, -.14, -.5), (.17, .07, .98), (-.95, -.3, .15), (-.8, -.52, .32), (-.16, 1, 0)); A0 = key((.275, -.205, -.5), (.42, .9, -.1), (.3, -.3, .9), (.34, -.4, .85), (-.3, .3, -.9))
    M.clip("flashlight_idle", 4, lambda t: (lambda k: T.pose(None, T.hand(k, fl, "l"), (k["at"], item(k, "z")), (k["at"], item(k, "z"))))(sway(L0, t, 4)))
    M.clip("axe_idle", 4, lambda t: (lambda k: T.pose(T.hand(k, ax, "r"), None, (k["at"], item(k))))(sway(A0, t, 4, seed=1.)))
    up = key((.27, .055, -.40), (.30, .80, .52), (.30, -.62, .72), (.30, -.86, .42), (-.25, .55, -.80)); hit = key((.075, -.075, -.60), (-.42, .42, -.80), (.38, -.70, .60), (.42, -.88, .22), (-.45, -.85, -.28)); stuck = key((.080, -.082, -.592), (-.42, .40, -.81), (.38, -.70, .60), (.42, -.88, .24), (-.45, -.85, -.28)); K = [(0, A0), (.15, up, "out"), (.27, hit, "in"), (.36, stuck, "out"), (.62, A0)]
    M.clip("axe_chop", .62, lambda t: (lambda k: T.pose(T.hand(k, ax, "r"), None, (k["at"], item(k))))(track(K, t)), loop=False, events={"hit": .27})
    side = key((.33, -.02, -.40), (.70, .62, .35), (.25, -.55, .80), (.35, -.72, .60), (-.55, .10, -.80)); cut_ = key((-.02, -.10, -.60), (-.62, .30, -.72), (.42, -.60, .68), (.50, -.80, .34), (-.80, -.15, .55)); past = key((-.17, -.17, -.50), (-.88, .12, -.45), (.40, -.45, .80), (.60, -.70, .40), (-.45, -.10, .88)); K2 = [(0, A0), (.15, side, "out"), (.27, cut_, "in"), (.38, past, "out"), (.62, A0)]
    M.clip("axe_attack", .62, lambda t: (lambda k: T.pose(T.hand(k, ax, "r"), None, (k["at"], item(k))))(track(K2, t)), loop=False, events={"hit": .27})
    # рука на регуляторе: рычаг почти поперёк взгляда, ладонь сверху
    R0 = key((.115, -.120, -.50), (-.985, -.13, -.11), (.16, -.38, .91), (.34, -.52, .78)); M.clip("regulator", 4, lambda t: (lambda k: T.pose(T.hand(k, rg, "r"), None, (k["at"], item(k, "-x"))))(sway(R0, t, 4, .0012)))
    # пустые руки: чуть видны снизу, пальцы живут
    rel = dict(index=(22, 30, 16), middle=(30, 36, 18), ring=(36, 40, 20), pinky=(38, 38, 20, 14), thumb=(0, 4, 0, 14, 16)); em = (rel, V3(0, -.03, -.07), V3(-1, 0, 0)); I0 = key((.215, -.285, -.46), (-.90, .36, -.25), (.10, -.30, .95), (.42, -.52, .74)); I1 = key((-.235, -.300, -.44), (.90, .36, -.25), (-.10, -.30, .95), (-.42, -.52, .74)); M.clip("idle", 4, lambda t: T.pose(T.hand(sway(I0, t, 4, .003), em, "r"), T.hand(sway(I1, t, 4, .003, 1.3), em, "l")))
    print("наибольший сгиб запястья во всех клипах:", round(T.worst, 1)); assert T.worst <= 25.; J = lambda k: {a: [round(float(x), 4) for x in b] for a, b in k.items()}; M.extras = {"grips": {"flashlight": J(L0), "axe": J(A0), "regulator": {**J(R0), "radius": .017}}, "fov": 50}
