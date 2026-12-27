"""Вещи для рук. python assets/models/src/props/hand.py [id …]  — каждая отдельным процессом, все сразу."""
import os, sys, subprocess
ALL = ['tickets', 'axe', 'flashlight', 'lantern', 'radio', 'shovel', 'saw', 'wood', 'bandage', 'tin', 'flare', 'coal']
def axe():
    it = Item("axe"); it.hi = list(parts("wooden_axe_02").values()); it.low(2200); c = it.center(y=-.17); it.place((0, -.17, c[2])); it.extra = dict(grip2=[0, .33, .03], radius=.017)
    def g(m):
        iron = (m.p[:, 1] > .47) & (m.metal > .4) | (m.p[:, 1] > .53) & (np.abs(m.p[:, 0]) > .012); m.color = np.where(iron[:, None], sat(m.color, .4) * 1.7, sat(m.color, .75) * np.array((.80, .70, .60), F)); grime(m, .45); hand(m, (0, 0, 0), .16, .7); hand(m, (0, .33, .02), .13, .5); bit = step(m.p[:, 2], .165, .20) * iron; m.color = mix(m.color, np.array((.50, .49, .47), F), bit * .8); m.rough = mix(m.rough, .28, bit); m.metal = mix(m.metal, 1., bit)
    it.grade = g; build("axe", [it])
def flashlight():
    p = parts("vintage_flashlight"); b, gl = split_mat(p["main"], "glass"); it = Item("flashlight"); it.hi = [b]; it.low(2350, drop=.006); it.add("glass.lens", gl); it.place((0, .108, -.02))
    def g(m):
        c = m.color; red = step(c[:, 0] - np.maximum(c[:, 1], c[:, 2]), .12, .3); L = lum(c) / .30; m.color = mix(sat(c, .5), np.array((.20, .225, .175), F)[None] * np.clip(L, .5, 1.5)[:, None], red); m.rough = mix(m.rough, .5, red)      # тёмно-зелёная эмаль вместо красной
        worn(m, .85 * np.clip(red + .3, 0, 1)); rusty(m, .55, only=red); grime(m, .5); hand(m, (0, 0, 0), .08, .4)
    it.grade = g; it.extra = dict(radius=.012, beam=[0, .0, .13]); build("flashlight", [it])
def lantern():
    p = parts("Lantern_01"); it = Item("lantern"); it.hi = [p["main"]]; it.low(2450, drop=.004); gl = p["glass"]; m = gl.modifiers.new("d", "DECIMATE"); m.ratio = .13; bl.apply(gl); it.add("glass.chimney", gl)
    f = bl.lathe("glow.flame", [(0, 0), (.0045, .004), (.006, .010), (.0035, .019), (0, .030)], (0, .078, 0), bl.emissive("glow.flame"), n=8); it.add("glow.flame", f); it.place((0, .291, 0))
    def g(m): m.color = sat(m.color, .55) * .85; rusty(m, .55, lo=.05); grime(m, .5)
    it.grade = g; it.extra = dict(radius=.0025, light=[0, -.20, 0], glow={"glow.flame": (1, .50, .16)}); build("lantern", [it])
def shovel():
    it = Item("shovel"); it.hi = list(parts("rusted_spade_01", rot=(0, 0, 180)).values()); it.low(2300); it.place((0, -.585, 0)); it.extra = dict(radius=.016, grip2=[0, .55, 0]); build("shovel", [it], nrm=512)
def radio():
    p = parts("vintage_radio_transceiver"); it = Item("radio"); it.flip = False; y, z = .150, .062; mic = p["microphone"]; mic.name = "mv.mic@hi"; keep = [p["main"], p["dial"], p["speaker"], mic]; [bpy.data.objects.remove(o) for o in p.values() if o not in keep]
    L = [bl.box("lb", (.150, .034, .040), (.075, y, z), "boiler", .004, seg=2)] + [bl.lathe(f"bz{x}", [(.0165, 0), (.0175, .002), (.0165, .007), (.0135, .008), (.0125, .005), (0, .004)], (x, y, z + .020), "brass", n=24, rot=(90, 0, 0)) for x in (.040, .110)] + [bl.rivets("sc", [(x, y, z + .020) for x in (.008, .075, .142)], .0032, "steel", n=6)]
    fins = dup(p["main"], "f"); cut(fins, lambda c: c[:, 2] < -.092); back = bl.box("backlo", (.300, .122, .034), (0, .068, -.108), "boiler", .004); it.hi = keep[:3] + L; a = it.low(3300, src=[fins, p["dial"], p["speaker"]], drop=.005); lb = [dup(o, "t") for o in L]; it.lo = bl.join("lo", [a, back] + lb); bpy.data.objects.remove(fins); it.hi.append(mic); m = dup(mic, "mlo"); it2 = Item("t"); it2.hi = [mic]; bpy.data.objects.remove(m); m = it2.low(1000, drop=.004); it.add("mv.mic", m, "atlas"); it.ext = .012; it.sharp = 38
    for n, x in (("glow.radio_a", .040), ("glow.radio_b", .110)): it.add(n, bl.lathe(n, [(.0126, .004), (.0122, .008), (.0095, .0125), (.005, .0150), (0, .0157)], (x, y, z + .020), bl.emissive(n), n=16, rot=(90, 0, 0)))
    def g(m): m.color = sat(m.color, .8) * .8; worn(m, .55); rusty(m, .3); grime(m, .5)
    it.grade = g; it.extra = dict(glow={"glow.radio_a": (.95, .50, .07), "glow.radio_b": (.07, .24, 1.)}, pivot={"mv.mic": (.19, .11, .17)}, lamps=dict(radio_a="mustard", radio_b="navy")); build("radio", [it], nrm=512)
def wood():
    n, w, L = 170, 140, .43; bm = bmesh.new(); R = .078; ap = np.array((-.012, -.03)); th = np.linspace(-1.05, 1.0, 71); arc = np.stack([ap[1] + R * np.cos(th), ap[0] + R * np.sin(th)], 1); q = np.array([ap[1], ap[0]]); s1 = arc[-1] + (q - arc[-1]) * np.linspace(0, 1, 36)[1:, None]; s2 = q + (arc[0] - q) * np.linspace(0, 1, 36)[1:-1, None]; c = np.concatenate([arc, s1, s2]); w = len(c)      # поперечник (y, z): кора дугой и два скола
    ctr = c.mean(0); X = np.linspace(-L / 2, L / 2, n); P = np.stack([np.repeat(X, w), np.tile(c[:, 0], n), np.tile(c[:, 1], n)], 1).astype(F); d = np.gradient(c, axis=0); nr = np.stack([d[:, 1], -d[:, 0]], 1); nr /= np.linalg.norm(nr, axis=1)[:, None]; nr *= np.sign((nr * (c - ctr)).sum(1))[:, None]; N = np.tile(nr, (n, 1)); bark = np.tile(np.arange(w) < 71, n)
    h = np.where(bark, ridged(P, (14, 45, 45), 1, 4) * .006 - .003, noise(P, (3, 55, 55), 2, 3) * .0055 + noise(P, (2, 12, 12), 5, 2) * .008); P[:, 1:] += N * h[:, None]; P[:, 1] += np.sin(P[:, 0] * 5 + 1) * .004; e = np.abs(P[:, 0]) > L / 2 - .004; P[e, 0] += (noise(P[e] * np.array((0, 1, 1), F) + np.array((0, 3, 0), F), 45, 7, 3) * .006); V = [bm.verts.new(p) for p in P]
    for i in range(n - 1):
        for j in range(w): k = (j + 1) % w; bm.faces.new((V[i * w + j], V[i * w + k], V[(i + 1) * w + k], V[(i + 1) * w + j])).material_index = 0 if bark[j] and bark[k] else 1
    for r in (0, n - 1):
        ring = [V[r * w + j] for j in range(w)]; f = bmesh.ops.contextual_create(bm, geom=ring)["faces"]; [setattr(x, "material_index", 1) for x in f]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = bl.obj("wood.hi", bm, "bark", grain="x", smooth=60); o.data.materials.append(bl.mat("log")); bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    mi = np.concatenate([np.repeat([[0 if j < 70 else 1 for j in range(w)]], n - 1, 0).ravel(), np.ones(len(bm.faces) - (n - 1) * w, int)])
    for f_, k in zip(bm.faces, mi): f_.material_index = int(k)
    bm.to_mesh(o.data); bm.free(); bl.boxuv(o, "x"); it = Item("wood"); it.hi = [o]; it.low(900); it.ext = .008; lo = pts(o)[:, 1].min()
    def g(m):
        end = np.abs(m.n[:, 0]) > .75; r = np.hypot(m.p[:, 1] - q[0], m.p[:, 2] - q[1]) + noise(m.p, 40, 3, 3) * .0015; ring = np.sin(r * 2 * np.pi / .0036 + noise(m.p, 25, 4, 2) * 2); a = np.arctan2(m.p[:, 2] - q[1], m.p[:, 1] - q[0]); crack = step(np.abs(np.sin(a * 5 + noise(m.p, 30, 6, 2))), .10, .0) * step(r, .01, .03); c_ = mix(np.array((.50, .36, .22), F)[None], np.array((.33, .21, .12), F)[None], step(ring, -.3, .9)); c_ = c_ * (.8 + .35 * noise(m.p, 60, 8, 3))[:, None] * (1 - .6 * crack)[:, None]; m.color = np.where(end[:, None], c_, m.color); m.rough = np.where(end, .85, m.rough); grime(m, .3)
    it.grade = g; it.place((0, lo, 0)); build("wood", [it], 512)
def saw():
    n = 78; z0, z1 = .035, 1.265; bm = bmesh.new(); t = lambda i: i / n; yb = lambda u: -.045 - .075 * np.sin(np.pi * u) ** .8; yt = lambda u: .02 - .012 * np.sin(np.pi * u); th = .0009; rows = []
    for i in range(n + 1): u = t(i); z = z0 + (z1 - z0) * u; rows.append([bm.verts.new((x, y, z)) for x in (th, -th) for y in (yt(u), yb(u))])
    for i in range(n):
        a, b = rows[i], rows[i + 1]; u = (i + .5) / n; dp = .013 if i % 5 != 4 else .008; z = z0 + (z1 - z0) * u; tip = [bm.verts.new((x, yb(u) - dp, z)) for x in (th, -th)]
        for k in (0, 1): f = (a[k * 2], b[k * 2], b[k * 2 + 1], a[k * 2 + 1]); bm.faces.new(f); bm.faces.new((a[k * 2 + 1], b[k * 2 + 1], tip[k]))
        bm.faces.new((a[0], b[0], b[2], a[2])); bm.faces.new((a[1], tip[0], tip[1], a[3])); bm.faces.new((tip[0], b[1], b[3], tip[1]))
    for r in (rows[0], rows[-1]): bm.faces.new((r[0], r[1], r[3], r[2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); H = [bl.obj("blade", bm, "steel", grain="z", smooth=0)]
    for z in (0, z0 + z1 ): 
        s = 1 if z == 0 else -1; H += [bl.lathe("h", [(0, -.052), (.012, -.050), (.0155, -.042), (.0165, -.01), (.0150, .03), (.0165, .075), (.0150, .092), (.010, .100), (0, .101)], (0, 0, z), "log", n=18), bl.lathe("fer", [(.0185, -.054), (.0195, -.052), (.0195, -.038), (.0170, -.036)], (0, 0, z), "iron", n=18), bl.box("strap", (.007, .055, .05), (0, -.018, z + s * .030), "iron", .001), bl.cyl("bolt", (-.007, -.018, z + s * .034), (.007, -.018, z + s * .034), .005, "iron", n=8)]
    it = Item("saw"); it.hi = H; it.low(9999); it.sharp = 35
    def g(m):
        w = (np.abs(m.p[:, 0]) < .0015); u = (m.p[:, 2] - z0) / (z1 - z0); teeth = w & (m.p[:, 1] < yb(np.clip(u, 0, 1)) + .006); m.color = np.where(w[:, None], m.color * .62, m.color); m.rough = np.where(w, .42, m.rough); rusty(m, .85, 14, -.15, .4, only=w * 1.); m.color = np.where(teeth[:, None], mix(m.color, np.array((.55, .54, .52), F), .6), m.color); grime(m, .45)
        for z in (0, z0 + z1): hand(m, (0, .03, z), .07, .6)
    it.grade = g; it.extra = dict(grip2=[0, 0, round(z0 + z1, 3)], radius=.016); build("saw", [it], nrm=512)
def bandage():
    r, h = .026, .072; H = [bl.lathe("roll", [(.0045, -h / 2 + .002), (.010, -h / 2 + .0015), (r - .002, -h / 2), (r, -h / 2 + .002), (r + .0006, -.01), (r, h / 2 - .002), (r - .002, h / 2), (.010, h / 2 - .0015), (.0045, h / 2 - .002)], (0, 0, 0), "cloth", n=36)]
    def tail(u, v): a = u * 2.2; k = r + .0012 + .012 * u ** 2 + .01 * max(0, u - .5); return (k * math.sin(a) + .002 * math.sin(v * 9 + u * 7) * u, (v - .5) * h * (1 - .02 * u) + .002 * math.sin(u * 11), k * math.cos(a) + .022 * u ** 3)
    H.append(bl.sheet("tail", tail, 26, 8, "cloth", .0007)); it = Item("bandage"); it.hi = H; it.low(9999); it.ext = .0015
    def g(m):
        L = lum(m.color); L = L / L.mean(); f = .5 + .5 * np.sin(m.p[:, 1] * 2 * np.pi / .0011) * .5 + np.sin(np.arctan2(m.p[:, 0], m.p[:, 2]) * 170) * .25; m.color = np.array((.66, .62, .53), F)[None] * (np.clip(L, .6, 1.3) * (.80 + .25 * f))[:, None]; end = np.abs(m.n[:, 1]) > .7; R = np.hypot(m.p[:, 0], m.p[:, 2]); sp = np.sin((R * 2 * np.pi / .0014) + np.arctan2(m.p[:, 0], m.p[:, 2])); m.color = np.where(end[:, None], m.color * (.72 + .28 * sp)[:, None], m.color); s_ = step(noise(m.p, 32, 4, 4), .08, .42); m.color = mix(m.color, m.color * np.array((.72, .58, .40), F), s_); grime(m, .35, (.12, .09, .06), 45); m.rough[:] = .95
    it.grade = g; build("bandage", [it], 512)
def tin():
    r, h = .0375, .105; pr = [(0, .003), (.030, .003), (.0335, .0015), (.0355, .004), (r + .0012, .0), (r + .0018, .0022), (r + .0010, .0042), (r, .005)] + [(r - (.0008 if i % 2 else 0), .030 + i * .0055) for i in range(9)] + [(r, h - .005), (r + .0010, h - .0042), (r + .0018, h - .0022), (r + .0012, h), (.0355, h - .0035), (.0335, h - .0025), (.020, h - .0032), (.0195, h - .0022), (0, h - .0022)]; it = Item("tin"); it.hi = [bl.lathe("tin", pr, (0, 0, 0), "steel", n=40)]; it.low(2000); it.place((0, h / 2, 0)); it.ext = .001
    def g(m):
        y = m.p[:, 1]; a = np.arctan2(m.p[:, 0], m.p[:, 2]); R = np.hypot(m.p[:, 0], m.p[:, 2]); side = R > r - .0012; tear = noise(np.stack([a * .037, y, a * 0], 1).astype(F), 55, 3, 4); keep = step(np.cos(a - 2.2) + noise(m.p, 45, 8, 3) * .55 + (y * 6), .62, .72); lab = keep * side * step(.0445 - np.abs(y) + tear * .010 - .012 * step(np.sin(a - .6), .80, 1), 0, .0012); col = np.tile(np.array((.50, .40, .22), F), (len(y), 1)); band = np.abs(y) < .016; col = np.where(band[:, None], np.array((.10, .17, .24), F), col); ln = (np.abs(np.abs(y) - .0205) < .0009) | (np.abs(np.abs(y) - .034) < .0006); col = np.where(ln[:, None], np.array((.30, .09, .06), F), col)
        fx = ((a + .5) * r - .0) / .021; fy = y / .0085; fish = ((fx * .95) ** 2 + (fy / (1 - .35 * np.clip(fx, -1, 1))) ** 2 < 1) | ((fx < -.8) & (fx > -1.45) & (np.abs(fy) < (-.7 - fx) * 1.25)); eye = (fx - .62) ** 2 + (fy - .2) ** 2 < .008; col = np.where(fish[:, None], np.array((.56, .53, .43), F), col); col = np.where(eye[:, None], np.array((.05, .06, .07), F), col); col *= (.80 + .5 * noise(m.p, 70, 5, 4))[:, None]; m.color = mix(m.color * .8, sat(col, .8), lab); m.rough = mix(.38, .82, lab); m.metal = 1 - lab; gl = side * (1 - keep) * step(noise(m.p, 26, 9, 4), -.02, .22) * (np.abs(y) < .043) * .55; m.color = mix(m.color, np.array((.30, .22, .12), F), gl); m.rough = mix(m.rough, .7, gl); m.metal *= 1 - gl; rusty(m, .8, 40, .0, .35, only=1 - lab * .75); grime(m, .4, f=60)
    it.grade = g; build("tin", [it], 1024, nrm=512, orm=256)
def flare():
    H = [bl.lathe("tube", [(0, -.10), (.0120, -.10), (.0135, -.0985), (.0135, .128), (.0120, .130)], (0, 0, 0), "cloth", n=20), bl.lathe("cap", [(.0155, .122), (.0160, .123), (.0160, .150), (.0148, .153), (.0100, .154), (.0085, .150), (0, .149)], (0, 0, 0), "steel", n=20), bl.lathe("base", [(0, -.104), (.0135, -.104), (.0150, -.1025), (.0150, -.088), (.0138, -.087)], (0, 0, 0), "steel", n=20), bl.pipe("ring", [(.010 * math.cos(a) , -.112 + .010 * math.sin(a), 0) for a in np.linspace(0, 6.283, 13)], .0012, "steel", raw=True, n=5)]; it = Item("flare"); it.hi = H; it.low(9999); it.ext = .0015
    def g(m):
        y = m.p[:, 1]; R = np.hypot(m.p[:, 0], m.p[:, 2]); tube = (R < .0142) & (y > -.0865) & (y < .1215); a = np.arctan2(m.p[:, 0], m.p[:, 2]); seam = np.abs(((a * .0135 + y * .55) % .034) - .001) < .0006; c = np.where(((y > .055) & (y < .072))[:, None], np.array((.50, .44, .32), F), np.array((.33, .055, .035), F)) * (.75 + .55 * noise(m.p, 60, 3, 4) + .1)[:, None]; c = np.where(seam[:, None], c * .55, c); m.color = np.where(tube[:, None], c, m.color * .7); m.rough = np.where(tube, .55 + .25 * noise(m.p, 50, 8, 3), m.rough); m.metal = np.where(tube, 0, m.metal); rusty(m, .8, 45, .02, .3, only=1. - tube); grime(m, .55, f=50); hand(m, (0, 0, 0), .05, .3)
    it.grade = g; tip = bl.lathe("glow.tip", [(.0080, .149), (.0088, .154), (.0060, .159), (0, .161)], (0, 0, 0), bl.emissive("glow.tip"), n=8); it.add("glow.tip", tip); it.extra = dict(radius=.0135, light=[0, .165, 0], glow={"glow.tip": (1, .10, .04)}); build("flare", [it], 512)
def coal():
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1); c = np.array([v.co for v in bm.verts], F); r = np.random.RandomState(5); d = r.normal(size=(22, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; h = r.uniform(.62, .95, 22); q = c @ d.T; k = np.min(np.where(q > .05, h / np.maximum(q, .05), 9), 1); k = np.minimum(k, 1.05) * (1 + noise(c, 3, 2, 4) * .10 + ridged(c, 9, 3, 3) * .025); P = c * k[:, None] * np.array((.075, .058, .062), F)
    for v, x in zip(bm.verts, P): v.co = Vector(x)
    it = Item("coal"); it.hi = [bl.obj("c", bm, "coal", smooth=60)]; it.low(500); it.ext = .006; lo = pts(it.lo)[:, 1].min()
    def g(m): L = lum(m.color); m.color = np.array((.055, .055, .06), F)[None] * (.6 + L / L.mean() * .5)[:, None]; gl = step(noise(m.p, 38, 3, 3), .0, .15); m.rough = .62 - .40 * gl; m.metal[:] = 0; du = step(m.n[:, 1] + noise(m.p, 60, 5, 3), .5, 1.1); m.color = mix(m.color, np.array((.16, .15, .14), F), du * .35); m.rough = mix(m.rough, .9, du * .6)
    it.grade = g; it.place((0, lo, 0)); build("coal", [it], 512)
def tickets(): import ticket; ticket.run()
if __name__ == "__main__":
    ids = sys.argv[1:] or ALL
    if len(ids) > 1:
        from concurrent.futures import ThreadPoolExecutor, as_completed
        def one(n): N = os.cpu_count(); c = (N // 2 + n * 4) % (N - 3); r = subprocess.run(["taskset", "-c", f"{c}-{c + 3}", sys.executable, __file__, ids[n]], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True); return ids[n], r.returncode, r.stdout      # квота 27 ядер на всех: каждой вещи по четыре
        with ThreadPoolExecutor(6) as ex:
            for f in as_completed([ex.submit(one, n) for n in range(len(ids))]): i, c, o = f.result(); print(f"== {i} код {c}\n" + ("\n".join(l for l in o.splitlines() if l.startswith("[") and "OptiX" not in l) if not c else o[-1500:]), flush=True)
    else: from lib import *; bl.reset(); globals()[ids[0]]()
