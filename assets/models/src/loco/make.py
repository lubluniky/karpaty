"""Паровоз целиком: python make.py shot [ракурс,…] [ширина] [лучи]  |  python make.py export [карта света] [лучи]
На карте: assets/models/src/kit/gpu loco 'python assets/models/src/loco/make.py shot front,driver'"""
import sys, os, math, time; sys.path.insert(0, os.path.abspath(__file__).rsplit("/loco/", 1)[0])
import bpy, numpy as np
from mathutils import Vector, Matrix
from kit import bl
from loco import prims, cab, dials, tiny
from loco.prims import B, OBJ
OUT = os.path.abspath(__file__).split("/assets/")[0] + "/out"; os.makedirs(OUT, exist_ok=True)
def nz(p, f, s=0.): x, y, z = (p * f).T; return .5 + .5 * (np.sin(x * 1.7 + np.sin(y * 1.3 + s) * 1.9 + s) * np.sin(z * 1.9 + np.sin(x * .9 - s) * 1.7) * .6 + np.sin(y * 2.7 + np.sin(z * 2.3 + s) * 1.2) * .4)
def sm(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def grime(p, n):
    """Копоть под потолком и над топкой, грязь у пола, подтёки, рыжина внизу. Множитель цвета."""
    y = p[:, 1]; k = np.ones((len(p), 3)); a = nz(p, 3.1, .4); b = nz(p, 9., 2.); soot = sm(y, 2.35, 3.25) * (.30 + .45 * a) * (.55 + .45 * np.exp(-((p[:, 0] / .8) ** 2))) * (1 - .4 * sm(-p[:, 2], 1.6, 3.2)); floor = (1 - sm(y, 1.05, 1.75)) * (.35 + .4 * b); hot = np.exp(-((p[:, 0] / .45) ** 2 + ((y - 2.0) / .55) ** 2 + ((p[:, 2] + 1.0) / .25) ** 2)) * .10
    k *= (1 - np.clip(soot + floor + hot, 0, .82))[:, None]; k *= (1 - .22 * sm(b * a, .3, .7))[:, None]; k[:, 1] *= 1 - .10 * floor; k[:, 2] *= 1 - .22 * floor - .12 * soot; return k
NEAR = {"rust:frame", "boiler:back", "boiler:hot", "iron:hot", "enamel:front", "veneer:board", "enamel"}          # видно в упор: этим кускам карта света гуще
def cull():
    """Убрать грани, которых не видно ни из кабины, ни с подножек, ни через окна: изнанка листов, спрятанное за котлом, низ ящиков."""
    from mathutils.bvhtree import BVHTree; import random, bmesh; t = time.time(); r = random.Random(5); st = [o for o in OBJ if not o["node"] and not o.name.startswith("glass")]; V, F = [], []
    for o in st: k = len(V); V += [v.co.copy() for v in o.data.vertices]; F += [[i + k for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(V, F); HEART = B((0, 2.1, -2.1)); u = r.uniform; P = [(u(-1.0, 1.0), u(1.7, 3.12), u(-3.15, -1.35)) for _ in range(170)] + [(u(-.6, .6), u(1.15, 1.7), u(-2.4, -1.3)) for _ in range(50)] + [(s * u(1.25, 2.6), u(1.5, 2.9), u(-2.4, -1.0)) for s in (1, -1) for _ in range(22)] + [(u(-.4, .4), u(1.5, 2.9), u(-4.4, -3.4)) for _ in range(20)] + [(s * u(.62, 1.04), u(2.2, 2.9), u(-.9, -.4)) for s in (1, -1) for _ in range(12)]; r.shuffle(P); P = [B(p) for p in P]; cut = tot = 0
    for o in st:
        if o.name.startswith("glow"): continue
        me = o.data; dead = []
        for p in me.polygons:
            n, c, tot = p.normal, p.center, tot + 1
            if o.name.startswith("plate") and o["m"].startswith("enamel") and n.dot(HEART - c) > .05: continue      # обшивка внутрь кабины остаётся вся: щель за трубой лучи пропускают
            vs = [me.vertices[i].co for i in p.vertices]; Q = [c] + [c.lerp(v, .82) for v in vs][:8]; ok = False
            # у большой грани край может выглядывать из-за трубы: точки по ней через 6 см
            for a, b in zip(vs, vs[1:] + vs[:1]):
                m = min(12, int(max((a - c).length, (b - c).length) / .06)); Q += [c + (a - c) * (i / m) + (b - c) * (j / m) for i in range(m + 1) for j in range(m + 1 - i) if 0 < i + j] if m > 1 else []
            for e in P:
                if n.dot(e - c) < 1e-4: continue
                for q in Q:
                    d = e - q
                    if tree.ray_cast(q + n * .0006, d.normalized(), d.length)[0] is None: ok = True; break
                if ok: break
            if not ok: dead.append(p.index)
        if dead: b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[i] for i in dead], context="FACES"); b.to_mesh(me); b.free(); cut += len(dead)
    for o in [o for o in st if not len(o.data.polygons)]: OBJ.remove(o); bpy.data.objects.remove(o)
    print(f"не видно {cut} граней из {tot}", round(time.time() - t, 1), flush=True)
STILL = ("mv.valve_", "mv.damper_", "mv.injector_", "mv.handset")          # в игре их не трогают: пусть едут в общей сетке, это десять вызовов
def finish():
    """Фаски применить, развёртка, оттенок и грязь, собрать узлы."""
    for o in OBJ:
        if o["node"].startswith(STILL): o["node"] = ""
        elif o.name.startswith("glass") and not o.name.startswith(("glass.side", "glass.front")): o.name = "glass.cab." + o.name.split(".")[1]       # одно стекло на всё, кроме боковых окон: их бьют
    piv = prims.node.ALL; groups = {}; t = time.time(); dg = bpy.context.evaluated_depsgraph_get(); md = [o for o in OBJ if o.modifiers]; new = [bpy.data.meshes.new_from_object(o.evaluated_get(dg)) for o in md]      # все фаски за один проход
    for o, me in zip(md, new): o.modifiers.clear(); o.data = me
    print("фаски", round(time.time() - t, 1), flush=True); cull(); by = {}
    for o in OBJ: o.data.calc_loop_triangles(); k = (o.name.split(".")[0], o["m"]); by[k] = by.get(k, 0) + len(o.data.loop_triangles)
    print(sorted(by.items(), key=lambda x: -x[1])[:26], flush=True)
    for i, o in enumerate(OBJ):
        k = o.name.split(".")[0]; ly = o.data.materials[0].get("layer") if o.data.materials else None; f = o.get("face")
        if f is not None:
            u = o.data.uv_layers.new(name="UV0"); sd = o.get("side"); xy = [(sd * v.co.y, v.co.z) if sd else (v.co.x, v.co.z) for v in o.data.vertices]
            for l in o.data.loops: u.data[l.index].uv = dials.uv(f, *xy[l.vertex_index])
        elif k not in ("glow", "glass"): bl.boxuv(o, o.get("grain", "auto"), seed=i); bl.paint(o, seed=i, var=.16, fn=grime)
        for l in [l.name for l in o.data.uv_layers if l.name != "UV0"]: o.data.uv_layers.remove(o.data.uv_layers[l])       # у листов из кривых своя развёртка, в игру она уезжала первой
        nm = o["node"] or (o.name.rsplit(".", 1)[0] if o.name.count(".") > 1 else o.name) if k in ("glow", "glass") or o["node"] else "static"
        if k in ("glow", "glass") and not o["node"]: nm = ".".join(o.name.split(".")[:2])
        if o["node"] and k == "glow": nm = o.name
        groups.setdefault(nm, []).append(o)
    for nm, os_ in groups.items():
        if nm == "static":
            for o in os_: o.name = ("static_near:" if o["m"] in NEAR else "s.") + o.name
            continue
        o = bl.join(nm, os_)
        if nm in piv:
            if nm == "mv.firedoor": p = B(piv[nm]); o.data.transform(Matrix.Translation(p) @ Matrix.Rotation(math.radians(-118), 4, "Z") @ Matrix.Translation(-p))      # в покое открыта; закрыть = повернуть на +118° вокруг Y
            bl.origin(o, piv[nm]); o.rotation_euler.x = cab.TILT.get(nm, 0)
    from collections import Counter; c = Counter()
    for o in bpy.data.objects:
        if o.type == "MESH": o.data.calc_loop_triangles(); c["static" if o.name.startswith("s.") else o.name.split(":")[0]] += len(o.data.loop_triangles)
    print("ТРЕУГОЛЬНИКИ", sum(c.values()), c.most_common(14), flush=True)
def special():
    """Материалы для пробы: циферблаты с листа, жар топки."""
    p = dials.sheet(OUT + "/loco-cab-dials.png"); im = bpy.data.images.load(p)
    for m in list(bpy.data.materials):
        if m.name.startswith("dial"): m.use_nodes = True; t = m.node_tree; x = t.nodes.new("ShaderNodeTexImage"); x.image = im; u = t.nodes.new("ShaderNodeUVMap"); u.uv_map = "UV0"; t.links.new(u.outputs[0], x.inputs[0]); b = t.nodes["Principled BSDF"]; t.links.new(x.outputs[0], b.inputs["Base Color"]); b.inputs["Roughness"].default_value = .5
        if m.name.startswith("fire."):
            m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]; n = t.nodes.new("ShaderNodeTexNoise"); g = t.nodes.new("ShaderNodeNewGeometry"); t.links.new(g.outputs["Position"], n.inputs["Vector"]); n.inputs["Scale"].default_value = 17 if m.name == "fire.bed" else 5; n.inputs["Detail"].default_value = 6; r = t.nodes.new("ShaderNodeValToRGB"); t.links.new(n.outputs[0], r.inputs[0]); e = r.color_ramp.elements; e[0].position = .40; e[0].color = (.05, .003, .0002, 1) if m.name == "fire.bed" else (.16, .012, .001, 1); e[1].position = .68; e[1].color = (1, .42, .08, 1) if m.name == "fire.bed" else (.75, .13, .012, 1); t.links.new(r.outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 60 if m.name == "fire.bed" else 16; b.inputs["Base Color"].default_value = (.01, .006, .004, 1)
def lights():
    bl.area("fire.hole", (0, 1.645, -1.045), (0, 1.60, -3), (.32, .24), 60, (1, .38, .09)); bl.lamp("lamp.ceil", (0, 3.10, -2.0), 120, .035, (1, .60, .28)); bl.lamp("lamp.gauge", (1.000, 2.507, -1.125), 3.6, .012, (1, .64, .32))
    c = (.42, .58, .78)
    for s in (1, -1): bl.area("sky.front", (s * .535, 2.76, -.72), (s * .45, 2.2, -2.4), (.90, .60), 1.3, c); bl.area("sky.side", (s * 1.40, 2.3, -1.35), (0, 1.9, -1.5), (.55, .72), 2.0, c); bl.area("sky.door", (s * 1.6, 2.1, -2.0), (0, 1.6, -2.0), (.62, 1.8), 3.2, c)
    bl.area("sky.rear", (0, 2.1, -3.6), (0, 1.6, -2.2), (.72, 1.9), 1.6, c); w = bpy.context.scene.world.node_tree.nodes["Background"]; w.inputs[0].default_value = (.020, .034, .052, 1); w.inputs[1].default_value = .6
# ход подвижного, радианы и метры при 0 и 1; оси игры. Поворот +z ведёт стрелку по часовой, если смотреть вперёд
# лобовые окна для мокрого стекла: рамка проёма, верх у них дугой, точный контур — сетка glass.front; лицом по z, без наклона
PANES = [{"id": n, "mesh": "glass.front", "x": x, "y": 2.785, "z": -.9615, "w": .93, "h": .75} for n, x in (("front_l", .535), ("front_r", -.535))]
MV = {"wood": {"slide": [0, -.50, 0]}, "coal": {"slide": [0, -.72, 0]}, "regulator": {"axis": "z", "from": .42, "to": 0}, "reverser": {"axis": "x", "from": .42, "to": -.42}, "brake": {"axis": "y", "from": 0, "to": -1.6}, "handbrake": {"axis": "y", "from": 0, "to": 9.42}, "whistle": {"slide": [0, -.06, 0]}, "headlight": {"axis": "z", "from": 2.6, "to": 0},
      "needle_boiler": {"axis": "z", "from": -2.356, "to": 2.356}, "needle_brake": {"axis": "z", "from": -2.356, "to": 2.356}, "needle_pipe": {"axis": "z", "from": -2.356, "to": 2.356}, "radio_needle": {"slide": [-.106, 0, 0]}, "firedoor": {"axis": "y", "from": 2.06, "to": 0}, "water_l": {"slide": [0, .20, 0]}, "water_r": {"slide": [0, .20, 0]},
      }
# куда ложится ладонь: рычаг в покое, k = 0. Отсюда же берёт data/train.json
POINTS = {"firebox": [0, 1.64, -1.05], "firedoor_open": [.53, 1.66, -1.42], "firedoor_shut": [-.17, 1.66, -1.15], "throttle": [.32, 2.44, -1.34], "brake": [.72, 2.15, -1.31], "reverser": [.70, 2.08, -1.44], "handbrake": [-.78, 2.04, -1.52], "whistle": [-.50, 2.88, -1.50], "radio": [-.86, 2.05, -1.20], "gauge": [.70, 2.33, -1.08], "lamp": [0, 3.15, -2.0], "headlight_switch": [1.05, 2.98, -1.06],
          "woodbox": [-.72, 1.78, -2.70], "coalbox": [.74, 1.98, -2.75]}
SHOTS = {"eye": ((.30, 2.67, -2.10), (.34, 2.36, 0), 70), "k1": ((.62, 2.67, -1.86), (.535, 2.574, -.86), 67), "front": ((0, 2.67, -2.80), (0, 2.12, -1.0), 72), "driver": ((.50, 2.67, -2.15), (.38, 2.15, -.6), 72), "fireman": ((-.50, 2.67, -2.1), (-.45, 2.1, -.7), 72), "back": ((.1, 2.67, -1.25), (0, 2.0, -3.3), 78), "hole": ((-.12, 2.1, -1.95), (0, 1.74, -1.0), 48), "gauges": ((.05, 2.70, -1.75), (0, 2.66, -1.0), 42), "radio": ((-.55, 2.45, -1.75), (-.86, 2.12, -1.1), 40)}
def scene():
    """Собранная кабина хранится рядом: пока не менялась форма, свет и ракурсы крутим без пересборки."""
    import hashlib; h = hashlib.md5(b"".join(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f), "rb").read() for f in ("prims.py", "cab.py", "dials.py")) + open(bl.__file__, "rb").read() + open(bl.scans.__file__, "rb").read()).hexdigest()[:10]; f = f"/tmp/kit/loco-{h}.blend"; t = time.time(); bl.reset()
    if os.path.exists(f) and sys.argv[1] == "shot": bpy.ops.wm.open_mainfile(filepath=f); bl.C = bpy.context; bl.gpu(bpy.context.scene)
    else: cab.build(); print("детали", round(time.time() - t, 1), flush=True); finish(); bpy.ops.wm.save_as_mainfile(filepath=f)
    print("узлы", round(time.time() - t, 1), flush=True)
scene(); special(); lights(); t0 = time.time()
if sys.argv[1] == "shot":
    W = int(sys.argv[3]) if len(sys.argv) > 3 else 1280
    for k in (sys.argv[2] if len(sys.argv) > 2 else "front").split(","): a, b, f = SHOTS[k]; bl.shot(f"{OUT}/loco-{k}.png", a, b, f, (W, W * 9 // 16), int(sys.argv[4]) if len(sys.argv) > 4 else 96, float(os.environ.get("EV", "0.6")))
elif sys.argv[1] == "export":
    import subprocess; tiny.install(); K, env = bl.scans.ktx(); d = OUT + "/loco-cab-dials"
    job = subprocess.Popen([K, "create", "--format", "R8G8B8_SRGB", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", "1.5", "--zstd", "18", d + ".png", d + ".ktx2"], env=env)
    bl.export(os.path.abspath(OUT + "/loco-cab"), lm=int(sys.argv[2]) if len(sys.argv) > 2 else 1024, samples=int(sys.argv[3]) if len(sys.argv) > 3 else 256, density=lambda o: 1.7 if o.name.startswith("static_near") else 1., extras={"panes": PANES, "mv": MV, "points": POINTS, "gauges": {"needle_boiler": 16, "needle_brake": 6, "needle_pipe": 10}}); print("циферблаты", job.wait())
print("всего", round(time.time() - t0, 1))
