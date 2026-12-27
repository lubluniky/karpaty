"""Билет 50-х на двоих: плотный картон 124x70 мм, порван пополам. Линия разрыва одна на обе половины, края сходятся.
Лицо в -Z (к игроку), верх +Y, вправо от игрока -X. Текст не печём: места под него лежат в json (uv от левого верхнего угла и миллиметры)."""
from lib import *
from PIL import ImageDraw, ImageFilter
W, H, T = 124., 70., 1.1; PX = 8.0; S = 1024; GRIP = {"ticket_left": (9., 11.), "ticket_right": (W - 9., 11.)}
def n1(x, f, seed): x = np.atleast_1d(np.asarray(x, F)); return noise(np.stack([x * 0 + 3.3, x, x * 0 + seed], 1).astype(F), f, seed, 1)
def tear(v): return 62 + n1(v, .035, 2) * 7 + n1(v, .11, 3) * 3.2 + n1(v, .37, 4) * 1.5 + n1(v, 1.3, 5) * .6      # где порвано, мм от левого края
def skin(v, side): return .5 + np.abs(n1(v, .12, 11 + side)) * 5.5 + np.abs(n1(v, .6, 13 + side)) * 1.6      # насколько печатный слой оторвался дальше сердцевины
def art():
    k = 4; w, h = int(W * PX) * k // 2, int(H * PX) * k // 2; q = PX * k / 2; im = Image.new("L", (w, h), 0); rd = Image.new("L", (w, h), 0); d = ImageDraw.Draw(im); r = ImageDraw.Draw(rd); mm = lambda *a: [x * q for x in a]
    x = np.linspace(4, W - 4, 900)      # гильош в верхней и нижней лентах
    for y0, a in ((8.6, 2.6), (62.2, 2.4)):
        for j in range(9): d.line([(px * q, (y0 + a * math.sin(px * .55 + j * .7) * math.cos(px * .043 * 3 + j * .35)) * q) for px in x], fill=235, width=max(1, int(.24 * q)))
    for a, wd in ((2.4, .7), (3.6, .28)): d.rectangle(mm(a, a, W - a, H - a), outline=235, width=int(wd * q))
    d.line(mm(3.6, 13.4, W - 3.6, 13.4), fill=245, width=int(.42 * q)); d.line(mm(3.6, 57.6, W - 3.6, 57.6), fill=245, width=int(.42 * q))
    for y in (46.5, 52.5):
        for px in np.arange(9, W - 9, 1.6): d.ellipse(mm(px, y, px + .5, y + .5), fill=235)
    c = (W / 2, 30.5)      # колесо на просвет: печать дороги, без букв
    for R, wd in ((13.5, .5), (12.2, .16), (3.2, .4)): d.ellipse(mm(c[0] - R, c[1] - R, c[0] + R, c[1] + R), outline=150, width=max(1, int(wd * q)))
    for i in range(12): a = i * math.pi / 6; d.line(mm(c[0] + 3.2 * math.cos(a), c[1] + 3.2 * math.sin(a), c[0] + 12.2 * math.cos(a), c[1] + 12.2 * math.sin(a)), fill=130, width=int(.55 * q))
    r.rectangle(mm(3.6, 14.4, W - 3.6, 17.2), fill=200)      # красная полоса
    z = (int(W * PX), int(H * PX)); f = lambda i: np.asarray(i.resize(z, Image.LANCZOS), F) / 255; return f(im), f(rd)
def maps():
    ink, red = art(); h, w = ink.shape; Y, X = np.mgrid[0:h, 0:w]; px, py = (X + .5) / PX, H - (Y + .5) / PX; p = np.stack([px, py, px * 0], -1).reshape(-1, 3).astype(F); N = lambda f, s, o=3, z=0.: noise(p + np.array((0, 0, z), F), f, s, o).reshape(h, w); C = []; Hh = []; Ro = []
    fib = N((.9, 6., 1), 1, 3) * .5 + N((7., 1.2, 1), 2, 3) * .5 + N(9., 3, 2) * .5
    edge = np.minimum(np.minimum(px, W - px), np.minimum(py, H - py)); corner = np.minimum(np.hypot(px, py), np.minimum(np.hypot(W - px, py), np.minimum(np.hypot(px, H - py), np.hypot(W - px, H - py))))
    tx = tear(py[:, 0]); core = np.array((.60, .52, .40), F)
    for side in (0, 1):      # лицо, оборот
        s = side * 40; base = np.array((.56, .43, .25), F) if side == 0 else np.array((.55, .46, .31), F); c = base * (1 + fib * .16 + N(.09, 20 + s, 4) * .30)[..., None]
        if side == 0: wear = np.clip(1.02 + N(1.6, 31, 4) * .9 + N(.25, 32, 3) * .5, .15, 1); c = c * (1 - (1 - np.array((.10, .14, .13), F)) * (ink * wear * .95)[..., None]); c = c * (1 - (1 - np.array((.55, .13, .08), F)) * (red * wear * .85)[..., None])
        stain = step(N(.035, 41 + s, 4), .22, .26) * (1 - .6 * step(N(.035, 41 + s, 4), .26, .36)); c *= (1 - stain * .24)[..., None] * np.array((1, .96, .90), F) ** stain[..., None]
        fold = np.exp(-((px - 96 - (py - 35) * .16 + N(.2, 50, 2) * 1.2) / .35) ** 2) * (py > 38) + np.exp(-((px - 14 + (py - 20) * .5) / .3) ** 2) * (py < 24); rub = np.clip(step(edge + N(.9, 60 + s, 3) * 1.6, 1.0, .1) + step(corner + N(.5, 61 + s, 3) * 3, 4.5, 1.) * .8 + fold * .9, 0, 1); c = mix(c.reshape(-1, 3), core * 1.05, (rub * .62).ravel()).reshape(h, w, 3); dirt = step(N(.16, 70 + s, 5), .05, .5) * .45 + step(edge, 7, 0) * .25; c = c * (1 - dirt * .55)[..., None]
        off = np.abs(px - tx[:, None]); sk = np.where(px < tx[:, None], skin(py[:, 0], side * 2)[:, None], skin(py[:, 0], side * 2 + 1)[:, None]) + N(2.2, 80 + s, 3) * .5; raw = step(sk - off, -.05, .12); ch = core * (1.02 + fib * .45 + N(3., 90 + s, 3) * .25)[..., None]; c = c * (1 - raw[..., None]) + ch * raw[..., None]; lip = np.exp(-((off - sk) / .16) ** 2); c *= (1 - lip * .35)[..., None]
        ht = fib * .035 + N(.3, 95 + s, 3) * .05 - raw * .22 + raw * N(1.6, 91 + s, 4) * .22 - fold * .16 - (ink * .02 if side == 0 else 0); C.append(c); Hh.append(ht); Ro.append(np.clip(.80 - stain * .1 + raw * .15 - ink * .12 * (side == 0) + dirt * -.1, .3, 1))
    res = {}
    for id in GRIP:      # своя карта на половину: слева лицо, справа оборот
        col = np.tile(core * .9, (HT, S, 1)); nm = np.zeros((HT, S, 3), F); nm[:] = (.5, .5, 1); orm = np.ones((HT, S, 3), F) * np.array((1, .9, 0), F)
        for i in range(2):
            g = np.gradient(Hh[i] * PX); n = np.dstack([-g[1], g[0], np.ones_like(g[0])]); n /= np.linalg.norm(n, axis=2)[..., None]; a_, b_ = span(id, i); x0 = int(round(OX[i] - 6)); c0 = int(round(a_ * PX)) - 6; w_ = int(round((b_ - a_) * PX)) + 12; j = np.clip(np.arange(c0, c0 + w_), 0, w - 1)
            y = OY + np.arange(h); sl = slice(x0, x0 + w_)
            for dst, src in ((col, C[i]), (nm, n * .5 + .5)): dst[OY:OY + h, sl] = src[:, j] if i == 0 else flipx(src, j, dst is nm)
            orm[OY:OY + h, sl, 1] = Ro[i][:, j] if i == 0 else Ro[i][:, w - 1 - j]
        res[id] = {k: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)) for k, a in dict(color=col, normal=nm, orm=orm).items()}
    return res
def flipx(a, j, nrm): q = a[:, a.shape[1] - 1 - j].copy(); q[..., 0] = 1 - q[..., 0] if nrm else q[..., 0]; return q      # оборот читается со своей стороны
def span(id, b):
    """Какой кусок по горизонтали (мм) занимает половина на лице или на обороте (там отсчёт с другого края)."""
    a, z = (0, 71) if id == "ticket_left" else (53, W); return (a, z) if not b else (W - z, W - a)
def half(id, sg):
    R = 1.6; vs = np.unique(np.concatenate([np.linspace(0, R, 4), np.linspace(R, H - R, 74), np.linspace(H - R, H, 4)])); out = np.array([R - math.sqrt(max(0, R * R - max(0, R - min(v, H - v)) ** 2)) for v in vs]); xo = out if sg < 0 else W - out; xt = tear(vs); K = 6; bm = bmesh.new(); uv = bm.loops.layers.uv.new("UV"); gx, gy = GRIP[id]
    def P(x, y, z): c = .8 * ((x - 62) / 62) ** 2 * 1.2 - 1.6 * math.exp(-((abs(x - 62)) / 9) ** 2) * (1 if (y % 50) > 14 else .55) * (.6 if sg > 0 else 1); return G((-(x - gx) / 1000, (y - gy) / 1000, (z + c) / 1000))      # чуть выгнут, у разрыва отогнут
    fr = []; bk = []
    for j, y in enumerate(vs): xs = [xo[j] + (xt[j] - xo[j]) * (1 - (1 - i / K) ** 1.5) for i in range(K + 1)]; fr.append([(bm.verts.new(P(x, y, -T / 2)), x, y) for x in xs]); bk.append([(bm.verts.new(P(x + (.25 * n1(y, .9, 21)[0] if i == K else 0), y, T / 2)), x, y) for i, x in enumerate(xs)])
    U = lambda x, y, b: ((OX[b] + ((x if not b else W - x) - span(id, b)[0]) * PX) / S, 1 - (OY + (H - y) * PX) / HT)
    def face(q, b, flip):
        f = bm.faces.new([a[0] for a in (q if not flip else q[::-1])])
        for l, a in zip(f.loops, q if not flip else q[::-1]): l[uv].uv = U(a[1], a[2], b)
    for j in range(len(vs) - 1):
        for i in range(K): face((fr[j][i], fr[j][i + 1], fr[j + 1][i + 1], fr[j + 1][i]), 0, sg > 0); face((bk[j][i], bk[j + 1][i], bk[j + 1][i + 1], bk[j][i + 1]), 1, sg > 0)
        for i in (0, K):      # торцы: берут цвет сердцевины у самого края
            a, b, c, d = fr[j][i], fr[j + 1][i], bk[j + 1][i], bk[j][i]; face((a, b, c, d) if i == 0 else (a, d, c, b), 0, sg > 0)
    for j in (0, len(vs) - 1):
        for i in range(K): a, b, c, d = fr[j][i], fr[j][i + 1], bk[j][i + 1], bk[j][i]; face((a, d, c, b) if j == 0 else (a, b, c, d), 0, sg > 0)
    me = bpy.data.meshes.new(id); bm.normal_update(); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(id, me); bpy.context.scene.collection.objects.link(o); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50)); return o
OX = (8, 520); OY = 4; HT = 512
def run():
    global PX
    PX = 6.95; M = maps()
    for id, sg, x0, x1 in (("ticket_left", -1, 6., 53.), ("ticket_right", 1, 71., 118.)):
        it = Item(id); it.lo = half(id, sg); y0, y1 = 19., 55.; sx, bx = span(id, 0)[0], span(id, 1)[0]; q = lambda k, x, y, a: [round((OX[k] + (x - a) * PX) / S, 4), round((OY + y * PX) / HT, 4)]; B0, B1 = (W - x1, W - x0); a, b = GRIP["ticket_left"], GRIP["ticket_right"]
        it.extra = dict(text_uv=[*q(0, x0, y0, sx), *q(0, x1, y1, sx)], text_mm=[x1 - x0, y1 - y0], back_uv=[*q(1, B0, 6, bx), *q(1, B1, H - 6, bx)], back_mm=[x1 - x0, H - 12], radius=T / 2000); d = (b[0] - a[0]) / 1000
        if sg < 0: it.extra["join"] = [round(-d, 4), 0, 0]      # куда встаёт правая, если левая в нуле
        export(id, [it], M[id], S, PX * 1000)
