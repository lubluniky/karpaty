"""Контролер: запечь один раз, клипы и экспорт отдельно.
    python build.py bake [размер]    подробная модель -> лёгкая сетка, карты, порог рассыпания в альфе (кэш kontroler-bake.pkl)
    python build.py save             клипы + out/kontroler.glb из кэша, секунды"""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips; from kontroler.hi import *; from kit.model import _raster; from scipy.ndimage import distance_transform_edt
CACHE = "/tmp/stage-people/kontroler-bake.pkl"
# часть: (треугольников, густота текстуры, вылет луча, уровни)
TR = {"coat": (2850, 1., .012), "lining": (330, .5, .010), "collar": (220, 1., .010), "buttons": (180, 1.4, .006, (0,)), "tabs": (28, 1.5, .005, (0, 1)), "badge": (170, 2.2, .004, (0,)), "head": (640, 1.9, .007), "band": (90, 1.2, .006), "crown": (240, 1.1, .010), "visor": (110, 1.3, .004), "hand_l": (740, 1.6, .005), "hand_r": (740, 1.6, .005), "cuffs": (200, 1., .008), "strap": (180, 1.2, .005), "bag": (330, 1.3, .010), "clasp": (12, 1.4, .005, (0, 1)), "leg_l": (50, .7, .010), "leg_r": (50, .7, .010), "shoes": (340, 1., .007), "punch": (230, 1.6, .004), "lever": (190, 1.6, .004)}
def near(o, W):
    t = cKDTree(verts(o)); return lambda v, f: W[t.query(v, 3)[1]].mean(1)
def dissolve(M):
    """Альфа цвета: порог, при котором точка исчезает. Клочьями, края и подол раньше."""
    S = M.tex["color"].width; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(M.UV.astype(float), M.FA, S, 0., tri, bar); m = tri >= 0; f = M.FA[tri[m]]; q = (M.V[f] * bar[m][..., None]).sum(1).astype(np.float32); d = noise(q, 14, 4, 31) * .5 + .10 * noise(q, 110, 2, 32) + .06 * np.clip(q[:, 1], 0, 2); o = np.argsort(np.argsort(d)); a = np.zeros((S, S), np.float32); a[m] = .02 + .96 * o / len(o); i = distance_transform_edt(~m, return_distances=False, return_indices=True); M.tex["color"].putalpha(Image.fromarray((a[i[0], i[1]] * 255 + .5).astype(np.uint8)))
def shade(M):
    """Лицо под козырьком: затенение почти до нуля. В three оно гасит рассеянный свет вагона, но не луч фонаря: под лампой чернота, в упор — гладкая кожа."""
    S = M.tex["orm"].width; tri = np.full((S, S), -1, np.int64); bar = np.zeros((S, S, 3)); _raster(M.UV.astype(float), M.FA, S, 2., tri, bar); m = tri >= 0; t = tri[m]; q = (M.V[M.FA[t]] * bar[m][..., None]).sum(1); on = M.PID[t] == [p.name for p in M.parts].index("head"); c = q[on]; z0, z1 = c[:, 2].min(), c[:, 2].max(); k = np.clip((c[:, 2] - z0) / (z1 - z0) * 2.2 - .5, 0, 1); a = np.asarray(M.tex["orm"]).copy(); r = a[m]; r[on, 0] = (r[on, 0] * (1 - .92 * k)).astype(np.uint8); a[m] = r; M.tex["orm"] = Image.fromarray(a)
def bake(S):
    reset(); R, D = hi.make(); hi.save(R, D); M = Man("kontroler", R)
    for k, (n, dens, ext, *lod) in TR.items(): o, W = D[k]; M.add(P(k, o, n, near(o, W), dens, lod=lod[0] if lod else (0, 1, 2), ext=ext))
    M.build(S); dissolve(M); shade(M); d = pickle.load(open(CACHE, "rb")); d["tex"] = M.tex; d["rig"] = (R.names, R.par, R.pos, R.tail); pickle.dump(d, open(CACHE, "wb"))
def save():
    d = pickle.load(open(CACHE, "rb")); nm, par, pos, tail = d.pop("rig"); R = Rig(); [R.bone(n, par[n], pos[n]) for n in nm]; R.tail = tail; M = Man("kontroler", R); M.parts = [type("L", (), dict(name=n, lod=l))() for n, l in d.pop("lod")]; M.__dict__.update(d); clips.add(M)
    M.extras = {"pace": {"walk": clips.PACE}, "stride": clips.STRIDE, "height": 2.5, "dissolve": "color.a: пиксель исчезает, когда a < uDissolve"}; M.tex["normal"] = M.tex["normal"].resize((1024, 1024), Image.LANCZOS); M.tex["orm"] = M.tex["orm"].resize((512, 512), Image.LANCZOS); M.save("out/kontroler.glb", lods=(.38, .12))
if __name__ == "__main__": bake(int(sys.argv[2]) if len(sys.argv) > 2 else 2048) if sys.argv[1] == "bake" else save()
