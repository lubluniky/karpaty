"""Human Base Meshes (Blender, CC0): скачать один раз в кэш набора и достать объекты.
    python assets/models/src/faceless/base.py list      что внутри: объекты, размеры, вершины"""
import os, sys, io, glob, zipfile, urllib.request, numpy as np
URL = "https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip"
KIT = os.environ.get("KIT", "/root/kit"); DIR = KIT + "/hbm"
def blend():
    if not glob.glob(DIR + "/**/*.blend", recursive=True):
        t = f"{DIR}.{os.getpid()}"; os.makedirs(t, exist_ok=True); b = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 asset-fetch"}), timeout=300).read(); zipfile.ZipFile(io.BytesIO(b)).extractall(t)
        try: os.rename(t, DIR)
        except OSError: pass
    return sorted(glob.glob(DIR + "/**/*.blend", recursive=True), key=os.path.getsize)[-1]
def load(names):
    """Взять объекты по именам в текущую сцену Blender."""
    import bpy
    with bpy.data.libraries.load(blend(), link=False) as (a, b): b.objects = [n for n in a.objects if n in names]
    out = {o.name.split(".0")[0]: o for o in b.objects if o}
    for o in out.values(): bpy.context.scene.collection.objects.link(o)
    return out
if __name__ == "__main__":
    import bpy; f = blend(); print(f, os.path.getsize(f)); print([os.path.relpath(x, DIR) for x in glob.glob(DIR + "/**/*", recursive=True)][:40]); bpy.ops.wm.open_mainfile(filepath=f)
    for o in sorted(bpy.data.objects, key=lambda o: o.name):
        if o.type == "MESH": c = np.array([v.co for v in o.data.vertices]); print(f"{o.name:45s} v{len(c):7d} f{len(o.data.polygons):7d} min{np.round(c.min(0), 2)} max{np.round(c.max(0), 2)} scale{tuple(round(x, 2) for x in o.scale)} mods{[m.type for m in o.modifiers]} uv{len(o.data.uv_layers)}")
