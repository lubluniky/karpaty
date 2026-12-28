"""Прочитать готовый glb напарника (gltfpack, meshopt) обратно в числа: сетка, веса, скелет, клипы. Исходный кэш напарника не нужен, хватает файлов из assets/models."""
import ctypes, json, os, struct, numpy as np
from kit import _simplify as _m; from kit.anim import Rig, Pose, slerp, ID
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
lib = ctypes.CDLL(os.path.join(os.path.dirname(_m.__file__), "libmeshopt.so")); Z = ctypes.c_size_t
class Glb:
    def __init__(s, path):
        b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; s.g = json.loads(b[20:20 + n]); s.b = b[28 + n:]; s.memo = {}
    def view(s, i):
        if i in s.memo: return s.memo[i]
        v = s.g["bufferViews"][i]; e = v.get("extensions", {}).get("EXT_meshopt_compression")
        if not e: o = v.get("byteOffset", 0); r = s.b[o:o + v["byteLength"]], v.get("byteStride")
        else:
            c, st, o = e["count"], e["byteStride"], e.get("byteOffset", 0); d = ctypes.create_string_buffer(c * st); q = s.b[o:o + e["byteLength"]]; f = {"ATTRIBUTES": lib.meshopt_decodeVertexBuffer, "TRIANGLES": lib.meshopt_decodeIndexBuffer, "INDICES": lib.meshopt_decodeIndexSequence}[e["mode"]]
            assert f(d, Z(c), Z(st), q, Z(len(q))) == 0, "meshopt"; fl = {"QUATERNION": "Quat", "EXPONENTIAL": "Exp", "OCTAHEDRAL": "Oct"}.get(e.get("filter"))
            if fl: getattr(lib, "meshopt_decodeFilter" + fl)(d, Z(c), Z(st))
            r = d.raw, st
        s.memo[i] = r; return r
    def acc(s, i):
        a = s.g["accessors"][i]; k = NC[a["type"]]; r, st = s.view(a["bufferView"]); t = np.dtype(CT[a["componentType"]]); st = st or t.itemsize * k; x = np.ndarray((a["count"], k), t, r, a.get("byteOffset", 0), (st, t.itemsize)); return np.maximum(x / np.iinfo(t).max, -1) if a.get("normalized") else x.astype(float)
def load(path, mesh=True):
    """-> dict(rig, lods=[[часть…]…], clips): часть = dict(mat, V, N, U, J, W, F). U — в тех же долях, что лежат в файле: сдвиг и масштаб развёртки сидят в самих картах напарника, а карты у Мавки его же."""
    G = Glb(path); g = G.g; names = [n.get("name") for n in g["nodes"]]; sk = g["skins"][0]; ib = G.acc(sk["inverseBindMatrices"]).reshape(-1, 4, 4); par = {c: i for i, n in enumerate(g["nodes"]) for c in n.get("children", [])}
    r = Rig(); r.rot = {}; joints = sk["joints"]
    # Точки костей в метрах: сетка внутри файла сжата (KHR_mesh_quantization), её масштаб сидит в обратных матрицах.
    def world(i):
        n = g["nodes"][i]; t = np.array(n.get("translation", (0, 0, 0)), float); return t + (world(par[i]) if i in par else 0)
    todo = [i for i, n in enumerate(g["nodes"]) if n.get("name") and not n["name"].startswith("lod")]
    for i in todo: r.bone(names[i], names[par[i]] if i in par and names[par[i]] else None, world(i)); q = g["nodes"][i].get("rotation"); q and r.rot.__setitem__(names[i], np.array(q))
    root = joints.index(names.index("chest")); M = ib[root].T; sc = np.linalg.norm(M[:3, 0]); off = M[:3, 3] + r.pos["chest"]; lods = []
    for l in range(3 if mesh else 0):
        nd = next(n for n in g["nodes"] if n.get("name") == f"lod{l}_mesh"); ps = []
        for p in g["meshes"][nd["mesh"]]["primitives"]:
            a = {k: G.acc(v) for k, v in p["attributes"].items()}; J = np.array([r.names.index(names[j]) for j in joints])[a["JOINTS_0"].astype(int)]; W = a["WEIGHTS_0"]; W = W / W.sum(1)[:, None]; N = a["NORMAL"]; N = N / np.linalg.norm(N, axis=1)[:, None]
            ps.append(dict(mat=g["materials"][p["material"]]["name"], V=a["POSITION"] * sc + off, N=N, U=a["TEXCOORD_0"], J=J, W=W, F=G.acc(p["indices"]).astype(int).reshape(-1, 3)))
        lods.append(ps)
    return dict(rig=r, lods=lods, G=G, names=names)
def clip(d, name, fps=30):
    """Клип напарника позами: {кость: поворот}, сдвиги в move. Кости в покое без поворота, поэтому поворот клипа и есть поза."""
    G, r = d["G"], d["rig"]; a = next(x for x in G.g["animations"] if x["name"] == name); T = max(G.acc(s["input"]).max() for s in a["samplers"]); n = int(round(T * fps)) + 1; fr = [Pose() for _ in range(n)]
    for c in a["channels"]:
        s = a["samplers"][c["sampler"]]; b = d["names"][c["target"]["node"]]; t, v = G.acc(s["input"])[:, 0], G.acc(s["output"]); pa = c["target"]["path"]
        for i in range(n):
            u = i / fps; k = int(np.clip(np.searchsorted(t, u) - 1, 0, max(0, len(t) - 2))); j = min(k + 1, len(t) - 1); w = 0 if j == k else float(np.clip((u - t[k]) / (t[j] - t[k]), 0, 1))
            if pa == "rotation": q = slerp(v[k], v[j], w); fr[i][b] = q / np.linalg.norm(q)
            elif pa == "translation": fr[i].move[b] = v[k] * (1 - w) + v[j] * w - r.rest(b)
    return fr
