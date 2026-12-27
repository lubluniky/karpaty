"""Кисть и предплечье из Human Base Meshes (Blender, CC0), канонический покой: предплечье вдоль −Z (вперёд от глаз), ладонь вниз (−Y), большой палец к −X (правая рука), запястье в нуле.
arm() -> dict(v, f, seg, joints): вершины подробной лепки, четырёхугольники, номер участка на грань, суставы."""
import sys; from bk import *
from scipy.sparse import coo_matrix, diags; from scipy.sparse.csgraph import connected_components, dijkstra
def raw():
    p = glob.glob(SRC + "/hbm_x/*/*.blend")[0]
    with bpy.data.libraries.load(p) as (a, b): b.objects = ["GEO-body_male_realistic"]
    o = b.objects[0]; bpy.context.collection.objects.link(o); o.parent = None; o.matrix_world = __import__("mathutils").Matrix(); m = next(m for m in o.modifiers if m.type == "MULTIRES"); L = m.total_levels; me = o.data; bv = verts(o); bf = [list(p.vertices) for p in me.polygons]; fs = np.empty(len(bf), np.int32); a = me.attributes.get(".sculpt_face_set"); a.data.foreach_get("value", fs) if a else print("нет разметки", [x.name for x in me.attributes])
    m.levels = m.render_levels = m.sculpt_levels = L; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); ev = verts(o, True); em = e.data; hf = np.empty(len(em.polygons) * 4, np.int32); em.polygons.foreach_get("vertices", hf); hf = hf.reshape(-1, 4); nl = sum(len(f) for f in bf); per = len(hf) // nl; lf = np.repeat(np.arange(len(bf)), [len(f) for f in bf]); b_of = lf[np.arange(len(hf)) // per]; bpy.data.objects.remove(o); return bv, bf, fs, ev, hf, b_of
SEG = dict(hand=9, fore=12, upper=21, pinky=(64, 65, 66, 67), ring=(68, 69, 70, 71), middle=(72, 73, 74, 75), index=(76, 77, 78, 79), thumb=(80, 81, 82, 83)); LONG = ("index", "middle", "ring", "pinky")
def _raw():
    p = "/tmp/stage-people/arm_raw.npz"; os.makedirs("/tmp/stage-people", exist_ok=True)
    if not os.path.exists(p): bv, bf, fs, ev, hf, b_of = raw(); np.savez(p, bv=bv, fs=fs, ev=ev, hf=hf, b_of=b_of, bf=np.array([f + [-1] * (4 - len(f)) for f in bf]))
    return np.load(p)
def sub(v, f, keepf): f = f[keepf]; u, r = np.unique(f, return_inverse=True); return v[u], r.reshape(f.shape), u
class Hand:
    """Правая кисть в каноническом покое. rig: forearm_r, hand_r, пальцы *_01.._03_r. Левая — зеркало по X."""
    def __init__(s, scale=1.05):
        d = _raw(); bv, fs, bf, ev, hf, bo = (d[k] for k in ("bv", "fs", "bf", "ev", "hf", "b_of")); M = np.array([-1., 1, 1]); bv, ev = bv * M * scale, ev * M * scale; bf, hf = bf[:, ::-1], hf[:, ::-1]; near = lambda a, b: bv[np.intersect1d(bf[fs == a], bf[fs == b])[np.intersect1d(bf[fs == a], bf[fs == b]) >= 0]].mean(0); J = {}; wr = near(9, 12); el = near(12, 21)
        for g in LONG:
            a, b, c, n = SEG[g]; web, pip, dip = near(9, a), near(a, b), near(b, c); tip = bv[bf[fs == c]].reshape(-1, 3); mid = np.linalg.norm(dip - pip); u = web - pip; u /= np.linalg.norm(u); w = wr - web; w /= np.linalg.norm(w); u = u * .8 + w * .2; u /= np.linalg.norm(u); ax = dip - pip; ax /= np.linalg.norm(ax); far = tip[((tip - dip) @ (tip.mean(0) - dip)).argmax()]; J[g] = [pip + u * mid / .60, pip, dip, dip + (tip.mean(0) - dip) / np.linalg.norm(tip.mean(0) - dip) * np.linalg.norm(far - dip)]
        a, b, c, n = SEG["thumb"]; mcp, ip = near(a, b), near(b, c); tip = bv[bf[fs == c]].reshape(-1, 3); far = tip[((tip - ip) @ (tip.mean(0) - ip)).argmax()]; t = wr + (J["index"][0] - wr) * .16; dr = t - mcp; J["thumb"] = [mcp + dr / np.linalg.norm(dr) * min(np.linalg.norm(dr), .046 * scale), mcp, ip, ip + (tip.mean(0) - ip) / np.linalg.norm(tip.mean(0) - ip) * np.linalg.norm(far - ip)]
        # канонические оси: пальцы −Z, ладонь −Y, большой палец −X
        z = wr - J["middle"][0]; z /= np.linalg.norm(z); x = J["pinky"][0] - J["index"][0]; x -= (x @ z) * z; x /= np.linalg.norm(x); y = np.cross(z, x); R = np.stack([x, y, z]); T = lambda v: (np.asarray(v) - wr) @ R.T; s.J = {k: [T(p) for p in q] for k, q in J.items()}; s.wrist, s.elbow = np.zeros(3), T(el)
        if s.J["thumb"][3][1] > .02: print("ВНИМАНИЕ: ладонь смотрит вверх?", s.J["thumb"])
        s.bv, s.ev = T(bv), T(ev); ok = np.isin(fs[bo], [9, 12, *range(64, 84)]); s.v, s.f, _ = sub(s.ev, hf, ok); s.seg = fs[bo][ok]; k = np.isin(fs, [9, 12, *range(64, 84)]); s.lv, s.lf, _ = sub(s.bv, bf, k); s.lseg = fs[k]
        r = s.rig = Rig(); r.bone("root", None, (0, 0, 0)); r.bone("forearm_r", "root", s.elbow); r.bone("hand_r", "forearm_r", (0, 0, 0))
        for g in ("thumb",) + LONG: [r.bone(f"{g}_0{j + 1}_r", "hand_r" if j == 0 else f"{g}_0{j}_r", s.J[g][j]) for j in range(3)]
        q = s.lf[s.lseg == SEG["thumb"][3]]; e = np.cross(s.lv[q[:, 2]] - s.lv[q[:, 0]], s.lv[q[:, 3]] - s.lv[q[:, 1]]).sum(0); s.nail = e / np.linalg.norm(e); c0 = s.lv[q].reshape(-1, 3).mean(0) - s.J["thumb"][3]; s.nail *= np.sign(s.nail @ (s.lv[q].reshape(-1, 3).mean(0) - (s.J["thumb"][2] + s.J["thumb"][3]) / 2)); s.tail = {f"{g}_0{j + 1}_r": s.J[g][j + 1] for g in s.J for j in range(3)}; s.lw = s._weights(); d, i = cKDTree(s.lv).query(s.v, 6); a = 1 / (d + 1e-4) ** 2; w = (s.lw[i] * a[..., None]).sum(1); s.w = w / w.sum(1, keepdims=True); s.w = s._smooth(s.v, s.f, s.w, 12)
    def _smooth(s, v, f, w, n):
        e = np.concatenate([f[:, [i, (i + 1) % 4]] for i in range(4)]); A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(v),) * 2).tocsr(); A = ((A + A.T) > 0).astype(float); A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
        for _ in range(n): w = .5 * w + .5 * (A @ w)
        return w
    def _weights(s):
        """Веса на простой сетке: тепловые веса Blender, пальцы не цепляют соседей (по участкам лепки)."""
        o = mesh("wm", s.lv, s.lf); a = bpy.data.armatures.new("a"); ao = bpy.data.objects.new("a", a); bpy.context.collection.objects.link(ao); act(ao); bpy.ops.object.mode_set(mode="EDIT"); C = lambda p: B(np.array([p]))[0]
        for n in s.rig.names[1:]: b = a.edit_bones.new(n); b.head = C(s.rig.pos[n]); b.tail = C(s.tail.get(n, np.zeros(3) if n == "forearm_r" else s.J["middle"][0]))
        bpy.ops.object.mode_set(mode="OBJECT"); act(o); ao.select_set(True); bpy.context.view_layer.objects.active = ao; bpy.ops.object.parent_set(type="ARMATURE_AUTO"); W = np.zeros((len(s.lv), len(s.rig.names))); ix = {g.index: s.rig.names.index(g.name) for g in o.vertex_groups}
        for v in o.data.vertices:
            for g in v.groups: W[v.index, ix[g.group]] = g.weight
        own = np.zeros((len(s.lv), 6))
        for i, g in enumerate(("thumb",) + LONG): own[np.unique(s.lf[np.isin(s.lseg, SEG[g])]), i] = 1
        for i, g in enumerate(("thumb",) + LONG):
            other = (own[:, [j for j in range(5) if j != i]].max(1) > 0) & (own[:, i] == 0); W[np.ix_(other, [s.rig.names.index(f"{g}_0{j}_r") for j in (1, 2, 3)])] = 0
        bad = W.sum(1) < 1e-3; W[bad, 2] = 1; print("тепловые веса: пустых", int(bad.sum())); bpy.data.objects.remove(o); bpy.data.objects.remove(ao); return W / W.sum(1, keepdims=True)
    def axis(s, g, j):
        """Ось сгиба фаланги: положительный угол сгибает к ладони."""
        b = f"{g}_0{j}_r"; d = s.tail[b] - s.rig.pos[b]; d /= np.linalg.norm(d)
        if g == "thumb": n = -s.nail
        else: k = np.cross(s.J[g][2] - s.J[g][1], s.J[g][3] - s.J[g][2]); n = np.array([0, -1., 0])
        a = np.cross(d, n); return a / np.linalg.norm(a)
    def _thumb(s, a):
        """Большой палец: (подъём вокруг X, поворот вокруг Y, крен вокруг пясти, сгиб пясть-фаланга, сгиб кончика)."""
        T = s.J["thumb"]; b = T[1] - T[0]; b /= np.linalg.norm(b); return qmul(qaxis((0, 1, 0), a[1]), qmul(qaxis((1, 0, 0), a[0]), qaxis(b, a[2]))), qaxis(s.axis("thumb", 2), a[3]), qaxis(s.axis("thumb", 3), a[4])
    def fingers(s, A, pose=None):
        """A: {палец: (сгиб1, сгиб2, сгиб3, развод)}. Большой: см. _thumb."""
        p = pose if pose is not None else Pose()
        for g, a in A.items():
            for j in (1, 2, 3):
                if g == "thumb": p[f"{g}_0{j}_r"] = s._thumb(a)[j - 1]; continue
                q = qaxis(s.axis(g, j), a[j - 1])
                if j == 1 and len(a) > 3 and a[3]: q = qmul(qaxis((0, 1, 0), a[3]), q)
                p[f"{g}_0{j}_r"] = q
        return p
    def skin(s, pose, v=None, w=None):
        v = s.v if v is None else v; w = s.w if w is None else w; W = s.rig.fk(pose); o = np.zeros_like(v)
        for i, n in enumerate(s.rig.names):
            m = w[:, i] > 1e-4
            if m.any(): q, p = W[n]; x = v[m] - s.rig.pos[n]; u = np.broadcast_to(q[:3], x.shape); t = 2 * np.cross(u, x); o[m] += (x + q[3] * t + np.cross(u, t) + p) * w[m, i:i + 1]
        return o
    # ---- хват: пальцы закрываются, пока не коснутся рукояти ----
    def grasp(s, r, along=False, skew=4., tol=.0012, lift=0., ry=None, open_=0., slide=0.):
        """Рукоять радиуса r поперёк ладони. Возвращает (углы пальцев, середина хвата в осях кисти, ось рукояти к большому пальцу). skew — косина рукояти в ладони, along — большой палец вдоль."""
        lv, lw = s.v[::11], s.w[::11]; names = s.rig.names; a = np.radians(skew); ax = np.array([-np.cos(a), 0, -np.sin(a)]); K = np.mean([s.J[g][0] for g in LONG], 0); c = K + np.array([.0, 0, .018 + slide]); SP = dict(index=-7., middle=1., ring=9., pinky=24.); palm = lw[:, names.index("hand_r")] > .6
        def dist(p, c): d = p - c; d = d - (d @ ax)[:, None] * ax; return np.linalg.norm(d, axis=1) - r
        lo, hi = .0, .08
        for _ in range(18):
            m = (lo + hi) / 2; q = c - [0, m, 0]; d = lv[palm] - q; ok = np.abs(d @ ax) < .045; lo, hi = (lo, m) if dist(lv[palm][ok], q).min() > -tol * 1.6 else (m, hi)
        c = c - [0, hi + lift, 0]; A = {}
        for g in LONG:
            ang = [0., 0., 0.]; ids = [names.index(f"{g}_0{j}_r") for j in (1, 2, 3)]; m = lw[:, ids].sum(1) > .5; vv, ww = lv[m], lw[m]; far = [ww[:, ids[j:]].sum(1) > (.97, .8, .8)[j] for j in range(3)]
            for j, top in ((0, 82), (1, 104), (2, 62)):
                for x in np.arange(0, top + 1, 2.):
                    ang[j] = x; t = list(ang)
                    t.append(SP[g] * min(1, max(ang[0], 20) / 45))
                    if j == 0: t[1], t[2] = 20, 10
                    elif j == 1: t[2] = min(x * .45, 40)
                    p = s.skin(s.fingers({g: t}), vv, ww)
                    if dist(p[far[j]], c).min() < -tol: ang[j] = max(0, x - 2); break
            A[g] = (*(max(0, x - open_ * k) for x, k in zip(ang, (1, 1, .7))), SP[g] * min(1, max(ang[0], 20) / 45))
        # большой палец: своя короткая цепочка, чтобы перебрать весь диапазон за секунду
        names_t = [names.index(f"thumb_0{j}_r") for j in (1, 2, 3)]; m = np.where(lw[:, names_t].sum(1) > .5)[0]; m = m[::max(1, len(m) // 140)]; vv = lv[m]; ww = lw[m][:, names_t]; ww = ww / ww.sum(1, keepdims=True); out_ = ww[:, 0] < .35; tipm = ww[:, 2] > .6; T0, T1, T2, T3 = s.J["thumb"]; h_ = (vv - T2) @ s.nail; pad = tipm & (h_ < np.quantile(h_[tipm], .3)); nl = tipm & (h_ > np.quantile(h_[tipm], .7)); tm = [lw[:, [names.index(f"{g}_0{j}_r") for j in (1, 2, 3)]].sum(1) > .5 for g in ("index", "middle")]; T = cKDTree(np.concatenate([s.skin(s.fingers({g: A[g]}), lv[k], lw[k]) for g, k in zip(("index", "middle"), tm)])); rm = lambda q: np.stack([qrot(q, e) for e in np.eye(3)], 1)
        side = np.array([0, -.55, .85]) if along else np.array([0, -.90, -.40]); P_ = c + ax * (.074 if along else .010) + side / np.linalg.norm(side) * (r + (.001 if along else .0185)); mid = np.array([0, 0, 0, 18, 22.])
        def cost(x):
            q1, q2, q3 = (rm(q) for q in s._thumb(x)); R2 = q1 @ q2; R3 = R2 @ q3; a1 = T0 + q1 @ (T1 - T0); a2 = a1 + R2 @ (T2 - T1); e = a2 + R3 @ (T3 - T2); q = ((vv - T0) @ q1.T + T0) * ww[:, :1] + ((vv - T1) @ R2.T + a1) * ww[:, 1:2] + ((vv - T2) @ R3.T + a2) * ww[:, 2:]; d = dist(q, c); hit = T.query(q)[0]
            return np.linalg.norm(q[pad].mean(0) - P_) * 6 + (np.clip(-tol - d, 0, None) * out_).sum() * 12 + (np.clip(.0025 - hit, 0, None) * out_).sum() * 12 + np.clip(d[pad].mean() - d[nl].mean() + (.012 if along else .009), 0, None) * 14 + ((x - mid) ** 2 @ np.array([.5, .5, .6, .4, .3])) * 1.2e-5
        from scipy.optimize import differential_evolution
        b = differential_evolution(cost, [(-55, 55), (-70, 70), (-50, 50), (-5, 58), (-12, 75)], popsize=10, maxiter=60, tol=1e-3, seed=3, polish=True); A["thumb"] = tuple(b.x); print("  большой палец: ошибка", round(float(b.fun), 4), "вызовов", b.nfev); return A, c, ax
    def arm(s, A, R, wp, elbow, lim=24.):
        """Кисть с поворотом R (матрица) и запястьем в wp; предплечье уходит в elbow, но гнётся в запястье не больше lim. Плечо тянется к плечевому суставу за кадром. Возвращает (поза, сгиб)."""
        from kit.anim import mat2q; n = lambda x: x / np.linalg.norm(x); qh = mat2q(R); elbow = n(np.asarray(elbow, float)); back = R @ np.array([0, 0, 1.]); b0 = np.degrees(np.arccos(np.clip(back @ elbow, -1, 1)))
        if b0 > lim: elbow = n(back * np.sin(np.radians(b0 - lim)) / np.sin(np.radians(b0)) + elbow * np.sin(np.radians(lim)) / np.sin(np.radians(b0)))
        bend = np.degrees(np.arccos(np.clip(back @ elbow, -1, 1))); p = s.fingers(A); qf = qmul(qfrom(back, elbow), qh); f0 = qrot(qf, s.elbow); qf = qmul(qfrom(f0, elbow), qf); p["forearm_r"] = qf; p.move["forearm_r"] = wp - qrot(qf, -s.elbow) - s.rig.pos["forearm_r"]; p["hand_r"] = qmul(qinv(qf), qh)
        if "upper_r" in s.rig.names: E = wp + elbow * np.linalg.norm(s.elbow); d = n(np.array([.20, -.27, .10]) - E + elbow * .12); q = qmul(qfrom(elbow, d), qf); p["upper_r"] = qmul(qinv(qf), q)
        return p, bend
    def place(s, A, c, ax, at, thumb, wrist, elbow, side="r"):
        """Поставить кисть: середина хвата в at, рукоять к большому пальцу вдоль thumb, от костяшек к запястью wrist, от запястья к локтю elbow (оси камеры). Возвращает (поза правой кисти до зеркала, сгиб запястья, угол к рукояти). Левая: векторы отражаем, решаем правую, отражаем сетку."""
        m = np.array([-1., 1, 1]) if side == "l" else np.ones(3); at, thumb, wrist, elbow = (np.asarray(x, float) * m for x in (at, thumb, wrist, elbow)); n = lambda x: x / np.linalg.norm(x); thumb = n(thumb); wrist = n(wrist - (wrist @ thumb) * thumb); lz = n(np.array([0, 0, 1.]) - ax[2] * ax); L = np.stack([ax, lz, np.cross(ax, lz)], 1); R = np.stack([thumb, wrist, np.cross(thumb, wrist)], 1) @ L.T; p, bend = s.arm(A, R, at - R @ c, elbow); return p, bend, np.degrees(np.arccos(np.clip(thumb @ n(elbow), -1, 1)))
    def pinch(s, A, gap=.0011, back=.35):
        """Щепоть: лист между подушечкой большого пальца и боком указательного. A — сгибы остальных пальцев. Возвращает (углы, точка на листе в осях кисти, нормаль листа к большому пальцу)."""
        lv, lw = s.v[::7], s.w[::7]; names = s.rig.names; W = s.rig.fk(s.fingers(A)); J = {k: W[f"index_0{k}_r"] for k in (1, 2, 3)}; a = qrot(J[2][0], s.axis("index", 2)); a = a * np.sign(a @ [-1, 0, 0]); m = lw[:, [names.index("index_02_r"), names.index("index_03_r")]].sum(1) > .5; f = s.skin(s.fingers(A), lv[m], lw[m]); mid = J[3][1] * (1 - back) + J[2][1] * back; k = np.linalg.norm(f - mid - ((f - mid) @ a)[:, None] * a, axis=1) < .0045; Q = mid + a * ((f[k] - mid) @ a).max()
        nt = [names.index(f"thumb_0{j}_r") for j in (1, 2, 3)]; m = np.where(lw[:, nt].sum(1) > .5)[0]; m = m[::max(1, len(m) // 160)]; vv = lv[m]; ww = lw[m][:, nt]; ww = ww / ww.sum(1, keepdims=True); tipm = ww[:, 2] > .6; T0, T1, T2, T3 = s.J["thumb"]; h_ = (vv - T2) @ s.nail; pad = tipm & (h_ < np.quantile(h_[tipm], .22)); rm = lambda q: np.stack([qrot(q, e) for e in np.eye(3)], 1); P_ = Q + a * gap; oth = cKDTree(s.skin(s.fingers(A), lv[::3], lw[::3])[lw[::3][:, nt].sum(1) < .3])
        def cost(x):
            q1, q2, q3 = (rm(q) for q in s._thumb(x)); R2 = q1 @ q2; R3 = R2 @ q3; a1 = T0 + q1 @ (T1 - T0); a2 = a1 + R2 @ (T2 - T1); q = ((vv - T0) @ q1.T + T0) * ww[:, :1] + ((vv - T1) @ R2.T + a1) * ww[:, 1:2] + ((vv - T2) @ R3.T + a2) * ww[:, 2:]; d = (q - P_) @ a; c = q[pad].mean(0)
            return np.linalg.norm((c - P_) - ((c - P_) @ a) * a) * 4 + abs(d[tipm].min() + .0006) * 10 + np.clip(-.0006 - d[tipm], 0, None).sum() * 6 + (1 - (R3 @ s.nail) @ a) * .035 + np.clip(.003 - oth.query(q[tipm])[0], 0, None).sum() * 3 + ((x - [0, 0, 0, 14, 12.]) ** 2 @ np.array([.5, .5, .6, .4, .4])) * 1.2e-5
        from scipy.optimize import differential_evolution
        b = differential_evolution(cost, [(-55, 55), (-70, 70), (-50, 50), (-8, 58), (-15, 60)], popsize=10, maxiter=60, tol=1e-3, seed=3, polish=True); A = {**A, "thumb": tuple(b.x)}; print("  щепоть: ошибка", round(float(b.fun), 4), [round(float(x)) for x in b.x]); return A, P_, a
from kit.anim import qinv
CLAY = lambda: mat("clay", None, tint=(.42, .30, .25), rough=.62, noise=(700, .00008))
if __name__ == "__main__":
    reset(); bpy.context.scene.cycles.device = "GPU"; h = Hand(); print("кисть", len(h.v), "длина", round(-h.J["middle"][3][2], 3), "предплечье", round(float(np.linalg.norm(h.elbow)), 3)); [print(k, [q.round(3).tolist() for q in p]) for k, p in h.J.items()]
    cl = CLAY(); st = mat("steel", None, tint=(.12, .12, .13), rough=.4); pr = {"flashlight": (.0125, True, "l", (-.185, -.14, -.5), (.17, .07, .98), (-.95, -.3, .15), (-.8, -.52, .32)), "axe": (.0165, False, "r", (.275, -.205, -.5), (.42, .9, -.1), (.3, -.3, .9), (.34, -.4, .85))}; os.makedirs("out", exist_ok=True)
    o = mesh("rest", h.v, h.f); o.data.materials.append(cl); "rest" in sys.argv and view("out/h-rest.png", [o], ("0:89", "0:-89", "-90:5"), "day", (420, 560), 24, at=(0, 0, -.06), dist=.8, lens=80); o.hide_render = True
    for n, (r, al, sd, at, th, wr, el) in pr.items():
        if len(sys.argv) > 1 and n not in sys.argv[1:]: continue
        A, c, ax = h.grasp(r, al); p, b, k = h.place(A, c, ax, at, th, wr, el, sd); print(n, "сгиб запястья", round(b, 1), "предплечье к рукояти", round(k, 1), {g: [int(x) for x in a] for g, a in A.items()}); v = h.skin(p) * ([-1, 1, 1] if sd == "l" else [1, 1, 1]); o = mesh(n, v, h.f if sd == "r" else h.f[:, ::-1]); o.data.materials.append(cl); t = np.array(th, float); t /= np.linalg.norm(t); a = np.cross(t, (.3, .5, .7)); a /= np.linalg.norm(a); b_ = np.cross(t, a); w = np.arange(32) / 32 * 2 * np.pi; bar = rings("bar", [np.array(at) + t * z + (np.cos(w)[:, None] * a + np.sin(w)[:, None] * b_) * r for z in (-.16, -.05, .05, .13)]); bar.data.materials.append(st)
        view(f"out/h-{n}-eye.png", [o, bar], ("180:0",), "day", (640, 448), 32, at=(0, 0, -.6), dist=.6, lens=27.6); view(f"out/h-{n}.png", [o, bar], ("180:10", "235:15", "120:20", "0:10"), "day", (420, 420), 24, at=at, dist=.62, lens=80); o.hide_render = bar.hide_render = True
