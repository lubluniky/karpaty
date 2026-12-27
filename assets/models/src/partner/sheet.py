"""Лист кадров движения: python sheet.py ИМЯ m клип[,клип] [кадров] [угол]  -> out/ИМЯ.png. Быстрая глина на лёгкой сетке с картой цвета; окончательно смотрим в three.js."""
import sys, pickle, numpy as np, bpy
from PIL import Image, ImageDraw
from kit import bl; from kit.anim import *; from partner import clips; from partner.cloth import D, put
name, who, want = sys.argv[1], sys.argv[2], sys.argv[3].split(","); n = int(sys.argv[4]) if len(sys.argv) > 4 else 8; ang = np.radians(float(sys.argv[5]) if len(sys.argv) > 5 else 40); q = pickle.load(open(f"{D}/{who}-ready.pkl", "rb")); r = q["rig"]; cl = clips.all(r, who, want); print("шаг", cl.pop("pace", None)); bl.reset(); f = np.concatenate([a for k, a in q["lods"][0]]); im_ = [k for k, a in q["lods"][0] for _ in range(len(a))]
def mat(img, tint, alpha=False):
    m = bpy.data.materials.new("m"); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links.new; b = N["Principled BSDF"]; t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(img); x = N.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = 1; x.inputs[7].default_value = (*tint, 1); L(t.outputs[0], x.inputs[6]); L(x.outputs[2], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .75
    if alpha: L(t.outputs[1], b.inputs["Alpha"])
    return m
import os; A = os.path.abspath("out") + f"/map-{who}-"; M = [mat(A + "color.png", (.62, .30, .03) if who == "m" else (.06, .11, .25)), mat(A + "color.png", (1, 1, 1)), mat(A + "hair.png", (1, 1, 1), True)]; o = put("p", q["V"], f); o.data.polygons.foreach_set("use_smooth", [True] * len(f)); [o.data.materials.append(m) for m in M]; o.data.polygons.foreach_set("material_index", [("jacket", "body", "hair").index(k) for k in im_]); l = o.data.uv_layers.new(name="u"); u = q["U"][f.ravel()].copy(); u[:, 1] = 1 - u[:, 1]; l.data.foreach_set("uv", u.ravel()); bl.area("k", (-2, 3, 2.4), (0, 1, 0), (1, 1), 130, (1, .88, .74)); bl.area("b", (2.4, 2.2, -1.6), (0, 1, 0), (1.4, 1.4), 90, (.7, .84, 1)); g = put("g", [(-3, 0, -3), (-3, 0, 3), (3, 0, 3), (3, 0, -3)], [(0, 1, 2, 3)])
V1 = np.c_[q["V"], np.ones(len(q["V"]))]; W, H = 300, 420; out = Image.new("RGB", (W * n, H * len(want)))
for y, c in enumerate(want):
    fr = cl[c]["frames"]
    for i in range(n):
        k = int(round(i * (len(fr) - 1) / (n if cl[c]["loop"] else max(1, n - 1)))); T = r.fk(fr[k]); MM = np.zeros((len(r.names), 3, 4))
        for j, b in enumerate(r.names): qq, p = T[b]; Rm = np.stack([qrot(qq, e) for e in np.eye(3)], 1); MM[j, :, :3] = Rm; MM[j, :, 3] = p - Rm @ r.pos[b]
        v = np.einsum("nk,nkij,nj->ni", q["W"], MM[q["J"]], V1); o.data.vertices.foreach_set("co", np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).ravel()); o.data.update(); d = 3.9; bl.shot(f"out/_s{name}.png", (d * np.sin(ang), 1.35, d * np.cos(ang)), (0, .86, 0), fov=32, size=(W, H), samples=10); t = Image.open(f"out/_s{name}.png").convert("RGB"); ImageDraw.Draw(t).text((6, 6), f"{c} {k / 30:.2f}", fill=(255, 255, 255)); out.paste(t, (i * W, y * H))
out.save(f"out/{name}.png")
