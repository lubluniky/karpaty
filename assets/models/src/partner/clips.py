"""Клипы напарника: мокап Mesh2Motion (CC0) на нашем скелете и свои позы для скамьи. all(rig, who, only) -> {имя: клип, …, "pace": {…}}.
Имена как в AnimNames игры. hit — секунда касания, её читает игра (звук, искры, урон)."""
import numpy as np
from kit.anim import *; from people import moves; from partner import glb, mocap, sit
EYES = ("lid_l", "lid_r")
def lids(p, k, blink=34.):
    for b in EYES: p[b] = R(k * blink, 0, 0)
    return p
def pack(fr, loop, **ev): return dict(dur=(len(fr) - 1) / 30, fps=30, frames=fr, loop=loop, events=ev)
# имя: (источник, петля, настройки mocap.take, события)
SRC = dict(
    idle=("idle-subtle", True, dict(out=9), {}), walk=("walk-relaxed", True, dict(out=9), {}), run=("jog", True, dict(out=7), {}), chop=("chop-wood", True, dict(out=3), {}),
    crouch=("crouch-idle", True, dict(out=5), {}), carry=("walk-carry", True, dict(out=5), {}), stoke=("shovel-dig", True, dict(out=4), {}), pull=("rope-pull", True, dict(out=3), {}),
    hit=("hit-chest", False, dict(out=6), {}), down=("sit-ground-idle", True, dict(out=4), {}), revive=("fixing-kneeling", True, dict(out=5), {}), talk=("idle-talking", True, dict(out=8), {}))
def all(r, who, only=None):
    out, pc = {}, {}; bl = 34.
    if who == "f": SRC["walk"] = ("walk-female", True, dict(out=8), {}); SRC["run"] = ("run-female", True, dict(out=7), {})
    for n, (s, loop, kw, ev) in SRC.items():
        if only and n not in only: continue
        fr = mocap.take(r, s, **kw); gap = 0.
        if loop: fr, gap = mocap.close(fr)
        if n in ("walk", "run", "carry"): pc[n] = round(mocap.pace(r, fr), 2)
        out[n] = pack(fr, loop, **ev); print(f"{n:8s} {s:18s} {len(fr) / 30:.2f} с, стык {gap:.1f}°", f"шаг {pc[n]} м/с" if n in pc else "")
    if not only or "sit" in only: out["sit"] = glb.clip(3.8, lambda t: sit.awake(r, t))
    if not only or "sleep" in only: out["sleep"] = glb.clip(4.6, lambda t: lids(sit.sleep(r, t), 1.))
    if pc: out["pace"] = pc
    return out
