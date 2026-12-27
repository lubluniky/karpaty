"""Картины в стекле (атлас 3×2): python mirror.py shot <1-6> [лучи] | sheet — собрать out/mirror.png. Сцена: настоящий вагон, одна лампа, двое — безликие тени в куртках, третий — Контролер."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips; from kontroler.hi import *
FL, Z0, N = 1.05, -1.4, 512
def shadow(name, x, z, pose, r, v, f, W, col):
    """Одна тень: тело в позе, без лица (рельеф головы сглажен заранее)."""
    from people.check import pose_mesh
    o = mesh(name, pose_mesh(v, W, r, pose) + [x, FL, z], f); o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons)); o.data.materials.append(col); return o
def cast():
    from people import rig; from people.check import body
    v, f = body("male", 2); t = np.array([(p[0], p[i], p[i + 1]) for p in f for i in range(1, len(p) - 1)]); r = rig.human(); W = rig.smooth(rig.skin(v, r), f); n = normals(v.astype(F), t); k = rig.step; g = lambda *b: sum(W[x] for x in b); arm = g(*(f"{x}_{s}" for x in ("upperarm", "forearm", "clavicle") for s in "lr")); hand = g(*(f"{x}_{s}" for x in ("hand", "fingers", "thumb") for s in "lr")); y = v[:, 1]
    coat = np.maximum(k(y, .84, .88) * (1 - k(y, 1.50, 1.53)) * (1 - hand), (arm > .5) * 1.); leg = (1 - coat) * (y < .95) * (1 - hand); v = v + n * (.030 * coat + .014 * leg)[:, None]
    hd = y > 1.50; from scipy.sparse import coo_matrix; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(v),) * 2).tocsr(); A.data[:] = 1; A = A.multiply(1 / np.maximum(np.asarray(A.sum(1)), 1)).tocsr()
    for _ in range(160): v[hd] = (A @ v)[hd]
    v[hd] += n[hd] * .012; return r, v, t, W
def shot(i, spp):
    from partner import sit; from people import moves; from wagon import car, look
    bl.reset(); M = car.build(); M.build(look.mat, look.tint); look.outside(); r, v, f, W = cast(); cloth_ = [bl.mat("tmp.a", None) if False else mat(f"sh{j}", "caban", .3, c, sat=0., rough=.9) for j, c in enumerate(((.050, .046, .042), (.040, .044, .050)))]
    use("")
    for o in list(bpy.data.objects):
        if o.name.startswith("glow.lamps"): o.hide_render = True
    down = lambda q, a, x=0.: (moves.look(r, q, (x, a, 1), neck=.45, up=(.06, 1, 0)), q)[1]
    def seat(lift=0., a=-.95, x=0., lean=.1):
        q = sit.seated(r, .7, lean, 0.); q.move["hips"] = q.move["hips"] + np.array([0, lift, lift * .9]); lift and q.add("hips", 26).add("spine", 8); sit.feet(r, q); sit.lap(r, q); return down(q, a, x)
    P_ = {1: (seat(0., -.35, .10), seat(.24, -.55, -.1)), 2: (seat(), seat(0., -1.05, 0., -.1)), 3: (seat(), seat(0., -1.05, 0., -.1)), 4: (seat(), seat(0., .30, -.85, -.1)), 5: (seat(), seat(0., -.80, -.25, -.1)), 6: (seat(), seat(0., -1.0, 0., -.1))}[i]
    for j, (x, q) in enumerate(zip((.98, .56), P_)): shadow(f"shadow{j}", x, Z0 + .30, q, r, v, f, W, cloth_[j])
    if i >= 2:                      # половинки билетов на коленях
        pap = mat("half", None, tint=(.62, .55, .42), rough=.9)
        for j, x in enumerate((.98, .56)):
            c = np.array([x + .02, FL + .672, Z0 + .30 + .40]); a = np.radians(14 - 30 * j); X_ = np.array([np.cos(a), 0, np.sin(a)]) * .050; Y_ = np.array([-np.sin(a), .25, np.cos(a)]) * .034; T_ = np.linspace(-1, 1, 9); zig = np.random.default_rng(j).uniform(-.12, .12, 9); s = 1 if j else -1; pts = [c - X_ * s - Y_, *[c + X_ * s * (1 + zig[m]) + Y_ * T_[m] for m in range(9)], c - X_ * s + Y_]; o = mesh(f"half{j}", np.array(pts), [list(range(len(pts)))]); o.data.materials.append(pap)
    if i >= 3:
        R, D = hi.load(); C = {n: c[1](R) for n, c in clips.CLIPS.items()}; nm, t, at, yaw = {3: ("special", .70, (-.06, FL, Z0 + .10), 34), 4: ("stare", .60, (-.06, FL, Z0 + .10), 34), 5: ("special", 1.15, (-.06, FL, Z0 + .10), 20), 6: ("pass", .55, (-.10, FL, Z0 + .95), 0)}[i]; hi.pose(R, D, C[nm](t), at, yaw)
    bl.lamp("lamp.one", (.10, FL + 1.98, Z0 + .85), 30, .05, (1, .60, .30)); bl.lamp("lamp.back", (.0, FL + 1.75, Z0 - 2.6), 16, .06, (1, .52, .24))
    bl.shot(f"out/mir-{i}.png", (.30, FL + 1.22, Z0 + 3.55), (.36, FL + 1.10, Z0), 42, (N, N), spp, .6)
if sys.argv[1] == "shot": shot(int(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 64)
else:
    A = Image.new("RGB", (N * 3, N * 2)); [A.paste(Image.open(f"out/mir-{i}.png").convert("RGB"), ((i - 1) % 3 * N, (i - 1) // 3 * N)) for i in range(1, 7)]; A.save("out/mirror-raw.png")
