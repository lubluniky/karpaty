"""Сколько место стоит на диске и в видеопамяти: python3 tools/places/weigh.py [место…]. Геометрия — после распаковки meshopt, текстуры — ASTC/BC7 4×4 (байт на точку) с мипами."""
import json, os, struct, sys
D = "assets/world/places"; ids = sys.argv[1:] or sorted(f[:-4] for f in os.listdir(D) if f.endswith(".glb")); size = lambda f: struct.unpack("<II", open(f, "rb").read(28)[20:28]); MB = 1048576; tex = lambda f: size(f)[0] * size(f)[1] * 4 / 3
for i in ids:
    b = open(f"{D}/{i}.glb", "rb").read(); j = json.loads(b[20:20 + struct.unpack("<I", b[12:16])[0]]); geo = sum(v["byteLength"] for v in j["bufferViews"]); t = json.load(open(f"{D}/{i}.json"))["tris"]
    disk = sum(os.path.getsize(f"{D}/{i}{e}") for e in (".glb", "-lm.ktx2", ".json")); print(f"{i}: вызовов {len(t)}, треугольников {sum(t.values())}, диск {disk / MB:.2f} МБ, видеопамять {(geo + tex(f'{D}/{i}-lm.ktx2')) / MB:.2f} МБ (геометрия {geo / MB:.2f}, свет {tex(f'{D}/{i}-lm.ktx2') / MB:.2f})")
print(f"signs, общий: диск {os.path.getsize(D + '/signs.ktx2') / MB:.2f} МБ, видеопамять {tex(D + '/signs.ktx2') / MB:.2f} МБ")
