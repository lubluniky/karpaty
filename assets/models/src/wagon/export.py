"""Вагон в игру: glb + карта света. [CAR=shop] python export.py [размер карты] [лучи] [куда]
Запекание в Blender тратит полминуты на канал независимо от лучей, поэтому каналы печём четырьмя процессами сразу (CHAN=lamp|sky|fire|ao)."""
import sys, os, subprocess, numpy as np; from kit import bl, scans; from wagon import look; import bpy; car = look.which()
a = sys.argv[1:] + ["1024", "64", "out/wagon" + ("" if car.__name__ == "wagon.car" else "-" + car.__name__.split(".")[1])][len(sys.argv) - 1:]; CH = os.environ.get("CHAN"); ALL = ("lamp", "sky", "fire", "ao"); tmp = lambda c: f"{scans.TMP}/wagon-{os.path.basename(a[2])}-{c}.npy"
def channel(obs, S, n, ch):
    s = bpy.context.scene; j = bl.join("tmp.bake", [bl.copy(o) for o in obs]); img = bpy.data.images.new("bake", S, S, float_buffer=True, alpha=False)
    for o in obs: o.hide_render = True
    for m in j.data.materials:
        t = m.node_tree; b = t.nodes.get("Principled BSDF"); [t.links.remove(l) for l in list(b.inputs["Normal"].links)]; i = t.nodes.new("ShaderNodeTexImage"); i.image = img; t.nodes.active = i
    j.data.uv_layers.active = j.data.uv_layers["UV1"]; bpy.ops.object.select_all(action="DESELECT"); j.select_set(True); bpy.context.view_layer.objects.active = j; s.cycles.samples = n; s.cycles.max_bounces = 6; s.cycles.use_denoising = False; s.render.bake.margin = 6; s.render.bake.margin_type = "EXTEND"
    for o in bpy.data.objects:
        if o.type == "LIGHT":
            o.hide_render = not o.name.startswith(ch + "."); k = float(np.dot(o.data.color, (.3, .55, .15))); o.data.color = (1, 1, 1); o.data.energy *= k
        elif o.name.startswith("glow."): o.hide_render = True
    if ch != "sky": s.world.node_tree.nodes["Background"].inputs[1].default_value = 0
    if ch == "ao": bpy.ops.object.bake(type="AO", use_clear=True)
    else: bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True)
    p = np.empty(S * S * 4, np.float32); img.pixels.foreach_get(p); np.save(tmp(ch), p.reshape(S, S, 4)[::-1, :, :3] @ np.array([.3, .55, .15], np.float32))
def bake(obs, S, n=64):
    if CH: channel(obs, S, n, CH); bl.log("запечён", CH); os._exit(0)
    for q in kids: assert q.wait() == 0, "канал не запёкся"
    E = np.dstack([np.load(tmp(c)) for c in ALL]); print('свет p50/p90/p99/p99.7', *[np.round(np.percentile(E[..., i], (50, 90, 99, 99.7)), 4) for i in range(3)])
    E[..., 0] = np.minimum(E[..., 0], CAP); return E      # у самого плафона света в десятки раз больше, без потолка на всё остальное не хватит ступеней
CAP = 4.
GAIN = (1.5, 1, 3)      # во сколько раз лампы, улица и огонь в игре ярче, чем в Blender: карта хранит только рассеянный свет, блики рисует движок и не все. Выбрано по index.html?spot=wagon при uBake = 1
kids = [] if CH else [subprocess.Popen([sys.executable, *sys.argv], env={**os.environ, "CHAN": c}, stdout=subprocess.DEVNULL) for c in ALL]
bl.reset(); M = car.build(); print("вывернуто", M.wrong()); M.pack(int(a[0])); bl.uv1 = lambda *a, **k: None; bl.bake = bake; M.build(look.mat, getattr(car, "tint", look.tint)); look.lights(car.LAMPS, **({"fire": car.FIRE} if hasattr(car, "FIRE") else {})); look.outside(); NET = "glass.net" in M.o
bl.export(a[2], lm=int(a[0]), samples=int(a[1]), extras={"mv": car.MV, **({"cut": {"glass.net": {"map": "wagon-net", "rough": .9}}} if NET else {}), "seat": next(iter(getattr(car, "CAMS", {"": look.CAMS["seat"]}).values()))})
if NET: K, env = scans.ktx(); subprocess.run([K, "create", "--format", "R8G8B8A8_SRGB", "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--zstd", "18", "out/wagon-net.png", "out/wagon-net.ktx2"], env=env, check=True)
import json; J = json.load(open(a[2] + ".json")); J["scale"] = [round(v * g, 4) for v, g in zip(J["scale"], GAIN)]; json.dump(J, open(a[2] + ".json", "w"), ensure_ascii=False, indent=1)
def overlap(S=1024):
    """Проверка: сколько точек карты накрыто дважды. Должно быть около нуля."""
    n = np.zeros((S, S), np.int32)
    for o in bpy.data.objects:
        if o.type != "MESH" or o.name.split(".")[0] in ("glass", "glow", "tmp") or "UV1" not in o.data.uv_layers: continue
        me = o.data; me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles) * 3, np.int64); me.loop_triangles.foreach_get("loops", t); u = np.empty(len(me.loops) * 2, np.float32); me.uv_layers["UV1"].data.foreach_get("uv", u); T = u.reshape(-1, 2)[t].reshape(-1, 3, 2) * S - .5
        for q in T:
            lo = np.maximum(np.ceil(q.min(0)).astype(int), 0); hi = np.minimum(np.floor(q.max(0)).astype(int), S - 1)
            if (hi < lo).any(): continue
            x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[1, 1] - q[0, 1]) * (q[2, 0] - q[0, 0])
            if abs(d) < 1e-6: continue
            e = [((q[(i + 1) % 3, 0] - q[i, 0]) * (y - q[i, 1]) - (q[(i + 1) % 3, 1] - q[i, 1]) * (x - q[i, 0])) / d for i in range(3)]; n[y, x] += (e[0] > 1e-4) & (e[1] > 1e-4) & (e[2] > 1e-4)
    print(f"накрыто {(n > 0).mean() * 100:.1f}% карты, дважды {(n > 1).sum() / max((n > 0).sum(), 1) * 100:.2f}%")
overlap(int(a[0]))
