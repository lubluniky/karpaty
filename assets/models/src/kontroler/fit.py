"""Быстрая проверка поз без сетки и рендера: достаёт ли рука, где суставы. python fit.py (секунды, нужен kontroler_hi.pkl)"""
import os, sys, pickle; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")); import numpy as np
from kit.anim import *; from kontroler import poses
d = pickle.load(open("/tmp/stage-people/kontroler_hi.pkl", "rb")); R = Rig(); [R.bone(n, d["par"][n], d["pos"][n]) for n in d["names"]]; R.tail = d["tail"]
if __name__ == "__main__":
    for nm in sys.argv[1:] or ("aisle", "door"):
        W = R.fk(getattr(poses, nm)(R)); print(nm, {k: W[k][1].round(2).tolist() for k in ("hips", "chest", "neck", "head", "upperarm_l", "forearm_l", "hand_l", "middle_03_l", "hand_r", "punch", "calf_l", "foot_l", "foot_r")})
