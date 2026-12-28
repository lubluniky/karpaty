"""Шестеро для экрана выбора: облик из who/<ключ>.py (assets/models/src/partner), тяжёлые сетки без упрощения, поза на лавке, складки тканью. Берёт их choose.py.
Игровые оси: метры, Y вверх, лицом в +Z. Ноль человека — пол под тазом."""
import os, sys, json, numpy as np, bpy
from scipy.spatial import cKDTree
from PIL import Image
from kit import bl; from kit.anim import *; from kit.sdf import step
from people import moves; from partner import hair, human, skin, src, sit, who as people
from partner.mesh import tris, vnormals
from partner.cloth import D, put, read, noise, ARMS, G as gs
TMP = "/tmp/f2f"; os.makedirs(TMP, exist_ok=True); lin = lambda c: np.clip(c, 0, 1) ** 2.2
KEY = {1: "stoker", 2: "ranger", 3: "medic", 4: "signal", 5: "attendant", 6: "traveller"}; EYE = {1: "grey", 2: "green", 3: "green", 4: "brown", 5: "grey", 6: "brownlight"}
# ---------- кости двигают точки ----------
def lbs(r, pose, v, W):
    X = r.fk(pose); v = np.asarray(v, float); out = np.zeros_like(v); t = np.maximum(sum(W.values()), 1e-9)
    for b, a in W.items():
        ix = np.where(a > 1e-4)[0]
        if not len(ix) or b not in X: continue
        q, p = X[b]; M = np.stack([qrot(q, e) for e in np.eye(3)], 1); out[ix] += (a[ix] / t[ix])[:, None] * ((v[ix] - r.pos[b]) @ M.T + p)
    return out
def near(h, v, m, k=24, soft=.012):
    ix = np.where(m)[0]; d, i = cKDTree(h.v[ix]).query(v, k=min(k, len(ix)), workers=8); w = 1 / (d + soft) ** 2; w /= w.sum(1)[:, None]; return {b: (a[ix][i] * w).sum(1) for b, a in h.W.items()}
def wear(h, part):
    """Тяжёлая вещь и её веса (как в build.py, только гладко и на всех точках)."""
    q = dict(np.load(f"{D}/{h.who}-{part}.npz")); v = q["v"].astype(float); R_ = h; K = R_.o["height"] / 1.75; arm = sum(R_.W[b] for b in ARMS); P = R_.rig.pos; one = np.ones(len(v))
    if part == "jacket":
        c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); k = q["k"]; W1, W2 = near(R_, v, arm > .35, 40, .03), near(R_, v, (arm < .25) & (R_.W["head"] < .2), 40, .03); al = np.clip((q["along"] + .03) / .10, 0, 1) * np.isin(k, (1, 6)) * ((np.abs(v[:, 0]) > .20 * K) | (k == 1)); al = np.where((k == 6) & (v[:, 1] < 1.0 * K) & (np.abs(v[:, 0]) < .30 * K), 0, al); W = {b: W1[b] * al + W2[b] * (1 - al) for b in R_.W}; col = np.clip(((v - c) @ ax) / .03, 0, 1) * (np.abs(v[:, 0]) < .12); tc = np.clip(((v - c) @ ax) / (.07 * K), 0, 1)
        for b in W: W[b] = W[b] * (1 - col)
        W["chest"] = W["chest"] + col * (1 - .45 * tc); W["neck"] = W["neck"] + col * .45 * tc; q_ = .50 + .35 * (1 - step(v[:, 1], v[:, 1].min() + .02, v[:, 1].min() + .14))
        for s in "lr": W["hips"] = W["hips"] + (1 - q_) * W[f"thigh_{s}"]; W[f"thigh_{s}"] = W[f"thigh_{s}"] * q_
        T = cKDTree(v[::3]); j = T.query(v, k=16, workers=8)[1]
        for _ in range(6): W = {b: a[::3][j].mean(1) if a.max() > 1e-4 else a for b, a in W.items()}
    elif part == "jeans": W = near(R_, v, (arm < .05) & (R_.v[:, 1] < 1.12 * K), 40, .02)
    elif part == "boots": W = near(R_, v, R_.v[:, 1] < .3 * K); W = {b: a if b.split("_")[0] in ("foot", "toe", "calf") else a * 0 for b, a in W.items()}
    else:
        w = {**h.o.get("weights", {}), **{x["name"]: x.get("weights") for x in h.o["extra"]}}.get(part); W = people.pick(w)(h, v) if isinstance(w, str) else {"head": one}
    q["W"] = {b: np.asarray(a, float) * one for b, a in W.items()}; return q
# ---------- материалы ----------
def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; K = t.links.new
    def new(kind, **a):
        x = t.nodes.new(kind)
        for i, v in a.items(): (x.inputs[i.replace("_", " ")].__setattr__("default_value", v) if i.replace("_", " ") in x.inputs else setattr(x, i, v))
        return x
    return m, b, K, new
def flesh(name, png, rough=None, hgt=None, box=None, tint=None):
    m, b, K, new = nodes(name); uv = new("ShaderNodeUVMap"); mp = new("ShaderNodeMapping")
    if box: mp.inputs["Location"].default_value = (-box[0] / (box[2] - box[0]), -box[1] / (box[3] - box[1]), 0); mp.inputs["Scale"].default_value = (1 / (box[2] - box[0]), 1 / (box[3] - box[1]), 1)
    K(uv.outputs[0], mp.inputs[0])
    def T(f, cs="sRGB"): t = new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f, check_existing=True); t.image.colorspace_settings.name = cs; K(mp.outputs[0], t.inputs[0]); return t
    c = T(png).outputs[0]
    if tint: x = new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); x.inputs[0].default_value = 1; K(c, x.inputs[6]); x.inputs[7].default_value = (*tint, 1); c = x.outputs[2]
    K(c, b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .55; b.inputs["Subsurface Weight"].default_value = .22; b.inputs["Subsurface Radius"].default_value = (.008, .003, .0015); b.inputs["Subsurface Scale"].default_value = 1.; b.inputs["Specular IOR Level"].default_value = .42
    if rough: K(T(rough, "Non-Color").outputs[0], b.inputs["Roughness"])
    if hgt: q = new("ShaderNodeBump", Strength=1., Distance=.0003); K(T(hgt, "Non-Color").outputs[0], q.inputs["Height"]); K(q.outputs[0], b.inputs["Normal"])
    return m
def card(name, png, col=None, rough=.45):
    """Прозрачные карточки: волосы, ресницы."""
    m, b, K, new = nodes(name); t = new("ShaderNodeTexImage"); t.image = bpy.data.images.load(png, check_existing=True); K(t.outputs[1], b.inputs["Alpha"]); b.inputs["Roughness"].default_value = rough
    if col is None: K(t.outputs[0], b.inputs["Base Color"])
    else:
        g = new("ShaderNodeRGBToBW"); K(t.outputs[0], g.inputs[0]); mr = new("ShaderNodeMapRange"); [setattr(mr.inputs[i], "default_value", v) for i, v in ((1, .02), (2, .5), (3, .55), (4, 1.7))]; K(g.outputs[0], mr.inputs[0]); x = new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); x.inputs[0].default_value = 1; x.inputs[6].default_value = (*col, 1); K(mr.outputs[0], x.inputs[7]); K(x.outputs[2], b.inputs["Base Color"])
    return m
def flat(name, col, rough=.5, metal=0., coat=0., bump=0., scale=60.):
    m, b, K, new = nodes(name); b.inputs["Metallic"].default_value = metal; b.inputs["Coat Weight"].default_value = coat; tc = new("ShaderNodeTexCoord"); n = new("ShaderNodeTexNoise", Scale=scale, Detail=6.); K(tc.outputs["Object"], n.inputs["Vector"]); r = new("ShaderNodeValToRGB"); e = r.color_ramp.elements; c = np.array(col); e[0].position, e[1].position = .3, .7; e[0].color = (*(c * .55), 1); e[1].color = (*np.clip(c * 1.15, 0, 1), 1); K(n.outputs[0], r.inputs[0]); K(r.outputs[0], b.inputs["Base Color"]); mr = new("ShaderNodeMapRange"); [setattr(mr.inputs[i], "default_value", v) for i, v in ((1, .3), (2, .7), (3, min(1, rough * 1.5)), (4, rough * .8))]; K(n.outputs[0], mr.inputs[0]); K(mr.outputs[0], b.inputs["Roughness"])
    if bump: q = new("ShaderNodeBump", Strength=bump, Distance=.002); K(n.outputs[0], q.inputs["Height"]); K(q.outputs[0], b.inputs["Normal"])
    return m
# ---------- в сцену ----------
def mesh(col, name, v, f, mt, at=(0, 0, 0), p0=None, s=None, uv=None, fuv=None, sub=0):
    o = put(name, np.asarray(v) + at, f); me = o.data; me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.materials.append(mt); [c.objects.unlink(o) for c in o.users_collection]; col.objects.link(o)
    if p0 is not None: me.attributes.new("p0", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.asarray(p0, np.float32).ravel())
    me.attributes.new("s", "FLOAT", "POINT").data.foreach_set("value", np.asarray(np.full(len(v), .05) if s is None else s, np.float32))
    if uv is not None: l = me.uv_layers.new(name="uv"); l.data.foreach_set("uv", np.array([uv[i] for q in fuv for i in q], np.float32).ravel())
    if sub: x = o.modifiers.new("s", "SUBSURF"); x.levels = x.render_levels = sub
    return o
# ---------- позы: (спит, проснулся). r — скелет базового тела ----------
def curl(r, p, s, a=40, b=45):
    f0 = r.pos[f"fingers_{s}"] - r.pos[f"hand_{s}"]; f0 = f0 / np.linalg.norm(f0); x = 1 if s == "l" else -1; n0 = np.array([-x * .82, -.35, .10]); n0 -= (n0 @ f0) * f0; ax = np.cross(f0, n0); ax /= np.linalg.norm(ax); p[f"fingers_{s}"] = qaxis(ax, a); p[f"grip_{s}"] = qaxis(ax, b); return p
def cup(r, p, c, wide=.050, a=30, b=35, tilt=.25, back=.095, el=.8):
    """Обе кисти держат вещь в точке c, ладони друг к другу."""
    k = r.k; c = np.asarray(c, float)
    for s, x in (("l", 1), ("r", -1)): moves.palm(r, p, s, (c + [x * (wide + .022), -.020, -back]) * k, (-x * .22, .10, 1), (-x, tilt, 0), (x * el, -.5, -.5)); curl(r, p, s, a, b)
    return p
def one(r, p, s, c, a=55, b=60, dirn=(.35, .75, .55), nrm=(.35, .1, -1), pole=(.7, -1, -.1)):
    x = 1 if s == "l" else -1; k = r.k; d = np.array(dirn, float) * [-x, 1, 1]; d /= np.linalg.norm(d); moves.palm(r, p, s, (np.asarray(c, float) - d * .10) * k, d, np.array(nrm) * [-x, 1, 1], np.array(pole) * [x, 1, 1]); return curl(r, p, s, a, b)
def rest(r, p, s, at, dirn=(-.4, -.15, .9), out=.9):
    """Кисть лежит на бедре."""
    x = 1 if s == "l" else -1; k = r.k; moves.palm(r, p, s, np.array([x * at[0], at[1], at[2]]) * k, (dirn[0] * x, dirn[1], dirn[2]), (0, -1, -.1), (x * out, -.3, -.5)); return curl(r, p, s, 14, 16)
def base(r, slump, lean, twist=0., back=0., l=(.13, .40), rr=(-.12, .34), yl=12, yr=-7):
    p = sit.seated(r, slump, lean); p.add("hips", -back, 0, 0).add("spine", 0, twist * .4, 0).add("chest", 0, twist * .6, 0); return sit.feet(r, p, l, rr, yl, yr)
def poses(i, r):
    L = lambda p, d, neck=.45, up=(0, 1, 0): moves.look(r, p, d, neck=neck, up=up)
    if i == 2:      # Назар: вытянулся, капюшон на груди; просыпается вполоборота, манок у груди
        a = base(r, .5, -.1, 6, 7, (.15, .52), (-.14, .47), 16, -14); rest(r, a, "l", (.05, .60, .20), (-.85, -.1, .4)); rest(r, a, "r", (.07, .635, .19), (-.85, -.1, .4)); L(a, (-.16, -.62, 1), up=(-.06, 1, 0))
        b = base(r, .2, -.1, -8, 3, (.15, .52), (-.14, .47), 16, -14); rest(r, b, "r", (.12, .665, .22)); one(r, b, "l", (.02, .86, .27)); L(b, (.20, .02, 1), up=(.05, 1, 0)); return a, b, ("call", (.02, .875, .275))
    if i == 5:      # Орися: прямая, руки на коленях; ключ поднят на кольце
        a = base(r, -.35, 0, 0, -4, (.085, .33), (-.085, .33), 4, -4); rest(r, a, "l", (.085, .585, .27), (-.35, -.1, .95)); rest(r, a, "r", (.085, .585, .27), (-.35, -.1, .95)); L(a, (.03, -.36, 1), .3)
        b = base(r, -.35, 0, 0, -4, (.085, .33), (-.085, .33), 4, -4); rest(r, b, "l", (.085, .585, .27), (-.35, -.1, .95)); one(r, b, "r", (-.075, .80, .30)); L(b, (.0, .03, 1), .3); return a, b, ("key", (-.070, .80, .315))
    if i == 1:      # Остап: сгорбился, локти на коленях, голова висит; греется о грелку
        a = base(r, 2.1, .15, 0, -9, (.19, .36), (-.19, .33), 20, -22); cup(r, a, (0, .58, .43), .012, 25, 25); L(a, (.06, -.95, 1), .55, (.12, 1, 0))
        b = base(r, 1.8, .1, 0, -6, (.19, .36), (-.19, .33), 20, -22); cup(r, b, (0, .66, .42), .052); L(b, (-.02, .04, 1), .5, (.06, 1, 0)); return a, b, ("warmer", (0, .665, .435))
    if i == 3:      # Марта: голова упала к плечу, руки в сумке; бинт
        a = base(r, .7, .75, 4, 3, (.06, .42), (-.13, .30), -2, -12); rest(r, a, "l", (.03, .62, .22), (-.9, -.1, .35)); rest(r, a, "r", (.05, .65, .215), (-.9, -.1, .35)); L(a, (.18, -.50, 1), .5, (.45, 1, 0))
        b = base(r, .3, .1, 0, 0, (.06, .42), (-.13, .30), -2, -12); cup(r, b, (.01, .73, .32), .034, 38, 40); L(b, (.03, .03, 1), .4, (-.06, 1, 0)); return a, b, ("gauze", (.01, .735, .335))
    if i == 4:      # Левко: развалился, затылок к стеклу, кепка на глазах; динамо
        a = base(r, .25, -.25, -5, 13, (.21, .56), (-.19, .50), 26, -24); rest(r, a, "l", (.13, .60, .20), (-.55, -.15, .85)); rest(r, a, "r", (.15, .59, .22), (-.3, -.15, .9)); L(a, (-.22, .10, 1), .5, (-.22, 1, 0))
        b = base(r, .9, .1, 5, -3, (.21, .48), (-.19, .44), 26, -24); rest(r, b, "l", (.14, .665, .25), (-.35, -.15, .9)); one(r, b, "r", (-.03, .77, .34)); L(b, (.0, .05, 1), .4, (-.10, 1, 0)); return a, b, ("dynamo", (-.028, .785, .355))
    if i == 6:      # Ярина: привалилась к стойке, голова набок; секундомер
        a = base(r, .8, 1.25, -8, 3, (.04, .36), (-.17, .36), -10, -16); rest(r, a, "l", (.10, .60, .22), (-.6, -.15, .7)); rest(r, a, "r", (.03, .63, .20), (-.9, -.1, .35)); L(a, (.30, -.38, 1), .5, (.62, 1, 0))
        b = base(r, .5, .5, -4, 1, (.04, .36), (-.17, .36), -10, -16); rest(r, b, "r", (.09, .60, .24), (-.6, -.15, .7)); one(r, b, "l", (.045, .80, .31)); L(b, (-.04, .02, 1), .4, (.20, 1, 0)); return a, b, ("watch", (.045, .815, .325))
# ---------- окрас: краски looks по точкам покоя ----------
def ring(f, n):
    """Среднее по соседям: разреженная матрица."""
    from scipy.sparse import coo_matrix; e = np.r_[f[:, :2], f[:, 1:], f[:, [2, 0]]]; A = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)).tocsr(); A = A + A.T; d = np.asarray(A.sum(1)).ravel(); from scipy.sparse import diags; return diags(1 / np.maximum(d, 1)) @ A
def hollow(v, f):
    """Впадины больше нуля, горбы меньше: насколько точка ниже сглаженной поверхности."""
    A = ring(f, len(v)); w = v
    for _ in range(9): w = A @ w
    return np.clip(((w - v) * vnormals(v, f)).sum(1) * 55, -.4, .4)
def dye(h, i, part, q, v):
    """Цвет sRGB, шероховатость и рельеф вещи. Молнию прячем под планку."""
    p0, s, al, k, e = (q[n].copy() for n in ("p0", "s", "along", "k", "edge")); cav = hollow(v, q["f"]); K = h.o["height"] / 1.75; look = h.o["look"]
    if part == "jacket" and h.o["jacket"].get("close") == "zip": z = (np.abs(p0[:, 0]) < .019) & (p0[:, 2] > 0) & np.isin(k, (0, 5, 2)); p0[z, 0] = np.where(p0[z, 0] < 0, -.030, .030); s[z] = np.maximum(s[z], .03); k[k == 5] = 0
    if part in h.o["paint"]: return people.pick(h.o["paint"][part])(p0, s, al, k, e, cav, h)
    if part == "boots": a, b = noise(p0, 40, 21, 3), noise(p0, 300, 22, 2); c = np.array(look["boot"]) * (1 + .16 * a + .07 * b)[:, None]; w = np.clip(-cav * 5 * (.5 + 1.2 * noise(p0, 90, 23, 2)), 0, 1)[:, None]; c = c * (1 - .4 * w) + .4 * w * np.array([.40, .32, .24]); sole = k == 15; c[sole] = .13; wet = step(-p0[:, 1], -.07, .0); return c, np.where(sole, .8, .52 + .12 * a - .25 * wet), .1 * b
    if part == "hat": a, b = noise(p0, 35, 31, 3), noise(p0, 520, 32, 2); return np.array(look["knit"]) * (1 + .10 * a + .16 * b)[:, None] * (1 - 1.3 * np.clip(cav, 0, .4))[:, None], np.full(len(p0), .96), .22 * b
    raise KeyError(part)
FEEL = {"wool": (.9, .5, 700., .5), "canvas": (.86, .05, 420., .8), "quilt": (.88, .15, 800., .5), "nylon": (.52, .0, 1200., .25), "suit": (.92, .35, 900., .4), "cotton": (.90, .12, 800., .5), "hide": (.55, .0, 300., .5), "fur": (.97, .6, 420., 2.2), "knit": (.96, .5, 330., 1.6)}
def painted(name, feel, mute=.35, dim=.80):
    """Ткань: цвет и блеск в точках (col, rgh), нитка и замятость рельефом. У каждой ткани свой ворс и своя нитка."""
    ro, sheen, weave, deep = FEEL[feel]; m, b, K, new = nodes(name); a = new("ShaderNodeAttribute", attribute_name="p0"); c = new("ShaderNodeAttribute", attribute_name="col"); r = new("ShaderNodeAttribute", attribute_name="rgh"); hs = new("ShaderNodeHueSaturation", Saturation=1 - mute, Value=dim); K(c.outputs["Color"], hs.inputs["Color"]); n0 = new("ShaderNodeTexNoise", Scale=weave * .33, Detail=3.); K(a.outputs["Vector"], n0.inputs["Vector"]); mr = new("ShaderNodeMapRange"); [setattr(mr.inputs[i], "default_value", v) for i, v in ((1, .3), (2, .7), (3, .74), (4, 1.22))]; K(n0.outputs[0], mr.inputs[0]); mx = new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mx.inputs[0].default_value = 1; K(hs.outputs[0], mx.inputs[6]); K(mr.outputs[0], mx.inputs[7]); K(mx.outputs[2], b.inputs["Base Color"])
    mu = new("ShaderNodeMath", operation="MULTIPLY"); mu.inputs[1].default_value = ro / .9; K(r.outputs["Fac"], mu.inputs[0]); K(mu.outputs[0], b.inputs["Roughness"]); b.inputs["Sheen Weight"].default_value = sheen * .35; b.inputs["Sheen Roughness"].default_value = .5; b.inputs["Specular IOR Level"].default_value = .3
    n1 = new("ShaderNodeTexNoise", Scale=26., Detail=5., Roughness=.6, Distortion=1.); n2 = new("ShaderNodeTexNoise", Scale=weave, Detail=1.); K(a.outputs["Vector"], n1.inputs["Vector"]); K(a.outputs["Vector"], n2.inputs["Vector"]); b1 = new("ShaderNodeBump", Strength=.35, Distance=.005); K(n1.outputs[0], b1.inputs["Height"]); b2 = new("ShaderNodeBump", Strength=.45, Distance=.0008 * deep); K(n2.outputs[0], b2.inputs["Height"]); K(b1.outputs[0], b2.inputs["Normal"]); K(b2.outputs[0], b.inputs["Normal"]); return m
# ---------- складки ----------
def drape(rest, posed, f, pin, body, n=15000, frames=20, bend=.6, stiff=16., gap=.006, grav=.8, tag=""):
    """Ткань помнит длину в покое, а на согнутом локте и колене ей тесно: она сама собирается в складки. Считаем на редкой сетке, сдвиг переносим на густую."""
    if os.environ.get("NOSIM"): return posed
    import time; t0 = time.time(); o = put("dr.d", rest, f); m = o.modifiers.new("d", "DECIMATE"); m.ratio = min(1, n / len(f)); bpy.context.view_layer.update(); rc, fc = read(o); bpy.data.objects.remove(o); T = cKDTree(rest); d, j = T.query(rc, k=3); w = 1 / (d + 1e-5); w /= w.sum(1)[:, None]; pc = (posed[j] * w[..., None]).sum(1); pn = (pin[j] * w).sum(1)
    s = bpy.context.scene; s.frame_start, s.frame_end = 1, frames; o = put("dr", pc, fc); o.shape_key_add(name="Basis"); k = o.shape_key_add(name="rest"); q3 = np.stack([rc[:, 0], -rc[:, 2], rc[:, 1]], 1).astype(np.float32); k.data.foreach_set("co", q3.ravel()); k.value = 0; md = o.modifiers.new("cl", "CLOTH"); q = md.settings; q.quality = 5; q.mass = .3; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .5; q.bending_stiffness = bend; q.tension_damping = q.compression_damping = q.shear_damping = 10; q.air_damping = 4; q.effector_weights.gravity = grav; q.rest_shape_key = k
    g = o.vertex_groups.new(name="pin")
    for lv in np.unique(np.round(pn, 1)):
        if lv > .04: g.add([int(i) for i in np.where(np.abs(pn - lv) < .0501)[0]], float(min(lv, 1)), "REPLACE")
    q.vertex_group_mass = "pin"; q.pin_stiffness = 1.; c = md.collision_settings; c.use_collision = True; c.collision_quality = 2; c.distance_min = gap; c.use_self_collision = False; md.point_cache.frame_end = frames; B = put("dr.b", *body); B.modifiers.new("c", "COLLISION"); B.collision.thickness_outer = gap; B.collision.cloth_friction = 12
    for i in range(1, frames + 1): s.frame_set(i)
    out = read(o, False); bpy.data.objects.remove(o); bpy.data.objects.remove(B); s.frame_set(1); dv = out - pc; ln = np.linalg.norm(dv, axis=1); bad = ~np.isfinite(ln); dv[bad] = 0; ln[bad] = 0; dv *= np.minimum(1, .07 / np.maximum(ln, 1e-6))[:, None]; d, j = cKDTree(rc).query(rest, k=5, workers=8); w = 1 / (d + .002) ** 2; w /= w.sum(1)[:, None]; bl.log("складки", tag, len(rc), "точек, сдвиг мм", round(float(np.median(ln)) * 1e3, 1), round(float(np.percentile(ln, 98)) * 1e3, 1), round(time.time() - t0), "с"); dv = (dv[j] * w[..., None]).sum(1); low = dv; A = ring(f, len(rest))
    for _ in range(60): low = A @ low      # общее раздувание убираем, сами складки оставляем
    nn = vnormals(posed, f); return posed + dv - .7 * np.clip((low * nn).sum(1), 0, None)[:, None] * nn
def over(v, f, u, g, gap=.007):
    """Верхняя вещь v поверх нижней (u, g): что ушло под неё, выносим наружу и сглаживаем."""
    d, j = cKDTree(u).query(v); n = vnormals(u, g)[j]; h = ((v - u[j]) * n).sum(1); q = np.where(d < .05, np.clip(gap - h, 0, .05), 0)[:, None] * n; A = ring(f, len(v))
    for _ in range(12): q = np.where(np.linalg.norm(A @ q, axis=1)[:, None] > np.linalg.norm(q, axis=1)[:, None], A @ q, q)
    return v + q
def hang(v, v0, neck, u, g, own, gap=.010):
    """Висящий конец шарфа поверх куртки: каждый ряд едет вперёд целиком, на сколько куртка выступает перед ним. Поточечный сдвиг мял вязку."""
    low = step(neck - v0[:, 1], .08, .14); m = np.where(low > 0)[0]; ax = np.array([0, 0, 1.]); f_ = own & (vnormals(u, g) @ ax > .2); u = u[f_]; near_ = cKDTree(u[:, :2]).query_ball_point(v[m][:, :2], .012); s = u[:, 2]; t = v[m][:, 2]
    need = np.array([max([x for x in s[a] - t_ if x < .09], default=-gap) + gap for a, t_ in zip(near_, t)]).clip(0, None)
    y = v0[m, 1]; Y = np.linspace(y.min(), y.max(), 40); R = np.array([np.percentile(need[np.abs(y - c) < .015], 96) if (np.abs(y - c) < .015).any() else 0. for c in Y])
    for _ in range(6): R = np.maximum(R, np.convolve(np.pad(R, 1, "edge"), [.25, .5, .25], "valid"))
    print("шарф вперёд, мм", (R[::8] * 1000).round(), flush=True); q = v.copy(); q[m] += (np.interp(y, Y, R) * low[m])[:, None] * ax; return q
# ---------- человек ----------
CLOTH = {1: "quilt", 2: "canvas", 3: "wool", 4: "cotton", 5: "suit", 6: "nylon"}; MUTE = {1: .30, 2: .25, 3: .38, 4: .30, 5: .30, 6: .35}
def missing(i): o = people.load(KEY[i]); return [p for p in [n for n in ("jacket", "hood", "hat", "jeans", "boots") if o["parts"].get(n)] + [x["name"] for x in o["extra"]] if not os.path.exists(f"{D}/{KEY[i]}-{p}.npz")]
def soften(i):
    """Проснулись, а не злятся: брови не давят, веки тяжёлые, рот отпущен. Возвращает поправки к описанию человека."""
    o = people.load(KEY[i]); u = dict(o["units"]); f = dict(o["face"])
    if i in (1, 3, 4, 5):
        for n in list(u):
            if n.startswith(("browDown", "mouthPress", "mouthFrown", "eyeSquint", "noseSneer")): u[n] *= .25
        for s_ in ("Left", "Right"): u["eyeBlink" + s_] = max(u.get("eyeBlink" + s_, 0), .12)
    if i == 3: u.update(browDownLeft=0., browDownRight=0., browInnerUp=.72, browOuterUpLeft=.10, browOuterUpRight=.06, mouthSmileLeft=.15, mouthSmileRight=.12, eyeBlinkLeft=.20, eyeBlinkRight=.23, eyeWideLeft=0., mouthPressLeft=0., mouthPressRight=0., jawOpen=.03); f.update({"eyebrows/eyebrows-trans-down": 0., "eyebrows/eyebrows-angle-up": .50, "eyebrows/eyebrows-trans-up": .18})
    r = dict(units=u, face={n: v for n, v in f.items() if v})
    return r
def build(i, at, new, item):
    """Два набора сеток: <i>s спит, <i>a проснулся. Возвращает точки лица и вещи."""
    key = KEY[i]; h = human.make(key, soften(i)); r = h.rig; k = r.k; K = h.o["height"] / 1.75; P = r.pos; a, b, (kind, c) = poses(i, r); org = np.array(at, float); fit = lambda v: np.asarray(v) + org; pts = {}
    import hashlib; f = f"{os.environ.get('FRAME', TMP)}/skin-{key}-" + hashlib.md5(repr(sorted((q, repr(h.o[q])) for q in ("face", "units", "skin", "age", "lines", "beard", "brow", "height", "weight", "muscle", "cut"))).encode()).hexdigest()[:8]
    if not os.path.exists(f + "-h.png"): col, rg, H = skin.paint(h, 2048, (.5, .3, 1., .8)); Image.fromarray((np.clip(col, 0, 1) * 255 + .5).astype(np.uint8)).save(f + ".png"); Image.fromarray((np.clip(rg, 0, 1) * 255).astype(np.uint8)).save(f + "-r.png"); Image.fromarray((np.clip(H / .6 + .5, 0, 1) * 65535).astype(np.uint16)).save(f + "-h.png")
    bl.log("кожа")
    M_ = {"face": flesh(f"sk{i}", f + ".png", f + "-r.png", f + "-h.png", (.5, .3, 1., .8)), "hand": flesh(f"hd{i}", skin.tex("mh/skins/" + h.o["skin"]), tint=(.72, .60, .55))}; feel = {"jeans": {1: "wool", 2: "canvas", 3: "suit", 4: "suit", 5: "knit", 6: "wool"}[i], "skirt": "suit", "boots": "hide", "hat": "knit", "jacket": CLOTH[i], "hood": CLOTH[i], "fleece": "fur", "bag": "canvas", "kerchief": "cotton", "scarf": "knit", "wire": "hide", "mitt": "canvas"}
    parts = sorted([n for n in ("jeans", "boots", "jacket", "hood", "hat") if h.o["parts"].get(n)] + [x["name"] for x in h.o["extra"]], key=lambda n: n != "skirt"); Q = {n: wear(h, n) for n in parts}
    if i == 2:      # ворот ниже подбородка: сидя он закрывал рот
        q = Q["jacket"]; up = np.clip((q["v"] - P["neck"]) @ np.array([0, .955, .30]), 0, None) * (q["k"] == 2); q["v"] = q["v"] - (up * .42)[:, None] * [0, .955, .30]
    for n in parts: q = Q[n]; cc, rr, hh = dye(h, i, n, q, q["v"].astype(float)); q["col"], q["rgh"] = lin(cc), rr; M_[n] = painted(f"{n}{i}", feel[n], MUTE[i] if n != "kerchief" else .45, .80 if n not in ("fleece", "scarf") else .55); bl.log("окрас", n, len(q["v"]))
    pic, alp, *_ = people.pick(h.o["picture"])(512, np.array(h.o["look"]["hair"]) * (.80 if i == 1 else 1.25)); Image.fromarray((np.dstack([np.clip(pic, 0, 1), alp]) * 255).astype(np.uint8)).save(f + "-hair.png"); hv_, hf_, hu_, _, hw_ = people.pick(h.o["hair"])(h); hw_ = hw_ if isinstance(hw_, dict) else hair.weights(h, hv_); hw_ = {b_: np.asarray(x, float) * np.ones(len(hv_)) for b_, x in hw_.items()}; M_["hair"] = card(f"hr{i}", f + "-hair.png", rough=.5)
    W = {q: x.copy() for q, x in h.W.items()}; W["head"] = W["head"] + W.pop("jaw") + W.pop("lid_l") + W.pop("lid_r"); arm = sum(h.W[q] for q in ARMS); ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); lowc = (h.v - P["neck"]) @ ax; cut = h.o["cut"]; e0 = (h.eye["l"][0] + h.eye["r"][0]) / 2; Lb = np.full(len(h.v), -9.) if cut is None else people.pick(cut)(h, h.v) if isinstance(cut, str) else h.v[:, 1] - (e0[1] + cut[0] + (h.v[:, 2] - e0[2]) * cut[1])
    ff = [j for j, q in enumerate(h.faces) if lowc[list(q)].min() > -.050 and arm[list(q)].max() < .3 and Lb[list(q)].min() < .020]; hw = {s_: sum(h.W[f"{x}_{s_}"] for x in ("hand", "fingers", "grip", "thumb")) for s_ in "lr"}; hf = [j for j, q in enumerate(h.faces) if any(f"hand_{s_}" not in h.o["hide"] and hw[s_][list(q)].min() > .5 for s_ in "lr")]; bt = tris(h.faces)
    for st, pose in (("s", a), ("a", b)):
        cl_ = new(f"{i}{st}"); cl = lambda n, v, fc, mt, **kw: mesh(cl_, f"{i}{st}.{n}", fit(v), fc, mt, **kw); hv = h.v + (h.dblink["l"] + h.dblink["r"] if st == "s" else 0); bd = lbs(r, pose, hv, W); cl("face", bd, [h.faces[j] for j in ff], M_["face"], uv=h.uv, fuv=[h.fuv[j] for j in ff], sub=2); cl("hands", bd, [h.faces[j] for j in hf], M_["hand"], uv=h.uv, fuv=[h.fuv[j] for j in hf], sub=2)
        for n, pth, mt in (("eyes", "mh/eyes/high-poly/high-poly", card(f"ey{i}", f"{src.D}/mh/eyes/materials/{EYE[i]}_eye.png", None, .05)), ("lash", "mh/eyelashes/eyelashes02/eyelashes02", card(f"la{i}", skin.tex("mh/eyelashes/eyelashes02")))):
            if st == "s": continue
            v, F, T, FT, w = human.mhclo(h, pth + ".mhclo"); cl(n, lbs(r, pose, v, {"head": np.ones(len(v))}), F, mt, uv=T, fuv=FT)
        cl("hair", lbs(r, pose, hv_, hw_), hf_, M_["hair"], uv=np.c_[hu_[:, 0], 1 - np.asarray(hu_)[:, 1]], fuv=hf_); cage = (bd, bt)
        for n in parts:
            q = Q[n]; v0 = q["v"].astype(float); v = lbs(r, pose, v0, q["W"])
            if n == "jeans" and "skirt" not in Q: y = v0[:, 1] / K; v = drape(v0, v, q["f"], np.clip(np.maximum(step(y, .84, .90), step(-y, -.13, -.09)), .0, 1), cage, 13000, bend=.5, tag=f"{i}{st} брюки")
            if n == "skirt":
                y = v0[:, 1] / K; w = q["W"]; c_ = .86 * step(-y, -.50, -.44); w = {"hips": w["hips"], **{f"{b_}_{s_}": (w[f"thigh_{s_}"] + w[f"calf_{s_}"]) * f_ for s_ in "lr" for b_, f_ in (("thigh", 1 - c_), ("calf", c_))}}; v = lbs(r, pose, v0, w); A = ring(q["f"], len(v)); free = step(-y, -.84, -.74)[:, None]
                for _ in range(40): v = v + free * .5 * (A @ v - v)
                an = np.arctan2(v0[:, 0], v0[:, 2]); wv = np.sin(an * 13 + 2.2 * np.sin(an * 3 + 1) + 1.5 * y) + .5 * np.sin(an * 29 + 4 * y); v = v + vnormals(v, q["f"]) * (.0045 * wv * step(-y, -.80, -.45))[:, None]; under = (v, q["f"])      # сукно тяжёлое: складки сами, без расчёта ткани, он рвал её между коленями
            if n == "jacket": pin = np.where(q["k"] == 2, .9, 0) + np.where((q["k"] != 2) & (q["k"] == 1) & (q["edge"] < .045), 1, 0); pin = np.clip(np.maximum(pin, .7 * step(v0[:, 1], P["upperarm_l"][1] - .02, P["upperarm_l"][1] + .04)), 0, 1); v = drape(v0, v, q["f"], pin, cage, 16000, bend={"canvas": 3., "quilt": .6, "wool": .5, "suit": .9, "cotton": 1.6, "nylon": .25}[CLOTH[i]], gap=.008, tag=f"{i}{st} верх"); v = over(v, q["f"], *under) if "skirt" in Q else v
            if n == "jacket": top = (v, q["f"], sum(np.asarray(q["W"].get(b_, 0.)) * np.ones(len(v)) for b_ in ARMS) < .3)
            if n == "scarf": v = hang(v, v0, P["neck"][1], *top)
            if n == "bag": v = v + np.asarray(q["W"]["hips"])[:, None] * [0, .055, .055]
            o = cl(n, v, q["f"], M_[n], p0=q["p0"]); me = o.data; me.attributes.new("col", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.c_[q["col"], np.ones(len(v))].astype(np.float32).ravel()); me.attributes.new("rgh", "FLOAT", "POINT").data.foreach_set("value", np.asarray(q["rgh"], np.float32) * np.ones(len(v), np.float32))
            if n in ("jacket", "hood"): o.modifiers.new("t", "SOLIDIFY").thickness = -.004
        if st == "a": ic = fit(np.array(c) * k); old = set(bpy.data.objects); item(bl, flat, kind, ic); [([c_.objects.unlink(q) for c_ in q.users_collection], cl_.objects.link(q)) for q in set(bpy.data.objects) - old]; fc = fit(lbs(r, pose, e0[None] - [0, .030, 0], {"head": np.ones(1)}))[0]; pts = dict(face=fc.tolist(), item=ic.tolist())
        bl.log("человек", i, st)
    return pts
