"""Поезд по записям: настоящие выхлопы, стыки и гудок поверх синтеза из train.py. Синтез держит низ и такт, запись даёт правду."""
from cc0 import clean, hits, loopify, rec, span, untone
from dsp import *
from foley import H, mix, pitch, thud
from reg import SOUNDS, sound

OLD = {k: SOUNDS[k]['fn'] for k in ('train.joint', 'train.joint.in', 'train.roll', 'train.roll.in', 'loco.chuff', 'loco.whistle', 'steam.burst', 'steam.idle', 'train.brake')}
RAIL = [423355, 423356, 423357, 423358]


@sound('train.joint', 8, group='train', lufs=-22, ref=5)
def _(r, i):
    a = H(i, 'rail', RAIL, 8, .3, gap=.09)
    return mix((0, unit(a)), (0, unit(OLD['train.joint'](r, i)) * .7))


@sound('train.joint.in', 8, group='train', lufs=-21, ref=4)
def _(r, i):
    a = H(i, 'rail', RAIL, 8, .3, gap=.09)
    return mix((0, lp(unit(a), 2600)), (0, unit(OLD['train.joint.in'](r, i)) * .8))


@sound('train.roll', group='train', lufs=-26, loop=True)
def _(r, i):
    a = loopify(hp(rec('346957')[S(.4):S(9.2)], 70), 7.2, 1.4, .25)
    # в записи свистит рельс на 2,4 кГц: в петле он становится сигналом, прижимаем
    b, c = signal.iirnotch(2400, 6, SR)
    return unit(a - .75 * (a - signal.filtfilt(b, c, a)))


@sound('train.roll.in', group='train', lufs=-25, loop=True)
def _(r, i):
    a = loopify(rec('352418')[S(.1):S(9.9)], 8.2, 1.4, .8)
    # на айфоне нет низа: середину берём с наружной записи, иначе вагон на нём молчит
    n = len(a)
    m = untone(loopify(bp(rec('346957')[S(.4):S(9.2)], 350, 2000), 7.2, 1.4, .25), 1.4)
    m = np.tile(m, 2)[:n + S(1)]
    t = np.linspace(0, np.pi / 2, S(1))
    m[:S(1)] = m[:S(1)] * np.sin(t) + m[n:n + S(1)] * np.cos(t)
    return unit(a) + .3 * unit(lp(a, 220)) + .3 * unit(m[:n])


@sound('train.body', group='train', lufs=-34, loop=True)
def _(r, i):
    """Вагон живёт: дерево поскрипывает, стёкла в рамах позванивают."""
    n = S(9)
    o = np.zeros(n)
    for _ in range(24):
        m = S(r.uniform(.12, .5))
        k = resonate(stick_slip(m, r, np.interp(np.arange(m) / m, [0, .5, 1], [40, r.uniform(60, 120), 45])), np.array([310, 640, 1080, 1720]) * r.uniform(.75, 1.4), [.04, .03, .02, .015], [1, .7, .5, .3]) * np.hanning(m)
        o[(r.integers(n) + np.arange(m)) % n] += unit(k) * r.uniform(.15, .8)
    for _ in range(18):
        g = H(r.integers(4), 'chime', [341068], 4, .25, gap=.1)
        o[(r.integers(n) + np.arange(len(g))) % n] += lp(g, 4500) * r.uniform(.1, .5)
    return o


@sound('loco.chuff', 8, group='train', lufs=-18, ref=7)
def _(r, i):
    a = H(i, 'chuff', [203175], 8, .5, pre=.03, gap=.3, rise=5)
    k = min(len(a), S(.5))
    t = T(k)
    e = np.minimum(1, t / .03) * np.exp(-np.maximum(0, t - .07) / .13)
    return mix((0, unit(hp(a[:k], 90) * e)), (.02, unit(OLD['loco.chuff'](r, i)) * .75))


@sound('loco.run', group='train', lufs=-20, loop=True, ref=7)
def _(r, i):
    """Быстрый ход, 10 м/с: выхлопы уже слились в дробь. 24 оборота."""
    n = S(96 * .059)
    o = np.zeros(n)
    C = [OLD['loco.chuff'](r, k) for k in range(8)]
    R = [H(k, 'chuff', [203175], 8, .5, pre=.03, gap=.3, rise=5)[:S(.22)] for k in range(8)]
    for k in range(96):
        x = mix((0, unit(C[k % 4 + 4 * r.integers(2)]) * [1, .8, .92, .76][k % 4]), (0, unit(hp(R[r.integers(8)], 200)) * .5)) * r.uniform(.9, 1.05)
        x = x[:S(.3)] * np.linspace(1, 0, min(len(x), S(.3))) ** .7
        o[(S(k * .059 + r.normal(0, .0012)) + np.arange(len(x))) % n] += x
    return np.tanh(unit(o) * .7)


@sound('loco.whistle', 3, group='train', lufs=-13, ref=16)
def _(r, i):
    from dsp import room
    x = [lambda: span(71778, .3, 3.2, .06, .35), lambda: span(9922, 4.4, 8.2, .1, .5), lambda: pitch(span(71778, .3, 3.2, .06, .35), .94)][i]()
    y = OLD['loco.whistle'](r, i)
    k = min(len(x), len(y))
    return room(unit(hp(clean(x), 150)), 'deep', .4, tail=1.6) + 0 * y[0]


@sound('steam.burst', 4, group='train', lufs=-19, ref=5)
def _(r, i):
    x = span(182359, [4.25, 8.8, 16.4, 21][i], [6.1, 10.2, 18.6, 22.6][i], .012, .7)
    return x * np.exp(-T(len(x)) / 1.1)


@sound('steam.idle', group='train', lufs=-29, loop=True, ref=5)
def _(r, i):
    a = loopify(hp(rec('407394')[S(.1):S(4.4)], 200), 3.1, 1.1, .4)
    b = OLD['steam.idle'](r, i)
    n = S(3.1) * 3
    b = np.tile(b, 2)[:n + S(1)]
    t = np.linspace(0, np.pi / 2, S(1))
    b[:S(1)] = b[:S(1)] * np.sin(t) + b[n:n + S(1)] * np.cos(t)
    return unit(np.tile(a, 3)) * .7 + unit(b[:n])
