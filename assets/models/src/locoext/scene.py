"""Свет для карты света, камеры и ночной туман для проб."""
import bpy, math
from kit import bl
from . import forge as F
CAMS = {  # глаз, цель, угол по вертикали, размер
 "cab": ((1.0, 2.66, -1.62), (.25, 2.40, 3.0), 70, (1194, 834)), "cabr": ((-1.0, 2.66, -1.62), (-.25, 2.40, 3.0), 70, (1194, 834)),
 "front": ((2.7, 1.45, 8.6), (.15, 1.85, 2.6), 42, (1194, 834)), "side": ((9.2, 2.3, 1.2), (0, 1.55, 0), 42, (1500, 760)), "34": ((4.6, 1.75, 7.2), (.1, 1.65, .7), 44, (1194, 834)),
 "cyl": ((2.05, 1.15, 3.55), (.55, .70, 2.0), 60, (1194, 834)), "step": ((2.2, 1.65, -2.9), (.6, 1.75, .6), 65, (1194, 834)), "roof": ((.4, 5.1, -4.9), (0, 2.3, 1.2), 60, (1194, 834)), "back": ((2.6, 1.9, -7.6), (0, 1.7, -2.5), 45, (1194, 834)), "wheels": ((2.7, .45, 1.5), (.5, .55, .9), 48, (1500, 760)), "face": ((1.15, 1.62, 6.9), (0, 1.75, 3.0), 46, (1194, 834)), "eye": ((.62, 2.67, -1.86), (.62 - 2 * math.tan(.085), 2.67 - 2 * math.tan(.095), .14), 86, (1194, 834)), "wall": ((1.9, 3.3, 3.2), (.2, 2.5, -.94), 60, (1194, 834)), "door": ((.9, 2.0, 5.2), (0, 1.95, 3.2), 48, (1194, 834))}
def ground():
    o = bl.box("tmp.ground", (40, .1, 60), (0, -.42, 0), "gravel", 0); o = bl.box("tmp.bed", (2.6, .24, 60), (0, -.30, 0), "gravel", .0, taper=(.7, 1))
    for i in range(60): bl.box(f"tmp.tie{i}", (1.45, .12, .20), (0, -.19, -18 + i * .62), "sleeper", .008, grain="x")
    for s in (-1, 1): bl.box(f"tmp.rail{s}", (.045, .13, 60), (s * .4025, -.066, 0), "steel", .006); bl.box(f"tmp.railf{s}", (.09, .012, 60), (s * .4025, -.124, 0), "rust", 0)
def shoot(names, fog, samples, k=1., dead=False):
    c = bpy.context.scene.cycles; bpy.context.scene.render.use_persistent_data = True
    if c.device == 'GPU': c.denoiser = 'OPTIX'
    ground(); s = bpy.context.scene; w = s.world.node_tree.nodes["Background"]
    if fog:
        w.inputs[0].default_value = (.10, .15, .22, 1); w.inputs[1].default_value = .10; bl.area("sky.moon", (-7, 12, 5), (0, 1, 0), (5, 5), 900, (.45, .6, .85)); bl.area("sky.fill", (7, 6, 10), (0, 1.5, 1), (6, 6), 420, (.45, .58, .8)); (None if dead else (bl.lamp("lamp.head", (0, 2.75, 3.52), 2600, .05, (1, .80, .52), 34, (0, .9, 26)), bl.lamp("lamp.cab", (.30, 3.05, -1.95), 45, .05, (1, .58, .27)), bl.lamp("fire.ash", (0, .55, -.35), 60, .12, (1, .36, .08))))
        if dead: bl.lamp("lamp.torch", (1.6, 1.5, 9.5), 700, .03, (1, .93, .80), 38, (0, 1.75, 3.0)); bl.lamp("fire.heart", (0, 1.8, .9), 14, .2, (.75, .85, 1)) 
        me = bl.box("tmp.fog", (38, 14, 56), (0, 6.6, 0), "gravel", 0); m = bpy.data.materials.new("fog"); m.use_nodes = True; N = m.node_tree; N.nodes.clear(); v = N.nodes.new("ShaderNodeVolumePrincipled"); v.inputs["Density"].default_value = .030; v.inputs["Color"].default_value = (.8, .86, .92, 1); v.inputs["Anisotropy"].default_value = .35; q = N.nodes.new("ShaderNodeOutputMaterial"); N.links.new(v.outputs[0], q.inputs["Volume"]); me.data.materials.clear(); me.data.materials.append(m); s.cycles.volume_bounces = 1
    else: w.inputs[0].default_value = (.55, .62, .72, 1); w.inputs[1].default_value = 1.1; bl.area("sky.key", (6, 9, 9), (0, 1.4, 0), (5, 5), 4200, (1, .95, .88)); bl.lamp("lamp.cab", (.30, 3.05, -1.95), 30, .05)
    for n in names: e, l, f, z = CAMS[n]; bl.shot(f"out/locoext/{'d-' if dead else 'n-' if fog else ''}{n}.png", e, l, f, (int(z[0] * k), int(z[1] * k)), samples, 0. if not fog else .6)
def bakelights():
    w = bpy.context.scene.world.node_tree.nodes["Background"]; w.inputs[0].default_value = (1, 1, 1, 1); w.inputs[1].default_value = .5; bl.area("sky.moon", (-7, 12, 5), (0, 1, 0), (4, 4), 500, (1, 1, 1))
    bl.lamp("lamp.cab", (.30, 3.05, -1.95), 40, .05); bl.lamp("lamp.spill", (0, 2.75, 3.75), 6, .10); bl.lamp("fire.ash", (0, .55, -.35), 60, .12, (1, .36, .08))
    o = bl.box("tmp.ground", (14, .1, 16), (0, -.35, 0), "gravel", 0)
def density(o):
    n = o.name
    return .8 if n.startswith("mv.") else 1.
