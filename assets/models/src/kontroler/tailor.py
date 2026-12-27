"""Крой железнодорожника: шинель одной полосой от плеч до щиколоток, знак узкоколейки, старая фуражка, перчатки, сумка кондуктора."""
from wear import *
from people.rig import step
SLIT = -.055           # линия запаха спереди
def greatcoat(h, hem=.15, vox=.0125):
    """Туловище и рукава с припуском + прямой конус от груди до подола. Силуэт прямой, без шва на талии."""
    r = h.rig.pos; nk = r["neck_01"]
    def e(v, w): arm = sel(w, h, "upperarm_l", "upperarm_r"); low = sel(w, h, "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"); return .020 + arm * .004 + low * .006
    o, _ = inflate(h, e, name="kshell"); cut(o, (0, nk[1] + .075, nk[2]), (0, 1, .3), fill=True); cut(o, (0, 1.12, 0), (0, -1, 0), fill=True); ex = []
    for sd, x in (("l", 1), ("r", -1)):
        p = r[f"upperarm_{sd}"]; ex.append(rings("pad", [oval(p[0] - x * .016, p[1] + .008 + y, p[2] - .004, .055 * q, .066 * q, 24) for y, q in ((-.055, .5), (-.03, .9), (0, 1.), (.020, .85), (.031, .5))])); a, b = r[f"lowerarm_{sd}"], r[f"hand_{sd}"]; d = b - a; L = np.linalg.norm(d); d = d / L; e1 = np.cross(d, (0, 0, 1)); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1); t = np.arange(28) / 28 * 2 * np.pi; ex.append(rings("slv", [a + d * k * L + (np.cos(t)[:, None] * e1 + np.sin(t)[:, None] * e2) * q for k, q in ((-.05, .057), (.35, .060), (.75, .056), (1.12, .052))]))
    lo, hi = box(h, TORSO, 1.27, 1.33); c = (lo + hi) / 2; q = (hi - lo) / 2; R = []; th = np.arange(120) / 120 * 2 * np.pi; fr = np.clip((np.cos(th) - .55) / .3, 0, 1); bk_ = np.clip((-np.cos(th) - .75) / .2, 0, 1)
    for y in np.linspace(1.33, hem - .03, 22):
        k = np.clip((1.20 - y) / (1.20 - hem), 0, 1); top = np.clip((1.33 - y) / .10, 0, 1); g = oval(0, y, c[2] - .004 - .010 * k, q[0] * (.86 + .10 * top) + .012 + .070 * k, q[2] * (.86 + .12 * top) + .014 + .075 * k, 120, 2.3); u = g - g.mean(0); u /= np.linalg.norm(u, axis=1)[:, None]; w = .017 * k ** .75 * (np.sin(th * 6 + 1.) + .7 * np.sin(th * 9 + 2.4 + .8 * k) + .4 * np.sin(th * 15)) * (1 - .8 * fr); w -= .016 * k * np.exp(-((th - np.pi) / .10) ** 2); R.append(g + u * w[:, None])
    o = join("kcoat", o, rings("skirt", R), *ex); fixn(o); voxel(o, vox, 7); cut(o, (0, hem, 0), (0, -1, 0)); cut(o, (0, nk[1] + .030, nk[2]), (0, 1, .40))
    for sd in "lr": d = r[f"hand_{sd}"] - r[f"lowerarm_{sd}"]; d /= np.linalg.norm(d); cut_far(o, r[f"hand_{sd}"] + d * .012, d, .10)
    largest(o)
    for x, sg, y1 in ((SLIT, 1, .80), (0., -1, .74)):      # запах спереди и шлица сзади: разрез без зазора
        b = bmesh.new(); b.from_mesh(o.data); inn = lambda p: -p.y * sg > .02 and p.z < y1; g = [f for f in b.faces if all(inn(v.co) for v in f.verts) and abs(f.calc_center_median().x - x) < .05]; g += list({e for f in g for e in f.edges} | {v for f in g for v in f.verts}); bmesh.ops.bisect_plane(b, geom=g, plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=1e-4); ed = [e for e in b.edges if all(abs(v.co.x - x) < 2e-4 and inn(v.co) for v in e.verts)]; bmesh.ops.split_edges(b, edges=ed); b.to_mesh(o.data); b.free(); o.data.update(); log("разрез", x, len(ed))
    return o
def sides(o, x, sg):
    """Для вершин разреза: с какой стороны их грани (+1 левая, -1 правая)."""
    v = verts(o); f = tris(o); c = v[f].mean(1)[:, 0]; s = np.zeros(len(v)); n = np.zeros(len(v)); [(np.add.at(s, f[:, i], np.sign(c - x)), np.add.at(n, f[:, i], 1)) for i in range(3)]; return s / np.maximum(n, 1)
def wheel(c, n, up=(0, 1, 0), r=.016):
    """Знак узкоколейки: колесо, в нём ёлка, под ней рельс. Точка, нормаль, радиус."""
    n = np.asarray(n, float); n /= np.linalg.norm(n); a = np.cross(up, n); a /= np.linalg.norm(a); b = np.cross(n, a); X = lambda x, y, z=0.: np.asarray(c) + (a * x + b * y) * r + n * z; t = np.linspace(0, 2 * np.pi, 33); s = np.arange(8) / 8 * 2 * np.pi; o = []
    o.append(rings("w", [np.array([X(np.cos(q) * (1 + .16 * np.cos(k)), np.sin(q) * (1 + .16 * np.cos(k)), .0016 + r * .11 * np.sin(k)) for k in s]) for q in t], cap=False))
    for y0, y1, w in ((.62, .12, .30), (.30, -.24, .42), (-.04, -.58, .54)): P3 = [(0, y0), (w, y1), (-w, y1)]; o.append(rings("e", [np.array([X(x * k, (y - (y0 + 2 * y1) / 3) * k + (y0 + 2 * y1) / 3, z) for x, y in P3]) for k, z in ((1, 0), (1, .0014), (.6, .0024))]))
    o.append(rings("r", [np.array([X(x, y, z) for x, y in ((-.86, -.76), (.86, -.76), (.86, -.62), (-.86, -.62))]) for z in (0, .0018, .0022)])); return o
def oldcap(h):
    """Старая фуражка: тулья низкая, мягкая, просела набок; козырёк длинный, глаза под ним не найти."""
    band, crown, vis, bad = cap(h, name="kcap", tilt=.18, drop=.012); v = verts(crown); y0 = v[:, 1].min(); c = (v.min(0) + v.max(0)) / 2; hh = np.ptp(v[:, 1]); k = np.clip((v[:, 1] - y0) / .045, 0, 1); k = k * k * (3 - 2 * k); u = (v[:, 0] - c[0]) / .12; w = (v[:, 2] - c[2]) / .12; R2 = np.hypot(u, w); q = v.astype(np.float32)
    v[:, 1] = y0 + (v[:, 1] - y0) * .82; v[:, 0] -= (v[:, 0] - c[0]) * .10 * k; v[:, 2] -= (v[:, 2] - c[2]) * .08 * k
    sag = .020 * np.clip(-u + .2, 0, 1.2) ** 1.5 + .014 * np.clip(-w, 0, 1) ** 1.5; crease = np.exp(-(((u * .55 + w * .83) - .12 - .10 * np.sin(u * 3)) / .16) ** 2) * np.clip(1.25 - R2, 0, 1) * .026; dent = np.exp(-((u - .55) ** 2 + (w - .62) ** 2) / .07) * .016; edge = np.clip((R2 - .55) / .4, 0, 1)
    v[:, 1] -= k * (sag + crease + dent - edge * noise(q, 13, 6, 2) * .012); v[:, 0] -= k * edge * .010 * np.clip(-u, 0, 1); f = 1 + k * edge * noise(q, 10, 3, 2) * .13; v[:, 0] = c[0] + (v[:, 0] - c[0]) * f; v[:, 2] = c[2] + (v[:, 2] - c[2]) * f; setv(crown, v)      # просела вправо и назад, поперёк донышка залом, спереди вмятина от пальцев
    w = verts(vis); b0 = verts(band); fz = b0[:, 2].max(); far = np.clip((w[:, 2] - fz + .012) / .05, 0, 1.2); w[:, 2] += far * .016; w[:, 1] -= far * .013 + .004 * np.sin(w[:, 0] * 38 + 1) * far; setv(vis, w); p = verts(bad).mean(0); bpy.data.objects.remove(bad)
    z = noise(w.astype(np.float32), 45, 7, 4); wear = np.clip((far - .82) / .25 + z * .9, 0, 1) * (far > .5) + .25 * np.clip(noise(w.astype(np.float32), 120, 9, 3) * 2 - .3, 0, 1); attr(vis, "tint", 1 + wear[:, None] * np.array([13., 10.5, 8.])); return band, crown, vis, p
def scarf(h, hd):
    """Шея закрыта вязаным шарфом до самого подбородка: светлым остаётся только лицо."""
    v = verts(hd); b0, b1 = box(h, ("head",)); f = v[(v[:, 2] > b1[2] - .045) & (np.abs(v[:, 0]) < .03)]; cy, cz = f[:, 1][f[:, 1] > h.rig.pos["head"][1] - .06].min(), b1[2] - .03; k = np.clip((cy + .004 + (cz - v[:, 2]) * .34 - v[:, 1]) / .004, 0, 1); n = normals(v.astype(F), tris(hd)); setv(hd, v + n * (k * (.008 + .003 * noise(v.astype(np.float32), 18, 5, 2)))[:, None]); a = hd.data.attributes["tint"]; q = np.empty(len(v) * 4, np.float32); a.data.foreach_get("color", q); q = q.reshape(-1, 4)[:, :3]; a = np.arctan2(v[:, 0], v[:, 2]); knit = np.sin(a * 90 + np.sin(v[:, 1] * 900) * 1.2) * .5 + .5; attr(hd, "tint", q * (1 - k[:, None]) + k[:, None] * (np.array([.040, .038, .040]) * (.6 + .6 * knit)[:, None])); e = np.empty(len(v) * 4, np.float32); hd.data.attributes["relief"].data.foreach_get("color", e); attr(hd, "relief", e.reshape(-1, 4)[:, 0] * (1 - k) + k * knit * .0014)
def gloves(h, skin_uv=None):
    """Нитяные перчатки: кисть чуть полнее, ногти сглажены, три шва по тыльной стороне, пальцы на концах серые."""
    u, f, uv = h.part("body"); r = h.rig.pos; out = {}
    for sd in "lr":
        g = [f"hand_{sd}"] + [f"{a}_0{j}_{sd}" for a in FING for j in (1, 2, 3)]; low = h.rig.names.index(f"lowerarm_{sd}"); d = r[f"hand_{sd}"] - r[f"lowerarm_{sd}"]; d /= np.linalg.norm(d); o = mesh("kglove_" + sd, h.v[u], f); keep(o, sel(h.w[u], h, *g) + h.w[u][:, low] * ((h.v[u] - r[f"hand_{sd}"]) @ d > -.05) > .45); mod(o, "SUBSURF", levels=2); apply(o); mod(o, "SMOOTH", iterations=9, factor=.5); apply(o); v = verts(o); n = normals(v.astype(F), tris(o)); v = v + n * .0024; setv(o, v); pn, pf, pt = h.palm(sd); tip = np.array([h.tail[f"{a}_03_{sd}"] for a in FING]); dt = np.linalg.norm(v[:, None] - tip[None], axis=2).min(1); back = np.clip(-(n @ pn), 0, 1)
        seam = np.zeros(len(v)); hd = r[f"hand_{sd}"]
        for a in ("index", "middle", "ring"): k = r[f"{a}_01_{sd}"]; w = k - hd; L = np.linalg.norm(w); w /= L; q = (v - hd) @ w; dd = np.linalg.norm(v - hd - np.clip(q, .25 * L, .92 * L)[:, None] * w - ((v - hd) @ pn)[:, None] * pn, axis=1); seam += np.exp(-(dd / .0016) ** 2) * (back > .5)
        nz = noise(v.astype(np.float32), 60, 6, 3); dirt = np.clip(1 - dt / .040 + nz * .8, 0, 1) * .75 + np.clip(n @ pn, 0, 1) * .28 * np.clip(.6 + nz, 0, 1); attr(o, "tint", (1 - dirt[:, None] * np.array([.70, .72, .74])) * (1 + .12 * nz[:, None])); attr(o, "relief", seam * .0011 + noise(v.astype(np.float32), 210, 7, 2) * .00035); out[sd] = o
    return out
def ribbon(name, P_, O, N_, w, t):
    """Замкнутый ремешок: точки, наружу, поперёк."""
    R = [np.array([p + n * a * w / 2 + o * b for a, b in ((-1, 0), (-.92, t), (.92, t), (1, 0), (.9, -t * .4), (-.9, -t * .4))]) for p, o, n in zip(P_, O, N_)]; return rings(name, R + [R[0]], cap=False)
def slab(name, prof, z0, z1, th, m=7):
    """Гнутая кожа: профиль (x, y) вытянут вдоль z, толщина th наружу слева от хода."""
    p = np.asarray(prof, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; n = np.stack([d[:, 1], -d[:, 0]], 1); loop = np.r_[p, (p + n * th)[::-1]]; return rings(name, [np.c_[loop, np.full(len(loop), z)] for z in np.linspace(z0, z1, m)])
def bag(coat, W, R, leather, brass):
    """Сумка кондуктора на левом бедре, ремешок через правое плечо. Уже в росте 2,5 м. -> {имя: (объект, веса)}"""
    v = verts(coat); ix = R.names.index; arm = sum(W[:, ix(f"{b}_{s}")] for b in ("upperarm", "forearm", "delt", "sleeve") for s in "lr"); ok = arm < .35; A, B_ = np.array([-.115, 2.155, 0.]), np.array([.235, 1.50, 0.]); d = (B_ - A) / np.linalg.norm(B_ - A); n = np.array([d[1], -d[0], 0]); n = n * np.sign(n[1]); q = v[ok & (np.abs((v - A) @ n) < .014)]; c = q.mean(0); a = np.arctan2((q - c) @ d, q[:, 2] - c[2]); rr = np.hypot((q - c) @ d, q[:, 2] - c[2]); th = np.arange(96) / 96 * 2 * np.pi; from scipy.ndimage import gaussian_filter1d
    rad = gaussian_filter1d(np.array([np.percentile(rr[(k := np.abs((a - t + np.pi) % (2 * np.pi) - np.pi)) < max(.08, np.sort(k)[8])], 82) for t in th]), 1.6, mode="wrap") + .004; O = np.sin(th)[:, None] * d + np.cos(th)[:, None] * np.array([0, 0, 1.]); st = ribbon("kstrap", c + n * -((c - A) @ n) + O * rad[:, None], O, np.repeat(n[None], 96, 0), .034, .0038)
    hx = v[ok & (np.abs(v[:, 1] - 1.40) < .05) & (np.abs(v[:, 2]) < .08)][:, 0].max() + .006; C0 = np.array([hx, 1.38, .02]); H, D_, Z = .105, .082, .135       # полувысота, толщина, полудлина
    body_ = rings("kbag", [np.c_[C0[0] + D_ / 2 + (D_ / 2 - e) * sx, np.full(len(sx), C0[1] + y), C0[2] + (Z - e) * sz] for y, e in ((-H, .016), (-H + .010, .004), (-H * .4, -.004), (H * .6, 0), (H, .008)) for t in [np.arange(40) / 40 * 2 * np.pi] for sx, sz in [(np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .35, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .35)]]); x1 = C0[0] + D_; top = C0[1] + H
    flap = slab("kflap", [(C0[0] - .002, top - .03), (C0[0] - .002, top - .004), (C0[0] + .012, top + .006), (x1 - .014, top + .006), (x1 + .003, top - .006), (x1 + .008, top - .04), (x1 + .009, top - .09), (x1 + .007, top - .135)], C0[2] - Z - .004, C0[2] + Z + .004, .005); fv = verts(flap); k = np.clip((top - .09 - fv[:, 1]) / .045, 0, 1) * (fv[:, 0] > x1 - .01); fv[:, 1] += k * .030 * (np.abs(fv[:, 2] - C0[2]) / Z) ** 3; setv(flap, fv); tab = slab("ktab", [(x1 + .014, top - .10), (x1 + .013, top - .165)], C0[2] - .014, C0[2] + .014, .004, 3)
    lug = [slab("klug", [(C0[0] + D_ / 2, top - .02), (C0[0] + .010, top + .035), (C0[0] - .012, top + .085)], C0[2] + z - .016, C0[2] + z + .016, .0045, 3) for z in (-.085, .085)]; o = join("kbag", body_, flap, tab, *lug); mod(o, "SUBSURF", levels=2, subdivision_type="SIMPLE"); apply(o); mod(o, "SMOOTH", iterations=3); apply(o); bu = rings("kclasp", [np.array([[x1 + .016 + e, C0[1] + H - .135 + y * s, C0[2] + z * s] for y, z in ((-.016, -.020), (.016, -.020), (.016, .020), (-.016, .020))]) for e, s in ((0, 1), (.004, 1), (.006, .8))])
    R.bone("bag", "hips", np.array([C0[0] + .03, top + .05, C0[2]]))
    for x in (st, o): p = verts(x); m = normals(p.astype(F), tris(x)); z = noise(p.astype(np.float32), 24, 12, 4); attr(x, "tint", 1 + np.clip(z * 1.5 + .25 + .8 * np.clip(np.abs(p[:, 2] - C0[2]) / Z - .88, 0, .2) * 5 * (x is o), 0, 1)[:, None] * np.array([.95, .75, .55])); attr(x, "relief", noise(p.astype(np.float32), 70, 13, 3) * .0009); attr(x, "wet", np.zeros(len(p))); x.data.materials.append(leather)
    bu.data.materials.append(brass); W2 = np.pad(W, ((0, 0), (0, len(R.names) - W.shape[1]))); W2 = W2 * np.array([0. if n.split("_")[0] in ("upperarm", "forearm", "hand", "delt", "sleeve") else 1. for n in R.names]); W2 /= np.maximum(W2.sum(1, keepdims=True), 1e-6); t = cKDTree(v[ok]); Ws = W2[ok][t.query(verts(st), 24)[1]].mean(1); b1 = np.eye(len(R.names))[ix("bag")]; return {"strap": (st, Ws), "bag": (o, np.repeat(b1[None], len(o.data.vertices), 0)), "clasp": (bu, np.repeat(b1[None], len(bu.data.vertices), 0))}
