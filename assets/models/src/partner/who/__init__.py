"""Описания людей: who/<ключ>.py, в каждом один словарь WHO. load(ключ) дополняет его тем, что общее для пола.
    sex, age (0 — 25 лет, 1 — глубокая старость), height, weight, muscle, skin (папка в mh/skins), units (мимика), face (цели MakeHuman)
    posture  {spine|chest|neck|head: градусы (вперёд, вбок, наклон)}: запекается в позу покоя, клипы у всех общие
    look     цвета sRGB: knit, pack, denim, boot, line, eye, hair; cloth — цвет куртки sRGB
    parts    {jacket, hood, hat, jeans, boots, pack: "модуль:функция" или None}; функция f(ключ) пишет cloth.save(ключ, часть, …)
    extra    [dict(name, make, mat, tris, dens, weights, ao)] — своё сверх этого: шарф, сумка, провод; ao (0..1, необязательно) — не темнее этого затенение слоя, который виден только в движении
    paint    {часть: "модуль:функция"}: f(p0, s, along, k, edge, cav, h) -> цвет sRGB, шероховатость, рельеф в мм
    hair     "модуль:функция" f(h) -> v, f, uv 0..1, n, t или веса; picture f(size, цвет) -> цвет, альфа
    cut      (выше глаз, наклон) линия шапки, None — голова целая, "модуль:функция" f(h, p) -> больше нуля спрятано
    shaft    высота голенища (выше .24 — сапоги); legs {loose…: wide свобода у голени, low низ штанин, tuck заправлены, grow, bend, style для wear.trousers}
    hide     (части, которых не видно под своим: "hand_r" под рукавицей)
    scalp    «модуль:функция» f(p, c, h) -> c, необязательно: докрасить кожу головы после tan (p — точки, c — цвет sRGB)
    tan      множитель кожи sRGB (лицо; кисти ещё на десятую темнее): под фонарём голая кожа белела
    brow, lines (морщины 0..1), beard (щетина), tris {часть: треугольники}, jacket {настройки кроя, см. cloth.jacket}
Файлы: прежние m и f — partner-<ключ>, остальные — who-<ключ>."""
import importlib
PARTS = dict(jacket="cloth:jacket", hood="cloth:hood", hat="things:beanie", jeans="cloth:jeans", boots="things:boots", pack="things:pack")
SEX = dict(
    male=dict(cut=(.043, .36), brow=("eyebrows/eyebrow008", (.16, .105, .07), .85), beard=dict(k=1., grey=0.), waist=.172, loose=.010, packw=1.,
        tris=dict(head=2700, hand=640, jacket=2600, hood=520, jeans=1180, boots=840, hat=636, pack=980)),
    female=dict(cut=(.050, .33), brow=("eyebrows/eyebrow004", (.20, .13, .085), .88), beard=None, waist=.165, loose=.006, packw=.97,
        tris=dict(head=2550, hand=640, jacket=2450, hood=520, jeans=1080, boots=800, hat=636, pack=940)))
def load(key):
    o = importlib.import_module("partner.who." + key).WHO; b = SEX[o["sex"]]; r = {"age": 0., "lines": 0., "posture": {}, "extra": [], "hide": (), "shaft": .172, "hairlen": 1., "tan": (.88, .82, .76), "legs": {}, "paint": {}, "jacket": {}, "legacy": False, "cloth": None, "hair": "hair:cards", "picture": "hair:picture", **b, **o}
    r["parts"] = {**PARTS, **o.get("parts", {})}; r["tris"] = {**b["tris"], **o.get("tris", {})}; r["key"] = key; r["male"] = o["sex"] == "male"; return r
def pick(name):
    """"модуль:функция" из папки partner."""
    m, f = name.split(":"); return getattr(importlib.import_module("partner." + m), f)
def file(key): return f"partner-{key}" if load(key)["legacy"] else f"who-{key}"
