"""Позы Віри. Сидит на стуле chair5 (ноль модели — пол под тазом, лицом в +Z, сиденье 0,45), перед ней пульт: край столешницы z = 0,34, верх 0,78. Точки в долях роста 1,75, кроме стула и стола."""
import numpy as np
from kit.anim import *; from people import moves; from vira import mocap
SEAT, TOP, EDGE = .45, .78, .34
def fr(f, n): return mocap.frame(f, n)
def breathe(p, b, k=1.): return p.add("spine", -.4 * b * k).add("chest", 1.0 * b * k).add("clavicle_l", 0, 0, .8 * b * k).add("clavicle_r", 0, 0, -.8 * b * k)
def untwist(r, p, k=.55, sides="lr"):
    """Поворот кисти вдоль предплечья: половину берёт предплечье, иначе рукав и запястье скручены фантиком."""
    W = r.fk(p)
    for s in sides:
        a = W[f"hand_{s}"][1] - W[f"forearm_{s}"][1]; a = a / np.linalg.norm(a); qh, qf = W[f"hand_{s}"][0], W[f"forearm_{s}"][0]; d = qmul(qh, qinv(qf)); t = np.degrees(2 * np.arctan2(d[:3] @ a, d[3])); t = (t + 180) % 360 - 180; q = qmul(qaxis(a, t * k), qf); p[f"forearm_{s}"] = qmul(qinv(W[f"upperarm_{s}"][0]), q); p[f"hand_{s}"] = qmul(qinv(q), qh); r.twist = {**getattr(r, "twist", {}), s: t}
    return p
def done(f):
    from functools import wraps
    return wraps(f)(lambda r, *a, **k: untwist(r, f(r, *a, **k)))
def fingers(r, p, l="rest", rr="rest"):
    q = mocap.hands(r, Pose(), l, rr)
    for s in "lr":
        for b in ("fingers", "grip", "thumb"): p[f"{b}_{s}"] = q[f"{b}_{s}"]
    return p
@done
def stand(r, b=0., sway=0.):
    """Стоит чуть ссутулившись, вес на левой ноге, кисти сложены перед собой: одна держит другую."""
    k = r.k; p = Pose(); p.move["hips"] = np.array([.010 + .006 * sway, -.0035, .010]); p.add("hips", 0, 2, -.8 - .3 * sway).add("spine", 3.5, -1, 1.2).add("chest", 5, -1, .4); breathe(p, b)
    for s, x, z, yw in (("l", .080, .000, 9), ("r", -.095, .018, -12)): moves.plant(r, p, s, (x * k, 0, z * k), yaw=yw, pole=(.14 if s == "l" else -.16, 0, 1))
    y = .955 + .004 * b; moves.palm(r, p, "l", (.112 * k, y * k, .205 * k), (-.80, -.42, .42), (-.30, -.25, -1), (.9, -.5, -.45)); moves.palm(r, p, "r", (-.104 * k, (y + .012) * k, .232 * k), (.86, -.36, .30), (.25, -.25, -1), (-.9, -.5, -.45)); fingers(r, p, "soft", "hold"); return moves.look(r, p, (.03, -.05, 1), neck=.4, up=(.03, 1, 0))
def base(r, b=0., lean=0., tw=0.):
    """Сидит, поясница мягкая, плечи вперёд: сидит здесь очень давно."""
    k = r.k; p = Pose(); p.move["hips"] = np.array([0, SEAT + .096 * k - r.pos["thigh_l"][1], .0]); p.add("hips", -11 + lean * .4, 0, 0).add("spine", 11 + lean * .4, tw * .4).add("chest", 11 + lean * .5, tw * .6); breathe(p, b)
    moves.plant(r, p, "l", (.105 * k, 0, .385 * k), yaw=10, pole=(.20, .7, 1)); moves.plant(r, p, "r", (-.110 * k, 0, .300 * k), yaw=-9, pole=(-.18, .7, 1)); return p
def table(r, p, s, x, z, dirn, lift=.030, n=(0, -1, 0)):
    """Кисть лежит на столешнице, запястье над самым краем."""
    k = 1 if s == "l" else -1; moves.palm(r, p, s, (x, TOP + lift, z), dirn, n, (k * .9, -.55, -.35)); return p
@done
def sit(r, b=0.):
    p = base(r, b, 5.); table(r, p, "l", .150, EDGE + .055, (-.72, -.10, .66)); table(r, p, "r", -.120, EDGE + .045, (.80, -.06, .52), .046); fingers(r, p, "soft", "soft"); return moves.look(r, p, (.05, -.10 + .01 * b, 1), neck=.45, up=(.03, 1, 0))
def tube(r, p, W=None):
    """Куда поставить кисть, чтобы динамик трубки лёг на ухо, а микрофон — к углу рта. -> точка запястья, пальцы, ладонь (мир)."""
    k = r.k; W = W or r.fk(p); q, o = W["head"]; M = lambda v: o + qrot(q, np.asarray(v, float) - r.pos["head"]); ear = M(r.ear); mic = M(r.mouth); out = qrot(q, (-1., .0, .10)); y = ear - mic; y = y / np.linalg.norm(y); z = out - (out @ y) * y; z /= np.linalg.norm(z); x = np.cross(y, z); c = ear - y * .106 + z * (.045 + .004); f = r.pos["fingers_r"] - r.pos["hand_r"]; L = np.linalg.norm(f); return c - x * L * .92 - (-z) * .030, x, -z
@done
def phone(r, b=0.):
    p = base(r, b, 7., -4.); table(r, p, "l", .165, EDGE + .060, (-.86, -.08, .45)); moves.look(r, p, (.04, -.06 + .012 * b, 1), neck=.45, up=(-.10, 1, 0)); at, d, n = tube(r, p); fingers(r, p, "soft", (50, 60, 26)); moves.palm(r, p, "r", at, d, n, (-.75, -1, .25)); return p
@done
def hold(r, b=0., far=0.):
    """Держит половину билета двумя руками у груди. far 1 — руки опустились, смотрит на чашку поверх билета."""
    k = r.k; p = stand.__wrapped__(r, b); y = 1.135 - .105 * far + .004 * b; z = .285 - .02 * far; moves.palm(r, p, "r", (-.085 * k, y * k, z * k), (.62, .42, .55), (.55, .15, -.80), (-.9, -.9, -.2)); moves.palm(r, p, "l", (.122 * k, (y - .020) * k, z * k), (-.70, .30, .52), (-.50, .30, -.70), (.9, -.9, -.2)); fingers(r, p, "soft", (32, 40, 26)); return moves.look(r, p, (-.03 * (1 - far), -.86 * (1 - far) - .25 * far, 1), neck=.45, up=(.02, 1, 0))
def face(h):
    """Точки уха и рта для трубки, в покое."""
    e = (h.eye["l"][0] + h.eye["r"][0]) / 2; side = h.v[(np.abs(h.v[:, 1] - e[1] + .022) < .012) & (np.abs(h.v[:, 2] - e[2] + .088) < .02) & (h.W["head"] > .5)]; h.rig.ear = np.array([side[:, 0].min() - .002, e[1] - .020, e[2] - .088]); h.rig.mouth = np.array([-.045, e[1] - .080, e[2] + .012]); return h.rig
