"""Шестеро для экрана выбора: лицо, поза, одежда тяжёлыми сетками из assets/models/src/partner. Берёт их choose.py.
Игровые оси: метры, Y вверх, лицом в +Z. Ноль человека — пол под тазом."""
import os, sys, json, gzip, numpy as np, bpy
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from PIL import Image
from kit import bl; from kit.anim import *; from kit.sdf import step
from people import moves; from partner import human, skin, src, sit
from partner.mesh import tris, vnormals, take
from partner.cloth import D, put, grid, cloud, mc, quads, dense, noise, at as samp
TMP = "/tmp/f2f"; os.makedirs(TMP, exist_ok=True)
_t0 = human.target
def _target(name, folder=None):
    """Цель с приставкой HEAD: действует только на голову — возраст меняет лицо, а одежда по-прежнему впору."""
    if not name.startswith("HEAD:"): return _t0(name, folder)
    d = _t0(name[5:], folder); V = human.base()[0]; ws = json.load(open(src.mpfb() + "/rigs/standard/weights.game_engine.json"))["weights"]; m = np.zeros(len(V))
    for i, x in ws["head"]: m[i] += x
    y = V[:, 1]; hi = y[:human.BODY].max(); free = np.arange(len(V)) >= human.BODY; m[free] = (y[free] > hi - 2.3) & (np.abs(V[free, 0]) < 1.1); n = (m > .5) & (y > hi - 2.4) & (y < hi - 1.9); return (d - d[n].mean(0)) * m[:, None]
human.target = _target
def age(g, k, kind="old"):
    a = f"HEAD:macrodetails/caucasian-{g}-"; b = f"HEAD:macrodetails/universal-{g}-"; t = "-averagemuscle-averageweight"; return {a + kind: k, a + "young": -k, b + kind + t: k, b + "young" + t: -k}
WHO = {
 1: dict(key="stoker", b="m", skin="mh/skins/middleage_caucasian_male", face={**age("male", .55), "head/head-square": .45, "head/head-fat-incr": .35, "nose/nose-scale-horiz-incr": .45, "nose/nose-volume-incr": .5, "nose/nose-point-down": .2, "cheek/l-cheek-volume-incr": .35, "cheek/r-cheek-volume-incr": .25, "chin/chin-width-incr": .45, "eyes/l-eye-bag-incr": .8, "eyes/r-eye-bag-incr": .7, "head/head-oval": 0, "nose/nose-width1-decr": 0, "nose/nose-width2-decr": 0, "nose/nose-hump-incr": .1}, eye="brown", hair="mh/hair/short02", hcol=(.10, .085, .075), brow=(.12, .10, .09)),
 2: dict(key="ranger", b="m", skin="mh/skins/young_caucasian_male", face={**age("male", .22), "head/head-rectangular": .55, "head/head-oval": .1, "nose/nose-hump-incr": .55, "nose/nose-scale-vert-incr": .3, "cheek/l-cheek-volume-decr": .55, "cheek/r-cheek-volume-decr": .5, "cheek/l-cheek-bones-incr": .35, "cheek/r-cheek-bones-incr": .35, "chin/chin-height-incr": .3, "eyes/l-eye-scale-decr": .2, "eyes/r-eye-scale-decr": .2}, eye="grey", hair=None, hcol=(.09, .06, .04), brow=(.10, .07, .05)),
 3: dict(key="medic", b="f", skin="mh/skins/young_caucasian_female2", face={**age("female", .10), "head/head-oval": .7, "head/head-round": 0, "nose/nose-point-up": .25, "nose/nose-scale-depth-decr": .15, "cheek/l-cheek-bones-incr": .4, "cheek/r-cheek-bones-incr": .35, "chin/chin-width-decr": .2, "mouth/mouth-scale-horiz-incr": .25}, eye="green", hair="mh/hair/bob02", hcol=(.10, .055, .03), brow=(.13, .08, .055)),
 4: dict(key="signal", b="m", skin="mh/skins/young_caucasian_male2", face={"head/head-triangular": .35, "head/head-round": .3, "nose/nose-point-up": .35, "nose/nose-hump-incr": 0, "nose/nose-scale-vert-decr": .2, "ears/l-ear-wing-incr": .75, "ears/r-ear-wing-incr": .65, "chin/chin-width-decr": .5, "eyes/l-eye-scale-incr": .25, "eyes/r-eye-scale-incr": .22, "mouth/mouth-scale-horiz-incr": .2}, eye="blue", hair="mh/hair/short02", hcol=(.24, .15, .08), brow=(.24, .16, .10)),
 5: dict(key="attendant", b="f", skin="mh/skins/old_caucasian_female", face={**age("female", .62), "head/head-square": .35, "head/head-fat-incr": .2, "nose/nose-hump-incr": .35, "nose/nose-scale-horiz-incr": .3, "cheek/l-cheek-volume-decr": .1, "cheek/r-cheek-volume-decr": .1, "chin/chin-width-incr": .3, "mouth/mouth-scale-horiz-incr": .1}, eye="grey", hair=None, hcol=(.30, .28, .26), brow=(.22, .19, .17)),
 6: dict(key="traveller", b="f", skin="mh/skins/middleage_caucasian_female", face={**age("female", .22), "head/head-rectangular": .4, "head/head-round": 0, "nose/nose-scale-vert-incr": .35, "nose/nose-hump-incr": .3, "nose/nose-width2-decr": .2, "cheek/l-cheek-volume-decr": .35, "cheek/r-cheek-volume-decr": .4, "chin/chin-height-incr": .2, "eyes/l-eye-bag-incr": .7}, eye="brownlight", hair="mh/hair/bob02", hcol=(.055, .038, .028), brow=(.09, .06, .045)),
}
def person(i):
    w = WHO[i]; o = {**human.WHO[w["b"]]["face"]}; o.update(w["face"]); h = human.make(w["b"], {"face": o, "skin": w["skin"].split("/")[-1]}); h.id = i; h.cfg = w; h.ref = ref(w["b"]); return h
REF = {}
def ref(b): REF[b] = REF.get(b) or human.make(b); return REF[b]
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
from partner.cloth import ARMS
def wear(h, part):
    """Тяжёлая вещь и её веса (как в build.py, только гладко и на всех точках)."""
    q = dict(np.load(f"{D}/{h.ref.who}-{part}.npz")); v = q["v"].astype(float); R_ = h.ref; K = R_.o["height"] / 1.75; arm = sum(R_.W[b] for b in ARMS); P = R_.rig.pos; one = np.ones(len(v))
    if part == "jacket":
        c = P["neck"]; ax = np.array([0, .955, .30]); ax /= np.linalg.norm(ax); k = q["k"]; W1, W2 = near(R_, v, arm > .35, 40, .03), near(R_, v, (arm < .25) & (R_.W["head"] < .2), 40, .03); al = np.clip((q["along"] + .03) / .10, 0, 1) * np.isin(k, (1, 6)) * ((np.abs(v[:, 0]) > .20 * K) | (k == 1)); al = np.where((k == 6) & (v[:, 1] < 1.0 * K) & (np.abs(v[:, 0]) < .30 * K), 0, al); W = {b: W1[b] * al + W2[b] * (1 - al) for b in R_.W}; col = np.clip(((v - c) @ ax) / .03, 0, 1) * (np.abs(v[:, 0]) < .12); tc = np.clip(((v - c) @ ax) / (.07 * K), 0, 1)
        for b in W: W[b] = W[b] * (1 - col)
        W["chest"] = W["chest"] + col * (1 - .45 * tc); W["neck"] = W["neck"] + col * .45 * tc; q_ = .50 + .35 * (1 - step(v[:, 1], v[:, 1].min() + .02, v[:, 1].min() + .14))
        for s in "lr": W["hips"] = W["hips"] + (1 - q_) * W[f"thigh_{s}"]; W[f"thigh_{s}"] = W[f"thigh_{s}"] * q_
        T = cKDTree(v[::3]); j = T.query(v, k=16, workers=8)[1]
        for _ in range(6): W = {b: a[::3][j].mean(1) if a.max() > 1e-4 else a for b, a in W.items()}
    elif part == "hood": W = {"chest": .85 * one, "neck": .15 * one}
    elif part == "jeans": W = near(R_, v, (arm < .05) & (R_.v[:, 1] < 1.12 * K), 40, .02)
    elif part == "boots": W = near(R_, v, R_.v[:, 1] < .3 * K); W = {b: a if b.split("_")[0] in ("foot", "toe", "calf") else a * 0 for b, a in W.items()}
    else: W = {"head": one}
    q["W"] = W; return q
# ---------- материалы ----------
def nodes(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; K = t.links.new
    def new(kind, **a):
        x = t.nodes.new(kind)
        for i, v in a.items(): (x.inputs[i.replace("_", " ")].__setattr__("default_value", v) if i.replace("_", " ") in x.inputs else setattr(x, i, v))
        return x
    return m, b, K, new
def fabric(name, col, rough=.85, sheen=.25, weave=900., fold=.25, dirt=.35, spots=None, coat=0.):
    """Ткань по точкам покоя (атрибут p0): переплетение, замятость, засаленные и выцветшие места, темнее в швах (атрибут s)."""
    m, b, K, new = nodes(name); a = new("ShaderNodeAttribute", attribute_name="p0"); s = new("ShaderNodeAttribute", attribute_name="s"); n1 = new("ShaderNodeTexNoise", Scale=9., Detail=6., Roughness=.62); n2 = new("ShaderNodeTexNoise", Scale=70., Detail=5.); n3 = new("ShaderNodeTexNoise", Scale=weave, Detail=1.)
    for n in (n1, n2, n3): K(a.outputs["Vector"], n.inputs["Vector"])
    r = new("ShaderNodeValToRGB"); e = r.color_ramp.elements; e[0].position = .30; e[1].position = .72; c = np.array(col); e[0].color = (*(c * (1 - dirt)), 1); e[1].color = (*np.clip(c * 1.18 + .012, 0, 1), 1); K(n1.outputs[0], r.inputs[0]); mx = new("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mx.inputs[0].default_value = 1; mr = new("ShaderNodeMapRange"); [setattr(mr.inputs[i], "default_value", v) for i, v in ((1, .3), (2, .7), (3, .86), (4, 1.06))]; K(n2.outputs[0], mr.inputs[0]); se = new("ShaderNodeMapRange"); [setattr(se.inputs[i], "default_value", v) for i, v in ((1, 0.), (2, .006), (3, .45), (4, 1.))]; K(s.outputs["Fac"], se.inputs[0]); mu = new("ShaderNodeMath", operation="MULTIPLY"); K(mr.outputs[0], mu.inputs[0]); K(se.outputs[0], mu.inputs[1]); K(r.outputs[0], mx.inputs[6]); K(mu.outputs[0], mx.inputs[7]); K(mx.outputs[2], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough; b.inputs["Sheen Weight"].default_value = sheen * .4; b.inputs["Sheen Roughness"].default_value = .5; b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .45; b.inputs["Specular IOR Level"].default_value = .25
    n4 = new("ShaderNodeTexNoise", Scale=22., Detail=5., Roughness=.6, Distortion=1.2); K(a.outputs["Vector"], n4.inputs["Vector"]); b1 = new("ShaderNodeBump", Strength=fold, Distance=.012); K(n4.outputs[0], b1.inputs["Height"]); b2 = new("ShaderNodeBump", Strength=.35, Distance=.0007); K(n3.outputs[0], b2.inputs["Height"]); K(b1.outputs[0], b2.inputs["Normal"]); K(b2.outputs[0], b.inputs["Normal"]); return m
def knit(name, col, along=74.):
    m = fabric(name, col, .95, .45, 700., .12, .25); return m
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
def paint(h):
    """Кожа лица 2048 в свой файл."""
    f = f"{TMP}/skin{h.id}"
    if not os.path.exists(f + "-h.png"):
        skin.BROW = {**skin.BROW, h.who: (skin.BROW[h.who][0], h.cfg["brow"], .85)}; c, r, H = skin.paint(h, 2048, (.5, .3, 1., .8)); Image.fromarray((c * 255 + .5).astype(np.uint8)).save(f + ".png"); Image.fromarray((r * 255).astype(np.uint8)).save(f + "-r.png"); Image.fromarray((np.clip(H / .3 + .5, 0, 1) * 65535).astype(np.uint16)).save(f + "-h.png")
    return f
def shell(h, fn, lo, hi, s_=.005, size=.006, sub=1):
    g, sh = grid(np.asarray(lo, float), np.asarray(hi, float), s_); v, t = mc(fn(g), np.asarray(lo, float), s_); v, f = quads(v, t, size); (w,), t = dense([np.asarray(v)], f, sub); return w, t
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
        b = base(r, .2, -.1, -8, 3, (.15, .52), (-.14, .47), 16, -14); rest(r, b, "r", (.12, .60, .22)); one(r, b, "l", (.02, .86, .27)); L(b, (.20, .02, 1), up=(.05, 1, 0)); return a, b, ("call", (.02, .875, .275))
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
        b = base(r, .9, .1, 5, -3, (.21, .48), (-.19, .44), 26, -24); rest(r, b, "l", (.14, .60, .25), (-.35, -.15, .9)); one(r, b, "r", (-.03, .77, .34)); L(b, (.0, .05, 1), .4, (-.10, 1, 0)); return a, b, ("dynamo", (-.028, .785, .355))
    if i == 6:      # Ярина: привалилась к стойке, голова набок; секундомер
        a = base(r, .8, 1.25, -8, 3, (.04, .36), (-.17, .36), -10, -16); rest(r, a, "l", (.10, .60, .22), (-.6, -.15, .7)); rest(r, a, "r", (.03, .63, .20), (-.9, -.1, .35)); L(a, (.30, -.38, 1), .5, (.62, 1, 0))
        b = base(r, .5, .5, -4, 1, (.04, .36), (-.17, .36), -10, -16); rest(r, b, "r", (.09, .60, .24), (-.6, -.15, .7)); one(r, b, "l", (.045, .80, .31)); L(b, (-.04, .02, 1), .4, (.20, 1, 0)); return a, b, ("watch", (.045, .815, .325))
# ---------- головные уборы, шарф ----------
def ell(g, c, r, rx=0.):
    q = g - np.asarray(c, float); a = np.radians(rx); y, z = q[..., 1] * np.cos(a) - q[..., 2] * np.sin(a), q[..., 1] * np.sin(a) + q[..., 2] * np.cos(a); return (np.sqrt((q[..., 0] / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2) - 1) * min(r)
def smin(a, b, k): return np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
def hat(h, kind):
    """Убор по голове этого человека, в покое. Возвращает (v, f, вес головы)."""
    f = tris(h.faces); n = vnormals(h.v, f); e = (h.eye["l"][0] + h.eye["r"][0]) / 2; ear = (np.abs(h.v[:, 0]) > .070) & (np.abs(h.v[:, 1] - e[1] + .01) < .05); hd = (h.W["head"] > .5) & ~ear; c = h.rig.pos["neck"]
    if kind == "hood":
        m = ((h.W["head"] + h.W["neck"] + h.W["jaw"] + h.W["chest"]) > .5) & ~ear & (h.v[:, 1] > c[1] - .10); lo, hi = np.array([-.21, c[1] - .10, e[2] - .30]), np.array([.21, e[1] + .23, e[2] + .09])
        def fn(g): d = gaussian_filter(cloud(h.v[m], n[m], g), 4.5); y = g[..., 1]; out = d - .024 - .030 * step(-y, -(c[1] + .06), -(c[1] - .06)); out = smin(out, ell(g, (0, e[1] + .125, e[2] - .115), (.050, .060, .075), -25), .06); out = out + .0035 * noise(g.reshape(-1, 3), (14, 9, 16), 3, 3).reshape(d.shape); s = np.maximum(out, -(out + .008)); s = np.maximum(s, -ell(g, (0, e[1] - .035, e[2] + .055), (.074, .128, .115))); return np.maximum(s, (c[1] - .075) - y + .25 * np.abs(g[..., 0]))
        v, t = shell(h, fn, lo, hi); w = 1 - step(-v[:, 1], -(c[1] + .085), -(c[1] + .0)); return v, t, w
    if kind == "scarf":
        m = ((h.W["head"] + h.W["neck"] + h.W["jaw"] + h.W["chest"]) > .5) & (h.v[:, 1] > c[1] - .10); lo, hi = np.array([-.17, c[1] - .13, c[2] - .16]), np.array([.17, c[1] + .11, c[2] + .20])
        def fn(g): q = g - c - [0, .035, .018]; R_ = np.hypot(q[..., 0] / 1.05, q[..., 2] / 1.08); ph = np.arctan2(q[..., 0], q[..., 2]); y = q[..., 1] - .30 * q[..., 2] * -.35; a = np.hypot(R_ - .098, (y - .012 * np.sin(ph * 2 + 1)) / 1.35) - .030; b = np.hypot(R_ - .106, (y + .034 + .014 * np.sin(ph + 2)) / 1.2) - .029; t = np.maximum(np.maximum(np.abs(g[..., 0] - .045) - .036, np.abs(g[..., 2] - (c[2] + .145 - .10 * (g[..., 1] - c[1]) * -.3)) - .012), np.abs(g[..., 1] - c[1] + .06) - .07); d = smin(np.minimum(a, b), t, .02); return d + .0035 * noise(g.reshape(-1, 3), (40, 12, 40), 5, 3).reshape(R_.shape)
        v, t = shell(h, fn, lo, hi, .0045, .0055); return v, t, np.full(len(v), .15)
    lo, hi = np.array([-.16, c[1] + .01, e[2] - .27]), np.array([.16, e[1] + .22, e[2] + .11]); L = lambda g, up, sl: g[..., 1] - (e[1] + up + (g[..., 2] - e[2]) * sl)
    if kind == "kerchief":
        m = (h.W["head"] + h.W["jaw"] + h.W["neck"] > .5) & (h.v[:, 1] > c[1]); 
        def fn(g): d = gaussian_filter(cloud(h.v[m], n[m], g), 2.6); y = g[..., 1]; out = d - .0085 - .010 * step(-g[..., 2], -e[2] + .07, -e[2] + .17) * step(-y, -e[1] - .03, -e[1] + .08); out = out + .0030 * noise(g.reshape(-1, 3), (16, 34, 16), 4, 3).reshape(d.shape); s = np.maximum(out, -(out + .006)); s = np.maximum(s, -ell(g, (0, e[1] - .024, e[2] + .045), (.064, .088, .100))); s = np.maximum(s, (e[1] - .150) - y); kn = np.minimum(ell(g, (.040, e[1] - .132, e[2] - .012), (.024, .018, .020)), np.minimum(ell(g, (.066, e[1] - .165, e[2] - .006), (.017, .042, .008), 12), ell(g, (.020, e[1] - .172, e[2] + .004), (.018, .040, .007), 10))); return np.minimum(s, kn)
        v, t = shell(h, fn, lo, hi, .0042, .0052); return v, t, step(v[:, 1], c[1] + .01, c[1] + .06)
    if kind == "cap":
        def fn(g): d = gaussian_filter(cloud(h.v[hd], n[hd], g), 2.); l = L(g, .046, .20); band = np.maximum(np.maximum(d - .009, -(d - .002)), np.maximum(-l, l - .034)); top = ell(g, (0, e[1] + .098, e[2] - .070), (.110, .042, .136), 13); top = top + .004 * noise(g.reshape(-1, 3), (22, 22, 22), 6, 3).reshape(d.shape); vis = ell(g, (0, e[1] + .052, e[2] + .018), (.074, .0085, .066), 17); return smin(smin(band, top, .014), vis, .006)
        v, t = shell(h, fn, lo, hi, .0042, .005); return v, t, np.ones(len(v))
    if kind == "fur":      # ушанка, уши подвязаны наверху
        def fn(g): d = gaussian_filter(cloud(h.v[hd], n[hd], g), 2.6); l = L(g, .042, .30); fz = noise(g.reshape(-1, 3), 150, 7, 3).reshape(d.shape); crown = np.maximum(d - .017 - .010 * step(l, .05, .13), -l); band = np.maximum(np.maximum(d - .032 - .006 * fz, -(d - .003)), np.abs(l - .034) - .036 - .004 * fz); fr = np.maximum(ell(g, (0, e[1] + .080, e[2] + .022), (.062, .036, .020)), -9) - .004 * fz; return smin(smin(crown, band, .012), fr, .012)
        v, t = shell(h, fn, lo, hi, .0040, .0044); return v, t, np.ones(len(v))
def mhclo(h, path):
    """human.mhclo, но понимает файлы, где между verts и точками вклинилась строка material."""
    import shutil; full = f"{src.D}/{path}"; L = open(full, errors="replace").read().split("\n"); j = next(i for i, l in enumerate(L) if l.startswith("verts"))
    if L[j + 1].split()[:1] != ["material"]: return human.mhclo(h, path)
    old = src.D; d = f"{TMP}/mh"; shutil.copytree(os.path.dirname(full), os.path.dirname(f"{d}/{path}"), dirs_exist_ok=True); L[j], L[j + 1] = L[j + 1], L[j]; open(f"{d}/{path}", "w").write("\n".join(L)); src.D = d
    try: return human.mhclo(h, path)
    finally: src.D = old
