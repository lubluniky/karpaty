"""python assets/models/src/cars/shot.py wagon-ext 34,side [day|night] [ширина] [лучи]"""
import sys; from kit import bl; from wagon import look; from cars import scene
a = sys.argv[1:] + ["wagon-ext", "34", "day", "1200", "64"][len(sys.argv) - 1:]; bl.reset(); M, I, _ = scene.build(a[0]); print("треугольники:", M.tris(), {k: M.tris([k]) for k in M.o}); M.build(look.mat, scene.ext.tint)
if I: I.build(look.mat, look.tint)
scene.lamps(); scene.view(a[2] == "day")
for n in a[1].split(","): e, l, f = scene.CAMS[n]; bl.shot(f"out/{a[0]}-{n}-{a[2]}.png", e, l, f, (int(a[3]), int(a[3]) * 10 // 16), int(a[4]), 0. if a[2] == "day" else .8)
