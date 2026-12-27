"""Проверка скелета и весов: голое тело из набора в крайних позах, глина, один кадр Cycles.
    assets/models/src/kit/gpu ИМЯ 'python assets/models/src/people/check.py'      -> out/rig-check.png"""
import numpy as np, bpy, sys
from kit import bl; from kit.anim import *; from people import rig; from faceless import base
def body(who="male", level=1):
    """(v, faces) в координатах игры, рост 1,75."""
    n = f"GEO-body_{who}_realistic"; o = base.load([n])[n]; m = [x for x in o.modifiers if x.type == "MULTIRES"][0]; m.levels = level; bpy.context.view_layer.update(); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); v = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", v); v = v.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; f = [tuple(p.vertices) for p in e.polygons]; bpy.data.objects.remove(o); y = v[:, 1].min(); return (v - [0, y, 0]) * (1.75 / (v[:, 1].max() - y)), f
def pose_mesh(v, W, r, p):
    M = r.fk(p); out = np.zeros_like(v)
    for b, w in W.items():
        i = w > 1e-4
        if i.any(): q, t = M[b]; out[i] += w[i, None] * (np.array(qmat(q)) @ (v[i] - r.pos[b]).T).T + w[i, None] * t
    return out
def qmat(q): return np.stack([qrot(q, e) for e in np.eye(3)], 1)
def put(name, v, f, at=(0, 0, 0), color=(.52, .50, .47)):
    me = bpy.data.meshes.new(name); w = np.asarray(v) + at; me.from_pydata(np.stack([w[:, 0], -w[:, 2], w[:, 1]], 1).tolist(), [], f); me.polygons.foreach_set("use_smooth", [True] * len(f)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = .7; me.materials.append(m); return o
if __name__ == "__main__":
    from people import moves
    bl.reset(); v, f = body(); r = rig.human(); W = rig.smooth(rig.skin(v, r), f); print("вершин", len(v), "сумма весов", min(sum(W.values())), max(sum(W.values())))
    P = [Pose(), moves.stand(r), moves.crawl_pose(r)]; p = Pose(); p.add("upperarm_l", 0, 0, 75).add("upperarm_r", 0, 0, -75).add("forearm_l", -100, 0, 0).add("thigh_l", -95, 0, 0).add("calf_l", 110, 0, 0).add("head", 0, 80, 0).add("neck", 0, 35, 0); P.append(p)
    p = Pose(); p.add("upperarm_l", -160, 0, 0).add("upperarm_r", -90, 0, 0).add("spine", 25, 0, 0).add("chest", 25, 0, 0).add("fingers_l", 0, 0, 60).add("thigh_r", 30, 0, 0).add("calf_r", 60, 0, 0); P.append(p)
    for i, p in enumerate(P): put(f"p{i}", pose_mesh(v, W, r, p), f, ((i - (len(P) - 1) / 2) * 1.25, 0, 0))
    put("floor", np.array([[-9, 0, -9], [9, 0, -9], [9, 0, 9], [-9, 0, 9]], float), [(3, 2, 1, 0)], color=(.3, .3, .3)); bl.area("sky.k", (3, 5, 5), (0, 1, 0), (3, 3), 420, (1, 1, 1)); bl.area("sky.f", (-5, 3, 3), (0, 1, 0), (4, 4), 160, (1, 1, 1)); bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = .25
    if "2" in sys.argv: bl.shot("out/rig-check2.png", (7.2, 2.2, 5.2), (0, .85, 0), fov=20, size=(1900, 820), samples=24, view="Standard")
    else: bl.shot("out/rig-check.png", (0, 1.5, 8.2), (0, .92, 0), fov=20, size=(1900, 820), samples=24, view="Standard")
