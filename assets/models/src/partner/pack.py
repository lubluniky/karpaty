"""Склеить человека с клипами: python pack.py m|f [клип,клип]  ->  out/partner-<кто>.glb и .json"""
import os, sys, pickle, numpy as np
from partner import glb
from partner.cloth import D
who = sys.argv[1]; only = sys.argv[2].split(",") if len(sys.argv) > 2 else None; q = pickle.load(open(f"{D}/{who}-ready.pkl", "rb"))
from partner import clips; cl = clips.all(clips.sockets(q["rig"]), who, only)
pace = cl.pop("pace", None); glb.write(f"out/partner-{who}.glb", f"partner-{who}", q["V"], q["N"], q["J"], q["W"], q["lods"], q["mats"], q["rig"], cl, UV=q["U"], extras={"face": q["face"], "height": q["height"], **({"pace": pace} if pace else {})})
