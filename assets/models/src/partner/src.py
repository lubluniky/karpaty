"""Источники людей, все CC0: MakeHuman (сетка, цели, кожа, брови, ресницы, мимика, вещи) и движения Mesh2Motion. Скачиваются один раз в кэш набора, поэтому переживут замену видеокарты.
    python assets/models/src/partner/src.py [пакет …]   скачать нужное сборке или названное
    from partner import src; src.path("skins02")       папка пакета"""
import fcntl, io, os, sys, shutil, tempfile, time, zipfile, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
KIT = os.environ.get("KIT", "/root/kit"); D = KIT + "/people-src"; UA = {"User-Agent": "asset-fetch/1.0"}; M = "https://files.makehumancommunity.org/"
URL = {"mh": "https://files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip", "mpfb": "https://github.com/makehumancommunity/mpfb2/archive/refs/heads/master.zip", "m2m": "https://github.com/scottpetrovic/mesh2motion-app/archive/refs/heads/main.zip",
       **{n: f"{M}asset_packs/{n}/{n}_cc0.zip" for n in ("skins01", "skins02", "eyebrows01", "eyelashes01", "hats01", "shoes01", "pants01", "poses01")}, "faceunits01": M + "functional/faceunits01.zip"}
NEED = ("mh", "mpfb", "m2m", "faceunits01")      # без этого человека не собрать; остальное качай по имени, когда понадобится
def get(u, parts=3):
    """Скачать кусками, но вежливо: на двенадцать соединений сервер MakeHuman ответил 429. Просит подождать — ждём, сколько просит."""
    r = urllib.request.urlopen(urllib.request.Request(u, headers={**UA, "Range": "bytes=0-0"}), timeout=60); size = int((r.headers.get("Content-Range") or "/0").split("/")[-1]) if r.status == 206 else 0
    if size < 20e6: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=900).read()
    k = -(-size // parts); f = lambda i: urllib.request.urlopen(urllib.request.Request(u, headers={**UA, "Range": f"bytes={i * k}-{min(size, (i + 1) * k) - 1}"}), timeout=600).read(); b = b"".join(ThreadPoolExecutor(parts).map(f, range(parts))); assert len(b) == size, (u, len(b), size); return b
def path(n):
    """Папка пакета. Качает один на весь кэш: остальные ждут замка и берут готовое."""
    fin = f"{D}/{n}"
    if os.path.exists(fin): return fin
    os.makedirs(D, exist_ok=True)
    with open(D + "/.lock", "w") as k:
        fcntl.flock(k, fcntl.LOCK_EX)
        if os.path.exists(fin): return fin
        for i in range(4):
            try: b = get(URL[n]); break
            except urllib.error.HTTPError as e:
                if e.code != 429 or i == 3: raise
                w = e.headers.get("Retry-After", ""); w = min(int(w) if w.isdigit() else 30 * (i + 1), 300); print(n, "сервер просит подождать, с:", w, flush=True); time.sleep(w)
        t = tempfile.mkdtemp(dir=D)
        try: zipfile.ZipFile(io.BytesIO(b)).extractall(t); os.chmod(t, 0o755); os.rename(t, fin)
        finally: shutil.rmtree(t, ignore_errors=True)
    return fin
def mpfb(): return path("mpfb") + "/mpfb2-master/src/mpfb/data"
def m2m(): return path("m2m") + "/mesh2motion-app-main/static/assets/human"
if __name__ == "__main__":
    for n in sys.argv[1:] or NEED: print(path(n), flush=True)
