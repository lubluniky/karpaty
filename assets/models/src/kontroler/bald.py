"""Голова без фуражки под фонарём и под лампой, прямо на лёгкой сетке: python bald.py → out/bald.png. Полная сборка для этого не нужна."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler.hi import *; from kontroler import hi, build
bl.reset(); R, D = hi.load(); d = pickle.load(open(build.CACHE, "rb")); d.pop("rig"); M = Man("kontroler", R); M.parts = [type("L", (), dict(name=n, lod=l))() for n, l in d.pop("lod")]; M.__dict__.update(d); build.dusk(M); build.hair(M, D); build.margin(M); build.wisps(M, D); [setattr(o, "hide_render", True) for o, _ in D.values()]
nm = [p.name for p in M.parts]; M.tex["color"].convert("RGB").save("/tmp/ks-bald.png"); m = bpy.data.materials.new("m"); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links.new; t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load("/tmp/ks-bald.png"); L(t.outputs[0], N["Principled BSDF"].inputs["Base Color"]); N["Principled BSDF"].inputs["Roughness"].default_value = .8
for k in ("head", "scalp"):
    f = M.FA[M.PID == nm.index(k)]; u, r = np.unique(f, return_inverse=True); f = r.reshape(-1, 3); v = M.V[u] + [0, hi.TUCK * (k == "scalp"), 0]; o = mesh("b." + k, v, f); o.data.polygons.foreach_set("use_smooth", [True] * len(f)); o.data.materials.append(m); l = o.data.uv_layers.new(name="u"); q = M.UV[u][f.ravel()].astype(np.float32).copy(); q[:, 1] = 1 - q[:, 1]; l.data.foreach_set("uv", q.ravel()); o.data.normals_split_custom_set_from_vertices((M.N[u][:, [0, 2, 1]] * [1, -1, 1]).tolist())
at = R.pos["head"] + [0, .07, .02]; T = []
for az, el in ((0, 2), (30, -8), (75, 0), (0, 25)):
    a, e = np.radians([az, el]); c = at + 1.1 * np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)]); l = bl.lamp(f"t{az}{el}", tuple(c + [0, .1, 0]), 90, .03, (1, .97, .9)); bl.shot("/tmp/ks-b.png", tuple(c), tuple(at), 22, (420, 480), 24, 0, "Standard"); T.append(Image.open("/tmp/ks-b.png").convert("RGB")); [setattr(o, "hide_render", True) for o in bpy.data.objects if o.type == "LIGHT"]
I = Image.new("RGB", (420 * len(T), 480)); [I.paste(x, (420 * i, 0)) for i, x in enumerate(T)]; I.save("out/bald.png")
