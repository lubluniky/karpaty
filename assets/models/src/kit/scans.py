"""Библиотека поверхностей из сканов CC0. Слой = имя из ART.md.
  python assets/models/src/kit/scans.py get [слой…]     скачать в общий кэш kit/scans/<слой>-<версия>/{color,normal,rough,metal,ao}.jpg
  python assets/models/src/kit/scans.py sheet out/s.png  показать все слои одной картинкой
  python assets/models/src/kit/scans.py arrays train     собрать массивы текстур в assets/textures/
  python assets/models/src/kit/scans.py ready deep out/surf-deep     слои картинками, дальше node tools/tex/pack.mjs surf-deep"""
import os, sys, io, json, zlib, shutil, tempfile, zipfile, urllib.request, subprocess, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
KIT = os.environ.get("KIT", "/cache/kit"); TMP = "/tmp/kit"; D = KIT + "/scans"; UA = {"User-Agent": "asset-fetch/1.0"}
# слой: источник, сколько метров покрывает плитка, вдоль какой оси текстуры идут волокна (u/v/""), правка (яркость, насыщенность, тон rgb), шероховатость (множитель, сдвиг), металл (число или "map")
L = {
 "veneer":  dict(src="ph:lacquered_cherry_wood", m=1.2, grain="u", tone=(1.05, .85, (1., .84, .66)), rough=(.8, .04), metal=0),
 "floor":   dict(src="ph:wood_floor_worn", m=2.0, grain="u", tone=(.62, .8, (1., .95, .88)), rough=(1., 0), metal=0),
 "planks":  dict(src="ph:weathered_planks", m=1.6, grain="v", tone=(.72, .7, (1, .98, .95)), rough=(1., 0), metal=0),
 "siding":  dict(src="ph:wood_peeling_paint_weathered", m=1.6, grain="u", tone=(.7, .8, (1, 1, 1)), rough=(1., 0), metal=0),
 "leather": dict(src="ph:brown_leather", m=.8, grain="", tone=(.62, .9, (1., .86, .78)), rough=(.85, 0), metal=0),
 "boiler":  dict(src="acg:Metal046B", m=1.0, grain="", tone=(.36, .35, (1, .97, .93)), rough=(.9, .16), metal=.3),      # закопчённая краска по железу: с metal=1 ночью просто чёрная дыра
 "paint": dict(src="ph:green_metal_rust", m=1.6, grain="", tone=(1.9, .22, (1, 1, 1)), rough=(1., 0), metal=.05),
 "rust": dict(src="ph:rust_coarse_01", m=1.0, grain="", tone=(.62, .8, (1, .96, .92)), rough=(1., .05), metal=.15),
 "iron": dict(src="acg:Metal021", m=.9, grain="", tone=(.55, .55, (1, .97, .93)), rough=(1., .05), metal=.8),
 "brass":   dict(src="acg:Metal007", m=.6, grain="", tone=(.75, .95, (1, .92, .75)), rough=(1., .08), metal=.95),
 "cloth":   dict(src="ph:rough_linen", m=.5, grain="", tone=(.6, .8, (1., .82, .72)), rough=(1., 0), metal=0),
 "enamel":  dict(src="ph:painted_plaster_wall", m=1.6, grain="", tone=(.8, .8, (1., .96, .84)), rough=(.75, 0), metal=0),
 "coal": dict(src="acg:Rock035", m=.6, grain="", tone=(.55, .15, (1, 1, 1.05)), rough=(.7, 0), metal=0),
 "bark":    dict(src="ph:pine_bark", m=1.0, grain="v", tone=(.8, .9, (1, 1, 1)), rough=(1., 0), metal=0),
 "log":     dict(src="ph:rough_wood", m=.8, grain="v", tone=(.85, .9, (1, .95, .85)), rough=(1., 0), metal=0),
 "bakelite": dict(src="acg:Plastic010", m=.6, grain="", tone=(.14, .5, (1, .9, .85)), rough=(.9, 0), metal=0),
 "steel":   dict(src="acg:Metal012", m=.6, grain="", tone=(.55, .5, (1, .98, .95)), rough=(1., .05), metal=.95),      # тёртые рукоятки, штоки
 # станции и путь
 "gravel": dict(src="ph:gray_rocks", m=1.2, grain="", tone=(.6, .7, (1, .98, .95)), rough=(1., 0), metal=0),
 "sleeper": dict(src="ph:weathered_brown_planks", m=1.6, grain="u", tone=(.55, .7, (1, .97, .94)), rough=(.8, 0), metal=0),
 "brick":   dict(src="ph:worn_brick_wall", m=1.6, grain="", tone=(.75, .8, (1, 1, 1)), rough=(1., 0), metal=0),
 "concrete": dict(src="ph:concrete_wall_006", m=2.0, grain="", tone=(.7, .8, (1, 1, 1)), rough=(1., 0), metal=0),
 "slate":   dict(src="ph:asbestos_sheet", m=1.6, grain="", tone=(.7, .8, (1, 1, 1)), rough=(1., 0), metal=0),
 "moss":    dict(src="ph:mossy_rock", m=1.2, grain="", tone=(.7, .9, (1, 1, 1)), rough=(1., 0), metal=0),
 "peeled":  dict(src="ph:peeling_painted_wall", m=1.6, grain="", tone=(.75, .8, (1, 1, 1)), rough=(1., 0), metal=0),
 # тоннель, перевал, «Світанок». wet=(сила, сколько потёков, зерно) — вода стекает по стене: темнее и глаже полосами; ice=(скан льда, доля, зерно) — наледь поверх своего же камня
 "tunnel":  dict(src="ph:rock_wall_08", m=2.4, grain="", tone=(.98, .7, (.96, 1, 1.02)), rough=(.72, 0), metal=0, wet=(.88, .74, 3)),
 "soot":    dict(src="ph:medieval_red_brick", m=2.0, grain="", tone=(.29, .35, (1, .96, .92)), rough=(1., 0), metal=0, wet=(.34, .22, 8)),
 "rock":    dict(src="ph:rock_face_03", m=2.7, grain="", tone=(.60, .28, (.97, 1, 1.04)), rough=(1., 0), metal=0),
 "ice":     dict(src="ph:rock_face_03", m=2.7, grain="", tone=(.60, .28, (.97, 1, 1.04)), rough=(1., 0), metal=0, ice=("acg:Ice003", .66, 5)),
 "snow":    dict(src="acg:Snow006", m=2.0, grain="", tone=(.68, .5, (.97, .99, 1.03)), rough=(0., .88), metal=0),
 "packed":  dict(src="ph:snow_01", m=2.0, grain="", tone=(.72, .6, (.97, .99, 1.03)), rough=(.75, 0), metal=0),
 "tile":    dict(src="ph:floor_tiles_06", m=1.6, grain="", tone=(.80, .75, (1, .98, .93)), rough=(.62, 0), metal=0),
 "stucco":  dict(src="acg:PaintedPlaster010", m=2.2, grain="", tone=(.82, .75, (1, .99, .95)), rough=(1.1, .05), metal=0),
}
SETS = {"train": ["veneer", "floor", "planks", "siding", "leather", "boiler", "paint", "rust", "iron", "brass", "cloth", "enamel", "coal", "bark", "log", "bakelite", "steel"], "world": ["gravel", "sleeper", "rust", "iron", "brick", "concrete", "slate", "moss", "peeled", "planks"], "deep": ["tunnel", "soot", "rock", "ice", "snow", "packed", "tile", "stucco"]}
def http(u): return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read()
def tone(im, t):
    a = np.asarray(im.convert("RGB"), np.float32) / 255; b, s, c = t; g = a @ np.array([.3, .59, .11], np.float32); return Image.fromarray((np.clip((g[..., None] + (a - g[..., None]) * s) * b * np.array(c, np.float32), 0, 1) * 255 + .5).astype(np.uint8))
def raw(src):
    """Скан с сайта: {color, normal, rough, ao, metal}, чего нет, того нет."""
    k, i = src.split(":"); f = {}
    if k == "ph":
        j = json.loads(http(f"https://api.polyhaven.com/files/{i}")); pick = lambda *ks: next((j[x]["1k"]["jpg"]["url"] for x in ks if x in j and "1k" in j[x] and "jpg" in j[x]["1k"]), None); want = dict(color=pick("Diffuse", "diffuse", "col_1", "Color"), normal=pick("nor_gl"), rough=pick("Rough"), ao=pick("AO"), metal=pick("Metal"))
        for a, u in want.items():
            if u: f[a] = Image.open(io.BytesIO(http(u)))
    else:
        z = zipfile.ZipFile(io.BytesIO(http(f"https://ambientcg.com/get?file={i}_1K-JPG.zip")))
        for a, s in dict(color="_Color.", normal="_NormalGL.", rough="_Roughness.", ao="_AmbientOcclusion.", metal="_Metalness.").items():
            m = [x for x in z.namelist() if s in x]
            if m: f[a] = Image.open(io.BytesIO(z.read(m[0])))
    return f
def cloud(seed, fu, fv, share, soft=.12, S=1024):
    """Бесшовные пятна 0…1: fu и fv — сколько пятен помещается по ширине и высоте плитки, share — какую долю площади они занимают."""
    u, v = np.meshgrid(np.fft.fftfreq(S) * S / fu, np.fft.fftfreq(S) * S / fv); n = 0.
    for o, w in ((1, 1.), (2.3, .45), (5.1, .2)): n = n + w * np.real(np.fft.ifft2(np.fft.fft2(np.random.default_rng(seed + int(o)).normal(size=(S, S))) * np.exp(-(u ** 2 + v ** 2) / 2 / o ** 2) * (np.hypot(u, v) > .2))) * S / o / (fu * fv) ** .5
    n = (n - n.mean()) / n.std(); q = np.quantile(n, 1 - share); t = np.clip((n - q) / soft / 2 + .5, 0, 1); return (t * t * (3 - 2 * t)).astype(np.float32)
def get(n):
    o = L[n]; fin = f"{D}/{n}-{zlib.crc32(repr(sorted(o.items())).encode()):08x}"
    if os.path.exists(fin): return fin
    os.makedirs(D, exist_ok=True); d = tempfile.mkdtemp(dir=D); f = raw(o["src"]); S = (1024, 1024); c = f["color"].convert("RGB").resize(S, Image.LANCZOS)
    if "ao" in f: ao = np.asarray(f["ao"].convert("L").resize(S), np.float32) / 255; c = Image.fromarray((np.asarray(c, np.float32) * (.4 + .6 * ao[..., None])).astype(np.uint8))
    c = tone(c, o["tone"]); nm = f.get("normal", Image.new("RGB", S, (128, 128, 255))).convert("RGB").resize(S, Image.LANCZOS)
    r = np.asarray(f["rough"].convert("L").resize(S), np.float32) / 255 if "rough" in f else np.full(S, .7, np.float32); r = np.clip(r * o["rough"][0] + o["rough"][1], .04, 1)
    if "wet" in o: k, share, sd = o["wet"]; w = cloud(sd, 9, 1.6, share, .95) * k; c, nm, r = wash(c, .42 * w, nm, .20 * w, r * (1 - w) + .19 * w, w)
    if "ice" in o:
        q = raw(o["ice"][0]); w = cloud(o["ice"][2], 2.6, 2.2, o["ice"][1], .35); ic = np.asarray(tone(q["color"].resize(S, Image.LANCZOS), (1.25, .45, (.97, 1, 1.04))), np.float32); a = np.asarray(c, np.float32); g = ic.mean(-1, keepdims=True) / 255
        a = a * (1 - w[..., None]) + (a * .45 + ic * .62) * w[..., None]; c = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); _, nm, r = wash(c, 0 * w, nm, .82 * w, r * (1 - w) + (.09 + .30 * g[..., 0]) * w)
    c.save(d + "/color.jpg", quality=94); nm.save(d + "/normal.jpg", quality=95); Image.fromarray((np.clip(r, .04, 1) * 255).astype(np.uint8)).save(d + "/rough.jpg", quality=94)
    m = np.asarray(f["metal"].convert("L").resize(S), np.float32) / 255 if "metal" in f and o["metal"] > .5 else np.full(S, o["metal"], np.float32); Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).save(d + "/metal.jpg", quality=94); os.chmod(d, 0o755)
    try: os.rename(d, fin)
    except OSError: shutil.rmtree(d)
    return fin
def wash(c, dark, nm, flat, r, rip=None):
    """Плёнка воды или льда: темнит, сглаживает рельеф, меняет шероховатость. rip — сила ряби: без неё мокрое блестит только на швах."""
    a = np.asarray(c, np.float32) * (1 - dark[..., None]); n = np.asarray(nm, np.float32); n = n + (np.array([128, 128, 255], np.float32) - n) * flat[..., None]
    if rip is not None: h = cloud(77, 30, 11, .5, 1.6) + cloud(78, 12, 4, .5, 1.6); n[..., 0] -= (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * rip * 420; n[..., 1] += (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * rip * 420
    return Image.fromarray(a.astype(np.uint8)), Image.fromarray(np.clip(n, 0, 255).astype(np.uint8)), r
def getall(ns=None): return list(ThreadPoolExecutor(8).map(get, ns or L))
def tryout(out, *src):
    """Сравнить сканы-кандидаты: tryout("out/t.png", "ph:rust_coarse_01", …)"""
    for i, x in enumerate(src): L[f"t{i}-{x.split(':')[1]}"] = dict(src=x, m=1, grain="", tone=(1, 1, (1, 1, 1)), rough=(1., 0), metal=0)
    for k in [k for k in L if not k.startswith("t") or "-" not in k]: L.pop(k)
    sheet(out)
def sheet(out):
    getall(); W = 6; H = -(-len(L) // W); im = Image.new("RGB", (W * 340, H * 364), (20, 20, 20))
    from PIL import ImageDraw
    for i, n in enumerate(L): x, y = i % W * 340, i // W * 364; c = Image.open(get(n) + "/color.jpg").resize((340, 340)); im.paste(c, (x, y)); ImageDraw.Draw(im).text((x + 6, y + 345), f"{i} {n}  {L[n]['src']}", (230, 230, 230))
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True); im.save(out)
LO = {"boiler", "steel", "bakelite", "brass", "coal", "leather", "rust", "slate"}          # слои без мелкой фактуры в альбедо (для режима двух массивов split=True: 512 вместо 1024)
def ready(s, out):
    """Готовые слои набора (уже с водой и льдом) картинками для tools/tex/pack.mjs."""
    getall(SETS[s])
    for n in SETS[s]:
        os.makedirs(f"{out}/{n}", exist_ok=True)
        for k in ("color", "normal", "rough", "metal"): shutil.copy(f"{get(n)}/{k}.jpg", f"{out}/{n}/")
def ktx(): return KIT + "/ktx/bin/ktx", {**os.environ, "LD_LIBRARY_PATH": KIT + "/ktx/lib"}
def _nrm_png(d, dst, sz):
    """Упаковать RG=normal, B=rough, A=metal. Ресайз строго по отдельным каналам (PIL.resize на RGBA делает premultiplied alpha и стирает каналы при metal=0)."""
    nm = Image.open(d + "/normal.jpg").convert("RGB"); r = Image.open(d + "/rough.jpg").convert("L"); m = Image.open(d + "/metal.jpg").convert("L")
    if sz != nm.width: nm, r, m = nm.resize((sz, sz), Image.LANCZOS), r.resize((sz, sz), Image.LANCZOS), m.resize((sz, sz), Image.LANCZOS)
    nm = np.asarray(nm, np.uint8); Image.fromarray(np.dstack([nm[..., 0], nm[..., 1], np.asarray(r, np.uint8), np.asarray(m, np.uint8)])).save(dst)
def arrays(s, out="assets/textures", nrm=512, rdo=2, split=False, col=1024):
    ns = SETS[s]; getall(ns); t = TMP + "/arr"; os.makedirs(t, exist_ok=True); os.makedirs(out, exist_ok=True); K, env = ktx(); th = os.environ.get("KTX_THREADS", str(max(4, len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else 8)))
    A, Alo, B = [], [], []; hi, lo, mp = [], [], []
    for n in ns:
        d = get(n); c = Image.open(d + "/color.jpg").convert("RGB")
        if split and n in LO:
            p = f"{t}/{n}-c512.png"; c.resize((512, 512), Image.LANCZOS).save(p); Alo.append(p); mp.append([1, len(lo)]); lo.append(n)
        else:
            p = f"{t}/{n}-c{col}.png"; (c if col == 1024 else c.resize((col, col), Image.LANCZOS)).save(p); A.append(p); mp.append([0, len(hi)]); hi.append(n)
        pn = f"{t}/{n}-n{nrm}.png"; _nrm_png(d, pn, nrm); B.append(pn)
    job = [
        [K, "create", "--format", "R8G8B8_SRGB", "--layers", str(len(A)), "--generate-mipmap", "--encode", "basis-lz", "--clevel", "3", "--qlevel", "200", "--threads", th, *A, f"{out}/surf-{s}-color.ktx2"],
        [K, "create", "--format", "R8G8B8A8_UNORM", "--assign-tf", "linear", "--layers", str(len(ns)), "--generate-mipmap", "--encode", "uastc", "--uastc-quality", "2", "--uastc-rdo", "--uastc-rdo-l", str(rdo), "--zstd", "18", "--threads", th, *B, f"{out}/surf-{s}-nrm.ktx2"],
    ]
    if Alo: job.append([K, "create", "--format", "R8G8B8_SRGB", "--layers", str(len(Alo)), "--generate-mipmap", "--encode", "basis-lz", "--clevel", "3", "--qlevel", "200", "--threads", th, *Alo, f"{out}/surf-{s}-color-lo.ktx2"])
    for r in ThreadPoolExecutor(len(job)).map(lambda c: subprocess.run(c, env=env, capture_output=True, text=True), job): print(r.stdout[-300:], r.stderr[-600:])
    meta = {"layers": ns, "metres": [L[n]["m"] for n in ns], "source": [L[n]["src"] for n in ns], "color_size": col, "nrm_size": nrm}
    if Alo: meta |= {"color_lo_size": 512, "hi": hi, "lo": lo, "map": mp}
    json.dump(meta, open(f"{out}/surf-{s}.json", "w"), indent=1); print({f: round(os.path.getsize(f"{out}/{f}") / 1e6, 2) for f in os.listdir(out) if f.startswith("surf-" + s)})
if __name__ == "__main__":
    a = sys.argv[1:]; opt = {x.split("=")[0]: x.split("=")[1] for x in a[1:] if "=" in x}; pos = [x for x in a[1:] if "=" not in x]
    {"get": lambda: print(*getall(pos or None)), "sheet": lambda: sheet(pos[0]), "ready": lambda: ready(*pos), "try": lambda: tryout(*pos), "arrays": lambda: [arrays(x, nrm=int(opt.get("nrm", 512)), col=int(opt.get("col", 1024)), rdo=float(opt.get("rdo", 2)), split=opt.get("split", "0") in ("1", "true")) for x in pos or SETS]}[a[0]]()
