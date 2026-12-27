"""Свет, стекло, улица и камеры вагона. Поверхности, рендер и экспорт — из kit/bl.py."""
import os, math, numpy as np, bpy; from kit import bl, scans
FL = 1.05
def which():
    """Какой вагон собираем: CAR=shop — мастерская, иначе пассажирский."""
    import importlib; return importlib.import_module("wagon." + os.environ.get("CAR", "car"))
def _t(n):
    m = bpy.data.materials.new(n); m.use_nodes = True; t = m.node_tree; N, K = t.nodes, t.links.new
    def new(k, **a):
        x = N.new(k)
        for i, v in a.items(): setattr(x, i, v)
        return x
    return m, N, K, new
def glass():
    """Старое стекло: отражает вагон, снизу запотело, по пелене стекли капли."""
    m, N, K, new = _t("glass"); m["layer"] = "glass"; o = N["Material Output"]; tr, gl, mi, fr = new("ShaderNodeBsdfTransparent"), new("ShaderNodeBsdfGlossy"), new("ShaderNodeMixShader"), new("ShaderNodeFresnel"); tr.inputs[0].default_value = (.74, .8, .78, 1); gl.inputs["Roughness"].default_value = .012; fr.inputs[0].default_value = 1.6; K(fr.outputs[0], mi.inputs[0]); K(tr.outputs[0], mi.inputs[1]); K(gl.outputs[0], mi.inputs[2])
    df, m3, tc, sp = new("ShaderNodeBsdfDiffuse"), new("ShaderNodeMixShader"), new("ShaderNodeTexCoord"), new("ShaderNodeSeparateXYZ"); df.inputs[0].default_value = (.35, .4, .42, 1); ns = new("ShaderNodeTexNoise"); ns.inputs["Scale"].default_value = 5; ns.inputs["Detail"].default_value = 8; K(tc.outputs["Object"], sp.inputs[0]); K(tc.outputs["Object"], ns.inputs[0]); mr = new("ShaderNodeMapRange"); [setattr(mr.inputs[i], "default_value", v) for i, v in ((1, 2.45), (2, 1.88), (3, -.14), (4, .20))]; K(sp.outputs[2], mr.inputs[0]); ad = new("ShaderNodeMath", operation="MULTIPLY_ADD", use_clamp=True); ad.inputs[1].default_value = .2; K(ns.outputs[0], ad.inputs[0]); K(mr.outputs[0], ad.inputs[2]); K(ad.outputs[0], m3.inputs[0]); K(mi.outputs[0], m3.inputs[1]); K(df.outputs[0], m3.inputs[2]); K(m3.outputs[0], o.inputs[0]); return m
def net():
    p = netimg(); m, N, K, new = _t("net"); m["layer"] = "net"; b = N["Principled BSDF"]; i = new("ShaderNodeTexImage"); i.image = bpy.data.images.load(p); uv = new("ShaderNodeUVMap", uv_map="UV0"); K(uv.outputs[0], i.inputs[0]); K(i.outputs[1], b.inputs["Alpha"]); K(i.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .9; return m
def netimg(p="out/wagon-net.png"):
    """Верёвочная сетка, плитка 12×12 см: ромбы 3 см с узелками."""
    from PIL import Image; S = 256; y, x = np.mgrid[0:S, 0:S] / S * 4; a, b = (x + y) % 1, (x - y) % 1; a, b = np.minimum(a, 1 - a), np.minimum(b, 1 - b); d = np.minimum(a, b); w = .085; al = np.maximum(np.clip((w - d) * 16, 0, 1), np.clip((.16 - np.hypot(a, b)) * 16, 0, 1)); tw = .75 + .25 * np.sin((x * 2 + np.where(a < b, y, -y)) * 60); c = np.array([.46, .38, .25]) * (tw * np.clip(1 - d / w * .5, .4, 1))[..., None]; os.makedirs("out", exist_ok=True); Image.fromarray((np.dstack([c, al]) * 255).astype(np.uint8)).save(p); return os.path.abspath(p)
GLOW = {"milk": ((1, .52, .20), 5.), "bulb": ((1, .50, .17), 60.), "fire": ((1, .22, .03), 25.)}; MADE = {}
def mat(n):
    if n not in MADE: MADE[n] = glass() if n == "glass" else net() if n == "net" else bl.emissive(n, *GLOW[n]) if n in GLOW else bl.mat(n)
    return MADE[n]
def tint(P, N, C):
    """Грязь: у пола, копоть под потолком, пятна."""
    y = P[:, 1] - FL; n = np.sin(P @ np.array([5.1, 3.7, 4.3])) * np.sin(P @ np.array([-3.3, 6.1, 2.9]) + 1) * .5 + np.sin(P @ np.array([13., 9, 11])) * .2; return C * (np.interp(y, [0, .05, .3, 1.2, 1.9, 2.3], [.62, .7, .95, 1, .95, .82]) * (1 + n * .10))[:, None]
def lights(LS, k=2.2, fire=(.80 - .27, FL + .36, 3.80 - .20)):
    for i, (p, e, kind) in enumerate(LS):
        if e: bl.lamp(f"lamp.{kind}{i}", (p[0], p[1] + FL, p[2]), (14 if kind == "sconce" else 24) * e * k, .045, (1, .56, .24))
    bpy.data.objects["glow.lamps"].visible_shadow = False
    if fire: bl.lamp("fire.stove", fire, 6 * k, .06, (1, .32, .07))
def outside():
    w = bpy.context.scene.world; t = w.node_tree; N, K = t.nodes, t.links.new; b = N["Background"]; tc, sp, r = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeSeparateXYZ"), N.new("ShaderNodeValToRGB"); K(tc.outputs["Generated"], sp.inputs[0]); K(sp.outputs[2], r.inputs[0]); e = r.color_ramp.elements; e[0].position = 0; e[0].color = (.0075, .0105, .0135, 1); e[1].position = .5; e[1].color = (.0018, .0027, .004, 1); K(r.outputs[0], b.inputs[0]); b.inputs[1].default_value = 1.; R = np.random.default_rng(5)
    for i in range(44):                                         # стволы в тумане: чем дальше, тем ближе к цвету тумана
        s = -1 if i % 2 else 1; d = R.uniform(4.5, 18); k = min(1, d / 17); z = R.uniform(-12, 12); m = bl.emissive(f"tree{i}", (.0075 * k, .0105 * k, .0135 * k), 1.); m["layer"] = "tmp"; bl.cyl(f"tmp.tree{i}", (s * d, -2, z), (s * d + R.normal(0, .3), 16, z + R.normal(0, .3)), .13 + R.random() * .12, m, r2=.07, n=9, bevel=0)
CAMS = {"rear": ((.05, FL + 1.62, -1.2), (-.45, FL + 1.35, -4.3), 70), "front": ((.05, FL + 1.62, 1.2), (-.1, FL + 1.3, 4.3), 70), "leather": ((-.45, FL + .95, 2.0), (-.75, FL + .62, 2.75), 40), "wall": ((-.55, FL + 1.35, 1.9), (-1.15, FL + 1.35, 2.75), 45), "seat": ((-.70, FL + 1.20, 1.60), (-.80, FL + .96, 2.8), 70), "aisle": ((.05, FL + 1.62, -3.6), (0, FL + 1.25, 1), 70), "side": ((.78, FL + 1.2, 1.55), (-1.1, 2.15, 2.25), 70), "back": ((0, FL + 1.62, 3.7), (0, 2.1, 0), 70), "seat50": ((-.62, FL + 1.18, 1.50), (-.82, FL + 1.0, 2.8), 50)}
def render(n, w=960, s=64, exp=0., cams=CAMS): p, q, f = cams[n]; bl.shot(f"out/{n}.png", p, q, f, (w, round(w * 9 / 16)), s, exp)
