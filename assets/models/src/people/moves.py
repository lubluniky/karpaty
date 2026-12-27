"""Позы и клипы людей. Всё в долях роста 1,75: для другого роста rig.fit(pose, r.k)."""
import numpy as np
from kit.anim import *
from . import rig as _rig
def stand(r, width=.105, bend=0., drop=.012, lean=0.):
    """Спокойная стойка: стопы под тазом, руки вдоль тела."""
    p = Pose(); p.move["hips"] = np.array([0, -drop, 0]); p.add("hips", lean, 0, 0)
    for s, x in (("l", 1), ("r", -1)): plant(r, p, s, (x * width, 0, -.01), yaw=x * 7, pole=(x * .15, 0, 1))
    for s, x in (("l", 1), ("r", -1)): p.add(f"upperarm_{s}", 2, 0, -x * 13).add(f"forearm_{s}", -8, 0, -x * 8).add(f"hand_{s}", 0, 0, -x * 6).add(f"fingers_{s}", -14, 0, -x * 16)
    return p
def plant(r, p, s, at, yaw=0., pitch=0., pole=(0, 0, 1)):
    """Поставить стопу: at — точка пола под щиколоткой (y = высота подошвы), yaw — разворот носка, pitch+ носок вниз (пятка поднята)."""
    foot, toe = f"foot_{s}", f"toe_{s}"; x = 1 if s == "l" else -1; h = r.pos[foot][1]; out = np.degrees(np.arctan2(*(r.pos[toe] - r.pos[foot])[[0, 2]])); q = qmul(R(0, yaw - out, 0), ID); q = qmul(q, qaxis(qrot(qinv(q), qrot(R(0, yaw, 0), (1, 0, 0))), pitch)) ; at = np.asarray(at, float); a = np.array([at[0], at[1], at[2]])
    ball = r.pos[toe] - r.pos[foot]; ball = np.array([ball[0], -h, ball[2]])            # крутим вокруг носка: он остаётся на полу
    A = a + np.array([0, h, 0]) if pitch <= 0 else a + np.array([0, h, 0]) + qrot(R(0, yaw - out, 0), ball) - qrot(q, ball); return r.ik(p, f"thigh_{s}", f"calf_{s}", foot, A, pole, end=q)
def palm(r, p, s, at, dirn, normal, pole):
    """Приложить ладонь: at — точка запястья, dirn — куда смотрят пальцы, normal — куда смотрит ладонь (в опору)."""
    x = 1 if s == "l" else -1; f0 = r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]; f0 = f0 / np.linalg.norm(f0); n0 = np.array([-x * .82, -.35, .10]); n0 -= (n0 @ f0) * f0; n0 /= np.linalg.norm(n0); d = np.asarray(dirn, float); d /= np.linalg.norm(d); n = np.asarray(normal, float); n = n - (n @ d) * d; n /= np.linalg.norm(n)
    q = mat2q(np.stack([d, n, np.cross(d, n)], 1) @ np.stack([f0, n0, np.cross(f0, n0)], 1).T); return r.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", at, pole, end=q)
def look(r, p, dirn, neck=.4, up=(0, 1, 0)):
    """Повернуть голову лицом в мировое направление dirn; neck — доля, которую берёт шея."""
    d = np.asarray(dirn, float); d = d / np.linalg.norm(d); u = np.asarray(up, float); xax = np.cross(u, d); xax /= np.linalg.norm(xax); q = mat2q(np.stack([xax, np.cross(d, xax), d], 1)); W = r.fk(p); loc = qmul(qinv(W["chest"][0]), q); p["neck"] = slerp(ID, loc, neck); r.set_world(p, "head", q); return p
def crawl_pose(r, hip=.50, chest=.44, lz=(.26, .10), rz=(.02, -.24), head=(0, .05, 1)):
    """Четвереньки: таз и плечи низко, локти и колени наружу, лицо вперёд. lz, rz — z ладони и стопы слева и справа."""
    p = Pose(); p.move["hips"] = np.array([0, hip - r.pos["hips"][1], -.34]); pitch = 84.; p.add("hips", pitch, 0, 0).add("spine", 4, 0, 0).add("chest", -2, 0, 0)
    for s, x, z in (("l", 1, lz), ("r", -1, rz)):
        palm(r, p, s, (x * .34, .055, z[0] + .10), (x * .25, -.05, 1), (0, -1, 0), (x * 1., .75, -.25)); p.add(f"fingers_{s}", 0, 0, 0)
        plant(r, p, s, (x * .27, 0, z[1] - .52), yaw=x * 28, pitch=38, pole=(x * 1., .55, .8))
    return look(r, p, head)
# ---------- безбилетник ----------
def wrong(r, p, k=1.):
    """То, что не так: плечо ниже, голова склонена и чуть выдвинута, кисти висят мёртвым грузом."""
    p.add("clavicle_l", 0, 0, -5 * k).add("clavicle_r", 0, 0, -2 * k).add("spine", 3 * k, 0, 1.5 * k).add("chest", 5 * k, 0, -1 * k).add("neck", 6 * k, 0, 5 * k).add("head", -7 * k, 3 * k, 8 * k)
    for s, x in (("l", 1), ("r", -1)): p.add(f"hand_{s}", 4, 0, 0).add(f"fingers_{s}", 0, 0, -x * 6)
    return p
def still(r): return wrong(r, stand(r, width=.085, drop=.006))
def twitch(t, at, w=.05):
    """Дёрнулся на кадр и замер: 0 -> 1 -> 0 без сглаживания."""
    return 1. if at <= t < at + w else (.35 if at + w <= t < at + w * 2 else 0.)
def idle(r):
    a = still(r)
    def f(t):
        p = a.copy(); b = np.sin(2 * np.pi * t / 8); p.add("chest", .35 * b, 0, 0).add("spine", .2 * b, 0, 0); k = twitch(t, 2.9) - .8 * twitch(t, 6.3); return p.add("neck", 0, 6 * k, 7 * k).add("head", 5 * k, 22 * k, 12 * k)
    return f
def faceless(m, only=None):
    r = m.rig; C = {"idle": lambda: m.clip("idle", 8., idle(r))}
    for n, f in C.items():
        if not only or n in only: f()
