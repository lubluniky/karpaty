"""Вещь попутчика в руках у напарника: python3 gifts.py [-v] -> assets/models/partner-gifts.json. Без библиотек, как grip.py: кости берёт из готовых glb.
Это не клип на всё тело, а дорожки рук поверх любого клипа: способность жмут и на бегу, ноги не должны вставать. Времена те же, что у клипа от первого лица (hands/gifts.py), ходы частей вещи берутся оттуда же.
Ключ — [секунда, кости]: по четыре числа на кость, сначала правая рука, потом левая (плечо в осях фигуры, остальные от родителя); у левой None — руку ведёт клип под нами. item — поворот и сдвиг вещи в правом гнезде. w — сколько рук наших, а не клипа.
Точки в метрах для роста 1,75, правая рука на -X, вперёд +Z."""
import json, os, sys; from grip import bones, solve, add, dot, nrm
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "..", "..")
flip = lambda v: [-v[0], *v[1:]]; turn = lambda q: [q[0], -q[1], -q[2], q[3]]
WRIST = 25
def ease(B, k, at, f, t, **o):
    """solve, но кисть доворачивается к предплечью, пока сгиб запястья не войдёт в WRIST."""
    f = nrm(f); g = f; t0 = nrm(t)
    for n in range(40):
        t = nrm(add(t0, g, -dot(t0, g) * min(1., n / 12)))      # ось кулака поперёк предплечья, иначе сгиб не убрать
        r, i = solve(B, k, at, g, t, **o)
        if i["запястье"] <= WRIST: return r, i
        g = nrm(add(g, nrm(add([x * k for x in at], i["локоть"], -1.)), .12))
    return r, i
def mirror(B): return {k[:-2] + "_r": (flip(p), flip(t), turn(r)) for k, (p, t, r) in B.items() if k.endswith("_l")}
def left(B, k, at, f, t, **o):
    """Левая рука: то же решение в зеркале."""
    if "pole" in o: o["pole"] = flip(o["pole"])
    r, i = ease(mirror(B), k, flip(at), flip(f), t=flip(t), **o); i["локоть"] = flip(i["локоть"]); return [x for j in range(6) for x in (round(v, 4) for v in turn(r[j * 4:j * 4 + 4]))], i
UP = dict(up=(0, 1, 0), fwd=(0, 0, 1))
# r и l — позы; keys — когда какая; w — вес поверх клипа
A = dict(
    warmer_use=dict(gift="warmer", w=[[0, 0], [.17, 1], [.98, 1], [1.25, 0]], off=(.004, .0, -.012), keys=[
        # поднял к груди, протянул жар вперёд; левая подставлена ладонью к теплу
        [0, dict(at=(-.20, 1.12, .27), f=(.42, -.05, .90), t=(0, 1, .06), fist=(40, 56, 20)), dict(at=(.17, 1.08, .27), f=(-.45, .25, .86), t=(.25, .95, -.15), fist=(10, 14, 4))],
        [.17, dict(at=(-.14, 1.24, .33), f=(.44, -.02, .90), t=(0, 1, .02), fist=(40, 56, 20)), dict(at=(.15, 1.16, .33), f=(-.50, .35, .79), t=(.35, .90, -.18), fist=(10, 14, 4))],
        [.32, dict(at=(-.10, 1.27, .42), f=(.40, .02, .92), t=(0, 1, -.02), fist=(40, 56, 4)), dict(at=(.12, 1.21, .40), f=(-.55, .45, .70), t=(.45, .85, -.20), fist=(6, 9, 0))],
        [.76, dict(at=(-.10, 1.275, .43), f=(.40, .02, .92), t=(0, 1, -.02), fist=(40, 56, 4)), dict(at=(.11, 1.22, .40), f=(-.55, .45, .70), t=(.45, .85, -.20), fist=(6, 9, 0))],
        [.90, dict(at=(-.14, 1.24, .33), f=(.44, -.02, .90), t=(0, 1, .02), fist=(40, 56, 20)), dict(at=(.15, 1.16, .33), f=(-.50, .35, .79), t=(.35, .90, -.18), fist=(10, 14, 4))],
        [1.25, dict(at=(-.20, 1.05, .22), f=(.40, -.20, .88), t=(0, 1, .10), fist=(40, 56, 20)), dict(at=(.19, 1.02, .22), f=(-.35, .05, .92), t=(.2, .95, 0), fist=(12, 18, 6))]]),
)
def table(path, height, say):
    B = bones(path); k = height / 1.75; out = {}
    for n, a in A.items():
        ks, it = [], None
        for t, r, l in a["keys"]:
            q, i = ease(B, k, **{**UP, "off": a["off"], **r}); it = it or q[24:]; ql, j = left(B, k, **l) if l else ([None], {}); ks.append([t, q[:24] + (ql if l else [])]); worst = max(i["запястье"], j.get("запястье", 0))
            if say: print(f"{os.path.basename(path)} {n} {t:4}", i, j)
            assert worst <= WRIST and i["тянется"] < 1 and j.get("тянется", 0) < 1, (n, t, i, j)
        out[n] = dict(gift=a["gift"], dur=a["keys"][-1][0], w=a["w"], item=it, keys=ks)
    return out
if __name__ == "__main__":
    r = {}
    for w in "mf": p = f"{OUT}/partner-{w}"; r[w] = table(p + ".glb", json.load(open(p + ".json"))["height"], "-v" in sys.argv)
    json.dump({"id": "partner-gifts", **r}, open(f"{OUT}/partner-gifts.json", "w"), ensure_ascii=False, separators=(",", ":")); print("готово", os.path.getsize(f"{OUT}/partner-gifts.json"), "байт", list(r["m"]))
