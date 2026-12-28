"""Проверка слоёв экрана выбора числами: python client/src/ui/bake/choosecheck.py [папка]. Красное печатает и выходит с кодом 1."""
import os, sys, json, numpy as np
from PIL import Image
D = sys.argv[1] if len(sys.argv) > 1 else "assets/ui/choose"; J = json.load(open(D + "/choose.json")); bad = 0
def say(ok, *t):
    global bad; bad += not ok; print("ок   " if ok else "ПЛОХО", *t)
for k, text in (("wide", .72), ("tall", .70)):
    if k not in J: say(False, k, "нет вида"); continue
    w, h = J[k]["size"]; P = J[k]["people"]; say(len(P) == 6, k, "людей", len(P)); dark = np.asarray(Image.open(f"{D}/{k}-dark.webp").convert("RGB")).astype(float); say(dark.shape[:2] == (h, w), k, "тёмный кадр", dark.shape[1::-1]); lum = dark @ [.2126, .7152, .0722]
    hole = (lum[h // 2:] < 8).mean(); say(hole < .10, k, "темнее 8 из 255 в нижней половине %.1f %%" % (hole * 100))
    lit = Image.open(f"{D}/{k}-lit.webp").size if os.path.exists(f"{D}/{k}-lit.webp") else None; say(lit == (w // 2, h // 2), k, "lit", lit)
    for i, p in P.items():
        a = np.asarray(Image.open(f"{D}/{k}-{i}.webp").convert("RGBA")).astype(float); x, y, rw, rh = p["rect"]; H, W = a.shape[:2]; x0, y0 = round(x * w), round(y * h); al = a[..., 3]
        if p.get("cold"): c_ = np.asarray(Image.open(f"{D}/{k}-{i}-cold.webp").convert("RGBA")).astype(float); m_ = al > 128; say(c_.shape == a.shape and (a[m_][:, 0] / a[m_][:, 2].clip(1)).mean() > 1.5 * (c_[m_][:, 0] / c_[m_][:, 2].clip(1)).mean(), k, i, "холодный слой: красного к синему %.2f против %.2f" % ((c_[m_][:, 0] / c_[m_][:, 2].clip(1)).mean(), (a[m_][:, 0] / a[m_][:, 2].clip(1)).mean()))
        say(abs(W - rw * w) < 1.5 and abs(H - rh * h) < 1.5, k, i, "размер", (W, H)); edge = [al[:, 0].max() * (x0 > 0), al[:, -1].max() * (x0 + W < w - 1), al[0].max() * (y0 > 0), al[-1].max() * (y0 + H < h - 1)]; say(max(edge) <= 5, k, i, "alpha по краям", [int(e) for e in edge]); say(rw <= .42, k, i, "ширина %.2f" % rw); say(p["item"][1] < .70 and p["face"][1] + p["face"][3] < text, k, i, "вещь на высоте %.2f" % p["item"][1])
        A = al[..., None] / 255; C = dark[y0:y0 + H, x0:x0 + W] * (1 - A) + a[..., :3] * A; fx, fy, fw, fh = p["face"]; f = C[int((fy + fh * .3) * h) - y0:int((fy + fh * .75) * h) - y0, int((fx + fw * .28) * w) - x0:int((fx + fw * .72) * w) - x0]; L = f @ [.2126, .7152, .0722]; say(np.percentile(L, 98) < 235 and np.percentile(L, 60) > 60, k, i, "лицо в луче: середина %d, светлое %d" % (np.percentile(L, 50), np.percentile(L, 98)))
    kb = sum(os.path.getsize(f"{D}/{f}") for f in os.listdir(D) if f.startswith(k)) / 1024; say(kb < 2560, k, "вес %d КБ" % kb)
sys.exit(bool(bad))
