import sys; from bk import *
reset(); p = glob.glob(SRC + "/hbm_x/*/*.blend")[0]; bpy.context.scene.cycles.device = "GPU"
with bpy.data.libraries.load(p) as (a, b): b.objects = [x for x in a.objects if x in ("Hand - Realistic", "GEO-body_male_realistic")]
cl = mat("clay", None, tint=(.5, .42, .38), rough=.5); L = []
for o in b.objects:
    bpy.context.collection.objects.link(o); o.parent = None; o.matrix_world = __import__("mathutils").Matrix(); print(o.name, len(o.data.vertices), [(m.type, getattr(m, "total_levels", None)) for m in o.modifiers], [l.name for l in o.data.uv_layers], o.dimensions[:])
    for m in o.modifiers:
        if m.type == "MULTIRES": m.levels = m.render_levels = m.sculpt_levels = m.total_levels
    v = verts(o, True); print("ev", len(v), v.min(0).round(3), v.max(0).round(3)); o.data.materials.clear(); o.data.materials.append(cl); L.append((o, v))
for o, v in L:
    for q, _ in L: q.hide_render = q != o
    if "body" in o.name: c = v[v[:, 0].argmax()]; w = v[v[:, 0] > v[:, 0].max() - .20]; c = (w.min(0) + w.max(0)) / 2; d = .55; n = "out/hbm-body.png"
    else: c = (v.min(0) + v.max(0)) / 2; d = .62; n = "out/hbm-hand.png"
    view(n, [o], ("0:10", "60:20", "180:10", "270:20", "0:85", "0:-85"), "day", (420, 420), 24, at=c, dist=d, lens=80)
