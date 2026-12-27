"""Где запечка промахнулась: python hits.py m|f -> out/hits-<кто>.png (красное) и доля по частям."""
import sys, numpy as np
from PIL import Image
from kit.model import _raster; from partner.cloth import D
Z = np.load(f"{D}/{sys.argv[1]}-bake.npz"); S = int(Z["S"]); T = np.full((S, S), -1, np.int64); B = np.zeros((S, S, 3)); _raster(Z["U"], Z["F"], S, 0., T, B); _raster(Z["U"], Z["F"], S, 1.5, T, B); m = T >= 0; p = Z["PID"][T[m]]; h = Z["hit"]
for i, n in enumerate(Z["names"]): k = p == i; print(n, k.sum(), f"{h[k].mean() * 100:.0f}%" if k.any() else "")
a = np.zeros((S, S, 3), np.uint8); a[m] = np.where(h[:, None], (p[:, None] * [37, 53, 19]) % 120 + 80, [255, 0, 0]); Image.fromarray(a).resize((1024, 1024)).save(f"out/hits-{sys.argv[1]}.png")
