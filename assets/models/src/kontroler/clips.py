"""Клипы Контролера. Все замкнуты: actor.ts крутит их по кругу. Шаг 1,4 м за цикл — ровно расстояние между спинками, поэтому руки в игре попадают на спинки, если фаза клипа равна (z спинки − z) / 1,4."""
from kontroler.poses import *
STRIDE, PACE = 1.4, .55; TAU = 2 * np.pi; ez = lambda x: (lambda t: t * t * (3 - 2 * t))(float(np.clip(x, 0, 1)))
def hump(t, a, b, c, d): return ez((t - a) / (b - a)) * (1 - ez((t - c) / (d - c)))
def drum(t, k=1.): return {g: tuple(np.array(v) * (1 - k * .55 * max(0, np.sin(TAU * t - i * .9)) ** 3)) for i, (g, v) in enumerate((("index", (18, 40, 30)), ("middle", (26, 46, 30)), ("ring", (34, 50, 32)), ("pinky", (26, 44, 30))))}
def rest_hands(R, p, t=0., lz=.52, rz=.44, k=1., clack=0.):
    """Левая на спинке, правая с компостером чуть ниже груди."""
    hand(R, p, "l", (.37, 1.29, lz), (.08, -.5, 1), (0, -1, -.4), (1, .3, -.6)); curl(R, p, "l", drum(t, k), 6, thumb=(10, 10, 8)); hand(R, p, "r", (-.25, 1.18, rz), (.12, -.25, 1), (1, .1, 0), (-1, -.2, -.6)); return hold_punch(R, p, clack)
def idle(R):
    def f(t):
        b = np.sin(TAU * t / 6); p = face(R, body(R, lean=9 + .5 * b), (-.10 + .10 * np.sin(TAU * t / 12), -.42, 1), 52 + 1.5 * b); return rest_hands(R, p, t / 3, k=hump(t % 6, 2, 2.4, 4.4, 5))
    return f
def walk(R):
    T = STRIDE / PACE
    def f(t):
        u = (t / T) % 1; ft = []; lift = []
        for o in (0., .5):
            w = (u + o) % 1; D = .62
            if w < D: ft.append(.42 - w * STRIDE); lift.append((0., 0.))
            else: s = (w - D) / (1 - D); ft.append(.42 - D * STRIDE + D * STRIDE * ez(s)); lift.append((.055 * np.sin(np.pi * s), 22 * np.sin(np.pi * s) * (1 - s) - 10 * s * np.sin(np.pi * s)))
        sway = .022 * np.sin(TAU * (u - .06)); p = body(R, drop=.13 + .012 * np.cos(2 * TAU * u), side=sway, lean=11)
        for s, x, z, (up, pi) in zip("lr", (.10, -.10), ft, lift): foot(R, p, s, x, z, 6 if s == "l" else -6, up, pi)
        cloak(R, p); face(R, p, (-.06, -.40, 1), 52 + 2 * np.sin(TAU * u))
        def reach(u0, z0, d):           # рука: держит спинку, потом переносится на следующую
            w = (u - u0) % 1
            if w < d: return z0 - w * STRIDE, 0.
            s = (w - d) / (1 - d); return z0 - d * STRIDE + d * STRIDE * ez(s), np.sin(np.pi * s)
        zl, hl = reach(0, .88, .46); zr, hr = reach(.25, .62, .46)
        hand(R, p, "l", (.37 + .02 * hl, 1.29 + .10 * hl, zl), (.06, -.5 + .3 * hl, 1), (0, -1, -.4), (1, .3, -.6)); curl(R, p, "l", {g: tuple(np.array(v) * (1 - .55 * hl)) for g, v in drum(u * 2, .5).items()}, 6 + 6 * hl, thumb=(10, 10, 8))
        hand(R, p, "r", (-.35 + .06 * hr, 1.31 + .07 * hr, zr), (.12, -.2, 1), (.8, -.6, 0), (-1, .1, -.6)); return hold_punch(R, p)
    return f
def stare(R):
    """Голова выпрямляется вопреки потолку: сначала замирает, потом медленно находит тебя."""
    def f(t):
        k = hump(t, .8, 3.6, 7.2, 8.); p = body(R, drop=.10 + .14 * k, lean=9 + 9 * k); face(R, p, (-.10 + .10 * k, -.42 - .10 * k, 1), 52 + 26 * k, .45 + .1 * k); return rest_hands(R, p, t / 4, k=1 - k)
    return f
HIT = .62
def special(R):
    """Клац: подаёт компостер вперёд, рычаг щёлкает на кадре HIT."""
    def f(t):
        k = hump(t, .05, .5, 1.1, 1.75); c = 0. if t < HIT - .08 else (t - HIT + .08) / .08 if t < HIT else max(0., 1 - (t - HIT) / .22); p = body(R, lean=9 + 3 * k); face(R, p, (-.10, -.42, 1), 52 + 4 * c); rest_hands(R, p, 0, k=0); hand(R, p, "r", (-.25 + .10 * k, 1.18 + .14 * k, .44 + .20 * k), (.12 + .1 * k, -.25 + .2 * k, 1), (1, .1, 0), (-1, -.2, -.6)); return hold_punch(R, p, c)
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
CLIPS = {"idle": (12., idle, {}), "walk": (STRIDE / PACE, walk, {"step": [0., STRIDE / PACE / 2], "grab": [0., round(.25 * STRIDE / PACE, 3)]}), "stare": (8., stare, {}), "special": (1.8, special, {"hit": HIT}), "peek": (7., peek, {}), "point": (6., point, {})}
def add(M):
    for n, (d, fn, ev) in CLIPS.items(): M.clip(n, d, fn(M.rig), events=ev)
