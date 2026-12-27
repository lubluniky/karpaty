"""Клипы напарника: мокап Mesh2Motion (CC0) на нашем скелете и свои позы для скамьи. all(rig, who, only) -> {имя: клип, …, "pace": {…}}.
Имена как в AnimNames игры. hit — секунда касания, её читает игра (звук, искры, урон)."""
import numpy as np
from kit.anim import *; from people import moves; from partner import glb, mocap, sit
EYES = ("lid_l", "lid_r")
def lids(p, k, blink=34.):
    for b in EYES: p[b] = R(k * blink, 0, 0)
    return p
def nopack(p):
    """Рюкзак снят: на скамье за спиной спинка."""
    p.scale = {"pack": (.001,) * 3}; return p
def sockets(r):
    """Гнездо вещи в кулаке: ноль в середине хвата, +Y вещи к большому пальцу (обух топора вверх), -Z (лезвие) от предплечья."""
    r.rot = {}
    for s, x in (("l", 1), ("r", -1)):
        f, h = r.pos[f"fingers_{s}"], r.pos[f"hand_{s}"]; f0 = f - h; f0 = f0 / np.linalg.norm(f0); n0 = np.array([-x * .82, -.35, .10]); n0 = n0 - (n0 @ f0) * f0; n0 /= np.linalg.norm(n0); y = np.cross(f0, n0); y = y if y[2] > 0 else -y; z = -f0; r.bone(f"socket_hand_{s}", f"hand_{s}", h + (f - h) * .92 + n0 * .030); r.rot[f"socket_hand_{s}"] = mat2q(np.stack([np.cross(y, z), y, z], 1))
    return r
def pack(fr, loop, **ev): return dict(dur=(len(fr) - 1) / 30, fps=30, frames=fr, loop=loop, events=ev)
# имя: (источник, петля, настройки mocap.take, события)
SRC = dict(
    idle=("idle-a", True, dict(out=6), {}), walk=("walk-relaxed", True, dict(out=3), {}), run=("jog", True, dict(out=4, fing="soft"), {}), chop=("mining", True, dict(out=2, fing="fist"), dict(tool=dict())),
    crouch=("crouch-idle", True, dict(out=5), {}), carry=("walk-carry", True, dict(out=4, fing="soft"), {}), stoke=("shovel-dig", True, dict(out=3, fing="fist"), dict(tool=dict(hi=.55))), pull=("rope-pull", True, dict(out=3, fing="fist"), {}),
    hit=("hit-chest", False, dict(out=5, fing="soft"), {}), down=("sit-ground-idle", True, dict(out=4), {}), revive=("fixing-kneeling", True, dict(out=4, fing="soft"), {}), talk=("idle-talking", True, dict(out=5), {}))
def all(r, who, only=None):
    out, pc = {}, {}; bl = 34.
    SRC.update({n: (n[1:], False, dict(out=3), {}) for n in only or () if n[0] == "@"})      # @имя — посмотреть источник как есть
    if who == "f": SRC["walk"] = ("walk-female", True, dict(out=3), {}); SRC["run"] = ("run-female", True, dict(out=3, fing="soft"), {})
    for n, (s, loop, kw, ev) in SRC.items():
        if only and n not in only: continue
        fr = mocap.take(r, s, **kw); gap = 0.
        ev = dict(ev); tl = ev.pop("tool", None)
        if tl is not None: fr = mocap.tool(r, fr, **tl)
        if loop: fr, gap = mocap.close(fr)
        if n == "chop":      # удар — обух ниже всего
            y = [(lambda W: (W["hand_r"][1] + qrot(W["hand_r"][0], r.pos["socket_hand_r"] - r.pos["hand_r"] + qrot(r.rot["socket_hand_r"], (0, .53, 0))))[1])(r.fk(p)) for p in fr]; ev["hit"] = round(int(np.argmin(y)) / 30, 2)
        if n in ("walk", "run", "carry"): pc[n] = round(mocap.pace(r, fr), 2)
        out[n] = pack(fr, loop, **ev); print(f"{n:8s} {s:18s} {len(fr) / 30:.2f} с, стык {gap:.1f}°", f"шаг {pc[n]} м/с" if n in pc else "")
    if not only or "sit" in only: out["sit"] = glb.clip(3.8, lambda t: nopack(mocap.hands(r, sit.awake(r, t), "rest")))
    if not only or "sleep" in only: out["sleep"] = glb.clip(4.6, lambda t: nopack(mocap.hands(r, lids(sit.sleep(r, t), 1.), "soft")))
    if pc: out["pace"] = pc
    return out
