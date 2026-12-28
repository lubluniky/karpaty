"""Посмотреть тяжёлые части в Cycles: python show.py ИМЯ m jacket,jeans [виды front,34,side,back] — глина в цвете куртки, чтобы судить форму и складки."""
import sys, numpy as np, bpy
from kit import bl; from partner import human; from partner.cloth import D, put
name, who, parts = sys.argv[1:4]; views = (sys.argv[4] if len(sys.argv) > 4 else "front,34,back").split(","); bl.reset(); h = human.make(who)
def mat(n, c, r): m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = r; return m
COL = {"jacket": ((.42, .22, .035), .5), "hood": ((.42, .22, .035), .5), "jeans": ((.05, .075, .13), .85), "hat": ((.05, .055, .05), .9), "pack": ((.06, .062, .045), .75), "boots": ((.06, .04, .025), .5), "body": ((.45, .28, .2), .55)}
C_ = tuple(x ** 2.2 for x in h.o["cloth"]) if h.o["cloth"] else COL["jacket"][0]; COL["jacket"] = COL["hood"] = (C_, .8)
for p in ["body"] + [x for x in parts.split(",") if x]:
    if p == "body": v, f = h.v, h.faces
    else: q = np.load(f"{D}/{who}-{p}.npz"); v, f = q["v"], q["f"]
    o = put(p, v, f); o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); o.data.materials.append(mat(p, *COL.get(p, ((.2, .2, .2), .7))))
K = h.o["height"] / 1.75; bl.area("sky.k", (-1.6, 2.6, 1.8), (0, 1.1, 0), (.7, .7), 60, (1, .85, .7)); bl.area("sky.f", (2.2, 1.4, 1.2), (0, 1.1, 0), (1., 1.), 18, (.75, .85, 1)); bl.area("sky.b", (.8, 2.4, -2.2), (0, 1.2, 0), (.8, .8), 45, (.8, .9, 1)); full = "full" in sys.argv; y, d, fv = (.92 * K, 4.6, 24) if full else (1.24 * K, 2.35, 24)
from PIL import Image
S = (520, 720) if full else (640, 720); im = Image.new("RGB", (S[0] * len(views), S[1]))
for i, w in enumerate(views): a = np.radians({"front": 0, "34": 38, "side": 90, "back": 180, "34b": 145, "sidel": -90}[w]); bl.shot(f"out/_{name}{i}.png", (d * np.sin(a), y + .12, d * np.cos(a)), (0, y, 0), fov=fv, size=S, samples=32); im.paste(Image.open(f"out/_{name}{i}.png").convert("RGB"), (i * S[0], 0))
im.save(f"out/{name}.png")
