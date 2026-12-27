"""Карта света без мелочи: заклёпки, гайки и куски угля своих островов не получают, а берут свет с поверхности, на которой сидят.
На время запекания они спрятаны, иначе под каждой заклёпкой пеклось бы чёрное пятно. Отступы вокруг тысячи крошек больше не едят карту.
    tiny.install()  — подменяет bl.uv1 и bl.bake, дальше обычный bl.export"""
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc
from kit import bl
SMALL, LUMP = .05, .13                                       # диагональ куска, м: мельче — мелочь; для угля порог свой
HID = []
def parts(me):
    """Номер связного куска у каждой грани, диагональ и середина кусков."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    n = len(me.vertices); e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get("vertices", e); e = e.reshape(-1, 2); m, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), False)
    co = np.empty(n * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3); lo, hi = np.full((m, 3), 1e9), np.full((m, 3), -1e9); np.minimum.at(lo, lab, co); np.maximum.at(hi, lab, co)
    return np.array([lab[p.vertices[0]] for p in me.polygons]), np.linalg.norm(hi - lo, axis=1), (lo + hi) / 2
def split(o):
    """Отделить мелочь в свой объект; None, если её нет или кроме неё ничего нет."""
    me = o.data; lab, dia, _ = parts(me); coal = np.array([(m.get("layer") if m else "") == "coal" for m in me.materials]); mi = np.array([p.material_index for p in me.polygons]); s = (dia[lab] < SMALL) | (coal[mi] & (dia[lab] < LUMP))
    if not s.any() or s.all(): return None
    q = o.copy(); q.data = me.copy(); q.name = "tiny." + o.name; bpy.context.scene.collection.objects.link(q)
    for ob, dead in ((o, s), (q, ~s)): b = bmesh.new(); b.from_mesh(ob.data); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[i] for i in np.nonzero(dead)[0]], context="FACES"); b.to_mesh(ob.data); b.free()
    return q
def host(q, big):
    """Кусок целиком смотрит в одну точку карты: ближайшую на большой поверхности."""
    V, F, U = [], [], []
    for o in big:
        k = len(V); M = o.matrix_world; V += [M @ v.co for v in o.data.vertices]; l = o.data.uv_layers["UV1"].data
        for p in o.data.polygons: F.append([k + i for i in p.vertices]); U.append([l[i].uv.copy() for i in p.loop_indices])
    t = BVHTree.FromPolygons(V, F); lab, _, mid = parts(q.data); M = q.matrix_world; at = {}
    for c in np.unique(lab): p, n, i, d = t.find_nearest(M @ Vector(mid[c])); w = poly_3d_calc([V[j] for j in F[i]], p); at[c] = sum((u * k for u, k in zip(U[i], w)), Vector((0, 0)))
    l = (q.data.uv_layers.get("UV1") or q.data.uv_layers.new(name="UV1")).data
    for p, c in zip(q.data.polygons, lab):
        for i in p.loop_indices: l[i].uv = at[c]
def install():
    uv0, bake0 = bl.uv1, bl.bake
    def uv1(obs, S, pad=2, density=None, eyes=None, occ=None):         # невидимое уже выбросил cull(), второй раз набору искать нечего
        HID.clear(); bpy.context.view_layer.update(); HID.extend((o, q) for o in obs for q in [split(o)] if q); uv0(obs, S, pad, density, eyes=None); st = [o for o in obs if o.name.startswith("static")]
        for o, q in HID: host(q, st if o in st else [o]); q.hide_render = True
        bl.log("мелочь без своей карты:", sum(len(q.data.polygons) for _, q in HID), "треугольников")
    def bake(obs, *a, **k):
        E = bake0(obs, *a, **k)
        for o, q in HID: nm = o.name; q.hide_render = False; bpy.ops.object.select_all(action="DESELECT"); q.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.join(); o.name = nm
        HID.clear(); return E
    bl.uv1, bl.bake = uv1, bake
