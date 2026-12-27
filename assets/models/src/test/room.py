import sys; sys.path.insert(0, "assets/models/src")
from kit import bl, scans
bl.reset(); W = 2.3
bl.box("floor", (W, .04, 3), (0, 1.03, 0), "floor", grain="z")
for i in range(9): bl.box(f"wall{i}", (.02, .8, .10), (1.15, 1.45, -1.2 + i * .3), "veneer", .006, grain="y"); bl.box(f"wallp{i}", (.012, .8, .19), (1.156, 1.45, -1.05 + i * .3), "veneer", .004, grain="y")
bl.box("back", (W, 2.3, .05), (0, 2.2, -1.5), "veneer", grain="x"); bl.box("left", (.05, 2.3, 3), (-1.17, 2.2, 0), "enamel"); bl.box("rtop", (.05, .5, 3), (1.17, 3.1, 0), "enamel")
bl.sheet("ceil", lambda u, v: (W * (u - .5), 3.4 - .5 * (2 * u - 1) ** 2, 3 * (v - .5)), 16, 2, "enamel", .02)
bl.box("seat", (.8, .10, .5), (.7, 1.5, -.9), "leather", .03, seg=2); bl.box("seatb", (.8, .6, .09), (.7, 1.85, -1.2), "leather", .03, seg=2)
for x in (.35, 1.05): bl.box(f"leg{x}", (.05, .45, .05), (x, 1.27, -.75), "veneer", .006, grain="y")
bl.pipe("rail", [(-1.05, 2.9, -1.3), (-1.05, 2.9, 1.3)], .012, "brass", flanges=True); bl.pipe("mv.cord", [(.9, 3.2, -1), (.9, 2.9, -.2), (1.0, 2.6, .2)], .008, "cloth", bend=.2)
bl.lathe("shade", [(.02, .10), (.04, .09), (.11, .0), (.115, .0)], (0, 3.05, -.3), "brass"); bl.lamp("lamp.a", (0, 3.02, -.3), 60); bl.glow("glow.a", (0, 3.05, -.3), .025); bl.area("sky.a", (3, 3.0, 0), (0, 1.5, 0), (3, 2), 12)
bl.asset("case", "vintage_suitcase", (-.6, 1.05, -.8), (0, 30, 0), tris=2000) if "asset" in sys.argv else 0
bl.shot("out/room.png", (-.7, 2.5, 1.4), (.45, 1.75, -1), size=(1280, 720), samples=96)
if "export" in sys.argv: bl.export("out/room", lm=512, samples=512)
