"""Loner: свои клипы на скелете безликого. python build.py -> out/loner.glb и .json   (запуск: assets/models/src/loner/rebuild)
Сетки и карт в файле нет: игра берёт их у faceless (json: like), а чужих клипов не берёт. Усталый: ни рывков, ни дёрганий головой, всё медленно.
Правая рука держит светлую бумагу; где она лежит относительно пальцев, записано в json (card)."""
import hashlib, json, os, struct, subprocess, sys, numpy as np
from kit.anim import *; from people import rig as RG, moves as mv
from people.moves import sm
SRC = "assets/models/faceless.glb"; b = open(SRC, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); N = g["nodes"]; par = {c: i for i, q in enumerate(N) for c in q.get("children", [])}
ok = [i for i, q in enumerate(N) if q.get("name") and not q["name"].startswith("lod")]; r = Rig(); world = lambda i: np.array(N[i].get("translation", (0, 0, 0)), float) + (world(par[i]) if i in par else 0)
for i in ok: assert not N[i].get("rotation"), "кость в покое повёрнута"; r.bone(N[i]["name"], N[par[i]]["name"] if i in par else None, world(i))
r.hint = RG.HINT; r.k = 1.; TAU = 2 * np.pi; mix = lambda a, b, k: np.asarray(a, float) * (1 - k) + np.asarray(b, float) * k
rest = hashlib.sha256(json.dumps([[q, *np.round(r.pos[q], 4).tolist()] for q in r.names]).encode()).hexdigest()[:16]
# ---- кисть ----
P = r.pos; f0 = P["fingers_r"] - P["hand_r"]; f0 /= np.linalg.norm(f0); n0 = np.array([.82, -.35, .10]); n0 -= (n0 @ f0) * f0; n0 /= np.linalg.norm(n0); side = np.cross(f0, n0)      # пальцы, ладонь, поперёк ладони
CARD = (.090, .011, .016); CW = 20.      # середина бумаги от костяшек вдоль пальцев, в сторону ладони и к большому пальцу, метры; на сколько градусов согнуты пальцы
def pinch(p, k=1.): p["fingers_r"] = qaxis(side, CW * k); th = P["thumb_r"]; p["thumb_r"] = qmul(qaxis(side, 24 * k), qaxis(n0, 44 * k)); return p
def soft(p): p["fingers_l"] = qaxis(np.cross(P["fingers_l"] - P["hand_l"], np.array([-.82, -.35, .10])), 14); return p
card_q = mat2q(np.stack([side, n0, np.cross(side, n0)], 1))      # вещь лежит плашмя: её Y — в ладонь
# ---- тело ----
def tired(p, bow=1.):
    """Та же осанка, что у безликого (плечо ниже, голова склонена), но без его рывков: спина чуть круглее, лицо к полу."""
    return p.add("spine", 2.5 * bow, 0, 0).add("chest", 3.5 * bow, 0, 0).add("neck", 5 * bow, 0, 0).add("head", 5 * bow, 0, 0)
def breath(p, b): return p.add("chest", -.9 * b, 0, 0).add("clavicle_l", 0, 0, 1.1 * b).add("clavicle_r", 0, 0, -1.1 * b).add("neck", .5 * b, 0, 0)
def stood(w=0., bow=1.):
    """w — на какую ногу опёрся, −1…1."""
    p = mv.stand(r, width=.085, drop=.012 + .004 * abs(w)); p.move["hips"] = p.move["hips"] + np.array([.014 * w, 0, 0])
    for s, x in (("l", 1), ("r", -1)): mv.plant(r, p, s, (x * .085, 0, -.02), yaw=x * 8, pole=(x * .15, 0, 1))
    return soft(tired(mv.wrong(p), bow))
def hold(p, at, dirn, pal, w=1.):
    """Правая рука: запястье в at (метры от корня), пальцы по dirn, ладонь по pal. w — доля от висящей руки."""
    q = p.copy(); mv.palm(r, q, "r", at, dirn, pal, (-.35, -1, -.25)); pinch(q)
    for s in ("upperarm_r", "forearm_r", "hand_r", "fingers_r", "thumb_r"): p[s] = slerp(p.get(s, ID), q[s], w)
    return p
CARRY = ((-.165, 1.140, .265), (.42, .74, .52), (.34, .36, -.86))      # перед грудью, бумагой вперёд: видно тому, к кому идёт
GIVE = ((-.075, 1.235, .415), (.10, .04, 1.), (.72, .68, -.18))       # ладонь вверх и вбок (вещь видно и сверху, и сбоку), на высоте груди, пальцы на полметра впереди
def idle(t): b = np.sin(TAU * t / 5); return breath(stood(np.sin(TAU * t / 10)), b)
def stare(t): b = np.sin(TAU * t / 5); return hold(breath(stood(0.), b), np.array(CARRY[0]) + [0, .003 * b, 0], *CARRY[1:])
T, V, ST, BACK = 1.08, 1.05, .64, .03; L = V * T * ST      # BACK — нога впереди выносится меньше, чем остаётся сзади: иначе не хватает её длины
def walk(t):
    """Идёт, как в мокром: стопы почти не поднимает, корпус впереди ног, руки не машут."""
    ph = t / T; c = TAU * ph; sway = np.sin(c - .3); p = Pose(); p.move["hips"] = np.array([.020 * sway, -.060 - .014 * np.cos(2 * c - .2), 0]); p.add("hips", 3, 3.5 * np.cos(c), 1.8 * sway).add("spine", 2.5, 0, -1.6 * sway).add("chest", 1.5, -3.5 * np.cos(c), -1.2 * sway)
    for s, x, o in (("l", 1, 0.), ("r", -1, .5)):
        u = (ph + o) % 1
        if u < ST: k = u / ST; mv.plant(r, p, s, (x * .078, 0, L / 2 - BACK - L * k), yaw=x * 9, pitch=-7 * (1 - sm(k, 0, .22)) + 27 * sm(k, .66, 1.), pole=(x * .12, 0, 1))
        else: k = (u - ST) / (1 - ST); e = k * k * (3 - 2 * k); mv.plant(r, p, s, (x * (.078 + .012 * np.sin(np.pi * e)), .030 * np.sin(np.pi * e), -L / 2 - BACK + L * e), yaw=x * 9, pitch=27 * (1 - sm(k, 0, .7)) - 7 * sm(k, .7, 1.), pole=(x * .12, 0, 1))
    lag = np.sin(c + np.pi - .9)
    for s in "lr": mv.arm(r, p, s, (.10, -1, .02 + .045 * lag * (s == "l")), (.03, -1, .12 + .07 * lag * (s == "l")), (-.02, -1, .14 + .08 * lag * (s == "l")))
    mv.wrong(p); tired(p, .35); p.add("neck", 0, 1.8 * np.cos(c), 0).add("head", 1.2 * np.cos(2 * c - 1.1), 1.7 * np.cos(c), 0); return hold(soft(p), np.array(CARRY[0]) + [.012 * sway, -.050 - .010 * np.cos(2 * c - .8), .012 * np.cos(c)], *CARRY[1:])
REACH, KEEP = .75, .55
def give(t, b=0.):
    """Протягивает: рука впереди к .75 с, корпус чуть подаётся следом, голова поднимается последней. Дальше держит, рука понемногу тяжелеет."""
    k = sm(t, 0., REACH); h = sm(t, .15, 1.05); p = stood(0., 1 - .55 * h); breath(p, np.sin(TAU * t / 5)); p.add("spine", 3 * k, 5 * k, 0).add("chest", 2 * k, 6 * k, 0).add("neck", -3 * k, -5 * k, 0).add("head", -2 * h, -5 * k, 0); sag = .012 * sm(t, 1., 2.4)
    return hold(p, mix(CARRY[0], GIVE[0], k) + [0, .02 * np.sin(np.pi * k) - sag, 0], mix(CARRY[1], GIVE[1], k), mix(CARRY[2], GIVE[2], k))
def lower(t):
    """Рука ещё полсекунды ждёт, пока возьмут, и пустая опускается. Конец — первый кадр idle."""
    k = sm(t, KEEP, 2.1); a = give(2.); e = idle(0.); h = sm(t, KEEP + .2, 2.6); p = blend(a, e, h); q = Pose(); w = sm(t, KEEP, 2.2); drop = mix(GIVE[0], (-.29, .95, .12), k)
    q = blend(a, e, h); mv.palm(r, q, "r", drop, mix(GIVE[1], (.02, -1, .35), k), mix(GIVE[2], (1, -.1, .1), k), (-.35, -1, -.25)); m = sm(t, 1.5, 2.4)
    for s in ("upperarm_r", "forearm_r", "hand_r"): p[s] = slerp(q[s], e[s], m)
    for s in ("fingers_r", "thumb_r"): p[s] = slerp(a[s], e.get(s, ID), sm(t, KEEP - .1, 1.4))
    return p
CL = {"idle": (10., idle, 1, {}), "stare": (5., stare, 1, {}), "walk": (T, walk, 1, {"pace": V, "step": [.02, round(T / 2 + .02, 2)]}), "give": (2.4, give, 0, {"hit": REACH}), "lower": (2.8, lower, 0, {})}
def bake(name):
    """Кадры клипа с полами пальто; рядом печатает, что в нём мерили."""
    d, fn, loop, ev = CL[name]; F = 15 if name in ("idle", "stare") else 30; m = int(round(d * F)); fr = [fn(i / m * d) for i in range(m + 1)]; post = mv.coatfall(r); post.loop = bool(loop); fr = post(fr[:-1], F) if loop else post(fr, F); fr = fr + [fr[0].copy()] if loop else fr
    W = [r.fk(p) for p in fr]; ang = max(np.degrees(2 * np.arccos(min(1, abs(a.get(q, ID) @ b.get(q, ID))))) for a, b in zip(fr, fr[1:]) for q in r.names if not q.startswith("coat")); H = [w["hand_r"][1] for w in W]; C = [w["fingers_r"][1] + qrot(w["fingers_r"][0], f0 * CARD[0]) for w in W]
    print(name, "кадров", len(fr), "самый быстрый поворот кости, °/с: %.0f" % (ang * m / d), "| запястье", H[0].round(3), H[-1].round(3), "| бумага", C[0].round(3), C[-1].round(3), flush=True); return name, dict(dur=d, fps=m / d, frames=fr, loop=bool(loop), events=ev)
if __name__ == "__main__":
    from multiprocessing import Pool
    with Pool(len(CL)) as q: out = dict(q.imap(bake, CL))
    # Концы и начала клипов, которые идут подряд, должны совпасть.
    far = lambda a, b: max(np.linalg.norm(r.fk(a)[q][1] - r.fk(b)[q][1]) for q in r.names if not q.startswith("coat")) * 1e3
    print("стыки, мм: stare-give %.1f, give(2)-lower %.1f, lower-idle %.1f" % (far(stare(0), give(0)), far(give(2.), lower(0)), far(lower(2.8), idle(0))))
    raw, path = "out/loner-raw.glb", "out/loner.glb"; at = f0 * CARD[0] + n0 * CARD[1] + side * CARD[2]
    B = bytearray(); views, acc = [], []
    def ac(a, typ, mm=False):
        a = np.ascontiguousarray(a, np.float32); views.append({"buffer": 0, "byteOffset": len(B), "byteLength": a.nbytes}); B.extend(a.tobytes()); acc.append({"bufferView": len(views) - 1, "componentType": 5126, "count": len(a), "type": typ, **({"min": [float(a.min())], "max": [float(a.max())]} if mm else {})}); return len(acc) - 1
    nodes = [{"name": q, "translation": r.rest(q).tolist(), "children": [r.names.index(c) for c in r.names if r.par[c] == q]} for q in r.names]; [q["children"] or q.pop("children") for q in nodes]; anims = []
    for name, c in out.items():
        fr = c["frames"]; tm = ac(np.arange(len(fr)) / c["fps"], "SCALAR", True); sa, ch = [], []
        for i, q in enumerate(r.names):
            v = np.array([p.get(q, ID) for p in fr], float); s = np.cumprod(np.r_[1., np.where((v[1:] * v[:-1]).sum(1) < 0, -1., 1.)]); v = v * s[:, None]; v /= np.linalg.norm(v, axis=1)[:, None]
            sa.append({"input": tm, "output": ac(v, "VEC4"), "interpolation": "LINEAR"}); ch.append({"sampler": len(sa) - 1, "target": {"node": i, "path": "rotation"}})      # все кости во всех клипах: иначе при переходе останется чужой поворот
            d = np.array([p.move.get(q, (0, 0, 0)) for p in fr], float)
            if q == "hips" or np.abs(d).max() > 1e-5: sa.append({"input": tm, "output": ac(d + r.rest(q), "VEC3"), "interpolation": "LINEAR"}); ch.append({"sampler": len(sa) - 1, "target": {"node": i, "path": "translation"}})
        anims.append({"name": name, "samplers": sa, "channels": ch})
    j = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(B)}], "animations": anims}; t = json.dumps(j).encode(); t += b" " * (-len(t) % 4)
    open(raw, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(t) + len(B)) + struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(B), 0x4E4942) + bytes(B))
    q = subprocess.run([os.environ["KIT"] + "/gltfpack", "-i", raw, "-o", path, "-kn", "-cc", "-at", "16", "-ar", "12", "-af", "30"], capture_output=True, text=True); print((q.stdout + q.stderr)[-500:]); assert q.returncode == 0; os.remove(raw)
    x = open(path, "rb").read(); m = struct.unpack("<I", x[12:16])[0]; h = json.loads(x[20:20 + m]); assert {q.get("name") for q in h["nodes"]} >= set(r.names), "gltfpack потерял кости"; print("кости на месте, клипов", len(h["animations"]))
    json.dump({"id": "loner", "like": "faceless", "rest": rest, "tris": [0], "clips": {k: {"dur": round(c["dur"], 3), "loop": c["loop"], **c["events"]} for k, c in out.items()}, "pace": {"walk": V}, "height": 1.77, "melt": 0, "fade": .4, "card": {"bone": "fingers_r", "at": at.round(4).tolist(), "turn": card_q.round(5).tolist()}, "bytes": os.path.getsize(path)}, open("out/loner.json", "w"), ensure_ascii=False, indent=1); print("готово", os.path.getsize(path))
