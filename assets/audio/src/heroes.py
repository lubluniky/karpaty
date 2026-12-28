"""Шестеро попутчиков: вещи, окно ответа, пятнадцать связок, экран выбора. Когда что звучит — client/src/audio/heroes.ts.
Всё сухое: вагон, лес и тоннель добавляет движок. Ничего важного ниже 150 Гц: у телефона этого низа нет, поэтому у каждого удара есть середина."""
import dsp
from cc0 import clean, hits, rec, span
from dsp import *
from foley import H, mix, modal, pitch, thud
from reg import sound as _sound

LATCH, KNOCK, CLOTH = [370732, 426783, 234735], [349301, 413270, 336392], [381656]


def sound(id, n=1, group='hero', lufs=-24., **k):
    return _sound(id, n, group=group, lufs=lufs, rate=24000, least=24000, **k)


def cloth(i, sec=.55):
    return H(i % 6, 'cloth', CLOTH, 6, .55, gap=.35, a=2, b=25, rise=6)[:S(sec)]


def latch(i):
    """Защёлка без гула комнаты, в которой её писали."""
    return unit(hp(H(i % 3, 'latch', LATCH, 3, .3).copy(), 200, 4))


def knock(i, sec=.3):
    return H(i % 5, 'knock', KNOCK, 5, .4, gap=.12)[:S(sec)]


def ping(r, f, t, a=None, spread=.3):
    a = a or [1 / (1 + .5 * k) for k in range(len(f))]
    return unit(modal(r, f, t, a, spread))


def air(sec, r, curve_, pts):
    """Струя: шум своей окраски и своя огибающая."""
    n = S(sec)
    return unit(noise(n, r, curve_)) * env(n, pts)


STEAM = [(150, -34), (400, -14), (1200, -7), (3500, 0), (8000, -5), (15000, -24)]
MOUTH = [(120, -30), (300, -8), (600, 0), (1200, -5), (2600, -13), (5000, -24), (9000, -40)]


# ——— 1. Латунная грелка ———
def lid(r, i, k=1.):
    """Крышка на петле: щелчок замка и тонкая латунь."""
    b = ping(r, [870 * k, 1430 * k, 2310 * k, 3620 * k, 5400 * k], [.34, .28, .2, .12, .07], [.8, 1, .7, .4, .2])
    return mix((0, latch(i) * .4), (0, b * .8), (.045, ping(r, [1430 * k, 2310 * k, 3620 * k], [.12, .1, .06]) * .4))


@sound('warmer', 3, group='h1', lufs=-22, ref=3.5)
def _(r, i):
    """Откинули крышку: латунь, короткое шипение, жар дышит углями."""
    k = [1, .94, 1.07][i]
    h = air(1.35, r, STEAM, [(0, 0), (.05, 1), (.2, .55), (.5, .3), (1.35, 0)])
    n = S(1.35)
    glow = air(1.35, r, MOUTH, [(0, 0), (.12, .8), (.5, .5), (1.35, 0)])
    c = unit(crackle(n, r, env(n, [(0, 4), (.1, 40), (.6, 14), (1.35, 3)]))) * env(n, [(0, 0), (.1, 1), (1.35, .3)])
    return mix((0, lid(r, i, k)), (.05, h * .5), (.06, glow * .3), (.08, c * .22))


# ——— 2. Манок из груши ———
def whistle(r, pts, sec, breath=.3, amp=None, vib=.006):
    """Деревянный свисток: почти чистый тон, вторая гармоника и воздух вокруг него."""
    n = S(sec)
    f = curve(n, pts) * (1 + vib * lfo(n, r, 7, 3))
    a = env(n, amp or [(0, 0), (.035, 1), (sec * .7, .8), (sec, 0)])
    p = TAU * np.cumsum(f) / SR
    t = np.sin(p) + .16 * np.sin(2 * p + .6) + .07 * np.sin(3 * p)
    w = svf(r.standard_normal(n), f, 9, 'bp')
    w2 = lp(hp(r.standard_normal(n), 1800), 7000)
    return (t * .7 + unit(w) * breath * 1.6 + unit(w2) * breath * .3) * a


TUNES = [((0, 1010), (.16, 1460), (.3, 1420)), ((0, 960), (.18, 1380), (.32, 1350)), ((0, 1070), (.14, 1530), (.3, 1480))]
FALL = [((0, 1440), (.12, 1490), (.62, 1130)), ((0, 1370), (.14, 1410), (.66, 1060)), ((0, 1500), (.1, 1550), (.56, 1210))]


def tune(r, i, breath=.3):
    """Два слога: вверх и длинный вниз. Так не свистит ни птица, ни ветер."""
    return mix((0, whistle(r, TUNES[i], .3, breath)), (.36, whistle(r, FALL[i], [.62, .66, .56][i], breath, [(0, 0), (.04, 1), (.3, .8), (.56, 0), (.7, 0)])))


@sound('call', 3, group='h2', lufs=-20, ref=8)
def _(r, i):
    return tune(r, i)


@sound('call.far', 3, group='pair', lufs=-26, ref=16)
def _(r, i):
    """Тот же манок отвечает из леса: верх остался в ветвях, слоги размыты."""
    x = lp(pitch(tune(r, i, .12), [.985, .97, .99][i]), 2200)
    return lp(room(unit(x), 'forest', 1.1, tail=1.3, dry=.35), 3000)


# ——— 3. Белый бинт ———
def rip(r, sec, a=2600, b=5200):
    """Рвётся ткань: нитки лопаются всё чаще и всё выше."""
    n = S(sec)
    e = env(n, [(0, .2), (sec * .15, 1), (sec * .8, .9), (sec, 0)])
    t = poisson(r, env(n, [(0, 300), (sec, 1500)]), n)
    fc = np.interp(t, [0, sec], [a, b])
    o = rings(np.zeros(n), t, fc * np.exp(r.normal(0, .45, len(t))), logu(r, .0003, .0018, len(t)), np.exp(r.normal(0, .7, len(t))), r)
    w = bp(r.standard_normal(n), 900, 6000) * (.5 + .5 * lfo(n, r, 60, 15))
    return (unit(o) + unit(w) * .35) * e


@sound('gauze', 3, group='h3', lufs=-23, ref=3.5)
def _(r, i):
    """Рванула край, обернула, затянула: последняя ткань скрипит от натяга."""
    q = [.34, .28, .4][i]
    n = S(.3)
    pull = unit(resonate(stick_slip(n, r, env(n, [(0, 60), (.3, 190)])), [620, 1180, 2100], [.02, .015, .01], [1, .7, .4])) * env(n, [(0, 0), (.08, 1), (.24, .8), (.3, 0)])
    return mix((0, rip(r, q)), (q - .04, unit(cloth(i)) * .5), (q + .2, unit(cloth(i + 4)) * .4), (q + .42, unit(cloth(i + 2, .4)) * .6), (q + .62, pull * .32), (q + .86, thud(r, 210, .06) * .3))


# ——— 4. Динамо ———
def ratchet(r, sec, pts, tone=1.):
    """Рычаг динамо: зубья трещат с частотой pts, якорь подпевает им."""
    n = S(sec)
    v = curve(n, pts)
    c = np.cumsum(v) / SR
    t = np.interp(np.arange(1, int(c[-1])), c, np.arange(n)) / SR
    t = t + r.normal(0, .0012, len(t))
    a = np.exp(r.normal(0, .18, len(t))) * np.where(np.arange(len(t)) % 6 == 0, 1.5, 1)
    o = np.zeros(n)
    for f, d, g in ((640, .006, .8), (1750, .004, 1), (3100, .0025, .7), (5200, .0012, .4)):
        rings(o, np.maximum(t, 0), f * np.exp(r.normal(0, .03, len(t))), d, a * g, r)
    p = TAU * np.cumsum(v * 9) / SR
    hum = (np.sin(p) + .5 * np.sin(2 * p) + .3 * np.sin(3 * p)) * np.clip(v / 45, 0, 1) ** 1.5
    whir = svf(r.standard_normal(n), np.clip(v * 42, 200, 3500), 3, 'bp')
    return unit(o) + (hum * .16 + unit(whir) * np.clip(v / 45, 0, 1) * .14) * tone


@sound('dynamo', 2, group='h4', lufs=-23, ref=3.5)
def _(r, i):
    """Три сильных нажатия, ход набран, дальше маховик сходит на нет."""
    p = [[(0, 9), (.35, 24), (.5, 20), (.85, 36), (1, 32), (1.4, 47), (2.6, 42), (4.6, 7)], [(0, 8), (.4, 26), (.55, 21), (1, 40), (1.15, 35), (1.6, 45), (2.9, 38), (4.8, 6)]][i]
    x = ratchet(r, p[-1][0], p)
    n = len(x)
    x *= env(n, [(0, .8), (1.2, 1), (2.8, .8), (n / SR, 0)])
    return mix((0, x), *[(t, latch(i + k) * .4) for k, t in enumerate((0, [.5, .55][i], [1, 1.15][i]))])


# ——— 5. Вагонный ключ ———
def bolt(r, i):
    """Засов вошёл в гнездо: железо в дереве."""
    return mix((0, latch(i) * .7), (0, thud(r, 170, .13) * .55), (.002, ping(r, [265, 430, 710, 1180, 1960], [.2, .16, .12, .08, .05], [1, .9, .7, .5, .3]) * .45), (.001, lp(knock(i, .2), 2500) * .5))


@sound('key.turn', 2, group='h5', lufs=-25, ref=3)
def _(r, i):
    """Трёхгранник вошёл и провернулся: скрип, два щелчка."""
    n = S(.24)
    s = unit(resonate(stick_slip(n, r, env(n, [(0, 90), (.24, 230)])), [980, 1720, 3050], [.03, .02, .015], [1, .8, .5])) * env(n, [(0, 0), (.05, 1), (.2, .7), (.24, 0)])
    return mix((0, ping(r, [1650, 2900, 4300], [.09, .07, .04]) * .6), (.07, s * .3), (.16, latch(i) * .5), (.31, latch(i + 1) * .9), (.31, ping(r, [520, 1240, 2180], [.12, .1, .06]) * .4))


@sound('key.bolt', 4, group='h5', lufs=-22, ref=4)
def _(r, i):
    return bolt(r, i)


@sound('key.ring', 3, group='pair', lufs=-21, ref=5, tail=.003)
def _(r, i):
    """Ключом о кольцо: звонко, с биением, связка договаривает."""
    k = [1, .95, 1.04][i]
    f = [1860, 1873, 3140, 4470, 4495, 6050]
    o = [(0, ping(r, [q * k for q in f], [1.1, 1.0, .7, .5, .45, .25], [1, .7, .7, .45, .3, .2], .05)), (0, latch(i) * .3)]
    for t in np.cumsum(r.uniform(.05, .13, 4)):
        o.append((.1 + t, ping(r, list(np.array([2700, 4100, 5900]) * r.uniform(.9, 1.15)), [.1, .08, .05]) * r.uniform(.08, .22)))
    return mix(*o)


# ——— 6. Секундомер ———
def tick(r, k=1., g=1.):
    return ping(r, [2150 * k, 3480 * k, 5250 * k], [.035, .026, .014], [1, .8, .5], .1) * g


def beat(r, g=1.):
    """Стык колёс, каким его слышат полом: та-дам, в середине, а не в низу."""
    x = lambda a: mix((0, thud(r, 150, .1) * .7), (0, thud(r, 290, .06) * .5), (0, lp(knock(int(r.integers(5)), .12), 1400) * .4)) * a
    return mix((0, x(1)), (.15, x(.75))) * g


@sound('watch', 3, group='h6', lufs=-24, ref=3)
def _(r, i):
    """Головка щёлкнула, стрелка пошла и поймала такт колёс."""
    c = H(i, 'click', [366897], 4, .12, gap=.1)
    o = [(0, c), (0, ping(r, [1900, 3300, 5100], [.07, .05, .03]) * .5)]
    o += [(.2 + k * .2, tick(r, 1 if k % 2 else .93, .42 if k % 2 else .55)) for k in range(9)]
    o += [(.4, beat(r, .5)), (1.2, beat(r, .6))]
    return mix(*o)


# ——— вещь зовёт: окно ответа и луч на экране выбора ———
def hum(who, sec=2.4, lufs=-36):
    def d(fn):
        def g(r, i):
            q = Ring(sec)
            fn(r, q)
            return q.x
        return sound(f'hum.{who}', group='hero', lufs=lufs, loop=True, ref=2)(g)
    return d


@hum('warmer')
def _(r, q):
    """Крышка подрагивает, под ней потрескивает."""
    for t in (.1, .19, .27, 1.35, 1.43):
        q.add(ping(r, [1430, 2310, 3620], [.1, .08, .05]), t, r.uniform(.25, .5))
    q.add(unit(crackle(S(2.2), r, 9.)), .1, .5)
    q.add(air(1.1, r, STEAM, [(0, 0), (.4, 1), (1.1, 0)]), .3, .12)


@hum('call')
def _(r, q):
    """Воздух сам находит щель: свист, который не решился."""
    q.add(whistle(r, ((0, 1080), (.5, 1190), (.9, 1120)), .9, .9, [(0, 0), (.4, .5), (.9, 0)]), .1, .8)
    q.add(whistle(r, ((0, 1130), (.6, 1040)), .7, 1.1, [(0, 0), (.3, .35), (.7, 0)]), 1.35, .7)


@hum('gauze', lufs=-41)
def _(r, q):
    for t, k in ((.05, 0), (.8, 3), (1.6, 1)):
        q.add(hp(unit(cloth(k)), 400), t, r.uniform(.6, 1))
    q.add(rip(r, .12, 2200, 3000), 1.25, .25)


@hum('dynamo', lufs=-39)
def _(r, q):
    for t in (.1, 1.2):
        q.add(ratchet(r, .55, [(0, 14), (.55, 6)]), t, .8)


@hum('key')
def _(r, q):
    for t in (.1, .22, .31, .5, 1.3, 1.38, 1.55):
        q.add(ping(r, list(np.array([1980, 2700, 4100, 5900]) * r.uniform(.93, 1.08)), [.3, .22, .14, .08]), t, r.uniform(.25, .8))


@hum('watch', lufs=-34)
def _(r, q):
    for k in range(12):
        q.add(tick(r, 1 if k % 2 else .93), .05 + k * .2, 1 if k % 2 else .75)


@sound('buckle', 2, lufs=-33, ref=1.5, fix=1)
def _(r, i):
    """Рука отпустила ремешок: пряжка звякнула и легла."""
    return mix((0, ping(r, [2450, 3700, 5600], [.16, .11, .06], None, .15)), (.07 + .015 * i, ping(r, [2300, 3500], [.09, .06]) * .4), (.02, unit(cloth(i + 3, .3)) * .18))


# ——— защита сработала ———
@sound('held.gauze', 2, lufs=-22, ref=3.5)
def _(r, i):
    """Удар пришёлся в тугую ткань: глухо, и бинт спружинил."""
    n = S(.22)
    tw = np.sin(TAU * np.cumsum(curve(n, [(0, 420), (.22, 260)])) / SR) * hit(n, 0, .05, .002)
    return mix((0, hp(lp(H(i, 'body', [332661, 405705, 346692], 4, .3), 1800), 130)), (0, thud(r, 230, .1) * .6), (.004, tw * .4), (.05, unit(cloth(i + 1, .4)) * .45))


@sound('held.window', 2, lufs=-20, ref=5)
def _(r, i):
    """Стекло дрожит в раме, засов держит."""
    o = [(0, lp(knock(i), 2800)), (0, ping(r, [540, 1130, 1810, 2740, 3920], [.14, .12, .09, .07, .04]) * .5)]
    t, g = .05, .5
    while g > .05:
        o.append((t, ping(r, [1130 * r.uniform(.97, 1.03), 1810, 2740], [.05, .04, .03]) * g))
        t += r.uniform(.034, .05)
        g *= .8
    return mix(*o, (.42, bolt(r, i) * .5))


@sound('held.dodge', 3, lufs=-22, ref=3.5)
def _(r, i):
    """Щелчок, чужая рука прошла мимо и стукнула о дерево."""
    w = span([420670, 395368, 389590][i], 0, [.36, .33, .27][i], .02, .08)
    return mix((0, tick(r, .8) * .7), (.03, unit(w) * .6), (.27, lp(knock(i), 3200)), (.27, thud(r, 190, .1) * .5), (.5, tick(r, .8) * .35))


def heart(r, g=1.):
    b = lambda f, a: mix((0, thud(r, f, .2) * .75), (0, thud(r, f * 3.1, .12)), (.004, lp(knock(int(r.integers(5)), .09), 700) * .45)) * a
    return mix((0, b(60, 1)), (.27, b(70, .65))) * g


@sound('held.pulse', 1, lufs=-20, ref=3)
def _(r, i):
    """Сердце сбилось, пропустило удар и пошло снова. Вдох."""
    return mix((0, heart(r, .8)), (1.05, heart(r, 1.1)), (1.2, unit(span(240362, .02, 1.05, .01, .2)) * .55), (1.75, heart(r, .8)))


# ——— ответ мира на связку ———
@sound('pair.trail', 2, group='pair', lufs=-21, ref=7)
def _(r, i):
    """Грелка свистит голосом манка: тот же напев, но паром, с сипом."""
    w = mix((0, whistle(r, TUNES[i], .3, .8, vib=.014)), (.36, whistle(r, ((0, 1440), (.3, 1620), (1.1, 1980)), 1.1, .9, [(0, 0), (.08, .8), (.8, 1), (1.1, 0)], .018)))
    return mix((0, tape(unit(w), 1.8, 7000)), (.1, air(1.4, r, STEAM, [(0, 0), (.6, .7), (1.2, 1), (1.4, 0)]) * .35))


def exhale(r, sec, k=1., soft=1.):
    n = S(sec)
    x = sum(a * svf(r.standard_normal(n), f * k * env(n, [(0, 1.08), (sec, .92)]), 3.5) for f, a in ((520, 1), (1150, .6), (2500, .22 * soft)))
    return unit(x) * env(n, [(0, 0), (sec * .18, 1), (sec * .5, .6), (sec, 0)])


@sound('pair.compress', 2, group='pair', lufs=-25, ref=3)
def _(r, i):
    """Тёплый выдох и пар от ткани."""
    return mix((0, exhale(r, 1.3, [.9, 1.12][i])), (.12, air(1.5, r, [(300, -30), (900, -12), (2500, -3), (5000, 0), (11000, -14)], [(0, 0), (.4, 1), (1.5, 0)]) * .28), (.05, unit(cloth(i)) * .2))


@sound('pair.flash', 2, group='pair', lufs=-22, ref=4, tail=.003)
def _(r, i):
    """Медь вспыхнула на стекле: свет набежал и звякнул."""
    n = S(.32)
    k = [1, .94][i]
    up = unit(sum(np.sin(TAU * f * k * T(n)) for f in (1320, 1985, 2640))) * env(n, [(0, 0), (.32, 1)], 2.2)
    return mix((0, up * .35), (0, air(.32, r, STEAM, [(0, 0), (.3, 1), (.32, 0)]) * .25), (.31, ping(r, [1320 * k, 1985 * k, 2650 * k, 3970 * k, 5300 * k], [.9, .7, .5, .35, .2], None, .1)), (.31, thud(r, 240, .08) * .4))


@sound('pair.steam', 2, group='pair', lufs=-20, ref=6)
def _(r, i):
    """Пар бьёт из-под борта, поручни грохочут."""
    s = air(1.5, r, [(120, -22), (260, -6), (700, -2), (2200, 0), (6000, -6), (14000, -26)], [(0, 0), (.06, 1), (.5, .7), (1.5, 0)])
    o = [(0, s)]
    for k, t in enumerate(np.cumsum(r.uniform(.07, .16, 6))):
        o.append((t, ping(r, list(np.array([230, 415, 690, 1240, 2060]) * r.uniform(.92, 1.1)), [.25, .2, .15, .1, .06]) * r.uniform(.25, .6)))
    return mix(*o)


@sound('pair.breath', 2, group='pair', lufs=-23, flat=1)
def _(r, i):
    """5: ровно дышится. Широкий медленный выдох, под ним колёса, ни одного тона."""
    return mix((0, exhale(r, 1.25, .95)), (1.5, exhale(r, .8, 1.35, 1.6) * .5), (0, beat(r, .38)), (1.4, beat(r, .38)))


@sound('pair.echo', 2, group='pair', lufs=-22, ref=6)
def _(r, i):
    """Свист, и ткань перехватывает его на полуслове."""
    w = whistle(r, TUNES[i], .3, .3, [(0, 0), (.04, 1), (.24, .9), (.27, 0), (.3, 0)])
    return mix((0, w), (.2, rip(r, .26) * .8), (.5, unit(cloth(i + 1, .4)) * .35))


@sound('pair.clearing', 2, group='pair', lufs=-22, ref=6, tail=.003)
def _(r, i):
    """Свист оборвался щелчком: луч нашёл. Дальше только тонкий звон."""
    w = whistle(r, FALL[i], .5, .3, [(0, 0), (.04, 1), (.36, .9), (.375, 0), (.5, 0)])
    return mix((0, w), (.37, H(i, 'click', [366897], 4, .12, gap=.1)), (.37, ping(r, [2380, 3570, 4760], [.7, .5, .3], [1, .5, .3], .05) * .28))


@sound('pair.line', 2, group='pair', lufs=-22, ref=7)
def _(r, i):
    """Шарканье четверых обрывается по одному."""
    o = []
    for k in range(4):
        t, end, g = r.uniform(0, .25), .55 + k * .5, r.uniform(.7, 1)
        while t < end:
            x = pitch(H(int(r.integers(10)), 'gravel', [394856, 394859, 267499, 419931], 10, .5, gap=.22, body=.09), r.uniform(.85, 1.05))
            o.append((t, lp(x, 5500) * g))
            t += r.uniform(.27, .36)
        o.append((end + .05, lp(H(int(r.integers(10)), 'gravel', [394856, 394859, 267499, 419931], 10, .5, gap=.22, body=.09), 2500) * g * .8))
    return mix(*o)


@sound('pair.rhythm', 1, group='pair', lufs=-20, flat=1)
def _(r, i):
    """9: работаем в такт. Сухие щелчки четыре раза в секунду, на сильную долю — короткий свист."""
    o = [(k * .25, tick(r, .85 if k % 4 == 0 else 1, 1 if k % 4 == 0 else .9)) for k in range(8)]
    for t, f in ((0, 1460), (1., 1460)):
        o.append((t, whistle(r, ((0, f * .94), (.05, f), (.16, f * .99)), .17, .2, [(0, 0), (.015, 1), (.1, .8), (.17, 0)]) * .8))
    return mix(*o)


@sound('pair.lamp', 2, group='pair', lufs=-26, ref=3.5)
def _(r, i):
    """Лампа над перевязкой: накал поёт, ткань разгладили."""
    n = S(1.7)
    p = TAU * np.cumsum(curve(n, [(0, 270), (.5, 300), (1.7, 300)])) / SR
    h = sum(np.sin(k * p) / k ** .8 for k in (1, 2, 3, 5)) * (1 + .15 * lfo(n, r, 8, 2)) * env(n, [(0, 0), (.6, 1), (1.1, .8), (1.7, 0)])
    return mix((0, unit(h) * .5), (0, ping(r, [3100, 4650], [.4, .25]) * .16), (.1, unit(cloth(i + 2)) * .5), (.75, unit(cloth(i + 4, .4)) * .35))


@sound('pair.ward', 2, group='pair', lufs=-23, flat=1)
def _(r, i):
    """Ключ продели в петлю бинта и затянули."""
    o = [(0, unit(cloth(i)) * .5)]
    for t in np.cumsum(r.uniform(.05, .1, 5)):
        o.append((t, ping(r, list(np.array([2000, 3150, 4600]) * r.uniform(.95, 1.06)), [.16, .11, .06]) * r.uniform(.2, .45)))
    n = S(.3)
    pull = unit(resonate(stick_slip(n, r, env(n, [(0, 70), (.3, 210)])), [620, 1180, 2100], [.02, .015, .01], [1, .7, .4])) * env(n, [(0, 0), (.1, 1), (.26, .8), (.3, 0)])
    return mix(*o, (.5, pull * .4), (.8, bolt(r, i) * .8))


@sound('pair.pulse', 1, group='pair', lufs=-20, flat=1)
def _(r, i):
    """Два сердца, своё и чужое, почти вместе."""
    return mix((0, heart(r)), (.9, heart(r, .9)))


@sound('pair.saloon', 3, group='pair', lufs=-24, ref=5)
def _(r, i):
    """Лампа в вагоне щёлкнула и загорелась."""
    n = S(.7)
    k = [1, .97, 1.04][i]
    h = np.sign(np.sin(TAU * 100 * T(n))) * .4 + np.sin(TAU * 400 * k * T(n))
    return mix((0, latch(i)[:S(.08)] * .35), (0, H(i, 'click', [366897], 4, .12, gap=.1)), (.01, ping(r, [2900 * k, 4400 * k, 6100 * k], [.3, .2, .1]) * .4), (.02, hp(h, 250) * env(n, [(0, 0), (.03, 1), (.2, .4), (.7, 0)]) * .14))


@sound('pair.linger', 1, group='pair', lufs=-24, flat=1)
def _(r, i):
    """Рычаг отпустили, а трещотка всё идёт: секундомер держит её за руку."""
    x = ratchet(r, 2.9, [(0, 30), (1.4, 24), (2.9, 9)], .8) * env(S(2.9), [(0, 0), (.08, .9), (2, .7), (2.9, 0)])
    return mix((0, x), *[(.1 + k * .4, tick(r, .85, .9)) for k in range(7)])


@sound('pair.bell', 2, group='pair', lufs=-21, flat=1)
def _(r, i):
    """Два сухих удара ключа в ладонь."""
    k = lambda j: mix((0, fades(hp(H(j % 4, 'body', [332661, 405705, 346692], 4, .3), 170)[:S(.16)], 0, .05) * .7), (0, ping(r, [1180, 1860, 3140], [.09, .07, .05]) * .7), (0, thud(r, 260, .07) * .45))
    return mix((0, k(i)), (.46, k(i + 1)))


# ——— дыхание ———
@sound('breath.heavy', 4, lufs=-28, flat=1)
def _(r, i):
    """Остап бежит в тяжёлых сапогах: дышит грудью, с хрипотцой."""
    x = pitch(H(i, 'pant', [238494, 202271], 5, .55, gap=.3, rise=6), .9)
    return mix((0, unit(x)), (.03, exhale(r, len(x) / SR * .8, .75, .5) * .45))


# ——— экран выбора ———
@sound('sleep', 5, group='choose', lufs=-33, ref=2)
def _(r, i):
    """Спят сидя: вдох носом, пауза, долгий выдох."""
    n = S(1.0)
    a = unit(sum(g * svf(r.standard_normal(n), f, 3) for f, g in ((760, .6), (1900, .5), (3300, .3)))) * env(n, [(0, 0), (.6, 1), (.85, .7), (1, 0)])
    return mix((0, a * .5), (1.2, exhale(r, r.uniform(1.2, 1.5), r.uniform(.85, 1.05), .6)))


@sound('choose.room', group='choose', lufs=-35, loop=True)
def _(r, i):
    """Вагон стоит ночью: накал лампы, ветер за стеной, остывает железо."""
    n = S(9)
    f = round(100 * 9) / 9
    h = sum(a * np.sin(TAU * f * k * T(n) + k) for k, a in ((2, 1), (3, .5), (4, .6), (6, .3), (8, .12)))
    w = noise(n, r, [(60, -20), (160, 0), (420, -4), (900, -14), (2500, -30), (8000, -50)]) * (1 + .5 * lfo(n, r, .5))
    q = Ring(9)
    q.add(unit(h) * .16 * (1 + .1 * lfo(n, r, 3, 1)))
    q.add(w * .3)
    for t in r.uniform(0, 9, 5):
        q.add(ping(r, list(np.array([610, 1340, 2480]) * r.uniform(.85, 1.2)), [.12, .08, .05]), t, r.uniform(.15, .4))
    return q.x


@sound('choose.dark', 1, group='choose', lufs=-23, flat=1)
def _(r, i):
    """Лампа погасла: щелчок, накал сползает вниз и остывает."""
    n = S(.9)
    p = TAU * np.cumsum(curve(n, [(0, 410), (.15, 390), (.9, 150)])) / SR
    h = (np.sin(p) + .5 * np.sin(2 * p) + .25 * np.sin(3 * p)) * env(n, [(0, .6), (.04, 1), (.9, 0)])
    return mix((0, latch(1)), (.01, h * .3), (.12, ping(r, [2900, 4400], [.35, .2]) * .14), (.5, ping(r, [2600, 3900], [.2, .12]) * .07))


# ——— ночные вещи ———
@sound('night.rattle', 3, lufs=-30, ref=4)
def _(r, i):
    """Тонкое железо дребезжит само."""
    o, t, g = [], 0, 1.
    while g > .08:
        o.append((t, ping(r, list(np.array([740, 1310, 2350, 3900]) * r.uniform(.96, 1.05)), [.09, .07, .05, .03]) * g * r.uniform(.6, 1)))
        t += r.uniform(.045, .085)
        g *= .86
    return mix(*o)


@sound('night.chest', 3, lufs=-25, ref=4.5)
def _(r, i):
    """Из сундука стукнули в крышку: раз, и потише ещё раз."""
    k = lambda j, g: mix((0, lp(knock(j), 2200)), (0, thud(r, 175, .12) * .6)) * g
    return mix((0, k(i, 1)), ([.3, .42, .26][i], k(i + 2, .6)))


def nail(r, sec, f, a, b):
    """Ноготь по мокрому стеклу: срывы трения через тело стекла."""
    n = S(sec)
    e = env(n, [(0, 0), (sec * .2, 1), (sec * .7, .7), (sec, 0)])
    x = resonate(stick_slip(n, r, curve(n, [(0, a), (sec, b)])), f, [.05, .04, .03], [1, .7, .5])
    return unit(x) * e


@sound('night.nail', 3, lufs=-29, ref=3)
def _(r, i):
    return nail(r, [.7, .9, .6][i], [1150, 2280, 3700], 210, [330, 280, 380][i])


@sound('night.thin', 3, lufs=-28, ref=3)
def _(r, i):
    """Пятно сжимается: тот же ноготь тоньше и короче."""
    return nail(r, [.38, .3, .45][i], [1980, 3300, 5200], 380, [620, 700, 560][i])


@sound('night.spark', 3, lufs=-30, ref=3)
def _(r, i):
    """Контакт лампы трещит."""
    n = S(.6)
    return hp(unit(crackle(n, r, env(n, [(0, 60), (.1, 90), (.6, 8)]))), 500) + mix((0, ping(r, [2900, 4400], [.2, .1]) * .2), (S(.6) / SR - .01, np.zeros(S(.01))))[:n]


# ——— ночные вещи в вагонах, сундуки и установки: группа night, короткое и тихое ———
def small(id, n=1, lufs=-30., **k):
    return sound('night.' + id, n, group='night', lufs=lufs, **k)


def creak(r, sec, rate, f, t=(.05, .04, .025)):
    """Скрип: срывы трения всё чаще или всё реже, через тело вещи."""
    n = S(sec)
    x = resonate(stick_slip(n, r, curve(n, rate)), f, list(t), [1, .8, .5])
    return unit(x) * env(n, [(0, 0), (sec * .2, 1), (sec * .75, .8), (sec, 0)])


@small('lamp', 3, lufs=-31, ref=4, tail=.004)
def _(r, i):
    """Лампа качнулась: стекло тронуло дужку, дужка ответила."""
    k = [1, .96, 1.05][i]
    g = ping(r, [1870 * k, 2790 * k, 4330 * k, 6100 * k], [.55, .4, .22, .1], [1, .7, .4, .2])
    return mix((0, g), ([.09, .13, .07][i], ping(r, [1240 * k, 2050 * k, 3400 * k], [.2, .16, .08]) * .4))


@small('fog', 3, lufs=-38, ref=2.2)
def _(r, i):
    """Выдохнули на стекло. Мягко, без единого скрипа: это не ноготь."""
    q = [1.1, 1.3, .95][i]
    # воздух наверху: низ и середину забирает вагон, а громче делать нельзя
    return mix((0, lp(exhale(r, q, [.86, .8, .92][i], .4), 2200) * .6), (.03, air(q, r, [(700, -30), (1800, -8), (3400, 0), (6500, -6), (12000, -26)], [(0, 0), (q * .25, 1), (q * .55, .5), (q, 0)]) * .55))


@small('lid', 2, lufs=-26, ref=4.5)
def _(r, i):
    """Деревянный сундук: крышка поднялась на палец и легла."""
    return mix((0, creak(r, .34, [(0, 34), (.34, 70)], [260, 540, 960]) * .4), ([.36, .4][i], lp(knock(i), 1900)), ([.36, .4][i], thud(r, 185, .12) * .6))


@small('iron', 2, lufs=-28, ref=4.5, tail=.004)
def _(r, i):
    """Железный сундук: крышка поднялась и звякнула."""
    k = [1, 1.07][i]
    b = ping(r, [540 * k, 1130 * k, 1870 * k, 3050 * k], [.4, .34, .22, .12], [.7, 1, .7, .4])
    return mix((0, creak(r, .26, [(0, 60), (.26, 110)], [880, 1650, 2900]) * .25), (.28, b), (.28, latch(i) * .5), (.4, b * .3))


@small('catch', 1, lufs=-28, ref=4)
def _(r, i):
    return mix((0, latch(1)), (0, ping(r, [980, 1720, 2900], [.12, .1, .06]) * .3))


@small('hold', lufs=-38, loop=True, ref=3)
def _(r, i):
    """Крышку держит свет: ровный тон, две близкие струны медленно бьются друг о друга. Целое число колебаний на круг — без шва."""
    sec = 2.4
    t = np.arange(S(sec)) / SR
    o = np.zeros(len(t))
    for f, a in ((330, 1), (660, .5), (990, .22), (1320, .1)):
        for q in (0, 1):
            o += a * np.sin(TAU * round(f * sec + q) / sec * t + r.uniform(0, TAU))
    return unit(o)


@small('spring', 2, lufs=-28, ref=3.5)
def _(r, i):
    """Пружина под сиденьем."""
    k = [1, .9][i]
    return creak(r, [.32, .38][i], [(0, 90), (.16, 210), (.38, 140)], [860 * k, 1720 * k, 2950 * k], (.07, .05, .03))


@small('ratchet', 1, lufs=-26, ref=4)
def _(r, i):
    return ratchet(r, .6, [(0, 34), (.6, 13)], .4)


@small('toot', 1, lufs=-25, ref=6)
def _(r, i):
    """Короткий выдох гудка: пар нашёл голос и сразу потерял."""
    a = [(0, 0), (.05, 1), (.28, .8), (.5, 0)]
    v = sum(whistle(r, ((0, f * .93), (.08, f), (.5, f * .95)), .5, .35, a) * g for f, g in ((622, 1), (784, .8), (932, .6)))
    return mix((0, unit(v)), (0, air(.7, r, STEAM, [(0, 0), (.04, 1), (.3, .6), (.7, 0)]) * .3))


@small('good', 1, lufs=-27, ref=5, tail=.003)
def _(r, i):
    """Получилось: замок лёг, два стекла тронули друг друга, второе выше."""
    g = lambda f: ping(r, [f, f * 2.02, f * 3.4], [.7, .35, .15], [1, .4, .15])
    return mix((0, latch(0) * .45), (.04, g(1175) * .7), (.19, g(1568)))


@small('tray', 2, lufs=-30, ref=4)
def _(r, i):
    """Поднос дребезжит, на нём стакан."""
    o, t = [], 0.
    while t < .75:
        o.append((t, ping(r, list(np.array([1650, 2480, 3900, 5600]) * r.uniform(.98, 1.02)), [.12, .1, .06, .03]) * (1 - t) * r.uniform(.5, 1)))
        t += r.uniform(.05, .075)
    return mix(*o, ([.2, .33][i], ping(r, [2950, 4700], [.25, .12]) * .5))


@small('draft', 2, lufs=-33, ref=3)
def _(r, i):
    """Сквозняк нашёл щель."""
    n, k = S(1.6), [1, 1.14][i]
    f = curve(n, [(0, 780 * k), (.6, 1180 * k), (1.1, 1060 * k), (1.6, 820 * k)]) * (1 + .02 * lfo(n, r, 5, 3))
    w = svf(r.standard_normal(n), f, 16, 'bp')
    return (unit(w) + .25 * unit(svf(r.standard_normal(n), f * 2, 9, 'bp'))) * env(n, [(0, 0), (.6, 1), (1.1, .7), (1.6, 0)])


@small('bench', 2, lufs=-29, ref=4)
def _(r, i):
    """На скамью сел тот, кого нет."""
    return creak(r, [.62, .5][i], [[(0, 95), (.62, 38)], [(0, 42), (.5, 88)]][i], [250, 530, 1040], (.06, .045, .03))


@small('buzz', 2, lufs=-34, ref=3)
def _(r, i):
    """Лампа жужжит: сеть и дрожащая нить."""
    n = S(1.)
    t = np.arange(n) / SR
    h = sum(np.sin(TAU * f * t + r.uniform(0, TAU)) * a for f, a in ((200, .4), (300, .7), (500, 1), (700, .7), (900, .45), (1300, .25), (1900, .12)))
    return unit(h) * np.clip(.7 + .4 * lfo(n, r, 14, 6), .1, 1.3) * env(n, [(0, 0), (.05, 1), ([.6, .8][i], .8), (1, 0)])


@small('frost', 3, lufs=-32, ref=3)
def _(r, i):
    """Иней трескается: сухо, мелко, с тонким звоном."""
    n = S(.6)
    o = [(0, hp(unit(crackle(n, r, env(n, [(0, 70), (.15, 40), (.6, 5)]))), 900))]
    for t in np.sort(r.uniform(0, .4, 4)):
        f = r.uniform(3100, 5200)
        o.append((t, ping(r, [f, f * 1.47], [.05, .03]) * r.uniform(.2, .5)))
    return mix(*o)
