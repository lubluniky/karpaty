"""Лёгкая сетка из запечки в позе рядом с подробной: python low.py [aisle|door|клип:секунда] — где рвётся и на сколько отходит."""
import os, sys; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
from kontroler import hi, clips, poses; from kontroler.hi import *
nm = sys.argv[1] if len(sys.argv) > 1 else "aisle"; bl.reset(); s = bpy.context.scene; R, D = hi.load(); d = pickle.load(open("/tmp/stage-people/kontroler-bake.pkl", "rb")); from kontroler.build import reweigh; reweigh(d, R, D)
p = clips.CLIPS[nm.split(":")[0]][1](R)(float(nm.split(":")[1])) if ":" in nm else getattr(poses, nm)(R)
if os.environ.get("YAW"): a = float(os.environ["YAW"]); G0 = R.fk(p); from kit.anim import R as R_, qmul as qm; R.set_world(p, "neck", qm(R_(0, a * .4, 0), G0["neck"][0])); R.set_world(p, "head", qm(R_(0, a, 0), G0["head"][0]))      # доворот головы вбок
J, W = d["jw"]; W = W / W.sum(1)[:, None]; G_ = R.fk(hi.delt(R, p)); V = d["V"].astype(float); q = np.zeros_like(V); w = s.world.node_tree.nodes["Background"]; w.inputs[0].default_value = (.7, .75, .8, 1); w.inputs[1].default_value = .7; bl.area("sky.k", (3, 5, 4), (0, 1, 0), (3, 3), 400, (1, .95, .9))
if W.shape[1] == J.shape[1] and J.shape[1] <= 4: full = np.zeros((len(V), len(R.names))); [np.add.at(full, (np.arange(len(V)), J[:, i].astype(int)), W[:, i]) for i in range(J.shape[1])]
else: full = W
for i, n in enumerate(R.names):
    a, t = G_[n]; M = np.stack([qrot(a, e) for e in np.eye(3)], 1); q += full[:, i:i + 1] * ((V - R.pos[n]) @ M.T + t)
hi.pose(R, D, p); H = cKDTree(np.concatenate([verts(o) for o, _ in D.values()])); g = H.query(q)[0]; nmz = [l[0] for l in d["lod"]]; vp = np.zeros(len(V), int); vp[d["FA"].ravel()] = np.repeat(d["PID"], 3); print({n: (round(float(g[vp == i].max()) * 1000), round(float(np.percentile(g[vp == i], 95)) * 1000)) for i, n in enumerate(nmz)}, "мм: наибольший отход, 95 %")
c = d["FA"][d["PID"] == nmz.index("coat")]; e = np.concatenate([c[:, [0, 1]], c[:, [1, 2]], c[:, [2, 0]]]); k = np.linalg.norm(q[e[:, 0]] - q[e[:, 1]], axis=1) / np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1).clip(1e-4); print("растяжение рёбер шинели", np.percentile(k, [50, 95, 99, 100]).round(2)); at = R.fk(p)["chest"][1] + [0, .35, 0]; T = []
me = bpy.data.meshes.new("low"); me.from_pydata(q[:, [0, 2, 1]] * [1, -1, 1], [], d["FA"].tolist()); o = bpy.data.objects.new("low", me); bpy.context.collection.objects.link(o); me.materials.append(bl.mat("planks"))
for who in (0, 1):
    o.hide_render = who == 0; [setattr(x, "hide_render", who == 1) for x, _ in D.values()]
    for az in (.35, -.7): f = f"/tmp/ks-low{os.getpid()}{who}{az}.png"; bl.shot(f, tuple(at + [2.2 * np.sin(az), -.5, 2.2 * np.cos(az)]), tuple(at), 40, (460, 460), 8, 0, "Standard"); T.append(Image.open(f).convert("RGB"))
I = Image.new("RGB", (460 * 4, 460)); [I.paste(x, (460 * i, 0)) for i, x in enumerate(T)]; I.save(f"out/low{os.environ.get('YAW', '')}.png")
