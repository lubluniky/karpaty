"""Сцены вагонов: что строим, чем заслоняем, свет для запечки и камеры для проб."""
import bpy, numpy as np
from kit import bl
from wagon import car, look
from wagon.geo import Mesh
from . import ext
def inside():
    """Нутро первого вагона: заслон для света и вид в окнах. В файл не идёт (tmp.*)."""
    I = car.build(); I.o.pop("tmp.shell", None)
    I.o = {(k if k.startswith("glow.") else "tmp.in." + k): v for k, v in I.o.items()}; I.piv = {(k if k.startswith("glow.") else "tmp.in." + k): v for k, v in I.piv.items()}; return I
def lamps():
    for i, (p, e, kind) in enumerate(car.LAMPS):
        if e: bl.lamp(f"lamp.{kind}{i}", (p[0], p[1] + 1.05, p[2]), (14 if kind == "sconce" else 24) * e, .045, (1, .56, .24))
    for o in bpy.data.objects:
        if o.name.startswith("glow."): o.visible_shadow = False
def ground(rail=True):
    bl.box("tmp.ground", (40, .1, 60), (0, -.42, 0), "gravel", 0); bl.box("tmp.bed", (2.6, .24, 60), (0, -.30, 0), "gravel", 0, taper=(.7, 1))
    if not rail: return
    for i in range(50): bl.box(f"tmp.tie{i}", (1.45, .12, .20), (0, -.19, -15 + i * .62), "sleeper", .008, grain="x")
    for s in (-1, 1): bl.box(f"tmp.rail{s}", (.045, .13, 60), (s * .4025, -.066, 0), "steel", .006)
def moon(k=1.):
    w = bpy.context.scene.world.node_tree.nodes["Background"]; w.inputs[0].default_value = (1, 1, 1, 1); w.inputs[1].default_value = .5 * k; bl.area("sky.moon", (-7, 12, 5), (0, 1, 0), (4, 4), 500 * k, (1, 1, 1))
def view(day):
    w = bpy.context.scene.world.node_tree.nodes["Background"]; ground()
    if day: w.inputs[0].default_value = (.55, .62, .72, 1); w.inputs[1].default_value = 1.1; bl.area("sky.key", (7, 9, 8), (0, 1.4, 0), (5, 5), 4200, (1, .95, .88))
    else: w.inputs[0].default_value = (.10, .15, .22, 1); w.inputs[1].default_value = .10; bl.area("sky.moon", (7, 12, 5), (0, 1, 0), (5, 5), 900, (.45, .6, .85))
CAMS = {"34": ((5, 1.6, 8.2), (0, 1.75, 1.2), 46), "side": ((9.4, 2.0, .3), (0, 1.75, 0), 40), "end": ((1.9, 1.7, 8.0), (0, 1.75, 4.6), 48), "deck": ((-.1, 2.67, 6.2), (.2, 1.9, 4.3), 66), "bogie": ((3.0, .75, 4.6), (.6, .6, 3.2), 46), "roof": ((2.6, 5.6, 7.2), (0, 3.2, 1.0), 50)}
def build(what):
    M = Mesh()
    if what == "wagon-ext": ext.build(M); return M, inside(), dict(ext.MV)
    raise SystemExit("не знаю " + what)
