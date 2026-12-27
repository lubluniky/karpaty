"""Контактный лист моделей Poly Haven: python …/props/thumbs.py out/t.png id id …"""
import sys, io; from PIL import Image, ImageDraw; from concurrent.futures import ThreadPoolExecutor; from kit import scans
out, ids = sys.argv[1], sys.argv[2:]; W = 10; im = Image.new("RGB", (W * 200, -(-len(ids) // W) * 215), (90, 90, 90)); d = ImageDraw.Draw(im)
def g(i):
    try: return Image.open(io.BytesIO(scans.http(f"https://cdn.polyhaven.com/asset_img/thumbs/{i}.png?width=230&height=230"))).convert("RGBA").resize((200, 200))
    except Exception as e: print(i, e)
for n, (i, a) in enumerate(zip(ids, ThreadPoolExecutor(12).map(g, ids))):
    if a: im.paste(a, (n % W * 200, n // W * 215), a)
    d.text((n % W * 200 + 4, n // W * 215 + 201), i, fill="white")
im.save(out)
