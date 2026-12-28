"""Вещи шестерых попутчиков, вплотную к глазам. python assets/models/src/props/gift.py [warmer …]  -> out/props/*.glb
Ноль в середине хвата, верх +Y, вперёд +Z (в файле -Z, как у вещей для рук). mv.* водит клип рук: ходы лежат в hands.json, "parts" (assets/models/src/hands/gifts.py)."""
import os, sys
from lib import *
ALL = ["warmer", "call", "gauze", "dynamo", "railkey", "watch"]
def hole(o, cut_):
    """Вырезать насквозь."""
    m = o.modifiers.new("b", "BOOLEAN"); m.operation = "DIFFERENCE"; m.object = cut_; m.solver = "EXACT"; bl.apply(o); bpy.data.objects.remove(cut_); return o
def part(it, name, hi, tris, **k):
    """Подвижная часть: свой исходник, своя лёгкая сетка, общий атлас."""
    for i, o in enumerate(hi): o.name = f"{name}@{i}"
    t = Item("t"); t.hi = hi; lo = t.low(tris, **k); it.hi += hi; it.add(name, lo, "atlas"); return lo
def flip_in(o, fn):
    """Внутренняя сторона точёной чаши: грани, у которых fn(центр) истинно, смотрят к оси."""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); c = np.array([f.calc_center_median() for f in bm.faces]); k = fn(np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1))
    for f, x in zip(bm.faces, k):
        a = f.calc_center_median(); d = f.normal.x * a.x + f.normal.y * a.y + f.normal.z * .02
        if x and d > 0: f.normal_flip()
    bm.to_mesh(o.data); bm.free(); return o
def lump(at, r, seed, layer="coal", sub=4):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); c = np.array([v.co for v in bm.verts], F); q = np.random.RandomState(seed); d = q.normal(size=(14, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; h = q.uniform(.60, .95, 14); p = c @ d.T; k = np.minimum(np.min(np.where(p > .05, h / np.maximum(p, .05), 9), 1), 1.05) * (1 + noise(c + seed, 3, 2, 4) * .12); P = c * k[:, None] * r * q.uniform(.8, 1.2, 3)
    for v, x in zip(bm.verts, P): v.co = Vector(x)
    return bl.obj("lump", bm, layer, at, smooth=50)
def disc(p, d, r, mat, n=6):
    """Донышко дырочки: одна сторона, наружу."""
    x = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); x /= np.linalg.norm(x); y = np.cross(d, x); bm = bmesh.new(); f = bm.faces.new([bm.verts.new(Vector(q)) for a in range(n) for q in [p + r * (x * math.cos(2 * math.pi * a / n) + y * math.sin(2 * math.pi * a / n))]]); f.normal_update()
    if f.normal.dot(Vector(d)) < 0: f.normal_flip()
    return bl.obj("disc", bm, mat)
def warmer():
    N = 96; body = bl.lathe("body", [(0, -.0300), (.0232, -.0300), (.0248, -.0311), (.0264, -.0304), (.0270, -.0286), (.0298, -.0262), (.0328, -.0200), (.0342, -.0125), (.03445, -.0082), (.0338, -.0078), (.0338, -.0070), (.0347, -.0066), (.0348, .0008), (.0341, .0012), (.0341, .0020), (.0346, .0024), (.0340, .0068), (.0332, .0098), (.0336, .0106), (.0350, .0112), (.0353, .0124), (.0347, .0136), (.0334, .0140),
        (.0318, .0138), (.0314, .0100), (.0320, .0000), (.0310, -.0120), (.0262, -.0205), (.0120, -.0222), (0, -.0222)], (0, 0, 0), "brass", n=N, smooth=38)
    ring = lambda n, r, y: [(r * math.sin(2 * math.pi * (i + .5) / n), y, r * math.cos(2 * math.pi * (i + .5) / n)) for i in range(n)]
    dots = bl.join("dots", [bl.rivets("d", [p], .0011, "brass", normal=(p[0], 0, p[2]), n=8) for p in ring(36, .0347, -.0029)])
    H = [body, dots]; hz, hy = .0368, .0146      # ось крышки: сзади, на стыке
    H += [bl.cyl(f"kn{x}", (x - .0024, hy, hz), (x + .0024, hy, hz), .0023, "brass", n=16, bevel=.0004) for x in (-.0052, .0052)] + [bl.box("leaf", (.0150, .0125, .0011), (0, .0065, .0356), "brass", .0004, seg=2), bl.rivets("lr", [(x, .0035, .0360) for x in (-.0048, .0048)], .0012, "brass")]
    H += [bl.box("catch", (.0072, .0060, .0022), (0, .0068, -.0352), "brass", .0007, seg=2), bl.pipe("lug", [(-.0335 - .0032 * math.sin(a), -.0045 + .0042 * math.cos(a), .0098) for a in np.linspace(0, math.pi, 10)], .0011, "brass", raw=True, n=8), bl.pipe("link", [(-.0400 + .0062 * math.cos(a), -.0085 + .0062 * math.sin(a), .0098 + .0014 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 29)], .0009, "iron", raw=True, n=8)]
    strap = bl.sheet("strap", lambda u, v: (-.0425 - .0060 * math.sin(u * 2.4) + (v - .5) * .0018, -.0115 - .046 * u, .0098 + (v - .5) * .0105 + .004 * math.sin(u * 3.2)), 24, 6, "leather", .0016); H += [strap, bl.rivets("sr", [(-.0452, -.0178, .0105)], .0016, "brass", normal=(-1, 0, 0))]
    q = np.random.RandomState(4); CP = [((r * math.sin(a), .0040 + dy, r * math.cos(a)), s, i + 3) for i, (r, a, s, dy) in enumerate([(0, 0, .0092, .0022)] + [(.0142, 2 * math.pi * i / 6 + .3, q.uniform(.0070, .0088), q.uniform(-.001, .002)) for i in range(6)] + [(.0248, 2 * math.pi * i / 10, q.uniform(.0056, .0070), q.uniform(-.0015, .001)) for i in range(10)])]
    C = [lump(*k) for k in CP]; H += C; it = Item("warmer"); it.flip = True; it.hi = H
    lid = bl.lathe("lid", [(.0350, .0143), (.0354, .0152), (.0348, .0162), (.0339, .0167), (.0327, .0200), (.0294, .0250), (.0240, .0291), (.0165, .0320), (.0092, .0332), (.0062, .0336), (.0050, .0348), (.0058, .0366), (.0050, .0384), (.0028, .0393), (0, .0395)], (0, 0, 0), "brass", n=N, smooth=38)
    inn = bl.lathe("inn", [(.0350, .0143), (.0326, .0143), (.0322, .0165), (.0312, .0195), (.0281, .0240), (.0229, .0278), (.0158, .0306), (.0088, .0318), (0, .0320)], (0, 0, 0), "brass", n=N, smooth=38); lid = bl.join("lid", [lid, inn]); bm = bmesh.new(); bm.from_mesh(lid.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(lid.data); bm.free()
    holes = [(np.array((r * math.sin(a), y, r * math.cos(a))), np.array((sl * math.sin(a), math.sqrt(1 - sl * sl), sl * math.cos(a))), w) for n, r, y, sl, w, o_ in ((14, .0318, .0218, .82, .0019, 0), (10, .0262, .0276, .60, .0022, .5), (6, .0150, .0325, .30, .0017, 0)) for i in range(n) for a in [2 * math.pi * (i + o_) / n]]
    cy = [bl.cyl("c", p - d * .008, p + d * .008, w, "iron", n=20, bevel=0) for p, d, w in holes]
    hole(lid, bl.join("cut", cy)); L = [lid, bl.cyl("k", (-.0026, hy, hz), (.0026, hy, hz), .0023, "brass", n=16, bevel=.0004), bl.box("lf", (.0052, .0011, .0050), (0, .0164, .0352), "brass", .0004, seg=2), bl.box("lip", (.0085, .0014, .0058), (0, .0158, -.0368), "brass", .0006, seg=2, rot=(-14, 0, 0))]
    # Лёгкие сетки точим отдельно: упрощённая после выреза дырок идёт рваными треугольниками
    n = 26; inl = flip_in(bl.lathe("i", [(.0322, .0145), (.0312, .0195), (.0229, .0278), (0, .0320)], (0, 0, 0), "brass", n=n), lambda c: np.ones(len(c), bool)); lo = bl.join("ll", [bl.lathe("a", [(.0322, .0145), (.0350, .0143), (.0354, .0152), (.0339, .0167), (.0327, .0200), (.0294, .0250), (.0240, .0291), (.0165, .0320), (.0092, .0332)], (0, 0, 0), "brass", n=n), bl.lathe("k", [(.0092, .0332), (.0050, .0348), (.0058, .0366), (.0028, .0393), (0, .0395)], (0, 0, 0), "brass", n=12), inl] + [dup(o, "t") for o in L[2:]])
    [setattr(o, "name", f"mv.lid@{i}") for i, o in enumerate(L)]; it.hi += L; it.add("mv.lid", lo, "atlas")
    ring_lo = bl.pipe("link", [(-.0400 + .0062 * math.cos(a), -.0085 + .0062 * math.sin(a), .0098 + .0014 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 13)], .0010, "iron", raw=True, n=5); strap_lo = bl.sheet("strap", lambda u, v: (-.0425 - .0060 * math.sin(u * 2.4) + (v - .5) * .0018, -.0115 - .046 * u, .0098 + (v - .5) * .0105 + .004 * math.sin(u * 3.2)), 7, 1, "leather", .0016)
    keep_ = bl.join("sm", [bl.box("leaf", (.0150, .0125, .0011), (0, .0065, .0356), "brass", 0), bl.box("catch", (.0072, .0060, .0022), (0, .0068, -.0352), "brass", 0)] + [bl.cyl(f"kn{x}", (x - .0024, hy, hz), (x + .0024, hy, hz), .0023, "brass", n=8, bevel=0) for x in (-.0052, .0052)] + [bl.pipe("lug", [(-.0335 - .0032 * math.sin(a), -.0045 + .0042 * math.cos(a), .0098) for a in np.linspace(0, math.pi, 6)], .0012, "brass", raw=True, n=5)])      # мелочь простыми формами: упрощение рвало защёлку
    b = bl.join("cl", [lump(*k, sub=2) for k in CP]); m = b.modifiers.new("d", "DECIMATE"); m.ratio = .13; bl.apply(b)
    it.lo = bl.join("lo", [bl.lathe("a", [(0, -.0300), (.0248, -.0311), (.0270, -.0286), (.0298, -.0262), (.0328, -.0200), (.0342, -.0125), (.0346, -.0040), (.0341, .0016), (.0344, .0030), (.0332, .0098), (.0350, .0112), (.0353, .0124), (.0334, .0140), (.0318, .0138), (.0316, .0020), (.0300, -.0060)], (0, 0, 0), "brass", n=n), keep_, ring_lo, strap_lo, b])
    dk = bl.join("glow.holes", [disc(p + d * .0003, d, w * .92, bl.emissive("glow.holes")) for p, d, w in holes]); it.add("glow.holes", dk); it.extra["under"] = {"glow.holes": "mv.lid"}
    g_ = bl.sheet("glow.coals", lambda u, v: (-.0305 * v * math.sin(2 * math.pi * u), .0064 + .0016 * math.sin(u * 31) * math.sin(v * 9), .0305 * v * math.cos(2 * math.pi * u)), 16, 3, bl.emissive("glow.coals")); it.add("glow.coals", g_); it.ext = .0022; it.sharp = 40
    def g(m):
        R = np.hypot(m.p[:, 0], m.p[:, 2]); y = m.p[:, 1]; coal = (m.metal < .5) & (R < .0312) & (y > -.004) & (y < .0135) & (not m.part.startswith("mv.")); lea = (m.metal < .5) & (m.p[:, 0] < -.036); br = ~coal & ~lea; lid_ = m.part.startswith("mv."); ins = br & ((R < .0326) & (y > -.0215) & (y < .0142) if not lid_ else (m.n[:, 1] < -.1) & (y < .032))
        L = lum(m.color); L = np.clip(L / max(L[br].mean(), 1e-3), .55, 1.5) if br.any() else L; col = np.array((.62, .44, .19), F)[None] * L[:, None] * (1 + .16 * noise(m.p, 60, 2, 3))[:, None]; pat = step(noise(m.p, 34, 11, 4) + .5 * (1 - m.ao), .02, .42); col = mix(col, np.array((.27, .165, .080), F)[None] * L[:, None], pat * .75); m.color = np.where(br[:, None], col, m.color); m.metal = np.where(br, 1., 0.); m.rough = np.where(br, .30 + .26 * pat + .08 * noise(m.p, 150, 4, 2), m.rough)
        ed = step(m.edge + noise(m.p, 90, 3, 3) * .25, .10, .32) * br * ~ins; m.color = mix(m.color, np.array((.84, .66, .36), F), ed * .7); m.rough = mix(m.rough, .24, ed * .7)
        if lid_: d_ = np.min([np.linalg.norm(m.p - np.array(p, F), axis=1) - w for p, _, w in holes], 0); rim = (1 - step(np.abs(d_ - .0004), .0, .0006)) * ~ins; m.color = mix(m.color, np.array((.86, .68, .38), F), rim * .55)
        soot = np.where(ins, .92, 0.) + br * ~ins * (step(1 - m.ao, .10, .6) * .7 + (step(noise(m.p, 26, 7, 4), .0, .5) * .35 * step(y, .008, .024))); m.color = mix(m.color, np.array((.030, .024, .020), F), np.clip(soot, 0, .95)); m.rough = mix(m.rough, .85, np.clip(soot, 0, 1)); m.metal *= 1 - .85 * np.clip(soot, 0, 1)
        ash = step(m.n[:, 1] + .7 * noise(m.p, 160, 5, 3), .35, 1.0); m.color = np.where(coal[:, None], mix(np.array((.035, .030, .028), F)[None] * (.7 + .6 * noise(m.p, 220, 9, 2))[:, None], np.array((.34, .31, .29), F), ash * .7), m.color); m.rough = np.where(coal, .92, m.rough); m.color = np.where(lea[:, None], np.array((.11, .062, .036), F) * L[:, None], m.color); m.rough = np.where(lea, .62, m.rough); grime(m, .25, f=60)
    it.grade = g; it.extra |= dict(radius=.0342, light=[0, .008, 0], glow={"glow.coals": (1, .36, .07), "glow.holes": (1, .30, .05)}, pivot={"mv.lid": (0, hy, hz)}); it.S = 1024; it.N = 512; return it
def turn_(o, rot):
    """Повернуть готовую деталь вокруг нуля: градусы вокруг игровых x, y, z."""
    A = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4(); R = Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[0]), 4, "X"); move(o, (0, 0, 0)); o.data.transform(A @ R @ A.inverted()); return o
def cord(name, pts_, r, layer="cloth", n=8, twist=0, **k):
    """Шнурок: мягкая ломаная; twist — столько витков пряди в рельефе исходника."""
    P = np.array(pts_, float); t = np.linspace(0, len(P) - 1, 8 * (len(P) - 1) + 1); i = np.clip(t.astype(int), 0, len(P) - 2); u = (t - i)[:, None]; g = lambda j: P[np.clip(j, 0, len(P) - 1)]
    q = .5 * (2 * g(i) + (g(i + 1) - g(i - 1)) * u + (2 * g(i - 1) - 5 * g(i) + 4 * g(i + 1) - g(i + 2)) * u ** 2 + (3 * g(i) - g(i - 1) - 3 * g(i + 1) + g(i + 2)) * u ** 3); o = bl.pipe(name, [tuple(x) for x in q], r, layer, raw=True, n=n, **k); return o
def call():
    """Манок из тёмной груши: точёный корпус, латунный поясок, раструб к лесу (+Z), мундштук к губам (-Z), шнурок."""
    prof = [(.0040, -.0560), (.0066, -.0560), (.0074, -.0548), (.0078, -.0500), (.0080, -.0410), (.0094, -.0372), (.0100, -.0360), (.0094, -.0348), (.0098, -.0320), (.0126, -.0240), (.0142, -.0120), (.0146, .0000), (.0140, .0110), (.0124, .0200), (.0112, .0250), (.0118, .0262), (.0118, .0276), (.0110, .0288), (.0116, .0360), (.0136, .0440), (.0160, .0500), (.0168, .0522), (.0164, .0538), (.0148, .0540), (.0120, .0470), (.0084, .0360), (.0060, .0200)]
    band = [(.0112, -.0346), (.0118, -.0342), (.0118, -.0302), (.0114, -.0298)]; z = lambda o: turn_(o, (90, 0, 0)); H = [z(bl.lathe("wood", prof, (0, 0, 0), "veneer", n=96, smooth=40)), z(bl.lathe("band", band, (0, 0, 0), "brass", n=96, smooth=30))]
    H += [z(bl.lathe(f"g{i}", [(r, y - .0005), (r + .0007, y), (r, y + .0005)], (0, 0, 0), "veneer", n=96)) for i, (r, y) in enumerate(((.0142, -.0060), (.0143, .0060)))]
    H += [bl.pipe("eye", [(.0035 * math.cos(a), -.0150 - .0035 * math.sin(a), -.0322) for a in np.linspace(0, math.pi, 12)], .0009, "brass", raw=True, n=8)]; C = [(0, -.0178, -.0322), (.004, -.030, -.030), (.012, -.046, -.024), (.010, -.066, -.020), (.016, -.084, -.018)]; H += [cord("cord", C, .0016, "leather", 10)]
    it = Item("call"); it.flip = True; it.hi = H; n = 22; pick = [0, 2, 3, 4, 6, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 21, 23, 25, 26]
    it.lo = bl.join("lo", [z(bl.lathe("wood", [prof[i] for i in pick], (0, 0, 0), "veneer", n=n)), z(bl.lathe("band", [(.0110, -.0348), (.0118, -.0342), (.0118, -.0302), (.0110, -.0296)], (0, 0, 0), "brass", n=n)), bl.pipe("eye", [(.0035 * math.cos(a), -.0150 - .0035 * math.sin(a), -.0322) for a in np.linspace(0, math.pi, 6)], .0010, "brass", raw=True, n=5), bl.pipe("cord", C, .0017, "leather", raw=True, n=6)]); it.ext = .0014; it.sharp = 44
    def g(m):
        br = m.metal > .5; R = np.hypot(m.p[:, 0], m.p[:, 1]); lea = (m.p[:, 1] < -.0185); w = ~br & ~lea; L = lum(m.color); L = L / max(L[w].mean(), 1e-3) if w.any() else L; q = m.p * np.array((900, 900, 60), F); f = noise(q / 60, 6, 3, 4)
        c = np.array((.360, .185, .100), F)[None] * np.clip(L, .5, 1.5)[:, None] * (1 + .30 * f)[:, None]; hand = step(noise(m.p, 40, 5, 3) + .3 - np.abs(m.p[:, 2]) * 16, -.1, .5); c = mix(c, c * np.array((.70, .62, .58), F), hand * .7); m.color = np.where(w[:, None], c, m.color); m.rough = np.where(w, .46 - .14 * hand + .05 * f, m.rough)
        ins = w & (m.n[:, 2] * np.sign(m.p[:, 2]) > -.2) & (R < .0118) & (m.p[:, 2] > .030); m.color = mix(m.color, np.array((.020, .014, .011), F), ins * .92); m.rough = np.where(ins, .9, m.rough); ed = step(m.edge + noise(m.p, 120, 3, 3) * .25, .14, .40) * w * ~ins; m.color = mix(m.color, np.array((.42, .25, .15), F), ed * .55)
        m.color = np.where(br[:, None], np.array((.66, .47, .20), F) * (.8 + .3 * noise(m.p, 90, 2, 3))[:, None], m.color); m.rough = np.where(br, .34, m.rough); m.color = np.where(lea[:, None], np.array((.085, .052, .034), F) * np.clip(L, .6, 1.4)[:, None], m.color); m.rough = np.where(lea, .72, m.rough); grime(m, .45, f=60)
    it.grade = g; it.extra |= dict(radius=.0144, muzzle=[0, 0, .054], light=[0, 0, .054]); it.S = 1024; it.N = 512; return it
def gauze():
    """Рулон белого бинта: ось вдоль X, видны слои на торце, свободный конец — mv.tape, тянется вдоль +Z."""
    R0, W = .0235, .050; ro = np.random.RandomState(3); turns = 9
    def spiral(u, v):
        a = u * 2 * math.pi * turns; r = .0065 + (R0 - .0065) * u ** .8 + .0005 * math.sin(a * 1.7) + .0004 * math.sin(a * .37 + 1); x = (v - .5) * W + .0011 * math.sin(a * .81) + .0005 * math.sin(a * 5.3); return (x, r * math.cos(a), r * math.sin(a))
    roll = bl.sheet("roll", spiral, 24 * turns * 2, 8, "cloth", .0009); core = bl.cyl("core", (-W * .47, 0, 0), (W * .47, 0, 0), R0 * .93, "cloth", n=64, bevel=0); it = Item("gauze"); it.flip = True; it.hi = [roll, core]
    n = 26; lo = turn_(bl.lathe("lo", [(0, -W * .475), (.0078, -W * .485), (R0 - .0012, -W * .500), (R0 + .0006, -W * .488), (R0 + .0006, W * .488), (R0 - .0012, W * .500), (.0078, W * .485), (0, W * .475)], (0, 0, 0), "cloth", n=n), (0, 0, 90))
    # Бинт идёт поверх пальцев, которые держат рулон: по самому рулону он резал бы их кончики
    P_ = [(-.0060, -.0227), (-.0150, -.0190), (-.0262, -.0125), (-.0340, -.0070), (-.0362, -.0030), (-R0 - .0128, .0012)]; lap = lambda u, v: ((v - .5) * W, float(np.interp(u * 5, range(6), [q[0] for q in P_])), float(np.interp(u * 5, range(6), [q[1] for q in P_])))
    it.hi.append(bl.sheet("lap", lap, 40, 24, "cloth", .0005)); it.lo = bl.join("lw", [lo, bl.sheet("ll", lap, 5, 1, "cloth", .0004)])
    tape = lambda t: (lambda u, v: ((v - .5) * W * (1 - .10 * math.sin(math.pi * u) ** 2) + .0006 * math.sin(u * 23), -R0 - .0128 + .0022 * math.sin(u * 5) * u + .0010 * math.sin(v * 9 + u * 7) * u, .001 + .150 * u))
    hi = bl.sheet("mv.tape@0", tape(0), 160, 48, "cloth", .0005); it.hi.append(hi); it.add("mv.tape", bl.sheet("tl", tape(0), 14, 3, "cloth", .0004), "atlas"); it.ext = .0026; it.sharp = 50
    def g(m):
        t = m.part.startswith("mv."); a = np.arctan2(m.p[:, 2], m.p[:, 1]) * R0 if not t else m.p[:, 2]; u, v = a * 4200, m.p[:, 0] * 4200; wv = .5 + .25 * np.sin(u) + .25 * np.sin(v); end = (np.abs(m.p[:, 0]) > W * .47) & ~np.full(len(m.p), t); r = np.hypot(m.p[:, 1], m.p[:, 2]); ring = .5 + .5 * np.sin(r * 2 * math.pi / .0019 + 1.5 * noise(m.p, 90, 4, 2))
        c = np.array((.80, .775, .715), F)[None] * (.86 + .16 * wv)[:, None]; c = np.where(end[:, None], np.array((.74, .71, .64), F)[None] * (.52 + .52 * ring)[:, None], c); sel = step(np.abs(np.abs(m.p[:, 0]) - W * .46), .0012, .0002) * ~end; c = c * (1 - .16 * sel[:, None]); st = step(noise(m.p, 34, 8, 4), .10, .55); c = mix(c, np.array((.56, .49, .38), F), st * .35); m.color = c * (.72 + .28 * m.ao)[:, None]; m.rough = np.full(len(m.p), .94, F); m.metal = np.zeros(len(m.p), F)
    it.grade = g; it.extra |= dict(radius=R0, pivot={"mv.tape": (0, -R0, 0)}); it.S = 1024; it.N = 512; return it
def dynamo():
    """Ручной динамо-фонарь: овальный карболитовый корпус, стальной рычаг снизу (mv.lever, ось спереди), линза вперёд (+Z), винты."""
    def shell(k, nz, na):
        bm = bmesh.new(); R = []; Z = [(-.052, .30), (-.0515, .55), (-.0490, .80), (-.044, .95), (-.034, 1), (.000, 1), (.022, 1.0), (.032, 1.03), (.036, 1.10), (.047, 1.12), (.0495, 1.08), (.0500, 1.0)]; Z = Z if nz else [Z[i] for i in (0, 2, 4, 6, 8, 9, 11)]
        for z, w in Z: R.append([bm.verts.new((np.sign(c) * abs(c) ** .82 * .0165 * w * k, np.sign(q) * abs(q) ** .82 * .0215 * w * k + .003, z)) for a in range(na) for c, q in [(math.cos(2 * math.pi * a / na), math.sin(2 * math.pi * a / na))]])
        [bm.faces.new((A[j], A[(j + 1) % na], B[(j + 1) % na], B[j])) for A, B in zip(R, R[1:]) for j in range(na)]; [bm.faces.new(r) for r in (R[0],)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bl.obj("shell", bm, "bakelite", smooth=45)
    z = lambda o: turn_(o, (90, 0, 0)); bez = [(.0150, .0478), (.0188, .0480), (.0196, .0492), (.0196, .0528), (.0186, .0540), (.0166, .0540), (.0160, .0520)]; cup = [(.0160, .0522), (.0120, .0440), (.0060, .0392), (0, .0385)]; up = lambda o: move(o, (0, .003, 0))
    H = [shell(1, 1, 96), up(z(bl.lathe("bez", bez, (0, 0, 0), "steel", n=96, smooth=35))), up(z(bl.lathe("cup", cup, (0, 0, 0), "steel", n=96, smooth=60)))]
    H += [bl.box(f"rib{i}", (.0345, .0014, .0014), (0, .0040 + y, zz), "bakelite", .0005, seg=2) for i, (y, zz) in enumerate([(0, -.0525)])] + [bl.rivets("scr", [(s * .0166, .0035, zz) for zz in (-.030, .014)], .0021, "steel", normal=(s, 0, 0), n=14, h=.35) for s in (-1, 1)]
    lever = lambda n, lay: bl.pipe("lev", [(0, -.0150, .0280), (0, -.0260, .0230), (0, -.0335, .0080), (0, -.0365, -.0120), (0, -.0350, -.0330), (0, -.0310, -.0440)], .0048, lay, bend=.012, n=n)
    it = Item("dynamo"); it.flip = True; it.hi = H; l_hi = lever(24, "steel"); l_hi.name = "mv.lever@0"; pin = bl.cyl("mv.lever@1", (-.0150, -.0150, .0280), (.0150, -.0150, .0280), .0026, "steel", n=20, bevel=.0004); it.hi += [l_hi, pin]
    it.lo = bl.join("lo", [shell(1, 0, 22), up(z(bl.lathe("b", [bez[i] for i in (0, 2, 3, 5)], (0, 0, 0), "steel", n=22))), up(z(bl.lathe("c", [cup[0], cup[2], cup[3]], (0, 0, 0), "steel", n=16)))]); ll = lever(8, "steel"); it.add("mv.lever", bl.join("ml", [ll, bl.cyl("p", (-.0150, -.0150, .0280), (.0150, -.0150, .0280), .0026, "steel", n=8, bevel=0)]), "atlas")
    it.add("glow.lamp", up(bl.sheet("gl", lambda u, v: (.0034 * v * math.sin(2 * math.pi * u), .0034 * v * math.cos(2 * math.pi * u), .0425 + .0035 * (1 - v * v) ** .5), 10, 3, bl.emissive("glow.lamp")))); it.add("glass.lens", up(bl.sheet("le", lambda u, v: (.0166 * v * math.sin(2 * math.pi * u), .0166 * v * math.cos(2 * math.pi * u), .0526 + .0018 * (1 - v * v)), 18, 3, bl.glass())), "glass"); it.ext = .0022; it.sharp = 42
    def g(m):
        st = m.metal > .4; L = lum(m.color); b = ~st; L = L / max(L[b].mean(), 1e-3) if b.any() else L; c = np.array((.060, .085, .066), F)[None] * np.clip(L, .6, 1.5)[:, None] * (1 + .22 * noise(m.p, 45, 2, 4))[:, None]; m.color = np.where(b[:, None], c, m.color); m.rough = np.where(b, .44 + .08 * noise(m.p, 70, 4, 3), m.rough)
        sr = step(noise(m.p * np.array((1, 6, 1), F), 160, 6, 2), .42, .62) * b; m.color = mix(m.color, np.array((.16, .18, .155), F), sr * .5); ed = step(m.edge + noise(m.p, 110, 3, 3) * .3, .12, .36); m.color = mix(m.color, np.where(b[:, None], np.array((.20, .215, .185), F), np.array((.62, .60, .57), F)), ed * .6); m.metal = np.where(st, 1., 0.)
        m.color = np.where(st[:, None], np.array((.46, .455, .44), F) * np.clip(L, .7, 1.3)[:, None], m.color); m.rough = np.where(st, .33 + .10 * noise(m.p, 60, 9, 3), m.rough); cup_ = st & (np.hypot(m.p[:, 0], m.p[:, 1] - .003) < .0158) & (m.p[:, 2] > .036); m.color = np.where(cup_[:, None], np.array((.80, .79, .76), F), m.color); m.rough = np.where(cup_, .16, m.rough); m.metal = np.where(st & ~cup_, .36 + .55 * ed, m.metal); rusty(m, .5, f=60, lo=.12, hi=.5, only=st & ~cup_); grime(m, .5, f=50)
    it.grade = g; it.extra |= dict(radius=.021, beam=[0, .003, .054], light=[0, .003, .058], glow={"glow.lamp": (1, .74, .40)}, pivot={"mv.lever": (0, -.0150, .0280)}); it.S = 1024; it.N = 512; return it
def railkey():
    """Вагонный ключ: кованая поперечина, стержень вперёд (+Z), гнездо под трёхгранник, кольцо с жетоном (mv.ring)."""
    tri_ = lambda r, z: [(r * math.sin(2 * math.pi * i / 3), r * math.cos(2 * math.pi * i / 3), z) for i in range(3)]; z = lambda o: turn_(o, (90, 0, 0))
    rod = [(0, -.0100), (.0060, -.0100), (.0068, -.0080), (.0062, -.0040), (.0052, .0040), (.0050, .0680), (.0056, .0720), (.0082, .0760), (.0088, .0790), (.0088, .1020), (.0082, .1034), (0, .1034)]; bar = [(0, -.0370), (.0050, -.0370), (.0064, -.0350), (.0066, -.0310), (.0058, -.0240), (.0054, -.0080), (.0060, 0), (.0054, .0080), (.0058, .0240), (.0066, .0310), (.0064, .0350), (.0050, .0370), (0, .0370)]
    body = z(bl.lathe("rod", rod, (0, 0, 0), "iron", n=72, smooth=40)); bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=3, radius1=.0072, radius2=.0072, depth=.030); c_ = bl.obj("cut", bm, "iron"); turn_(c_, (0, 0, 0)); P = pts(c_)
    # конус в Blender стоит вдоль своей z; после obj это игровая y или z — ставим гнездо вдоль оси стержня явно
    ax = int(np.argmax(P.max(0) - P.min(0))); turn_(c_, (0, 0, 0) if ax == 2 else (90, 0, 0)); move(c_, (0, 0, .0960)); hole(body, c_)
    B = bl.lathe("bar", bar, (0, 0, 0), "iron", n=64, smooth=45); T = lambda n1, n2, r: bl.pipe("ring", [(.0145 * math.sin(a), -.0370 - .0145 + .0145 * math.cos(a), 0) for a in np.linspace(0, 2 * math.pi, n1)], r, "steel", raw=True, n=n2)
    tag = lambda q, b: bl.cyl("tag", (.0052, -.0700, -.0008), (.0052, -.0700, .0010), .0115, "brass", n=q, bevel=b); it = Item("railkey"); it.flip = True; it.hi = [body, B]; r = [T(61, 12, .0013), tag(48, .0004)]
    for i, o in enumerate(r): o.name = f"mv.ring@{i}"
    it.hi += r; n = 14; sock = bl.obj("s", (lambda bm: ([bm.faces.new((A[i], A[(i + 1) % 3], B_[(i + 1) % 3], B_[i])) for A, B_ in [([bm.verts.new(x) for x in tri_(.0072, .1035)], [bm.verts.new(x) for x in tri_(.0072, .0820)])] for i in range(3)] + [bm.faces.new([bm.verts.new(x) for x in tri_(.0072, .0820)])], bm)[1])(bmesh.new()), "iron", smooth=20)
    face = (lambda bm: (lambda O, I: ([bm.faces.new((O[j], O[(j + 1) % 12], I[((j + 1) // 4) % 3])) for j in range(12)] + [bm.faces.new((O[(i * 4 + 3) % 12], I[(i + 1) % 3], I[i])) for i in range(3)], bm)[1])([bm.verts.new((.0085 * math.sin(2 * math.pi * j / 12), .0085 * math.cos(2 * math.pi * j / 12), .1033)) for j in range(12)], [bm.verts.new(x) for x in tri_(.0072, .1033)]))(bmesh.new())
    for q in (face,): bmesh.ops.recalc_face_normals(q, faces=q.faces); [f.normal_flip() for f in q.faces if f.normal.z < 0]
    so = flip_axis(sock); it.lo = bl.join("lo", [z(bl.lathe("r", rod[:4] + rod[5:9] + [(.0088, .1022), (.0085, .1033)], (0, 0, 0), "iron", n=12)), bl.lathe("b", [bar[i] for i in (0, 1, 3, 4, 6, 8, 9, 11, 12)], (0, 0, 0), "iron", n=n), so, bl.obj("f", face, "iron", smooth=20)]); it.add("mv.ring", bl.join("rl", [T(17, 6, .0014), tag(16, 0)]), "atlas"); it.ext = .0018; it.sharp = 40
    def g(m):
        br = m.part.startswith("mv.") & (m.p[:, 1] < -.058) & (np.hypot(m.p[:, 0] - .0052, m.p[:, 1] + .0700) < .0122); L = lum(m.color); L = np.clip(L / max(L.mean(), 1e-3), .6, 1.5); c = np.array((.105, .104, .104), F)[None] * L[:, None] * (1 + .25 * noise(m.p, 60, 2, 4))[:, None]; hand = step(noise(m.p, 50, 7, 3) + .35 - np.abs(m.p[:, 2]) * 9, 0, .6)
        c = mix(c, np.array((.235, .23, .222), F), hand * .55); m.rough = np.clip(.46 - .16 * hand + .1 * noise(m.p, 90, 3, 3), .2, .9); m.metal = np.ones(len(m.p), F); ed = step(m.edge + noise(m.p, 120, 3, 3) * .3, .10, .34); c = mix(c, np.array((.46, .455, .445), F), ed * .7); m.color = c; m.rough = mix(m.rough, .26, ed * .7); m.metal = np.where(br, 1., .28 + .60 * ed + .14 * hand); ins = (np.hypot(m.p[:, 0], m.p[:, 1]) < .0068) & (m.p[:, 2] > .076) & (m.p[:, 2] < .1032); m.color = mix(m.color, np.array((.03, .026, .022), F), ins * .85)
        x, y = m.p[:, 0] - .0052, m.p[:, 1] + .0700; stamp = br & (np.abs(np.hypot(x, y) - .0094) < .00035); m.color = np.where(br[:, None], np.array((.60, .43, .19), F) * L[:, None], m.color); m.color = mix(m.color, np.array((.10, .07, .04), F), stamp * .8); m.rough = np.where(br, .40, m.rough); rusty(m, .45, f=55, lo=.12, hi=.5, only=~br); grime(m, .55, f=45)
    it.grade = g; it.extra |= dict(radius=.0060, muzzle=[0, 0, .078], pivot={"mv.ring": (0, -.0370, 0)}); it.S = 1024; it.N = 512; return it
def flip_axis(o):
    """Гнездо видно изнутри: грани смотрят на ось Z или наружу к +Z."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    for f in bm.faces:
        a = f.calc_center_median(); r = f.normal.x * a.x + f.normal.z * a.z      # в осях Blender игровая z — это −y
        if (abs(f.normal.y) < .5 and r > 0) or (abs(f.normal.y) >= .5 and f.normal.y > 0): f.normal_flip()
    bm.to_mesh(o.data); bm.free(); return o
def dial(S=1024):
    """Циферблат секундомера: шестьдесят делений, пятые доли, цифры через пять, малый круг минут."""
    from PIL import ImageDraw, ImageFont; im = Image.new("L", (S, S), 255); d = ImageDraw.Draw(im); c = S / 2; f = ImageFont.load_default(int(S * .070)); f2 = ImageFont.load_default(int(S * .036))
    for i in range(300): a = 2 * math.pi * i / 300; r0 = .475; r1 = .455 if i % 5 else (.430 if i % 25 else .415); d.line([(c + S * r * math.sin(a), c - S * r * math.cos(a)) for r in (r0, r1)], fill=20, width=2 if i % 5 else (4 if i % 25 else 9))
    for i in range(12): a = 2 * math.pi * i / 12; d.text((c + S * .345 * math.sin(a), c - S * .345 * math.cos(a)), str(i * 5 or 60), fill=15, font=f, anchor="mm")
    q = c + S * .155; [d.line([(c + S * r * math.sin(a), q - S * r * math.cos(a)) for r in (.095, .078 if i % 5 else .066)], fill=30, width=3) for i in range(30) for a in [2 * math.pi * i / 30]]; [d.text((c + S * .046 * math.sin(a), q - S * .046 * math.cos(a)), t, fill=30, font=f2, anchor="mm") for t, a in (("30", 0), ("10", 2 * math.pi / 3), ("20", 4 * math.pi / 3))]; d.line([(c, q), (c + S * .05, q - S * .055)], fill=20, width=5); return np.asarray(im, F) / 255
def watch():
    """Секундомер на шнурке: циферблат к глазам (-Z), кнопка сверху (mv.crown), стрелка mv.hand, стекло."""
    z = lambda o: turn_(o, (-90, 0, 0)); case = [(0, -.0068), (.0150, -.0066), (.0205, -.0050), (.0238, -.0022), (.0246, .0006), (.0246, .0026), (.0238, .0036), (.0242, .0044), (.0240, .0056), (.0226, .0064), (.0216, .0062), (.0212, .0050), (.0208, .0034), (0, .0034)]
    cr = [(0, .0405), (.0030, .0405), (.0046, .0396), (.0048, .0388), (.0048, .0334), (.0042, .0326), (.0022, .0322), (.0022, .0290)]; neck = [(.0034, .0236), (.0036, .0290), (.0044, .0296), (.0044, .0312), (.0030, .0318), (0, .0318)]; bow = lambda n, k, r: bl.pipe("bow", [(.0098 * math.sin(a), .0345 - .0098 * math.cos(a) * 1.05, 0) for a in np.linspace(.42, 2 * math.pi - .42, n)], r, "steel", raw=True, n=k)
    kn = [bl.box(f"kn{i}", (.0007, .0050, .0007), (.0048 * math.sin(a), .0361, .0048 * math.cos(a)), "steel", .0002, rot=(0, math.degrees(a), 0)) for i in range(28) for a in [2 * math.pi * i / 28]]; C = [(0, .0452, 0), (-.0050, .0560, .0020), (-.0170, .0560, .0040), (-.0270, .0360, .0040), (-.0310, .0080, .0020), (-.0330, -.0240, .0030), (-.0300, -.0560, .0060)]
    H = [z(bl.lathe("case", case, (0, 0, 0), "steel", n=128, smooth=35)), bl.lathe("neck", neck, (0, 0, 0), "steel", n=48), bow(48, 12, .0013), cord("cord", C, .0014, "cloth", 10)]; top = [bl.lathe("cr", cr, (0, 0, 0), "steel", n=64, smooth=35), *kn]
    for i, o in enumerate(top): o.name = f"mv.crown@{i}"
    hand = lambda b: [bl.box("h", (.0009, .0230, .0004), (0, .0065, -.0044), "steel", b, taper=None), bl.cyl("hc", (0, 0, -.0040), (0, 0, -.0050), .0016, "steel", n=16 if b else 8, bevel=0)]; hh = hand(.0001)
    for i, o in enumerate(hh): o.name = f"mv.hand@{i}"
    it = Item("watch"); it.flip = True; it.hi = H + top + hh; n = 32; it.lo = bl.join("lo", [z(bl.lathe("c", [case[i] for i in (0, 2, 3, 5, 6, 8, 9, 11, 13)], (0, 0, 0), "steel", n=n)), bl.lathe("n", [neck[i] for i in (0, 2, 3, 5)], (0, 0, 0), "steel", n=12), bow(13, 5, .0014), bl.pipe("cord", C, .0015, "cloth", raw=True, n=5)]); it.add("mv.crown", bl.lathe("cr", [(0, .0405), (.0046, .0398), (.0050, .0386), (.0050, .0334), (.0022, .0322), (.0022, .0290)], (0, 0, 0), "steel", n=14), "atlas"); it.add("mv.hand", bl.join("h", hand(0)), "atlas")
    it.add("glass.face", bl.sheet("gf", lambda u, v: (-.0214 * v * math.sin(2 * math.pi * u), .0214 * v * math.cos(2 * math.pi * u), -.0058 - .0012 * (1 - v * v)), 24, 3, bl.glass()), "glass"); it.ext = .0018; it.sharp = 38; D_ = dial()
    def g(m):
        R = np.hypot(m.p[:, 0], m.p[:, 1]); face = (not m.part.startswith("mv.")) & (R < .0207) & (m.p[:, 2] < -.0026) & (m.p[:, 2] > -.0050); cd = (m.metal < .4) & ~face & (not m.part.startswith("mv.")); st = ~face & ~cd; L = lum(m.color); L = np.clip(L / max(L[st].mean(), 1e-3), .7, 1.35); k = .0208 * 2 / .96; i = np.clip(((.5 - m.p[:, 0] / k) * 1024).astype(int), 0, 1023); j = np.clip(((.5 - m.p[:, 1] / k) * 1024).astype(int), 0, 1023); ink = 1 - D_[j, i]
        m.color = np.where(st[:, None], np.array((.60, .585, .55), F) * L[:, None], m.color); m.metal = np.where(st, 1., 0.); m.rough = np.where(st, .27 + .12 * noise(m.p, 70, 4, 3), .5); wear_ = step(noise(m.p, 60, 6, 4) + m.edge * 1.2, .16, .5) * st; m.color = mix(m.color, np.array((.58, .43, .22), F), wear_ * .55); m.metal = np.where(st, .40 + .55 * wear_, m.metal)
        fc = np.array((.80, .765, .67), F)[None] * (1 + .06 * noise(m.p, 90, 2, 3))[:, None]; fc = mix(fc, np.array((.55, .44, .28), F), step(R, .0150, .0215) * .35); fc = mix(fc, np.array((.035, .030, .030), F), ink * .95); m.color = np.where(face[:, None], fc, m.color); m.rough = np.where(face, .42, m.rough); nd = m.part == "mv.hand"; m.color = np.where(np.full(len(m.p), nd)[:, None], np.array((.16, .025, .020), F), m.color) if nd else m.color
        m.metal = np.zeros(len(m.p), F) if nd else m.metal; m.color = np.where(cd[:, None], np.array((.15, .16, .19), F) * (.8 + .35 * np.sin(m.p[:, 1] * 3300 + m.p[:, 0] * 2100))[:, None], m.color); m.rough = np.where(cd, .92, m.rough); face_ = face.copy(); c0 = m.color.copy(); grime(m, .4, f=60); m.color[face_] = c0[face_]
    it.grade = g; it.extra |= dict(radius=.0246, pivot={"mv.hand": (0, 0, -.0044), "mv.crown": (0, .0320, 0)}); it.S = 1024; it.N = 512; return it
if __name__ == "__main__": run(__file__, ALL, globals())
