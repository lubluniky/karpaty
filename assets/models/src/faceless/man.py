"""Безбилетник: крой montage-people (hands/wear.py) в гражданском сером, смазанная голова (flesh.py), общий скелет people/rig.py. -> out/faceless.glb
    . assets/models/src/hands/src; python man.py [man]        STEP=view — только снимок тяжёлой сцены, STEP=clips — клипы и экспорт без запекания"""
import os, sys; sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "hands")]
from wear import *
from people import rig as RG, moves
from kit.model import _raster
import json, struct, subprocess, tempfile
KIND = next((a for a in sys.argv[1:] if not a.startswith("-")), "man"); NAME = "faceless" if KIND == "man" else "faceless-" + KIND; STEP = os.environ.get("STEP", "all"); OUT = f"out/{NAME}.glb"; TMP = os.environ.get("KIT", "/root/kit") + "/faceless"; S = int(os.environ.get("SIZE", 2048)); reset()
h = Human(tall=1.77, gender=1., age=.75, muscle=.35, weight=.35, height=.5); r = h.rig.pos
# ---- наш скелет на суставах этого тела ----
MAP = {"root": "Root", "hips": "pelvis", "spine": "spine_01", "chest": "spine_03", "neck": "neck_01", "head": "head", **{f"{a}_{s}": f"{b}_{s}" for s in "lr" for a, b in (("clavicle", "clavicle"), ("upperarm", "upperarm"), ("forearm", "lowerarm"), ("hand", "hand"), ("thumb", "thumb_01"), ("thigh", "thigh"), ("calf", "calf"), ("foot", "foot"), ("toe", "ball"))}}
at = {k: r[v] for k, v in MAP.items() if v in r}; at["root"] = np.zeros(3); tip = {"head": np.array([0, h.v[h.gv["body"]][:, 1].max(), r["head"][2]])}
for s in "lr": at[f"fingers_{s}"] = np.mean([r[f"{a}_01_{s}"] for a in FING[1:]], 0); tip |= {f"fingers_{s}": h.tail[f"middle_03_{s}"], f"thumb_{s}": h.tail[f"thumb_03_{s}"], f"toe_{s}": h.tail[f"ball_{s}"]}
R = RG.human(extra=RG.COAT, at=at, tip=tip)
os.makedirs('/tmp/stage-people', exist_ok=True); PK = f'/tmp/stage-people/{NAME}-rig.pkl', f'/tmp/stage-people/{NAME}-bake.pkl'
def mine(n):
    if n in ("Root", "root", "pelvis"): return "hips"
    if n in ("spine_01", "spine_02"): return "spine"
    if n == "spine_03": return "chest"
    if n == "neck_01": return "neck"
    for a, b in (("thumb", "thumb"), ("index", "fingers"), ("middle", "fingers"), ("ring", "fingers"), ("pinky", "fingers"), ("lowerarm", "forearm"), ("ball", "toe")):
        if n.startswith(a): return b + n[-2:]
    return n
CV = np.zeros((len(h.rig.names), len(R.names)));
for i, n in enumerate(h.rig.names): CV[i, R.names.index(mine(n))] = 1
def weld(fn):
    """Веса считаем на сшитой сетке: у двойников по шву развёртки они обязаны совпасть, иначе в движении ткань рвётся."""
    def f(v, t): u, i = np.unique(np.round(v, 5), axis=0, return_inverse=True); i = i.reshape(-1); w = fn(u, i[t]); return w[i]
    return f
def tw(**k): return weld(lambda v, t: transfer(h, v, smooth=5, f=t, **k) @ CV)
fing = {s: [f"hand_{s}"] + [f"{a}_0{j}_{s}" for a in FING for j in (1, 2, 3)] for s in "lr"}
ARMS = [f"{a}_{s}" for a in ("upperarm", "lowerarm", "hand") for s in "lr"]
def diffuse(w, t, n):
    from scipy.sparse import coo_matrix, diags; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(w),) * 2).tocsr(); A = ((A + A.T) > 0).astype(float); A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    for _ in range(n): w = .4 * w + .6 * (A @ w)
    return w
_sl = {}
def sleeve(o):
    """Доля рукава 0..1. Где рукав, а где бок, решаем по выкройке: там руки разведены на 30°. На готовом пальто рука висит вплотную к боку, и расстояние врёт."""
    v, t = verts(o), tris(o)
    if "m" not in _sl:
        H0 = spread(h); c0 = coat(H0, **CUT); v0, q = verts(c0), H0.rig.pos; bpy.data.objects.remove(c0); N = len(v0); m = np.zeros(N)
        for s, x in (("l", 1), ("r", -1)):
            a, b, c = q[f"upperarm_{s}"], q[f"lowerarm_{s}"], q[f"hand_{s}"]; d = np.full(N, 9.); al = (v0 - a) @ ((b - a) / np.linalg.norm(b - a))
            for p, p2, hi in ((a, b, 1.), (b, c, 1.4)): e = p2 - p; k = np.clip((v0 - p) @ e / (e @ e), 0, hi); d = np.minimum(d, np.linalg.norm(v0 - p - k[:, None] * e, axis=1))
            lim = .098 - .016 * RG.step(al, .08, .22); m = np.maximum(m, (1 - RG.step(d, lim - .006, lim + .008)) * RG.step(al, -.012, .050) * (v0[:, 0] * x > 0))
        _sl["m"] = m
    m = _sl["m"]; N = len(m); assert N <= len(v), "выкройка не та, что в кэше ткани"; print("выкройка", N, "готовое", len(v), "рукав", int((m > .5).sum()))
    # после сглаживания сетки первые N точек — точки выкройки, остальные берут среднее соседей
    from scipy.sparse import coo_matrix; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (len(v),) * 2).tocsr(); g = np.r_[m, np.zeros(len(v) - N)]; has = np.r_[np.ones(N), np.zeros(len(v) - N)]
    for _ in range(3): n_ = A @ has; new = (A @ (g * has)) / np.maximum(n_, 1e-9); g = np.where(has > 0, g, new); has = np.maximum(has, n_ > 0)
    return g
def smoothseam(v, t, g, n=45):
    """Под мышкой симуляция выворачивает складку наизнанку, и туда печётся чужая нормаль: разглаживаем ткань вдоль стыка рукава с боком."""
    k = np.clip(diffuse((4 * g * (1 - g))[:, None], t, 25) * 5, 0, 1) * RG.step(-v[:, 1], -1.40, -1.33)[:, None]
    for _ in range(n): v = v + k * (diffuse(v, t, 1) - v)
    return v
def coatw(o):
    v, t = verts(o), tris(o); g = sleeve(o)
    WT = transfer(h, v, drop=("head", *ARMS, *fing["l"], *fing["r"])) @ CV; WA = transfer(h, v, only=[a for a in ARMS if a[0] != "h"]) @ CV; WT = diffuse(WT, t, 8); d = RG.coat(v, R, {n: WT[:, i] for i, n in enumerate(R.names)}, top=.97, soft=.12); WT = np.stack([d.get(n, np.zeros(len(v))) for n in R.names], 1)
    m = diffuse(g, t, 12)[:, None]; w = diffuse(WT * (1 - m) + WA * m, t, 8); tr = cKDTree(v)
    def f(q, _): d, i = tr.query(q, 3); k = 1 / (d + 1e-4); return (w[i] * (k / k.sum(1)[:, None])[..., None]).sum(1)
    return f
def tuck(col, c):
    """Нижний край ворота уходит под пальто: после упрощения сеток между ними не остаётся щелей."""
    b = bmesh.new(); b.from_mesh(c.data); E = np.array([G(np.array([x.co[:]], float))[0] for x in b.verts if x.is_boundary]); b.free(); E = E[E[:, 1] > r["neck_01"][1] - .06]; q = verts(col); dy = q[:, 1] - E[cKDTree(E).query(q)[1], 1]; q[:, 1] -= .018 * RG.step(-dy, .001, .010); setv(col, q)
CUT = dict(hem=.50, flare=.055, waist=.022, ease=.017, fold=.008)
one = lambda k: (lambda v, t: np.eye(len(R.names))[[R.names.index(k)] * len(v)])
def scene():
    """Тяжёлая сцена: всё, с чего печём."""
    def dress():
        c = coat(spread(h), **CUT); u, f, _ = h.part("body"); w = h.w[u]; ok = sel(w, h, "head", *fing["l"], *fing["r"]) < .5; f2 = [q for q in f if ok[q].all()]; v = verts(c); nk = r["neck_01"][1]; pin = np.clip((v[:, 1] - (nk - .01)) / .03, 0, 1); cloth(c, ([x[u] for x in lower(h)], f2), [1, 6, 11, 16, 21], settle=20, grow=.035, stiff=20, bend=2., mass=.5, quality=5, pin=pin); return c
    c, = stage(f"faceless_coat_{KIND}", dress); act(c); mod(c, "SUBSURF", levels=1); apply(c); v = verts(c); g = sleeve(c)
    for s, x in (("l", 1), ("r", -1)): b_, c_ = r[f"lowerarm_{s}"], r[f"hand_{s}"]; e = (c_ - b_) / np.linalg.norm(c_ - b_); al = (v - c_) @ e; v = v + (.030 * RG.step(al, -.11, .0) * RG.step(g, .3, .7) * (v[:, 0] * x > 0))[:, None] * e      # манжета длиннее: кисть сидит внутри рукава
    v = smoothseam(v, tris(c), g); setv(c, v); n = normals(v.astype(F), tris(c)); col = collar(c, h, up=.075, lean=.034, gap=.36); tuck(col, c); nk = r["neck_01"][1]; V = v.astype(np.float32); fr = n[:, 2] > .15
    # борт, швы, карманы: рельеф; износ и вода: краска
    edge = 1 / (1 + np.exp(-(v[:, 0] + .040) / .002)) * np.exp(-np.maximum(v[:, 0] + .04, 0) / .05); seam = lambda d, w=.003: -np.exp(-(d / w) ** 2) * .0020; ax = np.abs(v[:, 0]); px, py = ax - .125, v[:, 1] - .93 + .22 * (ax - .125); pock = np.clip((.088 - np.abs(px)) / .003, 0, 1) * np.clip((.028 - np.abs(py)) / .003, 0, 1) * fr
    rel = np.where(fr, edge * .0055 + seam(v[:, 0] + .047, .0018), 0.) + pock * .0045 + seam(v[:, 0]) * (n[:, 2] < -.3) * (v[:, 1] < nk) + noise(V, 26, 5, 3) * .0012; attr(c, "relief", rel); wet = .10 + np.clip((.72 - v[:, 1]) / .30, 0, 1) * .55 + np.clip(n[:, 1], 0, 1) * .75 + np.clip(noise(V, (30, 2.4, 30), 2, 3) * 1.2, 0, 1) * .45; attr(c, "wet", np.clip(wet, 0, 1)); worn = np.clip(noise(V, 9, 4, 3) * .9 + .15, 0, 1); mud = np.clip((.585 - v[:, 1]) / .10 + noise(V, 22, 4, 3) * .8, 0, 1)[:, None] * .7; attr(c, "tint", (1 + .45 * worn[:, None]) * (1 - mud) + np.array([.84, .77, .66]) * .9 * mud); [attr(col, k, np.full((len(col.data.vertices), 3), z)) for k, z in (("tint", 1.25), ("wet", .35), ("relief", 0))]
    wool = mat("wool", "caban", .30, (.084, .078, .071), sat=0., rough=.96, bump=.55, attrs=("tint", "wet", "relief")); [o.data.materials.clear() or o.data.materials.append(wool) for o in (c, col)]; tr = cKDTree(v[fr]); B_ = []
    for y in (nk - .11, nk - .25, nk - .39, nk - .53): j = tr.query([.004, y, .17])[1]; q = v[fr][j]; m = n[fr][j]; a = np.cross(m, (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(m, a); t = np.arange(18) / 18 * 2 * np.pi; B_.append(rings("btn", [q + m * (d + .004) + (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * k * .0145 for k, d in ((1, .000), (1.05, .003), (.92, .0045), (.75, .0030), (.3, .0030))]))
    btn = join("buttons", *B_); btn.data.materials.append(mat("btn", None, tint=(.030, .025, .021), rough=.30, noise=(90, .0004)))
    z = np.load(f"{TMP}/man-head.npz"); hv = z["v"]; top = h.v[h.gv["body"]][:, 1].max(); eye = h.v[h.gv["helper-l-eye"]].mean(0); k = (top - eye[1]) / (1.752 - 1.640); hv = (hv - [0, 1.640, .115]) * k + [0, eye[1], eye[2] + .004]; from faceless.heavy import keep as kp; m = hv[:, 1] > nk - .035; C = np.c_[z["c"], z["r"]]; tr3 = z["f"][m[z["f"]].all(1)]; u = np.unique(tr3); ix = np.full(len(hv), -1); ix[u] = np.arange(len(u)); hd = big("head", hv[u], ix[tr3]); q = hv[u].astype(np.float32); hr = np.clip((.47 - C[u, 3]) / .10, 0, 1); qn = np.abs(normals(q.astype(F), ix[tr3])[:, 0]); st = noise(q, (330, 26, 26), 3, 2) * (1 - qn) + noise(q, (26, 330, 26), 4, 2) * qn      # пряди: поперёк расчёса мелко, вдоль крупно
    # кожа тёмная и матовая (в кабине лампа в полуметре от лба), складки глубже, по смазу тянутся полосы; волосы сухие, блик только на прядях
    sc = .21 * (np.clip(C[u, :3], .004, 1) / .5) ** 1.9 * (1 + .30 * noise(q, (9, 120, 60), 5, 3) + .16 * noise(q, 70, 6, 3))[:, None]; attr(hd, "tint", sc * (1 - hr[:, None]) + C[u, :3] * .72 * (1 + .9 * st[:, None]) * hr[:, None]); attr(hd, "wet", .30 * (1 - hr) + hr * np.clip(.18 + .5 * st, 0, .5)); attr(hd, "relief", noise(q, 340, 3, 2) * .00012 * (1 - hr) + st * .0007 * hr); sk = mat("skin", None, tint=(1, 1, 1), rough=.86, attrs=("tint", "wet", "relief")); hd.data.materials.append(sk)
    u, f, uv = h.part("body"); hands = {}
    for s in "lr": o = mesh("hand_" + s, h.v[u], f, uv); keep(o, sel(h.w[u], h, *fing[s]) + sel(h.w[u], h, f"lowerarm_{s}") * (h.v[u][:, 1] < r[f"hand_{s}"][1] + .05) > .45); mod(o, "SUBSURF", levels=2); apply(o); hands[s] = o
    hm = mat("skinh", image=f"{SYS}/skins/old_caucasian_male/old_lightskinned_male_diffuse.png", tint=(.135, .185, .25), rough=.74); [o.data.materials.append(hm) for o in hands.values()]
    legs = [tube(h, "leg_" + s, s, ("thigh", "calf"), .020, .055, .90) for s in "lr"]; dark = mat("trouser", "caban", .22, (.085, .084, .090), sat=0., rough=.88, bump=.2, attrs=("tint", "wet", "relief"))
    for t in legs: q = verts(t); qn = normals(q.astype(F), tris(t)); q = q - qn * (.020 * RG.step(q[:, 1], .50, .70))[:, None]; setv(t, q); q32 = q.astype(np.float32); t.data.materials.append(dark); attr(t, "tint", np.full((len(q), 3), 1.)); attr(t, "wet", np.clip((.45 - q[:, 1]) / .3, 0, 1)); attr(t, "relief", noise(q32, (26, 5, 26), 7, 3) * .0035 + noise(q32, (8, 24, 8), 8, 2) * .0035 * np.clip((.22 - q[:, 1]) / .12, 0, 1) + np.exp(-((q[:, 0] - np.sign(q[:, 0]) * .1) / .004) ** 2) * (q[:, 2] > .02) * .002)
    sh, _ = shoes(h, "shoes03"); mod(sh, "SUBSURF", levels=1); apply(sh); sh.data.materials.append(mat("boot", "brown_leather", .4, (.07, .062, .060), sat=.2, rough=.36, noise=(60, .0008)))
    [o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)) for o in bpy.data.objects if o.type == "MESH"]
    # шарф: закрывает шею, поэтому поворот головы дальше человеческого не рвёт кожу
    c0 = np.array([0, nk + .002, r["neck_01"][2] + .012]); t = np.arange(72) / 72 * 2 * np.pi; RR = []
    for a_, (y, k) in enumerate(((-.050, .052), (-.030, .066), (-.008, .0725), (.010, .070), (.016, .064), (.026, .0675), (.044, .066), (.056, .058), (.052, .048))): RR.append(np.stack([np.sin(t) * (k + .0035 * np.sin(5 * t + a_)), c0[1] + y + .010 * np.cos(t + .7) - .016 * np.clip(np.cos(t), 0, 1), c0[2] + np.cos(t) * (k * 1.08 + .003 * np.sin(4 * t + a_ * 2)) * np.where(np.cos(t) < 0, .84, 1)], 1))
    sc_ = rings("scarf", RR, cap=False); act(sc_); mod(sc_, "SUBSURF", levels=2); apply(sc_); q = verts(sc_).astype(np.float32); attr(sc_, "relief", noise(q, (20, 60, 20), 12, 2) * .004); attr(sc_, "tint", np.full((len(q), 3), 1.)); attr(sc_, "wet", np.full(len(q), .3)); sc_.data.materials.append(mat("scarf", "knitted_fleece", .16, (.150, .128, .108), sat=.2, rough=.92, bump=.5, attrs=("tint", "wet", "relief"))); sc_.data.polygons.foreach_set("use_smooth", [True] * len(sc_.data.polygons))
    return dict(scarf=sc_, coat=c, collar=col, buttons=btn, head=hd, hands=hands, legs=legs, shoes=sh)
def big(name, v, f):
    me = bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set("co", B(v).astype(np.float32).ravel()); me.loops.add(len(f) * 3); me.loops.foreach_set("vertex_index", f.astype(np.int32).ravel()); me.polygons.add(len(f)); me.polygons.foreach_set("loop_start", np.arange(len(f), dtype=np.int32) * 3); me.update(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o
def low_head(o, tris_=1500): from kit.model import reduce; v, f = reduce(verts(o).astype(np.float32), tris(o), 20000, 5); q = mesh("low_head", v, f); act(q); b = bmesh.new(); b.from_mesh(q.data); bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=.0004); b.to_mesh(q.data); b.free(); mod(q, "DECIMATE", ratio=tris_ / len(tris(q))); apply(q); return q
def headw(v, t):
    a, b = r["neck_01"], r["head"]; W = np.zeros((len(v), len(R.names))); y = v[:, 1]; he = RG.step((y - b[1] + .035) * .952 + (v[:, 2] - b[2]) * .306, -.018, .012); ne = RG.step(y, a[1] - .02, a[1] + .03); I = R.names.index; W[:, I("head")] = he; W[:, I("neck")] = (1 - he) * ne; W[:, I("chest")] = (1 - he) * (1 - ne); return W
M = Man(NAME, R)
if STEP != "clips":
    z = scene()
    if STEP in ("view", "both"): view("out/man-hi.png", views=("front", "34", "back"), light="torch", spp=16); view("out/man-face.png", obs=[z["head"], z["collar"], z["coat"], z["scarf"]], views=("front", "34", "-40:0"), light="torch", size=(420, 480), at=r["head"] + [0, .05, .03], dist=1.25, spp=16); STEP == "view" and sys.exit()
    M.add(P("coat", z["coat"], 2700, coatw(z["coat"]), 1.), P("collar", z["collar"], 260, tw(only=("neck_01", "spine_03")), 1.1), P("scarf", z["scarf"], 230, tw(only=("neck_01", "spine_03")), .9), P("buttons", z["buttons"], 96, one("chest"), lod=(0,)), P("head", z["head"], 1500, weld(headw), 2.5, low=low_head(z["head"]), ext=.006), *[P("hand_" + s, z["hands"][s], 620, tw(only=fing[s]), 1.7, ext=.004) for s in "lr"], *[P("leg_" + s, t, 240, tw(only=(f"calf_{s}", f"thigh_{s}")), .8) for s, t in zip("lr", z["legs"])], P("shoes", z["shoes"], 520, tw(only=("foot_l", "foot_r", "ball_l", "ball_r", "calf_l", "calf_r")), 1.1, ext=.006)); M.build(S)
    # тело стояло на нуле босым, подошва ушла под пол: поднимаем всё на её толщину
    lift = np.array([0, -float(M.V[:, 1].min()), 0]); M.V = (M.V + lift).astype(M.V.dtype); at = {k: p + lift * (k != "root") for k, p in at.items()}; tip = {k: p + lift for k, p in tip.items()}; print("подошва", lift[1]); d = pickle.load(open(PK[1], "rb")); d["V"] = M.V; pickle.dump(d, open(PK[1], "wb")); pickle.dump((at, tip), open(PK[0], "wb"))
else: M.load(); at, tip = pickle.load(open(PK[0], "rb"))
M.rig = RG.human(extra=RG.COAT, at=at, tip=tip)
from faceless import near; near.model(M)      # кисть вплотную к глазам: грани из-под пальто отданы пальцам и манжетам
# ---- порядок рассыпания в альфу цвета ----
if M.tex["color"].mode != "RGBA":
    n = M.tex["color"].width; tri = np.full((n, n), -1, np.int64); bar = np.zeros((n, n, 3)); _raster(M.UV.astype(float), M.FA, n, 0., tri, bar); m = tri >= 0; q = (M.V[M.FA[tri[m]]] * bar[m][..., None]).sum(1).astype(np.float32); d = noise(q, 15, 31, 4) + .22 * noise(q, 130, 32, 2); d = .02 + .96 * np.argsort(np.argsort(d)) / len(d); from scipy.ndimage import distance_transform_edt as edt; ix = edt(~m, return_distances=False, return_indices=True); a = np.zeros((n, n), np.float32); a[m] = d; a = a[ix[0], ix[1]]; im = M.tex["color"].convert("RGBA"); im.putalpha(Image.fromarray((a * 255 + .5).astype(np.uint8))); M.tex["color"] = im
# под мышкой рукав вдавлен в бок, луч запекания ловит соседний слой, и нормаль смотрит внутрь: там берём нормаль самой сетки
from scipy.ndimage import gaussian_filter as gf, maximum_filter as mf
q = np.asarray(M.tex['normal'].convert('RGB')).astype(np.float32) / 127.5 - 1; bad = q[..., 2] < .42; w = np.clip(gf(mf(bad.astype(np.float32), 9), 3), 0, 1)[..., None]; q = q * (1 - w) + np.array([0, 0, 1], np.float32) * w; q /= np.linalg.norm(q, axis=2, keepdims=True) + 1e-6; print("нормаль вправлена, доля карты %.4f" % bad.mean()); M.tex['normal'] = Image.fromarray(((q + 1) * 127.5).round().clip(0, 255).astype(np.uint8))
for k, d in (('normal', 2), ('orm', 4)):      # предел видеопамяти на монстра 3,3 МБ: цвет 2048, нормали 1024, шероховатость 512
    M.tex[k] = M.tex[k].resize((M.tex['color'].width // d,) * 2, Image.LANCZOS)
# движения считаются пять минут, а зависят только от костей: повторно берём из файла
import hashlib; CP = f"/tmp/stage-people/{NAME}-clips-{hashlib.md5(b''.join(open(m.__file__, 'rb').read() for m in (moves, RG, sys.modules['kit.anim'])) + open(PK[0], 'rb').read()).hexdigest()[:10]}.pkl"; only = os.environ.get("CLIPS")
if os.path.exists(CP) and not only: M.clips, M.more = pickle.load(open(CP, "rb")); print("движения из файла")
else: moves.faceless(M, only=only.split(",") if only else None); only or pickle.dump((M.clips, getattr(M, "more", {})), open(CP, "wb"))
M.extras = {"look": KIND, "height": 1.77, "melt": 1, **getattr(M, "more", {})}
def glb(path): b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; return json.loads(b[20:20 + n]), b[28 + n:]
def graft(path, J, D):
    """Вставить в свежую модель материал и сжатые карты из готовой."""
    j, d = glb(path); d = bytearray(d); im = [dict(x) for x in J["images"]]
    for x in im: v = J["bufferViews"][x["bufferView"]]; d += b"\0" * (-len(d) % 16); o = v.get("byteOffset", 0); x["bufferView"] = len(j["bufferViews"]); j["bufferViews"].append({"buffer": 0, "byteOffset": len(d), "byteLength": v["byteLength"]}); d += D[o:o + v["byteLength"]]
    d += b"\0" * (-len(d) % 4); j.update({k: J[k] for k in ("materials", "textures", "samplers") if k in J}, images=im); j["buffers"][0]["byteLength"] = len(d)
    for k in ("extensionsUsed", "extensionsRequired"): e = sorted({*j.get(k, []), *(x for x in J.get(k, []) if "texture" in x or "material" in x)}); e and j.__setitem__(k, e)
    t = json.dumps(j).encode(); t += b" " * (-len(t) % 4); open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(t) + len(d)) + struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(d), 0x4E4942) + bytes(d))
def export(path):
    """Как Model.save, но материал двусторонний: полы пальто видно изнутри."""
    raw = path + ".raw"; M.save(raw + ".glb", lods=(.36, .10), raw=True); b = open(raw + ".glb", "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); j["materials"][0]["doubleSided"] = True; D_ = bytearray(b[28 + n:]); D_ += b"\0" * (-len(D_) % 4); o = len(D_); k = len(M.V); D_ += np.c_[RG.shade([p.name for p in M.parts], M.FA, M.PID, k, M.V), RG.order([p.name for p in M.parts], M.FA, M.PID, k)].tobytes()
    # цвет вершин гасит штаны и студит кожу, в альфе очередь таяния; развёртка в float: у обликов (looks.py) тот же материал и тот же лист
    j["bufferViews"].append({"buffer": 0, "byteOffset": o, "byteLength": len(D_) - o, "target": 34962}); j["accessors"].append({"bufferView": len(j["bufferViews"]) - 1, "componentType": 5126, "count": k, "type": "VEC4"}); [p["attributes"].__setitem__("COLOR_0", len(j["accessors"]) - 1) for m in j["meshes"] for p in m["primitives"]]; j["buffers"][0]["byteLength"] = len(D_)
    keep = glb("assets/models/faceless.glb") if os.environ.get("TEX") == "keep" else None      # менялись только клипы или сетка: карты берём сжатыми из готовой модели, это минуты против секунд
    if keep: [j.pop(k, None) for k in ("images", "textures", "samplers")]; j["materials"] = [{"name": j["materials"][0].get("name", "faceless"), "doubleSided": True}]
    t = json.dumps(j).encode(); t += b" " * (-len(t) % 4); open(raw + ".glb", "wb").write(struct.pack("<III", 0x46546C67, 2, 28 + len(t) + len(D_)) + struct.pack("<II", len(t), 0x4E4F534A) + t + struct.pack("<II", len(D_), 0x4E4942) + bytes(D_))
    q = subprocess.run([os.environ["KIT"] + "/gltfpack", "-i", raw + ".glb", "-o", path, "-kn", "-km", "-ke", "-kv", "-cc", "-vtf", "-vn", "10", "-tc", "-tq", "9", "-tj", "8", "-tu", "normal"], capture_output=True, text=True); print(q.stdout[-300:], q.stderr[-500:]); q.returncode and sys.exit("gltfpack"); d = tempfile.mkdtemp(); [M.tex[k].save(f"{d}/{k}.png") for k in M.tex]
    # сжатие forge-2-tex, но из исходных карт, а не из уже сжатых: цвет не портится дважды
    if keep: graft(path, *keep)
    os.environ.get("TEX") not in ("0", "keep") and subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../../tools/tex/glb.mjs"), path, "--color", "8x8", "--normal", "6x6", "--orm", "8x8", *[x for k in M.tex for x in (f"--from-{k}", f"{d}/{k}.png")]], check=True); [os.remove(f"{d}/{k}.png") for k in M.tex]; os.rmdir(d)
    os.replace(raw + ".json", path[:-4] + ".json"); os.remove(raw + ".glb"); i = json.load(open(path[:-4] + ".json")); i["pace"] = {k: c["pace"] for k, c in i["clips"].items() if "pace" in c}; i.update(M.extras); json.dump(i, open(path[:-4] + ".json", "w"), ensure_ascii=False, indent=1); M.log(path, f"{os.path.getsize(path) / 1e6:.2f} МБ", i["tris"], {k: c["dur"] for k, c in i["clips"].items()})
export(OUT); [M.tex[k].convert("RGB").resize((1024, 1024)).save(f"out/{NAME}-{k}.jpg") for k in M.tex]
