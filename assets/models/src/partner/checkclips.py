"""Сверка клипов без картинки: python checkclips.py m|f  Длина, стык петли, самый быстрый поворот кости за кадр, пол под стопами, руки не дотянулись."""
import sys, numpy as np
from kit.anim import *; from partner import human, clips, mocap
w = sys.argv[1]; r = clips.sockets(human.make(w).rig); C = clips.all(r, w, sys.argv[2].split(",") if len(sys.argv) > 2 else None); print("шаг", C.pop("pace", None))
ang = lambda a, b: np.degrees(2 * np.arccos(min(1, abs(a @ b))))
for n, c in C.items():
    f = c["frames"]; j = max((ang(a.get(b, ID), q.get(b, ID)), b, i) for i, (a, q) in enumerate(zip(f, f[1:])) for b in a); W = [r.fk(p) for p in f[::3]]; low = min(v[f"{b}_{s}"][1][1] - r.pos[f"{b}_{s}"][1] for v in W for b in ("foot", "toe") for s in "lr"); sh = max((abs(ang(f[-2].get(b, ID), f[-1].get(b, ID)) - ang(f[0].get(b, ID), f[1].get(b, ID))), b) for b in f[0]) if c["loop"] else (0, "-"); wd = [mocap.width(r, p) for p in f]; print(f"{n:7s} ширина: кисть {max(a for a, _ in wd):.2f} локоть {max(a for _, a in wd):.2f} м, {c['dur']:.2f} с петля {c['loop']!s:5} скачок скорости на шве {sh[0]:.0f}° {sh[1]}, стык {max(ang(f[0].get(b, ID), f[-1].get(b, ID)) for b in f[0]):4.1f}° рывок {j[0]:.0f}° {j[1]} кадр {j[2]}, стопа к полу {low * 100:+.1f} см, таз {min(v['hips'][1][1] for v in W):.2f}..{max(v['hips'][1][1] for v in W):.2f}", {k: v for k, v in c["events"].items()})
