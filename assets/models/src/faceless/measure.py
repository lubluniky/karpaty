"""Снять мерку: тело из набора, приведённое к росту 1,75, спереди и сбоку, с сеткой и суставами people/rig.py поверх."""
import sys, numpy as np, cv2, bpy
from faceless import base; from people import rig
bpy.ops.wm.read_factory_settings(use_empty=True)
for who in ("male", "female"):
    o = base.load([f"GEO-body_{who}_realistic"])[f"GEO-body_{who}_realistic"]; m = [x for x in o.modifiers if x.type == "MULTIRES"][0]; print(who, "уровней multires", m.total_levels); m.levels = min(2, m.total_levels); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); v = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", v); n = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("normal", n); v = v.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]; n = n.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]
    lo, hi = v.min(0), v.max(0); print(who, "вершин", len(v), "мин", lo.round(3), "макс", hi.round(3)); k = 1.75 / (hi[1] - lo[1]); v = (v - [0, lo[1], 0]) * k; r = rig.human(); S = 900; im = []
    for ax, name in ((0, "front"), (2, "side")):
        I = np.full((S * 2, S if ax == 0 else 700, 3), 245, np.uint8); W = I.shape[1]; f = lambda p: (int(W / 2 + p[ax] * S * .98 * (1 if ax == 0 else 1)), int(S * 2 - 30 - p[1] * S * 1.1)); q = v; nn = n; fr = nn[:, 2] > 0 if ax == 0 else nn[:, 0] > 0; q, nn = q[fr], nn[fr]; X = (W / 2 + q[:, ax] * S * .98).astype(int); Y = (S * 2 - 30 - q[:, 1] * S * 1.1).astype(int); ok = (X >= 0) & (X < W) & (Y >= 0) & (Y < 2 * S); sh = np.clip(60 + 170 * (nn[:, 2] if ax == 0 else nn[:, 0]), 0, 235)[ok]; X, Y = X[ok], Y[ok]
        for dy in range(-3, 4):
            for dx in range(-3, 4): I[np.clip(Y + dy, 0, 2 * S - 1), np.clip(X + dx, 0, W - 1)] = sh[:, None]
        I[Y, X] = sh[:, None]
        for y in np.arange(0, 1.8, .1): cv2.line(I, (0, f((0, y, 0))[1]), (W, f((0, y, 0))[1]), (200, 170, 120), 1); cv2.putText(I, f"{y:.1f}", (2, f((0, y, 0))[1] - 3), 0, .5, (160, 90, 20), 1)
        for x in np.arange(-.4, .41, .1): p = f((x, 0, x)); cv2.line(I, (p[0], 0), (p[0], 2 * S), (200, 170, 120), 1); cv2.putText(I, f"{x:.1f}", (p[0] + 2, 14), 0, .45, (160, 90, 20), 1)
        for b in r.names:
            if r.par[b]: cv2.line(I, f(r.pos[b]), f(r.pos[r.par[b]]), (40, 40, 230), 2)
            cv2.circle(I, f(r.pos[b]), 6, (0, 0, 220), -1)
        im.append(I)
    cv2.imwrite(f"out/measure-{who}.png", np.hstack(im))
