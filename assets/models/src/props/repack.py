"""Пережать готовое без запечки. Несжатые glb лежат в out/raw.
  python repack.py --raws            собрать out/raw из /tmp (самый свежий на каждую вещь)
  python repack.py --final [имя…]    сжать начисто в out/props и поправить json
  python repack.py имя:метка ключи…  собрать out/try/имя.метка.glb с ключами gltfpack"""
import glob, json, os, shutil, struct, subprocess, sys
NEAR = "axe flashlight ticket_left ticket_right".split()      # держат у самых глаз: цвет 1024, нормали 512
SMALL = "nails half note cloth key fuse bulb".split()      # мелочь: каждой свой лист 256 (игра грузит вещи по одной, общий лист завести нельзя)
METAL = "axe flashlight lantern radio shovel saw tin flare iron tea crowbar bucket nailgun gear key fuse bulb kettle clock stove thermos oil_lamp oilcan jerrycan toolbox hammer wrench vice".split()
GIFT = "warmer call gauze dynamo railkey watch".split()      # вещи попутчиков: вплотную к глазам, в памяти не больше двух
def keys(n):
    """Ключи сжатия. Цвет ETC1S (на Apple ложится в ETC2, полбайта на точку), нормали UASTC (ASTC 4x4, байт на точку). Грубость ETC1S на гладком металле идёт квадратами, ему UASTC."""
    b = n.split("-")[0]; q = lambda *a: [str(x) for x in a]; c, r, o = (512, 512, 256) if n in GIFT else (1024, 256, 256) if n in ("radio", "place3") else (512, 256, 128) if n in "tin flare iron saw tea".split() else (1024, 512, 256) if n in NEAR else (256, 256, 128) if n in SMALL else (512, 256, 256)
    return q("-tq", "color", 10, "-tl", "color", c, "-tl", "normal", r, "-tl", "attrib", o, "-tu", "normal", "-tq", "normal", 8) + (q("-tu", "attrib", "-tq", "attrib", 8) if b in METAL or b in GIFT else q("-tc", "attrib", "-tq", "attrib", 10))
def dims(f):
    """Размеры и вид карт внутри сжатого glb. ETC1S (supercompressionScheme 1) на iPad занимает полбайта на точку, UASTC байт."""
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); o = 28 + n; r = []
    for i in g.get("images", []): v = g["bufferViews"][i["bufferView"]]["byteOffset"] + o if "byteOffset" in g["bufferViews"][i["bufferView"]] else o; r.append((*struct.unpack("<II", b[v + 20:v + 28]), "etc1s" if struct.unpack("<I", b[v + 44:v + 48])[0] == 1 else "uastc"))
    return r
def final(n, src=None, out="out/props"):
    d = f"{out}/{n}.glb"; size = pack(src or f"out/raw/{n}.glb", d, keys(n)); f = d[:-4] + ".json"; j = json.load(open(f)) if os.path.exists(f) else {"id": n}; w = dims(d); j["bytes"] = size; j["maps"] = [list(x) for x in w]; j["gpu_kb"] = round(sum(a * b * (.5 if k == "etc1s" else 1) * 4 / 3 for a, b, k in w) / 1024); json.dump(j, open(f, "w"), ensure_ascii=False, indent=1); print(f"{n:14}{size // 1024:5} КБ  видео {j['gpu_kb']:5} КБ ", sizes(d), w, flush=True); return j
PACK = ["-kn", "-km", "-ke", "-cc", "-vt", "14", "-vn", "10", "-tj", "4", "-tc"]; KIT = os.environ.get("KIT", "/root/kit")
def head(f): b = open(f, "rb").read(); return json.loads(b[20:20 + struct.unpack("<I", b[12:16])[0]])
def pack(src, dst, keys):
    r = subprocess.run([KIT + "/gltfpack", "-i", src, "-o", dst, *PACK, *keys], capture_output=True, text=True)
    if r.returncode: raise SystemExit(f"gltfpack: {src}\n{r.stdout[-300:]}{r.stderr[-600:]}")
    return os.path.getsize(dst)
def sizes(f): g = head(f); return {i.get("name", n): g["bufferViews"][i["bufferView"]]["byteLength"] // 1024 for n, i in enumerate(g.get("images", []))}
def glow(n, k, out="out/props"):
    """Слабая добавка к цвету той же картой (линейные rgb): в рыжем рассеянном свете синего нет, и белая бумага без неё кирпичная. Держать ниже яркости стены, иначе светится в темноте."""
    f = f"{out}/{n}.glb"; b = open(f, "rb").read(); L = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + L])
    for m in g["materials"]: m["emissiveFactor"] = list(k); m["emissiveTexture"] = m["pbrMetallicRoughness"]["baseColorTexture"]
    j = json.dumps(g, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4); t = b[20 + L:]; open(f, "wb").write(struct.pack("<III", 0x46546C67, 2, 20 + len(j) + len(t)) + struct.pack("<II", len(j), 0x4E4F534A) + j + t); q = f[:-4] + ".json"; d = json.load(open(q)); d["bytes"] = os.path.getsize(f); json.dump(d, open(q, "w"), ensure_ascii=False, indent=1)
if __name__ == "__main__":
    if sys.argv[1] == "--raws":
        os.makedirs("out/raw", exist_ok=True); seen = {}
        for f in sorted(glob.glob("/tmp/*/a.glb"), key=os.path.getmtime):
            try: g = head(f); n = g["nodes"][g["scenes"][0]["nodes"][0]]["name"]
            except Exception as e: print("пропуск", f, type(e).__name__); continue
            if len(g.get("images", [])) == 3: seen[n] = f
        for n, f in seen.items():
            m = n.split(".")[0]; b = open(f, "rb").read(); k = struct.unpack("<I", b[12:16])[0]; j = b[20:20 + k].replace(b'"' + n.encode() + b'"', b'"' + m.encode() + b'"'); j += b" " * (k - len(j)); open(f"out/raw/{m}.glb", "wb").write(b[:20] + j + b[20 + k:])      # Blender дописал к имени .001, у узла должно быть имя вещи
        print(len(seen), " ".join(sorted(seen)))
    elif sys.argv[1] == "--final":
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(3) as ex: list(ex.map(final, sys.argv[2:] or sorted(os.path.basename(f)[:-4] for f in glob.glob("out/raw/*.glb"))))
    else:
        n, tag = sys.argv[1].split(":"); os.makedirs("out/try", exist_ok=True); d = f"out/try/{n}.{tag}.glb"; print(f"{n:12} {tag:8} {pack(f'out/raw/{n}.glb', d, sys.argv[2:]) // 1024:5} КБ", sizes(d))
