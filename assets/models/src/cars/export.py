"""python assets/models/src/cars/export.py wagon-ext [карта] [лучи]: out/<имя>.glb + карта света + json. Каналы печём четырьмя процессами (CHAN), как в wagon/export.py."""
import sys, os, subprocess, numpy as np, bpy; from kit import bl, scans; from wagon import look; from cars import scene
a = sys.argv[1:] + ["wagon-ext", "1024", "96"][len(sys.argv) - 1:]; W, S, N = a[0], int(a[1]), int(a[2]); CH = os.environ.get("CHAN"); ALL = ("lamp", "sky", "fire", "ao"); tmp = lambda c: f"{scans.TMP}/cars-{W}-{c}.npy"
def channel(obs, S, n, ch):
    s = bpy.context.scene; j = bl.join("tmp.bake", [bl.copy(o) for o in obs]); img = bpy.data.images.new("bake", S, S, float_buffer=True, alpha=False)
    for o in obs: o.hide_render = True
    for m in j.data.materials:
        t = m.node_tree; b = t.nodes.get("Principled BSDF"); [t.links.remove(l) for l in list(b.inputs["Normal"].links)]; i = t.nodes.new("ShaderNodeTexImage"); i.image = img; t.nodes.active = i
    j.data.uv_layers.active = j.data.uv_layers["UV1"]; bpy.ops.object.select_all(action="DESELECT"); j.select_set(True); bpy.context.view_layer.objects.active = j; s.cycles.samples = n; s.cycles.max_bounces = 6; s.cycles.use_denoising = False; s.render.bake.margin = 6; s.render.bake.margin_type = "EXTEND"
    for o in bpy.data.objects:
        if o.type == "LIGHT": o.hide_render = not o.name.startswith(ch + "."); k = float(np.dot(o.data.color, (.3, .55, .15))); o.data.color = (1, 1, 1); o.data.energy *= k
        elif o.name.startswith("glow."): o.hide_render = True
    if ch != "sky": s.world.node_tree.nodes["Background"].inputs[1].default_value = 0
    if ch == "ao": bpy.ops.object.bake(type="AO", use_clear=True)
    else: bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True)
    p = np.empty(S * S * 4, np.float32); img.pixels.foreach_get(p); np.save(tmp(ch), p.reshape(S, S, 4)[::-1, :, :3] @ np.array([.3, .55, .15], np.float32))
def bake(obs, S, n=64):
    if CH: channel(obs, S, n, CH); bl.log("запечён", CH); os._exit(0)
    for q in kids: assert q.wait() == 0, "канал не запёкся"
    return np.dstack([np.load(tmp(c)) for c in ALL])
kids = [] if CH else [subprocess.Popen([sys.executable, *sys.argv], env={**os.environ, "CHAN": c}, stdout=subprocess.DEVNULL) for c in ALL]
bl.reset(); M, I, mv = scene.build(W); M.pack(S); bl.uv1 = lambda *a, **k: None; bl.bake = bake; M.build(look.mat, scene.ext.tint)
extra = {"mv": mv}
if I: I.o = {k: v for k, v in I.o.items() if k[:5] != "glow." and ".glass" not in k}; I.build(look.mat, look.tint); extra["lights"] = []      # лампы несёт само нутро
scene.lamps(); scene.ground(False); scene.moon(); bl.export("out/" + W, lm=S, samples=N, extras=extra)
