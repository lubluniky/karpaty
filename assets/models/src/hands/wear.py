"""Общий гардероб: пальто, штаны, головы без лица, фуражка, обувь, предметы Poly Haven."""
from bk import *
from kit.sdf import noise
def bw(h, *names): return sum(h.w[:, h.rig.names.index(n)] for n in names)
def sel(w, h, *names): return sum(w[:, h.rig.names.index(n)] for n in names)
def box(h, keys, lo=None, hi=None):
    """Границы тела на участке по весам костей и высоте."""
    u = h.gv["body"]; m = sum(h.w[u][:, h.rig.names.index(k)] for k in keys) > .5; v = h.v[u][m]; m = np.ones(len(v), bool)
    if lo is not None: m &= (v[:, 1] >= lo) & (v[:, 1] <= hi)
    return v[m].min(0), v[m].max(0)
TORSO = ("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r", "neck_01"); LEGS = ("pelvis", "thigh_l", "thigh_r")
def lerpy(y, t): return np.interp(y, [a for a, _ in t], [b for _, b in t])
def spread(h, deg=30.):
    """Копия человека с руками в стороны: в этой позе кроим, потом руки опускаются в симуляции. Возвращает (копия, поза отвода)."""
    import copy; q = Pose()
    for sd, x in (("l", 1), ("r", -1)): q[f"upperarm_{sd}"] = qaxis((0, 0, 1), deg * x)
    a = copy.deepcopy(h); a.rebase(q); return a
def lower(h, deg=30., n=5):
    """Тела по кадрам: руки из стороны в покой."""
    o = []
    for k in np.linspace(1, 0, n):
        q = Pose()
        for sd, x in (("l", 1), ("r", -1)): q[f"upperarm_{sd}"] = qaxis((0, 0, 1), deg * k * x)
        o.append(h.skin(q))
    return o
def coat(h, hem=.27, flare=.10, ease=.016, sleeve=.018, vox=.012, shoulder=.016, waist=.02, fold=.011, name="coat"):
    """Пальто единой оболочкой: тело с припуском + юбка, шов в шов. Открыто снизу, у ворота и на манжетах."""
    rg = h.rig.pos; neck = rg["neck_01"]; I = h.rig.names.index
    def e(v, w):
        arm = sel(w, h, "upperarm_l", "upperarm_r"); low = sel(w, h, "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"); a = np.full(len(v), ease); a += arm * (sleeve - ease + .004) + low * (sleeve - ease + .006); a += waist * np.exp(-((v[:, 1] - 1.12) / .13) ** 2) * (1 - arm - low); return a
    o, _ = inflate(h, e, name=name); cut(o, (0, neck[1] + .075, neck[2]), (0, 1, .3), fill=True); cut(o, (0, .86, 0), (0, -1, 0), fill=True); extra = []
    for sd, x in (("l", 1), ("r", -1)):                # плечо: подложенный край
        p = rg[f"upperarm_{sd}"]; extra.append(rings("pad", [oval(p[0] - x * .012 + 0 * t, p[1] + .012 + y, p[2] - .004, .055 * r, .068 * r, 24) for t, y, r in ((0, -.055, .5), (0, -.03, .9), (0, 0, 1.), (0, .022, .85), (0, .034, .5))]))
        hd = rg[f"hand_{sd}"]; lo = rg[f"lowerarm_{sd}"]; d = (hd - lo) / np.linalg.norm(hd - lo); a = np.cross(d, (0, 0, 1)); a /= np.linalg.norm(a); b = np.cross(d, a); t = np.arange(28) / 28 * 2 * np.pi; ln = np.linalg.norm(hd - lo); extra.append(rings("slv", [lo + d * (k * ln) + (np.cos(t)[:, None] * a + np.sin(t)[:, None] * b) * r for k, r in ((-.05, .058), (.35, .062), (.75, .058), (1.12, .054))]))
    ys = np.linspace(1.10, hem - .03, 14); R = []
    for y in ys:
        lo, hi = box(h, LEGS + ("spine_01", "spine_02"), max(y, .88) - .03, max(y, .88) + .03); k = np.clip((.95 - y) / (.95 - hem), 0, 1); c = (lo + hi) / 2; r = (hi - lo) / 2; g = oval(c[0], y, c[2] - .012 * k, r[0] + .022 + flare * k * .75, r[2] + .024 + flare * k + .02 * np.exp(-((y - .95) / .1) ** 2), 96, 2.25); th = np.arange(96) / 96 * 2 * np.pi; u_ = g - g.mean(0); u_ /= np.linalg.norm(u_, axis=1)[:, None]; R.append(g + u_ * (fold * k ** .8 * (np.sin(th * 7 + 1.1) + .6 * np.sin(th * 11 + 2.) + .4 * np.sin(th * 4)))[:, None])
    o = join(name, o, rings("skirt", R), *extra); fixn(o); voxel(o, vox, 6); cut(o, (0, hem, 0), (0, -1, 0)); cut(o, (0, neck[1] + .030, neck[2]), (0, 1, .40))
    for sd in "lr": d = rg[f"hand_{sd}"] - rg[f"lowerarm_{sd}"]; d /= np.linalg.norm(d); cut_far(o, rg[f"hand_{sd}"] + d * .012, d, .10)
    largest(o); act(o); mod(o, "TRIANGULATE", quad_method="BEAUTY") if False else None; log(name, len(o.data.vertices)); return o
def cut_far(o, p, d, R):
    """Срез плоскостью только рядом с точкой (манжета)."""
    b = bmesh.new(); b.from_mesh(o.data); P_ = Vector(B(p[None])[0]); D_ = Vector(B(d[None])[0]); g = [f for f in b.faces if (f.calc_center_median() - P_).length < R * 1.6]; gg = list({v for f in g for v in f.verts}) + list({e for f in g for e in f.edges}) + g; bmesh.ops.bisect_plane(b, geom=gg, plane_co=P_, plane_no=D_); bmesh.ops.delete(b, geom=[v for v in b.verts if (v.co - P_).dot(D_) > 1e-5 and (v.co - P_).length < R * 1.6], context="VERTS"); b.to_mesh(o.data); b.free(); o.data.update()
def collar(o, h, up=.085, name="collar", gap=.32, thick=.006, lean=.028):
    """Поднятый воротник по краю ворота."""
    b = bmesh.new(); b.from_mesh(o.data); E = [G(np.array([v.co[:]], float))[0] for v in b.verts if v.is_boundary]; b.free(); E = np.array(E); nk = h.rig.pos["neck_01"]; E = E[E[:, 1] > nk[1] - .06]; c = E.mean(0); an = np.arctan2(E[:, 0] - c[0], E[:, 2] - c[2]); t = np.linspace(gap, 2 * np.pi - gap, 56); k = np.argsort(an % (2 * np.pi)); A = (an % (2 * np.pi))[k]; Q = E[k]; base = np.stack([np.interp(t, A, Q[:, i], period=2 * np.pi) for i in range(3)], 1); from scipy.ndimage import gaussian_filter1d; base = gaussian_filter1d(base, 2, axis=0, mode="nearest"); out = base - c; out[:, 1] = 0; out /= np.linalg.norm(out, axis=1)[:, None]; fr = np.clip(1 - np.abs(np.sin(t / 2)), 0, 1)
    prof = [(-.012, .004), (.02, .001), (.045, .004), (.07, .012), (1., 0)]; R = []; H = up * (1 - .25 * fr)
    for s_, off in ((0, 0), (.3, -.002), (.6, .004), (.85, .5 * lean), (1., lean)): R.append(base + out * (off + .003) + np.array([0, 1, 0]) * (H * s_ - .012)[:, None])
    R2 = [r - out * thick for r in R[::-1]]; o = rings(name, R + R2, cap=False, closed=False); act(o); mod(o, "SUBSURF", levels=2, render_levels=2); apply(o); return o
def tube(h, name, side, bones, ease, y0, y1, r=None):
    """Штанина: тело с припуском между высотами y0..y1."""
    o, u = inflate(h, lambda v, w: np.full(len(v), ease), name=name); w = sel(h.w[u], h, *[f"{b}_{side}" for b in bones]); keep(o, w > .5); cut(o, (0, y1, 0), (0, 1, 0), fill=True); cut(o, (0, y0, 0), (0, -1, 0), fill=True); voxel(o, .010, 8); cut(o, (0, y0 + .006, 0), (0, -1, 0)); return o
def head(h, blur=26, vox=.0032, name="head", skin="old_caucasian_male/old_lightskinned_male_diffuse.png", smear=.55, neck=-.03):
    """Голова со стёртым лицом: черты смазаны вниз и вбок, глаз и рта нет. Цвет переносим со скана кожи вершинами."""
    u, f, uv = h.part("body"); w = h.w[u]; o = mesh(name, h.v[u], f, uv); nk = h.rig.pos["neck_01"]; keep(o, sel(w, h, "head", "neck_01", "spine_03") > .3); cut(o, (0, nk[1] + neck, nk[2]), (0, -1, 0), fill=True); ob = [o]
    for g in ("helper-l-eye", "helper-r-eye"): a, b, _ = h.part(g); ob.append(mesh(g, h.v[a], b))
    src_v = h.v[u]; lp = {}; T = np.asarray(Image.open(f"{SYS}/skins/{skin}").convert("RGB"), np.float32) / 255
    for q, t in zip(f, uv):
        for a, b in zip(q, t): lp.setdefault(a, b)
    U = np.array([lp[i] for i in range(len(u))]); o = join(name, *ob); act(o)
    for g in o.data.uv_layers[:]: o.data.uv_layers.remove(g)
    voxel(o, vox, 1); v = verts(o); hd = h.rig.pos["head"]; b0, b1 = box(h, ("head",)); H = b1[1] - b0[1]; eye = h.v[h.gv["helper-l-eye"]].mean(0); fc = np.array([0, eye[1] - .035, b1[2]]); d = np.sqrt(((v[:, 0] - 0) / .075) ** 2 + ((v[:, 1] - fc[1]) / .098) ** 2 + ((v[:, 2] - fc[2]) / .10) ** 2); m = np.clip((1.25 - d) / .5, 0, 1); m = m * m * (3 - 2 * m)
    # цвет: ближайшие точки исходной кожи с мелким шагом
    tri = np.array([[q[0], q[i], q[i + 1]] for q in f for i in range(1, len(q) - 1)]); hh = np.where(np.isin(tri, np.where(sel(w, h, "head", "neck_01", "spine_03") > .3)[0]).all(1))[0]; tri = tri[hh]; rs = np.random.default_rng(1); ar = np.linalg.norm(np.cross(src_v[tri[:, 1]] - src_v[tri[:, 0]], src_v[tri[:, 2]] - src_v[tri[:, 0]]), axis=1); ti = rs.choice(len(tri), 400000, p=ar / ar.sum()); r = rs.random((400000, 2)); r = np.where(r.sum(1, keepdims=True) > 1, 1 - r, r); bc = np.stack([1 - r.sum(1), r[:, 0], r[:, 1]], 1); PV = (src_v[tri[ti]] * bc[..., None]).sum(1); PU = (U[tri[ti]] * bc[..., None]).sum(1); hT = T.shape[0]; C = T[np.clip(((1 - PU[:, 1]) * hT).astype(int), 0, hT - 1), np.clip((PU[:, 0] * T.shape[1]).astype(int), 0, T.shape[1] - 1)]; _, ix = cKDTree(PV).query(v, 6); C = (C[ix].mean(1)) ** 2.2
    # смазать: форму разгладить, цвет протащить вниз и вбок
    e = np.empty(len(o.data.edges) * 2, np.int32); o.data.edges.foreach_get("vertices", e); e = e.reshape(-1, 2); from scipy.sparse import coo_matrix, diags; A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); A = ((A + A.T) > 0).astype(float); A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A; v1 = v.copy()
    for _ in range(blur * 4): v1 = v1 + (A @ v1 - v1) * (.6 * m)[:, None]
    n0 = v1 - v; v2 = v + n0 + 0; v2[:, 2] += .006 * m * np.exp(-((v[:, 1] - eye[1]) / .02) ** 2); tr = cKDTree(v); C1 = C.copy()
    for k in range(3):
        off = np.zeros_like(v); off[:, 1] = .012 * (k + 1) * m; off[:, 0] = .006 * (k + 1) * m * np.sign(v[:, 0] + 1e-6) * smear; _, j = tr.query(v + off, 5); C1 += C[j].mean(1)
    C1 /= 4; C = C * (1 - m[:, None]) + C1 * m[:, None]; g = C.mean(1, keepdims=True); C = g + (C - g) * .45; setv(o, v2); attr(o, "tint", C); attr(o, "relief", noise(v2.astype(np.float32) * 1, 340, 3, 2) * .00016); return o, m
def cap(h, name="cap", tilt=.10, drop=0.):
    """Железнодорожная фуражка: околыш, высокая тулья, лакированный козырёк, кокарда."""
    b0, b1 = box(h, ("head",)); eye = h.v[h.gv["helper-l-eye"]].mean(0); y0 = eye[1] + .034 - drop; u = h.gv["body"]; q = h.v[u]; q = q[(np.abs(q[:, 1] - y0 - .012) < .012) & (h.w[u][:, h.rig.names.index("head")] > .5)]; c = (q.min(0) + q.max(0)) / 2; r = (q.max(0) - q.min(0)) / 2 + .006; cz = c[2]; n = 72; TL = lambda R, y: [np.stack([p[:, 0], p[:, 1] + (p[:, 2] - cz) * y, p[:, 2]], 1) for p in R]
    band = rings(name + "_band", TL([oval(0, y0 + y, cz, r[0] + a, r[2] + a, n) for y, a in ((0, -.004), (0, .001), (.02, .002), (.040, .003), (.042, .001))], tilt * .4), cap=False)
    fr = lambda p, k: np.stack([p[:, 0], p[:, 1] + k * np.clip((p[:, 2] - cz) / r[2], -1, 1) * .5 + k * .5, p[:, 2]], 1); crown = rings(name + "_crown", TL([fr(oval(0, y0 + y, cz + dz, r[0] + a, r[2] + a, n), k) for y, a, k, dz in ((.040, .001, 0, 0), (.046, .010, .004, 0), (.062, .026, .014, .003), (.078, .034, .022, .005), (.086, .032, .026, .006), (.089, .022, .026, .006), (.087, -.01, .022, .005), (.085, -.05, .018, .004), (.084, -.078, .016, .003))], tilt * .4)); act(crown); mod(crown, "SUBSURF", levels=2); apply(crown); v = verts(crown); setv(crown, v + (noise(v.astype(np.float32), 16, 5, 2) * .006)[:, None] * [0, 1, 0])
    t = np.linspace(-1.15, 1.15, 33); rows = []
    for k in np.linspace(0, 1, 9): L = .052 * np.cos(t / 1.15 * np.pi / 2) ** .7; rows.append(np.stack([np.sin(t) * (r[0] + .002 + 0 * L) * (1 + k * .02), y0 + .006 + 0 * t - k * L * .62 - .010 * k * (1 - np.cos(t)), cz + np.cos(t) * (r[2] + .002) + k * L * .86], 1))
    vis = rings(name + "_visor", rows + [x - [0, .0025, 0] for x in rows[::-1]], cap=False, closed=False); vis2 = verts(vis); vis2[:, 1] += (vis2[:, 2] - cz) * tilt * .4; setv(vis, vis2); act(vis); mod(vis, "SUBSURF", levels=1); apply(vis); fz = cz + r[2]; bad = rings(name + "_badge", [np.stack([np.cos(a) * k * .013, y0 + .024 + (fz - cz) * tilt * .4 + np.sin(a) * k * .016, np.full(20, fz + .002 + d)], 1) for a in [np.arange(20) / 20 * 2 * np.pi] for k, d in ((1, 0), (1, .003), (.7, .005), (.3, .006))]); return band, crown, vis, bad
def poly(id, name=None):
    """Модель Poly Haven: (объект, картинки). Оси игры."""
    b = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{SRC}/pp/{id}/{id}.gltf"); ms = [o for o in bpy.data.objects if o not in b and o.type == "MESH"]
    for o in ms: act(o); bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM"); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o = join(name or id, *ms) if len(ms) > 1 else ms[0]; o.name = name or id; [bpy.data.objects.remove(q) for q in list(bpy.data.objects) if q not in b and q != o]; return o
def polymat(o, tint=(1, 1, 1), wet=0., glow=None):
    """Материалы импортированного glTF превратить в наши проходы запекания."""
    for sl in o.material_slots:
        m = sl.material
        if m.name in PASS: continue
        N, L = m.node_tree.nodes, m.node_tree.links; bs = next(n for n in N if n.type == "BSDF_PRINCIPLED"); out = next(n for n in N if n.type == "OUTPUT_MATERIAL"); lk = lambda s: (s.links[0].from_socket if s.links else None); mu = N.new("ShaderNodeVectorMath"); mu.operation = "MULTIPLY"; c = lk(bs.inputs["Base Color"]); mu.inputs[1].default_value = tint; L.new(c, mu.inputs[0]) if c else setattr(mu.inputs[0], "default_value", bs.inputs["Base Color"].default_value[:3]); cb = N.new("ShaderNodeCombineXYZ")
        for i, k in ((1, "Roughness"), (2, "Metallic")): c = lk(bs.inputs[k]); L.new(c, cb.inputs[i]) if c else setattr(cb.inputs[i], "default_value", bs.inputs[k].default_value)
        g = N.new("ShaderNodeVectorMath"); g.operation = "MULTIPLY"; a = N.new("ShaderNodeAttribute"); a.attribute_name = "glow"; L.new(a.outputs["Vector"], g.inputs[0]); g.inputs[1].default_value = glow or (0, 0, 0); em = N.new("ShaderNodeEmission"); PASS[m.name] = (m, dict(color=mu.outputs[0], orm=cb.outputs[0], emit=g.outputs[0]), em, bs, out)
    attr(o, "glow", np.zeros(len(o.data.vertices)))
def shoes(h, id="shoes03", name="shoes"): v, f, uv, W = mhclo(h, f"{SYS}/clothes/{id}/{id}.mhclo"); return mesh(name, v, f, uv), W
