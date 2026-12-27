"""Забрать готовое из out/props в assets/models/props и показать таблицу: python3 …/take.py [id …]: без имён обновить уже взятые, новые называть"""
import glob, json, os, shutil, sys
D = "assets/models/props"; os.makedirs(D, exist_ok=True); tot = [0, 0]
for f in sorted(glob.glob("out/props/sheet-*.*")): shutil.copy(f, D)
for f in sorted(glob.glob("out/props/*.glb")):
    i = os.path.basename(f)[:-4]
    if (i not in sys.argv[1:]) if sys.argv[1:] else not os.path.exists(f'{D}/{i}.json'): continue      # без имён обновляем только уже взятое
    shutil.copy(f, D); shutil.copy(f[:-4] + ".json", D)
print("| id | треугольники | цвет, пикс. | файл, КБ | видеопамять, КБ | размер, м |\n| --- | --- | --- | --- | --- | --- |")
for f in sorted(glob.glob(D + "/*.json")):
    j = json.load(open(f))
    if 'items' not in j: continue      # предметы у пути, их хозяин montage-cars
    tot[0] += j['bytes'] * (not j['items']); tot[1] += j['gpu_kb'] * (not j['items'])
    if not j['items']: print(f"| {j['id']} | лист | {j['maps'][0][0]} | {j['bytes'] // 1024} | {j['gpu_kb']} | |"); continue
    v = [x for x in j["items"].values()]; lo = [min(x["min"][k] for x in v) for k in range(3)]; hi = [max(x["max"][k] for x in v) for k in range(3)]; tot[0] += j["bytes"]; tot[1] += j["gpu_kb"]; print(f"| {j['id']} | {sum(x['tris'] for x in v)} | {j['maps'][0][0] if 'maps' in j else j.get('sheet') or j['atlas']} | {j['bytes'] // 1024} | {j['gpu_kb']} | {' × '.join(f'{b - a:.2f}' for a, b in zip(lo, hi))} |")
print(f"\nВсего {tot[0] / 1e6:.1f} МБ на диске, {tot[1] / 1024:.0f} МБ видеопамяти")
