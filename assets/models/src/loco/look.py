"""Черновой взгляд: python look.py [ракурс,…] [ширина] [лучи]. Пока без сканов: простые материалы по имени слоя."""
import sys, time, math; sys.path.insert(0, __file__.rsplit("/loco/", 1)[0])
import bpy
from mathutils import Vector
t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True)
from loco import prims, cab
from loco.prims import B, OBJ
cab.build(); SHOTS = {"front": ((0, 2.62, -2.75), (0, 2.12, -1.0), 72), "driver": ((.62, 2.67, -2.25), (.05, 2.1, -.6), 74), "fireman": ((-.6, 2.6, -2.2), (.1, 1.9, -.9), 74), "back": ((.1, 2.65, -1.25), (0, 2.0, -3.3), 78), "hole": ((-.12, 2.0, -1.95), (0, 1.72, -1.0), 50)}
COL = {"boiler": ((.018, .018, .018), .38, 0), "paint": ((.05, .075, .06), .45, 0), "paint:red": ((.30, .02, .012), .35, 0), "enamel": ((.36, .29, .18), .5, 0), "brass": ((.62, .38, .13), .28, 1), "brass:copper": ((.55, .22, .11), .3, 1), "iron": ((.30, .28, .26), .35, .9), "iron:floor": ((.07, .06, .05), .5, .6), "iron:cast": ((.03, .028, .026), .6, .5), "iron:hot": ((.05, .035, .03), .7, .4), "veneer": ((.16, .07, .03), .35, 0), "planks": ((.14, .10, .07), .8, 0), "floor": ((.12, .08, .05), .8, 0), "coal": ((.006, .006, .007), .35, 0), "bark": ((.06, .04, .025), .9, 0), "bark:split": ((.36, .20, .09), .8, 0), "leather": ((.07, .03, .018), .5, 0), "cloth": ((.2, .13, .07), .9, 0), "rust": ((.16, .06, .025), .85, 0), "black": ((.01, .01, .01), .4, 0), "dial": ((.75, .68, .50), .5, 0), "water": ((.05, .2, .18), .1, 0)}
for m in bpy.data.materials:
    m.use_nodes = True; p = m.node_tree.nodes.get("Principled BSDF"); k = m.name
    if k.startswith("fire."): p.inputs["Emission Color"].default_value = (1, .22, .03, 1); p.inputs["Emission Strength"].default_value = 9 if k == "fire.bed" else 1.3; continue
    if k in ("bulb",) or k.startswith("lampglass"): p.inputs["Emission Color"].default_value = (1, .55, .2, 1); p.inputs["Emission Strength"].default_value = 14; continue
    if k == "glass": p.inputs["Alpha"].default_value = .12; p.inputs["Roughness"].default_value = .05; continue
    c, r, me = COL.get(k) or COL.get(k.split(":")[0]) or ((.5, 0, .5), .5, 0); p.inputs["Base Color"].default_value = (*c, 1); p.inputs["Roughness"].default_value = r; p.inputs["Metallic"].default_value = me
dg = bpy.context.evaluated_depsgraph_get(); by = {}; tot = 0
for o in OBJ: me = o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); n = len(me.loop_triangles); tot += n; by[o.name.split(".")[0]] = by.get(o.name.split(".")[0], 0) + n
print("треугольников", tot, sorted(by.items(), key=lambda x: -x[1])[:12], "деталей", len(OBJ), "слои", len(bpy.data.materials))
def light(kind, name, at, e, col, size=.1, to=None):
    l = bpy.data.lights.new(name, kind); l.energy = e; l.color = col; o = bpy.data.objects.new(name, l); o.location = B(at); bpy.context.scene.collection.objects.link(o)
    if kind == "AREA": l.size = size
    elif kind != "SUN": l.shadow_soft_size = size
    if to: o.rotation_euler = (B(to) - B(at)).to_track_quat("-Z", "Y").to_euler()
light("AREA", "fire.hole", (0, 1.62, -1.10), 26, (1, .34, .07), .26, (0, 1.75, -2.5)); light("POINT", "lamp.cab", (0, 3.07, -2.0), 7, (1, .62, .30), .03); light("POINT", "lamp.gauge", (0, 2.98, -1.08), .6, (1, .65, .33), .01); light("SUN", "sky.moon", (4, 6, 2), .5, (.55, .72, 1), .1, (0, 0, -2))
S = bpy.context.scene; w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.035, .055, .085, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .8
S.render.engine = "CYCLES"; S.cycles.samples = int(sys.argv[3]) if len(sys.argv) > 3 else 20; S.cycles.use_denoising = True; S.cycles.max_bounces = 5; S.view_settings.view_transform = "AgX"; S.view_settings.look = "AgX - Medium High Contrast"; S.view_settings.exposure = 1.1
W = int(sys.argv[2]) if len(sys.argv) > 2 else 640; S.render.resolution_x = W; S.render.resolution_y = W * 10 // 16; cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); S.collection.objects.link(cam); S.camera = cam; cam.data.sensor_fit = "VERTICAL"; cam.data.clip_start = .02
d = bpy.data.objects
for o in OBJ:
    if o["node"] == "mv.firedoor": p = B(prims.node.ALL["mv.firedoor"]); from mathutils import Matrix; o.matrix_world = Matrix.Translation(p) @ Matrix.Rotation(math.radians(-112), 4, "Z") @ Matrix.Translation(-p) @ o.matrix_world
for k in (sys.argv[1] if len(sys.argv) > 1 else "front").split(","):
    a, b, f = SHOTS[k]; cam.location = B(a); cam.rotation_euler = (B(b) - B(a)).to_track_quat("-Z", "Y").to_euler(); cam.data.angle = math.radians(f); S.render.filepath = "/work/out/loco-%s.png" % k if __import__("os").path.isdir("/work") else "out/loco-%s.png" % k; bpy.ops.render.render(write_still=True); print(k, round(time.time() - t0, 1), "с")
