"""Человек из данных MPFB2/MakeHuman (CC0): сетка, развёртка, суставы, веса. Наши оси: метры, Y вверх, лицом в +Z, левая рука в +X.
Общий покой всех людей: руки опущены, 18 градусов от вертикали. Оси костей в покое совпадают с осями мира (как в kit/anim)."""
import os, glob, gzip, json, sys, pickle, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kit.anim import Rig, Pose, qrot, qaxis, qmul, qfrom, ID
SRC = os.environ.get("PEOPLE") or os.path.expanduser("~/src"); D = glob.glob(SRC + "/mpfb_x/*/src/mpfb/data")[0]; SYS = SRC + "/sys_x"
FING = ("thumb", "index", "middle", "ring", "pinky")
def obj(path):
    """obj -> v, vt, грани [(группа, [v...], [vt...])]."""
    v, t, f, g = [], [], [], ""
    for l in open(path, encoding="utf8", errors="ignore"):
        k = l.split()
        if not k: continue
        if k[0] == "v": v.append([float(x) for x in k[1:4]])
        elif k[0] == "vt": t.append([float(x) for x in k[1:3]])
        elif k[0] == "g": g = k[1] if len(k) > 1 else ""
        elif k[0] == "f": p = [q.split("/") for q in k[1:]]; f.append((g, [int(q[0]) - 1 for q in p], [int(q[1]) - 1 if len(q) > 1 and q[1] else 0 for q in p]))
    return np.array(v), np.array(t), f
_c = {}
def _memo(key, fn):
    """Разобранные файлы держим рядом с источниками: повторный запуск в разы быстрее."""
    if key in _c: return _c[key]
    os.makedirs(SRC + "/memo", exist_ok=True); p = SRC + "/memo/" + key.replace("/", "~") + ".pkl"
    if os.path.exists(p): _c[key] = pickle.load(open(p, "rb"))
    else: _c[key] = fn(); t = p + f".{os.getpid()}"; pickle.dump(_c[key], open(t, "wb")); os.replace(t, p)
    return _c[key]
def base(): return _memo("base", lambda: obj(D + "/3dobjs/base.obj"))
def target(name): return _memo(name, lambda: _target(name))
def _target(name):
    p = f"{D}/targets/{name}.target.gz"; o = np.zeros((19158, 3))
    for l in gzip.open(p, "rt"):
        k = l.split()
        if len(k) == 4 and k[0] != "#": o[int(k[0])] = [float(x) for x in k[1:]]
    return o
def _mix(v, lo, mid, hi): return [(lo, 1 - 2 * v), (mid, 2 * v)] if v < .5 else [(mid, 2 - 2 * v), (hi, 2 * v - 1)]
def shape(gender=1., age=.6, muscle=.5, weight=.5, height=.5, prop=.7, **extra):
    """extra: имя цели через '/' -> сила."""
    v = base()[0].copy()
    for g, a in (("male", gender), ("female", 1 - gender)):
        for y, b in (("young", 2 - 2 * age), ("old", 2 * age - 1)):
            if a * b <= 0: continue
            v += a * b * target(f"macrodetails/caucasian-{g}-{y}")
            for m, c in _mix(muscle, "minmuscle", "averagemuscle", "maxmuscle"):
                for w, d in _mix(weight, "minweight", "averageweight", "maxweight"):
                    k = a * b * c * d
                    if k <= 0: continue
                    v += k * target(f"macrodetails/universal-{g}-{y}-{m}-{w}")
                    for h, e in _mix(height, "minheight", "", "maxheight"):
                        if h and e > 0: v += k * e * target(f"macrodetails/height/{g}-{y}-{m}-{w}-{h}")
                    for h, e in _mix(prop, "uncommonproportions", "", "idealproportions"):
                        if h and e > 0: v += k * e * target(f"macrodetails/proportions/{g}-{y}-{m}-{w}-{h}")
    for k, a in extra.items(): v += a * target(k)
    return v
class Human:
    def __init__(s, tall=1.75, extra={}, **k):
        v0, s.vt, s.faces = base(); v = shape(**k, **extra); s.groups = {}
        for i, (g, a, _) in enumerate(s.faces): s.groups.setdefault(g, []).append(i)
        s.gv = {g: np.unique([x for i in ix for x in s.faces[i][1]]) for g, ix in s.groups.items()}
        b = v[s.gv["body"]]; k = tall / np.ptp(b[:, 1]); v = v * k; v[:, 1] -= b[:, 1].min() * k; s.v = v; s.scale = k
        R = json.load(open(D + "/rigs/standard/rig.game_engine.json")); s.rig = Rig(); done = set(); s.tail = {}
        P = lambda e: s.v[s.gv[e["cube_name"]]].mean(0) if e["strategy"] == "CUBE" else s.v[e["vertex_indices"]].mean(0)
        while len(done) < len(R):
            for n, e in R.items():
                if n in done or (e["parent"] and e["parent"] not in done): continue
                nm = n.lower() if n == "Root" else n; pr = e["parent"]; s.rig.bone(nm, (pr.lower() if pr == "Root" else pr) or None, np.zeros(3) if n == "Root" else P(e["head"])); s.tail[nm] = P(e["tail"]); done.add(n)
        W = json.load(open(D + "/rigs/standard/weights.game_engine.json"))["weights"]; s.w = np.zeros((len(v), len(s.rig.names)))
        for n, l in W.items():
            if l and n != "Root": a = np.array(l); s.w[a[:, 0].astype(int), s.rig.names.index(n)] = a[:, 1]
        t = s.w.sum(1, keepdims=True); s.w = np.where(t > 0, s.w / np.maximum(t, 1e-9), 0); s.w[t[:, 0] == 0, s.rig.names.index("head")] = 1
        s.v0 = s.v.copy(); s.steps = []; s.relax()
    def pose0(s, v, w):
        """Точки, посаженные на исходную A-позу, перенести в общий покой."""
        for M in s.steps: v = sum((v @ M[i][0].T + M[i][1]) * w[:, i:i + 1] for i in range(len(M)))
        return v
    def skin(s, pose, v=None, w=None):
        """Линейная деформация точек v (по умолчанию всё тело) позой."""
        v = s.v if v is None else v; w = s.w if w is None else w; W = s.rig.fk(pose); o = np.zeros_like(v)
        for i, n in enumerate(s.rig.names):
            m = w[:, i] > 0
            if m.any(): q, p = W[n]; x = v[m] - s.rig.pos[n]; u = q[:3]; t = 2 * np.cross(np.broadcast_to(u, x.shape), x); o[m] += (x + q[3] * t + np.cross(np.broadcast_to(u, x.shape), t) + p) * w[m, i:i + 1]
        return o
    def rebase(s, pose):
        """Сделать позу новым покоем."""
        W = s.rig.fk(pose); s.steps.append([(np.stack([qrot(W[n][0], e) for e in np.eye(3)], 1), W[n][1] - qrot(W[n][0], s.rig.pos[n])) for n in s.rig.names]); T = {n: qrot(W[n][0], s.tail[n] - s.rig.pos[n]) + W[n][1] for n in s.rig.names}; s.v = s.skin(pose); s.tail = T
        for n in s.rig.names: s.rig.pos[n] = W[n][1]
    def dir(s, a, b): d = s.rig.pos[b] - s.rig.pos[a]; return d / np.linalg.norm(d)
    def palm(s, side):
        """Нормаль ладони (наружу из ладони), направление пальцев, направление к большому пальцу."""
        h, i, m, p = (s.rig.pos[f"{n}_{side}"] for n in ("hand", "index_01", "middle_01", "pinky_01")); f = m - h; f /= np.linalg.norm(f); t = i - p; t -= (t @ f) * f; t /= np.linalg.norm(t); n = np.cross(f, t) * (-1 if side == "r" else 1); return n, f, t
    def curl(s, pose, side, amt, spread=0., thumb=(0, 0, 0)):
        """Согнуть пальцы. amt: число или по пальцам {имя: (a1, a2, a3)} в градусах; thumb: (сгиб, приведение, кончик)."""
        n, f, t = s.palm(side); sg = 1 if side == "r" else -1
        for k, g in enumerate(FING[1:]):
            a = amt.get(g, (0, 0, 0)) if isinstance(amt, dict) else (amt, amt * 1.1, amt * .7)
            for j in (1, 2, 3):
                b = f"{g}_0{j}_{side}"; e = s.tail[b] if j == 3 else s.rig.pos[f"{g}_0{j + 1}_{side}"]; d = e - s.rig.pos[b]; d /= np.linalg.norm(d); ax = np.cross(d, n); ax /= np.linalg.norm(ax); q = qaxis(ax, a[j - 1])
                if j == 1 and spread: q = qmul(qaxis(n, spread * (1.5 - k) * -sg), q)
                pose[b] = q
        for j, a in zip((1, 2, 3), ((thumb[0], thumb[1]), (thumb[0] * .8, 0), (thumb[2], 0))):
            b = f"thumb_0{j}_{side}"; e = s.tail[b] if j == 3 else s.rig.pos[f"thumb_0{j + 1}_{side}"]; d = e - s.rig.pos[b]; d /= np.linalg.norm(d); ax = np.cross(d, -t); ax /= np.linalg.norm(ax); q = qaxis(ax, a[0])
            if a[1]: q = qmul(qaxis(f, a[1] * sg), q)
            pose[b] = q
        return pose
    def relax(s):
        """Общий покой: руки вниз (18 градусов), локоть чуть согнут, пальцы расслаблены, ноги прямые."""
        p = Pose()
        for sd, x in (("l", 1.), ("r", -1.)):
            up, lo, ha = f"upperarm_{sd}", f"lowerarm_{sd}", f"hand_{sd}"; a = np.radians(18); d1 = np.array([np.sin(a) * x, -np.cos(a), -.02]); p[up] = qfrom(s.dir(up, lo), d1); a = np.radians(12); s.rig.set_world(p, lo, qfrom(s.dir(lo, ha), np.array([np.sin(a) * x, -np.cos(a), .16])))
            th, ca, fo = f"thigh_{sd}", f"calf_{sd}", f"foot_{sd}"; g = np.array([.105 * x, s.rig.pos[fo][1], s.rig.pos[fo][2]]); d = g - s.rig.pos[th]; s.rig.set_world(p, th, qfrom(s.dir(th, fo), d)); s.rig.set_world(p, fo, ID)
        s.rebase(p); p = Pose()
        for sd in "lr": s.curl(p, sd, 9)
        s.rebase(p)
    def part(s, *groups):
        """Грани групп: (номера вершин, грани в новых номерах, развёртка по углам)."""
        ix = [i for g in groups for i in s.groups[g]]; u = np.unique([x for i in ix for x in s.faces[i][1]]); r = {a: b for b, a in enumerate(u)}; return u, [[r[x] for x in s.faces[i][1]] for i in ix], [s.vt[s.faces[i][2]] for i in ix]
def mhclo(h, path):
    """Одежда, волосы, глаза MakeHuman (CC0), посаженные на человека h: v, грани, развёртка по углам, веса."""
    d = os.path.dirname(path); L = open(path, encoding="utf8", errors="ignore").read().split("\n"); sc = {}; name = None; R = []; on = False
    for l in L:
        k = l.split()
        if not k or k[0].startswith("#"): continue
        if k[0] == "obj_file": name = k[1]
        elif k[0] in ("x_scale", "y_scale", "z_scale"): sc["xyz".index(k[0][0])] = (int(k[1]), int(k[2]), float(k[3]))
        elif k[0] == "verts": on = True
        elif k[0] == "delete_verts": on = False
        elif on:
            try: a = [float(x) for x in k]
            except ValueError: continue
            if len(a) == 1: R.append(([int(a[0])] * 3, [1, 0, 0], [0, 0, 0]))
            elif len(a) >= 9: R.append(([int(x) for x in a[:3]], a[3:6], a[6:9]))
    v0, vt, f = obj(os.path.join(d, name)); B = h.v0; S = np.array([abs(B[sc[i][0]][i] - B[sc[i][1]][i]) / sc[i][2] if i in sc else 1. for i in range(3)]); ix = np.array([r[0] for r in R]); w = np.array([r[1] for r in R]); o = np.array([r[2] for r in R]); v = (B[ix] * w[..., None]).sum(1) + o * S; W = (h.w[ix] * w[..., None]).sum(1); W = np.clip(W, 0, None); W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    return h.pose0(v, W), [q[1] for q in f], [vt[q[2]] for q in f], W
