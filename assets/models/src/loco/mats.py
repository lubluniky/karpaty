"""Материалы кабины: краска со сколами, копоть, латунь, медь, чугун, дерево. Всё процедурно, потом печётся в атлас."""
import bpy
from .prims import mat


class T:
    """Короткая запись узлов."""
    def __init__(s, m): m.use_nodes = True; s.t = m.node_tree; s.t.nodes.clear(); s.out = s.n("ShaderNodeOutputMaterial")
    def n(s, k, **p):
        x = s.t.nodes.new(k)
        for a, b in p.items(): setattr(x, a, b)
        return x
    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sock)
        elif isinstance(v, tuple) and len(v) == 3 and sock.type == "RGBA": sock.default_value = (*v, 1)
        else: sock.default_value = v
    def m(s, op, a, b=0., c=0., clamp=False):
        x = s.n("ShaderNodeMath", operation=op, use_clamp=clamp); s.put(x.inputs[0], a); s.put(x.inputs[1], b); s.put(x.inputs[2], c); return x.outputs[0]
    def mix(s, f, a, b, mode="MIX"):
        x = s.n("ShaderNodeMix", data_type="RGBA", blend_type=mode); s.put(x.inputs[0], f); s.put(x.inputs[6], a); s.put(x.inputs[7], b); return x.outputs[2]
    def lerp(s, f, a, b): x = s.n("ShaderNodeMix", data_type="FLOAT"); s.put(x.inputs[0], f); s.put(x.inputs[2], a); s.put(x.inputs[3], b); return x.outputs[0]
    def ramp(s, v, lo, hi): x = s.n("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); s.put(x.inputs[0], v); x.inputs[1].default_value = lo; x.inputs[2].default_value = hi; return x.outputs[0]
    def pos(s, sc=(1, 1, 1)): g = s.n("ShaderNodeNewGeometry"); x = s.n("ShaderNodeVectorMath", operation="MULTIPLY"); s.t.links.new(g.outputs["Position"], x.inputs[0]); x.inputs[1].default_value = sc; return x.outputs[0]
    def noise(s, scale, detail=4., rough=.55, sc=(1, 1, 1), dist=0.): x = s.n("ShaderNodeTexNoise"); s.put(x.inputs["Vector"], s.pos(sc)); x.inputs["Scale"].default_value = scale; x.inputs["Detail"].default_value = detail; x.inputs["Roughness"].default_value = rough; x.inputs["Distortion"].default_value = dist; return x.outputs[0]
    def edge(s, r=.004):
        """1 на рёбрах: там краска стёрта."""
        b = s.n("ShaderNodeBevel", samples=6); b.inputs[0].default_value = r; g = s.n("ShaderNodeNewGeometry"); d = s.n("ShaderNodeVectorMath", operation="DOT_PRODUCT"); s.t.links.new(b.outputs[0], d.inputs[0]); s.t.links.new(g.outputs["Normal"], d.inputs[1]); return s.m("SUBTRACT", 1., d.outputs["Value"])
    def ao(s, dist=.07): a = s.n("ShaderNodeAmbientOcclusion", samples=8); a.inputs["Distance"].default_value = dist; return a.outputs["AO"]
    def y(s): x = s.n("ShaderNodeSeparateXYZ"); s.t.links.new(s.pos(), x.inputs[0]); return x.outputs[2]
    def up(s): g = s.n("ShaderNodeNewGeometry"); x = s.n("ShaderNodeSeparateXYZ"); s.t.links.new(g.outputs["Normal"], x.inputs[0]); return x.outputs[2]
    def done(s, col, rough, metal=0., bump=None, k=.0008, emit=None, es=0., coat=0., alpha=None, trans=0.):
        p = s.n("ShaderNodeBsdfPrincipled"); s.put(p.inputs["Base Color"], col); s.put(p.inputs["Roughness"], rough); s.put(p.inputs["Metallic"], metal); p.inputs["Coat Weight"].default_value = coat; p.inputs["Transmission Weight"].default_value = trans
        if bump is not None: b = s.n("ShaderNodeBump"); b.inputs["Strength"].default_value = 1.; b.inputs["Distance"].default_value = k; s.put(b.inputs["Height"], bump); s.t.links.new(b.outputs[0], p.inputs["Normal"])
        if emit is not None: s.put(p.inputs["Emission Color"], emit); s.put(p.inputs["Emission Strength"], es)
        if alpha is not None: s.put(p.inputs["Alpha"], alpha)
        s.t.links.new(p.outputs[0], s.out.inputs[0])


def hx(h): h = h.lstrip("#"); return tuple((lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def paint(name, col, col2, under=("#6a6258", .38, 1.), rough=.42, chips=.5, soot=.6, grime="#0d0b0a", rust=.35, orange=.0006):
    """Краска по железу: два тона, сколы по рёбрам до металла, ржавая кайма вокруг, копоть в углах и сверху."""
    t = T(mat(name)); big, mid, fine = t.noise(2.3, 5), t.noise(14, 6, .62), t.noise(95, 3)
    c = t.mix(t.ramp(big, .35, .68), hx(col), hx(col2)); w = t.m("MULTIPLY", t.edge(), 7.); w = t.m("ADD", w, t.m("MULTIPLY", t.m("SUBTRACT", mid, .5), 1.5)); spots = t.ramp(t.m("ADD", t.m("MULTIPLY", mid, .7), t.m("MULTIPLY", t.noise(38, 5, .7), .42)), .735 - chips * .05, .755 - chips * .05)
    bare = t.m("MAXIMUM", t.ramp(w, .42 - chips * .2, .50 - chips * .2), spots, clamp=True); halo = t.m("MAXIMUM", t.ramp(w, .20 - chips * .2, .50 - chips * .2), t.m("MULTIPLY", spots, 1.), clamp=True)
    c = t.mix(t.m("MULTIPLY", halo, rust), c, hx("#5a2c14")); und = t.mix(t.ramp(fine, .42, .62), hx(under[0]), hx("#4a2a17")); c = t.mix(bare, c, und)
    dirt = t.m("MULTIPLY", t.m("SUBTRACT", 1., t.ramp(t.ao(), .25, .95)), 1.); streak = t.ramp(t.noise(7, 5, .6, (1, 1, .12)), .50, .74); d = t.m("ADD", t.m("MULTIPLY", dirt, .85), t.m("MULTIPLY", streak, .34)); d = t.m("ADD", d, t.m("MULTIPLY", t.ramp(big, .5, .8), .22)); d = t.m("MULTIPLY", d, soot, clamp=True); c = t.mix(d, c, hx(grime))
    r = t.lerp(bare, t.m("ADD", rough, t.m("MULTIPLY", t.m("SUBTRACT", mid, .5), .30)), under[1]); r = t.lerp(d, r, .80); h = t.m("ADD", t.m("MULTIPLY", bare, -.55), t.m("ADD", t.m("MULTIPLY", fine, .22), t.m("MULTIPLY", mid, .35)))
    t.done(c, r, t.m("MULTIPLY", bare, under[2] * .75), h, orange, coat=0.)


def metal(name, col, dark, rough=.3, tarn=.5, soot=.4, k=.0003, sc=1.):
    """Голый металл: блестит там, где трогают, тускнеет в углах."""
    t = T(mat(name)); mid, fine, sm = t.noise(11 * sc, 6, .6), t.noise(70 * sc, 4, .65), t.noise(4 * sc, 4)
    p = t.m("SUBTRACT", t.ramp(t.m("ADD", t.m("MULTIPLY", mid, .6), t.m("MULTIPLY", sm, .4)), .62 - tarn * .3, .74 - tarn * .1), t.m("MULTIPLY", t.edge(.005), 5.), clamp=True); c = t.mix(p, hx(col), hx(dark)); d = t.m("MULTIPLY", t.m("SUBTRACT", 1., t.ramp(t.ao(.04), .3, .95)), soot * 1.4, clamp=True); c = t.mix(d, c, hx("#0c0a08"))
    r = t.lerp(p, t.m("ADD", rough, t.m("MULTIPLY", t.m("SUBTRACT", fine, .5), .25)), min(1, rough + .32)); t.done(c, t.lerp(d, r, .85), t.lerp(d, t.lerp(p, 1., .72), .25), t.m("ADD", fine, t.m("MULTIPLY", mid, .5)), k)


def cast(name, col, col2, rough=.62, k=.0012, soot=.5, red=0.):
    """Чугун и горячее железо: зернистое, с окалиной."""
    t = T(mat(name)); a, b, c0 = t.noise(5, 5), t.noise(48, 5, .7), t.noise(180, 2); c = t.mix(t.ramp(a, .35, .7), hx(col), hx(col2)); c = t.mix(t.m("MULTIPLY", t.ramp(b, .55, .70), .5 + red), c, hx("#54301b")); e = t.ramp(t.edge(.004), .035, .09); c = t.mix(t.m("MULTIPLY", e, .55), c, hx("#77716a"))
    d = t.m("MULTIPLY", t.m("SUBTRACT", 1., t.ramp(t.ao(), .25, .95)), soot, clamp=True); c = t.mix(d, c, hx("#070605")); t.done(c, t.lerp(e, t.m("ADD", rough, t.m("MULTIPLY", t.m("SUBTRACT", b, .5), .35)), .34), t.lerp(e, .35, .9), t.m("ADD", b, t.m("MULTIPLY", c0, .4)), k)


def wood(name, a, b, axis=2, rough=.6, k=.0016, dirt=.5, sc=1.):
    """Доска: волокно вдоль оси axis игрового мира (0 x, 1 y, 2 z)."""
    s = [1., 1., 1.]; s[{0: 0, 1: 2, 2: 1}[axis]] = .06; s = tuple(s); t = T(mat(name)); g, f, m = t.noise(26 * sc, 6, .6, s, 1.2), t.noise(150 * sc, 3, .6, s), t.noise(3, 4); c = t.mix(t.ramp(g, .36, .66), hx(a), hx(b)); c = t.mix(t.m("MULTIPLY", t.ramp(f, .54, .66), .5), c, hx("#1a110a")); c = t.mix(t.m("MULTIPLY", t.ramp(m, .45, .75), dirt * .7), c, hx("#15100c")); d = t.m("MULTIPLY", t.m("SUBTRACT", 1., t.ramp(t.ao(.05), .3, .95)), dirt * 1.4, clamp=True); c = t.mix(d, c, hx("#0b0806"))
    w = t.ramp(t.edge(.006), .02, .08); c = t.mix(t.m("MULTIPLY", w, .4), c, hx(b)); t.done(c, t.m("ADD", rough, t.m("MULTIPLY", t.m("SUBTRACT", g, .5), .35)), 0., t.m("ADD", t.m("MULTIPLY", g, .6), t.m("MULTIPLY", f, .5)), k)


def build(faces=None):
    paint("black", "#131414", "#1d1e1c", chips=.45, soot=.45, rough=.36)
    paint("boiler", "#0f1011", "#191a19", chips=.20, soot=.35, rough=.30)
    paint("green", "#1d2a24", "#28372e", chips=.55, soot=.7, rough=.40)
    paint("cream", "#a9987a", "#8d7c5e", chips=.60, soot=1.05, rough=.46, rust=.8)
    paint("ceil", "#9a8a6c", "#6f6048", chips=.45, soot=1.25, rough=.52, rust=.6)
    paint("red", "#8e1a10", "#6d130c", chips=.75, soot=.55, rough=.34, under=("#9a948a", .28, 1.))
    paint("grey", "#4b5355", "#3b4345", chips=.5, soot=.6, rough=.45)
    metal("brass", "#c99a48", "#6b4a22", rough=.24, tarn=.45)
    metal("copper", "#b8683f", "#5a2f1f", rough=.30, tarn=.55)
    metal("steel", "#a8a49c", "#4d4740", rough=.27, tarn=.5)
    metal("worn", "#c9c4ba", "#7a736a", rough=.20, tarn=.2, soot=.3)
    cast("iron", "#1c1a19", "#2a2624")
    cast("hot", "#1a1614", "#33241c", rough=.75, k=.0018, red=.3)
    wood("floorwood", "#4a3524", "#6d5138", 2, .72, dirt=.9)
    wood("ceilwood", "#8c7a5b", "#a08d6b", 0, .55, dirt=.85)
    wood("beech", "#7a4d2a", "#a26c3e", 2, .38, dirt=.45)
    wood("handle", "#80572f", "#a87a48", 1, .40, dirt=.5, sc=1.6)
    # рифлёный пол: ромбы стёрты до блеска по ходу ног
    t = T(mat("floor")); a, b = t.noise(3.2, 5), t.noise(30, 5, .7); g = t.n("ShaderNodeSeparateXYZ"); t.t.links.new(t.pos((1, 1, 1)), g.inputs[0]); u, v = t.m("ADD", g.outputs[0], g.outputs[1]), t.m("SUBTRACT", g.outputs[0], g.outputs[1])
    def bars(p, q): f = t.m("ABSOLUTE", t.m("SUBTRACT", t.m("FRACT", t.m("MULTIPLY", p, 26.)), .5)); h = t.m("ABSOLUTE", t.m("SUBTRACT", t.m("FRACT", t.m("MULTIPLY", q, 26.)), .5)); return t.m("MULTIPLY", t.ramp(f, .16, .07), t.ramp(h, .46, .36))
    ch = t.m("MAXIMUM", bars(u, v), bars(t.m("ADD", v, .0192), t.m("ADD", u, .0192))); w = t.m("MULTIPLY", ch, t.ramp(a, .30, .62)); c = t.mix(t.ramp(b, .4, .65), hx("#1b1815"), hx("#2c241d")); c = t.mix(w, c, hx("#857e74")); c = t.mix(t.m("MULTIPLY", t.ramp(t.noise(6, 5), .52, .72), .6), c, hx("#3a2214")); t.done(c, t.lerp(w, .66, .30), t.lerp(w, .4, .95), t.m("ADD", t.m("MULTIPLY", ch, 1.), t.m("MULTIPLY", b, .15)), .0022)
    # обмотка труб асбестовым шнуром, под краской и копотью
    t = T(mat("lagging")); a, b = t.noise(9, 5), t.noise(90, 4, .7); t.done(t.mix(t.ramp(a, .35, .7), hx("#24211e"), hx("#4c463d")), .92, 0., b, .002)
    t = T(mat("coal")); a, b = t.noise(20, 5), t.noise(120, 3); t.done(t.mix(t.ramp(b, .5, .7), hx("#060606"), hx("#17171a")), t.lerp(t.ramp(a, .4, .6), .22, .6), 0., b, .0015)
    t = T(mat("bark")); a, b = t.noise(22, 6, .65, (1, .12, 1)), t.noise(80, 4); t.done(t.mix(t.ramp(a, .38, .65), hx("#1d140d"), hx("#5b4331")), .92, 0., t.m("ADD", a, t.m("MULTIPLY", b, .3)), .009)
    t = T(mat("split")); a, b = t.noise(34, 6, .6, (1, .05, 1), .8), t.noise(5, 3); c = t.mix(t.ramp(a, .35, .7), hx("#8a5c34"), hx("#c39a66")); t.done(t.mix(t.m("MULTIPLY", t.ramp(b, .45, .7), .4), c, hx("#4c3421")), .74, 0., a, .003)
    t = T(mat("leather")); a, b = t.noise(120, 4, .7), t.noise(6, 4); w = t.ramp(t.edge(.012), .01, .06); t.done(t.mix(w, t.mix(t.ramp(b, .4, .7), hx("#2a1710"), hx("#4a2a1b")), hx("#7d5638")), t.lerp(w, .42, .62), 0., a, .0009)
    t = T(mat("rope")); a = t.noise(160, 3); t.done(t.mix(t.ramp(a, .4, .6), hx("#3c2f20"), hx("#8a7350")), .95, 0., a, .002)
    t = T(mat("rag")); a, b = t.noise(9, 4), t.noise(260, 2); t.done(t.mix(t.ramp(a, .45, .62), hx("#5b2620"), hx("#1b1410")), .95, 0., b, .001)
    t = T(mat("rubber")); t.done(hx("#0c0c0c"), .55, 0., t.noise(200, 2), .0004)
    t = T(mat("bakelite")); t.done(t.mix(t.ramp(t.noise(8, 4), .4, .7), hx("#170d08"), hx("#26150d")), .22, 0.)
    t = T(mat("dark")); t.done((0., 0., 0.), .95)
    t = T(mat("white")); a = t.noise(12, 5); t.done(t.mix(t.ramp(a, .45, .75), hx("#cfc7b2"), hx("#8a7f68")), .55)
    # водомер: доска в косую полоску, чтобы вода в трубке читалась издалека
    t = T(mat("chevron")); g = t.n("ShaderNodeSeparateXYZ"); t.t.links.new(t.pos(), g.inputs[0]); s = t.ramp(t.m("ABSOLUTE", t.m("SUBTRACT", t.m("FRACT", t.m("MULTIPLY", t.m("ADD", g.outputs[0], g.outputs[2]), 26.)), .5)), .23, .27); t.done(t.mix(s, hx("#d8d2c2"), hx("#0d0d0d")), .35)
    for n, tint, a, r in (("glass", (.75, .85, .82), .10, .05), ("window", (.55, .62, .60), .16, .10)):
        t = T(mat(n)); f = t.n("ShaderNodeFresnel"); f.inputs[0].default_value = 1.5; dirt = t.m("MULTIPLY", t.ramp(t.noise(5, 6, .65), .45, .8), .35 if n == "window" else .08); t.done(t.mix(dirt, tint, hx("#2a2620")), t.lerp(dirt, r, .6), 0., alpha=t.m("ADD", t.m("ADD", t.m("MULTIPLY", f.outputs[0], .8), a), dirt, clamp=True)); mat(n).surface_render_method = "BLENDED"
    t = T(mat("water")); t.done((.10, .22, .20), .05, 0., alpha=.75)
    # раскалённое нутро топки: светлее к углям
    t = T(mat("furnace")); h = t.ramp(t.y(), 2.15, 1.30); n = t.noise(6, 5); q = t.m("MULTIPLY", h, t.m("ADD", .55, n)); e = t.mix(t.ramp(q, .15, 1.0), (.35, .018, .001), (1., .30, .045)); t.done(hx("#1a0f0a"), .9, 0., t.noise(40, 4), .003, emit=e, es=t.m("MULTIPLY", t.m("ADD", .10, t.m("POWER", q, 2.)), 5.))
    t = T(mat("embers")); a, b = t.noise(16, 5, .6), t.noise(50, 4); q = t.ramp(t.m("ADD", t.m("MULTIPLY", a, .7), t.m("MULTIPLY", b, .3)), .40, .66); t.done(hx("#120c0a"), .95, 0., b, .004, emit=t.mix(q, (.75, .035, .002), (1., .42, .09)), es=t.m("MULTIPLY", t.m("ADD", .06, t.m("POWER", q, 1.6)), 17.))
    t = T(mat("bulb")); t.done((1., .8, .5), .3, emit=(1., .58, .22), es=22.)
    t = T(mat("dialglow")); t.done((.9, .8, .55), .4, emit=(1., .62, .25), es=1.6)
    for k, im in (faces or {}).items():
        t = T(mat(k)); x = t.n("ShaderNodeTexImage"); x.image = im; u = t.n("ShaderNodeUVMap"); t.t.links.new(u.outputs[0], x.inputs[0]); d = t.ramp(t.noise(14, 5), .45, .8); t.done(t.mix(t.m("MULTIPLY", d, .45), x.outputs[0], hx("#4a3d2a")), .42)
