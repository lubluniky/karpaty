"""Сборка: python assets/models/src/locoext/build.py [draft] [lod=0|1|2] [export] [cam=имя,имя]
Кадры уходят в out/locoext/, модель в assets/models/loco-ext*.glb и копия в out/."""
import sys, os, shutil; sys.path.insert(0, "assets/models/src")
from kit import bl
from locoext import forge as F, ext
A = sys.argv[1:]; opt = dict(a.split("=", 1) for a in A if "=" in a); F.Q = int(opt.get("lod", 0)); bl.reset(); ext.top()
try:
    from locoext import gear
    if "top" not in A: gear.build()
except ImportError: pass
import bpy; from collections import Counter; c = Counter()
for o in bpy.data.objects:
    if o.type == "MESH": o.data.calc_loop_triangles(); c[o.name.split(".")[0].rstrip("0123456789-")] += len(o.data.loop_triangles)
print("треугольники", sum(c.values()), c.most_common(40), flush=True)
from locoext import scene
if "cam" in opt: scene.shoot(opt["cam"].split(","), "fog" in A, int(opt.get("s", 64)), float(opt.get("k", 1)))
if "export" in A:
    scene.bakelights(); n = "loco-ext" + ("" if F.Q == 0 else f"-lod{F.Q}"); os.makedirs("out/glb", exist_ok=True)
    bl.export("out/glb/" + n, lm=int(opt.get("lm", (1024, 512, 256)[F.Q])), samples=int(opt.get("bs", 128)), density=scene.density, extras=getattr(scene, "EXTRAS", None))
