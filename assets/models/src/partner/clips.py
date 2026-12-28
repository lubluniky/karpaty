"""Клипы напарника: мокап Mesh2Motion (CC0) на нашем скелете и свои позы для скамьи. all(rig, who, only) -> {имя: клип, …, "pace": {…}}.
Имена как в AnimNames игры. hit — секунда касания. Длительности подогнаны под игру: client/src/game/action.ts и data/balance.json."""
import numpy as np
from kit.anim import *; from people import moves; from partner import glb, mocap, sit
EYES = ("lid_l", "lid_r")
def lids(p, k, blink=34.):
    for b in EYES: p[b] = R(k * blink, 0, 0)
    return p
def nopack(p):
    """Рюкзак снят: на скамье за спиной спинка."""
    p.scale = {"pack": (.001,) * 3}; return p
def sockets(r, belt=(-.185, .02, .05)):
    """Гнездо вещи в кулаке: ноль в середине хвата, +Y вещи к большому пальцу (обух топора вверх), -Z (лезвие) от предплечья."""
    r.rot = {}
    for s, x in (("l", 1), ("r", -1)):
        f, h = r.pos[f"fingers_{s}"], r.pos[f"hand_{s}"]; f0 = f - h; f0 = f0 / np.linalg.norm(f0); n0 = np.array([-x * .82, -.35, .10]); n0 = n0 - (n0 @ f0) * f0; n0 /= np.linalg.norm(n0); y = np.cross(f0, n0); y = y if y[2] > 0 else -y; z = -f0; r.bone(f"socket_hand_{s}", f"hand_{s}", h + (f - h) * .92 + n0 * .030); r.rot[f"socket_hand_{s}"] = mat2q(np.stack([np.cross(y, z), y, z], 1))
    r.bone("socket_belt", "hips", r.pos["hips"] + np.array(belt) * r.k)      # вещь на поясе: справа, поверх одежды, +Y вверх, +Z вперёд
    return r
def pack(fr, loop, **ev): return dict(dur=(len(fr) - 1) / 30, fps=30, frames=fr, loop=loop, events=ev)
def lean(r, p0, down=0., fwd=0., pitch=0., chest=0., yaw=0.):
    """Наклониться из стойки p0, не сдвинув стоп."""
    W0 = r.fk(p0); p = p0.copy(); p.move["hips"] = p.move["hips"] + np.array([0, -down, fwd]); p["hips"] = qmul(R(pitch, yaw, 0), p0["hips"]); p.add("spine", chest * .5, yaw * .4).add("chest", chest * .5, yaw * .4).add("neck", -.5 * (pitch + chest) * .6).add("head", -.5 * (pitch + chest) * .5)
    for s, x in (("l", 1), ("r", -1)): r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", W0[f"foot_{s}"][1], (x * .22, 0, 1), end=W0[f"foot_{s}"][0])
    return p
def grab(rg, p, **h):
    """Ладони в точки: l=(где, пальцы, ладонь, сгиб). Точки в метрах для роста 1,75."""
    k = rg.k; fg = {}
    for s, (at, d, n, c) in h.items(): mocap.reach(rg, p, s, np.array(at) * k, d, n); fg[s] = c
    q = mocap.hands(rg, Pose(), fg.get("l", "rest"), fg.get("r", "rest"))
    for s in h:
        for b in ("fingers", "grip", "thumb"): p[f"{b}_{s}"] = q[f"{b}_{s}"]
    return p
def moves_(ks, dur, loop): return [keys(min(i / 30, dur), ks) for i in range(int(round(dur * 30)) + 1)]
# источник, петля, настройки mocap.take, события
SRC = dict(run=("jog", True, dict(out=4, fing="soft", b=34 / 30), {}), crouch=("crouch-walk", True, dict(out=4, fing="soft"), {}), revive=("fixing-kneeling", True, dict(out=4, fing="hold", a=.9, b=5.5), {}), talk=("idle-talking", True, dict(out=5, lift=.02), {}), hit=("hit-chest", False, dict(out=5, fing="soft"), {}))
WALK = dict(m="walk-relaxed", f="walk-female")
def all(r, who, only=None):
    from partner import who as people; who = "m" if people.load(who)["male"] else "f"      # клипов два набора: мужской и женский
    out, pc = {}, {}; k = r.k; need = lambda *n: not only or any(x in only for x in n); say = lambda n, fr, t="": print(f"{n:8s} {(len(fr) - 1) / 30:.2f} с {t}")
    src_ = dict(SRC); src_.update({n: (n[1:], False, dict(out=3), {}) for n in only or () if n[0] == "@"})      # @имя — посмотреть источник как есть
    for n, (s, loop, kw, ev) in src_.items():
        if only and n not in only: continue
        fr = mocap.take(r, s, **kw); gap = 0.
        if n == "revive": fr = mocap.cut(fr, 2.4)
        if n == "crouch": [p.add("chest", -8).add("neck", -16).add("head", -24) for p in fr]      # крадётся и смотрит вперёд, а не в землю
        if loop: fr, gap = mocap.close(fr, 10 if n == "revive" else 6)
        if n == "run": fr = mocap.tuck(r, mocap.soften(fr), .25, .26)
        if n == "hit": fr = mocap.tuck(r, fr, loop=False)
        if n in ("crouch", "talk"): fr = mocap.tuck(r, fr, .235, .25)
        if n in ("run", "crouch") or n[0] == "@": pc[n] = round(mocap.pace(r, fr), 2)
        out[n] = pack(fr, loop, **ev); say(n, fr, f"{s}, стык {gap:.1f}°" + (f", шаг {pc[n]} м/с" if n in pc else ""))
    # стойка: спокойные кисти, дыхание, голова живёт
    st, gap = mocap.close(mocap.take(r, "idle-a", out=6, lift=.028)); st = mocap.tuck(r, st, .215, .225); mocap.ease_hands(r, st, .9); st = mocap.tuck(r, st, .215, .225); calm = st[0].copy(); idle = (st[:-1] * 3) + [st[0]]; idle = mocap.hang(r, mocap.sway(r, [p.copy() for p in idle]), **(dict(out=.14, fwd=11., side=3.2) if who == "m" else {}))
    if need("idle"): out["idle"] = pack(idle, True); say("idle", idle, f"стык {gap:.1f}°")
    if need("walk", "carry"):
        w0, gap = mocap.close(mocap.take(r, WALK[who], out=3, lift=.01)); mocap.ease_hands(r, w0, .75, .35); w1, _ = mocap.close(mocap.take(r, "run-female", out=4, fing="soft")); w = mocap.belt(r, mocap.gait(r, w0, w1, .5), **(dict(y=1.05, z=.32, out=-.12) if who == "m" else dict(y=.99))); w = mocap.hang(r, w, tilt=-48., out=.12, k=.85)      # в игре шаг 3,2 м/с: это уже трусца
        if need("walk"): out["walk"] = pack(w, True); pc["walk"] = round(mocap.pace(r, w), 2); say("walk", w, f"шаг {pc['walk']} м/с, стык {gap:.1f}°")
        if need("carry"):      # полено поперёк живота на обеих руках (в гнезде оно вдоль нормали ладони): ноги от шага, корпус чуть назад
            c = []
            for p in mocap.gait(r, w0, w1, .3):
                p.add("spine", -3).add("chest", -4).add("neck", 3).add("head", 3); W = r.fk(p); q, o = W["chest"]; h = {}
                for s, x in (("l", 1), ("r", -1)): h[s] = ((o + qrot(q, np.array([x * .08, -.255, .315]) * k)) / k, qrot(q, (-x * .12, .12, 1)), qrot(q, (-x, 0, -x * x * .05)), (30, 42, 30))
                p = grab(r, p, **h); [mocap.reach(r, p, s, np.array(h[s][0]) * k, h[s][1], h[s][2], pole=(0, -.5, -1)) for s in "lr"]; c.append(p)      # локти назад, а не в стороны
            out["carry"] = pack(c, True); pc["carry"] = round(mocap.pace(r, c), 2); say("carry", c, f"шаг {pc['carry']} м/с")
    if need("chop", "attack"):      # в игре удар раз в 0,70 с, касание на 0,29; начало у плеча, чтобы из стойки руки не шли крыльями
        m = mocap.tool(r, mocap.take(r, "mining", out=2, fing="fist")); m, _ = mocap.close(m); T = (len(m) - 1) / 30
        if need("chop"): out["chop"] = pack(mocap.warp(m, [(0, 1.08), (.17, T + .33), (.29, T + .60), (.37, T + .69), (.70, T + 1.08)]), True, hit=.29); say("chop", out["chop"]["frames"], f"источник {T:.2f} с")
        if need("attack"): out["attack"] = pack(mocap.warp(m, [(0, 1.12), (.13, T + .36), (.23, T + .60), (.32, T + .72), (.62, T + 1.05)]), False, hit=.23)
    if need("stoke"):      # полено в топку: взял к поясу, толкнул вперёд; игра даёт 0,6 с, касание на 0,32
        H = lambda x, z, y: dict(r=((-.06, y, z), (.10, .93, .25), (.05, -.25, .95), "hold"), l=((.01, y - .065, z + .12), (-.75, .10, .60), (0, 1, -.1), "soft"))      # полено в гнезде лежит вдоль нормали ладони: правая толкает сзади, левая держит снизу
        a, b, c = grab(r, lean(r, calm, .07, -.02, 9, 9), **H(0, .32, .96)), grab(r, lean(r, calm, .12, -.04, 16, 12, -6), **H(0, .28, .84)), grab(r, lean(r, calm, .14, .10, 24, 16, 4), **H(0, .70, .80)); out["stoke"] = pack(moves_([(0, a), (.17, b), (.32, c, "in"), (.38, c), (.60, a)], .60, True), True, hit=.32)
    if need("pull"):       # рычаг перед грудью: рука уже на ручке, рывок на себя; игра даёт 0,35 с
        a = grab(r, lean(r, calm, .02, .05, 7, 7, 10), r=((-.13, 1.31, .66), (.10, .35, 1), (.1, -1, .45), "fist")); b = grab(r, lean(r, calm, .05, -.08, -7, -5, -16), r=((-.20, 1.16, .20), (.10, .45, 1), (.1, -1, .55), "fist")); out["pull"] = pack(moves_([(0, a), (.05, a), (.27, b, "io"), (.40, b), (.80, a)], .80, True), True, hit=.27)
    if need("build"):      # доска и ставень: левая прижала, правая бьёт дважды; игра даёт 0,8..1,6 с, первое касание на 0,3 доли
        L_ = ((.17, 1.24, .47), (-.30, 1, .20), (-.1, -.15, 1), "open"); U = lambda y, z, d, *a_: grab(r, lean(r, calm, .06, .02, *a_), l=L_, r=((-.17, y, z), d, (1, .05, .15), "fist"))
        a, b = U(1.47, .27, (.05, .95, .45), 5, 4, -8), U(1.27, .45, (.10, .12, 1), 11, 8, 4); out["build"] = pack(moves_([(0, a), (.10, a), (.24, b, "in"), (.29, b), (.46, a), (.50, a), (.64, b, "in"), (.69, b), (.80, a)], .80, True), True, hit=.24)
    if need("saw"):        # двуручная пила на поваленном дереве: ручка стоит, полотно вперёд (в гнезде это -Z), обе руки на ручке, тянет корпусом
        G = lambda p, y, z: grab(r, p, r=((-.028, y, z), (.06, -.10, 1), (1, .0, -.04), "fist"), l=((.028, y - .085, z - .01), (-.06, -.02, 1), (-1, .0, -.04), "fist"))
        a, b = G(lean(r, calm, .13, .07, 26, 14, 0), .86, .66), G(lean(r, calm, .11, -.09, 12, 8, 0), .90, .27); out["saw"] = pack(moves_([(0, a), (.40, b, "io"), (.46, b), (.86, a, "io"), (.92, a)], .92, True), True, hit=.40)
    if need("gather"):     # поднять, открыть, тронуть: рука вперёд-вниз
        a = grab(r, lean(r, calm, .12, .05, 26, 16, 10), r=((-.10, .74, .52), (.05, -.55, .85), (.15, -.85, -.5), "hold")); b = grab(r, lean(r, calm, .02, 0, 6, 5, 2), r=((-.12, 1.02, .34), (.35, .1, .9), (.5, .8, 0), "soft")); out["gather"] = pack(moves_([(0, calm), (.18, a, "out"), (.26, a), (.48, b), (.80, calm)], .80, False), False, hit=.18)
    if need("climb"):      # лестница: перекладины в 0,29 м перед осью тела у обоих, рука и нога накрест, вверх ведёт игра
        fr, T = [], 18; F0 = r.fk(calm); ez = lambda u: u * u * (3 - 2 * u)
        def beat(u, lo, hi, z, off):      # .6 круга держится и уезжает вниз вместе с перекладиной, .4 — отпустил, перехватил выше
            u %= 1.; return (hi + (lo - hi) * u / .6, z, 0.) if u < .6 else (lo + (hi - lo) * ez((u - .6) / .4), z - off * np.sin(np.pi * (u - .6) / .4), np.sin(np.pi * (u - .6) / .4))
        for i in range(T):
            u = i / T; w = np.sin(2 * np.pi * (u - .05)); p = calm.copy(); p.move["hips"] = p.move["hips"] + np.array([-.02 * w, -.05 + .012 * np.cos(4 * np.pi * u), -.05]) * k; p["hips"] = R(7, 5 * w, 3 * w); p.add("spine", 1, -4 * w).add("chest", -3, -6 * w).add("neck", -9, 3 * w).add("head", -13, 4 * w); h = {}
            for s, x, o in (("r", -1, 0.), ("l", 1, .5)):
                y, z, m = beat(u + o, 1.30, 1.74, .29 / k, .10); h[s] = ((x * .15, y, z - .02), (-x * .10, 1, .35 - .5 * m), (-x * .05, -.35, 1), "hold" if m > .5 else "fist")
            p = grab(r, p, **h)
            for s, x, o in (("r", -1, .5), ("l", 1, 0.)):      # носок на перекладине, пятка чуть ниже, колено наружу
                y, z, m = beat(u + o, .10, .50, .15, .13); r.ik(p, f"thigh_{s}", f"calf_{s}", f"foot_{s}", np.array([x * .11, y + .085, z]) * k, (x * .45, .1, 1), end=qmul(R(-6 + 26 * m, x * 12, 0), F0[f"foot_{s}"][0]))
            fr.append(p)
        out["climb"] = pack(fr + [fr[0].copy()], True); say("climb", out["climb"]["frames"])
    if need("point"):
        a = grab(r, lean(r, calm, 0, .02, 1, 3, 10), r=((-.20, 1.44, .66), (-.04, .06, 1), (.35, -1, 0), (6, 8, 30))); fr = mocap.sway(r, [a.copy() for _ in range(91)], 1., .25, 1); out["point"] = pack(fr, True)
    if need("down"):       # подкосились ноги, лёг лицом вниз; дальше держим последний кадр
        out["down"] = pack(mocap.warp(mocap.take(r, "death-a", out=4, fing="rest"), [(0, 1.30), (.38, 2.25), (.85, 3.05), (1.20, 3.65), (1.70, 4.60)]), False); say("down", out["down"]["frames"])
    sits = lambda t, k_=1.: nopack(mocap.hands(r, sit.awake(r, t), "rest")); slp = lambda t, e=1.: nopack(mocap.hands(r, lids(sit.sleep(r, t), e), "soft"))
    if need("sit"): out["sit"] = glb.clip(3.8, sits)
    if need("sleep"): out["sleep"] = glb.clip(4.6, slp)
    if need("wake"):       # вздрогнул, голова пошла вверх, глаза открылись не сразу, глянул в окно, потом прямо. Начало — сон, конец — sit
        look_ = nopack(mocap.hands(r, sit.awake(r, 0.), "rest")); moves.look(r, look_, (.75, .02, 1), neck=.45, up=(.03, 1, 0)); up_ = nopack(mocap.hands(r, sit.awake(r, .95), "rest")); moves.look(r, up_, (.22, -.20, 1), neck=.45, up=(.16, 1, .02)); K_ = [(0, slp(0)), (.35, slp(0)), (.50, blend(slp(0), up_, .16), "out"), (1.05, up_), (1.65, look_), (2.05, look_), (2.75, sits(0))]
        def wk(t): p = keys(t, K_); e = np.interp(t, [0, .45, .62, .72, .86, 1.0, 1.12, 1.3, 1.42, 1.52, 2.75], [1, 1, .62, .9, .45, .55, .12, .06, .95, 0, 0]); return nopack(lids(p, float(e)))
        out["wake"] = glb.clip(2.75, wk, loop=False)
    try: from partner import gifts      # клипы способностей (хозяин hands)
    except ImportError: gifts = None
    if gifts: gifts.add(r, who, out, need)
    if pc: out["pace"] = pc
    return out
