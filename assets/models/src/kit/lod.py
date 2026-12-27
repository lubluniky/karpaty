"""Генератор -lod1 для нутра (loco-cab, wagon, wagon-shop): 5–6 тыс. треугольников,
подвижные детали на месте, карта света 512² (≤256 КБ) из готовой -lm.ktx2.

Запуск на GPU:
    assets/models/src/kit/gpu neon 'python3 assets/models/src/kit/lod.py loco-cab wagon'
"""
import argparse, ctypes, json, os, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from kit import scans

_LIB = None
def _meshopt():
    global _LIB
    if _LIB is None:
        _LIB = ctypes.CDLL(os.path.join(os.path.dirname(__file__), "libmeshopt.so"))
        _LIB.meshopt_simplifyWithAttributes.restype = ctypes.c_size_t
        _LIB.meshopt_simplify.restype = ctypes.c_size_t
        _LIB.meshopt_simplifySloppy.restype = ctypes.c_size_t
    return _LIB

_UNPACK_JS = r"""
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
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

const named = (o) => {
  let p = o;
  while (p && !/^(mv|glass|glow|static|roof)/.test(p.name)) p = p.parent;
  return p?.name || o.name || 'static';
};

const meta = [];
const chunks = [];
let offset = 0;
const push = (arr) => {
  const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  const start = offset;
  chunks.push(b);
  offset += b.length;
  return [start, b.length];
};

const v = new THREE.Vector3();
const nrmMat = new THREE.Matrix3();
g.scene.traverse((o) => {
  if (!o.isMesh) return;
  const geom = o.geometry;
  const pos = geom.attributes.position;
  if (!pos) return;
  const nv = pos.count;
  const P = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
    P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
  }
  const N = new Float32Array(nv * 3);
  const na = geom.attributes.normal;
  if (na) {
    nrmMat.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < nv; i++) {
      v.fromBufferAttribute(na, i).applyMatrix3(nrmMat).normalize();
      N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z;
    }
  }
  const readAttr = (a, k, def) => {
    if (!a) return null;
    const out = new Float32Array(nv * k);
    for (let i = 0; i < nv; i++) {
      out[i * k] = a.getX(i);
      if (k > 1) out[i * k + 1] = a.getY(i);
      if (k > 2) out[i * k + 2] = a.getZ(i);
      if (k > 3) out[i * k + 3] = a.getW ? a.getW(i) : def;
    }
    return out;
  };
  const uv0 = readAttr(geom.attributes.uv, 2, 0);
  const uv1 = readAttr(geom.attributes.uv1, 2, 0);
  const col = readAttr(geom.attributes.color, 4, 1);
  let idx;
  if (geom.index) {
    idx = new Uint32Array(geom.index.count);
    for (let i = 0; i < idx.length; i++) idx[i] = geom.index.getX(i);
  } else {
    idx = new Uint32Array(nv);
    for (let i = 0; i < nv; i++) idx[i] = i;
  }
  // If matrixWorld has negative determinant, flip winding
  if (o.matrixWorld.determinant() < 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t;
    }
  }
  meta.push({
    name: named(o),
    nv,
    ni: idx.length,
    P: push(P),
    N: push(N),
    UV0: uv0 ? push(uv0) : null,
    UV1: uv1 ? push(uv1) : null,
    C: col ? push(col) : null,
    I: push(idx),
  });
});

fs.writeFileSync(path.join(outDir, 'meshes.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(outDir, 'meshes.json'), JSON.stringify(meta));
"""

def unpack_glb(glb_path):
    """Распаковать (в т.ч. meshopt + quantization) .glb в мировых координатах через Three.js."""
    with tempfile.TemporaryDirectory() as td:
        js = os.path.join(scans.KIT, f"_unpack_{os.getpid()}.mjs")
        try:
            open(js, "w").write(_UNPACK_JS)
            env = {**os.environ, "KIT": scans.KIT}
            subprocess.run(["node", js, os.path.abspath(glb_path), td], env=env, check=True)
        finally:
            if os.path.exists(js): os.remove(js)
        raw = open(os.path.join(td, "meshes.bin"), "rb").read()
        meta = json.load(open(os.path.join(td, "meshes.json")))
    out = []
    for m in meta:
        def sl(k, dt, cols):
            if m[k] is None: return None
            s, l = m[k]
            a = np.frombuffer(raw, dtype=dt, count=l // np.dtype(dt).itemsize, offset=s).copy()
            return a.reshape(-1, cols) if cols > 1 else a
        out.append({
            "name": m["name"],
            "P": sl("P", np.float32, 3),
            "N": sl("N", np.float32, 3),
            "UV0": sl("UV0", np.float32, 2),
            "UV1": sl("UV1", np.float32, 2),
            "C": sl("C", np.float32, 4),
            "F": sl("I", np.uint32, 3),
        })
    return out

def merge_meshes(ms, name):
    """Склеить несколько мешей одного класса в один."""
    if not ms: return None
    need_uv0 = any(m["UV0"] is not None for m in ms)
    need_uv1 = any(m["UV1"] is not None for m in ms)
    need_c = any(m["C"] is not None for m in ms)
    Ps, Ns, U0s, U1s, Cs, Fs = [], [], [], [], [], []
    off = 0
    for m in ms:
        nv = len(m["P"])
        Ps.append(m["P"]); Ns.append(m["N"])
        if need_uv0: U0s.append(m["UV0"] if m["UV0"] is not None else np.zeros((nv, 2), np.float32))
        if need_uv1: U1s.append(m["UV1"] if m["UV1"] is not None else np.zeros((nv, 2), np.float32))
        if need_c: Cs.append(m["C"] if m["C"] is not None else np.ones((nv, 4), np.float32))
        Fs.append(m["F"] + off)
        off += nv
    return {
        "name": name,
        "P": np.vstack(Ps), "N": np.vstack(Ns),
        "UV0": np.vstack(U0s) if need_uv0 else None,
        "UV1": np.vstack(U1s) if need_uv1 else None,
        "C": np.vstack(Cs) if need_c else None,
        "F": np.vstack(Fs).astype(np.uint32),
    }

def compact_mesh(m, F):
    """Оставить только используемые вершины."""
    if len(F) == 0:
        return None
    uniq, inv = np.unique(F.ravel(), return_inverse=True)
    return {
        "name": m["name"],
        "P": m["P"][uniq].copy(),
        "N": m["N"][uniq].copy(),
        "UV0": m["UV0"][uniq].copy() if m["UV0"] is not None else None,
        "UV1": m["UV1"][uniq].copy() if m["UV1"] is not None else None,
        "C": m["C"][uniq].copy() if m["C"] is not None else None,
        "F": inv.reshape(-1, 3).astype(np.uint32),
    }

def drop_tiny_components(m, max_diag=0.055, max_area=0.005):
    """Удалить микро-детали (заклёпки, болты, стрелки), невидимые сквозь окна."""
    P, F = m["P"], m["F"]
    if len(F) == 0: return m, 0
    # Сшиваем вершины по 3D-позиции (шаг 0.5 мм) для поиска связных деталей
    q = np.round(P * 2000.).astype(np.int64)
    _, pid = np.unique(q, axis=0, return_inverse=True)
    npv = int(pid.max()) + 1
    Fp = pid[F]
    e = np.vstack([Fp[:, [0, 1]], Fp[:, [1, 2]], Fp[:, [2, 0]]])
    _, lab = connected_components(coo_matrix((np.ones(len(e), np.int8), (e[:, 0], e[:, 1])), (npv, npv)), False)
    flab = lab[Fp[:, 0]]
    nc = int(lab.max()) + 1
    # Площадь и диагональ AABB каждого компонента
    p0, p1, p2 = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    areas = 0.5 * np.linalg.norm(np.cross(p1 - p0, p2 - p0), axis=1)
    c_area = np.bincount(flab, areas, nc)
    c_min = np.full((nc, 3), np.inf, np.float32)
    c_max = np.full((nc, 3), -np.inf, np.float32)
    vlab = lab[pid]
    np.minimum.at(c_min, vlab, P)
    np.maximum.at(c_max, vlab, P)
    c_diag = np.linalg.norm(c_max - c_min, axis=1)
    keep_c = ~((c_diag < max_diag) & (c_area < max_area))
    keep_f = keep_c[flab]
    dropped = int((~keep_f).sum())
    if dropped == 0 or not keep_f.any():
        return m, 0
    return compact_mesh(m, F[keep_f]), dropped

def simplify_mesh(m, target_tris, preserve_uv1=True):
    """Упростить меш через meshopt_simplifyWithAttributes, не ломая UV1/нормали."""
    F = m["F"]
    cur = len(F)
    if cur <= target_tris or target_tris <= 0:
        return m
    L = _meshopt()
    P_arr = np.ascontiguousarray(np.round(m["P"] * 10000.0) / 10000.0, np.float32)
    ix = np.ascontiguousarray(F, np.uint32).ravel()
    nv = len(P_arr)
    ni = len(ix)
    ptr = lambda a: a.ctypes.data_as(ctypes.c_void_p)
    z = ctypes.c_size_t
    k = max(3, int(target_tris) * 3)

    # Собираем атрибуты: N(3) + [UV1(2)] + [UV0(2)] + [RGB(3)]
    parts = [m["N"]]
    w_base = [0.5, 0.5, 0.5]
    if preserve_uv1 and m["UV1"] is not None:
        parts.append(m["UV1"]); w_base += [2.5, 2.5]
    if m["UV0"] is not None:
        parts.append(m["UV0"]); w_base += [0.15, 0.15]
    if m["C"] is not None:
        parts.append(m["C"][:, :3]); w_base += [0.35, 0.35, 0.35]
    A = np.ascontiguousarray(np.hstack(parts), np.float32)
    na = A.shape[1]
    stride = na * 4

    best_out, best_n = ix, ni
    # В meshoptimizer: 0=default, 8=SimplifyPrune (отсекает мелкие острова по мере необходимости)
    plans = [
        (0.04, 0, 1.0),
        (0.08, 8, 0.8),
        (0.16, 8, 0.5),
        (0.30, 8, 0.25),
    ]
    for err, opt, ws in plans:
        w = np.ascontiguousarray(np.array(w_base, np.float32) * ws)
        if preserve_uv1 and m["UV1"] is not None:
            w[3:5] = max(0.8, w_base[3] * ws)
        out = np.empty(ni, np.uint32)
        res_err = ctypes.c_float()
        n = L.meshopt_simplifyWithAttributes(
            ptr(out), ptr(ix), z(ni),
            ptr(P_arr), z(nv), z(12),
            ptr(A), z(stride), ptr(w), z(na),
            None, z(k), ctypes.c_float(err), ctypes.c_uint(opt), ctypes.byref(res_err)
        )
        if n > 0 and n < best_n:
            best_out, best_n = out[:n].copy(), n
        if n <= k * 1.10:
            break
    if best_n > k * 1.20:
        out = np.empty(ni, np.uint32)
        res_err = ctypes.c_float()
        if preserve_uv1 and m["UV1"] is not None:
            A2 = np.ascontiguousarray(np.hstack([m["N"], m["UV1"]]), np.float32)
            w2 = np.array([0.2, 0.2, 0.2, 0.6, 0.6], np.float32)
            n = L.meshopt_simplifyWithAttributes(
                ptr(out), ptr(ix), z(ni), ptr(P_arr), z(nv), z(12),
                ptr(A2), z(20), ptr(w2), z(5),
                None, z(k), ctypes.c_float(0.5), ctypes.c_uint(8), ctypes.byref(res_err)
            )
        else:
            n = L.meshopt_simplify(ptr(out), ptr(ix), z(ni), ptr(P_arr), z(nv), z(12), z(k), ctypes.c_float(0.5), ctypes.c_uint(8), ctypes.byref(res_err))
        if n > 0 and n < best_n:
            best_out, best_n = out[:n].copy(), n
    return compact_mesh(m, best_out.reshape(-1, 3))

def simplify_surf_by_layer(m, target_tris):
    """Упростить surf-меш отдельно по каждому слою материала (color.a), чтобы слои никогда не мешались."""
    F, P, C = m["F"], m["P"], m["C"]
    ly = np.round(C[F[:, 0], 3] * 255.).astype(np.int32)
    uniq_ly = np.unique(ly)
    p0, p1, p2 = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]
    areas = 0.5 * np.linalg.norm(np.cross(p1 - p0, p2 - p0), axis=1)

    parts = []
    weights = []
    for l in uniq_ly:
        mask = (ly == l)
        sub = compact_mesh(m, F[mask])
        if sub is None: continue
        a = float(areas[mask].sum())
        nt = len(sub["F"])
        # Вес пропорционален площади и исходной сложности, чтобы крупные стены/скамьи не облысели
        w = (max(a, 1e-4) ** 0.55) * (nt ** 0.45)
        parts.append((int(l), sub, a, nt))
        weights.append(w)

    wsum = sum(weights) or 1.0
    out_parts = []
    for (l, sub, a, nt), w in zip(parts, weights):
        tgt = max(12, min(nt, int(round(target_tris * w / wsum))))
        s = simplify_mesh(sub, tgt, preserve_uv1=True)
        if s is not None:
            # Жёстко фиксируем точный байт слоя
            s["C"][:, 3] = l / 255.0
            out_parts.append(s)
    merged = merge_meshes(out_parts, m["name"])
    # Если из-за швов вышло заметно выше цели — второй проход чуть жёстче на самых тяжёлых слоях
    if merged and len(merged["F"]) > target_tris * 1.12:
        scale = target_tris / len(merged["F"])
        out2 = []
        for s in out_parts:
            nt = len(s["F"])
            tgt = max(8, int(round(nt * scale)))
            s2 = simplify_mesh(s, tgt, preserve_uv1=True)
            if s2 is not None:
                s2["C"][:, 3] = s["C"][0, 3]
                out2.append(s2)
        merged = merge_meshes(out2, m["name"])
    return merged

def write_glb(meshes, out_path):
    """Записать валидный glTF 2.0 (.glb) с именами узлов в extras.name и материалами surf/glass/glow."""
    buf = bytearray()
    views = []
    accs = []
    def add_buf(arr, target=None):
        while len(buf) % 4: buf.append(0)
        off = len(buf)
        b = arr.tobytes()
        buf.extend(b)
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
    gmeshes, nodes = [], []

    for m in meshes:
        if m is None or len(m["F"]) == 0: continue
        n = m["name"]
        k = "glass" if n.startswith("glass") else "glow" if n.startswith("glow") else "surf"
        attrs = {}
        attrs["POSITION"] = add_acc(np.ascontiguousarray(m["P"], np.float32), 5126, "VEC3", 34962, minmax=True)
        attrs["NORMAL"] = add_acc(np.ascontiguousarray(m["N"], np.float32), 5126, "VEC3", 34962)
        if m["UV0"] is not None:
            attrs["TEXCOORD_0"] = add_acc(np.ascontiguousarray(m["UV0"], np.float32), 5126, "VEC2", 34962)
        if m["UV1"] is not None:
            attrs["TEXCOORD_1"] = add_acc(np.ascontiguousarray(m["UV1"], np.float32), 5126, "VEC2", 34962)
        if m["C"] is not None:
            attrs["COLOR_0"] = add_acc(np.ascontiguousarray(np.clip(m["C"], 0, 1), np.float32), 5126, "VEC4", 34962)
        idx = add_acc(np.ascontiguousarray(m["F"].ravel(), np.uint32), 5125, "SCALAR", 34963)
        mi = len(gmeshes)
        gmeshes.append({"name": n, "primitives": [{"attributes": attrs, "indices": idx, "material": mat_idx[k]}]})
        nodes.append({"name": n, "mesh": mi, "extras": {"name": n}})

    while len(buf) % 4: buf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": "kit/lod.py"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": gmeshes,
        "materials": mats,
        "accessors": accs,
        "bufferViews": views,
        "buffers": [{"byteLength": len(buf)}],
    }
    jbytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(jbytes) % 4: jbytes += b" "
    total = 12 + 8 + len(jbytes) + 8 + len(buf)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(jbytes), 0x4E4F534A))
        f.write(jbytes)
        f.write(struct.pack("<II", len(buf), 0x004E4942))
        f.write(buf)

def downscale_lm(src_ktx2, dst_ktx2, size=512, max_bytes=256 * 1024, rdo_start=2.5):
    """Уменьшить карту света вчетверо по памяти (1024→512) без premultiplied-alpha и уложить в ≤256 КБ."""
    K, env = scans.ktx()
    th = os.environ.get("KTX_THREADS", "6")
    with tempfile.TemporaryDirectory() as td:
        p0 = os.path.join(td, "lm0.png")
        p1 = os.path.join(td, "lm512.png")
        subprocess.run([K, "extract", "--level", "0", src_ktx2, p0], env=env, check=True, capture_output=True)
        im = Image.open(p0).convert("RGBA")
        # Поканальный LANCZOS, чтобы альфа не зануляла RGB
        chans = [c.resize((size, size), Image.LANCZOS) for c in im.split()]
        Image.merge("RGBA", chans).save(p1)
        for rdo in (rdo_start, rdo_start + 0.8, rdo_start + 1.8, rdo_start + 3.0):
            subprocess.run([
                K, "create", "--format", "R8G8B8A8_UNORM", "--assign-tf", "linear",
                "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2",
                "--uastc-rdo", "--uastc-rdo-l", f"{rdo:.1f}", "--zstd", "18", "--threads", th,
                p1, dst_ktx2
            ], env=env, check=True, capture_output=True)
            sz = os.path.getsize(dst_ktx2)
            if sz <= max_bytes:
                return sz, rdo
        return os.path.getsize(dst_ktx2), rdo

def build_lod1(model_id, target_tris=5400, lm_size=512, models_dir="assets/models", out_dir=None):
    out_dir = out_dir or models_dir
    os.makedirs(out_dir, exist_ok=True)
    src_glb = os.path.join(models_dir, f"{model_id}.glb")
    src_json = os.path.join(models_dir, f"{model_id}.json")
    src_lm = os.path.join(models_dir, f"{model_id}-lm.ktx2")
    dst_id = f"{model_id}-lod1"
    dst_glb = os.path.join(out_dir, f"{dst_id}.glb")
    dst_json = os.path.join(out_dir, f"{dst_id}.json")
    dst_lm = os.path.join(out_dir, f"{dst_id}-lm.ktx2")

    info0 = json.load(open(src_json))
    cuts = info0.get("cut", {})
    ms = unpack_glb(src_glb)
    orig_tris = sum(len(m["F"]) for m in ms)

    surf_ms, glass_ms, cut_ms, glow_groups = [], [], [], {}
    for m in ms:
        n = m["name"]
        if n in cuts:
            cut_ms.append(m)
        elif n.startswith("glass"):
            glass_ms.append(m)
        elif n.startswith("glow"):
            # Топки в -lod1 нет: с 28 м в шуровку не заглянуть, а угли просвечивали рыжим пятном между котлом и баком.
            # Мелкие циферблаты и шкалу рации (без текстуры dials.ktx2) из -lod1 убираем — в окна/дверь не видны и экономят вызовы.
            if n in ("glow.firebed", "glow.furnace"):
                continue
            elif n == "glow.gauge":
                gname = "glow.lamp"
            elif n in ("glow.dials", "glow.scale") or n.startswith("glow.radio"):
                continue
            else:
                gname = n
            glow_groups.setdefault(gname, []).append(m)
        else:
            surf_ms.append(m)

    out_meshes = []
    # 1. Cut-меши (например glass.net)
    for m in cut_ms:
        tgt = min(len(m["F"]), 240)
        s = simplify_mesh(m, tgt, preserve_uv1=False) if len(m["F"]) > tgt else m
        if s: out_meshes.append(s)

    # 2. Стёкла
    if glass_ms:
        gm = merge_meshes(glass_ms, "glass.lod")
        if len(gm["F"]) > 160:
            gm = simplify_mesh(gm, 140, preserve_uv1=False)
        if gm: out_meshes.append(gm)

    # 3. Светящиеся детали (лампы, угли)
    glow_budget = {"glow.lamps": 320, "glow.ember": 140, "glow.lamp": 70}
    for gname, gms in sorted(glow_groups.items()):
        gm = merge_meshes(gms, gname)
        tgt = glow_budget.get(gname, 80)
        if len(gm["F"]) > tgt:
            gm = simplify_mesh(gm, tgt, preserve_uv1=False)
        if gm: out_meshes.append(gm)

    non_surf_tris = sum(len(m["F"]) for m in out_meshes)

    # 4. Основная поверхность: static + static_near + mv.* (в покое) -> один static
    sm = merge_meshes(surf_ms, "static")
    sm, dropped = drop_tiny_components(sm, max_diag=0.055, max_area=0.005)
    surf_budget = max(2000, target_tris - non_surf_tris)
    sm = simplify_surf_by_layer(sm, surf_budget)
    out_meshes.insert(0, sm)

    # 5. Запись GLB и сжатие gltfpack
    with tempfile.TemporaryDirectory() as td:
        raw_glb = os.path.join(td, "raw.glb")
        write_glb(out_meshes, raw_glb)
        r = subprocess.run([
            os.path.join(scans.KIT, "gltfpack"),
            "-i", raw_glb, "-o", dst_glb,
            "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "16", "-vtf", "-vn", "8", "-vc", "8"
        ], capture_output=True, text=True, check=True)

    # 6. Карта света 512² ≤ 256 КБ
    lm_bytes, rdo_used = downscale_lm(src_lm, dst_lm, size=lm_size)

    # 7. Метаданные JSON (формат как у loco-ext-lod1, без mv)
    tris_map = {m["name"]: int(len(m["F"])) for m in out_meshes}
    out_info = {
        "id": dst_id,
        "layers": info0.get("layers", "train"),
        "tris": tris_map,
    }
    if cuts:
        kept_cuts = {k: v for k, v in cuts.items() if k in tris_map}
        if kept_cuts: out_info["cut"] = kept_cuts
    if "scale" in info0:
        out_info["scale"] = info0["scale"]
    out_info["bytes"] = {
        ".glb": os.path.getsize(dst_glb),
        "-lm.ktx2": lm_bytes,
    }
    json.dump(out_info, open(dst_json, "w"), ensure_ascii=False, indent=1)

    tot = sum(tris_map.values())
    print(f"[{dst_id}] tris {orig_tris} -> {tot} (dropped tiny={dropped}), "
          f"glb {os.path.getsize(src_glb)//1024}->{out_info['bytes']['.glb']//1024} KB, "
          f"lm {os.path.getsize(src_lm)//1024}->{lm_bytes//1024} KB (rdo={rdo_used:.1f}), parts={tris_map}",
          flush=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="+")
    ap.add_argument("--tris", type=int, default=5400)
    ap.add_argument("--lm", type=int, default=512)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    for mid in args.ids:
        build_lod1(mid, target_tris=args.tris, lm_size=args.lm, out_dir=args.out)
