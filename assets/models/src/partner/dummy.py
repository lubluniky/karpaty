"""Болванка напарника на скамье: тело Human Base Meshes в грубой куртке, без текстур. Чтобы кабина ставила свет, пока шьётся настоящий.
    assets/models/src/kit/gpu partner 'python assets/models/src/partner/dummy.py'"""
import numpy as np, bpy
from kit import bl; from kit.model import reduce, normals; from people import rig; from people.check import body; from partner import glb, sit
bl.reset(); v, f = body("male", 2); t = np.array([(p[0], p[i], p[i + 1]) for p in f for i in range(1, len(p) - 1)]); r = rig.human(); k = lambda x, a, b: rig.step(x, a, b); W = rig.smooth(rig.skin(v, r), f); n = normals(v.astype(np.float32), t)
g = lambda *b: sum(W[x] for x in b); arm = g(*(f"{x}_{s}" for x in ("upperarm", "forearm", "clavicle") for s in "lr")); hand = g(*(f"{x}_{s}" for x in ("hand", "fingers", "thumb") for s in "lr")); y = v[:, 1]
coat = np.maximum(k(y, .86, .90) * (1 - k(y, 1.50, 1.53)) * (1 - hand), arm > .5); boot = 1 - k(y, .13, .16); jean = (1 - coat) * (1 - boot) * (y < .95)
v = v + n * (.026 * coat + .010 * jean + .012 * boot)[:, None]; col = np.where(coat[:, None] > .5, 1., np.where(boot[:, None] > .5, (.045, .035, .03), np.where(jean[:, None] > .5, (.035, .05, .085), (.50, .30, .21)))); hat = (v[:, 1] > 1.655) | ((v[:, 1] > 1.60) & (v[:, 2] < -.01)); v[hat] += n[hat] * .009; col[hat] = (.05, .06, .06)
vv, ff = reduce(v.astype(np.float32), t, 11000); from scipy.spatial import cKDTree; ix = cKDTree(v).query(vv)[1]; J, w = glb.top4({b: x[ix] for b, x in W.items()}, r.names); c = col[ix]; jk = (coat[ix][ff] > .5).mean(1) > .5; nn = normals(vv, ff)
clips = {"sleep": glb.clip(4.6, lambda t: sit.sleep(r, t)), "sit": glb.clip(3.8, lambda t: sit.awake(r, t))}
glb.write("out/partner-sit.glb", "partner-sit", vv, nn, J, w, [[("jacket", ff[jk]), ("body", ff[~jk])]], {"jacket": dict(color=(.50, .245, .035), rough=.8), "body": dict(color=(1., 1., 1.), rough=.75)}, r, clips, COL=c, extras={"note": "болванка", "seat": {"height": .42, "back": -.16}})
