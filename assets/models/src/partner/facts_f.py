"""Число треугольников в json — как в самом glb: python facts_f.py файл.glb …  gltfpack выбрасывает вырожденные уже после того, как json посчитан, и сборка Мавки на этом останавливалась."""
import json, struct, sys
for f in sys.argv[1:]:
    b = open(f, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; g = json.loads(b[20:20 + n]); p = f[:-4] + ".json"; j = json.load(open(p)); nd = {x.get("name"): x["mesh"] for x in g["nodes"] if "mesh" in x}
    parts = [{g["materials"][q["material"]]["name"]: g["accessors"][q["indices"]]["count"] // 3 for q in g["meshes"][nd[f"lod{l}_mesh"]]["primitives"]} for l in range(3)]; tris = [sum(x.values()) for x in parts]
    if tris != j["tris"]: print(f, j["tris"], "->", tris); j["tris"], j["parts"] = tris, parts; json.dump(j, open(p, "w"), indent=1, ensure_ascii=False)
