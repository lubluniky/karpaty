"""Позы и клипы. В покое оси всех костей совпадают с осями мира, поэтому поворот кости R(x, y, z) читается просто:
x — кивок вперёд (+), y — поворот влево вокруг вертикали (+), z — наклон к +X→вверх (+). Градусы."""
import numpy as np
def qmul(a, b): x1, y1, z1, w1 = a; x2, y2, z2, w2 = b; return np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])
def qinv(q): return np.array([-q[0], -q[1], -q[2], q[3]])
def qrot(q, v): u = np.asarray(q[:3]); v = np.asarray(v, float); t = 2 * np.cross(u, v); return v + q[3] * t + np.cross(u, t)
def qaxis(ax, deg): a = np.radians(deg) / 2; ax = np.asarray(ax, float); return np.append(ax / (np.linalg.norm(ax) + 1e-12) * np.sin(a), np.cos(a))
def R(x=0, y=0, z=0): """Поворот: сначала x, потом z, потом y."""; return qmul(qaxis((0, 1, 0), y), qmul(qaxis((0, 0, 1), z), qaxis((1, 0, 0), x)))
def qfrom(a, b):
    """Кратчайший поворот направления a в b."""
    a, b = np.asarray(a, float), np.asarray(b, float); a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); c = a @ b
    if c < -.99999: o = np.cross(a, (1, 0, 0)); o = o if o @ o > 1e-6 else np.cross(a, (0, 1, 0)); return np.append(o / np.linalg.norm(o), 0.)
    q = np.append(np.cross(a, b), 1 + c); return q / np.linalg.norm(q)
def qbasis(x, y, z): m = np.stack([x, y, z], 1); return mat2q(m)
def mat2q(m):
    t = np.trace(m)
    if t > 0: s = .5 / np.sqrt(t + 1); return np.array([(m[2, 1] - m[1, 2]) * s, (m[0, 2] - m[2, 0]) * s, (m[1, 0] - m[0, 1]) * s, .25 / s])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; s = 2 * np.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])); q = np.zeros(4); q[i] = .25 * s; q[3] = (m[k, j] - m[j, k]) / s; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; return q
def slerp(a, b, t):
    d = a @ b; b = b if d >= 0 else -b; d = abs(d)
    if d > .9995: q = a + (b - a) * t; return q / np.linalg.norm(q)
    o = np.arccos(min(1, d)); return (np.sin((1 - t) * o) * a + np.sin(t * o) * b) / np.sin(o)
ID = np.array([0, 0, 0, 1.])
class Pose(dict):
    """Имя кости -> кватернион. move[имя] — сдвиг кости от покоя в метрах (обычно только hips)."""
    def __init__(s, *a, **k): super().__init__(*a, **k); s.move = {}
    def copy(s): p = Pose(s); p.move = dict(s.move); return p
    def add(s, name, x=0, y=0, z=0): s[name] = qmul(R(x, y, z), s.get(name, ID)); return s
def blend(a, b, t):
    p = Pose()
    for k in {*a, *b}: p[k] = slerp(a.get(k, ID), b.get(k, ID), t)
    for k in {*a.move, *b.move}: p.move[k] = np.asarray(a.move.get(k, (0, 0, 0)), float) * (1 - t) + np.asarray(b.move.get(k, (0, 0, 0)), float) * t
    return p
def ease(u, kind="io"):
    if kind == "io": return u * u * (3 - 2 * u)
    if kind == "in": return u * u * u
    if kind == "out": return 1 - (1 - u) ** 3
    if kind == "back": c = 1.9; return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2
    return u
def keys(t, ks):
    """ks: [(секунда, поза, плавность прихода)…]. Плавность: io, in (разгон, для удара), out (торможение), back (перелёт), lin."""
    if t <= ks[0][0]: return ks[0][1].copy()
    for a, b in zip(ks, ks[1:]):
        if t <= b[0]: return blend(a[1], b[1], ease((t - a[0]) / (b[0] - a[0]), b[2] if len(b) > 2 else "io"))
    return ks[-1][1].copy()
class Rig:
    """Кости: rig.bone(имя, родитель, точка). Порядок важен: родитель раньше ребёнка."""
    def __init__(s): s.names, s.par, s.pos = [], {}, {}
    def bone(s, name, parent, pos): s.names.append(name); s.par[name] = parent; s.pos[name] = np.asarray(pos, float); return name
    def rest(s, n): return s.pos[n] - (s.pos[s.par[n]] if s.par[n] else 0)
    def fk(s, pose):
        """Мировые (кватернион, точка) всех костей."""
        W = {}
        for n in s.names:
            q = pose.get(n, ID); o = s.rest(n) + np.asarray(pose.move.get(n, (0, 0, 0)), float); p = s.par[n]
            W[n] = (q, o) if p is None else (qmul(W[p][0], q), W[p][1] + qrot(W[p][0], o))
        return W
    def set_world(s, pose, n, q, W=None): """Задать мировой поворот кости n при нынешних родителях."""; W = W or s.fk(pose); p = s.par[n]; pose[n] = q if p is None else qmul(qinv(W[p][0]), q)
    def ik(s, pose, a, b, c, target, pole, end=None):
        """Две кости: a (плечо/бедро), b (локоть/колено), c (кисть/стопа) тянется в target, сгиб смотрит в сторону pole (направление). end — мировой поворот c."""
        W = s.fk(pose); A = W[a][1]; T = np.asarray(target, float); l1, l2 = np.linalg.norm(s.rest(b)), np.linalg.norm(s.rest(c)); d = T - A; L = np.linalg.norm(d); L2 = np.clip(L, abs(l1 - l2) + 1e-4, (l1 + l2) * .9995); u = d / max(L, 1e-9)
        pl = np.asarray(pole, float); pl = pl - (pl @ u) * u; pl = pl / (np.linalg.norm(pl) + 1e-9); x = (l1 * l1 - l2 * l2 + L2 * L2) / (2 * L2); h = np.sqrt(max(0, l1 * l1 - x * x)); K = A + u * x + pl * h; E = A + u * L2
        def frame(d0, d1, pole0, pole1):      # повернуть d0 в d1, сохранив направление сгиба
            q = qfrom(d0, d1); v = qrot(q, pole0); n = d1 / np.linalg.norm(d1); v = v - (v @ n) * n; w = pole1 - (pole1 @ n) * n
            if np.linalg.norm(v) < 1e-5 or np.linalg.norm(w) < 1e-5: return q
            v /= np.linalg.norm(v); w /= np.linalg.norm(w); an = np.degrees(np.arctan2(np.cross(v, w) @ n, v @ w)); return qmul(qaxis(n, an), q)
        p0 = s.hint.get(a, np.array([0, 0, 1.])) if hasattr(s, "hint") else np.array([0, 0, 1.]); qa = frame(s.rest(b), K - A, p0, pl); s.set_world(pose, a, qa, W); W = s.fk(pose); qb = frame(s.rest(c), E - K, p0, pl); s.set_world(pose, b, qb, W)
        if end is not None: W = s.fk(pose); s.set_world(pose, c, end, W)
        return pose
    def swing(s, frames, fps, chain, loop, stiff=60., damp=7., grav=6., wind=None, keep=.0):
        """Вторичное движение: цепочка костей (коса, хвост, лохмотья) догоняет тело. frames — список поз, правит на месте. keep 0..1 держит форму покоя."""
        n = len(frames); dt = 1 / fps / 4; st = None
        for lap in range(3 if loop else 1):
            for i in range(n):
                W = s.fk(frames[i]); par = s.par[chain[0]]; Q, _ = W[par]
                for k, b in enumerate(chain):
                    kids = [c for c in s.names if s.par[c] == b]; d0 = s.rest(chain[k + 1]) if k + 1 < len(chain) else (s.rest(kids[0]) if kids else s.rest(b)); l = np.linalg.norm(d0); head = W[par][1] + qrot(W[par][0], s.rest(b)) if k == 0 else tip; aim = qrot(Q, d0 / l)
                    if st is None: st = {}
                    if k not in st: st[k] = [head + aim * l, np.zeros(3)]
                    x, v = st[k]
                    for _ in range(4):
                        a = (head + aim * l - x) * stiff - v * damp + np.array([0, -grav, 0]); a = a + (wind(i / fps, k) if wind else 0); v = v + a * dt; x = x + v * dt; e = x - head; x = head + e / max(np.linalg.norm(e), 1e-6) * l
                    st[k] = [x, v]; q = qmul(qfrom(aim, (x - head) * (1 - keep) + aim * l * keep), Q); frames[i][b] = qmul(qinv(Q), q); Q = q; tip = head + qrot(q, d0)
        return frames
