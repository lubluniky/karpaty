"""Подложка для проверки HUD: ночной ельник от первого лица, свой фонарь, позади поезд. python forest.py out.png [доля] [лучи]"""
import sys, math, random
import numpy as np
from PIL import Image, ImageFilter
import bpy
from mathutils import Vector, noise
OUT = sys.argv[1]; K = float(sys.argv[2]) if len(sys.argv) > 2 else 1.; SPP = int(sys.argv[3]) if len(sys.argv) > 3 else 64
W, H = 1824, 1274; R = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
def link(o): sc.collection.objects.link(o); return o
def mat(name, c1, c2=None, scale=8, rough=.8, emit=None, sx=(1, 1, 1), bump=.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c1, 1); b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*c1, 1); b.inputs['Emission Strength'].default_value = emit
    if c2:
        co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = sx; t.links.new(co.outputs['Object'], mp.inputs[0]); n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 8; n.inputs['Roughness'].default_value = .68; t.links.new(mp.outputs[0], n.inputs[0]); r = t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .36; r.color_ramp.elements[1].position = .66; r.color_ramp.elements[0].color = (*c1, 1); r.color_ramp.elements[1].color = (*c2, 1); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs['Base Color'])
        if bump: bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .02; t.links.new(n.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], b.inputs['Normal'])
    return m
def mesh(name, v, f, m, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(m); o = link(bpy.data.objects.new(name, me))
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o
def gz(x, y): return .35 * noise.noise(Vector((x * .13, y * .13, 0))) + .10 * noise.noise(Vector((x * .6, y * .6, 3)))
SOIL = mat('soil', (.018, .013, .009), (.075, .066, .032), 5, .9, bump=.6); BARK = mat('bark', (.018, .013, .010), (.13, .098, .076), 9, .85, sx=(3, 3, .7), bump=.9); TWIG = mat('twig', (.05, .038, .030)); NEED = mat('need', (.014, .030, .016), (.040, .066, .030), 3); GRASS = mat('grass', (.085, .085, .035), (.17, .135, .06), 4)
n = 150; v = []; f = []
for j in range(n + 1):
    for i in range(n + 1): x = -30 + 60 * i / n; y = -3 + 50 * (j / n) ** 1.5; v.append((x, y, gz(x, y) + .03 * noise.noise(Vector((x * 3, y * 3, 1)))))
for j in range(n):
    for i in range(n): a = j * (n + 1) + i; f.append((a, a + 1, a + n + 2, a + n + 1))
mesh('ground', v, f, SOIL, True)
# стволы и сухие нижние ветки
fixed = [(-1.9, 4.2, .21), (1.75, 3.4, .24), (2.9, 7.2, .20), (-3.6, 7.6, .22), (.95, 9.5, .17), (-.9, 12.5, .19), (4.6, 10.5, .22), (-5.6, 5.2, .24), (5.4, 5.4, .23)]
pts = list(fixed)
while len(pts) < 105:
    x, y = R.uniform(-22, 22), R.uniform(6, 42)
    if abs(x - .05 * y) < .9 + .02 * y and y < 20: continue
    if all((x - a) ** 2 + (y - b) ** 2 > 1.9 for a, b, _ in pts) and not (x < -3 and 15 < y < 24): pts.append((x, y, R.uniform(.11, .24)))
tv, tf, wv, wf, nv, nf = [], [], [], [], [], []
def stick(a, b, ra, rb, V, F):
    d = (b - a).normalized(); u = d.orthogonal().normalized(); w = d.cross(u); k = len(V)
    for p, r in ((a, ra), (b, rb)):
        for q in range(3): t = q * 2.0944; V.append(tuple(p + (u * math.cos(t) + w * math.sin(t)) * r))
    for q in range(3): F.append((k + q, k + (q + 1) % 3, k + 3 + (q + 1) % 3, k + 3 + q))
def bough(o, d, L, dens):
    p = o.copy(); seg = 7
    for s in range(seg):
        q = p + d * (L / seg) + Vector((0, 0, -.035 * L * s / seg)); stick(p, q, .010 * (1 - s / seg) + .003, .010 * (1 - (s + 1) / seg) + .002, wv, wf)
        for _ in range(dens):
            t = R.random(); c = p.lerp(q, t); sd = Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-.9, .1))).normalized(); e = c + (sd * .7 + d * .5) * R.uniform(.05, .13) * (1.2 - s / seg); w_ = sd.cross(d).normalized() * .0045; k = len(nv); nv.extend([tuple(c - w_), tuple(c + w_), tuple(e)]); nf.append((k, k + 1, k + 2))
        p = q
for i, (x, y, r) in enumerate(pts):
    z = gz(x, y) - .1; lean = (R.uniform(-.02, .02), R.uniform(-.02, .02)); S = 18; k0 = len(tv); hs = [0, .12, .3, .6, 1.2, 2.2, 3.4, 5, 7, 9.5]
    for h in hs:
        rr = r * (1 + .75 * math.exp(-h * 5)) * (1 - h * .035)
        for a in range(S): t = a / S * math.tau; q = rr * (1 + .10 * noise.noise(Vector((math.cos(t) * 2 + i, math.sin(t) * 2, h * 1.1))) + .16 * math.exp(-h * 6) * math.sin(t * 5 + i)); tv.append((x + lean[0] * h + q * math.cos(t), y + lean[1] * h + q * math.sin(t), z + h))
    for j in range(len(hs) - 1):
        for a in range(S): b = (a + 1) % S; tf.append((k0 + j * S + a, k0 + j * S + b, k0 + (j + 1) * S + b, k0 + (j + 1) * S + a))
    for _ in range(46 if y < 16 else 22):
        h = R.uniform(1.0, 6.5); t = R.uniform(0, math.tau); L = R.uniform(.25, 1.15) * (.7 + .1 * h); o = Vector((x + lean[0] * h, y + lean[1] * h, z + h)); d = Vector((math.cos(t), math.sin(t), R.uniform(-.55, .05))).normalized(); p = o + d * r * .8; q = p + d * L * .6; e = q + (d + Vector((R.uniform(-.3, .3), R.uniform(-.3, .3), -.35))) * L * .45; stick(p, q, .011, .006, wv, wf); stick(q, e, .006, .002, wv, wf)
        for _ in range(3): c = p.lerp(q, R.uniform(.3, 1)); s2 = (d + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-.6, .1)))).normalized() * L * R.uniform(.15, .4); stick(c, c + s2, .004, .0015, wv, wf)
    if y < 26:
        for _ in range(9): h = R.uniform(3.4, 6.2); t = R.uniform(0, math.tau); bough(Vector((x, y, z + h)), Vector((math.cos(t), math.sin(t), -.25)).normalized(), R.uniform(.9, 1.9), 60 if y < 14 else 24)
for x, y, h in ((-2.9, 5.9, 1.7), (3.6, 5.3, 1.3), (1.9, 11.5, 2.1), (-6.2, 9.8, 2.6), (6.8, 9.0, 2.4)):
    z = gz(x, y); stick(Vector((x, y, z)), Vector((x, y, z + h)), .025, .004, wv, wf)
    for k in range(int(h * 26)): t = k * 2.4; u = k / (h * 26); bough(Vector((x, y, z + h * (.06 + .92 * u))), Vector((math.cos(t), math.sin(t), .10 - .35 * (1 - u))).normalized(), h * .42 * (1 - u) + .06, int(26 * (1 - u)) + 8)
mesh('trunks', tv, tf, BARK, True); mesh('twigs', wv, wf, TWIG); mesh('needles', nv, nf, NEED)
gv, gf = [], []
for _ in range(26000):
    y = 1.2 + 17 * R.random() ** 1.7; x = R.uniform(-1, 1) * (2.2 + y * .85)
    if noise.noise(Vector((x * .5, y * .5, 9))) < -.02: continue
    z = gz(x, y); h = R.uniform(.05, .24); t = R.uniform(0, math.tau); l_ = R.uniform(.02, .12); w_ = .0035; k = len(gv); a, b = math.cos(t), math.sin(t); gv += [(x - w_ * b, y + w_ * a, z), (x + w_ * b, y - w_ * a, z), (x + a * l_ * .4, y + b * l_ * .4, z + h * .7), (x + a * l_, y + b * l_, z + h)]; gf += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
mesh('grass', gv, gf, GRASS)
# поезд: тёмный вагон и тёплые окна
CAR = mat('car', (.022, .030, .028), (.040, .030, .022), 2, .5); WIN = mat('win', (1., .60, .26), emit=7.5); emp = bpy.data.objects.new('train', None); link(emp); emp.location = (-7.4, 19, gz(-7, 19)); emp.rotation_euler = (0, 0, .16)
def bx(c, s, m, p=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=c); o = bpy.context.object; o.scale = s; o.data.materials.append(m); o.parent = p; return o
bx((0, 0, 1.9), (15, 2.5, 2.2), CAR, emp); bx((0, 0, 3.15), (15.3, 2.2, .35), CAR, emp); bx((0, 0, .75), (15, 1.8, .3), CAR, emp)
for i in range(8):
    if i != 5: bx((-6.3 + i * 1.8, -1.27, 2.15), (1.0, .03, .78), WIN, emp)
    if i != 5: bx((-6.3 + i * 1.8, -1.29, 2.15), (.04, .03, .78), CAR, emp)
for i in range(6): bpy.ops.mesh.primitive_cylinder_add(radius=.42, depth=.12, location=(-6.2 + i * 2.5 - (.9 if i % 2 else 0), -1.0, .42), rotation=(math.pi / 2, 0, 0)); bpy.context.object.parent = emp; bpy.context.object.data.materials.append(CAR)
# стоят: серая одежда, лица стёрты
CLO = mat('clo', (.10, .10, .098), (.17, .165, .155), 7, .95); FACE = mat('face', (.46, .45, .42), rough=.75)
def person(x, y, h, yaw, tilt):
    z = gz(x, y); s = h / 1.75; e = bpy.data.objects.new('p', None); link(e); e.location = (x, y, z); e.rotation_euler = (0, 0, yaw); e.scale = (s, s, s); mb = bpy.data.metaballs.new('mb'); mb.resolution = .035; mb.threshold = .5
    def b(p, r, sx=1, sy=1, sz=1): q = mb.elements.new(type='ELLIPSOID'); q.co = p; q.radius = r * 1.75; q.size_x, q.size_y, q.size_z = sx, sy, sz
    for t in np.linspace(0, 1, 7): b((0, 0, .82 + .56 * t), .155 + .035 * t, 1.15, .75, 1); b((.10, 0, .05 + .75 * t), .085 + .025 * t); b((-.10, 0, .05 + .75 * t), .085 + .025 * t); b((.245 + .02 * (1 - t), .01, .60 + .78 * t), .058 + .014 * t); b((-.245 - .02 * (1 - t), .01, .60 + .78 * t), .058 + .014 * t)
    o = link(bpy.data.objects.new('mbo' + str(x), mb)); o.parent = e; o.data.materials.append(CLO)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.105, location=(tilt * .10, -.015, 1.615), segments=32, ring_count=20); q = bpy.context.object; q.scale = (.80, .92, 1.16); q.rotation_euler = (0, tilt, 0); q.parent = e; q.data.materials.append(FACE); [setattr(p, 'use_smooth', True) for p in q.data.polygons]
person(.32, 13.6, 1.82, .05, .0); person(3.75, 14.2, 1.7, -.2, .30); person(-2.35, 16.5, 1.9, .1, -.1); person(5.9, 17.5, 1.75, .0, .1)
def light(kind, loc, e, c, rot=None, **kw): d = bpy.data.lights.new(kind, kind); d.energy = e; d.color = c; [setattr(d, a, b) for a, b in kw.items()]; o = link(bpy.data.objects.new(kind, d)); o.location = loc; o.rotation_euler = rot or (0, 0, 0); return o
cam_z = gz(0, 0) + 1.62; cd = bpy.data.cameras.new('c'); cam = link(bpy.data.objects.new('c', cd)); sc.camera = cam; cam.location = (0, 0, cam_z); cd.sensor_fit = 'VERTICAL'; cd.angle = math.radians(64); aim = Vector((.25, 10, cam_z - .55)); cam.rotation_euler = (aim - cam.location).to_track_quat('-Z', 'Y').to_euler()
o = light('SPOT', (.26, .1, cam_z - .28), 1500, (1., .92, .78), spot_size=math.radians(40), spot_blend=.75, shadow_soft_size=.02); o.rotation_euler = (Vector((.35, 10, cam_z - .75)) - o.location).to_track_quat('-Z', 'Y').to_euler()
light('SUN', (0, 0, 20), .10, (.55, .74, 1.), rot=(math.radians(-48), math.radians(18), 0), angle=.05)
for i in range(3): light('POINT', (-11 + i * 4.2, 16.6 + i * .7, 2.6), 60, (1., .58, .26), shadow_soft_size=.4)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 22, 6)); o = bpy.context.object; o.scale = (70, 52, 16); m = bpy.data.materials.new('fog'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); q = t.nodes.new('ShaderNodeVolumeScatter'); q.inputs['Density'].default_value = .034; q.inputs['Anisotropy'].default_value = .35; q.inputs[0].default_value = (.80, .88, .95, 1); u = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(q.outputs[0], u.inputs['Volume']); o.data.materials.append(m)
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.018, .028, .040, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .8
sc.render.engine = 'CYCLES'; cy = sc.cycles; cy.device = 'CPU'; cy.samples = SPP; cy.adaptive_threshold = .06; cy.adaptive_min_samples = 16; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 4; cy.volume_bounces = 0; cy.sample_clamp_indirect = 3; cy.sample_clamp_direct = 20
sc.render.resolution_x, sc.render.resolution_y = int(W * K), int(H * K); sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .3; sc.render.filepath = '/tmp/f.png'; bpy.ops.render.render(write_still=True)
im = np.asarray(Image.open('/tmp/f.png').convert('RGB')).astype('f4') / 255; h, w = im.shape[:2]; rng = np.random.default_rng(3); hl = np.clip(im - .7, 0, 1) * np.array([1.2, .8, .5]); im += np.asarray(Image.fromarray((hl.clip(0, 1) * 255).astype('u1')).filter(ImageFilter.GaussianBlur(w * .02))).astype('f4') / 255 * .9
yy, xx = np.mgrid[0:h, 0:w]; r = np.hypot(xx / w - .5, (yy / h - .5) * .9); im *= (1 - .5 * np.clip((r - .3) / .42, 0, 1) ** 1.5)[..., None]; g = np.asarray(Image.fromarray((rng.normal(0, 24, (h, w)) + 128).clip(0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(.6))).astype('f4') / 255 - .5; im += g[..., None] * .085
o = Image.fromarray((im.clip(0, 1) * 255).astype('u1')); o.save(OUT); o.save(OUT.rsplit('.', 1)[0] + '.webp', quality=80, method=6)
