"""Склеить человека с клипами: python pack.py m|f [клип,клип]  ->  out/partner-<кто>.glb и .json"""
import json, os, subprocess, sys, pickle, numpy as np
from partner import glb
from partner.cloth import D
who = sys.argv[1]; only = sys.argv[2].split(",") if len(sys.argv) > 2 else None; q = pickle.load(open(f"{D}/{who}-ready.pkl", "rb"))
from partner import clips; cl = clips.all(clips.sockets(q["rig"]), who, only)
pace = cl.pop("pace", None); glb.write(f"out/partner-{who}.glb", f"partner-{who}", q["V"], q["N"], q["J"], q["W"], q["lods"], q["mats"], q["rig"], cl, UV=q["U"], extras={"face": q["face"], "height": q["height"], **({"pace": pace} if pace else {})}, etc1s=())
# Картинки в XUASTC (tools/tex/glb.mjs): цвет 2048 блоком 8×8, нормали 512, на напарника около 2 МБ видеопамяти. TEX=0 — оставить как было.
o = f"out/partner-{who}.glb"; C, N, M = os.environ.get("TEX", "8x8 6x6@512 8x8").split() if os.environ.get("TEX") != "0" else ("",) * 3
if C: subprocess.run(["node", "tools/tex/glb.mjs", o, "--color", C, "--normal", N, "--orm", M, "--from-normal", f"out/map-{who}-normal.png", "--from-orm", f"out/map-{who}-orm.png"], check=True); j = json.load(open(o[:-4] + ".json")); j["bytes"] = os.path.getsize(o); json.dump(j, open(o[:-4] + ".json", "w"), ensure_ascii=False, indent=1); print("файл", j["bytes"])
