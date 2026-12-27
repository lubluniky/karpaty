"""Позы и клипы людей. Всё в долях роста 1,75: для другого роста rig.fit(pose, r.k)."""
import numpy as np
from kit.anim import *
from . import rig as _rig
def aim(r, p, a, b, d):
    """Направить кость a (к её ребёнку b) по мировому направлению d."""
    r.set_world(p, a, qfrom(r.rest(b), np.asarray(d, float))); return p
def arm(r, p, s, up, fore, hand=None):
    """Рука по направлениям: плечо, предплечье, кисть. x > 0 — наружу от тела."""
    x = 1 if s == "l" else -1; m = lambda d: np.array([d[0] * x, d[1], d[2]], float); aim(r, p, f"upperarm_{s}", f"forearm_{s}", m(up)); aim(r, p, f"forearm_{s}", f"hand_{s}", m(fore)); aim(r, p, f"hand_{s}", f"fingers_{s}", m(fore if hand is None else hand)); return p
def stand(r, width=.095, drop=.012, lean=0., yaw=0., hips_yaw=0.):
    """Спокойная стойка: стопы под тазом, руки висят."""
    p = Pose(); p.move["hips"] = np.array([0, -drop, 0]); p.add("hips", lean, hips_yaw, 0)
    for s, x in (("l", 1), ("r", -1)): plant(r, p, s, (x * width, 0, -.02), yaw=x * 7 + yaw, pole=(x * .15, 0, 1))
    for s in "lr": arm(r, p, s, (.10, -1, -.02), (.03, -1, .10), (-.02, -1, .12))
    return p
def plant(r, p, s, at, yaw=0., pitch=0., pole=(0, 0, 1)):
    """Поставить стопу: at — точка пола под щиколоткой (y = высота подошвы), yaw — разворот носка, pitch+ носок вниз (пятка поднята)."""
    foot, toe = f"foot_{s}", f"toe_{s}"; h = r.pos[foot][1]; ball = r.pos[toe] - r.pos[foot]; out = np.degrees(np.arctan2(ball[0], ball[2])); y = R(0, yaw - out, 0); ax = qrot(qinv(y), qrot(R(0, yaw, 0), (1, 0, 0))); q = qmul(y, qaxis(ax, pitch)); A = np.asarray(at, float) + [0, h, 0]
    if pitch > 0: A = A + qrot(y, ball) - qrot(q, ball); p[toe] = qaxis(ax, -min(pitch, 62.))      # крутим вокруг сустава носка, сам носок лежит на полу
    return r.ik(p, f"thigh_{s}", f"calf_{s}", foot, A, pole, end=q)
def palm(r, p, s, at, dirn, normal, pole):
    """Приложить ладонь: at — точка запястья, dirn — куда смотрят пальцы, normal — куда смотрит ладонь (в опору)."""
    x = 1 if s == "l" else -1; f0 = r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]; f0 = f0 / np.linalg.norm(f0); n0 = np.array([-x * .82, -.35, .10]); n0 -= (n0 @ f0) * f0; n0 /= np.linalg.norm(n0); d = np.asarray(dirn, float); d /= np.linalg.norm(d); n = np.asarray(normal, float); n = n - (n @ d) * d; n /= np.linalg.norm(n)
    q = mat2q(np.stack([d, n, np.cross(d, n)], 1) @ np.stack([f0, n0, np.cross(f0, n0)], 1).T); return r.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", at, pole, end=q)
def rail(r, p, s, at, pole, curl=62):
    """Обхватить кистью вертикальный поручень: at — точка поручня, пальцы ложатся на него снаружи и загибаются внутрь."""
    x = 1 if s == "l" else -1; d = np.array([-.55 * x, .80, .22]); d /= np.linalg.norm(d); palm(r, p, s, np.asarray(at, float) - d * .085 - [0, 0, .030], d, (.2 * x, 0, 1), pole)
    f0 = r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]; f0 = f0 / np.linalg.norm(f0); n0 = np.array([-x * .82, -.35, .10]); n0 -= (n0 @ f0) * f0; ax = np.cross(f0, n0); p[f"fingers_{s}"] = qaxis(ax / np.linalg.norm(ax), curl); return p
def look(r, p, dirn, neck=.4, up=(0, 1, 0)):
    """Повернуть голову лицом в мировое направление dirn; neck — доля, которую берёт шея."""
    d = np.asarray(dirn, float); d = d / np.linalg.norm(d); u = np.asarray(up, float); xax = np.cross(u, d); xax /= np.linalg.norm(xax); q = mat2q(np.stack([xax, np.cross(d, xax), d], 1)); W = r.fk(p); loc = qmul(qinv(W["chest"][0]), q); p["neck"] = slerp(ID, loc, neck); r.set_world(p, "head", q); return p
def ground(r, p, s, at, foot=False, out=22, pitch=38):
    """Ладонь или носок на землю."""
    x = 1 if s == "l" else -1
    if foot: return plant(r, p, s, at, yaw=x * out, pitch=pitch, pole=(x * 1., -.10, .55))
    return palm(r, p, s, np.asarray(at, float) + [0, .083, 0], (x * .25, -.05, 1), (0, -1, 0), (x * 1., .75, -.25))
def crawl_pose(r, hip=.50, chest=.44, lz=(.26, .10), rz=(.02, -.24), head=(0, .05, 1)):
    """Четвереньки: таз и плечи низко, локти и колени наружу, лицо вперёд. lz, rz — z ладони и стопы слева и справа."""
    p = Pose(); p.move["hips"] = np.array([0, hip - r.pos["hips"][1], -.34]); p.add("hips", 84., 0, 0).add("spine", 4, 0, 0).add("chest", -2, 0, 0)
    for s, x, z in (("l", 1, lz), ("r", -1, rz)): ground(r, p, s, (x * .34, 0, z[0] + .10)); ground(r, p, s, (x * .27, 0, z[1] - .52), True)
    return look(r, p, head)
# ---------- полы пальто ----------
def coatfall(r, stiff=46., damp=7., keep=.10):
    """Полы догоняют тело и не проваливаются в бёдра. Для clip(post=...)."""
    ch = [(p, s) for p in "fsb" for s in "lr"]
    def f(frames, fps):
        loop = f.loop; warm = 0 if loop else 24; frames = [frames[0].copy() for _ in range(warm)] + list(frames)      # разовый клип начинается с уже осевших пол
        for p, s in ch: r.swing(frames, fps, [f"coat_{p}1_{s}", f"coat_{p}2_{s}"], loop, stiff=stiff, damp=damp, grav=9., keep=keep)
        for q in frames:
            hw = r.fk(q)["hips"][0]; up = sm(qrot(hw, (0, 1, 0))[1], .35, .8)
            for s in "lr":
                d = qrot(q.get(f"thigh_{s}", ID), r.rest(f"calf_{s}")); th = np.degrees(np.arctan2(d[2], -d[1])) if abs(d[2]) + abs(d[1]) > 1e-6 else 0.; th = th if th > -120 else th + 360; side = np.degrees(np.arctan2(abs(d[0]), np.hypot(d[1], d[2]) + 1e-6)); x = 1 if s == "l" else -1; de = sm(max(th, side * (th > -25)), 2, 34)      # бедро поднято высоко: перед и бок пальто лежат прямо на нём
                for p in "fsb":
                    a, b = f"coat_{p}1_{s}", f"coat_{p}2_{s}"; u = qrot(q.get(a, ID), (0, -1, 0)); pi = np.degrees(np.arctan2(u[2], -u[1])); ro = np.degrees(np.arctan2(u[0] * x, np.hypot(u[1], u[2]) + 1e-6)); lo, hi = {"f": (max(-6, th * .92 - 3), 125), "s": (th * .82 if th > 0 else th * .5 - 8, max(8, th * .95)), "b": (-70, 3 + max(0, th - 45) * .75 if th > 0 else min(3, th * .7 + 6))}[p]; pi = np.clip(pi, lo, max(lo, hi)); ro = np.clip(ro, -2 if p != "s" else side * .55 - 4, 40); q[a] = R(-pi, 0, x * ro)
                    u = qrot(q.get(b, ID), (0, -1, 0)); p2 = np.clip(np.degrees(np.arctan2(u[2], -u[1])), -45, 62 if p == "b" else 45 if p == "s" else 20); q[b] = R(-p2, 0, x * np.clip(np.degrees(np.arctan2(u[0] * x, 1)), -8, 20))
                    if p != "b" and de > 0: T = q.get(f"thigh_{s}", ID); T = qmul(R(max(0, th - 105) * (.8 if p == "f" else .35), 0, 0), T); o = r.pos[a] - r.pos[f"thigh_{s}"]; q[a], q[b] = slerp(q[a], T, de), slerp(q[b], ID, de); q.move[a] = de * (qrot(T, o) - o)      # вокруг сустава бедра, а не вокруг своей точки
                    if p != "b": hd = up * sm(np.degrees(np.arccos(np.clip(-d[1] / (np.linalg.norm(d) + 1e-9), -1, 1))), 48, 75); hd > 0 and q.__setitem__(b, slerp(q[b], qfrom(np.array([0, -1., 0]), qrot(qinv(qmul(hw, q[a])), np.array([0, -1., 0]))), .85 * hd))      # тело прямо, бедро задрано: край полы свисает с него вниз
        return frames[warm:]
    f.loop = True; return f
def clip(m, name, dur, fn, fps=30, loop=True, coat=True, **ev):
    """Клип с полами. ev: hit=…, pace=…, step=[…] уходят в json."""
    post = None
    if coat and any(n.startswith("coat") for n in m.rig.names): post = coatfall(m.rig); post.loop = loop
    m.clip(name, dur, fn, fps=fps, loop=loop, post=post, events=ev or None)
# ---------- безбилетник ----------
def sm(t, a, b): u = np.clip((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
def twitch(t, at, w=.05):
    """Дёрнулся на кадр и замер: 0 -> 1 -> 0 без сглаживания."""
    return 1. if at <= t < at + w else (.35 if at + w <= t < at + w * 2 else 0.)
def wrong(p, k=1.):
    """То, что не так: плечо ниже, голова склонена и чуть выдвинута."""
    return p.add("clavicle_l", 0, 0, -6 * k).add("clavicle_r", 0, 0, -1 * k).add("spine", 3 * k, 0, 1.5 * k).add("chest", 5 * k, 0, -1 * k).add("neck", 6 * k, 0, 5 * k).add("head", -8 * k, 3 * k, 8 * k)
def still(r): return wrong(stand(r, width=.075, drop=.006))
def idle(r):
    a = still(r)
    def f(t): p = a.copy(); b = np.sin(2 * np.pi * t / 8); p.add("chest", .35 * b, 0, 0); k = twitch(t, 2.9) - .8 * twitch(t, 6.3); return p.add("neck", 0, 6 * k, 7 * k).add("head", 5 * k, 22 * k, 12 * k)
    return f
def stare(r):
    """Лицо остаётся на тебе, а тело под ним медленно отворачивается: шея уходит дальше, чем можно человеку. Потом рывком назад."""
    def f(t):
        k = sm(t, .8, 5.2) * (1 - sm(t, 10.6, 11.0)); q = np.sin(t * 41) * .5 * k + twitch(t, 7.4) * 3; p = Pose(); p.move["hips"] = np.array([.015 * k, -.006 - .012 * k, 0]); p.add("hips", 0, -44 * k, 0)
        for s, x in (("l", 1), ("r", -1)): plant(r, p, s, (x * .080, 0, -.02), yaw=x * 7 - 16 * k, pole=(x * .15 - .35 * k, 0, 1))
        p.add("spine", 3, -20 * k, 1.5).add("chest", 5, -26 * k, -1); c, sn = np.cos(np.radians(-88 * k)), np.sin(np.radians(-88 * k)); tn = lambda d: (d[0] * c + d[2] * sn, d[1], -d[0] * sn + d[2] * c)
        for s, x in (("l", 1), ("r", -1)): a = lambda d: np.array(tn((d[0] * x, d[1], d[2]))) * [x, 1, 1]; arm(r, p, s, a((.10, -1, -.02)), a((.03, -1, .10)), a((-.02, -1, .12)))
        p.add("clavicle_l", 0, 0, -6); look(r, p, (.02 * q, -.03, 1), neck=.45); ro = 8 + 17 * k + q; p["head"] = qmul(p["head"], qaxis((0, 0, 1), ro)); return p
    return f
def swing_leg(u, hold=(.34, .66), at=.55):
    """Перенос ноги рывком: сорвалась, зависла посреди шага, упала вперёд."""
    return at * ease(u / hold[0], "out") if u < hold[0] else at if u < hold[1] else at + (1 - at) * ease((u - hold[1]) / (1 - hold[1]), "in")
def walk(r, T, v, st=.60):
    L = v * T * st
    def f(t):
        ph = t / T; p = Pose(); w = {s: (ph + o) % 1 for s, o in (("l", 0.), ("r", .5))}; jerk = sum(np.exp(-((w[s] - .04) / .035) ** 2) for s in "lr"); sway = np.sin(2 * np.pi * (ph - .05)); p.move["hips"] = np.array([.022 * sway, -.038 - .020 * jerk, 0]); p.add("hips", 5, 5 * np.sin(2 * np.pi * ph + 1.5), 2.2 * sway); p.add("spine", 5 + 3 * jerk, 0, -2 * sway).add("chest", 6, -5 * np.sin(2 * np.pi * ph + 1.5), -1.5 * sway)
        for s, x in (("l", 1), ("r", -1)):
            u = w[s]
            if u < st: k = u / st; z = L / 2 - L * k; plant(r, p, s, (x * .070, 0, z), yaw=x * 9, pitch=-10 * (1 - sm(k, 0, .15)) + 34 * sm(k, .62, 1.), pole=(x * .12, 0, 1))
            else: k = (u - st) / (1 - st); g = swing_leg(k); plant(r, p, s, (x * (.070 + .02 * np.sin(np.pi * g)), .055 * np.sin(np.pi * g) ** .7, -L / 2 + L * g), yaw=x * 9, pitch=34 * (1 - g) + 16 * np.sin(np.pi * g) - 10 * g, pole=(x * .12, 0, 1))
            lag = np.sin(2 * np.pi * (ph + (.0 if s == "r" else .5)) - .9); arm(r, p, s, (.09, -1, .03 + .05 * lag), (.03, -1, .14 + .09 * lag), (-.02, -1, .20 + .12 * lag))
        p.add("clavicle_l", 0, 0, -6); look(r, p, (.05 * sway, -.10, 1), neck=.5); p["head"] = qmul(p["head"], qaxis((0, 0, 1), 11 + 5 * jerk)); return p
    return f
def quad(r, T, v, ph, duty, hip, chest_pitch, reach=(.30, -.50), wide=(.30, .22), lift=(.13, .16), bounce=.05, flex=16., head_roll=9., jerky=False):
    """Четыре конечности. ph — сдвиг фазы (рука л, рука п, нога л, нога п), duty — доля опоры, reach — где середина опоры рук и ног по z."""
    L = v * T * duty
    def f(t):
        a = t / T; p = Pose(); c = 2 * np.pi * a; g = np.sin(c + 2.2); p.move["hips"] = np.array([.018 * np.sin(c) if jerky else 0, hip + bounce * np.sin(c + .4) - r.pos["hips"][1], -.30 + .03 * g]); p.add("hips", chest_pitch + flex * .55 * g, 7 * np.sin(c) if jerky else 0, 3 * np.sin(c) if jerky else 2.5 * np.sin(c + 1)).add("spine", 2 - flex * .7 * g, 0, 0).add("chest", -2 - flex * .45 * g, -9 * np.sin(c) if jerky else 0, 0)
        for i, (s, x, foot) in enumerate((("l", 1, 0), ("r", -1, 0), ("l", 1, 1), ("r", -1, 1))):
            u = (a + ph[i]) % 1; z0 = reach[foot]
            if u < duty: k = u / duty; at = (x * wide[foot], 0, z0 + L / 2 - L * k); pit = 30 + 34 * sm(k, .5, 1)
            else: k = (u - duty) / (1 - duty); e = swing_leg(k, (.30, .55), .5) if jerky else k * k * (3 - 2 * k); at = (x * (wide[foot] + .05 * np.sin(np.pi * e)), lift[foot] * np.sin(np.pi * e), z0 - L / 2 + L * e); pit = 64 - 34 * e
            ground(r, p, s, at, bool(foot), pitch=pit)
        n = np.sin(c * 1.) * .04; look(r, p, (n, .04, 1), neck=.45); p["head"] = qmul(p["head"], qaxis((0, 0, 1), head_roll + 5 * np.sin(c + 1))); return p
    return f
def spider(r, T, v, wall=.34, duty=.62):
    """По стене вверх: стена впереди на wall метров от корня, лицо повёрнуто к тебе через плечо."""
    L = v * T * duty
    def f(t):
        a = t / T; c = 2 * np.pi * a; p = Pose(); p.move["hips"] = np.array([.03 * np.sin(c), -.10 + .012 * np.sin(2 * c), wall - .27]); p.add("hips", 6, 0, 9 * np.sin(c)).add("spine", 0, 0, -7 * np.sin(c)).add("chest", 4, 0, -9 * np.sin(c))
        for s, x, o in (("l", 1, 0.), ("r", -1, .5)):
            for foot in (0, 1):
                u = (a + o + .5 * foot + .06 * foot) % 1; y0 = 1.62 if not foot else .56
                if u < duty: k = u / duty; y = y0 + L / 2 - L * k; off = 0.
                else: k = swing_leg((u - duty) / (1 - duty), (.30, .50), .55); y = y0 - L / 2 + L * k; off = .10 * np.sin(np.pi * k)
                if foot: r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", (x * .30, y, wall - .10 - off), (x * 1., .35, .1), end=qmul(R(0, x * 38, 0), R(-58, 0, 0)))
                else: palm(r, p, s, (x * .36, y, wall - .035 - off), (x * .22, 1, 0), (0, 0, 1), (x * 1., -.35, -.35))
        look(r, p, (.95, .10 + .05 * np.sin(c), -.35), neck=.5); p["head"] = qmul(p["head"], qaxis((0, 0, 1), -14)); return p
    return f
def window(r, bang=False, wall=.30):
    """Висит за окном: стекло впереди на wall метров, лицо на 1,60 над корнем, ладони по сторонам. bang — бьёт лбом и ладонями."""
    fz = r.pos["head"][2] + .125; y0 = 1.60 - (r.pos["head"][1] + .06)
    def f(t):
        if bang: k = sm(t, .0, .27) * (1 - ease(np.clip((t - .32) / .08, 0, 1), "in")); sh = np.exp(-max(0, t - .40) * 9) * np.sin((t - .40) * 60) * (t > .40); back, sl, ro = .17 * k + .006 * sh, 0., 9 + 10 * k
        else: back = .0; sl = np.sin(2 * np.pi * t / 7); ro = 13 + 9 * sl + 14 * twitch(t, 4.6)
        p = Pose(); p.add("hips", 9 - 30 * back, 0, 0).add("spine", 4, 0, 2).add("chest", 3 - 60 * back, 0, -2); W = r.fk(p); z = wall - .012 - fz - (W["head"][1][2] - r.pos["head"][2]) - back * .8; p.move["hips"] = np.array([.012 * sl, y0 - (W["head"][1][1] - r.pos["head"][1]), z])
        for s, x in (("l", 1), ("r", -1)):
            d = -.05 * (sm(t % 7, .4, 5.8) - sm(t % 7, 6.2, 6.6)) * (s == "l") - .03 * (sm(t % 7, 2., 6.) - sm(t % 7, 6.5, 6.9)) * (s == "r") if not bang else 0.; b2 = back * (1.1 if s == "l" else .5); palm(r, p, s, (x * .225, 1.52 + d + .05 * (s == "l"), wall - .030 - b2), (x * .16, 1, 0), (0, 0, 1), (x * .8, -1, -.35)); r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", (x * .24, .46 + .10 * (s == "l"), wall - .10), (x * .9, .4, .3), end=qmul(R(0, x * 30, 0), R(-50, 0, 0)))
        look(r, p, (.0, -.02 + back * .8, 1), neck=.35); p["head"] = qmul(p["head"], qaxis((0, 0, 1), ro)); return p
    return f
def peek(r):
    """Выглядывает из-за ствола (ствол впереди, радиус до 0,28): медленно выносит голову вбок и так же, рывком, прячет."""
    def f(t):
        k = sm(t, .8, 3.6) * (1 - sm(t, 7.3, 7.5)); p = still(r); p.move["hips"] = np.array([.13 * k, -.02 - .03 * k, 0]); p["hips"] = R(2, 0, -9 * k)
        for s, x in (("l", 1), ("r", -1)): plant(r, p, s, (x * .085 + .03, 0, -.02), yaw=x * 7, pole=(x * .15, 0, 1))
        p["spine"] = R(3, 0, -16 * k); p["chest"] = R(5, 0, -18 * k); arm(r, p, "r", (.10 + .1 * k, -1, .02), (.03, -1, .12))
        if k > .02: q = p.copy(); palm(r, q, "l", (.27 + .05 * k, 1.12 + .10 * k, .24), (-.35, .55, 1), (-1, 0, -.1), (1, -.6, -.4)); w = sm(k, .02, .45); [p.__setitem__(b, slerp(p.get(b, ID), q[b], w)) for b in ("upperarm_l", "forearm_l", "hand_l")]
        look(r, p, (0, -.03, 1), neck=.4); p["head"] = qmul(p["head"], qaxis((0, 0, 1), 8 - 48 * k + 6 * twitch(t, 5.2))); return p
    return f
def attack(r, hit=.5):
    a = still(r); w = stand(r, width=.11, drop=.07, lean=3); w.add("spine", 5, 0, 0).add("chest", 4, 0, 0)      # замах: оседает, руки висят чуть впереди, пальцы вниз; потом одним движением вперёд
    for s in "lr": arm(r, w, s, (.10, -1, .16), (.02, -1, .42), (-.02, -1, .22))
    look(r, w, (0, .1, 1)); w["head"] = qmul(w["head"], qaxis((0, 0, 1), 30)); g = Pose(); g.move["hips"] = np.array([0, -.13, .30]); g.add("hips", 24, 0, 0).add("spine", 16, 0, 0).add("chest", 12, 0, 0); plant(r, g, "l", (.10, 0, .44), yaw=6, pole=(.1, 0, 1)); plant(r, g, "r", (-.10, 0, -.18), yaw=-8, pitch=42, pole=(-.1, 0, 1))
    for s in "lr": arm(r, g, s, (.16, .08, 1), (-.10, .05, 1), (-.16, -.25, 1)); g.add(f"clavicle_{s}", 0, (-14 if s == "l" else 14), 0)
    look(r, g, (0, -.02, 1)); g["head"] = qmul(g["head"], qaxis((0, 0, 1), -16)); h = blend(g, a, .25); return lambda t: keys(t, [(0, a), (hit * .62, w, "out"), (hit * .74, w), (hit, g, "in"), (hit + .14, g), (hit + .28, h), (1.1, a)])
def hurt(r):
    """Удар: за 0,07 с плечо и голова отлетают, шаг назад, потом рывками возвращается. Спереди видно по развороту груди и пустому плечу."""
    a = still(r); b = Pose(); b.move["hips"] = np.array([.03, -.07, -.17]); b.add("hips", -6, 16, 0).add("spine", -13, 20, -4).add("chest", -12, 26, -9); plant(r, b, "l", (.09, 0, .04), yaw=10, pitch=16, pole=(.1, 0, 1)); plant(r, b, "r", (-.14, 0, -.30), yaw=-24, pole=(-.2, 0, 1))
    arm(r, b, "l", (.30, -.75, .55), (.05, -.45, .9), (0, -.3, 1)); arm(r, b, "r", (.55, -.80, -.45), (.45, -.75, .15), (.3, -.9, .2)); b.add("clavicle_l", 0, -14, 8).add("neck", -8, 34, 16).add("head", -12, 42, 30)
    c = Pose(); c.move["hips"] = np.array([.01, -.05, -.20]); c.add("hips", 8, 8, 0).add("spine", 10, 6, -2).add("chest", 10, 6, -3); plant(r, c, "l", (.09, 0, -.10), yaw=8, pole=(.1, 0, 1)); plant(r, c, "r", (-.12, 0, -.32), yaw=-16, pole=(-.2, 0, 1)); [arm(r, c, s, (.12, -1, .06), (.03, -1, .16), (0, -1, .1)) for s in "lr"]; c.add("neck", 16, 10, 10).add("head", 18, 14, 22)
    return lambda t: keys(t, [(0, a), (.07, b, "out"), (.17, b), (.32, c, "out"), (.44, c), (.62, a), (.70, a)])
def step(r, floor=.75, wall=.30):
    """Дверь паровоза: стоит на подножке (корень на ней, пол на floor выше, косяк в wall впереди, поручень паровоза в 0,345 м впереди и 0,32 вбок), одна рука держит поручень, другая на пороге, голова уже внутри. Почти не движется."""
    def f(t):
        k = np.sin(2 * np.pi * t / 6); tw = twitch(t, 3.7); p = Pose(); p.move["hips"] = np.array([.03, -.05, -.05]); p.add("hips", 26, -5, 3).add("spine", 13 + .5 * k, -5, 3).add("chest", 6 + .5 * k, -4, 2)
        plant(r, p, "l", (.11, 0, -.04), yaw=10, pole=(.12, 0, 1)); plant(r, p, "r", (-.12, 0, -.16), yaw=-10, pitch=26, pole=(-.12, 0, 1))
        rail(r, p, "l", (.32, 1.58, .345), (.55, -1, -.25)); palm(r, p, "r", (-.24, floor + .083, wall + .20), (-.10, -.05, 1), (0, -1, 0), (-1., .55, -.3))
        look(r, p, (.02, .0, 1), neck=.45); p["head"] = qmul(p["head"], qaxis((0, 0, 1), 15 + 2 * k + 12 * tw)); return p
    return f
def mount(r, floor=.75, inn=.75):
    """Из step в вагон за 0,9 с: колено на порог, вторая нога, встаёт уже внутри. Корень остаётся на подножке; сервер переставит его на (floor вверх, inn вперёд)."""
    a = step(r)(0); h0 = r.pos["hips"][1]; b = Pose(); b.move["hips"] = np.array([0, 1.10 - h0, .16]); b.add("hips", 50, 0, 4).add("spine", 14, 0, 2).add("chest", 6, 0, 0); plant(r, b, "l", (.14, floor, .30), yaw=16, pitch=10, pole=(.7, .2, 1)); plant(r, b, "r", (-.12, .12, -.10), yaw=-8, pitch=45, pole=(-.2, 0, 1))
    rail(r, b, "l", (.32, 1.58, .345), (.8, -1, -.3)); palm(r, b, "r", (-.24, floor + .083, .58), (-.10, -.05, 1), (0, -1, 0), (-1., .55, -.3)); look(r, b, (0, -.05, 1))
    c = Pose(); c.move["hips"] = np.array([0, floor + .62 - h0, .52]); c.add("hips", 48, 0, 2).add("spine", 18, 0, 0).add("chest", 12, 0, 0); plant(r, c, "l", (.12, floor, .50), yaw=12, pole=(.3, 0, 1)); plant(r, c, "r", (-.12, floor, .28), yaw=-12, pitch=46, pole=(-.3, 0, 1)); [arm(r, c, s, (.12, -1, .28), (.03, -1, .22), (0, -1, .2)) for s in "lr"]; look(r, c, (0, -.05, 1))
    d = still(r); d.move["hips"] = d.move["hips"] + np.array([0, floor, inn]); return lambda t: keys(t, [(0, a), (.30, b), (.56, c), (.90, d, "out")])
def fall(r, land=.36):
    """Сорвался: руки взмыли, летит спиной вниз, ступни встретили землю, осел на руки и встал. Высоту и путь до земли добавляет actor.ts за те же land секунд."""
    h0 = r.pos["hips"][1]; x_ = (("l", 1), ("r", -1)); a = step(r)(0); b = Pose(); b.move["hips"] = np.array([0, -.06, -.10]); b.add("hips", -16, 6, 0).add("spine", -14, 8, 0).add("chest", -14, 8, -4).add("neck", 12, 0, 0).add("head", 6, 0, 14)
    for s, x in x_: r.ik(b, f"thigh_{s}", f"calf_{s}", f"foot_{s}", (x * .16, .20 + .10 * (x > 0), .16), (x * .2, .1, 1), end=R(-14, x * 10, 0)); arm(r, b, s, (.45, .25, .95), (.15, .65, .8), (0, .7, .7))
    c = Pose(); c.move["hips"] = np.array([0, .40 - h0, -.26]); c.add("hips", 14, 0, 0).add("spine", 20, 0, 3).add("chest", 14, 0, 2).add("neck", 14, 0, 0).add("head", 16, 0, 10); d = Pose(); d.move["hips"] = np.array([0, .24 - h0, -.34]); d.add("hips", -14, 0, 0).add("spine", 14, 0, 3).add("chest", 14, 0, 2).add("neck", 12, 0, 4).add("head", 10, 0, 18)
    for s, x in x_: plant(r, c, s, (x * .15, 0, .02), yaw=x * 16, pole=(x * .4, .2, 1)); plant(r, d, s, (x * .17, 0, .06), yaw=x * 18, pole=(x * .45, .3, 1)); arm(r, c, s, (.45, -.75, .1), (.25, -.75, .35), (.1, -.6, .8)); palm(r, d, s, (x * .34, .083, -.52), (x * .5, -.05, -.85), (0, -1, 0), (x * 1., .4, -.4))
    e = Pose(); e.move["hips"] = np.array([0, .58 - h0, -.14]); e.add("hips", 40, 0, 0).add("spine", 22, 0, 0).add("chest", 14, 0, 0).add("neck", 10, 0, 0).add("head", 8, 0, 12); [(plant(r, e, s, (x * .12, 0, .0 - .10 * (x < 0)), yaw=x * 12, pole=(x * .3, 0, 1)), arm(r, e, s, (.14, -1, .2), (.04, -1, .2), (0, -1, .1))) for s, x in x_]
    return lambda t: keys(t, [(0, a), (.10, b, "out"), (land - .04, b), (land + .06, c, "out"), (land + .16, d), (land + .30, d), (.88, e), (1.2, still(r), "out")])
def die(r):
    """Оседает внутрь пальто: колени подламываются, голова уходит в ворот, кисти в рукава, пальто ложится кучей. Таяние и осадку до пола ведёт actor.ts по времени клипа."""
    a = still(r); x_ = (("l", 1), ("r", -1)); h0 = r.pos["hips"][1]
    def sink(p, k):      # голова в ворот, кисти в рукава
        p.move["neck"] = np.array([0, -.045, .0]) * k; p.move["head"] = np.array([0, -.10, -.01]) * k
        for s, _ in x_: e = r.pos[f"hand_{s}"] - r.pos[f"forearm_{s}"]; p.move[f"hand_{s}"] = -e / np.linalg.norm(e) * .11 * k
        return p
    b = Pose(); b.move["hips"] = np.array([0, .47 - h0, -.06]); b.add("hips", 4, 0, 0).add("spine", 16, 0, 4).add("chest", 18, 0, 3).add("neck", 18, 0, 0).add("head", 14, 0, 16)      # на коленях, голова упала
    for s, x in x_: plant(r, b, s, (x * .12, 0, -.40), yaw=x * 14, pitch=70, pole=(x * .30, -.2, 1)); arm(r, b, s, (.08, -1, .06), (.04, -1, .06), (0, -1, .05))
    c = Pose(); c.move["hips"] = np.array([.0, .24 - h0, -.16]); c.add("hips", 30, 0, 0).add("spine", 34, 0, 6).add("chest", 26, 0, 4).add("neck", 24, 0, 0).add("head", 10, 0, 20)      # сел на пятки, спина складывается
    d = Pose(); d.move["hips"] = np.array([.0, .17 - h0, -.20]); d.add("hips", 62, 4, 0).add("spine", 26, 0, 5).add("chest", 8, 0, 5).add("neck", 0, 0, 0).add("head", -4, 0, 14)      # легло
    for p, w, y in ((c, .13, .10), (d, .14, .07)):
        for s, x in x_: r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", (x * w, y, -.38), (x * .35, .0, 1), end=qmul(R(0, x * 24, 0), R(75, 0, 0)))
    for s, x in x_: arm(r, c, s, (.30, -1, .30), (.25, -.75, .55), (.2, -.6, .7)); arm(r, d, s, (.85, -.18, .45), (.55, -.10, .85), (.5, -.05, 1))
    sink(b, .45); sink(c, .8); sink(d, 1.)
    return lambda t: keys(t, [(0, a), (.10, blend(a, b, .10), "out"), (.46, b, "in"), (.56, blend(b, c, .14)), (.92, c, "in"), (1.30, d, "io"), (1.6, d)])
def rise(r):
    """С четверенек на ноги, 0,8 с: руки толкают, нога под себя, спина разгибается, голова последней."""
    x_ = (("l", 1), ("r", -1)); a = crawl_pose(r, .58, .5, (.20, .16), (-.04, -.12)); h0 = r.pos["hips"][1]; b = Pose(); b.move["hips"] = np.array([0, .66 - h0, -.22]); b.add("hips", 74, 0, 4).add("spine", 6, 0, 0).add("chest", 4, 0, 0)
    ground(r, b, "l", (.20, 0, .24)); ground(r, b, "r", (-.20, 0, .20)); plant(r, b, "l", (.12, 0, -.06), yaw=12, pitch=18, pole=(.5, 0, 1)); plant(r, b, "r", (-.16, 0, -.42), yaw=-14, pitch=52, pole=(-.5, 0, 1)); look(r, b, (0, -.1, 1))
    c = Pose(); c.move["hips"] = np.array([.02, .78 - h0, -.10]); c.add("hips", 42, 0, 3).add("spine", 22, 0, 2).add("chest", 16, 0, 0); plant(r, c, "l", (.10, 0, -.03), yaw=9, pole=(.3, 0, 1)); plant(r, c, "r", (-.10, .02, -.16), yaw=-10, pitch=30, pole=(-.3, 0, 1)); [arm(r, c, s, (.10, -1, .22), (.03, -1, .10), (0, -1, .1)) for s, _ in x_]; c.add("neck", 6, 0, 4).add("head", -6, 0, 10)
    d = stand(r, width=.085, drop=.035, lean=9); d.add("spine", 15, 0, 2).add("chest", 16, 0, 0).add("neck", 14, 0, 6).add("head", 16, 0, 14); e = still(r); return lambda t: keys(t, [(0, a), (.20, b), (.44, c), (.64, d, "out"), (.70, blend(d, e, .25)), (.80, e, "out")])
def knock(r):
    """Стучит ладонью в закрытую дверь: стоит вплотную, лоб почти у доски. Удар на .40, как у bang."""
    a = still(r); u = still(r); u.add("spine", 4, 8, 0).add("chest", 2, 10, 0); arm(r, u, "r", (.30, -.35, .75), (.02, .85, .35), (0, 1, .10)); h = still(r); h.add("spine", 8, -6, 0).add("chest", 5, -8, 0); arm(r, h, "r", (.16, -.18, 1), (-.02, .42, 1), (0, 1, .35))
    for p in (u, h): p["head"] = qmul(p["head"], qaxis((0, 0, 1), 8))
    return lambda t: keys(t, [(0, a), (.26, u, "out"), (.33, u), (.40, h, "in"), (.52, h), (.60, blend(h, u, .5)), (.68, h, "in"), (.80, h), (1.15, a)])
def pound(r):
    """На крыше: на четвереньках бьёт ладонью вниз. Удар на .40."""
    a = crawl_pose(r, .50, .44, (.24, .10), (.10, -.20), (0, -.55, 1)); u = a.copy(); arm(r, u, "r", (.45, .15, 1), (.0, .75, .75), (0, .5, 1)); u.add("chest", -10, 8, 0); look(r, u, (0, -.45, 1)); h = a.copy(); ground(r, h, "r", (-.24, 0, .34)); look(r, h, (.0, -.75, 1)); return lambda t: keys(t, [(0, a), (.27, u, "out"), (.33, u), (.40, h, "in"), (.60, h), (1.0, a)])
def pull(r, T, v):
    """Тащит упавшего за ворот: лицом к нему, согнут, пятится мелкими шагами, на каждом шаге рывок."""
    L = v * T * .62
    def f(t):
        ph = t / T; p = Pose(); w = {s: (ph + o) % 1 for s, o in (("l", 0.), ("r", .5))}; tug = sum(np.exp(-((w[s] - .10) / .07) ** 2) for s in "lr"); sw = np.sin(2 * np.pi * ph); p.move["hips"] = np.array([.018 * sw, -.17 - .02 * tug, -.16 - .02 * tug]); p.add("hips", 34, 3 * sw, 2 * sw).add("spine", 20 - 5 * tug, 0, -2 * sw).add("chest", 14 - 5 * tug, -3 * sw, 0)
        for s, x in (("l", 1), ("r", -1)):
            u = w[s]
            if u < .62: k = u / .62; plant(r, p, s, (x * .12, 0, -.14 - L / 2 + L * k), yaw=x * 12, pitch=20 * (1 - sm(k, 0, .3)), pole=(x * .25, 0, 1))
            else: k = (u - .62) / .38; g = k * k * (3 - 2 * k); plant(r, p, s, (x * .13, .05 * np.sin(np.pi * g), -.14 + L / 2 - L * g), yaw=x * 12, pitch=20 * g, pole=(x * .25, 0, 1))
            palm(r, p, s, (x * .085, .50 + .025 * tug, .40 - .03 * tug), (-x * .15, -.75, .65), (-x * .9, .1, -.1), (x * 1., .1, -.6))
        look(r, p, (.03 * sw, -.45, 1), neck=.45); p["head"] = qmul(p["head"], qaxis((0, 0, 1), 12)); return p
    return f
def faceless(m, only=None):
    r = m.rig; C = {"idle": lambda: clip(m, "idle", 8., idle(r)), "stare": lambda: clip(m, "stare", 12., stare(r)), "walk": lambda: clip(m, "walk", 50 / 60, walk(r, 50 / 60, 1.4), 60, pace=1.4, step=[.02, .44]),
        "gallop": lambda: clip(m, "gallop", 25 / 60, quad(r, 25 / 60, 6.5, (.46, .32, .0, .86), .22, .60, 97., reach=(.18, -.46)), 60, pace=6.5, step=[.0, .11, .21, .28]), "crawl": lambda: clip(m, "crawl", .80, quad(r, .80, 1.2, (.0, .5, .5, .0), .62, .46, 93., reach=(.24, -.48), bounce=.012, flex=3., lift=(.07, .05), head_roll=16., jerky=True), 60, pace=1.2),
        "climb": lambda: clip(m, "climb", 37 / 60, spider(r, 37 / 60, 1.6, .30), 60, pace=1.6, wall=.30), "hang": lambda: clip(m, "hang", 7., window(r), wall=.30, face=1.60), "bang": lambda: clip(m, "bang", 1.4, window(r, True), 60, wall=.30, face=1.60, hit=.40), "peek": lambda: clip(m, "peek", 8.5, peek(r)),
        "attack": lambda: clip(m, "attack", 1.1, attack(r), loop=False, hit=.5), "hit": lambda: clip(m, "hit", .7, hurt(r), 60, loop=False), "die": lambda: clip(m, "die", 1.6, die(r), loop=False),
        "step": lambda: clip(m, "step", 6., step(r)), "mount": lambda: clip(m, "mount", .9, mount(r), loop=False), "fall": lambda: clip(m, "fall", 1.2, fall(r), loop=False, land=.36), "pull": lambda: clip(m, "pull", .9, pull(r, .9, .8), 60, pace=.8), "rise": lambda: clip(m, "rise", .8, rise(r), loop=False), "knock": lambda: clip(m, "knock", 1.15, knock(r), 60, loop=False, hit=.4), "pound": lambda: clip(m, "pound", 1.0, pound(r), 60, loop=False, hit=.4)}
    for n, f in C.items():
        if not only or n in only: f()
