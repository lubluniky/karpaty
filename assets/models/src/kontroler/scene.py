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
    at = (0, FL, .68); bb = hi.pose(R, D, poses.aisle(R), at); lamps({6: 2.6, 4: 1.6, 5: .55, 2: .9, 0: .35}); eye, to, fov = (-.44, FL + 1.15, 2.40), (.05, FL + 1.52, .5), 68
elif w_ in ("dark", "torch"):          # лицо: лампа над ним — чернота под козырьком; фонарь игрока в упор — гладкая кожа
    at = (0, FL, .86); bb = hi.pose(R, D, poses.aisle(R), at); eye, to, fov = (-.51, FL + 1.15, 2.36), (-.02, FL + 2.0, 1.2), 46; lamps({5: 1.3, 6: 1., 1: .10} if w_ == "dark" else {6: .5})
    if w_ == "torch": bl.lamp("lamp.torch", (-.38, FL + 1.25, 2.30), 26, .015, (1, .93, .82), 34, to)
else:
    at = (0, FL, -5.04); bb = hi.pose(R, D, poses.door(R), at); lamps({6: .45, 2: .2}); [setattr(q, "visible_glossy", False) for q in bpy.data.objects if q.name.startswith(("glow.lamps", "lamp."))]; eye, to, fov = (-.16, FL + 1.15, -2.75), (.02, FL + 1.34, -4.3), 50; bl.box("tmp.fog", (9, 7, .02), (0, FL + 1.5, -9), "enamel"); bpy.data.objects["tmp.fog"].data.materials.clear(); bpy.data.objects["tmp.fog"].data.materials.append(bl.emissive("fogwall", (.42, .58, .75), .07)); bl.area("sky.back", (.9, FL + 2.6, -7.2), (0, FL + 1.3, -4.8), (1.4, 1.4), 60, (.55, .72, .9))
for k in ("crown", "head", "coat", "hand_l", "hand_r", "shoes"): log(k, "низ", (bb[k][0] - [0, FL, 0]).round(2), "верх", (bb[k][1] - [0, FL, 0]).round(2))
c = verts(D["crown"][0]); log("зазор фуражки до потолка", (car.ceil(np.clip(c[:, 0], -1.15, 1.15)) - .034 + FL - c[:, 1]).min().round(3)); bl.shot(f"out/k-{w_}.png", eye, to, fov, (W0, round(W0 * .7)), SP, EX)
