"""Позы на скамье вагона. Ноль — пол под тазом, лицом в +Z; сиденье 0,42, спинка у z=-0,16, окно слева (+X)."""
import numpy as np
from kit.anim import *; from people import moves
SEAT, BACK = .42, -.16
def seated(r, slump=0., lean=0., breath=0., butt=.092):
    k = r.k; p = Pose(); p.move["hips"] = np.array([lean * .05, SEAT + butt * k - r.pos["thigh_l"][1], .0]); p.add("hips", -15 - 5 * slump, 0, -lean * 3).add("spine", 9 + 5 * slump - breath * .4, 0, -lean * 5).add("chest", 9 + 6 * slump + breath * .9, 0, -lean * 7); return p
def feet(r, p, l=(.13, .40), rr=(-.12, .34), yl=12, yr=-7):
    k = r.k; moves.plant(r, p, "l", (l[0] * k, 0, l[1] * k), yaw=yl, pole=(.22, .7, 1)); moves.plant(r, p, "r", (rr[0] * k, 0, rr[1] * k), yaw=yr, pole=(-.16, .7, 1)); return p
def lap(r, p):
    """Кисти сложены на бёдрах, правая поверх левой."""
    k = r.k; moves.palm(r, p, "l", (.115 * k, .615 * k, .235 * k), (-.86, -.18, .42), (-.1, -1, -.15), (.9, -.35, -.45)); moves.palm(r, p, "r", (-.105 * k, .640 * k, .225 * k), (.88, -.12, .42), (.05, -1, -.2), (-.9, -.35, -.45)); p.add("fingers_l", 0, 0, 0); return p
def sleep(r, t=0.):
    b = np.sin(2 * np.pi * t / 4.6); p = feet(r, seated(r, 1., 1., b)); lap(r, p); moves.look(r, p, (.30, -.42 + .012 * b, 1), neck=.45, up=(.42, 1, .05)); return p
def awake(r, t=0.):
    b = np.sin(2 * np.pi * t / 3.8); p = feet(r, seated(r, .25, .1, b)); lap(r, p); moves.look(r, p, (.04, .03 + .01 * b, 1), neck=.4, up=(.05, 1, 0)); return p
