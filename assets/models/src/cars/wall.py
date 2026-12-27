"""Половинки билетов в ячейках стены, снимки на доске и лист с двумя краями: python assets/models/src/cars/wall.py
Комната (решётка, доска, пульт) — tools/places/office.py у montage-locoext. Ноль ticket_wall — точка wall5 на полу, +x вдоль пути (s), +z от стены к игроку. place5 — большой снимок посреди доски, ноль — его точка на полу, оси как у стены. Ноль edges5 — точка edges5 на полу, +z вдоль пути, +x — d.
Узлы: glass.tw_1 — старые половинки и снимки, lvl.02 — сорок ячеек игроков (glass.tw_2, показывать по одной: json fill, порядок в uv1.x), whole и broken — выбранная пара врозь и вместе."""
import sys, os, json, math, subprocess, numpy as np, bpy
sys.path[:0] = ["assets/models/src/props"]
from PIL import Image, ImageDraw, ImageFilter
from kit import bl, scans
import ticket
W, H, S = 768, 704, 128; Q = 1.75; TW = 71.; OUT = "out/props/"; R = np.random.default_rng(1957)
COLS, ROWS, DX, DY = 43, 16, .14, .10; X0, Y0, BACK = -7.42 + 4.5 + DX / 2, -.43 + .95 + DY / 2, -.594      # центр ячейки (0, 0) и задняя стенка в осях пропа
PAIR, EMPTY = (32, 10), (38, 9)
def tears(k): return lambda v: 62 + ticket.n1(v, .035, 2 + k * 17) * 7 + ticket.n1(v, .11, 3 + k * 17) * 3.2 + ticket.n1(v, .37, 4 + k * 17) * 1.5 + ticket.n1(v, 1.3, 5 + k * 17) * .6
KINDS = [(0, "ticket_left"), (0, "ticket_right"), (1, "ticket_left"), (1, "ticket_right")] + [(k, "ticket_left") for k in range(2, 8)] + [(k, "ticket_right") for k in range(8, 14)]
def half(k, side):
    """Плитка 128²: 71 мм билета, вырез по своей линии разрыва. Печать стёрта, строки — неразборчивые штрихи."""
    ticket.tear = tears(k); ticket.PX = Q * 2; h, w = 245, 248; a = np.asarray(ticket.maps()[side]["color"]).astype(float)[4:4 + h, 8:8 + w] / 255; q = np.random.default_rng(k * 7 + (side == "ticket_right")); x0 = 0 if side == "ticket_left" else 53
    X = (np.arange(w) + .5) / (Q * 2) + x0; Y = 70 - (np.arange(h) + .5) / (Q * 2); t = ticket.tear(Y); m = (X[None] < t[:, None]) if x0 == 0 else (X[None] > t[:, None])
    im = Image.fromarray((a * 255).astype(np.uint8)); d = ImageDraw.Draw(im)                                  # штрихи вместо слов
    for y in (24, 29, 34, 40):
        x = 9 + (x0 and 14)
        while x < (50 if x0 == 0 else 62): l = q.uniform(2, 7); d.line([(x * 3.5, y * 3.5 + q.normal(0, .6)), ((x + l) * 3.5, y * 3.5 + q.normal(0, .8))], fill=(74, 58, 44), width=2); x += l + q.uniform(1, 2.2)
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(.5))).astype(float) / 255; g = a.mean(2, keepdims=True); f = q.uniform(.0, .35); a = (a + (g - a) * f) * q.uniform(.78, 1.12) * np.array([1, q.uniform(.93, 1.0), q.uniform(.80, .98)])
    out = np.zeros((256, 256, 4)); out[..., :3] = a[:, :, :3].mean((0, 1)); out[4:4 + h, 4:4 + w, :3] = a; out[4:4 + h, 4:4 + w, 3] = m; r = np.hypot(np.minimum(X - x0, 99)[None] if x0 == 0 else (124 - X)[None], np.minimum(Y, 70 - Y)[:, None]); out[4:4 + h, 4:4 + w, 3] *= r > .8
    im = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    if k != 1: cx, cy = 4 + (34 if x0 == 0 else 38) * 3.5, 4 + 5 * 3.5; d.ellipse((cx - 3, cy + 1, cx + 7, cy + 11), fill=(60, 44, 30, 255)); d.ellipse((cx - 5, cy - 5, cx + 5, cy + 5), fill=(58, 52, 48, 255)); d.ellipse((cx - 3, cy - 4, cx + 1, cy), fill=(150, 142, 130, 255))      # гвоздик
    c = im.convert("RGB").resize((S, S), Image.LANCZOS).convert("RGBA"); c.putalpha(im.getchannel("A").resize((S, S), Image.LANCZOS)); return c                        # цвет и вырез порознь, иначе кромка цветёт
def photo(i):
    """Выцветший снимок: рамка, фигуры силуэтом, вместо лица светлое пятно. Никто не настоящий."""
    q = np.random.default_rng(100 + i); w, h = 96, 124; k = 4; im = Image.new("RGB", (w * k, h * k), (150, 128, 96)); d = ImageDraw.Draw(im); b = 7 * k; d.rectangle((0, 0, w * k, h * k), fill=(196, 178, 140)); d.rectangle((b, b, w * k - b, h * k - b), fill=tuple(int(v) for v in np.array([132, 108, 78]) * q.uniform(.8, 1.15)))
    n = 2; fig = Image.new("L", im.size, 0); fd = ImageDraw.Draw(fig); face = Image.new("L", im.size, 0); fc = ImageDraw.Draw(face)
    for j in range(n):
        cx = w * k * (j + 1) / (n + 1) + q.normal(0, 6); z = (1.0, .74, .58)[n - 1] * k; cy = h * k * (.40 + q.uniform(-.03, .05)); fd.ellipse((cx - 13 * z, cy - 17 * z, cx + 13 * z, cy + 16 * z), fill=255); fd.rectangle((cx - 6 * z, cy + 10 * z, cx + 6 * z, cy + 28 * z), fill=255); fd.ellipse((cx - 31 * z, cy + 22 * z, cx + 31 * z, cy + 120 * z), fill=255); (i * 2 + j) % 3 == 0 and fd.ellipse((cx - 17 * z, cy - 22 * z, cx + 17 * z, cy - 6 * z), fill=255); fc.ellipse((cx - 11 * z, cy - 11 * z, cx + 11 * z, cy + 15 * z), fill=255)
    cl = Image.new("L", im.size, 0); ImageDraw.Draw(cl).rectangle((b, b, w * k - b, h * k - b), fill=255); a = np.asarray(im).astype(float) / 255; C = np.asarray(cl)[..., None] / 255.; F = np.asarray(fig.filter(ImageFilter.GaussianBlur(2.2 * k)))[..., None] / 255. * C; P = np.asarray(face.filter(ImageFilter.GaussianBlur(3.6 * k)))[..., None] / 255. * C; a = a * (1 - F * .62); a = a * (1 - P * .95) + np.array([.80, .72, .56]) * P * .95
    y, x = np.mgrid[0:h * k, 0:w * k] / float(h * k); st = np.clip(np.sin(x * 9 + i) * np.sin(y * 7 + i * 2) + .2, 0, 1)[..., None]; a = a * (1 - .25 * st) + np.array([.70, .60, .42]) * .25 * st; a *= 1 - .25 * np.clip(q.random((h * k, w * k, 1)) - .6, 0, 1); im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS).convert("RGBA"); o = Image.new("RGBA", (S, S), (150, 128, 96, 0)); o.paste(im, (16, 2)); d = ImageDraw.Draw(o); d.ellipse((61, 6, 67, 12), fill=(52, 46, 42, 255)); return o
BIG = (0, 512, 272, 192)
BACKS = {"ticket_left": (288, 512, 192, 192), "ticket_right": (496, 512, 192, 192)}      # обороты пары игроков, крупнее: на них смотрят в упор
def back(side):
    """Оборот половинки без строк, в полтора раза светлее, чем в руке: лежит в тени под окном. Линия разрыва та же, что у билета в руке. Лицо зеркально, поэтому столбец x оборота — это W − x лица."""
    ticket.tear = tears(0); q = 192 / TW * 2; ticket.PX = q; h, w = int(70 * q), int(71 * q); a = np.asarray(ticket.maps()[side]["color"]).astype(float)[4:4 + h, 520:520 + w] / 255; x0 = ticket.span(side, 1)[0]
    X = 124 - ((np.arange(w) + .5) / q + x0); Y = 70 - (np.arange(h) + .5) / q; t = ticket.tear(Y); m = (X[None] < t[:, None]) if side == "ticket_left" else (X[None] > t[:, None]); e = np.hypot(np.minimum(X, 124 - X)[None], np.minimum(Y, 70 - Y)[:, None]); m = m & (e > .8)
    c = np.zeros((384, 384, 3)); c[:] = a.mean((0, 1)); c[4:4 + h, :w] = a[:380]; k = np.zeros((384, 384)); k[4:4 + h, :w] = m[:380]; z = (192, 192); im = Image.fromarray((np.clip(c * 1.5, 0, 1) * 255).astype(np.uint8)).resize(z, Image.LANCZOS).convert("RGBA"); im.putalpha(Image.fromarray((k * 255).astype(np.uint8)).resize(z, Image.LANCZOS)); return im
def pair():
    """Большой снимок: двое со спины на краю перрона, рельсы уходят к свету. Нарисован, никто не настоящий."""
    q = np.random.default_rng(155); k = 4; w, h = BIG[2] * k, BIG[3] * k; b = 9 * k; y, x = np.mgrid[0:h, 0:w].astype(float); X, Y = (x - w * .60) / h, y / h; hor = .47
    sky = .50 + .34 * np.exp(-((X / .55) ** 2 + ((Y - hor) / .26) ** 2)); g = np.where(Y < hor, sky, .30 + .16 * np.exp(-(X / (.05 + (Y - hor) * 1.1)) ** 2) * np.clip(1.3 - (Y - hor) * 1.8, 0, 1))
    wood = hor - .05 - .13 * np.clip(np.abs(X) - .04, 0, .5) ** .8 - .012 * np.abs(np.sin(X * 61) + np.sin(X * 37 + 1)); g = np.where((Y > wood) & (Y < hor), .27 + .05 * np.exp(-(X / .25) ** 2), g)                # лес по сторонам просеки
    def ink(f, blur):
        im = Image.new("L", (w, h), 0); f(ImageDraw.Draw(im)); return np.asarray(im.filter(ImageFilter.GaussianBlur(blur))) / 255.
    vx, vy = w * .60, h * hor
    def rails(d): [d.polygon([(vx - 1, vy), (vx + 1, vy), (vx + (e + .022) * h, h), (vx + (e - .022) * h, h)], fill=255) for e in (.10, .52)]
    def ties(d):
        for i in range(1, 16): t = (i / 15) ** 2.1; yy = vy + t * (h - vy); d.rectangle((vx + .02 * h * t, yy, vx + .62 * h * t, yy + 1 + t * .022 * h), fill=255)
    g = g * (1 - .35 * ink(ties, k)); g = g + .22 * ink(rails, k * .6); g = np.where((Y > .80 + (x / w) * .05) & (x < w * .60), .40, g)                                                       # край перрона
    def folk(d):
        for cx, top, z, hat in ((.215, .235, 1.0, 1), (.425, .275, .95, 0)):
            c, u, hd = cx * w, h * z, top * h; E = lambda x0, y0, x1, y1: d.ellipse((c + x0 * u, hd + y0 * u, c + x1 * u, hd + y1 * u), fill=255)
            E(-.043, 0, .043, .108); d.rectangle((c - .020 * u, hd + .08 * u, c + .020 * u, hd + .15 * u), fill=255); hat and E(-.056, -.014, .056, .045)
            d.polygon([(c + a * u, hd + e * u) for a, e in ((-.035, .125), (-.105, .165), (-.122, .40), (-.108, .56), (.108, .56), (.122, .40), (.105, .165), (.035, .125))], fill=255)
            [d.rectangle((c + a * u, hd + .54 * u, c + (a + .055) * u, .90 * h), fill=255) for a in (-.070, .015)]
        d.line([(.215 * w + .095 * h, .50 * h), (.322 * w, .665 * h), (.425 * w - .092 * h, .52 * h)], fill=255, width=int(.036 * h))                        # держатся за руки
    F = ink(folk, .8 * k); g = g * (1 - F) + (.07 + .10 * np.clip(np.roll(F, 7 * k, 1) * -1 + 1, 0, 1)) * F; g = g + .035 * q.normal(0, 1, g.shape)
    st = np.clip(np.sin(x / w * 7 + 2) * np.sin(y / h * 5 + .6) + .1, 0, 1) * .22; g = g * (1 - st) + .72 * st; g *= 1 - .28 * np.clip(np.hypot((x / w - .5) * 1.5, y / h - .5) - .42, 0, 1)
    a = (.20 + .80 * g)[..., None] * np.array([.93, .80, .60]); edge = np.minimum(np.minimum(x, w - x), np.minimum(y, h - y)); a = np.where((edge < b)[..., None], np.array([.76, .69, .55]) * (1 + .03 * np.sin(x / 40 + y / 55))[..., None], a)
    cr = np.exp(-((x + y * .55 - w * .985) / (1.1 * k)) ** 2); a = a * (1 - .12 * cr[..., None]); al = np.where((x + y < 5 * k) | (w - x + h - y < 11 * k), 0, 1.)                                    # залом и сбитый угол
    im = Image.fromarray((np.clip(np.dstack([a, al]), 0, 1) * 255).astype(np.uint8)); c = im.convert("RGB").resize(BIG[2:], Image.LANCZOS).convert("RGBA"); c.putalpha(im.getchannel("A").resize(BIG[2:], Image.LANCZOS)); d = ImageDraw.Draw(c); d.ellipse((132, 3, 140, 11), fill=(52, 46, 42, 255)); d.ellipse((134, 4, 137, 7), fill=(150, 142, 130, 255)); return c
def spare(i):
    if i == 0:                                                                                              # след: светлое место без пыли, голый гвоздик и его тень
        o = Image.new("RGBA", (S, S), (120, 98, 70, 0)); d = ImageDraw.Draw(o); d.ellipse((60, 14, 70, 24), fill=(46, 36, 28, 255)); d.ellipse((58, 8, 68, 18), fill=(96, 88, 80, 255)); d.ellipse((60, 10, 63, 13), fill=(190, 182, 168, 255)); return o
    q = np.random.default_rng(5); a = np.ones((S, S, 4)) * np.array([.70, .63, .48, 1]); a[..., :3] *= (1 + q.normal(0, .02, (S, S, 1))); a[14::11, 8:120, :3] *= np.array([.80, .84, .92]); a[:, 63:65, :3] *= .86; a[:2] *= .8; return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
def atlas():
    A = Image.new("RGBA", (W, H)); T = [half(*k) for k in KINDS] + [photo(i) for i in range(6)] + [spare(0), spare(1)]
    for i, t in enumerate(T): A.paste(t, (i % 6 * S, i // 6 * S))
    A.paste(pair(), BIG[:2])
    for k, b in BACKS.items(): A.paste(back(k), b[:2])
    os.makedirs(OUT, exist_ok=True); A.save(OUT + "ticket_wall-paper.png"); return A
class Paper:
    """Бумажки: по две полосы, верх приколот, низ отстаёт."""
    def __init__(s): s.P, s.N, s.F, s.UV, s.K = [], [], [], [], []
    def put(s, tile, c, w, h, a=0., curl=.0, order=0., u=(0., 1.), M=None):
        x0, y0, tw, th = BIG if tile == "big" else (tile % 6 * S, tile // 6 * S, S, S); k = len(s.P); ca, sa = math.cos(a), math.sin(a); M = np.eye(3) if M is None else M; n0 = M @ np.array([0, 0, 1.]); up = M @ np.array([0, 1., 0])
        for j, (v, z) in enumerate(((0, .0), (.5, curl * .25), (1, curl))):
            for e in (0, 1): x, y = (u[0] + (u[1] - u[0]) * e - .5) * w, (.5 - v) * h; s.P.append(np.asarray(c, float) + M @ np.array([x * ca - y * sa, x * sa + y * ca, z * (1.25 if e else .8)])); n = n0 + up * curl / h * (j * .9); s.N.append(n / np.linalg.norm(n)); s.UV.append(((x0 + 1 + (tw - 2) * (u[0] + (u[1] - u[0]) * e)) / W, 1 - (y0 + 1 + (th - 2) * v) / H)); s.K.append((order, 0))
        s.F += [(k, k + 2, k + 3, k + 1), (k + 2, k + 4, k + 5, k + 3)]
    def flat(s, box, c, w, h, a, M, z, nx=8, ny=7):
        """Лист сеткой: z(u, v) — насколько он отстал от стола."""
        k = len(s.P); ca, sa = math.cos(a), math.sin(a); f = lambda u, v: np.array([(u - .5) * w * ca - (.5 - v) * h * sa, (u - .5) * w * sa + (.5 - v) * h * ca, z(u, v)]); d = 1e-3
        for j in range(ny + 1):
            for i in range(nx + 1): u, v = i / nx, j / ny; n = np.cross(f(u + d, v) - f(u - d, v), f(u, v - d) - f(u, v + d)); s.P.append(np.asarray(c, float) + M @ f(u, v)); s.N.append(M @ (n / np.linalg.norm(n))); s.UV.append(((box[0] + 1 + (box[2] - 2) * u) / W, 1 - (box[1] + 1 + (box[3] - 2) * v) / H)); s.K.append((0, 0))
        s.F += [(q, q + nx + 1, q + nx + 2, q + 1) for j in range(ny) for i in range(nx) for q in [k + j * (nx + 1) + i]]
    def build(s, name, parent=None):
        P, N = np.array(s.P), np.array(s.N); me = bpy.data.meshes.new(name); me.from_pydata(np.c_[P[:, 0], -P[:, 2], P[:, 1]].tolist(), [], s.F); li = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", li); [me.uv_layers.new(name=n).data.foreach_set("uv", np.array(v, np.float32)[li].ravel()) for n, v in (("UV0", s.UV), ("UV1", s.K))]; me.normals_split_custom_set_from_vertices(np.c_[N[:, 0], -N[:, 2], N[:, 1]].tolist()); me.materials.append(bpy.data.materials.get("glass") or bpy.data.materials.new("glass")); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.parent = parent; print(name, len(s.F) * 2, "тр."); return o
E_ = 128 / Q / 1000                                                                                       # плитка целиком, м
def cell(c, r): return np.array([X0 + c * DX, Y0 + r * DY, BACK + .004])
def half_at(P, tile, c, order=0., a=None, d=None, curl=None):
    """Половинка на своём месте билета 124×70: левая прижата к левому краю, правая к правому, поэтому пара сходится сама."""
    left = KINDS[tile][1] == "ticket_left"; off = (-.062 + .0355) if left else (-.062 + .053 + .0355); q = np.array([off, 0, 0]) if d is None else np.array([off + d[0], d[1], 0]); P.put(tile, c + q, E_, E_, a if a is not None else R.normal(0, .035), R.uniform(.003, .016) if curl is None else curl, order)
def empty(name): o = bpy.data.objects.new(name, None); bpy.context.scene.collection.objects.link(o); return o
def export(name, info):
    raw = f"{scans.TMP}/{name}-raw.glb"; bpy.ops.object.select_all(action="SELECT"); bpy.ops.export_scene.gltf(filepath=raw, use_selection=True, export_format="GLB", export_yup=True, export_apply=True, export_animations=False, export_materials="EXPORT", export_lights=False)
    r = subprocess.run([scans.KIT + "/gltfpack", "-i", raw, "-o", OUT + name + ".glb", "-kn", "-km", "-ke", "-kv", "-cc", "-vp", "16", "-vtf", "-vn", "8"], capture_output=True, text=True); print(r.stderr[-300:]); cut = {"map": "props/ticket_wall-paper", "rough": .92, "color": 0xc8e6ff}                                             # холодная: под жёлтой лампой комнаты тёплая бумага выходит кирпичной
    json.dump({"id": name, "layers": "train", "tris": {o.name: len(o.data.polygons) * 2 for o in bpy.data.objects if o.type == "MESH"}, "lights": [], "mv": {}, "cut": {"glass.tw": cut}, **info}, open(OUT + name + ".json", "w"), ensure_ascii=False, indent=1); print("готово", name, os.path.getsize(OUT + name + ".glb"))
def wall():
    bl.reset(); A = Paper(); own = []
    for r in range(5, 13):                                                                                  # места игроков: на уровне глаз, поближе к пустой ячейке
        for c in range(16, 37): (c, r) in (PAIR, (PAIR[0] + 1, PAIR[1])) or own.append((c, r))
    R.shuffle(own); own = sorted(map(tuple, own[:40]), key=lambda q: abs(q[0] - 21) * .5 + abs(q[1] - 9) + R.uniform(0, 5)); busy = set(own) | {PAIR, (PAIR[0] + 1, PAIR[1]), EMPTY}; near = {(EMPTY[0] + i, EMPTY[1] + j) for i in (-1, 0, 1) for j in (-1, 0, 1)}
    for r in range(ROWS):
        for c in range(COLS):
            if (c, r) in busy or ((c, r) not in near and R.random() > .66): continue                                        # вокруг пустой ячейки соседи все на месте
            half_at(A, int(R.integers(4, 16)), cell(c, r), d=R.normal(0, .0022, 2))
    A.put(22, cell(*EMPTY), E_, E_, 0, 0)
    ph = [(z, y) for z, y in ((.72, .80), (1.02, .28), (1.30, .86), (.70, .24), (2.05, .82), (2.42, .55), (2.10, .22), (2.52, .92), (2.50, .16))]      # доска у стола: по краям, середина свободна
    for i, (z, y) in enumerate(ph): A.put(16 + i % 6, np.array([z + 4.5, y + .95, -5.456 + .006]), .128, .128, R.normal(0, .06), R.uniform(.004, .014))
    for i, (c, r) in enumerate(((3, 12), (9, 7), (14, 11), (40, 11), (6, 4), (26, 13))): A.put(16 + i, cell(c, r) + [R.normal(0, .01), -.002, .010], .088, .088, R.normal(0, .08), .010)            # мелкие снимки прямо среди билетов
    A.build("glass.tw_1"); L = Paper()
    for i, (c, r) in enumerate(own): half_at(L, 4 + (i * 5) % 12, cell(c, r), (i + .5) / 40, d=R.normal(0, .0022, 2))
    L.build("glass.tw_2", empty("lvl.02")); a, b = cell(*PAIR), cell(PAIR[0] + 1, PAIR[1]); V = Paper(); half_at(V, 0, a, a=.03, d=(-.001, 0), curl=.008); half_at(V, 1, b, a=-.04, d=(.001, 0), curl=.010); V.build("glass.tw_3", empty("whole")); G = Paper(); half_at(G, 0, a, a=0, d=(0, 0), curl=.003); half_at(G, 1, a + [0, 0, .0004], a=0, d=(0, 0), curl=.003); G.build("glass.tw_4", empty("broken")); export("ticket_wall", {"fill": {"glass.tw_2": 40}})
def place():
    bl.reset(); P = Paper(); P.put("big", np.array([.16, 1.56, -.450]), .272, .192, -.022, .011); P.build("glass.tw_1"); export("place5", {})
def edges():
    """Лист на пульте: (d 10,6; s 160,1), верх пульта 0,78. Читают, стоя лицом по ходу: верх листа к +s."""
    bl.reset(); P = Paper(); M = np.array([[-1., 0, 0], [0, 0, 1], [0, 1, 0]]); c = np.array([0, .782, .70]); M = np.c_[M[:, 0], M[:, 1], np.cross(M[:, 0], M[:, 1])]; P.put(23, c, .38, .25, .05, 0, M=M)
    for t, g in ((2, -.010), (3, .010)):
        left = t == 2; off = (-.062 + .0355) if left else (-.062 + .0885); P.put(t, c + M @ np.array([off * 1.5 + g, .004, .0012]), E_ * 1.5, E_ * 1.5, 0, .0015, M=M)                # в полтора раза крупнее билета: край читают с 1,5 м
    P.build("glass.tw_1"); export("edges5", {})
def table():
    """Пара на столике вагона, сложена край к краю, оборотом вверх. Ноль — на столешнице посреди билета, верх билета к −x (читают из прохода)."""
    bl.reset(); P = Paper(); M = np.array([[0, -1., 0], [0, 0, 1], [-1, 0, 0]]); g = 1.2; e = TW * g / 1000
    for side, sg, a in (("ticket_left", 1, .022), ("ticket_right", -1, -.030)):      # на обороте левая лежит справа
        P.flat(BACKS[side], M @ np.array([sg * (.0265 * g + .0018), .0012 * sg, 0]), e, e, a, M, lambda u, v, sg=sg: .0007 + .0042 * max(0, (u if sg > 0 else 1 - u) - .45) ** 2 * (1.6 - v) * 2 + .0011 * math.sin(v * 5 + sg) ** 2)
    P.build("glass.tw_1"); export("table5", {})
if __name__ == "__main__":
    atlas(); K, env = scans.ktx(); subprocess.run([K, "create", "--format", "R8G8B8A8_SRGB", "--generate-mipmap", "--encode", "basis-lz", "--clevel", "3", "--qlevel", "230", OUT + "ticket_wall-paper.png", OUT + "ticket_wall-paper.ktx2"], env=env, check=True); print("ktx2", os.path.getsize(OUT + "ticket_wall-paper.ktx2")); wall(); edges(); place(); table()
