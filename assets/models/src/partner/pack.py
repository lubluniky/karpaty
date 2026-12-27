"""Склеить человека с клипами: python pack.py m|f [клип,клип]  ->  out/partner-<кто>.glb и .json"""
import hashlib, json, os, struct, subprocess, sys, pickle, numpy as np
from partner import glb
from partner.cloth import D
who = sys.argv[1]; only = sys.argv[2].split(",") if len(sys.argv) > 2 else None; q = pickle.load(open(f"{D}/{who}-ready.pkl", "rb"))
# Капюшон в наклоне вставал стаканом между воротом и рюкзаком: снимаем его здесь, развёртка и карты от этого не меняются.
b_ = np.load(f"{D}/{who}-bake.npz"); assert len(b_["V"]) == len(q["V"]); gone = np.zeros(len(q["V"]), bool); gone[b_["F"][b_["PID"] == list(b_["names"]).index("hood")]] = True; q["lods"] = [[(k, np.asarray(f)[~gone[np.asarray(f)].all(1)]) for k, f in l] for l in q["lods"]]; print("без капюшона", [sum(len(f) for _, f in l) for l in q["lods"]])
from partner import clips; cl = clips.all(clips.sockets(q["rig"]), who, only)
pace = cl.pop("pace", None); glb.write(f"out/partner-{who}.glb", f"partner-{who}", q["V"], q["N"], q["J"], q["W"], q["lods"], q["mats"], q["rig"], cl, UV=q["U"], extras={"face": q["face"], "height": q["height"], **({"pace": pace} if pace else {})}, etc1s=())
# Картинки в XUASTC (tools/tex/glb.mjs): цвет 2048 блоком 8×8, нормали 512, на напарника около 2 МБ видеопамяти. TEX=0 — оставить как было.
o = f"out/partner-{who}.glb"; C, N, M = os.environ.get("TEX", "8x8 6x6@512 8x8").split() if os.environ.get("TEX") != "0" else ("",) * 3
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
if C:      # сжатие идёт минуты, а меняются чаще клипы: готовые картинки держим по отпечатку исходных
    maps = [f"out/map-{who}-{k}.png" for k in ("color", "normal", "orm", "hair")]; key = hashlib.sha1("|".join((C, N, M)).encode() + b"".join(open(m, "rb").read() for m in maps) + open("tools/tex/glb.mjs", "rb").read()).hexdigest()[:16]; tag = f"{who}-tex-{C}-"; kept = f"{D}/{tag}{key}.pkl"
    if os.path.exists(kept): swap(o, pickle.load(open(kept, "rb"))); print("картинки из запаса", key)
    else: subprocess.run(["node", "tools/tex/glb.mjs", o, "--color", C, "--normal", N, "--orm", M, "--from-normal", f"out/map-{who}-normal.png", "--from-orm", f"out/map-{who}-orm.png"], check=True); [os.remove(f"{D}/{f}") for f in os.listdir(D) if f.startswith(tag)]; pickle.dump(images(o), open(kept, "wb"))
    j = json.load(open(o[:-4] + ".json")); j["bytes"] = os.path.getsize(o); json.dump(j, open(o[:-4] + ".json", "w"), ensure_ascii=False, indent=1); print("файл", j["bytes"])
