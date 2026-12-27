"""Проверка атласа: python hits.py m|f — промахи запечки по частям и перекрытия развёртки (треугольник, чьи пиксели заняты чужим)."""
import sys, numpy as np
from kit.model import _raster; from partner.cloth import D
Z = np.load(f"{D}/{sys.argv[1]}-bake.npz"); S = int(Z["S"]); names = [str(x) for x in Z["names"]]; at = np.array([str(x) != "hair" for x in Z["mats"]])[Z["PID"]]; F = Z["F"][at]; P = Z["PID"][at]; U = Z["U"]
T = np.full((S, S), -1, np.int64); B = np.zeros((S, S, 3)); _raster(U, F, S, 0., T, B); u = U[F] * S; a = np.abs(np.cross(u[:, 1] - u[:, 0], u[:, 2] - u[:, 0])) / 2; sg = np.sign(np.cross(u[:, 1] - u[:, 0], u[:, 2] - u[:, 0])); n = np.bincount(T[T >= 0], minlength=len(F)); bad = (a > 6) & (n < a * .6)
c = u.mean(1); print(sys.argv[1], "перекрыто", bad.sum(), "из", len(F), "площадь", int(a[bad].sum()), "пикс")
for i, m in enumerate(names):
    k = P == i
    if k.any(): print(f"  {m:8s} перекрыто {int((bad & k).sum()):4d}  мелких {(a[k] < 1).sum():4d}  вывернуто {min((sg[k] > 0).mean(), (sg[k] < 0).mean()) * 100:.0f}%")
j = np.where(bad)[0][:12]
for i in j: x, y = c[i].astype(int); o = T[min(y, S - 1), min(x, S - 1)]; print("   ", names[P[i]], "накрыт", names[P[o]] if o >= 0 else "-", "uv", u[i].round().astype(int).tolist(), "3D", np.linalg.norm(Z["V"][F[i]][1] - Z["V"][F[i]][0]).round(3))
