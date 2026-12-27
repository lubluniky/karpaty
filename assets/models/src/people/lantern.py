"""Тот, кто стоит на рельсах: шинель, фуражка, фонарь в опущенной руке. -> assets/models/faceless-lantern.glb"""
import sys; from wear import *
OUT = "out/faceless-lantern.glb"; step_ = os.environ.get("STEP", "all"); reset()
h = Human(tall=1.86, gender=1., age=.8, muscle=.4, weight=.3, height=.75, extra={"head/head-scale-vert-incr": .3})
r = h.rig.pos; p = Pose()                       # стоит неестественно прямо: ноги вместе, руки по швам, подбородок чуть опущен
for sd, x in (("l", 1), ("r", -1)): h.rig.set_world(p, f"upperarm_{sd}", qfrom(h.dir(f"upperarm_{sd}", f"lowerarm_{sd}"), np.array([.17 * x, -1, 0.]))); h.rig.set_world(p, f"lowerarm_{sd}", qfrom(h.dir(f"lowerarm_{sd}", f"hand_{sd}"), np.array([.10 * x, -1, .05])))
h.curl(p, "r", {"index": (62, 78, 40), "middle": (66, 80, 40), "ring": (68, 80, 40), "pinky": (70, 80, 40)}, thumb=(26, 14, 34)); h.rebase(p)
def dress():
    c = coat(h, hem=.24, flare=.085, waist=.03); u, f, _ = h.part("body"); w = h.w[u]; ok = sel(w, h, "head", "hand_l", "hand_r", *[f"{a}_0{j}_{s}" for a in FING for j in (1, 2, 3) for s in "lr"]) < .5; f2 = [q for q in f if ok[q].all()]; V0 = h.v[u]; q = Pose()
    for sd, x in (("l", 1), ("r", -1)): q[f"upperarm_{sd}"] = qaxis((0, 0, 1), 16 * x)
    q["spine_02"] = qaxis((0, 1, 0), 7); V1 = h.skin(q)[u]; v = verts(c); nk = r["neck_01"][1]; pin = np.clip((v[:, 1] - (nk + .005)) / .03, 0, 1)
    cloth(c, ([V0, V1, V0], f2), [1, 12, 26], settle=22, grow=.035, stiff=22, bend=3.5, mass=.5, quality=5, pin=pin); return c
c, = stage("lantern_coat", dress); log("пальто", len(c.data.vertices)); v = verts(c)
act(c); mod(c, "SUBSURF", levels=1); apply(c); v = verts(c); n = normals(v.astype(F), tris(c)); col = collar(c, h, up=.10, lean=.036, gap=.30)
# борт и пуговицы: рельефом и бляшками
nk = r["neck_01"][1]; fr = n[:, 2] > .15; edge = 1 / (1 + np.exp(-(v[:, 0] + .055) / .0025)); rel = np.where(fr, edge * .004, 0.); seam = lambda d, w=.004: -np.exp(-(d / w) ** 2) * .0022; rel += seam(v[:, 0]) * (n[:, 2] < -.3) * (v[:, 1] < nk); rel += np.where(fr, seam(v[:, 0] + .062, .002), 0); rel += seam(v[:, 1] - 1.12 - .02 * np.sin(v[:, 2] * 9), .005) * (np.abs(v[:, 0]) < .19); attr(c, "relief", rel); wet = np.clip((.62 - v[:, 1]) / .45, 0, 1) * .7 + np.clip(n[:, 1], 0, 1) * .5 + noise(v.astype(np.float32), 7, 2, 3) * .35; attr(c, "wet", np.clip(wet, 0, 1)); mud = np.clip((.36 - v[:, 1]) / .14 + noise(v.astype(np.float32), 22, 4, 3) * .9, 0, 1)[:, None]; attr(c, "tint", 1 + mud * (np.array([1.9, 1.55, 1.15]) - 1)); cv = verts(col); attr(col, "wet", np.full(len(cv), .3)); attr(col, "tint", np.ones((len(cv), 3))); attr(col, "relief", np.zeros(len(cv)))
wool = mat("wool", "caban", .33, (.030, .032, .037), sat=0., rough=.82, bump=1.1, attrs=("tint", "wet", "relief")); [o.data.materials.clear() or o.data.materials.append(wool) for o in (c, col)]
btn = []; tr = cKDTree(v[fr])
for y in (nk - .10, nk - .22, nk - .34, nk - .46):
    for x in (-.035, .075): q = v[fr][tr.query([x, y, .16])[1]]; m = n[fr][tr.query([x, y, .16])[1]]; a = np.cross(m, (0, 1, 0)); a /= np.linalg.norm(a); b = np.cross(m, a); t = np.arange(14) / 14 * 2 * np.pi; btn.append(rings("btn", [q + m * d + (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * k * .0125 for k, d in ((1, .001), (1.05, .005), (.8, .0075), (.4, .0085))]))
btn = join("buttons", *btn); btn.data.materials.append(mat("btn", None, tint=(.32, .22, .10), rough=.34, metal=1., noise=(90, .0006)))
hd, _ = head(h, blur=22); hd.data.materials.append(mat("skin", None, tint=(.62, .60, .60), rough=.5, attrs=("tint", "relief"))); band, crown, vis, bad = cap(h); attr(crown, "tint", np.ones((len(crown.data.vertices), 3))); attr(crown, "wet", np.full(len(crown.data.vertices), .4)); attr(crown, "relief", np.zeros(len(crown.data.vertices))); crown.data.materials.append(wool); band.data.materials.append(mat("band", "caban", .33, (.05, .012, .010), sat=0., rough=.8)); vis.data.materials.append(mat("patent", None, tint=(.010, .010, .011), rough=.22, noise=(40, .0004))); bad.data.materials.append(btn.data.materials[0])
u, f, _ = h.part("body"); hands = {}
fing = {s: [f"hand_{s}"] + [f"{a}_0{j}_{s}" for a in FING for j in (1, 2, 3)] for s in "lr"}
for sd in "lr": o = mesh("hand_" + sd, h.v[u], f, h.part("body")[2]); keep(o, sel(h.w[u], h, *fing[sd]) + sel(h.w[u], h, f"lowerarm_{sd}") * (h.v[u][:, 1] < r[f"hand_{sd}"][1] + .05) > .45); mod(o, "SUBSURF", levels=2); apply(o); o.data.materials.append(mat("skinh", image=f"{SYS}/skins/old_caucasian_male/old_lightskinned_male_diffuse.png", tint=(.40, .37, .37), rough=.45) if sd == "l" else hands["l"].data.materials[0]); hands[sd] = o
tr_ = [tube(h, "leg_" + sd, sd, ("thigh", "calf"), .020, .055, .34) for sd in "lr"]; [t.data.materials.append(wool) for t in tr_]; [(attr(t, "tint", np.full((len(t.data.vertices), 3), 1.4)), attr(t, "wet", np.full(len(t.data.vertices), .8)), attr(t, "relief", noise(verts(t).astype(np.float32), (9, 26, 9), 7, 2) * .006)) for t in tr_]
sh, SW = shoes(h, "shoes02"); mod(sh, "SUBSURF", levels=1); apply(sh); sh.data.materials.append(mat("boot", "brown_leather", .4, (.10, .09, .09), sat=.2, rough=.38, noise=(60, .0008)))
# фонарь: висит под сжатыми пальцами правой руки
ln = poly("Lantern_01"); polymat(ln, tint=(.8, .75, .7), glow=(1., .10, .03)); K = 1.12; lv = verts(ln) * K; top = lv[:, 1].max(); gr = np.mean([r[f"{a}_0{j}_r"] for a in FING[1:4] for j in (2, 3)], 0); lv = np.stack([lv[:, 2], lv[:, 1], -lv[:, 0]], 1); piv = gr + np.array([.004, .006, 0]); lv = lv + piv - [0, top - .004, 0]; setv(ln, lv); gi = next(i for i, m in enumerate(ln.data.materials) if "glass" in m.name); gp = np.zeros(len(lv)); [gp.__setitem__(list(q.vertices), 1) for q in ln.data.polygons if q.material_index == gi]; attr(ln, "glow", gp[:, None] * np.array([1., 1., 1.])); lc = lv[gp > 0].mean(0); log("фонарь: ручка", piv.round(3), "свет", lc.round(3), "низ", lv[:, 1].min().round(3)); h.rig.bone("lantern", "hand_r", piv)
[o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)) for o in bpy.data.objects if o.type == "MESH"]
if step_ == "view": view("out/lantern-hi.png", views=("front", "34", "back"), light="lamp"); view("out/lantern-face.png", obs=[hd], views=("front", "34"), light="torch", size=(420, 420), at=r["head"] + [0, .06, .04], dist=1.1); sys.exit()
pad = lambda W: np.hstack([W, np.zeros((len(W), 1))]); one = lambda k: (lambda v, f: np.eye(len(h.rig.names))[[h.rig.names.index(k)] * len(v)]); tw = lambda **k: (lambda v, f: pad(transfer(h, v, smooth=6, f=f, **k))); arms = [f"{a}_{s}" for a in ("upperarm", "lowerarm", "hand", "clavicle") for s in "lr"]
M = Man("faceless-lantern", h.rig); M.add(P("coat", c, 1500, tw(drop=("head", *fing["l"][1:], *fing["r"][1:])), 1.), P("collar", col, 170, tw(only=("neck_01", "spine_03"))), P("buttons", btn, 60, one("spine_02"), lod=(0,)), P("head", hd, 420, tw(only=("head", "neck_01")), 1.6, ext=.006), P("band", band, 90, one("head")), P("crown", crown, 200, one("head")), P("visor", vis, 80, one("head"), ext=.004), P("badge", bad, 24, one("head"), 1.5, lod=(0,)), *[P("hand_" + s, hands[s], 420, tw(only=fing[s]), 1.5, ext=.004) for s in "lr"], *[P("leg_" + s, t, 70, tw(only=(f"calf_{s}", f"thigh_{s}"))) for s, t in zip("lr", tr_)], P("shoes", sh, 240, tw(only=("foot_l", "foot_r", "calf_l", "calf_r")), ext=.006), P("lantern", ln, 1300, one("lantern"), 1.8, ext=.004))
M.build(1024, emit=True)
S = np.sin; tau = 2 * np.pi
def idle(t):                                     # почти не дышит; качается только фонарь
    q = Pose(); q.add("spine_03", .25 * S(tau * t / 6)); q.add("head", 5, 0, 3.5); q.add("neck_01", 2); q.add("lantern", 1.6 * S(tau * t / 2), 0, 1.0 * S(tau * t / 3 + .6)); return q
def turn(t):                                     # медленно находит тебя лицом
    q = idle(t % 6); a = np.clip((t - .6) / 3.2, 0, 1); a = a * a * (3 - 2 * a); q["neck_01"] = qmul(R_(0, 26 * a, 0), q["neck_01"]); q["head"] = qmul(R_(0, 48 * a, 9 * a), q["head"]); return q
def lift(t):                                     # поднимает фонарь: «стой»
    q = idle(0); a = np.clip(t / 1.8, 0, 1); a = a * a * (3 - 2 * a); q["upperarm_r"] = R_(-68 * a, 0, -12 * a); q["lowerarm_r"] = R_(-38 * a, 0, 0); q["lantern"] = qmul(R_(106 * a, 0, 12 * a), R_(9 * S(t * 5.2) * np.exp(-max(0, t - 1.) * 1.1) * min(1, t), 0, 0)); return q
from kit.anim import R as R_
M.clip("idle", 6, idle); M.clip("stare", 5, turn, loop=False); M.clip("special", 4, lift, loop=False, events={"hit": 1.8}); M.extras = {"light": {"bone": "lantern", "offset": (lc - piv).round(4).tolist(), "color": "#ff2a12"}, "height": 1.86}; M.save(OUT)
