"""Щепоть в глине: варианты сгиба указательного строками, виды столбцами -> out/peek.png. Настройка хвата листа без запекания."""
from hand import *; from PIL import Image
reset(); bpy.context.scene.cycles.device = "GPU"; h = Hand(); cl = CLAY(); st = mat("steel", None, tint=(.5, .45, .3), rough=.8); rows = []
V_ = eval(os.environ.get("V", "[((48,86,38,-3),.5),((36,96,42,-3),.5),((60,80,34,-4),.55),((30,84,30,-4),.4)]"))
for i, (ix, bk_) in enumerate(V_):
    A, P_, a = h.pinch(dict(index=ix, middle=(ix[0] + 10, min(98, ix[1] + 4), ix[2] + 4, 0), ring=(ix[0] + 16, min(98, ix[1] + 6), ix[2] + 6, 4), pinky=(ix[0] + 20, min(96, ix[1] + 4), ix[2] + 6, 9)), back=bk_); v = h.skin(h.fingers(A)); o = mesh("h", v, h.f); o.data.materials.append(cl)
    fw = np.array([0, 0, 1.]) - a[2] * a; fw /= np.linalg.norm(fw); sd = np.cross(a, fw); al = np.radians(float(os.environ.get("AL", -62))); x = fw * np.cos(al) - sd * np.sin(al); y = np.cross(a, x); q = np.array([P_ - a * .0011 + x * s_ + y * t for s_, t in ((.009, -.011), (-.056, -.011), (-.056, .059), (.009, .059))]); c = mesh("c", q, [[0, 1, 2, 3]]); c.data.materials.append(st); print(ix, "нормаль", a.round(2), "точка", P_.round(3))
    view(f"out/peek{i}.png", [o, c], ("-90:0", "-60:35", "-110:-30", "90:0", "0:80", "180:10"), "day", (400, 360), 16, at=(0, 0, -.08), dist=.50, lens=80); rows.append(np.array(Image.open(f"out/peek{i}.png").convert("RGB"))); o.hide_render = c.hide_render = True; bpy.data.objects.remove(o); bpy.data.objects.remove(c)
Image.fromarray(np.concatenate(rows)).save("out/peek.png")
