"""Скелет людей «Кінцевої»: один на безбилетников, напарника, Мавку, Контролера. Правки согласуй с faceless.

    from people import rig                      # PYTHONPATH ставит kit/on
    r = rig.human()                             # kit.anim.Rig, 25 костей, рост 1,75, поза A
    r = rig.human(extra=rig.COAT)               # плюс полы пальто coat_*; свои кости только ПОСЛЕ базовых
    w = rig.skin(v, r)                          # веса тела по точкам v (N,3) -> {кость: (N,)}, для Part(skin=...)

Договор
- Метры, Y вверх, лицом в +Z, ноль между подошвами. ЛЕВОЕ (_l) — это +X: лицом в +Z левая рука там.
- В покое оси всех костей совпадают с осями мира (kit/anim.py). R(x, y, z): x+ кивок вперёд, y+ поворот влево, z+ подъём к +X.
- Поза A снята с Human Base Meshes (мужчина, приведён к 1,75): руки опущены на 22° от вертикали, ладони к бёдрам, стопы на 0,18 от середины и чуть врозь.
- Имена и порядок базовых костей не меняются. Клипы из moves.py трогают только их; одежду догоняет rig.swing.
- Другой рост: rig.human(height=1.63). Масштаб единый, повороты клипов те же, сдвиг hips умножить на height / 1.75 (делает rig.fit)."""
import numpy as np
from kit.anim import Rig, Pose
H = 1.75
# кость: (родитель, точка). Правая сторона строится отражением.
MID = [("root", None, (0, 0, 0)), ("hips", "root", (0, .960, .005)), ("spine", "hips", (0, 1.085, -.008)), ("chest", "spine", (0, 1.250, -.020)), ("neck", "chest", (0, 1.478, .004)), ("head", "neck", (0, 1.585, .030))]
ARM = [("clavicle", "chest", (.022, 1.440, .035)), ("upperarm", "clavicle", (.186, 1.422, -.014)), ("forearm", "upperarm", (.294, 1.148, -.014)), ("hand", "forearm", (.379, .925, .062)), ("fingers", "hand", (.424, .838, .104)), ("thumb", "hand", (.376, .893, .098))]
LEG = [("thigh", "hips", (.092, .925, .008)), ("calf", "thigh", (.137, .498, -.004)), ("foot", "calf", (.178, .088, -.058)), ("toe", "foot", (.219, .022, .070))]
TIP = {"head": (0, 1.75, .035), **{f"{n}_{s}": (x * sx, y, z) for s, sx in (("l", 1), ("r", -1)) for n, x, y, z in (("fingers", .447, .745, .112), ("thumb", .383, .842, .178), ("toe", .243, .012, .165))}}
BASE = [n for n, _, _ in MID] + [f"{n}_{s}" for t in (ARM, LEG) for s in "lr" for n, _, _ in t]
# полы пальто: перед, бок, зад с каждой стороны, по два звена. Крепятся к тазу.
COAT = [(f"coat_{p}{k}_{s}", "hips" if k == 1 else f"coat_{p}1_{s}", (x * sx, y, z)) for s, sx in (("l", 1), ("r", -1)) for p, x, z in (("f", .080, .125), ("s", .175, .0), ("b", .080, -.125)) for k, y in ((1, .930), (2, .690))]
SKIRT = COAT
HAIR = [("hair_b1", "head", (0, 1.60, -.10)), ("hair_b2", "hair_b1", (0, 1.48, -.12))]
# куда смотрит сгиб: локти назад, колени вперёд (для Rig.ik)
HINT = {**{f"upperarm_{s}": np.array([0, 0, -1.]) for s in "lr"}, **{f"thigh_{s}": np.array([0, 0, 1.]) for s in "lr"}}
def human(height=H, extra=(), at=None, tip=None):
    """at — свои точки суставов {кость: точка} для тела с другими пропорциями; у extra тогда сдвиг вместе с тазом."""
    r, k = Rig(), height / H; at0 = at or {}
    def put(n, p, at): r.bone(n, p, at0[n] if n in at0 else np.asarray(at, float) * k + ((r.pos["hips"] - np.array([0, .960, .005])) if at0 and n.startswith("coat") else 0))
    for n, p, at in MID: put(n, p, at)
    for t in (ARM, LEG):
        for s, sx in (("l", 1), ("r", -1)):
            for n, p, at in t: put(f"{n}_{s}", p if p in ("chest", "hips") else f"{p}_{s}", (at[0] * sx, at[1], at[2]))
    for n, p, at in extra: put(n, p, at)
    assert r.names[:len(BASE)] == BASE; r.hint = HINT; r.k = k; r.tip = {n: np.asarray(p, float) * k for n, p in TIP.items()} | (tip or {}); return r
def fit(pose, k):
    """Клип для роста 1,75 -> другой рост: повороты те же, сдвиги умножить."""
    p = pose.copy(); p.move = {n: np.asarray(v, float) * k for n, v in pose.move.items()}; return p
def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def skin(v, r):
    """Веса гладкого тела в позе A: каждый сустав — плоскость с мягким переходом, поэтому локоть и колено гнутся без «шланга»."""
    v = np.asarray(v, float); k = r.k; P = r.pos; W = {n: np.zeros(len(v)) for n in BASE}; left = v[:, 0] >= 0
    def cut(a, b, c, w):       # доля «дальше точки b» по биссектрисе a-b-c
        d = (b - a) / (np.linalg.norm(b - a) + 1e-9) + (c - b) / (np.linalg.norm(c - b) + 1e-9); return step((v - b) @ (d / np.linalg.norm(d)), -w * k, w * k)
    # туловище
    sp, ch, ne = cut(P["hips"], P["spine"], P["chest"], .09), cut(P["spine"], P["chest"], P["neck"], .11), cut(P["chest"], P["neck"], P["head"], .035)
    he = step((v[:, 1] / k - 1.5375) * .952 + (v[:, 2] / k - .015) * .306, -.024, .008)      # плоскость от подбородка к затылку: челюсть едет с головой
    body = {"hips": 1 - sp, "spine": sp * (1 - ch), "chest": ch * (1 - ne), "neck": ne * (1 - he), "head": he}; arms = np.zeros(len(v)); legs = np.zeros(len(v))
    for s, m in (("l", left), ("r", ~left)):
        sx = 1 if s == "l" else -1; a, b, c, d = (P[f"{n}_{s}"] for n in ("clavicle", "upperarm", "forearm", "hand")); u = (c - b) / np.linalg.norm(c - b)
        # плечо: наклонная плоскость от подмышки к верху дельты, переход шире сверху
        # рука отделена от бока линией от подмышки вниз, выше подмышки переход расширяется к верху дельты
        x, y = sx * v[:, 0] / k, v[:, 1] / k; line = .190 + np.maximum(0, 1.30 - y) * .25 - np.maximum(0, y - 1.30) * .10; soft = .010 + .045 * step(y, 1.27, 1.43); up = step(x, line - soft, line + soft) * m * (y > .70)
        fo, ha = cut(b, c, d, .035) * up, cut(c, d, r.tip[f"fingers_{s}"], .022) * up; fi = cut(d, P[f"fingers_{s}"], r.tip[f"fingers_{s}"], .016) * up
        # большой палец: ближе к его оси, чем к оси ладони
        t0, t1, h1 = P[f"thumb_{s}"], r.tip[f"thumb_{s}"], P[f"fingers_{s}"]
        def seg(p, q): w = q - p; h = np.clip((v - p) @ w / (w @ w), 0, 1); return np.linalg.norm(v - p - h[:, None] * w, axis=1)
        th = step(np.minimum(seg(d, h1), seg(h1, r.tip[f"fingers_{s}"])) - seg(t0, t1), -.004 * k, .014 * k) * step((v - t0) @ ((t1 - t0) / np.linalg.norm(t1 - t0)), -.02 * k, .014 * k) * up * (ha > .5)
        cl = step(sx * v[:, 0], .03 * k, .13 * k) * step(v[:, 1], 1.30 * k, 1.42 * k) * m * .6 * (1 - ne)
        W[f"upperarm_{s}"] = up * (1 - fo); W[f"forearm_{s}"] = fo * (1 - ha); W[f"hand_{s}"] = ha * (1 - fi) * (1 - th); W[f"fingers_{s}"] = fi * (1 - th); W[f"thumb_{s}"] = th * ha; W[f"clavicle_{s}"] = cl * (1 - up); arms += up + cl * (1 - up)
        # нога: пах по наклонной плоскости
        a, b, c, d = (P[f"{n}_{s}"] for n in ("thigh", "calf", "foot", "toe")); n = np.array([sx * .35, -.94, 0]); le = step((v - a) @ n, -.05 * k, .07 * k) * m * (1 - up) * (v[:, 1] < 1.05 * k); ca = cut(a, b, c, .045) * le
        # щиколотка: голень сверху, стопа ниже и впереди
        n = np.array([0, -.80, .60]); an = step((v - c) @ n, -.022 * k, .030 * k) * ca; to = step(v[:, 2], d[2] - .018 * k, d[2] + .022 * k) * an
        W[f"thigh_{s}"] = le * (1 - ca); W[f"calf_{s}"] = ca * (1 - an); W[f"foot_{s}"] = an * (1 - to); W[f"toe_{s}"] = to; legs += le
    rest = np.clip(1 - arms - legs, 0, 1)
    for n, w in body.items(): W[n] = w * rest
    t = sum(W.values()); return {n: w / np.maximum(t, 1e-9) for n, w in W.items()}
def smooth(W, faces, n=4, keep=.4):
    """Сгладить веса по рёбрам сетки (faces — многоугольники или (F,3)): убирает ступеньки у подмышки и паха."""
    from scipy.sparse import coo_matrix
    e = np.array([(f[i], f[(i + 1) % len(f)]) for f in faces for i in range(len(f))]); N = len(next(iter(W.values()))); A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (N, N)).tocsr(); A.data[:] = 1; d = np.maximum(np.asarray(A.sum(1)).ravel(), 1); K = list(W); M = np.stack([W[k] for k in K], 1)
    for _ in range(n): M = M * keep + (A @ M) / d[:, None] * (1 - keep)
    return {k: M[:, i] for i, k in enumerate(K)}
def coat(v, r, W, top=.95, soft=.10):
    """Перевесить полы с ног на coat_*: v ниже top отходит трём соседним полосам по углу вокруг тела."""
    v = np.asarray(v, float); k = r.k; W = {n: w.copy() for n, w in W.items()}; f = step(-v[:, 1], -top * k, -(top - soft) * k); lo = step(-v[:, 1], -.75 * k, -.62 * k); a = np.arctan2(v[:, 0], v[:, 2]); names = [n for n in r.names if n.startswith("coat_") and n[6] == "1"]
    A = np.array([np.arctan2(r.pos[n][0], r.pos[n][2]) for n in names]); d = np.abs((a[:, None] - A + np.pi) % (2 * np.pi) - np.pi); w = np.exp(-(d / .42) ** 2) + 1e-9; w /= w.sum(1)[:, None]
    for n in W: W[n] = W[n] * (1 - f)
    for i, n in enumerate(names): W[n] = w[:, i] * f * (1 - lo); W[n.replace("1_", "2_")] = w[:, i] * f * lo
    return W
if __name__ == "__main__":
    r = human(extra=COAT); W = r.fk(Pose())
    for n in r.names: assert np.allclose(W[n][1], r.pos[n]); print(f"{n:12s} <- {str(r.par[n]):12s} {np.round(r.pos[n], 3)}")
    for s in "lr": print(s, "плечо–локоть–кисть", *(round(float(np.linalg.norm(r.rest(f'{n}_{s}'))), 3) for n in ("forearm", "hand")), "бедро–колено–стопа", *(round(float(np.linalg.norm(r.rest(f'{n}_{s}'))), 3) for n in ("calf", "foot")))
def livid(V, seed=5):
    """Холодные пятна на коже: гладкий шум по месту в теле, поэтому на швах развёртки не рвётся. Возвращает множитель цвета."""
    g = np.random.default_rng(seed).random((32, 32, 32)); o = np.zeros(len(V))
    for size, w in ((.036, .6), (.014, .4)):
        p = np.asarray(V, float) / size + 100; i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f)
        o += w * sum(g[tuple(((i + d) % 32).T)] * np.prod(np.where(d, f, 1 - f), 1) for d in (np.array([a, b, c]) for a in (0, 1) for b in (0, 1) for c in (0, 1)))
    k = np.clip((o - .36) / .28, 0, 1)[:, None]; k = k * k * (3 - 2 * k); return (np.array([1., .90, .88]) * (1 - k) + np.array([.42, .53, .70]) * k).astype(np.float32)
def shade(names, FA, PID, n, V, legs=.5):
    """Множитель цвета по вершинам для COLOR_0.rgb: штаны вдвое темнее листа, иначе из-под пальто светится низ тела; подол пальто мокрый и тёмный; на коже холодные пятна."""
    a = np.ones((n, 3), np.float32)
    for i, k in enumerate(names):
        q = np.unique(FA[np.asarray(PID) == i])
        if k.startswith("leg"): a[q] = legs
        if k.startswith("coat"): t = np.clip((.98 - np.asarray(V)[q, 1]) / .45, 0, 1); a[q] = (1 - .52 * t * t * (3 - 2 * t))[:, None]      # подол намок
        if k.startswith(("hand", "head")): a[q] = livid(np.asarray(V)[q])
    return a
def order(names, FA, PID, n):
    """Очередь таяния по вершинам для COLOR_0.a: кожа первой, пальто последним (client/src/art/actor.ts). У кистей 0,04: по нему шейдер отличает их от лица."""
    a = np.ones(n, np.float32)
    for i, k in enumerate(names): a[np.unique(FA[np.asarray(PID) == i])] = 0. if k.startswith("head") else .04 if k.startswith("hand") else .3 if k.startswith(("scarf", "leg", "shoes", "shawl", "kepka")) else 1.
    return a
