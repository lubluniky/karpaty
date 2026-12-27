"""Наброски Контролера в настоящем вагоне: python scene.py aisle|door [ширина] [лучи] [экспозиция]"""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, poses; from kontroler.hi import *; from wagon import car, look
w_, W0, SP, EX = (sys.argv[1:] + ["aisle", "720", "64", "0"][len(sys.argv) - 1:]); W0, SP, EX = int(W0), int(SP), float(EX); FL = 1.05
bl.reset(); M = car.build(); M.build(look.mat, look.tint)
def lamps(on):
    """on: {номер лампы: сила}. Остальные погасли вместе со своим стеклом."""
    o = bpy.data.objects["glow.lamps"]; act(o); bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.separate(type="LOOSE"); bpy.ops.object.mode_set(mode="OBJECT"); P_ = np.array([l[0] for l in car.LAMPS]) + [0, FL, 0]
    for q in [q for q in bpy.data.objects if q.name.startswith("glow.lamps")]:
        c = verts(q).mean(0); i = int(np.argmin(np.linalg.norm(P_ - c, axis=1))); k = on.get(i, 0.); q.visible_shadow = False; n = q.data.materials[0].name if q.data.materials else "milk"; b, e = look.GLOW["bulb" if "bulb" in n else "milk"]; q.data.materials.clear(); q.data.materials.append(bl.emissive(f"g{i}{n}", b, e * k) if k else bl.emissive(f"g{i}{n}", (.10, .085, .07), .04))
    for i, k in on.items(): bl.lamp(f"lamp.x{i}", P_[i], (14 if car.LAMPS[i][2] == "sconce" else 24) * k, .045, (1, .56, .24))
    bl.lamp("fire.stove", (.53, FL + .36, 3.60), 4, .06, (1, .32, .07))
print("лампы", [(i, l) for i, l in enumerate(car.LAMPS)]); look.outside(); R, D = hi.load()
if w_ == "aisle":
    at = (0, FL, .25); bb = hi.pose(R, D, poses.aisle(R), at); lamps({6: .55, 4: .30, 1: .10, 2: .05}); eye, to, fov = (-.44, FL + 1.12, 2.42), (.03, FL + 1.50, .3), 66
else:
    at = (0, FL, -4.86); bb = hi.pose(R, D, poses.door(R), at); lamps({5: .10, 2: .05}); eye, to, fov = (-.10, FL + 1.30, -1.55), (0, FL + 1.36, -4.3), 42; bl.area("sky.back", (.7, FL + 2.5, -7.2), (0, FL + 1.3, -4.8), (1.6, 1.6), 55, (.55, .72, .9))
for k in ("crown", "head", "coat", "hand_l", "hand_r", "shoes"): log(k, "низ", (bb[k][0] - [0, FL, 0]).round(2), "верх", (bb[k][1] - [0, FL, 0]).round(2))
c = verts(D["crown"][0]); log("зазор фуражки до потолка", (car.ceil(np.clip(c[:, 0], -1.15, 1.15)) - .034 + FL - c[:, 1]).min().round(3)); bl.shot(f"out/k-{w_}.png", eye, to, fov, (W0, round(W0 * .7)), SP, EX)
