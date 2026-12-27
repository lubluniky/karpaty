"""Позы Контролера. Кости people/rig.BASE + фаланги; пропорции его собственные, поэтому руки ставим через ik."""
import numpy as np
from kit.anim import *
FL = 1.05; TH = np.radians
def palm0(R, s):
    h, i, m, p = (R.pos[f"{n}_{s}"] for n in ("hand", "index_01", "middle_01", "pinky_01")); f = m - h; f = f / np.linalg.norm(f); t = i - p; t = t - (t @ f) * f; t /= np.linalg.norm(t); return np.cross(f, t) * (-1 if s == "r" else 1), f, t
def hand(R, p, s, at, f, n, pole):
    """Кисть: at — запястье, f — куда пальцы, n — куда смотрит ладонь."""
    n0, f0, _ = palm0(R, s); f = np.asarray(f, float); f /= np.linalg.norm(f); n = np.asarray(n, float); n = n - (n @ f) * f; n /= np.linalg.norm(n); q = mat2q(np.stack([f, n, np.cross(f, n)], 1) @ np.stack([f0, n0, np.cross(f0, n0)], 1).T); return R.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", at, pole, end=q)
def curl(R, p, s, a, spread=0., thumb=(0, 0, 0)):
    """Согнуть пальцы: a — {палец: (3 угла)} или число."""
    n, f, t = palm0(R, s); sg = 1 if s == "r" else -1
    for k, g in enumerate(("index", "middle", "ring", "pinky")):
        w = a.get(g, (0, 0, 0)) if isinstance(a, dict) else (a, a * 1.1, a * .7)
        for j in (1, 2, 3):
            b = f"{g}_0{j}_{s}"; e = R.tail[b] if j == 3 else R.pos[f"{g}_0{j + 1}_{s}"]; d = e - R.pos[b]; ax = np.cross(d, n); q = qaxis(ax, w[j - 1])
            if j == 1 and spread: q = qmul(qaxis(n, spread * (1.5 - k) * -sg), q)
            p[b] = q
    T = [f"thumb_{s}", f"thumb_02_{s}", f"thumb_03_{s}"]
    for j, (x, y) in enumerate(((thumb[0], thumb[1]), (thumb[0] * .8, 0), (thumb[2], 0))):
        e = R.tail[T[2]] if j == 2 else R.pos[T[j + 1]]; q = qaxis(np.cross(e - R.pos[T[j]], -t), x); p[T[j]] = qmul(qaxis(f, y * sg), q) if y else q
    return p
def foot(R, p, s, x, z, yaw=0., up=0., pitch=0.):
    f = R.pos[f"foot_{s}"]; q = R_(pitch, yaw, 0); return R.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", np.array([x, f[1] + up, z]), (0, 0, 1), end=q)
from kit.anim import R as R_
def face(R, p, d, roll, k=.45):
    """Лицом в направлении d (мир), голова завалена на roll градусов к правому плечу; шея берёт долю k."""
    d = np.asarray(d, float); d /= np.linalg.norm(d); x = np.cross((0, 1, 0), d); x /= np.linalg.norm(x); q = qmul(qaxis(d, roll), mat2q(np.stack([x, np.cross(d, x), d], 1))); W = R.fk(p); p["neck"] = slerp(ID, qmul(qinv(W["chest"][0]), q), k); R.set_world(p, "head", q); return p
GRIP = {"index": (48, 62, 34), "middle": (54, 64, 36), "ring": (58, 64, 36), "pinky": (62, 62, 36)}
def cloak(R, p, more=0., bend=.25, mix_=.75, side=.4, flare=0., back=0.):
    """Полы: перед висит с колена, зад — с икры, бока между ними. more — запас до ноги, м, back — ещё столько же задней поле; flare — полы в стороны, градусы."""
    W = R.fk(p); hq, ho = W["hips"]; inv = qinv(hq); L = lambda n, o=(0, 0, 0): qrot(inv, W[n][1] + qrot(W[n][0], np.asarray(o, float)) - ho) + R.pos["hips"]; A = {}
    for s in "lr":
        for q, sg in (("f", 1), ("b", -1)):
            b = R.pos[f"coat_{q}1_{s}"]; need = 0.; m_ = more + back * (q == "b")
            for n, m, o in ((f"calf_{s}", .145 + m_ * .5, 0), (f"calf_{s}", .13 + m_, .5), (f"foot_{s}", (.035 if q == "f" else .05) + m_, 0)): v = L(n, (R.pos[f"foot_{s}"] - R.pos[f"calf_{s}"]) * o); need = max(need, (np.arctan2(sg * (v[2] - b[2]) + m, max(b[1] - v[1], .1))))
            A[q, s] = np.degrees(need) * -sg
    for s, o, w in (("l", "r", 1), ("r", "l", -1)):
        for q in "fb": a = mix_ * A[q, s] + (1 - mix_) * A[q, o] if abs(A[q, o]) > abs(A[q, s]) else A[q, s]; p[f"coat_{q}1_{s}"] = R_(a, 0, w * flare); p[f"coat_{q}2_{s}"] = R_(-bend * a)
        a = side * (A["f", s] + A["b", s]); p[f"coat_s1_{s}"] = R_(a, 0, w * flare); p[f"coat_s2_{s}"] = R_(-.4 * a)
    return p
def body(R, drop=.0, lean=9., side=0., neck=(16, 0, 26), head=(8, 0, 34), feet=((.10, .10), (-.10, -.12))):
    """Тело под потолком: колени чуть согнуты, спина дугой, голова лежит на плече."""
    p = Pose(); p.move["hips"] = np.array([side, -drop, -.02 - lean * .004]); p.add("hips", 2, 0, 0).add("spine", lean * .45, 0, 0).add("chest", lean * .55, 0, 0).add("neck", *neck).add("head", *head)
    for s, (x, z), y in zip("lr", feet, (8, -8)): foot(R, p, s, x, z, y)
    for s, x in (("l", 1), ("r", -1)): p.add(f"clavicle_{s}", 0, 0, x * 7)
    face(R, p, (-.10, -.42, 1), 52); return cloak(R, p)
def hold_punch(R, p, k=0.):
    """Правая сжата на компостере; k — насколько сжат рычаг, 0..1."""
    a = 1 + .22 * k; curl(R, p, "r", {g: tuple(np.array(v) * a) for g, v in {"index": (38, 56, 30), "middle": (42, 58, 32), "ring": (46, 58, 32), "pinky": (48, 58, 32)}.items()}, thumb=(16, 22, 20)); n, f, t = palm0(R, "r"); p["lever"] = qaxis(f, 9 * k); return p
def aisle(R):
    """Идёт к тебе: левая рука уже на следующей спинке, правая несёт компостер."""
    p = body(R, drop=-.015); hand(R, p, "l", (.37, 1.285, .64), (.06, -.55, 1), (0, -1, -.5), (1, .35, -.5)); curl(R, p, "l", {"index": (18, 40, 30), "middle": (26, 46, 30), "ring": (34, 50, 32), "pinky": (12, 30, 24)}, 7, thumb=(10, 10, 8))
    hand(R, p, "r", (-.24, 1.20, .60), (.12, -.15, 1), (1, .1, 0), (-1, -.2, -.5)); return hold_punch(R, p)
def door(R, t=0., b=0.):
    """В дверях наклонившись: притолока 1,95, козырёк под самой рамой, левая висит на спинке крайней скамьи, пальцы расслаблены."""
    p = body(R, drop=.16, lean=40 + b, side=.03, feet=((.13, -.16), (-.12, -.28))); face(R, p, (.02, -.12, 1), 24 + b); hand(R, p, "l", (.36, 1.285, .60), (.02, -.55, 1), (0, -1, -.5), (1, .1, -.5)); curl(R, p, "l", {"index": (20, 42, 30), "middle": (28, 46, 30), "ring": (34, 50, 32), "pinky": (30, 44, 28)}, 3, thumb=(10, 10, 8)); hand(R, p, "r", (-.30, 1.02, .24), (.1, -.7, 1), (1, 0, 0), (-1, 0, -1)); return hold_punch(R, p)

def place(R, p, n, q, o):
    """Поставить кость n в мировой поворот q и точку o."""
    W = R.fk(p); a, b = W[R.par[n]]; p[n] = qmul(qinv(a), q); p.move[n] = qrot(qinv(a), np.asarray(o, float) - b) - R.rest(n); return p
def bald(R, p): return place(R, p, "scalp", *R.fk(p)["head"])      # темя на место, когда фуражки нет
