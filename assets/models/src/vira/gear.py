"""Вещи внутри модели: трубка (props/handset), половина билета (props/ticket_left), шнур. Тяжёлая сетка и цвет берутся из готовых glb."""
import ctypes, json, os, struct, subprocess, tempfile, numpy as np
from PIL import Image
from kit import _simplify as m
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def load(path):
    """glb -> точки, треугольники, развёртка (v вниз), картинка цвета."""
    lib = ctypes.CDLL(os.path.join(os.path.dirname(m.__file__), "libmeshopt.so")); z = ctypes.c_size_t; b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); bb = b[28 + n:]
    def view(i):
        v = g["bufferViews"][i]; e = v.get("extensions", {}).get("EXT_meshopt_compression")
        if not e: o = v.get("byteOffset", 0); return bb[o:o + v["byteLength"]], v.get("byteStride")
        c, st, o = e["count"], e["byteStride"], e.get("byteOffset", 0); d = ctypes.create_string_buffer(c * st); s = bb[o:o + e["byteLength"]]; f = {"ATTRIBUTES": lib.meshopt_decodeVertexBuffer, "TRIANGLES": lib.meshopt_decodeIndexBuffer, "INDICES": lib.meshopt_decodeIndexSequence}[e["mode"]]; assert f(d, z(c), z(st), s, z(len(s))) == 0; fl = {"QUATERNION": "Quat", "EXPONENTIAL": "Exp", "OCTAHEDRAL": "Oct"}.get(e.get("filter")); fl and getattr(lib, "meshopt_decodeFilter" + fl)(d, z(c), z(st)); return d.raw, st
    def acc(i):
        a = g["accessors"][i]; k = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]; r, st = view(a["bufferView"]); t = np.dtype(CT[a["componentType"]]); st = st or t.itemsize * k; x = np.ndarray((a["count"], k), t, r, a.get("byteOffset", 0), (st, t.itemsize)).astype(float); return x / np.iinfo(t).max if a.get("normalized") else x
    V, F, U, o, img = [], [], [], 0, None
    def go(i, S, T):
        nonlocal o, img
        q = g["nodes"][i]; s = np.array(q.get("scale", (1, 1, 1)), float); t = np.array(q.get("translation", (0, 0, 0)), float); assert "rotation" not in q; T = T + S * t; S = S * s
        if "mesh" in q:
            for p in g["meshes"][q["mesh"]]["primitives"]:
                v = acc(p["attributes"]["POSITION"]) * S + T; uv = acc(p["attributes"]["TEXCOORD_0"]); mt = g["materials"][p["material"]]["pbrMetallicRoughness"]["baseColorTexture"]; tr = mt.get("extensions", {}).get("KHR_texture_transform", {}); uv = uv * tr.get("scale", [1, 1]) + tr.get("offset", [0, 0]); V.append(v); U.append(uv); F.append(acc(p["indices"]).astype(int).reshape(-1, 3) + o); o += len(v); img = g["textures"][mt["index"]]
        for c in q.get("children", []): go(c, S, T)
    for i in g["scenes"][0]["nodes"]: go(i, np.ones(3), np.zeros(3))
    im = g["images"][img.get("extensions", {}).get("KHR_texture_basisu", img).get("source")]; raw, _ = view(im["bufferView"]); d = tempfile.mkdtemp(); open(d + "/a.ktx2", "wb").write(raw); subprocess.run([os.environ["KIT"] + "/ktx/bin/ktx", "extract", "--transcode", "rgba8", d + "/a.ktx2", d + "/a.png"], check=True); return np.concatenate(V), np.concatenate(F), np.concatenate(U), Image.open(d + "/a.png").convert("RGB")
def cord(n=9, k=4):
    """Шнур: низ трубки -> край пульта. Кольца стоят почти в одной точке, растягивает их вес между костями handset и cord. -> v (от низа трубки), f, доля cord, петля вниз."""
    t = np.linspace(0, 1, n); v, f = [], []
    for i, u in enumerate(t):
        for j in range(k): a = 2 * np.pi * (j + .5) / k; v.append((np.cos(a) * .0028, -.30 * u * (1 - u), np.sin(a) * .0028))
    for i in range(n - 1):
        for j in range(k): a, b = i * k + j, i * k + (j + 1) % k; f += [(a, a + k, b + k), (a, b + k, b)]
    return np.array(v), np.array(f), np.repeat(t, k)
if __name__ == "__main__":
    for n in ("handset", "ticket_left"): v, f, u, im = load(f"assets/models/props/{n}.glb"); print(n, len(v), len(f), v.min(0).round(3), v.max(0).round(3), u.min(0).round(2), u.max(0).round(2), im.size); im.save(f"out/gear-{n}.png")
