"""Клипы Контролера. Все замкнуты: actor.ts крутит их по кругу. Шаг 1,4 м за цикл — ровно расстояние между спинками, поэтому руки в игре попадают на спинки, если фаза клипа равна (z спинки − z) / 1,4."""
from kontroler.poses import *
STRIDE, PACE = 1.4, 1.4 / 1.5; TAU = 2 * np.pi; ez = lambda x: (lambda t: t * t * (3 - 2 * t))(float(np.clip(x, 0, 1)))
def hump(t, a, b, c, d): return ez((t - a) / (b - a)) * (1 - ez((t - c) / (d - c)))
def drum(t, k=1.): return {g: tuple(np.array(v) * (1 - k * .55 * max(0, np.sin(TAU * t - i * .9)) ** 3)) for i, (g, v) in enumerate((("index", (18, 40, 30)), ("middle", (26, 46, 30)), ("ring", (34, 50, 32)), ("pinky", (26, 44, 30))))}
def rest_hands(R, p, t=0., lz=.52, rz=.44, k=1., clack=0.):
    """Левая на спинке, правая с компостером чуть ниже груди."""
    hand(R, p, "l", (.37, 1.29, lz), (.08, -.5, 1), (0, -1, -.4), (1, .3, -.6)); curl(R, p, "l", drum(t, k), 6, thumb=(10, 10, 8)); hand(R, p, "r", (-.25, 1.18, rz), (.12, -.25, 1), (1, .1, 0), (-1, -.2, -.6)); return hold_punch(R, p, clack)
def drop_l(R, p):
    """Левая опущена за сумку. На спинке она в half и attack висела бы в 25 см от глаз сидящего: там игра отодвигает его от камеры на 0,4 м."""
    hand(R, p, "l", (.33, 1.08, -.06), (.03, -1, .22), (-1, 0, .1), (1, .1, -.8)); curl(R, p, "l", RELAX, 4, thumb=(10, 8, 6)); return p
def gait(u):
    """Стопы за шаг u: где стоят по z и насколько подняты."""
    ft = []; lift = []
    for o in (0., .5):
        w = (u + o) % 1; D = .62
        if w < D: ft.append(.42 - w * STRIDE); lift.append((0., 0.))
        else: s = (w - D) / (1 - D); ft.append(.42 - D * STRIDE + D * STRIDE * ez(s)); lift.append((.055 * np.sin(np.pi * s), 22 * np.sin(np.pi * s) * (1 - s) - 10 * s * np.sin(np.pi * s)))
    return ft, lift
def walk(R, stoop=0., look=0.):
    """stoop — пригнулся под притолоку; look — лицо к сидящему: +1 слева от него, -1 справа."""
    T = STRIDE / PACE
    def f(t):
        u = (t / T) % 1; ft, lift = gait(u)
        sway = .022 * np.sin(TAU * (u - .06)); p = body(R, drop=.13 + .012 * np.cos(2 * TAU * u) + .24 * stoop, side=sway, lean=14 + 30 * stoop + 8 * abs(look))
        for s, x, z, (up, pi) in zip("lr", (.10, -.10), ft, lift): foot(R, p, s, x, z, 6 if s == "l" else -6, up, pi)
        cloak(R, p); face(R, p, (-.06 + .9 * look, -.40 - .35 * abs(look), 1 - .45 * abs(look)), (52 + 2 * np.sin(TAU * u)) * (1 - .4 * stoop) * (1 - .35 * abs(look)) * (-1 if look > 0 else 1), .45)
        def reach(u0, z0, d):           # рука: держит спинку, потом переносится на следующую
            w = (u - u0) % 1
            if w < d: return z0 - w * STRIDE, 0.
            s = (w - d) / (1 - d); return z0 - d * STRIDE + d * STRIDE * ez(s), np.sin(np.pi * s)
        zl, hl = reach(0, .72, .46); zr, hr = reach(.25, .48, .46)
        hand(R, p, "l", (.37 + .02 * hl, 1.29 + .10 * hl, zl), (.06, -.5 + .3 * hl, 1), (0, -1, -.4), (1, .3, -.6)); curl(R, p, "l", {g: tuple(np.array(v) * (1 - .55 * hl)) for g, v in drum(u * 2, .5).items()}, 6 + 6 * hl, thumb=(10, 10, 8))
        hand(R, p, "r", (-.35 + .06 * hr, 1.31 + .07 * hr, zr), (.12, -.2, 1), (.8, -.6, 0), (-1, .1, -.6)); return hold_punch(R, p)
    return f
def idle(R):
    """Стоит, а голова за 6 секунд перекладывается с одного плеча на другое. Потом так же обратно, чтобы клип замкнулся."""
    def f(t):
        w = t / 6 if t < 6 else 2 - t / 6; k = ez((w - .08) / .84); a = 52 * np.cos(np.pi * k); up = np.sin(np.pi * k); p = body(R, drop=.20 * up, lean=9 + 5 * up); face(R, p, (-.10 + .20 * k, -.42 - .06 * up, 1), a, .5); return rest_hands(R, p, t / 3, k=hump(t % 6, 2, 2.4, 4.4, 5))
    return f
HIT = .7
def special(R):
    """Клац: подаёт компостер вперёд, рычаг щёлкает на кадре HIT."""
    def f(t):
        k = hump(t, .05, .5, .92, 1.38); c = 0. if t < HIT - .08 else (t - HIT + .08) / .08 if t < HIT else max(0., 1 - (t - HIT) / .22); p = body(R, lean=9 + 3 * k); face(R, p, (-.10, -.42, 1), 52 + 4 * c); rest_hands(R, p, 0, k=0); hand(R, p, "r", (-.25 + .10 * k, 1.18 + .14 * k, .44 + .20 * k), (.12 + .1 * k, -.25 + .2 * k, 1), (1, .1, 0), (-1, -.2, -.6)); return hold_punch(R, p, c)
    return f
def peek(R):
    """Складывается к сидящему прямо перед собой: лицо на высоте 1,2 м, полметра от твоего."""
    def f(t):
        k = hump(t, .2, 2.4, 5.2, 7.); tw = np.sin(TAU * t / 3.5) * k; p = body(R, drop=.10 + .30 * k, lean=9 + 52 * k); face(R, p, (-.10 + .10 * k + .08 * tw, -.42 + .34 * k, 1), 52 - 22 * k + 6 * tw); return rest_hands(R, p, t / 3, lz=.52 + .06 * k, rz=.44 + .1 * k, k=k)
    return f
def point(R):
    def f(t):
        k = hump(t, .3, 1.9, 4., 5.6); p = body(R, lean=9); face(R, p, (-.10, -.42, 1), 52 + 5 * k); rest_hands(R, p, 0, k=0); A = np.array([.37, 1.29, .52]); B_ = np.array([.24, 1.62, .98]); hand(R, p, "l", A + (B_ - A) * k, (.08 - .1 * k, -.5 + .42 * k, 1), (0, -1, -.4 * (1 - k)), (1, -.2 * k + .3, -.6)); b = drum(0, 0); e = {"index": (4, 6, 4), "middle": (62, 80, 40), "ring": (70, 84, 44), "pinky": (72, 84, 44)}; return curl(R, p, "l", {g: tuple(np.array(b[g]) * (1 - k) + np.array(e[g]) * k) for g in b}, 6 * (1 - k), thumb=(10 + 14 * k, 10, 8))
    return f
def attack(R):
    """Из позы stare: рука с компостером взлетает и на 0,4 с падает на билет. Один обычный удар, потом обратно в stare. Оборвать до удара можно в любой момент: тело и голова до 0,28 с почти не двигаются."""
    def f(t):
        u = ez(t / .26) * (1 - ez((t - .28) / .12)); d = ez((t - .28) / .12) ** 1.5 * (1 - ez((t - .62) / .7)); c = hump(t, .34, .4, .5, .62); p = body(R, drop=.05 + .05 * d, lean=16 + 14 * d); face(R, p, (.04 * d, -.58, 1), 64 - 6 * d); drop_l(R, p); hand(R, p, "r", np.array([-.25, 1.18, .44]) + np.array([-.05, .55, .02]) * u + np.array([.10, .08, .46]) * d, (.12, -.25 + 1. * u - .2 * d, 1), (1, .1, 0), (-1, -.2 - .5 * u, -.6)); return hold_punch(R, p, c)
    return f
def stare(R):
    """Щелчки смолкли, голова рывком повернулась к герою и замерла. Замирает весь: ни дыхания, ни пальцев."""
    def f(t):
        k = ez((t - .02) / .16); o = 5 * np.exp(-max(0, t - .18) * 16) * np.sin(max(0, t - .18) * 40); p = body(R, drop=.05 * k, lean=9 + 7 * k); face(R, p, (-.10 + .10 * k, -.42 - .16 * k, 1), 52 + (12 + o) * k); return rest_hands(R, p, 0, k=0)
    return f
def half(R):
    """Замахнулся щёлкнуть и не щёлкнул: компостер поднят к самому козырьку, рычаг идёт, дрожит на половине и отпускает."""
    def f(t):
        k = hump(t, .02, .42, 1.15, 1.6); c = .55 * hump(t, .42, .62, .98, 1.15) + .07 * np.sin(t * 74) * hump(t, .55, .65, .95, 1.05); p = body(R, lean=9 + 2 * k); face(R, p, (-.10 - .12 * k, -.42, 1), 52 - 16 * k); drop_l(R, p); hand(R, p, "r", (-.25 + .03 * k, 1.18 + .52 * k, .44 + .08 * k), (.12, -.25 + .75 * k, 1), (1, .1, 0), (-1, -.2 - .5 * k, -.6)); return hold_punch(R, p, c)
    return f
def door_(R):
    def f(t): return door(R, t, .8 * np.sin(TAU * t / 5))
    return f
# ---- комната: рука поперёк прохода, фуражка снята, отошёл ----
RELAX = {"index": (16, 24, 14), "middle": (20, 28, 16), "ring": (24, 32, 18), "pinky": (26, 34, 20)}; HOLD = {"index": (34, 40, 24), "middle": (38, 44, 26), "ring": (42, 46, 28), "pinky": (44, 46, 28)}
mix = lambda a, b, k: np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k
def low_r(R, p, k=1.):
    """Правая с компостером опущена вдоль полы."""
    hand(R, p, "r", mix((-.25, 1.18, .44), (-.33, 1.10, .16), k), mix((.12, -.25, 1), (.05, -1, .35), k), (1, .1, 0), (-1, -.2, -.6)); return hold_punch(R, p)
def bar(R):
    """Рука поперёк прохода на высоте груди, ладонью к идущему. Почти не дышит, пальцы иногда перебирают."""
    def f(t):
        b = np.sin(TAU * t / 6); p = body(R, drop=.06 + .006 * b, lean=11 + .8 * b); face(R, p, (.05, -.46, 1), 46 + 2 * b); hand(R, p, "l", (.84, 1.40 + .004 * b, .30), (1, -.06, .12), (0, -.35, 1), (.1, -1, -.3)); curl(R, p, "l", {g: tuple(np.array(v) * (1 - .5 * max(0, np.sin(TAU * t / 3 - i * .8)) ** 4)) for i, (g, v) in enumerate(RELAX.items())}, 4, thumb=(10, 8, 6)); return low_r(R, p)
    return f
GO, OFF_, DOWN = 1.1, 1.35, 2.7
def bowed(R, k, b=0.):
    """k — насколько выпрямил голову и опустил взгляд после фуражки."""
    p = body(R, drop=.06 + .05 * k, lean=11 + 5 * k + .8 * b); face(R, p, (.05 * (1 - k), -.46 - .10 * k, 1), 46 - 36 * k + b); return p
def grip(R, p):
    """Запястье и кисть у козырька сбоку, пока фуражка на голове; возвращает и саму фуражку относительно кисти."""
    q, o = R.fk(p)["cap"]; h = R.fk(p)["head"][0]; V = lambda *v: qrot(h, np.array(v, float)); return o + V(.17, .02, .13), V(-.75, .15, -.45), V(-.3, -.55, -.7)
def cap_(R):
    """Рука уходит с прохода, берёт фуражку за козырёк и опускает её к груди. Последний кадр — первый кадр bare."""
    p0 = bowed(R, 0.); a0, f0, n0 = grip(R, p0); hand(R, p0, "l", a0, f0, n0, (1, -.4, .1)); W = R.fk(p0); hq, ho = W["hand_l"]; cq, co = W["cap"]; RQ, RO = qmul(qinv(hq), cq), qrot(qinv(hq), co - ho); A, FA_, NA = np.array([.84, 1.40, .30]), np.array([1, -.06, .12]), np.array([0, -.35, 1]); C_, FC, NC = np.array([.20, 1.34, .42]), np.array([-.80, -.25, .35]), np.array([-.25, -.3, -1])
    def f(t, b=0.):
        k = ez((t - OFF_) / (DOWN - OFF_ + .3)); g = ez(t / GO); d = ez((t - OFF_) / (DOWN - OFF_)); p = bowed(R, k, b); arc = np.sin(np.pi * d); v = lambda a, m, c: mix(mix(a, m, g), mix(m, c, g), g); at = mix(v(A, (.62, 1.72, .62), a0), C_, d) + np.array([.10, .06, .20]) * arc
        hand(R, p, "l", at, mix(v(FA_, (.25, 1., .45), f0), FC, d), mix(v(NA, (-1., .1, .35), n0), NC, d), mix((.1, -1, -.3), (1, -.5, -.1), g)); c = ez((t - GO + .15) / .3); curl(R, p, "l", {i: tuple(mix(RELAX[i], HOLD[i], c)) for i in RELAX}, 4, thumb=(10 + 14 * c, 8, 6)); low_r(R, p)
        if t >= OFF_ - .05: q, o = R.fk(p)["hand_l"]; place(R, p, "cap", qmul(q, RQ), o + qrot(q, RO))
        return bald(R, p) if t >= OFF_ - .05 else p
    return f
CAP = 3.2
def bare(R):
    g = cap_(R); return lambda t: g(CAP, np.sin(TAU * t / 6))
def aside(R):
    """Посторонился: вес на дальней ноге, корпус повёрнут боком к проходу, фуражка у груди, голова опущена."""
    g = cap_(R)
    def f(t):
        b = np.sin(TAU * t / 6); p = g(CAP, b); q = body(R, drop=.09, lean=13 + .8 * b, side=-.05, feet=((.08, .02), (-.16, -.06))); face(R, q, (.30, -.62, 1), -8 + b); hand(R, q, "l", (.17, 1.36 + .004 * b, .40), (-.80, -.25, .35), (-.25, -.3, -1), (1, -.5, -.1))
        for n in p:
            if n.split("_")[0] in ("index", "middle", "ring", "pinky", "thumb") and n.endswith("_l"): q[n] = p[n]
        low_r(R, q); W = R.fk(p); hq, ho = W["hand_l"]; cq, co = W["cap"]; w, o = R.fk(q)["hand_l"]; place(R, q, "cap", qmul(w, qmul(qinv(hq), cq)), o + qrot(w, qrot(qinv(hq), co - ho))); return bald(R, q)
    return f
SKIRT = (.02, .1, .4, .4, 4, .12); FEET = .07
def aside_walk(R):
    """Отходит от двери: шаг как в walk, рук на спинки не кладёт, голова опущена, фуражка у груди, как в aside. Сервер ведёт его 1,28 м/с, движок ускоряет клип в 1,37 раза."""
    g = cap_(R); p = g(CAP); W = R.fk(p); hq, ho = W["hand_l"]; cq, co = W["cap"]; T = STRIDE / PACE; fin = {n: p[n] for n in p if n.split("_")[0] in ("index", "middle", "ring", "pinky", "thumb") and n.endswith("_l")}
    def f(t):
        u = (t / T) % 1; ft, lift = gait(u); bob = np.cos(2 * TAU * u); q = body(R, drop=.13 + .012 * bob, side=.022 * np.sin(TAU * (u - .06)), lean=16)
        for s, x, z, (up, pi) in zip("lr", (FEET, -FEET), ft, lift): foot(R, q, s, x, z, 6 if s == "l" else -6, up, pi)
        cloak(R, q, *SKIRT); face(R, q, (.05, -.60, 1), 8 + 2 * np.sin(TAU * u)); hand(R, q, "l", (.17, 1.36 - .006 * bob, .40), (-.80, -.25, .35), (-.25, -.3, -1), (1, -.5, -.1)); q.update(fin)
        sw = np.sin(TAU * (u - .25)); hand(R, q, "r", (-.33, 1.09 - .01 * bob, .12 + .07 * sw), (.05, -1, .35 + .15 * sw), (1, .1, 0), (-1, -.2, -.6)); hold_punch(R, q)
        w, o = R.fk(q)["hand_l"]; place(R, q, "cap", qmul(w, qmul(qinv(hq), cq)), o + qrot(w, qrot(qinv(hq), co - ho))); return bald(R, q)
    return f
T_ = STRIDE / PACE; STEP = {"step": [0., T_ / 2], "grab": [0., round(.25 * T_, 3)]}
CLIPS = {"idle": (12., idle, {}, 1), "walk": (T_, walk, STEP, 1), "leave": (T_, lambda R: walk(R, 1.), STEP, 1), "pass": (T_, lambda R: walk(R, 0., 1.), STEP, 1), "pass_r": (T_, lambda R: walk(R, 0., -1.), STEP, 1), "door": (5., door_, {}, 1), "stare": (1.6, stare, {"turn": .18}, 0), "special": (1.4, special, {"hit": HIT}, 0), "half": (1.6, half, {"stop": .62}, 0), "attack": (1.4, attack, {"hit": .4}, 0), "peek": (7., peek, {}, 0), "point": (6., point, {}, 0), "bar": (6., bar, {}, 1), "cap": (CAP, cap_, {"off": OFF_}, 0), "bare": (6., bare, {}, 1), "aside": (6., aside, {}, 1), "aside_walk": (T_, aside_walk, {"step": STEP["step"]}, 1)}
def tuck(R, p):
    """Темя под фуражкой не нужно: лежит боком глубоко в груди (в покое оно длиннее, чем грудь толщиной, и протыкало сукно). Место выбрано по inside.py: ближе 30 мм к сукну не подходит ни в одном клипе."""
    if "scalp" not in p: o = R.pos["scalp"]; q = R_(0, 90, 0); p["scalp"] = q; p.move["scalp"] = np.array([0, 1.74, .04]) - o - qrot(q, np.array([0, 1.942, .052]) - o)
    return p
def add(M):
    from kontroler.hi import delt
    for n, (d, fn, ev, lp) in CLIPS.items(): M.clip(n, d, (lambda f: lambda t: delt(M.rig, tuck(M.rig, f(t))))(fn(M.rig)), events=ev, loop=bool(lp))
