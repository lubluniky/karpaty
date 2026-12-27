"""Клипы Віри: all(rig) -> {имя: клип, "pace": {…}}. Позы — poses.py, шаг — живое движение Mesh2Motion (CC0). Моргание и мелкие скачки глаз добавляет игра (actor.ts, face).
idle стоит, walk идёт, sit сидит, phone с трубкой, hold держит половину, cup держит и смотрит на чашку, getup встаёт, lift и hang берёт и кладёт трубку, take берёт половину (по одному разу, 1,1–1,2 с)."""
import sys, numpy as np
from kit.anim import *; from people import moves; from vira import mocap, poses
GEAR = ("handset", "cord", "ticket")
def show(p, *on):
    """Вещи живут на своих костях; чего в этой позе нет, то сжато в точку."""
    p.scale = {b: (.001,) * 3 for b in GEAR if b not in on}; return p
def wave(t, T, *k): return sum(a * np.sin(2 * np.pi * (n * t / T) + f) for a, n, f in k)
def drift(p, t, T, amp=1., seed=0.):
    """Голова живёт: медленный поворот, лёгкий наклон. Целое число волн на клип, поэтому петля без шва."""
    y = wave(t, T, (2.6, 1, .6 + seed), (1.5, 2, 2.1 + seed), (.5, 5, seed)) * amp; x = wave(t, T, (1.3, 1, 2.4 - seed), (.8, 3, .4 + seed)) * amp; z = wave(t, T, (.9, 1, 1.9 + seed), (.5, 2, .2)) * amp; return p.add("neck", x * .4, y * .4, z * .4).add("head", x * .6, y * .6, z * .6)
def glance(p, t, a, b, yaw, pitch, rise=.35):
    """Взгляд в сторону от a до b секунд."""
    k = np.clip((t - a) / rise, 0, 1) * np.clip((b - t) / (rise * 1.3), 0, 1); k = k * k * (3 - 2 * k); return p.add("neck", pitch * .35 * k, yaw * .35 * k, 0).add("head", pitch * .65 * k, yaw * .65 * k, 0)
def loop(T, fn, fps=30, **ev):
    n = int(round(T * fps)); fr = [fn(i / fps) for i in range(n)]; first = fr[0].copy(); first.scale = fr[0].scale; return dict(dur=n / fps, fps=fps, frames=fr + [first], loop=True, events=ev)
def pull(r, p, s, at, end, bias=(0, 0, 0)):
    """Кисть в точку at, локоть остаётся там, где его держит поза p: рука не выворачивается на границе клипа."""
    W = r.fk(p); a, e, h = (W[f"{b}_{s}"][1] for b in ("upperarm", "forearm", "hand")); u = (h - a) / np.linalg.norm(h - a); pole = (e - a) - ((e - a) @ u) * u; pole = pole / (np.linalg.norm(pole) + 1e-9); r.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", at, pole + np.asarray(bias, float), end=end); return p
def plain(r, p):
    """Руки захвата в те же точки, но нашим решателем: у захвата плечо скручено вокруг оси, и рукав пережимает под плечом."""
    for s, x in (("l", 1), ("r", -1)): W = r.fk(p); r.ik(p, f"upperarm_{s}", f"forearm_{s}", f"hand_{s}", W[f"hand_{s}"][1], (x * .55, -.45, -.75), end=W[f"hand_{s}"][0])
    return poses.untwist(r, p)
def getup(r, T=1.2):
    """Наклон вперёд, руки опёрлись о стол, встала. Кончается первым кадром idle."""
    a, z = poses.sit(r, 0.), poses.stand(r, 0.); k = r.k; fr = []; n = int(round(T * 30)); Wa, Wz = r.fk(a), r.fk(z); ha, hz = Wa["hips"][1], Wz["hips"][1]
    for i in range(n + 1):
        t = i / n; u = np.clip((t - .24) / .60, 0, 1); u = u * u * (3 - 2 * u); lean = np.sin(np.pi * np.clip(t / .80, 0, 1)) ** 1.3; h = (1 - np.clip((t - .42) / .40, 0, 1)) ; h = h * h * (3 - 2 * h); p = blend(a, z, u); p.move["hips"] = a.move["hips"] * (1 - u) + z.move["hips"] * u + np.array([0, 0, .085 * lean]); p.add("hips", 22 * lean).add("spine", 7 * lean).add("chest", 5 * lean).add("neck", -9 * lean).add("head", -14 * lean)
        for s, x in (("l", 1), ("r", -1)): f0, f1 = Wa[f"foot_{s}"][1], Wz[f"foot_{s}"][1]; w = np.clip((t - .10) / .55, 0, 1); w = w * w * (3 - 2 * w); f = f0 * (1 - w) + f1 * w + np.array([0, .018 * np.sin(np.pi * w), 0]); r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", f, (x * .2, .3 * (1 - u), 1), end=slerp(Wa[f"foot_{s}"][0], Wz[f"foot_{s}"][0], w)); hp = Wa[f"hand_{s}"][1] * h + Wz[f"hand_{s}"][1] * (1 - h) + np.array([0, .03 * np.sin(np.pi * h), 0]); pull(r, p, s, hp, slerp(Wa[f"hand_{s}"][0], Wz[f"hand_{s}"][0], 1 - h))
        fr.append(show(poses.untwist(r, p)))
    return dict(dur=T, fps=30, frames=fr, loop=False, events={})
def reach(r, a, z, T, mid, at, item, given, extra=lambda p, t: p, grip=None):
    """Правая рука идёт из позы a в позу z через точку mid (в доле at); вещь item в руке с этой доли (given) или до неё. grip — поворот кисти в точке mid. Крайние кадры — ровно a и z."""
    fr = []; n = int(round(T * 30)); s3 = lambda x: (lambda c: c * c * (3 - 2 * c))(np.clip(x, 0, 1)); A, Z = r.fk(a)["hand_r"], r.fk(z)["hand_r"]; mid = np.asarray(mid, float)
    for i in range(n + 1):
        t = i / n; u = s3(t) if given else s3(t * 1.05); p = blend(a, z, u); p.move["hips"] = a.move["hips"] * (1 - u) + z.move["hips"] * u; extra(p, t)
        if 0 < i < n: w0, w1 = s3(t / at), s3((t - at) / (1 - at)); h = A[1] * (1 - w0) + mid * w0 if t < at else mid * (1 - w1) + Z[1] * w1; h = h + np.array([0, .025, .02]) * np.sin(np.pi * (t / at if t < at else (t - at) / (1 - at))); pull(r, p, "r", h, slerp(A[0], Z[0], s3((t - .1) / .8)) if grip is None else slerp(A[0], grip, w0) if t < at else slerp(grip, Z[0], w1)); poses.untwist(r, p, sides="r")
        on = (t >= at) if given else (t < at); fr.append(show(p, *(item if on else ())))
    for _ in range(4):      # рука почти прямая, и локоть на обратном пути щёлкает: сгладить по времени, крайние кадры на месте
        old = [dict(f) for f in fr]
        for i in range(1, n):
            for q in ("upperarm_r", "forearm_r", "hand_r"): fr[i][q] = slerp(slerp(old[i - 1][q], old[i + 1][q], .5), old[i][q], .5)
    return dict(dur=T, fps=30, frames=fr, loop=False, events={})
CORD = np.array([-.60, poses.TOP + .10, .69])      # аппарат на пульте: tools/places/office.py, рычаг в (12.78, 7.24), она в (13.4, 6.6)
def corded(r, p): p.move["cord"] = CORD - r.pos["cord"]; return p
CRADLE = np.array([-.615, poses.TOP + .185, .555])      # запястье, когда пальцы на трубке
PINCH = .018      # бумага на столько ближе к ладони, чем в покое: пальцы её держат, а не висит перед ними
def pinch(r, p): f = r.pos["fingers_r"] - r.pos["hand_r"]; p.move["ticket"] = -f / np.linalg.norm(f) * PINCH; return p
CARD = np.array([.038, 1.270, .821]), (.342, -.270, .900), (.647, -.627, -.434)      # половина в руке у loner, в осях Віри: середина, куда пальцы, куда ладонь (сквозь бумагу); снято с живой игры
def give(r):
    """Запястье и поворот кисти, при которых её половина (build.py, ticket) ложится точно на его: в миг передачи бумага не прыгает."""
    at, d, n = CARD; d = np.array(d) / np.linalg.norm(d); n = np.array(n) - (np.array(n) @ d) * d; n /= np.linalg.norm(n); L = np.linalg.norm(r.pos["fingers_r"] - r.pos["hand_r"]); w = at - d * (1.62 * L + .022 - PINCH) - n * .030 - np.cross(d, n) * .012
    return w, r.fk(moves.palm(r, poses.stand(r), "r", w, d, n, (-.9, -.9, -.2)))["hand_r"][0]
PHONE = ((10, 10, 24), (0, 10, 0), (0, -10, -8), (2, -18, -8), (-.020, 0, .050), (.19, .7, 1)); TAKE = ((16, 4, 2), (6, 8, 0), (-6, -2, 0), (-9, -2, 0), (0, -.004, .060), (.14, 0, 1))      # таз, ключица, шея, голова в градусах, сдвиг таза, колени
def lean(r, p, t, at, k=1., how=PHONE):
    """До аппарата рукой с места не достать: подаётся вперёд и вправо к середине движения, ступни стоят."""
    F = r.fk(p); b = np.exp(-((t - at) / .24) ** 2) * np.clip(t / .12, 0, 1) * np.clip((1 - t) / .12, 0, 1) * k; h, c, n, d, mv, kn = how; p.move["hips"] = p.move["hips"] + np.array(mv) * b
    [p.add(q, *(np.array(a) * b)) for q, a in (("hips", h), ("clavicle_r", c), ("neck", n), ("head", d))]
    for s, x in (("l", 1), ("r", -1)): r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", F[f"foot_{s}"][1], (x * kn[0], kn[1], kn[2]), end=F[f"foot_{s}"][0])
    return p
def far(r, a, z, at, goal=CRADLE, how=PHONE):
    """Наклон ровно такой, чтобы рука дотянулась с согнутым локтем."""
    L = np.linalg.norm(r.rest("forearm_r")) + np.linalg.norm(r.rest("hand_r"))
    for k in np.arange(.7, 1.51, .05):
        p = blend(a, z, at); p.move["hips"] = (a.move["hips"] + z.move["hips"]) / 2; lean(r, p, at, at, k, how)
        if np.linalg.norm(r.fk(p)["upperarm_r"][1] - goal) < L * .985: break
    W = r.fk(p); u = qrot(W["chest"][0], np.array([0, 1., 0])); print("наклон", round(float(k), 2), "грудь от вертикали, градусов", round(float(np.degrees(np.arccos(u[1]))))); return k
def all(r, only=None):
    out = {}; need = lambda n: not only or n in only; S = lambda t, T, n: float(np.sin(2 * np.pi * n * t / T)); k = r.k
    if need("idle"): out["idle"] = loop(9.6, lambda t: show(glance(drift(poses.stand(r, S(t, 9.6, 2), S(t, 9.6, 1)), t, 9.6), t, 5.6, 7.4, -13, 7)))
    if need("sit"): out["sit"] = loop(9.6, lambda t: show(glance(glance(drift(poses.sit(r, S(t, 9.6, 2)), t, 9.6, .9, 1.), t, 1.2, 3.6, 12, 17), t, 6.0, 7.4, -19, 3)))
    if need("phone"):
        def ph(t): p = show(poses.phone(r, S(t, 8., 2)), "handset", "cord"); return corded(r, p)
        out["phone"] = loop(8., ph)
    if need("hold"): out["hold"] = loop(8., lambda t: show(pinch(r, drift(poses.hold(r, 1.25 * S(t, 8., 2)), t, 8., .55, 2.)), "ticket"))
    if need("cup"): out["cup"] = loop(8.8, lambda t: show(pinch(r, drift(poses.hold(r, 1.25 * S(t, 8.8, 2), 1.), t, 8.8, .45, 3.)), "ticket"))
    if need("getup"): out["getup"] = getup(r)
    cr = CRADLE
    if need("lift"): A, Z = poses.sit(r), poses.phone(r); kl = far(r, A, Z, .42); out["lift"] = reach(r, A, Z, 1.1, cr, .42, ("handset", "cord"), True, lambda p, t: corded(r, lean(r, p, t, .42, kl)))
    if need("hang"): A, Z = poses.phone(r), poses.sit(r); kh = far(r, A, Z, .62); out["hang"] = reach(r, A, Z, 1.1, cr, .62, ("handset", "cord"), False, lambda p, t: corded(r, lean(r, p, t, .62, kh)))
    if need("take"): A, Z = poses.stand(r), poses.hold(r); (gw, gq) = give(r); kt = far(r, A, Z, .38, gw, TAKE); out["take"] = reach(r, A, Z, 1.2, gw, .38, ("ticket",), True, lambda p, t: pinch(r, lean(r, p, t, .38, kt, TAKE)), gq)
    if need("walk"):
        w, gap = mocap.close(mocap.take(r, "walk-female", out=2, lift=.006, head=.6)); mocap.ease_hands(r, w, .85, .3); w = [p.add("spine", 2.5).add("chest", 2.5).add("neck", -1.5).add("head", -1.5).add("upperarm_l", 0, 0, 3).add("upperarm_r", 0, 0, -3) for p in w[:-1]]; [plain(r, p) for p in w]
        w.append(w[0].copy()); [show(p) for p in w]; out["walk"] = dict(dur=(len(w) - 1) / 30, fps=30, frames=w, loop=True, events={}); out["pace"] = {"walk": round(mocap.pace(r, w), 2)}; print("шаг", out["pace"], "стык", round(float(gap), 1))
    return out
if __name__ == "__main__":      # сверка числами: стык петли, рывок, пол под стопами, дотянулись ли кисти
    from vira import human; h = human.make("v"); r = poses.face(h); [r.bone(b, p, r.pos["hand_r"]) for b, p in (("handset", "hand_r"), ("cord", "root"), ("ticket", "hand_r"))]; C = all(r, sys.argv[1].split(",") if len(sys.argv) > 1 else None); C.pop("pace", 0); ang = lambda a, b: np.degrees(2 * np.arccos(min(1, abs(a @ b))))
    for n, at, goal in [x for x in (("lift", .42, CRADLE), ("hang", .62, CRADLE), ("take", .38, give(r)[0])) if x[0] in C]: f = C[n]["frames"]; W = r.fk(f[int(round(at * (len(f) - 1)))]); print(n, "до цели не дотянулась, см:", round(float(np.linalg.norm(W["hand_r"][1] - goal) * 100), 1))
    for n, c in C.items():
        f = c["frames"]; j = max((ang(a.get(b, ID), q.get(b, ID)), b, i) for i, (a, q) in enumerate(zip(f, f[1:])) for b in a); W = [r.fk(p) for p in f[::4]]; low = min(v[f"{b}_{s}"][1][1] - r.pos[f"{b}_{s}"][1] for v in W for b in ("foot", "toe") for s in "lr"); tw = [abs(np.degrees(2 * np.arctan2(*(lambda d, a: (d[:3] @ a, d[3]))(qmul(v[f"hand_{s}"][0], qinv(v[f"forearm_{s}"][0])), (lambda e: e / np.linalg.norm(e))(v[f"hand_{s}"][1] - v[f"forearm_{s}"][1]))))) for v in W for s in "lr"]; tw = max(min(x, 360 - x) for x in tw); kn = [180 - np.degrees(np.arccos(np.clip((lambda a, b: a @ b / np.linalg.norm(a) / np.linalg.norm(b))(v[f"calf_{s}"][1] - v[f"thigh_{s}"][1], v[f"foot_{s}"][1] - v[f"calf_{s}"][1]), -1, 1))) for v in W for s in "lr"]
        print(f"{n:6s} {c['dur']:.2f} с, петля {c['loop']}, стык {max(ang(f[0].get(b, ID), f[-1].get(b, ID)) for b in f[0]):.1f}°, рывок {j[0]:.1f}° {j[1]} кадр {j[2]}, стопа к полу {low * 100:+.1f} см, скрутка запястья до {tw:.0f}°, колено {min(kn):.0f}..{max(kn):.0f}°")
