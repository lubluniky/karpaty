"""Развёртка карты света кусками по кривизне (xatlas): у паровоза тысячи заклёпок и трубок, раскладка набора по плоскостям режет их на грани и не влезает."""
import numpy as np
from kit import bl
def uv1(obs, S, pad=2, density=None):
    """Вторая развёртка всех предметов в один атлас. density(o) — во сколько раз гуще (видимое крупно) или реже (изнанка)."""
    import xatlas; P = []; tot = 0
    for o in obs:
        me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles); t = np.empty(n * 3, np.int64); me.loop_triangles.foreach_get("loops", t); lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3); k = density(o) if density else 1.; v = co[lv[t]] * k; tot += float(np.linalg.norm(np.cross(v[1::3] - v[::3], v[2::3] - v[::3]), axis=1).sum() / 2); P.append((o, t, v, lv, co * k))
    d = S * (.6 / max(tot, 1e-6)) ** .5; best = None
    for _ in range(30):
        A = xatlas.Atlas()
        for o, t, v, lv, co in P: A.add_mesh(co.astype(np.float32), lv[t].reshape(-1, 3).astype(np.uint32))
        c, p = xatlas.ChartOptions(), xatlas.PackOptions(); c.max_cost = 4.; p.padding = pad; p.resolution = S; p.texels_per_unit = d; p.bilinear = True; A.generate(c, p)
        if A.atlas_count == 1 and max(A.width, A.height) <= S: best = (A, d); break
        d *= .95
    A, d = best; bl.log(f"карта света {S}: {d / 100:.2f} пикс/см, занято {A.utilization * 100:.0f}%")
    for i, (o, t, v, lv, co) in enumerate(P):
        m, ix, uv = A[i]; me = o.data; l = me.uv_layers.get("UV1") or me.uv_layers.new(name="UV1"); a = np.zeros((len(me.loops), 2), np.float32); tri = np.asarray(ix).reshape(-1); a[t] = (uv * np.array([A.width, A.height]) / S)[tri]; a[:, 1] = 1 - a[:, 1]; l.data.foreach_set("uv", a.ravel()); me.uv_layers.active = l      # печка пишет в активную развёртку
    check(obs, S)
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
