"""Хват вещей у напарников (вещь, вещь_attack — в ударе, вещь_crouch — в приседе): python3 grip.py  ->  "grip" в assets/models/partner-*.json. Без библиотек: кости берёт из готового glb, поэтому работает и без видеокарты.
Строка вещи — повороты костей правой руки, xyzw подряд: плечо в осях фигуры, остальные от родителя (предплечье, кисть, основание пальцев, фаланги, большой). Дальше, если есть, поворот самой вещи в гнезде и её сдвиг в осях гнезда, метры.
Точки в метрах для роста 1,75, правая рука на -X, вперёд +Z. Топора и лома здесь нет нарочно: их держат сами клипы."""
import json, math, os, re, struct
dot = lambda a, b: sum(x * y for x, y in zip(a, b)); add = lambda a, b, k=1.: [x + y * k for x, y in zip(a, b)]; mul = lambda a, k: [x * k for x in a]; ln = lambda a: math.sqrt(dot(a, a)); nrm = lambda a: mul(a, 1 / ln(a))
cross = lambda a, b: [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
def qm(a, b): (x, y, z, w), (X, Y, Z, W) = a, b; return [w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z]
qi = lambda q: [-q[0], -q[1], -q[2], q[3]]
def qr(q, v): t = mul(cross(q[:3], v), 2.); return add(add(v, t, q[3]), cross(q[:3], t))
def qa(ax, deg): s = math.sin(math.radians(deg) / 2); return [*mul(nrm(ax), s), math.cos(math.radians(deg) / 2)]
def swing(a, b):
    """Самый короткий поворот из направления a в b."""
    a, b = nrm(a), nrm(b); q = [*cross(a, b), 1 + dot(a, b)]; n = math.sqrt(sum(x * x for x in q)); return [x / n for x in q]
def basis(X, Y, Z):
    m = [[X[i], Y[i], Z[i]] for i in range(3)]; t = m[0][0] + m[1][1] + m[2][2]
    if t > 0: s = math.sqrt(t + 1) * 2; return [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]
    i = max(range(3), key=lambda k: m[k][k]); j, k = (i + 1) % 3, (i + 2) % 3; s = math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]) * 2; q = [0.] * 4; q[i] = s / 4; q[j] = (m[j][i] + m[i][j]) / s; q[k] = (m[k][i] + m[i][k]) / s; q[3] = (m[k][j] - m[j][k]) / s; return q
def axes(up, fwd):
    """Оси вещи или гнезда: +Y вдоль up, -Z вперёд."""
    y = nrm(up); f = nrm(add(fwd, y, -dot(fwd, y))); z = mul(f, -1); return basis(cross(y, z), y, z)
# at — середина кулака; f — куда пальцы от запястья; t — куда большой палец (ось черенка в кулаке); up, fwd — верх и перёд самой вещи, если в кулаке она лежит не по оси; off — сдвиг вещи из середины кулака (X, к большому пальцу, от пальцев назад); fist — сгиб пальцев; pole — куда локоть
G = dict(
    nailgun=dict(at=(-.17, 1.12, .37), f=(.06, -.10, 1), t=(.10, 1, .10)),                      # ствол вперёд, у пояса
    nailgun_attack=dict(at=(-.11, 1.31, .50), f=(.03, 0, 1), t=(.06, 1, 0)),                    # поднял к груди
    flashlight=dict(at=(-.29, .91, .12), f=(.04, -.95, .30), t=(.03, .30, .95), up=(0, 1, 0), fwd=(.02, -.05, 1)),      # за верхнюю ручку, стекло вперёд
    saw=dict(at=(-.31, 1.08, .33), f=(.05, .27, .96), t=(0, .96, -.27), up=(-.04, .96, -.27), fwd=(-.13, -.27, -.96)),      # ручка в кулаке, полотно назад под локтем
    bucket=dict(at=(-.36, .87, .05), f=(-.08, -1, 0), t=(0, 0, 1), up=(.16, 1, 0), fwd=(1, -.16, 0)),      # висит на дужке сбоку от ноги
    nailgun_crouch=dict(at=(-.27, 1.17, .40), f=(.06, -.10, 1), t=(.10, 1, .10)), flashlight_crouch=dict(at=(-.35, .98, .14), f=(.04, -.95, .30), t=(.03, .30, .95)), saw_crouch=dict(at=(-.36, 1.15, .35), f=(.05, .20, .98), t=(0, .98, -.20)),      # присел: то же выше и дальше от колена
    bucket_crouch=dict(at=(-.42, 1.30, .12), f=(-.08, -1, 0), t=(0, 0, 1), pole=(-1, .5, -.3)),      # локоть вверх, дно над полом
    lantern=dict(at=(-.30, 1.17, .33), f=(.05, -.22, 1), t=(1, 0, -.05), up=(0, 1, 0), fwd=(0, 0, 1)),      # держит перед собой, огонь ниже кулака
    ticket_left=dict(at=(-.15, 1.25, .37), f=(.25, .10, 1), t=(.05, 1, 0), up=(.05, 1, 0), fwd=(-.25, -.10, -1), off=(.023, .052, -.035), fist=(40, 52, 26)), ticket_right=dict(at=(-.15, 1.25, .37), f=(.25, .10, 1), t=(.05, 1, 0), up=(.05, 1, 0), fwd=(-.25, -.10, -1), off=(-.023, .052, -.035), fist=(40, 52, 26)))      # между большим и указательным, лицом к тому, кому показывают
def curl(B, a, b, t):
    """Сгиб пальцев, как в mocap.hands: основание, фаланги, большой (0 покой .. 38 лёг поперёк черенка)."""
    f = nrm(B["fingers_r"][1]); n = [.82, -.35, .10]; n = nrm(add(n, f, -dot(n, f))); ax = cross(f, n); c = mul(ax, -1); v = [nrm([f[i] * p + n[i] * q + c[i] * r for i in range(3)]) for p, q, r in ((.80, .535, -.267), (.74, .58, .34))]
    return [qa(ax, a), qa(ax, b), qa(cross(*v), math.degrees(math.acos(dot(*v))) * t / 38)]
def bones(path):
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; nd = json.loads(b[20:20 + n])["nodes"]; up = {c: i for i, x in enumerate(nd) for c in x.get("children", [])}; nm = {x.get("name"): i for i, x in enumerate(nd)}
    def at(i):      # поворотов в покое нет ни у кого, кроме гнёзд, масштаб единица
        p = [0., 0., 0.]
        while i is not None: p = add(p, nd[i].get("translation", (0, 0, 0))); i = up.get(i)
        return p
    return {k: (at(i), nd[i].get("translation", [0, 0, 0]), nd[i].get("rotation", [0, 0, 0, 1])) for k, i in nm.items() if k}
def solve(B, k, at, f, t, up=None, fwd=None, off=None, fist=(62, 88, 38), pole=(-.45, -1, -.55)):
    S, d0, d1, (so, sq) = B["upperarm_r"][0], B["forearm_r"][1], B["hand_r"][1], B["socket_hand_r"][1:]; a, b = ln(d0), ln(d1); qs = axes(t, f); qh = qm(qs, qi(sq)); w = add(mul(at, k), qr(qh, so), -1.); d = add(w, S, -1.); L = ln(d); far = L / (a + b)
    if far > .995: L = (a + b) * .995; d = mul(nrm(d), L); w = add(S, d)
    n = nrm(d); c = (a * a + L * L - b * b) / (2 * a * L); p = nrm(add(pole, n, -dot(pole, n))); e = add(add(S, n, a * c), p, a * math.sqrt(max(0., 1 - c * c))); u = swing(d0, add(e, S, -1.)); fa = add(w, e, -1.); q = qm(swing(qr(u, d1), fa), u)
    x = qm(qh, qi(q)); m = nrm(fa); tw = (math.degrees(2 * math.atan2(dot(x[:3], m), x[3])) + 180) % 360 - 180; q = qm(qa(m, tw * .5), q); bend = math.degrees(math.acos(max(-1, min(1, dot(m, nrm(qr(qh, d1)))))))      # половину кручения кисти берёт предплечье
    out = [u, qm(qi(u), q), qm(qi(q), qh), *curl(B, *fist)]
    if up: out.append(qm(qi(qs), axes(up, fwd)))
    if off: out.append(off)
    return [round(v, 4) for q_ in out for v in q_], dict(тянется=round(far, 2), запястье=round(bend), кручение=round(tw), локоть=[round(v, 2) for v in e])
def table(path, height, say=print):
    B = bones(path); r = {}
    for n, g in G.items(): r[n], i = solve(B, height / 1.75, **g); say and say(f"{os.path.basename(path)} {n:15s}", i)
    return r
def save(path, d):
    """json модели: строки хвата каждая в одну строку, иначе в файле пятьсот строк чисел."""
    open(path, "w").write(re.sub(r"\[(?:\s+-?[\d.e-]+,?){12,}\s+\]", lambda m: re.sub(r"\s+", " ", m[0]).replace("[ ", "[").replace(" ]", "]"), json.dumps(d, ensure_ascii=False, indent=1)))
if __name__ == "__main__":
    D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
    for w in "mf":
        p = f"{D}/partner-{w}"; d = json.load(open(p + ".json")); d["grip"] = table(p + ".glb", d["height"]); save(p + ".json", d)
