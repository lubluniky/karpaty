"""Проба формы лица в Cycles: python preview.py [m f] — голова спереди, в три четверти, сбоку, кожа как есть. Для проверки формы, а не для показа."""
import sys, glob, numpy as np, bpy
from kit import bl; from partner import human, src
who = [a for a in sys.argv[1:] if a in "mf"] or ["m", "f"]; bl.reset()
def add(name, v, faces, uv=None, fuv=None, img=None, alpha=False, rough=.5, sss=0., at=(0, 0, 0), sub=0, color=(.5, .5, .5)):
    me = bpy.data.meshes.new(name); w = np.asarray(v) + at; me.from_pydata(np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1).tolist(), [], faces); me.polygons.foreach_set("use_smooth", [True] * len(faces)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); m = bpy.data.materials.new(name); m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links.new; b = N["Principled BSDF"]; b.inputs["Roughness"].default_value = rough; b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Subsurface Weight"].default_value = sss; b.inputs["Subsurface Radius"].default_value = (.008, .003, .0015); b.inputs["Subsurface Scale"].default_value = 1.
    if uv is not None: l = me.uv_layers.new(name="uv"); l.data.foreach_set("uv", np.array([uv[i] for f in fuv for i in f]).ravel())
    if img: t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(img, check_existing=True); K(t.outputs[0], b.inputs["Base Color"]); K(t.outputs[1], b.inputs["Alpha"]) if alpha else None
    me.materials.append(m)
    if sub: s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    return o
tex = lambda d: max([x for x in glob.glob(f"{src.D}/{d}/*") if x.lower().endswith((".png", ".jpg"))], key=__import__("os").path.getsize)
for i, w in enumerate(who):
    h = human.make(w); at = (i * 1.2, 0, 0); keep = [k for k, f in enumerate(h.faces) if h.v[f, 1].min() > h.rig.pos["chest"][1] - .02 and abs(h.v[f, 0]).max() < .24]; add("skin" + w, h.v, [h.faces[k] for k in keep], h.uv, [h.fuv[k] for k in keep], tex("mh/skins/" + h.o["skin"]), sss=.35, rough=.48, at=at, sub=2)
    v, F, T, FT, _ = human.mhclo(h, "mh/eyes/high-poly/high-poly.mhclo"); add("eyes" + w, v, F, T, FT, f"{src.D}/mh/eyes/materials/{'grey' if w == 'm' else 'brownlight'}_eye.png", alpha=True, rough=.05, at=at)
    v, F, T, FT, _ = human.mhclo(h, "mh/eyelashes/eyelashes02/eyelashes02.mhclo"); add("lash" + w, v, F, T, FT, tex("mh/eyelashes/eyelashes02"), alpha=True, at=at); n = "eyebrow010" if w == "m" else "eyebrow003"; v, F, T, FT, _ = human.mhclo(h, f"mh/eyebrows/{n}/{n}.mhclo"); add("brow" + w, v, F, T, FT, tex(f"mh/eyebrows/{n}"), alpha=True, at=at)
    y = h.eye["l"][0][1] - .03
    for j, (a, d) in enumerate(((0, .95), (35, .95), (90, .95))): pass
    h_y = y; ls = []
    for nm, x, yy, z, p, c in (("sky.k", -.7, .35, .9, 9, (1, .80, .62)), ("sky.f", .9, .1, .7, 2.2, (.75, .85, 1)), ("sky.b", .4, .5, -.9, 5, (.8, .88, 1))): ls.append(bl.area(nm, (at[0] + x, y + yy, z), (at[0], y, 0), (.35, .35), p, c))
    for a in (0, 38, 88): t = np.radians(a); bl.shot(f"out/f_{w}{a}.png", (at[0] + .95 * np.sin(t), y + .01, .03 + .95 * np.cos(t)), (at[0], y - .01, .03), fov=20, size=(560, 680), samples=48, view="AgX")
    for l in ls: bpy.data.objects.remove(l)
from PIL import Image
im = Image.new("RGB", (560 * 3, 680 * len(who)))
for r, w in enumerate(who):
    for c, a in enumerate((0, 38, 88)): im.paste(Image.open(f"out/f_{w}{a}.png").convert("RGB"), (c * 560, r * 680))
im.save("out/faces.png")
