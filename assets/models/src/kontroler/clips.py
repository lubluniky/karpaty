"""Клипы Контролера. Все замкнуты: actor.ts крутит их по кругу. Шаг 1,4 м за цикл — ровно расстояние между спинками, поэтому руки в игре попадают на спинки, если фаза клипа равна (z спинки − z) / 1,4."""
from kontroler.poses import *
STRIDE, PACE = 1.4, 1.4 / 1.5; TAU = 2 * np.pi; ez = lambda x: (lambda t: t * t * (3 - 2 * t))(float(np.clip(x, 0, 1)))
def hump(t, a, b, c, d): return ez((t - a) / (b - a)) * (1 - ez((t - c) / (d - c)))
def drum(t, k=1.): return {g: tuple(np.array(v) * (1 - k * .55 * max(0, np.sin(TAU * t - i * .9)) ** 3)) for i, (g, v) in enumerate((("index", (18, 40, 30)), ("middle", (26, 46, 30)), ("ring", (34, 50, 32)), ("pinky", (26, 44, 30))))}
def rest_hands(R, p, t=0., lz=.52, rz=.44, k=1., clack=0.):
    """Левая на спинке, правая с компостером чуть ниже груди."""
    hand(R, p, "l", (.37, 1.29, lz), (.08, -.5, 1), (0, -1, -.4), (1, .3, -.6)); curl(R, p, "l", drum(t, k), 6, thumb=(10, 10, 8)); hand(R, p, "r", (-.25, 1.18, rz), (.12, -.25, 1), (1, .1, 0), (-1, -.2, -.6)); return hold_punch(R, p, clack)
def walk(R, stoop=0., look=0.):
    """stoop — пригнулся под притолоку; look — лицо к сидящему: +1 слева от него, -1 справа."""
    T = STRIDE / PACE
    def f(t):
        u = (t / T) % 1; ft = []; lift = []
        for o in (0., .5):
            w = (u + o) % 1; D = .62
            if w < D: ft.append(.42 - w * STRIDE); lift.append((0., 0.))
            else: s = (w - D) / (1 - D); ft.append(.42 - D * STRIDE + D * STRIDE * ez(s)); lift.append((.055 * np.sin(np.pi * s), 22 * np.sin(np.pi * s) * (1 - s) - 10 * s * np.sin(np.pi * s)))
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
        u = ez(t / .26) * (1 - ez((t - .28) / .12)); d = ez((t - .28) / .12) ** 1.5 * (1 - ez((t - .62) / .7)); c = hump(t, .34, .4, .5, .62); p = body(R, drop=.05 + .05 * d, lean=16 + 14 * d); face(R, p, (.04 * d, -.58, 1), 64 - 6 * d); rest_hands(R, p, 0, k=0); hand(R, p, "r", np.array([-.25, 1.18, .44]) + np.array([-.05, .55, .02]) * u + np.array([.10, .08, .46]) * d, (.12, -.25 + 1. * u - .2 * d, 1), (1, .1, 0), (-1, -.2 - .5 * u, -.6)); return hold_punch(R, p, c)
    return f
def stare(R):
    """Щелчки смолкли, голова рывком повернулась к герою и замерла. Замирает весь: ни дыхания, ни пальцев."""
    def f(t):
        k = ez((t - .02) / .16); o = 5 * np.exp(-max(0, t - .18) * 16) * np.sin(max(0, t - .18) * 40); p = body(R, drop=.05 * k, lean=9 + 7 * k); face(R, p, (-.10 + .10 * k, -.42 - .16 * k, 1), 52 + (12 + o) * k); return rest_hands(R, p, 0, k=0)
    return f
def half(R):
    """Замахнулся щёлкнуть и не щёлкнул: компостер поднят к самому козырьку, рычаг идёт, дрожит на половине и отпускает."""
    def f(t):
        k = hump(t, .02, .42, 1.15, 1.6); c = .55 * hump(t, .42, .62, .98, 1.15) + .07 * np.sin(t * 74) * hump(t, .55, .65, .95, 1.05); p = body(R, lean=9 + 2 * k); face(R, p, (-.10 - .12 * k, -.42, 1), 52 - 16 * k); rest_hands(R, p, 0, k=0); hand(R, p, "r", (-.25 + .03 * k, 1.18 + .52 * k, .44 + .08 * k), (.12, -.25 + .75 * k, 1), (1, .1, 0), (-1, -.2 - .5 * k, -.6)); return hold_punch(R, p, c)
    return f
def door_(R):
    def f(t): return door(R, t, .8 * np.sin(TAU * t / 5))
    return f
T_ = STRIDE / PACE; STEP = {"step": [0., T_ / 2], "grab": [0., round(.25 * T_, 3)]}
CLIPS = {"idle": (12., idle, {}, 1), "walk": (T_, walk, STEP, 1), "leave": (T_, lambda R: walk(R, 1.), STEP, 1), "pass": (T_, lambda R: walk(R, 0., 1.), STEP, 1), "pass_r": (T_, lambda R: walk(R, 0., -1.), STEP, 1), "door": (5., door_, {}, 1), "stare": (1.6, stare, {"turn": .18}, 0), "special": (1.4, special, {"hit": HIT}, 0), "half": (1.6, half, {"stop": .62}, 0), "attack": (1.4, attack, {"hit": .4}, 0), "peek": (7., peek, {}, 0), "point": (6., point, {}, 0)}
def add(M):
    from kontroler.hi import delt
    for n, (d, fn, ev, lp) in CLIPS.items(): M.clip(n, d, (lambda f: lambda t: delt(M.rig, f(t)))(fn(M.rig)), events=ev, loop=bool(lp))
