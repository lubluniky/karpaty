"""Источники людей, все CC0: MakeHuman (сетка, цели, кожа, брови, ресницы, мимика, вещи) и движения Mesh2Motion. Скачиваются один раз в кэш набора, поэтому переживут замену видеокарты.
    python assets/models/src/partner/src.py            скачать всё
    from partner import src; src.path("skins02")       папка пакета"""
import io, os, sys, shutil, tempfile, zipfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
KIT = os.environ.get("KIT", "/root/kit"); D = KIT + "/people-src"; UA = {"User-Agent": "asset-fetch/1.0"}; M = "https://files.makehumancommunity.org/"
URL = {"mh": "https://files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip", "mpfb": "https://github.com/makehumancommunity/mpfb2/archive/refs/heads/master.zip", "m2m": "https://github.com/scottpetrovic/mesh2motion-app/archive/refs/heads/main.zip",
       **{n: f"{M}asset_packs/{n}/{n}_cc0.zip" for n in ("skins01", "skins02", "eyebrows01", "eyelashes01", "hats01", "shoes01", "pants01", "hair01", "poses01")}, "faceunits01": M + "functional/faceunits01.zip"}
def get(u, parts=12):
    """Скачать кусками параллельно: сервер MakeHuman отдаёт одному соединению меньше мегабайта в секунду."""
    r = urllib.request.urlopen(urllib.request.Request(u, headers={**UA, "Range": "bytes=0-0"}), timeout=60); size = int((r.headers.get("Content-Range") or "/0").split("/")[-1]) if r.status == 206 else 0
    if size < 20e6: return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=900).read()
    k = -(-size // parts); f = lambda i: urllib.request.urlopen(urllib.request.Request(u, headers={**UA, "Range": f"bytes={i * k}-{min(size, (i + 1) * k) - 1}"}), timeout=600).read(); b = b"".join(ThreadPoolExecutor(parts).map(f, range(parts))); assert len(b) == size, (u, len(b), size); return b
def path(n):
    fin = f"{D}/{n}"
    if os.path.exists(fin): return fin
    os.makedirs(D, exist_ok=True); t = tempfile.mkdtemp(dir=D); b = get(URL[n]); zipfile.ZipFile(io.BytesIO(b)).extractall(t); os.chmod(t, 0o755)
    try: os.rename(t, fin)
    except OSError: shutil.rmtree(t)
    return fin
def mpfb(): return path("mpfb") + "/mpfb2-master/src/mpfb/data"
def m2m(): return path("m2m") + "/mesh2motion-app-main/static/assets/human"
def safe(n):
    for _ in range(4):
        try: return path(n)
        except Exception as e: err = e
    return f"{n}: {err}"
if __name__ == "__main__": print(*ThreadPoolExecutor(3).map(safe, sys.argv[1:] or URL), sep="\n")
