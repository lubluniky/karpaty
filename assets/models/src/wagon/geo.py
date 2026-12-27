"""Лепка вагона. Всё в координатах игры: метры, Y вверх, вперёд +Z. В Blender уходит как (x, -z, y).
Каждая деталь сразу несёт сглаженные нормали фасок (фаска стоит 32 треугольника и выглядит круглой), развёртку в метрах и свой оттенок."""
import numpy as np
R = np.random.default_rng(1933)
def norm(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def rot(ax, ay, az):
    c, s = np.cos([ax, ay, az]), np.sin([ax, ay, az])
    X = np.array([[1, 0, 0], [0, c[0], -s[0]], [0, s[0], c[0]]]); Y = np.array([[c[1], 0, s[1]], [0, 1, 0], [-s[1], 0, c[1]]]); Z = np.array([[c[2], -s[2], 0], [s[2], c[2], 0], [0, 0, 1]]); return Y @ X @ Z
class Mesh:
    """Копилка: имя объекта -> материал -> куски."""
    def __init__(s): s.o = {}; s.name = "wagon"; s.T = (np.eye(3), np.zeros(3)); s.st = []; s.ng = 0; s.lm = 1.; s.shade = 1.; s.hue = (1., 1., 1.); s.piv = {}
    def to(s, name, pivot=(0, 0, 0)): s.name = name; s.piv.setdefault(name, np.array(pivot, float)); return s
    def push(s, t=(0, 0, 0), r=(0, 0, 0), mir=False):
        A, b = s.T; Q = rot(*r)
        if mir: Q = Q @ np.diag([-1., 1, 1])
        s.st.append(s.T); s.T = (A @ Q, A @ np.array(t, float) + b)
    def pop(s): s.T = s.st.pop()
    def add(s, mat, P, N, F, UV, C=None, L=None, gid=None):
        L = np.asarray(UV if L is None else L, float).copy(); s.ng += 1; gid = -s.ng if gid is None else gid
        A, b = s.T; P = np.asarray(P, float) @ A.T + b; N = norm(np.asarray(N, float) @ A.T); F = [tuple(f) for f in F]
        if np.linalg.det(A) < 0: F = [f[::-1] for f in F]
        UV = np.asarray(UV, float) + R.random(2) * 3
        C = (np.ones(len(P)) if C is None else np.asarray(C, float))[:, None] * np.array(s.hue); s.o.setdefault(s.name, {}).setdefault(mat, []).append((P, N, F, UV, C * s.shade, L, gid, s.lm))
    # --- детали
    def box(s, c, d, mat="veneer", g="z", b=.004, r=(0, 0, 0), j=.0015, v=.1, skip="", C=1.):
        """Брусок: центр, размеры, вдоль какой оси волокно, фаска b (0 — без неё), j — насколько криво стоит, v — разброс тона, skip — ненужные грани вида '-x+y'.
        Карта света: четыре стороны вокруг длинной оси одной лентой, мелкие торцы берут свет с края ленты."""
        d = np.array(d, float) / 2; j = min(j, d.min() * .3); c = np.array(c, float) + R.normal(0, j * .5, 3); Q = rot(*(np.array(r, float) + R.normal(0, j / max(d.max() * 2, .15), 3))); b = min(b, d.min() * .8); gi = "xyz".index(g); a = int(np.argmax(d)); x, y = [(1, 2), (2, 0), (0, 1)][a]; P, N, F, UV, L = [], [], [], [], []
        sd = [(x, 1, y, 1), (y, 1, x, -1), (x, -1, y, -1), (y, -1, x, 1)]; has = lambda ax, sg: f"{'-+'[sg > 0]}{'xyz'[ax]}" not in skip; on = [has(q[0], q[1]) for q in sd]
        if False in on: k = (on.index(False) + 1) % 4; sd = sd[k:] + sd[:k]; on = on[k:] + on[:k]
        def V(p, n, l): u, w = [i for i in range(3) if i != n[0]]; w, u = (w, u) if w == gi or u != gi else (u, w); P.append(p); m = np.zeros(3); m[n[0]] = n[1]; N.append(m); UV.append((p[u], p[w])); L.append(l); return len(P) - 1
        def face(q, m): F.append(q if np.dot(np.cross(P[q[1]] - P[q[0]], P[q[2]] - P[q[0]]), m) > 0 else q[::-1])
        h = d[a] - b; u = 0.; bw = b * 1.4; K = [None] * 4; cu = [None] * 4
        for i, (ax, sg, al, dr) in enumerate(sd):
            if not on[i]: continue
            w = 2 * (d[al] - b); K[i] = []
            for e in (-1, 1):
                for t in (-1, 1): p = np.zeros(3); p[ax] = sg * d[ax]; p[al] = e * dr * (d[al] - b); p[a] = t * h; K[i].append(V(p, (ax, sg), (u + w * (e > 0), t * h)))
            m = np.zeros(3); m[ax] = sg; q = K[i]; face([q[0], q[2], q[3], q[1]], m); u += w + bw; cu[i] = u - bw / 2
            if cu[i - 1] is None: cu[i - 1] = u - w - bw * 1.5
        if b > 0:
            for i in range(4):
                k = (i + 1) % 4
                if not (on[i] and on[k]): continue
                n = K[k][:2] if k else [V(P[q], sd[0][:2], (u, L[q][1])) for q in K[0][:2]]; m = np.zeros(3); m[sd[i][0]] = sd[i][1]; m[sd[k][0]] = sd[k][1]; face([K[i][2], K[i][3], n[1], n[0]], m)
        for t in (-1, 1):
            if not has(a, t): continue
            m = np.zeros(3); m[a] = t; Z = []
            for i in range(4): k = (i + 1) % 4; p = np.zeros(3); p[a] = t * d[a]; p[sd[i][0]] = sd[i][1] * (d[sd[i][0]] - b); p[sd[k][0]] = sd[k][1] * (d[sd[k][0]] - b); Z.append(p)
            big = min(d[x], d[y]) > .035; q = [V(p, (a, t), (cu[i] or 0., t * h)) for i, p in enumerate(Z)] if b > 0 or not big else None
            if big: k0 = len(P); [V(p, (a, t), (p[x] + d[x] + (u + .05), p[y] * .999 + (t * (d[y] + .01)))) for p in Z]; face([k0, k0 + 1, k0 + 2, k0 + 3], m)
            else: face(q, m)
            if b > 0:
                for i in range(4):
                    k = (i + 1) % 4; e = 1 if t > 0 else 0
                    if on[i]: z = m.copy(); z[sd[i][0]] = sd[i][1]; face([K[i][e], K[i][2 + e], q[i], q[i - 1]], z)
                    if on[i] and on[k]: z = m.copy(); z[sd[i][0]] = sd[i][1]; z[sd[k][0]] = sd[k][1]; face([K[i][2 + e], K[k][e], q[i]], z)
        s.add(mat, np.array(P) @ Q.T + c, np.array(N) @ Q.T, F, UV, np.full(len(P), C * (1 + R.normal(0, v))), L)
    def quad(s, o, a, b, mat, na=1, nb=1, g="b", C=None, v=.0):
        """Плоскость o + a*i + b*j, лицом туда, куда смотрит a×b."""
        o, a, b = (np.array(x, float) for x in (o, a, b)); I, J = np.meshgrid(np.linspace(0, 1, na + 1), np.linspace(0, 1, nb + 1), indexing="ij"); P = o + I[..., None] * a + J[..., None] * b; la, lb = np.linalg.norm(a), np.linalg.norm(b); UV = np.stack([I * la, J * lb] if g == "b" else [J * lb, I * la], -1)
        s.grid(P, UV, mat, C=(C(P) if callable(C) else np.full(I.shape, (C or 1.) * (1 + R.normal(0, v)))), flat=True)
    def grid(s, P, UV, mat, C=None, flat=False, closeu=False, closev=False, flip=False, gid=None):
        """Сетка точек (n, m, 3), нормали считаются сами, лицо — du×dv."""
        P = np.asarray(P, float); n, m = P.shape[:2]
        def dif(a, ax, cl): return (np.roll(a, -1, ax) - np.roll(a, 1, ax)) if cl else np.gradient(a, axis=ax)
        N = norm(np.cross(dif(P, 0, closeu), dif(P, 1, closev))); N = -N if flip else N; ix = np.arange(n * m).reshape(n, m); F = []
        for i in range(n - 1):
            for k in range(m - 1): q = [ix[i, k], ix[i + 1, k], ix[i + 1, k + 1], ix[i, k + 1]]; F.append(q[::-1] if flip else q)
        s.add(mat, P.reshape(-1, 3), N.reshape(-1, 3), F, np.asarray(UV, float).reshape(-1, 2), None if C is None else np.asarray(C, float).ravel(), gid=gid)
    def lathe(s, prof, mat, c=(0, 0, 0), n=16, r=(0, 0, 0), C=1., sharp=.6, arc=(0, 2 * np.pi)):
        """Точёное: prof — [(радиус, высота)…] снизу вверх, снаружи. Острые изломы профиля делятся сами."""
        pr = np.array(prof, float); t = norm(np.diff(pr, axis=0)); seg = [[0]]
        for i in range(1, len(pr) - 1):
            seg[-1].append(i)
            if t[i - 1] @ t[i] < sharp: seg.append([i])
        seg[-1].append(len(pr) - 1); a = np.linspace(*arc, n + 1); Q = rot(*r); s.ng += 1; gid = s.ng; o = 0.
        for sg in seg:
            q = pr[sg]; tt = norm(np.gradient(q, axis=0)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]; P, N, UV = [], [], []
            for k, (ra, y) in enumerate(q):
                for x in a: P.append((ra * np.sin(x), y, ra * np.cos(x))); N.append((tt[k, 1] * np.sin(x), -tt[k, 0], tt[k, 1] * np.cos(x))); UV.append((x * max(pr[:, 0].max(), .01), L[k]))
            F = []
            for k in range(len(q) - 1):
                for i in range(n):
                    w = [k * (n + 1) + i, k * (n + 1) + i + 1, (k + 1) * (n + 1) + i + 1, (k + 1) * (n + 1) + i]
                    if q[k, 0] < 1e-6: w = [w[0], w[2], w[3]]
                    elif q[k + 1, 0] < 1e-6: w = w[:3]
                    F.append(w)
            s.add(mat, np.array(P) @ Q.T + c, np.array(N) @ Q.T, F, UV, np.full(len(P), C), np.array(UV) + (0, o), gid); o += L[-1] + .002
    def tube(s, pts, r, mat, n=8, C=1., cap=True, smooth=0):
        """Пруток по точкам. smooth — сколько раз скруглить ломаную."""
        p = np.array(pts, float)
        for _ in range(smooth): q = [p[0]]; [q.extend((p[i] * .75 + p[i + 1] * .25, p[i] * .25 + p[i + 1] * .75)) for i in range(len(p) - 1)]; p = np.array(q + [p[-1]])
        t = norm(np.gradient(p, axis=0)); u = norm(np.cross(t[0], [0, 1, 0] if abs(t[0][1]) < .9 else [1, 0, 0])); P, UV = [], []; L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; rr = np.interp(np.linspace(0, 1, len(p)), np.linspace(0, 1, np.size(r)), np.ravel(r)); N = []
        for i in range(len(p)):
            u = norm(u - (u @ t[i]) * t[i]); w = np.cross(t[i], u)
            for k in range(n + 1): a = 2 * np.pi * k / n; d = u * np.cos(a) + w * np.sin(a); P.append(p[i] + d * rr[i]); N.append(d); UV.append((a * rr[i], L[i]))
        F = [[i * (n + 1) + k, i * (n + 1) + k + 1, (i + 1) * (n + 1) + k + 1, (i + 1) * (n + 1) + k] for i in range(len(p) - 1) for k in range(n)]; s.add(mat, P, N, F, UV, np.full(len(P), C))
        if cap:
            for e, sg in ((0, -1), (len(p) - 1, 1)): q = np.array(P[e * (n + 1):e * (n + 1) + n]); s.add(mat, q, np.tile(t[e] * sg, (n, 1)), [list(range(n))[::sg]], q[:, :2], np.full(n, C))
    def prism(s, poly, t, mat, b=.004, g=1, C=1., v=.06):
        """Фигурная доска: контур в (z, y) против часовой, толщина t вдоль x вокруг нуля. g — ось волокна: 0 вдоль z, 1 вдоль y."""
        p = np.array(poly, float); e = np.roll(p, -1, 0) - p; no = norm(np.stack([e[:, 1], -e[:, 0]], 1)); vn = norm(no + np.roll(no, 1, 0)); k = 1 / np.maximum((vn * no).sum(1), .5); inn = p - vn * (b * k)[:, None]; n = len(p); C = C * (1 + R.normal(0, v)); from mathutils.geometry import tessellate_polygon
        from mathutils import Vector; tri = tessellate_polygon([[Vector((*q, 0)) for q in inn]]); L = np.r_[0, np.cumsum(np.linalg.norm(e, axis=1))]
        for sg in (-1, 1):
            P = np.c_[np.full(n, sg * t / 2), inn[:, 1], inn[:, 0]]; F = []
            for f in tri: a, q, c = (P[i] for i in f); F.append(f if np.cross(q - a, c - a)[0] * sg > 0 else f[::-1])
            s.add(mat, P, np.tile([sg, 0, 0], (n, 1)), F, inn[:, ::1] if g else inn[:, ::-1], np.full(n, C))
        P, N, UV = [], [], []                                   # торец: лицо, фаска, кромка, фаска, лицо
        sh = norm(np.roll(no, 1, 0) + no); hard = (np.roll(no, 1, 0) * no).sum(1) < .5
        for i in range(n):
            for (x, q, nn) in ((-t / 2, inn, (-1, 0)), (-t / 2 + b, p, (0, 1)), (t / 2 - b, p, (0, 1)), (t / 2, inn, (1, 0))):
                for w in (0, 1): m = (i + w) % n; d = no[i] if hard[m] else sh[m]; P.append((x, q[m, 1], q[m, 0])); N.append((nn[0], d[1] * nn[1], d[0] * nn[1])); UV.append((x, L[i + w]))
        F = [[i * 8 + 2 * k, i * 8 + 2 * k + 2, i * 8 + 2 * k + 3, i * 8 + 2 * k + 1] for i in range(n) for k in range(3)]; a = np.array(P); f = F[1]
        if np.dot(np.cross(a[f[1]] - a[f[0]], a[f[2]] - a[f[0]]), N[f[0]]) < 0: F = [q[::-1] for q in F]
        s.add(mat, P, N, F, UV, np.full(len(P), C))
    def mould(s, prof, z0, z1, mat, g=1, C=1., n=1, flip=False):
        """Багет вдоль z: профиль [(x, y)…]."""
        p = np.array(prof, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; s.ng += 1; gid = s.ng
        for i in range(len(p) - 1):
            z = np.linspace(z0, z1, n + 1); P = np.array([[(*p[i], a) for a in z], [(*p[i + 1], a) for a in z]]); s.grid(P, np.array([[(L[i], a) for a in z], [(L[i + 1], a) for a in z]]), mat, C=np.stack([C(p[k][0], z) for k in (i, i + 1)]) if callable(C) else np.full((2, n + 1), C), flip=flip, gid=gid)
    def pillow(s, w, d, h, mat="leather", c=(0, 0, 0), r=(0, 0, 0), nu=13, nv=8, rim=.035, puff=.012, sag=(), seams=(), C=1.):
        """Подушка: w по x, d по z, толщина h, низ в нуле. sag — [(x, z, радиус, глубина)], seams — x швов."""
        def ax(n, L): k = rim / L * 2; i = np.linspace(-1, 1, n - 6) * (1 - k * 1.05); return np.r_[-1, -1 + k * .12, -1 + k * .45, i, 1 - k * .45, 1 - k * .12, 1]
        def e(t, L): k = rim / L * 2; q = np.clip((np.abs(t) - 1 + k) / k, 0, 1); return np.sqrt(np.maximum(1 - q * q, 0))
        U, V = np.meshgrid(ax(nu, w), ax(nv, d), indexing="ij"); X, Z = U * w / 2, V * d / 2; H = h - rim + rim * np.minimum(e(U, w), e(V, d)); H = np.where((np.abs(U) > .999) | (np.abs(V) > .999), 0, H) + puff * (1 - U ** 2) * (1 - V ** 2) * (H > h * .5)
        for x, z, q, dep in sag: H -= dep * np.exp(-((X - x) ** 2 + (Z - z) ** 2) / q ** 2) * (H > h * .5)
        for x in seams: H -= .012 * np.exp(-((X - x) / .012) ** 2) * (H > h * .5)
        H += R.normal(0, .0004, H.shape) * (H > h * .5); P = np.stack([X, H, Z], -1); wear = 1 + .22 * np.exp(-((V * .9) ** 2 + (U * .75) ** 2) * 2) - .25 * (np.abs(V) > .93) - .15 * (np.abs(U) > .95)
        A, b = s.T; Q = rot(*r); s.push(c, r); s.grid(P, np.stack([X + np.sign(X) * (h - H) * .7, Z + np.sign(Z) * (h - H) * .7], -1), mat, C=wear * C, flip=True); s.pop()
    # --- в Blender
    def tris(s, names=None): return sum(len(f) - 2 for n, m in s.o.items() if (n in names if names else n[:4] != 'tmp.') for ks in m.values() for k in ks for f in k[2])
    def wrong(s, mid=(0, 2.2, 0)):
        """Плоские куски, у которых обход грани спорит с нормалью: в карте света они окажутся чёрными."""
        bad = {}
        for n, ms in s.o.items():
            for m, ks in ms.items():
                for k in ks:
                    P, N, F = k[:3]
                    for f in F:
                        c = np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]]); L = np.linalg.norm(c)
                        if L > 1e-7 and c @ N[list(f)].sum(0) < -.1 * L: bad[(n, m)] = bad.get((n, m), 0) + 1
        return bad
    def bymat(s): d = {}; [d.__setitem__(m, d.get(m, 0) + sum(len(f) - 2 for k in ks for f in k[2])) for ms in s.o.values() for m, ks in ms.items()]; return d
    def pack(s, S, pad=2, fill=.98):
        """Карта света S×S: каждая деталь — прямоугольник в своём масштабе, раскладка полками. Возвращает пикселей на метр."""
        ch = {}
        for name, ms in s.o.items():
            if name.split(".")[0] in ("glass", "glow", "tmp"): continue
            for ks in ms.values():
                for k in ks: ch.setdefault(k[6], []).append(k)
        B = []
        for ks in ch.values(): lo = np.min([k[5].min(0) for k in ks], 0); hi = np.max([k[5].max(0) for k in ks], 0); B.append((ks, lo, np.maximum(hi - lo, 1e-5), ks[0][7]))
        def lay(d):
            n = np.array([np.maximum(2, np.ceil(w * d * m)) for _, _, w, m in B]); rt = n[:, 1] > n[:, 0]; n[rt] = n[rt][:, ::-1]; n = np.minimum(n, S - 2 * pad); od = np.lexsort((-n[:, 0], -n[:, 1])); x = y = pad; h = 0; pos = np.zeros_like(n); sh = []
            for i in od:                                        # полка: первая, где хватает места
                w, hh = n[i] + pad
                for q in sh:
                    if q[0] + w <= S: pos[i] = q[0], q[1]; q[0] += w; break
                else:
                    if y + hh > S: return None
                    pos[i] = pad, y; sh.append([pad + w, y]); y += hh
            return pos, n, rt
        lo, hi = 5., 600.
        for _ in range(14): m = (lo + hi) / 2; lo, hi = (m, hi) if lay(m) else (lo, m)
        pos, n, rt = lay(lo); area = 0
        for (ks, l0, w, _), p, q, r in zip(B, pos, n, rt):
            for k in ks:
                t = (k[5] - l0) / w; t = t[:, ::-1] if r else t; t = (p + .3 + t * (q - .6)) / S; k[5][:] = np.c_[t[:, 0], 1 - t[:, 1]]
            area += q.prod()
        print(f"карта света {S}: {len(B)} кусков, {lo / 100:.2f} пикс/см, занято {area / S / S * 100:.0f}%"); return lo
    def build(s, mats, tint=None, col=None):
        import bpy; from kit import scans; out = {}
        for name, ms in s.o.items():
            piv = s.piv.get(name, np.zeros(3)); P, N, UV, C, F, mi, off, U1 = [], [], [], [], [], [], 0, []
            for i, (m, ks) in enumerate(ms.items()):
                q_ = scans.L.get(m, dict(m=.12 if m == 'net' else 1., grain='v')); fl = q_['grain'] == 'u'
                for p, n, f, uv, c, l_, gi_, lm_ in ks: P.append(p); N.append(n); UV.append((uv[:, ::-1] if fl else uv) / q_['m']); C.append(c); U1.append(l_); F += [[k + off for k in q] for q in f]; mi += [i] * len(f); off += len(p)
            P, N, UV, C = np.concatenate(P), np.concatenate(N), np.concatenate(UV), np.concatenate(C); C = tint(P, N, C) if tint else C
            me = bpy.data.meshes.new(name); q = P - piv; me.from_pydata(np.c_[q[:, 0], -q[:, 2], q[:, 1]].tolist(), [], F); me.polygons.foreach_set("material_index", mi); me.polygons.foreach_set("use_smooth", [True] * len(F)); li = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", li)
            uv = me.uv_layers.new(name="UV0"); uv.data.foreach_set("uv", UV[li].astype(np.float32).ravel()); u1 = me.uv_layers.new(name='UV1'); u1.data.foreach_set('uv', np.clip(np.concatenate(U1), 0, 1)[li].astype(np.float32).ravel()); me.uv_layers.active = uv; ca = me.color_attributes.new("tint", "FLOAT_COLOR", "CORNER"); ca.data.foreach_set("color", np.c_[np.clip(C, 0, 1), np.ones(len(C))][li].astype(np.float32).ravel()); me.color_attributes.active_color = ca; na = me.attributes.new('custom_normal', 'FLOAT_VECTOR', 'CORNER'); na.data.foreach_set('vector', np.c_[N[:, 0], -N[:, 2], N[:, 1]][li].astype(np.float32).ravel())
            for m in ms: me.materials.append(mats(m))
            o = bpy.data.objects.new(name, me); o.location = (piv[0], -piv[2], piv[1]); (col or bpy.context.scene.collection).objects.link(o); out[name] = o
        return out
