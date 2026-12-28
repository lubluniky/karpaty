"""Проба лиц Марты, Ориси и Ярины в Cycles: python faces_f.py КЛЮЧ[,КЛЮЧ] [причёска MakeHuman|-] -> out/face-<ключ>[-причёска].png. Морщины — из vira/skin.py, сила из описания (lines)."""
import sys, os, glob, importlib, numpy as np, bpy
from PIL import Image
from kit import bl; from vira import human, src, skin, updo, things; from vira.mesh import tris
age0 = skin.age; now = {}
def age(h, P, p, c, H, L, Rr, tip, mo): c2, H2 = age0(h, P, p, c, H, L, Rr, tip, mo); k = now["lines"]; return c * (1 - k) + c2 * k, H * (1 - k) + H2 * k
skin.age = age
tex = lambda d: max([x for x in glob.glob(f"{src.D}/{d}/*") if x.lower().endswith((".png", ".jpg"))], key=os.path.getsize)
def add(name, v, faces, uv=None, fuv=None, img=None, alpha=False, rough=.5, sss=0., sub=0, color=(.5, .5, .5)):
    me = bpy.data.meshes.new(name); w = np.asarray(v); me.from_pydata(np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1).tolist(), [], [list(map(int, f)) for f in faces]); me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); m = bpy.data.materials.new(name); m.use_nodes = True; N, K = m.node_tree.nodes, m.node_tree.links.new; b = N["Principled BSDF"]; b.inputs["Roughness"].default_value = rough; b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Subsurface Weight"].default_value = sss; b.inputs["Subsurface Radius"].default_value = (.008, .003, .0015); b.inputs["Subsurface Scale"].default_value = 1.
    if uv is not None: l = me.uv_layers.new(name="uv"); l.data.foreach_set("uv", np.array([uv[i] for f in fuv for i in f]).ravel())
    if img: t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(img, check_existing=True); K(t.outputs[0], b.inputs["Base Color"]); K(t.outputs[1], b.inputs["Alpha"]) if alpha else None
    me.materials.append(m)
    if sub: s = o.modifiers.new("s", "SUBSURF"); s.levels = s.render_levels = sub
    return m
def shot(key, hair):
    bl.reset(); w = importlib.import_module("partner.who." + key).WHO; now["lines"] = w.get("lines", 0); human.WHO[key] = w; h = human.make(key); P = h.rig.pos; print(key, "глаза", np.round(h.eye["l"][0], 3), "суставы", {b: np.round(P[b], 3).tolist() for b in ("hips", "neck", "head", "upperarm_l", "calf_l", "foot_l")})
    keep = [k for k, f in enumerate(h.faces) if h.v[f, 1].min() > P["chest"][1] - .02 and abs(h.v[f, 0]).max() < .24]; m = add("skin", h.v, [h.faces[k] for k in keep], h.uv, [h.fuv[k] for k in keep], sss=.22, rough=.62, sub=2); d = skin.save(h, 1024); N, K = m.node_tree.nodes, m.node_tree.links.new; b = N["Principled BSDF"]; uvn = N.new("ShaderNodeUVMap"); mp = N.new("ShaderNodeMapping"); mp.inputs["Location"].default_value = (-1., -.6, 0); mp.inputs["Scale"].default_value = (2, 2, 1); K(uvn.outputs[0], mp.inputs[0])
    def T(f, cs): t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f); t.image.colorspace_settings.name = cs; K(mp.outputs[0], t.inputs[0]); return t
    K(T(f"{d}/skin-{key}.png", "sRGB").outputs[0], b.inputs["Base Color"]); K(T(f"{d}/skin-{key}-r.png", "Non-Color").outputs[0], b.inputs["Roughness"]); bp = N.new("ShaderNodeBump"); bp.inputs["Distance"].default_value = .0003; K(T(f"{d}/skin-{key}-h.png", "Non-Color").outputs[0], bp.inputs["Height"]); K(bp.outputs[0], b.inputs["Normal"])
    v, F, T_, FT, _ = human.mhclo(h, "mh/eyes/high-poly/high-poly.mhclo"); a = np.asarray(Image.open(f"{src.D}/mh/eyes/materials/grey_eye.png").convert("RGBA"), np.float32) * [.80, .72, .60, 1]; e = f"/tmp/eye-{key}.png"; Image.fromarray(a.astype(np.uint8)).save(e); add("eyes", v, F, T_, FT, e, alpha=True, rough=.05); v, F, T_, FT, _ = things.lashes(h); add("lash", v, F, T_, FT, tex("mh/eyelashes/eyelashes02"), alpha=True)
    if hair == "-": f = f"/tmp/hair-{key}.png"; Image.fromarray((updo.picture() * 255 + .5).astype(np.uint8)).save(f); v, F, T_, FT, _ = updo.hairdo(h); T_ = np.c_[T_[:, 0], 1 - T_[:, 1]]
    else: v, F, T_, FT, _ = human.mhclo(h, f"mh/hair/{hair}/{hair}.mhclo"); f = tex("mh/hair/" + hair); print(hair, "треугольников", len(tris(F)), Image.open(f).size)
    add("hair", v, F, T_, FT, f, alpha=True, rough=.55); y = h.eye["l"][0][1] - .03
    for nm, x, yy, z, p, c in (("sky.k", -.7, .35, .9, 9, (1, .80, .62)), ("sky.f", .9, .1, .7, 2.2, (.75, .85, 1)), ("sky.b", .4, .5, -.9, 5, (.8, .88, 1))): bl.area(nm, (x, y + yy, z), (0, y, 0), (.35, .35), p, c)
    n = f"face-{key}" + ("" if hair == "-" else "-" + hair); V = (0, 38, 88) if hair == "-" else (0, 88, 145); im = Image.new("RGB", (480 * len(V), 580))
    for i, a in enumerate(V): t = np.radians(a); bl.shot(f"out/_{n}{a}.png", (1.05 * np.sin(t), y + .01, .03 + 1.05 * np.cos(t)), (0, y - .01, .03), fov=22, size=(480, 580), samples=24, view="AgX"); im.paste(Image.open(f"out/_{n}{a}.png").convert("RGB"), (i * 480, 0)); os.remove(f"out/_{n}{a}.png")
    im.save(f"out/{n}.png")
for k in sys.argv[1].split(","):
    for hr in (sys.argv[2] if len(sys.argv) > 2 else "-").split(","): shot(k, hr)
