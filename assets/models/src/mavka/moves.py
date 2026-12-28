"""Клипы Мавки. Свой только beckon, остальные игра берёт из файла напарника."""
import numpy as np
from kit.anim import *; from people import moves as mv; from partner import glb, mocap
from mavka import read
def all(d, who): return {"beckon": beckon(d)}
TURN = 52.
def turn(r, p, deg):
    """Повернуть всю фигуру вокруг вертикали, лицо оставить как было: половину обратно берёт шея, половину голова."""
    Q = qaxis((0, 1, 0), deg); b = r.names[0]; W = r.fk(p); face = {n: W[n][0] for n in ("neck", "head")}; p.move[b] = qrot(Q, W[b][1]) - r.rest(b); p[b] = qmul(Q, p.get(b, ID))
    for n, k in (("neck", .5), ("head", 0.)): r.set_world(p, n, qmul(qaxis((0, 1, 0), deg * k), face[n]))
def beckon(d):
    """Зовёт левой рукой за собой, в правой фонарь (игра вешает вещь в hand_r). Тело — idle напарника, поэтому и дышит, и стоит она как он.
    Корпус повёрнут в другую сторону, чем в idle (там он смотрит градусов на 27 вбок): в обеих точках, где она зовёт, игрок стоит с этого бока, и спина к нему открыта. Лицо прямо.
    Один взмах — 3 с, по чистой синусоиде: человек в конце взмаха задержался бы, она нет."""
    r = d["rig"]; r.hint = {f"upperarm_{x}": np.array([0, 0, -1.]) for x in "lr"}; k = (r.pos["neck"][1] / 1.561); src = d.get("clips", d); fr = read.clip(src, "idle"); k0 = r.pos["hips"][1] / src["rig"].pos["hips"][1]; [p.move.__setitem__(b, np.asarray(x) * k0) for p in fr for b, x in list(p.move.items())]; n = len(fr) - 1; waves = max(1, round(n / 30 / 3.07)); out = []; mix = lambda a, b, u: np.asarray(a, float) * (1 - u) + np.asarray(b, float) * u
    for i, p in enumerate(fr):
        p = p.copy(); u = .5 - .5 * np.cos(2 * np.pi * waves * (i % n) / n); turn(r, p, TURN); W = r.fk(p); S = W["upperarm_l"][1]
        at = S + mix((.075, -.135, .425), (.020, -.010, .285), u) * k; dirn = mix((.12, .22, 1.), (-.28, 1., -.10), u); pal = mix((-.18, 1., -.25), (-.25, .05, -1.), u); mv.palm(r, p, "l", at, dirn, pal, (.75, -1., -.15))
        T = W["upperarm_r"][1]; q = T + np.array([-.045, -.300, .270]) * k; mv.palm(r, p, "r", q, (.10, -.10, 1.), (1., -.12, .05), (-.55, -.6, -.9))
        mocap.hands(r, p, tuple(mix((10, 14, 4), (44, 50, 18), u)), "fist"); out.append(p)
    out[-1] = out[0].copy(); return dict(dur=n / 30, fps=30, frames=out, loop=True, events={})
