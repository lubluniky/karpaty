"""Фон стартового экрана: окно ночного вагона. Название написано пальцем по запотевшему стеклу.
   python window.py wide|tall out.png [доля размера] [лучи]"""
import sys, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import bpy
from mathutils import Vector
KIND, OUT = sys.argv[1], sys.argv[2]
K = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 96
WIDE = KIND == 'wide'
W, H = (1824, 840) if WIDE else (1791, 1251)
rnd = random.Random(7); rng = np.random.default_rng(7)

# ---------- стекло: где запотело (1) и где стёрто (0)
PW, PH = 2.30, 0.98            # окно в метрах, центр (0, 0, CZ)
CZ = 1.36
S = 1100                       # точек на метр
gw, gh = int(PW * S), int(PH * S)
def noise(w, h, cell, seed):
    r = np.random.default_rng(seed); a = r.random((max(2, h // cell + 2), max(2, w // cell + 2))).astype('f4')
    return np.asarray(Image.fromarray((a * 255).astype('u1')).resize((w, h), Image.BICUBIC)).astype('f4') / 255
def fbm(w, h, cell, seed, o=5):
    s = 0; amp = .5
    for i in range(o): s = s + amp * noise(w, h, max(2, cell >> i), seed + i); amp *= .5
    return s
# буквы: ломаные в клетке 0..1 по ширине w, y вниз
L = {
 'К': (.62, [[(.06,.0),(.05,.5),(.07,1.0)], [(.58,.03),(.30,.36),(.09,.53)], [(.16,.50),(.36,.70),(.62,1.02)]]),
 'І': (.10, [[(.05,.02),(.06,.5),(.04,1.0)]]),
 'Н': (.60, [[(.05,.0),(.05,1.01)], [(.56,.01),(.55,.5),(.57,1.03)], [(.06,.50),(.3,.47),(.55,.49)]]),
 'Ц': (.68, [[(.05,.0),(.04,.96)], [(.55,.0),(.55,.97)], [(.04,.97),(.3,.985),(.66,.965),(.67,1.17)]]),
 'Е': (.50, [[(.06,.01),(.05,.5),(.06,.99)], [(.06,.01),(.48,-.01)], [(.06,.49),(.40,.47)], [(.06,.99),(.50,.97)]]),
 'В': (.55, [[(.06,.0),(.05,1.0)], [(.06,.01),(.34,.0),(.47,.13),(.42,.36),(.08,.47)], [(.08,.47),(.42,.50),(.55,.72),(.42,.95),(.05,1.0)]]),
 'А': (.66, [[(.33,-.01),(.18,.5),(.02,1.02)], [(.33,-.01),(.48,.48),(.66,1.02)], [(.12,.66),(.34,.63),(.55,.65)]]),
}
def smooth(p, n=26):
    p = [np.array(q, float) for q in p]
    if len(p) == 2: return [p[0] + (p[1] - p[0]) * t for t in np.linspace(0, 1, n)]
    out = []; q = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    for i in range(1, len(q) - 2):
        a, b, c, d = q[i - 1:i + 3]
        for t in np.linspace(0, 1, n, endpoint=False): out.append(.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    out.append(p[-1]); return out
TX, TY, TH = (-.935, .225, .215) if WIDE else (-.785, .135, .228)   # левый верх слова и рост буквы, метры от левого верха стекла
TX = PW / 2 + TX
wipe = Image.new('L', (gw, gh), 0); dr = ImageDraw.Draw(wipe)
def blob(x, y, r, v=255): dr.ellipse([x - r, y - r, x + r, y + r], fill=v)
x = TX
for i, ch in enumerate('КІНЦЕВА'):
    w, st = L[ch]; oy = rnd.uniform(-.012, .012); sc = TH * rnd.uniform(.96, 1.04)
    for s in st:
        pts = smooth(s); n = len(pts); r0 = rnd.uniform(.0150, .0172)
        for k, p in enumerate(pts):
            t = k / (n - 1); r = r0 * (1.08 - .22 * t + .05 * math.sin(t * 9 + i))
            blob((x + p[0] * sc) * S, (TY + oy + p[1] * sc) * S, r * S)
        # потёки от нижних концов
        ex, ey = pts[-1]
        if ey > .9 and rnd.random() < .85 or rnd.random() < .16:
            px, py = (x + ex * sc) * S, (TY + oy + ey * sc) * S; ln = rnd.uniform(.05, .34) * S; r = rnd.uniform(.0028, .0046) * S; q = 0
            while q < ln: px += rnd.uniform(-.5, .5); blob(px, py + q, r * (1 - .35 * q / ln)); q += 2
            blob(px, py + ln, r * 1.75)
    x += (w + .175) * sc
for _ in range(46):          # старые капли дорожками
    px = rnd.uniform(0, gw); py = rnd.uniform(0, gh * .9); ln = rnd.uniform(.03, .4) * S; r = rnd.uniform(.0012, .0030) * S; q = 0
    while q < ln: px += rnd.uniform(-.7, .7); blob(px, py + q, r, 190); q += 2
    blob(px, py + ln, r * 1.8, 230)
# ладонь: протёртое пятно, в которое видно, кто стоит снаружи
HX, HY = ((-.14, .66) if WIDE else (-.15, .72)); HX = PW / 2 + HX
patch = Image.new('L', (gw, gh), 0); d2 = ImageDraw.Draw(patch)
for k in range(5):                    # провели ладонью: четыре пальца и край руки
    oy = (-.062, -.024, .014, .050, .078)[k]; rr = (.017, .022, .023, .020, .013)[k]; a0, a1 = (-.78, -1, -.94, -.86, -.5)[k], (.80, .95, 1, .82, .62)[k]
    for a in np.linspace(a0, a1, 90):
        cx = (HX + .150 * a) * S; cy = (HY + oy + .045 * a * a - .030 * a) * S; r = rr * (1 - .45 * max(0, abs(a) - .55)) * S; d2.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
wm = np.asarray(wipe.filter(ImageFilter.GaussianBlur(1.6))).astype('f4') / 255
pm = np.asarray(patch.filter(ImageFilter.GaussianBlur(6))).astype('f4') / 255
streak = noise(gw, gh, 14, 91) * .5 + np.asarray(Image.fromarray((rng.random((gh // 5, 14)) * 255).astype('u1')).resize((gw, gh), Image.BICUBIC)).astype('f4') / 255 * .5
pm = np.clip(pm * 1.55 - .22 - .50 * streak * (1.2 - pm), 0, 1) * .95
yy, xx = np.mgrid[0:gh, 0:gw].astype('f4'); yy /= gh; xx /= gw
# низ пятна уже снова запотевает: чем ниже, тем мягче край и гуще туман, фигура в нём тает
wide = np.asarray(patch.filter(ImageFilter.GaussianBlur(.034 * S))).astype('f4') / 255
ym = yy * PH - HY + .05 * (fbm(gw, gh, 160, 95) - .5); sst = lambda a, b: (lambda q: q * q * (3 - 2 * q))(np.clip((ym - a) / (b - a), 0, 1))
k = sst(-.030, .045); pm = (pm * (1 - k) + np.clip(wide * 1.15, 0, .95) * k) * (1 - sst(-.005, .15))
edge = np.minimum(np.minimum(xx * PW, (1 - xx) * PW), np.minimum(yy * PH, (1 - yy) * PH))
fog = .80 + .22 * (fbm(gw, gh, 300, 11) - .5) + .10 * np.exp(-edge / .10) + .10 * yy
grainy = noise(gw, gh, 3, 21) * .5 + noise(gw, gh, 6, 22) * .5
fog *= .84 + .30 * grainy
drops = np.clip((noise(gw, gh, 7, 31) - .80) * 9, 0, 1) * np.clip((fbm(gw, gh, 200, 33) - .40) * 4, 0, 1)
fog = np.clip(fog * (1 - .5 * drops), 0, .97)
fog = np.clip(fog * (1 - .97 * wm) * (1 - pm), 0, 1)
hgt = np.clip(.5 * grainy + .7 * drops + .5 * np.clip(np.asarray(wipe.filter(ImageFilter.GaussianBlur(5))).astype('f4') / 255 - wm, 0, 1), 0, 1)
Image.fromarray((fog * 255).astype('u1')).save('/tmp/fog.png'); Image.fromarray((hgt * 255).astype('u1')).save('/tmp/hgt.png')

# ---------- за окном: туман, ели, луна где-то за ними, и тот, кто стоит
bw, bh = 2400, 1200
gy, gx = np.mgrid[0:bh, 0:bw].astype('f4'); u = gx / bw; v = gy / bh
moon = np.exp(-(((u - .445) / .17) ** 2 + ((v - (.66 if WIDE else .70)) / .115) ** 2))
base = .055 + .30 * moon + .10 * np.exp(-((v - .72) / .16) ** 2)
base *= .72 + .56 * fbm(bw, bh, 420, 51)
def spruces(n, hmin, hmax, ground, dens, val, seed, img):
    r = random.Random(seed); m = Image.new('L', (bw, bh), 0); d = ImageDraw.Draw(m)
    for i in range(n):
        cx = r.uniform(-100, bw + 100); h = r.uniform(hmin, hmax); gy0 = ground + r.uniform(-20, 30); wd = h * r.uniform(.15, .21); top = gy0 - h; k = int(h / 9)
        d.polygon([(cx - h * .010, gy0), (cx + h * .010, gy0), (cx + 1, top), (cx - 1, top)], fill=255)
        for j in range(k):
            t = j / k; y = top + h * (.02 + .90 * t); ww = wd * (t ** .85) * r.uniform(.62, 1.1); dy = ww * r.uniform(.24, .42)
            for sg in (-1, 1):
                e = ww * r.uniform(.72, 1.08); d.polygon([(cx, y - 3), (cx + sg * e * .55, y + dy * .42), (cx + sg * e, y + dy), (cx + sg * e * .5, y + dy * .80 + 4), (cx, y + 8)], fill=255)
    a = np.asarray(m.filter(ImageFilter.GaussianBlur(1.5 + (1 - dens) * 4))).astype('f4') / 255 * dens
    return img * (1 - a) + val * a
base = spruces(60, 420, 700, 900, .42, .085, 1, base); base = base * .93 + .012
base = spruces(34, 560, 980, 960, .66, .040, 2, base)
keep = base; base = spruces(17, 800, 1350, 1040, .90, .013, 3, base); hole = np.exp(-(((u - .445) / .060) ** 2 + ((v - (.70 if WIDE else .74)) / .13) ** 4)); base = base * (1 - hole) + keep * hole
gm = np.clip((v - .80) / .10, 0, 1); base = base * (1 - gm * .85) + .012 * gm
base += .055 * np.exp(-((v - .80) / .09) ** 2) * (.5 + fbm(bw, bh, 300, 61))
tq = np.clip((v - .44) / .16, 0, 1); base *= .42 + .58 * tq * tq * (3 - 2 * tq)   # за названием темно, иначе буквы бледнеют
rgb = np.stack([base * .60, base * .80, base * .98], -1)
def figure(cx, foot, h, val, a):  # человек, который стоит слишком ровно
    m = Image.new('L', (bw, bh), 0); d = ImageDraw.Draw(m); hh = h / 7.6
    top = foot - h; P = lambda pts: d.polygon([(cx + a * hh, top + b * hh) for a, b in pts], fill=255)
    d.ellipse([cx - hh * .33, top, cx + hh * .33, top + hh * .98], fill=255); P([(-.16, .8), (.16, .8), (.20, 1.35), (-.20, 1.35)])
    P([(-.18, 1.16), (.18, 1.16), (.42, 1.34), (.72, 1.50), (.86, 1.80), (.93, 2.9), (.98, 4.1), (.94, 4.75), (.76, 4.75), (.70, 4.0), (.62, 3.0), (.60, 4.4), (.62, 5.6), (.30, 7.6), (.05, 7.6), (0, 5.4), (-.05, 7.6), (-.30, 7.6), (-.62, 5.6), (-.60, 4.4), (-.62, 3.0), (-.70, 4.0), (-.76, 4.75), (-.94, 4.75), (-.98, 4.1), (-.93, 2.9), (-.86, 1.80), (-.72, 1.50), (-.42, 1.34)])
    q = np.asarray(m.filter(ImageFilter.GaussianBlur(5))).astype('f4') / 255 * a; f = Image.new('L', (bw, bh), 0); ImageDraw.Draw(f).ellipse([cx - hh * .22, foot - h + hh * .30, cx + hh * .22, foot - h + hh * .88], fill=255)
    fc = np.asarray(f.filter(ImageFilter.GaussianBlur(7))).astype('f4') / 255
    return q, fc, val
FX, FY, FH = (1073, 1218, 455) if WIDE else (1065, 1180, 455)
q, fc, _ = figure(FX, FY, FH, 0, .93); rgb = rgb * (1 - q[..., None]) + np.array([.008, .010, .013]) * q[..., None]; rgb += fc[..., None] * np.array([.066, .074, .074])
rgb = np.clip(rgb, 0, 1) ** (1 / 2.2); Image.fromarray((rgb * 255).astype('u1')).save('/tmp/out.png')

# ---------- сцена
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; C = bpy.data.collections
def link(o): sc.collection.objects.link(o); return o
def mat(name, col=(.5, .5, .5), rough=.5, metal=0., coat=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal; b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = .16; return m, m.node_tree, b
def wood(name, a, b_, scale=(1, 1, 1), rough=.38, coat=.45):
    m, t, b = mat(name, rough=rough, coat=coat); n, l = t.nodes, t.links
    co = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = scale; l.new(co.outputs['Object'], mp.inputs[0])
    n1 = n.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 3.2; n1.inputs['Detail'].default_value = 9; n1.inputs['Roughness'].default_value = .62; n1.inputs['Distortion'].default_value = 1.3; l.new(mp.outputs[0], n1.inputs[0])
    wv = n.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 1.6; wv.inputs['Distortion'].default_value = 7; wv.inputs['Detail'].default_value = 4; wv.bands_direction = 'Z'; l.new(mp.outputs[0], wv.inputs[0])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'FLOAT'; mx.inputs[0].default_value = .42; l.new(n1.outputs[0], mx.inputs[2]); l.new(wv.outputs[1], mx.inputs[3])
    r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .28; r.color_ramp.elements[0].color = (*a, 1); r.color_ramp.elements[1].position = .74; r.color_ramp.elements[1].color = (*b_, 1); l.new(mx.outputs[0], r.inputs[0]); l.new(r.outputs[0], b.inputs['Base Color'])
    n2 = n.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 26; n2.inputs['Detail'].default_value = 6; l.new(co.outputs['Object'], n2.inputs[0]); rr = n.new('ShaderNodeMapRange'); rr.inputs[1].default_value = .35; rr.inputs[2].default_value = .7; rr.inputs[3].default_value = rough * .75; rr.inputs[4].default_value = min(1, rough * 1.7); l.new(n2.outputs[0], rr.inputs[0]); l.new(rr.outputs[0], b.inputs['Roughness'])
    bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .16; bp.inputs['Distance'].default_value = .002; l.new(mx.outputs[0], bp.inputs['Height']); l.new(bp.outputs[0], b.inputs['Normal']); return m
def bx(name, c, s, m, bev=.006, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c, rotation=rot); o = bpy.context.object; o.name = name; o.scale = s; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bev: b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 3; [setattr(p, 'use_smooth', True) for p in o.data.polygons]
    o.data.materials.append(m); return o
def lathe(name, prof, m, loc, seg=72):
    v = []; f = []
    for i in range(seg):
        a = i / seg * math.tau; v += [(r * math.cos(a), r * math.sin(a), z) for r, z in prof]
    n = len(prof)
    for i in range(seg):
        for j in range(n - 1): a = i * n + j; b = ((i + 1) % seg) * n + j; f.append((a, b, b + 1, a + 1))
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.validate(); o = link(bpy.data.objects.new(name, me)); o.location = loc; o.data.materials.append(m); [setattr(p, 'use_smooth', True) for p in me.polygons]; return o
DARK = wood('panel', (.030, .012, .0055), (.115, .048, .019), (1.2, 1.2, 9)); FRAME = wood('frame', (.050, .019, .008), (.17, .073, .028), (9, 1.2, 1.2) , .30); TABLE = wood('table', (.055, .022, .010), (.20, .092, .038), (1.1, 8, 8), .30, .6)
BRASS, bt, bb = mat('brass', (.62, .42, .17), .30, 1.); NICKEL, _, _ = mat('nickel', (.62, .59, .53), .26, 1.)
# стена с проёмом
zt, zb = CZ + PH / 2, CZ - PH / 2
bx('under', (0, .03, zb / 2 - .03), (4.6, .06, zb - .06), DARK); bx('over', (0, .03, zt + .5), (4.6, .06, 1.0), DARK)
for sx in (-1, 1): bx('side', (sx * (PW / 2 + .6), .03, CZ), (1.2, .06, PH + .1), DARK)
f = .058
for z in (zt + f / 2 - .004, zb - f / 2 + .004): bx('fr', (0, -.012, z), (PW + 2 * f, .075, f), FRAME, .014)
for sx in (-1, 1): bx('fr', (sx * (PW / 2 + f / 2 - .004), -.012, CZ), (f, .075, PH + .02), FRAME, .014)
bx('seal', (0, .022, zb + .004), (PW, .02, .014), mat('rub', (.01, .01, .01), .6)[0], .004)
bpy.ops.mesh.primitive_cylinder_add(radius=.0085, depth=PW + .06, location=(0, -.075, zt - .055), rotation=(0, math.pi / 2, 0)); bpy.context.object.data.materials.append(BRASS)
# стекло
m = bpy.data.materials.new('glass'); m.use_nodes = True; t = m.node_tree; n, l = t.nodes, t.links; n.clear()
o_ = n.new('ShaderNodeOutputMaterial'); uv = n.new('ShaderNodeTexCoord')
fi = n.new('ShaderNodeTexImage'); fi.image = bpy.data.images.load('/tmp/fog.png'); fi.image.colorspace_settings.name = 'Non-Color'; hi = n.new('ShaderNodeTexImage'); hi.image = bpy.data.images.load('/tmp/hgt.png'); hi.image.colorspace_settings.name = 'Non-Color'
l.new(uv.outputs['UV'], fi.inputs[0]); l.new(uv.outputs['UV'], hi.inputs[0]); bp = n.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .0015; l.new(hi.outputs[0], bp.inputs['Height'])
tr = n.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (.86, .90, .90, 1); gl = n.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value = .035; l.new(bp.outputs[0], gl.inputs['Normal']); fr = n.new('ShaderNodeFresnel'); fr.inputs[0].default_value = 1.42
clear = n.new('ShaderNodeMixShader'); l.new(fr.outputs[0], clear.inputs[0]); l.new(tr.outputs[0], clear.inputs[1]); l.new(gl.outputs[0], clear.inputs[2])
rf = n.new('ShaderNodeBsdfRefraction'); rf.inputs['Roughness'].default_value = .42; rf.inputs['IOR'].default_value = 1.12; rf.inputs[0].default_value = (.80, .84, .85, 1); df = n.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value = (.60, .64, .66, 1); tl = n.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (.60, .66, .70, 1)
m1 = n.new('ShaderNodeMixShader'); m1.inputs[0].default_value = .5; l.new(df.outputs[0], m1.inputs[1]); l.new(tl.outputs[0], m1.inputs[2]); m2 = n.new('ShaderNodeMixShader'); m2.inputs[0].default_value = .45; l.new(rf.outputs[0], m2.inputs[1]); l.new(m1.outputs[0], m2.inputs[2])
fin = n.new('ShaderNodeMixShader'); l.new(fi.outputs[0], fin.inputs[0]); l.new(clear.outputs[0], fin.inputs[1]); l.new(m2.outputs[0], fin.inputs[2]); l.new(fin.outputs[0], o_.inputs[0])
def quad(name, w, h, loc, mm):
    me = bpy.data.meshes.new(name); me.from_pydata([(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [], [(0, 1, 2, 3)]); u_ = me.uv_layers.new(); [setattr(u_.data[i], 'uv', c) for i, c in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)])]; o = link(bpy.data.objects.new(name, me)); o.location = loc; me.materials.append(mm); return o
quad('pane', PW, PH, (0, .035, CZ), m)
m = bpy.data.materials.new('night'); m.use_nodes = True; t = m.node_tree; n, l = t.nodes, t.links; n.clear(); e = n.new('ShaderNodeEmission'); im = n.new('ShaderNodeTexImage'); im.image = bpy.data.images.load('/tmp/out.png'); im.extension = 'EXTEND'; l.new(im.outputs[0], e.inputs[0]); e.inputs[1].default_value = 1.25; o_ = n.new('ShaderNodeOutputMaterial'); l.new(e.outputs[0], o_.inputs[0]); quad('night', 7.2, 3.6, (0, 3.0, CZ + .22), m)
# занавески
CL, ct, cb = mat('cloth', (.44, .40, .33), .9); cb.inputs['Sheen Weight'].default_value = .3; nn = ct.nodes.new('ShaderNodeTexNoise'); nn.inputs['Scale'].default_value = 420; bb2 = ct.nodes.new('ShaderNodeBump'); bb2.inputs['Strength'].default_value = .25; bb2.inputs['Distance'].default_value = .001; ct.links.new(nn.outputs[0], bb2.inputs['Height']); ct.links.new(bb2.outputs[0], cb.inputs['Normal']); cb.inputs['Transmission Weight'].default_value = 0.
tl = ct.nodes.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (.36, .33, .28, 1); mx = ct.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .35; ct.links.new(cb.outputs[0], mx.inputs[1]); ct.links.new(tl.outputs[0], mx.inputs[2]); ct.links.new(mx.outputs[0], ct.nodes['Material Output'].inputs[0])
def curtain(x0, x1, seed, tie):
    r = random.Random(seed); nx, nz = 220, 90; v = []; fs = []; z1, z0 = zt - .045, zb + .05
    ph = [r.uniform(0, 6) for _ in range(4)]
    for j in range(nz + 1):
        tz = j / nz; z = z1 + (z0 - z1) * tz; pinch = 1 - .56 * math.exp(-((tz - .70) / .20) ** 2); amp = .017 + .010 * tz
        for i in range(nx + 1):
            s = i / nx; xx_ = tie + (x0 + (x1 - x0) * s - tie) * pinch; y = -.075 + amp * math.sin(s * 44 + ph[0] + .5 * math.sin(tz * 3 + ph[1])) + .006 * math.sin(s * 101 + ph[2] + tz * 4); v.append((xx_, y, z + .006 * math.sin(s * 30 + ph[3]) * tz))
    for j in range(nz):
        for i in range(nx): a = j * (nx + 1) + i; fs.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new('cur'); me.from_pydata(v, [], fs); me.materials.append(CL); [setattr(p, 'use_smooth', True) for p in me.polygons]; link(bpy.data.objects.new('cur', me))
    bx('tie', (tie + (x0 + x1 - 2 * tie) * .5 * .44, -.078, z1 + (z0 - z1) * .70), (abs(x1 - x0) * .46, .062, .022), mat('tie', (.20, .035, .02), .8)[0], .01)
cw = .20 if WIDE else .13; VX = 1.13 if WIDE else .865      # край видимого
curtain(-VX - .10, -VX + cw * .62, 3, -VX - .06); curtain(VX + .10, VX - cw * .62, 5, VX + .06)
# столик, подстаканник, лампа
TZ = .80 if WIDE else .72
bx('top', (0, -.30, TZ), (2.0 if WIDE else 1.7, .56, .032), TABLE, .010); bx('lip', (0, -.582, TZ), (2.0 if WIDE else 1.7, .008, .036), NICKEL, .003)
def tea(x, y):
    z = TZ + .016
    def thin(name, tint, body):        # стекло без преломления: свет лампы проходит насквозь
        g = bpy.data.materials.new(name); g.use_nodes = True; q = g.node_tree; q.nodes.clear(); N = q.nodes.new; o1 = N('ShaderNodeOutputMaterial'); a1 = N('ShaderNodeBsdfTransparent'); a1.inputs[0].default_value = (*tint, 1); b1 = N('ShaderNodeBsdfGlossy'); b1.inputs['Roughness'].default_value = .04; f1 = N('ShaderNodeLayerWeight'); f1.inputs[0].default_value = .22
        m1_ = N('ShaderNodeMixShader'); q.links.new(f1.outputs['Facing'], m1_.inputs[0]); q.links.new(a1.outputs[0], m1_.inputs[1]); q.links.new(b1.outputs[0], m1_.inputs[2]); last = m1_
        if body: tr_ = N('ShaderNodeBsdfTranslucent'); tr_.inputs[0].default_value = (*body, 1); m2_ = N('ShaderNodeMixShader'); m2_.inputs[0].default_value = .55; q.links.new(m1_.outputs[0], m2_.inputs[1]); q.links.new(tr_.outputs[0], m2_.inputs[2]); last = m2_
        q.links.new(last.outputs[0], o1.inputs[0]); return g
    G = thin('tg', (.93, .95, .94), None)
    lathe('glass', [(0, .006), (.029, .006), (.0305, .02), (.034, .112), (.0325, .112), (.029, .022), (.0, .018)], G, (x, y, z))
    T = thin('tea', (.62, .20, .035), (.80, .26, .04))
    lathe('tea', [(0, .0195), (.0286, .0225), (.0312, .082), (0, .082)], T, (x, y, z))
    # ажурный подстаканник
    prof = [(.041, .0), (.043, .004), (.036, .009), (.0355, .013)]; lathe('foot', [(0, 0)] + prof + [(0, .013)], NICKEL, (x, y, z))
    for zz, r in ((.016, .0355), (.044, .0365), (.066, .0375)): lathe('ring', [(r + .0022 * math.cos(a), zz + .0022 * math.sin(a)) for a in np.linspace(0, math.tau, 9)], NICKEL, (x, y, z))
    cu = bpy.data.curves.new('lace', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .0013; cu.bevel_resolution = 2; cu.materials.append(NICKEL)
    for k in range(12):
        for sg in (-1, 1):
            sp = cu.splines.new('POLY'); P = []
            for q_ in range(13): s = q_ / 12; a = (k + .5 * sg * math.sin(s * math.pi) * 1.0) / 12 * math.tau; r = .0357 + .0018 * s; P.append((r * math.cos(a), r * math.sin(a), .016 + .050 * s, 1))
            sp.points.add(len(P) - 1); [setattr(p, 'co', c) for p, c in zip(sp.points, P)]
    sp = cu.splines.new('BEZIER'); hp = [(.037, .064), (.066, .062), (.070, .040), (.052, .022), (.037, .020)]; sp.bezier_points.add(4); ha = -.5
    for p, (r, zz) in zip(sp.bezier_points, hp): p.co = (r * math.cos(ha), r * math.sin(ha), zz); p.handle_left_type = p.handle_right_type = 'AUTO'; p.radius = 2.4
    link(bpy.data.objects.new('lace', cu)).location = (x, y, z)
    bpy.ops.mesh.primitive_cylinder_add(radius=.0014, depth=.15, location=(x + .008, y - .004, z + .093), rotation=(.12, .24, 0)); bpy.context.object.data.materials.append(NICKEL)
tx = -.43 if WIDE else -.36; tea(tx, -.36)
lx, ly = (-.72, -.19) if WIDE else (-.60, -.17); z = TZ + .016
lathe('lb', [(0, 0), (.062, 0), (.064, .006), (.050, .014), (.016, .022), (.009, .034), (.008, .17), (.013, .176), (.013, .19), (0, .192)], BRASS, (lx, ly, z))
SH, st_, sb = mat('shade', (.40, .33, .19), .8); tl = st_.nodes.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (.44, .335, .135, 1); mx = st_.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .62; st_.links.new(sb.outputs[0], mx.inputs[1]); st_.links.new(tl.outputs[0], mx.inputs[2]); st_.links.new(mx.outputs[0], st_.nodes['Material Output'].inputs[0])
lathe('shade', [(.092, .152), (.088, .168), (.056, .262), (.0555, .264), (.0865, .168), (.0905, .153)], SH, (lx, ly, z)); lathe('trim', [(.0935, .150), (.0945, .156), (.092, .158), (.090, .152)], BRASS, (lx, ly, z))
def light(kind, loc, energy, col, **kw):
    d = bpy.data.lights.new(kind, kind); d.energy = energy; d.color = col; [setattr(d, a, b) for a, b in kw.items()]; o = link(bpy.data.objects.new(kind, d)); o.location = loc; o.visible_camera = o.visible_glossy = o.visible_transmission = kind == 'POINT'; return o
light('POINT', (lx, ly, z + .205), 12, (1., .71, .38), shadow_soft_size=.016)
a = light('AREA', (.5, -1.5, 2.35), 9, (1., .66, .36), size=.5); a.rotation_euler = (math.radians(34), 0, 0)
a = light('AREA', (.75, 1.6, 2.5), 15, (.56, .76, 1.), size=1.6); a.rotation_euler = Vector((.35, 1.6, 1.3)).to_track_quat('Z', 'Y').to_euler()
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.010, .013, .017, 1)
# камера
cd = bpy.data.cameras.new('c'); cam = link(bpy.data.objects.new('c', cd)); sc.camera = cam; cd.sensor_width = 36
if WIDE: cam.location = (0, -1.72, 1.27); aim = Vector((0, 0, 1.17)); cd.lens = 27.5
else: cam.location = (0, -1.72, 1.24); aim = Vector((0, 0, 1.165)); cd.lens = 34
cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler(); cd.dof.use_dof = True; cd.dof.focus_distance = 1.74; cd.dof.aperture_fstop = 3.2
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .05; cy.adaptive_min_samples = 16; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 10; cy.transparent_max_bounces = 24; cy.sample_clamp_indirect = 4; cy.caustics_reflective = False; cy.caustics_refractive = False
sc.render.resolution_x, sc.render.resolution_y = int(W * K), int(H * K); sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .35
sc.render.filepath = '/tmp/raw.png'; bpy.ops.render.render(write_still=True)
# плёнка: чуть зерна, ореол вокруг лампы, тёмные края
im = np.asarray(Image.open('/tmp/raw.png').convert('RGB')).astype('f4') / 255; h, w = im.shape[:2]
hl = np.clip(im - .72, 0, 1) * np.array([1.2, .75, .45]); g = np.asarray(Image.fromarray((np.clip(hl, 0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(w * .022))).astype('f4') / 255; im = im + g * .9
yy, xx = np.mgrid[0:h, 0:w]; r = np.hypot((xx / w - .5) * 1.0, (yy / h - .5) * .9); im *= (1 - .55 * np.clip((r - .30) / .42, 0, 1) ** 1.6)[..., None]
gr = rng.normal(0, 1, (h, w)); gr = np.asarray(Image.fromarray(((gr * 24) + 128).clip(0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(.6))).astype('f4') / 255 - .5; im += gr[..., None] * .085 * (1 - .5 * im.mean(-1, keepdims=True))
o = Image.fromarray((np.clip(im, 0, 1) * 255).astype('u1')); o.save(OUT)
if not OUT.endswith('webp'): o.save(OUT.rsplit('.', 1)[0] + '.webp', quality=84, method=6)
