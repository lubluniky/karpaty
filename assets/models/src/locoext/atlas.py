"""Проверка карты света: развёртку делает общий набор (kit), здесь смотрим, что куски не легли друг на друга."""
import numpy as np
from kit import bl
def check(obs, S):
    """Куски карты не должны лежать друг на друге: красим центры пикселей треугольниками и считаем двойные."""
    from numba import njit
    @njit
    def fill(T, S):
        c = np.zeros((S, S), np.int32)
        for i in range(len(T)):
            t = T[i]; x0, x1, y0, y1 = max(0, int(t[:, 0].min())), min(S - 1, int(t[:, 0].max())), max(0, int(t[:, 1].min())), min(S - 1, int(t[:, 1].max())); d = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[1, 1] - t[0, 1]) * (t[2, 0] - t[0, 0])
            if abs(d) < 1e-9: continue
            for y in range(y0, y1 + 1):
                for x in range(x0, x1 + 1):
                    px, py = x + .5, y + .5; a = ((t[1, 0] - px) * (t[2, 1] - py) - (t[1, 1] - py) * (t[2, 0] - px)) / d; b = ((t[2, 0] - px) * (t[0, 1] - py) - (t[2, 1] - py) * (t[0, 0] - px)) / d
                    if a > 1e-4 and b > 1e-4 and 1 - a - b > 1e-4: c[y, x] += 1
        return c
    T = []
    for o in obs: a = np.empty(len(o.data.loops) * 2); o.data.uv_layers["UV1"].data.foreach_get("uv", a); T.append(a.reshape(-1, 3, 2) * S); assert o.data.uv_layers.active.name == "UV1", o.name
    c = fill(np.concatenate(T), S); two = int((c > 1).sum()); bl.log(f"карта света: занято {int((c > 0).sum())} пикселей, внахлёст {two}"); assert two < S * S * .001, "куски карты света лежат друг на друге"
