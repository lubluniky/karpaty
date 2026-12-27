"""Клипы рук. Позы в осях камеры: at — середина хвата, thumb — вдоль рукояти к большому пальцу, wrist — от костяшек к запястью, elbow — от запястья к локтю (формат общий с forge). Запястье не гнётся дальше BEND."""
import pickle, os, numpy as np; from hand import *; from kit.anim import ease, slerp, mat2q, qinv; from glb import spine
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
PROPS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../props/")
def mixg(a, b, t):
    """Между двумя хватами: углы пальцев, середина, ось."""
    x = unit(a[2] * (1 - t) + b[2] * t); return {g: tuple(np.array((*a[0][g], 0, 0)[:5]) * (1 - t) + np.array((*b[0][g], 0, 0)[:5]) * t) for g in a[0]}, a[1] * (1 - t) + b[1] * t, x
# без вещи кость grip ждёт под кадром, повёрнутая как топор в покое: иначе при смене клипа вещь вылетает из камеры
PARK = (V3(.02, -.62, -.42), item(key((0, 0, 0), (.80, .50, -.33), (0, 0, 1), (0, 0, 1), (.10, .42, -.90))))
class Two:
    """Поза обеих рук. Скелет: grip (вещь) -> socket_r и кисти -> предплечье -> плечо. Кисть — ребёнок вещи, поэтому между ключами она с рукояти не съезжает."""
    def __init__(s, h, rig):
        s.h, s.rig, s.worst = h, rig, 0.; rel = dict(index=(26, 34, 18), middle=(32, 40, 20), ring=(38, 44, 22), pinky=(40, 42, 22, 10), thumb=(0, 4, 0, 14, 16)); s.free = (rel, V3(0, -.03, -.07), V3(-1, 0, 0)); s.off = s.hand(key((.26, -.66, -.20), (-.30, .90, -.30), (.30, -.30, .90), (.30, -.60, .74)), s.free, "r")
    def hand(s, k, g, side): p, b, a = s.h.place(*g, k["at"], k["thumb"], k["wrist"], k["elbow"], side); s.worst = max(s.worst, b); return p
    def pose(s, r=None, l=None, it=None, loose=None, sl=None):
        """r, l — позы кистей (правая каноническая), it — (точка, поворот) вещи, loose — вещь уже отпустили и она летит сама."""
        g = it or PARK; W = {"root": (np.array([0, 0, 0, 1.]), V3(0, 0, 0)), "grip": g[::-1], "socket_r": (loose or g)[::-1], "socket_l": (sl or g)[::-1]}
        for sd, p in (("r", r), ("l", l)):
            F_ = s.h.rig.fk(p if p is not None else s.off); F_["forearm_r"] = (F_["forearm_r"][0], F_["hand_r"][1])
            for n, (q, x) in F_.items():
                if n != "root": W[n[:-1] + sd] = (q * MQ, x * MX) if sd == "l" else (q, x)
        P = Pose()
        for n in s.rig.names:
            a = s.rig.par[n]; q, x = W[n]
            if a: Q, X = W[a]; P[n] = qmul(qinv(Q), q); P.move[n] = qrot(qinv(Q), x - X) - s.rig.rest(n)
            else: P[n], P.move[n] = q, x
        return P
def clips(M, h):
    T = Two(h, M.rig); ax = grip(h, .0165); fl = grip(h, .0105); rg = grip(h, .0170); big = grip(h, .043)
    # поза фонарика и топора согласована с forge-2-forest
    L0 = key((-.185, -.14, -.5), (.17, .07, .98), (-.88, -.44, .12), (-.78, -.54, .32), (-.28, 1, 0));  # ручка фонаря 21×8 мм, под ней до корпуса 36 мм: кулак вокруг ручки, тыл кисти и предплечье одной линией снизу слева, фонарь накренён от ладони
    A0 = key((.275, -.205, -.5), (.42, .9, -.1), (.3, -.3, .9), (.34, -.4, .85), (-.3, .3, -.9))
    M.clip("flashlight_idle", 4, lambda t: (lambda k: T.pose(None, T.hand(k, fl, "l"), (k["at"], item(k, "z"))))(sway(L0, t, 4)))
    # ---- топор двумя руками: кривая топорища снята с самой модели, левая у низа, правая скользит ----
    ys = np.arange(-.10, .455, .015); C, H = spine(PROPS + "axe.glb", ys); mid = lambda y: V3(*[np.interp(y, ys, C[:, i]) for i in range(3)]); tan = lambda y: unit(mid(y + .03) - mid(y - .03)); print("топорище: середина z", C[::6, 2].round(3).tolist(), "полуразмеры", H[::6].round(4).tolist())
    def two(k):
        """k: at — точка топорища на высоте 0, thumb — к обуху, up — куда лезвие; r и l — (запястье, локоть) рук; y — где на топорище верхняя рука."""
        q = item(k); o = k["at"] - qrot(q, mid(0)); on = lambda y, a: key(o + qrot(q, mid(y)), qrot(q, tan(y)), *a); return T.pose(T.hand(on(k["y"], k["r"]), ax, "r"), T.hand(on(0., k["l"]), ax, "l"), (o, q))
    def axe(at, thumb, blade, r, l, y=.30): k = key(at, thumb, (0, 0, 1) if abs(unit(thumb)[2]) < .9 else (0, 1, 0), (0, 0, 1), blade); k["r"], k["l"], k["y"] = [unit(x) for x in r], [unit(x) for x in l], y; return k
    def mixk(a, b, t): o = lerp(a, b, t); o["y"] = a["y"] * (1 - t) + b["y"] * t; [o.__setitem__(s_, [unit(x * (1 - t) + y * t) for x, y in zip(a[s_], b[s_])]) for s_ in "rl"]; return o
    def run(ks, t):
        for a, b in zip(ks, ks[1:]):
            if t <= b[0]: return mixk(a[1], b[1], ease((t - a[0]) / (b[0] - a[0]), b[2] if len(b) > 2 else "io"))
        return ks[-1][1]
    A2 = axe((-.055, -.235, -.42), (.80, .50, -.33), (.10, .42, -.90), ((.10, -.52, .85), (.36, -.62, .70)), ((-.42, -.30, .86), (-.58, -.52, .62)))
    M.clip("axe_idle", 4, lambda t: two({**sway(A2, t, 4, seed=1.), "r": A2["r"], "l": A2["l"], "y": A2["y"]}))
    up = axe((.095, -.115, -.37), (.40, .82, .41), (-.28, .55, -.79), ((.15, -.72, .68), (.34, -.86, .38)), ((-.30, -.55, .78), (-.50, -.74, .45)), .32); hit = axe((.045, -.215, -.42), (-.22, .44, -.87), (-.30, -.85, -.42), ((.62, -.72, .30), (.68, -.72, -.10)), ((-.55, -.66, .50), (-.52, -.82, .24)), .125); rest = axe((.045, -.222, -.415), (-.22, .42, -.88), (-.30, -.85, -.42), ((.62, -.72, .30), (.68, -.72, -.10)), ((-.55, -.66, .50), (-.52, -.82, .24)), .125)
    dip = axe((.00, -.430, -.42), (.18, .56, -.81), (-.10, -.75, -.60), ((.45, -.62, .64), (.52, -.76, .38)), ((-.45, -.55, .70), (-.55, -.72, .42)), .22)  # назад низом: иначе левый рукав ложится поперёк кадра
    K = [(0, A2), (.15, up, "out"), (.27, hit, "in"), (.36, rest, "out"), (.48, dip), (.62, A2)]; M.clip("axe_chop", .62, lambda t: two(run(K, t)), fps=60, loop=False, events={"hit": .27})
    side = axe((.03, -.150, -.38), (.86, .36, .36), (-.38, .10, -.92), ((.10, -.62, .78), (.36, -.78, .52)), ((-.40, -.46, .79), (-.56, -.62, .55)), .30); cut_ = axe((.055, -.205, -.42), (-.36, .34, -.87), (-.90, -.30, .28), ((.55, -.70, .46), (.54, -.82, .18)), ((-.55, -.66, .50), (-.52, -.82, .24)), .14); past = axe((.02, -.225, -.40), (-.80, .22, -.56), (-.58, -.10, .81), ((.46, -.74, .49), (.52, -.82, .24)), ((-.36, -.72, .59), (-.46, -.82, .34)), .14)
    back = axe((.02, -.420, -.40), (-.10, .40, -.90), (-.75, .55, .30), ((.40, -.60, .69), (.50, -.76, .42)), ((-.40, -.52, .75), (-.54, -.70, .46)), .22)  # обратно низом: прямой путь — разворот на 180° у самых глаз
    K2 = [(0, A2), (.15, side, "out"), (.27, cut_, "in"), (.36, past, "out"), (.48, back), (.62, A2)]; M.clip("axe_attack", .62, lambda t: two(run(K2, t)), fps=60, loop=False, events={"hit": .27})
    # ---- билет: щепоть в нижнем внешнем углу, лист лицом к глазам. Правая рука и ticket_right — основа, левая — зеркало ----
    pz = f"/tmp/stage-people/grip-pinch.pkl"
    if not os.path.exists(pz) or os.environ.get("REGRIP"): pickle.dump(h.pinch(dict(index=(48, 86, 38, -3), middle=(58, 90, 42, 0), ring=(64, 92, 44, 4), pinky=(68, 90, 44, 9)), back=.5), open(pz, "wb"))
    PA, PQ, PN = pickle.load(open(pz, "rb")); fw = unit(V3(0, 0, 1) - PN[2] * PN); sd_ = np.cross(PN, fw); al = np.radians(-62)          # предплечье в плоскости листа: на столько ниже оси +X листа
    TX = fw * np.cos(al) - sd_ * np.sin(al); TY = np.cross(PN, TX); TH = np.stack([TX, TY, PN], 1)
    def card(at, face, roll, elbow):
        """Правая рука держит лист: at — угол под пальцем, face — куда смотрит лицо, roll — наклон листа по часовой."""
        z = unit(face); x = unit(np.cross((0, 1, 0), z)); y = np.cross(z, x); c, s_ = np.cos(np.radians(roll)), np.sin(np.radians(roll)); Rt = np.stack([x * c - y * s_, y * c + x * s_, z], 1); Rh = Rt @ TH.T; p, b = h.arm(PA, Rh, np.asarray(at, float) - Rh @ PQ, elbow); T.worst = max(T.worst, b); return p, (np.asarray(at, float), mat2q(Rt))
    mir = lambda g: (g[0] * MX, g[1] * MQ)
    def breath(t, s_=0.): w = 2 * np.pi * t / 5; return V3(np.sin(w + s_) * .0007, np.sin(2 * w + s_) * .0013, np.cos(w) * .0006)
    def tick(t, left):
        p, g = card(V3(.036, -.072, -.262) + breath(t, 0 if left else 1.3), (.05, .46, .88), 5 + .5 * np.sin(2 * np.pi * t / 5), (.42, -.80, .42)); return T.pose(None, p, mir(g)) if left else T.pose(p, None, g)
    for n_, lf in (("ticket_left_idle", True), ("ticket_right_idle", False)): M.clip(n_, 5, lambda t, lf=lf: tick(t, lf))
    # ---- рука на регуляторе: рычаг почти поперёк взгляда, ладонь сверху ----
    R0 = key((.115, -.120, -.50), (-.985, -.13, -.11), (.16, -.38, .91), (.34, -.52, .78)); [M.clip(n_, 4, lambda t: (lambda k: T.pose(T.hand(k, rg, "r"), None, (k["at"], item(k, "-x"))))(sway(R0, t, 4, .0012))) for n_ in ("regulator", "regulator_idle")]
    op = ({**{g: tuple(np.array(rg[0][g][:3]) * (.42, .40, .45)) + ((rg[0][g][3] * .5,) if len(rg[0][g]) > 3 else ()) for g in LONG}, "thumb": tuple(np.array(rg[0]["thumb"]) * (.6, .5, .5, .3, .3))}, rg[1], rg[2])
    low = key((.24, -.52, -.30), (-.80, .45, -.30), (.20, -.45, .87), (.34, -.62, .70))
    # гудок и рычаг: рычаг в игре идёт сразу по кнопке, поэтому рука вверх из-под кадра, схватила к 0,15 и держит до 0,50; за рычагом её ведёт game/hands.ts (GRIP — точка p1)
    p1 = key((.035, -.005, -.56), (-.97, .20, -.10), (.24, -.80, .55), (.46, -.74, .49)); p2 = key((.038, -.018, -.548), (-.97, .20, -.10), (.24, -.78, .58), (.46, -.73, .51)); kp = [(0, low), (.15, p1, "out"), (.34, p2), (.50, p1), (.80, low, "in")]
    def cl(t, a, b, c, d): return float(np.clip((t - a) / (b - a), 0, 1) * (1 - np.clip((t - c) / (d - c), 0, 1)))
    M.clip("pull", .8, lambda t: (lambda k: T.pose(T.hand(k, mixg(op, rg, ease(cl(t, .09, .17, .48, .57))), "r"), None, (k["at"], item(k, "-x"))))(track(kp, t)), fps=60, loop=False, events={"hit": .18})
    g1 = key((.035, -.055, -.57), (-.92, .38, -.08), (.26, -.78, .57), (.48, -.72, .50)); g2 = key((.10, -.17, -.44), (-.88, .42, -.20), (.24, -.55, .80), (.46, -.62, .63)); kg = [(0, low), (.15, g1, "out"), (.23, g1), (.38, g2), (.65, low, "in")]
    M.clip("gather", .7, lambda t: T.pose(T.hand(track(kg, t), mixg(op, ax, ease(cl(t, .12, .22, 2, 3))), "r"), None), fps=60, loop=False, events={"hit": .16})
    # ---- полено: поперёк, ладони снизу; в броске разворачивается торцом к дверце, в 0,32 уходит в топку (игра засчитывает бросок в 0,32) ----
    LC, LR = V3(0, .040, .012), .043
    def logp(at, d, rr, ll, open_=0., fly=None, away=None):
        """at — середина полена, d — ось полена вправо; ладони снизу, большие пальцы наружу."""
        d = unit(d); y = unit(V3(0, 1, 0) - d[1] * d); q = mat2q(np.stack([d, y, np.cross(d, y)], 1)); o = np.asarray(at, float) - qrot(q, LC); hr = key(at + d * .105, d, *rr); hl = key(at - d * .115, -d, *ll); gg = mixg(big, op, open_) if open_ else big; return T.pose(T.hand(hr, gg, "r"), T.hand(hl, gg, "l"), (o, q), away if away is not None else None if fly is None else (o + fly, q))
    rr = ((.05, -.42, .91), (.30, -.62, .72)); ll = ((-.05, -.42, .91), (-.30, -.62, .72)); at0, d0 = V3(.0, -.205, -.44), V3(.955, .05, -.29); M.clip("wood_idle", 4, lambda t: logp(at0 + V3(0, np.sin(np.pi * t / 2) * .0025, 0), d0, rr, ll))
    def stoke(t):
        e = ease; w = e(np.clip(t / .15, 0, 1)); f_ = e(np.clip((t - .14) / .18, 0, 1), "in"); b = float(np.clip((t - .305) / .09, 0, 1)); r_ = e(np.clip((t - .40) / .45, 0, 1)); under = V3(0, -.42, .10)
        pos = at0 + under * (1 - w) + V3(.02, .015, .075) * w * (1 - f_) + V3(-.02, .095, -.20) * f_; pos = pos + (at0 + under - pos) * r_; d = unit(d0 + V3(-.22, .02, -.55) * f_ * (1 - r_)); hands_ = logp(pos, d, rr, ll, e(b), None)
        if t < .32: return hands_
        # в полёте торец доворачивает к огню, полено уходит в середину взгляда: туда игрок и смотрит, когда топит
        u = float(np.clip((t - .32) / .20, 0, 1)); rel = at0 + V3(-.02, .095, -.20); dr_ = unit(d0 + V3(-.22, .02, -.55)); dd = unit(dr_ + (V3(.06, .05, -1.) - dr_) * ease(min(1., u * 1.6))); y = unit(V3(0, 1, 0) - dd[1] * dd); q = mat2q(np.stack([dd, y, np.cross(dd, y)], 1)); at = rel + (V3(.0, -.005, -1.55) - rel) * u + V3(0, .075 * np.sin(np.pi * u), 0) if t < .52 else V3(0, -60, 0)
        return logp(pos, d, rr, ll, e(b), None, (np.asarray(at) - qrot(q, LC), q))
    for n_ in ("wood_stoke", "stoke"): M.clip(n_, .95, stoke, fps=60, loop=False, events={"hit": .32})
    # ---- пустые руки: в покое их не видно, на бегу мелькают кулаки, на лестнице перехват ----
    fist = mixg(op, ax, .92); M.clip("idle", 2, lambda t: T.pose(None, None))
    def jog(t, sd):
        w = 2 * np.pi * t / .72 + (0 if sd == "r" else np.pi); f = np.sin(w); k = key((.205 - .035 * f, -.300 + .085 * f + .010 * np.cos(2 * w), -.40 - .07 * f), (-.36, .88, -.30), (.24, -.42, .87), (.34, -.66, .67)); return T.hand({**k, "at": k["at"] * (MX if sd == "l" else 1), **{a: k[a] * (MX if sd == "l" else 1) for a in ("thumb", "wrist", "elbow")}}, fist, sd)
    M.clip("run", .72, lambda t: T.pose(jog(t, "r"), jog(t, "l")), fps=60)
    def rung(t, sd):
        u = (t / 1.1 + (0 if sd == "r" else .5)) % 1; h_ = .62; e = ease(np.clip((u - h_) / (1 - h_), 0, 1)); y = .055 - .27 * u / h_ if u < h_ else -.215 + .27 * e; z = -.43 + .055 * np.sin(np.pi * e) * (u > h_); g = cl(u, -1, -.9, h_ - .02, h_ + .06) if u < .85 else ease(np.clip((u - .88) / .1, 0, 1)); m = MX if sd == "l" else 1; k = key((.130, y, z), (-.99, .08, -.06), (.10, -.62, .78), (.22, -.80, .55)); return T.hand({**k, "at": k["at"] * m, **{a: k[a] * m for a in ("thumb", "wrist", "elbow")}}, mixg(op, rg, float(g)), sd)
    def rail(t, sd):
        """Поручень: кулак закрыт на нём с первого кадра до последнего и ходит только вдоль него, шест сам приходит в кадр и уходит вместе с рукой."""
        m = MX if sd == "l" else 1; lag = 0. if sd == "r" else .05; ax_ = V3(0, .972, -.234); on = lambda s_: V3(.165, .035, -.50) + ax_ * s_; low_ = ((.12, -.40, .91), (.26, -.66, .70))
        k = track([(0, key(on(-.62), ax_, *low_)), (.12 + lag, key(on(0), ax_, (.12, -.52, .85), (.26, -.74, .62)), "out"), (.40 + lag, key(on(-.20), ax_, *low_), "io"), (.60, key(on(-.66), ax_, *low_), "in")], t); return T.hand({**k, "at": k["at"] * m, **{a: k[a] * m for a in ("thumb", "wrist", "elbow")}}, ax, sd)
    M.clip("board", .6, lambda t: T.pose(rail(t, "r"), rail(t, "l")), fps=60, loop=False, events={"hit": .12})
    M.clip("climb", 1.1, lambda t: T.pose(rung(t, "r"), rung(t, "l")), fps=60)
    # ---- прибить доску: обухом топора, а без него кулаком; левая прижимает доску ладонью ----
    T0_ = axe((.120, -.470, -.50), (.08, .97, .22), (.20, -.24, .95), ((.38, -.32, .87), (.42, -.66, .62)), ((-.45, -.40, .80), (-.52, -.70, .49)), .30); T1_ = axe((.055, -.500, -.61), (-.12, .99, -.02), (.16, .03, .98), ((.40, -.20, .89), (.44, -.58, .68)), ((-.45, -.20, .87), (-.52, -.58, .63)), .30)
    M.clip("axe_build", .8, lambda t: two(run([(0, T1_), (.05, T1_), (.40, T0_, "io"), (.52, T0_), (.66, T1_, "in"), (.80, T1_)], t)), fps=60, events={"hit": .66})
    b0 = key((.175, -.150, -.40), (-.55, .80, -.24), (.22, -.52, .83), (.34, -.70, .63)); b1 = key((.105, -.135, -.56), (-.72, .66, -.22), (.20, -.46, .86), (.32, -.66, .68)); flat = (dict(index=(-8, 8, 6, -5), middle=(-6, 10, 6, 0), ring=(-5, 11, 7, 5), pinky=(-3, 12, 8, 12), thumb=(4, -22, 0, 4, 4)), V3(0, -.03, -.07), V3(-1, 0, 0))
    pl = key((-.120, -.125, -.56), (.96, .10, .26), (-.16, -.95, .26), (-.32, -.86, .40))
    hg = grip(h, .0130); i_ = hg[0]["index"]; hg = ({**hg[0], "index": (i_[0] + 2, i_[1] + 9, i_[2] + 8, *i_[3:])}, *hg[1:])      # рукоять 13 мм; указательный иначе стоит петлёй, а не лежит на дереве
    NAIL = V3(.030, .030, -.640)      # середина щепоти; шляпка на 45 мм ближе к глазам, остриё в доске (art/hands.ts, Work)
    H1 = key((.078, -.178, -.497), (-.22, .94, -.26), (.26, -.50, .83), (.34, -.68, .65), (-.05, .25, -.97)); H0 = key((.165, -.095, -.375), (.08, .82, .56), (.22, -.62, .75), (.32, -.78, .54), (0, .56, -.83))
    def pinch():
        """Предплечье снизу слева: наклон листа подбираем так, чтобы гвоздь лежал в его плоскости."""
        want = unit(V3(.50, -.74, .46)); face = -unit(np.cross((0, 0, 1), want)); z = face; x = unit(np.cross((0, 1, 0), z)); y = np.cross(z, x); best = None
        for r_ in range(0, 360, 3):
            c, s_ = np.cos(np.radians(r_)), np.sin(np.radians(r_)); Rh = np.stack([x * c - y * s_, y * c + x * s_, z], 1) @ TH.T; d = (Rh @ V3(0, 0, 1)) @ want
            if best is None or d > best[0]: best = (d, r_)
        return card(NAIL * MX, face, best[1], want)[0]
    pin = pinch(); M.clip("hammer_build", .8, lambda t: (lambda k: T.pose(T.hand(k, hg, "r"), pin, (k["at"], item(k, "y"))))(track([(0, H1), (.05, H1), (.40, H0, "io"), (.52, H0), (.66, H1, "in"), (.80, H1)], t)), fps=60, events={"hit": .66})
    M.clip("build", .8, lambda t: T.pose(T.hand(track([(0, b1), (.05, b1), (.40, b0), (.52, b0), (.66, b1, "in"), (.80, b1)], t), mixg(op, ax, 1.), "r"), T.hand(sway(pl, t, .8, .0008), flat, "l")), fps=60, events={"hit": .66})
    # ---- поднять упавшего: обе руки взяли за куртку, два рывка на себя и передышка. Лежу: ладонь упёрта в землю, вторая рука сжата ----
    hold_ = mixg(op, ax, .75)
    def lift(t, sd):
        u = t / 1.6; tug = np.exp(-((u - .22) / .085) ** 2) + .8 * np.exp(-((u - .47) / .085) ** 2) - .25 * np.exp(-((u - .80) / .10) ** 2); lag = 1. if sd == "r" else .86; m = MX if sd == "l" else 1
        k = key((.098 - .010 * tug, -.115 + .052 * tug * lag, -.520 + .085 * tug * lag), (-.89, -.30, .33), (.45, -.60, .66), (.52, -.66, .54)); return T.hand({**k, "at": k["at"] * m, **{a: k[a] * m for a in ("thumb", "wrist", "elbow")}}, hold_, sd)
    M.clip("revive", 1.6, lambda t: T.pose(lift(t, "r"), lift(t, "l")), fps=60)
    dl = key((-.150, -.195, -.46), (.93, .20, -.31), (-.12, -.42, .90), (-.36, -.62, .70)); dr = key((.175, -.205, -.42), (-.80, .55, -.24), (.22, -.40, .89), (.40, -.60, .69))
    M.clip("down", 4, lambda t: T.pose(T.hand(sway(dr, t, 4, .0040, 1.2), fist, "r"), T.hand(sway(dl, t, 4, .0018), flat, "l")))
    # ---- вещи в одной руке ----
    def one(n_, k, r, dur=4., side="r", along="y", a=.0022, along_=False, g=None): g = g or grip(h, r, along_); M.clip(n_, dur, lambda t: (lambda q: T.pose(*((T.hand(q, g, side), None) if side == "r" else (None, T.hand(q, g, side))), (q["at"], item(q, along))))(sway(k, t, dur, a)))
    def swing(n_, ks, g, side="r", along="y", dur=.62, hit=.27, other=None): M.clip(n_, dur, lambda t: (lambda q: (lambda p, o: T.pose(*((p, o) if side == "r" else (o, p)), (q["at"], item(q, along))))(T.hand(q, g, side), other(t) if other else None))(track(ks, t)), fps=60, loop=False, events={"hit": hit})
    one("bandage_idle", key((.135, -.170, -.40), (-.25, .95, .18), (.45, -.30, .84), (.50, -.52, .69), (-.5, .1, -.85)), .0275); one("coal_idle", key((.150, -.170, -.42), (-.30, .92, .25), (.45, -.30, .84), (.50, -.52, .69), (-.35, .1, -.93)), .038); one("tin_idle", key((.150, -.170, -.42), (-.12, .97, .20), (.50, -.20, .84), (.52, -.50, .69), (-.35, .1, -.93)), .038); one("flare_idle", key((.215, -.130, -.50), (-.16, .93, -.32), (.30, -.30, .90), (.36, -.52, .77), (0, .3, -.95)), .0140)
    LN = key((-.215, -.040, -.60), (.97, -.06, -.22), (-.10, -.60, .79), (-.34, -.80, .50), (0, 1, 0)); gl = grip(h, .0045)
    def lamp(t):
        k = sway(LN, t, 5, .0030); w = 2 * np.pi * t / 5; q = qmul(qaxis((0, 0, 1), 2.2 * np.sin(w + .6)), qmul(qaxis((1, 0, 0), 1.6 * np.sin(2 * w)), qaxis((0, 1, 0), 18))); return T.pose(None, T.hand(k, gl, "l"), (k["at"], q))
    M.clip("lantern_idle", 5, lamp)
    CB = key((.225, -.215, -.46), (.10, .94, -.32), (.30, -.26, .92), (.36, -.46, .81), (-.35, .25, -.90)); cg = grip(h, .0120); one("crowbar_idle", CB, .0120); one("hammer_idle", H1, .0150)
    cu_ = key((.215, -.030, -.36), (.34, .80, .50), (.12, -.62, .77), (.30, -.80, .52), (-.25, .52, -.81)); ch_ = key((.075, -.165, -.52), (-.30, .36, -.88), (.42, -.78, .46), (.46, -.80, .38), (-.30, -.88, -.36)); swing("crowbar_attack", [(0, CB), (.15, cu_, "out"), (.27, ch_, "in"), (.37, ch_), (.62, CB)], cg)
    SW = key((.085, -.215, -.40), (-.12, .985, -.05), (.30, -.10, .95), (.36, -.42, .83), (-.10, 0, -.99)); sg = grip(h, .0160); one("saw_idle", SW, .0160); S2 = {**SW, "at": SW["at"] + V3(-.012, .010, -.150)}; swing("saw_chop", [(0, SW), (.27, S2), (.62, SW)], sg)
    # ---- распил на верстаке: взгляд вниз на 50°, полено от себя, пила поперёк; левая прижимает ближний конец. Полено рисует игра (art/hands.ts, Work) ----
    UP, FW, BL = V3(0, .640, .768), V3(0, .768, -.640), unit(V3(-.92, .30, -.25)); CUT = V3(0, -.010, -.700); LOG = CUT - FW * .06 - UP * .043
    pal = (dict(index=(6, 22, 14, -4), middle=(8, 24, 14, 0), ring=(8, 26, 15, 4), pinky=(8, 28, 16, 10), thumb=(4, -14, 0, 10, 10)), V3(0, -.03, -.07), V3(-1, 0, 0))
    def bench(t):
        e = lambda a, b, m="io": ease(float(np.clip((t - a) / (b - a), 0, 1)), m); n_ = np.clip((t - .24) / .94, 0, 1); st = -.10 * np.cos(4 * np.pi * n_); sink = .082 * n_; out_ = e(1.20, 1.44, "in")
        r = key(CUT - BL * (.28 - st) + UP * (.108 - sink) + V3(.10, -.46, .06) * (1 - e(.06, .24, "out") + out_), UP, (.84, -.30, .33), (.74, -.42, .52), BL)
        l = key((LOG - FW * .125 + UP * .034) * MX + V3(.08, -.40, .10) * (1 - e(0, .18, "out") + out_), (-1, 0, 0), (.08, -.768, .640), (.34, -.74, .58)); l = {**l, "at": l["at"] * MX, **{a: l[a] * MX for a in ("thumb", "wrist", "elbow")}}
        return T.pose(T.hand(r, sg, "r"), T.hand(l, pal, "l"), (r["at"], item(r, "y")))
    M.clip("saw_build", 1.45, bench, fps=60, loop=False, events={"hit": 1.18})
    # кулак и удар фонарём: левая при ударе прикрывает
    ff = mixg(op, ax, 1.); j0 = key((.150, -.235, -.36), (-.62, .74, -.26), (.24, -.46, .86), (.34, -.62, .70)); j1 = key((.030, -.055, -.60), (-.90, .42, -.10), (.14, -.50, .85), (.28, -.74, .61)); gd = key((-.155, -.215, -.40), (.50, .84, -.22), (-.20, -.52, .83), (-.34, -.68, .65)); lo_ = key((-.24, -.52, -.30), (.50, .84, -.22), (-.20, -.52, .83), (-.34, -.66, .67))
    M.clip("attack", .62, lambda t: T.pose(T.hand(track([(0, low), (.14, j0, "out"), (.27, j1, "in"), (.33, j1), (.45, j0, "out"), (.62, low, "in")], t), ff, "r"), T.hand(track([(0, lo_), (.14, gd, "out"), (.45, gd), (.62, lo_, "in")], t), ff, "l")), fps=60, loop=False, events={"hit": .27})
    f1 = key((-.150, .030, -.38), (.10, .52, .85), (-.62, -.60, .50), (-.62, -.72, .30), (-.10, .85, -.52)); f2 = key((-.035, -.120, -.56), (.24, -.30, .92), (-.80, -.22, .55), (-.72, -.50, .48), (-.10, .95, .30)); swing("flashlight_attack", [(0, L0), (.15, f1, "out"), (.27, f2, "in"), (.36, f2), (.62, L0)], fl, "l", "z")
    print("наибольший сгиб запястья во всех клипах:", round(T.worst, 1)); assert T.worst <= 25.; J = lambda k: {a: [round(float(x), 4) for x in b] for a, b in k.items()}; M.extras = {"grips": {"flashlight": J(L0), "axe_one": J(A0), "axe": {k: J({k: A2[k]})[k] for k in ("at", "thumb", "up")}, "regulator": {**J(R0), "radius": .017}}, "fov": 50}
