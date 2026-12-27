"""Из корня копии, на карте: python assets/models/src/wagon-dead/make.py [lod=0|1|2] [cam=34,side,end] [export] [bake] [bs=96]
export без bake — без карты света (в json нет scale, движок её не ждёт). Ламп и топки у него нет, поэтому печём два канала из четырёх: G улица, A затенение."""
import sys, os, numpy as np; H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H, os.path.dirname(H)]
import bpy, car; from kit import bl; from wagon import look; from cars import scene
A = sys.argv[1:]; opt = dict(a.split("=", 1) for a in A if "=" in a); q = int(opt.get("lod", 0)); S = (512, 256, 256)[q]; bl.reset(); M, mv = car.build(q); w = M.wrong(); print("треугольники", M.tris(), {k: M.tris([k]) for k in M.o}, "вывернуто", w, flush=True)
M.pack(S); M.build(look.mat, car.tint); bl.box("tmp.dark", (2.24, 1.7, 8.5), (0, 1.95, 0), "coal", 0); os.makedirs("out/wd", exist_ok=True)
if "cam" in opt:
    scene.view(True); C = {**scene.CAMS, "front": ((.0, 2.6, 16.), (0, 2.2, 0), 26), "top": ((4.5, 7.5, 5.5), (0, 2.8, .3), 52), "rear": ((-6., 2.4, -8.5), (0, 1.9, -.8), 44)}; bpy.data.objects["mv.door"].rotation_euler[2] = float(opt.get("door", -1.2))
    for n in opt["cam"].split(","): e, l, f = C[n]; bl.shot(f"out/wd/{n}-{q}.png", e, l, f, (1000, 625), int(opt.get("s", 32)), 0.)
if "export" in A:
    bpy.data.objects["mv.door"].rotation_euler[2] = 0.; bl.uv1 = lambda obs, *a, **k: [setattr(o.data.uv_layers, 'active', o.data.uv_layers['UV1']) for o in obs] and None; one = bl.bake      # раскладка уже есть от M.pack; печёт Blender в активную развёртку
    def bake(obs, S, n=96):
        """Дверь печём открытой: такой её и видят."""
        d = bpy.data.objects["mv.door"]; d.rotation_euler[2] = -1.2; E = one(obs, S, n); d.rotation_euler[2] = 0.; return E
    bl.bake = bake
    if "bake" in A: [bpy.data.objects.remove(o) for o in list(bpy.data.objects) if o.type == "LIGHT" or o.name.startswith(("tmp.ground", "tmp.bed", "tmp.tie", "tmp.rail"))]; scene.ground(False); scene.moon()
    bl.export("out/wagon-dead" + ("" if q == 0 else f"-lod{q}"), lm=S, samples=int(opt.get("bs", 96)), bake_light="bake" in A, extras={"mv": mv})
