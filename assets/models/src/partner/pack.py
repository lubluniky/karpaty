"""Склеить человека: python pack.py КЛЮЧ [клип,клип]  ->  out/partner-<кто>.glb (m и f, с клипами) или out/who-<ключ>.glb и .json.
У шестерых клипов в файле нет: они общие, лежат в people-m.glb и people-f.glb (python pack.py people-m), в json стоит clips_from."""
import hashlib, json, os, struct, subprocess, sys, pickle, numpy as np
from partner import glb
from partner.cloth import D; from partner import who as people
who = sys.argv[1]; PEOPLE = who.startswith("people-"); who = who[-1] if PEOPLE else who; O = people.load(who); LEG = O["legacy"]; NAME = f"people-{who}" if PEOPLE else people.file(who)
only = sys.argv[2].split(",") if len(sys.argv) > 2 else None; q = None if PEOPLE else pickle.load(open(f"{D}/{who}-ready.pkl", "rb"))
if PEOPLE:      # один крошечный треугольник, чтобы gltfpack не выбросил кости
    from partner import clips, human; r = clips.sockets(human.make(who).rig); cl = clips.all(r, who, only); pace = cl.pop("pace", None); n = len(r.names); one = np.eye(3) * 1e-4 + r.pos["hips"]
    glb.write(f"out/{NAME}.glb", NAME, one, np.tile([0., 0, 1], (3, 1)), np.zeros((3, 4), np.uint8), np.tile([1., 0, 0, 0], (3, 1)), [[("body", np.array([[0, 1, 2]]))]], {"body": dict(color=(1., 1., 1.))}, r, cl, extras={"height": O["height"], "hips": [round(float(x), 4) for x in r.pos["hips"]], "pace": pace}); raise SystemExit
# Капюшон в наклоне вставал стаканом между воротом и рюкзаком: снимаем его здесь, развёртка и карты от этого не меняются.
b_ = np.load(f"{D}/{who}-bake.npz"); assert len(b_["V"]) == len(q["V"])
if LEG: gone = np.zeros(len(q["V"]), bool); gone[b_["F"][b_["PID"] == list(b_["names"]).index("hood")]] = True; q["lods"] = [[(k, np.asarray(f)[~gone[np.asarray(f)].all(1)]) for k, f in l] for l in q["lods"]]; print("без капюшона", [sum(len(f) for _, f in l) for l in q["lods"]])
# Волосы не запекаются: ставим свежие из hair.py вместо тех, что были при сборке. Куртка двусторонняя: сквозь ворот не должно быть видно фон.
from kit._simplify import simplify; from partner import hair, human; h = human.make(who); hv, hf, hu, hn, ht = people.pick(O["hair"])(h); hu = hair.place("hair", hu); j_, w_ = glb.top4(ht if isinstance(ht, dict) else hair.weights(h, hv), [str(x) for x in b_["bones"]]); k4 = q["J"].shape[1] - j_.shape[1]; o_ = len(q["V"]); old = np.zeros(o_, bool); old[b_["F"][b_["PID"] == list(b_["names"]).index("hair")]] = True
q["V"], q["N"], q["U"], q["J"], q["W"] = (np.concatenate([q[k], np.asarray(a, q[k].dtype)]) for k, a in (("V", hv), ("N", hn), ("U", hu), ("J", np.pad(j_, ((0, 0), (0, k4)))), ("W", np.pad(w_, ((0, 0), (0, k4)))))); q["mats"]["jacket" if LEG else "body"]["double"] = True; new = []
for l in q["lods"]:
    f = dict(l)["hair"]; m = old[f].all(1); r = min(1., m.sum() / len(hf)) if new else 1.; g = np.asarray(hf if r > .97 else simplify(hv.astype("f4"), hn.astype("f4"), hu.astype("f4"), hf.astype(np.uint32), r, .25)).reshape(-1, 3) + o_; new.append([(k, a if k != "hair" else np.concatenate([a[~m], g])) for k, a in l]); print("волосы", m.sum(), "->", len(g))
q["lods"] = new; print("треугольники", [sum(len(f) for _, f in l) for l in new])
from partner import clips; cl = clips.all(clips.sockets(q["rig"], *([O["belt"]] if "belt" in O else [])), who, only if LEG else ["idle", "walk", "climb"])
# Редукция оставляет в куртке иглы: стоит опустить руку, и такая выворачивается, а на двусторонней ткани это тёмная чёрточка. Смотрим куртку в покое, в стойке, на ходу и на лестнице и перекидываем у игл длинное ребро.
def posed(fr):
    fk = q["rig"].fk(fr); M = np.zeros((len(q["rig"].names), 3, 4))
    for i, b in enumerate(q["rig"].names): x, y, z, w = fk[b][0]; M[i, :, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]; M[i, :, 3] = fk[b][1] - M[i, :, :3] @ q["rig"].pos[b]
    T = np.einsum("vk,vkij->vij", q["W"] / q["W"].sum(1, keepdims=True), M[q["J"]]); return np.einsum("vij,vj->vi", T[:, :, :3], q["V"]) + T[:, :, 3], np.einsum("vij,vj->vi", T[:, :, :3], q["N"])
looks = [(q["V"], q["N"])] + [posed(cl[c]["frames"][i]) for c, i in (("idle", 0), ("walk", 0), ("walk", 12), ("climb", 0), ("climb", 9)) if c in cl]
def comb(F, n=0):
    long = lambda t: max(np.linalg.norm(q["V"][t[i]] - q["V"][t[i - 1]]) for i in range(3))
    def high(t):      # самая малая высота по всем позам, у вывернутого со знаком минус
        r = 9.
        for V, N in looks: a, b, c = V[t[0]], V[t[1]], V[t[2]]; x = np.cross(b - a, c - a); r = min(r, np.linalg.norm(x) / max(np.linalg.norm(b - a), np.linalg.norm(c - b), np.linalg.norm(a - c), 1e-9) * (1 if x @ (N[t[0]] + N[t[1]] + N[t[2]]) > 0 else -1))
        return r
    for _ in range(3):
        at = {(int(t[i]), int(t[(i + 1) % 3])): k for k, t in enumerate(F) for i in range(3)}; done = set()
        for k in range(len(F)):
            t = F[k].tolist(); h = high(t) if k not in done else 9.
            if h > .004 or long(t) < .012: continue
            best = None
            for i in range(3):
                a, b, m = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; o = at.get((b, a))
                if o is None or o in done: continue
                d = next(v for v in F[o].tolist() if v != a and v != b); u, w = (a, d, m), (d, b, m); g = min(high(u), high(w))
                if d != m and g > max(min(h, high(F[o].tolist())) + .0008, 0) and (best is None or g > best[0]): best = (g, o, u, w)
            if best: _, o, F[k], F[o] = best; done |= {k, o}; n += 1
    return n, sum(high(t) < 0 for t in F.tolist())
jk_ = np.zeros(len(q["V"]), bool); jk_[b_["F"][b_["PID"] == list(b_["names"]).index("jacket")]] = True
for l in q["lods"]:
    full = dict(l)["jacket" if LEG else "body"]; own = np.where(jk_[full].all(1))[0]; f = full[own]; t = q["V"][f]; x = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); bad = (x * q["N"][f].sum(1)).sum(1) < 0; f[bad] = f[bad][:, ::-1]; print("куртка: повёрнуто", bad.sum(), "перекинуто, осталось вывернутых хоть в одной позе", comb(f), "из", len(f)); full[own] = f
pace = cl.pop("pace", None)
if not LEG: cl, pace = {}, None
extras = {"face": q["face"], "height": q["height"], **({"pace": pace} if pace else {}), **({} if LEG else {"clips_from": "people-" + ("m" if O["male"] else "f"), "hips": [round(float(x), 4) for x in q["rig"].pos["hips"]]})}
glb.write(f"out/{NAME}.glb", NAME, q["V"], q["N"], q["J"], q["W"], q["lods"], q["mats"], q["rig"], cl, UV=q["U"], extras=extras, etc1s=())
# Картинки в XUASTC (tools/tex/glb.mjs): цвет 2048 блоком 8×8, нормали 512, на напарника около 2 МБ видеопамяти. TEX=0 — оставить как было.
o = f"out/{NAME}.glb"; C, N, M = os.environ.get("TEX", "8x8 6x6@512 8x8").split() if os.environ.get("TEX") != "0" else ("",) * 3
def swap(path, blobs):
    """Подставить в glb готовые картинки (по порядку images). Остальные куски не меняются, только переезжают."""
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; im = {i["bufferView"]: x for i, x in zip(J["images"], blobs)}; out = bytearray()
    for k, v in enumerate(J["bufferViews"]):
        q = v.get("extensions", {}).get("EXT_meshopt_compression", v)
        if q.get("buffer", 0) != 0: continue
        o = q.get("byteOffset", 0); x = im.get(k) or B[o:o + q["byteLength"]]; out += b"\0" * (-len(out) % 16); q["byteOffset"], q["byteLength"] = len(out), len(x); out += x
    out += b"\0" * (-len(out) % 4); J["buffers"][0]["byteLength"] = len(out); j = json.dumps(J, ensure_ascii=False, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    open(path, "wb").write(struct.pack("<4sIIII", b"glTF", 2, 28 + len(j) + len(out), len(j), 0x4E4F534A) + j + struct.pack("<II", len(out), 0x004E4942) + bytes(out))
def images(path): b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; J = json.loads(b[20:20 + n]); B = b[28 + n:]; return [B[(v := J["bufferViews"][i["bufferView"]]).get("byteOffset", 0):][:v["byteLength"]] for i in J["images"]]
def ffmpeg():
    """glb.mjs читает png через ffmpeg, а в образе Builder его нет. Делаем рядом такую же команду на Pillow: только этот один вызов, картинка -> rgba нужного размера."""
    import shutil, tempfile
    if shutil.which("ffmpeg"): return dict(os.environ)
    d = tempfile.mkdtemp(); f = d + "/ffmpeg"; open(f, "w").write(f"#!{sys.executable}\nimport sys, re\nfrom PIL import Image\na = sys.argv; m = re.search(r'scale=(\\d+):(\\d+)', ' '.join(a)); im = Image.open(a[a.index('-i') + 1]).convert('RGBA'); s = (int(m[1]), int(m[2])); im = im if im.size == s else im.resize(s, Image.LANCZOS); sys.stdout.buffer.write(im.tobytes())\n"); os.chmod(f, 0o755); return {**os.environ, "PATH": d + ":" + os.environ["PATH"]}
if C:      # сжатие идёт минуты, а меняются чаще клипы: готовые картинки держим по отпечатку исходных
    maps = [f"out/map-{who}-{k}.png" for k in ("color", "normal", "orm", "hair")]; key = hashlib.sha1("|".join((C, N, M)).encode() + b"".join(open(m, "rb").read() for m in maps) + open("tools/tex/glb.mjs", "rb").read()).hexdigest()[:16]; tag = f"{who}-tex-{C}-"; kept = f"{D}/{tag}{key}.pkl"
    if os.path.exists(kept): swap(o, pickle.load(open(kept, "rb"))); print("картинки из запаса", key)
    else: subprocess.run(["node", "tools/tex/glb.mjs", o, "--color", C, "--normal", N, "--orm", M, "--from-normal", f"out/map-{who}-normal.png", "--from-orm", f"out/map-{who}-orm.png"], check=True, env=ffmpeg()); [os.remove(f"{D}/{f}") for f in os.listdir(D) if f.startswith(tag)]; pickle.dump(images(o), open(kept, "wb"))
    j = json.load(open(o[:-4] + ".json")); j["bytes"] = os.path.getsize(o); j["parts"], j["tris"] = glb.facts(o); from partner import grip; j["grip"] = grip.table(o, j["height"], None); grip.save(o[:-4] + ".json", j); print("файл", j["bytes"])
