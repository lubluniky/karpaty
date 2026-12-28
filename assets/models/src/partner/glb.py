"""Экспорт людей: общие вершины на все уровни, до двух материалов (jacket — куртка, её цвет множитель; body — всё остальное, с вырезом по альфе), скелет, клипы.
kit/model.py умеет один непрозрачный материал, поэтому здесь свой. Карты нормалей считаются под three.js без tangents (см. bake.py)."""
import io, json, os, struct, subprocess, tempfile, numpy as np
from kit.anim import ID
F = np.float32
def write(path, name, V, N, J, W, lods, mats, rig, clips, UV=None, COL=None, extras=None, tq=9, etc1s=("color", "attrib"), raw=False):
    """lods — список уровней, уровень — [(имя материала, треугольники (K,3)), …]. mats[имя] = dict(color=Image или (r,g,b), normal=, orm=, rough=, alpha=порог или None, double=)."""
    B = bytearray(); views, acc = [], []
    def view(b, target=None):
        while len(B) % 4: B.append(0)
        views.append({"buffer": 0, "byteOffset": len(B), "byteLength": len(b), **({"target": target} if target else {})}); B.extend(b); return len(views) - 1
    def ac(a, typ, ct, target=None, mm=False, norm=False):
        a = np.ascontiguousarray(a); acc.append({"bufferView": view(a.tobytes(), target), "componentType": ct, "count": len(a), "type": typ, **({"normalized": True} if norm else {}), **({"min": np.atleast_1d(a.min(0)).tolist(), "max": np.atleast_1d(a.max(0)).tolist()} if mm else {})}); return len(acc) - 1
    at = {"POSITION": ac(V.astype(F), "VEC3", 5126, 34962, True), "NORMAL": ac(N.astype(F), "VEC3", 5126, 34962), "JOINTS_0": ac(J.astype(np.uint8), "VEC4", 5121, 34962), "WEIGHTS_0": ac(W.astype(F), "VEC4", 5126, 34962)}
    if UV is not None: at["TEXCOORD_0"] = ac(UV.astype(F), "VEC2", 5126, 34962)
    if COL is not None: at["COLOR_0"] = ac(COL.astype(F), "VEC3" if COL.shape[1] == 3 else "VEC4", 5126, 34962)
    nodes, meshes, roots, tl = [], [], [], []
    for b in rig.names: nodes.append({"name": b, "translation": [float(x) for x in rig.rest(b)], **({"rotation": [float(x) for x in rig.rot[b]]} if b in getattr(rig, "rot", {}) else {}), "children": []})
    for i, b in enumerate(rig.names): (nodes[rig.names.index(rig.par[b])]["children"] if rig.par[b] else roots).append(i)
    for n in nodes: n["children"] or n.pop("children")
    ib = np.tile(np.eye(4, dtype=F), (len(rig.names), 1, 1)); ib[:, 3, :3] = [-rig.pos[b] for b in rig.names]; skin = {"inverseBindMatrices": ac(ib.reshape(-1, 16), "MAT4", 5126), "joints": list(range(len(rig.names)))}
    imgs, tex, M, mi = [], [], [], {}
    def T(im, nm):
        for k, g in enumerate(imgs):
            if g["name"] == nm: return {"index": k}
        b = io.BytesIO(); im.save(b, "PNG", compress_level=1); imgs.append({"bufferView": view(b.getvalue()), "mimeType": "image/png", "name": nm}); tex.append({"source": len(imgs) - 1, "sampler": 0}); return {"index": len(tex) - 1}
    for k, m in mats.items():
        g = {"name": k, "pbrMetallicRoughness": {"metallicFactor": 1. if m.get("orm") else 0., "roughnessFactor": m.get("rough", 1.)}, "doubleSided": bool(m.get("double"))}; c = m.get("color")
        if isinstance(c, (tuple, list)): g["pbrMetallicRoughness"]["baseColorFactor"] = [*c, 1.]
        elif c is not None: g["pbrMetallicRoughness"]["baseColorTexture"] = T(c, m.get("tag", "") + "color")
        if m.get("tint") is not None: g["pbrMetallicRoughness"]["baseColorFactor"] = [*m["tint"], 1.]
        if m.get("orm"): t = T(m["orm"], m.get("tag", "") + "orm"); g["pbrMetallicRoughness"]["metallicRoughnessTexture"] = t; g["occlusionTexture"] = t
        if m.get("normal"): g["normalTexture"] = T(m["normal"], m.get("tag", "") + "normal")
        if m.get("alpha"): g |= {"alphaMode": "MASK", "alphaCutoff": m["alpha"]}
        mi[k] = len(M); M.append(g)
    for l, ps in enumerate(lods):
        ps = [(k, f) for k, f in ps if len(f)]; meshes.append({"name": f"lod{l}", "primitives": [{"attributes": at, "indices": ac(np.asarray(f, np.uint32).ravel(), "SCALAR", 5125, 34963), "material": mi[k]} for k, f in ps]}); nodes.append({"name": f"lod{l}", "mesh": l, "skin": 0}); roots.append(len(nodes) - 1); tl.append({k: len(f) for k, f in ps})
    anims = []
    for cn, c in clips.items():
        fr = c["frames"]; tm = ac(np.arange(len(fr), dtype=F) / c["fps"], "SCALAR", 5126, None, True); sm, ch = [], []
        for i, b in enumerate(rig.names):
            q = np.array([f.get(b, ID) for f in fr], float)
            if np.abs(q - ID).max() > 1e-5:
                for j in range(1, len(q)):
                    if q[j] @ q[j - 1] < 0: q[j] = -q[j]
                q /= np.linalg.norm(q, axis=1)[:, None]; sm.append({"input": tm, "output": ac(q.astype(F), "VEC4", 5126), "interpolation": "LINEAR"}); ch.append({"sampler": len(sm) - 1, "target": {"node": i, "path": "rotation"}})
            mv = np.array([f.move.get(b, (0, 0, 0)) for f in fr], float)
            if np.abs(mv).max() > 1e-6: sm.append({"input": tm, "output": ac((mv + rig.rest(b)).astype(F), "VEC3", 5126), "interpolation": "LINEAR"}); ch.append({"sampler": len(sm) - 1, "target": {"node": i, "path": "translation"}})
            sc = np.array([getattr(f, "scale", {}).get(b, (1, 1, 1)) for f in fr], float)
            if np.abs(sc - 1).max() > 1e-6: sm.append({"input": tm, "output": ac(sc.astype(F), "VEC3", 5126), "interpolation": "LINEAR"}); ch.append({"sampler": len(sm) - 1, "target": {"node": i, "path": "scale"}})
        if ch: anims.append({"name": cn, "samplers": sm, "channels": ch})
    info = {k: {"dur": round(c["dur"], 3), "loop": c["loop"], **c["events"]} for k, c in clips.items()}
    g = {"asset": {"version": "2.0", "generator": "kinceva people"}, "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes, "meshes": meshes, "materials": M, "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": 0}], "skins": [skin], **({"textures": tex, "images": imgs, "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]} if imgs else {}), **({"animations": anims} if anims else {})}
    while len(B) % 4: B.append(0)
    g["buffers"][0]["byteLength"] = len(B); j = json.dumps(g).encode(); j += b" " * (-len(j) % 4); b = struct.pack("<III", 0x46546C67, 2, 28 + len(j) + len(B)) + struct.pack("<II", len(j), 0x4E4F534A) + j + struct.pack("<II", len(B), 0x4E4942) + bytes(B); os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    if raw: open(path, "wb").write(b)
    else:
        with tempfile.TemporaryDirectory() as d:
            open(d + "/a.glb", "wb").write(b); uastc = [x for x in ("color", "normal", "attrib") if x not in etc1s]; cmd = [os.environ["KIT"] + "/gltfpack", "-i", d + "/a.glb", "-o", path, "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "16", "-vt", "14", "-vn", "10", "-at", "16", "-ar", "12", "-af", "30"] + (["-tc", "-tq", str(tq), "-tj", "8", "-tu", ",".join(uastc)] if imgs else [])
            r = subprocess.run(cmd, capture_output=True, text=True); print((r.stdout + r.stderr)[-600:])
            if r.returncode: raise SystemExit("gltfpack не справился")
            name_lods(path)
    n = [sum(x.values()) for x in tl]; out = {"id": name, "tris": n, "parts": tl, "bytes": os.path.getsize(path), "clips": info, **(extras or {})}; json.dump(out, open(path[:-4] + ".json", "w"), ensure_ascii=False, indent=1); print("готово", path, f"{out['bytes'] / 1e6:.2f} МБ", "треугольники", n, "клипов", len(clips)); return out
def name_lods(path):
    """gltfpack прячет сетку в безымянный узел под lodN, а игра узнаёт уровень по имени родителя сетки: называем и его, иначе видны все уровни сразу."""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); k = 0
    for q in g["nodes"]:
        if q.get("name", "").startswith("lod") and "mesh" not in q:
            for c in q.get("children", []):
                if "mesh" in g["nodes"][c]: g["nodes"][c]["name"] = q["name"] + "_mesh"; k += 1
    j = json.dumps(g, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4); r = b[20 + n:]; open(path, "wb").write(struct.pack("<III", 0x46546C67, 2, 20 + len(j) + len(r)) + struct.pack("<II", len(j), 0x4E4F534A) + j + r); print("уровни названы:", k)
def top4(W, names):
    """{кость: веса} -> (J, W) по четыре на вершину."""
    ix = {b: i for i, b in enumerate(names)}; K = list(W); M = np.stack([W[k] for k in K], 1); o = np.argsort(-M, 1)[:, :4]; w = np.take_along_axis(M, o, 1); w[w < w[:, :1] * .02] = 0; w /= np.maximum(w.sum(1), 1e-9)[:, None]; j = np.array([ix[k] for k in K], np.uint8)[o]; j[w == 0] = 0; return j, w.astype(F)
def clip(dur, fn, fps=30, loop=True, events=None):
    n = max(2, int(round(dur * fps)) + 1); fr = [fn(min(i / fps, dur)) for i in range(n)]
    if loop: fr[-1] = fr[0].copy()
    return dict(dur=(n - 1) / fps, fps=fps, frames=fr, loop=loop, events=events or {})
def facts(path):
    """Треугольники по материалам и по уровням из готового файла: gltfpack выбрасывает вырожденные уже после того, как их посчитали мы. -> (parts, tris)"""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); nd = {x.get("name"): x["mesh"] for x in g["nodes"] if "mesh" in x}
    parts = [{g["materials"][q["material"]]["name"]: g["accessors"][q["indices"]]["count"] // 3 for q in g["meshes"][nd[f"lod{l}_mesh"]]["primitives"]} for l in range(3)]; return parts, [sum(x.values()) for x in parts]
