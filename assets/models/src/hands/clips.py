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
    # топор двумя руками: вещь ведёт нуль (низ топорища, левая рука), правая у обуха (grip2 из json вещи)
    GR2 = V3(0, .30, -.012)
    def two(k, slide=0.):
        """k — поза вещи: at (нуль), thumb (вдоль топорища к обуху), up (куда лезвие); r и l — (wrist, elbow) рук."""
        q = item(k); at2 = k["at"] + qrot(q, GR2 - [0, slide, 0]); R_ = key(at2, k["thumb"], *k["r"]); L_ = key(k["at"], k["thumb"], *k["l"]); return T.pose(T.hand(R_, ax, "r"), T.hand(L_, ax, "l"), (k["at"], q))
    def axe(at, thumb, blade, r, l): k = key(at, thumb, (0, 0, 1) if abs(unit(thumb)[2]) < .9 else (0, 1, 0), (0, 0, 1), blade); k["r"], k["l"] = [unit(x) for x in r], [unit(x) for x in l]; return k
    def mixk(a, b, t): o = lerp(a, b, t); [o.__setitem__(s_, [unit(x * (1 - t) + y * t) for x, y in zip(a[s_], b[s_])]) for s_ in "rl"]; return o
    def run(ks, t):
        for a, b in zip(ks, ks[1:]):
            if t <= b[0]: return mixk(a[1], b[1], ease((t - a[0]) / (b[0] - a[0]), b[2] if len(b) > 2 else "io"))
        return ks[-1][1]
    A2 = axe((-.055, -.235, -.42), (.80, .50, -.33), (.10, .42, -.90), ((.10, -.52, .85), (.36, -.62, .70)), ((-.42, -.30, .86), (-.58, -.52, .62)))
    M.clip("axe_idle", 4, lambda t: two({**sway(A2, t, 4, seed=1.), "r": A2["r"], "l": A2["l"]}))
    up = axe((.085, -.045, -.36), (.42, .80, .43), (-.28, .55, -.79), ((.15, -.72, .68), (.34, -.86, .38)), ((-.30, -.55, .78), (-.50, -.74, .45))); hit = axe((.045, -.215, -.42), (-.22, .44, -.87), (-.30, -.85, -.42), ((.55, -.72, .42), (.52, -.84, .16)), ((-.55, -.66, .50), (-.52, -.82, .24))); rest = axe((.045, -.222, -.415), (-.22, .42, -.88), (-.30, -.85, -.42), ((.55, -.72, .42), (.52, -.84, .16)), ((-.55, -.66, .50), (-.52, -.82, .24)))
    K = [(0, A2), (.15, up, "out"), (.27, hit, "in"), (.37, rest, "out"), (.62, A2)]; M.clip("axe_chop", .62, lambda t: two(run(K, t)), loop=False, events={"hit": .27})
    side = axe((.03, -.150, -.38), (.86, .36, .36), (-.38, .10, -.92), ((.10, -.62, .78), (.36, -.78, .52)), ((-.40, -.46, .79), (-.56, -.62, .55))); cut_ = axe((.055, -.205, -.42), (-.36, .34, -.87), (-.90, -.30, .28), ((.55, -.70, .46), (.54, -.82, .18)), ((-.55, -.66, .50), (-.52, -.82, .24))); past = axe((.02, -.225, -.40), (-.80, .22, -.56), (-.58, -.10, .81), ((.46, -.74, .49), (.52, -.82, .24)), ((-.36, -.72, .59), (-.46, -.82, .34)))
    K2 = [(0, A2), (.15, side, "out"), (.27, cut_, "in"), (.38, past, "out"), (.62, A2)]; M.clip("axe_attack", .62, lambda t: two(run(K2, t)), loop=False, events={"hit": .27})
    # рука на регуляторе: рычаг почти поперёк взгляда, ладонь сверху
    R0 = key((.115, -.120, -.50), (-.985, -.13, -.11), (.16, -.38, .91), (.34, -.52, .78)); [M.clip(n_, 4, lambda t: (lambda k: T.pose(T.hand(k, rg, "r"), None, (k["at"], item(k, "-x"))))(sway(R0, t, 4, .0012))) for n_ in ("regulator", "regulator_idle")]
    # пустые руки: чуть видны снизу, пальцы живут
    rel = dict(index=(22, 30, 16), middle=(30, 36, 18), ring=(36, 40, 20), pinky=(38, 38, 20, 14), thumb=(0, 4, 0, 14, 16)); em = (rel, V3(0, -.03, -.07), V3(-1, 0, 0)); I0 = key((.215, -.285, -.46), (-.90, .36, -.25), (.10, -.30, .95), (.42, -.52, .74)); I1 = key((-.235, -.300, -.44), (.90, .36, -.25), (-.10, -.30, .95), (-.42, -.52, .74)); M.clip("idle", 4, lambda t: T.pose(T.hand(sway(I0, t, 4, .003), em, "r"), T.hand(sway(I1, t, 4, .003, 1.3), em, "l")))
    print("наибольший сгиб запястья во всех клипах:", round(T.worst, 1)); assert T.worst <= 25.; J = lambda k: {a: [round(float(x), 4) for x in b] for a, b in k.items()}; M.extras = {"grips": {"flashlight": J(L0), "axe_one": J(A0), "axe": {k: J({k: A2[k]})[k] for k in ("at", "thumb", "up")}, "regulator": {**J(R0), "radius": .017}}, "fov": 50}
