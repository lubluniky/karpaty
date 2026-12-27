"""Контролер, подробная модель: человек MPFB2 обычного роста одевается (wear.py), потом вытягивается до 2,5 м. Голова остаётся человеческой: поэтому он «почти человек».
    . assets/models/src/hands/src; python assets/models/src/kontroler/hi.py      -> /tmp/stage-people/kontroler_hi.{blend,npz}"""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../hands"))
from wear import *
from scipy.interpolate import PchipInterpolator
from people import rig as prig
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")); from kontroler.tailor import *
OUT = "/tmp/stage-people/kontroler_hi"
FNG = [f"{a}_0{j}" for a in FING for j in (1, 2, 3)]
def build():
    """-> (h исходный, части {имя: (объект, веса по костям MakeHuman)})"""
    h = Human(tall=1.82, gender=1., age=.85, muscle=.35, weight=.22, height=.7, extra={"head/head-scale-vert-incr": .35}); r = h.rig.pos; p = Pose()
    for sd, x in (("l", 1), ("r", -1)): h.rig.set_world(p, f"upperarm_{sd}", qfrom(h.dir(f"upperarm_{sd}", f"lowerarm_{sd}"), np.array([.95 * x, -1, .12]))); h.rig.set_world(p, f"lowerarm_{sd}", qfrom(h.dir(f"lowerarm_{sd}", f"hand_{sd}"), np.array([.80 * x, -1, .30])))
    h.rebase(p); hs = [f"hand_{s}" for s in "lr"] + [f"{a}_{s}" for a in FNG for s in "lr"]
    def dress():
        c = greatcoat(h); u, f, _ = h.part("body"); w = h.w[u]; ok = sel(w, h, "head", *hs) < .5; f2 = [q for q in f if ok[q].all()]; v = verts(c); nk = r["neck_01"][1]; pin = np.clip((v[:, 1] - (nk - .01)) / .03, 0, 1)
        for sd in "lr": a, b = r[f"lowerarm_{sd}"], r[f"hand_{sd}"]; d = b - a; L = d @ d; q = (v - a) @ d / L; far = np.linalg.norm(v - a - np.clip(q, 0, 1.2)[:, None] * d, axis=1); pin = np.maximum(pin, np.clip((q - .45) / .4, 0, 1) * (far < .10))
        cloth(c, ([h.v[u]], f2), [1], settle=28, grow=.02, stiff=22, bend=2.4, mass=.5, quality=5, pin=pin); return c
    c, = stage("kontroler_coat4", dress); act(c); mod(c, "SUBSURF", levels=1); apply(c); v = verts(c); n = normals(v.astype(F), tris(c)); col = collar(c, h, up=.050, lean=.020, gap=.34, name="kcollar"); nk = r["neck_01"][1]
    fr = n[:, 2] > .10; sd_ = sides(c, SLIT, 1); over = np.clip((v[:, 0] - SLIT) / .004 + .5, 0, 1); over = np.where((v[:, 1] < .82) & (np.abs(v[:, 0] - SLIT) < .03), np.clip(sd_ * 2 + .5, 0, 1), over) * np.clip(1 - (v[:, 0] - SLIT - .10) / .08, 0, 1) * (v[:, 2] > 0) * np.clip(n[:, 2] * 3, 0, 1); v = v + n * (over * .0075)[:, None]; setv(c, v); seam = lambda d, w=.004: -np.exp(-(d / w) ** 2) * .0022; rel = seam(v[:, 0]) * (n[:, 2] < -.3) * (v[:, 1] < nk) + np.where(fr, seam(v[:, 0] - SLIT - .010, .0018) * .7 + seam(v[:, 0] - SLIT + .004, .003) * 1.3, 0); arm_ = sel(transfer(h, v), h, "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r"); rel += seam(arm_ - .5, .10) * (v[:, 1] > 1.2) * .15
    for x in (-1, 1): q = np.maximum(np.abs(v[:, 0] - x * .150 - .02 * (v[:, 1] - .98)) / .062, np.abs(v[:, 1] - .985 - .18 * x * (v[:, 0] - x * .15)) / .026); rel += fr * (np.clip((1 - q) / .06, 0, 1) * .0030 - np.exp(-((q - 1.02) / .05) ** 2) * .0016)          # клапаны карманов
    attr(c, "relief", rel)
    # сукно вытерто на локтях, плечах и краях борта, низ в пыли
    q = v.astype(np.float32); z = noise(q, 26, 4, 4); lo = noise(q, 5, 6, 3); dust = np.clip((.62 - v[:, 1]) / .40 + z * .9 + lo * .4, 0, 1)[:, None]; board = np.exp(-((v[:, 0] - SLIT) / .007) ** 2) * (n[:, 2] > .05) * np.clip(.75 + z * 1.6, 0, 1); hem = np.clip((v[:, 1].min() + .022 - v[:, 1]) / .012, 0, 1) * np.clip(.6 + z * 2, 0, 1)
    el = np.max([np.exp(-(np.linalg.norm((v - r[f"lowerarm_{s}"]) * [1, .8, 1], axis=1) / .075) ** 2) * np.clip(.35 - n[:, 2] * .9, 0, 1) for s in "lr"], 0); wr = np.max([np.exp(-(np.linalg.norm(v - r[f"hand_{s}"], axis=1) / .10) ** 2) for s in "lr"], 0); pock = np.max([np.exp(-(((v[:, 0] - x * .150) / .05) ** 2 + ((v[:, 1] - 1.0) / .022) ** 2)) for x in (-1, 1)], 0) * (n[:, 2] > .1)
    attr(c, "tint", (1 + .22 * lo[:, None]) * (1 + dust * np.array([2.7, 2.4, 1.95])) * (1 + np.clip(board + hem * .8 + pock * .5, 0, 1)[:, None] * np.array([1.5, 1.4, 1.2]))); attr(c, "wet", np.clip(np.clip(n[:, 1], 0, 1) * .25 + noise(q, 7, 2, 3) * .2 + 1.0 * el + .7 * wr, 0, 1) * (1 - dust[:, 0])); k = len(verts(col)); attr(col, "wet", np.zeros(k)); attr(col, "tint", np.ones((k, 3))); attr(col, "relief", np.zeros(k))
    wool = mat("k.wool", "caban", .30, (.024, .028, .038), sat=0., rough=.84, bump=.28, attrs=("tint", "wet", "relief")); [o.data.materials.clear() or o.data.materials.append(wool) for o in (c, col)]
    brass = mat("k.brass", None, tint=(.38, .25, .10), rough=.30, metal=1., noise=(90, .0006)); steel = mat("k.steel", None, tint=(.42, .40, .37), rough=.27, metal=1., noise=(160, .0005)); btn = []; tr = cKDTree(v[fr])
    for y in nk - .085 - .113 * np.arange(7):
        for x in (-.035, .075): i = tr.query([x, y, .16])[1]; q, m = v[fr][i], n[fr][i]; a = np.cross(m, (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(m, a); t = np.arange(14) / 14 * 2 * np.pi; btn.append(rings("btn", [q + m * d + (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * s * .0125 for s, d in ((1, .001), (1.05, .005), (.8, .0075), (.4, .0085))]))
    btn = join("kbuttons", *btn); btn.data.materials.append(brass)
    hd, _ = head(h, blur=30, name="khead"); scarf(h, hd); hd.data.materials.append(mat("k.skin", None, tint=(.46, .48, .49), rough=.55, attrs=("tint", "relief"))); band, crown, vis, bp = oldcap(h); cy_ = verts(band)[:, 1].mean() + .004; top_ = hd.copy(); top_.data = hd.data.copy(); bpy.context.collection.objects.link(top_); cut(top_, (0, cy_ - .001, 0), (0, -1, 0)); tv = verts(top_); zc = (tv[:, 2].min() + tv[:, 2].max()) / 2; zz = noise(tv.astype(np.float32), 60, 5, 4); hr = np.clip((tv[:, 1] - cy_ - .030 * np.clip((tv[:, 2] - zc) / .08, -1, 1) - .012 + zz * .012) / .012, 0, 1)[:, None] * np.clip(.86 + zz[:, None], .3, 1); attr(top_, "tint", (1 - hr) + hr * np.array([.42, .42, .44]) * (1 + .5 * noise(tv.astype(np.float32), (420, 40, 90), 5, 2)[:, None])); attr(top_, "relief", hr[:, 0] * noise(tv.astype(np.float32), (420, 40, 90), 8, 2) * .0016); top_.name = "kscalp"; cut(hd, (0, verts(band)[:, 1].mean() + .004, 0), (0, 1, 0)); k = len(crown.data.vertices); attr(crown, "tint", np.ones((k, 3))); attr(crown, "wet", np.zeros(k)); attr(crown, "relief", np.zeros(k)); crown.data.materials.append(wool); band.data.materials.append(felt := mat("k.band", "caban", .33, (.010, .020, .017), sat=0., rough=.8)); vis.data.materials.append(mat("k.patent", None, tint=(.010, .010, .011), rough=.34, noise=(70, .0008), attrs=("tint",)))
    cv = verts(col); cn = normals(cv.astype(F), tris(col)); cf = np.where((cn[:, 2] > .2) & (cv[:, 1] > nk + .0))[0]; ct = cKDTree(cv[cf]); W_ = wheel(bp + [0, 0, .001], (0, .12, 1), r=.0175); tabs = []
    for x in (-1, 1): i = cf[ct.query([x * .062, nk + .035, .10])[1]]; q, m = cv[i], cn[i]; m = m / np.linalg.norm(m); m = m * np.sign(m[2]); a = np.cross((0, 1, 0), m); a /= np.linalg.norm(a); b = np.cross(m, a); tabs.append(rings("tab", [np.array([q + a * x_ + b * y_ + m * e for x_, y_ in ((-.013 * z, -.024 * z), (.013 * z, -.024 * z), (.013 * z, .024 * z), (-.013 * z, .024 * z))]) for e, z in ((-.002, 1), (.0025, 1), (.0032, .94))])); W_ += wheel(q + m * .0034, m, r=.0095)
    bad = join("kbadge", *W_); bad.data.materials.append(brass); tab = join("ktabs", *tabs); tab.data.materials.append(felt)
    cuffs = []
    for sd in "lr": a_, b_ = r[f"lowerarm_{sd}"], r[f"hand_{sd}"]; d = (b_ - a_) / np.linalg.norm(b_ - a_); e1 = np.cross(d, (0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); t = np.arange(40) / 40 * 2 * np.pi; cuffs.append(rings("cuff", [b_ + d * k + (np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * e2) * q for k, q in ((-.030, .050), (-.032, .0580), (-.028, .0605), (.034, .0595), (.039, .0575), (.037, .052), (-.01, .050))], cap=False))
    cuff = join("kcuffs", *cuffs); mod(cuff, "SUBSURF", levels=1); apply(cuff); k = len(cuff.data.vertices); cn_ = noise(verts(cuff).astype(np.float32), 30, 5, 4); cd_ = np.min([np.abs((verts(cuff) - r[f"hand_{s}"]) @ ((r[f"hand_{s}"] - r[f"lowerarm_{s}"]) / np.linalg.norm(r[f"hand_{s}"] - r[f"lowerarm_{s}"])) - .037) + 9 * (np.sign(verts(cuff)[:, 0]) != (1 if s == "l" else -1)) for s in "lr"], 0); attr(cuff, "tint", 1 + (np.exp(-(cd_ / .007) ** 2) * np.clip(.7 + cn_ * 1.6, 0, 1))[:, None] * np.array([2., 1.8, 1.5])); attr(cuff, "wet", np.clip(.45 + cn_, 0, 1)); attr(cuff, "relief", np.zeros(k)); cuff.data.materials.append(wool)
    P_ = {}; cotton = mat("k.cotton", "rough_linen", .10, (.62, .61, .58), sat=0., rough=.92, bump=.12, attrs=("tint", "relief")); GL = gloves(h)
    pad = lambda W: W; tw = lambda o, **k: transfer(h, verts(o), smooth=6, f=tris(o), **k); one = lambda o, b: np.eye(len(h.rig.names))[[h.rig.names.index(b)] * len(o.data.vertices)]
    P_["coat"] = c, tw(c, drop=("head", "neck_01", *hs)); P_["collar"] = col, one(col, "spine_03"); P_["buttons"] = btn, one(btn, "spine_02"); q = tw(hd, only=("head", "neck_01")); k = np.clip((nk + .045 - verts(hd)[:, 1]) / .05, 0, 1)[:, None]; q = q * (1 - k); q[:, h.rig.names.index("spine_03")] += k[:, 0]; P_["head"] = hd, q
    P_["tabs"] = tab, one(tab, "spine_03"); cx = verts(cuff)[:, 0] > 0; P_["cuffs"] = cuff, np.eye(len(h.rig.names))[np.where(cx, h.rig.names.index("lowerarm_l"), h.rig.names.index("lowerarm_r"))]
    for k, o in (("band", band), ("crown", crown), ("visor", vis), ("scalp", top_)): P_[k] = o, one(o, "head")
    y = verts(bad)[:, 1] > nk + .10; P_["badge"] = bad, np.eye(len(h.rig.names))[np.where(y, h.rig.names.index("head"), h.rig.names.index("spine_03"))]
    for sd in "lr":
        g = [f"hand_{sd}"] + [f"{a}_{sd}" for a in FNG]; o = GL[sd]; o.data.materials.append(cotton); P_["hand_" + sd] = o, tw(o, only=(*g, f"lowerarm_{sd}"))
        t = tube(h, "kleg_" + sd, sd, ("thigh", "calf"), .018, .055, .22); t.data.materials.append(wool); k = verts(t); attr(t, "tint", np.full((len(k), 3), 1.3)); attr(t, "wet", np.zeros(len(k))); attr(t, "relief", noise(k.astype(np.float32), (9, 26, 9), 7, 2) * .006); P_["leg_" + sd] = t, tw(t, only=(f"calf_{sd}", f"thigh_{sd}"))
    sh, _ = shoes(h, "shoes03", "kshoes"); mod(sh, "SUBSURF", levels=1); apply(sh); sh.data.materials.append(mat("k.boot", "brown_leather", .4, (.09, .08, .08), sat=.2, rough=.30, noise=(60, .0008))); P_["shoes"] = sh, tw(sh, only=("foot_l", "foot_r", "calf_l", "calf_r")); return h, P_, steel, brass
# ---- вытягивание ----
class Tall:
    """Ноги в 1,5 раза длиннее, туловище в 1,25, руки в 1,8. Голова и фуражка своего размера, кисти на десятую больше, пальцы длиннее нормы на 15 %."""
    ARM = {"upperarm": 1.68, "lowerarm": 1.92}
    def __init__(s, h):
        r = h.rig.pos; s.h = h; s.nm = h.rig.names; ny, hy = r["neck_01"][1], r["head"][1]; hip = r["thigh_l"][1]; k = [(-.05, -.05), (0, 0), (.09, .10), (hip, 1.48), (1.02 * hip + .16, 1.48 + .22), (ny, 2.17), (hy, 2.17 + (hy - ny) * 1.45), (hy + .5, 2.17 + (hy - ny) * 1.45 + .5)]; s.fy = PchipInterpolator(*zip(*k)); s.hip, s.ny = hip, ny; s.J, s.M = {}, {}
        for n in s.nm:
            par = h.rig.par[n]; b, sd = (n[:-2], n[-1]) if n[-2:] in ("_l", "_r") else (n, "")
            if b in s.ARM or b == "hand" or b in FNG: s.J[n] = s.body(r[n][None])[0] if b == "upperarm" else s.J[par] + s.M[par] @ (r[n] - r[par]); u = h.tail[n] - r[n] if b != "hand" else r[f"middle_01_{sd}"] - r[n]; u = u / np.linalg.norm(u); z, e = (1., s.ARM[b]) if b in s.ARM else (1.10, 1. if b == "hand" else 1.045); s.M[n] = z * (np.eye(3) + (e - 1) * np.outer(u, u))
            else: s.J[n] = s.body(r[n][None])[0]
    def body(s, v):
        w = np.interp(v[:, 1], [s.hip, s.ny - .15, s.ny - .02, s.ny + .05], [1.02, 1.15, 1.13, 1.]); return np.stack([v[:, 0] * w, s.fy(v[:, 1]), v[:, 2] * np.interp(v[:, 1], [s.hip, s.ny - .1], [1., 1.05])], 1) * 1.
    def __call__(s, v, W):
        o = np.zeros_like(v); rest = np.ones(len(v))
        for i, n in enumerate(s.nm):
            if n in s.M and W[:, i].any(): o += W[:, i:i + 1] * (s.J[n] + (v - s.h.rig.pos[n]) @ s.M[n].T); rest -= W[:, i]
        return o + rest[:, None] * s.body(v)
MAP = {"root": "root", "pelvis": "hips", "spine_01": "spine", "spine_02": "chest", "spine_03": "chest", "neck_01": "neck", "head": "head", **{f"{a}_{s}": f"{b}_{s}" for s in "lr" for a, b in (("clavicle", "clavicle"), ("upperarm", "upperarm"), ("lowerarm", "forearm"), ("hand", "hand"), ("thumb_01", "thumb"), ("thigh", "thigh"), ("calf", "calf"), ("foot", "foot"), ("ball", "toe"))}}
def skeleton(T):
    """Общий скелет людей (people/rig.BASE), за ним свои кости: фаланги, полы пальто."""
    J, tl = T.J, T.h.tail; inv = {b: a for a, b in MAP.items() if a != "spine_03"}; R = Rig(); par = {n: p for n, p, _ in prig.MID}; par |= {f"{n}_{s}": (p if p in ("chest", "hips") else f"{p}_{s}") for t in (prig.ARM, prig.LEG) for s in "lr" for n, p, _ in t}; tail = {}
    for n in prig.BASE: R.bone(n, par[n], J[f"middle_01_{n[-1]}"] if n[:-2] == "fingers" else J[inv[n]])
    for s in "lr":
        for a in FING:
            for j in (1, 2, 3):
                if a == "thumb" and j == 1: continue
                n = f"{a}_0{j}_{s}"; R.bone(n, f"thumb_{s}" if (a, j) == ("thumb", 2) else f"{a}_0{j - 1}_{s}" if j > 1 else f"fingers_{s}", J[n])
            e = f"{a}_03_{s}"; tail[e] = J[e] + T.M[e] @ (tl[e] - T.h.rig.pos[e])
    hy = R.pos["hips"][1]
    for s, sx in (("l", 1), ("r", -1)):
        for q, x, z in (("f", .09, .13), ("s", .19, 0), ("b", .09, -.13)): R.bone(f"coat_{q}1_{s}", "hips", (x * sx, 1.44, z)); R.bone(f"coat_{q}2_{s}", f"coat_{q}1_{s}", (x * sx * 1.1, .88, z * 1.1))
    for s in "lr": R.bone(f"delt_{s}", par[f"upperarm_{s}"], R.pos[f"upperarm_{s}"]); R.bone(f"sleeve_{s}", f"delt_{s}", R.pos[f"forearm_{s}"])
    R.bone("cap", "head", R.pos["head"]); R.bone("scalp", "chest", R.pos["head"] - [0, TUCK, 0]); R.tail = tail; return R
TUCK = .5      # темя в покое спрятано в груди: под фуражкой ему тесно. Клипы без фуражки ставят его на место (poses.bald)
def delt(R, p, fore="forearm"):
    """Кости рукава: идут за рукой, но без закрутки вокруг её оси. Рукав круглый, закрутка ему не нужна, а у обычных костей она пережимает его жгутом. Стык у запястья закрыт манжетой."""
    for s in "lr":
        q, f = (np.asarray(p.get(f"{b}_{s}", (0, 0, 0, 1)), float) for b in ("upperarm", fore)); a = R.pos[f"{fore}_{s}"] - R.pos[f"upperarm_{s}"]; a = a / np.linalg.norm(a); t = np.append(a * (q[:3] @ a), q[3]); t /= max(np.linalg.norm(t), 1e-9); p[f"delt_{s}"] = qmul(q, qinv(t)); d = R.pos[f"hand_{s}"] - R.pos[f"{fore}_{s}"]; d = d / np.linalg.norm(d); p[f"sleeve_{s}"] = qfrom(d, qrot(qmul(t, f), d))
    return p
def share(W, R, fore="forearm"):
    W = W.copy(); ix = R.names.index
    for s in "lr":
        for a, b in (("upperarm", "delt"), (fore, "sleeve")): i = ix(f"{a}_{s}"); W[:, ix(f"{b}_{s}")] += W[:, i]; W[:, i] = 0
    return W
def weights(T, R, W):
    o = np.zeros((len(W), len(R.names)))
    for i, n in enumerate(T.nm): o[:, R.names.index(MAP.get(n, n))] += W[:, i]
    return o
def skirt(v, W, R, sf, sb):
    """Полы с ног на coat_*."""
    st = prig.step; ix = R.names.index; f = st(-v[:, 1], -1.50, -1.28); lo = st(-v[:, 1], -1.0, -.76); a = np.arctan2(v[:, 0], v[:, 2]); nm = [n for n in R.names if n.startswith("coat_") and n[6] == "1"]; A = np.array([np.arctan2(R.pos[n][0], R.pos[n][2]) for n in nm]); d = np.abs((a[:, None] - A + np.pi) % (2 * np.pi) - np.pi); w = np.exp(-(d / .45) ** 2) + 1e-9; hard = st(-v[:, 1], -1.24, -.95) * np.clip(1 - np.abs(np.sin(a)) * 1.2, 0, 1); left = np.where(v[:, 2] > 0, sf, sb) > 0; side = np.array([n[-1] == "l" for n in nm]); w *= 1 - hard[:, None] * (side[None] != left[:, None]); w /= w.sum(1)[:, None]
    arm = sum(W[:, ix(f"{b}_{s}")] for b in ("upperarm", "forearm", "hand", "fingers") for s in "lr"); f = f * (arm < .5); W = W * (1 - f)[:, None]
    for i, n in enumerate(nm): W[:, ix(n)] = w[:, i] * f * (1 - lo); W[:, ix(n.replace("1_", "2_"))] = w[:, i] * f * lo
    return W
def soften(o, W, R, r0=.17, r1=.30, n=70):
    """Веса у плеч плавнее: иначе рукав при опущенной руке подворачивается под плечо складкой."""
    from scipy.sparse import coo_matrix
    v = verts(o); f = tris(o); e = np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2).tocsr(); A.data[:] = 1; A = A.multiply(1 / np.maximum(np.asarray(A.sum(1)), 1)).tocsr(); d = np.minimum(*(np.linalg.norm(v - R.pos[f"upperarm_{s}"], axis=1) for s in "lr")); k = np.clip((r1 - d) / (r1 - r0), 0, 1)[:, None]; Q = W.copy()
    for _ in range(n): Q = Q * (1 - k * .8) + (A @ Q) * k * .8
    return Q / Q.sum(1, keepdims=True)
def palm(R, s):
    h, i, m, p = (R.pos[f"{n}_{s}"] for n in ("hand", "index_01", "middle_01", "pinky_01")); f = m - h; f = f / np.linalg.norm(f); t = i - p; t = t - (t @ f) * f; t /= np.linalg.norm(t); return np.cross(f, t) * (-1 if s == "r" else 1), f, t
def rod(name, pts, rad, n=10):
    """Круглый пруток переменной толщины по точкам."""
    P_ = np.asarray(pts, float); d = np.gradient(P_, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; a = np.cross(d, (.3, .1, .95)); a /= np.linalg.norm(a, axis=1)[:, None]; b = np.cross(d, a); t = np.arange(n) / n * 2 * np.pi; return rings(name, [p + (np.cos(t)[:, None] * x + np.sin(t)[:, None] * y) * q for p, x, y, q in zip(P_, a, b, np.broadcast_to(rad, len(P_)))])
def punch(R, steel):
    """Компостер: щипцы в правой руке. Ось щипцов вдоль ладони к большому пальцу, рычаг под пальцами на своей кости."""
    n, f, t = palm(R, "r"); c = R.pos["hand_r"] + f * .100 + n * .036; X = lambda x, y, z=0.: c + (t * x + n * y + f * z) * 1.3    # x к большому пальцу, y от ладони
    R.bone("punch", "hand_r", X(.070, .004)); R.bone("lever", "punch", X(.070, .006)); k = np.linspace(0, 1, 9)
    a = [rod("a", [X(-.075 + .145 * q, -.016 + .012 * q ** 3) for q in k], .0062 + .0015 * np.sin(k * 3)), rod("j", [X(.062, -.006), X(.082, -.013), X(.108, -.015), X(.140, -.010), X(.146, -.008)], [.009, .011, .010, .009, .006]), rod("d", [X(.128, -.016), X(.128, -.002), X(.128, .001)], [.012, .012, .009], 14), rod("p", [X(.070, .003, -.013), X(.070, .003, .013)], .0085, 12)]
    b = [rod("b", [X(-.070 + .140 * q, .026 - .020 * q ** 2) for q in k], .0060 + .0015 * np.sin(k * 3)), rod("k", [X(.062, .008), X(.082, .019), X(.108, .022), X(.138, .016)], [.009, .011, .010, .007]), rod("e", [X(.128, .020), X(.128, .009)], [.010, .007], 14)]
    out = []
    for nm, l in (("punch", a), ("lever", b)): o = join("k" + nm, *l); mod(o, "SUBSURF", levels=1); apply(o); o.data.materials.append(steel); out.append(o)
    return out
def make():
    h, P_, steel, brass = build(); T = Tall(h); R = skeleton(T); D = {}
    for k, (o, W) in P_.items():
        v0 = verts(o); sf, sb = (np.where(np.abs(v0[:, 0] - x) < .03, sides(o, x, 1), np.sign(v0[:, 0] - x)) for x in (SLIT, 0.)) if k == "coat" else (0, 0); v = T(v0, W); W = weights(T, R, W); W = skirt(v, W, R, sf, sb) if k == "coat" else W; setv(o, v); W = share(soften(o, W, R), R) if k == "coat" else W; D[k] = (o, W)
    for k in ("band", "crown", "visor", "badge"): o, W = D[k]; W = W.copy(); W[:, R.names.index("cap")] += W[:, R.names.index("head")]; W[:, R.names.index("head")] = 0; D[k] = o, W
    o, W = D["scalp"]; setv(o, verts(o) - [0, TUCK, 0]); W = np.zeros_like(W); W[:, R.names.index("scalp")] = 1; D["scalp"] = o, W
    # изнанка: видна в разрезах и под подолом
    c, W = D["coat"]; o = c.copy(); o.data = c.data.copy(); bpy.context.collection.objects.link(o); v = verts(o); keep(o, v[:, 1] < 1.38); b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.reverse_faces(b, faces=b.faces[:]); b.to_mesh(o.data); b.free(); q = verts(o); m = normals(q.astype(F), tris(o)); W2 = W[cKDTree(v).query(q)[1]]; setv(o, q + m * .006); o.data.materials.clear(); o.data.materials.append(mat("k.lining", "rough_linen", .3, (.05, .048, .05), sat=.0, rough=.75)); D["lining"] = o, W2
    leather = mat("k.leather", "brown_leather", .35, (.42, .30, .20), sat=.7, rough=.50, noise=(60, .0008), attrs=("tint", "relief", "wet")); D |= bag(c, W, R, leather, brass)
    for k, o in zip(("punch", "lever"), punch(R, steel)): D[k] = (o, None)
    N = len(R.names)
    for k, (o, W) in list(D.items()):
        if W is None: W = np.eye(N)[[R.names.index(k)] * len(o.data.vertices)]
        D[k] = (o, np.pad(W, ((0, 0), (0, N - W.shape[1])))); o.name = "k." + k; o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    top = verts(D["crown"][0])[:, 1].max(); log("рост с фуражкой", round(top, 3), "плечо", R.pos["upperarm_l"].round(3), "кисть", R.pos["hand_l"].round(3), "кончик", R.tail["middle_03_l"].round(3), "таз", R.pos["hips"].round(3)); return R, D
def save(R, D):
    use(""); bpy.data.libraries.write(OUT + ".blend", {o for o, _ in D.values()}); pickle.dump(dict(names=R.names, par=R.par, pos=R.pos, tail=R.tail, W={k: W.astype(np.float32) for k, (_, W) in D.items()}), open(OUT + ".pkl", "wb"))
def load():
    d = pickle.load(open(OUT + ".pkl", "rb")); R = Rig(); [R.bone(n, d["par"][n], d["pos"][n]) for n in d["names"]]; R.tail = d["tail"]
    with bpy.data.libraries.load(OUT + ".blend") as (a, b): b.objects = a.objects
    D = {}
    for o in b.objects: bpy.context.collection.objects.link(o); D[o.name[2:].split(".")[0]] = (o, d["W"][o.name[2:].split(".")[0]])
    return R, D
def pose(R, D, p, at=(0, 0, 0), yaw=0.):
    """Поставить подробные части в позу. at — точка пола."""
    G_ = R.fk(delt(R, p)); Q = R_(0, yaw, 0); lo, hi = [], []
    for k, (o, W) in D.items():
        v = verts(o).astype(float); q = np.zeros_like(v)
        for i, n in enumerate(R.names):
            m = W[:, i] > 1e-4
            if m.any(): a, t = G_[n]; M = np.stack([qrot(a, e) for e in np.eye(3)], 1); q[m] += W[m, i:i + 1] * ((v[m] - R.pos[n]) @ M.T + t)
        q = q @ np.stack([qrot(Q, e) for e in np.eye(3)], 1).T + np.asarray(at, float); setv(o, q); lo.append(q.min(0)); hi.append(q.max(0))
    return dict(zip(D, zip(lo, hi)))
from kit.anim import R as R_, qmul, qinv, qfrom
if __name__ == "__main__":
    reset()
    if len(sys.argv) < 2: save(*make()); sys.exit()
    R, D = load(); s = bpy.context.scene; s.cycles.device = "GPU"          # python hi.py full|face|hand — снимки из кэша
    if sys.argv[1] == "full": view("out/k-hi.png", views=("front", "34", "back"), light="day", size=(560, 640), spp=16)
    if sys.argv[1] == "face": view("out/k-face.png", obs=[D["head"][0]], views=("front", "34", "side"), light="day", size=(460, 460), spp=16, at=R.pos["head"] + [0, .02, 0], dist=1.5)
    if sys.argv[1] == "hand": view("out/k-hand.png", obs=[D["hand_r"][0]], views=("front", "side", "34l"), light="day", size=(420, 420), spp=16)
