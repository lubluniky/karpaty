"""Посмотреть тяжёлые части в Cycles: python show.py ИМЯ m jacket,jeans [виды front,34,side,back] — глина в цвете куртки, чтобы судить форму и складки."""
import sys, numpy as np, bpy
from kit import bl; from vira import human; from vira.cloth import D, put
name, who, parts = sys.argv[1:4]; pose = next((a[5:] for a in sys.argv if a.startswith("pose=")), None); views = (sys.argv[4] if len(sys.argv) > 4 else "front,34,back").split(","); bl.reset(); h = human.make(who)
def mat(n, c, r): m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = r; return m
COL = {"cardigan": ((.105, .030, .034), .9), "blouse": ((.55, .52, .46), .8), "trousers": ((.030, .031, .036), .9), "shoes": ((.022, .016, .013), .45), "body": ((.45, .28, .2), .55)}
from kit.anim import qrot; from vira import poses; from scipy.spatial import cKDTree; r = poses.face(h); MAT = None
if pose:      # тяжёлая сетка в позе: веса ближайших точек тела, для эскиза хватает
    pp = getattr(poses, pose)(r); T = r.fk(pp); names = [b for b in r.names if b in h.W]; MW = np.stack([h.W[b] for b in names], 1); tr = cKDTree(h.v); MM = np.array([np.c_[np.stack([qrot(T[b][0], e) for e in np.eye(3)], 1), T[b][1] - np.stack([qrot(T[b][0], e) for e in np.eye(3)], 1) @ r.pos[b]] for b in names])
def bend(v, only=None):
    v = np.asarray(v, float)
    if not pose: return v
    if only: w = np.zeros((len(v), len(names))); w[:, names.index(only)] = 1
    else: d, i = tr.query(v, k=12, workers=4); w = 1 / (d + .012) ** 2; w /= w.sum(1)[:, None]; w = np.einsum("nk,nkj->nj", w, MW[i])
    return np.einsum("nj,jab,nb->na", w, MM, np.c_[v, np.ones(len(v))])
for p in ["body"] + [x for x in parts.split(",") if x]:
    if p == "body": v, f = h.v, h.faces
    else: q = np.load(f"{D}/{who}-{p}.npz"); v, f = q["v"], q["f"]
    if p == "body": g = np.array([(h.W["head"] + h.W["neck"] + h.W["jaw"])[list(q)].min() > .02 or sum(h.W[f"{b}_{s}"][list(q)] for b in ("hand", "fingers", "grip", "thumb") for s in "lr").min() > .1 for q in f]); f = [q for q, m in zip(f, g) if m]; v = bend(v)
    else: v = bend(v)
    o = put(p, v, f); (setattr(o.modifiers.new("s", "SUBSURF"), "render_levels", 2) if p == "body" else 0); o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); o.data.materials.append(mat(p, *COL.get(p, ((.2, .2, .2), .7))))
from vira import things, updo; v, F, *_ = updo.hairdo(h); o = put("hair", bend(v, "head"), F); o.data.polygons.foreach_set("use_smooth", [True] * len(F)); o.data.materials.append(mat("hair", (.10, .065, .045), .55)); v, F = things.glasses(h); o = put("specs", bend(v, "head"), F); o.data.materials.append(mat("specs", (.03, .016, .01), .3)); K = h.o["height"] / 1.75; bl.area("sky.k", (-1.6, 2.6, 1.8), (0, 1.1, 0), (.7, .7), 60, (1, .85, .7)); bl.area("sky.f", (2.2, 1.4, 1.2), (0, 1.1, 0), (1., 1.), 18, (.75, .85, 1)); bl.area("sky.b", (.8, 2.4, -2.2), (0, 1.2, 0), (.8, .8), 45, (.8, .9, 1)); full = "full" in sys.argv; y, d, fv = (.92 * K, 4.6, 24) if full else (1.24 * K, 2.35, 24)
if pose in ("sit", "phone"):
    bl.box("desk", (1.6, .04, .82), (.2, .76, .75), "veneer"); bl.box("seat", (.42, .03, .42), (0, .435, 0), "veneer"); bl.box("bk", (.40, .25, .02), (0, .75, -.235), "veneer"); [bl.box(f"leg{x}{z}", (.03, .43, .03), (x * .19, .215, z * .19), "veneer") for x in (-1, 1) for z in (-1, 1)]
for s_ in "lr":      # глаза
    import math; C, Rr = h.eye[s_]; o = put("eye" + s_, bend([C + Rr * np.array([math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)]) for t in np.linspace(0, 2.2, 14) for a in np.linspace(0, 2 * np.pi, 24, endpoint=False)], "head"), [(i * 24 + j, (i + 1) * 24 + j, (i + 1) * 24 + (j + 1) % 24, i * 24 + (j + 1) % 24) for i in range(13) for j in range(24)]); o.data.materials.append(mat("eyew", (.62, .58, .54), .15)); o.data.materials.append(mat("eyei", (.10, .13, .12), .1)); o.data.materials.append(mat("eyep", (.004, .004, .004), .1)); o.data.polygons.foreach_set("material_index", [2 if i < 1 else 1 if i < 3 else 0 for i in range(13) for j in range(24)]); o.data.polygons.foreach_set("use_smooth", [True] * 13 * 24)
from PIL import Image
S = (520, 720) if full else (640, 720); im = Image.new("RGB", (S[0] * len(views), S[1]))
for i, w in enumerate(views): a = np.radians({"front": 0, "34": 38, "side": 90, "back": 180, "34b": 145, "sidel": -90}[w]); bl.shot(f"out/_{name}{i}.png", (d * np.sin(a), y + .12, d * np.cos(a)), (0, y, 0), fov=fv, size=S, samples=32); im.paste(Image.open(f"out/_{name}{i}.png").convert("RGB"), (i * S[0], 0))
im.save(f"out/{name}.png")
