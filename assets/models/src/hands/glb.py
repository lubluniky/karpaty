"""Прочитать сетку из сжатого glb (gltfpack, meshopt): нужна, чтобы руки держались за настоящую вещь, а не за палку из чертежа."""
import ctypes, json, os, struct, numpy as np
import kit; L = ctypes.CDLL(os.path.join(os.path.dirname(kit.__file__), "libmeshopt.so")); CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
def tris(path):
    """Все треугольники файла (n, 3, 3) в осях вещи."""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); B = b[28 + n:]; Z = ctypes.c_size_t
    def view(i):
        v = g["bufferViews"][i]; e = next((v["extensions"][k] for k in ("EXT_meshopt_compression", "KHR_meshopt_compression") if k in v.get("extensions", {})), None)
        if not e: return B[v.get("byteOffset", 0):][:v["byteLength"]], v.get("byteStride")
        s = B[e.get("byteOffset", 0):][:e["byteLength"]]; o = ctypes.create_string_buffer(e["count"] * e["byteStride"]); f = L.meshopt_decodeVertexBuffer if e["mode"] == "ATTRIBUTES" else L.meshopt_decodeIndexBuffer if e["mode"] == "TRIANGLES" else L.meshopt_decodeIndexSequence; r = f(o, Z(e["count"]), Z(e["byteStride"]), s, Z(len(s))); assert r == 0 and e.get("filter", "NONE") == "NONE", (r, e); return o.raw, e["byteStride"]
    def acc(i):
        a = g["accessors"][i]; d, st = view(a["bufferView"]); t = CT[a["componentType"]]; k = {"SCALAR": 1, "VEC3": 3}[a["type"]]; w = np.dtype(t).itemsize; st = st or k * w; x = np.ndarray((a["count"], k), t, d, a.get("byteOffset", 0), (st, w)).astype(float); return x / np.iinfo(t).max if a.get("normalized") else x
    out = []
    def walk(i, M):
        nd = g["nodes"][i]; T = np.eye(4); x, y, z, w = nd.get("rotation", (0, 0, 0, 1)); T[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(nd.get("scale", (1, 1, 1))); T[:3, 3] = nd.get("translation", (0, 0, 0)); M = M @ T
        if "mesh" in nd:
            for p in g["meshes"][nd["mesh"]]["primitives"]: v = acc(p["attributes"]["POSITION"]); f = acc(p["indices"]).astype(int).reshape(-1, 3); out.append((v @ M[:3, :3].T + M[:3, 3])[f])
        for c in nd.get("children", ()): walk(c, M)
    for r in g["scenes"][0]["nodes"]: walk(r, np.eye(4))
    return np.concatenate(out)
def spine(path, ys, ax=1):
    """Середина и полуразмеры сечений вещи на высотах ys вдоль оси ax: (n, 3), (n, 2)."""
    T = tris(path); C, H = [], []; o = [i for i in range(3) if i != ax]
    for y in ys:
        P = []
        for a, b in ((0, 1), (1, 2), (2, 0)): u, v = T[:, a], T[:, b]; m = (u[:, ax] - y) * (v[:, ax] - y) < 0; t = ((y - u[m, ax]) / (v[m, ax] - u[m, ax]))[:, None]; P.append(u[m] + (v[m] - u[m]) * t)
        P = np.concatenate(P)[:, o]; lo, hi = P.min(0), P.max(0); c = np.zeros(3); c[ax] = y; c[o] = (lo + hi) / 2; C.append(c); H.append((hi - lo) / 2)
    return np.array(C), np.array(H)
