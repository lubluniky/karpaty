"""Лист кадров клипа на подробной модели, без запекания: python sheet.py walk [кадров] [вид: 35|90|0]. Пол и спинки скамей условные."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips; from kontroler.hi import *
nm = sys.argv[1]; Z = int(os.environ.get('Z', 1)); K = int(sys.argv[2]) if len(sys.argv) > 2 else 6; az = np.radians(float(sys.argv[3]) if len(sys.argv) > 3 else 60); bl.reset(); s = bpy.context.scene; R, D = hi.load()
V0 = {k: verts(o) for k, (o, _) in D.items()}; dur, fn, ev, _ = clips.CLIPS[nm]; f = fn(R); w = s.world.node_tree.nodes["Background"]; w.inputs[0].default_value = (.7, .75, .8, 1); w.inputs[1].default_value = .7; bl.area("sky.k", (3, 5, 4), (0, 1, 0), (3, 3), 500, (1, .95, .9)); T = []
grey = bl.mat("planks"); bl.box("floor", (3, .02, 6), (0, -.01, 0), grey); backs = [bl.box(f"b{i}{x}", (.10, 1.2, .10), (x * .37, .60, 0), grey) for i in range(3) for x in (1, -1)]
T0, T1 = map(float, os.environ.get("SPAN", "0:1").split(":"))
for i in range(K):
    t = dur * (T0 + (T1 - T0) * i / (K if clips.CLIPS[nm][3] else K - 1)); [setv(o, V0[k]) for k, (o, _) in D.items()]; bb = hi.pose(R, D, f(t)); print(nm, round(t, 2), "лицо", (np.mean(V := bb["head"], 0)).round(2), "верх", max(b[1][1] for b in bb.values()).round(3)); z = (.80 - 1.4 * (t / dur if nm in ("walk", "leave", "pass", "pass_r") else .26)) 
    for j, b in enumerate(backs): b.location[1] = -(z + (j // 2 - 1) * 1.4)
    p = f"/tmp/ks-{nm}-{os.getpid()}-{i}.png"; bl.shot(p, (5.2 * np.sin(az), 1.7, 5.2 * np.cos(az) + .3), (0, 1.18, .3), 28, (300 * Z, 440 * Z), 8 * Z, 0, "Standard"); T.append(Image.open(p).convert("RGB"))
W = Image.new("RGB", (300 * K * Z, 440 * Z)); [W.paste(q, (300 * i * Z, 0)) for i, q in enumerate(T)]; W.save(f"out/s-{nm}{os.environ.get('OUTN', '')}.png")
