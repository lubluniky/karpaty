"""Клипы Мавки. Свой только beckon, остальные игра берёт из файла напарника."""
import numpy as np
from kit.anim import *; from people import moves as mv; from partner import glb, mocap
from mavka import read
def all(d, who): return {"beckon": beckon(d)}
def beckon(d):
    """Зовёт левой рукой за собой, в правой фонарь (игра вешает вещь в hand_r). Тело — idle напарника, поэтому и дышит, и стоит она как он.
    Один взмах на весь круг, 3 с, по чистой синусоиде: человек в конце взмаха задержался бы, она нет."""
    r = d["rig"]; k = (r.pos["neck"][1] / 1.561); fr = read.clip(d, "idle"); n = len(fr) - 1; out = []; mix = lambda a, b, u: np.asarray(a, float) * (1 - u) + np.asarray(b, float) * u
    for i, p in enumerate(fr):
        p = p.copy(); u = .5 - .5 * np.cos(2 * np.pi * (i % n) / n); W = r.fk(p); S = W["upperarm_l"][1]
        at = S + mix((.075, -.135, .425), (.020, -.010, .285), u) * k; dirn = mix((.12, .22, 1.), (-.28, 1., -.10), u); pal = mix((-.18, 1., -.25), (-.25, .05, -1.), u); mv.palm(r, p, "l", at, dirn, pal, (.75, -1., -.15))
        T = W["upperarm_r"][1]; q = T + np.array([-.045, -.300, .270]) * k; mv.palm(r, p, "r", q, (.10, -.10, 1.), (1., -.12, .05), (-.55, -.6, -.9))
        mocap.hands(r, p, tuple(mix((10, 14, 4), (44, 50, 18), u)), "fist"); out.append(p)
    out[-1] = out[0].copy(); return dict(dur=n / 30, fps=30, frames=out, loop=True, events={})
