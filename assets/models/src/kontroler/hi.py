"""Контролер, подробная модель: человек MPFB2 обычного роста одевается (wear.py), потом вытягивается до 2,5 м. Голова остаётся человеческой: поэтому он «почти человек».
    . assets/models/src/hands/src; python assets/models/src/kontroler/hi.py      -> /tmp/stage-people/kontroler_hi.{blend,npz}"""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../hands"))
from wear import *
from scipy.interpolate import PchipInterpolator
from people import rig as prig
OUT = "/tmp/stage-people/kontroler_hi"
FNG = [f"{a}_0{j}" for a in FING for j in (1, 2, 3)]
def build():
    """-> (h исходный, части {имя: (объект, веса по костям MakeHuman)})"""
    h = Human(tall=1.82, gender=1., age=.85, muscle=.35, weight=.22, height=.7, extra={"head/head-scale-vert-incr": .35}); r = h.rig.pos; p = Pose()
    for sd, x in (("l", 1), ("r", -1)): h.rig.set_world(p, f"upperarm_{sd}", qfrom(h.dir(f"upperarm_{sd}", f"lowerarm_{sd}"), np.array([.20 * x, -1, 0.]))); h.rig.set_world(p, f"lowerarm_{sd}", qfrom(h.dir(f"lowerarm_{sd}", f"hand_{sd}"), np.array([.12 * x, -1, .05])))
    h.rebase(p); hs = [f"hand_{s}" for s in "lr"] + [f"{a}_{s}" for a in FNG for s in "lr"]
    def dress():
        c = coat(spread(h), hem=.235, flare=.085, waist=.03, fold=.012, name="kcoat"); u, f, _ = h.part("body"); w = h.w[u]; ok = sel(w, h, "head", *hs) < .5; f2 = [q for q in f if ok[q].all()]; v = verts(c); nk = r["neck_01"][1]; pin = np.clip((v[:, 1] - (nk - .01)) / .03, 0, 1)
        cloth(c, ([x[u] for x in lower(h)], f2), [1, 6, 11, 16, 21], settle=24, grow=.03, stiff=22, bend=2.4, mass=.5, quality=6, pin=pin); return c
    c, = stage("kontroler_coat", dress); act(c); mod(c, "SUBSURF", levels=1); apply(c); v = verts(c); n = normals(v.astype(F), tris(c)); col = collar(c, h, up=.080, lean=.030, gap=.34, name="kcollar"); nk = r["neck_01"][1]
    fr = n[:, 2] > .15; edge = 1 / (1 + np.exp(-(v[:, 0] + .055) / .0025)); rel = np.where(fr, edge * .004, 0.); seam = lambda d, w=.004: -np.exp(-(d / w) ** 2) * .0022; rel += seam(v[:, 0]) * (n[:, 2] < -.3) * (v[:, 1] < nk) + np.where(fr, seam(v[:, 0] + .062, .002), 0) + seam(v[:, 1] - 1.10 - .02 * np.sin(v[:, 2] * 9), .005) * (np.abs(v[:, 0]) < .19); attr(c, "relief", rel)
    # сукно вытерто на локтях, плечах и краях борта, низ в пыли
    dust = np.clip((.5 - v[:, 1]) / .3 + noise(v.astype(np.float32), 18, 4, 3) * .8, 0, 1)[:, None]; attr(c, "tint", 1 + dust * (np.array([1.8, 1.65, 1.45]) - 1)); attr(c, "wet", np.clip(np.clip(n[:, 1], 0, 1) * .35 + noise(v.astype(np.float32), 7, 2, 3) * .25, 0, 1)); k = len(verts(col)); attr(col, "wet", np.zeros(k)); attr(col, "tint", np.ones((k, 3))); attr(col, "relief", np.zeros(k))
    wool = mat("k.wool", "caban", .30, (.024, .028, .038), sat=0., rough=.84, bump=.28, attrs=("tint", "wet", "relief")); [o.data.materials.clear() or o.data.materials.append(wool) for o in (c, col)]
    brass = mat("k.brass", None, tint=(.38, .25, .10), rough=.30, metal=1., noise=(90, .0006)); steel = mat("k.steel", None, tint=(.42, .40, .37), rough=.27, metal=1., noise=(160, .0005)); btn = []; tr = cKDTree(v[fr])
    for y in (nk - .09, nk - .20, nk - .31, nk - .42):
        for x in (-.035, .075): i = tr.query([x, y, .16])[1]; q, m = v[fr][i], n[fr][i]; a = np.cross(m, (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(m, a); t = np.arange(14) / 14 * 2 * np.pi; btn.append(rings("btn", [q + m * d + (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * s * .0125 for s, d in ((1, .001), (1.05, .005), (.8, .0075), (.4, .0085))]))
    btn = join("kbuttons", *btn); btn.data.materials.append(brass)
    hd, _ = head(h, blur=30, name="khead"); hd.data.materials.append(mat("k.skin", None, tint=(.56, .60, .62), rough=.55, attrs=("tint", "relief"))); band, crown, vis, bad = cap(h, name="kcap", tilt=.16, drop=.012); k = len(crown.data.vertices); attr(crown, "tint", np.ones((k, 3))); attr(crown, "wet", np.zeros(k)); attr(crown, "relief", np.zeros(k)); crown.data.materials.append(wool); band.data.materials.append(mat("k.band", "caban", .33, (.052, .011, .010), sat=0., rough=.8)); vis.data.materials.append(mat("k.patent", None, tint=(.010, .010, .011), rough=.20, noise=(40, .0004))); bad.data.materials.append(brass)
    # ремень закрывает шов юбки, манжеты — край рукава
    leather = mat("k.belt", "brown_leather", .3, (.10, .085, .08), sat=.2, rough=.36, noise=(60, .0006)); W0 = sel(transfer(h, v), h, "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", *hs); q = v[(np.abs(v[:, 1] - 1.105) < .04) & (W0 < .3)]; cc = (q.min(0) + q.max(0)) / 2; an = np.arctan2(q[:, 0] - cc[0], q[:, 2] - cc[2]); rr = np.hypot(q[:, 0] - cc[0], q[:, 2] - cc[2]); th = np.arange(72) / 72 * 2 * np.pi; from scipy.ndimage import gaussian_filter1d
    rad = gaussian_filter1d(np.array([np.percentile(rr[np.abs((an - t + np.pi) % (2 * np.pi) - np.pi) < .09], 92) for t in th]), 2, mode="wrap") + .003; ring = lambda y, d: np.stack([cc[0] + np.sin(th) * (rad + d), 0 * th + y, cc[2] + np.cos(th) * (rad + d)], 1); belt = rings("kbelt", [ring(1.080, -.012), ring(1.079, .002), ring(1.082, .005), ring(1.106, .0055), ring(1.130, .005), ring(1.133, .002), ring(1.132, -.012)], cap=False); belt.data.materials.append(leather)
    fz = cc[2] + rad[0] + .006; bx = lambda x0, x1, y0, y1, z: rings("bk", [np.array([(x, y, z + d) for x, y in ((x0 + e, y0 + e), (x1 - e, y0 + e), (x1 - e, y1 - e), (x0 + e, y1 - e))]) for e, d in ((0, -.004), (0, .003), (.003, .006))]); buck = bx(-.030, .034, 1.074, 1.138, fz); mod(buck, "BEVEL", width=.004, segments=2); apply(buck); buck.data.materials.append(brass); cuffs = []
    for sd in "lr": a_, b_ = r[f"lowerarm_{sd}"], r[f"hand_{sd}"]; d = (b_ - a_) / np.linalg.norm(b_ - a_); e1 = np.cross(d, (0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); t = np.arange(40) / 40 * 2 * np.pi; cuffs.append(rings("cuff", [b_ + d * k + (np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * e2) * q for k, q in ((-.062, .050), (-.064, .062), (-.060, .0655), (.034, .064), (.040, .0615), (.038, .055), (-.02, .052))], cap=False))
    cuff = join("kcuffs", *cuffs); mod(cuff, "SUBSURF", levels=1); apply(cuff); k = len(cuff.data.vertices); attr(cuff, "tint", np.ones((k, 3))); attr(cuff, "wet", np.zeros(k)); attr(cuff, "relief", np.zeros(k)); cuff.data.materials.append(wool)
    u, f, uv = h.part("body"); skin = mat("k.hand", image=f"{SYS}/skins/old_caucasian_male/old_lightskinned_male_diffuse.png", tint=(.37, .44, .50), rough=.5); P_ = {}
    pad = lambda W: W; tw = lambda o, **k: transfer(h, verts(o), smooth=6, f=tris(o), **k); one = lambda o, b: np.eye(len(h.rig.names))[[h.rig.names.index(b)] * len(o.data.vertices)]
    P_["coat"] = c, tw(c, drop=("head", *hs)); P_["collar"] = col, tw(col, only=("neck_01", "spine_03")); P_["buttons"] = btn, one(btn, "spine_02"); P_["head"] = hd, tw(hd, only=("head", "neck_01"))
    P_["belt"] = belt, one(belt, "spine_01"); P_["buckle"] = buck, one(buck, "spine_01"); cx = verts(cuff)[:, 0] > 0; P_["cuffs"] = cuff, np.eye(len(h.rig.names))[np.where(cx, h.rig.names.index("lowerarm_l"), h.rig.names.index("lowerarm_r"))]
    for k, o in (("band", band), ("crown", crown), ("visor", vis), ("badge", bad)): P_[k] = o, one(o, "head")
    for sd in "lr":
        g = [f"hand_{sd}"] + [f"{a}_{sd}" for a in FNG]; o = mesh("khand_" + sd, h.v[u], f, uv); keep(o, sel(h.w[u], h, *g) + sel(h.w[u], h, f"lowerarm_{sd}") * (h.v[u][:, 1] < r[f"hand_{sd}"][1] + .05) > .45); mod(o, "SUBSURF", levels=2); apply(o); o.data.materials.append(skin); P_["hand_" + sd] = o, tw(o, only=(*g, f"lowerarm_{sd}"))
        t = tube(h, "kleg_" + sd, sd, ("thigh", "calf"), .020, .055, .36); t.data.materials.append(wool); k = verts(t); attr(t, "tint", np.full((len(k), 3), 1.3)); attr(t, "wet", np.zeros(len(k))); attr(t, "relief", noise(k.astype(np.float32), (9, 26, 9), 7, 2) * .006); P_["leg_" + sd] = t, tw(t, only=(f"calf_{sd}", f"thigh_{sd}"))
    sh, _ = shoes(h, "shoes03", "kshoes"); mod(sh, "SUBSURF", levels=1); apply(sh); sh.data.materials.append(mat("k.boot", "brown_leather", .4, (.09, .08, .08), sat=.2, rough=.30, noise=(60, .0008))); P_["shoes"] = sh, tw(sh, only=("foot_l", "foot_r", "calf_l", "calf_r")); return h, P_, steel, brass
# ---- вытягивание ----
class Tall:
    """Ноги в 1,5 раза длиннее, туловище в 1,25, руки в 1,8. Голова и фуражка своего размера, кисти на пятую часть больше, пальцы длиннее ещё на 15 %."""
    ARM = {"upperarm": 1.68, "lowerarm": 1.92}
    def __init__(s, h):
        r = h.rig.pos; s.h = h; s.nm = h.rig.names; ny, hy = r["neck_01"][1], r["head"][1]; hip = r["thigh_l"][1]; k = [(-.05, -.05), (0, 0), (.09, .10), (hip, 1.40), (1.02 * hip + .16, 1.40 + .22), (ny, 2.06), (hy, 2.06 + (hy - ny) * 1.45), (hy + .5, 2.06 + (hy - ny) * 1.45 + .5)]; s.fy = PchipInterpolator(*zip(*k)); s.hip, s.ny = hip, ny; s.J, s.M = {}, {}
        for n in s.nm:
            par = h.rig.par[n]; b, sd = (n[:-2], n[-1]) if n[-2:] in ("_l", "_r") else (n, "")
            if b in s.ARM or b == "hand" or b in FNG: s.J[n] = s.body(r[n][None])[0] if b == "upperarm" else s.J[par] + s.M[par] @ (r[n] - r[par]); u = h.tail[n] - r[n] if b != "hand" else r[f"middle_01_{sd}"] - r[n]; u = u / np.linalg.norm(u); z, e = (1., s.ARM[b]) if b in s.ARM else (1.18, 1. if b == "hand" else 1.16); s.M[n] = z * (np.eye(3) + (e - 1) * np.outer(u, u))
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
        for q, x, z in (("f", .09, .13), ("s", .19, 0), ("b", .09, -.13)): R.bone(f"coat_{q}1_{s}", "hips", (x * sx, 1.36, z)); R.bone(f"coat_{q}2_{s}", f"coat_{q}1_{s}", (x * sx * 1.1, .88, z * 1.1))
    R.tail = tail; return R
def weights(T, R, W):
    o = np.zeros((len(W), len(R.names)))
    for i, n in enumerate(T.nm): o[:, R.names.index(MAP.get(n, n))] += W[:, i]
    return o
def skirt(v, W, R):
    """Полы с ног на coat_*."""
    st = prig.step; ix = R.names.index; f = st(-v[:, 1], -1.42, -1.22); lo = st(-v[:, 1], -1.0, -.76); a = np.arctan2(v[:, 0], v[:, 2]); nm = [n for n in R.names if n.startswith("coat_") and n[6] == "1"]; A = np.array([np.arctan2(R.pos[n][0], R.pos[n][2]) for n in nm]); d = np.abs((a[:, None] - A + np.pi) % (2 * np.pi) - np.pi); w = np.exp(-(d / .45) ** 2) + 1e-9; w /= w.sum(1)[:, None]
    arm = sum(W[:, ix(f"{b}_{s}")] for b in ("upperarm", "forearm", "hand", "fingers") for s in "lr"); f = f * (arm < .5); W = W * (1 - f)[:, None]
    for i, n in enumerate(nm): W[:, ix(n)] = w[:, i] * f * (1 - lo); W[:, ix(n.replace("1_", "2_"))] = w[:, i] * f * lo
    return W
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
        v = T(verts(o), W); W = weights(T, R, W); W = skirt(v, W, R) if k == "coat" else W; setv(o, v); D[k] = (o, W)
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
    G_ = R.fk(p); Q = R_(0, yaw, 0); lo, hi = [], []
    for k, (o, W) in D.items():
        v = verts(o).astype(float); q = np.zeros_like(v)
        for i, n in enumerate(R.names):
            m = W[:, i] > 1e-4
            if m.any(): a, t = G_[n]; M = np.stack([qrot(a, e) for e in np.eye(3)], 1); q[m] += W[m, i:i + 1] * ((v[m] - R.pos[n]) @ M.T + t)
        q = q @ np.stack([qrot(Q, e) for e in np.eye(3)], 1).T + np.asarray(at, float); setv(o, q); lo.append(q.min(0)); hi.append(q.max(0))
    return dict(zip(D, zip(lo, hi)))
from kit.anim import R as R_
if __name__ == "__main__": reset(); R, D = make(); save(R, D); view("out/k-hi.png", views=("front", "34", "back"), light="day", size=(300, 600), spp=16); view("out/k-hand.png", obs=[D["hand_r"][0], D["punch"][0], D["lever"][0]], views=("front", "side", "34l"), light="day", size=(420, 420), spp=16)
