"""Оптимизация сеток поезда:
  1) shadow — лёгкая теневая сетка (≤8к, только позиции) для LAYER_SHADOW (plain python)
  2) cull   — удаление никогда не видимых граней из полных моделей (-25% без потерь, сохраняя все узлы/иерархию/mv.* — запуск под blender -b --python)

Запуск на GPU:
    assets/models/src/kit/gpu neon-lod 'python assets/models/src/kit/opt.py shadow wagon --tris 6500 --out out/opt'
    assets/models/src/kit/gpu neon-lod 'blender -b --python assets/models/src/kit/opt.py -- cull wagon loco-cab --out out/opt --planar 0.0018'
"""
import argparse, ctypes, json, os, struct, subprocess, sys, tempfile
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from kit import lod, scans


def weld_positions(P, F, snap=1e-4):
    """Сшить вершины строго по 3D-позиции (для теневой сетки без UV-швов)."""
    q = np.round(P / snap).astype(np.int64)
    _, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    Pw = P[idx].astype(np.float32)
    Fw = inv[F].astype(np.uint32)
    keep = (Fw[:, 0] != Fw[:, 1]) & (Fw[:, 1] != Fw[:, 2]) & (Fw[:, 2] != Fw[:, 0])
    return Pw, Fw[keep]


def write_shadow_glb(P, F, out_path, name="shadow"):
    """Записать минимальный glTF 2.0 (.glb) только с POSITION + INDICES."""
    P = np.ascontiguousarray(P, np.float32)
    F = np.ascontiguousarray(F.ravel(), np.uint32)
    buf = bytearray()
    views, accs = [], []

    def add(arr, comp, typ, target, minmax=False):
        while len(buf) % 4: buf.append(0)
        off = len(buf); b = arr.tobytes(); buf.extend(b)
        vi = len(views); views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b), "target": target})
        ai = len(accs)
        a = {"bufferView": vi, "componentType": comp, "count": len(arr), "type": typ}
        if minmax and len(arr):
            a["min"] = [float(x) for x in arr.min(0)]
            a["max"] = [float(x) for x in arr.max(0)]
        accs.append(a)
        return ai

    pi = add(P, 5126, "VEC3", 34962, minmax=True)
    ii = add(F, 5125, "SCALAR", 34963)
    while len(buf) % 4: buf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": "kit/opt.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0, "extras": {"name": name}}],
        "meshes": [{"name": name, "primitives": [{"attributes": {"POSITION": pi}, "indices": ii}]}],
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(buf)}],
    }
    jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4: jb += b" "
    total = 12 + 8 + len(jb) + 8 + len(buf)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A)); f.write(jb)
        f.write(struct.pack("<II", len(buf), 0x004E4942)); f.write(buf)


def _simplify_pos_only(P, F, target_tris, snap=5e-4, allow_prune=True):
    Pw, Fw = weld_positions(P, F, snap=snap)
    if len(Fw) <= target_tris:
        return Pw, Fw, 0.0
    L = lod._meshopt()
    P_arr = np.ascontiguousarray(Pw, np.float32)
    ix = np.ascontiguousarray(Fw, np.uint32).ravel()
    nv, ni = len(P_arr), len(ix)
    ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
    z = ctypes.c_size_t
    k = max(3, int(target_tris) * 3)
    best_out, best_n, best_err = ix, ni, 0.0
    plans = ((0.012, 0), (0.025, 0), (0.05, 0), (0.10, 8)) if allow_prune else ((0.008, 0), (0.018, 0), (0.035, 0), (0.06, 0))
    for err, opt in plans:
        out = np.empty(ni, np.uint32)
        res_err = ctypes.c_float()
        n = L.meshopt_simplify(ptr(out), ptr(ix), z(ni), ptr(P_arr), z(nv), z(12), z(k), ctypes.c_float(err), ctypes.c_uint(opt), ctypes.byref(res_err))
        if n > 0 and n < best_n:
            best_out, best_n, best_err = out[:n].copy(), n, float(res_err.value)
        if n <= k * 1.06:
            break
    Fs = best_out.reshape(-1, 3)
    uniq, inv = np.unique(Fs.ravel(), return_inverse=True)
    return P_arr[uniq].copy(), inv.reshape(-1, 3).astype(np.uint32), best_err


def build_shadow(model_id, target_tris=6800, models_dir="assets/models", out_dir=None):
    """Собрать лёгкую теневую сетку (≤7к) для нутра (только позиции, без UV-швов и без mv.* — двери бросают тень на своих узлах).
    Тонкие силуэтные детали (слой brass: поручни на спинках, крючки, кронштейны) упрощаются отдельно с меньшим допуском,
    чтобы дуги теней от поручней на спинках сидений оставались плавными."""
    out_dir = out_dir or models_dir
    os.makedirs(out_dir, exist_ok=True)
    src_glb = os.path.join(models_dir, f"{model_id}.glb")
    dst_id = f"{model_id}-shadow"
    dst_glb = os.path.join(out_dir, f"{dst_id}.glb")
    dst_json = os.path.join(out_dir, f"{dst_id}.json")

    ms = lod.unpack_glb(src_glb)
    cast_ms = [m for m in ms if not m["name"].startswith(("mv.", "glass", "glow"))]
    merged = lod.merge_meshes(cast_ms, "shadow")
    orig_tris = len(merged["F"])

    brass_id = scans.SETS["train"].index("brass") if "brass" in scans.SETS["train"] else -1
    F = merged["F"]
    if brass_id >= 0 and merged["C"] is not None:
        ly = np.round(merged["C"][F[:, 0], 3] * 255.0).astype(np.int32)
        m_brass = (ly == brass_id)
    else:
        m_brass = np.zeros(len(F), bool)

    if m_brass.any() and (~m_brass).any():
        brass_budget = min(int(m_brass.sum()), int(round(target_tris * 0.28)))
        rest_budget = max(1000, target_tris - brass_budget)
        P1, F1, e1 = _simplify_pos_only(merged["P"], F[m_brass], brass_budget, snap=3e-4, allow_prune=False)
        P2, F2, e2 = _simplify_pos_only(merged["P"], F[~m_brass], rest_budget, snap=5e-4, allow_prune=True)
        Ps = np.vstack([P1, P2])
        Fs = np.vstack([F1, F2 + len(P1)]).astype(np.uint32)
        best_err = max(e1, e2)
    else:
        Ps, Fs, best_err = _simplify_pos_only(merged["P"], F, target_tris)

    with tempfile.TemporaryDirectory() as td:
        raw = os.path.join(td, "raw.glb")
        write_shadow_glb(Ps, Fs, raw, name="shadow")
        subprocess.run([
            os.path.join(scans.KIT, "gltfpack"),
            "-i", raw, "-o", dst_glb,
            "-kn", "-ke", "-cc", "-vp", "14"
        ], capture_output=True, text=True, check=True)

    info = {
        "id": dst_id,
        "tris": {"shadow": int(len(Fs))},
        "bytes": {".glb": os.path.getsize(dst_glb)},
    }
    with open(dst_json, "w") as f:
        json.dump(info, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"[{dst_id}] tris {orig_tris} -> {len(Fs)} (verts {len(Ps)}, err={best_err:.4f}), "
          f"glb={info['bytes']['.glb']/1024:.1f} KB", flush=True)


# ---------- Дерево узлов с сохранением локальных координат и иерархии (для правки полных моделей) ----------

_UNPACK_TREE_JS = r"""
import fs from 'fs';
import path from 'path';
const kit = process.env.KIT;
const { GLTFLoader } = await import(path.join(kit, 'node_modules/three/examples/jsm/loaders/GLTFLoader.js'));
const { MeshoptDecoder } = await import(path.join(kit, 'node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'));
const THREE = await import(path.join(kit, 'node_modules/three/build/three.module.js'));

const [,, inGlb, outDir] = process.argv;
const buf = fs.readFileSync(inGlb);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const g = await new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
g.scene.updateMatrixWorld(true);
g.scene.traverse((o) => { if (typeof o.userData?.name === 'string') o.name = o.userData.name; });

const chunks = [];
let offset = 0;
const push = (arr) => {
  const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  const start = offset;
  chunks.push(b);
  offset += b.length;
  return [start, b.length];
};

const readAttr = (a, k, def) => {
  if (!a) return null;
  const nv = a.count;
  const out = new Float32Array(nv * k);
  for (let i = 0; i < nv; i++) {
    out[i * k] = a.getX(i);
    if (k > 1) out[i * k + 1] = a.getY(i);
    if (k > 2) out[i * k + 2] = a.getZ(i);
    if (k > 3) out[i * k + 3] = a.getW ? a.getW(i) : def;
  }
  return out;
};

const vTmp = new THREE.Vector3();
const nTmp = new THREE.Matrix3();
const extractMesh = (o, bakeLocalMatrix) => {
  const geom = o.geometry;
  const pos = geom.attributes.position;
  const nv = pos.count;
  const P = readAttr(pos, 3, 0);
  const N = readAttr(geom.attributes.normal, 3, 0);
  if (bakeLocalMatrix) {
    o.updateMatrix();
    for (let i = 0; i < nv; i++) {
      vTmp.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(o.matrix);
      P[i * 3] = vTmp.x; P[i * 3 + 1] = vTmp.y; P[i * 3 + 2] = vTmp.z;
    }
    if (N) {
      nTmp.getNormalMatrix(o.matrix);
      for (let i = 0; i < nv; i++) {
        vTmp.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyMatrix3(nTmp).normalize();
        N[i * 3] = vTmp.x; N[i * 3 + 1] = vTmp.y; N[i * 3 + 2] = vTmp.z;
      }
    }
  }
  const UV0 = readAttr(geom.attributes.uv, 2, 0);
  const UV1 = readAttr(geom.attributes.uv1, 2, 0);
  const C = readAttr(geom.attributes.color, 4, 1);
  let I;
  if (geom.index) {
    I = new Uint32Array(geom.index.count);
    for (let i = 0; i < I.length; i++) I[i] = geom.index.getX(i);
  } else {
    I = new Uint32Array(nv);
    for (let i = 0; i < nv; i++) I[i] = i;
  }
  return {
    nv, ni: I.length,
    P: push(P),
    N: N ? push(N) : null,
    UV0: UV0 ? push(UV0) : null,
    UV1: UV1 ? push(UV1) : null,
    C: C ? push(C) : null,
    I: push(I),
  };
};

const isQuantChild = (c) =>
  c.isMesh && c.children.length === 0 && (!c.name || /^mesh_\d+$/.test(c.name));

const nodes = [];
const walk = (o) => {
  const idx = nodes.length;
  const rec = {
    name: o.name || '',
    extras_name: typeof o.userData?.name === 'string' ? o.userData.name : (o.name || ''),
    t: [o.position.x, o.position.y, o.position.z],
    r: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w],
    s: [o.scale.x, o.scale.y, o.scale.z],
    mw: Array.from(o.matrixWorld.elements),
    children: [],
    mesh: null,
  };
  nodes.push(rec);
  const qIdx = !o.isMesh ? o.children.findIndex(isQuantChild) : -1;
  if (o.isMesh && o.geometry?.attributes?.position) {
    rec.mesh = extractMesh(o, false);
  } else if (qIdx >= 0) {
    // Схлопываем синтетический дочерний узел квантования gltfpack обратно в именованный родитель
    // (даже если у родителя есть другие дети, например mv.handle_* внутри mv.door_*):
    // иначе его сырые целочисленные координаты 0..65535 раздувают глобальную сетку квантования gltfpack!
    rec.mesh = extractMesh(o.children[qIdx], true);
  }
  for (let i = 0; i < o.children.length; i++) {
    if (i !== qIdx) rec.children.push(walk(o.children[i]));
  }
  return idx;
};

const roots = g.scene.children.map(walk);
fs.writeFileSync(path.join(outDir, 'tree.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(outDir, 'tree.json'), JSON.stringify({ roots, nodes }));
"""


def unpack_glb_tree(glb_path):
    with tempfile.TemporaryDirectory() as td:
        js = os.path.join(scans.KIT, f"_unpack_tree_{os.getpid()}.mjs")
        try:
            open(js, "w").write(_UNPACK_TREE_JS)
            env = {**os.environ, "KIT": scans.KIT}
            subprocess.run(["node", js, os.path.abspath(glb_path), td], env=env, check=True)
        finally:
            if os.path.exists(js): os.remove(js)
        raw = open(os.path.join(td, "tree.bin"), "rb").read()
        data = json.load(open(os.path.join(td, "tree.json")))
    nodes = data["nodes"]
    # Наследуем логическое имя (как named() в assets.ts)
    parent = {}
    for i, nd in enumerate(nodes):
        for c in nd["children"]: parent[c] = i
    for i, nd in enumerate(nodes):
        p = i
        lname = nd["name"]
        while p is not None:
            nm = nodes[p]["name"]
            if nm.startswith(("mv.", "glass", "glow", "static", "roof")):
                lname = nm; break
            p = parent.get(p)
        nd["logical"] = lname
        if nd["mesh"] is not None:
            m = nd["mesh"]
            def sl(k, dt, cols):
                if m[k] is None: return None
                s, l = m[k]
                a = np.frombuffer(raw, dtype=dt, count=l // np.dtype(dt).itemsize, offset=s).copy()
                return a.reshape(-1, cols) if cols > 1 else a
            nd["mesh"] = {
                "name": lname,
                "P": sl("P", np.float32, 3),
                "N": sl("N", np.float32, 3),
                "UV0": sl("UV0", np.float32, 2),
                "UV1": sl("UV1", np.float32, 2),
                "C": sl("C", np.float32, 4),
                "F": sl("I", np.uint32, 3),
            }
    return data["roots"], nodes


def write_glb_tree(roots, nodes, out_path):
    """Записать дерево узлов с сохранением точных translation/rotation/scale/children и extras.name."""
    buf = bytearray()
    views, accs = [], []

    def add_buf(arr, target=None):
        while len(buf) % 4: buf.append(0)
        off = len(buf); b = arr.tobytes(); buf.extend(b)
        vi = len(views)
        v = {"buffer": 0, "byteOffset": off, "byteLength": len(b)}
        if target is not None: v["target"] = target
        views.append(v)
        return vi

    def add_acc(arr, comp_type, acc_type, target=None, minmax=False):
        vi = add_buf(arr, target)
        ai = len(accs)
        a = {"bufferView": vi, "componentType": comp_type, "count": len(arr), "type": acc_type}
        if minmax and len(arr):
            a["min"] = [float(x) for x in arr.min(0)]
            a["max"] = [float(x) for x in arr.max(0)]
        accs.append(a)
        return ai

    mats = [{"name": "surf"}, {"name": "glass"}, {"name": "glow"}]
    mat_idx = {"surf": 0, "glass": 1, "glow": 2}
    gmeshes, gnodes = [], []

    for nd in nodes:
        gn = {"name": nd["name"]}
        if nd["extras_name"]:
            gn["extras"] = {"name": nd["extras_name"]}
        if any(abs(x) > 1e-7 for x in nd["t"]):
            gn["translation"] = [float(x) for x in nd["t"]]
        if abs(nd["r"][0]) > 1e-7 or abs(nd["r"][1]) > 1e-7 or abs(nd["r"][2]) > 1e-7 or abs(nd["r"][3] - 1.0) > 1e-7:
            gn["rotation"] = [float(x) for x in nd["r"]]
        if any(abs(x - 1.0) > 1e-7 for x in nd["s"]):
            gn["scale"] = [float(x) for x in nd["s"]]
        if nd["children"]:
            gn["children"] = list(nd["children"])
        m = nd["mesh"]
        if m is not None and len(m["F"]) > 0:
            ln = nd["logical"]
            k = "glass" if ln.startswith("glass") else "glow" if ln.startswith("glow") else "surf"
            attrs = {"POSITION": add_acc(np.ascontiguousarray(m["P"], np.float32), 5126, "VEC3", 34962, minmax=True)}
            if m["N"] is not None:
                attrs["NORMAL"] = add_acc(np.ascontiguousarray(m["N"], np.float32), 5126, "VEC3", 34962)
            if m["UV0"] is not None:
                attrs["TEXCOORD_0"] = add_acc(np.ascontiguousarray(m["UV0"], np.float32), 5126, "VEC2", 34962)
            if m["UV1"] is not None:
                attrs["TEXCOORD_1"] = add_acc(np.ascontiguousarray(m["UV1"], np.float32), 5126, "VEC2", 34962)
            if m["C"] is not None:
                attrs["COLOR_0"] = add_acc(np.ascontiguousarray(np.clip(m["C"], 0, 1), np.float32), 5126, "VEC4", 34962)
            idx = add_acc(np.ascontiguousarray(m["F"].ravel(), np.uint32), 5125, "SCALAR", 34963)
            mi = len(gmeshes)
            gmeshes.append({"name": nd["name"], "primitives": [{"attributes": attrs, "indices": idx, "material": mat_idx[k]}]})
            gn["mesh"] = mi
        gnodes.append(gn)

    while len(buf) % 4: buf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": "kit/opt.py"},
        "scene": 0,
        "scenes": [{"nodes": roots}],
        "nodes": gnodes,
        "meshes": gmeshes,
        "materials": mats,
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(buf)}],
    }
    jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4: jb += b" "
    total = 12 + 8 + len(jb) + 8 + len(buf)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A)); f.write(jb)
        f.write(struct.pack("<II", len(buf), 0x004E4942)); f.write(buf)


def _world_pos(m, mw_col):
    M = np.array(mw_col, np.float32).reshape(4, 4).T
    P = m["P"]
    Pw = P @ M[:3, :3].T + M[:3, 3]
    return Pw


def _build_bvh(world_meshes):
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    V, F, off = [], [], 0
    for Pw, tri in world_meshes:
        V.extend(Vector((float(x), float(y), float(z))) for x, y, z in Pw)
        F.extend((int(a) + off, int(b) + off, int(c) + off) for a, b, c in tri)
        off += len(Pw)
    return BVHTree.FromPolygons(V, F) if F else None


def _eye_points_game(model_id, inner_world, bvh_all):
    """Точки, где реально может быть глаз игрока: полный диапазон роста (0,9–1,85 м от пола) + наклон к топке/печке/столикам + взгляд снаружи."""
    from mathutils import Vector
    dirs14 = [Vector(d).normalized() for d in (
        (1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1),
        (1,1,1),(1,1,-1),(1,-1,1),(1,-1,-1),(-1,1,1),(-1,1,-1),(-1,-1,1),(-1,-1,-1)
    )]
    ws = np.vstack([Pw for Pw, _ in inner_world if len(Pw)])
    lo, hi = ws.min(0), ws.max(0)
    y0 = float(lo[1])
    pts = []

    def try_add(x, y, z):
        p = Vector((float(x), float(y), float(z)))
        _, _, _, d = bvh_all.find_nearest(p)
        if d is None or d < 0.04:
            return
        fr = bk = 0
        for dr in dirs14:
            loc, nm, _, _ = bvh_all.ray_cast(p, dr)
            if loc is not None:
                dp = dr.dot(nm)
                if dp > 0.01: bk += 1
                elif dp < -0.01: fr += 1
        if bk <= fr and bk < 6:
            pts.append((float(x), float(y), float(z)))

    if model_id.startswith("wagon"):
        # В вагоне: рост 0,85–1,90 м от пола + приседание/наклон к печке, столикам, скамьям
        for x in np.linspace(-0.92, 0.92, 9):
            for y in np.linspace(y0 + 0.35, min(float(hi[1]) - 0.12, y0 + 1.92), 8):
                for z in np.linspace(float(lo[2]) + 0.15, float(hi[2]) - 0.15, 24):
                    try_add(x, y, z)
    else:
        # В кабине: рост 0,9–1,85 м от пола (y0+0.85..y0+1.90) + плотная сетка наклона вплотную к топке, приборам, рации
        for x in np.linspace(-1.02, 1.02, 9):
            for y in np.linspace(y0 + 0.30, min(float(hi[1]) - 0.10, y0 + 1.92), 9):
                for z in np.linspace(float(lo[2]) + 0.12, float(hi[2]) - 0.08, 12):
                    try_add(x, y, z)
        # Прицельный наклон прямо к проёму топки (с 15–80 см)
        for x in np.linspace(-0.55, 0.55, 5):
            for y in np.linspace(y0 + 0.25, y0 + 1.25, 6):
                for z in np.linspace(-1.85, -1.12, 5):
                    try_add(x, y, z)

    # Снаружи по бокам (y=1.35..2.55) и с торцов (из тамбура/соседнего вагона)
    for off in (0.6, 2.4, 5.5):
        exo_z = np.linspace(lo[2] - 0.5, hi[2] + 0.5, max(5, int((hi[2] - lo[2]) / 0.9) + 2))
        exo_y = np.linspace(1.35, 2.55, 4)
        for s in (-1.0, 1.0):
            x = float(hi[0] + off) if s > 0 else float(lo[0] - off)
            for y in exo_y:
                for z in exo_z:
                    pts.append((x, float(y), float(z)))
        exo_x = np.linspace(-0.85, 0.85, 5)
        for z in (float(lo[2] - off), float(hi[2] + off)):
            for x in exo_x:
                for y in np.linspace(1.55, 2.75, 4):
                    pts.append((float(x), float(y), z))
    return np.array(pts, np.float32)


def _protect_centers(model_id, info):
    """Точки крупного осмотра (радиус 0,60 м), которые категорически нельзя ни отсеивать, ни упрощать."""
    pts = []
    if model_id == "loco-cab":
        for k in ("firebox", "firedoor_open", "firedoor_shut", "throttle", "gauge", "radio", "brake", "reverser", "headlight_switch", "whistle"):
            if k in info.get("points", {}):
                pts.append(info["points"][k])
        # Проём топки, полка с чайником/табличкой, левые и правые приборы, рация
        pts += [
            [0.0, 1.64, -1.05], [0.0, 2.05, -1.10],
            [-0.65, 2.35, -1.08], [0.0, 2.55, -1.08], [0.70, 2.35, -1.08],
            [-0.86, 2.05, -1.20], [0.32, 2.44, -1.34],
        ]
    elif model_id == "wagon":
        # Печка, столики, часы/рамки на торцах, проёмы обеих дверей, плафоны ламп и бра (чтобы круглый обод плафона не гранил силуэт)
        pts += [
            [0.80, 1.45, 3.80], [0.80, 2.05, 3.80], [0.53, 1.41, 3.60],
            [-0.90, 1.85, 2.10], [0.90, 1.85, 2.10], [-0.90, 1.85, 0.70], [0.90, 1.85, -0.70],
            [0.0, 1.95, 4.28], [0.0, 2.65, 4.28], [0.55, 2.25, 4.28], [-0.55, 2.25, 4.28],
            [0.0, 1.95, -4.28], [0.0, 2.65, -4.28], [0.55, 2.25, -4.28], [-0.55, 2.25, -4.28],
        ]
        for l in info.get("lights", []):
            if "pos" in l:
                pts.append(l["pos"])
    elif model_id == "wagon-shop":
        # Верстак с тисками, стеллаж, двери, подвесные плафоны ламп
        pts += [
            [0.75, 1.85, 1.20], [0.75, 1.85, 2.20],
            [-0.80, 1.90, -0.50], [-0.80, 1.90, -1.50],
            [0.0, 1.95, 4.28], [0.0, 1.95, -4.28],
        ]
        for l in info.get("lights", []):
            if "pos" in l:
                pts.append(l["pos"])
    return np.array(pts, np.float32) if pts else np.zeros((0, 3), np.float32)


def _protected_tri_mask(Pw, F, centers, radius=0.60):
    if len(centers) == 0 or len(F) == 0:
        return np.zeros(len(F), bool)
    r2 = float(radius) ** 2
    # Вершина защищена, если ближе radius хотя бы к одной точке
    d2 = ((Pw[:, None, :] - centers[None, :, :]) ** 2).sum(2).min(1)
    vprot = d2 <= r2
    return vprot[F[:, 0]] | vprot[F[:, 1]] | vprot[F[:, 2]]


def _vis_mask_mesh(Pw, F, bvh, E, keep_mask=None):
    from mathutils import Vector
    nf = len(F)
    if nf == 0 or bvh is None or len(E) == 0:
        return np.ones(nf, bool)
    p0, p1, p2 = Pw[F[:, 0]], Pw[F[:, 1]], Pw[F[:, 2]]
    C = (p0 + p1 + p2) / 3.0
    cr = np.cross(p1 - p0, p2 - p0)
    L = np.linalg.norm(cr, axis=1)
    A = 0.5 * L
    N = cr / np.maximum(L, 1e-12)[:, None]

    D = E @ N.T - (C * N).sum(1)[None, :]
    vis = keep_mask.copy() if keep_mask is not None else np.zeros(nf, bool)
    rc = bvh.ray_cast

    for t in range(nf):
        if vis[t] or A[t] < 1e-10: continue
        ix = np.where(D[:, t] > 0.002)[0]
        if not len(ix): continue
        nt = N[t]; ct = C[t]
        dv = E[ix] - ct
        ds = np.linalg.norm(dv, axis=1)
        order = ix[np.argsort(-(D[ix, t] / np.maximum(ds, 1e-4) - 0.015 * ds))]
        if A[t] < 0.002:
            pts = (ct, 0.85 * p0[t] + 0.15 * ct, 0.85 * p1[t] + 0.15 * ct, 0.85 * p2[t] + 0.15 * ct)
        else:
            pts = (
                ct,
                0.88 * p0[t] + 0.12 * ct, 0.88 * p1[t] + 0.12 * ct, 0.88 * p2[t] + 0.12 * ct,
                0.5 * (p0[t] + p1[t]), 0.5 * (p1[t] + p2[t]), 0.5 * (p2[t] + p0[t]),
            )
        nv = nt * 0.002
        ok = False
        for e in E[order]:
            ev = Vector((float(e[0]), float(e[1]), float(e[2])))
            for pt in pts:
                ov = Vector((float(pt[0] + nv[0]), float(pt[1] + nv[1]), float(pt[2] + nv[2])))
                ray = ev - ov; ln = ray.length
                if ln <= 0.005: ok = True; break
                loc, _, _, _ = rc(ov, ray / ln, ln - 0.004)
                if loc is None: ok = True; break
            if ok: break
        vis[t] = ok

    q = np.round(Pw * 2000.0).astype(np.int64)
    _, pid = np.unique(q, axis=0, return_inverse=True)
    Fp = pid[F]
    edges = {}
    for t in range(nf):
        a, b, c = int(Fp[t, 0]), int(Fp[t, 1]), int(Fp[t, 2])
        for u, v in ((a, b), (b, c), (c, a)):
            edges.setdefault((u, v) if u < v else (v, u), []).append(t)
    add = vis.copy()
    for ts in edges.values():
        if len(ts) == 2 and vis[ts[0]] != vis[ts[1]] and float(np.dot(N[ts[0]], N[ts[1]])) > 0.5:
            add[ts[0]] = add[ts[1]] = True
    return add


def lossless_planar_simplify(m, target_ratio=0.72, err=0.008, prot_mask=None):
    """Бережное упрощение избыточной тесселяции (по слоям, без Prune, с жёстким сохранением UV1/нормалей).
    Защищённые треугольники (prot_mask) не трогаются вообще; граничные вершины на стыке с ними заморожены (vertex_lock)."""
    F, C, P = m["F"], m["C"], m["P"]
    if prot_mask is None:
        prot_mask = np.zeros(len(F), bool)
    ly = np.round(C[F[:, 0], 3] * 255.0).astype(np.int32)
    L = lod._meshopt()
    ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
    z = ctypes.c_size_t

    # Позиции всех вершин, входящих в защищённые треугольники (заморозим на границе, чтобы не было трещин)
    prot_pos = set()
    if prot_mask.any():
        pv = np.unique(F[prot_mask].ravel())
        pq = np.round(P[pv] * 2000.0).astype(np.int64)
        prot_pos = set(map(tuple, pq.tolist()))

    out_parts = []
    if prot_mask.any():
        p_sub = lod.compact_mesh(m, F[prot_mask])
        if p_sub is not None:
            out_parts.append(p_sub)

    free_all = ~prot_mask
    for l in np.unique(ly[free_all]):
        mask = free_all & (ly == l)
        sub = lod.compact_mesh(m, F[mask])
        if sub is None: continue
        nt = len(sub["F"])
        P_arr = np.ascontiguousarray(np.round(sub["P"] * 10000.0) / 10000.0, np.float32)
        ix = np.ascontiguousarray(sub["F"], np.uint32).ravel()
        A = np.ascontiguousarray(np.hstack([sub["N"], sub["UV1"], sub["UV0"], sub["C"][:, :3]]), np.float32)
        w = np.array([1.2, 1.2, 1.2, 4.0, 4.0, 0.35, 0.35, 0.6, 0.6, 0.6], np.float32)
        locks = np.zeros(len(P_arr), np.uint8)
        if prot_pos:
            sq = np.round(sub["P"] * 2000.0).astype(np.int64)
            for vi, key in enumerate(map(tuple, sq.tolist())):
                if key in prot_pos:
                    locks[vi] = 1
        out = np.empty(len(ix), np.uint32)
        r = ctypes.c_float()
        k = max(3, int(nt * target_ratio) * 3)
        n = L.meshopt_simplifyWithAttributes(
            ptr(out), ptr(ix), z(len(ix)), ptr(P_arr), z(len(P_arr)), z(12),
            ptr(A), z(40), ptr(w), z(10), ptr(locks), z(k),
            ctypes.c_float(err), ctypes.c_uint(0), ctypes.byref(r)
        )
        s = lod.compact_mesh(sub, out[:n].reshape(-1, 3)) if n > 0 else sub
        if s is not None:
            s["C"][:, 3] = l / 255.0
            out_parts.append(s)
    return lod.merge_meshes(out_parts, m["name"])


def cull_model(model_id, models_dir="assets/models", out_dir=None, planar_err=0.008, target_ratio=0.72, protect_radius=0.60):
    """Удалить никогда не видимые грани и избыточную тесселяцию из полной модели, защищая всё ближе protect_radius (0,6 м) от точек крупного осмотра."""
    out_dir = out_dir or models_dir
    os.makedirs(out_dir, exist_ok=True)
    src_glb = os.path.join(models_dir, f"{model_id}.glb")
    src_json = os.path.join(models_dir, f"{model_id}.json")
    ext_id = f"{model_id}-ext" if os.path.exists(os.path.join(models_dir, f"{model_id}-ext.glb")) else f"{model_id.split('-')[0]}-ext"
    ext_glb = os.path.join(models_dir, f"{ext_id}.glb")

    roots, nodes = unpack_glb_tree(src_glb)
    info = json.load(open(src_json))
    p_centers = _protect_centers(model_id, info)

    # Окклюдеры: только неподвижные непрозрачные сетки нутра + кузов снаружи (без mv/glass/glow!)
    inner_world = []
    for nd in nodes:
        if nd["mesh"] is None: continue
        if nd["logical"].startswith(("mv.", "glass", "glow")): continue
        inner_world.append((_world_pos(nd["mesh"], nd["mw"]), nd["mesh"]["F"]))
    occ_world = list(inner_world)
    if os.path.exists(ext_glb):
        for em in lod.unpack_glb(ext_glb):
            if not em["name"].startswith(("mv.", "glass", "glow")):
                occ_world.append((em["P"], em["F"]))
        print(f"[{model_id}] loaded exterior occluder {ext_id}.glb", flush=True)

    bvh = _build_bvh(occ_world)
    E = _eye_points_game(model_id, inner_world, bvh)
    print(f"[{model_id}] eye points: {len(E)}, protect centers: {len(p_centers)} (r={protect_radius}m)", flush=True)

    orig_tot = sum(len(nd["mesh"]["F"]) for nd in nodes if nd["mesh"] is not None)
    for nd in nodes:
        m = nd["mesh"]
        if m is None or nd["logical"].startswith("mv."):
            continue
        ln = nd["logical"]
        if ln == "glow.lamps" and len(m["F"]) > 500:
            nf0 = len(m["F"])
            nd["mesh"] = lod.simplify_mesh(m, 480, preserve_uv1=False)
            print(f"  {ln:16s}: simplify {nf0:6d} -> {len(nd['mesh']['F']):6d}", flush=True)
            continue
        if ln == "glass.cab" and len(m["F"]) > 300:
            nf0 = len(m["F"])
            nd["mesh"] = lod.simplify_mesh(m, 240, preserve_uv1=False)
            print(f"  {ln:16s}: simplify {nf0:6d} -> {len(nd['mesh']['F']):6d}", flush=True)
            continue
        if ln.startswith(("glass", "glow")):
            continue
        nf0 = len(m["F"])
        Pw = _world_pos(m, nd["mw"])
        prot0 = _protected_tri_mask(Pw, m["F"], p_centers, radius=protect_radius)
        vis = _vis_mask_mesh(Pw, m["F"], bvh, E, keep_mask=prot0) | prot0
        kept = lod.compact_mesh(m, m["F"][vis])
        nf1 = len(kept["F"]) if kept else 0
        n_prot = int(prot0.sum())
        print(f"  {ln:16s}: raycast {nf0:6d} -> {nf1:6d} (-{(1 - nf1/max(nf0,1))*100:.1f}%, protected={n_prot})", flush=True)
        # static_near — ближняя детализация кабины: её не упрощаем, только отсев невидимой изнанки вне защитной зоны
        if kept and planar_err > 0 and ln != "static_near":
            prot1 = prot0[vis]
            n_free = int((~prot1).sum())
            if n_free > 0:
                rem_ratio = max(0.55, min(0.92, (target_ratio * nf0 - n_prot) / max(n_free, 1)))
                kept = lossless_planar_simplify(kept, target_ratio=rem_ratio, err=planar_err, prot_mask=prot1)
                nf2 = len(kept["F"])
                print(f"  {ln:16s}: +gentle(err={planar_err}, free={n_free}) -> {nf2:6d} (-{(1 - nf2/max(nf0,1))*100:.1f}%)", flush=True)
        nd["mesh"] = kept

    new_tot = sum(len(nd["mesh"]["F"]) for nd in nodes if nd["mesh"] is not None)
    dst_glb = os.path.join(out_dir, f"{model_id}.glb")
    dst_json = os.path.join(out_dir, f"{model_id}.json")
    with tempfile.TemporaryDirectory() as td:
        raw = os.path.join(td, "raw.glb")
        write_glb_tree(roots, nodes, raw)
        subprocess.run([
            os.path.join(scans.KIT, "gltfpack"),
            "-i", raw, "-o", dst_glb,
            "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "16", "-vtf", "-vn", "8", "-vc", "8"
        ], capture_output=True, text=True, check=True)

    if "tris" in info:
        counts = {}
        for nd in nodes:
            if nd["mesh"] is not None:
                counts[nd["logical"]] = counts.get(nd["logical"], 0) + int(len(nd["mesh"]["F"]))
        for k in list(info["tris"].keys()):
            if k in counts:
                info["tris"][k] = counts[k]
    if "bytes" in info:
        info["bytes"][".glb"] = os.path.getsize(dst_glb)
    with open(dst_json, "w") as f:
        json.dump(info, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"[{model_id}] TOTAL tris {orig_tot} -> {new_tot} (-{(1 - new_tot/orig_tot)*100:.1f}%), "
          f"glb {os.path.getsize(src_glb)//1024} -> {os.path.getsize(dst_glb)//1024} KB", flush=True)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p1 = sub.add_parser("shadow")
    p1.add_argument("ids", nargs="+")
    p1.add_argument("--tris", type=int, default=6800)
    p1.add_argument("--out", default=None)
    p2 = sub.add_parser("cull")
    p2.add_argument("ids", nargs="+")
    p2.add_argument("--out", default=None)
    p2.add_argument("--planar", type=float, default=0.008)
    p3 = sub.add_parser("pack", help="Полный пост-проход после запечки: cull + lod1 + shadow")
    p3.add_argument("ids", nargs="+")
    p3.add_argument("--dir", default="assets/models")
    args = ap.parse_args(argv)
    if args.cmd == "shadow":
        for mid in args.ids: build_shadow(mid, target_tris=args.tris, out_dir=args.out)
    elif args.cmd == "cull":
        for mid in args.ids: cull_model(mid, out_dir=args.out, planar_err=args.planar)
    else:
        for mid in args.ids:
            cull_model(mid, models_dir=args.dir, out_dir=args.dir, planar_err=0.008)
            lod.build_lod1(mid, target_tris=5100 if mid == "loco-cab" else 5500, lm_size=512, models_dir=args.dir, out_dir=args.dir)
            build_shadow(mid, target_tris=6800, models_dir=args.dir, out_dir=args.dir)
