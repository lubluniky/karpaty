"""Сборка: python assets/models/src/locoext/build.py [draft] [lod=0|1|2] [export] [cam=имя,имя]
Кадры уходят в out/locoext/, модель в assets/models/loco-ext*.glb и копия в out/."""
import sys, os, re; sys.path.insert(0, "assets/models/src")
from kit import bl
from locoext import forge as F, ext
A = sys.argv[1:]; opt = dict(a.split("=", 1) for a in A if "=" in a); F.Q = int(opt.get("lod", 0)); bl.reset()
from locoext import gear
if "dead" in A:
    from locoext import dead; dead.build()
else:
    ext.top()
    if "top" not in A: gear.build()
FAR = {1: "rail.p cab.rib cab.riv cband dogn dog hinge smoke pump band0 band1 band2 band3 band4 leaf cross bpinh bpin rung grab markv marki markf steamf filler.fl filler.t filler.screw dart sill chestweb guideb2 lamp.shelf lamp.leg2 lamp.hood2 bslot".split(), 2: "cross cylweb chestweb cabfloor bellyplate steamdome.band sand.lid sand.grip lamp.reflector lamp.hood lamp.vent mark ashpan sill reardeck".split()}.get(F.Q, ())
import bpy
for o in list(bpy.data.objects):
    if any(o.name.startswith(k) for k in FAR) and not o.name.startswith("smokebox"): bpy.data.objects.remove(o)
from collections import Counter; c = Counter()
for o in bpy.data.objects:
    if o.type == "MESH": o.data.calc_loop_triangles(); c[".".join(o.name.split(".")[:2]).rstrip("0123456789-.") if o.name.startswith("mv") else re.sub(r"[-0-9.]+.*$", "", o.name.split(".")[0])] += len(o.data.loop_triangles)
print("треугольники", sum(c.values()), ' '.join(f'{a}:{b}' for a, b in c.most_common(95)), flush=True)
from locoext import scene
if "cam" in opt: scene.shoot(opt["cam"].split(","), "fog" in A, int(opt.get("s", 64)), float(opt.get("k", 1)), "dead" in A)
if "export" in A:
    from locoext import atlas; bl.uv1 = atlas.uv1; atlas.uv1.__defaults__ = (2 if not F.Q else 1, None)
    scene.bakelights(); n = ("loco-dead" if "dead" in A else "loco-ext") + ("" if F.Q == 0 else f"-lod{F.Q}"); os.makedirs("out/glb", exist_ok=True)
    bl.export("out/glb/" + n, lm=int(opt.get("lm", (1024, 512, 256)[F.Q])), samples=int(opt.get("bs", 128)), density=scene.density, extras={"mv": gear.moves() if F.Q < 2 else {}})
