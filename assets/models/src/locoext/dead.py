"""Порожняк: тот же паровоз, простоявший полвека. Краски и огней нет, в прожекторе дыра, номер сбит. Всё как у настоящего брошенного; неправильное в нём одно, и его ставит движок: целые стёкла, запотевшие изнутри."""
import numpy as np
from . import forge as F, ext, gear
from .forge import lath, mix, fbm, V
from kit import bl
GONE = ("glow", "glass", "lamp.reflector", "lamp.wire", "number", "cab.num", "cab.plate2", "lime", "tank.lining")
def rot(p, n):
    """Ржавчина слоями: тёмная корка, рыжие потёки вниз, у рельсов мокрая чернота."""
    a = fbm(p * np.array([1, .22, 1.]), 5., 31); b = fbm(p, 2.4, 33); c = mix((.16, .135, .125), (.86, .64, .50), (a - .42) * 2.8 + (b - .55))
    return c * (.45 + .75 * b)[:, None] * np.clip(.55 + .35 * (p[:, 1] - .2), .4, 1.)[:, None]
def build():
    ext.top(); gear.build()
    for o in list(bl.DATA.objects):
        if o.name.startswith(GONE): bl.DATA.objects.remove(o); continue
        if o.type != "MESH" or not o.data.materials or not o.data.materials[0]: continue
        if o.data.materials[0].get("layer") in ("paint", "boiler", "iron", "steel", "brass", "rust"): o.data.materials.clear(); o.data.materials.append(bl.mat("rust")); bl.paint(o, (1, 1, 1), .12, fn=rot)
    lath("socket", [(.172, .195), (.150, .10), (.08, .03), (0, .02)], V(0, 2.75, 3.40), (0, 0, 1), "coal", 18, base=(.03, .03, .03))
