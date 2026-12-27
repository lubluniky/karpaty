"""Кадры вагона: python shot.py seat,aisle [ширина] [лучи] [экспозиция]"""
import sys; from kit import bl; from wagon import car, look
a = sys.argv[1:] + ["seat", "960", "64", "0"][len(sys.argv) - 1:]; bl.reset(); M = car.build(); print("треугольники:", M.tris(), {k: M.tris([k]) for k in M.o}); M.build(look.mat, look.tint); look.lights(car.LAMPS); look.outside(); [look.render(n, int(a[1]), int(a[2]), float(a[3])) for n in a[0].split(",")]
