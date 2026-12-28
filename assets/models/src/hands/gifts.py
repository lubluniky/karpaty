"""Клипы способностей от первого лица -> assets/models/hands-gifts.glb: только кости и движение, без сетки и картинок. Скелет тот же, что у hands.glb, поэтому руки ради нового клипа не перепекаем.
  . assets/models/src/kit/on; . assets/models/src/hands/src; python assets/models/src/hands/gifts.py
В json: clips — длительность и hit (секунда щелчка), parts — ходы подвижных частей вещи: {клип: {часть: [[секунда, доля], …]}}, mv — ось и угол при доле 1 (как у вещей мира). glow — жар внутри вещи."""
import json, struct, subprocess; from hand import *; from make import rig2; from clips import Two, key, track, grip, mixg, item, sway, ease, V3, MX, unit; from kit.anim import ID, mat2q
OUT = os.environ.get("OUT", "out/hands-gifts.glb")
class Reel:
    """Клипы без модели."""
    def __init__(s, rig): s.rig, s.clips, s.parts, s.all, s.two = rig, {}, {}, 0., None
    def clip(s, name, dur, fn, loop=False, fps=30, parts=None, **ev):
        s.two.worst = 0.
        n = int(round(dur * fps)) + 1; fr = [fn(min(i / fps, dur)) for i in range(n)]
        if loop: fr[-1] = fr[0].copy()
        s.clips[name] = dict(dur=(n - 1) / fps, fps=fps, frames=fr, loop=loop, events=ev)
        if parts: s.parts[name] = parts
        print(f"{name:14s} {dur:.2f} с, сгиб запястья {s.two.worst:.1f}"); s.all = max(s.all, s.two.worst)
    def save(s, path, extras):
        B = bytearray(); views, acc, anims = [], [], []; F4 = np.float32
        def ac(a, typ, ct, norm=False, mm=False):
            a = np.ascontiguousarray(a)
            while len(B) % 4: B.append(0)
            views.append({"buffer": 0, "byteOffset": len(B), "byteLength": a.nbytes}); B.extend(a.tobytes()); acc.append({"bufferView": len(views) - 1, "componentType": ct, "count": len(a), "type": typ, **({"normalized": True} if norm else {}), **({"min": [float(a.min())], "max": [float(a.max())]} if mm else {})}); return len(acc) - 1
        N = [{"name": b, "translation": [float(x) for x in s.rig.rest(b)], "children": []} for b in s.rig.names]; roots = []
        for i, b in enumerate(s.rig.names): (N[s.rig.names.index(s.rig.par[b])]["children"] if s.rig.par[b] else roots).append(i)
        [n.pop("children") for n in N if not n["children"]]
        for cn, c in s.clips.items():
            fr = c["frames"]; tm = ac(np.arange(len(fr), dtype=F4) / c["fps"], "SCALAR", 5126, mm=True); sm, ch = [], []
            for i, b in enumerate(s.rig.names):
                q = np.array([f.get(b, ID) for f in fr], float); mv = np.array([f.move.get(b, (0, 0, 0)) for f in fr], float)
                for j in range(1, len(q)):
                    if q[j] @ q[j - 1] < 0: q[j] = -q[j]
                q /= np.linalg.norm(q, axis=1)[:, None]; one = lambda a: a[:1] if np.abs(a - a[0]).max() < 1e-6 else a      # неподвижному хватит одного ключа: общий путь three его держит
                for a, path_, typ in ((q, "rotation", "VEC4"), (mv + s.rig.rest(b), "translation", "VEC3")):
                    if path_ == "translation" and np.abs(mv).max() < 1e-7 and s.rig.par[b]: continue
                    k = one(a); t = tm if len(k) > 1 else ac(np.zeros(1, F4), "SCALAR", 5126, mm=True); o = ac(np.round(k * 32767).astype(np.int16), typ, 5122, True) if path_ == "rotation" else ac(k.astype(F4), typ, 5126); sm.append({"input": t, "output": o, "interpolation": "LINEAR"}); ch.append({"sampler": len(sm) - 1, "target": {"node": i, "path": path_}})
            anims.append({"name": cn, "samplers": sm, "channels": ch})
        g = {"asset": {"version": "2.0", "generator": "karpaty gifts"}, "scene": 0, "scenes": [{"nodes": roots}], "nodes": N, "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": 0}], "animations": anims}
        while len(B) % 4: B.append(0)
        g["buffers"][0]["byteLength"] = len(B); j = json.dumps(g, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4); os.makedirs(os.path.dirname(path) or ".", exist_ok=True); open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B))
        json.dump({"id": "hands-gifts", "clips": {k: {"dur": round(c["dur"], 3), "loop": c["loop"], **c["events"]} for k, c in s.clips.items()}, "parts": s.parts, **extras}, open(path[:-4] + ".json", "w"), ensure_ascii=False, indent=1); print("готово", path, os.path.getsize(path) // 1024, "КБ", list(s.clips))
def lift(g, **k):
    """Тот же хват с другим большим пальцем: прибавки к (подъём, поворот, крен, сгиб, кончик)."""
    a = np.array(g[0]["thumb"], float) + np.array(k.get("thumb", (0,) * 5), float); return {**g[0], "thumb": tuple(a)}, g[1], g[2]
def fore(k):
    """Вещь, которая смотрит туда же, куда большой палец: перёд файла (-Z) вдоль него."""
    z, u = -k["thumb"], k["up"]; return mat2q(np.stack([np.cross(u, z), u, z], 1))
def mir(k): return {a: (v * MX if a in ("at", "thumb", "wrist", "elbow", "up") else v) for a, v in k.items()}
def holds(M, T, H):
    """Свободная рука держит вещь у нижнего края, пока ждёт ответа: одна поза на каждую сторону. grip — вещь в осях корня, кисть — в осях вещи, пальцы — в осях родителя."""
    out = {}
    for n, (g, k, q, off) in H.items():
        for sd in "rl":
            kk = dict(k if sd == "r" else mir(k)); p = T.hand(kk, g, sd); P = T.pose(p if sd == "r" else None, p if sd == "l" else None, (kk["at"] + off(kk), q(kk, sd))); r4 = lambda a: [round(float(x), 5) for x in a]; o = {}
            for b in M.rig.names:
                if b.endswith("_" + sd) and not b.startswith("socket"): o[b] = r4(P.get(b, ID)) + (r4(P.move.get(b, V3(0, 0, 0)) + M.rig.rest(b)) if b.startswith("hand") else [])
            out.setdefault(n, {})[sd] = {"grip": r4(P["grip"]) + r4(P.move.get("grip", V3(0, 0, 0)) + M.rig.rest("grip")), "b": o}
    return out
def ramp(ks, t): return float(np.interp(t, [k[0] for k in ks], [k[1] for k in ks]))
def gifts(M, h):
    T = M.two = Two(h, M.rig)
    # ---- Остап: грелка в кулаке, большой палец на язычке. Откинул крышку от себя, протянул жар вперёд, закрыл ----
    wg = grip(h, .0342, True); up = lift(wg, thumb=(-16, 6, 0, -14, -26)); low = key((.21, -.58, -.33), (-.30, .88, .36), (.40, -.42, .82), (.44, -.62, .65), (.1, .3, -.95))
    a = key((.060, -.158, -.43), (-.20, .86, .46), (.46, -.34, .82), (.50, -.56, .66), (.10, .40, -.91)); b = key((.046, -.128, -.50), (-.18, .80, .57), (.44, -.42, .79), (.48, -.58, .66), (.08, .50, -.86))
    ks = [(0, low), (.17, a, "out"), (.32, b), (.76, b), (.90, a), (1.16, low, "in")]; fl = [(0, 0), (.19, 0), (.27, 1), (.80, 1), (.89, 0), (2, 0)]
    M.clip("warmer_use", 1.16, lambda t: (lambda k: T.pose(T.hand(k, mixg(wg, up, ramp(fl, t)), "r"), None, (k["at"], item(k, "y"))))(track(ks, t)), hit=.22, off=.88,
           parts={"lid": [[.19, 0], [.27, .86], [.31, 1.05], [.36, .97], [.42, 1], [.79, 1], [.87, .10], [.885, 0], [.91, .04], [.94, 0]], "glow": [[0, .12], [.20, .14], [.28, 1.25], [.42, 1], [.78, 1], [.88, .12]]})
    # ---- Назар: манок к губам снизу кадра, три коротких выдоха ----
    cg = grip(h, .0155); lips = key((.092, -.088, -.340), (-.82, -.02, .57), (.72, -.62, .30), (.60, -.66, .46), (0, 1, .06)); way_ = key((.112, -.150, -.40), (-.62, .20, .76), (.62, -.60, .50), (.56, -.66, .50), (.2, .9, -.3)); puff = lambda t: sum(np.exp(-((t - c) / .045) ** 2) for c in (.36, .56, .80))
    def blow(t):        # рука обнимает раструб, а корпус с пояском и мундштуком выходит из кулака к губам: иначе из-за пальцев его не видно
        k = dict(track([(0, low), (.13, way_, "out"), (.28, lips, "out"), (.92, lips), (1.05, way_), (1.26, low, "in")], t)); k["at"] = k["at"] + V3(-.0010, .0018, .0050) * puff(t); return T.pose(T.hand(k, cg, "r"), None, (k["at"] + .052 * k["thumb"], item(k, "z")))
    M.clip("call_use", 1.26, blow, hit=.30, off=.92)
    # ---- Марта: левая ладонь поперёк кадра, правая тянет бинт от неё и рвёт рывком. Второй раз — обе руки к другу ----
    ga = grip(h, .0235); fist = grip(h, .0165); soft = (dict(index=(18, 30, 16, -3), middle=(22, 34, 18, 0), ring=(26, 36, 18, 4), pinky=(30, 36, 18, 9), thumb=(4, -10, 0, 8, 8)), fist[1], fist[2]); lowl = key((-.24, -.58, -.33), (.30, .88, .36), (-.40, -.42, .82), (-.44, -.62, .65))
    pal = key((-.030, -.168, -.430), (.30, .80, .52), (-.86, -.30, .40), (-.82, -.46, .34)); pal2 = key((-.044, -.160, -.420), (.34, .76, .55), (-.86, -.28, .42), (-.82, -.46, .34))
    r0 = key((.030, -.150, -.400), (.05, .92, -.38), (.62, -.30, .72), (.58, -.56, .60), (0, -.38, -.92)); r1 = key((.092, -.112, -.390), (.12, .90, -.42), (.66, -.30, .69), (.60, -.56, .57), (.0, -.42, -.91)); r2 = key((.108, -.104, -.385), (.14, .89, -.43), (.66, -.30, .69), (.60, -.56, .57), (.0, -.43, -.90)); r3 = key((.128, -.112, -.380), (.30, .86, -.40), (.66, -.34, .67), (.60, -.60, .53), (.1, -.40, -.91))
    M.clip("gauze_use", 1.30, lambda t: (lambda k, l: T.pose(T.hand(k, ga, "r"), T.hand(l, mixg(soft, fist, float(np.interp(t, [.45, .56], [0, .55]))), "l"), (k["at"], item(k, "-x"))))(track([(0, low), (.17, r0, "out"), (.24, r0), (.50, r1), (.60, r2), (.68, r3, "out"), (.90, r3), (1.30, low, "in")], t), track([(0, lowl), (.17, pal, "out"), (.50, pal), (.60, pal2), (.72, pal, "out"), (.90, pal), (1.30, lowl, "in")], t)), hit=.60, off=.68,
           parts={"tape": [[0, .10], [.19, .12], [.26, .55], [.50, .98], [.60, 1.08], [.645, 1.10], [.665, .30], [.72, .22], [1.3, .12]], "wrap": [[.20, 0], [.30, .35], [.60, 1]]})
    fr = key((.055, -.120, -.500), (.05, .94, -.33), (.42, -.40, .81), (.46, -.58, .67), (0, -.33, -.94)); fl_ = key((-.085, -.135, -.500), (.30, .86, .40), (-.50, -.40, .77), (-.50, -.58, .64)); n0 = key((.075, -.165, -.40), (.05, .92, -.38), (.48, -.40, .78), (.48, -.58, .65), (0, -.38, -.92)); n1 = key((-.075, -.175, -.40), (.30, .84, .44), (-.52, -.40, .75), (-.50, -.60, .62))
    M.clip("gauze_use2", 1.20, lambda t: (lambda k, l: T.pose(T.hand(k, ga, "r"), T.hand(l, fist, "l"), (k["at"], item(k, "-x"))))(track([(0, low), (.16, n0, "out"), (.42, fr), (.80, fr), (1.20, low, "in")], t), track([(0, lowl), (.16, n1, "out"), (.42, fl_), (.80, fl_), (1.20, lowl, "in")], t)), hit=.42, off=.80, parts={"tape": [[0, .10], [.16, .80], [.42, .88], [.80, .88], [.95, .3]]})
    # ---- Левко: фонарь стоймя, линза видна и разгорается с каждым жимом, на последнем он наклоняет её вперёд ----
    d0, d1 = grip(h, .0325), grip(h, .0275); dyn = lambda at, th: (lambda k: {**k, "up": k["wrist"]})(key(at, th, (.55, -.35, .76), (.55, -.55, .63))); T0 = dyn((.100, -.185, -.42), (-.30, .88, .36)); T1 = dyn((.082, -.142, -.43), (-.36, .74, .56)); T2 = dyn((.078, -.128, -.46), (-.34, .92, .10)); beats = (.24, .42, .61, .81); sq = lambda t: float(np.clip(sum(np.interp(t - c, [-.075, 0, .025, .10], [0, 1, 1, 0]) for c in beats), 0, 1))
    def squeeze(t):
        k = dict(track([(0, low), (.16, T0, "out"), (.24, T1), (.70, T1), (.82, T2, "out"), (.94, T2), (1.04, T0), (1.32, low, "in")], t)); k["at"] = k["at"] + V3(0, .0022, .0014) * sq(t); return T.pose(T.hand(k, mixg(d0, d1, sq(t)), "r"), None, (k["at"] + (.008 - .003 * sq(t)) * unit(k["up"] - (k["up"] @ k["thumb"]) * k["thumb"]) + .018 * k["thumb"], fore(k)))
    M.clip("dynamo_use", 1.32, squeeze, hit=.24, off=.95, parts={"lever": [[.16, 0]] + [x for c in beats for x in ([c - .075, 0], [c, 1], [c + .025, 1], [c + .10, 0])], "glow": [[.16, .02], [.24, .55], [.34, .40], [.42, .85], [.52, .70], [.61, 1.1], [.72, .95], [.81, 1.25], [1.0, 1.0], [1.3, .55]]})
    # ---- Орися: ключ вперёд, поворот на четверть с усилием. На земле — два удара им о кольцо ----
    kg = grip(h, .0062); KW, KE, KU = (.84, -.28, .46), (.72, -.46, .52), (-.86, .24, -.45); K0 = key((.118, -.135, -.38), (.05, .95, .30), KW, KE, KU); K1 = key((.092, -.074, -.385), (.08, .95, .30), KW, KE, KU); K2 = key((.094, -.076, -.388), (-.42, .22, .88), KW, KE, KU)
    M.clip("railkey_use", 1.18, lambda t: (lambda k: T.pose(T.hand(k, kg, "r"), None, (k["at"], item(k, "y"))))(track([(0, low), (.15, K0, "out"), (.28, K1), (.34, K1), (.50, K2, "in"), (.68, K2), (.80, K1), (.90, K0), (1.18, low, "in")], t)), hit=.50, off=.80, parts={"ring": [[0, 0], [.15, .6], [.24, -.5], [.34, .2], [.50, .8], [.58, -.7], [.70, .4], [.82, -.3], [1.0, .2], [1.18, 0]]})
    G0 = key((.110, -.105, -.40), (.12, .90, .42), (.60, -.42, .68), KE, (-.62, .40, -.68)); G1 = key((.088, -.170, -.440), (-.12, .90, -.42), (.52, .20, .83), (.54, -.36, .76), (-.56, -.44, -.70)); M.clip("railkey_use2", 1.05, lambda t: (lambda k: T.pose(T.hand(k, kg, "r"), None, (k["at"], item(k, "y"))))(track([(0, low), (.14, G0, "out"), (.26, G1, "in"), (.31, G1), (.44, G0, "out"), (.56, G1, "in"), (.62, G1), (.78, G0), (1.05, low, "in")], t)), hit=.26, off=.62, parts={"ring": [[0, 0], [.14, .5], [.26, -1], [.36, .9], [.56, -1], [.66, .9], [.80, -.4], [1.05, 0]]})
    # ---- Ярина: секундомер на ладони циферблатом к глазам, большой палец жмёт головку ----
    wg2 = grip(h, .0270, True); wup = lift(wg2, thumb=(-10, 4, 0, -10, -14)); W0 = key((.070, -.165, -.40), (-.12, .96, -.16), (.44, -.36, .82), (.46, -.58, .67), (.04, -.16, -.98)); W1 = key((.052, -.128, -.385), (-.10, .95, -.28), (.44, -.38, .81), (.48, -.58, .66), (.04, -.28, -.95)); press = lambda t: float(np.interp(t, [.18, .24, .28, .34, .74, .80, .84, .90], [0, 1, 1, 0, 0, 1, 1, 0]))
    M.clip("watch_use", 1.16, lambda t: (lambda k: T.pose(T.hand(k, mixg(wup, wg2, press(t)), "r"), None, (k["at"] + .012 * unit(-k["up"]), item(k, "y"))))(track([(0, low), (.16, W0, "out"), (.26, W1), (.84, W1), (.92, W0), (1.16, low, "in")], t)), hit=.24, off=.84, parts={"crown": [[.18, 0], [.24, 1], [.28, 1], [.34, 0], [.74, 0], [.80, 1], [.84, 1], [.90, 0]], "hand": [[0, .62], [.24, .62], [.27, 1.0]] + [x for i in range(12) for x in ([.32 + i * .05, 1 + i / 150], [.33 + i * .05, 1 + (i + 1) / 150])]})
    up_ = lambda k: unit(k["up"] - (k["up"] @ k["thumb"]) * k["thumb"]); at = lambda k, y=-.135, x=.100, z=-.43: {**k, "at": V3(x, y, z)}; none = lambda k: V3(0, 0, 0); Y = lambda k, sd: item(k, "y")
    M.hold = holds(M, T, {"warmer": (wg, at(a), Y, none), "call": (cg, at(lips), lambda k, sd: item(k, "z"), lambda k: .052 * k["thumb"]), "gauze": (ga, at(r0), lambda k, sd: item(k, "-x") if sd == "r" else mat2q(np.stack([k["thumb"], up_(k), np.cross(k["thumb"], up_(k))], 1)), none),
        "dynamo": (d0, at(T1), lambda k, sd: fore(k), lambda k: .008 * up_(k) + .018 * k["thumb"]), "railkey": (kg, at(K1, -.105), Y, none), "watch": (wup, at(W1, -.125), Y, lambda k: .012 * unit(-k["up"]))})
    print("наибольший сгиб запястья:", round(M.all, 1)); assert M.all <= 25.
if __name__ == "__main__":
    reset(); h = Hand(); h.rig.bone("upper_r", "forearm_r", h.elbow); h.w = np.pad(h.w, ((0, 0), (0, 1))); h.lw = np.pad(h.lw, ((0, 0), (0, 1))); M = Reel(rig2(h)); gifts(M, h)
    M.save(OUT, {"hold": M.hold, "mv": {"warmer": {"lid": {"axis": "x", "from": 0, "to": -2.0}}, "gauze": {"tape": {"stretch": "z"}}, "dynamo": {"lever": {"axis": "x", "from": 0, "to": -.19}}, "railkey": {"ring": {"axis": "x", "from": 0, "to": .55}}, "watch": {"crown": {"slide": [0, -.0016, 0]}, "hand": {"axis": "z", "from": 0, "to": -6.2832}}}})
