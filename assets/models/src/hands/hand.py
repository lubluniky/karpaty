"""Кисть и предплечье из Human Base Meshes (Blender, CC0), канонический покой: предплечье вдоль −Z (вперёд от глаз), ладонь вниз (−Y), большой палец к −X (правая рука), запястье в нуле.
arm() -> dict(v, f, seg, joints): вершины подробной лепки, четырёхугольники, номер участка на грань, суставы."""
import sys; from bk import *
from scipy.sparse import coo_matrix, diags; from scipy.sparse.csgraph import connected_components, dijkstra
def raw():
    p = glob.glob(SRC + "/hbm_x/*/*.blend")[0]
    with bpy.data.libraries.load(p) as (a, b): b.objects = ["GEO-body_male_realistic"]
    o = b.objects[0]; bpy.context.collection.objects.link(o); o.parent = None; o.matrix_world = __import__("mathutils").Matrix(); m = next(m for m in o.modifiers if m.type == "MULTIRES"); L = m.total_levels; me = o.data; bv = verts(o); bf = [list(p.vertices) for p in me.polygons]; fs = np.empty(len(bf), np.int32); a = me.attributes.get(".sculpt_face_set"); a.data.foreach_get("value", fs) if a else print("нет разметки", [x.name for x in me.attributes])
    m.levels = m.render_levels = m.sculpt_levels = L; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); ev = verts(o, True); em = e.data; hf = np.empty(len(em.polygons) * 4, np.int32); em.polygons.foreach_get("vertices", hf); hf = hf.reshape(-1, 4); nl = sum(len(f) for f in bf); per = len(hf) // nl; lf = np.repeat(np.arange(len(bf)), [len(f) for f in bf]); b_of = lf[np.arange(len(hf)) // per]; bpy.data.objects.remove(o); return bv, bf, fs, ev, hf, b_of
if __name__ == "__main__":
    reset(); bv, bf, fs, ev, hf, b_of = raw(); c = np.array([bv[f].mean(0) for f in bf]); print(len(bf), len(hf), "граней на угол", len(hf) / sum(map(len, bf)))
    m = c[:, 0] > .25
    for k in np.unique(fs[m]): q = m & (fs == k); print(k, int(q.sum()), c[q].mean(0).round(3), c[q].min(0).round(3), c[q].max(0).round(3))
    np.savez("/tmp/stage-people/arm_raw.npz", bv=bv, fs=fs, ev=ev, hf=hf, b_of=b_of, bf=np.array([f + [-1] * (4 - len(f)) for f in bf]))
